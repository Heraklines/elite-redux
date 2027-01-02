/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allAbilities, allSpecies, modifierTypes } from "#data/data-lists";
import { partyLineMegaStones } from "#data/elite-redux/er-mineral-loot";
import { CustomPokemonData } from "#data/pokemon-data";
import { pokemonFormChanges, SpeciesFormChange } from "#data/pokemon-forms";
import { SpeciesFormChangeItemTrigger } from "#data/pokemon-forms/form-change-triggers";
import { FormChangeItem } from "#enums/form-change-item";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { PokemonFormChangeItemModifier } from "#modifiers/modifier";
import { FormChangeItemModifierType } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

const stoneEdges = (id: number) =>
  (pokemonFormChanges[id] ?? []).filter(fc => {
    const trigger = fc.findTrigger(SpeciesFormChangeItemTrigger) as SpeciesFormChangeItemTrigger | null;
    return trigger?.active && /mega|primal/.test(fc.formKey);
  });
const stoneFor = (id: number, preFormKey: string, formKey: string) =>
  (
    stoneEdges(id)
      .find(fc => fc.preFormKey === preFormKey && fc.formKey === formKey)
      ?.findTrigger(SpeciesFormChangeItemTrigger) as SpeciesFormChangeItemTrigger | undefined
  )?.item;
const form = (id: SpeciesId, key: string) => getPokemonSpecies(id).forms.find(f => f.formKey === key)!;

