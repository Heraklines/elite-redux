/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveOverlayFile, sendOverlayFile } from "../../plugins/vite/asset-overlay-plugin";

describe("asset overlay resolver", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "overlay-"));
    mkdirSync(join(dir, "images", "pokemon", "elite-redux", "demo"), { recursive: true });
    writeFileSync(join(dir, "images", "pokemon", "elite-redux", "demo", "front.png"), "x");
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("serves an existing file and ignores the cache-bust query", () => {
    const file = resolveOverlayFile(dir, "/images/pokemon/elite-redux/demo/front.png?t=123");
    expect(file).toBe(join(dir, "images", "pokemon", "elite-redux", "demo", "front.png"));
  });

  it("falls through when the overlay has no such file", () => {
    expect(resolveOverlayFile(dir, "/images/pokemon/elite-redux/demo/back.png")).toBeUndefined();
    expect(resolveOverlayFile(dir, "/images/pokemon/elite-redux/demo")).toBeUndefined();
    expect(resolveOverlayFile(dir, "/")).toBeUndefined();
    expect(resolveOverlayFile(dir, undefined)).toBeUndefined();
  });

  it("refuses paths that escape the folder", () => {
    expect(resolveOverlayFile(dir, "/../etc/passwd")).toBeUndefined();
    expect(resolveOverlayFile(dir, "/%2e%2e/%2e%2e/windows/win.ini")).toBeUndefined();
  });

  it("refuses encoded separators and backslash traversal", () => {
    expect(resolveOverlayFile(dir, "/images/%2e%2e%2f%2e%2e%2fsecret.png")).toBeUndefined();
    expect(resolveOverlayFile(dir, "/images/..%5c..%5csecret.png")).toBeUndefined();
  });

  it("serves only MIME-listed extensions", () => {
    writeFileSync(join(dir, ".env"), "SECRET=1");
    writeFileSync(join(dir, "notes.ts"), "x");
    expect(resolveOverlayFile(dir, "/.env")).toBeUndefined();
    expect(resolveOverlayFile(dir, "/notes.ts")).toBeUndefined();
  });

  it("refuses a symlink that points outside the folder", () => {
    const outside = mkdtempSync(join(tmpdir(), "outside-"));
    try {
      writeFileSync(join(outside, "leak.png"), "x");
      try {
        symlinkSync(outside, join(dir, "linked"), "junction"); // junction: no admin rights needed on Windows
      } catch {
        throw new Error("could not create the link");
      }
      expect(resolveOverlayFile(dir, "/linked/leak.png")).toBeUndefined();
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("answers 500 when the file stream errors, and still serves a good file", async () => {
    const fakeRes = () =>
      Object.assign(new PassThrough(), { statusCode: 200, headersSent: false, setHeader: () => {} });
    const bad = fakeRes();
    sendOverlayFile(join(dir, "missing.png"), bad as unknown as ServerResponse);
    await once(bad, "finish");
    expect(bad.statusCode).toBe(500);

    const good = fakeRes();
    const chunks: Buffer[] = [];
    good.on("data", c => chunks.push(c));
    sendOverlayFile(join(dir, "images/pokemon/elite-redux/demo/front.png"), good as unknown as ServerResponse);
    await once(good, "end");
    expect(good.statusCode).toBe(200);
    expect(Buffer.concat(chunks).toString()).toBe("x");
  });
});
