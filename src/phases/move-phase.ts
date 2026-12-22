import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { MOVE_COLOR } from "#app/constants/colors";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import Overrides from "#app/overrides";
import { PokemonPhase } from "#app/phases/pokemon-phase";
import { CommonBattleAnim } from "#data/battle-anims";
import { CenterOfAttentionTag, type EncoreTag } from "#data/battler-tags";
import { sleepingInBlocksMove } from "#data/elite-redux/abilities/fakemon-pitch-mechanics";
import { erLibraryRecordFoeMove } from "#data/elite-redux/abilities/library";
import { erOmniformOnMoveStart } from "#data/elite-redux/abilities/omniform";
import {
  ABILITY_STUDIO_RUNTIME_CAPABILITIES,
  abilityQuery,
  ENGINE_QUERY,
} from "#data/elite-redux/ability-studio/runtime-capabilities";
import { ScriptedPokemonMove } from "#data/elite-redux/archetypes/scripted-move-util";
import {
  formatConditionMessage,
  getCustomPrimaryStatusEntry,
  getCustomVolatileStatusEntry,
  resolveConditionCommonAnim,
} from "#data/elite-redux/condition-studio/condition-registry";
import {
  isCoopRecording,
  recordCoopEvent,
  withCoopMessageRecordingSuppressed,
} from "#data/elite-redux/coop/coop-turn-recorder";
import { consumeErEndlessMoveCost } from "#data/elite-redux/er-endless-rift-runtime";
import {
  setMoodyCoordinatorSpectralPower,
  spectralPowerByQueuedRelease,
} from "#data/elite-redux/moody/moody-coordinator-combat-state";
import {
  notifyMoodyFormationMoveAttempt,
  notifyMoodyFormationMoveResolved,
} from "#data/elite-redux/moody/moody-formation-game-adapter";
import {
  notifyMoodyRuntimeBeforeMove,
  notifyMoodyRuntimeMoveResolved,
} from "#data/elite-redux/moody/moody-runtime-field-engine";
import {
  getMoodyCoordinatorMoveSelection,
  notifyMoodyCoordinatorMoveResolved,
} from "#data/elite-redux/moody/moody-runtime-game-adapter";
import { canMoodyActWhileAsleep, getMoodyPpCost } from "#data/elite-redux/moody/moody-scene-adapter";
import { SpeciesFormChangePreMoveTrigger } from "#data/form-change-triggers";
import { getStatusEffectActivationText } from "#data/status-effect";
import { getTerrainBlockMessage } from "#data/terrain";
import { getWeatherBlockMessage } from "#data/weather";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagLapseType } from "#enums/battler-tag-lapse-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { ChallengeType } from "#enums/challenge-type";
import { CommonAnim } from "#enums/move-anims-common";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { MovePhaseTimingModifier } from "#enums/move-phase-timing-modifier";
import { MoveResult } from "#enums/move-result";
import { MoveTarget } from "#enums/move-target";
import { isIgnorePP, isIgnoreStatus, isReflected, isVirtual, MoveUseMode } from "#enums/move-use-mode";
import { PokemonType } from "#enums/pokemon-type";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { MoveUsedEvent } from "#events/battle-scene";
import type { Pokemon } from "#field/pokemon";
import { applyMoveAttrs } from "#moves/apply-attrs";
import { frenzyMissFunc, getMoveTargets } from "#moves/move-utils";
import { PokemonMove } from "#moves/pokemon-move";
import type { Move, PreUseInterruptAttr } from "#types/move-types";
import type { TurnMove } from "#types/turn-move";
import { applyChallenges } from "#utils/challenge-utils";
import { BooleanHolder, NumberHolder } from "#utils/common";
import { enumValueToKey } from "#utils/enums";
import { inSpeedOrder } from "#utils/speed-order-generator";
import { ValueHolder } from "#utils/value-holder";
import i18next from "i18next";

export class MovePhase extends PokemonPhase {
  public readonly phaseName = "MovePhase";
  protected _pokemon: Pokemon;
  public move: PokemonMove;
  protected _targets: BattlerIndex[];
  public readonly useMode: MoveUseMode;
  /**
   * The move's {@linkcode MovePhaseTimingModifier | timing modifier}.
   * @defaultValue {@linkcode MovePhaseTimingModifier.NORMAL}
   */
  public timingModifier: MovePhaseTimingModifier;
  private readonly spectralPower: number | undefined;
  /** Whether the current move should fail but still use PP. */
  protected failed = false;
  /** Whether the current move should fail and retain PP. */
  protected cancelled = false;
  private moodyCoordinatorReported = false;

  /** Flag set to `true` during {@linkcode checkFreeze} that indicates that the pokemon will thaw if it passes the failure conditions */
  private declare thaw?: boolean;

  /** The move history entry object that is pushed to the pokemon's move history
   *
   * @remarks
   * Can be edited _after_ being pushed to the history to adjust the result, targets, etc, for this move phase.
   */
  protected readonly moveHistoryEntry: TurnMove;

  public get pokemon(): Pokemon {
    return this._pokemon;
  }

  // TODO: Do we need public getters but only protected setters?
  protected set pokemon(pokemon: Pokemon) {
    this._pokemon = pokemon;
  }

  public get targets(): BattlerIndex[] {
    return this._targets;
  }

  protected set targets(targets: BattlerIndex[]) {
    this._targets = targets;
  }

  /**
   * Create a new MovePhase for using moves.
   * @param pokemon - The {@linkcode Pokemon} using the move
   * @param move - The {@linkcode PokemonMove} to use
   * @param useMode - The {@linkcode MoveUseMode} corresponding to this move's means of execution (usually `MoveUseMode.NORMAL`).
   * Not marked optional to ensure callers correctly pass on `useModes`.
   * @param timingModifier - (Default `MovePhaseTimingModifier.NORMAL`) The {@linkcode MovePhaseTimingModifier | timing modifier} of the move
   * @param spectralPower - Damage multiplier of a Moody echo; absent for every other move
   */
  constructor(
    pokemon: Pokemon,
    targets: BattlerIndex[],
    move: PokemonMove,
    useMode: MoveUseMode,
    timingModifier: MovePhaseTimingModifier = MovePhaseTimingModifier.NORMAL,
    spectralPower?: number,
  ) {
    super(pokemon.getBattlerIndex());

    this.pokemon = pokemon;
    this.targets = targets;
    this.move = move;
    this.useMode = useMode;
    this.timingModifier = timingModifier;
    this.spectralPower = spectralPower;
    this.moveHistoryEntry = {
      move: MoveId.NONE,
      targets,
      useMode,
    };
  }

