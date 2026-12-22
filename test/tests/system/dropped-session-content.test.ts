import { modifierTypes } from "#data/data-lists";
import { erResistBerryModifierType } from "#data/elite-redux/er-resist-berries";
import { ER_WARD_STONE_TIERS, erWardStoneModifierType } from "#data/elite-redux/er-ward-stones";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import type { PersistentModifier } from "#modifiers/modifier";
import type { ModifierType } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import { decrypt, encrypt } from "#utils/data";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("loading a run with something unloadable in it", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .ability(AbilityId.BALL_FETCH);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  /** Save the run, damage the stored copy, load it again and save over it. */
  const reload = async (damage: (session: Record<string, any>) => void, setup = () => {}) => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    setup();
    const { gameData } = game.scene;
    vi.mocked(gameData.saveAll).mockRestore();
    expect(await gameData.saveAll(true)).toBe(true);
    const slot = game.scene.sessionSlotId;
    const key = Object.keys(localStorage).find(k => k.startsWith("sessionData"))!;
    const session = JSON.parse(decrypt(localStorage.getItem(key)!, true));
    damage(session);
    const original = JSON.stringify(session);
    localStorage.setItem(key, encrypt(original, true));

    const queued = vi.spyOn(game.scene.phaseManager, "queueMessage");
    expect(await gameData.loadSession(slot)).toBe(true);
    expect(await gameData.saveAll(true)).toBe(true);

    const backup = localStorage.getItem(`${key}_dropped_bak`);
    return {
      original,
      backup: backup && decrypt(backup, true),
      told: queued.mock.calls.some(([text]) => String(text).includes("could not be loaded")),
    };
  };

  it.each([
    ["challenge", (s: Record<string, any>) => s.challenges.push({ id: 9999, value: 1, severity: 0 })],
    ["relic", (s: Record<string, any>) => s.modifiers.push({ typeId: "GONE", className: "GoneModifier", args: [] })],
    ["list", (s: Record<string, any>) => (s.modifiers = {})],
  ])("keeps the original and says so for a bad %s", async (_name, damage) => {
    const { original, backup, told } = await reload(damage);
    expect(backup).toBe(original);
    expect(told).toBe(true);
  });

  it("makes no copy of a clean run holding relics, a Ward Stone and a resist berry", async () => {
    const { backup, told } = await reload(
      () => {},
      () => {
        const registry = modifierTypes as unknown as Record<string, () => ModifierType>;
        const holder = game.field.getPlayerPokemon();
        const types = [
          ...Object.keys(registry)
            .filter(k => k.startsWith("ER_RELIC_"))
            .map(k => registry[k]()),
          erWardStoneModifierType(ER_WARD_STONE_TIERS[0]),
          erResistBerryModifierType(PokemonType.FIRE),
        ];
        for (const type of types) {
          game.scene.addModifier(type.newModifier(holder) as PersistentModifier, true);
        }
        expect(game.scene.modifiers.length).toBeGreaterThan(20);
      },
    );
    expect(backup).toBeNull();
    expect(told).toBe(false);
  });
});
