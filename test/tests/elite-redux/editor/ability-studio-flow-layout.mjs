/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Layout check of the Ability Studio's Flow view in the REAL editor (editor/index.html) in a headless Chrome: with a
// rule's inspector open, nothing of the diagram (no node, no wire end) and not the "What players read" box may sit
// under the inspector. Every ability is checked at 1280x800, a sample at 1440x900. The library rail starts open.
// Prints one line, `RESULT:{...}`; ability-studio-flow.browser.test.ts asserts on it.
//
//   node test/tests/elite-redux/editor/ability-studio-flow-layout.mjs [screenshot-dir]
//
// The editor folder is served locally; every request to the outside world is answered locally (JSON as `{}`, the
// rest refused), so the run is offline and the text box shows its fallback font.
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { chromium } from "playwright";

const EDITOR_DIR = resolve(process.cwd(), "editor");
const SHOTS = process.argv[2] || "";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
};
/** Abilities shown in the screenshots: one rule, many rules, and one with an Unpack-ready rule. */
const SHOWN = [
  [22, "intimidate"],
  [5186, "archmage"],
  [136, "multiscale"],
];

function serve() {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
    const file = join(EDITOR_DIR, path === "" ? "index.html" : path);
    if (!file.startsWith(EDITOR_DIR)) {
      response.writeHead(403).end();
      return;
    }
    try {
      response
        .writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" })
        .end(readFileSync(file));
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise(done => server.listen(0, "127.0.0.1", () => done({ server, port: server.address().port })));
}

/** Google Chrome when installed, else Playwright's browser, else the newest headless shell in Playwright's cache. */
async function launch() {
  for (const options of [{ channel: "chrome" }, {}]) {
    try {
      return await chromium.launch(options);
    } catch {
      // try the next one
    }
  }
  const cache = join(homedir(), ".cache/ms-playwright");
  const shell = existsSync(cache)
    ? readdirSync(cache)
        .filter(name => name.startsWith("chromium_headless_shell-"))
        .sort()
        .pop()
    : undefined;
  if (!shell) {
    throw new Error("no Chrome or Playwright browser is installed");
  }
  return chromium.launch({
    executablePath: join(cache, shell, "chrome-headless-shell-linux64/chrome-headless-shell"),
    args: ["--disable-gpu", "--disable-dev-shm-usage"],
  });
}

/** In the page: what of the diagram and the text box lies under the open inspector (empty when nothing does). */
function covered() {
  const inspector = document.querySelector(".ers .insp");
  if (!inspector || inspector.hidden) {
    return ["the inspector did not open"];
  }
  const edge = inspector.getBoundingClientRect().left;
  const out = [];
  const check = (selector, what) =>
    document.querySelectorAll(selector).forEach(element => {
      const box = element.getBoundingClientRect();
      if (box.width > 0 && box.right > edge + 0.5) {
        out.push(`${what} ends at x=${Math.round(box.right)}, the inspector starts at x=${Math.round(edge)}`);
      }
    });
  check(".ers .stage .nd, .ers .stage .nc", "a diagram node");
  check(".ers .stage .wires .port", "a wire end");
  check(".ers .band .b-text .gbox", "the 'What players read' box");
  return out;
}

/** Two frames: the diagram's wires are drawn in the frame after a render. (The page runs with reduced motion, so the
 * nodes are measured where they end up, not while they glide there.) */
const settle = page =>
  page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));

/** Opens ability `id` with its first rule's inspector open (or none) and returns what is under the inspector. */
async function open(page, id, withInspector) {
  await page.evaluate(
    ([abilityId, inspect]) => {
      const S = window.erAbilityStudio.flowStudio();
      S.state.open = [];
      S.state.sel = null;
      S.openAbility(abilityId);
      const first = S.get(abilityId).rules[0];
      if (inspect && first) {
        S.select(first.uid);
      }
    },
    [id, withInspector],
  );
  await settle(page);
  return withInspector ? page.evaluate(covered) : [];
}

const { server, port } = await serve();
const browser = await launch();
const problems = [];
const checked = {};
try {
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
  }
  const page = await (
    await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" })
  ).newPage();
  page.on("pageerror", error => problems.push(`page error: ${String(error.message).split("\n")[0]}`));
  // ER_FONTS=1 lets the web font through (for screenshots); the check itself runs offline.
  const fonts = process.env.ER_FONTS === "1" ? /^https:\/\/fonts\.(googleapis|gstatic)\.com\// : null;
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => {
    const url = route.request().url();
    if (fonts?.test(url)) {
      return route.continue();
    }
    return /\.json/.test(url)
      ? route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
      : route.abort();
  });
  await page.addInitScript(() => localStorage.setItem("ers.lib.open", "1"));
  await page.goto(`http://127.0.0.1:${port}/index.html`);
  await page.waitForFunction(() => window.erAbilityStudio?.available?.(), null, { timeout: 120_000 });
  await page.click("[data-tab='abilities']");
  await page.click("[data-ability-mode='studio']");
  await page.waitForSelector(".ers .ers-view tr[data-act='open']");
  const ids = await page.evaluate(() =>
    window.erAbilityStudio
      .flowStudio()
      .D.abilities.filter(ability => ability.r.length > 0)
      .map(ability => ability.id),
  );
  for (const [width, height, sample] of [
    [1280, 800, ids],
    [1440, 900, ids.filter((_id, index) => index % 20 === 0)],
  ]) {
    const size = `${width}x${height}`;
    await page.setViewportSize({ width, height });
    for (const id of sample) {
      for (const problem of await open(page, id, true)) {
        problems.push(`${size} ability #${id}: ${problem}`);
      }
    }
    checked[size] = sample.length;
    if (SHOTS) {
      for (const [id, name] of SHOWN) {
        await open(page, id, false);
        await page.evaluate(() => {
          scrollTo(0, 0);
          return document.fonts.ready.then(() => undefined);
        });
        await page.screenshot({ path: join(SHOTS, `flow-${name}-${size}.png`) });
        await open(page, id, true);
        await page.screenshot({ path: join(SHOTS, `flow-${name}-inspector-${size}.png`) });
      }
    }
  }
} finally {
  await browser.close();
  server.close();
}
process.stdout.write(`RESULT:${JSON.stringify({ checked, problems })}\n`);
