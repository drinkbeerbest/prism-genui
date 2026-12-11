import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { Agent, EnvHttpProxyAgent, fetch as undiciFetch } from "undici";
import { providers, type ModelConfig } from "./config";
import { ChatError } from "./messages";

export function publicAddress(address: string): boolean {
  try {
    const parsed = ipaddr.process(address);
    if (parsed.range() !== "unicast") return false;
    return parsed.kind() === "ipv4" || parsed.match(ipaddr.parse("2000::"), 3);
  } catch { return false; }
}

export function parseBase(value: string) {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.hash || url.search) {
      throw new ChatError("endpoint");
    }
    url.pathname = url.pathname.replace(/\/+$/, "");
    return url;
  } catch { throw new ChatError("endpoint"); }
}

export function isLocalHostname(host: string) {
  return !host.includes(".") || host.endsWith(".") || /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion|home\.arpa)$/i.test(host);
}

export function resolveBase(config: ModelConfig, trustedOllama = process.env.PRISM_OLLAMA_URL): { url: URL; trusted: boolean } {
  const url = parseBase(config.baseUrl);
  if (config.apiKey && config.baseUrl.includes(config.apiKey)) throw new ChatError("endpoint");
  if (config.provider === "ollama") {
    const trusted = parseBase(trustedOllama || "http://127.0.0.1:11434");
    if (url.href === trusted.href || (!trustedOllama && url.href === "http://localhost:11434/")) {
      return { url: trusted, trusted: true };
    }
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || (url.port && url.port !== "443") ||
      (isIP(hostname) ? !publicAddress(hostname) : isLocalHostname(hostname))) throw new ChatError("endpoint");
  return { url, trusted: false };
}

export interface Upstream {
  base: string;
  request: (url: string, options: {
    headers: Record<string, string>;
    body?: string;
    method?: "GET" | "POST";
    signal: AbortSignal;
  }) => Promise<Response>;
  close: () => Promise<void>;
}

const officialHosts = new Set(Object.values(providers)
  .filter(({ base }) => base.startsWith("https:"))
  .map(({ base }) => new URL(base).hostname));

export function canDelegateDNS(hostname: string, allowed = process.env.PRISM_PROXY_HOSTS ?? "") {
  return officialHosts.has(hostname) || allowed.split(",").some((entry) => entry.trim().toLowerCase() === hostname);
}

export async function createUpstream(config: ModelConfig, signal: AbortSignal): Promise<Upstream> {
  const { url, trusted } = resolveBase(config);
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const family = isIP(hostname);
  const proxyConfigured = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.http_proxy || process.env.HTTP_PROXY;
  // Only exact trusted hostnames may use the deployment's proxy DNS.
  const useProxy = !trusted && Boolean(proxyConfigured) && canDelegateDNS(hostname);
  const records = trusted || useProxy ? [] : family
    ? [{ address: hostname, family }]
    : await lookup(hostname, { all: true }).catch(() => []);
  signal.throwIfAborted();
  if (!trusted && !useProxy && (!records.length || records.some(({ address }) => !publicAddress(address)))) {
    throw new ChatError("endpoint");
  }
  // Connect to validated addresses with the original hostname still used for TLS.
  const dispatcher = useProxy ? new EnvHttpProxyAgent({ connectTimeout: 8_000 }) : new Agent({
    connect: trusted ? {} : {
      lookup: (host, options, callback) => {
        if (host !== hostname) { callback(new Error("Unexpected host"), "", 0); return; }
        const candidates = records.filter((record) => !options.family || record.family === options.family);
        if (!candidates.length) { callback(new Error("No matching address"), "", 0); return; }
        if (options.all) {
          callback(null, candidates);
        } else {
          callback(null, candidates[0].address, candidates[0].family);
        }
      },
    },
  });
  return {
    base: url.href.replace(/\/$/, ""),
    async request(target, options) {
      if (new URL(target).origin !== url.origin) throw new ChatError("endpoint");
      const { method = "POST", ...rest } = options;
      // Both runtimes implement the same Fetch response and Web Streams contracts.
      return await undiciFetch(target, { ...rest, method, redirect: "error", dispatcher }) as unknown as Response;
    },
    async close() { await dispatcher.destroy(); },
  };
}
