import { speciesStarterCosts } from "#data/balance/starters";
import { allSpecies } from "#data/data-lists";
import {
  buildStarterFamilies,
  chooseFamilyMember,
  nextFamilyCycleEntry,
  starterFamilyMemberLabel,
  starterRegionalSearchName,
} from "#data/elite-redux/er-starter-family";
import { initEliteReduxCustomMons } from "#data/elite-redux/init-elite-redux-custom-mons";
import { initEliteReduxStarterCosts } from "#data/elite-redux/init-elite-redux-starter-costs";
import { Button } from "#enums/buttons";
import { DexAttr } from "#enums/dex-attr";
import { DropDownColumn } from "#enums/drop-down-column";
import { ErSpeciesId } from "#enums/er-species-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import { DropDownState } from "#ui/dropdown";
import { FilterTextRow } from "#ui/filter-text";
import type { StarterSelectUiHandler } from "#ui/handlers/starter-select-ui-handler";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";
const REDUX_TAB = 10;
const GROTOM_IDS = [10069, 10632, 10633, 10634, 10635, 10636];

describe("starter families (grouping + member choice)", () => {
  const ids = [58, 6058, 10722, 52, 2052, 4052, 10069, 10632, 10633, 999];
  const fams = buildStarterFamilies(ids, id => (id === 58 ? 10722 : undefined));

  it("groups base + regionals + Redux counterpart + Grotom forms, base first", () => {
    expect(fams.members.get(58)).toEqual([58, 6058, 10722]);
    expect(fams.members.get(52)).toEqual([52, 2052, 4052]);
    expect(fams.members.get(10069)).toEqual([10069, 10632, 10633]);
    expect(fams.members.get(999)).toEqual([999]);
    expect(fams.rootOf.get(10722)).toBe(58);
  });

  it("a regional whose base is not a starter stays its own tile", () => {
    expect(buildStarterFamilies([6058], () => undefined).members.get(6058)).toEqual([6058]);
  });

  it("keeps the current member while it passes, else the first passing (owned first)", () => {
    const m = [58, 6058, 10722];
    expect(chooseFamilyMember(m, 10722, () => true)).toBe(10722);
    expect(chooseFamilyMember(m, 10722, id => id === 6058)).toBe(6058);
    expect(chooseFamilyMember(m, undefined, () => true)).toBe(58);
    expect(
      chooseFamilyMember(
        m,
        58,
        id => id !== 58,
        id => id === 10722,
      ),
    ).toBe(10722);
    expect(chooseFamilyMember(m, 58, () => false)).toBeUndefined();
  });

  it("a higher preference rank wins (party member over an owned one)", () => {
    const m = [58, 6058, 10722];
    const rank = (id: number) => (id === 10722 ? 4 : id === 58 ? 2 : 0);
    expect(chooseFamilyMember(m, undefined, () => true, rank)).toBe(10722);
    expect(chooseFamilyMember(m, undefined, id => id !== 10722, rank)).toBe(58);
  });

  it("the form cycle visits every owned form once before moving to the next member", () => {
    const entries = [
      { species: "a", formIndex: 0 },
      { species: "a", formIndex: 1 },
      { species: "a", formIndex: 2 },
      { species: "b", formIndex: 0 },
    ];
    const walk = (startAt: number, entered: number | undefined) => {
      const seen: string[] = [];
      let cur = entries[startAt];
      for (const _ of entries) {
        cur = nextFamilyCycleEntry(entries, cur, cur.species === "a" ? entered : undefined)!;
        seen.push(`${cur.species}${cur.formIndex}`);
      }
      return seen;
    };
    // entered on its first form
    expect(walk(0, undefined)).toEqual(["a1", "a2", "b0", "a0"]);
    // entered on its saved form 1: forms 2 and 0 still come before the cycle leaves the member
    expect(walk(1, 1)).toEqual(["a2", "a0", "b0", "a0"]);
    expect(nextFamilyCycleEntry(entries, { species: "z", formIndex: 5 })).toBe(entries[0]);
  });

  it("Eternal Floette and Bloodmoon Ursaluna are not read as regional forms", () => {
    expect(starterRegionalSearchName(2670, "Floette")).toBe("Floette");
    expect(starterRegionalSearchName(8901, "Ursaluna")).toBe("Ursaluna");
    expect(starterRegionalSearchName(6058, "Growlithe")).toBe("Hisuian Growlithe");
    expect(starterFamilyMemberLabel(2670, 670)).toBe("Eternal");
    expect(starterFamilyMemberLabel(6058, 58)).toBe("Hisui");
  });
});

