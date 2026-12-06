/**
 * Real-time wait (ms) after a battle message finishes typing.
 * Game speed shortens `callbackDelay` (e.g. 1500 ms becomes 150 ms at 10x); the Text Speed
 * setting is a floor on that wait that game speed never shortens.
 * @returns `null` when no floor applies, so callers keep the normal game-speed-scaled delay
 */
export function getMessageHoldMs(callbackDelay: number, gameSpeed: number, minHoldMs: number): number | null {
  if (!callbackDelay || minHoldMs <= 0) {
    return null;
  }
  return Math.max(Math.ceil(callbackDelay / gameSpeed), minHoldMs);
}
