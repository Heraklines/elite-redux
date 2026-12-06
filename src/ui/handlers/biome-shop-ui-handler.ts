/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// ER Biome Market (#440) - the bespoke every-10-waves shop UI.
//
// Full-screen, distinct-from-the-wave-shop screen (design doc §1):
//   - clean default_bg panel + a framed grid window (the ROM backdrop rip was
//     a garbage placeholder, so we use the game's own UI art)
//   - a real PokeRogue trainer-class sprite as the per-biome shopkeeper (left)
//   - a "<BIOME> MARKET" banner + the focused item's name + money up top
//   - a 4x4 GRID (16 slots): each cell is an item icon + price (compact, no
//     per-cell name, so labels never collide); the focused item's full name is
//     shown once in the header.
//
// All purchase / party-target / money plumbing is REUSED from
// SelectModifierPhase (BiomeShopPhase subclasses it); this handler is pure
// presentation + cursor + a buy/leave callback. Staging-gated by the phase.
// =============================================================================

import { globalScene } from "#app/global-scene";
import { ER_BIOME_SHOP_SLOTS } from "#data/elite-redux/er-biome-economy";
import { getFunModeConfig } from "#data/elite-redux/er-fun-mode";
import { addItemIconSprite } from "#data/elite-redux/er-item-icon";
import { queryMoodySceneEffects } from "#data/elite-redux/moody/moody-scene-adapter";
import { getMoodyModeState, MOODY_BOON_BY_ID } from "#data/elite-redux/moody/moody-state";
import { BiomeId } from "#enums/biome-id";
import { Button } from "#enums/buttons";
import { Device } from "#enums/devices";
import { PlayerGender } from "#enums/player-gender";
import { SpeciesId } from "#enums/species-id";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { getBiomeKey } from "#field/arena";
import type { ModifierTypeOption } from "#modifiers/modifier-type";
import { SettingKeyboard } from "#system/settings-keyboard";
import { PartyUiMode } from "#ui/party-ui-handler";
import { addTextObject } from "#ui/text";
import { UiHandler } from "#ui/ui-handler";
import { addWindow } from "#ui/ui-theme";
import { formatMoney, getBiomeName } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** Prefix an amount with the in-game money symbol. */
function money(amount: number): string {
  return `₽${formatMoney(globalScene.moneyFormat, amount)}`;
}

/** Buy a slot (index) or leave the shop (index < 0). */
export type BiomeShopSelectCallback = (index: number) => boolean;

const GRID_COLS = 4;

// Layout in the 320x180 logical screen — matches PokeRogue's native Reward Shop
// (`ModifierSelectUiHandler`): live battle arena visible behind a light dim,
// top-left biome keeper badge, top-right money window, full-width floating item
// shelf, bottom-left item description window, bottom-right action window.
const COL_STEP = 74;
const ROW_STEP = 22;
const GRID_X = 48; // centre of the first column
const GRID_Y = 46; // centre of the first row
const KEEPER_X = 18;

const DEFAULT_KEEPER = "clerk_m";

/**
 * Per-biome shopkeeper, cast from real PokeRogue trainer-class sprites to fit
 * each biome's flavor (a clerk runs the town mart, a fisherman the dockside
 * stall, a firebreather the volcano forge, a hex maniac the graveyard curio
 * shop, etc.). Every distinct sprite used here is preloaded in loading-scene.
 */
