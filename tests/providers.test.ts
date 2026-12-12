import { describe, expect, test, vi } from "vitest";
import { POST } from "@/app/api/chat/route";
import { POST as probe } from "@/app/api/probe/route";
import { defaultProfile, restorePreferences, type ModelConfig, type ProviderId } from "@/lib/chat/config";
import { buildProviderRequest, createRedactor, providerDeltas, streamModel } from "@/lib/chat/adapters";
import { canDelegateDNS, publicAddress, resolveBase, type Upstream } from "@/lib/chat/endpoints";
import { buildRequest, type ChatRequest } from "@/lib/chat/messages";
import { readClientEvents, readSSE } from "@/lib/chat/streams";

const config = (provider: ProviderId, extras: Partial<ModelConfig> = {}): ModelConfig => ({
  provider, ...defaultProfile(provider), ...extras,
});
const request = (model: ModelConfig, content = "什么是过拟合？"): ChatRequest => ({ config: model, messages: [{ role: "user", content }] });
const sse = (...frames: unknown[]) => frames.map((frame) => `data: ${typeof frame === "string" ? frame : JSON.stringify(frame)}\n\n`).join("");
const body = (text: string) => new Response(text).body!;
async function collect<T>(values: AsyncIterable<T>) {
  const all: T[] = [];
  for await (const item of values) all.push(item);
  return all;
}

describe("provider adapters using simulated upstream streams", () => {
  test.each(["openai", "deepseek", "kimi", "compatible"] as const)("%s normalizes the Chat Completions stream", async (provider) => {
    const response = body(sse({ choices: [{ delta: { content: "你" } }] },
      { choices: [{ delta: { content: "好" }, finish_reason: "stop" }] }));
    expect(await collect(providerDeltas(response, provider, false))).toEqual(["你", "好"]);
    const built = buildProviderRequest(request(config(provider, { apiKey: "example-key" })), "https://vendor.net/v1", false);
    expect(built.url).toBe("https://vendor.net/v1/chat/completions");
    expect(built.headers.Authorization).toBe("Bearer example-key");
    expect(JSON.stringify(built.payload)).not.toContain("example-key");
  });

  test("Claude reads text and a streamed native tool document", async () => {
    const spec = JSON.stringify({ version: "1.0", root: { type: "text", content: "demo" } });
    const chunks = [
      { type: "content_block_delta", delta: { text: "Explanation" } },
      { type: "content_block_start", index: 1, content_block: { type: "tool_use", name: "render_ui" } },
      { type: "content_block_delta", index: 1, delta: { partial_json: JSON.stringify({ spec }) } },
      { type: "content_block_stop", index: 1 },
      { type: "message_stop" },
    ];
    const output = await collect(providerDeltas(body(sse(...chunks)), "claude", true));
    expect(output[0]).toBe("Explanation");
    expect(output[1]).toContain("```genui\n" + spec);
    expect(buildProviderRequest(request(config("claude", { apiKey: "secret-key" })), "https://vendor.net/v1", true).headers["x-api-key"]).toBe("secret-key");
  });

  test("Gemini emits text and native function calls, skipping reasoning parts", async () => {
    const contents = [{ text: "hidden", thought: true }, { text: "shown" },
      { functionCall: { name: "render_ui", args: { spec: '{"version":"1.0","root":{"type":"text","content":"OK"}}' } } }];
    const output = await collect(providerDeltas(body(sse({
      candidates: [{ content: { parts: contents }, finishReason: "STOP" }],
    })), "gemini", true));
    expect(output.join("")).toContain("shown");
    expect(output.join("")).not.toContain("hidden");
    expect(output.join("")).toContain("```genui");
    const built = buildProviderRequest(request(config("gemini", { apiKey: "secret-key" })), "https://vendor.net/v1beta", true);
    expect(built.url).toMatch(/:streamGenerateContent\?alt=sse$/);
    expect(built.url).not.toContain("secret-key");
  });

  test("Ollama parses JSON lines and termination", async () => {
    expect(await collect(providerDeltas(body('{"message":{"content":"locally"}}\n{"done":true}'), "ollama", false))).toEqual(["locally"]);
    expect(buildProviderRequest(request(config("ollama")), "http://127.0.0.1:11434", false).url).toMatch(/\/api\/chat$/);
  });

  test("OpenAI pieces combine across frames and can fall back to the text protocol", async () => {
    const spec = JSON.stringify({ spec: '{"version":"1.0","root":{"type":"text","content":"OK"}}' });
    const chunks = [spec.slice(0, 20), spec.slice(20)].map((argumentsPart, index) => ({
      choices: [{ delta: { tool_calls: [{ index: 0, function: { name: index === 0 ? "render_ui" : "", arguments: argumentsPart } }] } }],
    }));
    expect((await collect(providerDeltas(body(sse(...chunks, "[DONE]")), "openai", true)))[0]).toContain('`genui\n{"version"');

    const send = vi.fn<Upstream["request"]>()
      .mockResolvedValueOnce(new Response(null, { status: 400 }))
      .mockResolvedValueOnce(new Response(sse({ choices: [{ delta: { content: "Fallback" }, finish_reason: "stop" }] })));
    const upstream: Upstream = { base: "https://vendor.net/v1", request: send, close: async () => {} };
    const input = request(config("openai", { transport: "tool", apiKey: "fake-key" }));
    const output = await collect(streamModel(input, upstream, AbortSignal.timeout(300)));
    expect(output).toEqual([{ type: "notice", code: "tool_fallback" }, { type: "delta", text: "Fallback" }, { type: "done" }]);
    expect(send.mock.calls[0][1].body).toContain('"tools":');
    expect(send.mock.calls[1][1].body).not.toContain('"tools":');
  });

  test("preserves status codes for authentication and detects a missing end frame", async () => {
    const upstream: Upstream = { base: "https://vendor.net/v1", request: async () => new Response(null, { status: 401 }), close: async () => {} };
    await expect(collect(streamModel(request(config("openai")), upstream, AbortSignal.timeout(300)))).rejects.toMatchObject({ code: "auth" });
    const generator = providerDeltas(body(sse({ choices: [{ delta: { content: "partial" } }] })), "openai", false);
    expect((await generator.next()).value).toBe("partial");
    await expect(generator.next()).rejects.toMatchObject({ code: "interrupted" });
  });

  test("forwards the latest supported attachments and shows a fallback for unsupported media", async () => {
    const input = request(config("deepseek"));
    input.messages[0].attachments = [
      { kind: "text", name: "data.txt", text: "example" },
      { kind: "image", name: "image.png", mime: "image/png", data: "aGVsbG8=" },
    ];
    const upstream: Upstream = {
      base: "https://vendor.net/v1",
      request: async (_url, options) => {
        expect(options.body).toContain("data.txt");
        expect(options.body).not.toContain("aGVsbG8=");
        return new Response(sse({ choices: [{ delta: { content: "text" }, finish_reason: "stop" }] }));
      },
      close: async () => {},
    };
    expect((await collect(streamModel(input, upstream, AbortSignal.timeout(300))))[0]).toEqual({ type: "notice", code: "attachment_fallback" });
    const openai = buildProviderRequest({ ...input, config: config("openai") }, "https://vendor.net/v1", false);
    expect(JSON.stringify(openai.payload)).toContain("data:image/png;base64,aGVsbG8=");
  });
});

