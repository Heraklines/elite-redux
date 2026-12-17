import {
  consumePendingDevShop,
  getCoopBrowserPartyRewardFixtureId,
  isCoopBrowserAbilityCapsuleFixtureActive,
} from "#app/dev-tools/registry";
import { globalScene } from "#app/global-scene";
import Overrides from "#app/overrides";
import { EvolutionItem, pokemonEvolutions } from "#data/balance/pokemon-evolutions";
import { modifierTypes } from "#data/data-lists";
import type { CoopNextControl } from "#data/elite-redux/coop/authority-v2/contract";
import { isCoopV2InteractionCutoverActive } from "#data/elite-redux/coop/authority-v2/cutover-interaction";
import { coopLog, coopWarn, isCoopDebug } from "#data/elite-redux/coop/coop-debug";
import {
  COOP_INTERACTION_LEAVE,
  COOP_INTERACTION_REROLL,
  type CoopInteractionChoice,
} from "#data/elite-redux/coop/coop-interaction-relay";
import type {
  CoopInteractionSuccessorRef,
  CoopNestedInteractionReturnPlan,
  CoopRewardActionPayload,
  CoopRewardPresentationPayload,
} from "#data/elite-redux/coop/coop-operation-envelope";
import { coopGiveMonToPartner } from "#data/elite-redux/coop/coop-party-ops";
import { settleCoopPartyReorderPresentationReady } from "#data/elite-redux/coop/coop-party-reorder-presentation";
import { getCoopRendezvousWaitMs } from "#data/elite-redux/coop/coop-rendezvous";
import {
  adoptRewardWatcherChoice,
  type CoopRewardOperationBinding,
  captureCoopRewardOperationBinding,
  commitRewardAuthoritativeResult,
  commitRewardOwnerIntent,
  coopRewardMirrorSeq,
  isCoopRewardActionTerminal,
  isCoopRewardRetainedResultMode,
  isValidCoopRewardSurfaceIdentity,
} from "#data/elite-redux/coop/coop-reward-operation";
import { reconstructRewardOptions, serializeRewardOptions } from "#data/elite-redux/coop/coop-reward-options";
import {
  type CoopRetainedWaveContinuationAddress,
  coopMeInProgress,
  coopSessionGeneration,
  failCoopSharedSession,
  getCoopController,
  getCoopInteractionRelay,
  getCoopNetcodeMode,
  getCoopRendezvous,
  getCoopRuntime,
  getCoopUiMirror,
  notifyCoopV2InteractionSurfaceReady,
  notifyCoopWaveContinuationSurfaceReady,
  resolveCoopRetainedWaveContinuationIdentity,
  retainCoopV2InteractionProposal,
  runWhenCoopRuntimeActive,
  settleCoopV2InteractionOperation,
  waitForCoopV2PeerMaterialApplied,
} from "#data/elite-redux/coop/coop-runtime";
import { COOP_REWARD_CHOICE_KINDS } from "#data/elite-redux/coop/coop-seq-registry";
import {
  COOP_ACT_CHECK,
  COOP_CHECK_OP_FORM_ITEM,
  COOP_CHECK_OP_GIVE,
  COOP_CHECK_OP_RELEASE,
  COOP_CHECK_OP_RENAME,
  COOP_CHECK_OP_REORDER,
  COOP_CHECK_OP_UNPAUSE_EVO,
  COOP_CHECK_OP_UNSPLICE,
} from "#data/elite-redux/coop/coop-shop-check-relay";
import type { CoopRewardSurfaceIdentity } from "#data/elite-redux/coop/coop-transport";
import { erBalanceArr, erBalanceNum } from "#data/elite-redux/er-balance-tuning";
import { getErBiomeRule } from "#data/elite-redux/er-biome-rules";
import type { GreaterAbilityRandomizerChoiceCache } from "#data/elite-redux/er-greater-ability-randomizer";
import {
  ErMegaStoneChunkModifier,
  ErPrimalOrbModifier,
  ErProdigalAbilityCapsuleModifier,
  ErUltimateAbilityCapsuleModifier,
  findMegaFormChanges,
  findPrimalFormChanges,
  openFormChangePicker,
} from "#data/elite-redux/er-phase2-consumables";
import {
  erMerchantsSealExtraSlots,
  erMerchantsSealRerollMultiplier,
  erScrapMagnetExtraRewards,
} from "#data/elite-redux/er-relics";
import { decodeErFusionBuild, type ErFusionBuild, encodeErFusionBuild } from "#data/elite-redux/fusion-builder";
import {
  customItemShopCostMultiplier,
  customItemTrainerExtraRewards,
} from "#data/elite-redux/item-studio/custom-item-hook";
import {
  applyMoodyCoordinatorRewardOptions,
  getMoodyCoordinatorRecyclerSelectionCount,
  getMoodyCoordinatorRewardReplacementRule,
  recycleMoodyCoordinatorRewardOptions,
} from "#data/elite-redux/moody/moody-runtime-game-adapter";
import { recordSinglePlayerInteraction } from "#data/elite-redux/replay-single-recording";
import { SpeciesFormChangeItemTrigger } from "#data/form-change-triggers";
import { BattleType } from "#enums/battle-type";
import { FormChangeItem } from "#enums/form-change-item";
import { LearnMoveType } from "#enums/learn-move-type";
import { ModifierPoolType } from "#enums/modifier-pool-type";
import { ModifierTier } from "#enums/modifier-tier";
import { Nature } from "#enums/nature";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import type { Modifier } from "#modifiers/modifier";
import {
  ErGreaterAbilityRandomizerModifier,
  EvolutionItemModifier,
  ExtraModifierModifier,
  HealShopCostModifier,
  isPlayerManagedHeldItemTransferable,
  PokemonFormChangeItemModifier,
  PokemonHeldItemModifier,
  TempExtraModifierModifier,
} from "#modifiers/modifier";
import type { CustomModifierSettings, ModifierType } from "#modifiers/modifier-type";
import {
  ErAbilityCapsuleModifierType,
  ErDexNavModifierType,
  ErGreaterAbilityCapsuleModifierType,
  ErGreaterAbilityRandomizerModifierType,
  ErGreaterMoveRandomizerModifierType,
  ErLearnersShroomModifierType,
  ErTmCaseModifierType,
  EvolutionItemModifierType,
  FormChangeItemModifierType,
  FusePokemonModifierType,
  getPlayerModifierTypeOptions,
  getPlayerShopModifierTypeOptionsForWave,
  getUniqueModifierTypeOptions,
  ModifierTypeOption,
  PokemonAbilityModifierType,
  PokemonAddMoveSlotModifierType,
  PokemonModifierType,
  PokemonMoveModifierType,
  PokemonNatureChangeModifierType,
  PokemonPpRestoreModifierType,
  PokemonPpUpModifierType,
  RememberMoveModifierType,
  regenerateModifierPoolThresholds,
  TerastallizeModifierType,
  TmModifierType,
} from "#modifiers/modifier-type";
import { BattlePhase } from "#phases/battle-phase";
import { openErAbilityCapsulePicker } from "#phases/er-ultimate-ability-capsule-phase";
import type { ModifierTypeFunc } from "#types/modifier-types";
import { type FusionBuilderLaunch, isValidFusionBuild } from "#ui/handlers/fusion-builder-ui-handler";
import type { ModifierSelectUiHandler } from "#ui/modifier-select-ui-handler";
import { SHOP_OPTIONS_ROW_LIMIT } from "#ui/modifier-select-ui-handler";
import { PartyOption, PartyUiHandler, PartyUiMode } from "#ui/party-ui-handler";
import { NumberHolder } from "#utils/common";
import i18next from "i18next";

export type ModifierSelectCallback = (rowCursor: number, cursor: number) => boolean;

export interface RewardRerollTierPolicy {
  tiers: (ModifierTier | undefined)[] | undefined;
  allowLuckUpgrades: boolean;
}

/**
 * Locked rerolls preserve every slot exactly. Unlocked rerolls remain free to
 * change ordinary tiers, but a Master/Luxury reward can never downgrade.
 */
export function resolveRewardRerollTierPolicy(
  lockTiers: boolean,
  rerollCount: number,
  previousTiers?: ModifierTier[],
): RewardRerollTierPolicy {
  if (lockTiers) {
    return { tiers: previousTiers, allowLuckUpgrades: false };
  }
  if (rerollCount > 0 && previousTiers?.some(tier => tier >= ModifierTier.MASTER)) {
    return {
      tiers: previousTiers.map(tier => (tier >= ModifierTier.MASTER ? tier : undefined)),
      allowLuckUpgrades: true,
    };
  }
  return { tiers: undefined, allowLuckUpgrades: true };
}

const COOP_BROWSER_PARTY_REWARD_TYPES: Readonly<Record<string, () => ModifierTypeFunc>> = {
  // `modifierTypes` is populated by initModifierTypes() after module evaluation. Keep every registry
  // lookup late-bound: capturing these properties here freezes `undefined` into the matrix. Return the
  // original registry function—not a wrapper that constructs its result—so guaranteed reward generation
  // can recover the canonical id before serializing the authoritative presentation.
  TM_CASE: () => modifierTypes.TM_CASE,
  ER_LEARNERS_SHROOM: () => modifierTypes.ER_LEARNERS_SHROOM,
  MEMORY_MUSHROOM: () => modifierTypes.MEMORY_MUSHROOM,
  TM_COMMON: () => modifierTypes.TM_COMMON,
  TM_GREAT: () => modifierTypes.TM_GREAT,
  TM_ULTRA: () => modifierTypes.TM_ULTRA,
  ER_ABILITY_CAPSULE: () => modifierTypes.ER_ABILITY_CAPSULE,
  ER_GREATER_ABILITY_CAPSULE: () => modifierTypes.ER_GREATER_ABILITY_CAPSULE,
  ER_GREATER_ABILITY_RANDOMIZER: () => modifierTypes.ER_GREATER_ABILITY_RANDOMIZER,
  ABILITY_RANDOMIZER: () => modifierTypes.ABILITY_RANDOMIZER,
  MOVE_SLOT_EXPANDER: () => modifierTypes.MOVE_SLOT_EXPANDER,
  PP_UP: () => modifierTypes.PP_UP,
  PP_MAX: () => modifierTypes.PP_MAX,
  ETHER: () => modifierTypes.ETHER,
  MAX_ETHER: () => modifierTypes.MAX_ETHER,
  ELIXIR: () => modifierTypes.ELIXIR,
  MAX_ELIXIR: () => modifierTypes.MAX_ELIXIR,
  MINT: () => () => new PokemonNatureChangeModifierType(Nature.ADAMANT).withIdFromFunc(modifierTypes.MINT),
  TERA_SHARD: () => () => new TerastallizeModifierType(PokemonType.FIRE).withIdFromFunc(modifierTypes.TERA_SHARD),
  RARE_CANDY: () => modifierTypes.RARE_CANDY,
  RARER_CANDY: () => modifierTypes.RARER_CANDY,
  POTION: () => modifierTypes.POTION,
  SUPER_POTION: () => modifierTypes.SUPER_POTION,
  HYPER_POTION: () => modifierTypes.HYPER_POTION,
  MAX_POTION: () => modifierTypes.MAX_POTION,
  FULL_RESTORE: () => modifierTypes.FULL_RESTORE,
  REVIVE: () => modifierTypes.REVIVE,
  MAX_REVIVE: () => modifierTypes.MAX_REVIVE,
  FULL_HEAL: () => modifierTypes.FULL_HEAL,
  SACRED_ASH: () => modifierTypes.SACRED_ASH,
  EVOLUTION_ITEM: () => () =>
    new EvolutionItemModifierType(EvolutionItem.THUNDER_STONE).withIdFromFunc(modifierTypes.EVOLUTION_ITEM),
  RARE_EVOLUTION_ITEM: () => () =>
    new EvolutionItemModifierType(EvolutionItem.SCROLL_OF_WATERS).withIdFromFunc(modifierTypes.RARE_EVOLUTION_ITEM),
  FORM_CHANGE_ITEM: () => () =>
    new FormChangeItemModifierType(FormChangeItem.GRACIDEA).withIdFromFunc(modifierTypes.FORM_CHANGE_ITEM),
  RARE_FORM_CHANGE_ITEM: () => () =>
    new FormChangeItemModifierType(FormChangeItem.GRISEOUS_CORE).withIdFromFunc(modifierTypes.RARE_FORM_CHANGE_ITEM),
  DNA_SPLICERS: () => modifierTypes.DNA_SPLICERS,
  ER_DEX_NAV: () => modifierTypes.ER_DEX_NAV,
};

/** Construction-time provenance for the reward phase's co-op address. */
export type SelectModifierCoopContinuation =
  | { readonly kind: "ambient" }
  | { readonly kind: "wave-boundary" }
  | { readonly kind: "inherited"; readonly address: CoopRetainedWaveContinuationAddress | null };

// Co-op (#633): action-type codes packed as data[0] of a relayed reward choice, so the
// WATCHER can route a pick whose `choice` alone is ambiguous (reward vs shop both carry a
// cursor; lock vs transfer both carry 0). REROLL / LEAVE are distinguished by the sentinel
// `choice` value itself and carry no data code.
const COOP_ACT_REWARD = 0;
const COOP_ACT_SHOP = 1;
const COOP_ACT_TRANSFER = 2;
const COOP_ACT_LOCK = 3;

/** Co-op (#698): trailing wire marker. The two ints after it are [COOP_MONEY_TAG, hostMoney],
 *  appended by the OWNER to a relayed spend action (reroll / shop buy / reward buy) so the
 *  WATCHER sets money host-authoritatively instead of recomputing its own (divergent) cost.
 *  0x4d4f ('MO'); only stripped when it sits at data[len-2], and every producer appends exactly
 *  the [TAG, money] pair, so it cannot collide with a legitimate trailing positional value. */
const COOP_MONEY_TAG = 0x4d4f;

/** Trailing marker for the host-validated price used by a paid continuation picker. */
const COOP_COST_TAG = 0x434f;

/** Co-op (#633): decode a relayed CHECK-team op code to a greppable name for the watcher-apply
 *  diagnostic log in {@linkcode SelectModifierPhase.applyRelayedCheckOp}. Logging-only / pure. */
function coopCheckOpName(op: number): string {
  switch (op) {
    case COOP_CHECK_OP_REORDER:
      return "REORDER";
    case COOP_CHECK_OP_GIVE:
      return "GIVE";
    case COOP_CHECK_OP_RELEASE:
      return "RELEASE";
    case COOP_CHECK_OP_UNSPLICE:
      return "UNSPLICE";
    case COOP_CHECK_OP_RENAME:
      return "RENAME";
    case COOP_CHECK_OP_UNPAUSE_EVO:
      return "UNPAUSE_EVO";
    case COOP_CHECK_OP_FORM_ITEM:
      return "FORM_ITEM";
    default:
      return "UNKNOWN";
  }
}
// Co-op (#633 B9b): the "Check Team" party-mutation action code + op codes live in the engine-free
// coop-shop-check-relay module so the owner relay (here) and the per-mutation source hooks
// (PartyUiHandler) share them without a phase<->handler import cycle. Why they are load-bearing for
// the per-turn checksum (coop-battle-checksum.ts): `party` order/length + `speciesId`
// (REORDER/GIVE/RELEASE), `formIndex` (FORM_ITEM/UNSPLICE), `abilityId` (UNSPLICE), and the
// persistent `modifiers` multiset (RELEASE strips held items) are ALL hashed, so an unrelayed
// owner-only mutation flips the hash -> resync storm. The NON-hashed residuals (`coopOwner` from
// GIVE, `pauseEvolutions`, `nickname`) heal via the ME-terminal `applyCoopMeMonFields` path + the
// future B4 bench snapshot, but are relayed too so the common path never even diverges.
/** How long the WATCHER waits before re-requesting the exact retained reward control.
 *  20min: "wait for the human". Under Authority V2 a timeout is recovery, never an inferred LEAVE;
 *  only an immutable INTERACTION_COMMIT (or the shared terminal supervisor) may close the shop. */
const COOP_REWARD_WAIT_MS = 1_200_000;

type CoopRewardWaitDisposition = "continue" | "recover" | "end";

/** Prevent an immediately-refused recovery-fence wait from becoming a hot re-arm loop. */
const COOP_REWARD_RECOVERY_REARM_MS = 250;

/**
 * Co-op (#633 / #828): inside an AUTHORITATIVE mystery encounter the embedded reward shop's two
 * authorities SPLIT (they coincide for every normal wave shop, so this is null outside an ME):
 *  - OPTION authority (roll the pool + STREAM it, vs adopt the streamed list): ALWAYS the HOST. The
 *    host is the SOLE ME engine; the guest diverted into CoopReplayMePhase never ran the encounter, so
 *    a guest-rolled pool would diverge (party luck + a diverged shared RNG cursor) from the rewards the
 *    host actually grants. So the HOST rolls + streams and the GUEST adopts the list, regardless of who
 *    OWNS the ME. THIS is the only thing the override controls.
 *  - PICK authority (drive the interactive pick + relay it, vs apply the relayed pick) is resolved
 *    SEPARATELY by the existing {@linkcode isLocalOwnerAtCounter} alternation on the shop's PINNED
 *    counter - which inside an ME EQUALS the ME's pinned counter, so it already resolves to the ME
 *    OWNER. So the pick needs NO override: the ME owner drives + relays, the other side applies.
 *
 * The #828 fix: the maintainer OWNED a guest-side ME but the relic/reward pick behaved as the host's,
 * because the OLD override forced BOTH authorities to the host. Splitting them keeps the correct (host)
 * option source AND hands the interactive pick to the ME owner, reusing the wave-shop owner/watcher
 * machinery: the option owner (host) streams; the pick owner (ME owner) drives + relays; the pick
 * watcher (the other side) applies. On a guest-owned ME the HOST is the option OWNER but the pick
 * WATCHER, and the GUEST is the option WATCHER (adopts) but the pick OWNER (drives) - the two axes
 * genuinely split, and the phase handles both combinations below.
 *
 * Returns the OPTION authority: `true` => THIS client rolls + streams the pool; `false` => THIS client
 * adopts the streamed list; `null` => no override (normal wave shop: the counter-parity owner rolls its
 * own pool, byte-identical to before). The spoof/hotseat path (local human owns everything) is null too.
 */
function coopMeRewardOptionOwnerOverride(): boolean | null {
  if (!globalScene.gameMode.isCoop || getCoopNetcodeMode() !== "authoritative") {
    return null;
  }
  if (getCoopRuntime()?.spoof != null) {
    return null; // hotseat: the local human owns everything (unchanged)
  }
  // P33 retained-result mode has one engine authority for every reward surface, not only embedded MEs.
  // The host rolls/streams; the guest always adopts. This prevents a guest-owned reroll from consuming a
  // second RNG path before its host result arrives.
  if (!isCoopRewardRetainedResultMode() && !coopMeInProgress()) {
    return null;
  }
  return getCoopController()?.role === "host";
}

export class SelectModifierPhase extends BattlePhase {
  public readonly phaseName = "SelectModifierPhase";
  /** Exact immutable V2 entry that authorizes this concrete phase/handler generation. */
  public coopV2ControlOperationId: string | null = null;
  private rerollCount: number;
  private modifierTiers?: ModifierTier[] | undefined;
  private customModifierSettings?: CustomModifierSettings | undefined;
  private isCopy: boolean;

  private typeOptions: ModifierTypeOption[];
  private selectedRewardCursor = -1;
  private modifierSelectCallback: ModifierSelectCallback | null = null;

  /**
   * One roll cache per option on this reward surface. Continuation copies share the
   * outer map; separate Greater Randomizer items on the same screen remain independent.
   */
  private greaterAbilityRandomizerChoiceCaches = new Map<string, GreaterAbilityRandomizerChoiceCache>();

