/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Builds the party-icon atlas of the Ability Studio: one cell (both animation frames, 32x64, like the in-game party
// icon) for every Pokemon that holds an ability, plus every Pokemon in the usage statistics when they are given.
//
//   node scripts/elite-redux/build-studio-icons.mjs --sprites <er-assets>/images/pokemon/elite-redux \
//     [--stats <species-stats.json>] [--out editor/data]
//
// Reads editor/data/species-abilities.json (who holds an ability) and editor/data/all-species.json (names and sprite
// slugs). Writes <out>/studio-icons.webp (or .png when WebP would change pixels) and <out>/studio-icons.json:
//   { src, cols, rows, w, h, i: { "<species name>": cell index } }
// The studio fetches the JSON (and the image) only when it first shows an icon. Uses the repo's playwright with the
// newest installed headless shell when its own browser build is not downloaded.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const option = name => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
const SPRITES = option("sprites");
const STATS = option("stats");
const OUT = resolve(option("out") ?? "editor/data");
if (!SPRITES) {
  console.error(
    "usage: build-studio-icons.mjs --sprites <er-assets>/images/pokemon/elite-redux [--stats <file>] [--out <dir>]",
  );
  process.exit(2);
}
const readJson = file => JSON.parse(readFileSync(file, "utf8"));
const speciesAbilities = readJson(resolve("editor/data/species-abilities.json"));
const allSpecies = readJson(resolve("editor/data/all-species.json"));

// The names the studio shows: holders are named like editor/ability-studio-model.js names them (all-species.json,
// else the species id); usage rows use the title-cased slug of species-stats.json.
const byId = new Map(allSpecies.map(entry => [String(entry.id), entry]));
const slugOf = new Map(allSpecies.filter(entry => entry.slug).map(entry => [entry.name, entry.slug]));
const want = new Set();
for (const [id, slots] of Object.entries(speciesAbilities)) {
  const ids = [slots.ability1, slots.ability2, slots.hidden, ...(slots.innates ?? [])];
  if (ids.some(ability => ability != null && ability !== 0)) {
    want.add(byId.get(id)?.name ?? id);
  }
}
if (STATS) {
  const title = slug =>
    slug
      .split("_")
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  for (const [slug, entry] of Object.entries(readJson(STATS).species ?? {})) {
    if ((entry.topAbilities ?? []).some(ability => ability?.name && ability.sample >= 5)) {
      want.add(title(slug));
    }
  }
}

const has = slug => existsSync(join(SPRITES, slug, "icon.png"));
function findSlug(name) {
  const known = slugOf.get(name);
  if (known && has(known)) {
    return known;
  }
  const base = name
    .toLowerCase()
    .replace(/[’'.:]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const words = base.split("-");
  const underscored = words.join("_");
  const candidates = [
    base,
    underscored,
    words.slice(1).concat(words[0]).join("_"),
    words.filter(word => word !== "partner" && word !== "paldea").join("_"),
    underscored.replace(/_mega(_[xy])?$/, ""),
    words.at(-1),
    words[0],
  ];
  return candidates.find(candidate => candidate && has(candidate)) ?? null;
}

const slugs = [];
const cellOf = new Map();
const index = {};
const missing = [];
for (const name of [...want].sort()) {
  const slug = findSlug(name);
  if (!slug) {
    missing.push(name);
    continue;
  }
  if (!cellOf.has(slug)) {
    cellOf.set(slug, slugs.length);
    slugs.push(slug);
  }
  index[name] = cellOf.get(slug);
}
const COLS = 48;
const W = 32;
const H = 64;
const rows = Math.ceil(slugs.length / COLS);
const uris = slugs.map(
  slug => `data:image/png;base64,${readFileSync(join(SPRITES, slug, "icon.png")).toString("base64")}`,
);

const { chromium } = createRequire(resolve("package.json"))("playwright");
let executablePath = process.env.PW_CHROMIUM;
if (!executablePath && !existsSync(chromium.executablePath())) {
  const cache = join(homedir(), ".cache/ms-playwright");
  const shell = existsSync(cache)
    ? readdirSync(cache)
        .filter(dir => dir.startsWith("chromium_headless_shell-"))
        .sort()
        .pop()
    : undefined;
  if (shell) {
    executablePath = join(cache, shell, "chrome-headless-shell-linux64/chrome-headless-shell");
  }
}
const browser = await chromium.launch({ headless: true, executablePath, args: ["--disable-gpu"] });
let atlas;
try {
  const page = await browser.newPage();
  atlas = await page.evaluate(
    async ({ uris, COLS, W, H, rows }) => {
      const canvas = document.createElement("canvas");
      canvas.width = COLS * W;
      canvas.height = rows * H;
      const g = canvas.getContext("2d");
      g.imageSmoothingEnabled = false;
      await Promise.all(
        uris.map(
          (uri, i) =>
            new Promise(done => {
              const image = new Image();
              image.onload = () => {
                const w = Math.min(image.width, W);
                const h = Math.min(image.height, H);
                g.drawImage(image, 0, 0, w, h, (i % COLS) * W, Math.floor(i / COLS) * H, w, h);
                done();
              };
              image.onerror = done;
              image.src = uri;
            }),
        ),
      );
      const webp = canvas.toDataURL("image/webp", 1);
      // Keep WebP only when every opaque pixel decodes unchanged. Half-transparent outline pixels may differ by the
      // canvas's premultiplied-alpha rounding alone; they are counted and reported, not judged.
      const differing = await new Promise(done => {
        const image = new Image();
        image.onload = () => {
          const check = document.createElement("canvas");
          check.width = canvas.width;
          check.height = canvas.height;
          const cg = check.getContext("2d");
          cg.drawImage(image, 0, 0);
          const a = g.getImageData(0, 0, canvas.width, canvas.height).data;
          const b = cg.getImageData(0, 0, canvas.width, canvas.height).data;
          const count = { opaque: 0, translucent: 0 };
          for (let i = 0; i < a.length; i += 4) {
            const same = a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2] && a[i + 3] === b[i + 3];
            if (!same && (a[i + 3] > 0 || b[i + 3] > 0)) {
              count[a[i + 3] === 255 ? "opaque" : "translucent"]++;
            }
          }
          done(count);
        };
        image.src = webp;
      });
      return { png: canvas.toDataURL("image/png"), webp, differing };
    },
    { uris, COLS, W, H, rows },
  );
} finally {
  await browser.close();
}

const useWebp = atlas.differing.opaque === 0;
const file = useWebp ? "studio-icons.webp" : "studio-icons.png";
writeFileSync(join(OUT, file), Buffer.from((useWebp ? atlas.webp : atlas.png).split(",")[1], "base64"));
writeFileSync(
  join(OUT, "studio-icons.json"),
  `${JSON.stringify({ src: file, cols: COLS, rows, w: W, h: H, i: index })}\n`,
);
console.log(
  `icons: ${slugs.length} sprites for ${Object.keys(index).length}/${want.size} names, ${rows} rows; `
    + `${file} ${(statSync(join(OUT, file)).size / 1024).toFixed(0)} KB (WebP differing pixels: `
    + `${atlas.differing.opaque} opaque, ${atlas.differing.translucent} half-transparent); `
    + `missing ${missing.length}: ${missing.slice(0, 25).join(", ")}`,
);
