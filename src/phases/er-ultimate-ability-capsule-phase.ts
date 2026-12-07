/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Ultimate Ability Capsule: the player picks the new primary ability from the pool
// (the scrolling Bargain picker the Greater Ability Randomizer uses) instead of a random roll.
// The item is already spent when this runs, so backing out re-opens the list.

import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { allAbilities } from "#data/data-lists";
import { bargainAbilityDescription } from "#data/elite-redux/er-bargain-sins";
import { applyErUltimateAbility, getErUltimateCapsuleChoices } from "#data/elite-redux/er-phase2-consumables";
import { UiMode } from "#enums/ui-mode";

export class ErUltimateAbilityCapsulePhase extends Phase {
  public readonly phaseName = "ErUltimateAbilityCapsulePhase";
  private readonly partyIndex: number;

  constructor(partyIndex: number) {
    super();
    this.partyIndex = partyIndex;
  }

  start(): void {
    super.start();
    const mon = globalScene.getPlayerParty()[this.partyIndex];
    const choices = mon == null ? [] : getErUltimateCapsuleChoices(mon);
    if (mon == null || choices.length === 0) {
      this.end();
      return;
    }
    const baseMode = globalScene.ui.getMode();
    const open = () =>
      globalScene.ui.setMode(UiMode.ER_BARGAIN, {
        picker: true,
        title: "ULTIMATE ABILITY CAPSULE",
        greeting: `Pick ${mon.getNameToRender()}'s new ability.`,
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
            applyErUltimateAbility(mon, chosen);
            this.end();
          });
        },
        onCancel: () => open(),
      });
    open();
  }
}
