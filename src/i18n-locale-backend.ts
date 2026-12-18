import type { ReadCallback } from "i18next";
import HttpBackend from "i18next-http-backend";

// i18next requests namespaces concurrently. Share the download and parse, including
// on failures, so a missing pack falls back to the original files only once per namespace.
export class LocaleBackend extends HttpBackend {
  constructor(private readonly urls: Record<string, string>) {
    super();
  }

  private packs = new Map<string, Promise<Record<string, object> | null>>();

  override read(language: string, namespace: string, callback: ReadCallback): void {
    const url = this.urls[language];
    if (!url) {
      super.read(language, namespace, callback);
      return;
    }
    let pack = this.packs.get(language);
    if (!pack) {
      pack = fetch(url, { signal: AbortSignal.timeout?.(8000) })
        .then(response => (response.ok ? response.json() : null))
        .then(data => (typeof data?.menu === "object" && data.menu !== null ? data : null))
        .catch(() => null);
      this.packs.set(language, pack);
    }
    void pack.then(data => {
      if (data) {
        // Partial translations intentionally omit namespaces. Let i18next use its fallback chain.
        callback(null, data[namespace] ?? {});
      } else {
        super.read(language, namespace, callback);
      }
    });
  }
}
