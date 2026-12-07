/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Completion pass S4 (requests/completion/PLAN.md section 2): the frame facts of calc.ability-bypass (move user),
// calc.effect-chance (move user) and calc.defensive-stat-pick (other = the defender). Each wave-3 spec is compared
// with the class gate it replaces, on the parameter object the engine dispatch passes.
import { SuperEffectiveMoveAbilityBypassAbAttr } from "#abilities/ab-attrs";
import { compileCondition } from "#data/elite-redux/ability-studio/vocabulary/evaluate/conditions";
import { frameFromAttrParams } from "#data/elite-redux/ability-studio/vocabulary/evaluate/frame";
import { getWhen } from "#data/elite-redux/ability-studio/vocabulary/when-registry";
import { DefenseStatSwapOnStatusedFoeAbAttr } from "#data/elite-redux/archetypes/defense-stat-swap-on-statused-foe";
import { TypeFilteredEffectChanceMultiplierAbAttr } from "#data/elite-redux/archetypes/type-filtered-effect-chance";
import { PokemonType } from "#enums/pokemon-type";
import { StatusEffect } from "#enums/status-effect";
import { BooleanHolder, NumberHolder } from "#utils/common";
import { describe, expect, it } from "vitest";

const MOVE = { id: 1, type: PokemonType.NORMAL, category: 0 };

describe("S4: frame and slot facts", () => {
  it("calc.ability-bypass provides other and moveUser; the Deadly Precision gate spec is the class gate", () => {
    expect(getWhen("calc.ability-bypass")?.provides).toEqual(["holder", "other", "move", "moveUser"]);
    const attr = new SuperEffectiveMoveAbilityBypassAbAttr();
    const spec = compileCondition({ block: "move.effectiveness", params: { cmp: "gt", n: 1 } });
    const pokemon = { id: 1 };
    for (const target of [undefined, null, 0.5, 1, 2, 4]) {
      const foe = typeof target === "number" ? { getMoveEffectiveness: () => target } : target;
      const params = { pokemon, move: MOVE, target: foe, cancelled: new BooleanHolder(false) } as never;
      const frame = frameFromAttrParams("calc.ability-bypass", params);
      expect(frame.moveUser).toBe(pokemon);
      expect(spec(frame), String(target)).toBe(attr.gate(params));
    }
  });

  it("calc.effect-chance provides moveUser = the holder; the Corrupted Mind gate spec is the class gate", () => {
    expect(getWhen("calc.effect-chance")?.provides).toEqual(["holder", "move", "moveUser"]);
    const attr = new TypeFilteredEffectChanceMultiplierAbAttr(PokemonType.PSYCHIC, 2);
    const spec = compileCondition({ block: "move.type", params: { type: "PSYCHIC", effective: true } });
    for (const resolved of [PokemonType.PSYCHIC, PokemonType.NORMAL]) {
      const pokemon = { getMoveType: () => resolved };
      const params = { pokemon, move: MOVE, chance: new NumberHolder(0.1), simulated: false } as never;
      const frame = frameFromAttrParams("calc.effect-chance", params);
      expect(frame.moveUser).toBe(pokemon);
      expect(spec(frame), PokemonType[resolved]).toBe(attr.gate(params));
    }
  });

  it("calc.defensive-stat-pick reads other from defender (only there); the Exploit Weakness spec is the class gate", () => {
    const attr = new DefenseStatSwapOnStatusedFoeAbAttr();
    const spec = compileCondition({
      block: "status.has-any",
      params: { who: "other", statuses: "POISON, TOXIC, PARALYSIS, SLEEP, FREEZE, BURN, FAINT" },
    });
    for (const status of [
      null,
      { effect: StatusEffect.NONE },
      { effect: StatusEffect.BURN },
      { effect: StatusEffect.FAINT },
    ]) {
      const defender = { status };
      const params = { pokemon: {}, simulated: false, defender, statHolder: new NumberHolder(0) } as never;
      const frame = frameFromAttrParams("calc.defensive-stat-pick", params);
      expect(frame.other).toBe(defender);
      expect(spec(frame), JSON.stringify(status)).toBe(attr.gate(params));
    }
    // Every other WHEN keeps ignoring a `defender` field.
    expect(frameFromAttrParams("calc.stat-value", { pokemon: {}, defender: {} }).other).toBeUndefined();
  });
});
