#!/usr/bin/env node
/**
 * Real-game Phaser Visual Auto-Tester & Overlap Detector.
 *
 * Boots a temporary Vite standalone server (or reuses --url), launches headless
 * Chrome via Puppeteer, opens any requested PokeRogue Redux UI surface directly
 * through `globalThis.dev.scene.ui`, captures real 1280x720 Phaser screenshots
 * into `dev-logs/visual-autotest/<scene>.png`, and reports any overlapping
 * visible text bounding boxes automatically.
 *
 * Usage:
 *   node scripts/visual-autotest.mjs fun-mode moody-draft biome-shop
 *   node scripts/visual-autotest.mjs --url http://localhost:8000 fun-mode
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "dev-logs", "visual-autotest");
fs.mkdirSync(OUT_DIR, { recursive: true });

const args = process.argv.slice(2);
let baseUrl = null;
const scenes = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--url" && args[i + 1]) {
    baseUrl = args[++i];
  } else {
    scenes.push(args[i]);
  }
}
if (scenes.length === 0) {
  scenes.push("fun-mode", "moody-draft", "biome-shop");
}

const PORT = Number(process.env.VISUAL_TEST_PORT || 8017);
let viteProc = null;

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for dev server at ${url}`);
}

async function startVite() {
  const url = `http://127.0.0.1:${PORT}/`;
  viteProc = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["vite", "--mode", "standalone", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], shell: process.platform === "win32" },
  );
  viteProc.stdout.on("data", d => {
    const s = d.toString();
    if (s.includes("http://")) console.log("[vite]", s.trim());
  });
  viteProc.stderr.on("data", d => {
    const s = d.toString().trim();
    if (s) console.error("[vite err]", s);
  });
  await waitForServer(url);
  return url;
}

function stopVite() {
  if (!viteProc) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(viteProc.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      viteProc.kill("SIGTERM");
    }
  } catch {}
  viteProc = null;
}

async function detectTextOverlaps(page) {
  return await page.evaluate(() => {
    const s = globalThis.dev?.scene;
    const ui = s?.ui;
    const handler = ui?.getHandler?.();
    if (!handler) return { handler: "none", textCount: 0, overlaps: [] };

    // Collect all visible Text / BBCodeText objects under handler's main container(s)
    const roots = [];
    for (const key of Object.keys(handler)) {
      const v = handler[key];
      if (v && v.type === "Container" && v.visible) {
        roots.push(v);
      }
    }
    const items = [];
    const seen = new Set();
    function walk(obj, parentVis = true) {
      if (!obj || seen.has(obj)) return;
      seen.add(obj);
      const vis = parentVis && obj.visible !== false && (obj.alpha ?? 1) > 0.05;
      if (!vis) return;
      if ((obj.type === "Text" || obj.type === "rexBBCodeText") && typeof obj.text === "string" && obj.text.trim()) {
        const b = obj.getBounds?.();
        if (b && b.width > 1 && b.height > 1) {
          items.push({
            text: obj.text.replace(/\s+/g, " ").slice(0, 40),
            x: Math.round(b.x),
            y: Math.round(b.y),
            w: Math.round(b.width),
            h: Math.round(b.height),
          });
        }
      }
      if (Array.isArray(obj.list)) {
        for (const child of obj.list) walk(child, vis);
      }
    }
    for (const r of roots) walk(r, true);

    const overlaps = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        // Require > 3px overlap in BOTH axes (at 1280x720 = 4x scale, ~1 logical px tolerance)
        if (ox > 4 && oy > 4) {
          overlaps.push({
            a: a.text,
            b: b.text,
            ox,
            oy,
            aRect: `${a.x},${a.y} ${a.w}x${a.h}`,
            bRect: `${b.x},${b.y} ${b.w}x${b.h}`,
          });
        }
      }
    }
    return { handler: handler.constructor?.name ?? "unknown", textCount: items.length, overlaps };
  });
}

async function openScene(page, sceneName) {
  if (sceneName === "title") {
    return true;
  }
  if (sceneName === "fun-mode") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      // Seed a saved Last Setup so the Last Setup header button is visible too!
      localStorage.setItem(
        "lastFunModeConfig",
        JSON.stringify({ moodyMode: true, tierShift: true, trainerSwap: true }),
      );
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      await s.ui.setMode(UiMode.FUN_MODE_SELECT);
      // Toggle ALL options ON to stress-test Active Loadout overflow, then UP -> RIGHT to focus header filter!
      const h = s.ui.getHandler();
      if (h && h.config) {
        for (const k of Object.keys(h.config)) {
          if (typeof h.config[k] === "boolean") h.config[k] = true;
        }
        h.refresh?.();
        const { Button } = await import("/src/enums/buttons.ts");
        h.processInput(Button.UP);
        h.processInput(Button.RIGHT);
      }
      return true;
    });
  }
  if (sceneName === "challenges") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      const { GameModes } = await import("/src/enums/game-modes.ts");
      const { getGameMode } = await import("/src/game-mode.ts");
      s.gameMode = getGameMode(GameModes.CHALLENGE);
      if (s.gameMode.challenges.length >= 4) {
        s.gameMode.challenges[0].value = 1;
        s.gameMode.challenges[2].value = 1;
        s.gameMode.challenges[3].value = 1;
      }
      await s.ui.setMode(UiMode.CHALLENGE_SELECT);
      return true;
    });
  }
  if (sceneName === "er-bargain") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      await s.ui.setMode(
        UiMode.ER_BARGAIN,
        ["Curiosity", "Greed", "Wrath", "Leave"],
        [
          "Replace one innate with a random choice of 7 abilities.",
          "Gain a Master-tier relic, but double wild encounter hostility.",
          "Boost offensive power for 10 waves at the cost of max HP.",
          "Walk away from Giratina's offer untouched.",
        ],
        "You have wandered far into the Distortion. What will you trade?",
        ["Choose wisely...", "Greed always collects.", "Power demands blood."],
        () => {},
        () => {},
        () => {},
      );
      return true;
    });
  }
  if (sceneName === "er-map") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      const { BiomeId } = await import("/src/enums/biome-id.ts");
      await s.ui.setMode(UiMode.ER_MAP, {
        origin: BiomeId.PLAINS,
        nodes: [
          { biome: BiomeId.FOREST, revealed: true, special: false },
          { biome: BiomeId.LAKE, revealed: true, special: false },
          { biome: BiomeId.METROPOLIS, revealed: true, special: true },
        ],
        onSelect: () => {},
      });
      return true;
    });
  }
  if (sceneName === "moody-draft") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      const [{ initializeMoodyModeState }, { setFunModeConfig }] = await Promise.all([
        import("/src/data/elite-redux/moody/moody-state.ts"),
        import("/src/data/elite-redux/er-fun-mode.ts"),
      ]);
      setFunModeConfig({ moodyMode: true });
      initializeMoodyModeState("visual-probe");
      s.ui.setMode(UiMode.MOODY_BOON_SELECT, 20, () => {});
      return true;
    });
  }
  if (sceneName === "biome-shop") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      const { BiomeId } = await import("/src/enums/biome-id.ts");
      const { modifierTypes } = await import("/src/data/data-lists.ts");
      const { ModifierTypeOption } = await import("/src/modifier/modifier-type.ts");
      s.money = 18450;
      const keys = Object.keys(modifierTypes).slice(0, 16);
      const opts = keys.map((k, idx) => {
        const fn = modifierTypes[k];
        const t = typeof fn === "function" ? fn() : fn;
        return new ModifierTypeOption(t, 0, (idx + 1) * 1250);
      });
      const qtys = opts.map((_, idx) => (idx % 3) + 1);
      s.ui.setMode(UiMode.BIOME_SHOP, opts, BiomeId.FOREST, () => false, qtys);
      return true;
    });
  }
  if (sceneName === "starter-select") {
    return await page.evaluate(async () => {
      globalThis.dev.scene.enableTutorials = false;
      globalThis.dev.starterSelect();
      return true;
    });
  }
  if (sceneName === "starter-tier-solrock" || sceneName === "starter-tier-sobble") {
    return await page.evaluate(async name => {
      const s = globalThis.dev.scene;
      const { SpeciesId } = await import("/src/enums/species-id.ts");
      const { DexAttr } = await import("/src/enums/dex-attr.ts");
      const target = name === "starter-tier-solrock" ? SpeciesId.SOLROCK : SpeciesId.SOBBLE;
      s.enableTutorials = false;
      if (s.gameData?.dexData?.[target]) {
        s.gameData.dexData[target].caughtAttr |= DexAttr.NON_SHINY | DexAttr.MALE | DexAttr.DEFAULT_VARIANT | DexAttr.DEFAULT_FORM;
      }
      globalThis.dev.starterSelect();
      await new Promise(r => setTimeout(r, 800));
      const h = s.ui.getHandler();
      const idx = h?.filteredStarterContainers?.findIndex(c => c.species.speciesId === target) ?? -1;
      if (idx >= 0) {
        h.setCursor(idx); // slot on the visible page (both targets are on page 1)
      }
      await new Promise(r => setTimeout(r, 2500));
      console.log(`[${name}] idx=${idx} tier=${h?.pokemonTierText?.text}`);
      return true;
    }, sceneName);
  }
  if (sceneName === "starter-scroll-timing" || sceneName === "starter-scroll-timing-shiny") {
    // Moves the cursor across uncached starters and measures how long the big preview takes
    // to show the newly selected species (texture key == requested key). The -shiny variant
    // unlocks tier-3 shinies on every starter and clears cached pokemon textures first.
    return await page.evaluate(async name => {
      const s = globalThis.dev.scene;
      s.enableTutorials = false;
      const shiny = name.endsWith("-shiny");
      if (shiny) {
        const { DexAttr } = await import("/src/enums/dex-attr.ts");
        for (const entry of Object.values(s.gameData.dexData)) {
          if (entry?.caughtAttr) {
            entry.caughtAttr |= DexAttr.SHINY | DexAttr.VARIANT_3;
          }
        }
      }
      globalThis.dev.starterSelect();
      await new Promise(r => setTimeout(r, 300));
      const h = s.ui.getHandler();
      if (shiny) {
        for (const key of s.textures.getTextureKeys().filter(k => k.startsWith("pkmn__"))) {
          s.anims.remove(key);
          s.textures.remove(key);
        }
      }
      const results = [];
      const n = Math.min(20, h.filteredStarterContainers.length);
      for (let i = 1; i < n; i++) {
        const t0 = performance.now();
        h.setCursor(i);
        let ms = -1;
        while (performance.now() - t0 < 15000) {
          const want = h.pokemonSprite?.pipelineData?.requestedTextureKey;
          const have = h.pokemonSprite?.texture?.key;
          if (want && have === want) {
            ms = Math.round(performance.now() - t0);
            break;
          }
          await new Promise(r => setTimeout(r, 16));
        }
        results.push({ i, key: h.pokemonSprite?.pipelineData?.requestedTextureKey, ms });
        await new Promise(r => setTimeout(r, shiny ? 60 : 300)); // dwell: fast scroll for -shiny
      }
      const times = results.map(r => (r.ms < 0 ? 15000 : r.ms));
      times.sort((a, b) => a - b);
      console.log(`[starter-scroll-timing] n=${times.length} median=${times[Math.floor(times.length / 2)]}ms max=${times[times.length - 1]}ms timeouts=${results.filter(r => r.ms < 0).length}`);
      for (const r of results) console.log(`[starter-scroll-timing] ${r.i} ${r.key} ${r.ms}ms`);
      return true;
    }, sceneName);
  }
  if (sceneName === "starter-stall-switch") {
    // With Squirtle's sprite download stalled (VISUAL_TEST_STALL), select Squirtle, then move to
    // Chikorita and time how long Chikorita takes to appear.
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { SpeciesId } = await import("/src/enums/species-id.ts");
      s.enableTutorials = false;
      globalThis.dev.starterSelect();
      await new Promise(r => setTimeout(r, 300));
      const h = s.ui.getHandler();
      for (const key of s.textures.getTextureKeys().filter(k => k.startsWith("pkmn__"))) {
        if (key !== h.pokemonSprite?.texture?.key) {
          s.anims.remove(key);
          s.textures.remove(key);
        }
      }
      const at = sp => h.filteredStarterContainers.findIndex(c => c.species.speciesId === sp);
      h.setCursor(at(SpeciesId.SQUIRTLE));
      await new Promise(r => setTimeout(r, 400));
      const t0 = performance.now();
      h.setCursor(at(SpeciesId.CHIKORITA));
      let ms = -1;
      while (performance.now() - t0 < 15000) {
        const want = h.pokemonSprite?.pipelineData?.requestedTextureKey;
        if (want && h.pokemonSprite?.texture?.key === want) {
          ms = Math.round(performance.now() - t0);
          break;
        }
        await new Promise(r => setTimeout(r, 16));
      }
      console.log(`[starter-stall-switch] chikorita shown after ${ms}ms (want=${h.pokemonSprite?.pipelineData?.requestedTextureKey} have=${h.pokemonSprite?.texture?.key})`);
      return true;
    });
  }
  if (sceneName === "run-start-timing-classic" || sceneName === "run-start-timing-fun") {
    // Starts a real run from the title with 6 preset starters and measures the time until the
    // wave-1 command menu, plus the game's own hitch records in that window.
    return await page.evaluate(async name => {
      const s = globalThis.dev.scene;
      const { SpeciesId } = await import("/src/enums/species-id.ts");
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      const { GameModes } = await import("/src/enums/game-modes.ts");
      const { setPendingDevStarters } = await import("/src/dev-tools/registry.ts");
      const perf = await import("/src/utils/perf-diagnostics.ts");
      const fun = name.endsWith("-fun");
      if (fun) {
        const fm = await import("/src/data/elite-redux/er-fun-mode.ts");
        fm.setFunModeConfig({ ...fm.DEFAULT_FUN_MODE_CONFIG, randomizePokemon: true, randomizeTypes: true, randomizeAbilities: true });
      }
      s.enableTutorials = false;
      const ids = [SpeciesId.BULBASAUR, SpeciesId.CHARMANDER, SpeciesId.SQUIRTLE, SpeciesId.PIKACHU, SpeciesId.EEVEE, SpeciesId.MACHOP];
      setPendingDevStarters(ids.map(speciesId => ({ speciesId, shiny: false, variant: 0, formIndex: 0, abilityIndex: 0, passive: false, nature: 0, pokerus: false, ivs: [31, 31, 31, 31, 31, 31] })));
      const before = perf.getHitchSnapshot().length;
      const tp = s.phaseManager.getCurrentPhase();
      tp.gameMode = fun ? GameModes.FUN : GameModes.CLASSIC;
      s.ui.setMode(UiMode.MESSAGE);
      s.ui.clearText();
      let t0 = performance.now();
      tp.end();
      if (fun) {
        // Fun runs pass through the Fun Mode menu: press START there and time from that press.
        const { Button } = await import("/src/enums/buttons.ts");
        while (performance.now() - t0 < 15000 && s.ui.getMode() !== UiMode.FUN_MODE_SELECT) {
          await new Promise(r => setTimeout(r, 20));
        }
        const h = s.ui.getHandler();
        h.processInput(Button.SUBMIT); // focus START
        t0 = performance.now();
        h.processInput(Button.ACTION);
      }
      // Battle is ready at the command menu or at the "Will you switch?" prompt (Switch battle style).
      const ready = () => {
        const ph = s.phaseManager.getCurrentPhase()?.phaseName;
        return s.ui.getMode() === UiMode.COMMAND || ph === "CommandPhase" || ph === "CheckSwitchPhase";
      };
      let reviewed = false;
      while (performance.now() - t0 < 60000 && !ready()) {
        if (!reviewed && s.ui.getMode() === UiMode.FUN_ABILITY_REVIEW) {
          // Abilities randomizer review screen: cursor starts on REROLL ALL; RIGHT moves to START.
          const { Button } = await import("/src/enums/buttons.ts");
          const rh = s.ui.getHandler();
          rh.processInput(Button.RIGHT);
          reviewed = true;
          t0 = performance.now(); // time from the player's last press
          rh.processInput(Button.ACTION);
        }
        await new Promise(r => setTimeout(r, 20));
      }
      const ms = Math.round(performance.now() - t0);
      const hitches = perf.getHitchSnapshot().slice(before);
      console.log(`[${name}] start->command ${ms}ms (mode=${s.ui.getMode()}) hitches=${hitches.length}`);
      for (const h of hitches.sort((a, b) => b.durationMs - a.durationMs).slice(0, 12)) {
        console.log(`[${name}]   ${h.kind} ${Math.round(h.durationMs)}ms ${h.label} phase=${h.phase} spans=${(h.activeSpans || []).join(",").slice(0, 160)} loader=${h.loaderPending}/${h.loaderInflight}`);
      }
      return true;
    }, sceneName);
  }
  if (sceneName === "settings-gamepad") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      await s.ui.setMode(UiMode.SETTINGS_GAMEPAD);
      return true;
    });
  }
  if (sceneName === "desktop-no-touch") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const tc = document.getElementById("touchControls");
      const visible = tc ? tc.classList.contains("visible") : false;
      console.log(`[desktop-no-touch] enableTouchControls=${s.enableTouchControls} domVisible=${visible}`);
      return true;
    });
  }
  if (sceneName === "starter-pidgey-shiny") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { Button } = await import("/src/enums/buttons.ts");
      const { SpeciesId } = await import("/src/enums/species-id.ts");
      const { DexAttr } = await import("/src/enums/dex-attr.ts");
      s.enableTutorials = false;
      if (s.gameData?.dexData?.[SpeciesId.PIDGEY]) {
        s.gameData.dexData[SpeciesId.PIDGEY].caughtAttr |=
          DexAttr.NON_SHINY | DexAttr.SHINY | DexAttr.DEFAULT_VARIANT | DexAttr.VARIANT_2 | DexAttr.VARIANT_3;
      }
      globalThis.dev.starterSelect();
      await new Promise(r => setTimeout(r, 500));
      const h = s.ui.getHandler();
      const idx = h?.filteredStarterContainers?.findIndex(c => c.species.speciesId === SpeciesId.PIDGEY) ?? -1;
      if (idx >= 0) {
        h.setScrollCursor?.(Math.floor(idx / 9));
        h.setCursor?.(idx % 9);
      }
      if (h?.processInput) {
        for (let i = 0; i < 4; i++) {
          h.processInput(Button.CYCLE_SHINY);
          await new Promise(r => setTimeout(r, 150));
        }
      }
      const c = idx >= 0 ? h.filteredStarterContainers[idx] : null;
      console.log(`[starter-pidgey-shiny] idx=${idx} tex=${c?.icon?.texture?.key} frame=${c?.icon?.frame?.name}`);
      return true;
    });
  }
  if (sceneName === "starter-oshawott-solrock") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { Button } = await import("/src/enums/buttons.ts");
      const { SpeciesId } = await import("/src/enums/species-id.ts");
      const { DexAttr } = await import("/src/enums/dex-attr.ts");
      const { ER_ID_MAP } = await import("/src/data/elite-redux/er-id-map.ts");
      const solrockSystemId = ER_ID_MAP?.species?.["2670"] ?? SpeciesId.SOLROCK;
      s.enableTutorials = false;
      for (const sp of [SpeciesId.OSHAWOTT, solrockSystemId]) {
        if (s.gameData?.dexData?.[sp]) {
          s.gameData.dexData[sp].caughtAttr |=
            DexAttr.NON_SHINY | DexAttr.SHINY | DexAttr.DEFAULT_VARIANT | DexAttr.VARIANT_2 | DexAttr.VARIANT_3;
        }
      }
      globalThis.dev.starterSelect();
      await new Promise(r => setTimeout(r, 500));
      const h = s.ui.getHandler();
      const idx = h?.filteredStarterContainers?.findIndex(c => c.species.speciesId === SpeciesId.OSHAWOTT) ?? -1;
      if (idx >= 0) {
        h.setScrollCursor?.(Math.floor(idx / 9));
        h.setCursor?.(idx % 9);
        h.processInput?.(Button.CYCLE_SHINY);
        await new Promise(r => setTimeout(r, 200));
      }
      const c = idx >= 0 ? h.filteredStarterContainers[idx] : null;
      console.log(`[starter-oshawott-solrock] oshawottIdx=${idx} tex=${c?.icon?.texture?.key} frame=${c?.icon?.frame?.name}`);
      return true;
    });
  }
  if (sceneName === "battle-info-dreamcatcher") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { SpeciesId } = await import("/src/enums/species-id.ts");
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      const { GameModes } = await import("/src/enums/game-modes.ts");
      const { setPendingDevStarters } = await import("/src/dev-tools/registry.ts");
      const { getPokemonSpecies } = await import("/src/utils/pokemon-utils.ts");
      const { PassivesChallenge } = await import("/src/data/challenge.ts");
      const { Button } = await import("/src/enums/buttons.ts");

      s.enableTutorials = false;
      const sp = getPokemonSpecies(SpeciesId.JIRACHI);
      const megaIdx = Math.max(0, sp.forms.findIndex(f => f.formKey.includes("mega")));
      setPendingDevStarters([
        { speciesId: SpeciesId.JIRACHI, shiny: false, variant: 0, formIndex: megaIdx, abilityIndex: 0, passive: true, nature: 0, pokerus: false, ivs: [31, 31, 31, 31, 31, 31] },
      ]);
      const tp = s.phaseManager.getCurrentPhase();
      tp.gameMode = GameModes.CLASSIC;
      s.ui.setMode(UiMode.MESSAGE);
      s.ui.clearText();
      tp.end();

      const deadline = Date.now() + 15000;
      while (Date.now() < deadline && s.ui.getMode() !== UiMode.COMMAND) {
        await new Promise(r => setTimeout(r, 150));
      }
      const mon = s.getPlayerPokemon?.();
      if (mon) {
        mon.formIndex = megaIdx;
        mon.passive = true;
        mon.calculateStats();
        const pc = new PassivesChallenge();
        pc.value = 2;
        s.gameMode.challenges.push(pc);
      }
      s.ui.getHandler()?.processInput?.(Button.STATS);
      await new Promise(r => setTimeout(r, 300));
      s.ui.getHandler()?.processInput?.(Button.RIGHT);
      await new Promise(r => setTimeout(r, 150));
      s.ui.getHandler()?.processInput?.(Button.ACTION);
      await new Promise(r => setTimeout(r, 150));
      s.ui.getHandler()?.processInput?.(Button.DOWN);
      s.ui.getHandler()?.processInput?.(Button.DOWN);
      await new Promise(r => setTimeout(r, 200));
      console.log(`[battle-info-dreamcatcher] mode=${s.ui.getMode()} hasMon=${!!mon} form=${mon?.getFormKey?.()}`);
      return true;
    });
  }
  if (sceneName === "attack-shiny-lab") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { SpeciesId } = await import("/src/enums/species-id.ts");
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      const { GameModes } = await import("/src/enums/game-modes.ts");
      const { setPendingDevStarters } = await import("/src/dev-tools/registry.ts");
      const { Button } = await import("/src/enums/buttons.ts");

      s.enableTutorials = false;
      setPendingDevStarters([
        { speciesId: SpeciesId.CHARMANDER, shiny: true, variant: 0, formIndex: 0, abilityIndex: 0, passive: false, nature: 0, pokerus: false, ivs: [31, 31, 31, 31, 31, 31] },
      ]);
      const tp = s.phaseManager.getCurrentPhase();
      tp.gameMode = GameModes.CLASSIC;
      s.ui.setMode(UiMode.MESSAGE);
      s.ui.clearText();
      tp.end();

      const deadline = Date.now() + 15000;
      while (Date.now() < deadline && s.ui.getMode() !== UiMode.COMMAND) {
        await new Promise(r => setTimeout(r, 150));
      }
      const mon = s.getPlayerPokemon?.();
      if (mon) {
        mon.customPokemonData.erShinyLabName = "cosmos";
        mon.shiny = true;
        mon.updateInfo?.(true);
      }
      s.ui.getHandler()?.processInput?.(Button.ACTION);
      await new Promise(r => setTimeout(r, 120));
      s.ui.getHandler()?.processInput?.(Button.ACTION);
      await new Promise(r => setTimeout(r, 250));
      console.log(`[attack-shiny-lab] mode=${s.ui.getMode()} hasMon=${!!mon} fx=${mon?.customPokemonData?.erShinyLabName}`);
      return true;
    });
  }
  if (sceneName === "mega-heatran-battle") {
    return await page.evaluate(async () => {
      const s = globalThis.dev.scene;
      const { SpeciesId } = await import("/src/enums/species-id.ts");
      const { UiMode } = await import("/src/enums/ui-mode.ts");
      const { GameModes } = await import("/src/enums/game-modes.ts");
      const { setPendingDevStarters } = await import("/src/dev-tools/registry.ts");
      const { getPokemonSpecies } = await import("/src/utils/pokemon-utils.ts");

      s.enableTutorials = false;
      const sp = getPokemonSpecies(SpeciesId.HEATRAN);
      const megaIdx = Math.max(0, sp.forms.findIndex(f => f.formKey === "mega"));
      setPendingDevStarters([
        { speciesId: SpeciesId.HEATRAN, shiny: false, variant: 0, formIndex: megaIdx, abilityIndex: 0, passive: false, nature: 0, pokerus: false, ivs: [31, 31, 31, 31, 31, 31] },
      ]);
      const tp = s.phaseManager.getCurrentPhase();
      tp.gameMode = GameModes.CLASSIC;
      s.ui.setMode(UiMode.MESSAGE);
      s.ui.clearText();
      tp.end();

      const deadline = Date.now() + 15000;
      while (Date.now() < deadline && s.ui.getMode() !== UiMode.COMMAND) {
        await new Promise(r => setTimeout(r, 150));
      }
      const mon = s.getPlayerPokemon?.();
      await new Promise(r => setTimeout(r, 300));
      console.log(`[mega-heatran-battle] mode=${s.ui.getMode()} form=${mon?.getFormKey?.()} tex=${mon?.getSprite?.()?.texture?.key} frame=${mon?.getSprite?.()?.frame?.name}`);
      return true;
    });
  }
  throw new Error(`Unknown scene: ${sceneName}`);
}

let browser;
try {
  const url = baseUrl ?? (await startVite());
  console.log(`[visual-autotest] Connecting to ${url}`);
  const chromeCandidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  const executablePath = chromeCandidates.find(p => fs.existsSync(p));
  browser = await puppeteer.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--autoplay-policy=no-user-gesture-required"],
    defaultViewport: { width: 1280, height: 720 },
  });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", e => pageErrors.push(e.message));
  // Forward scene logs (lines starting with "[") so scene measurements reach the terminal.
  page.on("console", m => {
    const t = m.text();
    if (t.startsWith("[")) console.log("  page:", t);
  });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => document.querySelector("canvas")?.width > 0, { timeout: 60000 });
  await page.waitForFunction(
    () => {
      const s = globalThis.dev?.scene;
      return s?.gameData != null && s?.ui?.getHandler?.() != null && s?.scene?.isActive?.();
    },
    { timeout: 120000, polling: 500 },
  );
  // Advance past initial boot/title fade
  for (let i = 0; i < 12; i++) {
    const h = await page.evaluate(() => globalThis.dev.scene.ui.getHandler()?.constructor?.name);
    if (h === "TitleUiHandler") break;
    await page.keyboard.press("Enter");
    await new Promise(r => setTimeout(r, 350));
  }

  for (const sc of scenes) {
    console.log(`\n=== SCENE: ${sc} ===`);
    // VISUAL_TEST_THROTTLE=slow emulates a slow connection (CDN-like latency) after boot, so only
    // in-scene asset downloads are slowed (a throttled dev-server boot takes minutes).
    if (process.env.VISUAL_TEST_THROTTLE === "slow") {
      await page.emulateNetworkConditions({ download: (1.5 * 1024 * 1024) / 8, upload: (750 * 1024) / 8, latency: 300 });
    }
    // VISUAL_TEST_STALL=<url fragment> holds matching requests for 10s, to reproduce a stalled
    // sprite download (e.g. "pokemon/7." for Squirtle).
    if (process.env.VISUAL_TEST_STALL && !page.__stallInstalled) {
      page.__stallInstalled = true;
      const frag = process.env.VISUAL_TEST_STALL;
      await page.setRequestInterception(true);
      page.on("request", r => {
        if (r.isInterceptResolutionHandled()) return;
        if (r.url().includes(frag)) {
          setTimeout(() => r.continue().catch(() => {}), 10000);
        } else {
          r.continue().catch(() => {});
        }
      });
    }
    try {
      await openScene(page, sc);
      await new Promise(r => setTimeout(r, 700));
      const outPath = path.join(OUT_DIR, `${sc}.png`);
      await page.screenshot({ path: outPath });
      const report = await detectTextOverlaps(page);
      console.log(`  Screenshot: ${outPath}`);
      console.log(`  Handler: ${report.handler} | Visible texts: ${report.textCount} | Overlaps: ${report.overlaps.length}`);
      for (const ov of report.overlaps.slice(0, 12)) {
        console.log(`    [OVERLAP ${ov.ox}x${ov.oy}px] "${ov.a}" (${ov.aRect}) <-> "${ov.b}" (${ov.bRect})`);
      }
    } catch (err) {
      console.error(`  [ERROR in ${sc}]: ${err?.message ?? err}`);
    }
  }
  if (pageErrors.length) {
    console.log(`\nPage errors (${pageErrors.length}):`);
    for (const e of pageErrors.slice(0, 5)) console.log(`  - ${e}`);
  }
} finally {
  if (browser) await browser.close();
  stopVite();
}
