// Headless live test: boots the dev server's game, starts a battle, runs a plan of steps through
// window.dev / __erGigaSpawn / __erLive, and writes results + screenshots.
// Usage: node scripts/live-test.mjs <plan.json> <outDir> [port|url]   (default port 8000)
// plan.json: { "battle": { "player": [...], "enemy": "X", "level": 100 }, "advance": ["confirm", "party", "reward"], "cases": [ { "name": "...", "steps": [ ["spawn", ref, opts], ["live", "method", ...args], ["eval", "js expr"], ["shot"] ] } ] }
// Between turns the driver presses Enter through plain messages only. It stops at Confirm / Option, Party and
// reward (ModifierSelect) screens and reports "blocked at <handler>" unless the plan lists them in "advance".
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const [planFile, outDir, target = "8000"] = process.argv.slice(2);
const url = /^\d+$/.test(target) ? `http://localhost:${target}/` : target;
const plan = JSON.parse(fs.readFileSync(planFile, "utf8"));
const advance = new Set(plan.advance ?? []);
fs.mkdirSync(outDir, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch({
  headless: true,
  // Use whichever Playwright headless shell is installed (PW_CHROMIUM overrides).
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
page.on("pageerror", e => pageErrors.push(e.message));
page.on(
  "console",
  m => m.type() === "error" && !/Failed to load resource/.test(m.text()) && pageErrors.push(`console: ${m.text()}`),
);

// Press through plain messages until the next command menu. Returns { ok: true }, or { ok: false, blockedAt } when
// a Confirm / Party / reward screen needs a choice the plan did not opt into, or { ok: false } on a timeout.
async function toCommand(timeoutMs = 90000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const s = await page.evaluate(() => ({
      phase: globalThis.dev.scene.phaseManager.getCurrentPhase()?.phaseName,
      handler: globalThis.dev.scene.ui.getHandler()?.constructor?.name,
    }));
    if (s.phase === "CommandPhase") {
      return { ok: true };
    }
    const h = s.handler ?? "";
    const group = /Party/.test(h)
      ? "party"
      : /ModifierSelect/.test(h)
        ? "reward"
        : /Confirm|Option/.test(h)
          ? "confirm"
          : null;
    if (group && !advance.has(group)) {
      return { ok: false, blockedAt: h };
    }
    if (group === "party") {
      // A faint replacement: move off the fainted slot, open its menu, Send Out.
      for (const k of ["ArrowDown", "Enter", "Enter"]) {
        await page.keyboard.press(k);
        await sleep(500);
      }
    } else if (group || /Message/.test(h)) {
      await page.keyboard.press("Enter");
    }
    await sleep(400);
  }
  return { ok: false };
}

// Load the game and start the plan's battle. With plan.fresh every case gets its own new battle, so nothing
// (a faint, a new wave, a leftover status or tag) leaks from one case into the next.
async function boot() {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(
    () => globalThis.dev?.scene?.gameData != null && globalThis.dev.scene.ui?.getHandler?.() != null,
    null,
    { timeout: 600000, polling: 1000 },
  );
  for (let i = 0; i < 40; i++) {
    const h = await page.evaluate(() => globalThis.dev.scene.ui.getHandler()?.constructor?.name);
    if (h === "TitleUiHandler") {
      break;
    }
    await page.keyboard.press("Enter");
    await sleep(500);
  }
  // "Set" battle style: no "switch Pokemon?" prompt at each wave start.
  await page.evaluate(b => {
    globalThis.dev.scene.battleStyle = 1;
    globalThis.dev.battle(b);
  }, plan.battle);
  const res = await toCommand(180000);
  if (!res.ok) {
    console.error(`boot: blocked at ${res.blockedAt ?? "timeout"}`);
  }
  return res.ok;
}

const results = { ready: await boot(), cases: [] };
let shotN = 0;

for (const c of plan.cases) {
  const r = { name: c.name, steps: [], errors: [] };
  if (plan.fresh && results.cases.length > 0) {
    r.ready = await boot();
  }
  const errBefore = pageErrors.length;
  for (const step of c.steps) {
    const [kind, ...a] = step;
    let out;
    try {
      if (kind === "spawn") {
        out = await page.evaluate(
          async ([ref, opts]) => {
            await window.__erGigaSpawn(ref, opts ?? {});
            return window.__erLive.state()[opts?.enemy ? "enemy" : "player"][opts?.index ?? 0];
          },
          [a[0], a[1]],
        );
      } else if (kind === "live") {
        out = await page.evaluate(
          async ([m, args]) => {
            const v = await window.__erLive[m](...args);
            return v === undefined ? null : JSON.parse(JSON.stringify(v));
          },
          [a[0], a.slice(1)],
        );
      } else if (kind === "eval") {
        out = await page.evaluate(src => {
          // biome-ignore lint/security/noGlobalEval: dev-only test driver runs its own plan file
          const v = (0, eval)(src);
          return Promise.resolve(v).then(x => (x === undefined ? null : JSON.parse(JSON.stringify(x))));
        }, a[0]);
      } else if (kind === "turn") {
        // Use a move (rejected moves throw), pressing through messages until the next command menu.
        await page.evaluate(i => {
          window.__erLive.log(true);
          window.__erLive.sendMove(i);
        }, a[0] ?? 0);
        await sleep(300);
        const res = await toCommand(a[1] ?? 60000);
        out = await page.evaluate(() => ({ log: window.__erLive.log(), state: window.__erLive.state() }));
        out.reachedCommand = res.ok;
        if (res.blockedAt) {
          out.blockedAt = res.blockedAt;
          out.error = `blocked at ${res.blockedAt}`;
        }
      } else if (kind === "shot") {
        const f = path.join(outDir, `${String(++shotN).padStart(3, "0")}-${c.name.replace(/[^\w-]+/g, "_")}.png`);
        await page.screenshot({ path: f });
        out = f;
      } else if (kind === "until") {
        // ["until", jsExpr, timeoutMs]: wait until jsExpr is truthy (returns it), pressing Enter only on plain messages.
        const end = Date.now() + (a[1] ?? 60000);
        out = { timedOut: true };
        while (Date.now() < end) {
          const v = await page.evaluate(src => {
            // biome-ignore lint/security/noGlobalEval: dev-only test driver runs its own plan file
            const x = (0, eval)(src);
            return x ? JSON.parse(JSON.stringify(x)) : null;
          }, a[0]);
          if (v) {
            out = v;
            break;
          }
          const h = await page.evaluate(() => globalThis.dev.scene.ui.getHandler()?.constructor?.name);
          if (/Message/.test(h ?? "")) {
            await page.keyboard.press("Enter");
          }
          await sleep(400);
        }
      } else if (kind === "key") {
        await page.keyboard.press(a[0]);
        await sleep(a[1] ?? 500);
        out = a[0];
      } else if (kind === "wait") {
        await sleep(a[0]);
      }
    } catch (e) {
      out = { error: String(e.message ?? e).split("\n")[0] };
    }
    r.steps.push({ step, out });
  }
  r.errors = pageErrors.slice(errBefore);
  results.cases.push(r);
  fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify(results, null, 1));
  console.log(`${c.name}: ${r.steps.filter(s => s.out?.error).length} step errors, ${r.errors.length} page errors`);
}
await browser.close();
