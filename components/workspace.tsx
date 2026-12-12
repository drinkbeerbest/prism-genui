"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import {
  ArrowDown, ArrowDownToLine, ChevronRight, Ellipsis, FlaskConical, KeyRound, Layers3, Menu,
  MessageCircle, Moon, PanelLeftClose, Pencil, Plus, Search, Settings2, Sparkles, Sun, Trash2, X,
} from "lucide-react";
import { configuredProfile, type ProviderId } from "@/lib/chat/config";
import { examples } from "@/lib/chat/examples";
import { downloadBlob } from "@/lib/chat/files";
import type { Conversation } from "@/lib/chat/messages";
import { panelIcons, PrismGlyph } from "./brand";
import { Composer } from "./composer";
import { MessageRow } from "./messages";
import { Dialog, ModelPicker, SettingsDialog } from "./settings";
import { EXAMPLE_PREFIX, NEW_CHAT, useWorkspace } from "./workspace-state";

const colorQuery = "(prefers-color-scheme: dark)";
const motionQuery = "(prefers-reduced-motion: reduce)";
const serverMedia = () => false;
const darkState = () => matchMedia(colorQuery).matches;
const motionState = () => matchMedia(motionQuery).matches;
function subscribeMedia(query: string, onChange: () => void) {
  const media = matchMedia(query);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
const subscribeDark = (onChange: () => void) => subscribeMedia(colorQuery, onChange);
const subscribeMotion = (onChange: () => void) => subscribeMedia(motionQuery, onChange);

function Sidebar({ active, conversations, opened, dark, ready, searchRef, onSelect, onClose, onSettings, onTheme, onRename, onRemove }: {
  active: string;
  conversations: Conversation[];
  opened: boolean;
  dark: boolean;
  ready: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  onSelect: (id: string) => void;
  onClose: () => void;
  onSettings: () => void;
  onTheme: () => void;
  onRename: (chat: Conversation) => void;
  onRemove: (chat: Conversation) => void;
}) {
  const [filter, setFilter] = useState("");
  const [menu, setMenu] = useState<string | null>(null);
  const needle = filter.trim().toLowerCase();
  const visible = conversations.filter((chat) => chat.title.toLowerCase().includes(needle));
  const visibleExamples = examples.filter((example) => !needle || (example.title + example.description).toLowerCase().includes(needle));

  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest(".history-menu-area")) setMenu(null);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setMenu(null); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);

  return <aside className={`sidebar ${opened ? "sidebar-open" : ""}`} aria-label="工作区导航">
    <header className="sidebar-header">
      <button className="wordmark" type="button" onClick={() => onSelect(NEW_CHAT)} aria-label="Prism 首页">
        <span className="brand-mark"><PrismGlyph size={24} /></span>
        <span><strong>Prism<span className="brand-period">.</span></strong><small>生成式 AI 工作台</small></span>
      </button>
      <button type="button" className="icon-button mobile-close" aria-label="关闭导航" title="关闭导航" onClick={onClose}>
        <PanelLeftClose size={19} />
      </button>
    </header>

    <button type="button" className="new-chat" onClick={() => onSelect(NEW_CHAT)}><Plus size={21} strokeWidth={2} />新建对话</button>

    <div className="sidebar-scroll">
      <label className="sidebar-search"><Search size={17} /><input ref={searchRef} value={filter} type="search" aria-label="搜索对话"
        placeholder="搜索对话" onChange={(event) => setFilter(event.currentTarget.value)} />
        {filter ? <button type="button" className="clear-search" onClick={() => setFilter("")} aria-label="清除搜索"><X size={14} /></button> :
          <kbd title="Ctrl 或 Command + K">⌘ K</kbd>}
      </label>
      <nav className="sidebar-section" aria-label="对话历史">
        <h2>对话历史</h2>
        {ready && !visible.length && <p className="history-empty">{needle ? "没有匹配的对话" : "暂无历史对话"}</p>}
        {visible.map((chat) => <div className={`history-row ${active === chat.id ? "nav-active" : ""}`} key={chat.id}>
          <button type="button" className="nav-item history-item" onClick={() => onSelect(chat.id)} title={chat.title}
            aria-current={active === chat.id ? "page" : undefined}><MessageCircle size={16} /><span>{chat.title}</span></button>
          <div className="history-menu-area">
            <button type="button" className="icon-button history-more" aria-label={`${chat.title}的操作`} aria-expanded={menu === chat.id}
              onClick={() => setMenu(menu === chat.id ? null : chat.id)}><Ellipsis size={17} /></button>
            {menu === chat.id && <div className="history-menu">
              <button type="button" onClick={() => { setMenu(null); onRename(chat); }}><Pencil size={14} />重命名</button>
              <button type="button" className="danger-text" onClick={() => { setMenu(null); onRemove(chat); }}><Trash2 size={14} />删除</button>
            </div>}
          </div>
        </div>)}
      </nav>
      <nav className="sidebar-section examples-section" aria-label="组件示例">
        <h2>组件示例</h2>
        {visibleExamples.map((example) => {
          const Icon = panelIcons[example.icon];
          const id = EXAMPLE_PREFIX + example.id;
          return <button type="button" className={`nav-item ${active === id ? "nav-active" : ""}`} aria-current={active === id ? "page" : undefined}
            onClick={() => onSelect(id)} key={id}>
            <Icon size={17} strokeWidth={1.85} /><span>{example.title}</span>{active === id && <ChevronRight className="nav-chevron" size={15} />}
          </button>;
        })}
      </nav>
    </div>

    <footer className="sidebar-footer">
      <button type="button" className="nav-item" onClick={onSettings}><Settings2 size={17} /><span>模型与偏好设置</span></button>
      <button type="button" className="nav-item" onClick={onTheme}>{dark ? <Sun size={17} /> : <Moon size={17} />}<span>{dark ? "切换浅色主题" : "切换深色主题"}</span></button>
      <div className="workspace-status"><i /><span>本地工作区</span></div>
    </footer>
  </aside>;
}

