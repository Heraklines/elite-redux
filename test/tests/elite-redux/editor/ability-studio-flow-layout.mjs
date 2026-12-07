/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The Ability Studio's turn board in the REAL editor (editor/index.html) in a headless Chrome.
//  - Layout: every ability at 1280x800 (a sample at 1440x900), its first card open in the inspector: no card spills
//    out of its column, nothing sits under the inspector, the palette is fully on screen, the page never scrolls.
//  - Interactions (1440x900): placing an effect by click and by drag (the columns that take it glow, the others say
//    why), the inspector's controls, the Checks pill, Try it, moving a rule to another moment and saving it, and the
//    save round trip of a new ability (save, reopen, edit, save again).
//  - Reduced motion: the same page with prefers-reduced-motion runs no animation; without it the glow and the
//    playhead animate.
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
const INTIMIDATE = 22;
const INTREPID_SWORD = 234;
// A rule that can be moved to another moment (its trigger can be taken apart).
const MOVABLE = INTREPID_SWORD;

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

/** In the page: what of the board, the inspector, the palette and the text box is clipped, covered or off screen. */
function problemsInPage() {
  const out = [];
  const side = document.querySelector(".ers .side.open");
  if (!side?.querySelector(".ins")) {
    out.push("the inspector did not open");
  }
  const edge = side ? side.getBoundingClientRect().left : innerWidth;
  for (const card of document.querySelectorAll(".ers .stage .card")) {
    const box = card.getBoundingClientRect();
    const col = card.closest(".bc").getBoundingClientRect();
    if (box.left < col.left - 0.5 || box.right > col.right + 0.5) {
      out.push(`a card spans x=${Math.round(box.left)}..${Math.round(box.right)}, outside its column`);
    }
    if (card.scrollWidth > card.clientWidth + 1) {
      out.push(`a card is clipped (${card.scrollWidth} px of content in ${card.clientWidth} px)`);
    }
  }
  const stage = document.querySelector(".ers .stage").getBoundingClientRect();
  if (stage.right > edge + 0.5) {
    out.push(`the board ends at x=${Math.round(stage.right)}, under the inspector at x=${Math.round(edge)}`);
  }
  const text = document.querySelector(".ers .ers-desc")?.getBoundingClientRect();
  if (text && text.right > edge + 0.5) {
    out.push(`the 'What players read' box ends at x=${Math.round(text.right)}, under the inspector`);
  }
  const dock = document.querySelector(".ers .dock")?.getBoundingClientRect();
  if (!dock || dock.bottom > innerHeight + 0.5 || dock.right > edge + 0.5) {
    out.push(
      `the palette is not fully on screen (${dock ? `${Math.round(dock.bottom)} of ${innerHeight}` : "missing"})`,
    );
  }
  if (document.documentElement.scrollWidth > innerWidth) {
    out.push(`the page scrolls sideways (${document.documentElement.scrollWidth} px in ${innerWidth} px)`);
  }
  if (document.documentElement.scrollHeight > innerHeight + 1) {
    out.push(`the page scrolls (${document.documentElement.scrollHeight} px in ${innerHeight} px)`);
  }
  return out;
}

const settle = page =>
  page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));

/** Opens ability `id` (its first rule in the inspector when `withRule`) and returns what is wrong with the layout. */
async function open(page, id, withRule) {
  await page.evaluate(
    ([abilityId, select]) => {
      const S = window.erAbilityStudio.flowStudio();
      S.state.open = [];
      S.state.sel = null;
      S.openAbility(abilityId);
      const first = S.get(abilityId).rules[0];
      if (select && first) {
        S.select(first.uid);
      }
    },
    [id, withRule],
  );
  await settle(page);
  return withRule ? page.evaluate(problemsInPage) : [];
}