export const KEEPER_BY_BIOME: Partial<Record<BiomeId, string>> = {
  // Towns & open country - a homey baker stall / general-store clerks / florists.
  [BiomeId.TOWN]: "baker",
  [BiomeId.PLAINS]: "clerk_f",
  [BiomeId.METROPOLIS]: "clerk_m_2",
  [BiomeId.GRASS]: "aroma_lady",
  [BiomeId.TALL_GRASS]: "ranger_m",
  [BiomeId.MEADOW]: "aroma_lady",
  // Water - dockside stalls.
  [BiomeId.SEA]: "fisherman",
  [BiomeId.BEACH]: "sailor",
  [BiomeId.LAKE]: "fisherman",
  [BiomeId.SEABED]: "scuba_diver_m",
  [BiomeId.ISLAND]: "sailor",
  [BiomeId.SWAMP]: "fisherman",
  // Rugged terrain - trail posts / caravans.
  [BiomeId.MOUNTAIN]: "hiker",
  [BiomeId.CAVE]: "hiker",
  [BiomeId.BADLANDS]: "worker_m",
  [BiomeId.DESERT]: "backpacker_m",
  [BiomeId.WASTELAND]: "veteran_m",
  // Cold.
  [BiomeId.ICE_CAVE]: "parasol_lady",
  [BiomeId.SNOWY_FOREST]: "snow_worker_m",
  // Woods.
  [BiomeId.FOREST]: "ranger_f",
  [BiomeId.JUNGLE]: "ranger_m",
  // Industrial / tech - workers & scientists.
  [BiomeId.POWER_PLANT]: "scientist_m",
  [BiomeId.FACTORY]: "worker_f",
  [BiomeId.LABORATORY]: "scientist_f",
  [BiomeId.CONSTRUCTION_SITE]: "worker_m",
  [BiomeId.SPACE]: "scientist_m",
  // Heat & training.
  [BiomeId.VOLCANO]: "firebreather",
  [BiomeId.DOJO]: "black_belt_m",
  // Eerie - curio shops.
  [BiomeId.GRAVEYARD]: "hex_maniac",
  [BiomeId.RUINS]: "ruin_maniac",
  [BiomeId.TEMPLE]: "hex_maniac",
  [BiomeId.FAIRY_CAVE]: "fairy_tale_girl",
  [BiomeId.SLUM]: "roughneck",
};

/** The distinct shopkeeper sprites used above (preloaded in loading-scene). */
export const ER_BIOME_SHOP_KEEPERS = [
  "baker",
  "clerk_m",
  "clerk_f",
  "clerk_m_2",
  "aroma_lady",
  "ranger_m",
  "ranger_f",
  "fisherman",
  "sailor",
  "scuba_diver_m",
  "hiker",
  "worker_m",
  "worker_f",
  "backpacker_m",
  "veteran_m",
  "parasol_lady",
  "snow_worker_m",
  "scientist_m",
  "scientist_f",
  "firebreather",
  "black_belt_m",
  "hex_maniac",
  "ruin_maniac",
  "fairy_tale_girl",
  "roughneck",
];

/**
 * Some biomes use a POKEMON as the shopkeeper instead of a trainer (rendered
 * from the dex-icon atlas). Space gets a Clefairy (cosmic companion); Cave gets
 * a Kecleon, the classic PMD dungeon shopkeeper. Takes priority over the trainer
 * map in setKeeper.
 */
export const POKEMON_KEEPER_BY_BIOME: Partial<Record<BiomeId, SpeciesId>> = {
  [BiomeId.SPACE]: SpeciesId.CLEFAIRY,
  [BiomeId.CAVE]: SpeciesId.KECLEON,
};

/**
 * The shop's TYPE word per biome - it isn't always a "Market". A desert is a
 * caravan, a graveyard the local shaman, a slum a black market, a volcano a
 * forge, etc. Shown in the banner as "<BIOME> <TYPE>". Default "Market".
 */
