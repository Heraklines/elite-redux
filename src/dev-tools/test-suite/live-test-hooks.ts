// Dev-only hooks for testing new content by hand in a running battle (browser console or an automated driver).
// window.__erLive: read the field, set moves and abilities, use a move, re-fire entry abilities, add party members,
// and read every battle message since the last clear. Registered with __erGigaSpawn by the Gigatriage scenarios.
import { PLAYER_PARTY_MAX_SIZE } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { PostSummonActivateAbilityPhase } from "#app/phases/post-summon-activate-ability-phase";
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
import { UI } from "#ui/ui";
import { getPokemonSpecies } from "#utils/pokemon-utils";

type Side = "player" | "enemy";

const messages: string[] = [];
/** How many messages the cap has dropped, so a mark taken before an action still finds that action's lines. */
let dropped = 0;
const mark = (): number => dropped + messages.length;
const since = (m: number): string[] => messages.slice(Math.max(0, m - dropped));
/** Battle messages kept for log(); the oldest drop past this so a long dev session doesn't grow it forever. */
const MAX_MESSAGES = 500;
let logHooked = false;

// Patched on the class at registration: the scene's ui does not exist yet when the dev tools install.
function hookLog(): void {
  if (logHooked) {
    return;
  }
  logHooked = true;
  const original = UI.prototype.showText;
  UI.prototype.showText = function (this: UI, text: string, ...rest: unknown[]) {
    if (text) {
      messages.push(String(text));
      if (messages.length > MAX_MESSAGES) {
        messages.shift();
        dropped++;
      }
    }
    return (original as (...a: unknown[]) => unknown).call(this, text, ...rest);
  } as UI["showText"];
}

/** The running CommandPhase, or a clear error naming the caller. */
function commandPhase(who: string): CommandPhase {
  const phase = globalScene.phaseManager.getCurrentPhase();
  if (phase?.phaseName !== "CommandPhase") {
    throw new Error(`__erLive.${who}: not in the command menu (phase ${phase?.phaseName})`);
  }
  return phase as CommandPhase;
}

/** Send a command through the real CommandPhase.handleCommand; throws when the game rejects it. */
function submit(command: Command, index: number, who: string): { phase: CommandPhase; before: number } {
  const phase = commandPhase(who);
  const before = mark();
  if (!phase.handleCommand(command, index)) {
    throw new Error(`__erLive.${who}: the game rejected the command (index ${index}; no PP, trapped, or invalid)`);
  }
  return { phase, before };
}

/** Wait for a new command menu, or throw naming the phase and UI handler it is stuck in. */
async function untilNextCommand(phase: CommandPhase, who: string, timeoutMs: number): Promise<void> {
  const ok = await live.waitFor(() => {
    const now = globalScene.phaseManager.getCurrentPhase();
    return now?.phaseName === "CommandPhase" && now !== phase;
  }, timeoutMs);
  if (!ok) {
    const handler = globalScene.ui.getHandler()?.constructor?.name;
    throw new Error(
      `__erLive.${who}: timed out after ${timeoutMs} ms (phase ${globalScene.phaseManager.getCurrentPhase()?.phaseName}, handler ${handler})`,
    );
  }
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
      arenaTags: arena.tags.map(
        t => `${t.tagType}:${t.side}${"layers" in t ? `x${(t as { layers: number }).layers}` : ""}`,
      ),
      player: globalScene.getPlayerField().map(describe),
      enemy: globalScene.getEnemyField().map(describe),
      party: globalScene.getPlayerParty().map(p => p.name),
    };
  },
  /** Battle messages since the last clear. */
  log(clear = false) {
    const out = [...messages];
    if (clear) {
      messages.length = 0;
      dropped = 0;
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
  /** Give a mon the no-effect ability Ball Fetch, so a damage comparison is not skewed by its own ability. */
  baseline(side: Side, slot = 0) {
    return live.setAbility(side, AbilityId.BALL_FETCH, slot);
  },
  /**
   * Re-run the entry abilities of a mon as the game does on switch-in: queue a PostSummonActivateAbilityPhase per
   * source, then end the command phase so the queue runs (messages, stat changes) and a fresh command menu opens.
   */
  async fireEntryAbilities(side: Side, slot = 0, timeoutMs = 30000) {
    const p = mon(side, slot);
    const phase = commandPhase("fireEntryAbilities");
    const before = mark();
    const pm = globalScene.phaseManager;
    for (const source of p.getActiveAbilitySources()) {
      if (source.ability.hasAttr("PostSummonAbAttr")) {
        pm.unshiftPhase(
          new PostSummonActivateAbilityPhase(
            p.getBattlerIndex(),
            source.ability.postSummonPriority,
            source.passiveSlot,
          ),
        );
      }
    }
    pm.unshiftNew("CommandPhase", globalScene.getPlayerField().indexOf(phase.getPokemon()));
    phase.end();
    await untilNextCommand(phase, "fireEntryAbilities", timeoutMs);
    return { messages: since(before), state: live.state() };
  },
  /** Send a move from the command menu and return at once; throws when the game rejects it (for external drivers that press through prompts). */
  sendMove(moveIndex = 0) {
    submit(Command.FIGHT, moveIndex, "sendMove");
    return true;
  },
  /** In the command menu: use move index `moveIndex` (target defaults to the game's choice). Resolves at the next command menu; throws on a rejected move or a timeout. */
  async useMove(moveIndex = 0, timeoutMs = 30000) {
    const { phase, before } = submit(Command.FIGHT, moveIndex, "useMove");
    await untilNextCommand(phase, "useMove", timeoutMs);
    return { messages: since(before), state: live.state() };
  },
  /** In the command menu: switch to party slot `partyIndex` (a benched, unfainted mon). Resolves at the next command menu. */
  async switchTo(partyIndex: number, timeoutMs = 30000) {
    const target = globalScene.getPlayerParty()[partyIndex];
    if (!target || partyIndex < globalScene.currentBattle.getBattlerCount() || !target.isAllowedInBattle()) {
      throw new Error(`__erLive.switchTo: party slot ${partyIndex} is not a benched, usable Pokemon`);
    }
    const { phase, before } = submit(Command.POKEMON, partyIndex, "switchTo");
    await untilNextCommand(phase, "switchTo", timeoutMs);
    return { messages: since(before), state: live.state() };
  },
  /** Add a new mon to the player's party (not on the field). Throws when the party is full. */
  async addToParty(speciesRef: number, level = 100, formIndex = 0) {
    if (globalScene.getPlayerParty().length >= PLAYER_PARTY_MAX_SIZE) {
      throw new Error(`__erLive.addToParty: the party already has ${PLAYER_PARTY_MAX_SIZE} Pokemon`);
    }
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
      list
        .filter(x => x && x.id >= min && x.id <= max)
        .map(x => ({ id: x!.id, name: x!.name, text: x!.description ?? x!.effect ?? "" }));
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
  hookLog();
  (window as unknown as { __erLive?: typeof live }).__erLive = live;
}
