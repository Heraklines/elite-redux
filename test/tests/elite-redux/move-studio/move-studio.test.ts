/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { speciesEggMoves } from "#balance/moves/egg-moves";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { tmSpecies } from "#balance/tm-species-map";
import { applyAnimRecolorToGameObject, getMoveAnimUrl } from "#data/battle-anims";
import { allMoves } from "#data/data-lists";
import { getVocabularyJson } from "#data/elite-redux/ability-studio/vocabulary/vocabulary-json";
import { compileCustomMoveBlueprint } from "#data/elite-redux/move-studio/compile-custom-move";
import {
  applyCustomMoveLearnsets,
  getCustomMoveAnimRecolor,
  getCustomMoveChargeAnimRecolor,
  initCustomMoves,
} from "#data/elite-redux/move-studio/init-custom-moves";
import {
  applyMoveAuraToPokemon,
  clearAllBattleMoveAuras,
  dispatchCustomMoveAuraAttrs,
  getActiveMoveAuras,
  onMoveAuraPokemonSwitchOut,
  tickMoveAurasOnTurnEnd,
} from "#data/elite-redux/move-studio/move-aura-hook";
import type { CustomMoveBlueprintV1 } from "#data/elite-redux/move-studio/move-blueprint";
import { deconstructAllMoves } from "#data/elite-redux/move-studio/move-deconstructor";
import { exportMoveVocabulary } from "#data/elite-redux/move-studio/move-vocabulary";
import { validateCustomMoveBlueprint, validateCustomMovesDelta } from "#data/elite-redux/move-studio/validate-move";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";
import { ErSwapHeldItemAttr } from "#moves/move";
import { NumberHolder } from "#utils/common";
import { describe, expect, it } from "vitest";
import customMoves from "../../../../src/data/elite-redux/er-custom-moves.json";

function makeFakePokemon(overrides: Record<string, unknown> = {}): Pokemon {
  return {
    id: 101,
    hp: 40,
    status: null,
    moveset: [{ moveId: MoveId.TACKLE, ppUsed: 4, ppUp: 0 }],
    turnData: { attacksReceived: [], moveHistory: [] },
    isPlayer: () => true,
    isFainted: () => false,
    getMaxHp: () => 100,
    getTypes: () => [PokemonType.ELECTRIC, PokemonType.STEEL],
    getNameToRender: () => "Testmon",
    randBattleSeedInt: () => 0,
    heal(this: { hp: number; getMaxHp(): number }, amount: number) {
      this.hp = Math.min(this.getMaxHp(), this.hp + amount);
    },
    resetStatus(this: { status: unknown }) {
      this.status = null;
    },
    getAllies: () => [],
    getOpponents: () => [],
    getHeldItems: () => [],
    ...overrides,
  } as unknown as Pokemon;
}

