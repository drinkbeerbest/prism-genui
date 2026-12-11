"use client";

import { useRef, useState } from "react";
import { ArrowUp, FileText, ImageIcon, Paperclip, Square, X } from "lucide-react";
import { attachmentAccept, readAttachment } from "@/lib/chat/files";
import { MAX_ATTACHMENTS, MAX_PROMPT_CHARS, type Attachment } from "@/lib/chat/messages";

export function Composer({ busy, ready, onSend, onStop }: {
  busy: boolean; ready: boolean; onSend: (content: string, attachments: Attachment[]) => boolean; onStop: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [fileError, setFileError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const textInput = useRef<HTMLTextAreaElement>(null);
  const canSend = ready && !uploading && Boolean(draft.trim() || attachments.length);

  function submit() {
    if (!canSend || busy) return;
    if (onSend(draft, attachments)) {
      setDraft("");
      setAttachments([]);
      setFileError("");
      if (textInput.current) textInput.current.style.height = "";
    }
  }

  async function attach(files: FileList | null) {
    if (!files?.length) return;
    const room = MAX_ATTACHMENTS - attachments.length;
    setUploading(true);
    const results = await Promise.allSettled(Array.from(files).slice(0, room).map(readAttachment));
    const uploaded = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    const failed = results.find((result) => result.status === "rejected");
    setAttachments((current) => [...current, ...uploaded].slice(0, MAX_ATTACHMENTS));
    setFileError(failed?.reason instanceof Error ? failed.reason.message : files.length > room ? "每条消息最多附加 3 个文件。" : "");
    setUploading(false);
  }

  return <section className="composer-region" aria-label="撰写消息">
    <div className="composer-wrap">
      <form className="composer" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        {attachments.length > 0 && <div className="attachment-list composer-attachments">
          {attachments.map((file, index) => {
            const Icon = file.kind === "image" ? ImageIcon : FileText;
            return <span className="attachment-chip" key={index}><Icon size={15} /><span>{file.name}</span>
              <button type="button" aria-label={`移除 ${file.name}`} onClick={() => setAttachments(attachments.filter((_, item) => item !== index))}>
                <X size={14} />
              </button></span>;
          })}
        </div>}
        <textarea ref={textInput} rows={1} aria-label="消息" maxLength={MAX_PROMPT_CHARS} value={draft}
          placeholder="问个问题，或试试让 Prism 生成交互演示…" onChange={(event) => {
            setDraft(event.currentTarget.value);
            event.currentTarget.style.height = "";
            event.currentTarget.style.height = `${Math.min(150, event.currentTarget.scrollHeight)}px`;
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault();
              submit();
            }
          }} />
        <div className="composer-tools">
          <button type="button" className="composer-attach" title="添加附件" aria-label="添加附件"
            disabled={uploading || attachments.length >= MAX_ATTACHMENTS} onClick={() => fileInput.current?.click()}>
            <Paperclip size={18} /><span>{uploading ? "读取中" : "附件"}</span>
          </button>
          <input ref={fileInput} type="file" multiple hidden accept={attachmentAccept} onChange={(event) => {
            void attach(event.currentTarget.files);
            event.currentTarget.value = "";
          }} />
          <div className="composer-right">
            <span className="keyboard-hint"><kbd>↵</kbd> 发送</span>
            {busy ? <button type="button" className="send-button" aria-label="停止生成" title="停止生成" onClick={onStop}><Square size={15} fill="currentColor" /></button>
              : <button type="submit" className="send-button" aria-label="发送消息" title="发送消息" disabled={!canSend}><ArrowUp size={21} /></button>}
          </div>
        </div>
      </form>
      {fileError ? <p role="alert" className="composer-caption feedback-error">{fileError}</p> :
        <p className="composer-caption">对话历史保存在此浏览器</p>}
    </div>
  </section>;
}
