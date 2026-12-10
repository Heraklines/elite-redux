/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveOverlayFile } from "../../plugins/vite/asset-overlay-plugin";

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
});
