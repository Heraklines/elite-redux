/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// In-battle "Pokémon Stats" overlay — Acc / Eva / Crit rows (maintainer request).
//
// The stat-stage arrow grid used to render only the 5 main stats. It now also
// renders Accuracy, Evasion and Crit. Crit has no Stat-enum stage, so it MUST read
// the true source, `Pokemon.getCritStage` (folds Focus Energy / Dragon Cheer, Scope
// Lens, Super Luck, the ER Battle Aura, biome, …) and update LIVE when a boost lands
// — the maintainer's "crit arrows don't update" repro. `computeBattleInfoStatRows`
// is the pure row model the overlay draws; asserting on it verifies the wiring
// without rasterizing (the render golden covers the pixels).
//
// Gated behind ER_SCENARIO=1.
// =============================================================================

import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Button } from "#enums/buttons";
import { Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";
import { GameManager } from "#test/framework/game-manager";
import {
  BattleInfoOverlay,
  computeBattleInfoEffectiveStat,
  computeBattleInfoStatRows,
  movePpText,
} from "#ui/battle-info-overlay";
import * as uiText from "#ui/text";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

describe.skipIf(!RUN)("BattleInfoOverlay stats rows — Acc/Eva/Crit wiring", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  const critRow = (mon: Pokemon) => computeBattleInfoStatRows(mon).find(r => r.label === "Crit")!;

  it("exposes all eight rows in ROM-panel order (5 main stats + Acc / Eva / Crit)", async () => {
    game.override.battleStyle("single").enemySpecies(SpeciesId.SNORLAX).enemyAbility(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const mon = game.field.getPlayerPokemon();
    const labels = computeBattleInfoStatRows(mon).map(r => r.label);
    expect(labels).toEqual(["Atk", "Def", "SpA", "SpD", "Spe", "Acc", "Eva", "Crit"]);
  });

  it("Acc / Eva rows mirror the live accuracy / evasion stat stages", async () => {
    game.override.battleStyle("single").enemySpecies(SpeciesId.SNORLAX).enemyAbility(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const mon = game.field.getPlayerPokemon();
    mon.setStatStage(Stat.ACC, -2);
    mon.setStatStage(Stat.EVA, 3);
    const rows = computeBattleInfoStatRows(mon);
    expect(rows.find(r => r.label === "Acc")!.stage).toBe(mon.getStatStage(Stat.ACC));
    expect(rows.find(r => r.label === "Acc")!.stage).toBe(-2);
    expect(rows.find(r => r.label === "Eva")!.stage).toBe(mon.getStatStage(Stat.EVA));
    expect(rows.find(r => r.label === "Eva")!.stage).toBe(3);
  });

  it("Crit row reads getCritStage and moves LIVE when a crit boost lands (Dragon Cheer)", async () => {
    game.override.battleStyle("single").enemySpecies(SpeciesId.SNORLAX).enemyAbility(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const mon = game.field.getPlayerPokemon();
    const neutral = allMoves[MoveId.TACKLE];

    // Baseline: no crit sources → the Crit row is 0 and equals getCritStage.
    const before = critRow(mon).stage;
    expect(before).toBe(mon.getCritStage(mon, neutral));
    expect(before).toBe(0);

    // Dragon Cheer lands. Garchomp is a Dragon type → +2 crit stages.
    mon.addTag(BattlerTagType.DRAGON_CHEER);
    const after = critRow(mon).stage;

    // The DISPLAYED crit stage equals getCritStage exactly (the row reuses it, does
    // not re-derive) AND it actually MOVED — the live-update the maintainer wanted.
    // Red-proof: the pre-fix overlay had NO Crit row (and getStatStage has no crit
    // stat), so `after` could never rise here.
    expect(after).toBe(mon.getCritStage(mon, neutral));
    expect(after).toBeGreaterThan(before);
    expect(after).toBe(2);
  });

  it("caps the displayed Crit row at +4", async () => {
    game.override.battleStyle("single").enemySpecies(SpeciesId.SNORLAX).enemyAbility(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const mon = game.field.getPlayerPokemon();
    vi.spyOn(mon, "getCritStage").mockReturnValue(6);

    expect(critRow(mon).stage).toBe(4);
  });

  it("Moves page shows each move's description", async () => {
    game.override.battleStyle("single").enemySpecies(SpeciesId.SNORLAX).enemyAbility(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const mon = game.field.getPlayerPokemon();
    // Headless Graphics lacks the rounded-rect calls; the panel backing is irrelevant here.
    const noop: any = new Proxy(() => noop, { get: () => () => noop });
    vi.spyOn(game.scene.add, "graphics").mockReturnValue(noop);
    // The mock text object keeps no content, so record what the overlay asks to draw.
    const drawn: string[] = [];
    const addText = uiText.addTextObject;
    vi.spyOn(uiText, "addTextObject").mockImplementation((x, y, content, ...rest) => {
      drawn.push(content);
      return addText(x, y, content, ...rest);
    });
    const overlay = new BattleInfoOverlay();
    overlay.open();
    overlay.handleInput(Button.RIGHT);
    overlay.handleInput(Button.RIGHT);
    const moves = mon.getMoveset().filter(m => m?.getMove().effect);
    expect(moves.length).toBeGreaterThan(0);
    for (const m of moves) {
      expect(drawn).toContain(m!.getMove().effect);
    }
    overlay.close();
  });

  it("Moves page descriptions are capped so they stay inside their row box", async () => {
    game.override.battleStyle("single").enemySpecies(SpeciesId.SNORLAX).enemyAbility(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const mon = game.field.getPlayerPokemon();
    const noop: any = new Proxy(() => noop, { get: () => () => noop });
    vi.spyOn(game.scene.add, "graphics").mockReturnValue(noop);
    const long = "Deals damage and then does something else that needs a very long explanation. ".repeat(8);
    vi.spyOn(mon.getMoveset()[0]!.getMove(), "effect", "get").mockReturnValue(long);
    let drawn: { y: number; maxLines: number | undefined } | undefined;
    const addText = uiText.addTextObject;
    vi.spyOn(uiText, "addTextObject").mockImplementation((x, y, content, style, extra) => {
      if (content === long) {
        drawn = { y, maxLines: (extra as { maxLines?: number } | undefined)?.maxLines };
      }
      return addText(x, y, content, style, extra);
    });
    const overlay = new BattleInfoOverlay();
    overlay.open();
    overlay.handleInput(Button.RIGHT);
    overlay.handleInput(Button.RIGHT);
    // Up to 4 moves: box top 32, height 24. A rendered description line is about 6 units high
    // (measured from a render), so the cap must keep the text above the box bottom.
    expect(drawn).toBeDefined();
    expect(11 + drawn!.maxLines! * 6).toBeLessThanOrEqual(24);
    overlay.close();
  });

  it("shows the same effective Speed used by turn order, including Tailwind", async () => {
    game.override.battleStyle("single").enemySpecies(SpeciesId.SNORLAX).enemyAbility(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.GARCHOMP);
    const mon = game.field.getPlayerPokemon();
    const before = computeBattleInfoEffectiveStat(mon, Stat.SPD);

    game.scene.arena.addTag(ArenaTagType.TAILWIND, 4, MoveId.TAILWIND, mon.id, ArenaTagSide.PLAYER);
    const after = computeBattleInfoEffectiveStat(mon, Stat.SPD);

    expect(after.base).toBe(before.base);
    expect(after.effective).toBe(mon.getEffectiveStat(Stat.SPD));
    expect(after.effective).toBeGreaterThan(before.effective);
    expect(after.text).toBe(`${after.base}(${after.effective})`);
    expect(after.direction).toBe(1);
  });
});

describe("BattleInfoOverlay Moves page PP text", () => {
  it("shows PP left over max, not PP used", () => {
    expect(movePpText({ ppUsed: 0, getMovePp: () => 35 })).toBe("35/35");
    expect(movePpText({ ppUsed: 1, getMovePp: () => 20 })).toBe("19/20");
  });
});