  //#region Phase Start
  public start(): void {
    super.start();

    const user = this.pokemon;
    // Set here, not where the echo is queued: several echoes can be waiting for one Pokemon.
    setMoodyCoordinatorSpectralPower(user.id, this.spectralPower ?? 1);

    // Fallback - end phase early if the user is removed from the field or faints
    // before using a move.
    // TODO: Cancel the user's queued `MovePhase`s when they leave the field -
    // force switching a pokemon out and back in should not let them use a move
    if (!user.isActive(true)) {
      this.end();
      return;
    }

    const { useMode } = this;
    const ignoreStatus = isIgnoreStatus(useMode);
    const isFollowUp = useMode === MoveUseMode.FOLLOW_UP;

    console.log(
      `%cUser: ${user.name}`
        + `\nMove: ${MoveId[this.move.moveId]}`
        + `\nUse Mode: ${enumValueToKey(MoveUseMode, this.useMode)}`,
      `color:${MOVE_COLOR}`,
    );

    // Removing Glaive Rush's two flags happens before everything else
    user.removeTag(BattlerTagType.ALWAYS_GET_HIT);
    user.removeTag(BattlerTagType.RECEIVE_DOUBLE_DAMAGE);

    // Override the move being used if Encore was added to this Pokemon this turn.
    const encoreTag = user.getTag(BattlerTagType.ENCORE) as EncoreTag | undefined;
    const override = encoreTag?.tryOverrideMove(user);
    if (override) {
      [this.move, this.targets] = override;
    }

    const activeTargets = this.getActiveTargetPokemon();
    notifyMoodyFormationMoveAttempt(user, activeTargets, this.move.getMove(), this.useMode);
    notifyMoodyRuntimeBeforeMove(user, activeTargets[0], this.move.getMove());

    // For the purposes of payback and kin, the pokemon is considered to have acted
    // if it attempted to move at all.
    user.turnData.acted = true;

    if (!ignoreStatus) {
      this.firstFailureCheck();
      user.lapseTags(BattlerTagLapseType.PRE_MOVE);
      // At this point, called moves should be decided.
      // For now, this comment works as a placeholder until called moves are reworked
      // For correct alignment with mainline, this SHOULD go here, and this phase SHOULD rewrite its own move
    } else if (isFollowUp) {
      // Follow up moves need to make sure the called move passes a few of the conditions to continue
      this.followUpMoveFirstFailureCheck();
    }
    // If the first failure check did not pass, then the move is cancelled
    // Note: This only checks `cancelled`, as `failed` should NEVER be set by anything in the first failure check
    if (this.cancelled) {
      this.handlePreMoveFailures();
      this.end();
      return;
    }

    // If the first failure check passes (and this is not a sub-move) then thaw the user if its move will thaw it.
    if (!isFollowUp) {
      this.doThawCheck();
    }

    const pokemonMove = this.move;

    // Check move to see if arena.ignoreAbilities should be true.
    if (
      pokemonMove.getMove().doesFlagEffectApply({
        flag: MoveFlags.IGNORE_ABILITIES,
        user,
        isFollowUp: isVirtual(useMode), // Sunsteel strike and co. don't work when called indirectly
      })
    ) {
      globalScene.arena.setIgnoreAbilities(true, user.getBattlerIndex());
    }

    // At this point, move's type changing and multi-target effects *should* be applied
    // Pokerogue's current implementation applies these effects during the move effect phase
    // as there is not (yet) a notion of a move-in-flight for determinations to occur

    this.resolveRedirectTarget();
    this.resolveCounterAttackTarget();

    // If this is the *release* turn of the charge move, PP is not deducted
    const move = this.move.getMove();

    const isChargingMove = move.isChargingMove();
    /** Indicates this is the charging turn of the move */
    const charging = isChargingMove && !user.getTag(BattlerTagType.CHARGING);
    /** Indicates this is the release turn of the move */
    const releasing = isChargingMove && !charging;

    // A faster battler may remove every queued target before this phase starts.
    // Resolve that edge before committing PP; otherwise the move both failed and
    // consumed PP, and empty-side effects could enter their no-target path.
    if (this.getActiveTargetPokemon().length === 0 && this.resolveFinalPreMoveCancellationChecks(false)) {
      this.end();
      return;
    }

    // Charging moves consume PP when they begin charging, *not* when they release
    if (!releasing) {
      this.usePP();
    }

    if (!isFollowUp) {
      // Gorilla tactics lock in (and choice items if they are ever added)
      // Stance Change form change
      // Struggle's "There are no more moves it can use" message

      globalScene.triggerPokemonFormChange(user, SpeciesFormChangePreMoveTrigger);
      // ER Omniform (5929): adaptive mega-style transform driven by the move's
      // type, applied BEFORE the move resolves so its stats + speed order are
      // re-evaluated mid-turn.
      erOmniformOnMoveStart(user, move);
      // TODO: apply gorilla tactics here instead of in the move effect phase
    }

    // ER Library (5928): record the FIRST move each opposing Pokemon genuinely
    // uses into any active opposing Library holder's library (status included).
    if (!isVirtual(useMode)) {
      erLibraryRecordFoeMove(user, move);
    }

    this.showMoveText();

    if (this.secondFailureCheck()) {
      this.handlePreMoveFailures();
      this.end();
      return;
    }

    // Update the battle's "last move" pointer unless we're currently mimicking a move or triggering Dancer.
    if (!move.hasAttr("CopyMoveAttr") && !isReflected(useMode)) {
      globalScene.currentBattle.lastMove = move.id;
    }

    // ER Snatch (289): if this is a snatchable self-targeting move and another Pokemon is
    // primed with Snatch, that Pokemon steals the move and performs it instead (checkSnatch
    // queues the theft and returns true), so the original user's move does not execute.
    if (!this.checkSnatch() && !this.resolveFinalPreMoveCancellationChecks()) {
      this.useMove(charging);
    }

    this.end();
  }

  //#endregion Phase Start

  //#region First Failure Check

  /**
   * Perform the first round of move failure checks, occurring before move usage text is displayed
   * and PP is deducted.
   * @returns Whether the move failed during the check
   * @remarks
   * Based on battle mechanics research conducted primarily by Smogon, checks happen in the following order (as of Gen 9):
   * 1. Sleep/Freeze
   * 2. Disobedience due to overleveled (not implemented in Pokerogue)
   * 3. Insufficient PP after being selected
   * 4. (Pokerogue specific) Moves disabled because they are not implemented / prevented from a challenge / somehow have no targets
   * 5. Sky battle (see {@linkcode https://github.com/pagefaultgames/pokerogue/pull/5983 | PR#5983})
   * 6. Truant
   * 7. Focus Punch's loss of focus
   * 8. Flinch
   * 9. Move was disabled after being selected
   * 10. Healing move with heal block
   * 11. Sound move with throat chop
   * 12. Failure due to gravity
   * 13. Move lock from choice items / gorilla tactics
   * 14. Failure from taunt
   * 15. Failure from imprison
   * 16. Failure from confusion
   * 17. Failure from paralysis
   * 18. Failure from infatuation
   */
  protected firstFailureCheck(): boolean {
    // A big if statement will handle the checks (that each have side effects!) in the correct order
    return (
      this.checkSleep()
      || this.checkSleepingIn()
      || this.checkBurnFatigue()
      || this.checkPP()
      || this.checkValidity()
      || this.checkTagCancel(BattlerTagType.TRUANT)
      || this.checkPreUseInterrupt()
      || this.checkTagCancel(BattlerTagType.FLINCHED)
      || this.checkTagCancel(BattlerTagType.DISABLED)
      || this.checkTagCancel(BattlerTagType.HEAL_BLOCK)
      || this.checkTagCancel(BattlerTagType.THROAT_CHOPPED)
      || this.checkGravity()
      || this.checkTagCancel(BattlerTagType.TAUNT)
      || this.checkTagCancel(BattlerTagType.IMPRISON)
      || this.checkTagCancel(BattlerTagType.CONFUSED)
      || this.checkPara()
      || this.checkCustomStatus()
      || this.checkTagCancel(BattlerTagType.INFATUATED)
    );
  }

