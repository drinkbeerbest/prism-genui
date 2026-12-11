"use client";

import { memo, useState } from "react";
import { ExternalLink, ImageIcon } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import { safeHttps } from "@/lib/genui/resources";

export function ImageGate({ src, alt }: { src: string; alt: string }) {
  const [approved, setApproved] = useState("");
  const [failed, setFailed] = useState("");
  const safe = safeHttps(src);
  if (!safe) return <span className="resource-note"><ImageIcon size={15} />{alt || "图片"} · 地址不可用</span>;
  if (approved === safe && failed !== safe) {
    // Remote images load only after user interaction and without cross-origin credentials.
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="message-image" src={safe} alt={alt} crossOrigin="anonymous" referrerPolicy="no-referrer"
      loading="lazy" onError={() => setFailed(safe)} />;
  }
  if (failed === safe) return <a className="resource-note" href={safe} target="_blank" rel="noreferrer noopener">
    <ExternalLink size={15} />打开图片源 · {alt || new URL(safe).hostname}
  </a>;
  return <button type="button" className="resource-note" onClick={() => setApproved(safe)}
    title={new URL(safe).hostname}><ImageIcon size={15} />加载外部图片{alt ? ` · ${alt}` : ""}</button>;
}

export const Markdown = memo(function Markdown({ children }: { children: string }) {
  return <div className="markdown">
    <ReactMarkdown
      skipHtml
      urlTransform={safeHttps}
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[[rehypeKatex, { trust: false, maxExpand: 120, maxSize: 10 }], rehypeHighlight]}
      components={{
        a: ({ href, children }) => href
          ? <a href={href} target="_blank" rel="noreferrer noopener">{children}<ExternalLink size={12} aria-hidden="true" /></a>
          : <span>{children}</span>,
        img: ({ src, alt }) => <ImageGate src={typeof src === "string" ? src : ""} alt={alt ?? ""} />,
        table: ({ children }) => <div className="table-scroll"><table>{children}</table></div>,
      }}
    >{children}</ReactMarkdown>
  </div>;
});
