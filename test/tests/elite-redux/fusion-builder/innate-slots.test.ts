import { suppressInnateSlotUntilSwitch } from "#data/elite-redux/ability-upgrades/attrs/innate-slot-suppression";
import { defaultFusionBuild, fusionInnateCandidates } from "#data/elite-redux/fusion-builder";
import { Passive } from "#enums/passive";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// Pairs tried in order until one has 6 distinct usable innates between the halves.
const PAIRS: [SpeciesId, SpeciesId][] = [
  [SpeciesId.CHARIZARD, SpeciesId.BLASTOISE],
  [SpeciesId.VENUSAUR, SpeciesId.GENGAR],
  [SpeciesId.GARCHOMP, SpeciesId.LUCARIO],
];

describe("Fusion Builder M3: six innate slots", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.hasPassiveAbility(true).battleStyle("single");
  });

  async function sixInnateMon(grades: [number, number, number, number, number] = [0, 5, 5, 5, 5]) {
    for (const [a, b] of PAIRS) {
      await game.classicMode.startBattle(a, b);
      const [base, partner] = game.scene.getPlayerParty();
      base.fusionSpecies = partner.species;
      base.fusionFormIndex = partner.formIndex;
      base.fusionAbilityIndex = partner.abilityIndex;
      const pair = base.getFusionPair()!;
      if (fusionInnateCandidates(pair).length === 6) {
        base.erFusionBuild = defaultFusionBuild(pair, { item: "machine", grades });
        base.calculateStats();
        return { base, partner, ids: fusionInnateCandidates(pair).map(c => c.id) };
      }
    }
    throw new Error("no test pair with 6 distinct innates");
  }

  it("the mon carries all six innates in order, base first", async () => {
    const { base, ids } = await sixInnateMon();
    expect(base.getBaseInnateSlotCount()).toBe(6);
    expect(
      base
        .getPassiveAbilities()
        .slice(0, 6)
        .map(a => a?.id),
    ).toEqual(ids);
  });

  it("all six are live in battle (one passive source per slot 0 to 5)", async () => {
    const { base, ids } = await sixInnateMon();
    const sources = base.getActiveAbilitySources().filter(s => s.passive);
    expect(sources.map(s => s.passiveSlot)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(sources.map(s => s.ability.id)).toEqual(ids);
    for (let slot = 0; slot < 6; slot++) {
      expect(base.canApplyAbility(true, slot), `slot ${slot}`).toBe(true);
    }
  });

  it("suppressing one slot leaves the other five", async () => {
    const { base, ids } = await sixInnateMon();
    suppressInnateSlotUntilSwitch(base, 4);
    const live = base
      .getActiveAbilitySources()
      .filter(s => s.passive)
      .map(s => s.ability.id);
    expect(live).toEqual(ids.filter((_, i) => i !== 4));
  });

  it("all six kept innates are targetable by slot-based swaps (capsules, randomizer)", async () => {
    const { base } = await sixInnateMon();
    expect(base.getAbilitySlots().map(s => s.slot)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(base.getRandomizableAbilitySlots().map(s => s.slot)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("legacy fusion still has 3 base innate slots and no extras", async () => {
    await game.classicMode.startBattle(SpeciesId.CHARIZARD, SpeciesId.BLASTOISE);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    expect(base.getBaseInnateSlotCount()).toBe(3);
    expect(base.getPassiveAbilities().length).toBeLessThanOrEqual(3 + 4);
    expect(base.erFusionInnateIds()).toBeNull();
  });

  it("unlock gate: a kept innate is live only if its source slot is unlocked on its source species", async () => {
    game.override.hasPassiveAbility(null);
    const { base, partner, ids } = await sixInnateMon();
    base.metWave = 0;
    const pair = base.getFusionPair()!;
    const baseRoot = base.species.getRootSpeciesId();
    const partnerRoot = partner.species.getRootSpeciesId();
    const data = game.scene.gameData.starterData;
    for (const root of [baseRoot, partnerRoot]) {
      data[root].passiveAttr = 0;
    }
    // Unlock only the BASE species' innate slot 0 and the PARTNER species' innate slot 2.
    data[baseRoot].passiveAttr = Passive.UNLOCKED_1 | Passive.ENABLED_1;
    data[partnerRoot].passiveAttr |= Passive.UNLOCKED_3 | Passive.ENABLED_3;
    const live = new Set(
      base
        .getActiveAbilitySources()
        .filter(s => s.passive)
        .map(s => s.ability.id),
    );
    expect([...live].sort()).toEqual([ids[0], ids[5]].sort()); // base slot 0 = list 0, partner slot 2 = list 5
    expect(pair.base.innates[0]).toBe(ids[0]);
    expect(pair.partner.innates[2]).toBe(ids[5]);
  });
});