  /**
   * Perform a subset of the checks done in {@linkcode firstFailureCheck}
   * for called moves.
   * @returns Whether the called move should fail
   *
   * @remarks
   * Based on smogon battle mechanics research, checks happen in the following order:
   * 1. Invalid move (skipped in pokerogue)
   * 2. Move prevented by heal block
   * 3. Move prevented by throat chop
   * 4. Gravity
   * 5. Sky Battle (See {@link https://github.com/pagefaultgames/pokerogue/pull/5983 | PR#5983})
   */
  protected followUpMoveFirstFailureCheck(): boolean {
    return (
      this.checkTagCancel(BattlerTagType.HEAL_BLOCK)
      || this.checkTagCancel(BattlerTagType.THROAT_CHOPPED)
      || this.checkGravity()
    );
  }

  /**
   * Handle the sleep check
   * @returns Whether the move was cancelled due to sleep
   */
  protected checkSleep(): boolean {
    const user = this.pokemon;
    if (user.status?.effect !== StatusEffect.SLEEP) {
      return false;
    }

    // For some reason, dancer will immediately wake its user from sleep when triggering
    if (this.useMode === MoveUseMode.INDIRECT) {
      user.resetStatus(false);
      return false;
    }

    user.status.incrementTurn();
    const turnsRemaining = new NumberHolder(user.status.sleepTurnsRemaining ?? 0);
    applyAbAttrs("ReduceStatusEffectDurationAbAttr", {
      pokemon: user,
      statusEffect: user.status.effect,
      duration: turnsRemaining,
    });

    user.status.sleepTurnsRemaining = turnsRemaining.value;
    if (user.status.sleepTurnsRemaining <= 0) {
      user.cureStatus(StatusEffect.SLEEP);
      // ER: fire any on-wake ability hook (e.g. Rude Awakening's once-per-battle
      // +1-all-stats + permanent sleep immunity) now that the holder has woken.
      applyAbAttrs("PostWakeUpAbAttr", { pokemon: user });
      return false;
    }

    const bypassSleepHolder = new BooleanHolder(false);
    applyMoveAttrs("BypassSleepAttr", this.pokemon, null, this.move.getMove(), bypassSleepHolder);
    bypassSleepHolder.value ||= canMoodyActWhileAsleep(this.pokemon, this.move.getMove());
    const cancel = !bypassSleepHolder.value;
    this.triggerStatus(StatusEffect.SLEEP, cancel);
    return cancel;
  }

  protected checkSleepingIn(): boolean {
    if (!sleepingInBlocksMove(this.pokemon, this.move.getMove())) {
      return false;
    }
    this.cancel();
    this.showFailedText();
    return true;
  }

  protected checkBurnFatigue(): boolean {
    const hasBurnFatigueAura = globalScene
      .getField(true)
      .some(
        holder =>
          !holder.isFainted()
          && holder.hasAbilityStudioCapability(ABILITY_STUDIO_RUNTIME_CAPABILITIES.BURN_FATIGUE_ACTION_FAILURE),
      );
    if (
      this.useMode === MoveUseMode.INDIRECT
      || this.pokemon.status?.effect !== StatusEffect.BURN
      || !hasBurnFatigueAura
      || this.pokemon.randBattleSeedInt(3) !== 0
    ) {
      return false;
    }
    this.cancel();
    globalScene.phaseManager.queueMessage(`${getPokemonNameWithAffix(this.pokemon)} is overcome by burn fatigue!`);
    return true;
  }

  /**
   * Handle the freeze status effect check
   *
   * @remarks
   * Responsible for the following
   * - Checking if the pokemon is frozen
   * - Checking if the pokemon will thaw from random chance, OR from a thawing move.
   *    Thawing from a freeze move is not applied until AFTER all other failure checks.
   * - Activating the freeze status effect (cancelling the move, playing the message, and displaying the animation)
   * @returns Whether the move was cancelled due to the pokemon being frozen
   */
  protected checkFreeze(): boolean {
    const pokemon = this.pokemon;
    if (pokemon.status?.effect !== StatusEffect.FREEZE) {
      return false;
    }

    // For some reason, dancer will immediately thaw its user
    if (this.useMode === MoveUseMode.INDIRECT) {
      pokemon.resetStatus(false);
      return false;
    }

    if (Overrides.STATUS_ACTIVATION_OVERRIDE) {
      return false;
    }

    // Check if the move will heal
    const move = this.move.getMove();
    if (
      move.findAttr(attr => attr.selfTarget && attr.is("HealStatusEffectAttr") && attr.isOfEffect(StatusEffect.FREEZE))
      && (move.id !== MoveId.BURN_UP || pokemon.isOfType(PokemonType.FIRE, true, true))
    ) {
      this.thaw = true;
      return false;
    }
    if (
      Overrides.STATUS_ACTIVATION_OVERRIDE === false
      || this.move
        .getMove()
        .findAttr(attr => attr.selfTarget && attr.is("HealStatusEffectAttr") && attr.isOfEffect(StatusEffect.FREEZE))
      || (!pokemon.randBattleSeedInt(5) && Overrides.STATUS_ACTIVATION_OVERRIDE !== true)
    ) {
      pokemon.cureStatus(StatusEffect.FREEZE);
      return false;
    }

    this.triggerStatus(StatusEffect.FREEZE);
    return true;
  }

  /**
   * Check if the move is usable based on PP
   * @returns Whether the move was cancelled due to insufficient PP
   */
  protected checkPP(): boolean {
    const move = this.move;
    if (move.getMove().pp !== -1 && !isIgnorePP(this.useMode) && move.ppUsed >= move.getMovePp()) {
      this.cancel();
      this.showFailedText();
      return true;
    }
    return false;
  }

  /**
   * Check if the move is valid and not in an error state
   *
   * @remarks
   * Checks occur in the following order
   * 1. Move is not implemented
   * 2. Move is somehow invalid (it is {@linkcode MoveId.NONE} or {@linkcode targets} is somehow empty)
   * 3. Move cannot be used by the player due to a challenge
   *
   * @returns Whether the move was cancelled due to being invalid
   */
  protected checkValidity(): boolean {
    const move = this.move;
    const moveId = move.moveId;
    const moveName = move.getName();
    let failedText: string | undefined;
    const usability = new BooleanHolder(false);
    if (moveName.endsWith(" (N)")) {
      failedText = i18next.t("battle:moveNotImplemented", { moveName: moveName.replace(" (N)", "") });
    } else if (moveId === MoveId.NONE || this.targets.length === 0) {
      this.cancel();

      const pokemonName = this.pokemon.name;
      const warningText =
        moveId === MoveId.NONE
          ? `${pokemonName} is attempting to use MoveId.NONE`
          : `${pokemonName} is attempting to use a move with no targets`;

      console.warn(warningText);

      return true;
    } else if (
      this.pokemon.isPlayer()
      && applyChallenges(ChallengeType.POKEMON_MOVE, moveId, usability) // check the value inside of usability after calling applyChallenges
      && !usability.value
    ) {
      failedText = i18next.t("battle:moveCannotUseChallenge", { moveName });
    } else if (getMoodyCoordinatorMoveSelection(this.pokemon, moveId).selectable) {
      return false;
    } else {
      failedText = `${moveName} is sealed by Negative Space!`;
    }

    this.cancel();
    this.showFailedText(failedText);
    return true;
  }

  /**
   * Trigger a specific `BattlerTag` to conditionally cancel move execution.
   * Used by the first failure check to trigger certain kinds of interruptions before others.
   * @param tagType - The `BattlerTagType` to trigger; will be lapsed with `BattlerTagLapseType.PRE_MOVE`
   * @returns Whether the move was cancelled due to a `BattlerTag` effect
   */
  private checkTagCancel(tag: BattlerTagType): boolean {
    this.pokemon.lapseTag(tag, BattlerTagLapseType.PRE_MOVE);
    if (this.cancelled && tag === BattlerTagType.FLINCHED) {
      this.pokemon.playHurtAnim?.(true);
    }
    return this.cancelled;
  }

