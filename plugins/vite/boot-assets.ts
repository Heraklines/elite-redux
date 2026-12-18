import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { HtmlTagDescriptor, Plugin } from "vite";

// Paths double as Git sparse-checkout patterns. Keep the pack independent of
// gameplay code and asset revision so unchanged bytes survive a redeploy.
export function bootAssets(root: string): Plugin {
  const fonts = new Map<string, string>();
  const tags: HtmlTagDescriptor[] = [];
  return {
    name: "redux-boot-assets",
    apply: "build",
    buildStart() {
      tags.length = 0;
      const emit = (name: string, bytes: Buffer, extension: string) => {
        const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
        const fileName = `assets/${name}-${hash}.${extension}`;
        this.emitFile({ type: "asset", fileName, source: bytes });
        return "./" + fileName;
      };
      const boot: Record<string, string> = {};
      const battle: Record<string, string> = {};
      const entries = readFileSync("deploy/boot-assets.txt", "utf8").trim().split(/\r?\n/);
      for (const entry of entries) {
        const pattern = entry.slice(1);
        const paths = pattern.includes("*") ? globSync(pattern, { cwd: root }).sort() : [pattern];
        if (paths.length === 0) {
          throw new Error(`No boot assets for ${entry}`);
        }
        for (const file of paths) {
          const path = file.replaceAll("\\", "/");
          const bytes = readFileSync(join(root, path));
          if (bytes.length === 0 || bytes.toString("ascii", 0, 8) === "version ") {
            throw new Error(`Empty asset or unresolved Git LFS pointer: ${path}`);
          }
          if (/\.[ot]tf$/.test(path)) {
            fonts.set("./" + path, emit(path.slice(6, -4), bytes, path.slice(-3)));
          } else {
            if (path.endsWith(".json")) {
              JSON.parse(bytes.toString("utf8"));
            }
            const target = path.includes("/battle_anims/") ? battle : boot;
            target[path] = bytes.toString("base64");
          }
        }
      }
      for (const [name, files] of Object.entries({ boot, battle })) {
        const href = emit(name, gzipSync(JSON.stringify(files)), "bin");
        tags.push({
          tag: "link",
          attrs: {
            rel: "preload",
            as: "fetch",
            crossorigin: "anonymous",
            href,
            id: name + "-pack",
            fetchpriority: name === "boot" ? "auto" : "low",
          },
        });
      }
    },
    transformIndexHtml(html) {
      for (const [path, href] of fonts) {
        if (html.includes(path)) {
          html = html.replaceAll(path, href);
          tags.push({ tag: "link", attrs: { rel: "preload", as: "font", crossorigin: "anonymous", href } });
        }
        tags.push({ tag: "meta", attrs: { name: path, content: href } });
      }
      return { html, tags };
    },
  };
}
