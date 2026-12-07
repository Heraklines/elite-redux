import { globalScene } from "#app/global-scene";
import Overrides from "#app/overrides";
import { handleTutorial, Tutorial } from "#app/tutorial";
import { allMoves } from "#data/data-lists";
import { getFunModeConfig } from "#data/elite-redux/er-fun-mode";
import { addItemIconSprite } from "#data/elite-redux/er-item-icon";
import { customItemShopCostMultiplier } from "#data/elite-redux/item-studio/custom-item-hook";
import { queryMoodySceneEffects } from "#data/elite-redux/moody/moody-scene-adapter";
import { getMoodyCoordinatorRewardReplacementRule } from "#data/elite-redux/moody/moody-runtime-game-adapter";
import { getMoodyModeState } from "#data/elite-redux/moody/moody-state";
import { getPokeballAtlasKey } from "#data/pokeball";
import { Button } from "#enums/buttons";
import type { PokeballType } from "#enums/pokeball";
import { ShopCursorTarget } from "#enums/shop-cursor-target";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { HealShopCostModifier, LockModifierTiersModifier, PokemonHeldItemModifier } from "#modifiers/modifier";
import type { ModifierTypeOption } from "#modifiers/modifier-type";
import { getPlayerShopModifierTypeOptionsForWave, TmModifierType } from "#modifiers/modifier-type";
import type { ModifierSelectCallback } from "#phases/select-modifier-phase";
import { AwaitableUiHandler } from "#ui/awaitable-ui-handler";
import { MoveInfoOverlay } from "#ui/move-info-overlay";
import { addTextObject, getModifierTierTextTint, getTextColor, getTextStyleOptions } from "#ui/text";
import { fixedInt, formatMoney, NumberHolder } from "#utils/common";
import i18next from "i18next";
import Phaser from "phaser";

export const SHOP_OPTIONS_ROW_LIMIT = 7;
const SINGLE_SHOP_ROW_YOFFSET = 12;
const DOUBLE_SHOP_ROW_YOFFSET = 24;
/**
 * ER/Moody: the reward toolbar's two "action" anchors on the 320px canvas.
 * The Recycler button must never collide with the reroll label (or its cost
 * text when locking rarity is unavailable). Foundation: "Reroll" (~30px) plus
 * cost text (~30px) leaves free space only past x ≈ 92, and "Manage Items"
 * shrinks to the center whenever the check-team label crowds it. 110 splits
 * the remaining gap without overlapping either neighbor for every observed
 * toolbar permutation, including the densest "reroll+cost+recycler+manage
 * items+check team+lock" stack.
 */
const RECYCLER_BUTTON_X = 110;
const OPTION_BUTTON_YPOSITION = -62;

// ER: dedicated item-description box geometry. X/Y mirror the battle message text
// (messageContainer at 12,-39) so the box overlays the message box exactly.
// VISIBLE_H is the masked window height (~the message box's visible text area);
// descriptions taller than this auto-scroll. Tunable if the clip looks off.
const ITEM_DESC_X = 12;
const ITEM_DESC_Y = -47;
const ITEM_DESC_VISIBLE_H = 45;
/** Compact battle box is 12px shorter (36 vs 48), so the description starts lower and shows less. */
const ITEM_DESC_COMPACT_SHIFT = 12;
function itemDescY(): number {
  return ITEM_DESC_Y + (globalScene.battleTextBoxSize === 1 ? ITEM_DESC_COMPACT_SHIFT : 0);
}
function itemDescVisibleH(): number {
  return ITEM_DESC_VISIBLE_H - (globalScene.battleTextBoxSize === 1 ? ITEM_DESC_COMPACT_SHIFT : 0);
}

export class ModifierSelectUiHandler extends AwaitableUiHandler {
  private modifierContainer: Phaser.GameObjects.Container;
  private rerollButtonContainer: Phaser.GameObjects.Container;
  private lockRarityButtonContainer: Phaser.GameObjects.Container;
  private transferButtonContainer: Phaser.GameObjects.Container;
  private checkButtonContainer: Phaser.GameObjects.Container;
  private continueButtonContainer: Phaser.GameObjects.Container;
  private recyclerButtonContainer: Phaser.GameObjects.Container;
  private rerollCostText: Phaser.GameObjects.Text;
  private lockRarityButtonText: Phaser.GameObjects.Text;
  private moveInfoOverlay: MoveInfoOverlay;
  private moveInfoOverlayActive = false;
  /**
   * ER: a dedicated, masked description box for ITEM descriptions only, drawn at
   * the exact same position/font/wrap as the shared message text so it looks
   * identical, but it auto-scrolls when the (often long ER) description overflows.
   * The general message box (`MessageUiHandler`) is left untouched.
   */
  private itemDescText: Phaser.GameObjects.Text;
  private itemDescMask: Phaser.GameObjects.Graphics;
  private itemDescScroll: Phaser.Tweens.Tween | null = null;
  private moodyRewardText: Phaser.GameObjects.Text;
  protected declare onActionInput: ModifierSelectCallback | null;

  private rowCursor = 0;
  private player: boolean;
  /**
   * If reroll cost is negative, it is assumed there are 0 items in the shop.
   * It will cause reroll button to be disabled, and a "Continue" button to show in the place of shop items
   */
  private rerollCost: number;
  private transferButtonWidth: number;
  private checkButtonWidth: number;

  public options: ModifierOption[];
  public shopOptionsRows: ModifierOption[][];

  private cursorObj: Phaser.GameObjects.Image | null;

  constructor() {
    super(UiMode.CONFIRM);

    this.options = [];
    this.shopOptionsRows = [];
  }

