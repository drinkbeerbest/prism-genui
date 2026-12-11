import { z } from "zod";
import { statusError } from "./adapters";
import { modelConfigSchema, type ModelConfig } from "./config";
import { createUpstream } from "./endpoints";
import type { ErrorCode } from "./messages";

export const probeRequestSchema = z.strictObject({ config: modelConfigSchema });

export type ProbeResult =
  | { ok: true; note?: "no-model-list" }
  | { ok: false; code: ErrorCode };

function listUrl(provider: ModelConfig["provider"], base: string) {
  return provider === "ollama" ? `${base.replace(/\/api$/, "")}/api/tags` : `${base}/models`;
}

function listHeaders(config: ModelConfig) {
  const headers: Record<string, string> = {};
  switch (config.provider) {
    case "claude":
      if (config.apiKey) headers["x-api-key"] = config.apiKey;
      headers["anthropic-version"] = "2023-06-01";
      break;
    case "gemini":
      if (config.apiKey) headers["x-goog-api-key"] = config.apiKey;
      break;
    default:
      if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  }
  return headers;
}

// 用一次只读的模型列表请求检查地址、密钥与出网链路，不消耗生成额度。
export async function probeModel(config: ModelConfig, signal: AbortSignal): Promise<ProbeResult> {
  if (config.provider === "demo") return { ok: true };
  const upstream = await createUpstream(config, signal);
  try {
    const response = await upstream.request(listUrl(config.provider, upstream.base), {
      headers: listHeaders(config), signal, method: "GET",
    });
    await response.body?.cancel().catch(() => undefined);
    if (response.ok) return { ok: true };
    // 部分 OpenAI 兼容服务没有模型列表接口，此时只能确认地址可达。
    if (config.provider === "compatible" && (response.status === 404 || response.status === 405)) {
      return { ok: true, note: "no-model-list" };
    }
    throw statusError(response.status);
  } finally {
    await upstream.close().catch(() => undefined);
  }
}
