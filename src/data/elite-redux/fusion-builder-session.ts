import {
  defaultFusionBuild,
  type ErFusionBuild,
  FUSION_BUDGETS,
  FUSION_GRADE_A,
  FUSION_GRADE_F,
  FUSION_GRADE_LETTERS,
  FUSION_PARTS,
  type FusionItemKind,
  type FusionPair,
  type FusionPart,
  type FusionRef,
  fusionAbilityChoices,
  fusionGradeCost,
  fusionInnateCandidates,
  fusionInnateKeepCount,
  fusionNearestOffered,
  fusionOfferedGrades,
  fusionSpent,
  fusionTypeCandidates,
  fusionTypeKeepCount,
  resolveFusionAbility,
  resolveFusionInnates,
  resolveFusionStats,
  resolveFusionTypes,
  validateFusionBuild,
} from "#data/elite-redux/fusion-builder";
import { AbilityId } from "#enums/ability-id";
import type { MoveId } from "#enums/move-id";
import type { PokemonType } from "#enums/pokemon-type";

/**
 * Fusion Builder screen logic with no Phaser in it, so every rule of the screen is unit-testable:
 * grade rows, picker overlays, budget, swap, reset, confirm. The UI handler only renders this and
 * forwards buttons.
 */

export type BuilderKey = "UP" | "DOWN" | "LEFT" | "RIGHT" | "ACTION" | "CANCEL" | "SWAP" | "RESET" | "START" | "MOVES";

/** What the UI should do after a key. `error` = play the error sound. */
export type BuilderEvent =
  | { type: "none" }
  | { type: "error"; flashPoints?: boolean; reason?: string }
  | { type: "move" }
  | { type: "changed" }
  | { type: "swap" }
  | { type: "reset" }
  | { type: "pickerOpened" }
  | { type: "pickerClosed" }
  | { type: "movesView"; on: boolean }
  /** Start pressed with a valid build: show the confirm box. `unused` = points left over. */
  | { type: "askFuse"; unused: number }
  /** B on the builder: back to the party screen, nothing spent. */
  | { type: "exit" };

export interface PickerEntry {
  key: string;
  label: string;
  checked: boolean;
  /** Type chips for type rows. */
  type?: PokemonType;
  hidden?: boolean;
}

export interface BuilderSideInput {
  pair: FusionPair;
  /** The partner's four known moves (grade D default picks). */
  knownMoves: readonly MoveId[];
  /** Legal grade D picks: partner's known moves, level-up moves up to the current level, TMs. */
  movePool: readonly MoveId[];
}

const MAX_MOVE_PICKS = 4;
const sameRef = (a: FusionRef, b: FusionRef) => a[0] === b[0] && a[1] === b[1];

export class FusionBuilderSession {
  public readonly budget: number;
  /** false = the pair as locked in the party screen; true = base and partner swapped. */
  public swapped = false;
  public cursorRow = 0;
  public picker: { part: FusionPart; cursor: number } | null = null;
  public movesView = false;
  private build: ErFusionBuild;

  /** `sides[0]` = as locked in the party, `sides[1]` = swapped. */
  constructor(
    private readonly sides: readonly [BuilderSideInput, BuilderSideInput],
    public readonly item: FusionItemKind,
    /** Points to spend; defaults to the item's own budget (an event-only mode could pass a money-scaled one, max 12). */
    budget: number = FUSION_BUDGETS[item],
  ) {
    this.budget = budget;
    this.build = this.freshBuild([5, 5, 5, 5, 5]);
  }

  get side(): BuilderSideInput {
    return this.sides[this.swapped ? 1 : 0];
  }
  get pair(): FusionPair {
    return this.side.pair;
  }
  get grades(): readonly number[] {
    return this.build.grades;
  }
  get spent(): number {
    return fusionSpent(this.build.grades);
  }
  get over(): boolean {
    return this.spent > this.budget;
  }
  get offered() {
    return fusionOfferedGrades(this.pair);
  }
  /** A copy of the current build. */
  currentBuild(): ErFusionBuild {
    return structuredClone(this.build);
  }
  /** Grade D move picks (tests and the Moves view). */
  build_moves(): MoveId[] {
    return [...this.build.moves];
  }
  validation() {
    return validateFusionBuild(this.pair, this.build, this.budget, this.side.movePool);
  }

