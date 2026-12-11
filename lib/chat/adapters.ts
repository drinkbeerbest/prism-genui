import { providers, type ModelConfig } from "./config";
import type { Upstream } from "./endpoints";
import { ChatError, type Attachment, type ChatRequest, type StreamEvent } from "./messages";
import { UI_SYSTEM_PROMPT } from "./prompt";
import { readLines, readSSE } from "./streams";

const toolName = "render_ui";
const toolDescription = "Render one self-contained Prism UI block. spec is the JSON document serialized as a string.";
const parameters = {
  type: "object", properties: { spec: { type: "string", description: "A Prism version 1.0 UI document as JSON." } },
  required: ["spec"], additionalProperties: false,
};

type EventPayload = {
  error?: unknown;
  type?: string;
  done?: boolean;
  done_reason?: string;
  message?: { content?: string };
  index?: number;
  delta?: { type?: string; text?: string; partial_json?: string; stop_reason?: string };
  content_block?: { type?: string; name?: string };
  choices?: Array<{
    delta?: { content?: string; tool_calls?: Array<{ index?: number; function?: { name?: string; arguments?: string } }> };
    finish_reason?: string;
  }>;
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean; functionCall?: { name?: string; args?: unknown } }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
};

const dataUrl = (file: Exclude<Attachment, { kind: "text" }>) => `data:${file.mime};base64,${file.data}`;

function usableAttachments(attachments: Attachment[] = [], config: ModelConfig) {
  return attachments.filter((file) => file.kind === "text" || (file.kind === "image" && config.images) ||
    (file.kind === "pdf" && providers[config.provider].pdf));
}

function contentText(text: string, attachments: Attachment[]) {
  const documents = attachments.flatMap((file) => file.kind === "text"
    ? [`[Attached file: ${file.name}]\n${file.text}\n[End attached file]`] : []);
  return [text, ...documents].filter(Boolean).join("\n\n");
}

export function buildProviderRequest({ config, messages }: ChatRequest, base: string, tool: boolean) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const prepared = messages.map((message) => {
    const attachments = usableAttachments(message.attachments, config);
    return { role: message.role, text: contentText(message.content, attachments), media: attachments.filter((a) => a.kind !== "text") };
  });
  switch (config.provider) {
    case "claude":
      if (config.apiKey) headers["x-api-key"] = config.apiKey;
      headers["anthropic-version"] = "2023-06-01";
      return { url: `${base}/messages`, headers, payload: {
        model: config.model, system: UI_SYSTEM_PROMPT, stream: true, max_tokens: 8_192,
        messages: prepared.map(({ role, text, media }) => ({
          role,
          content: [
            ...(text ? [{ type: "text", text }] : []),
            ...media.map((file) => ({
              type: file.kind === "image" ? "image" : "document",
              source: { type: "base64", media_type: file.mime, data: file.data },
            })),
          ],
        })),
        ...(tool ? { tools: [{ name: toolName, description: toolDescription, input_schema: parameters }] } : {}),
      } };
    case "gemini":
      if (config.apiKey) headers["x-goog-api-key"] = config.apiKey;
      return { url: `${base}/models/${encodeURIComponent(config.model.replace(/^models\//, ""))}:streamGenerateContent?alt=sse`, headers, payload: {
        systemInstruction: { parts: [{ text: UI_SYSTEM_PROMPT }] },
        contents: prepared.map(({ role, text, media }) => ({
          role: role === "assistant" ? "model" : "user",
          parts: [...(text ? [{ text }] : []), ...media.map((file) => ({ inlineData: { mimeType: file.mime, data: file.data } }))],
        })),
        ...(tool ? { tools: [{ functionDeclarations: [{
          name: toolName, description: toolDescription,
          parameters: { type: "OBJECT", properties: { spec: { type: "STRING" } }, required: ["spec"] },
        }] }] } : {}),
      } };
    case "ollama":
      if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
      return { url: `${base.replace(/\/api$/, "")}/api/chat`, headers, payload: {
        model: config.model, stream: true,
        messages: [{ role: "system", content: UI_SYSTEM_PROMPT },
          ...prepared.map(({ role, text, media }) => ({
            role, content: text, ...(media.length ? { images: media.map((file) => file.data) } : {}),
          }))],
      } };
    default:
      if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
      return { url: `${base}/chat/completions`, headers, payload: {
        model: config.model, stream: true,
        messages: [{ role: "system", content: UI_SYSTEM_PROMPT },
          ...prepared.map(({ role, text, media }) => ({
            role, content: media.length ? [
              ...(text ? [{ type: "text", text }] : []),
              ...media.map((file) => file.kind === "image"
                ? { type: "image_url", image_url: { url: dataUrl(file) } }
                : { type: "file", file: { filename: file.name, file_data: dataUrl(file) } }),
            ] : text,
          }))],
        ...(tool ? { tools: [{ type: "function", function: { name: toolName, description: toolDescription, parameters } }] } : {}),
      } };
  }
}

function toolBlock(input: unknown) {
  const spec = input && typeof input === "object" && "spec" in input && typeof input.spec === "string" ? input.spec : "";
  // Serialize again so strings with escaped newlines cannot terminate the transport fence.
  let normalized = "{}";
  if (spec.length <= 48_000) {
    try { normalized = JSON.stringify(JSON.parse(spec)); } catch { /* The component reports invalid JSON locally. */ }
  }
  return "\n\n```genui\n" + normalized + "\n```\n\n";
}

