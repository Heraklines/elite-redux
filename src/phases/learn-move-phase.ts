import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import Overrides from "#app/overrides";
import { initMoveAnim, loadMoveAnimAssets } from "#data/battle-anims";
import { allMoves } from "#data/data-lists";
import { isCompleteCoopOperationAuthorityState } from "#data/elite-redux/coop/coop-authority-state-validator";
import { captureCoopAuthoritativeBattleState } from "#data/elite-redux/coop/coop-battle-engine";
import { coopLog, coopWarn } from "#data/elite-redux/coop/coop-debug";
import type { CoopInteractionRelay } from "#data/elite-redux/coop/coop-interaction-relay";
import {
  armCoopLearnMoveIntentResend,
  type CoopLearnMoveOperationBinding,
  captureCoopLearnMoveOperationBinding,
  commitCoopLearnMoveDecision,
  commitCoopLearnMovePrompt,
  coopLearnMoveDecisionOperationId,
  isCoopLearnMoveAuthorityV2Active,
  sendCoopLearnMovePromptWithOperationId,
} from "#data/elite-redux/coop/coop-learn-move-operation";
import { captureCoopNestedInteractionReturnPlan } from "#data/elite-redux/coop/coop-nested-interaction";
import type {
  CoopInteractionSuccessorRef,
  CoopNestedInteractionReturnPlan,
} from "#data/elite-redux/coop/coop-operation-envelope";
import {
  advanceCoopInteractionForContinuation,
  type CoopRuntime,
  clearCoopLearnMoveForwardInFlight,
  failCoopSharedSession,
  getCoopController,
  getCoopInteractionRelay,
  getCoopNetcodeMode,
  getCoopRuntime,
  getCoopUiMirror,
  markCoopLearnMoveForwardInFlight,
  notifyCoopV2InteractionSurfaceReady,
  runWhenCoopRuntimeActive,
  settleCoopV2InteractionOperation,
} from "#data/elite-redux/coop/coop-runtime";
import {
  COOP_LEARN_MOVE_CHOICE_KINDS,
  COOP_LEARN_MOVE_FWD_SEQ_BASE,
  COOP_LEARN_MOVE_SEQ,
} from "#data/elite-redux/coop/coop-seq-registry";
import { coopSeatOfRole } from "#data/elite-redux/coop/coop-session";
import type { CoopRole } from "#data/elite-redux/coop/coop-transport";
import { erRecordAchievementLearnMove } from "#data/elite-redux/er-achievement-tracker";
import { isErOmniformMon } from "#data/elite-redux/omniform-movesets";
import { recordSinglePlayerInteraction } from "#data/elite-redux/replay-single-recording";
import { SpeciesFormChangeMoveLearnedTrigger } from "#data/form-change-triggers";
import { LearnMoveType } from "#enums/learn-move-type";
import { MoveId } from "#enums/move-id";
import { UiMode } from "#enums/ui-mode";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import type { LearnMoveBatchDeps } from "#phases/learn-move-batch-phase";
import { PlayerPartyMemberPokemonPhase } from "#phases/player-party-member-pokemon-phase";
import { EvolutionSceneUiHandler } from "#ui/evolution-scene-ui-handler";
import { SummaryUiMode } from "#ui/summary-ui-handler";
import i18next from "i18next";

// Co-op (#633): the move-replace ("which move to forget") menu is an OWNED, shared screen.
// Only the player whose mon is learning the move drives it; the partner watches and mirrors
// the result so both clients transition together. All relayed on one dedicated seq (FIFO,
// distinct from the small interaction-turn seqs the reward shop uses).
// #840: COOP_LEARN_MOVE_SEQ + COOP_LEARN_MOVE_FWD_SEQ_BASE now live in coop-seq-registry;
// re-exported here. COOP_LEARN_MOVE_SEQ was RELOCATED from 9_000_001 (which sat inside the 9M
// ME-terminal band `COOP_ME_TERM_SEQ_BASE + counter`, a numeric overlap the collision test caught)
// to a free base above every other band. Same-build: the send + await read this one const.
export { COOP_LEARN_MOVE_FWD_SEQ_BASE, COOP_LEARN_MOVE_SEQ };

/** How long the watcher waits for the owner's move-replace decision before giving up.
 *  20min: "wait for the human" - a slow decision must never trip a premature give-up (desync). */
const COOP_LEARN_MOVE_WAIT_MS = 1_200_000;

/** The host awaits the guest's forwarded pick. "Wait for the human" but bounded so a disconnected /
 *  idle partner can never freeze the host: on a null / timeout the host keeps the mon's current moves. */
export const COOP_LEARN_MOVE_FWD_WAIT_MS = 1_200_000;

export class LearnMovePhase extends PlayerPartyMemberPokemonPhase {
  public readonly phaseName = "LearnMovePhase";
  /** Exact immutable presentation address required by Authority V2's public-control proof. */
  public coopV2ControlOperationId: string | null = null;
  private readonly moveId: MoveId;
  private messageMode: UiMode;
  private readonly learnMoveType: LearnMoveType;
  private readonly cost: number;
  /**
   * Exact parent-boundary permit inherited from an item evolution.
   *
   * A reward result is allowed to cross into wave N+1, but an evolve-move picker becomes the newer
   * mechanical predecessor before that command opens. The picker must carry the same permit forward when
   * it has no typed nested return; otherwise the correctly ordered wave-N+1 CONTROL_COMMIT is rejected.
   */
  private readonly coopParentAllowsNextWaveStart: boolean;
  /** Stable selectors for every authoritative picker callback / await tail owned by this phase. */
  private coopOperationBinding: CoopLearnMoveOperationBinding | null = null;
  private coopRelay: CoopInteractionRelay | null = null;
  private coopLocalRole: CoopRole | null = null;
  private coopInteractionCounter: (() => number) | null = null;
  private coopRuntimeBound = false;
  private readonly coopOwningRuntime = getCoopRuntime();
  /** Immutable source address captured with the authoritative runtime before any picker/relay await. */
  private coopSourceWave = 0;
  private coopSourceTurn = 0;
  /**
   * A host-owned full-moveset prompt must keep the guest's real LearnMovePhase at the same
   * wave/turn until the exact V2 result arrives. Ending this phase early lets NewBattlePhase
   * mutate the guest to the next wave while the host is still asking the human what to do.
   */
  private coopAwaitingHostOwnedPresentation = false;
  private coopHostOwnedWatcherStarted = false;
  /** Result-dependent exits captured from the queued reward continuation before the prompt is committed. */
  private coopNestedReturnPlan: CoopNestedInteractionReturnPlan | undefined;
  /** One result staged at human intent and published only after its mutation reaches the phase terminal. */
  private coopPendingV2Decision: {
    readonly operationId: string;
    readonly ownerRole: CoopRole;
    readonly forgetSlot: number;
    readonly maxMoveCount: number;
    readonly wave: number;
    readonly turn: number;
    readonly interactionCounter: number;
    readonly allowNextWaveStart: boolean;
    readonly nextInteraction?: CoopInteractionSuccessorRef | undefined;
  } | null = null;
  /** Guest-owner proposal retained until the matching immutable result closes this exact phase. */
  private coopAwaitingAuthorityDecisionOperationId: string | null = null;
  private coopSubmittedV2ForgetSlot: number | null = null;
  private coopCommittedV2ResultSettled = false;
  /** Runtime activations queued by async UI tails and canceled if recovery discards this exact phase. */
  private readonly coopRuntimeActivations = new Set<() => void>();

  /**
   * Re-enter the runtime which created this phase before continuing an asynchronous V2 UI chain.
   *
   * In production each browser owns one scene, but recovery can temporarily uninstall a runtime while a
   * message promise is settling. The two-engine harness makes the same race deterministic by alternating
   * two browser realms in one process: a bare `await` can otherwise resume while the peer scene is ambient
   * and open the next CONFIRM on the wrong client. Every host-owned learn-move prompt/decline step therefore
   * crosses this address-exact runtime fence before touching UI or phase state.
   */
  private runInCoopV2Runtime<T>(callback: () => T | PromiseLike<T>): Promise<T> {
    const runtime = this.coopOwningRuntime;
    if (!this.coopRuntimeBound || runtime == null || !isCoopLearnMoveAuthorityV2Active(this.coopOperationBinding)) {
      try {
        return Promise.resolve(callback());
      } catch (error) {
        return Promise.reject(error);
      }
    }
    return new Promise<T>((resolve, reject) => {
      let completed = false;
      let cancel = () => {};
      cancel = runWhenCoopRuntimeActive(runtime, () => {
        completed = true;
        this.coopRuntimeActivations.delete(cancel);
        if (getCoopRuntime() !== runtime || globalScene.phaseManager.getCurrentPhase() !== this) {
          const reason = "Learn-move V2 continuation lost its exact runtime/phase owner";
          failCoopSharedSession(reason);
          reject(new Error(reason));
          return;
        }
        try {
          Promise.resolve(callback()).then(resolve, reject);
        } catch (error) {
          reject(error);
        }
      });
      if (!completed) {
        this.coopRuntimeActivations.add(cancel);
      }
    });
  }

  public override retire(): void {
    if (this.isRetired()) {
      return;
    }
    super.retire();
    for (const cancel of this.coopRuntimeActivations) {
      cancel();
    }
    this.coopRuntimeActivations.clear();
  }

