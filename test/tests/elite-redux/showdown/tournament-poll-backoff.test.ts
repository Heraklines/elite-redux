/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as account from "#app/account";
import * as client from "#data/elite-redux/showdown/tournament-client";
import {
  pollTournamentPresenceNotifications,
  stopTournamentPresenceNotifications,
} from "#data/elite-redux/showdown/tournament-notifications";
import * as cookies from "#utils/cookies";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("tournament presence polling", () => {
  afterEach(() => {
    stopTournamentPresenceNotifications();
    vi.restoreAllMocks();
  });

  it.each([
    ["is in no unfinished tournament", "complete", 1],
    ["is entered in one that has not finished", "registration", 2],
  ])("when the player %s", async (_name, state, listCalls) => {
    vi.spyOn(account, "loggedInUser", "get").mockReturnValue({ username: "Carla" } as never);
    vi.spyOn(cookies, "getCookie").mockReturnValue("token");
    vi.spyOn(client, "syncPendingTournamentResults").mockResolvedValue();
    const list = vi.spyOn(client, "listTournaments").mockResolvedValue({
      ok: true,
      data: { tournaments: [{ id: "cup", state, entrants: [{ participant: "Carla" }] }] },
    } as never);

    await pollTournamentPresenceNotifications();
    await pollTournamentPresenceNotifications();

    expect(list).toHaveBeenCalledTimes(listCalls);
  });
});
