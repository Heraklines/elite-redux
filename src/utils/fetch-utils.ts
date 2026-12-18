import { globalManifest } from "#app/global-manifest";
import { bootAsset } from "#utils/boot-assets";
import { recordAssetDiag } from "#utils/perf-diagnostics";

const DIRECT_ASSET_PREFIX_RE = /^(?:images|audio|battle-anims|battle-anims-er|fonts)\//;
const DIRECT_ASSET_ROOT_FILES = new Set([
  "starter-colors.json",
  "usage-tiers.json",
  "exp-sprites.json",
  "biome-bgm-loop-points.json",
  "logo128.png",
  "logo512.png",
]);

/**
 * Resolves external static asset URLs directly to the configured CDN/R2 origin
 * (`VITE_ASSET_BASE_URL` + optional `?v=VITE_ASSET_VERSION`) so browsers skip
 * Cloudflare Pages `_redirects` 302 hops on both cold and repeat loads.
 * No-op when `VITE_ASSET_BASE_URL` is unset (local dev, unit tests, production default).
 */
export function resolveDirectAssetUrl(url: string, baseOverride?: string, versionOverride?: string): string {
  const rawBase = baseOverride === undefined ? (import.meta.env?.VITE_ASSET_BASE_URL ?? "") : baseOverride;
  const base = rawBase.trim().replace(/\/+$/, "");
  if (!base || /^(?:https?:|data:|blob:|\/\/)/i.test(url)) {
    return url;
  }
  const qIdx = url.indexOf("?");
  const rawPath = qIdx === -1 ? url : url.slice(0, qIdx);
  const query = qIdx === -1 ? "" : url.slice(qIdx + 1);
  const cleanPath = rawPath
    .replace(/^\.\//, "")
    .replace(/^\/+/, "")
    .replace(/\/{2,}/g, "/");
  if (!DIRECT_ASSET_PREFIX_RE.test(cleanPath) && !DIRECT_ASSET_ROOT_FILES.has(cleanPath)) {
    return url;
  }
  const rawVersion = versionOverride === undefined ? (import.meta.env?.VITE_ASSET_VERSION ?? "") : versionOverride;
  const version = rawVersion.trim();
  const params: string[] = [];
  if (query) {
    params.push(query);
  }
  if (version && !/(?:^|&)v=/.test(query)) {
    params.push(`v=${encodeURIComponent(version)}`);
  }
  return `${base}/${cleanPath}${params.length > 0 ? `?${params.join("&")}` : ""}`;
}

export function getCachedUrl(url: string): string {
  if (/^\.\/fonts\/[\w-]+\.[ot]tf$/.test(url) && typeof document !== "undefined") {
    const font = document.querySelector<HTMLMetaElement>(`meta[name="${url}"]`);
    if (font) {
      return font.content;
    }
  }
  const manifest = globalManifest;
  if (manifest && !/^(?:https?:|data:|blob:|\/\/)/i.test(url)) {
    const normalizedUrl = `/${url.replace("./", "")}`;
    const timestamp = manifest[normalizedUrl];
    if (timestamp) {
      url += `${url.includes("?") ? "&" : "?"}t=${timestamp}`;
    }
  }
  return resolveDirectAssetUrl(url);
}

const FETCH_TIMEOUT_MS = 8000;

/** `fetch` that aborts (rejects) if it has not responded within `ms`. */
function fetchWithTimeout(url: string, init: RequestInit | undefined, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 403 || status === 408 || status === 429 || status >= 500;
}

function buildCacheBustedUrl(url: string): string {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}cb=${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export async function cachedFetch(url: string, init?: RequestInit): Promise<Response> {
  const cachedUrl = getCachedUrl(url);
  const packed = bootAsset(cachedUrl);
  if (packed && !init) {
    return new Response(packed);
  }
  let retryReason: string | null = null;
  try {
    const res = await fetchWithTimeout(cachedUrl, init, FETCH_TIMEOUT_MS);
    if (res.ok || !isRetryableHttpStatus(res.status)) {
      return res;
    }
    retryReason = `status=${res.status}`;
  } catch (err) {
    retryReason = `err=${err instanceof Error ? err.message : String(err)}`;
  }
  recordAssetDiag("retry", url, `${retryReason}; retrying with cache-buster`);
  const bustUrl = buildCacheBustedUrl(cachedUrl);
  return fetchWithTimeout(bustUrl, { ...init, cache: "reload" }, FETCH_TIMEOUT_MS);
}
