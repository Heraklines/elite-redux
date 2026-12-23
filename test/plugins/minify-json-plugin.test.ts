import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { minifyPublicJsonFiles } from "../../plugins/vite/vite-minify-json-plugin";

describe("JSON minify plugin", () => {
  let root: string;

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const build = async (locale: string) => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "minify-json-"));
    fs.mkdirSync(path.join(root, "assets"));
    fs.mkdirSync(path.join(root, "locales"));
    fs.writeFileSync(path.join(root, "locales", "menu.json"), locale);
    vi.spyOn(process, "cwd").mockReturnValue(root);
    const plugin = minifyPublicJsonFiles() as any;
    plugin.configResolved({ logger: { info: () => {}, error: () => {} }, mode: "production" });
    await plugin.generateBundle({ dir: path.join(root, "dist") });
    return () =>
      plugin.closeBundle.call({
        error: (message: string) => {
          throw new Error(message);
        },
      });
  };

  it("fails the build and names the broken file", async () => {
    expect(await build("{ oops")).toThrow("menu.json");
  });

  it("lets a clean build through", async () => {
    expect(await build('{ "a": 1 }')).not.toThrow();
  });
});