describe.skipIf(!RUN)("Megas are usable from the forms players have", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("starts no Mega link from a form that does not exist", () => {
    const dead = allSpecies.flatMap(s =>
      stoneEdges(s.speciesId)
        .filter(fc => s.forms.length > 0 && !s.forms.some(f => f.formKey === fc.preFormKey))
        .map(fc => `${s.name}: ${fc.preFormKey} -> ${fc.formKey}`),
    );
    expect(dead).toEqual([]);
  });

  it("offers the reported Megas", () => {
    for (const style of ["baile", "pompom", "pau", "sensu", "copycat", "punk", "diva", "capoeira"]) {
      expect(stoneFor(SpeciesId.ORICORIO, style, "mega"), style).toBe(FormChangeItem.ORICORIONITE);
    }
    for (const shape of ["curly", "droopy", "stretchy"]) {
      expect(stoneFor(SpeciesId.TATSUGIRI, shape, "mega"), shape).toBe(FormChangeItem.TATSUGIRINITE);
    }
    expect(stoneFor(SpeciesId.MAGEARNA, "", "mega")).toBe(FormChangeItem.MAGEARNITE);
    expect(stoneFor(SpeciesId.MAGEARNA, "original", "mega")).toBe(FormChangeItem.MAGEARNITE);
    expect(stoneFor(SpeciesId.ABSOL, "", "mega")).toBe(FormChangeItem.ABSOLITE);
    expect(stoneFor(SpeciesId.ABSOL, "", "mega-z")).toBe(FormChangeItem.ABSOLITE_Z);
    expect(stoneFor(SpeciesId.GARCHOMP, "", "mega-z")).toBe(FormChangeItem.GARCHOMPITE_Z);
    expect(stoneFor(SpeciesId.PIKACHU, "partner", "mega")).toBe(FormChangeItem.PIKANITE);
    expect(stoneFor(SpeciesId.EEVEE, "partner", "mega")).toBe(FormChangeItem.EEVITE);
    expect(stoneFor(SpeciesId.MEOWTH, "partner", "mega")).toBe(FormChangeItem.MEOWTHITE);
    expect(stoneFor(SpeciesId.FROSMOTH, "", "mega")).toBe(FormChangeItem.FROSMOTHITE);
  });

  it("uses each Mega's own art", () => {
    const atlas = (id: SpeciesId, key: string) => {
      const target = form(id, key);
      return target.getSpriteAtlasPath(false, target.formIndex);
    };
    expect(atlas(SpeciesId.ABSOL, "mega-z")).toContain("absol_mega_z");
    expect(atlas(SpeciesId.GARCHOMP, "mega-z")).toContain("garchomp_mega_z");
    expect(getPokemonSpecies(SpeciesId.ABSOL).getName(form(SpeciesId.ABSOL, "mega-z").formIndex)).toMatch(
      /Mega Absol Z|megaZ/,
    );
    expect(atlas(SpeciesId.PIKACHU, "mega")).toContain("pikachu_partner_mega");
    expect(atlas(SpeciesId.FROSMOTH, "mega")).toContain("frosmoth_mega");
  });

  it("gives Mega Magearna and Mega Frosmoth their own stats, types and kit", () => {
    const magearna = form(SpeciesId.MAGEARNA, "mega");
    expect(magearna.baseStats).toEqual([80, 125, 115, 170, 115, 95]);
    expect(magearna.baseTotal).toBe(700);
    expect([magearna.type1, magearna.type2]).toEqual([PokemonType.STEEL, PokemonType.FAIRY]);
    expect(allAbilities[magearna.ability1].name).toBe("Gear Power");

    const frosmoth = form(SpeciesId.FROSMOTH, "mega");
    expect(frosmoth.baseStats).toEqual([95, 50, 100, 135, 140, 85]);
    expect([frosmoth.type1, frosmoth.type2]).toEqual([PokemonType.ICE, PokemonType.BUG]);
    expect(allAbilities[frosmoth.ability1].name).toBe("Snow Angel");
    expect(frosmoth.getPassiveAbilities().map(id => allAbilities[id].name)).toEqual([
      "Levitate",
      "Cryo Proficiency",
      "Permafrost",
    ]);
  });

  it("keeps an editor type edit on a species that is also a form (Luxray Redux)", () => {
    const luxray = allSpecies.find(s => (s.speciesId as number) === 10837)!;
    const own = luxray.forms.find(f => f.formKey === "")!;
    expect([own.type1, own.type2]).toEqual([luxray.type1, luxray.type2]);
    expect(own.type2).toBe(PokemonType.ROCK);
  });

  it("only digs up a stone the holder can use, and a Partner Meowth unlocks the plain one", async () => {
    await game.classicMode.startBattle(SpeciesId.EEVEE);
    const mon = game.scene.getPlayerPokemon()!;
    expect(partyLineMegaStones()).not.toContain(FormChangeItem.EEVITE);
    mon.formIndex = mon.species.forms.findIndex(f => f.formKey === "partner");
    expect(partyLineMegaStones()).toContain(FormChangeItem.EEVITE);

    const meowth = getPokemonSpecies(SpeciesId.MEOWTH);
    const partner = meowth.forms.findIndex(f => f.formKey === "partner");
    const hatched = game.scene.addPlayerPokemon(meowth, 1, undefined, partner);
    const dex = game.scene.gameData.dexData[SpeciesId.MEOWTH];
    dex.caughtAttr = 0n;
    await game.scene.gameData.setPokemonCaught(hatched, true, true, false);
    for (const index of [0, partner]) {
      expect(dex.caughtAttr & game.scene.gameData.getFormAttr(index)).not.toBe(0n);
    }
  });

  it("returns a Mega to the style it came from when its stone is switched off", async () => {
    await game.classicMode.startBattle(SpeciesId.ORICORIO);
    const oricorio = game.scene.getPlayerPokemon()!;
    const styleIndex = oricorio.species.forms.findIndex(f => f.formKey === "pau");
    oricorio.formIndex = styleIndex;
    const stone = new PokemonFormChangeItemModifier(
      new FormChangeItemModifierType(FormChangeItem.ORICORIONITE).withIdFromFunc(
        modifierTypes.FORM_CHANGE_ITEM,
      ) as FormChangeItemModifierType,
      oricorio.id,
      FormChangeItem.ORICORIONITE,
      true,
    );
    game.scene.addModifier(stone, true);
    const resolveChange = () => game.scene.resolvePokemonFormChange(oricorio, SpeciesFormChangeItemTrigger);

    const toMega = resolveChange();
    expect(toMega).toBeInstanceOf(SpeciesFormChange);
    await oricorio.changeForm(toMega!);
    expect(oricorio.getFormKey()).toBe("mega");
    expect(new CustomPokemonData(JSON.parse(JSON.stringify(oricorio.customPokemonData))).erPreMegaFormKey).toBe("pau");

    stone.active = false;
    expect(resolveChange()?.formKey).toBe("pau");
  });
});
