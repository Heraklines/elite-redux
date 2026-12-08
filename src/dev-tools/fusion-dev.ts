/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Fusion Builder dev tool: test the builder by hand without playing to the items.
//   dev.fusion.grant(8 | 12 | 15)         reward screen with that splicer, then the next wave
//   dev.fusion.event()                    next wave is the Splicer Machine event (no biome/wave/5% gate)
//   dev.fusion.fuse(slotA, slotB, budget) open the builder now on two party mons, apply it when confirmed
//   dev.fusion.menu()                     the same three as menus (also in the in-run menu, dev builds only)
// Reached from `window.dev` (dev server only) and the in-run menu entry, both gated on isDevToolsEnabled().
// =============================================================================

import { setClearMeOverrideAfterFirst } from "#app/dev-tools/registry";
import { globalScene } from "#app/global-scene";
import Overrides from "#app/overrides";
import { modifierTypes } from "#data/data-lists";
import { type ErFusionBuild, FUSION_BUDGETS, type FusionItemKind } from "#data/elite-redux/fusion-builder";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { UiMode } from "#enums/ui-mode";
import { splicerMachinePrice } from "#mystery-encounters/splicer-machine-encounter";
import type { FusionBuilderLaunch } from "#ui/handlers/fusion-builder-ui-handler";
import { Page, SummaryUiMode } from "#ui/handlers/summary-ui-handler";
import { PartyUiMode } from "#ui/party-ui-handler";

export const FUSION_DEV_BUDGETS = [8, 12, 15] as const;
export type FusionDevBudget = (typeof FUSION_DEV_BUDGETS)[number];

// Looked up when called: `modifierTypes` is only filled once the game has initialised.
const ITEM_FUNCS = {
  scrap: () => modifierTypes.SCRAP_SPLICERS,
  dna: () => modifierTypes.DNA_SPLICERS,
  machine: () => modifierTypes.SPLICER_MACHINE,
} as const;

/** Item kind + type factory for a budget; throws for anything but 8, 12 or 15. */
export function fusionItemForBudget(budget: number) {
  const kind = (Object.keys(FUSION_BUDGETS) as FusionItemKind[]).find(k => FUSION_BUDGETS[k] === budget);
  if (!kind) {
    throw new Error(`dev.fusion: budget must be ${FUSION_DEV_BUDGETS.join(", ")} (got ${budget})`);
  }
  return { kind, func: ITEM_FUNCS[kind]() };
}

/** Close the in-run menu, the dev option list and their message box so nothing stays drawn over the next screen. */
async function closeDevOverlays(): Promise<void> {
  await globalScene.ui.revertModes();
  globalScene.ui.clearText();
}

/** Leave the current battle the way fleeing does: end it, optional biome pick, queue `middle`, then the next wave. */
function leaveBattleThen(middle: () => void): void {
  const pm = globalScene.phaseManager;
  const current = pm.getCurrentPhase();
  pm.clearPhaseQueue();
  pm.pushNew("BattleEndPhase", false);
  middle();
  if (globalScene.gameMode.hasRandomBiomes || globalScene.isNewBiome()) {
    pm.pushNew("SelectBiomePhase");
  }
  pm.pushNew("NewBattlePhase");
  // The menu may be open over the command screen: close it, then let the queue run.
  void closeDevOverlays()
    .then(() => globalScene.ui.setMode(UiMode.MESSAGE))
    .then(() => current?.end());
}

/** Reward screen offering only the chosen splicer, then the next wave. */
export function grantFusionItem(budget: number): void {
  const { func } = fusionItemForBudget(budget);
  leaveBattleThen(() =>
    globalScene.phaseManager.pushNew("SelectModifierPhase", 0, undefined, {
      guaranteedModifierTypeFuncs: [func],
      fillRemaining: false,
    }),
  );
}

/**
 * The next wave is the Splicer Machine event, whatever the biome, wave or 5% roll. The wave-validity check is
 * skipped for that one roll, and money is topped up so "Use the machine" can be picked. (Its own reward is 15
 * points; "Ask for scraps" gives the 8-point Scrap Splicer.)
 */
export function triggerSplicerMachineEvent(): void {
  const O = Overrides as unknown as Record<string, unknown>;
  O.MYSTERY_ENCOUNTER_OVERRIDE = MysteryEncounterType.ER_SPLICER_MACHINE;
  O.MYSTERY_ENCOUNTER_RATE_OVERRIDE = 256;
  O.DISABLE_STANDARD_TRAINERS_OVERRIDE = true;
  setClearMeOverrideAfterFirst();
  globalScene.money = Math.max(globalScene.money, splicerMachinePrice());
  const scene = globalScene as unknown as { isMysteryEncounterValidForWave: (...a: unknown[]) => boolean };
  const original = scene.isMysteryEncounterValidForWave;
  scene.isMysteryEncounterValidForWave = () => {
    scene.isMysteryEncounterValidForWave = original;
    return true;
  };
  leaveBattleThen(() => {});
}