describe("Move Studio v1 — deconstructor, validator, compiler, and cross-studio bridges", () => {
  it("deconstructs all 1,050+ live moves with Tier-1 blocks and Tier-2 borrowable attrs", () => {
    const vocab = exportMoveVocabulary();
    expect(vocab.blocks.length).toBeGreaterThanOrEqual(55);
    expect(vocab.flags.length).toBe(31);

    const catalog = deconstructAllMoves();
    expect(catalog.stats.totalMoves).toBeGreaterThanOrEqual(1050);
    expect(catalog.stats.tier1MappedAttrs).toBeGreaterThan(500);

    const byId = new Map(catalog.moves.map(m => [m.id, m]));
    const freezeDry = byId.get(MoveId.FREEZE_DRY);
    expect(freezeDry).toBeDefined();
    expect(freezeDry?.blocks.some(b => b.block === "move.super-effective-vs-type")).toBe(true);

    const closeCombat = byId.get(MoveId.CLOSE_COMBAT);
    expect(closeCombat?.blocks.some(b => b.block === "move.stat-change")).toBe(true);

    const uTurn = byId.get(MoveId.U_TURN);
    expect(uTurn?.blocks.some(b => b.block === "move.self-switch")).toBe(true);

    const tripleAxel = byId.get(MoveId.TRIPLE_AXEL);
    expect(tripleAxel?.blocks.some(b => b.block === "move.multi-hit" && b.params?.escalating === true)).toBe(true);

    const gigatonHammer = byId.get(MoveId.GIGATON_HAMMER);
    expect(gigatonHammer?.blocks.some(b => b.block === "move.no-consecutive-use")).toBe(true);

    const bloodMoon = byId.get(MoveId.BLOOD_MOON);
    expect(bloodMoon?.blocks.some(b => b.block === "move.no-consecutive-use")).toBe(true);

    const erCustomSample = catalog.moves.find(m => m.id >= 5000);
    expect(erCustomSample).toBeDefined();
    expect(erCustomSample?.name.length).toBeGreaterThan(0);
  });

  it("validates custom moves, enforces ID bands, and blocks non-battle-safe item mutators", () => {
    const validBp: CustomMoveBlueprintV1 = {
      version: 1,
      id: 7001,
      slug: "aether_slash",
      name: "Aether Slash",
      description: "A radiant blade slash with sharp follow-through.",
      mode: "custom",
      moveClass: "AttackMove",
      type: "FAIRY",
      category: "PHYSICAL",
      power: 85,
      accuracy: 100,
      pp: 15,
      priority: 0,
      chance: 20,
      target: "NEAR_OTHER",
      flags: ["MAKES_CONTACT", "SLICING_MOVE"],
      animSourceMoveId: MoveId.SACRED_SWORD,
      nativeBlocks: [{ block: "move.high-crit", params: {} }],
      itemEffects: [
        {
          trigger: "on-hit",
          target: "user",
          chance: 100,
          effect: { block: "item.heal-hp-percent", params: { percent: 20 } },
        },
      ],
    };

    expect(validateCustomMoveBlueprint(validBp, "aether_slash").ok).toBe(true);
    expect(validateCustomMovesDelta({ aether_slash: validBp }).ok).toBe(true);

    // Reject bad custom ID band
    expect(validateCustomMoveBlueprint({ ...validBp, id: 120 }, "aether_slash").ok).toBe(false);

    // Reject disallowed permanent save mutator in battle moves
    const badItemRes = validateCustomMoveBlueprint(
      {
        ...validBp,
        itemEffects: [
          { trigger: "on-hit", target: "user", effect: { block: "item.add-voucher", params: { count: 1 } } },
        ],
      },
      "aether_slash",
    );
    expect(badItemRes.ok).toBe(false);
    expect(badItemRes.errors[0]).toContain("battle-safe allowlist");

    // Reject duplicate move IDs across delta
    const dupRes = validateCustomMovesDelta({
      aether_slash: validBp,
      other_slash: { ...validBp, slug: "other_slash" },
    });
    expect(dupRes.ok).toBe(false);
    expect(dupRes.error).toContain("duplicate move id");
  });

  it("rejects hook effect ids and aura rules the vocabulary does not know", () => {
    const vocab = getVocabularyJson();
    const base = { ...(customMoves as unknown as Record<string, CustomMoveBlueprintV1>).custom_move_7000 };
    expect(validateCustomMoveBlueprint(base, "custom_move_7000", vocab).ok).toBe(true);
    const badHook = { ...base, abilityHooks: [{ moment: "move.before-use", do: [{ block: "effect.not-real" }] }] };
    const hookRes = validateCustomMoveBlueprint(badHook, "custom_move_7000", vocab);
    expect(hookRes.ok).toBe(false);
    expect(hookRes.errors[0]).toContain("effect.not-real");
    const badAura = {
      ...base,
      auras: [
        {
          name: "Bad",
          target: "user",
          duration: "2-turns",
          trigger: "on-hit",
          rules: [{ key: "r", when: { block: "when.not-real" }, do: [{ block: "effect.clear-weather" }], chance: 100 }],
        },
      ],
    };
    expect(validateCustomMoveBlueprint(badAura, "custom_move_7000", vocab).ok).toBe(false);
  });

  it("compiles Layer 1 native blocks, MoveFlags, and Layer 2 donor borrowing cleanly", () => {
    const freezeDryAttrsBefore = allMoves[MoveId.FREEZE_DRY].attrs.length;
    const freezeDryAttrIdx = allMoves[MoveId.FREEZE_DRY].attrs.findIndex(a => a.constructor.name === "FreezeDryAttr");
    expect(freezeDryAttrIdx).toBeGreaterThanOrEqual(0);

    const bp: CustomMoveBlueprintV1 = {
      version: 1,
      id: 7002,
      slug: "storm_cleaver",
      name: "Storm Cleaver",
      description: "Electric blade that cleaves through Ground and Water alike.",
      mode: "custom",
      moveClass: "AttackMove",
      type: "ELECTRIC",
      category: "PHYSICAL",
      power: 90,
      accuracy: 100,
      pp: 10,
      priority: 0,
      chance: 100,
      target: "NEAR_OTHER",
      flags: ["MAKES_CONTACT", "SLICING_MOVE", "IGNORE_PROTECT"],
      nativeBlocks: [
        { block: "move.super-effective-vs-type", params: { vsType: "GROUND", multiplier: 2 } },
        { block: "move.dual-type", params: { secondType: "STEEL" } },
      ],
      borrowedAttrs: [{ sourceMoveId: MoveId.FREEZE_DRY, attrIndex: freezeDryAttrIdx }],
    };

    const compiled = compileCustomMoveBlueprint(bp);
    expect(compiled.name).toBe("Storm Cleaver");
    expect(compiled.hasFlag(MoveFlags.SLICING_MOVE)).toBe(true);
    expect(compiled.hasFlag(MoveFlags.MAKES_CONTACT)).toBe(true);
    expect(compiled.hasFlag(MoveFlags.IGNORE_PROTECT)).toBe(true);
    expect(compiled.attrs.filter(a => a.constructor.name === "DualTypeMoveAttr")).toHaveLength(1);
    expect(compiled.getAttrs("FreezeDryAttr")).toHaveLength(1);
    // Donor Freeze-Dry remains untouched
    expect(allMoves[MoveId.FREEZE_DRY].attrs.length).toBe(freezeDryAttrsBefore);

    // Custom type-chart override turns 0x vs Ground into 2x
    const overrideAttr = compiled.attrs.find(a => a.constructor.name === "MoveStudioTypeEffectivenessAttr");
    expect(overrideAttr).toBeDefined();
    const mult = new NumberHolder(0);
    overrideAttr!.apply(makeFakePokemon(), makeFakePokemon(), compiled, [
      mult,
      [PokemonType.GROUND],
      PokemonType.ELECTRIC,
    ]);
    expect(mult.value).toBe(2);
  });

  it("executes Layer 3 Ability Studio hooks (calc-power, calc-type, calc-accuracy, calc-priority) and Layer 5 Item effects", () => {
    const bp: CustomMoveBlueprintV1 = {
      version: 1,
      id: 7003,
      slug: "resonance_pulse",
      name: "Resonance Pulse",
      description: "Boosts power when low HP, matches primary type, heals & restores PP.",
      mode: "custom",
      moveClass: "AttackMove",
      type: "NORMAL",
      category: "SPECIAL",
      power: 80,
      accuracy: 90,
      pp: 15,
      priority: 0,
      chance: 100,
      target: "NEAR_OTHER",
      flags: ["PULSE_MOVE"],
      abilityHooks: [
        {
          moment: "move.calc-power",
          if: [{ block: "hp.at-most", params: { who: "holder", pct: 50 } }],
          powerMultiplier: 1.5,
        },
        {
          moment: "move.calc-type",
          overrideType: "USER_PRIMARY",
        },
        {
          moment: "move.calc-accuracy",
          if: [{ block: "hp.at-most", params: { who: "holder", pct: 50 } }],
          overrideAccuracy: -1,
        },
        {
          moment: "move.calc-priority",
          if: [{ block: "hp.at-most", params: { who: "holder", pct: 50 } }],
          priorityDelta: 1,
        },
      ],
      itemEffects: [
        {
          trigger: "on-hit",
          target: "user",
          chance: 100,
          effect: { block: "item.heal-hp-percent", params: { percent: 25 } },
        },
        { trigger: "on-hit", target: "user", chance: 100, effect: { block: "item.pp-restore", params: { amount: 2 } } },
      ],
    };

    const compiled = compileCustomMoveBlueprint(bp);
    const lowHpUser = makeFakePokemon({ hp: 40 }); // 40/100 < 50%
    const foe = makeFakePokemon({ id: 202, hp: 100 });

    const power = new NumberHolder(80);
    compiled.getAttrs("VariablePowerAttr").forEach(a => a.apply(lowHpUser, foe, compiled, [power]));
    expect(power.value).toBe(120);

    const mType = new NumberHolder(PokemonType.NORMAL);
    compiled.getAttrs("VariableMoveTypeAttr").forEach(a => a.apply(lowHpUser, foe, compiled, [mType]));
    expect(mType.value).toBe(PokemonType.ELECTRIC);

    const acc = new NumberHolder(90);
    compiled.getAttrs("VariableAccuracyAttr").forEach(a => a.apply(lowHpUser, foe, compiled, [acc]));
    expect(acc.value).toBe(-1);

    const prio = new NumberHolder(0);
    compiled.getAttrs("IncrementMovePriorityAttr").forEach(a => a.apply(lowHpUser, foe, compiled, [prio]));
    expect(prio.value).toBe(1);

    // Layer 5 Item effects execute heal (+25 HP: 40 -> 65) and PP restore (ppUsed 4 -> 2)
    for (const attr of compiled.attrs.filter(a => a.constructor.name === "MoveStudioItemEffectAttr")) {
      attr.apply(lowHpUser, foe, compiled, []);
    }
    expect(lowHpUser.hp).toBe(65);
    expect(lowHpUser.moveset[0].ppUsed).toBe(2);
  });

  it("manages Layer 4 timed Move Auras (compilation, turn-end tick expiry, and switch-out cleanup)", () => {
    const mon = makeFakePokemon();
    const aura = applyMoveAuraToPokemon(mon, {
      id: "solar_stance",
      name: "Solar Stance",
      target: "user",
      duration: "2-turns",
      trigger: "on-hit",
      rules: [
        {
          key: "boost-fire",
          when: { block: "calc.move-power" },
          if: [{ block: "move.type", params: { type: "FIRE" } }],
          do: [{ block: "effect.multiply-power", params: { multiplier: 1.5 } }],
          chance: 100,
        },
      ],
    });
    expect(aura).not.toBeNull();
    expect(getActiveMoveAuras(mon)).toHaveLength(1);
    expect(getActiveMoveAuras(mon)[0].attrs.length).toBeGreaterThan(0);

    tickMoveAurasOnTurnEnd([mon]);
    expect(getActiveMoveAuras(mon)).toHaveLength(1);
    expect(getActiveMoveAuras(mon)[0].remainingTurns).toBe(1);

    tickMoveAurasOnTurnEnd([mon]);
    expect(getActiveMoveAuras(mon)).toHaveLength(0);

    // Verify until-switch clears on switch, while rest-of-battle persists until battle end
    applyMoveAuraToPokemon(mon, {
      id: "temp_guard",
      name: "Temp Guard",
      target: "user",
      duration: "until-switch",
      trigger: "on-hit",
      rules: aura
        ? [
            {
              key: "r1",
              when: { block: "calc.move-power" },
              do: [{ block: "effect.multiply-power", params: { multiplier: 1.2 } }],
              chance: 100,
            },
          ]
        : [],
    });
    applyMoveAuraToPokemon(mon, {
      id: "battle_oath",
      name: "Battle Oath",
      target: "user",
      duration: "rest-of-battle",
      trigger: "on-hit",
      rules: [
        {
          key: "r2",
          when: { block: "calc.move-power" },
          do: [{ block: "effect.multiply-power", params: { multiplier: 1.1 } }],
          chance: 100,
        },
      ],
    });
    expect(getActiveMoveAuras(mon)).toHaveLength(2);
    onMoveAuraPokemonSwitchOut(mon);
    expect(getActiveMoveAuras(mon).map(a => a.id)).toEqual(["battle_oath"]);
    clearAllBattleMoveAuras([mon]);
    expect(getActiveMoveAuras(mon)).toHaveLength(0);
  });

  it("loads every shipped custom move without errors", () => {
    const res = initCustomMoves();
    expect(res.errors).toEqual([]);
    expect(res.registered + res.overridden).toBe(Object.keys(customMoves).length);
  });

  it("registers custom moves at boot, redirects animations, and applies learnset/egg/TM assignments", () => {
    const res = initCustomMoves({
      cosmos_blade: {
        version: 1,
        id: 7099,
        slug: "cosmos_blade",
        name: "Cosmos Blade",
        description: "Test custom move registration.",
        mode: "custom",
        moveClass: "AttackMove",
        type: "PSYCHIC",
        category: "PHYSICAL",
        power: 95,
        accuracy: 100,
        pp: 10,
        priority: 0,
        chance: -1,
        target: "NEAR_OTHER",
        flags: ["SLICING_MOVE"],
        animSourceMoveId: MoveId.SACRED_SWORD,
        learnsetAssignments: {
          levelUp: [{ speciesId: 25, level: 55 }],
          eggMoves: [25],
          tmCompatible: [25],
        },
      },
    });
    expect(res.registered).toBe(1);
    expect(res.errors).toEqual([]);
    expect(allMoves[7099]?.name).toBe("Cosmos Blade");
    expect(getMoveAnimUrl(7099 as MoveId)).toBe("./battle-anims/sacred-sword.json");

    const ls = applyCustomMoveLearnsets();
    expect(ls.levelUp).toBeGreaterThanOrEqual(1);
    expect(
      (pokemonSpeciesLevelMoves as Record<number, [number, number][]>)[25].some(([l, m]) => l === 55 && m === 7099),
    ).toBe(true);
    expect((speciesEggMoves as Record<number, number[]>)[25]).toContain(7099);
    expect((tmSpecies as Record<number, number[]>)[7099]).toContain(25);
  });

  it("compiles all 18 new wacky native blocks, forgiving enum names, and adaptive Physical/Special category", () => {
    const vocab = exportMoveVocabulary();
    expect(vocab.blocks.length).toBeGreaterThanOrEqual(90);

    const bp: CustomMoveBlueprintV1 = {
      version: 1,
      id: 7101,
      slug: "chaos_singularity",
      name: "Chaos Singularity",
      description: "Combines all wacky Move Studio blocks.",
      mode: "custom",
      moveClass: "AttackMove",
      type: "PSYCHIC",
      category: "SPECIAL",
      power: 95,
      accuracy: 100,
      pp: 10,
      priority: 0,
      chance: 100,
      target: "NEAR_OTHER",
      flags: ["PULSE_MOVE"],
      nativeBlocks: [
        { block: "move.adaptive-category", params: {} },
        { block: "move.invert-stats", params: {} },
        { block: "move.copy-stats", params: {} },
        { block: "move.hp-split", params: {} },
        { block: "move.force-room", params: { room: "Inverse Room", turns: 5 } },
        { block: "move.swap-field-effects", params: {} },
        { block: "move.swap-items", params: {} },
        { block: "move.change-target-type", params: { type: "WATER" } },
        { block: "move.add-target-type", params: { type: "FAIRY" } },
        { block: "move.copy-target-type", params: {} },
        { block: "move.shed-type", params: { type: "FIRE" } },
        { block: "move.weather-type", params: {} },
        { block: "move.terrain-type", params: {} },
        { block: "move.typeless", params: {} },
        { block: "move.bypass-redirect", params: {} },
        { block: "move.echo-followup", params: { moveId: "EARTHQUAKE", power: 45, chance: 100 } },
        { block: "move.random-move", params: {} },
        { block: "move.copy-last-move", params: { fromTarget: true } },
        { block: "move.status", params: { status: "Bleed", chance: 50 } },
      ],
    };

    expect(validateCustomMoveBlueprint(bp).ok).toBe(true);
    const compiled = compileCustomMoveBlueprint(bp);
    expect(compiled.getAttrs("VariableMoveCategoryAttr")).toHaveLength(1);
    expect(compiled.getAttrs("InvertStatsAttr")).toHaveLength(1);
    expect(compiled.getAttrs("CopyStatsAttr")).toHaveLength(1);
    expect(compiled.getAttrs("HpSplitAttr")).toHaveLength(1);
    expect(compiled.getAttrs("AddArenaTagAttr")).toHaveLength(1);
    expect(compiled.getAttrs("SwapArenaTagsAttr")).toHaveLength(1);
    expect(compiled.attrs.some(a => a instanceof ErSwapHeldItemAttr)).toBe(true);
    expect(compiled.getAttrs("ChangeTypeAttr")).toHaveLength(1);
    expect(compiled.getAttrs("AddTypeAttr")).toHaveLength(1);
    expect(compiled.getAttrs("CopyTypeAttr")).toHaveLength(1);
    expect(compiled.getAttrs("RemoveTypeAttr")).toHaveLength(1);
    expect(compiled.getAttrs("WeatherBallTypeAttr")).toHaveLength(1);
    expect(compiled.getAttrs("TerrainPulseTypeAttr")).toHaveLength(1);
    expect(compiled.getAttrs("TypelessAttr")).toHaveLength(1);
    expect(compiled.getAttrs("BypassRedirectAttr")).toHaveLength(1);
    expect(compiled.getAttrs("RandomMoveAttr")).toHaveLength(1);
    expect(compiled.getAttrs("CopyMoveAttr")).toHaveLength(1);

    // Verify adaptive category picks Physical when Atk > SpA and Special otherwise
    const physMon = makeFakePokemon({
      getEffectiveStat: (st: Stat) => (st === Stat.ATK ? 180 : 90),
    });
    const specMon = makeFakePokemon({
      getEffectiveStat: (st: Stat) => (st === Stat.ATK ? 80 : 195),
    });
    const target = makeFakePokemon({ id: 202, isPlayer: () => false });
    const catAttr = compiled.getAttrs("VariableMoveCategoryAttr")[0];
    const catPhys = new NumberHolder(MoveCategory.SPECIAL);
    catAttr.apply(physMon, target, compiled, [catPhys]);
    expect(catPhys.value).toBe(MoveCategory.PHYSICAL);
    const catSpec = new NumberHolder(MoveCategory.PHYSICAL);
    catAttr.apply(specMon, target, compiled, [catSpec]);
    expect(catSpec.value).toBe(MoveCategory.SPECIAL);
  });

  it("validates, registers, and applies MoveAnimRecolorSpec via Phaser ColorMatrix + tint fallback", () => {
    const badRecolor = validateCustomMoveBlueprint({
      version: 1,
      id: 7102,
      slug: "bad_recolor",
      name: "Bad Recolor",
      description: "Invalid recolor bounds.",
      mode: "custom",
      moveClass: "AttackMove",
      type: "FIRE",
      category: "SPECIAL",
      power: 80,
      accuracy: 100,
      pp: 10,
      priority: 0,
      chance: -1,
      target: "NEAR_OTHER",
      flags: [],
      animSourceMoveId: MoveId.FLAMETHROWER,
      animRecolor: { hue: 999, tint: "not-a-hex", speed: 9 },
    });
    expect(badRecolor.ok).toBe(false);
    expect(badRecolor.errors.some(e => e.includes("animRecolor.hue"))).toBe(true);
    expect(badRecolor.errors.some(e => e.includes("animRecolor.tint"))).toBe(true);
    expect(badRecolor.errors.some(e => e.includes("animRecolor.speed"))).toBe(true);

    const reg = initCustomMoves({
      void_flare: {
        version: 1,
        id: 7103,
        slug: "void_flare",
        name: "Void Flare",
        description: "Recolored Flamethrower animation test.",
        mode: "custom",
        moveClass: "ChargingAttackMove",
        type: "GHOST",
        category: "SPECIAL",
        power: 120,
        accuracy: 100,
        pp: 5,
        priority: 0,
        chance: -1,
        target: "NEAR_OTHER",
        flags: [],
        animSourceMoveId: MoveId.FLAMETHROWER,
        animRecolor: {
          hue: -85,
          saturate: 1.5,
          brightness: 0.9,
          tint: "#8b5cf6",
          tintStrength: 0.65,
          invert: true,
          scale: 1.25,
          speed: 1.1,
        },
        chargeAnimSourceMoveId: MoveId.SOLAR_BEAM,
        chargeAnimRecolor: { tint: "#06b6d4", tintStrength: 0.7 },
        chargeText: "{USER} condensed void plasma!",
      },
    });
    expect(reg.errors).toEqual([]);
    expect(getMoveAnimUrl(7103 as MoveId)).toBe("./battle-anims/flamethrower.json");
    expect(getCustomMoveAnimRecolor(7103 as MoveId)?.hue).toBe(-85);
    expect(getCustomMoveAnimRecolor(7103 as MoveId)?.invert).toBe(true);
    expect(getCustomMoveChargeAnimRecolor(7103 as MoveId)?.tint).toBe("#06b6d4");

    // Verify Phaser helper invokes WebGL ColorMatrix + tint cleanly
    const ops: string[] = [];
    let appliedTint = -1;
    const fakeSprite = {
      postFX: {
        addColorMatrix: () => ({
          hue: (deg: number, mul?: boolean) => ops.push(`hue:${deg}:${Boolean(mul)}`),
          saturate: (val: number, mul?: boolean) => ops.push(`sat:${val.toFixed(2)}:${Boolean(mul)}`),
          brightness: (val: number, mul?: boolean) => ops.push(`br:${val.toFixed(2)}:${Boolean(mul)}`),
          negative: (mul?: boolean) => ops.push(`neg:${Boolean(mul)}`),
        }),
      },
      setTint: (c: number) => {
        appliedTint = c;
      },
    };
    applyAnimRecolorToGameObject(
      fakeSprite as unknown as Phaser.GameObjects.GameObject,
      getCustomMoveAnimRecolor(7103 as MoveId),
    );
    expect(ops).toEqual(["hue:-85:false", "sat:0.50:true", "br:0.90:true", "neg:true"]);
    expect(appliedTint).toBeGreaterThan(0);
    expect(appliedTint).toBeLessThan(0xffffff);
  });

  it("dispatches V2 CompositionRuleV2 aura attrs via attr.is() in dispatchCustomMoveAuraAttrs", () => {
    const mon = makeFakePokemon({ id: 777 });
    clearAllBattleMoveAuras([mon]);
    applyMoveAuraToPokemon(mon, {
      id: "chrono_boost",
      name: "Chrono Boost",
      target: "user",
      duration: "2-turns",
      trigger: "on-hit",
      rules: [
        {
          key: "boost",
          when: { block: "calc.move-power" },
          do: [{ block: "effect.multiply-power", params: { multiplier: 1.5 } }],
          chance: 100,
        },
      ],
    });
    const power = new NumberHolder(100);
    const dummyMove = allMoves[MoveId.PSYCHIC];
    dispatchCustomMoveAuraAttrs("VariableMovePowerAbAttr", {
      pokemon: mon,
      move: dummyMove,
      power,
      simulated: true,
    });
    expect(power.value).toBe(150);
    clearAllBattleMoveAuras([mon]);
  });
});
