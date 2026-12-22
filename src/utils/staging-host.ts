/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * Returns `true` ONLY on local dev or beta staging hosts.
 * Strictly `false` on production hosts so `?testEncounter=` and `?testMove=` are impossible in prod.
 */
export function isStagingOrDevTestHost(): boolean {
  try {
    if (import.meta.env?.DEV) {
      return true;
    }
  } catch {
    // ignore outside Vite
  }
  if (typeof globalThis.location === "undefined") {
    return false;
  }
  const host = globalThis.location.hostname.toLowerCase();
  return (
    host === "localhost"
    || host === "127.0.0.1"
    || host === "elite-redux-staging.pages.dev"
    || host.endsWith(".elite-redux-staging.pages.dev")
  );
}
