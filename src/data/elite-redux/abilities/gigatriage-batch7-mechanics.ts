/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Gigatriage batch 7 (amarkov's Mega Porygon-Z kit): Distorted Domain, Error 404 and the Disassembly Override move.

import { NonSuperEffectiveImmunityAbAttr, PostSummonAbAttr, PreLeaveFieldAbAttr } from "#abilities/ab-attrs";
import type { AbBuilder } from "#abilities/ability";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { allMoves } from "#data/data-lists";
import { DOMAIN_ROOMS, domainRoom, erReleaseDomainRooms } from "#data/elite-redux/abilities/distorted-domain-rooms";
import {
  ER_CLOAKED_HUNTER_ABILITY_ID,
  ER_DISTORTED_DOMAIN_ABILITY_ID,
  ER_ERROR_404_ABILITY_ID,
} from "#data/elite-redux/abilities/fakemon-pitch-abilities";
import { erDisassembledMegas, erStartDisassemblyCooldown } from "#data/elite-redux/er-disassembly-cooldown";
import { INTERNAL_MOVE_IDS } from "#data/elite-redux/internal-moves";
import { getRegisteredCustomMoveBySlug } from "#data/elite-redux/move-studio/init-custom-moves";
import { SpeciesFormChange } from "#data/pokemon-forms";
import { SpeciesFormChangeManualTrigger } from "#data/pokemon-forms/form-change-triggers";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { BattlerTagType } from "#enums/battler-tag-type";
import type { MoveId } from "#enums/move-id";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { type Move, MoveEffectAttr } from "#moves/move";
import { PokemonMove } from "#moves/pokemon-move";
import type { AbAttrBaseParams } from "#types/ability-types";
import { randSeedInt } from "#utils/common";

// ---- Distorted Domain ----

/** On entry: Trick Room and Inverse Room with no turn limit. A room set any other way is replaced. */
export class DistortedDomainAbAttr extends PostSummonAbAttr {
  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    for (const room of DOMAIN_ROOMS) {
      if (domainRoom(room)) {
        // Another holder's room already covers the field; it passes to this one if that holder leaves.
        continue;
      }
      if (globalScene.arena.getTagOnSide(room, ArenaTagSide.BOTH)) {
        // Adding over an existing room would toggle it off instead of setting ours.
        globalScene.arena.removeTagOnSide(room, ArenaTagSide.BOTH, true);
      }
      globalScene.arena.addTag(room, 0, undefined, pokemon.id, ArenaTagSide.BOTH);
    }
  }
}

/** Losing the ability on the field (suppression, Skill Swap) releases the rooms the same way. */
export class DistortedDomainLeaveAbAttr extends PreLeaveFieldAbAttr {
  constructor() {
    super(false);
  }

  override canApply({ pokemon }: AbAttrBaseParams): boolean {
    return DOMAIN_ROOMS.some(room => domainRoom(room)?.sourceId === pokemon.id);
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (!simulated) {
      erReleaseDomainRooms(pokemon);
    }
  }
}

// ---- Error 404 ----

/** Per scrambled Pokemon: stand-in move id -> the real move that slot held. */
const scrambles = new Map<Pokemon, Map<MoveId, PokemonMove>>();

const ERROR_404_ONCE_KEY = "error-404-scramble";

function isScrambleCandidate(id: MoveId): boolean {
  const move = allMoves[id];
  return !!move && !INTERNAL_MOVE_IDS.has(id) && !move.name.endsWith("(N)");
}

/**
 * Error 404: once per battle, on entry every foe on the field has each move slot replaced by a random move from its own
 * movepool (a battle-only moveset in summonData). Using a stand-in puts that slot's real move back. Switching out or
 * the battle ending restores the rest.
 */
