import { speciesEggMoves } from "#balance/moves/egg-moves";
import { applyPaletteTintToGameObject } from "#data/battle-anims";
import { allMoves } from "#data/data-lists";
import { getVocabularyJson } from "#data/elite-redux/ability-studio/vocabulary/vocabulary-json";
import { resolveErEditorSpeciesId } from "#data/elite-redux/er-editor-species-resolver";
import { ER_EGG_MOVES } from "#data/elite-redux/er-egg-moves";
import { ER_SPECIES } from "#data/elite-redux/er-species";
import { initEliteReduxEggMoves } from "#data/elite-redux/init-elite-redux-egg-moves";
import { compileCustomMoveBlueprint } from "#data/elite-redux/move-studio/compile-custom-move";
import { initCustomMoves } from "#data/elite-redux/move-studio/init-custom-moves";
import type { CustomMoveBlueprintV1 } from "#data/elite-redux/move-studio/move-blueprint";
import { MoveStudioFollowupMoveAttr } from "#data/elite-redux/move-studio/move-bridges";
import { deconstructAllMoves } from "#data/elite-redux/move-studio/move-deconstructor";
import { getCustomMoveAnimLayers, setCustomMoveAnimLayers } from "#data/elite-redux/move-studio/move-runtime-hooks";
import { validateCustomMoveBlueprint, validateCustomMovesDelta } from "#data/elite-redux/move-studio/validate-move";
import { MoveId } from "#enums/move-id";
import { describe, expect, it, vi } from "vitest";
import customMoves from "../../../../src/data/elite-redux/er-custom-moves.json";

const shipped = customMoves as unknown as Record<string, CustomMoveBlueprintV1>;
const base = shipped.custom_move_7000;
const errorsOf = (bp: unknown) => validateCustomMoveBlueprint(bp, base.slug, getVocabularyJson()).errors;

