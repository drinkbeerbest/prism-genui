"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Eye, EyeOff, KeyRound, LockKeyhole, Settings2, X } from "lucide-react";
import {
  configuredProfile, modelConfigSchema, providerIds, providers, type Preferences, type Profile, type ProviderId,
} from "@/lib/chat/config";
import { ChatError, chatErrorMessages } from "@/lib/chat/messages";
import type { ProbeResult } from "@/lib/chat/probe";

export function Dialog({ title, children, onClose, className = "" }: {
  title: string; children: ReactNode; onClose: () => void; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className={`dialog ${className}`} aria-label={title}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog-content">{children}</div>
  </dialog>;
}

export function SettingsDialog({ initial, preferences, keys, onSave, onClose }: {
  initial: ProviderId;
  preferences: Preferences;
  keys: Partial<Record<ProviderId, string>>;
  onSave: (provider: ProviderId, profile: Profile, key: string, context: number, theme: Preferences["theme"]) => void;
  onClose: () => void;
}) {
  const [provider, setProvider] = useState(initial);
  const [profile, setProfile] = useState(() => configuredProfile(preferences, initial));
  const [apiKey, setApiKey] = useState(keys[initial] ?? "");
  const [visible, setVisible] = useState(false);
  const [context, setContext] = useState(preferences.context);
  const [theme, setTheme] = useState(preferences.theme);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState<"idle" | "testing" | "confirmed" | "reachable">("idle");
  const connectionRequest = useRef<AbortController | null>(null);
  const metadata = providers[provider];

  useEffect(() => () => connectionRequest.current?.abort(), []);

  function clearConnection() {
    connectionRequest.current?.abort();
    setConnection("idle");
    setError("");
  }

  function select(next: ProviderId) {
    clearConnection();
    setProvider(next);
    setProfile(configuredProfile(preferences, next));
    setApiKey(keys[next] ?? "");
    setVisible(false);
  }

  function updateProfile(change: Partial<Profile>) {
    clearConnection();
    setProfile((current) => ({ ...current, ...change }));
  }

  function readConfig() {
    const result = modelConfigSchema.safeParse({ provider, ...profile, apiKey });
    if (!result.success) {
      setError("请填写有效的模型名称、Base URL 和所需的 API Key。");
      return null;
    }
    try {
      const url = new URL(result.data.baseUrl);
      if (!["http:", "https:"].includes(url.protocol) || (url.protocol === "http:" && provider !== "ollama") ||
          url.username || url.password || url.hash || url.search) throw new Error("url");
      return result.data;
    } catch {
      setError("请输入有效的模型服务地址。公网模型须使用 HTTPS，地址中请勿包含凭据或查询参数。");
      return null;
    }
  }

  function save() {
    const config = readConfig();
    if (!config) return;
    const { apiKey: key = "", provider: id, ...saved } = config;
    onSave(id, saved, key, context, theme);
  }

  async function testConnection() {
    clearConnection();
    const config = readConfig();
    if (!config) return;

    const controller = new AbortController();
    connectionRequest.current = controller;
    setConnection("testing");
    try {
      const response = await fetch("/api/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
        signal: controller.signal,
      });
      const result = await response.json() as ProbeResult;
      if (!result.ok) throw new ChatError(result.code);
      if (!controller.signal.aborted) setConnection(result.note === "no-model-list" ? "reachable" : "confirmed");
    } catch (cause) {
      if (!controller.signal.aborted) {
        setConnection("idle");
        setError(cause instanceof ChatError ? chatErrorMessages[cause.code] : "连接测试中断，请重试。");
      }
    }
  }

  return <Dialog title="模型与偏好设置" onClose={onClose} className="settings-dialog">
    <header className="dialog-header">
      <div className="dialog-icon"><Settings2 size={21} /></div>
      <div><h2>模型与偏好设置</h2><p>选择服务商，接入你自己的模型。</p></div>
      <button className="icon-button dialog-close" aria-label="关闭设置" title="关闭设置" onClick={onClose}><X size={20} /></button>
    </header>
    <form onSubmit={(event) => { event.preventDefault(); save(); }}>
      <div className="settings-body">
        <div className="settings-provider-list" aria-label="选择服务商">
          {providerIds.map((id) => <button type="button" key={id} className={provider === id ? "selected" : ""}
            aria-pressed={provider === id} onClick={() => select(id)}>
            <i className={`provider-dot ${id}`} />{providers[id].label}{provider === id && <Check size={15} />}
          </button>)}
        </div>
        <div className="settings-fields">
          <label>模型名称<input required autoComplete="off" value={profile.model} placeholder={metadata.model || "你的模型 ID"}
            onChange={(event) => updateProfile({ model: event.currentTarget.value })} /></label>
          <label>Base URL<input required type="url" autoComplete="off" value={profile.baseUrl} placeholder={metadata.base || "https://your-endpoint.com/v1"}
            onChange={(event) => updateProfile({ baseUrl: event.currentTarget.value })} /></label>
          <label>API Key{provider === "compatible" || provider === "ollama" ? "（可选）" : ""}
            <div className="secret-field"><input autoComplete="off" spellCheck={false} type={visible ? "text" : "password"} value={apiKey}
              onChange={(event) => { clearConnection(); setApiKey(event.currentTarget.value); }} placeholder="输入你的 API Key" />
              <button type="button" className="icon-button" aria-label={visible ? "隐藏 API Key" : "显示 API Key"}
                onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
            </div>
          </label>
          {metadata.tools && <label>生成式 UI 输出
            <select value={profile.transport} onChange={(event) => updateProfile({
              transport: event.currentTarget.value === "tool" ? "tool" : "text",
            })}>
              <option value="text">文档协议</option><option value="tool">原生工具调用（可降级）</option>
            </select>
          </label>}
          <label className="settings-toggle"><input type="checkbox" checked={profile.images}
            onChange={(event) => updateProfile({ images: event.currentTarget.checked })} />将图片发送给支持视觉的模型</label>
          <div className="preferences-row">
            <label>上下文消息上限<select aria-label="上下文消息上限" value={context} onChange={(event) => setContext(Number(event.currentTarget.value))}>
              {[...new Set([8, 16, 24, 40, 60, context])].sort((a, b) => a - b).map((count) => <option key={count} value={count}>最近 {count} 条</option>)}
            </select></label>
            <label>主题<select aria-label="主题" value={theme} onChange={(event) => {
              const value = event.currentTarget.value;
              setTheme(value === "dark" || value === "light" ? value : "system");
            }}><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></label>
          </div>
          <p className="privacy-note">
            <LockKeyhole size={14} />API Key 仅保留在页面内存中，刷新后需重新填写。
          </p>
          {provider === "ollama" && <p className="privacy-note">本地地址相对于 Prism 服务端。自部署时可指定 PRISM_OLLAMA_URL。</p>}
          {error && <p role="alert" className="feedback-error">{error}</p>}
          {connection === "testing" && <p role="status" className="feedback-note">正在检查模型 API…</p>}
          {connection === "confirmed" && <p role="status" className="connection-confirmed"><Check size={15} />模型 API 连接成功。</p>}
          {connection === "reachable" && <p role="status" className="feedback-note">服务地址可达。发送消息可验证所选模型。</p>}
        </div>
      </div>
      <footer className="dialog-footer">
        <button type="button" className="secondary-button connection-test" title="通过模型列表检查服务连接"
          disabled={connection === "testing"} onClick={() => void testConnection()}>测试连接</button>
        <button type="button" className="secondary-button" onClick={onClose}>取消</button>
        <button type="submit" className="primary-button"><Check size={16} />保存设置</button></footer>
    </form>
  </Dialog>;
}

