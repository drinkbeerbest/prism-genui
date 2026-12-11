"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Eye, EyeOff, KeyRound, LockKeyhole, Plus, Settings2, X } from "lucide-react";
import {
  configuredProfile, modelConfigSchema, providerIds, providers, type Preferences, type Profile, type ProviderId,
} from "@/lib/chat/config";

const probeMessages: Record<string, string> = {
  request: "请求格式不正确。",
  config: "配置不完整或地址不合法。",
  endpoint: "地址被拒绝：公网模型需 HTTPS 与 443 端口，且不能是私网地址或重定向。",
  auth: "认证失败：API Key 无效或没有权限。",
  rate: "上游限流，请稍后再试。",
  upstream: "上游服务返回错误。",
  interrupted: "连接超时或已中断。",
  limit: "请求超出限制。",
  blocked: "请求被拒绝。",
};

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
  const [testing, setTesting] = useState(false);
  const [probe, setProbe] = useState<{ ok: boolean; message: string } | null>(null);
  const metadata = providers[provider];

  function select(next: ProviderId) {
    setProvider(next);
    setProfile(configuredProfile(preferences, next));
    setApiKey(keys[next] ?? "");
    setVisible(false);
    setError("");
    setProbe(null);
  }

  function validated() {
    const result = modelConfigSchema.safeParse({ provider, ...profile, apiKey });
    if (!result.success) { setError("请填写有效的模型名称、Base URL 和所需的 API Key。"); return null; }
    if (provider !== "demo") {
      try {
        const url = new URL(profile.baseUrl);
        if (!["http:", "https:"].includes(url.protocol) || (url.protocol === "http:" && provider !== "ollama") ||
            url.username || url.password || url.hash || url.search) throw new Error("url");
      } catch { setError("请输入有效的模型服务地址。公网模型须使用 HTTPS，地址中请勿包含凭据或查询参数。"); return null; }
    }
    setError("");
    return result.data;
  }

  function save() {
    const config = validated();
    if (!config) return;
    const { apiKey: key = "", provider: id, ...saved } = config;
    onSave(id, saved, key, context, theme);
  }

  async function test() {
    const config = validated();
    if (!config) return;
    setTesting(true);
    setProbe(null);
    try {
      const response = await fetch("/api/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const result = await response.json().catch(() => null) as
        { ok: true; note?: string } | { ok: false; code: string } | null;
      if (!result) setProbe({ ok: false, message: "无法读取服务端响应。" });
      else if (result.ok) setProbe({ ok: true, message: result.note === "no-model-list"
        ? "地址可达，但该端点未提供模型列表接口，无法校验 Key。"
        : "连接成功，地址与 API Key 可用。" });
      else setProbe({ ok: false, message: probeMessages[result.code] ?? "连接失败，请检查配置。" });
    } catch {
      setProbe({ ok: false, message: "网络错误，无法连接 Prism 服务端。" });
    } finally { setTesting(false); }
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
          {provider === "demo" ? <div className="demo-config"><div className="dialog-icon"><Plus size={19} /></div>
            <div><strong>Prism Demo</strong><p>使用内置演示体验生成式组件，无需 API Key。</p></div></div> : <>
            <label>模型名称<input required autoComplete="off" value={profile.model} placeholder={metadata.model || "你的模型 ID"}
              onChange={(event) => { setProfile({ ...profile, model: event.currentTarget.value }); setProbe(null); }} /></label>
            <label>Base URL<input required type="url" autoComplete="off" value={profile.baseUrl} placeholder={metadata.base || "https://your-endpoint.com/v1"}
              onChange={(event) => { setProfile({ ...profile, baseUrl: event.currentTarget.value }); setProbe(null); }} /></label>
            {provider !== "ollama" && <label>API Key{provider === "compatible" ? "（可选）" : ""}
              <div className="secret-field"><input autoComplete="off" spellCheck={false} type={visible ? "text" : "password"} value={apiKey}
                onChange={(event) => { setApiKey(event.currentTarget.value); setProbe(null); }} placeholder="输入你的 API Key" />
                <button type="button" className="icon-button" aria-label={visible ? "隐藏 API Key" : "显示 API Key"}
                  onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              </div>
            </label>}
            {metadata.tools && <label>生成式 UI 输出
              <select value={profile.transport} onChange={(event) => setProfile({
                ...profile, transport: event.currentTarget.value === "tool" ? "tool" : "text",
              })}>
                <option value="text">文档协议</option><option value="tool">原生工具调用（可降级）</option>
              </select>
            </label>}
            <label className="settings-toggle"><input type="checkbox" checked={profile.images}
              onChange={(event) => setProfile({ ...profile, images: event.currentTarget.checked })} />将图片发送给支持视觉的模型</label>
          </>}
          <div className="preferences-row">
            <label>上下文消息上限<select aria-label="上下文消息上限" value={context} onChange={(event) => setContext(Number(event.currentTarget.value))}>
              {[...new Set([8, 16, 24, 40, 60, context])].sort((a, b) => a - b).map((count) => <option key={count} value={count}>最近 {count} 条</option>)}
            </select></label>
            <label>主题<select aria-label="主题" value={theme} onChange={(event) => {
              const value = event.currentTarget.value;
              setTheme(value === "dark" || value === "light" ? value : "system");
            }}><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></label>
          </div>
          {provider !== "demo" && <p className="privacy-note">
            <LockKeyhole size={14} />API Key 仅保留在页面内存中，刷新后需重新填写。
          </p>}
          {provider === "ollama" && <p className="privacy-note">本地地址相对于 Prism 服务端。自部署时可指定 PRISM_OLLAMA_URL。</p>}
          {error && <p role="alert" className="feedback-error">{error}</p>}
          {probe && <p role="status" className={probe.ok ? "feedback-success" : "feedback-error"}>{probe.message}</p>}
        </div>
      </div>
      <footer className="dialog-footer">
        {provider !== "demo" && <button type="button" className="secondary-button test-button" onClick={test} disabled={testing}>
          {testing ? "测试中…" : "测试连接"}</button>}
        <button type="button" className="secondary-button" onClick={onClose}>取消</button>
        <button type="submit" className="primary-button"><Check size={16} />保存设置</button></footer>
    </form>
  </Dialog>;
}

export function ModelPicker({ provider, profile, onSelect, onConfigure }: {
  provider: ProviderId; profile: Profile; onSelect: (provider: ProviderId) => void; onConfigure: () => void;
}) {
  const [open, setOpen] = useState(false);
  const element = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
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
      aria-label={`选择模型，当前 ${profile.model || providers[provider].label}`} aria-expanded={open}>
      <i className={`provider-dot ${provider}`} /><span>{profile.model || providers[provider].label}</span><ChevronDown size={15} />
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
