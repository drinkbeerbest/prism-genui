import { createRedactor, streamModel } from "@/lib/chat/adapters";
import { streamDemo } from "@/lib/chat/demo";
import { createUpstream } from "@/lib/chat/endpoints";
import {
  ChatError, MAX_ANSWER_CHARS, MAX_REQUEST_BYTES, chatRequestSchema, type StreamEvent,
} from "@/lib/chat/messages";

export const runtime = "nodejs";

async function requestJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new ChatError("request");
  let size = 0;
  const decoder = new TextDecoder();
  let json = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new ChatError("limit");
      }
      json += decoder.decode(value, { stream: true });
    }
    return JSON.parse(json + decoder.decode());
  } finally { reader.releaseLock(); }
}

const headers = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store, no-transform",
  "X-Accel-Buffering": "no",
  "X-Content-Type-Options": "nosniff",
};
const encoder = new TextEncoder();
const encode = (event: StreamEvent) => encoder.encode(JSON.stringify(event) + "\n");

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "") ||
      (site && site !== "same-origin" && site !== "none")) {
    return new Response(encode({ type: "error", code: "request" }), { headers, status: 400 });
  }
  if (Number(request.headers.get("content-length")) > MAX_REQUEST_BYTES) {
    return new Response(encode({ type: "error", code: "limit" }), { headers, status: 413 });
  }

  const input = await requestJson(request).catch((error: unknown) => error);
  if (input instanceof ChatError && input.code === "limit") {
    return new Response(encode({ type: "error", code: "limit" }), { headers, status: 413 });
  }
  const parsed = chatRequestSchema.safeParse(input);
  if (!parsed.success) return new Response(encode({ type: "error", code: "config" }), { headers, status: 400 });

  const config = parsed.data.config;
  const stop = new AbortController();
  const signal = AbortSignal.any([request.signal, stop.signal, AbortSignal.timeout(90_000)]);
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let upstream: Awaited<ReturnType<typeof createUpstream>> | undefined;
      let count = 0;
      const redact = createRedactor(config.apiKey);
      const emit = (event: StreamEvent) => {
        if (!stop.signal.aborted && !request.signal.aborted) controller.enqueue(encode(event));
      };
      const sendText = (text: string) => {
        if (!text) return;
        count += text.length;
        if (count > MAX_ANSWER_CHARS) throw new ChatError("limit");
        emit({ type: "delta", text });
      };
      try {
        if (config.provider !== "demo") upstream = await createUpstream(config, signal);
        const events = upstream ? streamModel(parsed.data, upstream, signal) :
          streamDemo(parsed.data.messages.at(-1)?.content ?? "", signal);
        for await (const event of events) {
          if (event.type === "delta") sendText(redact(event.text));
          else {
            if (event.type === "done") {
              sendText(redact("", true));
              if (!count) throw new ChatError("interrupted");
            }
            emit(event);
          }
        }
      } catch (error) {
        emit({ type: "error", code: error instanceof ChatError ? error.code : signal.aborted || count ? "interrupted" : "upstream" });
      } finally {
        await upstream?.close().catch(() => undefined);
        if (!stop.signal.aborted) controller.close();
      }
    },
    cancel() { stop.abort(); },
  });
  return new Response(stream, { headers });
}
