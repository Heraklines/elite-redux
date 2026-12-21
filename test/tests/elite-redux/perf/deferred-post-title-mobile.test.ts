import { buildDeferredPostTitleTasks } from "#data/elite-redux/er-deferred-assets";
import { describe, expect, it } from "vitest";

describe("post-title prefetch task list", () => {
  const opts = { shopKeepers: ["baker", "clerk_f", "scientist_f"] };
  const keys = (mobile: boolean) => buildDeferredPostTitleTasks({ ...opts, mobile }).map(t => t.key);

  it("desktop still prefetches Tier 2 (non-starting biomes, shopkeepers)", () => {
    const desktop = keys(false);
    expect(desktop).toContain("cave_bg");
    expect(desktop).toContain("scientist_f");
    expect(desktop).not.toContain("baker"); // boot shopkeeper
  });

  it("mobile keeps Tier 1 but drops every Tier-2 biome and shopkeeper asset", () => {
    const mobile = keys(true);
    const desktop = keys(false);
    expect(mobile).not.toContain("cave_bg");
    expect(mobile).not.toContain("scientist_f");
    expect(mobile.some(k => /_(bg|a|b|b_[123])$/.test(k))).toBe(false);
    expect(mobile).toContain("end_m");
    expect(mobile).toContain("menu");
    expect(mobile.length).toBeGreaterThan(50);
    expect(desktop.length).toBeGreaterThan(mobile.length + 100);
    // mobile list is an exact prefix of the desktop list: Tier 1 is untouched
    expect(desktop.slice(0, mobile.length)).toEqual(mobile);
  });
});
