// @ts-nocheck: dev-only perf tooling run by hand with node or pasted into the page, not shipped.
// Repeatable triple-battle performance probe (dev server build, headless Chromium, mobile emulation).
// Usage: node scripts/perf/triple-profile.mjs <outDir> [port] [--throttle 4] [--net 4g|3g|none] [--turns 2] [--no-profile]
//        [--style single|double|triple] [--cdp http://localhost:9222]
// --cdp attaches to a real browser instead of launching one (Android Chrome: `adb forward tcp:9222
// localabstract:chrome_devtools_remote` and `adb reverse tcp:<port> tcp:<port>`; the dev server must listen on
// 127.0.0.1). On a real device the CPU throttle defaults to 1 (none) and the game is muted.
// Writes <outDir>/summary.json (+ idle/turn .cpuprofile and heap samples) and prints the summary.
// Measures, per window (idle command menu, battle turns):
//   game step ms (Phaser loop callback: logic + render), logic ms (scene update), GL draw calls per frame,
//   RAF delta, long frames, JS heap delta, top self-time functions and top allocation sites.
// Also tracks "Substitute gap": wall time any on-field Pokemon sprite is visible while still showing the
// pkmn__sub / pkmn__back__sub placeholder texture (from battle start to the first command menu, and on wave 2).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const flag = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const outDir = argv[0] ?? "perf-out";
const port = /^\d+$/.test(argv[1] ?? "") ? argv[1] : "8127";
const cdpUrl = flag("cdp", "");
const throttle = Number(flag("throttle", cdpUrl ? "1" : "4"));
const style = flag("style", "triple");
const net = flag("net", "none");
const turns = Number(flag("turns", "2"));
const doProfile = !argv.includes("--no-profile");
const spriteWaves = Number(flag("sprite", "0"));
fs.mkdirSync(outDir, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const t00 = Date.now();
const progress = m => console.error(`[perf ${((Date.now() - t00) / 1000).toFixed(1)}s] ${m}`);
let browser;
let context;
if (cdpUrl) {
  browser = await chromium.connectOverCDP(cdpUrl);
  context = browser.contexts()[0];
} else {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PW_CHROMIUM || undefined,
    // Real GPU by default (SwiftShader software GL would bury JS cost under raster time); --swgl to compare.
    args: [
      "--mute-audio",
      "--autoplay-policy=no-user-gesture-required",
      ...(argv.includes("--swgl") ? [] : ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"]),
    ],
  });
  context = await browser.newContext({
    viewport: { width: 915, height: 412 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  });
}
// Real device: reuse its open tab (Android Chrome cannot open one once its last tab is closed).
const page = (cdpUrl && context.pages()[0]) || (await context.newPage());
if (cdpUrl) {
  // A background tab on Android gets no animation frames, so the game would stall: keep ours in front
  // (also after boot and before each window, in case someone switches tabs on the device).
  await page.bringToFront();
}
// Attached to a real browser: park the tab on a blank page, never close the tab or the browser.
const finish = async () => (cdpUrl ? page.goto("about:blank") : browser.close());
const cdp = await context.newCDPSession(page);
const pageErrors = [];
page.on("pageerror", e => {
  pageErrors.push(e.message);
  console.error(`[pageerror] ${e.stack ?? e.message}`);
});
page.on("crash", () => console.error(`[perf] page CRASHED at ${Date.now() - t00} ms`));
page.on("close", () => console.error(`[perf] page closed at ${Date.now() - t00} ms`));
page.on("console", m => {
  if (m.type() === "error") {
    console.error(`[console] ${m.text().slice(0, 300)}`);
  }
});
// Main-frame navigations: more than the first load means the page reloaded (e.g. the dev server saw a file change).
let navigations = 0;
page.on("framenavigated", frame => {
  if (frame === page.mainFrame()) {
    navigations++;
  }
});

const state = () =>
  page.evaluate(() => ({
    phase: globalThis.dev?.scene?.phaseManager?.getCurrentPhase()?.phaseName,
    handler: globalThis.dev?.scene?.ui?.getHandler()?.constructor?.name,
    turn: globalThis.dev?.scene?.currentBattle?.turn,
    wave: globalThis.dev?.scene?.currentBattle?.waveIndex,
  }));

// Per-RAF Substitute-placeholder tracker; runs for the whole session once the scene exists.
await page.addInitScript(() => {
  const sub = { visibleMs: 0, frames: 0, byMon: {}, last: 0, on: false };
  globalThis.__perfSub = sub;
  const tick = t => {
    const scene = globalThis.dev?.scene;
    if (sub.on && scene?.getField) {
      const dt = sub.last ? t - sub.last : 0;
      let any = false;
      for (const p of scene.getField()) {
        if (!p?.visible || !p.active) {
          continue;
        }
        const s = p.getSprite?.();
        const key = s?.texture?.key ?? "";
        // Only count what is actually drawn: attached to a container chain that reaches a scene display list,
        // every ancestor visible with alpha > 0.
        let drawn = !!s?.visible && s.alpha > 0;
        let node = s;
        while (drawn && node?.parentContainer) {
          node = node.parentContainer;
          drawn = node.visible && node.alpha > 0;
        }
        drawn = drawn && !!node?.displayList;
        if (drawn && (key === "pkmn__sub" || key === "pkmn__back__sub")) {
          any = true;
          const name = `${p.isPlayer() ? "P" : "E"}${p.getBattlerIndex?.()}:${p.name}`;
          const bk = p.getBattleSpriteKey?.();
          // Why is it still the placeholder: texture not loaded yet, or loaded but never played?
          const why = `${scene.textures.exists(bk) ? "tex" : "noTex"}/${scene.anims.exists(bk) ? "anim" : "noAnim"}`;
          const e = (sub.byMon[name] ??= { ms: 0, key: bk, why: {} });
          e.ms += dt;
          e.why[why] = (e.why[why] ?? 0) + dt;
        }
      }
      if (any) {
        sub.visibleMs += dt;
        sub.frames++;
      }
    }
    // Wave timing: first frame a new wave index is seen, and first frame of its CommandPhase.
    const wave = scene?.currentBattle?.waveIndex;
    if (wave != null) {
      sub.waves ??= {};
      const w = (sub.waves[wave] ??= { seen: t, command: null });
      if (w.command == null && scene.phaseManager?.getCurrentPhase?.()?.phaseName === "CommandPhase") {
        w.command = t;
      }
    }
    sub.last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

// Press through messages / prompts until a CommandPhase. Returns true when reached.
let lastSeen = null;
/** Presses sent to screens the bot has no rule for (drives the Enter/Backspace alternation). */
let unknownPresses = 0;
async function toCommand(timeoutMs = 120000, onCommand) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const s = await state();
    lastSeen = s;
    if (s.phase === "CommandPhase") {
      if (!onCommand || (await onCommand(s))) {
        return true;
      }
      await sleep(150);
      continue;
    }
    const h = s.handler ?? "";
    if (/Party/.test(h)) {
      for (const k of ["ArrowDown", "Enter", "Enter"]) {
        await page.keyboard.press(k);
        await sleep(300);
      }
    } else if (/FusionBuilder/.test(h)) {
      // Fusion reward screen: Escape opens the leave prompt, Enter accepts it (a second Escape would close it).
      const confirmOpen = await page.evaluate(() => !!globalThis.dev.scene.ui.getHandler()?.confirm);
      await page.keyboard.press(confirmOpen ? "Enter" : "Escape");
    } else if (/Summary|BiomeShop|ErBargain/.test(h)) {
      // Summary and shop-style screens between waves: leave without buying. Cancel is Backspace (Escape is Menu).
      await page.keyboard.press("Backspace");
    } else if (/Message|Confirm|Option|ModifierSelect|Target|MysteryEncounter|ErMap|ErQuiz/.test(h)) {
      await page.keyboard.press("Enter");
    } else if (h && !/Command|Fight|Ball|Party|Title/.test(h)) {
      // Any other screen (egg hatch, rare events): advance, with Cancel every 4th press in case Enter loops.
      unknownPresses++;
      await page.keyboard.press(unknownPresses % 4 === 0 ? "Backspace" : "Enter");
    }
    await sleep(250);
  }
  return false;
}

progress("loading game");
const t0 = Date.now();
await page.goto(`http://localhost:${port}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForFunction(
  () => globalThis.dev?.scene?.gameData != null && globalThis.dev.scene.ui?.getHandler?.(),
  null,
  {
    timeout: 600000,
    polling: 1000,
  },
);
if (cdpUrl) {
  // Mute before the first key press (a press is a user gesture that unlocks audio).
  await page.evaluate(() => {
    globalThis.dev.scene.masterVolume = 0;
    globalThis.dev.scene.sound.mute = true;
  });
}
for (let i = 0; i < 40; i++) {
  const h = (await state()).handler;
  if (h === "TitleUiHandler") {
    break;
  }
  await page.keyboard.press("Enter");
  await sleep(500);
}
const bootMs = Date.now() - t0;
progress(`title reached, boot ${bootMs} ms`);

if (net !== "none") {
  const profiles = {
    "4g": { latency: 60, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (2 * 1024 * 1024) / 8 },
    "3g": { latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 },
  };
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, ...profiles[net] });
}
if (throttle > 1) {
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
}
// Slow CDN stand-in: hold every Pokemon sprite atlas response for N ms (only from battle start on).
const atlasDelay = Number(flag("atlas-delay", "0"));
if (atlasDelay > 0) {
  await page.route(/\/images\/pokemon\/(?!icons\/)(?!.*\/icon\.).*\.(json|png)(\?|$)/, async route => {
    await sleep(atlasDelay);
    await route.continue();
  });
}

if (cdpUrl) {
  await page.bringToFront();
}
const battleStart = Date.now();
await page.evaluate(
  ([spriteMode, gameSpeed, battleStyle, real]) => {
    const ovr = null;
    globalThis.__perfSub.on = true;
    const scene = globalThis.dev.scene;
    scene.battleStyle = 1;
    scene.gameSpeed = gameSpeed;
    if (gameSpeed >= 7) {
      // Grinding players at Hyper/Ludicrous use Instant text.
      scene.textHoldMs = 0;
    }
    if (real) {
      // Real device: silent, and keep the screen on so frames keep coming.
      scene.masterVolume = 0;
      navigator.wakeLock?.request("screen").catch(() => {});
    }
    // Overrides object is the module default export; reach it the same way dev.battle does.
    return import("/src/overrides.ts").then(m => {
      const o = m.default;
      o.BATTLE_STYLE_OVERRIDE = battleStyle;
      if (spriteMode) {
        // Random wild species (distinct atlases) at low level so every turn ends the wave.
        o.ENEMY_LEVEL_OVERRIDE = 5;
        o.ENEMY_SPECIES_OVERRIDE = null;
        globalThis.dev.battle({ player: ["GARCHOMP", "TALONFLAME", "HITMONTOP"], level: 100 });
      } else {
        o.ENEMY_LEVEL_OVERRIDE = 100;
        globalThis.dev.battle({ player: ["GARCHOMP", "TALONFLAME", "HITMONTOP"], enemy: "METAGROSS", level: 100 });
      }
      return ovr;
    });
  },
  [spriteWaves > 0, Number(flag("speed", "1")), style, !!cdpUrl],
);
const readyFirst = await toCommand(300000);
progress(`first command prompt: ${readyFirst}`);
const battleReadyMs = Date.now() - battleStart;
const subFirst = await page.evaluate(() => {
  const s = globalThis.__perfSub;
  const out = { visibleMs: Math.round(s.visibleMs), frames: s.frames, byMon: s.byMon };
  s.visibleMs = 0;
  s.frames = 0;
  s.byMon = {};
  return out;
});

// Optional proof image of the battle at its first command prompt (taken after the timings above).
if (flag("shot", "")) {
  await sleep(1500);
  await page.screenshot({ path: path.join(outDir, flag("shot", "")) });
}
const waveTiming = wave =>
  page.evaluate(w => {
    const e = globalThis.__perfSub.waves?.[w];
    return e && e.command != null ? Math.round(e.command - e.seen) : null;
  }, wave);

const takeSub = () =>
  page.evaluate(() => {
    const s = globalThis.__perfSub;
    const out = { visibleMs: Math.round(s.visibleMs), frames: s.frames, byMon: s.byMon };
    s.visibleMs = 0;
    s.frames = 0;
    s.byMon = {};
    return out;
  });
if (spriteWaves > 0) {
  if (!readyFirst) {
    throw new Error(`first command prompt never reached; last seen ${JSON.stringify(lastSeen)}`);
  }
  const waves = [
    {
      wave: 1,
      readyMs: battleReadyMs,
      encounterToCommandMs: await waveTiming(await page.evaluate(() => globalThis.dev.scene.currentBattle.waveIndex)),
      enemies: await page.evaluate(() => globalThis.dev.scene.getEnemyField().map(p => p.name)),
      sub: subFirst,
    },
  ];
  // Long frames across the whole wave loop, tagged with the phase and UI handler they happened in,
  // plus one CPU profile (scripts/perf/hitches.mjs groups it into hitches).
  await page.evaluate(() => {
    const h = { list: [], frames: 0, last: 0, on: true };
    globalThis.__perfHitch = h;
    const tick = t => {
      if (!h.on) {
        return;
      }
      const dt = h.last ? t - h.last : 0;
      h.last = t;
      h.frames++;
      if (dt > 50) {
        const sc = globalThis.dev?.scene;
        h.list.push({
          dt: Math.round(dt),
          phase: sc?.phaseManager?.getCurrentPhase?.()?.phaseName,
          ui: sc?.ui?.getHandler?.()?.constructor?.name,
          wave: sc?.currentBattle?.waveIndex,
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  if (doProfile) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 500 });
    await cdp.send("Profiler.start");
    await cdp.send("HeapProfiler.enable");
    // Count garbage too (objects already collected): GC pauses come from churn, not from what stays live.
    await cdp.send("HeapProfiler.startSampling", {
      samplingInterval: 32768,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
  }
  const loopStart = Date.now();
  let wave = 1;
  let waveStart = Date.now();
  /** Why the wave loop ended before reaching every wave (null when it finished). */
  let stopped = null;
  try {
    while (waves.length < spriteWaves) {
      const ok = await toCommand(240000, async s => {
        if (s.wave !== wave) {
          return true;
        }
        try {
          await page.evaluate(() => globalThis.__erLive.sendMove(0));
        } catch {}
        return false;
      });
      if (!ok) {
        stopped = { reason: "no command prompt within 240 s", wave, lastSeen };
        break;
      }
      // New wave reached its first command menu.
      const s = await state();
      if (s.wave !== wave) {
        wave = s.wave;
        waves.push({
          wave,
          // Wave entry (first frame of the new wave) to its first command prompt, measured in the page.
          encounterToCommandMs: await waveTiming(wave),
          sincePreviousCommandMs: Date.now() - waveStart,
          enemies: await page.evaluate(() => globalThis.dev.scene.getEnemyField().map(p => p.name)),
          sub: await takeSub(),
        });
        waveStart = Date.now();
      }
    }
  } catch (error) {
    stopped = { reason: String(error?.message ?? error), wave, lastSeen };
  }
  const loopMs = Date.now() - loopStart;
  const hitch = await page.evaluate(() => {
    const h = globalThis.__perfHitch;
    h.on = false;
    return { frames: h.frames, list: h.list };
  });
  if (doProfile) {
    const { profile } = await cdp.send("Profiler.stop");
    fs.writeFileSync(path.join(outDir, "waves.cpuprofile"), JSON.stringify(profile));
    const { profile: hp } = await cdp.send("HeapProfiler.stopSampling");
    fs.writeFileSync(path.join(outDir, "waves.heapprofile"), JSON.stringify(hp));
  }
  const byWhere = {};
  for (const x of hitch.list) {
    const k = `${x.phase}/${x.ui}`;
    const e = (byWhere[k] ??= { n: 0, ms: 0, max: 0 });
    e.n++;
    e.ms += x.dt;
    e.max = Math.max(e.max, x.dt);
  }
  const out = {
    label: flag("label", ""),
    style,
    throttle,
    net,
    speed: Number(flag("speed", "1")),
    loopMs,
    loopFrames: hitch.frames,
    longFrames50: hitch.list.length,
    longFrameMs: hitch.list.reduce((a, x) => a + x.dt, 0),
    longFramesByWhere: Object.fromEntries(Object.entries(byWhere).sort((a, b) => b[1].ms - a[1].ms)),
    worstFrames: [...hitch.list].sort((a, b) => b.dt - a.dt).slice(0, 15),
    atlasDelay,
    bootMs,
    waves,
    stopped,
    reloads: Math.max(0, navigations - 1),
    pageErrors: pageErrors.slice(0, 20),
  };
  fs.writeFileSync(path.join(outDir, "sprite.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
  await finish();
  process.exit(0);
}

// Fixed, non-KO moves so every run does the same work: 3 player + 3 enemy actions per turn.
await page.evaluate(() => {
  const L = globalThis.__erLive;
  const mv = [
    ["player", ["TACKLE"], 0],
    ["player", ["GROWL"], 1],
    ["player", ["SWORDS_DANCE"], 2],
    ["enemy", ["TACKLE"], 0],
    ["enemy", ["LEER"], 1],
    ["enemy", ["HARDEN"], 2],
  ];
  for (const [side, moves, slot] of mv) {
    try {
      L.setMoves(side, moves, slot);
    } catch {}
  }
});
await sleep(2000);

let bench = null;
if (argv.includes("--bench")) {
  const src = fs.readFileSync(new URL("./speed-bench.js", import.meta.url), "utf8");
  // biome-ignore lint/security/noGlobalEval: dev-only perf probe evaluates its own bench file
  bench = await page.evaluate(code => (0, eval)(code), src).catch(e => ({ error: String(e.message ?? e) }));
}

// In-page frame recorder: wraps the Phaser loop callback and scene update, counts GL draws.
await page.evaluate(() => {
  const game = globalThis.dev.scene.game;
  const rec = { frames: [], on: false };
  globalThis.__perfRec = rec;
  const loop = game.loop;
  const origCb = loop.callback;
  const sm = game.scene;
  const origUpdate = sm.update.bind(sm);
  let logic = 0;
  sm.update = (t, d) => {
    const a = performance.now();
    origUpdate(t, d);
    logic += performance.now() - a;
  };
  const gl = game.renderer.gl;
  let draws = 0;
  if (gl) {
    const de = gl.drawElements.bind(gl);
    const da = gl.drawArrays.bind(gl);
    gl.drawElements = (...a) => {
      draws++;
      return de(...a);
    };
    gl.drawArrays = (...a) => {
      draws++;
      return da(...a);
    };
  }
  loop.callback = (t, d) => {
    const a = performance.now();
    logic = 0;
    draws = 0;
    origCb(t, d);
    if (rec.on) {
      // rawDelta: the real interval since the last frame (the callback's delta is smoothed by Phaser).
      rec.frames.push([performance.now() - a, logic, draws, loop.rawDelta ?? d]);
    }
  };
  globalThis.__perfCountObjects = () => {
    let n = 0;
    let vis = 0;
    const walk = list => {
      for (const o of list) {
        n++;
        if (o.visible !== false) {
          vis++;
        }
        if (o.list) {
          walk(o.list);
        }
      }
    };
    for (const s of game.scene.getScenes(true)) {
      walk(s.children.list);
    }
    return { objects: n, visible: vis, tweens: globalThis.dev.scene.tweens.getTweens().length };
  };
});

const pct = (arr, p) => {
  if (arr.length === 0) {
    return 0;
  }
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const mean = a => (a.length > 0 ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const r2 = x => Math.round(x * 100) / 100;

function summarizeProfile(profile, top = 25) {
  const self = new Map();
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const counts = new Map();
  for (const id of profile.samples) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const total = profile.samples.length || 1;
  for (const [id, c] of counts) {
    const n = byId.get(id);
    const cf = n.callFrame;
    const key = `${cf.functionName || "(anon)"} ${cf.url
      .replace(/^.*\/src\//, "src/")
      .replace(/^.*node_modules\//, "nm/")
      .replace(/\?.*$/, "")}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + c);
  }
  return [...self.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .map(([k, c]) => `${((100 * c) / total).toFixed(1)}%  ${k}`);
}

function summarizeHeap(sp, top = 20) {
  const self = new Map();
  const walk = (n, stack) => {
    const cf = n.callFrame;
    const key = `${cf.functionName || "(anon)"} ${cf.url
      .replace(/^.*\/src\//, "src/")
      .replace(/^.*node_modules\//, "nm/")
      .replace(/\?.*$/, "")}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + n.selfSize);
    for (const c of n.children) {
      walk(c, stack);
    }
  };
  walk(sp.head, []);
  const total = [...self.values()].reduce((a, b) => a + b, 0) || 1;
  return {
    totalKB: Math.round(total / 1024),
    top: [...self.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, top)
      .map(([k, b]) => `${Math.round(b / 1024)}KB ${((100 * b) / total).toFixed(1)}%  ${k}`),
  };
}

async function window_(name, body) {
  progress(`window ${name}`);
  if (cdpUrl) {
    await page.bringToFront();
  }
  await cdp.send("Performance.enable");
  const m0 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
  if (doProfile) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
    await cdp.send("HeapProfiler.enable");
    await cdp.send("HeapProfiler.startSampling", { samplingInterval: 16384 });
  }
  const objs = await page.evaluate(() => globalThis.__perfCountObjects());
  await page.evaluate(() => {
    globalThis.__perfRec.frames = [];
    globalThis.__perfRec.on = true;
  });
  const w0 = Date.now();
  const extra = await body();
  const wallMs = Date.now() - w0;
  const frames = await page.evaluate(() => {
    globalThis.__perfRec.on = false;
    return globalThis.__perfRec.frames;
  });
  const m1 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
  let topSelf = [];
  let heap = null;
  if (doProfile) {
    const { profile } = await cdp.send("Profiler.stop");
    fs.writeFileSync(path.join(outDir, `${name}.cpuprofile`), JSON.stringify(profile));
    topSelf = summarizeProfile(profile);
    const { profile: hp } = await cdp.send("HeapProfiler.stopSampling");
    heap = summarizeHeap(hp);
  }
  const step = frames.map(f => f[0]);
  const logic = frames.map(f => f[1]);
  const draws = frames.map(f => f[2]);
  const delta = frames.map(f => f[3]);
  return {
    name,
    wallMs,
    frames: frames.length,
    fps: r2((frames.length * 1000) / wallMs),
    stepMs: { mean: r2(mean(step)), p50: r2(pct(step, 50)), p95: r2(pct(step, 95)), max: r2(Math.max(0, ...step)) },
    logicMs: { mean: r2(mean(logic)), p95: r2(pct(logic, 95)) },
    renderMs: { mean: r2(mean(step) - mean(logic)) },
    drawCalls: { mean: r2(mean(draws)), max: Math.max(0, ...draws) },
    rafDeltaMs: { mean: r2(mean(delta)), p95: r2(pct(delta, 95)) },
    longFrames33: delta.filter(d => d > 33.4).length,
    scriptSec: r2(m1.ScriptDuration - m0.ScriptDuration),
    taskSec: r2(m1.TaskDuration - m0.TaskDuration),
    heapDeltaMB: r2((m1.JSHeapUsedSize - m0.JSHeapUsedSize) / 1048576),
    objects: objs,
    topSelf,
    heap,
    ...extra,
  };
}

const results = [];
if (readyFirst) {
  results.push(await window_("idle", async () => (await sleep(8000), {})));
  results.push(
    await window_("turn", async () => {
      const startTurn = (await state()).turn;
      let sent = 0;
      const ok = await toCommand(180000, async s => {
        if (s.turn >= startTurn + turns) {
          return true;
        }
        try {
          await page.evaluate(() => globalThis.__erLive.sendMove(0));
          sent++;
        } catch {}
        return false;
      });
      return { turnsDone: (await state()).turn - startTurn, commandsSent: sent, reachedCommand: ok, lastSeen };
    }),
  );
}

const summary = {
  label: flag("label", ""),
  device: cdpUrl ? await page.evaluate(() => navigator.userAgent) : "emulated",
  style,
  throttle,
  net,
  bootMs,
  battleReadyMs,
  readyFirst,
  substituteGapFirstWave: subFirst,
  bench,
  windows: results,
  pageErrors: pageErrors.slice(0, 20),
};
fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 1));
const brief = { ...summary, windows: results.map(({ topSelf, heap, ...w }) => w) };
console.log(JSON.stringify(brief, null, 1));
await finish();
