import { globalScene } from "#app/global-scene";
import type { Challenge } from "#data/challenge";
import { favourToIntegerRewardMultiplier, getRunFavourCap, getRunShinyFavour } from "#data/elite-redux/er-shiny-favour";
import { Button } from "#enums/buttons";
import { Challenges } from "#enums/challenges";
import { Color, ShadowColor } from "#enums/color";
import { TextStyle } from "#enums/text-style";
import type { UiMode } from "#enums/ui-mode";
import { addTextObject } from "#ui/text";
import { UiHandler } from "#ui/ui-handler";
import { addWindow } from "#ui/ui-theme";
import { getLocalizedSpriteKey } from "#utils/common";
import { loadLastChallenges, saveLastChallenges } from "#utils/data";
import i18next from "i18next";
import BBCodeText from "phaser3-rex-plugins/plugins/bbcodetext";

type ChallengeLabel = {
  label: Phaser.GameObjects.Text;
  value: Phaser.GameObjects.Text;
  leftArrow: Phaser.GameObjects.Image;
  rightArrow: Phaser.GameObjects.Image;
};

const MAX_ROWS_TO_DISPLAY = 9;

/** Handles all the UI for choosing optional challenges. */
export class GameChallengesUiHandler extends UiHandler {
  private challengesContainer: Phaser.GameObjects.Container;
  private valuesContainer: Phaser.GameObjects.Container;

  private scrollCursor: number;

  private optionsBg: Phaser.GameObjects.NineSlice;

  // private difficultyText: Phaser.GameObjects.Text;

  private descriptionText: BBCodeText;

  private readonly challengeLabels: ChallengeLabel[] = [];
  private monoTypeValue: Phaser.GameObjects.Sprite;

  // ER: "Favour" → shiny + candy readout shown in the header's empty space.
  private favourIcon: Phaser.GameObjects.Sprite;
  // ER (#382): header "Last Setup" button (UP from the top row focuses it).
  private lastSetupBtnBg: Phaser.GameObjects.NineSlice;
  private lastSetupBtnText: Phaser.GameObjects.Text;
  private headerCursorObj: Phaser.GameObjects.NineSlice;
  private onHeaderButton = false;
  private favourCandyIcon: Phaser.GameObjects.Sprite;
  private favourText: Phaser.GameObjects.Text;
  private activeLoadoutHeader: Phaser.GameObjects.Text;
  private activeLoadoutText: Phaser.GameObjects.Text;
  private scrollUpArrow: Phaser.GameObjects.Image;
  private scrollDownArrow: Phaser.GameObjects.Image;

  private cursorObj: Phaser.GameObjects.NineSlice | null;

  private startBg: Phaser.GameObjects.NineSlice;
  private startCursor: Phaser.GameObjects.NineSlice;
  private startText: Phaser.GameObjects.Text;
  /**
   * ER (#382): which action the focused start bar performs - 0 = begin the
   * run, 1 = re-apply the last-used challenge configuration. Toggled with
   * LEFT/RIGHT while the start bar is focused (a real selectable option, the
   * R hotkey alone was too hidden per community feedback).
   */
  private startRegionOption: 0 | 1 = 0;
  private hasSelectedChallenge: boolean;

  private optionsWidth: number;

  constructor(mode: UiMode | null = null) {
    super(mode);
  }