export const SHOP_TYPE_BY_BIOME: Partial<Record<BiomeId, string>> = {
  [BiomeId.DESERT]: "Caravan",
  [BiomeId.WASTELAND]: "Scavenger",
  [BiomeId.SLUM]: "Black Market",
  [BiomeId.METROPOLIS]: "Department",
  [BiomeId.SEA]: "Dock Stall",
  [BiomeId.BEACH]: "Dock Stall",
  [BiomeId.SEABED]: "Diver's Hold",
  [BiomeId.ISLAND]: "Dock Stall",
  [BiomeId.MOUNTAIN]: "Trail Post",
  [BiomeId.CAVE]: "Trail Post",
  [BiomeId.BADLANDS]: "Trail Post",
  [BiomeId.VOLCANO]: "Forge",
  [BiomeId.DOJO]: "Training Goods",
  [BiomeId.ICE_CAVE]: "Warm Stand",
  [BiomeId.SNOWY_FOREST]: "Warm Stand",
  [BiomeId.POWER_PLANT]: "Tech Counter",
  [BiomeId.FACTORY]: "Tech Counter",
  [BiomeId.LABORATORY]: "Tech Counter",
  [BiomeId.SPACE]: "Observatory Kiosk",
  [BiomeId.GRAVEYARD]: "Shaman",
  [BiomeId.TEMPLE]: "Shrine",
  [BiomeId.RUINS]: "Relic Stall",
  [BiomeId.FAIRY_CAVE]: "Sweets Shop",
  [BiomeId.FOREST]: "Field Supplies",
  [BiomeId.JUNGLE]: "Field Supplies",
  [BiomeId.SWAMP]: "Bog Trader",
};

export class BiomeShopUiHandler extends UiHandler {
  private shopContainer: Phaser.GameObjects.Container;
  private bg: Phaser.GameObjects.Image;
  private bgOverlay: Phaser.GameObjects.Rectangle;
  private gridWindow: Phaser.GameObjects.NineSlice;
  private keeper: Phaser.GameObjects.Sprite;
  private playerBack: Phaser.GameObjects.Sprite;
  private bannerText: Phaser.GameObjects.Text;
  private itemNameText: Phaser.GameObjects.Text;
  private descText: Phaser.GameObjects.Text;
  private moneyText: Phaser.GameObjects.Text;
  private leaveText: Phaser.GameObjects.Text;
  private leaveIcon: Phaser.GameObjects.Sprite;
  private cursorObj: Phaser.GameObjects.Rectangle;
  private moodyMarketText: Phaser.GameObjects.Text;

  /** One {icon, price, qty} trio per stocked slot. */
  private cells: { icon: Phaser.GameObjects.Sprite; price: Phaser.GameObjects.Text; qty: Phaser.GameObjects.Text }[] =
    [];
  private options: ModifierTypeOption[] = [];
  private qtys: number[] = [];
  private onSelect: BiomeShopSelectCallback | null = null;

  /** Remaining stock of the slot at `index` (clamped >= 0). */
  getStock(index: number): number {
    return this.qtys[index] ?? 0;
  }

  /** Set remaining stock of a slot (called by the phase after a purchase). */
  setStock(index: number, remaining: number): void {
    this.qtys[index] = Math.max(0, remaining);
    this.refresh();
  }

  constructor() {
    super(UiMode.BIOME_SHOP);
  }

