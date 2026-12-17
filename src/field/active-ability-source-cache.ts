/**
 * Reuse active-ability resolution while a caller performs a read-only batch of
 * combat simulations against one immutable field state. Damage previews ask the
 * same battlers about their abilities many times; resolving every innate and
 * every field-suppression gate again for each simulated target was the dominant
 * double/triple-battle telemetry cost. Speed sorts use it the same way: one sort
 * reads every battler's effective Speed several times and changes nothing.
 *
 * The cache is deliberately scoped to the synchronous callback. Ordinary battle
 * code never retains it across a state change, and nested preview batches share
 * the outer scope.
 *
 * Kept in its own module (not `pokemon.ts`) so `utils/speed-order` can use it without an import cycle.
 */
export function withPokemonActiveAbilitySourceCache<T>(read: () => T): T {
  if (activeAbilitySourceCache) {
    return read();
  }
  activeAbilitySourceCache = new WeakMap();
  try {
    return read();
  } finally {
    activeAbilitySourceCache = null;
  }
}

/** Per-battler, per-`ignoreOverride` source lists; `null` outside a scope. Values are owned by `pokemon.ts`. */
let activeAbilitySourceCache: WeakMap<object, Map<boolean, readonly unknown[]>> | null = null;

/** The cache of the current scope, or `null` when no scope is open. */
export function getActiveAbilitySourceCache(): WeakMap<object, Map<boolean, readonly unknown[]>> | null {
  return activeAbilitySourceCache;
}
