import type { Ability } from "#abilities/ability";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { pokemonEvolutions } from "#balance/pokemon-evolutions";
import { allMoves } from "#data/data-lists";
import { coopLog } from "#data/elite-redux/coop/coop-debug";
import { coopGiveMonToPartner } from "#data/elite-redux/coop/coop-party-ops";
import { settleCoopPartyReorderPresentationReady } from "#data/elite-redux/coop/coop-party-reorder-presentation";
import {
  coopGiveToPartner,
  coopOwnerOfFieldSlot,
  coopSwitchBlocksMonForOwner,
} from "#data/elite-redux/coop/coop-session";
import {
  COOP_CHECK_OP_FORM_ITEM,
  COOP_CHECK_OP_GIVE,
  COOP_CHECK_OP_RELEASE,
  COOP_CHECK_OP_RENAME,
  COOP_CHECK_OP_REORDER,
  COOP_CHECK_OP_UNPAUSE_EVO,
  COOP_CHECK_OP_UNSPLICE,
} from "#data/elite-redux/coop/coop-shop-check-relay";
import { erRecordAchievementRelease } from "#data/elite-redux/er-achievement-tracker";
import { isErBlackShiny } from "#data/elite-redux/er-black-shinies";
import { getFunModeConfig } from "#data/elite-redux/er-fun-mode";
import { erRecordCoopGiveToPartner } from "#data/elite-redux/er-social-achievement-tracker";
import {
  getMoodyBoonRuntimeProgress,
  getMoodyBoonsForPokemon,
  getMoodyModeState,
  MOODY_BOON_BY_ID,
  MOODY_CURSE_BY_ID,
} from "#data/elite-redux/moody/moody-state";
import type { MoodyBoonInstance, MoodyRarity } from "#data/elite-redux/moody/moody-types";
import { SpeciesFormChangeItemTrigger } from "#data/form-change-triggers";
import { Gender, getGenderColor, getGenderSymbol } from "#data/gender";
import { Button } from "#enums/buttons";
import { ChallengeType } from "#enums/challenge-type";
import { Challenges } from "#enums/challenges";
import { Command } from "#enums/command";
import { FormChangeItem } from "#enums/form-change-item";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon, Pokemon } from "#field/pokemon";
import {
  isPlayerManagedHeldItemTransferable,
  type PokemonFormChangeItemModifier,
  type PokemonHeldItemModifier,
} from "#modifiers/modifier";
import type { PokemonMove } from "#moves/pokemon-move";
import type { CommandPhase } from "#phases/command-phase";
import { ErShinyLabNameFx } from "#sprites/er-shiny-lab-name-fx";
import { getErShinyLabNameStyleForPokemon, getErShinyLabSpriteFxLookForPokemon } from "#sprites/er-shiny-lab-sprite-fx";
import { getVariantTint } from "#sprites/variant";
import type { TurnMove } from "#types/turn-move";
import { FusionPreviewPanel } from "#ui/fusion-preview-panel";
import { MessageUiHandler } from "#ui/message-ui-handler";
import { getMoodyLivePresentationSnapshot, getMoodyPokemonPresentation } from "#ui/moody/moody-live-presentation";
import { type MoodyAttachmentClass, moodyAttachmentClass, moodyProgressLines } from "#ui/moody/moody-presentation";
import { MoveInfoOverlay } from "#ui/move-info-overlay";
import { PokemonIconAnimHelper, PokemonIconAnimMode } from "#ui/pokemon-icon-anim-helper";
import { addBBCodeTextObject, addTextObject, getTextColor } from "#ui/text";
import { addWindow } from "#ui/ui-theme";
import { applyChallenges } from "#utils/challenge-utils";
import { BooleanHolder, getLocalizedSpriteKey, randInt } from "#utils/common";
import { toCamelCase, toTitleCase } from "#utils/strings";
import i18next from "i18next";
import type BBCodeText from "phaser3-rex-plugins/plugins/bbcodetext";

const DISCARD_BUTTON_X = 60;
const DISCARD_BUTTON_X_DOUBLES = 64;
const DISCARD_BUTTON_Y = -73;
const DISCARD_BUTTON_Y_DOUBLES = -58;
const DISCARD_BUTTON_Y_TRIPLES = -33;

/** Resolve vertical focus in the item-management layout for any field width. */
export function resolveItemManageVerticalCursor(
  cursor: number,
  slotCount: number,
  battlerCount: number,
  direction: Button.UP | Button.DOWN,
): number {
  const cancelCursor = Math.max(6, slotCount);
  const discardCursor = cancelCursor + 1;
  const activeCount = Math.min(slotCount, Math.max(1, battlerCount));
  const lastActive = activeCount - 1;
  const hasBench = slotCount > activeCount;

  if (direction === Button.UP) {
    if (cursor === cancelCursor) {
      return hasBench ? slotCount - 1 : discardCursor;
    }
    if (cursor === discardCursor) {
      return lastActive;
    }
    if (hasBench && cursor === activeCount) {
      return discardCursor;
    }
    if (cursor > 0 && cursor < slotCount) {
      return cursor - 1;
    }
    return cancelCursor;
  }

  if (cursor === cancelCursor) {
    return 0;
  }
  if (cursor === discardCursor) {
    return hasBench ? activeCount : cancelCursor;
  }
  if (cursor === lastActive) {
    return discardCursor;
  }
  if (cursor < slotCount - 1) {
    return cursor + 1;
  }
  return cancelCursor;
}

const defaultMessage = i18next.t("partyUiHandler:choosePokemon");

const MOODY_RARITY_COLORS: Readonly<Record<MoodyRarity, number>> = {
  great: 0x4aa3ff,
  ultra: 0xf4d44d,
  rogue: 0xd94b64,
  master: 0xb96cff,
};

const MOODY_RARITY_PRIORITY: Readonly<Record<MoodyRarity, number>> = {
  great: 0,
  ultra: 1,
  rogue: 2,
  master: 3,
};

export interface MoodyPartySlotIndicator {
  rarity: MoodyRarity;
  color: number;
  attachment: MoodyAttachmentClass;
  emblem: string;
  dormant: boolean;
}

export interface MoodyPartySlotPresentation {
  indicators: MoodyPartySlotIndicator[];
  overflow: number;
  summary: string;
  effectLabels: string[];
  effectCount: number;
  curseCount: number;
  borderColor: number;
}

function truncateMoodyLabel(label: string, maxLength: number): string {
  return label.length <= maxLength ? label : `${label.slice(0, Math.max(1, maxLength - 3)).trimEnd()}...`;
}

/** Build the compact party-card representation from the live Moody catalog. */
export function buildMoodyPartySlotPresentation(
  boons: readonly MoodyBoonInstance[],
): MoodyPartySlotPresentation | null {
  const entries = boons
    .map(boon => {
      const definition = MOODY_BOON_BY_ID.get(boon.boonId);
      if (definition == null) {
        return null;
      }
      const evolution =
        boon.evolutionId == null ? null : definition.evolutions.find(candidate => candidate.id === boon.evolutionId);
      const label = evolution?.name ?? `${definition.name}${boon.rank === 2 ? " II" : boon.rank === 3 ? " III" : ""}`;
      return { boon, definition, label };
    })
    .filter(entry => entry != null)
    .toSorted(
      (left, right) =>
        MOODY_RARITY_PRIORITY[right.definition.rarity] - MOODY_RARITY_PRIORITY[left.definition.rarity]
        || left.boon.acquiredAtWave - right.boon.acquiredAtWave
        || left.boon.instanceId.localeCompare(right.boon.instanceId),
    );

  if (entries.length === 0) {
    return null;
  }

  const visibleCount = Math.min(3, entries.length);
  const indicators = entries.slice(0, visibleCount).map(({ boon, definition }) => ({
    rarity: definition.rarity,
    color: MOODY_RARITY_COLORS[definition.rarity],
    attachment: moodyAttachmentClass(definition),
    dormant: boon.dormant === true,
    emblem:
      moodyAttachmentClass(definition) === "slot"
        ? "S"
        : moodyAttachmentClass(definition) === "pair"
          ? "P"
          : moodyAttachmentClass(definition) === "pokemon"
            ? "M"
            : "",
  }));
  const overflow = entries.length - visibleCount;

  const summaryParts: string[] = [];
  for (const entry of entries) {
    const candidate = truncateMoodyLabel(`${entry.boon.dormant ? "[Dormant] " : ""}${entry.label}`, 26);
    const withCandidate = `Boons: ${[...summaryParts, candidate].join(", ")}`;
    if (withCandidate.length > 40 && summaryParts.length > 0) {
      break;
    }
    summaryParts.push(candidate);
    if (withCandidate.length >= 34) {
      break;
    }
  }
  const hiddenSummaryCount = entries.length - summaryParts.length;
  const summary = `Boons: ${summaryParts.join(", ")}${hiddenSummaryCount > 0 ? ` +${hiddenSummaryCount}` : ""}`;

  return {
    indicators,
    overflow,
    summary,
    effectLabels: entries.flatMap(entry => {
      const label = `${entry.boon.dormant ? "[Dormant] " : ""}${entry.label}`;
      const progress = moodyProgressLines(entry.boon, getMoodyBoonRuntimeProgress(entry.boon.instanceId));
      return progress.length === 0 ? [label] : progress.map(line => `${label} - ${line}`);
    }),
    effectCount: entries.length,
    curseCount: 0,
    borderColor: indicators[0].color,
  };
}

export function getMoodyPartySlotPresentation(
  pokemonId: number,
  partySlot: number,
  enabled = getFunModeConfig().moodyMode && getMoodyModeState() != null,
): MoodyPartySlotPresentation | null {
  if (!enabled) {
    return null;
  }
  const state = getMoodyModeState();
  const boons =
    state?.boons.filter(
      boon =>
        boon.target != null
        && (boon.target.pokemonIds?.includes(pokemonId) || boon.target.partySlots?.includes(partySlot)),
    ) ?? getMoodyBoonsForPokemon(pokemonId, partySlot);
  const curses =
    state?.curses.filter(
      curse =>
        curse.target != null
        && (curse.target.pokemonIds?.includes(pokemonId) || curse.target.partySlots?.includes(partySlot)),
    ) ?? [];
  if (boons.length === 0 && curses.length === 0) {
    return null;
  }
  const base = buildMoodyPartySlotPresentation(boons);
  if (curses.length === 0) {
    return base;
  }

  const curseIndicator: MoodyPartySlotIndicator = {
    rarity: "rogue",
    color: 0xb06ac0,
    attachment: "pokemon",
    emblem: "!",
    dormant: false,
  };
  const indicators = [curseIndicator, ...(base?.indicators ?? [])].slice(0, 3);
  const effectCount = boons.length + curses.length;
  const curseLabels = curses.map(curse => MOODY_CURSE_BY_ID.get(curse.curseId)?.name ?? curse.curseId);
  return {
    indicators,
    overflow: Math.max(0, effectCount - indicators.length),
    summary: `${boons.length} boon${boons.length === 1 ? "" : "s"}, ${curses.length} curse${curses.length === 1 ? "" : "s"}`,
    effectLabels: [...(base?.effectLabels ?? []), ...curseLabels],
    effectCount,
    curseCount: curses.length,
    borderColor: curseIndicator.color,
  };
}

export interface MoodyPartyMessageLayout {
  fontSize: string;
  boxHeight: number;
  maxLines: number;
  visibleEffects: number;
}

/** Keep a short single-effect label readable while allowing dense late-run stacks to fit. */
export function resolveMoodyPartyMessageLayout(effectCount: number, textLength: number): MoodyPartyMessageLayout {
  if (effectCount <= 1 && textLength <= 52) {
    return { fontSize: "84px", boxHeight: 30, maxLines: 2, visibleEffects: 4 };
  }
  if (effectCount <= 3 && textLength <= 130) {
    return { fontSize: "68px", boxHeight: 34, maxLines: 3, visibleEffects: 6 };
  }
  if (effectCount <= 6 && textLength <= 260) {
    return { fontSize: "54px", boxHeight: 40, maxLines: 5, visibleEffects: 9 };
  }
  return { fontSize: "44px", boxHeight: 46, maxLines: 7, visibleEffects: 12 };
}

/** Center the actual reserve count instead of reserving vertical space for a hypothetical eight-mon party. */
export function resolvePartySlotY(
  slotIndex: number,
  onFieldCount: number,
  partyCount: number,
  itemManageMode: boolean,
  doubleBattle: boolean,
): number {
  if (slotIndex >= onFieldCount) {
    const benchIndex = slotIndex - onFieldCount;
    const benchCount = Math.max(1, partyCount - onFieldCount);
    const benchTop = -168;
    const benchBottom = -62;
    const benchStep =
      benchCount <= 1
        ? 0
        : Math.min(doubleBattle || onFieldCount >= 3 ? 36 : 30, (benchBottom - benchTop) / (benchCount - 1));
    const usedHeight = benchStep * (benchCount - 1);
    return (benchTop + benchBottom - usedHeight) / 2 + benchIndex * benchStep;
  }
  if (onFieldCount >= 3) {
    return -164 + (itemManageMode ? -2 : 0) + (itemManageMode ? 35 : 37) * slotIndex;
  }
  let y = -148.5;
  if (doubleBattle) {
    y += itemManageMode ? -20 : -8;
  }
  return y + (itemManageMode ? (doubleBattle ? 47 : 55) : 64) * slotIndex;
}

/**
 * Co-op (#633): decode a `COOP_CHECK_OP_*` op code to a stable, greppable name for the
 * relay diagnostic log in {@linkcode PartyUiHandler.coopReportCheckToPhase}. Pure / logging-only.
 */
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

/**
 * Indicates the reason why the party UI is being opened.
 */
export enum PartyUiMode {
  /**
   * Indicates that the party UI is open because of a user-opted switch.  This
   * type of switch can be cancelled.
   */
  SWITCH,
  /**
   * Indicates that the party UI is open because of a faint or other forced
   * switch (eg, move effect). This type of switch cannot be cancelled.
   */
  FAINT_SWITCH,
  /**
   * Indicates that the party UI is open because of a start-of-encounter optional
   * switch. This type of switch can be cancelled.
   */
  // TODO: Rename to PRE_BATTLE_SWITCH
  POST_BATTLE_SWITCH,
  /**
   * Indicates that the party UI is open because of the move Revival Blessing.
   * This selection cannot be cancelled.
   */
  REVIVAL_BLESSING,
  /**
   * Indicates that the party UI is open to select a mon to apply a modifier to.
   * This type of selection can be cancelled.
   */
  MODIFIER,
  /**
   * Indicates that the party UI is open to select a mon to apply a move
   * modifier to (such as an Ether or PP Up).  This type of selection can be cancelled.
   */
  MOVE_MODIFIER,
  /**
   * Indicates that the party UI is open to select a mon and one of its ability
   * slots (active ability or an ER innate) to apply an ability modifier to,
   * such as the ER Ability Randomizer. This type of selection can be cancelled.
   */
  ABILITY_MODIFIER,
  /**
   * Indicates that the party UI is open to select a mon to teach a TM.  This
   * type of selection can be cancelled.
   */
  TM_MODIFIER,
  /**
   * Indicates that the party UI is open to select a mon to remember a move.
   * This type of selection can be cancelled.
   */
  REMEMBER_MOVE_MODIFIER,
  /**
   * ER Learner's Shroom (#404): like REMEMBER_MOVE_MODIFIER, but the move
   * list is EVERYTHING the mon can learn (TMs / tutors / egg moves /
   * reached level-ups) that it doesn't already know.
   */
  ER_LEARNERS_SHROOM_MODIFIER,
  /**
   * ER TM Case: like REMEMBER_MOVE_MODIFIER, but the move list is the mon's
   * COMPATIBLE TM moves (the ER TM/tutor compatibility list) that it doesn't
   * already know.
   */
  ER_TM_CASE_MODIFIER,
  /**
   * Indicates that the party UI is open to transfer items between mons.  This
   * type of selection can be cancelled.
   */
  MODIFIER_TRANSFER,
  /**
   * Indicates that the party UI is open because of a DNA Splicer.  This
   * type of selection can be cancelled.
   */
  SPLICE,
  /**
   * Indicates that the party UI is open to release a party member.  This
   * type of selection can be cancelled.
   */
  RELEASE,
  /**
   * Indicates that the party UI is open to check the team.  This
   * type of selection can be cancelled.
   */
  CHECK,
  /** Moody Borrowed Future: replace only the active lead slots before the committed opening turn. */
  BORROWED_FUTURE_REORDER,
  /**
   * Indicates that the party UI is open to select a party member for an arbitrary effect.
   * This is generally used in for Mystery Encounter or special effects that require the player to select a Pokemon
   */
  SELECT,
  /**
   * Indicates that the party UI is open to select a party member from which items will be discarded.
   * This type of selection can be cancelled.
   */
  DISCARD,
}