  /**
   * Check cancellations from a move's pre-use condition.
   * @returns Whether the move was cancelled due to a pre-use condition.
   * @remarks
   * Currently only used for Focus Punch.
   * @see {@linkcode PreUseInterruptAttr}
   */
  private checkPreUseInterrupt(): boolean {
    const move = this.move.getMove();
    const user = this.pokemon;
    const target = this.getActiveTargetPokemon()[0];
    return move.getAttrs("PreUseInterruptAttr").some(attr => {
      attr.apply(user, target, move);
      if (this.cancelled) {
        return true;
      }
      return false;
    });
  }

  /**
   * Handle move failures due to Gravity.
   * @returns Whether the move was cancelled due to Gravity
   */
  private checkGravity(): boolean {
    const move = this.move.getMove();
    if (!globalScene.arena.hasActiveGravity() || !move.hasFlag(MoveFlags.GRAVITY)) {
      return false;
    }

    this.cancel();
    this.showFailedText(
      i18next.t("battle:moveDisabledGravity", {
        pokemonNameWithAffix: getPokemonNameWithAffix(this.pokemon),
        moveName: move.name,
      }),
    );
    return true;
  }

  /**
   * Handle checking and activating the user's Paralysis status condition.
   * @returns Whether the move was cancelled due to the user being fully paralyzed.
   * Returns `false` if `user` is not paralyzed
   */
  /** Check Condition Studio custom primary & volatile statuses for cure-on-roll or skip-turn chance. */
  private checkCustomStatus(): boolean {
    const user = this.pokemon;
    // 1. Custom primary status
    if (user.status) {
      const entry = getCustomPrimaryStatusEntry(user.status.effect);
      const cfg = entry?.blueprint.status;
      if (entry && cfg) {
        if ((cfg.cureOnRollChancePct ?? 0) > 0 && user.randBattleSeedInt(100) < cfg.cureOnRollChancePct!) {
          user.cureStatus(user.status.effect);
          return false;
        }
        if ((cfg.skipTurnChancePct ?? 0) > 0 && user.randBattleSeedInt(100) < cfg.skipTurnChancePct!) {
          const msg = formatConditionMessage(
            cfg.messages?.skip,
            `{{pokemon}} couldn't move because of ${entry.blueprint.name}!`,
            { pokemon: getPokemonNameWithAffix(user), name: entry.blueprint.name },
          );
          globalScene.phaseManager.queueMessage(msg);
          if (entry.blueprint.vfx.animSourceKind !== "none") {
            const animId = resolveConditionCommonAnim(entry.blueprint.vfx, CommonAnim.PARALYSIS);
            new CommonBattleAnim(animId, user, undefined, false, entry.blueprint.vfx).play(false);
          }
          this.cancel();
          return true;
        }
      }
    }
    // 2. Custom volatile statuses
    for (const tag of [...(user.summonData?.tags ?? [])]) {
      const entry = getCustomVolatileStatusEntry(tag.tagType);
      const cfg = entry?.blueprint.status;
      if (!entry || !cfg) {
        continue;
      }
      if ((cfg.cureOnRollChancePct ?? 0) > 0 && user.randBattleSeedInt(100) < cfg.cureOnRollChancePct!) {
        user.removeTag(tag.tagType);
        continue;
      }
      if ((cfg.skipTurnChancePct ?? 0) > 0 && user.randBattleSeedInt(100) < cfg.skipTurnChancePct!) {
        const msg = formatConditionMessage(
          cfg.messages?.skip,
          `{{pokemon}} couldn't move because of ${entry.blueprint.name}!`,
          { pokemon: getPokemonNameWithAffix(user), name: entry.blueprint.name },
        );
        globalScene.phaseManager.queueMessage(msg);
        if (entry.blueprint.vfx.animSourceKind !== "none") {
          const animId = resolveConditionCommonAnim(entry.blueprint.vfx, CommonAnim.PARALYSIS);
          new CommonBattleAnim(animId, user, undefined, false, entry.blueprint.vfx).play(false);
        }
        this.cancel();
        return true;
      }
    }
    return false;
  }

  private checkPara(): boolean {
    const user = this.pokemon;
    if (user.status?.effect !== StatusEffect.PARALYSIS) {
      return false;
    }

    const proc = Overrides.STATUS_ACTIVATION_OVERRIDE ?? user.randBattleSeedInt(4) === 0;
    if (!proc) {
      return false;
    }

    this.triggerStatus(StatusEffect.PARALYSIS);
    return true;
  }

  //#endregion First Failure Check

  //#region Second Failure Check

  /**
   * Attempt to thaw the user if it successfully uses a self-thawing move.
   */
  private doThawCheck(): void {
    const user = this.pokemon;

    if (isIgnoreStatus(this.useMode)) {
      return;
    }
    if (this.thaw) {
      user.cureStatus(
        StatusEffect.FREEZE,
        i18next.t("statusEffect:freeze.healByMove", {
          pokemonNameWithAffix: getPokemonNameWithAffix(user),
          moveName: this.move.getMove().name,
        }),
      );
    }
  }

  /**
   * Triple: a redirect (Follow Me / Rage Powder / Spotlight) can only pull the move to a target
   * the attacker can actually reach - one ADJACENT to the user, or any target if the move bypasses
   * adjacency (Flying/Pulse). Binary battles have every pair adjacent, so this is always true there.
   */
  private canRedirectTo(target: Pokemon): boolean {
    const arrangement = globalScene.currentBattle?.arrangement;
    if (!arrangement) {
      return true;
    }
    const move = this.move.getMove();
    if (move.type === PokemonType.FLYING || move.hasFlag(MoveFlags.PULSE_MOVE)) {
      return true;
    }
    return arrangement.isAdjacent(
      arrangement.locate(this.pokemon.getBattlerIndex()),
      arrangement.locate(target.getBattlerIndex()),
    );
  }

