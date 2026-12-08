import { globalScene } from "#app/global-scene";
import {
  DEFAULT_FUN_MODE_CONFIG,
  type FunModeConfig,
  getFunModeConfig,
  setFunModeConfig,
} from "#data/elite-redux/er-fun-mode";
import { Button } from "#enums/buttons";
import { Color, ShadowColor } from "#enums/color";
import { TextStyle } from "#enums/text-style";
import type { UiMode } from "#enums/ui-mode";
import { handoffFunModeToTitle } from "#ui/handlers/fun-mode-title-handoff";
import { addTextObject } from "#ui/text";
import { UiHandler } from "#ui/ui-handler";
import { addWindow } from "#ui/ui-theme";
import { loadLastFunModeConfig, saveLastFunModeConfig } from "#utils/data";
import BBCodeText from "phaser3-rex-plugins/plugins/bbcodetext";

type FunModeKey = Exclude<
  keyof FunModeConfig,
  "abilityRerollSeed" | "megaMixMode" | "difficulty" | "sprintMode" | "magicRun"
>;
type FunModeOptionKey = FunModeKey;
type FunModeCategory = "all" | "modes" | "random" | "chaos";

const FUN_MODE_CATEGORIES: readonly { id: FunModeCategory; label: string }[] = [
  { id: "all", label: "ALL" },
  { id: "modes", label: "MODES" },
  { id: "random", label: "RAND" },
  { id: "chaos", label: "CHAOS" },
];

const OPTIONS: readonly { key: FunModeOptionKey; label: string; category: Exclude<FunModeCategory, "all">; description: string }[] = [
  {
    key: "debugMode",
    label: "Sandbox",
    category: "chaos",
    description:
      "Temporarily unlock every starter, form, ability, innate, nature, egg move, and shiny tier for this run. Team budget becomes 999. Sandbox runs grant no catches, candy, vouchers, achievements, ribbons, unlocks, or account progress.",
  },
  {
    key: "randomizePokemon",
    label: "Pokemon",
    category: "random",
    description:
      "Every newly generated enemy Pokemon is replaced from the full species pool. Biome pools and BST limits do not apply. Catches can join this run and award candy, but do not unlock starter-select data.",
  },
  {
    key: "randomizeTypes",
    label: "Types",
    category: "random",
    description:
      "Each Pokemon gets its own random native typing. Temporary type changes and Transform still work normally.",
  },
  {
    key: "randomizeAbilities",
    label: "Abilities",
    category: "random",
    description:
      "Each individual Pokemon gets random active abilities and innates, even when another Pokemon is the same species.",
  },
  {
    key: "randomizeLevelUpMoves",
    label: "Level-up Moves",
    category: "random",
    description:
      "Level-up moves are random, but every Pokemon learns them at the same levels and cadence as its normal learnset.",
  },
  {
    key: "megaMode",
    label: "Mega Mode",
    category: "modes",
    description: "Start with a Mega Bracelet. Any Mega Stone can create a temporary pseudo-Mega.",
  },
  {
    key: "shuffleStats",
    label: "Stat Shuffle",
    category: "random",
    description:
      "Shuffle every Pokemon's stats while preserving its total BST. Mega'd Pokemon shuffle their full effective Mega statline.",
  },
  {
    key: "shuffleEvolutions",
    label: "Evolution Shuffle",
    category: "random",
    description:
      "Evolution requirements and timing stay intact, but every successful evolution becomes a random obtainable species or form.",
  },
  {
    key: "itemChaos",
    label: "Item Chaos",
    category: "chaos",
    description:
      "Every eligible reward tier and every eligible item inside it have equal odds. Normal rarity weights and luck upgrades are ignored. Caught shinies can join this run and award candy, but do not unlock starter-select data.",
  },
  {
    key: "weatherRoulette",
    label: "Weather Chaos",
    category: "chaos",
    description: "Every encounter begins with random weather/terrain, including clear weather.",
  },
  {
    key: "scrambleMoves",
    label: "Move Scrambler",
    category: "chaos",
    description:
      "After a Pokemon finishes using a move, that moveset slot becomes a different random move for both sides.",
  },
  {
    key: "abilityAvalanche",
    label: "Ability Avalanche",
    category: "modes",
    description:
      "Starting at wave 60 (30 in Sprint), every Pokemon gains one additional randomized active ability every 20 waves (10 in Sprint).",
  },
  {
    key: "moodyMode",
    label: "Boons & Curses",
    category: "modes",
    description: "Every 10 waves, choose a boon or upgrade and receive a curse. Enemy trainers also receive boons.",
  },
  {
    key: "tierShift",
    label: "Tier Shift",
    category: "modes",
    description:
      "Uses the built-in usage tiers to boost all base stats (OU: +0, UU: +15, RU: +20, PU: +25, NU: +30).",
  },
  {
    key: "ultraLuck",
    label: "Ultra Luck",
    category: "modes",
    description:
      "Uncaps party Luck past EX. Every party Pokemon gains +1 Luck every 10 waves after wave 60 (every 5 waves after wave 30 in Sprint).",
  },
  {
    key: "trainerSwap",
    label: "Trainer Swap",
    category: "modes",
    description: "After every trainer battle, you must swap one of your party Pokemon with one the opposing trainer used.",
  },
  {
    key: "allInOne",
    label: "All in 1",
    category: "modes",
    description:
      "Every Pokemon (yours and opponents) has all of its innates and all 3 choice abilities active at once. Capturing Pokemon does not unlock abilities.",
  },
  {
    key: "colorfulMons",
    label: "Colorful Mons",
    category: "modes",
    description:
      "All 17 type Plates appear in Master Ball tier and add their type to any holder (up to 6 types). Opponents gain a bonus Plate type that changes every 10 waves (every 5 in Sprint).",
  },
];

