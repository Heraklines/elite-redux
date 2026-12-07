/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Abilities built on the Ability Studio's turn board work in battle. Each is built through the board in a jsdom window
// (palette tile, glowing moment, inspector), saved through the editor's own save path (buildDelta), then validated,
// compiled and registered the way the game registers an authored ability, and run in a real battle:
//  - "Quick Start": "Raise or lower stats when I enter", started from Embody Aspect's settings (Speed ▲1 on me):
//    the holder's Speed is +1 after it enters;
//  - "Swift Entry": the same block as placed (Defense ▲1 on me), its stat swapped to Speed with the stat chips: saved
//    rebuilt from blocks, the holder's Speed is +1 and its Defense untouched after it enters;
//  - "Copied Flame Body": Flame Body's burn-on-contact rule copied through "From an ability": a contact hit, with the
//    chance roll forced, burns the attacker.
import { allAbilities } from "#data/data-lists";
import { validateAbilityStudioBlueprints } from "#data/elite-redux/ability-studio/ability-blueprint";
import { compileAbilityStudioBlueprint } from "#data/elite-redux/ability-studio/compile-ability-blueprint";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { GameManager } from "#test/framework/game-manager";
import {
  type EditorPage,
  FLOW_SCRIPTS,
  type FlowStudio,
  type Json,
  openEditor,
} from "#test/tests/elite-redux/editor/ability-studio-page";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("Abilities built on the Ability Studio board, in battle", () => {
  let editor: EditorPage;
  let S: FlowStudio;
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    editor = openEditor(FLOW_SCRIPTS);
    S = editor.studio.flowStudio() as FlowStudio;
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  }, 120_000);

  const $ = (selector: string) => editor.root.querySelector(selector);
  const click = (element: Element | null | undefined) => {
    if (!element) {
      throw new Error("nothing to click");
    }
    element.dispatchEvent(new editor.window.MouseEvent("click", { bubbles: true }));
  };
  const input = (element: Element | null, value: string) => {
    (element as HTMLInputElement).value = value;
    element?.dispatchEvent(new editor.window.Event("input", { bubbles: true }));
  };

  /** A new ability named `name` on the board, built by `build`, saved: its blueprint from the editor's delta. */
  function buildAndSave(name: string, build: () => void): Json {
    const created = S.newAbility();
    S.openAbility(created.id);
    S.ops.setName(name);
    build();
    click($(".ers [data-act='write-text']"));
    const { delta, errors } = editor.studio.buildDelta();
    expect(errors.filter(error => error.startsWith(name))).toEqual([]);
    const entry = Object.values(delta).find(item => item.name === name);
    expect(entry, `${name} is in the pending changes`).toBeDefined();
    return entry as Json;
  }

  const registered: number[] = [];
  /** Validates, compiles and registers a saved blueprint as the game does with an authored ability. */
  function register(entry: Json): AbilityId {
    const validated = validateAbilityStudioBlueprints({ probe: entry } as never);
    expect(validated.errors).toEqual([]);
    const id = entry.id as number;
    (allAbilities as Record<number, unknown>)[id] = compileAbilityStudioBlueprint(
      validated.blueprints.probe,
      known => allAbilities[known],
    );
    registered.push(id);
    return id as AbilityId;
  }
  afterEach(() => {
    vi.restoreAllMocks();
    for (const id of registered.splice(0)) {
      Reflect.deleteProperty(allAbilities, id);
    }
  });

  it("Quick Start (Speed ▲1 on me when I enter) raises the holder's Speed by one stage", async () => {
    const statBlock = S.get(AbilityId.INTREPID_SWORD).rules[0].b;
    const entry = buildAndSave("Quick Start", () => {
      click($(`.ers .dock .ef[data-ef="b:${statBlock}"]`));
      click($(".ers .bc[data-station='enter']"));
      const start = [...editor.root.querySelectorAll(".ers .ins .from .chip")].find(chip =>
        /Speed ▲1 on me/.test(chip.textContent ?? ""),
      );
      click(start);
    });
    const id = register(entry);

    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(id)
      .moveset(MoveId.SPLASH)
      .enemySpecies(SpeciesId.SHUCKLE)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);

    const player = game.field.getPlayerPokemon();
    expect(player.getAbility().name).toBe("Quick Start");
    expect(player.getStatStage(Stat.SPD)).toBe(1);
    expect(game.field.getEnemyPokemon().getStatStage(Stat.SPD)).toBe(0);
  });

  it("Swift Entry (the stat swapped from Defense to Speed with the chips) raises Speed, not Defense", async () => {
    const statBlock = S.get(AbilityId.INTREPID_SWORD).rules[0].b;
    const entry = buildAndSave("Swift Entry", () => {
      click($(`.ers .dock .ef[data-ef="b:${statBlock}"]`));
      click($(".ers .bc[data-station='enter']"));
      click($(".ers .ins .chips .ch[data-v='SPD']"));
      click($(".ers .ins .chips .ch[data-v='DEF']"));
    });
    const [rule] = entry.composition as { do: { block: string; params: Json }[] }[];
    expect(rule.do[0]).toMatchObject({
      block: "effect.stat-stages",
      params: { stats: "SPD", stages: 1, target: "me" },
    });
    const id = register(entry);

    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(id)
      .moveset(MoveId.SPLASH)
      .enemySpecies(SpeciesId.SHUCKLE)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);

    const player = game.field.getPlayerPokemon();
    expect(player.getAbility().name).toBe("Swift Entry");
    expect(player.getStatStage(Stat.SPD)).toBe(1);
    expect(player.getStatStage(Stat.DEF)).toBe(0);
    expect(game.field.getEnemyPokemon().getStatStage(Stat.SPD)).toBe(0);
  });

  it("a copy of Flame Body's burn-on-contact rule burns an attacker that touches the holder", async () => {
    const entry = buildAndSave("Copied Flame Body", () => {
      click($(".ers .dock [data-act='bd-tab'][data-tab='copy']"));
      input($(".ers .dock input[data-dk]"), "Flame Body");
      click($(`.ers .dock .dk-abs .chip[data-id="${AbilityId.FLAME_BODY}"]`));
      click($(`.ers .dock .ef.rule[data-ef^="r:${AbilityId.FLAME_BODY}:"]`));
      click($(".ers .bc.ok"));
    });
    const id = register(entry);

    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(id)
      .moveset(MoveId.SPLASH)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.TACKLE);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);

    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    expect(player.getAbility().name).toBe("Copied Flame Body");
    // The burn's chance roll always succeeds (0 is below any chance), wherever the rule rolls it.
    vi.spyOn(player, "randBattleSeedInt").mockReturnValue(0);
    vi.spyOn(enemy, "randBattleSeedInt").mockReturnValue(0);
    vi.spyOn(game.scene, "randBattleSeedInt").mockReturnValue(0);

    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(enemy.status?.effect).toBe(StatusEffect.BURN);
  });
});