  /**
   * Modify `this.targets` in place based on move redirection effects.
   */
  protected resolveRedirectTarget(): void {
    if (this.targets.length !== 1) {
      // Spread moves cannot be redirected
      return;
    }

    // Vantarrow's Free Aim retargets before the ordinary redirect pass, then
    // returns so Follow Me, Rage Powder, and redirecting abilities cannot
    // override the selected maximum-damage opponent.
    if (this.pokemon.getAllActiveAbilityAttrs().some(attr => attr.constructor.name === "FreeAimAbAttr")) {
      const move = this.move.getMove();
      const candidates = this.pokemon
        .getOpponents(true)
        .filter(target => !target.isFainted() && this.canRedirectTo(target));
      candidates.sort((a, b) => {
        const aDamage = a.getAttackDamage({ source: this.pokemon, move, simulated: true }).damage;
        const bDamage = b.getAttackDamage({ source: this.pokemon, move, simulated: true }).damage;
        const aKo = aDamage >= a.hp;
        const bKo = bDamage >= b.hp;
        return Number(bKo) - Number(aKo) || bDamage - aDamage || a.getBattlerIndex() - b.getBattlerIndex();
      });
      if (candidates[0]) {
        this.targets[0] = candidates[0].getBattlerIndex();
      }
      return;
    }

    const currentTarget = this.targets[0];
    const redirectTarget = new NumberHolder(currentTarget);

    // check move redirection abilities of every pokemon *except* the user.
    // TODO: Make storm drain, lightning rod, etc, redirect at this point for type changing moves
    for (const pokemon of inSpeedOrder(ArenaTagSide.BOTH)) {
      if (pokemon !== this.pokemon) {
        applyAbAttrs("RedirectMoveAbAttr", {
          pokemon,
          moveId: this.move.moveId,
          targetIndex: redirectTarget,
          sourcePokemon: this.pokemon,
        });
      }
    }

    /** `true` if an Ability is responsible for redirecting the move to another target; `false` otherwise */
    let redirectedByAbility = currentTarget !== redirectTarget.value;

    // check for center-of-attention tags (note that this will override redirect abilities)
    this.pokemon.getOpponents(true).forEach(p => {
      const redirectTag = p.getTag(CenterOfAttentionTag);

      // TODO: don't hardcode this interaction.
      // Handle interaction between the rage powder center-of-attention tag and moves used by grass types/overcoat-havers (which are immune to RP's redirect)
      if (
        redirectTag
        && (!redirectTag.powder
          || (!this.pokemon.isOfType(PokemonType.GRASS)
            && !abilityQuery(this.pokemon, ENGINE_QUERY.OVERCOAT_POWDER_IMMUNITY)))
        && this.canRedirectTo(p)
      ) {
        redirectTarget.value = p.getBattlerIndex();
        redirectedByAbility = false;
      }
    });

    // TODO: Don't hardcode these ability interactions
    if (currentTarget !== redirectTarget.value) {
      const bypassRedirectAttrs = this.move.getMove().getAttrs("BypassRedirectAttr");
      bypassRedirectAttrs.forEach(attr => {
        if (!attr.abilitiesOnly || redirectedByAbility) {
          redirectTarget.value = currentTarget;
        }
      });

      if (this.pokemon.hasAbilityWithAttr("BlockRedirectAbAttr")) {
        redirectTarget.value = currentTarget;
        // TODO: Ability displays should be handled by the ability
        globalScene.phaseManager.queueAbilityDisplay(
          this.pokemon,
          this.pokemon.getPassiveAbility().hasAttr("BlockRedirectAbAttr"),
          true,
        );
        globalScene.phaseManager.queueAbilityDisplay(
          this.pokemon,
          this.pokemon.getPassiveAbility().hasAttr("BlockRedirectAbAttr"),
          false,
        );
      }

      this.targets[0] = redirectTarget.value;
    }

    // Multi-battle auto-retarget: if the chosen single opponent fainted earlier in the turn,
    // automatically retarget to a living, reachable opponent instead of failing the move.
    const chosenIdx = this.targets[0];
    if (chosenIdx !== BattlerIndex.ATTACKER) {
      const opponents = this.pokemon.getOpponents(true);
      const isTargetingEnemySide =
        opponents.some(o => o.getBattlerIndex() === chosenIdx)
        || (this.pokemon.isPlayer() ? chosenIdx >= BattlerIndex.ENEMY : chosenIdx < BattlerIndex.ENEMY);
      if (isTargetingEnemySide) {
        const currentMon = globalScene.getField(true).find(p => p.getBattlerIndex() === chosenIdx);
        // A Grave Return foe revived mid-turn sits in its slot off the field until it is sent back in.
        if (!currentMon || currentMon.isFainted() || !currentMon.isOnField()) {
          const fallback = opponents.find(p => !p.isFainted() && this.canRedirectTo(p));
          if (fallback) {
            this.targets[0] = fallback.getBattlerIndex();
          }
        }
      }
    }
  }

  /**
   * Update the targets of any counter-attacking moves with `[`{@linkcode BattlerIndex.ATTACKER}`]` set
   * to reflect the actual battler index of the user's last attacker.
   *
   * If there is no last attacker or they are no longer on the field, a message is displayed and the
   * move is marked for failure
   */
  protected resolveCounterAttackTarget(): void {
    const targets = this.targets;
    if (targets.length !== 1 || targets[0] !== BattlerIndex.ATTACKER) {
      return;
    }

    const targetHolder = new NumberHolder(BattlerIndex.ATTACKER);

    applyMoveAttrs("CounterRedirectAttr", this.pokemon, null, this.move.getMove(), targetHolder);
    targets[0] = targetHolder.value;
    if (targetHolder.value === BattlerIndex.ATTACKER) {
      this.fail();
    }
  }

  /**
   * Deduct PP from the move being used, accounting for Pressure and other effects.
   */
  protected usePP(): void {
    if (!isIgnorePP(this.useMode)) {
      const move = this.move;
      // "commit" to using the move, deducting PP.
      const ppUsed = getMoodyPpCost(
        this.pokemon,
        move,
        1 + this.getPpIncreaseFromPressure(this.getActiveTargetPokemon()),
      );
      const endlessCost = consumeErEndlessMoveCost(this.pokemon, move.getMove(), ppUsed);
      if (endlessCost.useIndividualPp) {
        move.usePp(endlessCost.ppCost);
      }
      globalScene.eventTarget.dispatchEvent(new MoveUsedEvent(this.pokemon.id, move.getMove(), move.ppUsed));
    }
  }

  /**
   * Apply PP increasing abilities (currently only {@linkcode AbilityId.PRESSURE | Pressure})
   * on all target Pokemon.
   * @param targets - An array containing all active Pokemon targeted by this Phase's move
   * @returns The amount of extra PP consumed due to Pressure
   */
  // TODO: This hardcodes the PP increase at 1 per opponent, rather than deferring to the ability.
  // This is likely due to said ability being a stub...
  public getPpIncreaseFromPressure(targets: Pokemon[]): number {
    const foesWithPressure = this.pokemon
      .getOpponents(true)
      .filter(opponent => targets.includes(opponent) && opponent.hasAbilityWithAttr("IncreasePpAbAttr"));
    return foesWithPressure.length;
  }