export const FUN_MODE_OPTION_COUNT = OPTIONS.length;

const VISIBLE_OPTION_ROWS = 9;

function hasEnabledMode(config: FunModeConfig): boolean {
  return OPTIONS.some(option => config[option.key]);
}

export class FunModeSelectUiHandler extends UiHandler {
  private container: Phaser.GameObjects.Container;
  private cursorObject: Phaser.GameObjects.NineSlice;
  private descriptionText: BBCodeText;
  private startText: Phaser.GameObjects.Text;
  private lastSetupButton: Phaser.GameObjects.NineSlice;
  private lastSetupText: Phaser.GameObjects.Text;
  private rulesText: Phaser.GameObjects.Text;
  private filterTexts: Phaser.GameObjects.Text[] = [];
  private headerCursorObj: Phaser.GameObjects.NineSlice;
  private activeLoadoutHeader: Phaser.GameObjects.Text;
  private activeLoadoutText: Phaser.GameObjects.Text;
  private activeCategory: FunModeCategory = "all";
  /** -1 = Last Setup button (when saved); 0..3 = FUN_MODE_CATEGORIES[idx]. */
  private headerCursorIndex = 0;
  private readonly valueTexts: Phaser.GameObjects.Text[] = [];
  private readonly optionLabels: Phaser.GameObjects.Text[] = [];
  private readonly leftArrows: Phaser.GameObjects.Image[] = [];
  private readonly rightArrows: Phaser.GameObjects.Image[] = [];
  private startCursor: Phaser.GameObjects.NineSlice;
  private scrollUpArrow: Phaser.GameObjects.Image;
  private scrollDownArrow: Phaser.GameObjects.Image;
  private onHeaderButton = false;
  private startRegionOption: 0 | 1 = 0;
  private lastOptionCursor = 0;
  private visibleStart = 0;
  private config: FunModeConfig = { ...DEFAULT_FUN_MODE_CONFIG };

  constructor(mode: UiMode | null = null) {
    super(mode);
  }

