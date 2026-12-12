import { z } from "zod";

export const providers = {
  openai: { label: "OpenAI", model: "gpt-4.1-mini", base: "https://api.openai.com/v1", images: true, pdf: true, tools: true },
  deepseek: { label: "DeepSeek", model: "deepseek-chat", base: "https://api.deepseek.com/v1", images: false, pdf: false, tools: true },
  gemini: { label: "Gemini", model: "gemini-2.5-flash", base: "https://generativelanguage.googleapis.com/v1beta", images: true, pdf: true, tools: true },
  claude: { label: "Claude", model: "claude-sonnet-4-5-20250929", base: "https://api.anthropic.com/v1", images: true, pdf: true, tools: true },
  kimi: { label: "Kimi", model: "moonshot-v1-8k", base: "https://api.moonshot.cn/v1", images: false, pdf: false, tools: true },
  compatible: { label: "OpenAI 兼容 API", model: "", base: "", images: false, pdf: false, tools: true },
  ollama: { label: "Ollama", model: "qwen2.5", base: "http://127.0.0.1:11434", images: true, pdf: false, tools: false },
} as const;

export const providerId = z.enum(["openai", "deepseek", "gemini", "claude", "kimi", "compatible", "ollama"]);
export type ProviderId = z.infer<typeof providerId>;
export const providerIds = providerId.options;

export const profileSchema = z.strictObject({
  model: z.string().trim().max(120).regex(/^[\w. :/@-]*$/),
  baseUrl: z.string().trim().max(400),
  transport: z.enum(["text", "tool"]),
  images: z.boolean(),
});
export type Profile = z.infer<typeof profileSchema>;
export const modelConfigSchema = profileSchema.extend({
  provider: providerId,
  apiKey: z.string().trim().max(500).regex(/^(?:[\x21-\x7e]{4,500})?$/).optional(),
}).check((ctx) => {
  const { provider, model, baseUrl, apiKey } = ctx.value;
  if (!model || !baseUrl || (provider !== "ollama" && provider !== "compatible" && !apiKey)) {
    ctx.issues.push({ code: "custom", message: "Model configuration is incomplete", input: ctx.value });
  }
});
export type ModelConfig = z.infer<typeof modelConfigSchema>;

const preferencesSchema = z.strictObject({
  provider: providerId,
  profiles: z.partialRecord(providerId, profileSchema),
  context: z.number().int().min(4).max(60),
  theme: z.enum(["light", "dark", "system"]),
});
export type Preferences = z.infer<typeof preferencesSchema>;
export const defaultPreferences: Preferences = { provider: "openai", profiles: {}, context: 24, theme: "system" };
const storedProvider = z.enum([...providerIds, "demo"]);
const storedPreferencesSchema = preferencesSchema.extend({
  provider: storedProvider,
  profiles: z.partialRecord(storedProvider, profileSchema),
});

export function restorePreferences(stored: unknown): Preferences {
  const parsed = storedPreferencesSchema.safeParse(stored);
  if (!parsed.success) return defaultPreferences;
  const { provider, profiles, ...preferences } = parsed.data;
  delete profiles.demo;
  const active = provider === "demo"
    ? providerIds.find((id) => profiles[id]?.model && profiles[id]?.baseUrl) ?? defaultPreferences.provider
    : provider;
  return { ...preferences, provider: active, profiles };
}

export function defaultProfile(provider: ProviderId): Profile {
  const entry = providers[provider];
  return { model: entry.model, baseUrl: entry.base, transport: "text", images: entry.images };
}

export function configuredProfile(preferences: Preferences, provider = preferences.provider) {
  return preferences.profiles[provider] ?? defaultProfile(provider);
}