  setup() {
    const ui = this.getUi();

    this.modifierContainer = globalScene.add.container(0, 0);
    ui.add(this.modifierContainer);

    this.moodyRewardText = addTextObject(12, -55, "", TextStyle.PARTY, {
      fontSize: "28px",
      fixedWidth: 286 * 6,
      maxLines: 1,
    })
      .setOrigin(0, 0)
      .setVisible(false);
    this.modifierContainer.add(this.moodyRewardText);

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const styleOptions = getTextStyleOptions(TextStyle.PARTY).styleOptions;

    if (context) {
      context.font = styleOptions.fontSize + "px " + styleOptions.fontFamily;
      this.transferButtonWidth = context.measureText(i18next.t("modifierSelectUiHandler:manageItems")).width;
      this.checkButtonWidth = context.measureText(i18next.t("modifierSelectUiHandler:checkTeam")).width;
    }

    this.transferButtonContainer = globalScene.add.container(
      (globalScene.game.canvas.width - this.checkButtonWidth) / 6 - 21,
      OPTION_BUTTON_YPOSITION,
    );
    this.transferButtonContainer.setName("transfer-btn");
    this.transferButtonContainer.setVisible(false);
    ui.add(this.transferButtonContainer);

    const transferButtonText = addTextObject(-4, -2, i18next.t("modifierSelectUiHandler:manageItems"), TextStyle.PARTY);
    transferButtonText.setName("text-transfer-btn");
    transferButtonText.setOrigin(1, 0);
    this.transferButtonContainer.add(transferButtonText);

    this.checkButtonContainer = globalScene.add.container(globalScene.scaledCanvas.width - 1, OPTION_BUTTON_YPOSITION);
    this.checkButtonContainer.setName("use-btn");
    this.checkButtonContainer.setVisible(false);
    ui.add(this.checkButtonContainer);

    const checkButtonText = addTextObject(-4, -2, i18next.t("modifierSelectUiHandler:checkTeam"), TextStyle.PARTY);
    checkButtonText.setName("text-use-btn");
    checkButtonText.setOrigin(1, 0);
    this.checkButtonContainer.add(checkButtonText);

    this.rerollButtonContainer = globalScene.add.container(16, OPTION_BUTTON_YPOSITION);
    this.rerollButtonContainer.setName("reroll-brn");
    this.rerollButtonContainer.setVisible(false);
    ui.add(this.rerollButtonContainer);

    const rerollButtonText = addTextObject(-4, -2, i18next.t("modifierSelectUiHandler:reroll"), TextStyle.PARTY);
    rerollButtonText.setName("text-reroll-btn");
    rerollButtonText.setOrigin(0, 0);
    this.rerollButtonContainer.add(rerollButtonText);

    this.rerollCostText = addTextObject(0, 0, "", TextStyle.MONEY);
    this.rerollCostText.setName("text-reroll-cost");
    this.rerollCostText.setOrigin(0, 0);
    this.rerollCostText.setPositionRelative(rerollButtonText, rerollButtonText.displayWidth + 5, 1);
    this.rerollButtonContainer.add(this.rerollCostText);

    this.recyclerButtonContainer = globalScene.add.container(RECYCLER_BUTTON_X, OPTION_BUTTON_YPOSITION);
    this.recyclerButtonContainer.setName("recycler-btn").setVisible(false);
    const recyclerButtonText = addTextObject(
      -4,
      -2,
      i18next.t("modifierSelectUiHandler:recycle"),
      TextStyle.PARTY,
    ).setOrigin(0, 0);
    recyclerButtonText.setName("text-recycler-btn");
    this.recyclerButtonContainer.add(recyclerButtonText);
    ui.add(this.recyclerButtonContainer);

    this.lockRarityButtonContainer = globalScene.add.container(16, OPTION_BUTTON_YPOSITION);
    this.lockRarityButtonContainer.setVisible(false);
    ui.add(this.lockRarityButtonContainer);

    this.lockRarityButtonText = addTextObject(
      -4,
      -2,
      i18next.t("modifierSelectUiHandler:lockRarities"),
      TextStyle.PARTY,
    );
    this.lockRarityButtonText.setOrigin(0, 0);
    this.lockRarityButtonContainer.add(this.lockRarityButtonText);

    this.continueButtonContainer = globalScene.add.container(
      globalScene.scaledCanvas.width / 2,
      -(globalScene.scaledCanvas.height / 2),
    );
    this.continueButtonContainer.setVisible(false);
    ui.add(this.continueButtonContainer);

    // Create continue button
    const continueButtonText = addTextObject(
      -24,
      5,
      i18next.t("modifierSelectUiHandler:continueNextWaveButton"),
      TextStyle.MESSAGE,
    );
    continueButtonText.setName("text-continue-btn");
    this.continueButtonContainer.add(continueButtonText);

    // prepare move overlay
    this.moveInfoOverlay = new MoveInfoOverlay({
      delayVisibility: true,
      onSide: true,
      right: true,
      x: 1,
      y: -MoveInfoOverlay.getHeight(true) - 1,
      width: globalScene.scaledCanvas.width - 2,
    });
    ui.add(this.moveInfoOverlay);
    // register the overlay to receive toggle events
    globalScene.addInfoToggle(this.moveInfoOverlay);

    // ER: dedicated, masked, auto-scrolling description box for ITEM descriptions.
    this.ensureItemDescText();
  }

  /**
   * ER (#852): idempotently build the dedicated masked item-description box. Extracted
   * from {@linkcode setup} so it can ALSO be built on demand at the first read
   * ({@linkcode showItemDescription}). In the co-op WATCHER reward-shop mirror the screen
   * is opened read-only and a relayed cursor button can drive `showItemDescription` before
   * / without the normal `setup` path having built this pane - reading `displayHeight` off
   * an unbuilt (undefined) text object was the live P0 crash (#852). Building lazily here
   * guarantees the reader never touches an unbuilt object, in any launch order.
   *
   * Drawn at the SAME coords/font/wrap as the battle message text (messageContainer at
   * 12,-39; TextStyle.MESSAGE; wordWrap 1780) so it overlays the message box pixel-for-pixel
   * - but it scrolls when the description overflows. The shared message box /
   * MessageUiHandler is left untouched.
   */
  private ensureItemDescText(): void {
    if (this.itemDescText) {
      return;
    }
    this.itemDescText = addTextObject(ITEM_DESC_X, ITEM_DESC_Y, "", TextStyle.MESSAGE, {
      wordWrap: { width: 1780 },
    }).setOrigin(0, 0);
    this.itemDescText.setVisible(false);
    this.modifierContainer.add(this.itemDescText);
    // Clip to the message text area. Mirror MoveInfoOverlay's mask: a from-bottom y
    // (negative) maps to an absolute screen y via + canvas height; the graphics is
    // scaled x6 to match the rendered text. Tunable: ITEM_DESC_VISIBLE_H.
    this.itemDescMask = globalScene.make.graphics();
    this.itemDescMask.setScale(6);
    this.drawItemDescMask();
    this.itemDescText.setMask(this.itemDescMask.createGeometryMask());
  }

  /** Redrawn on every show so the clip follows the Battle Text Box Size setting. */
  private drawItemDescMask(): void {
    this.itemDescMask
      .clear()
      .fillStyle(0xffffff)
      .fillRect(ITEM_DESC_X, itemDescY() + globalScene.scaledCanvas.height, 300, itemDescVisibleH());
  }

