// Dev-only hooks for testing new content by hand in a running battle (browser console or an automated driver).
// window.__erLive: read the field, set moves and abilities, use a move, re-fire entry abilities, add party members,
// and read every battle message since the last clear. Registered with __erGigaSpawn by the Gigatriage scenarios.
import { globalScene } from "#app/global-scene";
import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { allAbilities, allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Command } from "#enums/command";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import type { CommandPhase } from "#phases/command-phase";
import { getPokemonSpecies } from "#utils/pokemon-utils";

type Side = "player" | "enemy";

const messages: string[] = [];
let logHooked = false;

function hookLog(): void {
  if (logHooked) {
    return;
  }
  logHooked = true;
  const ui = globalScene.ui as unknown as { showText: (text: string, ...rest: unknown[]) => unknown };
  const original = ui.showText.bind(ui);
  ui.showText = (text: string, ...rest: unknown[]) => {
    if (text) {
      messages.push(String(text));
    }
    return original(text, ...rest);
  };
}

function mon(side: Side, slot = 0): Pokemon {
  const field = side === "enemy" ? globalScene.getEnemyField() : globalScene.getPlayerField();
  const p = field[slot];
  if (!p) {
    throw new Error(`__erLive: no ${side} Pokemon in slot ${slot}`);
  }
  return p;
}

function moveId(ref: number | string): MoveId {
  if (typeof ref === "number") {
    return ref as MoveId;
  }
  const byKey = (MoveId as unknown as Record<string, number>)[ref.toUpperCase().replace(/[ -]/g, "_")];
  const found = byKey ?? allMoves.find(m => m?.name?.toLowerCase() === ref.toLowerCase())?.id;
  if (found == null) {
    throw new Error(`__erLive: unknown move "${ref}"`);
  }
  return found as MoveId;
}

function abilityId(ref: number | string): AbilityId {
  if (typeof ref === "number") {
    return ref as AbilityId;
  }
  const byKey = (AbilityId as unknown as Record<string, number>)[ref.toUpperCase().replace(/[ -]/g, "_")];
  const found = byKey ?? allAbilities.find(a => a?.name?.toLowerCase() === ref.toLowerCase())?.id;
  if (found == null) {
    throw new Error(`__erLive: unknown ability "${ref}"`);
  }
  return found as AbilityId;
}

function describe(p: Pokemon) {
  return {
    name: p.name,
    speciesId: p.species.speciesId,
    formIndex: p.formIndex,
    formKey: p.getFormKey(),
    types: p.getTypes().map(t => PokemonType[t]),
    hp: `${p.hp}/${p.getMaxHp()}`,
    stats: p.stats,
    stages: p.getStatStages(),
    abilities: p.getActiveAbilitySources().map(s => `${s.ability.name}${s.passive ? " (innate)" : ""}`),
    moves: p.getMoveset().map(m => `${m?.getName()} ${m?.ppUsed}/${m?.getMovePp()}`),
    status: p.status ? StatusEffect[p.status.effect] : null,
    tags: p.summonData.tags.map(t => BattlerTagType[t.tagType]),
    spriteKey: p.getSpriteKey(),
    textureLoaded: globalScene.textures.exists(p.getSpriteKey()),
  };
}

