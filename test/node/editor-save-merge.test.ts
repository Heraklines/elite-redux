import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../workers/er-editor-api/src/index";

const env = {
  GITHUB_TOKEN: "t",
  GITHUB_REPO: "o/r",
  GITHUB_BRANCH: "b",
  EDITOR_PASSWORD: "pw",
  ALLOWED_ORIGIN: "*",
} as never;

afterEach(() => vi.unstubAllGlobals());

/** POST /save against a repo whose file holds `existing`; returns the response and the committed file. */
async function save(file: string, existing: unknown, delta: unknown) {
  let written: any;
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      written = JSON.parse(Buffer.from(JSON.parse(String(init.body)).content, "base64").toString("utf8"));
      return Response.json({ commit: { sha: "next" } });
    }
    return Response.json({ sha: "head", content: Buffer.from(JSON.stringify(existing)).toString("base64") });
  });
  const response = await worker.fetch(
    new Request("https://er-editor-api.test/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "pw", file, delta }),
    }),
    env,
  );
  return { status: response.status, body: (await response.json()) as any, written };
}

const move = (id: number, extra: object = {}) => ({
  version: 1,
  id,
  name: "Test Move",
  description: "A test move.",
  type: "FIRE",
  category: "SPECIAL",
  power: 60,
  accuracy: 100,
  pp: 10,
  priority: 0,
  target: "NEAR_OTHER",
  ...extra,
});

describe("clearing a field through /save", () => {
  it("drops chargeText a move no longer has", async () => {
    const res = await save("custom-moves", { mv: move(7001, { chargeText: "charging" }) }, { mv: move(7001) });
    expect(res.body.error).toBeUndefined();
    expect(res.written.mv.chargeText).toBeUndefined();
  });

  it("keeps a biome override's bgm: null", async () => {
    const existing = { schema: 1, meta: {}, biomes: { PLAINS: { bgm: "plains", trainerChance: 4 } } };
    const res = await save("biome-overrides", existing, { schema: 1, biomes: { PLAINS: { bgm: null } } });
    expect(res.body.error).toBeUndefined();
    expect(res.written.biomes.PLAINS).toEqual({ bgm: null, trainerChance: 4 });
  });
});
