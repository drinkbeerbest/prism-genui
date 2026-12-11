"use client";

import { useEffect, useRef, useState } from "react";
import {
  configuredProfile, defaultPreferences, modelConfigSchema, type ModelConfig, type Preferences, type Profile, type ProviderId,
} from "@/lib/chat/config";
import { exampleReply, examples, type Example } from "@/lib/chat/demo";
import { buildRequest, ChatError, type Attachment, type Conversation, type Message } from "@/lib/chat/messages";
import { readClientEvents } from "@/lib/chat/streams";
import { deleteConversation, loadActive, loadWorkspace, putActive, putConversation, putPreferences } from "@/lib/chat/storage";

export const EXAMPLE_PREFIX = "example:";
export const NEW_CHAT = "new";
export const initialId = EXAMPLE_PREFIX + examples[0].id;

export function exampleConversation(example: Example): Conversation {
  return { id: EXAMPLE_PREFIX + example.id, title: example.title, updatedAt: 0, messages: [
    { id: example.id + "-prompt", role: "user", content: example.prompt },
    { id: example.id + "-reply", role: "assistant", content: exampleReply(example.id), model: "Prism Demo", status: "complete" },
  ] };
}

function newId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, "0")).join("");
}

const demoConversations = examples.map(exampleConversation);
const sortChats = (conversations: Conversation[]) => [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);

export function useWorkspace() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const [keys, setKeys] = useState<Partial<Record<ProviderId, string>>>({});
  const [active, setActive] = useState(initialId);
  const [ready, setReady] = useState(false);
  const [storageProblem, setStorageProblem] = useState(false);
  const [streaming, setStreaming] = useState<{ chat: string; message: string } | null>(null);
  const chats = useRef(new Map<string, Conversation>());
  const inFlight = useRef<{ chat: string; message: string; controller: AbortController } | null>(null);
  const writeQueue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let ignore = false;
    loadWorkspace().then(({ conversations, preferences }) => {
      if (ignore) return;
      chats.current = new Map(conversations.map((chat) => [chat.id, chat]));
      setConversations(sortChats(conversations));
      setPreferences(preferences);
      const stored = loadActive();
      if (stored && (stored === NEW_CHAT || demoConversations.some((chat) => chat.id === stored) || chats.current.has(stored))) {
        setActive(stored);
      }
    }).catch(() => { if (!ignore) setStorageProblem(true); })
      .finally(() => { if (!ignore) setReady(true); });
    return () => {
      ignore = true;
      inFlight.current?.controller.abort();
    };
  }, []);

  function queueWrite(write: () => Promise<void>) {
    writeQueue.current = writeQueue.current.then(write).catch(() => setStorageProblem(true));
  }

  function select(id: string) {
    setActive(id);
    putActive(id);
  }

  function update(chat: Conversation, persist = true) {
    chats.current.set(chat.id, chat);
    setConversations(sortChats([...chats.current.values()]));
    if (persist) queueWrite(() => putConversation(chat));
  }

  function patchMessage(chatId: string, id: string, patch: (message: Message) => Message, persist = false) {
    const chat = chats.current.get(chatId);
    if (!chat) return;
    update({ ...chat, messages: chat.messages.map((message) => message.id === id ? patch(message) : message) }, persist);
  }

  function savePreferences(next: Preferences) {
    setPreferences(next);
    queueWrite(() => putPreferences(next));
  }

  function saveSettings(provider: ProviderId, profile: Profile, key: string, context: number, theme: Preferences["theme"]) {
    setKeys((existing) => ({ ...existing, [provider]: key }));
    savePreferences({ provider, profiles: { ...preferences.profiles, [provider]: profile }, context, theme });
  }

  function configured(provider = preferences.provider): ModelConfig | null {
    const validated = modelConfigSchema.safeParse({ provider, ...configuredProfile(preferences, provider), apiKey: keys[provider] });
    return validated.success ? validated.data : null;
  }

  async function begin(chat: Conversation, config: ModelConfig) {
    const assistantId = newId();
    const controller = new AbortController();
    const job = { chat: chat.id, message: assistantId, controller };
    inFlight.current = job;
    setStreaming(job);
    update(chat);
    update({ ...chat, messages: [...chat.messages, {
      role: "assistant", content: "", id: assistantId, model: config.model,
    }] }, false);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildRequest(config, chat.messages, preferences.context)),
        signal: controller.signal,
      });
      for await (const event of readClientEvents(response)) {
        if (event.type === "delta") patchMessage(chat.id, assistantId, (message) => ({ ...message, content: message.content + event.text }));
        if (event.type === "notice") patchMessage(chat.id, assistantId, (message) => ({
          ...message, notices: [...new Set([...(message.notices ?? []), event.code])],
        }));
        if (event.type === "error") throw new ChatError(event.code);
        if (event.type === "done") patchMessage(chat.id, assistantId, (message) => ({ ...message, status: "complete" }), true);
      }
    } catch (error) {
      patchMessage(chat.id, assistantId, (message) => controller.signal.aborted
        ? { ...message, status: "stopped" }
        : { ...message, status: "error", error: error instanceof ChatError ? error.code : "interrupted" }, true);
    } finally {
      if (inFlight.current === job) {
        inFlight.current = null;
        setStreaming(null);
      }
    }
  }

  function send(content: string, attachments: Attachment[], config: ModelConfig) {
    if (inFlight.current || !ready || (!content.trim() && !attachments.length)) return false;
    const current = chats.current.get(active);
    const demo = demoConversations.find((chat) => chat.id === active);
    const userMessage: Message = { role: "user", id: newId(), content: content.trim(), ...(attachments.length ? { attachments } : {}) };
    const title = content.trim().replace(/\s+/g, " ").slice(0, 45) || attachments[0]?.name || "新对话";
    const chat: Conversation = {
      id: current?.id ?? newId(),
      title: current?.title ?? demo?.title ?? title,
      messages: [...(current?.messages ?? demo?.messages ?? []), userMessage],
      updatedAt: Date.now(),
    };
    if (active !== chat.id) select(chat.id);
    void begin(chat, config);
    return true;
  }

  function retry(config: ModelConfig) {
    const chat = chats.current.get(active);
    if (!chat || inFlight.current) return;
    const last = chat.messages.at(-1);
    if (last?.role !== "assistant" || !["error", "stopped"].includes(last.status ?? "")) return;
    void begin({ ...chat, messages: chat.messages.slice(0, -1), updatedAt: Date.now() }, config);
  }

  function rename(id: string, title: string) {
    const chat = chats.current.get(id);
    if (chat && title.trim()) update({ ...chat, title: title.trim().slice(0, 80) });
  }

  function remove(id: string) {
    if (inFlight.current?.chat === id) inFlight.current.controller.abort();
    chats.current.delete(id);
    setConversations(sortChats([...chats.current.values()]));
    queueWrite(() => deleteConversation(id));
    if (active === id) select(NEW_CHAT);
  }

  const current = conversations.find((chat) => chat.id === active) ?? demoConversations.find((chat) => chat.id === active);
  return {
    current, conversations, active, ready, storageProblem, preferences, keys, streaming,
    select, saveSettings, savePreferences, configured, send, retry, rename, remove,
    stop: () => inFlight.current?.controller.abort(),
  };
}
