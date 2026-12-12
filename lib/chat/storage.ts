import { openDB } from "idb";
import { restorePreferences, type Preferences } from "./config";
import type { Conversation } from "./messages";

let database: ReturnType<typeof connect> | undefined;
function connect() {
  return openDB("prism-workspace", 1, {
    upgrade(db) {
      db.createObjectStore("conversations", { keyPath: "id" });
      db.createObjectStore("preferences");
    },
  });
}
const db = () => database ??= connect();

export async function loadWorkspace(): Promise<{ conversations: Conversation[]; preferences: Preferences }> {
  const storage = await db();
  const [conversations, stored] = await Promise.all([
    storage.getAll("conversations") as Promise<Conversation[]>,
    storage.get("preferences", "workspace"),
  ]);
  return { conversations, preferences: restorePreferences(stored) };
}

export async function putConversation(conversation: Conversation) {
  await (await db()).put("conversations", conversation);
}
export async function deleteConversation(id: string) {
  await (await db()).delete("conversations", id);
}
export async function putPreferences(preferences: Preferences) {
  await (await db()).put("preferences", preferences, "workspace");
}

const activeKey = "prism:active";
export function loadActive() {
  try { return localStorage.getItem(activeKey); } catch { return null; }
}
export function putActive(id: string) {
  try { localStorage.setItem(activeKey, id); } catch { /* IndexedDB can still store messages. */ }
}
