"use client";

import { memo, useMemo, useState } from "react";
import { AlertCircle, Check, Copy, FileText, ImageIcon, Layers3, RotateCcw } from "lucide-react";
import { parseReply } from "@/lib/genui/parse";
import type { ErrorCode, Message, NoticeCode } from "@/lib/chat/messages";
import { downloadAttachment } from "@/lib/chat/files";
import { PrismGlyph } from "./brand";
import { Markdown } from "./markdown";
import { UIErrorBoundary, UIHost, extensionSchemas } from "./ui-renderer";

export const errors: Record<ErrorCode, string> = {
  request: "请求格式无效。",
  config: "无法使用当前模型配置。请检查模型名称、Base URL 和文件支持。",
  endpoint: "无法连接该 Base URL。云端模型需要公开的 HTTPS 地址，Ollama 可使用配置允许的本地地址。",
  auth: "模型服务拒绝了凭据。请检查 API Key 和模型权限。",
  rate: "模型服务已限流或额度不足，可以稍后重试。",
  upstream: "模型服务暂时无法响应。你可以重试此消息。",
  interrupted: "回复流中断，已收到的内容已保留。",
  limit: "输入或输出超出长度限制，可缩短内容后重试。",
  blocked: "模型服务因内容策略中止了回复。",
};
const notices: Record<NoticeCode, string> = {
  tool_fallback: "当前模型已改用文本协议生成组件。",
  attachment_fallback: "当前模型未收到部分图片或 PDF。附件仍保存在浏览器。",
};

function AssistantReply({ message, streaming, dark, reduced }: { message: Message; streaming: boolean; dark: boolean; reduced: boolean }) {
  const segments = useMemo(() => parseReply(message.content, streaming, extensionSchemas), [message.content, streaming]);
  return <>
    {segments.map((segment, index) => {
      switch (segment.kind) {
        case "markdown": return <Markdown key={index}>{segment.text}</Markdown>;
        case "ui": return <UIErrorBoundary key={index}><UIHost document={segment.document} dark={dark} reduced={reduced} /></UIErrorBoundary>;
        case "pending": return <div key={index} className="ui-pending" role="status"><Layers3 size={17} />正在生成交互组件…</div>;
        case "error": {
          const reason = segment.reason === "version" ? "此组件使用了暂不支持的协议版本。" :
            segment.reason === "size" ? "此组件超出渲染限制。" : "此组件的结构不完整或无效。";
          return <details key={index} className="ui-problem">
            <summary><AlertCircle size={16} />{reason}<span>查看原文</span></summary><pre>{segment.raw || "（空）"}</pre>
          </details>;
        }
      }
    })}
    {streaming && !message.content && <div className="thinking" role="status"><i /><i /><i /><span>正在思考</span></div>}
    {message.notices?.map((notice) => <p className="feedback-note" key={notice}>{notices[notice]}</p>)}
    {message.status === "stopped" && <p className="feedback-note">已停止生成。</p>}
    {message.error && <p className="feedback-error" role="alert"><AlertCircle size={16} />{errors[message.error]}</p>}
  </>;
}

export const MessageRow = memo(function MessageRow({ message, streaming = false, dark, reduced, onRetry }: {
  message: Message; streaming?: boolean; dark: boolean; reduced: boolean; onRetry?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  if (message.role === "user") return <article className="user-row" aria-label="你的消息">
    <div className="user-bubble">
      {message.attachments?.length ? <div className="attachment-list">
        {message.attachments.map((file, index) => {
          const Icon = file.kind === "image" ? ImageIcon : FileText;
          return <button className="attachment-chip" key={index} onClick={() => downloadAttachment(file)} title={`下载 ${file.name}`}>
            <Icon size={15} /><span>{file.name}</span>
          </button>;
        })}
      </div> : null}
      {message.content && <p>{message.content}</p>}
    </div>
  </article>;

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setCopyError(false);
      setTimeout(() => setCopied(false), 1_800);
    } catch {
      setCopyError(true);
      setTimeout(() => setCopyError(false), 2_500);
    }
  }

  return <article className="assistant-row" aria-label="助手回复">
    <header className="assistant-heading"><span className="response-mark"><PrismGlyph size={17} /></span>
      <strong>Prism</strong>{message.model && <span className="assistant-model">{message.model}</span>}
    </header>
    <div className="assistant-content">
      <AssistantReply message={message} streaming={streaming} dark={dark} reduced={reduced} />
      {streaming && message.content && <span className="stream-caret" aria-label="正在生成" />}
      {!streaming && <div className="message-actions">
        {message.content && <button type="button" className="icon-button" aria-label={copied ? "已复制" : "复制回复"}
          title={copied ? "已复制" : "复制回复"} onClick={() => void copy()}>{copied ? <Check size={16} /> : <Copy size={15} />}</button>}
        {copyError && <span role="status">无法访问剪贴板</span>}
        {onRetry && (message.status === "stopped" || message.status === "error") && <button type="button" className="text-button" onClick={onRetry}>
          <RotateCcw size={15} />重试
        </button>}
      </div>}
    </div>
  </article>;
});