  // ---- building ----
  private freshBuild(grades: [number, number, number, number, number]): ErFusionBuild {
    return defaultFusionBuild(this.pair, { item: this.item, grades, partnerKnownMoves: this.side.knownMoves });
  }

  /** Set a part's grade and give that part its default picks (other parts keep theirs). */
  private setGrade(part: FusionPart, grade: number): void {
    const idx = FUSION_PARTS.indexOf(part);
    const grades = [...this.build.grades] as ErFusionBuild["grades"];
    grades[idx] = grade;
    const fresh = this.freshBuild(grades);
    this.build.grades = grades;
    if (part === "innates") {
      this.build.innates = fresh.innates;
    } else if (part === "types") {
      this.build.types = fresh.types;
      this.build.doubled = null;
    } else if (part === "moves") {
      this.build.moves = fresh.moves;
    } else if (part === "ability") {
      this.build.ability = fresh.ability;
    }
    this.normalizeInnates();
  }

  /** Keep the innate picks legal after the ability or grade changed: right count, no chosen ability, no stale refs. */
  private normalizeInnates(): void {
    const abilityId = this.abilityId();
    const cands = fusionInnateCandidates(this.pair).filter(c => c.id !== abilityId);
    const want = fusionInnateKeepCount(this.build.grades[0], cands.length);
    const kept = this.build.innates.filter(r => cands.some(c => sameRef(c.ref, r)));
    for (const c of cands) {
      if (kept.length >= want) {
        break;
      }
      if (!kept.some(r => sameRef(r, c.ref))) {
        kept.push(c.ref);
      }
    }
    this.build.innates = kept.slice(0, want);
  }

  private abilityId(): AbilityId {
    const picked = resolveFusionAbility(this.pair, this.build);
    if (picked != null) {
      return picked;
    }
    const base = this.pair.base;
    return base.abilities[base.abilityIndex] ?? AbilityId.NONE;
  }

  // ---- queries for the UI ----
  /** Innates that are legal picks now (the chosen ability cannot also be an innate). */
  innateCandidates() {
    const abilityId = this.abilityId();
    return fusionInnateCandidates(this.pair).filter(c => c.id !== abilityId);
  }
  innateWant(): number {
    return fusionInnateKeepCount(this.build.grades[0], this.innateCandidates().length);
  }
  typeWant(): number {
    return fusionTypeKeepCount(this.build.grades[1], fusionTypeCandidates(this.pair).length);
  }
  preview() {
    const { pair } = this;
    const stats = resolveFusionStats(this.build.grades[2], pair.base.baseStats, pair.partner.baseStats);
    const typing = resolveFusionTypes(pair, this.build);
    return {
      stats,
      types: typing.types,
      doubled: typing.doubled,
      abilityId: this.abilityId(),
      innateIds: resolveFusionInnates(pair, this.build),
    };
  }
  gradeLetter(part: FusionPart): string {
    return FUSION_GRADE_LETTERS[this.build.grades[FUSION_PARTS.indexOf(part)]];
  }

