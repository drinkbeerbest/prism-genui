import type { Metadata } from "next";
import { headers } from "next/headers";
import "@fontsource-variable/dm-sans";
import "@fontsource/ibm-plex-mono/400.css";
import "katex/dist/katex.min.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Prism · 生成式 AI 工作台",
  description: "接入你的模型，在对话里探索图表、演示和交互组件。",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Reading headers renders the request-specific script nonce into the Next bootstrap.
  await headers();
  return <html lang="zh-CN" suppressHydrationWarning><body>{children}</body></html>;
}