  // ---- Co-op alternating reward shop (#633) ----
  /** True only on the WATCHER's phase: it replays the owner's relayed picks with NO interactive UI. */
  private coopWatcher = false;
  /**
   * Co-op (#828) OPTION axis (distinct from the pick axis {@linkcode coopWatcher}): true => this client
   * ADOPTS the owner's streamed reward-option list; false => it ROLLED its own + streams it. For a
   * normal wave shop the option axis == the pick axis; inside a guest-owned ME they SPLIT (the HOST
   * rolls+streams even though it WATCHES the pick, and the GUEST adopts even though it OWNS the pick).
   * Set in {@linkcode start}; read by {@linkcode startCoopWatch} to skip the adopt when this client is
   * the option owner (the host on a guest-owned ME keeps its own rolled+streamed list).
   */
  private coopAdoptsOptions = false;
  /** Owner-side: the selection captured at row/cursor time, relayed once the party target resolves. */
  private coopPendingKind: "reward" | "shop" | null = null;
  private coopPendingCursor = 0;
  private coopPendingRow = 0;
  /** Watcher-side: the owner's relayed party-target slot + sub-option for the pick being replayed. */
  private coopRelayedSlot = -1;
  private coopRelayedOption = 0;
  /** Co-op: the owner's Fusion Builder pick for a relayed fusion, decoded off the wire. */
  private coopRelayedBuild: ErFusionBuild | null = null;
  /** Build the local owner just confirmed (biome market relays it with the buy so the watcher fuses the same way). */
  protected coopOwnerFuseBuild: ErFusionBuild | null = null;
  /** Most recently resolved nested option; subclasses use it in their own typed market payload. */
  protected coopResolvedModifierOption = 0;
  /** Watcher-side (#698): the host's authoritative money AFTER this relayed spend, streamed on the
   *  relay message. -1 = none streamed (older host / non-spend action) -> the watcher keeps its own
   *  deduction (current behavior, no regression). Reset to -1 after each apply so it cannot bleed. */
  private coopRelayedMoney = -1;
  /** Owner-side (#698): the post-spend money to stream with the next relay send, or -1 to append
   *  nothing. Transient: set just before the spend's relay send, consumed + reset inside it. */
  private coopOwnerPostMoney = -1;
  /** Prepared action whose complete host result must be committed after the safe state mutation seam.
   * `protected` (not `private`) so the BiomeShopPhase subclass shares this exact field instead of
   * redeclaring a same-name private (TS2415) - it is the SAME runtime slot the base reads via
   * applyModifier -> coopCommitPendingAuthorityResult, so sharing it is behavior-identical. */
  protected coopPendingAuthorityOperationId: string | null = null;
  /** Exact nested picker opened by the pending result; cleared at every new intent and successful commit. */
  private coopPendingAuthorityNextInteraction: CoopInteractionSuccessorRef | undefined;
  /** Exact mechanics-free replay material queued by the pending authoritative reward result. */
  private coopPendingAuthorityPresentation:
    | NonNullable<NonNullable<CoopRewardActionPayload["result"]>["presentation"]>
    | undefined;
  /** A terminal item evolution cannot commit until EvolutionPhase supplies its exact immutable post-image. */
  private coopPendingEvolutionSettlementOperationId: string | null = null;
  /** Runtime captured while this phase is installed; survives async UI callbacks without ambient rebinding. */
  protected coopRewardOperationBinding: CoopRewardOperationBinding | null = null;
  /** Prevents duplicate durable-result wait loops when a retained intent is re-clicked/replayed. */
  private readonly coopAwaitingAuthorityResults = new Set<string>();
  /**
   * Cancels every relay wait owned by this exact reward phase when Authority V2 destructively retires it.
   * A nested picker can consume a back-out continuation without sending another reward action; leaving that
   * continuation's old seq parked makes the stall watchdog mistake an obsolete wait for a live softlock.
   */
  private readonly coopWaitLease = new AbortController();
  /** Host terminal results parked until the guest proves the exact material state was installed. */
  private readonly coopAwaitingMaterialResults = new Set<string>();
  /** Live owner callback reused after a retained paid result temporarily parks the interactive shop. */
  private coopModifierSelectCallback: ModifierSelectCallback | null = null;
  /** The interaction-turn counter observed when THIS shop opened (#633). Makes the
   *  alternation advance idempotent: the advance only fires while the counter is still
   *  at this value, so the owner's terminal + the watcher's terminal + a reconcile
   *  broadcast can't double-count this one interaction. -1 = solo / not captured. */
  private coopInteractionStart = -1;
  /** Durable source address; ambient currentBattle may already be a speculative future wave/turn. */
  protected readonly coopSourceAddress: CoopRetainedWaveContinuationAddress | null;
  /** Runtime that constructed this phase; async UI completion may resume under the other in-process client. */
  private readonly coopOwningRuntime = getCoopRuntime();
  /** Scene that owns this phase. Unlike ambient `globalScene`, this stays stable across duo-harness context swaps. */
  private readonly coopOwningScene = globalScene;
  /** A retained guest continuation with no single source identity may not open or mutate a reward surface. */
  private readonly coopContinuationIdentityFailure: string | null;
  /** Stable P36 address of this ordered Mystery reward surface; absent for ordinary reward shops. */
  private readonly coopRewardSurface: CoopRewardSurfaceIdentity | undefined;
  /** Ordered render generation; increments when this pool reopens after a nested authoritative picker. */
  private coopRewardPresentationGeneration: number;
  /**
   * A destructively projected Mystery reward must recreate its typed finalizer before opening. The local
   * MysteryEncounterRewardsPhase normally queues this tail, but Authority V2 intentionally discards that
   * obsolete phase tree. This flag is set only from the immutable reward-surface address and consumed once
   * at start, so a retry or a naturally-created already-started phase cannot duplicate the finalizer.
   */
  private coopV2ProjectedMysteryFinalizer = false;
  /** This exact phase replaced a local tail and therefore needs an ordered structural successor of its own. */
  private coopV2DestructivelyProjected = false;
  /** Signed terminal wait to queue before this phase can end; absent for natural queues and Mystery rewards. */
  private coopV2NextWaveAwait: Extract<CoopNextControl, { kind: "AWAIT_SUCCESSOR" }> | null = null;
  private coopV2NextWaveAwaitQueued = false;
  /**
   * Exact runtime-ledger proof installed with the terminal V2 entry. Projected phases can be constructed
   * while another in-process client owns the ambient runtime, so the constructor capture is only a legacy
   * fallback and may never decide which replica revision this result retires.
   */
  private coopV2TerminalSettlement: { readonly operationId: string; readonly settle: () => boolean } | null = null;

  /**
   * Bind one completed reward action to this exact phase generation. For an ordered-wait result this is
   * the phase-terminal proof required before authority commit / replica ACK; for a continuing action it
   * also gives the successor projector the exact operation address of the re-opened handler.
   */
  protected coopProveV2RewardOperationComplete(operationId: string | null | undefined): void {
    if (operationId == null || operationId.length === 0) {
      return;
    }
    if (this.coopPendingEvolutionSettlementOperationId === operationId) {
      return;
    }
    this.coopV2ControlOperationId = operationId;
    this.queueCoopV2NextWaveAwait(operationId);
    // The handler terminal often resumes from a UI promise. In the two-engine harness another client can
    // own the process-global runtime by then; production also benefits from making this proof explicitly
    // phase-owned. Publishing it through ambient `active` can settle the replica while the authority's
    // local ledger refuses the exact result as unproved.
    const terminalSettlement = this.coopV2TerminalSettlement;
    const usesBoundSettlement = terminalSettlement?.operationId === operationId;
    const settled = usesBoundSettlement
      ? terminalSettlement.settle()
      : settleCoopV2InteractionOperation(operationId, this.coopOwningRuntime);
    coopLog(
      "v2-interaction",
      `phase terminal proof op=${operationId} route=${usesBoundSettlement ? "bound" : "constructor-fallback"} `
        + `accepted=${Number(settled)}`,
    );
  }

  /** Mark only a phase constructed by the V2 projector; binding an already-live natural phase never calls this. */
  public markCoopV2DestructiveProjection(operationId: string): boolean {
    if (operationId.length === 0 || this.coopV2ControlOperationId !== operationId) {
      return false;
    }
    this.coopV2DestructivelyProjected = true;
    return true;
  }

  /**
   * Retain the exact ordered wait before applying its terminal action. The operation proof queues the bridge
   * before phase teardown, so an async UI completion cannot fall through an empty queue into a stale turn.
   */
  public installCoopV2TerminalSuccessor(
    operationId: string,
    successor: Extract<CoopNextControl, { kind: "AWAIT_SUCCESSOR" }>,
    settle: () => boolean,
  ): boolean {
    if (
      operationId.length === 0
      || successor.afterOperationId !== operationId
      || successor.epoch !== getCoopController()?.sessionEpoch
      || successor.wave !== this.coopRewardWave()
      || successor.turn !== this.coopRewardTurn()
    ) {
      return false;
    }
    if (this.coopV2TerminalSettlement != null && this.coopV2TerminalSettlement.operationId !== operationId) {
      return false;
    }
    this.coopV2TerminalSettlement ??= { operationId, settle };
    // A Mystery reward has its own PostMysteryEncounter finalizer. Every ordinary V2 reward/market terminal,
    // including one restored directly by recovery, must replace its locally-derived NewBattle tail with the
    // signed wait. Whether this phase happened to be constructed by the projector is not authority evidence.
    if (this.coopRewardSurface != null || !successor.allowNextWaveStart) {
      return true;
    }
    if (this.coopV2NextWaveAwait != null && JSON.stringify(this.coopV2NextWaveAwait) !== JSON.stringify(successor)) {
      return false;
    }
    this.coopV2NextWaveAwait = structuredClone(successor);
    return true;
  }

  /** Install the signed N+1 wait before the current terminal is allowed to shift Phaser's queue. */
  private queueCoopV2NextWaveAwait(operationId: string): void {
    const wait = this.coopV2NextWaveAwait;
    if (
      wait == null
      || this.coopV2NextWaveAwaitQueued
      || wait.afterOperationId !== operationId
      || !wait.allowNextWaveStart
    ) {
      return;
    }
    // The ordinary host phase tree may already contain an unsigned NewBattlePhase. The committed wait is the
    // sole structural authority after this terminal, so replace every local copy before queuing its exact one.
    this.coopOwningScene.phaseManager.removeAllPhasesOfType("NewBattlePhase");
    this.coopOwningScene.phaseManager.pushNew("NewBattlePhase", {
      afterOperationId: wait.afterOperationId,
      epoch: wait.epoch,
      wave: wait.wave,
      turn: wait.turn,
    });
    this.coopV2NextWaveAwaitQueued = true;
    coopLog("v2-interaction", `queued signed next-wave wait after ${operationId}`);
  }

  /**
   * Install the immutable reward generation before a recovery-created phase starts. The phase may still
   * consume the serialized options through the normal relay adapter, but its control address, pin and
   * reroll generation are never derived from the recovered controller's ambient cursor.
   */
  public installCoopV2RewardProjection(
    operationId: string,
    projection: Extract<CoopRewardPresentationPayload, { readonly surface: "reward" }>,
  ): boolean {
    const sameRewardSurface =
      JSON.stringify(projection.rewardSurface ?? null) === JSON.stringify(this.coopRewardSurface ?? null);
    if (
      operationId.length === 0
      || projection.surface !== "reward"
      || projection.pinned < 0
      || projection.reroll < 0
      || projection.generation !== this.coopRewardPresentationGeneration
      || !sameRewardSurface
      || this.rerollCount !== projection.reroll
      || (this.coopInteractionStart >= 0 && this.coopInteractionStart !== projection.pinned)
      || (this.coopV2ControlOperationId != null && this.coopV2ControlOperationId !== operationId)
    ) {
      return false;
    }
    this.coopInteractionStart = projection.pinned;
    this.rerollCount = projection.reroll;
    this.coopV2ControlOperationId = operationId;
    this.coopV2ProjectedMysteryFinalizer = projection.rewardSurface != null;
    return true;
  }

  constructor(
    rerollCount = 0,
    modifierTiers?: ModifierTier[],
    customModifierSettings?: CustomModifierSettings,
    isCopy = false,
    coopContinuation: SelectModifierCoopContinuation = { kind: "ambient" },
    coopRewardSurface?: CoopRewardSurfaceIdentity,
    coopRewardPresentationGeneration = 0,
    private readonly baseOptionCount = 3,
    private freePicksRemaining = 1,
  ) {
    super();

    this.rerollCount = rerollCount;
    this.modifierTiers = modifierTiers;
    this.customModifierSettings = customModifierSettings;
    this.isCopy = isCopy;
    this.coopRewardSurface = coopRewardSurface;
    this.coopRewardPresentationGeneration = coopRewardPresentationGeneration;
    const continuationIdentity =
      coopContinuation.kind === "wave-boundary"
        ? resolveCoopRetainedWaveContinuationIdentity(true)
        : coopContinuation.kind === "inherited" && coopContinuation.address != null
          ? ({ kind: "retained", address: coopContinuation.address } as const)
          : ({ kind: "ambient" } as const);
    this.coopSourceAddress = continuationIdentity.kind === "retained" ? continuationIdentity.address : null;
    this.coopContinuationIdentityFailure = continuationIdentity.kind === "invalid" ? continuationIdentity.reason : null;
  }

  protected coopRewardWave(): number {
    return this.coopSourceAddress?.wave ?? globalScene.currentBattle?.waveIndex ?? -1;
  }

  protected coopRewardTurn(): number {
    return this.coopSourceAddress?.turn ?? globalScene.currentBattle?.turn ?? 0;
  }

  public override retire(): void {
    super.retire();
    this.coopWaitLease.abort();
  }

  start() {
    super.start();

    if (!this.coopContinuationIdentityIsUsable()) {
      return false;
    }

    if (this.coopRewardSurface != null && !isValidCoopRewardSurfaceIdentity(this.coopRewardSurface)) {
      failCoopSharedSession("A reward picker was constructed with an invalid ordered Mystery surface address");
      return false;
    }

    if (!this.isPlayer()) {
      return false;
    }

    // A co-op reward surface is a mechanical commit boundary, never a local UI fallback. If an
    // asynchronous teardown removed the runtime before this phase opened, continuing through the solo
    // path would roll/apply rewards on one client only. Terminate locally (the peer control plane is
    // already gone) and keep this phase parked instead.
    if (globalScene.gameMode.isCoop && getCoopController() == null) {
      failCoopSharedSession("A shared reward surface opened without its authoritative runtime.", {
        boundary: "recovery",
        reasonCode: "recovery-exhausted",
        wave: globalScene.currentBattle?.waveIndex,
        turn: globalScene.currentBattle?.turn,
      });
      return false;
    }

    if (this.coopV2ProjectedMysteryFinalizer) {
      this.coopV2ProjectedMysteryFinalizer = false;
      // The immutable surface identity is the typed proof that this reward returns to the retained Mystery
      // lifecycle. Queue the exact journal-aware finalizer before any option await or empty-surface exit can
      // end this phase. PostMysteryEncounterPhase cannot choose progression under V2; it only exposes the
      // lifecycle fence that applies the already-ordered final ME_TERMINAL and its stated successor.
      globalScene.phaseManager.pushNew("PostMysteryEncounterPhase");
    }

    // Co-op (#633): the reward screen ALTERNATES full control - the player whose turn
    // it is drives it; the partner WATCHES and mirrors the relayed picks against its
    // own identical pool (same seed -> identical options/prices/money). Resolved once
    // here; solo / non-coop keeps the original flow untouched.
    const coopController = globalScene.gameMode.isCoop ? getCoopController() : null;
    if (coopController != null && this.coopRewardOperationBinding == null) {
      this.coopRewardOperationBinding = captureCoopRewardOperationBinding();
    }
    // Capture the alternation counter this shop opened on, so its terminal advance is
    // idempotent (both clients advance locally now; this stops a double-count) (#633).
    if (coopController != null && this.coopInteractionStart < 0) {
      this.coopInteractionStart = coopController.interactionCounter();
    }

    // Co-op (#633 / #828): the OPTION authority (roll+stream vs adopt). Inside an authoritative ME this
    // is forced to the HOST (the sole engine); outside an ME it is null and the counter-parity owner
    // rolls. The PICK authority (drive vs watch) is resolved SEPARATELY below from the pinned counter -
    // inside an ME that pinned counter IS the ME counter, so the pick naturally goes to the ME OWNER.
    // Hoisted so the pick-resolution branch below shares the same option decision.
    const optionOwnerOverride = coopMeRewardOptionOwnerOverride();

    // Co-op (#633 Fix #2 / #828): is THIS client the OPTION WATCHER of this reward interaction (it
    // ADOPTS the streamed list instead of rolling)? A local roll would (a) diverge from the owner's
    // pool (party luck changes the number of seeded upgrade draws getNewModifierTypeOption consumes)
    // and (b) shift the shared RNG cursor differently, so the option watcher adopts the owner's streamed
    // list (coopAdoptOwnerRewardOptions). For a normal wave shop this is the pick watcher; inside a
    // guest-owned ME it is the HOST (option owner) that ROLLS and the GUEST (option watcher) that adopts,
    // even though the GUEST OWNS the pick. The spoof/hotseat path has no real peer, so the local human
    // always rolls (never an option watcher).
    const coopIsWatcher =
      coopController != null
      && getCoopRuntime()?.spoof == null
      && (optionOwnerOverride == null
        ? !coopController.isLocalOwnerAtCounter(this.coopInteractionStart)
        : !optionOwnerOverride); // authoritative ME: forced option owner=host => the guest adopts
    // Remember the option axis for startCoopWatch (the host on a guest-owned ME watches the pick but is
    // the option OWNER, so it must NOT adopt - it keeps its own rolled+streamed list).
    this.coopAdoptsOptions = coopIsWatcher;

    // Exact-build real-browser checkpoint: make the first ordinary wave reward an Ability Capsule
    // so the public driver deterministically exercises PARTY -> SUMMARY -> PARTY before applying it.
    // Only the option authority installs this immutable pool; its peer adopts the streamed list.
    // The build flag and URL token are both required, leaving every normal staging/production run inert.
    if (
      coopController != null
      && !coopIsWatcher
      && isCoopBrowserAbilityCapsuleFixtureActive()
      && this.coopRewardWave() === 1
      && this.coopRewardSurface == null
      && !this.rerollCount
      && !this.isCopy
    ) {
      this.customModifierSettings = {
        // Keep a harmless first card ahead of the capsule. The exact two-browser journey must
        // move the real reward cursor before applying the capsule, otherwise a one-card fixture
        // cannot prove that the watcher's cosmetic cursor follows the owner.
        guaranteedModifierTypeFuncs: [modifierTypes.POKEBALL, modifierTypes.ER_ABILITY_CAPSULE],
        fillRemaining: false,
      };
    }

    const coopBrowserPartyRewardId = getCoopBrowserPartyRewardFixtureId();
    const coopBrowserPartyRewardType =
      coopBrowserPartyRewardId == null ? null : (COOP_BROWSER_PARTY_REWARD_TYPES[coopBrowserPartyRewardId]?.() ?? null);
    if (
      coopController != null
      && !coopIsWatcher
      && coopBrowserPartyRewardType != null
      && this.coopRewardWave() === 1
      && this.coopRewardSurface == null
      && !this.rerollCount
      && !this.isCopy
    ) {
      this.customModifierSettings = {
        guaranteedModifierTypeFuncs: [modifierTypes.POKEBALL, coopBrowserPartyRewardType],
        fillRemaining: false,
      };
    }

    // Dev test-suite "start in the store" scenarios stage guaranteed reward
    // options (e.g. a Rare Candy, or a Form-Change Item that resolves to a
    // single-mon party's mega stone). consumePendingDevShop() returns null in
    // production / clean checkout, so this is inert there. Consumed by the FIRST
    // reward screen after the scenario's opening battle. NEVER in co-op: it would
    // inject non-deterministic content onto one client and desync the shared pool.
    if (coopController == null) {
      const devShop = consumePendingDevShop();
      if (devShop && devShop.length > 0) {
        this.customModifierSettings = {
          ...(this.customModifierSettings ?? {}),
          guaranteedModifierTypeFuncs: [
            ...(this.customModifierSettings?.guaranteedModifierTypeFuncs ?? []),
            ...devShop,
          ],
          fillRemaining: true,
        };
      }
    }

    if (!this.rerollCount && !this.isCopy) {
      this.updateSeed();
    } else if (this.rerollCount) {
      globalScene.reroll = false;
    }

    const party = globalScene.getPlayerParty();
    if (!this.isCopy) {
      regenerateModifierPoolThresholds(party, this.getPoolType(), this.rerollCount);
    }
    const modifierCount = this.getModifierCount();

    // Co-op WATCHER (#633 Fix #2): do NOT roll the pool - that would consume luck-divergent
    // seeded draws and shift this client's RNG cursor away from the owner's. Start empty;
    // startCoopWatch() fills typeOptions from the owner's streamed list before the screen opens.
    if (coopIsWatcher) {
      this.typeOptions = [];
    } else if (this.freePicksRemaining > 1) {
      // Keep true nested pickers off the first of multiple picks because they retain a
      // continuation copy of this phase. Ordinary Pokemon-targeted rewards are safe:
      // their party callback returns here, consumes one pick, and rearms this screen.
      // Excluding every PokemonModifierType reduced Sprint's pool mostly to balls,
      // vouchers, money, and global charms.
      const immediateOptions: ModifierTypeOption[] = [];
      for (let attempt = 0; attempt < 8 && immediateOptions.length < modifierCount; attempt++) {
        const eligible = this.getModifierTypeOptions(modifierCount + 5).filter(
          option => !this.modifierQueuesContinuation(option.type),
        );
        immediateOptions.splice(
          0,
          immediateOptions.length,
          ...getUniqueModifierTypeOptions([...immediateOptions, ...eligible]),
        );
      }
      this.typeOptions = immediateOptions.slice(0, modifierCount);
    } else {
      this.typeOptions = this.getModifierTypeOptions(modifierCount);
    }

    const modifierSelectCallback = (rowCursor: number, cursor: number) => {
      if (rowCursor < 0 || cursor < 0) {
        globalScene.ui.showText(i18next.t("battle:skipItemQuestion"), null, () => {
          globalScene.ui.setOverlayMode(
            UiMode.CONFIRM,
            () => {
              globalScene.ui.revertMode();
              const messageReady = this.coopOwningScene.ui.setMode(UiMode.MESSAGE);
              // Co-op (#633): relay the skip to the watcher, then advance the turn.
              this.coopEndMirror();
              if (this.coopRelaySend(COOP_INTERACTION_LEAVE, undefined, "skip")) {
                return;
              }
              const operationId = this.coopPendingAuthorityOperationId;
              if (
                operationId != null
                && isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability)
              ) {
                this.coopResumeAfterOwningUiTransition(messageReady, () => {
                  this.coopProveV2RewardOperationComplete(operationId);
                  if (!this.coopCommitPendingAuthorityResult(operationId)) {
                    return;
                  }
                  recordSinglePlayerInteraction("skip", COOP_INTERACTION_LEAVE);
                  super.end();
                  this.coopAdvanceInteraction();
                });
                return;
              }
              // #record-replay (single-player): capture the reward-shop LEAVE (no-op unless recording / in co-op).
              recordSinglePlayerInteraction("skip", COOP_INTERACTION_LEAVE);
              if (!this.coopCommitPendingAuthorityResult(operationId)) {
                return;
              }
              super.end();
              this.coopAdvanceInteraction();
            },
            () => this.resetModifierSelect(modifierSelectCallback),
          );
        });
        return false;
      }

      switch (rowCursor) {
        // Execute one of the options from the bottom row
        case 0:
          switch (cursor) {
            case 0:
              return this.rerollModifiers();
            case 1:
              return this.openModifierTransferScreen(modifierSelectCallback);
            // Check the party, pass a callback to restore the modifier select screen.
            case 2:
              return this.openCheckTeamScreen(modifierSelectCallback);
            case 3:
              return this.toggleRerollLock();
            case 4:
              return this.openMoodyRecycler(modifierSelectCallback);
            default:
              return false;
          }
        // Pick an option from the rewards
        case 1:
          return this.selectRewardModifierOption(cursor, modifierSelectCallback);
        // Pick an option from the shop
        default: {
          return this.selectShopModifierOption(rowCursor, cursor, modifierSelectCallback);
        }
      }
    };
    this.modifierSelectCallback = modifierSelectCallback;
    this.coopModifierSelectCallback = modifierSelectCallback;

