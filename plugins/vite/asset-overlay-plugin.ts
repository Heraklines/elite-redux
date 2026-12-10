/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, isAbsolute, relative, resolve } from "node:path";
import type { PluginOption } from "vite";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".json": "application/json",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".txt": "text/plain",
};

/**
 * Map a request URL to a file inside `overlayDir`, or undefined when the overlay has no such file.
 * Query strings (cache-bust `?t=`) are ignored; paths that escape the folder are refused.
 */
export function resolveOverlayFile(overlayDir: string, requestUrl: string | undefined): string | undefined {
  if (!requestUrl) {
    return;
  }
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(requestUrl, "http://localhost").pathname);
  } catch {
    return;
  }
  const root = resolve(overlayDir);
  const file = resolve(root, `.${pathname}`);
  const rel = relative(root, file);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
    return;
  }
  return existsSync(file) && statSync(file).isFile() ? file : undefined;
}

/**
 * DEV-SERVER ONLY (`apply: "serve"`, never touches builds): serve files from the overlay folder first,
 * else fall through to the normal publicDir ("assets"). Lets new or repaired sprites be reviewed
 * without touching the shared er-assets clone.
 */
export function assetOverlayPlugin(overlayDir: string): PluginOption {
  return {
    name: "er-asset-overlay",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") {
          return next();
        }
        const file = resolveOverlayFile(overlayDir, req.url);
        if (!file) {
          return next();
        }
        res.setHeader("Content-Type", MIME[extname(file).toLowerCase()] ?? "application/octet-stream");
        res.setHeader("Cache-Control", "no-store");
        if (req.method === "HEAD") {
          res.end();
          return;
        }
        createReadStream(file).pipe(res);
      });
    },
  };
}
