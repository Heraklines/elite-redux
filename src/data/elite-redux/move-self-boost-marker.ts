/**
 * Marks a stat raise a Pokemon gave itself with a move (Swords Dance, Power-Up Punch), so abilities that react only to
 * move boosts (War Goddess) can tell them from ability or item boosts (Speed Boost, Moxie, Weakness Policy).
 * Leaf module: no imports, so move.ts and ability files can both use it.
 */
const pending = new WeakMap<object, string>();

export function moveSelfBoostKey(wave: number | undefined, turn: number | undefined, stats: readonly number[]): string {
  return `${wave}:${turn}:${[...stats].sort((a, b) => a - b).join(",")}`;
}

export function markMoveSelfBoost(pokemon: object, key: string): void {
  pending.set(pokemon, key);
}

export function hasMoveSelfBoost(pokemon: object, key: string): boolean {
  return pending.get(pokemon) === key;
}

export function takeMoveSelfBoost(pokemon: object, key: string): boolean {
  if (pending.get(pokemon) !== key) {
    return false;
  }
  pending.delete(pokemon);
  return true;
}