describe.skipIf(!RUN)("StarterSelectUiHandler starter grid (runtime)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let handler: StarterSelectUiHandler;

  type DropDownLike = { options: { val: unknown; state: unknown }[]; toggleOptionState(i: number): void };
  type Internals = {
    allSpecies: { speciesId: number; generation: number }[];
    filteredStarterContainers: { species: { speciesId: number } }[];
    starterFamilies: { rootOf: Map<number, number>; members: Map<number, number[]> };
    filterBar: { getFilter(col: DropDownColumn): DropDownLike };
    filterText: { setValue(row: FilterTextRow, v: string): void };
    lastSpecies: unknown;
    cursor: number;
    switchFamilyTile(sp: unknown, form: number): void;
    starterContainerById: Map<number, { species: unknown }>;
    updateStarters(): void;
  };
  const I = () => handler as unknown as Internals;

  beforeAll(() => {
    initEliteReduxCustomMons();
    initEliteReduxStarterCosts();
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  afterAll(() => {
    phaserGame.destroy(true);
  });

  /** Open starter select with the grouping toggle set, and include uncaught starters. */
  async function open(showAll: boolean) {
    await game.runToTitle();
    game.scene.starterShowAllForms = showAll;
    handler = game.scene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    handler.show([() => {}]);
    includeUncaught();
  }

  function includeUncaught() {
    const dd = I().filterBar.getFilter(DropDownColumn.CAUGHT);
    dd.toggleOptionState(dd.options.findIndex(o => o.val === "UNCAUGHT"));
  }

  /** Narrow the gen filter to one column (1-9, or 10 for RDX) from the default "no restriction" and re-run the filter. */
  function onlyGen(gen: number) {
    const dd = I().filterBar.getFilter(DropDownColumn.GEN);
    dd.toggleOptionState(dd.options.findIndex(o => o.val === gen));
  }

  const tiles = () => I().filteredStarterContainers.map(c => c.species);
  const tileOf = (root: number) => tiles().find(s => I().starterFamilies.rootOf.get(s.speciesId) === root);

  const expectedRegionals: [SpeciesId, number][] = [
    [SpeciesId.ALOLA_RATTATA, 7],
    [SpeciesId.ALOLA_SANDSHREW, 7],
    [SpeciesId.ALOLA_VULPIX, 7],
    [SpeciesId.ALOLA_DIGLETT, 7],
    [SpeciesId.ALOLA_MEOWTH, 7],
    [SpeciesId.ALOLA_GEODUDE, 7],
    [SpeciesId.ALOLA_GRIMER, 7],
    [SpeciesId.GALAR_MEOWTH, 8],
    [SpeciesId.GALAR_PONYTA, 8],
    [SpeciesId.GALAR_ZIGZAGOON, 8],
    [SpeciesId.GALAR_DARUMAKA, 8],
    [SpeciesId.HISUI_GROWLITHE, 8],
    [SpeciesId.HISUI_ZORUA, 8],
    [SpeciesId.PALDEA_TAUROS, 9],
    [SpeciesId.PALDEA_WOOPER, 9],
  ];

  for (const showAll of [true, false]) {
    it(`every regional, Grotom and Redux starter is reachable (${showAll ? "all forms separate" : "grouped"}); battle-only dumps stay hidden`, async () => {
      await open(showAll);
      const starterList = I().allSpecies;
      const starterIds = new Set(starterList.map(s => s.speciesId));
      const reduxStarters = allSpecies.filter(
        s => s.speciesId >= 10000 && /\sRedux$/i.test(s.name) && Object.hasOwn(speciesStarterCosts, s.speciesId),
      );
      expect(reduxStarters.length).toBeGreaterThanOrEqual(60);
      for (const id of GROTOM_IDS) {
        expect(starterIds.has(id)).toBe(true);
      }
      expect(starterIds.has(ErSpeciesId.POLARTIC_BLUEMOON)).toBe(false);
      expect(starterIds.has(ErSpeciesId.LUMBERING_SLOTH_ENGULFED)).toBe(false);

      // Reach each one through its own gen column (the RDX tab for 10xxx), as a player would.
      const wanted = new Map<number, number[]>();
      const want = (id: number, col: number) => wanted.set(col, [...(wanted.get(col) ?? []), id]);
      for (const [id, gen] of expectedRegionals) {
        expect(Object.hasOwn(speciesStarterCosts, id)).toBe(true);
        expect(starterList.find(s => s.speciesId === id)?.generation).toBe(gen);
        want(id, gen);
      }
      for (const s of reduxStarters) {
        want(s.speciesId, REDUX_TAB);
      }
      for (const [col, list] of wanted) {
        handler.show([() => {}]);
        includeUncaught();
        onlyGen(col);
        const shown = new Set(tiles().map(s => s.speciesId));
        for (const id of list) {
          expect(shown.has(id), `starter ${id} reachable under gen column ${col}`).toBe(true);
        }
      }
      // Grotom: its own tiles, or the one Grotom family tile when grouped.
      handler.show([() => {}]);
      includeUncaught();
      onlyGen(REDUX_TAB);
      const shownIds = tiles().map(s => s.speciesId);
      if (showAll) {
        for (const id of GROTOM_IDS) {
          expect(shownIds).toContain(id);
        }
      } else {
        expect(tileOf(10069)).toBeDefined();
        expect(I().starterFamilies.members.get(10069)).toEqual(GROTOM_IDS);
      }
    });
  }

  it("RDX filter shows Growlithe as Redux; Hisui gen filter flips the same tile to Hisuian; the player can switch freely", async () => {
    await open(false);
    onlyGen(REDUX_TAB);
    expect(tileOf(SpeciesId.GROWLITHE)?.speciesId).toBe(ErSpeciesId.GROWLITHE_REDUX);

    // Manual switch to the base form under the RDX filter: the tile stays.
    I().lastSpecies = tileOf(SpeciesId.GROWLITHE);
    I().switchFamilyTile(I().starterContainerById.get(SpeciesId.GROWLITHE)!.species, 0);
    expect(tileOf(SpeciesId.GROWLITHE)?.speciesId).toBe(SpeciesId.GROWLITHE);

    // Next filter change re-applies the rule: back to the RDX member.
    I().updateStarters();
    expect(tileOf(SpeciesId.GROWLITHE)?.speciesId).toBe(ErSpeciesId.GROWLITHE_REDUX);

    // Leave him on Redux, move to the gen that holds Hisuian forms: he is back, as Hisuian.
    const dd = I().filterBar.getFilter(DropDownColumn.GEN);
    dd.toggleOptionState(dd.options.findIndex(o => o.val === 8)); // gen 8 on as well
    dd.toggleOptionState(dd.options.findIndex(o => o.val === REDUX_TAB)); // RDX off
    expect(tileOf(SpeciesId.GROWLITHE)?.speciesId).toBe(SpeciesId.HISUI_GROWLITHE);
  });

  it("a name search flips the tile to the matching form", async () => {
    await open(false);
    I().filterText.setValue(FilterTextRow.NAME, "hisuian growlithe");
    expect(tileOf(SpeciesId.GROWLITHE)?.speciesId).toBe(SpeciesId.HISUI_GROWLITHE);
    I().filterText.setValue(FilterTextRow.NAME, "growlithe redux");
    expect(tileOf(SpeciesId.GROWLITHE)?.speciesId).toBe(ErSpeciesId.GROWLITHE_REDUX);
  });

  it("toggle on gives every starter its own tile; grouped has fewer tiles and no family is lost", async () => {
    await open(true);
    const separate = tiles().map(s => s.speciesId);
    expect(new Set(separate).size).toBe(separate.length);
    expect(separate).toContain(SpeciesId.HISUI_GROWLITHE);
    expect(separate).toContain(SpeciesId.GROWLITHE);
    expect(separate).toContain(ErSpeciesId.GROWLITHE_REDUX);
    const separateRoots = new Set(separate.map(id => I().starterFamilies.rootOf.get(id)));

    game.scene.starterShowAllForms = false;
    handler.show([() => {}]);
    includeUncaught();
    const grouped = tiles().map(s => s.speciesId);
    expect(grouped.length).toBeLessThan(separate.length);
    expect(new Set(grouped.map(id => I().starterFamilies.rootOf.get(id)))).toEqual(separateRoots);
  });

  it("the form-cycle button steps through owned family members and the tile never moves or vanishes", async () => {
    await open(false);
    const caught = DexAttr.NON_SHINY | DexAttr.MALE | DexAttr.DEFAULT_VARIANT | DexAttr.DEFAULT_FORM;
    for (const id of [SpeciesId.GROWLITHE, SpeciesId.HISUI_GROWLITHE, ErSpeciesId.GROWLITHE_REDUX]) {
      game.scene.gameData.dexData[id].caughtAttr = caught;
      game.scene.gameData.dexData[id].seenAttr = caught;
    }
    handler.show([() => {}]);
    const index = I().filteredStarterContainers.findIndex(c => c.species.speciesId === SpeciesId.GROWLITHE);
    expect(index).toBeGreaterThanOrEqual(0);
    handler.setCursor(index);
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      handler.processInput(Button.CYCLE_FORM);
      expect(I().filteredStarterContainers[index].species.speciesId).toBe(
        [SpeciesId.HISUI_GROWLITHE, ErSpeciesId.GROWLITHE_REDUX, SpeciesId.GROWLITHE][i],
      );
      expect(I().cursor).toBe(index);
      seen.push(I().filteredStarterContainers[index].species.speciesId);
    }
    expect(new Set(seen).size).toBe(3);
  });

  it("stepping onto another family member keeps its saved form and tera", async () => {
    await open(false);
    const caught = DexAttr.NON_SHINY | DexAttr.MALE | DexAttr.DEFAULT_VARIANT | DexAttr.DEFAULT_FORM;
    for (const id of [SpeciesId.GROWLITHE, SpeciesId.HISUI_GROWLITHE]) {
      game.scene.gameData.dexData[id].caughtAttr = caught;
      game.scene.gameData.dexData[id].seenAttr = caught;
    }
    handler.show([() => {}]);
    const prefs = (handler as unknown as { starterPreferences: Record<number, { form: number; tera: number }> })
      .starterPreferences;
    handler.setCursor(I().filteredStarterContainers.findIndex(c => c.species.speciesId === SpeciesId.GROWLITHE));
    handler.processInput(Button.CYCLE_FORM);
    expect(I().lastSpecies).toMatchObject({ speciesId: SpeciesId.HISUI_GROWLITHE });
    prefs[SpeciesId.HISUI_GROWLITHE].tera = PokemonType.WATER;
    handler.processInput(Button.CYCLE_FORM);
    handler.processInput(Button.CYCLE_FORM);
    expect(prefs[SpeciesId.HISUI_GROWLITHE].tera).toBe(PokemonType.WATER);
  });

  it("a member picked from a family tile starts the run with its own species, form and cost, and the party cursor stays on the family tile", async () => {
    await open(false);
    const caught = DexAttr.NON_SHINY | DexAttr.MALE | DexAttr.DEFAULT_VARIANT | DexAttr.DEFAULT_FORM;
    for (const id of [SpeciesId.GROWLITHE, SpeciesId.HISUI_GROWLITHE]) {
      game.scene.gameData.dexData[id].caughtAttr = caught;
      game.scene.gameData.dexData[id].seenAttr = caught;
    }
    handler.show([() => {}]);
    const index = I().filteredStarterContainers.findIndex(c => c.species.speciesId === SpeciesId.GROWLITHE);
    handler.setCursor(index);
    handler.processInput(Button.CYCLE_FORM);
    expect(I().lastSpecies).toMatchObject({ speciesId: SpeciesId.HISUI_GROWLITHE });
    const h = handler as unknown as {
      starters: { speciesId: number; formIndex: number }[];
      starterSpecies: unknown[];
      starterCursorObjs: { visible: boolean }[];
      dexAttrCursor: bigint;
      abilityCursor: number;
      natureCursor: number;
      teraCursor: number;
      starterMoveset: unknown;
      addToParty(...a: unknown[]): boolean;
      updateScroll(): void;
      popStarter(i: number): void;
    };
    expect(
      h.addToParty(I().lastSpecies, h.dexAttrCursor, h.abilityCursor, h.natureCursor, h.starterMoveset, h.teraCursor),
    ).toBe(true);
    expect(h.starters[0]).toMatchObject({ speciesId: SpeciesId.HISUI_GROWLITHE, formIndex: 0 });
    expect(game.scene.gameData.getSpeciesStarterValue(SpeciesId.HISUI_GROWLITHE)).toBe(
      speciesStarterCosts[SpeciesId.HISUI_GROWLITHE],
    );
    // the tile steps back to Growlithe: the party member is still marked on the family's tile
    handler.processInput(Button.CYCLE_FORM);
    expect(I().filteredStarterContainers[index].species.speciesId).toBe(SpeciesId.GROWLITHE);
    h.updateScroll();
    expect(h.starterCursorObjs[0].visible).toBe(true);
    h.popStarter(0); // the handler is shared with the next test
  });

  it("the form-cycle button does not swap the grid tile while the cursor is on the party icons", async () => {
    await open(false);
    const caught = DexAttr.NON_SHINY | DexAttr.MALE | DexAttr.DEFAULT_VARIANT | DexAttr.DEFAULT_FORM;
    for (const id of [SpeciesId.GROWLITHE, SpeciesId.HISUI_GROWLITHE]) {
      game.scene.gameData.dexData[id].caughtAttr = caught;
    }
    handler.show([() => {}]);
    const index = I().filteredStarterContainers.findIndex(c => c.species.speciesId === SpeciesId.GROWLITHE);
    handler.setCursor(index);
    (
      handler as unknown as { starterIconsCursorObj: { setVisible(v: boolean): void } }
    ).starterIconsCursorObj.setVisible(true);
    handler.processInput(Button.CYCLE_FORM);
    expect(I().filteredStarterContainers[index].species.speciesId).toBe(SpeciesId.GROWLITHE);
  });

  it("the show-all-forms option is not a filter: Reset keeps it and it does not light the Misc label", async () => {
    await open(false);
    const misc = I().filterBar.getFilter(DropDownColumn.MISC) as DropDownLike & {
      hasDefaultValues(): boolean;
      resetToDefault(): void;
    };
    misc.toggleOptionState(misc.options.findIndex(o => o.val === "ALL_FORMS"));
    expect(game.scene.starterShowAllForms).toBe(true);
    expect(misc.hasDefaultValues()).toBe(true);
    misc.toggleOptionState(misc.options.findIndex(o => o.val === "FAVORITE"));
    expect(misc.hasDefaultValues()).toBe(false);
    misc.resetToDefault();
    expect(misc.options.find(o => o.val === "ALL_FORMS")?.state).toBe(DropDownState.ON);
    expect(game.scene.starterShowAllForms).toBe(true);
    misc.toggleOptionState(misc.options.findIndex(o => o.val === "ALL_FORMS"));
  });

  it("the starter-menu toggle flips the grid and survives reopening", async () => {
    await open(false);
    const misc = I().filterBar.getFilter(DropDownColumn.MISC);
    const before = tiles().length;
    misc.toggleOptionState(misc.options.findIndex(o => o.val === "ALL_FORMS"));
    expect(game.scene.starterShowAllForms).toBe(true);
    expect(tiles().length).toBeGreaterThan(before);
    handler.show([() => {}]);
    expect(game.scene.starterShowAllForms).toBe(true);
    expect(misc.options.find(o => o.val === "ALL_FORMS")?.state).toBe(DropDownState.ON);
    includeUncaught();
    expect(tiles().map(s => s.speciesId)).toContain(SpeciesId.HISUI_GROWLITHE);
    misc.toggleOptionState(misc.options.findIndex(o => o.val === "ALL_FORMS"));
    expect(game.scene.starterShowAllForms).toBe(false);
  });
});