  /**
   * ER: show an item's description in the dedicated scrolling box (blanking the
   * shared message text underneath so they don't double up), and start a looping
   * scroll if it overflows the visible height. Mirrors MoveInfoOverlay's scroll.
   */
  private showItemDescription(text: string): void {
    // #852: build the pane on demand if the launch path (e.g. the co-op watcher mirror)
    // reached here before `setup` built it - the reader below must never touch an unbuilt object.
    this.ensureItemDescText();
    this.hideItemDescription();
    this.getUi().showText("", 0);
    this.itemDescText.setText(text);
    this.itemDescText.setVisible(true);
    this.drawItemDescMask();
    this.itemDescText.y = itemDescY();
    const overflow = this.itemDescText.displayHeight - itemDescVisibleH();
    if (overflow > 0) {
      this.itemDescScroll = globalScene.tweens.add({
        targets: this.itemDescText,
        delay: fixedInt(2000),
        hold: fixedInt(2000),
        loop: -1,
        duration: fixedInt(Math.max(1, Math.round(overflow)) * 120),
        y: `-=${overflow}`,
      });
    }
  }

  /** ER: hide the dedicated item-description box and stop any scroll. */
  private hideItemDescription(): void {
    if (this.itemDescScroll) {
      this.itemDescScroll.remove();
      this.itemDescScroll = null;
    }
    // #852: `setCursor`/`clear` call this before any description is shown; if the pane was
    // never built (co-op watcher launch order), there is nothing to hide - bail safely.
    if (!this.itemDescText) {
      return;
    }
    this.itemDescText.y = itemDescY();
    this.itemDescText.setText("");
    this.itemDescText.setVisible(false);
  }

  private refreshMoodyRewardContext(slotCount: number): void {
    const enabled = globalScene.gameMode?.isFun === true && getFunModeConfig().moodyMode;
    const state = enabled ? getMoodyModeState() : null;
    if (state == null || !this.player) {
      this.moodyRewardText.setVisible(false);
      return;
    }
    const effects = queryMoodySceneEffects({
      reward: { slotIndex: 0, slotCount: Math.max(1, slotCount) },
    });
    const effectParts: string[] = [];
    if ((effects?.rewardRarityOffset ?? 0) !== 0) {
      effectParts.push(`rarity ${effects!.rewardRarityOffset > 0 ? "+" : ""}${effects!.rewardRarityOffset}`);
    }
    if ((effects?.rewardQuantityMultiplier ?? 1) !== 1) {
      effectParts.push(`quantity x${effects!.rewardQuantityMultiplier.toFixed(2)}`);
    }
    // Only effects that change this screen are listed; boon names (e.g. Blood Market, a biome-market boon) are not.
    const text = effectParts.join(", ");
    this.moodyRewardText.setText(text.length > 0 ? `Boon effect on rewards: ${text}` : "").setVisible(text.length > 0);
  }

