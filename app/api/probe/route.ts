import { ChatError } from "@/lib/chat/messages";
import { probeModel, probeRequestSchema } from "@/lib/chat/probe";
import { readRequestJson } from "@/lib/chat/request-json";

export const runtime = "nodejs";

const MAX_PROBE_BYTES = 64_000;
const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { headers, status });

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "") ||
      (site && site !== "same-origin" && site !== "none")) {
    return reply({ ok: false, code: "request" }, 400);
  }

  const input = await readRequestJson(request, MAX_PROBE_BYTES).catch((error: unknown) => error);
  if (input instanceof ChatError && input.code === "limit") return reply({ ok: false, code: "limit" }, 413);
  const parsed = probeRequestSchema.safeParse(input);
  if (!parsed.success) return reply({ ok: false, code: "config" }, 400);

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
  try {
    return reply(await probeModel(parsed.data.config, signal));
  } catch (error) {
    return reply({ ok: false, code: error instanceof ChatError ? error.code : "upstream" });
  }
}