export class Error404ScrambleAbAttr extends PostSummonAbAttr {
  override canApply({ pokemon }: AbAttrBaseParams): boolean {
    return (
      !pokemon.waveData.entryEffectsFired.has(ERROR_404_ONCE_KEY) && pokemon.getOpponents().some(o => !o.isFainted())
    );
  }

  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (simulated) {
      return;
    }
    pokemon.waveData.entryEffectsFired.add(ERROR_404_ONCE_KEY);
    for (const foe of pokemon.getOpponents().filter(o => !o.isFainted() && !scrambles.has(o))) {
      const current = foe.getMoveset();
      const pool = foe
        .getLearnableLevelMoves()
        .filter(id => isScrambleCandidate(id) && !current.some(m => m.moveId === id));
      if (current.length === 0 || pool.length === 0) {
        continue;
      }
      const standIns = new Map<MoveId, PokemonMove>();
      foe.summonData.moveset = current.map(real => {
        if (pool.length === 0) {
          return real;
        }
        const [picked] = pool.splice(randSeedInt(pool.length), 1);
        standIns.set(picked, real);
        return new PokemonMove(picked);
      });
      scrambles.set(foe, standIns);
      globalScene.phaseManager.queueMessage(`${getPokemonNameWithAffix(foe)}'s moves were corrupted!`);
    }
  }
}

/** Puts the real move back in place of `standIn`, and moves any lock on the stand-in (Choice, Encore, Disable) to it. */
function restoreSlot(pokemon: Pokemon, standIn: MoveId, standIns: Map<MoveId, PokemonMove>): void {
  const real = standIns.get(standIn);
  const moveset = pokemon.summonData.moveset;
  const slot = moveset?.findIndex(m => m.moveId === standIn) ?? -1;
  standIns.delete(standIn);
  if (!real || !moveset || slot < 0) {
    return;
  }
  moveset[slot] = real;
  for (const tag of pokemon.summonData.tags) {
    const locked = tag as unknown as { moveId?: MoveId };
    if (locked.moveId === standIn) {
      locked.moveId = real.moveId;
    }
  }
}

/** After a move is used: if it was an Error 404 stand-in, that slot gets its real move back once the move is over. */
export function erRestoreError404Slot(pokemon: Pokemon, usedMoveId: MoveId): void {
  const standIns = scrambles.get(pokemon);
  if (!standIns?.has(usedMoveId)) {
    return;
  }
  // Charging, rampage and Rollout turns queue the same move again; it must stay in the moveset until they finish.
  if (pokemon.getTag(BattlerTagType.CHARGING) || pokemon.getMoveQueue().length > 0) {
    return;
  }
  restoreSlot(pokemon, usedMoveId, standIns);
}

/** Battle end: every slot still holding a stand-in gets its real move back. */
function restoreAllScrambles(): void {
  for (const [pokemon, standIns] of scrambles) {
    for (const standIn of [...standIns.keys()]) {
      restoreSlot(pokemon, standIn, standIns);
    }
    // Drop the battle-only moveset once it is the real one again, so later move edits show and PP is not split.
    const ms = pokemon.summonData?.moveset;
    if (ms && ms.length === pokemon.moveset.length && ms.every((m, i) => m === pokemon.moveset[i])) {
      pokemon.summonData.moveset = null;
    }
  }
  scrambles.clear();
}

const FOG_WEATHERS: readonly WeatherType[] = [WeatherType.FOG, WeatherType.EERIE_FOG];

/** Cloaked Hunter is up while fog is in effect, on the holder's 1st, 3rd, 5th... turn on the field. */
export function cloakedHunterActive(pokemon: Pokemon): boolean {
  const weather = globalScene.arena.weather;
  return (
    !!weather
    && FOG_WEATHERS.includes(weather.weatherType)
    && !weather.isEffectSuppressed()
    && pokemon.tempSummonData.turnCount % 2 === 1
  );
}

/** Wires the Gigatriage batch 7 abilities. */
export function wireGigatriageBatch7Ability(builder: AbBuilder, id: number): void {
  switch (id) {
    case ER_DISTORTED_DOMAIN_ABILITY_ID:
      builder.attr(DistortedDomainAbAttr).attr(DistortedDomainLeaveAbAttr);
      break;
    case ER_CLOAKED_HUNTER_ABILITY_ID:
      // Wonder Guard on the holder's odd turns on the field while fog (vanilla Fog or Eerie Fog) is in effect.
      builder.attr(NonSuperEffectiveImmunityAbAttr, cloakedHunterActive);
      break;
    case ER_ERROR_404_ABILITY_ID:
      builder.attr(Error404ScrambleAbAttr).attr(DistortedDomainAbAttr).attr(DistortedDomainLeaveAbAttr);
      break;
  }
}

