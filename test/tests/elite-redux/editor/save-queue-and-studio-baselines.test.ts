import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

const rootDir = process.cwd();
const moveStudioSource = readFileSync(resolve(rootDir, "editor/move-studio.js"), "utf8");
const abilityStudioSource = readFileSync(resolve(rootDir, "editor/ability-studio.js"), "utf8");
const appSource = readFileSync(resolve(rootDir, "editor/app.js"), "utf8");

const windows: JSDOM["window"][] = [];

function makeWindow() {
  const dom = new JSDOM("<!doctype html><html><body><div id=root></div></body></html>", {
    url: "https://er-editor.pages.dev/",
    runScripts: "outside-only",
  });
  windows.push(dom.window);
  return dom.window;
}

afterEach(() => {
  windows.splice(0).forEach(w => w.close());
});

describe("move-studio applyDelta and baseline tracking", () => {
  function setupMoveStudio(initialMoves: Record<string, unknown>) {
    const win = makeWindow();
    win.eval(moveStudioSource);
    win.erMoveStudio.init({
      liveCustomMoves: initialMoves,
      moveVocab: {
        blocks: [],
        flags: [],
        targets: [],
        types: ["NORMAL", "POISON", "FIRE", "ELECTRIC"],
        categories: ["PHYSICAL", "SPECIAL", "STATUS"],
      },
      vanillaMoves: [],
      abilities: [],
      items: [],
      species: [{ id: 88, name: "Grimer", const: "SPECIES_GRIMER" }],
      onChange: () => {},
    });
    return win.erMoveStudio;
  }

  it("updates an existing move in place even when legacy baseline is null, without duplicating it", () => {
    const ms = setupMoveStudio({
      custom_move_7022: {
        version: 1,
        id: 7022,
        slug: "custom_move_7022",
        mode: "custom",
        name: "Acid Barrier",
        type: "POISON",
        category: "STATUS",
        moveClass: "StatusMove",
        power: -1,
        accuracy: -1,
        pp: 10,
        priority: 4,
        target: "USER",
        chance: 100,
        description: "Protects the user.",
        flags: [],
        nativeBlocks: [],
        borrowedAttrs: [],
        abilityHooks: [],
        itemEffects: [],
        auras: [],
      },
    });

    const res = ms.applyDelta(
      {
        custom_move_7022: {
          ...ms.getCatalog().custom_move_7022,
          learnsetAssignments: { levelUp: [], tmCompatible: [88], eggMoves: [] },
        },
      },
      { custom_move_7022: null },
    );

    expect(res.remappedIds).toEqual({});
    expect(Object.keys(ms.getCatalog())).toEqual(["custom_move_7022"]);
    expect(ms.getCatalog().custom_move_7022.learnsetAssignments.tmCompatible).toEqual([88]);
    expect(ms.dirtyCount()).toBe(1);
    ms.markSaved();
    expect(ms.dirtyCount()).toBe(0);
    expect(ms.getBaselineMap().custom_move_7022.learnsetAssignments.tmCompatible).toEqual([88]);
  });

  it("remaps genuinely colliding new moves with different names onto distinct ids", () => {
    const ms = setupMoveStudio({});
    const baseMove = (name: string) => ({
      version: 1,
      id: 7027,
      slug: "custom_move_7027",
      mode: "custom",
      name,
      type: "FIRE",
      category: "PHYSICAL",
      moveClass: "AttackMove",
      power: 80,
      accuracy: 100,
      pp: 10,
      priority: 0,
      target: "NEAR_OTHER",
      chance: -1,
      description: "Test move.",
      flags: [],
      nativeBlocks: [],
      borrowedAttrs: [],
      abilityHooks: [],
      itemEffects: [],
      auras: [],
    });

    ms.applyDelta({ custom_move_7027: baseMove("Chain Bomb") }, { custom_move_7027: null });
    const second = ms.applyDelta({ custom_move_7027: baseMove("Scramble Thunder") }, { custom_move_7027: null });

    const slugs = Object.keys(ms.getCatalog()).sort();
    expect(slugs).toHaveLength(2);
    const remappedId = second.remappedIds[7027];
    expect(Number.isInteger(remappedId)).toBe(true);
    expect(remappedId).not.toBe(7027);
    expect(ms.getCatalog().custom_move_7027.name).toBe("Chain Bomb");
    expect(ms.getCatalog()[`custom_move_${remappedId}`].name).toBe("Scramble Thunder");
  });

  it("deletes a move on null delta and clears dirtyCount on markSaved", () => {
    const ms = setupMoveStudio({
      custom_move_7017: {
        version: 1,
        id: 7017,
        slug: "custom_move_7017",
        mode: "custom",
        name: "Esc Key",
        type: "NORMAL",
        category: "STATUS",
        moveClass: "StatusMove",
        power: -1,
        accuracy: -1,
        pp: 10,
        priority: 0,
        target: "USER",
        chance: 1,
        description: "Escape.",
        flags: [],
        nativeBlocks: [],
        borrowedAttrs: [],
        abilityHooks: [],
        itemEffects: [],
        auras: [],
      },
    });
    expect(ms.getBaselineMap().custom_move_7017.name).toBe("Esc Key");
    ms.applyDelta({ custom_move_7017: null }, { custom_move_7017: ms.getBaselineMap().custom_move_7017 });
    expect(ms.getCatalog().custom_move_7017).toBeUndefined();
    expect(ms.dirtyCount()).toBe(1);
    expect(ms.buildDelta().delta).toEqual({ custom_move_7017: null });
    ms.markSaved();
    expect(ms.dirtyCount()).toBe(0);
    expect(ms.buildDelta().delta).toEqual({});
  });
});