  show(args: any[]): boolean {
    globalScene.disableMenu = false;

    if (this.active) {
      if (args.length >= 3) {
        this.awaitingActionInput = true;
        this.onActionInput = args[2];
      }
      if (Array.isArray(args[1])) {
        this.refreshMoodyRewardContext(args[1].length);
      }
      this.moveInfoOverlay.active = this.moveInfoOverlayActive;
      return false;
    }

    if (args.length !== 4 || !Array.isArray(args[1]) || !(args[2] instanceof Function)) {
      return false;
    }

    super.show(args);

    this.getUi().clearText();

    this.player = args[0];
    this.refreshMoodyRewardContext((args[1] as unknown[]).length);

    const partyHasHeldItem =
      this.player
      && globalScene.findModifiers(m => m instanceof PokemonHeldItemModifier && m.isTransferable).length > 0;
    const canLockRarities = !!globalScene.findModifier(m => m instanceof LockModifierTiersModifier);

    this.transferButtonContainer.setVisible(false);
    this.transferButtonContainer.setAlpha(0);

    this.checkButtonContainer.setVisible(false);
    this.checkButtonContainer.setAlpha(0);

    this.rerollButtonContainer.setVisible(false);
    this.rerollButtonContainer.setAlpha(0);

    this.lockRarityButtonContainer.setVisible(false);
    this.lockRarityButtonContainer.setAlpha(0);

    this.continueButtonContainer.setVisible(false);
    this.continueButtonContainer.setAlpha(0);

    this.recyclerButtonContainer.setVisible(false);
    this.recyclerButtonContainer.setAlpha(0);

    this.rerollButtonContainer.setPositionRelative(this.lockRarityButtonContainer, 0, canLockRarities ? -12 : 0);

    this.rerollCost = args[3] as number;

    this.updateRerollCostText();

    const typeOptions = args[1] as ModifierTypeOption[];
    const hasShop = globalScene.gameMode.getShopStatus();
    const baseShopCost = new NumberHolder(globalScene.getWaveMoneyAmount(1));
    globalScene.applyModifier(HealShopCostModifier, true, baseShopCost);
    baseShopCost.value = Math.floor(baseShopCost.value * customItemShopCostMultiplier("healing-shop"));
    const shopTypeOptions = hasShop
      ? getPlayerShopModifierTypeOptionsForWave(globalScene.currentBattle.waveIndex, baseShopCost.value)
      : [];
    const optionsYOffset =
      shopTypeOptions.length > SHOP_OPTIONS_ROW_LIMIT ? -SINGLE_SHOP_ROW_YOFFSET : -DOUBLE_SHOP_ROW_YOFFSET;

    for (let m = 0; m < typeOptions.length; m++) {
      const sliceWidth = globalScene.scaledCanvas.width / (typeOptions.length + 2);
      const option = new ModifierOption(
        sliceWidth * (m + 1) + sliceWidth * 0.5,
        -globalScene.scaledCanvas.height / 2 + optionsYOffset,
        typeOptions[m],
      );
      option.setScale(0.5);
      globalScene.add.existing(option);
      this.modifierContainer.add(option);
      this.options.push(option);
    }

    // Set "Continue" button height based on number of rows in healing items shop
    const continueButton = this.continueButtonContainer.getAt<Phaser.GameObjects.Text>(0);
    continueButton.y = optionsYOffset - 5;
    continueButton.setVisible(this.options.length === 0);

    for (let m = 0; m < shopTypeOptions.length; m++) {
      const row = m < SHOP_OPTIONS_ROW_LIMIT ? 0 : 1;
      const col = m < SHOP_OPTIONS_ROW_LIMIT ? m : m - SHOP_OPTIONS_ROW_LIMIT;
      const rowOptions = shopTypeOptions.slice(
        row ? SHOP_OPTIONS_ROW_LIMIT : 0,
        row ? undefined : SHOP_OPTIONS_ROW_LIMIT,
      );
      const sliceWidth = globalScene.scaledCanvas.width / (rowOptions.length + 2);
      const option = new ModifierOption(
        sliceWidth * (col + 1) + sliceWidth * 0.5,
        -globalScene.scaledCanvas.height / 2 - globalScene.game.canvas.height / 32 - (42 - (28 * row - 1)),
        shopTypeOptions[m],
      );
      option.setScale(0.375);
      globalScene.add.existing(option);
      this.modifierContainer.add(option);

      if (row >= this.shopOptionsRows.length) {
        this.shopOptionsRows.push([]);
      }
      this.shopOptionsRows[row].push(option);
    }

    const maxUpgradeCount = typeOptions.map(to => to.upgradeCount).reduce((max, current) => Math.max(current, max), 0);

    /* Force updateModifiers without pokemonSpecificModifiers */
    globalScene.getModifierBar().updateModifiers(globalScene.modifiers, true);

    /* Multiplies the appearance duration by the speed parameter so that it is always constant, and avoids "flashbangs" at game speed x5 */
    globalScene.showShopOverlay(750 * globalScene.gameSpeed);
    globalScene.updateAndShowText(750, true);
    globalScene.updateBiomeWaveText();
    globalScene.updateMoneyText();

    // DO NOT REMOVE: Fixes bug which allows action input to be processed before the UI is shown,
    // causing errors if reroll is selected
    this.awaitingActionInput = false;

    const { promise: tweenPromise, resolve: tweenResolve } = Promise.withResolvers<void>();
    let i = 0;

    // #region: animation
    /** Holds promises that resolve once each reward's *upgrade animation* has finished playing */
    const rewardAnimPromises: Promise<void>[] = [];
    /** Holds promises that resolves once *all* animations for a reward have finished playing */
    const rewardAnimAllSettledPromises: Promise<void>[] = [];

    /*
     * A counter here is used instead of a loop to "stagger" the apperance of each reward,
     * using `sine.easeIn` to speed up the appearance of the rewards as each animation progresses.
     *
     * The `onComplete` callback for this tween is set to resolve once the upgrade animations
     * for each reward has finished playing, allowing for the next set of animations to
     * start to appear.
     */
    globalScene.tweens.addCounter({
      ease: "Sine.easeIn",
      duration: 1250,
      onUpdate: t => {
        // The bang here is safe, as `getValue()` only returns null if the tween has been destroyed (which obviously isn't the case inside onUpdate)
        const value = t.getValue()!;
        const index = Math.floor(value * typeOptions.length);
        while (index > i && index <= typeOptions.length) {
          const option = this.options[i];
          if (option) {
            rewardAnimPromises.push(
              option.show(
                Math.floor((1 - value) * 1250) * 0.325 + 2000 * maxUpgradeCount,
                -(maxUpgradeCount - typeOptions[i].upgradeCount),
                rewardAnimAllSettledPromises,
              ),
            );
          }
          i++;
        }
      },
      onComplete: () => {
        Promise.allSettled(rewardAnimPromises).then(() => tweenResolve());
      },
    });

    /** Holds promises that resolve once each shop item has finished animating */
    const shopAnimPromises: Promise<void>[] = [];
    globalScene.time.delayedCall(1000 + maxUpgradeCount * 2000, () => {
      for (const shopOption of this.shopOptionsRows.flat()) {
        // It is safe to skip awaiting the `show` method here,
        // as the promise it returns is also part of the promise appended to `shopAnimPromises`,
        // which is awaited later on.
        shopOption.show(0, 0, shopAnimPromises, false);
      }
    });

    tweenPromise.then(() => {
      globalScene.time.delayedCall(500, () => {
        if (partyHasHeldItem) {
          this.transferButtonContainer.setAlpha(0);
          this.transferButtonContainer.setVisible(true);
          globalScene.tweens.add({
            targets: this.transferButtonContainer,
            alpha: 1,
            duration: 250,
          });
        }

        this.rerollButtonContainer.setAlpha(0);
        this.checkButtonContainer.setAlpha(0);
        this.lockRarityButtonContainer.setAlpha(0);
        this.continueButtonContainer.setAlpha(0);
        this.recyclerButtonContainer.setAlpha(0);
        this.rerollButtonContainer.setVisible(true);
        this.checkButtonContainer.setVisible(true);
        this.continueButtonContainer.setVisible(this.rerollCost < 0);
        this.lockRarityButtonContainer.setVisible(canLockRarities);
        const recycler = getMoodyModeState()?.boons.find(
          boon => boon.boonId === "recycler" && !boon.dormant && boon.progress?.flags?.recyclerUsedThisScreen !== true,
        );
        this.recyclerButtonContainer.setVisible(this.player && recycler != null && this.options.length > 1);
        // Shift right of any on-screen reroll cost before fading in so the two
        // labels never overlap for a single frame.
        this.positionRecyclerButton();

        globalScene.tweens.add({
          targets: [this.checkButtonContainer, this.continueButtonContainer, this.recyclerButtonContainer],
          alpha: 1,
          duration: 250,
        });

        globalScene.tweens.add({
          targets: [this.rerollButtonContainer, this.lockRarityButtonContainer],
          alpha: this.rerollCost < 0 ? 0.5 : 1,
          duration: 250,
        });

        // Ensure that the reward animations have completed before allowing input to proceed.
        // Required to ensure that the user cannot interact with the UI before the animations
        // have completed, (which, among other things, would allow the GameObjects to be destroyed
        // before the animations have completed, causing errors).
        Promise.allSettled([...shopAnimPromises, ...rewardAnimAllSettledPromises]).then(() => {
          const updateCursorTarget = () => {
            try {
              if (globalScene.shopCursorTarget === ShopCursorTarget.CHECK_TEAM) {
                this.setRowCursor(0);
                this.setCursor(2);
              } else if (globalScene.shopCursorTarget === ShopCursorTarget.SHOP && this.shopOptionsRows.length === 0) {
                // #853: fall back to the rewards row whenever there is NO shop row to land on.
                // This covers both a mode with no shop (`!hasShop`, which leaves shopOptionsRows
                // empty) AND a shop-enabled mode whose shop row is empty THIS wave (a x10 boss
                // wave, or a `shopNoHeal` biome like the Wasteland).
                this.setRowCursor(ShopCursorTarget.REWARDS);
                this.setCursor(0);
              } else {
                this.setRowCursor(globalScene.shopCursorTarget);
                this.setCursor(0);
              }
            } catch (error) {
              // A stale/corrupt cursor target or unexpectedly short option row must
              // never prevent awaitingActionInput from being armed. Recover onto the
              // free-reward row (whose empty state has a Continue button) and report
              // the bad state for the next Send Logs capture.
              console.warn("[reward-shop] invalid initial cursor target; recovered to rewards", error);
              this.rowCursor = ShopCursorTarget.REWARDS;
              this.cursor = -1;
              this.setCursor(0);
            }
          };

          const armInput = () => {
            this.awaitingActionInput = true;
            this.onActionInput = args[2];
          };

          updateCursorTarget();

          handleTutorial(Tutorial.SELECT_ITEM)
            .then(res => {
              if (res) {
                updateCursorTarget();
              }
            })
            .catch(error => {
              // Tutorial presentation is cosmetic. A rejected tutorial promise
              // previously left a perfectly rendered reward screen permanently
              // unable to accept input.
              console.warn("[reward-shop] item tutorial failed; continuing without it", error);
              updateCursorTarget();
            })
            .finally(armInput);
        });
      });
    });

    // #endregion: animation

    return true;
  }