/** A page of the editor on the Ability Studio, offline. */
async function studioPage(browser, viewport, reducedMotion, problems) {
  const page = await (await browser.newContext({ viewport, reducedMotion })).newPage();
  page.on("pageerror", error => problems.push(`page error: ${String(error.message).split("\n")[0]}`));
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
  await page.goto(`http://127.0.0.1:${port}/index.html`);
  await page.waitForFunction(() => window.erAbilityStudio?.available?.(), null, { timeout: 120_000 });
  await page.click("[data-tab='abilities']");
  await page.click("[data-ability-mode='studio']");
  await page.waitForSelector(".ers .ers-view tr[data-act='open']");
  return page;
}

const center = async (page, selector) => {
  await page.locator(selector).first().scrollIntoViewIfNeeded();
  const box = await page.locator(selector).first().boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
};

/** Clicks, drags and saves on the board; returns what did not behave. */
async function interactions(page, shot) {
  const out = [];
  const check = (ok, what) => {
    if (!ok) {
      out.push(what);
    }
  };
  const S = fn => page.evaluate(fn);
  const blockOf = id => page.evaluate(abilityId => window.erAbilityStudio.flowStudio().get(abilityId).rules[0].b, id);

  // Intimidate, its card in the inspector.
  await open(page, INTIMIDATE, false);
  await shot("intimidate");
  await page.click(".ers .card");
  await settle(page);
  check(await page.isVisible(".ers .ins .in-fu"), "Intimidate's Fear follow-up is not in the inspector");
  await shot("inspector");

  // A new ability: click a tile, the columns that take it glow, click Enter battle.
  await page.click(".ers [data-act='home']");
  await page.click(".ers [data-act='new']");
  await page.keyboard.type("Quick Start");
  await page.keyboard.press("Enter");
  const statBlock = await blockOf(INTREPID_SWORD);
  await page.click(`.ers .dock .ef[data-ef="b:${statBlock}"]`);
  check((await page.locator(".ers .bc.ok").count()) >= 1, "clicking a tile lit no column");
  const dimTitle = await page.locator(".ers .bc.no").first().getAttribute("title");
  check(!!dimTitle && dimTitle.length > 10, "a dim column does not say why");
  await page.locator(".ers .bc.no").first().hover();
  await shot("placing-click");
  await page.click(".ers .bc[data-station='enter']");
  await settle(page);
  const count = () => S(() => window.erAbilityStudio.flowStudio().realAb().rules.length);
  check((await count()) === 1, "clicking the Enter battle column did not add the rule");
  check(await page.isVisible(".ers .ins"), "the placed rule did not open in the inspector");

  // Inspector: Start from Embody Aspect's Speed, stat chips, stepper, Me / Foes.
  await page.locator(".ers .ins .from .chip", { hasText: "Speed ▲1 on me" }).first().click();
  const value = label =>
    page.evaluate(
      l =>
        window.erAbilityStudio
          .flowStudio()
          .realAb()
          .rules[0].params.find(p => p.label === l)?.value,
      label,
    );
  check((await value("Stats")) === "SPD", "Start from did not take Embody Aspect's Speed");
  await page.click(".ers .ins .ch[data-v='ATK']");
  check((await value("Stats")) === "ATK, SPD", "the Attack chip did not add Attack");
  await page.click(".ers .ins .ch[data-v='ATK']");
  await page.click(".ers .ins [data-act='bd-step'][data-d='1']");
  check((await value("Stages")) === "+2", "the stepper did not raise the stages");
  await page.click(".ers .ins [data-act='bd-step'][data-d='-1']");
  await page.click(".ers .ins .seg [data-v='No']");
  check((await value("Self Target")) === "No", "Me / Foes did not switch to the foes");
  await page.click(".ers .ins .seg [data-v='Yes']");
  await shot("new-ability-mid-build");

  // Drag a tile onto Enter battle: the ghost follows, the column says "over", the drop adds a rule. The columns that
  // take it widen once the drag starts, so the target is measured after the first move.
  const [fx, fy] = await center(page, `.ers .dock .ef[data-ef="b:${statBlock}"]`);
  await page.mouse.move(fx, fy);
  await page.mouse.down();
  await page.mouse.move(fx + 20, fy - 20, { steps: 4 });
  await page.waitForTimeout(350);
  const [tx, ty] = await center(page, ".ers .bc[data-station='enter'] .bc-drop");
  await page.mouse.move(tx, ty, { steps: 12 });
  check(await page.isVisible(".ers .dghost"), "no drag ghost follows the pointer");
  check((await page.locator(".ers.dragging .bc.over").count()) === 1, "the column under the pointer is not marked");
  await shot("drag");
  await page.mouse.up();
  await settle(page);
  check((await count()) === 2, "dropping the tile on Enter battle did not add a rule");
  if ((await count()) === 2) {
    await page.click(".ers .card[data-rule]:last-of-type [data-act='rmenu']");
    await page.click(".ers .pop [data-act='rdel']");
    check((await count()) === 1, "removing the dragged rule did not work");
  }

  // The one Checks pill: blocked (no text yet) with the count of what to look at, and it opens the checks.
  const warn = await S(() => {
    const st = window.erAbilityStudio.flowStudio();
    return st.checks(st.realAb()).filter(c => c.level === "warn").length;
  });
  check(
    (await page.locator(".ers .sh .pill[data-tab='checks']").count()) === 1
      && (await page.textContent(".ers .sh .pill[data-tab='checks']")).endsWith(`Can’t save yet · ${warn}`),
    "the Checks pill",
  );
  await page.click(".ers [data-act='write-text']");
  await page.click(".ers .sh .pill[data-tab='checks']");
  check((await page.textContent(".ers .side-h h3")) === "Checks", "the Checks pill did not open the checks");

  // Save round trip: the delta is valid, saving makes it the baseline, reopening and editing changes only that.
  const first = await S(() => window.erAbilityStudio.buildDelta());
  check(first.errors.length === 0, `Quick Start can't be saved: ${first.errors.join("; ")}`);
  const key = Object.keys(first.delta).find(k => first.delta[k].name === "Quick Start");
  check(!!key, "Quick Start is not in the pending changes");
  await S(() => window.erAbilityStudio.markSaved());
  await page.click(".ers [data-act='home']");
  await page.click(".ers [data-act='fstate'][data-s='saved']");
  await page.click(`.ers tr[data-key="${key}"]`);
  await settle(page);
  check(
    (await S(() => Object.keys(window.erAbilityStudio.buildDelta().delta).length)) === 0,
    "reopening the saved ability changed it",
  );
  await page.fill(".ers .ers-nm", "Quick Start II");
  await page.keyboard.press("Enter");
  const second = await S(() => window.erAbilityStudio.buildDelta());
  const again = second.delta[key];
  check(!!again && again.name === "Quick Start II", "the renamed ability is not pending under its key");
  if (again) {
    const { name: _a, ...was } = first.delta[key];
    const { name: _b, ...now } = again;
    check(JSON.stringify(was) === JSON.stringify(now), "saving again changed more than the name");
  }

  // Move Multiscale's rule to another moment that takes it, and save it.
  await open(page, MOVABLE, false);
  const moved = await S(() => {
    const st = window.erAbilityStudio.flowStudio();
    const rule = st.realAb().rules[0];
    const fits = st.placements({ uid: rule.uid });
    const target = Object.entries(fits).find(([, f]) => f.ok && !f.home);
    return target ? target[0] : null;
  });
  check(!!moved, "Intrepid Sword's rule fits no other moment");
  if (moved) {
    // A card is picked up by its header line (its tiles and words are buttons of their own).
    const [mx, my] = await center(page, ".ers .card .cd-w");
    await page.mouse.move(mx, my);
    await page.mouse.down();
    await page.mouse.move(mx + 20, my + 10, { steps: 4 });
    await page.waitForTimeout(350);
    const [nx, ny] = await center(page, `.ers .bc[data-station='${moved}'] .bc-drop`);
    await page.mouse.move(nx, ny, { steps: 12 });
    await page.mouse.up();
    await settle(page);
    const where = await S(() => {
      const st = window.erAbilityStudio.flowStudio();
      return st.place(st.realAb().rules[0]).station;
    });
    check(where === moved, `dragging the card to ${moved} left it at ${where}`);
    const saved = await S(() => window.erAbilityStudio.buildDelta());
    check(saved.errors.length === 0, `the moved rule can't be saved: ${saved.errors.join("; ")}`);
  }

  // Try it: the playhead sweeps and a rule that fires lights up.
  await open(page, INTIMIDATE, false);
  await page.selectOption(".ers [data-try]", "entry");
  await page.click(".ers [data-act='bd-play']");
  await page.waitForTimeout(450);
  await shot("try-it-sweep");
  check(
    (await page.locator(".ers .card.f-roll, .ers .card.f-yes, .ers .card.f-maybe").count()) >= 1,
    "Try it lit no rule",
  );
  return out;
}