function EmptyChat({ configured, ready, onConnect }: { configured: boolean; ready: boolean; onConnect: () => void }) {
  return <div className="welcome">
    <span className="welcome-mark"><PrismGlyph size={37} /></span>
    {configured ? <>
      <h1>今天想探索什么？</h1>
      <p>直接提问，模型会根据回答需要生成图表和交互组件。</p>
    </> : <>
      <h1>接入模型，开始对话</h1>
      <p>配置模型 API，或连接本地 Ollama。</p>
      <button type="button" className="primary-button connect-button" disabled={!ready} onClick={onConnect}>
        <KeyRound size={17} />配置模型 API
      </button>
    </>}
  </div>;
}

export default function Workspace() {
  const workspace = useWorkspace();
  const { active, current, preferences, ready, streaming } = workspace;
  const systemDark = useSyncExternalStore(subscribeDark, darkState, serverMedia);
  const reduced = useSyncExternalStore(subscribeMotion, motionState, serverMedia);
  const dark = preferences.theme === "dark" || (preferences.theme === "system" && systemDark);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settings, setSettings] = useState<ProviderId | null>(null);
  const [edit, setEdit] = useState<{ kind: "rename" | "delete"; chat: Conversation } | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [showJump, setShowJump] = useState(false);
  const ignoreScroll = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const isExample = active.startsWith(EXAMPLE_PREFIX);
  const profile = configuredProfile(preferences);
  const modelConfigured = ready && Boolean(workspace.configured());
  const isStreaming = streaming?.chat === active;

  useEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; }, [dark]);

  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSidebarOpen(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      }
      if (event.key === "Escape") setSidebarOpen(false);
    };
    document.addEventListener("keydown", shortcuts);
    return () => document.removeEventListener("keydown", shortcuts);
  }, []);

  useEffect(() => {
    ignoreScroll.current = false;
    const element = scroller.current;
    if (element && !active.startsWith(EXAMPLE_PREFIX)) element.scrollTop = element.scrollHeight;
    else if (element) element.scrollTop = 0;
  }, [active]);

  useEffect(() => {
    const element = scroller.current;
    if (element && isStreaming && !ignoreScroll.current) element.scrollTop = element.scrollHeight;
  }, [isStreaming, current?.messages]);

  function select(id: string) {
    workspace.select(id);
    setSidebarOpen(false);
    setShowJump(false);
  }

  function chooseProvider(provider: ProviderId) {
    if (!ready) return;
    if (preferences.profiles[provider] && workspace.configured(provider)) workspace.savePreferences({ ...preferences, provider });
    else setSettings(provider);
  }

  function start(content: string, files: Parameters<typeof workspace.send>[1]) {
    const config = workspace.configured();
    if (!config) { setSettings(preferences.provider); return false; }
    ignoreScroll.current = false;
    setShowJump(false);
    return workspace.send(content, files, config);
  }

  function retry() {
    const config = workspace.configured();
    if (!config) { setSettings(preferences.provider); return; }
    ignoreScroll.current = false;
    workspace.retry(config);
  }

  function exportChat() {
    if (!current) return;
    const name = current.title.replace(/[<>:"/\\|?*]/g, "_");
    downloadBlob(`${name}.json`, new Blob([JSON.stringify(current, null, 2)], { type: "application/json" }));
  }

  return <div className="app-shell">
    <a href="#conversation" className="skip-link">跳到对话</a>
    {sidebarOpen && <button className="sidebar-overlay" type="button" onClick={() => setSidebarOpen(false)} aria-label="关闭导航遮罩" />}
    <Sidebar active={active} conversations={workspace.conversations} opened={sidebarOpen} dark={dark} ready={ready} searchRef={searchRef}
      onSelect={select} onClose={() => setSidebarOpen(false)} onSettings={() => { if (ready) setSettings(preferences.provider); }}
      onTheme={() => { if (ready) workspace.savePreferences({ ...preferences, theme: dark ? "light" : "dark" }); }}
      onRename={(chat) => { setEdit({ kind: "rename", chat }); setTitleDraft(chat.title); }}
      onRemove={(chat) => setEdit({ kind: "delete", chat })} />

    <main className="workspace">
      <header className="topbar">
        <div className="breadcrumbs">
          <button type="button" className="icon-button mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="打开导航" aria-expanded={sidebarOpen}>
            <Menu size={21} />
          </button>
          <span className="breadcrumb-root"><Layers3 size={17} />工作台</span>
          <ChevronRight size={14} className="breadcrumb-chevron" />
          <span className="breadcrumb-current">{current?.title ?? "新对话"}</span>
        </div>
        <div className="topbar-actions">
          <ModelPicker provider={preferences.provider} profile={profile} configured={modelConfigured} onSelect={chooseProvider}
            onConfigure={() => { if (ready) setSettings(preferences.provider); }} />
          <span className="topbar-divider" />
          <button type="button" className="export-button" onClick={exportChat} disabled={!current?.messages.length} title="导出对话" aria-label="导出对话">
            <ArrowDownToLine size={17} /><span>导出</span>
          </button>
        </div>
      </header>
      {workspace.storageProblem && <p className="storage-banner" role="status">无法写入浏览器存储，当前页面仍可继续对话。</p>}
      <div className="conversation-area">
        <div className="conversation-scroll" id="conversation" ref={scroller} tabIndex={-1}
          onScroll={(event) => {
            const element = event.currentTarget;
            const away = element.scrollHeight - element.scrollTop - element.clientHeight > 125;
            ignoreScroll.current = away;
            setShowJump(away && !isExample);
          }}>
          <div className={`conversation-inner ${current ? "" : "conversation-empty"}`}>
            {current ? <>
              <div className="conversation-heading">
                {isExample && <div className="conversation-kicker"><FlaskConical size={15} />组件示例</div>}
                <h1>{current.title}</h1>
              </div>
              <div className="messages">
                {current.messages.map((message, index) => <MessageRow key={message.id} message={message} dark={dark} reduced={reduced}
                  streaming={streaming?.message === message.id} onRetry={!streaming && index === current.messages.length - 1 ? retry : undefined} />)}
              </div>
            </> : <EmptyChat configured={modelConfigured} ready={ready} onConnect={() => setSettings(preferences.provider)} />}
          </div>
        </div>
        {showJump && <button type="button" className="jump-button" title="跳到最新消息" aria-label="跳到最新消息" onClick={() => {
          const element = scroller.current;
          if (element) element.scrollTo({ top: element.scrollHeight, behavior: reduced ? "instant" : "smooth" });
        }}><ArrowDown size={18} /></button>}
      </div>
      <Composer busy={Boolean(streaming)} ready={ready} onSend={start} onStop={workspace.stop} />
    </main>

    {settings && <SettingsDialog initial={settings} preferences={preferences} keys={workspace.keys}
      onSave={(provider, profile, key, context, theme) => {
        workspace.saveSettings(provider, profile, key, context, theme);
        setSettings(null);
      }} onClose={() => setSettings(null)} />}
    {edit && <Dialog title={edit.kind === "rename" ? "重命名对话" : "删除对话"} onClose={() => setEdit(null)} className="small-dialog">
      <header className="dialog-header">
        <div className="dialog-icon">{edit.kind === "rename" ? <Pencil size={19} /> : <Trash2 size={19} />}</div>
        <h2>{edit.kind === "rename" ? "重命名对话" : "删除对话"}</h2>
        <button className="icon-button dialog-close" aria-label="关闭" onClick={() => setEdit(null)}><X size={19} /></button>
      </header>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (edit.kind === "rename") workspace.rename(edit.chat.id, titleDraft);
        else workspace.remove(edit.chat.id);
        setEdit(null);
      }}>
        <div className="small-dialog-body">
          {edit.kind === "rename" ? <label>对话名称<input value={titleDraft} onChange={(event) => setTitleDraft(event.currentTarget.value)}
            required maxLength={80} /></label> : <p>从此浏览器删除「{edit.chat.title}」及其中的所有消息？</p>}
        </div>
        <footer className="dialog-footer"><button type="button" className="secondary-button" onClick={() => setEdit(null)}>取消</button>
          <button type="submit" className={edit.kind === "rename" ? "primary-button" : "danger-button"}>
            {edit.kind === "rename" ? <Sparkles size={15} /> : <Trash2 size={15} />}{edit.kind === "rename" ? "保存名称" : "删除对话"}
          </button></footer>
      </form>
    </Dialog>}
  </div>;
}
