import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../workers/er-editor-api/src/index";

const env = {
  GITHUB_TOKEN: "test-github-token",
  GITHUB_REPO: "example/repo",
  GITHUB_BRANCH: "test",
  EDITOR_PASSWORD: "test-password",
  ALLOWED_ORIGIN: "*",
};

afterEach(() => vi.unstubAllGlobals());

const file = (data: unknown) => new Response(JSON.stringify({ sha: "abc", content: btoa(JSON.stringify(data)) }));

async function save(delta: unknown, retiredPutStatus = 200) {
  const puts: { path: string; data: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const path = url.split("/contents/")[1].split("?")[0];
    const retired = path.endsWith("er-retired-ids.json");
    if (init?.method === "PUT") {
      puts.push({ path, data: JSON.parse(atob(JSON.parse(String(init.body)).content)) });
      return new Response("{}", { status: retired ? retiredPutStatus : 200 });
    }
    return retired
      ? new Response("", { status: 404 })
      : file({ SPECIES_EDITOR_A: { id: 60001 }, SPECIES_EDITOR_B: { id: 60002 } });
  });
  const response = await worker.fetch(
    new Request("https://er-editor-api.test/save", {
      method: "POST",
      body: JSON.stringify({ password: env.EDITOR_PASSWORD, file: "custom-mons", delta }),
    }),
    env,
  );
  return { response, puts };
}

describe("deleted ids are retired", () => {
  it("records the highest deleted id before committing the delete", async () => {
    const { response, puts } = await save({ SPECIES_EDITOR_B: null });
    expect(response.status).toBe(200);
    expect(puts.map(p => p.path.split("/").pop())).toEqual(["er-retired-ids.json", "er-custom-mons.json"]);
    expect(puts[0].data).toEqual({ "custom-mons": 60002 });
  });

  it("does not delete when the id cannot be recorded", async () => {
    const { response, puts } = await save({ SPECIES_EDITOR_B: null }, 500);
    expect(response.status).toBe(502);
    expect(puts).toHaveLength(1);
  });
});
