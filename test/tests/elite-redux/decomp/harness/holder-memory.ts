/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Per-holder memory for the L1 attr differential. The original attr and its rebuild are evaluated one after the other on the
// SAME world, so whatever the first one writes about the holder is read by the second: Aftermath's apply arms its turn memory and
// adds the Sturdy tag, and the rebuild then takes the "later sub-hit" branch (the value apply leaves is 1 for the original, 0 for
// the rebuild) although the two attrs are the same rule. `HolderMemory` marks the world after the grid state is set and rewinds
// it after each side, so both sides start from the same memory and nothing carries over to the next evaluation.
//
// What a class can remember about a Pokemon, and what is rewound:
//   * the battle data objects of the holder and the foe (summonData with its tags and stat stages, battleData, waveData, turnData,
//     tempSummonData, customPokemonData): every own field, the contents of every array, Set and Map field, and the own fields of
//     the objects in those arrays (a tag's turn count, a received attack), plus hp and status;
//   * every `WeakMap` entry keyed by the holder or the foe (the codebase's per-holder memory: ARMED_TURN, the once-per-wave and
//     once-per-turn ledgers of the ER abilities). While a mark is open, `set` and `delete` of such entries are journalled and
//     rewound in reverse order. The values themselves are not copied: a class that mutates a stored object in place is not
//     rewound (none of the per-holder ledgers does; each stores a fresh value).

import { Pokemon } from "#field/pokemon";

/** The Pokemon fields where battle memory lives. */
const MEMORY_FIELDS = [
  "summonData",
  "battleData",
  "waveData",
  "turnData",
  "tempSummonData",
  "customPokemonData",
  "status",
] as const;

type Container = unknown[] | Set<unknown> | Map<unknown, unknown>;

function isContainer(value: unknown): value is Container {
  return Array.isArray(value) || value instanceof Set || value instanceof Map;
}

function sameEntries(container: Container, saved: readonly unknown[]): boolean {
  if (Array.isArray(container)) {
    if (container.length !== saved.length) {
      return false;
    }
    for (let index = 0; index < saved.length; index++) {
      if (container[index] !== saved[index]) {
        return false;
      }
    }
    return true;
  }
  if (container.size !== saved.length) {
    return false;
  }
  if (container instanceof Set) {
    for (const value of saved) {
      if (!container.has(value)) {
        return false;
      }
    }
    return true;
  }
  for (const [key, value] of saved as [unknown, unknown][]) {
    if (!container.has(key) || container.get(key) !== value) {
      return false;
    }
  }
  return true;
}

/** The number of own enumerable keys (as Object.keys counts them), without building the array. */
function ownKeyCount(target: object): number {
  let count = 0;
  for (const key in target) {
    if (Object.hasOwn(target, key)) {
      count++;
    }
  }
  return count;
}

function putEntries(container: Container, saved: readonly unknown[]): void {
  if (Array.isArray(container)) {
    container.length = 0;
    container.push(...saved);
  } else if (container instanceof Set) {
    container.clear();
    for (const value of saved) {
      container.add(value);
    }
  } else {
    container.clear();
    for (const [key, value] of saved as [unknown, unknown][]) {
      container.set(key, value);
    }
  }
}

/** The own fields of one object (and, one level down, of the objects held in its array fields), restorable in place. */
class FieldSnapshot {
  private readonly keys: string[];
  private readonly values: unknown[];
  private readonly containers: [Container, unknown[]][] = [];
  private readonly elements: FieldSnapshot[] = [];

  constructor(
    private readonly target: Record<string, unknown>,
    nested: boolean,
  ) {
    this.keys = Object.keys(target);
    this.values = this.keys.map(key => target[key]);
    for (const value of this.values) {
      if (!isContainer(value)) {
        continue;
      }
      this.containers.push([value, value instanceof Map ? [...value.entries()] : [...value]]);
      if (nested && Array.isArray(value)) {
        for (const element of value) {
          if (typeof element === "object" && element !== null && !(element instanceof Pokemon)) {
            this.elements.push(new FieldSnapshot(element as Record<string, unknown>, false));
          }
        }
      }
    }
  }