  public override setup(): void {
    const ui = this.getUi();
    const { width: canvasWidth, height: canvasHeight } = globalScene.scaledCanvas;

    this.challengesContainer = globalScene.add //
      .container(0, -canvasHeight)
      .setName("challenges");

    this.challengesContainer.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, canvasWidth, canvasHeight),
      Phaser.Geom.Rectangle.Contains,
    );

    const bgOverlay = globalScene.add
      .rectangle(0, 0, canvasWidth, canvasHeight, 0x181c28, 0.58)
      .setName("rect-challenge-overlay")
      .setOrigin(0);
    this.challengesContainer.add(bgOverlay);

    // TODO: Change this back to /9 when adding in difficulty
    const headerBg = addWindow(0, 0, canvasWidth, 24) //
      .setName("window-header-bg")
      .setOrigin(0);

    const headerText = addTextObject(0, 0, i18next.t("challenges:title"), TextStyle.HEADER_LABEL)
      .setName("text-header")
      .setOrigin(0)
      .setPositionRelative(headerBg, 8, 4);

    // ER (#382): "Last Setup" button right of the title. Reachable with UP
    // from the top challenge row; ACTION re-applies the saved configuration.
    // Hidden until a saved setup exists.
    this.lastSetupBtnText = addTextObject(0, 0, "Last Setup", TextStyle.SETTINGS_LABEL)
      .setName("text-last-setup-btn")
      .setOrigin(0, 0.5)
      .setVisible(false);
    // addTextObject bakes the style's render scale in - MULTIPLY, never
    // setScale absolutely (an absolute value renders the native font size,
    // i.e. giant text across the whole header).
    this.lastSetupBtnText.setScale(this.lastSetupBtnText.scaleX * 0.85, this.lastSetupBtnText.scaleY * 0.85);
    this.lastSetupBtnBg = addWindow(0, 0, this.lastSetupBtnText.displayWidth + 12, 18)
      .setName("window-last-setup-btn")
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.lastSetupBtnBg.setPositionRelative(headerBg, headerText.x + headerText.displayWidth + 10, headerBg.height / 2);
    this.lastSetupBtnText.setPosition(this.lastSetupBtnBg.x + 6, this.lastSetupBtnBg.y);

    this.headerCursorObj = globalScene.add
      .nineslice(0, 0, "summary_moves_cursor", undefined, this.lastSetupBtnBg.width + 2, 18, 1, 1, 1, 1)
      .setName("9s-header-cursor")
      .setOrigin(0, 0.5)
      .setPosition(this.lastSetupBtnBg.x - 1, this.lastSetupBtnBg.y)
      .setVisible(false);

    // ER: Favour → shiny-odds readout, RIGHT-aligned in the header so it sits
    // clear of the (long) title. Compact font; the shiny-star icon sits just
    // left of the text. The icon's x is recomputed in updateFavourDisplay since
    // the text width varies. Updated live as challenges are toggled.
    this.favourText = addTextObject(0, 0, "", TextStyle.SETTINGS_LABEL)
      .setName("text-challenge-favour")
      .setOrigin(1, 0.5)
      .setVisible(false);
    // ER (#382): compact so the header fits the title + Last Setup button
    // (multiplied - addTextObject bakes the style's render scale in).
    this.favourText.setScale(this.favourText.scaleX * 0.75, this.favourText.scaleY * 0.75);
    this.favourText.setPositionRelative(headerBg, headerBg.width - 6, headerBg.height / 2);
    this.favourIcon = globalScene.add
      .sprite(0, 0, "shiny_star")
      .setName("challenge-favour-icon")
      .setOrigin(1, 0.5)
      .setScale(0.4)
      .setVisible(false);
    this.favourIcon.setPosition(this.favourText.x, this.favourText.y);
    // Candy icon sits just left of the shiny star — the favour multiplier
    // applies equally to shiny odds and candy gain, so both icons share the
    // single "x{mult}" readout. Positioned live in updateFavourDisplay.
    this.favourCandyIcon = globalScene.add
      .sprite(0, 0, "items", "candy")
      .setName("challenge-favour-candy-icon")
      .setOrigin(1, 0.5)
      .setScale(0.4)
      .setVisible(false);
    this.favourCandyIcon.setPosition(this.favourText.x, this.favourText.y);

    this.optionsWidth = canvasWidth * 0.6;
    this.optionsBg = addWindow(0, headerBg.height, this.optionsWidth, canvasHeight - headerBg.height - 2)
      .setName("window-options-bg")
      .setOrigin(0);

    const rightColWidth = canvasWidth - this.optionsWidth;
    const rightColHeight = canvasHeight - headerBg.height - 2;
    const startHeight = 24;
    const activeLoadoutHeight = 36;
    const descHeight = rightColHeight - startHeight - activeLoadoutHeight;

    const descriptionBg = addWindow(0, headerBg.height, rightColWidth, descHeight)
      .setName("window-desc-bg")
      .setOrigin(0)
      .setPositionRelative(this.optionsBg, this.optionsBg.width, 0);

    this.descriptionText = new BBCodeText(globalScene, descriptionBg.x + 6, descriptionBg.y + 4, "", {
      fontFamily: "emerald",
      fontSize: 60,
      color: Color.ORANGE,
      padding: { bottom: 6 },
      wrap: { mode: "word", width: (descriptionBg.width - 12) * 6 },
    })
      .setName("text-desc")
      .setScale(1 / 6)
      .setShadow(3, 4, ShadowColor.ORANGE)
      .setOrigin(0);
    globalScene.add.existing(this.descriptionText);

    const activeLoadoutBg = addWindow(0, 0, rightColWidth, activeLoadoutHeight)
      .setName("window-active-loadout-bg")
      .setOrigin(0)
      .setPositionRelative(descriptionBg, 0, descriptionBg.height);

    this.activeLoadoutHeader = addTextObject(0, 0, "ACTIVE (0)", TextStyle.SETTINGS_LABEL, { fontSize: "48px" })
      .setName("text-active-loadout-header")
      .setOrigin(0)
      .setPositionRelative(activeLoadoutBg, 6, 4);

    this.activeLoadoutText = addTextObject(0, 0, "None selected", TextStyle.SETTINGS_LABEL, {
      fontSize: "40px",
      wordWrap: { width: (rightColWidth - 12) * 6, useAdvancedWrap: true },
    })
      .setName("text-active-loadout-body")
      .setOrigin(0)
      .setPositionRelative(activeLoadoutBg, 6, 15);

    this.startBg = addWindow(0, 0, descriptionBg.width, startHeight)
      .setName("window-start-bg")
      .setOrigin(0)
      .setPositionRelative(activeLoadoutBg, 0, activeLoadoutBg.height);

    this.startText = addTextObject(0, 0, i18next.t("challenges:noneSelected"), TextStyle.SETTINGS_LABEL)
      .setName("text-start")
      .setOrigin(0);
    this.startText.setPositionRelative(this.startBg, (this.startBg.width - this.startText.displayWidth) / 2, 4);

    this.startCursor = globalScene.add
      .nineslice(0, 0, "summary_moves_cursor", undefined, descriptionBg.width - 8, 16, 1, 1, 1, 1)
      .setName("9s-start-cursor")
      .setOrigin(0)
      .setPositionRelative(this.startBg, 4, 3)
      .setVisible(false);

    this.valuesContainer = globalScene.add //
      .container(0, 0)
      .setName("values");

    for (let i = 0; i < MAX_ROWS_TO_DISPLAY; i++) {
      const label = addTextObject(8, 28 + i * 16, "", TextStyle.SETTINGS_LABEL)
        .setName(`text-challenge-label-${i}`)
        .setOrigin(0);

      const leftArrow = globalScene.add
        .image(0, 0, "cursor_reverse")
        .setName(`challenge-left-arrow-${i}`)
        .setOrigin(0)
        .setVisible(false)
        .setScale(0.75);

      const rightArrow = globalScene.add
        .image(0, 0, "cursor")
        .setName(`challenge-right-arrow-${i}`)
        .setOrigin(0)
        .setScale(0.75)
        .setVisible(false);

      const value = addTextObject(0, 28 + i * 16, "", TextStyle.SETTINGS_LABEL)
        .setName(`challenge-value-text-${i}`)
        .setPositionRelative(label, 100, 0);

      this.valuesContainer.add([label, leftArrow, rightArrow, value]);

      this.challengeLabels[i] = { label, value, leftArrow, rightArrow };
    }

    this.monoTypeValue = globalScene.add
      .sprite(8, 98, getLocalizedSpriteKey("types"))
      .setName("challenge-value-monotype-sprite")
      .setScale(0.86)
      .setVisible(false);
    this.valuesContainer.add(this.monoTypeValue);

    this.scrollUpArrow = globalScene.add
      .image(this.optionsBg.x + this.optionsBg.width - 10, this.optionsBg.y + 5, "cursor")
      .setName("challenge-scroll-up")
      .setOrigin(0.5)
      .setScale(0.55)
      .setAngle(-90)
      .setVisible(false);

    this.scrollDownArrow = globalScene.add
      .image(
        this.optionsBg.x + this.optionsBg.width - 10,
        this.optionsBg.y + this.optionsBg.height - 6,
        "cursor",
      )
      .setName("challenge-scroll-down")
      .setOrigin(0.5)
      .setScale(0.55)
      .setAngle(90)
      .setVisible(false);

    this.challengesContainer.add([
      headerBg,
      headerText,
      this.lastSetupBtnBg,
      this.lastSetupBtnText,
      this.headerCursorObj,
      this.favourCandyIcon,
      this.favourIcon,
      this.favourText,
      // difficultyBg,
      // this.difficultyText,
      // difficultyName,
      this.optionsBg,
      this.scrollUpArrow,
      this.scrollDownArrow,
      descriptionBg,
      this.descriptionText,
      activeLoadoutBg,
      this.activeLoadoutHeader,
      this.activeLoadoutText,
      this.startBg,
      this.startText,
      this.startCursor,
      this.valuesContainer,
    ]);

    ui.add(this.challengesContainer);

    this.setCursor(0);
    this.setScrollCursor(0);

    this.challengesContainer.setVisible(false);
  }

  /**
   * Sets the description text, using orange for the text & shadow colors.
   * @param text - The text to set
   */
  private setDescription(text: string): void {
    this.descriptionText.setText(`[color=${Color.ORANGE}][shadow=${ShadowColor.ORANGE}]${text}`);
  }

  private initLabels(): void {
    const { challenges } = globalScene.gameMode;

    this.setDescription(challenges[0].getDescription());
    for (let i = 0; i < MAX_ROWS_TO_DISPLAY; i++) {
      if (i >= challenges.length) {
        break;
      }

      this.challengeLabels[i].label.setVisible(true);
      this.challengeLabels[i].value.setVisible(true);
      this.challengeLabels[i].leftArrow.setVisible(true);
      this.challengeLabels[i].rightArrow.setVisible(true);
    }

    const tempText = addTextObject(0, 0, "", TextStyle.SETTINGS_LABEL);

    for (const challenge of challenges) {
      if (challenge.id === Challenges.SINGLE_TYPE) {
        continue;
      }
      const challengeName = challenge.getName();
      tempText.setText(challengeName);
      let longestOptionNameWidth = 0;
      let longestOptionName = "";
      const challengeNameLength = Math.round(tempText.displayWidth);
      for (let cValue = 0; cValue <= challenge.maxValue; cValue++) {
        const cValueText = challenge.getValue(cValue);
        tempText.setText(cValueText);
        if (tempText.displayWidth > longestOptionNameWidth) {
          longestOptionNameWidth = Math.round(tempText.displayWidth);
          longestOptionName = cValueText;
        }
      }
      if (challengeNameLength + longestOptionNameWidth > 159) {
        console.warn(
          `Potential overlap between challenge "${challengeName}"'s name and its longest option "${longestOptionName}" detected!\n`
            + `Max combined width of 159 exceeded (total: ${challengeNameLength + longestOptionNameWidth})!\n`
            + `Challenge name display width: ${challengeNameLength} | Longest option name display width: ${longestOptionNameWidth}`,
        );
      }
    }
    tempText.destroy();
  }

  private updateText(): void {
    const { challenges } = globalScene.gameMode;

    /** Used to get the display width of the current option */
    const tempText = addTextObject(0, 0, "", TextStyle.SETTINGS_LABEL);
    this.setDescription(this.getActiveChallenge().getDescription());
    let monoTypeVisible = false;
    for (let i = 0; i < Math.min(MAX_ROWS_TO_DISPLAY, challenges.length); i++) {
      const challenge = challenges[this.scrollCursor + i];
      const challengeLabel = this.challengeLabels[i];

      challengeLabel.label.setText(challenge.getName());

      challengeLabel.rightArrow
        .setPositionRelative(challengeLabel.label, this.optionsBg.width - 20, 4)
        .setVisible(challenge.value !== challenge.maxValue);

      tempText.setText(challenge.getValue());
      // monotype challenge has a unique display and needs to be accounted for manually
      const leftArrowX = (challenge.id === Challenges.SINGLE_TYPE ? -30 : -Math.round(tempText.displayWidth)) - 10;
      challengeLabel.leftArrow
        .setPositionRelative(challengeLabel.rightArrow, leftArrowX, 0)
        .setVisible(challenge.value !== 0);

      // this line of code gets the center point between the left and right arrows from their left side
      // (`Arrow.x` gives middle point), taking into account the width of the arrows
      const optionX = Math.round(
        (challengeLabel.leftArrow.x + challengeLabel.rightArrow.x + challengeLabel.leftArrow.displayWidth) / 2,
      );
      if (challenge.id === Challenges.SINGLE_TYPE) {
        this.monoTypeValue
          .setX(optionX)
          .setY(challengeLabel.label.y + 8)
          .setFrame(challenge.getValue())
          .setVisible(true);
        challengeLabel.value.setVisible(false);
        monoTypeVisible = true;
      } else {
        challengeLabel.value //
          .setText(challenge.getValue())
          .setX(optionX)
          .setOrigin(0.5, 0)
          .setColor(challenge.value !== 0 ? "#40c850" : Color.ORANGE)
          .setAlpha(challenge.value !== 0 ? 1 : 0.72)
          .setVisible(true);
      }
    }
    tempText.destroy();

    this.scrollUpArrow?.setVisible(this.scrollCursor > 0);
    this.scrollDownArrow?.setVisible(this.scrollCursor + MAX_ROWS_TO_DISPLAY < challenges.length);

    this.updateFavourDisplay();
    this.updateActiveLoadoutSummary(challenges);

    if (!monoTypeVisible) {
      this.monoTypeValue.setVisible(false);
    }

    this.hasSelectedChallenge = challenges.some(c => c.value !== 0);
    let i18nKey = "common:start";
    let alphaValue = 1;
    if (!this.hasSelectedChallenge) {
      i18nKey = "challenges:noneSelected";
      alphaValue = 0.5;
    }
    this.updateLastSetupButton();
    this.startText
      .setText(i18next.t(i18nKey))
      .setAlpha(alphaValue)
      .setPositionRelative(this.startBg, (this.startBg.width - this.startText.displayWidth) / 2, 4);

    this.challengesContainer.update?.();
  }

  /** ER (#382): show/highlight the header Last Setup button. */
  private updateLastSetupButton(): void {
    if (!this.lastSetupBtnBg) {
      return;
    }
    const available = !!loadLastChallenges();
    if (!available) {
      this.onHeaderButton = false;
    }
    this.lastSetupBtnBg.setVisible(available);
    this.lastSetupBtnText.setVisible(available);
    this.lastSetupBtnText.setAlpha(this.onHeaderButton ? 1 : 0.65);
    this.lastSetupBtnBg.setAlpha(this.onHeaderButton ? 1 : 0.65);
    this.headerCursorObj?.setVisible(available && this.onHeaderButton);
  }

  private updateActiveLoadoutSummary(challenges: readonly Challenge[]): void {
    if (!this.activeLoadoutHeader || !this.activeLoadoutText) {
      return;
    }
    const active = challenges.filter(c => c.value !== 0);
    this.activeLoadoutHeader.setText(`ACTIVE (${active.length})`);
    if (active.length === 0) {
      this.activeLoadoutText.setText("None selected").setColor(Color.ORANGE).setAlpha(0.65);
      return;
    }
    let summary: string;
    if (active.length === challenges.length) {
      summary = `All ${active.length} challenges enabled`;
    } else if (active.length <= 3) {
      summary = active.map(c => c.getName()).join(", ");
    } else {
      const preview = active
        .slice(0, 2)
        .map(c => c.getName())
        .join(", ");
      summary = `${preview} +${active.length - 2} more`;
    }
    this.activeLoadoutText.setText(summary).setColor("#40c850").setAlpha(1);
  }

  /** ER (#382): move focus between the header button and the challenge list. */
  private setHeaderFocus(focused: boolean): void {
    this.onHeaderButton = focused;
    this.cursorObj?.setVisible(!focused);
    this.updateLastSetupButton();
  }

  /** ER (#382): start-bar caption for the currently toggled action. */
  private updateStartRegionText(): void {
    if (this.startRegionOption === 1) {
      this.startText
        .setText("Reuse Last Setup  (L/R: switch)")
        .setAlpha(1)
        .setPositionRelative(this.startBg, (this.startBg.width - this.startText.displayWidth) / 2, 4);
    } else {
      this.updateText();
    }
  }

  /**
   * ER (#382): re-apply the LAST-USED challenge configuration and return to
   * the challenge list. Shared by the start-bar option and the R hotkey.
   */
  private applyLastChallenges(): boolean {
    const saved = loadLastChallenges();
    if (!saved) {
      return false;
    }
    const { challenges } = globalScene.gameMode;
    for (const challenge of challenges) {
      const match = saved.find(sc => sc.id === challenge.id);
      challenge.value = match?.value ?? 0;
      challenge.severity = match?.severity ?? 0;
    }
    this.hasSelectedChallenge = challenges.some(c => c.value !== 0);
    this.startCursor.setVisible(false);
    this.startRegionOption = 0;
    this.onHeaderButton = false;
    this.cursorObj?.setVisible(true);
    this.updateChallengeArrowsTint(false);
    this.initLabels();
    this.updateText();
    return true;
  }

  /**
   * ER: refresh the top-left "Favour → shiny" readout from the run's active
   * challenges. Hidden when no challenge is selected (favour 0).
   */
  private updateFavourDisplay(): void {
    if (!this.favourText) {
      return;
    }
    const favour = getRunShinyFavour();
    const multiplier = favourToIntegerRewardMultiplier(favour, getRunFavourCap());
    const show = favour > 0;
    this.favourIcon.setVisible(show);
    this.favourCandyIcon.setVisible(show);
    this.favourText.setVisible(show);
    if (show) {
      // The favour multiplier applies equally to shiny odds AND candy gain, so a
      // single rate covers both; the shiny-star + candy icons to its left echo
      // what's boosted. Right-aligned: text first, then icons leftward.
      this.favourText.setText(`Favour ${favour}  Shiny/Candy x${multiplier}`);
      this.favourIcon.setX(this.favourText.x - this.favourText.displayWidth - 3);
      this.favourCandyIcon.setX(this.favourIcon.x - this.favourIcon.displayWidth - 2);
    }
  }

  public override show(args: any[]): boolean {
    super.show(args);

    const { challenges } = globalScene.gameMode;

    this.startCursor.setVisible(false);
    this.updateChallengeArrowsTint(false);
    this.challengesContainer.setVisible(true);
    this.hasSelectedChallenge = challenges.some(c => c.value !== 0);
    this.setCursor(0);

    this.initLabels();
    this.updateText();

    this.getUi().moveTo(this.challengesContainer, this.getUi().length - 1);

    this.getUi().hideTooltip();

    return true;
  }

  private updateChallengeArrowsTint(tinted: boolean): void {
    const { challenges } = globalScene.gameMode;

    for (let i = 0; i < Math.min(MAX_ROWS_TO_DISPLAY, challenges.length); i++) {
      const challengeLabel = this.challengeLabels[i];
      if (tinted) {
        challengeLabel.leftArrow.setTint(0x808080);
        challengeLabel.rightArrow.setTint(0x808080);
      } else {
        challengeLabel.leftArrow.clearTint();
        challengeLabel.rightArrow.clearTint();
      }
    }
  }

  /**
   * Processes input from a specified button.
   *
   * This method handles navigation through a UI menu,
   * including movement through menu item and handling special actions like cancellation. \
   * Each button press may adjust the cursor position or the menu scroll,
   * and plays a sound effect if the action was successful.
   *
   * @param button - The button pressed by the user.
   * @returns Whether the action associated with the button was successfully processed
   */
  public override processInput(button: Button): boolean {
    const ui = this.getUi();
    const { gameMode, phaseManager } = globalScene;
    const { challenges } = gameMode;

    let success = false;

    if (button === Button.CANCEL) {
      if (this.onHeaderButton) {
        this.setHeaderFocus(false);
        success = true;
      } else if (this.startCursor.visible) {
        // If the user presses cancel when the start cursor has been activated,
        // the game deactivates the start cursor and allows typical challenge selection behavior
        this.startCursor.setVisible(false);
        this.startRegionOption = 0;
        this.updateText();
        this.cursorObj?.setVisible(true);
        this.updateChallengeArrowsTint(this.startCursor.visible);
      } else {
        phaseManager.toTitleScreen();
        phaseManager.getCurrentPhase().end();
      }
      success = true;
    } else if (button === Button.SUBMIT || button === Button.ACTION) {
      if (this.onHeaderButton) {
        success = this.applyLastChallenges();
        this.setHeaderFocus(false);
      } else if (this.startCursor.visible) {
        if (this.startRegionOption === 1) {
          success = this.applyLastChallenges();
        } else if (this.hasSelectedChallenge) {
          // ER (#382): remember this configuration for one-press reuse next run.
          saveLastChallenges(challenges);
          phaseManager.unshiftNew("SelectStarterPhase");
          phaseManager.getCurrentPhase().end();
          success = true;
        } else {
          success = false;
        }
      } else if (this.hasSelectedChallenge || loadLastChallenges()) {
        // The bar is reachable with NOTHING selected when a saved setup
        // exists - that is exactly the reuse use case.
        this.startCursor.setVisible(true);
        this.startRegionOption = this.hasSelectedChallenge ? 0 : 1;
        this.updateStartRegionText();
        this.cursorObj?.setVisible(false);
        this.updateChallengeArrowsTint(this.startCursor.visible);
        success = true;
      } else {
        success = false;
      }
    } else if (this.onHeaderButton) {
      // ER (#382): DOWN leaves the Last Setup header back to the challenge list's top row.
      if (button === Button.DOWN) {
        this.setHeaderFocus(false);
        success = true;
      } else if (button === Button.UP) {
        // ER QoL: pressing UP again PAST the Last Setup header wraps around to the very
        // BOTTOM of the challenge list (mirrors DOWN wrapping bottom -> top).
        this.setHeaderFocus(false);
        success = this.wrapCursorToBottom();
        if (success) {
          this.updateText();
        }
      }
      // LEFT/RIGHT do nothing up here.
    } else if (this.startCursor.visible && (button === Button.LEFT || button === Button.RIGHT)) {
      if (button === Button.LEFT) {
        if (this.startRegionOption === 1 && this.hasSelectedChallenge) {
          this.startRegionOption = 0;
          this.updateStartRegionText();
          success = true;
        } else {
          // Pressing Left on START returns straight back to the challenge list.
          this.startCursor.setVisible(false);
          this.cursorObj?.setVisible(true);
          this.updateChallengeArrowsTint(false);
          success = true;
        }
      } else if (loadLastChallenges()) {
        // ER (#382): RIGHT on the focused start bar toggles between
        // "begin" and "reuse last setup".
        this.startRegionOption = this.startRegionOption === 0 ? 1 : 0;
        this.updateStartRegionText();
        success = true;
      }
    } else if (button === Button.CYCLE_SHINY && !this.startCursor.visible) {
      // ER (#382): R hotkey still re-applies the last-used configuration.
      success = this.applyLastChallenges();
    } else if (this.cursorObj?.visible && !this.startCursor.visible) {
      switch (button) {
        case Button.UP:
          if (this.cursor === 0) {
            if (this.scrollCursor === 0 && loadLastChallenges()) {
              // ER (#382): UP from the very top focuses the header's
              // Last Setup button (when a saved configuration exists).
              this.setHeaderFocus(true);
              success = true;
              break;
            }
            if (this.scrollCursor === 0) {
              // When at the top of the menu and pressing UP, move to the bottommost item.
              if (challenges.length > MAX_ROWS_TO_DISPLAY) {
                // If there are more than `MAX_ROWS_TO_DISPLAY` challenges, scroll to the bottom
                // First, set the cursor to the last visible element, preparing for the scroll to the end.
                const successA = this.setCursor(MAX_ROWS_TO_DISPLAY - 1);
                // Then, adjust the scroll to display the bottommost elements of the menu.
                const successB = this.setScrollCursor(challenges.length - MAX_ROWS_TO_DISPLAY);
                success = successA && successB; // success is just there to play the little validation sound effect
              } else if (challenges.length > 0) {
                // If there are `MAX_ROWS_TO_DISPLAY` or less challenges, just move to the bottom one
                success = this.setCursor(challenges.length - 1);
              }
            } else {
              success = this.setScrollCursor(this.scrollCursor - 1);
            }
          } else {
            success = this.setCursor(this.cursor - 1);
          }
          if (success) {
            this.updateText();
          }
          break;
        case Button.DOWN:
          if (this.cursor === MAX_ROWS_TO_DISPLAY - 1) {
            if (this.scrollCursor < challenges.length - MAX_ROWS_TO_DISPLAY) {
              // When at the bottom and pressing DOWN, scroll if possible.
              success = this.setScrollCursor(this.scrollCursor + 1);
            } else {
              // When at the bottom of a scrolling menu and pressing DOWN, move to the topmost item.
              // First, set the cursor to the first visible element, preparing for the scroll to the top.
              const successA = this.setCursor(0);
              // Then, adjust the scroll to display the topmost elements of the menu.
              const successB = this.setScrollCursor(0);
              success = successA && successB; // success is just there to play the little validation sound effect
            }
          } else if (challenges.length < MAX_ROWS_TO_DISPLAY && this.cursor >= challenges.length - 1) {
            // When at the bottom of a non-scrolling menu and pressing DOWN, move to the topmost item.
            success = this.setCursor(0);
          } else {
            success = this.setCursor(this.cursor + 1);
          }
          if (success) {
            this.updateText();
          }
          break;
        case Button.LEFT:
          success = this.getActiveChallenge().decreaseValue();
          if (success) {
            this.enforceFormatExclusivity(this.getActiveChallenge());
            this.updateText();
          }
          break;
        case Button.RIGHT:
          success = this.getActiveChallenge().increaseValue();
          if (success) {
            this.enforceFormatExclusivity(this.getActiveChallenge());
            this.updateText();
          } else if (this.hasSelectedChallenge || loadLastChallenges()) {
            // Already at max value (e.g. ON): pressing Right jumps straight to START.
            this.startCursor.setVisible(true);
            this.startRegionOption = this.hasSelectedChallenge ? 0 : 1;
            this.updateStartRegionText();
            this.cursorObj?.setVisible(false);
            this.updateChallengeArrowsTint(this.startCursor.visible);
            success = true;
          }
          break;
      }
    }

    if (success) {
      ui.playSelect();
    }
    return success;
  }

  public override setCursor(cursor: number): boolean {
    let ret = super.setCursor(cursor);

    if (!this.cursorObj) {
      this.cursorObj = globalScene.add
        .nineslice(0, 0, "summary_moves_cursor", undefined, this.optionsWidth - 8, 16, 1, 1, 1, 1)
        .setOrigin(0);
      this.valuesContainer.add(this.cursorObj);
    }

    ret ||= !this.cursorObj.visible;
    this.cursorObj //
      .setVisible(true)
      .setPositionRelative(this.optionsBg, 4, 4 + this.cursor * 16);

    return ret;
  }

  private setScrollCursor(scrollCursor: number): boolean {
    if (scrollCursor === this.scrollCursor) {
      return false;
    }

    this.scrollCursor = scrollCursor;

    this.setCursor(this.cursor);

    return true;
  }

  private getActiveChallenge(): Challenge {
    return globalScene.gameMode.challenges[this.cursor + this.scrollCursor];
  }

  /**
   * ER: Doubles Only and Triples Only are mutually exclusive (a battle can't be both). When one is
   * turned ON, force the other OFF so a run never carries both format-forcing challenges at once.
   */
  private enforceFormatExclusivity(changed: Challenge): void {
    if (changed.value <= 0) {
      return;
    }
    let conflictId: Challenges | undefined;
    if (changed.id === Challenges.DOUBLES_ONLY) {
      conflictId = Challenges.TRIPLES_ONLY;
    } else if (changed.id === Challenges.TRIPLES_ONLY) {
      conflictId = Challenges.DOUBLES_ONLY;
    }
    if (conflictId === undefined) {
      return;
    }
    const other = globalScene.gameMode.challenges.find(c => c.id === conflictId);
    if (other && other.value > 0) {
      other.value = 0;
    }
  }

  /** Move the cursor + scroll to the LAST challenge in the list (the UP-wrap-around target). */
  private wrapCursorToBottom(): boolean {
    const { challenges } = globalScene.gameMode;
    if (challenges.length > MAX_ROWS_TO_DISPLAY) {
      const movedCursor = this.setCursor(MAX_ROWS_TO_DISPLAY - 1);
      const movedScroll = this.setScrollCursor(challenges.length - MAX_ROWS_TO_DISPLAY);
      return movedCursor && movedScroll;
    }
    return this.setCursor(challenges.length - 1);
  }

  public override clear(): void {
    super.clear();
    this.challengesContainer.setVisible(false);
    this.eraseCursor();
  }

  private eraseCursor(): void {
    if (this.cursorObj) {
      this.cursorObj.destroy();
    }
    this.cursorObj = null;
  }
}
