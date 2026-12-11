import { ChatError, type StreamEvent } from "./messages";

export async function* readLines(body: ReadableStream<Uint8Array>, maxLine = 1_000_000): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let ended = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let end = buffer.indexOf("\n");
      while (end !== -1) {
        if (end > maxLine) throw new ChatError("limit");
        yield buffer.slice(0, end).replace(/\r$/, "");
        buffer = buffer.slice(end + 1);
        end = buffer.indexOf("\n");
      }
      if (buffer.length > maxLine) throw new ChatError("limit");
      if (done) {
        ended = true;
        if (buffer) yield buffer.replace(/\r$/, "");
        return;
      }
    }
  } finally {
    if (!ended) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function* readSSE(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  let data = "";
  for await (const line of readLines(body)) {
    if (!line) {
      if (data) yield data.slice(0, -1);
      data = "";
    } else if (line.startsWith("data:")) {
      data += line.slice(5).replace(/^ /, "") + "\n";
      if (data.length > 1_000_000) throw new ChatError("limit");
    }
  }
  if (data) yield data.slice(0, -1);
}

export async function* readClientEvents(response: Response): AsyncGenerator<StreamEvent> {
  if (!response.body) throw new ChatError("interrupted");
  let terminal = false;
  for await (const line of readLines(response.body, 200_000)) {
    if (!line.trim()) continue;
    let event: StreamEvent;
    try { event = JSON.parse(line); } catch { throw new ChatError("interrupted"); }
    if (event.type === "done" || event.type === "error") terminal = true;
    yield event;
    if (terminal) return;
  }
  throw new ChatError("interrupted");
}