  public override setup(): void {
    const ui = this.getUi();
    const { width, height } = globalScene.scaledCanvas;
    this.container = globalScene.add.container(1, -height + 1).setName("fun-mode-select");
    this.container.setInteractive(new Phaser.Geom.Rectangle(0, 0, width, height), Phaser.Geom.Rectangle.Contains);

    const overlay = globalScene.add.rectangle(-1, -1, width, height, 0x424242, 0.8).setOrigin(0);
    const header = addWindow(0, 0, width, 24).setOrigin(0);
    const headerText = addTextObject(8, 4, "FUN MODE", TextStyle.HEADER_LABEL).setOrigin(0);
    this.lastSetupText = addTextObject(0, 0, "Last Setup", TextStyle.SETTINGS_LABEL)
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.lastSetupText.setScale(this.lastSetupText.scaleX * 0.85, this.lastSetupText.scaleY * 0.85);
    this.lastSetupButton = addWindow(0, 0, this.lastSetupText.displayWidth + 12, 18)
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.lastSetupButton.setPositionRelative(header, headerText.x + headerText.displayWidth + 10, header.height / 2);
    this.lastSetupText.setPosition(this.lastSetupButton.x + 6, this.lastSetupButton.y);
    const optionsWidth = Math.floor(width * 0.6);
    const rightW = width - optionsWidth;
    const loadoutH = 38;
    const startH = 24;
    const descH = height - 26 - loadoutH - startH;

    // Option B header category filter pills (right-aligned, leaving room for FUN MODE + Last Setup on left).
    this.filterTexts = [];
    let filterX = width - 6;
    for (let i = FUN_MODE_CATEGORIES.length - 1; i >= 0; i--) {
      const cat = FUN_MODE_CATEGORIES[i];
      const pill = addTextObject(filterX, 12, cat.label, TextStyle.SETTINGS_LABEL).setOrigin(1, 0.5);
      pill.setScale(pill.scaleX * 0.72, pill.scaleY * 0.72);
      pill.setInteractive?.(new Phaser.Geom.Rectangle(0, 0, pill.width, pill.height), Phaser.Geom.Rectangle.Contains);
      pill.on?.("pointerdown", () => {
        if (this.activeCategory !== cat.id) {
          this.setCategory(cat.id);
          this.getUi().playSelect();
        }
      });
      this.filterTexts.unshift(pill);
      filterX -= Math.ceil(pill.displayWidth) + 7;
    }

    const optionsWindow = addWindow(0, 24, optionsWidth, height - 26).setOrigin(0);
    const descriptionWindow = addWindow(optionsWidth, 24, rightW, descH).setOrigin(0);
    const loadoutWindow = addWindow(optionsWidth, 24 + descH, rightW, loadoutH).setOrigin(0);
    const startWindow = addWindow(optionsWidth, height - 26, rightW, startH).setOrigin(0);

    // Separate native PokeRogue Active Loadout window — guaranteed zero overlap with description!
    this.activeLoadoutHeader = addTextObject(optionsWidth + 6, 24 + descH + 4, "ACTIVE (0)", TextStyle.SETTINGS_LABEL)
      .setOrigin(0, 0)
      .setAlpha(0.9);
    this.activeLoadoutHeader.setScale(this.activeLoadoutHeader.scaleX * 0.68, this.activeLoadoutHeader.scaleY * 0.68);
    this.rulesText = addTextObject(width - 6, 24 + descH + 4, "[F] Filter", TextStyle.SETTINGS_LABEL)
      .setOrigin(1, 0)
      .setAlpha(0.65);
    this.rulesText.setScale(this.rulesText.scaleX * 0.62, this.rulesText.scaleY * 0.62);
    this.activeLoadoutText = addTextObject(optionsWidth + 6, 24 + descH + 14, "None", TextStyle.SETTINGS_LABEL, {
      wordWrap: { width: (rightW - 12) * 9, useAdvancedWrap: true },
    })
      .setOrigin(0, 0)
      .setTint(0x68e888);
    this.activeLoadoutText.setScale(this.activeLoadoutText.scaleX * 0.65, this.activeLoadoutText.scaleY * 0.65);

    const rowObjects: Phaser.GameObjects.GameObject[] = [];
    OPTIONS.forEach((option, index) => {
      const y = 28 + index * 16;
      const label = addTextObject(8, y, option.label, TextStyle.SETTINGS_LABEL).setOrigin(0);
      const leftArrow = globalScene.add.image(0, 0, "cursor_reverse").setOrigin(0).setScale(0.75);
      const rightArrow = globalScene.add.image(0, 0, "cursor").setOrigin(0).setScale(0.75);
      const value = addTextObject(0, y, "ON", TextStyle.SETTINGS_LABEL).setOrigin(0.5, 0);
      this.valueTexts.push(value);
      this.optionLabels.push(label);
      this.leftArrows.push(leftArrow);
      this.rightArrows.push(rightArrow);
      rowObjects.push(label, leftArrow, rightArrow, value);
    });

    this.cursorObject = globalScene.add
      .nineslice(4, 28, "summary_moves_cursor", undefined, optionsWidth - 8, 16, 1, 1, 1, 1)
      .setOrigin(0);
    this.headerCursorObj = globalScene.add
      .nineslice(0, 4, "summary_moves_cursor", undefined, 32, 16, 1, 1, 1, 1)
      .setOrigin(0)
      .setVisible(false);
    this.descriptionText = new BBCodeText(globalScene, optionsWidth + 6, 28, "", {
      fontFamily: "emerald",
      fontSize: 60,
      color: Color.ORANGE,
      padding: { bottom: 4 },
      wrap: { mode: "word", width: (width - optionsWidth - 12) * 6 },
    })
      .setScale(1 / 6)
      .setShadow(3, 4, ShadowColor.ORANGE)
      .setOrigin(0);
    globalScene.add.existing(this.descriptionText);
    this.startText = addTextObject(0, 0, "START", TextStyle.SETTINGS_LABEL).setOrigin(0.5, 0.5);
    this.startText.setPosition(startWindow.x + startWindow.width / 2, startWindow.y + startWindow.height / 2);
    this.startCursor = globalScene.add
      .nineslice(
        startWindow.x + 4,
        startWindow.y + 3,
        "summary_moves_cursor",
        undefined,
        startWindow.width - 8,
        16,
        1,
        1,
        1,
        1,
      )
      .setOrigin(0)
      .setVisible(false);
    this.scrollUpArrow = globalScene.add
      .image(optionsWidth - 6, 30, "cursor")
      .setScale(0.45)
      .setAngle(-90)
      .setAlpha(0.8)
      .setVisible(false);
    this.scrollDownArrow = globalScene.add
      .image(optionsWidth - 6, height - 8, "cursor")
      .setScale(0.45)
      .setAngle(90)
      .setAlpha(0.8)
      .setVisible(false);

    this.container.add([
      overlay,
      header,
      headerText,
      this.lastSetupButton,
      this.lastSetupText,
      ...this.filterTexts,
      this.headerCursorObj,
      optionsWindow,
      descriptionWindow,
      loadoutWindow,
      startWindow,
      this.activeLoadoutHeader,
      this.activeLoadoutText,
      this.rulesText,
      ...rowObjects,
      this.cursorObject,
      this.descriptionText,
      this.startText,
      this.startCursor,
      this.scrollUpArrow,
      this.scrollDownArrow,
    ]);
    this.container.setVisible(false);
    ui.add(this.container);
  }