  processInput(button: Button): boolean {
    const ui = this.getUi();

    if (!this.awaitingActionInput) {
      return false;
    }

    let success = false;

    if (button === Button.ACTION) {
      success = true;
      if (this.onActionInput) {
        const originalOnActionInput = this.onActionInput;
        this.awaitingActionInput = false;
        this.onActionInput = null;
        if (originalOnActionInput(this.rowCursor, this.cursor)) {
          this.moveInfoOverlayActive = this.moveInfoOverlay.active;
          this.moveInfoOverlay.setVisible(false);
          this.moveInfoOverlay.active = false; // this is likely unnecessary, but it should help future prove the UI
        } else {
          this.awaitingActionInput = true;
          this.onActionInput = originalOnActionInput;
        }
      }
    } else if (button === Button.CANCEL) {
      if (this.player) {
        success = true;
        // #613: leaving the shop opens the "skip taking an item?" CONFIRM prompt over this
        // screen. The dedicated item-description box stays put unless cleared, so a long
        // description drew underneath the confirm prompt. Hide it before the prompt opens.
        this.hideItemDescription();
        if (this.onActionInput) {
          const originalOnActionInput = this.onActionInput;
          this.awaitingActionInput = false;
          this.onActionInput = null;
          // TODO: What is a good fallback to pass to this?
          originalOnActionInput(-1, -1);
          this.moveInfoOverlayActive = this.moveInfoOverlay.active;
          this.moveInfoOverlay.setVisible(false);
          this.moveInfoOverlay.active = false; // don't clear here as we might need to restore the UI in case the user cancels the action
        }
      }
    } else {
      switch (button) {
        case Button.UP:
          if (this.rowCursor === 0 && this.cursor === 3) {
            success = this.setCursor(0);
          } else if (this.rowCursor < this.shopOptionsRows.length + 1) {
            success = this.setRowCursor(this.rowCursor + 1);
          } else {
            success = this.setRowCursor(0);
          }
          break;
        case Button.DOWN:
          if (this.rowCursor) {
            success = this.setRowCursor(this.rowCursor - 1);
          } else if (this.lockRarityButtonContainer.visible && this.cursor === 0) {
            success = this.setCursor(3);
          } else {
            success = this.setRowCursor(this.shopOptionsRows.length + 1);
          }
          break;
        case Button.LEFT:
          if (!this.rowCursor) {
            success = this.moveToolbarCursor(-1);
          } else if (this.cursor) {
            success = this.setCursor(this.cursor - 1);
          } else if (this.rowCursor === 1 && this.options.length === 0) {
            success = false;
          } else {
            success = this.setCursor(this.getRowItems(this.rowCursor) - 1);
          }
          break;
        case Button.RIGHT:
          if (!this.rowCursor) {
            success = this.moveToolbarCursor(1);
          } else if (this.cursor < this.getRowItems(this.rowCursor) - 1) {
            success = this.setCursor(this.cursor + 1);
          } else if (this.rowCursor === 1 && this.options.length === 0) {
            success = this.setRowCursor(0);
          } else {
            success = this.setCursor(0);
          }
          break;
      }
    }

    if (success) {
      ui.playSelect();
    }

    return success;
  }

  setCursor(cursor: number): boolean {
    const ui = this.getUi();
    const ret = super.setCursor(cursor);

    if (!this.cursorObj) {
      this.cursorObj = globalScene.add.image(0, 0, "cursor");
      this.modifierContainer.add(this.cursorObj);
    }

    const options = this.rowCursor === 1 ? this.options : this.shopOptionsRows.at(-(this.rowCursor - 1));

    if (this.rowCursor > 1 && options == null) {
      // Defensive recovery for a stale row cursor. The ordinary entry path
      // already prevents this (#853), but a malformed saved setting or a future
      // dynamic shop mutation must not turn it into an unhandled rejection.
      this.rowCursor = ShopCursorTarget.REWARDS;
      this.cursor = -1;
      return this.setCursor(0);
    }

    this.cursorObj.setScale(this.rowCursor === 1 ? 2 : this.rowCursor >= 2 ? 1.5 : 1);

    // the modifier selection has been updated, always hide the overlay
    this.moveInfoOverlay.clear();
    // ER: hide the dedicated item-description box too; the item branch below
    // re-shows it, non-item rows fall back to the normal message text.
    this.hideItemDescription();
    if (this.rowCursor) {
      if (this.rowCursor === 1 && options!.length === 0) {
        // Continue button when no shop items
        this.cursorObj.setScale(1.25);
        this.cursorObj.setPosition(
          globalScene.scaledCanvas.width / 3 + 23,
          -globalScene.scaledCanvas.height / 2
            - (this.shopOptionsRows.length > 1 ? SINGLE_SHOP_ROW_YOFFSET - 2 : DOUBLE_SHOP_ROW_YOFFSET - 2),
        );
        ui.showText(i18next.t("modifierSelectUiHandler:continueNextWaveDescription"));
        return ret;
      }

      if (this.cursor < 0 || this.cursor >= options!.length) {
        this.cursor = Math.max(0, Math.min(this.cursor, options!.length - 1));
      }

      const sliceWidth = globalScene.scaledCanvas.width / (options!.length + 2);
      if (this.rowCursor < 2) {
        // Cursor on free items
        this.cursorObj.setPosition(
          sliceWidth * (cursor + 1) + sliceWidth * 0.5 - 20,
          -globalScene.scaledCanvas.height / 2
            - (this.shopOptionsRows.length > 1 ? SINGLE_SHOP_ROW_YOFFSET - 2 : DOUBLE_SHOP_ROW_YOFFSET - 2),
        );
      } else {
        // Cursor on paying items
        this.cursorObj.setPosition(
          sliceWidth * (cursor + 1) + sliceWidth * 0.5 - 16,
          -globalScene.scaledCanvas.height / 2
            - globalScene.game.canvas.height / 32
            - (-14 + 28 * (this.rowCursor - (this.shopOptionsRows.length - 1))),
        );
      }

      const type = options![this.cursor].modifierTypeOption.type;
      if (type) {
        this.showItemDescription(type.getDescription());
      }
      if (type instanceof TmModifierType) {
        // prepare the move overlay to be shown with the toggle
        this.moveInfoOverlay.show(allMoves[type.moveId]);
      }
    } else if (cursor === 0) {
      this.cursorObj.setPosition(
        6,
        this.lockRarityButtonContainer.visible ? OPTION_BUTTON_YPOSITION - 8 : OPTION_BUTTON_YPOSITION + 4,
      );
      ui.showText(i18next.t("modifierSelectUiHandler:rerollDesc"));
    } else if (cursor === 1) {
      this.cursorObj.setPosition(
        (globalScene.game.canvas.width - this.transferButtonWidth - this.checkButtonWidth) / 6 - 30,
        OPTION_BUTTON_YPOSITION + 4,
      );
      ui.showText(i18next.t("modifierSelectUiHandler:manageItemsDesc"));
    } else if (cursor === 2) {
      this.cursorObj.setPosition(
        (globalScene.game.canvas.width - this.checkButtonWidth) / 6 - 10,
        OPTION_BUTTON_YPOSITION + 4,
      );
      ui.showText(i18next.t("modifierSelectUiHandler:checkTeamDesc"));
    } else if (cursor === 4) {
      this.cursorObj.setPosition(this.recyclerButtonContainer.x - 10, OPTION_BUTTON_YPOSITION + 4);
      ui.showText("Destroy one reward offer and improve the remaining offers.");
    } else {
      this.cursorObj.setPosition(6, OPTION_BUTTON_YPOSITION + 4);
      ui.showText(i18next.t("modifierSelectUiHandler:lockRaritiesDesc"));
    }

    return ret;
  }