  /**
   * Displays the move's usage text to the player as applicable for the move being used.
   */
  public showMoveText(): void {
    const pokemonMove = this.move;
    const moveId = pokemonMove.moveId;
    const pokemon = this.pokemon;
    if (
      moveId === MoveId.NONE
      || pokemon.getTag(BattlerTagType.RECHARGING)
      || pokemon.getTag(BattlerTagType.INTERRUPTED)
    ) {
      return;
    }
    // Showing move text always adjusts the move history entry's move id
    this.moveHistoryEntry.move = moveId;

    // TODO: This should be done by the move...
    // #691 (host-language leak): the guest REGENERATES "X used Y!" in its OWN language from the
    // `moveUsed` event, so the host must NOT also stream its (host-language) `useMove` line - suppress
    // RECORDING it (the message is still SHOWN locally; only the recorder tap is gated). Suppress ONLY
    // the plain `useMove` variant: the `magicCoatActivated` variant is NOT 1:1 with a moveUsed event, so
    // it stays verbatim host text (documented partial scope). Gated on `isCoopRecording()` so solo / host
    // / lockstep call `narrate()` directly with byte-identical args.
    const reflected = isReflected(this.useMode);
    const narrate = () =>
      globalScene.phaseManager.queueMessage(
        i18next.t(reflected ? "battle:magicCoatActivated" : "battle:useMove", {
          pokemonNameWithAffix: getPokemonNameWithAffix(pokemon),
          moveName: pokemonMove.getName(),
        }),
        500,
      );
    if (isCoopRecording() && !reflected) {
      withCoopMessageRecordingSuppressed(narrate);
    } else {
      narrate();
    }

    // Co-op host turn recorder (#633, TRACK-2 Phase B - animation layer): record the move usage as a
    // structured `moveUsed` event so the AUTHORITATIVE guest can play the RNG-free move animation. The
    // "X used Y!" line above already rode as a `message` event via the queueMessage tap (it precedes this
    // event in the recording), so the guest narrates the text then plays the anim. Inert unless a recording
    // is open (only the host, mid-turn, in a live co-op run) - solo / non-host is byte-for-byte unaffected.
    if (isCoopRecording()) {
      const targetEntries = this.targets.flatMap(target => {
        if (!Number.isSafeInteger(target) || target < 0 || target > 11) {
          return [];
        }
        const targetPokemon = globalScene.getField()[target];
        // `getField()` is a party-slot view, not a display view: after FaintPhase removes a Pokemon's
        // container, the same retired object can remain at this battler index until replacement. A
        // later queued move may still retain that index. It has no guest-side sprite to target, so do
        // not serialize it as a required presentation actor; MoveAnim already uses its user when the
        // immutable cue has no displayable target.
        if (targetPokemon == null || globalScene.field.getIndex(targetPokemon) < 0) {
          return [];
        }
        return [
          {
            target,
            actor: {
              side: targetPokemon.isPlayer() ? ("player" as const) : ("enemy" as const),
              pokemonId: targetPokemon.id,
            },
          },
        ];
      });
      recordCoopEvent({
        k: "moveUsed",
        bi: pokemon.getBattlerIndex(),
        actor: { side: pokemon.isPlayer() ? "player" : "enemy", pokemonId: pokemon.id },
        moveId,
        // Protocol 51 records the exact animation only after hit resolution (or in MoveChargePhase).
        // This boundary owns narration alone; older absent-field carriers retain the legacy replay path.
        animate: false,
        // A later action in the same turn can still carry an engine target sentinel after an earlier
        // action fainted that target. Sentinels have no replayable field entity; omit them from the
        // presentation cue (the replay phase safely falls back to the user for a targetless animation).
        targets: targetEntries.map(entry => entry.target),
        targetActors: targetEntries.map(entry => entry.actor),
      });
    }

    // Moves with pre-use messages (Magnitude, Chilly Reception, Fickle Beam, etc.) always display their messages even on failure
    // TODO: This assumes single target for message funcs - is this sustainable?
    applyMoveAttrs("PreMoveMessageAttr", pokemon, this.getActiveTargetPokemon()[0], pokemonMove.getMove());
  }

  /**
   * Second failure check that occurs after the "Pokemon used move" text is shown but BEFORE the move has been registered
   * as being the last move used (for the purposes of something like Copycat)
   *
   * @remarks
   * Other than powder, each failure condition is mutually exclusive (as they are tied to specific moves), so order does not matter.
   * Notably, this failure check only includes failure conditions intrinsic to the move itself, other than Powder (which marks the end of this failure check)
   *
   *
   * - Pollen puff used on an ally that is under effect of heal block
   * - Burn up / Double shock when the user does not have the required type
   * - No Retreat while already under its effects
   * - Failure due to primal weather
   * - (on cart, not applicable to Pokerogue) Moves that fail if used ON a raid / special boss: selfdestruct/explosion/imprision/power split / guard split
   * - (on cart, not applicable to Pokerogue) Moves that fail during a "co-op" battle (like when Arven helps during raid boss): ally switch / teatime
   *
   * After all checks, Powder causing the user to explode
   */
  protected secondFailureCheck(): boolean {
    const move = this.move.getMove();
    const user = this.pokemon;
    let failedText: string | undefined;
    const arena = globalScene.arena;

    if (!move.applyConditions(user, this.getActiveTargetPokemon()[0], 2)) {
      if (move.hasAttr("HealOnAllyAttr")) {
        failedText = i18next.t("battle:moveDisabledHealBlock", {
          pokemonNameWithAffix: getPokemonNameWithAffix(user),
          moveName: move.name,
        });
      }
      this.failed = true;
    } else if (arena.isMoveWeatherCancelled(user, move)) {
      failedText = getWeatherBlockMessage(globalScene.arena.weatherType);
      this.failed = true;
    } else {
      // Powder *always* happens last
      // Note: Powder's lapse method handles everything: messages, damage, animation, primal weather interaction,
      // determining type of type changing moves, etc.
      // It will set this phase's `failed` flag to true if it procs
      user.lapseTag(BattlerTagType.POWDER, BattlerTagLapseType.PRE_MOVE);
      return this.failed;
    }

    if (this.failed) {
      this.showFailedText(failedText);
      return true;
    }
    return false;
  }

  //#endregion Second Failure Check

  //#region Move Execution

  /**
   * Check for cancellation edge cases - no targets remaining, or `MoveId.NONE` is in the queue
   * @returns Whether the move failed due to an edge case
   */
  // TODO: The first part of this check seems already covered in `checkValidity`...
  protected resolveFinalPreMoveCancellationChecks(lapseMoveTags = true): boolean {
    let targets = this.getActiveTargetPokemon();
    const moveQueue = this.pokemon.getMoveQueue();

    // ER (#372): a FRENZY-locked move (Thrash / Outrage / Petal Dance) whose
    // queued target fainted must RETARGET a remaining valid target (mainline
    // behavior) instead of failing every leftover frenzy turn. Also re-point
    // the rest of the queued frenzy turns so they don't re-fail one by one.
    if (
      targets.length === 0
      && this.targets.length === 1
      && this.pokemon.getTag(BattlerTagType.FRENZY)
      && this.pokemon.isActive(true)
    ) {
      const retargets = getMoveTargets(this.pokemon, this.move.moveId).targets;
      if (retargets.length > 0) {
        this.targets[0] = retargets[this.pokemon.randBattleSeedInt(retargets.length)];
        for (const queued of moveQueue) {
          if (queued.move === this.move.moveId) {
            queued.targets = [this.targets[0]];
          }
        }
        targets = this.getActiveTargetPokemon();
      }
    }

    // A move with no remaining active target fails. This includes hazard moves
    // (`AddArenaTrapTagAttr`, e.g. Sticky Web / Stealth Rock): in normal play an
    // enemy-side hazard still has targets (the side's *active* opponents — see
    // `getMoveTargetSet`), so `targets.length === 0` only happens when the entire
    // opposing field has already fainted (the wave is effectively won). Letting a
    // hazard through in that state reached an unfinished "set hazard on an empty
    // side" path that hung the turn and softlocked the battle, so we fail it
    // gracefully instead — there is no one to switch in, so nothing is lost.
    if (targets.length === 0 || (moveQueue.length > 0 && moveQueue[0].move === MoveId.NONE)) {
      this.showFailedText();
      this.fail();
      // clear out 2 turn moves
      // TODO: Make a helper for this atp
      this.pokemon.getMoveQueue().shift();
      this.pokemon.pushMoveHistory(this.moveHistoryEntry);
      return true;
    }
    if (lapseMoveTags) {
      this.pokemon.lapseTags(BattlerTagLapseType.MOVE);
    }
    return false;
  }

