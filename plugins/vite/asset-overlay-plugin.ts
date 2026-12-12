/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createReadStream, realpathSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { extname, isAbsolute, relative, resolve } from "node:path";
import { pipeline } from "node:stream";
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
 * Query strings (cache-bust `?t=`) are ignored; only MIME-listed extensions are served, and paths that escape the
 * folder (including through symlinks) are refused.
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
  if (!(extname(pathname).toLowerCase() in MIME)) {
    return;
  }
  try {
    const root = realpathSync(overlayDir);
    // realpath follows symlinks, so a link pointing outside the folder fails the containment check below
    const file = realpathSync(resolve(root, `.${pathname}`));
    const rel = relative(root, file);
    if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
      return;
    }
    return statSync(file).isFile() ? file : undefined;
  } catch {
    return;
  }
}

/**
 * Stream `file` to `res`. A read error before the first byte answers 500; one mid-body drops the connection
 * (pipeline destroys `res`). Either way the dev server keeps running.
 */
export function sendOverlayFile(file: string, res: ServerResponse, headOnly = false): void {
  res.setHeader("Content-Type", MIME[extname(file).toLowerCase()] ?? "application/octet-stream");
  res.setHeader("Cache-Control", "no-store");
  if (headOnly) {
    res.end();
    return;
  }
  const stream = createReadStream(file);
  stream.once("error", () => {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.end();
    }
  });
  // pipeline only after the file opened: its error path destroys `res`, which would drop the 500 above
  stream.once("open", () => pipeline(stream, res, () => {}));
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
        sendOverlayFile(file, res, req.method === "HEAD");
      });
    },
  };
}
