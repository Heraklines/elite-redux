/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Unit test for the console ring buffer's SIZE (#diagnostics). The buffer is sized so a co-op hang's
// INITIATING event survives to triage even under verbose (on-by-default) co-op logging; at the old
// 250-line cap it scrolled out within seconds. This asserts the raised cap keeps the last LIMIT lines
// (dropping older ones), so a report taken after the freeze still contains the trigger.
// =============================================================================

import { formatConsoleSnapshot, getConsoleSnapshot, installConsoleRingBuffer, LIMIT } from "#utils/console-ring-buffer";
import { describe, expect, it } from "vitest";

describe("console ring buffer: retains enough lines for co-op triage (#diagnostics)", () => {
  it("keeps the last LIMIT lines and drops older ones", () => {
    installConsoleRingBuffer(); // idempotent; ensures the console tee is installed for this test
    const total = LIMIT + 100; // log MORE than the cap so the oldest are provably dropped
    for (let i = 0; i < total; i++) {
      console.log(`ring-line-${i}`);
    }
    const snapshot = getConsoleSnapshot();
    // The buffer is capped at LIMIT: after LIMIT + 100 of our lines the buffer is exactly our last LIMIT.
    expect(snapshot.length, "buffer is capped at LIMIT lines").toBe(LIMIT);
    const messages = snapshot.map(e => e.message);
    expect(messages.at(-1), "the newest line is retained").toBe(`ring-line-${total - 1}`);
    expect(messages.includes("ring-line-0"), "the oldest line scrolled out").toBe(false);
    // The retained window is the LAST LIMIT: line (total-LIMIT) is the earliest still present.
    expect(messages.includes(`ring-line-${total - LIMIT}`), "the window start is retained").toBe(true);
    expect(messages.includes(`ring-line-${total - LIMIT - 1}`), "one before the window start is dropped").toBe(false);
  });
});

describe("console snapshot sent with bug reports", () => {
  it("redacts secrets logged in this session", () => {
    installConsoleRingBuffer();
    console.log('auth {"token":"abc123secret"} Bearer xyz.789 mail someone@example.com');
    const text = formatConsoleSnapshot();
    expect(text).not.toMatch(/abc123secret|xyz\.789|someone@example\.com/);
    expect(text).toContain("[redacted]");
  });
});