export enum PartyOption {
  CANCEL = -1,
  SEND_OUT,
  PASS_BATON,
  REVIVE,
  APPLY,
  TEACH,
  TRANSFER,
  SUMMARY,
  POKEDEX,
  UNPAUSE_EVOLUTION,
  SPLICE,
  UNSPLICE,
  RELEASE,
  RENAME,
  SELECT,
  DISCARD,
  /** ER: out-of-battle party reorder — pick this on a mon to start a swap, then
   * pick it on a second mon to swap their party slots (CHECK mode only). */
  MOVE,
  /** Co-op (#633, P3): hand this mon to the partner (re-attributes its `coopOwner`
   * to the other player's half). Co-op runs only, CHECK mode. */
  GIVE_TO_PARTNER,
  /** Multi-format (triple+): swap this ACTIVE ally's field slot with the commanding mon's
   * (a reposition that consumes the shifter's turn). SWITCH mode, triple+ only. */
  SHIFT,
  SCROLL_UP = 1000,
  SCROLL_DOWN = 1001,
  FORM_CHANGE_ITEM = 2000,
  MOVE_1 = 3000,
  MOVE_2,
  MOVE_3,
  MOVE_4,
  /** ER "5th move slot" consumable raises the move cap to 5 (see Pokemon.getMaxMoveCount). */
  MOVE_5,
  ALL = 4000,
  /** ER ability-slot sub-options. Avalanche slots continue numerically past slot 3. */
  ABILITY_SLOT_0 = 5000,
  ABILITY_SLOT_1,
  ABILITY_SLOT_2,
  ABILITY_SLOT_3,
}

export function isMovePartyOption(option: PartyOption, moveCount: number): boolean {
  const moveIndex = option - PartyOption.MOVE_1;
  return moveIndex >= 0 && moveIndex < moveCount;
}

export type PartySelectCallback = (cursor: number, option: PartyOption) => void;
export type PartyModifierTransferSelectCallback = (
  fromCursor: number,
  index: number,
  itemQuantity?: number,
  toCursor?: number,
) => void;
export type PartyModifierSpliceSelectCallback = (fromCursor: number, toCursor?: number) => void;
export type PokemonSelectFilter = (pokemon: PlayerPokemon) => string | null;
export type PokemonModifierTransferSelectFilter = (
  pokemon: PlayerPokemon,
  modifier: PokemonHeldItemModifier,
) => string | null;
export type PokemonMoveSelectFilter = (pokemonMove: PokemonMove) => string | null;

export class PartyUiHandler extends MessageUiHandler {
  private partyUiMode: PartyUiMode;
  private fieldIndex: number;
  private borrowedFutureLeadCount = 1;

  private partyBg: Phaser.GameObjects.Image;
  private partyContainer: Phaser.GameObjects.Container;
  private partySlotsContainer: Phaser.GameObjects.Container;
  private partySlots: PartySlot[];
  private partyCancelButton: PartyCancelButton;
  private partyDiscardModeButton: PartyDiscardModeButton;
  private partyMessageBox: Phaser.GameObjects.NineSlice;
  private moveInfoOverlay: MoveInfoOverlay;
  private moodyTeamText: Phaser.GameObjects.Text;

  private optionsMode: boolean;
  private optionsScroll: boolean;
  private optionsCursor = 0;
  private optionsScrollCursor = 0;
  private optionsScrollTotal = 0;
  /** This is only public for test/ui/transfer-item.test.ts */
  public optionsContainer: Phaser.GameObjects.Container;
  private optionsBg: Phaser.GameObjects.NineSlice;
  private optionsCursorObj: Phaser.GameObjects.Image | null;
  private options: number[];

  private transferMode: boolean;
  private transferOptionCursor: number;
  private transferCursor: number;
  /** Current quantity selection for every item held by the pokemon selected for the transfer */
  private transferQuantities: number[];
  /** Stack size of every item that the selected pokemon is holding */
  private transferQuantitiesMax: number[];
  /** Whether to transfer all items */
  private transferAll: boolean;

  private lastCursor = 0;
  private lastLeftPokemonCursor = 0;
  private lastRightPokemonCursor = 0;
  private selectCallback: PartySelectCallback | PartyModifierTransferSelectCallback | null;
  private selectFilter: PokemonSelectFilter | PokemonModifierTransferSelectFilter;
  private moveSelectFilter: PokemonMoveSelectFilter;
  private tmMoveId: MoveId;
  private showMovePp: boolean;
  /** Ability Randomizers may target runtime Avalanche slots; capsules may not. */
  private includeAvalancheAbilitySlots = false;

  private iconAnimHandler: PokemonIconAnimHelper;

  private blockInput: boolean;

  public static FilterAll = (_pokemon: PlayerPokemon) => null;

  public static FilterNonFainted = (pokemon: PlayerPokemon) => {
    if (pokemon.isFainted()) {
      return i18next.t("partyUiHandler:noEnergy", { pokemonName: getPokemonNameWithAffix(pokemon, false) });
    }
    return null;
  };

  public static FilterFainted = (pokemon: PlayerPokemon) => {
    if (!pokemon.isFainted()) {
      return i18next.t("partyUiHandler:hasEnergy", { pokemonName: getPokemonNameWithAffix(pokemon, false) });
    }
    return null;
  };

  /**
   * For consistency reasons, this looks like the above filters. However this is used only internally and is always enforced for switching.
   * @param pokemon The pokemon to check.
   * @returns
   */
  private FilterChallengeLegal = (pokemon: PlayerPokemon) => {
    const challengeAllowed = new BooleanHolder(true);
    applyChallenges(ChallengeType.POKEMON_IN_BATTLE, pokemon, challengeAllowed);
    if (!challengeAllowed.value) {
      return i18next.t("partyUiHandler:cantBeUsed", { pokemonName: getPokemonNameWithAffix(pokemon, false) });
    }
    return null;
  };

  private static FilterAllMoves = (_pokemonMove: PokemonMove) => null;

  public static FilterItemMaxStacks = (pokemon: PlayerPokemon, modifier: PokemonHeldItemModifier) => {
    const matchingModifier = globalScene.findModifier(
      m => m.is("PokemonHeldItemModifier") && m.pokemonId === pokemon.id && m.matchType(modifier),
    ) as PokemonHeldItemModifier;
    if (matchingModifier && matchingModifier.stackCount === matchingModifier.getMaxStackCount()) {
      return i18next.t("partyUiHandler:tooManyItems", { pokemonName: getPokemonNameWithAffix(pokemon, false) });
    }
    return null;
  };

  public static NoEffectMessage = i18next.t("partyUiHandler:anyEffect");

  private localizedOptions = [
    PartyOption.SEND_OUT,
    PartyOption.SUMMARY,
    PartyOption.POKEDEX,
    PartyOption.CANCEL,
    PartyOption.APPLY,
    PartyOption.RELEASE,
    PartyOption.TEACH,
    PartyOption.SPLICE,
    PartyOption.UNSPLICE,
    PartyOption.REVIVE,
    PartyOption.TRANSFER,
    PartyOption.UNPAUSE_EVOLUTION,
    PartyOption.PASS_BATON,
    PartyOption.RENAME,
    PartyOption.SELECT,
  ];

  constructor() {
    super(UiMode.PARTY);
  }

  /** ER (#560): live fusion preview, active only while a base is locked in SPLICE. */
  private fusionPreviewPanel: FusionPreviewPanel = new FusionPreviewPanel();
  private fusionPreviewActive = false;

  setup() {
    const ui = this.getUi();

    const partyContainer = globalScene.add.container(0, 0);
    partyContainer.setName("party");
    partyContainer.setVisible(false);
    ui.add(partyContainer);

    this.partyContainer = partyContainer;

    this.partyBg = globalScene.add.image(0, 0, "party_bg");
    this.partyBg.setName("img-party-bg");
    partyContainer.add(this.partyBg);

    this.partyBg.setOrigin(0, 1);

    this.moodyTeamText = addTextObject(7, -178, "", TextStyle.PARTY, {
      fontSize: "26px",
      fixedWidth: 250 * 6,
      maxLines: 1,
    })
      .setOrigin(0, 0)
      .setVisible(false);
    partyContainer.add(this.moodyTeamText);

    const partySlotsContainer = globalScene.add.container(0, 0);
    partySlotsContainer.setName("party-slots");
    partyContainer.add(partySlotsContainer);

    this.partySlotsContainer = partySlotsContainer;

    const partyMessageBoxContainer = globalScene.add.container(0, -32);
    partyMessageBoxContainer.setName("party-msg-box");
    partyContainer.add(partyMessageBoxContainer);

    const partyMessageBox = addWindow(1, 31, 262, 30);
    partyMessageBox.setName("window-party-msg-box");
    partyMessageBox.setOrigin(0, 1);
    partyMessageBoxContainer.add(partyMessageBox);

    this.partyMessageBox = partyMessageBox;

    const partyMessageText = addTextObject(10, 8, defaultMessage, TextStyle.WINDOW, {
      maxLines: 2,
      wordWrap: { width: 1440 },
    });
    partyMessageText.setName("text-party-msg");

    partyMessageText.setOrigin(0);
    partyMessageBoxContainer.add(partyMessageText);

    this.message = partyMessageText;

    const partyCancelButton = new PartyCancelButton(291, -16);
    partyContainer.add(partyCancelButton);

    this.partyCancelButton = partyCancelButton;

    this.optionsContainer = globalScene.add.container(globalScene.scaledCanvas.width - 1, -1);
    partyContainer.add(this.optionsContainer);

    this.iconAnimHandler = new PokemonIconAnimHelper();
    this.iconAnimHandler.setup();

    const partyDiscardModeButton = new PartyDiscardModeButton(DISCARD_BUTTON_X, DISCARD_BUTTON_Y, this);
    partyContainer.add(partyDiscardModeButton);
    this.partyDiscardModeButton = partyDiscardModeButton;

    // prepare move overlay
    this.moveInfoOverlay = new MoveInfoOverlay({
      top: true,
      x: 1,
      y: -MoveInfoOverlay.getHeight() - 1,
      width: globalScene.scaledCanvas.width / 2 - 30,
    });
    ui.add(this.moveInfoOverlay);

    this.fusionPreviewPanel.setup();
    // ER (#562): the panel's on-screen Fuse / Switch buttons (mobile touch). B
    // still cancels, so there is no on-screen Back button.
    this.fusionPreviewPanel.setActions(
      () => this.confirmFusionPreview(),
      () => {
        this.switchFusionOrder();
      },
    );

    this.options = [];

    this.partySlots = [];
  }

  show(args: any[]): boolean {
    if (args.length === 0 || this.active) {
      return false;
    }

    super.show(args);

    // reset the infoOverlay
    this.moveInfoOverlay.clear();

    this.partyUiMode = args[0] as PartyUiMode;

    this.fieldIndex = args.length > 1 ? (args[1] as number) : -1;
    this.borrowedFutureLeadCount =
      this.partyUiMode === PartyUiMode.BORROWED_FUTURE_REORDER
        ? Math.max(1, Math.min(globalScene.getPlayerParty().length, this.fieldIndex))
        : 1;

    this.selectCallback = args.length > 2 && args[2] instanceof Function ? args[2] : undefined;
    this.selectFilter =
      args.length > 3 && args[3] instanceof Function ? (args[3] as PokemonSelectFilter) : PartyUiHandler.FilterAll;
    this.moveSelectFilter =
      args.length > 4 && args[4] instanceof Function
        ? (args[4] as PokemonMoveSelectFilter)
        : PartyUiHandler.FilterAllMoves;
    this.tmMoveId = args.length > 5 && args[5] ? args[5] : MoveId.NONE;
    this.showMovePp = args.length > 6 && args[6];
    this.includeAvalancheAbilitySlots = args.length > 7 && args[7] === true;

    this.partyContainer.setVisible(true);
    const multiFormat = globalScene.currentBattle.getBattlerCount() > 1;
    if (this.isItemManageMode()) {
      this.partyBg.setTexture(`party_bg${multiFormat ? "_double_manage" : ""}`);
    } else {
      this.partyBg.setTexture(`party_bg${multiFormat ? "_double" : ""}`);
    }

    this.populatePartySlots();
    this.refreshMoodyTeamStrip();
    // If we are currently transferring items, set the icon to its proper state and reveal the button.
    if (this.isItemManageMode()) {
      this.partyDiscardModeButton.toggleIcon(this.partyUiMode as PartyUiMode.MODIFIER_TRANSFER | PartyUiMode.DISCARD);
    }
    this.showPartyText();
    this.setCursor(0);

    return true;
  }

  private refreshMoodyTeamStrip(): void {
    this.moodyTeamText.setVisible(false);
  }

  private processSummaryOption(pokemon: Pokemon): boolean {
    const ui = this.getUi();
    ui.playSelect();
    if (!globalScene.gameMode.isCoop) {
      ui.setModeWithoutClear(UiMode.SUMMARY, pokemon).then(() => this.clearOptions());
      return true;
    }

    // A reward-owned PARTY selector is itself installed through a bounded transition. Its nested
    // Summary open must obey the same rule: under a throttled renderer the ordinary fade callback can
    // be lost, leaving the PARTY action latch consumed while SUMMARY never becomes actionable. Fence the
    // open to the exact phase and still-active PARTY handler, preserve that handler underneath the local
    // inspection overlay, and let the shared UI transition seam force-install after the bounded deadline.
    const owningPhase = globalScene.phaseManager.getCurrentPhase();
    const stillOwnsPartySurface = (): boolean =>
      globalScene.phaseManager.getCurrentPhase() === owningPhase && ui.getMode() === UiMode.PARTY && this.active;
    ui.setModeWithoutClearBoundedWhen(UiMode.SUMMARY, 2_000, stillOwnsPartySurface, pokemon).then(result => {
      coopLog(
        "party",
        `nested SUMMARY transition ${result} phaseCurrent=${globalScene.phaseManager.getCurrentPhase() === owningPhase}`,
      );
      if (result !== "superseded") {
        this.clearOptions();
      }
    });
    return true;
  }

  private processPokedexOption(pokemon: Pokemon): boolean {
    const ui = this.getUi();
    ui.playSelect();
    const attributes = {
      shiny: pokemon.shiny,
      variant: pokemon.variant,
      form: pokemon.formIndex,
      female: pokemon.gender === Gender.FEMALE,
    };
    ui.setOverlayMode(UiMode.POKEDEX_PAGE, pokemon.species, attributes).then(() => this.clearOptions());
    return true;
  }

  private processUnpauseEvolutionOption(pokemon: Pokemon): boolean {
    const ui = this.getUi();
    this.clearOptions();
    ui.playSelect();
    pokemon.pauseEvolutions = !pokemon.pauseEvolutions;
    // Co-op (#633 B9b): relay the toggle so the watcher mirrors it (pauseEvolutions is not hashed,
    // but relaying it keeps the common path convergent ahead of the ME-terminal heal).
    this.coopReportCheckToPhase(COOP_CHECK_OP_UNPAUSE_EVO, [this.cursor]);
    this.showText(
      i18next.t(pokemon.pauseEvolutions ? "partyUiHandler:pausedEvolutions" : "partyUiHandler:unpausedEvolutions", {
        pokemonName: getPokemonNameWithAffix(pokemon, false),
      }),
      undefined,
      () => this.showText("", 0),
      null,
      true,
    );
    return true;
  }

