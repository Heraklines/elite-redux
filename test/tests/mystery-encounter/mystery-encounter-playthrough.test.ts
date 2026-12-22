import { BerryType } from "#enums/berry-type";
import { BiomeId } from "#enums/biome-id";
import { MoveId } from "#enums/move-id";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesId } from "#enums/species-id";
import { allMysteryEncounters } from "#mystery-encounters/mystery-encounters";
import type { GameManager } from "#test/framework/game-manager";
import { initTests } from "#test/setup/test-file-initialization";
import { type PlaythroughSetup, playEncounterOption } from "#test/utils/encounter-playthrough";
import { beforeAll, describe, expect, it } from "vitest";

const moves =
  (...ids: MoveId[]) =>
  (game: GameManager) =>
    game.override.moveset(ids);
const berries = (game: GameManager) =>
  game.override.startingHeldItems([{ name: "BERRY", count: 10, type: BerryType.SITRUS }]);

/** For the encounters that only take a Pokemon holding something to give up. */
const heldItems = (game: GameManager) =>
  game.override.startingHeldItems([{ name: "SOUL_DEW" }, { name: "QUICK_CLAW" }]);

/** What the default run (rich player, six strong Pokemon) still lacks for an encounter's options. */
const setups: Partial<Record<MysteryEncounterType, PlaythroughSetup>> = {
  [MysteryEncounterType.FIGHT_OR_FLIGHT]: { before: moves(MoveId.THIEF) },
  [MysteryEncounterType.SLUMBERING_SNORLAX]: { before: moves(MoveId.THIEF) },
  [MysteryEncounterType.PART_TIMER]: { before: moves(MoveId.CHARM) },
  [MysteryEncounterType.UNCOMMON_BREED]: {
    before: game => {
      berries(game);
      moves(MoveId.CHARM)(game);
    },
  },
  [MysteryEncounterType.DANCING_LESSONS]: {
    before: game => {
      game.override.startingBiome(BiomeId.PLAINS);
      moves(MoveId.DRAGON_DANCE)(game);
    },
  },
  [MysteryEncounterType.ER_HOT_SPRING]: { before: berries },
  [MysteryEncounterType.ER_PICNIC]: { before: berries },
  [MysteryEncounterType.DELIBIRDY]: {
    before: game => game.override.startingHeldItems([{ name: "BERRY", type: BerryType.SITRUS }, { name: "SOUL_DEW" }]),
  },
  [MysteryEncounterType.GLOBAL_TRADE_SYSTEM]: { before: heldItems },
  [MysteryEncounterType.ER_BOG_WITCH]: { before: heldItems },
  [MysteryEncounterType.ER_GREAT_FORGE]: { before: heldItems },
  [MysteryEncounterType.ER_FABRICATOR]: { before: heldItems },
  [MysteryEncounterType.TELEPORTING_HIJINKS]: {
    party: [SpeciesId.MAGNEZONE, SpeciesId.SNORLAX, SpeciesId.GENGAR],
  },
  [MysteryEncounterType.BUG_TYPE_SUPERFAN]: {
    party: [SpeciesId.SCIZOR, SpeciesId.SNORLAX, SpeciesId.GENGAR],
    before: game => game.override.startingHeldItems([{ name: "QUICK_CLAW" }]),
  },
};

/** Options that need something different from their encounter's other options. */
const optionSetups: Record<string, PlaythroughSetup> = {
  // "Sell the parts" is only offered to a player who cannot afford the machine.
  "ER_SPLICER_MACHINE 2": {
    after: game => {
      game.scene.money = 0;
    },
  },
};

// The table is built from the registry, which only exists once the game data is loaded.
initTests();

const rows = Object.values(allMysteryEncounters).flatMap(encounter =>
  encounter.options.map((_, i) => ({
    name: MysteryEncounterType[encounter.encounterType],
    type: encounter.encounterType,
    option: i + 1,
  })),
);

describe("Mystery Encounter playthrough", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it("has a row for every registered encounter", () => {
    expect(new Set(rows.map(row => row.type)).size).toBe(Object.keys(allMysteryEncounters).length);
    expect(rows.length).toBeGreaterThan(0);
  });

  it.each(rows)("$name option $option reaches a battle or the next wave", async ({ type, option }) => {
    const name = MysteryEncounterType[type];
    await playEncounterOption(phaserGame, type, option - 1, optionSetups[`${name} ${option}`] ?? setups[type]);
  }, 60_000);
});