  private getFilteredIndices(): number[] {
    if (this.activeCategory === "all") {
      return OPTIONS.map((_, idx) => idx);
    }
    const indices: number[] = [];
    OPTIONS.forEach((opt, idx) => {
      if (opt.category === this.activeCategory) {
        indices.push(idx);
      }
    });
    return indices;
  }

  private setCategory(category: FunModeCategory): void {
    this.activeCategory = category;
    this.visibleStart = 0;
    this.onHeaderButton = false;
    this.startRegionOption = 0;
    this.setCursor(0);
    this.refresh();
  }

  private cycleCategory(delta: 1 | -1): boolean {
    const idx = FUN_MODE_CATEGORIES.findIndex(c => c.id === this.activeCategory);
    const next = (idx + delta + FUN_MODE_CATEGORIES.length) % FUN_MODE_CATEGORIES.length;
    this.setCategory(FUN_MODE_CATEGORIES[next].id);
    return true;
  }

  public override show(args: any[]): boolean {
    super.show(args);
    this.config = { ...getFunModeConfig() };
    this.activeCategory = "all";
    this.onHeaderButton = false;
    this.startRegionOption = 0;
    this.visibleStart = 0;
    this.container.setVisible(true);
    this.setCursor(0);
    this.refresh();
    this.getUi().moveTo(this.container, this.getUi().length - 1);
    this.getUi().hideTooltip();
    return true;
  }