  private processUnspliceOption(pokemon: PlayerPokemon): boolean {
    const ui = this.getUi();
    this.clearOptions();
    ui.playSelect();
    this.showText(
      i18next.t("partyUiHandler:unspliceConfirmation", {
        fusionName: pokemon.fusionSpecies?.name,
        pokemonName: pokemon.getName(),
      }),
      null,
      () => {
        ui.setModeWithoutClear(
          UiMode.CONFIRM,
          () => {
            const fusionName = pokemon.getName();
            // Co-op (#633 B9b): capture the slot BEFORE unfuse mutates, relay inside the .then so the
            // watcher's unfuse runs after ours (both async; a brief skew self-heals via the checksum).
            const unspliceSlot = globalScene.getPlayerParty().indexOf(pokemon);
            pokemon.unfuse().then(() => {
              this.clearPartySlots();
              this.populatePartySlots();
              ui.setMode(UiMode.PARTY);
              this.coopReportCheckToPhase(COOP_CHECK_OP_UNSPLICE, [unspliceSlot]);
              this.showText(
                i18next.t("partyUiHandler:wasReverted", {
                  fusionName,
                  pokemonName: pokemon.getName(false),
                }),
                undefined,
                () => {
                  ui.setMode(UiMode.PARTY);
                  this.showText("", 0);
                },
                null,
                true,
              );
            });
          },
          () => {
            ui.setMode(UiMode.PARTY);
            this.showText("", 0);
          },
        );
      },
    );
    return true;
  }

  private processReleaseOption(pokemon: Pokemon): boolean {
    const ui = this.getUi();
    this.clearOptions();
    ui.playSelect();
    // In release mode, we do not ask for confirmation when clicking release.
    if (this.partyUiMode === PartyUiMode.RELEASE) {
      this.doRelease(this.cursor);
      return true;
    }
    if (this.cursor >= globalScene.currentBattle.getBattlerCount() || !pokemon.isAllowedInBattle()) {
      this.blockInput = true;
      this.showText(
        i18next.t("partyUiHandler:releaseConfirmation", {
          pokemonName: getPokemonNameWithAffix(pokemon, false),
        }),
        null,
        () => {
          this.blockInput = false;
          ui.setModeWithoutClear(
            UiMode.CONFIRM,
            () => {
              ui.setMode(UiMode.PARTY);
              this.doRelease(this.cursor);
            },
            () => {
              ui.setMode(UiMode.PARTY);
              this.showText("", 0);
            },
          );
        },
      );
    } else {
      this.showText(i18next.t("partyUiHandler:releaseInBattle"), null, () => this.showText("", 0), null, true);
    }
    return true;
  }

  private processRenameOption(pokemon: Pokemon): boolean {
    const ui = this.getUi();
    this.clearOptions();
    ui.playSelect();
    ui.setModeWithoutClear(
      UiMode.RENAME_POKEMON,
      {
        buttonActions: [
          (nickname: string) => {
            ui.playSelect();
            pokemon.nickname = nickname;
            pokemon.updateInfo();
            this.clearPartySlots();
            this.populatePartySlots();
            ui.setMode(UiMode.PARTY);
            // Co-op (#633 B9b): relay the new nickname as codepoints (round-trips non-BMP / emoji
            // via String.fromCodePoint on the watcher). nickname is not hashed, but relaying it
            // keeps the common path convergent ahead of the ME-terminal field heal.
            this.coopReportCheckToPhase(COOP_CHECK_OP_RENAME, [
              this.cursor,
              ...[...nickname].map(c => c.codePointAt(0) ?? 0),
            ]);
          },
          () => {
            ui.setMode(UiMode.PARTY);
          },
        ],
      },
      pokemon,
    );
    return true;
  }

  // TODO: Does this need to check that selectCallback exists?
  private processTransferOption(): boolean {
    const ui = this.getUi();
    if (this.transferCursor !== this.cursor) {
      if (this.transferAll) {
        this.getTransferrableItemsFromPokemon(globalScene.getPlayerParty()[this.transferCursor]).forEach(
          (_, i, array) => {
            const invertedIndex = array.length - 1 - i;
            (this.selectCallback as PartyModifierTransferSelectCallback)(
              this.transferCursor,
              invertedIndex,
              this.transferQuantitiesMax[invertedIndex],
              this.cursor,
            );
          },
        );
      } else {
        (this.selectCallback as PartyModifierTransferSelectCallback)(
          this.transferCursor,
          this.transferOptionCursor,
          this.transferQuantities[this.transferOptionCursor],
          this.cursor,
        );
      }
    }
    this.clearTransfer();
    this.clearOptions();
    ui.playSelect();
    return true;
  }

  // TODO: This will be largely changed with the modifier rework
  private processModifierTransferModeInput(pokemon: PlayerPokemon) {
    const ui = this.getUi();
    const option = this.options[this.optionsCursor];
    const allItems = this.getTransferrableItemsFromPokemon(pokemon);
    // get the index of the "All" option.
    const allCursorIndex = allItems.length;

    if (this.transferMode && option === PartyOption.TRANSFER) {
      return this.processTransferOption();
    }

    // TODO: Revise this condition
    if (!this.transferMode) {
      this.startTransfer();

      let ableToTransferText: string;
      for (let p = 0; p < globalScene.getPlayerParty().length; p++) {
        // this for loop goes through each of the party pokemon
        const newPokemon = globalScene.getPlayerParty()[p];
        // this next bit checks to see if the the selected item from the original transfer pokemon exists on the new pokemon `p`
        // this returns `undefined` if the new pokemon doesn't have the item at all, otherwise it returns the `pokemonHeldItemModifier` for that item
        const matchingModifiers: (PokemonHeldItemModifier | undefined)[] = [];
        if (this.transferOptionCursor === allCursorIndex) {
          // if "All" is selected, check all items
          for (const item of allItems) {
            matchingModifiers.push(
              globalScene.findModifier(
                m => m.is("PokemonHeldItemModifier") && m.pokemonId === newPokemon.id && m.matchType(item),
              ) as PokemonHeldItemModifier | undefined,
            );
          }
        } else {
          // otherwise only check the selected item
          matchingModifiers.push(
            globalScene.findModifier(
              m =>
                m.is("PokemonHeldItemModifier")
                && m.pokemonId === newPokemon.id
                && m.matchType(allItems[this.transferOptionCursor]),
            ) as PokemonHeldItemModifier | undefined,
          );
        }
        const hasMatchingModifier = matchingModifiers.some(m => m !== undefined); // checks if any items match
        const partySlot = this.partySlots.find(m => m.getPokemon() === newPokemon)!; // this gets pokemon [p] for us
        if (p === this.transferCursor) {
          // this relates to the transfer pokemon. We set the text to be blank so there's no "Able"/"Not able" text
          ableToTransferText = "";
          // this skips adding the able/not able labels on the pokemon doing the transfer
        } else if (hasMatchingModifier) {
          // if matchingModifier exists then the item exists on the new pokemon
          ableToTransferText = i18next.t("partyUiHandler:notAble"); // start with not able
          /** The amount of items that can be transferred in the `All` option */
          let ableAmount = 0;
          for (const modifier of matchingModifiers) {
            if (!modifier || modifier.getCountUnderMax() > 0) {
              // if the modifier doesn't exist, or the stack count isn't at max, then we can transfer at least 1 stack
              ableToTransferText = i18next.t("partyUiHandler:able");
              ableAmount++;
            }
          }
          // only show the amount if an item can be transferred and there are multiple items
          ableToTransferText += ableAmount && matchingModifiers.length > 1 ? ` (${ableAmount})` : "";
        } else {
          // if no item matches, that means the pokemon doesn't have any of the item, and we need to show "Able"
          ableToTransferText = i18next.t("partyUiHandler:able");
          // only show the amount if there are multiple items
          ableToTransferText += matchingModifiers.length > 1 ? ` (${matchingModifiers.length})` : "";
        }
        partySlot.slotHpLabel.setVisible(false);
        partySlot.slotHpBar.setVisible(false);
        partySlot.slotHpOverlay.setVisible(false);
        partySlot.slotHpText.setVisible(false);
        partySlot.slotDescriptionLabel.setText(ableToTransferText);
        partySlot.slotDescriptionLabel.setVisible(true);
      }
      this.clearOptions();
      ui.playSelect();
      return true;
    }

    if (option === PartyOption.SUMMARY) {
      return this.processSummaryOption(pokemon);
    }
    if (option === PartyOption.POKEDEX) {
      return this.processPokedexOption(pokemon);
    }
    if (option === PartyOption.UNPAUSE_EVOLUTION) {
      return this.processUnpauseEvolutionOption(pokemon);
    }
    if (option === PartyOption.RENAME) {
      return this.processRenameOption(pokemon);
    }

    return false;
  }

  // TODO: Might need to check here for when this.transferMode is active.
  private processModifierTransferModeLeftRightInput(button: Button) {
    if (!this.isItemManageMode()) {
      return false;
    }
    let success = false;
    const option = this.options[this.optionsCursor];
    if (button === Button.LEFT) {
      /** Decrease quantity for the current item and update UI */
      this.transferQuantities[option] =
        this.transferQuantities[option] === 1
          ? this.transferQuantitiesMax[option]
          : this.transferQuantities[option] - 1;
      this.updateOptions();
      success = this.setCursor(
        this.optionsCursor,
      ); /** Place again the cursor at the same position. Necessary, otherwise the cursor disappears */
    }
    if (button === Button.RIGHT) {
      /** Increase quantity for the current item and update UI */
      this.transferQuantities[option] =
        this.transferQuantities[option] === this.transferQuantitiesMax[option]
          ? 1
          : this.transferQuantities[option] + 1;
      this.updateOptions();
      success = this.setCursor(
        this.optionsCursor,
      ); /** Place again the cursor at the same position. Necessary, otherwise the cursor disappears */
    }
    return success;
  }

  // TODO: Might need to check here for when this.transferMode is active.
  private processModifierTransferModeUpDownInput(button: Button.UP | Button.DOWN) {
    let success = false;
    const option = this.options[this.optionsCursor];

    if (this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER) {
      if (option !== PartyOption.ALL) {
        this.transferQuantities[option] = this.transferQuantitiesMax[option];
      }
      this.updateOptions();
    }
    success = this.moveOptionCursor(button);

    return success;
  }

  private processDiscardMenuInput(pokemon: PlayerPokemon) {
    const ui = this.getUi();
    const option = this.options[this.optionsCursor];
    this.clearOptions();

    this.blockInput = true;
    this.showText(i18next.t("partyUiHandler:discardConfirmation"), null, () => {
      this.blockInput = false;
      ui.setModeWithoutClear(
        UiMode.CONFIRM,
        () => {
          ui.setMode(UiMode.PARTY);
          this.doDiscard(option, pokemon);
        },
        () => {
          ui.setMode(UiMode.PARTY);
          this.showPartyText();
        },
      );
    });

    return true;
  }

  private doDiscard(option: PartyOption, pokemon: PlayerPokemon) {
    const itemModifiers = this.getTransferrableItemsFromPokemon(pokemon);
    this.clearOptions();

    if (option === PartyOption.ALL) {
      // Discard all currently held items
      for (let i = 0; i < itemModifiers.length; i++) {
        globalScene.tryDiscardHeldItemModifier(itemModifiers[i], this.transferQuantities[i]);
      }
    } else {
      // Discard the currently selected item
      globalScene.tryDiscardHeldItemModifier(itemModifiers[option], this.transferQuantities[option]);
    }
  }

  private moveOptionCursor(button: Button.UP | Button.DOWN): boolean {
    if (button === Button.UP) {
      return this.setCursor(this.optionsCursor ? this.optionsCursor - 1 : this.options.length - 1);
    }
    return this.setCursor(this.optionsCursor < this.options.length - 1 ? this.optionsCursor + 1 : 0);
  }

  /** True for the move-picking modifier modes (Memory Mushroom family). */
  private isRememberMoveLikeMode(): boolean {
    return (
      this.partyUiMode === PartyUiMode.REMEMBER_MOVE_MODIFIER
      || this.partyUiMode === PartyUiMode.ER_LEARNERS_SHROOM_MODIFIER
      || this.partyUiMode === PartyUiMode.ER_TM_CASE_MODIFIER
    );
  }

  /** The selectable move list for the current remember-move-like mode. */
  private getRememberableMoves(pokemon: PlayerPokemon): MoveId[] {
    if (this.partyUiMode === PartyUiMode.ER_LEARNERS_SHROOM_MODIFIER) {
      return pokemon.getErLearnableShroomMoves();
    }
    if (this.partyUiMode === PartyUiMode.ER_TM_CASE_MODIFIER) {
      return pokemon.getErTmCaseMoves();
    }
    return pokemon.getLearnableLevelMoves();
  }

  private processRememberMoveModeInput(pokemon: PlayerPokemon) {
    const ui = this.getUi();
    const option = this.options[this.optionsCursor];

    // clear overlay on cancel
    this.moveInfoOverlay.clear();
    const filterResult = (this.selectFilter as PokemonSelectFilter)(pokemon);
    if (filterResult === null) {
      this.selectCallback?.(this.cursor, option);
      this.clearOptions();
    } else {
      this.clearOptions();
      this.showText(filterResult as string, undefined, () => this.showText("", 0), undefined, true);
    }
    ui.playSelect();
    return true;
  }

  private processRememberMoveModeUpDownInput(button: Button.UP | Button.DOWN) {
    let success = false;

    success = this.moveOptionCursor(button);

    // show move description
    const option = this.options[this.optionsCursor];
    const pokemon = globalScene.getPlayerParty()[this.cursor];
    const move = allMoves[this.getRememberableMoves(pokemon)[option]];
    if (move) {
      this.moveInfoOverlay.show(move);
    } else {
      // or hide the overlay, in case it's the cancel button
      this.moveInfoOverlay.clear();
    }

    return success;
  }

  private getTransferrableItemsFromPokemon(pokemon: PlayerPokemon) {
    return globalScene.findModifiers(
      m => m.is("PokemonHeldItemModifier") && isPlayerManagedHeldItemTransferable(m) && m.pokemonId === pokemon.id,
    ) as PokemonHeldItemModifier[];
  }

  /**
   * Co-op battle control (#633, P2): block any party mon that belongs to the
   * PARTNER's half when this party screen was opened to switch FOR the local
   * player's field slot. Centralized here so the single gate covers BOTH switch
   * paths - the voluntary POKEMON command (command-ui-handler opens PARTY with the
   * commanding mon's field index) and the forced faint-switch (switch-phase opens
   * PARTY with the fainted slot's field index). Both store the field index in
   * `this.fieldIndex`, so the owner of THAT slot is the only half a switch may pull
   * from. Returns an i18n block string for a partner-owned mon, else `null`.
   * Outside a co-op run (or with no live session) it never blocks anything, so
   * solo + every other mode is untouched.
   */
  private coopSwitchFilter(pokemon: PlayerPokemon): string | null {
    if (!globalScene.gameMode.isCoop || this.fieldIndex < 0) {
      return null;
    }
    // M5 (#633): the slot's owner is resolved from the mon actually IN the slot (N-ready tag-based
    // resolver), not the fixed 2-player slot map - correct even after a slot reorder. Uses the PURE
    // coop-session resolver directly (NOT the coop-runtime adapter): importing coop-runtime here
    // closes a module-init cycle (ui -> runtime -> battle-engine -> pokemon -> abilities -> ui)
    // that leaves AbAttr undefined at class-extends time.
    const slotOwner = coopOwnerOfFieldSlot(globalScene.getPlayerField(), this.fieldIndex);
    if (!coopSwitchBlocksMonForOwner(slotOwner, pokemon.coopOwner)) {
      return null;
    }
    return i18next.t("partyUiHandler:coopPartnerMon", {
      pokemonName: getPokemonNameWithAffix(pokemon, false),
    });
  }