    // Co-op (#633): only the player whose alternating turn it is drives the reward
    // screen; the partner watches and mirrors the relayed picks. Solo / non-coop falls
    // straight through to the normal interactive screen below.
    if (coopController != null) {
      // Dev / hotseat (SpoofGuest) path: the stand-in partner has no screen to drive an
      // interaction, so the local human (host) OWNS every reward screen. Only a REAL peer
      // alternates control. The counter still advances so persistence stays coherent.
      const spoofed = getCoopRuntime()?.spoof != null;
      // Co-op (#633): the PICK OWNER is resolved from the counter PINNED when this shop opened
      // (coopInteractionStart), NOT the live counter - an inbound reconcile broadcast can bump the
      // live counter mid-interaction, which would flip the owner/seq calc and make the watcher follow
      // a seq the owner stopped sending on ("cursor at the wrong spots"). #828: this is the natural
      // alternation with NO override - inside an ME the pinned counter IS the ME counter, so it already
      // resolves to the ME OWNER (the old override forcing host=owner is gone; only the OPTION axis is
      // forced to the host now, via coopIsWatcher above).
      const ownsThisShop = coopController.isLocalOwnerAtCounter(this.coopInteractionStart);
      const parity = ((this.coopInteractionStart % 2) + 2) % 2;
      coopLog(
        "reward",
        `owner/watcher decision: pinnedStart=${this.coopInteractionStart} liveCounter=${coopController.interactionCounter()} parity=${parity} role=${coopController.role} pick=${spoofed || ownsThisShop ? "OWNER" : "WATCHER"} option=${coopIsWatcher ? "ADOPT" : "ROLL"} spoof=${spoofed}`,
      );
      // Co-op (#633 Fix #2 / #828): the OPTION OWNER streams its rolled list so the option WATCHER
      // adopts it instead of re-rolling (party luck / a diverged ME engine would diverge the pool + the
      // shared RNG cursor). For a normal wave shop the option owner == the pick owner; inside a
      // guest-owned ME the HOST is the option owner but the pick WATCHER, so stream here - BEFORE the
      // pick branch - whenever we rolled (!coopIsWatcher), regardless of the pick role. Not sent in the
      // spoof/hotseat path (no real peer watcher).
      if (!coopIsWatcher && !spoofed) {
        this.coopSendRewardOptions();
      }
      // #839 shop-pick-commit barrier: BOTH clients ARRIVE at the shop the instant they reach it. The
      // owner is allowed to walk all the way TO the shop, but must not COMMIT a pick until the partner
      // has ALSO reached it (the reciprocal guard the reward-shop asymmetry lacked: the owner could
      // finish the fight + enter the NEXT fight while the partner was still finishing the previous one).
      this.coopShopArrive();
      if (spoofed || ownsThisShop) {
        coopLog(
          "reward",
          `OWNER drives reward screen (start=${this.coopInteractionStart} role=${coopController.role} spoof=${spoofed} adoptsOptions=${coopIsWatcher} wave=${this.coopRewardWave()})`,
        );
        // The OWNER WAITS at the barrier until the partner reaches the shop, THEN opens the pickable
        // screen (a dead partner resolves the wait via the anti-hang timeout so the owner never hangs).
        void this.coopOpenOwnerShopAfterBarrier(modifierSelectCallback, coopIsWatcher, spoofed);
      } else {
        coopLog(
          "reward",
          `WATCHER waits for partner's reward picks (start=${this.coopInteractionStart} role=${coopController.role} wave=${this.coopRewardWave()})`,
        );
        // #800 (live "it's not letting me pick anything"): the mirrored screen looks EXACTLY like
        // the watcher's own, so blocked input reads as a bug. Say whose turn it is, plainly.
        try {
          globalScene.ui.showText(
            `${coopController.partnerName ?? "Your partner"}'s turn: they are picking the rewards. Your picks come next screen.`,
            null,
            undefined,
            4000,
          );
        } catch {
          /* cosmetic */
        }
        void this.startCoopWatch();
      }
      return;
    }