describe("Move Studio publish checks", () => {
  it("accepts every shipped move", () => {
    const failures = Object.entries(shipped).flatMap(([slug, bp]) =>
      validateCustomMoveBlueprint(bp, slug, getVocabularyJson()).errors.map(e => `${slug}: ${e}`),
    );
    expect(failures).toEqual([]);
  });

  it("accepts the block settings the deconstructor reads off live moves", () => {
    const failures = deconstructAllMoves().moves.flatMap(m =>
      validateCustomMoveBlueprint({ ...base, nativeBlocks: m.blocks }, base.slug).errors.map(e => `${m.id}: ${e}`),
    );
    expect(failures).toEqual([]);
  });

  it.each([
    ["a bad condition", { abilityHooks: [{ moment: "move.on-hit", if: [{ block: "hp.nope" }] }] }, "hp.nope"],
    ["a text damage value", { nativeBlocks: [{ block: "move.fixed-damage", params: { damage: "40" } }] }, "damage"],
    ["a text powerAdd", { abilityHooks: [{ moment: "move.calc-power", powerAdd: "5" }] }, "powerAdd"],
    ["an unknown guard", { abilityHooks: [{ moment: "move.on-hit", guards: ["nope"] }] }, "guard"],
    ["a missing follow-up", { nativeBlocks: [{ block: "move.echo-followup", params: { moveId: "NOPE" } }] }, "NOPE"],
  ])("rejects %s", (_name, patch, text) => {
    expect(errorsOf({ ...base, ...patch }).join("; ")).toContain(text);
  });

  it.each([
    ["a typed id", "89", MoveId.EARTHQUAKE],
    ["a number", 89, MoveId.EARTHQUAKE],
    ["a move name", "Earthquake", MoveId.EARTHQUAKE],
    ["a custom move slug", "custom_move_7002", 7002],
    ["a typed custom move id", "7002", 7002],
    ["a custom move name", shipped.custom_move_7002?.name, 7002],
    ["the id of a custom move that no longer exists", 7999, MoveId.SWIFT],
  ])("publishes and uses a follow-up given as %s", (_name, moveId, expected) => {
    const bp = { ...base, nativeBlocks: [{ block: "move.echo-followup", params: { moveId } }] };
    expect(errorsOf(bp)).toEqual([]);
    initCustomMoves();
    const attr = compileCustomMoveBlueprint(bp).attrs.find(a => a instanceof MoveStudioFollowupMoveAttr);
    // biome-ignore lint/suspicious/noExplicitAny: reading the private lookup
    expect((attr as any).followupMoveId()).toBe(expected);
  });

  // None of these is a move in battle, so publishing must refuse them instead of using Swift.
  it.each(["earth quake", "exorailgun", "0", 0, "NONE"])("refuses %j as a follow-up", moveId => {
    const bp = { ...base, nativeBlocks: [{ block: "move.echo-followup", params: { moveId } }] };
    expect(errorsOf(bp).join("; ")).toContain("there is no move");
  });

  it("accepts a follow-up naming a custom move published with it, by name or slug", () => {
    const other = { ...base, id: 7900, slug: "zz_new", name: "Brand New Blast" };
    for (const moveId of ["Brand New Blast", "zz_new"]) {
      const bp = { ...base, nativeBlocks: [{ block: "move.echo-followup", params: { moveId } }] };
      expect(validateCustomMovesDelta({ [base.slug]: bp, zz_new: other }, getVocabularyJson())).toEqual({ ok: true });
    }
  });

  it("warns about a borrowed attr that is not there", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    compileCustomMoveBlueprint({ ...base, borrowedAttrs: [{ sourceMoveId: MoveId.TACKLE, attrIndex: 40 }] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("no attr 40"));
    warn.mockRestore();
  });

  it("leaves unregistered moves out of the egg move table", () => {
    const [speciesConst, row] = Object.entries(ER_EGG_MOVES).find(([, moves]) => moves.length > 1)!;
    const moves = allMoves as unknown as (object | undefined)[];
    const gone = row[0];
    const saved = moves[gone];
    moves[gone] = undefined;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    initEliteReduxEggMoves();

    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`${speciesConst}: dropped unknown move ${gone}`));
    const id = resolveErEditorSpeciesId(speciesConst, new Map(ER_SPECIES.map(d => [d.speciesConst, d.id])))!;
    expect((speciesEggMoves as Record<number, number[]>)[id]).toEqual(row.slice(1));
    warn.mockRestore();
    moves[gone] = saved;
    initEliteReduxEggMoves();
  });

  it("validates multi-layer animations and multi-color gradient/cycle palettes", () => {
    const validLayered = {
      ...base,
      animSourceMoveId: MoveId.FLAMETHROWER,
      animRecolor: {
        colors: ["#ff4500", "#00e5ff"],
        colorMode: "gradient" as const,
        tint: "#ff4500",
        tintStrength: 0.78,
        additive: true,
      },
      animLayers: [
        {
          label: "Fire Beam",
          animSourceMoveId: MoveId.FLAMETHROWER,
          recolor: { colors: ["#ff4500", "#00e5ff"], colorMode: "gradient" as const, tintStrength: 0.78 },
        },
        {
          label: "Meteor Finisher",
          animSourceMoveId: MoveId.DRACO_METEOR,
          delayMs: 350,
          offsetX: 12,
          offsetY: -8,
          recolor: {
            colors: ["#ff3b6b", "#ffd700", "#a855f7"],
            colorMode: "cycle" as const,
            tintStrength: 0.8,
          },
        },
      ],
    };
    expect(errorsOf(validLayered)).toEqual([]);

    // Rejects invalid colors count, bad hex, bad colorMode, >6 layers, out-of-range delay/offset
    expect(
      errorsOf({
        ...base,
        animRecolor: { colors: ["#ff0000"], colorMode: "gradient" },
      }).join("; "),
    ).toContain("colors must be 2-6");
    expect(
      errorsOf({
        ...base,
        animRecolor: { colors: ["#ff0000", "not-a-hex"], colorMode: "rainbow" as never },
      }).join("; "),
    ).toContain("colorMode");
    expect(
      errorsOf({
        ...base,
        animLayers: Array.from({ length: 7 }, () => ({ animSourceMoveId: MoveId.TACKLE })),
      }).join("; "),
    ).toContain("1-6 animation layers");
    expect(
      errorsOf({
        ...base,
        animLayers: [{ animSourceMoveId: MoveId.TACKLE, delayMs: 4500, offsetX: 250 }],
      }).join("; "),
    ).toContain("delayMs must be 0..3000");
  });

  it("applies 4-corner WebGL gradient and per-frame RGB cycle tinting via applyPaletteTintToGameObject", () => {
    const calls: number[][] = [];
    const mockObj = {
      setTint: (...args: number[]) => calls.push(args),
    } as unknown as Phaser.GameObjects.GameObject;

    applyPaletteTintToGameObject(mockObj, {
      colors: ["#ff0000", "#0000ff"],
      colorMode: "gradient",
      tintStrength: 1,
    });
    expect(calls[0]).toEqual([0xff0000, 0x0000ff, 0xff0000, 0x0000ff]);

    calls.length = 0;
    const cycleSpec = {
      colors: ["#ff0000", "#0000ff"],
      colorMode: "cycle" as const,
      tintStrength: 1,
    };
    applyPaletteTintToGameObject(mockObj, cycleSpec, 0);
    applyPaletteTintToGameObject(mockObj, cycleSpec, 0.5);
    applyPaletteTintToGameObject(mockObj, cycleSpec, 1);
    expect(calls[0]).toEqual([0xff0000]);
    expect(calls[1]).toEqual([0x800080]);
    expect(calls[2]).toEqual([0x0000ff]);

    // Runtime layer hooks store and clear cleanly
    setCustomMoveAnimLayers(7899, [
      { animSourceMoveId: MoveId.HYPER_BEAM },
      { animSourceMoveId: MoveId.EXPLOSION, delayMs: 250 },
    ]);
    expect(getCustomMoveAnimLayers(7899)?.length).toBe(2);
    setCustomMoveAnimLayers(7899, undefined);
    expect(getCustomMoveAnimLayers(7899)).toBeUndefined();
  });
});