  private getFilterResult(option: number, pokemon: PlayerPokemon): string | null {
    let filterResult: string | null;
    if (option !== PartyOption.TRANSFER && option !== PartyOption.SPLICE) {
      filterResult = (this.selectFilter as PokemonSelectFilter)(pokemon);
      if (filterResult === null && (option === PartyOption.SEND_OUT || option === PartyOption.PASS_BATON)) {
        filterResult = this.FilterChallengeLegal(pokemon);
        if (filterResult === null) {
          filterResult = this.coopSwitchFilter(pokemon);
        }
      }
      if (filterResult === null && this.partyUiMode === PartyUiMode.MOVE_MODIFIER) {
        filterResult = this.moveSelectFilter(pokemon.moveset[option - PartyOption.MOVE_1]);
      }
    } else {
      filterResult = (this.selectFilter as PokemonModifierTransferSelectFilter)(
        pokemon,
        this.getTransferrableItemsFromPokemon(globalScene.getPlayerParty()[this.transferCursor])[
          this.transferOptionCursor
        ],
      );
    }
    return filterResult;
  }

  private processActionButtonForOptions(option: PartyOption) {
    const ui = this.getUi();
    if (option === PartyOption.CANCEL) {
      return this.processOptionMenuInput(Button.CANCEL);
    }

    // If the input has been already processed we are done, otherwise move on until the correct option is found
    const pokemon = globalScene.getPlayerParty()[this.cursor];

    // TODO: Careful about using success for the return values here. Find a better way
    // PartyOption.ALL, and options specific to the mode (held items)
    if (this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER) {
      return this.processModifierTransferModeInput(pokemon);
    }

    if (this.partyUiMode === PartyUiMode.DISCARD) {
      return this.processDiscardMenuInput(pokemon);
    }

    // options specific to the mode (moves)
    if (this.isRememberMoveLikeMode()) {
      return this.processRememberMoveModeInput(pokemon);
    }

    // These are the options that do not involve a callback
    if (option === PartyOption.SUMMARY) {
      return this.processSummaryOption(pokemon);
    }
    if (option === PartyOption.POKEDEX) {
      return this.processPokedexOption(pokemon);
    }
    if (option === PartyOption.UNPAUSE_EVOLUTION) {
      return this.processUnpauseEvolutionOption(pokemon);
    }
    if (option === PartyOption.UNSPLICE) {
      return this.processUnspliceOption(pokemon);
    }
    if (option === PartyOption.RENAME) {
      return this.processRenameOption(pokemon);
    }
    // This is only relevant for PartyUiMode.CHECK
    // TODO: This risks hitting the other options (.MOVE_i and ALL) so does it? Do we need an extra check?
    if (
      option >= PartyOption.FORM_CHANGE_ITEM
      && globalScene.phaseManager.getCurrentPhase().is("SelectModifierPhase")
      && this.partyUiMode === PartyUiMode.CHECK
    ) {
      const formChangeItemModifiers = this.getFormChangeItemsModifiers(pokemon);
      const modifier = formChangeItemModifiers[option - PartyOption.FORM_CHANGE_ITEM];
      modifier.active = !modifier.active;
      if (globalScene.gameMode.isFun && getFunModeConfig().megaMode) {
        // Fun Mega Mode stores pseudo-Mega identity/stats outside the ordinary form registry.
        // Toggling only the modifier flag left that state applied forever, so route the toggle
        // through the modifier's state-aware apply path.
        modifier.apply(pokemon, modifier.active);
      } else {
        globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeItemTrigger, false, true);
      }
      // Co-op (#633 B9b): relay the form toggle so the watcher resolves the SAME modifier (same
      // index into its identical, FIFO-synced form-change-item list) and fires the identical
      // trigger - keeping the hashed formIndex in sync. The watcher replicates
      // getFormChangeItemsModifiers' filtered ordering in applyRelayedCheckOp.
      this.coopReportCheckToPhase(COOP_CHECK_OP_FORM_ITEM, [this.cursor, option - PartyOption.FORM_CHANGE_ITEM]);
    }

    // This is processed before the filter result since releasing does not depend on status.
    if (option === PartyOption.RELEASE) {
      return this.processReleaseOption(pokemon);
    }

    // If the pokemon is filtered out for this option, we cannot continue
    const filterResult = this.getFilterResult(option, pokemon);
    if (filterResult) {
      this.clearOptions();
      this.showText(filterResult as string, undefined, () => this.showText("", 0), undefined, true);
      return true;
    }

    // For what modes is a selectCallback needed?
    // PartyUiMode.SELECT (SELECT)
    // PartyUiMode.RELEASE (RELEASE)
    // PartyUiMode.FAINT_SWITCH (SEND_OUT or PASS_BATON (?))
    // PartyUiMode.REVIVAL_BLESSING (REVIVE)
    // PartyUiMode.MODIFIER_TRANSFER (held items, and ALL)
    // PartyUiMode.CHECK --- no specific option, only relevant on cancel?
    // PartyUiMode.SPLICE (SPLICE)
    // PartyUiMode.MOVE_MODIFIER (MOVE_1, MOVE_2, MOVE_3, MOVE_4)
    // PartyUiMode.TM_MODIFIER (TEACH)
    // PartyUiMode.REMEMBER_MOVE_MODIFIER (no specific option, callback is invoked when selecting a move)
    // PartyUiMode.MODIFIER (APPLY option)
    // PartyUiMode.POST_BATTLE_SWITCH (SEND_OUT)

    // These are the options that need a callback
    if (this.partyUiMode === PartyUiMode.SPLICE) {
      if (option === PartyOption.SPLICE) {
        (this.selectCallback as PartyModifierSpliceSelectCallback)(this.transferCursor, this.cursor);
        this.clearTransfer();
      } else if (option === PartyOption.APPLY) {
        this.startTransfer();
      }
      this.clearOptions();
      ui.playSelect();
      return true;
    }

    // ER: out-of-battle party reorder (CHECK mode). The first MOVE picks the source
    // mon (enter transferMode, mirroring SPLICE); the second MOVE on a DIFFERENT mon
    // swaps their party slots. The new order is in `getPlayerParty()` and serializes
    // with the session at the next save (wave end / Save & Quit).
    if (
      (this.partyUiMode === PartyUiMode.CHECK || this.partyUiMode === PartyUiMode.BORROWED_FUTURE_REORDER)
      && option === PartyOption.MOVE
    ) {
      if (this.transferMode) {
        const party = globalScene.getPlayerParty();
        const src = this.transferCursor;
        const dst = this.cursor;
        this.clearTransfer(); // un-highlight the source slot BEFORE rebuilding slots
        const fieldSize = globalScene.currentBattle?.getBattlerCount() ?? 1;
        [party[src], party[dst]] = [party[dst], party[src]];
        let presentationReady: Promise<number> | undefined;
        if (src < fieldSize || dst < fieldSize) {
          // The authoritative CHECK result captures the live field immediately when it is relayed. Do not
          // publish that result while the promoted bench battler is still loading: `isOnField()` would be
          // false in the immutable carrier and the watcher would correctly hide the new lead forever. Keep
          // PARTY input blocked until the exact visual field is ready, and give the owning reward phase the
          // same promise so it can publish under its captured runtime rather than this async UI callback's
          // ambient global context.
          this.blockInput = true;
          presentationReady = settleCoopPartyReorderPresentationReady(globalScene, fieldSize);
          void presentationReady.then(
            () => {
              this.blockInput = false;
            },
            error => {
              this.blockInput = false;
              coopLog("party", `OWNER party-reorder presentation retained old field: ${String(error)}`);
            },
          );
        }
        this.populatePartySlots(); // re-render the list in the new order
        // Co-op (#633 B9b): relay the resolved swap so the watcher mirrors it on its identical party.
        this.coopReportCheckToPhase(COOP_CHECK_OP_REORDER, [src, dst], presentationReady);
      } else {
        this.startTransfer();
      }
      this.clearOptions();
      ui.playSelect();
      return true;
    }

    // Co-op (#633, P3): hand the selected mon to the partner. Re-attributes its
    // coopOwner to the other half and re-orders the party so the field leads stay
    // host/guest, then re-renders the list. The new ownership serializes with the
    // session at the next save.
    if (option === PartyOption.GIVE_TO_PARTNER) {
      // Co-op (#633 B9b): capture the giver's slot BEFORE the give re-interleaves the party, so the
      // watcher resolves the same mon and reproduces the identical flip + reorder.
      const givenSlot = this.cursor;
      const given = coopGiveMonToPartner(pokemon);
      this.clearOptions();
      if (given.ok) {
        this.populatePartySlots();
        ui.playSelect();
        // #900 Generous Soul: unlock on the giver's client (pure local observer).
        erRecordCoopGiveToPartner();
        this.coopReportCheckToPhase(COOP_CHECK_OP_GIVE, [givenSlot]);
      } else {
        ui.playError();
      }
      return true;
    }

    // Multi-format (triple+): the SHIFT option repositions by swapping this active ally's field
    // slot with the commanding mon's. There is no callback - it writes a SHIFT turn command on the
    // commanding slot (consuming its turn) and ends the command phase, exactly like a switch.
    if (option === PartyOption.SHIFT && this.partyUiMode === PartyUiMode.SWITCH) {
      this.clearOptions();
      (globalScene.phaseManager.getCurrentPhase() as CommandPhase).handleCommand(Command.SHIFT, this.cursor);
      return true;
    }

    // This is used when switching out using the Pokemon command (possibly holding a Baton held item). In this case there is no callback.
    if (
      (option === PartyOption.PASS_BATON || option === PartyOption.SEND_OUT)
      && this.partyUiMode === PartyUiMode.SWITCH
    ) {
      this.clearOptions();
      (globalScene.phaseManager.getCurrentPhase() as CommandPhase).handleCommand(
        Command.POKEMON,
        this.cursor,
        option === PartyOption.PASS_BATON,
      );
    }

    const abilitySlotOption =
      this.partyUiMode === PartyUiMode.ABILITY_MODIFIER
      && this.getAbilityModifierSlots(pokemon).some(({ slot }) => PartyOption.ABILITY_SLOT_0 + slot === option);
    if (
      ([
        PartyOption.SEND_OUT, // When sending out at the start of battle, or due to an effect
        PartyOption.PASS_BATON, // When passing the baton due to the Baton Pass move
        PartyOption.REVIVE,
        PartyOption.APPLY,
        PartyOption.TEACH,
        PartyOption.SELECT,
      ].includes(option)
        || abilitySlotOption
        || (this.partyUiMode === PartyUiMode.MOVE_MODIFIER && isMovePartyOption(option, pokemon.moveset.length)))
      && this.selectCallback
    ) {
      this.clearOptions();
      const selectCallback = this.selectCallback;
      this.selectCallback = null;
      selectCallback(this.cursor, option);
      return true;
    }