  /** Entries of the open picker (or of `part`'s picker), in screen order. */
  pickerEntries(part: FusionPart = this.picker!.part): PickerEntry[] {
    const { pair } = this;
    if (part === "innates") {
      return this.innateCandidates().map(c => ({
        key: `i${c.ref[0]}.${c.ref[1]}`,
        label: String(c.id),
        checked: this.build.innates.some(r => sameRef(r, c.ref)),
      }));
    }
    if (part === "types") {
      const cands = fusionTypeCandidates(pair);
      if (this.build.grades[1] === FUSION_GRADE_A) {
        return [
          { key: "all", label: "All types", checked: !this.build.doubled },
          ...cands.map(c => ({
            key: `d${c.ref[0]}.${c.ref[1]}`,
            label: "Doubled",
            type: c.type,
            checked: !!this.build.doubled && sameRef(this.build.doubled, c.ref),
          })),
        ];
      }
      return cands.map(c => ({
        key: `t${c.ref[0]}.${c.ref[1]}`,
        label: "",
        type: c.type,
        checked: !!this.build.types?.some(r => sameRef(r, c.ref)),
      }));
    }
    if (part === "moves") {
      return this.side.movePool.map(m => ({ key: `m${m}`, label: String(m), checked: this.build.moves.includes(m) }));
    }
    if (part === "ability") {
      const cur = this.build.ability;
      const base = pair.base;
      return fusionAbilityChoices(pair, this.build.grades[4]).map(c => ({
        key: `a${c.ref[0]}.${c.ref[1]}`,
        label: String(c.id),
        checked: cur ? sameRef(cur, c.ref) : c.ref[0] === 0 && c.ref[1] === base.abilityIndex && !cur, // null = the base's own
      }));
    }
    return [];
  }

  /** Does `part` have anything to pick at its current grade? */
  hasPicker(part: FusionPart): boolean {
    const g = this.build.grades[FUSION_PARTS.indexOf(part)];
    switch (part) {
      case "innates":
        // Opens even when every innate is kept, as a read-only list so the descriptions can be read.
        return this.innateCandidates().length > 0;
      case "types":
        return g === FUSION_GRADE_A || fusionTypeCandidates(this.pair).length > this.typeWant();
      case "moves":
        return g === 3 && this.side.movePool.length > 0;
      case "ability":
        return g < 4 && fusionAbilityChoices(this.pair, g).length > 1;
      default:
        return false;
    }
  }

  // ---- input ----
  press(key: BuilderKey): BuilderEvent {
    if (this.picker) {
      return this.pressInPicker(key);
    }
    switch (key) {
      case "UP":
      case "DOWN": {
        const d = key === "UP" ? -1 : 1;
        this.cursorRow = (this.cursorRow + d + FUSION_PARTS.length) % FUSION_PARTS.length;
        return { type: "move" };
      }
      case "LEFT":
      case "RIGHT":
        return this.changeGrade(key === "RIGHT" ? 1 : -1);
      case "ACTION": {
        const part = FUSION_PARTS[this.cursorRow];
        if (!this.hasPicker(part)) {
          return { type: "error" };
        }
        this.picker = { part, cursor: 0 };
        return { type: "pickerOpened" };
      }
      case "CANCEL":
        return { type: "exit" };
      case "SWAP":
        return this.swap();
      case "RESET":
        this.reset();
        return { type: "reset" };
      case "MOVES":
        this.movesView = !this.movesView;
        return { type: "movesView", on: this.movesView };
      case "START": {
        if (this.over) {
          return {
            type: "error",
            flashPoints: true,
            reason: `Cannot fuse: Over budget by ${this.spent - this.budget} pt`,
          };
        }
        const v = this.validation();
        if (!v.valid) {
          return { type: "error", reason: `Cannot fuse: ${v.errors[0] ?? "Build is incomplete"}` };
        }
        return { type: "askFuse", unused: this.budget - this.spent };
      }
    }
  }

  /** `dir` +1 = more points (towards A), -1 = fewer. Skips greyed grades; over budget is allowed (Fuse locks). */
  private changeGrade(dir: 1 | -1): BuilderEvent {
    const part = FUSION_PARTS[this.cursorRow];
    const offered = this.offered[part];
    let g = this.build.grades[this.cursorRow];
    do {
      g -= dir; // index 0 = A, so more points = lower index
    } while (g >= FUSION_GRADE_A && g <= FUSION_GRADE_F && !offered[g]);
    if (g < FUSION_GRADE_A || g > FUSION_GRADE_F) {
      return { type: "error" };
    }
    this.setGrade(part, g);
    return this.over ? { type: "changed" } : { type: "changed" };
  }