  setup(): void {
    const ui = this.getUi();
    const w = globalScene.scaledCanvas.width;
    const h = globalScene.scaledCanvas.height;

    this.shopContainer = globalScene.add.container(0, -h);
    this.shopContainer.setVisible(false);
    ui.add(this.shopContainer);

    // Native shop framework: keep the live battle arena visible behind a light
    // dim (no jarring full-screen backdrop swap). Keep `bg` and `playerBack`
    // instantiated (hidden) for compatibility with existing methods/tests.
    this.bg = globalScene.add.image(0, 0, "default_bg").setOrigin(0).setVisible(false);
    this.bg.setDisplaySize(w, h);
    this.shopContainer.add(this.bg);

    this.bgOverlay = globalScene.add.rectangle(0, 0, w, h, 0x10101c, 0.3).setOrigin(0);
    this.shopContainer.add(this.bgOverlay);

    // Top-left compact Biome Market + Keeper badge window (matches Shop header).
    const headerWin = addWindow(4, 4, 214, 24);
    this.shopContainer.add(headerWin);

    // Top-right native Money window (exact ModifierSelectUiHandler spot).
    const moneyWin = addWindow(w - 98, 4, 94, 24);
    this.shopContainer.add(moneyWin);

    // Full-width native shop shelf window (4x4 grid with generous spacing).
    this.gridWindow = addWindow(4, 30, w - 8, 98);
    this.shopContainer.add(this.gridWindow);

    // Bottom-left native item description window + bottom-right action window.
    const descWin = addWindow(4, 130, w - 76, 46);
    const actionWin = addWindow(w - 70, 130, 66, 46);
    this.shopContainer.add([descWin, actionWin]);

    // Compact biome shopkeeper portrait inside the top-left badge window.
    this.keeper = globalScene.add.sprite(KEEPER_X, 25, "clerk_m");
    this.keeper.setOrigin(0.5, 1);
    this.shopContainer.add(this.keeper);

    this.playerBack = globalScene.add.sprite(0, 0, "trainer_m_back").setVisible(false);
    this.shopContainer.add(this.playerBack);

    this.bannerText = addTextObject(34, 8, "", TextStyle.HEADER_LABEL, { fontSize: "42px" });
    this.bannerText.setOrigin(0, 0);
    this.shopContainer.add(this.bannerText);

    this.moodyMarketText = addTextObject(34, 18, "", TextStyle.SETTINGS_LABEL, {
      fontSize: "24px",
      fixedWidth: 178 * 6,
      maxLines: 1,
    })
      .setOrigin(0, 0)
      .setVisible(false);
    this.shopContainer.add(this.moodyMarketText);

    // Focused item name + wrapped description inside the bottom-left native window.
    this.itemNameText = addTextObject(10, 134, "", TextStyle.SUMMARY_HEADER, { fontSize: "40px" });
    this.itemNameText.setOrigin(0, 0);
    this.shopContainer.add(this.itemNameText);

    this.descText = addTextObject(10, 146, "", TextStyle.WINDOW, {
      fontSize: "34px",
      align: "left",
      wordWrap: { width: (w - 92) * 6, useAdvancedWrap: true },
    });
    this.descText.setOrigin(0, 0);
    this.shopContainer.add(this.descText);

    this.moneyText = addTextObject(w - 10, 11, "", TextStyle.MONEY);
    this.moneyText.setOrigin(1, 0);
    this.shopContainer.add(this.moneyText);

    // Bottom-right native action hints ([Z] Buy / [C] Team / [X] Leave).
    const buyHint = addTextObject(w - 64, 135, "Z  Buy", TextStyle.SETTINGS_LABEL, { fontSize: "34px" });
    buyHint.setOrigin(0, 0).setAlpha(0.9);
    this.shopContainer.add(buyHint);

    const teamHint = addTextObject(w - 64, 146, "C  Team", TextStyle.SETTINGS_LABEL, { fontSize: "34px" });
    teamHint.setOrigin(0, 0).setAlpha(0.9);
    this.shopContainer.add(teamHint);

    this.leaveText = addTextObject(w - 10, 169, "Leave", TextStyle.SETTINGS_LABEL, { fontSize: "34px" });
    this.leaveText.setOrigin(0, 1);
    this.shopContainer.add(this.leaveText);

    this.leaveIcon = globalScene.add.sprite(0, 169, "keyboard", "X.png");
    this.leaveIcon.setOrigin(1, 1).setScale(0.55);
    this.shopContainer.add(this.leaveIcon);

    this.cursorObj = globalScene.add.rectangle(0, 0, 66, 20, 0xf8d030, 0.14);
    this.cursorObj.setStrokeStyle(1, 0xf8d030);
    this.cursorObj.setOrigin(0.5);
    this.cursorObj.setVisible(false);
    this.shopContainer.add(this.cursorObj);
  }

  show(args: any[]): boolean {
    if (args.length >= 3 && Array.isArray(args[0]) && typeof args[2] === "function") {
      this.options = args[0] as ModifierTypeOption[];
      const biome = args[1] as BiomeId;
      this.onSelect = args[2] as BiomeShopSelectCallback;
      this.qtys = (args[3] as number[]) ?? this.options.map(() => 1);

      const shopType = SHOP_TYPE_BY_BIOME[biome] ?? "Market";
      this.bannerText.setText(`${getBiomeName(biome)} ${shopType}`.toUpperCase());
      this.setBackground(biome);
      this.setKeeper(biome);
      this.setPlayer();
      this.buildGrid();
      this.cursor = 0;
      this.moveCursorTo(0);
      this.refresh();
      this.refreshMoodyMarketContext();
      this.updateLeaveHint();

      this.shopContainer.setVisible(true);
      this.active = true;
      return true;
    }

    // Re-shown after a party-target purchase (the shop was hidden via
    // hideForOverlay while the party menu was up): restore the cursor + refresh
    // money/affordability/stock.
    this.shopContainer.setVisible(true);
    this.active = true;
    this.moveCursorTo(this.cursor);
    this.refresh();
    this.refreshMoodyMarketContext();
    this.updateLeaveHint();
    return true;
  }

