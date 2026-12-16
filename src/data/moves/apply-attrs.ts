/*
 * Module holding functions to apply move attributes.
 * Must not import anything that is not a type.
 */

import type { Pokemon } from "#field/pokemon";
import type { Move, MoveAttr } from "#moves/move";
import type { ChargingMove, MoveAttrFilter, MoveAttrString } from "#types/move-types";

/** The Pokemon whose move's own effects are being applied right now (null outside move attrs). */
let moveEffectUser: Pokemon | null = null;

/**
 * The user of the move whose attributes are applying right now, so a stat change can tell a move's own
 * effect (Swords Dance, Curse, a Power Herb charge) from an ability reacting to it (Stamina, Moxie).
 */
export function getMoveEffectUser(): Pokemon | null {
  return moveEffectUser;
}

/** Run `fn` with {@linkcode getMoveEffectUser} answering `user`. */
export function withMoveEffectUser<T>(user: Pokemon | null, fn: () => T): T {
  const previous = moveEffectUser;
  moveEffectUser = user;
  try {
    return fn();
  } finally {
    moveEffectUser = previous;
  }
}

function applyMoveAttrsInternal(
  attrFilter: MoveAttrFilter,
  user: Pokemon | null,
  target: Pokemon | null,
  move: Move,
  args: any[],
): void {
  withMoveEffectUser(user, () =>
    move.attrs.filter(attr => attrFilter(attr)).forEach(attr => attr.apply(user, target, move, args)),
  );
}

function applyMoveChargeAttrsInternal(
  attrFilter: MoveAttrFilter,
  user: Pokemon | null,
  target: Pokemon | null,
  move: ChargingMove,
  args: any[],
): void {
  withMoveEffectUser(user, () =>
    move.chargeAttrs.filter(attr => attrFilter(attr)).forEach(attr => attr.apply(user, target, move, args)),
  );
}

export function applyMoveAttrs(
  attrType: MoveAttrString,
  user: Pokemon | null,
  target: Pokemon | null,
  move: Move,
  ...args: any[]
): void {
  applyMoveAttrsInternal((attr: MoveAttr) => attr.is(attrType), user, target, move, args);
}

export function applyFilteredMoveAttrs(
  attrFilter: MoveAttrFilter,
  user: Pokemon,
  target: Pokemon | null,
  move: Move,
  ...args: any[]
): void {
  applyMoveAttrsInternal(attrFilter, user, target, move, args);
}

export function applyMoveChargeAttrs(
  attrType: MoveAttrString,
  user: Pokemon | null,
  target: Pokemon | null,
  move: ChargingMove,
  ...args: any[]
): void {
  applyMoveChargeAttrsInternal((attr: MoveAttr) => attr.is(attrType), user, target, move, args);
}
