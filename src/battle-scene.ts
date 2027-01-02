import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { Animation } from "#app/animations";
import { Battle } from "#app/battle";
import {
  ANTI_VARIANCE_WEIGHT_MODIFIER,
  BASE_MYSTERY_ENCOUNTER_SPAWN_WEIGHT,
  MYSTERY_ENCOUNTER_SPAWN_MAX_WEIGHT,
} from "#app/constants";
import { consumePendingDevGhostTeam } from "#app/dev-tools/registry";
import type { GameMode } from "#app/game-mode";
import { getGameMode } from "#app/game-mode";
import { timedEventManager } from "#app/global-event-manager";
import { initGlobalScene } from "#app/global-scene";
import { starterColors } from "#app/global-vars/starter-colors";
import { InputsController } from "#app/inputs-controller";
import { LoadingScene } from "#app/loading-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import Overrides from "#app/overrides";
import type { Phase } from "#app/phase";
import { PhaseManager } from "#app/phase-manager";
import { FieldSpritePipeline } from "#app/pipelines/field-sprite";
import { InvertPostFX } from "#app/pipelines/invert";
import { RewardRateAuraPipeline } from "#app/pipelines/reward-rate-aura-pipeline";
import { SpritePipeline } from "#app/pipelines/sprite";
import { SceneBase } from "#app/scene-base";
import { TurnCommandManager } from "#app/turn-command-manager";
import { UiInputs } from "#app/ui-inputs";
import { STARTING_WAVE } from "#balance/misc";
import { pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { FRIENDSHIP_GAIN_FROM_BATTLE } from "#balance/starters";
import { initCommonAnims, initMoveAnim, loadCommonAnimAssets, loadMoveAnimAssets } from "#data/battle-anims";
import {
  type BattleFormat,
  DOUBLE_FORMAT,
  getBattleFormatById,
  legacyFormat,
  SINGLE_FORMAT,
  TRIPLE_BATTLE_GHOST_RARITY,
  TRIPLE_BATTLE_RARITY,
  TRIPLE_FORMAT,
} from "#data/battle-format";
import { getDailyMysteryEncounter } from "#data/daily-seed/daily-run";
import { allMoves, allSpecies, biomeDepths, modifierTypes } from "#data/data-lists";
import { classicFinalBossDialogue } from "#data/dialogue";
import { ER_SILKEN_DECREE_ABILITY_ID } from "#data/elite-redux/abilities/silken-decree";
import { getActiveFieldAmbientVfx, hexToNumber } from "#data/elite-redux/condition-studio/condition-registry";
import { COOP_WAVE_NO_ME } from "#data/elite-redux/coop/coop-battle-stream";
import { getCoopBiomeTransitionTailPermit } from "#data/elite-redux/coop/coop-renderer-gate";
import {
  getCoopBattleStreamer,
  getCoopController,
  isCoopAuthoritativeGuest,
  isShowdownGuestFlip,
} from "#data/elite-redux/coop/coop-runtime";
import {
  consumeStagingTestEncounterOverride,
  findGuaranteedExactWaveCustomEncounter,
  getCustomEncounterWeightMultiplier,
  getStagingTestEncounterOverride,
} from "#data/elite-redux/encounter-studio/init-custom-encounters";
import { grantErAchievementReward } from "#data/elite-redux/er-achievement-rewards";
import { erExtraRivalTypeForWave } from "#data/elite-redux/er-battle-frequency";
import {
  erBiomeBossChancePct,
  erBiomeBossEveryWave,
  erBiomeEventRateMult,
  erBiomeForcedBossBars,
} from "#data/elite-redux/er-biome-encounters";
import { erNotorietyBossChancePct, erNotorietyItemRateMult } from "#data/elite-redux/er-biome-notoriety";
import {
  erBiomeRoutingActive,
  getErPrevBiome,
  rollErNextBiomeNodes,
  setErPendingNodes,
} from "#data/elite-redux/er-biome-routing";
import { getErBiomeRule } from "#data/elite-redux/er-biome-rules";
import { erBiomeJustEnteredAfterWave, erIsBiomeEnd, erRollBiomeLength } from "#data/elite-redux/er-biome-structure";
import {
  ER_BLACK_SHINY_TINT,
  isErBlackShiny,
  pinErBlackShinyGiftAbility,
  promoteToErBlackShinyInBattle,
} from "#data/elite-redux/er-black-shinies";
import { erHasAntiTheftLock } from "#data/elite-redux/er-community-items";
import {
  ER_ALL_DEFERRED_BGM_FILES,
  ensureDeferredSeLoaded,
  ensureDeferredWeatherSpriteLoaded,
} from "#data/elite-redux/er-deferred-assets";
import {
  getErEndlessCycle,
  getErEndlessCycleWave,
  getErEndlessEquivalentDepth,
  getErEndlessNemesisRelicBudgetMultiplier,
  getErEndlessRaidBossSegments,
  hasErEndlessRift,
  isErEndlessContinuationActive,
  isErEndlessRaidWave,
} from "#data/elite-redux/er-endless-continuation";
import { clearErFightTokens } from "#data/elite-redux/er-fight-tokens";
import { isErFinalBossSpecies } from "#data/elite-redux/er-final-boss";
import { getFunModeConfig, isFunDebugModeActive } from "#data/elite-redux/er-fun-mode";
import { getLastGenericTrainerType, markGenericTrainerType } from "#data/elite-redux/er-generic-trainer-run-state";
import { type GhostTrainerProfile, sanitizeGhostProfile } from "#data/elite-redux/er-ghost-profile";
import type { GhostTeamSnapshot } from "#data/elite-redux/er-ghost-teams";
import {
  applyGhostTrainerPresentation,
  getErEndlessBossHeldItems,
  getErGhostSnapshot,
  getErGhostSnapshotSpecies,
  ghostWavesForCurrentRun,
  hasErGhostOverride,
  isErGhostEnemyPokemon,
  markTrainerAsGhost,
  maybePrefetchGhostTeams,
  shouldRestoreErGhostSavedInventory,
  takeGhostForWave,
} from "#data/elite-redux/er-ghost-teams";
import { isErLockedForm, isErLockedSpecies } from "#data/elite-redux/er-locked-species";
import { getMagicRunMoneyMultiplier } from "#data/elite-redux/er-magic-run";
import { recordErBiomeVisited } from "#data/elite-redux/er-map-nodes";
import { erTeamMoneyBonusPercent } from "#data/elite-redux/er-money-streak";
import { erGauntletActive, erGauntletPickMeType, erGauntletWaveKind } from "#data/elite-redux/er-mystery-gauntlet";
import { resetErRelicBattleState } from "#data/elite-redux/er-relic-battle-state";
import {
  ER_RELIC_CONFIG,
  type ErRelicKind,
  erCoinPurseBonusPercent,
  erMysteryCharmTargetBonus,
  resetErEnemyRelicBattleState,
  resetErRelicBiomeState,
} from "#data/elite-redux/er-relics";
import { grantErResistBerries } from "#data/elite-redux/er-resist-berries";
import { getErDifficulty, isErVanillaDifficulty } from "#data/elite-redux/er-run-difficulty";
import {
  getErMysteryEncounterTarget,
  getErProgressionWave,
  isErChapterStartWave,
  isErSprintMode,
  isErSprintRun,
} from "#data/elite-redux/er-run-pacing";
import { removeErSpriteAnims } from "#data/elite-redux/er-sprite-anim";
import { chromaKeyErSpriteTexture } from "#data/elite-redux/er-sprite-chroma-key";
import {
  collectAnimatingTextureKeys,
  collectLiveDisplayTextureKeys,
  ErPokemonTextureLru,
  getErPokemonTextureLruMax,
  getErPokemonTextureLruSoftCap,
  releaseTextureFromObjects,
} from "#data/elite-redux/er-sprite-lru";
import { applyErTrainerHeldItems } from "#data/elite-redux/er-trainer-runtime-hook";
import { ErWardStoneModifier, grantErWardStone } from "#data/elite-redux/er-ward-stones";
import { erBattleFormDumpToBaseSpeciesId } from "#data/elite-redux/init-elite-redux-er-custom-form-changes";
import { CASCOON_ANGELS_WRATH_MOVES } from "#data/elite-redux/init-elite-redux-movesets";
import {
  customItemMysteryEncounterTargetBonus,
  onCustomItemBiomeChange,
} from "#data/elite-redux/item-studio/custom-item-hook";
import { CustomHeldItemModifier } from "#data/elite-redux/item-studio/init-custom-items";
import {
  generateEndlessEnemyBoonLoadout,
  generateMoodyEnemyBoonLoadout,
  resetMoodyEnemyBoonLoadout,
  setMoodyEnemyBoonLoadout,
} from "#data/elite-redux/moody/moody-enemy";
import { prepareMoodyFormationItemActivation } from "#data/elite-redux/moody/moody-formation-game-adapter";
import {
  getMoodyCoordinatorItemRule,
  notifyMoodyCoordinatorPokemonPermanentlyRemoved,
  prepareMoodyCoordinatorEnemyGeneration,
  prepareMoodyCoordinatorItemActivation,
} from "#data/elite-redux/moody/moody-runtime-game-adapter";
import { notifyMoodyCoordinatorItemInventory } from "#data/elite-redux/moody/moody-runtime-item-adapter";
import { clearAllBattleMoveAuras } from "#data/elite-redux/move-studio/move-runtime-hooks";
import {
  getShowdownBattleFormat,
  getShowdownFieldOpponentManifest,
  getShowdownFieldOpponentName,
  getShowdownFieldOpponentProfile,
} from "#data/elite-redux/showdown/showdown-battle-state";
import { markTrainerAsShowdown } from "#data/elite-redux/showdown/showdown-enemy-build";
import type { SpeciesFormChangeTrigger } from "#data/form-change-triggers";
import { SpeciesFormChangeManualTrigger, SpeciesFormChangeTimeOfDayTrigger } from "#data/form-change-triggers";
import { Gender } from "#data/gender";
import type { SpeciesFormChange } from "#data/pokemon-forms";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { getInFlightAtlasLoadKeys, type PokemonSpecies, type PokemonSpeciesFilter } from "#data/pokemon-species";
import { getTypeRgb } from "#data/type";
import { BattleStyle } from "#enums/battle-style";
import { BattleType } from "#enums/battle-type";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { BiomeId } from "#enums/biome-id";
import { Challenges } from "#enums/challenges";
import { EaseType } from "#enums/ease-type";
import { ExpGainsSpeed } from "#enums/exp-gains-speed";
import { ExpNotification } from "#enums/exp-notification";
import { ClassicFixedBossWaves } from "#enums/fixed-boss-waves";
import { FormChangeItem } from "#enums/form-change-item";
import { GameModes } from "#enums/game-modes";
import { ModifierPoolType } from "#enums/modifier-pool-type";
import { MoneyFormat } from "#enums/money-format";
import { MoveId } from "#enums/move-id";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { Nature } from "#enums/nature";
import { PlayerGender } from "#enums/player-gender";
import { PokeballType } from "#enums/pokeball";
import type { PokemonAnimType } from "#enums/pokemon-anim-type";
import { PokemonType } from "#enums/pokemon-type";
import { ShopCursorTarget } from "#enums/shop-cursor-target";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import { TimeOfDay } from "#enums/time-of-day";
import type { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { UiTheme } from "#enums/ui-theme";
import { WeatherType } from "#enums/weather-type";
import { NewArenaEvent } from "#events/battle-scene";
import { Arena } from "#field/arena";
import { ArenaBase } from "#field/arena-base";
import { DamageNumberHandler } from "#field/damage-number-handler";
import type { Pokemon } from "#field/pokemon";
import { EnemyPokemon, PlayerPokemon } from "#field/pokemon";
import { PokemonSpriteSparkleHandler } from "#field/pokemon-sprite-sparkle-handler";
import { Trainer } from "#field/trainer";
import { materializeHeldModifierConfig } from "#modifiers/held-modifier-config";
import type { Modifier, ModifierPredicate, TurnHeldItemTransferModifier } from "#modifiers/modifier";
import {
  ConsumableModifier,
  ConsumablePokemonModifier,
  DoubleBattleChanceBoosterModifier,
  ErRelicModifier,
  ExpBalanceModifier,
  ExpShareModifier,
  FusePokemonModifier,
  HealingBoosterModifier,
  ModifierBar,
  MultipleParticipantExpBonusModifier,
  MysteryEventRateBoosterModifier,
  PermanentTripleBattleBoosterModifier,
  PersistentModifier,
  PokemonExpBoosterModifier,
  PokemonFormChangeItemModifier,
  PokemonHeldItemModifier,
  PokemonHpRestoreModifier,
  PokemonIncrementingStatModifier,
  RememberMoveModifier,
  TripleBattleChanceBoosterModifier,
} from "#modifiers/modifier";
import {
  FormChangeItemModifierType,
  getDefaultModifierTypeForTier,
  getEnemyModifierTypesForWave,
  getLuckString,
  getLuckTextTint,
  getPartyLuckValue,
  type ModifierType,
  ModifierTypeGenerator,
  PokemonHeldItemModifierType,
} from "#modifiers/modifier-type";
import { withMoveEffectUser } from "#moves/apply-attrs";
import { PokemonMove } from "#moves/pokemon-move";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterSaveData } from "#mystery-encounters/mystery-encounter-save-data";
import { allMysteryEncounters, mysteryEncountersByBiome } from "#mystery-encounters/mystery-encounters";
import { SPLICER_MACHINE_SPAWN_PERCENT } from "#mystery-encounters/splicer-machine-encounter";
import { dedicatedRetryKeys } from "#plugins/cache-busted-loader-plugin";
import {
  applyErShinyLabSpriteFxTexture,
  clearErShinyLabSpriteFxTexture,
  ER_SHINY_LAB_MINI_ICON_RENDER_PAD,
  erShinyLabSpriteFxStateKey,
  getErShinyLabBattleFxLoopMs,
  getErShinyLabPokemonBattleSource,
  getErShinyLabPokemonIconSource,
  getErShinyLabSpriteFxLookForPokemon,
  getErShinyLabSpriteFxTime,
  hasErShinyLabAnySpriteFx,
  hasErShinyLabExactSpriteFx,
} from "#sprites/er-shiny-lab-sprite-fx";
import { expSpriteKeys } from "#sprites/sprite-keys";
import { hasExpSprite } from "#sprites/sprite-utils";
import type { Variant } from "#sprites/variant";
import { clearVariantData, variantData } from "#sprites/variant";
import type { Achv } from "#system/achv";
import { achvs, ModifierAchv, MoneyAchv } from "#system/achv";
import { GameData } from "#system/game-data";
import { initGameSpeed } from "#system/game-speed";
import { getModifierDataTypeFactory } from "#system/modifier-data";
import type { PokemonData } from "#system/pokemon-data";
import { MusicPreference } from "#system/settings";
import type { Voucher } from "#system/voucher";
import { vouchers } from "#system/voucher";
import { trainerConfigs } from "#trainers/trainer-config";
import type { Constructor } from "#types/common";
import type { HeldModifierConfig } from "#types/held-modifier-config";
import type { Localizable } from "#types/locales";
import type {
  NewBattleConstructedProps,
  NewBattleInitialProps,
  NewBattleResolvedProps,
  NewBattleSavedProps,
} from "#types/new-battle-props";
import type { SessionSaveData } from "#types/save-data";
import { AbilityBar } from "#ui/ability-bar";
import { ArenaFlyout } from "#ui/arena-flyout";
import { CandyBar } from "#ui/candy-bar";
import { CharSprite } from "#ui/char-sprite";
import { getDebugOverlay } from "#ui/llm-director-debug-overlay";
import { PartyExpBar } from "#ui/party-exp-bar";
import { PokeballTray } from "#ui/pokeball-tray";
import { PokemonInfoContainer } from "#ui/pokemon-info-container";
import { RewardRatePanel } from "#ui/reward-rate-panel";
import { addTextObject, getTextColor, RAINBOW_TINT } from "#ui/text";
import { TimeOfDayWidget } from "#ui/time-of-day-widget";
import { UI } from "#ui/ui";
import { addUiThemeOverrides } from "#ui/ui-theme";
import { playTween } from "#utils/anim-utils";
import {
  BooleanHolder,
  fixedInt,
  formatMoney,
  getBiomeName,
  getIvsFromId,
  isBetween,
  NumberHolder,
  randomString,
  randSeedInt,
  randSeedItem,
  shiftCharCodes,
} from "#utils/common";
import { deepMergeSpriteData } from "#utils/data";
import { getEnumValues } from "#utils/enums";
import { cachedFetch, getCachedUrl } from "#utils/fetch-utils";
import { getModifierPoolForType, getModifierType } from "#utils/modifier-utils";
import { recordAssetDiag } from "#utils/perf-diagnostics";
import { decodeNickname, getPokemonSpecies } from "#utils/pokemon-utils";
import { capitalizeFirstLetterOnly } from "#utils/strings";
import i18next from "i18next";
import Phaser from "phaser";
import SoundFade from "phaser3-rex-plugins/plugins/soundfade";

export interface PokeballCounts {
  [pb: string]: number;
}

export type AnySound = Phaser.Sound.WebAudioSound | Phaser.Sound.HTML5AudioSound | Phaser.Sound.NoAudioSound;

export interface InfoToggle {
  toggleInfo(force?: boolean): void;
  isActive(): boolean;
}

/**
 * Fixed RNG sub-stream offset for the ER TRIPLES roll (see {@linkcode BattleScene.rollTripleBattle}).
 * Combined with the per-wave `waveSeed` in {@linkcode BattleScene.executeWithSeedOffset}, it gives a
 * deterministic-per-wave triple decision that does NOT perturb the main wave RNG stream.
 */
const TRIPLE_ROLL_SEED_OFFSET = 0x74_72_70_6c; // "trpl"

function applyPersistentModifierWithMoody(modifier: PersistentModifier, args: unknown[]): boolean {
  if (!(modifier instanceof PokemonHeldItemModifier)) {
    return (modifier.apply as (...values: unknown[]) => boolean)(...args);
  }
  const pokemon = modifier.getPokemon();
  if (pokemon == null) {
    return false;
  }
  const plan = prepareMoodyFormationItemActivation(pokemon, modifier.type.id, "bespoke");
  const coordinatorPlan = pokemon.isPlayer()
    ? prepareMoodyCoordinatorItemActivation(pokemon, modifier.type.id, "consumed" in modifier)
    : { preserveStack: false, repeatActivation: false, effectMultiplier: 1 };
  const holders = args.filter((value): value is NumberHolder => value instanceof NumberHolder);
  const before = holders.map(holder => holder.value);
  if (coordinatorPlan.effectMultiplier <= 0) {
    return false;
  }
  const applied = (modifier.apply as (...values: unknown[]) => boolean)(...args);
  if (!applied) {
    return false;
  }
  holders.forEach((holder, index) => {
    holder.value = before[index] + (holder.value - before[index]) * plan.multiplier * coordinatorPlan.effectMultiplier;
  });
  if (plan.repeatActivation) {
    (modifier.apply as (...values: unknown[]) => boolean)(...args);
  }
  if (coordinatorPlan.repeatActivation) {
    (modifier.apply as (...values: unknown[]) => boolean)(...args);
  }
  if (coordinatorPlan.preserveStack && "consumed" in modifier) {
    (modifier as PersistentModifier & { consumed: boolean }).consumed = false;
  }
  return true;
}

/**
 * The `BattleScene` is the primary scene for the game.
 *
 * Despite its name, it handles _everything_ other than initial asset loading,
 * up to and including title menuing and settings handling.
 */
// TODO: Breakup into multiple scenes if possible/practical
export class BattleScene extends SceneBase {
  public inputController: InputsController;
  public uiInputs: UiInputs;

  public sessionPlayTime: number | null = null;
  public lastSavePlayTime: number | null = null;
  // TODO: move these settings into a settings helper object
  public masterVolume = 0.5;
  public bgmVolume = 1;
  public fieldVolume = 1;
  public seVolume = 1;
  public uiVolume = 1;
  public gameSpeed = 1;
  /** ER (#421): atlas path each pokemon-atlas key was loaded with (poison detection). */
  private readonly erAtlasPathByKey = new Map<string, string>();
  // ER: resolved png/json URLs per atlas key + a one-shot retry guard, for the
  // poisoned-cache cache-bust retry (see installErAtlasRetry / loadPokemonAtlas).
  private readonly erAtlasUrlsByKey = new Map<string, { png: string; json: string }>();
  private readonly erAtlasRetried = new Set<string>();
  private readonly erAtlasRetrying = new Set<string>();
  private readonly erPokemonTextureLru = new ErPokemonTextureLru();
  private erAtlasRetryInstalled = false;
  public damageNumbersMode = 0;
  public reroll = false;
  public shopCursorTarget: number = ShopCursorTarget.REWARDS;
  public commandCursorMemory = false;
  public dexForDevs = false;
  public showMissingRibbons = false;
  public showMovesetFlyout = true;
  public showArenaFlyout = true;
  public showAbilityFlyouts = true;
  public showMoodyEffectFlyouts = true;
  public showTimeOfDayWidget = true;
  /** ER: when false, the field stays at daytime brightness (no dusk/night darkening). */
  public dayNightTint = true;
  /** ER: gate ghost-battle notifications (the inbox bell). Set via the GENERAL setting. */
  public ghostNotifications = true;
  /** Text Speed setting: minimum real-time ms a battle message stays up, regardless of game speed (0 = off). */
  public textHoldMs = 0;
  public timeOfDayAnimation: EaseType = EaseType.NONE;
  public showLevelUpStats = true;
  public enableTutorials: boolean = import.meta.env.VITE_BYPASS_TUTORIAL === "1";
  public enableMoveInfo = true;
  public enableRetries = false;
  public hideIvs = false;
  // TODO: Remove all plain numbers in place of enums or `const object` equivalents for clarity
  /**
   * Determines the condition for a notification should be shown for Candy Upgrades
   * - 0 = 'Off'
   * - 1 = 'Passives Only'
   * - 2 = 'On'
   */
  public candyUpgradeNotification = 0;
  /**
   * Determines what type of notification is used for Candy Upgrades
   * - 0 = 'Icon'
   * - 1 = 'Animation'
   */
  public candyUpgradeDisplay = 0;
  public moneyFormat: MoneyFormat = MoneyFormat.NORMAL;
  public uiTheme: UiTheme = UiTheme.DEFAULT;
  public windowType = 0;
  /**
   * Controls the height of the in-battle text/command/move bar.
   * - 0 = 'Normal' (48px)
   * - 1 = 'Compact' (36px, uncovers small player sprites)
   */
  public battleTextBoxSize = 0;
  public experimentalSprites = false;
  public musicPreference: MusicPreference = MusicPreference.ALLGENS;
  public moveAnimations = true;
  public expGainsSpeed: ExpGainsSpeed = ExpGainsSpeed.DEFAULT;
  public skipSeenDialogues = false;
  public skipCustomTrainerIntros = false;
  /** Starter select: every regional/Redux/Grotom form is its own tile (off = one tile per family, form pips). */
  public starterShowAllForms = false;
  /**
   * Determines if the egg hatching animation should be skipped
   * - 0 = Never (never skip animation)
   * - 1 = Ask (ask to skip animation when hatching 2 or more eggs)
   * - 2 = Always (automatically skip animation when hatching 2 or more eggs)
   */
  public eggSkipPreference = 0;
  /**
   * Defines the {@linkcode ExpNotification | Experience gain display mode}.
   * @defaultValue {@linkcode ExpNotification.DEFAULT}
   */
  public expParty: ExpNotification = ExpNotification.DEFAULT;
  public hpBarSpeed = 0;
  public fusionPaletteSwaps = true;
  public enableTouchControls = false;
  public enableVibration = false;
  public showBgmBar = true;
  public hideUsername = false;
  /** Determines the selected battle style. */
  public battleStyle: BattleStyle = BattleStyle.SWITCH;
  /**
   * Defines whether or not to show type effectiveness hints
   * - true: Show hints for moves
   * - false: No hints
   */
  public typeHints = false;

  public disableMenu = false;

  public gameData: GameData;
  /** The numeric slot number of the current save slot being played. */
  public sessionSlotId: number;
  /**
   * Whether `starter-colors.json` has been fetched + merged. Tracked
   * separately from `Object.keys(starterColors).length` because Elite Redux
   * pre-seeds `starterColors` with ER-custom defaults during game init — an
   * emptiness check would then wrongly skip the vanilla color load, leaving
   * every vanilla species without a color (crashing the summary candy icon).
   */
  private starterColorsLoaded = false;

  /** Manager for the phases active in the battle scene */
  public readonly phaseManager: PhaseManager;
  /**
   * Global state variable indicating AI moveset generation is in progress
   *
   * @remarks
   * It is intended that this is set to `true` while movesets are being generated.
   * Its purpose is to skip certain checks and effects that are not relevant during
   * the moveset generation process, such as ability suppression checks.
   *
   * @defaultValue `false`
   */
  public movesetGenInProgress = false;

  /** A manager for the commands and moves used in the current battle. */
  public readonly turnCommandManager: TurnCommandManager = new TurnCommandManager();
  public field: Phaser.GameObjects.Container;
  public fieldUI: Phaser.GameObjects.Container;
  public charSprite: CharSprite;
  public pbTray: PokeballTray;
  public pbTrayEnemy: PokeballTray;
  public abilityBar: AbilityBar;
  public partyExpBar: PartyExpBar;
  public candyBar: CandyBar;
  public arenaBg: Phaser.GameObjects.Sprite;
  public arenaBgTransition: Phaser.GameObjects.Sprite;
  public arenaPlayer: ArenaBase;
  public arenaPlayerTransition: ArenaBase;
  public arenaEnemy: ArenaBase;
  public arenaNextEnemy: ArenaBase;
  public arena: Arena;
  public gameMode: GameMode;
  public score: number;
  public lockModifierTiers: boolean;
  public trainer: Phaser.GameObjects.Sprite;
  public lastEnemyTrainer: Trainer | null;
  public currentBattle: Battle;
  /** Recent ordinary wild species, newest first (two triple encounters max). */
  public erRecentWildSpecies: SpeciesId[] = [];
  public pokeballCounts: PokeballCounts;
  public money: number;
  public pokemonInfoContainer: PokemonInfoContainer;
  private party: PlayerPokemon[];
  /** Session save data that pertains to Mystery Encounters */
  public mysteryEncounterSaveData: MysteryEncounterSaveData = new MysteryEncounterSaveData();
  /** If the previous wave was a MysteryEncounter, tracks the object with this variable. Mostly used for visual object cleanup */
  public lastMysteryEncounter?: MysteryEncounter | undefined;
  /** Combined Biome and Wave count text */
  private biomeWaveText: Phaser.GameObjects.Text;
  private moneyText: Phaser.GameObjects.Text;
  private scoreText: Phaser.GameObjects.Text;
  private luckLabelText: Phaser.GameObjects.Text;
  private luckText: Phaser.GameObjects.Text;
  /** Compact Shiny/Candy/Voucher rate panel pinned under Luck during rewards. */
  public rewardRatePanel: RewardRatePanel;
  private modifierBar: ModifierBar;
  private enemyModifierBar: ModifierBar;
  public arenaFlyout: ArenaFlyout;
  /** ER: persistent corner time-of-day icon, shown only while the day/night tint is off. */
  public timeOfDayCornerWidget: TimeOfDayWidget;

  private fieldOverlay: Phaser.GameObjects.Rectangle;
  /** ER: scrolling fog overlay shown while {@linkcode WeatherType.FOG} is active (ROM fog sprite). */
  private erFogOverlay: Phaser.GameObjects.TileSprite | null = null;
  private erCustomConditionWash: Phaser.GameObjects.Rectangle | null = null;
  private erCustomConditionOverlay: Phaser.GameObjects.TileSprite | null = null;
  private erCustomConditionTextureKey = "fog_horizontal";
  private readonly erCustomConditionLoadedUrls = new Set<string>();
  private shopOverlay: Phaser.GameObjects.Rectangle;
  private shopOverlayShown = false;
  private shopOverlayOpacity = 0.8;

  public modifiers: PersistentModifier[];
  private enemyModifiers: PersistentModifier[];
  public uiContainer: Phaser.GameObjects.Container;
  public ui: UI;

  public seed: string;
  public waveSeed: string;
  public waveCycleOffset: number;
  /**
   * Whether to offset Gym Leader waves by 10 (30, 50, 70 instead of 20, 40, 60).
   * Determined at the start of the run, and is unused for non-Classic game modes.
   */
  public offsetGym = false;

  public damageNumberHandler: DamageNumberHandler;
  private spriteSparkleHandler: PokemonSpriteSparkleHandler;

  public fieldSpritePipeline: FieldSpritePipeline;
  public spritePipeline: SpritePipeline;

  private bgm: AnySound;
  private bgmResumeTimer: Phaser.Time.TimerEvent | null;
  private readonly bgmCache: Set<string> = new Set();
  private playTimeTimer: Phaser.Time.TimerEvent;

  public rngSeedOverride = "";
  public rngOffset = 0;

  public inputMethod: string;
  private readonly infoToggles: InfoToggle[] = [];

  /**
   * Allows subscribers to listen for events
   *
   * Current Events:
   * - {@linkcode BattleSceneEventType.MOVE_USED} {@linkcode MoveUsedEvent}
   * - {@linkcode BattleSceneEventType.TURN_INIT} {@linkcode TurnInitEvent}
   * - {@linkcode BattleSceneEventType.TURN_END} {@linkcode TurnEndEvent}
   * - {@linkcode BattleSceneEventType.NEW_ARENA} {@linkcode NewArenaEvent}
   */
  public readonly eventTarget: EventTarget = new EventTarget();

  /** A helper class containing several animation-related functions. */
  public readonly animations: Animation = new Animation();
  declare renderer: Phaser.Renderer.WebGL.WebGLRenderer;

  constructor() {
    super("battle");
    this.phaseManager = new PhaseManager();
    this.updateGameInfo();
    initGlobalScene(this);
    // Dev-only test harness (window.dev). Dynamic import keeps it out of
    // production bundles.
    if (import.meta.env.DEV) {
      import("#app/dev-tools").then(m => m.installDevTools(this)).catch(() => {});
    }
  }

  loadPokemonAtlas(key: string, atlasPath: string, experimental?: boolean) {
    if (experimental === undefined) {
      experimental = this.experimentalSprites;
    }
    const variant = atlasPath.includes("variant/") || /_[0-3]$/.test(atlasPath);
    if (experimental) {
      experimental = hasExpSprite(key);
    }
    if (variant) {
      atlasPath = atlasPath.replace("variant/", "");
    }
    // ER (#421, sprite-swap class - "base Venusaur rendered the MEGA atlas"):
    // every pokemon atlas load funnels through here, so remember which PATH
    // each KEY was bound to. If a later load asks for the SAME key with a
    // DIFFERENT path, the in-memory texture is poisoned (a race bound the
    // wrong pair earlier, or the caller computed a mismatched key/path) -
    // evict it and reload with the requested pair, and log loudly so a
    // tester's Send Logs capture identifies the culprit call.
    const previousPath = this.erAtlasPathByKey.get(key);
    if (previousPath !== undefined && previousPath !== atlasPath && this.textures.exists(key)) {
      console.warn(
        `[er-atlas] key ${key} was bound to "${previousPath}" but is now requested as "${atlasPath}" - evicting and reloading`,
        new Error("rebind trace").stack,
      );
      // Animations first: removing one resets any sprite still playing it to a frame of this texture.
      removeErSpriteAnims(this.anims, key, this.textures.get(key)?.customData);
      // Then take live sprites off the texture: they would keep drawing destroyed frames.
      releaseTextureFromObjects(this.children?.list, key);
      releaseTextureFromObjects(
        (this.sys?.updateList as unknown as { getActive?(): unknown[] } | undefined)?.getActive?.(),
        key,
      );
      this.textures.remove(key);
    }
    this.erAtlasPathByKey.set(key, atlasPath);
    // Menu icons are tiny and stay bound to long-lived UI, so they do not count against the battle-sprite limit.
    if (!key.startsWith("er_icon__")) {
      this.erPokemonTextureLru.touch(key);
    }
    if (this.erPokemonTextureLru.size > getErPokemonTextureLruSoftCap()) {
      try {
        this.evictUnusedPokemonTextures(undefined, key);
      } catch (err) {
        console.warn(`[er-atlas] texture eviction failed while loading ${key}`, err);
      }
    }
    const atlasUrlBase = `images/pokemon/${variant ? "variant/" : ""}${experimental ? "exp/" : ""}${atlasPath}`;
    // ER: remember the resolved URLs so installErAtlasRetry can re-issue the whole
    // atlas with a cache-buster if this load errors (poisoned-cache bypass).
    const pngUrl = getCachedUrl(`${atlasUrlBase}.png`);
    const jsonUrl = getCachedUrl(`${atlasUrlBase}.json`);
    this.erAtlasUrlsByKey.set(key, { png: pngUrl, json: jsonUrl });
    // ER (#844): this key's load-error retry is owned by installErAtlasRetry below;
    // tell the generic CacheBustedLoaderPlugin retry to leave it alone so the two
    // mechanisms never double-issue a retry for the same pokemon atlas.
    dedicatedRetryKeys.add(key);
    this.installErAtlasRetry();
    this.load.atlas(key, pngUrl, jsonUrl);
  }

  /**
   * ER: one-time guard against a POISONED BROWSER CACHE for pokemon atlases. A
   * transient CDN failure gets cached under jsDelivr's 7-day TTL, after which the
   * browser keeps failing the CORS check on cache HITS even though the server
   * serves the file fine - the mon renders the substitute placeholder and the
   * game can crash on faint. Phaser's own retry re-requests the SAME (poisoned)
   * URL, so it can never recover. On a load error we re-issue the WHOLE atlas
   * ONCE with a unique cache-buster, which forces a fresh URL that bypasses the
   * poisoned entry; the server serves it correctly. Capped at one retry per key
   * (and skipped once the texture exists) so it can never loop or wedge loads.
   */
  /** Whether an ER atlas cache-bust retry is currently in flight for `key`. */
  public isAtlasRetrying(key: string): boolean {
    return this.erAtlasRetrying.has(key);
  }

  /** Refresh an already-cached Pokémon atlas key's recency in the VRAM LRU. */
  public touchPokemonTextureLru(key: string): void {
    this.erPokemonTextureLru.refresh(key);
  }

  /** Keys of the files the loader still has to fetch or process. */
  public pendingLoadKeys(): Set<string> {
    const { list, inflight, queue } = (this.load ?? {}) as unknown as Record<
      "list" | "inflight" | "queue",
      { entries?: Array<{ key?: unknown }> } | undefined
    >;
    const keys = new Set<string>();
    for (const set of [list, inflight, queue]) {
      for (const file of set?.entries ?? []) {
        if (typeof file?.key === "string") {
          keys.add(file.key);
        }
      }
    }
    return keys;
  }

  /**
   * Evict oldest unused Pokémon atlas textures from WebGL VRAM while protecting all
   * active party/enemy Pokémon, in-flight loads, and every live sprite on screen.
   */
  public evictUnusedPokemonTextures(maxEntries = getErPokemonTextureLruMax(), requestedKey?: string): number {
    if (this.erPokemonTextureLru.size <= maxEntries) {
      return 0;
    }
    const protectedKeys = new Set<string>();
    for (const k of this.erAtlasRetrying) {
      protectedKeys.add(k);
    }
    for (const k of this.pendingLoadKeys()) {
      protectedKeys.add(k);
    }
    for (const k of getInFlightAtlasLoadKeys()) {
      protectedKeys.add(k);
    }
    if (requestedKey) {
      protectedKeys.add(requestedKey);
    }
    const protectPokemon = (mon: Pokemon | null | undefined): void => {
      if (!mon) {
        return;
      }
      for (const back of [false, true]) {
        for (const ignoreOverride of [false, true]) {
          try {
            const k = mon.getBattleSpriteKey(back, ignoreOverride);
            if (k) {
              protectedKeys.add(k);
            }
            // A Shiny Lab palette is drawn from the plain sprite, not the shiny one.
            protectedKeys.add(getErShinyLabPokemonBattleSource(mon, back, ignoreOverride).key);
            const vanillaAct = mon.getErVanillaActionAtlasTarget?.(back);
            if (vanillaAct) {
              protectedKeys.add(vanillaAct.key);
            }
          } catch {
            // ignore uninitialized mock pokemon
          }
          try {
            const fk = mon.getFusionBattleSpriteKey?.(back, ignoreOverride);
            if (fk) {
              protectedKeys.add(fk);
            }
          } catch {
            // ignore
          }
        }
      }
    };
    for (const p of this.getPlayerParty?.() || []) {
      protectPokemon(p);
    }
    for (const p of this.getEnemyParty?.() || []) {
      protectPokemon(p);
    }
    collectLiveDisplayTextureKeys(this.children?.list, this.erPokemonTextureLru, protectedKeys);
    const updateList = this.sys?.updateList as unknown as { getActive?(): unknown[] } | undefined;
    collectAnimatingTextureKeys(updateList?.getActive?.(), this.erPokemonTextureLru, protectedKeys);

    const evicted = this.erPokemonTextureLru.collectEvictions(protectedKeys, maxEntries);
    for (const key of evicted) {
      if (this.textures?.exists(key)) {
        // Animations first: removing one resets any sprite still playing it to a frame of this texture, which
        // throws (reading 'sourceSize' of null) once the texture is gone.
        removeErSpriteAnims(this.anims, key, this.textures.get(key)?.customData);
        this.textures.remove(key);
      }
      this.erAtlasPathByKey.delete(key);
      this.erAtlasUrlsByKey.delete(key);
      this.erAtlasRetried.delete(key);
    }
    return evicted.length;
  }

  private installErAtlasRetry(): void {
    if (this.erAtlasRetryInstalled) {
      return;
    }
    this.erAtlasRetryInstalled = true;
    this.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string, type?: string) => {
      if (this.erAtlasRetrying.has(key) && this.textures.exists(key)) {
        this.erAtlasRetrying.delete(key);
      }
      // ER: a few ER-custom sprites shipped without alpha (flat opaque background), so they render inside a
      // coloured box. Key the background out once the atlas lands. No-ops for sprites that don't need it.
      if (type === "atlasjson" && this.erAtlasUrlsByKey.has(key)) {
        chromaKeyErSpriteTexture(this, key);
      }
    });
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      const key = file.key;
      const urls = this.erAtlasUrlsByKey.get(key);
      if (!urls || this.textures.exists(key)) {
        this.erAtlasRetrying.delete(key);
        return;
      }
      const httpStatus = (file as unknown as { xhrLoader?: { status?: number } }).xhrLoader?.status;
      if (httpStatus === 404) {
        this.erAtlasRetrying.delete(key);
        recordAssetDiag("error", key, `permanent 404 atlas url=${urls.png}`);
        return;
      }
      const isRetriedFile = typeof file.url === "string" && file.url.includes("cb=");
      if (this.erAtlasRetried.has(key)) {
        // An atlas MultiFile emits FILE_LOAD_ERROR once per sub-file (image + json).
        // Ignore the second failure from the already-superseded un-busted attempt so
        // `erAtlasRetrying` stays armed until the cache-busted retry settles.
        if (!isRetriedFile) {
          return;
        }
        this.erAtlasRetrying.delete(key);
        recordAssetDiag("error", key, `permanent atlas failure url=${urls.png}`);
        return;
      }
      this.erAtlasRetried.add(key);
      this.erAtlasRetrying.add(key);
      const cb = `cb=${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
      const bust = (u: string) => `${u}${u.includes("?") ? "&" : "?"}${cb}`;
      recordAssetDiag("retry", key, `cache-bust retry url=${urls.png}`);
      this.load.atlas(key, bust(urls.png), bust(urls.json));
      if (!this.load.isLoading()) {
        this.load.start();
      }
    });
  }

  /**
   * Load game assets necessary for the scene to run.
   * Called by Phaser on new game start.
   */
  public async preload(): Promise<void> {
    /**
     * These moves serve as fallback animations for other moves without loaded animations, and
     * must be loaded prior to game start.
     */
    const defaultMoves = [MoveId.TACKLE, MoveId.TAIL_WHIP, MoveId.FOCUS_ENERGY, MoveId.STRUGGLE];

    await Promise.all([
      this.initVariantData(),
      initCommonAnims().then(() => loadCommonAnimAssets(true)),
      Promise.all(defaultMoves.map(m => initMoveAnim(m))).then(() => loadMoveAnimAssets(defaultMoves, true)),
      this.initStarterColors(),
    ]).catch(reason => {
      throw new Error(`Unexpected error during BattleScene preLoad!\nReason: ${reason}`);
    });
  }

  /**
   * Create game objects with loaded assets.
   * Called by Phaser on new game start.
   */
  public create(): void {
    this.scene.remove(LoadingScene.KEY);
    initGameSpeed.apply(this);
    this.inputController = new InputsController();
    this.uiInputs = new UiInputs(this.inputController);

    this.gameData = new GameData();

    addUiThemeOverrides();

    this.load.setBaseURL();

    this.spritePipeline = new SpritePipeline(this.game);
    this.renderer.pipelines.add("Sprite", this.spritePipeline);
    this.fieldSpritePipeline = new FieldSpritePipeline(this.game);
    this.renderer.pipelines.add("FieldSprite", this.fieldSpritePipeline);
    // Reward-rate panel rows share one aura pipeline; Canvas clients skip it
    // entirely and the panel falls back to static grade tints.
    if (this.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
      this.renderer.pipelines.add("RewardRateAura", new RewardRateAuraPipeline(this.game));
    }

    this.launchBattle();
  }

  update() {
    this.ui?.update();
    this.updateErFogOverlay();
    this.updateCustomConditionOverlays();
  }

  /** Condition Studio: drive live scrolling ambient particles + atmospheric wash for active custom weather/terrain/room. */
  private updateCustomConditionOverlays(): void {
    const wash = this.erCustomConditionWash;
    const overlay = this.erCustomConditionOverlay;
    if (!wash || !overlay) {
      return;
    }
    const active = getActiveFieldAmbientVfx(this.arena);
    const vfx = active?.vfx;

    const targetWashAlpha =
      vfx?.screenWashColor && (vfx.screenWashAlpha ?? 0) > 0 ? Math.min(0.65, vfx.screenWashAlpha!) : 0;
    if (targetWashAlpha > 0 && vfx?.screenWashColor) {
      wash.setFillStyle(hexToNumber(vfx.screenWashColor, 0x000000), 1);
    }
    if (wash.alpha !== targetWashAlpha) {
      const next = Phaser.Math.Linear(wash.alpha, targetWashAlpha, 0.05);
      wash.setAlpha(Math.abs(next - targetWashAlpha) < 0.008 ? targetWashAlpha : next);
    }

    let texKey: string | null = null;
    if (vfx?.ambientSprite && vfx.ambientSprite !== "none") {
      if (vfx.ambientSprite === "custom" && vfx.customAmbientUrl) {
        const dynKey = `er_cond_amb_${active!.slug}`;
        if (this.textures.exists(dynKey)) {
          texKey = dynKey;
        } else if (!this.erCustomConditionLoadedUrls.has(dynKey)) {
          this.erCustomConditionLoadedUrls.add(dynKey);
          this.load.image(dynKey, vfx.customAmbientUrl);
          this.load.start();
        }
      } else if (this.textures.exists(vfx.ambientSprite)) {
        texKey = vfx.ambientSprite;
      } else {
        ensureDeferredWeatherSpriteLoaded(this, vfx.ambientSprite);
      }
    }

    const targetOverlayAlpha = texKey && vfx ? Math.max(0, Math.min(1, vfx.ambientAlpha ?? 0.45)) : 0;
    if (texKey && texKey !== this.erCustomConditionTextureKey) {
      this.erCustomConditionTextureKey = texKey;
      overlay.setTexture(texKey);
    }
    if (vfx && targetOverlayAlpha > 0) {
      overlay.setTint(hexToNumber(vfx.ambientTint, 0xffffff));
      overlay.setTileScale(vfx.ambientScale ?? 1, vfx.ambientScale ?? 1);
      overlay.setBlendMode(vfx.ambientAdditive ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    }
    if (overlay.alpha !== targetOverlayAlpha) {
      const next = Phaser.Math.Linear(overlay.alpha, targetOverlayAlpha, 0.05);
      overlay.setAlpha(Math.abs(next - targetOverlayAlpha) < 0.008 ? targetOverlayAlpha : next);
    }
    if (overlay.alpha > 0 && vfx) {
      overlay.tilePositionX += vfx.ambientScrollX ?? 0.35;
      overlay.tilePositionY += vfx.ambientScrollY ?? 0.05;
    }
  }

  /**
   * ER: drive the in-battle fog overlay. Eases its alpha toward visible while
   * FOG weather is active (and toward 0 otherwise) and scrolls the tiled ROM fog
   * sprite for a drifting-haze effect. Cheap enough to run every frame.
   */
  private updateErFogOverlay(): void {
    const overlay = this.erFogOverlay;
    if (!overlay) {
      return;
    }
    const foggy = this.arena?.weatherType === WeatherType.FOG;
    const targetAlpha = foggy ? 0.4 : 0;
    if (overlay.alpha !== targetAlpha) {
      const next = Phaser.Math.Linear(overlay.alpha, targetAlpha, 0.04);
      overlay.setAlpha(Math.abs(next - targetAlpha) < 0.01 ? targetAlpha : next);
    }
    if (overlay.alpha > 0) {
      overlay.tilePositionX += 0.35;
      overlay.tilePositionY += 0.04;
    }
  }

  // TODO: Split this up into multiple sub-methods
  launchBattle() {
    this.arenaBg = this.add
      .sprite(0, 0, "plains_bg")
      .setName("sprite-arena-bg")
      .setPipeline(this.fieldSpritePipeline)
      .setScale(6)
      .setOrigin(0)
      .setSize(320, 240);
    this.arenaBgTransition = this.add
      .sprite(0, 0, "plains_bg")
      .setName("sprite-arena-bg-transition")
      .setPipeline(this.fieldSpritePipeline)
      .setScale(6)
      .setOrigin(0)
      .setSize(320, 240)
      .setVisible(false);

    this.field = this.add //
      .container(0, 0)
      .setName("field")
      .setScale(6);
    this.fieldUI = this.add //
      .container(0, this.game.canvas.height)
      .setName("field-ui")
      .setDepth(1)
      .setScale(6);

    const transition = this.make.rexTransitionImagePack(
      {
        x: 0,
        y: 0,
        scale: 6,
        key: "loading_bg",
        origin: { x: 0, y: 0 },
      },
      true,
    );

    // TODO: fix the typing in a `.d.ts` file so the `ts-ignore` is no longer necessary
    /* biome-ignore lint/suspicious/noTsIgnore: ts-ignore is necessary because `tsc` and `tsgo` require the directive to be on different lines,
     *   meaning `@ts-expect-error` is guaranteed to emit a diagnostic on one of the lines depending on which one is used
     */
    // @ts-ignore
    transition.transit({
      mode: "blinds",
      /* biome-ignore lint/suspicious/noTsIgnore: ts-ignore is necessary because `tsc` and `tsgo` require the directive to be on different lines,
       *   meaning `@ts-expect-error` is guaranteed to emit a diagnostic on one of the lines depending on which one is used
       */
      // @ts-ignore
      ease: "Cubic.easeInOut",
      duration: 1250,
    });
    transition.once("complete", () => {
      transition.destroy();
    });
    this.add.existing(transition);

    this.uiContainer = this.add //
      .container(0, 0)
      .setName("ui")
      .setDepth(2)
      .setScale(6);

    const overlayWidth = this.scaledCanvas.width;
    const overlayHeight = this.scaledCanvas.height - 48;
    this.fieldOverlay = this.add
      .rectangle(0, overlayHeight * -1 - 48, overlayWidth, overlayHeight, 0x424242)
      .setName("rect-field-overlay")
      .setOrigin(0)
      .setAlpha(0);
    this.shopOverlay = this.add
      .rectangle(0, overlayHeight * -1 - 48, overlayWidth, overlayHeight, 0x070707)
      .setName("rect-shop-overlay")
      .setOrigin(0)
      .setAlpha(0);
    // ER: scrolling fog overlay (ROM fog sprite) — sits over the battlefield while
    // FOG weather is active. Mirrors the fieldOverlay geometry; alpha + scroll are
    // driven in update() / updateErFogOverlay().
    this.erFogOverlay = this.add
      .tileSprite(0, overlayHeight * -1 - 48, overlayWidth, overlayHeight, "fog_horizontal")
      .setName("er-fog-overlay")
      .setOrigin(0)
      .setAlpha(0);
    this.erCustomConditionWash = this.add
      .rectangle(0, overlayHeight * -1 - 48, overlayWidth, overlayHeight, 0x000000)
      .setName("er-custom-condition-wash")
      .setOrigin(0)
      .setAlpha(0);
    this.erCustomConditionOverlay = this.add
      .tileSprite(0, overlayHeight * -1 - 48, overlayWidth, overlayHeight, "fog_horizontal")
      .setName("er-custom-condition-overlay")
      .setOrigin(0)
      .setAlpha(0);
    this.applyFieldOverlayHeight();

    this.modifiers = [];
    this.enemyModifiers = [];

    this.modifierBar = new ModifierBar() //
      .setName("modifier-bar");
    this.add.existing(this.modifierBar);

    this.enemyModifierBar = new ModifierBar(true) //
      .setName("enemy-modifier-bar");
    this.add.existing(this.enemyModifierBar);

    this.charSprite = new CharSprite() //
      .setName("sprite-char")
      .setup();
    this.pbTray = new PokeballTray(true) //
      .setName("pb-tray")
      .setup();
    this.pbTrayEnemy = new PokeballTray(false) //
      .setName("enemy-pb-tray")
      .setup();
    this.abilityBar = new AbilityBar() //
      .setName("ability-bar")
      .setup();
    this.partyExpBar = new PartyExpBar() //
      .setName("party-exp-bar")
      .setup();

    this.candyBar = new CandyBar() //
      .setName("candy-bar")
      .setup();

    this.biomeWaveText = addTextObject(this.scaledCanvas.width - 2, 0, STARTING_WAVE.toString(), TextStyle.BATTLE_INFO)
      .setName("text-biome-wave")
      .setOrigin(1, 0.5);
    this.moneyText = addTextObject(this.scaledCanvas.width - 2, 0, "", TextStyle.MONEY)
      .setName("text-money")
      .setOrigin(1, 0.5);

    this.scoreText = addTextObject(this.scaledCanvas.width - 2, 0, "", TextStyle.PARTY, { fontSize: "36px" })
      .setName("text-score")
      .setOrigin(1, 0.5);

    this.luckText = addTextObject(this.scaledCanvas.width - 2, 0, "", TextStyle.PARTY, { fontSize: "36px" })
      .setName("text-luck")
      .setOrigin(1, 0.5)
      .setVisible(false);

    this.luckLabelText = addTextObject(
      this.scaledCanvas.width - 2,
      0,
      i18next.t("common:luckIndicator"),
      TextStyle.PARTY,
      { fontSize: "36px" },
    )
      .setName("text-luck-label")
      .setOrigin(1, 0.5)
      .setVisible(false);

    this.rewardRatePanel = new RewardRatePanel(this, this.scaledCanvas.width - 46, 0);

    this.arenaFlyout = new ArenaFlyout();
    // ER: a standalone time-of-day icon pinned top-left, shown only while the
    // day/night tint is off (the screen no longer darkens to signal night).
    // parentVisible=true so its transition tweens actually play.
    this.timeOfDayCornerWidget = new TimeOfDayWidget(12, -this.scaledCanvas.height + 12, true);
    this.timeOfDayCornerWidget.setScale(0.6);
    this.timeOfDayCornerWidget.parentVisible = true;
    this.pokemonInfoContainer = new PokemonInfoContainer(this.scaledCanvas.width + 52, -this.scaledCanvas.height + 66) //
      .setup();
    this.updateUIPositions();

    this.damageNumberHandler = new DamageNumberHandler();
    this.spriteSparkleHandler = new PokemonSpriteSparkleHandler() //
      .setup();

    this.fieldUI
      .add([
        this.erCustomConditionWash,
        this.erCustomConditionOverlay,
        this.erFogOverlay,
        this.fieldOverlay,
        this.shopOverlay,
        this.charSprite,
        this.pbTray,
        this.pbTrayEnemy,
        this.abilityBar,
        this.partyExpBar,
        this.candyBar,
        this.biomeWaveText,
        this.moneyText,
        this.scoreText,
        this.luckText,
        this.luckLabelText,
        this.rewardRatePanel,
        this.arenaFlyout,
        this.timeOfDayCornerWidget,
        this.pokemonInfoContainer,
      ])
      .moveBelow<Phaser.GameObjects.GameObject>(this.arenaFlyout, this.fieldOverlay);

    this.uiContainer.add([this.modifierBar, this.enemyModifierBar]);

    this.party = [];

    this.arenaPlayer = new ArenaBase(true) //
      .setName("arena-player");
    this.arenaPlayerTransition = new ArenaBase(true) //
      .setName("arena-player-transition")
      .setVisible(false);
    this.arenaEnemy = new ArenaBase(false) //
      .setName("arena-enemy");
    this.arenaNextEnemy = new ArenaBase(false) //
      .setName("arena-next-enemy")
      .setVisible(false);
    this.field.add([this.arenaPlayer, this.arenaPlayerTransition, this.arenaEnemy, this.arenaNextEnemy]);

    this.trainer = this.addFieldSprite(0, 0, `trainer_${this.gameData.gender === PlayerGender.FEMALE ? "f" : "m"}_back`)
      .setOrigin(0.5, 1)
      .setName("sprite-trainer");
    this.field.add(this.trainer);

    this.anims.create({
      key: "prompt",
      frames: this.anims.generateFrameNumbers("prompt", { start: 1, end: 4 }),
      frameRate: 6,
      repeat: -1,
      showOnStart: true,
    });
    this.anims.create({
      key: "tera_sparkle",
      frames: this.anims.generateFrameNumbers("tera_sparkle", {
        start: 0,
        end: 12,
      }),
      frameRate: 18,
      repeat: 0,
      showOnStart: true,
      hideOnComplete: true,
    });

    this.reset(false, false, true);

    // Initialize UI-related aspects and then start the login phase.
    this.ui = new UI();
    this.uiContainer.add(this.ui);
    this.ui.setup();

    // Mount the LLM Director debug overlay (F12 toggle, hidden by default).
    // Safe to mount unconditionally — it's a no-op when no LLM calls have
    // been made and stays invisible until the developer presses F12.
    getDebugOverlay().mount();

    this.phaseManager.toTitleScreen(true);
    this.phaseManager.shiftPhase();
  }

  initSession(): void {
    if (this.sessionPlayTime === null) {
      this.sessionPlayTime = 0;
    }
    if (this.lastSavePlayTime === null) {
      this.lastSavePlayTime = 0;
    }

    if (this.playTimeTimer) {
      this.playTimeTimer.destroy();
    }

    this.playTimeTimer = this.time.addEvent({
      delay: fixedInt(1000),
      repeat: -1,
      callback: () => {
        if (this.gameData) {
          this.gameData.gameStats.playTime++;
        }
        if (this.sessionPlayTime !== null) {
          this.sessionPlayTime++;
        }
        if (this.lastSavePlayTime !== null) {
          this.lastSavePlayTime++;
        }
      },
    });

    this.updateBiomeWaveText();
    this.updateMoneyText();
    this.updateScoreText();
  }

  async initExpSprites(): Promise<void> {
    if (expSpriteKeys.size > 0) {
      return;
    }
    const res = await cachedFetch("./exp-sprites.json");
    const keys = await res.json();
    if (!Array.isArray(keys)) {
      throw new Error("EXP Sprites were not array when fetched!");
    }

    // TODO: Optimize this
    for (const k of keys) {
      expSpriteKeys.add(k);
    }
  }

  /**
   * Initialize the variant data.
   * If experimental sprites are enabled, their entries are replaced via this method.
   */
  async initVariantData(fetchMetadata = cachedFetch): Promise<void> {
    const otherVariantData = await fetchMetadata("./images/pokemon/variant/_masterlist.json").then(r => r.json());
    if (this.experimentalSprites) {
      const expVariantData = await fetchMetadata("./images/pokemon/variant/_exp_masterlist.json").then(r => r.json());
      deepMergeSpriteData(otherVariantData, expVariantData);
    }
    // Keep the last complete registry usable while either download is pending
    // (or fails). Publish the replacement synchronously, with no empty window.
    clearVariantData();
    for (const k of Object.keys(otherVariantData)) {
      variantData[k] = otherVariantData[k];
    }
  }

  async initStarterColors(): Promise<void> {
    if (this.starterColorsLoaded) {
      // already loaded the json this session
      return;
    }
    this.starterColorsLoaded = true;
    let sc: Record<string, [string, string]>;
    try {
      sc = await cachedFetch("./starter-colors.json").then(res => res.json());
    } catch (error) {
      // Starter colours are presentation metadata, not a boot prerequisite. A slow/CDN-failed
      // request used to reject BattleScene.preload after the title screen was already interactive,
      // leaking an uncaught page error into real browsers. Keep the seeded/default colour fallback
      // and allow a later scene boot to retry instead of poisoning the session as "loaded".
      this.starterColorsLoaded = false;
      console.warn("Could not load starter colours; using seeded defaults for this scene", error);
      return;
    }
    for (const key of Object.keys(sc)) {
      // Don't clobber Elite Redux's pre-seeded custom-species colors (ids
      // >= 10000). The json only contains vanilla species, so this only
      // ever fills the gaps the emptiness-guard regression used to leave.
      if (starterColors[key] === undefined) {
        starterColors[key] = sc[key];
      }
    }
  }

  // TODO: Add a `getPartyOnSide` function for getting the party of a pokemon
  public getPlayerParty(): PlayerPokemon[] {
    return this.party;
  }

  /**
   * @returns An array of {@linkcode PlayerPokemon} filtered from the player's party
   * that are {@linkcode Pokemon.isAllowedInBattle | allowed in battle}.
   */
  public getPokemonAllowedInBattle(): PlayerPokemon[] {
    return this.getPlayerParty().filter(p => p.isAllowedInBattle());
  }

  /**
   * @returns The first {@linkcode PlayerPokemon} that is {@linkcode getPlayerField on the field}
   * and {@linkcode PlayerPokemon.isActive is active}
   * (aka {@linkcode PlayerPokemon.isAllowedInBattle is allowed in battle}),
   * or `undefined` if there are no valid pokemon
   * @param includeSwitching Whether a pokemon that is currently switching out is valid, default `true`
   */
  public getPlayerPokemon(includeSwitching = true): PlayerPokemon | undefined {
    return this.getPlayerField().find(p => p.isActive() && (includeSwitching || p.switchOutStatus === false));
  }

  // TODO: Add `undefined` to return type
  /**
   * Returns an array of PlayerPokemon of length 1 or 2 depending on if in a double battle or not.
   * @param active - (Default `false`) Whether to consider only {@linkcode Pokemon.isActive | active} on-field pokemon
   * @returns array of {@linkcode PlayerPokemon}
   */
  public getPlayerField(active = false): PlayerPokemon[] {
    const party = this.getPlayerParty();
    return party
      .slice(0, Math.min(party.length, this.currentBattle?.arrangement.playerCapacity ?? 1))
      .filter(p => !active || p.isActive());
  }

  public getEnemyParty(): EnemyPokemon[] {
    return this.currentBattle?.enemyParty ?? [];
  }

  /**
   * @returns The first {@linkcode EnemyPokemon} that is {@linkcode getEnemyField | on the field}
   * and {@linkcode EnemyPokemon.isActive | is active}
   * (aka {@linkcode EnemyPokemon.isAllowedInBattle | is allowed in battle}),
   * or `undefined` if there are no valid pokemon
   * @param includeSwitching Whether a pokemon that is currently switching out is valid, default `true`
   */
  public getEnemyPokemon(includeSwitching = true): EnemyPokemon | undefined {
    return this.getEnemyField().find(p => p.isActive() && (includeSwitching || p.switchOutStatus === false));
  }

  /**
   * Returns an array of EnemyPokemon of length 1 or 2 depending on if in a double battle or not.
   * @param active - (Default `false`) Whether to consider only {@linkcode Pokemon.isActive | active} on-field pokemon
   * @returns array of {@linkcode EnemyPokemon}
   */
  public getEnemyField(active = false): EnemyPokemon[] {
    const party = this.getEnemyParty();
    return party
      .slice(0, Math.min(party.length, this.currentBattle?.arrangement.enemyCapacity ?? 1))
      .filter(p => !active || p.isActive());
  }

  /**
   * Returns an array of Pokemon on both sides of the battle - player first, then enemy.
   * Does not actually check if the pokemon are on the field or not, and always has length 4 regardless of battle type.
   * @param activeOnly - Whether to consider only active pokemon (as described by {@linkcode Pokemon.isActive()}); default `false`.
   * If `true`, will also remove all `null` values from the array.
   * @returns An array of {@linkcode Pokemon}, as described above.
   *
   * @remarks
   * This should *only* be used in instances where speed order is not relevant.
   * If speed order matters, use {@linkcode inSpeedOrder}.
   */
  public getField(activeOnly = false): Pokemon[] {
    const playerField = this.getPlayerField();
    const enemyField = this.getEnemyField();
    // Multi-format: place players at 0.. and enemies at the format's enemy base index.
    // Binary keeps the legacy layout (enemy base 2); triple shifts it to 3 (length 6).
    const arrangement = this.currentBattle?.arrangement;
    const enemyOffset = arrangement?.enemyOffset ?? BattlerIndex.ENEMY;
    const length = arrangement ? enemyOffset + arrangement.enemyCapacity : 4;
    // Full sides already occupy exactly the desired slots. Keep the padded path for gaps.
    if (playerField.length === enemyOffset && enemyOffset + enemyField.length === length) {
      const field: Pokemon[] = [...playerField, ...enemyField];
      return activeOnly ? field.filter(p => p?.isActive()) : field;
    }
    const ret: Pokemon[] = new Array(length).fill(null);
    ret.splice(0, playerField.length, ...playerField);
    ret.splice(enemyOffset, enemyField.length, ...enemyField);
    return activeOnly ? ret.filter(p => p?.isActive()) : ret;
  }

  /**
   * Attempt to redirect a move in double battles from a fainted/removed Pokemon to its ally.
   * @param removedPokemon - The {@linkcode Pokemon} having been removed from the field.
   * @param allyPokemon - The {@linkcode Pokemon} allied with the removed Pokemon; will have moves redirected to it
   */
  redirectPokemonMoves(removedPokemon: Pokemon, allyPokemon: Pokemon): void {
    this.phaseManager.redirectMoves(removedPokemon, allyPokemon);
  }

  /**
   * Returns the ModifierBar of this scene, which is declared private and therefore not accessible elsewhere
   * @param isEnemy - Whether to return the enemy modifier bar instead of the player bar; default `false`
   * @returns The {@linkcode ModifierBar} for the given side of the field
   */
  getModifierBar(isEnemy = false): ModifierBar {
    return isEnemy ? this.enemyModifierBar : this.modifierBar;
  }

  // store info toggles to be accessible by the ui
  addInfoToggle(...infoToggles: InfoToggle[]): void {
    this.infoToggles.push(...infoToggles);
  }

  // return the stored info toggles; used by ui-inputs
  getInfoToggles(activeOnly = false): InfoToggle[] {
    return activeOnly ? this.infoToggles.filter(t => t?.isActive()) : this.infoToggles;
  }

  /**
   * Return the {@linkcode Pokemon} associated with the given ID.
   * @param pokemonId - The PID whose Pokemon will be retrieved
   * @returns The `Pokemon` associated with the given ID,
   * or `undefined` if none is found in either team's party.
   * @see {@linkcode Pokemon.id}
   */
  // TODO: Remove `undefined` from signature
  public getPokemonById(pokemonId: number | undefined): Pokemon | undefined {
    if (pokemonId == null) {
      // biome-ignore lint/complexity/noUselessUndefined: More explicit
      return undefined;
    }

    const party = (this.getPlayerParty() as Pokemon[]).concat(this.getEnemyParty());
    return party.find(p => p.id === pokemonId);
  }

  addPlayerPokemon(
    species: PokemonSpecies,
    level: number,
    abilityIndex?: number,
    formIndex?: number,
    gender?: Gender,
    shiny?: boolean,
    variant?: Variant,
    ivs?: number[],
    nature?: Nature,
    dataSource?: Pokemon | PokemonData,
    postProcess?: (playerPokemon: PlayerPokemon) => void,
  ): PlayerPokemon {
    const pokemon = new PlayerPokemon(
      species,
      level,
      abilityIndex,
      formIndex,
      gender,
      shiny,
      variant,
      ivs,
      nature,
      dataSource,
    );

    if (postProcess) {
      postProcess(pokemon);
    }

    if (Overrides.IVS_OVERRIDE === null) {
      // do nothing
    } else if (Array.isArray(Overrides.IVS_OVERRIDE)) {
      if (Overrides.IVS_OVERRIDE.length !== 6) {
        throw new Error("The Player IVs override must be an array of length 6 or a number!");
      }
      if (Overrides.IVS_OVERRIDE.some(value => !isBetween(value, 0, 31))) {
        throw new Error("All IVs in the player IV override must be between 0 and 31!");
      }
      pokemon.ivs = Overrides.IVS_OVERRIDE;
    } else {
      if (!isBetween(Overrides.IVS_OVERRIDE, 0, 31)) {
        throw new Error("The Player IV override must be a value between 0 and 31!");
      }
      pokemon.ivs = new Array(6).fill(Overrides.IVS_OVERRIDE);
    }

    if (Overrides.NATURE_OVERRIDE !== null) {
      pokemon.nature = Overrides.NATURE_OVERRIDE;
    }

    pokemon.init();
    return pokemon;
  }

  addEnemyPokemon(
    species: PokemonSpecies,
    level: number,
    trainerSlot: TrainerSlot,
    boss = false,
    shinyLock = false,
    dataSource?: PokemonData,
    postProcess?: (enemyPokemon: EnemyPokemon) => void,
    forRival = false,
  ): EnemyPokemon {
    if (Overrides.ENEMY_LEVEL_OVERRIDE > 0) {
      level = Overrides.ENEMY_LEVEL_OVERRIDE;
    }
    if (Overrides.ENEMY_SPECIES_OVERRIDE) {
      species = getPokemonSpecies(Overrides.ENEMY_SPECIES_OVERRIDE);
      // The fact that a Pokemon is a boss or not can change based on its Species and level
      boss = this.getEncounterBossSegments(this.currentBattle.waveIndex, level, species) > 1;
    }
    // ER: battle-FORM dump species (Wispywaspy Hivemind, Darmanitan Blunder,
    // Mimikyu Busted, ...) are art-only - they have NO usable learnset, so
    // constructing one as a battler yields a no-move Struggler (live gym-leader/
    // ghost report). Whatever path produced the dump (ghost snapshot, trainer
    // roster, ...), redirect to the BASE here - the single chokepoint every
    // enemy passes - so the base's form-change innate (Locust Swarm, Battle
    // Bond, ...) schools it into the alternate form. Idempotent for non-dump
    // species; loaded save data is exempt (it round-trips already-legal mons).
    if (!dataSource) {
      const erBaseSpeciesId = erBattleFormDumpToBaseSpeciesId(species.speciesId);
      if (erBaseSpeciesId !== undefined) {
        species = getPokemonSpecies(erBaseSpeciesId);
      }
    }

    const pokemon = new EnemyPokemon(species, level, trainerSlot, boss, shinyLock, dataSource, forRival);
    // ER (#421): WILD enemies must NEVER spawn at a battle-only form. A live
    // Ace report fielded a true Mega Venusaur in the wild (nameplates no
    // longer show the Mega prefix, so it read as "Venusaur") - whatever path
    // produces the bad formIndex, this is the chokepoint every enemy passes.
    // Trainer mons are exempt (champion configs legally pin megas); loaded
    // save data is exempt (round-trips whatever was already legal).
    // (TrainerSlot.NONE === 0; numeric compare keeps the type-only import)
    if ((trainerSlot as number) === 0 && !dataSource && pokemon.formIndex > 0 && pokemon.getFunMegaStone() == null) {
      const formKey = species.forms?.[pokemon.formIndex]?.formKey ?? "";
      if (/mega|primal|eternamax|gigantamax|gmax/i.test(formKey)) {
        console.warn(`ER #421: wild ${species.name} spawned at battle-only form "${formKey}" - resetting to base`);
        pokemon.formIndex = 0;
        const abilityCount = pokemon.getSpeciesForm().getAbilityCount();
        if (pokemon.abilityIndex >= abilityCount) {
          pokemon.abilityIndex = abilityCount - 1;
        }
        pokemon.calculateStats();
        pokemon.generateName();
      }
    }
    if (Overrides.ENEMY_FUSION_OVERRIDE) {
      pokemon.generateFusionSpecies();
    }

    if (boss && !dataSource) {
      const secondaryIvs = getIvsFromId(randSeedInt(4294967296));

      for (let s = 0; s < pokemon.ivs.length; s++) {
        pokemon.ivs[s] = Math.round(
          Phaser.Math.Linear(
            Math.min(pokemon.ivs[s], secondaryIvs[s]),
            Math.max(pokemon.ivs[s], secondaryIvs[s]),
            0.75,
          ),
        );
      }
    }
    if (postProcess) {
      postProcess(pokemon);
    }

    if (Overrides.ENEMY_IVS_OVERRIDE === null) {
      // do nothing
    } else if (Array.isArray(Overrides.ENEMY_IVS_OVERRIDE)) {
      if (Overrides.ENEMY_IVS_OVERRIDE.length !== 6) {
        throw new Error("The Enemy IVs override must be an array of length 6 or a number!");
      }
      if (Overrides.ENEMY_IVS_OVERRIDE.some(value => !isBetween(value, 0, 31))) {
        throw new Error("All IVs in the enemy IV override must be between 0 and 31!");
      }
      pokemon.ivs = Overrides.ENEMY_IVS_OVERRIDE;
    } else {
      if (!isBetween(Overrides.ENEMY_IVS_OVERRIDE, 0, 31)) {
        throw new Error("The Enemy IV override must be a value between 0 and 31!");
      }
      pokemon.ivs = new Array(6).fill(Overrides.ENEMY_IVS_OVERRIDE);
    }

    if (Overrides.ENEMY_NATURE_OVERRIDE !== null) {
      pokemon.nature = Overrides.ENEMY_NATURE_OVERRIDE;
    }

    pokemon.init();
    return pokemon;
  }

  /**
   * Removes a {@linkcode PlayerPokemon} from the party, and clears modifiers for that Pokemon's id
   * Useful for MEs/Challenges that remove Pokemon from the player party temporarily or permanently
   * @param pokemon
   * @param destroy Default true. If true, will destroy the {@linkcode PlayerPokemon} after removing
   */
  removePokemonFromPlayerParty(pokemon: PlayerPokemon, destroy = true) {
    if (!pokemon) {
      return;
    }

    const partyIndex = this.party.indexOf(pokemon);
    this.party.splice(partyIndex, 1);
    if (destroy) {
      this.field.remove(pokemon, true);
      pokemon.destroy();
    }
    this.updateModifiers(true);
  }

  addPokemonIcon(
    pokemon: Pokemon,
    x: number,
    y: number,
    originX = 0.5,
    originY = 0.5,
    ignoreOverride = true,
    useIllusion = false,
  ): Phaser.GameObjects.Container {
    const container = this.add //
      .container(x, y)
      .setName(`${pokemon.name}-icon`);

    const icon = this.add
      .sprite(0, 0, pokemon.getIconAtlasKey(ignoreOverride, useIllusion))
      .setName(`sprite-${pokemon.name}-icon`)
      .setFrame(pokemon.getIconId(ignoreOverride, useIllusion))
      .setOrigin(0.5, 0);
    // Per-species icon-scale multiplier (1 for every vanilla species; < 1 for
    // ER icon-from-front species whose icon is a downscaled front frame).
    const iconScale = pokemon.getSpeciesForm(ignoreOverride, useIllusion).getIconScale(pokemon.formIndex);
    if (iconScale !== 1) {
      icon.setScale(iconScale);
    }
    // Temporary fix to show pokemon's default icon if variant icon doesn't exist
    if (icon.frame.name !== pokemon.getIconId(ignoreOverride, useIllusion)) {
      console.log(`${pokemon.name}'s variant icon does not exist. Replacing with default.`);
      const temp = pokemon.shiny;
      pokemon.shiny = false;
      icon.setTexture(pokemon.getIconAtlasKey(ignoreOverride, useIllusion));
      icon.setFrame(pokemon.getIconId(true, useIllusion));
      pokemon.shiny = temp;

      // Elite Redux: a vanilla species in an ER-added form (most commonly the
      // "redux" form, but also megas/regionals ER injects) asks for a
      // "<id>-<formKey>" icon frame that doesn't exist in the bundled
      // `pokemon_icons_N` atlas (e.g. a wild redux Spearow → frame "21-redux").
      // The shiny-off retry above doesn't help — the form suffix is still there —
      // so the sprite lands on a stale/wrong frame (it looked like a Mega
      // Charizard). Fall back to the BASE-form icon of the same species, which
      // always exists, so the correct Pokémon is shown.
      //
      // NOTE: the previous fallback called `getSpeciesForm(...).getIconId(false, 0, …)`
      // expecting formIndex 0 to give the base frame — but `PokemonForm.getFormSpriteKey`
      // ignores the passed index and re-appends its own `formKey`, so it produced the
      // SAME broken "<id>-redux" string and the icon stayed wrong. `getBaseIconId`
      // resolves the base frame off the *species* object (forms[0]) correctly.
      if (icon.frame.name !== pokemon.getIconId(true, useIllusion)) {
        const baseFrame = pokemon.getBaseIconId(useIllusion);
        if (icon.texture.has(baseFrame)) {
          icon.setFrame(baseFrame);
        }
      }
    }
    icon.setOrigin(0.5, 0);

    container.add(icon);

    if (pokemon.isFusion(useIllusion)) {
      const fusionIcon = this.add
        .sprite(0, 0, pokemon.getFusionIconAtlasKey(ignoreOverride, useIllusion))
        .setName("sprite-fusion-icon")
        .setOrigin(0.5, 0)
        .setFrame(pokemon.getFusionIconId(ignoreOverride, useIllusion));

      const originalWidth = icon.width;
      const originalHeight = icon.height;
      const originalFrame = icon.frame;

      const iconHeight = (icon.frame.cutHeight <= fusionIcon.frame.cutHeight ? Math.ceil : Math.floor)(
        (icon.frame.cutHeight + fusionIcon.frame.cutHeight) / 4,
      );

      // Inefficient, but for some reason didn't work with only the unique properties as part of the name
      const iconFrameId = `${icon.frame.name}f${fusionIcon.frame.name}`;

      if (!icon.frame.texture.has(iconFrameId)) {
        icon.frame.texture.add(
          iconFrameId,
          icon.frame.sourceIndex,
          icon.frame.cutX,
          icon.frame.cutY,
          icon.frame.cutWidth,
          iconHeight,
        );
      }

      icon.setFrame(iconFrameId);

      fusionIcon.y = icon.frame.cutHeight;

      const originalFusionFrame = fusionIcon.frame;

      const fusionIconY = fusionIcon.frame.cutY + icon.frame.cutHeight;
      const fusionIconHeight = fusionIcon.frame.cutHeight - icon.frame.cutHeight;

      // Inefficient, but for some reason didn't work with only the unique properties as part of the name
      const fusionIconFrameId = `${fusionIcon.frame.name}f${icon.frame.name}`;

      if (!fusionIcon.frame.texture.has(fusionIconFrameId)) {
        fusionIcon.frame.texture.add(
          fusionIconFrameId,
          fusionIcon.frame.sourceIndex,
          fusionIcon.frame.cutX,
          fusionIconY,
          fusionIcon.frame.cutWidth,
          fusionIconHeight,
        );
      }
      fusionIcon.setFrame(fusionIconFrameId);

      const frameY = (originalFrame.y + originalFusionFrame.y) / 2;
      icon.frame.y = frameY;
      fusionIcon.frame.y = frameY;

      container.add(fusionIcon);

      if (originX !== 0.5) {
        container.x -= originalWidth * (originX - 0.5);
      }
      if (originY !== 0) {
        container.y -= originalHeight * originY;
      }
    } else {
      if (originX !== 0.5) {
        container.x -= icon.width * (originX - 0.5);
      }
      if (originY !== 0) {
        container.y -= icon.height * originY;
      }
    }

    const shinyLabLook = getErShinyLabSpriteFxLookForPokemon(pokemon);
    if (hasErShinyLabAnySpriteFx(shinyLabLook)) {
      const source = getErShinyLabPokemonIconSource(pokemon, ignoreOverride, useIllusion, shinyLabLook);
      const baseState = erShinyLabSpriteFxStateKey(source, shinyLabLook);
      const exactFx = hasErShinyLabExactSpriteFx(shinyLabLook);
      const refreshIconFx = () => {
        const fxTime = getErShinyLabSpriteFxTime(100, getErShinyLabBattleFxLoopMs(shinyLabLook.params.speed));
        applyErShinyLabSpriteFxTexture(icon, shinyLabLook, {
          source,
          keyPrefix: `pokemon-icon-shiny-lab-fx-${pokemon.id}`,
          time: fxTime,
          state: exactFx ? `${baseState}|${fxTime}` : baseState,
          renderPad: ER_SHINY_LAB_MINI_ICON_RENDER_PAD,
        });
      };
      refreshIconFx();
      let fxTimer: Phaser.Time.TimerEvent | null = null;
      if (exactFx) {
        fxTimer = this.time.addEvent({
          delay: 100,
          loop: true,
          callback: () => {
            if (!container.active || !container.visible) {
              return;
            }
            refreshIconFx();
          },
        });
      }
      const destroy = container.destroy.bind(container);
      container.destroy = ((fromScene?: boolean) => {
        fxTimer?.remove();
        clearErShinyLabSpriteFxTexture(icon, false);
        destroy(fromScene);
      }) as typeof container.destroy;
    }

    // ER (#349): black shinies have no dedicated icon art - the variant sheet
    // would show the EPIC (red) palette. Obsidian-tint the icon sprites so
    // party/box/summary icons match the t4 look.
    if (isErBlackShiny(pokemon)) {
      for (const child of container.getAll()) {
        if (child instanceof Phaser.GameObjects.Sprite) {
          child.setTint(ER_BLACK_SHINY_TINT);
        }
      }
    }

    return container;
  }

  setSeed(seed: string): void {
    this.seed = seed;
    this.waveCycleOffset = this.getGeneratedWaveCycleOffset();
    this.offsetGym = this.gameMode.isClassic && this.getGeneratedOffsetGym();
  }

  /**
   * Generates a random number using the current battle's seed
   *
   * This calls {@linkcode Battle.randSeedInt}({@linkcode range}, {@linkcode min}) in `src/battle.ts`
   * which calls {@linkcode randSeedInt randSeedInt}({@linkcode range}, {@linkcode min}) in `src/utils.ts`
   *
   * @param range How large of a range of random numbers to choose from. If {@linkcode range} <= 1, returns {@linkcode min}
   * @param min The minimum integer to pick, default `0`
   * @returns A random integer between {@linkcode min} and ({@linkcode min} + {@linkcode range} - 1)
   */
  randBattleSeedInt(range: number, min = 0): number {
    return this.currentBattle?.randSeedInt(range, min);
  }

  // TODO: Break up function - this does far too much in 1 sitting
  reset(clearScene = false, clearData = false, reloadI18n = false): void {
    // Side and field auras live in a module, so they would follow into the next run.
    clearAllBattleMoveAuras();

    if (clearScene) {
      this.evictUnusedPokemonTextures(0);
    }
    if (clearData) {
      this.gameData = new GameData();
    }

    this.turnCommandManager.resetTurnOrder();
    this.gameMode = getGameMode(GameModes.CLASSIC);

    this.disableMenu = false;

    this.score = 0;
    this.money = 0;

    this.lockModifierTiers = false;

    this.pokeballCounts = Object.fromEntries(
      getEnumValues(PokeballType)
        .filter(p => p <= PokeballType.MASTER_BALL)
        .map(t => [t, 0]),
    );
    this.pokeballCounts[PokeballType.POKEBALL] += 5;
    if (Overrides.POKEBALL_OVERRIDE.active) {
      this.pokeballCounts = Overrides.POKEBALL_OVERRIDE.pokeballs;
    }

    this.modifiers = [];
    this.enemyModifiers = [];
    this.modifierBar.removeAll(true);
    this.enemyModifierBar.removeAll(true);

    for (const p of this.getPlayerParty()) {
      p.destroy();
    }
    this.party = [];
    for (const p of this.getEnemyParty()) {
      p.destroy();
    }

    // If this is a ME, clear any residual visual sprites before reloading
    if (this.currentBattle?.mysteryEncounter?.introVisuals) {
      this.field.remove(this.currentBattle.mysteryEncounter?.introVisuals, true);
    }

    // Same for trainers, which would otherwise stay on the field into the next run (PokeRogue b47a4b8b7)
    this.currentBattle?.trainer?.destroy();
    this.lastEnemyTrainer?.destroy();
    this.lastEnemyTrainer = null;

    this.currentBattle = null!; // TODO: this should never be `null`, probably needs multiple scenes

    // Reset RNG after end of game or save & quit.
    // This needs to happen after clearing this.currentBattle or the seed will be affected by the last wave played
    this.setSeed(Overrides.SEED_OVERRIDE || randomString(24));
    console.log("Seed:", this.seed);
    this.resetSeed();

    this.biomeWaveText.setText(STARTING_WAVE.toString());
    this.biomeWaveText.setVisible(false);

    this.updateMoneyText();
    this.moneyText.setVisible(false);

    this.updateScoreText();
    this.scoreText.setVisible(false);

    [this.luckLabelText, this.luckText].forEach(t => {
      t.setVisible(false);
    });

    this.newArena(Overrides.STARTING_BIOME_OVERRIDE || BiomeId.TOWN);

    this.field.setVisible(true);

    this.arenaBgTransition.setPosition(0, 0);
    this.arenaPlayer.setPosition(300, 0);
    this.arenaPlayerTransition.setPosition(0, 0);
    this.arenaEnemy.setPosition(-280, 0);
    this.arenaNextEnemy.setPosition(-280, 0);
    this.arenaNextEnemy.setVisible(false);

    this.arena.init();

    this.trainer.setTexture(`trainer_${this.gameData.gender === PlayerGender.FEMALE ? "f" : "m"}_back`);
    this.trainer.setPosition(406, 186);
    this.trainer.setVisible(true);

    this.mysteryEncounterSaveData = new MysteryEncounterSaveData();

    this.updateGameInfo();

    if (reloadI18n) {
      const localizable: Localizable[] = [
        ...allSpecies,
        // `allMoves` is sparse — ER custom moves are id-indexed at positions
        // ≥5000, so spreading it directly would include `undefined` holes that
        // crash the `item.localize()` loop below. Filter the gaps.
        ...allMoves.filter(m => m !== undefined),
        ...getEnumValues(ModifierPoolType)
          .map(mpt => getModifierPoolForType(mpt))
          .flatMap(mp =>
            Object.values(mp)
              .flat()
              .map(mt => mt.modifierType)
              .filter((mt): mt is ModifierType & Localizable => "localize" in mt && typeof mt.localize === "function"),
          ),
      ];
      for (const item of localizable) {
        item.localize();
      }
    }

    if (clearScene) {
      // Reload variant data in case sprite set has changed
      void this.initVariantData().catch(error => {
        console.warn("Could not reload variant data; keeping the previous sprite metadata", error);
      });

      this.fadeOutBgm(250, false);
      this.tweens.add({
        targets: [this.uiContainer],
        alpha: 0,
        duration: 250,
        ease: "Sine.easeInOut",
        onComplete: () => {
          this.ui.freeUIData();
          this.uiContainer.remove(this.ui, true);
          this.uiContainer.destroy();
          this.children.removeAll(true);
          // TODO: Do we even need this?
          this.game.domContainer.innerHTML = "";
          // TODO: `launchBattle` calls `reset(false, false, true)`
          this.launchBattle();
        },
      });
    }
  }

  // TODO: Invert the chances for this
  private getDoubleBattleChance(newWaveIndex: number): number {
    const doubleChance = new NumberHolder(this.gameMode.isBoss(newWaveIndex) ? 32 : 8);
    this.applyModifiers(DoubleBattleChanceBoosterModifier, true, doubleChance);
    for (const p of this.getPlayerField()) {
      // TODO: This passes `null` to `applyAbAttrs`
      applyAbAttrs("DoubleBattleChanceAbAttr", { pokemon: p, chance: doubleChance });
    }
    return Math.max(doubleChance.value, 1);
  }

  isNewBiome(currentBattle = this.currentBattle) {
    // ER (#486): variable biome length. Under the World Map gate, a biome ENDS
    // when its per-run rolled length is reached (or the Crossroads "Move on"
    // flag is set), not on the fixed %10 cadence. erIsBiomeEnd returns null when
    // variable length is NOT in effect (no rolled length, or we are in the
    // finale-safety zone) - in which case we fall through to vanilla %10 so the
    // wave-200 END biome / finale align exactly.
    if (erBiomeRoutingActive()) {
      // After a biome switch, SwitchBiomePhase has already rolled the NEW biome's
      // structure forward (its start wave is the wave we just cleared + 1), so a raw
      // erIsBiomeEnd() about that cleared wave would wrongly read "0 waves in, not an
      // end". doPostBattleCleanup consults isNewBiome AFTER that roll to pick the next
      // encounter phase; without this it queued NextEncounterPhase, so the new biome's
      // weather/terrain + arena reset never ran (e.g. Beach never set its sun). Detect
      // the post-switch state directly. #486
      if (erBiomeJustEnteredAfterWave(currentBattle.waveIndex)) {
        return true;
      }
      const erEnd = erIsBiomeEnd(currentBattle.waveIndex);
      if (erEnd !== null) {
        // Don't end the biome right before a SCRIPTED fixed battle (rival / evil
        // boss / fixed wave-5): a biome-select prompt landing in front of a
        // scripted fighter is awkward. Defer the end one wave so the fight happens
        // first, in its intended biome. Not in Sprint: its scripted fights follow
        // most of the every-5-waves choices, so deferring kept eating the choice.
        if (erEnd && !isErSprintRun() && this.gameMode.isFixedBattle(currentBattle.waveIndex + 1)) {
          return false;
        }
        return erEnd;
      }
    }
    const isWaveIndexMultipleOfTen = this.gameMode.isBoss(currentBattle.waveIndex);
    const isEndlessOrDaily = this.gameMode.hasShortBiomes || this.gameMode.isDaily;
    const isEndlessFifthWave = this.gameMode.hasShortBiomes && currentBattle.waveIndex % 5 === 0;
    const isWaveIndexMultipleOfFiftyMinusOne = currentBattle.waveIndex % 50 === 49;
    return isWaveIndexMultipleOfTen || isEndlessFifthWave || (isEndlessOrDaily && isWaveIndexMultipleOfFiftyMinusOne);
  }

  /**
   * Create and initialize a new battle.
   * @param fromSession - The {@linkcode SessionSaveData} being used to seed the battle. \
   *   Should be omitted if not loading an existing save file.
   * @returns The newly created `Battle` instance.
   */
  public newBattle(fromSession?: SessionSaveData): Battle {
    return this.createBattle(fromSession, true);
  }

  /**
   * Construct only the destination Battle identity required by an admitted Authority V2 command carrier.
   *
   * The ordinary {@linkcode newBattle} path also derives and queues the next encounter from renderer-local
   * post-battle state. A destructively projected guest has no authority to choose that successor: the signed
   * V2 entry owns it. Keeping this as a separate, guest-only entry point makes it impossible for the structural
   * shell to manufacture a competing `NextEncounterPhase` before the projector installs the committed tail.
   */
  public newCoopV2ProjectedBattle(): Battle {
    if (!isCoopAuthoritativeGuest()) {
      throw new Error("newCoopV2ProjectedBattle is restricted to an authoritative co-op renderer");
    }
    return this.createBattle(undefined, false);
  }

  private createBattle(fromSession: SessionSaveData | undefined, runPostBattleCleanup: boolean): Battle {
    this.evictUnusedPokemonTextures();
    const props = this.getNewBattleProps(fromSession);
    const { waveIndex, mysteryEncounterType } = props;
    const resolved: NewBattleInitialProps = { waveIndex, mysteryEncounterType };

    // TODO: This _should_ be safe to move elsewhere but idk
    this.resetSeed(waveIndex);

    // Set attributes of the `resolved` object based on the type of battle being created. Mystery is an explicit
    // dev difficulty whose complete fresh-wave schedule owns ordinary Classic fixed slots too; saved battles stay
    // exact. Without this precedence, Classic's fixed wave-5 trainer replaces the promised fifth Mystery encounter.
    if (fromSession) {
      this.handleSavedBattle(resolved, props);
    } else if (this.gameMode.isFixedBattle(waveIndex) && !erGauntletActive()) {
      this.handleFixedBattle(resolved);
    } else {
      this.handleNonFixedBattle(resolved);
    }

    if (resolved.battleType == null) {
      throw new Error(
        "BattleScene.newBattle lacked battle type information inside new battle config!\nData:\n"
          + JSON.stringify(resolved),
      );
    }
    resolved.double = this.checkIsDouble(resolved as NewBattleConstructedProps);
    // Multi-format: resolve the full battle format. Gated - only produces a >2-wide
    // (triple+) format when explicitly requested (dev override / Triples Only) OR when the
    // seeded ER TRIPLES roll fires for an eligible wild/trainer/ghost battle; otherwise the
    // legacy single/double.
    resolved.format = this.resolveBattleFormat(resolved as NewBattleConstructedProps, resolved.double);
    // A rolled or challenge-forced triple reaches the SAME force point Triples Only uses: mark
    // the transient `double` true so pre-battle transition cleanup + Battle construction match
    // the proven Triples-Only path (Battle re-derives the real double=false from the 3-wide
    // arrangement). The dev `BATTLE_STYLE_OVERRIDE === "triple"` path deliberately keeps
    // `double === false` (see doCheckDoubleOverride), so it is left untouched.
    if (resolved.format === TRIPLE_FORMAT && Overrides.BATTLE_STYLE_OVERRIDE !== "triple") {
      resolved.double = true;
    }

    const lastBattle: Battle | null = this.currentBattle;
    const maxExpLevel = this.getMaxExpLevel();

    if (fromSession) {
      // Session history intentionally excludes the currently saved battle. It
      // is appended only after that battle finishes, exactly like a live run.
      this.erRecentWildSpecies = [...new Set(fromSession.erRecentWildSpecies ?? [])]
        .filter(speciesId => Number.isSafeInteger(speciesId) && speciesId > 0)
        .slice(0, 6);
    } else if (lastBattle?.battleType === BattleType.WILD && lastBattle.mysteryEncounter == null) {
      const justSeen = lastBattle.enemyParty.map(pokemon => pokemon.species.speciesId);
      this.erRecentWildSpecies = [...new Set([...justSeen, ...this.erRecentWildSpecies])].slice(0, 6);
    } else if (lastBattle == null) {
      this.erRecentWildSpecies = [];
    }

    this.lastEnemyTrainer = lastBattle?.trainer ?? null;
    this.lastMysteryEncounter = lastBattle?.mysteryEncounter;

    // TODO: Is this even needed?
    if (lastBattle?.double && !resolved.double) {
      this.phaseManager.tryRemovePhase("SwitchPhase");
      // TODO: We already do this later in the function
      for (const p of this.getPlayerField()) {
        p.lapseTag(BattlerTagType.COMMANDED);
      }
    }

    this.executeWithSeedOffset(
      () => {
        // NB: Type assertion is fine as resolved should always be populated at this point
        this.currentBattle = new Battle(this.gameMode, resolved as NewBattleResolvedProps);
      },
      waveIndex << 3, // TODO: Why use this specific bitshift?
      this.waveSeed,
    );
    this.currentBattle.incrementTurn();

    if (runPostBattleCleanup && !fromSession?.waveIndex && lastBattle) {
      this.doPostBattleCleanup(lastBattle, maxExpLevel);
    }
    return this.currentBattle;
  }

  /**
   * Helper function to {@linkcode BattleScene.newBattle | newBattle} to initialize variables
   * with defaults if no session data is provided.
   * @param fromSession - The session data being used to initialize the battle
   * @returns The new battle props
   */
  // TODO: If or when the `resetSeed` call is (re)moved from `newBattle`, move this inline into `handleSavedBattle`
  private getNewBattleProps(fromSession?: SessionSaveData): NewBattleSavedProps {
    if (fromSession == null) {
      return {
        battleType: BattleType.WILD,
        // Don't increment wave index when computing starting wave
        waveIndex:
          this.currentBattle == null
            ? (Overrides.STARTING_WAVE_OVERRIDE ?? STARTING_WAVE)
            : this.currentBattle.waveIndex + 1,
      };
    }

    const { waveIndex, battleType, trainer: trainerData, mysteryEncounterType: sessionMEType } = fromSession;
    const savedFormat = getBattleFormatById(fromSession.battleFormat);
    // TODO: Remove fallback once we stop using `-1` as a default value for session data fields (which wastes space)
    const mysteryEncounterType = sessionMEType === -1 ? undefined : sessionMEType;

    let fixedDouble = false;
    // make sure illegal battle types don't occur due to save data corruption (e.g. from enum shifting)
    const trainerConfig = trainerData ? trainerConfigs[trainerData.trainerType] : undefined;
    if (
      trainerData?.variant === TrainerVariant.DOUBLE
      && trainerConfig
      && !trainerConfig.hasDouble
      && !trainerConfig.doubleOnly
    ) {
      trainerData.variant = TrainerVariant.DEFAULT;
      fixedDouble = false;
    } else if (trainerData && trainerData.variant !== TrainerVariant.DOUBLE && trainerConfig?.doubleOnly) {
      trainerData.variant = TrainerVariant.DOUBLE;
      fixedDouble = true;
    }

    switch (battleType) {
      case BattleType.WILD:
        fixedDouble = fromSession.enemyParty.length > 1;
        break;
      case BattleType.TRAINER: {
        fixedDouble = trainerConfig
          ? trainerConfig.doubleOnly || (trainerConfig.hasDouble && trainerData?.variant === TrainerVariant.DOUBLE)
          : fromSession.enemyParty.length > 1;
        break;
      }
      case BattleType.MYSTERY_ENCOUNTER:
        fixedDouble = false;
        break;
    }

    if (savedFormat != null) {
      fixedDouble = savedFormat !== SINGLE_FORMAT;
    }

    return {
      battleType,
      mysteryEncounterType,
      waveIndex,
      trainerData,
      double: fixedDouble,
      format: savedFormat,
    } satisfies NewBattleSavedProps;
  }

  /**
   * Sub-method of {@linkcode newBattle} that handles fixed trainer battles.
   * @param resolved - The object to modify
   */
  private handleFixedBattle(resolved: NewBattleInitialProps): void {
    const { waveIndex } = resolved;
    // ER Ghost Trainers challenge (#422): the wave-5 fixed Youngster/Lass is
    // generic filler, not a story battle - in the challenge it must field a
    // ghost like every other trainer wave (it bypassed handleNonFixedBattle's
    // ghost hook, which is why wave 5 was ALWAYS a plain Youngster/Lass).
    // Story fixed battles (rival, evil teams, E4, champion) stay scripted.
    // takeGhostForWave is a no-op when the challenge is off (wave 5 is not a
    // scheduled ghost-gauntlet wave), so normal runs are untouched.
    if (
      waveIndex === ClassicFixedBossWaves.TOWN_YOUNGSTER
      || (isErSprintMode(this.gameMode.modeId) && waveIndex === 3)
    ) {
      const ghost = takeGhostForWave(waveIndex, true);
      if (ghost !== null) {
        resolved.battleType = BattleType.TRAINER;
        const ghostTrainer = this.createGhostTrainer(ghost);
        this.field.add(ghostTrainer);
        resolved.trainer = ghostTrainer;
        return;
      }
    }
    // Bang is justified as this code is only called when `isFixedBattle` is true
    const battleConfig = this.gameMode.getFixedBattle(waveIndex)!;
    resolved.double = battleConfig.double;
    resolved.battleType = battleConfig.battleType;

    // `!` tells TS this will always be defined; necessary due to block scoping from using `executeWithSeedOffset`
    let trainer!: Trainer;
    this.executeWithSeedOffset(
      () => {
        trainer = battleConfig.getTrainer();
      },
      // TODO: This is only used to ensure evil team leaders get pre-generated as the same team, which is EXTREMELY susceptible to internal RNG changes
      // Instead, the save data can store the evil team/gym leader preset used upon run creation
      (battleConfig.seedOffsetWaveIndex || waveIndex) << 8,
    );
    this.field.add(trainer);
    resolved.trainer = trainer;
  }

  /**
   * Sub-method of {@linkcode newBattle} that handles loading existing saved battles.
   * @param resolved - The object to modify
   * @param props - The {@linkcode NewBattleSavedProps} created from the save data
   */
  private handleSavedBattle(resolved: NewBattleInitialProps, props: NewBattleSavedProps): void {
    resolved.battleType = props.battleType;
    resolved.double = props.double;
    resolved.format = props.format;
    resolved.trainer = props.trainerData?.toTrainer();
    // Task C7: the versus GUEST reconstructs the host's session, whose trainer is authoritatively the
    // ENEMY side (the guest's OWN team) fielded behind the guest's own profile. On the guest's flipped
    // screen that trainer draws at the TOP = the OPPONENT (host), so re-skin it with the HOST's authored
    // profile (the guest's opponentProfile from the C2 exchange). The party is adopted from the host's
    // stream, so the rebuilt trainer is purely cosmetic (sprite/name/title/dialogue/FX). No profile ->
    // a plain Veteran, identical to before.
    if (resolved.trainer != null && this.gameMode.isShowdown && isShowdownGuestFlip()) {
      const teamSize = getShowdownFieldOpponentManifest()?.length ?? resolved.trainer.getPartyTemplate().size;
      resolved.trainer = this.buildShowdownTrainer(getShowdownFieldOpponentProfile(), teamSize);
    }
    if (resolved.trainer) {
      this.field.add(resolved.trainer);
    }
  }

  /**
   * Task C7: build the showdown OPPONENT trainer from the opponent's authored ghost-trainer `profile`.
   * Sprite/class + gender are chosen at CONSTRUCTION (mirroring {@linkcode createGhostTrainer}); the
   * name/title/dialogue/FX are applied via the SHARED ghost helper {@linkcode applyGhostTrainerPresentation}
   * so ghost + showdown presentation stay byte-identical. The field-facing profile accounts for both
   * the authoritative guest's flipped snapshot and Sync's host-oriented local simulation. `teamSize`
   * sizes the party. A null profile yields a plain Veteran.
   */
  private buildShowdownTrainer(profile: GhostTrainerProfile | null, teamSize: number): Trainer {
    const authoredType =
      profile?.trainerType != null && trainerConfigs[profile.trainerType] ? profile.trainerType : null;
    const trainerType = authoredType ?? TrainerType.VETERAN;
    const hasGenders = !!trainerConfigs[trainerType]?.hasGenders;
    const female = hasGenders && profile?.female === true;
    const trainer = new Trainer(trainerType, female ? TrainerVariant.FEMALE : TrainerVariant.DEFAULT);
    markTrainerAsShowdown(trainer, teamSize);
    applyGhostTrainerPresentation(trainer, profile);
    // Baseline identity (staging fix 2026-07-07): a live opponent WITHOUT an authored ghost
    // profile (or one with no displayName) must still face you under their real ACCOUNT NAME -
    // not the trainer class's random NPC name. An authored displayName, when present, wins.
    if (!profile?.displayName) {
      const fallbackName = getShowdownFieldOpponentName() ?? getCoopController()?.partnerName;
      if (fallbackName) {
        trainer.name = fallbackName;
      }
    }
    return trainer;
  }

  /**
   * Sub-method of {@linkcode newBattle} that handles generating a new battle from scratch.
   * @param resolved - The object to modify properties of
   */
  private handleNonFixedBattle(resolved: NewBattleInitialProps): void {
    const { waveIndex } = resolved;
    // Showdown 1v1 (C3): the opponent's negotiated team is fielded as a TRAINER (6-mon party,
    // switching, no catch, win-on-wipe - the 1v1 shape), built VERBATIM from the manifest via
    // the genPartyMember showdown hook (markTrainerAsShowdown). Wins over every wild/trainer/
    // ghost roll. It runs on the host in authoritative Showdown and on both local engines in Sync.
    // Showdown-only, so co-op / solo are byte-for-byte unaffected.
    const showdownManifest = this.gameMode.isShowdown ? getShowdownFieldOpponentManifest() : null;
    if (showdownManifest != null && showdownManifest.length > 0) {
      resolved.battleType = BattleType.TRAINER;
      // Task C7: field the opponent behind their authored ghost-trainer profile (sprite/class/name/
      // title/dialogue/FX) - the SAME presentation ghost battles use. On a Sync guest the
      // field-facing opponent is the guest's own account. A null profile yields a plain Veteran.
      const opponent = this.buildShowdownTrainer(getShowdownFieldOpponentProfile(), showdownManifest.length);
      this.field.add(opponent);
      resolved.trainer = opponent;
      return;
    }
    if (isErEndlessContinuationActive() && isErEndlessRaidWave(waveIndex)) {
      resolved.battleType = BattleType.WILD;
      resolved.double = true;
      resolved.format = TRIPLE_FORMAT;
      return;
    }
    // ER ghost gauntlet (#217): begin pre-fetching ghost teams well before the
    // endgame waves where they spawn (no-op except once, around wave 150).
    maybePrefetchGhostTeams(waveIndex);

    // #867: the co-op GUEST ADOPTS the host's authoritative WILD-vs-TRAINER verdict instead of
    // re-deriving it via isWaveTrainer (an arena-trainerChance / biome-overstay / seeded roll that
    // DIVERGES from the host once the guest's arena/overstay state drifts - the god-leg soak's wave-42
    // saveDataDigest battleType split: host TRAINER, guest WILD, a checksum mismatch every turn + a
    // "wild"-thinking guest that mishandles the trainer's mid-battle send-outs). Host-authoritative like
    // the ME verdict below (#862): >=0 WILD/TRAINER is adopted; the MYSTERY_ENCOUNTER verdict falls
    // through to the ME-verdict handling below; an absent sync falls back to the local roll (resync heals).
    const coopBattleTypeVerdict =
      this.gameMode.isCoop && getCoopController()?.role === "guest"
        ? getCoopBattleStreamer()?.battleTypeForWave(waveIndex)
        : undefined;
    const coopAdoptedWaveTrainer =
      coopBattleTypeVerdict === BattleType.TRAINER
        ? true
        : coopBattleTypeVerdict === BattleType.WILD
          ? false
          : undefined;
    if (coopAdoptedWaveTrainer !== undefined) {
      console.log(
        `[coop:battletype] wave=${waveIndex} HOST verdict: ${coopAdoptedWaveTrainer ? "TRAINER" : "WILD"} - adopting (#867)`,
      );
    }
    resolved.battleType =
      !this.gameMode.hasTrainers || Overrides.DISABLE_STANDARD_TRAINERS_OVERRIDE
        ? BattleType.WILD
        : (Overrides.BATTLE_TYPE_OVERRIDE
          ?? ((coopAdoptedWaveTrainer ?? this.gameMode.isWaveTrainer(waveIndex))
            ? BattleType.TRAINER
            : BattleType.WILD));

    // Dev-suite only: consume one exact ghost snapshot before normal encounter
    // selection. The pending value is set by one dev scenario, cleared here,
    // and absent in every ordinary run.
    const devGhost = consumePendingDevGhostTeam();
    if (devGhost !== null) {
      resolved.battleType = BattleType.TRAINER;
      const ghostTrainer = this.createGhostTrainer(devGhost);
      this.field.add(ghostTrainer);
      resolved.trainer = ghostTrainer;
      return;
    }

    // ER Elite/Hell: inject extra rival (May/Brendan) encounters between the
    // canonical rival waves. Done BEFORE the mystery-encounter check so the
    // forced rival isn't pre-empted by an ME (which only replaces wild waves).
    const erRivalType = erExtraRivalTypeForWave(waveIndex);
    if (
      erRivalType !== null
      && this.gameMode.hasTrainers
      && !Overrides.DISABLE_STANDARD_TRAINERS_OVERRIDE
      && Overrides.BATTLE_TYPE_OVERRIDE == null
    ) {
      resolved.battleType = BattleType.TRAINER;
      // Mirror the canonical fixed rival construction: the rival shows as the
      // player's opposite-gender counterpart (drives the ER May/Brendan mapping).
      const rival = new Trainer(
        erRivalType,
        this.gameData.gender === PlayerGender.MALE ? TrainerVariant.FEMALE : TrainerVariant.DEFAULT,
      );
      this.field.add(rival);
      resolved.trainer = rival;
      return;
    }

    // ER ghost gauntlet (#217): on designated endgame waves, field a stored
    // cross-player ghost team as a trainer. Only when a ghost is actually
    // available (fetch resolved / local pool non-empty); otherwise the
    // wave proceeds normally. Done before the ME check for the same reason as rivals.
    const ghost = takeGhostForWave(waveIndex, resolved.battleType === BattleType.TRAINER);
    if (
      ghost !== null
      && this.gameMode.hasTrainers
      && !Overrides.DISABLE_STANDARD_TRAINERS_OVERRIDE
      && Overrides.BATTLE_TYPE_OVERRIDE == null
    ) {
      resolved.battleType = BattleType.TRAINER;
      const ghostTrainer = this.createGhostTrainer(ghost);
      this.field.add(ghostTrainer);
      resolved.trainer = ghostTrainer;
      return;
    }

    // MYSTERY GAUNTLET (#814, dev-gated testing difficulty): the wave kind is SCRIPTED.
    // ME/bargain waves force a mystery encounter (type picked in getMysteryEncounter);
    // ghost/boss waves fall through to their normal machinery (the ghost branch above
    // already ran for ghost-eligible waves; boss flags are forced at the boss gate).
    if (erGauntletActive() && !Overrides.BATTLE_TYPE_OVERRIDE) {
      const kind = erGauntletWaveKind(waveIndex);
      if (kind === "me" || kind === "bargain") {
        resolved.battleType = BattleType.MYSTERY_ENCOUNTER;
        this.mysteryEncounterSaveData.encounterSpawnChance = BASE_MYSTERY_ENCOUNTER_SPAWN_WEIGHT;
        console.log(`[er-gauntlet] wave=${waveIndex} kind=${kind} -> MYSTERY_ENCOUNTER`);
        return;
      }
    }

    // #862 (live wave-TYPE desync, testers gtgeli/duck-dodgers wave 9): the ME PRESENCE roll
    // below depends on per-client PITY state (encounterSpawnChance), which diverges permanently
    // after any one-sided ME anomaly - same seed, host rolled WILD while the guest rolled an ME
    // and parked 20min awaiting a presentation the host never sends. The wave TYPE is therefore
    // HOST-AUTHORITATIVE for the co-op guest: adopt the host's verdict from the wave-start sync
    // when it has arrived (>= 0 = ME of that type, NO_ME = never an ME even if the local roll
    // fires). No sync yet -> fall through to the local roll; the MysteryEncounterPhase divert
    // guard catches a late-arriving negative verdict.
    const coopMeVerdict =
      this.gameMode.isCoop && getCoopController()?.role === "guest"
        ? getCoopBattleStreamer()?.meTypeForWave(waveIndex)
        : undefined;
    if (coopMeVerdict !== undefined && coopMeVerdict !== COOP_WAVE_NO_ME && !Overrides.BATTLE_TYPE_OVERRIDE) {
      resolved.battleType = BattleType.MYSTERY_ENCOUNTER;
      this.mysteryEncounterSaveData.encounterSpawnChance = BASE_MYSTERY_ENCOUNTER_SPAWN_WEIGHT;
      console.log(`[coop:me] wave=${waveIndex} HOST verdict: ME - adopting MYSTERY_ENCOUNTER (#862)`);
      return;
    }
    if (coopMeVerdict === COOP_WAVE_NO_ME) {
      console.log(`[coop:me] wave=${waveIndex} HOST verdict: NO ME - local presence roll suppressed (#862)`);
    }

    // Check for mystery encounter
    // Can only occur in place of a standard (non-boss) wild battle, waves 10-180
    // NB: battle type checks are offloaded to `isWaveMysteryEncounter`
    // TODO: This means MEs can generate when the override is set to `BattleType.WILD`
    if (
      !Overrides.BATTLE_TYPE_OVERRIDE
      && coopMeVerdict !== COOP_WAVE_NO_ME
      && this.isWaveMysteryEncounter(resolved.battleType, waveIndex)
    ) {
      resolved.battleType = BattleType.MYSTERY_ENCOUNTER;
      // Reset to base spawn weight
      this.mysteryEncounterSaveData.encounterSpawnChance = BASE_MYSTERY_ENCOUNTER_SPAWN_WEIGHT;
      return;
    }

    if (resolved.battleType !== BattleType.TRAINER) {
      return;
    }

    const trainer = this.generateNewBattleTrainer(waveIndex);
    this.field.add(trainer);
    resolved.trainer = trainer;
  }

  /**
   * Build the cosmetic trainer shell for a ghost team (#422/#424). Ghosts used
   * to be hardcoded VETERAN - vary the class for flavor. The pick hashes the
   * snapshot id so the SAME ghost always appears as the SAME class everywhere.
   * The party itself is fully overridden by the snapshot, so the class is
   * purely cosmetic (sprite/dialogue/music cue).
   */
  private createGhostTrainer(ghost: GhostTeamSnapshot): Trainer {
    const ghostClasses = [
      TrainerType.VETERAN,
      TrainerType.ACE_TRAINER,
      TrainerType.BLACK_BELT,
      TrainerType.PSYCHIC,
      TrainerType.HIKER,
      TrainerType.SCIENTIST,
      TrainerType.SWIMMER,
      TrainerType.RANGER,
      TrainerType.HEX_MANIAC,
      TrainerType.ROUGHNECK,
      TrainerType.BEAUTY,
      TrainerType.BACKPACKER,
      TrainerType.CYCLIST,
      TrainerType.MUSICIAN,
      TrainerType.BIKER,
      TrainerType.PRIVATE_EYE,
    ];
    let idHash = 0;
    for (let i = 0; i < ghost.id.length; i++) {
      idHash = (idHash * 31 + ghost.id.charCodeAt(i)) >>> 0;
    }
    // ER Ghost Trainer Editor: if the uploader authored a sprite/class, use it (and
    // their chosen gender); otherwise fall back to the legacy ghost.id-hashed random
    // class + random gender. sanitizeGhostProfile rejects an out-of-range trainerType.
    const pres = sanitizeGhostProfile(ghost.presentation);
    const authoredType = pres?.trainerType != null && trainerConfigs[pres.trainerType] ? pres.trainerType : null;
    const ghostType = authoredType ?? ghostClasses[idHash % ghostClasses.length];
    const hasGenders = !!trainerConfigs[ghostType]?.hasGenders;
    const female = hasGenders && (authoredType == null ? randSeedInt(2) > 0 : pres?.female === true);
    const ghostTrainer = new Trainer(ghostType, female ? TrainerVariant.FEMALE : TrainerVariant.DEFAULT);
    markTrainerAsGhost(ghostTrainer, ghost);
    return ghostTrainer;
  }

  /**
   * Helper function to randomly determine the attributes of a newly generated trainer.
   * @param waveIndex - The wave number being generated
   * @returns The generated trainer.
   */
  private generateNewBattleTrainer(waveIndex: number): Trainer {
    const trainerOverride = Overrides.RANDOM_TRAINER_OVERRIDE?.trainerType;
    const trainerType = trainerOverride ?? this.arena.randomTrainerType(waveIndex, false, getLastGenericTrainerType());
    if (trainerOverride === undefined) {
      markGenericTrainerType(trainerType);
    }
    const config = trainerConfigs[trainerType];

    let doubleTrainer: boolean;
    if (config.doubleOnly) {
      doubleTrainer = true;
    } else if (
      // Add a check that special trainers can't be double except for tate and liza - they should use the normal double chance
      // TODO: Review this
      !config.hasDouble
      || (config.trainerTypeDouble && ![TrainerType.TATE, TrainerType.LIZA].includes(trainerType))
    ) {
      doubleTrainer = false;
    } else {
      doubleTrainer = randSeedInt(this.getDoubleBattleChance(waveIndex)) === 0;
    }

    const overrideVariant = doubleTrainer ? TrainerVariant.DOUBLE : Overrides.RANDOM_TRAINER_OVERRIDE?.trainerVariant;
    const variant = overrideVariant ?? (randSeedInt(2) ? TrainerVariant.FEMALE : TrainerVariant.DEFAULT);

    return new Trainer(trainerType, variant);
  }

  /**
   * Sub-method of {@linkcode newBattle} that returns whether the new battle is a double battle.
   * @param __namedParameters - Needed for typedoc to function
   * @returns Whether the battle should be a double battle.
   */
  private checkIsDouble({ double: forcedDouble, battleType, waveIndex, trainer }: NewBattleConstructedProps): boolean {
    // Showdown VERSUS (tournament doubles/triples): the field width is the NEGOTIATED format, not any
    // wave/challenge/override roll. A doubles or triples match forces multi (>= 2 active per side); a
    // singles match stays single. Authoritative over everything below (both clients agreed the width in
    // the negotiate handshake). resolveBattleFormat then upgrades a triple to the 3-wide format. Only the
    // HOST builds a battle here (the guest boots from the host's launch snapshot); guarded on isShowdown.
    if (this.gameMode.isShowdown) {
      const showdownFormat = getShowdownBattleFormat();
      if (showdownFormat != null) {
        return showdownFormat !== "singles";
      }
    }

    // Honor explicit dev/test BATTLE_STYLE_OVERRIDE before forcing wave-1 solo wilds single.
    const doubleBattleOverride = this.doCheckDoubleOverride(waveIndex);
    if (doubleBattleOverride != null) {
      return doubleBattleOverride;
    }

    // In production (no override), the opening wild encounter is always a single battle
    // so a fresh solo run never begins by requiring multiple leads. Co-op and explicit
    // Doubles/Triples Only challenges still honor their format on wave 1.
    if (
      battleType === BattleType.WILD
      && waveIndex === 1
      && !this.gameMode.isCoop
      && !this.gameMode.hasChallenge(Challenges.DOUBLES_ONLY)
      && !this.gameMode.hasChallenge(Challenges.TRIPLES_ONLY)
    ) {
      return false;
    }

    // Edge cases
    if (
      this.gameMode.isWaveFinal(waveIndex) // Endless bosses and classic mode finales are never double battles
      || this.gameMode.isEndlessBoss(waveIndex)
      || battleType === BattleType.MYSTERY_ENCOUNTER // MEs are never double battles
    ) {
      return false;
    }

    // Co-op (#633) AND the Doubles Only challenge (#8): every regular battle (wild
    // OR trainer) is a DOUBLE. For co-op so each of the two players always has an
    // active Pokemon to control; for the challenge so "Doubles" actually means
    // doubles everywhere (it used to force only TRAINER battles, leaving wild +
    // event waves single - reported "event won't allow doubles"). The finale /
    // endless boss / ME edges above already returned single, so those stay single
    // (matches co-op). Lures (which only boost the double-battle CHANCE) are inert
    // here, so they're also stripped from the reward pool for both - see
    // `getErRewardPoolBlocklist` / the lure filter in modifier-type.
    // Triples Only forces every regular battle to reach the force point too; resolveBattleFormat
    // then UPGRADES that forced-double to the 3-wide triple format (the `double` flag is transient
    // - Battle derives the real `double` from the arrangement, which is false for a triple).
    if (
      this.gameMode.isCoop
      || this.gameMode.hasChallenge(Challenges.DOUBLES_ONLY)
      || this.gameMode.hasChallenge(Challenges.TRIPLES_ONLY)
    ) {
      return true;
    }

    if (forcedDouble != null) {
      return forcedDouble;
    }

    // Standard wild battle chance
    // TODO: Rework the calcs here - this is weird
    if (battleType === BattleType.WILD) {
      // ER biome identity (#439 §3): Grass/Tall Grass double the WILD double-battle
      // odds. getDoubleBattleChance returns a 1-in-N rarity, so we shrink N.
      let doubleChance = this.getDoubleBattleChance(waveIndex);
      const mult = getErBiomeRule(this.arena.biomeId)?.doubleBattleMult;
      if (mult && mult > 1) {
        doubleChance = Math.max(1, Math.round(doubleChance / mult));
      }
      return randSeedInt(doubleChance) === 0;
    }
    return trainer?.variant === TrainerVariant.DOUBLE;
  }

  /**
   * Check the double battle override for the current wave.
   * @param waveIndex - The wave number of the newly generated wave
   * @returns Whether the wave should be forced into being a double battle.
   * Returns `undefined` if the override is `null`.
   */
  private doCheckDoubleOverride(waveIndex: number): boolean | undefined {
    switch (Overrides.BATTLE_STYLE_OVERRIDE) {
      case "double":
        return true;
      case "single":
        return false;
      case "even-doubles":
        return waveIndex % 2 === 0;
      case "odd-doubles":
        return waveIndex % 2 === 1;
      case "triple":
        // A triple is NOT a legacy double - the format is resolved separately in
        // resolveBattleFormat. Report "not double" so binary-only code stays correct.
        return false;
      default:
        Overrides.BATTLE_STYLE_OVERRIDE satisfies null;
        return;
    }
  }

  /**
   * Resolve the full multi-format {@linkcode BattleFormat} for the new battle. This is the
   * SINGLE gated entry point for >2-wide formats: it only produces a non-binary format
   * (triple+) when explicitly requested (dev/headless override today; a player-facing
   * trigger later). Otherwise it returns the legacy single/double derived from `double`,
   * so production stays provably single/double.
   * @param props - The constructed new-battle props (battle type / wave / trainer).
   * @param double - The already-resolved legacy double flag.
   */
  private resolveBattleFormat(props: NewBattleConstructedProps, double: boolean): BattleFormat {
    // Showdown VERSUS: the negotiated field-width format is authoritative (checked FIRST so it never
    // collides with the ER triples roll or a stale challenge flag). A doubles match -> DOUBLE_FORMAT,
    // triples -> TRIPLE_FORMAT, singles -> SINGLE_FORMAT (via legacyFormat with double=false). Only the
    // HOST reaches here (guest boots from the snapshot); guarded on isShowdown.
    if (this.gameMode.isShowdown) {
      const showdownFormat = getShowdownBattleFormat();
      if (showdownFormat != null) {
        return showdownFormat === "triples" ? TRIPLE_FORMAT : legacyFormat(showdownFormat === "doubles");
      }
    }

    if (
      props.battleType === BattleType.WILD
      && props.waveIndex === 1
      && !this.gameMode.isCoop
      && props.format == null
      && Overrides.BATTLE_STYLE_OVERRIDE == null
      && !this.gameMode.hasChallenge(Challenges.DOUBLES_ONLY)
      && !this.gameMode.hasChallenge(Challenges.TRIPLES_ONLY)
    ) {
      return SINGLE_FORMAT;
    }

    // Two-player co-op owns exactly the legacy binary topology. Resolve this before
    // Triples Only, the developer override, and the natural ER roll so a challenge
    // imported from another mode (or a diagnostic override left enabled) cannot create
    // a third control seat that the current two-seat authority graph cannot own. Keep
    // the already-resolved binary width: ordinary co-op battles remain doubles while
    // intentional single-only boundaries remain singles. Showdown is handled above and
    // retains its independently negotiated singles/doubles/triples format.
    if (this.gameMode.isCoop) {
      return legacyFormat(double);
    }

    // A resumed battle keeps the exact layout that was live when it was saved.
    // Re-rolling here can turn a natural double/triple into a single, strand field
    // occupants, and leave the restored turn with no valid progression path.
    if (props.format != null) {
      return props.format;
    }

    if (
      hasErEndlessRift("format-roulette")
      && (props.battleType === BattleType.WILD || props.battleType === BattleType.TRAINER)
      && !isErEndlessRaidWave(props.waveIndex)
    ) {
      let roll = 0;
      this.executeWithSeedOffset(
        () => {
          roll = randSeedInt(100);
        },
        props.waveIndex,
        "er-endless-format-roulette",
      );
      const requestedWidth = roll < 35 ? 1 : roll < 75 ? 2 : 3;
      const playerWidth = Math.max(1, Math.min(3, this.getPokemonAllowedInBattle().length));
      const trainerWidth = props.trainer == null ? 3 : Math.max(1, Math.min(3, props.trainer.getPartyTemplate().size));
      const width = Math.min(requestedWidth, playerWidth, trainerWidth);
      return width === 3 ? TRIPLE_FORMAT : width === 2 ? DOUBLE_FORMAT : SINGLE_FORMAT;
    }

    // Triples Only is a direct format invariant for regular battles. Do not make it
    // depend on the intermediate legacy `double` flag: later encounter adapters can
    // legitimately recompute that boolean, and coupling the challenge to it caused a
    // wave-transition triple to collapse to 1v1. Explicit dev overrides remain authoritative.
    if (
      Overrides.BATTLE_STYLE_OVERRIDE === "triple"
      || (Overrides.BATTLE_STYLE_OVERRIDE == null
        && this.gameMode.hasChallenge(Challenges.TRIPLES_ONLY)
        && (props.battleType === BattleType.WILD || props.battleType === BattleType.TRAINER)
        && !this.gameMode.isWaveFinal(props.waveIndex)
        && !this.gameMode.isEndlessBoss(props.waveIndex))
    ) {
      return TRIPLE_FORMAT;
    }
    // ER TRIPLES roll (maintainer: ~5% of wild/trainer battles, ~20% of ghost battles). Rolled
    // AFTER the double logic but taking PRECEDENCE over it: an eligible battle that wins the
    // seeded roll upgrades to the 3-wide format regardless of the double result (Battle re-derives
    // double=false from the arrangement). The roll draws from an ISOLATED seed sub-stream, so a
    // wave that does NOT become a triple stays byte-identical to before this feature.
    if (this.rollTripleBattle(props)) {
      return TRIPLE_FORMAT;
    }
    return legacyFormat(double);
  }

  /**
   * ER TRIPLES roll: decide whether an eligible new battle should be upgraded to a 3-wide triple.
   * Deterministic per run. Natural battles use a bounded cadence instead of independent rolls,
   * preventing several nominally 5% triples from clustering into the same short stretch.
   *
   * Rate: 1-in-{@linkcode TRIPLE_BATTLE_GHOST_RARITY} (~20%) for a ghost battle with a full
   * (>=3-mon) roster, otherwise 1-in-{@linkcode TRIPLE_BATTLE_RARITY} (~5%) for a wild/trainer
   * battle. Honors the same exclusions the double roll does plus the challenge/co-op constraints:
   * - only natural WILD / TRAINER battles (MEs, finales, endless bosses stay single);
   * - never when a dev battle-style override is set (it is authoritative);
   * - never in co-op (kept at current behavior - flagged), Doubles Only (no surprise triples), or
   *   Triples Only (already forced to triple upstream);
   * - needs >= 3 able player mons to field a full triple (mirrors the party-fill the double path
   *   relies on);
   * - a ghost with a < 3-mon roster falls back gracefully (cannot field a 3-wide ghost side).
   * @param props - The constructed new-battle props.
   */
  private rollTripleBattle(props: NewBattleConstructedProps): boolean {
    const { battleType, waveIndex, trainer } = props;
    // Only natural wild / trainer battles are eligible.
    if (battleType !== BattleType.WILD && battleType !== BattleType.TRAINER) {
      return false;
    }
    if (battleType === BattleType.WILD && waveIndex === 1 && !this.gameMode.isCoop) {
      return false;
    }
    // Authoritative / challenge / co-op paths must never be surprised into a triple.
    if (
      Overrides.BATTLE_STYLE_OVERRIDE != null
      || this.gameMode.isCoop
      || this.gameMode.hasChallenge(Challenges.DOUBLES_ONLY)
      || this.gameMode.hasChallenge(Challenges.TRIPLES_ONLY)
      || this.gameMode.isWaveFinal(waveIndex)
      || this.gameMode.isEndlessBoss(waveIndex)
    ) {
      return false;
    }
    // Need three able player mons to field a full triple.
    if (this.getPokemonAllowedInBattle().length < 3) {
      return false;
    }
    // Ghost battle? (an uploaded roster fielded as a trainer.) 20% for a full (>=3) roster; a
    // shorter roster can't fill a 3-wide side, so it falls back to a normal (non-triple) battle.
    const ghost = trainer != null && hasErGhostOverride(trainer);
    if (ghost) {
      const roster = trainer == null ? null : getErGhostSnapshotSpecies(trainer);
      if (roster == null || roster.length < 3) {
        return false;
      }
    }
    const hasTripleLure =
      !ghost
      && (this.getModifiers(TripleBattleChanceBoosterModifier).length > 0
        || this.getModifiers(PermanentTripleBattleBoosterModifier).length > 0);
    const oneInN = ghost ? TRIPLE_BATTLE_GHOST_RARITY : hasTripleLure ? 20 : TRIPLE_BATTLE_RARITY;

    // Scheduled ghosts are indexed by their position in the ghost gauntlet, not by raw wave
    // number. This keeps 20% meaningful even where the endgame schedule has adjacent waves.
    // Ghost Trainers challenge encounters do not have a stable precomputed encounter index, so
    // they retain the isolated per-wave 1-in-5 roll below.
    const scheduledGhostIndex = ghost ? ghostWavesForCurrentRun().indexOf(waveIndex) : -1;
    if (ghost && scheduledGhostIndex < 0) {
      let challengeGhostWin = false;
      this.executeWithSeedOffset(
        () => {
          challengeGhostWin = randSeedInt(oneInN) === 0;
        },
        TRIPLE_ROLL_SEED_OFFSET,
        this.waveSeed,
      );
      return challengeGhostWin;
    }

    // Pick one seeded phase for the whole run, then admit exactly one slot in each N-slot
    // cadence. Ordinary encounters therefore remain 5% across players/runs but can no longer
    // produce adjacent or bursty triple candidates. A scripted/finale/ineligible slot can only
    // reduce the realized rate; it cannot move or duplicate the candidate.
    const cadenceIndex = scheduledGhostIndex >= 0 ? scheduledGhostIndex : waveIndex;
    let phase = 0;
    this.executeWithSeedOffset(
      () => {
        phase = randSeedInt(oneInN);
      },
      TRIPLE_ROLL_SEED_OFFSET + (ghost ? 1 : 0),
    );
    return (((cadenceIndex - phase) % oneInN) + oneInN) % oneInN === 0;
  }

  // TODO: Split this up and move it to a "post battle phase"
  private doPostBattleCleanup(lastBattle: Battle, maxExpLevel: number): void {
    // ER: a guardian fight's temporary challenge tokens (er-fight-tokens) MUST NOT
    // outlive that fight - strip them the moment any battle ends so they can never
    // leak into a normal wave. No-op outside the World Map gate.
    const authoritativeGuest = isCoopAuthoritativeGuest();
    if (!authoritativeGuest) {
      clearErFightTokens();
    }
    // The committed V2 permit is the mechanical truth for a co-op map transition. The mutable ER structure
    // probe can be overwritten by retained state ordering before this post-battle pass (god-a wave 110),
    // incorrectly classifying the destination as an ordinary encounter. Besides skipping the biome intro,
    // that also skips recalls and battle/wave reset mechanics and leaves the one-shot permit alive forever.
    // Admit only the host's exact adjacent, fully prepared transition; every other mode keeps the local rule.
    const controller = getCoopController();
    const biomePermit = getCoopBiomeTransitionTailPermit();
    const committedCoopBiomeTransition =
      controller?.role === "host"
      && controller.netcodeMode === "authoritative"
      && biomePermit != null
      && biomePermit.sessionEpoch === controller.sessionEpoch
      && biomePermit.switchAdopted
      && biomePermit.historyRecorded
      && biomePermit.switchPrepared
      && !biomePermit.encounterAdopted
      && biomePermit.wave === lastBattle.waveIndex
      && biomePermit.nextWave === this.currentBattle.waveIndex
      && biomePermit.nextWave === biomePermit.wave + 1
      && biomePermit.destinationBiomeId === this.arena.biomeId;
    const isNewBiome = committedCoopBiomeTransition || this.isNewBiome(lastBattle);
    if (authoritativeGuest) {
      // The retained wave/enemy carriers own every shared post-battle mutation on an authoritative
      // renderer. Never even construct ReturnPhase or LevelCapPhase here: their factory calls are
      // mutating leaks that the renderer gate can only catch after the wrong local tail was derived.
      // The next encounter's presentation-only path materializes the adopted field, while the host
      // snapshot supplies heals, resets, forms, Pokerus, relics, and level-cap state.
      for (const enemyPokemon of this.getEnemyParty()) {
        enemyPokemon.destroy();
      }
      if (!isNewBiome) {
        // Background variants are presentation-only and still follow the adopted wave clock.
        this.arena.updateBgForTimeOfDay();
      }
      if (!this.gameMode.hasRandomBiomes && !isNewBiome) {
        this.phaseManager.pushNew("NextEncounterPhase");
      } else {
        this.phaseManager.pushNew("NewBiomeEncounterPhase");
      }
      return;
    }
    /** Whether to reset and recall pokemon */
    const resetArenaState =
      isNewBiome
      || [BattleType.TRAINER, BattleType.MYSTERY_ENCOUNTER].includes(this.currentBattle.battleType)
      || this.currentBattle.isClassicFinalBoss;

    for (const enemyPokemon of this.getEnemyParty()) {
      enemyPokemon.destroy();
    }

    this.trySpreadPokerus();
    if (!isNewBiome && this.currentBattle.waveIndex % 10 === 5) {
      this.arena.updatePoolsForTimeOfDay();
    }
    // Swap the background art when the time-of-day bucket changes mid-biome
    // (variant biomes only; cheap no-op otherwise). New biomes are handled by init().
    if (!isNewBiome) {
      this.arena.updateBgForTimeOfDay();
    }

    // Recall EVERY combatant the PREVIOUS battle had on the field - its full player-side
    // capacity - so a wider format collapsing to a narrower one recalls all leads. The old
    // `1 + Number(lastBattle.double)` was doubles-era arithmetic: a TRIPLE carries
    // `double === false`, so it yielded 1 and left the triple's slots 1 and 2 on the field,
    // their back sprites + info bars lingering into the next battle's intro (report #2 -
    // "after trainer battles the sprites don't move away"). `getBattlerCount()` is the old
    // arrangement's player capacity (1 / 2 / 3), so single/double stay byte-identical.
    const playerField = this.getPlayerParty().slice(0, lastBattle.getBattlerCount());
    this.arena.positionalTagManager.clearBattleTags();
    if (resetArenaState) {
      this.arena.resetArenaEffects();

      playerField.forEach((pokemon, index) => {
        pokemon.lapseTag(BattlerTagType.COMMANDED);
        if (pokemon.isOnField()) {
          this.phaseManager.pushNew("ReturnPhase", index);
        }
      });

      for (const pokemon of this.getPlayerParty()) {
        pokemon.resetBattleAndWaveData();
        pokemon.resetTera();
        applyAbAttrs("PostBattleInitAbAttr", { pokemon });
        // Terapagos resets tera on each fight
        if (pokemon.hasSpecies(SpeciesId.TERAPAGOS)) {
          this.arena.playerTerasUsed = 0;
        }
      }

      if (!this.trainer.visible) {
        this.phaseManager.pushNew("ShowTrainerPhase");
      }
    }

    for (const pokemon of this.getPlayerParty()) {
      this.triggerPokemonFormChange(pokemon, SpeciesFormChangeTimeOfDayTrigger);
    }

    if (!this.gameMode.hasRandomBiomes && !isNewBiome) {
      this.phaseManager.pushNew("NextEncounterPhase");
    } else {
      this.phaseManager.pushNew("NewBiomeEncounterPhase");

      const newMaxExpLevel = this.getMaxExpLevel();
      if (newMaxExpLevel > maxExpLevel) {
        this.phaseManager.pushNew("LevelCapPhase");
      }
    }
  }

  newArena(biome: BiomeId, playerFaints = 0, restoring = false): Arena {
    this.arena = new Arena(biome, playerFaints);
    // ER relics (#439): clear the per-biome relic flags (Morale Banner faint-free,
    // Second Wind / Anchor once-per-biome charges, Scrap Magnet wave-roll cache)
    // on every biome entry.
    resetErRelicBiomeState();
    // Item Studio: refill custom items/Passive Relics whose charges reset every biome.
    onCustomItemBiomeChange();
    // ER: clear per-battle relic counters (Cursed Idol / Pharaoh's Ankh) for a
    // genuinely new biome/run, so a fresh battle re-arms them. NOT on a reload
    // (restoring=true) - there the in-progress counters were just restored from
    // the save and must survive so the effect doesn't re-fire on Continue.
    if (!restoring) {
      resetErRelicBattleState();
    }
    // ER: belt-and-braces - never carry guardian challenge tokens across a biome.
    clearErFightTokens();

    // ER (#486): roll the FIRST biome's variable length here, at the genuine run
    // start (no battle exists yet). Biome-to-biome TRANSITIONS roll in
    // SwitchBiomePhase with the correct next start wave, so this is gated to the
    // run-start case (currentBattle null) to avoid a double roll on switches.
    //
    // ER (#504 fix): a SAVE LOAD also reaches here with currentBattle still null
    // (game-data.ts calls newArena BEFORE newBattle). The biome structure was
    // already restored from the save by then, so re-rolling here would clobber the
    // restored start wave back to 1 - making wavesSinceEnteredBiome huge and the
    // biome NOTORIETY over-level pin to its max forever (enemies +25 levels for the
    // rest of the run). The `restoring` flag suppresses the roll on the load path.
    if (erBiomeRoutingActive() && !this.currentBattle && !restoring) {
      erRollBiomeLength(biome, 1, this.seed);
      // ER (#486): also roll this STARTING biome's onward routes now, so the World
      // Map can show "where you can go next" from the very first biome (biome-to-
      // biome transitions roll theirs in SwitchBiomePhase). SelectBiomePhase reuses
      // this same pending set at the transition, so this is not a double roll.
      setErPendingNodes(rollErNextBiomeNodes(biome, getErPrevBiome()));
    }
    // ER (#486): log the biome to the run's journey chain (the World Map history).
    // Skips the save-load path (`restoring`), which restores history from the save.
    if (erBiomeRoutingActive() && !restoring) {
      recordErBiomeVisited(biome);
    }
    this.eventTarget.dispatchEvent(new NewArenaEvent());

    this.arenaBg.pipelineData = {
      terrainColorRatio: this.arena.bgTerrainColorRatioForBiome,
      // Arena.init updates this after selecting the visit's background scene.
      ignoreTimeTint: this.arena.getBgIgnoreTimeTint(),
    };

    return this.arena;
  }

  updateFieldScale(): Promise<void> {
    return new Promise(resolve => {
      const fieldScale =
        Math.floor(
          Math.pow(
            1
              / this.getField(true)
                .map(p => p.getSpriteScale())
                .reduce((highestScale: number, scale: number) => (highestScale = Math.max(scale, highestScale)), 0),
            0.7,
          ) * 40,
        ) / 40;
      this.setFieldScale(fieldScale).then(() => resolve());
    });
  }

  setFieldScale(scale: number, instant = false): Promise<void> {
    return new Promise(resolve => {
      scale *= 6;
      if (this.field.scale === scale) {
        return resolve();
      }

      const defaultWidth = this.arenaBg.width * 6;
      const defaultHeight = 132 * 6;
      const scaledWidth = this.arenaBg.width * scale;
      const scaledHeight = 132 * scale;

      this.tweens.add({
        targets: this.field,
        scale,
        x: (defaultWidth - scaledWidth) / 2,
        y: defaultHeight - scaledHeight,
        duration: instant ? 0 : fixedInt(Math.abs(this.field.scale - scale) * 200),
        ease: "Sine.easeInOut",
        onComplete: () => resolve(),
      });
    });
  }

  // TODO: break this up
  /**
   * Pick a random form index for `species`, EXCLUDING battle-only forms (Mega /
   * Mega-X/Y / regional-mega / Primal / G-Max). Elite Redux appends Mega forms
   * to some multi-form species (e.g. Oricorio), so a blind
   * `randSeedInt(forms.length)` could otherwise hatch or spawn a battle-only
   * form. Falls back to the full range only if every form is battle-only.
   */
  public getRandomObtainableFormIndex(species: PokemonSpecies): number {
    const obtainable: number[] = [];
    for (let i = 0; i < species.forms.length; i++) {
      const key = species.forms[i]?.formKey ?? "";
      // isUnobtainable covers ER-injected battle-only forms whose keys the
      // regex can't know about (e.g. Unown "revelation", which otherwise
      // hatched from eggs as a resting form).
      if (
        !species.forms[i]?.isUnobtainable
        && !isErLockedForm(species.speciesId, key)
        && !/(?:^|-)(mega|primal|gmax|gigantamax|eternamax|ultra)(?:-|$)/i.test(key)
      ) {
        obtainable.push(i);
      }
    }
    return obtainable.length > 0
      ? obtainable[randSeedInt(obtainable.length)]
      : randSeedInt(Math.max(1, species.forms.length));
  }

  public getSpeciesFormIndex(species: PokemonSpecies, gender?: Gender, nature?: Nature, ignoreArena = false): number {
    if (species.forms == null) {
      console.warn(`Form data missing for ${species.name}!\n`, species);
      return 0;
    }
    if (species.forms.length === 0) {
      return 0;
    }

    const isEggPhase =
      this.phaseManager.getCurrentPhase().is("EggLapsePhase")
      || this.phaseManager.getCurrentPhase().is("EggHatchPhase");

    const isTrainerBattle = this.currentBattle?.battleType === BattleType.TRAINER;

    // Give trainers with specialty types an appropriately-typed form for Wormadam, Rotom, Arceus, Oricorio, Silvally, or Paldean Tauros.
    if (!isEggPhase && isTrainerBattle && this.currentBattle.trainer?.config.hasSpecialtyType()) {
      if (species.speciesId === SpeciesId.WORMADAM) {
        switch (this.currentBattle.trainer.config.specialtyType) {
          case PokemonType.GROUND:
            return 1; // Sandy Cloak
          case PokemonType.STEEL:
            return 2; // Trash Cloak
          case PokemonType.GRASS:
            return 0; // Plant Cloak
        }
      }
      if (species.speciesId === SpeciesId.ROTOM) {
        switch (this.currentBattle.trainer.config.specialtyType) {
          case PokemonType.FLYING:
            return 4; // Fan Rotom
          case PokemonType.GHOST:
            return 0; // Lightbulb Rotom
          case PokemonType.FIRE:
            return 1; // Heat Rotom
          case PokemonType.WATER:
            return 2; // Wash Rotom
          case PokemonType.GRASS:
            return 5; // Mow Rotom
          case PokemonType.ICE:
            return 3; // Frost Rotom
        }
      }
      if (species.speciesId === SpeciesId.ORICORIO) {
        switch (this.currentBattle.trainer.config.specialtyType) {
          case PokemonType.GHOST:
            return 3; // Sensu Style
          case PokemonType.FIRE:
            return 0; // Baile Style
          case PokemonType.ELECTRIC:
            return 1; // Pom-Pom Style
          case PokemonType.PSYCHIC:
            return 2; // Pa'u Style
        }
      }
      if (species.speciesId === SpeciesId.PALDEA_TAUROS) {
        switch (this.currentBattle.trainer.config.specialtyType) {
          case PokemonType.FIRE:
            return 1; // Blaze Breed
          case PokemonType.WATER:
            return 2; // Aqua Breed
        }
      }
      if (species.speciesId === SpeciesId.SILVALLY || species.speciesId === SpeciesId.ARCEUS) {
        // Would probably never happen, but might as well
        return this.currentBattle.trainer.config.specialtyType;
      }
    }

    switch (species.speciesId) {
      case SpeciesId.UNOWN:
      case SpeciesId.SHELLOS:
      case SpeciesId.GASTRODON:
      case SpeciesId.ROTOM:
      case SpeciesId.BASCULIN:
      case SpeciesId.DEERLING:
      case SpeciesId.SAWSBUCK:
      case SpeciesId.SCATTERBUG:
      case SpeciesId.SPEWPA:
      case SpeciesId.VIVILLON:
      case SpeciesId.FLABEBE:
      case SpeciesId.FLOETTE:
      case SpeciesId.FLORGES:
      case SpeciesId.FURFROU:
      case SpeciesId.PUMPKABOO:
      case SpeciesId.GOURGEIST:
      case SpeciesId.ORICORIO:
      case SpeciesId.MAGEARNA:
      case SpeciesId.ZARUDE:
      case SpeciesId.SQUAWKABILLY:
      case SpeciesId.TATSUGIRI:
      case SpeciesId.PALDEA_TAUROS:
        return this.getRandomObtainableFormIndex(species);
      case SpeciesId.SINISTEA:
      case SpeciesId.POLTEAGEIST:
      case SpeciesId.MAUSHOLD:
      case SpeciesId.DUDUNSPARCE:
      case SpeciesId.POLTCHAGEIST:
      case SpeciesId.SINISTCHA:
        return randSeedInt(16) ? 0 : 1;
      case SpeciesId.PICHU:
        return randSeedInt(8) ? 0 : 1;
      case SpeciesId.PIKACHU:
        if (isTrainerBattle && this.currentBattle?.waveIndex < 30) {
          return 0; // Ban Cosplay and Partner Pika from Trainers before wave 30
        }
        return randSeedInt(8);
      case SpeciesId.EEVEE:
        if (isTrainerBattle && this.currentBattle?.waveIndex < 30 && !isEggPhase) {
          return 0; // No Partner Eevee for Wave 12 Preschoolers
        }
        return randSeedInt(2);
      case SpeciesId.FROAKIE:
      case SpeciesId.FROGADIER:
      case SpeciesId.GRENINJA:
        if (isTrainerBattle && !isEggPhase) {
          return 0; // Don't give trainers Battle Bond Greninja, Froakie or Frogadier
        }
        return randSeedInt(2);
      case SpeciesId.URSHIFU:
        return randSeedInt(2);
      case SpeciesId.ZYGARDE:
        return randSeedInt(4);
      case SpeciesId.MINIOR:
        return randSeedInt(7);
      case SpeciesId.ALCREMIE:
        return randSeedInt(9);
      case SpeciesId.MEOWSTIC:
      case SpeciesId.INDEEDEE:
      case SpeciesId.BASCULEGION:
      case SpeciesId.OINKOLOGNE:
        return gender === Gender.FEMALE ? 1 : 0;
      case SpeciesId.TOXTRICITY: {
        const lowkeyNatures: readonly Nature[] = [
          Nature.LONELY,
          Nature.BOLD,
          Nature.RELAXED,
          Nature.TIMID,
          Nature.SERIOUS,
          Nature.MODEST,
          Nature.MILD,
          Nature.QUIET,
          Nature.BASHFUL,
          Nature.CALM,
          Nature.GENTLE,
          Nature.CAREFUL,
        ];
        if (nature !== undefined && lowkeyNatures.includes(nature)) {
          return 1;
        }
        return 0;
      }
      case SpeciesId.GIMMIGHOUL:
        // In game modes with MEs (currently Classic only),
        // chest form Gimmighoul is only allowed to appear in the Mysterious Chest Encounter
        if (this.gameMode.hasMysteryEncounters && !isEggPhase) {
          return 1; // Wandering form
        }
        return this.getRandomObtainableFormIndex(species);
      case SpeciesId.BURMY:
      case SpeciesId.WORMADAM:
        if (ignoreArena) {
          return this.getRandomObtainableFormIndex(species);
        }
        switch (this.arena.biomeId) {
          case BiomeId.BEACH:
            return 1;
          case BiomeId.SLUM:
            return 2;
        }
        return 0;
      case SpeciesId.LYCANROC:
        if (ignoreArena) {
          return this.getRandomObtainableFormIndex(species);
        }
        switch (this.arena.getTimeOfDay()) {
          case TimeOfDay.DAWN:
          case TimeOfDay.DAY:
            return 0;
          case TimeOfDay.DUSK:
            return 2;
          case TimeOfDay.NIGHT:
            return 1;
        }
        return 0;
    }

    // ER: give wild/enemy spawns a chance at their "Redux" form. Un-special-cased
    // species always returned the base form (index 0), so Redux forms essentially
    // never appeared in the wild — this makes them slightly more common. Excludes
    // the player side (ignoreArena) and egg hatches (eggs hand out base-form
    // customs by design). 1-in-REDUX_FORM_SPAWN_ODDS per eligible spawn.
    // ER (#421): ELITE/HELL ONLY. Redux forms are full ER customs (custom
    // abilities/innates, kits, types, sometimes stats) - Ace/Youngster are
    // pure vanilla (#345) and must never roll them.
    // ER biome identity (#439 §3): the ISLAND is "exotic imports" - it sharply
    // boosts the Redux-form spawn rate (1-in-3 vs the usual 1-in-8). Still
    // Elite/Hell only, never on Ace/Youngster.
    const REDUX_FORM_SPAWN_ODDS = getErBiomeRule(this.arena.biomeId)?.reduxFormBoost ? 3 : 8;
    if (!isEggPhase && !ignoreArena && !isErVanillaDifficulty()) {
      const reduxFormIndex = species.forms.findIndex(f => f.formKey === "redux");
      if (reduxFormIndex > 0 && !randSeedInt(REDUX_FORM_SPAWN_ODDS)) {
        return reduxFormIndex;
      }
    }

    return 0;
  }

  private getGeneratedOffsetGym(): boolean {
    let ret = false;
    this.executeWithSeedOffset(
      () => {
        ret = !randSeedInt(2);
      },
      0,
      this.seed.toString(),
    );
    return ret;
  }

  private getGeneratedWaveCycleOffset(): number {
    let ret = 0;
    this.executeWithSeedOffset(
      () => {
        ret = randSeedInt(8) * 5;
      },
      0,
      this.seed.toString(),
    );
    return ret;
  }

  getEncounterBossSegments(waveIndex: number, level: number, species?: PokemonSpecies, forceBoss = false): number {
    if (Overrides.ENEMY_HEALTH_SEGMENTS_OVERRIDE > 1) {
      return Overrides.ENEMY_HEALTH_SEGMENTS_OVERRIDE;
    }
    if (Overrides.ENEMY_HEALTH_SEGMENTS_OVERRIDE === 1) {
      // The rest of the code expects to be returned 0 and not 1 if the enemy is not a boss
      return 0;
    }

    const isEndlessRaid = isErEndlessContinuationActive() && isErEndlessRaidWave(waveIndex);

    if (this.gameMode.isDaily && this.gameMode.isWaveFinal(waveIndex)) {
      if (this.gameMode.dailyConfig?.boss?.segments != null) {
        return this.gameMode.dailyConfig.boss.segments;
      }
      return 5;
    }

    let isBoss: boolean | undefined;
    const mysteryGauntletBoss = erGauntletActive() && erGauntletWaveKind(waveIndex) === "boss";
    if (
      forceBoss
      || isEndlessRaid
      || mysteryGauntletBoss
      || (species && (species.subLegendary || species.legendary || species.mythical))
    ) {
      isBoss = true;
    } else {
      // ER (#504): biome NOTORIETY ramps the wild-boss RATE the longer the player
      // over-stays a biome (every ~3 waves -> ~2 -> every wave). Additive to the
      // vanilla every-10 cadence and LOCAL to the biome (overstay is a pure
      // function of the per-biome start wave, which resets on biome entry), so the
      // global curve resumes exactly after leaving. Gated to the World Map run.
      const notorietyBossPct = erBiomeRoutingActive() ? erNotorietyBossChancePct(waveIndex) : 0;
      // ER (biome composition): a flat per-biome boss % (boss-heavy Volcano/Abyss,
      // +25% in caves/ruins/etc.) ADDS on top of the notoriety overstay %. The
      // Wasteland is an every-(wild-)wave boss gauntlet. Trainer waves are exempt -
      // only wild/ME-spawned mons get the every-wave treatment.
      const biomeId = this.arena.biomeId;
      const isTrainerWave = this.currentBattle?.battleType === BattleType.TRAINER;
      const biomeBossPct = erBiomeBossChancePct(biomeId);
      const everyWaveBoss = !isTrainerWave && erBiomeBossEveryWave(biomeId);
      const totalBossPct = biomeBossPct + notorietyBossPct;
      this.executeWithSeedOffset(() => {
        isBoss =
          everyWaveBoss
          || this.gameMode.isBoss(waveIndex)
          || (totalBossPct > 0 && randSeedInt(100) < totalBossPct)
          || (this.gameMode.hasRandomBosses
            && randSeedInt(100) < Math.min(Math.max(Math.ceil((waveIndex - 250) / 50), 0) * 2, 30));
      }, waveIndex << 2);
    }
    if (!isBoss) {
      return 0;
    }

    // Wasteland-style every-wave boss: force the bar count to its [min, max]
    // toss-up (a short, brutal loot gauntlet) rather than the level/BST math.
    const forcedBars = erBiomeForcedBossBars(this.arena.biomeId);
    if (
      forcedBars
      && erBiomeBossEveryWave(this.arena.biomeId)
      && this.currentBattle?.battleType !== BattleType.TRAINER
    ) {
      const [minBars, maxBars] = forcedBars;
      let bars = minBars;
      this.executeWithSeedOffset(() => {
        bars = minBars + randSeedInt(Math.max(1, maxBars - minBars + 1));
      }, waveIndex << 3);
      return isEndlessRaid ? getErEndlessRaidBossSegments(bars) : bars;
    }

    let ret = 2;

    if (level >= 100) {
      ret++;
    }
    if (species && species.baseTotal >= 670) {
      ret++;
    }
    ret += Math.floor(waveIndex / 250);

    return isEndlessRaid ? getErEndlessRaidBossSegments(ret) : ret;
  }

  trySpreadPokerus(): void {
    const party = this.getPlayerParty();
    const infectedIndexes: number[] = [];
    const spread = (index: number, spreadTo: number) => {
      const partyMember = party[index + spreadTo];
      if (!partyMember.pokerus && !randSeedInt(10)) {
        partyMember.pokerus = true;
        infectedIndexes.push(index + spreadTo);
      }
    };
    party.forEach((pokemon, p) => {
      if (!pokemon.pokerus || infectedIndexes.indexOf(p) > -1) {
        return;
      }

      this.executeWithSeedOffset(
        () => {
          if (p) {
            spread(p, -1);
          }
          if (p < party.length - 1) {
            spread(p, 1);
          }
        },
        this.currentBattle.waveIndex + (p << 8),
      );
    });
  }

  // TODO: Refactor this and other RNG functions - these dearly need help
  resetSeed(waveIndex?: number): void {
    const wave = waveIndex ?? this.currentBattle?.waveIndex ?? 0;
    this.waveSeed = shiftCharCodes(this.seed, wave);
    Phaser.Math.RND.sow([this.waveSeed]);
    console.log("Wave Seed:", this.waveSeed, wave);
  }

  executeWithSeedOffset(func: () => void, offset: number, seedOverride?: string): void {
    if (!func) {
      return;
    }
    const tempRngOffset = this.rngOffset;
    const tempRngSeedOverride = this.rngSeedOverride;
    const state = Phaser.Math.RND.state();
    Phaser.Math.RND.sow([shiftCharCodes(seedOverride || this.seed, offset)]);
    this.rngOffset = offset;
    this.rngSeedOverride = seedOverride || "";
    try {
      func();
    } finally {
      Phaser.Math.RND.state(state);
      this.rngOffset = tempRngOffset;
      this.rngSeedOverride = tempRngSeedOverride;
    }
  }

  addFieldSprite(
    x: number,
    y: number,
    texture: string | Phaser.Textures.Texture,
    frame?: string | number,
    terrainColorRatio = 0,
  ): Phaser.GameObjects.Sprite {
    const ret = this.add //
      .sprite(x, y, texture, frame)
      .setPipeline(this.fieldSpritePipeline);
    if (terrainColorRatio) {
      ret.pipelineData["terrainColorRatio"] = terrainColorRatio;
    }

    return ret;
  }

  addPokemonSprite(
    pokemon: Pokemon,
    x: number,
    y: number,
    texture: string | Phaser.Textures.Texture,
    frame?: string | number,
    hasShadow = false,
    ignoreOverride = false,
  ): Phaser.GameObjects.Sprite {
    const ret = this.addFieldSprite(x, y, texture, frame);
    this.initPokemonSprite(ret, pokemon, hasShadow, ignoreOverride);
    return ret;
  }

  initPokemonSprite(
    sprite: Phaser.GameObjects.Sprite,
    pokemon?: Pokemon,
    hasShadow = false,
    ignoreOverride = false,
  ): Phaser.GameObjects.Sprite {
    sprite.setPipeline(this.spritePipeline, {
      tone: [0.0, 0.0, 0.0, 0.0],
      hasShadow,
      ignoreOverride,
      teraColor: pokemon ? getTypeRgb(pokemon.getTeraType()) : undefined,
      isTerastallized: pokemon ? pokemon.isTerastallized : false,
    });
    this.spriteSparkleHandler.add(sprite);
    return sprite;
  }

  moveBelowOverlay<T extends Phaser.GameObjects.GameObject>(gameObject: T) {
    this.fieldUI.moveBelow<any>(gameObject, this.fieldOverlay);
  }
  processInfoButton(pressed: boolean): void {
    this.arenaFlyout.toggleFlyout(pressed);
  }

  showFieldOverlay(duration: number): Promise<void> {
    return new Promise(resolve => {
      this.tweens.add({
        targets: this.fieldOverlay,
        alpha: 0.5,
        ease: "Sine.easeOut",
        duration,
        onComplete: () => resolve(),
      });
    });
  }

  hideFieldOverlay(duration: number): Promise<void> {
    return new Promise(resolve => {
      this.tweens.add({
        targets: this.fieldOverlay,
        alpha: 0,
        duration,
        ease: "Cubic.easeIn",
        onComplete: () => resolve(),
      });
    });
  }

  updateShopOverlayOpacity(value: number): void {
    this.shopOverlayOpacity = value;

    if (this.shopOverlayShown) {
      this.shopOverlay.setAlpha(this.shopOverlayOpacity);
    }
  }

  updateBattleTextBoxSize(value: number): void {
    this.battleTextBoxSize = value;
    this.ui?.applyBattleTextBoxSize();
    this.applyFieldOverlayHeight();
  }

  /** Field dim, shop and fog overlays end where the battle box starts (shorter box in Compact). */
  private applyFieldOverlayHeight(): void {
    const height = this.scaledCanvas.height - (this.battleTextBoxSize === 1 ? 36 : 48);
    for (const overlay of [
      this.fieldOverlay,
      this.shopOverlay,
      this.erFogOverlay,
      this.erCustomConditionWash,
      this.erCustomConditionOverlay,
    ]) {
      overlay?.setSize(this.scaledCanvas.width, height);
    }
  }

  showShopOverlay(duration: number): Promise<void> {
    this.shopOverlayShown = true;
    return playTween({
      targets: this.shopOverlay,
      alpha: this.shopOverlayOpacity,
      ease: "Sine.easeOut",
      duration,
    });
  }

  hideShopOverlay(duration: number): Promise<void> {
    this.shopOverlayShown = false;
    return playTween({
      targets: this.shopOverlay,
      alpha: 0,
      duration,
      ease: "Cubic.easeIn",
    });
  }

  showEnemyModifierBar(): void {
    this.enemyModifierBar.setVisible(true);
  }

  hideEnemyModifierBar(): void {
    this.enemyModifierBar.setVisible(false);
  }

  /** Read the wave number players can currently see without consulting mechanical battle state. */
  public getDisplayedBiomeWaveIndex(): number | null {
    if (!this.biomeWaveText.visible) {
      return null;
    }
    if (isErEndlessContinuationActive()) {
      return this.currentBattle?.waveIndex ?? null;
    }
    const match = / - ([0-9]+)$/u.exec(this.biomeWaveText.text);
    if (match == null) {
      return null;
    }
    const waveIndex = Number(match[1]);
    return Number.isSafeInteger(waveIndex) && waveIndex > 0 ? waveIndex : null;
  }

  updateBiomeWaveText(): void {
    // Defensive: this can be invoked mid-transition (e.g. session init before
    // the first battle is constructed) when `currentBattle` is momentarily null.
    if (!this.currentBattle) {
      return;
    }
    const isBoss = this.gameMode.isBoss(this.currentBattle.waveIndex);
    const biomeString: string = getBiomeName(this.arena.biomeId);
    this.fieldUI.moveAbove(this.biomeWaveText, this.luckText);
    const endless = isErEndlessContinuationActive();
    const heading = endless
      ? `${biomeString} - C${getErEndlessCycle(this.currentBattle.waveIndex)}:${getErEndlessCycleWave(this.currentBattle.waveIndex)}`
      : `${biomeString} - ${this.currentBattle.waveIndex}`;
    // Reward rates moved to the compact reward-rate panel; keep this to the heading.
    this.rewardRatePanel?.refreshFromGame();
    this.biomeWaveText
      .setText(heading)
      .setColor(isBoss ? "#f89890" : "#ffffff")
      .setShadowColor(isBoss ? "#984038" : "#636363")
      .setVisible(true);
  }

  updateMoneyText(forceVisible = true): void {
    if (this.money === undefined) {
      return;
    }
    const formattedMoney = formatMoney(this.moneyFormat, this.money);
    this.moneyText.setText(i18next.t("battleScene:moneyOwned", { formattedMoney }));
    this.fieldUI.moveAbove(this.moneyText, this.luckText);
    if (forceVisible) {
      this.moneyText.setVisible(true);
    }
  }

  animateMoneyChanged(positiveChange: boolean): void {
    if (this.tweens.getTweensOf(this.moneyText).length > 0) {
      return;
    }
    const deltaScale = this.moneyText.scale * 0.14 * +positiveChange;
    this.moneyText.setShadowColor(positiveChange ? "#008000" : "#FF0000");
    this.tweens.add({
      targets: this.moneyText,
      duration: 250,
      scale: this.moneyText.scale + deltaScale,
      loop: 0,
      yoyo: true,
      onComplete: _ => this.moneyText.setShadowColor(getTextColor(TextStyle.MONEY, true)),
    });
  }

  updateScoreText(): void {
    const { score } = this;
    this.scoreText // formatting
      .setText(i18next.t("battleScene:score", { score }))
      .setVisible(this.gameMode.isDaily);
  }

  /**
   * Displays the current luck value.
   * @param duration The time for this label to fade in, if it is not already visible.
   */
  updateAndShowText(duration: number, showRewardRates = false): void {
    const labels = [this.luckLabelText, this.luckText];
    for (const label of labels) {
      label.setAlpha(0);
    }
    const luckValue = getPartyLuckValue(this.getPlayerParty());
    this.luckText.setText(getLuckString(luckValue));
    if (luckValue < 14) {
      this.luckText.setTint(getLuckTextTint(luckValue));
    } else {
      this.luckText.setTint(...RAINBOW_TINT);
    }
    this.luckLabelText.setX(this.scaledCanvas.width - 2 - (this.luckText.displayWidth + 2));
    // Reward rates belong exclusively to the post-battle reward shop. Keep
    // this opt-in so future Luck displays cannot leak the panel into battle.
    if (this.rewardRatePanel && showRewardRates) {
      this.rewardRatePanel.refreshFromGame();
      this.rewardRatePanel.setVisible(true).setAlpha(0);
    } else {
      this.rewardRatePanel?.setVisible(false).setAlpha(0);
    }
    this.tweens.add({
      targets: this.rewardRatePanel && showRewardRates ? [...labels, this.rewardRatePanel] : labels,
      duration,
      alpha: 1,
      onComplete: () => {
        for (const label of labels) {
          label.setVisible(true);
        }
      },
    });
  }

  hideLuckText(duration: number): void {
    if (this.reroll) {
      return;
    }
    const labels = [this.luckLabelText, this.luckText];
    const targets: Phaser.GameObjects.GameObject[] = [...labels];
    if (this.rewardRatePanel) {
      targets.push(this.rewardRatePanel);
    }
    this.tweens.add({
      targets,
      duration,
      alpha: 0,
      onComplete: () => {
        for (const label of labels) {
          label.setVisible(false);
        }
        this.rewardRatePanel?.setVisible(false);
      },
    });
  }

  updateUIPositions(): void {
    const enemyModifierCount = this.enemyModifiers.filter(m => m.isIconVisible()).length;
    const biomeWaveTextHeight = this.biomeWaveText.getBottomLeft().y - this.biomeWaveText.getTopLeft().y;
    this.biomeWaveText.setY(
      -this.scaledCanvas.height
        + (enemyModifierCount ? (enemyModifierCount <= 12 ? 15 : 24) : 0)
        + biomeWaveTextHeight / 2,
    );
    this.moneyText.setY(this.biomeWaveText.y + 10);
    this.scoreText.setY(this.moneyText.y + 10);
    [this.luckLabelText, this.luckText].map(l =>
      l.setY((this.scoreText.visible ? this.scoreText : this.moneyText).y + 10),
    );
    this.rewardRatePanel?.anchorUnderLuck(this.luckText);
    if (this.rewardRatePanel?.visible) {
      this.rewardRatePanel.refreshFromGame();
    }
    const offsetY = (this.scoreText.visible ? this.scoreText : this.moneyText).y + 15;
    this.partyExpBar.setY(offsetY);
    this.candyBar.setY(offsetY + 15);
    this.ui?.achvBar?.setY(this.scaledCanvas.height + offsetY);
  }

  /**
   * Pushes all {@linkcode Phaser.GameObjects.Text} objects in the top right to the bottom of the canvas
   */
  sendTextToBack(): void {
    this.fieldUI.sendToBack(this.biomeWaveText);
    this.fieldUI.sendToBack(this.moneyText);
    this.fieldUI.sendToBack(this.scoreText);
  }

  addFaintedEnemyScore(enemy: EnemyPokemon): void {
    let scoreIncrease =
      enemy.getSpeciesForm().getBaseExp()
      * (enemy.level / this.getMaxExpLevel())
      * ((enemy.ivs.reduce((iv: number, total: number) => (total += iv), 0) / 93) * 0.2 + 0.8);
    this.findModifiers(m => m instanceof PokemonHeldItemModifier && m.pokemonId === enemy.id, false).map(
      m => (scoreIncrease *= (m as PokemonHeldItemModifier).getScoreMultiplier()),
    );
    if (enemy.isBoss()) {
      scoreIncrease *= Math.sqrt(enemy.bossSegments);
    }
    this.currentBattle.battleScore += Math.ceil(scoreIncrease);
  }

  getMaxExpLevel(ignoreLevelCap = false): number {
    const capOverride = Overrides.LEVEL_CAP_OVERRIDE ?? 0;
    if (capOverride > 0) {
      return capOverride;
    }

    if (ignoreLevelCap || capOverride < 0) {
      return Number.MAX_SAFE_INTEGER;
    }

    return this.gameMode.getMaxExpLevelForWave(this.currentBattle?.waveIndex || 1);
  }

  randomSpecies(
    waveIndex: number,
    level: number,
    fromArenaPool = false,
    speciesFilter?: PokemonSpeciesFilter,
    filterAllEvolutions = false,
    excludedArenaSpecies: readonly SpeciesId[] = [],
  ): PokemonSpecies {
    if (fromArenaPool) {
      return this.arena.randomSpecies(
        waveIndex,
        level,
        0,
        getPartyLuckValue(this.party),
        undefined,
        excludedArenaSpecies,
      );
    }

    // TODO: simplify this?
    const filteredSpecies = speciesFilter
      ? [
          ...new Set(
            allSpecies
              .filter(s => s.isCatchable() && !isErLockedSpecies(s.speciesId) && speciesFilter(s))
              .map(s => {
                if (!filterAllEvolutions) {
                  while (Object.hasOwn(pokemonPrevolutions, s.speciesId)) {
                    s = getPokemonSpecies(pokemonPrevolutions[s.speciesId]);
                  }
                }
                return s;
              }),
          ),
        ]
      : allSpecies.filter(s => s.isCatchable() && !isErLockedSpecies(s.speciesId));
    return randSeedItem(filteredSpecies);
  }

  generateRandomBiome(waveIndex: number): BiomeId {
    const relWave = waveIndex % 250;
    const biomes = Object.values(BiomeId).filter(b => b !== BiomeId.TOWN && b !== BiomeId.END);
    const maxDepth = biomeDepths[BiomeId.END][0] - 2;
    const depthWeights = new Array(maxDepth + 1)
      .fill(null)
      .map((_, i: number) => ((1 - Math.min(Math.abs(i / (maxDepth - 1) - relWave / 250) + 0.25, 1)) / 0.75) * 250);
    const biomeThresholds: number[] = [];
    let totalWeight = 0;
    for (const biome of biomes) {
      totalWeight += Math.ceil(depthWeights[biomeDepths[biome][0] - 1] / biomeDepths[biome][1]);
      biomeThresholds.push(totalWeight);
    }

    const randInt = randSeedInt(totalWeight);

    for (let i = 0; i < biomes.length; i++) {
      if (randInt < biomeThresholds[i]) {
        return biomes[i];
      }
    }

    return randSeedItem(biomes);
  }

  isBgmPlaying(): boolean {
    return this.bgm?.isPlaying ?? false;
  }

  playBgm(bgmName?: string, fadeOut?: boolean): void {
    if (bgmName === undefined) {
      bgmName = this.currentBattle?.getBgmOverride() || this.arena?.bgm;
    }

    bgmName = timedEventManager.getEventBgmReplacement(bgmName);

    if (this.bgm && !this.bgm.pendingRemove && bgmName === this.bgm.key) {
      if (!this.bgm.isPlaying) {
        try {
          this.bgm.play({
            volume: this.masterVolume * this.bgmVolume,
          });
        } catch (e) {
          console.warn(`[bgm] resume failed for "${bgmName}" (handled, music continues silently):`, e);
        }
      }
      return;
    }
    if (fadeOut && !this.bgm) {
      fadeOut = false;
    }
    this.bgmCache.add(bgmName);
    // #mobile-stability: a track deferred off the mobile boot preload (victory/evolution BGM)
    // lives under `bw/`, so the default `${key}.mp3` on-demand fetch would 404. Look its
    // real filename up so this first play load-then-plays seamlessly. Desktop preloads every
    // track (deferredBgmFile is undefined), so the load call is byte-identical there.
    const deferredBgmFile = ER_ALL_DEFERRED_BGM_FILES.get(bgmName);
    if (deferredBgmFile) {
      this.loadBgm(bgmName, deferredBgmFile);
    } else {
      this.loadBgm(bgmName);
    }
    let loopPoint = 0;
    loopPoint = bgmName === this.arena.bgm ? this.arena.bgmLoopPoint : this.getBgmLoopPoint(bgmName);
    let loaded = false;
    const playNewBgm = () => {
      // #826 (live co-op ME-battle crash, ER_INNATE_SHRINE): a missing/unloaded audio asset must
      // NEVER throw out of a phase. sound.add on an uncached key builds a WebAudioSound with a null
      // buffer; its play() throws "Cannot set properties of null (setting 'seek')" as an UNHANDLED
      // REJECTION that killed the host's phase chain mid-encounter (both players stranded). Keep the
      // current track and log instead - music is never worth a dead engine.
      try {
        this.ui.bgmBar.setBgmToBgmBar(bgmName);
        if (bgmName === null && this.bgm && !this.bgm.pendingRemove) {
          this.bgm.play({
            volume: this.masterVolume * this.bgmVolume,
          });
          return;
        }
        if (bgmName && !this.cache.audio.exists(bgmName)) {
          console.warn(`[bgm] audio missing from cache for key "${bgmName}"; keeping the current track (#826)`);
          return;
        }
        if (this.bgm && !this.bgm.pendingRemove && this.bgm.isPlaying) {
          this.bgm.stop();
        }
        const startedBgm = this.sound.add(bgmName, { loop: true });
        this.bgm = startedBgm;
        startedBgm.play({
          volume: this.masterVolume * this.bgmVolume,
        });
        if (loopPoint) {
          // The LOOPED callback belongs to this exact sound, not the mutable `this.bgm` slot. Encounter
          // transitions can replace/destroy that slot while an old Phaser sound still emits its final
          // update. Replaying the destroyed replacement dereferences its nulled `currentConfig.seek` and,
          // on the authoritative co-op browser, strands EncounterPhase before command-open. Audio is
          // optional presentation: stale callbacks are ignored and a live callback is failure-contained.
          startedBgm.on("looped", () => {
            if (this.bgm !== startedBgm || startedBgm.pendingRemove) {
              return;
            }
            try {
              startedBgm.play({ seek: loopPoint });
            } catch (error) {
              console.warn(`[bgm] loop seek failed for "${bgmName}" (handled, progression continues):`, error);
            }
          });
        }
      } catch (e) {
        console.warn(`[bgm] play failed for "${bgmName}" (handled, music continues with the prior track):`, e);
      }
    };
    this.load.once(Phaser.Loader.Events.COMPLETE, () => {
      loaded = true;
      if (!fadeOut || !this.bgm.isPlaying) {
        playNewBgm();
      }
    });
    if (fadeOut) {
      const onBgmFaded = () => {
        if (loaded && (!this.bgm.isPlaying || this.bgm.pendingRemove)) {
          playNewBgm();
        }
      };
      this.time.delayedCall(this.fadeOutBgm(500, true) ? 750 : 250, onBgmFaded);
    }
    if (!this.load.isLoading()) {
      this.load.start();
    }
  }

  pauseBgm(): boolean {
    if (this.bgm && !this.bgm.pendingRemove && this.bgm.isPlaying) {
      this.bgm.pause();
      return true;
    }
    return false;
  }

  resumeBgm(): boolean {
    if (this.bgm && !this.bgm.pendingRemove && this.bgm.isPaused) {
      this.bgm.resume();
      return true;
    }
    return false;
  }

  updateSoundVolume(): void {
    if (this.sound) {
      for (const sound of this.sound.getAllPlaying() as AnySound[]) {
        if (this.bgmCache.has(sound.key)) {
          sound.setVolume(this.masterVolume * this.bgmVolume);
        } else {
          const soundDetails = sound.key.split("/");
          switch (soundDetails[0]) {
            case "battle_anims":
            case "cry":
              if (soundDetails[1].startsWith("PRSFX- ")) {
                sound.setVolume(this.masterVolume * this.fieldVolume * 0.5);
              } else {
                sound.setVolume(this.masterVolume * this.fieldVolume);
              }
              break;
            case "se":
            case "ui":
              sound.setVolume(this.masterVolume * this.seVolume);
          }
        }
      }
    }
  }

  fadeOutBgm(duration = 500, destroy = true): boolean {
    if (!this.bgm) {
      return false;
    }
    const bgm = this.sound.getAllPlaying().find(bgm => bgm.key === this.bgm.key);
    if (bgm) {
      SoundFade.fadeOut(this, this.bgm, duration, destroy);
      return true;
    }

    return false;
  }

  /**
   * Fades out current track for `delay` ms, then fades in new track.
   * @param newBgmKey
   * @param destroy
   * @param delay
   */
  fadeAndSwitchBgm(newBgmKey: string, destroy = false, delay = 2000) {
    this.fadeOutBgm(delay, destroy);
    this.time.delayedCall(delay, () => {
      this.playBgm(newBgmKey);
    });
  }

  playSound(sound: string | AnySound, config?: object, allowDefer = true): AnySound | null {
    const key = typeof sound === "string" ? sound : sound.key;
    config = config ?? {};
    try {
      const keyDetails = key.split("/");
      config["volume"] = config["volume"] ?? 1;
      switch (keyDetails[0]) {
        case "level_up_fanfare":
        case "item_fanfare":
        case "minor_fanfare":
        case "heal":
        case "evolution":
        case "evolution_fanfare":
          // These sounds are loaded in as BGM, but played as sound effects
          // When these sounds are updated in updateVolume(), they are treated as BGM however because they are placed in the BGM Cache through being called by playSoundWithoutBGM()
          config["volume"] *= this.masterVolume * this.bgmVolume;
          break;
        case "battle_anims":
        case "cry":
          config["volume"] *= this.masterVolume * this.fieldVolume;
          //PRSFX sound files are unusually loud
          if (keyDetails[1].startsWith("PRSFX- ")) {
            config["volume"] *= 0.5;
          }
          break;
        case "ui":
          //As of, right now this applies to the "select", "menu_open", "error" sound effects
          config["volume"] *= this.masterVolume * this.uiVolume;
          break;
        case "se":
          config["volume"] *= this.masterVolume * this.seVolume;
          break;
      }
      if (
        allowDefer
        && typeof sound === "string"
        && this.cache?.audio
        && !this.cache.audio.exists(key)
        && ensureDeferredSeLoaded(this, key, () => {
          this.playSound(key, config, false);
        })
      ) {
        return null;
      }
      this.sound.play(key, config);
      return this.sound.get(key) as AnySound;
    } catch {
      console.warn(`${key} not found`);
      return null;
    }
  }

  playSoundWithoutBgm(soundName: string, pauseDuration?: number): AnySound | null {
    this.bgmCache.add(soundName);
    // #mobile-stability: a track deferred off the mobile boot preload (e.g. "evolution") may not be
    // cached the first time it's requested here as an SE-style sound. Load-then-play it instead
    // of failing silently (which would also strand the just-paused BGM). Once cached, the retry
    // takes the normal path below. Desktop preloads every track, so this branch never runs there.
    const deferredBgmFile = ER_ALL_DEFERRED_BGM_FILES.get(soundName);
    if (deferredBgmFile && !this.cache.audio.exists(soundName)) {
      this.loadBgm(soundName, deferredBgmFile);
      this.load.once(Phaser.Loader.Events.COMPLETE, () => {
        // Not after a failed download, which would ask for the file again without end.
        if (this.cache.audio.exists(soundName)) {
          this.playSoundWithoutBgm(soundName, pauseDuration);
        }
      });
      if (!this.load.isLoading()) {
        this.load.start();
      }
      return null;
    }
    const resumeBgm = this.pauseBgm();
    this.playSound(soundName);
    const sound = this.sound.get(soundName);
    if (!sound) {
      return sound;
    }
    if (this.bgmResumeTimer) {
      this.bgmResumeTimer.destroy();
    }
    if (resumeBgm) {
      this.bgmResumeTimer = this.time.delayedCall(pauseDuration || fixedInt(sound.totalDuration * 1000), () => {
        this.resumeBgm();
        this.bgmResumeTimer = null;
      });
    }
    return sound as AnySound;
  }

  /** The loop point of any given battle, mystery encounter, or title track, read as seconds and milliseconds. */
  getBgmLoopPoint(bgmName: string): number {
    switch (bgmName) {
      case "title": //Firel PokéRogue Title
        return 46.5;
      case "winter_title": //Andr06 Winter Title
        return 20.57;
      case "battle_kanto_champion": //B2W2 Kanto Champion Battle
        return 13.95;
      case "battle_johto_champion": //B2W2 Johto Champion Battle
        return 23.498;
      case "battle_hoenn_champion_g5": //B2W2 Hoenn Champion Battle
        return 11.328;
      case "battle_hoenn_champion_g6": //ORAS Hoenn Champion Battle
        return 11.762;
      case "battle_sinnoh_champion": //B2W2 Sinnoh Champion Battle
        return 12.235;
      case "battle_champion_alder": //BW Unova Champion Battle
        return 27.653;
      case "battle_champion_iris": //B2W2 Unova Champion Battle
        return 10.145;
      case "battle_kalos_champion": //XY Kalos Champion Battle
        return 10.38;
      case "battle_champion_kukui": //SM Kukui Battle
        return 15.784;
      case "battle_alola_champion": //USUM Alola Champion Battle
        return 13.025;
      case "battle_galar_champion": //SWSH Galar Champion Battle
        return 61.635;
      case "battle_mustard": //SWSH Mustard Battle
        return 22.442;
      case "battle_champion_geeta": //SV Champion Geeta Battle
        return 37.447;
      case "battle_champion_nemona": //SV Champion Nemona Battle
        return 14.914;
      case "battle_champion_kieran": //SV Champion Kieran Battle
        return 7.206;
      case "battle_hoenn_elite": //ORAS Elite Four Battle
        return 11.35;
      case "battle_unova_elite": //BW Elite Four Battle
        return 17.73;
      case "battle_kalos_elite": //XY Elite Four Battle
        return 12.34;
      case "battle_alola_elite": //SM Elite Four Battle
        return 19.212;
      case "battle_galar_elite": //SWSH League Tournament Battle
        return 164.069;
      case "battle_paldea_elite": //SV Elite Four Battle
        return 12.77;
      case "battle_bb_elite": //SV BB League Elite Four Battle
        return 19.434;
      case "battle_final_encounter": //PMD RTDX Rayquaza's Domain
        return 19.159;
      case "battle_final": //BW Ghetsis Battle
        return 16.453;
      case "battle_kanto_gym": //B2W2 Kanto Gym Battle
        return 13.857;
      case "battle_johto_gym": //B2W2 Johto Gym Battle
        return 12.911;
      case "battle_hoenn_gym": //B2W2 Hoenn Gym Battle
        return 12.379;
      case "battle_sinnoh_gym": //B2W2 Sinnoh Gym Battle
        return 13.122;
      case "battle_unova_gym": //BW Unova Gym Battle
        return 19.145;
      case "battle_kalos_gym": //XY Kalos Gym Battle
        return 44.81;
      case "battle_galar_gym": //SWSH Galar Gym Battle
        return 171.262;
      case "battle_paldea_gym": //SV Paldea Gym Battle
        return 127.489;
      case "battle_legendary_kanto": //XY Kanto Legendary Battle
        return 32.966;
      case "battle_legendary_mew": //Emerald Mew Battle
        return 13.284;
      case "battle_legendary_raikou": //HGSS Raikou Battle
        return 12.632;
      case "battle_legendary_entei": //HGSS Entei Battle
        return 2.905;
      case "battle_legendary_suicune": //HGSS Suicune Battle
        return 12.636;
      case "battle_legendary_lugia": //HGSS Lugia Battle
        return 19.77;
      case "battle_legendary_ho_oh": //HGSS Ho-oh Battle
        return 17.668;
      case "battle_legendary_regis_g5": //B2W2 Legendary Titan Battle
        return 49.5;
      case "battle_legendary_regis_g6": //ORAS Legendary Titan Battle
        return 21.13;
      case "battle_legendary_gro_kyo": //ORAS Groudon & Kyogre Battle
        return 10.547;
      case "battle_legendary_rayquaza": //ORAS Rayquaza Battle
        return 10.495;
      case "battle_legendary_deoxys": //ORAS Deoxys Battle
        return 13.333;
      case "battle_legendary_lake_trio": //ORAS Lake Guardians Battle
        return 16.887;
      case "battle_legendary_sinnoh": //ORAS Sinnoh Legendary Battle
        return 22.77;
      case "battle_legendary_dia_pal": //ORAS Dialga & Palkia Battle
        return 16.009;
      case "battle_legendary_origin_forme": //LA Origin Dialga & Palkia Battle
        return 18.961;
      case "battle_legendary_giratina": //ORAS Giratina Battle
        return 10.451;
      case "battle_legendary_arceus": //HGSS Arceus Battle
        return 9.595;
      case "battle_legendary_unova": //BW Unova Legendary Battle
        return 13.855;
      case "battle_legendary_kyurem": //BW Kyurem Battle
        return 18.314;
      case "battle_legendary_res_zek": //BW Reshiram & Zekrom Battle
        return 18.329;
      case "battle_legendary_xern_yvel": //XY Xerneas & Yveltal Battle
        return 26.468;
      case "battle_legendary_tapu": //SM Tapu Battle
        return 0.0;
      case "battle_legendary_sol_lun": //SM Solgaleo & Lunala Battle
        return 6.525;
      case "battle_legendary_ub": //SM Ultra Beast Battle
        return 9.818;
      case "battle_legendary_dusk_dawn": //USUM Dusk Mane & Dawn Wings Necrozma Battle
        return 5.211;
      case "battle_legendary_ultra_nec": //USUM Ultra Necrozma Battle
        return 10.344;
      case "battle_legendary_zac_zam": //SWSH Zacian & Zamazenta Battle
        return 11.424;
      case "battle_legendary_eternatus_p1": //SWSH Eternatus Battle
        return 11.102;
      case "battle_legendary_eternatus_p2": //SWSH Eternamax Eternatus Battle
        return 0.0;
      case "battle_legendary_glas_spec": //SWSH Glastrier & Spectrier Battle
        return 12.503;
      case "battle_legendary_calyrex": //SWSH Calyrex Battle
        return 50.641;
      case "battle_legendary_riders": //SWSH Ice & Shadow Rider Calyrex Battle
        return 18.155;
      case "battle_legendary_birds_galar": //SWSH Galarian Legendary Birds Battle
        return 0.175;
      case "battle_legendary_ruinous": //SV Treasures of Ruin Battle
        return 6.333;
      case "battle_legendary_kor_mir": //SV Depths of Area Zero Battle
        return 6.442;
      case "battle_legendary_loyal_three": //SV Loyal Three Battle
        return 6.5;
      case "battle_legendary_ogerpon": //SV Ogerpon Battle
        return 14.335;
      case "battle_legendary_terapagos": //SV Terapagos Battle
        return 24.377;
      case "battle_legendary_pecharunt": //SV Pecharunt Battle
        return 6.508;
      case "battle_rival": //BW Rival Battle
        return 14.11;
      case "battle_rival_2": //BW N Battle
        return 17.714;
      case "battle_rival_3": //BW Final N Battle
        return 17.586;
      case "battle_trainer": //BW Trainer Battle
        return 13.686;
      case "battle_jacinthe": // Jacinthe Battle
        return 30.188;
      case "battle_wild": //BW Wild Battle
        return 12.703;
      case "battle_wild_strong": //BW Strong Wild Battle
        return 13.94;
      case "battle_rogue_mega": //PLZA Rogue Mega Battle
        return 22.135;
      case "end_summit": //PMD RTDX Sky Tower Summit
        return 30.025;
      case "battle_rocket_grunt": //HGSS Team Rocket Battle
        return 12.707;
      case "battle_aqua_magma_grunt": //ORAS Team Aqua & Magma Battle
        return 12.062;
      case "battle_galactic_grunt": //BDSP Team Galactic Battle
        return 13.043;
      case "battle_plasma_grunt": //B2W2 Team Plasma Battle
        return 14.758;
      case "battle_flare_grunt": //XY Team Flare Battle
        return 4.228;
      case "battle_aether_grunt": // SM Aether Foundation Battle
        return 16.0;
      case "battle_skull_grunt": // SM Team Skull Battle
        return 20.87;
      case "battle_macro_grunt": // SWSH Trainer Battle
        return 11.56;
      case "battle_star_grunt": //SV Team Star Battle
        return 133.362;
      case "battle_galactic_admin": //BDSP Team Galactic Admin Battle
        return 11.997;
      case "battle_colress": //B2W2 Colress Battle
        return 12.234;
      case "battle_skull_admin": //SM Team Skull Admin Battle
        return 15.463;
      case "battle_oleana": //SWSH Oleana Battle
        return 14.11;
      case "battle_star_admin": //SV Team Star Boss Battle
        return 9.493;
      case "battle_rocket_boss": //USUM Giovanni Battle
        return 9.115;
      case "battle_aqua_magma_boss": //ORAS Archie & Maxie Battle
        return 14.847;
      case "battle_galactic_boss": //BDSP Cyrus Battle
        return 106.962;
      case "battle_plasma_boss": //B2W2 Ghetsis Battle
        return 25.624;
      case "battle_flare_boss": //XY Lysandre Battle
        return 8.085;
      case "battle_aether_boss": //SM Lusamine Battle
        return 11.33;
      case "battle_skull_boss": //SM Guzma Battle
        return 13.13;
      case "battle_macro_boss": //SWSH Rose Battle
        return 11.42;
      case "battle_star_boss": //SV Cassiopeia Battle
        return 25.764;
      case "mystery_encounter_gen_5_gts": //BW GTS
        return 8.52;
      case "mystery_encounter_gen_6_gts": //XY GTS
        return 9.24;
      case "mystery_encounter_fun_and_games": //EoS Guildmaster Wigglytuff
        return 4.78;
      case "mystery_encounter_weird_dream": //EoS Temporal Spire
        return 41.42;
      case "mystery_encounter_delibirdy": //Firel Delibirdy
        return 82.28;
      case "title_afd": //Andr06 - PokéRogue Title Remix (AFD)
        return 47.66;
      case "title_afd_2": //Andr06 - PokéRogue Title Remix 2 (AFD)
        return 61.819;
      case "battle_rival_3_afd": //Andr06 - Final N Battle Remix (AFD)
        return 49.147;
      case "battle_trainer_afd": //Andr06 - PokéRogue Trainer Remix (AFD)
        return 13.686;
    }

    return 0;
  }

  toggleInvert(invert: boolean): void {
    if (invert) {
      this.cameras.main.setPostPipeline(InvertPostFX);
    } else {
      this.cameras.main.removePostPipeline("InvertPostFX");
    }
  }

  addMoney(amount: number): void {
    // ER relic (#439): Coin Purse boosts every money gain (not losses).
    if (amount > 0) {
      const purse = erCoinPurseBonusPercent();
      if (purse > 0) {
        amount = Math.floor(amount * (1 + purse / 100));
      }
      if (this.gameMode?.isFun && getFunModeConfig().magicRun) {
        const magicMult = getMagicRunMoneyMultiplier();
        if (magicMult !== 1) {
          amount = Math.floor(amount * magicMult);
        }
      }
    }
    this.money = Math.min(this.money + amount, Number.MAX_SAFE_INTEGER);
    this.updateMoneyText();
    this.animateMoneyChanged(true);
    this.validateAchvs(MoneyAchv);
  }

  getWaveMoneyAmount(moneyMultiplier: number): number {
    const runWave = this.currentBattle.waveIndex;
    const waveIndex = this.gameMode.modeId === GameModes.CLASSIC ? getErProgressionWave(runWave) : runWave;
    const waveSetIndex = Math.ceil(waveIndex / 10) - 1;
    const moneyValue =
      Math.pow((waveSetIndex + 1 + (0.75 + (((waveIndex - 1) % 10) + 1) / 10)) * 100, 1 + 0.005 * waveSetIndex)
      * moneyMultiplier;
    // ER money streak (#348): faint-free party streaks add up to +60% money.
    const erStreakScaled = moneyValue * (1 + erTeamMoneyBonusPercent() / 100);
    return Math.floor(erStreakScaled / 10) * 10;
  }

  addModifier(
    modifier: Modifier | null,
    ignoreUpdate?: boolean,
    playSound?: boolean,
    virtual?: boolean,
    instant?: boolean,
    cost?: number,
  ): boolean {
    // We check against modifier.type to stop a bug related to loading in a pokemon that has a form change item, which prior to some patch
    // that changed form change modifiers worked, had previously set the `type` field to null.
    // TODO: This is not the right place to check for this; it should ideally go in a session migrator.
    if (!modifier?.type) {
      return false;
    }
    let success = false;
    const soundName = modifier.type.soundName;
    this.validateAchvs(ModifierAchv, modifier);
    const modifiersToRemove: PersistentModifier[] = [];
    if (modifier instanceof PersistentModifier) {
      // In Fun Mega Mode an inactive stone means the player deliberately disabled it.
      // Retire that stale modifier before installing a replacement; otherwise a same-stone
      // replacement hits its one-stack cap and different stones accumulate conflicting toggles.
      if (modifier instanceof PokemonFormChangeItemModifier && this.gameMode.isFun && getFunModeConfig().megaMode) {
        const inactiveStones = this.modifiers.filter(
          candidate =>
            candidate instanceof PokemonFormChangeItemModifier
            && candidate.pokemonId === modifier.pokemonId
            && !candidate.active,
        );
        for (const inactiveStone of inactiveStones) {
          this.removeModifier(inactiveStone);
        }
      }
      let added = (modifier as PersistentModifier).add(this.modifiers, !!virtual);
      if (!added && !virtual && modifier instanceof PokemonHeldItemModifier) {
        const pokemon = modifier.getPokemon();
        const matching = this.modifiers.find(
          candidate =>
            candidate instanceof PokemonHeldItemModifier
            && candidate.pokemonId === modifier.pokemonId
            && candidate.matchType(modifier),
        ) as PokemonHeldItemModifier | undefined;
        if (pokemon != null && matching != null) {
          const rule = getMoodyCoordinatorItemRule(pokemon, modifier.type.id);
          const extraCapacity = rule.ignoreStackCap ? Math.max(1, rule.extraCap) : rule.extraCap;
          if (
            extraCapacity > 0
            && matching.stackCount + modifier.stackCount <= matching.getMaxStackCount() + extraCapacity
          ) {
            matching.stackCount += modifier.stackCount;
            added = true;
          }
        }
      }
      if (added) {
        // The modifier was added: report success so purchase flows that gate on
        // the return value (e.g. SelectModifierPhase.applyModifier deducting the
        // cost) charge for it. Previously `success` stayed false for a normal
        // held item, so the ER biome market - the first place held items are
        // BOUGHT rather than handed out free - never took the player's money.
        success = true;
        if (modifier instanceof PokemonFormChangeItemModifier && modifier.active) {
          const pokemon = this.getPokemonById(modifier.pokemonId);
          if (pokemon) {
            success = modifier.apply(pokemon, true);
          }
        }
        // ER Relic Hunter: a relic was just picked up (its stack grew). Fired here
        // so it gates on the actual acquisition EVENT, never a load-time state
        // check - the conditionFunc (>= 5 held relics) is the gate.
        if (modifier instanceof ErRelicModifier) {
          this.validateAchv(achvs.RELIC_HUNTER);
        }
        if (playSound && !this.sound.get(soundName)) {
          this.playSound(soundName);
        }
      } else if (!virtual) {
        const defaultModifierType = getDefaultModifierTypeForTier(modifier.type.tier);
        this.phaseManager.queueMessage(
          i18next.t("battle:itemStackFull", {
            fullItemName: modifier.type.name,
            itemName: defaultModifierType.name,
          }),
          undefined,
          false,
          3000,
        );
        return this.addModifier(defaultModifierType.newModifier(), ignoreUpdate, playSound, false, instant);
      }

      for (const rm of modifiersToRemove) {
        this.removeModifier(rm);
      }

      if (!ignoreUpdate && !virtual) {
        this.updateModifiers(true, instant);
      }
    } else if (modifier instanceof ConsumableModifier) {
      if (playSound && !this.sound.get(soundName)) {
        this.playSound(soundName);
      }

      if (modifier instanceof ConsumablePokemonModifier) {
        for (const p in this.party) {
          const pokemon = this.party[p];

          const args: unknown[] = [];
          if (modifier instanceof PokemonHpRestoreModifier) {
            if ((modifier as PokemonHpRestoreModifier).fainted) {
              args.push(1);
            } else {
              const hpRestoreMultiplier = new NumberHolder(1);
              this.applyModifiers(HealingBoosterModifier, true, hpRestoreMultiplier);
              args.push(hpRestoreMultiplier.value);
            }
          } else if (modifier instanceof FusePokemonModifier) {
            args.push(this.getPokemonById(modifier.fusePokemonId) as PlayerPokemon);
          } else if (modifier instanceof RememberMoveModifier && cost != null) {
            args.push(cost);
          }

          if (modifier.shouldApply(pokemon, ...args)) {
            const result = modifier.apply(pokemon, ...args);
            success ||= result;
          }
        }

        this.party.forEach(p => {
          p.updateInfo(instant);
        });
      } else {
        const args = [this];
        if (modifier.shouldApply(...args)) {
          const result = modifier.apply(...args);
          success ||= result;
        }
      }
    }
    if (success && modifier instanceof PersistentModifier && !virtual) {
      notifyMoodyCoordinatorItemInventory(this.modifiers);
    }
    return success;
  }

  addEnemyModifier(modifier: PersistentModifier, ignoreUpdate?: boolean, instant?: boolean): Promise<void> {
    return new Promise(resolve => {
      const modifiersToRemove: PersistentModifier[] = [];
      if ((modifier as PersistentModifier).add(this.enemyModifiers, false)) {
        if (modifier instanceof PokemonFormChangeItemModifier && modifier.active) {
          const pokemon = this.getPokemonById(modifier.pokemonId);
          if (pokemon) {
            modifier.apply(pokemon, true);
          }
        }
        for (const rm of modifiersToRemove) {
          this.removeModifier(rm, true);
        }
      }
      if (!ignoreUpdate) {
        this.updateModifiers(false, instant);
      }
      resolve();
    });
  }

  /**
   * Try to transfer a held item to another pokemon.
   * If the recepient already has the maximum amount allowed for this item, the transfer is cancelled.
   * The quantity to transfer is automatically capped at how much the recepient can take before reaching the maximum stack size for the item.
   * A transfer that moves a quantity smaller than what is specified in the transferQuantity parameter is still considered successful.
   * @param itemModifier {@linkcode PokemonHeldItemModifier} item to transfer (represents the whole stack)
   * @param target {@linkcode Pokemon} recepient in this transfer
   * @param playSound `true` to play a sound when transferring the item
   * @param transferQuantity How many items of the stack to transfer. Optional, defaults to `1`
   * @param instant ??? (Optional)
   * @param ignoreUpdate ??? (Optional)
   * @param itemLost If `true`, treat the item's current holder as losing the item (for now, this simply enables Unburden). Default is `true`.
   * @returns `true` if the transfer was successful
   */
  tryTransferHeldItemModifier(
    itemModifier: PokemonHeldItemModifier,
    target: Pokemon,
    playSound: boolean,
    transferQuantity = 1,
    instant?: boolean,
    ignoreUpdate?: boolean,
    itemLost = true,
    bypassAntiTheft = false,
  ): boolean {
    const source = itemModifier.pokemonId ? itemModifier.getPokemon() : null;
    const cancelled = new BooleanHolder(false);

    if (source && source.isPlayer() !== target.isPlayer()) {
      applyAbAttrs("BlockItemTheftAbAttr", { pokemon: source, cancelled });
      if (!bypassAntiTheft && erHasAntiTheftLock(source)) {
        cancelled.value = true;
      }
    }

    if (cancelled.value) {
      return false;
    }

    // Ghost inventory is a snapshot of another run, not loot. Any cross-side
    // theft that would otherwise succeed destroys the requested quantity on
    // the ghost instead of cloning it into the player's run.
    if (source?.isEnemy() && target.isPlayer() && isErGhostEnemyPokemon(source)) {
      if (!this.canTransferHeldItemModifier(itemModifier, target, transferQuantity)) {
        return false;
      }
      const countTaken = Math.min(transferQuantity, itemModifier.stackCount);
      if (countTaken <= 0) {
        return false;
      }
      itemModifier.stackCount -= countTaken;
      if (itemModifier.stackCount <= 0) {
        this.removeModifier(itemModifier, true);
      }
      if (itemLost) {
        applyAbAttrs("PostItemLostAbAttr", { pokemon: source, opponent: target });
      }
      if (!ignoreUpdate) {
        this.updateModifiers(false, instant);
      }
      this.phaseManager.queueMessage(
        `${getPokemonNameWithAffix(source)}'s ${itemModifier.type.name} faded away instead of being stolen!`,
      );
      return false;
    }

    const newItemModifier = itemModifier.clone() as PokemonHeldItemModifier;
    newItemModifier.pokemonId = target.id;
    // Form stones move as held inventory, not as an implicit transformation.
    // Removing the source modifier deactivates its form; the recipient can then
    // explicitly activate the transferred stone from the party screen.
    if (
      newItemModifier instanceof PokemonFormChangeItemModifier
      && this.gameMode.isFun
      && getFunModeConfig().megaMode
    ) {
      newItemModifier.active = false;
    }
    // ER Ward Stones (#358): a stone stolen ONTO a player's mon arrives EMPTY
    // and must recharge over won waves (10 Minor / 15 Greater per the spec).
    if (newItemModifier instanceof ErWardStoneModifier && target.isPlayer() && source?.isEnemy()) {
      newItemModifier.drainCharges();
    }
    if (
      newItemModifier instanceof CustomHeldItemModifier
      && newItemModifier.shouldDrainOnSteal()
      && target.isPlayer()
      && source?.isEnemy()
    ) {
      newItemModifier.drainCharges();
    }
    const matchingModifier = this.findModifier(
      m => m instanceof PokemonHeldItemModifier && m.matchType(itemModifier) && m.pokemonId === target.id,
      target.isPlayer(),
    ) as PokemonHeldItemModifier;

    if (matchingModifier) {
      const maxStackCount = matchingModifier.getMaxStackCount();
      if (matchingModifier.stackCount >= maxStackCount) {
        return false;
      }
      const countTaken = Math.min(
        transferQuantity,
        itemModifier.stackCount,
        maxStackCount - matchingModifier.stackCount,
      );
      itemModifier.stackCount -= countTaken;
      newItemModifier.stackCount = matchingModifier.stackCount + countTaken;
    } else {
      const countTaken = Math.min(transferQuantity, itemModifier.stackCount);
      itemModifier.stackCount -= countTaken;
      newItemModifier.stackCount = countTaken;
    }

    const removeOld = itemModifier.stackCount === 0;

    if (!removeOld || !source || this.removeModifier(itemModifier, source.isEnemy())) {
      const addModifier = () => {
        if (!matchingModifier || this.removeModifier(matchingModifier, target.isEnemy())) {
          if (target.isPlayer()) {
            this.addModifier(newItemModifier, ignoreUpdate, playSound, false, instant);
            if (source && itemLost) {
              applyAbAttrs("PostItemLostAbAttr", { pokemon: source, opponent: target });
            }
            return true;
          }
          this.addEnemyModifier(newItemModifier, ignoreUpdate, instant);
          if (source && itemLost) {
            applyAbAttrs("PostItemLostAbAttr", { pokemon: source, opponent: target });
          }
          return true;
        }
        return false;
      };
      if (source && source.isPlayer() !== target.isPlayer() && !ignoreUpdate) {
        this.updateModifiers(source.isPlayer(), instant);
        addModifier();
      } else {
        addModifier();
      }
      return true;
    }
    return false;
  }
  /**
   * Attempt to discard one or more copies of a held item.
   * @param itemModifier - The {@linkcode PokemonHeldItemModifier} being discarded
   * @param discardQuantity - The number of copies to remove (up to the amount currently held); default `1`
   * @returns Whether the item was successfully discarded.
   * Removing fewer items than requested is still considered a success.
   */
  tryDiscardHeldItemModifier(itemModifier: PokemonHeldItemModifier, discardQuantity = 1): boolean {
    const countTaken = Math.min(discardQuantity, itemModifier.stackCount);
    itemModifier.stackCount -= countTaken;

    if (itemModifier.stackCount > 0) {
      return true;
    }

    return this.removeModifier(itemModifier);
  }

  canTransferHeldItemModifier(
    itemModifier: PokemonHeldItemModifier,
    target: Pokemon,
    transferQuantity = 1,
    bypassAntiTheft = false,
  ): boolean {
    const mod = itemModifier.clone() as PokemonHeldItemModifier;
    const source = mod.pokemonId ? mod.getPokemon() : null;
    const cancelled = new BooleanHolder(false);

    if (source && source.isPlayer() !== target.isPlayer()) {
      applyAbAttrs("BlockItemTheftAbAttr", { pokemon: source, cancelled });
      if (!bypassAntiTheft && erHasAntiTheftLock(source)) {
        cancelled.value = true;
      }
    }

    if (cancelled.value) {
      return false;
    }

    const matchingModifier = this.findModifier(
      m => m instanceof PokemonHeldItemModifier && m.matchType(mod) && m.pokemonId === target.id,
      target.isPlayer(),
    ) as PokemonHeldItemModifier;

    if (matchingModifier) {
      const maxStackCount = matchingModifier.getMaxStackCount();
      if (matchingModifier.stackCount >= maxStackCount) {
        return false;
      }
      const countTaken = Math.min(transferQuantity, mod.stackCount, maxStackCount - matchingModifier.stackCount);
      mod.stackCount -= countTaken;
    } else {
      const countTaken = Math.min(transferQuantity, mod.stackCount);
      mod.stackCount -= countTaken;
    }

    const removeOld = mod.stackCount === 0;

    return !removeOld || !source || this.hasModifier(itemModifier, !source.isPlayer());
  }

  removePartyMemberModifiers(partyMemberIndex: number): Promise<void> {
    return new Promise(resolve => {
      const pokemonId = this.getPlayerParty()[partyMemberIndex].id;
      notifyMoodyCoordinatorPokemonPermanentlyRemoved(pokemonId);
      const modifiersToRemove = this.modifiers.filter(
        m => m instanceof PokemonHeldItemModifier && (m as PokemonHeldItemModifier).pokemonId === pokemonId,
      );
      for (const m of modifiersToRemove) {
        this.modifiers.splice(this.modifiers.indexOf(m), 1);
      }
      this.updateModifiers();
      resolve();
    });
  }

  private addErHeldItemLoadout(
    enemy: EnemyPokemon,
    heldItems: readonly [string, number, unknown[]?][],
    seedKey: string,
    seedOffset = 0,
    protectInventory = false,
  ): void {
    for (const [itemIndex, [typeId, rawStack, generatedTypeArgs]] of heldItems.entries()) {
      const factory = getModifierDataTypeFactory(typeId);
      let type: ModifierType | null | undefined = factory?.();
      if (type instanceof ModifierTypeGenerator) {
        const generator = type;
        this.executeWithSeedOffset(
          () => {
            type = generator.generateType([enemy], Array.isArray(generatedTypeArgs) ? generatedTypeArgs : undefined);
          },
          this.currentBattle.waveIndex + seedOffset * 100 + itemIndex,
          seedKey,
        );
      }
      if (!(type instanceof PokemonHeldItemModifierType)) {
        console.warn(`[ghost] skipped unknown held-item modifier ${typeId}`);
        continue;
      }
      type.id = typeId;
      const modifier = type.newModifier(enemy);
      const stack = Math.floor(Number(rawStack));
      if (!(modifier instanceof PokemonHeldItemModifier) || !Number.isFinite(stack) || stack <= 0) {
        continue;
      }
      modifier.stackCount = Math.min(stack, modifier.getMaxStackCount());
      if (protectInventory) {
        modifier.isTransferable = false;
      }
      void this.addEnemyModifier(modifier, true, true);
    }
  }

  /** Add a ghost snapshot's inventory after normal enemy generation. */
  private addErGhostSnapshotInventory(party: readonly EnemyPokemon[]): void {
    const trainer = this.currentBattle.trainer;
    const snapshot = trainer ? getErGhostSnapshot(trainer) : null;
    if (!snapshot || !shouldRestoreErGhostSavedInventory(this.currentBattle.waveIndex)) {
      return;
    }
    resetErEnemyRelicBattleState();
    const relicBudgetMultiplier = getErEndlessNemesisRelicBudgetMultiplier(snapshot.endlessNemesisRank ?? 0);

    for (let i = 0; i < party.length; i++) {
      this.addErHeldItemLoadout(party[i], snapshot.party[i]?.heldItems ?? [], `${snapshot.id}:ghost-held-item`, i);
    }

    for (const [rawKind, rawStack, rawWeather] of snapshot.relics ?? []) {
      if (!Object.hasOwn(ER_RELIC_CONFIG, rawKind)) {
        console.warn(`[ghost] skipped unknown relic ${rawKind}`);
        continue;
      }
      const kind = rawKind as ErRelicKind;
      const typeId = `ER_RELIC_${kind.replace(/([A-Z])/g, "_$1").toUpperCase()}`;
      const type = getModifierDataTypeFactory(typeId)?.();
      if (type) {
        type.id = typeId;
      }
      const modifier = type?.newModifier();
      const stack = Math.floor(Number(rawStack));
      if (!(modifier instanceof ErRelicModifier) || !Number.isFinite(stack) || stack <= 0) {
        continue;
      }
      modifier.stackCount = Math.min(Math.ceil(stack * relicBudgetMultiplier), modifier.getMaxStackCount());
      modifier.chosenWeather = Number.isFinite(rawWeather) ? rawWeather : null;
      void this.addEnemyModifier(modifier, true, true);
    }
  }

  /** Enemy relics are battle-scoped and have no Pokemon owner to self-prune against. */
  private clearErEnemyRelics(): void {
    const relics = this.enemyModifiers.filter(modifier => modifier instanceof ErRelicModifier);
    for (const relic of relics) {
      this.enemyModifiers.splice(this.enemyModifiers.indexOf(relic), 1);
    }
    resetErEnemyRelicBattleState();
    if (relics.length > 0) {
      this.updateModifiers(false, true);
    }
  }

  generateEnemyModifiers(heldModifiersConfigs?: HeldModifierConfig[][]): Promise<void> {
    return new Promise(resolve => {
      this.clearErEnemyRelics();
      if (isErEndlessContinuationActive()) {
        const snapshot =
          this.currentBattle.trainer && hasErGhostOverride(this.currentBattle.trainer)
            ? getErGhostSnapshot(this.currentBattle.trainer)
            : null;
        setMoodyEnemyBoonLoadout(
          generateEndlessEnemyBoonLoadout(
            this.getEnemyParty(),
            this.currentBattle.waveIndex,
            snapshot?.endlessEchoStage === 3,
            snapshot?.endlessNemesisRank ?? 0,
            this.currentBattle.trainer?.config.isBoss === true
              || this.gameMode.isBoss(this.currentBattle.waveIndex)
              || this.getEnemyParty().some(pokemon => pokemon.isBoss()),
          ),
        );
      } else if (this.gameMode.isFun && getFunModeConfig().moodyMode) {
        prepareMoodyCoordinatorEnemyGeneration(this.getEnemyParty().some(pokemon => pokemon.isBoss()));
        setMoodyEnemyBoonLoadout(generateMoodyEnemyBoonLoadout(this.getEnemyParty(), this.currentBattle.waveIndex));
      } else {
        resetMoodyEnemyBoonLoadout();
      }
      if (this.currentBattle.isClassicFinalBoss) {
        return resolve();
      }
      // Showdown 1v1 (C3): the opponent's held items are EXACTLY the manifest's whitelist items,
      // granted verbatim when each member was built (applyShowdownOverride). Skip the random
      // trainer/per-mon held-item roll so no extra items are added. Showdown-only.
      if (this.gameMode.isShowdown) {
        return resolve();
      }
      const difficultyWaveIndex = this.gameMode.getWaveForDifficulty(this.currentBattle.waveIndex);
      const isFinalBoss = this.gameMode.isWaveFinal(this.currentBattle.waveIndex);
      let chances = Math.ceil(difficultyWaveIndex / 10);
      if (isFinalBoss) {
        chances = Math.ceil(chances * 2.5);
      }
      // ER (#504): biome NOTORIETY raises the enemy HELD-ITEM rate the longer the
      // player over-stays a biome - more roll chances per mon (additive, capped).
      // Gated to the World Map run and LOCAL to the biome (overstay resets on biome
      // entry), so leaving resumes the normal held-item rate exactly.
      if (erBiomeRoutingActive()) {
        const notoMult = erNotorietyItemRateMult(this.currentBattle.waveIndex);
        if (notoMult > 1) {
          chances = Math.ceil(chances * notoMult);
        }
      }

      const endlessGhost =
        isErEndlessContinuationActive()
        && this.currentBattle.trainer != null
        && hasErGhostOverride(this.currentBattle.trainer);
      if (endlessGhost) {
        const teamSize = Math.max(1, this.currentBattle.trainer!.getPartyTemplate().size);
        chances += Math.ceil(Math.floor(getErEndlessEquivalentDepth(this.currentBattle.waveIndex) / 10) / teamSize);
        const echoStage = getErGhostSnapshot(this.currentBattle.trainer!)?.endlessEchoStage;
        const equipmentBonus = echoStage === 3 ? 0.5 : echoStage === 2 ? 0.25 : 0;
        const nemesisRank = getErGhostSnapshot(this.currentBattle.trainer!)?.endlessNemesisRank ?? 0;
        const nemesisEquipmentBonus = nemesisRank >= 4 ? 0.75 : nemesisRank >= 2 ? 0.5 : nemesisRank >= 1 ? 0.25 : 0;
        chances += Math.ceil(chances * Math.max(equipmentBonus, nemesisEquipmentBonus));
      }

      const party = this.getEnemyParty();

      if (this.currentBattle.trainer) {
        const modifiers = this.currentBattle.trainer.genModifiers(party);
        for (const modifier of modifiers) {
          this.addEnemyModifier(modifier, true, true);
        }
      }

      party.forEach((enemyPokemon: EnemyPokemon, i: number) => {
        if (heldModifiersConfigs && i < heldModifiersConfigs.length && heldModifiersConfigs[i]) {
          for (const mt of heldModifiersConfigs[i]) {
            const modifier = materializeHeldModifierConfig(mt, enemyPokemon);
            if (!modifier) {
              continue;
            }
            this.addEnemyModifier(modifier, true);
          }
        } else {
          const isBoss =
            enemyPokemon.isBoss()
            || (this.currentBattle.battleType === BattleType.TRAINER && !!this.currentBattle.trainer?.config.isBoss);
          let upgradeChance = 32;
          if (isBoss) {
            upgradeChance /= 2;
          }
          if (isFinalBoss) {
            upgradeChance /= 8;
          }
          let count = 0;
          for (let c = 0; c < chances; c++) {
            if (!randSeedInt(this.gameMode.getEnemyModifierChance(isBoss))) {
              count++;
            }
          }
          if (this.gameMode.isFun && getFunModeConfig().itemChaos) {
            count = Math.max(1, count);
          }
          if (isBoss) {
            count = Math.max(count, Math.floor(chances / 2));
          }
          getEnemyModifierTypesForWave(
            difficultyWaveIndex,
            count,
            [enemyPokemon],
            this.currentBattle.battleType === BattleType.TRAINER ? ModifierPoolType.TRAINER : ModifierPoolType.WILD,
            upgradeChance,
          ).map(mt => mt.newModifier(enemyPokemon).add(this.enemyModifiers, false));
        }
        const funMegaStone = enemyPokemon.getFunMegaStone();
        if (
          this.gameMode.isFun
          && getFunModeConfig().megaMode
          && funMegaStone != null
          && !this.enemyModifiers.some(
            modifier =>
              modifier instanceof PokemonFormChangeItemModifier
              && modifier.pokemonId === enemyPokemon.id
              && modifier.formChangeItem === funMegaStone,
          )
        ) {
          const stoneModifier = new FormChangeItemModifierType(funMegaStone)
            .withIdFromFunc(modifierTypes.FORM_CHANGE_ITEM)
            .newModifier(enemyPokemon);
          if (stoneModifier instanceof PersistentModifier) {
            void this.addEnemyModifier(stoneModifier, true, true);
          }
        }
        return true;
      });
      // ER: layer the soft ER → PokeRogue held-item conversion on top of the
      // baseline roll for any ER-roster trainer mons in the party.
      applyErTrainerHeldItems(party);
      if (isErEndlessContinuationActive() && isErEndlessRaidWave(this.currentBattle.waveIndex)) {
        for (let index = 0; index < party.length; index++) {
          const enemy = party[index];
          const existingWard = this.enemyModifiers.find(
            modifier => modifier instanceof ErWardStoneModifier && modifier.pokemonId === enemy.id,
          );
          if (existingWard instanceof ErWardStoneModifier && existingWard.tier !== "prime") {
            this.enemyModifiers.splice(this.enemyModifiers.indexOf(existingWard), 1);
          }
          grantErWardStone(enemy, "prime");
          grantErResistBerries(enemy);
          this.addErHeldItemLoadout(
            enemy,
            getErEndlessBossHeldItems(this.currentBattle.waveIndex, index),
            `er-endless-raid-held-items:${this.currentBattle.waveIndex}:${index}`,
            index,
            true,
          );
        }
      }
      // Ghost snapshots are additive: preserve every generated item, ward,
      // boss layer above, then restore the inventory captured with the team.
      this.addErGhostSnapshotInventory(party);
      if (endlessGhost) {
        const extraRelicStacks = Math.floor(getErEndlessEquivalentDepth(this.currentBattle.waveIndex) / 100);
        const relicKinds = Object.keys(ER_RELIC_CONFIG) as ErRelicKind[];
        for (let index = 0; index < extraRelicStacks; index++) {
          let kindIndex = 0;
          this.executeWithSeedOffset(
            () => {
              kindIndex = randSeedInt(relicKinds.length);
            },
            this.currentBattle.waveIndex + index,
            "er-endless-ghost-relic",
          );
          const kind = relicKinds[kindIndex];
          const typeId = `ER_RELIC_${kind.replace(/([A-Z])/g, "_$1").toUpperCase()}`;
          const type = getModifierDataTypeFactory(typeId)?.();
          if (type) {
            type.id = typeId;
          }
          const modifier = type?.newModifier();
          if (modifier instanceof ErRelicModifier) {
            void this.addEnemyModifier(modifier, true, true);
          }
        }
      }
      // ER Factory (#439 §3): the production line - every WILD mon is GUARANTEED
      // to hold at least one item, with stacking chances for a 2nd/3rd. Tops up
      // each wild mon's baseline roll to the floor (never reduces a luckier roll).
      // WILD battles only (trainer mons keep their config'd items); gated on the
      // biome rule so other biomes are untouched.
      if (this.currentBattle.battleType === BattleType.WILD && !heldModifiersConfigs) {
        const itemCount = getErBiomeRule(this.arena.biomeId)?.wildItemCount;
        if (itemCount) {
          for (const enemyPokemon of party) {
            const have = this.enemyModifiers.filter(
              m => m instanceof PokemonHeldItemModifier && m.pokemonId === enemyPokemon.id,
            ).length;
            let target = itemCount.guaranteed;
            if (randSeedInt(100) < itemCount.secondPct) {
              target++;
              if (randSeedInt(100) < itemCount.thirdPct) {
                target++;
              }
            }
            const add = Math.max(0, target - have);
            if (add > 0) {
              for (const mt of getEnemyModifierTypesForWave(
                difficultyWaveIndex,
                add,
                [enemyPokemon],
                ModifierPoolType.WILD,
              )) {
                // The WILD pool can yield an undefined type on a given draw; skip it.
                mt?.newModifier(enemyPokemon).add(this.enemyModifiers, false);
              }
            }
          }
        }
      }
      this.updateModifiers(false);
      resolve();
    });
  }

  /**
   * Removes all modifiers from enemy pokemon of {@linkcode PersistentModifier} type
   */
  clearEnemyModifiers(): void {
    const modifiersToRemove = this.enemyModifiers.filter(m => m instanceof PersistentModifier);
    for (const m of modifiersToRemove) {
      this.enemyModifiers.splice(this.enemyModifiers.indexOf(m), 1);
    }
    this.updateModifiers(false);
    this.updateUIPositions();
  }

  /**
   * Removes all modifiers from enemy pokemon of {@linkcode PokemonHeldItemModifier} type
   * @param pokemon - If specified, only removes held items from that {@linkcode Pokemon}
   */
  clearEnemyHeldItemModifiers(pokemon?: Pokemon): void {
    const modifiersToRemove = this.enemyModifiers.filter(
      m => m instanceof PokemonHeldItemModifier && (!pokemon || m.getPokemon() === pokemon),
    );
    for (const m of modifiersToRemove) {
      this.enemyModifiers.splice(this.enemyModifiers.indexOf(m), 1);
    }
    this.updateModifiers(false);
    this.updateUIPositions();
  }

  setModifiersVisible(visible: boolean) {
    [this.modifierBar, this.enemyModifierBar].map(m => m.setVisible(visible));
  }

  // TODO: Document this
  updateModifiers(player = true, instant?: boolean): void {
    const modifiers = player ? this.modifiers : (this.enemyModifiers as PersistentModifier[]);
    for (let m = 0; m < modifiers.length; m++) {
      const modifier = modifiers[m];
      if (
        modifier instanceof PokemonHeldItemModifier
        && !this.getPokemonById((modifier as PokemonHeldItemModifier).pokemonId)
      ) {
        modifiers.splice(m--, 1);
      }
      if (
        modifier instanceof PokemonHeldItemModifier
        && modifier.getSpecies() != null
        && !this.getPokemonById(modifier.pokemonId)?.hasSpecies(modifier.getSpecies()!)
      ) {
        modifiers.splice(m--, 1);
      }
    }
    for (const modifier of modifiers) {
      if (modifier instanceof PersistentModifier) {
        (modifier as PersistentModifier).virtualStackCount = 0;
      }
    }

    const modifiersClone = modifiers.slice(0);
    for (const modifier of modifiersClone) {
      if (!modifier.getStackCount()) {
        modifiers.splice(modifiers.indexOf(modifier), 1);
      }
    }

    this.updatePartyForModifiers(player ? this.getPlayerParty() : this.getEnemyParty(), instant);
    (player ? this.modifierBar : this.enemyModifierBar).updateModifiers(modifiers);
    if (!player) {
      this.updateUIPositions();
    }
  }

  updatePartyForModifiers(party: Pokemon[], instant?: boolean): Promise<void> {
    return new Promise(resolve => {
      Promise.allSettled(
        party.map(p => {
          p.calculateStats();
          return p.updateInfo(instant);
        }),
      ).then(() => resolve());
    });
  }

  hasModifier(modifier: PersistentModifier, enemy = false): boolean {
    const modifiers = enemy ? this.enemyModifiers : this.modifiers;
    return modifiers.indexOf(modifier) > -1;
  }

  /**
   * Removes a currently owned item. If the item is stacked, the entire item stack
   * gets removed. This function does NOT apply in-battle effects, such as Unburden.
   * If in-battle effects are needed, use {@linkcode Pokemon.loseHeldItem} instead.
   * @param modifier The item to be removed.
   * @param enemy `true` to remove an item owned by the enemy rather than the player; default `false`.
   * @returns `true` if the item exists and was successfully removed, `false` otherwise
   */
  removeModifier(modifier: PersistentModifier, enemy = false): boolean {
    const modifiers = enemy ? this.enemyModifiers : this.modifiers;
    const modifierIndex = modifiers.indexOf(modifier);
    if (modifierIndex > -1) {
      modifiers.splice(modifierIndex, 1);
      if (modifier instanceof PokemonFormChangeItemModifier) {
        const pokemon = this.getPokemonById(modifier.pokemonId);
        if (pokemon) {
          modifier.apply(pokemon, false);
        }
      }
      if (!enemy) {
        notifyMoodyCoordinatorItemInventory(this.modifiers);
      }
      return true;
    }

    return false;
  }

  /**
   * Get all of the modifiers that match `modifierType`
   * @param modifierType The type of modifier to apply; must extend {@linkcode PersistentModifier}
   * @param player Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @returns the list of all modifiers that matched `modifierType`.
   */
  getModifiers<T extends PersistentModifier>(modifierType: Constructor<T>, player = true): T[] {
    return (player ? this.modifiers : this.enemyModifiers).filter((m): m is T => m instanceof modifierType);
  }

  /**
   * Get all of the modifiers that pass the `modifierFilter` function
   * @param modifierFilter The function used to filter a target's modifiers
   * @param isPlayer Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @returns the list of all modifiers that passed the `modifierFilter` function
   */
  findModifiers(modifierFilter: ModifierPredicate, isPlayer = true): PersistentModifier[] {
    return (isPlayer ? this.modifiers : this.enemyModifiers).filter(modifierFilter);
  }

  /** Fast, closure-free held-item lookup for a specific Pokémon ID. */
  getHeldItemsForPokemon(pokemonId: number, isPlayer: boolean): PokemonHeldItemModifier[] {
    const list = isPlayer ? this.modifiers : this.enemyModifiers;
    let out: PokemonHeldItemModifier[] | null = null;
    for (const m of list) {
      if (m instanceof PokemonHeldItemModifier && m.pokemonId === pokemonId) {
        if (out === null) {
          out = [m];
        } else {
          out.push(m);
        }
      }
    }
    return out ?? [];
  }

  /**
   * Find the first modifier that pass the `modifierFilter` function
   * @param modifierFilter The function used to filter a target's modifiers
   * @param player Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @returns the first modifier that passed the `modifierFilter` function; `undefined` if none passed
   */
  findModifier(modifierFilter: ModifierPredicate, player = true): PersistentModifier | undefined {
    return (player ? this.modifiers : this.enemyModifiers).find(modifierFilter);
  }

  /**
   * Apply all modifiers that match `modifierType` in a random order
   * @param modifierType The type of modifier to apply; must extend {@linkcode PersistentModifier}
   * @param player Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @param args The list of arguments needed to invoke `modifierType.apply`
   * @returns the list of all modifiers that matched `modifierType` and were applied.
   */
  applyShuffledModifiers<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    player = true,
    ...args: Parameters<T["apply"]>
  ): T[] {
    let modifiers = (player ? this.modifiers : this.enemyModifiers).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    this.executeWithSeedOffset(
      () => {
        const shuffleModifiers = mods => {
          if (mods.length === 0) {
            return mods;
          }
          const rand = randSeedInt(mods.length);
          return [mods[rand], ...shuffleModifiers(mods.filter((_, i) => i !== rand))];
        };
        modifiers = shuffleModifiers(modifiers);
      },
      this.currentBattle.turn << 4,
      this.waveSeed,
    );
    return this.applyModifiersInternal(modifiers, player, args);
  }

  /**
   * Apply all modifiers that match `modifierType`
   * @param modifierType The type of modifier to apply; must extend {@linkcode PersistentModifier}
   * @param player Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @param args The list of arguments needed to invoke `modifierType.apply`
   * @returns the list of all modifiers that matched `modifierType` and were applied.
   */
  applyModifiers<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    player = true,
    ...args: Parameters<T["apply"]>
  ): T[] {
    const modifiers = (player ? this.modifiers : this.enemyModifiers).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    return this.applyModifiersInternal(modifiers, player, args);
  }

  /** Helper function to apply all passed modifiers */
  applyModifiersInternal<T extends PersistentModifier>(
    modifiers: T[],
    player: boolean,
    args: Parameters<T["apply"]>,
  ): T[] {
    const appliedModifiers: T[] = [];
    // A held item reacting during a move (Weakness Policy, a seed) is not that move's own effect.
    withMoveEffectUser(null, () => {
      for (const modifier of modifiers) {
        if (applyPersistentModifierWithMoody(modifier, args)) {
          console.log("Applied", modifier.type.name, player ? "" : "(enemy)");
          appliedModifiers.push(modifier);
        }
      }
    });

    return appliedModifiers;
  }

  /**
   * Apply the first modifier that matches `modifierType`
   * @param modifierType The type of modifier to apply; must extend {@linkcode PersistentModifier}
   * @param player Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @param args The list of arguments needed to invoke `modifierType.apply`
   * @returns the first modifier that matches `modifierType` and was applied; return `null` if none matched
   */
  applyModifier<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    player = true,
    ...args: Parameters<T["apply"]>
  ): T | null {
    const modifiers = (player ? this.modifiers : this.enemyModifiers).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    return withMoveEffectUser(null, () => {
      for (const modifier of modifiers) {
        if (applyPersistentModifierWithMoody(modifier, args)) {
          console.log("Applied", modifier.type.name, player ? "" : "(enemy)");
          return modifier;
        }
      }
      return null;
    });
  }

  /** Resolve the exact form edge the engine would queue for this trigger without mutating or scheduling it. */
  resolvePokemonFormChange(
    pokemon: Pokemon,
    formChangeTriggerType: Constructor<SpeciesFormChangeTrigger>,
  ): SpeciesFormChange | null {
    if (Object.hasOwn(pokemonFormChanges, pokemon.species.speciesId)) {
      // in case this is NECROZMA, determine which forms this
      const matchingFormChangeOpts = pokemonFormChanges[pokemon.species.speciesId].filter(
        fc => fc.findTrigger(formChangeTriggerType) && fc.canChange(pokemon),
      );
      let matchingFormChange: SpeciesFormChange | null;
      if (pokemon.species.speciesId === SpeciesId.NECROZMA && matchingFormChangeOpts.length > 1) {
        // Ultra Necrozma is changing its form back, so we need to figure out into which form it devolves.
        const formChangeItemModifiers = (
          this.findModifiers(
            m => m instanceof PokemonFormChangeItemModifier && m.pokemonId === pokemon.id,
          ) as PokemonFormChangeItemModifier[]
        )
          .filter(m => m.active)
          .map(m => m.formChangeItem);

        matchingFormChange = formChangeItemModifiers.includes(FormChangeItem.N_LUNARIZER)
          ? matchingFormChangeOpts[0]
          : formChangeItemModifiers.includes(FormChangeItem.N_SOLARIZER)
            ? matchingFormChangeOpts[1]
            : null;
      } else {
        // A Mega with several base forms goes back to the one it came from.
        const preMegaFormKey = pokemon.customPokemonData.erPreMegaFormKey ?? "";
        matchingFormChange =
          matchingFormChangeOpts.find(fc => pokemon.isMega() && fc.formKey === preMegaFormKey)
          ?? matchingFormChangeOpts[0];
      }
      return matchingFormChange ?? null;
    }
    return null;
  }

  triggerPokemonFormChange(
    pokemon: Pokemon,
    formChangeTriggerType: Constructor<SpeciesFormChangeTrigger>,
    delayed = false,
    modal = false,
  ): boolean {
    const matchingFormChange = this.resolvePokemonFormChange(pokemon, formChangeTriggerType);
    if (matchingFormChange) {
      let phase: Phase;
      if (pokemon.isPlayer() && !matchingFormChange.quiet) {
        phase = this.phaseManager.create("FormChangePhase", pokemon, matchingFormChange, modal);
      } else {
        phase = this.phaseManager.create("QuietFormChangePhase", pokemon, matchingFormChange);
      }
      if (pokemon.isPlayer() && !matchingFormChange.quiet && modal) {
        this.phaseManager.overridePhase(phase);
      } else if (delayed) {
        this.phaseManager.pushPhase(phase);
      } else {
        this.phaseManager.unshiftPhase(phase);
      }
      return true;
    }

    return false;
  }

  triggerPokemonBattleAnim(
    pokemon: Pokemon,
    battleAnimType: PokemonAnimType,
    fieldAssets?: Phaser.GameObjects.Sprite[],
    delayed = false,
  ): boolean {
    const phaseManager = this.phaseManager;
    const phase: Phase = phaseManager.create("PokemonAnimPhase", battleAnimType, pokemon, fieldAssets);
    if (delayed) {
      phaseManager.pushPhase(phase);
    } else {
      phaseManager.unshiftPhase(phase);
    }
    return true;
  }

  validateAchvs<T extends Achv>(achvType: Constructor<T>, ...args: NonNullable<Parameters<T["validate"]>[0]>): void {
    const filteredAchvs = Object.values(achvs).filter(a => a instanceof achvType);
    for (const achv of filteredAchvs) {
      this.validateAchv(achv, args);
    }
  }

  validateAchv<T extends Achv>(achv: T, args?: Parameters<T["validate"]>[0]): boolean {
    if (isFunDebugModeActive(this.gameMode?.isFun)) {
      return false;
    }
    if (
      (!Object.hasOwn(this.gameData.achvUnlocks, achv.id) || Overrides.ACHIEVEMENTS_REUNLOCK_OVERRIDE)
      && achv.validate(args)
    ) {
      this.gameData.achvUnlocks[achv.id] = Date.now();
      this.ui.achvBar.showAchv(achv);
      if (Object.hasOwn(vouchers, achv.id)) {
        this.validateVoucher(vouchers[achv.id]);
      }
      // ER: grant the achievement's reward (one-time, never retroactive - this is
      // the first-unlock path). Fail-open internally, so it can't break the unlock.
      grantErAchievementReward(achv.id);
      return true;
    }

    return false;
  }

  validateVoucher(voucher: Voucher, args?: unknown[]): boolean {
    if (isFunDebugModeActive(this.gameMode?.isFun)) {
      return false;
    }
    if (!Object.hasOwn(this.gameData.voucherUnlocks, voucher.id) && voucher.validate(args)) {
      this.gameData.voucherUnlocks[voucher.id] = Date.now();
      this.ui.achvBar.showAchv(voucher);
      this.gameData.voucherCounts[voucher.voucherType]++;
      return true;
    }

    return false;
  }

  public updateGameInfo(): void {
    const variantMap = {
      [0]: "Normal",
      [1]: "Rare",
      [2]: "Epic",
    };
    const gameInfo = {
      //! Make sure to update this in accordance with semver when the output is changed
      // cf https://semver.org/
      gameInfoVersion: "2.0.0",
      playTime: this.sessionPlayTime ?? 0,
      gameMode: this.currentBattle ? this.gameMode.getName() : "Title",
      biome: this.currentBattle ? getBiomeName(this.arena.biomeId) : "",
      wave: this.currentBattle?.waveIndex ?? 0,
      party:
        this.party?.map(p => ({
          name: p.name,
          nickname: p.nickname ? decodeNickname(p.nickname, p.name) : "",
          gender: capitalizeFirstLetterOnly(Gender[p.gender]),
          form: p.getFormKey(),
          // Does not include temporary changes, such as those from Transform, Forest's Curse, etc
          // Ignores Tera type
          types: p.getTypes(false, false, true, false).map(pType => capitalizeFirstLetterOnly(PokemonType[pType])),
          // Includes temporary changes, such as those from Transform, Forest's Curse, etc
          // Ignores Tera type
          tempTypes:
            p.summonData.types.length > 0 || p.summonData.addedType
              ? p.getTypes(false, false, false, false).map(pType => capitalizeFirstLetterOnly(PokemonType[pType]))
              : [],
          teraType: capitalizeFirstLetterOnly(PokemonType[p.getTeraType()]),
          isTerastallized: p.isTerastallized,
          level: p.level,
          currentHP: p.hp,
          maxHP: p.getMaxHp(),
          status: p.status?.effect ? capitalizeFirstLetterOnly(StatusEffect[p.status.effect]) : "",
          // the pokemon's actual moveset
          moveset: p.getMoveset(true).map(move => move.getName()),
          // the pokemon's temporary moveset, e.g. from Transform
          // biome-ignore lint/style/useExplicitLengthCheck: doubles as a null check
          tempMoveset: p.summonData.moveset?.length ? p.getMoveset().map(move => move.getName()) : [],
          // the pokemon's actual ability
          ability: p.getAbility(true).name,
          // the pokemon's temporary ability, e.g. from Transform or Skill Swap
          tempAbility: p.summonData.ability ? p.getAbility().name : "",
          passiveAbility: p.getPassiveAbility().name,
          isPassiveEnabled: p.hasPassive(),
          nature: capitalizeFirstLetterOnly(Nature[p.getNature()]),
          baseStats: {
            atk: p.getStat(Stat.ATK),
            def: p.getStat(Stat.DEF),
            spAtk: p.getStat(Stat.SPATK),
            spDef: p.getStat(Stat.SPDEF),
            speed: p.getStat(Stat.SPD),
          },
          // e.g. from Transform
          tempStats: p.summonData.stats.some(v => v > 0)
            ? {
                atk: p.getStat(Stat.ATK, false),
                def: p.getStat(Stat.DEF, false),
                spAtk: p.getStat(Stat.SPATK, false),
                spDef: p.getStat(Stat.SPDEF, false),
                speed: p.getStat(Stat.SPD, false),
              }
            : {},
          statStages: {
            atk: p.getStatStage(Stat.ATK),
            def: p.getStatStage(Stat.DEF),
            spAtk: p.getStatStage(Stat.SPATK),
            spDef: p.getStatStage(Stat.SPDEF),
            speed: p.getStatStage(Stat.SPD),
            acc: p.getStatStage(Stat.ACC),
            eva: p.getStatStage(Stat.EVA),
          },
          shiny: p.isShiny(),
          variant: p.isShiny() ? variantMap[p.getVariant()] : "N/A",
          isFusion: p.isFusion(),
        })) ?? [],
    };
    // TODO: Don't store it here
    (window as any).gameInfo = gameInfo;
  }

  /**
   * This function retrieves the sprite and audio keys for active Pokemon.
   * Active Pokemon include both enemy and player Pokemon of the current wave.
   * Note: Questions on garbage collection go to `@frutescens`
   * @returns a string array of active sprite and audio keys that should not be deleted
   */
  getActiveKeys(): string[] {
    const keys: string[] = [];
    let activePokemon: (PlayerPokemon | EnemyPokemon)[] = this.getPlayerParty();
    activePokemon = activePokemon.concat(this.getEnemyParty());
    for (const p of activePokemon) {
      keys.push(p.getSpriteKey(true));
      if (p.isPlayer()) {
        keys.push(p.getBattleSpriteKey(true, true));
      }
      keys.push(p.species.getCryKey(p.formIndex));
      if (p.fusionSpecies) {
        keys.push(p.fusionSpecies.getCryKey(p.fusionFormIndex));
      }
    }
    return keys;
  }

  /**
   * Initialized the 2nd phase of the final boss (e.g. form-change for Eternatus)
   * @param pokemon The (enemy) pokemon
   */
  initFinalBossPhaseTwo(pokemon: Pokemon): void {
    // Randomizers (and older saves) can put an unrelated boss in this encounter.
    // It has no finale transformation: replaying the dialogue never advances it.
    const isFinaleSpecies =
      pokemon.species.speciesId === SpeciesId.ETERNATUS || isErFinalBossSpecies(pokemon.species.speciesId);
    // ER Black Shinies (#349): the HELL finale STARTS as Primal Cascoon
    // (formIndex 1), so the formIndex>0 guard must not skip its stage 2 —
    // which is the BLACK SHINY promotion instead of a form change.
    const erHellFinale =
      pokemon.isEnemy()
      && isErFinalBossSpecies(pokemon.species.speciesId)
      && getErDifficulty() === "hell"
      && !pokemon.customPokemonData?.erBlackShiny;
    if (
      !this.currentBattle.isClassicFinalBoss
      || !isFinaleSpecies
      || !pokemon.isEnemy()
      || pokemon.isFainted()
      || !pokemon.isBoss()
      || (pokemon.formIndex > 0 && !erHellFinale)
      || pokemon.bossSegmentIndex >= 1
    ) {
      this.phaseManager.shiftPhase();
      return;
    }

    this.fadeOutBgm(fixedInt(2000), false);
    this.ui.showDialogue(classicFinalBossDialogue.firstStageWin, pokemon.species.name, undefined, () => {
      const finalBossMBH = getModifierType(modifierTypes.MINI_BLACK_HOLE).newModifier(
        pokemon,
      ) as TurnHeldItemTransferModifier;
      finalBossMBH.setTransferrableFalse();
      this.addEnemyModifier(finalBossMBH, false, true);
      if (isErFinalBossSpecies(pokemon.species.speciesId)) {
        // ER (#380): the finale boss keeps its FULL Angel's Wrath kit in
        // stage 2 (fresh PP) - regenerating would shrink it to 4 moves.
        pokemon.moveset = CASCOON_ANGELS_WRATH_MOVES.map(([, moveId]) => new PokemonMove(moveId));
      } else {
        pokemon.generateAndPopulateMoveset(false, 1);
      }
      this.setFieldScale(0.75);
      // ER Black Shinies (#349): on HELL the finale already IS Primal Cascoon
      // — stage 2 is the BLACK SHINY promotion (no form change). Elsewhere the
      // vanilla manual form change (Cascoon → Primal / Eternatus → Eternamax)
      // still runs.
      if (isErFinalBossSpecies(pokemon.species.speciesId) && getErDifficulty() === "hell") {
        promoteToErBlackShinyInBattle(pokemon);
        pinErBlackShinyGiftAbility(pokemon, ER_SILKEN_DECREE_ABILITY_ID);
        // ER (#423): the vanilla stage-2 path gets healed/re-shielded by
        // QuietFormChangePhase.end's final-boss block - the Hell promotion
        // path skipped a form change and therefore NEVER got it, so stage 2
        // started on the last sliver of HP and died to the next hit ("revealed
        // his true form, health dropped to 0, victory screen"). Mirror it.
        this.playBgm();
        this.phaseManager.unshiftNew(
          "PokemonHealPhase",
          pokemon.getBattlerIndex(),
          pokemon.getMaxHp(),
          null,
          false,
          false,
          false,
          true,
        );
        pokemon.findAndRemoveTags(() => true);
        pokemon.bossSegments = 5;
        pokemon.bossSegmentIndex = 4;
        pokemon.initBattleInfo();
        pokemon.cry();
        this.phaseManager.cancelMove(p => p.pokemon === pokemon);
      } else {
        this.triggerPokemonFormChange(pokemon, SpeciesFormChangeManualTrigger, false);
      }
      this.currentBattle.setDouble(true);
      const availablePartyMembers = this.getPlayerParty().filter(p => p.isAllowedInBattle());
      if (availablePartyMembers.length > 1) {
        this.phaseManager.pushNew("ToggleDoublePositionPhase", true);
        if (!availablePartyMembers[1].isOnField()) {
          this.phaseManager.pushNew("SummonPhase", 1);
          this.phaseManager.pushNew("PostSummonPhase", 1);
        }
      }

      this.phaseManager.shiftPhase();
    });
  }

  /**
   * Updates Exp and level values for Player's party, adding new level up phases as required
   * @param expValue raw value of exp to split among participants, OR the base multiplier to use with waveIndex
   * @param pokemonDefeated If true, will increment Macho Brace stacks and give the party Pokemon friendship increases
   * @param useWaveIndexMultiplier Default `false`. If true, will multiply expValue by a scaling waveIndex multiplier. Not needed if expValue is already scaled by level/wave
   * @param participantIds - A `Set` containing the IDs of all Pokemon that will share the EXP earned.
   * If omitted, will default to the current battle's participants.
   */
  applyPartyExp(
    expValue: number,
    pokemonDefeated: boolean,
    useWaveIndexMultiplier = false,
    participantIds = this.currentBattle.playerParticipantIds,
  ): void {
    // TODO: make this code actually not insane
    const party = this.getPlayerParty();
    const expShareModifier = this.findModifier(m => m instanceof ExpShareModifier) as ExpShareModifier;
    const expBalanceModifier = this.findModifier(m => m instanceof ExpBalanceModifier) as ExpBalanceModifier;
    const multipleParticipantExpBonusModifier = this.findModifier(
      m => m instanceof MultipleParticipantExpBonusModifier,
    ) as MultipleParticipantExpBonusModifier;
    const nonFaintedPartyMembers = party.filter(p => p.hp);
    const expPartyMembers = nonFaintedPartyMembers.filter(p => p.level < this.getMaxExpLevel());
    const partyMemberExp: number[] = [];
    // EXP value calculation is based off Pokemon.getExpValue
    if (useWaveIndexMultiplier) {
      const runWave = this.currentBattle.waveIndex;
      const expWave = isErSprintMode(this.gameMode.modeId) ? getErProgressionWave(runWave) : runWave;
      expValue = Math.floor((expValue * expWave) / 5 + 1);
    }
    if (isErSprintMode(this.gameMode.modeId)) {
      expValue *= 2;
    }

    if (participantIds.size > 0) {
      if (
        this.currentBattle.battleType === BattleType.TRAINER
        || this.currentBattle.mysteryEncounter?.encounterMode === MysteryEncounterMode.TRAINER_BATTLE
      ) {
        expValue = Math.floor(expValue * 1.5);
      } else if (this.currentBattle.isBattleMysteryEncounter() && this.currentBattle.mysteryEncounter) {
        expValue = Math.floor(expValue * this.currentBattle.mysteryEncounter.expMultiplier);
      }
      for (const partyMember of nonFaintedPartyMembers) {
        const pId = partyMember.id;
        const participated = participantIds.has(pId);
        if (participated && pokemonDefeated) {
          const friendshipMultiplier = isErSprintMode(this.gameMode.modeId) ? 2 : 1;
          partyMember.addFriendship(FRIENDSHIP_GAIN_FROM_BATTLE * friendshipMultiplier);
          const machoBraceModifier = partyMember.getHeldItems().find(m => m instanceof PokemonIncrementingStatModifier);
          if (machoBraceModifier && machoBraceModifier.stackCount < machoBraceModifier.getMaxStackCount()) {
            machoBraceModifier.stackCount++;
            this.updateModifiers(true, true);
            partyMember.updateInfo();
          }
        }
        if (!expPartyMembers.includes(partyMember)) {
          continue;
        }
        if (!participated && !expShareModifier) {
          partyMemberExp.push(0);
          continue;
        }
        let expMultiplier = 0;
        if (participated) {
          expMultiplier += 1 / participantIds.size;
          if (participantIds.size > 1 && multipleParticipantExpBonusModifier) {
            expMultiplier += multipleParticipantExpBonusModifier.getStackCount() * 0.2;
          }
        } else if (expShareModifier) {
          expMultiplier += (expShareModifier.getStackCount() * 0.2) / participantIds.size;
        }
        if (partyMember.pokerus) {
          expMultiplier *= 1.5;
        }
        if (Overrides.XP_MULTIPLIER_OVERRIDE !== null) {
          expMultiplier = Overrides.XP_MULTIPLIER_OVERRIDE;
        }
        const pokemonExp = new NumberHolder(expValue * expMultiplier);
        this.applyModifiers(PokemonExpBoosterModifier, true, partyMember, pokemonExp);
        partyMemberExp.push(Math.floor(pokemonExp.value));
      }

      if (expBalanceModifier) {
        let totalLevel = 0;
        let totalExp = 0;
        expPartyMembers.forEach((expPartyMember, epm) => {
          totalExp += partyMemberExp[epm];
          totalLevel += expPartyMember.level;
        });

        const medianLevel = Math.floor(totalLevel / expPartyMembers.length);

        const recipientExpPartyMemberIndexes: number[] = [];
        expPartyMembers.forEach((expPartyMember, epm) => {
          if (expPartyMember.level <= medianLevel) {
            recipientExpPartyMemberIndexes.push(epm);
          }
        });

        const splitExp = Math.floor(totalExp / recipientExpPartyMemberIndexes.length);

        expPartyMembers.forEach((_partyMember, pm) => {
          partyMemberExp[pm] = Phaser.Math.Linear(
            partyMemberExp[pm],
            recipientExpPartyMemberIndexes.indexOf(pm) > -1 ? splitExp : 0,
            0.2 * expBalanceModifier.getStackCount(),
          );
        });
      }

      for (let pm = 0; pm < expPartyMembers.length; pm++) {
        const exp = partyMemberExp[pm];

        if (exp) {
          const partyMemberIndex = party.indexOf(expPartyMembers[pm]);
          this.phaseManager.unshiftPhase(
            expPartyMembers[pm].isOnField()
              ? this.phaseManager.create("ExpPhase", partyMemberIndex, exp)
              : this.phaseManager.create("ShowPartyExpBarPhase", partyMemberIndex, exp),
          );
        }
      }
    }
  }

  /**
   * Determine whether a wave should randomly generate a {@linkcode MysteryEncounter}.
   * Currently, the only modes that MEs are allowed in are Classic and Challenge.
   * Additionally, MEs cannot spawn outside of waves 10-180 in those modes
   * @param battleType - The {@linkcode BattleType} of the newly created battle
   * @param waveIndex - The wave number of the newly spawned wave
   * @returns Whether a Mystery Encounter should be generated.
   */
  private isWaveMysteryEncounter(battleType: BattleType, waveIndex: number): boolean {
    if (getStagingTestEncounterOverride() != null) {
      return true;
    }
    if (getDailyMysteryEncounter(waveIndex) != null) {
      return true;
    }
    if (!this.isMysteryEncounterValidForWave(battleType, waveIndex)) {
      return false;
    }
    // Custom Encounter Studio: guaranteed exact-wave spawn check (respects biome, mode, challenges, requirements, maxPerRun)
    const guaranteedExact = findGuaranteedExactWaveCustomEncounter(waveIndex, this.arena.biomeId, type => {
      const cand = allMysteryEncounters[type];
      if (!cand) {
        return false;
      }
      if (cand.disallowedGameModes?.includes(this.gameMode.modeId)) {
        return false;
      }
      if (cand.disallowedChallenges?.some(ch => this.gameMode.hasChallenge(ch))) {
        return false;
      }
      const seenCount = this.mysteryEncounterSaveData.encounteredEvents.filter(e => e.type === type).length;
      if (cand.maxAllowedEncounters && cand.maxAllowedEncounters > 0 && seenCount >= cand.maxAllowedEncounters) {
        return false;
      }
      return cand.meetsRequirements();
    });
    if (guaranteedExact != null) {
      return true;
    }

    const [lowestMysteryEncounterWave, highestMysteryEncounterWave] = this.gameMode.getMysteryEncounterLegalWaves();
    // Base spawn weight is BASE_MYSTERY_ENCOUNTER_SPAWN_WEIGHT/256, and increases
    // by WEIGHT_INCREMENT_ON_SPAWN_MISS/256 for each missed attempt at spawning an encounter on a valid floor
    const sessionEncounterRate = this.mysteryEncounterSaveData.encounterSpawnChance;
    const encounteredEvents = this.mysteryEncounterSaveData.encounteredEvents;

    if (
      isErSprintMode(this.gameMode.modeId)
      && encounteredEvents.some(event => Math.floor((event.waveIndex - 1) / 5) === Math.floor((waveIndex - 1) / 5))
    ) {
      return false;
    }

    // MEs can only spawn 3 or more waves after the previous ME, barring overrides
    const canSpawn =
      Overrides.MYSTERY_ENCOUNTER_RATE_OVERRIDE !== null
      || encounteredEvents.length === 0
      || waveIndex > 3 + encounteredEvents.at(-1)!.waveIndex; // Bang on `at()` is justified due to the check for length === 0
    if (!canSpawn) {
      return false;
    }

    // If total number of encounters is lower than expected for the run, slightly favor a new encounter spawn (reverse as well)
    // Reduces occurrence of runs with total encounters significantly different from AVERAGE_ENCOUNTERS_PER_RUN_TARGET
    // Favored rate changes can never exceed 50%. So if base rate is 15/256 and favored rate would add 200/256, result will be (15 + 128)/256
    // ER relic (#439): the Mystery Charm raises the anti-variance RUN TARGET (not a
    // flat per-wave weight, which the anti-variance would just cancel out), so the
    // whole run targets more MEs - ~every 5 waves at 1 charm - and every tier scales
    // up commensurately.
    // Mode & Run Timeline Studio: the run target is editable for both pacings (shipped 24 Normal / 16 Sprint).
    const baseTarget = getErMysteryEncounterTarget(isErSprintMode(this.gameMode.modeId) ? "sprint" : "normal");
    const effectiveTarget = baseTarget + erMysteryCharmTargetBonus() + customItemMysteryEncounterTargetBonus();
    const expectedEncountersByFloor =
      (effectiveTarget / (highestMysteryEncounterWave - lowestMysteryEncounterWave))
      * (waveIndex - lowestMysteryEncounterWave);
    const currentRunDiffFromAvg = expectedEncountersByFloor - encounteredEvents.length;
    const favoredEncounterRate =
      sessionEncounterRate
      + Math.min(currentRunDiffFromAvg * ANTI_VARIANCE_WEIGHT_MODIFIER, MYSTERY_ENCOUNTER_SPAWN_MAX_WEIGHT / 2);

    // ER (biome composition): per-biome event-rate weighting - event-heavy biomes
    // (Graveyard/Ruins ~2.2x) feel haunted, quiet ones (Sea/Plains ~0.7x) almost
    // never roll one. Multiplies the per-wave roll, so it composes with the Mystery
    // Charm run target. Skipped when a rate override is forcing the rate.
    const successRate = new NumberHolder(
      Overrides.MYSTERY_ENCOUNTER_RATE_OVERRIDE === null
        ? favoredEncounterRate * erBiomeEventRateMult(this.arena.biomeId)
        : Overrides.MYSTERY_ENCOUNTER_RATE_OVERRIDE,
    );
    if (Overrides.MYSTERY_ENCOUNTER_RATE_OVERRIDE === null) {
      this.applyModifiers(MysteryEventRateBoosterModifier, true, successRate);
    }

    let roll = 0;
    // Always rolls the check on the same offset to ensure no RNG changes from reloading session
    this.executeWithSeedOffset(() => {
      roll = randSeedInt(MYSTERY_ENCOUNTER_SPAWN_MAX_WEIGHT);
    }, waveIndex * 3000);
    return roll < successRate.value;
  }

  /**
   * Returns if a wave COULD spawn a {@linkcode MysteryEncounter}.
   * @param battleType - The {@linkcode BattleType} of the newly created battle
   * @param waveIndex - The wave number of the newly spawned wave
   * @returns Whether an ME can legally spawn on the given wave.
   * @see {@linkcode BattleScene.isWaveMysteryEncounter} - Function that rolls for ME creation on new wave start
   */
  public isMysteryEncounterValidForWave(battleType: BattleType, waveIndex: number): boolean {
    if (getStagingTestEncounterOverride() != null) {
      return true;
    }
    const [lowestMysteryEncounterWave, highestMysteryEncounterWave] = this.gameMode.getMysteryEncounterLegalWaves();
    // Protocol 34 has no retained ME -> GameOver destination yet. Keep authoritative co-op from opening a
    // final-wave ME whose battle could settle with an unowned `none` continuation.
    const hasOwnedCoopContinuation =
      !this.gameMode.isCoop || this.gameMode.isEndless || !this.gameMode.isWaveFinal(waveIndex);
    return (
      this.gameMode.hasMysteryEncounters
      && battleType === BattleType.WILD
      && !this.gameMode.isBoss(waveIndex)
      && !(isErSprintMode(this.gameMode.modeId) ? isErChapterStartWave(waveIndex) : waveIndex % 10 === 1)
      && hasOwnedCoopContinuation
      && isBetween(waveIndex, lowestMysteryEncounterWave, highestMysteryEncounterWave)
    );
  }

  /**
   * Loads or generates a mystery encounter
   * @param encounterType used to load session encounter when restarting game, etc.
   * @param canBypass optional boolean to indicate that the request is coming from a function that needs to access a Mystery Encounter outside of gameplay requirements
   * @returns
   */
  getMysteryEncounter(encounterType?: MysteryEncounterType, canBypass?: boolean): MysteryEncounter {
    // Staging-only ?testEncounter=<slug> playtest hook (strictly disabled in prod)
    const stagingTestId = canBypass ? getStagingTestEncounterOverride() : consumeStagingTestEncounterOverride();
    if (stagingTestId != null && Object.hasOwn(allMysteryEncounters, stagingTestId)) {
      if (canBypass) {
        return allMysteryEncounters[stagingTestId];
      }
      const staged = new MysteryEncounter(allMysteryEncounters[stagingTestId]);
      staged.populateDialogueTokensFromRequirements();
      return staged;
    }

    // Loading override or session encounter
    let encounter: MysteryEncounter | null;
    if (
      Overrides.MYSTERY_ENCOUNTER_OVERRIDE != null
      && Object.hasOwn(allMysteryEncounters, Overrides.MYSTERY_ENCOUNTER_OVERRIDE)
    ) {
      encounter = allMysteryEncounters[Overrides.MYSTERY_ENCOUNTER_OVERRIDE];
      if (canBypass) {
        return encounter;
      }
    } else if (canBypass) {
      encounter = allMysteryEncounters[encounterType ?? -1];
      return encounter;
    } else if (encounterType != null && allMysteryEncounters[encounterType] != null) {
      // A session/replay/authoritative encounter descriptor is already the exact committed type.
      // Never re-roll it through the gauntlet schedule on resume.
      encounter = allMysteryEncounters[encounterType];
    } else if (isCoopAuthoritativeGuest()) {
      // A renderer must never derive an encounter from account-local history, party requirements,
      // pity, or RNG. The retained encounter descriptor normally installs the stream verdict before
      // EncounterPhase calls here; replay/resume may instead carry the exact type as the argument.
      // Missing authority is a broken closed boundary, not permission to run the local picker.
      const streamed = getCoopBattleStreamer()?.meTypeForWave(this.currentBattle.waveIndex);
      const adopted = streamed !== undefined && streamed !== COOP_WAVE_NO_ME ? streamed : undefined;
      if (adopted == null || adopted === COOP_WAVE_NO_ME || allMysteryEncounters[adopted] == null) {
        throw new Error(
          `Authoritative Mystery encounter type unavailable at wave ${this.currentBattle.waveIndex}; refusing local derivation`,
        );
      }
      console.log(
        `[coop:me] wave=${this.currentBattle.waveIndex} ME type ADOPTED from host -> ${MysteryEncounterType[adopted]}`,
      );
      encounter = allMysteryEncounters[adopted] ?? null;
    } else if (erGauntletActive()) {
      // MYSTERY GAUNTLET (#814): only the authority/solo engine evaluates live requirements.
      const forced = erGauntletPickMeType(
        this.currentBattle.waveIndex,
        (this.mysteryEncounterSaveData?.encounteredEvents ?? []).map(e => e.type),
        this.seed ?? "",
        type => {
          const candidate = allMysteryEncounters[type];
          if (!candidate) {
            return false;
          }
          if (candidate.disallowedGameModes?.includes(this.gameMode.modeId)) {
            return false;
          }
          if (candidate.disallowedChallenges?.some(challenge => this.gameMode.hasChallenge(challenge))) {
            return false;
          }
          return candidate.meetsRequirements();
        },
      );
      console.log(`[er-gauntlet] wave=${this.currentBattle.waveIndex} ME type -> ${MysteryEncounterType[forced]}`);
      encounter = allMysteryEncounters[forced] ?? null;
    } else if (getDailyMysteryEncounter(this.currentBattle.waveIndex) == null) {
      encounter = encounterType == null ? null : allMysteryEncounters[encounterType];
    } else {
      encounter = allMysteryEncounters[getDailyMysteryEncounter(this.currentBattle.waveIndex)!];
    }

    // Check for queued encounters first. A queued encounter (e.g. one the ER
    // Fortune Teller foretold) spawns by its spawnPercent and is CONSUMED so it
    // fires exactly once. (The original `&& encounter` guard meant this loop never
    // ran - a queued encounter could never spawn; fixed to `&& !encounter`.)
    const queuedEncounters = this.mysteryEncounterSaveData?.queuedEncounters ?? [];
    if (!encounter && queuedEncounters.length > 0) {
      let i = 0;
      while (i < queuedEncounters.length && !encounter) {
        const candidate = queuedEncounters[i];
        if (randSeedInt(100) < candidate.spawnPercent) {
          encounter = allMysteryEncounters[candidate.type];
          queuedEncounters.splice(i, 1); // consume it so it never re-fires
        } else {
          i++;
        }
      }
    }

    if (encounter) {
      encounter = new MysteryEncounter(encounter);
      encounter.populateDialogueTokensFromRequirements();
      return encounter;
    }

    const previousEncounterType = this.mysteryEncounterSaveData.encounteredEvents.at(-1)?.type ?? null;
    /** Everything but the tier check: game mode, challenges, requirements, repeat and max-per-run limits. */
    const canSpawnEncounter = (encounterType: MysteryEncounterType): boolean => {
      const encounterCandidate = allMysteryEncounters[encounterType];
      if (!encounterCandidate) {
        return false;
      }
      const disallowedGameModes = encounterCandidate.disallowedGameModes;
      if (disallowedGameModes && disallowedGameModes.length > 0 && disallowedGameModes.includes(this.gameMode.modeId)) {
        return false;
      }
      if (encounterCandidate.disallowedChallenges?.some(challenge => this.gameMode.hasChallenge(challenge))) {
        return false;
      }
      if (!encounterCandidate.meetsRequirements()) {
        return false;
      }
      if (previousEncounterType !== null && encounterType === previousEncounterType) {
        return false;
      }
      return !(
        this.mysteryEncounterSaveData.encounteredEvents.length > 0
        && encounterCandidate.maxAllowedEncounters
        && encounterCandidate.maxAllowedEncounters > 0
        && this.mysteryEncounterSaveData.encounteredEvents.filter(e => e.type === encounterType).length
          >= encounterCandidate.maxAllowedEncounters
      );
    };

    // Custom Encounter Studio: deterministic guaranteed spawn on exact milestone waves
    const guaranteedExactPick = findGuaranteedExactWaveCustomEncounter(
      this.currentBattle.waveIndex,
      this.arena.biomeId,
      canSpawnEncounter,
    );
    if (guaranteedExactPick != null && allMysteryEncounters[guaranteedExactPick]) {
      const exactEnc = new MysteryEncounter(allMysteryEncounters[guaranteedExactPick]);
      exactEnc.populateDialogueTokensFromRequirements();
      return exactEnc;
    }

    // Fusion Builder: the Splicer Machine takes a flat share of its biomes' rolls, outside the tier weights
    // (it is left out of the tier pool below). Only rolls when it can spawn, so other runs' seeds are untouched.
    const splicerMachine = allMysteryEncounters[MysteryEncounterType.ER_SPLICER_MACHINE];
    if (
      splicerMachine
      && mysteryEncountersByBiome.get(this.arena.biomeId)?.includes(MysteryEncounterType.ER_SPLICER_MACHINE)
      && !timedEventManager.getEventMysteryEncountersDisabled().includes(MysteryEncounterType.ER_SPLICER_MACHINE)
      && canSpawnEncounter(MysteryEncounterType.ER_SPLICER_MACHINE)
      && randSeedInt(100) < SPLICER_MACHINE_SPAWN_PERCENT
    ) {
      const machine = new MysteryEncounter(splicerMachine);
      machine.populateDialogueTokensFromRequirements();
      return machine;
    }

    // See Enum values for base tier weights
    const tierWeights = [
      MysteryEncounterTier.COMMON,
      MysteryEncounterTier.GREAT,
      MysteryEncounterTier.ULTRA,
      MysteryEncounterTier.ROGUE,
    ];

    // Adjust tier weights by previously encountered events to lower odds of only Common/Great in run
    // biome-ignore format: biome sucks at formatting this line
    for (const seenEncounterData of this.mysteryEncounterSaveData.encounteredEvents) {
      if (seenEncounterData.tier === MysteryEncounterTier.COMMON) {
        tierWeights[0] -= 6;
      } else if (seenEncounterData.tier === MysteryEncounterTier.GREAT) {
        tierWeights[1] -= 4;
      }
    }

    const totalWeight = tierWeights.reduce((a, b) => a + b);
    const tierValue = randSeedInt(totalWeight);
    const commonThreshold = totalWeight - tierWeights[0];
    const greatThreshold = totalWeight - tierWeights[0] - tierWeights[1];
    const ultraThreshold = totalWeight - tierWeights[0] - tierWeights[1] - tierWeights[2];
    let tier: MysteryEncounterTier | null =
      tierValue > commonThreshold
        ? MysteryEncounterTier.COMMON
        : tierValue > greatThreshold
          ? MysteryEncounterTier.GREAT
          : tierValue > ultraThreshold
            ? MysteryEncounterTier.ULTRA
            : MysteryEncounterTier.ROGUE;

    if (Overrides.MYSTERY_ENCOUNTER_TIER_OVERRIDE != null) {
      tier = Overrides.MYSTERY_ENCOUNTER_TIER_OVERRIDE;
    }

    let availableEncounters: MysteryEncounter[] = [];
    const disabledEncounters = timedEventManager.getEventMysteryEncountersDisabled();
    const biomeMysteryEncounters =
      mysteryEncountersByBiome.get(this.arena.biomeId)?.filter(enc => !disabledEncounters.includes(enc)) ?? [];
    // If no valid encounters exist at tier, checks next tier down, continuing until there are some encounters available
    while (availableEncounters.length === 0 && tier !== null) {
      availableEncounters = biomeMysteryEncounters
        .filter(encounterType => {
          const encounterCandidate = allMysteryEncounters[encounterType];
          if (!encounterCandidate) {
            return false;
          }
          if (
            timedEventManager.getMysteryEncounterTierForEvent(encounterType, encounterCandidate.encounterTier) !== tier
          ) {
            return false;
          }
          return encounterType !== MysteryEncounterType.ER_SPLICER_MACHINE && canSpawnEncounter(encounterType);
        })
        .map(m => allMysteryEncounters[m]);
      // Decrement tier
      if (tier === MysteryEncounterTier.ROGUE) {
        tier = MysteryEncounterTier.ULTRA;
      } else if (tier === MysteryEncounterTier.ULTRA) {
        tier = MysteryEncounterTier.GREAT;
      } else if (tier === MysteryEncounterTier.GREAT) {
        tier = MysteryEncounterTier.COMMON;
      } else {
        tier = null; // Ends loop
      }
    }

    // If absolutely no encounters are available, spawn 0th encounter
    if (availableEncounters.length === 0) {
      console.log("No Mystery Encounters found, falling back to Mysterious Challengers.");
      return allMysteryEncounters[MysteryEncounterType.MYSTERIOUS_CHALLENGERS];
    }
    // ER: when a mystery encounter fires, weight the pick toward the NEW ER events
    // so the (frequently-seen) vanilla events don't dominate. This does NOT change
    // how OFTEN an ME spawns (the per-wave success rate) or the tier weights - only
    // WHICH encounter is chosen within the already-rolled tier. ER encounter types
    // are name-prefixed "ER_"; vanilla candidates get a fraction of an ER one's
    // selection weight. Uniform within a single-origin tier (all same weight).
    const erMeWeights = availableEncounters.map(e => {
      const base = MysteryEncounterType[e.encounterType]?.startsWith("ER_") ? 10 : 3;
      return Math.max(1, Math.round(base * getCustomEncounterWeightMultiplier(e.encounterType)));
    });
    let erMeRoll = randSeedInt(erMeWeights.reduce((a, b) => a + b, 0));
    let erMeIdx = availableEncounters.length - 1;
    for (let i = 0; i < availableEncounters.length; i++) {
      erMeRoll -= erMeWeights[i];
      if (erMeRoll < 0) {
        erMeIdx = i;
        break;
      }
    }
    encounter = availableEncounters[erMeIdx];
    // New encounter object to not dirty flags
    encounter = new MysteryEncounter(encounter);
    encounter.populateDialogueTokensFromRequirements();
    return encounter;
  }
}