  /**
   * Resolve the "Leave" hint glyph to the player's CURRENT Cancel binding
   * (last-used device + remaps), mirroring CommandUiHandler.updateInfoHint, and
   * right-align the [glyph] Leave pair to the bottom-right corner. Falls back to
   * the keyboard atlas for touch (no separate touch glyph for Cancel).
   */
  private updateLeaveHint(): void {
    let gamepadType: string;
    if (globalScene.inputMethod === "gamepad") {
      const device = globalScene.inputController.selectedDevice[Device.GAMEPAD];
      gamepadType = device == null ? "keyboard" : globalScene.inputController.getConfig(device).padType;
    } else {
      gamepadType = globalScene.inputMethod;
    }
    let iconPath: string | undefined;
    if (gamepadType === "touch") {
      gamepadType = "keyboard";
      iconPath = "X.png";
    } else {
      iconPath = globalScene.inputController?.getIconForLatestInputRecorded(SettingKeyboard.BUTTON_CANCEL);
    }
    if (gamepadType && iconPath) {
      this.leaveIcon.setTexture(gamepadType, iconPath).setVisible(true);
    }
    const textX = globalScene.scaledCanvas.width - 10 - this.leaveText.displayWidth;
    this.leaveText.setX(textX);
    this.leaveIcon.setX(textX - 2);
  }

  /** Native shop framework keeps the live battle arena visible behind the dim overlay. */
  private setBackground(_biome: BiomeId): void {
    this.bg.setVisible(false);
  }

  /** Player back sprite is omitted in native shop mode so the live arena stays clean. */
  private setPlayer(): void {
    this.playerBack.setVisible(false);
  }

  private setKeeper(biome: BiomeId): void {
    // Pokemon keeper (Clefairy in Space, Kecleon in caves) fits inside the 20px top-left badge.
    const pkmn = POKEMON_KEEPER_BY_BIOME[biome];
    if (pkmn != null) {
      const species = getPokemonSpecies(pkmn);
      const atlas = species.getIconAtlasKey(0, false, 0);
      const frame = species.getIconId(false, 0, false, 0);
      if (globalScene.textures.exists(atlas)) {
        this.keeper.stop();
        this.keeper.setTexture(atlas, frame).setVisible(true).setScale(0.75);
      }
      return;
    }

    const key = KEEPER_BY_BIOME[biome] ?? DEFAULT_KEEPER;
    if (globalScene.textures.exists(key)) {
      this.keeper.stop();
      this.keeper.setTexture(key).setFrame(0);
      this.keeper.setVisible(true);
      const sh = this.keeper.height || 1;
      const maxH = 19;
      this.keeper.setScale(sh > maxH ? maxH / sh : 1);
    } else {
      this.keeper.setVisible(false);
    }
  }

  /**
   * Upgrade a Pokemon keeper from its dex icon to the FULL battle sprite once
   * its atlas loads (sprites are only loaded on demand, never preloaded for the
   * shop). Async: the icon stands in until this lands. No-ops if the shop has
   * since closed or the atlas failed.
   */
  private loadKeeperPokemonSprite(species: ReturnType<typeof getPokemonSpecies>): void {
    const spriteKey = species.getSpriteKey(false, 0, false, 0);
    species
      // female=false, form 0, non-shiny, variant 0, startLoad, front, spriteOnly
      .loadAssets(false, 0, false, 0, true, false, true)
      .then(() => {
        if (!this.active || !globalScene.textures.exists(spriteKey)) {
          return;
        }
        this.keeper.setTexture(spriteKey).setVisible(true);
        if (globalScene.anims.exists(spriteKey)) {
          this.keeper.play(spriteKey);
        }
        // Fit the full sprite (~96px) into the keeper slot.
        this.keeper.setScale(1);
        const sh = this.keeper.height || 1;
        const maxH = 116;
        this.keeper.setScale(sh > maxH ? maxH / sh : 1);
      })
      .catch(() => {});
  }

