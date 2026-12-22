/*
 * Biome & World Studio — "The Cartographer's Table" (Phase 1)
 *
 * Three zoom-linked lenses inside Battle Frontier Emerald:
 *   1. WORLD ATLAS   — Concentric Depth Rings (exact initBiomeDepths walk) + Lanes,
 *                      CDN arena postcards, drag-to-link with END refusal, Vanilla Ghost,
 *                      Reverse Habitat Finder, Player's-Eye Map, Lost Lands tray.
 *   2. WORKSHOP      — 7 focused tabs (Passport, Stage & Sound w/ 60 FPS Battle Stage &
 *                      40-wave clock, Habitat Board w/ Pokédex Ripple & Trainers,
 *                      Identity Rules A–G, Market Heatmap + 4×4 Preview, Encounters, Routes).
 *   3. WORLD RULES   — Routing, Visit Length histogram, Overstay Heat curve,
 *                      Timeline-owned Finale Safety chips, Map Landmarks deck.
 */
(() => {
  const RAW_ASSETS = "https://raw.githubusercontent.com/Heraklines/er-assets/main";
  const POKEAPI_SPRITE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
  const BIOME_ID_TOWN = 0;
  const BIOME_ID_END = 50;
  const TIME_ALL = -1;
  const TIME_DAWN = 0;
  const TIME_DAY = 1;
  const TIME_DUSK = 2;
  const TIME_NIGHT = 3;
  const SPECIFIC_TIMES = [TIME_DAWN, TIME_DAY, TIME_DUSK, TIME_NIGHT];
  const TIME_META = {
    [-1]: { key: "ALL", label: "ALL", icon: "◎" },
    0: { key: "DAWN", label: "Dawn", icon: "✧" },
    1: { key: "DAY", label: "Day", icon: "☀" },
    2: { key: "DUSK", label: "Dusk", icon: "◐" },
    3: { key: "NIGHT", label: "Night", icon: "☾" },
  };
  const TIER_LABELS = [
    "Common",
    "Uncommon",
    "Rare",
    "Super Rare",
    "Ultra Rare",
    "Boss",
    "Boss Rare",
    "Boss Super Rare",
    "Boss Ultra Rare",
  ];
  const RIBBON_COLORS = ["#34d399", "#e8c670", "#60a5fa", "#c084fc", "#f97316", "#f43f5e", "#2dd4bf", "#a3e635"];

  // ---- Pure er-world-core mirror (exact parity with src/.../er-world-core.ts) --
  function normalizeLink(entry) {
    if (Array.isArray(entry)) {
      return [Number(entry[0]), Math.max(1, Math.floor(Number(entry[1]) || 1))];
    }
    return [Number(entry), 1];
  }

  function computeBiomeDepths(linksByBiome, allIds) {
    const depths = {};
    const traces = {};
    depths[BIOME_ID_TOWN] = [0, 1];
    traces[BIOME_ID_TOWN] = { parent: null, depth: 0, linkWeight: 1 };

    function traverse(biomeId, depth, stackDepth) {
      if (stackDepth > 256 || biomeId === BIOME_ID_END) {
        return;
      }
      const links = linksByBiome.get(biomeId) || [];
      for (const raw of links) {
        const [targetId, weight] = normalizeLink(raw);
        if (targetId === BIOME_ID_END || !Number.isFinite(targetId)) {
          continue;
        }
        const existing = depths[targetId];
        if (!existing || weight < existing[1] || (depth < existing[0] && weight === existing[1])) {
          depths[targetId] = [depth + 1, weight];
          traces[targetId] = { parent: biomeId, depth: depth + 1, linkWeight: weight };
          traverse(targetId, depth + 1, stackDepth + 1);
        }
      }
    }

    traverse(BIOME_ID_TOWN, 0, 0);
    let maxDepth = 0;
    for (const v of Object.values(depths)) {
      if (v[0] > maxDepth) {
        maxDepth = v[0];
      }
    }
    depths[BIOME_ID_END] = [maxDepth + 1, 1];
    traces[BIOME_ID_END] = { parent: null, depth: maxDepth + 1, linkWeight: 1 };

    const unreachable = [];
    for (const id of allIds) {
      if (id === BIOME_ID_END) {
        continue;
      }
      if (!Object.hasOwn(depths, id)) {
        unreachable.push(id);
      }
    }
    return { depths, traces, unreachable };
  }

  function findClosedPockets(linksByBiome, allIds) {
    const nodes = allIds.filter(id => id !== BIOME_ID_END);
    const nodeSet = new Set(nodes);
    let idx = 0;
    const indices = new Map();
    const lowlink = new Map();
    const onStack = new Set();
    const stack = [];
    const sccs = [];

    function strongConnect(v) {
      indices.set(v, idx);
      lowlink.set(v, idx);
      idx++;
      stack.push(v);
      onStack.add(v);
      for (const raw of linksByBiome.get(v) || []) {
        const [w] = normalizeLink(raw);
        if (!nodeSet.has(w)) {
          continue;
        }
        if (!indices.has(w)) {
          strongConnect(w);
          lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
        } else if (onStack.has(w)) {
          lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
        }
      }
      if (lowlink.get(v) === indices.get(v)) {
        const comp = [];
        let w = -1;
        do {
          w = stack.pop();
          onStack.delete(w);
          comp.push(w);
        } while (w !== v);
        sccs.push(comp);
      }
    }

    for (const id of nodes) {
      if (!indices.has(id)) {
        strongConnect(id);
      }
    }

    const pockets = [];
    const maxSize = Math.max(2, Math.floor(nodes.length * 0.45));
    for (const comp of sccs) {
      if (comp.length < 2 || comp.length > maxSize) {
        continue;
      }
      const set = new Set(comp);
      let escapes = false;
      for (const v of comp) {
        for (const raw of linksByBiome.get(v) || []) {
          const [w] = normalizeLink(raw);
          if (nodeSet.has(w) && !set.has(w)) {
            escapes = true;
            break;
          }
        }
        if (escapes) {
          break;
        }
      }
      if (!escapes) {
        pockets.push([...comp].sort((a, b) => a - b));
      }
    }
    return pockets;
  }

  function hashFnv1a(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0 || 1;
  }

  function makeRng(seedStr) {
    let s = hashFnv1a(seedStr);
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 0x100000000;
    };
  }

  function canonicalJson(v) {
    if (v === null || typeof v !== "object") {
      return JSON.stringify(v);
    }
    if (Array.isArray(v)) {
      return `[${v.map(canonicalJson).join(",")}]`;
    }
    const keys = Object.keys(v)
      .filter(k => v[k] !== undefined)
      .sort();
    return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(",")}}`;
  }

  function deepClone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function humanizeKey(k) {
    return String(k || "")
      .replace(/^ER_/, "")
      .split("_")
      .filter(Boolean)
      .map(w => w.charAt(0) + w.slice(1).toLowerCase())
      .join(" ");
  }

  function clockPhaseFor(wave, offset = 0) {
    const cycle = (((Math.floor(wave || 0) + Math.floor(offset || 0)) % 40) + 40) % 40;
    if (cycle < 15) {
      return { phase: "DAY", cycle };
    }
    if (cycle < 20) {
      return { phase: "DUSK", cycle };
    }
    if (cycle < 35) {
      return { phase: "NIGHT", cycle };
    }
    return { phase: "DAWN", cycle };
  }

  function nextUtcMidnightIso() {
    const now = new Date();
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
    return next.toISOString();
  }

  // ---- Studio Singleton State ----------------------------------------------
  const state = {
    initialized: false,
    catalog: null,
    vanillaByKey: new Map(),
    vanillaById: new Map(),
    vanillaDepths: {},
    speciesList: [],
    speciesById: new Map(),
    itemsList: [],
    itemsByKey: new Map(),
    bgmList: [],
    encounterCatalog: null,
    getCustomConditions: () => ({}),
    getCustomItems: () => [],
    getCustomEncounters: () => [],
    getCustomTrainers: () => [],
    callbacks: {},

    // Sparse overlays: { schema: 1, meta: {}, biomes: { VOLCANO: {...} } }
    baseline: { schema: 1, meta: {}, biomes: {} },
    overrides: { schema: 1, meta: {}, biomes: {} },

    // UI navigation
    lens: "atlas", // "atlas" | "workshop" | "world-rules"
    selectedKey: "VOLCANO",
    wsTab: "passport", // passport | stage | habitat | identity | market | encounters | routes
    sidebarQuery: "",
    sidebarFilter: "all", // all | edited | issues | rules

    // Wave Lens (PacingContract stub)
    waveMode: "classic", // classic | sprint
    waveNum: 140,
    overstay: 0,
    clockOffset: 0,

    // Atlas UI state
    atlasLayout: "radial", // radial | lanes
    atlasClock: "DAY", // DAY | DUSK | NIGHT
    showRings: true,
    showWeights: true,
    showVanillaGhost: false,
    showPlayersEye: false,
    finderSpeciesId: null,
    finderQuery: "",
    showOrphansModal: false,
    atlasZoom: 0.44,
    atlasPanX: 0,
    atlasPanY: 0,
    atlasHasAutoFit: false,
    playersEyeSeed: "ER-7F3A",
    playersEyePrevId: 8, // Beach
    playersEyeMapTier: 1,
    atlasToast: null,
    atlasToastTimer: null,
    refusedNodeId: null,

    // Stage & Sound state
    stageSceneIdx: 0,
    stagePlayingCycle: false,
    stageSeed: "ER-2026",
    stageStartWave: 140,
    stageAudio: null,
    stageAudioKey: null,
    stageRafId: 0,
    stageImgCache: new Map(),

    // Habitat state
    habitatTime: TIME_ALL,
    habitatView: "ladder", // ladder | grid
    habitatShowEmptyGrid: false,
    pickerModal: null, // { kind: "species"|"trainer"|"signature"|"flavor"|"finder", tier?, query }

    // Identity state
    ruleSearch: "",

    // Market state
    marketSeed: "7F3A",

    // Safety & Daily-rollover guard state
    safetyExpanded: false,
    depthShiftAckModal: false,
    pendingAckReason: "",
    pendingDeferDaily: true,

    // Multi-turn AI Biome & World Forger
    aiEndpoint: "",
    aiScope: "auto", // "auto" | "biome" | "world"
    aiPrompt: "",
    aiBusy: false,
    aiStatus: "",
    aiError: "",
    aiHistory: [],
    aiProposal: null, // { summary, warnings, depthShifts, biomes, hunks: [{ id, biomeKey, field, label, preview, checked }] }
  };

  // ---- Effective Biome Computation -----------------------------------------
  function getOverride(key) {
    return state.overrides.biomes?.[key] || null;
  }

  function hasBiomeEdits(key) {
    const ov = getOverride(key);
    return Boolean(ov && Object.keys(ov).length > 0);
  }

  function countBiomeEdits(key) {
    const ov = getOverride(key);
    if (!ov) {
      return 0;
    }
    let count = 0;
    for (const [k, v] of Object.entries(ov)) {
      if (v === undefined) {
        continue;
      }
      if (k === "rules" && v && typeof v === "object") {
        count += Object.keys(v).length;
      } else if (k === "economy" && v && typeof v === "object") {
        count += Object.keys(v).length;
      } else if (k === "encounters" && v && typeof v === "object") {
        count += Object.keys(v).length;
      } else if (k === "pokemonPool" && v && typeof v === "object") {
        for (const tm of Object.values(v)) {
          count += Object.keys(tm || {}).length;
        }
      } else if (k === "trainerPool" && v && typeof v === "object") {
        count += Object.keys(v).length;
      } else {
        count += 1;
      }
    }
    return count;
  }

  function getEffectiveBiome(key) {
    const base = state.vanillaByKey.get(key);
    if (!base) {
      return null;
    }
    const ov = getOverride(key);
    if (!ov) {
      return base;
    }

    const pokemonPool = deepClone(base.pokemonPool);
    if (ov.pokemonPool) {
      for (const [tKey, tm] of Object.entries(ov.pokemonPool)) {
        if (!pokemonPool[tKey]) {
          pokemonPool[tKey] = {};
        }
        for (const [todKey, list] of Object.entries(tm || {})) {
          pokemonPool[tKey][todKey] = [...list];
        }
      }
    }
    const trainerPool = deepClone(base.trainerPool);
    if (ov.trainerPool) {
      for (const [tKey, list] of Object.entries(ov.trainerPool)) {
        trainerPool[tKey] = [...list];
      }
    }
    const rules = { ...(base.rules || {}) };
    if (ov.rules === null) {
      for (const k of Object.keys(rules)) {
        Reflect.deleteProperty(rules, k);
      }
    } else if (ov.rules && typeof ov.rules === "object") {
      for (const [k, v] of Object.entries(ov.rules)) {
        if (v === null) {
          Reflect.deleteProperty(rules, k);
        } else if (v !== undefined) {
          rules[k] = deepClone(v);
        }
      }
    }
    const economy = {
      cheap: [...(base.economy?.cheap || [])],
      dear: [...(base.economy?.dear || [])],
      signature: [...(base.economy?.signature || [])],
      priceMod: base.economy?.priceMod ?? 1,
      buysDear: base.economy?.buysDear ?? null,
      noShop: Boolean(base.economy?.noShop),
    };
    if (ov.economy && typeof ov.economy === "object") {
      if (Array.isArray(ov.economy.cheap)) {
        economy.cheap = [...ov.economy.cheap];
      }
      if (Array.isArray(ov.economy.dear)) {
        economy.dear = [...ov.economy.dear];
      }
      if (Array.isArray(ov.economy.signature)) {
        economy.signature = [...ov.economy.signature];
      }
      if (typeof ov.economy.priceMod === "number") {
        economy.priceMod = ov.economy.priceMod;
      }
      if (ov.economy.buysDear !== undefined) {
        economy.buysDear = ov.economy.buysDear;
      }
      if (ov.economy.noShop !== undefined) {
        economy.noShop = Boolean(ov.economy.noShop);
      }
    }
    const encounters = { ...(base.encounters || {}) };
    if (ov.encounters === null) {
      for (const k of Object.keys(encounters)) {
        Reflect.deleteProperty(encounters, k);
      }
    } else if (ov.encounters && typeof ov.encounters === "object") {
      for (const [k, v] of Object.entries(ov.encounters)) {
        if (v === null) {
          Reflect.deleteProperty(encounters, k);
        } else if (v !== undefined) {
          encounters[k] = deepClone(v);
        }
      }
    }
    const itemFlavor = ov.itemFlavor === undefined ? base.itemFlavor : ov.itemFlavor ? deepClone(ov.itemFlavor) : null;

    return {
      ...base,
      biomeLinks: ov.biomeLinks ? deepClone(ov.biomeLinks) : base.biomeLinks,
      pokemonPool,
      trainerPool,
      trainerChance: typeof ov.trainerChance === "number" ? ov.trainerChance : base.trainerChance,
      weatherPool: ov.weatherPool ? deepClone(ov.weatherPool) : base.weatherPool,
      terrainPool: ov.terrainPool ? deepClone(ov.terrainPool) : base.terrainPool,
      bgm: ov.bgm === undefined ? base.bgm : ov.bgm || base.bgKey,
      rules,
      economy,
      encounters,
      itemFlavor,
    };
  }

  function mutateBiomeOverride(key, mutator) {
    const base = state.vanillaByKey.get(key);
    if (!base) {
      return;
    }
    if (!state.overrides.biomes) {
      state.overrides.biomes = {};
    }
    const cur = deepClone(state.overrides.biomes[key] || {});
    mutator(cur, base);
    // Prune fields matching vanilla
    if (cur.biomeLinks && canonicalJson(cur.biomeLinks) === canonicalJson(base.biomeLinks)) {
      Reflect.deleteProperty(cur, "biomeLinks");
    }
    if (cur.trainerChance !== undefined && cur.trainerChance === base.trainerChance) {
      Reflect.deleteProperty(cur, "trainerChance");
    }
    if (cur.bgm !== undefined && (cur.bgm || base.bgKey) === base.bgm) {
      Reflect.deleteProperty(cur, "bgm");
    }
    if (cur.weatherPool && canonicalJson(cur.weatherPool) === canonicalJson(base.weatherPool)) {
      Reflect.deleteProperty(cur, "weatherPool");
    }
    if (cur.terrainPool && canonicalJson(cur.terrainPool) === canonicalJson(base.terrainPool)) {
      Reflect.deleteProperty(cur, "terrainPool");
    }
    if (cur.pokemonPool) {
      for (const [tKey, tm] of Object.entries(cur.pokemonPool)) {
        for (const [todKey, list] of Object.entries(tm || {})) {
          const baseList = base.pokemonPool?.[tKey]?.[todKey] || [];
          if (canonicalJson(list) === canonicalJson(baseList)) {
            Reflect.deleteProperty(tm, todKey);
          }
        }
        if (Object.keys(tm || {}).length === 0) {
          Reflect.deleteProperty(cur.pokemonPool, tKey);
        }
      }
      if (Object.keys(cur.pokemonPool).length === 0) {
        Reflect.deleteProperty(cur, "pokemonPool");
      }
    }
    if (cur.trainerPool) {
      for (const [tKey, list] of Object.entries(cur.trainerPool)) {
        const baseList = base.trainerPool?.[tKey] || [];
        if (canonicalJson(list) === canonicalJson(baseList)) {
          Reflect.deleteProperty(cur.trainerPool, tKey);
        }
      }
      if (Object.keys(cur.trainerPool).length === 0) {
        Reflect.deleteProperty(cur, "trainerPool");
      }
    }
    if (cur.rules && typeof cur.rules === "object") {
      for (const [rk, rv] of Object.entries(cur.rules)) {
        const bv = base.rules?.[rk];
        if ((rv === null && bv === undefined) || (rv !== null && canonicalJson(rv) === canonicalJson(bv))) {
          Reflect.deleteProperty(cur.rules, rk);
        }
      }
      if (Object.keys(cur.rules).length === 0) {
        Reflect.deleteProperty(cur, "rules");
      }
    }
    if (cur.economy && typeof cur.economy === "object") {
      const be = base.economy || { cheap: [], dear: [], signature: [], priceMod: 1 };
      if (cur.economy.cheap && canonicalJson(cur.economy.cheap) === canonicalJson(be.cheap || [])) {
        Reflect.deleteProperty(cur.economy, "cheap");
      }
      if (cur.economy.dear && canonicalJson(cur.economy.dear) === canonicalJson(be.dear || [])) {
        Reflect.deleteProperty(cur.economy, "dear");
      }
      if (cur.economy.signature && canonicalJson(cur.economy.signature) === canonicalJson(be.signature || [])) {
        Reflect.deleteProperty(cur.economy, "signature");
      }
      if (cur.economy.priceMod !== undefined && cur.economy.priceMod === (be.priceMod ?? 1)) {
        Reflect.deleteProperty(cur.economy, "priceMod");
      }
      if (cur.economy.buysDear !== undefined && (cur.economy.buysDear || null) === (be.buysDear || null)) {
        Reflect.deleteProperty(cur.economy, "buysDear");
      }
      if (cur.economy.noShop !== undefined && Boolean(cur.economy.noShop) === Boolean(be.noShop)) {
        Reflect.deleteProperty(cur.economy, "noShop");
      }
      if (Object.keys(cur.economy).length === 0) {
        Reflect.deleteProperty(cur, "economy");
      }
    }
    if (cur.encounters && typeof cur.encounters === "object") {
      for (const [ek, ev] of Object.entries(cur.encounters)) {
        const bv = base.encounters?.[ek];
        if ((ev === null && bv === undefined) || (ev !== null && canonicalJson(ev) === canonicalJson(bv))) {
          Reflect.deleteProperty(cur.encounters, ek);
        }
      }
      if (Object.keys(cur.encounters).length === 0) {
        Reflect.deleteProperty(cur, "encounters");
      }
    }
    if (cur.itemFlavor !== undefined && canonicalJson(cur.itemFlavor) === canonicalJson(base.itemFlavor || null)) {
      Reflect.deleteProperty(cur, "itemFlavor");
    }

    if (Object.keys(cur).length === 0) {
      Reflect.deleteProperty(state.overrides.biomes, key);
    } else {
      state.overrides.biomes[key] = cur;
    }
    state.callbacks.onChange?.();
    renderNow();
  }

  function resetBiomeToVanilla(key) {
    if (state.overrides.biomes && key in state.overrides.biomes) {
      Reflect.deleteProperty(state.overrides.biomes, key);
      state.callbacks.onChange?.();
      renderNow();
    }
  }

  // ---- World Validation & Ripple -------------------------------------------
  function getWeatherList() {
    const base = (state.catalog?.weathers || []).map(w => ({ ...w, custom: false }));
    const customs = Object.values(state.getCustomConditions() || {})
      .filter(c => c && c.kind === "weather" && typeof c.id === "number")
      .map(c => ({
        id: c.id,
        key: c.enumKey || c.key,
        name: c.name,
        custom: true,
        enabled: c.enabled !== false,
        vfx: c.vfx,
      }));
    return [...base, ...customs];
  }

  function getTerrainList() {
    const base = (state.catalog?.terrains || []).map(t => ({ ...t, custom: false }));
    const customs = Object.values(state.getCustomConditions() || {})
      .filter(c => c && c.kind === "terrain" && typeof c.id === "number")
      .map(c => ({
        id: c.id,
        key: c.enumKey || c.key,
        name: c.name,
        custom: true,
        enabled: c.enabled !== false,
        vfx: c.vfx,
      }));
    return [...base, ...customs];
  }

  function weatherNameById(id) {
    const found = getWeatherList().find(w => w.id === Number(id));
    return found ? (found.custom ? `✦ ${found.name}` : found.name) : `#${id}`;
  }

  function terrainNameById(id) {
    const found = getTerrainList().find(t => t.id === Number(id));
    return found ? (found.custom ? `✦ ${found.name}` : found.name) : `#${id}`;
  }

  function typeNameById(id) {
    const found = (state.catalog?.pokemonTypes || []).find(t => t.id === Number(id));
    return found ? found.name : `Type #${id}`;
  }

  function effectiveRosterFor(pool, tod) {
    const out = {};
    for (let t = 0; t <= 8; t++) {
      const tm = pool?.[t] || pool?.[String(t)] || {};
      const all = tm[TIME_ALL] || tm[String(TIME_ALL)] || [];
      if (tod === TIME_ALL) {
        out[t] = [...all];
      } else {
        const spec = tm[tod] || tm[String(tod)] || [];
        const seen = new Set(all);
        const merged = [...all];
        for (const sp of spec) {
          if (!seen.has(sp)) {
            seen.add(sp);
            merged.push(sp);
          }
        }
        out[t] = merged;
      }
    }
    return out;
  }

  function computeEffectLines(biome) {
    const lines = [];
    const r = biome.rules || {};
    if (r.weather !== undefined && r.weather !== null) {
      lines.push(`Always ${weatherNameById(r.weather)}`);
    } else if (biome.id === 18 && Object.keys(biome.weatherPool || {}).length === 1 && biome.weatherPool[1]) {
      lines.push("Always sunny");
    } else if (biome.id === 10 && Object.keys(biome.weatherPool || {}).length === 1 && biome.weatherPool[2]) {
      lines.push("Always raining");
    }
    if (r.terrain !== undefined && r.terrain !== null) {
      lines.push(`${terrainNameById(r.terrain)} terrain`);
    }
    if (r.ambushChance > 0) {
      lines.push(
        r.ambushDefenseGate
          ? `Wild ambush ${r.ambushChance}% (Def vs foe Atk)`
          : `Wild ambush ${r.ambushChance}% (if slower)`,
      );
    }
    if (r.doubleBattleMult > 1) {
      lines.push(`Double battles ×${r.doubleBattleMult}`);
    }
    if (r.typeBoost) {
      lines.push(`${typeNameById(r.typeBoost.type)} moves +${Math.round((r.typeBoost.mult - 1) * 100)}%`);
    }
    if (r.unresistedType !== undefined && r.unresistedType !== null) {
      lines.push(`${typeNameById(r.unresistedType)} moves are never resisted`);
    }
    if (r.entryStatus && r.entryStatus.chance > 0) {
      lines.push(`${r.entryStatus.chance}% ${r.entryStatus.kind} risk on switch-in`);
    }
    if (r.darkness) {
      lines.push("Darkness (-10% acc unless Flash/Illuminate)");
    }
    if (r.accuracyMult && r.accuracyMult !== 1) {
      lines.push(`All accuracy ×${r.accuracyMult}`);
    }
    if (r.groundedAccuracyMult && r.groundedAccuracyMult !== 1) {
      lines.push(`Zero-G grounded accuracy ×${r.groundedAccuracyMult}`);
    }
    if (r.swimmerSpdDrop) {
      lines.push("Non-swimmers lose 1 Speed stage on entry");
    }
    if (r.groundedSpdDrop) {
      lines.push("Grounded Pokémon lose 1 Speed stage on entry");
    }
    if (r.bogChip) {
      lines.push("Bog attrition: 1/16 turn-end chip (non-Poison/Steel)");
    }
    if (r.perTurnHealFraction) {
      lines.push(`Calm waters: heals 1/${Math.round(1 / r.perTurnHealFraction)} HP each turn`);
    }
    if (r.runNeverFails) {
      lines.push("Running and switching never fail");
    }
    if (r.darkCritBoost) {
      lines.push("Dread: Dark attackers gain +1 crit stage");
    }
    if (r.fairyBlessing) {
      lines.push("Fairy blessing: infatuation immunity & faster status recovery");
    }
    if (r.berrySaveChance > 0) {
      lines.push(`${r.berrySaveChance}% chance to preserve eaten Berries`);
    }
    if (r.statStageFreeze) {
      lines.push("Hallowed stillness: stat stages are frozen");
    }
    if (r.wildFusionChancePct > 0) {
      lines.push(`${r.wildFusionChancePct}% wild Pokémon spawn fused`);
    }
    if (r.wildLevelBonus > 0) {
      lines.push(`Wild Pokémon spawn +${r.wildLevelBonus} levels`);
    }
    if (r.regionalBoost || r.reduxFormBoost) {
      lines.push("Exotic spawns: boosted Regional & Redux forms");
    }
    if (r.wildItemCount) {
      lines.push(`Wild foes hold ${r.wildItemCount.guaranteed}+ items (${r.wildItemCount.secondPct}% 2nd)`);
    }
    if (r.wildItemDropCount > 0) {
      lines.push(`Wild foes drop ${r.wildItemDropCount} items`);
    }
    if (r.extraRewardSlots > 0) {
      lines.push(`+${r.extraRewardSlots} extra post-battle reward slot`);
    }
    if (r.moneyLossPctPerFaint > 0) {
      lines.push(`Lose ${r.moneyLossPctPerFaint}% money per trainer faint`);
    }
    if (r.shopNoHeal) {
      lines.push("Scarcity: market sells no healing items");
    }
    if (biome.economy?.noShop) {
      lines.push("No Biome Market in this region");
    }
    return lines;
  }

  function evaluateWorld() {
    const biomes = (state.catalog?.biomes || []).map(b => getEffectiveBiome(b.key));
    const allIds = biomes.map(b => b.id);
    const linksMap = new Map(biomes.map(b => [b.id, b.biomeLinks || []]));
    const byId = new Map(biomes.map(b => [b.id, b]));
    const depthRes = computeBiomeDepths(linksMap, allIds);
    const closedPockets = findClosedPockets(linksMap, allIds);

    const errors = [];
    const warnings = [];
    const infos = [];
    const healSet = new Set(state.catalog?.shop?.categoryPools?.HEAL || []);

    for (const id of depthRes.unreachable) {
      const b = byId.get(id);
      errors.push({
        code: "UNREACHABLE_FROM_TOWN",
        biomeId: id,
        biomeKey: b?.key,
        message: `${b?.name || `#${id}`} is unreachable from Town (drifted into Lost Lands).`,
        fixLabel: "Link from Plains",
      });
    }

    for (const b of biomes) {
      const links = b.biomeLinks || [];
      for (const raw of links) {
        const [tid] = normalizeLink(raw);
        if (tid === BIOME_ID_END) {
          errors.push({
            code: "LINK_INTO_END",
            biomeId: b.id,
            biomeKey: b.key,
            message: `${b.name} links directly into End (finale routing only).`,
            fixLabel: "Remove link",
          });
        }
      }
      if (b.id !== BIOME_ID_END) {
        const liveExits = links.filter(l => normalizeLink(l)[0] !== BIOME_ID_END && byId.has(normalizeLink(l)[0]));
        if (liveExits.length === 0) {
          errors.push({
            code: "DEAD_END",
            biomeId: b.id,
            biomeKey: b.key,
            message: `${b.name} has no exits — runs entering can never move on.`,
            fixLabel: "Add exit → Plains",
          });
        } else if (liveExits.every(l => normalizeLink(l)[1] > 1)) {
          warnings.push({
            code: "ALL_EXITS_WEIGHTED",
            biomeId: b.id,
            biomeKey: b.key,
            message: `Every exit from ${b.name} is 1-in-n weighted (may roll zero base exits).`,
            fixLabel: "Make first exit always",
          });
        }
      }

      for (const tod of SPECIFIC_TIMES) {
        const eff = effectiveRosterFor(b.pokemonPool, tod);
        const total = Object.values(eff).reduce((a, l) => a + l.length, 0);
        if (total === 0) {
          errors.push({
            code: "EMPTY_ROSTER_AT_TIME",
            biomeId: b.id,
            biomeKey: b.key,
            message: `${b.name} has zero wild Pokémon during ${TIME_META[tod].label}.`,
            fixLabel: "Reset Habitat",
          });
        }
      }

      const wSum = Object.values(b.weatherPool || {}).reduce((a, v) => a + (Number(v) > 0 ? Number(v) : 0), 0);
      if (wSum <= 0) {
        errors.push({
          code: "EMPTY_WEATHER_POOL",
          biomeId: b.id,
          biomeKey: b.key,
          message: `${b.name} weather pool weights sum to 0.`,
          fixLabel: "Set Clear 1",
        });
      } else if (
        b.rules?.weather !== undefined
        && b.rules?.weather !== null
        && Object.entries(b.weatherPool || {}).some(([k, w]) => Number(k) !== 0 && Number(w) > 0)
      ) {
        infos.push({
          code: "FORCED_WEATHER_SHADOWS_POOL",
          biomeId: b.id,
          biomeKey: b.key,
          message: `${b.name} forces ambient weather, shadowing its weather pool.`,
        });
      }

      const tSum = Object.values(b.terrainPool || {}).reduce((a, v) => a + (Number(v) > 0 ? Number(v) : 0), 0);
      if (tSum <= 0) {
        errors.push({
          code: "EMPTY_TERRAIN_POOL",
          biomeId: b.id,
          biomeKey: b.key,
          message: `${b.name} terrain pool weights sum to 0.`,
          fixLabel: "Set None 1",
        });
      }

      // Stacked accuracy info
      const accs = [];
      if (b.rules?.darkness) {
        accs.push(0.9);
      }
      if (typeof b.rules?.accuracyMult === "number" && b.rules.accuracyMult !== 1) {
        accs.push(b.rules.accuracyMult);
      }
      if (typeof b.rules?.groundedAccuracyMult === "number" && b.rules.groundedAccuracyMult !== 1) {
        accs.push(b.rules.groundedAccuracyMult);
      }
      if (accs.length >= 2) {
        const comb = accs.reduce((a, c) => a * c, 1);
        infos.push({
          code: "STACKED_ACCURACY",
          biomeId: b.id,
          biomeKey: b.key,
          message: `${b.name} stacks accuracy modifiers (combined ×${comb.toFixed(2)}).`,
        });
      }

      // Banner overflow
      const lines = computeEffectLines(b);
      if (lines.length > 6) {
        warnings.push({
          code: "BANNER_OVERFLOW",
          biomeId: b.id,
          biomeKey: b.key,
          message: `${b.name} has ${lines.length} banner lines (in-game footer caps at 6).`,
        });
      }

      if (b.economy?.noShop && (b.economy.signature?.length || 0) > 0) {
        warnings.push({
          code: "SIGNATURE_SUPPRESSED_NO_SHOP",
          biomeId: b.id,
          biomeKey: b.key,
          message: `${b.name} has No Shop enabled; ${b.economy.signature.length} signature item(s) won't stock.`,
        });
      } else if (b.rules?.shopNoHeal && (b.economy?.signature || []).some(k => healSet.has(k))) {
        warnings.push({
          code: "SIGNATURE_SUPPRESSED_NO_HEAL",
          biomeId: b.id,
          biomeKey: b.key,
          message: `${b.name} has Shop No-Heal enabled; healing signature item(s) won't stock.`,
        });
      }
    }

    for (const pocket of closedPockets) {
      const names = pocket.map(id => byId.get(id)?.name || `#${id}`).join(" ⇄ ");
      warnings.push({
        code: "CLOSED_POCKET",
        biomeId: pocket[0],
        biomeKey: byId.get(pocket[0])?.key,
        message: `Closed pocket (${names}) can only escape via surprise nodes or finale routing.`,
        pocket,
        fixLabel: "Add escape → Plains",
      });
    }

    // Depth shifts vs vanilla
    const depthShifts = [];
    for (const b of biomes) {
      const prev = state.vanillaDepths[b.id];
      const next = depthRes.depths[b.id];
      const pD = prev ? prev[0] : null;
      const nD = next ? next[0] : null;
      const pW = prev ? prev[1] : null;
      const nW = next ? next[1] : null;
      if (pD !== nD || pW !== nW) {
        depthShifts.push({
          biomeId: b.id,
          biomeKey: b.key,
          name: b.name,
          fromDepth: pD,
          toDepth: nD,
          fromWeight: pW,
          toWeight: nW,
        });
      }
    }
    if (depthShifts.length > 0) {
      warnings.push({
        code: "DEPTH_SHIFT",
        message: `Depth Shift: ${depthShifts.length} biome(s) changed ring/weight — Daily Run weights will shift.`,
        shifts: depthShifts,
        fixLabel: "Review & Daily Guard",
      });
    }

    // Pokédex Habitat Ripple
    const ripple = computeRipple(biomes);
    if (ripple.orphaned.length > 0) {
      const names = ripple.orphaned
        .slice(0, 3)
        .map(id => speciesName(id))
        .join(", ");
      warnings.push({
        code: "SPECIES_ORPHANED",
        message: `${ripple.orphaned.length} species lost their last wild habitat (${names}${ripple.orphaned.length > 3 ? "…" : ""}).`,
        speciesIds: ripple.orphaned,
      });
    }

    return { biomes, byId, linksMap, depthRes, errors, warnings, infos, depthShifts, closedPockets, ripple };
  }

  function catchableMap(biomes) {
    const map = new Map();
    for (const b of biomes) {
      for (let t = 0; t <= 8; t++) {
        const tm = b.pokemonPool?.[t] || b.pokemonPool?.[String(t)] || {};
        for (const [todStr, list] of Object.entries(tm)) {
          if (!Array.isArray(list)) {
            continue;
          }
          for (const spId of list) {
            let entries = map.get(spId);
            if (!entries) {
              entries = [];
              map.set(spId, entries);
            }
            entries.push({ biomeId: b.id, biomeKey: b.key, tier: t, tod: Number(todStr) });
          }
        }
      }
    }
    return map;
  }

  function computeRipple(draftBiomes) {
    const baseBiomes = state.catalog?.biomes || [];
    const baseMap = catchableMap(baseBiomes);
    const draftMap = catchableMap(draftBiomes);
    const allSp = new Set([...baseMap.keys(), ...draftMap.keys()]);
    const gained = [];
    const lost = [];
    const newlyCatchable = [];
    const orphaned = [];
    for (const sp of allSp) {
      const bSet = new Set((baseMap.get(sp) || []).map(e => e.biomeId));
      const dSet = new Set((draftMap.get(sp) || []).map(e => e.biomeId));
      for (const bid of dSet) {
        if (!bSet.has(bid)) {
          gained.push({ speciesId: sp, biomeId: bid });
        }
      }
      for (const bid of bSet) {
        if (!dSet.has(bid)) {
          lost.push({ speciesId: sp, biomeId: bid });
        }
      }
      if (bSet.size === 0 && dSet.size > 0) {
        newlyCatchable.push(sp);
      }
      if (bSet.size > 0 && dSet.size === 0) {
        orphaned.push(sp);
      }
    }
    return { gained, lost, newlyCatchable, orphaned, draftMap };
  }

  function speciesName(id) {
    return state.speciesById.get(Number(id))?.name || `Species #${id}`;
  }

  function speciesSpriteUrl(id) {
    const numId = Number(id);
    const sp = state.speciesById.get(numId);
    if (numId >= 1 && numId <= 1025) {
      return `${POKEAPI_SPRITE}/${numId}.png`;
    }
    if (sp?.dex >= 1 && sp.dex <= 1025 && numId < 10000) {
      return `${POKEAPI_SPRITE}/${sp.dex}.png`;
    }
    if (sp?.slug) {
      return `${RAW_ASSETS}/images/pokemon/elite-redux/${sp.slug}/front.png`;
    }
    const baseDex = numId % 2000;
    if (baseDex >= 1 && baseDex <= 1025) {
      return `${POKEAPI_SPRITE}/${baseDex}.png`;
    }
    return `${POKEAPI_SPRITE}/25.png`;
  }

  function biomeBgUrl(bgKey) {
    return `${RAW_ASSETS}/images/arenas/${bgKey}_bg.png`;
  }

  function biomePlateUrl(plateKey) {
    return `${RAW_ASSETS}/images/arenas/${plateKey}.png`;
  }

  // ---- Layout Engine (Radial Depth Rings & Lanes) --------------------------
  function computeAtlasLayout(world) {
    const { biomes, depthRes } = world;
    const byRing = new Map();
    let maxRing = 0;
    for (const b of biomes) {
      if (b.id === BIOME_ID_END) {
        continue;
      }
      const d = depthRes.depths[b.id];
      if (!d) {
        continue;
      }
      const ring = d[0];
      if (ring > maxRing) {
        maxRing = ring;
      }
      if (!byRing.has(ring)) {
        byRing.set(ring, []);
      }
      byRing.get(ring).push(b);
    }
    const endRing = maxRing + 1;
    const positions = new Map();

    if (state.atlasLayout === "radial") {
      const cx = 920;
      const cy = 740;
      const ringStep = 132;
      positions.set(BIOME_ID_TOWN, { x: cx, y: cy, ring: 0 });
      for (let r = 1; r <= maxRing; r++) {
        const list = (byRing.get(r) || []).sort((a, b) => a.id - b.id);
        const radius = r * ringStep;
        const n = list.length;
        const startAngle = -Math.PI / 2 + (r % 2 === 0 ? 0.22 : 0);
        list.forEach((b, i) => {
          const angle = startAngle + (i / Math.max(1, n)) * Math.PI * 2;
          positions.set(b.id, {
            x: cx + Math.cos(angle) * radius,
            y: cy + Math.sin(angle) * radius,
            ring: r,
          });
        });
      }
      const endRadius = endRing * ringStep + 26;
      positions.set(BIOME_ID_END, { x: cx, y: cy - endRadius, ring: endRing });
      return { positions, maxRing, endRing, cx, cy, ringStep, endRadius };
    }

    // Lanes view: vertical ring columns
    const colX = 110;
    const colGap = 210;
    const rowGap = 94;
    for (let r = 0; r <= maxRing; r++) {
      const list = (byRing.get(r) || []).sort((a, b) => a.id - b.id);
      const startY = Math.max(95, 440 - ((list.length - 1) * rowGap) / 2);
      list.forEach((b, i) => {
        positions.set(b.id, { x: colX + r * colGap, y: startY + i * rowGap, ring: r });
      });
    }
    positions.set(BIOME_ID_END, { x: colX + endRing * colGap + 30, y: 440, ring: endRing });
    return { positions, maxRing, endRing, colX, colGap };
  }

  // ---- Seeded Player's-Eye Map & 4x4 Market Simulators ---------------------
  function simulatePlayersEye(world) {
    const curId = state.vanillaByKey.get(state.selectedKey)?.id ?? 18;
    const rng = makeRng(`${state.playersEyeSeed}:${curId}:${state.playersEyePrevId}`);
    const visibleLimit = 2 + Math.max(0, state.playersEyeMapTier);
    const excluded = new Set([curId, BIOME_ID_TOWN, BIOME_ID_END, Number(state.playersEyePrevId)]);
    const rawLinks = world.linksMap.get(curId) || [];
    const nodes = [];
    const chosen = new Set();

    for (const raw of rawLinks) {
      const [tid, w] = normalizeLink(raw);
      if (excluded.has(tid) || chosen.has(tid)) {
        continue;
      }
      if (w <= 1 || Math.floor(rng() * w) === 0) {
        chosen.add(tid);
        nodes.push({ biomeId: tid, source: "base", weight: w });
      }
    }
    if (nodes.length === 0 && rawLinks.length > 0) {
      for (const raw of rawLinks) {
        const [tid, w] = normalizeLink(raw);
        if (!excluded.has(tid) && !chosen.has(tid)) {
          chosen.add(tid);
          nodes.push({ biomeId: tid, source: "base", weight: w });
          break;
        }
      }
    }
    const pool = world.biomes.map(b => b.id).filter(id => !excluded.has(id) && !chosen.has(id));
    for (let i = 0; i < 3 && pool.length > 0; i++) {
      if (rng() < 0.5) {
        const pickIdx = Math.floor(rng() * pool.length);
        const picked = pool.splice(pickIdx, 1)[0];
        chosen.add(picked);
        nodes.push({ biomeId: picked, source: "surprise", weight: 2 });
      }
    }
    return nodes.map((n, idx) => ({ ...n, revealed: idx < visibleLimit }));
  }

  function simulateMarketGrid(biome) {
    const shop = state.catalog?.shop || {};
    const cats = shop.categories || [];
    const pools = shop.categoryPools || {};
    const econ = biome.economy || { cheap: [], dear: [], signature: [], priceMod: 1 };
    const cheapSet = new Set(econ.cheap || []);
    const dearSet = new Set(econ.dear || []);
    const rng = makeRng(`${state.marketSeed}:${biome.key}:${state.waveNum}`);
    const waveMoney = Math.round(250 + state.waveNum * 18);
    const slots = [];

    const itemMeta = key => {
      const cat = cats.find(c => (pools[c] || []).includes(key)) || "HELD";
      const custom = state.getCustomItems().find(ci => ci.key === key);
      return {
        key,
        name: custom?.name || state.itemsByKey.get(key)?.name || humanizeKey(key),
        cat,
        custom: Boolean(custom),
      };
    };

    const priceFor = (cat, tierFactor = 1.2) => {
      let mod = econ.priceMod ?? 1;
      if (cheapSet.has(cat)) {
        mod *= 0.7;
      }
      if (dearSet.has(cat)) {
        mod *= 1.4;
      }
      return Math.max(10, Math.floor((waveMoney * tierFactor * mod) / 10) * 10);
    };

    for (const sigKey of (econ.signature || []).slice(0, 6)) {
      if (biome.rules?.shopNoHeal && (pools.HEAL || []).includes(sigKey)) {
        continue;
      }
      const m = itemMeta(sigKey);
      slots.push({
        ...m,
        isSignature: true,
        priceState: cheapSet.has(m.cat) ? "cheap" : dearSet.has(m.cat) ? "dear" : "normal",
        price: priceFor(m.cat, 1.2),
      });
    }

    const weightedCats = [];
    for (const c of cats) {
      if (biome.rules?.shopNoHeal && c === "HEAL") {
        continue;
      }
      const w = cheapSet.has(c) ? 3 : dearSet.has(c) ? 1 : 2;
      for (let i = 0; i < w; i++) {
        weightedCats.push(c);
      }
    }

    const used = new Set(slots.map(s => s.key));
    let guard = 0;
    while (slots.length < 16 && guard < 120 && weightedCats.length > 0) {
      guard++;
      const cat = weightedCats[Math.floor(rng() * weightedCats.length)];
      const list = pools[cat] || [];
      if (list.length === 0) {
        continue;
      }
      const key = list[Math.floor(rng() * list.length)];
      if (used.has(key) && guard < 80) {
        continue;
      }
      used.add(key);
      const tf = cat === "KEYSTONE" || cat === "ARCANE" ? 3.2 : cat === "HEAL" || cat === "BALLS" ? 0.35 : 1.2;
      slots.push({
        key,
        name: state.itemsByKey.get(key)?.name || humanizeKey(key),
        cat,
        custom: false,
        isSignature: false,
        priceState: cheapSet.has(cat) ? "cheap" : dearSet.has(cat) ? "dear" : "normal",
        price: priceFor(cat, tf),
      });
    }
    return slots;
  }

  // ---- Vital Signs (Heuristic Gauges) --------------------------------------
  function computeVitals(biome) {
    const r = biome.rules || {};
    const e = biome.encounters || {};
    const ec = biome.economy || {};
    const danger = Math.min(
      100,
      Math.round(
        18
          + (r.entryStatus?.chance || 0) * 1.4
          + (r.ambushChance || 0) * 1.1
          + (r.darkness ? 14 : 0)
          + (r.bogChip ? 16 : 0)
          + (r.wildLevelBonus || 0) * 8
          + (e.bossEveryWave ? 35 : (e.bossPct || 0) * 0.55)
          + (r.wildFusionChancePct || 0) * 0.4,
      ),
    );
    const baseTr = biome.trainerChance > 0 ? 100 / biome.trainerChance : 0;
    const trainerDensity = Math.min(100, Math.round(baseTr * (e.trainerMult ?? 1) * 5.2));
    const bossPressure = Math.min(100, Math.round(e.bossEveryWave ? 96 : 15 + (e.bossPct || 0) * 1.3));
    const loot = Math.min(
      100,
      Math.round(
        20
          + (r.extraRewardSlots || 0) * 28
          + (r.wildItemDropCount || 0) * 18
          + (r.wildItemCount ? 34 : 0)
          + (biome.itemFlavor?.chance || 0) * 0.9,
      ),
    );
    const shopVal = ec.noShop
      ? 0
      : Math.min(
          100,
          Math.round(
            45
              + (ec.cheap?.length || 0) * 10
              - (ec.dear?.length || 0) * 6
              + (ec.signature?.length || 0) * 4
              - ((ec.priceMod ?? 1) - 1) * 35,
          ),
        );
    const uniq = new Set();
    for (let t = 0; t <= 8; t++) {
      for (const arr of Object.values(biome.pokemonPool?.[t] || {})) {
        for (const id of arr || []) {
          uniq.add(id);
        }
      }
    }
    const variety = Math.min(100, Math.round((uniq.size / 42) * 100));

    return [
      {
        label: "Danger",
        val: danger,
        tip: "Heuristic: entry status, ambush, darkness, bog, fusion, wild level & boss pressure.",
      },
      { label: "Trainers", val: trainerDensity, tip: "Heuristic: (1 / trainerChance) × trainerMult." },
      { label: "Boss Pressure", val: bossPressure, tip: "Heuristic: bossEveryWave gauntlet or wild bossPct." },
      {
        label: "Loot Value",
        val: loot,
        tip: "Heuristic: extra rewards, wild item drops, factory held items & item flavor chance.",
      },
      {
        label: "Shop Value",
        val: Math.max(0, shopVal),
        tip: "Heuristic: cheap vs dear categories, signature slots, priceMod & noShop.",
      },
      {
        label: "Variety",
        val: variety,
        tip: `Heuristic: ${uniq.size} unique species across all 9 tiers & 5 time buckets.`,
      },
    ];
  }

  // ---- Toast helper --------------------------------------------------------
  function flashAtlasToast(msg, ok = false) {
    state.atlasToast = { msg, ok };
    clearTimeout(state.atlasToastTimer);
    state.atlasToastTimer = setTimeout(() => {
      state.atlasToast = null;
      const el = document.getElementById("bw-atlas-toast");
      if (el) {
        el.remove();
      }
    }, 3400);
    renderNow();
  }

  // ---- 60 FPS Live Biome Battle Stage Canvas -------------------------------
  function loadImg(url) {
    if (!url) {
      return null;
    }
    const cached = state.stageImgCache.get(url);
    if (cached) {
      return cached;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const entry = { img, loaded: false, failed: false };
    img.onload = () => {
      if (url.includes("/images/pokemon/") && typeof window.erNormalizeSpriteImage === "function") {
        window.erNormalizeSpriteImage(img, url, normImg => {
          entry.img = normImg;
          entry.loaded = true;
        });
        return;
      }
      entry.loaded = true;
    };
    img.onerror = () => {
      entry.failed = true;
    };
    img.src = url;
    state.stageImgCache.set(url, entry);
    return entry;
  }

  function resolveScenePlate(biome, sceneIdx, phase) {
    const scenes = biome.scenes || [{ day: `${biome.bgKey}_bg`, dusk: null, night: null, ignoreTimeTint: false }];
    const scene = scenes[sceneIdx] || scenes[0];
    let plateKey = scene.day;
    let fallbackNote = "";
    if (phase === "NIGHT") {
      if (scene.night) {
        plateKey = scene.night;
      } else if (scene.dusk) {
        plateKey = scene.dusk;
        fallbackNote = "Night → using Dusk plate (fallback)";
      } else {
        plateKey = scene.day;
        fallbackNote = "Night → using Day plate + tint";
      }
    } else if (phase === "DUSK") {
      if (scene.dusk) {
        plateKey = scene.dusk;
      } else {
        plateKey = scene.day;
        fallbackNote = "Dusk → using Day plate + tint";
      }
    } else if (phase === "DAWN") {
      plateKey = scene.day;
      fallbackNote = "Dawn → uses Day plate (engine rule)";
    }
    return { plateKey, ignoreTimeTint: Boolean(scene.ignoreTimeTint), fallbackNote, scene };
  }

  function stopStageLoop() {
    if (state.stageRafId) {
      cancelAnimationFrame(state.stageRafId);
      state.stageRafId = 0;
    }
  }

  function startStageLoop() {
    stopStageLoop();
    const canvas = document.getElementById("bw-stage-canvas");
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    const particles = Array.from({ length: 42 }, (_, i) => ({
      x: (i * 37) % 480,
      y: (i * 53) % 270,
      speed: 0.7 + ((i * 19) % 10) * 0.14,
      size: 1.5 + (i % 3),
    }));
    let lastTs = performance.now();
    let cycleAccum = 0;

    function tick(ts) {
      const c = document.getElementById("bw-stage-canvas");
      if (!c || state.lens !== "workshop" || state.wsTab !== "stage") {
        state.stageRafId = 0;
        return;
      }
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      if (state.stagePlayingCycle) {
        cycleAccum += dt;
        if (cycleAccum >= 0.2) {
          cycleAccum = 0;
          state.waveNum = (state.waveNum % 40) + 1;
          const waveInput = document.getElementById("bw-wave-input");
          if (waveInput) {
            waveInput.value = String(state.waveNum);
          }
        }
      }

      const biome = getEffectiveBiome(state.selectedKey);
      if (!biome) {
        return;
      }
      const clock = clockPhaseFor(state.waveNum, state.clockOffset);
      const effPhase = biome.timeLock || clock.phase;
      const resolved = resolveScenePlate(biome, state.stageSceneIdx, effPhase);

      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = "#07100c";
      ctx.fillRect(0, 0, 480, 270);

      // Background plate
      const bgEntry = loadImg(biomePlateUrl(resolved.plateKey));
      if (bgEntry?.loaded) {
        ctx.drawImage(bgEntry.img, 0, 0, 480, 270);
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, 270);
        grad.addColorStop(0, "#132920");
        grad.addColorStop(1, "#08140f");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 480, 270);
      }

      // Arena bases (_a player / _b foe)
      const baseA = loadImg(`${RAW_ASSETS}/images/arenas/${biome.bgKey}_a.png`);
      const baseB = loadImg(`${RAW_ASSETS}/images/arenas/${biome.bgKey}_b.png`);
      if (baseB?.loaded) {
        ctx.drawImage(baseB.img, 265, 96, 175, 58);
      }
      if (baseA?.loaded) {
        ctx.drawImage(baseA.img, 24, 186, 210, 76);
      }

      // Day/Dusk/Night atmospheric tint (when !ignoreTimeTint)
      if (!resolved.ignoreTimeTint) {
        if (effPhase === "DUSK") {
          ctx.fillStyle = "rgba(180, 92, 52, 0.24)";
          ctx.fillRect(0, 0, 480, 270);
        } else if (effPhase === "NIGHT") {
          ctx.fillStyle = "rgba(22, 32, 82, 0.44)";
          ctx.fillRect(0, 0, 480, 270);
        } else if (effPhase === "DAWN") {
          ctx.fillStyle = "rgba(216, 128, 152, 0.16)";
          ctx.fillRect(0, 0, 480, 270);
        }
      }

      // Active Terrain ground glow (forced or dominant pool)
      const activeTerrainId =
        biome.rules?.terrain !== undefined && biome.rules?.terrain !== null
          ? biome.rules.terrain
          : Number(Object.entries(biome.terrainPool || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || 0);
      if (activeTerrainId > 0) {
        const terrainColors = {
          1: "rgba(180, 120, 255, 0.22)",
          2: "rgba(250, 224, 72, 0.2)",
          3: "rgba(52, 211, 153, 0.22)",
          4: "rgba(236, 72, 153, 0.22)",
        };
        const customT = getTerrainList().find(t => t.id === activeTerrainId && t.custom);
        ctx.fillStyle = customT?.vfx?.tintColor
          ? `${customT.vfx.tintColor}38`
          : terrainColors[activeTerrainId] || "rgba(52, 211, 153, 0.18)";
        ctx.fillRect(0, 155, 480, 115);
      }

      // Sample wild Pokémon sprites from effective roster at active time of day
      const todNum = { DAWN: 0, DAY: 1, DUSK: 2, NIGHT: 3 }[effPhase] ?? 1;
      const roster = effectiveRosterFor(biome.pokemonPool, todNum);
      const foeId = (roster[0] && roster[0][0]) || (roster[5] && roster[5][0]) || 25;
      const allyId = (roster[2] && roster[2][0]) || (roster[1] && roster[1][0]) || 6;
      const foeImg = loadImg(speciesSpriteUrl(foeId));
      const allyImg = loadImg(speciesSpriteUrl(allyId));
      const bob = Math.sin(ts / 420) * 2.5;
      if (foeImg?.loaded) {
        ctx.drawImage(foeImg.img, 314, 48 + bob, 78, 78);
      }
      if (allyImg?.loaded) {
        ctx.drawImage(allyImg.img, 86, 134 - bob, 88, 88);
      }

      // Active Weather VFX particles (forced or dominant pool, incl. custom ✦!)
      const activeWeatherId =
        biome.rules?.weather !== undefined && biome.rules?.weather !== null
          ? biome.rules.weather
          : Number(Object.entries(biome.weatherPool || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || 0);
      const customW = getWeatherList().find(w => w.id === activeWeatherId && w.custom);
      if (activeWeatherId > 0) {
        if (customW?.vfx?.tintColor) {
          ctx.fillStyle = customW.vfx.tintColor;
          ctx.globalAlpha = Number(customW.vfx.tintAlpha ?? 0.22);
          ctx.fillRect(0, 0, 480, 270);
          ctx.globalAlpha = 1;
        } else if (activeWeatherId === 1) {
          // Sunny shafts
          const sg = ctx.createRadialGradient(420, 20, 12, 340, 80, 280);
          sg.addColorStop(0, "rgba(255, 232, 148, 0.34)");
          sg.addColorStop(1, "rgba(255, 200, 80, 0)");
          ctx.fillStyle = sg;
          ctx.fillRect(0, 0, 480, 270);
        }
        for (const p of particles) {
          if (activeWeatherId === 2 || activeWeatherId === 7) {
            // Rain streaks
            p.x = (p.x - 140 * dt * p.speed + 480) % 480;
            p.y = (p.y + 320 * dt * p.speed) % 270;
            ctx.strokeStyle = "rgba(147, 197, 253, 0.65)";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - 5, p.y + 12);
            ctx.stroke();
          } else if (activeWeatherId === 3) {
            // Sandstorm grit
            p.x = (p.x + 210 * dt * p.speed) % 480;
            p.y = (p.y + 28 * dt * p.speed) % 270;
            ctx.fillStyle = "rgba(234, 198, 126, 0.6)";
            ctx.fillRect(p.x, p.y, p.size + 2, 1.5);
          } else if (activeWeatherId === 4 || activeWeatherId === 5) {
            // Snow / Hail
            p.x = (p.x + Math.sin(ts / 600 + p.y * 0.03) * 18 * dt + 480) % 480;
            p.y = (p.y + 68 * dt * p.speed) % 270;
            ctx.fillStyle = "rgba(235, 246, 255, 0.85)";
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          } else if (activeWeatherId === 6) {
            // Fog drift
            p.x = (p.x + 28 * dt * p.speed) % 480;
            ctx.fillStyle = "rgba(210, 232, 224, 0.14)";
            ctx.beginPath();
            ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Embers / custom sparkles
            p.y = (p.y - 44 * dt * p.speed + 270) % 270;
            p.x = (p.x + Math.sin(ts / 500 + p.y * 0.04) * 20 * dt + 480) % 480;
            ctx.fillStyle = customW?.vfx?.tintColor || "rgba(251, 146, 60, 0.78)";
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // HUD overlay pills inside stage
      ctx.fillStyle = "rgba(7, 14, 11, 0.78)";
      ctx.fillRect(10, 10, 178, 22);
      ctx.strokeStyle = "rgba(217, 180, 90, 0.55)";
      ctx.lineWidth = 1;
      ctx.strokeRect(10.5, 10.5, 177, 21);
      ctx.fillStyle = "#f5e3a8";
      ctx.font = "bold 11px 'JetBrains Mono', monospace";
      ctx.fillText(`${biome.name.toUpperCase()} · ${effPhase} T${clock.cycle}`, 18, 24);

      if (activeWeatherId > 0) {
        const wLbl = weatherNameById(activeWeatherId);
        ctx.fillStyle = "rgba(7, 14, 11, 0.78)";
        ctx.fillRect(310, 10, 160, 22);
        ctx.fillStyle = "#a7f3d0";
        ctx.fillText(wLbl.slice(0, 21), 318, 24);
      }

      state.stageRafId = requestAnimationFrame(tick);
    }

    state.stageRafId = requestAnimationFrame(tick);
  }

  // ---- Audio preview -------------------------------------------------------
  function toggleBgmPreview(bgmKey) {
    if (state.stageAudio && state.stageAudioKey === bgmKey) {
      state.stageAudio.pause();
      state.stageAudio = null;
      state.stageAudioKey = null;
      renderNow();
      return;
    }
    if (state.stageAudio) {
      state.stageAudio.pause();
      state.stageAudio = null;
    }
    const audio = new Audio(`${RAW_ASSETS}/audio/bgm/${bgmKey}.mp3`);
    audio.volume = 0.38;
    audio.onended = () => {
      state.stageAudio = null;
      state.stageAudioKey = null;
      renderNow();
    };
    audio.onerror = () => {
      state.stageAudio = null;
      state.stageAudioKey = null;
      flashAtlasToast(`BGM "${bgmKey}.mp3" not found on er-assets.`);
    };
    audio.play().catch(() => {});
    state.stageAudio = audio;
    state.stageAudioKey = bgmKey;
    renderNow();
  }

  // ---- Renderers -----------------------------------------------------------
  /** Run pacing: the Mode & Run Timeline's unsaved draft when it is loaded, else the shipped catalog. */
  function livePacing() {
    return window.erTimelineStudio?.livePacing?.() ?? state.catalog?.worldRules?.pacing ?? null;
  }

  /** Link chip into the Mode & Run Timeline (plain chip when that studio is not loaded). */
  function timelineLinkChip(label, tip) {
    if (!window.erTimelineStudio) {
      return `<span class="bw-chip bw-chip-gold">${esc(label)}</span>`;
    }
    return `<button type="button" class="bw-chip bw-chip-gold" data-bw-open-timeline style="cursor:pointer;font-family:inherit" title="${esc(tip)}">${esc(label)}</button>`;
  }

  function renderTopBar(_world) {
    const pacing = livePacing() || {
      finalWave: { classic: 200, sprint: 100 },
      finaleRoutingStartWave: { classic: 170, sprint: 85 },
      endEntryWave: { classic: 191, sprint: 96 },
    };
    const maxWave = pacing.finalWave[state.waveMode] || 200;
    if (state.waveNum > maxWave) {
      state.waveNum = maxWave;
    }
    const { phase, cycle } = clockPhaseFor(state.waveNum, state.clockOffset);
    const inFinale = state.waveNum >= (pacing.finaleRoutingStartWave[state.waveMode] || 170);
    const bstBump = state.overstay > 0 ? Math.min(100, Math.round((state.overstay / 10) * 100)) : 0;
    const lvlBump = state.overstay > 0 ? Math.min(10, state.overstay) : 0;

    return `
      <div class="bw-topbar">
        <div class="bw-lenses" role="tablist" aria-label="Biome and World Studio lenses">
          <button type="button" class="bw-lens-btn ${state.lens === "atlas" ? "is-active" : ""}" data-bw-lens="atlas">
            <span class="bw-lens-dot"></span> World Atlas
          </button>
          <button type="button" class="bw-lens-btn ${state.lens === "workshop" ? "is-active" : ""}" data-bw-lens="workshop">
            <span class="bw-lens-dot"></span> Biome Workshop
          </button>
          <button type="button" class="bw-lens-btn ${state.lens === "world-rules" ? "is-active" : ""}" data-bw-lens="world-rules">
            <span class="bw-lens-dot"></span> World Rules
          </button>
        </div>
        <div class="bw-wave-lens" title="Wave Lens powered by the Mode & Run Timeline's PacingContract (includes unsaved Timeline edits)">
          <span class="bw-wave-lens-lbl">Wave Lens</span>
          ${timelineLinkChip("PacingContract ↗", "Open this wave in the Mode & Run Timeline")}
          <select class="bw-select" data-bw-wave-mode>
            <option value="classic" ${state.waveMode === "classic" ? "selected" : ""}>Classic 200w</option>
            <option value="sprint" ${state.waveMode === "sprint" ? "selected" : ""}>Sprint 100w</option>
          </select>
          <label class="bw-mono" style="display:inline-flex;align-items:center;gap:4px">
            W <input id="bw-wave-input" type="number" min="1" max="${maxWave}" value="${state.waveNum}" class="bw-input bw-input-num bw-mono" data-bw-wave-num />
          </label>
          <label class="bw-mono" style="display:inline-flex;align-items:center;gap:4px" title="Overstay waves past 10-wave notoriety-free window">
            Overstay
            <select class="bw-select bw-mono" data-bw-overstay>
              ${Array.from({ length: 11 }, (_, i) => `<option value="${i}" ${state.overstay === i ? "selected" : ""}>+${i}</option>`).join("")}
            </select>
          </label>
          <span class="bw-phase-pill is-${phase} bw-mono">${TIME_META[{ DAWN: 0, DAY: 1, DUSK: 2, NIGHT: 3 }[phase]].icon} ${phase} T${cycle}</span>
          ${bstBump > 0 ? `<span class="bw-overstay-chip bw-mono">+${bstBump} BST · +${lvlBump} Lv</span>` : ""}
          ${inFinale ? `<span class="bw-finale-chip">🔒 Finale Zone (END @${pacing.endEntryWave[state.waveMode]})</span>` : ""}
        </div>
      </div>
    `;
  }

  function renderAtlasLens(world) {
    const layout = computeAtlasLayout(world);
    const { positions, maxRing, endRing } = layout;
    const selected = getEffectiveBiome(state.selectedKey) || world.biomes[0];
    const selectedId = selected.id;
    const errorIds = new Set(world.errors.map(e => e.biomeId).filter(x => x !== undefined));
    const pacing = livePacing();
    const endWave = pacing?.endEntryWave?.[state.waveMode] || 191;

    // Reverse Habitat Finder match map
    const finderHits = new Map();
    if (state.finderSpeciesId) {
      const entries = world.ripple.draftMap.get(Number(state.finderSpeciesId)) || [];
      for (const e of entries) {
        if (!finderHits.has(e.biomeId)) {
          finderHits.set(e.biomeId, []);
        }
        finderHits.get(e.biomeId).push(e);
      }
    }

    // Build SVG rings/lanes + edges
    let svgRings = "";
    if (state.showRings) {
      if (state.atlasLayout === "radial") {
        for (let r = 1; r <= maxRing; r++) {
          const rad = r * layout.ringStep;
          svgRings += `<circle class="bw-ring-circle" cx="${layout.cx}" cy="${layout.cy}" r="${rad}" />`;
          svgRings += `<text class="bw-ring-label" x="${layout.cx + rad - 18}" y="${layout.cy - 6}">R${r}</text>`;
        }
        svgRings += `<circle class="bw-ring-circle is-end" cx="${layout.cx}" cy="${layout.cy}" r="${layout.endRadius}" />`;
        svgRings += `<text class="bw-ring-label" x="${layout.cx + 78}" y="${layout.cy - layout.endRadius + 4}">END · synthetic max+1 (finale @${endWave})</text>`;
      } else {
        for (let r = 0; r <= endRing; r++) {
          const x = layout.colX + r * layout.colGap - 82;
          const isEnd = r === endRing;
          svgRings += `<rect class="bw-lane-col ${isEnd ? "is-end" : ""}" x="${x}" y="38" width="164" height="1080" />`;
          svgRings += `<text class="bw-ring-label" x="${x + 12}" y="58">${isEnd ? `END GATE (◆ R${endRing})` : `RING ${r}`}</text>`;
        }
      }
    }

    // Vanilla Ghost edges
    let svgGhost = "";
    if (state.showVanillaGhost) {
      for (const vb of state.catalog.biomes) {
        const from = positions.get(vb.id);
        if (!from) {
          continue;
        }
        for (const raw of vb.biomeLinks || []) {
          const [tid] = normalizeLink(raw);
          const to = positions.get(tid);
          if (!to) {
            continue;
          }
          svgGhost += `<line class="bw-edge-line is-ghost" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" />`;
        }
      }
    }

    // Active edges
    let svgEdges = "";
    const edgeLabels = [];
    for (const b of world.biomes) {
      const from = positions.get(b.id);
      if (!from) {
        continue;
      }
      for (const raw of b.biomeLinks || []) {
        const [tid, weight] = normalizeLink(raw);
        const to = positions.get(tid);
        if (!to) {
          continue;
        }
        const isRel = b.id === selectedId || tid === selectedId;
        const dim = state.finderSpeciesId ? !finderHits.has(b.id) && !finderHits.has(tid) : false;
        const mx = (from.x + to.x) / 2;
        const my = (from.y + to.y) / 2;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const bend = Math.min(34, Math.hypot(dx, dy) * 0.12);
        const nx = -dy / (Math.hypot(dx, dy) || 1);
        const ny = dx / (Math.hypot(dx, dy) || 1);
        const cx = mx + nx * bend;
        const cy = my + ny * bend;
        const cls = [
          "bw-edge-line",
          weight <= 1 ? "is-always" : "is-weighted",
          isRel ? "is-highlighted" : "",
          dim ? "is-dimmed" : "",
        ].join(" ");
        const tip = `${b.name} → ${world.byId.get(tid)?.name || tid} · ${
          weight <= 1 ? "always offered" : `offered 1 in ${weight} visits (rarity denominator)`
        }`;
        svgEdges += `<path class="${cls}" d="M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}" marker-end="url(#bw-arrow-${isRel ? "gold" : weight <= 1 ? "em" : "sl"})"><title>${esc(tip)}</title></path>`;
        if (state.showWeights && weight > 1 && (!dim || isRel)) {
          edgeLabels.push({ x: (from.x + 2 * cx + to.x) / 4, y: (from.y + 2 * cy + to.y) / 4, text: `1/${weight}` });
        }
      }
    }

    // Finale routing dotted gold ribbon into END
    const endPos = positions.get(BIOME_ID_END);
    let svgFinale = "";
    if (endPos) {
      svgFinale = `
        <path class="bw-edge-line is-finale" d="M ${endPos.x - 120} ${endPos.y + 62} Q ${endPos.x - 55} ${endPos.y + 26} ${endPos.x - 66} ${endPos.y}" marker-end="url(#bw-arrow-gold)" />
        <text class="bw-ring-label" x="${endPos.x - 196}" y="${endPos.y + 76}">⇢ Finale Routing @${endWave}</text>
      `;
    }

    let svgPills = "";
    for (const lbl of edgeLabels) {
      svgPills += `<rect class="bw-edge-pill-bg" x="${lbl.x - 15}" y="${lbl.y - 8}" width="30" height="16" rx="6" />`;
      svgPills += `<text class="bw-edge-pill-txt" x="${lbl.x}" y="${lbl.y}">${lbl.text}</text>`;
    }

    // Postcard Nodes
    const nodesHtml = world.biomes
      .filter(b => positions.has(b.id))
      .map(b => {
        const pos = positions.get(b.id);
        const isSel = b.id === selectedId;
        const isTown = b.id === BIOME_ID_TOWN;
        const isEnd = b.id === BIOME_ID_END;
        const isErr = errorIds.has(b.id);
        const edited = hasBiomeEdits(b.key);
        const hitList = finderHits.get(b.id);
        const isDim = Boolean(state.finderSpeciesId && !hitList);
        const cls = [
          "bw-node",
          isSel ? "is-selected" : "",
          isTown ? "is-town" : "",
          isEnd ? "is-end" : "",
          isErr ? "is-error" : "",
          isDim ? "is-dimmed" : "",
          hitList ? "is-finder-hit" : "",
          state.refusedNodeId === b.id ? "is-refused-shake" : "",
        ].join(" ");
        const subText = isEnd
          ? "Finale-only · ◆"
          : hitList
            ? hitList
                .slice(0, 2)
                .map(h => `${TIER_LABELS[h.tier]} ${TIME_META[h.tod].icon}`)
                .join(" · ")
            : `${(b.biomeLinks || []).length} exit${(b.biomeLinks || []).length === 1 ? "" : "s"}`;
        return `
          <div class="${cls}" data-bw-node="${esc(b.key)}" data-bw-node-id="${b.id}" style="transform:translate(${pos.x}px, ${pos.y}px)" title="Click to inspect · Double-click to open Workshop">
            <div class="bw-node-bg" style="background-image:url('${esc(biomeBgUrl(b.bgKey))}')"></div>
            <div class="bw-node-scrim"></div>
            <div class="bw-node-top">
              <span class="bw-node-ring bw-mono">${isTown ? "★ R0" : isEnd ? `◆ R${pos.ring}` : `R${pos.ring}`}</span>
              <span class="bw-node-badges">
                ${edited ? `<span class="bw-edit-dot" title="Edited overlay"></span>` : ""}
                ${isErr ? `<span title="Graph/roster error">⛔</span>` : ""}
              </span>
            </div>
            <div class="bw-node-bottom">
              <div style="min-width:0">
                <div class="bw-node-title">${esc(b.name)}</div>
                <div class="bw-node-sub bw-mono">${esc(subText)}</div>
              </div>
              <span class="bw-mono" style="font-size:9px;color:#8cb3a2">#${b.id}</span>
            </div>
            ${isEnd ? "" : `<button type="button" class="bw-link-handle" data-bw-link-start="${esc(b.key)}" title="Drag onto another biome to add a route">+→</button>`}
          </div>
        `;
      })
      .join("");

    // Inspector panel
    const selDepth = world.depthRes.depths[selectedId];
    const selTrace = world.depthRes.traces[selectedId];
    const parentName =
      selTrace?.parent !== null && selTrace?.parent !== undefined ? world.byId.get(selTrace.parent)?.name : null;
    const inbound = world.biomes.filter(b => (b.biomeLinks || []).some(l => normalizeLink(l)[0] === selectedId));
    const selLines = computeEffectLines(selected);
    const editCnt = countBiomeEdits(selected.key);

    const exitsHtml =
      selectedId === BIOME_ID_END
        ? `<div class="bw-chip bw-chip-gold" style="justify-content:center">END has no outgoing links (Endless jumps randomly)</div>`
        : (selected.biomeLinks || [])
            .map((raw, idx) => {
              const [tid, w] = normalizeLink(raw);
              const tBiome = world.byId.get(tid);
              return `
                <div class="bw-link-row">
                  <div class="bw-link-row-left">
                    <span style="color:${w <= 1 ? "#34d399" : "#94b3a6"}">${w <= 1 ? "━━▶" : "┄┄▶"}</span>
                    <button type="button" class="bw-btn bw-btn-xs" data-bw-select="${esc(tBiome?.key || "")}" style="border:none;background:transparent;padding:0;color:#e6f2ec">${esc(tBiome?.name || `#${tid}`)}</button>
                  </div>
                  <div class="bw-link-row-controls">
                    <span class="bw-mono" style="font-size:11px;color:${w <= 1 ? "#a7f3d0" : "#cbd5e1"}">${w <= 1 ? "always" : `1 in ${w}`}</span>
                    <button type="button" class="bw-btn bw-btn-xs" data-bw-link-weight="${idx}" data-dir="-1" title="More common (lower denominator)">−</button>
                    <button type="button" class="bw-btn bw-btn-xs" data-bw-link-weight="${idx}" data-dir="1" title="Rarer (higher denominator)">+</button>
                    <button type="button" class="bw-btn bw-btn-xs" data-bw-link-move="${idx}" data-dir="-1" ${idx === 0 ? "disabled" : ""} title="Move up (link order affects depth walk)">↑</button>
                    <button type="button" class="bw-btn bw-btn-xs" data-bw-link-move="${idx}" data-dir="1" ${idx === selected.biomeLinks.length - 1 ? "disabled" : ""} title="Move down">↓</button>
                    <button type="button" class="bw-btn bw-btn-xs bw-btn-danger" data-bw-link-rm="${idx}" title="Remove exit">×</button>
                  </div>
                </div>
              `;
            })
            .join("");

    const addExitOptions = world.biomes
      .filter(b => b.id !== BIOME_ID_END && b.id !== selectedId)
      .map(b => `<option value="${b.id}">${esc(b.name)} (#${b.id})</option>`)
      .join("");

    // Player's-Eye Map drawer
    const playersEyeHtml = state.showPlayersEye
      ? (() => {
          const rolled = simulatePlayersEye(world);
          return `
            <div class="bw-card bw-card-gold" style="margin-top:2px">
              <div class="bw-section-hdr">
                <span>🧭 Player's-Eye Map Preview — Leaving ${esc(selected.name)}</span>
                <div style="display:flex;gap:6px;align-items:center">
                  <label class="bw-mono" style="font-size:11px">Map Tier
                    <select class="bw-select" data-bw-pe-tier>
                      ${[0, 1, 2, 3].map(t => `<option value="${t}" ${state.playersEyeMapTier === t ? "selected" : ""}>T${t} (${2 + t} visible)</option>`).join("")}
                    </select>
                  </label>
                  <label class="bw-mono" style="font-size:11px">Prev
                    <select class="bw-select" data-bw-pe-prev>
                      <option value="-1">None</option>
                      ${world.biomes
                        .filter(b => b.id !== BIOME_ID_END)
                        .map(
                          b =>
                            `<option value="${b.id}" ${Number(state.playersEyePrevId) === b.id ? "selected" : ""}>${esc(b.name)}</option>`,
                        )
                        .join("")}
                    </select>
                  </label>
                  <button type="button" class="bw-btn bw-btn-xs bw-btn-gold" data-bw-pe-reroll>🎲 Reroll (${esc(state.playersEyeSeed)})</button>
                </div>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px">
                ${rolled
                  .map(n => {
                    const nb = world.byId.get(n.biomeId);
                    return `
                      <div class="bw-link-row" style="min-width:168px;border-color:${n.revealed ? (n.source === "surprise" ? "rgba(167,139,250,0.55)" : "rgba(52,211,153,0.55)") : "rgba(148,163,184,0.28)"};opacity:${n.revealed ? 1 : 0.6}">
                        <div>
                          <div style="font-weight:700">${n.revealed ? esc(nb?.name || `#${n.biomeId}`) : "??? (Hidden Node)"}</div>
                          <div class="bw-mono" style="font-size:10.5px;color:#93b5a6">
                            ${n.source === "surprise" ? "✦ Surprise 50% roll" : n.weight <= 1 ? "Base link · always" : `Base link · 1 in ${n.weight}`}
                            ${n.revealed ? "" : ` · reveals ${esc(nb?.name || "")}`}
                          </div>
                        </div>
                      </div>
                    `;
                  })
                  .join("")}
              </div>
            </div>
          `;
        })()
      : "";

    // Lost Lands tray (unreachable biomes)
    const lostLandsHtml =
      world.depthRes.unreachable.length > 0
        ? `
          <div class="bw-lost-lands">
            <span class="bw-chip bw-chip-red">⛔ LOST LANDS (${world.depthRes.unreachable.length} unreachable from Town)</span>
            ${world.depthRes.unreachable
              .map(id => {
                const ub = world.byId.get(id);
                return `
                  <span class="bw-chip">
                    ${esc(ub?.name || `#${id}`)}
                    <button type="button" class="bw-btn bw-btn-xs bw-btn-emerald" data-bw-fix-unreachable="${id}">Fix: Link from Plains</button>
                  </span>
                `;
              })
              .join("")}
          </div>
        `
        : "";

    return `
      <div class="bw-atlas-toolbar">
        <div class="bw-atlas-toolbar-group">
          <button type="button" class="bw-toggle-pill is-gold ${state.atlasLayout === "radial" ? "is-on" : ""}" data-bw-atlas-layout="radial">◎ Radial Rings</button>
          <button type="button" class="bw-toggle-pill is-gold ${state.atlasLayout === "lanes" ? "is-on" : ""}" data-bw-atlas-layout="lanes">▥ Lanes</button>
          <button type="button" class="bw-toggle-pill ${state.showRings ? "is-on" : ""}" data-bw-atlas-toggle="showRings">Rings</button>
          <button type="button" class="bw-toggle-pill ${state.showWeights ? "is-on" : ""}" data-bw-atlas-toggle="showWeights">Weights</button>
          <button type="button" class="bw-toggle-pill ${state.showVanillaGhost ? "is-on" : ""}" data-bw-atlas-toggle="showVanillaGhost">Vanilla Ghost</button>
          <button type="button" class="bw-toggle-pill is-gold ${state.showPlayersEye ? "is-on" : ""}" data-bw-atlas-toggle="showPlayersEye">🧭 Player's-Eye Map</button>
        </div>
        <div class="bw-atlas-toolbar-group">
          <button type="button" class="bw-btn bw-btn-sm" data-bw-open-picker="finder">
            🔍 ${state.finderSpeciesId ? `Habitat: ${esc(speciesName(state.finderSpeciesId))} (${finderHits.size})` : "Find Pokémon Habitat…"}
          </button>
          ${state.finderSpeciesId ? `<button type="button" class="bw-btn bw-btn-xs bw-btn-danger" data-bw-clear-finder>Clear</button>` : ""}
          <button type="button" class="bw-btn bw-btn-sm" data-bw-open-orphans title="Show species with zero wild habitats">Orphans</button>
          <select class="bw-select" data-bw-atlas-clock title="Preview postcard Day/Dusk/Night atmosphere">
            <option value="DAY" ${state.atlasClock === "DAY" ? "selected" : ""}>☀ Day Plates</option>
            <option value="DUSK" ${state.atlasClock === "DUSK" ? "selected" : ""}>◐ Dusk Tint</option>
            <option value="NIGHT" ${state.atlasClock === "NIGHT" ? "selected" : ""}>☾ Night Tint</option>
          </select>
          <button type="button" class="bw-btn bw-btn-xs bw-mono" data-bw-zoom="-0.12">−</button>
          <span id="bw-atlas-zoom-pct" class="bw-mono" style="font-size:11px;min-width:38px;text-align:center">${Math.round(state.atlasZoom * 100)}%</span>
          <button type="button" class="bw-btn bw-btn-xs bw-mono" data-bw-zoom="0.12">+</button>
          <button type="button" class="bw-btn bw-btn-xs" data-bw-zoom-fit>⌖ Fit</button>
        </div>
      </div>

      ${playersEyeHtml}

      <div class="bw-atlas-shell">
        <div class="bw-atlas-viewport" id="bw-atlas-viewport" data-clock="${state.atlasClock}">
          ${state.atlasToast ? `<div id="bw-atlas-toast" class="bw-atlas-toast ${state.atlasToast.ok ? "is-ok" : ""}">${esc(state.atlasToast.msg)}</div>` : ""}
          <div class="bw-atlas-stage" id="bw-atlas-stage" style="transform:translate(${state.atlasPanX}px, ${state.atlasPanY}px) scale(${state.atlasZoom})">
            <svg class="bw-atlas-svg" id="bw-atlas-svg">
              <defs>
                <marker id="bw-arrow-em" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399" />
                </marker>
                <marker id="bw-arrow-sl" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#94b3a6" />
                </marker>
                <marker id="bw-arrow-gold" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#e8c670" />
                </marker>
              </defs>
              ${svgRings}
              ${svgGhost}
              ${svgEdges}
              ${svgFinale}
              ${svgPills}
              <path id="bw-drag-edge" class="bw-edge-line is-drag-preview" d="" style="display:none" />
            </svg>
            <div class="bw-atlas-nodes">${nodesHtml}</div>
          </div>
          <div class="bw-atlas-legend">
            <span><strong style="color:#34d399">━━▶</strong> always offered</span>
            <span><strong style="color:#94b3a6">┄┄▶</strong> offered 1 in n</span>
            <span><strong style="color:#e8c670">⋯▶</strong> finale routing</span>
            <span>Drag <strong>+→</strong> to link · Double-click postcard for Workshop</span>
          </div>
        </div>

        <aside class="bw-inspector">
          <div class="bw-inspector-hero" style="background-image:url('${esc(biomeBgUrl(selected.bgKey))}')">
            <div class="bw-inspector-hero-overlay">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span class="bw-chip bw-chip-gold bw-mono">#${selected.id} · ${esc(selected.key)}</span>
                ${editCnt > 0 ? `<span class="bw-chip bw-chip-amber"><span class="bw-edit-dot"></span> ${editCnt} edit${editCnt === 1 ? "" : "s"}</span>` : `<span class="bw-chip">Stock</span>`}
              </div>
              <div>
                <div style="font-size:17px;font-weight:800;color:#fff">${esc(selected.name)}</div>
                <div class="bw-mono" style="font-size:11px;color:#cde4d9">
                  ${
                    selectedId === BIOME_ID_END
                      ? `Synthetic Ring ${selDepth?.[0] ?? "?"} (max + 1)`
                      : selDepth
                        ? `Ring ${selDepth[0]} · ${parentName ? `via ${parentName} (${selTrace.linkWeight <= 1 ? "always" : `1 in ${selTrace.linkWeight}`})` : "World Origin"}`
                        : "Unreachable (Lost Lands)"
                  }
                </div>
              </div>
            </div>
          </div>

          <div style="display:flex;gap:6px">
            <button type="button" class="bw-btn bw-btn-gold" style="flex:1" data-bw-zoom-workshop="${esc(selected.key)}">Open in Workshop ▸</button>
            ${editCnt > 0 ? `<button type="button" class="bw-btn bw-btn-sm" data-bw-reset-biome="${esc(selected.key)}" title="Reset all overrides on this biome">↺ Reset</button>` : ""}
          </div>

          <div class="bw-section-hdr"><span>Outgoing Exits (${(selected.biomeLinks || []).length})</span><span class="bw-mono" style="font-size:10px;color:#8bb0a0">order matters</span></div>
          <div style="display:flex;flex-direction:column;gap:5px">${exitsHtml}</div>
          ${
            selectedId === BIOME_ID_END
              ? ""
              : `<div style="display:flex;gap:5px">
                  <select id="bw-add-exit-select" class="bw-select" style="flex:1">${addExitOptions}</select>
                  <button type="button" class="bw-btn bw-btn-sm bw-btn-emerald" data-bw-add-exit>+ Exit</button>
                </div>`
          }

          <div class="bw-section-hdr"><span>Incoming Entrances (${inbound.length})</span></div>
          <div style="display:flex;flex-wrap:wrap;gap:5px">
            ${
              inbound.length > 0
                ? inbound
                    .map(ib => {
                      const entry = (ib.biomeLinks || []).find(l => normalizeLink(l)[0] === selectedId);
                      const [, w] = normalizeLink(entry);
                      return `<button type="button" class="bw-chip" data-bw-select="${esc(ib.key)}" style="cursor:pointer">${esc(ib.name)} <span class="bw-mono" style="color:#d9b45a">${w <= 1 ? "always" : `1/${w}`}</span></button>`;
                    })
                    .join("")
                : `<span style="font-size:11.5px;color:#7fa192">${selectedId === BIOME_ID_TOWN ? "Run origin" : selectedId === BIOME_ID_END ? "Entered only via Finale Routing" : "None (check Lost Lands)"}</span>`
            }
          </div>

          <div class="bw-section-hdr"><span>Passport Summary</span></div>
          <div style="display:flex;flex-direction:column;gap:4px;font-size:12px">
            ${
              selLines
                .slice(0, 4)
                .map(l => `<div><span style="color:#34d399">◆</span> ${esc(l)}</div>`)
                .join("") || `<div style="color:#86a899">Pure vanilla field rules.</div>`
            }
            <div class="bw-mono" style="font-size:11px;color:#9ac0af;margin-top:4px">
              Trainers: ${selected.trainerChance > 0 ? `1 in ${selected.trainerChance}` : "None"} · BGM: ${esc(selected.bgm)}
            </div>
          </div>
        </aside>
      </div>

      ${lostLandsHtml}
    `;
  }

  // ---- Lens 2: Biome Workshop ----------------------------------------------
  function renderWorkshopLens(world) {
    const selected = getEffectiveBiome(state.selectedKey) || world.biomes[0];
    const errorIds = new Set(world.errors.map(e => e.biomeId).filter(x => x !== undefined));
    const q = state.sidebarQuery.trim().toLowerCase();

    const filteredList = world.biomes.filter(b => {
      if (q && !b.name.toLowerCase().includes(q) && !b.key.toLowerCase().includes(q) && !String(b.id).includes(q)) {
        return false;
      }
      if (state.sidebarFilter === "edited") {
        return hasBiomeEdits(b.key);
      }
      if (state.sidebarFilter === "issues") {
        return errorIds.has(b.id);
      }
      if (state.sidebarFilter === "rules") {
        return Object.keys(b.rules || {}).length > 0;
      }
      return true;
    });

    const editCnt = countBiomeEdits(selected.key);
    const tabs = [
      ["passport", "Passport"],
      ["stage", "Stage & Sound"],
      ["habitat", "Habitat"],
      ["identity", "Identity"],
      ["market", "Market"],
      ["encounters", "Encounters"],
      ["routes", "Routes"],
    ];

    let tabBody = "";
    if (state.wsTab === "passport") {
      tabBody = renderWsPassport(selected, world);
    } else if (state.wsTab === "stage") {
      tabBody = renderWsStage(selected, world);
    } else if (state.wsTab === "habitat") {
      tabBody = renderWsHabitat(selected, world);
    } else if (state.wsTab === "identity") {
      tabBody = renderWsIdentity(selected, world);
    } else if (state.wsTab === "market") {
      tabBody = renderWsMarket(selected, world);
    } else if (state.wsTab === "encounters") {
      tabBody = renderWsEncounters(selected, world);
    } else if (state.wsTab === "routes") {
      tabBody = renderWsRoutes(selected, world);
    }

    return `
      <div class="bw-workshop-shell">
        <aside class="bw-sidebar">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="bw-section-hdr" style="border:none;padding:0">Biomes (${world.biomes.length})</span>
            <button type="button" class="bw-btn bw-btn-xs" data-bw-lens="atlas">← Atlas</button>
          </div>
          <input type="search" class="bw-input" placeholder="Filter biomes…" value="${esc(state.sidebarQuery)}" data-bw-sidebar-search />
          <div style="display:flex;flex-wrap:wrap;gap:4px">
            ${[
              ["all", "All"],
              ["edited", "● Edited"],
              ["issues", "⛔ Issues"],
              ["rules", "Rules"],
            ]
              .map(
                ([id, lbl]) =>
                  `<button type="button" class="bw-toggle-pill ${state.sidebarFilter === id ? "is-on" : ""}" style="padding:2px 7px;font-size:10.5px" data-bw-sidebar-filter="${id}">${lbl}</button>`,
              )
              .join("")}
          </div>
          <div class="bw-sidebar-list">
            ${filteredList
              .map(b => {
                const ring = world.depthRes.depths[b.id]?.[0];
                const isAct = b.key === selected.key;
                const ed = hasBiomeEdits(b.key);
                return `
                  <button type="button" class="bw-biome-item ${isAct ? "is-active" : ""}" data-bw-select="${esc(b.key)}">
                    <div class="bw-biome-thumb" style="background-image:url('${esc(biomeBgUrl(b.bgKey))}')"></div>
                    <div style="min-width:0;flex:1">
                      <div style="font-weight:700;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(b.name)}</div>
                      <div class="bw-mono" style="font-size:10px;color:#8cb0a0">#${b.id} · ${ring === undefined ? "Lost" : `R${ring}`}</div>
                    </div>
                    ${ed ? `<span class="bw-edit-dot" title="Edited"></span>` : ""}
                    ${errorIds.has(b.id) ? `<span title="Error">⛔</span>` : ""}
                  </button>
                `;
              })
              .join("")}
          </div>
        </aside>

        <section class="bw-workshop-main">
          <div class="bw-ws-header">
            <div class="bw-ws-title">
              <span>${esc(selected.name)}</span>
              <span class="bw-chip bw-chip-gold bw-mono">${esc(selected.key)}</span>
              <span class="bw-chip bw-mono">#${selected.id}</span>
              ${
                editCnt > 0
                  ? `<span class="bw-chip bw-chip-amber"><span class="bw-edit-dot"></span> STOCK · ${editCnt} edit${editCnt === 1 ? "" : "s"}</span>`
                  : `<span class="bw-chip">STOCK · Vanilla</span>`
              }
            </div>
            <div style="display:flex;gap:6px">
              <button type="button" class="bw-btn bw-btn-sm" data-bw-lens="atlas">🗺 View on Atlas</button>
              <button type="button" class="bw-btn bw-btn-sm" data-bw-reset-biome="${esc(selected.key)}" ${editCnt === 0 ? "disabled" : ""}>↺ Reset to Vanilla</button>
            </div>
          </div>

          <div class="bw-ws-tabs" role="tablist">
            ${tabs
              .map(
                ([id, lbl]) =>
                  `<button type="button" class="bw-ws-tab ${state.wsTab === id ? "is-active" : ""}" data-bw-ws-tab="${id}">${lbl}</button>`,
              )
              .join("")}
          </div>

          ${tabBody}
        </section>
      </div>
    `;
  }

  function renderAmbientRibbon(pool, nameFn) {
    const entries = Object.entries(pool || {}).filter(([, w]) => Number(w) > 0);
    const total = entries.reduce((a, [, w]) => a + Number(w), 0) || 1;
    const bar = entries
      .map(
        ([, w], i) =>
          `<div class="bw-ribbon-seg" style="width:${((Number(w) / total) * 100).toFixed(1)}%;background:${RIBBON_COLORS[i % RIBBON_COLORS.length]}"></div>`,
      )
      .join("");
    const legend = entries
      .map(
        ([k, w], i) =>
          `<span class="bw-chip bw-mono"><span style="width:7px;height:7px;border-radius:99px;background:${RIBBON_COLORS[i % RIBBON_COLORS.length]}"></span>${esc(nameFn(k))} ${Math.round((Number(w) / total) * 100)}%</span>`,
      )
      .join("");
    return `<div class="bw-ribbon">${bar}</div><div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px">${legend || `<span style="font-size:11.5px;color:#8aa89a">Empty pool</span>`}</div>`;
  }

  function renderBannerPreview(biome) {
    const lines = computeEffectLines(biome);
    const visible = lines.slice(0, 6);
    const extra = Math.max(0, lines.length - 6);
    return `
      <div class="bw-banner-preview">
        <div class="bw-banner-title">${esc(biome.name)} — Battle Entry Banner</div>
        <div class="bw-banner-lines">
          ${visible.length > 0 ? visible.map(l => `<div class="bw-banner-line">${esc(l)}</div>`).join("") : `<div style="color:#89ab9c;font-size:12px">No special field conditions (vanilla biome behavior).</div>`}
          ${extra > 0 ? `<div class="bw-chip bw-chip-amber" style="margin-top:4px;align-self:flex-start">⚠ +${extra} overflow line${extra === 1 ? "" : "s"} truncated in footer</div>` : ""}
        </div>
      </div>
    `;
  }

  function renderWsPassport(biome, _world) {
    const vitals = computeVitals(biome);
    const linkedMEs = getLinkedEncountersForBiome(biome.id);
    const sigs = biome.economy?.signature || [];
    return `
      <div class="bw-grid-2">
        <div class="bw-card bw-card-gold">
          <div class="bw-section-hdr"><span>Player-Facing Banner Preview</span><button type="button" class="bw-btn bw-btn-xs" data-bw-ws-tab="identity">Edit Rules ▸</button></div>
          ${renderBannerPreview(biome)}
          <div class="bw-section-hdr" style="margin-top:4px"><span>Vital Signs</span><span class="bw-chip" title="Estimated heuristics from biome rules, pools, and economy">Heuristic</span></div>
          <div class="bw-vitals-grid">
            ${vitals
              .map(
                v => `
                <div class="bw-vital-box" title="${esc(v.tip)}">
                  <div style="display:flex;justify-content:space-between;font-size:11px">
                    <span style="color:#a7c7b9">${esc(v.label)}</span>
                    <strong class="bw-mono" style="color:#f5df9c">${v.val}</strong>
                  </div>
                  <div class="bw-vital-bar"><div class="bw-vital-fill" style="width:${v.val}%"></div></div>
                </div>
              `,
              )
              .join("")}
          </div>
        </div>

        <div class="bw-card">
          <div class="bw-section-hdr"><span>Ambient Weather Pool</span><button type="button" class="bw-btn bw-btn-xs" data-bw-ws-tab="stage">Stage & Pools ▸</button></div>
          ${renderAmbientRibbon(biome.weatherPool, weatherNameById)}
          <div class="bw-section-hdr" style="margin-top:6px"><span>Ambient Terrain Pool</span></div>
          ${renderAmbientRibbon(biome.terrainPool, terrainNameById)}
          <div class="bw-section-hdr" style="margin-top:6px"><span>Signature Market Stock (${sigs.length})</span><button type="button" class="bw-btn bw-btn-xs" data-bw-ws-tab="market">Market ▸</button></div>
          <div style="display:flex;flex-wrap:wrap;gap:5px">
            ${sigs.length > 0 ? sigs.map(s => `<span class="bw-chip bw-chip-gold">★ ${esc(humanizeKey(s))}</span>`).join("") : `<span style="font-size:12px;color:#84a798">No signature items</span>`}
          </div>
          <div class="bw-section-hdr" style="margin-top:6px"><span>Linked Mystery Encounters (${linkedMEs.length})</span><button type="button" class="bw-btn bw-btn-xs" data-bw-ws-tab="encounters">Encounters ▸</button></div>
          <div style="display:flex;flex-wrap:wrap;gap:5px">
            ${
              linkedMEs
                .slice(0, 8)
                .map(
                  m =>
                    `<span class="bw-chip ${m.custom ? "bw-chip-gold" : ""}">${m.custom ? "✦ " : ""}${esc(m.title)}</span>`,
                )
                .join("") || `<span style="font-size:12px;color:#84a798">Any-biome encounters only</span>`
            }
            ${linkedMEs.length > 8 ? `<span class="bw-chip">+${linkedMEs.length - 8} more</span>` : ""}
          </div>
        </div>
      </div>
    `;
  }

  function renderWsStage(biome, _world) {
    const clock = clockPhaseFor(state.waveNum, state.clockOffset);
    const effPhase = biome.timeLock || clock.phase;
    const scenes = biome.scenes || [{ day: `${biome.bgKey}_bg`, dusk: null, night: null, ignoreTimeTint: false }];
    if (state.stageSceneIdx >= scenes.length) {
      state.stageSceneIdx = 0;
    }
    const resolved = resolveScenePlate(biome, state.stageSceneIdx, effPhase);
    const seedPickIdx =
      scenes.length < 2 ? 0 : hashFnv1a(`${state.stageSeed}:${biome.id}:${state.stageStartWave}`) % scenes.length;

    const clockCells = Array.from({ length: 40 }, (_, i) => {
      const ph = i < 15 ? "DAY" : i < 20 ? "DUSK" : i < 35 ? "NIGHT" : "DAWN";
      return `<div class="bw-clock-cell is-${ph} ${clock.cycle === i ? "is-current" : ""}" data-bw-clock-pos="${i}" title="Cycle T${i} · ${ph}${ph === "DAWN" ? " (uses Day plate)" : ""}"></div>`;
    }).join("");

    const weatherOpts = getWeatherList();
    const terrainOpts = getTerrainList();

    return `
      <div class="bw-grid-stage">
        <div class="bw-card bw-card-gold">
          <div class="bw-section-hdr">
            <span>Live Biome Stage · <span class="bw-chip bw-chip-emerald">60 FPS Preview</span></span>
            <div style="display:flex;gap:6px;align-items:center">
              ${biome.timeLock ? `<span class="bw-chip bw-chip-violet">🔒 Locked to ${biome.timeLock}</span>` : ""}
              <button type="button" class="bw-btn bw-btn-xs bw-btn-gold" data-bw-play-cycle>${state.stagePlayingCycle ? "⏸ Pause Cycle" : "▶ Play Day→Night Cycle"}</button>
            </div>
          </div>

          <div class="bw-stage-wrap">
            <canvas id="bw-stage-canvas" class="bw-stage-canvas" width="480" height="270"></canvas>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#99bdb0">
            <span class="bw-mono">Plate: <strong>${esc(resolved.plateKey)}</strong></span>
            ${resolved.fallbackNote ? `<span class="bw-chip bw-chip-amber">${esc(resolved.fallbackNote)}</span>` : `<span class="bw-chip bw-chip-emerald">Native ${effPhase} plate</span>`}
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;font-size:10.5px;color:#94b7a8;margin-bottom:4px" class="bw-mono">
              <span>☀ Day 0–14</span><span>◐ Dusk 15–19</span><span>☾ Night 20–34</span><span>✧ Dawn 35–39 (Day plate)</span>
            </div>
            <div class="bw-clock-bar">${clockCells}</div>
          </div>

          <div class="bw-section-hdr" style="margin-top:4px">
            <span>Coherent Scene Sets (${scenes.length})</span>
            <span class="bw-mono" style="font-size:10.5px;color:#8bb0a0">FNV-1a Co-op deterministic</span>
          </div>
          <div class="bw-scene-strip">
            ${scenes
              .map(
                (s, i) => `
                <button type="button" class="bw-scene-card ${state.stageSceneIdx === i ? "is-active" : ""}" data-bw-scene-idx="${i}">
                  <div class="bw-scene-thumb" style="background-image:url('${esc(biomePlateUrl(s.day))}')"></div>
                  <div class="bw-mono" style="font-size:10.5px;color:#e6f2ec;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Scene ${String.fromCharCode(65 + i)}${i === seedPickIdx ? " 🎲" : ""}</div>
                  <div class="bw-mono" style="font-size:9.5px;color:#8bb0a0">${s.night ? "Day/Night" : "Single"}${s.ignoreTimeTint ? " · NoTint" : ""}</div>
                </button>
              `,
              )
              .join("")}
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:11.5px;padding-top:4px;border-top:1px solid rgba(52,211,153,0.12)">
            <span style="color:#96b9aa">Scene Seed Roller:</span>
            <input type="text" class="bw-input bw-mono" style="width:110px" value="${esc(state.stageSeed)}" data-bw-stage-seed />
            <label class="bw-mono">Start W <input type="number" class="bw-input bw-input-num bw-mono" value="${state.stageStartWave}" data-bw-stage-sw /></label>
            <span class="bw-chip bw-chip-gold bw-mono">→ Picks Scene ${String.fromCharCode(65 + seedPickIdx)}</span>
          </div>
        </div>

        <div class="bw-card">
          <div class="bw-section-hdr"><span>Arena Profile</span><span class="bw-chip">Engine Native</span></div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            <span class="bw-chip">${biome.isOutside ? "☀ Outdoors" : "🏛 Indoors"}</span>
            <span class="bw-chip">${biome.hasProps ? "🌿 Arena Props ✓" : "No Props"}</span>
            <span class="bw-chip bw-mono">Day RGB(${biome.tints.day.join(",")})</span>
            <span class="bw-chip bw-mono">Night RGB(${biome.tints.night.join(",")})</span>
          </div>

          <div class="bw-section-hdr" style="margin-top:6px"><span>Battle BGM & Loop Point</span></div>
          <div style="display:flex;gap:6px;align-items:center">
            <select class="bw-select" style="flex:1" data-bw-bgm-select>
              <option value="${esc(biome.bgm)}">${esc(biome.bgm)} (active)</option>
              ${state.bgmList.map(t => `<option value="${esc(t.key)}" ${biome.bgm === t.key ? "selected" : ""}>${esc(t.key)}${t.battle ? " ⚔" : ""}</option>`).join("")}
            </select>
            <button type="button" class="bw-btn bw-btn-sm bw-btn-emerald" data-bw-bgm-play="${esc(biome.bgm)}">
              ${state.stageAudioKey === biome.bgm ? "⏹ Stop" : "▶ Preview"}
            </button>
          </div>
          <div class="bw-mono" style="font-size:11px;color:#8cb0a0">Loop point: ${biome.bgmLoopPoint > 0 ? `${biome.bgmLoopPoint.toFixed(2)}s ✓` : "0.00s (restart)"}</div>

          <div class="bw-section-hdr" style="margin-top:6px"><span>Ambient Weather Pool (% shares)</span></div>
          ${renderAmbientRibbon(biome.weatherPool, weatherNameById)}
          <div style="display:flex;flex-direction:column;gap:5px;margin-top:4px">
            ${Object.entries(biome.weatherPool || {})
              .map(
                ([wid, w]) => `
                <div class="bw-link-row">
                  <span>${esc(weatherNameById(wid))}</span>
                  <div class="bw-link-row-controls">
                    <input type="number" min="0" max="100" step="1" class="bw-input bw-input-num bw-mono" value="${w}" data-bw-pool-weight="weatherPool" data-bw-pool-key="${wid}" />
                    <button type="button" class="bw-btn bw-btn-xs bw-btn-danger" data-bw-pool-rm="weatherPool" data-bw-pool-key="${wid}">×</button>
                  </div>
                </div>
              `,
              )
              .join("")}
            <div style="display:flex;gap:5px">
              <select id="bw-add-weather-sel" class="bw-select" style="flex:1">
                ${weatherOpts.map(w => `<option value="${w.id}">${w.custom ? "✦ " : ""}${esc(w.name)}${w.custom && !w.enabled ? " (disabled)" : ""}</option>`).join("")}
              </select>
              <button type="button" class="bw-btn bw-btn-xs bw-btn-emerald" data-bw-pool-add="weatherPool">+ Weather</button>
            </div>
          </div>

          <div class="bw-section-hdr" style="margin-top:6px"><span>Ambient Terrain Pool (% shares)</span></div>
          ${renderAmbientRibbon(biome.terrainPool, terrainNameById)}
          <div style="display:flex;flex-direction:column;gap:5px;margin-top:4px">
            ${Object.entries(biome.terrainPool || {})
              .map(
                ([tid, w]) => `
                <div class="bw-link-row">
                  <span>${esc(terrainNameById(tid))}</span>
                  <div class="bw-link-row-controls">
                    <input type="number" min="0" max="100" step="1" class="bw-input bw-input-num bw-mono" value="${w}" data-bw-pool-weight="terrainPool" data-bw-pool-key="${tid}" />
                    <button type="button" class="bw-btn bw-btn-xs bw-btn-danger" data-bw-pool-rm="terrainPool" data-bw-pool-key="${tid}">×</button>
                  </div>
                </div>
              `,
              )
              .join("")}
            <div style="display:flex;gap:5px">
              <select id="bw-add-terrain-sel" class="bw-select" style="flex:1">
                ${terrainOpts.map(t => `<option value="${t.id}">${t.custom ? "✦ " : ""}${esc(t.name)}${t.custom && !t.enabled ? " (disabled)" : ""}</option>`).join("")}
              </select>
              <button type="button" class="bw-btn bw-btn-xs bw-btn-emerald" data-bw-pool-add="terrainPool">+ Terrain</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderWsHabitat(biome, world) {
    const tod = state.habitatTime;
    const tMeta = TIME_META[tod];
    const effRoster = effectiveRosterFor(biome.pokemonPool, tod);
    const biomeRippleGained = world.ripple.gained.filter(g => g.biomeId === biome.id);
    const biomeRippleLost = world.ripple.lost.filter(l => l.biomeId === biome.id);

    const ladderHtml = TIER_LABELS.map((label, tierIdx) => {
      const tm = biome.pokemonPool?.[tierIdx] || biome.pokemonPool?.[String(tierIdx)] || {};
      const ownList = tm[tod] || tm[String(tod)] || [];
      const inheritedList =
        tod === TIME_ALL ? [] : (tm[TIME_ALL] || tm[String(TIME_ALL)] || []).filter(id => !ownList.includes(id));
      const isBoss = tierIdx >= 5;

      const tokens = [
        ...inheritedList.map(
          spId => `
          <span class="bw-sp-token is-inherited" title="Inherited from ALL bucket (switch filter to ALL to edit)">
            <img src="${esc(speciesSpriteUrl(spId))}" alt="" loading="lazy" />
            <span>${esc(speciesName(spId))}</span>
            <span style="font-size:9.5px;color:#8bb0a0">ALL</span>
          </span>
        `,
        ),
        ...ownList.map(
          spId => `
          <span class="bw-sp-token is-time-${tMeta.key}" draggable="true" data-bw-drag-sp="${spId}" data-bw-drag-tier="${tierIdx}" title="Drag to another tier to move (Alt-drag to copy)">
            <img src="${esc(speciesSpriteUrl(spId))}" alt="" loading="lazy" />
            <span>${esc(speciesName(spId))}</span>
            ${tod === TIME_ALL ? "" : `<span style="font-size:10px;color:#d9b45a">${tMeta.icon}</span>`}
            <button type="button" class="bw-sp-rm" data-bw-sp-rm="${spId}" data-bw-sp-tier="${tierIdx}" title="Remove">×</button>
          </span>
        `,
        ),
      ].join("");

      return `
        <div class="bw-tier-row ${isBoss ? "is-boss" : ""}" data-bw-drop-tier="${tierIdx}">
          <div>
            <div style="font-weight:700;font-size:12px;color:${isBoss ? "#f5db94" : "#d8eee3"}">${label}</div>
            <div class="bw-mono" style="font-size:10.5px;color:#89ab9c">${effRoster[tierIdx].length} effective</div>
            <button type="button" class="bw-btn bw-btn-xs" style="margin-top:4px" data-bw-open-picker="species" data-bw-picker-tier="${tierIdx}">+ Add</button>
          </div>
          <div class="bw-token-list">${tokens || `<span style="font-size:11.5px;color:#628375">·· empty (${tMeta.label}) · drop Pokémon here ··</span>`}</div>
        </div>
      `;
    }).join("");

    // Collapsible 9x5 Grid
    const gridHtml = (() => {
      let hiddenEmpties = 0;
      const rows = TIER_LABELS.map((lbl, t) => {
        const tm = biome.pokemonPool?.[t] || {};
        const cells = [TIME_ALL, TIME_DAWN, TIME_DAY, TIME_DUSK, TIME_NIGHT].map(bt => {
          const list = tm[bt] || tm[String(bt)] || [];
          if (list.length === 0) {
            hiddenEmpties++;
          }
          return `<td style="padding:6px;border:1px solid rgba(52,211,153,0.14);vertical-align:top">
            ${list.map(id => `<span class="bw-chip" style="margin:2px">${esc(speciesName(id))}</span>`).join("") || `<span style="color:#4e6d60;font-size:10.5px">—</span>`}
          </td>`;
        });
        return `<tr><th style="text-align:left;padding:6px;border:1px solid rgba(52,211,153,0.14);color:#e8c670;font-size:11.5px">${lbl}</th>${cells.join("")}</tr>`;
      }).join("");
      return `
        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse;font-size:11.5px">
            <thead>
              <tr>
                <th style="text-align:left;padding:6px">Tier</th>
                ${[TIME_ALL, TIME_DAWN, TIME_DAY, TIME_DUSK, TIME_NIGHT].map(bt => `<th style="padding:6px;color:#d9b45a">${TIME_META[bt].icon} ${TIME_META[bt].label}</th>`).join("")}
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <div style="font-size:11px;color:#86a899;margin-top:6px" class="bw-mono">${hiddenEmpties} empty tier×time buckets in raw 9×5 matrix.</div>
        </div>
      `;
    })();

    // Trainer Pool + Odds
    const trNames = state.catalog?.trainerNames || {};
    const effTrRate =
      biome.trainerChance > 0
        ? `Effective ~1 in ${Math.max(1, Math.round(biome.trainerChance / (biome.encounters?.trainerMult ?? 1)))} waves (×${biome.encounters?.trainerMult ?? 1})`
        : "No random trainers in this biome";

    const trainerLadder = TIER_LABELS.map((lbl, t) => {
      const list = biome.trainerPool?.[t] || biome.trainerPool?.[String(t)] || [];
      const isBoss = t >= 5;
      return `
        <div class="bw-tier-row ${isBoss ? "is-boss" : ""}">
          <div>
            <div style="font-weight:700;font-size:12px;color:${isBoss ? "#f5db94" : "#d8eee3"}">${isBoss ? "👑 " : ""}${lbl}</div>
            <button type="button" class="bw-btn bw-btn-xs" style="margin-top:4px" data-bw-open-picker="trainer" data-bw-picker-tier="${t}">+ Trainer</button>
          </div>
          <div class="bw-token-list">
            ${
              list
                .map(
                  tid =>
                    `<span class="bw-chip ${isBoss ? "bw-chip-gold" : ""}">${esc(trNames[tid] || `Trainer #${tid}`)} <button type="button" class="bw-sp-rm" data-bw-tr-rm="${tid}" data-bw-tr-tier="${t}">×</button></span>`,
                )
                .join("") || `<span style="font-size:11px;color:#628375">—</span>`
            }
          </div>
        </div>
      `;
    }).join("");

    const r = biome.rules || {};
    return `
      <div class="bw-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
          <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center">
            <span class="bw-section-hdr" style="border:none;padding:0;margin-right:4px">Time Bucket:</span>
            ${[TIME_ALL, TIME_DAWN, TIME_DAY, TIME_DUSK, TIME_NIGHT]
              .map(
                bt =>
                  `<button type="button" class="bw-toggle-pill is-gold ${state.habitatTime === bt ? "is-on" : ""}" data-bw-hab-time="${bt}">${TIME_META[bt].icon} ${TIME_META[bt].label}</button>`,
              )
              .join("")}
          </div>
          <div style="display:flex;gap:5px">
            <button type="button" class="bw-toggle-pill ${state.habitatView === "ladder" ? "is-on" : ""}" data-bw-hab-view="ladder">Ladder</button>
            <button type="button" class="bw-toggle-pill ${state.habitatView === "grid" ? "is-on" : ""}" data-bw-hab-view="grid">Grid 9×5</button>
          </div>
        </div>

        <div style="font-size:11.5px;color:#93b6a7">
          ${tod === TIME_ALL ? "Editing the shared ALL bucket (applies to every time of day)." : `Showing effective ${tMeta.label} roster = ALL bucket (dashed) + ${tMeta.label}-only bucket. Drag chips across tiers to re-tier!`}
        </div>

        ${state.habitatView === "ladder" ? `<div style="display:flex;flex-direction:column;gap:6px">${ladderHtml}</div>` : gridHtml}

        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 10px;border-radius:8px;background:#091410;border:1px solid rgba(52,211,153,0.18);font-size:11.5px">
          <strong style="color:#d9b45a">POKÉDEX RIPPLE:</strong>
          ${
            biomeRippleGained.length > 0 || biomeRippleLost.length > 0
              ? `
                ${biomeRippleGained.length > 0 ? `<span class="bw-chip bw-chip-emerald">+${biomeRippleGained.length} habitat(s) added</span>` : ""}
                ${biomeRippleLost.length > 0 ? `<span class="bw-chip bw-chip-amber">−${biomeRippleLost.length} habitat(s) removed</span>` : ""}
                ${world.ripple.newlyCatchable.length > 0 ? `<span class="bw-chip bw-chip-gold">${world.ripple.newlyCatchable.length} newly catchable!</span>` : ""}
                ${world.ripple.orphaned.length > 0 ? `<span class="bw-chip bw-chip-red">⚠ ${world.ripple.orphaned.length} orphaned!</span>` : ""}
              `
              : `<span style="color:#85a898">No pending Pokédex habitat changes in ${esc(biome.name)}.</span>`
          }
        </div>
      </div>

      <div class="bw-grid-2">
        <div class="bw-card">
          <div class="bw-section-hdr">
            <span>Trainer Pools & Odds</span>
            <span class="bw-mono" style="font-size:11px;color:#a7f3d0">${effTrRate}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;font-size:12px">
            <label>Base Trainer Odds: <strong class="bw-mono">${biome.trainerChance === 0 ? "No trainers" : `1 in ${biome.trainerChance}`}</strong></label>
            <input type="number" min="0" max="100" class="bw-input bw-input-num bw-mono" value="${biome.trainerChance}" data-bw-trainer-chance />
            <span style="font-size:11px;color:#82a596">(0 = none)</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:360px;overflow-y:auto">${trainerLadder}</div>
        </div>

        <div class="bw-card">
          <div class="bw-section-hdr"><span>Population & Generation Modifiers (Group G)</span></div>
          <div style="display:flex;flex-direction:column;gap:8px;font-size:12px">
            <label class="bw-link-row">
              <span>Double Battle Multiplier</span>
              <input type="number" min="1" max="12" step="0.5" class="bw-input bw-input-num bw-mono" value="${r.doubleBattleMult ?? 1}" data-bw-rule-num="doubleBattleMult" data-bw-default="1" />
            </label>
            <label class="bw-link-row">
              <span>Wild Fusion Chance (%)</span>
              <input type="number" min="0" max="100" step="5" class="bw-input bw-input-num bw-mono" value="${r.wildFusionChancePct ?? 0}" data-bw-rule-num="wildFusionChancePct" data-bw-default="0" />
            </label>
            <label class="bw-link-row">
              <span>Wild Level Bonus (+Lv)</span>
              <input type="number" min="0" max="20" step="1" class="bw-input bw-input-num bw-mono" value="${r.wildLevelBonus ?? 0}" data-bw-rule-num="wildLevelBonus" data-bw-default="0" />
            </label>
            <label class="bw-link-row">
              <span>Boost Regional Variants (Island)</span>
              <input type="checkbox" ${r.regionalBoost ? "checked" : ""} data-bw-rule-bool="regionalBoost" />
            </label>
            <label class="bw-link-row">
              <span>Boost Redux Forms (Island)</span>
              <input type="checkbox" ${r.reduxFormBoost ? "checked" : ""} data-bw-rule-bool="reduxFormBoost" />
            </label>
          </div>
        </div>
      </div>
    `;
  }

  function renderWsIdentity(biome) {
    const r = biome.rules || {};
    const weathers = getWeatherList();
    const terrains = getTerrainList();
    const types = state.catalog?.pokemonTypes || [];
    const q = state.ruleSearch.trim().toLowerCase();

    const groups = [
      {
        id: "A",
        name: "A · Forced Ambient (Applies on all difficulties)",
        search: "weather terrain sun rain snow sand fog grassy electric psychic misty",
        html: `
          <div class="bw-rule-card">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">A</span> <strong>Forced Ambient Weather</strong></span>
              <select class="bw-select" data-bw-rule-opt-num="weather">
                <option value="">None (use Weather Pool)</option>
                ${weathers
                  .filter(w => w.id > 0)
                  .map(
                    w =>
                      `<option value="${w.id}" ${r.weather === w.id ? "selected" : ""}>${w.custom ? "✦ " : ""}${esc(w.name)}</option>`,
                  )
                  .join("")}
              </select>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">A</span> <strong>Forced Ambient Terrain</strong></span>
              <select class="bw-select" data-bw-rule-opt-num="terrain">
                <option value="">None (use Terrain Pool)</option>
                ${terrains
                  .filter(t => t.id > 0)
                  .map(
                    t =>
                      `<option value="${t.id}" ${r.terrain === t.id ? "selected" : ""}>${t.custom ? "✦ " : ""}${esc(t.name)}</option>`,
                  )
                  .join("")}
              </select>
            </div>
          </div>
        `,
      },
      {
        id: "B",
        name: "B · Field Modifiers (Type Boost, Accuracy, Darkness, Zero-G)",
        search: "type boost fire flying fighting accuracy darkness zero-g grounded",
        html: `
          <div class="bw-rule-card">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
              <span><span class="bw-rule-group-pill">B</span> <strong>Type Damage Boost</strong></span>
              <div style="display:flex;gap:6px;align-items:center">
                <select class="bw-select" data-bw-typeboost-type>
                  <option value="">None</option>
                  ${types.map(t => `<option value="${t.id}" ${r.typeBoost?.type === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
                </select>
                <input type="number" min="1.05" max="2.5" step="0.05" class="bw-input bw-input-num bw-mono" value="${r.typeBoost?.mult ?? 1.2}" data-bw-typeboost-mult ${r.typeBoost ? "" : "disabled"} />
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">B</span> <strong>Global Accuracy Multiplier</strong></span>
              <input type="number" min="0.5" max="1.5" step="0.05" class="bw-input bw-input-num bw-mono" value="${r.accuracyMult ?? 1}" data-bw-rule-num="accuracyMult" data-bw-default="1" />
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">B</span> <strong>Grounded Accuracy Multiplier (Space Zero-G)</strong></span>
              <input type="number" min="0.5" max="1.5" step="0.05" class="bw-input bw-input-num bw-mono" value="${r.groundedAccuracyMult ?? 1}" data-bw-rule-num="groundedAccuracyMult" data-bw-default="1" />
            </div>
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">B</span> <strong>Darkness</strong> (0.9× accuracy unless Flash/Illuminate)</span>
              <input type="checkbox" ${r.darkness ? "checked" : ""} data-bw-rule-bool="darkness" />
            </label>
          </div>
        `,
      },
      {
        id: "CD",
        name: "C & D · Switch-In Speed Drops & Entry Status Risk",
        search: "speed drop swimmer sea grounded space burn frostbite entry status",
        html: `
          <div class="bw-rule-card">
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">C</span> <strong>Swimmer Speed Drop</strong> (non-swimmers −1 Spd on entry)</span>
              <input type="checkbox" ${r.swimmerSpdDrop ? "checked" : ""} data-bw-rule-bool="swimmerSpdDrop" />
            </label>
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">C</span> <strong>Grounded Speed Drop</strong> (grounded Pokémon −1 Spd on entry)</span>
              <input type="checkbox" ${r.groundedSpdDrop ? "checked" : ""} data-bw-rule-bool="groundedSpdDrop" />
            </label>
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
              <span><span class="bw-rule-group-pill">D</span> <strong>Entry Status Risk</strong></span>
              <div style="display:flex;gap:6px;align-items:center">
                <select class="bw-select" data-bw-entry-kind>
                  <option value="">None</option>
                  <option value="burn" ${r.entryStatus?.kind === "burn" ? "selected" : ""}>Burn (Volcano)</option>
                  <option value="frostbite" ${r.entryStatus?.kind === "frostbite" ? "selected" : ""}>Frostbite (Ice Cave)</option>
                </select>
                <input type="number" min="0" max="100" step="5" class="bw-input bw-input-num bw-mono" value="${r.entryStatus?.chance ?? 10}" data-bw-entry-chance ${r.entryStatus ? "" : "disabled"} />%
              </div>
            </div>
          </div>
        `,
      },
      {
        id: "EF",
        name: "E & F · Turn-End Attrition/Heal & Special Field Flags",
        search: "bog chip swamp heal lake run plains crit abyss fairy berry beach freeze temple unresisted dojo",
        html: `
          <div class="bw-rule-card">
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">E</span> <strong>Bog Chip</strong> (1/16 HP turn-end chip for non-Poison/Steel)</span>
              <input type="checkbox" ${r.bogChip ? "checked" : ""} data-bw-rule-bool="bogChip" />
            </label>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">E</span> <strong>Per-Turn Party Heal</strong></span>
              <select class="bw-select bw-mono" data-bw-rule-frac="perTurnHealFraction">
                <option value="">None</option>
                ${[
                  [1 / 16, "1/16 HP (Lake)"],
                  [1 / 12, "1/12 HP"],
                  [1 / 8, "1/8 HP"],
                  [1 / 6, "1/6 HP"],
                ]
                  .map(
                    ([v, l]) =>
                      `<option value="${v}" ${Math.abs((r.perTurnHealFraction || 0) - v) < 0.002 ? "selected" : ""}>${l}</option>`,
                  )
                  .join("")}
              </select>
            </div>
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">F</span> <strong>Run Never Fails</strong> (Plains)</span>
              <input type="checkbox" ${r.runNeverFails ? "checked" : ""} data-bw-rule-bool="runNeverFails" />
            </label>
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">F</span> <strong>Dark Crit Boost</strong> (+1 crit stage for Dark moves)</span>
              <input type="checkbox" ${r.darkCritBoost ? "checked" : ""} data-bw-rule-bool="darkCritBoost" />
            </label>
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">F</span> <strong>Fairy Blessing</strong> (infatuation immunity + faster status cure)</span>
              <input type="checkbox" ${r.fairyBlessing ? "checked" : ""} data-bw-rule-bool="fairyBlessing" />
            </label>
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">F</span> <strong>Stat Stage Freeze</strong> (Temple hallowed stillness)</span>
              <input type="checkbox" ${r.statStageFreeze ? "checked" : ""} data-bw-rule-bool="statStageFreeze" />
            </label>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">F</span> <strong>Berry Save Chance (%)</strong></span>
              <input type="number" min="0" max="100" step="5" class="bw-input bw-input-num bw-mono" value="${r.berrySaveChance ?? 0}" data-bw-rule-num="berrySaveChance" data-bw-default="0" />
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">F</span> <strong>Unresisted Type</strong> (Dojo)</span>
              <select class="bw-select" data-bw-rule-opt-num="unresistedType">
                <option value="">None</option>
                ${types.map(t => `<option value="${t.id}" ${r.unresistedType === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
              </select>
            </div>
          </div>
        `,
      },
      {
        id: "G",
        name: "G · Ambush, Economy & Loot Rules",
        search: "ambush forest ruins defense money loss slum shop no heal wasteland reward slots construction",
        html: `
          <div class="bw-rule-card">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">G</span> <strong>Wild Ambush Chance (%)</strong></span>
              <input type="number" min="0" max="100" step="5" class="bw-input bw-input-num bw-mono" value="${r.ambushChance ?? 0}" data-bw-rule-num="ambushChance" data-bw-default="0" />
            </div>
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">G</span> <strong>Ambush Defense Gate</strong> (Ruins: Def vs Atk instead of Speed)</span>
              <input type="checkbox" ${r.ambushDefenseGate ? "checked" : ""} data-bw-rule-bool="ambushDefenseGate" />
            </label>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">G</span> <strong>Extra Reward Slots</strong> (Construction Site)</span>
              <input type="number" min="0" max="4" step="1" class="bw-input bw-input-num bw-mono" value="${r.extraRewardSlots ?? 0}" data-bw-rule-num="extraRewardSlots" data-bw-default="0" />
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">G</span> <strong>Wild Item Drop Count</strong> (Wasteland)</span>
              <input type="number" min="0" max="4" step="1" class="bw-input bw-input-num bw-mono" value="${r.wildItemDropCount ?? 0}" data-bw-rule-num="wildItemDropCount" data-bw-default="0" />
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">G</span> <strong>Money Loss % per Trainer Faint</strong> (Slum)</span>
              <input type="number" min="0" max="25" step="1" class="bw-input bw-input-num bw-mono" value="${r.moneyLossPctPerFaint ?? 0}" data-bw-rule-num="moneyLossPctPerFaint" data-bw-default="0" />
            </div>
            <label style="display:flex;justify-content:space-between;align-items:center">
              <span><span class="bw-rule-group-pill">G</span> <strong>Shop Sells No Healing</strong> (Wasteland)</span>
              <input type="checkbox" ${r.shopNoHeal ? "checked" : ""} data-bw-rule-bool="shopNoHeal" />
            </label>
          </div>
        `,
      },
    ].filter(g => !q || g.name.toLowerCase().includes(q) || g.search.includes(q));

    return `
      <div class="bw-card bw-card-gold">
        ${renderBannerPreview(biome)}
        <div style="display:flex;gap:8px;align-items:center">
          <input type="search" class="bw-input" style="flex:1" placeholder="Search rules (burn, ambush, speed, darkness, crit, shop…)" value="${esc(state.ruleSearch)}" data-bw-rule-search />
        </div>
      </div>
      <div class="bw-grid-2">
        ${groups
          .map(
            g => `
            <div class="bw-card">
              <div class="bw-section-hdr"><span>${g.name}</span></div>
              ${g.html}
            </div>
          `,
          )
          .join("")}
      </div>
    `;
  }

  function renderWsMarket(biome) {
    const cats = state.catalog?.shop?.categories || [];
    const ec = biome.economy || { cheap: [], dear: [], signature: [], priceMod: 1 };
    const cheapSet = new Set(ec.cheap || []);
    const dearSet = new Set(ec.dear || []);
    const grid = simulateMarketGrid(biome);
    const flavor = biome.itemFlavor;
    const flavorForecast =
      flavor?.chance > 0
        ? `≈ 1 in ${Math.max(1, Math.round(100 / flavor.chance))} enemies carries a thematic item`
        : "No thematic enemy held-item pool";

    return `
      <div class="bw-card">
        <div class="bw-section-hdr">
          <span>13-Category Price Heatmap (click tile to cycle Cheap 0.7× → Normal → Dear 1.4×)</span>
          <label style="display:inline-flex;align-items:center;gap:6px;text-transform:none;letter-spacing:0;color:#fca5a5">
            <input type="checkbox" ${ec.noShop ? "checked" : ""} data-bw-econ-noshop /> No Market in this biome (Abyss)
          </label>
        </div>

        <div class="${ec.noShop ? "bw-dimmed-box" : ""}">
          <div class="bw-heatmap">
            ${cats
              .map(c => {
                const st = cheapSet.has(c) ? "cheap" : dearSet.has(c) ? "dear" : "normal";
                return `
                  <button type="button" class="bw-heat-tile is-${st}" data-bw-heat-cat="${c}">
                    <span>${c}</span>
                    <span class="bw-mono" style="font-size:10px">${st === "cheap" ? "▼ 0.7× cheap" : st === "dear" ? "▲ 1.4× dear" : "1.0×"}</span>
                  </button>
                `;
              })
              .join("")}
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:12px;font-size:12px">
            <label class="bw-mono">All prices ×
              <input type="number" min="0.5" max="2.5" step="0.05" class="bw-input bw-input-num bw-mono" value="${ec.priceMod ?? 1}" data-bw-econ-pricemod />
            </label>
            <label>Sells for 1.5× here (buysDear):
              <select class="bw-select" data-bw-econ-buysdear>
                <option value="">None</option>
                ${cats.map(c => `<option value="${c}" ${ec.buysDear === c ? "selected" : ""}>${c}</option>`).join("")}
              </select>
            </label>
          </div>
        </div>
      </div>

      <div class="bw-grid-2">
        <div class="bw-card bw-card-gold ${ec.noShop ? "bw-dimmed-box" : ""}">
          <div class="bw-section-hdr">
            <span>Seeded 4×4 Biome Market · Wave ${state.waveNum} · Seed ${esc(state.marketSeed)}</span>
            <button type="button" class="bw-btn bw-btn-xs bw-btn-gold" data-bw-market-reroll>🎲 Reroll</button>
          </div>
          <div class="bw-market-grid">
            ${grid
              .map(
                s => `
                <div class="bw-market-slot ${s.isSignature ? "is-sig" : ""} is-${s.priceState}">
                  <div style="font-size:11.5px;font-weight:700;color:#effaf4">${s.isSignature ? "★ " : ""}${s.custom ? "✦ " : ""}${esc(s.name)}</div>
                  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:2px 6px;font-size:9.5px" class="bw-mono">
                    <span style="color:${s.priceState === "cheap" ? "#34d399" : s.priceState === "dear" ? "#f87171" : "#89ab9c"}">${s.cat}</span>
                    <strong style="color:#f5df9c">₽${s.price}</strong>
                  </div>
                </div>
              `,
              )
              .join("")}
          </div>
        </div>

        <div class="bw-card">
          <div class="bw-section-hdr">
            <span>Signature Items (Always Stocked)</span>
            <button type="button" class="bw-btn bw-btn-xs bw-btn-emerald" data-bw-open-picker="signature">+ Add Item</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            ${
              (ec.signature || [])
                .map(
                  k =>
                    `<span class="bw-chip bw-chip-gold">★ ${esc(humanizeKey(k))} <button type="button" class="bw-sp-rm" data-bw-sig-rm="${esc(k)}">×</button></span>`,
                )
                .join("") || `<span style="font-size:12px;color:#82a596">No signature items configured.</span>`
            }
          </div>

          <div class="bw-section-hdr" style="margin-top:8px">
            <span>Enemy Held-Item Flavor</span>
            <button type="button" class="bw-btn bw-btn-xs bw-btn-emerald" data-bw-open-picker="flavor">+ Add Pool Item</button>
          </div>
          <div style="display:flex;align-items:center;gap:10px;font-size:12px">
            <label>Roll Chance (%):
              <input type="number" min="0" max="100" step="5" class="bw-input bw-input-num bw-mono" value="${flavor?.chance ?? 0}" data-bw-flavor-chance />
            </label>
            <span class="bw-chip bw-mono">${flavorForecast}</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            ${
              (flavor?.pool || [])
                .map(
                  k =>
                    `<span class="bw-chip">${esc(humanizeKey(k))} <button type="button" class="bw-sp-rm" data-bw-flavor-rm="${esc(k)}">×</button></span>`,
                )
                .join("") || `<span style="font-size:12px;color:#82a596">Empty item flavor pool.</span>`
            }
          </div>
        </div>
      </div>
    `;
  }

  function getLinkedEncountersForBiome(biomeId) {
    const out = [];
    const customList = state.getCustomEncounters() || [];
    for (const enc of customList) {
      if (!enc) {
        continue;
      }
      const biomes = enc.biomes || enc.spawn?.biomes || [];
      if (Array.isArray(biomes) && biomes.includes(biomeId)) {
        out.push({
          key: enc.key || enc.id,
          title: enc.title || enc.name || enc.key,
          tier: enc.tier || "ULTRA",
          custom: true,
        });
      }
    }
    const builtIns = state.encounterCatalog?.builtInEncounters || [];
    for (const bme of builtIns) {
      if (Array.isArray(bme.biomes) && bme.biomes.includes(biomeId)) {
        out.push({ key: bme.key, title: bme.label || humanizeKey(bme.key), tier: bme.tier || "ME", custom: false });
      }
    }
    return out;
  }

  function renderWsEncounters(biome) {
    const e = biome.encounters || {};
    const linked = getLinkedEncountersForBiome(biome.id);
    return `
      <div class="bw-grid-2">
        <div class="bw-card">
          <div class="bw-section-hdr"><span>Encounter Composition Multipliers</span></div>
          <label class="bw-link-row">
            <span>Mystery Event frequency multiplier (eventMult)</span>
            <input type="number" min="0" max="5" step="0.1" class="bw-input bw-input-num bw-mono" value="${e.eventMult ?? 1}" data-bw-enc-num="eventMult" data-bw-default="1" />
          </label>
          <label class="bw-link-row">
            <span>Trainer density multiplier (trainerMult)</span>
            <input type="number" min="0" max="5" step="0.1" class="bw-input bw-input-num bw-mono" value="${e.trainerMult ?? 1}" data-bw-enc-num="trainerMult" data-bw-default="1" />
          </label>
          <label class="bw-link-row">
            <span>Extra Wild Boss chance (+%)</span>
            <input type="number" min="0" max="100" step="5" class="bw-input bw-input-num bw-mono" value="${e.bossPct ?? 0}" data-bw-enc-num="bossPct" data-bw-default="0" />
          </label>
          <label class="bw-link-row">
            <span>Boss Gauntlet: Every non-trainer wave is a Boss (Wasteland)</span>
            <input type="checkbox" ${e.bossEveryWave ? "checked" : ""} data-bw-enc-bool="bossEveryWave" />
          </label>
          ${
            e.bossEveryWave
              ? `<div class="bw-link-row">
                  <span>Boss Bars [min, max]</span>
                  <div style="display:flex;gap:6px;align-items:center">
                    <input type="number" min="1" max="6" class="bw-input bw-input-num bw-mono" value="${e.bossBars?.[0] ?? 2}" data-bw-enc-bars="0" />
                    –
                    <input type="number" min="1" max="6" class="bw-input bw-input-num bw-mono" value="${e.bossBars?.[1] ?? 3}" data-bw-enc-bars="1" />
                  </div>
                </div>`
              : ""
          }
          <label class="bw-link-row">
            <span>Empty Crossing Skip Chance % (Desert)</span>
            <input type="number" min="0" max="80" step="5" class="bw-input bw-input-num bw-mono" value="${e.skipChance ?? 0}" data-bw-enc-num="skipChance" data-bw-default="0" />
          </label>
        </div>

        <div class="bw-card">
          <div class="bw-section-hdr"><span>Linked Mystery Encounters (${linked.length})</span></div>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:360px;overflow-y:auto">
            ${
              linked.length > 0
                ? linked
                    .map(
                      m => `
                      <div class="bw-link-row">
                        <span>${m.custom ? `<span class="bw-chip bw-chip-gold">✦ Custom</span> ` : ""}${esc(m.title)}</span>
                        ${m.custom ? `<button type="button" class="bw-btn bw-btn-xs" data-bw-jump-me="${esc(m.key)}">Open in Encounters ↗</button>` : `<span class="bw-mono" style="font-size:10.5px;color:#8bb0a0">Built-in</span>`}
                      </div>
                    `,
                    )
                    .join("")
                : `<div style="font-size:12px;color:#85a898">No biome-specific Mystery Encounters target ${esc(biome.name)} yet.</div>`
            }
          </div>
        </div>
      </div>
    `;
  }

  function renderWsRoutes(biome, world) {
    const selDepth = world.depthRes.depths[biome.id];
    const selTrace = world.depthRes.traces[biome.id];
    const parentName =
      selTrace?.parent !== null && selTrace?.parent !== undefined ? world.byId.get(selTrace.parent)?.name : null;
    const inbound = world.biomes.filter(b => (b.biomeLinks || []).some(l => normalizeLink(l)[0] === biome.id));
    const addExitOptions = world.biomes
      .filter(b => b.id !== BIOME_ID_END && b.id !== biome.id)
      .map(b => `<option value="${b.id}">${esc(b.name)} (#${b.id})</option>`)
      .join("");

    return `
      <div class="bw-grid-2">
        <div class="bw-card">
          <div class="bw-section-hdr"><span>Outgoing Routes (Ordered Array)</span><button type="button" class="bw-btn bw-btn-xs bw-btn-gold" data-bw-lens="atlas">Edit on Atlas ↗</button></div>
          <div class="bw-mono" style="font-size:11.5px;color:#a5c7b8">
            Current Depth: ${biome.id === BIOME_ID_END ? `Synthetic Ring ${selDepth?.[0]} (max+1)` : selDepth ? `Ring ${selDepth[0]} (${parentName ? `via ${parentName}` : "Origin"})` : "⛔ Unreachable (Lost Lands)"}
          </div>
          ${
            biome.id === BIOME_ID_END
              ? `<div class="bw-chip bw-chip-gold">END cannot author outgoing links — players enter via Finale Routing only.</div>`
              : `
                <div style="display:flex;flex-direction:column;gap:6px">
                  ${(biome.biomeLinks || [])
                    .map((raw, idx) => {
                      const [tid, w] = normalizeLink(raw);
                      const tb = world.byId.get(tid);
                      return `
                        <div class="bw-link-row">
                          <span><strong style="color:${w <= 1 ? "#34d399" : "#94b3a6"}">${w <= 1 ? "━━▶" : "┄┄▶"}</strong> ${esc(tb?.name || `#${tid}`)} · <span class="bw-mono">${w <= 1 ? "always offered" : `offered 1 in ${w} visits`}</span></span>
                          <div class="bw-link-row-controls">
                            <button type="button" class="bw-btn bw-btn-xs" data-bw-link-weight="${idx}" data-dir="-1">−</button>
                            <button type="button" class="bw-btn bw-btn-xs" data-bw-link-weight="${idx}" data-dir="1">+</button>
                            <button type="button" class="bw-btn bw-btn-xs" data-bw-link-move="${idx}" data-dir="-1" ${idx === 0 ? "disabled" : ""}>↑</button>
                            <button type="button" class="bw-btn bw-btn-xs" data-bw-link-move="${idx}" data-dir="1" ${idx === biome.biomeLinks.length - 1 ? "disabled" : ""}>↓</button>
                            <button type="button" class="bw-btn bw-btn-xs bw-btn-danger" data-bw-link-rm="${idx}">×</button>
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>
                <div style="display:flex;gap:6px;margin-top:6px">
                  <select id="bw-add-exit-select" class="bw-select" style="flex:1">${addExitOptions}</select>
                  <button type="button" class="bw-btn bw-btn-sm bw-btn-emerald" data-bw-add-exit>+ Add Exit</button>
                </div>
              `
          }
        </div>

        <div class="bw-card">
          <div class="bw-section-hdr"><span>Incoming Entrances (${inbound.length})</span></div>
          <div style="display:flex;flex-direction:column;gap:6px">
            ${
              inbound.length > 0
                ? inbound
                    .map(ib => {
                      const entry = (ib.biomeLinks || []).find(l => normalizeLink(l)[0] === biome.id);
                      const [, w] = normalizeLink(entry);
                      return `<div class="bw-link-row">
                        <button type="button" class="bw-btn bw-btn-xs" data-bw-select="${esc(ib.key)}">${esc(ib.name)}</button>
                        <span class="bw-mono" style="font-size:11px;color:#d9b45a">${w <= 1 ? "always offered" : `offered 1 in ${w} visits`}</span>
                      </div>`;
                    })
                    .join("")
                : `<span style="font-size:12px;color:#82a596">${biome.id === BIOME_ID_END ? "END is entered solely by Finale Wave Routing." : "No incoming links."}</span>`
            }
          </div>
        </div>
      </div>
    `;
  }

  // ---- Lens 3: World Rules (Read-Only in Phase 1 + Timeline Seam) ----------
  function renderWorldRulesLens() {
    const wr = state.catalog?.worldRules;
    if (!wr) {
      return "";
    }
    const pacing = livePacing() || wr.pacing;

    // Visit length 7..25 mildly biased histogram SVG
    const bars = Array.from({ length: 19 }, (_, i) => {
      const len = 7 + i;
      const weight = len <= 10 ? 0.55 + (len - 7) * 0.1 : 1.0 - Math.abs(len - 16) * 0.04;
      const h = Math.round(weight * 78);
      return `<rect x="${12 + i * 16}" y="${92 - h}" width="11" height="${h}" rx="2" fill="${len > 10 ? "#34d399" : "#d9b45a"}" opacity="0.82"><title>${len} waves</title></rect>`;
    }).join("");

    return `
      <div class="bw-grid-2">
        <div class="bw-card">
          <div class="bw-section-hdr"><span>Routing & Reveal Constants</span><span class="bw-chip">Read-Only (Phase 1)</span></div>
          <div class="bw-chip bw-chip-emerald">Active in: ${esc(wr.routing.activeModes)}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px">
            <div class="bw-vital-box"><div>Surprise Route Chance</div><strong class="bw-mono" style="font-size:16px;color:#f5df9c">${wr.routing.extraNodeChance}%</strong></div>
            <div class="bw-vital-box"><div>Max Surprise Nodes</div><strong class="bw-mono" style="font-size:16px;color:#f5df9c">${wr.routing.maxExtraNodes}</strong></div>
            <div class="bw-vital-box"><div>Base Visible Nodes</div><strong class="bw-mono" style="font-size:16px;color:#f5df9c">${wr.routing.baseVisibleNodes} (+1/tier)</strong></div>
            <div class="bw-vital-box"><div>No-Loopback Window</div><strong class="bw-mono" style="font-size:16px;color:#f5df9c">${wr.routing.noLoopbackWindow} biomes</strong></div>
          </div>
          <div class="bw-section-hdr" style="margin-top:4px"><span>Reveal Sources</span></div>
          <div style="display:flex;flex-direction:column;gap:5px">
            ${wr.routing.revealSources.map(s => `<div class="bw-link-row"><span>${esc(s.label)}</span><span class="bw-chip bw-mono">${esc(s.kind)}</span></div>`).join("")}
          </div>
        </div>

        <div class="bw-card bw-card-gold">
          <div class="bw-section-hdr"><span>🔒 Finale Safety Zone</span>${timelineLinkChip("Owned by Mode & Run Timeline Studio ↗", "Edit run pacing in the Mode & Run Timeline")}</div>
          <div style="font-size:12px;color:#bad6c8">
            Variable biome length and Overstay Heat switch off inside the Finale Safety Margin so Classic enters <strong>END</strong> cleanly at wave <strong>${pacing.endEntryWave.classic}</strong> (Sprint @${pacing.endEntryWave.sprint}).
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:12px">
            <div class="bw-vital-box"><div>Classic Final Wave</div><strong class="bw-mono" style="font-size:16px;color:#f5df9c">${pacing.finalWave.classic}</strong></div>
            <div class="bw-vital-box"><div>Sprint Final Wave</div><strong class="bw-mono" style="font-size:16px;color:#f5df9c">${pacing.finalWave.sprint}</strong></div>
            <div class="bw-vital-box"><div>Late-Game Margin</div><strong class="bw-mono" style="font-size:16px;color:#f5df9c">${pacing.lateGameMargin}w</strong></div>
          </div>
          <div class="bw-section-hdr" style="margin-top:6px"><span>Overstay Heat (Notoriety Ramp)</span><span class="bw-mono" style="font-size:10.5px;color:#fca5a5">+100 BST · +10 Lv</span></div>
          <svg viewBox="0 0 340 110" style="width:100%;height:110px;background:#08120e;border-radius:8px;border:1px solid rgba(52,211,153,0.16)">
            <line x1="26" y1="90" x2="324" y2="90" stroke="rgba(148,179,166,0.3)" />
            <line x1="150" y1="14" x2="150" y2="90" stroke="rgba(251,191,36,0.45)" stroke-dasharray="4 4" />
            <path d="M 26 88 L 150 88 L 285 20 L 324 20" fill="none" stroke="#f87171" stroke-width="2.6" />
            <text x="34" y="80" fill="#a7f3d0" font-size="9.5" font-family="JetBrains Mono">Waves 1–10: Free (Global Curve)</text>
            <text x="156" y="13" fill="#fca5a5" font-size="9.5" font-family="JetBrains Mono">Stay past 10 → +100 BST / +10 Lv</text>
          </svg>
        </div>
      </div>

      <div class="bw-grid-2">
        <div class="bw-card">
          <div class="bw-section-hdr"><span>Visit Length (${wr.structure.lengthMin}–${wr.structure.lengthMax} waves) & Crossroads (every ${wr.structure.crossroadsInterval}w)</span></div>
          <svg viewBox="0 0 326 112" style="width:100%;height:112px;background:#08120e;border-radius:8px;border:1px solid rgba(52,211,153,0.16)">
            ${bars}
            <text x="12" y="106" fill="#d9b45a" font-size="9.5" font-family="JetBrains Mono">7w</text>
            <text x="148" y="106" fill="#34d399" font-size="9.5" font-family="JetBrains Mono">16w (mild >10 bias)</text>
            <text x="292" y="106" fill="#34d399" font-size="9.5" font-family="JetBrains Mono">25w</text>
          </svg>
        </div>

        <div class="bw-card">
          <div class="bw-section-hdr"><span>Map Events & Landmarks Deck (${wr.landmarks.length})</span></div>
          <div class="bw-landmarks-grid">
            ${wr.landmarks
              .map(
                lm => `
                <div class="bw-landmark-card">
                  <div style="font-weight:700;font-size:13px;color:#f5df9c">${lm.icon} ${esc(lm.name)}</div>
                  <div style="font-size:11.5px;color:#b2d0c2">${esc(lm.summary)}</div>
                </div>
              `,
              )
              .join("")}
          </div>
        </div>
      </div>
    `;
  }

  // ---- Persistent Safety & Reachability Banner -----------------------------
  function renderSafetyBanner(world) {
    const errN = world.errors.length;
    const warnN = world.warnings.length;
    const infoN = world.infos.length;
    const barCls = errN > 0 ? "has-errors" : warnN > 0 ? "has-warnings" : "";
    const hasDepthShift = world.depthShifts.length > 0;
    const acked = Boolean(state.overrides.meta?.lastAckReason);

    const rows = [
      ...world.errors.map(
        e => `
        <div class="bw-safety-row">
          <span><strong style="color:#f87171">⛔ ${esc(e.code)}</strong> · ${esc(e.message)}</span>
          ${e.fixLabel ? `<button type="button" class="bw-btn bw-btn-xs bw-btn-emerald" data-bw-safety-fix="${esc(e.code)}" data-bw-fix-biome="${esc(e.biomeKey || "")}" data-bw-fix-id="${e.biomeId ?? ""}">${esc(e.fixLabel)}</button>` : ""}
        </div>
      `,
      ),
      ...world.warnings.map(
        w => `
        <div class="bw-safety-row">
          <span><strong style="color:#fbbf24">⚠ ${esc(w.code)}</strong> · ${esc(w.message)}</span>
          ${w.fixLabel ? `<button type="button" class="bw-btn bw-btn-xs bw-btn-gold" data-bw-safety-fix="${esc(w.code)}" data-bw-fix-biome="${esc(w.biomeKey || "")}" data-bw-fix-id="${w.biomeId ?? ""}">${esc(w.fixLabel)}</button>` : ""}
        </div>
      `,
      ),
      ...world.infos
        .slice(0, 6)
        .map(
          i =>
            `<div class="bw-safety-row"><span><strong style="color:#60a5fa">ℹ</strong> ${esc(i.message)}</span></div>`,
        ),
    ].join("");

    return `
      <div class="bw-safety-bar ${barCls}">
        <div class="bw-safety-head">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12px">
            <strong style="letter-spacing:0.06em;color:#e8c670">SAFETY &amp; REACHABILITY</strong>
            <span class="bw-chip ${errN ? "bw-chip-red" : "bw-chip-emerald"} bw-mono">${errN} error${errN === 1 ? "" : "s"}</span>
            <span class="bw-chip ${warnN ? "bw-chip-amber" : ""} bw-mono">${warnN} warning${warnN === 1 ? "" : "s"}</span>
            ${infoN ? `<span class="bw-chip bw-mono">${infoN} info</span>` : ""}
            ${
              hasDepthShift
                ? acked
                  ? `<span class="bw-chip bw-chip-emerald">✓ Depth Shift acknowledged${state.overrides.meta?.dailyEffectiveFromUtc ? " (Daily deferred)" : ""}</span>`
                  : `<button type="button" class="bw-btn bw-btn-xs bw-btn-gold" data-bw-open-ack>⚠ Review Depth Shift &amp; Daily Guard</button>`
                : ""
            }
          </div>
          ${
            errN + warnN + infoN > 0
              ? `<button type="button" class="bw-btn bw-btn-xs" data-bw-toggle-safety>${state.safetyExpanded ? "Hide details ▴" : "Inspect issues ▾"}</button>`
              : `<span style="font-size:11.5px;color:#7ec7a6">All 35 biomes reachable · valid pools · zero dead ends</span>`
          }
        </div>
        ${state.safetyExpanded && rows ? `<div class="bw-safety-list">${rows}</div>` : ""}
      </div>
    `;
  }

  // ---- Modals (Pickers, Orphans, Depth-Shift Daily Guard) ------------------
  function renderModals(world) {
    if (state.depthShiftAckModal) {
      return `
        <div class="bw-modal-backdrop" data-bw-close-modal>
          <div class="bw-modal">
            <div class="bw-section-hdr"><span>⚠ Depth Shift &amp; Daily Run Rollover Guard</span><button type="button" class="bw-btn bw-btn-xs" data-bw-close-modal>✕</button></div>
            <div style="font-size:12.5px;color:#cde4d8">
              Editing graph routes shifted <strong>${world.depthShifts.length} biome(s)</strong> on the recursive depth walk. Because Daily Runs &amp; random-biome selection weight biomes by depth, review below before saving:
            </div>
            <div style="display:flex;flex-direction:column;gap:5px;max-height:200px;overflow-y:auto">
              ${world.depthShifts
                .map(
                  s =>
                    `<div class="bw-link-row bw-mono"><span>${esc(s.name)}</span><span>Ring ${s.fromDepth ?? "?"} (w${s.fromWeight ?? "?"}) → <strong style="color:#f5df9c">Ring ${s.toDepth ?? "?"} (w${s.toWeight ?? "?"})</strong></span></div>`,
                )
                .join("")}
            </div>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12px">
              <span>Required staff reason (logged in Change History):</span>
              <input type="text" class="bw-input" id="bw-ack-reason-input" placeholder="e.g. Make Ice Cave a more reliable branch from Volcano" value="${esc(state.pendingAckReason || state.overrides.meta?.lastAckReason || "")}" />
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:#a7f3d0">
              <input type="checkbox" id="bw-ack-defer-daily" ${state.pendingDeferDaily ? "checked" : ""} />
              <span><strong>Recommended:</strong> Defer Daily Run depth weights until next UTC midnight rollover (Classic/Sprint get the new map immediately).</span>
            </label>
            <div style="display:flex;justify-content:flex-end;gap:8px">
              <button type="button" class="bw-btn" data-bw-close-modal>Cancel</button>
              <button type="button" class="bw-btn bw-btn-gold" data-bw-confirm-ack>Acknowledge &amp; Apply Guard</button>
            </div>
          </div>
        </div>
      `;
    }

    if (state.showOrphansModal) {
      const hosted = world.ripple.draftMap;
      const orphans = state.speciesList.filter(sp => sp.id < 10000 && !hosted.has(sp.id));
      return `
        <div class="bw-modal-backdrop" data-bw-close-modal>
          <div class="bw-modal">
            <div class="bw-section-hdr"><span>Wild Habitat Orphans (${orphans.length} vanilla species unplaced)</span><button type="button" class="bw-btn bw-btn-xs" data-bw-close-modal>✕</button></div>
            <div class="bw-picker-grid">
              ${orphans
                .slice(0, 120)
                .map(
                  sp =>
                    `<div class="bw-picker-item"><img src="${esc(speciesSpriteUrl(sp.id))}" alt="" loading="lazy" /><span>${esc(sp.name)}</span></div>`,
                )
                .join("")}
            </div>
          </div>
        </div>
      `;
    }

    if (!state.pickerModal) {
      return "";
    }
    const pm = state.pickerModal;
    const q = (pm.query || "").trim().toLowerCase();
    let title = "";
    let itemsHtml = "";

    if (pm.kind === "species" || pm.kind === "finder") {
      title =
        pm.kind === "finder"
          ? "Reverse Habitat Finder — Pick a Pokémon"
          : `Add Pokémon to ${TIER_LABELS[pm.tier]} (${TIME_META[state.habitatTime].label})`;
      const matches = state.speciesList
        .filter(sp => !q || sp.name.toLowerCase().includes(q) || String(sp.id).includes(q))
        .slice(0, 72);
      itemsHtml = matches
        .map(
          sp =>
            `<button type="button" class="bw-picker-item" data-bw-pick-val="${sp.id}"><img src="${esc(speciesSpriteUrl(sp.id))}" alt="" loading="lazy" /><span>${esc(sp.name)}</span></button>`,
        )
        .join("");
    } else if (pm.kind === "trainer") {
      title = `Add Trainer Class to ${TIER_LABELS[pm.tier]}`;
      const entries = Object.entries(state.catalog?.trainerNames || {})
        .filter(([, name]) => !q || name.toLowerCase().includes(q))
        .slice(0, 80);
      itemsHtml = entries
        .map(
          ([id, name]) =>
            `<button type="button" class="bw-picker-item" data-bw-pick-val="${id}"><span>${esc(name)}</span></button>`,
        )
        .join("");
    } else if (pm.kind === "signature" || pm.kind === "flavor") {
      title = pm.kind === "signature" ? "Add Always-Stocked Signature Item" : "Add Enemy Held-Item Flavor";
      const customItems = (state.getCustomItems() || []).map(ci => ({ key: ci.key, name: `✦ ${ci.name}` }));
      const stockKeys = new Set();
      for (const list of Object.values(state.catalog?.shop?.categoryPools || {})) {
        for (const k of list) {
          stockKeys.add(k);
        }
      }
      for (const it of state.itemsList) {
        if (it.key) {
          stockKeys.add(it.key);
        }
      }
      const all = [
        ...customItems,
        ...[...stockKeys].sort().map(k => ({ key: k, name: state.itemsByKey.get(k)?.name || humanizeKey(k) })),
      ].filter(it => !q || it.name.toLowerCase().includes(q) || it.key.toLowerCase().includes(q));
      itemsHtml = all
        .slice(0, 90)
        .map(
          it =>
            `<button type="button" class="bw-picker-item" data-bw-pick-val="${esc(it.key)}"><span>${esc(it.name)}</span></button>`,
        )
        .join("");
    }

    return `
      <div class="bw-modal-backdrop" data-bw-close-modal>
        <div class="bw-modal">
          <div class="bw-section-hdr"><span>${esc(title)}</span><button type="button" class="bw-btn bw-btn-xs" data-bw-close-modal>✕</button></div>
          <input type="search" id="bw-picker-search" class="bw-input" placeholder="Search…" value="${esc(pm.query || "")}" data-bw-picker-search autofocus />
          <div class="bw-picker-grid">${itemsHtml || `<div style="color:#85a898;font-size:12px">No matches.</div>`}</div>
        </div>
      </div>
    `;
  }

  // ---- Multi-Turn AI Biome & World Forger ----------------------------------
  const AI_BIOME_PRESETS = [
    {
      label: "🌋 Night Caldera",
      scope: "biome",
      biome: "VOLCANO",
      prompt:
        "Overhaul Volcano into a dangerous nocturnal caldera: add Larvesta and Volcarona at Night, raise Fire boost to +30%, increase entry burn risk to 15%, make HEAL dear and BALLS cheap, and stock Charcoal & Fire Stone as signature items.",
    },
    {
      label: "🌊 Abyssal Horror",
      scope: "biome",
      biome: "ABYSS",
      prompt:
        "Turn Abyss into a terrifying boss-heavy nightmare: enable Darkness + Dark Crit Boost, boost wild boss chance to 55%, add Spiritomb and Dusknoir at Night, and keep No Market enabled.",
    },
    {
      label: "🧪 Bio-Fusion Lab",
      scope: "biome",
      biome: "LABORATORY",
      prompt:
        "Push Laboratory into an experimental bio-fusion hub: 65% wild fusions, Psychic Terrain forced, make ARCANE and CANDY cheap, and boost Mystery Event frequency to 1.6x.",
    },
    {
      label: "🗺️ Underground Routes",
      scope: "world",
      biome: "CAVE",
      prompt:
        "Rewire the underground world routes so Cave links directly to Ruins (1 in 2) in addition to its existing links, and Volcano links to Ice Cave as always-offered instead of 1 in 3, while boosting Ambush to 20% in Ruins.",
    },
    {
      label: "🏜️ Oasis Caravan",
      scope: "biome",
      biome: "DESERT",
      prompt:
        "Tune Desert as a high-stakes caravan crossing: 35% skip chance, Sandstorm forced, high priceMod 1.25x with buysDear on HELD items, Focus Sash and Soft Sand as signatures, and elevated wild boss chance 50%.",
    },
  ];

  function effectiveAiScope() {
    if (state.aiScope === "biome" || state.aiScope === "world") {
      return state.aiScope;
    }
    return state.lens === "atlas" ? "world" : "biome";
  }

  function buildHunksFromProposal(biomesObj) {
    const FIELD_LABELS = {
      biomeLinks: "Routes",
      pokemonPool: "Wild Spawns",
      trainerPool: "Trainers",
      trainerChance: "Trainer Odds",
      weatherPool: "Weather Pool",
      terrainPool: "Terrain Pool",
      rules: "Identity Rules",
      economy: "Market Economy",
      encounters: "Encounters",
      itemFlavor: "Enemy Held Items",
      bgm: "BGM",
    };
    const hunks = [];
    for (const [bKey, patch] of Object.entries(biomesObj || {})) {
      const bName = state.vanillaByKey.get(bKey)?.name || bKey;
      for (const [field, val] of Object.entries(patch || {})) {
        let preview = "";
        if (field === "biomeLinks" && Array.isArray(val)) {
          preview = val
            .map(l => {
              const [tid, w] = normalizeLink(l);
              const tn = state.vanillaById.get(tid)?.name || `#${tid}`;
              return w <= 1 ? `${tn} (always)` : `${tn} (1 in ${w})`;
            })
            .join(", ");
        } else if (field === "pokemonPool" && val && typeof val === "object") {
          const parts = [];
          for (const [tier, tm] of Object.entries(val)) {
            for (const [tod, list] of Object.entries(tm || {})) {
              parts.push(
                `${TIER_LABELS[Number(tier)] || tier} ${TIME_META[Number(tod)]?.label || tod}: ${(list || []).map(speciesName).join(", ")}`,
              );
            }
          }
          preview = parts.join(" · ");
        } else if (field === "trainerChance") {
          preview = val === 0 ? "No trainers" : `1 in ${val} waves`;
        } else if (field === "weatherPool" && val && typeof val === "object") {
          preview = Object.entries(val)
            .map(([k, w]) => `${weatherNameById(k)} (w${w})`)
            .join(", ");
        } else if (field === "terrainPool" && val && typeof val === "object") {
          preview = Object.entries(val)
            .map(([k, w]) => `${terrainNameById(k)} (w${w})`)
            .join(", ");
        } else if (field === "rules" && val && typeof val === "object") {
          preview = Object.entries(val)
            .map(([k, v]) => (v === null ? `clear ${k}` : `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`))
            .join(" · ");
        } else if (field === "economy" && val && typeof val === "object") {
          const bits = [];
          if (val.noShop) {
            bits.push("No Shop");
          }
          if (val.cheap?.length > 0) {
            bits.push(`Cheap: ${val.cheap.join(",")}`);
          }
          if (val.dear?.length > 0) {
            bits.push(`Dear: ${val.dear.join(",")}`);
          }
          if (val.signature?.length > 0) {
            bits.push(`Signatures: ${val.signature.map(humanizeKey).join(", ")}`);
          }
          if (typeof val.priceMod === "number") {
            bits.push(`Price ×${val.priceMod}`);
          }
          if (val.buysDear) {
            bits.push(`Sells 1.5×: ${val.buysDear}`);
          }
          preview = bits.join(" · ");
        } else if (field === "encounters" && val && typeof val === "object") {
          preview = Object.entries(val)
            .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
            .join(" · ");
        } else if (field === "itemFlavor") {
          preview = val ? `${val.chance}% · ${(val.pool || []).map(humanizeKey).join(", ")}` : "Clear item flavor";
        } else {
          preview = typeof val === "object" ? JSON.stringify(val) : String(val);
        }
        hunks.push({
          id: `${bKey}:${field}`,
          biomeKey: bKey,
          biomeName: bName,
          field,
          label: FIELD_LABELS[field] || field,
          preview: preview.slice(0, 180),
          checked: true,
        });
      }
    }
    return hunks;
  }

  async function runAiBiomeForge(promptText) {
    const cleanPrompt = String(promptText || state.aiPrompt || "").trim();
    if (!cleanPrompt) {
      state.aiError = "Describe what biome or world change you want to forge.";
      renderNow();
      return;
    }
    if (!state.aiEndpoint) {
      state.aiError = "AI Forger endpoint is not configured in this editor environment.";
      renderNow();
      return;
    }
    state.aiPrompt = cleanPrompt;
    state.aiBusy = true;
    state.aiError = "";
    state.aiStatus = "Connecting to Biome & World AI Forger…";
    renderNow();

    try {
      const res = await fetch(`${state.aiEndpoint.replace(/\/$/, "")}/generate-biome`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...window.erAiHeaders?.() },
        body: JSON.stringify({
          prompt: cleanPrompt,
          scope: effectiveAiScope(),
          selectedBiomeKey: state.selectedKey,
          currentOverrides: state.overrides.biomes || {},
          customConditions: state.getCustomConditions() || {},
          customItems: (state.getCustomItems() || []).map(ci => ({ key: ci.key, name: ci.name })),
          conversationHistory: state.aiHistory,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `AI service returned HTTP ${res.status}`);
      }
      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error("Streaming response unavailable");
      }
      const decoder = new TextDecoder();
      let buf = "";
      let finalResult = null;
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const rawLine of lines) {
          const trimmed = rawLine.trim();
          if (!trimmed) {
            continue;
          }
          let evt = null;
          try {
            evt = JSON.parse(trimmed);
          } catch {
            continue;
          }
          if (evt.type === "status" && evt.message) {
            state.aiStatus = evt.message;
            const stEl = document.getElementById("bw-ai-status-txt");
            if (stEl) {
              stEl.textContent = evt.message;
            }
          } else if (evt.type === "error") {
            throw new Error(evt.message || "AI generation failed");
          } else if (evt.type === "result") {
            finalResult = evt;
          }
        }
      }
      if (!finalResult || !finalResult.biomes) {
        throw new Error("AI stream ended without a biome proposal");
      }
      state.aiHistory = [
        ...state.aiHistory,
        { role: "user", content: cleanPrompt },
        { role: "assistant", content: JSON.stringify({ summary: finalResult.summary, biomes: finalResult.biomes }) },
      ].slice(-10);
      state.aiProposal = {
        summary: finalResult.summary || "Forged world patch.",
        warnings: Array.isArray(finalResult.warnings) ? finalResult.warnings : [],
        depthShifts: Array.isArray(finalResult.depthShifts) ? finalResult.depthShifts : [],
        biomes: finalResult.biomes,
        hunks: buildHunksFromProposal(finalResult.biomes),
      };
      state.aiPrompt = "";
    } catch (err) {
      state.aiError = err?.message || String(err);
    } finally {
      state.aiBusy = false;
      state.aiStatus = "";
      renderNow();
    }
  }

  function applyAiProposalHunks() {
    if (!state.aiProposal) {
      return;
    }
    const selectedHunks = state.aiProposal.hunks.filter(h => h.checked);
    if (selectedHunks.length === 0) {
      state.aiError = "Select at least one hunk to apply.";
      renderNow();
      return;
    }
    const touchedBiomes = new Set();
    for (const h of selectedHunks) {
      const val = state.aiProposal.biomes?.[h.biomeKey]?.[h.field];
      if (val === undefined) {
        continue;
      }
      touchedBiomes.add(h.biomeKey);
      mutateBiomeOverride(h.biomeKey, ov => {
        if (h.field === "rules" && val && typeof val === "object") {
          ov.rules = { ...(ov.rules || {}), ...deepClone(val) };
        } else if (h.field === "economy" && val && typeof val === "object") {
          ov.economy = { ...(ov.economy || {}), ...deepClone(val) };
        } else if (h.field === "encounters" && val && typeof val === "object") {
          ov.encounters = { ...(ov.encounters || {}), ...deepClone(val) };
        } else if (h.field === "pokemonPool" && val && typeof val === "object") {
          if (!ov.pokemonPool) {
            ov.pokemonPool = {};
          }
          for (const [tierKey, tm] of Object.entries(val)) {
            ov.pokemonPool[tierKey] = { ...(ov.pokemonPool[tierKey] || {}), ...deepClone(tm) };
          }
        } else if (h.field === "trainerPool" && val && typeof val === "object") {
          ov.trainerPool = { ...(ov.trainerPool || {}), ...deepClone(val) };
        } else {
          ov[h.field] = deepClone(val);
        }
      });
    }
    const firstTouched = [...touchedBiomes][0];
    if (firstTouched && state.vanillaByKey.has(firstTouched)) {
      state.selectedKey = firstTouched;
    }
    state.aiProposal = null;
    flashAtlasToast(
      `Applied ${selectedHunks.length} AI hunk(s) across ${touchedBiomes.size} biome(s) — review before saving!`,
      true,
    );
  }

  function renderAiForgerBar() {
    if (state.lens === "world-rules") {
      return "";
    }
    const scope = effectiveAiScope();
    const selName = state.vanillaByKey.get(state.selectedKey)?.name || state.selectedKey;
    const turns = Math.floor(state.aiHistory.length / 2);

    const proposalHtml = state.aiProposal
      ? `
        <div class="bw-ai-proposal">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
            <div>
              <strong style="color:#f5df9c">✧ AI Proposal Ready</strong>
              ${turns > 0 ? `<span class="bw-chip bw-chip-emerald bw-mono" style="margin-left:6px">Turn ${turns}</span>` : ""}
              <div style="font-size:12.5px;color:#e6f4ed;margin-top:3px">${esc(state.aiProposal.summary)}</div>
            </div>
            <div style="display:flex;gap:6px">
              ${state.aiProposal.hunks.length > 0 ? `<button type="button" class="bw-btn bw-btn-sm bw-btn-emerald" data-bw-ai-apply>✓ Apply Selected (${state.aiProposal.hunks.filter(h => h.checked).length})</button>` : ""}
              <button type="button" class="bw-btn bw-btn-sm bw-btn-danger" data-bw-ai-discard>✕ ${state.aiProposal.hunks.length > 0 ? "Discard" : "Dismiss"}</button>
            </div>
          </div>
          ${
            state.aiProposal.warnings.length > 0
              ? `<div style="display:flex;flex-direction:column;gap:4px">${state.aiProposal.warnings.map(w => `<div class="bw-chip bw-chip-amber">⚠ ${esc(w)}</div>`).join("")}</div>`
              : ""
          }
          <div class="bw-ai-hunks">
            ${state.aiProposal.hunks
              .map(
                (h, idx) => `
                <label class="bw-ai-hunk ${h.checked ? "" : "is-unchecked"}">
                  <input type="checkbox" ${h.checked ? "checked" : ""} data-bw-ai-hunk="${idx}" />
                  <div style="min-width:0">
                    <div><strong style="color:#f5df9c">${esc(h.biomeName)}</strong> · <span style="color:#6ee7b7">${esc(h.label)}</span></div>
                    <div class="bw-mono" style="font-size:10.5px;color:#b8d7c8;word-break:break-word;margin-top:2px">${esc(h.preview)}</div>
                  </div>
                </label>
              `,
              )
              .join("")}
          </div>
          <div style="font-size:11px;color:#8eb0a1">Tip: type a follow-up instruction above to refine this proposal before applying — AI never auto-saves.</div>
        </div>
      `
      : "";

    return `
      <div class="bw-ai-bar">
        <div class="bw-ai-row">
          <span class="bw-chip bw-chip-gold" style="font-weight:800">✧ AI BIOME FORGER</span>
          <select class="bw-select" data-bw-ai-scope title="Scope for AI Biome & World Forger">
            <option value="biome" ${scope === "biome" ? "selected" : ""}>Focus: ${esc(selName)}</option>
            <option value="world" ${scope === "world" ? "selected" : ""}>Whole World Atlas</option>
          </select>
          <input type="text" id="bw-ai-prompt-input" class="bw-ai-input" placeholder="${turns > 0 ? "Follow-up refinement (e.g. 'also make Ice Cave always-offered and swap Charcoal for Heat Rock')…" : `Describe biome or world changes for ${esc(selName)} (routes, spawns, weather ✦, rules, market)…`}" value="${esc(state.aiPrompt)}" data-bw-ai-prompt ${state.aiBusy ? "disabled" : ""} />
          <button type="button" class="bw-btn bw-btn-gold" data-bw-ai-run ${state.aiBusy ? "disabled" : ""}>${state.aiBusy ? "Forging…" : turns > 0 ? "✧ Refine" : "✧ Forge"}</button>
          ${turns > 0 ? `<button type="button" class="bw-btn bw-btn-xs" data-bw-ai-reset title="Start a fresh multi-turn AI thread">↺ New Thread (${turns})</button>` : ""}
        </div>
        <div class="bw-ai-presets">
          <span>Try:</span>
          ${AI_BIOME_PRESETS.map((p, i) => `<button type="button" class="bw-ai-preset" data-bw-ai-preset="${i}" ${state.aiBusy ? "disabled" : ""}>${p.label}</button>`).join("")}
        </div>
        ${state.aiBusy ? `<div class="bw-ai-status"><span>⏳</span><span id="bw-ai-status-txt">${esc(state.aiStatus || "Forging…")}</span></div>` : ""}
        ${state.aiError ? `<div class="bw-chip bw-chip-red">⛔ ${esc(state.aiError)}</div>` : ""}
        ${proposalHtml}
      </div>
    `;
  }

  // ---- Main Render Entry ---------------------------------------------------
  let mountRoot = null;

  function renderNow() {
    if (!mountRoot || !state.catalog) {
      return;
    }
    stopStageLoop();
    const world = evaluateWorld();
    let body = "";
    if (state.lens === "atlas") {
      body = renderAtlasLens(world);
    } else if (state.lens === "workshop") {
      body = renderWorkshopLens(world);
    } else {
      body = renderWorldRulesLens();
    }

    mountRoot.innerHTML = `
      <div class="bw-root">
        ${renderTopBar(world)}
        ${renderAiForgerBar()}
        ${body}
        ${renderSafetyBanner(world)}
        ${renderModals(world)}
      </div>
    `;

    if (state.lens === "workshop" && state.wsTab === "stage") {
      startStageLoop();
    }
    bindAtlasInteractions(world);
    bindHabitatDragDrop();
  }

  // ---- Interactive Pan, Zoom & Drag-to-Link on World Atlas -----------------
  function bindAtlasInteractions(world) {
    const vp = document.getElementById("bw-atlas-viewport");
    const stage = document.getElementById("bw-atlas-stage");
    if (!vp || !stage) {
      return;
    }

    // Auto-fit entire Ring 0..END bounding box into the live viewport
    if (!state.atlasHasAutoFit) {
      const layout = computeAtlasLayout(world);
      const pts = [...layout.positions.values()];
      if (pts.length > 0) {
        const minX = Math.min(...pts.map(p => p.x)) - 95;
        const maxX = Math.max(...pts.map(p => p.x)) + 95;
        const minY = Math.min(...pts.map(p => p.y)) - 75;
        const maxY = Math.max(...pts.map(p => p.y)) + 75;
        const bw = Math.max(200, maxX - minX);
        const bh = Math.max(200, maxY - minY);
        const vw = vp.clientWidth || 960;
        const vh = vp.clientHeight || 620;
        const zoom = Math.max(0.24, Math.min(0.85, Math.min((vw - 28) / bw, (vh - 48) / bh)));
        state.atlasZoom = Number(zoom.toFixed(2));
        state.atlasPanX = Math.round((vw - bw * state.atlasZoom) / 2 - minX * state.atlasZoom);
        state.atlasPanY = Math.round((vh - bh * state.atlasZoom) / 2 - minY * state.atlasZoom);
        state.atlasHasAutoFit = true;
        stage.style.transform = `translate(${state.atlasPanX}px, ${state.atlasPanY}px) scale(${state.atlasZoom})`;
        const pctEl = document.getElementById("bw-atlas-zoom-pct");
        if (pctEl) {
          pctEl.textContent = `${Math.round(state.atlasZoom * 100)}%`;
        }
      }
    }

    let panning = false;
    let panStartX = 0;
    let panStartY = 0;
    let origPanX = 0;
    let origPanY = 0;
    let linkingFromKey = null;
    let linkingFromId = null;

    vp.onpointerdown = e => {
      const handle = e.target.closest("[data-bw-link-start]");
      if (handle) {
        e.stopPropagation();
        linkingFromKey = handle.dataset.bwLinkStart;
        linkingFromId = state.vanillaByKey.get(linkingFromKey)?.id ?? null;
        vp.setPointerCapture?.(e.pointerId);
        return;
      }
      if (e.target.closest(".bw-node")) {
        return;
      }
      panning = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      origPanX = state.atlasPanX;
      origPanY = state.atlasPanY;
      vp.classList.add("is-panning");
      vp.setPointerCapture?.(e.pointerId);
    };

    vp.onpointermove = e => {
      if (linkingFromKey !== null) {
        const dragPath = document.getElementById("bw-drag-edge");
        const fromNode = vp.querySelector(`[data-bw-node="${linkingFromKey}"]`);
        if (!dragPath || !fromNode) {
          return;
        }
        const rect = vp.getBoundingClientRect();
        const x2 = (e.clientX - rect.left - state.atlasPanX) / state.atlasZoom;
        const y2 = (e.clientY - rect.top - state.atlasPanY) / state.atlasZoom;
        const m = fromNode.style.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
        if (!m) {
          return;
        }
        const x1 = Number(m[1]);
        const y1 = Number(m[2]);
        dragPath.style.display = "block";
        dragPath.setAttribute("d", `M ${x1} ${y1} L ${x2} ${y2}`);
        const hovered = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-bw-node-id]");
        dragPath.classList.toggle("is-drag-refused", Number(hovered?.dataset.bwNodeId) === BIOME_ID_END);
        return;
      }
      if (!panning) {
        return;
      }
      state.atlasPanX = origPanX + (e.clientX - panStartX);
      state.atlasPanY = origPanY + (e.clientY - panStartY);
      stage.style.transform = `translate(${state.atlasPanX}px, ${state.atlasPanY}px) scale(${state.atlasZoom})`;
    };

    vp.onpointerup = e => {
      if (linkingFromKey !== null) {
        const dragPath = document.getElementById("bw-drag-edge");
        if (dragPath) {
          dragPath.style.display = "none";
        }
        const targetEl = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-bw-node-id]");
        const fromKey = linkingFromKey;
        const fromId = linkingFromId;
        linkingFromKey = null;
        linkingFromId = null;
        if (targetEl) {
          const targetId = Number(targetEl.dataset.bwNodeId);
          if (targetId === BIOME_ID_END) {
            state.refusedNodeId = BIOME_ID_END;
            flashAtlasToast("END is entered by finale wave routing, not by map links.", false);
            setTimeout(() => {
              state.refusedNodeId = null;
            }, 420);
            return;
          }
          if (targetId !== fromId && Number.isFinite(targetId)) {
            mutateBiomeOverride(fromKey, (ov, base) => {
              const cur = deepClone(ov.biomeLinks || base.biomeLinks || []);
              if (!cur.some(l => normalizeLink(l)[0] === targetId)) {
                cur.push(targetId);
              }
              ov.biomeLinks = cur;
            });
            flashAtlasToast(
              `Linked ${world.byId.get(fromId)?.name} → ${world.byId.get(targetId)?.name} (always offered)`,
              true,
            );
          }
        }
        return;
      }
      if (panning) {
        panning = false;
        vp.classList.remove("is-panning");
      }
    };

    vp.ondblclick = e => {
      const node = e.target.closest("[data-bw-node]");
      if (node) {
        state.selectedKey = node.dataset.bwNode;
        state.lens = "workshop";
        state.wsTab = "stage";
        renderNow();
      }
    };

    vp.onwheel = e => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      state.atlasZoom = Math.max(0.42, Math.min(1.5, Number((state.atlasZoom + delta).toFixed(2))));
      stage.style.transform = `translate(${state.atlasPanX}px, ${state.atlasPanY}px) scale(${state.atlasZoom})`;
    };
  }

  function bindHabitatDragDrop() {
    if (state.lens !== "workshop" || state.wsTab !== "habitat") {
      return;
    }
    let dragPayload = null;
    mountRoot.querySelectorAll("[data-bw-drag-sp]").forEach(el => {
      el.ondragstart = e => {
        dragPayload = { spId: Number(el.dataset.bwDragSp), fromTier: Number(el.dataset.bwDragTier) };
        e.dataTransfer?.setData("text/plain", String(dragPayload.spId));
      };
    });
    mountRoot.querySelectorAll("[data-bw-drop-tier]").forEach(row => {
      row.ondragover = e => {
        if (!dragPayload) {
          return;
        }
        e.preventDefault();
        row.classList.add("is-dragover");
      };
      row.ondragleave = () => row.classList.remove("is-dragover");
      row.ondrop = e => {
        e.preventDefault();
        row.classList.remove("is-dragover");
        if (!dragPayload) {
          return;
        }
        const toTier = Number(row.dataset.bwDropTier);
        const { spId, fromTier } = dragPayload;
        const copy = e.altKey;
        dragPayload = null;
        if (toTier === fromTier) {
          return;
        }
        mutateBiomeOverride(state.selectedKey, (ov, _base) => {
          const eff = getEffectiveBiome(state.selectedKey);
          const todStr = String(state.habitatTime);
          const fromList = [...(eff.pokemonPool?.[fromTier]?.[todStr] || [])];
          const toList = [...(eff.pokemonPool?.[toTier]?.[todStr] || [])];
          if (!copy) {
            const idx = fromList.indexOf(spId);
            if (idx >= 0) {
              fromList.splice(idx, 1);
            }
          }
          if (!toList.includes(spId)) {
            toList.push(spId);
          }
          if (!ov.pokemonPool) {
            ov.pokemonPool = {};
          }
          if (!copy) {
            ov.pokemonPool[String(fromTier)] = { ...(ov.pokemonPool[String(fromTier)] || {}), [todStr]: fromList };
          }
          ov.pokemonPool[String(toTier)] = { ...(ov.pokemonPool[String(toTier)] || {}), [todStr]: toList };
        });
      };
    });
  }

  // ---- Event Delegation (Click & Input) ------------------------------------
  function handleClick(e) {
    const t = e.target;
    if (t.closest("[data-bw-open-timeline]")) {
      window.erAppBridge?.navigate?.("timeline");
      window.erTimelineStudio?.openAt?.(state.waveNum, { pacing: state.waveMode === "sprint" ? "sprint" : "normal" });
      return true;
    }
    if (t.closest("[data-bw-ai-run]")) {
      const inp = document.getElementById("bw-ai-prompt-input");
      runAiBiomeForge(inp ? inp.value : state.aiPrompt);
      return true;
    }
    const presetBtn = t.closest("[data-bw-ai-preset]");
    if (presetBtn) {
      const p = AI_BIOME_PRESETS[Number(presetBtn.dataset.bwAiPreset)];
      if (p) {
        if (p.biome && state.vanillaByKey.has(p.biome)) {
          state.selectedKey = p.biome;
        }
        state.aiScope = p.scope;
        state.aiPrompt = p.prompt;
        runAiBiomeForge(p.prompt);
      }
      return true;
    }
    if (t.closest("[data-bw-ai-apply]")) {
      applyAiProposalHunks();
      return true;
    }
    if (t.closest("[data-bw-ai-discard]")) {
      state.aiProposal = null;
      renderNow();
      return true;
    }
    if (t.closest("[data-bw-ai-reset]")) {
      state.aiHistory = [];
      state.aiProposal = null;
      state.aiError = "";
      renderNow();
      return true;
    }

    const lensBtn = t.closest("[data-bw-lens]");
    if (lensBtn) {
      state.lens = lensBtn.dataset.bwLens;
      renderNow();
      return true;
    }
    const wsTab = t.closest("[data-bw-ws-tab]");
    if (wsTab) {
      state.wsTab = wsTab.dataset.bwWsTab;
      renderNow();
      return true;
    }
    const zoomWs = t.closest("[data-bw-zoom-workshop]");
    if (zoomWs) {
      state.selectedKey = zoomWs.dataset.bwZoomWorkshop;
      state.lens = "workshop";
      state.wsTab = "stage";
      renderNow();
      return true;
    }
    const selBtn = t.closest("[data-bw-select]");
    if (selBtn && selBtn.dataset.bwSelect) {
      state.selectedKey = selBtn.dataset.bwSelect;
      state.stageSceneIdx = 0;
      renderNow();
      return true;
    }
    const nodeEl = t.closest("[data-bw-node]");
    if (nodeEl && !t.closest("[data-bw-link-start]")) {
      state.selectedKey = nodeEl.dataset.bwNode;
      state.stageSceneIdx = 0;
      renderNow();
      return true;
    }
    const layoutBtn = t.closest("[data-bw-atlas-layout]");
    if (layoutBtn) {
      state.atlasLayout = layoutBtn.dataset.bwAtlasLayout;
      state.atlasHasAutoFit = false;
      renderNow();
      return true;
    }
    const toggleBtn = t.closest("[data-bw-atlas-toggle]");
    if (toggleBtn) {
      const k = toggleBtn.dataset.bwAtlasToggle;
      state[k] = !state[k];
      renderNow();
      return true;
    }
    const zoomBtn = t.closest("[data-bw-zoom]");
    if (zoomBtn) {
      state.atlasZoom = Math.max(
        0.42,
        Math.min(1.5, Number((state.atlasZoom + Number(zoomBtn.dataset.bwZoom)).toFixed(2))),
      );
      renderNow();
      return true;
    }
    if (t.closest("[data-bw-zoom-fit]")) {
      state.atlasHasAutoFit = false;
      renderNow();
      return true;
    }
    if (t.closest("[data-bw-pe-reroll]")) {
      state.playersEyeSeed = `ER-${Math.random().toString(16).slice(2, 6).toUpperCase()}`;
      renderNow();
      return true;
    }
    if (t.closest("[data-bw-market-reroll]")) {
      state.marketSeed = Math.random().toString(16).slice(2, 6).toUpperCase();
      renderNow();
      return true;
    }
    if (t.closest("[data-bw-clear-finder]")) {
      state.finderSpeciesId = null;
      renderNow();
      return true;
    }
    if (t.closest("[data-bw-open-orphans]")) {
      state.showOrphansModal = true;
      renderNow();
      return true;
    }
    const resetBtn = t.closest("[data-bw-reset-biome]");
    if (resetBtn) {
      resetBiomeToVanilla(resetBtn.dataset.bwResetBiome);
      return true;
    }

    // Link editing (weight, reorder, remove, add)
    const wBtn = t.closest("[data-bw-link-weight]");
    if (wBtn) {
      const idx = Number(wBtn.dataset.bwLinkWeight);
      const dir = Number(wBtn.dataset.dir);
      mutateBiomeOverride(state.selectedKey, (ov, base) => {
        const cur = deepClone(ov.biomeLinks || base.biomeLinks || []);
        const [tid, w] = normalizeLink(cur[idx]);
        const nextW = Math.max(1, Math.min(20, w + dir));
        cur[idx] = nextW <= 1 ? tid : [tid, nextW];
        ov.biomeLinks = cur;
      });
      return true;
    }
    const mvBtn = t.closest("[data-bw-link-move]");
    if (mvBtn) {
      const idx = Number(mvBtn.dataset.bwLinkMove);
      const dir = Number(mvBtn.dataset.dir);
      mutateBiomeOverride(state.selectedKey, (ov, base) => {
        const cur = deepClone(ov.biomeLinks || base.biomeLinks || []);
        const j = idx + dir;
        if (j >= 0 && j < cur.length) {
          [cur[idx], cur[j]] = [cur[j], cur[idx]];
        }
        ov.biomeLinks = cur;
      });
      return true;
    }
    const rmBtn = t.closest("[data-bw-link-rm]");
    if (rmBtn) {
      const idx = Number(rmBtn.dataset.bwLinkRm);
      mutateBiomeOverride(state.selectedKey, (ov, base) => {
        const cur = deepClone(ov.biomeLinks || base.biomeLinks || []);
        cur.splice(idx, 1);
        ov.biomeLinks = cur;
      });
      return true;
    }
    if (t.closest("[data-bw-add-exit]")) {
      const sel = document.getElementById("bw-add-exit-select");
      const targetId = Number(sel?.value);
      if (Number.isFinite(targetId) && targetId !== BIOME_ID_END) {
        mutateBiomeOverride(state.selectedKey, (ov, base) => {
          const cur = deepClone(ov.biomeLinks || base.biomeLinks || []);
          if (!cur.some(l => normalizeLink(l)[0] === targetId)) {
            cur.push(targetId);
          }
          ov.biomeLinks = cur;
        });
      }
      return true;
    }

    // Stage controls
    const clockCell = t.closest("[data-bw-clock-pos]");
    if (clockCell) {
      state.waveNum = Math.max(1, Number(clockCell.dataset.bwClockPos));
      state.clockOffset = 0;
      renderNow();
      return true;
    }
    if (t.closest("[data-bw-play-cycle]")) {
      state.stagePlayingCycle = !state.stagePlayingCycle;
      renderNow();
      return true;
    }
    const sceneBtn = t.closest("[data-bw-scene-idx]");
    if (sceneBtn) {
      state.stageSceneIdx = Number(sceneBtn.dataset.bwSceneIdx);
      renderNow();
      return true;
    }
    const bgmPlay = t.closest("[data-bw-bgm-play]");
    if (bgmPlay) {
      toggleBgmPreview(bgmPlay.dataset.bwBgmPlay);
      return true;
    }

    // Ambient weather/terrain pool add/remove
    const poolAdd = t.closest("[data-bw-pool-add]");
    if (poolAdd) {
      const poolKey = poolAdd.dataset.bwPoolAdd;
      const sel = document.getElementById(poolKey === "weatherPool" ? "bw-add-weather-sel" : "bw-add-terrain-sel");
      const k = String(sel?.value ?? "");
      if (k !== "") {
        mutateBiomeOverride(state.selectedKey, (ov, base) => {
          const cur = deepClone(ov[poolKey] || base[poolKey] || {});
          cur[k] = (cur[k] || 0) + 1;
          ov[poolKey] = cur;
        });
      }
      return true;
    }
    const poolRm = t.closest("[data-bw-pool-rm]");
    if (poolRm) {
      const poolKey = poolRm.dataset.bwPoolRm;
      const k = poolRm.dataset.bwPoolKey;
      mutateBiomeOverride(state.selectedKey, (ov, base) => {
        const cur = deepClone(ov[poolKey] || base[poolKey] || {});
        Reflect.deleteProperty(cur, k);
        ov[poolKey] = cur;
      });
      return true;
    }

    // Sidebar filter & Habitat view/time
    const sf = t.closest("[data-bw-sidebar-filter]");
    if (sf) {
      state.sidebarFilter = sf.dataset.bwSidebarFilter;
      renderNow();
      return true;
    }
    const ht = t.closest("[data-bw-hab-time]");
    if (ht) {
      state.habitatTime = Number(ht.dataset.bwHabTime);
      renderNow();
      return true;
    }
    const hv = t.closest("[data-bw-hab-view]");
    if (hv) {
      state.habitatView = hv.dataset.bwHabView;
      renderNow();
      return true;
    }
    const spRm = t.closest("[data-bw-sp-rm]");
    if (spRm) {
      const spId = Number(spRm.dataset.bwSpRm);
      const tier = String(spRm.dataset.bwSpTier);
      const todStr = String(state.habitatTime);
      mutateBiomeOverride(state.selectedKey, ov => {
        const eff = getEffectiveBiome(state.selectedKey);
        const list = [...(eff.pokemonPool?.[tier]?.[todStr] || [])].filter(id => id !== spId);
        if (!ov.pokemonPool) {
          ov.pokemonPool = {};
        }
        ov.pokemonPool[tier] = { ...(ov.pokemonPool[tier] || {}), [todStr]: list };
      });
      return true;
    }
    const trRm = t.closest("[data-bw-tr-rm]");
    if (trRm) {
      const tid = Number(trRm.dataset.bwTrRm);
      const tier = String(trRm.dataset.bwTrTier);
      mutateBiomeOverride(state.selectedKey, ov => {
        const eff = getEffectiveBiome(state.selectedKey);
        const list = [...(eff.trainerPool?.[tier] || [])].filter(id => id !== tid);
        if (!ov.trainerPool) {
          ov.trainerPool = {};
        }
        ov.trainerPool[tier] = list;
      });
      return true;
    }

    // Market heatmap cycle & remove items
    const heat = t.closest("[data-bw-heat-cat]");
    if (heat) {
      const cat = heat.dataset.bwHeatCat;
      mutateBiomeOverride(state.selectedKey, ov => {
        const eff = getEffectiveBiome(state.selectedKey);
        const cheap = new Set(eff.economy?.cheap || []);
        const dear = new Set(eff.economy?.dear || []);
        if (cheap.has(cat)) {
          cheap.delete(cat);
        } else if (dear.has(cat)) {
          dear.delete(cat);
          cheap.add(cat);
        } else {
          dear.add(cat);
        }
        ov.economy = { ...(ov.economy || {}), cheap: [...cheap], dear: [...dear] };
      });
      return true;
    }
    const sigRm = t.closest("[data-bw-sig-rm]");
    if (sigRm) {
      const k = sigRm.dataset.bwSigRm;
      mutateBiomeOverride(state.selectedKey, ov => {
        const eff = getEffectiveBiome(state.selectedKey);
        ov.economy = { ...(ov.economy || {}), signature: (eff.economy?.signature || []).filter(s => s !== k) };
      });
      return true;
    }
    const flRm = t.closest("[data-bw-flavor-rm]");
    if (flRm) {
      const k = flRm.dataset.bwFlavorRm;
      mutateBiomeOverride(state.selectedKey, ov => {
        const eff = getEffectiveBiome(state.selectedKey);
        const pool = (eff.itemFlavor?.pool || []).filter(s => s !== k);
        const chance = eff.itemFlavor?.chance ?? 20;
        ov.itemFlavor = pool.length > 0 ? { pool, chance } : null;
      });
      return true;
    }

    // Jump to Encounter Studio
    const jumpMe = t.closest("[data-bw-jump-me]");
    if (jumpMe) {
      state.callbacks.openEncounter?.(jumpMe.dataset.bwJumpMe);
      return true;
    }

    // Pickers & Modals
    const openPicker = t.closest("[data-bw-open-picker]");
    if (openPicker) {
      state.pickerModal = {
        kind: openPicker.dataset.bwOpenPicker,
        tier: openPicker.dataset.bwPickerTier === undefined ? 0 : Number(openPicker.dataset.bwPickerTier),
        query: "",
      };
      renderNow();
      return true;
    }
    const pickVal = t.closest("[data-bw-pick-val]");
    if (pickVal && state.pickerModal) {
      const val = pickVal.dataset.bwPickVal;
      const pm = state.pickerModal;
      state.pickerModal = null;
      if (pm.kind === "finder") {
        state.finderSpeciesId = Number(val);
        renderNow();
      } else if (pm.kind === "species") {
        const spId = Number(val);
        const tier = String(pm.tier);
        const todStr = String(state.habitatTime);
        mutateBiomeOverride(state.selectedKey, ov => {
          const eff = getEffectiveBiome(state.selectedKey);
          const list = [...(eff.pokemonPool?.[tier]?.[todStr] || [])];
          if (!list.includes(spId)) {
            list.push(spId);
          }
          if (!ov.pokemonPool) {
            ov.pokemonPool = {};
          }
          ov.pokemonPool[tier] = { ...(ov.pokemonPool[tier] || {}), [todStr]: list };
        });
      } else if (pm.kind === "trainer") {
        const tid = Number(val);
        const tier = String(pm.tier);
        mutateBiomeOverride(state.selectedKey, ov => {
          const eff = getEffectiveBiome(state.selectedKey);
          const list = [...(eff.trainerPool?.[tier] || [])];
          if (!list.includes(tid)) {
            list.push(tid);
          }
          if (!ov.trainerPool) {
            ov.trainerPool = {};
          }
          ov.trainerPool[tier] = list;
        });
      } else if (pm.kind === "signature") {
        mutateBiomeOverride(state.selectedKey, ov => {
          const eff = getEffectiveBiome(state.selectedKey);
          const sigs = [...(eff.economy?.signature || [])];
          if (!sigs.includes(val)) {
            sigs.push(val);
          }
          ov.economy = { ...(ov.economy || {}), signature: sigs };
        });
      } else if (pm.kind === "flavor") {
        mutateBiomeOverride(state.selectedKey, ov => {
          const eff = getEffectiveBiome(state.selectedKey);
          const pool = [...(eff.itemFlavor?.pool || [])];
          if (!pool.includes(val)) {
            pool.push(val);
          }
          ov.itemFlavor = { pool, chance: eff.itemFlavor?.chance || 20 };
        });
      }
      return true;
    }
    if (t.classList.contains("bw-modal-backdrop") || t.closest("button[data-bw-close-modal]")) {
      state.pickerModal = null;
      state.showOrphansModal = false;
      state.depthShiftAckModal = false;
      renderNow();
      return true;
    }

    // Safety bar expand, one-click fixes, and Depth-Shift Daily Guard
    if (t.closest("[data-bw-toggle-safety]")) {
      state.safetyExpanded = !state.safetyExpanded;
      renderNow();
      return true;
    }
    if (t.closest("[data-bw-open-ack]")) {
      state.depthShiftAckModal = true;
      renderNow();
      return true;
    }
    if (t.closest("[data-bw-confirm-ack]")) {
      const reason = document.getElementById("bw-ack-reason-input")?.value?.trim() || "";
      const defer = Boolean(document.getElementById("bw-ack-defer-daily")?.checked);
      if (!reason) {
        flashAtlasToast("Please enter a brief staff reason for the Depth Shift.", false);
        return true;
      }
      const world = evaluateWorld();
      state.overrides.meta = {
        ...(state.overrides.meta || {}),
        lastAckReason: reason,
        depthShiftedBiomes: world.depthShifts.map(s => s.biomeKey),
        dailyEffectiveFromUtc: defer ? nextUtcMidnightIso() : undefined,
        updatedAt: new Date().toISOString(),
      };
      state.depthShiftAckModal = false;
      state.callbacks.onChange?.();
      renderNow();
      return true;
    }

    const fixUnreach = t.closest("[data-bw-fix-unreachable]");
    if (fixUnreach) {
      const targetId = Number(fixUnreach.dataset.bwFixUnreachable);
      mutateBiomeOverride("PLAINS", (ov, base) => {
        const cur = deepClone(ov.biomeLinks || base.biomeLinks || []);
        if (!cur.some(l => normalizeLink(l)[0] === targetId)) {
          cur.push(targetId);
        }
        ov.biomeLinks = cur;
      });
      return true;
    }

    const sFix = t.closest("[data-bw-safety-fix]");
    if (sFix) {
      const code = sFix.dataset.bwSafetyFix;
      const bKey = sFix.dataset.bwFixBiome;
      const bId = Number(sFix.dataset.bwFixId);
      if (code === "UNREACHABLE_FROM_TOWN") {
        mutateBiomeOverride("PLAINS", (ov, base) => {
          const cur = deepClone(ov.biomeLinks || base.biomeLinks || []);
          if (!cur.some(l => normalizeLink(l)[0] === bId)) {
            cur.push(bId);
          }
          ov.biomeLinks = cur;
        });
      } else if (code === "DEAD_END" || code === "CLOSED_POCKET") {
        mutateBiomeOverride(bKey, (ov, base) => {
          const cur = deepClone(ov.biomeLinks || base.biomeLinks || []);
          if (!cur.some(l => normalizeLink(l)[0] === 1)) {
            cur.push(1);
          }
          ov.biomeLinks = cur;
        });
      } else if (code === "LINK_INTO_END") {
        mutateBiomeOverride(bKey, (ov, base) => {
          ov.biomeLinks = (ov.biomeLinks || base.biomeLinks || []).filter(l => normalizeLink(l)[0] !== BIOME_ID_END);
        });
      } else if (code === "ALL_EXITS_WEIGHTED") {
        mutateBiomeOverride(bKey, (ov, base) => {
          const cur = deepClone(ov.biomeLinks || base.biomeLinks || []);
          if (cur.length > 0) {
            cur[0] = normalizeLink(cur[0])[0];
          }
          ov.biomeLinks = cur;
        });
      } else if (code === "EMPTY_WEATHER_POOL") {
        mutateBiomeOverride(bKey, ov => {
          ov.weatherPool = { 0: 1 };
        });
      } else if (code === "EMPTY_TERRAIN_POOL") {
        mutateBiomeOverride(bKey, ov => {
          ov.terrainPool = { 0: 1 };
        });
      } else if (code === "EMPTY_ROSTER_AT_TIME") {
        mutateBiomeOverride(bKey, ov => {
          Reflect.deleteProperty(ov, "pokemonPool");
        });
      } else if (code === "DEPTH_SHIFT") {
        state.depthShiftAckModal = true;
        renderNow();
      }
      return true;
    }

    return false;
  }

  function handleInput(e) {
    const t = e.target;
    if (t.matches("[data-bw-ai-prompt]")) {
      state.aiPrompt = t.value;
      return true;
    }
    if (t.matches("[data-bw-ai-scope]")) {
      state.aiScope = t.value;
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-ai-hunk]") && state.aiProposal) {
      const idx = Number(t.dataset.bwAiHunk);
      if (state.aiProposal.hunks[idx]) {
        state.aiProposal.hunks[idx].checked = t.checked;
        renderNow();
      }
      return true;
    }
    if (t.matches("[data-bw-wave-mode]")) {
      state.waveMode = t.value;
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-wave-num]")) {
      state.waveNum = Math.max(1, Math.min(200, Number(t.value) || 1));
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-overstay]")) {
      state.overstay = Number(t.value) || 0;
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-atlas-clock]")) {
      state.atlasClock = t.value;
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-pe-tier]")) {
      state.playersEyeMapTier = Number(t.value) || 0;
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-pe-prev]")) {
      state.playersEyePrevId = Number(t.value);
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-sidebar-search]")) {
      state.sidebarQuery = t.value;
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-rule-search]")) {
      state.ruleSearch = t.value;
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-picker-search]") && state.pickerModal) {
      state.pickerModal.query = t.value;
      renderNow();
      const inp = document.getElementById("bw-picker-search");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
      return true;
    }
    if (t.matches("[data-bw-stage-seed]")) {
      state.stageSeed = t.value;
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-stage-sw]")) {
      state.stageStartWave = Math.max(1, Number(t.value) || 1);
      renderNow();
      return true;
    }
    if (t.matches("[data-bw-bgm-select]")) {
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.bgm = t.value;
      });
      return true;
    }
    if (t.matches("[data-bw-pool-weight]")) {
      const poolKey = t.dataset.bwPoolWeight;
      const k = t.dataset.bwPoolKey;
      const val = Math.max(0, Number(t.value) || 0);
      mutateBiomeOverride(state.selectedKey, (ov, base) => {
        const cur = deepClone(ov[poolKey] || base[poolKey] || {});
        cur[k] = val;
        ov[poolKey] = cur;
      });
      return true;
    }
    if (t.matches("[data-bw-trainer-chance]")) {
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.trainerChance = Math.max(0, Math.min(1000, Math.floor(Number(t.value) || 0)));
      });
      return true;
    }

    // Identity rule inputs
    if (t.matches("[data-bw-rule-bool]")) {
      const k = t.dataset.bwRuleBool;
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.rules = { ...(ov.rules || {}), [k]: t.checked ? true : null };
      });
      return true;
    }
    if (t.matches("[data-bw-rule-num]")) {
      const k = t.dataset.bwRuleNum;
      const def = Number(t.dataset.bwDefault ?? 0);
      const val = Number(t.value);
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.rules = { ...(ov.rules || {}), [k]: !Number.isFinite(val) || val === def ? null : val };
      });
      return true;
    }
    if (t.matches("[data-bw-rule-opt-num]")) {
      const k = t.dataset.bwRuleOptNum;
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.rules = { ...(ov.rules || {}), [k]: t.value === "" ? null : Number(t.value) };
      });
      return true;
    }
    if (t.matches("[data-bw-rule-frac]")) {
      const k = t.dataset.bwRuleFrac;
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.rules = { ...(ov.rules || {}), [k]: t.value === "" ? null : Number(t.value) };
      });
      return true;
    }
    if (t.matches("[data-bw-typeboost-type]") || t.matches("[data-bw-typeboost-mult]")) {
      const typeSel = mountRoot.querySelector("[data-bw-typeboost-type]");
      const multInp = mountRoot.querySelector("[data-bw-typeboost-mult]");
      mutateBiomeOverride(state.selectedKey, ov => {
        if (typeSel?.value) {
          ov.rules = {
            ...(ov.rules || {}),
            typeBoost: { type: Number(typeSel.value), mult: Math.max(1.05, Number(multInp?.value) || 1.2) },
          };
        } else {
          ov.rules = { ...(ov.rules || {}), typeBoost: null };
        }
      });
      return true;
    }
    if (t.matches("[data-bw-entry-kind]") || t.matches("[data-bw-entry-chance]")) {
      const kindSel = mountRoot.querySelector("[data-bw-entry-kind]");
      const chInp = mountRoot.querySelector("[data-bw-entry-chance]");
      mutateBiomeOverride(state.selectedKey, ov => {
        if (kindSel?.value) {
          ov.rules = {
            ...(ov.rules || {}),
            entryStatus: { kind: kindSel.value, chance: Math.max(0, Math.min(100, Number(chInp?.value) || 10)) },
          };
        } else {
          ov.rules = { ...(ov.rules || {}), entryStatus: null };
        }
      });
      return true;
    }

    // Market inputs
    if (t.matches("[data-bw-econ-noshop]")) {
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.economy = { ...(ov.economy || {}), noShop: t.checked };
      });
      return true;
    }
    if (t.matches("[data-bw-econ-pricemod]")) {
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.economy = { ...(ov.economy || {}), priceMod: Math.max(0.25, Math.min(4, Number(t.value) || 1)) };
      });
      return true;
    }
    if (t.matches("[data-bw-econ-buysdear]")) {
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.economy = { ...(ov.economy || {}), buysDear: t.value || null };
      });
      return true;
    }
    if (t.matches("[data-bw-flavor-chance]")) {
      const ch = Math.max(0, Math.min(100, Number(t.value) || 0));
      mutateBiomeOverride(state.selectedKey, ov => {
        const eff = getEffectiveBiome(state.selectedKey);
        const pool = eff.itemFlavor?.pool || [];
        ov.itemFlavor = pool.length > 0 && ch > 0 ? { pool: [...pool], chance: ch } : null;
      });
      return true;
    }

    // Encounter inputs
    if (t.matches("[data-bw-enc-num]")) {
      const k = t.dataset.bwEncNum;
      const def = Number(t.dataset.bwDefault ?? 0);
      const val = Number(t.value);
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.encounters = { ...(ov.encounters || {}), [k]: !Number.isFinite(val) || val === def ? null : val };
      });
      return true;
    }
    if (t.matches("[data-bw-enc-bool]")) {
      const k = t.dataset.bwEncBool;
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.encounters = {
          ...(ov.encounters || {}),
          [k]: t.checked ? true : null,
          ...(k === "bossEveryWave" && t.checked ? { bossBars: [2, 3] } : {}),
        };
      });
      return true;
    }
    if (t.matches("[data-bw-enc-bars]")) {
      const minInp = mountRoot.querySelector('[data-bw-enc-bars="0"]');
      const maxInp = mountRoot.querySelector('[data-bw-enc-bars="1"]');
      const lo = Math.max(1, Number(minInp?.value) || 2);
      const hi = Math.max(lo, Number(maxInp?.value) || 3);
      mutateBiomeOverride(state.selectedKey, ov => {
        ov.encounters = { ...(ov.encounters || {}), bossBars: [lo, hi] };
      });
      return true;
    }

    return false;
  }

  // Keyboard shortcuts (Esc zooms out from Workshop to Atlas, Enter zooms into Workshop)
  document.addEventListener("keydown", e => {
    if (!mountRoot || !document.body.contains(mountRoot)) {
      return;
    }
    if (e.key === "Enter" && e.target.id === "bw-ai-prompt-input") {
      e.preventDefault();
      runAiBiomeForge(e.target.value);
      return;
    }
    if (e.target.matches("input, textarea, select")) {
      return;
    }
    if (e.key === "Escape") {
      if (state.pickerModal || state.showOrphansModal || state.depthShiftAckModal) {
        state.pickerModal = null;
        state.showOrphansModal = false;
        state.depthShiftAckModal = false;
        renderNow();
      } else if (state.lens === "workshop") {
        state.lens = "atlas";
        renderNow();
      }
    } else if (e.key === "Enter" && state.lens === "atlas" && !state.pickerModal) {
      state.lens = "workshop";
      state.wsTab = "stage";
      renderNow();
    }
  });

  // ---- Public Studio Contract (`window.erBiomeStudio`) ---------------------
  function dirtyCount() {
    if (!state.initialized) {
      return 0;
    }
    const bBiomes = state.baseline.biomes || {};
    const cBiomes = state.overrides.biomes || {};
    const keys = new Set([...Object.keys(bBiomes), ...Object.keys(cBiomes)]);
    let n = 0;
    for (const k of keys) {
      if (canonicalJson(bBiomes[k] ?? null) !== canonicalJson(cBiomes[k] ?? null)) {
        n++;
      }
    }
    return n;
  }

  function buildDelta() {
    const bBiomes = state.baseline.biomes || {};
    const cBiomes = state.overrides.biomes || {};
    const keys = new Set([...Object.keys(bBiomes), ...Object.keys(cBiomes)]);
    const biomeDelta = {};
    for (const k of keys) {
      if (canonicalJson(bBiomes[k] ?? null) !== canonicalJson(cBiomes[k] ?? null)) {
        biomeDelta[k] = cBiomes[k] === undefined ? null : deepClone(cBiomes[k]);
      }
    }
    if (Object.keys(biomeDelta).length === 0) {
      return { delta: {}, errors: [] };
    }
    const world = evaluateWorld();
    const errors = world.errors.map(e => `Biome & World: ${e.message}`);
    if (world.depthShifts.length > 0 && !state.overrides.meta?.lastAckReason) {
      errors.push(
        `Biome & World: Depth Shift affects ${world.depthShifts.length} biome(s) — click "Review Depth Shift & Daily Guard" to acknowledge before saving.`,
      );
    }
    const delta = {
      schema: 1,
      ...(state.overrides.meta && Object.keys(state.overrides.meta).length > 0
        ? { meta: deepClone(state.overrides.meta) }
        : {}),
      biomes: biomeDelta,
    };
    return { delta, errors };
  }

  function markSaved() {
    state.baseline = deepClone(state.overrides);
    renderNow();
  }

  window.erBiomeStudio = {
    init(cfg) {
      state.aiEndpoint = cfg.aiEndpoint || "";
      state.catalog = cfg.catalog || null;
      state.vanillaByKey.clear();
      state.vanillaById.clear();
      state.vanillaDepths = {};
      for (const b of state.catalog?.biomes || []) {
        state.vanillaByKey.set(b.key, b);
        state.vanillaById.set(b.id, b);
        if (b.vanillaDepth) {
          state.vanillaDepths[b.id] = b.vanillaDepth;
        }
      }
      state.speciesList = Array.isArray(cfg.species) ? cfg.species : [];
      state.speciesById = new Map(state.speciesList.map(s => [Number(s.id), s]));
      state.itemsList = Array.isArray(cfg.items) ? cfg.items : [];
      state.itemsByKey = new Map(state.itemsList.map(i => [i.key, i]));
      state.bgmList = Array.isArray(cfg.bgm) ? cfg.bgm : [];
      state.encounterCatalog = cfg.encounterCatalog || null;
      state.getCustomConditions = cfg.getCustomConditions || (() => ({}));
      state.getCustomItems = cfg.getCustomItems || (() => []);
      state.getCustomEncounters = cfg.getCustomEncounters || (() => []);
      state.getCustomTrainers = cfg.getCustomTrainers || (() => []);
      state.callbacks = cfg.callbacks || {};

      const live =
        cfg.overrides && typeof cfg.overrides === "object" ? cfg.overrides : { schema: 1, meta: {}, biomes: {} };
      state.baseline = { schema: 1, meta: deepClone(live.meta || {}), biomes: deepClone(live.biomes || {}) };
      state.overrides = deepClone(state.baseline);
      state.initialized = true;
    },
    renderContent(root) {
      mountRoot = root;
      renderNow();
    },
    handleClick,
    handleInput,
    dirtyCount,
    buildDelta,
    markSaved,
    getBaselineMap: () => deepClone(state.baseline),
    openBiome(keyOrEntity) {
      const clean = String(keyOrEntity || "").replace(/^biomes\./, "");
      if (state.vanillaByKey.has(clean)) {
        state.selectedKey = clean;
        state.lens = "workshop";
        state.wsTab = "passport";
        renderNow();
      }
    },
    /** Point the Wave Lens at a wave (mode "sprint" → Sprint lane, anything else → Classic) and bring it into view. */
    focusWave(mode, wave) {
      state.waveMode = mode === "sprint" ? "sprint" : "classic";
      const maxWave = livePacing()?.finalWave?.[state.waveMode] || (state.waveMode === "sprint" ? 100 : 200);
      const n = Math.round(Number(wave));
      state.waveNum = Math.max(1, Math.min(maxWave, Number.isFinite(n) ? n : 1));
      if (!isVisible()) {
        return;
      }
      renderNow();
      const input = mountRoot.querySelector("#bw-wave-input");
      input?.closest(".bw-wave-lens")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      input?.focus({ preventScroll: true });
    },
    refreshCrossStudio() {
      if (isVisible()) {
        renderNow();
      }
    },
  };

  /** The studio is on screen (its root is mounted and #content has not been re-rendered by another tab). */
  function isVisible() {
    return Boolean(mountRoot?.isConnected && mountRoot.querySelector(":scope > .bw-root"));
  }

  // Timeline draft edits move the finale / END entry waves the Wave Lens and World Rules show.
  document.addEventListener("er:timeline-change", () => {
    if (isVisible()) {
      renderNow();
    }
  });
})();