  restore(): void {
    const { target, keys, values } = this;
    for (let index = 0; index < keys.length; index++) {
      if (target[keys[index]] !== values[index]) {
        target[keys[index]] = values[index];
      }
    }
    // A key the object did not have at the mark (an own field added later) is removed again.
    if (ownKeyCount(target) !== keys.length) {
      const known = new Set(keys);
      for (const key of Object.keys(target)) {
        if (!known.has(key)) {
          delete target[key];
        }
      }
    }
    for (const [container, saved] of this.containers) {
      if (!sameEntries(container, saved)) {
        putEntries(container, saved);
      }
    }
    for (const element of this.elements) {
      element.restore();
    }
  }
}

interface PokemonSnapshot {
  readonly mon: Pokemon;
  readonly hp: number;
  readonly fields: readonly unknown[];
  readonly data: readonly (FieldSnapshot | undefined)[];
}

interface JournalEntry {
  readonly map: WeakMap<WeakKey, unknown>;
  readonly key: WeakKey;
  readonly had: boolean;
  readonly value: unknown;
}

// The native WeakMap methods, taken before any journal is installed.
const WEAK_MAP = WeakMap.prototype as WeakMap<WeakKey, unknown>;
const { set: nativeSet, delete: nativeDelete, has: nativeHas, get: nativeGet } = WEAK_MAP;

/**
 * Marks and rewinds the memory of the given Pokemon. `open` installs the WeakMap journal for one synchronous run of the differential,
 * `close` removes it; `mark` snapshots the current state, `rewind` puts it back (as often as needed).
 */
export class HolderMemory {
  private readonly watched: ReadonlySet<object>;
  private readonly journal: JournalEntry[] = [];
  /**
   * The (map, key) pairs already in the journal since the last mark or rewind. Only the first write of a pair keeps the value
   * to rewind to, and the engine rewrites the same entries many times per evaluation (getPassiveAbilities resets three
   * per-Pokemon WeakMaps on every call), so later writes are not journalled again.
   */
  private readonly journalled = new Map<WeakMap<WeakKey, unknown>, Set<WeakKey>>();
  private snapshots: PokemonSnapshot[] = [];

  constructor(private readonly mons: readonly Pokemon[]) {
    this.watched = new Set(mons);
  }

  open(): void {
    const { journal, journalled, watched } = this;
    const note = (map: WeakMap<WeakKey, unknown>, key: WeakKey): void => {
      if (!watched.has(key)) {
        return;
      }
      let keys = journalled.get(map);
      if (keys === undefined) {
        keys = new Set();
        journalled.set(map, keys);
      } else if (keys.has(key)) {
        return;
      }
      keys.add(key);
      journal.push({ map, key, had: nativeHas.call(map, key), value: nativeGet.call(map, key) });
    };
    WEAK_MAP.set = function (this: WeakMap<WeakKey, unknown>, key: WeakKey, value: unknown) {
      note(this, key);
      return nativeSet.call(this, key, value);
    };
    WEAK_MAP.delete = function (this: WeakMap<WeakKey, unknown>, key: WeakKey) {
      note(this, key);
      return nativeDelete.call(this, key);
    };
  }

  close(): void {
    WEAK_MAP.set = nativeSet;
    WEAK_MAP.delete = nativeDelete;
    this.journal.length = 0;
    this.journalled.clear();
  }

  /** Takes the current memory as the state every `rewind` returns to; the journal starts empty. */
  mark(): void {
    this.journal.length = 0;
    this.journalled.clear();
    this.snapshots = this.mons.map(mon => {
      const fields = MEMORY_FIELDS.map(field => (mon as unknown as Record<string, unknown>)[field]);
      return {
        mon,
        hp: mon.hp,
        fields,
        data: fields.map(value =>
          typeof value === "object" && value !== null
            ? new FieldSnapshot(value as Record<string, unknown>, true)
            : undefined,
        ),
      };
    });
  }

  rewind(): void {
    const { journal } = this;
    for (let index = journal.length - 1; index >= 0; index--) {
      const { map, key, had, value } = journal[index];
      if (had) {
        nativeSet.call(map, key, value);
      } else {
        nativeDelete.call(map, key);
      }
    }
    journal.length = 0;
    this.journalled.clear();
    for (const { mon, hp, fields, data } of this.snapshots) {
      const record = mon as unknown as Record<string, unknown>;
      mon.hp = hp;
      for (let index = 0; index < MEMORY_FIELDS.length; index++) {
        if (record[MEMORY_FIELDS[index]] !== fields[index]) {
          record[MEMORY_FIELDS[index]] = fields[index];
        }
        data[index]?.restore();
      }
    }
  }
}