  setRowCursor(rowCursor: number): boolean {
    const lastRowCursor = this.rowCursor;

    if (rowCursor !== lastRowCursor) {
      this.rowCursor = rowCursor;
      let newCursor = Math.round(
        (this.cursor / Math.max(this.getRowItems(lastRowCursor) - 1, 1)) * (this.getRowItems(rowCursor) - 1),
      );
      if (rowCursor === 1 && this.options.length === 0) {
        // Handle empty shop
        newCursor = 0;
      }
      if (rowCursor === 0) {
        if (this.options.length === 0) {
          newCursor = 1;
        }
        if (newCursor === 0 && !this.rerollButtonContainer.visible) {
          newCursor = 1;
        }
        if (newCursor === 1 && !this.transferButtonContainer.visible) {
          newCursor = 2;
        }
        if (!this.toolbarCursorOrder().includes(newCursor)) {
          newCursor = this.toolbarCursorOrder()[0] ?? 2;
        }
      }
      // Allows to find lock rarity button when looping from the top
      if (rowCursor === 0 && lastRowCursor > 1 && newCursor === 0 && this.lockRarityButtonContainer.visible) {
        newCursor = 3;
      }
      // Allows to loop to top when lock rarity button is shown
      if (rowCursor === this.shopOptionsRows.length + 1 && lastRowCursor === 0 && this.cursor === 3) {
        newCursor = 0;
      }
      this.cursor = -1;
      this.setCursor(newCursor);
      return true;
    }

    return false;
  }

  /** Absolute cosmetic cursor checkpoint for the co-op reward-screen projector. */
  getCoopMirrorCursorState(): readonly [rowCursor: number, cursor: number] | null {
    return this.awaitingActionInput ? [this.rowCursor, this.cursor] : null;
  }

  /**
   * Apply the owner's absolute cosmetic cursor checkpoint. Mechanics remain owned by the
   * interaction commit; this only prevents account-local cursor preferences and nested-screen
   * returns from giving the watcher a different visible starting point for later button replay.
   */
  applyCoopMirrorCursorState(state: readonly number[]): boolean {
    if (!this.awaitingActionInput) {
      return false;
    }
    const [rowCursor, cursor] = state;
    const maxRow = this.shopOptionsRows.length + 1;
    if (!Number.isSafeInteger(rowCursor) || !Number.isSafeInteger(cursor) || rowCursor < 0 || rowCursor > maxRow) {
      return true;
    }
    const rowItems = rowCursor === 0 ? 5 : this.getRowItems(rowCursor);
    if (cursor < 0 || cursor >= rowItems) {
      return true;
    }
    if (this.rowCursor !== rowCursor) {
      this.setRowCursor(rowCursor);
    }
    this.setCursor(cursor);
    return true;
  }

  private getRowItems(rowCursor: number): number {
    switch (rowCursor) {
      case 0:
        return 5;
      case 1:
        return this.options.length;
      default:
        return this.shopOptionsRows.at(-(rowCursor - 1))!.length;
    }
  }

  private toolbarCursorOrder(): number[] {
    return [
      ...(this.rerollButtonContainer.visible ? [0] : []),
      ...(this.recyclerButtonContainer.visible ? [4] : []),
      ...(this.transferButtonContainer.visible ? [1] : []),
      ...(this.checkButtonContainer.visible ? [2] : []),
      ...(this.lockRarityButtonContainer.visible ? [3] : []),
    ];
  }

  private moveToolbarCursor(delta: -1 | 1): boolean {
    const order = this.toolbarCursorOrder();
    if (order.length < 2) {
      return false;
    }
    const current = Math.max(0, order.indexOf(this.cursor));
    return this.setCursor(order[(current + delta + order.length) % order.length]);
  }

  setRerollCost(rerollCost: number): void {
    this.rerollCost = rerollCost;
  }

  updateCostText(): void {
    const shopOptions = this.shopOptionsRows.flat();
    for (const shopOption of shopOptions) {
      shopOption.updateCostText();
    }

    this.updateRerollCostText();
  }

  updateRerollCostText(): void {
    const rerollDisabled = this.rerollCost < 0;
    if (rerollDisabled) {
      this.rerollCostText.setVisible(false);
      this.positionRecyclerButton();
      return;
    }
    this.rerollCostText.setVisible(true);
    // A boon (e.g. No Takebacks) can change the reroll price; show what will really be charged.
    const rule = getMoodyCoordinatorRewardReplacementRule("reroll", this.rerollCost, 0);
    const shownCost = rule.cost;
    const canReroll = globalScene.money >= shownCost && !rule.disabled;

    const formattedMoney = formatMoney(globalScene.moneyFormat, shownCost);

    this.rerollCostText.setText(i18next.t("modifierSelectUiHandler:rerollCost", { formattedMoney }));
    this.rerollCostText.setColor(getTextColor(canReroll ? TextStyle.MONEY : TextStyle.PARTY_RED));
    this.rerollCostText.setShadowColor(getTextColor(canReroll ? TextStyle.MONEY : TextStyle.PARTY_RED, true));
    this.positionRecyclerButton();
  }

  /**
   * ER/Moody: keep the Recycler toolbar control clear of the reroll cost. The
   * cost text only renders when the rarity lock hides it, so the Recycler
   * anchor slides right whenever the cost string is actually on screen and
   * back when it isn't; the same pass runs on visibility changes (show) and
   * on language-independent size changes (updateRerollCostText).
   */
  private positionRecyclerButton(): void {
    if (!this.recyclerButtonContainer) {
      return;
    }
    const baseX = RECYCLER_BUTTON_X;
    const costWidth = this.rerollCostText?.visible === true ? this.rerollCostText.displayWidth : 0;
    const targetX = baseX + (costWidth > 0 ? costWidth + 8 : 0);
    this.recyclerButtonContainer.setX(targetX);
  }

