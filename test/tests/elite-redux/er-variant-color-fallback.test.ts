// When an experimental variant palette fails to load, the plain file is tried. The fallback used to wait on the
// in-flight entry of the load it was part of, so summons, evolutions and form changes hung for good.
import { populateVariantColorCache, variantColorCache } from "#sprites/variant";
import * as fetchUtils from "#utils/fetch-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

const reply = (ok: boolean) =>
  ({
    ok,
    url: "x",
    status: ok ? 200 : 404,
    statusText: "",
    json: async () => ({ 1: { aaaaaa: "bbbbbb" } }),
  }) as Response;

describe("populateVariantColorCache experimental fallback", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("falls back to the plain file and fills the cache", async () => {
    const fetch = vi
      .spyOn(fetchUtils, "cachedFetch")
      .mockResolvedValueOnce(reply(false))
      .mockResolvedValue(reply(true));
    await populateVariantColorCache("fallback-ok", true, "1");
    expect(variantColorCache["fallback-ok"]).toBeDefined();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("resolves when both fail and fetches again later", async () => {
    const fetch = vi.spyOn(fetchUtils, "cachedFetch").mockResolvedValue(reply(false));
    await populateVariantColorCache("fallback-fail", true, "1");
    await populateVariantColorCache("fallback-fail", false, "1");
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