  public override processInput(button: Button): boolean {
    let success: boolean;
    const filtered = this.getFilteredIndices();
    const startIndex = filtered.length;
    if (button === Button.CANCEL) {
      if (this.onHeaderButton) {
        this.setHeaderFocus(false);
        success = true;
      } else if (this.cursor === startIndex) {
        this.startRegionOption = 0;
        success = this.setCursor(Math.max(0, startIndex - 1));
      } else {
        // This handler is retired synchronously by TitlePhase. Do not fall through to refresh(),
        // which can mutate the old full-screen surface after the title menu has claimed input.
        handoffFunModeToTitle({
          toTitleScreen: () => globalScene.phaseManager.toTitleScreen(),
          endCurrentPhase: () => globalScene.phaseManager.getCurrentPhase().end(),
          playSelect: () => this.getUi().playSelect(),
        });
        return true;
      }
    } else if (button === Button.CYCLE_FORM || button === Button.STATS) {
      success = this.cycleCategory(button === Button.CYCLE_FORM ? 1 : -1);
    } else if (this.onHeaderButton) {
      success = this.processHeaderInput(button);
    } else {
      success = this.processMenuInput(button);
    }

    if (success) {
      this.getUi().playSelect();
      this.refresh();
    }
    return success;
  }

  private processHeaderInput(button: Button): boolean {
    const hasLastSetup = loadLastFunModeConfig() != null;
    const minIdx = hasLastSetup ? -1 : 0;
    const maxIdx = FUN_MODE_CATEGORIES.length - 1;
    if (button === Button.LEFT) {
      this.headerCursorIndex = this.headerCursorIndex <= minIdx ? maxIdx : this.headerCursorIndex - 1;
      return true;
    }
    if (button === Button.RIGHT) {
      this.headerCursorIndex = this.headerCursorIndex >= maxIdx ? minIdx : this.headerCursorIndex + 1;
      return true;
    }
    if (button === Button.ACTION || button === Button.SUBMIT) {
      if (this.headerCursorIndex === -1 && hasLastSetup) {
        return this.applyLastSetup();
      }
      const cat = FUN_MODE_CATEGORIES[Math.max(0, this.headerCursorIndex)];
      if (cat) {
        this.setCategory(cat.id);
        return true;
      }
      return false;
    }
    if (button !== Button.UP && button !== Button.DOWN) {
      return false;
    }
    this.setHeaderFocus(false);
    return button === Button.UP ? this.setCursor(this.getFilteredIndices().length) : true;
  }