    return false;
  }

  private processOptionMenuInput(button: Button) {
    const ui = this.getUi();
    const option = this.options[this.optionsCursor];

    // Button.CANCEL has no special behavior for any option
    if (button === Button.CANCEL) {
      this.clearOptions();
      ui.playSelect();
      return true;
    }

    if (button === Button.ACTION) {
      return this.processActionButtonForOptions(option);
    }

    if (button === Button.UP || button === Button.DOWN) {
      if (this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER) {
        return this.processModifierTransferModeUpDownInput(button);
      }

      if (this.isRememberMoveLikeMode()) {
        return this.processRememberMoveModeUpDownInput(button);
      }

      return this.moveOptionCursor(button);
    }

    if ((button === Button.LEFT || button === Button.RIGHT) && this.isItemManageMode()) {
      return this.processModifierTransferModeLeftRightInput(button);
    }

    return false;
  }

  processInput(button: Button): boolean {
    const ui = this.getUi();

    if (this.pendingPrompt || this.blockInput) {
      return false;
    }

    if (this.awaitingActionInput) {
      if ((button === Button.ACTION || button === Button.CANCEL) && this.onActionInput) {
        ui.playSelect();
        const originalOnActionInput = this.onActionInput;
        this.onActionInput = null;
        originalOnActionInput();
        this.awaitingActionInput = false;
        return true;
      }
      return false;
    }

    if (this.optionsMode) {
      let success = false;
      success = this.processOptionMenuInput(button);
      if (success) {
        ui.playSelect();
      }
      return success;
    }

    // ER (#560): in the live fusion preview, R (CYCLE_SHINY) flips which mon is the
    // base. Also accept STATS (C) so it works regardless of the control scheme.
    if (this.fusionPreviewActive && (button === Button.CYCLE_SHINY || button === Button.STATS)) {
      return this.switchFusionOrder();
    }

    if (button === Button.ACTION) {
      return this.processPartyActionInput();
    }

    if (button === Button.CANCEL) {
      return this.processPartyCancelInput();
    }

    if (button === Button.UP || button === Button.DOWN || button === Button.RIGHT || button === Button.LEFT) {
      return this.processPartyDirectionalInput(button);
    }

    return false;
  }

  /**
   * PartyUiHandler inherits MessageUiHandler only so it can host incidental text. Its normal party
   * cursor is actionable when there is no pending text/debounce gate, even though it is not waiting
   * for a MessageUiHandler prompt. Treating inherited prompt readiness as the party-menu contract
   * permanently froze Authority V2 faint replacement pickers.
   */
  override isCoopV2InputActionable(): boolean {
    return (
      this.active
      && !this.pendingPrompt
      && !this.blockInput
      && (!this.awaitingActionInput || this.onActionInput != null)
    );
  }

  private allowCancel(): boolean {
    return !(this.partyUiMode === PartyUiMode.FAINT_SWITCH || this.partyUiMode === PartyUiMode.REVIVAL_BLESSING);
  }

  /**
   * Return whether this UI handler is responsible for managing items.
   * Used to ensure proper placement of mode toggle buttons in the UI, etc.
   * @returns Whether the current handler is responsible for managing items.
   */
  private isItemManageMode(): boolean {
    return this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER || this.partyUiMode === PartyUiMode.DISCARD;
  }

  private getPartyActionCursors(): { cancel: number; discard: number } {
    const cancel = Math.max(6, this.partySlots.length, globalScene.getPlayerParty().length);
    return { cancel, discard: cancel + 1 };
  }

  private processPartyActionInput(): boolean {
    const ui = this.getUi();
    const actionCursors = this.getPartyActionCursors();

    // ER (#560): with the fusion preview up, A fuses the SHOWN combo directly.
    if (this.fusionPreviewActive) {
      if (this.cursor === actionCursors.cancel) {
        return this.processPartyCancelInput(); // A on Cancel backs out the base lock
      }
      this.confirmFusionPreview();
      return true;
    }

    if (this.cursor < this.partySlots.length) {
      if (
        (this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER && !this.transferMode)
        || this.partyUiMode === PartyUiMode.DISCARD
      ) {
        /** Initialize item quantities for the selected Pokemon */
        const itemModifiers = globalScene.findModifiers(
          m =>
            m.is("PokemonHeldItemModifier")
            && isPlayerManagedHeldItemTransferable(m)
            && m.pokemonId === globalScene.getPlayerParty()[this.cursor].id,
        ) as PokemonHeldItemModifier[];
        this.transferQuantities = itemModifiers.map(item => item.getStackCount());
        this.transferQuantitiesMax = itemModifiers.map(item => item.getStackCount());
      }
      this.showOptions();
      ui.playSelect();
    }

    // Toggle item transfer mode to discard items or vice versa
    // Prevent changing mode, when currently transfering an item
    if (this.cursor === actionCursors.discard && !this.transferMode) {
      switch (this.partyUiMode) {
        case PartyUiMode.DISCARD:
          this.partyUiMode = PartyUiMode.MODIFIER_TRANSFER;
          break;
        case PartyUiMode.MODIFIER_TRANSFER:
          this.partyUiMode = PartyUiMode.DISCARD;
          break;
        default:
          ui.playError();
          return false;
      }
      this.partyDiscardModeButton.toggleIcon(this.partyUiMode);
      ui.playSelect();
      return true;
    }

    // Pressing return button
    if (this.cursor === actionCursors.cancel) {
      if (this.allowCancel()) {
        return this.processInput(Button.CANCEL);
      }
      ui.playError();
    }
    return true;
  }

  private processPartyCancelInput(): boolean {
    const ui = this.getUi();
    if (
      (this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER
        || this.partyUiMode === PartyUiMode.SPLICE
        || this.partyUiMode === PartyUiMode.CHECK
        || this.partyUiMode === PartyUiMode.BORROWED_FUTURE_REORDER) // B cancels an in-progress reorder
      && this.transferMode
    ) {
      this.clearTransfer();
      ui.playSelect();
    } else if (this.allowCancel()) {
      this.partyDiscardModeButton.clear();
      if (this.selectCallback) {
        const selectCallback = this.selectCallback;
        this.selectCallback = null;
        selectCallback(6, PartyOption.CANCEL);
        ui.playSelect();
      } else {
        ui.setMode(UiMode.COMMAND, this.fieldIndex);
        ui.playSelect();
      }
    }
    return true;
  }

  private processPartyDirectionalInput(button: Button.UP | Button.DOWN | Button.LEFT | Button.RIGHT): boolean {
    const ui = this.getUi();
    const slotCount = this.partySlots.length;
    const battlerCount = globalScene.currentBattle.getBattlerCount();
    const { cancel, discard } = this.getPartyActionCursors();

    if (this.lastCursor < battlerCount) {
      this.lastLeftPokemonCursor = this.lastCursor;
    }
    if (this.lastCursor >= battlerCount && this.lastCursor < slotCount) {
      this.lastRightPokemonCursor = this.lastCursor;
    }

    let success = false;
    switch (button) {
      // Item manage mode adds an extra 8th "toggle mode" button to the UI, located *below* both active party members.
      // The following logic serves to ensure its menu behaviour matches its in-game position,
      // being selected when scrolling up from the first inactive party member or down from the last active one.
      case Button.UP:
        if (this.isItemManageMode()) {
          success = this.setCursor(resolveItemManageVerticalCursor(this.cursor, slotCount, battlerCount, button));
          break;
        }
        success = this.setCursor(this.cursor ? (this.cursor < slotCount ? this.cursor - 1 : slotCount - 1) : cancel);
        break;
      case Button.DOWN:
        if (this.isItemManageMode()) {
          success = this.setCursor(resolveItemManageVerticalCursor(this.cursor, slotCount, battlerCount, button));
          break;
        }
        success = this.setCursor(
          this.cursor < slotCount ? (this.cursor < slotCount - 1 ? this.cursor + 1 : cancel) : 0,
        );
        break;
      case Button.LEFT:
        if (this.cursor === cancel) {
          success = this.setCursor(this.isItemManageMode() ? discard : this.lastLeftPokemonCursor);
        }
        if (this.cursor >= battlerCount && this.cursor < slotCount) {
          success = this.setCursor(this.lastLeftPokemonCursor);
        }
        break;
      case Button.RIGHT:
        // Scrolling right from item transfer button or with no backup party members goes to cancel
        if (this.cursor === discard || slotCount <= battlerCount) {
          success = this.setCursor(cancel);
          break;
        }
        if (this.cursor < battlerCount) {
          success = this.setCursor(this.lastRightPokemonCursor || battlerCount);
          break;
        }
    }

    if (success) {
      ui.playSelect();
    }
    return success;
  }

  populatePartySlots() {
    // Always start from a clean slate. `show()` can be re-entered via
    // `setModeWithoutClear` (e.g. consuming a TM and then an Ability Randomizer
    // in the same shop visit) without the previous mode being cleared; without
    // this, stale slots from the prior mode accumulate in the container — the
    // old slots keep rendering their labels (e.g. TM "Able/Not able") while the
    // options menu reflects the new mode (e.g. the ability-randomizer slots).
    this.clearPartySlots();

    const party = globalScene.getPlayerParty();
    const cancelCursor = Math.max(6, party.length);

    if (this.cursor < cancelCursor && this.cursor >= party.length) {
      this.cursor = party.length - 1;
    } else if (this.cursor === cancelCursor) {
      this.partyCancelButton.select();
    }
    if (this.lastCursor < cancelCursor && this.lastCursor >= party.length) {
      this.lastCursor = party.length - 1;
    }

    for (const p in party) {
      const slotIndex = Number.parseInt(p);
      const partySlot = new PartySlot(slotIndex, party[p], this.iconAnimHandler, this.partyUiMode, this.tmMoveId);
      globalScene.add.existing(partySlot);
      this.partySlotsContainer.add(partySlot);
      this.partySlots.push(partySlot);
      if (this.cursor === slotIndex) {
        partySlot.select();
      }
    }
  }

  setCursor(cursor: number): boolean {
    if (this.optionsMode) {
      return this.setOptionsCursor(cursor);
    }
    const changed = this.cursor !== cursor;
    if (changed) {
      const { cancel, discard } = this.getPartyActionCursors();
      this.lastCursor = this.cursor;
      this.cursor = cursor;
      if (this.lastCursor < this.partySlots.length) {
        this.partySlots[this.lastCursor]?.deselect();
      } else if (this.lastCursor === cancel) {
        this.partyCancelButton.deselect();
      } else if (this.lastCursor === discard) {
        this.partyDiscardModeButton.deselect();
      }
      if (cursor < this.partySlots.length) {
        this.partySlots[cursor]?.select();
      } else if (cursor === cancel) {
        this.partyCancelButton.select();
      } else if (cursor === discard) {
        this.partyDiscardModeButton.select();
      }
      // ER (#560): refresh the live fusion preview for (locked base, hovered).
      if (this.fusionPreviewActive) {
        this.updateFusionPreview();
      }
      if (
        globalScene.gameMode?.isFun === true
        && getFunModeConfig().moodyMode
        && !this.transferMode
        && !this.fusionPreviewActive
      ) {
        this.showPartyText();
      }
    }
    return changed;
  }

  private setOptionsCursor(cursor: number): boolean {
    const changed = this.optionsCursor !== cursor;
    let isScroll = false;
    if (changed && this.optionsScroll) {
      if (Math.abs(cursor - this.optionsCursor) === this.options.length - 1) {
        this.optionsScrollCursor = cursor ? this.optionsScrollTotal - 8 : 0;
        this.updateOptions();
      } else {
        const isDown = cursor && cursor > this.optionsCursor;
        if (isDown) {
          if (this.options[cursor] === PartyOption.SCROLL_DOWN) {
            isScroll = true;
            this.optionsScrollCursor++;
          }
        } else if (!cursor && this.optionsScrollCursor) {
          isScroll = true;
          this.optionsScrollCursor--;
        }
        if (isScroll && this.optionsScrollCursor === 1) {
          this.optionsScrollCursor += isDown ? 1 : -1;
        }
      }
    }
    if (isScroll) {
      this.updateOptions();
    } else {
      this.optionsCursor = cursor;
    }
    if (!this.optionsCursorObj) {
      this.optionsCursorObj = globalScene.add.image(0, 0, "cursor");
      this.optionsCursorObj.setOrigin(0);
      this.optionsContainer.add(this.optionsCursorObj);
    }
    this.optionsCursorObj.setPosition(
      8 - this.optionsBg.displayWidth,
      -19 - 16 * (this.options.length - 1 - this.optionsCursor),
    );

    return changed;
  }

  showText(
    text: string,
    delay?: number | null,
    callback?: (() => void) | null,
    callbackDelay?: number | null,
    prompt?: boolean | null,
    promptDelay?: number | null,
  ) {
    if (text.length === 0) {
      text = defaultMessage;
    }

    if (text?.indexOf("\n") === -1) {
      this.partyMessageBox.setSize(262, 30);
      this.message.setY(10);
    } else {
      this.partyMessageBox.setSize(262, 42);
      this.message.setY(-5);
    }

    super.showText(text, delay, callback, callbackDelay, prompt, promptDelay);
  }

  showOptions() {
    if (this.cursor === this.getPartyActionCursors().cancel) {
      return;
    }

    this.optionsMode = true;

    let optionsMessage = i18next.t("partyUiHandler:doWhatWithThisPokemon");

    switch (this.partyUiMode) {
      case PartyUiMode.MOVE_MODIFIER:
        optionsMessage = i18next.t("partyUiHandler:selectAMove");
        break;
      case PartyUiMode.ABILITY_MODIFIER:
        optionsMessage = "Select an ability to randomize";
        break;
      case PartyUiMode.MODIFIER_TRANSFER:
        if (!this.transferMode) {
          optionsMessage = i18next.t("partyUiHandler:changeQuantity");
        }
        break;
      case PartyUiMode.SPLICE:
        if (!this.transferMode) {
          optionsMessage = i18next.t("partyUiHandler:selectAnotherPokemonToSplice");
        }
        break;
      case PartyUiMode.BORROWED_FUTURE_REORDER:
        optionsMessage = this.transferMode ? "Choose the replacement Pokemon." : "Choose a lead slot to replace.";
        break;
      case PartyUiMode.DISCARD:
        optionsMessage = i18next.t("partyUiHandler:changeQuantityDiscard");
    }

    this.showText(optionsMessage, 0);

    this.updateOptions();

    /** When an item is being selected for transfer or discard, the message box is taller as the message occupies two lines */
    if (this.isItemManageMode()) {
      this.partyMessageBox.setSize(262 - Math.max(this.optionsBg.displayWidth - 56, 0), 42);
    } else {
      this.partyMessageBox.setSize(262 - Math.max(this.optionsBg.displayWidth - 56, 0), 30);
    }

    this.setCursor(0);
  }

  showPartyText() {
    if (this.partyUiMode === PartyUiMode.BORROWED_FUTURE_REORDER) {
      this.message.setFixedSize(0, 0).setWordWrapWidth(0).setFontSize("96px").setMaxLines(2);
      this.showText("Choose a lead to replace. Back when finished.");
      return;
    }

    const focusedPokemon =
      this.cursor >= 0 && this.cursor < this.partySlots.length ? this.partySlots[this.cursor].getPokemon() : null;
    const presentation = focusedPokemon == null ? null : getMoodyPartySlotPresentation(focusedPokemon.id, this.cursor);
    const runtime = focusedPokemon == null ? null : getMoodyPokemonPresentation(focusedPokemon.id);
    const liveSnapshot = getMoodyLivePresentationSnapshot();
    const runtimeLines =
      runtime == null
        ? []
        : [
            (runtime.barrier ?? 0) > 0 ? `Barrier ${runtime.barrier}` : "",
            (runtime.damageDebt ?? 0) > 0 ? `Debt ${runtime.damageDebt}` : "",
            (runtime.revivalCharges ?? 0) > 0 ? `${runtime.revivalLabel ?? "Revival"} x${runtime.revivalCharges}` : "",
          ].filter(Boolean);

    if (presentation == null && runtimeLines.length === 0) {
      this.message.setFixedSize(0, 0).setWordWrapWidth(0).setFontSize("96px").setMaxLines(2);
      switch (this.partyUiMode) {
        case PartyUiMode.MODIFIER_TRANSFER:
          this.showText(i18next.t("partyUiHandler:partyTransfer"));
          return;
        case PartyUiMode.DISCARD:
          this.showText(i18next.t("partyUiHandler:partyDiscard"));
          return;
        default:
          this.showText("", 0);
          return;
      }
    }

    let text = "";
    switch (this.partyUiMode) {
      case PartyUiMode.MODIFIER_TRANSFER:
        text = i18next.t("partyUiHandler:partyTransfer");
        break;
      case PartyUiMode.DISCARD:
        text = i18next.t("partyUiHandler:partyDiscard");
        break;
    }

    const liveEffectLabels =
      liveSnapshot?.curseMarkers?.filter(marker => marker.pokemonId === focusedPokemon?.id).map(marker => marker.label)
      ?? [];
    const detailItems = [...new Set([...(presentation?.effectLabels ?? []), ...liveEffectLabels, ...runtimeLines])];
    const initialLayout = resolveMoodyPartyMessageLayout(detailItems.length, detailItems.join("  |  ").length);
    const visibleDetails = detailItems.slice(0, initialLayout.visibleEffects);
    const hiddenDetailCount = detailItems.length - visibleDetails.length;
    const moodSummary = [...visibleDetails, hiddenDetailCount > 0 ? `+${hiddenDetailCount} more` : ""]
      .filter(Boolean)
      .join("  |  ");
    text = text.length > 0 ? `${text}\n${moodSummary}` : moodSummary;

    const layout = resolveMoodyPartyMessageLayout(detailItems.length, text.length);
    const messageWidth = 248 * 6;
    this.message
      .setFixedSize(messageWidth, 0)
      .setWordWrapWidth(messageWidth, true)
      .setFontSize(layout.fontSize)
      .setMaxLines(layout.maxLines);
    this.showText(text, 0);
    this.partyMessageBox.setSize(262, layout.boxHeight);
    this.message.setY(10 - (layout.boxHeight - 30));
  }

  private allowBatonModifierSwitch(): boolean {
    return !!(
      this.partyUiMode !== PartyUiMode.FAINT_SWITCH
      && globalScene.findModifier(
        m => m.is("SwitchEffectTransferModifier") && m.pokemonId === globalScene.getPlayerField()[this.fieldIndex].id,
      )
    );
  }

  // TODO: add FORCED_SWITCH (and perhaps also BATON_PASS_SWITCH) to the modes
  // TODO: refactor once moves in flight become a thing...
  private isBatonPassMove(): boolean {
    const lastMove: TurnMove | undefined = globalScene.getPlayerField()[this.fieldIndex].getLastXMoves()[0];
    return (
      this.partyUiMode === PartyUiMode.FAINT_SWITCH
      && lastMove?.result === MoveResult.SUCCESS
      && allMoves[lastMove.move].getAttrs("ForceSwitchOutAttr")[0]?.isBatonPass()
    );
  }

  private getItemModifiers(pokemon: Pokemon): PokemonHeldItemModifier[] {
    return (
      (globalScene.findModifiers(
        m => m.is("PokemonHeldItemModifier") && isPlayerManagedHeldItemTransferable(m) && m.pokemonId === pokemon.id,
      ) as PokemonHeldItemModifier[]) ?? []
    );
  }

  private updateOptionsWithRememberMoveModifierMode(pokemon): void {
    const learnableMoves = this.getRememberableMoves(pokemon);
    for (let m = 0; m < learnableMoves.length; m++) {
      this.options.push(m);
    }
    if (learnableMoves?.length > 0) {
      // show the move overlay with info for the first move
      this.moveInfoOverlay.show(allMoves[learnableMoves[0]]);
    }
  }

  private updateOptionsWithMoveModifierMode(pokemon): void {
    // MOVE_1, MOVE_2, MOVE_3, MOVE_4
    for (let m = 0; m < pokemon.moveset.length; m++) {
      this.options.push(PartyOption.MOVE_1 + m);
    }
  }

  private updateOptionsWithAbilityModifierMode(pokemon): void {
    for (const { slot } of this.getAbilityModifierSlots(pokemon)) {
      this.options.push(PartyOption.ABILITY_SLOT_0 + slot);
    }
  }

  private getAbilityModifierSlots(pokemon: PlayerPokemon): { slot: number; ability: Ability }[] {
    return this.includeAvalancheAbilitySlots ? pokemon.getRandomizableAbilitySlots() : pokemon.getAbilitySlots();
  }

  private updateOptionsWithModifierTransferMode(pokemon): void {
    const itemModifiers = this.getItemModifiers(pokemon);
    for (let im = 0; im < itemModifiers.length; im++) {
      this.options.push(im);
    }
    if (itemModifiers.length > 1) {
      this.options.push(PartyOption.ALL);
    }
  }

  private addCommonOptions(pokemon): void {
    this.options.push(PartyOption.SUMMARY);
    this.options.push(PartyOption.POKEDEX);
    this.options.push(PartyOption.RENAME);

    if (
      Object.hasOwn(pokemonEvolutions, pokemon.species.speciesId)
      || (pokemon.isFusion()
        && pokemon.fusionSpecies
        && Object.hasOwn(pokemonEvolutions, pokemon.fusionSpecies.speciesId))
    ) {
      this.options.push(PartyOption.UNPAUSE_EVOLUTION);
    }
  }

  private addCancelAndScrollOptions(): void {
    this.optionsScrollTotal = this.options.length;
    const optionStartIndex = this.optionsScrollCursor;
    const optionEndIndex = Math.min(
      this.optionsScrollTotal,
      optionStartIndex + (!optionStartIndex || this.optionsScrollCursor + 8 >= this.optionsScrollTotal ? 8 : 7),
    );

    this.optionsScroll = this.optionsScrollTotal > 9;

    if (this.optionsScroll) {
      this.options.splice(optionEndIndex, this.optionsScrollTotal);
      this.options.splice(0, optionStartIndex);
      if (optionStartIndex) {
        this.options.unshift(PartyOption.SCROLL_UP);
      }
      if (optionEndIndex < this.optionsScrollTotal) {
        this.options.push(PartyOption.SCROLL_DOWN);
      }
    }

    this.options.push(PartyOption.CANCEL);
  }

  updateOptions(): void {
    const pokemon = globalScene.getPlayerParty()[this.cursor];

    if (this.options.length > 0) {
      this.options.splice(0, this.options.length);
      this.optionsContainer.removeAll(true);
      this.eraseOptionsCursor();
    }

    if (pokemon.isFainted() && globalScene.gameMode.hasChallenge(Challenges.HARDCORE)) {
      this.updateOptionsHardcore();
      return;
    }

    switch (this.partyUiMode) {
      case PartyUiMode.MOVE_MODIFIER:
        this.updateOptionsWithMoveModifierMode(pokemon);
        break;
      case PartyUiMode.ABILITY_MODIFIER:
        this.updateOptionsWithAbilityModifierMode(pokemon);
        break;
      case PartyUiMode.REMEMBER_MOVE_MODIFIER:
      case PartyUiMode.ER_LEARNERS_SHROOM_MODIFIER:
      case PartyUiMode.ER_TM_CASE_MODIFIER:
        this.updateOptionsWithRememberMoveModifierMode(pokemon);
        break;
      case PartyUiMode.MODIFIER_TRANSFER:
        if (this.transferMode) {
          this.options.push(PartyOption.TRANSFER);
          this.addCommonOptions(pokemon);
        } else {
          this.updateOptionsWithModifierTransferMode(pokemon);
        }
        break;
      case PartyUiMode.DISCARD:
        this.updateOptionsWithModifierTransferMode(pokemon);
        break;
      // TODO: This still needs to be broken up.
      // It could use a rework differentiating different kind of switches
      // to treat baton passing separately from switching on faint.
      case PartyUiMode.SWITCH:
      case PartyUiMode.FAINT_SWITCH:
      case PartyUiMode.POST_BATTLE_SWITCH:
        if (this.cursor >= globalScene.currentBattle.getBattlerCount()) {
          const allowBatonModifierSwitch = this.allowBatonModifierSwitch();
          const isBatonPassMove = this.isBatonPassMove();

          if (allowBatonModifierSwitch && !isBatonPassMove) {
            // the BATON modifier gives an extra switch option for
            // pokemon-command switches, allowing buffs to be optionally passed
            this.options.push(PartyOption.PASS_BATON);
          }

          // isBatonPassMove and allowBatonModifierSwitch shouldn't ever be true
          // at the same time, because they both explicitly check for a mutually
          // exclusive partyUiMode. But better safe than sorry.
          this.options.push(
            isBatonPassMove && !allowBatonModifierSwitch ? PartyOption.PASS_BATON : PartyOption.SEND_OUT,
          );
        } else if (
          // Multi-format (triple+): an ACTIVE on-field ally (cursor below battler count, and not
          // the commanding mon's own slot) is selectable for a SHIFT (swap field positions). Only
          // in a voluntary command switch; binary battles never reach this branch (battlerCount<3).
          this.partyUiMode === PartyUiMode.SWITCH
          && globalScene.currentBattle.getBattlerCount() >= 3
          && this.cursor !== this.fieldIndex
          && pokemon.isActive(true)
        ) {
          this.options.push(PartyOption.SHIFT);
        }
        this.addCommonOptions(pokemon);
        break;
      case PartyUiMode.REVIVAL_BLESSING:
        this.options.push(PartyOption.REVIVE);
        this.addCommonOptions(pokemon);
        break;
      case PartyUiMode.MODIFIER:
        this.options.push(PartyOption.APPLY);
        this.addCommonOptions(pokemon);
        break;
      case PartyUiMode.TM_MODIFIER:
        this.options.push(PartyOption.TEACH);
        this.addCommonOptions(pokemon);
        break;
      case PartyUiMode.SPLICE:
        if (this.transferMode) {
          if (this.cursor !== this.transferCursor) {
            this.options.push(PartyOption.SPLICE);
          }
        } else {
          this.options.push(PartyOption.APPLY);
        }
        this.addCommonOptions(pokemon);
        if (pokemon.isFusion()) {
          this.options.push(PartyOption.UNSPLICE);
        }
        break;
      case PartyUiMode.RELEASE:
        this.options.push(PartyOption.RELEASE);
        this.addCommonOptions(pokemon);
        break;
      case PartyUiMode.CHECK:
        // ER: out-of-battle party reorder. `transferMode` here means a move is in
        // progress (a source mon was picked); the option on a DIFFERENT mon swaps
        // the two slots. Otherwise offer "Move" to start one (needs >1 mon).
        if (this.transferMode) {
          if (this.cursor !== this.transferCursor) {
            this.options.push(PartyOption.MOVE);
          }
        } else if (globalScene.getPlayerParty().length > 1) {
          this.options.push(PartyOption.MOVE);
        }
        // Co-op (#633, P3): offer "Give to Partner" when the transfer is legal
        // (partner has room, and this isn't the giver's last mon).
        if (
          globalScene.gameMode.isCoop
          && !this.transferMode
          && coopGiveToPartner(globalScene.getPlayerParty(), pokemon.coopOwner).ok
        ) {
          this.options.push(PartyOption.GIVE_TO_PARTNER);
        }
        this.addCommonOptions(pokemon);
        if (globalScene.phaseManager.getCurrentPhase().is("SelectModifierPhase")) {
          if (pokemon.isFusion()) {
            this.options.push(PartyOption.UNSPLICE);
          }
          this.options.push(PartyOption.RELEASE);
          const formChangeItemModifiers = this.getFormChangeItemsModifiers(pokemon);
          for (let i = 0; i < formChangeItemModifiers.length; i++) {
            this.options.push(PartyOption.FORM_CHANGE_ITEM + i);
          }
        }
        break;
      case PartyUiMode.BORROWED_FUTURE_REORDER:
        if (this.transferMode) {
          if (this.cursor !== this.transferCursor) {
            this.options.push(PartyOption.MOVE);
          }
        } else if (this.cursor < this.borrowedFutureLeadCount && globalScene.getPlayerParty().length > 1) {
          this.options.push(PartyOption.MOVE);
        }
        break;
      case PartyUiMode.SELECT:
        this.options.push(PartyOption.SELECT);
        this.addCommonOptions(pokemon);
        break;
    }

    // Generic, these are applied to all Modes
    this.addCancelAndScrollOptions();

    this.updateOptionsWindow();
  }

  updateOptionsHardcore(): void {
    const pokemon = globalScene.getPlayerParty()[this.cursor];

    switch (this.partyUiMode) {
      case PartyUiMode.MODIFIER_TRANSFER:
        if (this.transferMode) {
          this.options.push(PartyOption.TRANSFER);
          this.addCommonOptions(pokemon);
        } else {
          this.updateOptionsWithModifierTransferMode(pokemon);
        }
        break;
      case PartyUiMode.DISCARD:
        this.updateOptionsWithModifierTransferMode(pokemon);
        break;
      case PartyUiMode.SWITCH:
      case PartyUiMode.RELEASE:
        this.options.push(PartyOption.RELEASE);
        break;
      case PartyUiMode.CHECK:
        if (globalScene.phaseManager.getCurrentPhase().is("MysteryEncounterPhase")) {
          break;
        }
        this.options.push(PartyOption.RELEASE);
        break;
      case PartyUiMode.BORROWED_FUTURE_REORDER:
        if (this.transferMode) {
          if (this.cursor !== this.transferCursor) {
            this.options.push(PartyOption.MOVE);
          }
        } else if (this.cursor < this.borrowedFutureLeadCount && globalScene.getPlayerParty().length > 1) {
          this.options.push(PartyOption.MOVE);
        }
        break;
    }

    // Generic, these are applied to all Modes
    this.addCancelAndScrollOptions();
    this.updateOptionsWindow();
  }

  private updateOptionsWindow(): void {
    const pokemon = globalScene.getPlayerParty()[this.cursor];

    this.optionsBg = addWindow(0, 0, 0, 16 * this.options.length + 13);
    this.optionsBg.setOrigin(1, 1);

    this.optionsContainer.add(this.optionsBg);

    let widestOptionWidth = 0;
    const optionTexts: BBCodeText[] = [];

    // TODO: Refactor this iteration to not be fucking bizarre
    for (let o = 0; o < this.options.length; o++) {
      const option = this.options.at(-(o + 1))!;
      let altText = false;
      let optionName: string;
      if (option === PartyOption.SCROLL_UP) {
        optionName = "↑";
      } else if (option === PartyOption.SCROLL_DOWN) {
        optionName = "↓";
      } else if (
        (!this.isRememberMoveLikeMode()
          && (this.partyUiMode !== PartyUiMode.MODIFIER_TRANSFER || this.transferMode)
          && this.partyUiMode !== PartyUiMode.DISCARD)
        || option === PartyOption.CANCEL
      ) {
        const moveIndex = option - PartyOption.MOVE_1;
        if (this.partyUiMode === PartyUiMode.MOVE_MODIFIER && isMovePartyOption(option, pokemon.moveset.length)) {
          const move = pokemon.moveset[moveIndex];
          if (this.showMovePp) {
            const maxPP = move.getMovePp();
            const currPP = maxPP - move.ppUsed;
            optionName = `${move.getName()} ${currPP}/${maxPP}`;
          } else {
            optionName = move.getName();
          }
        } else {
          const slot = option - PartyOption.ABILITY_SLOT_0;
          const entry =
            this.partyUiMode === PartyUiMode.ABILITY_MODIFIER
              ? this.getAbilityModifierSlots(pokemon).find(candidate => candidate.slot === slot)
              : undefined;
          if (entry == null) {
            switch (option) {
              default: {
                const formChangeItemModifiers = this.getFormChangeItemsModifiers(pokemon);
                if (formChangeItemModifiers && option >= PartyOption.FORM_CHANGE_ITEM) {
                  const modifier = formChangeItemModifiers[option - PartyOption.FORM_CHANGE_ITEM];
                  optionName = `${modifier.active ? i18next.t("partyUiHandler:deactivate") : i18next.t("partyUiHandler:activate")} ${modifier.type.name}`;
                } else if (option === PartyOption.UNPAUSE_EVOLUTION) {
                  optionName = `${pokemon.pauseEvolutions ? i18next.t("partyUiHandler:unpauseEvolution") : i18next.t("partyUiHandler:pauseEvolution")}`;
                } else if (option === PartyOption.MOVE) {
                  // ER party reorder: "Move" picks the source mon, "Swap here" the target.
                  optionName = this.transferMode ? "Swap here" : "Move";
                } else if (option === PartyOption.SHIFT) {
                  // Multi-format (triple+): swap field positions with the commanding mon.
                  optionName = "Shift";
                } else if (option === PartyOption.GIVE_TO_PARTNER) {
                  // Co-op (#633, P3): hand this mon to the other player.
                  optionName = i18next.t("partyUiHandler:coopGiveToPartner");
                } else if (this.localizedOptions.includes(option)) {
                  optionName = i18next.t(`partyUiHandler:${toCamelCase(PartyOption[option])}`);
                } else {
                  optionName = toTitleCase(PartyOption[option]);
                }
                break;
              }
            }
          } else {
            const innateCount = pokemon.getBaseInnateSlotCount();
            // Avalanche slots follow the innates and read "Ability 5" on, as in the battle info.
            const slotLabel =
              slot === 0 ? "Ability" : slot <= innateCount ? `Innate ${slot}` : `Ability ${slot - innateCount + 4}`;
            optionName = `${slotLabel}: ${entry.ability.name}`;
          }
        }
      } else if (this.isRememberMoveLikeMode()) {
        const learnableLevelMoves = this.getRememberableMoves(pokemon);
        const move = learnableLevelMoves[option];
        optionName = allMoves[move].name;
        altText = !pokemon
          .getSpeciesForm()
          .getLevelMoves()
          .find(plm => plm[1] === move);
      } else if (option === PartyOption.ALL) {
        optionName = i18next.t("partyUiHandler:all");
        // add the number of items to the `all` option
        optionName += ` (${this.getTransferrableItemsFromPokemon(pokemon).length})`;
      } else {
        const itemModifiers = this.getItemModifiers(pokemon);
        const itemModifier = itemModifiers[option];
        optionName = itemModifier.type.name;
      }

      const yCoord = -6 - 16 * o;
      const optionText = addBBCodeTextObject(0, yCoord - 16, optionName, TextStyle.WINDOW, { maxLines: 1 });
      if (altText) {
        optionText.setColor("#40c8f8");
        optionText.setShadowColor("#006090");
      }
      optionText.setOrigin(0);

      /** For every item that has stack bigger than 1, display the current quantity selection */
      const itemModifiers = this.getItemModifiers(pokemon);
      const itemModifier = itemModifiers[option];
      if (
        this.isItemManageMode()
        && this.transferQuantitiesMax[option] > 1
        && !this.transferMode
        && itemModifier !== undefined
        && itemModifier.type.name === optionName
      ) {
        let amountText = ` (${this.transferQuantities[option]})`;

        /** If the amount held is the maximum, display the count in red */
        if (this.transferQuantitiesMax[option] === itemModifier.getMaxHeldItemCount(undefined)) {
          amountText = `[color=${getTextColor(TextStyle.SUMMARY_RED)}]${amountText}[/color]`;
        }

        optionText.setText(optionName + amountText);
      }

      optionText.setText(`[shadow]${optionText.text}[/shadow]`);

      optionTexts.push(optionText);

      widestOptionWidth = Math.max(optionText.displayWidth, widestOptionWidth);

      this.optionsContainer.add(optionText);
    }

    this.optionsBg.width = Math.max(widestOptionWidth + 24, 94);
    for (const optionText of optionTexts) {
      optionText.x = 15 - this.optionsBg.width;
    }
  }
  startTransfer(): void {
    this.transferMode = true;
    this.transferCursor = this.cursor;
    this.transferOptionCursor = this.getOptionsCursorWithScroll();
    this.transferAll = this.options[this.optionsCursor] === PartyOption.ALL;

    this.partySlots[this.transferCursor].setTransfer(true);

    // ER (#560): SPLICE just locked the base mon - bring up the live fusion preview.
    if (this.partyUiMode === PartyUiMode.SPLICE && this.fusionPreviewPanel.isBuilt()) {
      this.fusionPreviewActive = true;
      this.fusionPreviewPanel.setBase(globalScene.getPlayerParty()[this.transferCursor]);
      this.updateFusionPreview();
    }
  }

  /** ER (#560): render the preview for the locked base + currently-hovered mon. */
  private updateFusionPreview(): void {
    if (!this.fusionPreviewActive || this.optionsMode) {
      return;
    }
    const party = globalScene.getPlayerParty();
    const base = party[this.transferCursor];
    const partner = this.cursor < party.length ? party[this.cursor] : undefined;
    if (base && partner && this.cursor !== this.transferCursor) {
      this.fusionPreviewPanel.show(base, partner);
    } else {
      this.fusionPreviewPanel.showPlaceholder();
    }
  }

  /** ER (#560/#562): fuse the SHOWN combo (base = transferCursor, partner = cursor).
   * Shared by the A button and the panel's on-screen Fuse button. */
  private confirmFusionPreview(): void {
    if (!this.fusionPreviewActive) {
      return;
    }
    const ui = this.getUi();
    const party = globalScene.getPlayerParty();
    if (this.cursor < party.length && this.cursor !== this.transferCursor && this.selectCallback) {
      (this.selectCallback as PartyModifierSpliceSelectCallback)(this.transferCursor, this.cursor);
      this.clearTransfer();
      ui.playSelect();
    } else {
      ui.playError();
    }
  }

  /**
   * ER (#560): the Switch button - re-lock the base to the currently-hovered mon
   * and drop the cursor onto the old base, so the same pair shows reversed and
   * the player keeps varying the partner from there.
   */
  private switchFusionOrder(): boolean {
    if (!this.fusionPreviewActive || this.cursor >= 6 || this.cursor === this.transferCursor) {
      this.getUi().playError();
      return true;
    }
    const oldBase = this.transferCursor;
    this.partySlots[oldBase].setTransfer(false);
    this.transferCursor = this.cursor;
    this.partySlots[this.transferCursor].setTransfer(true);
    this.setCursor(oldBase); // triggers updateFusionPreview for the reversed pair
    this.getUi().playSelect();
    return true;
  }

  clearTransfer(): void {
    this.transferMode = false;
    this.transferAll = false;
    // ER (#560): tear the fusion preview down when the base lock is released.
    if (this.fusionPreviewActive) {
      this.fusionPreviewActive = false;
      this.fusionPreviewPanel.teardown();
    }
    this.partySlots[this.transferCursor].setTransfer(false);
    for (const partySlot of this.partySlots) {
      partySlot.slotDescriptionLabel.setVisible(false);
      partySlot.slotHpLabel.setVisible(true);
      partySlot.slotHpBar.setVisible(true);
      partySlot.slotHpOverlay.setVisible(true);
      partySlot.slotHpText.setVisible(true);
    }
  }

  doRelease(slotIndex: number): void {
    this.showText(
      this.getReleaseMessage(getPokemonNameWithAffix(globalScene.getPlayerParty()[slotIndex], false)),
      null,
      () => {
        this.clearPartySlots();
        globalScene.removePartyMemberModifiers(slotIndex);
        const releasedPokemon = globalScene.getPlayerParty().splice(slotIndex, 1)[0];
        // ER achievement (Poke Him On!): releasing a Pikachu.
        erRecordAchievementRelease(releasedPokemon.species.speciesId);
        releasedPokemon.destroy();
        this.populatePartySlots();
        // Co-op (#633 B9b): relay the release AFTER the splice, capturing the SLOT (the param), so the
        // watcher strips the same held-item modifiers + splices the same mon (the hashed `modifiers`
        // multiset + `party` both converge). The CHECK-mode guard in coopReportCheckToPhase makes this
        // a no-op for PartyUiMode.RELEASE (the in-battle / revival release), which must stay local.
        this.coopReportCheckToPhase(COOP_CHECK_OP_RELEASE, [slotIndex]);
        if (this.cursor >= globalScene.getPlayerParty().length) {
          this.setCursor(this.cursor - 1);
        }
        if (this.partyUiMode === PartyUiMode.RELEASE) {
          const selectCallback = this.selectCallback;
          this.selectCallback = null;
          selectCallback?.(this.cursor, PartyOption.RELEASE);
        }
        this.showText("", 0);
      },
      null,
      true,
    );
  }

  getReleaseMessage(pokemonName: string): string {
    const rand = randInt(128);
    if (rand < 20) {
      return i18next.t("partyUiHandler:goodbye", { pokemonName });
    }
    if (rand < 40) {
      return i18next.t("partyUiHandler:byebye", { pokemonName });
    }
    if (rand < 60) {
      return i18next.t("partyUiHandler:farewell", { pokemonName });
    }
    if (rand < 80) {
      return i18next.t("partyUiHandler:soLong", { pokemonName });
    }
    if (rand < 100) {
      return i18next.t("partyUiHandler:thisIsWhereWePart", {
        pokemonName,
      });
    }
    if (rand < 108) {
      return i18next.t("partyUiHandler:illMissYou", {
        pokemonName,
      });
    }
    if (rand < 116) {
      return i18next.t("partyUiHandler:illNeverForgetYou", {
        pokemonName,
      });
    }
    if (rand < 124) {
      return i18next.t("partyUiHandler:untilWeMeetAgain", {
        pokemonName,
      });
    }
    if (rand < 127) {
      return i18next.t("partyUiHandler:sayonara", { pokemonName });
    }
    return i18next.t("partyUiHandler:smellYaLater", {
      pokemonName,
    });
  }

  /**
   * Co-op (#633 B9b): relay an OWNER "Check Team" party MUTATION (op + payload) to the watcher
   * through the live SelectModifierPhase, so the watcher mirrors it on its identical party
   * (party order/length/speciesId/formIndex/abilityId/modifiers are all per-turn-checksum hashed,
   * so an unrelayed owner-only mutation here would desync). Hard-gated to CO-OP + CHECK mode (so
   * the in-battle RELEASE / a non-shop party screen never fires), and to the shop phase being live
   * - SelectModifierPhase.coopReportCheckMutation then no-ops off the pinned owner / outside co-op.
   * Solo / lockstep: isCoop is false, so this returns immediately and the screen is byte-identical.
   */
  private coopReportCheckToPhase(op: number, data: number[], presentationReady?: Promise<unknown>): void {
    if (!globalScene.gameMode.isCoop || this.partyUiMode !== PartyUiMode.CHECK) {
      return;
    }
    const phase = globalScene.phaseManager.getCurrentPhase();
    // Past the isCoop + CHECK fence: log every relayed CHECK-mode owner mutation (op + payload
    // slots) so the captured dev-log shows WHICH op each owner relayed and to which slot. Decode
    // the op to a stable name so the line is greppable. Gated to co-op CHECK only - solo / lockstep
    // returned above, so the solo/host party hot path never reaches this log.
    coopLog(
      "party",
      `coopCheck relay op=${coopCheckOpName(op)}(${op}) data=[${data.join(",")}] toPhase=${phase.is("SelectModifierPhase") ? "SelectModifierPhase" : phase.phaseName}`,
    );
    if (phase.is("SelectModifierPhase")) {
      // Structural reach-through, mirroring this file's existing `as CommandPhase` precedent
      // (line ~1057, the PASS_BATON/SEND_OUT handleCommand call). No `as any` / `@ts-expect-error`.
      (
        phase as unknown as {
          coopReportCheckMutation(op: number, data: number[], presentationReady?: Promise<unknown>): void;
        }
      ).coopReportCheckMutation(op, data, presentationReady);
    }
  }

  getFormChangeItemsModifiers(pokemon: Pokemon) {
    let formChangeItemModifiers = globalScene.findModifiers(
      m => m.is("PokemonFormChangeItemModifier") && m.pokemonId === pokemon.id,
    ) as PokemonFormChangeItemModifier[];
    const ultraNecrozmaModifiers = formChangeItemModifiers.filter(
      m => m.active && m.formChangeItem === FormChangeItem.ULTRANECROZIUM_Z,
    );
    if (ultraNecrozmaModifiers.length > 0) {
      // ULTRANECROZIUM_Z is active and deactivating it should be the only option
      return ultraNecrozmaModifiers;
    }
    const activeCalyriteModifiers = formChangeItemModifiers.filter(
      m => m.active && m.formChangeItem === FormChangeItem.CALYRITE,
    );
    if (activeCalyriteModifiers.length > 0) {
      // CALYRITE is active; keep both Reins toggles hidden until Chariot is reverted.
      return activeCalyriteModifiers;
    }
    const activeCalyrexRider = formChangeItemModifiers.some(
      m =>
        m.active
        && (m.formChangeItem === FormChangeItem.ICY_REINS_OF_UNITY
          || m.formChangeItem === FormChangeItem.SHADOW_REINS_OF_UNITY),
    );
    if (activeCalyrexRider) {
      formChangeItemModifiers = formChangeItemModifiers.filter(
        m =>
          m.active
          || m.formChangeItem === FormChangeItem.CALYRITE
          || m.formChangeItem === FormChangeItem.ULTRANECROZIUM_Z,
      );
    } else if (formChangeItemModifiers.find(m => m.active)) {
      // a form is currently active. the user has to disable the form or activate ULTRANECROZIUM_Z
      formChangeItemModifiers = formChangeItemModifiers.filter(
        m => m.active || m.formChangeItem === FormChangeItem.ULTRANECROZIUM_Z,
      );
    } else if (pokemon.species.speciesId === SpeciesId.NECROZMA) {
      // no form is currently active. the user has to activate some form, except ULTRANECROZIUM_Z
      formChangeItemModifiers = formChangeItemModifiers.filter(
        m => m.formChangeItem !== FormChangeItem.ULTRANECROZIUM_Z,
      );
    }
    return formChangeItemModifiers;
  }

  getOptionsCursorWithScroll(): number {
    return (
      this.optionsCursor
      + this.optionsScrollCursor
      + (this.options && this.options[0] === PartyOption.SCROLL_UP ? -1 : 0)
    );
  }

  clearOptions() {
    // hide the overlay
    this.moveInfoOverlay.clear();
    this.optionsMode = false;
    this.optionsScroll = false;
    this.optionsScrollCursor = 0;
    this.optionsScrollTotal = 0;
    this.options.splice(0, this.options.length);
    this.optionsContainer.removeAll(true);
    this.eraseOptionsCursor();

    this.partyMessageBox.setSize(262, 30);
    this.showPartyText();
  }

  eraseOptionsCursor() {
    if (this.optionsCursorObj) {
      this.optionsCursorObj.destroy();
    }
    this.optionsCursorObj = null;
  }

  clear() {
    super.clear();
    // hide the overlay
    this.moveInfoOverlay.clear();
    // ER (#560): never leave the fusion preview up when the party screen closes.
    this.fusionPreviewActive = false;
    this.fusionPreviewPanel.teardown();
    this.partyContainer.setVisible(false);
    this.clearPartySlots();
  }

  clearPartySlots() {
    this.partySlots.splice(0, this.partySlots.length);
    this.partySlotsContainer.removeAll(true);
  }
}