  /** Swap base and partner: grades stay (dropping to the nearest offered cheaper grade), picks reset. */
  swap(): BuilderEvent {
    const old = this.build.grades;
    this.swapped = !this.swapped;
    const offered = this.offered;
    const grades = FUSION_PARTS.map((p, i) => fusionNearestOffered(offered[p], old[i])) as ErFusionBuild["grades"];
    this.build = this.freshBuild(grades);
    this.picker = null;
    return { type: "swap" };
  }

  reset(): void {
    this.build = this.freshBuild([5, 5, 5, 5, 5]);
    this.picker = null;
    this.cursorRow = 0;
  }

  private pressInPicker(key: BuilderKey): BuilderEvent {
    const picker = this.picker!;
    const entries = this.pickerEntries();
    switch (key) {
      case "UP":
      case "DOWN": {
        const n = entries.length;
        picker.cursor = (picker.cursor + (key === "UP" ? -1 : 1) + n) % n;
        return { type: "move" };
      }
      case "ACTION":
        return this.pickerAction(entries[picker.cursor]);
      case "CANCEL": {
        if (!this.pickerComplete(picker.part)) {
          return { type: "error", reason: "Finish picking before closing" };
        }
        this.picker = null;
        return { type: "pickerClosed" };
      }
      case "START": {
        if (!this.pickerComplete(picker.part)) {
          return { type: "error", reason: "Cannot fuse: Finish picking first" };
        }
        this.picker = null;
        return this.press("START");
      }
      default:
        return { type: "none" };
    }
  }

  private pickerComplete(part: FusionPart): boolean {
    if (part === "innates") {
      return this.build.innates.length === this.innateWant();
    }
    if (part === "types") {
      return this.build.grades[1] === FUSION_GRADE_A || (this.build.types?.length ?? 0) === this.typeWant();
    }
    return true;
  }

  private pickerAction(entry: PickerEntry | undefined): BuilderEvent {
    if (!entry) {
      return { type: "error" };
    }
    const { part } = this.picker!;
    const ref = (): FusionRef => {
      const [h, s] = entry.key.slice(1).split(".").map(Number);
      return [h as 0 | 1, s];
    };
    if (part === "innates") {
      if (this.innateCandidates().length <= this.innateWant()) {
        return { type: "error" }; // all kept: nothing to change
      }
      const r = ref();
      const at = this.build.innates.findIndex(x => sameRef(x, r));
      if (at >= 0) {
        this.build.innates.splice(at, 1);
      } else if (this.build.innates.length >= this.innateWant()) {
        return { type: "error" };
      } else {
        this.build.innates.push(r);
        // keep screen order: base first
        const order = this.innateCandidates().map(c => c.ref);
        this.build.innates.sort((a, b) => order.findIndex(o => sameRef(o, a)) - order.findIndex(o => sameRef(o, b)));
      }
      return { type: "changed" };
    }
    if (part === "types") {
      if (this.build.grades[1] === FUSION_GRADE_A) {
        this.build.doubled = entry.key === "all" ? null : ref();
        this.build.types = null;
        return { type: "changed" };
      }
      const r = ref();
      const types = (this.build.types ??= []);
      const at = types.findIndex(x => sameRef(x, r));
      if (at >= 0) {
        types.splice(at, 1);
      } else if (types.length >= this.typeWant()) {
        return { type: "error" };
      } else {
        types.push(r);
        const order = fusionTypeCandidates(this.pair).map(c => c.ref);
        types.sort((a, b) => order.findIndex(o => sameRef(o, a)) - order.findIndex(o => sameRef(o, b)));
      }
      return { type: "changed" };
    }
    if (part === "moves") {
      const id = Number(entry.key.slice(1)) as MoveId;
      const at = this.build.moves.indexOf(id);
      if (at >= 0) {
        this.build.moves.splice(at, 1);
      } else if (this.build.moves.length >= MAX_MOVE_PICKS) {
        return { type: "error" };
      } else {
        this.build.moves.push(id);
      }
      return { type: "changed" };
    }
    if (part === "ability") {
      this.build.ability = ref();
      this.picker = null;
      this.normalizeInnates();
      return { type: "pickerClosed" };
    }
    return { type: "none" };
  }
}

export { fusionGradeCost };
