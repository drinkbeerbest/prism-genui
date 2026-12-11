import { MAX_SPEC_CHARS, validateDocument, type ExtensionSchemas, type UIDocument, type Validation } from "./schema";

export type Segment =
  | { kind: "markdown"; text: string }
  | { kind: "ui"; document: UIDocument }
  | { kind: "pending" }
  | { kind: "error"; reason: Extract<Validation, { ok: false }>["reason"]; raw: string };

function readSpec(raw: string, extensions: ExtensionSchemas): Segment {
  if (raw.length > MAX_SPEC_CHARS) return { kind: "error", reason: "size", raw: raw.slice(0, 4_000) };
  try {
    const result = validateDocument(JSON.parse(raw), extensions);
    return result.ok ? { kind: "ui", document: result.document } : { kind: "error", reason: result.reason, raw };
  } catch {
    return { kind: "error", reason: "invalid", raw };
  }
}

export function parseReply(raw: string, streaming = false, extensions: ExtensionSchemas = {}): Segment[] {
  const segments: Segment[] = [];
  let markdown = "";
  let ui = "";
  let fence: { marker: string; size: number; genui: boolean } | undefined;

  function emitMarkdown() {
    if (markdown.trim()) segments.push({ kind: "markdown", text: markdown });
    markdown = "";
  }

  for (const line of raw.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const match = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/.exec(line);
    if (fence) {
      if (match && match[1][0] === fence.marker && match[1].length >= fence.size && !match[2].trim()) {
        if (fence.genui) {
          segments.push(readSpec(ui, extensions));
          ui = "";
        } else markdown += line;
        fence = undefined;
      } else if (fence.genui) ui += line;
      else markdown += line;
      continue;
    }
    // Delay an incomplete opening marker until the next streamed line arrives.
    if (streaming && !line.endsWith("\n") && /^ {0,3}(?:`{1,2}|~{1,2}|(?:`{3,}|~{3,})(?:g(?:e(?:n(?:u(?:i)?)?)?)?)\s*)$/.test(line)) break;
    if (match) {
      const genui = match[2].trim() === "genui";
      fence = { marker: match[1][0], size: match[1].length, genui };
      if (genui) { emitMarkdown(); continue; }
    }
    markdown += line;
  }
  if (fence?.genui) {
    segments.push(streaming ? { kind: "pending" } : readSpec(ui, extensions));
  } else emitMarkdown();
  return segments;
}

export function fenceDocument(value: unknown): string {
  return "\n\n```genui\n" + JSON.stringify(value) + "\n```\n\n";
}
