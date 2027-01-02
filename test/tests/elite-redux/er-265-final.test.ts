/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { pokemonEvolutions, pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { speciesEggTiers } from "#balance/species-egg-tiers";
import { speciesStarterCosts } from "#balance/starters";
import { allAbilities, allMoves } from "#data/data-lists";
import { ER_ABILITIES } from "#data/elite-redux/er-abilities";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { ER_SPECIES } from "#data/elite-redux/er-species";
import { getCustomMoveAnimSource } from "#data/elite-redux/move-studio/move-runtime-hooks";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { ErAbilityId as A } from "#enums/er-ability-id";
import { ErMoveId as M } from "#enums/er-move-id";
import { ErSpeciesId as S } from "#enums/er-species-id";
import { FormChangeItem } from "#enums/form-change-item";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { type BattleStat, Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const T = PokemonType;
const sp = (id: number) => getPokemonSpecies(id as SpeciesId);
const ab = (id: number) => id as AbilityId;
const mv = (id: number) => id as MoveId;
const evoInto = (from: number) =>
  (pokemonEvolutions[from as SpeciesId] ?? []).map(e => [e.speciesId as number, e.level]);

const NEW_ROWS = ER_SPECIES.filter(d => ER_ID_MAP.species[d.id] >= 10881 && ER_ID_MAP.species[d.id] <= 10927);

describe("Elite Redux 2.65-final species", () => {
  it("adds 47 species with their own stats, abilities and level-up moves", () => {
    expect(NEW_ROWS).toHaveLength(47);
    for (const draft of NEW_ROWS) {
      const id = ER_ID_MAP.species[draft.id];
      const species = sp(id);
      expect(species?.speciesId, draft.name).toBe(id);
      expect(species.baseStats, draft.name).toEqual([...draft.baseStats]);
      for (const ability of [species.ability1, species.ability2, species.abilityHidden]) {
        expect(allAbilities[ability]?.attrs.length, `${draft.name} ability ${ability}`).toBeGreaterThan(0);
      }
      for (const innate of draft.innates) {
        expect(
          allAbilities[ER_ID_MAP.abilities[innate]]?.attrs.length,
          `${draft.name} innate ${innate}`,
        ).toBeGreaterThan(0);
      }
      const level = pokemonSpeciesLevelMoves[id as SpeciesId];
      expect(level?.length, draft.name).toBeGreaterThan(2);
      expect(level.every(([, move]) => allMoves[move] !== undefined)).toBe(true);
    }
  });

  it.each([
    [SpeciesId.ARBOK, S.ASUDEM, 55],
    [SpeciesId.GRANBULL, S.AMICABULL, 50],
    [S.GRIMER_REDUX, S.MUK_REDUX, 36],
    [S.MUK_REDUX, S.MORAVINE, 45],
    [S.PHANPY_REDUX, S.DONPHAN_REDUX, 25],
    [S.DONPHAN_REDUX, S.MASTOPHAN, 50],
    [S.VOLBEEP, S.ASTROBEEP, 50],
    [S.ILLUMARS, S.ILLUMINAUT, 50],
    [S.RUFFLET_REDUX, S.BRAVIARY_REDUX, 34],
    [S.ISOSHREW, S.ISOSLASH, 24],
    [S.ISOSLASH, S.NOXISLASH, 46],
    [S.BAGON_REDUX, S.SHELGON_REDUX, 30],
    [S.SHELGON_REDUX, S.SALAMENCE_REDUX, 50],
    [S.BELDUM_REDUX, S.METANG_REDUX, 20],
    [S.METANG_REDUX, S.METAGROSS_REDUX, 45],
    [S.WINGULL_REDUX, S.PELIPPER_REDUX, 24],
    [S.PELIPPER_REDUX, S.CAULDRICAN, 44],
    [S.NUMBERG, S.CAMEBERG, 33],
    [S.CAMEBERG, S.MANIBERG, 47],
    [S.SWARMOS, S.CAMOUDON, 30],
    [S.PICHU_REDUX, S.PIKACHU_REDUX, 10],
    [S.PIKACHU_REDUX, S.RAICHU_REDUX, 30],
    [S.KLINK_REDUX, S.KLANG_REDUX, 23],
    [S.KLANG_REDUX, S.KLIFTOFF, 36],
  ])("%i evolves into %i at level %i", (from, into, level) => {
    expect(evoInto(from)).toContainEqual([into, level]);
    expect(pokemonPrevolutions[into as unknown as SpeciesId]).toBe(from);
  });

  it.each([
    [S.SALAMENCE_REDUX, S.SALAMENCE_MEGA_REDUX, FormChangeItem.SALAMENCITE_R],
    [S.METAGROSS_REDUX, S.METAGROSS_MEGA_REDUX, FormChangeItem.METAGROSSITE_R],
    [S.AERODACTYL_REDUX, S.AERODACTYL_MEGA_REDUX, FormChangeItem.AERODACTYLITE_R],
    [S.RAICHU_REDUX, S.RAICHU_MEGA_REDUX, FormChangeItem.RAICHUNITE_R],
  ])("%i has the Mega of %i behind its own stone", (base, mega, item) => {
    const form = sp(base).forms.find(f => f.formKey === "mega")!;
    expect(form.baseStats).toEqual(sp(mega).baseStats);
    const edge = pokemonFormChanges[base as unknown as SpeciesId].find(e => e.formKey === "mega")!;
    expect((edge.trigger as unknown as { item: FormChangeItem }).item).toBe(item);
    expect(edge.preFormKey).toBe(sp(base).forms[0].formKey);
  });

  it("only first stages are starters, never a Mega or the inflated Minior", () => {
    for (const id of [S.MINIOR_REDUX, S.CLAWED_MIMIC, S.GRIMER_REDUX, S.VOLBEEP, S.KLINK_REDUX]) {
      expect(speciesStarterCosts[id as unknown as SpeciesId], `${id}`).toBeGreaterThan(0);
      expect(speciesEggTiers[id as unknown as SpeciesId], `${id}`).toBeDefined();
    }
    for (const id of [S.MINIOR_REDUX_INFLATE, S.SALAMENCE_MEGA_REDUX, S.MORAVINE, S.AMICABULL, S.ASUDEM]) {
      expect(speciesStarterCosts[id as unknown as SpeciesId], `${id}`).toBeUndefined();
      expect(speciesEggTiers[id as unknown as SpeciesId], `${id}`).toBeUndefined();
    }
  });

  it("the gender ratios follow the game data", () => {
    expect(sp(S.VOLBEEP).malePercent).toBe(100);
    expect(sp(S.ILLUMARS).malePercent).toBe(0);
    expect(sp(S.BELDUM_REDUX).malePercent).toBeNull();
    expect(sp(S.GRIMER_REDUX).malePercent).toBe(50);
    expect(Math.abs(sp(S.AERODACTYL_REDUX).malePercent! - 87.5)).toBeLessThan(1);
  });

  it("a vanilla Pichu in its Redux form evolves into Pikachu Redux", () => {
    const targets = pokemonEvolutions[SpeciesId.PICHU].filter(e => e.preFormKey === "redux").map(e => e.speciesId);
    expect(targets).toContain(S.PIKACHU_REDUX);
  });
});

describe("Elite Redux 2.65-final form order", () => {
  it.each([
    [SpeciesId.PLUSLE, 1, "mega"],
    [SpeciesId.MINUN, 1, "mega"],
    [SpeciesId.PIKACHU, 9, "mega"],
    [SpeciesId.METAGROSS, 2, "battle-bond"],
  ])("%i keeps form %i as %s, because saves store the index", (id, index, key) => {
    const { forms } = sp(id);
    expect(forms[index].formKey).toBe(key);
    expect(forms.at(-1)?.formKey).toBe("redux");
    expect(forms.map(f => f.formIndex)).toEqual(forms.map((_, i) => i));
  });
});

describe("Elite Redux 2.65-final abilities and moves", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      // Ball Fetch steals ball and bomb moves in ER, so the cases below avoid those.
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      // Early waves swap strong foes for weaker relatives; Pidgeotto stays itself and has no stat or status innate.
      .enemySpecies(SpeciesId.PIDGEOTTO)
      .enemyMoveset(MoveId.CELEBRATE)
      .startingLevel(100)
      .enemyLevel(100);
  });

  const start = async (species: number = SpeciesId.MEW, second?: number) => {
    await game.classicMode.startBattle(...([species, second].filter(Boolean) as SpeciesId[] as [SpeciesId]));
    return [game.field.getPlayerPokemon(), game.field.getEnemyPokemon()] as const;
  };
  const turn = async (move: number) => {
    game.move.use(mv(move));
    await game.toEndOfTurn();
  };
  /** Force every chance roll to hit. */
  const luck = (mon: { randBattleSeedInt: unknown }) =>
    vi.spyOn(mon as { randBattleSeedInt: (r: number) => number }, "randBattleSeedInt").mockReturnValue(0);

  it("all 30 abilities are registered under their own name and do something", () => {
    const rows = ER_ABILITIES.filter(d => ER_ID_MAP.abilities[d.id] >= 5735 && ER_ID_MAP.abilities[d.id] <= 5764);
    expect(rows).toHaveLength(30);
    for (const d of rows) {
      const ability = allAbilities[ER_ID_MAP.abilities[d.id]];
      expect(ability.name).toBe(d.name);
      expect(ability.attrs.length, d.name).toBeGreaterThan(0);
    }
  });

  it.each([
    [A.THERMAL_DWELLER, [AbilityId.HEATPROOF, ER_ID_MAP.abilities[279]]],
    [A.LETHAL_TOUCH, [ER_ID_MAP.abilities[608], ER_ID_MAP.abilities[574]]],
    [A.SEARCHLIGHT, [AbilityId.FRISK, AbilityId.ILLUMINATE]],
    [A.BIOLUMINESCENT, [ER_ID_MAP.abilities[847], AbilityId.ILLUMINATE]],
    [A.BLUESCREEN, [A.BRAIN_FREEZE, AbilityId.SCREEN_CLEANER]],
    [A.CHARGE_SPORES, [ER_ID_MAP.abilities[847], AbilityId.EFFECT_SPORE]],
    [A.ELECTRIC_CURRENT, [AbilityId.STATIC, ER_ID_MAP.abilities[373]]],
    [A.FAE_DOMAIN, [AbilityId.MISTY_SURGE, AbilityId.AROMA_VEIL]],
    [A.DA_VINCI, [AbilityId.WIND_RIDER]],
  ])("combined ability %i carries every part", (id, parts) => {
    const names = allAbilities[id].attrs.map(a => a.constructor.name);
    for (const part of parts) {
      expect(allAbilities[part].attrs.length).toBeGreaterThan(0);
      for (const attr of allAbilities[part].attrs) {
        expect(names, `${part}`).toContain(attr.constructor.name);
      }
    }
  });

  it.each([
    [A.IGNITION, T.FIRE],
    [A.BIOLUMINESCENT, T.ELECTRIC],
    [A.CHARGE_SPORES, T.ELECTRIC],
    [A.DA_VINCI, T.FLYING],
  ])("ability %i adds type %i on entry", async (id, type) => {
    game.override.ability(ab(id));
    const [player] = await start();
    expect(player.getTypes()).toContain(type);
    expect(player.getTypes()).toContain(T.PSYCHIC);
  });

  it.each([
    [A.POISON_UPSURGE, MoveId.SLUDGE_BOMB, 1.2, 1.5],
    [A.ENCHANTED, MoveId.MOONBLAST, 1.2, 1.5],
    [A.CREST_OF_HOPE, MoveId.MOONBLAST, 1.3, 1.8],
  ])("ability %i boosts move %i by %f, or %f at low HP", async (id, move, normal, low) => {
    const [player, enemy] = await start();
    const power = () => allMoves[move].calculateBattlePower(player, enemy, true);
    const base = power();
    const other = allMoves[MoveId.SURF].calculateBattlePower(player, enemy, true);
    game.field.mockAbility(player, ab(id));
    expect(power() / base).toBeCloseTo(normal, 2);
    expect(allMoves[MoveId.SURF].calculateBattlePower(player, enemy, true)).toBe(other);
    player.hp = Math.floor(player.getMaxHp() / 4);
    expect(power() / base).toBeCloseTo(low, 2);
  });

  it("Third-Degree Burn burns a Fire-type and its Fire moves ignore abilities", async () => {
    game.override.enemySpecies(SpeciesId.MAGMAR);
    const [player, enemy] = await start();
    expect(enemy.canSetStatus(StatusEffect.BURN, true, false, player)).toBe(false);
    game.field.mockAbility(player, ab(A.THIRD_DEGREE_BURN));
    expect(enemy.canSetStatus(StatusEffect.BURN, true, false, player)).toBe(true);
    game.field.mockAbility(enemy, AbilityId.FLASH_FIRE);
    await turn(MoveId.FLAMETHROWER);
    expect(enemy.hp).toBeLessThan(enemy.getMaxHp());
  });

  it("without Third-Degree Burn, Flash Fire blocks the same move", async () => {
    game.override.enemyAbility(AbilityId.FLASH_FIRE);
    const [, enemy] = await start();
    await turn(MoveId.FLAMETHROWER);
    expect(enemy.hp).toBe(enemy.getMaxHp());
  });

  it("Light Wield sets Light Screen for 3 turns", async () => {
    game.override.ability(ab(A.LIGHT_WIELD));
    await start();
    const tag = game.scene.arena.getTagOnSide(ArenaTagType.LIGHT_SCREEN, ArenaTagSide.PLAYER);
    expect(tag?.turnCount).toBe(3);
  });

  it("Cackling uses Eerie Laugh on entry, which paralyzes even an Electric-type", async () => {
    game.override.ability(ab(A.CACKLING)).enemySpecies(SpeciesId.ELECTABUZZ);
    const [, enemy] = await start();
    await turn(MoveId.CELEBRATE);
    expect(enemy.status?.effect).toBe(StatusEffect.PARALYSIS);
  });

  it.each([
    [MoveId.SWIFT, true],
    [MoveId.TACKLE, false],
  ])("Fresh Snowfall answers special hits only (move %i: %s)", async (move, answers) => {
    game.override.enemyAbility(ab(A.FRESH_SNOWFALL));
    const [player] = await start();
    await turn(move);
    expect(player.hp < player.getMaxHp()).toBe(answers);
  });

  it.each([
    [MoveId.SIGNAL_BEAM, 24, -1],
    [MoveId.SIGNAL_BEAM, 25, 0],
    [M.ARC_BLAST, 24, -1],
    [MoveId.SURF, 0, 0],
  ])("Blinking Flash: move %i with roll %i leaves accuracy at %i", async (move, roll, stage) => {
    game.override.ability(ab(A.BLINKING_FLASH)).enemySpecies(SpeciesId.MUNCHLAX); // no Keen Eye
    const [player, enemy] = await start();
    vi.spyOn(player, "randBattleSeedInt").mockReturnValue(roll);
    await turn(move);
    expect(enemy.getStatStage(Stat.ACC)).toBe(stage);
  });

  it.each([
    [MoveId.PSYCHIC, 29, true],
    [MoveId.PSYCHIC, 30, false],
    [MoveId.SURF, 0, false],
  ])("Brain Freeze: move %i with roll %i frostbites: %s", async (move, roll, bitten) => {
    game.override.ability(ab(A.BRAIN_FREEZE));
    const [player, enemy] = await start();
    vi.spyOn(player, "randBattleSeedInt").mockReturnValue(roll);
    await turn(move);
    expect(enemy.getTag(BattlerTagType.ER_FROSTBITE) !== undefined).toBe(bitten);
  });

  it("Fearless blocks fear and foe stat drops and halves Ghost damage", async () => {
    const [player, enemy] = await start(SpeciesId.GRANBULL);
    const hit = (move: MoveId) =>
      player.getAttackDamage({ source: enemy, move: allMoves[move], simulated: true, isCritical: false }).damage;
    const [ghost, water] = [hit(MoveId.SHADOW_CLAW), hit(MoveId.SURF)];
    game.field.mockAbility(player, ab(A.FEARLESS));
    expect(hit(MoveId.SHADOW_CLAW) / ghost).toBeCloseTo(0.5, 1);
    expect(hit(MoveId.SURF)).toBe(water);
    expect(player.addTag(BattlerTagType.ER_FEAR, 2, MoveId.NONE, enemy.id)).toBe(false);
    game.move.use(MoveId.CELEBRATE);
    await game.move.forceEnemyMove(MoveId.GROWL);
    await game.toEndOfTurn();
    expect(player.getStatStage(Stat.ATK)).toBe(0);
  });

  it.each([
    [MoveId.CRUNCH, -1],
    [MoveId.TACKLE, 0],
  ])("Gnawing Away: move %i leaves the target's Defense at %i", async (move, stage) => {
    game.override.ability(ab(A.GNAWING_AWAY));
    const [player, enemy] = await start();
    const roll = vi.spyOn(player, "randBattleSeedInt").mockReturnValue(49); // under 50%, over Crunch's own 20%
    await turn(move);
    expect(roll).toHaveBeenCalled();
    expect(enemy.getStatStage(Stat.DEF)).toBe(stage);
  });

  it("Magic Blanket sets Inverse Room at the end of the turn", async () => {
    game.override.ability(ab(A.MAGIC_BLANKET));
    await start();
    game.move.use(MoveId.CELEBRATE);
    await game.toNextTurn();
    expect(game.scene.arena.getTag(ArenaTagType.INVERSE_ROOM)).toBeDefined();
  });

  it.each([
    [0.3, true],
    [0.9, false],
  ])("Rabbit Hat at %f HP switches out when hit: %s", async (ratio, leaves) => {
    game.override.ability(ab(A.RABBIT_HAT)).enemyMoveset(MoveId.FALSE_SWIPE).enemyLevel(5);
    const [player] = await start(SpeciesId.BLISSEY, SpeciesId.SNORLAX);
    player.hp = Math.floor(player.getMaxHp() * ratio);
    game.move.use(MoveId.CELEBRATE);
    if (leaves) {
      game.doSelectPartyPokemon(1);
    }
    await game.toEndOfTurn();
    expect(player.isOnField()).toBe(!leaves);
  });

  it.each([true, false])("Rabbit Hat and a two-hit move, behind a Substitute: %s", async behind => {
    game.override.ability(ab(A.RABBIT_HAT)).enemyMoveset(MoveId.DOUBLE_KICK).enemyLevel(5);
    const [player] = await start(SpeciesId.BLISSEY, SpeciesId.SNORLAX);
    player.hp = Math.floor(player.getMaxHp() * 0.3);
    if (behind) {
      player.addTag(BattlerTagType.SUBSTITUTE, 0, MoveId.NONE, player.id);
      player.hp = Math.floor(player.getMaxHp() * 0.3);
    }
    game.move.use(MoveId.CELEBRATE);
    if (!behind) {
      game.doSelectPartyPokemon(1);
    }
    await game.toEndOfTurn();
    expect(player.isOnField()).toBe(behind);
  });

  it("Rabbit Hat ignores entry hazards", async () => {
    await start(SpeciesId.BLISSEY, SpeciesId.SNORLAX);
    const holder = game.scene.getPlayerParty()[1];
    game.scene.arena.addTag(
      ArenaTagType.SPIKES,
      0,
      MoveId.SPIKES,
      game.field.getEnemyPokemon().id,
      ArenaTagSide.PLAYER,
    );
    game.field.mockAbility(holder, ab(A.RABBIT_HAT));
    holder.hp = Math.floor(holder.getMaxHp() * 0.3);
    game.doSwitchPokemon(1);
    await game.toEndOfTurn();
    expect(holder.hp).toBeLessThan(Math.floor(holder.getMaxHp() * 0.3));
    expect(holder.isOnField()).toBe(true);
  });

  it.each([
    [MoveId.TACKLE, 49, true],
    [MoveId.TACKLE, 50, false],
    [MoveId.SWIFT, 0, false],
  ])("Engulf traps on contact half the time (move %i, roll %i: %s)", async (move, roll, trapped) => {
    game.override.ability(ab(A.ENGULF));
    const [player, enemy] = await start();
    vi.spyOn(player, "randBattleSeedInt").mockReturnValue(roll);
    const added = vi.spyOn(enemy, "addTag");
    await turn(move);
    expect(added.mock.calls.length > 0).toBe(trapped);
  });

  it("Cackling works twice per battle", async () => {
    game.override.ability(ab(A.CACKLING));
    const [player] = await start(SpeciesId.MEW, SpeciesId.SNORLAX);
    const used = () => game.textInterceptor.logs.filter(l => l.includes("Eerie Laugh")).length;
    game.field.mockAbility(game.scene.getPlayerParty()[1], AbilityId.BALL_FETCH);
    for (let i = 0; i < 4; i++) {
      game.doSwitchPokemon(1);
      await game.toNextTurn();
    }
    expect(player.isOnField()).toBe(true);
    expect(used()).toBe(2);
  });

  it("Hocus and Pocus halve damage only next to each other", async () => {
    game.override.battleStyle("double");
    await start(SpeciesId.BLISSEY, SpeciesId.CHANSEY);
    const [left, right] = game.scene.getPlayerField();
    const enemy = game.scene.getEnemyField()[0];
    const hit = () =>
      left.getAttackDamage({ source: enemy, move: allMoves[MoveId.SURF], simulated: true, isCritical: false }).damage;
    const base = hit();
    game.field.mockAbility(left, ab(A.HOCUS));
    expect(hit()).toBe(base);
    game.field.mockAbility(right, ab(A.POCUS));
    expect(hit() / base).toBeCloseTo(0.5, 1);
  });

  it("High Temperature deals 1.5x to and takes 0.5x from Steel Pokemon", async () => {
    game.override.enemySpecies(SpeciesId.KLINK);
    const [player, enemy] = await start();
    expect(enemy.isOfType(T.STEEL)).toBe(true);
    const move = allMoves[MoveId.SURF];
    const out = () => enemy.getAttackDamage({ source: player, move, simulated: true, isCritical: false }).damage;
    const taken = () => player.getAttackDamage({ source: enemy, move, simulated: true, isCritical: false }).damage;
    const base = [out(), taken()];
    game.field.mockAbility(player, ab(A.HIGH_TEMPERATURE));
    expect(out() / base[0]).toBeCloseTo(1.5, 1);
    expect(taken()).toBe(Math.floor(base[1] / 2));
  });

  it("Crashout answers a hit with Explosion and stays on the field", async () => {
    game.override.enemyAbility(ab(A.CRASHOUT));
    const [player, enemy] = await start();
    await turn(MoveId.TACKLE);
    expect(player.hp).toBeLessThan(player.getMaxHp());
    expect(enemy.isFainted()).toBe(false);
    expect(allMoves[MoveId.EXPLOSION].hasAttr("SacrificialAttr")).toBe(true);
  });

  it("Beachball halves Normal damage and raises Speed", async () => {
    const [player, enemy] = await start();
    const hit = (m: MoveId) =>
      enemy.getAttackDamage({ source: player, move: allMoves[m], simulated: true, isCritical: false }).damage;
    const [normal, water] = [hit(MoveId.HYPER_VOICE), hit(MoveId.SURF)];
    game.field.mockAbility(enemy, ab(A.BEACHBALL));
    expect(hit(MoveId.HYPER_VOICE) / normal).toBeCloseTo(0.5, 1);
    expect(hit(MoveId.SURF)).toBe(water);
    await turn(MoveId.TACKLE);
    expect(enemy.getStatStage(Stat.SPD)).toBe(1);
  });

  it("Puffed Out inflates Minior Redux at half HP", async () => {
    game.override.ability(ab(A.PUFFED_OUT)).enemyMoveset(MoveId.FALSE_SWIPE).enemyLevel(5);
    const [player] = await start(S.MINIOR_REDUX);
    expect(player.getFormKey()).toBe("");
    player.hp = Math.floor(player.getMaxHp() * 0.45);
    game.move.use(MoveId.CELEBRATE);
    await game.toNextTurn();
    expect(player.getFormKey()).toBe("inflate");
    expect(player.getSpeciesForm().baseStats).toEqual(sp(S.MINIOR_REDUX_INFLATE).baseStats);
  });

  it.each([
    [M.ARC_BLAST, 20, Stat.SPDEF],
    [M.GLITTER_BEAM, 20, Stat.ACC],
    [M.LUSTER_GLOW, 40, Stat.ATK],
    [M.SPARKLING_BLAST, 30, Stat.ACC],
  ])("move %i has a %i percent chance to lower stat %i", async (id, chance, stat) => {
    expect(allMoves[id].chance).toBe(chance);
    game.override.enemySpecies(SpeciesId.MUNCHLAX); // no Keen Eye
    const [player, enemy] = await start();
    luck(player);
    luck(enemy);
    await turn(id);
    expect(enemy.getStatStage(stat as BattleStat)).toBe(-1);
  });

  it.each([
    [M.BANEFUL_KICK, 10, () => StatusEffect.POISON],
    [M.SCORCHING_RAY, 30, () => StatusEffect.BURN],
  ])("move %i has a %i percent status chance", async (id, chance, effect) => {
    expect(allMoves[id].chance).toBe(chance);
    const [player, enemy] = await start();
    luck(player);
    luck(enemy);
    await turn(id);
    expect(enemy.status?.effect).toBe(effect());
  });

  it.each([
    [M.SHATTER_NOTE, 30, BattlerTagType.ER_FROSTBITE],
    [M.ANKLE_BREAK, 10, BattlerTagType.CONFUSED],
  ])("move %i has a %i percent chance to add %s", async (id, chance, tag) => {
    expect(allMoves[id].chance).toBe(chance);
    const [player, enemy] = await start();
    luck(player);
    const added = vi.spyOn(enemy, "addTag"); // a zero roll also ends confusion within the turn
    await turn(id);
    expect(added.mock.calls.some(([type]) => type === tag)).toBe(true);
  });

  it("Meteoropath Ball follows the weather like Weather Ball", async () => {
    const [player, enemy] = await start();
    const ball = allMoves[M.METEOROPATH_BALL];
    expect(player.getMoveType(ball)).toBe(T.NORMAL);
    const base = ball.calculateBattlePower(player, enemy, true);
    await turn(MoveId.RAIN_DANCE);
    expect(player.getMoveType(ball)).toBe(T.WATER);
    expect(ball.calculateBattlePower(player, enemy, true) / base).toBeCloseTo(2, 1);
  });

  it("Meteoropath Ball keeps its weather type under a type-changing ability", async () => {
    game.override.ability(AbilityId.PIXILATE);
    const [player] = await start();
    await turn(MoveId.RAIN_DANCE);
    expect(player.getMoveType(allMoves[M.METEOROPATH_BALL])).toBe(player.getMoveType(allMoves[MoveId.WEATHER_BALL]));
    expect(player.getMoveType(allMoves[M.METEOROPATH_BALL])).toBe(T.WATER);
  });

  it("the moves carry their contact, kick, horn and sound properties and an animation", () => {
    for (const id of [M.BANEFUL_KICK, M.CHEAP_STAB, M.GHOULISH_GORE]) {
      expect(allMoves[id].hasFlag(MoveFlags.MAKES_CONTACT), `${id}`).toBe(true);
    }
    expect(allMoves[M.ANKLE_BREAK].hasFlag(MoveFlags.MAKES_CONTACT)).toBe(false);
    expect(allMoves[M.ANKLE_BREAK].hasFlag(MoveFlags.KICKING_MOVE)).toBe(true);
    expect(allMoves[M.CHEAP_STAB].hasFlag(MoveFlags.HORN_BASED)).toBe(true);
    expect(allMoves[M.EERIE_LAUGH].hasFlag(MoveFlags.SOUND_BASED)).toBe(true);
    for (let id = 5187; id <= 5198; id++) {
      expect(getCustomMoveAnimSource(id), `${id}`).toBeDefined();
    }
  });
});