/** Back to the command screen the menu was opened from. */
function restoreCommandScreen(): void {
  void closeDevOverlays().then(() => {
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase?.phaseName === "CommandPhase") {
      void globalScene.ui.setMode(UiMode.COMMAND, (phase as unknown as { fieldIndex: number }).fieldIndex);
    } else {
      void globalScene.ui.setMode(UiMode.MESSAGE);
    }
  });
}

/** Open the builder now on two party mons with the budget's item rules; confirming applies the fusion the normal way. */
export function openFusionBuilder(slotA: number, slotB: number, budget: number): void {
  const { kind, func } = fusionItemForBudget(budget);
  const party = globalScene.getPlayerParty();
  const [base, partner] = [party[slotA], party[slotB]];
  if (!base || !partner || base === partner) {
    throw new Error(`dev.fusion.fuse: need two different party slots (got ${slotA}, ${slotB})`);
  }
  const type = func();
  const fuse = (b: typeof base, p: typeof partner, build: ErFusionBuild): void => {
    void globalScene.ui.setMode(UiMode.MESSAGE).then(() => {
      globalScene.addModifier(type.newModifier(b, p, build), false, true);
      // Open the summary now: a queued FusionSummaryPhase only ran once a move was picked (2026-12-07 playtest).
      void globalScene.ui.setMode(UiMode.SUMMARY, b, SummaryUiMode.DEFAULT, Page.PROFILE, () => restoreCommandScreen());
    });
  };
  void closeDevOverlays().then(() =>
    globalScene.ui.setMode(UiMode.FUSION_BUILDER, {
      base,
      partner,
      item: kind,
      itemName: type.name,
      budget,
      onConfirm: (build: ErFusionBuild, swapped: boolean) =>
        swapped ? fuse(partner, base, build) : fuse(base, partner, build),
      onCancel: restoreCommandScreen,
    } satisfies FusionBuilderLaunch),
  );
}

/** Party pick (two mons, as in the splice screen), then the builder. */
function pickPartyThenFuse(budget: number): void {
  const party = globalScene.getPlayerParty();
  void globalScene.ui.setMode(
    UiMode.PARTY,
    PartyUiMode.SPLICE,
    -1,
    (from: number, to: number) => {
      if (to !== undefined && from < party.length && to < party.length && from !== to) {
        openFusionBuilder(from, to, budget);
      } else {
        restoreCommandScreen();
      }
    },
    modifierTypes.DNA_SPLICERS().selectFilter,
  );
}

type Item = { label: string; handler: () => boolean };

function openBudgetList(title: string, run: (budget: FusionDevBudget) => void): void {
  const options: Item[] = FUSION_DEV_BUDGETS.map(b => ({
    label: `${b} points (${fusionItemForBudget(b).kind})`,
    handler: () => {
      run(b);
      return true;
    },
  }));
  options.push({
    label: "Back",
    handler: () => {
      openFusionDevMenu();
      return true;
    },
  });
  globalScene.ui.showText(title, null, () => globalScene.ui.setOverlayMode(UiMode.OPTION_SELECT, { options }));
}

/** Top-level dev menu: grant / event / builder. */
export function openFusionDevMenu(): void {
  const options: Item[] = [
    {
      label: "Grant splicer",
      handler: () => {
        openBudgetList("Grant which splicer?", grantFusionItem);
        return true;
      },
    },
    {
      label: "Splicer Machine event",
      handler: () => {
        triggerSplicerMachineEvent();
        return true;
      },
    },
    {
      label: "Open builder",
      handler: () => {
        openBudgetList("Builder budget?", pickPartyThenFuse);
        return true;
      },
    },
    {
      label: "Close",
      handler: () => {
        restoreCommandScreen();
        return true;
      },
    },
  ];
  globalScene.ui.showText("Fusion dev tools", null, () =>
    globalScene.ui.setOverlayMode(UiMode.OPTION_SELECT, { options }),
  );
}

/** What `window.dev.fusion` exposes. */
export const fusionDev = {
  grant: grantFusionItem,
  event: triggerSplicerMachineEvent,
  fuse: openFusionBuilder,
  menu: openFusionDevMenu,
};
