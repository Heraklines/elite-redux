import { afterEach, describe, expect, it, vi } from "vitest";
import biomeCatalog from "../../editor/data/biome-catalog.json";
import vocabulary from "../../editor/data/vocabulary.json";
import customMoves from "../../src/data/elite-redux/er-custom-moves.json";
import { validateCustomMovesDelta } from "../../src/data/elite-redux/move-studio/validate-move";
import { validateWorld, type WorldBiomeSnapshot } from "../../src/data/elite-redux/world-studio/er-world-core";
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

const [slug, move] = Object.entries(customMoves)[0] as [string, object];

describe("clearing a field through /save", () => {
  it("drops chargeText a move no longer has", async () => {
    const res = await save(
      "custom-moves",
      { [slug]: { ...move, chargeText: "charging" } },
      { [slug]: { ...move, chargeText: undefined } },
    );
    expect(res.body.error).toBeUndefined();
    expect(res.written[slug].chargeText).toBeUndefined();
  });

  it("keeps a biome override's bgm: null", async () => {
    const existing = { schema: 1, meta: {}, biomes: { PLAINS: { bgm: "plains", trainerChance: 4 } } };
    const res = await save("biome-overrides", existing, { schema: 1, biomes: { PLAINS: { bgm: null } } });
    expect(res.body.error).toBeUndefined();
    expect(res.written.biomes.PLAINS).toEqual({ bgm: null, trainerChance: 4 });
  });
});

const mon = (id: number) => ({
  id,
  name: "Testcat",
  slug: "editor-testcat",
  types: ["FIRE", null],
  baseStats: [70, 95, 60, 80, 60, 105],
  abilities: ["Blaze", "", ""],
  innates: [],
});

describe("checking the merged file", () => {
  it("rejects a second custom mon on a taken id but still saves the first", async () => {
    const existing = { SPECIES_A: mon(60110) };
    const clash = await save("custom-mons", existing, { SPECIES_B: mon(60110) });
    expect(clash.status).toBe(400);
    expect(clash.body.error).toContain("duplicate mon id 60110");
    expect(clash.written).toBeUndefined();
    const edit = await save("custom-mons", existing, { SPECIES_A: { ...mon(60110), name: "Renamed" } });
    expect(edit.status).toBe(200);
    expect(edit.written.SPECIES_A.name).toBe("Renamed");
  });

  it("judges each duplicate on its own in an already clashing file", async () => {
    const existing = { SPECIES_A: mon(60110), SPECIES_B: mon(60110) };
    const added = await save("custom-mons", existing, { SPECIES_C: mon(60113), SPECIES_D: mon(60113) });
    expect(added.status).toBe(400);
    expect(added.body.error).toContain("duplicate mon id 60113");

    const twice = { ...existing, SPECIES_C: mon(60111), SPECIES_D: mon(60111) };
    expect((await save("custom-mons", twice, { SPECIES_B: mon(60112) })).status).toBe(200);

    const three = { ...existing, SPECIES_C: mon(60110) };
    expect((await save("custom-mons", three, { SPECIES_A: mon(60112) })).status).toBe(200);
  });

  it("blocks a revert that puts a mon back on an id taken since", async () => {
    // The commit deleted A; B was then created on the same id.
    const files: Record<string, object> = { parent: { SPECIES_A: mon(60110) }, sha: {}, b: { SPECIES_B: mon(60110) } };
    let writes = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        writes++;
        return Response.json({ commit: { sha: "next" } });
      }
      if (url.includes("/commits/")) {
        return Response.json({ sha: "sha", parents: [{ sha: "parent" }], commit: { message: "delete A" } });
      }
      const ref = new URL(url).searchParams.get("ref") as string;
      const content = Buffer.from(JSON.stringify(files[ref === "b" || ref === "parent" ? ref : "sha"]));
      return Response.json({ sha: "head", encoding: "base64", content: content.toString("base64") });
    });
    const response = await worker.fetch(
      new Request("https://er-editor-api.test/history/revert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "pw", sha: "abcdef1", fileKey: "custom-mons" }),
      }),
      env,
    );
    expect(((await response.json()) as any).error).toContain("duplicate mon id 60110");
    expect(response.status).toBe(400);
    expect(writes).toBe(0);
  });

  it("accepts the shipped move file as a whole", () => {
    expect(validateCustomMovesDelta(customMoves, vocabulary as never)).toEqual({ ok: true });
  });

  it("rejects a move id another slug already uses", async () => {
    const res = await save("custom-moves", { [slug]: move }, { "other-slug": { ...move, slug: "other-slug" } });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("duplicate move id");
  });

  it("accepts the shipped biome catalog as it is", () => {
    const biomes = biomeCatalog.biomes.map(b => ({ ...b, biomeId: b.id }) as unknown as WorldBiomeSnapshot);
    expect(validateWorld(biomes).errors).toEqual([]);
  });

  it("rejects a biome edit that cuts a biome off, and saves a harmless one", async () => {
    const empty = { schema: 1, meta: {}, biomes: {} };
    // Town then only leads to Plains, and Plains only back to Town, stranding the rest of the map.
    const cut = await save("biome-overrides", empty, {
      schema: 1,
      biomes: { TOWN: { biomeLinks: [1] }, PLAINS: { biomeLinks: [0] } },
    });
    expect(cut.status).toBe(400);
    expect(cut.body.error).toContain("unreachable");
    const fine = await save("biome-overrides", empty, { schema: 1, biomes: { PLAINS: { trainerChance: 4 } } });
    expect(fine.status).toBe(200);
  });
});
