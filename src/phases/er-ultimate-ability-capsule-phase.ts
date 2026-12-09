/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Ultimate and Prodigal Ability Capsules: the player picks the ability from a list
// (the scrolling Bargain picker the Greater Ability Randomizer uses) instead of a random roll.
// Ultimate first asks which slot to replace (primary ability or an innate); Prodigal adds an extra
// ability from an earlier evolution.
// The item is already spent when this runs, so backing out re-opens the list.

import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { allAbilities } from "#data/data-lists";
import { bargainAbilityDescription } from "#data/elite-redux/er-bargain-sins";
import {
  applyErProdigalAbility,
  applyErUltimateAbility,
  erProdigalPickPending,
  getErUltimateCapsuleChoices,
  getErUltimateCapsuleSlots,
  getProdigalPreEvoAbilities,
} from "#data/elite-redux/er-phase2-consumables";
import { UiMode } from "#enums/ui-mode";

export class ErUltimateAbilityCapsulePhase extends Phase {
  public readonly phaseName = "ErUltimateAbilityCapsulePhase";
  private readonly partyIndex: number;
  private readonly kind: "ultimate" | "prodigal";

  constructor(partyIndex: number, kind: "ultimate" | "prodigal" = "ultimate") {
    super();
    this.partyIndex = partyIndex;
    this.kind = kind;
  }

  start(): void {
    super.start();
    const mon = globalScene.getPlayerParty()[this.partyIndex];
    const prodigal = this.kind === "prodigal";
    if (prodigal && mon != null) {
      erProdigalPickPending.delete(mon);
    }
    const choices = mon == null ? [] : prodigal ? getProdigalPreEvoAbilities(mon) : getErUltimateCapsuleChoices(mon);
    if (mon == null || choices.length === 0) {
      this.end();
      return;
    }
    const baseMode = globalScene.ui.getMode();
    const slots = prodigal ? [] : getErUltimateCapsuleSlots(mon);
    let slot = slots[0]?.slot ?? 0;
    const pickSlot = () =>
      globalScene.ui.setMode(UiMode.ER_BARGAIN, {
        picker: true,
        title: "ULTIMATE ABILITY CAPSULE",
        greeting: `Which of ${mon.getNameToRender()}'s abilities should be replaced?`,
        options: slots.map(s => ({
          label: `${s.slot === 0 ? "Ability" : `Innate ${s.slot}`}: ${s.ability.name}`,
          description: bargainAbilityDescription(s.ability.id),
        })),
        onPick: (index: number) => {
          slot = slots[index]?.slot ?? 0;
          open();
        },
        onCancel: () => pickSlot(),
      });
    const open = () =>
      globalScene.ui.setMode(UiMode.ER_BARGAIN, {
        picker: true,
        title: prodigal ? "PRODIGAL ABILITY CAPSULE" : "ULTIMATE ABILITY CAPSULE",
        greeting: prodigal
          ? `Pick an ability for ${mon.getNameToRender()} to recall from its earlier forms.`
          : `Pick ${mon.getNameToRender()}'s new ${slot === 0 ? "ability" : `Innate ${slot}`}.`,
        options: choices.map(id => ({
          label: allAbilities[id]?.name ?? `#${id}`,
          description: bargainAbilityDescription(id),
        })),
        onPick: (index: number) => {
          const chosen = choices[index];
          if (chosen == null) {
            open();
            return;
          }
          globalScene.ui.setMode(baseMode).then(() => {
            if (prodigal) {
              applyErProdigalAbility(mon, chosen);
            } else {
              applyErUltimateAbility(mon, chosen, slot);
            }
            this.end();
          });
        },
        // The item is already spent: backing out of the ability list goes back to the slot list.
        onCancel: () => (prodigal || slots.length <= 1 ? open() : pickSlot()),
      });
    if (prodigal || slots.length <= 1) {
      open();
    } else {
      pickSlot();
    }
  }
}