  constructor(
    partyMemberIndex: number,
    moveId: MoveId,
    learnMoveType: LearnMoveType = LearnMoveType.LEARN_MOVE,
    cost = -1,
    coopParentAllowsNextWaveStart = false,
  ) {
    super(partyMemberIndex);
    this.moveId = moveId;
    this.learnMoveType = learnMoveType;
    this.cost = cost;
    this.coopParentAllowsNextWaveStart = coopParentAllowsNextWaveStart;
  }

  start() {
    super.start();

    const pokemon = this.getPokemon();
    const move = allMoves[this.moveId];
    // Use the REAL moveset (ignoreOverride=true), not the MOVESET_OVERRIDE view:
    // a stale dev/scenario override makes getMoveset() return moves the mon
    // doesn't actually have, so the "already knows it" check below never matched
    // the just-learned level-up move -> LevelUpPhase re-queued it forever (the
    // run-blocking infinite move-learn loop, e.g. Latios past lv 37).
    const currentMoveset = pokemon.getMoveset(true);

    // ER Omniform (#partner-eevee): a Partner Eevee can be taught a move (TM Case,
    // Learner's Shroom, Memory Mushroom, relearner, ... - "anything that can teach")
    // onto ANY of its evolutions. Offer an evolution picker first, then route: the
    // BASE form takes the normal learn flow (mon.moveset, banner, TM tracking); a
    // non-base evolution learns into its OWN stored moveset via learnMoveForEvolution.
    // Solo-only (co-op is out of scope) + gated on isErOmniformMon, so every
    // non-Omniform + co-op flow is byte-identical.
    if (!globalScene.gameMode.isCoop && isErOmniformMon(pokemon)) {
      this.omniformLearnMove(pokemon, move);
      return;
    }

    // The game first checks if the Pokemon already has the move and ends the phase if it does.
    const hasMoveAlready = currentMoveset.some(m => m.moveId === move.id) && this.moveId !== MoveId.SKETCH;
    if (hasMoveAlready) {
      return this.end();
    }

    this.messageMode =
      globalScene.ui.getHandler() instanceof EvolutionSceneUiHandler ? UiMode.EVOLUTION_SCENE : UiMode.MESSAGE;
    globalScene.ui.setMode(this.messageMode);
    // If the Pokemon has an empty move slot, the new move is added to the largest empty moveset index.
    // Otherwise the phase checks if the player wants to replace a move. The cap is normally 4 but ER's
    // "5th move slot" consumable can raise it (see Pokemon.getMaxMoveCount).
    if (globalScene.gameMode.isCoop && getCoopNetcodeMode() === "authoritative") {
      // Co-op AUTHORITATIVE (#633 BUG3+5): the HOST is the sole engine. This dispatch supersedes the
      // lockstep owner/watcher mapping below (which assumes BOTH clients run a LearnMovePhase - false
      // here: the guest is a pure renderer parked in CoopReplayTurnPhase). Reached ONLY when the
      // netcode is authoritative, so solo / host-lockstep / lockstep stay byte-identical.
      if (!this.bindCoopAuthoritativeRuntime()) {
        return;
      }
      this.coopAuthoritativeLearnMove(currentMoveset, move, pokemon);
    } else if (currentMoveset.length < pokemon.getMaxMoveCount()) {
      // Empty slot: the move auto-learns identically on both clients (deterministic), so
      // co-op needs no relay here.
      this.learnMove(currentMoveset.length, move, pokemon);
    } else if (this.coopLearnMoveRole(pokemon) === "watcher") {
      // Co-op (#633): the move-replace menu is OWNED by this mon's player. The PARTNER
      // opens the SAME menu and mirrors the owner's live cursor (cosmetic), then applies the
      // owner's relayed result (which move was forgotten, or none) - so both see the cursor
      // move and transition together while only the owner actually picks. The owner / solo /
      // hotseat(spoof) path opens the real, interactive menu below.
      void this.coopWatchLearnMove(move, pokemon);
    } else {
      this.replaceMoveCheck(move, pokemon);
    }
  }

  /** Capture the phase's runtime once, before any authoritative UI callback or await can outlive ambient state. */
  private bindCoopAuthoritativeRuntime(): boolean {
    if (this.coopRuntimeBound) {
      return true;
    }
    const controller = getCoopController();
    if (controller == null) {
      failCoopSharedSession("Learn-move phase could not bind to a live authoritative role");
      return false;
    }
    this.coopLocalRole = controller.role;
    this.coopInteractionCounter = () => controller.interactionCounter();
    this.coopSourceWave = globalScene.currentBattle?.waveIndex ?? 0;
    this.coopSourceTurn = globalScene.currentBattle?.turn ?? 0;
    this.coopOperationBinding = captureCoopLearnMoveOperationBinding(controller.role);
    this.coopRelay = getCoopInteractionRelay();
    this.coopRuntimeBound = true;
    return true;
  }

