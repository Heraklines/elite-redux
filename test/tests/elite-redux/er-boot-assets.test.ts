import { battleAssetsReady, bootAsset, clearBootAssets, prepareBootAssets } from "#utils/boot-assets";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";

function links() {
  vi.stubGlobal("document", { querySelector: (selector: string) => ({ href: selector }) });
}
describe("same-origin startup files", () => {
  afterEach(() => {
    clearBootAssets();
    vi.unstubAllGlobals();
  });

  it("uses the same data for relative and pinned paths and releases it after preload", async () => {
    links();
    const get = vi.fn(async (url: string) => {
      const name = url === "link#boot-pack" ? "images/types.json" : "audio/battle_anims/test.wav";
      const bytes = gzipSync(JSON.stringify({ [name]: Buffer.from("Aé").toString("base64") }));
      return new Response(new Uint8Array(bytes));
    });
    vi.stubGlobal("fetch", get);
    await prepareBootAssets(path => "cdn/" + path + "?v=1");
    await battleAssetsReady;
    expect(get).toHaveBeenCalledTimes(2);
    const file = bootAsset("cdn/images/types.json?v=1");
    expect(file?.type).toBe("application/json");
    expect(await file?.text()).toBe("Aé");
    expect(bootAsset("cdn/./images/types.json?v=1")).toBe(file);
    expect(bootAsset("cdn/images/types.json?v=2")).toBeUndefined();
    expect(bootAsset("cdn/audio/battle_anims/test.wav?v=1")?.type).toBe("audio/wav");
    clearBootAssets();
    expect(bootAsset("cdn/images/types.json?v=1")).toBeUndefined();
  });

  it("leaves individual asset requests available for a 404 or an HTML error page", async () => {
    links();
    const get = vi.fn(
      async (url: string) => new Response("<html>bad route</html>", { status: url === "link#boot-pack" ? 404 : 200 }),
    );
    vi.stubGlobal("fetch", get);
    await prepareBootAssets(path => path);
    await battleAssetsReady;
    expect(get).toHaveBeenCalledTimes(2);
    expect(bootAsset("images/types.json")).toBeUndefined();
  });
});