  updateLockRaritiesText(): void {
    const textStyle = globalScene.lockModifierTiers ? TextStyle.SUMMARY_BLUE : TextStyle.PARTY;
    this.lockRarityButtonText.setColor(getTextColor(textStyle));
    this.lockRarityButtonText.setShadowColor(getTextColor(textStyle, true));
  }

  clear() {
    super.clear();
    this.moodyRewardText?.setVisible(false);

    this.moveInfoOverlay.clear();
    this.moveInfoOverlayActive = false;
    this.hideItemDescription();
    this.awaitingActionInput = false;
    this.onActionInput = null;
    this.getUi().clearText();
    this.getUi().getMessageHandler().hideNameText();
    this.eraseCursor();

    // Reset cursor positions
    this.cursor = 0;
    this.rowCursor = 0;

    /* Multiplies the fade time duration by the speed parameter so that it is always constant, and avoids "flashbangs" at game speed x5 */
    globalScene.hideShopOverlay(750 * globalScene.gameSpeed);
    globalScene.hideLuckText(250);

    /* Normally already called just after the shop, but not sure if it happens in 100% of cases */
    globalScene.getModifierBar().updateModifiers(globalScene.modifiers);

    const options = this.options.concat(this.shopOptionsRows.flat());
    this.options.splice(0, this.options.length);
    this.shopOptionsRows.splice(0, this.shopOptionsRows.length);

    globalScene.tweens.add({
      targets: options,
      scale: 0.01,
      duration: 250,
      ease: "Cubic.easeIn",
      onComplete: () => {
        options.forEach(o => {
          o.destroy();
        });
      },
    });

    [
      this.rerollButtonContainer,
      this.checkButtonContainer,
      this.transferButtonContainer,
      this.lockRarityButtonContainer,
      this.recyclerButtonContainer,
      this.continueButtonContainer,
    ].forEach(container => {
      if (container.visible) {
        globalScene.tweens.add({
          targets: container,
          alpha: 0,
          duration: 250,
          ease: "Cubic.easeIn",
          onComplete: () => {
            if (this.options.length === 0) {
              container.setVisible(false);
            } else {
              container.setAlpha(1);
            }
          },
        });
      }
    });
  }

  eraseCursor() {
    if (this.cursorObj) {
      this.cursorObj.destroy();
    }
    this.cursorObj = null;
  }
}

export class ModifierOption extends Phaser.GameObjects.Container {
  public modifierTypeOption: ModifierTypeOption;
  private pb: Phaser.GameObjects.Sprite;
  private pbTint: Phaser.GameObjects.Sprite;
  private itemContainer: Phaser.GameObjects.Container;
  private item: Phaser.GameObjects.Sprite;
  private itemTint: Phaser.GameObjects.Sprite;
  private itemText: Phaser.GameObjects.Text;
  private itemCostText: Phaser.GameObjects.Text;

  constructor(x: number, y: number, modifierTypeOption: ModifierTypeOption) {
    super(globalScene, x, y);

    this.modifierTypeOption = modifierTypeOption;

    this.setup();
  }

  setup() {
    if (!this.modifierTypeOption.cost) {
      const getPb = (): Phaser.GameObjects.Sprite => {
        const pb = globalScene.add.sprite(0, -182, "pb", this.getPbAtlasKey(-this.modifierTypeOption.upgradeCount));
        pb.setScale(2);
        return pb;
      };

      this.pb = getPb();
      this.add(this.pb);

      this.pbTint = getPb();
      this.pbTint.setVisible(false);
      this.add(this.pbTint);
    }

    this.itemContainer = globalScene.add.container(0, 0);
    this.itemContainer.setScale(0.5);
    this.itemContainer.setAlpha(0);
    this.add(this.itemContainer);

    const getItem = () => {
      // ER custom items (tactical/reactive/gems/seeds) are STANDALONE er_* textures,
      // NOT frames in the "items" atlas - the plain atlas-frame lookup blanked them on
      // the reward screen (live log 2026-07-18). addItemIconSprite resolves either.
      const item = addItemIconSprite(0, 0, this.modifierTypeOption.type?.iconImage);
      // ER reskinned items (#437): Ward Stones / community items carry their
      // recolor on the ModifierType - without applying it here the shop
      // offered a Copper Rod that looked like a plain Quick Claw.
      const iconTint = this.modifierTypeOption.type?.iconTint;
      if (iconTint != null) {
        item.setTint(iconTint);
      }
      const iconAlpha = this.modifierTypeOption.type?.iconAlpha;
      if (iconAlpha != null) {
        item.setAlpha(iconAlpha);
      }
      return item;
    };

    this.item = getItem();
    this.itemContainer.add(this.item);

    if (!this.modifierTypeOption.cost) {
      this.itemTint = getItem();
      this.itemTint.setTintFill(Phaser.Display.Color.GetColor(255, 192, 255));
      this.itemContainer.add(this.itemTint);
    }

    this.itemText = addTextObject(0, 35, this.modifierTypeOption.type?.name!, TextStyle.PARTY, { align: "center" }); // TODO: is this bang correct?
    this.itemText.setOrigin(0.5, 0);
    this.itemText.setAlpha(0);
    this.itemText.setTint(
      this.modifierTypeOption.type?.tier ? getModifierTierTextTint(this.modifierTypeOption.type?.tier) : undefined,
    );
    this.add(this.itemText);

    if (this.modifierTypeOption.cost) {
      this.itemCostText = addTextObject(0, 45, "", TextStyle.MONEY, {
        align: "center",
      });

      this.itemCostText.setOrigin(0.5, 0);
      this.itemCostText.setAlpha(0);
      this.add(this.itemCostText);

      this.updateCostText();
    }
  }

  /**
   * ER #440: reveal the option instantly (no reward bounce/upgrade tweens) for
   * the static Biome Market grid. Just shows the icon, name and price.
   */
  revealInstant(): void {
    this.itemContainer.setScale(0.5);
    this.itemContainer.setAlpha(1);
    this.itemText?.setAlpha(1);
    this.itemCostText?.setAlpha(1);
  }

