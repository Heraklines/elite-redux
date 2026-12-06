import { globalManifest } from "#app/global-manifest";
import { recordAssetDiag } from "#utils/perf-diagnostics";

export function getCachedUrl(url: string): string {
  const manifest = globalManifest;
  if (!manifest) {
    return url;
  }

  const normalizedUrl = `/${url.replace("./", "")}`;
  const timestamp = manifest[normalizedUrl];
  if (timestamp) {
    url += `?t=${timestamp}`;
  }
  return url;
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
