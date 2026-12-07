/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The L1 world: a real battle's Pokemon (never mocks), a deterministic state grid driven by declared
// probes, and the engine-parameter builders that let the L1 differential call `canApply` on original
// and rebuilt attrs.
//
// The grid is "one factor at a time plus HP sweeps": every HP boundary value (full, full-1, 99%, 50%
// +-1 HP, 35% +-1 HP, 25%, 1 HP and every value a declaration's `probes` names) is crossed with the
// status / weather / stage / type variants that matter, instead of a full cartesian product. The
// world is mutated once per state and every binding is evaluated inside that state.

import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { Gender } from "#data/gender";
import { PokemonMove } from "#data/moves/pokemon-move";
import { Status } from "#data/status-effect";
import { Terrain, TerrainType } from "#data/terrain";
import { Weather } from "#data/weather";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { HitResult } from "#enums/hit-result";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import type { GameManager } from "#test/framework/game-manager";
import { BooleanHolder, NumberHolder } from "#utils/common";

export type AxisValue = string | number | boolean;
export type Axes = Readonly<Record<string, AxisValue>>;

/** hp values: "max", "max-N", a number, "N%", "N%+K", "N%-K" (percent of max HP rounded up, then offset). */
export function resolveHp(value: AxisValue, max: number): number {
  if (typeof value === "number") {
    return Math.max(1, Math.min(max, value));
  }
  if (value === "max") {
    return max;
  }
  const relative = /^max-(\d+)$/.exec(value as string);
  if (relative !== null) {
    return Math.max(1, max - Number(relative[1]));
  }
  const percent = /^(\d+(?:\.\d+)?)%([+-]\d+)?$/.exec(value as string);
  if (percent !== null) {
    return Math.max(1, Math.min(max, Math.ceil((max * Number(percent[1])) / 100) + Number(percent[2] ?? 0)));
  }
  throw new Error(`the hp value "${String(value)}" is not understood (use max, max-N, a number, or N%, N%+1, N%-1)`);
}

// ---------------------------------------------------------------------------------------------
// State setters (also used by the L2 scenarios)

export function setStatusOf(mon: Pokemon, effect: StatusEffect): void {
  mon.status = effect === StatusEffect.NONE ? null : new Status(effect);
}

export function setWeatherOf(game: GameManager, weather: WeatherType): void {
  const arena = game.scene.arena;
  arena.weather = weather === WeatherType.NONE ? null : new Weather(weather, 5, 5);
}

export function setTerrainOf(game: GameManager, terrain: TerrainType): void {
  const arena = game.scene.arena;
  arena.terrain = terrain === TerrainType.NONE ? null : new Terrain(terrain, 5, 5);
}

export function setTypesOf(mon: Pokemon, types: readonly PokemonType[] | undefined): void {
  mon.summonData.types = types === undefined ? [] : [...types];
}

// ---------------------------------------------------------------------------------------------
// The grid

export interface GridState {
  readonly name: string;
  readonly hp: AxisValue;
  readonly foeHp: AxisValue;
  readonly status: StatusEffect;
  readonly weather: WeatherType;
  readonly terrain: TerrainType;
  readonly atkStage: number;
  readonly defStage: number;
  readonly holderTypes: readonly PokemonType[] | undefined;
  readonly foeTypes: readonly PokemonType[] | undefined;
  /** Gravity is up (arena tag). */
  readonly gravity: boolean;
  /** The holder carries the grounding tag (Smack Down, BattlerTagType.IGNORE_FLYING). */
  readonly groundedTag: boolean;
  /** The holder has already moved this turn (PokemonTurnData.acted). */
  readonly acted: boolean;
  /** Genders; undefined keeps the Pokemon's own. */
  readonly holderGender: Gender | undefined;
  readonly foeGender: Gender | undefined;
  /** Forces the holder's max HP (an even and an odd value reach different roundings); undefined keeps its own. */
  readonly maxHp: number | undefined;
}

