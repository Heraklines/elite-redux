// When an experimental variant palette fails to load, the plain file is tried. The fallback used to wait on the
// in-flight entry of the load it was part of, so summons, evolutions and form changes hung for good.
// Uses the test setup's file-backed cachedFetch: `1.json` exists as a plain palette and not under `exp/`.
import { populateVariantColorCache, variantColorCache } from "#sprites/variant";
import { describe, expect, it } from "vitest";

describe("populateVariantColorCache experimental fallback", () => {
  it("falls back to the plain file and fills the cache", async () => {
    await populateVariantColorCache("fallback-ok", true, "1");
    expect(variantColorCache["fallback-ok"]).toBeDefined();
  });

  it("resolves when both files fail", async () => {
    await populateVariantColorCache("fallback-fail", true, "no-such-sprite");
    expect(variantColorCache["fallback-fail"]).toBeUndefined();
    // The failed load left no in-flight entry behind, so a later call fetches again.
    await populateVariantColorCache("fallback-fail", false, "1");
    expect(variantColorCache["fallback-fail"]).toBeDefined();
  });
});
