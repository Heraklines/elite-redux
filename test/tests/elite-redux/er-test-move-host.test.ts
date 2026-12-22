import { getStagingTestMoveId, initCustomMoves } from "#data/elite-redux/move-studio/init-custom-moves";
import customMoves from "../../../src/data/elite-redux/er-custom-moves.json";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("?testMove= host check", () => {
  const [slug, blueprint] = Object.entries(customMoves as Record<string, { id: number }>)[0];
  beforeAll(() => {
    initCustomMoves();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const idOn = (hostname: string) => {
    vi.stubEnv("DEV", false);
    vi.stubGlobal("location", { hostname, search: `?testMove=${slug}` });
    return getStagingTestMoveId();
  };

  it("is off on the production site", () => {
    expect(idOn("elite-redux.pages.dev")).toBeNull();
  });

  it.each(["elite-redux-staging.pages.dev", "abc.elite-redux-staging.pages.dev", "localhost"])("works on %s", host => {
    expect(idOn(host)).toBe(blueprint.id);
  });
});