  /**
   * Install a committed presentation onto an already-running guest-owned picker. This closes the race where
   * a shop continuation queued the real phase before the host's retained prompt reached the guest.
   */
  public installCoopV2LearnMovePresentation(
    operationId: string,
    partySlot: number,
    moveId: number,
    maxMoveCount: number,
    ownerIsGuest: boolean,
  ): boolean {
    const pokemon = this.getPokemon();
    const monOwner = (pokemon as { coopOwner?: CoopRole }).coopOwner ?? "host";
    const acceptsGuestOwnedPicker = ownerIsGuest && monOwner === "guest";
    const acceptsHostOwnedWatcher = !ownerIsGuest && this.coopAwaitingHostOwnedPresentation && monOwner === "host";
    const valid =
      (acceptsGuestOwnedPicker || acceptsHostOwnedWatcher)
      && partySlot === this.partyMemberIndex
      && moveId === this.moveId
      && maxMoveCount === pokemon.getMaxMoveCount()
      && operationId.length > 0;
    if (!valid) {
      return false;
    }
    if (this.coopV2ControlOperationId != null && this.coopV2ControlOperationId !== operationId) {
      return false;
    }
    this.coopV2ControlOperationId = operationId;
    if (acceptsHostOwnedWatcher && !this.coopHostOwnedWatcherStarted) {
      this.coopHostOwnedWatcherStarted = true;
      void this.coopWatchHostOwnedV2Decision(allMoves[this.moveId], pokemon);
    }
    notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime);
    return true;
  }

  /**
   * Bind a V2 presentation to this exact phase while it is still queued.
   *
   * A reward commit queues the same LearnMovePhase on both clients before the following
   * learn-move prompt enters the ordered log. On a slow guest that prompt can be projected
   * while the phase is queued, rather than current. Staging the address here lets the real
   * reward-continuation phase become the sole watcher when it starts; spawning a replay phase
   * in front of it would consume the result and then leave this copy to reopen a dead picker.
   */
  public stageCoopV2LearnMovePresentation(
    operationId: string,
    partySlot: number,
    moveId: number,
    maxMoveCount: number,
    ownerIsGuest: boolean,
  ): boolean {
    const pokemon = this.getPokemon();
    const monOwner = (pokemon as { coopOwner?: CoopRole }).coopOwner ?? "host";
    const expectedOwner: CoopRole = ownerIsGuest ? "guest" : "host";
    if (
      this.coopRuntimeBound
      || monOwner !== expectedOwner
      || partySlot !== this.partyMemberIndex
      || moveId !== this.moveId
      || maxMoveCount !== pokemon.getMaxMoveCount()
      || operationId.length === 0
      || (this.coopV2ControlOperationId != null && this.coopV2ControlOperationId !== operationId)
    ) {
      return false;
    }
    this.coopV2ControlOperationId = operationId;
    this.coopAwaitingHostOwnedPresentation = !ownerIsGuest;
    return true;
  }

  /** Commit the host-owned presentation before the first CONFIRM handler can become actionable. */
  private prepareCoopHostLearnMovePresentation(pokemon: Pokemon): boolean {
    const binding = this.coopOperationBinding;
    if (binding == null || !isCoopLearnMoveAuthorityV2Active(binding)) {
      return true;
    }
    if (this.coopV2ControlOperationId != null) {
      return true;
    }
    this.coopNestedReturnPlan ??= captureCoopNestedInteractionReturnPlan(this.coopInteractionCounter?.());
    const operationId = commitCoopLearnMovePrompt(
      {
        type: "prompt",
        partySlot: this.partyMemberIndex,
        moveId: this.moveId,
        maxMoveCount: pokemon.getMaxMoveCount(),
        ...(this.coopNestedReturnPlan == null ? {} : { returnPlan: structuredClone(this.coopNestedReturnPlan) }),
      },
      {
        ownerRole: "host",
        localRole: "host",
        wave: this.coopSourceWave,
        turn: this.coopSourceTurn,
      },
      binding,
    );
    if (operationId == null) {
      failCoopSharedSession(`Host learn-move presentation for slot ${this.partyMemberIndex} was not retained`);
      return false;
    }
    this.coopV2ControlOperationId = operationId;
    return true;
  }

  /** Freeze one V2 decision identity now; its complete result envelope is captured only after mutation. */
  private prepareCoopV2LearnMoveDecision(forgetSlot: number, ownerRole: CoopRole): boolean {
    const binding = this.coopOperationBinding;
    if (binding == null || !isCoopLearnMoveAuthorityV2Active(binding)) {
      return true;
    }
    const operationId =
      this.coopV2ControlOperationId == null ? null : coopLearnMoveDecisionOperationId(this.coopV2ControlOperationId);
    if (operationId == null) {
      failCoopSharedSession(
        `Learn-move result for slot ${this.partyMemberIndex} had no exact presentation predecessor`,
      );
      return false;
    }
    const maxMoveCount = this.getPokemon().getMaxMoveCount();
    const nextInteraction =
      forgetSlot >= 0 && forgetSlot < maxMoveCount
        ? this.coopNestedReturnPlan?.onCommit
        : this.coopNestedReturnPlan?.onCancel;
    const allowNextWaveStart =
      nextInteraction == null
      && (this.coopParentAllowsNextWaveStart
        || (forgetSlot >= 0 && forgetSlot < maxMoveCount && this.coopNestedReturnPlan != null));
    const pending = this.coopPendingV2Decision;
    if (pending != null) {
      return (
        pending.operationId === operationId
        && pending.ownerRole === ownerRole
        && pending.forgetSlot === forgetSlot
        && pending.maxMoveCount === maxMoveCount
        && pending.allowNextWaveStart === allowNextWaveStart
        && JSON.stringify(pending.nextInteraction ?? null) === JSON.stringify(nextInteraction ?? null)
      );
    }
    this.coopPendingV2Decision = {
      operationId,
      ownerRole,
      forgetSlot,
      maxMoveCount,
      wave: this.coopSourceWave,
      turn: this.coopSourceTurn,
      interactionCounter: this.coopInteractionCounter?.() ?? -1,
      allowNextWaveStart,
      ...(nextInteraction == null ? {} : { nextInteraction: structuredClone(nextInteraction) }),
    };
    return true;
  }

  /**
   * Apply a prepared guest-owned result without waiting on presentation input from the host watcher.
   *
   * The guest already made the complete human decision before its proposal was admitted. Replaying the
   * usual learn/not-learned narration on the authoritative host before retention is unsafe: the host is not
   * the interaction owner, so no owner input can release that message and the admitted proposal remains
   * permanently in-flight. Apply the mechanical result, queue any move-triggered form change, and let the
   * ordinary V2 terminal capture/close/commit sequence publish the immutable result immediately.
   */
  private applyPreparedCoopV2LearnMoveDecision(forgetSlot: number, pokemon: Pokemon): boolean {
    const pending = this.coopPendingV2Decision;
    if (pending == null || !isCoopLearnMoveAuthorityV2Active(this.coopOperationBinding)) {
      return false;
    }
    if (forgetSlot >= 0 && forgetSlot < pokemon.getMaxMoveCount()) {
      this.applyLearnMoveMutation(forgetSlot, pokemon);
      globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeMoveLearnedTrigger, true);
    }
    void this.runInCoopV2Runtime(async () => {
      await globalScene.ui.setMode(this.messageMode);
      this.endAfterCoopLearnMoveDecision();
    }).catch(() => {
      failCoopSharedSession(`Learn-move result ${pending.operationId} could not reach its exact V2 terminal`);
    });
    return true;
  }

  /**
   * Close and retain one host-authored V2 decision in the only safe order.
   *
   * The state image is captured after the learn/decline has fully rendered but before a successor can mutate
   * it. The real phase then shifts, and only that completed scheduler edge may record terminal proof. The
   * immutable decision is retained next; a successful TM/free-Memory learn rotates ownership from that
   * retained commit, never through the legacy broadcast path. A decline leaves its back-out copy intact.
   */
  private closeAndCommitPreparedCoopV2LearnMoveDecision(): boolean {
    const pending = this.coopPendingV2Decision;
    const binding = this.coopOperationBinding;
    if (pending == null || binding == null || !isCoopLearnMoveAuthorityV2Active(binding)) {
      return false;
    }
    const runtime = this.coopOwningRuntime;
    const state = captureCoopAuthoritativeBattleState(pending.turn);
    if (
      runtime == null
      || getCoopRuntime() !== runtime
      || globalScene.phaseManager.getCurrentPhase() !== this
      || !isCompleteCoopOperationAuthorityState(state, pending.wave, pending.turn)
    ) {
      failCoopSharedSession(`Learn-move result ${pending.operationId} could not capture its exact terminal state`);
      return true;
    }
    const learned = pending.forgetSlot >= 0 && pending.forgetSlot < pending.maxMoveCount;
    const continuationRemoved =
      learned
      && (this.learnMoveType === LearnMoveType.TM || (this.learnMoveType === LearnMoveType.MEMORY && this.cost === -1))
      && globalScene.phaseManager.tryRemovePhase("SelectModifierPhase");

    const closed = globalScene.phaseManager.shiftPhaseThroughCoopAuthorityCommit(this, () => {
      if (globalScene.phaseManager.getCurrentPhase() === this) {
        return false;
      }
      if (!settleCoopV2InteractionOperation(pending.operationId, runtime)) {
        failCoopSharedSession(`Learn-move result ${pending.operationId} could not prove its phase terminal`);
        return false;
      }
      if (
        !commitCoopLearnMoveDecision(
          {
            payload: {
              type: "decision",
              partySlot: this.partyMemberIndex,
              moveId: this.moveId,
              forgetSlot: pending.forgetSlot,
              maxMoveCount: pending.maxMoveCount,
              allowNextWaveStart: pending.allowNextWaveStart,
              ...(pending.nextInteraction == null ? {} : { nextInteraction: structuredClone(pending.nextInteraction) }),
            },
            ownerRole: pending.ownerRole,
            localRole: "host",
            wave: pending.wave,
            turn: pending.turn,
            operationId: pending.operationId,
            authoritativeState: state,
          },
          binding,
        )
      ) {
        failCoopSharedSession(`Learn-move result ${pending.operationId} could not enter Authority V2`);
        return false;
      }
      this.coopPendingV2Decision = null;
      if (continuationRemoved) {
        runtime.controller.advanceInteractionFromAuthoritativeCommit(pending.interactionCounter);
      }
      return true;
    });
    if (!closed) {
      failCoopSharedSession(`Learn-move result ${pending.operationId} could not close before its successor`);
    }
    return true;
  }

  /** Legacy ends normally; V2 uses the close/proof/retain terminal above and never falls through twice. */
  private endAfterCoopLearnMoveDecision(): void {
    if (this.closeAndCommitPreparedCoopV2LearnMoveDecision()) {
      return;
    }
    this.end();
  }

  /**
   * Co-op (#633): who controls THIS mon's move-replace menu. Returns "watcher" when the
   * local player does NOT own the learning mon (they mirror the result), "owner" when they
   * do (they drive it). Returns null outside a live co-op run; the hotseat (SpoofGuest)
   * path has no partner screen, so the local human always owns it.
   */
  private coopLearnMoveRole(pokemon: Pokemon): "owner" | "watcher" | null {
    if (!globalScene.gameMode.isCoop) {
      return null;
    }
    const controller = getCoopController();
    if (controller == null) {
      return null;
    }
    if (getCoopRuntime()?.spoof != null) {
      return "owner";
    }
    const owner = (pokemon as { coopOwner?: CoopRole }).coopOwner ?? "host";
    return owner === controller.role ? "owner" : "watcher";
  }

  /**
   * Co-op (#633) OWNER: relay the move-replace decision to the partner. `moveIndex` is the
   * forgotten move's slot, or `getMaxMoveCount()` to signal "did not learn". No-op in solo
   * and on the partner (only the mon-owner relays).
   */
  private coopRelayLearnResult(moveIndex: number): void {
    if (!globalScene.gameMode.isCoop) {
      return;
    }
    const localRole = this.coopLocalRole ?? getCoopController()?.role;
    if (localRole == null) {
      return;
    }
    const owner = (this.getPokemon() as { coopOwner?: CoopRole }).coopOwner ?? "host";
    if (owner !== localRole) {
      return;
    }
    if (
      this.coopOperationBinding != null
      && localRole === "host"
      && isCoopLearnMoveAuthorityV2Active(this.coopOperationBinding)
    ) {
      if (!this.prepareCoopV2LearnMoveDecision(moveIndex, "host")) {
        return;
      }
      // The exact immutable decision is the sole V2 result carrier. A raw compatibility result could close
      // the peer picker before state retention and therefore must not be broadcast after cutover.
      return;
    }
    if (this.coopOperationBinding != null && localRole === "host") {
      const committed = commitCoopLearnMoveDecision(
        {
          payload: {
            type: "decision",
            partySlot: this.partyMemberIndex,
            moveId: this.moveId,
            forgetSlot: moveIndex,
            maxMoveCount: this.getPokemon().getMaxMoveCount(),
            allowNextWaveStart: false,
          },
          ownerRole: "host",
          localRole: "host",
          wave: this.coopSourceWave,
          turn: this.coopSourceTurn,
        },
        this.coopOperationBinding,
      );
      if (!committed) {
        failCoopSharedSession(`Host-owned learn-move decision for slot ${this.partyMemberIndex} was not retained`);
        return;
      }
    }
    (this.coopRelay ?? getCoopInteractionRelay())?.sendInteractionChoice(COOP_LEARN_MOVE_SEQ, "learnMove", moveIndex);
  }

  /**
   * Co-op (#633) WATCHER: open the SAME move-forget menu the owner is driving (the shared
   * #563 screen) and MIRROR the owner's live cursor onto it, so the partner sees the
   * selection happen in real time instead of a static notice. The screen is opened with a
   * NO-OP selection callback and the watcher's local input is blocked at the UI layer, so the
   * replayed buttons are purely cosmetic - the AUTHORITATIVE result is the relayed choice
   * (applied below against this client's byte-identical mon). A null result (partner gone /
   * timeout) means "did not learn" so the run never hangs.
   */
  private async coopWatchLearnMove(move: Move, pokemon: Pokemon): Promise<void> {
    const relay = getCoopInteractionRelay();
    if (relay == null) {
      return this.end();
    }
    const mirror = getCoopUiMirror();
    // Open the real move-forget menu (no-op callback: the replayed owner button can fire it,
    // but the outcome is committed from the relay, never from this callback).
    await globalScene.ui.setModeWithoutClear(UiMode.SUMMARY, pokemon, SummaryUiMode.LEARN_MOVE, move, () => {});
    // Mirror the owner's cursor onto this screen; adopts any owner buttons that arrived first.
    mirror?.beginSession("watcher", UiMode.SUMMARY, COOP_LEARN_MOVE_SEQ);

    const res = await relay.awaitInteractionChoice(
      COOP_LEARN_MOVE_SEQ,
      COOP_LEARN_MOVE_WAIT_MS,
      COOP_LEARN_MOVE_CHOICE_KINDS,
    );
    mirror?.endSession();
    await this.applyForgetResult(res?.choice ?? pokemon.getMaxMoveCount(), move, pokemon);
  }

  /**
   * Co-op (#633): apply a relayed move-forget RESULT (the owner's / guest's chosen slot, or the
   * `getMaxMoveCount()` "did not learn" sentinel) on THIS client's byte-identical mon. Shared by the
   * lockstep watcher ({@linkcode coopWatchLearnMove}) and the authoritative host forward
   * ({@linkcode coopHostForwardLearnMove}). An out-of-range index means "did not learn", so a null /
   * timeout result never hangs - it keeps the mon's current moves and ends.
   */
  private async applyForgetResult(moveIndex: number, move: Move, pokemon: Pokemon): Promise<void> {
    if (this.applyPreparedCoopV2LearnMoveDecision(moveIndex, pokemon)) {
      return;
    }
    if (moveIndex >= 0 && moveIndex < pokemon.getMaxMoveCount()) {
      // Build the same "1... 2... and Poof! forgot X. And..." chain the owner sees, so the
      // result message matches (read the forgotten move's name BEFORE setMove replaces it).
      const forgetSuccessText = i18next.t("battle:learnMoveForgetSuccess", {
        pokemonName: getPokemonNameWithAffix(pokemon),
        moveName: pokemon.moveset[moveIndex]!.getName(),
      });
      const fullText = [i18next.t("battle:countdownPoof"), forgetSuccessText, i18next.t("battle:learnMoveAnd")].join(
        "$",
      );
      this.learnMove(moveIndex, move, pokemon, fullText);
    } else {
      await this.runInCoopV2Runtime(() => globalScene.ui.setMode(this.messageMode));
      await this.runInCoopV2Runtime(() =>
        globalScene.ui.showTextPromise(
          i18next.t("battle:learnMoveNotLearned", {
            pokemonName: getPokemonNameWithAffix(pokemon),
            moveName: move.name,
          }),
          undefined,
          true,
        ),
      );
      await this.runInCoopV2Runtime(() => this.endAfterCoopLearnMoveDecision());
    }
  }

  /**
   * Co-op AUTHORITATIVE dispatch (#633 BUG3+5). The HOST is the sole battle engine; the GUEST is a pure
   * renderer parked in CoopReplayTurnPhase whose own engine never produced this LearnMovePhase from a
   * level-up (only the Shroom modifier-apply queues one on the guest). So:
   *  - GUEST: end immediately (NO menu). The single renderer is the persistent-listener-spawned
   *    {@linkcode CoopReplayLearnMovePhase} (wireCoopLearnMoveForward), so the picker opens EXACTLY once
   *    per learn - the Shroom-queued guest LearnMovePhase must NOT also render (double-render guard).
   *  - HOST + empty move slot: auto-learn directly (deterministic), exactly like solo - no forward.
   *  - HOST + HOST-owned full moveset: open the real interactive picker (the host owns the mon + drives).
   *  - HOST + GUEST-owned full moveset: forward the prompt to the guest and await its pick with a finite
   *    fallback ({@linkcode coopHostForwardLearnMove}).
   */
  private coopAuthoritativeLearnMove(currentMoveset: ReturnType<Pokemon["getMoveset"]>, move: Move, pokemon: Pokemon) {
    // The normal phase path binds in start(). Keep this guard here because existing reward-continuation
    // adapters invoke this dispatch directly; they still must capture the exact runtime before opening UI.
    if (!this.bindCoopAuthoritativeRuntime()) {
      return;
    }
    if (this.coopLocalRole === "guest") {
      // #835 cross-ownership softlock: when a shop-continuation reward (TM Case / Learner's Shroom /
      // Memory Mushroom) is bought - by EITHER player - for a GUEST-owned mon whose moveset is FULL, the
      // "which move to forget" pick belongs to the GUEST (the mon's owner). The guest ALSO has this real
      // LearnMovePhase (queued by the reward apply on the owner/watcher shop axis, which applies on BOTH
      // clients). Pre-#835 the guest branch immediately removed the continuation copy + advanced the
      // counter + ended, and the guest's picker came only from a DETACHED overlay (#787
      // openCoopLearnMovePickerInline via wireCoopLearnMoveForward) that no phase kept alive - so a
      // following setMode tore it off screen before the human picked, the guest never relayed a
      // forget-index, and the host's forwarded await (coopHostForwardLearnMove) stranded on the read-only
      // picker for the full 20-min fallback (the reported "the other person stays in the selection
      // screen"). Fix: render the picker HERE, from this queue-protected phase, and DEFER the copy-removal
      // + advance until the pick settles - symmetric to the host's coopHostForwardLearnMove.
      const monOwner = (pokemon as { coopOwner?: CoopRole }).coopOwner ?? "host";
      const movesetFull =
        typeof pokemon?.getMaxMoveCount === "function" && currentMoveset.length >= pokemon.getMaxMoveCount();
      if (monOwner === "guest" && movesetFull) {
        this.coopGuestForwardOwnedLearnMove(move, pokemon);
        return;
      }
      // #873 cross-ownership DROPPED-LEARN: when a reward-shop TM / TM Case / Learner's Shroom / free
      // Memory Mushroom is bought - by EITHER player - for a GUEST-owned mon whose moveset has an EMPTY
      // slot, the learn is a DETERMINISTIC auto-learn (no forget-picker, no human choice). The reward
      // apply queues this real LearnMovePhase on BOTH clients; the HOST auto-learns onto its copy of the
      // merged party (the empty-slot branch below), but pre-#873 the guest branch treated its OWN
      // LearnMovePhase as a pure-renderer no-op and ended WITHOUT learning - so the move landed only on
      // the host and the reporting guest (the mon's owner) never saw it ("partner picked a TM for me
      // with Surf but it did not appear in my moveset"). Nothing heals it: a BENCH mon's moveset is
      // hashed NOWHERE (the per-turn checksum hashes ON-FIELD moves only; the session-save digest
      // excludes the full party PokemonData), so no resync ever detects or reconciles the divergence.
      // Fix: the mon OWNER applies its own deterministic empty-slot learn HERE, symmetric to the host -
      // the recipient-drives application (#800/#831). learnMove() runs the SAME #698 continuation cleanup
      // (TM / free-Memory tryRemovePhase("SelectModifierPhase") + advance) the no-op branch below does,
      // so this fully supersedes it for the guest-owned empty-slot case. There is NO double-render here:
      // the persistent CoopReplayLearnMovePhase listener only spawns on a host `learnMoveForward`, which
      // the host sends ONLY for a FULL guest-owned moveset (coopHostForwardLearnMove) - never here.
      if (monOwner === "guest" && !movesetFull) {
        this.learnMove(currentMoveset.length, move, pokemon);
        return;
      }
      // #875 cross-ownership DROPPED-LEARN, HOST-OWNED MIRROR: the SYMMETRIC counterpart of the #873 case
      // above. When a reward-shop TM / TM Case / Learner's Shroom / free Memory Mushroom is bought - by
      // EITHER player - for a HOST-owned mon whose moveset has an EMPTY slot, the learn is a DETERMINISTIC
      // auto-learn (no forget-picker, no human choice). The reward apply queues this real LearnMovePhase on
      // BOTH clients; the HOST auto-learns onto its authoritative copy (the empty-slot branch below), but
      // pre-#875 the guest branch treated its LearnMovePhase as a pure-renderer no-op and ended WITHOUT
      // learning - so the move landed on the host's copy while the guest's MIRROR of the host-owned mon
      // never learned it (#873 fixed only the guest-OWNED recipient case). A BENCH mon's moveset is hashed
      // NOWHERE by the base per-turn checksum (ON-FIELD moves only) and the session-save digest excludes the
      // full party PokemonData, so the divergence is INVISIBLE to the checksum (until #875's benchMoves
      // digest); the guest's mirror only re-converged opportunistically at the next per-turn authoritative
      // state apply. Fix: the guest applies the SAME deterministic empty-slot learn onto its mirror HERE, so
      // both engines' copies know the move IMMEDIATELY - the recipient-drives application (#800/#831/#873)
      // extended from the mon's OWNER to its watcher MIRROR. learnMove() runs the SAME #698 continuation
      // cleanup (TM / free-Memory tryRemovePhase("SelectModifierPhase") + advance) the no-op branch below
      // does, so it fully supersedes it for the host-owned empty-slot case. There is NO double-render: the
      // persistent CoopReplayLearnMovePhase listener only spawns on a host `learnMoveForward`, which the host
      // sends ONLY for a FULL GUEST-owned moveset (coopHostForwardLearnMove) - never for a host-owned mon.
      // The FULL-moveset host-owned case (host drives an interactive forget-picker; the forget slot is the
      // host human's non-deterministic choice) is NOT mirrored here - it stays a no-op end and re-converges
      // via the per-turn authoritative-state apply + the new benchMoves checksum (which now DETECTS it).
      if (monOwner === "host" && !movesetFull) {
        this.learnMove(currentMoveset.length, move, pokemon);
        return;
      }
      // Authority V2 host-owned full-moveset prompt: retain THIS real guest phase until the
      // host's immutable decision arrives. The old no-op path ended here, immediately released
      // the reward continuation and let NewBattlePhase / NextEncounterPhase advance the guest to
      // wave N+1 while the host was still on wave N's learn-move CONFIRM. The later replay picker
      // could visually override that parked next-wave phase, but its enemy-party timeout kept
      // running underneath and the two state digests were already different. Claiming the forward
      // slot before the retained prompt arrives makes wireCoopLearnMoveForward install that exact
      // operation onto this phase instead of spawning a second replay phase.
      if (monOwner === "host" && movesetFull && isCoopLearnMoveAuthorityV2Active(this.coopOperationBinding)) {
        const presentationWasStaged = this.coopV2ControlOperationId != null;
        if (!presentationWasStaged && !markCoopLearnMoveForwardInFlight(this.partyMemberIndex)) {
          failCoopSharedSession(
            `Host-owned learn-move watcher for slot ${this.partyMemberIndex} collided with another live picker`,
          );
          return;
        }
        this.coopAwaitingHostOwnedPresentation = true;
        coopLog("learnmove", "guest retains wave-local LearnMovePhase for host-owned V2 decision", {
          slot: this.partyMemberIndex,
          moveId: this.moveId,
          presentationWasStaged,
        });
        if (presentationWasStaged && !this.coopHostOwnedWatcherStarted) {
          this.coopHostOwnedWatcherStarted = true;
          void this.coopWatchHostOwnedV2Decision(move, pokemon);
        }
        return;
      }
      // #698 stale-shop softlock: a TM Case / Memory-Mushroom (cost=-1) reward queues a back-out
      // "continuation" SelectModifierPhase copy alongside this LearnMovePhase (see
      // SelectModifierPhase.applyModifier queuesContinuation). On the HOST the real learnMove() deletes
      // that copy via tryRemovePhase("SelectModifierPhase"); the guest's no-op branch below never runs
      // learnMove(), so the copy would orphan -> the watcher re-enters a reward shop the owner already
      // left and hangs (20-min await), which also blocks the resync that should rescue it. Mirror the
      // host's exact tryRemovePhase conditions (learn-move-phase learnMove: TM, or MEMORY with cost=-1)
      // so the guest's phase queue converges. Gated inside the authoritative-guest branch -> solo / host
      // / lockstep / hotseat are byte-identical (they never enter here). This path is the EMPTY-slot
      // auto-learn (no picker) or a HOST-owned mon (the host drives its own picker via replaceMoveCheck),
      // so the guest takes no interactive action and the immediate cleanup is correct.
      // #789-class (probe-verified for capsules): removing the continuation copy IS the commit
      // signal for a continuation-class reward - the shop deliberately skipped its advance, so
      // advance HERE or the alternation rotation stalls on the same owner. From-pinned to the
      // live counter, so a double-fire (or the partner's broadcast landing first) is a no-op.
      if (
        (this.learnMoveType === LearnMoveType.TM || (this.learnMoveType === LearnMoveType.MEMORY && this.cost === -1))
        && globalScene.phaseManager.tryRemovePhase("SelectModifierPhase")
      ) {
        advanceCoopInteractionForContinuation(this.coopInteractionCounter?.() ?? -1);
      }
      // Pure renderer: for the EMPTY-slot / host-owned-mon case the persistent listener's
      // CoopReplayLearnMovePhase (level-up path) or the host's own picker is the sole renderer.
      // Ending here (no menu) is the double-render guard for the Shroom-queued guest LearnMovePhase.
      coopLog("learnmove", "guest authoritative LearnMovePhase no-op end (single renderer is the listener)", {
        slot: this.partyMemberIndex,
        moveId: this.moveId,
      });
      this.end();
      return;
    }
    // HOST from here on (host or solo-spoof drives the engine).
    if (currentMoveset.length < pokemon.getMaxMoveCount()) {
      // Empty slot auto-learn is deterministic - no human pick, so no forward needed.
      this.learnMove(currentMoveset.length, move, pokemon);
      return;
    }
    const owner = (pokemon as { coopOwner?: CoopRole }).coopOwner ?? "host";
    if (owner === "guest") {
      // The mon belongs to the partner: forward the prompt + await their pick (finite fallback).
      void this.coopHostForwardLearnMove(move, pokemon);
      return;
    }
    // Host-owned mon: the host drives the real interactive picker itself.
    if (!this.prepareCoopHostLearnMovePresentation(pokemon)) {
      return;
    }
    this.replaceMoveCheck(move, pokemon);
  }

  /**
   * Guest-side watcher for a host-owned Authority V2 prompt.
   *
   * Unlike the detached replay fallback, this runs inside the guest's already-queued
   * LearnMovePhase. Keeping that phase current preserves the authoritative wave/turn while
   * the host human decides, and defers the reward continuation until the exact result has
   * applied. The immutable result mutates the guest copy before its cosmetic relay carrier
   * is materialized; this method only proves the matching result and releases the phase.
   */
  private async coopWatchHostOwnedV2Decision(move: Move, pokemon: Pokemon): Promise<void> {
    const binding = this.coopOperationBinding;
    const presentationOperationId = this.coopV2ControlOperationId;
    if (binding == null || presentationOperationId == null) {
      clearCoopLearnMoveForwardInFlight(this.partyMemberIndex);
      failCoopSharedSession(`Host-owned learn-move watcher for slot ${this.partyMemberIndex} lost its V2 binding`);
      return;
    }

    await globalScene.ui.setModeWithoutClear(UiMode.SUMMARY, pokemon, SummaryUiMode.LEARN_MOVE, move, () => {
      /* watcher: the immutable V2 result is the sole close authority */
    });
    getCoopUiMirror()?.beginSession("watcher", UiMode.SUMMARY, COOP_LEARN_MOVE_SEQ);
    notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime);
    // Authority V2's exact committed-result consumer closes this phase after applying the complete state
    // and validating its typed successor. The legacy 20-minute relay FIFO has no release authority here.
  }

  /** Remove a successful teach's back-out copy before shifting; V2 rotates only after terminal proof. */
  private prepareCoopV2LearnMoveContinuation(
    forgetSlot: number,
    maxMoveCount: number,
  ): {
    readonly removed: boolean;
    readonly interactionCounter: number;
  } {
    const learned = forgetSlot >= 0 && forgetSlot < maxMoveCount;
    return {
      removed:
        learned
        && (this.learnMoveType === LearnMoveType.TM
          || (this.learnMoveType === LearnMoveType.MEMORY && this.cost === -1))
        && globalScene.phaseManager.tryRemovePhase("SelectModifierPhase"),
      interactionCounter: this.coopInteractionCounter?.() ?? -1,
    };
  }

  /**
   * Close this queue-owned picker only from its exact immutable V2 decision.
   *
   * The runtime invokes this after the INTERACTION_COMMIT passed identity/payload validation, its complete
   * authoritative state was installed, and its AWAIT_SUCCESSOR claim was registered. A raw relay result,
   * stale operation, superseded phase, or wrong runtime cannot release progression.
   */
  public settleCoopV2CommittedLearnMoveResult(
    operationId: string,
    partySlot: number,
    moveId: number,
    forgetSlot: number,
    maxMoveCount: number,
    ownerSeatId: number,
    runtime: CoopRuntime,
  ): boolean {
    const expectedOperationId =
      this.coopV2ControlOperationId == null ? null : coopLearnMoveDecisionOperationId(this.coopV2ControlOperationId);
    const pokemon = this.getPokemon();
    const monOwner = (pokemon as { coopOwner?: CoopRole }).coopOwner ?? "host";
    const guestOwner = monOwner === "guest";
    if (
      this.coopCommittedV2ResultSettled
      || runtime !== this.coopOwningRuntime
      || getCoopRuntime() !== runtime
      || globalScene.phaseManager.getCurrentPhase() !== this
      || !isCoopLearnMoveAuthorityV2Active(this.coopOperationBinding)
      || operationId !== expectedOperationId
      || partySlot !== this.partyMemberIndex
      || moveId !== this.moveId
      || maxMoveCount !== pokemon.getMaxMoveCount()
      || ownerSeatId !== coopSeatOfRole(monOwner)
      || (guestOwner
        ? this.coopAwaitingAuthorityDecisionOperationId !== operationId || this.coopSubmittedV2ForgetSlot !== forgetSlot
        : !this.coopAwaitingHostOwnedPresentation || this.coopAwaitingAuthorityDecisionOperationId != null)
    ) {
      return false;
    }
    this.coopCommittedV2ResultSettled = true;
    this.coopAwaitingAuthorityDecisionOperationId = null;
    this.coopSubmittedV2ForgetSlot = null;
    this.coopAwaitingHostOwnedPresentation = false;
    const continuation = this.prepareCoopV2LearnMoveContinuation(forgetSlot, maxMoveCount);
    coopLog("v2-proposal", `committed learn-move result ${operationId} applied; closing exact queued picker`);
    const scene = globalScene;
    // The immutable result is being applied in this phase's exact runtime/scene call stack. Waiting for a
    // fade promise here creates a second, ambient-runtime continuation after the replica projector has
    // returned `materialDeferred`; under real two-browser delivery that tail can remain queued forever
    // while the authority enters the next wave. Retire only the still-current SUMMARY presentation and
    // complete the scheduler edge synchronously, just like destructive form-change presentation release.
    scene.ui.retirePresentationMode(UiMode.SUMMARY, this.messageMode);
    getCoopUiMirror()?.endSession();
    clearCoopLearnMoveForwardInFlight(this.partyMemberIndex);
    super.end();
    if (scene.phaseManager.getCurrentPhase() === this) {
      failCoopSharedSession(`Committed learn-move result ${operationId} did not close its queued phase`);
      return true;
    }
    if (!settleCoopV2InteractionOperation(operationId, runtime)) {
      failCoopSharedSession(`Committed learn-move result ${operationId} could not prove its queued terminal`);
      return true;
    }
    if (continuation.removed) {
      runtime.controller.advanceInteractionFromAuthoritativeCommit(continuation.interactionCounter);
    }
    return true;
  }

  /**
   * Co-op AUTHORITATIVE HOST (#633 BUG3+5): forward a GUEST-owned mon's move-forget prompt to the guest
   * (the human who owns the mon) on the disjoint `9_100_000 + partySlot` channel, render the picker
   * READ-ONLY locally so the host watches the partner's live cursor, then AWAIT the guest's chosen
   * forget-slot with a FINITE timeout. On null (timeout / disconnect / superseded) the host applies
   * "did not learn" (keeps current moves) and ends - it can NEVER hang. If the relay is missing it
   * degrades to the interactive host-drives picker (no await), still never a hang.
   */
  private async coopHostForwardLearnMove(move: Move, pokemon: Pokemon): Promise<void> {
    const relay = this.coopRelay;
    if (relay == null) {
      // Degraded but safe: no live relay -> the host drives the interactive picker itself (no await).
      this.replaceMoveCheck(move, pokemon);
      return;
    }
    const slot = this.partyMemberIndex;
    const seq = COOP_LEARN_MOVE_FWD_SEQ_BASE + slot;
    const maxMoveCount = pokemon.getMaxMoveCount();
    coopLog("learnmove", "host forwards guest-owned move-learn prompt", {
      slot,
      seq,
      moveId: this.moveId,
      maxMoveCount,
    });
    const wave = this.coopSourceWave;
    const turn = this.coopSourceTurn;
    const operationBinding = this.coopOperationBinding;
    this.coopNestedReturnPlan ??= captureCoopNestedInteractionReturnPlan(this.coopInteractionCounter?.());
    const presentationOperationId =
      operationBinding == null
        ? null
        : sendCoopLearnMovePromptWithOperationId(
            relay,
            {
              type: "prompt",
              partySlot: slot,
              moveId: this.moveId,
              maxMoveCount,
              ...(this.coopNestedReturnPlan == null ? {} : { returnPlan: structuredClone(this.coopNestedReturnPlan) }),
            },
            { localRole: "host", wave, turn },
            operationBinding,
          );
    if (presentationOperationId == null) {
      failCoopSharedSession(`Learn-move prompt for slot ${slot} could not enter durable authority`);
      return;
    }
    this.coopV2ControlOperationId = presentationOperationId;
    const mirror = getCoopUiMirror();
    // Render the picker READ-ONLY (no-op callback: the outcome is the relayed pick, never this
    // callback) and mirror the GUEST's live cursor so the host watches the partner choose.
    await globalScene.ui.setModeWithoutClear(UiMode.SUMMARY, pokemon, SummaryUiMode.LEARN_MOVE, move, () => {});
    mirror?.beginSession("watcher", UiMode.SUMMARY, COOP_LEARN_MOVE_SEQ);
    notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime);

    const res = await relay.awaitInteractionChoice(seq, COOP_LEARN_MOVE_FWD_WAIT_MS, COOP_LEARN_MOVE_CHOICE_KINDS);
    mirror?.endSession();
    const expectedDecisionOperationId = coopLearnMoveDecisionOperationId(presentationOperationId);
    if (
      isCoopLearnMoveAuthorityV2Active(operationBinding)
      && (expectedDecisionOperationId == null || res?.operationId !== expectedDecisionOperationId)
    ) {
      failCoopSharedSession(`Learn-move decision for slot ${slot} did not match its exact V2 presentation`);
      return;
    }
    if (res == null) {
      coopWarn("learnmove", "guest forward pick null (timeout/disconnect); keeping current moves", { slot, seq });
    }
    // null -> getMaxMoveCount() sentinel -> applyForgetResult keeps current moves + ends (no hang).
    const forgetSlot = res?.choice ?? maxMoveCount;
    if (isCoopLearnMoveAuthorityV2Active(operationBinding)) {
      if (!this.prepareCoopV2LearnMoveDecision(forgetSlot, "guest")) {
        return;
      }
    } else if (
      !commitCoopLearnMoveDecision(
        {
          payload: {
            type: "decision",
            partySlot: slot,
            moveId: this.moveId,
            forgetSlot,
            maxMoveCount,
            allowNextWaveStart: false,
          },
          ownerRole: "guest",
          localRole: "host",
          wave,
          turn,
        },
        operationBinding,
      )
    ) {
      failCoopSharedSession(`Learn-move decision for slot ${slot} could not enter durable authority`);
      return;
    }
    await this.applyForgetResult(forgetSlot, move, pokemon);
  }

  /**
   * Co-op AUTHORITATIVE GUEST (#835): the guest OWNS this full-moveset mon, so the "which move to forget"
   * pick is the GUEST's - but the actual forget is applied HOST-authoritatively. This runs when a
   * shop-continuation reward (TM Case / Learner's Shroom / free Memory Mushroom) queued a real guest
   * {@linkcode LearnMovePhase} on a guest-owned mon (the reward apply runs on BOTH clients). It renders
   * the interactive forget-picker from THIS queue-protected phase (not the detached #787 overlay, which
   * a following setMode could tear off), relays the human's chosen slot to the host on the disjoint
   * `9_100_000 + partySlot` channel (the SAME channel the host's {@linkcode coopHostForwardLearnMove}
   * awaits), and only THEN performs the deferred continuation cleanup (remove the back-out copy + advance
   * the alternation). So the host's forwarded await resolves the instant the guest picks and BOTH screens
   * dismiss together - no orphaned overlay, no 20-min strand.
   *
   * It is the SOLE renderer for this learn: the in-flight mark (set synchronously, before the host's
   * ordered `learnMoveForward` for this slot is processed) makes {@linkcode wireCoopLearnMoveForward}
   * short-circuit its duplicate listener open. The picker resolves on LOCAL human input / B-cancel, so it
   * can never hang; if the relay is missing it degrades to the immediate cleanup below (still no hang).
   */
  private coopGuestForwardOwnedLearnMove(move: Move, pokemon: Pokemon): void {
    const slot = this.partyMemberIndex;
    // Claim the slot BEFORE any await so the ordered `learnMoveForward` the host is about to send finds
    // the guard SET and does not also open the detached overlay (double-render guard).
    markCoopLearnMoveForwardInFlight(slot);
    const seq = COOP_LEARN_MOVE_FWD_SEQ_BASE + slot;
    const relay = this.coopRelay;
    const operationBinding = this.coopOperationBinding;
    const mirror = getCoopUiMirror();
    coopLog("learnmove", "guest OWNS this full-moveset mon -> renders the forget-picker itself (#835)", {
      slot,
      moveId: this.moveId,
      seq,
    });
    let settled = false;
    const finish = (moveIndex: number): void => {
      if (settled) {
        return;
      }
      settled = true;
      // Relay the human's forget-slot to the host (the sole engine); it applies the forget + learns.
      coopLog("learnmove", "guest relays owned-mon forget-pick (#835)", { seq, moveIndex });
      const payload = {
        type: "decision" as const,
        partySlot: slot,
        moveId: this.moveId,
        forgetSlot: moveIndex,
        maxMoveCount: pokemon.getMaxMoveCount(),
        allowNextWaveStart: false,
      };
      const decisionOperationId =
        this.coopV2ControlOperationId == null ? null : coopLearnMoveDecisionOperationId(this.coopV2ControlOperationId);
      const awaitsAuthoritativeResult = isCoopLearnMoveAuthorityV2Active(operationBinding);
      if (awaitsAuthoritativeResult && decisionOperationId == null) {
        failCoopSharedSession(`Guest learn-move picker for slot ${slot} lost its exact V2 result address`);
        return;
      }
      if (awaitsAuthoritativeResult) {
        this.coopAwaitingAuthorityDecisionOperationId = decisionOperationId;
        this.coopSubmittedV2ForgetSlot = moveIndex;
      }
      relay?.sendInteractionChoice(seq, "learnMove", moveIndex, undefined, undefined, decisionOperationId ?? undefined);
      armCoopLearnMoveIntentResend(
        {
          payload,
          wave: this.coopSourceWave,
          turn: this.coopSourceTurn,
          resend: () =>
            relay?.sendInteractionChoice(
              seq,
              "learnMove",
              moveIndex,
              undefined,
              undefined,
              decisionOperationId ?? undefined,
            ),
        },
        operationBinding,
      );
      if (awaitsAuthoritativeResult) {
        coopLog("v2-proposal", `parked guest learn-move phase for committed result id=${decisionOperationId}`);
        return;
      }
      mirror?.endSession();
      clearCoopLearnMoveForwardInFlight(slot);
      // DEFERRED continuation cleanup: now that the pick is committed, remove the back-out SelectModifier
      // copy + advance the alternation (the same commit the immediate no-op path does, but AFTER the pick
      // instead of before it - so the picker overlay lived long enough for the human to use it).
      if (
        (this.learnMoveType === LearnMoveType.TM || (this.learnMoveType === LearnMoveType.MEMORY && this.cost === -1))
        && globalScene.phaseManager.tryRemovePhase("SelectModifierPhase")
      ) {
        advanceCoopInteractionForContinuation(this.coopInteractionCounter?.() ?? -1);
      }
      void globalScene.ui.setMode(this.messageMode).then(() => this.end());
    };
    if (relay == null || operationBinding == null) {
      clearCoopLearnMoveForwardInFlight(slot);
      failCoopSharedSession(`Guest-owned learn-move picker for slot ${slot} lost its runtime binding`);
      return;
    }
    // Render the REAL interactive move-forget picker (the shared #563 screen). A cancel is not yet a
    // mechanical decision: preserve the normal stop-teaching confirmation on the owning guest, and only
    // propose the decline after that human confirms it. End the cursor mirror before opening CONFIRM so
    // those guest-only presentation buttons cannot release a host-side watcher message.
    const openPicker = (): void => {
      void globalScene.ui
        .setModeWithoutClear(UiMode.SUMMARY, pokemon, SummaryUiMode.LEARN_MOVE, move, (moveIndex: number) => {
          if (moveIndex !== pokemon.getMaxMoveCount()) {
            finish(moveIndex);
            return;
          }
          mirror?.endSession();
          void this.runInCoopV2Runtime(async () => {
            await globalScene.ui.setMode(this.messageMode);
            await globalScene.ui.showTextPromise(
              i18next.t("battle:learnMoveStopTeaching", { moveName: move.name }),
              undefined,
              false,
            );
            await globalScene.ui.setModeWithoutClear(
              UiMode.CONFIRM,
              () => {
                globalScene.ui.setMode(this.messageMode);
                finish(pokemon.getMaxMoveCount());
              },
              () => {
                globalScene.ui.setMode(this.messageMode);
                openPicker();
              },
            );
            notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime);
          }).catch(() => {
            failCoopSharedSession(`Guest learn-move decline for slot ${slot} lost its exact V2 phase`);
          });
        })
        .then(() => {
          mirror?.beginSession("owner", UiMode.SUMMARY, COOP_LEARN_MOVE_SEQ);
          notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime);
        });
    };
    openPicker();
  }

  /**
   * ER Omniform (#partner-eevee): a taught move (TM Case, Learner's Shroom, Memory
   * Mushroom, relearner - anything that routes through this phase) opens the SAME
   * existing ER batch level-up panel with this ONE move offered, so the player
   * assigns it PER evolution via the strip (converging every teach path on the one
   * panel the game already has). The BASE form learns through `mon.moveset`; each
   * non-base evolution learns into its own stored moveset via `learnMoveForEvolution`
   * (the panel routes both). Solo-only + gated on `isErOmniformMon`, so non-Omniform
   * + co-op are byte-identical. On a panel-open failure it degrades to the vanilla
   * per-move learn flow so nothing softlocks.
   */
  private omniformLearnMove(pokemon: Pokemon, move: Move): void {
    const returnMode =
      globalScene.ui.getHandler() instanceof EvolutionSceneUiHandler ? UiMode.EVOLUTION_SCENE : UiMode.MESSAGE;
    this.messageMode = returnMode;
    const snapshotMoveset = [...pokemon.moveset];
    const snapshotSummon = pokemon.summonData?.moveset ? [...pokemon.summonData.moveset] : null;
    const learnedIds: MoveId[] = [];
    let learnedThisPanel = false;
    let finished = false;
    const deps: LearnMoveBatchDeps = {
      pokemon,
      learnableIds: [this.moveId],
      omniform: true,
      // BASE-form learn: the vanilla `mon.moveset` write (silent, panel-driven).
      assign: (moveId, slotIndex) => {
        pokemon.setMove(slotIndex, moveId);
        erRecordAchievementLearnMove(pokemon, moveId);
        learnedIds.push(moveId);
        initMoveAnim(moveId).then(() => loadMoveAnimAssets([moveId], true));
      },
      revert: () => {
        pokemon.moveset.splice(0, pokemon.moveset.length, ...snapshotMoveset);
        if (snapshotSummon && pokemon.summonData?.moveset) {
          pokemon.summonData.moveset.splice(0, pokemon.summonData.moveset.length, ...snapshotSummon);
        }
        learnedIds.length = 0;
        learnedThisPanel = false;
      },
      // Fired on ANY committed teach (base or a non-base evolution).
      learnHook: () => {
        learnedThisPanel = true;
      },
      done: () => {
        if (finished) {
          return;
        }
        finished = true;
        // TM Case / free Memory Mushroom reward-shop continuation cleanup (#698),
        // mirroring learnMove - once, only if something was taught.
        if (learnedThisPanel) {
          if (this.learnMoveType === LearnMoveType.TM) {
            if (!pokemon.usedTMs) {
              pokemon.usedTMs = [];
            }
            pokemon.usedTMs.push(this.moveId);
            globalScene.phaseManager.tryRemovePhase("SelectModifierPhase");
          } else if (this.learnMoveType === LearnMoveType.MEMORY && this.cost === -1) {
            globalScene.phaseManager.tryRemovePhase("SelectModifierPhase");
          } else if (this.learnMoveType === LearnMoveType.MEMORY) {
            this.chargeMemoryCost();
          }
        }
        if (learnedIds.length > 0) {
          globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeMoveLearnedTrigger, true);
        }
        globalScene.ui.setMode(returnMode).then(() => this.end());
      },
      fallback: () => {
        if (finished) {
          return;
        }
        finished = true;
        // Panel failed - the known-good vanilla per-move flow (base form) so the run
        // never softlocks.
        const currentMoveset = pokemon.getMoveset(true);
        globalScene.ui.setMode(returnMode).then(() => {
          if (currentMoveset.length < pokemon.getMaxMoveCount()) {
            this.learnMove(currentMoveset.length, move, pokemon);
          } else {
            this.replaceMoveCheck(move, pokemon);
          }
        });
      },
    };
    try {
      globalScene.ui.setMode(UiMode.LEARN_MOVE_BATCH, deps);
    } catch (e) {
      console.error("[learn-move] omniform batch panel failed to open; per-move fallback", e);
      deps.fallback();
    }
  }

  /**
   * This displays a chain of messages (listed below) and asks if the user wishes to forget a move.
   *
   * > [Pokemon] wants to learn the move [MoveName]
   * > However, [Pokemon] already knows four moves.
   * > Should a move be forgotten and replaced with [MoveName]? --> `Mode.CONFIRM` -> Yes: Go to `this.forgetMoveProcess()`, No: Go to `this.rejectMoveAndEnd()`
   * @param move The Move to be learned
   * @param Pokemon The Pokemon learning the move
   */
  async replaceMoveCheck(move: Move, pokemon: Pokemon) {
    const learnMovePrompt = i18next.t("battle:learnMovePrompt", {
      pokemonName: getPokemonNameWithAffix(pokemon),
      moveName: move.name,
    });
    const moveLimitReached = i18next.t("battle:learnMoveLimitReached", {
      pokemonName: getPokemonNameWithAffix(pokemon),
    });
    const shouldReplaceQ = i18next.t("battle:learnMoveReplaceQuestion", {
      moveName: move.name,
    });
    const preQText = [learnMovePrompt, moveLimitReached].join("$");
    await this.runInCoopV2Runtime(() => globalScene.ui.showTextPromise(preQText));
    await this.runInCoopV2Runtime(() => globalScene.ui.showTextPromise(shouldReplaceQ, undefined, false));
    await this.runInCoopV2Runtime(() =>
      globalScene.ui.setModeWithoutClear(
        UiMode.CONFIRM,
        () => this.forgetMoveProcess(move, pokemon), // Yes
        () => {
          // No
          globalScene.ui.setMode(this.messageMode);
          this.rejectMoveAndEnd(move, pokemon);
        },
      ),
    );
    await this.runInCoopV2Runtime(() => notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime));
  }

  /**
   * This facilitates the process in which an old move is chosen to be forgotten.
   *
   * > Which move should be forgotten?
   *
   * The game then goes `Mode.SUMMARY` to select a move to be forgotten.
   * If a player does not select a move or chooses the new move (`moveIndex === 4`), the game goes to `this.rejectMoveAndEnd()`.
   * If an old move is selected, the function then passes the `moveIndex` to `this.learnMove()`
   * @param move The Move to be learned
   * @param Pokemon The Pokemon learning the move
   */
  async forgetMoveProcess(move: Move, pokemon: Pokemon) {
    await this.runInCoopV2Runtime(() => globalScene.ui.setMode(this.messageMode));
    await this.runInCoopV2Runtime(() =>
      globalScene.ui.showTextPromise(i18next.t("battle:learnMoveForgetQuestion"), undefined, true),
    );
    // Co-op (#633): if WE own this mon, drive the shared move-forget menu and relay each
    // cursor button so the partner's mirror moves live. Hard no-op in solo (mirror is null).
    if (this.coopLearnMoveRole(pokemon) === "owner") {
      getCoopUiMirror()?.beginSession("owner", UiMode.SUMMARY, COOP_LEARN_MOVE_SEQ);
    }
    await this.runInCoopV2Runtime(() =>
      globalScene.ui.setModeWithoutClear(
        UiMode.SUMMARY,
        pokemon,
        SummaryUiMode.LEARN_MOVE,
        move,
        (moveIndex: number) => {
          // Co-op (#633): selection made - stop mirroring our cursor (no-op in solo).
          getCoopUiMirror()?.endSession();
          // The summary returns the "new move" row index to signal rejection. That
          // row sits below the existing moves, so it equals the move cap (4, or 5
          // with ER's extra slot).
          if (moveIndex === pokemon.getMaxMoveCount()) {
            this.runInCoopV2Runtime(() => globalScene.ui.setMode(this.messageMode)).then(() =>
              this.runInCoopV2Runtime(() => this.rejectMoveAndEnd(move, pokemon)),
            );
            return;
          }
          const forgetSuccessText = i18next.t("battle:learnMoveForgetSuccess", {
            pokemonName: getPokemonNameWithAffix(pokemon),
            moveName: pokemon.moveset[moveIndex]!.getName(),
          });
          const fullText = [
            i18next.t("battle:countdownPoof"),
            forgetSuccessText,
            i18next.t("battle:learnMoveAnd"),
          ].join("$");
          // Co-op (#633): relay the owner's chosen forget-slot so the partner mirrors it.
          this.coopRelayLearnResult(moveIndex);
          // #record-replay (single-player): capture the learn-move RESULT (the forgotten moveset slot).
          // No-op unless recording / in co-op (the co-op relay above owns that path).
          recordSinglePlayerInteraction("learnMove", moveIndex);
          this.runInCoopV2Runtime(() => globalScene.ui.setMode(this.messageMode)).then(() =>
            this.runInCoopV2Runtime(() => this.learnMove(moveIndex, move, pokemon, fullText)),
          );
        },
      ),
    );
    await this.runInCoopV2Runtime(() => notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime));
  }

  /**
   * This asks the player if they wish to end the current move learning process.
   *
   * > Stop trying to teach [MoveName]? --> `Mode.CONFIRM` --> Yes: > [Pokemon] did not learn the move [MoveName], No: `this.replaceMoveCheck()`
   *
   * If the player wishes to not teach the Pokemon the move, it displays a message and ends the phase.
   * If the player reconsiders, it repeats the process for a Pokemon with a full moveset once again.
   * @param move The Move to be learned
   * @param Pokemon The Pokemon learning the move
   */
  async rejectMoveAndEnd(move: Move, pokemon: Pokemon) {
    await this.runInCoopV2Runtime(() =>
      globalScene.ui.showTextPromise(
        i18next.t("battle:learnMoveStopTeaching", { moveName: move.name }),
        undefined,
        false,
      ),
    );
    await this.runInCoopV2Runtime(() =>
      globalScene.ui.setModeWithoutClear(
        UiMode.CONFIRM,
        () => {
          globalScene.ui.setMode(this.messageMode);
          // Co-op (#633): relay "did not learn" (sentinel = the move cap) so the partner
          // mirrors the no-op and both leave the screen together.
          this.coopRelayLearnResult(pokemon.getMaxMoveCount());
          // #record-replay (single-player): capture the learn-move DECLINE (sentinel = the move cap).
          // No-op unless recording / in co-op (the co-op relay above owns that path).
          recordSinglePlayerInteraction("learnMove", pokemon.getMaxMoveCount());
          this.runInCoopV2Runtime(() =>
            globalScene.ui.showTextPromise(
              i18next.t("battle:learnMoveNotLearned", {
                pokemonName: getPokemonNameWithAffix(pokemon),
                moveName: move.name,
              }),
              undefined,
              true,
            ),
          ).then(() => this.runInCoopV2Runtime(() => this.endAfterCoopLearnMoveDecision()));
        },
        () => {
          globalScene.ui.setMode(this.messageMode);
          this.replaceMoveCheck(move, pokemon);
        },
      ),
    );
    await this.runInCoopV2Runtime(() => notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime));
  }

  /** Take the Memory Mushroom's price for a learned move. */
  private chargeMemoryCost(): void {
    if (!Overrides.WAIVE_ROLL_FEE_OVERRIDE) {
      globalScene.money -= this.cost;
      globalScene.updateMoneyText();
      globalScene.animateMoneyChanged(false);
    }
    globalScene.playSound("se/buy");
  }

  /** Apply only the mechanically authoritative portion of learning a move. */
  private applyLearnMoveMutation(index: number, pokemon: Pokemon): void {
    const v2DecisionOwnsContinuation =
      this.coopPendingV2Decision != null && isCoopLearnMoveAuthorityV2Active(this.coopOperationBinding);
    if (this.learnMoveType === LearnMoveType.TM) {
      if (!pokemon.usedTMs) {
        pokemon.usedTMs = [];
      }
      pokemon.usedTMs.push(this.moveId);
      // #789-class: the continuation-copy removal is the interaction commit (see the guest mirror
      // branch above) - advance the alternation or the rotation stalls after a committed TM.
      if (!v2DecisionOwnsContinuation && globalScene.phaseManager.tryRemovePhase("SelectModifierPhase")) {
        advanceCoopInteractionForContinuation(
          this.coopInteractionCounter?.() ?? getCoopController()?.interactionCounter() ?? -1,
        );
      }
    } else if (this.learnMoveType === LearnMoveType.MEMORY) {
      if (
        this.cost === -1
        && !v2DecisionOwnsContinuation
        && globalScene.phaseManager.tryRemovePhase("SelectModifierPhase")
      ) {
        advanceCoopInteractionForContinuation(
          this.coopInteractionCounter?.() ?? getCoopController()?.interactionCounter() ?? -1,
        );
      } else if (this.cost !== -1) {
        this.chargeMemoryCost();
      }
    }
    pokemon.setMove(index, this.moveId);
    erRecordAchievementLearnMove(pokemon, this.moveId);
    initMoveAnim(this.moveId).then(() => {
      loadMoveAnimAssets([this.moveId], true);
    });
  }

  /**
   * This teaches the Pokemon the new move and ends the phase.
   * When a Pokemon forgets a move and learns a new one, its 'Learn Move' message is significantly longer.
   *
   * Pokemon with a `moveset.length < 4`
   * > [Pokemon] learned [MoveName]
   *
   * Pokemon with a `moveset.length > 4`
   * > 1... 2... and 3... and Poof!
   * > [Pokemon] forgot how to use [MoveName]
   * > And...
   * > [Pokemon] learned [MoveName]!
   * @param move The Move to be learned
   * @param Pokemon The Pokemon learning the move
   */
  async learnMove(index: number, move: Move, pokemon: Pokemon, textMessage?: string) {
    this.applyLearnMoveMutation(index, pokemon);
    globalScene.ui.setMode(this.messageMode);
    const learnMoveText = i18next.t("battle:learnMove", {
      pokemonName: getPokemonNameWithAffix(pokemon),
      moveName: move.name,
    });
    if (textMessage) {
      await globalScene.ui.showTextPromise(textMessage);
    }
    globalScene.playSound("level_up_fanfare"); // Sound loaded into game as is
    globalScene.ui.showText(
      learnMoveText,
      null,
      () => {
        globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeMoveLearnedTrigger, true);
        this.endAfterCoopLearnMoveDecision();
      },
      this.messageMode === UiMode.EVOLUTION_SCENE ? 1000 : undefined,
      true,
    );
  }
}