  private buildGrid(): void {
    for (const cell of this.cells) {
      cell.icon.destroy();
      cell.price.destroy();
      cell.qty.destroy();
    }
    this.cells = [];
    for (let i = 0; i < this.options.length && i < ER_BIOME_SHOP_SLOTS; i++) {
      const col = i % GRID_COLS;
      const row = Math.floor(i / GRID_COLS);
      const x = GRID_X + col * COL_STEP;
      const y = GRID_Y + row * ROW_STEP;
      const type = this.options[i].type;

      // Side-by-side native shop cell: icon on left, price + stock on right.
      const icon = addItemIconSprite(x - 20, y, type?.iconImage).setScale(0.7);
      if (type?.iconTint != null) {
        icon.setTint(type.iconTint);
      }
      if (type?.iconAlpha != null) {
        icon.setAlpha(type.iconAlpha);
      }
      this.shopContainer.add(icon);

      const price = addTextObject(x - 6, y - 5, money(this.options[i].cost), TextStyle.MONEY, {
        fontSize: "34px",
      });
      price.setOrigin(0, 0);
      this.shopContainer.add(price);

      // Remaining stock, bottom-right of the cell (rarer items stock fewer).
      const qty = addTextObject(x + 30, y + 7, "", TextStyle.SETTINGS_LABEL, { fontSize: "28px" });
      qty.setOrigin(1, 1);
      this.shopContainer.add(qty);

      this.cells.push({ icon, price, qty });
    }
  }

  private moveCursorTo(index: number): void {
    if (this.cells.length === 0) {
      this.cursorObj.setVisible(false);
      this.itemNameText.setText("");
      this.descText.setText("");
      return;
    }
    const i = Math.max(0, Math.min(index, this.cells.length - 1));
    const col = i % GRID_COLS;
    const row = Math.floor(i / GRID_COLS);
    this.cursorObj.setPosition(GRID_X + col * COL_STEP, GRID_Y + row * ROW_STEP + 1);
    this.cursorObj.setVisible(true);
    const type = this.options[i]?.type;
    this.itemNameText.setText(type?.name ?? "");
    this.descText.setText(type?.getDescription() ?? "");
    // The hovered item must pop in full colour against the dark backdrop, so
    // re-style every cell whenever the cursor moves.
    this.restyleCells();
  }

  override setCursor(cursor: number): boolean {
    const changed = super.setCursor(cursor);
    this.moveCursorTo(this.cursor);
    return changed;
  }

  /** Refresh the money readout + per-cell visuals. */
  private refresh(): void {
    this.moneyText.setText(money(globalScene.money));
    this.restyleCells();
  }

  private refreshMoodyMarketContext(): void {
    const enabled = globalScene.gameMode?.isFun === true && getFunModeConfig().moodyMode;
    const state = enabled ? getMoodyModeState() : null;
    if (state == null) {
      this.moodyMarketText.setVisible(false);
      return;
    }
    const marketBoons = state.boons.filter(boon => {
      const kind = MOODY_BOON_BY_ID.get(boon.boonId)?.targetKind;
      return !boon.dormant && kind === "economy";
    });
    const multiplier = queryMoodySceneEffects({ economy: { event: "market-purchase" } })?.shopPriceMultiplier ?? 1;
    const names = marketBoons
      .slice(0, 2)
      .map(boon => MOODY_BOON_BY_ID.get(boon.boonId)?.name ?? boon.boonId)
      .join(" / ");
    const multiplierLabel = multiplier === 1 ? "" : `prices x${multiplier.toFixed(2)}`;
    const text = [names, multiplierLabel].filter(part => part.length > 0).join(" - ");
    this.moodyMarketText.setText(text.length > 0 ? `BOON: ${text}` : "").setVisible(text.length > 0);
  }