const HP_BOUNDARIES: readonly AxisValue[] = [
  "max",
  "max-1",
  "99%",
  "75%",
  "51%",
  "50%+1",
  "50%",
  "50%-1",
  "35%+1",
  "35%",
  "35%-1",
  "25%",
  1,
];

const BASE: GridState = {
  name: "base",
  hp: "max",
  foeHp: "max",
  status: StatusEffect.NONE,
  weather: WeatherType.NONE,
  terrain: TerrainType.NONE,
  atkStage: 0,
  defStage: 0,
  holderTypes: undefined,
  foeTypes: undefined,
  gravity: false,
  groundedTag: false,
  acted: false,
  holderGender: undefined,
  foeGender: undefined,
  maxHp: undefined,
};

/** Probe axes of the declarations under test, merged: `hp` values become extra HP boundary states. */
export function extraHpValues(
  probeAxes: readonly Axes[] | readonly Record<string, readonly AxisValue[]>[],
): AxisValue[] {
  const values: AxisValue[] = [];
  for (const axes of probeAxes) {
    const hp = (axes as Record<string, unknown>).hp;
    if (Array.isArray(hp)) {
      values.push(...(hp as AxisValue[]));
    } else if (hp !== undefined) {
      values.push(hp as AxisValue);
    }
  }
  return values;
}

export function buildStateGrid(extraHp: readonly AxisValue[] = []): GridState[] {
  const states: GridState[] = [];
  const add = (name: string, patch: Partial<GridState>): void => {
    states.push({ ...BASE, ...patch, name });
  };
  const hps = [...HP_BOUNDARIES];
  // Even and odd max HP: floor(max / 2) and max / 2 only differ for an even max, so both must be probed.
  for (const maxHp of [100, 101]) {
    for (const hp of ["max", "50%+1", "50%", "50%-1", "35%", 1]) {
      add(`max hp ${maxHp}, holder hp ${String(hp)}`, { maxHp, hp });
    }
  }
  for (const value of extraHp) {
    if (!hps.some(existing => String(existing) === String(value))) {
      hps.push(value);
    }
  }
  for (const hp of hps) {
    add(`holder hp ${String(hp)}`, { hp });
  }
  for (const [label, effect] of [
    ["burn", StatusEffect.BURN],
    ["paralysis", StatusEffect.PARALYSIS],
    ["sleep", StatusEffect.SLEEP],
    ["poison", StatusEffect.POISON],
  ] as const) {
    add(`holder ${label}, full hp`, { status: effect });
    add(`holder ${label}, half hp`, { status: effect, hp: "50%" });
  }
  for (const [label, weather] of [
    ["rain", WeatherType.RAIN],
    ["sun", WeatherType.SUNNY],
    ["sandstorm", WeatherType.SANDSTORM],
    ["snow", WeatherType.SNOW],
  ] as const) {
    add(`${label}, full hp`, { weather });
    add(`${label}, hp 50%-1`, { weather, hp: "50%-1" });
  }
  add("electric terrain", { terrain: TerrainType.ELECTRIC });
  add("grassy terrain", { terrain: TerrainType.GRASSY });
  add("holder attack +2", { atkStage: 2 });
  add("holder defense -1", { defStage: -1 });
  add("holder is Water", { holderTypes: [PokemonType.WATER] });
  add("holder is Steel", { holderTypes: [PokemonType.STEEL] });
  add("holder is Fire/Flying", { holderTypes: [PokemonType.FIRE, PokemonType.FLYING] });
  add("foe is Fire", { foeTypes: [PokemonType.FIRE] });
  add("foe is Grass/Poison", { foeTypes: [PokemonType.GRASS, PokemonType.POISON] });
  add("foe is Ground", { foeTypes: [PokemonType.GROUND] });
  add("foe is Dragon", { foeTypes: [PokemonType.DRAGON] });
  add("foe is Dark/Steel", { foeTypes: [PokemonType.DARK, PokemonType.STEEL] });
  add("gravity", { gravity: true });
  add("grounded by a tag", { groundedTag: true });
  add("gravity and grounded by a tag", { gravity: true, groundedTag: true });
  add("holder has already moved", { acted: true });
  add("male holder, female foe", { holderGender: Gender.MALE, foeGender: Gender.FEMALE });
  add("female holder, female foe", { holderGender: Gender.FEMALE, foeGender: Gender.FEMALE });
  add("genderless holder, female foe", { holderGender: Gender.GENDERLESS, foeGender: Gender.FEMALE });
  add("male holder, genderless foe", { holderGender: Gender.MALE, foeGender: Gender.GENDERLESS });
  add("foe hp 50%", { foeHp: "50%" });
  add("foe hp 1", { foeHp: 1 });
  add("rain + burn + half hp", { weather: WeatherType.RAIN, status: StatusEffect.BURN, hp: "50%" });
  add("sun + paralysis + near-full hp, foe Grass", {
    weather: WeatherType.SUNNY,
    status: StatusEffect.PARALYSIS,
    hp: "max-1",
    foeTypes: [PokemonType.GRASS],
  });
  return states;
}