  private processMenuInput(button: Button): boolean {
    const startIndex = this.getFilteredIndices().length;
    if (button === Button.UP) {
      return this.moveCursorUp();
    }
    if (button === Button.DOWN) {
      return this.setCursor(this.cursor === startIndex ? 0 : this.cursor + 1);
    }
    if (button === Button.LEFT || button === Button.RIGHT) {
      if (this.cursor === startIndex) {
        if (button === Button.LEFT) {
          if (this.startRegionOption === 1) {
            this.startRegionOption = 0;
            return true;
          }
          // Return from START back to the last focused option row.
          if (startIndex > 0) {
            return this.setCursor(Math.min(this.lastOptionCursor, startIndex - 1));
          }
          return false;
        }
        if (loadLastFunModeConfig()) {
          this.startRegionOption = this.startRegionOption === 0 ? 1 : 0;
          return true;
        }
        return false;
      }
      if (button === Button.RIGHT) {
        const changed = this.setCurrentOption(true);
        if (changed) {
          return true;
        }
        // Already at max value (ON / FULL): pressing Right jumps straight to START.
        this.lastOptionCursor = this.cursor;
        this.startRegionOption = 0;
        return this.setCursor(startIndex);
      }
      return this.setCurrentOption(false);
    }
    if (button === Button.SUBMIT) {
      if (this.cursor < startIndex) {
        this.lastOptionCursor = this.cursor;
        this.startRegionOption = 0;
        return this.setCursor(startIndex);
      }
      return this.confirmCurrentSelection();
    }
    if (button === Button.ACTION) {
      return this.confirmCurrentSelection();
    }
    // R (CYCLE_SHINY) used to apply Last Setup here. It was unreachable until this screen joined
    // the cycle-key whitelist for [F] Filter, and it silently replaced every choice, so it is gone;
    // Last Setup has its own button.
    return false;
  }

  private moveCursorUp(): boolean {
    if (this.cursor === 0) {
      const hasLastSetup = loadLastFunModeConfig() != null;
      this.headerCursorIndex = hasLastSetup
        ? -1
        : Math.max(0, FUN_MODE_CATEGORIES.findIndex(c => c.id === this.activeCategory));
      this.setHeaderFocus(true);
      return true;
    }
    const startIndex = this.getFilteredIndices().length;
    return this.setCursor(this.cursor === 0 ? startIndex : this.cursor - 1);
  }

  private setCurrentOption(value: boolean): boolean {
    const filtered = this.getFilteredIndices();
    if (this.cursor >= filtered.length) {
      return false;
    }
    const key = OPTIONS[filtered[this.cursor]].key;
    if (key === "megaMode") {
      const current = this.config.megaMode ? (this.config.megaMixMode ? 2 : 1) : 0;
      const next = value ? Math.min(2, current + 1) : Math.max(0, current - 1);
      if (next === current) {
        return false;
      }
      this.config.megaMode = next > 0;
      this.config.megaMixMode = next === 2;
      return true;
    }
    const changed = this.config[key] !== value;
    this.config[key] = value;
    return changed;
  }

  private confirmCurrentSelection(): boolean {
    const filtered = this.getFilteredIndices();
    if (this.cursor < filtered.length) {
      const key = OPTIONS[filtered[this.cursor]].key;
      if (key === "megaMode") {
        const current = this.config.megaMode ? (this.config.megaMixMode ? 2 : 1) : 0;
        const next = (current + 1) % 3;
        this.config.megaMode = next > 0;
        this.config.megaMixMode = next === 2;
      } else {
        this.config[key] = !this.config[key];
      }
      return true;
    }
    if (!hasEnabledMode(this.config)) {
      return this.startRegionOption === 1 && this.applyLastSetup();
    }
    if (this.startRegionOption === 1) {
      return this.applyLastSetup();
    }
    // Remember every choice except Debug, so a test session never silently carries into the next run.
    saveLastFunModeConfig({ ...this.config, debugMode: false });
    setFunModeConfig(this.config);
    globalScene.phaseManager.unshiftNew("SelectStarterPhase");
    globalScene.phaseManager.getCurrentPhase().end();
    return true;
  }

  public override setCursor(cursor: number): boolean {
    const changed = super.setCursor(cursor);
    this.refresh();
    return changed;
  }

  public override clear(): void {
    super.clear();
    this.container.setVisible(false);
    this.getUi().hideTooltip();
  }