describe("request and transport boundaries", () => {
  test("public targets exclude private ranges and URL credential fields", () => {
    expect(publicAddress("8.8.8.8")).toBe(true);
    expect(publicAddress("2606:4700::1111")).toBe(true);
    for (const address of ["127.0.0.1", "10.11.12.13", "100.64.1.3", "169.254.169.254", "::ffff:192.168.0.2", "fc00::1"]) {
      expect(publicAddress(address)).toBe(false);
    }
    for (const baseUrl of ["http://vendor.net", "https://localhost", "https://169.254.1.1", "https://u:p@vendor.net", "https://vendor.net/?token=secret"]) {
      expect(() => resolveBase(config("compatible", { baseUrl }), "")).toThrow("endpoint");
    }
    expect(resolveBase(config("ollama"), "").trusted).toBe(true);
    expect(resolveBase(config("ollama", { baseUrl: "http://ollama:11434" }), "http://ollama:11434").trusted).toBe(true);
    expect(canDelegateDNS("api.openai.com", "")).toBe(true);
    expect(canDelegateDNS("api.openai.com.untrusted.net", "")).toBe(false);
    expect(canDelegateDNS("models.vendor.net", "other.net, MODELS.VENDOR.NET")).toBe(true);
  });

  test("redacts credentials even across streamed chunk boundaries", () => {
    const filter = createRedactor("example-key");
    expect(filter("token=exam")).toBe("token=");
    expect(filter("ple-key OK")).toBe("[REDACTED] OK");
    expect(filter("", true)).toBe("");
  });

  test("handles Unicode when upstream data splits a UTF-8 code point", async () => {
    const raw = new TextEncoder().encode("data: 你\r\ndata: 好\r\n\r\n");
    const response = new ReadableStream<Uint8Array>({ start(controller) {
      controller.enqueue(raw.slice(0, 7));
      controller.enqueue(raw.slice(7));
      controller.close();
    } });
    expect(await collect(readSSE(response))).toEqual(["你\n好"]);
  });

  test("context windows retain the newest user turn and exclude older attachment bytes", () => {
    const wire = buildRequest(config("ollama"), [
      { id: "1", role: "user", content: "old", attachments: [{ kind: "text", name: "old.txt", text: "private" }] },
      { id: "2", role: "assistant", content: "ok" },
      { id: "3", role: "user", content: "new", attachments: [{ kind: "text", name: "new.txt", text: "recent" }] },
    ], 10);
    expect(wire.messages[0].attachments).toBeUndefined();
    expect(wire.messages.at(-1)?.attachments?.[0].name).toBe("new.txt");
  });

  test("the production route rejects demo, cross-site, and oversized requests", async () => {
    const model = { ...config("ollama"), provider: "demo" };
    const input = JSON.stringify({ config: model, messages: [{ role: "user", content: "hello" }] });
    const send = (extras: Record<string, string> = {}) => POST(new Request("http://127.0.0.1/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json", ...extras }, body: input,
    }));
    const result = await send();
    expect(result.status).toBe(400);
    expect((await collect(readClientEvents(result))).at(-1)).toEqual({ type: "error", code: "config" });
    expect((await send({ "sec-fetch-site": "cross-site" })).status).toBe(400);
    expect((await send({ "content-length": "8000001" })).status).toBe(413);
  });

  test("switches legacy demo workspaces to a saved API provider while retaining preferences", () => {
    const profile = defaultProfile("ollama");
    expect(restorePreferences({
      provider: "demo",
      profiles: { demo: { model: "Prism Demo", baseUrl: "", transport: "text", images: false }, ollama: profile },
      context: 16,
      theme: "dark",
    })).toEqual({ provider: "ollama", profiles: { ollama: profile }, context: 16, theme: "dark" });
  });

  test("the read-only probe rejects oversized bodies even without a content length", async () => {
    const response = await probe(new Request("http://127.0.0.1/api/probe", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: " ".repeat(64_001),
    }));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ ok: false, code: "limit" });
  });
});