  /**
   * Clear out two turn moves, then schedule the move to be used if it passes
   * the third failure check.
   */
  protected useMove(charging = false): void {
    const user = this.pokemon;

    /* Clear out any two turn moves once they've been used.
    TODO: Refactor move queues and remove this assignment;
    Move queues should be handled by the calling `CommandPhase` or a manager for it */

    const queued = user.getMoveQueue().shift();
    // @ts-expect-error - useMode is readonly and shouldn't normally be assigned to
    this.useMode = queued?.useMode ?? this.useMode;
    // A charged echo releases at its own power, but a new echo that takes over the release keeps its own. Any move can shift the queue, so match the move.
    const releasePower = queued?.move === this.move.moveId ? spectralPowerByQueuedRelease.get(queued) : undefined;
    if (this.spectralPower === undefined && releasePower !== undefined) {
      setMoodyCoordinatorSpectralPower(user.id, releasePower);
    }

    if (!charging && user.getTag(BattlerTagType.CHARGING)?.sourceMove === this.move.moveId) {
      user.lapseTag(BattlerTagType.CHARGING);
    }

    if (this.thirdFailureCheck()) {
      return;
    }

    /*
    At this point, delayed moves (future sight, wish, doom desire) are issued, and, if they occur, the move animations are played.
    Then, combined pledge moves are checked for. Interestingly, the "wasMoveEffective" flag is set to false if the combined technique
    In either case, the phase should end here without proceeding
    */

    const move = this.move.getMove();
    const opponent = this.getActiveTargetPokemon()[0];

    /*
    After the third failure check, the move is "locked in"
    The following things now occur on cartridge
    - Heal Bell / Aromatherapy's custom message is queued (but displayed after the move text)
    - The message for combined pledge moves is queued
    - The custom message for fickle beam is queued
    - Gulp missile's form change is triggered IF the user is using dive (surf happens later)
    - Protean / Libero trigger the type change and flyout
    */

    // Currently, we only do the libero/protean type change here

    // Ability-scripted casts (e.g. Soothing Aroma's on-entry Heal Bell) are not the holder using a move.
    if (!(this.move instanceof ScriptedPokemonMove)) {
      applyAbAttrs("PokemonTypeChangeAbAttr", { pokemon: user, move, opponent });
    }

    // TODO: Move this to the Move effect phase where it belongs.
    // Fourth failure check happens _after_ protean
    if (!move.applyConditions(user, opponent, 4)) {
      this.failMove();
      return;
    }

    if (charging) {
      this.chargeMove();
    } else {
      this.executeMove();
    }
  }

  /**
   * Third failure check is from moves and abilities themselves
   *
   * @returns Whether the move failed
   *
   * @remarks
   * - Anything in {@linkcode Move.conditionsSeq3}
   * - Weather blocking the move
   * - Terrain blocking the move
   * - Queenly Majesty / Dazzling
   * - Damp (which is handled by move conditions in pokerogue rather than the ability, like queenly majesty / dazzling)
   *
   * The rest of the failure conditions are marked as sequence 4 and *should* happen in the move effect phase (though happen here for now)
   */
  protected thirdFailureCheck(): boolean {
    const move = this.move.getMove();
    const targets = this.getActiveTargetPokemon();
    const arena = globalScene.arena;
    const user = this.pokemon;

    // Note: Move conditions currently assume the move has a single target
    // TODO: should this be changed?
    const failsConditions = !move.applyConditions(user, targets[0], 3);
    const failedDueToTerrain = arena.isMoveTerrainCancelled(user, this.targets, move);
    let failed = failsConditions || failedDueToTerrain;

    // `targets[0]` is undefined when the move has no active target — this happens
    // legitimately for hazard moves (Sticky Web / Stealth Rock / etc., flagged
    // `AddArenaTrapTagAttr`) used when the entire opposing field has already
    // fainted: the earlier no-target failure check (see `start`) deliberately
    // lets those through so the hazard still lands on the empty side. Guard the
    // deref so we don't call `isOpponent(undefined)` (which crashed the turn and
    // softlocked the battle). With no defending target, the field-priority-move
    // immunity check (Queenly Majesty / Dazzling / Damp) is moot, so skip it.
    if (!failed && targets[0] && user.isOpponent(targets[0])) {
      const defendingSidePlayField = user.isPlayer() ? globalScene.getEnemyField() : globalScene.getPlayerField();
      const cancelled = new ValueHolder(false);
      defendingSidePlayField.forEach((pokemon: Pokemon) => {
        applyAbAttrs("FieldPriorityMoveImmunityAbAttr", { pokemon, opponent: user, move, cancelled });
      });
      failed = cancelled.value;
    }

    if (failed) {
      this.failMove(failedDueToTerrain);
      return true;
    }

    return false;
  }

  /** Execute the current move and apply its effects. */
  private executeMove() {
    const user = this.pokemon;
    const move = this.move.getMove();
    const targets = this.targets;

    // Trigger ability-based user type changes, display move text and then execute move effects.
    // TODO: Investigate whether PokemonTypeChangeAbAttr can drop the "opponent" parameter

    globalScene.phaseManager.unshiftNew("MoveEffectPhase", user.getBattlerIndex(), targets, move, this.useMode);

    // Handle Dancer (and ER copy-by-filter abilities like Parroting/Lunar
    // Affinity), which trigger immediately after a move is used. The trigger
    // now fires for ALL moves; each PostMoveUsed attr gates itself in canApply
    // (vanilla Dancer checks the DANCE flag). The MoveUseMode check prevents an
    // infinite copy loop.
    // TODO: This needs to go at the end of `MoveEffectPhase` to check move results
    const dancerModes: MoveUseMode[] = [MoveUseMode.INDIRECT, MoveUseMode.REFLECTED] as const;
    if (!dancerModes.includes(this.useMode)) {
      for (const pokemon of inSpeedOrder(ArenaTagSide.BOTH)) {
        applyAbAttrs("PostMoveUsedAbAttr", { pokemon, move: this.move, source: user, targets });
      }
    }
  }

  /**
   * Queue a {@linkcode MoveChargePhase} for this phase's invoked move.
   */
  protected chargeMove() {
    globalScene.phaseManager.unshiftNew(
      "MoveChargePhase",
      this.pokemon.getBattlerIndex(),
      this.targets[0],
      this.move,
      this.useMode === MoveUseMode.NORMAL ? MoveUseMode.IGNORE_PP : this.useMode,
    );
  }

  /**
   * Queue a {@linkcode MoveEndPhase} and then end this phase.
   */
  public end(): void {
    if (this.cancelled || this.failed) {
      notifyMoodyFormationMoveResolved(this.pokemon, this.move.getMove(), "failed");
    }
    notifyMoodyRuntimeMoveResolved(
      this.pokemon,
      this.getActiveTargetPokemon()[0],
      this.move.getMove(),
      !this.cancelled && !this.failed,
    );
    if (!this.moodyCoordinatorReported) {
      this.moodyCoordinatorReported = true;
      notifyMoodyCoordinatorMoveResolved(
        this.pokemon,
        this.move.moveId,
        this.getActiveTargetPokemon(),
        !this.cancelled && !this.failed,
        this.move.getMove().category !== MoveCategory.STATUS,
        this.useMode === MoveUseMode.FOLLOW_UP,
      );
    }
    globalScene.phaseManager.unshiftNew(
      "MoveEndPhase",
      this.pokemon.getBattlerIndex(),
      this.getActiveTargetPokemon(),
      isVirtual(this.useMode),
      this.cancelled ? undefined : this.move.moveId,
    );

    super.end();
  }

  //#endregion Move Execution

  //#region Helpers