export function ModelPicker({ provider, profile, configured, onSelect, onConfigure }: {
  provider: ProviderId; profile: Profile; configured: boolean; onSelect: (provider: ProviderId) => void; onConfigure: () => void;
}) {
  const [open, setOpen] = useState(false);
  const element = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const model = profile.model || providers[provider].label;
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !element.current?.contains(event.target)) setOpen(false);
    };
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); toggle.current?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return <div className="model-picker" ref={element}>
    <button ref={toggle} className="model-button" type="button" onClick={() => setOpen(!open)}
      aria-label={configured ? `选择模型，当前 ${model}` : "选择模型"} aria-expanded={open}>
      {configured ? <i className={`provider-dot ${provider}`} /> : <KeyRound size={15} />}
      <span>{configured ? model : "选择模型"}</span><ChevronDown size={15} />
    </button>
    {open && <div className="model-menu">
      {providerIds.map((id) => <button key={id} type="button" aria-pressed={provider === id} onClick={() => {
        setOpen(false);
        toggle.current?.focus();
        onSelect(id);
      }}><i className={`provider-dot ${id}`} />{providers[id].label}{provider === id && <Check size={15} />}</button>)}
      <button type="button" className="configure-model" onClick={() => { setOpen(false); onConfigure(); }}>
        <KeyRound size={15} />配置模型
      </button>
    </div>}
  </div>;
}