export interface World {
  readonly game: GameManager;
  readonly holder: Pokemon;
  readonly foe: Pokemon;
}

/** Sets the world to `state`. The holder's base types are kept in `baseTypes` so a state can restore them. */
export function applyGridState(world: World, state: GridState): void {
  const { game, holder, foe } = world;
  if (!naturalMaxHp.has(holder)) {
    naturalMaxHp.set(holder, holder.stats[Stat.HP]);
  }
  holder.stats[Stat.HP] = state.maxHp ?? (naturalMaxHp.get(holder) as number);
  holder.hp = resolveHp(state.hp, holder.getMaxHp());
  foe.hp = resolveHp(state.foeHp, foe.getMaxHp());
  setStatusOf(holder, state.status);
  setWeatherOf(game, state.weather);
  setTerrainOf(game, state.terrain);
  holder.setStatStage(Stat.ATK, state.atkStage);
  holder.setStatStage(Stat.DEF, state.defStage);
  setTypesOf(holder, state.holderTypes);
  setTypesOf(foe, state.foeTypes);
  const arena = game.scene.arena;
  const gravityUp = arena.getTag(ArenaTagType.GRAVITY) !== undefined;
  if (state.gravity && !gravityUp) {
    arena.addTag(ArenaTagType.GRAVITY, 5, undefined, holder.id, ArenaTagSide.BOTH, true);
  } else if (!state.gravity && gravityUp) {
    arena.removeTag(ArenaTagType.GRAVITY);
  }
  const grounded = holder.getTag(BattlerTagType.IGNORE_FLYING) !== undefined;
  if (state.groundedTag && !grounded) {
    holder.addTag(BattlerTagType.IGNORE_FLYING, 1, MoveId.SMACK_DOWN, foe.id);
  } else if (!state.groundedTag && grounded) {
    holder.removeTag(BattlerTagType.IGNORE_FLYING);
  }
  holder.turnData.acted = state.acted;
  for (const [mon, gender] of [
    [holder, state.holderGender],
    [foe, state.foeGender],
  ] as const) {
    if (!naturalGender.has(mon)) {
      naturalGender.set(mon, mon.gender);
    }
    mon.gender = gender ?? (naturalGender.get(mon) as Gender);
  }
}

const naturalGender = new WeakMap<Pokemon, Gender>();
const naturalMaxHp = new WeakMap<Pokemon, number>();

