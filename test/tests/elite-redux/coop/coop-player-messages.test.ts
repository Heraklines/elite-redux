/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { playerMessage } from "#data/elite-redux/coop/coop-lobby";
import {
  COOP_VERSION_MISMATCH_MESSAGE,
  type CoopRuntime,
  coopSharedTerminalPlayerMessage,
} from "#data/elite-redux/coop/coop-runtime";
import { describe, expect, it } from "vitest";

const BANNED = /barrier|commit|durably|converge|authoritative|VITE_|P33/iu;

describe("co-op player-facing error text", () => {
  it.each([
    "co-op P33 /coop/v3/lobby/request failed (502)",
    "co-op P33 response returned an invalid pairing",
    "could not authenticate co-op identity (503)",
    "could not create a valid co-op client nonce",
    "authenticated co-op lobby credential is missing",
    "VITE_SERVER_URL is not set",
    "launch barrier commit did not converge durably on the authoritative seat",
  ])("hides the technical text of %s", raw => {
    const shown = playerMessage(new Error(raw));
    expect(shown).toBe("Could not connect to your partner. Reconnect and try again.");
    expect(shown).not.toMatch(BANNED);
  });

  it("keeps text that is already plain", () => {
    expect(playerMessage(new Error("That player just left."))).toBe("That player just left.");
  });

  it.each(["versionMismatch", "functionalFingerprintMismatch"])("keeps the reload advice on %s", flag => {
    const runtime = { controller: { [flag]: true } } as unknown as CoopRuntime;
    expect(coopSharedTerminalPlayerMessage(runtime, "launch barrier failed")).toBe(COOP_VERSION_MISMATCH_MESSAGE);
  });
});
