/**
 * Ids of ability-internal move clones (Forewarn's Future Sight copy 9500, Death Omen's Grave Glimpse copy 9501).
 * They exist only so an ability can queue a fixed-power hit, so random move pools must never hand them out.
 * Leaf module: no imports.
 */
export const INTERNAL_MOVE_IDS: ReadonlySet<number> = new Set([9500, 9501]);
