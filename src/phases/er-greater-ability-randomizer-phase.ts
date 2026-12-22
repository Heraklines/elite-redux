/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// ER Greater Ability Randomizer picker (Master-Ball tier - a pink reskin of the
// Ability Randomizer). Unshifted from ErGreaterAbilityRandomizerModifier.apply().
// It is Curiosity's REWARD half, simplified:
//   1. pick ANY of the mon's ability/innate slots (the PartyUiMode.ABILITY_MODIFIER
//      picker the Ability Randomizer + Curiosity use).
//   2. roll 4 RANDOM distinct abilities (excluding what the mon's slots already
//      hold) and show them WITH descriptions in the Bargain-styled picker.
//   3. the chosen ability REPLACES the picked slot (a run-state customPokemonData
//      override via setAbilityOverrideForSlot - persists for the run, NOT a permanent
//      dex unlock).
// There is NO lock cost.
//
// Back-out safe (#25): the reward screen queues a continuation copy
// (SelectModifierPhase.applyModifier); this phase removes it (tryRemovePhase) only
// once the replacement is committed - cancelling the slot pick OR the ability picker
// re-offers the item un-consumed. All sub-menus restore the base UI mode BEFORE
// resolving (the #550 softlock avoidance).
// =============================================================================

import { globalScene } from "#app/global-scene";
import { COOP_ABILITY_OP } from "#data/elite-redux/coop/coop-ability-picker-relay";
import { coopLog } from "#data/elite-redux/coop/coop-debug";
import type { CoopAbilityPresentationPayload } from "#data/elite-redux/coop/coop-operation-envelope";
import { notifyCoopV2InteractionSurfaceReady } from "#data/elite-redux/coop/coop-runtime";
import type { BargainAbilityChoice } from "#data/elite-redux/er-bargain-sins";
import {
  type GreaterAbilityRandomizerChoiceCache,
  getOrRollGreaterRandomizerAbilities,
  greaterRandomizerReplaceSlot,
  resolveGreaterRandomizerAbilityIds,
} from "#data/elite-redux/er-greater-ability-randomizer";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import { ErAbilityPickerPhase } from "#phases/er-ability-picker-phase";
import { PartyOption, PartyUiMode } from "#ui/party-ui-handler";
import i18next from "i18next";

const ns = "modifierType";

export class ErGreaterAbilityRandomizerPhase extends ErAbilityPickerPhase {
  public readonly phaseName = "ErGreaterAbilityRandomizerPhase";
  protected readonly coopLogTag = "greaterRandomizer";
  protected readonly coopFailureLabel = "Ability";
  protected readonly coopMismatchLabel = "Greater ability result";
  /** The UI mode active when this phase started; sub-menus restore to it. */
  private baseMode: UiMode = UiMode.MESSAGE;
  /** Shared by every continuation of this specific reward offer. */
  private readonly choiceCache: GreaterAbilityRandomizerChoiceCache;

  constructor(
    partyIndex: number,
    coopSeq = -1,
    coopIsWatcher = false,
    choiceCache: GreaterAbilityRandomizerChoiceCache = new Map(),
  ) {
    super(partyIndex, coopSeq, coopIsWatcher);
    this.choiceCache = choiceCache;
  }

  /** Diagnostic trace (captured in the console ring buffer for Send Logs). The solo
   *  happy-path is otherwise silent, so a "no picker appeared" report leaves nothing
   *  to go on; these lines show exactly which step ran or stalled. */
  private log(msg: string): void {
    console.info(`[GreaterAbilityRandomizer] ${msg}`);
  }

