/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Ultimate and Prodigal Ability Capsules: the player picks the ability from a list
// (the scrolling Bargain picker the Greater Ability Randomizer uses) instead of a random roll.
// Ultimate first asks which slot to replace (primary ability or an innate); Prodigal adds an extra
// ability from an earlier evolution.
// The reward screen opens the list before the capsule is used, so Cancel there returns to the rewards.
// This phase is the fallback for capsules used anywhere else: the item is already spent, so backing out re-opens the list.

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
import type { AbilityId } from "#enums/ability-id";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";

/**
 * Open the capsule's lists for `mon`: the slot list first when Ultimate has more than one slot, then the ability list.
 * Cancel on the ability list goes back to the slot list; Cancel on the first list calls `onCancel`.
 * Returns false (opening nothing) when the capsule has nothing to offer this mon.
 */
export function openErAbilityCapsulePicker(
  mon: PlayerPokemon,
  kind: "ultimate" | "prodigal",
  onPick: (abilityId: AbilityId, slot: number) => void,
  onCancel: () => void,
): boolean {
  const prodigal = kind === "prodigal";
  const choices = prodigal ? getProdigalPreEvoAbilities(mon) : getErUltimateCapsuleChoices(mon);
  const slots = prodigal ? [] : getErUltimateCapsuleSlots(mon);
  if (choices.length === 0 || (!prodigal && slots.length === 0)) {
    return false;
  }
  let slot = slots[0]?.slot ?? 0;
  // Both lists are ER_BARGAIN screens, and setMode to the mode already up is a no-op,
  // so going from one list to the other redraws the open picker instead (A and B did nothing).
  const showPicker = (config: object) =>
    globalScene.ui.getMode() === UiMode.ER_BARGAIN
      ? globalScene.ui.getHandler().show([config])
      : globalScene.ui.setMode(UiMode.ER_BARGAIN, config);
  const hasSlotList = !prodigal && slots.length > 1;
  const pickSlot = () =>
    showPicker({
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
      onCancel,
    });
  const open = () =>
    showPicker({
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
        onPick(chosen, slot);
      },
      onCancel: () => (hasSlotList ? pickSlot() : onCancel()),
    });
  if (hasSlotList) {
    pickSlot();
  } else {
    open();
  }
  return true;
}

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
    if (mon == null) {
      this.end();
      return;
    }
    const baseMode = globalScene.ui.getMode();
    // The item is already spent here, so Cancel on the first list opens it again.
    const reopen = (): void => {
      openErAbilityCapsulePicker(mon, this.kind, pick, reopen);
    };
    const pick = (abilityId: AbilityId, slot: number): void => {
      globalScene.ui.setMode(baseMode).then(() => {
        if (prodigal) {
          applyErProdigalAbility(mon, abilityId);
        } else {
          applyErUltimateAbility(mon, abilityId, slot);
        }
        this.end();
      });
    };
    if (!openErAbilityCapsulePicker(mon, this.kind, pick, reopen)) {
      this.end();
    }
  }
}
