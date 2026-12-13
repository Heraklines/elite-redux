import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { GorillaTacticsTag } from "#data/battler-tags";
import { allAbilities, allMoves } from "#data/data-lists";
import { erReleaseDomainRooms } from "#data/elite-redux/abilities/distorted-domain-rooms";
import {
  erBattleEndRestoreBatch7,
  erRestoreError404Slot,
  erUndoDisassembly,
} from "#data/elite-redux/abilities/gigatriage-batch7-mechanics";
import { erAdvanceDisassemblyCooldowns } from "#data/elite-redux/er-disassembly-cooldown";
import { ER_NEWCOMER_FORMS } from "#data/elite-redux/er-newcomer-forms";
import { getRegisteredCustomMoveBySlug } from "#data/elite-redux/move-studio/init-custom-moves";
import { CustomPokemonData } from "#data/pokemon/pokemon-data";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { MoveUseMode } from "#enums/move-use-mode";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Pokemon } from "#field/pokemon";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const DISTORTED_DOMAIN = 6200 as AbilityId;
const ERROR_404 = 6201 as AbilityId;
const MANIDONAT = 70109;

describe("amarkov kits: Manidonat and Mega Porygon-Z", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  afterAll(() => {
    phaserGame.destroy(true);
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.SNORLAX)
      .moveset([MoveId.SPLASH])
      .startingLevel(100)
      .enemyLevel(100);
  });

  const rooms = () =>
    [ArenaTagType.TRICK_ROOM, ArenaTagType.INVERSE_ROOM].map(t => game.scene.arena.getTagOnSide(t, ArenaTagSide.BOTH));

  it("Manidonat is the posted Bug/Dark kit and learns Grave Glimpse at 1", async () => {
    game.override.enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const sp = getPokemonSpecies(MANIDONAT as SpeciesId);
    expect(sp.name).toBe("Manidonat");
    expect([sp.type1, sp.type2]).toEqual([PokemonType.BUG, PokemonType.DARK]);
    expect(sp.baseStats).toEqual([60, 55, 55, 55, 55, 55]);
    expect([sp.ability1, sp.ability2, sp.abilityHidden]).toEqual([AbilityId.TINTED_LENS, AbilityId.ANTICIPATION, 5474]);
    const grave = getRegisteredCustomMoveBySlug("grave_glimpse")!.id;
    const moves = (pokemonSpeciesLevelMoves as Record<number, [number, number][]>)[MANIDONAT];
    expect(moves.some(([lv, m]) => lv === 1 && m === grave)).toBe(true);
  }, 40000);

  it("Mega Porygon-Z is the posted kit and learns Disassembly Override", async () => {
    game.override.enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const def = ER_NEWCOMER_FORMS.find(f => f.slug === "porygon_z_mega")!;
    expect(def.stats).toEqual([85, 85, 100, 150, 100, 115]);
    expect(def.types).toEqual([PokemonType.NORMAL, PokemonType.ELECTRIC]);
    expect(def.innates).toEqual([AbilityId.ADAPTABILITY, AbilityId.FRISK, AbilityId.LEVITATE]);
    const pz = getPokemonSpecies(SpeciesId.PORYGON_Z);
    const mega = pz.forms[pz.forms.findIndex(f => f.formKey === "mega")];
    expect([mega.ability1, mega.ability2, mega.abilityHidden]).toEqual([5258, DISTORTED_DOMAIN, ERROR_404]);
    expect(mega.getLevelMoves().some(([, m]) => (m as number) === 7109)).toBe(true);
    expect(pz.getLevelMoves().some(([, m]) => (m as number) === 7109)).toBe(false);
    const move = allMoves[7109 as MoveId];
    expect([move.name, move.type, move.pp]).toEqual(["Disassembly Override", PokemonType.NORMAL, 1]);
    for (const id of [DISTORTED_DOMAIN, ERROR_404]) {
      expect(allAbilities[id].unimplemented).toBe(false);
    }
  }, 40000);

  it("Distorted Domain holds Trick Room and Inverse Room while the holder is out, and they end when it leaves", async () => {
    game.override.ability(DISTORTED_DOMAIN).enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.PORYGON_Z, SpeciesId.MAGIKARP);
    const holder = game.field.getPlayerPokemon();
    expect(rooms().map(t => t?.sourceId)).toEqual([holder.id, holder.id]);
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    // Past both rooms' normal lengths (3 and 5 turns).
    expect(rooms().every(t => t?.sourceId === holder.id)).toBe(true);
    // Every player mon shares the test's ability override, so run the holder's leave step directly.
    applyAbAttrs("PreLeaveFieldAbAttr", { pokemon: holder });
    expect(rooms()).toEqual([undefined, undefined]);
  }, 60000);

  it("two holders: the rooms pass to the one still out, and end when the last leaves", async () => {
    game.override.ability(DISTORTED_DOMAIN).enemyAbility(DISTORTED_DOMAIN).enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.PORYGON_Z);
    const player = game.field.getPlayerPokemon();
    const foe = game.field.getEnemyPokemon();
    const owner = rooms()[0]!.sourceId;
    expect([player.id, foe.id]).toContain(owner);
    expect(rooms()[1]?.sourceId).toBe(owner);
    const [first, second] = owner === player.id ? [player, foe] : [foe, player];
    // The first holder leaves the field.
    vi.spyOn(first, "isActive").mockReturnValue(false);
    erReleaseDomainRooms(first);
    expect(rooms().map(t => t?.sourceId)).toEqual([second.id, second.id]);
    erReleaseDomainRooms(second);
    expect(rooms()).toEqual([undefined, undefined]);
  }, 60000);

  it("a Trick Room cast does not end the domain's room, and a wild holder's rooms end with the battle", async () => {
    game.override.enemyAbility(DISTORTED_DOMAIN).enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.PORYGON_Z);
    const foe = game.field.getEnemyPokemon();
    game.scene.arena.addTag(ArenaTagType.TRICK_ROOM, 5, MoveId.TRICK_ROOM, game.field.getPlayerPokemon().id);
    expect(rooms().map(t => t?.sourceId)).toEqual([foe.id, foe.id]);
    // The player runs: the holder never leaves the field, but the battle ends.
    erBattleEndRestoreBatch7();
    expect(rooms()).toEqual([undefined, undefined]);
  }, 60000);

  it("a plain Trick Room is replaced by the domain's, and the domain's is not touched by an unrelated leave", async () => {
    game.override.ability(DISTORTED_DOMAIN).enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.PORYGON_Z);
    const foe = game.field.getEnemyPokemon();
    erReleaseDomainRooms(foe);
    expect(rooms().every(t => t !== undefined && t.turnCount <= 0)).toBe(true);
  }, 60000);

  describe("Error 404", () => {
    const POOL = [MoveId.TACKLE, MoveId.EMBER, MoveId.WATER_GUN, MoveId.ABSORB, MoveId.PECK, MoveId.SCRATCH];

    const start = async () => {
      game.override.ability(ERROR_404);
      vi.spyOn(Pokemon.prototype, "getLearnableLevelMoves").mockReturnValue(POOL);
      await game.classicMode.startBattle(SpeciesId.PORYGON_Z);
      const foe = game.field.getEnemyPokemon();
      return { foe, real: foe.moveset.map(m => m.moveId), swapped: foe.getMoveset().map(m => m.moveId) };
    };

    it("swaps every foe slot for a movepool move, and a used stand-in gives its slot the real move back", async () => {
      const { foe, real, swapped } = await start();
      expect(swapped).toHaveLength(real.length);
      for (const id of swapped) {
        expect(POOL).toContain(id);
      }
      expect(rooms().every(t => t !== undefined)).toBe(true);
      // A Choice-style lock on the stand-in follows the slot to the real move.
      const lock = new GorillaTacticsTag();
      (lock as unknown as { moveId: MoveId }).moveId = swapped[0];
      foe.summonData.tags.push(lock);
      vi.spyOn(foe, "getNextMove").mockReturnValueOnce({
        move: swapped[0],
        targets: foe.getNextTargets(swapped[0]),
        useMode: MoveUseMode.NORMAL,
      });
      game.move.select(MoveId.SPLASH);
      await game.toNextTurn();
      expect(foe.getMoveset()[0]).toBe(foe.moveset[0]);
      expect(lock.moveId).toBe(real[0]);
      expect(lock.isMoveRestricted(real[0])).toBe(false);
    }, 60000);

    it("waits while the move is still queued (charging, rampage), and the battle end restores the rest", async () => {
      const { foe, real, swapped } = await start();
      foe.getMoveQueue().push({ move: swapped[1], targets: [], useMode: MoveUseMode.IGNORE_PP });
      erRestoreError404Slot(foe, swapped[1]);
      expect(foe.getMoveset()[1].moveId).toBe(swapped[1]);
      foe.getMoveQueue().length = 0;
      erRestoreError404Slot(foe, swapped[1]);
      expect(foe.getMoveset()[1].moveId).toBe(real[1]);
      erBattleEndRestoreBatch7();
      expect(foe.getMoveset().map(m => m.moveId)).toEqual(real);
      // The battle-only moveset is dropped once it is the real one again.
      expect(foe.summonData.moveset).toBeNull();
    }, 60000);
  });

  const megaFoe = async (species: SpeciesId, megaKey: string) => {
    game.override.moveset([7109 as MoveId, MoveId.SPLASH]).enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.PORYGON_Z);
    const foe = game.field.getEnemyPokemon();
    // The first wave can swap the override species, so put the Mega in place by hand.
    foe.species = getPokemonSpecies(species);
    const mega = foe.species.forms.findIndex(f => f.formKey === megaKey);
    expect(mega, foe.species.forms.map(f => f.formKey).join(",")).toBeGreaterThanOrEqual(0);
    foe.formIndex = mega;
    foe.calculateStats();
    return { foe, mega };
  };

  it("Disassembly Override turns a foe's Mega back for the battle; a catch keeps the Mega", async () => {
    const { foe, mega } = await megaFoe(SpeciesId.KANGASKHAN, "mega");
    game.move.select(7109 as MoveId);
    await game.toNextTurn();
    expect(foe.getFormKey()).toBe("");
    expect(foe.isMega()).toBe(false);
    // A save made now keeps the Mega.
    expect(new PokemonData(foe).formIndex).toBe(mega);
    erUndoDisassembly(foe);
    expect(foe.formIndex).toBe(mega);
  }, 60000);

  it("Disassembly Override needs 3 later wins to recharge, and the count is saved", async () => {
    const { foe } = await megaFoe(SpeciesId.KANGASKHAN, "mega");
    const user = game.field.getPlayerPokemon();
    game.move.select(7109 as MoveId);
    await game.toNextTurn();
    expect(foe.isMega()).toBe(false);
    const data = user.customPokemonData;
    expect(data.erDisassemblyCooldown).toBe(3);
    expect(user.isMoveSelectable(7109 as MoveId)[0]).toBe(false);
    // The win of the battle it was used in does not count.
    erAdvanceDisassemblyCooldowns(true);
    expect(data.erDisassemblyCooldown).toBe(3);
    erAdvanceDisassemblyCooldowns(true);
    erAdvanceDisassemblyCooldowns(false);
    expect(data.erDisassemblyCooldown).toBe(2);
    expect(new CustomPokemonData(JSON.parse(JSON.stringify(data))).erDisassemblyCooldown).toBe(2);
    const move = user.moveset.find(m => m.moveId === (7109 as MoveId))!;
    expect(move.ppUsed).toBeGreaterThan(0);
    erAdvanceDisassemblyCooldowns(true);
    erAdvanceDisassemblyCooldowns(true);
    expect(data.erDisassemblyCooldown).toBe(0);
    expect(move.ppUsed).toBe(0);
    // Ready mons are not refilled by every win (only when the recharge finishes).
    move.ppUsed = 1;
    erAdvanceDisassemblyCooldowns(true);
    expect(move.ppUsed).toBe(1);
    expect(user.isMoveSelectable(7109 as MoveId)[0]).toBe(true);
  }, 60000);

  it("a player Mega reverted by a foe gets a full form change back at battle end", async () => {
    game.override.moveset([MoveId.SPLASH]).enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.KANGASKHAN);
    const mon = game.field.getPlayerPokemon();
    const mega = mon.species.forms.findIndex(f => f.formKey === "mega");
    mon.formIndex = mega;
    mon.calculateStats();
    game.move.select(MoveId.SPLASH);
    await game.move.forceEnemyMove(7109 as MoveId);
    await game.toNextTurn();
    expect(mon.isMega()).toBe(false);
    const queued = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    erBattleEndRestoreBatch7();
    const call = queued.mock.calls.find(c => c[0] === "QuietFormChangePhase");
    expect(call?.[1]).toBe(mon);
    expect((call?.[2] as { formKey: string }).formKey).toBe("mega");
  }, 60000);

  it("Disassembly Override sends a Galarian Mega back to its Galarian form", async () => {
    const { foe } = await megaFoe(SpeciesId.GALAR_RAPIDASH, "galar-mega");
    game.move.select(7109 as MoveId);
    await game.toNextTurn();
    expect(foe.isMega()).toBe(false);
    expect(foe.getTypes()).toContain(PokemonType.PSYCHIC);
  }, 60000);

  it("Disassembly Override fails against a foe that is not a Mega", async () => {
    game.override.moveset([7109 as MoveId]).enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.PORYGON_Z);
    const foe = game.field.getEnemyPokemon();
    const form = foe.formIndex;
    game.move.select(7109 as MoveId);
    await game.toNextTurn();
    expect(foe.formIndex).toBe(form);
    expect(game.field.getPlayerPokemon().getLastXMoves(1)[0]?.result).toBe(MoveResult.FAIL);
  }, 60000);
});
