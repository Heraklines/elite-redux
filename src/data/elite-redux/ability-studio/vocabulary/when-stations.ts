/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// PURE vocabulary file: no game imports. Where each WHEN sits in a battle turn, for the Ability Studio's turn strip
// and its what-if evaluator: the `station` (the moment of the turn) and, when it is clear, the `lane` (whether the
// ability owner acts or something is done to it). Written by hand; the vocabulary lint requires an entry for every
// WHEN, so a new trigger cannot silently fall into "Any time". "any" is only for triggers that really can fire at
// any point of the turn.

/** The moments of a battle turn, in order. */
export const WHEN_STATIONS = ["enter", "start", "use", "calc", "land", "ko", "end", "leave", "any"] as const;
export type WhenStation = (typeof WHEN_STATIONS)[number];

/** "me": the ability owner acts (my move, my hit); "foe": something is done to it. Absent: either. */
export const WHEN_LANES = ["me", "foe"] as const;
export type WhenLane = (typeof WHEN_LANES)[number];

export interface WhenPlace {
  readonly station: WhenStation;
  readonly lane?: WhenLane;
}

export const WHEN_PLACES: Readonly<Record<string, WhenPlace>> = {
  "event.on-entry": { station: "enter" },
  "event.ally-entered": { station: "enter" }, // my partner arrives
  "event.foe-enters": { station: "enter" }, // a foe arrives
  "event.wild-pokemon-created": { station: "enter" }, // made before the battle opens
  "event.ability-lost": { station: "any" }, // Gastro Acid, Skill Swap or Neutralizing Gas can strike at any point
  "event.before-entry": { station: "enter" },
  "event.battle-start": { station: "enter" },
  "event.after-battle": { station: "leave" },
  "event.switch-out": { station: "leave" },
  "event.leave-field": { station: "leave" },
  "event.faint": { station: "ko", lane: "foe" },
  "event.end-of-turn": { station: "end" },
  "event.turn-start": { station: "start" },
  "event.wake-up": { station: "end" },
  "event.flinched": { station: "land" },
  "event.berry-phase-end": { station: "end" },
  "event.berry-eaten": { station: "end" },
  "event.before-i-use-move": { station: "use", lane: "me" },
  "event.my-move-starts": { station: "use", lane: "me" },
  "event.after-my-hit": { station: "land", lane: "me" },
  "event.on-ko": { station: "ko", lane: "me" },
  "event.on-win": { station: "ko", lane: "me" },
  "event.after-any-move": { station: "land" },
  "event.after-inflicting-status": { station: "land", lane: "me" },
  "event.after-hit": { station: "land", lane: "foe" },
  "event.after-taking-damage": { station: "land", lane: "foe" },
  "event.after-crit-taken": { station: "land", lane: "foe" },
  "event.before-hit-lands": { station: "land", lane: "foe" },
  "event.got-status": { station: "land", lane: "foe" },
  "event.item-lost": { station: "land", lane: "foe" },
  "event.intimidated": { station: "enter", lane: "foe" }, // Intimidate fires as the foe enters
  "event.weather-changed": { station: "any" }, // weather is set on entry, by moves and runs out at turn end
  "event.weather-each-turn": { station: "end" },
  "event.terrain-changed": { station: "any" }, // like the weather
  "event.biome-changed": { station: "enter" }, // the new biome is set before its first battle
  "event.stat-changed": { station: "land" }, // most stat changes come from a move that lands
  "event.ally-stat-changed": { station: "land" },
  "event.foe-raised-stat": { station: "land" },
  "event.foe-switches-out": { station: "leave" },
  "calc.redirect-move": { station: "start", lane: "foe" },
  "calc.priority": { station: "start", lane: "me" },
  "calc.speed-bypass": { station: "start", lane: "me" },
  "calc.trap-check": { station: "start" }, // checked when the foe picks switch or run
  "calc.run-chance": { station: "start", lane: "me" }, // rolled when I pick run
  "calc.double-battle-chance": { station: "enter" },
  "calc.weight": { station: "calc" },
  "calc.burn-damage": { station: "end" },
  "cancel.burn-attack-cut": { station: "calc" },
  "calc.status-duration": { station: "end" },
  "calc.berry-effect": { station: "end" },
  "calc.berry-threshold": { station: "end" },
  "calc.move-power": { station: "calc", lane: "me" },
  "calc.damage-dealt": { station: "calc", lane: "me" },
  "calc.damage-taken": { station: "calc", lane: "foe" },
  "calc.stab": { station: "calc", lane: "me" },
  "calc.crit-stage": { station: "calc", lane: "me" },
  "calc.crit-multiplier": { station: "calc", lane: "me" },
  "calc.crit-roll": { station: "calc", lane: "me" },
  "calc.hit-count": { station: "calc", lane: "me" },
  "calc.max-multi-hit": { station: "calc", lane: "me" },
  "calc.accuracy": { station: "use", lane: "me" },
  "calc.incoming-accuracy": { station: "use", lane: "foe" },
  "calc.effect-chance": { station: "land", lane: "me" },
  "calc.incoming-effect-chance": { station: "land", lane: "foe" },
  "calc.damage-roll": { station: "calc" },
  "calc.weather-type-debuff": { station: "calc", lane: "me" },
  "calc.stat-value": { station: "calc" },
  "calc.foe-stat-value": { station: "calc" },
  "calc.ally-stat-aura": { station: "calc" },
  "calc.recoil-taken": { station: "land", lane: "me" },
  "calc.ignore-stat-stages": { station: "calc", lane: "me" },
  "calc.attack-stat": { station: "calc", lane: "me" },
  "calc.move-category": { station: "calc", lane: "me" }, // part of working out my damage
  "calc.my-attack-matchup": { station: "calc", lane: "me" },
  "calc.always-hit-check": { station: "use", lane: "me" },
  "calc.defensive-stat-substitute": { station: "calc", lane: "foe" },
  "calc.defensive-stat-pick": { station: "calc", lane: "me" },
  "calc.stage-change-amount": { station: "land" }, // the stat change of a landed move
  "calc.move-type": { station: "use", lane: "me" },
  "calc.type-matchup": { station: "calc", lane: "foe" },
  "calc.move-immunity": { station: "use", lane: "foe" },
  "calc.ignore-type-immunity": { station: "use", lane: "me" },
  "calc.my-type-chart-override": { station: "calc", lane: "me" },
  "calc.ability-bypass": { station: "use", lane: "me" },
  "cancel.stat-drop": { station: "land", lane: "foe" }, // a drop done to me
  "cancel.stat-protect": { station: "land", lane: "foe" },
  "cancel.stat-protect-field": { station: "land", lane: "foe" },
  "cancel.stat-reflect": { station: "land", lane: "foe" },
  "cancel.intimidate": { station: "enter", lane: "foe" }, // Intimidate fires as the foe enters
  "cancel.status": { station: "land", lane: "foe" },
  "cancel.status-immunity": { station: "land", lane: "foe" },
  "cancel.status-immunity-field": { station: "land", lane: "foe" },
  "cancel.status-type-immunity": { station: "land", lane: "foe" },
  "cancel.battle-effect": { station: "land", lane: "foe" },
  "cancel.battle-effect-immunity": { station: "land", lane: "foe" },
  "cancel.battle-effect-immunity-field": { station: "land", lane: "foe" },
  "cancel.weather-damage": { station: "end" },
  "cancel.weather-effect": { station: "end", lane: "foe" }, // weather side effects hit at turn end
  "cancel.weather-suppress": { station: "any" }, // Cloud Nine holds the whole time
  "cancel.interaction": { station: "use", lane: "foe" }, // checked when a move reaches me
  "cancel.crit": { station: "calc", lane: "foe" },
  "cancel.move-selection": { station: "start", lane: "me" }, // checked while I pick my move
  "cancel.hazard-immunity": { station: "enter", lane: "foe" }, // a hazard hits me as I enter
  "cancel.strip-contact": { station: "use", lane: "me" },
  "cancel.skip-charge-turn": { station: "use", lane: "me" },
  "cancel.trapping": { station: "start", lane: "foe" }, // checked when I try to switch or flee
  "cancel.weather-move-modifier": { station: "calc", lane: "me" },
  "cancel.airborne": { station: "any" }, // grounding is asked whenever the game needs it
  "event.my-move-missed": { station: "land", lane: "me" },
  "cancel.item-theft": { station: "land", lane: "foe" },
  "cancel.indirect-damage": { station: "end" },
  "cancel.one-hit-ko": { station: "calc", lane: "foe" },
  "cancel.forced-switch": { station: "leave" },
  "cancel.explosive-moves": { station: "use" },
  "cancel.berry-use": { station: "end" },
  "cancel.reflect-status-move": { station: "use", lane: "foe" },
  "cancel.infiltrate": { station: "use", lane: "me" },
  "calc.incoming-move": { station: "calc", lane: "foe" },
  "calc.outgoing-move": { station: "calc", lane: "me" },
  "while.active": { station: "any" }, // always on
};
