/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Shared co-op half of the four ability pickers (#633 B9c): the owner drives the
// picker and relays one outcome, the watcher applies it without opening input.
// =============================================================================

import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import {
  adoptAbilityWatcherOutcome,
  type CoopAbilityOperationBinding,
  captureCoopAbilityOperationBinding,
  commitAbilityWatcherOutcome,
  commitCoopAbilityPresentation,
  isCoopAbilityPresentationAuthorityActive,
  settleCoopAbilityAuthorityResult,
  settleCoopAbilityOperation,
  settleCoopAbilityOwnerProposal,
} from "#data/elite-redux/coop/coop-ability-operation";
import {
  COOP_ABILITY_OP,
  COOP_ABILITY_WAIT_MS,
  coopAbilityOpName,
  coopAbilityPickerSeq,
  sendCoopAbilityPickerOutcome,
} from "#data/elite-redux/coop/coop-ability-picker-relay";
import { captureCoopOperationAuthorityState } from "#data/elite-redux/coop/coop-authority-state-hooks";
import { coopLog } from "#data/elite-redux/coop/coop-debug";
import { captureCoopNestedInteractionReturnPlan } from "#data/elite-redux/coop/coop-nested-interaction";
import type { CoopAbilityPresentationPayload } from "#data/elite-redux/coop/coop-operation-envelope";
import {
  advanceCoopInteractionForContinuation,
  failCoopSharedSession,
  getCoopController,
  getCoopInteractionRelay,
  getCoopRuntime,
  isCoopV2InteractionHumanInputFrozen,
  notifyCoopV2InteractionSurfaceReady,
  settleCoopV2InteractionOperation,
} from "#data/elite-redux/coop/coop-runtime";
import { COOP_ABILITY_CHOICE_KINDS } from "#data/elite-redux/coop/coop-seq-registry";
import { UiMode } from "#enums/ui-mode";

export abstract class ErAbilityPickerPhase extends Phase {
  /** Prefix of this picker's co-op log lines. */
  protected abstract readonly coopLogTag: string;
  /** Subject of this picker's shared-session failure messages. */
  protected abstract readonly coopFailureLabel: string;
  /** Subject of the "watcher result did not match" failure. */
  protected abstract readonly coopMismatchLabel: string;

  /** Exact V2 presentation address owned by this phase generation. */
  public coopV2ControlOperationId: string | null = null;
  /** Index into the player party of the mon the item was used on. */
  public readonly partyIndex: number;
  /** The shop's pinned interaction seq this picker belongs to (-1 = solo / not in co-op). */
  public readonly coopSeq: number;
  /** True only on the WATCHER's phase: it NEVER opens a picker - it applies the owner's outcome. */
  protected readonly coopIsWatcher: boolean;
  /** Stable owner-runtime selectors carried across every picker callback / watcher await. */
  protected readonly coopOperationBinding: CoopAbilityOperationBinding | null;
  /** Immutable battle address captured before this phase can synchronously advance its continuation. */
  private readonly coopSourceWave: number;
  private readonly coopSourceTurn: number;
  /** Exact runtime that owns this phase; never re-read after a picker callback or await. */
  protected readonly coopOwningRuntime = getCoopRuntime();
  /** OWNER-side outcome buffer, relayed exactly once at end. Default = CANCEL so EVERY non-commit
   *  end-path (cancels, guards, mon-vanished) still relays an outcome and the watcher never stalls. */
  protected coopOutcome: number[] = [COOP_ABILITY_OP.CANCEL];

  constructor(partyIndex: number, coopSeq: number, coopIsWatcher: boolean) {
    super();
    this.partyIndex = partyIndex;
    this.coopSeq = coopSeq;
    this.coopIsWatcher = coopIsWatcher;
    const sourceBattle = coopSeq >= 0 ? globalScene.currentBattle : null;
    this.coopSourceWave = sourceBattle?.waveIndex ?? 0;
    this.coopSourceTurn = sourceBattle?.turn ?? 0;
    this.coopOperationBinding = coopSeq >= 0 ? captureCoopAbilityOperationBinding() : null;
  }

  /** Whether this client must publish the authority presentation before the picker opens. */
  protected isCoopPresentingHost(): boolean {
    const controller = this.coopSeq >= 0 ? getCoopController() : null;
    return controller?.role === "host" && isCoopAbilityPresentationAuthorityActive(this.coopOperationBinding);
  }

  /** HOST: publish the presentation. False = the shared session was failed and start() must stop. */
  protected commitCoopPresentation(
    content: Pick<CoopAbilityPresentationPayload, "workflow" | "rolledAbilityIds" | "candidateSpeciesIds">,
    complete = true,
  ): boolean {
    const operationId = commitCoopAbilityPresentation(
      {
        pinned: this.coopSeq,
        partyIndex: this.partyIndex,
        ...content,
        returnPlan: captureCoopNestedInteractionReturnPlan(this.coopSeq),
        localRole: "host",
        wave: this.coopSourceWave,
        turn: this.coopSourceTurn,
      },
      this.coopOperationBinding,
    );
    if (!complete || operationId == null) {
      failCoopSharedSession(`${this.coopFailureLabel} presentation ${this.coopSeq} could not enter durable authority`);
      return false;
    }
    this.coopV2ControlOperationId = operationId;
    return true;
  }

  /**
   * The watcher inherits the reward screen that queued this phase, and that handler is not proof of the
   * ABILITY_PRESENT control. Install the passive MESSAGE surface first, then claim readiness.
   */
  protected installCoopWatcherSurface(): void {
    Promise.resolve(globalScene.ui.setMode(UiMode.MESSAGE)).then(() =>
      notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime),
    );
  }

  /**
   * Remove the reward-screen continuation copy so the item is consumed (the choice was
   * committed), then end this phase.
   */
  protected commitAndEnd(): void {
    const relayOutcome = !this.coopIsWatcher;
    const resultState = relayOutcome ? captureCoopOperationAuthorityState(this.coopSourceTurn) : null;
    globalScene.phaseManager.tryRemovePhase("SelectModifierPhase");
    // Co-op (#789): a committed pick ENDS the whole alternating interaction, but the shop skipped its
    // advance (queuesContinuation). BOTH sides advance their own counter so they stay lockstep; cancel
    // paths do NOT advance (the shop re-offers and its own LEAVE advances later).
    advanceCoopInteractionForContinuation(this.coopSeq);
    this.end();
    // Commit only after the authority's exact local result phase ended. This prevents the global ledger
    // from advertising AWAIT_SUCCESSOR while the old picker is still current.
    if (relayOutcome) {
      this.relayEnd(resultState);
    }
  }

  /**
   * Every NON-committing owner end-path (cancel and guards) routes here so the watcher always receives
   * a CANCEL and never stalls. Leaves the continuation copy, so the item is re-offered (#25).
   */
  protected cancelAndEnd(): void {
    this.coopOutcome = [COOP_ABILITY_OP.CANCEL];
    const relayOutcome = !this.coopIsWatcher;
    const resultState = relayOutcome ? captureCoopOperationAuthorityState(this.coopSourceTurn) : null;
    this.end();
    if (relayOutcome) {
      this.relayEnd(resultState);
    }
  }

  /** The outcome part of the owner's relay log line. */
  protected coopRelayDetail(): string {
    return `data=[${this.coopOutcome.join(",")}]`;
  }

  /** OWNER: relay the buffered outcome on the derived picker seq exactly once. No-op in solo. */
  private relayEnd(authoritativeState: ReturnType<typeof captureCoopOperationAuthorityState>): void {
    if (this.coopSeq < 0) {
      return;
    }
    coopLog(
      "ability",
      `${this.coopLogTag} OWNER relay OUTCOME seq=${this.coopSeq} op=${coopAbilityOpName(this.coopOutcome[0])} ${this.coopRelayDetail()}`,
    );
    const controller = getCoopController();
    const operationId =
      controller?.role === "host"
        ? settleCoopAbilityAuthorityResult(this.coopSeq, this.coopOperationBinding)
        : controller?.role === "guest"
          ? settleCoopAbilityOwnerProposal(this.coopSeq, this.coopOperationBinding)
          : null;
    if (operationId != null) {
      settleCoopV2InteractionOperation(operationId, this.coopOwningRuntime);
    }
    if (
      !sendCoopAbilityPickerOutcome(
        getCoopInteractionRelay(),
        this.coopSeq,
        this.coopOutcome,
        controller == null
          ? undefined
          : {
              localRole: controller.role,
              wave: this.coopSourceWave,
              turn: this.coopSourceTurn,
              authoritativeState,
            },
        this.coopOperationBinding,
        operationId ?? undefined,
      )
    ) {
      failCoopSharedSession(`${this.coopFailureLabel} result ${this.coopSeq} could not enter durable authority`);
    }
  }

  /** Whether the relayed data is a committed pick, as reported to the operation journal. */
  protected isCoopCommitData(data: readonly number[]): boolean {
    return data[0] !== COOP_ABILITY_OP.CANCEL;
  }

  /**
   * WATCHER: await the owner's literal outcome and apply it, never opening a picker.
   *
   * @param apply - Applies the outcome (skipping the mutation when `projected`, as the authority state
   *   already carries it). True = the item was consumed, false = keep the continuation copy,
   *   null = the outcome was rejected and the session already failed.
   * @param logDetail - The tail of the apply log line
   */
  protected async coopApplyRelayedOutcome(
    apply: (data: number[], projected: boolean) => boolean | null,
    logDetail: (data: number[], timedOut: boolean) => string,
  ): Promise<void> {
    // Re-prove the authority-stated watcher surface after start() installed this phase generation.
    isCoopV2InteractionHumanInputFrozen();
    const relay = getCoopInteractionRelay();
    if (this.coopSeq < 0 || relay == null) {
      this.end();
      return;
    }
    const action = await relay.awaitInteractionChoice(
      coopAbilityPickerSeq(this.coopSeq),
      COOP_ABILITY_WAIT_MS,
      COOP_ABILITY_CHOICE_KINDS,
    );
    const controller = getCoopController();
    const relayedData = action?.data ?? null;
    const adoption =
      controller == null
        ? null
        : adoptAbilityWatcherOutcome(
            {
              pinned: this.coopSeq,
              data: relayedData,
              committed: relayedData != null && this.isCoopCommitData(relayedData),
              localRole: controller.role,
              wave: this.coopSourceWave,
              turn: this.coopSourceTurn,
            },
            this.coopOperationBinding,
          );
    if (
      isCoopAbilityPresentationAuthorityActive(this.coopOperationBinding)
      && (adoption?.accepted !== true || action?.operationId !== adoption.operationId)
    ) {
      failCoopSharedSession(`${this.coopMismatchLabel} ${this.coopSeq} did not match its exact V2 presentation`);
      return;
    }
    const data = adoption?.accepted === true && relayedData != null ? relayedData : [COOP_ABILITY_OP.CANCEL];
    const op = data[0];
    coopLog(
      "ability",
      `${this.coopLogTag} WATCHER apply OUTCOME seq=${this.coopSeq} op=${coopAbilityOpName(op)} ${logDetail(data, action == null)}`,
    );
    const consumed = apply(data, adoption?.projectionApplied === true);
    if (consumed == null) {
      return;
    }
    if (consumed) {
      // Committed -> consume this client's continuation copy and advance, matching the owner (#789).
      globalScene.phaseManager.tryRemovePhase("SelectModifierPhase");
      advanceCoopInteractionForContinuation(this.coopSeq);
    }
    const resultState =
      adoption?.accepted === true && adoption.requiresAuthorityCommit
        ? captureCoopOperationAuthorityState(this.coopSourceTurn)
        : null;
    const settleResult = (): boolean => {
      if (adoption?.accepted !== true) {
        return true;
      }
      if (
        !settleCoopAbilityOperation(adoption.operationId, this.coopOperationBinding)
        || !settleCoopV2InteractionOperation(adoption.operationId, this.coopOwningRuntime)
      ) {
        return false;
      }
      return (
        !adoption.requiresAuthorityCommit
        || commitAbilityWatcherOutcome(
          adoption.operationId,
          {
            pinned: this.coopSeq,
            data,
            committed: op !== COOP_ABILITY_OP.CANCEL,
            wave: this.coopSourceWave,
            turn: this.coopSourceTurn,
            authoritativeState: resultState,
          },
          this.coopOperationBinding,
        )
      );
    };
    const phaseManager = globalScene.phaseManager;
    const closesProjectedModal =
      consumed
      && adoption?.accepted === true
      && isCoopAbilityPresentationAuthorityActive(this.coopOperationBinding)
      && phaseManager.getStandbyPhase() != null;
    if (closesProjectedModal) {
      if (!phaseManager.shiftCoopAuthoritativeModalThroughAuthorityCommit(this, settleResult)) {
        failCoopSharedSession(
          `${this.coopFailureLabel} result ${adoption?.operationId ?? this.coopSeq} could not close its projected reward shell`,
        );
      }
      return;
    }
    this.end();
    if (!settleResult()) {
      failCoopSharedSession(
        `${this.coopFailureLabel} result ${adoption?.operationId ?? this.coopSeq} could not retain complete authority state`,
      );
    }
  }
}