/** The moves every closure is evaluated with: type, category, contact, priority, multi-hit, status, chance. */
export const GRID_MOVES: readonly MoveId[] = [
  MoveId.TACKLE,
  MoveId.EMBER,
  MoveId.WATER_GUN,
  MoveId.THUNDERBOLT,
  MoveId.EARTHQUAKE,
  MoveId.SURF,
  MoveId.SUCKER_PUNCH,
  MoveId.QUICK_ATTACK,
  MoveId.FLAME_WHEEL,
  MoveId.DOUBLE_SLAP,
  MoveId.ROCK_SLIDE,
  MoveId.SWORDS_DANCE,
  MoveId.SPLASH,
  MoveId.EXPLOSION,
  MoveId.HYPER_BEAM,
  MoveId.SEISMIC_TOSS,
  // Ghost, Dark, Psychic and sound-based moves (Heavy Metal, Astral Project and the sound-flag users).
  MoveId.SHADOW_BALL,
  MoveId.BITE,
  MoveId.PSYCHIC,
  MoveId.HYPER_VOICE,
];

export function gridMoves(): Move[] {
  return GRID_MOVES.map(id => allMoves[id]);
}

// ---------------------------------------------------------------------------------------------
// Engine parameters per WHEN, for the attr-level differential. Each builder returns exactly the
// object the engine passes to `canApply` at that moment (damage is a NumberHolder for the calc
// moments and a plain number for the after-hit moments, as in ab-attrs.ts).

export interface ParamContext {
  readonly holder: Pokemon;
  readonly foe: Pokemon;
  readonly move: Move;
  /** Damage dealt, for moments that carry it. */
  readonly damage: number;
  /** The stat being calculated, for the stat-value moment (the differential tries every battle stat there). */
  readonly stat?: number;
}

export type ParamBuilder = (ctx: ParamContext) => Record<string, unknown>;

const MATCHUP_VALUES: readonly number[] = [0, 0.25, 0.5, 1, 2, 4];

const holderDamage = (ctx: ParamContext): NumberHolder => new NumberHolder(ctx.damage);

