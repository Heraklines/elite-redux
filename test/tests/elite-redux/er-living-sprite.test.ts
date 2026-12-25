import {
  canPreemptErSpriteAnim,
  computeErSpriteTimeScale,
  ErSpriteAnimPriority,
  getErAmbientIdleDelayMs,
  getErPhaserAnimDurationMs,
  getErPhaserAnimRemainingMs,
  hasErAmbientIdleClips,
  hasErClip,
  hasErHurtClip,
  pickErAmbientIdleKey,
  pickErAttackClipKey,
  pickErCelebrationClipKey,
  pickErHurtClipKey,
  pickErStarterPreviewIdleKey,
  resolveErRestingIdleKey,
  shouldChainErAmbientIdle,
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
    expect(pickErStarterPreviewIdleKey("pkmn__133", null, has)).toBeNull();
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
    expect(pickErHurtClipKey("pkmn__133", null, has, () => 0.5)).toBe("pkmn__133__hurt");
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

  it("enforces reactive battle preemption while locking terminal clips and gating ambient fidgets", () => {
    // Resting (-1) allows everything
    expect(canPreemptErSpriteAnim(-1, ErSpriteAnimPriority.AMBIENT)).toBe(true);
    expect(canPreemptErSpriteAnim(-1, ErSpriteAnimPriority.COMBAT)).toBe(true);

    // Ambient never interrupts any active clip
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.AMBIENT, ErSpriteAnimPriority.AMBIENT)).toBe(false);
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.REACTION, ErSpriteAnimPriority.AMBIENT)).toBe(false);
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.COMBAT, ErSpriteAnimPriority.AMBIENT)).toBe(false);

    // Sequential battle events ALWAYS preempt older non-terminal clips (multi-hit hurt, attack->victory, endure->berry)
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.AMBIENT, ErSpriteAnimPriority.COMBAT)).toBe(true);
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.COMBAT, ErSpriteAnimPriority.COMBAT)).toBe(true);
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.COMBAT, ErSpriteAnimPriority.REACTION)).toBe(true);
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.HIGH_COMBAT, ErSpriteAnimPriority.REACTION)).toBe(true);
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.HIGH_COMBAT, ErSpriteAnimPriority.COMBAT)).toBe(true);

    // Terminal (`faint` / `switch_out`) stays locked against stray non-terminal events
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.TERMINAL, ErSpriteAnimPriority.AMBIENT)).toBe(false);
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.TERMINAL, ErSpriteAnimPriority.REACTION)).toBe(false);
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.TERMINAL, ErSpriteAnimPriority.COMBAT)).toBe(false);
    expect(canPreemptErSpriteAnim(ErSpriteAnimPriority.TERMINAL, ErSpriteAnimPriority.TERMINAL)).toBe(true);
  });

  it("scales combat timeScale cleanly with gameSpeed and MoveAnim duration while keeping ambient at 1x", () => {
    // Ambient fidgets always stay at 1.0x even at 5x battle speed
    expect(computeErSpriteTimeScale("ambient", 5, 1600)).toBe(1);

    // Quick Attack (650ms MoveAnim) + 680ms Eevee clip syncs right around 1.09x at 1x, ~3.27x at 3x
    const qa1x = computeErSpriteTimeScale("attack", 1, 680, 650);
    expect(qa1x).toBeGreaterThanOrEqual(1.05);
    expect(qa1x).toBeLessThanOrEqual(1.2);
    const qa3x = computeErSpriteTimeScale("attack", 3, 680, 650);
    expect(qa3x).toBeGreaterThanOrEqual(3.1);
    expect(qa3x).toBeLessThanOrEqual(3.5);

    // Legacy 2600ms 4-clip attack auto-accelerates cleanly without exceeding clamp
    const legacy1x = computeErSpriteTimeScale("attack", 1, 2600, 650);
    expect(legacy1x).toBe(2.6);
    const legacy5x = computeErSpriteTimeScale("attack", 5, 2600, 650);
    expect(legacy5x).toBe(6.5);

    // Hurt clips scale cleanly with gameSpeed
    expect(computeErSpriteTimeScale("hurt", 1, 560)).toBe(1);
    expect(computeErSpriteTimeScale("hurt", 3, 560)).toBe(3);
    expect(computeErSpriteTimeScale("hurt", 2, 1120)).toBe(4);
  });

  it("computes Phaser animation durations from frame arrays and msPerFrame fallbacks", () => {
    expect(getErPhaserAnimDurationMs({ frames: [{ duration: 50 }, { duration: 75 }, { duration: 60 }] })).toBe(185);
    expect(getErPhaserAnimDurationMs({ frames: [{}, {}, {}], msPerFrame: 100 })).toBe(300);
    expect(getErPhaserAnimDurationMs(null)).toBe(0);
  });

  it("cycles Starter Select living idle clips through the full shuffle-bag before repeating", () => {
    const has = makeHas(["idle_fidget", "idle_groom", "idle_prance", "pet"]);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      const next = pickErStarterPreviewIdleKey("pkmn__133", seen, has, () => 0);
      expect(next).not.toBeNull();
      expect(seen).not.toContain(next);
      seen.push(next as string);
    }
    expect(seen).toHaveLength(4);
  });

  it("strictly gates partial, 4-clip, and static mons without bleeding living choreography", () => {
    // Partial mon: only has `physical`, missing `special`, `status`, `hurt`, `faint`, `switch_out`
    const partialHas = makeHas(["physical"]);
    expect(hasErHurtClip("pkmn__133", partialHas)).toBe(false);
    expect(hasErClip("pkmn__133", "faint", partialHas)).toBe(false);
    expect(hasErClip("pkmn__133", "switch_out", partialHas)).toBe(false);
    expect(hasErAmbientIdleClips("pkmn__133", partialHas)).toBe(false);
    expect(pickErCelebrationClipKey("pkmn__133", partialHas)).toBeNull();
    expect(pickErAttackClipKey("pkmn__133", MoveCategory.PHYSICAL, 98, null, partialHas)).toBe("pkmn__133__physical");
    expect(pickErAttackClipKey("pkmn__133", MoveCategory.SPECIAL, 129, null, partialHas)).toBeNull();
    expect(pickErAttackClipKey("pkmn__133", MoveCategory.STATUS, 45, null, partialHas)).toBeNull();

    // Living mon with full clips passes exact capability checks
    const livingHas = makeHas(["hurt_physical", "hurt_status", "faint", "victory"]);
    expect(hasErHurtClip("pkmn__133", livingHas)).toBe(true);
    expect(hasErHurtClip("pkmn__133", makeHas(["hurt_status"]))).toBe(true);
    expect(pickErHurtClipKey("pkmn__133", MoveCategory.STATUS, livingHas)).toBe("pkmn__133__hurt_status");
    expect(hasErClip("pkmn__133", "faint", livingHas)).toBe(true);
    expect(pickErCelebrationClipKey("pkmn__133", livingHas)).toBe("pkmn__133__victory");
  });

  it("scales expressive reactions sub-linearly at 5x speed and computes remaining lead-in duration", () => {
    // Tier 3 reaction scales with sqrt(gameSpeed) (~2.24x at 5x, never frantic 5x)
    const react5x = computeErSpriteTimeScale("reaction", 5, 820);
    expect(react5x).toBeGreaterThanOrEqual(2.1);
    expect(react5x).toBeLessThanOrEqual(2.4);

    // Remaining ms helper for seamless MovePhase -> MoveEffectPhase lead-in handoff
    const anim = { frames: [{ duration: 50 }, { duration: 60 }, { duration: 90 }, { duration: 80 }] };
    expect(getErPhaserAnimRemainingMs(anim, 0)).toBe(280);
    expect(getErPhaserAnimRemainingMs(anim, 2)).toBe(170);
    expect(getErPhaserAnimRemainingMs(anim, 99)).toBe(80);
  });

  it("chains 3-5 ambient living idles before taking a brief neutral base-idle breath", () => {
    // Low RNG chains up to 5 consecutive clips, then always pauses for a breath
    expect(shouldChainErAmbientIdle(0, () => 0.99)).toBe(true);
    expect(shouldChainErAmbientIdle(1, () => 0.5)).toBe(true);
    expect(shouldChainErAmbientIdle(2, () => 0.5)).toBe(true);
    expect(shouldChainErAmbientIdle(3, () => 0.5)).toBe(true);
    expect(shouldChainErAmbientIdle(4, () => 0.2)).toBe(true);
    expect(shouldChainErAmbientIdle(4, () => 0.9)).toBe(false);
    expect(shouldChainErAmbientIdle(5, () => 0.0)).toBe(false);

    // Neutral breath delays stay crisp (< 1.1s battle, < 0.9s UI) so base idle never dominates
    expect(getErAmbientIdleDelayMs("battle", true, () => 0)).toBe(550);
    expect(getErAmbientIdleDelayMs("battle", true, () => 0.999)).toBe(949);
    expect(getErAmbientIdleDelayMs("battle", false, () => 0)).toBe(650);
    expect(getErAmbientIdleDelayMs("battle", false, () => 0.999)).toBe(1049);
    expect(getErAmbientIdleDelayMs("ui", true, () => 0)).toBe(300);
    expect(getErAmbientIdleDelayMs("ui", false, () => 0.999)).toBe(849);
  });
});