  /**
   * Per-slot visuals. A slot is "lit" (full colour, no tint) when it is either
   * the HOVERED slot - so you can always read what the cursor is on, even an
   * item you can't afford yet - or an affordable, in-stock slot. Non-hovered
   * slots that are unaffordable or sold out dim so they read as "not buyable
   * now" instead of vanishing into the dark backdrop.
   */
  private restyleCells(): void {
    for (let i = 0; i < this.cells.length; i++) {
      const cell = this.cells[i];
      const remaining = this.qtys[i] ?? 0;
      const affordable = globalScene.money >= (this.options[i]?.cost ?? 0);
      const buyable = affordable && remaining > 0;
      const lit = i === this.cursor || buyable;
      cell.icon.setAlpha(lit ? 1 : 0.35);
      // Full colour on a lit slot: drop any greying tint the modifier type
      // carries for its "unusable" state elsewhere in the UI.
      const tint = this.options[i]?.type?.iconTint;
      if (lit || tint == null) {
        cell.icon.clearTint();
      } else {
        cell.icon.setTint(tint);
      }
      cell.price.setAlpha(lit ? 1 : 0.4);
      cell.qty.setText(remaining > 0 ? `x${remaining}` : "SOLD");
      cell.qty.setAlpha(remaining > 0 && lit ? 1 : 0.55);
    }
  }

  /** Called by SelectModifierPhase.applyModifier after a purchase. */
  updateCostText(): void {
    this.refresh();
  }

  processInput(button: Button): boolean {
    const count = this.cells.length;
    let moved = false;

    switch (button) {
      case Button.ACTION:
        if (count > 0 && this.cursor < count && this.onSelect) {
          this.onSelect(this.cursor);
        }
        return true;
      case Button.CANCEL:
        if (this.onSelect) {
          this.onSelect(-1);
        }
        return true;
      case Button.STATS:
        if (globalScene.getPlayerParty().length > 0) {
          globalScene.ui.playSelect();
          this.hideForOverlay();
          void globalScene.ui.setModeWithoutClear(UiMode.PARTY, PartyUiMode.CHECK, -1, () => {
            void globalScene.ui.revertMode().then(() => {
              this.show([]);
            });
          });
          return true;
        }
        return false;
      case Button.UP:
        if (this.cursor - GRID_COLS >= 0) {
          moved = this.setCursor(this.cursor - GRID_COLS);
        }
        break;
      case Button.DOWN:
        if (this.cursor + GRID_COLS < count) {
          moved = this.setCursor(this.cursor + GRID_COLS);
        }
        break;
      case Button.LEFT:
        if (this.cursor % GRID_COLS > 0) {
          moved = this.setCursor(this.cursor - 1);
        }
        break;
      case Button.RIGHT:
        if (this.cursor % GRID_COLS < GRID_COLS - 1 && this.cursor + 1 < count) {
          moved = this.setCursor(this.cursor + 1);
        }
        break;
    }

    if (moved) {
      globalScene.ui.playSelect();
    }
    return moved;
  }

  /**
   * Hide the full-screen shop WITHOUT tearing it down, so a menu overlaid via
   * setModeWithoutClear (the party target-picker the buy flow opens for a held
   * item) renders ON TOP instead of behind this opaque overlay - which read as
   * a freeze. Restored by show() / openBiomeShop() when the shop regains focus.
   */
  hideForOverlay(): void {
    this.shopContainer.setVisible(false);
    this.cursorObj.setVisible(false);
    this.active = false;
  }

  clear(): void {
    super.clear();
    this.moodyMarketText.setVisible(false);
    this.shopContainer.setVisible(false);
    this.cursorObj.setVisible(false);
    for (const cell of this.cells) {
      cell.icon.destroy();
      cell.price.destroy();
      cell.qty.destroy();
    }
    this.cells = [];
    this.options = [];
    this.qtys = [];
    this.onSelect = null;
  }
}