/** With and without reduced motion: does the board animate? */
async function motion(page, reduced) {
  const out = [];
  await open(page, INTIMIDATE, false);
  const block = await page.evaluate(id => window.erAbilityStudio.flowStudio().get(id).rules[0].b, INTREPID_SWORD);
  await page.click(`.ers .dock .ef[data-ef="b:${block}"]`);
  const glow = await page.evaluate(() => getComputedStyle(document.querySelector(".ers .bc.ok")).animationName);
  await page.keyboard.press("Escape");
  await page.click(".ers [data-act='bd-play']");
  const sweep = await page.evaluate(() => {
    const ph = document.querySelector(".ers .bd-ph");
    return ph ? `${getComputedStyle(ph).display}/${getComputedStyle(ph).animationName}` : "none";
  });
  if (reduced) {
    if (glow !== "none") {
      out.push(`reduced motion: the glowing column still animates (${glow})`);
    }
    if (!/^none/.test(sweep)) {
      out.push(`reduced motion: the playhead still shows (${sweep})`);
    }
  } else {
    if (glow !== "ers-glow") {
      out.push(`the glowing column does not pulse (${glow})`);
    }
    if (sweep !== "block/ers-sweep") {
      out.push(`the playhead does not sweep (${sweep})`);
    }
  }
  return out;
}