  /**
   * Start the tweens responsible for animating the option's appearance
   *
   * @privateRemarks
   * This method is unusual. It "returns" (one via the actual return, one by via appending to the `promiseHolder`
   * parameter) two promises. The promise returned by the method resolves once the option's appearance animations have
   * completed, and is meant to allow callers to synchronize with the completion of the option's appearance animations.
   * The promise appended to `promiseHolder` resolves once *all* animations started by this method have completed,
   * and should be used by callers to ensure that all animations have completed before proceeding.
   *
   * @param remainingDuration - The duration in milliseconds that the animation can play for
   * @param upgradeCountOffset - The offset to apply to the upgrade count for options whose rarity is being upgraded
   * @param promiseHolder - A promise that resolves once all tweens started by this method have completed will be pushed to this array.
   * @param isReward - Whether the option being shown is a reward, meaning it should show pokeball and upgrade animations.
   * @returns A promise that resolves once the *option's apperance animations* have completed. This promise will resolve _before_ all
   *   promises that are initiated in this method complete. Instead, the `promiseHolder` array will contain a new promise
   *   that will resolve once all animations have completed.
   *
   */
  async show(
    remainingDuration: number,
    upgradeCountOffset: number,
    promiseHolder: Promise<void>[],
    isReward = true,
  ): Promise<void> {
    /** Promises for the pokeball and upgrade animations */
    const animPromises: Promise<void>[] = [];
    if (isReward) {
      const { promise: bouncePromise, resolve: resolveBounce } = Promise.withResolvers<void>();
      globalScene.tweens.add({
        targets: this.pb,
        y: 0,
        duration: 1250,
        ease: "Bounce.Out",
        onComplete: () => {
          resolveBounce();
        },
      });
      animPromises.push(bouncePromise);

      let lastValue = 1;
      let bounceCount = 0;
      let bounce = false;

      globalScene.tweens.addCounter({
        from: 1,
        to: 0,
        duration: 1250,
        ease: "Bounce.Out",
        onUpdate: t => {
          if (!globalScene) {
            return;
          }
          const value = t.getValue()!;
          if (!bounce && value > lastValue) {
            globalScene.playSound("se/pb_bounce_1", {
              volume: 1 / ++bounceCount,
            });
            bounce = true;
          } else if (bounce && value < lastValue) {
            bounce = false;
          }
          lastValue = value;
        },
      });

      // TODO: Figure out proper delay between chains and then convert this into a single tween chain
      // rather than starting multiple tween chains.

      for (let u = 0; u < this.modifierTypeOption.upgradeCount; u++) {
        const { resolve, promise } = Promise.withResolvers<void>();
        globalScene.tweens.chain({
          tweens: [
            {
              delay: remainingDuration - 2000 * (this.modifierTypeOption.upgradeCount - (u + 1 + upgradeCountOffset)),
              onStart: () => {
                globalScene.playSound("se/upgrade", {
                  rate: 1 + 0.25 * u,
                });
                this.pbTint.setPosition(this.pb.x, this.pb.y).setTintFill(0xffffff).setVisible(true).setAlpha(0);
              },
              targets: this.pbTint,
              alpha: 1,
              duration: 1000,
              ease: "Sine.easeIn",
              onComplete: () => {
                this.pb.setTexture("pb", this.getPbAtlasKey(-this.modifierTypeOption.upgradeCount + (u + 1)));
              },
            },
            {
              targets: this.pbTint,
              alpha: 0,
              duration: 750,
              ease: "Sine.easeOut",
              onComplete: () => {
                this.pbTint.setVisible(false);
                resolve();
              },
            },
          ],
        });
        animPromises.push(promise);
      }
    }

    const finalPromises: Promise<void>[] = [];
    globalScene.time.delayedCall(remainingDuration + 2000, () => {
      if (isReward) {
        this.pb.setTexture("pb", `${this.getPbAtlasKey(0)}_open`);
        globalScene.playSound("se/pb_rel");

        const { resolve: pbResolve, promise: pbPromise } = Promise.withResolvers<void>();

        globalScene.tweens.add({
          targets: this.pb,
          duration: 500,
          ease: "Sine.easeIn",
          alpha: 0,
          onComplete: () => {
            Promise.allSettled(animPromises).then(() => this.pb.destroy());
            pbResolve();
          },
        });
        finalPromises.push(pbPromise);
      }

      /** Delay for the rest of the tweens to ensure they show after the pokeball animation begins to appear */
      const delay = isReward ? 250 : 0;

      const { resolve: itemResolve, promise: itemPromise } = Promise.withResolvers<void>();
      globalScene.tweens.add({
        targets: this.itemContainer,
        delay,
        duration: 500,
        ease: "Elastic.Out",
        scale: 2,
        alpha: 1,
        onComplete: () => {
          itemResolve();
        },
      });
      finalPromises.push(itemPromise);

      if (isReward) {
        const { resolve: itemTintResolve, promise: itemTintPromise } = Promise.withResolvers<void>();
        globalScene.tweens.add({
          targets: this.itemTint,
          alpha: 0,
          delay,
          duration: 500,
          ease: "Sine.easeIn",
          onComplete: () => {
            this.itemTint.destroy();
            itemTintResolve();
          },
        });
        finalPromises.push(itemTintPromise);
      }

      const { resolve: itemTextResolve, promise: itemTextPromise } = Promise.withResolvers<void>();
      globalScene.tweens.add({
        targets: this.itemText,
        delay,
        duration: 500,
        alpha: 1,
        y: 25,
        ease: "Cubic.easeInOut",
        onComplete: () => itemTextResolve(),
      });
      finalPromises.push(itemTextPromise);

      if (this.itemCostText) {
        const { resolve: itemCostResolve, promise: itemCostPromise } = Promise.withResolvers<void>();
        globalScene.tweens.add({
          targets: this.itemCostText,
          delay,
          duration: 500,
          alpha: 1,
          y: 35,
          ease: "Cubic.easeInOut",
          onComplete: () => itemCostResolve(),
        });
        finalPromises.push(itemCostPromise);
      }
    });
    // The `.then` suppresses the return type for the Promise.allSettled so that it returns void.
    promiseHolder.push(Promise.allSettled([...animPromises, ...finalPromises]).then());

    await Promise.allSettled(animPromises);
  }

  getPbAtlasKey(tierOffset = 0) {
    return getPokeballAtlasKey((this.modifierTypeOption.type?.tier! + tierOffset) as number as PokeballType); // TODO: is this bang correct?
  }

  updateCostText(): void {
    const cost = Overrides.WAIVE_ROLL_FEE_OVERRIDE ? 0 : this.modifierTypeOption.cost;
    const textStyle = cost <= globalScene.money ? TextStyle.MONEY : TextStyle.PARTY_RED;

    const formattedMoney = formatMoney(globalScene.moneyFormat, cost);

    this.itemCostText.setText(i18next.t("modifierSelectUiHandler:itemCost", { formattedMoney }));
    this.itemCostText.setColor(getTextColor(textStyle, false));
    this.itemCostText.setShadowColor(getTextColor(textStyle, true));
  }
}