describe("ability-studio markSaved normalization and tombstones", () => {
  function setupAbilityStudio(blueprints: Record<string, unknown>) {
    const win = makeWindow();
    win.eval(abilityStudioSource);
    win.erAbilityStudio.init({
      catalog: { idRange: [20000, 29999], triggers: [], conditions: [], actions: [] },
      abilities: [],
      moves: [],
      mechanics: [],
      components: [],
      blueprints,
      onChange: () => {},
      onCatalogChange: () => {},
      render: () => {},
    });
    return win.erAbilityStudio;
  }

  it("clears dirtyCount to 0 after markSaved even when an ability carries empty composition: [] or was deleted", () => {
    const studio = setupAbilityStudio({
      "dream-stalker": {
        version: 1,
        id: 20058,
        name: "Dream Stalker",
        description: "Unnerve + 50 BP Dream Eater.",
        generation: 9,
        includes: [],
        mechanics: [],
        componentRules: [],
        rules: [],
        modifiers: [],
        flags: {},
      },
    });

    // Simulate Flow/Composition studio attaching empty composition: [] to an ability
    studio.getCurrentMap()["dream-stalker"].composition = [];
    expect(studio.dirtyCount()).toBe(0);
    studio.getCurrentMap()["dream-stalker"].description = "Updated description.";
    expect(studio.dirtyCount()).toBe(1);
    studio.markSaved();
    expect(studio.dirtyCount()).toBe(0);
    expect(studio.buildDelta().delta).toEqual({});
    expect(studio.getBaselineMap()["dream-stalker"].composition).toBeUndefined();

    // Deleting an ability and calling markSaved must drop the null tombstone completely
    studio.applyDelta({ "dream-stalker": null });
    expect(studio.dirtyCount()).toBe(1);
    expect(studio.buildDelta().delta).toEqual({ "dream-stalker": null });
    studio.markSaved();
    expect(studio.dirtyCount()).toBe(0);
    expect(studio.buildDelta().delta).toEqual({});
    expect(studio.getCurrentMap()["dream-stalker"]).toBeUndefined();
    expect(studio.getBaselineMap()["dream-stalker"]).toBeUndefined();
  });
});

