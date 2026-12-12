import {
  hasErAmbientIdleClips,
  pickErAmbientIdleKey,
  pickErAttackClipKey,
  pickErHurtClipKey,
  resolveErRestingIdleKey,
} from "#data/elite-redux/er-living-sprite";
import { MoveCategory } from "#enums/move-category";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import { describe, expect, it } from "vitest";

describe("er-living-sprite situational clip selectors", () => {
  const makeHas = (clips: string[]) => {
    const set = new Set(clips.map(c => `pkmn__133__${c}`));
    return (k: string) => set.has(k);
  };

  it("returns baseKey cleanly for standard 4-clip atlases without living clips", () => {
    const has = makeHas(["physical", "special", "status"]);
    expect(hasErAmbientIdleClips("pkmn__133", has)).toBe(false);
    expect(
      resolveErRestingIdleKey({ hpRatio: 0.1, status: StatusEffect.SLEEP, confused: true }, "pkmn__133", has),
    ).toBe("pkmn__133");
    expect(pickErAttackClipKey("pkmn__133", MoveCategory.PHYSICAL, 98, null, has)).toBe("pkmn__133__physical");
    expect(pickErHurtClipKey("pkmn__133", MoveCategory.PHYSICAL, has)).toBeNull();
  });

  it("resolves resting idle clips by status -> confusion -> low HP priority", () => {
    const has = makeHas(["sleep", "frozen", "paralyzed", "burned", "poisoned", "confused", "low_hp"]);
    expect(
      resolveErRestingIdleKey({ hpRatio: 0.1, status: StatusEffect.SLEEP, confused: true }, "pkmn__133", has),
    ).toBe("pkmn__133__sleep");
    expect(
      resolveErRestingIdleKey({ hpRatio: 0.5, status: StatusEffect.FREEZE, confused: false }, "pkmn__133", has),
    ).toBe("pkmn__133__frozen");
    expect(
      resolveErRestingIdleKey({ hpRatio: 0.5, status: StatusEffect.TOXIC, confused: false }, "pkmn__133", has),
    ).toBe("pkmn__133__poisoned");
    expect(resolveErRestingIdleKey({ hpRatio: 0.5, status: StatusEffect.NONE, confused: true }, "pkmn__133", has)).toBe(
      "pkmn__133__confused",
    );
    expect(resolveErRestingIdleKey({ hpRatio: 0.2, status: null, confused: false }, "pkmn__133", has)).toBe(
      "pkmn__133__low_hp",
    );
    expect(resolveErRestingIdleKey({ hpRatio: 0.8, status: null, confused: false }, "pkmn__133", has)).toBe(
      "pkmn__133",
    );
  });

  it("prefers exact move:<id> override and avoids repeating generic attack variants", () => {
    const has = makeHas(["move:98", "physical", "physical_2", "physical_3"]);
    expect(pickErAttackClipKey("pkmn__133", MoveCategory.PHYSICAL, 98, null, has)).toBe("pkmn__133__move:98");
    const picked = pickErAttackClipKey("pkmn__133", MoveCategory.PHYSICAL, 999, "pkmn__133__physical", has, () => 0);
    expect(picked).toBe("pkmn__133__physical_2");
  });

  it("splits physical vs special hurt clips with fallback to standard hurt", () => {
    const has = makeHas(["hurt", "hurt_physical", "hurt_special"]);
    expect(pickErHurtClipKey("pkmn__133", MoveCategory.PHYSICAL, has, () => 0.5)).toBe("pkmn__133__hurt_physical");
    expect(pickErHurtClipKey("pkmn__133", MoveCategory.SPECIAL, has, () => 0.5)).toBe("pkmn__133__hurt_special");
    expect(pickErHurtClipKey("pkmn__133", MoveCategory.PHYSICAL, has, () => 0.1)).toBe("pkmn__133__hurt");
  });

  it("suppresses playful ambient fidgets when afflicted or at low HP and respects player-only look_trainer", () => {
    const has = makeHas(["idle_look_trainer", "weather_snow"]);
    expect(hasErAmbientIdleClips("pkmn__133", has)).toBe(true);
    expect(
      pickErAmbientIdleKey(
        {
          hpRatio: 0.2,
          status: null,
          confused: false,
          weather: WeatherType.SNOW,
          facingBoss: false,
          inCommandMenu: false,
          menuIdleMs: 0,
          highFriendship: true,
          isPlayer: true,
        },
        "pkmn__133",
        null,
        has,
      ),
    ).toBeNull();

    // Enemy Eevee should never pick idle_look_trainer
    const enemyPick = pickErAmbientIdleKey(
      {
        hpRatio: 1,
        status: null,
        confused: false,
        weather: WeatherType.NONE,
        facingBoss: false,
        inCommandMenu: false,
        menuIdleMs: 0,
        highFriendship: false,
        isPlayer: false,
      },
      "pkmn__133",
      null,
      makeHas(["idle_look_trainer"]),
    );
    expect(enemyPick).toBeNull();
  });
});