class PartySlot extends Phaser.GameObjects.Container {
  private selected: boolean;
  private transfer: boolean;
  private slotIndex: number;
  private isBenched: boolean;
  private pokemon: PlayerPokemon;

  private slotBg: Phaser.GameObjects.Image;
  private slotPb: Phaser.GameObjects.Sprite;
  public slotName: Phaser.GameObjects.Text;
  public slotHpLabel: Phaser.GameObjects.Image;
  public slotHpBar: Phaser.GameObjects.Image;
  public slotHpOverlay: Phaser.GameObjects.Sprite;
  public slotHpText: Phaser.GameObjects.Text;
  public slotDescriptionLabel: Phaser.GameObjects.Text; // this is used to show text instead of the HP bar i.e. for showing "Able"/"Not Able" for TMs when you try to learn them

  private slotBgKey: string;
  private pokemonIcon: Phaser.GameObjects.Container;
  private iconAnimHandler: PokemonIconAnimHelper;
  private nameFx?: ErShinyLabNameFx | undefined;

  constructor(
    slotIndex: number,
    pokemon: PlayerPokemon,
    iconAnimHandler: PokemonIconAnimHelper,
    partyUiMode: PartyUiMode,
    tmMoveId: MoveId,
  ) {
    const isBenched = slotIndex >= globalScene.currentBattle.getBattlerCount();
    const isDoubleBattle = globalScene.currentBattle.double;
    const isItemManageMode = partyUiMode === PartyUiMode.MODIFIER_TRANSFER || partyUiMode === PartyUiMode.DISCARD;

    /*
     * Here we determine the position of the slot.
     * The x coordinate depends on whether the pokemon is on the field or in the bench.
     * The y coordinate depends on various factors, such as the number of pokémon on the field,
     * and whether the transfer/discard button is also on the screen.
     */
    const slotPositionX = isBenched ? 143 : 9;

    // Triple+: three (or more) mons are on the field, so the on-field column needs a
    // tighter step and a higher start than the 1/2-slot single/double layout - otherwise
    // the 3rd on-field slot is spread off the bottom (the reported "3rd mon missing").
    const onFieldCount = globalScene.currentBattle.getBattlerCount();
    const slotPositionY = resolvePartySlotY(
      slotIndex,
      onFieldCount,
      globalScene.getPlayerParty().length,
      isItemManageMode,
      isDoubleBattle,
    );

    super(globalScene, slotPositionX, slotPositionY);

    this.slotIndex = slotIndex;
    this.isBenched = isBenched;
    this.pokemon = pokemon;
    this.iconAnimHandler = iconAnimHandler;

    this.setup(partyUiMode, tmMoveId);
  }

