import { z } from "zod";
import { modelConfigSchema, type ModelConfig } from "./config";

export const MAX_ATTACHMENT_BYTES = 1_500_000;
export const MAX_ATTACHMENTS = 3;
export const MAX_REQUEST_BYTES = 8_000_000;
export const MAX_ANSWER_CHARS = 110_000;
export const MAX_PROMPT_CHARS = 20_000;
export const MAX_ATTACHMENT_TEXT = 30_000;
const fileName = z.string().min(1).max(160).regex(/^[^\u0000-\u001f\u007f/\\]+$/);
const base64 = z.string().min(4).max(Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/).refine((data) => data.length % 4 === 0);
export const attachmentSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("text"), name: fileName, text: z.string().max(MAX_ATTACHMENT_TEXT) }),
  z.strictObject({ kind: z.literal("image"), name: fileName,
    mime: z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"]), data: base64 }),
  z.strictObject({ kind: z.literal("pdf"), name: fileName, mime: z.literal("application/pdf"), data: base64 }),
]);
export type Attachment = z.infer<typeof attachmentSchema>;

export const wireMessageSchema = z.strictObject({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(MAX_ANSWER_CHARS),
  attachments: z.array(attachmentSchema).max(MAX_ATTACHMENTS).optional(),
}).refine((message) => message.role === "user" || !message.attachments?.length);

export type WireMessage = z.infer<typeof wireMessageSchema>;
export const chatRequestSchema = z.strictObject({
  config: modelConfigSchema,
  messages: z.array(wireMessageSchema).min(1).max(60),
}).refine(({ messages }) => {
  const latest = messages.at(-1);
  return latest?.role === "user" &&
    Boolean(latest.content.trim() || latest.attachments?.length) &&
    messages.every((message) => message.role !== "user" || message.content.length <= MAX_PROMPT_CHARS);
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

export type ErrorCode = "request" | "config" | "endpoint" | "auth" | "rate" | "upstream" | "interrupted" | "limit" | "blocked";
export type NoticeCode = "tool_fallback" | "attachment_fallback";
export type StreamEvent =
  | { type: "delta"; text: string }
  | { type: "notice"; code: NoticeCode }
  | { type: "error"; code: ErrorCode }
  | { type: "done" };

export class ChatError extends Error {
  constructor(readonly code: ErrorCode) { super(code); this.name = "ChatError"; }
}

export type Message = WireMessage & {
  id: string;
  status?: "complete" | "stopped" | "error";
  error?: ErrorCode;
  notices?: NoticeCode[];
  model?: string;
};
export type Conversation = {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
};

export function buildRequest(config: ModelConfig, messages: Message[], windowSize: number): ChatRequest {
  const selected: WireMessage[] = [];
  let budget = 90_000;
  for (const message of messages.slice(-windowSize).reverse()) {
    const latest = selected.length === 0;
    const text = message.content;
    if (!text && (!message.attachments?.length || !latest)) continue;
    if (!latest && budget <= 0) break;
    const content = latest ? text : text.slice(0, budget);
    if (!content && !latest) continue;
    budget -= content.length;
    selected.unshift({ role: message.role, content, attachments: latest ? message.attachments : undefined });
  }
  // A context window may cut through a pair, so start it at the first user turn.
  const firstUser = selected.findIndex((message) => message.role === "user");
  return { config, messages: selected.slice(Math.max(0, firstUser)) };
}