  /**
   * Handles the case where the move was cancelled or failed:
   * - Uses PP if the move failed (not cancelled) and should use PP (failed moves are not affected by {@linkcode AbilityId.PRESSURE | Pressure})
   * - Records a cancelled OR failed move in move history, so abilities like {@linkcode AbilityId.TRUANT | Truant} don't trigger on the
   *   next turn and soft-lock.
   * - Lapses `MOVE_EFFECT` tags:
   *   - Semi-invulnerable battler tags (Fly/Dive/etc.) are intended to lapse on move effects, but also need
   *     to lapse on move failure/cancellation.
   *
   *     TODO: ...this seems weird.
   * - Removes the second turn of charge moves
   */
  protected handlePreMoveFailures(): void {
    if (!this.cancelled && !this.failed) {
      return;
    }

    const pokemon = this.pokemon;

    if (this.cancelled && pokemon.summonData.tags.some(t => t.tagType === BattlerTagType.FRENZY)) {
      frenzyMissFunc(pokemon, this.move.getMove());
    }

    const moveHistoryEntry = this.moveHistoryEntry;
    // TODO: probably redundant; everything that sets `failed/cancelled` changes the history entry
    moveHistoryEntry.result = MoveResult.FAIL;
    pokemon.pushMoveHistory(moveHistoryEntry);

    pokemon.lapseTags(BattlerTagLapseType.MOVE_EFFECT);

    // This clears out 2 turn moves after they've been used
    // TODO: Remove post move queue refactor
    pokemon.getMoveQueue().shift();
  }

  /** Signifies the current move should fail but still use PP */
  public fail(): void {
    this.failed = true;
    this.moveHistoryEntry.result = MoveResult.FAIL;
  }

  /** Signifies the current move should cancel and retain PP */
  public cancel(): void {
    this.cancelled = true;
    this.moveHistoryEntry.result = MoveResult.FAIL;
  }

  /**
   * ER Snatch (289). If the move currently being used is snatchable (a self-targeting
   * status/heal/stat move used via a normal selection) and another on-field Pokemon is
   * primed with {@linkcode BattlerTagType.SNATCH}, that Pokemon steals the move: this
   * move is cancelled and a FOLLOW_UP copy is queued for the snatcher, performed on
   * itself. The fastest eligible snatcher wins; its Snatch tag is consumed on the steal.
   *
   * @returns `true` if the move was snatched (and this phase should end without executing).
   */
  private checkSnatch(): boolean {
    // Only a genuine, first-hand selection of a snatchable move can be stolen — never a
    // called / reflected / already-snatched cast (guards against infinite snatch loops).
    if (this.useMode !== MoveUseMode.NORMAL) {
      return false;
    }
    const move = this.move.getMove();
    if (!MovePhase.isSnatchable(move)) {
      return false;
    }

    const user = this.pokemon;
    // The fastest OTHER on-field Pokemon holding a Snatch tag steals the move.
    const snatcher = globalScene
      .getField(true)
      .filter(p => p !== user && p.getTag(BattlerTagType.SNATCH) != null)
      .sort((a, b) => b.getEffectiveStat(Stat.SPD) - a.getEffectiveStat(Stat.SPD))[0];
    if (!snatcher) {
      return false;
    }

    snatcher.removeTag(BattlerTagType.SNATCH);
    globalScene.phaseManager.queueMessage(
      i18next.t("moveTriggers:snatchedMove", {
        pokemonNameWithAffix: getPokemonNameWithAffix(snatcher),
        moveName: move.name,
        defaultValue: `${getPokemonNameWithAffix(snatcher)} snatched ${getPokemonNameWithAffix(user)}'s move!`,
      }),
    );

    // The snatched user's PP has already been spent (usePP ran above); the move now does
    // nothing for them. Queue the snatcher to perform the move on itself, first.
    this.cancel();
    globalScene.phaseManager.unshiftNew(
      "MovePhase",
      snatcher,
      [snatcher.getBattlerIndex()],
      new PokemonMove(this.move.moveId),
      MoveUseMode.FOLLOW_UP,
      MovePhaseTimingModifier.FIRST,
    );
    return true;
  }

  /**
   * @returns whether `move` is stealable by Snatch — a self-targeting status move
   * (heals, stat self-boosts, self status/utility). Matches the dex: "Steals the effects
   * of the foe's healing or status-changing move."
   */
  private static isSnatchable(move: Move): boolean {
    if (move.category !== MoveCategory.STATUS) {
      return false;
    }
    switch (move.moveTarget) {
      case MoveTarget.USER:
      case MoveTarget.USER_SIDE:
      case MoveTarget.USER_OR_NEAR_ALLY:
      case MoveTarget.USER_AND_ALLIES:
        return true;
      default:
        return false;
    }
  }

  /** @returns An array containing all on-field `Pokemon` targeted by this Phase's invoked move. */
  public getActiveTargetPokemon(): Pokemon[] {
    return globalScene.getField(true).filter(p => this.targets.includes(p.getBattlerIndex()));
  }

  /**
   * Display the text for a move failing to execute.
   * @param failedText - The failure text to display; defaults to `"battle:attackFailed"` locale key
   * ("But it failed!" in english)
   */
  public showFailedText(failedText = i18next.t("battle:attackFailed")): void {
    globalScene.phaseManager.queueMessage(failedText);
  }

  /**
   * Fail the move currently being used.
   * Handles failure messages, pushing to move history, etc.
   * @param failedDueToTerrain - Whether the move failed due to terrain (default `false`)
   */
  protected failMove(failedDueToTerrain = false) {
    const move = this.move.getMove();
    const targets = this.getActiveTargetPokemon();
    const pokemon = this.pokemon;

    // DO NOT CHANGE THE ORDER OF OPERATIONS HERE!
    // Protean is supposed to trigger its effects first, _then_ move text is displayed,
    // _then_ any blockage messages are shown.

    // Roar, Whirlwind, Trick-or-Treat, and Forest's Curse will trigger Protean/Libero
    // even on failure, as will all moves blocked by terrain.
    // TODO: Verify if this also applies to primal weather failures
    if (
      !(this.move instanceof ScriptedPokemonMove)
      && (failedDueToTerrain
        || [MoveId.ROAR, MoveId.WHIRLWIND, MoveId.TRICK_OR_TREAT, MoveId.FORESTS_CURSE].includes(this.move.moveId))
    ) {
      applyAbAttrs("PokemonTypeChangeAbAttr", {
        pokemon,
        move,
        opponent: targets[0],
      });
    }

    pokemon.pushMoveHistory({
      move: move.id,
      targets: this.targets,
      result: MoveResult.FAIL,
      useMode: this.useMode,
    });

    // Use move-specific failure messages if present before checking terrain/weather blockage
    // and falling back to the classic "But it failed!".
    const failureMessage =
      move.getFailedText(pokemon, targets[0], move)
      || (failedDueToTerrain
        ? getTerrainBlockMessage(targets[0], globalScene.arena.terrainType)
        : i18next.t("battle:attackFailed"));

    this.showFailedText(failureMessage);

    // Remove the user from its semi-invulnerable state (if applicable)
    pokemon.lapseTags(BattlerTagLapseType.MOVE_EFFECT);
  }

  /**
   * Queue animations and messages for the user's status effect triggering,
   * optionally cancelling the move as well.
   * @param effect - The effect being triggered
   * @param cancel - Whether to additionally cancel the current move usage; default `true`.
   *   Used by sleep-bypassing moves
   */
  private triggerStatus(effect: StatusEffect, cancel = true): void {
    const pokemon = this.pokemon;
    globalScene.phaseManager.queueMessage(getStatusEffectActivationText(effect, getPokemonNameWithAffix(pokemon)));
    globalScene.phaseManager.unshiftNew(
      "CommonAnimPhase",
      pokemon.getBattlerIndex(),
      undefined,
      CommonAnim.POISON + (effect - 1), // offset anim # by effect #
    );
    if (cancel) {
      this.cancelled = true;
    }
  }

  //#endregion Helpers
}