  getPokemon(): PlayerPokemon {
    return this.pokemon;
  }

  setup(partyUiMode: PartyUiMode, tmMoveId: MoveId) {
    const isItemManageMode = partyUiMode === PartyUiMode.MODIFIER_TRANSFER || partyUiMode === PartyUiMode.DISCARD;

    const compactActive = !this.isBenched && globalScene.currentBattle.getBattlerCount() >= 3;
    this.slotBgKey = this.isBenched
      ? "party_slot"
      : compactActive || (isItemManageMode && globalScene.currentBattle.getBattlerCount() > 1)
        ? "party_slot_main_short"
        : "party_slot_main";
    const fullSlotBgKey = this.pokemon.hp ? this.slotBgKey : `${this.slotBgKey}${"_fnt"}`;
    this.slotBg = globalScene.add.sprite(0, 0, this.slotBgKey, fullSlotBgKey);
    this.slotBg.setOrigin(0);
    const moodyPresentation = getMoodyPartySlotPresentation(this.pokemon.id, this.slotIndex);
    if (moodyPresentation != null) {
      const moodyOutline = globalScene.add
        .sprite(-1, -1, this.slotBgKey, fullSlotBgKey)
        .setOrigin(0)
        .setDisplaySize(this.slotBg.displayWidth + 2, this.slotBg.displayHeight + 2)
        .setTintFill(moodyPresentation.borderColor);
      this.add(moodyOutline);
    }
    this.add(this.slotBg);

    const genderSymbol = getGenderSymbol(this.pokemon.getGender(true));
    const isFusion = this.pokemon.isFusion();
    const isPseudoMega = this.pokemon.isFunPseudoMega();

    // Here we define positions and offsets
    // Base values are for the active pokemon; they are changed for benched pokemon,
    // or for active pokemon if in a double battle in item management mode.

    // icon position relative to slot background
    let slotPb = { x: 4, y: 4 };
    // name position relative to slot background
    let namePosition = { x: 24, y: 10 };
    // maximum allowed length of name; must accomodate fusion symbol
    let maxNameTextWidth = 76 - (isFusion ? 8 : 0) - (isPseudoMega ? 8 : 0);
    // "Lv." label position relative to slot background
    let levelLabelPosition = { x: 24 + 8, y: 10 + 12 };
    // offset from "Lv." to the level number; should not be changed.
    const levelTextToLevelLabelOffset = { x: 9, y: 0 };
    // offests from "Lv." to gender, spliced and status icons, these depend on the type of slot.
    let genderTextToLevelLabelOffset = { x: 68 - (isFusion ? 8 : 0), y: -9 };
    let splicedIconToLevelLabelOffset = { x: 68, y: 3.5 - 12 };
    let statusIconToLevelLabelOffset = { x: 55, y: 0 };
    // offset from the name to the shiny icon (on the left); should not be changed.
    const shinyIconToNameOffset = { x: -9, y: 3 };
    // hp bar position relative to slot background
    let hpBarPosition = { x: 8, y: 31 };
    // offsets of hp bar overlay (showing the remaining hp) and number; should not be changed.
    const hpOverlayToBarOffset = { x: 16, y: 2 };
    const hpTextToBarOffset = { x: -3, y: -2 };
    // description position relative to slot background
    let descriptionLabelPosition = { x: 32, y: 46 };

    // If in item management mode, the active slots are shorter
    if ((compactActive || (isItemManageMode && globalScene.currentBattle.getBattlerCount() > 1)) && !this.isBenched) {
      namePosition.y -= 8;
      levelLabelPosition.y -= 8;
      hpBarPosition.y -= 8;
      descriptionLabelPosition.y -= 8;
    }

    // Benched slots have significantly different parameters
    if (this.isBenched) {
      slotPb = { x: 2, y: 12 };
      namePosition = { x: 21, y: 2 };
      maxNameTextWidth = 52;
      levelLabelPosition = { x: 21 + 8, y: 2 + 12 };
      genderTextToLevelLabelOffset = { x: 36, y: 0 };
      splicedIconToLevelLabelOffset = { x: 36 + (genderSymbol ? 8 : 0), y: 0.5 };
      statusIconToLevelLabelOffset = { x: 43, y: 0 };
      hpBarPosition = { x: 72, y: 6 };
      descriptionLabelPosition = { x: 94, y: 16 };
    }

    this.slotPb = globalScene.add.sprite(0, 0, "party_pb");
    this.slotPb.setPosition(slotPb.x, slotPb.y);
    this.add(this.slotPb);

    this.pokemonIcon = globalScene.addPokemonIcon(this.pokemon, this.slotPb.x, this.slotPb.y, 0.5, 0.5, true);
    this.add(this.pokemonIcon);

    this.iconAnimHandler.addOrUpdate(this.pokemonIcon, PokemonIconAnimMode.PASSIVE);

    const slotInfoContainer = globalScene.add.container(0, 0);
    this.add(slotInfoContainer);

    let displayName = this.pokemon.getNameToRender({ useIllusion: false });
    let nameTextWidth: number;

    const nameSizeTest = addTextObject(0, 0, displayName, TextStyle.PARTY);
    nameTextWidth = nameSizeTest.displayWidth;

    while (nameTextWidth > maxNameTextWidth) {
      displayName = `${displayName.slice(0, displayName.endsWith(".") ? -2 : -1).trimEnd()}.`;
      nameSizeTest.setText(displayName);
      nameTextWidth = nameSizeTest.displayWidth;
    }

    nameSizeTest.destroy();

    this.slotName = addTextObject(0, 0, displayName, TextStyle.PARTY);
    this.slotName.setPositionRelative(this.slotBg, namePosition.x, namePosition.y);
    this.slotName.setOrigin(0);
    // Shiny Lab Name FX: the slot name adopts the equipped palette's color (the slot is
    // rebuilt each render, so a freshly-styled PARTY text needs no reset).
    const nameFxStyle = getErShinyLabNameStyleForPokemon(this.pokemon);
    if (nameFxStyle) {
      this.slotName.setColor(nameFxStyle.color);
    }

    const slotLevelLabel = globalScene.add
      .image(0, 0, getLocalizedSpriteKey("party_slot_overlay_lv"))
      .setPositionRelative(this.slotBg, levelLabelPosition.x, levelLabelPosition.y)
      .setOrigin(0);

    const slotLevelText = addTextObject(
      0,
      0,
      this.pokemon.level.toString(),
      this.pokemon.level < globalScene.getMaxExpLevel() ? TextStyle.PARTY : TextStyle.PARTY_RED,
    )
      .setPositionRelative(slotLevelLabel, levelTextToLevelLabelOffset.x, levelTextToLevelLabelOffset.y)
      .setOrigin(0, 0.25);
    slotInfoContainer.add([this.slotName, slotLevelLabel, slotLevelText]);
    // Layer the animated SURFACE FX onto the slot name (now that it is parented) when a surface is
    // equipped + Name FX on; no-ops back to the flat colour above otherwise. Torn down in destroy().
    this.nameFx = new ErShinyLabNameFx();
    this.nameFx.update(this.slotName, getErShinyLabSpriteFxLookForPokemon(this.pokemon));

    if (genderSymbol) {
      const slotGenderText = addTextObject(0, 0, genderSymbol, TextStyle.PARTY)
        .setColor(getGenderColor(this.pokemon.getGender(true)))
        .setShadowColor(getGenderColor(this.pokemon.getGender(true), true))
        .setPositionRelative(slotLevelLabel, genderTextToLevelLabelOffset.x, genderTextToLevelLabelOffset.y)
        .setOrigin(0, 0.25);
      slotInfoContainer.add(slotGenderText);
    }

    if (isFusion) {
      const splicedIcon = globalScene.add
        .image(0, 0, "icon_spliced")
        .setScale(0.5)
        .setOrigin(0)
        .setPositionRelative(slotLevelLabel, splicedIconToLevelLabelOffset.x, splicedIconToLevelLabelOffset.y);
      slotInfoContainer.add(splicedIcon);
    }

    if (isPseudoMega) {
      const megaIcon = globalScene.add
        .image(0, 0, "icon_fun_mega")
        .setScale(0.42)
        .setOrigin(0)
        .setPositionRelative(
          slotLevelLabel,
          splicedIconToLevelLabelOffset.x + (isFusion ? 8 : 0),
          splicedIconToLevelLabelOffset.y,
        );
      slotInfoContainer.add(megaIcon);
    }

    if (this.pokemon.status) {
      const statusIndicator = globalScene.add
        .sprite(0, 0, getLocalizedSpriteKey("statuses"))
        .setFrame(StatusEffect[this.pokemon.status?.effect].toLowerCase())
        .setOrigin(0)
        .setPositionRelative(slotLevelLabel, statusIconToLevelLabelOffset.x, statusIconToLevelLabelOffset.y);
      slotInfoContainer.add(statusIndicator);
    }

    if (this.pokemon.isShiny()) {
      const doubleShiny = this.pokemon.isDoubleShiny(false);
      const largeIconTint = doubleShiny ? this.pokemon.getBaseVariant() : this.pokemon.getVariant();

      const shinyStar = globalScene.add
        .image(0, 0, `shiny_star_small${doubleShiny ? "_1" : ""}`)
        .setOrigin(0)
        .setPositionRelative(this.slotName, shinyIconToNameOffset.x, shinyIconToNameOffset.y)
        // ER (#349): black shinies show a BLACK star, not the epic red one.
        .setTint(isErBlackShiny(this.pokemon) ? 0x0a0a0a : getVariantTint(largeIconTint));
      slotInfoContainer.add(shinyStar);

      if (doubleShiny) {
        const fusionShinyStar = globalScene.add
          .image(0, 0, "shiny_star_small_2")
          .setOrigin(0)
          .setPosition(shinyStar.x, shinyStar.y)
          .setTint(getVariantTint(this.pokemon.fusionVariant));
        slotInfoContainer.add(fusionShinyStar);
      }
    }

    if (moodyPresentation != null) {
      let indicatorRight = this.slotBg.displayWidth - 3;
      for (const indicator of moodyPresentation.indicators) {
        const markerWidth = 6;
        const markerHeight = 6;
        const marker = globalScene.add
          .rectangle(indicatorRight, 1, markerWidth, markerHeight, indicator.color)
          .setOrigin(1, 0)
          .setAlpha(indicator.dormant ? 0.4 : 1)
          .setStrokeStyle(1, 0x202028);
        slotInfoContainer.add(marker);
        indicatorRight -= markerWidth + 2;
      }
    }

    this.slotHpLabel = globalScene.add
      .image(0, 0, getLocalizedSpriteKey("party_slot_overlay_hp"))
      .setOrigin(1, 0)
      .setVisible(false)
      .setPositionRelative(this.slotBg, hpBarPosition.x + 15, hpBarPosition.y);

    this.slotHpBar = globalScene.add
      .image(0, 0, "party_slot_hp_bar")
      .setOrigin(0)
      .setVisible(false)
      .setPositionRelative(this.slotBg, hpBarPosition.x, hpBarPosition.y);

    const hpRatio = this.pokemon.getHpRatio();

    this.slotHpOverlay = globalScene.add
      .sprite(0, 0, "party_slot_hp_overlay", hpRatio > 0.5 ? "high" : hpRatio > 0.25 ? "medium" : "low")
      .setOrigin(0)
      .setPositionRelative(this.slotHpBar, hpOverlayToBarOffset.x, hpOverlayToBarOffset.y)
      .setScale(hpRatio, 1)
      .setVisible(false);

    this.slotHpText = addTextObject(0, 0, `${this.pokemon.hp}/${this.pokemon.getMaxHp()}`, TextStyle.PARTY)
      .setOrigin(1, 0)
      .setPositionRelative(
        this.slotHpBar,
        this.slotHpBar.width + hpTextToBarOffset.x,
        this.slotHpBar.height + hpTextToBarOffset.y,
      ) // TODO: annoying because it contains the width
      .setVisible(false);

    this.slotDescriptionLabel = addTextObject(0, 0, "", TextStyle.MESSAGE)
      .setOrigin(0, 1)
      .setVisible(false)
      .setPositionRelative(this.slotBg, descriptionLabelPosition.x, descriptionLabelPosition.y);

    slotInfoContainer.add([
      this.slotHpLabel,
      this.slotHpBar,
      this.slotHpOverlay,
      this.slotHpText,
      this.slotDescriptionLabel,
    ]);

    if (partyUiMode === PartyUiMode.TM_MODIFIER) {
      this.slotHpLabel.setVisible(false);
      this.slotHpBar.setVisible(false);
      this.slotHpOverlay.setVisible(false);
      this.slotHpText.setVisible(false);
      let slotTmText: string;

      if (this.pokemon.getMoveset().filter(m => m.moveId === tmMoveId).length > 0) {
        slotTmText = i18next.t("partyUiHandler:learned");
      } else if (this.pokemon.compatibleTms.indexOf(tmMoveId) === -1) {
        slotTmText = i18next.t("partyUiHandler:notAble");
      } else {
        slotTmText = i18next.t("partyUiHandler:able");
      }

      this.slotDescriptionLabel.setText(slotTmText);
      this.slotDescriptionLabel.setVisible(true);
    } else {
      this.slotDescriptionLabel.setVisible(false);
      this.slotHpLabel.setVisible(true);
      this.slotHpBar.setVisible(true);
      this.slotHpOverlay.setVisible(true);
      this.slotHpText.setVisible(true);
    }
  }