  start(): void {
    super.start();
    this.baseMode = globalScene.ui.getMode();
    const mon = globalScene.getPlayerParty()[this.partyIndex];
    this.log(
      `start slot=${this.partyIndex} mon=${mon?.name ?? "null"} coopSeq=${this.coopSeq} watcher=${this.coopIsWatcher} baseMode=${UiMode[this.baseMode] ?? this.baseMode}`,
    );
    if (mon == null) {
      // Target vanished - leave the continuation copy so the player returns to the shop.
      this.log("target vanished -> cancel, item kept");
      this.cancelAndEnd();
      return;
    }
    if (this.isCoopPresentingHost()) {
      const choices = getOrRollGreaterRandomizerAbilities(mon, this.choiceCache);
      const rolledAbilityIds = choices.map(choice => choice.abilityId);
      if (!this.commitCoopPresentation({ workflow: "greater-randomizer", rolledAbilityIds }, choices.length > 0)) {
        return;
      }
    }
    // Co-op (#633 B9c) WATCHER: apply the owner's literal outcome - never opening a picker AND
    // never rolling RNG (the host rolled once; the watcher must not advance its seed cursor).
    if (this.coopIsWatcher) {
      coopLog(
        "ability",
        `greaterRandomizer WATCHER-APPLIES-RELAYED seq=${this.coopSeq} slot=${this.partyIndex} mon=${mon.name} (no local picker, NO reroll)`,
      );
      this.installCoopWatcherSurface();
      void this.coopApplyRelayedOutcome(
        (data, projected) => this.applyRelayedPick(mon, data, projected),
        (data, timedOut) => `slot=${data[1] ?? "-"} abilityId=${data[2] ?? "-"} timedOut=${timedOut} mon=${mon.name}`,
      );
      return;
    }
    if (this.coopSeq >= 0) {
      coopLog(
        "ability",
        `greaterRandomizer OWNER-DRIVES-PICKER seq=${this.coopSeq} slot=${this.partyIndex} mon=${mon.name} (rolls RNG)`,
      );
    }
    this.openSlotPicker(mon);
  }

  /** Adopt the authority's literal board without consuming RNG on the replica. */
  public installCoopV2AbilityPresentation(operationId: string, presentation: CoopAbilityPresentationPayload): boolean {
    const mon = globalScene.getPlayerParty()[this.partyIndex];
    const choices =
      mon == null || presentation.rolledAbilityIds == null
        ? null
        : resolveGreaterRandomizerAbilityIds(mon, presentation.rolledAbilityIds);
    if (
      operationId.length === 0
      || presentation.workflow !== "greater-randomizer"
      || presentation.pinned !== this.coopSeq
      || presentation.partyIndex !== this.partyIndex
      || choices == null
      || (this.coopV2ControlOperationId != null && this.coopV2ControlOperationId !== operationId)
    ) {
      return false;
    }
    this.choiceCache.set(mon.id, choices);
    this.coopV2ControlOperationId = operationId;
    return true;
  }