const { server, port } = await serve();
const browser = await launch();
const problems = [];
const checked = {};
try {
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
  }
  // ER_LAYOUT=0 skips the every-ability layout sweep (for working on the interactions; the test always runs it).
  for (const [width, height, every] of process.env.ER_LAYOUT === "0"
    ? []
    : [
        [1280, 800, 1],
        [1440, 900, 20],
      ]) {
    const size = `${width}x${height}`;
    const page = await studioPage(browser, { width, height }, "reduce", problems);
    const ids = await page.evaluate(() =>
      window.erAbilityStudio
        .flowStudio()
        .D.abilities.filter(ability => ability.r.length > 0)
        .map(ability => ability.id),
    );
    const sample = ids.filter((_id, index) => index % every === 0);
    for (const id of sample) {
      for (const problem of await open(page, id, true)) {
        problems.push(`${size} ability #${id}: ${problem}`);
      }
    }
    checked[size] = sample.length;
    await page.context().close();
  }
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
  ]) {
    const size = `${width}x${height}`;
    const page = await studioPage(browser, { width, height }, "no-preference", problems);
    const shot = async name => {
      if (SHOTS) {
        await page.screenshot({ path: join(SHOTS, `${name}-${size}.png`) });
      }
    };
    await shot("home");
    for (const problem of await interactions(page, shot)) {
      problems.push(`${size} interactions: ${problem}`);
    }
    for (const problem of await motion(page, false)) {
      problems.push(`${size} motion: ${problem}`);
    }
    await page.context().close();
  }
  const calm = await studioPage(browser, { width: 1440, height: 900 }, "reduce", problems);
  for (const problem of await motion(calm, true)) {
    problems.push(problem);
  }
  checked.motion = 1;
} finally {
  await browser.close();
  server.close();
}
process.stdout.write(`RESULT:${JSON.stringify({ checked, problems })}\n`);