  private refresh(): void {
    this.rulesText.setText(this.config.debugMode ? "No Progress" : "[F] Filter");
    // Update header category pills
    this.filterTexts.forEach((pill, i) => {
      const active = FUN_MODE_CATEGORIES[i]?.id === this.activeCategory;
      pill.setAlpha(active ? 1 : 0.45);
      if (active) {
        pill.setTint(0xf8d038);
      } else {
        pill.clearTint();
      }
    });
    // Update Active Loadout summary in lower-right window (clamped to <= 2 lines so it never overflows START!)
    const enabledLabels = OPTIONS.filter(opt => this.config[opt.key] === true).map(opt => opt.label);
    this.activeLoadoutHeader?.setText(`ACTIVE (${enabledLabels.length})`);
    let loadoutStr: string;
    if (enabledLabels.length === 0) {
      loadoutStr = "None — toggle a modifier";
    } else if (enabledLabels.length === OPTIONS.length) {
      loadoutStr = `All ${OPTIONS.length} modifiers enabled`;
    } else if (enabledLabels.length <= 3) {
      loadoutStr = enabledLabels.join(", ");
    } else {
      loadoutStr = `${enabledLabels.slice(0, 3).join(", ")} +${enabledLabels.length - 3} more`;
    }
    this.activeLoadoutText?.setText(loadoutStr);
    this.activeLoadoutText?.setAlpha(enabledLabels.length > 0 ? 1 : 0.5);

    if (!this.cursorObject || !this.descriptionText) {
      return;
    }
    const filtered = this.getFilteredIndices();
    const startIndex = filtered.length;
    const optionsWidth = Math.floor(globalScene.scaledCanvas.width * 0.6);
    if (this.cursor < startIndex) {
      if (this.cursor < this.visibleStart) {
        this.visibleStart = this.cursor;
      } else if (this.cursor >= this.visibleStart + VISIBLE_OPTION_ROWS) {
        this.visibleStart = this.cursor - VISIBLE_OPTION_ROWS + 1;
      }
    }
    const posByOptionIdx = new Map<number, number>();
    filtered.forEach((optIdx, pos) => posByOptionIdx.set(optIdx, pos));

    this.valueTexts.forEach((text, index) => {
      const pos = posByOptionIdx.get(index);
      const visible = pos !== undefined && pos >= this.visibleStart && pos < this.visibleStart + VISIBLE_OPTION_ROWS;
      const rowY = visible ? 28 + (pos - this.visibleStart) * 16 : -100;
      const key = OPTIONS[index].key;
      const enabled = this.config[key] === true;
      const valueLabel =
        key === "megaMode"
          ? enabled
            ? this.config.megaMixMode
              ? "FULL"
              : "STATS"
            : "OFF"
          : enabled
            ? "ON"
            : "OFF";
      const leftArrow = this.leftArrows[index];
      const rightArrow = this.rightArrows[index];
      this.optionLabels[index].setY(rowY).setVisible(visible).setAlpha(enabled ? 1 : 0.68);
      text
        .setText(valueLabel)
        .setY(rowY)
        .setVisible(visible)
        .setAlpha(enabled ? 1 : 0.5);
      if (enabled) {
        text.setTint(0x68e888);
      } else {
        text.clearTint();
      }
      rightArrow
        .setPosition(optionsWidth - 20, rowY + 4)
        .setVisible(visible && (key === "megaMode" ? !this.config.megaMixMode : !enabled));
      leftArrow
        .setPosition(rightArrow.x - Math.round(text.displayWidth) - 10, rightArrow.y)
        .setVisible(visible && enabled);
      text.setX(Math.round((leftArrow.x + rightArrow.x + leftArrow.displayWidth) / 2));
      if (this.cursor === startIndex) {
        leftArrow.setTint(0x808080);
        rightArrow.setTint(0x808080);
      } else {
        leftArrow.clearTint();
        rightArrow.clearTint();
      }
    });
    if (this.cursor < startIndex) {
      this.startRegionOption = 0;
      this.cursorObject
        .setVisible(!this.onHeaderButton)
        .setPosition(4, 28 + (this.cursor - this.visibleStart) * 16)
        .setSize(optionsWidth - 8, 16);
      this.startCursor.setVisible(false);
      const option = OPTIONS[filtered[this.cursor]];
      if (option.key === "megaMode") {
        this.setDescription(
          this.config.megaMode
            ? this.config.megaMixMode
              ? "Full Mix: pseudo-Megas gain the stone's stat delta, one non-duplicate Mega type, and replace innate slots 1 and 3 with the Mega template's innates."
              : "Stats: pseudo-Megas gain only the stone's stat delta. Their typing and innates stay unchanged."
            : `${option.description} Choose STATS for stat deltas only or FULL to also inherit a Mega type and its first and third innates.`,
        );
      } else {
        this.setDescription(option.description);
      }
    } else {
      const anyEnabled = hasEnabledMode(this.config);
      const canReuse = loadLastFunModeConfig() != null;
      if (!canReuse) {
        this.startRegionOption = 0;
      }
      this.cursorObject.setVisible(false);
      this.startCursor.setVisible(true);
      if (this.startRegionOption === 1) {
        this.startText.setText("LAST SETUP").setAlpha(1);
        this.setDescription(
          "Restore the modifier choices used for your previous Fun Mode run. Press Left or Right to switch back to Start.",
        );
      } else {
        this.startText.setText("START").setAlpha(anyEnabled ? 1 : 0.45);
        this.setDescription(
          anyEnabled ? "Begin a 200-wave Fun Mode run." : "Enable at least one modifier before starting.",
        );
      }
    }
    this.scrollUpArrow.setVisible(this.visibleStart > 0);
    this.scrollDownArrow.setVisible(this.visibleStart + VISIBLE_OPTION_ROWS < startIndex);
    if (this.cursor < startIndex) {
      this.startText.setText("START");
      this.startText.setAlpha(hasEnabledMode(this.config) ? 1 : 0.45);
    }
    this.updateLastSetupButton();
  }

