export function safeHttps(value: string): string {
  try {
    if (!/^https:\/\//i.test(value)) return "";
    const url = new URL(value);
    const host = url.hostname;
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !host.includes(".") || host.endsWith(".") || host.includes(":") ||
        /^\d+(?:\.\d+){3}$/.test(host) ||
        /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion|home\.arpa)$/i.test(host)) return "";
    return url.href;
  } catch { return ""; }
}