    this.resetModifierSelect(modifierSelectCallback);
  }

  /** Refuse a retained wave surface whose immutable construction identity was lost or ambiguous. */
  protected coopContinuationIdentityIsUsable(): boolean {
    if (this.coopContinuationIdentityFailure == null) {
      return true;
    }
    coopWarn("reward", `${this.coopContinuationIdentityFailure} - refusing mutable ambient reward address`);
    failCoopSharedSession(this.coopContinuationIdentityFailure, {
      boundary: "surface",
      reasonCode: "continuation-failed",
    });
    return false;
  }

  // Pick a modifier from among the rewards and apply it
  private selectRewardModifierOption(cursor: number, modifierSelectCallback: ModifierSelectCallback): boolean {
    if (this.typeOptions.length === 0) {
      globalScene.ui.clearText();
      const messageReady = this.coopOwningScene.ui.setMode(UiMode.MESSAGE);
      // Co-op (#633): no reward to pick is the same as leaving - relay + advance.
      this.coopEndMirror();
      if (this.coopRelaySend(COOP_INTERACTION_LEAVE, undefined, "skip")) {
        return true;
      }
      const operationId = this.coopPendingAuthorityOperationId;
      if (operationId != null && isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability)) {
        this.coopResumeAfterOwningUiTransition(messageReady, () => {
          this.coopProveV2RewardOperationComplete(operationId);
          if (!this.coopCommitPendingAuthorityResult(operationId)) {
            return;
          }
          recordSinglePlayerInteraction("skip", COOP_INTERACTION_LEAVE);
          super.end();
          this.coopAdvanceInteraction();
        });
        return true;
      }
      // #record-replay (single-player): no reward to pick is a LEAVE (no-op unless recording / in co-op).
      recordSinglePlayerInteraction("skip", COOP_INTERACTION_LEAVE);
      if (!this.coopCommitPendingAuthorityResult(operationId)) {
        return true;
      }
      super.end();
      this.coopAdvanceInteraction();
      return true;
    }
    const modifierType = this.typeOptions[cursor].type;
    this.selectedRewardCursor = cursor;
    // Co-op (#633): capture the free-reward pick so it is relayed to the watcher once
    // any party target / sub-option is resolved (or immediately for a non-party item).
    this.coopBeginPending("reward", cursor, 1);
    // #record-replay (single-player): capture the reward pick (the chosen option row). Recorded at the
    // decision point (behavior-preserving passive push); a hard no-op unless recording / in co-op. A
    // party-target reward's resolved slot is a DOCUMENTED replay-gap (the loader picks a non-party reward).
    recordSinglePlayerInteraction("reward", cursor);
    return this.applyChosenModifier(modifierType, -1, modifierSelectCallback, `reward:${cursor}`);
  }

  // Pick a modifier from the shop and apply it
  private selectShopModifierOption(
    rowCursor: number,
    cursor: number,
    modifierSelectCallback: ModifierSelectCallback,
  ): boolean {
    const shopOptions = getPlayerShopModifierTypeOptionsForWave(
      this.coopRewardWave(),
      globalScene.getWaveMoneyAmount(1),
    );
    const shopOption =
      shopOptions[
        rowCursor > 2 || shopOptions.length <= SHOP_OPTIONS_ROW_LIMIT ? cursor : cursor + SHOP_OPTIONS_ROW_LIMIT
      ];
    // #854: an out-of-range relayed shop cursor (a stale/superseded pick, or a pool divergence) must
    // NEVER crash the WATCHER on `shopOption.type` of undefined (the reward-branch sibling of the
    // out-of-range guard in applyRelayedRewardAction). On the watcher, ignore it + keep waiting for the
    // authoritative terminal; the owner path can't produce this from real UI, but degrade safely there too.
    if (shopOption == null) {
      if (this.coopWatcher) {
        coopWarn(
          "reward",
          `WATCHER ignoring OUT-OF-RANGE relayed shop cursor row=${rowCursor} cursor=${cursor} (stock=${shopOptions.length}) `
            + "- stale/divergent pick; keep waiting for the authoritative terminal (#854)",
        );
        return false;
      }
      globalScene.ui.playError();
      return false;
    }
    const modifierType = shopOption.type;
    // Apply Black Sludge to healing item cost
    const healingItemCost = new NumberHolder(shopOption.cost);
    globalScene.applyModifier(HealShopCostModifier, true, healingItemCost);
    healingItemCost.value = Math.floor(healingItemCost.value * customItemShopCostMultiplier("healing-shop"));
    const cost = healingItemCost.value;

    if (globalScene.money < cost && !Overrides.WAIVE_ROLL_FEE_OVERRIDE) {
      globalScene.ui.playError();
      return false;
    }

    // Co-op (#633): capture the shop purchase (row+cursor identify the option on the
    // watcher's identical stock) so it is relayed once any party target is resolved.
    this.coopBeginPending("shop", cursor, rowCursor);
    return this.applyChosenModifier(modifierType, cost, modifierSelectCallback, `shop:${rowCursor}:${cursor}`);
  }

  /**
   * The UiMode the shop returns to after the party-target menu closes.
   * BiomeShopPhase (#440) overrides this to UiMode.BIOME_SHOP so the bespoke
   * grid re-appears after assigning a held item / TM, instead of the vanilla
   * reward screen.
   */
  protected getModifierSelectMode(): UiMode {
    return UiMode.MODIFIER_SELECT;
  }

  // Apply a chosen modifier: do an effect or open the party menu
  protected applyChosenModifier(
    modifierType: ModifierType,
    cost: number,
    modifierSelectCallback: ModifierSelectCallback,
    offerKey: string,
  ): boolean {
    if (modifierType instanceof PokemonModifierType) {
      if (modifierType instanceof FusePokemonModifierType) {
        this.openFusionMenu(modifierType, cost, modifierSelectCallback);
      } else {
        this.openModifierMenu(modifierType, cost, modifierSelectCallback, offerKey);
      }
    } else {
      // Co-op (#633): a non-party item resolves immediately - relay the pick now (the
      // party-target items relay from their menu callbacks once the slot is chosen).
      if (this.coopFlushPending([], cost)) {
        return cost === -1;
      }
      this.applyModifier(modifierType.newModifier()!, cost);
    }
    return cost === -1;
  }

  // Reroll rewards
  private rerollModifiers() {
    const replacementRule = getMoodyCoordinatorRewardReplacementRule(
      "reroll",
      this.getRerollCost(globalScene.lockModifierTiers),
      0,
    );
    const rerollCost = replacementRule.cost;
    if (replacementRule.disabled) {
      globalScene.ui.playError();
      return false;
    }
    if (rerollCost < 0 || globalScene.money < rerollCost) {
      globalScene.ui.playError();
      return false;
    }
    // Publish the intent before mutation. A guest owner stays parked; only the host executes the reroll.
    this.coopOwnerPostMoney = Overrides.WAIVE_ROLL_FEE_OVERRIDE ? -1 : Math.trunc(globalScene.money - rerollCost);
    if (this.coopRelaySend(COOP_INTERACTION_REROLL, undefined, "reroll")) {
      return true;
    }
    globalScene.reroll = true;
    if (!Overrides.WAIVE_ROLL_FEE_OVERRIDE) {
      if (this.coopWatcher && this.coopAdoptsOptions && this.coopRelayedMoney >= 0) {
        // Co-op (#698): the OWNER is authoritative - SET the streamed post-reroll money instead of
        // recomputing/subtracting (avoids per-client cost divergence + double-deduct after a resync).
        // #828: only a TRUE watcher (it also ADOPTS the owner's options) adopts the relayed money; the
        // HOST as a guest-owned-ME reward pick WATCHER is the option OWNER + the authoritative engine, so
        // it deducts its OWN money (a mid-ME host money change the stale guest never saw is not lost).
        globalScene.money = this.coopRelayedMoney;
      } else {
        globalScene.money -= rerollCost;
      }
      globalScene.updateMoneyText();
      globalScene.animateMoneyChanged(false);
    }
    const operationId = this.coopPendingAuthorityOperationId;
    // Construct the successor while this action still owns the queue, but do not start it before the
    // immutable result is retained. Authority V2 closes the old public handler first, then commits, then
    // shifts into the freshly-authorized presentation.
    globalScene.phaseManager.unshiftNew(
      "SelectModifierPhase",
      this.rerollCount + 1,
      this.typeOptions.map(o => o.type?.tier).filter(t => t !== undefined) as ModifierTier[],
      undefined,
      false,
      { kind: "inherited", address: this.coopSourceAddress },
      this.coopRewardSurface,
      0,
      this.baseOptionCount,
      this.freePicksRemaining,
    );
    globalScene.ui.clearText();
    if (operationId != null && isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability)) {
      const messageReady = this.coopOwningScene.ui.setMode(UiMode.MESSAGE);
      this.coopResumeAfterOwningUiTransition(messageReady, () => {
        this.coopProveV2RewardOperationComplete(operationId);
        if (this.coopCommitPendingAuthorityResult(operationId)) {
          super.end();
        }
      });
    } else {
      if (!this.coopCommitPendingAuthorityResult(operationId)) {
        return true;
      }
      globalScene.ui.setMode(UiMode.MESSAGE).then(() => super.end());
    }
    // #record-replay (single-player): capture the reroll (a fresh SelectModifierPhase follows with its
    // own reward/skip interaction). No-op unless recording / in co-op.
    recordSinglePlayerInteraction("reroll", COOP_INTERACTION_REROLL);
    globalScene.playSound("se/buy");
    return true;
  }

  public recycleMoodyRewards(destroyedIndices: readonly number[]): boolean {
    const recycled = recycleMoodyCoordinatorRewardOptions(this.typeOptions, destroyedIndices);
    if (!recycled) {
      globalScene.ui.playError();
      return false;
    }
    const handler = globalScene.ui.getHandler() as { setModifiers?: (options: ModifierTypeOption[]) => void };
    handler.setModifiers?.(this.typeOptions);
    return true;
  }

  private openMoodyRecycler(modifierSelectCallback: ModifierSelectCallback): boolean {
    const sacrificeCount = getMoodyCoordinatorRecyclerSelectionCount();
    if (this.typeOptions.length <= sacrificeCount) {
      globalScene.ui.playError();
      return false;
    }
    void globalScene.ui
      .requestMoodyRecycler({
        kind: "recycler",
        title: "RECYCLER",
        prompt: `Destroy ${sacrificeCount === 1 ? "one offer" : `${sacrificeCount} offers`}. The remaining offers receive improved weighting.`,
        confirmLabel: "destroy and reroll",
        cancellable: true,
        minSelections: sacrificeCount,
        maxSelections: sacrificeCount,
        options: this.typeOptions.map((option, index) => ({
          id: String(index),
          label: option.type.name,
          description: `Base tier: ${ModifierTier[option.type.tier] ?? option.type.tier}`,
          consequenceLines: ["This offer is destroyed permanently.", "The other reward offers are improved."],
        })),
      })
      .then(result => {
        const indices = result.action === "confirm" ? result.selectedIds.map(Number).filter(Number.isSafeInteger) : [];
        if (indices.length === sacrificeCount) {
          this.recycleMoodyRewards(indices);
        }
        this.resetModifierSelect(modifierSelectCallback);
      })
      .catch(() => this.resetModifierSelect(modifierSelectCallback));
    return true;
  }

  /**
   * Open the shop's "Check Team" (PARTY/CHECK) sub-screen. Co-op (#633 B9b): the WATCHER must
   * NEVER open PARTY - the shop mirror session is bound to MODIFIER_SELECT, so opening PARTY
   * un-blocks the watcher's local input and would let it mutate the shared party off-script. It
   * stays on its watch loop and applies the owner's relayed CHECK ops (applyRelayedCheckOp)
   * instead. `coopWatcher` is true ONLY on the watcher (false in solo / host-owner / lockstep),
   * so this open is byte-identical to the previous inline `case 2:` everywhere but the watcher.
   */
  private openCheckTeamScreen(modifierSelectCallback: ModifierSelectCallback): boolean {
    if (this.coopWatcher) {
      // WATCHER short-circuit: never open PARTY/CHECK (would un-block local input + let the
      // watcher mutate the shared party off-script). It stays on its watch loop and applies the
      // owner's relayed CHECK ops instead. Only reached in co-op on the watcher.
      coopLog("party", `WATCHER openCheckTeam SHORT-CIRCUIT seq=${this.coopInteractionStart} (stays on watch loop)`);
      return true;
    }
    this.openRewardPartySurface(PartyUiMode.CHECK, -1, () => {
      this.resetModifierSelect(modifierSelectCallback);
    });
    return true;
  }

  /**
   * Open a reward-owned PARTY child without retiring the shop handler underneath it. In co-op the
   * ordinary Phaser fade is not a correctness boundary: a throttled/lost delayed callback previously
   * left MODIFIER_SELECT visible with its one-shot action latch already consumed. Bound the transition
   * to this exact phase so every party-target reward either becomes actionable or fails the shared
   * session explicitly instead of parking forever.
   */
  private openRewardPartySurface(...args: any[]): void {
    const ui = this.coopOwningScene.ui;
    if (!this.coopOwningScene.gameMode.isCoop) {
      void ui.setModeWithoutClear(UiMode.PARTY, ...args);
      return;
    }
    const stillOwnsSurface = (): boolean =>
      this.coopOwningScene.currentBattle != null && this.coopOwningScene.phaseManager.getCurrentPhase() === this;
    const transition = ui.setModeWithoutClearBoundedWhen(UiMode.PARTY, 2_000, stillOwnsSurface, ...args);
    void transition.then(result => {
      this.coopResumeOnOwningRuntime(() => {
        coopLog("reward", `nested PARTY transition ${result} phaseCurrent=${stillOwnsSurface()}`);
        if (result === "superseded" && stillOwnsSurface()) {
          failCoopSharedSession("A reward-owned party selector could not install its exact UI control surface");
        }
      });
    });
  }

  /**
   * Co-op (#633 B9b): called by PartyUiHandler (via coopReportCheckToPhase) when an OWNER
   * "Check Team" party mutation resolves, to relay it on this shop's pinned interaction seq.
   * Hard no-op off the pinned owner / outside co-op (coopRelaySend gates on isLocalOwnerAtCounter).
   * `op` is a COOP_CHECK_OP_*; `data` is its payload (slots / codepoints / form index).
   */
  public coopReportCheckMutation(op: number, data: number[], presentationReady?: Promise<unknown>): void {
    const publish = (): void => {
      if (this.coopRelaySend(0, [COOP_ACT_CHECK, op, ...data], "check")) {
        return;
      }
      const operationId = this.coopPendingAuthorityOperationId;
      this.coopProveV2RewardOperationComplete(operationId);
      this.coopCommitPendingAuthorityResult(operationId);
    };
    if (presentationReady == null) {
      publish();
      return;
    }
    void presentationReady.then(
      () => this.coopResumeOnOwningRuntime(publish),
      error =>
        this.coopResumeOnOwningRuntime(() =>
          failCoopSharedSession(`Check Team reorder could not install its authoritative field: ${String(error)}`),
        ),
    );
  }

  // Transfer modifiers among party pokemon
  private openModifierTransferScreen(modifierSelectCallback: ModifierSelectCallback) {
    this.openRewardPartySurface(
      PartyUiMode.MODIFIER_TRANSFER,
      -1,
      (fromSlotIndex: number, itemIndex: number, itemQuantity: number, toSlotIndex: number) => {
        if (
          toSlotIndex !== undefined
          && fromSlotIndex < 6
          && toSlotIndex < 6
          && fromSlotIndex !== toSlotIndex
          && itemIndex > -1
        ) {
          // Co-op (#633): relay the resolved transfer so the watcher mirrors it on its
          // identical party (same held items), then apply it locally.
          if (
            this.coopRelaySend(0, [COOP_ACT_TRANSFER, fromSlotIndex, itemIndex, itemQuantity, toSlotIndex], "transfer")
          ) {
            return;
          }
          this.applyTransfer(fromSlotIndex, itemIndex, itemQuantity, toSlotIndex);
          const operationId = this.coopPendingAuthorityOperationId;
          this.coopProveV2RewardOperationComplete(operationId);
          this.coopCommitPendingAuthorityResult(operationId);
        } else {
          this.resetModifierSelect(modifierSelectCallback);
        }
      },
      PartyUiHandler.FilterItemMaxStacks,
    );
    return true;
  }

  /**
   * Apply a held-item transfer (shared by the owner's transfer-menu callback and the
   * watcher's replay). Pure state mutation - no reward-screen UI - so it is safe to run
   * on the watcher (which has no MODIFIER_SELECT open). Co-op (#633).
   */
  private applyTransfer(fromSlotIndex: number, itemIndex: number, itemQuantity: number, toSlotIndex: number): void {
    const party = globalScene.getPlayerParty();
    if (fromSlotIndex >= 6 || toSlotIndex >= 6 || fromSlotIndex === toSlotIndex || itemIndex < 0) {
      return;
    }
    const itemModifiers = globalScene.findModifiers(
      m =>
        m instanceof PokemonHeldItemModifier
        && isPlayerManagedHeldItemTransferable(m)
        && m.pokemonId === party[fromSlotIndex].id,
    ) as PokemonHeldItemModifier[];
    const itemModifier = itemModifiers[itemIndex];
    if (itemModifier == null) {
      return;
    }
    globalScene.tryTransferHeldItemModifier(
      itemModifier,
      party[toSlotIndex],
      true,
      itemQuantity,
      undefined,
      undefined,
      false,
    );
  }

  // Toggle reroll lock
  private toggleRerollLock() {
    const rerollCost = this.getRerollCost(globalScene.lockModifierTiers);
    if (rerollCost < 0) {
      // Reroll lock button is also disabled when reroll is disabled
      if (!this.coopWatcher) {
        globalScene.ui.playError();
      }
      return false;
    }
    // Co-op: send the intent before changing the lock. A guest owner waits for the host result.
    if (this.coopRelaySend(0, [COOP_ACT_LOCK], "lock")) {
      return true;
    }
    globalScene.lockModifierTiers = !globalScene.lockModifierTiers;
    // #record-replay (single-player): capture the reroll-lock toggle (engine state the next reward-pool
    // roll reads, so a faithful replay must reproduce it). No-op unless recording / in co-op.
    recordSinglePlayerInteraction("lock", 0, [COOP_ACT_LOCK]);
    // The WATCHER has no MODIFIER_SELECT handler open - mutate the flag only, skip UI.
    if (!this.coopWatcher) {
      const uiHandler = globalScene.ui.getHandler() as ModifierSelectUiHandler;
      uiHandler.setRerollCost(this.getRerollCost(globalScene.lockModifierTiers));
      uiHandler.updateLockRaritiesText();
      uiHandler.updateRerollCostText();
    }
    const operationId = this.coopPendingAuthorityOperationId;
    this.coopProveV2RewardOperationComplete(operationId);
    if (!this.coopCommitPendingAuthorityResult(operationId)) {
      return true;
    }
    return false;
  }

  /** Whether applying this item deliberately leaves a back-out-safe copy of the current shop. */
  protected modifierQueuesContinuation(modifierType: ModifierType): boolean {
    return (
      modifierType instanceof RememberMoveModifierType
      || modifierType instanceof TmModifierType
      || modifierType instanceof ErLearnersShroomModifierType
      || modifierType instanceof ErTmCaseModifierType
      || modifierType instanceof ErAbilityCapsuleModifierType
      || modifierType instanceof ErGreaterAbilityCapsuleModifierType
      || modifierType instanceof ErGreaterAbilityRandomizerModifierType
      || modifierType instanceof ErGreaterMoveRandomizerModifierType
      || modifierType instanceof ErDexNavModifierType
    );
  }

  /**
   * Resolve the interaction child synchronously queued by this concrete modifier result. A move-learn
   * operation exists only for a full moveset; empty-slot learns are deterministic material and therefore
   * proceed directly to the ordinary reward/Mystery successor without manufacturing an input surface.
   */
  private coopModifierFollowUp(modifier: Modifier): CoopInteractionSuccessorRef | undefined {
    const wave = this.coopRewardWave();
    const turn = this.coopRewardTurn();
    const modifierType = modifier.type;
    if (
      modifierType instanceof ErAbilityCapsuleModifierType
      || modifierType instanceof ErGreaterAbilityCapsuleModifierType
      || modifierType instanceof ErGreaterAbilityRandomizerModifierType
      || modifierType instanceof ErDexNavModifierType
    ) {
      return { kind: "ability", wave, turn };
    }
    if (
      !(modifierType instanceof RememberMoveModifierType)
      && !(modifierType instanceof TmModifierType)
      && !(modifierType instanceof ErLearnersShroomModifierType)
      && !(modifierType instanceof ErTmCaseModifierType)
    ) {
      return;
    }
    const pokemonId = "pokemonId" in modifier && typeof modifier.pokemonId === "number" ? modifier.pokemonId : null;
    const target = pokemonId == null ? null : globalScene.getPlayerParty().find(pokemon => pokemon.id === pokemonId);
    if (target == null || target.getMoveset().length < target.getMaxMoveCount()) {
      return;
    }
    return { kind: "learn-move", wave, turn };
  }

  /**
   * Renderer-only counterpart of the modifier's queued phase effect. The complete host result has already
   * installed every gameplay mutation before this runs, so the guest must never call addModifier/apply a
   * second time. It recreates only the follow-up surface that the authoritative modifier queued.
   *
   * @returns true when the projected follow-up owns a back-out-safe shop continuation.
   */
  protected queueCoopProjectedModifierFollowUp(
    modifierType: ModifierType,
    slotIndex: number,
    option: number,
    cost: number,
    offerKey: string,
  ): boolean {
    const v2ProjectsAbilitySurface =
      getCoopController()?.role === "guest"
      && isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability);
    // Dex Nav has no Pokemon target and its relayed reward payload therefore carries slot=-1. It must be
    // classified before the ordinary target guard; otherwise the replica returns `continuation=false`,
    // advances into NewBattlePhase, and races the still-open authoritative two-pick surface.
    if (modifierType instanceof ErDexNavModifierType) {
      if (!v2ProjectsAbilitySurface) {
        const { seq, watcher } = this.coopAbilityContext();
        globalScene.phaseManager.unshiftNew("ErDexNavPhase", 0, seq, watcher);
      }
      globalScene.phaseManager.unshiftPhase(this.copy());
      return true;
    }
    const target = globalScene.getPlayerParty()[slotIndex];
    if (target == null) {
      return false;
    }

    let queued = true;
    if (modifierType instanceof TmModifierType) {
      globalScene.phaseManager.unshiftNew("LearnMovePhase", slotIndex, modifierType.moveId, LearnMoveType.TM);
    } else if (modifierType instanceof RememberMoveModifierType) {
      const moveId = target.getLearnableLevelMoves()[option];
      if (moveId == null) {
        return false;
      }
      globalScene.phaseManager.unshiftNew("LearnMovePhase", slotIndex, moveId, LearnMoveType.MEMORY, cost);
    } else if (modifierType instanceof ErLearnersShroomModifierType) {
      const moveId = target.getErLearnableShroomMoves()[option];
      if (moveId == null) {
        return false;
      }
      globalScene.phaseManager.unshiftNew("LearnMovePhase", slotIndex, moveId, LearnMoveType.MEMORY, cost);
    } else if (modifierType instanceof ErTmCaseModifierType) {
      const moveId = target.getErTmCaseMoves()[option];
      if (moveId == null) {
        return false;
      }
      globalScene.phaseManager.unshiftNew("LearnMovePhase", slotIndex, moveId, LearnMoveType.TM);
    } else if (modifierType instanceof PokemonAddMoveSlotModifierType) {
      const moveId = target.getLearnableLevelMoves()[option];
      if (moveId == null) {
        return false;
      }
      // The host result already contains the raised move cap. This is only the deterministic learn UI tail;
      // unlike the interactive items below it does not keep a back-out continuation copy.
      globalScene.phaseManager.unshiftNew("LearnMovePhase", slotIndex, moveId, LearnMoveType.MEMORY);
    } else if (modifierType instanceof ErAbilityCapsuleModifierType) {
      if (!v2ProjectsAbilitySurface) {
        const { seq, watcher } = this.coopAbilityContext();
        globalScene.phaseManager.unshiftNew("ErAbilityCapsulePhase", slotIndex, seq, watcher);
      }
    } else if (modifierType instanceof ErGreaterAbilityCapsuleModifierType) {
      if (!v2ProjectsAbilitySurface) {
        const { seq, watcher } = this.coopAbilityContext();
        globalScene.phaseManager.unshiftNew("ErGreaterAbilityCapsulePhase", slotIndex, seq, watcher);
      }
    } else if (modifierType instanceof ErGreaterAbilityRandomizerModifierType) {
      if (!v2ProjectsAbilitySurface) {
        const { seq, watcher } = this.coopAbilityContext();
        globalScene.phaseManager.unshiftNew(
          "ErGreaterAbilityRandomizerPhase",
          slotIndex,
          seq,
          watcher,
          this.getGreaterAbilityRandomizerChoiceCache(offerKey),
        );
      }
    } else {
      queued = false;
    }

    const continuation = queued && this.modifierQueuesContinuation(modifierType);
    if (continuation) {
      globalScene.phaseManager.unshiftPhase(this.copy());
    }
    return continuation;
  }

  /**
   * Apply the effects of the chosen modifier
   * @param modifier - The modifier to apply
   * @param cost - The cost of the modifier if it was purchased, or -1 if selected as the modifier reward
   * @param playSound - Whether the 'obtain modifier' sound should be played when adding the modifier.
   */
  protected applyModifier(modifier: Modifier, cost = -1, playSound = false): boolean {
    if (modifier instanceof EvolutionItemModifier) {
      // A free reward consumes its parent and is allowed to enter wave N+1. Paid market applications retain
      // the current shop, so they must not inherit that broader successor edge through an evolve-move picker.
      modifier.coopAllowNextWaveStart = globalScene.gameMode.isCoop && cost === -1;
      modifier.giveBack = { option: new ModifierTypeOption(modifier.type, 0), cost };
      const operationId = this.coopPendingAuthorityOperationId;
      if (
        cost === -1
        && operationId != null
        && getCoopController()?.role === "host"
        && isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability)
      ) {
        this.coopPendingEvolutionSettlementOperationId = operationId;
        modifier.coopRewardOperationId = operationId;
        modifier.coopSettleRewardEvolution = (presentation, requiresLearnMoveDecision) => {
          if (this.coopPendingEvolutionSettlementOperationId !== operationId) {
            failCoopSharedSession(`Evolution reward ${operationId} lost its exact settlement owner`);
            return false;
          }
          this.coopPendingEvolutionSettlementOperationId = null;
          this.coopPendingAuthorityPresentation = structuredClone(presentation);
          this.coopPendingAuthorityNextInteraction = requiresLearnMoveDecision
            ? { kind: "learn-move", wave: this.coopRewardWave(), turn: this.coopRewardTurn() }
            : undefined;
          // Evolution is the action's real asynchronous terminal. Record that exact phase-owned proof
          // before asking the authority log to reserve the result and its successor atomically; the live
          // seam deliberately rejects a complete-looking post-image whose consumer has not yet settled.
          this.coopProveV2RewardOperationComplete(operationId);
          const committed = this.coopCommitPendingAuthorityResult(operationId);
          if (committed) {
            this.coopAdvanceInteraction();
          }
          return committed;
        };
      }
    }
    const formTarget =
      modifier instanceof PokemonFormChangeItemModifier
        ? globalScene.getPlayerParty().find(pokemon => pokemon.id === modifier.pokemonId)
        : undefined;
    const preFormIndex = formTarget?.formIndex;
    const result = globalScene.addModifier(modifier, false, playSound, undefined, undefined, cost);
    this.coopPendingAuthorityNextInteraction = result ? this.coopModifierFollowUp(modifier) : undefined;
    this.coopPendingAuthorityPresentation = undefined;
    if (result && formTarget != null && preFormIndex != null) {
      const formChange = globalScene.resolvePokemonFormChange(formTarget, SpeciesFormChangeItemTrigger);
      const targetFormIndex =
        formChange == null ? -1 : formTarget.species.forms.findIndex(form => form.formKey === formChange.formKey);
      if (targetFormIndex >= 0 && targetFormIndex !== preFormIndex) {
        this.coopPendingAuthorityPresentation = {
          k: "formChange",
          bi: formTarget.getBattlerIndex(),
          actor: { side: "player", pokemonId: formTarget.id },
          speciesId: formTarget.species.speciesId,
          preFormIndex,
          formIndex: targetFormIndex,
          presentation: "evolution",
          animate: true,
        };
      }
    }
    // Causal reward trace: record the exact generated identity + resolved holder and whether the engine
    // accepted it on EACH side. A type-id-only log cannot distinguish two BERRY variants, and the live
    // wave-15 divergence was exactly one host-only berry hidden behind shifted sorted modifier arrays.
    // Reward application is cold (one line per pick) and the detail is debug-only.
    if (globalScene.gameMode.isCoop && isCoopDebug()) {
      const held = modifier instanceof PokemonHeldItemModifier ? modifier : null;
      const holderSlot =
        held == null ? -1 : globalScene.getPlayerParty().findIndex(pokemon => pokemon.id === held.pokemonId);
      const pregen =
        "getPregenArgs" in modifier.type && typeof modifier.type.getPregenArgs === "function"
          ? modifier.type.getPregenArgs()
          : [];
      coopLog(
        "reward",
        `APPLY_RESULT pin=${this.coopInteractionStart} side=${this.coopWatcher ? "watcher" : "owner"} `
          + `type=${modifier.type.id} class=${modifier.constructor.name} pregen=[${pregen.join(",")}] `
          + `holderSlot=${holderSlot} holderId=${held?.pokemonId ?? -1} stack=${"stackCount" in modifier ? modifier.stackCount : -1} `
          + `accepted=${result} cost=${cost}`,
      );
    }
    // Queue a copy of this phase when applying a TM, Memory Mushroom, or ER
    // Learner's Shroom. If the player selects one of these, then escapes out of
    // the move-learn without consuming it, they are returned to the shop in the
    // same state. The Learner's Shroom (#404) is modeled on remember-move
    // (LearnMoveType.MEMORY) and was missing here, so backing out of its
    // move-select consumed it without granting a move (#25). The successful-learn
    // cleanup (learn-move-phase MEMORY branch) removes this copy.
    //
    // The ER Ability Capsule joins this list: its apply() unshifts ErAbilityCapsulePhase
    // (the option-select + run-unlock innate sub-picker), which runs BEFORE this copy and
    // removes it (tryRemovePhase) only once a choice is committed - so backing out of the
    // capsule's choice / sub-picker re-offers the capsule, identical to #25.
    const queuesContinuation = this.modifierQueuesContinuation(modifier.type);
    if (queuesContinuation) {
      globalScene.phaseManager.unshiftPhase(this.copy());
    }

    if (cost === -1 && result && this.freePicksRemaining > 1 && !queuesContinuation) {
      this.freePicksRemaining--;
      if (this.selectedRewardCursor >= 0 && this.selectedRewardCursor < this.typeOptions.length) {
        this.typeOptions.splice(this.selectedRewardCursor, 1);
      }
      this.selectedRewardCursor = -1;
      globalScene.ui.clearText();
      this.resetModifierSelect(this.modifierSelectCallback ?? (() => false));
      return true;
    }

    if (cost !== -1 && !(modifier.type instanceof RememberMoveModifierType)) {
      if (result) {
        if (!Overrides.WAIVE_ROLL_FEE_OVERRIDE) {
          if (this.coopWatcher && this.coopAdoptsOptions && this.coopRelayedMoney >= 0) {
            // Co-op (#698): the OWNER is authoritative - SET the streamed post-buy money instead of
            // recomputing/subtracting (avoids per-client cost divergence + double-deduct after a resync).
            // #828: only a TRUE watcher (it also ADOPTS the owner's options) adopts the relayed money; the
            // HOST as a guest-owned-ME reward pick WATCHER is the option OWNER + the authoritative engine,
            // so it deducts its OWN money (a mid-ME host money change the stale guest never saw is not lost).
            globalScene.money = this.coopRelayedMoney;
          } else {
            globalScene.money -= cost;
          }
          globalScene.updateMoneyText();
          globalScene.animateMoneyChanged(false);
        }
        globalScene.playSound("se/buy");
        // Co-op (#633): the WATCHER has no MODIFIER_SELECT handler open (it shows a
        // "partner is choosing" message) - the money is still deducted above to stay in
        // sync, but the reward-screen cost text must NOT be touched (it would crash on
        // the message handler). The OWNER and solo path repaint as before.
        if (!this.coopWatcher) {
          (globalScene.ui.getHandler() as ModifierSelectUiHandler).updateCostText();
        }
        const operationId = this.coopPendingAuthorityOperationId;
        this.coopProveV2RewardOperationComplete(operationId);
        if (!this.coopCommitPendingAuthorityResult(operationId)) {
          return false;
        }
      } else {
        // A rejected add is not an authoritative result. In particular, a market watcher must not ACK
        // the retained operation or adopt its money after its local materialization failed. An owner has
        // already exposed an intent at this point, so terminate the shared run instead of leaving that
        // intent eligible for a later, unrelated commit.
        if (this.coopPendingAuthorityOperationId != null && !this.coopWatcher) {
          failCoopSharedSession(`Reward operation ${this.coopPendingAuthorityOperationId} was rejected locally`);
          return false;
        }
        globalScene.ui.playError();
      }
    } else {
      const operationId = this.coopPendingAuthorityOperationId;
      // Co-op (#633): the reward screen is closing - stop mirroring the cursor (a queued
      // move-learn continuation re-opens it via the copy phase, which re-begins the mirror).
      this.coopEndMirror();
      globalScene.ui.clearText();
      const finish = (): void => {
        if (this.coopPendingEvolutionSettlementOperationId === operationId) {
          // EvolutionPhase must run before the host result can exist. Retire this input owner without
          // advancing the interaction; the exact async settlement callback commits and advances once.
          this.coopEndOwningPhaseIfCurrent("deferred evolution reward settlement");
          return;
        }
        this.coopProveV2RewardOperationComplete(operationId);
        if (!this.coopCommitPendingAuthorityResult(operationId)) {
          return;
        }
        // addModifier() can synchronously hand control to an authoritative sub-picker (for example the
        // Ability Capsule) while the reward phase's MESSAGE transition is still settling. Phase.end() is
        // process-global: calling it from this now-obsolete parent would shift the *current child* out of
        // the queue and orphan the exact V2 result it is waiting to consume. End only when this object still
        // owns the scheduler; otherwise the already-current child is the intended continuation.
        this.coopEndOwningPhaseIfCurrent("free reward terminal");
        // Co-op (#633): picking a free reward that does NOT queue a move-learn
        // continuation ends the whole interaction -> advance the alternation turn
        // (host-authoritative; a no-op off the host / outside co-op).
        if (!queuesContinuation) {
          this.coopAdvanceInteraction();
        }
      };
      if (operationId != null && isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability)) {
        // The UI transition belongs to the phase's immutable scene, and its Promise continuation must mutate
        // that same browser's PhaseManager. A shared-process two-engine scheduler can make the peer ambient
        // while the tween resolves; using ambient globalScene here recorded the right terminal proof but
        // called super.end() against the wrong queue, leaving the real reward phase current indefinitely.
        const messageReady = this.coopOwningScene.ui.setMode(UiMode.MESSAGE);
        this.coopResumeAfterOwningUiTransition(messageReady, finish);
      } else {
        globalScene.ui.setMode(UiMode.MESSAGE);
        if (!this.coopCommitPendingAuthorityResult(operationId)) {
          return false;
        }
        super.end();
        if (!queuesContinuation) {
          this.coopAdvanceInteraction();
        }
      }
    }
    return result;
  }

  /**
   * Apply a paid modifier replay on a non-interactive co-op watcher.
   *
   * A negative cost is the base reward phase's terminal sentinel: it clears the
   * UI, ends the phase, and advances the interaction. Market replays used to
   * pass `-1` merely to avoid charging twice, which accidentally tore down the
   * watcher after the first held item and let the next biome start before the
   * owner had left the market. Preserve paid-purchase control flow instead and
   * temporarily install the normal watcher money/UI context so the owner's
   * post-purchase balance is adopted without touching an interactive handler.
   */
  protected applyCoopRelayedPurchase(
    modifier: Modifier,
    validatedCost: number,
    authoritativeMoney: number,
    playSound = false,
  ): boolean {
    const priorWatcher = this.coopWatcher;
    const priorAdoptsOptions = this.coopAdoptsOptions;
    const priorRelayedMoney = this.coopRelayedMoney;
    this.coopWatcher = true;
    this.coopAdoptsOptions = true;
    this.coopRelayedMoney = authoritativeMoney;
    try {
      // Older compatibility carriers did not include the validated cost. Zero
      // still selects the paid-shop branch without recomputing or double-paying.
      return this.applyModifier(modifier, Math.max(0, validatedCost), playSound);
    } finally {
      this.coopWatcher = priorWatcher;
      this.coopAdoptsOptions = priorAdoptsOptions;
      this.coopRelayedMoney = priorRelayedMoney;
    }
  }

  // Opens the party menu specifically for fusions
  protected openFusionMenu(
    modifierType: PokemonModifierType,
    cost: number,
    modifierSelectCallback: ModifierSelectCallback,
  ): void {
    const party = globalScene.getPlayerParty();
    // Co-op (#633) WATCHER: apply the owner's relayed fusion pair (from + splice slot)
    // directly, never opening the party UI on a mon it does not drive.
    if (this.coopWatcher) {
      const modifier = modifierType.newModifier(
        party[this.coopRelayedSlot],
        party[this.coopRelayedOption],
        this.checkedFuseBuild(
          modifierType as FusePokemonModifierType,
          party[this.coopRelayedSlot],
          party[this.coopRelayedOption],
          this.coopRelayedBuild,
        ),
      );
      this.coopRelayedBuild = null;
      if (modifier != null) {
        this.applyModifier(modifier, cost, true);
      }
      return;
    }
    this.openRewardPartySurface(
      PartyUiMode.SPLICE,
      -1,
      (fromSlotIndex: number, spliceSlotIndex: number) => {
        if (
          spliceSlotIndex !== undefined
          && fromSlotIndex < 6
          && spliceSlotIndex < 6
          && fromSlotIndex !== spliceSlotIndex
        ) {
          const fuse = (base: number, partner: number, build: ErFusionBuild | null): void => {
            globalScene.ui.setMode(this.getModifierSelectMode(), this.isPlayer()).then(() => {
              this.coopResolvedModifierOption = partner;
              this.coopOwnerFuseBuild = build;
              // Co-op (#633): relay the resolved fusion pair (and its build) so the watcher mirrors it.
              const relay = build ? [base, partner, ...encodeErFusionBuild(build)] : [base, partner];
              if (this.coopFlushPending(relay, cost)) {
                return;
              }
              const modifier = modifierType.newModifier(party[base], party[partner], build)!; //TODO: is the bang correct?
              if (build && !globalScene.gameMode.isCoop) {
                // Solo only: show the fused mon on the Summary screen once the reward is done.
                globalScene.phaseManager.unshiftNew("FusionSummaryPhase", party[base]);
              }
              this.applyModifier(modifier, cost, true);
            });
          };
          const kind = (modifierType as FusePokemonModifierType).kind;
          if (kind == null) {
            fuse(fromSlotIndex, spliceSlotIndex, null);
            return;
          }
          // Builder screen; B goes back to the party screen with nothing spent.
          globalScene.ui.setMode(UiMode.FUSION_BUILDER, {
            base: party[fromSlotIndex],
            partner: party[spliceSlotIndex],
            item: kind,
            itemName: modifierType.name,
            budget: (modifierType as FusePokemonModifierType).budget,
            onConfirm: (build: ErFusionBuild, swapped: boolean) =>
              swapped ? fuse(spliceSlotIndex, fromSlotIndex, build) : fuse(fromSlotIndex, spliceSlotIndex, build),
            onCancel: () => this.openFusionMenu(modifierType, cost, modifierSelectCallback),
          } satisfies FusionBuilderLaunch);
        } else {
          this.resetModifierSelect(modifierSelectCallback);
        }
      },
      modifierType.selectFilter,
    );
  }

  // Opens the party menu to apply one of various modifiers
  protected openModifierMenu(
    modifierType: PokemonModifierType,
    cost: number,
    modifierSelectCallback: ModifierSelectCallback,
    offerKey: string,
  ): void {
    const pokemonModifierType = modifierType as PokemonModifierType;
    const partyRewardFixtureId = getCoopBrowserPartyRewardFixtureId();
    if (
      modifierType instanceof EvolutionItemModifierType
      && (partyRewardFixtureId === "EVOLUTION_ITEM" || partyRewardFixtureId === "RARE_EVOLUTION_ITEM")
    ) {
      // Exact-build browser evidence for a fixture that must exercise the real production filter. Keep
      // the diagnostic next to that filter so an invalid subject, item enum, form, or evolution edge is
      // distinguishable from a co-op relay failure without granting the harness any game-state access.
      console.info(
        `[coop-browser:evolution-item-legality] ${JSON.stringify({
          rewardId: partyRewardFixtureId,
          modifierItem: modifierType.evolutionItem,
          modifierItemName: EvolutionItem[modifierType.evolutionItem],
          remainingRuntimeItemEdges: Object.entries(pokemonEvolutions).flatMap(([sourceSpeciesId, evolutions]) =>
            evolutions
              .filter(evolution => evolution.evoItem !== EvolutionItem.NONE)
              .map(evolution => ({
                sourceSpeciesId: Number(sourceSpeciesId),
                targetSpeciesId: evolution.speciesId,
                item: evolution.evoItem,
                itemName: EvolutionItem[evolution.evoItem],
                level: evolution.level,
                preFormKey: evolution.preFormKey,
                evoFormKey: evolution.evoFormKey,
              })),
          ),
          party: globalScene.getPlayerParty().map(pokemon => ({
            speciesId: pokemon.species.speciesId,
            level: pokemon.level,
            formKey: pokemon.getFormKey(),
            filterResult: pokemonModifierType.selectFilter?.(pokemon) ?? null,
            edges: (pokemonEvolutions[pokemon.species.speciesId] ?? []).map(evolution => ({
              speciesId: evolution.speciesId,
              level: evolution.level,
              item: evolution.evoItem,
              itemName: EvolutionItem[evolution.evoItem],
              preFormKey: evolution.preFormKey,
              validatesModifierItem: evolution.validate(pokemon, false, modifierType.evolutionItem),
              validatesOwnItem: evolution.validate(pokemon, false, evolution.evoItem),
            })),
          })),
        })}`,
      );
    }
    const isMoveModifier = modifierType instanceof PokemonMoveModifierType;
    const isAbilityModifier = modifierType instanceof PokemonAbilityModifierType;
    const isTmModifier = modifierType instanceof TmModifierType;
    // The Move Slot Expander also uses the relearn move-picker: the player
    // chooses which learnable move fills the new 5th slot.
    const isRememberMoveModifier =
      modifierType instanceof RememberMoveModifierType || modifierType instanceof PokemonAddMoveSlotModifierType;
    // ER Learner's Shroom (#404): same flow as remember-move, but the party UI
    // lists the species' EGG MOVES instead of learnable level moves.
    const isErLearnersShroom = modifierType instanceof ErLearnersShroomModifierType;
    // ER TM Case: same flow as remember-move, but the party UI lists the mon's
    // compatible-TM moves it can still learn.
    const isErTmCase = modifierType instanceof ErTmCaseModifierType;
    const isPpRestoreModifier =
      modifierType instanceof PokemonPpRestoreModifierType || modifierType instanceof PokemonPpUpModifierType;
    const partyUiMode = isMoveModifier
      ? PartyUiMode.MOVE_MODIFIER
      : isAbilityModifier
        ? PartyUiMode.ABILITY_MODIFIER
        : isTmModifier
          ? PartyUiMode.TM_MODIFIER
          : isRememberMoveModifier
            ? PartyUiMode.REMEMBER_MOVE_MODIFIER
            : isErLearnersShroom
              ? PartyUiMode.ER_LEARNERS_SHROOM_MODIFIER
              : isErTmCase
                ? PartyUiMode.ER_TM_CASE_MODIFIER
                : PartyUiMode.MODIFIER;
    const tmMoveId = isTmModifier ? (modifierType as TmModifierType).moveId : undefined;
    // Co-op (#633) WATCHER: apply the owner's relayed target slot + sub-option directly,
    // never opening the party UI on a mon it does not drive.
    if (this.coopWatcher) {
      this.coopResolvedModifierOption = this.coopRelayedOption;
      const modifier = this.buildPokemonModifier(modifierType, this.coopRelayedSlot, this.coopRelayedOption, offerKey);
      if (modifier != null) {
        this.applyModifier(modifier, cost, true);
      }
      return;
    }
    this.openRewardPartySurface(
      partyUiMode,
      -1,
      (slotIndex: number, option: PartyOption) => {
        if (slotIndex < 6) {
          globalScene.ui.setMode(this.getModifierSelectMode(), this.isPlayer()).then(() => {
            this.coopResolvedModifierOption = option;
            // Co-op (#633): relay the resolved target slot + sub-option to the watcher.
            if (this.coopFlushPending([slotIndex, option], cost)) {
              return;
            }
            // Mega Stone Chunk / Primal Orb: when the target has >1 valid Mega/Primal
            // form for its current form, open the option-select menu before consuming.
            if (modifierType.id === "ER_MEGA_STONE_CHUNK" || modifierType.id === "ER_PRIMAL_ORB") {
              const target = globalScene.getPlayerParty()[slotIndex];
              const candidates =
                target == null
                  ? []
                  : modifierType.id === "ER_MEGA_STONE_CHUNK"
                    ? findMegaFormChanges(target)
                    : findPrimalFormChanges(target);
              if (target != null && candidates.length > 1) {
                openFormChangePicker(
                  target,
                  candidates,
                  chosen => {
                    const pickedMod =
                      modifierType.id === "ER_MEGA_STONE_CHUNK"
                        ? new ErMegaStoneChunkModifier(modifierType, target.id, chosen.formKey)
                        : new ErPrimalOrbModifier(modifierType, target.id, chosen.formKey);
                    this.applyModifier(pickedMod, cost, true);
                  },
                  () => {
                    this.resetModifierSelect(modifierSelectCallback);
                  },
                );
                return;
              }
            }
            // Ultimate / Prodigal Ability Capsule: pick the ability before the capsule is used, so Cancel returns
            // here with the capsule still on offer. Co-op keeps its own path (the list is not relayed yet).
            const capsuleKind =
              modifierType.id === "ER_ULTIMATE_ABILITY_CAPSULE"
                ? "ultimate"
                : modifierType.id === "ER_PRODIGAL_ABILITY_CAPSULE"
                  ? "prodigal"
                  : null;
            const capsuleTarget = globalScene.getPlayerParty()[slotIndex];
            if (capsuleKind != null && capsuleTarget != null && !globalScene.gameMode.isCoop) {
              const opened = openErAbilityCapsulePicker(
                capsuleTarget,
                capsuleKind,
                (abilityId, slot) => {
                  globalScene.ui.setMode(this.getModifierSelectMode(), this.isPlayer()).then(() => {
                    const picked =
                      capsuleKind === "ultimate"
                        ? new ErUltimateAbilityCapsuleModifier(modifierType, capsuleTarget.id, { abilityId, slot })
                        : new ErProdigalAbilityCapsuleModifier(modifierType, capsuleTarget.id, abilityId);
                    this.applyModifier(picked, cost, true);
                    // A paid pick keeps the shop open, but the list cleared its screen: draw it again.
                    if (cost >= 0 && globalScene.phaseManager.getCurrentPhase() === this) {
                      this.resetModifierSelect(modifierSelectCallback);
                    }
                  });
                },
                () => this.resetModifierSelect(modifierSelectCallback),
              );
              if (opened) {
                return;
              }
            }
            const modifier = this.buildPokemonModifier(modifierType, slotIndex, option, offerKey);
            this.applyModifier(modifier!, cost, true); // TODO: is the bang correct?
          });
        } else {
          this.resetModifierSelect(modifierSelectCallback);
        }
      },
      pokemonModifierType.selectFilter,
      modifierType instanceof PokemonMoveModifierType
        ? (modifierType as PokemonMoveModifierType).moveSelectFilter
        : undefined,
      tmMoveId,
      isPpRestoreModifier,
      isAbilityModifier,
    );
  }

  // Function that determines how many reward slots are available
  private getModifierCount(): number {
    const modifierCountHolder = new NumberHolder(this.baseOptionCount);
    globalScene.applyModifiers(ExtraModifierModifier, true, modifierCountHolder);
    globalScene.applyModifiers(TempExtraModifierModifier, true, modifierCountHolder);

    // ER relic (#439): Scrap Magnet - trainer battles have a 25% chance to drop one
    // extra reward option. The roll is cached per wave so rerolls/copies are stable.
    if (globalScene.currentBattle?.battleType === BattleType.TRAINER) {
      modifierCountHolder.value += erScrapMagnetExtraRewards() + customItemTrainerExtraRewards();
    }

    // ER relic (#439): Merchant's Seal - every reward screen offers one extra item
    // slot (mirrors Scrap Magnet, but on EVERY battle, not just trainers).
    modifierCountHolder.value += erMerchantsSealExtraSlots();

    // ER Construction Site (#439 §3): the busy work site grants one extra reward
    // slot on every battle here (mirrors Merchant's Seal, but biome-gated). Folded
    // into the "earned" bump below so it survives a guaranteed/bundled override.
    modifierCountHolder.value += getErBiomeRule(globalScene.arena.biomeId)?.extraRewardSlots ?? 0;

    // ER (#134): the EARNED extra reward slots (Golden Ball / Greater Golden Ball /
    // Scrap Magnet, i.e. the bump above the base 3) must SURVIVE a bundled/guaranteed
    // reward override - otherwise the Greater Golden Ball silently does nothing in every
    // customModifierSettings reward (mystery encounters, the Bargain, fixed battles, LLM
    // victory bundles). Capture them before the override and re-add after (paired with
    // the fill change in getPlayerModifierTypeOptions so the extra slots are generated).
    const earnedExtraRewards = Math.max(0, modifierCountHolder.value - this.baseOptionCount);

    // If custom modifiers are specified, overrides default item count
    if (this.customModifierSettings) {
      const newItemCount =
        (this.customModifierSettings.guaranteedModifierTiers?.length ?? 0)
        + (this.customModifierSettings.guaranteedModifierTypeOptions?.length ?? 0)
        + (this.customModifierSettings.guaranteedModifierTypeFuncs?.length ?? 0);
      if (this.customModifierSettings.fillRemaining) {
        const originalCount = modifierCountHolder.value;
        modifierCountHolder.value = originalCount > newItemCount ? originalCount : newItemCount;
      } else {
        modifierCountHolder.value = newItemCount + (this.customModifierSettings.exactCount ? 0 : earnedExtraRewards);
      }
    }

    return modifierCountHolder.value;
  }

  // Function that resets the reward selection screen,
  // e.g. after pressing cancel in the party ui or while learning a move
  protected resetModifierSelect(modifierSelectCallback: ModifierSelectCallback) {
    // Sprint rewards can grant multiple free picks on one SelectModifierPhase. After
    // pick one the UI is still in MODIFIER_SELECT, but its one-shot action callback
    // has already been consumed. Clear that active handler so setMode's same-mode
    // path rebuilds the remaining offers and rearms input instead of soft-locking.
    if (globalScene.ui.getMode() === UiMode.MODIFIER_SELECT) {
      globalScene.ui.getHandler().clear();
    }
    void globalScene.ui
      .setMode(
        UiMode.MODIFIER_SELECT,
        this.isPlayer(),
        this.typeOptions,
        modifierSelectCallback,
        this.getRerollCost(globalScene.lockModifierTiers),
      )
      .then(() => {
        // The retained wave's DATA already landed in the queued BattleEndPhase. Record readiness only
        // after this real public shop handler has committed, never when a phase object is constructed.
        this.notifyCoopContinuationSurfaceReady();
        // Relative cursor replay cannot repair a different account-local shopCursorTarget, nor the
        // owner-only CHECK_TEAM child that leaves the watcher parked on the old top-level cursor.
        // Once the real handler is actionable, publish its absolute cosmetic state in the same FIFO.
        getCoopUiMirror()?.relayOwnerState(UiMode.MODIFIER_SELECT);
      });
  }

  /** Preserve the phase's runtime across async UI completion in the two-engine fidelity harness. */
  private notifyCoopContinuationSurfaceReady(): void {
    const notify = () => {
      notifyCoopWaveContinuationSurfaceReady(this.coopSourceAddress?.wave);
      // REWARD_PRESENT is retained before this phase receives its operation ID and before the rendezvous
      // opens MODIFIER_SELECT. The authority-local ledger therefore cannot prove the successor in the
      // commit stack itself. Publish the same address-exact phase/handler proof used by recovery only after
      // the real handler is active; otherwise the first reward result cannot consume its presentation.
      notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime);
    };
    if (this.coopOwningRuntime == null) {
      notify();
      return;
    }
    runWhenCoopRuntimeActive(this.coopOwningRuntime, notify);
  }

  updateSeed(): void {
    globalScene.resetSeed();
  }

  isPlayer(): boolean {
    return true;
  }

  getRerollCost(lockRarities: boolean): number {
    let baseValue = 0;
    if (Overrides.WAIVE_ROLL_FEE_OVERRIDE) {
      return baseValue;
    }
    // Editor-tunable (vanilla.shop.rerollTierValues / rerollBase).
    if (lockRarities) {
      const tierValues = erBalanceArr("vanilla.shop.rerollTierValues");
      for (const opt of this.typeOptions) {
        baseValue += tierValues[opt.type.tier ?? 0] ?? tierValues.at(-1) ?? 0;
      }
    } else {
      baseValue = erBalanceNum("vanilla.shop.rerollBase");
    }

    let multiplier = 1;
    if (this.customModifierSettings?.rerollMultiplier != null) {
      if (this.customModifierSettings.rerollMultiplier < 0) {
        // Completely overrides reroll cost to -1 and early exits
        return -1;
      }

      // Otherwise, continue with custom multiplier
      multiplier = this.customModifierSettings.rerollMultiplier;
    }

    const baseMultiplier = Math.min(
      Math.ceil(this.coopRewardWave() / 10) * baseValue * 2 ** this.rerollCount * multiplier,
      Number.MAX_SAFE_INTEGER,
    );

    // Apply Black Sludge to reroll cost
    const modifiedRerollCost = new NumberHolder(baseMultiplier);
    globalScene.applyModifier(HealShopCostModifier, true, modifiedRerollCost);
    // ER relic (#439): Merchant's Seal halves the reroll cost. Applied last so it
    // composes with the wave/rerollCount scaling and any Black-Sludge adjustment;
    // floored to a whole ₽. 1x (untouched) unless the relic is held.
    // Item Studio Passive Relics: `passive.shop-discount` targeting all prices or rerolls.
    return Math.floor(
      modifiedRerollCost.value * erMerchantsSealRerollMultiplier() * customItemShopCostMultiplier("rerolls"),
    );
  }

  getPoolType(): ModifierPoolType {
    return ModifierPoolType.PLAYER;
  }

  getModifierTypeOptions(modifierCount: number): ModifierTypeOption[] {
    const rerollTierPolicy = resolveRewardRerollTierPolicy(
      globalScene.lockModifierTiers,
      this.rerollCount,
      this.modifierTiers,
    );
    const options = getPlayerModifierTypeOptions(
      modifierCount,
      globalScene.getPlayerParty(),
      rerollTierPolicy.tiers,
      this.customModifierSettings,
      rerollTierPolicy.allowLuckUpgrades,
    );
    return this.initializesRewardScreenLifecycle() ? applyMoodyCoordinatorRewardOptions(options) : options;
  }

  /** True only for a genuinely new reward screen, never its back-out continuation. */
  protected initializesRewardScreenLifecycle(): boolean {
    // A continuation copy is the SAME reward screen reopened after backing out
    // of a TM/capsule/etc. Resetting reward-screen cadence here re-armed
    // Recycler and let the same nested item path be farmed repeatedly.
    return this.rerollCount === 0 && !this.isCopy;
  }

  /**
   * Co-op (#633 B9c): the shop seq + watcher flag that the just-resolved ER ability-picker
   * pick belongs to, so the picker phase it unshifts routes its outcome through the SAME relay
   * seq this shop is pinned to. Read by the three picker modifiers' `apply()` (modifier.ts) off
   * the LIVE SelectModifierPhase at unshift time and threaded into the picker phase's constructor
   * - per-INSTANCE (never a process-global static), so two ability buys in one shop each carry
   * their own context. Solo / host-owner / lockstep: no controller => `seq=-1`, so the picker's
   * relayEnd() no-ops and the picker opens exactly as today (byte-identical).
   */
  public coopAbilityContext(): { seq: number; watcher: boolean } {
    const inCoop = globalScene.gameMode.isCoop && getCoopController() != null;
    const ctx = inCoop ? { seq: this.coopInteractionStart, watcher: this.coopWatcher } : { seq: -1, watcher: false };
    if (inCoop) {
      // Only log when actually in a live co-op shop (solo / lockstep => seq=-1, no log) so this
      // threads cleanly into the picker phase: the picker outcome relay is keyed by this seq.
      coopLog(
        "ability",
        `abilityContext threaded seq=${ctx.seq} role=${ctx.watcher ? "watcher" : "owner"} (picker routes outcome on this seq)`,
      );
    }
    return ctx;
  }

  /**
   * Capture the exact exits owned by a queued back-out copy before its nested picker opens. This is read
   * synchronously by the child and then serialized into its immutable presentation; the child never asks
   * local Mystery state what should run after the human decision.
   */
  public coopNestedInteractionReturnPlan(): {
    readonly pinned: number;
    readonly plan: CoopNestedInteractionReturnPlan;
  } | null {
    if (!this.isCopy || this.coopInteractionStart < 0 || getCoopController() == null) {
      return null;
    }
    const wave = this.coopRewardWave();
    const turn = this.coopRewardTurn();
    return {
      pinned: this.coopInteractionStart,
      plan: {
        onCancel: { kind: "reward", wave, turn },
        ...(this.coopRewardSurface == null ? {} : { onCommit: { kind: "mystery-terminal", wave, turn: 0 } as const }),
      },
    };
  }

  copy(): SelectModifierPhase {
    const copied = globalScene.phaseManager.create(
      "SelectModifierPhase",
      this.rerollCount,
      this.modifierTiers,
      {
        // The continuation copy re-shows the SAME options the player is mid-selecting
        // (back-out safe, #25). `guaranteedModifierTypeOptions` ALREADY contains the
        // earned extra slots (Golden Ball / Scrap Magnet / Merchant's Seal / etc.), so
        // `fillRemaining: true` is REQUIRED: it sizes the screen to max(naturalCount,
        // theseOptions) = theseOptions. Without it, getModifierCount's #134 branch adds
        // `earnedExtraRewards` ON TOP of an option list that already includes them, so
        // every item-use -> back-out grew the slot count by G (the Golden Ball bonus)
        // without bound.
        guaranteedModifierTypeOptions: this.typeOptions,
        fillRemaining: true,
        rerollMultiplier: this.customModifierSettings?.rerollMultiplier,
        allowLuckUpgrades: false,
      },
      true,
      { kind: "inherited", address: this.coopSourceAddress },
      this.coopRewardSurface,
      this.coopRewardPresentationGeneration,
      this.baseOptionCount,
      this.freePicksRemaining,
    );
    // Co-op (#837): the continuation copy MUST inherit the SAME pinned interaction counter this shop
    // opened on. Without it the copy starts at -1 and, if its own terminal ever advances (a backed-out
    // continuation picker re-shows + leaves the copy), coopAdvanceInteraction fires an UNPINNED
    // (from=undefined) advance that unconditionally bumps + broadcasts the counter on the APPLIER only
    // (the live "advance interaction from=-1 counter 11 -> 12"), while the real from-pinned commit
    // no-ops - so the partner DEFERS the broadcast and lags N-behind, wedging the next battle. Pinned
    // here, the copy's terminal advance is from-pinned + idempotent (a duplicate no-ops on both sides).
    copied.coopInteractionStart = this.coopInteractionStart;
    copied.coopRewardOperationBinding = this.coopRewardOperationBinding;
    copied.coopRewardPresentationGeneration = this.coopRewardPresentationGeneration + 1;
    copied.greaterAbilityRandomizerChoiceCaches = this.greaterAbilityRandomizerChoiceCaches;
    return copied;
  }

  addModifier(modifier: Modifier): boolean {
    return globalScene.addModifier(modifier, false, true);
  }

  // ==========================================================================
  // Co-op alternating reward shop (#633). The OWNER drives the normal UI and relays
  // each pick; the WATCHER runs startCoopWatch() (no interactive UI) and replays the
  // picks against its own identical pool. Same seed -> identical options/prices/money,
  // so only the CHOICE (index + resolved party target) crosses the wire. All gated by
  // isCoop + a live controller, so the solo path is byte-for-byte unaffected.
  // ==========================================================================

  /** Build the modifier for a resolved party-target pick (shared by the owner's menu
   *  callback and the watcher's direct replay) - mirrors the openModifierMenu dispatch. */
  protected buildPokemonModifier(
    modifierType: PokemonModifierType,
    slotIndex: number,
    option: number,
    offerKey: string,
    fuseBuild: ErFusionBuild | null = null,
  ): Modifier | null {
    const target = globalScene.getPlayerParty()[slotIndex];
    if (target == null) {
      return null;
    }
    if (modifierType instanceof PokemonMoveModifierType) {
      return modifierType.newModifier(target, option - PartyOption.MOVE_1);
    }
    if (modifierType instanceof FusePokemonModifierType) {
      const partner = globalScene.getPlayerParty()[option];
      return partner == null
        ? null
        : modifierType.newModifier(target, partner, this.checkedFuseBuild(modifierType, target, partner, fuseBuild));
    }
    if (modifierType instanceof PokemonAbilityModifierType) {
      return modifierType.newModifier(target, option - PartyOption.ABILITY_SLOT_0);
    }
    if (modifierType instanceof ErGreaterAbilityRandomizerModifierType) {
      return new ErGreaterAbilityRandomizerModifier(
        modifierType,
        target.id,
        this.getGreaterAbilityRandomizerChoiceCache(offerKey),
      );
    }
    if (
      modifierType instanceof RememberMoveModifierType
      || modifierType instanceof PokemonAddMoveSlotModifierType
      || modifierType instanceof ErLearnersShroomModifierType
      || modifierType instanceof ErTmCaseModifierType
    ) {
      return modifierType.newModifier(target, option);
    }
    return modifierType.newModifier(target);
  }

  /** A relayed build is only trusted when it is legal for this item and pair; otherwise the fusion falls back to no build. */
  private checkedFuseBuild(
    type: FusePokemonModifierType,
    base: PlayerPokemon | undefined,
    partner: PlayerPokemon | undefined,
    build: ErFusionBuild | null,
  ): ErFusionBuild | null {
    if (build == null || base == null || partner == null) {
      return null;
    }
    return build.item === type.kind && isValidFusionBuild(base, partner, build, type.budget) ? build : null;
  }

  private getGreaterAbilityRandomizerChoiceCache(offerKey: string): GreaterAbilityRandomizerChoiceCache {
    let cache = this.greaterAbilityRandomizerChoiceCaches.get(offerKey);
    if (cache == null) {
      cache = new Map();
      this.greaterAbilityRandomizerChoiceCaches.set(offerKey, cache);
    }
    return cache;
  }

  /** OWNER only: relay one reward-screen pick to the watcher on this interaction's seq.
   *  The seq + owner check are PINNED to the counter this shop opened on (#633): the live
   *  counter can be bumped mid-interaction by an inbound reconcile broadcast, which would
   *  send a later pick on a DIFFERENT seq than the watcher's captured await seq (the watcher
   *  then stops following the owner's picks - the live cursor/relay desync). */
  private coopRelaySend(choice: number, data: number[] | undefined, label: string): boolean {
    if (!globalScene.gameMode.isCoop) {
      return false;
    }
    const controller = getCoopController();
    if (controller == null || !controller.isLocalOwnerAtCounter(this.coopInteractionStart)) {
      return false;
    }
    this.coopPendingAuthorityNextInteraction = undefined;
    this.coopPendingAuthorityPresentation = undefined;
    // Past the co-op + pinned-owner fence: this client OWNS this shop interaction and is the
    // relay source. Log the exact preparation (seq + label + choice + payload) so a retained result or
    // compatibility carrier can be matched against it in the captured log. Hot-ish (per reward action) -
    // guard the string build behind isCoopDebug().
    // Co-op (#698): for a money-moving pick the owner stashes its POST-spend authoritative money in
    // coopOwnerPostMoney just before this send; append it as a trailing [COOP_MONEY_TAG, money] pair
    // so the watcher sets money verbatim (the watcher strips it before its positional decode). The
    // tag rides the EXISTING message - no new packet / await. Consume + reset so it can't bleed.
    let wire = data;
    if (this.coopOwnerPostMoney >= 0) {
      wire = [...(data ?? []), COOP_MONEY_TAG, Math.trunc(this.coopOwnerPostMoney)];
    }
    this.coopOwnerPostMoney = -1;
    if (isCoopDebug()) {
      coopLog(
        "relay",
        `OWNER prepare seq=${this.coopInteractionStart} kind=${label} choice=${choice} data=[${wire?.join(",") ?? ""}] role=${controller.role}`,
      );
    }
    // Prepare the typed intent BEFORE publishing its compatibility carrier. In retained-result mode this
    // does not commit state; the host executes once and captures the complete post-action result later.
    this.coopRewardOperationBinding ??= captureCoopRewardOperationBinding();
    const terminalAction = isCoopRewardActionTerminal("reward", label, choice, wire);
    const prepared = commitRewardOwnerIntent(
      {
        surface: "reward",
        rewardSurface: this.coopRewardSurface,
        pinned: this.coopInteractionStart,
        presentationGeneration: this.coopRewardPresentationGeneration,
        label,
        choice,
        data: wire,
        terminal: terminalAction,
        localRole: controller.role,
        wave: this.coopRewardWave(),
        turn: this.coopRewardTurn(),
      },
      this.coopRewardOperationBinding,
    );
    this.coopPendingAuthorityOperationId = prepared?.operationId ?? null;
    // A host-owned LEAVE has no gameplay mutation after this seam: the next statement in every caller is
    // phase teardown / interaction-counter advancement. Commit its complete retained result HERE, before
    // publishing a raw compatibility carrier or allowing the caller to continue. This also closes the
    // production-fidelity driver seam, which legitimately invokes coopRelaySend directly and therefore
    // cannot rely on the confirmation callback's second commit call.
    //
    // In retained-result mode the committed envelope is itself materialized into the guest's reward FIFO,
    // so a second raw host LEAVE would be both redundant and dangerous: it can remain buffered behind the
    // tagged terminal and poison a continuation that reuses the pinned interaction. Guest-owned terminals
    // still publish their raw intent so the host can validate, execute, and commit it.
    if (
      choice === COOP_INTERACTION_LEAVE
      && controller.role === "host"
      && isCoopRewardRetainedResultMode(this.coopRewardOperationBinding)
    ) {
      if (prepared == null) {
        failCoopSharedSession("Host reward terminal could not retain its authoritative intent");
        return true;
      }
      const v2 = isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability);
      if (v2) {
        // Authority V2 suppresses the raw relay below, so this retained result is the ONLY terminal carrier.
        // Close the owner's public input surface before publishing the exact operation-consumer proof. The
        // phase itself remains parked until the peer materially applies this result;
        // coopFinishTerminalAfterMaterialApplied owns end().
        const runtime = getCoopRuntime();
        if (runtime == null) {
          failCoopSharedSession(`Reward terminal ${prepared.operationId} has no Authority V2 runtime`);
          return true;
        }
        const generation = coopSessionGeneration();
        globalScene.ui
          .setMode(UiMode.MESSAGE)
          .then(() => {
            if (coopSessionGeneration() !== generation) {
              return;
            }
            runWhenCoopRuntimeActive(runtime, () => {
              this.coopProveV2RewardOperationComplete(prepared.operationId);
              if (!this.coopCommitPendingAuthorityResult(prepared.operationId)) {
                return;
              }
              coopLog(
                "reward",
                `OWNER retained terminal before continuation seq=${this.coopInteractionStart} id=${prepared.operationId}`,
              );
              recordSinglePlayerInteraction("skip", COOP_INTERACTION_LEAVE);
              this.coopAwaitTerminalMaterialApplied(prepared.operationId);
            });
          })
          .catch(error => {
            coopWarn("reward", "V2 owner terminal could not close its public input surface", error);
            if (coopSessionGeneration() === generation) {
              failCoopSharedSession(`Reward terminal ${prepared.operationId} could not close its public input surface`);
            }
          });
        return true;
      }
      if (!this.coopCommitPendingAuthorityResult(prepared.operationId)) {
        return true;
      }
      coopLog(
        "reward",
        `OWNER retained terminal before continuation seq=${this.coopInteractionStart} id=${prepared.operationId}`,
      );
      // Preserve the replay decision point. A real peer owns an independent renderer and must materially
      // apply this exact canonical result before this phase may tear down or advance the shared counter.
      // The local-dev SpoofGuest has no scene on which to apply/ACK the result, so it deliberately keeps the
      // historical fall-through contract and lets the caller finish locally after the retained commit.
      recordSinglePlayerInteraction("skip", COOP_INTERACTION_LEAVE);
      if (getCoopRuntime()?.spoof == null) {
        this.coopAwaitTerminalMaterialApplied(prepared.operationId);
        return true;
      }
      return false;
    }
    const sendProposal = () =>
      getCoopInteractionRelay()?.sendInteractionChoice(
        this.coopInteractionStart,
        label,
        choice,
        wire,
        this.coopRewardSurface,
        prepared?.operationId,
      );
    if (
      controller.role === "guest"
      && isCoopRewardRetainedResultMode(this.coopRewardOperationBinding)
      && prepared != null
    ) {
      const v2 = isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability);
      if (v2) {
        const runtime = getCoopRuntime();
        const generation = coopSessionGeneration();
        const lease = retainCoopV2InteractionProposal(
          {
            operationId: prepared.operationId,
            fingerprint: JSON.stringify([
              this.coopInteractionStart,
              label,
              choice,
              wire ?? null,
              this.coopRewardSurface ?? null,
            ]),
            resend: sendProposal,
            onExhausted: operationId => {
              if (coopSessionGeneration() === generation && getCoopRuntime() === runtime) {
                failCoopSharedSession(`Reward proposal ${operationId} exhausted before Authority V2 commit`);
              }
            },
          },
          runtime,
        );
        if (lease === "conflict" || lease === "invalid" || lease === "disposed") {
          failCoopSharedSession(
            `Reward proposal ${prepared.operationId} could not obtain an Authority V2 resend lease (${lease})`,
          );
          return true;
        }
        coopLog(
          "v2-proposal",
          `retained reward proposal seq=${this.coopInteractionStart} id=${prepared.operationId} status=${lease}`,
        );
        this.coopAwaitAuthoritativeResult(prepared.operationId, terminalAction);
        return true;
      }
      sendProposal();
      this.coopAwaitAuthoritativeResult(prepared.operationId, terminalAction);
      return true;
    }
    if (isCoopDebug()) {
      coopLog(
        "relay",
        `OWNER send raw seq=${this.coopInteractionStart} kind=${label} choice=${choice} role=${controller.role}`,
      );
    }
    sendProposal();
    return false;
  }

  /** HOST: publish the complete post-action result before any continuation surface opens. */
  private coopCommitPendingAuthorityResult(operationId = this.coopPendingAuthorityOperationId): boolean {
    // A host-owned terminal already committed at the relay seam and armed its peer-material barrier. Stop a
    // following legacy caller before teardown/counter advance; the barrier callback owns that continuation.
    // Local SpoofGuest sessions never arm this set and therefore retain their synchronous fall-through.
    if (operationId == null && this.coopAwaitingMaterialResults.size > 0) {
      return false;
    }
    if (operationId == null || !isCoopRewardRetainedResultMode(this.coopRewardOperationBinding)) {
      return true;
    }
    if (this.coopPendingEvolutionSettlementOperationId === operationId) {
      return false;
    }
    if (getCoopController()?.role !== "host") {
      return false;
    }
    const committed = commitRewardAuthoritativeResult(operationId, undefined, this.coopRewardOperationBinding, {
      nextInteraction: this.coopPendingAuthorityNextInteraction,
      presentation: this.coopPendingAuthorityPresentation,
      continuation: {
        surface: "reward",
        pinned: this.coopInteractionStart,
        reroll: this.rerollCount,
        generation: this.coopRewardPresentationGeneration,
        options: serializeRewardOptions(this.typeOptions),
        ...(this.coopRewardSurface == null ? {} : { rewardSurface: this.coopRewardSurface }),
      },
    });
    if (committed == null) {
      getCoopRuntime()?.durability?.reconnect();
      failCoopSharedSession(`Reward result ${operationId} could not capture/retain complete host state`);
      return false;
    }
    if (this.coopPendingAuthorityOperationId === operationId) {
      this.coopPendingAuthorityOperationId = null;
    }
    this.coopPendingAuthorityNextInteraction = undefined;
    this.coopPendingAuthorityPresentation = undefined;
    this.coopPendingEvolutionSettlementOperationId = null;
    return true;
  }

  /** HOST terminal: wait for exact peer material without weakening the later continuation-ready gate. */
  private coopAwaitTerminalMaterialApplied(operationId: string): void {
    if (this.coopAwaitingMaterialResults.has(operationId)) {
      return;
    }
    const runtime = getCoopRuntime();
    const durability = runtime?.durability;
    const v2 = isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability);
    if (runtime == null || runtime.controller.role !== "host" || (!v2 && durability == null)) {
      failCoopSharedSession(`Reward terminal ${operationId} has no host material-apply barrier`);
      return;
    }
    const generation = coopSessionGeneration();
    this.coopAwaitingMaterialResults.add(operationId);
    const peerMaterialApplied = v2
      ? waitForCoopV2PeerMaterialApplied(operationId, runtime)
      : durability!.waitForOperationMaterialApplied(operationId);
    void peerMaterialApplied
      .then(applied => {
        runWhenCoopRuntimeActive(runtime, () => {
          if (!applied) {
            this.coopAwaitingMaterialResults.delete(operationId);
            if (coopSessionGeneration() === generation && getCoopRuntime() === runtime) {
              failCoopSharedSession(`Reward terminal ${operationId} exhausted before peer material apply`);
            }
            return;
          }
          this.coopFinishTerminalAfterMaterialApplied(operationId, runtime, generation);
        });
      })
      .catch(error => {
        runWhenCoopRuntimeActive(runtime, () => {
          this.coopAwaitingMaterialResults.delete(operationId);
          coopWarn("reward", `Reward terminal ${operationId} material barrier rejected`, error);
          if (coopSessionGeneration() === generation && getCoopRuntime() === runtime) {
            failCoopSharedSession(`Reward terminal ${operationId} material barrier failed`);
          }
        });
      });
  }

  /** Resume under the captured host runtime only; a replaced session/phase callback has no mutation right. */
  private coopFinishTerminalAfterMaterialApplied(
    operationId: string,
    runtime: NonNullable<ReturnType<typeof getCoopRuntime>>,
    generation: number,
  ): void {
    this.coopAwaitingMaterialResults.delete(operationId);
    if (coopSessionGeneration() !== generation || getCoopRuntime() !== runtime) {
      return;
    }
    if (
      runtime.controller.role !== "host"
      || globalScene.currentBattle == null
      || globalScene.phaseManager.getCurrentPhase() !== this
    ) {
      failCoopSharedSession(`Reward terminal ${operationId} materialized after its host phase was replaced`);
      return;
    }
    coopLog(
      "reward",
      `OWNER peer material applied; release terminal engine barrier seq=${this.coopInteractionStart} id=${operationId}`,
    );
    super.end();
    this.coopAdvanceInteraction();
  }

  /** Apply one guest-owned authoritative result only after its phase runtime has been restored. */
  private coopApplyGuestAuthoritativeResult(
    operationId: string,
    action: CoopInteractionChoice | null,
  ): CoopRewardWaitDisposition {
    if (!this.coopShopSceneAlive("guest result apply")) {
      return "end";
    }
    if (action == null) {
      getCoopRuntime()?.durability?.reconnect();
      failCoopSharedSession(`Reward result ${operationId} was not recovered`);
      return "end";
    }
    const terminal = isCoopRewardActionTerminal("reward", action.kind, action.choice, action.data);
    const decision = adoptRewardWatcherChoice(
      {
        surface: "reward",
        rewardSurface: this.coopRewardSurface,
        pinned: this.coopInteractionStart,
        presentationGeneration: this.coopRewardPresentationGeneration,
        action: {
          choice: action.choice,
          data: action.data,
          operationId: action.operationId,
          rewardSurface: action.rewardSurface,
        },
        terminal,
        localRole: "guest",
        wave: this.coopRewardWave(),
        turn: this.coopRewardTurn(),
      },
      this.coopRewardOperationBinding,
    );
    if (!decision.adopt && decision.reason === "reward-surface-mismatch") {
      failCoopSharedSession(`Reward result ${operationId} targeted a different ordered surface`);
      return "end";
    }
    if (!decision.adopt || decision.operationId !== operationId || decision.authoritativeProjection !== true) {
      return "continue";
    }
    return this.applyRelayedRewardAction(action, decision) ? "end" : "continue";
  }

  /** GUEST intent owner: remain parked until the retained host result has applied, then project its UI tail. */
  private coopAwaitAuthoritativeResult(operationId: string, terminal: boolean): void {
    if (this.coopAwaitingAuthorityResults.has(operationId)) {
      return;
    }
    this.coopAwaitingAuthorityResults.add(operationId);
    // A continuing purchase temporarily parks the handler in MESSAGE but remains in the same logical cursor
    // stream. Keep its monotonically increasing mirror index alive across the authoritative round-trip. The
    // mode fence makes it inert while parked. Terminals close the stream permanently as before.
    if (terminal) {
      this.coopEndMirror();
    }
    void globalScene.ui.setMode(UiMode.MESSAGE);
    this.coopRewardOperationBinding ??= captureCoopRewardOperationBinding();
    void (async () => {
      try {
        const relay = getCoopInteractionRelay();
        if (relay == null) {
          failCoopSharedSession(`Reward result ${operationId} has no live relay`);
          return;
        }
        for (;;) {
          const action = await relay.awaitInteractionChoice(
            this.coopInteractionStart,
            COOP_REWARD_WAIT_MS,
            COOP_REWARD_CHOICE_KINDS,
            this.coopRewardSurface ?? null,
            undefined,
            this.coopWaitLease.signal,
          );
          const disposition = await this.coopResumeOnOwningRuntimeAsync(() =>
            this.coopApplyGuestAuthoritativeResult(operationId, action),
          );
          if (disposition !== "continue") {
            return;
          }
        }
      } finally {
        this.coopAwaitingAuthorityResults.delete(operationId);
      }
    })();
  }

  /** Return a guest action owner from the bounded result wait to the same still-live shop. */
  private coopResumeOwnerShopAfterProjection(): void {
    if (this.coopWatcher) {
      return;
    }
    this.resetModifierSelect(this.coopModifierSelectCallback ?? (() => false));
    this.coopBeginMirror("owner");
  }

  /** OWNER (#633 Fix #2): stream the rolled reward-option list for THIS reroll round so the
   *  watcher rebuilds it instead of re-rolling (luck-divergent pool / RNG-cursor poisoning).
   *  Keyed by the pinned interaction counter + this reroll round (matches the watcher await). */
  private coopSendRewardOptions(): void {
    if (this.coopInteractionStart < 0) {
      return;
    }
    try {
      const serialized = serializeRewardOptions(this.typeOptions);
      coopLog(
        "reward",
        `OWNER streams reward options (start=${this.coopInteractionStart} reroll=${this.rerollCount} count=${serialized.length} ids=[${serialized.map(o => o.id).join(",")}])`,
      );
      const operationId = getCoopInteractionRelay()?.sendRewardOptions(
        this.coopInteractionStart,
        this.rerollCount,
        serialized,
        this.coopRewardSurface,
        undefined,
        this.coopRewardPresentationGeneration,
      );
      if (operationId != null) {
        this.coopV2ControlOperationId = operationId;
      } else if (isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability)) {
        failCoopSharedSession(
          `Reward presentation generation ${this.coopRewardPresentationGeneration} could not be retained`,
        );
      }
    } catch (error) {
      if (isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability)) {
        coopWarn("reward", "Authority V2 reward presentation publication threw", error);
        failCoopSharedSession("Reward presentation could not be published to Authority V2");
      }
    }
  }

  /** WATCHER (#633 Fix #2): replace our locally-rolled options with the owner's streamed list
   *  for THIS reroll round. False means the authoritative list could not be recovered: callers
   *  MUST remain parked and must never expose or apply the locally-rolled divergent list. */
  private async coopAdoptOwnerRewardOptions(): Promise<boolean> {
    if (this.coopInteractionStart < 0) {
      return true;
    }
    const relay = getCoopInteractionRelay();
    if (relay == null) {
      this.coopShowAuthoritativeOptionsUnavailable();
      return false;
    }
    try {
      coopLog(
        "reward",
        `WATCHER awaiting owner reward options (start=${this.coopInteractionStart} reroll=${this.rerollCount} localCount=${this.typeOptions.length})`,
      );
      const serialized = await relay.awaitRewardOptions(
        this.coopInteractionStart,
        this.rerollCount,
        COOP_REWARD_WAIT_MS,
        this.coopRewardSurface,
        this.coopWaitLease.signal,
      );
      const adopted = await this.coopResumeOnOwningRuntimeAsync(() => {
        if (!this.coopShopSceneAlive("authoritative options apply")) {
          return false;
        }
        if (serialized == null) {
          coopWarn(
            "reward",
            `WATCHER got no owner options (timeout/null) -> FAIL CLOSED; local roll suppressed (count=${this.typeOptions.length})`,
          );
          this.coopShowAuthoritativeOptionsUnavailable();
          return false;
        }
        const rebuilt = reconstructRewardOptions(serialized, globalScene.getPlayerParty());
        if (rebuilt == null) {
          coopWarn("reward", "WATCHER could not reconstruct owner's options -> FAIL CLOSED; local roll suppressed");
          this.coopShowAuthoritativeOptionsUnavailable();
          return false;
        }
        const operationId = relay.consumeCommittedRewardOptionsOperationId(
          this.coopInteractionStart,
          this.rerollCount,
          this.coopRewardSurface,
        );
        if (operationId != null) {
          this.coopV2ControlOperationId = operationId;
        }
        coopLog(
          "reward",
          `WATCHER ADOPTED owner reward options (was=${this.typeOptions.length} now=${rebuilt.length} ids=[${serialized.map(o => o.id).join(",")}])`,
        );
        this.typeOptions = rebuilt;
        return true;
      });
      return adopted === true;
    } catch (e) {
      await this.coopResumeOnOwningRuntimeAsync(() => {
        coopWarn("reward", "WATCHER authoritative option adoption threw -> FAIL CLOSED", e);
        this.coopShowAuthoritativeOptionsUnavailable();
      });
      return false;
    }
  }

  /** A recoverable, explicit stop is safer than silently continuing with a different option pool. */
  private coopShowAuthoritativeOptionsUnavailable(): void {
    try {
      globalScene.ui.showText(
        "Could not recover your partner's authoritative reward options. Reconnect to resume safely.",
        null,
        undefined,
        null,
        true,
      );
    } catch {
      /* the fail-closed phase remains parked even if the cosmetic banner cannot render */
    }
  }

  /** Advance the alternating-interaction turn once the reward screen is left for good.
   *  BOTH clients advance LOCALLY (deterministic, lockstep) - the old host-only broadcast
   *  raced the next interaction's synchronous start and froze the ME watcher. Idempotent
   *  via the counter this shop opened on, so the owner's terminal, the watcher's terminal,
   *  and the reconcile broadcast can't double-count. */
  private coopAdvanceInteraction(): void {
    if (!globalScene.gameMode.isCoop) {
      return;
    }
    // Co-op (#633): when this reward shop is the END-OF-MYSTERY-ENCOUNTER reward, the encounter OWNS
    // the single alternation advance (fired by PostMysteryEncounterPhase). The embedded shop must NOT
    // advance too - else the counter double-advances and the owner/watcher calc desyncs into a
    // DUPLICATE reward screen. Keyed to the STABLE ME pin (coopMeInProgress), not
    // `currentBattle.mysteryEncounter`: under the authoritative divert the ME phases can settle out of
    // order and transiently null that field, which let the shop slip past the old guard. The pin is set
    // at ME entry and cleared only at the true ME terminal, so it can never be missed. A normal wave
    // shop has no active ME, so it advances as usual (solo/lockstep byte-identical).
    if (coopMeInProgress()) {
      return;
    }
    const controller = getCoopController();
    if (controller == null) {
      return;
    }
    // Co-op (#837): NEVER fire an UNPINNED advance in a live co-op run. Every real co-op interaction
    // pins coopInteractionStart in start() (and a continuation copy now inherits it, above), so a -1
    // here is a SPURIOUS terminal on a phase that never opened as an interaction owner/watcher. An
    // unpinned advanceInteraction(undefined) is non-idempotent: it unconditionally bumps + broadcasts
    // the counter on THIS client only (the partner DEFERS the broadcast and lags N-behind), wedging the
    // next battle ("after browsing the market i suddenly cannot choose a move"). Skip it LOUDLY - a
    // from-pinned advance on the legitimate terminal keeps both clients lockstep.
    if (this.coopInteractionStart < 0) {
      coopWarn(
        "reward",
        `advance interaction SKIP unpinned (role=${controller.role} coopInteractionStart=-1 counter=${controller.interactionCounter()}) `
          + "- refusing an asymmetric UNPINNED advance (#837); a from-pinned terminal advances both clients",
      );
      return;
    }
    const from = this.coopInteractionStart;
    const before = controller.interactionCounter();
    if (isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability)) {
      // The immutable INTERACTION_COMMIT and its typed successor are the sole release authority under V2.
      // Keep the persisted alternation cursor in sync as derived local material, but never broadcast it or
      // install the legacy peer-counter gate: losing either raw carrier cannot block an already-projected
      // successor or create a second ordering decision beside the global authority log.
      controller.advanceInteractionFromAuthoritativeCommit(from);
      coopLog(
        "reward",
        `advance interaction from V2 commit (role=${controller.role} from=${this.coopInteractionStart} `
          + `counter ${before} -> ${controller.interactionCounter()}); typed successor owns release`,
      );
      return;
    }
    controller.advanceInteraction(from);
    coopLog(
      "reward",
      `advance interaction (role=${controller.role} from=${this.coopInteractionStart} counter ${before} -> ${controller.interactionCounter()})`,
    );
    // #788 v2 (ENABLED): whoever finishes this menu first WAITS ON SCREEN for the partner's
    // advance broadcast - the full lockstep gate ("i can still move past the shop without my
    // partner"). Re-enabled after the #789-class fixes made BOTH sides advance the counter on
    // EVERY interaction terminal (shop leave/pick, capsule, TM/shroom, market), so the gate's
    // awaited broadcast now always arrives promptly - the original harness failures predated
    // that symmetry. The v1 barrier (EncounterPhase defers the party sync) stays as backstop.
    globalScene.phaseManager.unshiftNew("CoopPartnerSyncPhase");
  }

  /**
   * Co-op (#839): the shop-pick-commit rendezvous point for THIS interaction, or null when there is no
   * pinned counter / wave. Both clients compute it identically from the wave + the PINNED interaction
   * counter (never the live counter), so a mid-interaction reconcile can't move it.
   */
  private coopShopPoint(): string | null {
    const wave = this.coopRewardWave();
    if (this.coopInteractionStart < 0 || wave < 0) {
      return null;
    }
    return `shop:${wave}:${this.coopInteractionStart}`;
  }

  /**
   * Co-op (#839): signal (idempotently) that THIS client has REACHED the shop. Sent by BOTH the owner
   * and the watcher on entry, so the owner's barrier unblocks the moment the partner arrives. Hard
   * no-op outside a live co-op run / in the hotseat-spoof path (no real partner to rendezvous with).
   */
  private coopShopArrive(): void {
    if (!globalScene.gameMode.isCoop || getCoopRuntime()?.spoof != null) {
      return;
    }
    const point = this.coopShopPoint();
    const rendezvous = getCoopRendezvous();
    if (point != null && rendezvous != null) {
      rendezvous.arrive(point);
    }
  }

  /**
   * Co-op (#839): the OWNER waits at the shop-pick-commit barrier until the partner has ALSO reached the
   * shop, THEN opens the pickable screen. Lost arrivals are retransmitted; teardown/error aborts keep
   * the pick screen closed rather than allowing an independent commit.
   */
  private async coopOpenOwnerShopAfterBarrier(
    modifierSelectCallback: ModifierSelectCallback,
    coopIsWatcher: boolean,
    spoofed: boolean,
  ): Promise<void> {
    if (!(await this.coopAwaitShopBarrier(spoofed))) {
      return;
    }
    // The wait can settle while the other in-process client is ambient. Re-enter the runtime/scene that
    // owns THIS phase before checking currency or touching UI. Production invokes immediately; the duo
    // harness queues until it next installs this exact client context.
    this.coopResumeOnOwningRuntime(() => {
      // #872/#P33: the barrier can also settle AFTER this shop was superseded by the next encounter. A
      // merely non-null currentBattle is insufficient: wave 16 can be live while this wave-15 promise is
      // stale. Only the phase instance that still owns its captured scene may reopen MODIFIER_SELECT.
      if (!this.coopShopSceneAlive("post-barrier owner open")) {
        return;
      }
      if (coopIsWatcher) {
        // #828 guest pick-owner on a guest-owned ME: it does NOT roll (the HOST is the sole ME engine +
        // streamed the pool), so ADOPT the host's streamed options first, THEN open the owner screen.
        void this.startCoopOwnerAdoptOptions(modifierSelectCallback);
        return;
      }
      this.resetModifierSelect(modifierSelectCallback);
      // Co-op (#633): relay our cursor so the partner's screen mirrors it live.
      this.coopBeginMirror("owner");
    });
  }

  /**
   * Run a post-await continuation only under the runtime/scene that constructed this phase. Ambient
   * `globalScene` is process-wide and can point at the other duo-harness client when a promise settles.
   * Binding both together makes the production entitlement check testable without weakening it for the
   * harness. The returned cancel handle is intentionally unused: session teardown clears runtime work.
   */
  private coopResumeOnOwningRuntime(callback: () => void): void {
    if (this.coopOwningRuntime == null) {
      callback();
      return;
    }
    runWhenCoopRuntimeActive(this.coopOwningRuntime, () => {
      if (globalScene !== this.coopOwningScene) {
        coopWarn("reward", "stale shop continuation DROPPED: owning runtime was rebound to another scene");
        return;
      }
      callback();
    });
  }

  /** Complete one phase-owned UI transition only after its construction-time runtime is ambient again. */
  private coopResumeAfterOwningUiTransition(transition: PromiseLike<unknown>, callback: () => void): void {
    void Promise.resolve(transition).then(() => this.coopResumeOnOwningRuntime(callback));
  }

  /** Never let a late parent callback shift an authoritative child that already owns this scene. */
  private coopEndOwningPhaseIfCurrent(context: string): boolean {
    const current = this.coopOwningScene.phaseManager.getCurrentPhase();
    if (current !== this) {
      coopLog(
        "reward",
        `phase-owned end skipped (${context}): current=${current?.phaseName ?? "none"} parent=${this.phaseName}`,
      );
      return false;
    }
    super.end();
    return true;
  }

  /** Awaitable form for post-network continuations that return a loop disposition under the owning runtime. */
  private coopResumeOnOwningRuntimeAsync<T>(callback: () => T | PromiseLike<T>): Promise<T | null> {
    const runtime = this.coopOwningRuntime;
    if (runtime == null) {
      return Promise.resolve().then(callback);
    }
    return new Promise<T | null>((resolve, reject) => {
      runWhenCoopRuntimeActive(runtime, () => {
        if (globalScene !== this.coopOwningScene) {
          coopWarn("reward", "stale shop continuation DROPPED: owning runtime was rebound to another scene");
          resolve(null);
          return;
        }
        try {
          Promise.resolve(callback()).then(resolve, reject);
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  /**
   * #872/P33: is this exact shop phase still entitled to touch its owning screen after an async wait?
   * A parked continuation can resolve after teardown OR after a later battle replaced it. Inspect the
   * captured scene, not ambient `globalScene`, so a legitimate duo-client context swap never over-fires.
   */
  private coopShopSceneAlive(context: string): boolean {
    const battleLive = this.coopOwningScene.currentBattle != null;
    const currentPhase = this.coopOwningScene.phaseManager.getCurrentPhase();
    if (battleLive && currentPhase === this) {
      return true;
    }
    coopWarn(
      "reward",
      `stale shop continuation DROPPED (${context}): `
        + `${battleLive ? `phase was replaced by ${currentPhase?.phaseName ?? "none"}` : "currentBattle is gone"} `
        + "- not opening the shop screen (#872/P33 anti-freeze)",
    );
    return false;
  }

  /** Co-op (#839): block until the partner reaches the shop; recovery timeouts retransmit. */
  private async coopAwaitShopBarrier(spoofed: boolean): Promise<boolean> {
    try {
      if (spoofed) {
        return true; // hotseat: no real partner to wait for
      }
      const rendezvous = getCoopRendezvous();
      const point = this.coopShopPoint();
      if (rendezvous == null || point == null) {
        return true;
      }
      coopLog("rendezvous", `shop-pick-commit barrier AWAIT ${point}`);
      const result = await rendezvous.awaitPartner(point, getCoopRendezvousWaitMs());
      if (result.timedOut) {
        coopWarn(
          "rendezvous",
          `shop-pick-commit barrier ${point} ABORTED during teardown/recovery - pick screen remains closed`,
        );
        return false;
      }
      if (result.authoritativePoint !== undefined && result.authoritativePoint !== point) {
        coopWarn(
          "rendezvous",
          `shop-pick-commit barrier ${point} ROUTED AWAY to host-authoritative ${result.authoritativePoint}; closing stale shop phase`,
        );
        this.end();
        return false;
      }
      if (result.crossPoint !== undefined) {
        // #847 CROSS-POINT: the partner is parked at another sync point (e.g. a phantom next command) and
        // will never reach this shop barrier. Open the pick screen now - the catch-up machinery reconciles.
        // INFO, not the anti-hang WARN (no dead partner, no 60s wait).
        coopLog(
          "rendezvous",
          `shop-pick-commit barrier ${point} host-authoritative route ACKED (partner had ${result.crossPoint}); opening pick screen`,
        );
      }
      return true;
    } catch (e) {
      coopWarn("rendezvous", "shop-pick-commit barrier threw - FAIL CLOSED; pick screen remains closed", e);
      return false;
    }
  }

  /** OWNER: stash the current reward/shop selection so it is relayed once the party
   *  target (if any) resolves. No-op for the watcher (it applies the relayed target). */
  private coopBeginPending(kind: "reward" | "shop", cursor: number, row: number): void {
    const controller = globalScene.gameMode.isCoop ? getCoopController() : null;
    // Pinned-counter owner check (#633): same stability rule as coopRelaySend.
    if (controller?.isLocalOwnerAtCounter(this.coopInteractionStart)) {
      this.coopPendingKind = kind;
      this.coopPendingCursor = cursor;
      this.coopPendingRow = row;
    } else {
      this.coopPendingKind = null;
    }
  }

  /** OWNER: relay the stashed selection now that the resolved `extra` (party slot +
   *  sub-option, or empty for a non-party item) is known. `cost` (#698) is the shop price the
   *  owner is ABOUT to deduct (-1 = free reward, no spend); the post-spend money is streamed so
   *  the watcher sets it verbatim. The flush runs BEFORE the applyModifier deduction, so the
   *  post value is computed inline (money - cost) here rather than read live. */
  private coopFlushPending(extra: number[], cost = -1): boolean {
    if (this.coopPendingKind == null) {
      return false;
    }
    const data =
      this.coopPendingKind === "shop"
        ? [COOP_ACT_SHOP, this.coopPendingRow, ...extra, COOP_COST_TAG, Math.trunc(cost)]
        : [COOP_ACT_REWARD, ...extra];
    // Stream post-spend money only for an actual paid pick (cost > 0). Free rewards (cost -1/0)
    // and WAIVE_ROLL_FEE_OVERRIDE deduct nothing, so leave coopOwnerPostMoney at -1 -> no tag ->
    // the watcher keeps its own (also-nothing) deduction.
    this.coopOwnerPostMoney =
      cost > 0 && !Overrides.WAIVE_ROLL_FEE_OVERRIDE ? Math.trunc(globalScene.money - cost) : -1;
    const deferred = this.coopRelaySend(this.coopPendingCursor, data, this.coopPendingKind);
    this.coopPendingKind = null;
    return deferred;
  }

  /**
   * Co-op (#633) live-cursor mirror seq for THIS reward screen. Combines the interaction
   * turn with the reroll count so each reroll round gets its own cursor stream (stale
   * cosmetic buttons from a prior round can never leak in). Owner and watcher compute it
   * identically from the counter PINNED when the shop opened (coopInteractionStart) + the
   * rerollCount on the re-created phase - NEVER the live counter, which an inbound reconcile
   * broadcast can bump mid-interaction (that drift desynced the owner/watcher seqs and is
   * exactly the "watcher's cursor at the wrong spots" regression).
   */
  private coopMirrorSeq(): number {
    if (getCoopController() == null || this.coopInteractionStart < 0) {
      return -1;
    }
    return coopRewardMirrorSeq(this.coopInteractionStart, this.rerollCount, this.coopRewardSurface) ?? -1;
  }

  /**
   * Co-op (#633): begin mirroring the top-level reward-screen cursor. The OWNER relays each
   * button; the WATCHER replays them onto its identical screen. Bound to MODIFIER_SELECT, so
   * it auto-goes-inert while a sub-menu (party target / fusion) is open and resumes on
   * return. Hard no-op outside a live co-op run.
   */
  private coopBeginMirror(role: "owner" | "watcher"): void {
    if (!globalScene.gameMode.isCoop || getCoopController() == null) {
      return;
    }
    // Past the co-op fence: log which cursor-mirror role this client took + the mirror seq, so the
    // owner's relay stream and the watcher's replay can be paired in the captured log.
    coopLog(
      "interaction",
      `mirror begin role=${role} mirrorSeq=${this.coopMirrorSeq()} interactionStart=${this.coopInteractionStart} reroll=${this.rerollCount}`,
    );
    getCoopUiMirror()?.beginSession(role, UiMode.MODIFIER_SELECT, this.coopMirrorSeq());
  }

  /** Co-op (#633): stop mirroring (interaction left / rerolled / timed out). No-op in solo. */
  private coopEndMirror(): void {
    if (globalScene.gameMode.isCoop) {
      getCoopUiMirror()?.endSession();
    }
  }

  /**
   * Co-op (#828) GUEST pick-owner on a guest-owned ME: the HOST is the sole ME engine, so it rolled +
   * streamed the reward pool. ADOPT that exact list (never re-roll - the guest never ran the ME engine,
   * so its pool + the shared RNG cursor would diverge), THEN open the interactive owner screen + relay
   * the pick exactly like a normal owner (this.coopWatcher stays false - it DRIVES). Only reached when
   * this client OWNS the ME reward PICK but ADOPTS the options (the split axes); the normal owner rolls
   * + drives synchronously in start() and never lands here.
   */
  private async startCoopOwnerAdoptOptions(modifierSelectCallback: ModifierSelectCallback): Promise<void> {
    if (!(await this.coopAdoptOwnerRewardOptions())) {
      return;
    }
    await this.coopResumeOnOwningRuntimeAsync(() => {
      // #872: the adopt wait can also outlive the scene (see coopShopSceneAlive).
      if (!this.coopShopSceneAlive("owner adopt-options open")) {
        return;
      }
      this.resetModifierSelect(modifierSelectCallback);
      // Co-op (#633): relay our cursor so the partner (the pick watcher) mirrors it live.
      this.coopBeginMirror("owner");
    });
  }

  /** Apply one watcher relay only after restoring the exact phase-owned runtime and scene. */
  private coopApplyWatcherAction(
    seq: number,
    localRole: "host" | "guest",
    action: CoopInteractionChoice | null,
  ): CoopRewardWaitDisposition {
    if (!this.coopShopSceneAlive("watcher result apply")) {
      return "end";
    }
    if (action == null) {
      if (isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability)) {
        coopWarn(
          "reward",
          "WATCHER received no exact V2 reward result; retaining the shop and requesting the committed tail",
        );
        getCoopRuntime()?.durability?.reconnect();
        return "recover";
      }
      coopLog("reward", "WATCHER timed out waiting for partner -> leaving reward screen");
      this.coopEndMirror();
      void globalScene.ui.setMode(UiMode.MESSAGE);
      super.end();
      this.coopAdvanceInteraction();
      return "end";
    }
    // Wave-2d: gate adoption through the authoritative operation primitive (idempotent by operationId,
    // stale-/late-rejecting a pick from an earlier interaction or after this one left - the #861 shape).
    const decision = adoptRewardWatcherChoice(
      {
        surface: "reward",
        rewardSurface: this.coopRewardSurface,
        pinned: this.coopInteractionStart,
        presentationGeneration: this.coopRewardPresentationGeneration,
        action: {
          choice: action.choice,
          data: action.data,
          operationId: action.operationId,
          rewardSurface: action.rewardSurface,
        },
        terminal: isCoopRewardActionTerminal("reward", action.kind, action.choice, action.data),
        localRole,
        wave: this.coopRewardWave(),
        turn: this.coopRewardTurn(),
      },
      this.coopRewardOperationBinding,
    );
    if (!decision.adopt) {
      if (decision.reason === "reward-surface-mismatch") {
        failCoopSharedSession(`Reward interaction ${seq} targeted a different ordered surface`);
        return "end";
      }
      coopWarn(
        "reward",
        `WATCHER op-gate rejected relayed action (${decision.reason}) seq=${seq} choice=${action.choice} - keep awaiting terminal (Wave-2d)`,
      );
      return "continue";
    }
    return this.applyRelayedRewardAction(action, decision) ? "end" : "continue";
  }

  /** WATCHER: open the SAME reward screen the owner drives (read-only, cursor-mirrored) and
   *  apply the owner's relayed picks against this client's identical pool until they leave. */
  private async startCoopWatch(): Promise<void> {
    this.coopWatcher = true;
    const controller = getCoopController();
    const relay = getCoopInteractionRelay();
    if (controller == null || relay == null) {
      // No live session: fail safe by leaving the screen so the run never hangs.
      await globalScene.ui.setMode(UiMode.MESSAGE);
      super.end();
      return;
    }
    // Co-op (#633 Fix #2 / #828): adopt the owner's EXACT rolled option list instead of the one we
    // rolled in start() - party luck changes the number of seeded upgrade draws, so our local pool (and
    // the shared RNG cursor) could diverge from the owner's. We wait briefly for the owner's streamed
    // list; on timeout / unknown id we fail closed and suppress the local pool. SKIPPED when we are the
    // option OWNER (the HOST on a guest-owned ME, #828): it ROLLED + STREAMED its own authoritative list
    // and only WATCHES the guest's pick, so it keeps that list rather than adopting (there is no other
    // streamer - it IS the streamer).
    if (this.coopAdoptsOptions) {
      if (!(await this.coopAdoptOwnerRewardOptions())) {
        return;
      }
      // #872: the adopt wait can resume after teardown - the setMode below reads
      // currentBattle.waveIndex via getRerollCost and would NPE-kill the client.
      if (!this.coopShopSceneAlive("watcher adopt-options open")) {
        return;
      }
    }
    // Open the SAME reward screen the owner drives (identical options/prices/money - now
    // guaranteed identical by the adopted list), with a NO-OP callback: the watcher's local
    // input is blocked at the UI layer, replayed owner buttons only move the cursor, and the
    // AUTHORITATIVE outcome is the relayed action loop below. The watcher's apply path never
    // touches this handler (all `!coopWatcher` guarded), so the open screen is purely a
    // cosmetic, cursor-mirrored projection.
    const opened = await this.coopResumeOnOwningRuntimeAsync(() => {
      if (!this.coopShopSceneAlive("watcher screen open")) {
        return false;
      }
      return globalScene.ui
        .setMode(
          UiMode.MODIFIER_SELECT,
          this.isPlayer(),
          this.typeOptions,
          () => false,
          this.getRerollCost(globalScene.lockModifierTiers),
        )
        .then(() => true);
    });
    if (opened !== true) {
      return;
    }
    const ready = await this.coopResumeOnOwningRuntimeAsync(() => {
      if (!this.coopShopSceneAlive("watcher screen ready")) {
        return false;
      }
      // Watchers open the same real surface through a separate async path from resetModifierSelect.
      this.notifyCoopContinuationSurfaceReady();
      this.coopBeginMirror("watcher");
      return true;
    });
    if (ready !== true) {
      return;
    }
    // Await on the PINNED interaction counter (#633), matching the owner's pinned send seq.
    // Reading the live counter here would let an inbound reconcile broadcast (which can bump
    // it mid-interaction) move our await seq off the owner's send seq -> we'd stop receiving
    // the owner's picks and hang ("watcher stuck / cursor at the wrong spots").
    const seq = this.coopInteractionStart;
    this.coopRewardOperationBinding ??= captureCoopRewardOperationBinding();
    for (;;) {
      const action = await relay.awaitInteractionChoice(
        seq,
        COOP_REWARD_WAIT_MS,
        COOP_REWARD_CHOICE_KINDS,
        this.coopRewardSurface ?? null,
        undefined,
        this.coopWaitLease.signal,
      );
      const disposition = await this.coopResumeOnOwningRuntimeAsync(() =>
        this.coopApplyWatcherAction(seq, controller.role, action),
      );
      if (disposition === "recover") {
        await new Promise<void>(resolve => setTimeout(resolve, COOP_REWARD_RECOVERY_REARM_MS));
        const stillLive = await this.coopResumeOnOwningRuntimeAsync(() =>
          this.coopShopSceneAlive("watcher V2 result re-arm"),
        );
        if (stillLive !== true) {
          return;
        }
        continue;
      }
      if (disposition !== "continue") {
        return;
      }
    }
  }

  /**
   * WATCHER: apply one relayed reward-screen action against the identical pool.
   * Returns true when this phase is finished (terminal pick / skip / reroll-handoff),
   * false to keep waiting for the next pick (shop buy / lock / transfer).
   */
  private applyRelayedRewardAction(
    action: CoopInteractionChoice,
    decision?: Extract<ReturnType<typeof adoptRewardWatcherChoice>, { adopt: true }>,
  ): boolean {
    if (decision?.requiresAuthorityCommit) {
      this.coopPendingAuthorityOperationId = decision.operationId ?? null;
    }
    const projectionOnly = decision?.authoritativeProjection === true;
    const noop: ModifierSelectCallback = () => false;
    // Peel the tagged post-money and validated price before positional decoding. The retained payload keeps
    // both so a renderer can recreate a paid continuation without recalculating a potentially divergent cost.
    let relayedMoney = -1;
    let relayedCost = -1;
    let data = action.data ?? [];
    if (data.length >= 2 && data.at(-2) === COOP_MONEY_TAG) {
      relayedMoney = data.at(-1) ?? -1;
      data = data.slice(0, -2);
    }
    if (data.length >= 2 && data.at(-2) === COOP_COST_TAG) {
      relayedCost = data.at(-1) ?? -1;
      data = data.slice(0, -2);
    }
    this.coopRelayedMoney = relayedMoney;
    const actCode = data.length > 0 ? data[0] : undefined;
    const actName =
      actCode === COOP_ACT_REWARD
        ? "REWARD"
        : actCode === COOP_ACT_SHOP
          ? "SHOP"
          : actCode === COOP_ACT_TRANSFER
            ? "TRANSFER"
            : actCode === COOP_ACT_LOCK
              ? "LOCK"
              : actCode === COOP_ACT_CHECK
                ? "CHECK"
                : action.choice === COOP_INTERACTION_LEAVE
                  ? "LEAVE"
                  : action.choice === COOP_INTERACTION_REROLL
                    ? "REROLL"
                    : "?";
    coopLog(
      "reward",
      `WATCHER applying relayed action seq=${this.coopInteractionStart} act=${actName} choice=${action.choice} data=${action.data === undefined ? "-" : `[${action.data.join(",")}]`}`,
    );
    if (action.choice === COOP_INTERACTION_LEAVE) {
      const operationId = decision?.operationId ?? this.coopPendingAuthorityOperationId;
      const hostRetainedTerminal =
        !projectionOnly
        && getCoopController()?.role === "host"
        && isCoopRewardRetainedResultMode(this.coopRewardOperationBinding);
      const v2Terminal =
        operationId != null && isCoopV2InteractionCutoverActive(this.coopRewardOperationBinding?.durability);
      if (hostRetainedTerminal && v2Terminal) {
        this.coopRelayedMoney = -1;
        this.coopEndMirror();
        void globalScene.ui.setMode(UiMode.MESSAGE);
        this.coopProveV2RewardOperationComplete(operationId);
        if (!this.coopCommitPendingAuthorityResult(operationId)) {
          return true;
        }
        this.coopAwaitTerminalMaterialApplied(operationId);
        return true;
      }
      if (!projectionOnly) {
        if (hostRetainedTerminal && operationId == null) {
          failCoopSharedSession("Host reward watcher terminal had no retained operation identity");
          return true;
        }
        if (!this.coopCommitPendingAuthorityResult(operationId)) {
          return true;
        }
      }
      this.coopRelayedMoney = -1;
      this.coopEndMirror();
      if (hostRetainedTerminal) {
        void globalScene.ui.setMode(UiMode.MESSAGE);
        this.coopAwaitTerminalMaterialApplied(operationId!);
        return true;
      }
      // This retained terminal already owns the structural continuation. Do not defer the queue shift behind
      // a cosmetic mode-transition promise: a scene/context replacement can outlive that promise and leave
      // the watcher parked after it has already materialized and ACKed the authoritative result.
      void globalScene.ui.setMode(UiMode.MESSAGE);
      this.coopProveV2RewardOperationComplete(operationId);
      super.end();
      this.coopAdvanceInteraction();
      return true;
    }
    if (action.choice === COOP_INTERACTION_REROLL) {
      // rerollModifiers unshifts a fresh SelectModifierPhase (which re-enters watch on the
      // same interaction seq, but a NEW mirror seq since rerollCount bumps) and ends this
      // one - so end this round's cursor stream before the new screen opens. rerollModifiers
      // reads coopRelayedMoney (set above) to set money host-authoritatively (#698).
      this.coopEndMirror();
      if (projectionOnly) {
        globalScene.reroll = true;
        globalScene.phaseManager.unshiftNew(
          "SelectModifierPhase",
          this.rerollCount + 1,
          this.typeOptions.map(o => o.type?.tier).filter(t => t !== undefined) as ModifierTier[],
          undefined,
          false,
          { kind: "inherited", address: this.coopSourceAddress },
          this.coopRewardSurface,
          0,
          this.baseOptionCount,
          this.freePicksRemaining,
        );
        globalScene.ui.clearText();
        const messageReady = this.coopOwningScene.ui.setMode(UiMode.MESSAGE);
        this.coopResumeAfterOwningUiTransition(messageReady, () => {
          this.coopProveV2RewardOperationComplete(decision?.operationId);
          this.coopEndOwningPhaseIfCurrent("projected reroll terminal");
        });
      } else {
        this.rerollModifiers();
      }
      this.coopRelayedMoney = -1;
      return true;
    }
    const act = data[0];
    if (act === COOP_ACT_LOCK) {
      this.coopRelayedMoney = -1;
      if (projectionOnly) {
        // The complete authoritative state already installed the resulting lock value verbatim. Never
        // toggle locally here: a redelivery or a pre-existing drift would invert the canonical result.
        this.coopResumeOwnerShopAfterProjection();
        this.coopProveV2RewardOperationComplete(decision?.operationId);
      } else {
        this.toggleRerollLock();
      }
      return false;
    }
    if (act === COOP_ACT_TRANSFER) {
      this.coopRelayedMoney = -1;
      if (projectionOnly) {
        this.coopResumeOwnerShopAfterProjection();
        this.coopProveV2RewardOperationComplete(decision?.operationId);
      } else {
        this.applyTransfer(data[1], data[2], data[3], data[4]);
        this.coopProveV2RewardOperationComplete(decision?.operationId);
        this.coopCommitPendingAuthorityResult(decision?.operationId);
      }
      return false;
    }
    if (act === COOP_ACT_REWARD) {
      // #854: a relayed reward cursor OUT OF RANGE of this client's adopted option pool is a wire
      // anomaly - a stale/superseded pick left buffered on the reward seq (the live 'stuck after a
      // mystery event' capture: a phantom `choice=4 data=[0]` sat in the reward inbox when the post-ME
      // shop watch armed, while the ADOPTED pool held only 2 options), or a genuine pool divergence.
      // Applying it read `typeOptions[cursor].type` of undefined and CRASHED the watcher
      // (unhandledrejection) - killing the reward-shop phase FOREVER: the guest stranded a wave behind
      // AND the reward-cursor uiMirror never closed (it overlaid the continuing game). Ignore it LOUDLY
      // and keep waiting for the authoritative terminal (the owner's LEAVE, or the ME 9M terminal), which
      // the cosmetic mirror is subordinate to - mirroring the uiMirror drain's #852 "never kill the
      // watcher" defense-in-depth.
      if (action.choice < 0 || action.choice >= this.typeOptions.length) {
        this.coopRelayedMoney = -1;
        coopWarn(
          "reward",
          `WATCHER ignoring OUT-OF-RANGE relayed reward cursor=${action.choice} (pool=${this.typeOptions.length}) `
            + "- stale/divergent pick; keep waiting for the authoritative terminal (#854)",
        );
        return false;
      }
      this.coopRelayedSlot = data[1] ?? -1;
      this.coopRelayedOption = data[2] ?? 0;
      this.coopRelayedBuild = decodeErFusionBuild(data, 3);
      if (projectionOnly) {
        const modifierType = this.typeOptions[action.choice]?.type;
        const continuation =
          modifierType != null
          && this.queueCoopProjectedModifierFollowUp(
            modifierType,
            this.coopRelayedSlot,
            this.coopRelayedOption,
            -1,
            `reward:${action.choice}`,
          );
        this.coopRelayedMoney = -1;
        this.coopEndMirror();
        const messageReady = this.coopOwningScene.ui.setMode(UiMode.MESSAGE);
        this.coopResumeAfterOwningUiTransition(messageReady, () => {
          this.coopProveV2RewardOperationComplete(decision?.operationId);
          this.coopEndOwningPhaseIfCurrent("projected reward terminal");
          if (!continuation) {
            this.coopAdvanceInteraction();
          }
        });
        return true;
      }
      // coopRelayedMoney (set above) drives applyModifier's set-verbatim for a PAID reward (#698);
      // -1 (free reward / older host) falls back to the unchanged deduction.
      this.selectRewardModifierOption(action.choice, noop);
      this.coopRelayedMoney = -1;
      return true;
    }
    if (act === COOP_ACT_SHOP) {
      this.coopRelayedSlot = data[2] ?? -1;
      this.coopRelayedOption = data[3] ?? 0;
      this.coopRelayedBuild = decodeErFusionBuild(data, 4);
      if (projectionOnly) {
        const shopOptions = getPlayerShopModifierTypeOptionsForWave(
          this.coopRewardWave(),
          globalScene.getWaveMoneyAmount(1),
        );
        const row = data[1] ?? -1;
        const shopOption =
          shopOptions[
            row > 2 || shopOptions.length <= SHOP_OPTIONS_ROW_LIMIT
              ? action.choice
              : action.choice + SHOP_OPTIONS_ROW_LIMIT
          ];
        if (shopOption?.type != null) {
          this.queueCoopProjectedModifierFollowUp(
            shopOption.type,
            this.coopRelayedSlot,
            this.coopRelayedOption,
            relayedCost,
            `shop:${row}:${action.choice}`,
          );
        }
        this.coopRelayedMoney = -1;
        this.coopResumeOwnerShopAfterProjection();
        this.coopProveV2RewardOperationComplete(decision?.operationId);
        return false;
      }
      // coopRelayedMoney (set above) drives applyModifier's set-verbatim for the buy (#698).
      this.selectShopModifierOption(data[1], action.choice, noop);
      this.coopRelayedMoney = -1;
      return false;
    }
    if (act === COOP_ACT_CHECK) {
      // CHECK ops are NON-terminal: the owner is still in the shop. Apply against our identical
      // party and keep watching for the next relayed pick / op / leave.
      this.coopRelayedMoney = -1;
      if (projectionOnly) {
        this.coopResumeOwnerShopAfterProjection();
        const presentationReady = this.settleRelayedCheckPresentation(data[1], data.slice(2));
        if (presentationReady == null) {
          this.coopProveV2RewardOperationComplete(decision?.operationId);
        } else {
          // The immutable state has already installed the authoritative party permutation. The CHECK op
          // still owns its visual projection: await the real battle atlas/info surface before acknowledging
          // controlInstalled, otherwise the next action can retire this entry while one seat is blank.
          void presentationReady.then(
            () => this.coopResumeOnOwningRuntime(() => this.coopProveV2RewardOperationComplete(decision?.operationId)),
            error =>
              this.coopResumeOnOwningRuntime(() =>
                failCoopSharedSession(
                  `Check Team reorder could not project the authoritative watcher field: ${String(error)}`,
                ),
              ),
          );
        }
      } else {
        this.applyRelayedCheckOp(data[1], data.slice(2));
        this.coopProveV2RewardOperationComplete(decision?.operationId);
        this.coopCommitPendingAuthorityResult(decision?.operationId);
      }
      return false;
    }
    this.coopRelayedMoney = -1;
    coopWarn("reward", `WATCHER ignoring unknown reward action choice=${action.choice} data=${data.join(",")}`);
    return false;
  }

  /**
   * WATCHER (#633 B9b): reproduce one OWNER "Check Team" party mutation against this client's
   * identical party. Each op resolves its target by SLOT INDEX against the pre-op party - which
   * is guaranteed identical on both sides because every CHECK op is relayed and applied in the
   * same FIFO order on this seq, so neither side mutates ahead of the other. The effect mirrors
   * the owner's exact code path (the same wrappers / the same form-change trigger), so the hashed
   * fields converge.
   */
  /**
   * Co-op (#633 B9b) WATCHER: the SAME ordered + filtered form-change-item modifier list the OWNER's
   * PartyUiHandler.getFormChangeItemsModifiers(pokemon) produced, so the relayed index resolves to
   * the SAME modifier. Replicated here (not called on the handler) because the watcher has no
   * PartyUiHandler open. The base order is acquisition order (findModifiers = a stable .filter over
   * globalScene.modifiers, kept identical across clients by FIFO-relayed acquisitions); the
   * Necrozma / active-form filter branches mirror the handler verbatim. Keep in lockstep with
   * PartyUiHandler.getFormChangeItemsModifiers.
   */
  private coopFormChangeItemsModifiers(mon: PlayerPokemon): PokemonFormChangeItemModifier[] {
    let mods = globalScene.findModifiers(
      m => m instanceof PokemonFormChangeItemModifier && m.pokemonId === mon.id,
    ) as PokemonFormChangeItemModifier[];
    const ultraNecrozmaModifiers = mods.filter(m => m.active && m.formChangeItem === FormChangeItem.ULTRANECROZIUM_Z);
    if (ultraNecrozmaModifiers.length > 0) {
      return ultraNecrozmaModifiers;
    }
    const activeCalyriteModifiers = mods.filter(m => m.active && m.formChangeItem === FormChangeItem.CALYRITE);
    if (activeCalyriteModifiers.length > 0) {
      return activeCalyriteModifiers;
    }
    const activeCalyrexRider = mods.some(
      m =>
        m.active
        && (m.formChangeItem === FormChangeItem.ICY_REINS_OF_UNITY
          || m.formChangeItem === FormChangeItem.SHADOW_REINS_OF_UNITY),
    );
    if (activeCalyrexRider) {
      mods = mods.filter(
        m =>
          m.active
          || m.formChangeItem === FormChangeItem.CALYRITE
          || m.formChangeItem === FormChangeItem.ULTRANECROZIUM_Z,
      );
    } else if (mods.find(m => m.active)) {
      mods = mods.filter(m => m.active || m.formChangeItem === FormChangeItem.ULTRANECROZIUM_Z);
    } else if (mon.species.speciesId === SpeciesId.NECROZMA) {
      mods = mods.filter(m => m.formChangeItem !== FormChangeItem.ULTRANECROZIUM_Z);
    }
    return mods;
  }

  private applyRelayedCheckOp(op: number, rest: number[]): void {
    const party = globalScene.getPlayerParty();
    // WATCHER applies one relayed owner CHECK-team mutation against its identical party. Log the
    // decoded op + payload + the pre-op party length so a divergence in this stream is visible.
    // Only the watcher reaches this (the owner mutates via its own PartyUiHandler), so unguarded.
    coopLog(
      "party",
      `WATCHER applyCheckOp op=${coopCheckOpName(op)}(${op}) rest=[${rest.join(",")}] partyLen=${party.length}`,
    );
    switch (op) {
      case COOP_CHECK_OP_REORDER: {
        const [src, dst] = rest;
        if (src < party.length && dst < party.length) {
          [party[src], party[dst]] = [party[dst], party[src]];
          void this.settleRelayedCheckPresentation(op, rest)?.catch(error => {
            coopWarn("party", `WATCHER party-reorder presentation retained old field: ${String(error)}`);
          });
        }
        return;
      }
      case COOP_CHECK_OP_GIVE: {
        // Mirrors the owner's PartyUiHandler GIVE_TO_PARTNER: flip coopOwner + re-interleave the
        // party so the field leads stay host/guest (coopGiveMonToPartner). Slot resolved pre-op.
        const mon = party[rest[0]];
        if (mon != null) {
          coopGiveMonToPartner(mon);
        }
        return;
      }
      case COOP_CHECK_OP_RELEASE: {
        // Reproduce the owner's doRelease effect EXACTLY: strip the released mon's held-item
        // modifiers AND splice it out, so the hashed `modifiers` multiset + `party` both converge.
        // (Using a look-alike removal API that skips removePartyMemberModifiers would leave the
        // released mon's items in our modifier set -> a checksum mismatch -> a resync.)
        const slot = rest[0];
        if (party[slot] != null) {
          void globalScene.removePartyMemberModifiers(slot);
          const removed = party.splice(slot, 1)[0];
          removed.destroy();
        }
        return;
      }
      case COOP_CHECK_OP_UNSPLICE: {
        const mon = party[rest[0]];
        if (mon?.isFusion()) {
          // Async on BOTH sides (the owner's unfuse() is also .then-chained); a brief one-side
          // window self-heals via the per-turn checksum. Do NOT try to make it synchronous.
          void mon.unfuse();
        }
        return;
      }
      case COOP_CHECK_OP_RENAME: {
        const mon = party[rest[0]];
        if (mon != null) {
          mon.nickname = String.fromCodePoint(...rest.slice(1));
          void mon.updateInfo();
        }
        return;
      }
      case COOP_CHECK_OP_UNPAUSE_EVO: {
        const mon = party[rest[0]];
        if (mon != null) {
          mon.pauseEvolutions = !mon.pauseEvolutions;
        }
        return;
      }
      case COOP_CHECK_OP_FORM_ITEM: {
        // Mirror the owner's PartyUiHandler form-change-item toggle. The owner resolved the
        // modifier as getFormChangeItemsModifiers(mon)[formItemIndex]; that ordering is the
        // acquisition order of globalScene.modifiers (findModifiers is a stable .filter), which is
        // identical across clients because every persistent-modifier acquisition is relayed and
        // applied in the same FIFO order (PersistentModifier.add is a deterministic append). So
        // the SAME predicate + index resolves the SAME modifier here. We query the form-change-item
        // modifiers directly (the watcher has no PartyUiHandler open), toggle .active, and fire the
        // identical SpeciesFormChangeItemTrigger so formIndex converges.
        const mon = party[rest[0]] as PlayerPokemon | undefined;
        if (mon != null) {
          const formMods = this.coopFormChangeItemsModifiers(mon);
          const modifier = formMods[rest[1]];
          if (modifier != null) {
            modifier.active = !modifier.active;
            globalScene.triggerPokemonFormChange(mon, SpeciesFormChangeItemTrigger, false, true);
          }
        }
        return;
      }
    }
  }

  /** Project a relayed CHECK mutation whose authoritative DATA was already applied. */
  private settleRelayedCheckPresentation(op: number, rest: number[]): Promise<number> | null {
    if (op !== COOP_CHECK_OP_REORDER) {
      return null;
    }
    const [src, dst] = rest;
    const party = globalScene.getPlayerParty();
    const fieldSize = globalScene.currentBattle?.getBattlerCount() ?? 1;
    if (
      !Number.isSafeInteger(src)
      || !Number.isSafeInteger(dst)
      || src < 0
      || dst < 0
      || src >= party.length
      || dst >= party.length
      || (src >= fieldSize && dst >= fieldSize)
    ) {
      return null;
    }
    return settleCoopPartyReorderPresentationReady(globalScene, fieldSize);
  }
}
