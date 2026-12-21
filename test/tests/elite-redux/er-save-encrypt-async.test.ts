/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// encryptAsync moves save compression to a Web Worker. It must produce the same format as the
// sync encrypt(), fall back to it when the worker is missing or broken, and resolve in call order.

import { saveKey } from "#app/constants";
import { decrypt, encrypt } from "#utils/data";
import { encodeSavePayload } from "#utils/save-codec";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sampleSave = JSON.stringify({
  dexData: Object.fromEntries(Array.from({ length: 800 }, (_, i) => [i, { seenAttr: i, ivs: [1, 2, 3, 4, 5, 6] }])),
  eggs: Array.from({ length: 1500 }, (_, i) => ({ id: i, tier: 1, hatchWaves: 25, timestamp: 1700000000000 + i })),
  unicode: "caf\u00e9 \u2640 \u2642",
});

/** Fresh module instance so the cached worker state from one test never leaks into the next. */
async function freshData() {
  vi.resetModules();
  return await import("#utils/data");
}

/** A Worker stand-in that runs the real pure encoder, optionally delayed per job or failing. */
function installFakeWorker(opts: { delay?: (id: number) => number; failWith?: "error" | "null" | "silent" } = {}) {
  const instances: FakeWorker[] = [];
  class FakeWorker {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: (() => void) | null = null;
    terminate = vi.fn();
    constructor() {
      instances.push(this);
    }
    postMessage(job: { id: number; data: string; bypassLogin: boolean; key: string }) {
      if (opts.failWith === "silent") {
        return;
      }
      setTimeout(() => {
        if (opts.failWith === "error") {
          this.onerror?.();
        } else {
          const result = opts.failWith === "null" ? null : encodeSavePayload(job.data, job.bypassLogin, job.key);
          this.onmessage?.({ data: { id: job.id, result } });
        }
      }, opts.delay?.(job.id) ?? 0);
    }
  }
  vi.stubGlobal("Worker", FakeWorker);
  return instances;
}

describe("encryptAsync", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("without Worker, guest output is byte-identical to encrypt()", async () => {
    const { encryptAsync } = await freshData();
    expect(await encryptAsync(sampleSave, true)).toBe(encrypt(sampleSave, true));
  });

  it("without Worker, AES output decrypts to the same save", async () => {
    const { encryptAsync } = await freshData();
    expect(decrypt(await encryptAsync(sampleSave, false), false)).toBe(sampleSave);
  });

  it("the worker's pure encoder matches encrypt() for guest saves and round-trips for AES", () => {
    expect(encodeSavePayload(sampleSave, true, saveKey)).toBe(encrypt(sampleSave, true));
    expect(decrypt(encodeSavePayload(sampleSave, false, saveKey), false)).toBe(sampleSave);
  });

  it("uses the worker when present and returns its bytes", async () => {
    const instances = installFakeWorker();
    const { encryptAsync } = await freshData();
    expect(await encryptAsync(sampleSave, true)).toBe(encrypt(sampleSave, true));
    expect(instances).toHaveLength(1);
  });

  it("falls back to sync encrypt when the worker reports an error", async () => {
    const instances = installFakeWorker({ failWith: "error" });
    const { encryptAsync } = await freshData();
    expect(await encryptAsync(sampleSave, true)).toBe(encrypt(sampleSave, true));
    expect(instances[0].terminate).toHaveBeenCalled();
    // The dead worker is not retried.
    expect(await encryptAsync(sampleSave, true)).toBe(encrypt(sampleSave, true));
    expect(instances).toHaveLength(1);
  });

  it("falls back to sync encrypt when the worker answers null", async () => {
    installFakeWorker({ failWith: "null" });
    const { encryptAsync } = await freshData();
    expect(await encryptAsync(sampleSave, true)).toBe(encrypt(sampleSave, true));
  });

  it("falls back to sync encrypt when the worker never answers", async () => {
    vi.useFakeTimers();
    installFakeWorker({ failWith: "silent" });
    const { encryptAsync } = await freshData();
    const pending = encryptAsync(sampleSave, true);
    await vi.advanceTimersByTimeAsync(16000);
    expect(await pending).toBe(encrypt(sampleSave, true));
  });

  it("resolves in call order even when an earlier job is slower", async () => {
    installFakeWorker({ delay: id => (id === 0 ? 30 : 0) });
    const { encryptAsync } = await freshData();
    const order: string[] = [];
    const a = encryptAsync("first", true).then(r => order.push(r));
    const b = encryptAsync("second", true).then(r => order.push(r));
    await Promise.all([a, b]);
    expect(order).toEqual([encrypt("first", true), encrypt("second", true)]);
  });
});
