/**
 * Marks a stat raise a Pokemon gave itself with a move (Swords Dance, Power-Up Punch), so abilities that react only to
 * move boosts (War Goddess) can tell them from ability or item boosts (Speed Boost, Moxie, Weakness Policy).
 * The mark holds each raised stat with the stage it had before the move. A stat phase matches only when its stat is
 * still marked and the stage really moved, so a stat already at +6 (Dragon Dance with Attack capped) is skipped while
 * the other stat still counts. Each stat is used once (the move's stat phases run one stat at a time).
 * Leaf module: no imports, so move.ts and ability files can both use it.
 */
const pending = new WeakMap<object, { turn: string; before: Map<number, number> }>();

const turnKey = (wave: number | undefined, turn: number | undefined): string => `${wave}:${turn}`;

export function markMoveSelfBoost(
  pokemon: object,
  wave: number | undefined,
  turn: number | undefined,
  stats: readonly number[],
  stageOf: (stat: number) => number,
): void {
  pending.set(pokemon, { turn: turnKey(wave, turn), before: new Map(stats.map(s => [s, stageOf(s)])) });
}

export function hasMoveSelfBoost(
  pokemon: object,
  wave: number | undefined,
  turn: number | undefined,
  stats: readonly number[],
  stageOf: (stat: number) => number,
): boolean {
  const mark = pending.get(pokemon);
  return (
    mark?.turn === turnKey(wave, turn)
    && stats.length > 0
    && stats.every(s => mark.before.has(s) && mark.before.get(s) !== stageOf(s))
  );
}

export function takeMoveSelfBoost(
  pokemon: object,
  wave: number | undefined,
  turn: number | undefined,
  stats: readonly number[],
  stageOf: (stat: number) => number,
): boolean {
  if (!hasMoveSelfBoost(pokemon, wave, turn, stats, stageOf)) {
    return false;
  }
  const mark = pending.get(pokemon)!;
  for (const s of stats) {
    mark.before.delete(s);
  }
  return true;
}
