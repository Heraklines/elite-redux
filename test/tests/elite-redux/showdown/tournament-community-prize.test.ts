import { describe, expect, it } from "vitest";
import {
  COMMUNITY_MAX_ENTRANTS,
  createCommunityTournament,
  createTournament,
  editTournament,
  type RewardPool,
  type TournamentRecord,
  tournamentGrantSettlements,
} from "../../../../workers/er-telemetry/src/tournament";
import { generateBracket, manualResolve } from "../../../../workers/er-telemetry/src/tournament-bracket";

const pool: RewardPool = [{ place: "champion", mutations: [{ kind: "grantCandy", speciesId: 25, candy: 9999 }] }];

function community(): TournamentRecord {
  const res = createCommunityTournament("c1", "bob", { name: "Cup" }, 0, 1);
  if (!res.ok) {
    throw new Error(res.error);
  }
  return res.tournament;
}

function completed(t: TournamentRecord): TournamentRecord {
  const bracket = generateBracket(
    t.id,
    [
      { participant: "a", seed: 1 },
      { participant: "b", seed: 2 },
    ],
    t.roundWindowMs,
    1,
  );
  manualResolve(bracket, bracket.rounds[0][0].id, "a");
  return { ...t, state: "complete", champion: "a", bracket, rewardPool: pool };
}

describe("community tournaments stay prize-free", () => {
  it("rejects a pool on edit and clamps the cap", () => {
    expect(editTournament(community(), { rewardPool: pool }, 0).ok).toBe(false);
    const edited = editTournament(community(), { rewardPool: [], maxEntrants: 64 }, 0);
    expect(edited.ok && edited.tournament.maxEntrants).toBe(COMMUNITY_MAX_ENTRANTS);
  });

  it("grants nothing for a community row that already has a pool, while an admin one still pays", () => {
    expect(tournamentGrantSettlements(completed(community()))).toEqual([]);
    const admin = createTournament("t1", "admin", { name: "Cup" }, 1);
    if (!admin.ok) {
      throw new Error(admin.error);
    }
    expect(editTournament(admin.tournament, { rewardPool: pool }, 0).ok).toBe(true);
    expect(tournamentGrantSettlements(completed(admin.tournament))).toHaveLength(1);
  });
});