describe("editor/app.js dirty-count and community baseline helpers", () => {
  function extractHelpers() {
    const start1 = appSource.indexOf("const jsonEq =");
    const end1 = appSource.indexOf("function dirtyCounts()");
    const start2 = appSource.indexOf("const WHOLE_ENTITY_BASELINE_FILES =");
    const end2 = appSource.indexOf("function communityLeafCount(");
    expect(start1).toBeGreaterThan(0);
    expect(end1).toBeGreaterThan(start1);
    expect(start2).toBeGreaterThan(0);
    expect(end2).toBeGreaterThan(start2);

    const fn = new Function(
      "sp",
      "item",
      "egg",
      "bal",
      "learn",
      "tms",
      "abil",
      "CTR_LIVE",
      "ctrConfig",
      "tr",
      "trSets",
      "normalizeCtrWindowSize",
      "normalizeCtrWindowChance",
      "window",
      `${appSource.slice(start1, end1)}
${appSource.slice(start2, end2)}
return { speciesAbilityDeltaEntry, isSpeciesTuningDirty, isItemTuningDirty, communityBaselineFor };`,
    );
    return fn;
  }

  it("treats semantically identical species-abilities and non-starter eggTier noise as clean", () => {
    const sp = {
      current: { SPECIES_DARKRAI_MEGA: { eggTier: 3, baseStats: [70, 90, 90, 135, 90, 125] } },
      baseline: { SPECIES_DARKRAI_MEGA: { baseStats: [70, 90, 90, 135, 90, 125] } },
    };
    const item = {
      current: { POTION: { tier: "COMMON", weight: 10, maxStack: undefined } },
      baseline: { POTION: { tier: "COMMON", weight: 10 } },
    };
    const helpers = extractHelpers()(
      sp,
      item,
      { baseline: {} },
      { baseline: {} },
      { baseline: {} },
      { baseline: {} },
      { baseline: {} },
      {},
      { current: { windowSize: 10, windowChancePct: 20 }, baseline: { windowSize: 10, windowChancePct: 20 } },
      { baseline: {} },
      { baseline: {} },
      (v: number) => v,
      (v: number) => v,
      {},
    );

    // Different key order / undefined vs 0 must NOT create a phantom dirty count
    expect(
      helpers.speciesAbilityDeltaEntry(
        { ability1: 20055, ability2: 0, hidden: 0, innates: [5043, 5466, 20058] },
        { innates: [5043, 5466, 20058], ability1: 20055 },
      ),
    ).toBeNull();
    expect(
      helpers.speciesAbilityDeltaEntry(
        { ability1: 20055, innates: [5043, 5466, 20058] },
        { ability1: 20055, innates: [5043, 5466, 5466] },
      )?.entry,
    ).toEqual({ innates: [5043, 5466, 20058] });

    expect(helpers.isSpeciesTuningDirty({ const: "SPECIES_DARKRAI_MEGA", eggTier: null }, false)).toBe(false);
    expect(helpers.isItemTuningDirty({ key: "POTION" })).toBe(false);
  });

  it("projects full studio entity baselines (not null) for edits and deletions in communityBaselineFor", () => {
    const moveBaseline = {
      custom_move_7022: { id: 7022, name: "Acid Barrier", power: -1 },
      custom_move_7017: { id: 7017, name: "Esc Key", chance: 1 },
    };
    const abilityBaseline = {
      "dream-stalker": { id: 20058, name: "Dream Stalker" },
    };
    const helpers = extractHelpers()(
      { current: {}, baseline: {} },
      { current: {}, baseline: {} },
      { baseline: {} },
      { baseline: {} },
      { baseline: {} },
      { baseline: {} },
      { baseline: {} },
      {},
      { current: { windowSize: 10, windowChancePct: 20 }, baseline: { windowSize: 10, windowChancePct: 20 } },
      { baseline: {} },
      { baseline: {} },
      (v: number) => v,
      (v: number) => v,
      {
        erMoveStudio: { getBaselineMap: () => moveBaseline },
        erAbilityStudio: { getBaselineMap: () => abilityBaseline },
      },
    );

    const projected = helpers.communityBaselineFor({
      "custom-moves": {
        custom_move_7022: { id: 7022, name: "Acid Barrier", power: -1, learnsetAssignments: { tmCompatible: [88] } },
        custom_move_7017: null,
        custom_move_7039: { id: 7039, name: "Brand New Move" },
      },
      "custom-abilities": {
        "dream-stalker": { id: 20058, name: "Dream Stalker", description: "Edited" },
      },
    });

    expect(projected["custom-moves"].custom_move_7022).toEqual(moveBaseline.custom_move_7022);
    expect(projected["custom-moves"].custom_move_7017).toEqual(moveBaseline.custom_move_7017);
    expect(projected["custom-moves"].custom_move_7039).toBeNull();
    expect(projected["custom-abilities"]["dream-stalker"]).toEqual(abilityBaseline["dream-stalker"]);
  });
});