  select(): void {
    if (this.selected) {
      return;
    }

    this.selected = true;
    this.iconAnimHandler.addOrUpdate(this.pokemonIcon, PokemonIconAnimMode.ACTIVE);

    this.updateSlotTexture();
    this.slotPb.setFrame("party_pb_sel");
  }

  deselect(): void {
    if (!this.selected) {
      return;
    }

    this.selected = false;
    this.iconAnimHandler.addOrUpdate(this.pokemonIcon, PokemonIconAnimMode.PASSIVE);

    this.updateSlotTexture();
    this.slotPb.setFrame("party_pb");
  }

  setTransfer(transfer: boolean): void {
    if (this.transfer === transfer) {
      return;
    }

    this.transfer = transfer;
    this.updateSlotTexture();
  }

  private updateSlotTexture(): void {
    this.slotBg.setTexture(
      this.slotBgKey,
      `${this.slotBgKey}${this.transfer ? "_swap" : this.pokemon.hp ? "" : "_fnt"}${this.selected ? "_sel" : ""}`,
    );
  }

  destroy(fromScene?: boolean): void {
    // Release the slot's Name-FX frame textures + timer before the container tears down its
    // children (slots are rebuilt frequently; cached frames are reused across rebuilds).
    this.nameFx?.destroy();
    this.nameFx = undefined;
    super.destroy(fromScene);
  }
}

class PartyCancelButton extends Phaser.GameObjects.Container {
  private selected: boolean;
  private partyCancelBg: Phaser.GameObjects.Sprite;
  private partyCancelPb: Phaser.GameObjects.Sprite;

  constructor(x: number, y: number) {
    super(globalScene, x, y);

    this.setup();
  }

  setup() {
    const partyCancelBg = globalScene.add.sprite(0, 0, "party_cancel");
    this.add(partyCancelBg);

    this.partyCancelBg = partyCancelBg;

    const partyCancelPb = globalScene.add.sprite(-17, 0, "party_pb");
    this.add(partyCancelPb);

    this.partyCancelPb = partyCancelPb;

    const partyCancelText = addTextObject(
      -10,
      -7,
      i18next.t("partyUiHandler:cancelButton"),
      TextStyle.PARTY_CANCEL_BUTTON,
    );
    this.add(partyCancelText);
  }

  select() {
    if (this.selected) {
      return;
    }

    this.selected = true;

    this.partyCancelBg.setFrame("party_cancel_sel");
    this.partyCancelPb.setFrame("party_pb_sel");
  }

  deselect() {
    if (!this.selected) {
      return;
    }

    this.selected = false;

    this.partyCancelBg.setFrame("party_cancel");
    this.partyCancelPb.setFrame("party_pb");
  }
}

class PartyDiscardModeButton extends Phaser.GameObjects.Container {
  private selected: boolean;
  private transferIcon: Phaser.GameObjects.Sprite;
  private discardIcon: Phaser.GameObjects.Sprite;
  private textBox: Phaser.GameObjects.Text;
  private party: PartyUiHandler;

  constructor(x: number, y: number, party: PartyUiHandler) {
    super(globalScene, x, y);

    this.setup(party);
  }

  setup(party: PartyUiHandler) {
    this.transferIcon = globalScene.add.sprite(0, 0, "party_transfer");
    this.discardIcon = globalScene.add.sprite(0, 0, "party_discard");
    this.textBox = addTextObject(-8, -7, i18next.t("partyUiHandler:transfer"), TextStyle.PARTY);
    this.party = party;

    this.add(this.transferIcon);
    this.add(this.discardIcon);
    this.add(this.textBox);

    this.clear();
  }

  select() {
    if (this.selected) {
      return;
    }

    this.selected = true;

    this.party.showText(i18next.t("partyUiHandler:changeMode"));

    this.transferIcon.setFrame("selected");
    this.discardIcon.setFrame("selected");
  }

  deselect() {
    if (!this.selected) {
      return;
    }

    this.selected = false;
    this.party.showPartyText();

    this.transferIcon.setFrame("normal");
    this.discardIcon.setFrame("normal");
  }

  /**
   * If the current mode deals with transferring items, toggle the discard items button's name and assets.
   * @param partyMode - The current {@linkcode PartyUiMode}
   * @remarks
   * This will also reveal the button if it is currently hidden.
   */
  public toggleIcon(partyMode: PartyUiMode.MODIFIER_TRANSFER | PartyUiMode.DISCARD): void {
    this.setActive(true).setVisible(true);
    switch (partyMode) {
      case PartyUiMode.MODIFIER_TRANSFER:
        this.transferIcon.setVisible(true);
        this.discardIcon.setVisible(false);
        this.textBox.setVisible(true);
        this.textBox.setText(i18next.t("partyUiHandler:transfer"));
        this.transferIcon.displayWidth = this.textBox.text.length * 9 + 3;
        break;
      case PartyUiMode.DISCARD:
        this.transferIcon.setVisible(false);
        this.discardIcon.setVisible(true);
        this.textBox.setVisible(true);
        this.textBox.setText(i18next.t("partyUiHandler:discard"));
        this.discardIcon.displayWidth = this.textBox.text.length * 9 + 3;
        break;
    }
    const battlerCount = globalScene.currentBattle.getBattlerCount();
    this.setPosition(
      battlerCount > 1 ? DISCARD_BUTTON_X_DOUBLES : DISCARD_BUTTON_X,
      battlerCount >= 3 ? DISCARD_BUTTON_Y_TRIPLES : battlerCount > 1 ? DISCARD_BUTTON_Y_DOUBLES : DISCARD_BUTTON_Y,
    );
  }

  clear() {
    this.setActive(false).setVisible(false);
    this.transferIcon.setVisible(false);
    this.discardIcon.setVisible(false);
    this.textBox.setVisible(false);
  }
}
