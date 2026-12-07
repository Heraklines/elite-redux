import { describe, expect, it } from "vitest";
import { ArenaTagType } from "#enums/arena-tag-type";
import { PokemonType } from "#enums/pokemon-type";
import {
  ER_COMMUNITY_ITEM_CONFIG,
  ER_COMMUNITY_ITEM_KINDS,
  erCheckInKeyExtraRoomTurns,
  erDuskMaskDamageMultiplier,
  erDuskMaskIgnoresGhostImmunity,
  erHasAntiTheftLock,
  erHasLuckyClover,
  erHasShiningGlasses,
} from "#data/elite-redux/er-community-items";
import { ErCommunityItemModifier } from "#modifiers/modifier";
import { modifierTypes } from "#data/data-lists";
import type { Pokemon } from "#field/pokemon";

function makeHolder(kinds: string[]): Pokemon {
  const mods = kinds.map(k => {
    const m = Object.create(ErCommunityItemModifier.prototype) as ErCommunityItemModifier;
    (m as unknown as { kind: string }).kind = k;
    (m as unknown as { stackCount: number }).stackCount = 1;
    m.getStackCount = () => 1;
    return m;
  });
  return {
    getHeldItems: () => mods,
    getTag: () => undefined,
    findTag: () => undefined,
  } as unknown as Pokemon;
}

describe("Phase 2 approved shop items", () => {
  it("registers all 5 new held items in ER_COMMUNITY_ITEM_CONFIG and modifierTypes", () => {
    const expected = ["antiTheftLock", "duskMask", "checkInKey", "luckyClover", "shiningGlasses"] as const;
    for (const kind of expected) {
      expect(ER_COMMUNITY_ITEM_KINDS).toContain(kind);
      expect(ER_COMMUNITY_ITEM_CONFIG[kind].name.length).toBeGreaterThan(0);
    }
    expect(modifierTypes.ER_ANTI_THEFT_LOCK).toBeTypeOf("function");
    expect(modifierTypes.ER_DUSK_MASK).toBeTypeOf("function");
    expect(modifierTypes.ER_CHECK_IN_KEY).toBeTypeOf("function");
    expect(modifierTypes.ER_LUCKY_CLOVER).toBeTypeOf("function");
    expect(modifierTypes.ER_SHINING_GLASSES).toBeTypeOf("function");
    expect(modifierTypes.ER_STONE_OF_EVOLUTION).toBeTypeOf("function");
    expect(modifierTypes.ER_MEGA_STONE_CHUNK).toBeTypeOf("function");
    expect(modifierTypes.ER_PRIMAL_ORB).toBeTypeOf("function");
    expect(modifierTypes.ER_PRODIGAL_ABILITY_CAPSULE).toBeTypeOf("function");
    expect(modifierTypes.ER_ULTIMATE_ABILITY_CAPSULE).toBeTypeOf("function");
    expect(modifierTypes.ER_EVO_SPLICER).toBeTypeOf("function");
  });

  it("Dusk Mask boosts Dark/Ghost by 10% and lets Normal/Fighting hit Ghost", () => {
    const holder = makeHolder(["duskMask"]);
    expect(erDuskMaskDamageMultiplier(holder, PokemonType.DARK)).toBeCloseTo(1.1);
    expect(erDuskMaskDamageMultiplier(holder, PokemonType.GHOST)).toBeCloseTo(1.1);
    expect(erDuskMaskDamageMultiplier(holder, PokemonType.FIRE)).toBe(1);
    expect(erDuskMaskIgnoresGhostImmunity(holder, PokemonType.NORMAL, PokemonType.GHOST)).toBe(true);
    expect(erDuskMaskIgnoresGhostImmunity(holder, PokemonType.FIGHTING, PokemonType.GHOST)).toBe(true);
    expect(erDuskMaskIgnoresGhostImmunity(holder, PokemonType.GROUND, PokemonType.GHOST)).toBe(false);
  });

  it("Check-In Key adds +2 turns only to Room effects", () => {
    const holder = makeHolder(["checkInKey"]);
    expect(erCheckInKeyExtraRoomTurns(holder, ArenaTagType.TRICK_ROOM)).toBe(2);
    expect(erCheckInKeyExtraRoomTurns(holder, ArenaTagType.WONDER_ROOM)).toBe(2);
    expect(erCheckInKeyExtraRoomTurns(holder, ArenaTagType.MAGIC_ROOM)).toBe(2);
    expect(erCheckInKeyExtraRoomTurns(holder, ArenaTagType.GRAVITY)).toBe(0);
  });

  it("Anti-Theft Lock, Lucky Clover, and Shining Glasses helpers detect held items", () => {
    expect(erHasAntiTheftLock(makeHolder(["antiTheftLock"]))).toBe(true);
    expect(erHasLuckyClover(makeHolder(["luckyClover"]))).toBe(true);
    expect(erHasShiningGlasses(makeHolder(["shiningGlasses"]))).toBe(true);
    expect(erHasLuckyClover(makeHolder([]))).toBe(false);
  });
});