function finish(reason?: string) {
  switch (reason?.toLowerCase()) {
    case "length":
    case "max_tokens":
    case "model_context_window_exceeded":
      throw new ChatError("limit");
    case "content_filter":
    case "safety":
    case "recitation":
    case "blocklist":
    case "prohibited_content":
    case "spii":
    case "refusal":
      throw new ChatError("blocked");
  }
}

export async function* providerDeltas(
  body: ReadableStream<Uint8Array>, provider: ModelConfig["provider"], tool: boolean,
): AsyncGenerator<string> {
  const frames = provider === "ollama" ? readLines(body) : readSSE(body);
  const tools = new Map<number, { name: string; args: string }>();

  function append(index: number, name = "", args = "") {
    if (!tool || !Number.isInteger(index) || index < 0 || index > 8) return;
    const previous = tools.get(index) ?? { name: "", args: "" };
    if (previous.args.length + args.length > 96_000) throw new ChatError("limit");
    tools.set(index, { name: previous.name + name, args: previous.args + args });
  }

  function render(index: number): string {
    const entry = tools.get(index);
    tools.delete(index);
    if (entry?.name !== toolName) return "";
    let input: unknown;
    try { input = JSON.parse(entry.args); } catch { /* Retain a recoverable invalid block. */ }
    return toolBlock(input);
  }

  function* flush() {
    for (const index of tools.keys()) {
      const block = render(index);
      if (block) yield block;
    }
  }

  for await (const frame of frames) {
    if (!frame.trim()) continue;
    if (frame.trim() === "[DONE]") { yield* flush(); return; }
    let data: EventPayload;
    try { data = JSON.parse(frame); } catch { throw new ChatError("interrupted"); }
    if (!data || typeof data !== "object") throw new ChatError("interrupted");
    if (data.error || data.type === "error") throw new ChatError("upstream");

    if (provider === "claude") {
      const index = data.index ?? 0;
      if (data.type === "content_block_start" && data.content_block?.type === "tool_use") append(index, data.content_block.name);
      if (data.type === "content_block_delta") {
        if (typeof data.delta?.text === "string") yield data.delta.text;
        if (typeof data.delta?.partial_json === "string") append(index, "", data.delta.partial_json);
      }
      if (data.type === "content_block_stop") {
        const block = render(index);
        if (block) yield block;
      }
      if (data.type === "message_delta") finish(data.delta?.stop_reason);
      if (data.type === "message_stop") { yield* flush(); return; }
    } else if (provider === "gemini") {
      if (data.promptFeedback?.blockReason) throw new ChatError("blocked");
      const candidate = data.candidates?.[0];
      if (Array.isArray(candidate?.content?.parts)) {
        for (const part of candidate.content.parts) {
          if (typeof part.text === "string" && !part.thought) yield part.text;
          if (tool && part.functionCall?.name === toolName) yield toolBlock(part.functionCall.args);
        }
      }
      if (candidate?.finishReason) { finish(candidate.finishReason); return; }
    } else if (provider === "ollama") {
      if (typeof data.message?.content === "string") yield data.message.content;
      if (data.done) { finish(data.done_reason); return; }
    } else {
      const choice = data.choices?.[0];
      const delta = choice?.delta;
      if (typeof delta?.content === "string" && delta.content) {
        yield* flush();
        yield delta.content;
      }
      if (Array.isArray(delta?.tool_calls)) {
        for (const call of delta.tool_calls) append(call.index ?? 0, call.function?.name, call.function?.arguments);
      }
      if (choice?.finish_reason) { yield* flush(); finish(choice.finish_reason); return; }
    }
  }
  throw new ChatError("interrupted");
}

export function statusError(status: number): ChatError {
  if (status === 401 || status === 403) return new ChatError("auth");
  if (status === 429) return new ChatError("rate");
  if (status >= 400 && status < 500) return new ChatError("config");
  return new ChatError("upstream");
}

export async function* streamModel(request: ChatRequest, upstream: Upstream, signal: AbortSignal): AsyncGenerator<StreamEvent> {
  let tool = request.config.transport === "tool" && providers[request.config.provider].tools;
  const attachmentFallback = request.messages.some((message) =>
    message.attachments && usableAttachments(message.attachments, request.config).length < message.attachments.length);
  if (attachmentFallback) yield { type: "notice", code: "attachment_fallback" };
  if (request.config.transport === "tool" && !tool) yield { type: "notice", code: "tool_fallback" };

  const send = () => {
    const { url, headers, payload } = buildProviderRequest(request, upstream.base, tool);
    return upstream.request(url, { headers, body: JSON.stringify(payload), signal });
  };
  let response = await send();
  if (tool && [400, 422].includes(response.status)) {
    await response.body?.cancel().catch(() => undefined);
    tool = false;
    yield { type: "notice", code: "tool_fallback" };
    response = await send();
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw statusError(response.status);
  }
  for await (const text of providerDeltas(response.body, request.config.provider, tool)) yield { type: "delta", text };
  yield { type: "done" };
}

export function createRedactor(secret?: string) {
  let pending = "";
  return (input: string, flush = false) => {
    if (!secret) return input;
    let text = pending + input;
    // Keep only a suffix that could be the beginning of a key spanning chunks.
    text = text.split(secret).join("[REDACTED]");
    pending = "";
    if (!flush) {
      for (let size = Math.min(text.length, secret.length - 1); size > 0; size--) {
        if (text.endsWith(secret.slice(0, size))) {
          pending = text.slice(-size);
          text = text.slice(0, -size);
          break;
        }
      }
    }
    return text;
  };
}
