import { glob, readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";

const DIST_DIR = "dist";
const MAX_FILES = 20_000;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const LARGE_ASSET_DIRS = ["audio", "battle-anims", "battle-anims-er", "fonts", "images"];

async function countFiles(dir) {
  let count = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      count += await countFiles(fullPath);
    } else if (entry.isFile()) {
      count += 1;
    }
  }
  return count;
}

async function findOversizeFiles(dir) {
  const oversizeFiles = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      oversizeFiles.push(...(await findOversizeFiles(fullPath)));
    } else if (entry.isFile()) {
      const info = await stat(fullPath);
      if (info.size > MAX_FILE_BYTES) {
        oversizeFiles.push({ path: fullPath, size: info.size });
      }
    }
  }
  return oversizeFiles;
}

async function exists(dir) {
  try {
    await readdir(dir);
    return true;
  } catch {
    return false;
  }
}

if (!(await exists(DIST_DIR))) {
  throw new Error("dist/ does not exist; run the build before checking the Cloudflare Pages payload.");
}

const fileCount = await countFiles(DIST_DIR);
const oversizeFiles = await findOversizeFiles(DIST_DIR);
const presentLargeDirs = [];
for (const dir of LARGE_ASSET_DIRS) {
  if (await exists(join(DIST_DIR, dir))) {
    presentLargeDirs.push(dir);
  }
}

if (fileCount > MAX_FILES || presentLargeDirs.length > 0 || oversizeFiles.length > 0) {
  const largeDirMessage =
    presentLargeDirs.length > 0 ? ` Large asset directories in dist/: ${presentLargeDirs.join(", ")}.` : "";
  const oversizeMessage =
    oversizeFiles.length > 0
      ? ` Oversize files: ${oversizeFiles.map(f => `${f.path} (${(f.size / 1024 / 1024).toFixed(1)} MiB)`).join(", ")}.`
      : "";
  throw new Error(
    `Cloudflare Pages payload has ${fileCount} files; limit is ${MAX_FILES}.${largeDirMessage}${oversizeMessage} `
      + "Large assets must stay in er-assets/jsDelivr, not dist/.",
  );
}

if (process.env.ER_ASSETS_HOST === "r2") {
  const base = (process.env.ER_ASSETS_R2_BASE || "https://assets.pkex.uk").trim().replace(/\/+$/, "");
  const redirects = await readFile(join(DIST_DIR, "_redirects"), "utf8");
  const revision = process.env.ER_ASSETS_SHA?.trim();
  const targets = redirects
    .split(/\r?\n/)
    .filter(line => line.startsWith("/"))
    .map(line => line.split(/\s+/)[1]);
  if (
    !targets.length
    || targets.some(url => !url.startsWith(`${base}/`) || (revision && !url.endsWith(`?v=${revision}`)))
  ) {
    throw new Error("Expected all asset redirects to use the configured R2 origin and revision.");
  }
  let foundBase = false;
  for await (const path of glob("**/*.{js,html,css,json}", { cwd: DIST_DIR })) {
    const text = await readFile(join(DIST_DIR, path), "utf8");
    if (/\.r2\.dev\b/i.test(text)) {
      throw new Error(`Development R2 hostname in dist/${path}`);
    }
    if (path.endsWith(".js") && text.includes(base)) {
      foundBase = true;
    }
  }
  if (!foundBase) {
    throw new Error("Missing R2 origin in Vite bundle. Check VITE_ASSET_BASE_URL.");
  }
}

console.log(`Cloudflare Pages payload check passed: ${fileCount} files in dist/.`);
