import { globalScene } from "#app/global-scene";
import { allAbilities, allMoves } from "#data/data-lists";
import {
  type ErFusionBuild,
  FUSION_GRADE_LETTERS,
  FUSION_PARTS,
  type FusionItemKind,
  type FusionPair,
  type FusionPart,
  fusionAbilityChoices,
  fusionGradeCost,
  fusionInnateKeepCount,
  fusionTypeCandidates,
  fusionTypeKeepCount,
  makeFusionHalf,
  resolveFusionStats,
  validateFusionBuild,
} from "#data/elite-redux/fusion-builder";
import { type BuilderEvent, type BuilderKey, FusionBuilderSession } from "#data/elite-redux/fusion-builder-session";
import { Button } from "#enums/buttons";
import type { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { getShortenedStatKey, PERMANENT_STATS } from "#enums/stat";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import { addTextObject, getTextStyleOptions } from "#ui/text";
import { UiHandler } from "#ui/ui-handler";
import { addWindow } from "#ui/ui-theme";
import i18next from "i18next";

/** What the opener passes to `setMode(UiMode.FUSION_BUILDER, launch)`. */
export interface FusionBuilderLaunch {
  base: PlayerPokemon;
  partner: PlayerPokemon;
  item: FusionItemKind;
  itemName: string;
  /** Points to spend; leave out for the item's own budget. */
  budget?: number;
  /** The player confirmed: fuse with this build. */
  onConfirm: (build: ErFusionBuild, swapped: boolean) => void;
  /** The player backed out (B): back to the party screen, nothing spent. */
  onCancel: () => void;
}

const ITEM_NAMES: Record<FusionItemKind, string> = {
  scrap: "Scrap Splicer",
  dna: "DNA Splicer",
  machine: "Splicer Machine",
};
const PART_LABELS: Record<FusionPart, string> = {
  innates: "Innates",
  types: "Types",
  stats: "Stats",
  moves: "Moves",
  ability: "Ability",
};

const typeName = (t: PokemonType): string => PokemonType[t].charAt(0) + PokemonType[t].slice(1).toLowerCase();

function halfOfMon(mon: PlayerPokemon) {
  return makeFusionHalf(
    mon.getSpeciesForm(true),
    mon.species,
    mon.formIndex,
    mon.abilityIndex,
    mon.customPokemonData.types,
  );
}

/** Grade D move candidates of a partner: its known moves, level-up moves up to its level, and its TMs. */
function partnerMoveCandidates(partner: PlayerPokemon): { known: MoveId[]; pool: MoveId[] } {
  const known = partner.getMoveset(true).map(m => m.getMove().id);
  const levelUp = partner.getLevelMoves(1, true, false, true).map(lm => lm[1]);
  const pool = [...new Set([...known, ...levelUp, ...partner.compatibleTms])].filter(m => !!m && !!allMoves[m]);
  return { known, pool };
}

const allowed = (id: number) => !allAbilities[id]?.hasAttr("NoFusionAbilityAbAttr");
const fusionPairOf = (b: PlayerPokemon, p: PlayerPokemon): FusionPair => ({
  base: halfOfMon(b),
  partner: halfOfMon(p),
  allowed,
});

/** Co-op receipt check: is `build` legal for this pair and budget? (The move pool is not checked: clients may differ on TMs.) */
export function isValidFusionBuild(
  base: PlayerPokemon,
  partner: PlayerPokemon,
  build: ErFusionBuild,
  budget: number,
): boolean {
  return validateFusionBuild(fusionPairOf(base, partner), build, budget).valid;
}

/** Both orientations (as locked, swapped) for the session. */
export function buildFusionBuilderSession(
  base: PlayerPokemon,
  partner: PlayerPokemon,
  item: FusionItemKind,
  budget?: number,
) {
  const side = (b: PlayerPokemon, p: PlayerPokemon) => {
    const pair = fusionPairOf(b, p);
    const { known, pool } = partnerMoveCandidates(p);
    return { pair, knownMoves: known, movePool: pool };
  };
  return new FusionBuilderSession([side(base, partner), side(partner, base)], item, budget);
}

interface FusionBuilderPools {
  rect: Phaser.GameObjects.Graphics[];
  win: Phaser.GameObjects.NineSlice[];
}

const KEY_FOR_BUTTON: Partial<Record<Button, BuilderKey>> = {
  [Button.UP]: "UP",
  [Button.DOWN]: "DOWN",
  [Button.LEFT]: "LEFT",
  [Button.RIGHT]: "RIGHT",
  [Button.ACTION]: "ACTION",
  [Button.SUBMIT]: "ACTION",
  [Button.CANCEL]: "CANCEL",
  [Button.CYCLE_SHINY]: "SWAP",
  [Button.CYCLE_TERA]: "RESET",
  [Button.MENU]: "START",
  [Button.STATS]: "MOVES",
};

/**
 * ER Fusion Builder screen. All rules live in {@linkcode FusionBuilderSession};
 * this class only draws it and forwards buttons. Pickers and the confirm box are sub-states of this one
 * handler (no mode switches), so the mode stack cannot desync.
 */
export class FusionBuilderUiHandler extends UiHandler {
  private container!: Phaser.GameObjects.Container;
  private dynamic!: Phaser.GameObjects.Container;
  private launch: FusionBuilderLaunch | null = null;
  private session: FusionBuilderSession | null = null;
  /** Yes/No confirm box; `null` when closed. cursor 0 = Yes. */
  private confirm: { message: string; cursor: number; leave?: boolean } | null = null;
  private pool: FusionBuilderPools = { rect: [], win: [] };
  private nextSlot = { rect: 0, win: 0 };
  /**
   * Texts keyed by position (plus an occurrence count for the same spot), so a conditional text such as the
   * row cursor does not shift every later text into another object: a changed string re-draws and re-uploads
   * that Text's canvas, which is the cost this pool exists to avoid.
   */
  private readonly texts = new Map<string, Phaser.GameObjects.Text>();
  private readonly textSpotUses = new Map<string, number>();
  /** Objects drawn this render, in draw order. */
  private readonly used: Phaser.GameObjects.GameObject[] = [];
  private flash = 0;
  private errorText: string | null = null;

  constructor() {
    super(UiMode.FUSION_BUILDER);
  }

  setup(): void {
    const sc = globalScene.scaledCanvas;
    this.container = globalScene.add.container(0, -sc.height);
    this.container.setVisible(false);
    this.getUi().add(this.container);
    this.dynamic = globalScene.add.container(0, 0);
    this.container.add(this.dynamic);
  }

  show(args: any[]): boolean {
    super.show(args);
    this.launch = args[0] as FusionBuilderLaunch;
    this.session = buildFusionBuilderSession(
      this.launch.base,
      this.launch.partner,
      this.launch.item,
      this.launch.budget,
    );
    this.confirm = null;
    this.flash = 0;
    this.errorText = null;
    this.container.setVisible(true);
    this.render();
    return true;
  }

  clear(): void {
    super.clear();
    this.container.setVisible(false);
    this.dynamic.removeAll(true);
    this.pool = { rect: [], win: [] };
    this.texts.clear();
    this.used.length = 0;
    this.launch = null;
    this.session = null;
    this.confirm = null;
    this.errorText = null;
  }

  /**
   * Hide the builder before handing off. The openers reach the next screen with setModeWithoutClear
   * (reward party surface), which never clears this handler, so it stayed drawn on top.
   */
  private leave(next: (launch: FusionBuilderLaunch) => void): void {
    const launch = this.launch!;
    this.clear();
    next(launch);
  }

  /** Test hook: the live session. */
  getSession(): FusionBuilderSession | null {
    return this.session;
  }

  processInput(button: Button): boolean {
    const session = this.session;
    const launch = this.launch;
    if (!session || !launch) {
      return false;
    }
    if (this.confirm) {
      return this.processConfirm(button);
    }
    const key = KEY_FOR_BUTTON[button];
    if (!key) {
      return false;
    }
    const event = session.press(key);
    return this.handleEvent(event);
  }

  private handleEvent(event: BuilderEvent): boolean {
    const ui = this.getUi();
    switch (event.type) {
      case "none":
        return false;
      case "error":
        if (event.flashPoints) {
          this.flash = 1;
        }
        this.errorText = event.reason ?? null;
        if (event.reason) {
          console.warn(`[fusion-builder] rejected: ${event.reason}`);
        }
        ui.playError();
        this.render();
        return false;
      case "exit": {
        this.errorText = null;
        ui.playSelect();
        const s = this.session!;
        if (s.spent > 0 || s.swapped) {
          // B used to drop a finished build with no warning.
          this.confirm = { message: "Leave without fusing?", cursor: 1, leave: true };
          this.render();
          return true;
        }
        this.leave(l => l.onCancel());
        return true;
      }
      case "askFuse": {
        this.errorText = null;
        const s = this.session!;
        const base = this.launchNames();
        this.confirm = {
          message:
            event.unused > 0
              ? `${event.unused} point${event.unused === 1 ? "" : "s"} unused. Fuse anyway?`
              : `Fuse ${base[0]} and ${base[1]}?`,
          cursor: 0,
        };
        void s;
        ui.playSelect();
        this.render();
        return true;
      }
      case "move":
      case "changed":
      case "pickerOpened":
      case "pickerClosed":
      case "movesView":
      case "swap":
      case "reset":
        this.errorText = null;
        ui.playSelect();
        this.render();
        return true;
    }
  }

  private processConfirm(button: Button): boolean {
    const ui = this.getUi();
    const confirm = this.confirm!;
    if (button === Button.LEFT || button === Button.RIGHT || button === Button.UP || button === Button.DOWN) {
      confirm.cursor = confirm.cursor === 0 ? 1 : 0;
      this.render();
      return true;
    }
    if (button === Button.CANCEL) {
      this.confirm = null;
      this.render();
      return true;
    }
    if (button === Button.ACTION || button === Button.SUBMIT) {
      if (confirm.cursor === 0 && confirm.leave) {
        ui.playSelect();
        this.leave(l => l.onCancel());
      } else if (confirm.cursor === 0) {
        ui.playSelect();
        const build = this.session!.currentBuild();
        const swapped = this.session!.swapped;
        this.leave(l => l.onConfirm(build, swapped));
      } else {
        this.confirm = null;
        this.render();
      }
      return true;
    }
    return false;
  }

  private launchNames(): [string, string] {
    const s = this.session!;
    const { base, partner } = this.launch!;
    const [a, b] = s.swapped ? [partner, base] : [base, partner];
    return [a.getName(), b.getName()];
  }

  // ---- drawing ----
  /**
   * Draw helpers reuse display objects (Graphics and windows from a per-kind pool taken in call order, Texts by
   * position) instead of destroying and recreating them: a new Text allocates a canvas and a GPU texture,
   * which hitched phones.
   */
  private take<K extends keyof FusionBuilderPools>(kind: K, make: () => FusionBuilderPools[K][number]) {
    let o = this.pool[kind][this.nextSlot[kind]++] as FusionBuilderPools[K][number] | undefined;
    if (!o) {
      o = make();
      (this.pool[kind] as unknown[]).push(o);
      this.dynamic.add(o);
    }
    o.setVisible(true);
    this.used.push(o);
    return o;
  }

  private text(x: number, y: number, content: string, size = "56px", color?: string, wrap: number | null = null) {
    const spot = `${x}|${y}`;
    const n = this.textSpotUses.get(spot) ?? 0;
    this.textSpotUses.set(spot, n + 1);
    const key = `${spot}|${n}`;
    let t = this.texts.get(key);
    if (!t) {
      t = addTextObject(x, y, content, TextStyle.WINDOW, { fontSize: size }).setOrigin(0, 0);
      this.texts.set(key, t);
      this.dynamic.add(t);
    }
    t.setVisible(true);
    this.used.push(t);
    const o = getTextStyleOptions(TextStyle.WINDOW, { fontSize: size, ...(color ? { color } : {}) });
    if (t.style.fontSize !== size) {
      // The shadow offset scales with the font size (see getTextStyleOptions).
      t.setFontSize(size).setShadow(o.shadowXpos, o.shadowYpos, o.shadowColor);
    }
    if (t.style.color !== o.styleOptions.color) {
      t.setColor(o.styleOptions.color as string);
    }
    if (t.style.wordWrapWidth !== wrap) {
      t.setWordWrapWidth(wrap);
    }
    return t.setPosition(x, y).setText(content).setAlpha(1);
  }

  private rect(x: number, y: number, w: number, h: number, fill: number, alpha = 1, stroke?: number) {
    const g = this.take("rect", () => globalScene.add.graphics()).clear();
    g.fillStyle(fill, alpha).fillRect(x, y, w, h);
    if (stroke !== undefined) {
      g.lineStyle(1, stroke, 1).strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
    return g;
  }

  private window(x: number, y: number, w: number, h: number) {
    return this.take("win", () => addWindow(x, y, w, h))
      .setPosition(x, y)
      .setSize(w, h);
  }

  private abilityName(id: number): string {
    return allAbilities[id]?.name ?? "None";
  }

  /** Redraw everything from the session. The screen is small (320x180), so a full redraw per key is cheap. */
  private render(): void {
    const s = this.session;
    if (!s) {
      return;
    }
    this.nextSlot = { rect: 0, win: 0 };
    this.textSpotUses.clear();
    this.used.length = 0;
    const names = this.launchNames();

    // Top bar
    this.window(0, 0, 320, 18);
    this.text(6, 4, "Fusion Builder", "60px");
    this.text(112, 4, `${ITEM_NAMES[s.item]}: ${names[0]} + ${names[1]}`, "48px");
    const pointsColor = s.over ? "#f87878" : undefined;
    this.text(
      236,
      3,
      `Points ${s.spent}/${s.budget}${s.over ? ` (${s.spent - s.budget} over)` : s.spent < s.budget ? ` (${s.budget - s.spent} left)` : ""}`,
      "52px",
      this.flash ? "#f8d038" : pointsColor,
    );
    for (let i = 0; i < s.budget; i++) {
      const lit = i < s.spent;
      this.rect(236 + i * 5, 12, 4, 5, lit ? (s.over ? 0xf87878 : 0x78c850) : 0x404040, 1);
    }
    this.flash = 0;

    // Left panel: the five rows
    this.window(0, 18, 172, 148);
    const offered = s.offered;
    FUSION_PARTS.forEach((part, row) => {
      const y = 22 + row * 28;
      const g = s.grades[row];
      this.text(10, y + 2, PART_LABELS[part], "56px");
      if (s.cursorRow === row && !s.picker) {
        this.text(2, y + 2, ">", "56px");
      }
      for (let k = 0; k < 6; k++) {
        const grade = 5 - k; // F first
        const x = 60 + k * 18;
        const isOffered = offered[part][grade];
        const chosen = grade === g;
        this.rect(x, y, 16, 14, chosen ? 0x68a0e8 : 0x202020, isOffered ? 1 : 0.35, 0xf8f8f8);
        const letter = this.text(x + 5, y + 3, FUSION_GRADE_LETTERS[grade], "46px");
        letter.setAlpha(isOffered ? 1 : 0.35);
        if (s.cursorRow === row && !s.picker) {
          this.text(x + 6, y + 15, String(fusionGradeCost(grade)), "36px");
        }
      }
      this.text(10, y + 16, this.rowSummary(part), "40px");
      this.text(39, y + 5, `${fusionGradeCost(g)}pt`, "40px");
    });

    // Right panel: preview / moves view / picker
    this.window(172, 18, 148, 148);
    if (s.picker) {
      this.drawPicker();
    } else if (s.movesView) {
      this.drawMovesView();
    } else {
      this.drawPreview();
    }

    // Bottom bar
    this.window(0, 166, 320, 14);
    this.text(
      6,
      168,
      this.errorText ? `Cannot fuse: ${this.errorText}` : this.controlsHint(),
      "38px",
      this.errorText ? "#f87878" : undefined,
    );

    if (this.confirm) {
      this.window(60, 70, 200, 44);
      this.text(70, 78, this.confirm.message, "52px");
      this.text(100, 98, `${this.confirm.cursor === 0 ? ">" : " "} Yes`, "52px");
      this.text(170, 98, `${this.confirm.cursor === 1 ? ">" : " "} No`, "52px");
    }

    // Restore the draw order of a fresh build (pools are per kind), and hide what this frame did not use.
    for (const o of this.used) {
      this.dynamic.bringToTop(o);
    }
    for (const kind of ["rect", "win"] as const) {
      for (const o of this.pool[kind].slice(this.nextSlot[kind])) {
        o.setVisible(false);
      }
    }
    const drawn = new Set(this.used);
    for (const t of this.texts.values()) {
      if (!drawn.has(t)) {
        t.setVisible(false);
      }
    }
  }

  /**
   * Key names for the last-used device: on keyboard the pad names were wrong (Y swaps, Start is M).
   * shortcut: keyboard text uses the default bindings, not remaps; read the remap table if players rebind.
   */
  private controlsHint(): string {
    switch (globalScene.inputMethod) {
      case "gamepad":
        return "D-pad Grade  A Pick  R Swap  Y Reset  Select Moves  Start Fuse  B Back";
      case "touch":
        // Labels match the on-screen buttons (R = swap, V = reset, C = moves, Menu = fuse).
        return "D-pad Grade  A Pick  R Swap  V Reset  C Moves  Menu Fuse  B Back";
      default:
        return "Arrows Grade  Space Pick  R Swap  V Reset  C Moves  M/Esc Fuse  X Back";
    }
  }

  private rowSummary(part: FusionPart): string {
    const s = this.session!;
    const p = s.preview();
    switch (part) {
      case "innates":
        return `Keep ${p.innateIds.length} of ${s.innateCandidates().length + (s.preview().abilityId ? 0 : 0)} innates`;
      case "types":
        return p.doubled === null ? p.types.map(typeName).join(" / ") : `${typeName(p.doubled)} x2`;
      case "stats":
        return `Stats: ${["best", "mostly best", "average", "mostly lower", "nearly lowest", "lowest"][s.grades[2]]}`;
      case "moves":
        return [
          "Moves: both + eggs",
          "Moves: both",
          "Moves: base + level-up",
          `Moves: ${s.build_moves().length} of 4 picked`,
          "Moves: base's own",
          "Moves: base's own",
        ][s.grades[3]];
      case "ability":
        return `Ability: ${this.abilityName(p.abilityId)}`;
    }
  }

  /** Rule text and optional count for each grade A..F of a row (the ladder panel, mockup style 3). */
  private gradeLadder(part: FusionPart): { rule: string; count?: string }[] {
    const s = this.session!;
    const { pair } = s;
    switch (part) {
      case "innates": {
        const m = s.innateCandidates().length;
        return [0, 1, 2, 3, 4, 5].map(g => ({ rule: `Keep ${fusionInnateKeepCount(g, m)} of ${m}` }));
      }
      case "types": {
        const n = fusionTypeCandidates(pair).length;
        return [0, 1, 2, 3, 4, 5].map(g => ({
          rule: g === 0 ? `All ${n}, or one doubled` : `Keep ${fusionTypeKeepCount(g, n)} of ${n}`,
        }));
      }
      case "stats": {
        const rules = [
          "Higher of each stat",
          "75% toward higher",
          "Halfway between",
          "25% toward higher",
          "12.5% toward higher",
          "Lower of each stat",
        ];
        return rules.map((rule, g) => ({
          rule,
          count: String(resolveFusionStats(g, pair.base.baseStats, pair.partner.baseStats).reduce((a, b) => a + b, 0)),
        }));
      }
      case "moves":
        return [
          "Both, any level, TMs, eggs",
          "Both up to now, TMs",
          "Base + partner up to now",
          "Base + 4 picked moves",
          "Same as F",
          "Base mon's own",
        ].map(rule => ({ rule }));
      case "ability": {
        const rules = [
          "Any, hidden included",
          "Any normal ability",
          "Base's normal + partner's",
          "Either mon's current",
          "Same as F",
          "Base mon's own",
        ];
        return rules.map((rule, g) => ({ rule, count: String(g >= 4 ? 1 : fusionAbilityChoices(pair, g).length) }));
      }
    }
  }

  private drawPreview(): void {
    const s = this.session!;
    const p = s.preview();
    const part = FUSION_PARTS[s.cursorRow];
    const offered = s.offered[part];
    const countHead = part === "stats" ? "Total" : part === "ability" ? "Picks" : "";
    this.text(178, 21, `${PART_LABELS[part]} grades`, "46px");
    if (countHead) {
      this.text(296, 22, countHead, "38px");
    }
    const ladder = this.gradeLadder(part);
    [5, 4, 3, 2, 1, 0].forEach((grade, i) => {
      const row = ladder[grade]; // F on top, matching the boxes' left-to-right order
      const y = 31 + i * 9;
      const chosen = s.grades[s.cursorRow] === grade;
      const color = chosen ? "#9cc4f5" : undefined;
      const parts = [
        this.text(178, y, chosen ? ">" : "", "40px", color),
        this.text(184, y, FUSION_GRADE_LETTERS[grade], "40px", color),
        this.text(192, y, `${fusionGradeCost(grade)}pt`, "40px", color),
        this.text(210, y, row.rule, "40px", color),
        this.text(300, y, row.count ?? "", "40px", color),
      ];
      if (!offered[grade]) {
        parts.forEach(t => t.setAlpha(0.35));
      }
    });
    this.rect(178, 86, 136, 1, 0x6d6380, 1);

    // Compact result under the ladder
    this.text(178, 88, p.doubled === null ? p.types.map(typeName).join(" / ") : `${typeName(p.doubled)} x2`, "42px");
    const base = s.pair.base.baseStats;
    PERMANENT_STATS.forEach((stat, i) => {
      const x = 178 + (i % 3) * 46;
      const y = 97 + Math.floor(i / 3) * 8;
      const value = p.stats[i];
      const color = value > base[i] ? "#78c850" : value < base[i] ? "#f87878" : undefined;
      this.text(x, y, `${i18next.t(getShortenedStatKey(stat))} ${value}`, "38px", color);
    });
    this.text(178, 114, `Ability: ${this.abilityName(p.abilityId)}`, "40px");
    p.innateIds.forEach((id, i) => {
      const col = i < 3 ? 0 : 1;
      this.text(178 + col * 70, 124 + (i % 3) * 9, this.abilityName(id), "38px");
    });
  }

  private drawMovesView(): void {
    const s = this.session!;
    this.text(178, 22, "Moves", "52px");
    const g = s.grades[3];
    const lines = [
      ["Level-up: both, any level", "TMs: both", "Egg moves: both"],
      ["Level-up: both", "TMs: both", "Egg moves: base only"],
      ["Level-up: base + partner (now)", "TMs: base only", "Egg moves: base only"],
      ["Level-up: base only", "TMs: base only", `Learn now: ${s.build_moves().length} of 4 picked`],
      ["Base mon's own moves"],
      ["Base mon's own moves"],
    ][g];
    lines.forEach((l, i) => this.text(178, 34 + i * 10, l, "44px"));
    if (g === 3) {
      s.build_moves().forEach((m, i) => this.text(178, 70 + i * 10, allMoves[m]?.name ?? String(m), "44px"));
    }
  }

  private drawPicker(): void {
    const s = this.session!;
    const picker = s.picker!;
    const entries = s.pickerEntries();
    const header =
      picker.part === "innates"
        ? s.innateCandidates().length <= s.innateWant()
          ? `All ${s.innateCandidates().length} innates kept`
          : `Pick ${s.innateWant()} innates (${Math.max(0, s.innateWant() - s.currentBuild().innates.length)} left)`
        : picker.part === "types"
          ? s.grades[1] === 0
            ? "All types, or doubled"
            : `Keep ${s.typeWant()} type${s.typeWant() === 1 ? "" : "s"}`
          : picker.part === "moves"
            ? "Pick up to 4 moves"
            : "Pick an ability";
    this.text(178, 22, header, "46px");
    const rows = 10;
    const top = Math.max(0, Math.min(picker.cursor - Math.floor(rows / 2), entries.length - rows));
    entries.slice(top, top + rows).forEach((e, i) => {
      const y = 34 + i * 12;
      const idx = top + i;
      if (idx === picker.cursor) {
        this.text(174, y, ">", "46px");
      }
      this.rect(182, y + 1, 7, 7, e.checked ? 0xf8f8f8 : 0x202020, 1, 0xf8f8f8);
      this.text(193, y, this.entryLabel(picker.part, e), "42px");
    });
    // Description of the highlighted row
    const cur = entries[picker.cursor];
    const desc = cur ? this.entryDescription(picker.part, cur) : "";
    if (desc) {
      this.window(0, 120, 172, 46);
      this.text(6, 124, desc.slice(0, 120), "38px", undefined, 1000);
    }
  }

  private entryLabel(part: FusionPart, e: { key: string; label: string; type?: PokemonType }): string {
    if (e.type !== undefined) {
      return e.label ? `${e.label}: ${typeName(e.type)}` : typeName(e.type);
    }
    if (part === "moves") {
      return allMoves[Number(e.key.slice(1))]?.name ?? e.label;
    }
    return e.key === "all" ? e.label : this.abilityName(Number(e.label));
  }

  private entryDescription(part: FusionPart, e: { key: string; label: string }): string {
    if (part === "moves") {
      const m = allMoves[Number(e.key.slice(1))];
      return m ? `${m.name}  Pow ${m.power} Acc ${m.accuracy} PP ${m.pp}` : "";
    }
    if (part === "innates" || part === "ability") {
      return allAbilities[Number(e.label)]?.description ?? "";
    }
    return "";
  }
}
