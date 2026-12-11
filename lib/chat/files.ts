import { attachmentSchema, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_TEXT, type Attachment } from "./messages";

export const attachmentAccept = ".txt,.md,.csv,.tsv,.json,.log,.pdf,image/png,image/jpeg,image/webp,image/gif";
const imageTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const fileSizeLabel = "1.5 MB";

function asDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function readAttachment(file: File): Promise<Attachment> {
  if (!file.size || file.size > MAX_ATTACHMENT_BYTES) throw new Error(`文件须小于 ${fileSizeLabel}`);
  let draft: unknown;
  const name = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").slice(0, 160) || "attachment";
  const image = imageTypes.find((entry) => file.type === entry);
  if (image || file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const data = (await asDataUrl(file)).split(",")[1];
    draft = image ? { kind: "image", name, mime: image, data } : { kind: "pdf", name, mime: "application/pdf", data };
  } else if (file.type.startsWith("text/") || /\.(txt|md|csv|tsv|json|log)$/i.test(file.name)) {
    const text = await file.text();
    if (text.length > MAX_ATTACHMENT_TEXT) throw new Error("文本文件最多 30,000 个字符");
    draft = { kind: "text", name, text };
  } else throw new Error("支持文本、PDF、PNG、JPEG、WebP 和 GIF");
  const result = attachmentSchema.safeParse(draft);
  if (!result.success) throw new Error("无法读取此文件");
  return result.data;
}

export function downloadBlob(name: string, blob: Blob) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

export function downloadAttachment(file: Attachment) {
  const blob = file.kind === "text" ? new Blob([file.text], { type: "text/plain" })
    : new Blob([Uint8Array.from(atob(file.data), (char) => char.charCodeAt(0))], { type: file.mime });
  downloadBlob(file.name, blob);
}