  /**
   * Step 1: pick ANY of the mon's ability/innate slots. Cancelling (or picking a
   * different mon) backs out without consuming the item.
   */
  private openSlotPicker(mon: PlayerPokemon): void {
    this.log(`openSlotPicker -> setMode(PARTY, ABILITY_MODIFIER) for ${mon.name}`);
    Promise.resolve(
      globalScene.ui.setMode(
        UiMode.PARTY,
        PartyUiMode.ABILITY_MODIFIER,
        -1,
        (slotIndex: number, option: PartyOption) => {
          const party = globalScene.getPlayerParty();
          const picked = slotIndex >= 0 && slotIndex < party.length ? party[slotIndex] : null;
          this.log(`slot callback slotIndex=${slotIndex} option=${option} pickedIsMon=${picked === mon}`);
          if (picked !== mon || option < PartyOption.ABILITY_SLOT_0) {
            // Backed out of the slot pick - nothing applied, capsule kept.
            // Co-op (#633 B9c): relay a CANCEL so a parked watcher re-offers in parity.
            globalScene.ui.setMode(this.baseMode).then(() => this.cancelAndEnd());
            return;
          }
          const slot = option - PartyOption.ABILITY_SLOT_0;
          // Open the 4-ability picker DIRECTLY (one setMode replaces the party slot picker).
          // Do NOT bounce through baseMode (the reward-shop MODIFIER_SELECT) first: re-showing
          // the live reward shop here makes its SelectModifierPhase advance and tear the Bargain
          // picker down the instant it opens (the reported "options flash + vanish" bug). Curiosity
          // opens its identical picker the same way - a clean handoff, not via the shop.
          this.openAbilityPicker(mon, slot);
        },
        (p: PlayerPokemon) => (p === mon ? null : i18next.t(`${ns}:erGreaterAbilityRandomizer.chooseSameMon`)),
        undefined,
        undefined,
        false,
        true,
      ),
    ).then(() => notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime));
  }

  /**
   * Step 2: roll 4 random abilities and show the Bargain-styled picker. On a pick,
   * REPLACE the chosen slot and commit. Cancelling returns to the slot picker (still
   * un-consumed).
   */
  private openAbilityPicker(mon: PlayerPokemon, slot: number): void {
    // Roll once per reward offer + target. The cache outlives this phase through the
    // SelectModifierPhase continuation, so even a full exit to the shop cannot reroll.
    const choices = getOrRollGreaterRandomizerAbilities(mon, this.choiceCache);
    this.log(
      `openAbilityPicker slot=${slot} rolled=${choices.length} ids=[${choices.map(c => c.abilityId).join(",")}]`,
    );
    if (choices.length === 0) {
      // No rollable ability (should never happen with the full pool) - back out.
      this.log("roll returned 0 choices -> bounce back to slot picker");
      this.openSlotPicker(mon);
      return;
    }

    globalScene.ui
      .setMode(UiMode.ER_BARGAIN, {
        picker: true,
        title: i18next.t(`${ns}:erGreaterAbilityRandomizer.name`).toUpperCase(),
        greeting: i18next.t(`${ns}:erGreaterAbilityRandomizer.pickAbility`),
        options: choices.map(c => ({ label: c.name, description: c.description })),
        onPick: (index: number) => {
          const chosen: BargainAbilityChoice | undefined = choices[index];
          this.log(`onPick index=${index} id=${chosen?.abilityId ?? "none"}`);
          if (!chosen) {
            this.openSlotPicker(mon);
            return;
          }
          this.restore(() => {
            greaterRandomizerReplaceSlot(mon, slot, chosen.abilityId);
            // Co-op (#633 B9c): relay the slot + the host's LITERAL rolled abilityId so the watcher
            // applies the SAME ability WITHOUT re-rolling (mirrors the watcher-doesn't-reroll contract).
            this.coopOutcome = [COOP_ABILITY_OP.GRAND, slot, chosen.abilityId];
            this.commitAndEnd();
          });
        },
        onCancel: () => this.openSlotPicker(mon),
      })
      .then(() => this.log("ER_BARGAIN setMode resolved (4-ability picker should now be visible)"));
  }

  protected override commitAndEnd(): void {
    this.log("commit -> slot replaced, item consumed");
    super.commitAndEnd();
  }

  protected override cancelAndEnd(): void {
    this.log("cancel/back-out -> item kept, no change applied");
    super.cancelAndEnd();
  }

  // GRAND outcome carries [op, slot, abilityId]; log all three so the watcher's applied ability
  // can be checked against the host's rolled one (the highest-value divergence point here).
  protected override coopRelayDetail(): string {
    return `slot=${this.coopOutcome[1] ?? "-"} abilityId=${this.coopOutcome[2] ?? "-"} ${super.coopRelayDetail()}`;
  }

  /**
   * WATCHER: applies the host's relayed abilityId WITHOUT calling rollGreaterRandomizerAbilities, so the
   * watcher's RNG seed cursor never advances (the host rolled once; the seed reconciles at the ME
   * terminal / next stateSync - same contract as the reward-options watcher-doesn't-reroll path).
   */
  private applyRelayedPick(mon: PlayerPokemon, data: number[], projected: boolean): boolean {
    if (data[0] !== COOP_ABILITY_OP.GRAND) {
      return false;
    }
    if (!projected) {
      greaterRandomizerReplaceSlot(mon, data[1], data[2]);
    }
    return true;
  }

  /**
   * Tear the current screen back down to the base mode BEFORE running the next step
   * (the #550 softlock avoidance: a non-awaited restore races the next setMode).
   */
  private restore(next: () => void): void {
    globalScene.ui.setMode(this.baseMode).then(() => next());
  }
}