// ---- Disassembly Override ----

const MEGA_KEY = /(^|-)mega(-|$)/u;

/** The target's Mega form key (Mega X/Y/Z and regional Megas included, Primal not), read from the species form. */
function megaFormKey(target: Pokemon): string | undefined {
  const key = target.getFormKey();
  return key && MEGA_KEY.test(key) ? key : undefined;
}

/** The form a Mega came from: "galar-mega" -> "galar", "mega-x" -> "", "mega-male" -> "male". */
function preMegaFormIndex(target: Pokemon, mega: string): number {
  const stripped = mega.replace(/(^|-)mega(-[xyz])?(?=-|$)/u, "").replace(/^-+|-+$/gu, "");
  const forms = target.species.forms;
  const exact = forms.findIndex(f => f.formKey === stripped);
  return exact >= 0 ? exact : forms.findIndex(f => !MEGA_KEY.test(f.formKey) && f.formKey !== "primal");
}

const disassembled = erDisassembledMegas;

function setFormIndex(pokemon: Pokemon, formIndex: number): void {
  pokemon.formIndex = formIndex;
  pokemon.calculateStats();
  pokemon.generateName();
  pokemon.updateScale();
}

/** Reverts the target's Mega Evolution for the rest of the battle. */
export class DisassemblyOverrideAttr extends MoveEffectAttr {
  override apply(user: Pokemon, target: Pokemon, _move: Move, _args: unknown[]): boolean {
    const mega = megaFormKey(target);
    const base = mega === undefined ? -1 : preMegaFormIndex(target, mega);
    if (mega === undefined || base < 0) {
      return false;
    }
    disassembled.set(target, target.formIndex);
    erStartDisassemblyCooldown(user);
    const change = new SpeciesFormChange(
      target.species.speciesId,
      mega,
      target.species.forms[base].formKey,
      new SpeciesFormChangeManualTrigger(),
      true,
    );
    globalScene.phaseManager.unshiftNew("QuietFormChangePhase", target, change);
    globalScene.phaseManager.queueMessage(`${getPokemonNameWithAffix(target)}'s Mega Evolution was disassembled!`);
    return true;
  }
}

/** A caught Pokemon goes into the party in the Mega form it had before Disassembly Override. */
export function erUndoDisassembly(pokemon: Pokemon): void {
  const mega = disassembled.get(pokemon);
  disassembled.delete(pokemon);
  if (mega !== undefined && pokemon.formIndex !== mega) {
    setFormIndex(pokemon, mega);
  }
}

/** Battle end: party Pokemon get their Mega form back and Error 404 stand-ins are undone. */
export function erBattleEndRestoreBatch7(): void {
  const party = globalScene.getPlayerParty();
  for (const [pokemon, mega] of disassembled) {
    // Enemies are gone with the battle; entries left by a lost run are not in this party.
    if (party.includes(pokemon as never) && pokemon.formIndex !== mega) {
      // A full form change (sprite, info bar, abilities, TM list), the same way the revert was done.
      const change = new SpeciesFormChange(
        pokemon.species.speciesId,
        pokemon.getFormKey(),
        pokemon.species.forms[mega].formKey,
        new SpeciesFormChangeManualTrigger(),
        true,
      );
      globalScene.phaseManager.unshiftNew("QuietFormChangePhase", pokemon, change);
    }
  }
  disassembled.clear();
  // A wild holder that is still out when the battle ends (the player ran) takes its rooms with it.
  for (const enemy of globalScene.getEnemyParty()) {
    erReleaseDomainRooms(enemy);
  }
  restoreAllScrambles();
}

/** Adds the revert effect and its fail condition to the JSON-defined move. Run after initCustomMoves. Idempotent. */
export function registerDisassemblyOverride(): void {
  const id = getRegisteredCustomMoveBySlug("disassembly_override")?.id;
  const move = id === undefined ? undefined : allMoves[id as MoveId];
  if (!move || move.attrs.some(a => a instanceof DisassemblyOverrideAttr)) {
    return;
  }
  move.attr(DisassemblyOverrideAttr).condition((_user, target) => {
    const mega = megaFormKey(target);
    return mega !== undefined && preMegaFormIndex(target, mega) >= 0;
  });
}