const live = {
  /** Field state: both sides, weather, terrain, arena tags, phase and UI mode. */
  state() {
    const arena = globalScene.arena;
    return {
      phase: globalScene.phaseManager.getCurrentPhase()?.phaseName,
      wave: globalScene.currentBattle?.waveIndex,
      turn: globalScene.currentBattle?.turn,
      weather: arena.weather ? WeatherType[arena.weather.weatherType] : null,
      terrain: arena.terrain?.terrainType ?? null,
      arenaTags: arena.tags.map(t => `${t.tagType}:${t.side}${"layers" in t ? `x${(t as { layers: number }).layers}` : ""}`),
      player: globalScene.getPlayerField().map(describe),
      enemy: globalScene.getEnemyField().map(describe),
      party: globalScene.getPlayerParty().map(p => p.name),
    };
  },
  /** Battle messages since the last clear. */
  log(clear = false) {
    hookLog();
    const out = [...messages];
    if (clear) {
      messages.length = 0;
    }
    return out;
  },
  /** Replace a mon's moves (ids, enum keys or names). Full PP. */
  setMoves(side: Side, moves: (number | string)[], slot = 0) {
    const p = mon(side, slot);
    p.moveset = moves.map(m => new PokemonMove(moveId(m)));
    return describe(p).moves;
  },
  /**
   * Give a mon an ability for this battle (main slot; passive=true for the innate slot), as if it always had it:
   * no on-gain hooks fire. Call fireEntryAbilities to trigger its switch-in effects once.
   */
  setAbility(side: Side, ability: number | string, slot = 0, passive = false) {
    const p = mon(side, slot);
    const id = abilityId(ability);
    if (passive) {
      p.summonData.passiveAbility = id;
    } else {
      p.summonData.ability = id;
    }
    return describe(p).abilities;
  },
  /** Re-run the entry (post-summon) abilities of a mon, as if it just switched in. */
  fireEntryAbilities(side: Side, slot = 0) {
    hookLog();
    applyAbAttrs("PostSummonAbAttr", { pokemon: mon(side, slot) });
    return true;
  },
  /** In the command menu: use move index `moveIndex` (target defaults to the game's choice). Resolves at the next command menu or after `timeoutMs`. */
  async useMove(moveIndex = 0, timeoutMs = 30000) {
    hookLog();
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase?.phaseName !== "CommandPhase") {
      throw new Error(`__erLive.useMove: not in the command menu (phase ${phase?.phaseName})`);
    }
    const before = messages.length;
    (phase as CommandPhase).handleCommand(Command.FIGHT, moveIndex);
    await live.waitFor(() => {
      const now = globalScene.phaseManager.getCurrentPhase();
      return now?.phaseName === "CommandPhase" && now !== phase;
    }, timeoutMs);
    return { messages: messages.slice(before), state: live.state() };
  },
  /** Add a new mon to the player's party (not on the field). */
  async addToParty(speciesRef: number, level = 100, formIndex = 0) {
    const p = globalScene.addPlayerPokemon(getPokemonSpecies(speciesRef), level, undefined, formIndex);
    await p.loadAssets();
    globalScene.getPlayerParty().push(p);
    globalScene.updateModifiers(true);
    return describe(p);
  },
  /** Heal both fields to full and clear status and stat stages (battler tags stay). */
  reset() {
    for (const p of [...globalScene.getPlayerField(), ...globalScene.getEnemyField()]) {
      p.hp = p.getMaxHp();
      p.resetStatus(false, false, false, false);
      p.summonData.statStages.fill(0);
      p.updateInfo();
    }
    return live.state();
  },
  /** Simulated damage (no random roll, no crit) of `move` from `attacker` side's lead to the other side's lead. */
  damage(move: number | string, attacker: Side = "player") {
    const source = mon(attacker);
    const target = mon(attacker === "player" ? "enemy" : "player");
    const r = target.getAttackDamage({ source, move: allMoves[moveId(move)], simulated: true });
    return { damage: r.damage, hp: target.hp, maxHp: target.getMaxHp() };
  },
  /** Abilities and moves with ids in [min, max] (name and description), to list new content. */
  catalog(min: number, max = Number.MAX_SAFE_INTEGER) {
    const pick = (list: ({ id: number; name: string; description?: string; effect?: string } | undefined)[]) =>
      list.filter(x => x && x.id >= min && x.id <= max).map(x => ({ id: x!.id, name: x!.name, text: x!.description ?? x!.effect ?? "" }));
    return { abilities: pick(allAbilities as never), moves: pick(allMoves as never) };
  },
  waitFor(cond: () => boolean, timeoutMs = 30000): Promise<boolean> {
    const start = performance.now();
    return new Promise(resolve => {
      const tick = () => {
        if (cond()) {
          resolve(true);
        } else if (performance.now() - start > timeoutMs) {
          resolve(false);
        } else {
          setTimeout(tick, 100);
        }
      };
      tick();
    });
  },
  scene: () => globalScene,
};

export function registerLiveTestHooks(): void {
  (window as unknown as { __erLive?: typeof live }).__erLive = live;
}