  private setDescription(description: string): void {
    this.descriptionText.setText(`[color=${Color.ORANGE}][shadow=${ShadowColor.ORANGE}]${description}`);
  }

  private setHeaderFocus(focused: boolean): void {
    const startIndex = this.getFilteredIndices().length;
    this.onHeaderButton = focused;
    this.cursorObject.setVisible(!focused && this.cursor < startIndex);
    this.startCursor.setVisible(!focused && this.cursor === startIndex);
    this.updateLastSetupButton();
  }

  private updateLastSetupButton(): void {
    const available = loadLastFunModeConfig() != null;
    if (!available && this.headerCursorIndex === -1) {
      this.headerCursorIndex = 0;
    }
    const lastFocused = this.onHeaderButton && this.headerCursorIndex === -1 && available;
    this.lastSetupButton.setVisible(available).setAlpha(lastFocused ? 1 : 0.6);
    this.lastSetupText.setVisible(available).setAlpha(lastFocused ? 1 : 0.6);

    if (this.headerCursorObj) {
      if (!this.onHeaderButton) {
        this.headerCursorObj.setVisible(false);
      } else if (lastFocused) {
        this.headerCursorObj
          .setVisible(true)
          .setPosition(this.lastSetupButton.x - 1, this.lastSetupButton.y - this.lastSetupButton.height / 2 - 1)
          .setSize(this.lastSetupButton.width + 2, this.lastSetupButton.height + 2);
      } else {
        const pill = this.filterTexts[this.headerCursorIndex];
        if (pill) {
          const w = Math.ceil(pill.displayWidth) + 6;
          this.headerCursorObj
            .setVisible(true)
            .setPosition(pill.x - Math.ceil(pill.displayWidth) - 3, 4)
            .setSize(w, 16);
        } else {
          this.headerCursorObj.setVisible(false);
        }
      }
    }
  }

  private applyLastSetup(): boolean {
    const saved = loadLastFunModeConfig();
    if (!saved) {
      return false;
    }
    this.config = { ...saved, debugMode: false, abilityRerollSeed: 0 };
    this.startRegionOption = 0;
    this.setHeaderFocus(false);
    this.setCursor(0);
    return true;
  }
}