export const PARAM_BUILDERS: Readonly<Record<string, ParamBuilder>> = {
  "event.on-entry": ({ holder }) => ({ pokemon: holder, simulated: false }),
  "event.end-of-turn": ({ holder }) => ({ pokemon: holder, simulated: false }),
  // FaintPhase: `applyAbAttrs("PostVictoryAbAttr", { pokemon: defeatSource })` (the holder landed the knock out).
  "event.on-win": ({ holder }) => ({ pokemon: holder, simulated: false }),
  "event.after-taking-damage": ({ holder, foe, damage }) => ({
    pokemon: holder,
    source: foe,
    damage,
    simulated: false,
  }),
  "event.after-hit": ({ holder, foe, move, damage }) => ({
    pokemon: holder,
    opponent: foe,
    move,
    damage,
    hitResult: HitResult.EFFECTIVE,
    simulated: false,
  }),
  // The moment just before a hit lands (move-effect-phase.ts:612): the engine passes the defender, the attacker and the move.
  "event.before-hit-lands": ({ holder, foe, move }) => ({
    pokemon: holder,
    opponent: foe,
    move,
    simulated: false,
  }),
  "event.after-my-hit": ({ holder, foe, move, damage }) => ({
    pokemon: holder,
    opponent: foe,
    move,
    damage,
    hitResult: HitResult.EFFECTIVE,
    simulated: false,
  }),
  // StatStageChangePhase passes pokemon, stats, stages and selfTarget to PostStatStageChangeAbAttr; here a drop of one stage.
  "event.stat-changed": ({ holder }) => ({
    pokemon: holder,
    stats: [Stat.ATK],
    stages: -1,
    selfTarget: false,
    simulated: false,
  }),
  // Never dispatched by the engine (PreAttackAbAttr is a base class); the same shape as the other attack-side moments.
  "calc.outgoing-move": ({ holder, foe, move }) => ({
    pokemon: holder,
    opponent: foe,
    move,
    simulated: false,
  }),
  "event.ally-stat-changed": ({ holder }) => ({
    pokemon: holder,
    stats: [Stat.ATK],
    stages: -1,
    selfTarget: false,
    simulated: false,
  }),
  // B14 chunk 4 (merge captain activated them): the by-name scans hand over the holder and the foe that entered (Mudball), or the
  // move and its user (the category resolver of Pokemon.getAttackDamage).
  "event.foe-enters": ({ holder, foe }) => ({ pokemon: holder, opponent: foe, simulated: false }),
  "calc.move-category": ({ holder, move }) => ({ move, user: holder }),
  // The one dispatch, Move.doesFlagEffectApply(IGNORE_ABILITIES) (moves/move.ts): `{ pokemon: user, cancelled: new BooleanHolder(false),
  // move: this, target }` (MoveAbilityBypassAbAttrParams); no `simulated` key is passed, so none here. The target is the defender.
  "calc.ability-bypass": ({ holder, foe, move }) => ({
    pokemon: holder,
    cancelled: new BooleanHolder(false),
    move,
    target: foe,
  }),
  "calc.damage-taken": ctx => ({
    pokemon: ctx.holder,
    opponent: ctx.foe,
    move: ctx.move,
    damage: holderDamage(ctx),
    simulated: false,
  }),
  "calc.damage-dealt": ctx => ({
    pokemon: ctx.holder,
    opponent: ctx.foe,
    move: ctx.move,
    damage: holderDamage(ctx),
    simulated: false,
  }),
  "calc.move-immunity": ctx => ({
    pokemon: ctx.holder,
    opponent: ctx.foe,
    move: ctx.move,
    typeMultiplier: new NumberHolder(1),
    cancelled: new BooleanHolder(false),
    simulated: false,
  }),
  // The type-matchup moment (pokemon.ts, getAttackMoveEffectiveness): the matchup multiplier is a NumberHolder. It
  // varies deterministically with the move and the damage value so a ceiling (Tera Shell) is probed above, at and
  // below its cap; both builds of one evaluation get the same value.
  "calc.type-matchup": ctx => ({
    pokemon: ctx.holder,
    opponent: ctx.foe,
    move: ctx.move,
    typeMultiplier: new NumberHolder(MATCHUP_VALUES[(ctx.move.id + (ctx.damage > 1 ? 1 : 0)) % MATCHUP_VALUES.length]),
    cancelled: new BooleanHolder(false),
    simulated: false,
  }),
  // The two engine scans that are not dispatched (Pokemon.getBaseDamage reads resolveStat, getAttackTypeEffectiveness reads fire) ask
  // their question with the holder and the move; this is the same frame the Tier B gate of those classes reads.
  "calc.attack-stat": ctx => ({ pokemon: ctx.holder, move: ctx.move }),
  "calc.my-attack-matchup": ctx => ({ pokemon: ctx.holder, move: ctx.move }),
  // The accuracy-bypass scan (MoveEffectPhase.checkBypassAccAndInvuln) asks the user attr matches(move, user, target); the user is the holder.
  "calc.always-hit-check": ctx => ({ pokemon: ctx.holder, opponent: ctx.foe, move: ctx.move }),
  "cancel.crit": ({ holder }) => ({ pokemon: holder, blockCrit: new BooleanHolder(false) }),
  // The legacy PreDefend hook: what the (undispatched) dodge class would receive.
  "calc.incoming-move": ctx => ({
    pokemon: ctx.holder,
    opponent: ctx.foe,
    move: ctx.move,
    typeMultiplier: new NumberHolder(1),
    cancelled: new BooleanHolder(false),
    simulated: false,
  }),
  // Move.getPriority: `applyAbAttrs("ChangeMovePriorityAbAttr", { pokemon: user, simulated, move: this, priority })`.
  "calc.priority": ctx => ({
    pokemon: ctx.holder,
    move: ctx.move,
    priority: new NumberHolder(ctx.move.priority),
    simulated: false,
  }),
  "calc.move-power": ctx => ({
    pokemon: ctx.holder,
    opponent: ctx.foe,
    move: ctx.move,
    power: new NumberHolder(ctx.move.power),
    simulated: false,
  }),
  // Move.calculateBattleAccuracy (move.ts:1249): the USER is the holder, there is no opponent, and the number is the
  // base accuracy of the move before the evasion and accuracy stages. Added by B05 (SetMoveAccuracyAbAttr).
  "calc.accuracy": ctx => ({
    pokemon: ctx.holder,
    move: ctx.move,
    accuracy: new NumberHolder(ctx.move.accuracy),
    simulated: false,
  }),
  // Pokemon.getCritStage (pokemon.ts:2063): only the holder and the stage number.
  "calc.crit-stage": ctx => ({ pokemon: ctx.holder, critStage: new NumberHolder(0) }),
  // Pokemon.getAttackDamage (pokemon.ts:6071): a critical hit starts at 1.5 (a plain hit at 1, which MultCrit skips).
  "calc.crit-multiplier": ctx => ({ pokemon: ctx.holder, critMult: new NumberHolder(1.5), simulated: false }),
  // Pokemon.getCriticalHitResult (pokemon.ts:6438): the holder attacks `target`, the number is "will crit".
  // B13 chunk 3 (Ring General): the engine asks the TRAPPER (`pokemon`) about the foe it may hold (`opponent`).
  "calc.trap-check": ctx => ({
    pokemon: ctx.holder,
    opponent: ctx.foe,
    trapped: new BooleanHolder(false),
    simulated: false,
  }),
  // B13 chunk 4 (Deadeye Draw): the engine asks the ATTACKER (`pokemon`) whether a hit on `target` is a sure crit
  // (`applyAbAttrs("ConditionalCritAbAttr", { pokemon: source, isCritical, target, move })`, field/pokemon.ts).
  "calc.crit-roll": ctx => ({
    pokemon: ctx.holder,
    target: ctx.foe,
    move: ctx.move,
    isCritical: new BooleanHolder(false),
    simulated: false,
  }),
  // Cancel checks with no opponent (turn-end-phase.ts:89, move.ts:4713).
  "cancel.indirect-damage": ctx => ({ pokemon: ctx.holder, cancelled: new BooleanHolder(false) }),
  "cancel.one-hit-ko": ctx => ({ pokemon: ctx.holder, cancelled: new BooleanHolder(false) }),
  // Added by B05 chunk 3. WeatherEffectPhase (weather-effect-phase.ts:94 and :101): the holder and the weather on the field
  // (null when there is none), a fresh "cancelled" flag.
  "cancel.weather-damage": ctx => ({
    pokemon: ctx.holder,
    weather: globalScene.arena.weather,
    cancelled: new BooleanHolder(false),
  }),
  "cancel.weather-suppress": ctx => ({
    pokemon: ctx.holder,
    weather: globalScene.arena.weather,
    cancelled: new BooleanHolder(false),
  }),
  // Arena.trySetWeather (arena.ts:537): the weather it was just changed to (the arena has stored it already).
  "event.weather-changed": ctx => ({ pokemon: ctx.holder, weather: globalScene.arena.weatherType, simulated: false }),
  // WeatherEffectPhase (weather-effect-phase.ts:135): every Pokemon on the field gets the weather object of the phase, which is the arena's
  // weather. The engine only dispatches while a weather is up; a weatherless grid state passes the arena's `null`. The weather gates of these
  // classes read the arena themselves (getCondition), the same arena the grid sets.
  "event.weather-each-turn": ({ holder }) => ({
    pokemon: holder,
    weather: globalScene.arena.weather,
    simulated: false,
  }),
  // Arena.trySetTerrain (arena.ts:714-715): the arena has stored the new terrain, then every Pokemon on the field gets the terrain type that
  // was just set (the raw argument, not `arena.terrainType`, which reads None while Clueless suppresses the field). The second key it
  // dispatches (TerrainEventTypeChangeAbAttr) takes only `pokemon`.
  "event.terrain-changed": ({ holder }) => ({
    pokemon: holder,
    terrain: globalScene.arena.terrain?.terrainType ?? TerrainType.NONE,
    simulated: false,
  }),
  // ObtainStatusEffectPhase (obtain-status-effect-phase.ts:64-68): the holder already carries the status it just got (doSetStatus), the
  // event carries that status as `effect` and the Pokemon that inflicted it (undefined after a field effect, a Toxic Orb or a self-inflicted
  // status). The grid's status axis is the status just set (None in a statusless state, which the engine never dispatches); the second
  // damage value of the grid takes the "no source" side, identically for both builds.
  "event.got-status": ({ holder, foe, damage }) => ({
    pokemon: holder,
    effect: holder.status?.effect ?? StatusEffect.NONE,
    sourcePokemon: damage > 1 ? undefined : foe,
    simulated: false,
  }),
  // B08 chunk 4. The effect-chance hook is dispatched with the user, the move and the chance holder (Move.getMoveChance); the chance is a plain
  // 30 so the parent's "there is a chance to change" test passes. The defensive-stat pick is dispatched on the ATTACKER (the holder) with the
  // defender and the holder of the stat the damage formula will read.
  "calc.effect-chance": ctx => ({
    pokemon: ctx.holder,
    move: ctx.move,
    chance: new NumberHolder(30),
    simulated: false,
  }),
  "calc.defensive-stat-pick": ctx => ({
    pokemon: ctx.holder,
    defender: ctx.foe,
    statHolder: new NumberHolder(Stat.DEF),
    simulated: false,
  }),
  // Added by B09 chunk 2 (request R-B09-08). MoveEffectPhase (move-effect-phase.ts:455) passes only the user.
  "event.my-move-starts": ({ holder }) => ({ pokemon: holder }),
  // Added by B09 chunk 3 (request R-B09-15). MoveEffectPhase (move-effect-phase.ts:257-259) hands the user, the move, the running
  // hit count (starts at 1) and the first target to the AddSecondStrikeAbAttr dispatch.
  "calc.hit-count": ctx => ({
    pokemon: ctx.holder,
    move: ctx.move,
    hitCount: new NumberHolder(1),
    opponent: ctx.foe,
  }),
  // Added by B09 chunk 4 (request R-B09-30). Move.calculateBattleAccuracy (move.ts:1239): the TARGET is the holder, the user is the
  // opponent, the number is the move accuracy.
  "calc.incoming-accuracy": ctx => ({
    pokemon: ctx.holder,
    opponent: ctx.foe,
    move: ctx.move,
    simulated: false,
    accuracy: new NumberHolder(ctx.move.accuracy),
  }),
  // Added by B09 chunk 4 (request R-B09-30). FaintPhase (faint-phase.ts:268) fans PostKnockOutAbAttr out to every Pokemon on the
  // field with the fainted one as `victim`. The victim's latest received attack (index 0, move-effect-phase.ts:989) is set to a
  // direct hit by the holder, so the holder is the one credited with the knock-out and the "direct hit" rule is reachable.
  "event.on-ko": ctx => {
    ctx.foe.turnData.attacksReceived = [
      {
        move: ctx.move.id,
        result: HitResult.EFFECTIVE,
        damage: ctx.damage,
        critical: false,
        sourceId: ctx.holder.id,
        sourceBattlerIndex: ctx.holder.getBattlerIndex(),
      },
    ];
    return { pokemon: ctx.holder, victim: ctx.foe, simulated: false };
  },
  // Added by B12 chunk 3 (request R-B12-26). The move-type moment (Pokemon.getMoveType): the type holder starts at the move's own type.
  "calc.move-type": ctx => ({
    pokemon: ctx.holder,
    opponent: ctx.foe,
    move: ctx.move,
    moveType: new NumberHolder(ctx.move.type),
    simulated: false,
  }),
  // The wake-up moment (MovePhase.checkSleep): only the woken Pokemon.
  "event.wake-up": ({ holder }) => ({ pokemon: holder, simulated: false }),
  // B18 chunk 3. A stat calculation hands over the holder, the move, the stat and the value being built (StatMultiplierAbAttr and, for the
  // ally dispatch, AllyStatMultiplierAbAttr: `target` is the Pokemon that receives the stat and `ignoreAbility` the Mold Breaker flag). The
  // grid has no stat axis, so the stat is picked from the grid move's position: all seven stats, Accuracy and Evasion included, are asked.
  "calc.stat-value": ({ holder, foe, move, stat: forcedStat }) => {
    const index = Math.max(0, GRID_MOVES.indexOf(move.id));
    const stats = [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD, Stat.ACC, Stat.EVA];
    return {
      pokemon: holder,
      target: foe,
      stat: forcedStat ?? stats[index % stats.length],
      statVal: new NumberHolder(100),
      move,
      ignoreAbility: index % 4 === 3,
      simulated: false,
    };
  },
  // B18 chunk 4. The faint check hands over the holder, the foe that knocked it out and that foe's move (faint-phase.ts: the newest hit it took;
  // after poison, weather or recoil there is neither). The grid has no such axes, so the grid move's position picks the case: no attacker,
  // the holder as its own attacker, or no move; every other position is a normal knock-out by the foe with the grid move.
  "event.faint": ({ holder, foe, move }) => {
    const index = Math.max(0, GRID_MOVES.indexOf(move.id));
    return {
      pokemon: holder,
      attacker: index % 5 === 3 ? undefined : index % 6 === 4 ? holder : foe,
      move: index % 7 === 5 ? undefined : move,
      hitResult: HitResult.EFFECTIVE,
      simulated: false,
    };
  },
  // B14 chunk 2 (Booby Trap): the item-loss code hands over the Pokemon that took or knocked off the item.
  "event.item-lost": ({ holder, foe }) => ({ pokemon: holder, opponent: foe, simulated: false }),
  // B15 chunk 2. The holder's own move was just used (PostMoveUsed hands over a PokemonMove and the user as `source`).
  // The "someone else used it" half of the gate is proven in test/tests/elite-redux/decomp/B15/chunk2.test.ts.
  "event.after-any-move": ctx => ({
    pokemon: ctx.holder,
    // B06 (a foe's dance) and B15 (the holder's own move) read different sides; the second damage value of the grid
    // takes the holder's side, so both readings are exercised, identically for both builds.
    source: ctx.damage > 1 ? ctx.holder : ctx.foe,
    move: new PokemonMove(ctx.move.id),
    targets: [ctx.foe.getBattlerIndex()],
    simulated: false,
  }),
  // B18 chunk 1. The turn-order jump check hands over only the holder (BypassSpeedChanceAbAttr: pokemon, simulated).
  "calc.speed-bypass": ({ holder }) => ({ pokemon: holder, simulated: false }),
  // B18 chunk 2. The effect-chance calc hands over the target (holder), the move and the chance as a holder; the grid uses the move's own chance.
  "calc.incoming-effect-chance": ({ holder, move }) => ({
    pokemon: holder,
    move,
    simulated: false,
    chance: new NumberHolder(move.chance),
  }),
  // B18 chunk 3. The stat drop check hands over the holder, the stat, the change, the source and the cancel flag. The grid has no such axes, so
  // the grid move's position picks the change (-1, -2, +1, 0), the source (the foe, nobody, or `undefined`) and an already blocked drop.
  "cancel.stat-drop": ({ holder, foe, move }) => {
    const index = Math.max(0, GRID_MOVES.indexOf(move.id));
    return {
      pokemon: holder,
      stat: Stat.ATK,
      stages: [-1, -2, 1, 0][index % 4],
      source: index % 5 === 3 ? null : index % 7 === 5 ? undefined : foe,
      cancelled: new BooleanHolder(index % 6 === 4),
      simulated: false,
    };
  },
};
