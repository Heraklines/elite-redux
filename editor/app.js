/*
 * Elite Redux — team balancing editor SPA.
 * Reads live data from public GitHub raw; commits edits via the er-editor-api
 * Worker (delta-only saves, merge-committed server-side so concurrent editors
 * don't clobber each other). Tabs: Egg Moves | Species | Items | Trainers.
 */

// ---- Config (edit if URLs change) ------------------------------------------
const WORKER_URL = "https://er-editor-api.heraklines.workers.dev"; // er-editor-api Worker
const ABILITY_AI_URL = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://localhost:8787"
  : "https://er-ability-ai.heraklines.workers.dev";
const REPO = "Heraklines/elite-redux";
const BRANCH = "feat/elite-redux-port";
const RAW_BASE = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/src/data/elite-redux`;
const LOCAL_DEMO =
  new URLSearchParams(location.search).has("demo") || new URLSearchParams(location.search).has("suggestion-demo");
const LIVE_BASE = LOCAL_DEMO ? "../src/data/elite-redux" : RAW_BASE;
const ER_ASSETS_R2_BASE = "https://assets.pkex.uk";
const ER_ASSETS_RAW_BASE = "https://raw.githubusercontent.com/Heraklines/er-assets/main";
const SPRITE_BASE = `${ER_ASSETS_R2_BASE}/images/pokemon/elite-redux`;
const TRAINER_SPRITE_BASE = `${ER_ASSETS_R2_BASE}/images/trainer`;
const CUSTOM_ITEM_ICONS_MANIFEST_URLS = [
  `${ER_ASSETS_R2_BASE}/images/items/custom/manifest.json`,
  `${ER_ASSETS_RAW_BASE}/images/items/custom/manifest.json`,
];
let CUSTOM_ITEM_ICONS = [];
let preparedItemIcon = null; // { pngBase64, dataUrl, fileName }

async function loadCustomItemIconsManifest() {
  for (const url of CUSTOM_ITEM_ICONS_MANIFEST_URLS) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        continue;
      }
      const json = await res.json();
      if (json?.icons && typeof json.icons === "object") {
        CUSTOM_ITEM_ICONS = Object.values(json.icons);
        window.erItemStudio?.mergeErAssetsIcons?.(CUSTOM_ITEM_ICONS);
        return CUSTOM_ITEM_ICONS;
      }
    } catch {
      // try next mirror
    }
  }
  return CUSTOM_ITEM_ICONS;
}

function upsertCustomItemIcon(entry) {
  if (!entry?.key) {
    return;
  }
  const idx = CUSTOM_ITEM_ICONS.findIndex(x => x.key === entry.key);
  if (idx >= 0) {
    CUSTOM_ITEM_ICONS[idx] = entry;
  } else {
    CUSTOM_ITEM_ICONS.unshift(entry);
  }
  window.erItemStudio?.mergeErAssetsIcons?.([entry]);
}
const USAGE_TIERS_URL = `${ER_ASSETS_R2_BASE}/usage-tiers.json`;
const BALANCE_OBSERVATIONS_URL = LOCAL_DEMO
  ? "../stats/data/balance-observations.json"
  : "https://er-stats.pages.dev/data/balance-observations.json";
// Run statistics for the Ability Studio usage panel (optional: the panel hides when the file is missing).
const SPECIES_STATS_URL = LOCAL_DEMO
  ? "../stats/data/species-stats.json"
  : "https://er-stats.pages.dev/data/species-stats.json";

const EGG_TIER_NAMES = ["Common", "Rare", "Epic", "Legendary"];
const ITEM_TIERS = ["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"];
// ER community held items (the only ones with an editable stack cap) → base cap.
const ER_MAX_STACK_BASE = {
  ER_CHILI_SAMPLE: 1,
  ER_COPPER_ROD: 1,
  ER_RUSTY_CLAW: 1,
  ER_SPIKED_KNUCKLES: 1,
  ER_LOADED_DICE: 3,
  ER_LUCKY_HEART: 2,
  ER_OMNI_GEM: 1,
  ER_POWER_HERB: 1,
};

// ---- State -----------------------------------------------------------------
let SPECIES = []; // [{const, name, slug, id, dex, eggTier, cost}]
let MOVES = [];
const MOVE_SET = new Set();
let ITEMS = []; // [{key, tier, weight, maxWeight}]
let TRAINER_DEFAULTS = { elite: {}, hell: {} };
let FACTORY_SPECIES = []; // [{const, name, sets}]
let KNOBS = []; // balance-knob registry rows (editor/data/balance-knobs.json)
let FORMULAS = { operations: [], functions: [], formulas: [] };
let OBSERVED = { windows: {} };
let statsWindow = "currentPatch";
let statsFormulaQuery = ""; // set by a knob's ƒx jump; scoped to Stats so it never filters Balance Knobs

// Per-domain current/baseline (baseline = last saved; dirty = current != baseline).
const egg = { current: {}, baseline: {} }; // const → [moves]
const sp = { current: {}, baseline: {} }; // const → {eggTier, cost}
const item = { current: {}, baseline: {} }; // key → {tier, weight, maxStack} ("" = no override)
const tr = { current: null, baseline: null }; // {freq: {elite:{...}, hell:{...}}, excluded: [...]}
// Balance knobs: key → override value in JSON form (absent = no override).
// Maps store ONLY the overridden entries ({entryKey: number}).
const bal = { current: {}, baseline: {} };
// Factory SET overrides: const → [{moves: [names], abilitySlot}] (absent = shipped sets).
const trSets = { current: {}, baseline: {} };
// Add-a-Mon: live er-custom-mons.json.
let MONS_LIVE = {};
let RETIRED_IDS = {}; // er-retired-ids.json: highest deleted id per file

// Custom Trainers: live er-custom-trainers.json + edit state. In the LIVE file
// each team member's species (and fusion species) is a numeric pokerogue
// speciesId; for editing we swap to the species CONST (joined via spByConst /
// spById) so the picker matches every other tab, converting back on save.
let CTR_LIVE = {}; // key → entry (species by numeric id, as stored)
const ctr = { current: {}, baseline: {} }; // key → entry (species by CONST)
// Global custom-trainer spawn-density config (sibling er-custom-trainers-config.json):
// how OFTEN a custom-trainer encounter happens at all, independent of trainer count.
// { windowSize, windowChancePct }. Saved as its own whitelisted file.
const ctrConfig = {
  current: { windowSize: 10, windowChancePct: 25 },
  baseline: { windowSize: 10, windowChancePct: 25 },
};
let ctrSelected = null; // open trainer key, or null
// Per-member TRANSIENT UI state (NOT saved, NOT part of the dirty diff): which
// member fieldsets are expanded, and which authored set a member's dropdown
// currently points at (member index → set index; absent/-1 = "(custom)"). Both
// are keyed by team-slot index and reset when the open trainer changes.
const ctrOpenMembers = new Set(); // expanded team-slot indices
const ctrSetSel = new Map(); // team-slot index → selected set index
let ctrFocusIdx = 0; // team-slot index whose preview shows in the right panel

// Battle-music catalog (editor/data/bgm.json): [{ key, battle }]. Battle themes
// are listed first in the picker. One SHARED Audio element previews a track;
// picking/previewing another (or ■ stop) halts the previous playback.
let BGM_LIST = [];
const BGM_AUDIO_BASE = `${ER_ASSETS_R2_BASE}/audio/bgm`;
let bgmPreviewAudio = null; // the single shared HTMLAudioElement
let bgmPreviewKey = null; // the key currently playing, or null

// Staff-uploaded trainer art catalog + transient upload previews. Catalog entries
// live in the game data repo; PNG/atlas pairs live in er-assets.
let TRAINER_SPRITES = [];
const trainerSpriteByKey = new Map();
const preparedTrainerSprites = { single: null, m: null, f: null };

// Live egg-move source (er-egg-moves.json, keyed by species CONST → move NAMEs),
// used by the per-member move-legality helper (levelup ∪ TM ∪ egg).
let EGG_MOVES_LIVE = {};
// Factory sets keyed by species CONST (from trainers.json factorySpecies): the
// per-species authored sets powering the "Use set" move-default dropdown.
const factoryByConst = new Map(); // CONST → [{moves:[names], abilitySlot}]
// Memoized legal-move sets per species CONST (levelup ∪ TM ∪ egg move NAMEs).
const legalMovesCache = new Map(); // CONST → Set<move NAME>

// Usage tiers (fetched at runtime; graceful "unranked" fallback when missing).
const usage = { loaded: false, lines: {} };

let activeTab = "pokedex";

// Header Undo: every committed edit pushes {tab, label, restore} via pushUndo(); Undo
// steps back through the active pillar's entries. `committed` is the last settled
// egg-move snapshot (the free-text slots commit on change, not per keystroke).
const undoStack = [];
let committed = {};

// ---- Pokedex Editor (Learnsets / TMs / Abilities) --------------------------
// Rich catalogs (loaded from editor/data/*.json; keyed by numeric speciesId,
// which is SPECIES[i].id). Move/ability metadata powers the palettes + search.
let MOVES_RICH = []; // [{id, name, type, category, power, accuracy, pp}]
let ABILS_RICH = []; // [{id, name, description}]
// The Pokedex Editor's species universe = ALL registered species (evolutions +
// forms too), NOT just the starter pool in SPECIES, so any evolution is editable.
let POKEDEX_SPECIES = []; // [{const, name, slug, id, dex}]
// Recently-added megas/partners share a base species ID. They are separate
// Custom Trainer choices carrying an exact formIndex, not Pokedex override keys.
let TRAINER_SPECIES_FORMS = []; // [{const, baseConst, name, slug, id, formIndex, abilities}]
let EVOS = {}; // speciesId → { to: number[], from: number[] }
const moveById = new Map(); // moveId → rich move
const abilById = new Map(); // abilityId → rich ability
const abilIdByNormalizedName = new Map(); // lowercase display name → abilityId
let BASE_MOVES_LIST = null;
let BASE_MOVES_RICH = null;

function customMoveConstKey(slug) {
  return `ER_CUSTOM_MOVE_${String(slug || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")}`;
}

/**
 * Sync live Move Studio catalog (`er-custom-moves.json` + unsaved drafts) into
 * MOVES, MOVE_SET, MOVES_RICH, and moveById so brand-new & same-name custom moves
 * (e.g. custom Sunstrike #7001 alongside stock Sunstrike #5164) are immediately
 * selectable across Egg Moves, Learnsets, TMs, Trainers, and Add a Mon without colliding.
 */
function syncCustomMovesToEditor(catalog) {
  if (!BASE_MOVES_LIST) {
    BASE_MOVES_LIST = MOVES.filter(k => !String(k).startsWith("ER_CUSTOM_MOVE_"));
  }
  if (!BASE_MOVES_RICH) {
    BASE_MOVES_RICH = MOVES_RICH.filter(m => !(m.id >= 7000 && m.id <= 7999)).map(m => ({ ...m }));
  }
  const nextRich = BASE_MOVES_RICH.map(m => ({ ...m }));
  const nextRichById = new Map(nextRich.map(m => [m.id, m]));
  const nextMoves = [...BASE_MOVES_LIST];
  const nextMoveSet = new Set(nextMoves);

  for (const [slug, bp] of Object.entries(catalog || {})) {
    if (!bp || typeof bp !== "object" || typeof bp.id !== "number") {
      continue;
    }
    const name = String(bp.name || slug).trim() || slug;
    const type = String(bp.type || "NORMAL").toUpperCase();
    const category = String(bp.category || "PHYSICAL").toUpperCase();
    const power = typeof bp.power === "number" ? bp.power : -1;
    const accuracy = typeof bp.accuracy === "number" ? bp.accuracy : 100;
    const pp = typeof bp.pp === "number" ? bp.pp : 10;
    const description = String(bp.description || "").trim();

    if (bp.mode === "override") {
      const targetId = typeof bp.overrideMoveId === "number" ? bp.overrideMoveId : bp.id;
      const existing = nextRichById.get(targetId);
      if (existing) {
        existing.name = name;
        existing.type = type;
        existing.category = category;
        existing.power = power;
        existing.accuracy = accuracy;
        existing.pp = pp;
        if (description) {
          existing.description = description;
        }
        existing.isPatched = true;
      }
      continue;
    }

    const constKey = customMoveConstKey(slug);
    const entry = {
      id: bp.id,
      name,
      type,
      category,
      power,
      accuracy,
      pp,
      description,
      isCustom: true,
      customSlug: slug,
      constKey,
    };
    const existing = nextRichById.get(bp.id);
    if (existing) {
      Object.assign(existing, entry);
    } else {
      nextRich.push(entry);
      nextRichById.set(bp.id, entry);
    }
    if (!nextMoveSet.has(constKey)) {
      nextMoves.push(constKey);
      nextMoveSet.add(constKey);
    }
  }

  MOVES = nextMoves;
  MOVE_SET.clear();
  for (const k of nextMoves) {
    MOVE_SET.add(k);
  }
  MOVES_RICH = nextRich;
  moveById.clear();
  for (const m of MOVES_RICH) {
    moveById.set(m.id, m);
  }
  if (typeof moveByConstCache !== "undefined") {
    moveByConstCache = null;
  }
  if (typeof hubMoveCatalogCache !== "undefined") {
    hubMoveCatalogCache = null;
  }
  fxMoveCache = null;
}

const studioAbilityIds = new Set();
function syncStudioAbilityCatalog(entries) {
  for (const id of studioAbilityIds) {
    abilById.delete(id);
  }
  studioAbilityIds.clear();
  for (const ability of entries || []) {
    abilById.set(ability.id, ability);
    studioAbilityIds.add(ability.id);
  }
  abilIdByNormalizedName.clear();
  for (const ability of abilById.values()) {
    abilIdByNormalizedName.set(ability.name.trim().toLowerCase(), ability.id);
  }
}
function fullAbilityCatalog() {
  return window.erAbilityStudio?.getAbilityCatalog?.() || ABILS_RICH;
}
const RECENT_CUSTOM_ABILITIES_KEY = "er-editor:recent-custom-abilities:v1";
const RECENT_CUSTOM_ABILITIES_TTL_MS = 10 * 60 * 1000;
function rememberSavedCustomAbilities(delta) {
  if (!delta || typeof delta !== "object") {
    return;
  }
  try {
    const now = Date.now();
    const raw = JSON.parse(localStorage.getItem(RECENT_CUSTOM_ABILITIES_KEY) || "{}");
    const next = {};
    for (const [k, rec] of Object.entries(raw)) {
      if (rec && typeof rec === "object" && now - (rec.at || 0) < RECENT_CUSTOM_ABILITIES_TTL_MS) {
        next[k] = rec;
      }
    }
    for (const [k, val] of Object.entries(delta)) {
      next[k] = { at: now, value: val };
    }
    localStorage.setItem(RECENT_CUSTOM_ABILITIES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}
function mergeRecentCustomAbilities(live) {
  const merged = live && typeof live === "object" ? { ...live } : {};
  try {
    const now = Date.now();
    const raw = JSON.parse(localStorage.getItem(RECENT_CUSTOM_ABILITIES_KEY) || "{}");
    let changed = false;
    for (const [k, rec] of Object.entries(raw)) {
      if (!rec || typeof rec !== "object" || now - (rec.at || 0) >= RECENT_CUSTOM_ABILITIES_TTL_MS) {
        delete raw[k];
        changed = true;
        continue;
      }
      if (rec.value === null) {
        delete merged[k];
      } else if (rec.value && typeof rec.value === "object" && !merged[k]) {
        merged[k] = rec.value;
      }
    }
    if (changed) {
      localStorage.setItem(RECENT_CUSTOM_ABILITIES_KEY, JSON.stringify(raw));
    }
  } catch {
    // ignore storage errors
  }
  return merged;
}
// Custom Trainers: sprite-bearing trainer classes (from trainer-classes.json),
// with a NAME→entry lookup for the sprite preview. Falls back to the static
// TRAINER_CLASS_OPTIONS list if the generated file is missing.
let TRAINER_CLASSES = []; // [{name, sprite, genders}]
const trainerClassByName = new Map(); // TrainerType NAME → {name, sprite, genders}
// Shiny Lab effect registry (editor/data/shiny-effects.json): the per-category
// effect option lists for the per-mon shiny-effect picker. Each entry is
// {id, label, accent}; id→entry lookups power the picker + preview swatch.
let SHINY_EFFECTS = { palette: [], surface: [], around: [] };
const shinyEffectById = new Map(); // effect id → {id, label, accent, category}
// Ghost Trainer FX aura catalog (editor/data/trainer-fx.json): the per-trainer
// SPRITE effect picker options. Each entry is {id, label, accent}; the id is a
// ghost aura id (validated in-game via isKnownTrainerAuraId → trainer.erGhostAura).
let TRAINER_FX = [];
const trainerFxById = new Map(); // aura id → {id, label, accent}
// Cache of fetched TexturePacker atlas jsons (CDN url → parsed json | null on fail).
const trainerAtlasCache = new Map();
// In-flight atlas fetches (CDN url → Promise), so N cards/cells sharing a class
// fire ONE fetch, not N concurrent ones (caps concurrency on the trainer list).
const trainerAtlasInflight = new Map();
// Animated Pokemon art can be a tall multi-frame TexturePacker sheet. Cache the
// atlas metadata so previews crop one frame instead of shrinking the whole sheet.
const pokemonAtlasCache = new Map();
const pokemonAtlasInflight = new Map();
// Edit state keyed by species CONST (joined to data via SPECIES[i].id), so the
// committed override JSON is human-readable and consistent with the other tabs.
const learn = { current: {}, baseline: {} }; // const → [[level, moveId], ...]
const tms = { current: {}, baseline: {} }; // const → [moveId, ...]
const abil = { current: {}, baseline: {} }; // const → {ability1, ability2, hidden}
// Shared UI state across the three Pokedex tabs.
let pdSelected = null; // selected species const
const palSort = "name"; // move-palette sort: name | type | power
let palQuery = ""; // move-palette search text (preserved across re-renders)
let newMoveLevel = 1; // level assigned to moves added to a learnset
// Ability/innate slots: 3 ability slots + 3 ER "innate" (passive) slots.
const EMPTY_ABIL = { ability1: 0, ability2: 0, hidden: 0, innates: [0, 0, 0] };
/** Read one slot's ability id from an abilities entry (scalar field or innate index). */
function getAbilSlot(cur, slot) {
  return slot.startsWith("innate") ? (cur.innates || [])[Number(slot.slice(6))] || 0 : cur[slot] || 0;
}
/** Write one slot's ability id into an abilities entry (returns a new entry). */
function setAbilSlot(cur, slot, id) {
  const next = { ...cur, innates: (cur.innates || [0, 0, 0]).slice() };
  if (slot.startsWith("innate")) {
    next.innates[Number(slot.slice(6))] = id;
  } else {
    next[slot] = id;
  }
  return next;
}
const POKEDEX_TABS = new Set(["pokedex", "learnsets", "tms", "abilities"]);

const $ = sel => document.querySelector(sel);
const statusEl = $("#status");
const saveBtn = $("#save");
const deployBtn = $("#deploy");
const undoBtn = $("#undo");
const ERR = "#c0392b";
const communityMode = window.communityEditorMode;

communityMode?.init();

const prettify = name =>
  name
    .toLowerCase()
    .split("_")
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

// The status line is a toast (#status, docked bottom-right, clear of the sub-bar's controls and
// lifted over sticky save bars): progress ("…") and errors stay until replaced or clicked; plain notices
// fade after 2.5s, successes after 4s (--bf-toast-life draws that countdown as a hairline).
let statusTimer = 0;
function setStatus(msg, color) {
  const tone = color === ERR ? "error" : color === "var(--ok)" ? "ok" : /(…|\.\.\.)$/.test(msg) ? "busy" : "info";
  statusEl.textContent = msg;
  statusEl.dataset.tone = tone;
  statusEl.classList.add("is-on");
  clearTimeout(statusTimer);
  if (tone === "info" || tone === "ok") {
    const life = tone === "ok" ? 4000 : 2500;
    statusEl.style.setProperty("--bf-toast-life", `${life}ms`);
    statusTimer = setTimeout(clearStatus, life);
  }
}

function clearStatus() {
  clearTimeout(statusTimer);
  statusEl.classList.remove("is-on");
}

// ---- Usage tiers -------------------------------------------------------------
// Band thresholds mirror src/data/elite-redux/er-usage-tiers.ts: a line is OU
// when its usage fails the UU gate (>= 2.25%), and so on down. The species'
// EGG tier also gates the floor (Legendary lines can never drop below OU etc.),
// matching the in-game challenge legality.
const BANDS = ["OU", "UU", "RU", "PU", "NU"];

function usageBandIndex(pct) {
  if (pct >= 2.25) {
    return 0; // OU
  }
  if (pct >= 1) {
    return 1; // UU
  }
  if (pct >= 0.5) {
    return 2; // RU
  }
  if (pct >= 0.25) {
    return 3; // PU
  }
  return 4; // NU
}

function eggBandIndex(eggTier) {
  // LEGENDARY → OU floor, EPIC → UU, RARE → RU, COMMON/none → no floor.
  if (eggTier === 3) {
    return 0;
  }
  if (eggTier === 2) {
    return 1;
  }
  if (eggTier === 1) {
    return 2;
  }
  return 4;
}

/** Effective tier badge for a species, or null when usage data is unavailable. */
function usageTierOf(s) {
  if (!usage.loaded) {
    return null;
  }
  const pct = usage.lines[s.id]?.usagePct ?? 0;
  const effective = Math.min(usageBandIndex(pct), eggBandIndex(currentEggTierOf(s)));
  return BANDS[effective];
}

function usagePctOf(s) {
  return usage.lines[s.id]?.usagePct ?? 0;
}

function currentEggTierOf(s) {
  const cur = sp.current[s.const];
  const raw = cur && cur.eggTier !== undefined && cur.eggTier !== null && cur.eggTier !== "" ? cur.eggTier : s.eggTier;
  return raw === undefined || raw === null || raw === "" ? null : Number(raw);
}

// ---- Dirty tracking ----------------------------------------------------------
const jsonEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Slot-level diff for species abilities — shared by dirtyCounts() and buildDeltas() so they never drift. */
function speciesAbilityDeltaEntry(curRaw, baseRaw) {
  if (jsonEq(curRaw, baseRaw)) {
    return null;
  }
  const cur = curRaw || {};
  const base = baseRaw || {};
  const entry = {};
  const ids = [];
  for (const slot of ["ability1", "ability2", "hidden"]) {
    const curVal = Number(cur[slot]) || 0;
    if (curVal !== (Number(base[slot]) || 0)) {
      entry[slot] = curVal;
      ids.push(curVal);
    }
  }
  const curInn = (cur.innates || [0, 0, 0]).map(id => Number(id) || 0);
  const baseInn = (base.innates || [0, 0, 0]).map(id => Number(id) || 0);
  if (!jsonEq(curInn, baseInn)) {
    entry.innates = [curInn[0] || 0, curInn[1] || 0, curInn[2] || 0];
    ids.push(...entry.innates);
  }
  return Object.keys(entry).length > 0 ? { entry, ids } : null;
}

/** Active display name for a species (respects live/unsaved species-tuning rename). */
function currentSpeciesName(s) {
  if (!s) {
    return "";
  }
  const raw = sp.current[s.const]?.name;
  return typeof raw === "string" ? raw : s.name || "";
}

/** One species' tuning edits by delta part, shared by dirtyCounts() and buildDeltas(). */
function speciesTuningEdits(s, isStarter) {
  const cur = sp.current[s.const];
  const base = sp.baseline[s.const];
  const out = { starter: {}, starterError: "", baseStats: null, types: null, name: undefined, nameError: "" };
  if (jsonEq(cur, base)) {
    return out;
  }
  if (isStarter && cur && base) {
    if (cur.eggTier !== base.eggTier && s.eggTier !== null) {
      out.starter.eggTier = Number(cur.eggTier);
    }
    if (cur.cost !== base.cost) {
      if (typeof cur.cost === "number" && cur.cost >= 1 && cur.cost <= 50) {
        out.starter.cost = cur.cost;
      } else {
        out.starter = {};
        out.starterError = "cost must be 1-50";
      }
    }
  }
  if (cur?.baseStats && !jsonEq(cur.baseStats, base?.baseStats)) {
    out.baseStats = cur.baseStats;
  }
  if (cur?.types && !jsonEq(cur.types, base?.types)) {
    out.types = cur.types;
  }
  if (typeof cur?.name === "string" && cur.name !== base?.name) {
    const trimmed = cur.name.trim();
    if (trimmed.length === 0 || trimmed.length > 40 || [...trimmed].some(ch => ch.charCodeAt(0) < 32)) {
      out.nameError = "name must be 1-40 printable characters";
    } else if (trimmed !== (base?.name ?? s.name)) {
      out.name = trimmed === s.name ? null : trimmed;
    }
  }
  return out;
}

function isSpeciesTuningDirty(s, isStarter) {
  const edits = speciesTuningEdits(s, isStarter);
  return Boolean(
    Object.keys(edits.starter).length > 0
      || edits.starterError
      || edits.baseStats
      || edits.types
      || edits.name !== undefined
      || edits.nameError,
  );
}

/** One item's tuning entry (tier/weight/maxStack only) or why it cannot be saved. */
function itemTuningEntry(it) {
  const cur = item.current[it.key];
  const base = item.baseline[it.key];
  const entry = {};
  if (!cur || !base || jsonEq(cur, base)) {
    return { entry, error: "" };
  }
  if (cur.tier !== base.tier) {
    entry.tier = cur.tier;
  }
  if (cur.weight !== base.weight) {
    if (cur.weight === "" && it.weight === null) {
      entry.weight = null; // back to the dynamic weight
    } else if (typeof cur.weight === "number" && cur.weight >= 0 && cur.weight <= 1000) {
      entry.weight = cur.weight;
    } else {
      return { entry: {}, error: "weight must be 0-1000" };
    }
  }
  if (cur.maxStack !== base.maxStack && cur.maxStack !== undefined) {
    if (Number.isInteger(cur.maxStack) && cur.maxStack >= 1 && cur.maxStack <= 99) {
      entry.maxStack = cur.maxStack;
    } else {
      return { entry: {}, error: "max stack must be 1-99" };
    }
  }
  return { entry, error: "" };
}

function isItemTuningDirty(it) {
  const { entry, error } = itemTuningEntry(it);
  return Boolean(error) || Object.keys(entry).length > 0;
}

function normalizedCtrConfig() {
  return {
    windowSize: normalizeCtrWindowSize(ctrConfig.current.windowSize),
    windowChancePct: normalizeCtrWindowChance(ctrConfig.current.windowChancePct),
  };
}

function dirtyCounts() {
  let eggN = 0;
  let spN = 0;
  let itemN = 0;
  let trN = 0;
  let lsN = 0;
  let tmN = 0;
  let abN = 0;
  const starterByConstForDirty = new Map(SPECIES.map(s => [s.const, s]));
  for (const s of SPECIES) {
    if (!jsonEq(egg.current[s.const] || [], egg.baseline[s.const] || [])) {
      eggN++;
    }
    if (isSpeciesTuningDirty(s, true)) {
      spN++;
    }
  }
  // Learnsets / TMs / abilities / baseStats span the FULL Pokedex universe (evolutions & Megas too).
  for (const s of POKEDEX_SPECIES) {
    if (!starterByConstForDirty.has(s.const) && isSpeciesTuningDirty(s, false)) {
      spN++;
    }
    if (!jsonEq(learn.current[s.const], learn.baseline[s.const])) {
      lsN++;
    }
    if (!jsonEq(tms.current[s.const], tms.baseline[s.const])) {
      tmN++;
    }
    if (speciesAbilityDeltaEntry(abil.current[s.const], abil.baseline[s.const])) {
      abN++;
    }
  }
  for (const it of ITEMS) {
    if (isItemTuningDirty(it)) {
      itemN++;
    }
  }
  if (tr.current && !jsonEq(tr.current.freq, tr.baseline.freq)) {
    trN++;
  }
  if (tr.current && !jsonEq(tr.current.excluded, tr.baseline.excluded)) {
    trN++;
  }
  for (const s of FACTORY_SPECIES) {
    if (!jsonEq(trSets.current[s.const], trSets.baseline[s.const])) {
      trN++;
    }
  }
  let balN = 0;
  for (const knob of KNOBS) {
    if (!jsonEq(bal.current[knob.key], bal.baseline[knob.key])) {
      balN++;
    }
  }
  let ctrN = 0;
  for (const key of new Set([...Object.keys(ctr.current), ...Object.keys(ctr.baseline)])) {
    if (!jsonEq(ctr.current[key] ?? null, ctr.baseline[key] ?? null)) {
      ctrN++;
    }
  }
  // The global spawn-density config counts toward the Custom Trainers tab dot.
  if (!jsonEq(normalizedCtrConfig(), ctrConfig.baseline)) {
    ctrN++;
  }
  const studioN = window.erAbilityStudio?.available?.() ? window.erAbilityStudio.dirtyCount() : 0;
  const itemStudioN = window.erItemStudio?.dirtyCount?.() || 0;
  const encounterStudioN = window.erEncounterStudio?.dirtyCount?.() || 0;
  const moveStudioN = window.erMoveStudio?.dirtyCount?.() || 0;
  const conditionStudioN = window.erConditionStudio?.dirtyCount?.() || 0;
  const biomeStudioN = window.erBiomeStudio?.dirtyCount?.() || 0;
  const timelineStudioN = window.erTimelineStudio?.dirtyCount?.() || 0;
  return {
    eggN,
    spN,
    itemN,
    itemStudioN,
    encounterStudioN,
    moveStudioN,
    conditionStudioN,
    biomeStudioN,
    timelineStudioN,
    trN,
    balN,
    lsN,
    tmN,
    abN,
    studioN,
    ctrN,
    total:
      eggN
      + spN
      + itemN
      + itemStudioN
      + encounterStudioN
      + moveStudioN
      + conditionStudioN
      + biomeStudioN
      + timelineStudioN
      + trN
      + balN
      + lsN
      + tmN
      + abN
      + studioN
      + ctrN,
  };
}

// Balance knobs, trainer frequency and the custom-trainer spawn window feed the Mode & Run
// Timeline's projections. Every edit path ends in refreshChrome, so diffing their signature
// there keeps the Timeline live without hooking each tab's handlers; the Timeline's own writes
// through erAppBridge record the new signature first so they never echo back as a re-render.
let timelineCrossSig = "";
let timelineStudioReady = false;
function timelineCrossStudioSig() {
  return JSON.stringify([bal.current, tr.current?.freq || null, ctrConfig.current]);
}
function syncTimelineCrossStudio() {
  const sig = timelineCrossStudioSig();
  if (sig === timelineCrossSig) {
    return;
  }
  timelineCrossSig = sig;
  if (timelineStudioReady) {
    window.erTimelineStudio?.refreshCrossStudio?.();
  }
}

// The counts behind the Save label; pillar sub-bars reuse them instead of re-diffing every
// store on each render (every edit path calls refreshChrome, as the Save label requires).
let chromeDirtyCounts = null;

function refreshChrome() {
  chromeDirtyCounts = dirtyCounts();
  syncTimelineCrossStudio();
  const {
    eggN,
    spN,
    itemN,
    itemStudioN,
    encounterStudioN,
    moveStudioN,
    conditionStudioN,
    biomeStudioN,
    timelineStudioN,
    trN,
    balN,
    lsN,
    tmN,
    abN,
    studioN,
    ctrN,
    total: localTotal,
  } = chromeDirtyCounts;
  const stagedTotal = communityMode?.enabled ? 0 : window.communitySuggestions?.stagedCount?.() || 0;
  const total = localTotal + stagedTotal;
  // Issues that block a save (out-of-range fields, inverted boss gates, unknown moves…):
  // Save turns ruby, names them, and a click jumps to the first invalid field.
  const issues = total > 0 && !communityMode?.enabled ? buildDeltas().bad : [];
  const invalidN = communityMode?.enabled
    ? 0
    : (typeof itemsInvalidCount === "function" ? itemsInvalidCount() : 0)
      + (typeof balInvalidCount === "function" ? balInvalidCount() : 0);
  const issueN = Math.max(issues.length, invalidN);
  saveBtn.textContent = communityMode?.enabled
    ? `Make suggestion${total > 0 ? ` (${total} change${total === 1 ? "" : "s"})` : ""}`
    : issueN > 0
      ? `${issueN} issue${issueN === 1 ? "" : "s"} to fix`
      : total > 0
        ? `Save ${total} change${total === 1 ? "" : "s"}`
        : "All saved";
  saveBtn.disabled = total === 0 && issueN === 0;
  if (issueN > 0) {
    saveBtn.setAttribute("aria-invalid", "true");
  } else {
    saveBtn.removeAttribute("aria-invalid");
  }
  const unsavedByPillar = [
    ["pokedex", eggN + spN + lsN + tmN],
    ["abilities", abN + studioN],
    ["itemstudio", itemStudioN],
    ["encounters", encounterStudioN],
    ["movestudio", moveStudioN],
    ["conditions", conditionStudioN],
    ["worldstudio", biomeStudioN],
    ["timeline", timelineStudioN],
    ["items", itemN],
    ["trainers", trN + ctrN],
    ["game", balN],
  ].filter(([, n]) => n > 0);
  if (issueN > 0) {
    saveBtn.dataset.tip =
      issues.length > 0
        ? `Fix before saving: ${issues
            .slice(0, 3)
            .map(s => s.replace(/\.$/, ""))
            .join("; ")}${issues.length > 3 ? ` (+${issues.length - 3} more)` : ""}. Click to jump to the first one.`
        : `Fix ${issueN} invalid field${issueN === 1 ? "" : "s"} before saving (outlined in red). Click to jump to the first one.`;
  } else if (unsavedByPillar.length > 0) {
    saveBtn.dataset.tip = `Unsaved: ${unsavedByPillar.map(([p, n]) => `${PILLAR_TITLES[p]} ${n}`).join(" · ")}${stagedTotal > 0 ? ` · ${stagedTotal} approved suggestion${stagedTotal === 1 ? "" : "s"}` : ""}.`;
  } else {
    delete saveBtn.dataset.tip;
  }
  const dots = {
    eggmoves: eggN,
    species: spN,
    items: itemN,
    itemstudio: itemStudioN,
    encounters: encounterStudioN,
    movestudio: moveStudioN,
    conditions: conditionStudioN,
    worldstudio: biomeStudioN,
    timeline: timelineStudioN,
    trainers: trN,
    customtrainers: ctrN,
    game: balN,
    learnsets: lsN,
    tms: tmN,
    abilities: abN + studioN,
  };
  const pillarDots = {
    pokedex: eggN + spN + lsN + tmN,
    abilities: abN + studioN,
    itemstudio: itemStudioN,
    encounters: encounterStudioN,
    movestudio: moveStudioN,
    conditions: conditionStudioN,
    worldstudio: biomeStudioN,
    timeline: timelineStudioN,
    items: itemN,
    trainers: trN + ctrN,
    game: balN,
  };
  document.querySelectorAll("nav.tabs button").forEach(b => {
    if (b.dataset.tab === "suggestions" || b.id === "rail-toggle") {
      return;
    }
    if (b.classList.contains("pillar-btn")) {
      const n = pillarDots[b.dataset.tab] || 0;
      let dotEl = b.querySelector(".pillar-dirty-dot");
      if (n > 0) {
        if (!dotEl) {
          dotEl = document.createElement("span");
          dotEl.className = "pillar-dirty-dot";
          dotEl.setAttribute("role", "img");
          dotEl.setAttribute("aria-label", "Unsaved changes");
          b.appendChild(dotEl);
        }
        dotEl.dataset.tip = `${n} unsaved change${n === 1 ? "" : "s"} in ${PILLAR_TITLES[b.dataset.tab]}`;
      } else if (dotEl) {
        dotEl.remove();
      }
      return;
    }
    if (!b.dataset.tabLabel) {
      b.dataset.tabLabel = b.textContent.replace(/\s*●$/, "").trim();
    }
    const n = dots[b.dataset.tab];
    b.innerHTML = n > 0 ? `${esc(b.dataset.tabLabel)}<span class="dot">●</span>` : esc(b.dataset.tabLabel);
  });
  // The sub-bar was rendered from the counts of the previous refresh: patch its pips from these.
  const subDots = { ...dots, pokedex: pillarDots.pokedex };
  document.querySelectorAll("#content .pillar-subbar :is([data-sub-tab], [data-sub-title])").forEach(b => {
    const n = subDots[b.dataset.subTab || b.dataset.subTitle] || 0;
    let dotEl = b.querySelector(".sub-dot");
    if (n > 0) {
      if (!dotEl) {
        dotEl = document.createElement("span");
        dotEl.className = "sub-dot";
        dotEl.setAttribute("role", "img");
        dotEl.setAttribute("aria-label", "Unsaved changes");
        b.appendChild(dotEl);
      }
      dotEl.dataset.tip = `${n} unsaved change${n === 1 ? "" : "s"}`;
    } else {
      dotEl?.remove();
    }
  });
  syncPillarChrome();
}

// ---- Sorting / filtering -----------------------------------------------------
function sortedSpecies() {
  const mode = $("#sort").value;
  const list = [...SPECIES];
  if (mode === "dex") {
    list.sort((a, b) => (a.dex ?? 99999) - (b.dex ?? 99999) || a.name.localeCompare(b.name));
  } else if (mode === "usage") {
    list.sort((a, b) => {
      const ta = usageTierOf(a);
      const tb = usageTierOf(b);
      if (ta === null || tb === null) {
        return a.name.localeCompare(b.name);
      }
      return BANDS.indexOf(ta) - BANDS.indexOf(tb) || usagePctOf(b) - usagePctOf(a) || a.name.localeCompare(b.name);
    });
  } else {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }
  const f = ($("#search").value || "").trim().toLowerCase();
  return f ? list.filter(s => s.name.toLowerCase().includes(f) || s.const.toLowerCase().includes(f)) : list;
}

// ---- Pokédex bulk modes (Bulk Egg Moves / Bulk Tier & Cost) -------------------
// Both share one sticky toolbar (search mirrored into the header #search, usage-band
// chips, status chips, live counts) and dense ledger rows. Rows keep `.card` +
// `data-card` so the shared input handlers and suggestion badges keep working;
// filtering hides rows in place so edits and focus survive.
const pbkFilter = { band: "all", status: "all" };
const PBK_CAT = { PHYSICAL: "Phys", SPECIAL: "Spec", STATUS: "Status" };

function pbkDex(s) {
  return s.dex === null || s.dex === undefined ? "—" : `#${String(s.dex).padStart(3, "0")}`;
}

function pbkSetInvalid(el, bad) {
  if (bad) {
    el?.setAttribute("aria-invalid", "true");
  } else {
    el?.removeAttribute("aria-invalid");
  }
}

function pbkBandHtml(s) {
  const band = usageTierOf(s);
  return band === null
    ? '<span class="pbk-band" data-band="none" data-tip="Usage tiers load from the nightly usage file; none is available right now.">—</span>'
    : `<span class="pbk-band" data-band="${band}" data-tip="${esc(`Usage tier ${band}: ${usagePctOf(s).toFixed(2)}% of recent runs (the egg tier sets the floor).`)}">${band}</span>`;
}

function pbkSpriteHtml(s) {
  return `<span class="pbk-spr">${hubSprImg(s, 40)}</span>`;
}

function pbkIdHtml(s) {
  const dex =
    s.dex === null || s.dex === undefined
      ? '<span class="pbk-dex is-custom">Custom</span>'
      : `<span class="pbk-dex">${pbkDex(s)}</span>`;
  return `<div class="pbk-id"><div class="name">${esc(s.name)}${hubFormHtml(s, "pbk-form")}</div><div class="pbk-meta">${dex}${pbkBandHtml(s)}</div></div>`;
}

function pbkRevertHtml(s) {
  return `<button type="button" class="pbk-revert" data-pbk-revert="${s.const}" tabindex="-1" aria-label="Revert ${esc(s.name)}" data-tip="Revert this row to the last saved value">↺</button>`;
}

/** Face shown over an egg-move input when it is not focused: pretty name, type, category, power. */
function pbkMoveFaceHtml(val) {
  if (!val) {
    return '<span class="pbk-mv-name">Empty slot</span>';
  }
  if (!MOVE_SET.has(val)) {
    return `<span class="pbk-mv-name">${esc(val)}</span><span class="pbk-mv-meta">Unknown</span>`;
  }
  const info = moveInfoByConst(val);
  const cat = PBK_CAT[info?.category] || "";
  const power = info?.power > 0 ? String(info.power) : "—";
  return `<span class="pbk-mv-name">${info?.isCustom ? "✦ " : ""}${esc(info?.name || prettify(val))}</span><span class="pbk-mv-meta"><span class="pbk-mv-cat" data-cat="${esc(cat)}">${esc(cat)}</span><span class="pbk-mv-bp">${esc(power)}</span></span>`;
}

function pbkMoveState(val) {
  if (!val) {
    return { state: "empty", type: "", tipTitle: "", tip: "" };
  }
  if (!MOVE_SET.has(val)) {
    return {
      state: "bad",
      type: "",
      tipTitle: "Unknown move",
      tip: `${val} is not a move in this build. Pick one from the list or clear the slot.`,
    };
  }
  const info = moveInfoByConst(val);
  const type = (info?.type || "NORMAL").toLowerCase();
  const bits = [
    prettify(info?.type || "NORMAL"),
    prettify(info?.category || "STATUS"),
    info?.power > 0 ? `${info.power} BP` : null,
    info?.accuracy > 0 ? `${info.accuracy}% acc` : "never misses",
    info?.pp ? `${info.pp} PP` : null,
  ].filter(Boolean);
  const desc = moveDescFor(val, info?.name);
  return {
    state: "ok",
    type,
    tipTitle: info?.name || prettify(val),
    tip: `${bits.join(" · ")}${desc ? ` — ${desc}` : ""}`,
  };
}

function pbkSlotHtml(s, i) {
  const val = (egg.current[s.const] || [])[i] || "";
  const base = (egg.baseline[s.const] || [])[i] || "";
  const st = pbkMoveState(val);
  const name = val ? moveInfoByConst(val)?.name || val : "";
  return `<div class="pbk-slot${i === 3 ? " is-rare" : ""}" data-state="${st.state}"${val === base ? "" : " data-dirty"}${st.type ? ` style="--pbk-t: var(--bf-t-${st.type})"` : ""}${st.tip ? ` data-tip-title="${esc(st.tipTitle)}" data-tip="${esc(st.tip)}"` : ""}>
    <input class="pbk-slot-q" data-pick="move" data-current="${esc(val)}" data-const="${s.const}" data-slot="${i}" value="" placeholder="${name ? `${esc(name)} — type to replace` : "Search moves…"}" spellcheck="false" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="pbk-drop-${s.const}-${i}" aria-label="${esc(s.name)} egg move ${i + 1}${i === 3 ? " (rare)" : ""}${name ? `: ${esc(name)}` : ""}"${st.state === "bad" ? ' aria-invalid="true"' : ""} />
    <span class="pbk-face" aria-hidden="true">${i === 3 ? '<span class="pbk-rare" data-tip="Slot 4 is the rare egg move">★</span>' : ""}${pbkMoveFaceHtml(val)}</span>
    <div class="hub-move-drop" id="pbk-drop-${s.const}-${i}" role="listbox" aria-label="Matching moves"></div>
  </div>`;
}

/** Refresh one egg-move slot (face, type colour, tooltip, invalid + dirty markers) from its input. */
function pbkSyncSlot(input) {
  const slot = input.closest(".pbk-slot");
  if (!slot) {
    return;
  }
  const val = input.dataset.current || "";
  const base = (egg.baseline[input.dataset.const] || [])[Number(input.dataset.slot)] || "";
  const st = pbkMoveState(val);
  slot.dataset.state = st.state;
  slot.toggleAttribute("data-dirty", val !== base);
  if (st.type) {
    slot.style.setProperty("--pbk-t", `var(--bf-t-${st.type})`);
  } else {
    slot.style.removeProperty("--pbk-t");
  }
  if (st.tip) {
    slot.dataset.tipTitle = st.tipTitle;
    slot.dataset.tip = st.tip;
  } else {
    delete slot.dataset.tipTitle;
    delete slot.dataset.tip;
  }
  pbkSetInvalid(input, st.state === "bad");
  const name = val ? moveInfoByConst(val)?.name || val : "";
  input.placeholder = name ? `${name} — type to replace` : "Search moves…";
  const rare = slot.querySelector(".pbk-rare")?.outerHTML || "";
  slot.querySelector(".pbk-face").innerHTML = rare + pbkMoveFaceHtml(val);
}

function pbkEggStatus(s) {
  const moves = egg.current[s.const] || [];
  const dirty = !jsonEq(moves, egg.baseline[s.const] || []);
  const filled = moves.filter(Boolean);
  const bad = filled.some(m => !MOVE_SET.has(m));
  return { dirty, issue: bad || filled.length < 4 };
}

function pbkTierStatus(s) {
  const cur = sp.current[s.const];
  const dirty = !jsonEq(cur, sp.baseline[s.const]);
  const cost = cur?.cost;
  return { dirty, issue: cost === "" || !(Number(cost) >= 1 && Number(cost) <= 50) };
}

function pbkToolbarHtml(mode, list) {
  const statusOf = mode === "eggmoves" ? pbkEggStatus : pbkTierStatus;
  const bands = { all: list.length, none: 0 };
  let edited = 0;
  let issues = 0;
  for (const s of list) {
    const b = usageTierOf(s) || "none";
    bands[b] = (bands[b] || 0) + 1;
    const st = statusOf(s);
    edited += st.dirty ? 1 : 0;
    issues += st.issue ? 1 : 0;
  }
  const chip = (group, key, label, n, tip) =>
    `<button type="button" class="bf-chip pbk-chip" data-pbk-${group}="${key}" aria-pressed="${pbkFilter[group] === key}"${tip ? ` data-tip="${esc(tip)}"` : ""}>${label}<span class="bf-chip-n" data-pbk-n="${group}-${key}">${n}</span></button>`;
  const bandTips = {
    OU: "Overused: 2.25%+ of recent runs, or a Legendary egg",
    UU: "Underused: 1–2.25% of runs, or an Epic egg",
    RU: "Rarely used: 0.5–1% of runs, or a Rare egg",
    PU: "0.25–0.5% of recent runs",
    NU: "Under 0.25% of recent runs",
  };
  const issueLabel = mode === "eggmoves" ? "Needs attention" : "Invalid cost";
  const issueTip =
    mode === "eggmoves"
      ? "Species with an unknown move or fewer than 4 egg moves."
      : "Species whose starter cost is empty or outside 1–50.";
  const keys =
    mode === "eggmoves"
      ? "Click a slot and type to search moves (↑/↓ + Enter picks). Enter: next slot · Shift+Enter: previous · Esc: close. The header search filters species. Hover a move for its effect."
      : "Tab moves between controls. ←/→: egg tier · ↑/↓: cost · Enter: same field in the next row · Shift+Enter: previous row.";
  return `<div class="pbk-bar" role="group" aria-label="${mode === "eggmoves" ? "Egg move" : "Tier and cost"} filters">
    <div class="pbk-chips" role="group" aria-label="Usage tier">
      ${chip("band", "all", "All", bands.all)}
      ${BANDS.map(b => chip("band", b, `<span class="pbk-band-dot" data-band="${b}"></span>${b}`, bands[b] || 0, bandTips[b])).join("")}
    </div>
    <div class="pbk-chips" role="group" aria-label="Status">
      ${chip("status", "edited", '<span class="bf-dirty-dot"></span>Edited', edited, "Rows changed since the last save")}
      ${chip("status", "issues", `<span class="pbk-warn-dot"></span>${issueLabel}`, issues, issueTip)}
    </div>
    <div class="pbk-bar-meta"><span class="pbk-shown" aria-live="polite"></span><span class="pbk-keys" tabindex="0" role="note" aria-label="${esc(keys)}" data-tip-title="Keyboard" data-tip="${esc(keys)}">?</span></div>
  </div>`;
}

function pbkEmptyHtml() {
  return `<div class="pbk-empty" hidden>
    <img src="./assets/ui/nav-pokedex.webp" alt="" width="48" height="48" />
    <strong>No species match these filters</strong>
    <span class="pbk-empty-why"></span>
    <button type="button" class="bf-btn is-sm" data-pbk-clear>Clear filters</button>
  </div>`;
}

/** Hide rows that fail the chip filters; update counts + empty state. */
function pbkApplyFilter(root) {
  const wrap = root.querySelector(".pbk");
  if (!wrap) {
    return;
  }
  const mode = wrap.dataset.pbkMode;
  const statusOf = mode === "eggmoves" ? pbkEggStatus : pbkTierStatus;
  let shown = 0;
  let edited = 0;
  let issues = 0;
  const rows = wrap.querySelectorAll(".pbk-row");
  for (const row of rows) {
    const s = spByConst.get(row.dataset.card) || SPECIES.find(x => x.const === row.dataset.card);
    if (!s) {
      continue;
    }
    const st = statusOf(s);
    edited += st.dirty ? 1 : 0;
    issues += st.issue ? 1 : 0;
    row.classList.toggle("is-issue", st.issue);
    const band = usageTierOf(s) || "none";
    const ok =
      (pbkFilter.band === "all" || pbkFilter.band === band)
      && (pbkFilter.status === "all"
        || (pbkFilter.status === "edited" && st.dirty)
        || (pbkFilter.status === "issues" && st.issue));
    row.hidden = !ok;
    shown += ok ? 1 : 0;
  }
  const setN = (key, n) => {
    const el = wrap.querySelector(`[data-pbk-n="${key}"]`);
    if (el) {
      el.textContent = n;
    }
  };
  setN("status-edited", edited);
  setN("status-issues", issues);
  for (const el of wrap.querySelectorAll("[data-pbk-band]")) {
    el.setAttribute("aria-pressed", String(pbkFilter.band === el.dataset.pbkBand));
  }
  for (const el of wrap.querySelectorAll("[data-pbk-status]")) {
    el.setAttribute("aria-pressed", String(pbkFilter.status === el.dataset.pbkStatus));
  }
  const q = ($("#search").value || "").trim();
  const shownEl = wrap.querySelector(".pbk-shown");
  if (shownEl && shownEl.dataset.n !== String(shown)) {
    if (shownEl.dataset.n) {
      pbkReplay(shownEl, "is-pop");
    }
    shownEl.dataset.n = String(shown);
    shownEl.innerHTML = `<b>${shown.toLocaleString()}</b> of ${SPECIES.length.toLocaleString()} species`;
  }
  const empty = wrap.querySelector(".pbk-empty");
  if (empty) {
    empty.hidden = shown > 0;
    const why = [];
    if (q) {
      why.push(`name contains “${q}”`);
    }
    if (pbkFilter.band !== "all") {
      why.push(`usage tier ${pbkFilter.band}`);
    }
    if (pbkFilter.status !== "all") {
      why.push(pbkFilter.status === "edited" ? "edited rows only" : "rows that need attention");
    }
    empty.querySelector(".pbk-empty-why").textContent = why.length > 0 ? `Filtering by ${why.join(" · ")}.` : "";
  }
}

function pbkRowsHtml(mode, list) {
  return list.map(mode === "eggmoves" ? pbkEggRowHtml : pbkTierRowHtml).join("");
}

function pbkEggRowHtml(s) {
  const st = pbkEggStatus(s);
  return `<div class="card pbk-row${st.dirty ? " dirty" : ""}" data-card="${s.const}">
    ${pbkSpriteHtml(s)}${pbkIdHtml(s)}
    <div class="pbk-slots">${[0, 1, 2, 3].map(i => pbkSlotHtml(s, i)).join("")}</div>
    ${pbkRevertHtml(s)}
  </div>`;
}

function pbkTierRowHtml(s) {
  const cur = sp.current[s.const];
  const base = sp.baseline[s.const];
  const dirty = !jsonEq(cur, base);
  const tier = Number(cur.eggTier);
  const tiers =
    s.eggTier === null
      ? '<span class="pbk-nopool" data-tip="Battle-only or banned species: it never hatches from eggs, so it has no egg tier.">Not in egg pool</span>'
      : `<div class="pbk-tiers" role="radiogroup" aria-label="${esc(s.name)} egg tier">${EGG_TIER_NAMES.map(
          (n, i) =>
            `<label class="pbk-tier" data-tier="${i}"${Number(base.eggTier) === i && tier !== i ? " data-was" : ""} data-tip="${n} egg${Number(base.eggTier) === i && tier !== i ? " · last saved tier" : ""}"><input type="radio" class="sp-tier" name="pbk-tier-${s.const}" data-const="${s.const}" value="${i}"${tier === i ? " checked" : ""} /><img src="./assets/ui/egg-${n.toLowerCase()}.webp" alt="" width="16" height="16" /><span>${n}</span></label>`,
        ).join("")}</div>`;
  const costBad = cur.cost === "" || !(Number(cur.cost) >= 1 && Number(cur.cost) <= 50);
  const bst = spByConst.get(s.const)?.bst;
  const pct = usage.loaded ? usagePctOf(s) : null;
  return `<div class="card pbk-row${dirty ? " dirty" : ""}" data-card="${s.const}">
    ${pbkSpriteHtml(s)}${pbkIdHtml(s)}
    <span class="pbk-bst-cell">${bst ? `<b>${bst}</b><i style="--v: ${Math.min(1, bst / 720).toFixed(3)}"></i>` : "<b>—</b>"}</span>
    <span class="pbk-use-cell">${pct === null ? "—" : `${pct.toFixed(2)}%`}</span>
    ${tiers}
    <div class="pbk-cost${String(cur.cost) === String(base.cost) ? "" : " is-dirty"}" data-tip="Starter cost (1–50 points). Saved: ${esc(base.cost)}">
      <button type="button" class="pbk-step" data-pbk-step="-1" tabindex="-1" aria-label="Lower cost">−</button>
      <input type="number" class="sp-cost" data-const="${s.const}" min="1" max="50" step="1" value="${esc(cur.cost)}" aria-label="${esc(s.name)} starter cost"${costBad ? ' aria-invalid="true"' : ""} />
      <button type="button" class="pbk-step" data-pbk-step="1" tabindex="-1" aria-label="Raise cost">+</button>
    </div>
    ${pbkRevertHtml(s)}
  </div>`;
}

function renderPokedexBulk(root, mode) {
  const list = sortedSpecies();
  // Rows cascade in only when the mode is entered, not on the re-render each search keystroke triggers.
  const fresh = !root.querySelector(`.pbk[data-pbk-mode="${mode}"]`);
  if (fresh) {
    // Status chips mean different things per mode (needs attention vs invalid cost): never carry one over.
    pbkFilter.status = "all";
  }
  const cols =
    mode === "eggmoves"
      ? "<span></span><span>Species</span><span>Egg moves · slot 1–4</span>"
      : '<span></span><span>Species</span><span data-tip="Base stat total">BST</span><span data-tip="Share of recent runs that picked this line">Usage</span><span>Egg tier</span><span>Cost</span>';
  root.innerHTML = `${pillarSubbarHtml("pokedex")}<section class="pbk pbk-${mode === "eggmoves" ? "em" : "tc"}" data-pbk-mode="${mode}">
    ${pbkToolbarHtml(mode, list)}
    <div class="pbk-scroll"><div class="pbk-cols">${cols}</div><div id="grid" class="pbk-grid">${pbkRowsHtml(mode, list)}</div>${pbkEmptyHtml()}</div>
  </section>`;
  pbkApplyFilter(root);
  pbkWire(root.querySelector(".pbk"), mode);
  if (fresh) {
    root.querySelector(".pbk").classList.add("is-entering");
    pbkCascade(root.querySelector(".pbk"));
  }
}

/** Staggered rise of the first visible rows (mode entry, chip filter change); CSS caps the delay at 8 steps. */
function pbkCascade(wrap) {
  for (const row of wrap.querySelectorAll(".pbk-row.is-in")) {
    row.classList.remove("is-in");
  }
  void wrap.offsetWidth;
  [...wrap.querySelectorAll(".pbk-row:not([hidden])")].slice(0, 18).forEach((row, i) => {
    row.style.setProperty("--pbk-i", String(Math.min(i, 8)));
    row.classList.add("is-in");
  });
}

/** Restart a one-shot CSS animation class on an element (slot swap, staged row, cost bump, checklist tick).
 *  Convention: class `is-<name>` runs keyframes `pbk-<name>…` on the element or its pseudo-elements. */
function pbkReplay(el, cls) {
  if (!el) {
    return;
  }
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  const done = e => {
    if (e.target === el && e.animationName.startsWith(`pbk-${cls.slice(3)}`)) {
      el.classList.remove(cls);
      el.removeEventListener("animationend", done);
    }
  };
  el.addEventListener("animationend", done);
}

function renderEggMoves(root) {
  renderPokedexBulk(root, "eggmoves");
}

function renderSpecies(root) {
  renderPokedexBulk(root, "species");
}

/** Per-render listeners for the bulk modes (die with the markup on the next render). */
function pbkWire(wrap, mode) {
  if (!wrap) {
    return;
  }
  const root = wrap.parentElement;
  const grid = wrap.querySelector(".pbk-grid");
  wrap.addEventListener("click", e => {
    const band = e.target.closest("[data-pbk-band]");
    const status = e.target.closest("[data-pbk-status]");
    const opt = e.target.closest(".hub-move-opt");
    if (opt) {
      const input = opt.closest(".pbk-slot")?.querySelector(".pbk-slot-q");
      if (input && !opt.disabled) {
        pbkPickSlot(input, opt.dataset.hubPick, root);
      }
    } else if (band) {
      pbkFilter.band = band.dataset.pbkBand;
      pbkApplyFilter(root);
      pbkCascade(wrap);
    } else if (status) {
      pbkFilter.status = pbkFilter.status === status.dataset.pbkStatus ? "all" : status.dataset.pbkStatus;
      pbkApplyFilter(root);
      pbkCascade(wrap);
    } else if (e.target.closest("[data-pbk-clear]")) {
      pbkFilter.band = "all";
      pbkFilter.status = "all";
      if ($("#search").value) {
        $("#search").value = "";
        render();
        return;
      }
      pbkApplyFilter(root);
      pbkCascade(wrap);
    } else if (e.target.closest("[data-pbk-revert]")) {
      pbkRevertRow(root, e.target.closest("[data-pbk-revert]").dataset.pbkRevert, mode);
    } else if (e.target.closest("[data-pbk-step]")) {
      const btn = e.target.closest("[data-pbk-step]");
      const input = btn.parentElement.querySelector(".sp-cost");
      const next = Math.min(50, Math.max(1, (Number(input.value) || 0) + Number(btn.dataset.pbkStep)));
      input.value = String(next);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  // Keep focus in the slot search while an option is pressed.
  wrap.addEventListener("mousedown", e => {
    if (e.target.closest?.(".hub-move-drop")) {
      e.preventDefault();
    }
  });
  // Fires before the shared #content handler mutates state, so sync on the next frame.
  wrap.addEventListener("input", e => {
    const el = e.target;
    if (el.classList.contains("pbk-slot-q")) {
      el.closest(".pbk-slot")?.classList.remove("is-picked");
      hubOpenMoveDrop(el);
    } else if (el.classList.contains("sp-tier") || el.classList.contains("sp-cost")) {
      const row = el.closest(".pbk-row");
      const wasDirty = row.classList.contains("dirty");
      const prevCost = Number(sp.current[el.dataset.const]?.cost);
      requestAnimationFrame(() => {
        pbkSyncTierRow(row, root);
        if (!wasDirty && row.classList.contains("dirty")) {
          pbkReplay(row, "is-staged");
        }
        if (el.classList.contains("sp-cost") && el.value !== "" && Number(el.value) !== prevCost) {
          el.dataset.dir = Number(el.value) > prevCost ? "up" : "down";
          pbkReplay(el, "is-bump");
        }
      });
    }
  });
  wrap.addEventListener("animationend", e => {
    if (e.animationName === "pbk-row-in") {
      e.target.classList.remove("is-in");
    }
  });
  wrap.addEventListener("focusout", e => {
    const el = e.target;
    if (el.classList?.contains("pbk-slot-q")) {
      setTimeout(() => {
        if (el.isConnected && el !== document.activeElement) {
          hubCloseMoveDrop(el);
        }
      }, 150);
    }
  });
  wrap.addEventListener("keydown", e => {
    const el = e.target;
    if (el.classList.contains("pbk-slot-q")) {
      if (
        hubPickKeyDown(
          e,
          el,
          v => pbkPickSlot(el, v, root),
          () => hubCloseMoveDrop(el),
        )
      ) {
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        pbkFocusNext(grid, el, ".pbk-slot-q", e.shiftKey ? -1 : 1);
      } else if (e.key === "Escape") {
        el.blur();
      }
    } else if (el.classList.contains("sp-cost") && e.key === "Enter") {
      e.preventDefault();
      pbkFocusNext(grid, el, ".sp-cost", e.shiftKey ? -1 : 1);
    }
  });
}

/** Store a picked egg move (the shared picker) into one bulk slot and refresh that row in place. */
function pbkPickSlot(input, value, root) {
  const c = input.dataset.const;
  const arr = [0, 1, 2, 3].map(i => (egg.current[c] || [])[i] || "");
  arr[Number(input.dataset.slot)] = value;
  while (arr.length > 0 && !arr.at(-1)) {
    arr.pop();
  }
  egg.current[c] = arr;
  pushUndoIfChanged(c);
  input.dataset.current = value;
  hubCloseMoveDrop(input);
  pbkSyncSlot(input);
  const slot = input.closest(".pbk-slot");
  pbkReplay(slot, "is-swap");
  // Committed: the move chip shows even while the well keeps focus, until the next keystroke.
  input.value = "";
  slot.classList.add("is-picked");
  input.addEventListener("blur", () => slot.classList.remove("is-picked"), { once: true });
  pbkReplay(slot.querySelector(".pbk-face"), "is-swap");
  const row = input.closest(".card");
  const dirty = !jsonEq(egg.current[c], egg.baseline[c] || []);
  if (dirty && !row?.classList.contains("dirty")) {
    pbkReplay(row, "is-staged");
  }
  row?.classList.toggle("dirty", dirty);
  refreshChrome();
  pbkApplyFilter(root);
}

function pbkFocusNext(grid, el, selector, dir) {
  const all = [...grid.querySelectorAll(`.pbk-row:not([hidden]) ${selector}`)];
  const next = all[all.indexOf(el) + dir];
  if (next) {
    next.focus();
    next.select?.();
    next.scrollIntoView({ block: "nearest" });
  }
}

function pbkSyncTierRow(row, root) {
  if (!row) {
    return;
  }
  const c = row.dataset.card;
  const cur = sp.current[c];
  const base = sp.baseline[c];
  const costWrap = row.querySelector(".pbk-cost");
  const costInput = row.querySelector(".sp-cost");
  costInput.style.borderColor = "";
  const costBad = cur.cost === "" || !(Number(cur.cost) >= 1 && Number(cur.cost) <= 50);
  if (costBad && costInput.getAttribute("aria-invalid") !== "true") {
    pbkReplay(costInput.parentElement, "is-shake");
  }
  pbkSetInvalid(costInput, costBad);
  costWrap.classList.toggle("is-dirty", String(cur.cost) !== String(base.cost));
  for (const lab of row.querySelectorAll(".pbk-tier")) {
    const i = Number(lab.dataset.tier);
    const was = Number(base.eggTier) === i && Number(cur.eggTier) !== i;
    lab.toggleAttribute("data-was", was);
    lab.dataset.tip = `${EGG_TIER_NAMES[i]} egg${was ? " · last saved tier" : ""}`;
  }
  const s = spByConst.get(c);
  const band = s ? usageTierOf(s) : null;
  const bandEl = row.querySelector(".pbk-band");
  if (s && band && bandEl && bandEl.dataset.band !== band) {
    bandEl.outerHTML = pbkBandHtml(s);
  }
  pbkApplyFilter(root);
}

function pbkRevertRow(root, speciesConst, mode) {
  const row = root.querySelector(`.pbk-row[data-card="${CSS.escape(speciesConst)}"]`);
  if (mode === "eggmoves") {
    egg.current[speciesConst] = (egg.baseline[speciesConst] || []).slice();
    pushUndoIfChanged(speciesConst);
    refreshEggCard(speciesConst);
  } else {
    sp.current[speciesConst] = { ...sp.baseline[speciesConst] };
    if (row) {
      const cur = sp.current[speciesConst];
      for (const r of row.querySelectorAll(".sp-tier")) {
        r.checked = Number(r.value) === Number(cur.eggTier);
      }
      row.querySelector(".sp-cost").value = cur.cost;
      row.classList.remove("dirty");
      pbkSyncTierRow(row, root);
    }
    refreshChrome();
  }
  const s = spByConst.get(speciesConst);
  pbkReplay(row, "is-reverted");
  setStatus(`Reverted ${s?.name || speciesConst} to the last saved value.`);
  pbkApplyFilter(root);
}

function refreshEggCard(speciesConst) {
  const card = document.querySelector(`.card[data-card="${CSS.escape(speciesConst)}"]`);
  if (!card) {
    return;
  }
  const moves = egg.current[speciesConst] || [];
  card.querySelectorAll(".pbk-slot-q").forEach((inp, i) => {
    inp.dataset.current = moves[i] || "";
    pbkSyncSlot(inp);
  });
  card.classList.toggle("dirty", !jsonEq(egg.current[speciesConst] || [], egg.baseline[speciesConst] || []));
  pbkApplyFilter($("#content"));
}

function pushUndoIfChanged(speciesConst) {
  const now = JSON.stringify(egg.current[speciesConst] || []);
  const was = JSON.stringify(committed[speciesConst] || []);
  if (now === was) {
    return;
  }
  const before = (committed[speciesConst] || []).slice();
  committed[speciesConst] = (egg.current[speciesConst] || []).slice();
  const name = spByConst.get(speciesConst)?.name || speciesConst.replace(/^SPECIES_/, "");
  pushUndo(activeTab === "eggmoves" ? "eggmoves" : "pokedex", `${name} egg moves`, () => {
    egg.current[speciesConst] = before.slice();
    committed[speciesConst] = before.slice();
    refreshEggCard(speciesConst);
    return activeTab === "eggmoves";
  });
}

/**
 * Records one committed edit on the header Undo stack. `tab` is the editor tab that made
 * the edit (Undo only steps back through the active pillar's entries), `label` names what
 * changed ("Poké Ball weight"), `restore()` puts the previous value back and returns true
 * when it already patched the DOM (false → the shell re-renders the tab).
 */
function pushUndo(tab, label, restore) {
  undoStack.push({ tab, label, restore });
  refreshChrome();
}

function undoEntryIndex() {
  const pillar = TAB_TO_PILLAR[activeTab] || activeTab;
  for (let i = undoStack.length - 1; i >= 0; i--) {
    if ((TAB_TO_PILLAR[undoStack[i].tab] || undoStack[i].tab) === pillar) {
      return i;
    }
  }
  return -1;
}

function undo() {
  const i = undoEntryIndex();
  if (i < 0) {
    return;
  }
  const [last] = undoStack.splice(i, 1);
  if (!last.restore()) {
    render();
  }
  refreshChrome();
  setStatus(`Undid ${last.label}.`);
}

/** Header Undo: label, enabled state and tip for the active pillar's newest entry. */
function syncUndoButton() {
  const pillarTitle = PILLAR_TITLES[TAB_TO_PILLAR[activeTab]] || "this view";
  const pillarUndoN = undoStack.filter(e => TAB_TO_PILLAR[e.tab] === TAB_TO_PILLAR[activeTab]).length;
  const nextUndo = undoStack[undoEntryIndex()];
  undoBtn.textContent = pillarUndoN > 0 ? `Undo (${pillarUndoN})` : "Undo";
  undoBtn.disabled = !nextUndo;
  undoBtn.dataset.tip = nextUndo
    ? `Undo ${nextUndo.label} (${pillarTitle}, one step back).`
    : `Nothing to undo in ${pillarTitle} yet.`;
}

// ---- Items tab -----------------------------------------------------------------
// Reward-pool ledger: rows grouped by their CURRENT tier, edited inline (tier /
// weight / stack cap). Each row shows its share of its tier's total weight, i.e.
// the chance it is picked once a reward slot has rolled that tier.
let itemTierFilter = "all"; // all | COMMON..MASTER | dynamic | modified | off
let itemsSort = "pool"; // pool (game order) | name | weight | share
let itemsOpenKey = null; // item whose detail strip is expanded
let BF_ITEM_DESCS = {}; // item key → { name, desc } from assets/item-descs.json
let itemsViewSig = ""; // filter|sort of the last render: entrance motion plays only when it changes
let itemsGlideAt = null; // { x, w } of the active filter plate before the last re-render
const ITEMS_TIER_BALL = {
  COMMON: "ball-poke.webp",
  GREAT: "ball-great.webp",
  ULTRA: "ball-ultra.webp",
  ROGUE: "ball-rogue.webp",
  MASTER: "ball-master.webp",
};
const ITEMS_DYN_TIP =
  "The game recomputes this weight from your party and run every time rewards roll (Potion: 3 per hurt Pokémon, up to 9; Poké Ball: 0 once you carry the maximum). Shares count it at its peak. Type a number to pin a constant weight; clear the field to restore the formula.";
const ITEMS_WEIGHT_BAD_TIP = "Weight must be 0-1000. The tier total ignores it until you fix it.";

function itemsLabel(key) {
  return BF_ITEM_DESCS[key]?.name || prettify(key.replace(/^ER_/, ""));
}

/** Entries that roll a random item of their kind (no single in-game description). */
const ITEMS_GENERATOR_KEYS = new Set([
  "TEMP_STAT_STAGE_BOOSTER",
  "BERRY",
  "SPECIES_STAT_BOOSTER",
  "RARE_SPECIES_STAT_BOOSTER",
  "BASE_STAT_BOOSTER",
  "ATTACK_TYPE_BOOSTER",
  "TERA_SHARD",
  "MINT",
]);

/** In-game description, the generator note for random-item entries, or "" (never invented copy). */
function itemsDesc(key) {
  return BF_ITEM_DESCS[key]?.desc || (ITEMS_GENERATOR_KEYS.has(key) ? "Hands out a random item of its kind." : "");
}

/** Weight field value the game would reject (out of 0-1000, or empty on a fixed-weight item). */
function itemsWeightBad(it, cur = item.current[it.key]) {
  return cur.weight === "" ? it.weight !== null : !(cur.weight >= 0 && cur.weight <= 1000);
}

function itemsCapBad(it, cur = item.current[it.key]) {
  return (
    Object.hasOwn(ER_MAX_STACK_BASE, it.key)
    && !(Number.isInteger(cur.maxStack) && cur.maxStack >= 1 && cur.maxStack <= 99)
  );
}

/** Number of Items fields that block saving (read by refreshChrome). */
function itemsInvalidCount() {
  let n = 0;
  for (const it of ITEMS) {
    const cur = item.current[it.key];
    if (cur) {
      n += (itemsWeightBad(it, cur) ? 1 : 0) + (itemsCapBad(it, cur) ? 1 : 0);
    }
  }
  return n;
}

/** Effective roll weight of an item right now (dynamic items count at their peak; invalid input counts as the baseline). */
function itemsWeightInfo(it) {
  const weight = itemsWeightBad(it) ? item.baseline[it.key].weight : item.current[it.key].weight;
  const dynamic = it.weight === null;
  const peak = dynamic ? it.maxWeight || 0 : null;
  if (typeof weight === "number") {
    return { w: Math.max(0, weight), dynamic, pinned: dynamic, auto: false, peak };
  }
  return { w: dynamic ? peak : 0, dynamic, pinned: false, auto: dynamic, peak };
}

/** Per-tier totals over the whole pool (filters never change the odds). */
function itemsTierStats() {
  const stats = {};
  for (const t of ITEM_TIERS) {
    stats[t] = { total: 0, count: 0, dyn: 0, off: 0, modified: 0, rows: [] };
  }
  for (const it of ITEMS) {
    const cur = item.current[it.key];
    const st = stats[cur.tier];
    if (!st) {
      continue;
    }
    const info = itemsWeightInfo(it);
    st.total += info.w;
    st.count += 1;
    st.dyn += info.auto ? 1 : 0;
    st.off += !info.auto && info.w === 0 ? 1 : 0;
    st.modified += jsonEq(cur, item.baseline[it.key]) ? 0 : 1;
    st.rows.push({ it, w: info.w });
  }
  for (const c of window.erItemStudio?.listItems?.() || []) {
    const st = stats[c.item.tier];
    if (!st) {
      continue;
    }
    const w = Number.isFinite(Number(c.item.weight)) ? Math.max(0, Number(c.item.weight)) : 0;
    st.total += w;
    st.count += 1;
    st.off += w === 0 ? 1 : 0;
    st.modified += c.dirty ? 1 : 0;
    st.rows.push({ it: { key: `CUSTOM:${c.key}`, isCustom: true }, w });
  }
  for (const t of ITEM_TIERS) {
    stats[t].rows.sort((a, b) => b.w - a.w);
  }
  return stats;
}

const itemsPct = share => `${(share * 100).toFixed(share >= 0.1 ? 0 : 1)}%`;

function itemsShareHtml(it, st) {
  const info = itemsWeightInfo(it);
  if (itemsWeightBad(it)) {
    return `<span class="items-bar" aria-hidden="true"></span><span class="items-pct is-muted" data-tip="No share until the weight is a number from 0 to 1000 (the tier total counts the saved weight meanwhile).">—</span>`;
  }
  if (info.auto && !info.peak) {
    return `<span class="items-bar" aria-hidden="true"></span><span class="items-pct is-muted" data-tip="This item's dynamic formula has no fixed peak, so it is not counted in the tier total. Pin a weight to give it a fixed share.">varies</span>`;
  }
  if (info.w === 0) {
    return `<span class="items-bar" aria-hidden="true"></span><span class="items-pct is-off" data-tip="Weight 0: this item never rolls from the reward pool.">off</span>`;
  }
  const share = st.total ? info.w / st.total : 0;
  const rank = st.rows.findIndex(r => r.it === it) + 1;
  const odds = share ? Math.round(1 / share) : 0;
  const tip = `${info.auto ? `At its peak weight ${info.peak} of the tier's ${st.total}` : `Weight ${info.w} of the tier's ${st.total}`}: picked about 1 in ${odds} times a reward slot rolls ${prettify(item.current[it.key].tier)}. Rank ${rank} of ${st.count}.`;
  // Bars are scaled to the tier's most likely item so small shares stay readable; the % is absolute.
  const bar = Math.max(0.04, info.w / (st.rows[0]?.w || info.w)).toFixed(3);
  return `<span class="items-bar" aria-hidden="true"><i style="--s:${bar}"></i></span><span class="items-pct${info.auto ? " is-dyn" : ""}" data-tip="${esc(tip)}">${info.auto ? "~" : ""}${itemsPct(share)}</span>`;
}

/** Hover help for a weight cell: what Auto (dynamic) and pinned weights mean. */
function itemsWeightHelp(info) {
  if (info.auto) {
    return {
      title: `Auto${info.peak ? ` · peak ${info.peak}` : ""}`,
      tip: `The game recomputes this weight from your party every time rewards roll${info.peak ? `, up to ${info.peak}` : ""}. Type a number to pin it; clear the field to restore Auto.`,
    };
  }
  if (info.pinned) {
    return {
      title: "Pinned weight",
      tip: `Normally dynamic (${info.peak ? `peak ${info.peak}` : "no fixed peak"}): the game recomputes it from your party each roll. Your number replaces that formula; clear the field to restore Auto.`,
    };
  }
  return null;
}

function itemsWeightTipAttrs(info) {
  const help = itemsWeightHelp(info);
  return help ? ` data-tip-title="${esc(help.title)}" data-tip="${esc(help.tip)}"` : "";
}

const ITEMS_REVERT_SVG =
  '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3.5 6.5h6a3 3 0 0 1 0 6H7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M6 4 3.5 6.5 6 9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function itemsRevertTip(it) {
  const base = item.baseline[it.key];
  return `Revert to ${prettify(base.tier)} · weight ${base.weight === "" ? "Auto" : base.weight}${Object.hasOwn(ER_MAX_STACK_BASE, it.key) ? ` · cap ${base.maxStack}` : ""}`;
}

function itemsGroupHeadHtml(t, st, shown = st.count) {
  const segs = st.rows
    .filter(r => r.w > 0)
    .map(
      (r, i) =>
        `<i class="${i % 2 ? "is-alt" : ""}" style="flex-grow:${r.w}" data-k="${r.it.key}" data-tip="${esc(`${itemsLabel(r.it.key)} · ${itemsPct(r.w / st.total)}`)}"></i>`,
    )
    .join("");
  const stat = (label, n, tip = "", cls = "") =>
    `<span class="items-stat${cls}"${tip ? ` data-tip="${esc(tip)}"` : ""}><em>${label}</em><b>${n}</b></span>`;
  // Modified always holds its slot (dim at 0) so the first edit never shoves the share meter sideways.
  const meta = [
    stat(
      "Total weight",
      st.total,
      "Sum of every roll weight in this tier (dynamic items at their peak). An item's share is its weight divided by this total.",
    ),
    st.dyn ? stat("Dynamic", st.dyn) : "",
    st.off ? stat("Off", st.off) : "",
    stat(
      "Modified",
      st.modified,
      "Items in this tier you changed in this session (not saved yet).",
      st.modified ? " is-mod" : " is-none",
    ),
  ]
    .filter(Boolean)
    .join("");
  return `<span class="items-crest"><img class="items-group-ball" src="./assets/ui/${ITEMS_TIER_BALL[t]}" alt="" width="20" height="20" /></span>
    <h3 class="items-group-title">${prettify(t)}</h3><span class="items-group-n"><b>${shown === st.count ? st.count : `${shown}/${st.count}`}</b> item${st.count === 1 ? "" : "s"}</span>
    <span class="items-group-meta">${meta}</span>
    <span class="items-dist" role="img" aria-label="Share of the ${prettify(t)} tier per item"><span class="items-dist-fill">${segs}</span></span>`;
}

function itemsDetailHtml(it, st) {
  const cur = item.current[it.key];
  const base = item.baseline[it.key];
  const info = itemsWeightInfo(it);
  const desc = itemsDesc(it.key);
  const held = HELD_ITEMS.find(h => h.key === it.key);
  const share = st.total && info.w ? info.w / st.total : 0;
  const was = (a, b, fmt = v => v) => (a === b ? "" : `<s>was ${esc(fmt(b === "" ? "Auto" : b))}</s>`);
  const weightText = info.auto
    ? `Auto${info.peak ? ` · peak ${info.peak}` : ""}`
    : `${cur.weight === "" ? "—" : cur.weight}${info.pinned ? ` · pinned (peak ${info.peak || "—"})` : ""}`;
  const tags = [
    it.key.startsWith("ER_") ? '<span class="bf-badge is-gold">Elite Redux item</span>' : "",
    held ? `<span class="bf-badge">Held item · ${esc(held.category)}</span>` : "",
    info.dynamic ? '<span class="bf-badge is-warn">Dynamic weight</span>' : "",
  ].join("");
  const dirty = !jsonEq(cur, base);
  return `<div class="items-detail-spr">${realItemSpriteHtml(it.key, cur.tier, 2)}</div>
    <div class="items-detail-main">
      <div class="items-detail-title"><h4>${esc(itemsLabel(it.key))}</h4><code>${esc(it.key)}</code>${tags}</div>
      ${desc ? `<p class="items-detail-desc">${esc(desc)}</p>` : ""}
    </div>
    <dl class="items-detail-stats">
      <div><dt>Tier</dt><dd>${prettify(cur.tier)}${was(cur.tier, base.tier, prettify)}</dd></div>
      <div><dt>Weight</dt><dd>${weightText}${was(cur.weight, base.weight)}</dd></div>
      <div><dt>Share of tier</dt><dd>${share ? `${info.auto ? "~" : ""}${itemsPct(share)} · 1 in ${Math.round(1 / share)}` : info.auto && !info.peak ? "Varies" : "Never rolls"}</dd></div>
      ${Object.hasOwn(ER_MAX_STACK_BASE, it.key) ? `<div><dt>Stack cap</dt><dd>${cur.maxStack}${was(cur.maxStack, base.maxStack)}</dd></div>` : ""}
    </dl>
    <div class="items-detail-acts">${dirty ? `<button type="button" class="bf-btn is-sm" data-items-revert="${it.key}" data-tip="${esc(itemsRevertTip(it))}">${ITEMS_REVERT_SVG}Revert</button>` : ""}</div>`;
}

/** Label with the search match wrapped in <mark> (escaped). */
function itemsLabelHtml(label, f) {
  const i = f ? label.toLowerCase().indexOf(f) : -1;
  if (i < 0) {
    return esc(label);
  }
  return `${esc(label.slice(0, i))}<mark class="bf-hl">${esc(label.slice(i, i + f.length))}</mark>${esc(label.slice(i + f.length))}`;
}

/** "Ultra · weight 4 · cap 1" for the fields that differ from the baseline. */
function itemsWasText(cur, base) {
  return [
    cur.tier === base.tier ? "" : prettify(base.tier),
    cur.weight === base.weight ? "" : `weight ${base.weight === "" ? "Auto" : base.weight}`,
    cur.maxStack === base.maxStack ? "" : `cap ${base.maxStack}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Overridden-weight tab: "+3" / "−2" vs the baseline, "Pin" over a dynamic formula, "Auto" once cleared; null if unchanged or invalid. */
function itemsWeightDelta(it, cur = item.current[it.key], base = item.baseline[it.key]) {
  if (cur.weight === base.weight || itemsWeightBad(it, cur)) {
    return null;
  }
  if (cur.weight === "") {
    return { text: "Auto", dir: "auto" };
  }
  if (base.weight === "") {
    return { text: "Pin", dir: "pin" };
  }
  const d = cur.weight - base.weight;
  return { text: `${d > 0 ? "+" : "−"}${Math.abs(d)}`, dir: d > 0 ? "up" : "down" };
}

function itemsDeltaHtml(key, d, was) {
  return d
    ? `<button type="button" class="items-delta" data-dir="${d.dir}" data-items-revert="${key}" tabindex="-1" aria-label="Revert (was ${esc(was)})" data-tip="Was ${esc(was)} · click to revert this item">${d.text}</button>`
    : "";
}

function itemsRowHtml(it, st, f = "") {
  const cur = item.current[it.key];
  const base = item.baseline[it.key];
  const dirty = !jsonEq(cur, base);
  const info = itemsWeightInfo(it);
  const stackable = Object.hasOwn(ER_MAX_STACK_BASE, it.key);
  const open = itemsOpenKey === it.key;
  const label = itemsLabel(it.key);
  const weightBad = itemsWeightBad(it);
  const capBad = itemsCapBad(it);
  const wasTip = (a, b, fmt = v => v) => (a === b ? "" : ` data-tip="Was ${esc(fmt(b === "" ? "Auto" : b))}"`);
  const was = dirty && itemTierFilter === "modified" ? itemsWasText(cur, base) : "";
  return `<div class="card items-row${dirty ? " dirty" : ""}${weightBad || capBad ? " is-invalid" : ""}${open ? " is-open" : ""}${!info.auto && info.w === 0 ? " is-off" : ""}" data-card="${it.key}" data-it-tier="${esc(cur.tier)}">
      <span class="items-spr">${realItemSpriteHtml(it.key, cur.tier, "fit")}<button type="button" class="items-revert" data-items-revert="${it.key}" aria-label="Revert ${esc(label)}" data-tip="${esc(itemsRevertTip(it))}"${dirty ? "" : " hidden"}>${ITEMS_REVERT_SVG}</button></span>
      <div class="name"><b data-items-pop="${it.key}">${itemsLabelHtml(label, f)}</b>${it.key.startsWith("ER_") ? '<span class="items-er" data-tip="Elite Redux original item">ER</span>' : ""}${was ? `<small class="items-was">was ${esc(was)}</small>` : itemsDesc(it.key) ? `<span class="items-desc">${esc(itemsDesc(it.key))}</span>` : ""}</div>
      <span class="items-cap">${
        stackable
          ? `<label data-tip="Stack cap: most copies one Pokémon can hold (1-99)."><span>Cap</span><input type="number" class="it-stack bf-input is-sm is-num${cur.maxStack === base.maxStack ? "" : " is-dirty"}" data-key="${it.key}" min="1" max="99" step="1" value="${esc(cur.maxStack)}" aria-label="${esc(label)} stack cap"${capBad ? ' aria-invalid="true"' : ""}${wasTip(cur.maxStack, base.maxStack)} /></label>`
          : ""
      }</span>
      <span class="items-tier">${
        cur.tier === base.tier
          ? ""
          : itemsDeltaHtml(
              it.key,
              ITEM_TIERS.indexOf(cur.tier) > ITEM_TIERS.indexOf(base.tier)
                ? { text: "▲", dir: "up" }
                : { text: "▼", dir: "down" },
              prettify(base.tier),
            )
      }<select class="it-tier bf-select is-sm${cur.tier === base.tier ? "" : " is-dirty"}" data-key="${it.key}" aria-label="${esc(label)} tier"${cur.tier === base.tier ? ` data-tip="${prettify(cur.tier)} tier · pick another to move it"` : ` data-tip="${prettify(cur.tier)} tier · was ${prettify(base.tier)}"`}>${ITEM_TIERS.map(
        t => `<option value="${t}"${cur.tier === t ? " selected" : ""}>${prettify(t)}</option>`,
      ).join("")}</select></span>
      <span class="items-wt" data-dyn="${info.auto ? "auto" : info.pinned ? "pinned" : "fixed"}" data-peak="${info.dynamic ? (info.peak ? `≤${info.peak}` : "") : ""}"${itemsWeightTipAttrs(info)}><input type="number" class="it-weight bf-input is-sm is-num${cur.weight === base.weight ? "" : " is-dirty"}" data-key="${it.key}" min="0" max="1000" step="1" value="${esc(cur.weight)}" placeholder="${info.dynamic ? `Auto${info.peak ? ` ≤${info.peak}` : ""}` : ""}" aria-label="${esc(label)} weight${info.dynamic ? " (empty = Auto, dynamic)" : ""}"${weightBad ? ` aria-invalid="true" data-tip="${ITEMS_WEIGHT_BAD_TIP}"` : wasTip(cur.weight, base.weight)} />${itemsDeltaHtml(it.key, itemsWeightDelta(it, cur, base), base.weight === "" ? "Auto" : base.weight)}</span>
      <span class="items-share">${itemsShareHtml(it, st)}</span>
      <button type="button" class="items-open" data-items-open="${it.key}" aria-expanded="${open}" aria-controls="items-detail-${it.key}" aria-label="Details for ${esc(label)}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    </div>${open ? `<div class="items-detail" id="items-detail-${it.key}" data-items-detail="${it.key}">${itemsDetailHtml(it, st)}</div>` : ""}`;
}

function customItemRowHtml(c, st, f = "") {
  const cur = c.item;
  const w = Number.isFinite(Number(cur.weight)) ? Math.max(0, Number(cur.weight)) : 0;
  const pct = st.total > 0 ? (w / st.total) * 100 : 0;
  const bar = st.rows[0]?.w > 0 ? Math.min(100, (w / st.rows[0].w) * 100) : 0;
  const pctStr = pct >= 10 ? `${pct.toFixed(1)}%` : pct > 0 ? `${pct.toFixed(2)}%` : "0%";
  return `<div class="card items-row is-custom-item${c.dirty ? " dirty" : ""}${w === 0 ? " is-off" : ""}" data-card="custom:${esc(c.key)}" data-it-tier="${esc(cur.tier)}">
      <span class="items-spr">${c.spriteHtml}</span>
      <div class="name"><b>${itemsLabelHtml(cur.name || c.key, f)}</b><span class="items-custom-badge" data-tip="Custom item from Item Studio">Custom</span><button type="button" class="items-custom-edit" data-open-custom-item="${esc(c.key)}">Edit in Studio</button>${cur.description ? `<span class="items-desc">${esc(cur.description)}</span>` : ""}</div>
      <span class="items-cap"><label data-tip="Stack cap (1-99)."><span>Cap</span><input type="number" class="it-stack it-custom-stack bf-input is-sm is-num${c.dirty ? " is-dirty" : ""}" data-custom-key="${esc(c.key)}" min="1" max="99" step="1" value="${esc(cur.maxStack ?? 1)}" aria-label="${esc(cur.name)} stack cap" /></label></span>
      <span class="items-tier"><select class="it-tier it-custom-tier bf-select is-sm${c.dirty ? " is-dirty" : ""}" data-custom-key="${esc(c.key)}" aria-label="${esc(cur.name)} tier">${ITEM_TIERS.map(
        t => `<option value="${t}"${cur.tier === t ? " selected" : ""}>${prettify(t)}</option>`,
      ).join("")}</select></span>
      <span class="items-wt" data-dyn="fixed"><input type="number" class="it-weight it-custom-weight bf-input is-sm is-num${c.dirty ? " is-dirty" : ""}" data-custom-key="${esc(c.key)}" min="0" max="1000" step="1" value="${esc(w)}" aria-label="${esc(cur.name)} weight" /></span>
      <span class="items-share"><span class="items-pct num">${pctStr}</span><span class="items-bar" aria-hidden="true"><i style="width:${bar.toFixed(1)}%"></i></span></span>
      <button type="button" class="items-open" data-open-custom-item="${esc(c.key)}" title="Open in Item Studio" aria-label="Edit ${esc(cur.name)} in Item Studio">↗</button>
    </div>`;
}

function renderItems(root) {
  const f = ($("#search").value || "").trim().toLowerCase();
  const customItems = window.erItemStudio?.listItems?.() || [];
  const stats = itemsTierStats();
  const counts = { all: ITEMS.length + customItems.length, dynamic: 0, modified: 0, off: 0 };
  for (const t of ITEM_TIERS) {
    counts[t] = stats[t].count;
    counts.modified += stats[t].modified;
    counts.off += stats[t].off;
  }
  counts.dynamic = ITEMS.filter(it => it.weight === null).length;
  const pillHit = (value, it) => {
    const cur = item.current[it.key];
    const info = itemsWeightInfo(it);
    if (value === "dynamic") {
      return info.dynamic;
    }
    if (value === "modified") {
      return !jsonEq(cur, item.baseline[it.key]);
    }
    if (value === "off") {
      return !info.auto && info.w === 0;
    }
    return value === "all" || cur.tier === value;
  };
  const searchHit = it =>
    !f
    || it.key.toLowerCase().includes(f)
    || itemsLabel(it.key).toLowerCase().includes(f)
    || item.current[it.key].tier.toLowerCase().includes(f);
  const matches = it => pillHit(itemTierFilter, it) && searchHit(it);
  const visible = ITEMS.filter(matches);
  const customPillHit = (value, c) => {
    const w = Number(c.item.weight) || 0;
    if (value === "dynamic") {
      return false;
    }
    if (value === "modified") {
      return c.dirty;
    }
    if (value === "off") {
      return w === 0;
    }
    return value === "all" || c.item.tier === value;
  };
  const customSearchHit = c =>
    !f
    || c.key.toLowerCase().includes(f)
    || String(c.item.name || "")
      .toLowerCase()
      .includes(f)
    || String(c.item.tier || "")
      .toLowerCase()
      .includes(f)
    || "custom".includes(f);
  const visibleCustom = customItems.filter(c => customPillHit(itemTierFilter, c) && customSearchHit(c));
  const sorters = {
    name: (a, b) => itemsLabel(a.key).localeCompare(itemsLabel(b.key)),
    weight: (a, b) => itemsWeightInfo(b).w - itemsWeightInfo(a).w,
    share: (a, b) => {
      const sa = stats[item.current[a.key].tier].total;
      const sb = stats[item.current[b.key].tier].total;
      return (sb ? itemsWeightInfo(b).w / sb : 0) - (sa ? itemsWeightInfo(a).w / sa : 0);
    },
  };
  if (sorters[itemsSort]) {
    visible.sort(sorters[itemsSort]);
  }
  const pill = (value, label, n, icon, tip) => {
    // While searching, chips count matches only (the result line carries "x of 128"); empty filters dim.
    const shown = f ? ITEMS.filter(it => searchHit(it) && pillHit(value, it)).length : n;
    return `<button type="button" class="tier-pill bf-chip${shown === 0 ? " is-zero" : ""}" data-item-tier="${value}" aria-pressed="${itemTierFilter === value}"${tip ? ` data-tip="${esc(tip)}"` : ""}>${icon ? `<img class="tier-ball-img" src="./assets/ui/${icon}" alt="" width="16" height="16" />` : ""}${label}<span class="bf-chip-n">${shown}</span>${ITEM_TIERS.includes(value) ? `<span class="items-pill-meter" style="--p:${(n / ITEMS.length).toFixed(3)}"></span>` : ""}</button>`;
  };
  const filterBar = `<div class="items-filter-bar" role="toolbar" aria-label="Filter and sort items">
    <div class="items-pills bf-seg" role="group" aria-label="Tier">
      ${pill("all", "All", counts.all, "nav-items.webp")}
      ${ITEM_TIERS.map(t => pill(t, prettify(t), counts[t], ITEMS_TIER_BALL[t], `${counts[t]} of ${ITEMS.length} items roll in the ${prettify(t)} tier.`)).join("")}
    </div>
    <span class="items-sep" aria-hidden="true"></span>
    <div class="items-pills bf-seg" role="group" aria-label="State">
      ${pill("dynamic", "Dynamic", counts.dynamic, "", ITEMS_DYN_TIP)}
      ${pill("modified", "Modified", counts.modified, "", "Items you changed in this session (not saved yet).")}
      ${pill("off", "Off", counts.off, "", "Items with weight 0: they never roll from the reward pool.")}
    </div>
    <label class="items-sort bf-sort"><span>Sort</span><select class="bf-select" data-items-sort aria-label="Sort items">
      ${[
        ["pool", "Game order"],
        ["name", "Name"],
        ["weight", "Weight"],
        ["share", "Share of tier"],
      ]
        .map(([v, l]) => `<option value="${v}"${itemsSort === v ? " selected" : ""}>${l}</option>`)
        .join("")}
    </select></label>
  </div>`;
  const groups = ITEM_TIERS.map(t => {
    const cRows = visibleCustom.filter(c => c.item.tier === t);
    const rows = visible.filter(it => item.current[it.key].tier === t);
    const totalShown = cRows.length + rows.length;
    if (totalShown === 0) {
      return "";
    }
    return `<section class="items-group" data-group-tier="${t}" aria-label="${prettify(t)} tier">
      <div class="items-group-head">${itemsGroupHeadHtml(t, stats[t], totalShown)}</div>
      <div class="items-rows">${cRows.map(c => customItemRowHtml(c, stats[t], f)).join("")}${rows.map(it => itemsRowHtml(it, stats[t], f)).join("")}</div>
    </section>`;
  }).join("");
  const emptyCopy = f
    ? `No items match “${esc(f)}”${itemTierFilter === "all" ? "" : " in this filter"}.`
    : itemTierFilter === "modified"
      ? "No modified items yet. Change a tier, weight or cap and it shows up here."
      : "No items in this filter.";
  const revertAll =
    itemTierFilter === "modified" && counts.modified > 0
      ? `<button type="button" class="bf-btn is-sm" data-items-revert-all data-tip="Restore every modified item to its saved tier, weight and cap.">${ITEMS_REVERT_SVG}Revert all (${counts.modified})</button>`
      : "";
  const searchLine =
    f && visible.length > 0
      ? `<span><b>${visible.length}</b> of ${ITEMS.length} items match “${esc(f)}”</span><button type="button" class="bf-btn is-ghost is-sm" data-items-clear-search>Clear search</button>`
      : "";
  const resultLine =
    searchLine || revertAll
      ? `<div class="items-result" role="status">${searchLine || `<span><b>${counts.modified}</b> modified item${counts.modified === 1 ? "" : "s"}, not saved yet</span>`}${revertAll}</div>`
      : "";
  const legend = `<div class="items-legend">
      <span class="items-legend-i" data-tip-title="Auto: dynamic weight" data-tip="${esc(ITEMS_DYN_TIP)}"><span class="items-swatch-auto">Auto ≤9</span>Weight follows your party</span>
      <button type="button" class="bf-btn is-sm is-icon is-ghost items-help" aria-label="How to read and edit the ledger" data-tip-title="Reading the ledger" data-tip="Share of tier = item weight ÷ the tier's total weight: the chance this item is picked once a reward slot rolls its tier. Bars are scaled to the tier's most likely item; ~ marks a dynamic item counted at its peak. Keyboard: Tab moves across a row, Enter / Shift+Enter jumps to the same field on the next / previous item, Esc restores the value the field had when you entered it.">?</button>
    </div>`;
  const fresh = !root.querySelector(".items-v8");
  const entering = fresh || itemsViewSig !== `${itemTierFilter}|${itemsSort}`;
  if (fresh) {
    itemsGlideAt = null;
  }
  itemsViewSig = `${itemTierFilter}|${itemsSort}`;
  // is-fresh: the shell's view transition already lifts the workspace, so tier frames don't rise twice.
  root.innerHTML = `${pillarSubbarHtml("items", { extra: legend })}<div class="items-v8${entering ? " is-enter" : ""}${fresh ? " is-fresh" : ""}${f ? " is-search" : ""}">
    <div class="items-sticky">${filterBar}${resultLine}</div>
    <div id="grid" class="items-grid">${groups}</div>
    ${visible.length === 0 ? `<div class="bf-empty items-empty"><img src="./assets/ui/nav-items.webp" alt="" width="40" height="40" /><span>${emptyCopy}</span>${f ? '<button type="button" class="bf-btn is-ghost is-sm" data-items-clear-search>Clear search</button>' : ""}</div>` : ""}
  </div>`;
  itemsPlaceGlide(root);
  const grid = root.querySelector("#grid");
  grid.addEventListener("keydown", itemsOnKeyDown);
  grid.addEventListener("focusin", e => {
    if (e.target.matches?.(".it-weight, .it-stack")) {
      e.target.dataset.prev = e.target.value;
      delete e.target.dataset.undoPushed;
    }
  });
  grid.addEventListener("pointerover", e => {
    const name = e.target.closest?.("[data-items-pop]");
    if (name && !name.contains(e.relatedTarget)) {
      clearTimeout(itemsPopTimer);
      itemsPopTimer = setTimeout(() => itemsPopShow(name), 320);
    }
  });
  grid.addEventListener("pointerout", e => {
    const name = e.target.closest?.("[data-items-pop]");
    if (name && !name.contains(e.relatedTarget)) {
      itemsPopHide();
    }
  });
  grid.addEventListener("pointerdown", itemsPopHide);
  root.querySelector(".items-v8").addEventListener("wheel", itemsPopHide, { passive: true });
}

/** Gold plate behind the active filter: glides (transform only) from where the previous render had it. */
function itemsPlaceGlide(root) {
  const bar = root.querySelector(".items-filter-bar");
  const pill = bar?.querySelector('.tier-pill[aria-pressed="true"]');
  if (!pill) {
    return;
  }
  const b = bar.getBoundingClientRect();
  const p = pill.getBoundingClientRect();
  const at = {
    x: Math.round(p.left - b.left),
    y: Math.round(p.top - b.top),
    w: Math.round(p.width),
    h: Math.round(p.height),
  };
  const glide = document.createElement("span");
  glide.className = "items-glide";
  glide.setAttribute("aria-hidden", "true");
  glide.style.cssText = `--x:${at.x}px;--y:${at.y}px;width:${at.w}px;height:${at.h}px`;
  if (itemsGlideAt && at.w && (itemsGlideAt.x !== at.x || itemsGlideAt.w !== at.w)) {
    glide.style.setProperty("--x0", `${itemsGlideAt.x}px`);
    glide.style.setProperty("--k0", (itemsGlideAt.w / at.w).toFixed(3));
    glide.classList.add("is-gliding");
  }
  bar.prepend(glide);
  itemsGlideAt = at;
}

let itemsPopTimer = 0;

function itemsPopHide() {
  clearTimeout(itemsPopTimer);
  document.querySelector(".items-v8 .items-pop")?.classList.remove("is-on");
}

/** Item card popover for a ledger name: sprite, tier, in-game description and its odds. */
function itemsPopShow(anchor) {
  const host = anchor.closest(".items-v8");
  const it = ITEMS.find(entry => entry.key === anchor.dataset.itemsPop);
  if (!host || !it || !anchor.isConnected) {
    return;
  }
  const cur = item.current[it.key];
  const st = itemsTierStats()[cur.tier];
  const info = itemsWeightInfo(it);
  const share = st.total && info.w ? info.w / st.total : 0;
  const desc = itemsDesc(it.key);
  let pop = host.querySelector(".items-pop");
  if (!pop) {
    pop = document.createElement("div");
    pop.className = "items-pop";
    pop.setAttribute("role", "tooltip");
    host.appendChild(pop);
  }
  pop.dataset.itTier = cur.tier;
  pop.innerHTML = `<span class="items-pop-spr">${realItemSpriteHtml(it.key, cur.tier, 2)}</span>
    <span class="items-pop-head"><b>${esc(itemsLabel(it.key))}</b><span><img src="./assets/ui/${ITEMS_TIER_BALL[cur.tier]}" alt="" width="14" height="14" />${prettify(cur.tier)} tier${it.key.startsWith("ER_") ? '<em class="items-er">ER</em>' : ""}</span></span>
    ${desc ? `<p>${esc(desc)}</p>` : ""}
    <dl>
      <div><dt>Weight</dt><dd>${info.auto ? `Auto${info.peak ? ` ≤${info.peak}` : ""}` : info.w}</dd></div>
      <div><dt>Share</dt><dd>${share ? `${info.auto ? "~" : ""}${itemsPct(share)}` : info.auto && !info.peak ? "Varies" : "Off"}</dd></div>
      <div><dt>Odds</dt><dd>${share ? `1 in ${Math.round(1 / share)}` : "—"}</dd></div>
    </dl>`;
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  const below = r.bottom + 10 + h <= window.innerHeight - 8;
  pop.dataset.side = below ? "bottom" : "top";
  pop.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, r.left - 12)))}px`;
  pop.style.top = `${Math.round(below ? r.bottom + 10 : r.top - 10 - h)}px`;
  pop.classList.add("is-on");
}

/**
 * Enter / Shift+Enter jump to the same field in the next / previous item; Esc restores the value it had on focus.
 * On a closed tier ball, arrows / letters would move the item on every key press: they open the picker
 * instead, so a tier changes once, when a pick is committed.
 */
function itemsOnKeyDown(e) {
  const el = e.target;
  if (!el.matches?.(".it-weight, .it-stack, .it-tier")) {
    return;
  }
  if (
    el.classList.contains("it-tier")
    && !e.ctrlKey
    && !e.metaKey
    && (/^(Arrow(Up|Down|Left|Right)|Home|End|Page(Up|Down))$/.test(e.key) || (e.key.length === 1 && e.key !== " "))
  ) {
    e.preventDefault();
    try {
      el.showPicker?.();
    } catch {
      // showPicker needs a user gesture; a key press is one, so this only guards old engines.
    }
    return;
  }
  if (e.key === "Enter") {
    e.preventDefault();
    const cls = el.classList.contains("it-tier")
      ? ".it-tier"
      : el.classList.contains("it-stack")
        ? ".it-stack"
        : ".it-weight";
    const all = [...e.currentTarget.querySelectorAll(cls)];
    const next = all[all.indexOf(el) + (e.shiftKey ? -1 : 1)];
    if (next) {
      next.focus();
      next.select?.();
    }
  } else if (e.key === "Escape" && el.dataset.prev !== undefined && el.value !== el.dataset.prev) {
    e.preventDefault();
    el.value = el.dataset.prev;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

/** After a weight/cap edit: refresh this row's state and its tier's shares without re-rendering (keeps focus). */
function itemsSyncLive(key) {
  const root = $("#content");
  const row = root.querySelector(`.items-row[data-card="${key}"]`);
  const it = ITEMS.find(entry => entry.key === key);
  if (!row || !it) {
    return;
  }
  // Live edits swap bars/heads in place: drop the entrance class so they don't re-fill from zero.
  row.closest(".items-v8")?.classList.remove("is-enter");
  const cur = item.current[key];
  const base = item.baseline[key];
  const dirty = !jsonEq(cur, base);
  const info = itemsWeightInfo(it);
  const weightBad = itemsWeightBad(it);
  const capBad = itemsCapBad(it);
  row.classList.toggle("dirty", dirty);
  row.classList.toggle("is-invalid", weightBad || capBad);
  row.classList.toggle("is-off", !info.auto && info.w === 0);
  row.querySelector(".items-revert")?.toggleAttribute("hidden", !dirty);
  const w = row.querySelector(".it-weight");
  w.classList.toggle("is-dirty", cur.weight !== base.weight);
  if (weightBad) {
    if (w.getAttribute("aria-invalid") !== "true") {
      itemsShake(w);
    }
    w.setAttribute("aria-invalid", "true");
    w.dataset.tip = ITEMS_WEIGHT_BAD_TIP;
  } else {
    w.removeAttribute("aria-invalid");
    if (cur.weight === base.weight) {
      w.removeAttribute("data-tip");
    } else {
      w.dataset.tip = `Was ${base.weight === "" ? "Auto" : base.weight}`;
    }
  }
  const cap = row.querySelector(".it-stack");
  if (cap) {
    cap.classList.toggle("is-dirty", cur.maxStack !== base.maxStack);
    if (capBad) {
      if (cap.getAttribute("aria-invalid") !== "true") {
        itemsShake(cap);
      }
      cap.setAttribute("aria-invalid", "true");
    } else {
      cap.removeAttribute("aria-invalid");
    }
  }
  // Auto / pinned / fixed state of the weight cell (and its hover help).
  const wt = row.querySelector(".items-wt");
  const help = itemsWeightHelp(info);
  wt.dataset.dyn = info.auto ? "auto" : info.pinned ? "pinned" : "fixed";
  wt.toggleAttribute("data-tip", Boolean(help));
  wt.toggleAttribute("data-tip-title", Boolean(help));
  if (help) {
    wt.dataset.tipTitle = help.title;
    wt.dataset.tip = help.tip;
  }
  const delta = itemsWeightDelta(it, cur, base);
  const tab = wt.querySelector(".items-delta");
  if (!delta) {
    tab?.remove();
  } else if (tab) {
    tab.textContent = delta.text;
    tab.dataset.dir = delta.dir;
  } else {
    wt.insertAdjacentHTML("beforeend", itemsDeltaHtml(key, delta, base.weight === "" ? "Auto" : base.weight));
  }
  const stats = itemsTierStats();
  const st = stats[cur.tier];
  const group = row.closest(".items-group");
  const head = group.querySelector(".items-group-head");
  const totalBefore = head.querySelector(".items-stat b")?.textContent;
  const modBefore = head.querySelector(".items-stat:last-child b")?.textContent;
  // FLIP the share-meter segments: each glides from its old slot/width to the new one.
  const segsBefore = new Map(
    [...head.querySelectorAll(".items-dist i")].map(i => [i.dataset.k, i.getBoundingClientRect()]),
  );
  head.innerHTML = itemsGroupHeadHtml(cur.tier, st, group.querySelectorAll(".items-row").length);
  if (totalBefore !== String(st.total)) {
    head.querySelector(".items-stat b")?.classList.add("is-tick");
  }
  if (modBefore !== String(st.modified)) {
    head.querySelector(".items-stat:last-child b")?.classList.add("is-tick");
  }
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const seg of head.querySelectorAll(".items-dist i")) {
      const was = segsBefore.get(seg.dataset.k);
      const now = seg.getBoundingClientRect();
      if (was && now.width && (Math.abs(was.left - now.left) > 0.5 || Math.abs(was.width - now.width) > 0.5)) {
        seg.animate(
          [
            { transform: `translateX(${was.left - now.left}px) scaleX(${was.width / now.width})` },
            { transform: "none" },
          ],
          { duration: 360, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        );
      }
    }
  }
  // Share bars glide from their previous scale to the new one (transform only).
  for (const r of group.querySelectorAll(".items-row:not(.is-custom-item)")) {
    const other = ITEMS.find(entry => entry.key === r.dataset.card);
    const prev = r.querySelector(".items-bar i")?.style.getPropertyValue("--s");
    r.querySelector(".items-share").innerHTML = itemsShareHtml(other, st);
    const bar = r.querySelector(".items-bar i");
    if (bar && prev && prev !== bar.style.getPropertyValue("--s")) {
      bar.style.setProperty("--s0", prev);
      bar.classList.add("is-moving");
    }
  }
  const detail = group.querySelector(".items-detail");
  if (detail) {
    detail.innerHTML = itemsDetailHtml(
      ITEMS.find(entry => entry.key === detail.dataset.itemsDetail),
      st,
    );
  }
  let modified = 0;
  let off = 0;
  for (const t of ITEM_TIERS) {
    modified += stats[t].modified;
    off += stats[t].off;
  }
  for (const [sel, count] of [
    ["modified", modified],
    ["off", off],
  ]) {
    const pill = root.querySelector(`.tier-pill[data-item-tier="${sel}"]`);
    pill.querySelector(".bf-chip-n").textContent = count;
    pill.classList.toggle("is-zero", count === 0);
  }
}

/** Short ruby shake when a field turns invalid (CSS drops the motion under reduced motion). */
function itemsShake(el) {
  el.classList.remove("is-shake");
  el.getBoundingClientRect(); // restart the animation
  el.classList.add("is-shake");
  el.addEventListener("animationend", () => el.classList.remove("is-shake"), { once: true });
}

/** Tier pick committed: the row slides out, the ledger re-renders, and the row lands in its new tier with a cue. */
function itemsMoveRow(key, fromTier, row) {
  const land = () => {
    if (activeTab !== "items") {
      return;
    }
    render();
    const to = item.current[key].tier;
    const moved = $(`#content .items-row[data-card="${key}"]`);
    moved?.querySelector(".it-tier")?.focus();
    if (moved && to !== fromTier) {
      moved.classList.add("is-arrived");
      moved.closest(".items-group")?.querySelector(".items-group-n b")?.classList.add("is-tick");
      setStatus(`Moved ${itemsLabel(key)}: ${prettify(fromTier)} → ${prettify(to)}`);
    }
  };
  if (!row || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    land();
    return;
  }
  row.style.pointerEvents = "none";
  row
    .animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "translateX(8px)" },
      ],
      { duration: 180, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" },
    )
    .finished.then(land, land);
}

// ---- Trainers tab: Battle Factory & frequency ------------------------------------
// Game semantics (er-trainer-tuning.ts, er-battle-frequency.ts, er-trainer-runtime-hook.ts):
// on Elite & Hell a regular trainer battle is forced on every wave divisible by
// `trainerCadence`; `factoryTeamPct` % of regular (non-rival, non-boss) trainer
// battles swap the trainer's team for one drawn from the factory pool = every set
// of every non-excluded species, picked near the wave's strength (BST), distinct
// species. Each set is one pool entry: 4 moves + an ability slot; level follows the
// wave, IVs 31, no EVs, random nature, held item from the normal trainer roll.
let factoryFilter = "all"; // all | in | out | edited
let factorySort = "name"; // name | bst | sets
let factorySelected = null; // species CONST open in the set editor (auto-picks the first species shown)
let fxPacingOpen = false; // the full pacing table is expanded under the strip
// One-shot motion cues for the next render. renderTrainers consumes them, so plain re-renders
// (typing in the search, a dirty-state refresh) never replay an entrance or a flip.
const fxCue = { list: false, pacing: false, flip: new Set(), tick: null, ripple: "", added: "", lastSel: null };
const fxReduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Signed difference from the game default, e.g. "+1" / "−5". */
const fxDelta = k => `${k.val > k.def ? "+" : "−"}${Math.abs(k.val - k.def)}`;

const FX_KNOBS = {
  trainerCadence: {
    min: 1,
    max: 50,
    label: "Trainer battle every",
    unit: "waves",
    tip: "Forces a regular trainer battle on every wave divisible by this number, on top of the normal random trainer encounters. Boss waves, scripted battles and rival waves keep their own fight; Sprint runs use a fixed pattern instead. Range 1–50.",
  },
  factoryTeamPct: {
    min: 0,
    max: 100,
    label: "Factory team chance",
    unit: "%",
    tip: "Share of regular trainer battles whose team is replaced by a Battle Factory team drawn from the species pool. Rivals and boss trainers are never replaced. Range 0–100%.",
  },
};
const FX_DIFFS = [
  { diff: "elite", title: "Elite", crest: "nav-trainers.webp" },
  { diff: "hell", title: "Hell", crest: "bal-curves.webp" },
];
// What every factory Pokémon gets regardless of its set (the game has no item/nature/EV fields per set).
const FX_FACTS = [
  ["Level", "follows the wave"],
  ["IVs", "31"],
  ["EVs", "none"],
  ["Nature", "random"],
  ["Held item", "trainer roll"],
];
const FX_ABIL_SLOTS = ["Ability 1", "Ability 2", "Hidden"];

/** One pacing knob: effective value, default, override + dirty + validity. */
function fxKnob(diff, knob) {
  const cur = tr.current.freq[diff][knob];
  const def = TRAINER_DEFAULTS[diff]?.[knob];
  const { min, max } = FX_KNOBS[knob];
  const ov = cur !== "";
  const val = ov ? cur : def;
  return {
    def,
    ov,
    val,
    dirty: cur !== tr.baseline.freq[diff][knob],
    bad: !(typeof val === "number" && Number.isFinite(val) && val >= min && val <= max),
  };
}

function fxKnobHtml(diff, knob) {
  const k = fxKnob(diff, knob);
  const meta = FX_KNOBS[knob];
  const unit = knob === "factoryTeamPct" ? "%" : "";
  const attrs = `data-diff="${diff}" data-knob="${knob}"`;
  const name = `${diff === "hell" ? "Hell" : "Elite"} ${meta.label.toLowerCase()}`;
  const describedBy = knob === "factoryTeamPct" ? `fx-meter-${diff}` : `fx-waves-${diff}`;
  const tick = fxCue.tick?.id === `${diff}:${knob}` ? (fxCue.tick.dir > 0 ? " is-tick-up" : " is-tick-down") : "";
  const ripple = fxCue.ripple === `${diff}:${knob}` ? " is-reset" : "";
  return `<div class="fx-knob${k.dirty ? " is-dirty" : ""}${k.bad ? " is-bad" : ""}${tick}${ripple}">
    <div class="fx-stepper">
      <button type="button" class="fx-step" data-fx-step="-1" ${attrs} aria-label="${esc(`Decrease ${name}`)}"${!k.bad && k.val <= meta.min ? " disabled" : ""}>−</button>
      <input type="number" class="tr-knob fx-knob-in" ${attrs} min="${meta.min}" max="${meta.max}" step="1" value="${esc(k.val)}" aria-label="${esc(`${name} (${meta.unit})`)}" aria-describedby="${describedBy}"${k.bad ? ' aria-invalid="true"' : ""} />
      <button type="button" class="fx-step" data-fx-step="1" ${attrs} aria-label="${esc(`Increase ${name}`)}"${!k.bad && k.val >= meta.max ? " disabled" : ""}>+</button>
    </div>
    <span class="fx-knob-unit">${meta.unit}</span>
    ${
      k.ov
        ? `<button type="button" class="tr-reset fx-reset" ${attrs} data-tip="Custom value (game default ${k.def}${unit}). Click to go back to the default.">${k.bad ? "" : `<b class="fx-delta fx-num">${fxDelta(k)}</b>`}<span class="fx-reset-ico" aria-hidden="true">↺</span>Default ${k.def}${unit}</button>`
        : `<span class="fx-default" data-tip="Using the game default. Change the number to override it.">Default</span>`
    }
  </div>`;
}

/** Waves 1–30: which ones the cadence forces a trainer on (boss waves keep their own fight). */
function fxWaveStripHtml(diff) {
  const k = fxKnob(diff, "trainerCadence");
  const n = k.val;
  const ok = !k.bad && Number.isInteger(n);
  let pips = "";
  const forced = [];
  // After a stepper tick, the waves that just became forced pop in.
  const from = fxCue.tick?.id === `${diff}:trainerCadence` ? fxCue.tick.from : null;
  const was = w => Number.isInteger(from) && from >= 1 && w % from === 0;
  for (let w = 1; w <= 30; w++) {
    const boss = w % 10 === 0;
    const on = ok && !boss && w % n === 0;
    if (on) {
      forced.push(w);
    }
    pips += `<i class="fx-pip${boss ? " is-boss" : on ? ` is-on${from !== null && !was(w) ? " is-new" : ""}` : ""}"></i>`;
  }
  const tip = ok
    ? `Forced trainer waves in 1–30: ${forced.join(", ") || "none"}. Every 10th wave is a boss and keeps its own battle.`
    : "Enter a whole number from 1 to 50.";
  return `<div class="fx-waves${ok ? "" : " is-bad"}" data-tip-title="Waves 1–30" data-tip="${esc(tip)}">
    <div class="fx-pips">${pips}</div>
    <div class="fx-waves-axis" id="fx-waves-${diff}"${ok ? "" : ' role="alert"'}>${ok ? "<span>1</span><span>10</span><span>20</span><span>30</span>" : "<b>Enter 1–50</b>"}</div>
  </div>`;
}

/** Plain-language odds for the factory-team chance. */
function fxChanceText(pct) {
  if (!(typeof pct === "number" && pct >= 0 && pct <= 100)) {
    return "Enter 0–100";
  }
  if (pct === 0) {
    return "Off · no factory teams";
  }
  if (pct === 100) {
    return "Every regular trainer";
  }
  return `≈ 1 in ${Math.max(1, Math.round(100 / pct))} regular trainers`;
}

function fxChanceMeterHtml(diff) {
  const k = fxKnob(diff, "factoryTeamPct");
  const w = k.bad ? 0 : Math.max(0, Math.min(100, k.val));
  const from = fxCue.tick?.id === `${diff}:factoryTeamPct` ? fxCue.tick.from : null;
  const p0 = typeof from === "number" && from >= 0 && from <= 100 ? `;--p0:${from / 100}` : "";
  return `<div class="fx-meter${k.bad ? " is-bad" : ""}${p0 ? " is-moved" : ""}" style="--p:${w / 100}${p0}"><span class="fx-meter-bar"><i></i></span><span class="fx-meter-txt" id="fx-meter-${diff}"${k.bad ? ' role="alert"' : ""}>${fxChanceText(k.bad ? Number.NaN : k.val)}</span></div>`;
}

// Move catalog for the set editor: MOVE_SET keys (what the game resolves) with the
// rich display name / type / category / power. Some keys keep the apostrophe as
// "_S_" (FOREST_S_CURSE), others drop it (KINGS_SHIELD), so match both spellings.
const fxStrip = s =>
  String(s || "")
    .toUpperCase()
    .replace(/['’]/g, "")
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
let fxMoveCache = null;
function fxMoveCatalog() {
  const n = MOVE_SET.size + moveById.size;
  if (fxMoveCache?.n === n) {
    return fxMoveCache;
  }
  const rich = new Map();
  const stockNames = new Set();
  for (const m of moveById.values()) {
    if (m.isCustom) {
      continue;
    }
    rich.set(moveNameToEnumKey(m.name), m);
    rich.set(fxStrip(m.name), m);
    stockNames.add(
      String(m.name || "")
        .trim()
        .toLowerCase(),
    );
  }
  for (const m of moveById.values()) {
    if (!m.isCustom) {
      continue;
    }
    if (m.constKey) {
      rich.set(m.constKey, m);
    }
    const k1 = moveNameToEnumKey(m.name);
    if (k1 && !rich.has(k1)) {
      rich.set(k1, m);
    }
  }
  const info = new Map();
  const byName = new Map();
  for (const key of MOVE_SET) {
    const m = rich.get(key) || rich.get(fxStrip(key)) || null;
    const rawName = m?.name || prettify(key).replace(/\s+/g, " ");
    const collides = Boolean(m?.isCustom && stockNames.has(rawName.toLowerCase()));
    const name = collides ? `${rawName} [Custom]` : rawName;
    info.set(key, {
      name,
      type: m?.type || "",
      category: m?.category || "",
      power: m?.power ?? -1,
      isCustom: Boolean(m?.isCustom),
    });
    if (!byName.has(name.toLowerCase())) {
      byName.set(name.toLowerCase(), key);
    }
  }
  fxMoveCache = { n, info, byName };
  return fxMoveCache;
}

/** Typed text (display name or enum key) → the MOVE_SET key it means (normalized key when unknown). */
function fxMoveKey(text) {
  const t = String(text || "").trim();
  if (!t) {
    return "";
  }
  const k1 = moveNameToEnumKey(t);
  if (MOVE_SET.has(k1)) {
    return k1;
  }
  const k2 = fxStrip(t);
  if (MOVE_SET.has(k2)) {
    return k2;
  }
  return fxMoveCatalog().byName.get(t.toLowerCase()) || k1;
}

function fxMoveLabel(key) {
  return key ? fxMoveCatalog().info.get(key)?.name || prettify(key).replace(/\s+/g, " ") : "";
}

function fxMovesDatalistHtml() {
  const names = [...fxMoveCatalog().info.values()].map(m => m.name).sort();
  return `<datalist id="fx-moves-list">${names.map(n => `<option value="${esc(n)}"></option>`).join("")}</datalist>`;
}

/** Ability name + description for one ability slot of a species. */
function fxAbility(speciesConst, slot) {
  const species = spByConst.get(speciesConst);
  const ab = species?.abilities || abil.current[species?.baseConst || speciesConst];
  const id = ab ? (slot === 0 ? ab.ability1 : slot === 1 ? ab.ability2 : ab.hidden) : null;
  const a = id ? abilById.get(id) : null;
  return { name: a?.name || FX_ABIL_SLOTS[slot], desc: a?.description || "" };
}

/** View model of one factory species. */
function fxRow(s, excluded) {
  const out = excluded.has(s.const);
  const sets = effectiveSets(s);
  return {
    s,
    out,
    sets,
    edited: trSets.current[s.const] !== undefined,
    dirty: out !== tr.baseline.excluded.includes(s.const) || !jsonEq(trSets.current[s.const], trSets.baseline[s.const]),
    bst: bstOfConst(s.const),
    sprite: s.slug ? `${SPRITE_BASE}/${s.slug}/front.png` : "",
  };
}

const fxPlural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

function fxSwitchHtml(r, withLabel = false) {
  const flip = fxCue.flip.has(r.s.const) ? " is-flip" : "";
  return `<button type="button" class="fx-switch${r.out ? "" : " is-on"}${flip}" role="switch" aria-checked="${!r.out}" data-facconst="${r.s.const}"
    aria-label="${esc(`${r.s.name} in the factory pool`)}" data-tip="${r.out ? "Excluded: its sets never appear on factory teams. Click to put it back." : "In pool: its sets can appear on factory teams. Click to exclude it."}">
    <span class="fx-switch-track"><span class="fx-switch-knob"></span></span>${withLabel ? `<span class="fx-switch-lbl">${r.out ? "Excluded" : "In pool"}</span>` : ""}
  </button>`;
}

/** Sprite on a recessed pedestal; a missing sprite leaves the pedestal's Poké Ball emblem. */
function fxSpriteHtml(r, size) {
  return r.sprite
    ? `<span class="fx-ped"><img class="fx-spr" src="${r.sprite}" alt="" width="${size}" height="${size}" loading="lazy" onerror="this.parentNode.classList.add('is-missing')" /></span>`
    : `<span class="fx-ped is-missing"><span class="fx-spr"></span></span>`;
}

function fxTileHtml(r) {
  const sel = factorySelected === r.s.const;
  const cls = `factory-item fx-tile${r.out ? " is-out" : ""}${r.dirty ? " is-dirty" : ""}${sel ? " is-sel" : ""}${fxCue.flip.has(r.s.const) ? " is-flip" : ""}`;
  const setsTxt = r.sets.length === 0 ? "No sets" : fxPlural(r.sets.length, "set");
  return `<div class="${cls}">
    <button type="button" class="fx-open" data-facopen="${r.s.const}" aria-pressed="${sel}" aria-label="${esc(`Edit ${r.s.name} sets`)}">
      ${fxSpriteHtml(r, 40)}
      <span class="fx-tile-txt">
        <span class="fx-tile-name">${esc(r.s.name)}${r.edited ? '<svg class="fx-edited-ico" viewBox="0 0 12 12" width="12" height="12" role="img" aria-label="Sets edited"><path d="M8.3 1.3l2.4 2.4-6.6 6.6H1.7V7.9z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>' : ""}${r.dirty ? '<span class="bf-dirty-dot" role="img" aria-label="Unsaved changes"></span>' : ""}</span>
        <span class="fx-tile-meta">${r.out ? '<span class="fx-out-lbl">Excluded</span><span class="fx-sep">·</span>' : ""}<span class="${r.sets.length === 0 ? "is-warn" : ""}">${setsTxt}</span>${r.out ? "" : `<span class="fx-sep">·</span><span>BST ${r.bst || "—"}</span>`}</span>
      </span>
    </button>
    ${fxSwitchHtml(r)}
  </div>`;
}

const FX_WARN_ICO =
  '<svg class="fx-warn-ico" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M6 1 11.2 10.4H.8z" fill="currentColor"/><path d="M6 4.6v2.6M6 8.6v.1" stroke="#1a0a0e" stroke-width="1.3" stroke-linecap="round"/></svg>';
// Move category glyphs (the games' physical burst / special rings / status split disc).
const FX_CAT_ICO = {
  physical:
    '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M6 .8l1.3 3 3.1-1-1.4 2.9 2.2 1.3-3.2.6.3 3.2L6 8.6l-2.3 2.2.3-3.2-3.2-.6L3 5.7 1.6 2.8l3.1 1z" fill="currentColor"/></svg>',
  special:
    '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="4.9" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="6" cy="6" r="2.1" fill="currentColor"/></svg>',
  status:
    '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="4.9" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 1.1a4.9 4.9 0 0 1 0 9.8z" fill="currentColor"/></svg>',
};
const FX_CREST =
  '<svg class="fx-crest" viewBox="0 0 10 12" width="10" height="12" aria-hidden="true"><path d="M5 .6l4.2 1.6v3.6c0 2.7-1.8 4.6-4.2 5.6C2.6 10.4.8 8.5.8 5.8V2.2z" fill="currentColor"/><path d="M5 2.3l2.6 1v2.4c0 1.6-1 2.8-2.6 3.5z" fill="#fff" opacity=".35"/></svg>';

function fxMoveFieldHtml(sc, i, slot, key, dirty = false) {
  const info = key ? fxMoveCatalog().info.get(key) : null;
  const bad = key !== "" && !MOVE_SET.has(key);
  const type = (info?.type || "").toLowerCase();
  const catKey = (info?.category || "").toLowerCase();
  const cat = catKey ? catKey.charAt(0).toUpperCase() + catKey.slice(1) : "";
  const desc = key && !bad ? moveDescFor(key, info?.name) : "";
  const bp = info
    ? `<span class="fx-bp fx-num${info.power > 0 ? "" : " is-none"}">${info.power > 0 ? `${info.power}<small>BP</small>` : "—"}</span>`
    : "";
  const meta = bad
    ? '<span class="fx-move-err">Unknown move</span>'
    : info
      ? `${info.type ? `<span class="fx-type">${FX_CREST}${esc(info.type)}</span>` : ""}${cat ? `<span class="fx-cat is-${catKey}" role="img" aria-label="${cat}">${FX_CAT_ICO[catKey] || ""}</span>` : ""}${bp}`
      : '<span class="fx-move-empty">Empty slot</span>';
  return `<div class="fx-move${bad ? " is-bad" : ""}${key ? "" : " is-empty"}${type && !bad ? " is-typed" : ""}${dirty ? " is-dirty" : ""}"${type ? ` style="--fx-type:var(--bf-t-${type})"` : ""}>
    <input class="set-move fx-move-in" list="fx-moves-list" data-setconst="${sc}" data-setidx="${i}" data-slot="${slot}" value="${esc(fxMoveLabel(key))}" placeholder="Move ${slot + 1}" spellcheck="false" autocomplete="off" aria-label="Set ${i + 1}, move ${slot + 1}${dirty ? " (unsaved)" : ""}"${bad ? ' aria-invalid="true"' : ""} />
    <span class="fx-move-meta"${desc ? ` data-tip-title="${esc(`${info?.name || ""}${cat ? ` · ${cat}` : ""}`)}" data-tip="${esc(desc)}"` : bad ? ' data-tip="The game doesn\'t know this move. Pick one from the suggestions while typing."' : ""}>${meta}</span>
    ${dirty ? '<span class="bf-dirty-dot fx-move-dot" role="img" aria-label="Unsaved change"></span>' : ""}
  </div>`;
}

/** `base` = the saved set at this index (undefined for a set added since the last save). */
function fxSetHtml(s, set, i, base) {
  const sc = s.const;
  const filled = set.moves.filter(Boolean).length;
  const ab = fxAbility(sc, set.abilitySlot);
  const setDirty =
    !base
    || !jsonEq(
      { moves: set.moves, abilitySlot: set.abilitySlot },
      { moves: base.moves, abilitySlot: base.abilitySlot },
    );
  const abDirty = !base || base.abilitySlot !== set.abilitySlot;
  const added = fxCue.added === `${sc}:${i}` ? " is-added" : "";
  return `<div class="fx-set${filled === 0 ? " is-bad" : ""}${setDirty ? " is-dirty" : ""}${added}" data-setidx="${i}">
    <div class="fx-set-head">
      <span class="fx-set-n">Set ${i + 1}${setDirty ? '<span class="bf-dirty-dot" role="img" aria-label="Unsaved changes"></span>' : ""}</span>
      <label class="fx-abil${set.abilitySlot === 2 ? " is-hidden" : ""}"><img class="fx-abil-seal" src="./assets/ui/seal-${set.abilitySlot === 2 ? "amethyst" : "emerald"}.webp" alt="" width="20" height="20" /><span class="fx-abil-lbl">Ability</span>
        <select class="set-slot fx-abil-sel${abDirty ? " is-dirty" : ""}" data-setconst="${sc}" data-setidx="${i}" aria-label="Set ${i + 1} ability">
          ${[0, 1, 2].map(a => `<option value="${a}"${set.abilitySlot === a ? " selected" : ""}>${esc(fxAbility(sc, a).name)} (${FX_ABIL_SLOTS[a]})</option>`).join("")}
        </select>
      </label>
      ${ab.desc ? `<span class="fx-qm is-lg" tabindex="0" role="note" aria-label="${esc(`${ab.name}: ${ab.desc}`)}" data-tip-title="${esc(ab.name)}" data-tip="${esc(ab.desc)}">?</span>` : ""}
      ${filled === 0 ? `<span class="fx-set-warn" role="alert">${FX_WARN_ICO}Needs at least 1 move to save</span>` : ""}
      <button type="button" class="set-del fx-icon-btn is-danger" data-setconst="${sc}" data-setidx="${i}" aria-label="Delete set ${i + 1}" data-tip="Delete set ${i + 1} (click twice)">✕</button>
    </div>
    <div class="fx-moves">${[0, 1, 2, 3].map(slot => fxMoveFieldHtml(sc, i, slot, set.moves[slot] || "", Boolean(base) && (base.moves[slot] || "") !== (set.moves[slot] || ""))).join("")}</div>
  </div>`;
}

/** The set editor for one species (`.set-panel` is an E2E contract). */
function setPanelHtml(r, hidden = false, arriving = false) {
  const { s, sets, edited, out } = r;
  const saved = trSets.baseline[s.const] ?? s.setsDetail ?? [];
  const banners = [];
  if (hidden) {
    banners.push(
      `<div class="fx-banner is-note"><span><b>Not in the current list.</b> ${esc(s.name)} doesn't match the search or filter, but you can keep editing it.</span><button type="button" class="fx-btn is-sm" data-fx-clear>Show all species</button></div>`,
    );
  }
  if (out) {
    banners.push(
      `<div class="fx-banner is-out"><b>Excluded from the pool.</b> ${
        edited
          ? "Heads-up: the game still uses <i>edited</i> sets of an excluded species. Restore the shipped sets to remove it completely."
          : "Its sets are kept but never appear on factory teams."
      }</div>`,
    );
  }
  if (sets.length === 0) {
    banners.push(
      `<div class="fx-banner is-warn"><b>No sets.</b> ${esc(s.name)} can't appear on factory teams until it has at least one set.</div>`,
    );
  }
  return `<section class="set-panel fx-editor${out ? " is-out" : ""}${hidden ? " is-hidden-sel" : ""}${arriving ? " is-arriving" : ""}" aria-label="${esc(`${s.name} factory sets`)}">
    <header class="fx-ed-head">
      ${fxSpriteHtml(r, 64)}
      <div class="fx-ed-id">
        <span class="fx-ed-kick" tabindex="0" data-tip-title="What a set is" data-tip="${esc(FX_SET_TIP)}"><span class="fx-sec-n">3</span><span class="bf-kicker">Battle Factory sets</span><i class="fx-qm" aria-hidden="true">?</i></span>
        <h3 class="fx-ed-name">${esc(s.name)}</h3>
        <span class="fx-ed-meta"><span class="fx-num" data-tip="Base stat total. Factory teams draw species whose BST suits the wave: weak early, strong late.">BST ${r.bst || "—"}</span><span class="fx-sep">·</span><span data-tip="Each set is its own entry in the pool, so a species with more sets is picked more often.">${fxPlural(sets.length, "set")}</span><span class="fx-sep">·</span>${
          edited
            ? '<span class="fx-tag is-edited" data-tip="These sets replace the shipped ones in game">Edited</span>'
            : '<span class="fx-tag" data-tip="The sets that ship with the game">Shipped</span>'
        }</span>
      </div>
      <div class="fx-ed-actions">
        ${fxSwitchHtml(r, true)}
        ${edited ? `<button type="button" class="set-reset fx-btn is-ghost" data-setconst="${s.const}" data-tip="Discard the edits and use the shipped sets again">↺ Shipped sets</button>` : '<span class="fx-btn is-ghost fx-reset-ph" aria-hidden="true">↺ Shipped sets</span>'}
        <button type="button" class="set-add fx-btn is-primary" data-setconst="${s.const}">+ Add set</button>
      </div>
    </header>
    ${banners.join("")}
    ${sets.length > 0 ? `<div class="fx-sets">${sets.map((set, i) => fxSetHtml(s, set, i, saved[i])).join("")}</div>` : ""}
    <footer class="fx-ed-foot"><span class="bf-kicker">Every factory Pokémon</span><ul class="fx-facts">${FX_FACTS.map(([k, v]) => `<li><span>${k}</span><b>${v}</b></li>`).join("")}</ul></footer>
    ${fxMovesDatalistHtml()}
  </section>`;
}

const FX_SET_TIP =
  "A factory set is one ready-made battler: 4 moves and 1 of the species' abilities. When a factory team is rolled, each member uses one of its species' sets.";
const FX_INTRO =
  "On Elite and Hell, some regular trainers swap their usual team for a Battle Factory team: Pokémon drawn from the species pool, each using one of its prebuilt sets.";
const FX_STEPS = [
  [
    "pacing",
    "Pacing",
    "how often",
    "1 · Set the pacing",
    "How often Elite & Hell force a trainer battle, and what share of those trainers field a factory team.",
  ],
  [
    "pool",
    "Pool",
    "who appears",
    "2 · Curate the pool",
    "Switch species in or out. Excluded species never appear on factory teams.",
  ],
  [
    "sets",
    "Sets",
    "moves & ability",
    "3 · Edit the sets",
    "Pick a species, then edit its sets: 4 moves and 1 ability each.",
  ],
];

/** One difficulty's pacing as a gauntlet card: the read-out doubles as the toggle of the pacing table. */
function fxPaceSumHtml(d) {
  const c = fxKnob(d.diff, "trainerCadence");
  const p = fxKnob(d.diff, "factoryTeamPct");
  const v = (k, txt, bad) => (k.bad ? `<b class="fx-pace-bad">${bad}</b>` : txt);
  const delta = k => (k.ov && !k.bad ? `<i class="fx-delta fx-num">${fxDelta(k)}</i>` : "");
  const tip = `${c.bad ? "Trainer cadence needs a whole number from 1 to 50." : `A trainer battle is forced every ${c.val} waves.`} ${p.bad ? "Factory team chance needs 0–100%." : `${fxChanceText(p.val)} field a factory team.`}`;
  // Overrides show as delta badges; unsaved edits make the whole card glow champagne.
  const state = c.dirty || p.dirty ? " Unsaved change." : c.ov || p.ov ? " Custom values, saved." : "";
  const act = fxPacingOpen ? "Click to hide the pacing table." : "Click to edit.";
  return `<button type="button" class="fx-pace t-${d.diff}${c.bad || p.bad ? " is-bad" : ""}${c.dirty || p.dirty ? " is-dirty" : ""}" data-fx-pacing="${d.diff}" aria-expanded="${fxPacingOpen}" aria-controls="fx-pacing" aria-label="${esc(`${d.title} pacing. ${tip}${state} ${act}`)}" data-tip-title="${d.title} pacing" data-tip="${esc(`${tip}${state} ${act}`)}">
    <img src="./assets/ui/${d.crest}" alt="" width="24" height="24" /><span class="fx-pace-name">${d.title}</span>
    <span class="fx-pace-v">${v(c, `<small>every</small><b class="fx-num">${c.val}</b><small>waves</small>${delta(c)}`, "cadence invalid")}</span><span class="fx-pace-v">${v(p, `<b class="fx-num">${p.val}%</b><small>factory</small>${delta(p)}`, "chance invalid")}</span><span class="fx-chev" aria-hidden="true"></span>
  </button>`;
}

/** Orientation (3 steps, details on hover) + pacing summary in one compact strip. */
function fxStripHtml() {
  const steps = FX_STEPS.map(
    ([jump, short, cap, title, tip], i) =>
      `<li><button type="button" class="fx-step-chip" data-fx-jump="${jump}" data-tip-title="${title}" data-tip="${esc(tip)}"${jump === "pacing" ? ` aria-expanded="${fxPacingOpen}" aria-controls="fx-pacing"` : ""}><span class="fx-sec-n">${i + 1}</span><span class="fx-step-txt"><b>${short}</b><small>${cap}</small></span></button></li>`,
  ).join("");
  return `<section class="fx-strip" aria-label="Battle Factory">
    <span class="fx-howto" tabindex="0" role="note" aria-label="${esc(`How it works: ${FX_INTRO}`)}" data-tip-title="How the Battle Factory works" data-tip="${esc(FX_INTRO)}"><i class="fx-howto-coin" aria-hidden="true">?</i></span>
    <ol class="fx-steps">${steps}</ol>
    <span class="fx-grow"></span>
    <div class="fx-pace-sum" role="group" aria-label="Encounter pacing, Elite and Hell">${FX_DIFFS.map(fxPaceSumHtml).join("")}</div>
  </section>`;
}

/** The expanded pacing editor: one rim-lit gauntlet card per difficulty. */
function fxPacingHtml(opening = false) {
  const lbl = knob =>
    `<span class="fx-knob-lbl" tabindex="0" data-tip-title="${FX_KNOBS[knob].label}" data-tip="${esc(FX_KNOBS[knob].tip)}">${FX_KNOBS[knob].label}<i class="fx-qm" aria-hidden="true">?</i></span>`;
  return `<section class="fx-sec fx-pacing${opening ? " is-opening" : ""}" id="fx-pacing">
    <header class="fx-sec-head"><h2 class="fx-sec-title"><span class="fx-sec-n">1</span>Encounter pacing</h2><span class="fx-sec-sub">Elite &amp; Hell only · Youngster and Ace keep standard pacing and never field factory teams</span><span class="fx-grow"></span><button type="button" class="fx-btn is-sm is-ghost fx-pace-hide" data-fx-pacing aria-expanded="true" aria-controls="fx-pacing">Hide<span class="fx-chev" aria-hidden="true"></span></button></header>
    <div class="fx-gauntlets">
      ${FX_DIFFS.map(d => {
        const dirty = fxKnob(d.diff, "trainerCadence").dirty || fxKnob(d.diff, "factoryTeamPct").dirty;
        return `<div class="fx-gauntlet t-${d.diff}" role="group" aria-label="${d.title} pacing">
        <h3 class="fx-diff"><img src="./assets/ui/${d.crest}" alt="" width="28" height="28" />${d.title}${dirty ? '<span class="bf-dirty-dot" role="img" aria-label="Unsaved changes"></span>' : ""}</h3>
        <div class="fx-gauntlet-knob">${lbl("trainerCadence")}${fxKnobHtml(d.diff, "trainerCadence")}${fxWaveStripHtml(d.diff)}</div>
        <div class="fx-gauntlet-knob">${lbl("factoryTeamPct")}${fxKnobHtml(d.diff, "factoryTeamPct")}${fxChanceMeterHtml(d.diff)}</div>
      </div>`;
      }).join("")}
    </div>
  </section>`;
}

function fxToolbarHtml(ctx) {
  const { counts, qCounts } = ctx;
  const filters = [
    ["all", "All", qCounts.all],
    ["in", "In pool", qCounts.in],
    ["out", "Excluded", qCounts.out],
    ["edited", "Edited sets", qCounts.edited],
  ];
  return `<header class="fx-work-bar">
    <h2 class="fx-sec-title"><span class="fx-sec-n">2</span>Species pool</h2>
    <span class="fx-sec-sub"><b class="fx-num">${counts.in}</b> of ${counts.all} in pool · <b class="fx-num">${counts.poolSets.toLocaleString()}</b> sets</span>
    <span class="fx-grow"></span>
    <div class="fx-seg bf-seg" role="group" aria-label="Filter species">${filters.map(([k, l, n]) => `<button type="button" class="fx-seg-btn bf-chip" data-facfilter="${k}" aria-pressed="${factoryFilter === k}">${l}<span class="bf-chip-n">${n}</span></button>`).join("")}</div>
    <label class="bf-sort"><span>Sort</span><select id="fx-sort" class="bf-select" aria-label="Sort species">${[
      ["name", "Name"],
      ["bst", "Highest BST"],
      ["sets", "Most sets"],
    ]
      .map(([k, l]) => `<option value="${k}"${factorySort === k ? " selected" : ""}>${l}</option>`)
      .join("")}</select></label>
  </header>`;
}

/** List header, only while a search or filter narrows the list: the query + bulk actions on what is shown. */
function fxListHeadHtml(ctx) {
  const { query, canIn, canOut, shown } = ctx;
  return `<div class="fx-list-head">
    ${query ? `<span class="fx-query" data-tip="The header search filters this list. Press / to edit it.">Search <b>“${esc(query)}”</b><button type="button" class="fx-query-x" data-fx-clear-q aria-label="Clear the search">✕</button></span>` : `<span class="fx-list-n"><b class="fx-num">${shown}</b> shown</span>`}
    ${
      shown > 0
        ? `<div class="fx-bulk" role="group" aria-label="Bulk actions on the ${shown} species shown">
      <button type="button" class="fx-btn is-sm is-include" data-fx-bulk="in"${canIn ? "" : " disabled"} data-tip="Put every species shown in the list back into the pool"><svg class="fx-bulk-ico" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M6 2v8M2 6h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>Include all<span class="fx-btn-n fx-num">${canIn}</span></button>
      <button type="button" class="fx-btn is-sm is-danger" data-fx-bulk="out"${canOut ? "" : " disabled"} data-tip="Exclude every species shown in the list"><svg class="fx-bulk-ico" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 6h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>Exclude all<span class="fx-btn-n fx-num">${canOut}</span></button>
    </div>`
        : ""
    }
  </div>`;
}

let fxLastNarrow = "|all"; // search|filter of the previous render, to follow the list when it changes

function renderTrainers(root) {
  const query = ($("#search").value || "").trim();
  const f = query.toLowerCase();
  const excluded = new Set(tr.current.excluded);
  const rows = FACTORY_SPECIES.map(s => fxRow(s, excluded));
  const tally = list => ({
    all: list.length,
    in: list.filter(r => !r.out).length,
    out: list.filter(r => r.out).length,
    edited: list.filter(r => r.edited).length,
  });
  const counts = { ...tally(rows), poolSets: rows.reduce((n, r) => n + (r.out ? 0 : r.sets.length), 0) };
  const matches = f
    ? rows.filter(r => r.s.name.toLowerCase().includes(f) || r.s.const.toLowerCase().includes(f))
    : rows;
  const visible = matches.filter(
    r =>
      factoryFilter === "all"
      || (factoryFilter === "in" && !r.out)
      || (factoryFilter === "out" && r.out)
      || (factoryFilter === "edited" && r.edited),
  );
  if (factorySort === "bst") {
    visible.sort((a, b) => b.bst - a.bst || a.s.name.localeCompare(b.s.name));
  } else if (factorySort === "sets") {
    visible.sort((a, b) => b.sets.length - a.sets.length || a.s.name.localeCompare(b.s.name));
  }
  // Open a species straight away: the first one listed, the only search hit, or the first
  // match after the search/filter changed and hid the open one.
  const narrowKey = `${f}|${factoryFilter}`;
  const selHidden = !visible.some(r => r.s.const === factorySelected);
  if (
    visible.length > 0
    && (factorySelected === null || (visible.length === 1 && f) || (selHidden && narrowKey !== fxLastNarrow))
  ) {
    factorySelected = visible[0].s.const;
  }
  fxLastNarrow = narrowKey;
  const selRow = factorySelected ? rows.find(r => r.s.const === factorySelected) : null;
  const narrowed = Boolean(f) || factoryFilter !== "all";
  const ctx = {
    counts,
    qCounts: tally(matches),
    query,
    narrowed,
    canIn: visible.filter(r => r.out).length,
    canOut: visible.filter(r => !r.out).length,
    shown: visible.length,
  };
  const filterName = { in: "In pool", out: "Excluded", edited: "Edited sets" }[factoryFilter];
  const empty = `<div class="bf-empty fx-empty"><img src="./assets/ui/nav-trainers.webp" alt="" width="40" height="40" /><b>No species match${query ? ` “${esc(query)}”` : ""}${filterName ? ` in ${filterName}` : ""}</b><span>Try another name, or show every species again.</span><button type="button" class="bf-btn is-sm" data-fx-clear>Clear search &amp; filter</button></div>`;
  // Motion: entering the view plays the full entrance; switching species slides the editor in;
  // filter/sort changes re-cascade the list. Other re-renders stay still.
  const entering = !root.querySelector(".fx");
  const selChanged = factorySelected !== fxCue.lastSel;
  const listAnim = entering || fxCue.list;
  const pacingAnim = fxCue.pacing && fxPacingOpen;
  const prevSel = root.querySelector(".fx-tile.is-sel")?.getBoundingClientRect().top;
  const prevPool = root.querySelector("#fx-pool")?.getBoundingClientRect().top;
  const pacingToggled = Boolean(root.querySelector("#fx-pacing")) !== fxPacingOpen;
  const prevSeg = root.querySelector('.fx-seg-btn[aria-pressed="true"]')?.getBoundingClientRect();
  // Keep the list / editor scroll positions across re-renders (a newly opened species starts at its top).
  const listTop = root.querySelector(".fx-list-body")?.scrollTop || 0;
  const edTop = selChanged ? 0 : root.querySelector(".fx-detail")?.scrollTop || 0;
  root.innerHTML = `${pillarSubbarHtml("trainers")}
    <div class="fx${entering ? " is-entering" : ""}">
      ${fxStripHtml()}
      ${fxPacingOpen ? fxPacingHtml(pacingAnim) : ""}
      <section class="fx-work bf-frame" id="fx-pool" aria-label="Species pool and sets">
        ${fxToolbarHtml(ctx)}
        <div class="fx-panes">
          <div class="fx-list" role="group" aria-label="Factory species (${visible.length} shown)">${narrowed ? fxListHeadHtml(ctx) : ""}<div class="fx-list-body${listAnim ? " is-cascade" : ""}">${visible.map(fxTileHtml).join("") || empty}</div></div>
          <div class="fx-detail">${selRow ? setPanelHtml(selRow, !visible.includes(selRow), entering || selChanged) : '<div class="bf-empty fx-ed-none"><b>No species to edit</b></div>'}</div>
        </div>
      </section>
    </div>`;
  const list = root.querySelector(".fx-list-body");
  if (list) {
    list.scrollTop = listTop;
  }
  const detail = root.querySelector(".fx-detail");
  if (detail) {
    detail.scrollTop = edTop;
  }
  // The strip drops its step captions, then the step names, only when the live read-outs need the room.
  const strip = root.querySelector(".fx-strip");
  for (const tight of ["is-tight", "is-tighter"]) {
    if (!strip || strip.scrollWidth <= strip.clientWidth) {
      break;
    }
    strip.classList.add(tight);
  }
  // FLIP glides: the gold selection rail slides from the old tile to the new one, and the filter
  // thumb from the old segment to the new one (transform only, on their ::before).
  if (!entering) {
    // FLIP: opening / closing the pacing table glides the pool instead of teleporting it.
    const pool = root.querySelector("#fx-pool");
    const poolDy = prevPool === undefined || !pool ? 0 : prevPool - pool.getBoundingClientRect().top;
    if (pacingToggled && Math.abs(poolDy) > 1 && typeof pool.animate === "function" && !fxReduced()) {
      pool.animate([{ transform: `translateY(${poolDy}px)` }, { transform: "none" }], {
        duration: 300,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
      });
    }
    const sel = root.querySelector(".fx-tile.is-sel");
    const dy = prevSel === undefined || !sel ? 0 : prevSel - sel.getBoundingClientRect().top;
    if (selChanged && dy && Math.abs(dy) < (list?.clientHeight || 0)) {
      fxGlide(sel, [{ transform: `translateY(${dy}px)` }, { transform: "none" }]);
    }
    const seg = root.querySelector('.fx-seg-btn[aria-pressed="true"]');
    const now = seg?.getBoundingClientRect();
    if (prevSeg && now && Math.abs(prevSeg.left - now.left) > 1) {
      const sx = prevSeg.width / now.width;
      fxGlide(seg, [{ transform: `translateX(${prevSeg.left - now.left}px) scaleX(${sx})` }, { transform: "none" }]);
    }
  }
  fxCue.lastSel = factorySelected;
  fxCue.list = false;
  fxCue.pacing = false;
  fxCue.flip.clear();
  fxCue.tick = null;
  fxCue.ripple = "";
  fxCue.added = "";
}

function fxGlide(el, frames) {
  if (typeof el.animate === "function" && !fxReduced()) {
    el.animate(frames, { duration: 300, easing: "cubic-bezier(0.16, 1, 0.3, 1)", pseudoElement: "::before" });
  }
}

// ---- Factory SET editor -------------------------------------------------------
/** The sets currently shown for a species: the override if present, else shipped. */
function effectiveSets(s) {
  return trSets.current[s.const] ?? s.setsDetail ?? [];
}

/** Re-render after the browser has moved focus, then restore focus to the same control. */
function fxRenderKeepFocus() {
  setTimeout(() => {
    const a = document.activeElement;
    let sel = null;
    if (a?.closest?.(".fx")) {
      sel = a.id
        ? `#${a.id}`
        : `${a.tagName.toLowerCase()}.${a.classList[0]}${[...a.attributes]
            .filter(x => x.name.startsWith("data-") && x.name !== "data-tip" && x.name !== "data-tip-title")
            .map(x => `[${x.name}="${CSS.escape(x.value)}"]`)
            .join("")}`;
    }
    render();
    if (sel) {
      document.querySelector(`.fx ${sel}`)?.focus();
    }
  }, 0);
}

/** Toggle pool membership for a list of species consts (`out` = exclude). */
function fxSetExcluded(consts, out) {
  const set = new Set(tr.current.excluded);
  for (const c of consts) {
    if (out) {
      set.add(c);
    } else {
      set.delete(c);
    }
  }
  tr.current.excluded = [...set].sort();
}

/** Species consts currently listed (same search + filter as renderTrainers). */
function fxVisibleConsts() {
  return [...document.querySelectorAll(".fx [data-facopen]")].map(b => b.dataset.facopen);
}

// Header Undo for the factory: snapshot the whole factory state before an edit; the entry is
// pushed only when the state actually changed.
let fxUndoPending = null; // snapshot taken at the first keystroke of a typed edit
function fxSnapshot() {
  return JSON.stringify({ t: tr.current, s: trSets.current });
}
function fxPushUndo(before, label) {
  if (before === fxSnapshot()) {
    return;
  }
  pushUndo("trainers", label, () => {
    const b = JSON.parse(before);
    tr.current = b.t;
    trSets.current = b.s;
    return false;
  });
}
function fxCommitUndo(label) {
  if (fxUndoPending !== null) {
    fxPushUndo(fxUndoPending, label);
    fxUndoPending = null;
  }
}
function fxMoveUndoLabel(el) {
  const name = FACTORY_SPECIES.find(s => s.const === el.dataset.setconst)?.name || "Factory";
  return `${name} set ${Number(el.dataset.setidx) + 1}`;
}

/** Battle Factory click actions; true when handled. */
function onFactoryClick(e) {
  const t = e.target;
  const before = fxSnapshot();
  const what = t.closest("[data-facconst], .set-del, .set-add, .set-reset, [data-fx-step], .tr-reset, [data-fx-bulk]");
  if (what) {
    const name = FACTORY_SPECIES.find(s => s.const === (what.dataset.facconst || what.dataset.setconst))?.name;
    const label = what.matches("[data-fx-bulk]")
      ? `${what.dataset.fxBulk === "out" ? "Exclude" : "Include"} shown species`
      : what.matches("[data-fx-step], .tr-reset")
        ? `${what.dataset.diff === "hell" ? "Hell" : "Elite"} ${FX_KNOBS[what.dataset.knob]?.label.toLowerCase()}`
        : what.matches("[data-facconst]")
          ? `${name} pool membership`
          : `${name} sets`;
    // Runs after this handler's synchronous mutation (re-renders are synchronous or a 0ms timer that does not mutate).
    queueMicrotask(() => fxPushUndo(before, label));
  }
  const sw = t.closest("[data-facconst]");
  if (sw) {
    const c = sw.dataset.facconst;
    fxSetExcluded([c], !tr.current.excluded.includes(c));
    fxCue.flip.add(c);
    render();
    return true;
  }
  const setDel = t.closest(".set-del");
  if (setDel) {
    // Two-step delete: the first click arms the button for a moment.
    if (!setDel.classList.contains("is-armed")) {
      setDel.classList.add("is-armed");
      setDel.textContent = "Delete?";
      setTimeout(() => {
        if (setDel.isConnected) {
          setDel.classList.remove("is-armed");
          setDel.textContent = "✕";
        }
      }, 2500);
      return true;
    }
    ensureSetOverride(setDel.dataset.setconst).splice(Number(setDel.dataset.setidx), 1);
    normalizeSetOverride(setDel.dataset.setconst);
    render();
    return true;
  }
  const setAdd = t.closest(".set-add");
  if (setAdd) {
    const sets = ensureSetOverride(setAdd.dataset.setconst);
    sets.push({ moves: ["", "", "", ""], abilitySlot: 0 });
    fxCue.added = `${setAdd.dataset.setconst}:${sets.length - 1}`;
    render();
    document.querySelector(`.fx .set-move[data-setidx="${sets.length - 1}"][data-slot="0"]`)?.focus();
    return true;
  }
  const setReset = t.closest(".set-reset");
  if (setReset) {
    delete trSets.current[setReset.dataset.setconst];
    render();
    return true;
  }
  const open = t.closest("[data-facopen]");
  if (open) {
    const c = open.dataset.facopen;
    factorySelected = c;
    render();
    document.querySelector(`.fx [data-facopen="${c}"]`)?.focus({ preventScroll: true });
    return true;
  }
  const step = t.closest("[data-fx-step]");
  if (step) {
    const { diff, knob } = step.dataset;
    const k = fxKnob(diff, knob);
    const { min, max } = FX_KNOBS[knob];
    const base = Number.isFinite(k.val) ? Math.round(k.val) : k.def;
    const v = Math.max(min, Math.min(max, base + Number(step.dataset.fxStep)));
    tr.current.freq[diff][knob] = v === k.def ? "" : v;
    fxCue.tick = { id: `${diff}:${knob}`, dir: Math.sign(v - base), from: base };
    fxRenderKeepFocus();
    return true;
  }
  const reset = t.closest(".tr-reset");
  if (reset) {
    tr.current.freq[reset.dataset.diff][reset.dataset.knob] = "";
    fxCue.ripple = `${reset.dataset.diff}:${reset.dataset.knob}`;
    render();
    return true;
  }
  const filter = t.closest("[data-facfilter]");
  if (filter) {
    fxCue.list = factoryFilter !== filter.dataset.facfilter;
    factoryFilter = filter.dataset.facfilter;
    render();
    return true;
  }
  const bulk = t.closest("[data-fx-bulk]");
  if (bulk) {
    const out = bulk.dataset.fxBulk === "out";
    const consts = fxVisibleConsts();
    if (out) {
      const excluded = new Set(tr.current.excluded);
      const inPool = FACTORY_SPECIES.filter(s => !excluded.has(s.const)).length;
      const n = consts.filter(c => !excluded.has(c)).length;
      const msg =
        n >= inPool
          ? `Exclude all ${n} species left in the pool? Factory teams would have no Pokémon to draw from.`
          : `Exclude ${n} species from the factory pool?`;
      if ((n >= inPool || n > 25) && !confirm(msg)) {
        return true;
      }
    }
    const was = new Set(tr.current.excluded);
    for (const c of consts) {
      if (was.has(c) !== out) {
        fxCue.flip.add(c);
      }
    }
    fxSetExcluded(consts, out);
    render();
    return true;
  }
  if (t.closest("[data-fx-clear]")) {
    $("#search").value = "";
    factoryFilter = "all";
    render();
    return true;
  }
  if (t.closest("[data-fx-clear-q]")) {
    $("#search").value = "";
    render();
    return true;
  }
  const pacing = t.closest("[data-fx-pacing]");
  if (pacing) {
    fxPacingOpen = !fxPacingOpen;
    fxCue.pacing = fxPacingOpen;
    render();
    // Focus stays on the gauntlet card that was used (the Hide button hands focus to the Elite card).
    document.querySelector(`.fx .fx-pace[data-fx-pacing="${pacing.dataset.fxPacing || "elite"}"]`)?.focus();
    return true;
  }
  const jump = t.closest("[data-fx-jump]");
  if (jump) {
    const to = jump.dataset.fxJump;
    if (to === "pacing") {
      fxCue.pacing = !fxPacingOpen;
      fxPacingOpen = true;
      render();
      document.querySelector(".fx .fx-knob-in")?.focus();
    } else if (to === "pool") {
      (document.querySelector(".fx .fx-tile.is-sel .fx-open") || document.querySelector(".fx .fx-open"))?.focus();
    } else {
      document.querySelector(".fx .fx-move-in")?.focus();
    }
    return true;
  }
  return false;
}

/** Clone the shipped sets into the override slot the first time a species is edited. */
function ensureSetOverride(speciesConst) {
  if (trSets.current[speciesConst] === undefined) {
    const shipped = FACTORY_SPECIES.find(s => s.const === speciesConst)?.setsDetail ?? [];
    trSets.current[speciesConst] = JSON.parse(JSON.stringify(shipped)).map(set => ({
      moves: [...set.moves],
      abilitySlot: set.abilitySlot,
    }));
  }
  return trSets.current[speciesConst];
}

/** An override identical to the shipped sets is no override at all. */
function normalizeSetOverride(speciesConst) {
  const shipped = FACTORY_SPECIES.find(s => s.const === speciesConst)?.setsDetail ?? [];
  if (jsonEq(trSets.current[speciesConst], shipped) && trSets.baseline[speciesConst] === undefined) {
    delete trSets.current[speciesConst];
  }
}

// ---- Game tab (balance knobs) -----------------------------------------------
// Each knob row shows the EFFECTIVE value (override or default) with the same
// default/overridden badge + reset treatment as the Trainers tab. Arrays are
// comma-separated, pair ladders are "a:b, a:b", maps get one sub-row per entry.

const fmtArr = a => a.join(", ");
const fmtPairs = p => p.map(x => `${x[0]}:${x[1]}`).join(", ");

function parseKnobText(knob, text) {
  const t = (text || "").trim();
  if (t === "") {
    return { error: "empty" };
  }
  const nums = v => (/^-?\d+(\.\d+)?$/.test(v) ? Number(v) : Number.NaN);
  if (knob.kind === "pairs") {
    const pairs = t.split(",").map(part => part.split(":").map(s => nums(s.trim())));
    if (pairs.some(p => p.length !== 2 || p.some(Number.isNaN))) {
      return { error: "use a:b pairs separated by commas" };
    }
    return { value: pairs };
  }
  const arr = t.split(",").map(s => nums(s.trim()));
  if (arr.some(Number.isNaN)) {
    return { error: "use numbers separated by commas" };
  }
  return { value: arr };
}

function knobValueError(knob, value) {
  const okNum = v =>
    typeof v === "number"
    && Number.isFinite(v)
    && v >= knob.min
    && v <= knob.max
    && (!knob.integer || Number.isInteger(v));
  const ordered = (vals, ordering) => {
    for (let i = 1; i < vals.length; i++) {
      if (ordering === "asc" ? vals[i] < vals[i - 1] : vals[i] > vals[i - 1]) {
        return false;
      }
    }
    return true;
  };
  const range = `${knob.min}-${knob.max}${knob.integer ? " (whole numbers)" : ""}`;
  if (knob.kind === "scalar") {
    return okNum(value) ? null : `must be ${range}`;
  }
  if (knob.kind === "array") {
    if (!Array.isArray(value) || (knob.length > 0 && value.length !== knob.length)) {
      return `needs exactly ${knob.length} values`;
    }
    if (!value.every(okNum)) {
      return `every value must be ${range}`;
    }
    if (knob.ordering && !ordered(value, knob.ordering)) {
      return knob.ordering === "asc" ? "values must not decrease" : "values must decrease";
    }
    return null;
  }
  if (knob.kind === "pairs") {
    if (!Array.isArray(value) || value.length === 0 || (knob.length > 0 && value.length > knob.length)) {
      return `needs 1-${knob.length} pairs`;
    }
    if (!value.every(p => Array.isArray(p) && p.length === 2 && p.every(okNum))) {
      return `every number must be ${range}`;
    }
    if (
      !ordered(
        value.map(p => p[0]),
        "asc",
      )
      || !ordered(
        value.map(p => p[1]),
        "asc",
      )
    ) {
      return "both columns must increase";
    }
    return null;
  }
  return null;
}

// ---- Balance console (V8) ------------------------------------------------------
// Every knob row shares one grid: kind tile · label + help · inline chart · control ·
// "vs default" status. Arrays and tier matrices use one input per cell (synced into a
// hidden `.bal-text`, which the shared input handler parses); pair ladders use chip
// cells synced the same way; maps keep one `.bal-map` input per entry.
let balFilter = "all"; // all | overridden | unsaved | advanced
let balSpy = null; // { scroller, onScroll, lockUntil } that keeps the section rail in sync with scrolling
let balFlash = null; // { key, entry } of the knob just reset; renderGame plays the reset ripple on it once

function balIsOverridden(knob) {
  const cur = bal.current[knob.key];
  return cur !== undefined && (knob.kind !== "map" || Object.keys(cur).length > 0);
}

function balIsDirty(knob) {
  return !jsonEq(bal.current[knob.key], bal.baseline[knob.key]);
}

function balIsInvalidText(cur) {
  return cur !== null && typeof cur === "object" && !Array.isArray(cur) && "__invalid" in cur;
}

/** Effective value: the override when it parses, else the registry default. */
function balEffective(knob) {
  const cur = bal.current[knob.key];
  if (knob.kind === "map") {
    const out = { ...knob.default };
    for (const [k, v] of Object.entries(cur || {})) {
      if (typeof v === "number" && Number.isFinite(v)) {
        out[k] = v;
      }
    }
    return out;
  }
  if (cur === undefined || balIsInvalidText(cur)) {
    return knob.default;
  }
  return cur;
}

function balNumOk(knob, v) {
  return (
    typeof v === "number"
    && Number.isFinite(v)
    && v >= knob.min
    && v <= knob.max
    && (!knob.integer || Number.isInteger(v))
  );
}

function balFmt(v) {
  return typeof v === "number" && Number.isFinite(v) ? v.toLocaleString("en-US", { maximumFractionDigits: 4 }) : "—";
}

function balRangeText(knob) {
  const u = balUnit(knob);
  return `${u.pre ? `${u.pre} ` : ""}${balFmt(knob.min)}–${balFmt(knob.max)}${u.u ? ` ${u.u}` : ""}${knob.integer ? ", whole numbers" : ""}`;
}

/** Human message for the knob's current override, or null when it is valid / not overridden. */
function balError(knob) {
  return balValueError(knob, bal.current[knob.key]);
}

/** Validation message for a candidate value of a knob (also used to vet community suggestions). */
function balValueError(knob, cur) {
  if (cur === undefined) {
    return null;
  }
  if (balIsInvalidText(cur)) {
    return /(^|,)\s*(:|,|$)|:\s*(,|$)/.test(cur.__invalid) ? "Fill in every cell" : "Use numbers only";
  }
  if (knob.kind === "map") {
    for (const [k, v] of Object.entries(cur || {})) {
      if (!balNumOk(knob, v)) {
        return `${balKeyLabel(k)} must be ${balRangeText(knob)}`;
      }
    }
    return null;
  }
  if (knob.kind === "scalar" && !balNumOk(knob, cur)) {
    const inRange = typeof cur === "number" && cur >= knob.min && cur <= knob.max;
    return inRange && knob.integer ? `Must be a whole number (${balRangeText(knob)})` : `Must be ${balRangeText(knob)}`;
  }
  const msg = knobValueError(knob, cur);
  return msg ? msg[0].toUpperCase() + msg.slice(1) : null;
}

/** Knobs whose current override is invalid; any blocks Save (read by refreshChrome). */
function balInvalidCount() {
  return KNOBS.reduce((n, knob) => n + (balError(knob) ? 1 : 0), 0);
}

/** Cell values to show: the typed text when it does not parse yet, else the effective list. */
function balShownList(knob) {
  const cur = bal.current[knob.key];
  if (balIsInvalidText(cur)) {
    return cur.__invalid.split(",").map(s => s.trim());
  }
  return balEffective(knob);
}

function balShownPairs(knob) {
  const cur = bal.current[knob.key];
  if (balIsInvalidText(cur)) {
    return cur.__invalid.split(",").map(part => {
      const [a = "", b = ""] = part.split(":").map(s => s.trim());
      return [a, b];
    });
  }
  return balEffective(knob);
}

/** "+200" / "−0.15" with a real minus sign. */
function balSigned(d) {
  const r = Math.round(d * 10000) / 10000;
  return `${r > 0 ? "+" : r < 0 ? "−" : "±"}${balFmt(Math.abs(r))}`;
}

/** Status column: quiet at the default; delta, "was X" and the reset control once overridden. */
function balStatusHtml(knob) {
  const u = balUnit(knob);
  const over = balIsOverridden(knob);
  const err = balError(knob);
  const reset = over
    ? `<button type="button" class="bal-reset bk-reset" data-balkey="${esc(knob.key)}" aria-label="Reset ${esc(knob.label)} to the default" data-tip="Back to the game default">↺</button>`
    : "";
  if (!over) {
    return "";
  }
  if (err) {
    return `<span class="bk-st is-bad" data-tip="${esc(err)}"><b>Invalid</b><small>blocks save</small></span>${reset}`;
  }
  const eff = balEffective(knob);
  const def = knob.default;
  let main = "";
  let sub = "";
  let dir = "mix";
  let tip = "";
  if (knob.kind === "scalar" && u.bool) {
    main = eff >= 1 ? "On" : "Off";
    sub = `default ${def >= 1 ? "On" : "Off"}`;
    tip = `Default ${def >= 1 ? "On" : "Off"} → now ${main}`;
  } else if (knob.kind === "scalar") {
    const d = eff - def;
    dir = d > 0 ? "up" : d < 0 ? "down" : "mix";
    main = balSigned(d);
    sub = `was ${balShort(def)}`;
    const pct = def === 0 ? "" : ` (${balSigned((d / Math.abs(def)) * 100).replace(/(\.\d)\d+/, "$1")}%)`;
    tip = `Default ${balFmt(def)} → now ${balFmt(eff)}${pct}`;
  } else if (knob.kind === "array") {
    const changed = eff.map((v, i) => v - def[i]).filter(d => d !== 0);
    dir = changed.every(d => d > 0) ? "up" : changed.every(d => d < 0) ? "down" : "mix";
    main = `${changed.length} of ${def.length}`;
    sub = "overridden";
    tip = `Default ${fmtArr(def)} → now ${fmtArr(eff)}`;
  } else if (knob.kind === "pairs") {
    const changed = eff.filter((p, i) => !def[i] || p[0] !== def[i][0] || p[1] !== def[i][1]).length;
    main = eff.length === def.length ? `${changed} of ${def.length}` : `${def.length} → ${eff.length}`;
    sub = eff.length === def.length ? "overridden" : "pairs";
    tip = `Default ${fmtPairs(def)} → now ${fmtPairs(eff)}`;
  } else {
    const keys = Object.keys(def);
    const changed = keys.filter(k => eff[k] !== def[k]);
    const deltas = changed.map(k => eff[k] - def[k]);
    dir = deltas.every(d => d > 0) ? "up" : deltas.every(d => d < 0) ? "down" : "mix";
    main = `${changed.length} of ${keys.length}`;
    sub = "overridden";
    tip = changed.map(k => `${balKeyLabel(k)}: ${balFmt(def[k])} → ${balFmt(eff[k])}`).join(" · ");
  }
  return `<span class="bk-st is-over is-${dir}" data-tip-title="Overridden" data-tip="${esc(tip)}"><b>${esc(main)}</b><small>${esc(sub)}</small></span>${reset}`;
}

function balKindOf(knob) {
  if (knob.kind === "scalar") {
    return balUnit(knob).bool ? "switch" : "scalar";
  }
  if (knob.kind === "array") {
    return knob.key.startsWith("er.rewards.") && knob.default.length === 10 ? "matrix" : "array";
  }
  return knob.kind;
}

const BAL_KIND_NAMES = {
  switch: "On / off switch",
  scalar: "Single value",
  matrix: "Reward-tier matrix",
  array: "Value list",
  map: "Keyed values",
  pairs: "Breakpoint curve",
};

/** One-line spec of a knob: shape, range, unit, ordering and default. */
function balMetaText(knob) {
  const kind = balKindOf(knob);
  const u = balUnit(knob);
  if (kind === "switch") {
    return `Off / On · default ${knob.default >= 1 ? "On" : "Off"}`;
  }
  if (kind === "scalar") {
    return `${balRangeText(knob)} · default ${u.pre ? `${u.pre} ` : ""}${balFmt(knob.default)}`;
  }
  if (kind === "map") {
    return `${Object.keys(knob.default).length} entries · each ${balRangeText(knob)}`;
  }
  if (kind === "pairs") {
    return `Up to ${knob.length} pairs (${u.x} → ${u.y}) · ${balFmt(knob.min)}–${balFmt(knob.max)} · ascending`;
  }
  const order = knob.ordering === "asc" ? " · must not decrease" : knob.ordering === "desc" ? " · must decrease" : "";
  const ax = balAxis(knob);
  const by = kind === "array" && ax.title !== "Slot" ? ` by ${ax.title.toLowerCase()}` : "";
  return `${knob.default.length} values${by} · each ${balRangeText(knob)}${order}`;
}

function balKindHtml(knob) {
  const kind = balKindOf(knob);
  return `<span class="bk-kind bk-kind-${kind}" data-tip-title="${BAL_KIND_NAMES[kind]}" data-tip="${esc(balMetaText(knob))}">${balKindGlyph(kind)}</span>`;
}

function balLabelHtml(knob, short) {
  const diff = balDifficulty(knob);
  const formulas = (FORMULAS.formulas ?? []).filter(fm => (fm.knobs ?? []).includes(knob.key));
  const fx =
    formulas.length > 0
      ? `<button type="button" class="bk-fx" data-bk-formula="${esc(knob.key)}" aria-label="Open the formula that uses ${esc(knob.label)}" data-tip-title="Used in formula" data-tip="${esc(formulas.map(fm => fm.label).join(" · "))} — open in Stats &amp; Formulas">ƒx</button>`
      : "";
  const adv = knob.advanced
    ? '<span class="bk-adv" data-tip-title="Advanced knob" data-tip="A careless value here reshapes whole runs. The game ignores out-of-range values, but double-check what you type.">Adv</span>'
    : "";
  const tip = `data-tip="${esc(knob.help)}" data-tip-title="${esc(knob.label)}"`;
  const name = short
    ? `${balCrest(diff)}<span class="bk-label" ${tip}>${esc(short)}</span>`
    : `${balCrest(diff)}<span class="bk-label">${esc(knob.label)}</span><span class="bk-info" ${tip} aria-hidden="true"><svg viewBox="0 0 16 16" width="12" height="12"><circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v4M8 4.8v.1"/></svg></span>`;
  return `<div class="klabel"><span class="bk-dot" data-bk-part="dot">${balIsDirty(knob) ? '<span class="bf-dirty-dot" data-tip="Unsaved change"></span>' : ""}</span><div class="bk-name">${name}${adv}${fx}</div>${short ? "" : `<p class="bk-help">${esc(knob.help)}</p><p class="bk-meta">${esc(balMetaText(knob))}</p>`}</div>`;
}

function balInputAttrs(knob) {
  return `min="${knob.min}" max="${knob.max}" step="${knob.integer ? 1 : "any"}"`;
}

function balScalarCtlHtml(knob) {
  const u = balUnit(knob);
  const over = balIsOverridden(knob);
  const cur = bal.current[knob.key];
  const shown = over ? (Number.isFinite(cur) ? cur : "") : knob.default;
  if (u.bool) {
    const on = Number(shown) >= 1;
    return `<div class="bk-ctl"><button type="button" class="bk-switch" role="switch" aria-checked="${on}" data-bk-switch="${esc(knob.key)}" aria-label="${esc(knob.label)}"><span class="bk-switch-track"><span class="bk-switch-thumb"></span></span><span class="bk-switch-txt">${on ? "On" : "Off"}</span></button><input type="hidden" class="bal-num" data-balkey="${esc(knob.key)}" value="${on ? 1 : 0}" /></div>`;
  }
  const err = balError(knob);
  return `<div class="bk-ctl"><label class="bk-field${balIsDirty(knob) ? " is-dirty" : ""}${err ? " is-err" : ""}" data-bk-sync="field">${u.pre ? `<span class="bk-pre">${esc(u.pre)}</span>` : ""}<input type="number" class="bal-num bk-in" data-balkey="${esc(knob.key)}" data-bk-sync="in" ${balInputAttrs(knob)} value="${esc(shown)}" aria-label="${esc(knob.label)}"${err ? ' aria-invalid="true"' : ""} />${u.u ? `<span class="bk-unit">${esc(u.u)}</span>` : ""}</label></div>`;
}

function balCellsHtml(knob, { matrix = false, blockMax = 0 } = {}) {
  const ax = balAxis(knob);
  const shown = balShownList(knob);
  const over = balIsOverridden(knob);
  const cells = shown
    .map((v, i) => {
      const def = knob.default[i];
      const num = v === "" ? Number.NaN : Number(v);
      const chg = over && Number.isFinite(num) && num !== def;
      const bad = over && !balNumOk(knob, num);
      // In the tier matrix the roman shield already names the tier, so a cell's tip only speaks up once it changed.
      const tip =
        matrix && !chg
          ? ""
          : `${ax.title} ${ax.labels[i]} · default ${balFmt(def)}${chg ? ` → ${balFmt(num)} (${balSigned(num - def)})` : ""}`;
      const heat = blockMax > 0 && Number.isFinite(num) ? Math.min(1, num / blockMax).toFixed(2) : "0";
      const input = `<input type="number" class="bal-matrix-cell bk-cin${chg ? " is-chg" : ""}${bad ? " is-bad" : ""}" data-bal-mkey="${esc(knob.key)}" data-bal-midx="${i}" data-bk-sync="c${i}" ${balInputAttrs(knob)} value="${esc(v)}" aria-label="${esc(knob.label)}, ${esc(ax.title)} ${esc(ax.labels[i])}"${bad ? ' aria-invalid="true"' : ""}${tip ? ` data-tip="${esc(tip)}"` : ""}${matrix ? ' data-tip-pos="bottom" tabindex="-1"' : ""} style="--heat:${heat}" />`;
      return matrix
        ? input
        : `<label class="bk-cell"><span class="bk-cell-k">${esc(ax.labels[i])}</span>${input}</label>`;
    })
    .join("");
  return `${cells}<input type="text" class="bal-text" data-balkey="${esc(knob.key)}" value="${esc(shown.join(", "))}" tabindex="-1" aria-hidden="true" hidden />`;
}

function balMapHtml(knob) {
  const u = balUnit(knob);
  const keys = Object.keys(knob.default);
  const eff = balEffective(knob);
  const cur = bal.current[knob.key] || {};
  const max = Math.max(1, ...keys.map(k => (Number.isFinite(eff[k]) ? eff[k] : 0)));
  const leads = keys.map(balMapLead);
  const hasLead = leads.some(Boolean);
  const entries = keys
    .map((k, i) => {
      const over = typeof cur[k] === "number";
      const v = over ? cur[k] : knob.default[k];
      const bad = over && !balNumOk(knob, v);
      const def = knob.default[k];
      const pct = Number.isFinite(v) ? Math.max(2, Math.round((v / max) * 100)) : 0;
      return `<div class="bk-entry${over ? " is-over" : ""}${bad ? " is-bad" : ""}" data-bk-sync="e${i}">
        ${hasLead ? `<span class="bk-entry-lead">${leads[i]}</span>` : ""}
        <span class="bk-entry-k" data-tip-title="${esc(balKeyLabel(k))}" data-tip="Key ${esc(k)} · default ${esc(balFmt(def))}">${esc(balKeyLabel(k))}</span>
        <span class="bk-bar" style="--v:${pct}%" aria-hidden="true"></span>
        <label class="bk-field is-sm">${u.pre ? `<span class="bk-pre">${esc(u.pre)}</span>` : ""}<input type="number" class="bal-map bk-in" data-balkey="${esc(knob.key)}" data-entry="${esc(k)}" data-bk-sync="m${i}" ${balInputAttrs(knob)} value="${esc(Number.isFinite(v) ? v : "")}" aria-label="${esc(knob.label)}: ${esc(balKeyLabel(k))}"${bad ? ' aria-invalid="true"' : ""} />${u.u ? `<span class="bk-unit">${esc(u.u)}</span>` : ""}</label>
        ${over ? `<button type="button" class="bal-map-reset bk-mini-reset" data-balkey="${esc(knob.key)}" data-entry="${esc(k)}" aria-label="Reset ${esc(balKeyLabel(k))} to ${esc(balFmt(def))}" data-tip="Back to the default (${esc(balFmt(def))})">↺ ${esc(balFmt(def))}</button>` : '<span class="bk-mini-reset is-empty" aria-hidden="true"></span>'}
      </div>`;
    })
    .join("");
  return `<div class="bk-body"><div class="bk-map${keys.length > 6 ? " is-many" : ""}${hasLead ? " has-lead" : ""}" style="--rows:${Math.ceil(keys.length / 2)}">${entries}</div></div>`;
}

/** Pair ladder: editable "W20 → 420 BST" chips (synced into a hidden `.bal-text`) beside a step chart. */
function balPairsHtml(knob) {
  const u = balUnit(knob);
  const list = balShownPairs(knob);
  const def = knob.default;
  const over = balIsOverridden(knob);
  const hidden = `<input type="text" class="bal-text" data-balkey="${esc(knob.key)}" value="${esc(list.map(p => `${p[0]}:${p[1]}`).join(", "))}" tabindex="-1" aria-hidden="true" hidden />`;
  const chart = `<div class="bk-chart" data-bk-part="chart">${balStepChartSvg(knob)}</div>`;
  const pairs = list
    .map((p, i) => {
      const chg = over && (!def[i] || Number(p[0]) !== def[i][0] || Number(p[1]) !== def[i][1]);
      const cell = (j, v) =>
        `<input type="number" class="bk-pair-cell" data-pi="${i}" data-pj="${j}" ${balInputAttrs(knob)} value="${esc(v)}" aria-label="${esc(knob.label)} pair ${i + 1} ${j === 0 ? esc(u.x) : esc(u.y)}" />`;
      const del =
        list.length > 1
          ? `<button type="button" class="bk-pair-del" data-bk-pair-del="${i}" aria-label="Remove pair ${i + 1}" data-tip="Remove this breakpoint"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5M7 7v4M9 7v4"/></svg></button>`
          : "";
      const defTxt = def[i] ? `default ${def[i][0]} → ${def[i][1]}` : "new breakpoint";
      return `<div class="bk-pair${chg ? " is-chg" : ""}" data-bk-sync="p${i}" data-tip="${esc(defTxt)}"><span class="bk-pair-u">${esc(u.xShort)}</span>${cell(0, p[0])}<svg class="bk-pair-arrow" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h9.5M8.5 4l4 4-4 4"/></svg>${cell(1, p[1])}<span class="bk-pair-u">${esc(u.yShort)}</span>${del}</div>`;
    })
    .join("");
  const add = `<button type="button" class="bk-pair-add" data-bk-pair-add="${esc(knob.key)}"${list.length >= knob.length ? " disabled" : ""} data-tip="${list.length >= knob.length ? `At most ${knob.length} pairs` : "Append a breakpoint after the last one"}">+ Add pair</button>`;
  return `<div class="bk-body bk-pairs-body"><div class="bk-pairs">${pairs}${add}${hidden}</div>${chart}</div>`;
}

function balRowHtml(knob, opts = {}) {
  const kind = balKindOf(knob);
  const over = balIsOverridden(knob);
  const err = balError(knob);
  const matrix = Boolean(opts.matrix);
  const cls = `knob-row2 bk-row bk-k-${kind}${matrix ? " bk-mxrow" : ""}${balIsDirty(knob) ? " dirty" : ""}${over ? " is-over" : ""}${err ? " is-err" : ""}`;
  let body = "";
  let viz = "";
  if (matrix) {
    body = `<div class="bk-cells bal-matrix-row">${balCellsHtml(knob, { matrix: true, blockMax: opts.blockMax })}</div>`;
    viz = balSparklineSvg(balEffective(knob), knob.default, balSparkMeta(knob));
  } else if (kind === "scalar" || kind === "switch") {
    body = balScalarCtlHtml(knob);
    viz = kind === "switch" ? "" : balGaugeHtml(knob);
  } else if (kind === "array") {
    body = `<div class="bk-body"><div class="bk-cells bal-matrix-row" style="--cells:${knob.default.length}">${balCellsHtml(knob)}</div></div>`;
    viz = balSparklineSvg(balEffective(knob), knob.default, balSparkMeta(knob));
  } else if (kind === "map") {
    body = balMapHtml(knob);
  } else {
    body = balPairsHtml(knob);
  }
  const extra = matrix ? ` data-bk-short="${esc(opts.short || "")}" data-bk-max="${opts.blockMax || 0}"` : "";
  return `<div class="${cls}" data-bk-key="${esc(knob.key)}"${extra}>${matrix ? "" : balKindHtml(knob)}${balLabelHtml(knob, opts.short)}${body}<div class="bk-viz" data-bk-part="viz">${viz}</div><div class="bk-status" data-bk-part="status">${balStatusHtml(knob)}</div><div class="bk-err" data-bk-part="err" role="status">${err ? esc(err) : ""}</div></div>`;
}

/** "Youngster shiny rates" → "Shiny rates"; "Normal Ace vouchers" → "Normal vouchers". */
function balMetricName(knob) {
  const diff = balDifficulty(knob);
  const words = knob.label.split(" ").filter(w => !diff || w.toLowerCase() !== diff[0]);
  const s = words.join(" ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** One reward-tier block (e.g. "Shiny rates"): roman tier crests over one row per difficulty. */
function balMatrixBlockHtml(knobs) {
  const blockMax = Math.max(1, ...knobs.flatMap(k => balEffective(k)));
  const title = balMetricName(knobs[0]);
  const head = `<div class="bk-mx-head"><span class="bk-mx-title">${balKindGlyph("matrix")}<span>${esc(title)}</span><em>${esc(balUnit(knobs[0]).name)}</em></span><span class="bk-mx-tiers">${ROMAN_NUMS.slice(
    0,
    10,
  )
    .map(
      (r, i) =>
        `<span class="bal-roman-shield" data-tip="Reward tier ${r} · equivalent waves ${i * 20 + 1}–${(i + 1) * 20} at the default 20 waves per tier">${r}</span>`,
    )
    .join("")}</span></div>`;
  const rows = knobs
    .map(k => balRowHtml(k, { matrix: true, short: balDifficulty(k)?.[2] || k.label, blockMax }))
    .join("");
  return `<div class="bk-matrix" role="group" aria-label="${esc(title)} by reward tier">${head}${rows}</div>`;
}

function balSectionBodyHtml(knobs) {
  const parts = [];
  let i = 0;
  while (i < knobs.length) {
    if (balKindOf(knobs[i]) === "matrix") {
      const block = [knobs[i]];
      const metric = balMetricName(knobs[i]);
      while (
        i + block.length < knobs.length
        && balKindOf(knobs[i + block.length]) === "matrix"
        && balMetricName(knobs[i + block.length]) === metric
      ) {
        block.push(knobs[i + block.length]);
      }
      parts.push(balMatrixBlockHtml(block));
      i += block.length;
    } else {
      // Single values and switches pair up two per row; lists, keyed tables and curves keep the wide grid.
      const duo = ["scalar", "switch"].includes(balKindOf(knobs[i]));
      const run = [];
      while (
        i < knobs.length
        && balKindOf(knobs[i]) !== "matrix"
        && ["scalar", "switch"].includes(balKindOf(knobs[i])) === duo
      ) {
        run.push(knobs[i]);
        i += 1;
      }
      parts.push(`<div class="bk-ledger${duo ? " is-duo" : ""}">${run.map(k => balRowHtml(k)).join("")}</div>`);
    }
  }
  return parts.join("");
}

function balSectionMeta(knobs) {
  const names = {
    matrix: ["tier matrix", "tier matrices"],
    array: ["list", "lists"],
    scalar: ["value", "values"],
    switch: ["switch", "switches"],
    map: ["keyed table", "keyed tables"],
    pairs: ["curve", "curves"],
  };
  const counts = {};
  for (const k of knobs) {
    const kind = balKindOf(k);
    counts[kind] = (counts[kind] || 0) + 1;
  }
  return Object.keys(names)
    .filter(kind => counts[kind])
    .map(kind => `${counts[kind]} ${names[kind][counts[kind] === 1 ? 0 : 1]}`)
    .join(" · ");
}

function renderGame(root) {
  const rawQuery = ($("#search").value || "").trim();
  const f = rawQuery.toLowerCase();
  statsFormulaQuery = "";
  const order = [...new Set(KNOBS.map(k => k.group))];
  const tally = { all: 0, overridden: 0, unsaved: 0, advanced: 0 };
  const groups = new Map();
  for (const knob of KNOBS) {
    if (f && !`${knob.label} ${knob.key} ${knob.group} ${knob.help}`.toLowerCase().includes(f)) {
      continue;
    }
    const over = balIsOverridden(knob);
    const dirty = balIsDirty(knob);
    tally.all += 1;
    tally.overridden += over ? 1 : 0;
    tally.unsaved += dirty ? 1 : 0;
    tally.advanced += knob.advanced ? 1 : 0;
    if (
      (balFilter === "overridden" && !over)
      || (balFilter === "unsaved" && !dirty)
      || (balFilter === "advanced" && !knob.advanced)
    ) {
      continue;
    }
    if (!groups.has(knob.group)) {
      groups.set(knob.group, []);
    }
    groups.get(knob.group).push(knob);
  }
  const secId = name => `bal-sec-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const visible = order.filter(name => groups.has(name));
  const shownCount = visible.reduce((n, name) => n + groups.get(name).length, 0);
  const chip = (key, label, n) =>
    `<button type="button" class="bf-chip bk-filter" data-bal-filter="${key}" aria-pressed="${balFilter === key}">${label}<span class="bf-chip-n">${n}</span></button>`;
  const chips = `${chip("all", "All", tally.all)}${chip("overridden", "Overridden", tally.overridden)}${chip("unsaved", "Unsaved", tally.unsaved)}${chip("advanced", "Advanced", tally.advanced)}`;
  const query = f
    ? `<span class="bk-query">Matching <q>${esc(rawQuery)}</q><button type="button" class="bf-btn is-ghost is-sm" data-bk-clear>Clear search</button></span>`
    : "";
  const guard =
    '<span class="bk-guard" data-tip-title="Validated twice" data-tip="The editor refuses out-of-range input, and the game ignores any out-of-range override and keeps its default — a bad save cannot break a build."><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l5 2v4c0 3.2-2.1 5.6-5 7-2.9-1.4-5-3.8-5-7v-4z"/><path d="M5.6 8.2l1.7 1.7 3.2-3.4"/></svg>Validated twice</span>';
  const toolbar = `<div class="bk-toolbar"><div class="bk-filters" role="group" aria-label="Filter knobs">${chips}</div>${query}<span class="bk-count">${shownCount} of ${KNOBS.length} knobs</span>${guard}</div>`;
  // The rail always lists every section (dimmed at 0 when a search or filter hides it) so the layout never jumps.
  const firstVisible = visible[0];
  const rail = `<aside class="bal-jump" aria-label="Balance knob sections">
      <div class="bal-jump-head"><span class="bf-kicker">Sections</span><span class="bal-jump-total">${visible.length}</span></div>
      <span class="bal-jump-ind" aria-hidden="true"></span>
      ${order
        .map(name => {
          const knobs = groups.get(name) || [];
          const over = knobs.filter(balIsOverridden).length;
          const dirty = knobs.filter(balIsDirty).length;
          const tip =
            knobs.length > 0
              ? `${balSectionMeta(knobs)}${over ? ` · ${over} overridden` : ""}`
              : "No knobs in this view";
          return `<button type="button" class="bal-jump-btn${name === firstVisible ? " active" : ""}" data-bal-jump="${secId(name)}" data-tip-title="${esc(balGroupLabel(name).label)}" data-tip="${esc(tip)}" data-tip-pos="right"${knobs.length === 0 ? " disabled" : ""}>
            <span class="bal-jump-ico" aria-hidden="true">${balSectionIcon(name)}</span>
            <span class="bal-jump-name">${esc(balGroupLabel(name).label)}</span>
            <span class="bal-jump-cnt">${dirty ? '<span class="bf-dirty-dot" aria-label="Unsaved changes"></span>' : over ? '<span class="bal-jump-mod" aria-label="Has overrides"></span>' : ""}<span>${knobs.length}</span></span>
          </button>`;
        })
        .join("")}
    </aside>`;
  const sections = visible
    .map(name => {
      const knobs = groups.get(name);
      const over = knobs.filter(balIsOverridden).length;
      const dirty = knobs.filter(balIsDirty).length;
      const { label, advanced } = balGroupLabel(name);
      return `<section class="bk-sec" id="${secId(name)}" aria-labelledby="${secId(name)}-t">
        <header class="bk-sec-head">
          <span class="bk-sec-ico" aria-hidden="true">${balSectionIcon(name)}</span>
          <div class="bk-sec-titles">
            <h2 class="bk-sec-title" id="${secId(name)}-t">${esc(label)}${advanced ? '<span class="bk-adv" data-tip-title="Advanced section" data-tip="These curves reshape whole runs. The game ignores out-of-range values, but double-check what you type.">Adv</span>' : ""}</h2>
            <span class="bk-sec-meta">${knobs.length} knob${knobs.length === 1 ? "" : "s"} · ${esc(balSectionMeta(knobs))}</span>
          </div>
          <div class="bk-sec-side">
            ${over ? `<span class="bf-badge is-gold">${over} overridden</span>` : '<span class="bf-badge">All default</span>'}
            ${dirty ? `<span class="bf-badge is-warn">${dirty} unsaved</span><button type="button" class="bf-btn is-sm is-ghost" data-bk-revert="${esc(name)}" data-tip="Undo this section's unsaved edits (back to the last saved values)">Revert</button>` : ""}
          </div>
        </header>
        <div class="bk-sec-body">${balSectionBodyHtml(knobs)}</div>
      </section>`;
    })
    .join("");
  const emptyMsg =
    balFilter !== "all" && !f
      ? `No ${balFilter} knobs — ${balFilter === "advanced" ? "none are marked advanced" : balFilter === "unsaved" ? "nothing has changed since the last save" : "every knob uses the game default"}.`
      : `No knobs match <q>${esc(rawQuery)}</q>${balFilter === "all" ? "" : ` in ${balFilter}`}.`;
  const empty =
    visible.length > 0
      ? ""
      : `<div class="bf-empty bk-empty"><img src="./assets/ui/nav-balance.webp" alt="" width="48" height="48" /><span class="bk-empty-title">${emptyMsg}</span>${f ? `<span class="bk-empty-hint">Search covers knob names, keys, sections and descriptions.</span><button type="button" class="bf-btn is-sm" data-bk-clear>Clear search</button>` : `<button type="button" class="bf-btn is-sm" data-bal-filter="all">Show all ${KNOBS.length} knobs</button>`}</div>`;
  // Entrance motion (row cascade, chart draw) plays once per arrival on the tab, never on in-place re-renders.
  const entering = !root.querySelector(".bal-shell");
  root.innerHTML = `${pillarSubbarHtml("game")}<div class="bal-shell${entering ? " bk-enter" : ""}">
    ${BAL_SVG_DEFS}
    ${rail}
    <div class="bal-deck">${toolbar}${sections}${empty}</div>
  </div>`;
  const shell = root.querySelector(".bal-shell");
  if (entering) {
    setTimeout(() => shell.classList.remove("bk-enter"), 1400);
  }
  if (balFlash) {
    const row = shell.querySelector(`[data-bk-key="${CSS.escape(balFlash.key)}"]`);
    const target = balFlash.entry
      ? row?.querySelector(`[data-entry="${CSS.escape(balFlash.entry)}"]`)?.closest(".bk-entry")
      : row;
    target?.classList.add("bk-flash");
    balFlash = null;
  }
  shell.addEventListener("click", balOnClick);
  shell.addEventListener("input", balOnInput);
  // Header Undo: one entry per committed field edit, restoring the value the knob had when the field took focus.
  let undoBefore = null;
  shell.addEventListener("focusin", e => {
    const key = e.target.closest(".knob-row2")?.dataset.bkKey;
    undoBefore = key
      ? { key, value: bal.current[key] === undefined ? undefined : JSON.parse(JSON.stringify(bal.current[key])) }
      : null;
  });
  shell.addEventListener("change", e => {
    const key = e.target.closest(".knob-row2")?.dataset.bkKey;
    if (!undoBefore || undoBefore.key !== key || jsonEq(bal.current[key], undoBefore.value)) {
      return;
    }
    const { value } = undoBefore;
    undoBefore = {
      key,
      value: bal.current[key] === undefined ? undefined : JSON.parse(JSON.stringify(bal.current[key])),
    };
    pushUndo("game", KNOBS.find(k => k.key === key)?.label || key, () => {
      if (value === undefined) {
        delete bal.current[key];
      } else {
        bal.current[key] = JSON.parse(JSON.stringify(value));
      }
      return false;
    });
  });
  balWatchSections(root);
  balRovingMatrix(shell);
}

/** Each tier matrix is one Tab stop (roving tabindex); arrows walk its I–X grid, Home/End jump along a row. */
function balRovingMatrix(shell) {
  for (const matrix of shell.querySelectorAll(".bk-matrix")) {
    matrix.querySelector(".bk-cin")?.setAttribute("tabindex", "0");
  }
  shell.addEventListener("focusin", e => {
    const cell = e.target.closest(".bk-matrix .bk-cin");
    if (!cell) {
      return;
    }
    for (const other of cell.closest(".bk-matrix").querySelectorAll('.bk-cin[tabindex="0"]')) {
      other.setAttribute("tabindex", "-1");
    }
    cell.setAttribute("tabindex", "0");
  });
  shell.addEventListener("keydown", e => {
    const cell = e.target.closest(".bk-matrix .bk-cin");
    if (!cell || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) {
      return;
    }
    const rows = [...cell.closest(".bk-matrix").querySelectorAll(".bk-cells")].map(row => [
      ...row.querySelectorAll(".bk-cin"),
    ]);
    const r = rows.findIndex(row => row.includes(cell));
    const c = rows[r].indexOf(cell);
    const to = {
      ArrowLeft: [r, c - 1],
      ArrowRight: [r, c + 1],
      ArrowUp: [r - 1, c],
      ArrowDown: [r + 1, c],
      Home: [r, 0],
      End: [r, rows[r].length - 1],
    }[e.key];
    if (!to) {
      return;
    }
    e.preventDefault();
    const next = rows[to[0]]?.[to[1]];
    if (next) {
      next.focus();
      next.select();
    }
  });
}

function balOnInput(e) {
  const el = e.target;
  const row = el.closest(".knob-row2");
  if (!row) {
    return;
  }
  if (el.classList.contains("bk-pair-cell")) {
    const wrap = el.closest(".bk-pairs");
    const pairs = [];
    for (const cell of wrap.querySelectorAll(".bk-pair-cell")) {
      const i = Number(cell.dataset.pi);
      pairs[i] = pairs[i] || ["", ""];
      pairs[i][Number(cell.dataset.pj)] = cell.value.trim();
    }
    const hidden = wrap.querySelector(".bal-text");
    hidden.value = pairs.map(p => `${p[0]}:${p[1]}`).join(", ");
    hidden.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // The shared content-level handler updates `bal` after this listener; refresh the row once it has.
  setTimeout(() => balRefreshRow(row), 0);
}

/** Re-render the derived parts of one knob row in place (status, chart, dirty dot, cell states) without stealing focus. */
function balRefreshRow(row) {
  const knob = row.isConnected ? KNOBS.find(k => k.key === row.dataset.bkKey) : null;
  if (!knob) {
    return;
  }
  const tpl = document.createElement("template");
  tpl.innerHTML = balRowHtml(knob, {
    matrix: row.classList.contains("bk-mxrow"),
    short: row.dataset.bkShort || null,
    blockMax: Number(row.dataset.bkMax) || 0,
  });
  const fresh = tpl.content.firstElementChild;
  for (const part of row.querySelectorAll("[data-bk-part]")) {
    const next = fresh.querySelector(`[data-bk-part="${part.dataset.bkPart}"]`);
    if (next && !part.contains(document.activeElement)) {
      part.innerHTML = next.innerHTML;
    }
  }
  for (const el of row.querySelectorAll("[data-bk-sync]")) {
    const next = fresh.querySelector(`[data-bk-sync="${el.dataset.bkSync}"]`);
    if (next) {
      el.className = next.className;
      if (next.dataset.tip) {
        el.dataset.tip = next.dataset.tip;
      } else {
        delete el.dataset.tip;
      }
      if (next.hasAttribute("aria-invalid")) {
        el.setAttribute("aria-invalid", "true");
      } else {
        el.removeAttribute("aria-invalid");
      }
    }
  }
  const keep = [...row.classList].filter(c => c.startsWith("sug-"));
  row.className = fresh.className;
  row.classList.add(...keep);
}

function balOnClick(e) {
  const t = e.target;
  const reset = t.closest(".bal-reset, .bal-map-reset");
  if (reset) {
    // The content-level handler performs the reset and re-renders; mark the row so the ripple plays there.
    balFlash = { key: reset.dataset.balkey, entry: reset.dataset.entry || "" };
    return;
  }
  const filter = t.closest("[data-bal-filter]");
  if (filter) {
    balFilter = filter.dataset.balFilter;
    render();
    return;
  }
  if (t.closest("[data-bk-clear]")) {
    $("#search").value = "";
    balFilter = "all";
    render();
    return;
  }
  const sw = t.closest("[data-bk-switch]");
  if (sw) {
    const input = sw.parentElement.querySelector(".bal-num");
    input.value = sw.getAttribute("aria-checked") === "true" ? "0" : "1";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    render();
    return;
  }
  const add = t.closest("[data-bk-pair-add]");
  const del = t.closest("[data-bk-pair-del]");
  if (add || del) {
    const knob = KNOBS.find(k => k.key === (add || del).closest(".knob-row2").dataset.bkKey);
    const list = balEffective(knob).map(p => [...p]);
    if (add && list.length < knob.length) {
      const last = list.at(-1);
      const prev = list.at(-2);
      const dx = prev ? last[0] - prev[0] : 20;
      const dy = prev ? last[1] - prev[1] : 0;
      list.push([Math.min(knob.max, last[0] + dx), Math.min(knob.max, last[1] + dy)]);
    } else if (del && list.length > 1) {
      list.splice(Number(del.dataset.bkPairDel), 1);
    }
    if (jsonEq(list, knob.default)) {
      delete bal.current[knob.key];
    } else {
      bal.current[knob.key] = list;
    }
    render();
    return;
  }
  const revert = t.closest("[data-bk-revert]");
  if (revert) {
    for (const knob of KNOBS.filter(k => k.group === revert.dataset.bkRevert)) {
      if (bal.baseline[knob.key] === undefined) {
        delete bal.current[knob.key];
      } else {
        bal.current[knob.key] = JSON.parse(JSON.stringify(bal.baseline[knob.key]));
      }
    }
    render();
    return;
  }
  const fx = t.closest("[data-bk-formula]");
  if (fx) {
    activeTab = "stats";
    statsFormulaQuery = fx.dataset.bkFormula;
    render();
  }
}

/** Glide the rail's indicator onto the active section button. */
function balPlaceJumpInd(rail) {
  const btn = rail?.querySelector(".bal-jump-btn.active");
  if (!btn) {
    return;
  }
  rail.style.setProperty("--bal-ind-y", `${btn.offsetTop}px`);
  rail.style.setProperty("--bal-ind-h", `${btn.offsetHeight}px`);
}

/** Keep the sticky section rail's active item (and its gliding indicator) in step with the scroll position. */
function balWatchSections(root) {
  const scroller = document.querySelector("main#content");
  if (balSpy) {
    balSpy.scroller.removeEventListener("scroll", balSpy.onScroll);
    balSpy.scroller.removeEventListener("scrollend", balSpy.onEnd);
    balSpy = null;
  }
  const rail = root.querySelector(".bal-jump");
  if (!scroller || !rail) {
    return;
  }
  const sections = [...root.querySelectorAll(".bk-sec")];
  let frame = 0;
  const sync = () => {
    const top = scroller.getBoundingClientRect().top + 120;
    const atEnd = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
    const current = atEnd
      ? sections.at(-1)
      : sections.filter(s => s.getBoundingClientRect().top <= top).at(-1) || sections[0];
    rail
      .querySelectorAll(".bal-jump-btn")
      .forEach(b => b.classList.toggle("active", b.dataset.balJump === current?.id));
    balPlaceJumpInd(rail);
  };
  // A rail click owns the indicator until its smooth scroll lands (scrollend clears the lock).
  const onEnd = () => {
    if (balSpy?.onEnd === onEnd) {
      balSpy.lockUntil = 0;
    }
  };
  const onScroll = () => {
    if (frame) {
      return;
    }
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!sections[0]?.isConnected) {
        scroller.removeEventListener("scroll", onScroll);
        scroller.removeEventListener("scrollend", onEnd);
        return;
      }
      if (performance.now() >= (balSpy?.lockUntil || 0)) {
        sync();
      }
    });
  };
  if (sections.length > 0) {
    sync();
  }
  requestAnimationFrame(() => rail.classList.add("is-live"));
  scroller.addEventListener("scroll", onScroll, { passive: true });
  scroller.addEventListener("scrollend", onEnd, { passive: true });
  balSpy = { scroller, onScroll, onEnd, lockUntil: 0 };
}

function statsCount(value) {
  return Number.isFinite(Number(value)) ? Number(value).toLocaleString() : "-";
}

function statsPercent(value) {
  return Number.isFinite(Number(value)) ? `${(Number(value) * 100).toFixed(1)}%` : "-";
}

/** Percentage cell with an in-cell magnitude bar (share / win-rate columns). */
function statsShare(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return "-";
  }
  return `<span class="st-share" style="--v:${Math.max(0, Math.min(100, n * 100)).toFixed(1)}%"><i aria-hidden="true"></i>${statsPercent(n)}</span>`;
}

const STATS_TOKEN = /('[^']*'|"[^"]*")|(\d+(?:\.\d+)?)|([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)|([-+*/%<>=!?:&|^~]+)/g;

/** Formula expression with light syntax tint: strings, numbers, helper calls, identifiers, operators. */
function statsCodeHtml(expr) {
  const src = String(expr ?? "");
  let out = "";
  let last = 0;
  for (const m of src.matchAll(STATS_TOKEN)) {
    const end = m.index + m[0].length;
    const kind = m[1] ? "str" : m[2] ? "num" : m[3] ? (/^\s*\(/.test(src.slice(end)) ? "fn" : "id") : "op";
    out += `${esc(src.slice(last, m.index))}<span class="st-tk-${kind}">${esc(m[0])}</span>`;
    last = end;
  }
  return out + esc(src.slice(last));
}

function statsDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString() : "-";
}

/** Dense telemetry table; `num` lists the right-aligned numeric columns. */
function statsTable(headers, rows, num = []) {
  if (rows.length === 0) {
    return '<p class="st-none">No comparable data has been collected for this window yet.</p>';
  }
  const cls = i => (num.includes(i) ? ' class="is-num"' : "");
  return `<div class="st-table-wrap"><table class="stats-table"><thead><tr>${headers
    .map((header, i) => `<th${cls(i)}>${esc(header)}</th>`)
    .join("")}</tr></thead><tbody>${rows
    .map(row => `<tr>${row.map((value, i) => `<td${cls(i)}>${value}</td>`).join("")}</tr>`)
    .join("")}</tbody></table></div>`;
}

/** Difficulty cell: YNG/ACE/ELT/HLL crest + name for the four difficulties, plain text otherwise. */
function statsDiff(value) {
  const text = String(value);
  const diff = BAL_DIFFS.find(d => d[0] === text.toLowerCase());
  return diff
    ? `<span class="st-diff">${balCrest(diff)}${diff[2]}</span>`
    : esc(text.charAt(0).toUpperCase() + text.slice(1));
}

function statsBand(title, caption, table, wide = false) {
  return `<section class="stats-band${wide ? " is-wide" : ""}"><header><h3>${esc(title)}</h3><p>${caption}</p></header>${table}</section>`;
}

function renderObservedStats() {
  const selectedPatch = statsWindow.startsWith("patch:") ? statsWindow.slice(6) : "";
  const windowData = selectedPatch ? OBSERVED?.patches?.[selectedPatch] : OBSERVED?.windows?.[statsWindow];
  const patchOptions = Object.keys(OBSERVED?.patches ?? {});
  const buttons = [
    ["currentPatch", "Current patch"],
    ["last7Days", "Last 7 days"],
    ["last30Days", "Last 30 days"],
    ["previousPatch", "Previous patch"],
  ];
  const anyData = Object.keys(OBSERVED?.windows ?? {}).length > 0 || patchOptions.length > 0;
  const toolbar = `<div class="stats-toolbar" role="group" aria-label="Comparison window">${buttons
    .map(
      ([key, label]) =>
        `<button type="button" class="bf-chip stats-window" data-stats-window="${key}" aria-pressed="${statsWindow === key}"${anyData ? "" : ' disabled data-tip="Comparison windows unlock with the first nightly aggregate"'}>${label}</button>`,
    )
    .join(
      "",
    )}<select id="stats-patch-window" class="bf-select is-sm" aria-label="Patch history"><option value="">Patch history${patchOptions.length > 0 ? "" : " (none yet)"}</option>${patchOptions
    .map(
      patch => `<option value="${esc(patch)}"${selectedPatch === patch ? " selected" : ""}>ER ${esc(patch)}</option>`,
    )
    .join("")}</select><span class="stats-meta">${
    OBSERVED?.generatedAt
      ? `Updated ${esc(new Date(OBSERVED.generatedAt).toLocaleString())}`
      : "Awaiting nightly aggregate"
  }</span></div>`;
  const head = `<header class="st-head"><div class="st-titles"><span class="bf-kicker">Observed balance</span><h2 class="bf-title">Run telemetry</h2><p class="st-sub">Current patch is the default comparison unit. Rolling windows and previous patches stay separate so older balance states do not contaminate current decisions.</p></div>${toolbar}</header>`;
  if (!windowData) {
    // The same tiles and table the data will fill, marked as awaiting (not loading), so the empty state shows
    // exactly what is coming without pretending a fetch is in flight.
    const tile = label =>
      `<div class="stats-metric is-empty"><span>${label}</span><strong><span class="st-await-v">Awaiting data</span></strong></div>`;
    const emptyRow = anyData
      ? "No observations for this window yet — pick another window or a patch from the history."
      : "No aggregate yet — collection starts after the tagged build deploys.";
    return `${head}
    <div class="stats-metrics is-six">${["Completed runs", "Distinct players", "Win rate", "Median progression wave", "Elite win rate", "Hell win rate"].map(tile).join("")}</div>
    <p class="st-await">Every tile and row fills from the nightly aggregate; older untagged runs are excluded from the current-patch default.</p>
    ${statsBand(
      "Difficulty progression",
      "Runs, wins and median wave per difficulty — filled by the nightly aggregate.",
      `<table class="stats-table is-awaiting"><thead><tr>${["Difficulty", "Runs", "Players", "Wins", "Win rate", "Median wave", "Average wave"].map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody><tr><td colspan="7"><div class="bf-empty st-empty-row"><img src="./assets/ui/nav-balance.webp" alt="" width="32" height="32" /><span>${emptyRow}</span></div></td></tr></tbody></table>`,
      true,
    )}`;
  }
  const summary = windowData.summary ?? {};
  const difficulties = Array.isArray(windowData.difficulties) ? windowData.difficulties : [];
  const wipes = Array.isArray(windowData.wipeHotspots) ? windowData.wipeHotspots : [];
  const transitions = Array.isArray(windowData.biomeTransitions) ? windowData.biomeTransitions : [];
  const biomeDecisions = Array.isArray(windowData.biomeDecisions) ? windowData.biomeDecisions : [];
  const mysteries = Array.isArray(windowData.mysteryEvents) ? windowData.mysteryEvents : [];
  const metric = (value, label) => `<div class="stats-metric"><span>${label}</span><strong>${value}</strong></div>`;
  return `${head}
    <div class="stats-metrics">
      ${metric(statsCount(summary.runs), "Completed runs")}
      ${metric(statsCount(summary.players), "Distinct players")}
      ${metric(statsPercent(summary.winRate), "Win rate")}
      ${metric(statsCount(summary.medianWave), "Median progression wave")}
    </div>
    <div class="st-bands">
    ${statsBand(
      "Difficulty progression",
      `${esc(windowData.label ?? "Comparable run sample")} from ${statsDate(windowData.from)} to ${statsDate(windowData.to)}.`,
      statsTable(
        ["Difficulty", "Runs", "Players", "Wins", "Win rate", "Median wave", "Average wave"],
        difficulties.map(row => [
          statsDiff(row.difficulty ?? "unknown"),
          statsCount(row.runs),
          statsCount(row.players),
          statsCount(row.victories),
          statsShare(row.winRate),
          statsCount(row.medianWave),
          Number.isFinite(Number(row.averageWave)) ? Number(row.averageWave).toFixed(1) : "-",
        ]),
        [1, 2, 3, 4, 5, 6],
      ),
      true,
    )}
    ${statsBand(
      "Wipe hotspots",
      "Defeats grouped into ten-wave progression bands; use the difficulty column before judging a spike.",
      statsTable(
        ["Difficulty", "Wave band", "Defeats", "Share of that difficulty's defeats"],
        wipes.map(row => [
          statsDiff(row.difficulty ?? "unknown"),
          `${statsCount(row.waveStart)}-${statsCount(row.waveEnd)}`,
          statsCount(row.defeats),
          statsShare(row.share),
        ]),
        [1, 2, 3],
      ),
    )}
    ${statsBand(
      "Biome paths",
      "Committed travel decisions only. Waves spent is measured from biome entry to the transition wave.",
      statsTable(
        ["From", "To", "Transitions", "Average waves spent", "Share from source"],
        transitions.map(row => [
          esc(row.from ?? "unknown"),
          esc(row.to ?? "unknown"),
          statsCount(row.count),
          Number.isFinite(Number(row.averageWavesSpent)) ? Number(row.averageWavesSpent).toFixed(1) : "-",
          statsShare(row.shareFromSource),
        ]),
        [2, 3, 4],
      ),
    )}
    ${statsBand(
      "Biome stay/leave decisions",
      "Crossroads choices are separate from the route transition that follows a leave decision.",
      statsTable(
        ["Biome", "Decision", "Count", "Share", "Difficulty"],
        biomeDecisions.map(row => [
          esc(row.biome ?? "unknown"),
          esc(row.action ?? "unknown"),
          statsCount(row.count),
          statsShare(row.share),
          statsDiff(row.difficulty ?? "all"),
        ]),
        [2, 3],
      ),
    )}
    ${statsBand(
      "Mystery-event decisions",
      "Encounter and option ids are stable game ids, not translated labels.",
      statsTable(
        ["Event id", "Option", "Choices", "Choice rate", "Difficulty"],
        mysteries.map(row => [
          statsCount(row.encounterType),
          statsCount(row.optionIndex),
          statsCount(row.count),
          statsShare(row.share),
          statsDiff(row.difficulty ?? "all"),
        ]),
        [0, 1, 2, 3],
      ),
    )}
    </div>`;
}

/** Linked-knob chip: label plus the knob's effective value (gold when overridden). */
function statsKnobChip(key) {
  const knob = KNOBS.find(k => k.key === key);
  if (!knob) {
    return `<button type="button" class="st-knob" data-formula-knob="${esc(key)}"><span>${esc(key)}</span></button>`;
  }
  const u = balUnit(knob);
  const eff = balEffective(knob);
  const value =
    knob.kind === "scalar"
      ? u.bool
        ? eff >= 1
          ? "On"
          : "Off"
        : `${u.pre ? `${u.pre} ` : ""}${balFmt(eff)}${u.u ? ` ${u.u}` : ""}`
      : knob.kind === "map"
        ? `${Object.keys(eff).length} entries`
        : `${eff.length} ${knob.kind === "pairs" ? "pairs" : "values"}`;
  return `<button type="button" class="st-knob" data-formula-knob="${esc(key)}" data-tip-title="${esc(knob.label)}" data-tip="${esc(`${key} — ${knob.help} Opens in Balance Knobs.`)}"><span>${esc(knob.label)}</span><b class="${balIsOverridden(knob) ? "is-over" : ""}">${esc(value)}</b><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5h5.5V8M9.5 2.5 3 9"/></svg></button>`;
}

function renderFormulaCatalog() {
  const raw = (statsFormulaQuery || $("#search").value || "").trim();
  const query = raw.toLowerCase();
  const all = FORMULAS.formulas ?? [];
  const rows = all.filter(formula => {
    const haystack = [formula.label, formula.group, formula.expression, formula.source, ...(formula.knobs ?? [])]
      .join(" ")
      .toLowerCase();
    return !query || haystack.includes(query);
  });
  const groups = [];
  for (const formula of rows) {
    let group = groups.find(entry => entry.name === formula.group);
    if (!group) {
      group = { name: formula.group, formulas: [] };
      groups.push(group);
    }
    group.formulas.push(formula);
  }
  const linked = new Set(all.flatMap(fm => fm.knobs ?? [])).size;
  const gid = name => `st-g-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const operationRows = [...(FORMULAS.operations ?? []), ...(FORMULAS.functions ?? [])];
  const query$ = query
    ? `<div class="st-query">Matching <q>${esc(raw)}</q> · ${rows.length} of ${all.length} formulas<button type="button" class="bf-btn is-ghost is-sm" data-st-clear>Clear search</button></div>`
    : "";
  const nav =
    groups.length > 0
      ? `<nav class="st-gnav" aria-label="Formula groups">${groups
          .map(
            g =>
              `<a class="bf-chip" href="#${gid(g.name)}">${esc(g.name)}<span class="bf-chip-n">${g.formulas.length}</span></a>`,
          )
          .join("")}</nav>`
      : "";
  const cards = groups
    .map(
      group =>
        `<section class="st-fgroup" id="${gid(group.name)}"><h3 class="st-fgroup-h">${esc(group.name)}<span>${group.formulas.length}</span></h3><div class="formula-grid">${group.formulas
          .map(
            formula =>
              `<article class="formula-row"><header><h4>${esc(formula.label)}</h4>${
                formula.knobs?.length > 0
                  ? `<span class="bf-badge is-gold" data-tip="Its constants are validated knobs you can change in Balance Knobs">Tunable</span>`
                  : '<span class="bf-badge" data-tip="Changing this needs a code change">Code only</span>'
              }</header><code>${statsCodeHtml(formula.expression)}</code><dl><dt>Inputs</dt><dd>${(formula.variables ?? []).map(v => `<span>${esc(v)}</span>`).join("")}</dd><dt>Source</dt><dd class="st-src">${esc(formula.source)}</dd></dl>${
                formula.note ? `<p class="st-note">${esc(formula.note)}</p>` : ""
              }${formula.knobs?.length > 0 ? `<div class="formula-knobs">${formula.knobs.map(statsKnobChip).join("")}</div>` : ""}</article>`,
          )
          .join("")}</div></section>`,
    )
    .join("");
  return `<header class="st-head"><div class="st-titles"><span class="bf-kicker">Formula catalog</span><h2 class="bf-title">Formulas &amp; live knobs</h2><p class="st-sub">The runtime uses TypeScript number arithmetic, native Math functions and a small set of game helpers — not a general formula library. Linked constants are validated knobs you can change safely in Balance Knobs.</p></div><span class="st-count">${all.length} formulas · ${linked} linked knobs</span></header>
    ${query$}${nav}
    <div class="st-fgroups">${cards}${rows.length === 0 ? `<div class="bf-empty st-empty"><b>No formulas match <q>${esc(raw)}</q></b><button type="button" class="bf-btn is-sm" data-st-clear>Show all ${all.length} formulas</button></div>` : ""}</div>
    <details class="st-syntax"><summary><span>Expression syntax</span><span class="st-count">${operationRows.length} operations &amp; helpers</span></summary><div class="operation-grid">${operationRows
      .map(row => `<div class="operation-row"><code>${esc(row.syntax)}</code><span>${esc(row.meaning)}</span></div>`)
      .join("")}</div></details>`;
}

function renderStats(root) {
  const meta = `${(FORMULAS.formulas ?? []).length} formulas · ${OBSERVED?.generatedAt ? "telemetry updated nightly" : "telemetry awaiting first aggregate"}`;
  root.innerHTML = `${pillarSubbarHtml("game", { meta })}<div class="stats-shell"><section class="st-panel st-telemetry">${renderObservedStats()}</section><section class="st-panel st-formulas">${renderFormulaCatalog()}</section></div>`;
  root.querySelector("#stats-patch-window")?.addEventListener("change", event => {
    statsWindow = event.target.value ? `patch:${event.target.value}` : "currentPatch";
    render();
  });
  root.querySelector(".stats-shell").addEventListener("click", event => {
    if (event.target.closest("[data-st-clear]")) {
      $("#search").value = "";
      statsFormulaQuery = "";
      render();
      return;
    }
    const jump = event.target.closest(".st-gnav a");
    if (jump) {
      event.preventDefault();
      root.querySelector(jump.getAttribute("href"))?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
}

// ---- Add a Mon tab -------------------------------------------------------------
// Form + sprite studio. Sprites: upload front/back (and optionally a tier-1
// shiny); tier-2/tier-3 shinies are GENERATED by hue-rotating tier 1 by +120°
// and +240° (the same scheme the ER pipeline uses). Saving uploads the sprite
// files + single-frame atlas JSONs to er-assets in one commit, then commits
// the mon's entry to er-custom-mons.json.

const MON_TYPES = [
  "NORMAL",
  "FIGHTING",
  "FLYING",
  "POISON",
  "GROUND",
  "ROCK",
  "BUG",
  "GHOST",
  "STEEL",
  "FIRE",
  "WATER",
  "GRASS",
  "ELECTRIC",
  "PSYCHIC",
  "ICE",
  "DRAGON",
  "DARK",
  "FAIRY",
];
const STAT_LABELS = ["HP", "Atk", "Def", "SpA", "SpD", "Spe"];
// Uploaded source images (Image objects) + whether anything new needs uploading.
const monSprites = { front: null, back: null, shinyFront: null, shinyBack: null };
let monSpritesDirty = false;

function monNextId() {
  // Saves refer to Pokemon by id, so allocate above deleted ids too.
  let max = Math.max(60000, Number(RETIRED_IDS["custom-mons"]) || 0);
  for (const m of Object.values(MONS_LIVE)) {
    if (Number.isInteger(m.id) && m.id > max) {
      max = m.id;
    }
  }
  return max + 1;
}

const slugify = name =>
  `editor-${(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")}`;
const constify = name =>
  `SPECIES_EDITOR_${(name || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")}`;

// Add-a-Mon form state: snapshot of the last loaded/saved form (dirty = differs),
// fields the user has left (inline errors show only after a touch or a save try).
const pbkAm = { baseline: "", touched: new Set(), showAll: false, base: null };
const PBK_AM_STAT_ICONS = ["vit-hp", "vit-atk", "vit-def", "vit-spatk", "vit-spdef", "vit-spd"];
const PBK_AM_STAT_NAMES = ["HP", "Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed"];

function pbkAmAbility(name) {
  const key = String(name || "")
    .trim()
    .toLowerCase();
  return key ? fullAbilityCatalog().find(a => a.name.toLowerCase() === key) || null : null;
}

function pbkAmTypeChip(t, label) {
  return `<span class="pbk-type" style="--pbk-t: var(--bf-t-${t.toLowerCase()})">${esc(label ?? prettify(t))}</span>`;
}

function pbkAmLevelRowHtml(level, move) {
  const st = pbkMoveState(move);
  return `<div class="pbk-lv">
    <input type="number" class="pbk-lv-lvl" min="1" max="100" value="${esc(level)}" aria-label="Level" />
    <div class="pbk-slot" data-state="${st.state}"${st.type ? ` style="--pbk-t: var(--bf-t-${st.type})"` : ""}${st.tip ? ` data-tip-title="${esc(st.tipTitle)}" data-tip="${esc(st.tip)}"` : ""}>
      <input class="pbk-lv-mv" data-pick="move" value="${esc(move)}" placeholder="Search moves…" spellcheck="false" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-label="Level-up move"${st.state === "bad" ? ' aria-invalid="true"' : ""} />
      <span class="pbk-face" aria-hidden="true">${pbkMoveFaceHtml(move)}</span>
      <div class="hub-move-drop" role="listbox" aria-label="Matching moves"></div>
    </div>
    <button type="button" class="pbk-lv-del" data-pbk-lv-del tabindex="-1" aria-label="Remove move" data-tip="Remove this move (or Backspace in an empty move)">×</button>
  </div>`;
}

function pbkAmEggSlotHtml(i, move) {
  const st = pbkMoveState(move);
  return `<div class="pbk-slot${i === 3 ? " is-rare" : ""}" data-state="${st.state}"${st.type ? ` style="--pbk-t: var(--bf-t-${st.type})"` : ""}${st.tip ? ` data-tip-title="${esc(st.tipTitle)}" data-tip="${esc(st.tip)}"` : ""}>
    <input class="mon-egg" data-pick="move" value="${esc(move)}" placeholder="${i === 3 ? "Rare egg move" : `Egg move ${i + 1}`}" spellcheck="false" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-label="Egg move ${i + 1}${i === 3 ? " (rare)" : ""}"${st.state === "bad" ? ' aria-invalid="true"' : ""} />
    <span class="pbk-face" aria-hidden="true">${pbkMoveFaceHtml(move)}</span>
    <div class="hub-move-drop" role="listbox" aria-label="Matching moves"></div>
  </div>`;
}

function pbkAmUploadHtml(id, key, title, note) {
  return `<label class="pbk-up" data-sprite-key="${key}" data-tip="${esc(note)}">
    <input type="file" id="${id}" accept="image/png" />
    <span class="pbk-up-well"><canvas data-upload="${key}" width="1" height="1"></canvas><span class="pbk-up-plus" aria-hidden="true">+</span></span>
    <span class="pbk-up-txt"><b>${title}</b><span class="pbk-up-state"></span></span>
  </label>`;
}

function renderAddMon(root) {
  const mons = Object.entries(MONS_LIVE);
  const monCards = mons
    .map(
      ([c, m]) => `<button type="button" class="mon-edit pbk-am-mon" data-monconst="${c}">
        <span class="pbk-spr"><img src="${SPRITE_BASE}/${esc(m.slug)}/front.png" alt="" width="40" height="40" onerror="this.remove()" /></span>
        <span class="pbk-am-mon-txt"><b>${esc(m.name)}</b><span>#${m.id}</span></span>
      </button>`,
    )
    .join("");
  const nextId = monNextId();
  const typeChips = MON_TYPES.map(
    t =>
      `<button type="button" class="pbk-type-btn" data-pbk-type="${t}" aria-pressed="false" style="--pbk-t: var(--bf-t-${t.toLowerCase()})"><span class="pbk-type-slot"></span>${prettify(t)}</button>`,
  ).join("");
  const statRows = STAT_LABELS.map(
    (s, i) => `<div class="pbk-stat">
      <img src="./assets/ui/${PBK_AM_STAT_ICONS[i]}.webp" alt="" width="20" height="20" />
      <label for="pbk-stat-${i}">${s}</label>
      <input type="number" id="pbk-stat-${i}" class="mon-stat" data-stat="${i}" min="1" max="255" value="50" aria-label="${PBK_AM_STAT_NAMES[i]}" />
      <span class="pbk-stat-bar"><i style="--v: 50"></i></span>
    </div>`,
  ).join("");
  const abilField = (id, label) => `<div class="pbk-ab">
      <label for="${id}">${label}</label>
      <input type="text" class="mon-ab" id="${id}" data-pick="ability" placeholder="Search abilities" spellcheck="false" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" />
      <div class="hub-move-drop is-abil" role="listbox" aria-label="Matching abilities"></div>
      <span class="pbk-ab-desc" data-ab-desc="${id}">No ability</span>
    </div>`;
  const tiers = EGG_TIER_NAMES.map(
    (n, i) =>
      `<label class="pbk-tier" data-tier="${i}"><input type="radio" name="pbk-am-tier" class="pbk-am-tier" value="${i}"${i === 0 ? " checked" : ""} /><img src="./assets/ui/egg-${n.toLowerCase()}.webp" alt="" width="16" height="16" /><span>${n}</span></label>`,
  ).join("");
  root.innerHTML = `${pillarSubbarHtml("pokedex")}
  <section class="pbk-am">
    <aside class="pbk-am-start">
      <div class="pbk-am-block pbk-am-base">
        <span class="bf-kicker">Start from a species</span>
        <div class="pbk-combo">
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5"/></svg>
          <input type="text" id="pbk-base-q" role="combobox" aria-expanded="false" aria-controls="pbk-base-list" aria-autocomplete="list" placeholder="Search ${POKEDEX_SPECIES.length.toLocaleString()} species" autocomplete="off" spellcheck="false" />
          <ul id="pbk-base-list" role="listbox" aria-label="Species" hidden></ul>
        </div>
        <p class="pbk-am-note" id="pbk-base-note">Copies abilities, innates, level-up moves, egg moves, egg tier, cost and both sprites. Base stats and typing stay yours to set.</p>
      </div>
      <div class="pbk-am-block pbk-am-existing">
        <span class="bf-kicker">Custom mons <span class="bf-count">${mons.length}</span></span>
        ${monCards ? `<div class="pbk-am-mons">${monCards}</div>` : `<p class="pbk-am-note">None yet. The first one gets id <b>${nextId}</b>; later ones count up from there.</p>`}
        <button type="button" id="mon-clear" class="bf-btn is-sm">Start a blank mon</button>
      </div>
      <div class="pbk-am-block pbk-am-check" id="pbk-am-check"></div>
    </aside>

    <div class="pbk-am-main">
      <section class="pbk-am-card pbk-am-identity">
        <div class="pbk-am-head"><h3 class="bf-title">Identity</h3><span class="pbk-am-badge" id="pbk-am-mode">New mon</span></div>
        <div class="pbk-am-hero">
          <span class="pbk-am-portrait"><canvas data-upload="hero" width="1" height="1"></canvas><span class="pbk-am-portrait-ph" aria-hidden="true">?</span></span>
          <div class="pbk-am-fields">
            <div class="pbk-f pbk-f-name"><label for="mon-name">Name <i aria-hidden="true">*</i></label><input type="text" id="mon-name" maxlength="30" required placeholder="Aetherion" autocomplete="off" spellcheck="false" /><span class="pbk-f-sub">Up to 30 characters</span><span class="pbk-err" data-err="mon-name"></span></div>
            <div class="pbk-f pbk-f-id"><label for="mon-id">Id</label><input type="number" id="mon-id" readonly value="${nextId}" tabindex="-1" /><span class="pbk-f-sub">assigned</span></div>
            <div class="pbk-f pbk-f-catch" data-tip="Higher catches more easily: 255 is the easiest, legendaries use 3."><label for="mon-catch">Catch rate</label><input type="number" id="mon-catch" min="1" max="255" value="45" /><span class="pbk-f-sub">1–255</span><span class="pbk-err" data-err="mon-catch"></span></div>
            <div class="pbk-f pbk-f-slug"><label for="mon-slug">Sprite folder <i aria-hidden="true">*</i></label><input type="text" id="mon-slug" required placeholder="editor-aetherion" spellcheck="false" autocomplete="off" /><span class="pbk-f-sub">images/pokemon/elite-redux/<b id="pbk-am-slug-echo">…</b></span><span class="pbk-err" data-err="mon-slug"></span></div>
            <div class="pbk-f pbk-f-const"><span class="pbk-f-lbl">Species constant</span><span class="pbk-f-ro" id="pbk-am-const">SPECIES_EDITOR_…</span><span class="pbk-f-sub">Key in er-custom-mons.json · from the name</span></div>
          </div>
        </div>
        <div class="pbk-am-typing">
          <div class="pbk-am-sub"><span class="bf-kicker" id="pbk-types-l">Typing <i aria-hidden="true">*</i></span><span class="pbk-am-hint">Pick as many types as you want in order (click again to remove)</span><span class="pbk-am-types-now" id="pbk-am-types-now"></span></div>
          <input type="hidden" id="mon-types" value="[]" />
          <div class="pbk-type-grid" id="pbk-types" role="group" aria-labelledby="pbk-types-l">${typeChips}</div>
          <span class="pbk-err" data-err="pbk-types"></span>
        </div>
      </section>

      <section class="pbk-am-card pbk-am-stats">
        <div class="pbk-am-head"><h3 class="bf-title">Base stats</h3><span class="pbk-am-hint" id="pbk-am-bst-ref">Each 1–255</span><span class="pbk-err" data-err="pbk-stats"></span></div>
        <div class="pbk-stats">
          <div class="pbk-stat-rows">${statRows}</div>
          <div class="pbk-bst" data-tip="Base stat total: the sum of the six base stats."><span>BST</span><b id="mon-bst">300</b></div>
        </div>
      </section>

      <section class="pbk-am-card pbk-am-eggs-card">
        <div class="pbk-am-head"><h3 class="bf-title">Starter &amp; eggs</h3><span class="pbk-am-hint">Hover a move for its effect</span></div>
        <div class="pbk-am-tiercost">
          <div class="pbk-f"><span class="pbk-f-lbl" id="pbk-am-tier-l">Egg tier</span><div class="pbk-tiers" role="radiogroup" aria-labelledby="pbk-am-tier-l">${tiers}</div></div>
          <div class="pbk-f pbk-f-cost"><label for="mon-cost">Cost</label><div class="pbk-cost"><button type="button" class="pbk-step" data-pbk-step="-1" tabindex="-1" aria-label="Lower cost">−</button><input type="number" id="mon-cost" min="1" max="50" value="3" /><button type="button" class="pbk-step" data-pbk-step="1" tabindex="-1" aria-label="Raise cost">+</button></div><span class="pbk-err" data-err="mon-cost"></span></div>
        </div>
        <div class="pbk-f"><span class="pbk-f-lbl">Egg moves</span><div class="pbk-slots pbk-am-eggs" data-pick-group>${[0, 1, 2, 3].map(i => pbkAmEggSlotHtml(i, "")).join("")}</div></div>
        <span class="pbk-err" data-err="pbk-eggs"></span>
      </section>

      <section class="pbk-am-card pbk-am-abils">
        <div class="pbk-am-head"><h3 class="bf-title">Abilities</h3><span class="pbk-am-hint">Up to 3 active and 3 innate · hover a description for all of it</span></div>
        <div class="pbk-abs" data-pick-group>
          ${[1, 2, 3].map(i => abilField(`mon-ab${i}`, `Active ${i}`)).join("")}
          ${[1, 2, 3].map(i => abilField(`mon-in${i}`, `Innate ${i}`)).join("")}
        </div>
      </section>

      <section class="pbk-am-card pbk-am-moves">
        <div class="pbk-am-head"><h3 class="bf-title">Level-up learnset</h3><span class="bf-count" id="pbk-lv-n">1</span>
          <span class="pbk-am-sub-act"><span class="pbk-am-hint">Enter adds a row · Backspace on an empty move removes it</span><button type="button" class="bf-btn is-sm is-ghost" data-pbk-lv-sort>Sort by level</button><button type="button" class="bf-btn is-sm" data-pbk-lv-add>+ Add move</button></span></div>
        <div class="pbk-lvs" id="pbk-lvs">${pbkAmLevelRowHtml(1, "TACKLE")}</div>
        <span class="pbk-err" data-err="pbk-lvs"></span>
      </section>

      <section class="pbk-am-card pbk-am-sprites">
        <div class="pbk-am-head"><h3 class="bf-title">Sprites &amp; shiny studio</h3><span class="pbk-am-hint">PNG with transparency, about 64×64</span></div>
        <div class="pbk-ups">
          ${pbkAmUploadHtml("mon-file-front", "front", "Front", "Required. Also used for the party icon.")}
          ${pbkAmUploadHtml("mon-file-back", "back", "Back", "Required. Shown when the mon is on your side.")}
          ${pbkAmUploadHtml("mon-file-shinyf", "shinyFront", "Shiny front", "Optional tier-1 shiny. Without it, tier 1 is the front sprite hue-shifted by the slider.")}
          ${pbkAmUploadHtml("mon-file-shinyb", "shinyBack", "Shiny back", "Optional tier-1 shiny back. Without it, the back sprite is hue-shifted.")}
        </div>
        <span class="pbk-err" data-err="pbk-sprites"></span>
        <div class="pbk-hue">
          <label for="mon-hue">Tier-1 shiny hue</label>
          <input type="range" id="mon-hue" min="0" max="359" value="145" />
          <output id="mon-hue-val" for="mon-hue">145°</output>
          <span class="pbk-am-hint">Tier 2 adds 120°, tier 3 adds 240°</span>
          <span class="bf-badge is-gold" id="pbk-hue-warn" hidden></span>
        </div>
        <div class="pbk-previews" id="mon-previews"></div>
      </section>
    </div>

    <footer class="pbk-am-bar">
      <span class="pbk-am-dirty" id="pbk-am-dirty"></span>
      <span class="pbk-am-status" id="mon-status" role="status"></span>
      <button type="button" class="pbk-am-issues" id="pbk-am-issues"></button>
      <button type="button" id="mon-save" class="bf-btn is-gold is-lg" data-tip="Uploads the sprites and commits the mon (Ctrl+S)">Save custom mon</button>
    </footer>
  </section>`;
  drawMonPreviews();
  refreshMonBst();
  pbkAmSyncTypes();
  pbkAm.touched.clear();
  pbkAm.showAll = false;
  pbkAm.base = null;
  pbkAm.baseline = pbkAmSnapshot();
  pbkAmWire(root.querySelector(".pbk-am"));
  pbkAmRefresh();
}

function refreshMonBst() {
  const el = $("#mon-bst");
  if (el) {
    const total = [...document.querySelectorAll(".mon-stat")].reduce((sum, i) => sum + (Number(i.value) || 0), 0);
    if (el.textContent !== String(total)) {
      el.textContent = String(total);
      pbkReplay(el, "is-pop");
    }
  }
  // Any out-of-range stat turns the BST crest ruby: the total is not a valid species yet.
  const stats = [...document.querySelectorAll(".mon-stat")];
  el?.closest(".pbk-bst")?.classList.toggle(
    "is-bad",
    stats.some(i => i.value.trim() === "" || !i.validity.valid),
  );
  for (const inp of document.querySelectorAll(".pbk-stat .mon-stat")) {
    const v = Math.max(0, Math.min(255, Number(inp.value) || 0));
    inp.closest(".pbk-stat").querySelector(".pbk-stat-bar i")?.style.setProperty("--v", String(v));
  }
}

/** Current form values (also the dirty-check snapshot and the save payload source). */
function pbkAmValues() {
  const val = id => ($(`#${id}`)?.value || "").trim();
  return {
    name: val("mon-name"),
    slug: val("mon-slug"),
    catchRate: val("mon-catch"),
    eggTier: document.querySelector(".pbk-am-tier:checked")?.value ?? "0",
    cost: val("mon-cost"),
    types: pbkAmGetTypes(),
    stats: [...document.querySelectorAll(".mon-stat")].map(i => i.value),
    abilities: [1, 2, 3].map(i => val(`mon-ab${i}`)),
    innates: [1, 2, 3].map(i => val(`mon-in${i}`)),
    eggMoves: [...document.querySelectorAll(".mon-egg")].map(i => i.value.trim().toUpperCase()),
    levelMoves: [...document.querySelectorAll(".pbk-lv")].map(r => [
      r.querySelector(".pbk-lv-lvl").value,
      r.querySelector(".pbk-lv-mv").value.trim().toUpperCase(),
    ]),
  };
}

function pbkAmSnapshot() {
  return JSON.stringify(pbkAmValues());
}

/** Every blocking problem with the form, in on-screen order. */
function pbkAmIssues() {
  const v = pbkAmValues();
  const out = [];
  const isUpdate = v.name !== "" && MONS_LIVE[constify(v.name)] !== undefined;
  if (!v.name) {
    out.push({ id: "mon-name", msg: "Give the mon a name." });
  }
  const slug = v.slug || (v.name ? slugify(v.name) : "");
  if (slug && !/^[a-z0-9-]{2,40}$/.test(slug)) {
    out.push({ id: "mon-slug", msg: "Lowercase letters, digits and hyphens only (2–40)." });
  } else if (!slug) {
    out.push({ id: "mon-slug", msg: "Needs a sprite folder (filled from the name)." });
  }
  const catchRate = Number(v.catchRate);
  if (!Number.isInteger(catchRate) || catchRate < 1 || catchRate > 255) {
    out.push({ id: "mon-catch", msg: "Catch rate must be a whole number 1–255." });
  }
  const cost = Number(v.cost);
  if (!Number.isInteger(cost) || cost < 1 || cost > 50) {
    out.push({ id: "mon-cost", msg: "Cost must be a whole number 1–50." });
  }
  if (!v.types[0]) {
    out.push({ id: "pbk-types", msg: "Pick at least one type." });
  }
  v.stats.forEach((s, i) => {
    const n = Number(s);
    if (s === "" || !Number.isInteger(n) || n < 1 || n > 255) {
      out.push({ id: `pbk-stat-${i}`, msg: `${PBK_AM_STAT_NAMES[i]} must be a whole number 1–255.` });
    }
  });
  [...v.abilities.map((a, i) => [`mon-ab${i + 1}`, a]), ...v.innates.map((a, i) => [`mon-in${i + 1}`, a])].forEach(
    ([id, a]) => {
      if (a && !pbkAmAbility(a)) {
        out.push({ id, msg: `“${a}” is not an ability in this build.` });
      }
    },
  );
  const badEgg = v.eggMoves.filter(m => m && !MOVE_SET.has(m));
  if (badEgg.length > 0) {
    out.push({ id: "pbk-eggs", msg: `Unknown egg move${badEgg.length > 1 ? "s" : ""}: ${badEgg.join(", ")}.` });
  }
  v.levelMoves.forEach(([lvl, mv], i) => {
    const n = Number(lvl);
    if (!mv && lvl === "") {
      return;
    }
    if (!Number.isInteger(n) || n < 1 || n > 100) {
      out.push({ id: "pbk-lvs", row: i, msg: `Learnset row ${i + 1}: level must be 1–100.` });
    } else if (!MOVE_SET.has(mv)) {
      out.push({ id: "pbk-lvs", row: i, msg: `Learnset row ${i + 1}: ${mv ? `unknown move ${mv}` : "pick a move"}.` });
    }
  });
  if (!isUpdate && (!monSprites.front || !monSprites.back)) {
    out.push({ id: "pbk-sprites", msg: "Upload a front and a back sprite." });
  }
  return out;
}

/** Re-derive every live indicator: inline errors, checklist, dirty state, save bar. */
function pbkAmRefresh() {
  const wrap = document.querySelector(".pbk-am");
  if (!wrap) {
    return;
  }
  const issues = pbkAmIssues();
  const v = pbkAmValues();
  const show = id => pbkAm.showAll || pbkAm.touched.has(id);
  for (const el of wrap.querySelectorAll("[data-err]")) {
    const id = el.dataset.err;
    const hit = issues.filter(x => x.id === id);
    el.textContent = show(id) && hit.length > 0 ? hit[0].msg : "";
    pbkSetInvalid($(`#${id}`), show(id) && hit.length > 0);
  }
  const statBad = [];
  for (const [i, inp] of [...wrap.querySelectorAll(".mon-stat")].entries()) {
    const bad = (pbkAm.showAll || pbkAm.touched.has(inp.id)) && issues.some(x => x.id === `pbk-stat-${i}`);
    pbkSetInvalid(inp, bad);
    if (bad) {
      statBad.push(PBK_AM_STAT_NAMES[i]);
    }
  }
  const statErr = wrap.querySelector('[data-err="pbk-stats"]');
  if (statErr) {
    statErr.textContent = statBad.length > 0 ? `${statBad.join(", ")}: whole number 1–255` : "";
  }
  for (const id of ["mon-ab1", "mon-ab2", "mon-ab3", "mon-in1", "mon-in2", "mon-in3"]) {
    const inp = $(`#${id}`);
    const ab = pbkAmAbility(inp.value);
    const desc = wrap.querySelector(`[data-ab-desc="${id}"]`);
    const bad = inp.value.trim() !== "" && !ab;
    pbkSetInvalid(inp, bad && show(id));
    desc.textContent = ab ? ab.description || "No description." : bad ? "Not an ability in this build" : "No ability";
    desc.dataset.state = ab ? "ok" : bad ? "bad" : "empty";
    if (ab?.description) {
      desc.dataset.tip = ab.description;
      desc.dataset.tipTitle = ab.name;
    } else {
      delete desc.dataset.tip;
      delete desc.dataset.tipTitle;
    }
  }
  const lvRows = [...wrap.querySelectorAll(".pbk-lv")];
  lvRows.forEach((r, i) => {
    r.toggleAttribute(
      "data-bad",
      (pbkAm.showAll || pbkAm.touched.has("pbk-lvs")) && issues.some(x => x.id === "pbk-lvs" && x.row === i),
    );
  });
  const n = wrap.querySelector("#pbk-lv-n");
  if (n) {
    n.textContent = String(lvRows.length);
  }
  const constEl = $("#pbk-am-const");
  if (constEl) {
    constEl.textContent = v.name ? constify(v.name) : "SPECIES_EDITOR_…";
  }
  const echo = $("#pbk-am-slug-echo");
  if (echo) {
    echo.textContent = v.slug || (v.name ? slugify(v.name) : "…");
  }
  const isUpdate = v.name !== "" && MONS_LIVE[constify(v.name)] !== undefined;
  const mode = $("#pbk-am-mode");
  if (mode) {
    mode.textContent = isUpdate
      ? `Updates #${MONS_LIVE[constify(v.name)].id}`
      : pbkAm.base
        ? `Based on ${pbkAm.base.name}`
        : "New mon";
    mode.dataset.mode = isUpdate ? "update" : pbkAm.base ? "base" : "new";
  }
  const dirty = pbkAmSnapshot() !== pbkAm.baseline || monSpritesDirty;
  wrap.classList.toggle("is-dirty", dirty);
  const dirtyEl = $("#pbk-am-dirty");
  const dirtyKey = dirty ? "dirty" : isUpdate ? "saved" : "blank";
  // Rewritten only when the state flips, so the dot's pulse is not restarted on every keystroke.
  if (dirtyEl && dirtyEl.dataset.state !== dirtyKey) {
    dirtyEl.dataset.state = dirtyKey;
    dirtyEl.innerHTML = dirty
      ? '<span class="bf-dirty-dot"></span>Unsaved changes'
      : `<span class="pbk-am-clean"></span>${isUpdate ? "Matches the saved mon" : "Blank form"}`;
  }
  // A failed Save's message follows the live issues instead of going stale.
  const status = $("#mon-status");
  if (status?.dataset.issues) {
    status.textContent =
      issues.length > 0
        ? `Fix ${issues.length === 1 ? "1 thing" : `${issues.length} things`} first: ${issues[0].msg}`
        : "All fixed — ready to save.";
    status.dataset.tone = issues.length > 0 ? "bad" : "ok";
  }
  // Tier 2 / tier 3 shinies add 120° / 240°; warn when either lands back on the normal palette.
  const hueWarn = $("#pbk-hue-warn");
  if (hueWarn) {
    const hue = Number($("#mon-hue")?.value) || 0;
    const near = h => h % 360 < 15 || h % 360 > 345;
    const clash = near(hue + 240) ? "Tier 3" : near(hue + 120) ? "Tier 2" : near(hue) ? "Tier 1" : "";
    hueWarn.hidden = !clash;
    hueWarn.textContent = clash ? `${clash} matches normal` : "";
  }
  const auth = Boolean(getEditorPassword());
  const issuesBtn = $("#pbk-am-issues");
  if (issuesBtn) {
    const state = issues.length > 0 ? "bad" : auth ? "ok" : "auth";
    const key = `${state}:${issues.length}`;
    if (issuesBtn.dataset.key !== key) {
      if (issuesBtn.dataset.key) {
        pbkReplay(issuesBtn, "is-pop");
      }
      issuesBtn.dataset.key = key;
      issuesBtn.dataset.state = state;
      issuesBtn.innerHTML =
        issues.length > 0
          ? `<span class="pbk-warn-dot"></span>${issues.length} to fix before saving`
          : auth
            ? '<span class="pbk-ok-dot"></span>Ready to save'
            : '<span class="pbk-auth-dot"></span>Sign in with Staff Auth to save';
    }
    issuesBtn.dataset.tip =
      issues.length > 0
        ? issues.map(x => x.msg).join(" ")
        : auth
          ? "Every check passes."
          : "Saving commits files, so it needs the editor password from Staff Auth in the top bar.";
  }
  $("#mon-save")?.toggleAttribute("data-ready", issues.length === 0);
  const check = $("#pbk-am-check");
  if (check) {
    const groups = [
      ["Identity", ["mon-name", "mon-slug", "mon-catch", "mon-cost"]],
      ["Typing & stats", ["pbk-types", ...STAT_LABELS.map((_, i) => `pbk-stat-${i}`)]],
      ["Abilities", ["mon-ab1", "mon-ab2", "mon-ab3", "mon-in1", "mon-in2", "mon-in3"]],
      ["Moves", ["pbk-eggs", "pbk-lvs"]],
      ["Sprites", ["pbk-sprites"]],
    ];
    // Built once per render, then patched in place so a group that starts passing ticks in (and one that
    // starts failing flags) without the whole list re-animating on each keystroke.
    const fresh = !check.querySelector("ul");
    if (fresh) {
      check.innerHTML = `<div class="pbk-check-head"><span class="bf-kicker">Checklist</span><span class="pbk-check-sum"></span></div>
        <span class="pbk-check-meter" aria-hidden="true"><i></i></span>
        <ul>${groups.map(([label]) => `<li><button type="button"><span class="pbk-check-ic" aria-hidden="true"></span>${label}<span class="pbk-check-n"></span></button></li>`).join("")}</ul>`;
    }
    let ready = 0;
    let flips = 0;
    [...check.querySelectorAll("li")].forEach((li, i) => {
      const ids = groups[i][1];
      const hit = issues.filter(x => ids.includes(x.id));
      const state = hit.length > 0 ? "bad" : "ok";
      ready += state === "ok" ? 1 : 0;
      if (!fresh && li.dataset.state !== state) {
        li.style.setProperty("--pbk-i", String(flips++));
        pbkReplay(li, state === "ok" ? "is-tick" : "is-flag");
      }
      li.dataset.state = state;
      const btn = li.querySelector("button");
      btn.dataset.pbkGoto = hit[0]?.id || ids[0];
      if (hit.length > 0) {
        btn.dataset.tip = hit.map(x => x.msg).join(" ");
      } else {
        delete btn.dataset.tip;
      }
      li.querySelector(".pbk-check-n").textContent = hit.length > 0 ? `${hit.length} to fix` : "Ready";
    });
    check.dataset.state = ready === groups.length ? "ok" : "bad";
    check.style.setProperty("--pbk-ready", String(ready / groups.length));
    check.querySelector(".pbk-check-sum").textContent = `${ready} of ${groups.length} ready`;
  }
}

function pbkAmGetTypes() {
  const raw = $("#mon-types")?.value || "[]";
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(t => typeof t === "string" && t.length > 0) : [];
  } catch {
    return [];
  }
}

function pbkAmSetTypes(list) {
  const el = $("#mon-types");
  if (!el) {
    return;
  }
  const cleaned = [];
  for (const t of list || []) {
    if (typeof t === "string" && t.length > 0 && !cleaned.includes(t)) {
      cleaned.push(t);
    }
  }
  el.value = JSON.stringify(cleaned);
}

function pbkAmSyncTypes() {
  const picked = pbkAmGetTypes();
  const buttons = [...document.querySelectorAll("[data-pbk-type]")];
  for (const b of buttons) {
    const t = b.dataset.pbkType;
    const idx = picked.indexOf(t);
    const slot = idx >= 0 ? String(idx + 1) : "";
    b.setAttribute("aria-pressed", String(idx >= 0));
    b.querySelector(".pbk-type-slot").textContent = slot;
  }
  // Roving tab stop: one Tab into the grid, arrows move inside it.
  if (!buttons.some(b => b.tabIndex === 0 && b === document.activeElement)) {
    const anchor = buttons.find(b => b.dataset.pbkType === picked[0]) || buttons[0];
    buttons.forEach(b => {
      b.tabIndex = b === anchor ? 0 : -1;
    });
  }
  const now = $("#pbk-am-types-now");
  if (now) {
    now.innerHTML = picked.map(t => pbkAmTypeChip(t)).join("");
  }
}

function pbkAmPickType(t) {
  const picked = pbkAmGetTypes();
  const idx = picked.indexOf(t);
  if (idx >= 0) {
    picked.splice(idx, 1);
  } else {
    picked.push(t);
  }
  pbkAmSetTypes(picked);
  pbkAmSyncTypes();
}

function pbkAmSyncMoveSlot(input) {
  const slot = input.closest(".pbk-slot");
  const val = input.value.trim().toUpperCase();
  const st = pbkMoveState(val);
  slot.dataset.state = st.state;
  if (st.type) {
    slot.style.setProperty("--pbk-t", `var(--bf-t-${st.type})`);
  } else {
    slot.style.removeProperty("--pbk-t");
  }
  if (st.tip) {
    slot.dataset.tipTitle = st.tipTitle;
    slot.dataset.tip = st.tip;
  } else {
    delete slot.dataset.tipTitle;
    delete slot.dataset.tip;
  }
  pbkSetInvalid(input, st.state === "bad");
  slot.querySelector(".pbk-face").innerHTML = pbkMoveFaceHtml(val);
}

function pbkAmSetLevelMoves(rows) {
  const list = $("#pbk-lvs");
  if (list) {
    list.innerHTML = (rows.length > 0 ? rows : [[1, ""]]).map(([lvl, mv]) => pbkAmLevelRowHtml(lvl, mv)).join("");
  }
}

function pbkAmBaseResults(q) {
  const list = $("#pbk-base-list");
  const input = $("#pbk-base-q");
  const hits = q.trim() ? matchingSpeciesEntries(q, 8) : [];
  list.innerHTML = hits
    .map(
      (s, i) => `<li role="option" id="pbk-base-opt-${i}" data-pbk-base="${s.const}" aria-selected="${i === 0}">
        <span class="pbk-spr"><img src="${SPRITE_BASE}/${esc(s.slug)}/front.png" alt="" width="40" height="40" onerror="this.remove()" /></span>
        <span class="pbk-base-txt"><b>${esc(s.name)}</b><span>${pbkDex(s)} · BST ${s.bst ?? "—"}</span></span>
      </li>`,
    )
    .join("");
  if (q.trim() && hits.length === 0) {
    list.innerHTML = `<li class="pbk-base-none" role="presentation">No species named “${esc(q.trim())}”</li>`;
  }
  list.hidden = !q.trim();
  input.setAttribute("aria-expanded", String(!list.hidden));
  input.setAttribute("aria-activedescendant", hits.length > 0 ? "pbk-base-opt-0" : "");
}

/** Fill the form from a base species: everything the editor knows about it. */
function pbkAmApplyBase(speciesConst) {
  const s = spByConst.get(speciesConst);
  if (!s) {
    return;
  }
  pbkAm.base = s;
  const copied = [];
  const ab = abil.current[speciesConst];
  const abName = id => (id ? abilById.get(id)?.name || "" : "");
  $("#mon-ab1").value = abName(ab?.ability1);
  $("#mon-ab2").value = abName(ab?.ability2);
  $("#mon-ab3").value = abName(ab?.hidden);
  [0, 1, 2].forEach(i => {
    $(`#mon-in${i + 1}`).value = abName(ab?.innates?.[i]);
  });
  if (ab) {
    copied.push("abilities");
  }
  const toConst = id => {
    const m = moveById.get(id);
    return m
      ? m.name
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "_")
          .replace(/^_|_$/g, "")
      : "";
  };
  const levelMoves = (learn.current[speciesConst] || []).map(([lvl, id]) => [lvl, toConst(id)]).filter(([, m]) => m);
  pbkAmSetLevelMoves(levelMoves);
  if (levelMoves.length > 0) {
    copied.push(`${levelMoves.length} level-up moves`);
  }
  const eggs = egg.current[speciesConst] || [];
  document.querySelectorAll(".mon-egg").forEach((inp, i) => {
    inp.value = eggs[i] || "";
    pbkAmSyncMoveSlot(inp);
  });
  if (eggs.length > 0) {
    copied.push("egg moves");
  }
  const tune = sp.current[speciesConst];
  const tier = document.querySelector(`.pbk-am-tier[value="${Number(tune?.eggTier) || 0}"]`);
  if (tier) {
    tier.checked = true;
  }
  $("#mon-cost").value = tune?.cost ?? 3;
  if (tune) {
    copied.push("egg tier and cost");
  }
  const note = $("#pbk-base-note");
  const writeNote = () => {
    if (!note || pbkAm.base !== s) {
      return;
    }
    const sprites = ["front", "back"].filter(k => monSprites[k]).map(k => `${k} sprite`);
    const parts = [...copied, ...sprites];
    const missing = [eggs.length === 0 && "egg moves", !tune && "egg tier/cost"].filter(Boolean);
    note.innerHTML = `Loaded <b>${esc(s.name)}</b>: ${esc(parts.join(", ") || "nothing the editor stores")}.${missing.length > 0 ? ` This form has no ${esc(missing.join(" or "))} of its own.` : ""} Set the name, typing and base stats.`;
  };
  monSprites.front = null;
  monSprites.back = null;
  monSprites.shinyFront = null;
  monSprites.shinyBack = null;
  drawMonPreviews();
  for (const key of ["front", "back"]) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const sprUrl = `${SPRITE_BASE}/${s.slug}/${key}.png`;
    img.onload = () => {
      erNormalizeSpriteImage(img, sprUrl, normImg => {
        if (pbkAm.base !== s) {
          return;
        }
        monSprites[key] = normImg;
        monSpritesDirty = true;
        drawMonPreviews();
        writeNote();
        pbkAmRefresh();
      });
    };
    img.src = sprUrl;
  }
  const ref = $("#pbk-am-bst-ref");
  if (ref) {
    ref.textContent = s.bst ? `${s.name} has BST ${s.bst}` : "Each 1–255";
  }
  $("#pbk-base-q").value = "";
  pbkAmBaseResults("");
  writeNote();
  pbkAmRefresh();
  $("#mon-name").focus();
}

/** Per-render listeners for Add a Mon (die with the markup on the next render). */
function pbkAmWire(wrap) {
  if (!wrap) {
    return;
  }
  const baseQ = wrap.querySelector("#pbk-base-q");
  const baseList = wrap.querySelector("#pbk-base-list");
  baseQ.addEventListener("input", () => pbkAmBaseResults(baseQ.value));
  baseQ.addEventListener("keydown", e => {
    const opts = [...baseList.querySelectorAll("[data-pbk-base]")];
    let i = opts.findIndex(o => o.getAttribute("aria-selected") === "true");
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (opts.length === 0) {
        return;
      }
      i = (i + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
      opts.forEach((o, j) => o.setAttribute("aria-selected", String(i === j)));
      baseQ.setAttribute("aria-activedescendant", opts[i].id);
      opts[i].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && opts[i]) {
      e.preventDefault();
      pbkAmApplyBase(opts[i].dataset.pbkBase);
    } else if (e.key === "Escape") {
      baseQ.value = "";
      pbkAmBaseResults("");
    }
  });
  baseQ.addEventListener("blur", () => setTimeout(() => pbkAmBaseResults(""), 150));
  wrap.addEventListener("mousedown", e => {
    if (e.target.closest?.(".hub-move-drop")) {
      e.preventDefault();
      return;
    }
    const opt = e.target.closest("[data-pbk-base]");
    if (opt) {
      e.preventDefault();
      pbkAmApplyBase(opt.dataset.pbkBase);
    }
  });
  wrap.addEventListener("click", e => {
    const pickOpt = e.target.closest(".hub-move-opt");
    if (pickOpt) {
      const input = pickOpt.parentElement.parentElement.querySelector("[data-pick]");
      if (input && !pickOpt.disabled) {
        pbkAmPick(input, pickOpt.dataset.hubPick);
      }
      return;
    }
    const typeBtn = e.target.closest("[data-pbk-type]");
    if (typeBtn) {
      pbkAmPickType(typeBtn.dataset.pbkType);
      pbkAmRefresh();
      return;
    }
    const step = e.target.closest("[data-pbk-step]");
    if (step) {
      const inp = step.parentElement.querySelector("input");
      inp.value = String(Math.min(50, Math.max(1, (Number(inp.value) || 0) + Number(step.dataset.pbkStep))));
      pbkAmRefresh();
      return;
    }
    if (e.target.closest("[data-pbk-lv-add]")) {
      const list = $("#pbk-lvs");
      const last = [...list.querySelectorAll(".pbk-lv-lvl")].pop();
      list.insertAdjacentHTML("beforeend", pbkAmLevelRowHtml(last ? last.value : 1, ""));
      list.lastElementChild.querySelector(".pbk-lv-mv").focus();
      pbkAmRefresh();
      return;
    }
    if (e.target.closest("[data-pbk-lv-sort]")) {
      const rows = pbkAmValues().levelMoves.map(([l, m], i) => [Number(l) || 0, m, i]);
      rows.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
      pbkAmSetLevelMoves(rows.map(([l, m]) => [l, m]));
      pbkAmRefresh();
      return;
    }
    const del = e.target.closest("[data-pbk-lv-del]");
    if (del) {
      const row = del.closest(".pbk-lv");
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      if ($("#pbk-lvs").children.length === 0) {
        pbkAmSetLevelMoves([]);
      }
      (next || $("#pbk-lvs").lastElementChild)?.querySelector(".pbk-lv-mv")?.focus();
      pbkAmRefresh();
      return;
    }
    const go = e.target.closest("[data-pbk-goto], #pbk-am-issues");
    if (go) {
      const issues = pbkAmIssues();
      const id = go.dataset.pbkGoto || issues[0]?.id;
      pbkAm.showAll = pbkAm.showAll || go.id === "pbk-am-issues";
      if (go.dataset.pbkGoto) {
        pbkAm.touched.add(id);
      }
      pbkAmRefresh();
      pbkAmFocus(
        id,
        issues.find(x => x.id === id),
      );
    }
  });
  wrap.addEventListener("change", () => pbkAmRefresh());
  wrap.addEventListener("input", e => {
    const el = e.target;
    if (el.dataset.pick) {
      hubOpenMoveDrop(el);
      return;
    }
    requestAnimationFrame(pbkAmRefresh);
  });
  // Pickers: typing only searches; the field keeps its stored value until an option is picked.
  wrap.addEventListener("focusin", e => {
    const el = e.target;
    if (el.dataset?.pick && el.dataset.was === undefined) {
      el.dataset.was = el.value;
      el.dataset.current = el.dataset.pick === "ability" ? String(pbkAmAbility(el.value)?.id || "") : el.value;
      el.dataset.ph = el.placeholder;
      const shown = el.dataset.pick === "ability" ? el.value : moveInfoByConst(el.value)?.name || el.value;
      if (shown) {
        el.placeholder = `${shown} — type to replace`;
      }
      el.value = "";
    }
  });
  wrap.addEventListener("focusout", e => {
    const el = e.target;
    if (el.dataset?.pick) {
      setTimeout(() => {
        if (el.isConnected && el !== document.activeElement && el.dataset.was !== undefined) {
          hubCloseMoveDrop(el);
          el.value = el.dataset.was;
          el.placeholder = el.dataset.ph || "";
          delete el.dataset.was;
        }
      }, 150);
      return;
    }
    const id = el.closest(".pbk-lvs") ? "pbk-lvs" : el.closest(".pbk-am-eggs") ? "pbk-eggs" : el.id;
    if (id && el.value !== undefined && (el.value !== "" || pbkAm.touched.size > 0)) {
      pbkAm.touched.add(id);
      pbkAmRefresh();
    }
  });
  wrap.addEventListener("keydown", e => {
    const el = e.target;
    if (
      el.dataset?.pick
      && hubPickKeyDown(
        e,
        el,
        v => pbkAmPick(el, v),
        () => el.blur(),
      )
    ) {
      return;
    }
    if (
      el.matches("[data-pbk-type]")
      && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)
    ) {
      e.preventDefault();
      const all = [...wrap.querySelectorAll("[data-pbk-type]")];
      const cols = getComputedStyle(el.parentElement).gridTemplateColumns.split(" ").length;
      const i = all.indexOf(el);
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
      const next = e.key === "Home" ? all[0] : e.key === "End" ? all.at(-1) : all[i + step];
      if (next) {
        all.forEach(b => {
          b.tabIndex = b === next ? 0 : -1;
        });
        next.focus();
      }
    } else if (
      el.classList.contains("pbk-lv-mv")
      && e.key === "Backspace"
      && el.value === ""
      && !el.dataset.was
      && wrap.querySelectorAll(".pbk-lv").length > 1
    ) {
      e.preventDefault();
      const row = el.closest(".pbk-lv");
      const prev = row.previousElementSibling;
      row.querySelector("[data-pbk-lv-del]").click();
      prev?.querySelector(".pbk-lv-mv")?.focus();
    } else if (el.classList.contains("pbk-lv-mv") && e.key === "Enter") {
      e.preventDefault();
      const row = el.closest(".pbk-lv");
      if (row.nextElementSibling) {
        row.nextElementSibling.querySelector(".pbk-lv-lvl").focus();
      } else {
        wrap.querySelector("[data-pbk-lv-add]").click();
      }
    } else if (el.classList.contains("pbk-lv-lvl") && e.key === "Enter") {
      e.preventDefault();
      el.closest(".pbk-lv").querySelector(".pbk-lv-mv").focus();
    } else if (el.classList.contains("mon-egg") && e.key === "Enter") {
      e.preventDefault();
      const all = [...wrap.querySelectorAll(".mon-egg")];
      all[all.indexOf(el) + 1]?.focus();
    } else if ((e.ctrlKey || e.metaKey) && e.key === "s") {
      e.preventDefault();
      saveMon();
    }
  });
}

/** Commit a picked move const / ability id into an Add a Mon picker field. */
function pbkAmPick(input, value) {
  const ability = input.dataset.pick === "ability";
  const name = ability ? fullAbilityCatalog().find(a => String(a.id) === String(value))?.name || "" : value;
  delete input.dataset.was;
  hubCloseMoveDrop(input);
  input.value = name;
  input.dataset.current = value;
  input.placeholder = input.dataset.ph || "";
  if (ability) {
    pbkReplay(input.closest(".pbk-ab")?.querySelector(".pbk-ab-desc"), "is-swap");
  } else {
    pbkAmSyncMoveSlot(input);
    const slot = input.closest(".pbk-slot");
    pbkReplay(slot, "is-swap");
    pbkReplay(slot.querySelector(".pbk-face"), "is-swap");
  }
  pbkAm.touched.add(input.closest(".pbk-lvs") ? "pbk-lvs" : input.closest(".pbk-am-eggs") ? "pbk-eggs" : input.id);
  pbkAmRefresh();
}

function pbkAmFocus(id, issue) {
  let el = null;
  if (id === "pbk-lvs") {
    el = document
      .querySelectorAll(".pbk-lv")
      [issue?.row ?? 0]?.querySelector(issue?.msg.includes("level") ? ".pbk-lv-lvl" : ".pbk-lv-mv");
  } else if (id === "pbk-eggs") {
    el =
      [...document.querySelectorAll(".mon-egg")].find(i => i.value && !MOVE_SET.has(i.value.trim().toUpperCase()))
      || document.querySelector(".mon-egg");
  } else if (id === "pbk-sprites") {
    el = monSprites.front ? $("#mon-file-back") : $("#mon-file-front");
  } else if (id === "pbk-types") {
    el = document.querySelector("[data-pbk-type]");
  } else {
    el = $(`#${id}`);
  }
  el?.scrollIntoView({
    block: "center",
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
  el?.focus({ preventScroll: true });
}

/** The 8 battle sprites this mon ships, as {name, draw(ctx, img source)} rules. */
function monSpriteFiles() {
  const hue = Number($("#mon-hue")?.value ?? 120);
  const t1f = monSprites.shinyFront ? { src: "shinyFront", hue: 0 } : { src: "front", hue };
  const t1b = monSprites.shinyBack ? { src: "shinyBack", hue: 0 } : { src: "back", hue };
  return [
    { name: "front", src: "front", hue: 0 },
    { name: "back", src: "back", hue: 0 },
    { name: "shiny", ...t1f },
    { name: "shiny-back", ...t1b },
    { name: "shiny-2", src: t1f.src, hue: t1f.hue + 120 },
    { name: "shiny-back-2", src: t1b.src, hue: t1b.hue + 120 },
    { name: "shiny-3", src: t1f.src, hue: t1f.hue + 240 },
    { name: "shiny-back-3", src: t1b.src, hue: t1b.hue + 240 },
    { name: "icon", src: "front", hue: 0 },
  ];
}

function drawSprite(canvas, img, hue) {
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.filter = hue % 360 === 0 ? "none" : `hue-rotate(${hue % 360}deg)`;
  ctx.drawImage(img, 0, 0);
}

function drawMonPreviews() {
  const hue = Number($("#mon-hue")?.value ?? 120);
  const draw = (canvas, img, h) => {
    const cell = canvas.closest(".pbk-pv-cell, .pbk-up-well, .pbk-am-portrait");
    cell?.classList.toggle("is-empty", !img);
    if (img) {
      drawSprite(canvas, img, h);
    }
  };
  const wrap = $("#mon-previews");
  if (wrap) {
    const files = new Map(monSpriteFiles().map(f => [f.name, f]));
    const groups = [
      ["Normal", "", "", ["front", "back"]],
      ["Tier 1", "★", monSprites.shinyFront ? "uploaded" : `${hue}°`, ["shiny", "shiny-back"]],
      ["Tier 2", "★★", "+120°", ["shiny-2", "shiny-back-2"]],
      ["Tier 3", "★★★", "+240°", ["shiny-3", "shiny-back-3"]],
    ];
    wrap.innerHTML = groups
      .map(
        ([label, stars, note, names]) => `<figure class="pbk-pv">
          <figcaption>${stars ? `<span class="pbk-pv-stars">${stars}</span>` : ""}${label}${note ? `<span class="pbk-pv-note">${note}</span>` : ""}</figcaption>
          <div class="pbk-pv-pair">${names.map(n => `<span class="pbk-pv-cell" data-tip="${n}.png"><canvas data-spritefile="${n}" width="1" height="1"></canvas></span>`).join("")}</div>
        </figure>`,
      )
      .join("");
    for (const canvas of wrap.querySelectorAll("canvas[data-spritefile]")) {
      const f = files.get(canvas.dataset.spritefile);
      draw(canvas, f ? monSprites[f.src] : null, f?.hue ?? 0);
    }
  }
  for (const canvas of document.querySelectorAll(".pbk-am canvas[data-upload]")) {
    const key = canvas.dataset.upload === "hero" ? "front" : canvas.dataset.upload;
    const img = monSprites[key];
    draw(canvas, img, 0);
    const tile = canvas.closest(".pbk-up");
    const state = tile?.querySelector(".pbk-up-state");
    if (state) {
      const optional = key === "shinyFront" || key === "shinyBack";
      tile.dataset.state = img ? "ok" : optional ? "optional" : "required";
      state.textContent = img
        ? `${img.naturalWidth}×${img.naturalHeight} · replace`
        : optional
          ? "Optional · hue-shifted"
          : "Required · upload PNG";
    }
  }
}

function monAtlasJson(name, w, h) {
  return JSON.stringify({
    textures: [
      {
        image: `${name}.png`,
        format: "RGBA8888",
        size: { w, h },
        scale: 1,
        frames: [
          {
            filename: "0001.png",
            rotated: false,
            trimmed: false,
            sourceSize: { w, h },
            spriteSourceSize: { x: 0, y: 0, w, h },
            frame: { x: 0, y: 0, w, h },
          },
        ],
      },
    ],
    meta: { app: "er-editor", version: "1.0" },
  });
}

function loadMonIntoForm(speciesConst) {
  const m = MONS_LIVE[speciesConst];
  if (!m) {
    return;
  }
  $("#mon-name").value = m.name;
  $("#mon-id").value = m.id;
  $("#mon-slug").value = m.slug;
  const loadedTypes = Array.isArray(m.types) ? m.types.filter(Boolean) : [];
  pbkAmSetTypes(loadedTypes.length > 0 ? loadedTypes : ["NORMAL"]);
  $("#mon-catch").value = m.catchRate ?? 45;
  document.querySelectorAll(".mon-stat").forEach((inp, i) => {
    inp.value = m.baseStats?.[i] ?? 50;
  });
  [1, 2, 3].forEach(i => {
    $(`#mon-ab${i}`).value = m.abilities?.[i - 1] ?? "";
    $(`#mon-in${i}`).value = m.innates?.[i - 1] ?? "";
  });
  const tier = document.querySelector(`.pbk-am-tier[value="${Number(m.eggTier) || 0}"]`);
  if (tier) {
    tier.checked = true;
  }
  $("#mon-cost").value = m.cost ?? 3;
  document.querySelectorAll(".mon-egg").forEach((inp, i) => {
    inp.value = m.eggMoves?.[i] ?? "";
    pbkAmSyncMoveSlot(inp);
  });
  pbkAmSetLevelMoves((m.levelUpMoves ?? []).map(lm => [lm.level, lm.move]));
  // Pull the existing sprites into the studio so previews show (jsDelivr sends CORS).
  monSpritesDirty = false;
  for (const [key, file] of [
    ["front", "front"],
    ["back", "back"],
    ["shinyFront", "shiny"],
    ["shinyBack", "shiny-back"],
  ]) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const sprUrl = `${SPRITE_BASE}/${m.slug}/${file}.png`;
    img.onload = () => {
      erNormalizeSpriteImage(img, sprUrl, normImg => {
        monSprites[key] = normImg;
        drawMonPreviews();
      });
    };
    img.src = sprUrl;
  }
  refreshMonBst();
  pbkAmSyncTypes();
  pbkAm.base = null;
  pbkAm.touched.clear();
  pbkAm.showAll = false;
  pbkAm.baseline = pbkAmSnapshot();
  pbkAmRefresh();
  monSetStatus(`Editing ${m.name}: saving updates it in place.`);
}

function monSetStatus(msg, color) {
  const el = $("#mon-status");
  if (el) {
    el.textContent = msg;
    el.dataset.tone = color === ERR ? "bad" : color ? "ok" : "";
    delete el.dataset.issues;
  }
}

async function saveMon() {
  if (commitInFlight) {
    return;
  }
  const issues = pbkAmIssues();
  if (issues.length > 0) {
    pbkAm.showAll = true;
    pbkAmRefresh();
    pbkAmFocus(issues[0].id, issues[0]);
    monSetStatus(`Fix ${issues.length === 1 ? "1 thing" : `${issues.length} things`} first: ${issues[0].msg}`, ERR);
    $("#mon-status").dataset.issues = "1"; // pbkAmRefresh keeps this message in step with the live issues
    return;
  }
  const password = getEditorPassword();
  if (!password) {
    openStaffAuth({ invalid: true, action: "save" });
    monSetStatus("Enter the editor password in Staff Auth (top bar) first.", ERR);
    return;
  }
  const v = pbkAmValues();
  const name = v.name;
  const speciesConst = constify(name);
  const isUpdate = MONS_LIVE[speciesConst] !== undefined;
  const slug = v.slug || slugify(name);
  const levelMoves = v.levelMoves
    .filter(([lvl, mv]) => mv || lvl !== "")
    .map(([lvl, mv]) => ({ level: Number(lvl), move: mv }));
  const canonicalAbility = a => pbkAmAbility(a)?.name || a;

  const entry = {
    id: isUpdate ? MONS_LIVE[speciesConst].id : Number($("#mon-id").value) || monNextId(),
    name,
    slug,
    types: v.types.length <= 1 ? [v.types[0] || "NORMAL", null] : v.types,
    baseStats: v.stats.map(Number),
    abilities: v.abilities.map(canonicalAbility),
    innates: v.innates.map(canonicalAbility),
    catchRate: Number(v.catchRate) || 45,
    eggTier: Number(v.eggTier) || 0,
    cost: Number(v.cost) || 3,
    levelUpMoves: levelMoves,
    eggMoves: v.eggMoves.filter(Boolean),
  };

  // Anything typed after this point would not be in the upload, so the form is held until it is done.
  commitInFlight = true;
  lockEditing(true);
  try {
    // 1) Sprites (only when new files are in the studio).
    if (monSpritesDirty || !isUpdate) {
      monSetStatus("Rendering + uploading sprites…");
      const files = [];
      for (const f of monSpriteFiles()) {
        const img = monSprites[f.src];
        if (!img) {
          continue;
        }
        const canvas = document.createElement("canvas");
        drawSprite(canvas, img, f.hue);
        files.push({ name: `${f.name}.png`, contentBase64: canvas.toDataURL("image/png").split(",")[1] });
        files.push({
          name: `${f.name}.json`,
          contentBase64: btoa(monAtlasJson(f.name, canvas.width, canvas.height)),
        });
      }
      const upRes = await fetch(`${WORKER_URL}/upload-assets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, slug, files, author: $("#author").value }),
      });
      const upData = await upRes.json().catch(() => ({}));
      if (!upRes.ok || !upData.ok) {
        if (upRes.status === 401 || upData.error === "unauthorized") {
          handleStaffUnauthorized("upload sprites");
        }
        monSetStatus(`Sprite upload failed: ${upData.error || upRes.status}`, ERR);
        return;
      }
    }
    // 2) The mon entry itself.
    monSetStatus("Saving mon data…");
    const res = await fetch(`${WORKER_URL}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        password,
        file: "custom-mons",
        delta: { [speciesConst]: entry },
        author: $("#author").value,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      if (res.status === 401 || data.error === "unauthorized") {
        handleStaffUnauthorized("save");
      }
      monSetStatus(`Save failed: ${data.error || res.status}`, ERR);
      return;
    }
    markStaffAuthVerified(password);
    MONS_LIVE[speciesConst] = entry;
    monSpritesDirty = false;
    pbkAm.baseline = pbkAmSnapshot();
    pbkAmRefresh();
    monSetStatus(`Saved ✓ ${name} (#${entry.id}). It joins the game on the next deploy.`, "var(--ok)");
    setStatus(`Custom mon ${name} saved ✓ - use "Commit & Deploy" when you want it live on staging.`, "var(--ok)");
  } catch (err) {
    monSetStatus(`Error: ${err}`, ERR);
  } finally {
    commitInFlight = false;
    lockEditing(false);
  }
}

// ---- Render dispatch --------------------------------------------------------------
// ---- Pokedex Editor (Learnsets / TMs / Abilities) --------------------------
// const/id → species object, filled in init() (avoids O(n²) lookups in render).
const spByConst = new Map();
const spById = new Map();
const spByBattleIdentity = new Map(); // `${speciesId}:${formIndex}` -> base/form picker entry
const spBySearchKey = new Map(); // normalized display name/alias/CONST -> picker entry

function battleIdentityKey(speciesId, formIndex) {
  return `${speciesId}:${Number.isInteger(formIndex) ? formIndex : 0}`;
}

function ctrSpeciesEntryForIdentity(speciesId, formIndex) {
  return spByBattleIdentity.get(battleIdentityKey(speciesId, formIndex)) || spById.get(speciesId) || null;
}

function speciesSearchKey(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function speciesSearchValues(species) {
  const liveName = species ? currentSpeciesName(species) : "";
  const values = [
    liveName,
    species?.name,
    ...(Array.isArray(species?.aliases) ? species.aliases : []),
    species?.const,
  ].filter(Boolean);
  const parenthetical = String(species?.name || "").match(/^(.+?) \((.+)\)$/);
  if (parenthetical) {
    values.push(`${parenthetical[2]} ${parenthetical[1]}`, `${parenthetical[1]} ${parenthetical[2]}`);
  }
  return [...new Set(values)];
}

function registerSpeciesSearchEntry(species) {
  for (const value of speciesSearchValues(species)) {
    spBySearchKey.set(speciesSearchKey(value), species);
  }
}

function resolveSpeciesInput(value) {
  const direct = spByConst.get(
    String(value || "")
      .trim()
      .toUpperCase(),
  );
  return direct || spBySearchKey.get(speciesSearchKey(value)) || null;
}

function speciesDatalistOptionsHtml(speciesEntries) {
  return speciesEntries
    .flatMap(species =>
      speciesSearchValues(species).map(
        value =>
          `<option value="${esc(value)}" label="${esc(value === species.const ? species.name : species.const)}"></option>`,
      ),
    )
    .join("");
}

function matchingSpeciesEntries(query, limit = 24) {
  const queryKey = speciesSearchKey(query);
  if (!queryKey) {
    return [];
  }
  const queryTokens = queryKey.split(" ");
  const ranked = [];
  for (const species of spByConst.values()) {
    const keys = speciesSearchValues(species).map(speciesSearchKey);
    let score = 99;
    for (const key of keys) {
      if (key === queryKey) {
        score = Math.min(score, 0);
      } else if (key.startsWith(queryKey)) {
        score = Math.min(score, 1);
      } else if (key.includes(queryKey)) {
        score = Math.min(score, 2);
      } else if (queryTokens.every(token => key.includes(token))) {
        score = Math.min(score, 3);
      }
    }
    if (score < 99) {
      ranked.push({ species, score });
    }
  }
  return ranked
    .sort((a, b) => a.score - b.score || a.species.name.localeCompare(b.species.name))
    .slice(0, limit)
    .map(entry => entry.species);
}

function isRuntimeSpeciesForm(species) {
  return Boolean(species?.baseConst && Number.isInteger(species?.formIndex) && species.formIndex > 0);
}

function pokedexSpeciesUniverse() {
  const seen = new Set();
  return [...POKEDEX_SPECIES, ...TRAINER_SPECIES_FORMS].filter(species => {
    if (!species?.const || seen.has(species.const)) {
      return false;
    }
    seen.add(species.const);
    return true;
  });
}

function openCtrSpeciesDrop(input) {
  const drop = input.parentElement?.querySelector(".ctr-species-drop");
  if (!drop) {
    return;
  }
  const matches = matchingSpeciesEntries(input.value);
  const fusion = input.classList.contains("ctr-fusion-species");
  drop.innerHTML = matches
    .map(species => {
      const form = Number.isInteger(species.formIndex) ? `Form ${species.formIndex}` : "Base species";
      return `<button type="button" class="ctr-species-opt" role="option" data-idx="${input.dataset.idx}" data-species="${esc(species.const)}" data-fusion="${fusion ? "1" : "0"}">
        <span>${esc(species.name)}</span><small>${esc(species.const)} · ${form}</small>
      </button>`;
    })
    .join("");
  drop.classList.toggle("open", matches.length > 0);
  if (matches.length > 0) {
    const inputRect = input.getBoundingClientRect();
    const menuHeight = Math.min(280, drop.scrollHeight);
    drop.classList.toggle("above", inputRect.bottom + menuHeight > window.innerHeight && inputRect.top > menuHeight);
  } else {
    drop.classList.remove("above");
  }
}

function closeCtrSpeciesDrops() {
  document.querySelectorAll(".ctr-species-drop.open").forEach(drop => drop.classList.remove("open"));
}

/** The Pokedex tabs' species list: ALL species, filtered by the header search + ability filter, sorted. */
function pokedexList() {
  const raw = ($("#search").value || "").trim();
  const qLow = raw.toLowerCase();
  const f = speciesSearchKey(raw);
  const tokens = f.split(" ").filter(Boolean);
  let universe = pokedexSpeciesUniverse();
  if (hubAbilFilterId > 0) {
    universe = universe.filter(s => hubSpeciesAbilSlots(s.const, hubAbilFilterId, hubAbilFilterScope).length > 0);
  }
  const list = f
    ? universe.filter(
        s =>
          speciesSearchValues(s).some(value => {
            const key = speciesSearchKey(value);
            return key.includes(f) || tokens.every(token => key.includes(token));
          }) || Boolean(hubQueryAbilityMatches(s.const, qLow, f)),
      )
    : universe;
  const byDex = $("#sort").value === "dex";
  return [...list].sort((a, b) =>
    byDex ? (a.dex ?? 99999) - (b.dex ?? 99999) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name),
  );
}

const powStr = m => (m && m.power > 1 ? String(m.power) : "—");
const moveLabel = m => (m ? `${esc(m.name)} <small>${esc(m.type)} · ${esc(m.category)} · ${powStr(m)}</small>` : "—");

/** Is the selected species modified in the given pokedex domain? */
function pdDirty(c, tab) {
  if (tab === "learnsets") {
    return !jsonEq(learn.current[c], learn.baseline[c]);
  }
  if (tab === "tms") {
    return !jsonEq(tms.current[c], tms.baseline[c]);
  }
  return !jsonEq(abil.current[c], abil.baseline[c]);
}

/** Left species list (shared by all three pokedex tabs). */
function pdListHtml() {
  return pokedexList()
    .map(s => {
      const sprite = s.slug ? `${SPRITE_BASE}/${s.slug}/front.png` : "";
      const dirty = pdDirty(s.const, activeTab);
      return `<button type="button" class="pd-sp${s.const === pdSelected ? " sel" : ""}" data-pdpick="${s.const}">
        <img src="${sprite}" alt="" loading="lazy" onerror="this.style.visibility='hidden'" />
        <span class="nm">${esc(currentSpeciesName(s))} <small>#${s.dex ?? "—"}</small></span>
        ${dirty ? '<span class="pd-dot">●</span>' : ""}
      </button>`;
    })
    .join("");
}

/** The full move palette (all moves, current sort). Filtered live by filterPalette(). */
function paletteHtml() {
  const list = [...MOVES_RICH];
  if (palSort === "type") {
    list.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  } else if (palSort === "power") {
    list.sort((a, b) => (b.power || 0) - (a.power || 0) || a.name.localeCompare(b.name));
  } else {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }
  return list
    .map(
      m => `<button type="button" class="pal-move" draggable="true" data-moveid="${m.id}"
        data-hay="${esc(`${m.name} ${m.type} ${m.category}`.toLowerCase())}">
        <span class="mname">${esc(m.name)}</span>
        <span class="mmeta"><span class="tcol">${esc(m.type)}</span> · ${esc(m.category)} · Pwr ${powStr(m)} · Acc ${
          m.accuracy > 0 ? m.accuracy : "—"
        } · PP ${m.pp}</span>
      </button>`,
    )
    .join("");
}

const paletteControlsHtml = withLevel => `
  <input id="pal-search" type="search" placeholder="Filter moves…" autocomplete="off" value="${esc(palQuery)}" />
  <select id="pal-sort" title="Sort the move palette">
    <option value="name"${palSort === "name" ? " selected" : ""}>Name</option>
    <option value="type"${palSort === "type" ? " selected" : ""}>Type</option>
    <option value="power"${palSort === "power" ? " selected" : ""}>Power</option>
  </select>
  ${withLevel ? `<label style="text-transform:none">Add at Lv <input id="pd-newlevel" type="number" min="1" max="100" value="${newMoveLevel}" /></label>` : ""}`;

/** Hide palette entries that don't match the current query (no re-render → keeps focus). */
function filterPalette() {
  // The Pokédex Hub palette renders its matches lazily (search + type + category); see hubPalFill().
  if (document.querySelector("#pal.hub-pal-list")) {
    hubPalFill();
    return;
  }
  const q = palQuery.trim().toLowerCase();
  let shown = 0;
  document.querySelectorAll("#pal .pal-move").forEach(el => {
    el.hidden = q !== "" && !el.dataset.hay.includes(q);
    shown += el.hidden ? 0 : 1;
  });
  const count = document.getElementById("pal-count");
  if (count) {
    count.textContent = `${shown.toLocaleString()} move${shown === 1 ? "" : "s"}`;
  }
}

/** One clickable evolution-relative chip (jumps to edit that species in the same tab). */
function evoChipHtml(id) {
  const rel = spById.get(id);
  if (!rel) {
    return "";
  }
  const sprite = rel.slug ? `${SPRITE_BASE}/${rel.slug}/front.png` : "";
  const dirty = pdDirty(rel.const, activeTab);
  return `<button type="button" class="evo-chip${dirty ? " dirty" : ""}" data-pdpick="${rel.const}" title="Edit ${esc(rel.name)}">
    <img src="${sprite}" alt="" loading="lazy" onerror="this.style.visibility='hidden'" />${esc(rel.name)}${dirty ? " ●" : ""}
  </button>`;
}

/** Collect the WHOLE evolutionary line around a species: all ancestors + all descendants. */
function collectEvoLine(id) {
  const ancestors = [];
  const seen = new Set([id]);
  let cur = id;
  for (let guard = 0; guard < 20; guard++) {
    const prevo = (EVOS[cur]?.from || []).find(p => !seen.has(p));
    if (prevo === undefined) {
      break;
    }
    ancestors.unshift(prevo);
    seen.add(prevo);
    cur = prevo;
  }
  const descendants = [];
  const queue = [...(EVOS[id]?.to || [])];
  while (queue.length > 0 && descendants.length < 30) {
    const n = queue.shift();
    if (seen.has(n)) {
      continue;
    }
    seen.add(n);
    descendants.push(n);
    queue.push(...(EVOS[n]?.to || []));
  }
  return { ancestors, descendants };
}

/** The evolution chain row: the full line (pre-evos → THIS → all evolutions), all clickable. */
function evoChainHtml(s) {
  const { ancestors, descendants } = collectEvoLine(s.id);
  if (ancestors.length === 0 && descendants.length === 0) {
    return "";
  }
  const arrow = '<span class="evo-arrow">→</span>';
  const from = ancestors.map(evoChipHtml).filter(Boolean).join(arrow);
  const to = descendants.map(evoChipHtml).filter(Boolean).join(" ");
  const here = `<span class="evo-here">${esc(s.name)}</span>`;
  return `<div class="evo-chain">
    ${from ? `${from}${arrow}` : ""}${here}${to ? `${arrow}${to}` : ""}
  </div>`;
}

function pdHeadHtml(s) {
  const sprite = s.slug ? `${SPRITE_BASE}/${s.slug}/front.png` : "";
  const dirty = pdDirty(s.const, activeTab);
  const runtimeForm = isRuntimeSpeciesForm(s);
  return `<div class="pd-head">
    <img src="${sprite}" alt="" onerror="this.style.visibility='hidden'" />
    <div>
      <div class="pd-title">${esc(currentSpeciesName(s))} <small>#${s.dex ?? "—"} · ${esc(s.const)}</small></div>
    </div>
    ${runtimeForm ? '<span class="badge">battle form</span>' : dirty ? '<span class="badge edited">modified</span>' : ""}
    ${runtimeForm ? "" : `<button type="button" class="pd-revert" data-pdrevert="${s.const}"${dirty ? "" : " disabled"}>↺ Revert</button>`}
  </div>
  ${evoChainHtml(s)}`;
}

function renderLearnsets(root) {
  root.innerHTML = `<div class="pd"><aside class="pd-list">${pdListHtml()}</aside><section class="pd-main" id="pd-main"></section></div>`;
  const main = $("#pd-main");
  if (!pdSelected) {
    main.innerHTML = '<div class="empty">Select a species from the list to edit its level-up learnset.</div>';
    return;
  }
  const s = spByConst.get(pdSelected);
  const runtimeForm = isRuntimeSpeciesForm(s);
  const rows = (learn.current[pdSelected] || [])
    .map(([lvl, mv], idx) => ({ lvl, mv, idx }))
    .sort((a, b) => a.lvl - b.lvl || a.idx - b.idx);
  const rowsHtml = rows
    .map(
      r => `<div class="ls-row" data-idx="${r.idx}">
        <input class="ls-level" type="number" min="1" max="100" value="${r.lvl}" data-idx="${r.idx}"${runtimeForm ? " disabled" : ""} />
        <span class="ls-move">${r.lvl === 1 ? '<span class="ls-lv1">START</span> ' : ""}${moveLabel(moveById.get(r.mv))}</span>
        ${runtimeForm ? "" : `<button type="button" class="ls-del" data-idx="${r.idx}" title="Remove">✕</button>`}
      </div>`,
    )
    .join("");
  main.innerHTML = `${pdHeadHtml(s)}
    <div class="pd-cols${runtimeForm ? " pd-runtime-form" : ""}">
      <div class="pd-col">
        <div class="pd-col-head">${runtimeForm ? "Inherited from base species" : `Learnable ${paletteControlsHtml(true)}`}</div>
        ${runtimeForm ? '<div class="pd-empty">This battle form uses its base species level-up pool.</div>' : `<div class="pal" id="pal">${paletteHtml()}</div>`}
      </div>
      <div class="pd-col">
        <div class="pd-col-head">Current learnset (${rows.length})</div>
        <div class="ls-list" data-drop="learn">${rowsHtml || '<div class="pd-empty">No level-up moves. Click or drag a move from the left to add one.</div>'}</div>
      </div>
    </div>`;
  if (!runtimeForm) {
    filterPalette();
  }
}

function renderTMs(root) {
  root.innerHTML = `<div class="pd"><aside class="pd-list">${pdListHtml()}</aside><section class="pd-main" id="pd-main"></section></div>`;
  const main = $("#pd-main");
  if (!pdSelected) {
    main.innerHTML = '<div class="empty">Select a species from the list to edit which TM/move it can learn.</div>';
    return;
  }
  const s = spByConst.get(pdSelected);
  const runtimeForm = isRuntimeSpeciesForm(s);
  const ids = (tms.current[pdSelected] || []).slice().sort((a, b) => {
    const ma = moveById.get(a);
    const mb = moveById.get(b);
    return (ma?.name || "").localeCompare(mb?.name || "");
  });
  const listHtml = ids
    .map(
      id => `<div class="tm-row" data-moveid="${id}">
        <span class="tm-move">${moveLabel(moveById.get(id))}</span>
        ${runtimeForm ? "" : `<button type="button" class="tm-del" data-moveid="${id}" title="Remove">✕</button>`}
      </div>`,
    )
    .join("");
  main.innerHTML = `${pdHeadHtml(s)}
    <div class="pd-cols${runtimeForm ? " pd-runtime-form" : ""}">
      <div class="pd-col">
        <div class="pd-col-head">${runtimeForm ? "Inherited from base species" : `All moves ${paletteControlsHtml(false)}`}</div>
        ${runtimeForm ? '<div class="pd-empty">This battle form uses its base species TM pool.</div>' : `<div class="pal" id="pal">${paletteHtml()}</div>`}
      </div>
      <div class="pd-col">
        <div class="pd-col-head">TM-learnable (${ids.length})</div>
        <div class="tm-list" data-drop="tm">${listHtml || '<div class="pd-empty">No TM moves. Click or drag a move from the left to add one.</div>'}</div>
      </div>
    </div>`;
  if (!runtimeForm) {
    filterPalette();
  }
}

const ABIL_SLOT_LABEL = {
  ability1: "Ability 1",
  ability2: "Ability 2",
  hidden: "Hidden Ability",
  innate0: "Innate 1",
  innate1: "Innate 2",
  innate2: "Innate 3",
};

function abilSlotHtml(cur, slot, readOnly = false) {
  const a = abilById.get(getAbilSlot(cur, slot));
  const isInnate = slot.startsWith("innate");
  const studioJump =
    a && window.erAbilityStudio?.available?.()
      ? `<button type="button" class="hub-studio-btn" data-open-studio="${a.id}" title="Open ${esc(a.name)} directly in Ability Studio">⚡ Studio</button>`
      : "";
  return `<div class="abil-slot${slot === "hidden" || isInnate ? " hidden-slot" : ""}">
    <div class="abil-slot-top"><label>${ABIL_SLOT_LABEL[slot]}</label>${studioJump}</div>
    <div class="combo">
      <input class="abil-input" data-slot="${slot}" placeholder="Search name or description…" autocomplete="off" value="${esc(a ? a.name : "")}"${readOnly ? " disabled" : ""} />
      ${readOnly ? "" : `<div class="abil-drop" data-slot="${slot}"></div>`}
    </div>
    <div class="abil-cur">
      <div class="acur-name">${a ? esc(a.name) : "<span style='color:var(--muted)'>none</span>"}</div>
      <div class="acur-desc">${a ? esc(a.description) : ""}</div>
    </div>
  </div>`;
}

/** The Abilities tab opens straight into the Ability Studio the first time (Assignments stays one click away). */
let abilitiesStudioOpened = false;
function renderAbilities(root) {
  const studio = window.erAbilityStudio;
  const studioAvailable = studio?.available?.();
  if (studioAvailable && !abilitiesStudioOpened) {
    abilitiesStudioOpened = true;
    if (studio.mode() !== "studio") {
      // setMode re-renders this tab in Studio mode.
      studio.setMode("studio");
      return;
    }
  }
  const editorMode = studioAvailable ? studio.mode() : "assignments";
  const modeBar =
    studioAvailable && editorMode !== "studio"
      ? `<div class="ability-mode-bar"><div class="ability-mode-switch"><button type="button" data-ability-mode="assignments" class="${editorMode === "assignments" ? "active" : ""}">Assignments</button><button type="button" data-ability-mode="studio" class="${editorMode === "studio" ? "active" : ""}">Ability Studio</button></div><span class="ability-mode-note">Create mechanics, then assign the ability to a species slot.</span></div>`
      : "";
  root.innerHTML = `${modeBar}<div id="ability-mode-content"></div>`;
  root.querySelectorAll("[data-ability-mode]").forEach(button => {
    button.addEventListener("click", event => {
      event.stopPropagation();
      studio?.setMode?.(button.dataset.abilityMode);
    });
  });
  const modeRoot = $("#ability-mode-content");
  if (editorMode === "studio") {
    studio.renderContent(modeRoot);
    modeRoot.addEventListener("click", event => {
      event.stopPropagation();
      studio.handleClick(event);
    });
    modeRoot.addEventListener("input", event => {
      event.stopPropagation();
      studio.handleInput(event.target);
    });
    return;
  }
  modeRoot.innerHTML = `<div class="pd"><aside class="pd-list">${pdListHtml()}</aside><section class="pd-main" id="pd-main"></section></div>`;
  const main = $("#pd-main");
  if (!pdSelected) {
    main.innerHTML = '<div class="empty">Select a species from the list to edit its ability + innate slots.</div>';
    return;
  }
  const s = spByConst.get(pdSelected);
  const cur = abil.current[pdSelected] || EMPTY_ABIL;
  const runtimeForm = isRuntimeSpeciesForm(s);
  const abilities = ["ability1", "ability2", "hidden"].map(slot => abilSlotHtml(cur, slot, runtimeForm)).join("");
  const innates = ["innate0", "innate1", "innate2"].map(slot => abilSlotHtml(cur, slot, runtimeForm)).join("");
  main.innerHTML = `${pdHeadHtml(s)}
    <div class="abil-group-title">Abilities</div>
    <div class="abil-slots">${abilities}</div>
    <div class="abil-group-title">Innates (ER passives)</div>
    <div class="abil-slots">${innates}</div>`;
}

/** Fill an ability slot's dropdown with up to 60 matches (name OR description). */
function openAbilDrop(slot, query) {
  const drop = document.querySelector(`.abil-drop[data-slot="${slot}"]`);
  if (!drop) {
    return;
  }
  const q = query.trim().toLowerCase();
  const catalog = fullAbilityCatalog();
  const matches = (q === "" ? catalog : catalog.filter(a => a.hay.includes(q))).slice(0, 60);
  drop.innerHTML = matches
    .map(
      a => `<button type="button" class="abil-opt" data-slot="${slot}" data-abilid="${a.id}">
        <span class="aname">${esc(a.name)}</span><span class="adesc">${esc(a.description)}</span>
      </button>`,
    )
    .join("");
  drop.classList.add("open");
}

function closeAbilDrops() {
  document.querySelectorAll(".abil-drop.open").forEach(d => d.classList.remove("open"));
}

// =============================================================================
// Custom Trainers tab — staff-authored trainer teams that spawn in real runs.
// Mirrors the JSON schema in src/data/elite-redux/er-custom-trainers.ts. Team
// members store the species CONST while editing (joined via spByConst/spById),
// converted to numeric speciesId on save.
// =============================================================================

// Trainer-class sprite picker: a curated set of TrainerType enum NAMES known to
// ship a BW sprite (images/trainer/<name>.png in er-assets). The editor uses a
// closed select: display-only sprite labels must never be saved as TrainerTypes.
const TRAINER_CLASS_OPTIONS = [
  "ACE_TRAINER",
  "BEAUTY",
  "BLACK_BELT",
  "BREEDER",
  "CLERK",
  "CYCLIST",
  "DEPOT_AGENT",
  "DOCTOR",
  "FISHERMAN",
  "GUITARIST",
  "HARLEQUIN",
  "HIKER",
  "HOOLIGANS",
  "HOOPSTER",
  "INFIELDER",
  "JANITOR",
  "LADY",
  "LASS",
  "LINEBACKER",
  "MAID",
  "MUSICIAN",
  "NURSE",
  "NURSERY_AIDE",
  "OFFICER",
  "PARASOL_LADY",
  "PILOT",
  "POKEFAN",
  "PRESCHOOLER",
  "PSYCHIC",
  "RANGER",
  "RICH_BOY",
  "ROUGHNECK",
  "SAILOR",
  "SCIENTIST",
  "SMASHER",
  "SNOW_WORKER",
  "STRIKER",
  "SCHOOL_KID",
  "SWIMMER",
  "TWINS",
  "VETERAN",
  "WAITER",
  "WORKER",
  "YOUNGSTER",
  "ROCKET_GRUNT",
  "MAGMA_GRUNT",
  "AQUA_GRUNT",
  "GALACTIC_GRUNT",
  "PLASMA_GRUNT",
  "FLARE_GRUNT",
  "BROCK",
  "MISTY",
  "BLUE",
  "RED",
  "CYNTHIA",
  "STEVEN",
  "WALLACE",
  "LANCE",
  "GIOVANNI",
  "SABRINA",
  "BLAINE",
  "ERIKA",
  "KOGA",
  "SURGE",
];

// Enemy-legal held-item pool: `modifierTypes` keys resolvable by
// resolveHeldItemKey (src/system/llm-director/held-item-resolver.ts). Curated to
// the per-Pokemon held items that make sense on an enemy team.
const HELD_ITEM_OPTIONS = [
  "LEFTOVERS",
  "SHELL_BELL",
  "FOCUS_BAND",
  "QUICK_CLAW",
  "KINGS_ROCK",
  "WIDE_LENS",
  "SCOPE_LENS",
  "GRIP_CLAW",
  "TOXIC_ORB",
  "FLAME_ORB",
  "BATON",
  "SOOTHE_BELL",
  "SOUL_DEW",
  "MYSTICAL_ROCK",
  "GOLDEN_PUNCH",
  "BERRY_POUCH",
  "SILK_SCARF",
  "EVIOLITE",
  "LUCKY_EGG",
  "GOLDEN_EGG",
  "REVIVER_SEED",
  "MULTI_LENS",
];

// Full held-item catalog (editor/data/held-items.json): the complete set of
// enemy-legal keys the game-side resolveHeldItemKey can field, grouped by
// category so the held-item picker can offer type boosters, berries and gems
// (not just the old curated 22). Loaded in init(); falls back to the curated
// HELD_ITEM_OPTIONS (as "utility") when the generated file is absent so the
// picker is never empty. The runtime resolver is the source of truth — keys
// stay free-form, this list is just ergonomics.
let HELD_ITEMS = HELD_ITEM_OPTIONS.map(key => ({ key, label: prettify(key), category: "utility" }));
const HELD_CATEGORY_ORDER = ["booster", "berry", "gem", "utility", "custom"];
const HELD_CATEGORY_LABEL = {
  booster: "type booster",
  berry: "berry",
  gem: "gem",
  utility: "utility",
  custom: "custom item",
};

function syncCustomHeldItemsCatalog(customCatalog) {
  const base = HELD_ITEMS.filter(h => h.category !== "custom");
  const seen = new Set(base.map(h => h.key));
  const entries = [];
  if (window.erItemStudio?.listItems) {
    for (const row of window.erItemStudio.listItems()) {
      const bp = row?.item;
      if (bp?.kind === "held" && bp.name) {
        entries.push([row.id || bp.id, bp]);
      }
    }
  } else if (customCatalog && typeof customCatalog === "object") {
    for (const [slug, bp] of Object.entries(customCatalog)) {
      if (bp?.kind === "held" && bp.name) {
        entries.push([slug, bp]);
      }
    }
  }
  for (const [slug, bp] of entries) {
    if (!slug) {
      continue;
    }
    const modKey = `ER_CUSTOM_${String(slug)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")}`;
    if (seen.has(modKey)) {
      continue;
    }
    seen.add(modKey);
    base.push({ key: modKey, label: String(bp.name).trim(), category: "custom" });
  }
  HELD_ITEMS = base;
}

/** Held-item picker <option>s, sorted by category (boosters → berries → gems →
 *  utility) then label, each tagged with its category for at-a-glance grouping. */
function heldItemsDatalistHtml() {
  const catRank = k => {
    const i = HELD_CATEGORY_ORDER.indexOf(k);
    return i < 0 ? HELD_CATEGORY_ORDER.length : i;
  };
  const sorted = [...HELD_ITEMS].sort(
    (a, b) => catRank(a.category) - catRank(b.category) || (a.label || a.key).localeCompare(b.label || b.key),
  );
  return `<datalist id="helditems-list">${sorted
    .map(
      h =>
        `<option value="${esc(h.key)}">${esc(h.label || prettify(h.key))} · ${esc(HELD_CATEGORY_LABEL[h.category] || h.category || "item")}</option>`,
    )
    .join("")}</datalist>`;
}

// BST curve (defaults from er-balance-knobs: er.elite.bstCaps / er.hell.bstCaps,
// #418/#419). Pairs are [up-to-wave, cap]; past the last wave there is no cap.
const BST_CAPS = {
  elite: [
    [20, 420],
    [40, 480],
    [60, 540],
    [80, 580],
    [100, 600],
  ],
  hell: [
    [20, 460],
    [40, 520],
    [60, 580],
    [80, 620],
    [100, 660],
  ],
};
const DIFFICULTY_OPTIONS = ["youngster", "ace", "elite", "hell"];
const BATTLE_TYPE_OPTIONS = ["single", "double", "triple"];
// Challenge-exclusivity keys must match ErCustomTrainerChallenge in
// er-custom-trainers.ts (one key per Challenges enum member). Labels come from
// the in-game challenge display names (locales/en/challenges.json).
const CHALLENGE_OPTIONS = [
  "none",
  "inverse",
  "monocolor",
  "monogen",
  "doubles",
  "ghost",
  "monotype",
  "maxcost",
  "points",
  "freshstart",
  "flipstat",
  "limitedcatch",
  "limitedsupport",
  "hardcore",
  "passives",
  "usagetier",
  "triples",
];
// Challenge VALUE option lists (editor/data/challenge-values.json), keyed by the
// challenge key above. A challenge present here is "parameterizable": the editor
// shows a second dropdown of human options mapped to the game's numeric value
// encoding. Loaded in init(); empty until then (the value dropdown just hides).
let CHALLENGE_VALUES = {};
/** Whether a challenge key carries a VALUE parameter (has an option list). */
function ctrChallengeIsParameterizable(challenge) {
  return Array.isArray(CHALLENGE_VALUES[challenge]) && CHALLENGE_VALUES[challenge].length > 0;
}
/** Normalize an authored challengeValue: a positive integer, else null (unset). */
function normalizeCtrChallengeValue(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 1 ? n : null;
}

// Named challenge PRESETS (editor/data/challenge-presets.json): {name, challenge,
// challengeValue} configs mined from the achievement catalog (themed mono-type /
// mono-gen runs). A SEPARATE picker from the main challenge dropdown; picking one
// just SETS the challenge kind + value fields (one gating mechanism under the
// hood). Loaded in init(); empty until then (the preset picker hides).
let CHALLENGE_PRESETS = [];
/** <optgroup>s for the preset picker, grouped by challenge kind (its label). */
function ctrPresetOptionsHtml() {
  const groups = new Map();
  for (const p of CHALLENGE_PRESETS) {
    if (!groups.has(p.challenge)) {
      groups.set(p.challenge, []);
    }
    groups.get(p.challenge).push(p);
  }
  let html = "";
  for (const [kind, list] of groups) {
    const groupLabel = CHALLENGE_LABELS[kind] || kind;
    html += `<optgroup label="${esc(groupLabel)}">${list
      .map(p => `<option value="${esc(p.challenge)}:${p.challengeValue}">${esc(p.name)}</option>`)
      .join("")}</optgroup>`;
  }
  return html;
}
const CHALLENGE_LABELS = {
  none: "None",
  inverse: "Inverse Battle",
  monocolor: "Mono Color",
  monogen: "Mono Gen",
  doubles: "Doubles Only",
  ghost: "Ghost Trainers",
  monotype: "Mono Type",
  maxcost: "Max Starter Cost",
  points: "Starter Points",
  freshstart: "Fresh Start",
  flipstat: "Flip Stat",
  limitedcatch: "Limited Catch",
  limitedsupport: "Limited Support",
  hardcore: "Hardcore",
  passives: "Active Passives",
  usagetier: "Usage Tier",
  triples: "Triples Only",
};

/** BST cap for a wave on a ladder (elite/hell); null = past the ladder (no cap). */
function bstCapFor(wave, ladderKey) {
  const ladder = BST_CAPS[ladderKey] || BST_CAPS.elite;
  for (const [upTo, cap] of ladder) {
    if (wave <= upTo) {
      return cap;
    }
  }
  return null;
}

/** Species base-stat total for a CONST (0 when unknown). */
function bstOfConst(speciesConst) {
  return spByConst.get(speciesConst)?.bst ?? 0;
}

/**
 * Normalize a spawnChance to an integer 1-100. Absent/invalid => 100 (mirrors
 * normalizeSpawnChance in er-custom-trainers.ts): 100 = guaranteed once per run.
 */
function normalizeCtrSpawnChance(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 100;
  }
  const n = Math.floor(value);
  return n >= 1 && n <= 100 ? n : 100;
}

/** Normalize a slotChance to an integer 1-100 (absent/invalid => 100). Mirrors
 *  normalizeSlotChance in er-custom-trainers.ts (100 = slot always filled). */
function normalizeCtrSlotChance(value) {
  return normalizeCtrSpawnChance(value);
}

/**
 * Resolve a trainer pick WEIGHT with spawnChance back-compat migration (mirrors
 * resolveErCustomTrainerWeight in er-custom-trainers.ts): a present weight clamps
 * to an integer >= 1; else a legacy spawnChance migrates (clamped >= 1); else 100.
 */
function resolveCtrWeight(weight, spawnChance) {
  const clampAtLeastOne = v => {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      return 1;
    }
    const n = Math.floor(v);
    return n >= 1 ? n : 1;
  };
  if (weight !== undefined && weight !== null) {
    return clampAtLeastOne(weight);
  }
  if (spawnChance !== undefined && spawnChance !== null) {
    return clampAtLeastOne(spawnChance);
  }
  return 100;
}

/** Normalize a spawn WEIGHT to an integer >= 1 (absent/invalid => 100). */
function normalizeCtrWeight(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 100;
  }
  const n = Math.floor(value);
  return n >= 1 ? n : 1;
}

/** Normalize the spawn-density window size to an integer 1-100 (invalid => 10). */
function normalizeCtrWindowSize(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 10;
  }
  const n = Math.floor(value);
  return n >= 1 && n <= 100 ? n : 10;
}

/** Normalize the spawn-density per-window chance to an integer 0-100 (invalid => 25). */
function normalizeCtrWindowChance(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 25;
  }
  const n = Math.floor(value);
  return n >= 0 && n <= 100 ? n : 25;
}

// --- Multi-staff save safety: per-trainer baseline hashing (mirrors the worker's
// custom-trainers-merge.ts EXACTLY, so a hash computed here matches the worker's).
// The editor sends hashCtrTrainerEntry(CTR_LIVE[key]) (the LOAD-time repo version,
// species by id) per modified trainer; the worker compares it against the CURRENT
// repo version to detect a teammate's concurrent edit (same-trainer conflict).

/** Deterministic, key-sorted JSON string (mirror of worker `stableStringify`). */
function ctrStableStringify(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map(ctrStableStringify).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${ctrStableStringify(value[k])}`).join(",")}}`;
}

/** Stable FNV-1a (32-bit) hex hash of a trainer entry (mirror of worker `hashTrainerEntry`). */
function hashCtrTrainerEntry(entry) {
  const s = ctrStableStringify(entry);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/**
 * Per-trainer load-time baseline hashes for a custom-trainers delta: for each
 * MODIFIED trainer (a non-null delta entry whose key existed in the loaded file
 * CTR_LIVE), map key -> hash of the LOADED repo entry. New trainers (absent from
 * CTR_LIVE) and deletions (null) get no baseline, so the worker treats them as a
 * new-id allocation / delete respectively. This drives the worker's same-trainer
 * conflict guard.
 */
function ctrBuildBaselines(delta) {
  const baselines = {};
  for (const [key, value] of Object.entries(delta || {})) {
    if (value !== null && CTR_LIVE && Object.hasOwn(CTR_LIVE, key)) {
      baselines[key] = hashCtrTrainerEntry(CTR_LIVE[key]);
    }
  }
  return baselines;
}

/** Clamp a variant weight to an integer >= 1 (invalid => 1). */
function clampCtrWeight(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 1;
  }
  const n = Math.floor(value);
  return n >= 1 ? n : 1;
}

// The two literal move tokens (resolved to a seeded legal move in-game); they are
// EXEMPT from the move-legality/unknown-move gates and offered at the top of the
// per-member move datalist.
const CTR_MOVE_TOKENS = new Set(["RLA", "RLNA"]);
const CTR_MOVE_TOKEN_LABEL = {
  RLA: "RLA — random legal attacking move",
  RLNA: "RLNA — random legal non-attacking move",
};
function ctrIsMoveToken(v) {
  return CTR_MOVE_TOKENS.has((v || "").trim().toUpperCase());
}

/** A move DISPLAY name (e.g. "Ice Beam") -> the enum KEY the editor/game compare in
 *  ("ICE_BEAM"). Mirror of gen-editor-data's moveNameToEnumKey (and the game's own
 *  init-elite-redux-custom-moves.ts): uppercase, non-alnum runs -> a single "_",
 *  trimmed. This is the ONE normalization for both the legal-move pool (moves-rich
 *  ships DISPLAY names) and every typed move input (so "ice beam" -> "ICE_BEAM"). */
function moveNameToEnumKey(name) {
  return String(name || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** The member-FIELD keys that make up ONE weighted possibility (excludes slot meta:
 *  slotChance / weighted / variants / cur). */
const CTR_MEMBER_FIELDS = [
  "species",
  "formIndex",
  "level",
  "moves",
  "abilitySlot",
  "insanity",
  "fusion",
  "heldItems",
  "vitamins",
  "shiny",
  "sanityOff",
];

const CTR_VITAMIN_OPTIONS = [
  { key: "hp", item: "HP Up", stat: "HP" },
  { key: "atk", item: "Protein", stat: "Attack" },
  { key: "def", item: "Iron", stat: "Defense" },
  { key: "spatk", item: "Calcium", stat: "Sp. Atk" },
  { key: "spdef", item: "Zinc", stat: "Sp. Def" },
  { key: "spd", item: "Carbos", stat: "Speed" },
];

function clampCtrVitaminCount(value) {
  const count = Number(value);
  return Number.isFinite(count) ? Math.max(0, Math.min(31, Math.floor(count))) : 0;
}

function ctrNormVitamins(value) {
  const raw = value && typeof value === "object" ? value : {};
  const out = {};
  for (const { key } of CTR_VITAMIN_OPTIONS) {
    out[key] = clampCtrVitaminCount(raw[key]);
  }
  return out;
}

/** Coerce a raw/edit shiny value into the editor shape { palette, surface, around, name }
 *  (strings; empty = none). Accepts null/undefined and the saved JSON shape alike. */
function ctrNormShiny(s) {
  const o = s && typeof s === "object" ? s : {};
  const str = v => (typeof v === "string" ? v : "");
  return { palette: str(o.palette), surface: str(o.surface), around: str(o.around), name: str(o.name) };
}

/** Normalize a saved numeric Insanity payload into editor-facing ability names. */
function ctrNormInsanity(value) {
  if (!value || typeof value !== "object") {
    return null;
  }
  const abilityName = raw => {
    if (typeof raw === "string") {
      return raw;
    }
    return Number.isInteger(raw) ? abilById.get(raw)?.name || "" : "";
  };
  const rawInnates = Array.isArray(value.innates) ? value.innates : [];
  return {
    ability: abilityName(value.ability),
    innates: [abilityName(rawInnates[0]), abilityName(rawInnates[1]), abilityName(rawInnates[2])],
  };
}

/** Resolve a typed ability display name to its authoritative numeric AbilityId. */
function ctrAbilityId(name) {
  const normalized = String(name || "")
    .trim()
    .toLowerCase();
  return normalized ? (abilIdByNormalizedName.get(normalized) ?? null) : null;
}

function ctrAbilityInputBad(name) {
  return String(name || "").trim() !== "" && ctrAbilityId(name) === null;
}

/** True when a shiny edit value carries at least one effect (empties = renders normally). */
function ctrShinyActive(s) {
  return !!(s && (s.palette || s.surface || s.around));
}

/** A fresh blank set of member fields (one possibility), species by CONST. */
function blankCtrMemberFields() {
  return {
    species: "",
    formIndex: 0,
    level: null,
    moves: ["", "", "", ""],
    abilitySlot: 0,
    // Per-battle ability substitutions. null = Insanity off; blank slots = unchanged.
    insanity: null,
    fusion: null,
    heldItems: [],
    vitamins: ctrNormVitamins(null),
    // Shiny Lab visual effect the mon fields with (empty = none).
    shiny: ctrNormShiny(null),
    // Editor metadata: when true, this member's moves are NOT legality-checked.
    // Persisted only when true; absent in saved JSON = enforced.
    sanityOff: false,
  };
}

/** Deep-copy one possibility's fields (for snapshotting into/out of `variants`). */
function ctrCopyMemberFields(src) {
  return {
    species: src.species || "",
    formIndex: src.formIndex || 0,
    level: typeof src.level === "number" ? src.level : null,
    moves: [...(src.moves || []), "", "", "", ""].slice(0, 4),
    abilitySlot: [0, 1, 2].includes(src.abilitySlot) ? src.abilitySlot : 0,
    insanity: ctrNormInsanity(src.insanity),
    fusion: src.fusion ? { ...src.fusion } : null,
    heldItems: (src.heldItems || []).map(h => ({ item: h.item || "", count: Number.isInteger(h.count) ? h.count : 1 })),
    vitamins: ctrNormVitamins(src.vitamins),
    shiny: ctrNormShiny(src.shiny),
    sanityOff: src.sanityOff === true,
  };
}

/**
 * A fresh blank team SLOT (species by CONST). A slot is a member-fields object
 * (the CURRENT possibility, edited live by the field handlers) PLUS slot metadata:
 *   slotChance : 1-100 fill chance (slots 2-6; slot 1 ignores it)
 *   weighted   : editor flag — save as a variants array vs a flat member
 *   variants   : [{ ...memberFields, weight }] (length >= 1; variants[cur] mirrors
 *                the live top-level fields, synced at discrete events)
 *   cur        : index of the currently-shown/edited possibility
 */
function blankCtrMember() {
  const fields = blankCtrMemberFields();
  return {
    ...fields,
    slotChance: 100,
    weighted: false,
    cur: 0,
    variants: [{ ...ctrCopyMemberFields(fields), weight: 1 }],
  };
}

/** Ensure a slot has valid weighted-variant metadata (repairs a legacy/edited slot). */
function ctrEnsureSlot(m) {
  if (typeof m.slotChance !== "number") {
    m.slotChance = 100;
  }
  if (!Array.isArray(m.variants) || m.variants.length === 0) {
    m.variants = [{ ...ctrCopyMemberFields(m), weight: 1 }];
  }
  if (!Number.isInteger(m.cur) || m.cur < 0 || m.cur >= m.variants.length) {
    m.cur = 0;
  }
  if (typeof m.weighted !== "boolean") {
    m.weighted = m.variants.length > 1;
  }
  for (const v of m.variants) {
    v.weight = clampCtrWeight(v.weight);
  }
}

/** Write the live top-level member fields back into the current possibility (variants[cur]). */
function ctrSyncCurrentVariant(m) {
  ctrEnsureSlot(m);
  const weight = clampCtrWeight(m.variants[m.cur].weight);
  m.variants[m.cur] = { ...ctrCopyMemberFields(m), weight };
}

/** Load possibility `idx` onto the live top-level member fields (weight stays on the variant). */
function ctrLoadVariant(m, idx) {
  const v = m.variants[idx];
  for (const k of CTR_MEMBER_FIELDS) {
    m[k] = ctrCopyMemberFields(v)[k];
  }
  m.cur = idx;
}

/** The total weight across a slot's possibilities (each clamped to >= 1). */
function ctrTotalWeight(m) {
  return (m.variants || []).reduce((s, v) => s + clampCtrWeight(v.weight), 0) || 1;
}

/** Human "30/100 = 30%" pick-odds string for the CURRENT possibility. */
function ctrSlotOdds(m) {
  const w = clampCtrWeight(m.variants[m.cur].weight);
  const total = ctrTotalWeight(m);
  return `${w}/${total} = ${Math.round((w / total) * 100)}%`;
}

/** A fresh blank trainer, with the next free id in the 70000-79999 band. */
function blankCtrTrainer() {
  let max = 70000;
  for (const t of Object.values(ctr.current)) {
    if (t && Number.isInteger(t.id) && t.id > max) {
      max = t.id;
    }
  }
  for (const t of Object.values(CTR_LIVE)) {
    if (t && Number.isInteger(t.id) && t.id > max) {
      max = t.id;
    }
  }
  return {
    id: max + 1,
    name: "",
    trainerClass: "ACE_TRAINER",
    trainerSprite: "",
    gender: "m",
    battleType: "single",
    difficulties: ["ace", "elite", "hell"],
    minWave: 20,
    maxWave: 80,
    endless: false,
    weight: 100,
    challenge: "none",
    challengeValue: null,
    battleBgm: "",
    introDialogue: "",
    victoryDialogue: "",
    defeatDialogue: "",
    trainerEffect: "",
    team: [blankCtrMember()],
  };
}

/** Convert a LIVE entry (species by id) to an edit entry (species by CONST). */
function ctrLiveToEdit(entry) {
  return {
    id: entry.id,
    name: entry.name ?? "",
    trainerClass: entry.trainerClass ?? "ACE_TRAINER",
    trainerSprite: trainerSpriteByKey.has(entry.trainerSprite) ? entry.trainerSprite : "",
    gender: entry.gender === "f" ? "f" : "m",
    battleType: entry.battleType ?? "single",
    difficulties: Array.isArray(entry.difficulties) ? entry.difficulties.slice() : ["ace", "elite", "hell"],
    minWave: Number.isInteger(entry.minWave) ? entry.minWave : 20,
    maxWave: Number.isInteger(entry.maxWave) ? entry.maxWave : 80,
    endless: entry.endless === true,
    // Pick weight (spawnChance -> weight migration): a saved entry with a legacy
    // spawnChance and no weight migrates to weight = spawnChance (clamped >= 1);
    // absent both => 100. New saves always write `weight`.
    weight: resolveCtrWeight(entry.weight, entry.spawnChance),
    challenge: entry.challenge ?? "none",
    // Optional challenge VALUE (mono-type/gen/color/... parameter); positive int or null.
    challengeValue: normalizeCtrChallengeValue(entry.challengeValue),
    // Trimmed bgm key; anything not [a-z0-9_] (or absent) normalizes to "" (none).
    battleBgm: normalizeCtrBattleBgm(entry.battleBgm),
    introDialogue: typeof entry.introDialogue === "string" ? entry.introDialogue.slice(0, 200) : "",
    victoryDialogue: typeof entry.victoryDialogue === "string" ? entry.victoryDialogue.slice(0, 200) : "",
    defeatDialogue: typeof entry.defeatDialogue === "string" ? entry.defeatDialogue.slice(0, 200) : "",
    // Known aura id kept; anything else (or absent) normalizes to "" (no effect).
    trainerEffect: normalizeCtrTrainerEffect(entry.trainerEffect),
    team: (Array.isArray(entry.team) ? entry.team : []).map(ctrLiveSlotToEdit),
  };
}

/** Map ONE live member's fields (species by id) to edit fields (species by CONST). */
function ctrLiveMemberFieldsToEdit(m) {
  const idToConst = (id, formIndex) => ctrSpeciesEntryForIdentity(id, formIndex)?.const ?? "";
  const formIndex = Number.isInteger(m.formIndex) ? m.formIndex : 0;
  return {
    species: idToConst(m.species, formIndex),
    formIndex,
    level: typeof m.level === "number" ? m.level : null,
    moves: [...(m.moves || []), "", "", "", ""].slice(0, 4),
    abilitySlot: [0, 1, 2].includes(m.abilitySlot) ? m.abilitySlot : 0,
    insanity: ctrNormInsanity(m.insanity),
    fusion:
      m.fusion && Number.isInteger(m.fusion.species)
        ? {
            species: idToConst(m.fusion.species, m.fusion.formIndex),
            formIndex: Number.isInteger(m.fusion.formIndex) ? m.fusion.formIndex : 0,
            abilitySlot: [0, 1, 2].includes(m.fusion.abilitySlot) ? m.fusion.abilitySlot : 0,
          }
        : null,
    heldItems: (Array.isArray(m.heldItems) ? m.heldItems : []).map(h => ({
      item: h.item || "",
      count: Number.isInteger(h.count) ? h.count : 1,
    })),
    vitamins: ctrNormVitamins(m.vitamins),
    shiny: ctrNormShiny(m.shiny),
    sanityOff: m.sanityOff === true,
  };
}

/** Map ONE live team slot (flat member OR `{ variants, slotChance }`) to an edit slot. */
function ctrLiveSlotToEdit(entry) {
  // Weighted slot: several possibilities + an optional fill chance.
  if (entry && Array.isArray(entry.variants)) {
    const variants = entry.variants.map(v => ({ ...ctrLiveMemberFieldsToEdit(v), weight: clampCtrWeight(v.weight) }));
    if (variants.length === 0) {
      variants.push({ ...blankCtrMemberFields(), weight: 1 });
    }
    const slot = {
      ...ctrCopyMemberFields(variants[0]), // current = variant 0
      slotChance: normalizeCtrSlotChance(entry.slotChance),
      weighted: variants.length > 1,
      cur: 0,
      variants,
    };
    return slot;
  }
  // Flat member: one possibility (weight 1), optional slotChance on the member.
  const fields = ctrLiveMemberFieldsToEdit(entry || {});
  return {
    ...fields,
    slotChance: normalizeCtrSlotChance(entry ? entry.slotChance : undefined),
    weighted: false,
    cur: 0,
    variants: [{ ...ctrCopyMemberFields(fields), weight: 1 }],
  };
}

/** Normalize a bgm key for editing: trim + [a-z0-9_] + 64 cap; else "" (none). */
function normalizeCtrBattleBgm(value) {
  if (typeof value !== "string") {
    return "";
  }
  const key = value.trim();
  return key.length > 0 && key.length <= 64 && /^[a-z0-9_]+$/.test(key) ? key : "";
}

/** A known Ghost-FX aura id (validated against the loaded catalog), else "" (no effect). */
function normalizeCtrTrainerEffect(value) {
  return typeof value === "string" && trainerFxById.has(value) ? value : "";
}

/** Spawn-gate errors that make a boss impossible to field (these block Save):
 *  `field` names the control to mark (minwave/maxwave/diffs/name). */
function ctrGateErrors(t) {
  const errors = [];
  if (!t.name || t.name.trim() === "") {
    errors.push({ field: "name", text: "Needs a name before it can be saved." });
  }
  if (!t.endless && Number(t.minWave) > Number(t.maxWave)) {
    errors.push({
      field: "waves",
      text: `Wave window is inverted (${t.minWave}–${t.maxWave}): the min wave is after the max wave, so this boss can never spawn.`,
    });
  }
  if (!Array.isArray(t.difficulties) || t.difficulties.length === 0) {
    errors.push({ field: "diffs", text: "No difficulty selected, so this boss can never spawn." });
  }
  return errors;
}

/** BST warnings + the Ace/custom informational note (never block) and the spawn-gate errors (block Save). */
function ctrWarnings(t) {
  const warnings = [];
  const notes = [];
  const errors = ctrGateErrors(t);
  const diffs = t.difficulties.length > 0 ? t.difficulties : ["ace"];
  // Ace convention (#345): ER customs / fusions marked Ace are informational.
  if (t.difficulties.includes("ace")) {
    const hasCustomOrFusion = t.team.some(m => (spByConst.get(m.species)?.id ?? 0) >= 10000 || m.fusion);
    if (hasCustomOrFusion) {
      notes.push("Ace is a pure-vanilla region by convention (#345); this team includes an ER custom or a fusion.");
    }
  }
  for (const diff of diffs) {
    // Ace/Youngster have no in-game BST ladder; use the Elite curve as the
    // region reference so staff still get a warning (maintainer directive).
    const ladderKey = diff === "hell" ? "hell" : "elite";
    // Strictest at the earliest floor the trainer can appear.
    const cap = bstCapFor(t.minWave, ladderKey);
    if (cap === null) {
      continue;
    }
    t.team.forEach((m, i) => {
      if (!m.species) {
        return;
      }
      const base = bstOfConst(m.species);
      const bst = m.fusion ? Math.ceil((base + bstOfConst(m.fusion.species)) / 2) : base;
      if (bst > cap) {
        warnings.push(
          `${diff}: slot ${i + 1} (${spByConst.get(m.species)?.name || m.species}) BST ${bst} exceeds the ~${cap} cap around wave ${t.minWave}.`,
        );
      }
    });
  }
  return { warnings, notes, errors };
}

const CTR_ABIL_SLOTS = ["Ability 1", "Ability 2", "Hidden"];
const CTR_DIFF_CREST = { youngster: "YNG", ace: "ACE", elite: "ELT", hell: "HLL" };
let ctrAutoPicked = false; // the tab opens on the first boss once; later a null selection stays empty

/** Label for one ability slot (0/1/2) of a species CONST, Factory style: "Pressure (Ability 1)".
 *  Falls back to the slot name when the species/ability doesn't resolve. */
function ctrAbilLabel(speciesConst, slot) {
  const species = speciesConst ? spByConst.get(speciesConst) : null;
  const ab = species?.abilities || (speciesConst ? abil.current[species?.baseConst || speciesConst] : null);
  const id = ab ? (slot === 0 ? ab.ability1 : slot === 1 ? ab.ability2 : ab.hidden) : null;
  const name = id ? abilById.get(id)?.name : null;
  return name ? `${name} (${CTR_ABIL_SLOTS[slot]})` : CTR_ABIL_SLOTS[slot];
}

/** The three <option>s for an ability-slot picker, labelled with real names. */
function ctrAbilOptions(speciesConst, selected) {
  if (!speciesConst) {
    return '<option value="0" selected>Pick a species first</option>';
  }
  return [0, 1, 2]
    .map(s => {
      const full = ctrAbilLabel(speciesConst, s);
      const short = full.replace(/ \((?:Ability (\d)|Hidden)\)$/, (_, n) => ` · ${n ? `A${n}` : "HA"}`);
      return `<option value="${s}"${selected === s ? " selected" : ""} title="${esc(full)}">${esc(short)}</option>`;
    })
    .join("");
}

/** The authored factory sets for a species CONST (empty when the species has none). */
function factorySetsFor(speciesConst) {
  const species = speciesConst ? spByConst.get(speciesConst) : null;
  return speciesConst ? factoryByConst.get(species?.baseConst || speciesConst) || [] : [];
}

/** A short "MOVE_A / MOVE_B / …" summary of a set's moves (for the option tooltip). */
function setMovesSummary(set) {
  return (set.moves || []).filter(Boolean).map(prettify).join(" / ");
}

/**
 * Every species CONST in a fielded species' pre-evolution line (self + every
 * pre-evo down to the root), mirroring the game's collectShowdownFreeMoves walk,
 * which inherits each pre-evolution's learnset. Uses the editor evolution graph
 * (EVOS, keyed by numeric species id: { to:[], from:[] }). Falls back to just the
 * species itself when there is no evo data (e.g. the jsdom smoke harness).
 */
function ctrPreEvoLineConsts(speciesConst) {
  const selected = spByConst.get(speciesConst);
  const baseConst = selected?.baseConst || speciesConst;
  const consts = new Set([baseConst]);
  const startId = selected?.id;
  if (startId === undefined) {
    return consts;
  }
  const visited = new Set();
  const stack = [startId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (visited.has(id)) {
      continue;
    }
    visited.add(id);
    const c = spById.get(id)?.const;
    if (c) {
      consts.add(c);
    }
    const from = EVOS[id]?.from;
    if (Array.isArray(from)) {
      for (const pid of from) {
        stack.push(pid);
      }
    }
  }
  return consts;
}

/**
 * Legal move enum-KEYs for a species CONST = levelup ∪ TM ∪ egg moves, ACROSS the
 * whole pre-evolution line (matching the game's RLA/RLNA free-move pool), from the
 * data the editor already loaded (learnsets / tm-learnsets / er-egg-moves). The
 * numeric move ids resolve to DISPLAY names via moves-rich; moveNameToEnumKey maps
 * those to the enum-key space the inputs + MOVE_SET use. Memoized.
 * An empty set means "no data for this species" (treated as: enforce nothing so a
 * data gap never blocks a save — the illegal check below skips an empty pool).
 */
function legalMovesFor(speciesConst) {
  if (!speciesConst) {
    return new Set();
  }
  const cached = legalMovesCache.get(speciesConst);
  if (cached) {
    return cached;
  }
  const out = new Set();
  // learnsets/tm-learnsets ship numeric move ids; moves-rich maps id -> DISPLAY
  // name, so derive the enum KEY (the space the move inputs + MOVE_SET compare in).
  // Union across the pre-evolution line so an evolved mon keeps its base's moves.
  for (const c of ctrPreEvoLineConsts(speciesConst)) {
    for (const [, moveId] of learn.current[c] || []) {
      const nm = moveById.get(moveId)?.name;
      if (nm) {
        out.add(moveNameToEnumKey(nm));
      }
    }
    for (const moveId of tms.current[c] || []) {
      const nm = moveById.get(moveId)?.name;
      if (nm) {
        out.add(moveNameToEnumKey(nm));
      }
    }
    // Egg moves already ship as enum NAMES (er-egg-moves strips the MoveId. prefix);
    // normalize through the same transform so a stray-spaced entry still lands right.
    // The line union folds the root's egg moves into an evolved form (as the game does).
    const eggNames = (egg.current[c] ?? EGG_MOVES_LIVE[c] ?? []).filter(Boolean);
    for (const nm of eggNames) {
      out.add(moveNameToEnumKey(nm));
    }
  }
  legalMovesCache.set(speciesConst, out);
  return out;
}

/** The legal-move pool for a MEMBER: its species' pool UNIONED with its FUSION
 *  partner's pool when fused (a fusion can legally know moves from both species,
 *  mirroring the game's fused learnset + the RLA/RLNA install-time union). A
 *  non-fused member returns exactly legalMovesFor(species) (the cached Set, not
 *  mutated). */
function legalMovesForMember(m) {
  const base = legalMovesFor(m.species);
  if (!m?.fusion?.species) {
    return base;
  }
  const fus = legalMovesFor(m.fusion.species);
  if (fus.size === 0) {
    return base;
  }
  if (base.size === 0) {
    return fus;
  }
  const out = new Set(base);
  for (const mv of fus) {
    out.add(mv);
  }
  return out;
}

/** True when enforcement is ON for this member AND `move` is not in its legal pool.
 *  The RLA/RLNA tokens are ALWAYS legal (resolved to a legal move at install). */
function ctrMoveIllegal(m, move) {
  if (m.sanityOff || !move || ctrIsMoveToken(move)) {
    return false;
  }
  const legal = legalMovesForMember(m);
  // An empty pool = no legality data for this species; don't flag (never blocks).
  return legal.size > 0 && !legal.has(move);
}

/** Every illegal move on an enforced member (names), for the error line + save gate.
 *  RLA/RLNA tokens are exempt (never counted illegal). */
function ctrIllegalMoves(m) {
  if (m.sanityOff) {
    return [];
  }
  const legal = legalMovesForMember(m);
  if (legal.size === 0) {
    return [];
  }
  return (m.moves || [])
    .map(x => (x || "").trim().toUpperCase())
    .filter(mv => mv && !ctrIsMoveToken(mv) && !legal.has(mv));
}

// ---- Battle-music preview (one shared Audio element) ------------------------
/** Stop any in-flight preview and clear the "now playing" marker. */
function bgmStop() {
  if (bgmPreviewAudio) {
    bgmPreviewAudio.pause();
    bgmPreviewAudio.currentTime = 0;
  }
  bgmPreviewKey = null;
  ctrSyncBgmUi();
}

const CTR_ICO_PLAY =
  '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M3 1.6v8.8L10.2 6z" fill="currentColor"/></svg>';
const CTR_ICO_NOTE =
  '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M4.4 2.2 10 1v6.6a1.9 1.6 0 1 1-1.2-1.5V3.2L5.6 3.9v4.9a1.9 1.6 0 1 1-1.2-1.5z" fill="currentColor"/></svg>';
const CTR_ICO_WAVE =
  '<svg viewBox="0 0 14 8" width="14" height="8" role="img" aria-label="Wave-scaled"><path d="M1 4.5c1.5-3 3-3 4 0s2.5 3 4 0 2.5-3 4 0" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
/** Reflect the shared preview Audio state on the Custom Trainers controls: the
 *  Play button label/pressed state and the workbench "playing" class (both EQ meters pump). */
function ctrSyncBgmUi() {
  const playing = Boolean(bgmPreviewKey && bgmPreviewAudio && !bgmPreviewAudio.paused);
  const btn = document.getElementById("ctr-bgm-play");
  if (btn) {
    btn.innerHTML = playing ? `${CTR_ICO_NOTE}<span>Playing</span>` : `${CTR_ICO_PLAY}<span>Play</span>`;
    btn.setAttribute("aria-pressed", String(playing));
  }
  document.querySelector(".ctr-workbench")?.classList.toggle("is-bgm-playing", playing);
}

/** Preview a bgm key through the single shared Audio element (toggles on repeat). */
function bgmPlay(key) {
  if (!key) {
    return;
  }
  // Clicking the same track again while it plays stops it (toggle).
  if (bgmPreviewKey === key && bgmPreviewAudio && !bgmPreviewAudio.paused) {
    bgmStop();
    return;
  }
  if (!bgmPreviewAudio) {
    bgmPreviewAudio = new Audio();
    bgmPreviewAudio.addEventListener("ended", bgmStop);
  }
  bgmPreviewAudio.pause();
  bgmPreviewAudio.src = `${BGM_AUDIO_BASE}/${key}.mp3`;
  bgmPreviewKey = key;
  bgmPreviewAudio.currentTime = 0;
  bgmPreviewAudio.play().catch(() => {
    /* autoplay/network failure: leave the marker cleared */
    bgmStop();
  });
  ctrSyncBgmUi();
}

/** A track title for a bgm key: "battle_kanto_gym" -> "Kanto Gym Battle". */
function ctrBgmTitle(key) {
  const battle = /^battle_/.test(key);
  const words = prettify(key.replace(/^battle_/, ""));
  return battle ? `${words} Battle` : words;
}

/** The <option>s for the battle-music picker: "(default)" + battle themes + rest. */
function ctrBgmOptions(selected) {
  const opt = b => `<option value="${esc(b.key)}"${selected === b.key ? " selected" : ""}>${esc(b.key)}</option>`;
  const battle = BGM_LIST.filter(b => b.battle);
  const other = BGM_LIST.filter(b => !b.battle);
  let html = `<option value=""${selected ? "" : " selected"}>Class default theme</option>`;
  if (battle.length > 0) {
    html += `<optgroup label="Battle themes">${battle.map(opt).join("")}</optgroup>`;
  }
  if (other.length > 0) {
    html += `<optgroup label="Other tracks">${other.map(opt).join("")}</optgroup>`;
  }
  // A saved key that is no longer in the catalog still shows as selected.
  if (selected && !BGM_LIST.some(b => b.key === selected)) {
    html += `<option value="${esc(selected)}" selected>${esc(selected)} (missing)</option>`;
  }
  return html;
}

/** <option> list for the per-trainer SPRITE effect (aura) picker: a leading "(none)"
 *  entry then every ghost-FX aura, with a saved-but-unknown id kept as selected. */
function ctrEffectOptions(selected) {
  let html = `<option value=""${selected ? "" : " selected"}>No aura</option>`;
  html += TRAINER_FX.map(
    e => `<option value="${esc(e.id)}"${selected === e.id ? " selected" : ""}>${esc(e.label)}</option>`,
  ).join("");
  if (selected && !trainerFxById.has(selected)) {
    html += `<option value="${esc(selected)}" selected>${esc(selected)} (unknown)</option>`;
  }
  return html;
}

/** A small swatch chip for the currently-selected trainer sprite effect (preview column). */
function ctrEffectSwatchHtml(effectId) {
  const e = effectId ? trainerFxById.get(effectId) : null;
  if (!e) {
    return '<span class="ctr-muted">None · plain sprite</span>';
  }
  return `<span class="ctr-shiny-swatch"><span class="ctr-shiny-chip"><span class="ctr-shiny-dot" style="background:${esc(e.accent || "#ffd27a")}"></span>${esc(e.label)}</span></span>`;
}

/** The slot's option controls (shown in the "⋯" slot menu): slot-fill chance (slots
 *  2-6; the lead is always fielded), the "Weighted" switch and the Copy picker. The
 *  possibility stepper lives in its own row (ctrVarControlsHtml). */
function ctrSlotControlsHtml(m, i) {
  const slotProb =
    i > 0
      ? `<label class="ctr-slotprob ctr-mini" data-tip-title="Slot fill chance" data-tip="Chance this slot is filled each run (slots 2–6). 100 = always; a failed roll leaves the slot out and the party shrinks."><span class="ctr-mini-l">Fill chance</span><span class="ctr-unit"><input type="number" class="ctr-slotchance bf-input is-sm is-num" data-idx="${i}" value="${normalizeCtrSlotChance(m.slotChance)}" min="1" max="100" aria-label="Slot ${i + 1} fill chance" /><i>%</i></span></label>`
      : '<span class="ctr-slotprob ctr-lead">Lead slot · always fielded</span>';
  const weightedToggle = `<label class="ctr-switch ctr-weighted-lbl" data-tip-title="Weighted slot" data-tip="Several Pokémon possibilities; one is picked per run by weight. Turning this off keeps only the possibility shown now."><input type="checkbox" class="ctr-weighted" data-idx="${i}"${m.weighted ? " checked" : ""} /><span class="ctr-switch-ui" aria-hidden="true"></span><span>Weighted slot</span></label>`;
  return `<div class="ctr-slot-ctrls">${slotProb}${weightedToggle}${ctrCopyControlHtml(i)}</div>`;
}

/** "⋯" menu holding the slot options, so collapsed rows stay quiet. */
function ctrSlotMenuHtml(m, i) {
  return `<details class="ctr-slot-menu"><summary class="bf-btn is-sm is-icon is-ghost" aria-label="Slot ${i + 1} options" data-tip="Fill chance, weighted slot, copy">⋯</summary><div class="ctr-slot-pop" role="group" aria-label="Slot ${i + 1} options">${ctrSlotControlsHtml(m, i)}</div></details>`;
}

/** Display name of a held-item key ("ER_FAIRY_GEM" -> "Fairy Gem"). */
function ctrItemLabel(key) {
  if (!key) {
    return "";
  }
  return HELD_ITEMS.find(h => h.key === key)?.label || prettify(String(key).replace(/^ER_/, "")).replace(/\s+/g, " ");
}

/** Readable face laid over a key-valued input while it is idle (the input keeps the game key). */
function ctrFaceHtml(text, lead = "") {
  return text
    ? `<span class="ctr-face" aria-hidden="true">${lead}<span class="ctr-face-t">${esc(text)}</span></span>`
    : "";
}

/** One move slot as a Factory-style move card: name, type chip, category · power. */
function ctrMoveCardHtml(m, i, s, listId, dirty) {
  const v = (m.moves[s] || "").trim().toUpperCase();
  const token = ctrIsMoveToken(v);
  const info = v && !token ? fxMoveCatalog().info.get(v) : null;
  const known = v !== "" && (token || MOVE_SET.has(v));
  const illegal = known && ctrMoveIllegal(m, v);
  const bad = v !== "" && (!known || illegal);
  const type = (info?.type || "").toLowerCase();
  const catKey = (info?.category || "").toLowerCase();
  const cat = catKey ? catKey.charAt(0).toUpperCase() + catKey.slice(1) : "";
  const name = token ? (v === "RLA" ? "Random attack" : "Random status move") : info?.name || "";
  const desc = info && known ? moveDescFor(v, info.name) : "";
  const meta = v
    ? known
      ? token
        ? `<span class="fx-type ctr-type-token">${v}</span><span>Seeded per run</span>`
        : `${type ? `<span class="fx-type">${FX_CREST}${esc(info.type)}</span>` : ""}${cat ? `<span class="fx-cat is-${catKey}" role="img" aria-label="${cat}">${FX_CAT_ICO[catKey] || ""}</span>` : ""}${illegal ? '<span class="fx-move-err">Not learnable</span>' : ""}<span class="fx-bp fx-num${info?.power > 0 ? "" : " is-none"}">${info?.power > 0 ? `${info.power}<small>BP</small>` : "—"}</span>`
      : '<span class="fx-move-err">Unknown move</span>'
    : '<span class="fx-move-empty">Empty slot</span>';
  const tip = desc
    ? ` data-tip-title="${esc(info.name)}" data-tip="${esc(desc)}"`
    : !known && v
      ? ' data-tip="The game doesn\'t know this move. Pick one from the suggestions while typing."'
      : "";
  return `<div class="fx-move ctr-move-wrap${bad ? " is-bad" : ""}${v ? "" : " is-empty"}${type && !bad ? " is-typed" : ""}${dirty ? " is-dirty" : ""}"${type ? ` style="--fx-type:var(--bf-t-${type})"` : ""}>
    <span class="ctr-face-wrap"><input class="ctr-move fx-move-in${name ? " has-face" : ""}" list="${listId}" data-idx="${i}" data-slot="${s}" value="${esc(m.moves[s] || "")}" placeholder="Move ${s + 1}" aria-label="Move ${s + 1}${name ? `: ${esc(name)}` : ""}" spellcheck="false" autocomplete="off"${bad ? ' aria-invalid="true"' : ""} />${ctrFaceHtml(name)}</span>
    <span class="fx-move-meta"${tip}>${meta}</span>
    ${dirty ? '<span class="bf-dirty-dot fx-move-dot" role="img" aria-label="Unsaved change"></span>' : ""}
  </div>`;
}

/** Weighted-slot possibility row: stepper, weight of the shown possibility, its pick
 *  odds and add/remove. Rendered only for a weighted slot (collapsed or open). */
function ctrVarControlsHtml(m, i) {
  if (!m.weighted) {
    return "";
  }
  const n = m.variants.length;
  const curWeight = clampCtrWeight(m.variants[m.cur].weight);
  return `<div class="ctr-var-ctrls" role="group" aria-label="Slot ${i + 1} possibilities">
    <span class="ctr-var-l">Possibility</span>
    <span class="ctr-stepper">
      <button type="button" class="ctr-var-prev bf-btn is-sm is-icon" data-idx="${i}" aria-label="Previous possibility" data-tip="Previous possibility">‹</button>
      <span class="ctr-var-n"><b>${m.cur + 1}</b>/${n}</span>
      <button type="button" class="ctr-var-next bf-btn is-sm is-icon" data-idx="${i}" aria-label="Next possibility" data-tip="Next possibility">›</button>
    </span>
    <label class="ctr-mini" data-tip="Relative weight of the possibility shown (1–999)."><span class="ctr-mini-l">Weight</span><input type="number" class="ctr-var-weight bf-input is-sm is-num" data-idx="${i}" value="${curWeight}" min="1" max="999" /></label>
    <span class="ctr-var-odds" data-tip="Pick odds for the possibility shown, each run">${esc(ctrSlotOdds(m))}</span>
    <span class="ctr-var-acts">
      <button type="button" class="ctr-var-add bf-btn is-sm" data-idx="${i}" data-tip="Add a blank possibility to this slot">＋ Add</button>
      ${n > 1 ? `<button type="button" class="ctr-var-del bf-btn is-sm is-danger" data-idx="${i}" data-tip="Remove the possibility shown">Remove</button>` : ""}
    </span>
  </div>`;
}

/** The per-member "Copy" picker: copies the CURRENTLY-SHOWN possibility either
 *  into a slot (first empty / new slot) or as a new possibility of a chosen slot
 *  (weight 100, auto-weighted). A SEPARATE control from the possibility +/✕. */
function ctrCopyControlHtml(i) {
  const t = ctrCur();
  if (!t) {
    return "";
  }
  const slotOpts = t.team
    .map((s, si) => {
      const nm = s.species ? spByConst.get(s.species)?.name || s.species : "empty";
      return `<option value="poss:${si}">Slot ${si + 1}: ${esc(nm)}</option>`;
    })
    .join("");
  // A slot target is available when there is an empty slot OR room to append.
  const canSlot = t.team.length < 6 || t.team.some(s => !s.species);
  return `<select class="ctr-copy bf-select is-sm" data-idx="${i}" aria-label="Copy slot ${i + 1}" data-tip="Copy the Pokémon shown into another slot, or add it as a possibility of a slot.">
    <option value="">Copy to…</option>
    <optgroup label="Copy into a slot">
      <option value="slot:auto"${canSlot ? "" : " disabled"}>First empty / new slot</option>
    </optgroup>
    <optgroup label="Copy as a possibility of">${slotOpts}</optgroup>
  </select>`;
}

/** Build a fresh single-possibility SLOT object from cloned member fields. */
function ctrSlotFromFields(fields) {
  return {
    ...ctrCopyMemberFields(fields),
    slotChance: 100,
    weighted: false,
    cur: 0,
    variants: [{ ...ctrCopyMemberFields(fields), weight: 1 }],
  };
}

/** Execute a member Copy command ("slot:auto" | "poss:<idx>") from source slot `srcIdx`. */
function ctrCopyMember(t, srcIdx, cmd) {
  const src = t.team[srcIdx];
  if (!src) {
    return;
  }
  ctrEnsureSlot(src);
  ctrSyncCurrentVariant(src); // fold live edits into the shown possibility first
  const fields = ctrCopyMemberFields(src); // deep clone of the SHOWN possibility
  if (cmd === "slot:auto") {
    // Least-destructive: fill the first EMPTY slot (species ""), else append a new
    // slot when there is room. A full, all-filled team can't take a slot copy.
    const emptyIdx = t.team.findIndex(s => !s.species);
    if (emptyIdx >= 0) {
      t.team[emptyIdx] = ctrSlotFromFields(fields);
      ctrSetSel.set(emptyIdx, -1);
      ctrOpenMembers.add(emptyIdx);
      ctrFocusIdx = emptyIdx;
    } else if (t.team.length < 6) {
      t.team.push(ctrSlotFromFields(fields));
      ctrOpenMembers.add(t.team.length - 1);
      ctrFocusIdx = t.team.length - 1;
    } else {
      setStatus("Team is full (6 members) — no empty slot to copy into.");
    }
    return;
  }
  const poss = cmd.match(/^poss:(\d+)$/);
  if (poss) {
    const targetIdx = Number(poss[1]);
    const target = t.team[targetIdx];
    if (!target) {
      return;
    }
    ctrEnsureSlot(target);
    ctrSyncCurrentVariant(target);
    // Append as a new possibility (weight 100), auto-enabling the weighted slot.
    target.weighted = true;
    target.variants.push({ ...ctrCopyMemberFields(fields), weight: 100 });
    ctrLoadVariant(target, target.variants.length - 1);
    ctrSetSel.set(targetIdx, -1);
    ctrOpenMembers.add(targetIdx);
    ctrFocusIdx = targetIdx;
  }
}

/** The <option>s for one shiny-effect category select: "(none)" + the registry. */
function ctrShinyOptions(category, selected) {
  const list = SHINY_EFFECTS[category] || [];
  const none = { palette: "No palette", surface: "No surface", around: "No aura" }[category] || "None";
  let html = `<option value=""${selected ? "" : " selected"}>${none}</option>`;
  for (const e of list) {
    html += `<option value="${esc(e.id)}"${selected === e.id ? " selected" : ""}>${esc(e.label)}</option>`;
  }
  // A saved id no longer in the registry still shows selected (never silently drop).
  if (selected && !list.some(e => e.id === selected)) {
    html += `<option value="${esc(selected)}" selected>${esc(selected)} (missing)</option>`;
  }
  return html;
}

/** A rough color-chip approximation of a shiny look (the REAL effect renders in-game). */
function ctrShinySwatchHtml(s) {
  const chips = [];
  for (const cat of ["palette", "surface", "around"]) {
    const id = s[cat];
    if (!id) {
      continue;
    }
    const e = shinyEffectById.get(id);
    const accent = e ? e.accent : "#888";
    const label = e ? e.label : id;
    chips.push(
      `<span class="ctr-shiny-chip" data-tip="${esc(cat === "around" ? "Aura" : cat[0].toUpperCase() + cat.slice(1))}"><span class="ctr-shiny-dot" style="background:${esc(accent)}"></span>${esc(label)}</span>`,
    );
  }
  return chips.length > 0
    ? `<span class="ctr-shiny-swatch">${chips.join("")}</span>`
    : '<span class="ctr-muted">None · normal colours</span>';
}

/** Decorative hand-painted UI icon (editor/assets/ui/<name>.webp). */
function ctrIco(name, size = 20) {
  return `<img class="ctr-ico" src="./assets/ui/${name}.webp" alt="" width="${size}" height="${size}" />`;
}

/** Compact "i" help bubble: the kit tooltip layer shows `tip` on hover/focus. */
function ctrInfo(tip, title = "") {
  return `<span class="ctr-info" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}"${title ? ` data-tip-title="${esc(title)}"` : ""}>i</span>`;
}

/** Per-member Shiny Lab effect picker: a palette/surface/aura select + name prefix
 *  + an honest color-swatch approximation. Empty selects = the mon renders normally. */
function ctrShinyPickerHtml(m, i) {
  const s = ctrNormShiny(m.shiny);
  const sel = (cat, label) =>
    `<label class="ctr-field"><span class="ctr-field-l">${label}</span><select class="ctr-shiny-sel bf-select is-sm" data-idx="${i}" data-cat="${cat}">${ctrShinyOptions(cat, s[cat])}</select></label>`;
  return `<div class="ctr-blk ctr-shiny" data-idx="${i}">
    <div class="ctr-blk-h">${ctrIco("bal-shiny", 18)}<span class="ctr-blk-t">Shiny Lab</span>${ctrInfo("Visual effect this Pokémon fields with in battle. The chips are a colour approximation; the animated effect renders in-game.", "Shiny Lab")}<span class="ctr-blk-aside">${ctrShinySwatchHtml(s)}</span></div>
    <div class="ctr-shiny-grid">
      ${sel("palette", "Palette")}
      ${sel("surface", "Surface")}
      ${sel("around", "Aura")}
      <label class="ctr-field"><span class="ctr-field-l">Name prefix</span><input class="ctr-shiny-name bf-input is-sm" data-idx="${i}" maxlength="16" value="${esc(s.name || "")}" placeholder="e.g. Prism" spellcheck="false" /></label>
    </div>
  </div>`;
}

/** Verbatim port of getFusedSpeciesName (src/utils/pokemon-utils.ts): the NAME the
 *  game generates for a fusion of two species display names. Kept byte-for-byte so
 *  the editor preview matches the in-game fused name exactly. */
function ctrFusedName(speciesAName, speciesBName) {
  const fragAPattern = /([a-z]{2}.*?[aeiou(?:y$)\-']+)(.*?)$/i;
  const fragBPattern = /([a-z]{2}.*?[aeiou(?:y$)\-'])(.*?)$/i;
  const [speciesAPrefixMatch, speciesBPrefixMatch] = [speciesAName, speciesBName].map(n => /^(?:[^ ]+) /.exec(n));
  const [speciesAPrefix, speciesBPrefix] = [speciesAPrefixMatch, speciesBPrefixMatch].map(m => (m ? m[0] : ""));
  if (speciesAPrefix) {
    speciesAName = speciesAName.slice(speciesAPrefix.length);
  }
  if (speciesBPrefix) {
    speciesBName = speciesBName.slice(speciesBPrefix.length);
  }
  const [speciesASuffixMatch, speciesBSuffixMatch] = [speciesAName, speciesBName].map(n => / (?:[^ ]+)$/.exec(n));
  const [speciesASuffix, speciesBSuffix] = [speciesASuffixMatch, speciesBSuffixMatch].map(m => (m ? m[0] : ""));
  if (speciesASuffix) {
    speciesAName = speciesAName.slice(0, -speciesASuffix.length);
  }
  if (speciesBSuffix) {
    speciesBName = speciesBName.slice(0, -speciesBSuffix.length);
  }
  const splitNameA = speciesAName.split(/ /g);
  const splitNameB = speciesBName.split(/ /g);
  const fragAMatch = fragAPattern.exec(speciesAName);
  const fragBMatch = fragBPattern.exec(speciesBName);
  let fragA;
  let fragB;
  fragA = splitNameA.length === 1 ? (fragAMatch ? fragAMatch[1] : speciesAName) : splitNameA.at(-1);
  if (splitNameB.length === 1) {
    if (fragBMatch) {
      const lastCharA = fragA.slice(fragA.length - 1);
      const prevCharB = fragBMatch[1].slice(fragBMatch.length - 1);
      fragB = (/[-']/.test(prevCharB) ? prevCharB : "") + fragBMatch[2] || prevCharB;
      if (lastCharA === fragB[0]) {
        if (/[aiu]/.test(lastCharA)) {
          fragB = fragB.slice(1);
        } else {
          const newCharMatch = new RegExp(`[^${lastCharA}]`).exec(fragB);
          if (newCharMatch?.index !== undefined && newCharMatch.index > 0) {
            fragB = fragB.slice(newCharMatch.index);
          }
        }
      }
    } else {
      fragB = speciesBName;
    }
  } else {
    fragB = splitNameB.at(-1);
  }
  if (splitNameA.length > 1) {
    fragA = `${splitNameA.slice(0, splitNameA.length - 1).join(" ")} ${fragA}`;
  }
  fragB = `${fragB.slice(0, 1).toLowerCase()}${fragB.slice(1)}`;
  if (fragA === "Rapi") {
    fragA = "Rapid";
    if (fragB === "ng") {
      fragB = speciesBName.slice(speciesBName.length - 3);
    }
  }
  return `${speciesAPrefix || speciesBPrefix}${fragA}${fragB}${speciesBSuffix || speciesASuffix}`;
}

/** Placeholder painted from the first frame in a Pokemon's front atlas. */
function ctrPokemonFrameHtml(speciesConst, targetSize) {
  const species = speciesConst ? spByConst.get(speciesConst) : null;
  return species?.slug
    ? `<span class="ctr-pokemon-frame" data-ctrpokemon="${esc(species.slug)}" data-ctrpokemon-size="${targetSize}" aria-label="${esc(species.name || speciesConst)}"></span>`
    : '<span class="ctr-pokemon-missing" aria-hidden="true">?</span>';
}

/** Fusion preview: base + partner sprites, the fused result tile (base with the partner
 *  inset) and the fused NAME the game would generate. Approximation: in-game fusion
 *  also blends the two palettes. Returns "" when no partner is picked yet. */
function ctrFusionPreviewHtml(m) {
  const fus = m?.fusion;
  if (!fus || !m.species || !fus.species) {
    return "";
  }
  const base = spByConst.get(m.species);
  const other = spByConst.get(fus.species);
  // The two source sprites are the preview's `.ctr-pokemon-frame`s; the combined result tile
  // draws the same frames under its own class (`.ctr-fusion-frame`) so it is not counted as one.
  const tile = (c, sp, size, result = false) =>
    sp?.slug
      ? ctrPokemonFrameHtml(c, size).replace(
          'class="ctr-pokemon-frame"',
          `class="${result ? "ctr-fusion-frame" : "ctr-pokemon-frame"}"`,
        )
      : `<span class="ctr-pokemon-missing ctr-fusion-miss" data-tip="${esc(`No sprite for ${sp?.name || c}`)}">?</span>`;
  const fused = base && other ? ctrFusedName(base.name || m.species, other.name || fus.species) : "";
  return `<div class="ctr-fusion-preview" data-tip="Approximation: in-game fusion also blends the two palettes.">
    <div class="ctr-fusion-sprites">${tile(m.species, base, 40)}<span class="ctr-fusion-plus" aria-hidden="true">+</span>${tile(fus.species, other, 40)}<span class="ctr-fusion-plus" aria-hidden="true">→</span><span class="ctr-fusion-result">${tile(m.species, base, 48, true)}<span class="ctr-fusion-inset">${tile(fus.species, other, 26, true)}</span></span></div>
    <div class="ctr-fusion-name"><small>Fused name</small><b>${fused ? esc(fused) : '<span class="ctr-muted">Unknown species</span>'}</b></div>
  </div>`;
}

function ctrMemberHtml(m, i) {
  ctrEnsureSlot(m); // repair weighted-variant metadata on a legacy/edited slot
  const open = ctrOpenMembers.has(i);
  const scale = m.level === null;
  const sets = factorySetsFor(m.species);
  const selSet = ctrSetSel.has(i) ? ctrSetSel.get(i) : -1;
  const spName = m.species ? spByConst.get(m.species)?.name || m.species : "Empty slot";
  const teamSize = ctrCur()?.team.length || 1;
  // The slot the stadium shows (linked to the lit belt ball) + a body that eases in once when just expanded.
  const memCls = `${i === Math.min(ctrFocusIdx, teamSize - 1) ? " is-focus" : ""}${ctrJustOpenedIdx === i ? " is-opening" : ""}`;
  // Saved version of this slot: fields that differ get the champagne "unsaved" mark.
  const base = ctrSelected ? ctr.baseline[ctrSelected]?.team?.[i] : null;
  const dirty = (cur, was) => Boolean(base) && !jsonEq(cur, was);
  // Collapsed summary: slot, sprite, species on one line; level, fill, set and
  // possibility tags plus the per-member override flags on the meta line.
  const tags = [scale ? "Wave-scaled" : `Lv ${m.level}`];
  if (i > 0 && normalizeCtrSlotChance(m.slotChance) < 100) {
    tags.push(`Fill ${normalizeCtrSlotChance(m.slotChance)}%`);
  }
  if (selSet >= 0 && sets[selSet]) {
    tags.push(`Set ${selSet + 1}`);
  }
  if (m.weighted && m.variants.length > 1) {
    tags.push(`Possibility ${m.cur + 1}/${m.variants.length}`);
  }
  const flag = (cls, label, tip) => `<span class="ctr-flag ${cls}" data-tip="${esc(tip)}">${label}</span>`;
  const fusName = m.fusion?.species ? spByConst.get(m.fusion.species)?.name || m.fusion.species : "";
  const flags = [
    m.fusion ? flag("is-fusion", "Fusion", fusName ? `Fused with ${fusName}` : "Fusion partner not picked yet") : "",
    ctrShinyActive(m.shiny) ? flag("is-shiny", "★ Shiny", "Shiny Lab effect set") : "",
    m.insanity ? flag("is-insanity", "Insanity", "Ability override for this fight") : "",
    m.sanityOff ? flag("is-sanity", "Sanity off", "Move legality not enforced") : "",
  ].join("");
  const summary = `<button type="button" class="ctr-mem-sum" data-idx="${i}" aria-expanded="${open}">
    <span class="ctr-mem-caret" aria-hidden="true"></span>
    <span class="ctr-mem-no">${i + 1}</span>
    <span class="ctr-mem-ico">${m.species ? ctrPokemonFrameHtml(m.species, 40) : ""}</span>
    <span class="ctr-mem-title"><span class="ctr-mem-name"><b>${esc(spName)}</b>${base && !jsonEq(m, base) ? '<span class="bf-dirty-dot" role="img" aria-label="Unsaved changes"></span>' : ""}</span><small class="ctr-mem-meta"><span>${esc(tags.join(" · "))}</span>${flags}</small></span>
  </button>`;
  const head = `<div class="ctr-member-h">${summary}${ctrSlotMenuHtml(m, i)}<button type="button" class="ctr-mem-del bf-btn is-sm is-icon is-ghost" data-idx="${i}" aria-label="Remove slot ${i + 1}" data-tip="${teamSize > 1 ? "Remove this slot" : "A boss needs at least one Pokémon"}"${teamSize > 1 ? "" : " disabled"}>✕</button></div>${ctrVarControlsHtml(m, i)}`;
  if (!open) {
    // Collapsed "peek": two lanes, the 4 moves as type-coloured pills, then the held
    // items (icon + name, "+N" past two), so six slots scan like the moodboard.
    const moves = (m.moves || []).filter(Boolean);
    const movePills = moves
      .map(mv => {
        const info = ctrIsMoveToken(mv) ? null : fxMoveCatalog().info.get(mv);
        const type = (info?.type || "").toLowerCase();
        return `<span class="ctr-peek-move${type ? " is-typed" : ""}"${type ? ` style="--fx-type:var(--bf-t-${type})"` : ""}>${esc(ctrIsMoveToken(mv) ? mv : info?.name || prettify(mv))}</span>`;
      })
      .join("");
    const items = m.heldItems.filter(h => h.item);
    const itemChips = items
      .slice(0, 2)
      .map(
        h =>
          `<span class="ctr-peek-item">${realItemSpriteHtml(h.item, null, 1)}${esc(ctrItemLabel(h.item))}${h.count > 1 ? ` ×${h.count}` : ""}</span>`,
      )
      .join("");
    const more =
      items.length > 2
        ? `<span class="ctr-peek-more" data-tip="${esc(
            items
              .slice(2)
              .map(h => ctrItemLabel(h.item))
              .join(", "),
          )}">+${items.length - 2}</span>`
        : "";
    return `<article class="ctr-member${memCls}" data-idx="${i}">${head}<div class="ctr-mem-peek"><span class="ctr-peek-moves">${movePills || '<span class="ctr-muted">No moves set</span>'}</span>${items.length > 0 ? `<span class="ctr-peek-items">${itemChips}${more}</span>` : ""}</div></article>`;
  }
  // Move-legality: enforce unless sanity is off. A per-member datalist always
  // offers the RLA/RLNA tokens FIRST, then the legal pool when we HAVE data (else
  // the full move set so a data gap never traps the user; matches the save gate).
  const enforce = !m.sanityOff;
  // Union the fusion partner's legal moves so a fused mon's datalist offers both.
  const legal = enforce ? legalMovesForMember(m) : null;
  const useLegalList = enforce && legal && legal.size > 0;
  const poolNames = useLegalList ? [...legal].sort() : [...MOVE_SET].sort();
  const tokenOpts = ["RLA", "RLNA"]
    .map(tk => `<option value="${tk}">${esc(CTR_MOVE_TOKEN_LABEL[tk])}</option>`)
    .join("");
  const listId = `ctr-moves-${i}`;
  const legalDatalist = `<datalist id="${listId}">${tokenOpts}${poolNames
    .map(mv => `<option value="${mv}">${esc(fxMoveLabel(mv))}</option>`)
    .join("")}</datalist>`;
  const moveInputs = [0, 1, 2, 3]
    .map(s => ctrMoveCardHtml(m, i, s, listId, dirty(m.moves[s] || "", base?.moves?.[s] || "")))
    .join("");
  const illegal = ctrIllegalMoves(m);
  const errLine =
    illegal.length > 0
      ? `<div class="ctr-move-err" role="alert">Not learnable by ${esc(spName)}: <b>${illegal
          .map(esc)
          .join(", ")}</b>. Fix the move or switch Sanity off.</div>`
      : "";
  const setDropdown =
    sets.length === 0
      ? `<select class="ctr-set bf-select is-sm" data-idx="${i}" disabled aria-label="Use set"><option>No authored sets</option></select>`
      : `<select class="ctr-set bf-select is-sm" data-idx="${i}" aria-label="Use set" data-tip="Fill the 4 moves + ability from an authored Battle Factory set">
          <option value="-1"${selSet === -1 ? " selected" : ""}>Custom moves</option>
          ${sets
            .map(
              (set, si) =>
                `<option value="${si}"${selSet === si ? " selected" : ""} title="${esc(setMovesSummary(set))}">Set ${si + 1} · ${esc(setMovesSummary(set))}</option>`,
            )
            .join("")}
        </select>`;
  const heldRows =
    m.heldItems.length > 0
      ? m.heldItems
          .map(
            (h, hi) =>
              `<div class="ctr-held-row"><span class="ctr-face-wrap">${h.item ? `<span class="ctr-held-ico">${realItemSpriteHtml(h.item, null, 1)}</span>` : ""}<input class="ctr-held-item bf-input is-sm${h.item ? " has-face" : ""}${dirty(h, base?.heldItems?.[hi]) ? " is-dirty" : ""}" list="helditems-list" data-idx="${i}" data-heldidx="${hi}" value="${esc(h.item || "")}" placeholder="Search held item" aria-label="Held item ${hi + 1}${h.item ? `: ${esc(ctrItemLabel(h.item))}` : ""}" spellcheck="false" />${ctrFaceHtml(ctrItemLabel(h.item))}</span><span class="ctr-unit"><i>×</i><input type="number" class="ctr-held-count bf-input is-sm is-num" data-idx="${i}" data-heldidx="${hi}" value="${h.count || 1}" min="1" max="99" aria-label="Held item ${hi + 1} count" /></span><button type="button" class="ctr-held-del bf-btn is-sm is-icon is-ghost" data-idx="${i}" data-heldidx="${hi}" aria-label="Remove held item ${hi + 1}" data-tip="Remove item">✕</button></div>`,
          )
          .join("")
      : '<p class="ctr-muted ctr-held-empty">No held items.</p>';
  m.vitamins = ctrNormVitamins(m.vitamins);
  const vitTotal = CTR_VITAMIN_OPTIONS.reduce((sum, { key }) => sum + (Number(m.vitamins[key]) || 0), 0);
  const vitaminInputs = CTR_VITAMIN_OPTIONS.map(
    ({ key, item, stat }) =>
      `<label class="ctr-vitamin" data-tip="${item} raises ${stat}; up to 31 per Pokémon." style="--ctr-vit:${(m.vitamins[key] / 31).toFixed(3)}">
        ${ctrVitaminIcon(key)}<span class="ctr-vit-tag">${item}</span>
        <input type="number" class="ctr-vitamin-count bf-input is-sm is-num" data-idx="${i}" data-stat="${key}" value="${m.vitamins[key]}" min="0" max="31" step="1" aria-label="${item} (${stat})" />
      </label>`,
  ).join("");
  const fus = m.fusion;
  const insanity = ctrNormInsanity(m.insanity);
  const insanityInput = (label, value, slot) => {
    const bad = ctrAbilityInputBad(value);
    const slotAttr = slot === null ? "" : ` data-slot="${slot}"`;
    const cls = slot === null ? "ctr-insanity-ability" : "ctr-insanity-innate";
    return `<label class="ctr-field"><span class="ctr-field-l">${label}</span><input class="${cls} bf-input is-sm" list="abilities-list" data-idx="${i}"${slotAttr} value="${esc(value || "")}" placeholder="Unchanged" spellcheck="false"${bad ? ` style="border-color:${ERR}"` : ""} /></label>`;
  };
  const speciesCombo = (cls, value, label, wasValue) => {
    const name = value ? spByConst.get(value)?.name || "" : "";
    return `<span class="ctr-species-combo ctr-face-wrap"><input class="${cls} bf-input is-sm${name ? " has-face" : ""}${dirty(value || "", wasValue || "") ? " is-dirty" : ""}" list="species-list" data-idx="${i}" value="${esc(value || "")}" placeholder="Search Pokémon" aria-label="${label}${name ? `: ${esc(name)}` : ""}" spellcheck="false" autocomplete="off" aria-autocomplete="list" />${ctrFaceHtml(name)}<span class="ctr-species-drop" role="listbox"></span></span>`;
  };
  return `<article class="ctr-member open${memCls}" data-idx="${i}">
    ${head}
    <div class="ctr-mem-body">
      <div class="ctr-mem-col">
        <div class="ctr-blk ctr-core">
          <div class="ctr-core-grid">
            <div class="ctr-field ctr-f-species"><span class="ctr-field-l">Species</span>${speciesCombo("ctr-species", m.species, "Species", base?.species)}</div>
            <label class="ctr-field ctr-f-form" data-tip="Form index (0 = base form). Typing a form name in Species sets this for you."><span class="ctr-field-l">Form</span><input type="number" class="ctr-form bf-input is-sm is-num${dirty(m.formIndex || 0, base?.formIndex || 0) ? " is-dirty" : ""}" data-idx="${i}" value="${m.formIndex || 0}" min="0" max="60" /></label>
            <label class="ctr-field ctr-f-abil"><span class="ctr-field-l">Ability</span><select class="ctr-abil bf-select is-sm${dirty(m.abilitySlot, base?.abilitySlot) ? " is-dirty" : ""}" data-idx="${i}"${m.species ? "" : " disabled"}>${ctrAbilOptions(m.species, m.abilitySlot)}</select></label>
            <div class="ctr-field ctr-f-level"><span class="ctr-field-l">Level</span><span class="ctr-inline"><label class="ctr-switch" data-tip="On: the level follows the wave this boss appears on. Off: a fixed level."><input type="checkbox" class="ctr-scale" data-idx="${i}"${scale ? " checked" : ""} /><span class="ctr-switch-ui" aria-hidden="true"></span><span>Scaled</span></label><input type="number" class="ctr-level bf-input is-sm is-num${dirty(m.level, base?.level) ? " is-dirty" : ""}" data-idx="${i}" value="${scale ? "" : m.level}" min="1" max="200" placeholder="Auto" aria-label="Fixed level" ${scale ? "disabled" : ""} /></span></div>
          </div>
        </div>
        <div class="ctr-blk ctr-fusion">
          <div class="ctr-blk-h"><label class="ctr-switch"><input type="checkbox" class="ctr-fusion-on" data-idx="${i}"${fus ? " checked" : ""} /><span class="ctr-switch-ui" aria-hidden="true"></span><span class="ctr-blk-t">Fusion</span></label>${ctrInfo("Fuse this Pokémon with a second species. Legal moves cover both species.", "Fusion")}</div>
          ${
            fus
              ? `<div class="ctr-fusion-grid">
                  <div class="ctr-field ctr-f-species"><span class="ctr-field-l">Fuse with</span>${speciesCombo("ctr-fusion-species", fus.species, "Fusion species", base?.fusion?.species)}</div>
                  <label class="ctr-field ctr-f-form"><span class="ctr-field-l">Form</span><input type="number" class="ctr-fusion-form bf-input is-sm is-num" data-idx="${i}" value="${fus.formIndex || 0}" min="0" max="60" /></label>
                  <label class="ctr-field ctr-f-abil"><span class="ctr-field-l">Ability</span><select class="ctr-fusion-abil bf-select is-sm" data-idx="${i}"${fus.species ? "" : " disabled"}>${ctrAbilOptions(fus.species, fus.abilitySlot)}</select></label>
                </div>
                ${ctrFusionPreviewHtml(m)}`
              : ""
          }
        </div>
        ${ctrShinyPickerHtml(m, i)}
        <div class="ctr-blk ctr-insanity${insanity ? " on" : ""}">
          <div class="ctr-blk-h"><label class="ctr-switch is-danger"><input type="checkbox" class="ctr-insanity-on" data-idx="${i}"${insanity ? " checked" : ""} /><span class="ctr-switch-ui" aria-hidden="true"></span><span class="ctr-blk-t">Insanity override</span></label>${ctrInfo("Override abilities only on this spawned Pokémon for this fight. Search any game ability; blank slots keep its normal ability.", "Insanity")}</div>
          ${
            insanity
              ? `<div class="ctr-insanity-fields">
                  ${insanityInput("Active", insanity.ability, null)}
                  ${insanity.innates.map((value, slot) => insanityInput(`Innate ${slot + 1}`, value, slot)).join("")}
                </div>`
              : ""
          }
        </div>
      </div>
      <div class="ctr-mem-col">
        <div class="ctr-blk ctr-moves-blk">
          <div class="ctr-blk-h">${ctrIco("skill-sword", 18)}<span class="ctr-blk-t">Moves</span>${ctrInfo("Type RLA (random legal attacking) or RLNA (random legal non-attacking) as a move: the game resolves it to a seeded random legal move of this species. Tokens skip the legality check.", "Move tokens")}<label class="ctr-switch ctr-sanity-lbl" data-tip="Skip move-legality checks for this Pokémon (saved as sanityOff)."><input type="checkbox" class="ctr-sanity" data-idx="${i}"${m.sanityOff ? " checked" : ""} /><span class="ctr-switch-ui" aria-hidden="true"></span><span>Sanity off</span></label></div>
          <div class="ctr-moves-head">${setDropdown}</div>
          <div class="ctr-moves">${moveInputs}${legalDatalist}</div>
          ${errLine}
        </div>
        <div class="ctr-blk ctr-held">
          <div class="ctr-blk-h">${ctrIco("bal-held", 18)}<span class="ctr-blk-t">Held items</span><button type="button" class="ctr-held-add bf-btn is-sm" data-idx="${i}">＋ Item</button></div>
          ${heldRows}
        </div>
        <div class="ctr-blk ctr-vitamins">
          <div class="ctr-blk-h">${ctrIco("vit-hp", 18)}<span class="ctr-blk-t">Vitamins</span><span class="ctr-blk-aside ctr-num">${vitTotal} total</span></div>
          <div class="ctr-vitamin-grid">${vitaminInputs}</div>
        </div>
      </div>
    </div>
  </article>`;
}

/** First frame + sheet size from a TexturePacker atlas json, or null. */
function firstAtlasFrame(atlas) {
  const tx = atlas && Array.isArray(atlas.textures) ? atlas.textures[0] : null;
  const fr = tx && Array.isArray(tx.frames) ? tx.frames[0] : null;
  if (tx && fr?.frame && tx.size?.w > 0 && tx.size?.h > 0) {
    return { crop: fr.frame, sheet: tx.size };
  }
  // Staff uploads use TexturePacker's hash format while bundled trainer sheets
  // use Phaser's multi-atlas format. Both are valid runtime assets.
  const hashFrames = atlas?.frames && typeof atlas.frames === "object" ? Object.values(atlas.frames) : [];
  const hashFrame = hashFrames.find(frame => frame?.frame);
  return hashFrame && atlas.meta?.size?.w > 0 && atlas.meta?.size?.h > 0
    ? { crop: hashFrame.frame, sheet: atlas.meta.size }
    : null;
}

function fetchPokemonAtlas(slug) {
  const url = `${SPRITE_BASE}/${slug}/front.json`;
  if (pokemonAtlasCache.has(url)) {
    return Promise.resolve(pokemonAtlasCache.get(url));
  }
  if (pokemonAtlasInflight.has(url)) {
    return pokemonAtlasInflight.get(url);
  }
  const request = fetch(url)
    .then(response => (response.ok ? response.json() : null))
    .catch(() => null)
    .then(atlas => {
      pokemonAtlasCache.set(url, atlas);
      pokemonAtlasInflight.delete(url);
      return atlas;
    });
  pokemonAtlasInflight.set(url, request);
  return request;
}

/** Crop the first frame from a static or animated Pokemon front atlas. */
function renderPokemonFrame(slug, el, targetSize) {
  const paint = atlas => {
    if (!el.isConnected) {
      return;
    }
    const size = Number(targetSize) || 64;
    const info = firstAtlasFrame(atlas);
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.backgroundImage = `url("${pokemonSheetKeyed.get(slug) || `${SPRITE_BASE}/${slug}/front.png`}")`;
    el.style.backgroundRepeat = "no-repeat";
    el.style.imageRendering = "pixelated";
    if (!info) {
      el.style.backgroundSize = "contain";
      el.style.backgroundPosition = "center";
      return;
    }
    const { crop, sheet } = info;
    const scale = Math.min(size / crop.w, size / crop.h);
    const left = (size - crop.w * scale) / 2 - crop.x * scale;
    const top = (size - crop.h * scale) / 2 - crop.y * scale;
    el.style.backgroundSize = `${sheet.w * scale}px ${sheet.h * scale}px`;
    el.style.backgroundPosition = `${left}px ${top}px`;
  };
  const url = `${SPRITE_BASE}/${slug}/front.json`;
  const keyed = () =>
    pokemonSheetKey(slug).then(u => {
      if (u && el.isConnected) {
        el.style.backgroundImage = `url("${u}")`;
      }
    });
  if (pokemonAtlasCache.has(url)) {
    paint(pokemonAtlasCache.get(url));
    keyed();
    return;
  }
  fetchPokemonAtlas(slug).then(paint).then(keyed);
}

/** GBA front sheets have no alpha: key out the backdrop once per slug (same size, so atlas crops still apply). */
const pokemonSheetKeyed = new Map();
const pokemonSheetInflight = new Map();
function pokemonSheetKey(slug) {
  if (pokemonSheetKeyed.has(slug)) {
    return Promise.resolve(pokemonSheetKeyed.get(slug));
  }
  if (!pokemonSheetInflight.has(slug)) {
    pokemonSheetInflight.set(
      slug,
      new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(hubSprKeyOut(img, null));
        img.onerror = () => resolve("");
        img.src = `${SPRITE_BASE}/${slug}/front.png`;
      }).then(u => {
        pokemonSheetKeyed.set(slug, u);
        pokemonSheetInflight.delete(slug);
        return u;
      }),
    );
  }
  return pokemonSheetInflight.get(slug);
}

function paintCustomTrainerPokemonFrames(root) {
  for (const el of root.querySelectorAll("[data-ctrpokemon]")) {
    renderPokemonFrame(el.dataset.ctrpokemon, el, Number(el.dataset.ctrpokemonSize));
  }
}

/** Fetch (and cache) a trainer atlas json, sharing ONE in-flight request per url. */
function fetchTrainerAtlas(url) {
  if (trainerAtlasCache.has(url)) {
    return Promise.resolve(trainerAtlasCache.get(url));
  }
  if (trainerAtlasInflight.has(url)) {
    return trainerAtlasInflight.get(url);
  }
  const p = fetch(url)
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null)
    .then(atlas => {
      trainerAtlasCache.set(url, atlas);
      trainerAtlasInflight.delete(url);
      return atlas;
    });
  trainerAtlasInflight.set(url, p);
  return p;
}

/** Crop one trainer sprite's first frame into `el` via CSS background. Scaled 2x by
 *  default; pass `{ targetH }` to fit a specific pixel height, or `{ fitW, fitH }` to
 *  fit a box (never upscaled past 2x). A missing atlas leaves a marked "?" frame. */
function renderTrainerFrame(file, el, opts) {
  const baseUrl = opts?.baseUrl || TRAINER_SPRITE_BASE;
  const url = `${baseUrl}/${file}.json`;
  const paint = atlas => {
    if (!el.isConnected) {
      return;
    }
    const info = atlas ? firstAtlasFrame(atlas) : null;
    if (!info) {
      el.textContent = "?";
      el.title = "sprite atlas unavailable";
      el.classList.add("is-missing");
      return;
    }
    const { crop, sheet } = info;
    const fit = opts && (opts.fitW || opts.fitH);
    const scale = fit
      ? Math.min(2, (opts.fitW || Number.POSITIVE_INFINITY) / crop.w, (opts.fitH || Number.POSITIVE_INFINITY) / crop.h)
      : opts?.targetH
        ? opts.targetH / crop.h
        : 2;
    el.style.width = `${crop.w * scale}px`;
    el.style.height = `${crop.h * scale}px`;
    el.style.backgroundImage = `url("${baseUrl}/${file}.png")`;
    el.style.backgroundSize = `${sheet.w * scale}px ${sheet.h * scale}px`;
    el.style.backgroundPosition = `-${crop.x * scale}px -${crop.y * scale}px`;
    el.style.backgroundRepeat = "no-repeat";
    el.style.imageRendering = "pixelated";
  };
  if (trainerAtlasCache.has(url)) {
    paint(trainerAtlasCache.get(url));
    return;
  }
  fetchTrainerAtlas(url).then(paint);
}

/** True when the CURRENT trainer's class ships both `_m`/`_f` sprites (hasGenders). */
function ctrClassHasGenders() {
  const t = ctrCur();
  const uploaded = t ? trainerSpriteByKey.get(t.trainerSprite || "") : null;
  if (uploaded) {
    return uploaded.genders === true;
  }
  const entry = t ? trainerClassByName.get((t.trainerClass || "").trim().toUpperCase()) : null;
  return !!entry?.genders;
}

/** M/F radio for gendered classes (which sprite the trainer fields). Hidden for
 *  single-sprite classes (gender has no effect there). */
function ctrGenderPickerHtml(t) {
  if (!ctrClassHasGenders()) {
    return "";
  }
  const g = t.gender === "f" ? "f" : "m";
  return `<span class="ctr-seg ctr-gender" role="radiogroup" aria-label="Sprite gender">
    <label class="ctr-seg-opt"><input type="radio" name="ctr-gender" class="ctr-gender-radio" value="m"${g === "m" ? " checked" : ""} /><span>Male</span></label>
    <label class="ctr-seg-opt"><input type="radio" name="ctr-gender" class="ctr-gender-radio" value="f"${g === "f" ? " checked" : ""} /><span>Female</span></label></span>`;
}

/** Refresh the trainer-class sprite preview from the current #ctr-class value. For
 *  a gendered class, show ONLY the selected variant; for an unknown class, nothing;
 *  a single-sprite class shows its one sprite. */
function updateCtrSpritePreview() {
  const box = document.getElementById("ctr-sprite-preview");
  if (!box) {
    return;
  }
  const t = ctrCur();
  const uploaded = t ? trainerSpriteByKey.get(t.trainerSprite || "") : null;
  if (uploaded) {
    const file = `${uploaded.spriteKey || uploaded.key}${uploaded.genders ? `_${t.gender === "f" ? "f" : "m"}` : ""}`;
    const frame = document.createElement("div");
    frame.className = "ctr-sprite-frame";
    box.innerHTML = "";
    box.appendChild(frame);
    renderTrainerFrame(file, frame, { baseUrl: uploaded.assetBase, fitW: 128, fitH: 128 });
    return;
  }
  const input = document.getElementById("ctr-class");
  const name = input ? input.value.trim().toUpperCase() : "";
  const entry = trainerClassByName.get(name);
  box.innerHTML = "";
  if (!entry) {
    box.innerHTML = '<span class="ctr-muted">No sprite for this class</span>';
    return;
  }
  // Gendered class: field ONLY the selected variant (default "m"); single-sprite
  // class: its lone sprite (gender has no meaning).
  const files = entry.genders ? [`${entry.sprite}_${t && t.gender === "f" ? "f" : "m"}`] : [entry.sprite];
  for (const f of files) {
    const frame = document.createElement("div");
    frame.className = "ctr-sprite-frame";
    box.appendChild(frame);
    renderTrainerFrame(f, frame, { fitW: 128, fitH: 128 });
  }
}

// ---- Trainer-class Browse modal (visual sprite picker, task #6) -------------
let trainerClassModalEl = null;

/** Tear down the class-browse modal (its IntersectionObserver + Escape listener)
 *  and hand focus back to the Browse button. */
function closeTrainerClassModal() {
  if (trainerClassModalEl) {
    if (trainerClassModalEl._io) {
      trainerClassModalEl._io.disconnect();
    }
    if (trainerClassModalEl._onKey) {
      document.removeEventListener("keydown", trainerClassModalEl._onKey);
    }
    trainerClassModalEl.remove();
    trainerClassModalEl = null;
    document.getElementById("ctr-browse-class")?.focus();
  }
}

const CTR_CLASS_ROLES = ["Gym Leader", "Elite Four", "Champion", "Team Boss", "Admin", "Grunt"];
/** Role tag per trainer class, from the ordered class catalog (generic classes, team
 *  grunts/admins, team bosses, gym leaders, Elite Four, champions). */
function ctrClassRoles() {
  const at = name => TRAINER_CLASSES.findIndex(c => c.name === name);
  const ranges = [
    ["Gym Leader", at("BROCK"), at("GRUSHA")],
    ["Elite Four", at("LORELEI"), at("DRAYTON")],
    ["Champion", at("BLUE"), at("KIERAN")],
    ["Team Boss", at("ROCKET_BOSS_GIOVANNI_1"), at("PENNY")],
    ["Admin", at("ROCKET_GRUNT"), at("ROCKET_BOSS_GIOVANNI_1") - 1],
  ];
  const roles = new Map();
  TRAINER_CLASSES.forEach((c, i) => {
    if (/_GRUNT$/.test(c.name)) {
      roles.set(c.name, "Grunt");
      return;
    }
    const hit = ranges.find(([, from, to]) => from >= 0 && to >= from && i >= from && i <= to);
    if (hit) {
      roles.set(c.name, hit[0]);
    }
  });
  return roles;
}

/**
 * Open an in-page modal grid of EVERY sprite-bearing trainer class
 * (trainer-classes.json). Each cell shows the lazy CDN atlas-crop sprite fitted to
 * its well (reusing renderTrainerFrame + the shared trainerAtlasCache) + the
 * prettified name; the current class is marked. Cells paint ONLY when scrolled into
 * view (IntersectionObserver), so opening the modal doesn't fire 249 fetches at
 * once. A text filter narrows the grid; Escape or the backdrop closes it. Clicking
 * a cell sets the trainer class and re-renders.
 */
function openTrainerClassModal() {
  closeTrainerClassModal();
  const current = (ctrCur()?.trainerClass || "").trim().toUpperCase();
  const total = TRAINER_CLASSES.length;
  const overlay = document.createElement("div");
  overlay.className = "ctr-modal-overlay";
  overlay.innerHTML = `
    <div class="ctr-modal" role="dialog" aria-modal="true" aria-labelledby="ctr-modal-title">
      <div class="ctr-modal-head">
        ${ctrIco("nav-trainers", 24)}
        <h3 id="ctr-modal-title" class="ctr-modal-title">Browse trainer classes</h3>
        <span class="ctr-modal-count">${total} classes</span>
        <input type="search" class="ctr-modal-filter bf-input" placeholder="Filter by name or role…" aria-label="Filter trainer classes" autocomplete="off" spellcheck="false" />
        <button type="button" class="ctr-modal-close bf-btn is-icon is-ghost" aria-label="Close" data-tip="Close (Esc)">✕</button>
      </div>
      <div class="ctr-modal-roles" role="group" aria-label="Filter by role">${["All", ...CTR_CLASS_ROLES].map(r => `<button type="button" class="bf-chip ctr-modal-role" data-role="${r === "All" ? "" : r}" aria-pressed="${r === "All"}">${r}</button>`).join("")}</div>
      <div class="ctr-modal-grid"></div>
      <p class="ctr-modal-empty bf-empty" hidden>No trainer class matches this filter.</p>
    </div>`;
  document.body.appendChild(overlay);
  trainerClassModalEl = overlay;

  const grid = overlay.querySelector(".ctr-modal-grid");
  const io = new IntersectionObserver(
    entries => {
      for (const ent of entries) {
        if (ent.isIntersecting) {
          const cell = ent.target;
          const frame = cell.querySelector(".ctr-sprite-frame");
          if (frame && !frame.dataset.painted) {
            frame.dataset.painted = "1";
            renderTrainerFrame(cell.dataset.file, frame, { fitW: 80, fitH: 72 });
          }
          io.unobserve(cell);
        }
      }
    },
    { root: grid, rootMargin: "120px" },
  );
  overlay._io = io;

  let currentCell = null;
  const roleOf = ctrClassRoles();
  for (const c of TRAINER_CLASSES) {
    const file = c.genders ? `${c.sprite}_m` : c.sprite;
    const role = roleOf.get(c.name) || "Trainer";
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = `ctr-modal-cell${c.name === current ? " is-current" : ""}`;
    cell.setAttribute("aria-pressed", String(c.name === current));
    cell.dataset.tcname = c.name;
    cell.dataset.file = file;
    cell.dataset.role = role;
    cell.dataset.hay = `${c.name} ${prettify(c.name)} ${role}`.toLowerCase();
    cell.innerHTML = `<span class="ctr-modal-well"><span class="ctr-sprite-frame"></span></span><span class="ctr-cell-name">${esc(prettify(c.name))}</span>${role === "Trainer" ? "" : `<span class="ctr-cell-role">${role}</span>`}`;
    grid.appendChild(cell);
    io.observe(cell);
    if (c.name === current) {
      currentCell = cell;
    }
  }

  const filter = overlay.querySelector(".ctr-modal-filter");
  const count = overlay.querySelector(".ctr-modal-count");
  const empty = overlay.querySelector(".ctr-modal-empty");
  let roleFilter = "";
  const applyFilter = () => {
    const q = filter.value.trim().toLowerCase();
    let shown = 0;
    for (const cell of grid.children) {
      const show = (q === "" || cell.dataset.hay.includes(q)) && (!roleFilter || cell.dataset.role === roleFilter);
      cell.hidden = !show;
      if (show) {
        shown++;
        // Paint a newly-revealed cell that scrolled past the observer while hidden.
        const frame = cell.querySelector(".ctr-sprite-frame");
        if (frame && !frame.dataset.painted) {
          io.observe(cell);
        }
      }
    }
    count.textContent = q === "" && !roleFilter ? `${total} classes` : `${shown} of ${total}`;
    empty.hidden = shown > 0;
  };
  filter.addEventListener("input", applyFilter);
  overlay.querySelector(".ctr-modal-roles").addEventListener("click", e => {
    const chip = e.target.closest("[data-role]");
    if (!chip) {
      return;
    }
    roleFilter = chip.dataset.role;
    for (const b of overlay.querySelectorAll(".ctr-modal-role")) {
      b.setAttribute("aria-pressed", String(b === chip));
    }
    applyFilter();
  });

  grid.addEventListener("click", e => {
    const cell = e.target.closest(".ctr-modal-cell");
    if (!cell) {
      return;
    }
    const t = ctrCur();
    if (t) {
      t.trainerClass = cell.dataset.tcname;
    }
    const input = document.getElementById("ctr-class");
    if (input) {
      input.value = cell.dataset.tcname;
    }
    closeTrainerClassModal();
    // Re-render so the gender picker (in)appears for the newly-chosen class.
    render();
  });

  overlay.querySelector(".ctr-modal-close").addEventListener("click", closeTrainerClassModal);
  overlay.addEventListener("click", e => {
    if (e.target === overlay) {
      closeTrainerClassModal();
    }
  });
  overlay._onKey = e => {
    if (e.key === "Escape") {
      closeTrainerClassModal();
    }
  };
  document.addEventListener("keydown", overlay._onKey);
  currentCell?.scrollIntoView({ block: "center" });
  filter.focus();
}

let ctrPvLine = "intro"; // which dialogue line the preview's GBA box shows
let ctrRailQuery = ""; // roster filter text (rail search)
let ctrPvSeen = { key: null, focus: -1 }; // trainer + slot the preview last painted (gates its entrance/swap motion)
let ctrJustOpenedIdx = -1; // team slot whose body was just expanded (eases in once)

/** The text the preview's GBA dialogue box shows for one line kind. An empty intro
 *  falls back to the game's own encounter message; empty win/defeat lines say so. */
function ctrPvLineText(t, kind) {
  const speaker = `${prettify(t.trainerClass || "TRAINER")} ${t.name || ""}`.trim();
  const raw = (kind === "defeat" ? t.defeatDialogue : kind === "victory" ? t.victoryDialogue : t.introDialogue) || "";
  if (raw.trim()) {
    return { speaker, text: raw.trim(), empty: false };
  }
  if (kind === "intro") {
    return { speaker, text: `${speaker} would like to battle!`, empty: false };
  }
  return {
    speaker,
    text:
      kind === "defeat" ? "No line set for when this trainer wins." : "No line set for when this trainer is defeated.",
    empty: true,
  };
}

/** Update the preview dialogue box in place (no re-render, keeps the input cursor). */
function ctrRefreshPreviewLine() {
  const t = ctrCur();
  const box = document.querySelector(".ctr-pv-gba-box");
  if (!t || !box) {
    return;
  }
  const { speaker, text, empty } = ctrPvLineText(t, ctrPvLine);
  box.querySelector(".ctr-pv-gba-speaker").textContent = speaker;
  const p = box.querySelector(".ctr-pv-gba-text");
  p.textContent = text;
  p.classList.toggle("is-empty", empty);
  // A new line kind turns the page once (classic GBA box); typing in place does not.
  if (box.dataset.line !== ctrPvLine) {
    box.dataset.line = ctrPvLine;
    box.classList.remove("is-turn");
    void box.offsetWidth;
    box.classList.add("is-turn");
  }
  for (const b of document.querySelectorAll(".ctr-pv-tabs [data-ctrpvline]")) {
    b.setAttribute("aria-pressed", String(b.dataset.ctrpvline === ctrPvLine));
  }
}

/** The sticky RIGHT-column preview panel: a stadium with the trainer sprite (selected
 *  gender variant, aura glow) facing the focused member's sprite (shiny sparkle), a
 *  glass nameplate, the battle-music strip, the six-ball party belt (click to focus a
 *  slot), the GBA dialogue box with Intro / Wins / Defeated tabs and the slot / aura /
 *  shiny rows. The trainer sprite frame is painted after mount by updateCtrSpritePreview. */
function ctrPreviewPanelHtml(t) {
  const team = Array.isArray(t.team) ? t.team : [];
  const idx = Math.max(0, Math.min(ctrFocusIdx, team.length - 1));
  const m = team[idx] || null;
  const spName = m?.species ? spByConst.get(m.species)?.name || m.species : "Empty slot";
  const memberSprite = m?.species
    ? ctrPokemonFrameHtml(m.species, 112)
    : '<span class="ctr-pv-none">No species yet</span>';
  const shiny = ctrNormShiny(m ? m.shiny : null);
  const shinyFx = ["palette", "surface", "around"].map(c => shinyEffectById.get(shiny[c])).find(Boolean);
  const fx = t.trainerEffect ? trainerFxById.get(t.trainerEffect) : null;
  const fusionPair = m?.fusion?.species && m.species ? [spByConst.get(m.species), spByConst.get(m.fusion.species)] : [];
  const fusedName = fusionPair[0] && fusionPair[1] ? ctrFusedName(fusionPair[0].name, fusionPair[1].name) : "";
  const lvl = m?.species ? (m.level === null ? "Wave-scaled" : `Lv ${m.level}`) : "";
  const bgmKey = t.battleBgm || "";
  const line = ctrPvLineText(t, ctrPvLine);
  // Motion gates: a new trainer (or a fresh mount) plays the stadium entrance; a new
  // focused slot sends the Pokémon out and glides the belt marker from the last slot.
  const enter = ctrPvSeen.key !== ctrSelected;
  const swap = !enter && ctrPvSeen.focus !== idx;
  const fromIdx = swap ? ctrPvSeen.focus : idx;
  ctrPvSeen = { key: ctrSelected, focus: idx };
  const tab = (kind, label) =>
    `<button type="button" class="ctr-pv-tab" data-ctrpvline="${kind}" aria-pressed="${ctrPvLine === kind}">${label}</button>`;
  // Party belt: six Poké Ball sockets with the real mini sprite, level, shiny star and fusion mark.
  const party = Array.from({ length: 6 }, (_, i) => {
    const s = team[i];
    if (!s) {
      return '<span class="ctr-pv-mon is-empty" aria-hidden="true"><span class="ctr-pv-ball"></span></span>';
    }
    const nm = s.species ? spByConst.get(s.species)?.name || s.species : "Empty slot";
    const marks = `${ctrShinyActive(s.shiny) ? '<i class="ctr-pv-mon-shiny" aria-label="Shiny">★</i>' : ""}${s.fusion ? '<i class="ctr-pv-mon-fus" aria-label="Fusion">⚭</i>' : ""}`;
    return `<button type="button" class="ctr-pv-mon${i === idx ? " is-focus" : ""}${s.species ? "" : " is-blank"}" data-ctrfocus="${i}" aria-pressed="${i === idx}" aria-label="Preview slot ${i + 1}: ${esc(nm)}" data-tip="Slot ${i + 1} · ${esc(nm)}">
      <span class="ctr-pv-ball" aria-hidden="true"></span>
      <span class="ctr-pv-mon-spr">${s.species ? ctrPokemonFrameHtml(s.species, 32) : ""}</span>
      <span class="ctr-pv-mon-lv${s.level === null ? " is-wave" : ""}">${s.level === null ? CTR_ICO_WAVE : `Lv ${s.level}`}</span>${marks}
    </button>`;
  }).join("");
  // Active slot spec list (ability, moves, item, fusion, insanity) for the focused member.
  const moves = (m?.moves || []).filter(Boolean).map(mv => (ctrIsMoveToken(mv) ? mv : fxMoveLabel(mv)));
  const items = (m?.heldItems || []).filter(h => h.item);
  const ins = m ? ctrNormInsanity(m.insanity) : null;
  const spec = (label, value, cls = "") =>
    `<div class="ctr-preview-sec${cls}"><dt class="ctr-preview-h">${label}</dt><dd>${value}</dd></div>`;
  const specs = m?.species
    ? [
        spec("Ability", esc(ctrAbilLabel(m.species, m.abilitySlot || 0))),
        spec("Moves", moves.length > 0 ? esc(moves.join(" · ")) : '<span class="ctr-muted">No moves set</span>'),
        spec(
          "Item",
          items.length > 0
            ? esc(items.map(h => `${ctrItemLabel(h.item)}${h.count > 1 ? ` ×${h.count}` : ""}`).join(", "))
            : '<span class="ctr-muted">None</span>',
        ),
        fusedName
          ? spec("Fusion", `${esc(fusedName)} <span class="ctr-muted">(+ ${esc(fusionPair[1].name)})</span>`)
          : "",
        ins && (ins.ability || ins.innates.some(Boolean))
          ? spec("Insanity", esc([ins.ability, ...ins.innates].filter(Boolean).join(" · ")), " is-insanity")
          : "",
      ].join("")
    : "";
  return `<aside class="ctr-preview-panel${enter ? " is-enter" : swap ? " is-swap" : ""}" aria-label="Live battle preview" style="--ctr-from:${fromIdx};--ctr-to:${idx}">
    <div class="ctr-pv-top">
      <h3 class="ctr-pv-title">Live Battle Preview</h3>
      <span class="ctr-pv-live" data-tip="Updates as you edit. Sprites are the real game assets; effects are approximations.">Live</span>
    </div>
    <div class="ctr-pv-arena${fx ? " has-aura" : ""}${shinyFx ? " has-shiny" : ""}"${fx || shinyFx ? ` style="${fx ? `--ctr-aura:${esc(fx.accent || "#ffd27a")};` : ""}${shinyFx ? `--ctr-shine:${esc(shinyFx.accent || "#ffd27a")}` : ""}"` : ""}>
      <span class="ctr-pv-beams" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="ctr-pv-slot-badge ctr-preview-h${m?.species ? "" : " is-blank"}"><small>Slot ${idx + 1}</small><b>${esc(spName)}</b>${lvl ? `<em>${esc(lvl)}</em>` : ""}<span class="ctr-pv-hp" aria-hidden="true">${m?.species ? "<i></i>" : ""}</span></span>
      ${fusedName ? `<span class="ctr-pv-ribbon" data-tip="${esc(`${fusionPair[0].name} + ${fusionPair[1].name}`)}">Fusion · ${esc(fusedName)}</span>` : ""}
      <span class="ctr-pv-bgm" data-tip="${bgmKey ? `Battle music: ${esc(bgmKey)} (the bars move while the preview plays)` : "Battle music (the bars move while the preview plays)"}"><span class="ctr-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span><span class="ctr-pv-bgm-t">${bgmKey ? esc(ctrBgmTitle(bgmKey)) : "Class default theme"}</span></span>
      <span class="ctr-pv-floor" aria-hidden="true"></span>
      ${fusedName ? `<div class="ctr-pv-partner" aria-hidden="true">${ctrPokemonFrameHtml(m.fusion.species, 72)}</div>` : ""}
      <span class="ctr-pv-burst" aria-hidden="true"></span>
      <div class="ctr-preview-mon${shinyFx ? " is-shiny" : ""}">${memberSprite}</div>
      <div id="ctr-sprite-preview" class="ctr-sprite-preview"></div>
    </div>
    <div class="ctr-pv-party" role="group" aria-label="Party">${party}</div>
    <div class="ctr-pv-lines"><span class="ctr-pv-lines-l">Dialogue</span><span class="ctr-pv-tabs" role="group" aria-label="Dialogue line">${tab("intro", "Intro")}${tab("defeat", "Wins")}${tab("victory", "Defeated")}</span></div>
    <div class="ctr-pv-gba-box" data-line="${ctrPvLine}">
      <span class="ctr-pv-gba-speaker">${esc(line.speaker)}</span>
      <p class="ctr-pv-gba-text${line.empty ? " is-empty" : ""}">${esc(line.text)}</p>
    </div>
    ${specs ? `<dl class="ctr-pv-meta ctr-pv-specs" aria-label="Slot ${idx + 1} details">${specs}</dl>` : ""}
    <dl class="ctr-pv-meta">
      <div class="ctr-preview-sec"><dt class="ctr-preview-h">Aura</dt><dd class="ctr-preview-effect">${ctrEffectSwatchHtml(t.trainerEffect || "")}</dd></div>
      <div class="ctr-preview-sec"><dt class="ctr-preview-h">Shiny</dt><dd class="ctr-preview-shiny">${ctrShinySwatchHtml(shiny)}</dd></div>
    </dl>
  </aside>`;
}

/** The trainer-sprite atlas file for a list card (selected gender variant), or ""
 *  when the class ships no sprite (unknown class -> neutral placeholder box). */
function ctrCardSpriteFile(t) {
  const uploaded = trainerSpriteByKey.get(t.trainerSprite || "");
  if (uploaded) {
    return `${uploaded.spriteKey || uploaded.key}${uploaded.genders ? `_${t.gender === "f" ? "f" : "m"}` : ""}`;
  }
  const entry = trainerClassByName.get((t.trainerClass || "").trim().toUpperCase());
  if (!entry) {
    return "";
  }
  return entry.genders ? `${entry.sprite}_${t.gender === "f" ? "f" : "m"}` : entry.sprite;
}

function ctrCardSpriteBase(t) {
  return trainerSpriteByKey.get(t.trainerSprite || "")?.assetBase || "";
}

/** One small team-member icon for a list card: the downscaled front sprite (same
 *  slug resolution the fusion preview uses). Weighted slot -> the FIRST possibility.
 *  Empty/unresolvable species -> an empty neutral box (never a broken image). */
function ctrCardMonIcon(m) {
  const sp = (Array.isArray(m.variants) && m.variants[0]?.species) || m.species || "";
  return `<span class="ctr-card-mon" title="${esc(sp || "empty slot")}">${sp ? ctrPokemonFrameHtml(sp, 24) : ""}</span>`;
}

/** One roster card: portrait, class kicker + name + id, dirty dot, wave window +
 *  difficulty pips, and a six-slot team strip (dashed placeholders past the team). */
function ctrCardHtml(k) {
  const t = ctr.current[k];
  const dirty = !jsonEq(ctr.current[k], ctr.baseline[k]);
  const spriteFile = ctrCardSpriteFile(t);
  const spriteBase = ctrCardSpriteBase(t);
  const team = Array.isArray(t.team) ? t.team : [];
  const cls = prettify(t.trainerClass || "TRAINER");
  const slots =
    team.map(ctrCardMonIcon).join("")
    + '<span class="ctr-card-slot" aria-hidden="true"></span>'.repeat(Math.max(0, 6 - team.length));
  const gateBad = ctrGateErrors(t).some(err => err.field !== "name");
  const waves = t.endless ? `W${t.minWave}+` : `W${t.minWave}–${t.maxWave}`;
  const diffs = DIFFICULTY_OPTIONS.map(
    d => `<i class="${t.difficulties.includes(d) ? "on" : ""}">${CTR_DIFF_CREST[d]}</i>`,
  ).join("");
  const diffTip =
    t.difficulties.length > 0
      ? t.difficulties.map(d => d[0].toUpperCase() + d.slice(1)).join(", ")
      : "No difficulty selected";
  const hay = [t.name, cls, t.trainerClass, t.id, ...team.map(s => spByConst.get(s.species)?.name || s.species)]
    .join(" ")
    .toLowerCase();
  return `<button type="button" class="ctr-open${k === ctrSelected ? " on" : ""}${dirty ? " dirty" : ""}${gateBad ? " is-bad" : ""}" data-ctropen="${esc(k)}" data-ctrhay="${esc(hay)}" aria-pressed="${k === ctrSelected}">
    <span class="ctr-card-sheen" aria-hidden="true"></span>${k === ctrSelected ? '<span class="ctr-card-flag" aria-hidden="true">Editing</span>' : ""}
    <span class="ctr-card-sprite"${spriteFile ? ` data-ctrsprite="${esc(spriteFile)}"${spriteBase ? ` data-ctrsprite-base="${esc(spriteBase)}"` : ""}` : ""}></span>
    <span class="ctr-card-head"><span class="ctr-card-class">${esc(cls)}</span><span class="ctr-card-name"${t.name ? ` data-tip="${esc(t.name)}"` : ""}>${t.name ? esc(t.name) : '<span class="ctr-muted">Unnamed boss</span>'}</span><small>#${t.id}${dirty ? '<span class="bf-dirty-dot ctr-card-dirty" data-tip="Unsaved changes"></span>' : ""}</small></span>
    <span class="ctr-card-meta"><span class="ctr-card-waves" data-tip="${gateBad ? "This boss can never spawn: check its wave window and difficulties" : "Wave window"}">${waves}</span><span class="ctr-card-diffs" data-tip="${esc(diffTip)}">${diffs}</span></span>
    <span class="ctr-card-team">${slots}</span>
  </button>`;
}

/** Pick odds when a spawn window fires at this boss's first wave: its weight over the
 *  summed weight of every boss eligible at that wave on a shared difficulty. */
function ctrPickOdds(t) {
  const wave = Number(t.minWave) || 1;
  const diffs = new Set(t.difficulties);
  let total = 0;
  let n = 0;
  for (const o of Object.values(ctr.current)) {
    if (!o?.difficulties?.some(d => diffs.has(d)) || o.minWave > wave || (!o.endless && o.maxWave < wave)) {
      continue;
    }
    total += normalizeCtrWeight(o.weight);
    n++;
  }
  const own = normalizeCtrWeight(t.weight);
  return total > 0 ? { pct: Math.round((own / total) * 100), n, wave, own, total } : null;
}

/** Hide roster cards that don't match the rail filter (no re-render: keeps focus). */
function ctrApplyRailFilter(root = document) {
  const q = ctrRailQuery.trim().toLowerCase();
  const cards = root.querySelectorAll(".ctr-rail-list [data-ctropen]");
  let shown = 0;
  for (const card of cards) {
    const hit = !q || card.dataset.ctrhay.includes(q);
    card.hidden = !hit;
    shown += hit ? 1 : 0;
  }
  const count = root.querySelector(".ctr-rail-count");
  if (count) {
    count.textContent = q ? `${shown} of ${cards.length}` : `${cards.length} bosses`;
  }
  const empty = root.querySelector(".ctr-rail-empty");
  if (empty) {
    empty.hidden = shown > 0 || cards.length === 0;
    const title = empty.querySelector(".ctr-rail-empty-t");
    if (title) {
      title.textContent = `No boss matches “${ctrRailQuery.trim()}”`;
    }
  }
}

/** Expected spacing between custom bosses implied by the global density config. */
function ctrDensitySummary(cfg) {
  const chance = normalizeCtrWindowChance(cfg.windowChancePct);
  const size = normalizeCtrWindowSize(cfg.windowSize);
  if (chance === 0) {
    return "Custom bosses are switched off (0%).";
  }
  return `≈ 1 boss every ${Math.round(size / (chance / 100))} waves`;
}

function renderCustomTrainers(root) {
  if (
    !ctrSelected
    && !ctrAutoPicked
    && !window.__ct
    && typeof navigator !== "undefined"
    && !/jsdom/i.test(navigator.userAgent)
  ) {
    const firstKey = Object.keys(ctr.current).sort((a, b) => (ctr.current[a]?.id || 0) - (ctr.current[b]?.id || 0))[0];
    if (firstKey) {
      ctrSelected = firstKey;
      ctrAutoPicked = true;
    }
  }
  // The rail list and the editor stage are their own scrollers; keep both positions
  // across the full re-render every committed edit triggers. Switching to another
  // trainer starts its editor at the top and brings its roster card into view.
  const prevStage = root.querySelector(".ctr-stage");
  const sameTrainer = prevStage?.dataset.ctrkey === (ctrSelected || "");
  const railScroll = root.querySelector(".ctr-rail-list")?.scrollTop || 0;
  const stageScroll = sameTrainer ? prevStage.scrollTop : 0;
  if (!prevStage) {
    ctrPvSeen = { key: null, focus: -1 }; // fresh mount: the stadium plays its entrance again
  }
  const keys = Object.keys(ctr.current)
    .filter(k => ctr.current[k])
    .sort();
  const list = keys.map(ctrCardHtml).join("");
  let form = `<div class="bf-empty ctr-empty"><img src="./assets/frontier-crest.webp" alt="" width="72" height="72" /><p>Select a boss from the roster, or create a new one.</p></div>`;
  let panel = "";
  if (ctrSelected && ctr.current[ctrSelected]) {
    const t = ctr.current[ctrSelected];
    const dirty = !jsonEq(t, ctr.baseline[ctrSelected]);
    panel = ctrPreviewPanelHtml(t);
    const { warnings, notes, errors } = ctrWarnings(t);
    const errAt = new Set(errors.map(err => err.field));
    // Champagne "unsaved" mark on top-level fields that differ from the saved boss.
    const base = ctr.baseline[ctrSelected];
    const dirtyCls = key => (base && !jsonEq(t[key], base[key]) ? " is-dirty" : "");
    // One row per distinct warning, listing every difficulty it applies to.
    const grouped = new Map();
    for (const w of warnings) {
      const cut = w.indexOf(": ");
      const diff = w.slice(0, cut);
      const text = w.slice(cut + 2);
      grouped.set(text, [...(grouped.get(text) || []), diff[0].toUpperCase() + diff.slice(1)]);
    }
    const alerts = [
      ...[...grouped].map(
        ([text, diffs]) =>
          `<li class="ctr-alert is-warn"><span class="ctr-alert-k">${esc(diffs.join(" · "))}</span><span>${esc(text[0].toUpperCase() + text.slice(1))}</span></li>`,
      ),
      ...notes.map(
        n => `<li class="ctr-alert is-note"><span class="ctr-alert-k">Note</span><span>${esc(n)}</span></li>`,
      ),
    ].join("");
    const diffChips = DIFFICULTY_OPTIONS.map(
      d =>
        `<label class="ctr-diff-chip${t.difficulties.includes(d) ? " is-on" : ""}" data-diff-tone="${d}"><input type="checkbox" class="ctr-diff" data-diff="${d}"${t.difficulties.includes(d) ? " checked" : ""}${errAt.has("diffs") ? ' aria-invalid="true"' : ""} /><span class="ctr-diff-crest">${CTR_DIFF_CREST[d]}</span><span>${d[0].toUpperCase() + d.slice(1)}</span></label>`,
    ).join("");
    const battleSel = BATTLE_TYPE_OPTIONS.map(
      b =>
        `<option value="${b}"${t.battleType === b ? " selected" : ""}>${b === "triple" ? "Triple → Double" : b[0].toUpperCase() + b.slice(1)}</option>`,
    ).join("");
    const challSel = CHALLENGE_OPTIONS.map(
      c => `<option value="${c}"${t.challenge === c ? " selected" : ""}>${CHALLENGE_LABELS[c]}</option>`,
    ).join("");
    // Value dropdown: shown only for a value-bearing challenge (mono-type/gen/
    // color/...). "(any value)" leaves challengeValue unset (any value qualifies).
    const challValueSel = ctrChallengeIsParameterizable(t.challenge)
      ? `<label class="ctr-field ctr-challvalue-lbl"><span class="ctr-field-l" data-tip="Restrict this boss to one value of the chosen challenge (e.g. one mono-type). “Any value” matches every value of that challenge.">Value</span>
          <select id="ctr-challenge-value" class="bf-select">
            <option value=""${t.challengeValue == null ? " selected" : ""}>(any value)</option>
            ${CHALLENGE_VALUES[t.challenge]
              .map(
                o =>
                  `<option value="${o.value}"${t.challengeValue === o.value ? " selected" : ""}>${esc(o.label)}</option>`,
              )
              .join("")}
          </select>
        </label>`
      : "";
    // Named-preset picker (SEPARATE from the main dropdown). Picking one just SETS
    // the challenge kind + value. Placeholder-only when nothing is chosen.
    const challPresetSel =
      CHALLENGE_PRESETS.length > 0
        ? `<label class="ctr-field ctr-preset-lbl"><span class="ctr-field-l" data-tip="Named challenge runs from the achievement catalog (themed mono-type / mono-gen). Picking one sets Challenge + Value.">Named preset</span>
            <select id="ctr-challenge-preset" class="bf-select">
              <option value="">Apply a preset…</option>
              ${ctrPresetOptionsHtml()}
            </select>
          </label>`
        : "";
    const bgmSel = ctrBgmOptions(t.battleBgm || "");
    const spriteSel = TRAINER_SPRITES.map(
      sprite =>
        `<option value="${esc(sprite.key)}"${t.trainerSprite === sprite.key ? " selected" : ""}>${esc(sprite.label || prettify(sprite.key))}</option>`,
    ).join("");
    const currentTrainerClass = (t.trainerClass || "").trim().toUpperCase();
    const invalidTrainerClassOption =
      currentTrainerClass && !trainerClassByName.has(currentTrainerClass)
        ? `<option value="${esc(currentTrainerClass)}" selected disabled>INVALID: ${esc(currentTrainerClass)} — choose a runtime class</option>`
        : "";
    const trainerClassOptions = TRAINER_CLASSES.map(
      trainerClass =>
        `<option value="${esc(trainerClass.name)}"${currentTrainerClass === trainerClass.name ? " selected" : ""}>${esc(prettify(trainerClass.name))}</option>`,
    ).join("");
    const portraitFile = ctrCardSpriteFile(t);
    const portraitBase = ctrCardSpriteBase(t);
    const genderSeg = ctrGenderPickerHtml(t);
    const odds = ctrPickOdds(t);
    const scaleMax = Math.max(200, t.endless ? t.minWave : t.maxWave);
    const rulerLeft = ((Math.max(1, t.minWave) - 1) / scaleMax) * 100;
    const rulerRight = ((t.endless ? scaleMax : Math.min(scaleMax, t.maxWave)) / scaleMax) * 100;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => Math.max(1, Math.round(scaleMax * f)));
    const line = (id, label, value, placeholder, tip, key) => {
      const v = value || "";
      return `<label class="ctr-line"><span class="ctr-line-l" data-tip="${esc(tip)}">${label}</span><span class="ctr-line-n" data-ctrcount="${id}">${v.length}/200</span><textarea id="${id}" class="bf-input ctr-line-input${dirtyCls(key)}" maxlength="200" rows="1" placeholder="${esc(placeholder)}" spellcheck="true">${esc(v)}</textarea></label>`;
    };
    const gateAlerts = errors
      .filter(err => err.field !== "name")
      .map(
        err =>
          `<li class="ctr-alert is-error" role="alert"><span class="ctr-alert-k">Can't save</span><span>${esc(err.text)}</span></li>`,
      )
      .join("");
    const nameBad = errAt.has("name");
    form = `<div class="ctr-form${sameTrainer ? "" : " bf-stagger"}">
      <div class="ctr-config-h">
        <div class="ctr-config-title">
          <h2>Trainer Configuration</h2>
          <span class="ctr-config-sub"><span class="ctr-config-sub-t">${esc(prettify(t.trainerClass || "TRAINER"))} ${esc(t.name || "")}</span> <span class="ctr-num">#${t.id}</span>${dirty ? '<span class="bf-badge is-warn">Unsaved</span>' : ""}</span>
        </div>
        <div class="ctr-config-acts">
          <button type="button" id="ctr-clone" class="bf-btn is-sm" data-tip="Duplicate as a new boss (fresh id, name + “ (copy)”). The server assigns the real id on save.">⧉ Clone</button>
          <button type="button" id="ctr-delete" class="bf-btn is-sm is-danger" data-tip="Remove this boss on the next Save (a never-saved boss is dropped at once).">Delete</button>
        </div>
      </div>
      <div class="ctr-config-grid">
        <section class="ctr-sec ctr-sec-id" aria-labelledby="ctr-h-id">
          <div class="ctr-sec-h">${ctrIco("bal-curves", 22)}<h3 id="ctr-h-id">Identity &amp; Arena</h3></div>
          <div class="ctr-id-grid">
            <label class="ctr-field ctr-f-name"><span class="ctr-field-l">Trainer name<span class="ctr-line-n" data-ctrcount="ctr-name">${(t.name || "").length}/24</span></span><input type="text" id="ctr-name" class="bf-input${dirtyCls("name")}" maxlength="24" value="${esc(t.name || "")}" placeholder="Boss name" required${nameBad ? ' aria-invalid="true"' : ""} /></label>
            <div class="ctr-id-portrait" aria-hidden="true"><span class="ctr-portrait-frame"${portraitFile ? ` data-ctrsprite="${esc(portraitFile)}" data-ctrsprite-w="64" data-ctrsprite-h="72"${portraitBase ? ` data-ctrsprite-base="${esc(portraitBase)}"` : ""}` : ""}></span></div>
            <div class="ctr-field ctr-f-class"><label class="ctr-field-l" for="ctr-class">Battle class</label><span class="ctr-inline"><select id="ctr-class" class="bf-select${dirtyCls("trainerClass")}">${invalidTrainerClassOption}${trainerClassOptions}</select><button type="button" id="ctr-browse-class" class="bf-btn is-gold" data-tip="Browse every trainer class by sprite">Browse…</button></span></div>
            <div class="ctr-field ctr-f-gender"><span class="ctr-field-l">Sprite gender</span>${genderSeg || '<span class="ctr-seg-na" data-tip="This class ships a single sprite.">Single sprite</span>'}</div>
            <label class="ctr-field ctr-f-aura"><span class="ctr-field-l" data-tip="Aura drawn around this trainer's sprite in battle (Ghost Trainer FX). “No aura” is the plain sprite.">Sprite aura</span><select id="ctr-effect" class="bf-select${dirtyCls("trainerEffect")}">${ctrEffectOptions(t.trainerEffect || "")}</select></label>
            <label class="ctr-field ctr-f-id"><span class="ctr-field-l" data-tip="Provisional ids (70000+) are replaced by the server on first save.">ID</span><input type="text" id="ctr-id" class="bf-input is-num" value="${t.id}" readonly tabindex="-1" /></label>
            <label class="ctr-field ctr-f-art"><span class="ctr-field-l" data-tip="Optional uploaded appearance. Battle behaviour still comes from the battle class.">Uploaded art</span><select id="ctr-sprite" class="bf-select${dirtyCls("trainerSprite")}"><option value="">Class sprite</option>${spriteSel}</select></label>
            <label class="ctr-field ctr-f-btype"><span class="ctr-field-l" data-tip="Triple battles are pending #902 and currently run as doubles.">Battle type</span><select id="ctr-battletype" class="bf-select${dirtyCls("battleType")}">${battleSel}</select></label>
            <div class="ctr-field ctr-f-bgm">
              <div class="ctr-field-l ctr-bgm-l"><label for="ctr-bgm" data-tip="Plays for this boss's battle only (er-assets audio/bgm). “Class default theme” keeps the class music.">Battle music</label><span class="ctr-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span></div>
              <div class="ctr-bgm-row">
                <select id="ctr-bgm" class="bf-select${dirtyCls("battleBgm")}">${bgmSel}</select>
                <button type="button" id="ctr-bgm-play" class="bf-btn" aria-pressed="false">${CTR_ICO_PLAY}<span>Play</span></button>
                <button type="button" id="ctr-bgm-stop" class="bf-btn is-icon" aria-label="Stop preview" data-tip="Stop preview">■</button>
              </div>
            </div>
          </div>
        </section>
        <section class="ctr-sec ctr-sec-gates" aria-labelledby="ctr-h-gates">
          <div class="ctr-sec-h">${ctrIco("bal-depth", 22)}<h3 id="ctr-h-gates">Spawn Gates</h3>${ctrInfo("Spawning is capped globally by Spawn Density (left rail). When a window fires, one eligible boss that hasn't appeared this run is picked by weight, then appears once at a wave inside its window, sliding past boss / fixed / mystery waves.", "How bosses spawn")}</div>
          ${gateAlerts ? `<ul class="ctr-alerts">${gateAlerts}</ul>` : ""}
          <div class="ctr-ruler">
            <div class="ctr-ruler-h"><span class="ctr-tile-l">${ctrIco("skill-water", 18)}Appears</span><span class="ctr-ruler-range ctr-num${errAt.has("waves") ? " is-bad" : ""}">${t.endless ? `Wave ${t.minWave}+ · endless` : errAt.has("waves") ? `Never (${t.minWave}–${t.maxWave})` : `Waves ${t.minWave}–${t.maxWave}`}</span></div>
            <div class="ctr-ruler-track" aria-hidden="true"><span class="ctr-ruler-fill${t.endless ? " is-endless" : rulerRight - rulerLeft < 8 ? " is-tight" : ""}" style="left:clamp(0px, ${rulerLeft.toFixed(2)}%, calc(100% - 18px));width:max(18px, ${Math.max(0.8, rulerRight - rulerLeft).toFixed(2)}%)"></span></div>
            <div class="ctr-ruler-ticks" aria-hidden="true">${ticks.map(v => `<span>${v}</span>`).join("")}</div>
          </div>
          <div class="ctr-gate-tiles">
            <div class="ctr-tile ctr-tile-waves">
              <span class="ctr-tile-l">${ctrIco("skill-stat", 18)}Wave window</span>
              <span class="ctr-inline"><input type="number" id="ctr-minwave" class="bf-input is-num${dirtyCls("minWave")}" value="${t.minWave}" min="1" max="5000" aria-label="Min wave"${errAt.has("waves") ? ' aria-invalid="true"' : ""} /><span class="ctr-dash" aria-hidden="true">–</span><input type="number" id="ctr-maxwave" class="bf-input is-num${dirtyCls("maxWave")}" value="${t.endless ? "" : t.maxWave}" placeholder="∞" min="1" max="5000" aria-label="Max wave" ${t.endless ? "disabled" : ""}${errAt.has("waves") ? ' aria-invalid="true"' : ""} /></span>
              <label class="ctr-switch" data-tip="Endless: any floor at or past the min wave (max wave ignored)."><input type="checkbox" id="ctr-endless"${t.endless ? " checked" : ""} /><span class="ctr-switch-ui" aria-hidden="true"></span><span>Endless</span></label>
            </div>
            <div class="ctr-tile ctr-tile-weight">
              <span class="ctr-tile-l">${ctrIco("crest-cost-gem", 18)}Weight</span>
              <input type="number" id="ctr-weight" class="bf-input is-num${dirtyCls("weight")}" value="${normalizeCtrWeight(t.weight)}" min="1" step="1" aria-label="Weight" />
              <span class="ctr-tile-foot" data-tip="${odds ? esc(`When a window fires at wave ${odds.wave}: weight ${odds.own} of ${odds.total} across ${odds.n} eligible boss${odds.n === 1 ? "" : "es"} on the same difficulties. Default weight is 100.`) : "Pick a difficulty to see pick odds."}">${odds ? `≈ ${odds.pct}% pick at W${odds.wave}` : "No difficulty set"}</span>
            </div>
          </div>
          <div class="ctr-field ctr-f-diffs${errAt.has("diffs") ? " is-bad" : ""}"><span class="ctr-field-l">${ctrIco("bal-challenge", 16)}Difficulties</span><div class="ctr-diff-chips">${diffChips}</div></div>
          <div class="ctr-gate-grid">
            <label class="ctr-field"><span class="ctr-field-l" data-tip="Only spawn this boss in runs using this challenge.">Challenge</span><select id="ctr-challenge" class="bf-select${dirtyCls("challenge")}">${challSel}</select></label>
            ${challValueSel}
            ${challPresetSel}
          </div>
        </section>
      </div>
      <section class="ctr-sec ctr-sec-team" aria-labelledby="ctr-h-team">
        <div class="ctr-sec-h">${ctrIco("ball-poke", 22)}<h3 id="ctr-h-team">Team</h3><span class="ctr-team-n">${t.team.length}/6</span>${t.team.length < 6 ? '<button type="button" id="ctr-add-member" class="bf-btn is-sm">＋ Add Pokémon</button>' : ""}</div>
        ${alerts ? `<ul class="ctr-alerts">${alerts}</ul>` : ""}
        <div class="ctr-team-list">${t.team.map((m, i) => ctrMemberHtml(m, i)).join("")}</div>
      </section>
      <section class="ctr-sec ctr-sec-dialogue" aria-labelledby="ctr-h-dialogue">
        <div class="ctr-sec-h">${ctrIco("nav-suggestions", 22)}<h3 id="ctr-h-dialogue">Dialogue</h3>${ctrInfo("“Wins” and “Defeated” are from the trainer's point of view: the Defeated line plays when the player beats this boss; the Wins line plays when this boss beats the player. Up to 200 characters each; the preview shows the line you edit.", "Dialogue lines")}</div>
        <div class="ctr-dialogue">
          ${line("ctr-intro", "Intro", t.introDialogue, "Shown at battle start (optional)", "Shown when the battle starts. Players can hide these with the “Skip custom trainer intros” setting.", "introDialogue")}
          ${line("ctr-defeat", "Trainer WINS", t.defeatDialogue, "Taunt when this boss beats the player (optional)", "Said when this boss beats the player and the run ends.", "defeatDialogue")}
          ${line("ctr-victory", "Trainer is DEFEATED", t.victoryDialogue, "Line when the player beats this boss (optional)", "Said when the player wins the battle.", "victoryDialogue")}
        </div>
      </section>
    </div>`;
  }
  const cfg = ctrConfig.current;
  const cfgDirty = !jsonEq(ctrConfig.current, ctrConfig.baseline);
  root.innerHTML = `${pillarSubbarHtml("trainers")}
    <div class="ctr-workbench">
      <aside class="ctr-rail" aria-label="Custom Boss Trainers roster">
        <div class="ctr-rail-top">
          <button type="button" id="ctr-new" class="bf-btn is-gold is-lg bf-tactile ctr-new-btn">＋ New Boss Trainer</button>
          <fieldset class="ctr-density${cfgDirty ? " dirty" : ""}"><legend>${ctrIco("nav-trainers", 18)}Spawn Density${cfgDirty ? '<span class="bf-dirty-dot" data-tip="Unsaved change"></span>' : ""}</legend>
            <div class="ctr-density-row">
              <label class="ctr-field" data-tip="Chance (0–100%) that each spawn window fields a custom boss. 0% switches custom bosses off."><span class="ctr-field-l">Chance</span><span class="ctr-unit"><input type="number" id="ctr-density-chance" class="bf-input is-sm is-num" value="${normalizeCtrWindowChance(cfg.windowChancePct)}" min="0" max="100" step="1" /><i>%</i></span></label>
              <label class="ctr-field" data-tip="Waves per spawn window (1–100). At most one custom boss per window."><span class="ctr-field-l">Window</span><span class="ctr-unit"><input type="number" id="ctr-density-window" class="bf-input is-sm is-num" value="${normalizeCtrWindowSize(cfg.windowSize)}" min="1" max="100" step="1" /><i>waves</i></span></label>
            </div>
            <p class="ctr-density-sum">${esc(ctrDensitySummary(cfg))}</p>
          </fieldset>
          <div class="ctr-rail-h"><span class="bf-kicker">Roster</span><span class="ctr-rail-count">${keys.length} bosses</span></div>
          <input type="search" id="ctr-rail-filter" class="bf-input is-sm" placeholder="Filter by name, class or Pokémon" aria-label="Filter bosses" value="${esc(ctrRailQuery)}" autocomplete="off" spellcheck="false" />
        </div>
        <div class="ctr-rail-list${prevStage ? "" : " bf-stagger"}">${list || '<p class="ctr-muted ctr-rail-none">No custom bosses yet.</p>'}<div class="bf-empty ctr-rail-empty" hidden><img src="./assets/frontier-crest.webp" alt="" width="40" height="40" /><b class="ctr-rail-empty-t">No boss matches</b><span>Try a name, a class or a Pokémon.</span><button type="button" class="bf-btn is-sm" data-ctr-clear-filter>Clear filter</button></div></div>
      </aside>
      <div class="ctr-stage">
        <div class="ctr-layout${panel ? "" : " is-empty"}">
          <div class="ctr-layout-main">${form}</div>
          ${panel}
        </div>
      </div>
    </div>
    ${heldItemsDatalistHtml()}`;
  // The sprite preview reads the live CDN atlas, so paint it after the DOM exists.
  updateCtrSpritePreview();
  // Paint each card / portrait trainer sprite (lazy CDN atlas crop fitted to its
  // well). The per-url in-flight cache means many cards sharing a class fire ONE fetch.
  for (const el of root.querySelectorAll("[data-ctrsprite]")) {
    renderTrainerFrame(el.dataset.ctrsprite, el, {
      fitW: Number(el.dataset.ctrspriteW) || 44,
      fitH: Number(el.dataset.ctrspriteH) || 52,
      baseUrl: el.dataset.ctrspriteBase,
    });
  }
  paintCustomTrainerPokemonFrames(root);
  ctrApplyRailFilter(root);
  const railList = root.querySelector(".ctr-rail-list");
  if (railList) {
    railList.scrollTop = railScroll;
  }
  const stage = root.querySelector(".ctr-stage");
  if (stage) {
    stage.dataset.ctrkey = ctrSelected || "";
    stage.scrollTop = stageScroll;
  }
  // A newly opened / created boss card comes fully into view, clear of the list's fade edges
  // (top margin leaves room for its "Editing" tab); re-checked after the frame settles.
  const card = !sameTrainer && railList ? root.querySelector(".ctr-open.on") : null;
  if (card) {
    const reveal = () => {
      const l = railList.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      if (c.bottom > l.bottom - 16) {
        railList.scrollTop += c.bottom - l.bottom + 16;
      } else if (c.top < l.top + 24) {
        railList.scrollTop -= l.top + 24 - c.top;
      }
    };
    reveal();
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(reveal);
    }
  }
  ctrSyncBgmUi();
  ctrJustOpenedIdx = -1;
}

// ---- Custom Trainers: input + click handling -------------------------------
function ctrCur() {
  return ctrSelected ? ctr.current[ctrSelected] : null;
}

// Header Undo for custom bosses: snapshot the selected boss + density config before an
// edit (first keystroke of a typed edit, or the click/change itself); the entry is
// pushed once the handler has run, only when something actually changed.
let ctrUndoPending = null;
function ctrUndoSnap() {
  return ctrSelected
    ? {
        key: ctrSelected,
        was: JSON.stringify(ctr.current[ctrSelected] ?? null),
        cfg: JSON.stringify(ctrConfig.current),
      }
    : null;
}
function ctrQueueUndo() {
  const snap = ctrUndoPending ?? ctrUndoSnap();
  ctrUndoPending = null;
  if (!snap || snap.was === "null") {
    return;
  }
  queueMicrotask(() => {
    const now = ctr.current[snap.key];
    if (!now || (JSON.stringify(now) === snap.was && JSON.stringify(ctrConfig.current) === snap.cfg)) {
      return;
    }
    pushUndo("customtrainers", `${now.name || "Custom boss"} edit`, () => {
      ctr.current[snap.key] = JSON.parse(snap.was);
      ctrConfig.current = JSON.parse(snap.cfg);
      ctrSelected = snap.key;
      return false;
    });
  });
}

function onCustomTrainerInput(el) {
  ctrUndoPending ??= ctrUndoSnap();
  // Global spawn-density inputs live ABOVE the trainer list, so they must be
  // handled with NO trainer selected (before the ctrCur guard below).
  if (el.id === "ctr-density-chance" || el.id === "ctr-density-window") {
    if (el.id === "ctr-density-chance") {
      ctrConfig.current.windowChancePct = normalizeCtrWindowChance(Number(el.value));
    } else {
      ctrConfig.current.windowSize = normalizeCtrWindowSize(Number(el.value));
    }
    const sum = document.querySelector(".ctr-density-sum");
    if (sum) {
      sum.textContent = ctrDensitySummary(ctrConfig.current);
    }
    return true;
  }
  // Roster filter: hide non-matching cards in place (no re-render keeps focus).
  if (el.id === "ctr-rail-filter") {
    ctrRailQuery = el.value;
    ctrApplyRailFilter();
    return true;
  }
  const t = ctrCur();
  if (!t) {
    return false;
  }
  const idx = el.dataset.idx === undefined ? -1 : Number(el.dataset.idx);
  const m = idx >= 0 ? t.team[idx] : null;
  if (idx >= 0) {
    ctrFocusIdx = idx; // this member's preview shows in the right panel
  }
  if (el.id === "ctr-name") {
    t.name = el.value;
    el.setAttribute("aria-invalid", String(el.value.trim() === ""));
    const nameCount = document.querySelector('[data-ctrcount="ctr-name"]');
    if (nameCount) {
      nameCount.textContent = `${el.value.length}/24`;
    }
    // Mirror the new name on the roster card and the page subtitle without a re-render.
    const card = document.querySelector(".ctr-open.on .ctr-card-name");
    if (card) {
      card.textContent = el.value || "Unnamed boss";
    }
    const sub = document.querySelector(".ctr-config-sub-t");
    if (sub) {
      sub.textContent = `${prettify(t.trainerClass || "TRAINER")} ${el.value}`;
    }
    ctrRefreshPreviewLine();
  } else if (el.id === "ctr-intro" || el.id === "ctr-victory" || el.id === "ctr-defeat") {
    // Dialogue lines are single in-game lines: fold typed/pasted newlines to spaces.
    if (/\n/.test(el.value)) {
      el.value = el.value.replace(/\s*\n\s*/g, " ");
    }
    const field =
      el.id === "ctr-intro" ? "introDialogue" : el.id === "ctr-victory" ? "victoryDialogue" : "defeatDialogue";
    t[field] = el.value;
    const counter = document.querySelector(`[data-ctrcount="${el.id}"]`);
    if (counter) {
      counter.textContent = `${el.value.length}/200`;
    }
    // The preview's GBA box follows the line being written.
    ctrPvLine = el.id === "ctr-intro" ? "intro" : el.id === "ctr-victory" ? "victory" : "defeat";
    ctrRefreshPreviewLine();
  } else if (el.id === "ctr-class") {
    t.trainerClass = el.value.trim().toUpperCase();
    el.value = t.trainerClass;
    // Live preview without a full re-render (keeps the input cursor).
    updateCtrSpritePreview();
  } else if (el.id === "ctr-sprite") {
    t.trainerSprite = trainerSpriteByKey.has(el.value) ? el.value : "";
    render();
  } else if (el.id === "ctr-minwave") {
    t.minWave = Number(el.value) || 1;
  } else if (el.id === "ctr-maxwave") {
    t.maxWave = Number(el.value) || 1;
  } else if (el.id === "ctr-weight") {
    // Pick weight (integer >= 1); a blank/invalid entry normalizes back to 100.
    t.weight = normalizeCtrWeight(Number(el.value));
  } else if (el.classList.contains("ctr-slotchance") && m) {
    // Slot-fill chance (slots 2-6); clamp 1-100, blank/invalid -> 100.
    m.slotChance = normalizeCtrSlotChance(Number(el.value));
  } else if (el.classList.contains("ctr-var-weight") && m) {
    // Current possibility's weight (integer >= 1); odds refresh on blur (render).
    ctrEnsureSlot(m);
    m.variants[m.cur].weight = clampCtrWeight(Number(el.value));
  } else if (el.classList.contains("ctr-species") && m) {
    const selected = resolveSpeciesInput(el.value);
    m.species = selected?.const || el.value.trim().toUpperCase();
    if (selected) {
      m.formIndex = Number.isInteger(selected.formIndex) ? selected.formIndex : 0;
    }
    el.style.borderColor = m.species === "" || selected ? "" : ERR;
    openCtrSpeciesDrop(el);
  } else if (el.classList.contains("ctr-form") && m) {
    m.formIndex = Number(el.value) || 0;
    const speciesId = spByConst.get(m.species)?.id;
    const selected = ctrSpeciesEntryForIdentity(speciesId, m.formIndex);
    if (selected) {
      m.species = selected.const;
    }
  } else if (el.classList.contains("ctr-level") && m) {
    m.level = el.value === "" ? null : Number(el.value);
  } else if (el.classList.contains("ctr-move") && m) {
    // Normalize to the enum KEY on EVERY edit (regardless of the sanity toggle):
    // uppercase + spaces/punctuation -> "_", so a typed "ice beam" becomes
    // "ICE_BEAM" BEFORE the legality check (a two-word move was always flagged).
    const v = moveNameToEnumKey(el.value);
    el.value = v;
    m.moves[Number(el.dataset.slot)] = v;
    // A manual move edit flips the member's "Use set" dropdown back to (custom).
    ctrSetSel.set(idx, -1);
    // Red border for an unknown move name OR (enforcing) an illegal move. The
    // RLA/RLNA tokens are always valid (resolved to a legal move in-game). The
    // error line + dropdown refresh on blur (onCustomTrainerChange -> render).
    const bad = v !== "" && !ctrIsMoveToken(v) && (!MOVE_SET.has(v) || ctrMoveIllegal(m, v));
    el.style.borderColor = bad ? ERR : "";
  } else if (el.classList.contains("ctr-insanity-ability") && m?.insanity) {
    m.insanity.ability = el.value;
    el.style.borderColor = ctrAbilityInputBad(el.value) ? ERR : "";
  } else if (el.classList.contains("ctr-insanity-innate") && m?.insanity) {
    m.insanity.innates[Number(el.dataset.slot)] = el.value;
    el.style.borderColor = ctrAbilityInputBad(el.value) ? ERR : "";
  } else if (el.classList.contains("ctr-held-item") && m) {
    const h = m.heldItems[Number(el.dataset.heldidx)];
    if (h) {
      h.item = el.value.trim().toUpperCase();
      el.value = h.item;
    }
  } else if (el.classList.contains("ctr-held-count") && m) {
    const h = m.heldItems[Number(el.dataset.heldidx)];
    if (h) {
      h.count = Number(el.value) || 1;
    }
  } else if (el.classList.contains("ctr-vitamin-count") && m) {
    m.vitamins = ctrNormVitamins(m.vitamins);
    m.vitamins[el.dataset.stat] = el.value === "" ? 0 : clampCtrVitaminCount(el.value);
    // Live liquid level + total while typing (the commit re-render follows on change).
    el.closest(".ctr-vitamin")?.style.setProperty("--ctr-vit", (m.vitamins[el.dataset.stat] / 31).toFixed(3));
    const vitAside = el.closest(".ctr-vitamins")?.querySelector(".ctr-blk-aside");
    if (vitAside) {
      vitAside.textContent = `${CTR_VITAMIN_OPTIONS.reduce((sum, { key }) => sum + (Number(m.vitamins[key]) || 0), 0)} total`;
    }
  } else if (el.classList.contains("ctr-shiny-name") && m) {
    m.shiny = ctrNormShiny(m.shiny);
    m.shiny.name = el.value;
  } else if (el.classList.contains("ctr-fusion-species") && m?.fusion) {
    const selected = resolveSpeciesInput(el.value);
    m.fusion.species = selected?.const || el.value.trim().toUpperCase();
    if (selected) {
      m.fusion.formIndex = Number.isInteger(selected.formIndex) ? selected.formIndex : 0;
    }
    el.style.borderColor = m.fusion.species === "" || selected ? "" : ERR;
    openCtrSpeciesDrop(el);
  } else if (el.classList.contains("ctr-fusion-form") && m?.fusion) {
    m.fusion.formIndex = Number(el.value) || 0;
    const speciesId = spByConst.get(m.fusion.species)?.id;
    const selected = ctrSpeciesEntryForIdentity(speciesId, m.fusion.formIndex);
    if (selected) {
      m.fusion.species = selected.const;
    }
  } else {
    return false;
  }
  refreshChrome();
  return true;
}

function onCustomTrainerChange(el) {
  ctrQueueUndo();
  // Global spawn-density inputs (above the list) blur/normalize with no trainer.
  if (el.id === "ctr-density-chance") {
    ctrConfig.current.windowChancePct = normalizeCtrWindowChance(Number(el.value));
    render();
    return true;
  }
  if (el.id === "ctr-density-window") {
    ctrConfig.current.windowSize = normalizeCtrWindowSize(Number(el.value));
    render();
    return true;
  }
  const t = ctrCur();
  if (!t) {
    return false;
  }
  const idx = el.dataset.idx === undefined ? -1 : Number(el.dataset.idx);
  const m = idx >= 0 ? t.team[idx] : null;
  if (idx >= 0) {
    ctrFocusIdx = idx; // this member's preview shows in the right panel
  }
  if (el.id === "ctr-battletype") {
    t.battleType = el.value;
  } else if (el.id === "ctr-name" || el.id === "ctr-minwave" || el.id === "ctr-maxwave" || el.id === "ctr-weight") {
    // Blur: re-render so the roster card, pick odds and spawn-gate errors follow.
  } else if (el.id === "ctr-class") {
    // Blur: a class change can flip whether the gender picker applies, so re-render.
    t.trainerClass = el.value.trim().toUpperCase();
    render();
    return true;
  } else if (el.id === "ctr-sprite") {
    t.trainerSprite = trainerSpriteByKey.has(el.value) ? el.value : "";
    render();
    return true;
  } else if (el.classList.contains("ctr-gender-radio")) {
    // Re-render: the portrait, roster card and preview all show the chosen variant.
    t.gender = el.value === "f" ? "f" : "m";
    render();
    return true;
  } else if (el.id === "ctr-challenge") {
    t.challenge = el.value;
    // A challengeValue only applies to a value-bearing challenge; drop it when the
    // new kind can't carry one (or is "none"). Re-render so the value dropdown
    // appears/disappears for the new kind.
    if (!ctrChallengeIsParameterizable(t.challenge)) {
      t.challengeValue = null;
    }
    render();
    return true;
  } else if (el.id === "ctr-challenge-value") {
    // "(any value)" -> null (unset); otherwise the chosen numeric value.
    t.challengeValue = el.value === "" ? null : normalizeCtrChallengeValue(el.value);
    refreshChrome();
    return true;
  } else if (el.id === "ctr-challenge-preset") {
    // Named preset: SET the challenge kind + value (one gating mechanism). The
    // encoded value is "<challenge>:<value>". Placeholder ("") is a no-op. The
    // picker re-renders to a placeholder (the applied fields show below).
    if (el.value) {
      const [kind, val] = el.value.split(":");
      if (CHALLENGE_OPTIONS.includes(kind)) {
        t.challenge = kind;
        t.challengeValue = normalizeCtrChallengeValue(val);
      }
    }
    render();
    return true;
  } else if (el.id === "ctr-effect") {
    // Pick a trainer sprite effect (aura); re-render so the preview swatch updates.
    t.trainerEffect = normalizeCtrTrainerEffect(el.value);
    render();
    return true;
  } else if (el.id === "ctr-bgm") {
    // Picking a track stops any current preview (a new pick supersedes it).
    t.battleBgm = normalizeCtrBattleBgm(el.value);
    bgmStop();
    refreshChrome();
    return true;
  } else if (el.id === "ctr-endless") {
    t.endless = el.checked;
    render();
    return true;
  } else if (el.classList.contains("ctr-copy") && m) {
    // Copy the shown possibility into a slot / as a new possibility, then reset the
    // picker to its placeholder on re-render.
    if (el.value) {
      ctrCopyMember(t, idx, el.value);
    }
    render();
    return true;
  } else if (el.classList.contains("ctr-weighted") && m) {
    // Toggle a weighted slot. Turning OFF with >1 possibilities keeps ONLY the
    // currently-shown possibility (the others are dropped — the tooltip warns).
    ctrSyncCurrentVariant(m);
    if (el.checked) {
      m.weighted = true;
    } else {
      m.weighted = false;
      const keep = m.variants[m.cur];
      m.variants = [keep];
      m.cur = 0;
      ctrLoadVariant(m, 0);
    }
    ctrSetSel.set(idx, -1);
    render();
    return true;
  } else if (el.classList.contains("ctr-slotchance") && m) {
    // Blur: normalize + re-render (the border/label reflect the clamped value).
    m.slotChance = normalizeCtrSlotChance(Number(el.value));
    render();
    return true;
  } else if (el.classList.contains("ctr-var-weight") && m) {
    // Blur: normalize the weight + re-render so the pick-odds update.
    ctrEnsureSlot(m);
    m.variants[m.cur].weight = clampCtrWeight(Number(el.value));
    render();
    return true;
  } else if (el.classList.contains("ctr-set") && m) {
    // Apply an authored set: fill the 4 moves + abilitySlot, mark the dropdown.
    const si = Number(el.value);
    ctrSetSel.set(idx, si);
    const set = si >= 0 ? factorySetsFor(m.species)[si] : null;
    if (set) {
      m.moves = [...(set.moves || []), "", "", "", ""].slice(0, 4);
      m.abilitySlot = [0, 1, 2].includes(set.abilitySlot) ? set.abilitySlot : 0;
    }
    render();
    return true;
  } else if (el.classList.contains("ctr-shiny-sel") && m) {
    // Pick a shiny effect for one category; re-render so the swatch updates.
    m.shiny = ctrNormShiny(m.shiny);
    m.shiny[el.dataset.cat] = el.value;
    render();
    return true;
  } else if (el.classList.contains("ctr-sanity") && m) {
    m.sanityOff = el.checked;
    render();
    return true;
  } else if (el.classList.contains("ctr-insanity-on") && m) {
    m.insanity = el.checked ? ctrNormInsanity({}) : null;
    render();
    return true;
  } else if (
    (el.classList.contains("ctr-insanity-ability") || el.classList.contains("ctr-insanity-innate"))
    && m
    && m.insanity
  ) {
    // Canonicalize a valid case-insensitive entry to the catalog display name.
    const id = ctrAbilityId(el.value);
    if (id !== null) {
      const name = abilById.get(id)?.name || el.value.trim();
      if (el.classList.contains("ctr-insanity-ability")) {
        m.insanity.ability = name;
      } else {
        m.insanity.innates[Number(el.dataset.slot)] = name;
      }
    }
    render();
    return true;
  } else if ((el.classList.contains("ctr-move") || el.classList.contains("ctr-held-item")) && m) {
    // Blur after a manual move edit: re-render so the error line + set dropdown
    // reflect the change (the live red border already updated on input).
    render();
    return true;
  } else if (el.classList.contains("ctr-vitamin-count") && m) {
    m.vitamins = ctrNormVitamins(m.vitamins);
    render();
    return true;
  } else if (el.classList.contains("ctr-diff")) {
    const set = new Set(t.difficulties);
    if (el.checked) {
      set.add(el.dataset.diff);
    } else {
      set.delete(el.dataset.diff);
    }
    t.difficulties = DIFFICULTY_OPTIONS.filter(d => set.has(d));
    render();
    return true;
  } else if ((el.classList.contains("ctr-species") || el.classList.contains("ctr-fusion-species")) && m) {
    // Species changed (pick/blur): the authored-set list + legal pool differ, so
    // reset this member's set selection to (custom) and re-render (also refreshes
    // the ability-slot labels for the new species).
    if (el.classList.contains("ctr-species")) {
      ctrSetSel.set(idx, -1);
    }
    render();
    return true;
  } else if (el.classList.contains("ctr-abil") && m) {
    m.abilitySlot = Number(el.value);
    // A manual ability pick flips the "Use set" dropdown back to (custom).
    ctrSetSel.set(idx, -1);
  } else if (el.classList.contains("ctr-fusion-abil") && m?.fusion) {
    m.fusion.abilitySlot = Number(el.value);
  } else if (el.classList.contains("ctr-scale") && m) {
    m.level = el.checked ? null : 50;
    render();
    return true;
  } else if (el.classList.contains("ctr-fusion-on") && m) {
    m.fusion = el.checked ? { species: "", formIndex: 0, abilitySlot: 0 } : null;
    render();
    return true;
  } else {
    return false;
  }
  render();
  return true;
}

/** Reset the per-member transient UI state (collapse + set selection + panel focus
 *  + the preview's dialogue tab). */
function ctrResetMemberUiState() {
  ctrOpenMembers.clear();
  ctrSetSel.clear();
  ctrFocusIdx = 0;
  ctrPvLine = "intro";
}

function selectCtrSpeciesOption(option) {
  const t = ctrCur();
  const idx = Number(option.dataset.idx);
  const member = t?.team[idx];
  const species = spByConst.get(option.dataset.species);
  if (!member || !species) {
    return false;
  }
  const formIndex = Number.isInteger(species.formIndex) ? species.formIndex : 0;
  if (option.dataset.fusion === "1") {
    if (!member.fusion) {
      return false;
    }
    member.fusion.species = species.const;
    member.fusion.formIndex = formIndex;
  } else {
    member.species = species.const;
    member.formIndex = formIndex;
    ctrSetSel.set(idx, -1);
  }
  ctrFocusIdx = idx;
  render();
  return true;
}

function onCustomTrainerSpeciesPointerDown(e) {
  const option = e.target.closest?.(".ctr-species-opt");
  if (!option) {
    return false;
  }
  e.preventDefault?.();
  return selectCtrSpeciesOption(option);
}

function onCustomTrainerSpeciesKeyDown(e) {
  const input = e.target;
  if (!input.classList?.contains("ctr-species") && !input.classList?.contains("ctr-fusion-species")) {
    return false;
  }
  const drop = input.parentElement?.querySelector(".ctr-species-drop.open");
  if (e.key === "Escape") {
    closeCtrSpeciesDrops();
    return true;
  }
  if ((e.key === "Enter" || e.key === "ArrowDown") && drop) {
    const first = drop.querySelector(".ctr-species-opt");
    if (first) {
      e.preventDefault();
      return selectCtrSpeciesOption(first);
    }
  }
  return false;
}

function onCustomTrainerClick(e) {
  ctrQueueUndo();
  const open = e.target.closest("[data-ctropen]");
  if (open) {
    ctrSelected = open.dataset.ctropen;
    ctrResetMemberUiState();
    bgmStop();
    render();
    return true;
  }
  if (e.target.closest("[data-ctr-clear-filter]")) {
    ctrRailQuery = "";
    const input = document.getElementById("ctr-rail-filter");
    if (input) {
      input.value = "";
      input.focus();
    }
    ctrApplyRailFilter();
    return true;
  }
  if (e.target.closest("#ctr-new")) {
    const t = blankCtrTrainer();
    t.name = "New Boss";
    let key = `TRAINER_${t.id}`;
    while (ctr.current[key]) {
      key += "_2";
    }
    ctr.current[key] = t;
    ctrSelected = key;
    ctrResetMemberUiState();
    ctrOpenMembers.add(0); // the fresh member starts expanded
    bgmStop();
    render();
    // Name first: the default is pre-selected so typing replaces it.
    const nameEl = document.getElementById("ctr-name");
    nameEl?.focus();
    nameEl?.select();
    return true;
  }
  if (e.target.closest("#ctr-clone")) {
    // Clone the SELECTED trainer as a NEW trainer: deep-copy its whole content,
    // mint a fresh provisional id/key (like #ctr-new) and suffix the name " (copy)".
    // The server assigns the real id/key on save (the round-7/9 re-key machinery),
    // so a clone is just a new-trainer entry carrying the copied content.
    const src = ctrSelected ? ctr.current[ctrSelected] : null;
    if (src) {
      const clone = JSON.parse(JSON.stringify(src)); // deep copy (plain edit data)
      clone.id = blankCtrTrainer().id; // next free provisional id in 70000-79999
      const suffix = " (copy)";
      const base = (src.name || "").trim();
      clone.name = (base + suffix).length <= 24 ? base + suffix : base.slice(0, 24 - suffix.length) + suffix;
      let key = `TRAINER_${clone.id}`;
      while (ctr.current[key]) {
        key += "_2";
      }
      ctr.current[key] = clone;
      ctrSelected = key;
      ctrResetMemberUiState();
      bgmStop();
      render();
    }
    return true;
  }
  const t = ctrCur();
  if (!t) {
    return false;
  }
  // Preview dialogue tabs (Intro / Wins / Defeated): swap the GBA box line in place.
  const pvLine = e.target.closest("[data-ctrpvline]");
  if (pvLine) {
    ctrPvLine = pvLine.dataset.ctrpvline;
    ctrRefreshPreviewLine();
    return true;
  }
  // Preview party tray: focus that slot in the stadium.
  const pvFocus = e.target.closest("[data-ctrfocus]");
  if (pvFocus) {
    ctrFocusIdx = Number(pvFocus.dataset.ctrfocus);
    render();
    return true;
  }
  // Collapse/expand a team member (task #9). Ignore clicks on the delete button.
  const memSum = e.target.closest(".ctr-mem-sum");
  if (memSum) {
    const mi = Number(memSum.dataset.idx);
    ctrFocusIdx = mi; // focus this member's preview in the right panel
    if (ctrOpenMembers.has(mi)) {
      ctrOpenMembers.delete(mi);
    } else {
      ctrOpenMembers.add(mi);
      ctrJustOpenedIdx = mi;
    }
    render();
    return true;
  }
  if (e.target.closest("#ctr-browse-class")) {
    openTrainerClassModal();
    return true;
  }
  if (e.target.closest("#ctr-bgm-play")) {
    const sel = document.getElementById("ctr-bgm");
    bgmPlay(sel ? sel.value : t.battleBgm);
    return true;
  }
  if (e.target.closest("#ctr-bgm-stop")) {
    bgmStop();
    return true;
  }
  if (e.target.closest("#ctr-add-member")) {
    if (t.team.length < 6) {
      t.team.push(blankCtrMember());
      ctrOpenMembers.add(t.team.length - 1); // new member starts expanded
      ctrFocusIdx = t.team.length - 1; // focus the new member in the preview panel
    }
    render();
    return true;
  }
  const memDel = e.target.closest(".ctr-mem-del");
  if (memDel) {
    if (t.team.length > 1) {
      t.team.splice(Number(memDel.dataset.idx), 1);
      // Team indices shifted; drop the (now-stale) per-index UI state.
      ctrResetMemberUiState();
    }
    render();
    return true;
  }
  // Weighted-slot possibility stepper (◂ ▸): CYCLE the shown possibility (never
  // creates one — N stays fixed). Sync the live fields into the current
  // possibility first, then load the target possibility onto the form.
  const varStep = e.target.closest(".ctr-var-prev, .ctr-var-next");
  if (varStep) {
    const mi = Number(varStep.dataset.idx);
    const m = t.team[mi];
    if (m) {
      ctrSyncCurrentVariant(m);
      const n = m.variants.length;
      const delta = varStep.classList.contains("ctr-var-next") ? 1 : -1;
      ctrLoadVariant(m, (m.cur + delta + n) % n);
      ctrSetSel.set(mi, -1);
    }
    render();
    return true;
  }
  // + possibility: sync current, append a fresh blank possibility (weight 1),
  // switch to it. Explicit — cycling past the end never creates one.
  const varAdd = e.target.closest(".ctr-var-add");
  if (varAdd) {
    const mi = Number(varAdd.dataset.idx);
    const m = t.team[mi];
    if (m) {
      ctrSyncCurrentVariant(m);
      m.weighted = true;
      m.variants.push({ ...blankCtrMemberFields(), weight: 1 });
      ctrLoadVariant(m, m.variants.length - 1);
      ctrSetSel.set(mi, -1);
    }
    render();
    return true;
  }
  // ✕ possibility: drop the current possibility (N >= 1 always kept), show the
  // previous one. At N==1 the button isn't rendered.
  const varDel = e.target.closest(".ctr-var-del");
  if (varDel) {
    const mi = Number(varDel.dataset.idx);
    const m = t.team[mi];
    if (m && m.variants.length > 1) {
      m.variants.splice(m.cur, 1);
      ctrLoadVariant(m, Math.max(0, m.cur - 1));
      ctrSetSel.set(mi, -1);
    }
    render();
    return true;
  }
  const heldAdd = e.target.closest(".ctr-held-add");
  if (heldAdd) {
    t.team[Number(heldAdd.dataset.idx)].heldItems.push({ item: "", count: 1 });
    render();
    return true;
  }
  const heldDel = e.target.closest(".ctr-held-del");
  if (heldDel) {
    t.team[Number(heldDel.dataset.idx)].heldItems.splice(Number(heldDel.dataset.heldidx), 1);
    render();
    return true;
  }
  if (e.target.closest("#ctr-delete")) {
    // A trainer that exists in the live file is marked for deletion (delta
    // sends null); a never-saved trainer is just dropped locally.
    if (ctr.baseline[ctrSelected] === undefined) {
      delete ctr.current[ctrSelected];
    } else {
      ctr.current[ctrSelected] = null;
    }
    ctrSelected = null;
    render();
    return true;
  }
  return false;
}

const ASSET_LICENSES = {
  original: { label: "Original", tone: "is-ok" },
  cc0: { label: "CC0", tone: "is-ok" },
  "cc-by": { label: "CC BY", tone: "is-ok" },
  permission: { label: "Permission", tone: "is-info" },
  "youtube-standard": { label: "YouTube std", tone: "is-warn" },
};

/** License badge; unrecorded licenses render nothing (the catalog footer states the gap once). */
function assetLicenseBadge(value) {
  const license = ASSET_LICENSES[value];
  return license ? `<span class="bf-badge ${license.tone} license ${esc(value)}">${license.label}</span>` : "";
}

function trainerSpriteFiles(sprite) {
  const key = sprite.spriteKey || sprite.key;
  return sprite.genders ? [`${key}_m`, `${key}_f`] : [key];
}

function upsertTrainerSprite(entry, assetsCommit) {
  if (!entry || !/^[a-z0-9_]{2,64}$/.test(entry.key || "")) {
    return;
  }
  const sprite = {
    ...entry,
    spriteKey: entry.spriteKey || entry.key,
    ...(assetsCommit
      ? { assetBase: `https://cdn.jsdelivr.net/gh/Heraklines/er-assets@${assetsCommit}/images/trainer` }
      : {}),
  };
  const existing = TRAINER_SPRITES.findIndex(value => value.key === sprite.key);
  if (existing >= 0) {
    TRAINER_SPRITES.splice(existing, 1, sprite);
  } else {
    TRAINER_SPRITES.push(sprite);
  }
  TRAINER_SPRITES.sort((a, b) => String(a.label || a.key).localeCompare(String(b.label || b.key)));
  trainerSpriteByKey.set(sprite.key, sprite);
}

function trainerSpriteCatalogHtml(sprite) {
  const files = trainerSpriteFiles(sprite);
  const previews = files
    .map(
      file =>
        `<span class="asset-sprite-thumb" data-asset-sprite-preview="${esc(file)}"${sprite.assetBase ? ` data-asset-sprite-base="${esc(sprite.assetBase)}"` : ""}></span>`,
    )
    .join("");
  const label = String(sprite.label || sprite.key).replace(/_/g, " ");
  const meta = [sprite.kind, ...(sprite.tags || [])].filter(Boolean).join(" · ");
  const firstKey = Object.keys(ctr.current).find(key => ctr.current[key]);
  const trainer = ctrCur() || (firstKey ? ctr.current[firstKey] : null);
  const useTip = trainer
    ? `Set as the uploaded art of ${trainer.name || "the selected trainer"}${ctrCur() ? "" : " (no trainer open — first on the roster)"} and open Custom Trainers`
    : "No custom trainer exists yet — create one in Custom Trainers first";
  return `<div class="asset-track asset-sprite-track${files.length > 1 ? " is-pair" : ""}">
    <div class="asset-sprite-thumbs">${previews}</div>
    <div class="ops-art-info">
      <span class="ops-art-line"><strong class="ops-art-name">${esc(label)}</strong>${assetLicenseBadge(sprite.license)}${files.length > 1 ? '<span class="bf-badge">M/F</span>' : ""}</span>
      ${meta ? `<small class="ops-art-meta" data-tip="${esc(meta)}">${esc(meta)}</small>` : ""}
      ${sprite.author ? `<small class="ops-art-meta">Artist: ${esc(sprite.author)}</small>` : ""}
    </div>
    <button type="button" class="bf-btn is-sm ops-use" data-asset-sprite="${esc(sprite.key)}" data-tip="${esc(useTip)}">Use<svg class="sug-arrow-ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h9.5M8.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  </div>`;
}

function paintTrainerSpriteCatalog(root) {
  for (const el of root.querySelectorAll("[data-asset-sprite-preview]")) {
    el.classList.add("is-pending");
    el.closest(".asset-sprite-thumbs")?.classList.add("is-loading");
    renderTrainerFrame(el.dataset.assetSpritePreview, el, {
      targetH: 48,
      baseUrl: el.dataset.assetSpriteBase,
    });
    assetsRevealSpriteThumb(el);
  }
}

/** The thumb well shimmers until the sheet has decoded, then the art fades in; a missing atlas shows the emblem. */
function assetsRevealSpriteThumb(el) {
  const box = el.closest(".asset-sprite-thumbs");
  const finish = missing => {
    el.classList.remove("is-pending");
    if (missing) {
      el.classList.add("is-missing");
      el.textContent = "";
      el.style.backgroundImage = "";
    }
    if (box && !box.querySelector(".asset-sprite-thumb.is-pending")) {
      box.classList.remove("is-loading");
    }
  };
  const settle = () => {
    if (el.classList.contains("is-missing")) {
      finish(true);
      return true;
    }
    const src = /url\("(.+)"\)/.exec(el.style.backgroundImage || "")?.[1];
    if (!src) {
      return false;
    }
    const img = new Image();
    img.onload = () => finish(false);
    img.onerror = () => finish(true);
    img.src = src;
    return true;
  };
  if (!settle()) {
    const watch = new MutationObserver(() => settle() && watch.disconnect());
    watch.observe(el, { attributes: true, attributeFilter: ["style", "class"] });
  }
}

// ---- Assets view state + markup helpers ------------------------------------
let assetsBgmFilter = "all"; // all | battle | other
let assetsBgmQuery = "";
let assetsBgmLoadingKey = "";

const ASSET_ICON_PLAY =
  '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z" fill="currentColor"/></svg>';
const ASSET_ICON_STOP =
  '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor"/></svg>';
const ASSET_ICON_REFRESH =
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M13.2 6.4A5.4 5.4 0 0 0 3.1 5.2M2.8 9.6a5.4 5.4 0 0 0 10.1 1.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M2.6 2.4v3.2h3.2M13.4 13.6v-3.2h-3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ASSET_ICON_SEARCH =
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m10.5 10.5 3.2 3.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const ASSET_ICON_LINK =
  '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M9 3h4v4M13 3 7.5 8.5M11 9.5V13H3V5h3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function assetsCheck(id, label, checked = false, tip = "") {
  return `<label class="ops-check"${tip ? ` data-tip="${esc(tip)}"` : ""}><input type="checkbox" id="${id}"${checked ? " checked" : ""} /><span>${label}</span></label>`;
}

function assetsField(label, control, extraClass = "") {
  return `<label class="ops-field${extraClass ? ` ${extraClass}` : ""}"><span class="ops-label">${label}</span>${control}</label>`;
}

function assetsLicenseOptions(order) {
  const labels = { original: "Original", permission: "Permission", cc0: "CC0", "cc-by": "CC BY", unknown: "Unknown" };
  return order.map(value => `<option value="${value}">${labels[value]}</option>`).join("");
}

function assetsTrackRowHtml(track) {
  const title = track.title || prettify(track.key);
  const detail = [track.artist, track.splitMethod === "whole" && track.needsManualSplit ? "manual split needed" : ""]
    .filter(Boolean)
    .join(" · ");
  const hay = `${title} ${track.key} ${track.artist || ""}`.toLowerCase();
  return `<div class="asset-track ops-track" role="listitem" data-asset-track="${esc(track.key)}" data-asset-kind="${track.battle ? "battle" : "other"}" data-hay="${esc(hay)}">
    <button type="button" class="ops-play" data-asset-bgm="${esc(track.key)}" aria-pressed="false" aria-label="Play ${esc(title)}">
      <span class="ops-play-icon is-play">${ASSET_ICON_PLAY}</span><span class="ops-play-icon is-stop">${ASSET_ICON_STOP}</span>
    </button>
    <span class="ops-track-main">
      <strong class="ops-track-title">${esc(title)}</strong>
      ${detail ? `<small class="ops-track-detail">${esc(detail)}</small>` : ""}
      <span class="ops-track-play" aria-hidden="true"><span class="ops-track-prog"><i></i></span><small class="ops-track-time"></small></span>
    </span>
    <span class="ops-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
    <code class="ops-track-key">${esc(track.key)}</code>
    <span class="ops-track-tags">${assetLicenseBadge(track.license) || '<span class="bf-badge is-warn license unknown" data-tip="No license recorded for this track yet">Unknown</span>'}${track.sourceUrl ? `<a class="ops-track-src" href="${esc(track.sourceUrl)}" target="_blank" rel="noreferrer" data-tip="Source and attribution">${ASSET_ICON_LINK}</a>` : ""}</span>
  </div>`;
}

function assetsCatalogFootHtml() {
  const unlicensed = BGM_LIST.filter(track => !ASSET_LICENSES[track.license]).length;
  return unlicensed
    ? `${unlicensed} of ${BGM_LIST.length} tracks have no license recorded`
    : `${BGM_LIST.length} tracks, all licensed`;
}

/** Show/hide catalog rows for the kind chip + search box without re-rendering the view. */
function assetsApplyBgmFilter(root = document) {
  const needle = assetsBgmQuery.trim().toLowerCase();
  let shown = 0;
  for (const row of root.querySelectorAll("[data-asset-track]")) {
    const visible =
      (assetsBgmFilter === "all" || row.dataset.assetKind === assetsBgmFilter)
      && (!needle || row.dataset.hay.includes(needle));
    row.hidden = !visible;
    shown += visible ? 1 : 0;
  }
  for (const chip of root.querySelectorAll("[data-asset-bgm-filter]")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.assetBgmFilter === assetsBgmFilter));
  }
  const empty = root.querySelector("#asset-bgm-empty");
  if (empty) {
    empty.hidden = shown > 0 || BGM_LIST.length === 0;
    // Same anatomy as the Balance empty view: emblem, title, hint, and the one action that clears it.
    empty.innerHTML = `<img src="./assets/ui/nav-assets.webp" alt="" width="40" height="40" /><strong class="ops-empty-title">${needle ? `No tracks match “${esc(assetsBgmQuery.trim())}”` : "No tracks in this group"}</strong><span class="ops-empty-hint">${needle ? "Search covers track names and keys." : `${BGM_LIST.length} tracks live in the other groups.`}</span><button type="button" class="bf-btn is-sm" data-asset-bgm-reset>${needle ? "Clear search" : "Show all tracks"}</button>`;
  }
}

/** Mirror the shared preview <audio> onto the catalog rows (loading / playing / idle). */
function assetsSyncBgm() {
  const playing = bgmPreviewKey && bgmPreviewAudio && !bgmPreviewAudio.paused ? bgmPreviewKey : "";
  for (const row of document.querySelectorAll("[data-asset-track]")) {
    const key = row.dataset.assetTrack;
    const on = key === playing;
    row.classList.toggle("is-playing", on);
    row.classList.toggle("is-loading", !on && key === assetsBgmLoadingKey);
    const button = row.querySelector("[data-asset-bgm]");
    const title = row.querySelector(".ops-track-title")?.textContent || key;
    button?.setAttribute("aria-pressed", String(on));
    button?.setAttribute("aria-label", `${on ? "Stop" : "Play"} ${title}`);
    const time = row.querySelector(".ops-track-time");
    if (on && time) {
      const mmss = s =>
        Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "–:––";
      const { currentTime, duration } = bgmPreviewAudio;
      time.textContent = `${mmss(currentTime)} / ${mmss(duration)}`;
      row.style.setProperty("--prog", `${duration ? Math.min(100, (currentTime / duration) * 100) : 0}%`);
    } else if (time) {
      time.textContent = "";
      row.style.removeProperty("--prog");
    }
  }
}

function assetsBindBgmAudio() {
  if (!bgmPreviewAudio || bgmPreviewAudio.dataset.opsBound) {
    return;
  }
  bgmPreviewAudio.dataset.opsBound = "1";
  for (const type of ["playing", "pause", "ended", "error", "emptied", "timeupdate"]) {
    bgmPreviewAudio.addEventListener(type, () => {
      if (type !== "emptied" && type !== "timeupdate") {
        assetsBgmLoadingKey = "";
      }
      assetsSyncBgm();
    });
  }
}

/** Primary upload/import buttons stay disabled (tip names what's missing) until their inputs and rights box are set. */
function assetsSyncActions(root) {
  const val = sel => (root.querySelector(sel)?.value || "").trim();
  const checked = sel => Boolean(root.querySelector(sel)?.checked);
  const files = sel => (root.querySelector(sel)?.files?.length || 0) > 0;
  const pair = checked("#asset-sprite-gendered");
  const rules = [
    [
      "#asset-import",
      [
        [!val("#asset-media-urls"), "Paste a YouTube video or playlist URL"],
        [!checked("#asset-media-rights"), "Tick the rights confirmation"],
      ],
    ],
    [
      "#asset-upload-media",
      [
        [!files("#asset-media-file"), "Choose an audio or video file"],
        [!checked("#asset-upload-rights"), "Tick the rights confirmation"],
      ],
    ],
    [
      "#asset-upload-sprite",
      [
        [
          pair ? !files("#asset-file-m") || !files("#asset-file-f") : !files("#asset-file-single"),
          pair ? "Choose both the male and female sprite" : "Choose a sprite file",
        ],
        [!val("#asset-sprite-key"), "Enter a key"],
        [!checked("#asset-sprite-rights"), "Tick the rights confirmation"],
      ],
    ],
  ];
  for (const [sel, checks] of rules) {
    const button = root.querySelector(sel);
    if (!button || button.classList.contains("is-busy")) {
      continue;
    }
    const missing = checks.filter(([bad]) => bad).map(([, why]) => why);
    button.disabled = missing.length > 0;
    if (missing.length > 0) {
      button.dataset.tip = `${missing.join(" · ")} first`;
    } else {
      delete button.dataset.tip;
    }
  }
}

function renderAssets(root) {
  const battleCount = BGM_LIST.filter(track => track.battle).length;
  const filterChip = (value, label, count) =>
    `<button type="button" class="bf-chip" data-asset-bgm-filter="${value}" aria-pressed="${assetsBgmFilter === value}">${label}<span class="bf-chip-n">${count}</span></button>`;
  const pairCount = TRAINER_SPRITES.filter(sprite => sprite.genders).length;
  root.innerHTML = `${pillarSubbarHtml("assets", { meta: `${BGM_LIST.length} tracks · ${TRAINER_SPRITES.length} sprites` })}<div class="ops-assets asset-grid">
    <section class="ops-col" aria-labelledby="ops-music-title">
      <div class="ops-card ops-importer">
        <div class="ops-card-head">
          <img src="./assets/ui/nav-assets.webp" alt="" width="24" height="24" class="ops-card-ico" />
          <h2 class="bf-title" id="ops-music-title">Battle Music Importer</h2>
          <div class="ops-seg asset-source-tabs" role="tablist" aria-label="Music source">
            <button type="button" class="active" role="tab" aria-selected="true" data-media-source="youtube">YouTube</button>
            <button type="button" role="tab" aria-selected="false" data-media-source="upload">Upload file</button>
          </div>
        </div>
        <div class="asset-source-pane ops-pane" data-media-pane="youtube">
          ${assetsField("YouTube videos or playlists", '<textarea id="asset-media-urls" class="bf-input" rows="2" spellcheck="false" placeholder="https://www.youtube.com/watch?v=…&#10;https://www.youtube.com/playlist?list=…"></textarea>', "is-wide")}
          <div class="ops-grid2">
            ${assetsField("Key prefix", '<input id="asset-media-prefix" class="bf-input" value="battle_custom" maxlength="40" spellcheck="false" />')}
            ${assetsField("Staff name", '<input id="asset-media-author" class="bf-input" maxlength="40" placeholder="Credited on the import job" />')}
          </div>
          <div class="ops-checks is-inline">
            ${assetsCheck("asset-split", "Split chapters", true, "Split videos into separate tracks using chapters and timestamps in the description.")}
            ${assetsCheck("asset-require-cc", "Require Creative Commons", false, "Skip any video that is not published under a Creative Commons license.")}
            ${assetsCheck("asset-deploy", "Deploy staging", true, "Deploy the staging build when the import job finishes.")}
          </div>
          <div class="ops-actions is-consent">
            ${assetsCheck("asset-media-rights", "I confirm we may use and store this audio.")}
            <button type="button" id="asset-import" class="bf-btn is-gold">Queue import</button>
          </div>
        </div>
        <div class="asset-source-pane ops-pane" data-media-pane="upload" hidden>
          <div class="ops-file asset-upload-box">
            <label class="bf-btn is-sm ops-file-btn" for="asset-media-file">Choose file</label>
            <input id="asset-media-file" class="ops-file-input" type="file" accept="audio/*,video/*,.mp3,.mp4,.m4a,.aac,.ogg,.oga,.opus,.wav,.flac,.webm,.mov,.mkv,.avi,.mpeg,.mpg,.ts,.wma,.aiff,.aif,.caf,.3gp" />
            <span id="asset-media-file-name" class="asset-upload-file">No file selected</span>
            <span class="ops-file-hint">Audio or video · converted to MP3</span>
          </div>
          <div class="ops-grid2">
            ${assetsField("Title", '<input id="asset-upload-title" class="bf-input" maxlength="160" />')}
            ${assetsField("Artist", '<input id="asset-upload-artist" class="bf-input" maxlength="120" />')}
            ${assetsField("License", `<select id="asset-upload-license" class="bf-select">${assetsLicenseOptions(["original", "permission", "cc0", "cc-by", "unknown"])}</select>`)}
            ${assetsField("Source URL", '<input id="asset-upload-source" class="bf-input" type="url" maxlength="500" placeholder="Required for CC BY" />')}
            ${assetsField("Attribution", '<input id="asset-upload-attribution" class="bf-input" maxlength="500" placeholder="Required for CC BY" />', "is-wide")}
            ${assetsField("Key prefix", '<input id="asset-upload-prefix" class="bf-input" value="battle_custom" maxlength="40" spellcheck="false" />')}
            ${assetsField("Staff name", '<input id="asset-upload-author" class="bf-input" maxlength="40" placeholder="Credited on the import job" />')}
          </div>
          <div class="ops-checks">
            ${assetsCheck("asset-upload-rights", "I confirm we may use and store this audio.")}
            ${assetsCheck("asset-upload-deploy", "Deploy staging", true, "Deploy the staging build when the conversion finishes.")}
          </div>
          <div class="ops-actions">
            <button type="button" id="asset-upload-media" class="bf-btn is-gold">Upload and convert</button>
            <div class="ops-progress asset-upload-progress">
              <progress id="asset-upload-progress" max="100" value="0"></progress>
              <small id="asset-upload-progress-label">Ready</small>
            </div>
          </div>
        </div>
        <div class="ops-jobs">
          <div class="ops-jobs-head">
            <span class="bf-kicker">Import queue</span>
            <button type="button" id="asset-refresh-jobs" class="bf-btn is-sm is-ghost">${ASSET_ICON_REFRESH}Refresh jobs</button>
          </div>
          <div id="asset-jobs" class="asset-jobs"><span class="ops-jobs-empty">Not loaded. Refresh jobs to see the latest import runs.</span></div>
        </div>
      </div>
      <div class="ops-card ops-catalog">
        <div class="ops-card-head">
          <h2 class="bf-title">Music Catalog</h2>
          <span class="bf-count ops-count">${BGM_LIST.length}</span>
          <div class="ops-chips" role="group" aria-label="Track group">
            ${filterChip("all", "All", BGM_LIST.length)}${filterChip("battle", "Battle", battleCount)}${filterChip("other", "Other", BGM_LIST.length - battleCount)}
          </div>
        </div>
        <label class="ops-search">${ASSET_ICON_SEARCH}<input id="asset-bgm-search" class="bf-input is-sm" type="search" placeholder="Search ${BGM_LIST.length} tracks by name or key" value="${esc(assetsBgmQuery)}" aria-label="Search music catalog" /></label>
        <div class="asset-catalog ops-tracks" role="list">${BGM_LIST.map(assetsTrackRowHtml).join("")}<div id="asset-bgm-empty" class="ops-empty" hidden></div>${BGM_LIST.length > 0 ? "" : '<div class="ops-empty">No tracks found.</div>'}</div>
        <footer class="ops-card-foot">${assetsCatalogFootHtml()}</footer>
      </div>
    </section>
    <section class="ops-col" aria-labelledby="ops-sprite-title">
      <div class="ops-card ops-uploader">
        <div class="ops-card-head">
          <img src="./assets/ui/nav-trainers.webp" alt="" width="24" height="24" class="ops-card-ico" />
          <h2 class="bf-title" id="ops-sprite-title">Trainer Sprite Uploader</h2>
          <label class="ops-switch" data-tip="Upload separate male and female sprites for one trainer key.">
            <input type="checkbox" id="asset-sprite-gendered" role="switch" /><span class="ops-switch-track" aria-hidden="true"></span><span>M/F pair</span>
          </label>
        </div>
        <div class="ops-grid4">
          ${assetsField("Label", '<input id="asset-sprite-label" class="bf-input" maxlength="80" placeholder="Red EX" />')}
          ${assetsField("Key", '<input id="asset-sprite-key" class="bf-input" maxlength="64" placeholder="trainer_name" spellcheck="false" />')}
          ${assetsField("Classification", '<select id="asset-sprite-kind" class="bf-select"><option value="rival">Rival</option><option value="leader">Leader</option><option value="elite">Elite</option><option value="villain">Villain</option><option value="other" selected>Other</option></select>')}
          ${assetsField("Tags", '<input id="asset-sprite-tags" class="bf-input" maxlength="180" placeholder="region, theme" />')}
          ${assetsField("License", `<select id="asset-sprite-license" class="bf-select">${assetsLicenseOptions(["original", "cc0", "cc-by", "permission", "unknown"])}</select>`)}
          ${assetsField("Artist", '<input id="asset-sprite-author" class="bf-input" maxlength="80" />')}
          ${assetsField("Source URL", '<input id="asset-sprite-source" class="bf-input" type="url" maxlength="500" placeholder="https://" />', "is-wide")}
        </div>
        <div class="ops-slots sprite-previews">
          <div class="ops-slot">
            <div class="ops-canvas"><span class="ops-canvas-tag"><span class="ops-if-single">Single</span><span class="ops-if-pair">Male</span></span><div id="asset-preview-a" class="sprite-preview"><span class="ops-canvas-empty">PNG, WebP or JPEG · background is removed and trimmed</span></div></div>
            <div class="ops-slot-foot">
              <span class="ops-if-single"><label class="bf-btn is-sm ops-file-btn" for="asset-file-single">Choose file</label><input id="asset-file-single" class="ops-file-input" type="file" accept="image/png,image/webp,image/jpeg" /></span>
              <span class="ops-if-pair"><label class="bf-btn is-sm ops-file-btn" for="asset-file-m">Choose male</label><input id="asset-file-m" class="ops-file-input" type="file" accept="image/png,image/webp,image/jpeg" /></span>
              <span class="ops-slot-file"><span class="ops-if-single" data-asset-file-name="single">No file selected</span><span class="ops-if-pair" data-asset-file-name="m">No file selected</span></span>
            </div>
          </div>
          <div class="ops-slot ops-slot-f">
            <div class="ops-canvas"><span class="ops-canvas-tag">Female</span><div id="asset-preview-b" class="sprite-preview"><span class="ops-canvas-empty"><span class="ops-if-single">Turn on M/F pair to add a female sprite</span><span class="ops-if-pair">PNG, WebP or JPEG · background is removed and trimmed</span></span></div></div>
            <div class="ops-slot-foot">
              <span class="ops-if-pair"><label class="bf-btn is-sm ops-file-btn" for="asset-file-f">Choose female</label><input id="asset-file-f" class="ops-file-input" type="file" accept="image/png,image/webp,image/jpeg" /></span>
              <span class="ops-slot-file"><span class="ops-if-single">Single sprite mode</span><span class="ops-if-pair" data-asset-file-name="f">No file selected</span></span>
            </div>
          </div>
        </div>
        <div class="ops-checks">
          ${assetsCheck("asset-sprite-rights", "I confirm we may use and distribute this art.")}
          ${assetsCheck("asset-sprite-deploy", "Deploy staging after upload", true)}
        </div>
        <div class="ops-actions">
          <button type="button" id="asset-upload-sprite" class="bf-btn is-gold">Process and upload</button>
        </div>
      </div>
      <div class="ops-card ops-gallery">
        <div class="ops-card-head">
          <h2 class="bf-title">Uploaded Art</h2>
          <span class="bf-count ops-count">${TRAINER_SPRITES.length}</span>
          ${pairCount ? `<span class="ops-card-note">${pairCount} M/F pair${pairCount === 1 ? "" : "s"}</span>` : ""}
        </div>
        <div class="asset-catalog ops-art-grid">${TRAINER_SPRITES.map(trainerSpriteCatalogHtml).join("") || '<div class="ops-empty">No uploaded trainer art yet. Processed uploads appear here.</div>'}</div>
      </div>
      <div class="ops-card ops-item-icons" id="ops-custom-item-icons">
        <div class="ops-card-head">
          <img src="./assets/ui/nav-item-studio.webp" alt="" width="24" height="24" class="ops-card-ico" />
          <h2 class="bf-title">Custom Item Icons (er-assets)</h2>
          <span class="bf-count ops-count" id="asset-item-icon-count">${CUSTOM_ITEM_ICONS.length}</span>
          <span class="ops-card-note">er-assets/images/items/custom/ · reusable in Item Studio</span>
        </div>
        <div class="ops-grid2">
          ${assetsField("Icon key (slug)", '<input id="asset-item-key" class="bf-input" maxlength="64" placeholder="er_custom_ward_crystal" spellcheck="false" />')}
          ${assetsField("Display label", '<input id="asset-item-label" class="bf-input" maxlength="80" placeholder="Ward Crystal" />')}
          ${assetsField("Tags (comma-separated)", '<input id="asset-item-tags" class="bf-input" maxlength="120" placeholder="held, ward, crystal" />')}
          ${assetsField("License", `<select id="asset-item-license" class="bf-select">${assetsLicenseOptions(["original", "cc0", "cc-by", "permission", "unknown"])}</select>`)}
        </div>
        <div class="ops-file asset-upload-box" style="margin-top:8px">
          <label class="bf-btn is-sm ops-file-btn" for="asset-item-file">Choose PNG / WebP</label>
          <input id="asset-item-file" class="ops-file-input" type="file" accept="image/png,image/webp" />
          <span id="asset-item-file-name" class="asset-upload-file">${preparedItemIcon ? esc(preparedItemIcon.fileName) : "No file selected"}</span>
          <span id="asset-item-preview" style="display:inline-flex;align-items:center;margin-left:8px">${preparedItemIcon ? `<img src="${esc(preparedItemIcon.dataUrl)}" width="32" height="32" style="image-rendering:pixelated" alt="" />` : ""}</span>
        </div>
        <div class="ops-checks" style="margin-top:8px">
          ${assetsCheck("asset-item-rights", "I confirm we may use and distribute this item icon.")}
        </div>
        <div class="ops-actions">
          <button type="button" id="asset-upload-item-icon" class="bf-btn is-gold">Upload to er-assets</button>
          <span id="asset-item-status" class="ops-card-note"></span>
        </div>
        <div class="asset-catalog ops-art-grid" id="asset-item-icon-grid" style="margin-top:10px">${customItemIconCatalogHtml()}</div>
      </div>
    </section>
  </div>`;
  const search = root.querySelector("#asset-bgm-search");
  search?.addEventListener("input", event => {
    event.stopPropagation();
    assetsBgmQuery = search.value;
    assetsApplyBgmFilter(root);
  });
  root.querySelector("#asset-bgm-empty")?.addEventListener("click", event => {
    if (!event.target.closest("[data-asset-bgm-reset]")) {
      return;
    }
    event.stopPropagation();
    if (assetsBgmQuery.trim()) {
      assetsBgmQuery = "";
      search.value = "";
    } else {
      assetsBgmFilter = "all";
    }
    assetsApplyBgmFilter(root);
    search?.focus();
  });
  assetsApplyBgmFilter(root);
  assetsSyncBgm();
  paintPreparedTrainerSprites();
  paintTrainerSpriteCatalog(root);
  const shell = root.querySelector(".ops-assets");
  for (const type of ["input", "change"]) {
    shell?.addEventListener(type, () => assetsSyncActions(root));
  }
  assetsSyncActions(root);
  bindCustomItemIconAssetCard(root);
}

function customItemIconCatalogHtml() {
  if (CUSTOM_ITEM_ICONS.length === 0) {
    return '<div class="ops-empty">No published er-assets custom item icons yet. Upload one above or from Item Studio’s Icon &amp; Recolor modal.</div>';
  }
  return CUSTOM_ITEM_ICONS.map(entry => {
    const clean = String(entry.file || "").replace(/^\/+/, "");
    const cdn = `${ER_ASSETS_R2_BASE}/${clean}`;
    const raw = `${ER_ASSETS_RAW_BASE}/${clean}`;
    return `<div class="ops-art-tile" data-item-icon-key="${esc(entry.key)}" style="display:flex;align-items:center;gap:8px;padding:8px">
      <img src="${esc(cdn)}" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${esc(raw)}';}" width="32" height="32" style="image-rendering:pixelated;flex:none" alt="" />
      <div style="min-width:0;flex:1">
        <div style="font-weight:700;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(entry.label || entry.key)}</div>
        <div style="font-size:10px;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(entry.key)}</div>
      </div>
    </div>`;
  }).join("");
}

function bindCustomItemIconAssetCard(root) {
  const fileIn = root.querySelector("#asset-item-file");
  const upBtn = root.querySelector("#asset-upload-item-icon");
  const statusEl = root.querySelector("#asset-item-status");
  fileIn?.addEventListener("change", () => {
    const f = fileIn.files?.[0];
    if (!f) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      preparedItemIcon = { pngBase64: dataUrl, dataUrl, fileName: f.name };
      const nm = root.querySelector("#asset-item-file-name");
      if (nm) {
        nm.textContent = f.name;
      }
      const pv = root.querySelector("#asset-item-preview");
      if (pv) {
        pv.innerHTML = `<img src="${esc(dataUrl)}" width="32" height="32" style="image-rendering:pixelated" alt="" />`;
      }
      const keyIn = root.querySelector("#asset-item-key");
      const lblIn = root.querySelector("#asset-item-label");
      const base = f.name.replace(/\.[^.]+$/, "");
      if (keyIn && !keyIn.value.trim()) {
        keyIn.value = `er_custom_${base
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "")}`;
      }
      if (lblIn && !lblIn.value.trim()) {
        lblIn.value = base.replace(/[_-]+/g, " ");
      }
    };
    reader.readAsDataURL(f);
  });
  upBtn?.addEventListener("click", async () => {
    if (!preparedItemIcon?.pngBase64) {
      if (statusEl) {
        statusEl.textContent = "Choose a PNG or WebP file first.";
      }
      return;
    }
    const rights = root.querySelector("#asset-item-rights")?.checked;
    if (!rights) {
      if (statusEl) {
        statusEl.textContent = "Please confirm usage rights first.";
      }
      return;
    }
    const key = (root.querySelector("#asset-item-key")?.value || "").trim();
    const label = (root.querySelector("#asset-item-label")?.value || "").trim();
    const tags = (root.querySelector("#asset-item-tags")?.value || "")
      .split(",")
      .map(t => t.trim())
      .filter(Boolean);
    const license = root.querySelector("#asset-item-license")?.value || "original";
    upBtn.disabled = true;
    if (statusEl) {
      statusEl.textContent = "Uploading to Heraklines/er-assets…";
    }
    try {
      const res = await fetch(`${WORKER_URL}/upload-item-icon`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: getEditorPassword(),
          key,
          label,
          pngBase64: preparedItemIcon.pngBase64,
          tags,
          license,
          rightsConfirmed: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      upsertCustomItemIcon(json.entry);
      const grid = root.querySelector("#asset-item-icon-grid");
      if (grid) {
        grid.innerHTML = customItemIconCatalogHtml();
      }
      const cnt = root.querySelector("#asset-item-icon-count");
      if (cnt) {
        cnt.textContent = String(CUSTOM_ITEM_ICONS.length);
      }
      if (statusEl) {
        statusEl.textContent = `✓ Published ${json.path} to er-assets`;
      }
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = `Failed: ${err.message || String(err)}`;
      }
    } finally {
      upBtn.disabled = false;
    }
  });
}

function paintPreparedTrainerSprites() {
  const first = preparedTrainerSprites.single || preparedTrainerSprites.m;
  const slots = [
    [document.getElementById("asset-preview-a"), first, "Processed trainer sprite"],
    [document.getElementById("asset-preview-b"), preparedTrainerSprites.f, "Processed female trainer sprite"],
  ].filter(([box, sprite]) => box && sprite);
  // Whole-number zoom keeps every source pixel square; an M/F pair shares one zoom so the two read as a set.
  const fit = ([box, sprite]) => {
    const { w, h } = sprite.atlas.meta.size;
    return Math.floor(Math.min((box.clientWidth || w * 2) / w, (box.clientHeight || h * 2) / h));
  };
  const zoom = Math.max(1, Math.min(...slots.map(fit)));
  for (const [box, sprite, alt] of slots) {
    const { w, h } = sprite.atlas.meta.size;
    const dim = `<span class="ops-canvas-dim">${w}×${h} px · ${zoom}×</span>`;
    box.innerHTML = `<img src="${sprite.dataUrl}" alt="${alt}" width="${w * zoom}" height="${h * zoom}" />${dim}`;
  }
}

async function processTrainerSprite(file) {
  const bitmap = await createImageBitmap(file);
  if (bitmap.width > 2048 || bitmap.height > 2048) {
    bitmap.close();
    throw new Error("Sprite dimensions must not exceed 2048x2048");
  }
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  const corners = [0, canvas.width - 1, (canvas.height - 1) * canvas.width, canvas.width * canvas.height - 1];
  const opaqueCorners = corners.filter(index => data[index * 4 + 3] > 180);
  const bg = [255, 255, 255];
  if (opaqueCorners.length > 0) {
    for (let channel = 0; channel < 3; channel++) {
      bg[channel] = Math.round(
        opaqueCorners.reduce((sum, index) => sum + data[index * 4 + channel], 0) / opaqueCorners.length,
      );
    }
  }
  const seen = new Uint8Array(canvas.width * canvas.height);
  const queue = [];
  const matches = index => {
    const p = index * 4;
    if (data[p + 3] < 24) {
      return true;
    }
    const dr = data[p] - bg[0];
    const dg = data[p + 1] - bg[1];
    const db = data[p + 2] - bg[2];
    return (
      dr * dr + dg * dg + db * db <= 42 * 42
      || (bg.every(v => v > 235) && data[p] > 238 && data[p + 1] > 238 && data[p + 2] > 238)
    );
  };
  const seed = index => {
    if (!seen[index] && matches(index)) {
      seen[index] = 1;
      queue.push(index);
    }
  };
  for (let x = 0; x < canvas.width; x++) {
    seed(x);
    seed((canvas.height - 1) * canvas.width + x);
  }
  for (let y = 0; y < canvas.height; y++) {
    seed(y * canvas.width);
    seed(y * canvas.width + canvas.width - 1);
  }
  for (const index of queue) {
    data[index * 4 + 3] = 0;
    const x = index % canvas.width;
    const y = Math.floor(index / canvas.width);
    if (x > 0) {
      seed(index - 1);
    }
    if (x + 1 < canvas.width) {
      seed(index + 1);
    }
    if (y > 0) {
      seed(index - canvas.width);
    }
    if (y + 1 < canvas.height) {
      seed(index + canvas.width);
    }
  }
  let minX = canvas.width;
  let minY = canvas.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (data[(y * canvas.width + x) * 4 + 3] > 0) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    throw new Error("Background removal left no visible sprite pixels");
  }
  ctx.putImageData(image, 0, 0);
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  output.getContext("2d").drawImage(canvas, minX, minY, width, height, 0, 0, width, height);
  const dataUrl = output.toDataURL("image/png");
  return {
    dataUrl,
    pngBase64: dataUrl.split(",")[1],
    atlas: {
      frames: {
        "0001.png": {
          frame: { x: 0, y: 0, w: width, h: height },
          rotated: false,
          trimmed: false,
          spriteSourceSize: { x: 0, y: 0, w: width, h: height },
          sourceSize: { w: width, h: height },
        },
      },
      meta: {
        app: "Elite Redux editor",
        version: "1.0",
        image: "sprite.png",
        format: "RGBA8888",
        size: { w: width, h: height },
        scale: "1",
      },
    },
  };
}

async function onAssetFileChange(input) {
  const variant = input.id.replace("asset-file-", "");
  const file = input.files?.[0];
  if (!file || !(variant in preparedTrainerSprites)) {
    return;
  }
  const nameEl = document.querySelector(`[data-asset-file-name="${variant}"]`);
  if (nameEl) {
    nameEl.textContent = `Processing ${file.name}…`;
  }
  setStatus(`Processing ${file.name}...`);
  try {
    preparedTrainerSprites[variant] = await processTrainerSprite(file);
    paintPreparedTrainerSprites();
    if (nameEl) {
      nameEl.textContent = file.name;
      // Long names ellipsize in the narrow pair slots; the full name stays one hover away.
      nameEl.closest(".ops-slot-file")?.setAttribute("data-tip", file.name);
    }
    setStatus(`${file.name} is cropped and ready.`);
  } catch (error) {
    if (nameEl) {
      nameEl.textContent = `${file.name} · processing failed`;
    }
    setStatus(`Sprite processing failed: ${error.message || error}`, ERR);
  }
}

async function queueMediaImport() {
  const password = getEditorPassword();
  const urls = (document.getElementById("asset-media-urls")?.value || "")
    .split(/\r?\n/)
    .map(value => value.trim())
    .filter(Boolean);
  const response = await fetch(`${WORKER_URL}/import-media`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      password,
      urls,
      keyPrefix: document.getElementById("asset-media-prefix")?.value.trim(),
      splitChapters: document.getElementById("asset-split")?.checked,
      requireCreativeCommons: document.getElementById("asset-require-cc")?.checked,
      deployStaging: document.getElementById("asset-deploy")?.checked,
      rightsConfirmed: document.getElementById("asset-media-rights")?.checked,
      author: document.getElementById("asset-media-author")?.value.trim(),
    }),
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || `HTTP ${response.status}`);
  }
  setStatus("Music import queued. Refresh jobs for runner status.");
  await refreshMediaJobs();
}

function setMediaSource(source) {
  document.querySelectorAll("[data-media-source]").forEach(button => {
    button.classList.toggle("active", button.dataset.mediaSource === source);
    button.setAttribute("aria-selected", String(button.dataset.mediaSource === source));
  });
  document.querySelectorAll("[data-media-pane]").forEach(pane => {
    pane.hidden = pane.dataset.mediaPane !== source;
  });
}

function mediaFileTitle(fileName) {
  return fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatMediaBytes(bytes) {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 100 * 1024 * 1024 ? 0 : 1)} MiB`;
}

function setMediaUploadProgress(value, label) {
  const progress = document.getElementById("asset-upload-progress");
  const text = document.getElementById("asset-upload-progress-label");
  if (progress) {
    progress.value = Math.max(0, Math.min(100, value));
  }
  if (text) {
    text.textContent = label;
  }
}

function onMediaFileChange(input) {
  const file = input.files?.[0];
  const name = document.getElementById("asset-media-file-name");
  if (!file) {
    if (name) {
      name.textContent = "No file selected";
    }
    setMediaUploadProgress(0, "Ready");
    return;
  }
  if (name) {
    name.textContent = `${file.name} · ${formatMediaBytes(file.size)}`;
  }
  const title = document.getElementById("asset-upload-title");
  if (title && !title.value.trim()) {
    title.value = mediaFileTitle(file.name);
  }
  setMediaUploadProgress(0, "Ready");
}

async function responseJson(response) {
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.error || `HTTP ${response.status}`);
  }
  return result;
}

async function abortMediaUpload(password, session) {
  if (!session?.id || !session?.uploadId) {
    return;
  }
  await fetch(`${WORKER_URL}/media-upload/abort`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, id: session.id, uploadId: session.uploadId }),
  }).catch(() => {});
}

async function uploadMediaFile() {
  const password = getEditorPassword();
  const file = document.getElementById("asset-media-file")?.files?.[0];
  if (!file) {
    throw new Error("Choose an audio or video file");
  }
  if (!document.getElementById("asset-upload-rights")?.checked) {
    throw new Error("Rights confirmation is required");
  }
  const title = document.getElementById("asset-upload-title")?.value.trim();
  if (!title) {
    throw new Error("Track title is required");
  }
  const license = document.getElementById("asset-upload-license")?.value;
  const sourceUrl = document.getElementById("asset-upload-source")?.value.trim();
  const attribution = document.getElementById("asset-upload-attribution")?.value.trim();
  if (license === "cc-by" && (!sourceUrl || !attribution)) {
    throw new Error("CC BY uploads require attribution and a public source URL");
  }

  let session = null;
  try {
    setMediaUploadProgress(0, "Opening upload");
    session = await responseJson(
      await fetch(`${WORKER_URL}/media-upload/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password,
          fileName: file.name,
          fileSize: file.size,
          contentType: file.type || "application/octet-stream",
        }),
      }),
    );
    const partSize = Number(session.partSize);
    if (!Number.isSafeInteger(partSize) || partSize < 5 * 1024 * 1024) {
      throw new Error("Upload service returned an invalid part size");
    }

    const parts = [];
    const totalParts = Math.ceil(file.size / partSize);
    for (let index = 0; index < totalParts; index++) {
      const partNumber = index + 1;
      const chunk = file.slice(index * partSize, Math.min(file.size, partNumber * partSize));
      setMediaUploadProgress(Math.round((index / totalParts) * 90), `Uploading ${partNumber}/${totalParts}`);
      const result = await responseJson(
        await fetch(
          `${WORKER_URL}/media-upload/${encodeURIComponent(session.id)}/parts/${partNumber}?uploadId=${encodeURIComponent(session.uploadId)}`,
          {
            method: "POST",
            headers: { "X-Editor-Password": password },
            body: chunk,
          },
        ),
      );
      parts.push(result.part);
    }

    setMediaUploadProgress(94, "Queueing conversion");
    const result = await responseJson(
      await fetch(`${WORKER_URL}/media-upload/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password,
          id: session.id,
          uploadId: session.uploadId,
          parts,
          title,
          artist: document.getElementById("asset-upload-artist")?.value.trim(),
          license,
          sourceUrl,
          attribution,
          keyPrefix: document.getElementById("asset-upload-prefix")?.value.trim(),
          author: document.getElementById("asset-upload-author")?.value.trim(),
          deployStaging: document.getElementById("asset-upload-deploy")?.checked,
          rightsConfirmed: true,
        }),
      }),
    );
    session = null;
    setMediaUploadProgress(100, "Queued for conversion");
    setStatus(`${result.fileName || file.name} uploaded. Conversion is queued.`);
    await refreshMediaJobs();
  } catch (error) {
    await abortMediaUpload(password, session);
    setMediaUploadProgress(0, `Upload failed: ${error.message || error}`);
    throw error;
  }
}

async function refreshMediaJobs() {
  const password = getEditorPassword();
  const response = await fetch(`${WORKER_URL}/media-jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || `HTTP ${response.status}`);
  }
  const box = document.getElementById("asset-jobs");
  if (box) {
    const tone = run => {
      const state = run.conclusion || run.status;
      return state === "success"
        ? "is-ok"
        : state === "failure" || state === "timed_out"
          ? "is-danger"
          : state === "in_progress" || state === "queued"
            ? "is-info"
            : "";
    };
    box.innerHTML =
      (result.runs || [])
        .map(
          run =>
            `<a class="asset-job" href="${esc(run.html_url)}" target="_blank" rel="noreferrer"><span class="bf-badge ${tone(run)}">${esc(String(run.conclusion || run.status || "unknown").replace(/_/g, " "))}</span><span class="ops-job-title">${esc(run.display_title || run.name || "Media import")}</span><time>${esc(new Date(run.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))}</time></a>`,
        )
        .join("")
      || '<span class="ops-jobs-empty">No import jobs yet. Queued imports appear here with their runner status.</span>';
  }
}

async function uploadTrainerSprite() {
  const gendered = document.getElementById("asset-sprite-gendered")?.checked === true;
  const files = gendered
    ? [
        { variant: "m", ...preparedTrainerSprites.m },
        { variant: "f", ...preparedTrainerSprites.f },
      ]
    : [{ variant: "single", ...preparedTrainerSprites.single }];
  if (files.some(file => !file.pngBase64)) {
    throw new Error(
      gendered ? "Choose and process both male and female files" : "Choose and process a single sprite file",
    );
  }
  const body = {
    password: getEditorPassword(),
    key: document
      .getElementById("asset-sprite-key")
      ?.value.trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, ""),
    label: document.getElementById("asset-sprite-label")?.value.trim(),
    genders: gendered,
    kind: document.getElementById("asset-sprite-kind")?.value,
    tags: (document.getElementById("asset-sprite-tags")?.value || "")
      .split(",")
      .map(tag => tag.trim())
      .filter(Boolean),
    author: document.getElementById("asset-sprite-author")?.value.trim(),
    license: document.getElementById("asset-sprite-license")?.value,
    sourceUrl: document.getElementById("asset-sprite-source")?.value.trim(),
    rightsConfirmed: document.getElementById("asset-sprite-rights")?.checked,
    deployStaging: document.getElementById("asset-sprite-deploy")?.checked,
    files: files.map(file => ({ variant: file.variant, pngBase64: file.pngBase64, atlas: file.atlas })),
  };
  const response = await fetch(`${WORKER_URL}/upload-trainer-sprite`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || `HTTP ${response.status}`);
  }
  upsertTrainerSprite(
    result.entry || {
      key: result.key,
      spriteKey: result.key,
      label: body.label,
      genders: body.genders,
      kind: body.kind,
      tags: body.tags,
      author: body.author,
      license: body.license,
      sourceUrl: body.sourceUrl,
    },
    result.assetsCommit,
  );
  setStatus(`Trainer sprite ${result.key} uploaded and added to the live catalog.`);
  render();
}

function onAssetsClick(event) {
  const mediaSource = event.target.closest("[data-media-source]");
  if (mediaSource) {
    setMediaSource(mediaSource.dataset.mediaSource);
    return true;
  }
  const filterChip = event.target.closest("[data-asset-bgm-filter]");
  if (filterChip) {
    assetsBgmFilter = filterChip.dataset.assetBgmFilter;
    assetsApplyBgmFilter();
    return true;
  }
  const bgm = event.target.closest("[data-asset-bgm]");
  if (bgm) {
    const key = bgm.dataset.assetBgm;
    const stopping = bgmPreviewKey === key && bgmPreviewAudio && !bgmPreviewAudio.paused;
    assetsBgmLoadingKey = stopping ? "" : key;
    bgmPlay(key);
    assetsBindBgmAudio();
    assetsSyncBgm();
    return true;
  }
  const use = event.target.closest("[data-asset-sprite]");
  if (use) {
    // With no trainer open, the art goes to the first trainer on the roster (named in the toast).
    if (!ctrCur()) {
      ctrSelected = Object.keys(ctr.current).find(key => ctr.current[key]) || null;
    }
    const trainer = ctrCur();
    const art = trainerSpriteByKey.get(use.dataset.assetSprite);
    if (trainer && art) {
      trainer.trainerSprite = use.dataset.assetSprite;
      setStatus(
        `Uploaded art “${art.label || art.key}” set on ${trainer.name || ctrSelected} — unsaved until you Save.`,
        "var(--ok)",
      );
    } else {
      setStatus("No custom trainer exists yet — create one in Custom Trainers, then use this art.");
    }
    activeTab = "customtrainers";
    syncPillarChrome();
    render();
    refreshChrome();
    return true;
  }
  const action = async fn => {
    const button = event.target.closest("button");
    try {
      button.disabled = true;
      button.classList.add("is-busy");
      await fn();
    } catch (error) {
      setStatus(error.message || String(error), ERR);
    } finally {
      button.disabled = false;
      button.classList.remove("is-busy");
      assetsSyncActions(document);
    }
  };
  if (event.target.closest("#asset-import")) {
    void action(queueMediaImport);
    return true;
  }
  if (event.target.closest("#asset-refresh-jobs")) {
    void action(refreshMediaJobs);
    return true;
  }
  if (event.target.closest("#asset-upload-media")) {
    void action(uploadMediaFile);
    return true;
  }
  if (event.target.closest("#asset-upload-sprite")) {
    void action(uploadTrainerSprite);
    return true;
  }
  return false;
}

function render() {
  const root = $("#content");
  syncBodyModes();
  if ((activeTab === "abilities" || activeTab === "itemstudio") && !abilityData) {
    root.innerHTML = '<p class="muted">Loading ability data…</p>';
    void loadAbilityData().then(() => {
      // Another tab may be open by now; re-rendering it would steal focus.
      if (activeTab === "abilities" || activeTab === "itemstudio") {
        render();
      }
    });
  } else if (activeTab === "pokedex") {
    renderPokedexHub(root);
  } else if (activeTab === "eggmoves") {
    renderEggMoves(root);
  } else if (activeTab === "species") {
    renderSpecies(root);
  } else if (activeTab === "learnsets") {
    renderLearnsets(root);
  } else if (activeTab === "tms") {
    renderTMs(root);
  } else if (activeTab === "abilities") {
    renderAbilities(root);
  } else if (activeTab === "itemstudio") {
    window.erItemStudio?.renderContent?.(root);
  } else if (activeTab === "encounters") {
    window.erEncounterStudio?.renderContent?.(root);
  } else if (activeTab === "movestudio") {
    window.erMoveStudio?.renderContent?.(root);
  } else if (activeTab === "conditions") {
    window.erConditionStudio?.renderContent?.(root);
  } else if (activeTab === "worldstudio") {
    window.erBiomeStudio?.renderContent?.(root);
  } else if (activeTab === "timeline") {
    window.erTimelineStudio?.renderContent?.(root);
  } else if (activeTab === "items") {
    renderItems(root);
  } else if (activeTab === "trainers") {
    renderTrainers(root);
  } else if (activeTab === "customtrainers") {
    renderCustomTrainers(root);
  } else if (activeTab === "addmon") {
    renderAddMon(root);
  } else if (activeTab === "assets") {
    renderAssets(root);
  } else if (activeTab === "tournaments") {
    renderTournaments(root);
  } else if (activeTab === "stats") {
    renderStats(root);
  } else if (activeTab === "suggestions") {
    if (communityMode?.enabled) {
      communityMode.renderSuggestions?.(root);
    } else {
      window.communitySuggestions?.render?.(root);
    }
  } else {
    renderGame(root);
  }
  refreshChrome();
  // Suggestion review overlay: decorate the freshly rendered tab with inline
  // review badges/panels (suggestions.js owns that module; no-op when absent
  // or when the community player skin is active).
  if (activeTab !== "suggestions") {
    window.communitySuggestions?.decorate?.(activeTab, root);
  }
}

// Live-input targets for the Pokedex tabs. These deliberately do NOT re-render
// (which would steal focus): they mutate state + tweak the DOM in place.
function onPokedexInput(el) {
  if (activeTab === "abilities" && window.erAbilityStudio?.mode?.() === "studio") {
    return window.erAbilityStudio.handleInput(el);
  }
  if (el.id === "pal-search") {
    palQuery = el.value;
    filterPalette();
    return true;
  }
  if (el.id === "pd-newlevel") {
    const v = Number(el.value);
    newMoveLevel = Number.isInteger(v) && v >= 1 && v <= 100 ? v : newMoveLevel;
    return true;
  }
  if (el.classList.contains("ls-level")) {
    const arr = (learn.current[pdSelected] || []).slice();
    const idx = Number(el.dataset.idx);
    const v = Number(el.value);
    if (arr[idx] && Number.isInteger(v) && v >= 1 && v <= 100) {
      arr[idx] = [v, arr[idx][1]];
      learn.current[pdSelected] = arr;
      el.style.borderColor = "";
    } else {
      el.style.borderColor = ERR;
    }
    refreshChrome();
    return true;
  }
  if (el.classList.contains("abil-input")) {
    openAbilDrop(el.dataset.slot, el.value);
    return true;
  }
  return false;
}

// ---- Input handlers -----------------------------------------------------------------
function onInput(e) {
  if (activeTab === "itemstudio" && window.erItemStudio?.handleInput?.(e)) {
    return;
  }
  if (activeTab === "encounters" && window.erEncounterStudio?.handleInput?.(e)) {
    return;
  }
  if (activeTab === "movestudio" && window.erMoveStudio?.handleInput?.(e)) {
    return;
  }
  if (activeTab === "conditions" && window.erConditionStudio?.handleInput?.(e)) {
    return;
  }
  if (activeTab === "worldstudio" && window.erBiomeStudio?.handleInput?.(e)) {
    return;
  }
  if (activeTab === "timeline" && window.erTimelineStudio?.handleInput?.(e)) {
    return;
  }
  if (e.target.dataset?.customKey && window.erItemStudio?.updatePoolField) {
    const ck = e.target.dataset.customKey;
    if (e.target.classList.contains("it-custom-tier")) {
      window.erItemStudio.updatePoolField(ck, "tier", e.target.value);
      return;
    }
    if (e.target.classList.contains("it-custom-weight")) {
      window.erItemStudio.updatePoolField(ck, "weight", e.target.value);
      return;
    }
    if (e.target.classList.contains("it-custom-stack")) {
      window.erItemStudio.updatePoolField(ck, "maxStack", e.target.value);
      return;
    }
  }
  const el = e.target;
  if (POKEDEX_TABS.has(activeTab) && onPokedexInput(el)) {
    return;
  }
  if (el.classList.contains("bal-matrix-cell")) {
    const k = el.dataset.balMkey;
    const row = el.closest(".bal-matrix-row");
    const cells = row ? [...row.querySelectorAll(".bal-matrix-cell")].map(c => c.value.trim()) : [];
    const hiddenText = row?.querySelector(".bal-text");
    if (hiddenText && k) {
      hiddenText.value = cells.join(", ");
      hiddenText.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return;
  }
  if (activeTab === "customtrainers" && onCustomTrainerInput(el)) {
    return;
  }
  if (el.classList.contains("slot")) {
    const speciesConst = el.dataset.const;
    const value = el.value.trim().toUpperCase();
    el.value = value;
    const arr = (egg.current[speciesConst] || []).slice();
    arr[Number(el.dataset.slot)] = value;
    egg.current[speciesConst] = arr;
    el.style.borderColor = value === "" || MOVE_SET.has(value) ? "" : ERR;
    el.closest(".card")?.classList.toggle(
      "dirty",
      !jsonEq(egg.current[speciesConst], egg.baseline[speciesConst] || []),
    );
  } else if (el.classList.contains("sp-tier") || el.classList.contains("sp-cost")) {
    const c = el.dataset.const;
    const cur = { ...sp.current[c] };
    if (el.classList.contains("sp-tier")) {
      cur.eggTier = Number(el.value);
    } else {
      cur.cost = el.value === "" ? "" : Number(el.value);
      const bad = cur.cost === "" || !(cur.cost >= 1 && cur.cost <= 50);
      el.style.borderColor = bad ? ERR : "";
    }
    sp.current[c] = cur;
    el.closest(".card")?.classList.toggle("dirty", !jsonEq(sp.current[c], sp.baseline[c]));
  } else if (el.matches("[data-items-sort]")) {
    itemsSort = el.value;
    render();
    $("#content [data-items-sort]")?.focus();
    return;
  } else if (
    el.classList.contains("it-tier")
    || el.classList.contains("it-weight")
    || el.classList.contains("it-stack")
  ) {
    const k = el.dataset.key;
    const before = item.current[k];
    const field = el.classList.contains("it-tier") ? "tier" : el.classList.contains("it-weight") ? "weight" : "cap";
    // One undo step per field visit (typing several digits is one change); tier picks are one step each.
    if (field === "tier" || el.dataset.undoPushed !== "1") {
      el.dataset.undoPushed = "1";
      pushUndo("items", `${itemsLabel(k)} ${field}`, () => {
        item.current[k] = before;
        return false;
      });
    }
    const cur = { ...before };
    if (el.classList.contains("it-tier")) {
      cur.tier = el.value;
    } else if (el.classList.contains("it-weight")) {
      cur.weight = el.value === "" ? "" : Number(el.value);
    } else {
      cur.maxStack = el.value === "" ? "" : Number(el.value);
    }
    item.current[k] = cur;
    if (el.classList.contains("it-tier")) {
      // The row leaves for its new tier group (exit, re-render, arrival cue); focus follows it.
      itemsMoveRow(k, before.tier, el.closest(".items-row"));
    } else {
      itemsSyncLive(k);
    }
  } else if (el.id === "mon-name") {
    const slugEl = $("#mon-slug");
    if (slugEl && (slugEl.value === "" || slugEl.value === slugify(el.dataset.prev || ""))) {
      slugEl.value = slugify(el.value);
    }
    el.dataset.prev = el.value;
    return; // no global dirty tracking - the mon form has its own save button
  } else if (el.classList.contains("mon-stat")) {
    refreshMonBst();
    return;
  } else if (el.id === "mon-hue") {
    const hueLabel = $("#mon-hue-val");
    if (hueLabel) {
      hueLabel.textContent = `${el.value}°`;
    }
    monSpritesDirty = true;
    drawMonPreviews();
    return;
  } else if (el.id === "fx-sort") {
    // Factory toolbar: the list is searched from the header #search (one search field).
    factorySort = el.value;
    fxCue.list = true;
    render();
    return;
  } else if (el.classList.contains("set-move") || el.classList.contains("set-slot")) {
    fxUndoPending ??= fxSnapshot();
    const sets = ensureSetOverride(el.dataset.setconst);
    const set = sets[Number(el.dataset.setidx)];
    if (!set) {
      return;
    }
    if (el.classList.contains("set-move")) {
      // The box shows the move's display name; the set stores the game's move key.
      const value = fxMoveKey(el.value);
      set.moves[Number(el.dataset.slot)] = value;
      el.setAttribute("aria-invalid", String(value !== "" && !MOVE_SET.has(value)));
    } else {
      set.abilitySlot = Number(el.value);
    }
  } else if (el.classList.contains("tr-knob")) {
    fxUndoPending ??= fxSnapshot();
    // The box shows the EFFECTIVE value; typing the default back removes the override.
    const def = TRAINER_DEFAULTS[el.dataset.diff]?.[el.dataset.knob];
    const v = el.value === "" ? "" : Number(el.value);
    tr.current.freq[el.dataset.diff][el.dataset.knob] = v === def ? "" : v;
    const { min, max } = FX_KNOBS[el.dataset.knob];
    el.setAttribute("aria-invalid", String(!(v === "" || (v >= min && v <= max))));
    el.closest(".fx-knob")?.classList.toggle(
      "is-dirty",
      tr.current.freq[el.dataset.diff][el.dataset.knob] !== tr.baseline.freq[el.dataset.diff][el.dataset.knob],
    );
  } else if (
    el.classList.contains("bal-num")
    || el.classList.contains("bal-text")
    || el.classList.contains("bal-map")
  ) {
    const knob = KNOBS.find(k => k.key === el.dataset.balkey);
    if (!knob) {
      return;
    }
    if (el.classList.contains("bal-num")) {
      const v = el.value === "" ? Number.NaN : Number(el.value);
      if (v === knob.default) {
        delete bal.current[knob.key];
        el.style.borderColor = "";
      } else {
        bal.current[knob.key] = v;
        el.style.borderColor = knobValueError(knob, v) ? ERR : "";
      }
    } else if (el.classList.contains("bal-map")) {
      const entry = el.dataset.entry;
      const v = el.value === "" ? Number.NaN : Number(el.value);
      const cur = { ...(bal.current[knob.key] || {}) };
      if (v === knob.default[entry]) {
        delete cur[entry];
      } else {
        cur[entry] = v;
      }
      if (Object.keys(cur).length === 0) {
        delete bal.current[knob.key];
      } else {
        bal.current[knob.key] = cur;
      }
      const bad = !(
        typeof v === "number"
        && Number.isFinite(v)
        && v >= knob.min
        && v <= knob.max
        && (!knob.integer || Number.isInteger(v))
      );
      el.style.borderColor = v === knob.default[entry] || !bad ? "" : ERR;
    } else {
      const parsed = parseKnobText(knob, el.value);
      if (parsed.error) {
        bal.current[knob.key] = { __invalid: el.value };
        el.style.borderColor = ERR;
      } else if (jsonEq(parsed.value, knob.default)) {
        delete bal.current[knob.key];
        el.style.borderColor = "";
      } else {
        bal.current[knob.key] = parsed.value;
        el.style.borderColor = knobValueError(knob, parsed.value) ? ERR : "";
      }
    }
    el.closest(".knob-row2")?.classList.toggle("dirty", !jsonEq(bal.current[knob.key], bal.baseline[knob.key]));
  } else {
    return;
  }
  refreshChrome();
}

// Add a move id to the selected species' learnset / TM list (shared by click + drop).
function pdAddMove(moveId) {
  if (!pdSelected || !moveById.has(moveId)) {
    return;
  }
  if (activeTab === "learnsets" || (activeTab === "pokedex" && hubMoveTab === "learnsets")) {
    const arr = (learn.current[pdSelected] || []).slice();
    if (!arr.some(([lvl, mv]) => lvl === newMoveLevel && mv === moveId)) {
      arr.push([newMoveLevel, moveId]);
      learn.current[pdSelected] = arr;
    }
  } else if (activeTab === "tms" || (activeTab === "pokedex" && hubMoveTab === "tms")) {
    const arr = (tms.current[pdSelected] || []).slice();
    if (!arr.includes(moveId)) {
      arr.push(moveId);
      tms.current[pdSelected] = arr;
    }
  }
  render();
}

// Click targets for the Pokedex tabs (species pick, palette add, row delete, revert, ability pick).
function onPokedexClick(e) {
  if (activeTab === "abilities" && window.erAbilityStudio?.mode?.() === "studio") {
    return window.erAbilityStudio.handleClick(e);
  }
  const pick = e.target.closest("[data-pdpick]");
  if (pick) {
    pdSelected = pick.dataset.pdpick;
    render();
    return true;
  }
  const revert = e.target.closest("[data-pdrevert]");
  if (revert) {
    const c = revert.dataset.pdrevert;
    const store = activeTab === "learnsets" ? learn : activeTab === "tms" ? tms : abil;
    store.current[c] = JSON.parse(JSON.stringify(store.baseline[c]));
    render();
    return true;
  }
  const opt = e.target.closest(".abil-opt");
  if (opt) {
    abil.current[pdSelected] = setAbilSlot(
      abil.current[pdSelected] || EMPTY_ABIL,
      opt.dataset.slot,
      Number(opt.dataset.abilid),
    );
    closeAbilDrops();
    render();
    return true;
  }
  const lsDel = e.target.closest(".ls-del");
  if (lsDel) {
    const arr = (learn.current[pdSelected] || []).slice();
    arr.splice(Number(lsDel.dataset.idx), 1);
    learn.current[pdSelected] = arr;
    render();
    return true;
  }
  const tmDel = e.target.closest(".tm-del");
  if (tmDel) {
    tms.current[pdSelected] = (tms.current[pdSelected] || []).filter(id => id !== Number(tmDel.dataset.moveid));
    render();
    return true;
  }
  const pal = e.target.closest(".pal-move");
  if (pal) {
    pdAddMove(Number(pal.dataset.moveid));
    return true;
  }
  return false;
}

// Click targets on the Trainers tab (toggle cards, knob resets, filter chips).
function onClick(e) {
  if (activeTab === "itemstudio" && window.erItemStudio?.handleClick?.(e)) {
    return;
  }
  if (activeTab === "encounters" && window.erEncounterStudio?.handleClick?.(e)) {
    return;
  }
  if (activeTab === "movestudio" && window.erMoveStudio?.handleClick?.(e)) {
    return;
  }
  if (activeTab === "conditions" && window.erConditionStudio?.handleClick?.(e)) {
    return;
  }
  if (activeTab === "worldstudio" && window.erBiomeStudio?.handleClick?.(e)) {
    return;
  }
  if (activeTab === "timeline" && window.erTimelineStudio?.handleClick?.(e)) {
    return;
  }
  const openCustomBtn = e.target.closest("[data-open-custom-item]");
  if (openCustomBtn && window.erItemStudio?.openItem) {
    window.erItemStudio.openItem(openCustomBtn.dataset.openCustomItem);
    switchEditorTab("itemstudio");
    return;
  }
  const subBtn = e.target.closest("[data-sub-tab]");
  if (subBtn) {
    switchEditorTab(subBtn.dataset.subTab);
    return;
  }
  const reviewBtn = e.target.closest("[data-sug-review]");
  if (reviewBtn) {
    window.communitySuggestions?.reviewFirst?.(reviewBtn.dataset.sugReview);
    return;
  }
  const eggTierPill = e.target.closest("[data-hub-egg-tier]");
  if (eggTierPill) {
    const c = eggTierPill.dataset.const;
    const tierIdx = Number(eggTierPill.dataset.hubEggTier);
    if (c && sp.current[c] && Number(sp.current[c].eggTier) !== tierIdx) {
      const before = sp.current[c];
      sp.current[c] = { ...before, eggTier: tierIdx };
      pushUndo("pokedex", `${spByConst.get(c)?.name || c} egg tier`, () => {
        sp.current[c] = before;
        return false;
      });
      render();
    }
    return;
  }
  const costStep = e.target.closest("[data-hub-cost-step]");
  if (costStep) {
    const c = costStep.dataset.const;
    const delta = Number(costStep.dataset.hubCostStep);
    if (c && sp.current[c]) {
      const before = sp.current[c];
      const next = Math.max(1, Math.min(50, (Number(before.cost) || 1) + delta));
      if (next !== Number(before.cost)) {
        sp.current[c] = { ...before, cost: next };
        pushUndo("pokedex", `${spByConst.get(c)?.name || c} starter cost`, () => {
          sp.current[c] = before;
          return false;
        });
        render();
      }
    }
    return;
  }
  const hubTier = e.target.closest("[data-hub-tier]");
  if (hubTier) {
    hubTierFilter = hubTier.dataset.hubTier;
    render();
    return;
  }
  const hubMoveBtn = e.target.closest("[data-hub-move-tab]");
  if (hubMoveBtn) {
    hubMoveTab = hubMoveBtn.dataset.hubMoveTab;
    render();
    return;
  }
  const inheritPrevoBtn = e.target.closest("[data-hub-inherit-prevos]");
  if (inheritPrevoBtn) {
    const mode = inheritPrevoBtn.dataset.hubInheritPrevos;
    const spObj = spByConst.get(pdSelected);
    if (!spObj) {
      return;
    }
    const { prevos, missing } = missingPrevoMoves(spObj, mode);
    if (missing.length === 0) {
      return;
    }
    const c = spObj.const;
    const fromList = prevos.map(p => p.name).join(", ");
    if (mode === "learnsets") {
      const prev = JSON.parse(JSON.stringify(learn.current[c] || []));
      learn.current[c] = [...prev, ...missing].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      refreshChrome();
      render();
      toast(`Added ${missing.length} level-up move${missing.length === 1 ? "" : "s"} from ${fromList}`, () => {
        learn.current[c] = prev;
        refreshChrome();
        render();
      });
    } else {
      const prev = JSON.parse(JSON.stringify(tms.current[c] || []));
      tms.current[c] = [...prev, ...missing];
      refreshChrome();
      render();
      toast(`Added ${missing.length} TM move${missing.length === 1 ? "" : "s"} from ${fromList}`, () => {
        tms.current[c] = prev;
        refreshChrome();
        render();
      });
    }
    return;
  }
  const hubSugBtn = e.target.closest("[data-hub-sug-toggle]");
  if (hubSugBtn) {
    const secKey = hubSugBtn.dataset.hubSugToggle;
    hubOpenSugSection = hubOpenSugSection === secKey ? "" : secKey;
    render();
    return;
  }
  const openStudioBtn = e.target.closest("[data-open-studio]");
  if (openStudioBtn) {
    const abId = Number(openStudioBtn.dataset.openStudio);
    const from = spByConst.get(pdSelected) || POKEDEX_SPECIES.find(s => s.const === pdSelected);
    shellReturn = from ? { tab: activeTab, label: from.name } : null;
    switchEditorTab("abilities");
    window.erAbilityStudio?.setMode?.("studio");
    void loadAbilityData().then(() => {
      const studioApi = window.erAbilityStudio;
      if (studioApi?.openAbility) {
        studioApi.openAbility(abId);
      } else {
        const row = document.querySelector(`.ers tr[data-id="${abId}"]`);
        if (row) {
          row.click();
        } else {
          const ask = document.querySelector(".ers .ers-ask");
          const ab = abilById.get(abId);
          if (ask && ab) {
            ask.value = ab.name;
            ask.dispatchEvent(new Event("input", { bubbles: true }));
          }
        }
      }
    });
    return;
  }
  const itemTierBtn = e.target.closest("[data-item-tier]");
  if (itemTierBtn) {
    itemTierFilter = itemTierBtn.dataset.itemTier;
    render();
    $(`#content .tier-pill[data-item-tier="${itemTierFilter}"]`)?.focus();
    return;
  }
  const itemsOpenBtn = e.target.closest("[data-items-open]");
  if (itemsOpenBtn) {
    const key = itemsOpenBtn.dataset.itemsOpen;
    itemsOpenKey = itemsOpenKey === key ? null : key;
    render();
    $(`#content [data-items-open="${key}"]`)?.focus();
    return;
  }
  const itemsRevertBtn = e.target.closest("[data-items-revert]");
  if (itemsRevertBtn) {
    const key = itemsRevertBtn.dataset.itemsRevert;
    const before = item.current[key];
    pushUndo("items", `${itemsLabel(key)} revert`, () => {
      item.current[key] = before;
      return false;
    });
    item.current[key] = JSON.parse(JSON.stringify(item.baseline[key]));
    render();
    refreshChrome();
    $(`#content .items-row[data-card="${key}"] .it-weight`)?.focus();
    return;
  }
  if (e.target.closest("[data-items-revert-all]")) {
    const snapshot = { ...item.current };
    const n = ITEMS.filter(it => !jsonEq(item.current[it.key], item.baseline[it.key])).length;
    pushUndo("items", `revert of ${n} item${n === 1 ? "" : "s"}`, () => {
      Object.assign(item.current, snapshot);
      return false;
    });
    for (const it of ITEMS) {
      item.current[it.key] = JSON.parse(JSON.stringify(item.baseline[it.key]));
    }
    render();
    refreshChrome();
    $('#content .tier-pill[data-item-tier="modified"]')?.focus();
    return;
  }
  if (e.target.closest("[data-items-clear-search]")) {
    $("#search").value = "";
    render();
    $("#search").focus();
    return;
  }
  const balJump = e.target.closest("[data-bal-jump]");
  if (balJump) {
    const target = document.getElementById(balJump.dataset.balJump);
    document.querySelectorAll(".bal-jump-btn").forEach(b => b.classList.toggle("active", b === balJump));
    balPlaceJumpInd(balJump.closest(".bal-jump"));
    if (balSpy) {
      balSpy.lockUntil = performance.now() + 2500; // released early by scrollend
    }
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    return;
  }
  const abilityMode = e.target.closest("[data-ability-mode]");
  if (abilityMode && activeTab === "abilities") {
    window.erAbilityStudio?.setMode?.(abilityMode.dataset.abilityMode);
    return;
  }
  if (activeTab === "abilities" && window.erAbilityStudio?.mode?.() === "studio") {
    window.erAbilityStudio.handleClick(e);
    return;
  }
  const statsWindowButton = e.target.closest("[data-stats-window]");
  if (statsWindowButton) {
    statsWindow = statsWindowButton.dataset.statsWindow;
    render();
    return;
  }
  const formulaKnob = e.target.closest("[data-formula-knob]");
  if (formulaKnob) {
    // Land on the knob's row (search and filters untouched) and flash it.
    activeTab = "game";
    balFilter = "all";
    document
      .querySelectorAll("nav.tabs button")
      .forEach(button => button.classList.toggle("active", button.dataset.tab === activeTab));
    render();
    const row = document.querySelector(`.bal-shell [data-bk-key="${CSS.escape(formulaKnob.dataset.formulaKnob)}"]`);
    if (row) {
      row.scrollIntoView({ block: "center" });
      row.classList.add("sug-land");
      setTimeout(() => row.classList.remove("sug-land"), 2400);
    }
    return;
  }
  if (activeTab === "assets" && onAssetsClick(e)) {
    return;
  }
  if (POKEDEX_TABS.has(activeTab) && onPokedexClick(e)) {
    return;
  }
  if (activeTab === "customtrainers" && onCustomTrainerClick(e)) {
    return;
  }
  if (activeTab === "trainers" && onFactoryClick(e)) {
    return;
  }
  const balReset = e.target.closest(".bal-reset");
  if (balReset) {
    delete bal.current[balReset.dataset.balkey];
    render();
    return;
  }
  const balMapReset = e.target.closest(".bal-map-reset");
  if (balMapReset) {
    const cur = { ...(bal.current[balMapReset.dataset.balkey] || {}) };
    delete cur[balMapReset.dataset.entry];
    if (Object.keys(cur).length === 0) {
      delete bal.current[balMapReset.dataset.balkey];
    } else {
      bal.current[balMapReset.dataset.balkey] = cur;
    }
    render();
    return;
  }
  // Add-a-Mon buttons.
  const monEdit = e.target.closest(".mon-edit");
  if (monEdit) {
    loadMonIntoForm(monEdit.dataset.monconst);
    return;
  }
  if (e.target.closest("#mon-save")) {
    saveMon();
    return;
  }
  if (e.target.closest("#mon-clear")) {
    monSprites.front = null;
    monSprites.back = null;
    monSprites.shinyFront = null;
    monSprites.shinyBack = null;
    monSpritesDirty = false;
    render();
  }
}

/** Read an uploaded PNG into an Image for the sprite studio. */
function readMonSpriteFile(input, key) {
  const file = input.files?.[0];
  if (!file) {
    return;
  }
  const img = new Image();
  img.onload = () => {
    monSprites[key] = img;
    monSpritesDirty = true;
    drawMonPreviews();
    pbkAm.touched.add("pbk-sprites");
    pbkAmRefresh();
  };
  img.src = URL.createObjectURL(file);
}

// ---- Delta building -----------------------------------------------------------------
function buildDeltas() {
  const bad = [];
  let firstIssue = null;
  const addBad = (msg, target = null) => {
    bad.push(msg);
    if (!firstIssue && target) {
      firstIssue = { ...target, message: msg };
    }
  };
  const deltas = {}; // file → delta object

  // Egg moves: only changed species, 1-4 valid move names.
  const eggDelta = {};
  for (const s of SPECIES) {
    if (jsonEq(egg.current[s.const] || [], egg.baseline[s.const] || [])) {
      continue;
    }
    const moves = (egg.current[s.const] || []).map(m => (m || "").trim().toUpperCase()).filter(Boolean);
    if (moves.length === 0) {
      addBad(`${s.name}: needs at least 1 egg move`, { tab: "pokedex", speciesConst: s.const });
      continue;
    }
    for (const m of moves) {
      if (!MOVE_SET.has(m)) {
        addBad(`${s.name}: unknown move "${m}"`, { tab: "pokedex", speciesConst: s.const });
      }
    }
    eggDelta[s.const] = moves;
  }
  if (Object.keys(eggDelta).length > 0) {
    deltas["egg-moves"] = eggDelta;
  }

  // Species tuning: changed fields only.
  const spDelta = {};
  for (const s of SPECIES) {
    const { starter, starterError } = speciesTuningEdits(s, true);
    if (starterError) {
      addBad(`${s.name}: ${starterError}`, { tab: "pokedex", speciesConst: s.const });
    } else if (Object.keys(starter).length > 0) {
      spDelta[s.const] = starter;
    }
  }
  for (const s of POKEDEX_SPECIES) {
    const curStats = speciesTuningEdits(s, false).baseStats;
    if (!curStats) {
      continue;
    }
    if (
      !Array.isArray(curStats)
      || curStats.length !== 6
      || !curStats.every(v => Number.isInteger(v) && v >= 1 && v <= 255)
    ) {
      addBad(`${s.name}: base stats must be whole numbers 1-255`, { tab: "pokedex", speciesConst: s.const });
      continue;
    }
    spDelta[s.const] = { ...(spDelta[s.const] || {}), baseStats: curStats.slice() };
  }
  for (const s of POKEDEX_SPECIES) {
    const curTypes = speciesTuningEdits(s, false).types;
    if (!curTypes) {
      continue;
    }
    if (
      !Array.isArray(curTypes)
      || curTypes.length === 0
      || curTypes.length > 6
      || new Set(curTypes).size !== curTypes.length
      || !curTypes.every(t => HUB_TYPES.includes(String(t).toUpperCase()))
    ) {
      addBad(`${s.name}: types must be 1-6 unique Pokémon types`, { tab: "pokedex", speciesConst: s.const });
      continue;
    }
    spDelta[s.const] = { ...(spDelta[s.const] || {}), types: curTypes.slice() };
  }
  for (const s of POKEDEX_SPECIES) {
    const { name: nextName, nameError } = speciesTuningEdits(s, false);
    if (nameError) {
      addBad(`${s.name}: ${nameError}`, { tab: "pokedex", speciesConst: s.const });
      continue;
    }
    if (nextName === undefined) {
      continue;
    }
    spDelta[s.const] = { ...(spDelta[s.const] || {}), name: nextName };
  }
  if (Object.keys(spDelta).length > 0) {
    deltas["species-tuning"] = spDelta;
  }

  // Item tuning: changed fields; clearing an override sends null (delete).
  const itemDelta = {};
  for (const it of ITEMS) {
    const { entry, error } = itemTuningEntry(it);
    if (error) {
      addBad(`${itemsLabel(it.key)}: ${error}`, { tab: "items", itemKey: it.key });
    } else if (Object.keys(entry).length > 0) {
      itemDelta[it.key] = entry;
    }
  }
  if (Object.keys(itemDelta).length > 0) {
    deltas["item-tuning"] = itemDelta;
  }

  // Trainer tuning: changed knobs ("" clears the override → null) + exclusions.
  if (tr.current) {
    const trDelta = {};
    const freq = {};
    for (const diff of ["elite", "hell"]) {
      const knobs = {};
      for (const knob of ["trainerCadence", "factoryTeamPct"]) {
        const cur = tr.current.freq[diff][knob];
        const base = tr.baseline.freq[diff][knob];
        if (cur === base) {
          continue;
        }
        if (cur === "") {
          knobs[knob] = null;
        } else {
          const max = knob === "trainerCadence" ? 50 : 100;
          const min = knob === "trainerCadence" ? 1 : 0;
          if (typeof cur === "number" && cur >= min && cur <= max) {
            knobs[knob] = cur;
          } else {
            bad.push(
              `${diff === "hell" ? "Hell" : "Elite"} ${FX_KNOBS[knob].label.toLowerCase()}: must be ${min}–${max}`,
            );
          }
        }
      }
      if (Object.keys(knobs).length > 0) {
        freq[diff] = knobs;
      }
    }
    if (Object.keys(freq).length > 0) {
      trDelta.frequency = freq;
    }
    if (!jsonEq(tr.current.excluded, tr.baseline.excluded)) {
      trDelta.sets = { factoryExcludeSpecies: tr.current.excluded };
    }
    // Factory set overrides: changed species only; reverting to shipped sends null.
    const setOverrides = {};
    const allSetConsts = new Set([...Object.keys(trSets.current), ...Object.keys(trSets.baseline)]);
    for (const c of allSetConsts) {
      const cur = trSets.current[c];
      if (jsonEq(cur, trSets.baseline[c])) {
        continue;
      }
      if (cur === undefined) {
        setOverrides[c] = null;
        continue;
      }
      const cleaned = [];
      let setBad = false;
      for (const set of cur) {
        const moves = set.moves.map(m => (m || "").trim().toUpperCase()).filter(Boolean);
        if (moves.length === 0) {
          addBad(`${c.replace(/^SPECIES_/, "")}: a factory set needs at least 1 move`, { tab: "trainers" });
          setBad = true;
          break;
        }
        for (const m of moves) {
          if (!MOVE_SET.has(m)) {
            addBad(`${c.replace(/^SPECIES_/, "")}: unknown move "${m}"`, { tab: "trainers" });
            setBad = true;
          }
        }
        cleaned.push({ moves, abilitySlot: set.abilitySlot });
      }
      if (!setBad) {
        setOverrides[c] = cleaned;
      }
    }
    if (Object.keys(setOverrides).length > 0) {
      trDelta.sets = { ...(trDelta.sets || {}), factorySetOverrides: setOverrides };
    }
    if (Object.keys(trDelta).length > 0) {
      deltas["trainer-tuning"] = trDelta;
    }
  }

  // Balance knobs: changed keys only; a removed override sends null (delete).
  const balDelta = {};
  for (const knob of KNOBS) {
    const cur = bal.current[knob.key];
    const base = bal.baseline[knob.key];
    if (jsonEq(cur, base)) {
      continue;
    }
    if (cur === undefined) {
      balDelta[knob.key] = null;
      continue;
    }
    if (cur && cur.__invalid !== undefined) {
      addBad(`${knob.label}: could not read the value`, { tab: "game", knobKey: knob.key });
      continue;
    }
    if (knob.kind === "map") {
      const err = Object.values(cur).some(
        v =>
          !(
            typeof v === "number"
            && Number.isFinite(v)
            && v >= knob.min
            && v <= knob.max
            && (!knob.integer || Number.isInteger(v))
          ),
      );
      if (err) {
        addBad(`${knob.label}: every value must be ${knob.min}-${knob.max}`, { tab: "game", knobKey: knob.key });
        continue;
      }
      // Per-entry delta: overridden entries + null for entries the baseline had.
      const entryDelta = { ...cur };
      for (const entryKey of Object.keys(base || {})) {
        if (entryDelta[entryKey] === undefined) {
          entryDelta[entryKey] = null;
        }
      }
      balDelta[knob.key] = entryDelta;
      continue;
    }
    const err = knobValueError(knob, cur);
    if (err) {
      addBad(`${knob.label}: ${err}`, { tab: "game", knobKey: knob.key });
      continue;
    }
    balDelta[knob.key] = cur;
  }
  if (Object.keys(balDelta).length > 0) {
    deltas["balance-tuning"] = balDelta;
  }

  // Learnsets: changed species → full [[level, moveId], ...] (replaces the
  // level-up learnset). A species reverted to baseline is simply not emitted.
  const lsDelta = {};
  for (const s of POKEDEX_SPECIES) {
    if (jsonEq(learn.current[s.const], learn.baseline[s.const])) {
      continue;
    }
    const pairs = (learn.current[s.const] || []).map(([lvl, mv]) => [Number(lvl), Number(mv)]);
    let ok = true;
    for (const [lvl, mv] of pairs) {
      if (!(Number.isInteger(lvl) && lvl >= 1 && lvl <= 100)) {
        addBad(`${s.name}: learnset level must be 1-100`, {
          tab: "pokedex",
          speciesConst: s.const,
          moveTab: "learnsets",
        });
        ok = false;
      } else if (!moveById.has(mv)) {
        addBad(`${s.name}: unknown learnset move id ${mv}`, {
          tab: "pokedex",
          speciesConst: s.const,
          moveTab: "learnsets",
        });
        ok = false;
      }
    }
    if (ok) {
      lsDelta[s.const] = pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    }
  }
  if (Object.keys(lsDelta).length > 0) {
    deltas.learnsets = lsDelta;
  }

  // TM learnsets: changed species → full [moveId, ...] (replaces TM compatibility).
  const tmDelta = {};
  for (const s of POKEDEX_SPECIES) {
    if (jsonEq(tms.current[s.const], tms.baseline[s.const])) {
      continue;
    }
    const ids = [...new Set((tms.current[s.const] || []).map(Number))];
    if (ids.every(id => moveById.has(id))) {
      tmDelta[s.const] = ids.sort((a, b) => a - b);
    } else {
      addBad(`${s.name}: unknown TM move id`, { tab: "pokedex", speciesConst: s.const, moveTab: "tms" });
    }
  }
  if (Object.keys(tmDelta).length > 0) {
    deltas["tm-learnsets"] = tmDelta;
  }

  // Abilities: changed species → ONLY the slots that actually changed (innates
  // emitted as the full triple when that triple changed). Field-granular - like
  // species tuning above - so a save NEVER re-writes a slot the user did not
  // touch. The old whole-entry delta let a stale tab/reload carry a stale slot
  // value back over a concurrently-saved change (the Kingambit 101->5191->101
  // ability flip: a save meant for one slot silently reverted another). The
  // worker deep-merges per slot and the game loader applies each slot
  // independently, so a partial entry is safe; non-zero ids are still validated.
  const abDelta = {};
  for (const s of POKEDEX_SPECIES) {
    const diff = speciesAbilityDeltaEntry(abil.current[s.const], abil.baseline[s.const]);
    if (!diff) {
      continue;
    }
    if (diff.ids.every(id => id === 0 || abilById.has(id))) {
      abDelta[s.const] = diff.entry;
    } else {
      addBad(`${s.name}: unknown ability id`, { tab: "pokedex", speciesConst: s.const });
    }
  }
  if (Object.keys(abDelta).length > 0) {
    deltas["species-abilities"] = abDelta;
  }

  // Custom trainers: changed keys only. Edit entries store species by CONST;
  // convert to numeric speciesId. A key set to null (deleted) sends null.
  const ctrDelta = {};
  for (const key of new Set([...Object.keys(ctr.current), ...Object.keys(ctr.baseline)])) {
    if (jsonEq(ctr.current[key] ?? null, ctr.baseline[key] ?? null)) {
      continue;
    }
    const t = ctr.current[key] ?? null;
    if (t === null) {
      ctrDelta[key] = null; // delete
      continue;
    }
    if (!t.name || t.name.trim() === "") {
      addBad(`${key}: trainer needs a name`, { tab: "customtrainers", trainerKey: key });
      continue;
    }
    if (!t.trainerClass) {
      addBad(`${key}: trainer needs a sprite/class`, { tab: "customtrainers", trainerKey: key });
      continue;
    }
    if (!trainerClassByName.has(t.trainerClass.trim().toUpperCase())) {
      addBad(`${t.name}: unknown trainer class "${t.trainerClass}"`, { tab: "customtrainers", trainerKey: key });
      continue;
    }
    if (!Array.isArray(t.team) || t.team.length === 0 || t.team.length > 6) {
      addBad(`${t.name}: team must have 1-6 members`, { tab: "customtrainers", trainerKey: key });
      continue;
    }
    // Spawn gates that can never fire (inverted wave window, no difficulty) block the save.
    const gateErrors = ctrGateErrors(t).filter(err => err.field !== "name");
    if (gateErrors.length > 0) {
      for (const err of gateErrors) {
        addBad(`${t.name}: ${err.text}`, { tab: "customtrainers", trainerKey: key });
      }
      continue;
    }
    let memberBad = false;
    // Validate + serialize ONE possibility's member fields (species by CONST -> id,
    // move NAMEs incl. RLA/RLNA tokens, fusion, held items, sanityOff). Pushes any
    // problems into `bad` and flips `memberBad`. Reused for a flat member AND for
    // each weighted variant.
    const buildPossibility = m => {
      const id = spByConst.get(m.species)?.id;
      if (typeof id !== "number") {
        addBad(`${t.name}: unknown species "${m.species}"`, { tab: "customtrainers", trainerKey: key });
        memberBad = true;
        return null;
      }
      const moves = (m.moves || []).map(x => (x || "").trim().toUpperCase()).filter(Boolean);
      for (const mv of moves) {
        // RLA/RLNA tokens are legal move NAMEs (resolved in-game); not "unknown".
        if (!ctrIsMoveToken(mv) && !MOVE_SET.has(mv)) {
          addBad(`${t.name}: unknown move "${mv}"`, { tab: "customtrainers", trainerKey: key });
          memberBad = true;
        }
      }
      // Move-legality gate: a member with sanity ENFORCED (sanityOff not set)
      // must not carry an illegal move. Members with sanity off (and the RLA/RLNA
      // tokens) are exempt. Never silently strip — surface a clear error.
      if (!m.sanityOff) {
        for (const mv of ctrIllegalMoves(m)) {
          bad.push(
            `${t.name}: illegal move "${mv}" for ${m.species} (not in level-up/TM/egg pool; tick "Move sanity off" to allow it)`,
          );
          memberBad = true;
        }
      }
      const out = { species: id, abilitySlot: m.abilitySlot || 0 };
      if (m.formIndex) {
        out.formIndex = m.formIndex;
      }
      out.level = typeof m.level === "number" ? m.level : null;
      if (moves.length > 0) {
        out.moves = moves;
      }
      if (m.fusion?.species) {
        const fid = spByConst.get(m.fusion.species)?.id;
        if (typeof fid === "number") {
          out.fusion = { species: fid, formIndex: m.fusion.formIndex || 0, abilitySlot: m.fusion.abilitySlot || 0 };
        } else {
          addBad(`${t.name}: unknown fusion species "${m.fusion.species}"`, { tab: "customtrainers", trainerKey: key });
          memberBad = true;
        }
      }
      if (m.insanity) {
        const ins = ctrNormInsanity(m.insanity);
        const abilityName = ins.ability.trim();
        const activeId = ctrAbilityId(abilityName);
        if (abilityName && activeId === null) {
          addBad(`${t.name}: unknown Insanity ability "${abilityName}"`, { tab: "customtrainers", trainerKey: key });
          memberBad = true;
        }
        const innateIds = ins.innates.map((name, slot) => {
          const trimmed = name.trim();
          const abilityId = ctrAbilityId(trimmed);
          if (trimmed && abilityId === null) {
            addBad(`${t.name}: unknown Insanity innate ${slot + 1} "${trimmed}"`, {
              tab: "customtrainers",
              trainerKey: key,
            });
            memberBad = true;
          }
          return abilityId;
        });
        const saved = {};
        if (activeId !== null) {
          saved.ability = activeId;
        }
        if (innateIds.some(abilityId => abilityId !== null)) {
          saved.innates = innateIds;
        }
        // Keep the empty object when the toggle is on so reopening the editor
        // preserves that authored state; blank slots remain normal in battle.
        out.insanity = saved;
      }
      const held = (m.heldItems || [])
        .filter(h => h?.item)
        .map(h => ({ item: h.item.trim().toUpperCase(), count: h.count || 1 }));
      if (held.length > 0) {
        out.heldItems = held;
      }
      const vitamins = ctrNormVitamins(m.vitamins);
      const savedVitamins = {};
      for (const { key: vitaminKey } of CTR_VITAMIN_OPTIONS) {
        if (vitamins[vitaminKey] > 0) {
          savedVitamins[vitaminKey] = vitamins[vitaminKey];
        }
      }
      if (Object.keys(savedVitamins).length > 0) {
        out.vitamins = savedVitamins;
      }
      // Shiny Lab look: serialize only the non-empty categories (+ trimmed name)
      // when at least one effect is picked; otherwise omit (renders normally).
      const shiny = ctrNormShiny(m.shiny);
      if (ctrShinyActive(shiny)) {
        const sh = {};
        for (const cat of ["palette", "surface", "around"]) {
          if (shiny[cat]) {
            sh[cat] = shiny[cat];
          }
        }
        const nm = (shiny.name || "").trim();
        if (nm) {
          sh.name = nm;
        }
        out.shiny = sh;
      }
      // Editor metadata: persist sanityOff ONLY when the check is turned off.
      if (m.sanityOff) {
        out.sanityOff = true;
      }
      return out;
    };
    const team = t.team.map((slot, i) => {
      ctrEnsureSlot(slot);
      ctrSyncCurrentVariant(slot); // fold the live edits into the current possibility
      // slotChance applies to slots 2-6 only (slot 1 always fills); serialize it
      // only when it differs from the 100 default (keeps flat members byte-clean).
      const sc = i > 0 ? normalizeCtrSlotChance(slot.slotChance) : 100;
      const withSlotChance = obj => (i > 0 && sc !== 100 ? { ...obj, slotChance: sc } : obj);
      // Weighted form (variants array) only when there is MORE than one possibility;
      // a single possibility always saves as a flat member (back-compat).
      if (slot.weighted && slot.variants.length > 1) {
        const variants = slot.variants.map(v => {
          const out = buildPossibility(v);
          return out ? { ...out, weight: clampCtrWeight(v.weight) } : null;
        });
        return withSlotChance({ variants });
      }
      return withSlotChance(buildPossibility(slot));
    });
    if (memberBad) {
      continue;
    }
    // Serialize gender ONLY when the class has gendered sprites AND "f" is picked
    // (default "m" is omitted so unaffected entries stay byte-clean).
    const classEntry = trainerClassByName.get(t.trainerClass);
    const uploadedSprite = trainerSpriteByKey.get(t.trainerSprite || "");
    const genderF = (uploadedSprite?.genders || classEntry?.genders) && t.gender === "f";
    ctrDelta[key] = {
      id: t.id,
      name: t.name.trim(),
      trainerClass: t.trainerClass,
      ...(trainerSpriteByKey.has(t.trainerSprite) ? { trainerSprite: t.trainerSprite } : {}),
      ...(genderF ? { gender: "f" } : {}),
      battleType: t.battleType || "single",
      difficulties: t.difficulties.length > 0 ? t.difficulties : ["ace", "elite", "hell"],
      minWave: t.minWave,
      maxWave: t.maxWave,
      endless: t.endless === true,
      // Always write `weight` (never the legacy spawnChance): the game migrates
      // any old spawnChance on load, but new saves are weight-only.
      weight: normalizeCtrWeight(t.weight),
      challenge: t.challenge || "none",
      // challengeValue: serialize ONLY for a value-bearing challenge with a value
      // set (not "(any value)"). Omitted otherwise (byte-clean; any-value default).
      ...(ctrChallengeIsParameterizable(t.challenge) && normalizeCtrChallengeValue(t.challengeValue) !== null
        ? { challengeValue: normalizeCtrChallengeValue(t.challengeValue) }
        : {}),
      ...(normalizeCtrBattleBgm(t.battleBgm) ? { battleBgm: normalizeCtrBattleBgm(t.battleBgm) } : {}),
      // Intro blurb: trimmed + 200-char cap; omit when empty (byte-clean default).
      ...((t.introDialogue || "").trim() ? { introDialogue: (t.introDialogue || "").trim().slice(0, 200) } : {}),
      // Victory / defeat lines: same trim + 200-char cap; omit when empty.
      ...((t.victoryDialogue || "").trim() ? { victoryDialogue: (t.victoryDialogue || "").trim().slice(0, 200) } : {}),
      ...((t.defeatDialogue || "").trim() ? { defeatDialogue: (t.defeatDialogue || "").trim().slice(0, 200) } : {}),
      // Trainer sprite effect (aura): serialize only a known aura id; omit otherwise.
      ...(normalizeCtrTrainerEffect(t.trainerEffect)
        ? { trainerEffect: normalizeCtrTrainerEffect(t.trainerEffect) }
        : {}),
      team,
    };
  }
  if (Object.keys(ctrDelta).length > 0) {
    deltas["custom-trainers"] = ctrDelta;
  }

  // Global spawn-density config (its own whitelisted file). Emitted whole (only
  // two normalized fields) when it differs from the loaded baseline.
  const cfgOut = {
    windowSize: normalizeCtrWindowSize(ctrConfig.current.windowSize),
    windowChancePct: normalizeCtrWindowChance(ctrConfig.current.windowChancePct),
  };
  if (!jsonEq(cfgOut, ctrConfig.baseline)) {
    deltas["custom-trainers-config"] = cfgOut;
  }

  // Untouched abilities cannot be validated (or saved) before their rule catalogs load.
  if (window.erAbilityStudio?.available?.() && (abilityData || window.erAbilityStudio.dirtyCount() > 0)) {
    const studioResult = window.erAbilityStudio.buildDelta();
    if (Object.keys(studioResult.delta).length > 0) {
      deltas["custom-abilities"] = studioResult.delta;
    }
    // Errors against catalogs that are still loading are not real; commit() waits for them.
    for (const err of abilityData ? studioResult.errors : []) {
      addBad(err, { tab: "abilities", studio: true });
    }
  }

  if (window.erItemStudio) {
    const itemStudioResult = window.erItemStudio.buildDelta();
    if (Object.keys(itemStudioResult.delta).length > 0) {
      deltas["custom-items"] = itemStudioResult.delta;
    }
    for (const err of itemStudioResult.errors) {
      addBad(err, { tab: "itemstudio" });
    }
  }

  if (window.erEncounterStudio) {
    const encResult = window.erEncounterStudio.buildDelta();
    if (Object.keys(encResult.delta).length > 0) {
      deltas["custom-encounters"] = encResult.delta;
    }
    for (const err of encResult.errors) {
      addBad(err, { tab: "encounters" });
    }
  }
  if (window.erMoveStudio) {
    const mvResult = window.erMoveStudio.buildDelta();
    if (Object.keys(mvResult.delta).length > 0) {
      deltas["custom-moves"] = mvResult.delta;
    }
    for (const err of mvResult.errors) {
      addBad(err, { tab: "movestudio" });
    }
  }
  if (window.erConditionStudio) {
    const csResult = window.erConditionStudio.buildDelta();
    if (Object.keys(csResult.delta).length > 0) {
      deltas["custom-conditions"] = csResult.delta;
    }
    for (const err of csResult.errors) {
      addBad(err, { tab: "conditions" });
    }
  }
  if (window.erBiomeStudio) {
    const bwResult = window.erBiomeStudio.buildDelta();
    if (Object.keys(bwResult.delta).length > 0) {
      deltas["biome-overrides"] = bwResult.delta;
    }
    for (const err of bwResult.errors) {
      addBad(err, { tab: "worldstudio" });
    }
  }
  if (window.erTimelineStudio) {
    const tlResult = window.erTimelineStudio.buildDelta();
    if (Object.keys(tlResult.delta).length > 0) {
      deltas["mode-timeline-overrides"] = tlResult.delta;
    }
    for (const err of tlResult.errors) {
      addBad(err, { tab: "timeline" });
    }
  }

  return { deltas, bad, firstIssue };
}

// ---- Bridge for the community suggestion review UI (editor/suggestions.js) ---
/** Suggestion tabs that are sections of the single-Pokémon Hub (see erAppBridge.navigate). */
const HUB_SUGGESTION_SECTIONS = new Set(["eggmoves", "species", "learnsets", "tms", "abilities"]);

// A tiny, read-mostly surface: catalog name resolution + catalog access +
// navigation into the editor's own tabs. suggestions.js owns the review state
// and rendering; it only talks to app.js through this object.
window.erAppBridge = {
  activeTab: () => activeTab,
  render: () => render(),
  prettify,
  catalogs: () => ({
    EGG_TIER_NAMES,
    ITEM_TIERS,
    KNOBS,
    ITEMS,
    MOVES_RICH,
    ABILS_RICH,
    SPECIES,
  }),
  speciesLabel(key) {
    return spByConst.get(key)?.name || prettify(String(key).replace(/^SPECIES_/, ""));
  },
  species(key) {
    return spByConst.get(key) || null;
  },
  /** Front sprite URL for a species const (suggestion inbox art). */
  speciesSprite(key) {
    const s = spByConst.get(key);
    return s?.slug ? `${SPRITE_BASE}/${s.slug}/front.png` : "";
  },
  /** Real in-game item icon markup (suggestion inbox art). */
  itemIconHtml(key) {
    return realItemSpriteHtml(key, item.current[key]?.tier);
  },
  speciesById(id) {
    return spById.get(Number(id));
  },
  /** Move display name from a numeric id or a const ("V_CREATE" → "V-create"). */
  moveLabel(id) {
    return moveById.get(Number(id))?.name || (typeof id === "string" ? moveInfoByConst(id)?.name : null) || null;
  },
  abilityLabel(id) {
    return abilById.get(Number(id))?.name || null;
  },
  knob(key) {
    return KNOBS.find(k => k.key === key) || null;
  },
  /**
   * Balance knob values for the Mode & Run Timeline. get/baseline return the effective value
   * (override over the registry default, maps merged entry-wise); set validates like the Game
   * tab (balValueError) and writes the same bal.current override the Game tab owns, so the
   * "balance-tuning" delta, dirty badges and Save pick it up unchanged. null resets to default.
   */
  balance: {
    get(key) {
      const knob = KNOBS.find(k => k.key === key);
      return knob ? JSON.parse(JSON.stringify(balEffective(knob))) : undefined;
    },
    baseline(key) {
      const knob = KNOBS.find(k => k.key === key);
      if (!knob) {
        return;
      }
      const base = bal.baseline[key];
      if (knob.kind === "map") {
        return { ...knob.default, ...(base && typeof base === "object" ? base : {}) };
      }
      return JSON.parse(JSON.stringify(base === undefined || balIsInvalidText(base) ? knob.default : base));
    },
    set(key, value) {
      const knob = KNOBS.find(k => k.key === key);
      if (!knob) {
        return false;
      }
      if (value === null || value === undefined) {
        delete bal.current[key];
      } else if (knob.kind === "map") {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
          return false;
        }
        if (Object.keys(value).some(entry => !Object.hasOwn(knob.default, entry)) || balValueError(knob, value)) {
          return false;
        }
        // Maps store only the entries that differ from the default (same as the Game tab).
        const overrides = {};
        for (const [entry, v] of Object.entries({ ...balEffective(knob), ...value })) {
          if (v !== knob.default[entry]) {
            overrides[entry] = v;
          }
        }
        if (Object.keys(overrides).length === 0) {
          delete bal.current[key];
        } else {
          bal.current[key] = overrides;
        }
      } else {
        if (balValueError(knob, value)) {
          return false;
        }
        if (jsonEq(value, knob.default)) {
          delete bal.current[key];
        } else {
          bal.current[key] = JSON.parse(JSON.stringify(value));
        }
      }
      timelineBridgeWrote();
      return true;
    },
  },
  /**
   * Trainer-frequency overrides (Elite/Hell) for the Mode & Run Timeline: { trainerCadence?, factoryTeamPct? }
   * with only the overridden fields. set writes tr.current.freq exactly like the Trainers tab stepper
   * ("" = default applies; typing the default back clears the override); null resets the field.
   */
  trainerFreq: {
    get(difficulty) {
      return trFreqOverrides(tr.current, difficulty);
    },
    baseline(difficulty) {
      return trFreqOverrides(tr.baseline, difficulty);
    },
    set(difficulty, field, value) {
      const freq = tr.current?.freq?.[difficulty];
      if (!freq || !Object.hasOwn(FX_KNOBS, field)) {
        return false;
      }
      if (value === null || value === undefined || value === "") {
        freq[field] = "";
      } else {
        const { min, max } = FX_KNOBS[field];
        if (!Number.isInteger(value) || value < min || value > max) {
          return false;
        }
        freq[field] = value === TRAINER_DEFAULTS[difficulty]?.[field] ? "" : value;
      }
      timelineBridgeWrote();
      return true;
    },
  },
  /** Custom-trainer spawn window ({ windowSize 1–100, windowChancePct 0–100 }); writes ctrConfig.current. */
  ctrConfig: {
    get() {
      return { ...ctrConfig.current };
    },
    baseline() {
      return { ...ctrConfig.baseline };
    },
    set(field, value) {
      if (field !== "windowSize" && field !== "windowChancePct") {
        return false;
      }
      const [min, max] = field === "windowSize" ? [1, 100] : [0, 100];
      if (!Number.isInteger(value) || value < min || value > max) {
        return false;
      }
      ctrConfig.current[field] = value;
      timelineBridgeWrote();
      return true;
    },
  },
  /**
   * Vet a suggested value against the rules of the field it would land in.
   * Returns { field, message } (field = changed leaf, "" for the whole value) or null when it is valid.
   */
  validateSuggestion(file, key, value) {
    if (file === "balance-tuning") {
      const knob = KNOBS.find(k => k.key === key);
      const message = knob ? balValueError(knob, value) : null;
      return message ? { field: "", message } : null;
    }
    if (file === "custom-trainers" && value && typeof value === "object") {
      const min = Number(value.minWave);
      const max = Number(value.maxWave);
      if (!value.endless && Number.isFinite(min) && Number.isFinite(max) && min > max) {
        return { field: "minWave", message: `Minimum wave ${min} is above the maximum wave ${max}` };
      }
    }
    return null;
  },
  /** Toast a review outcome; `undo` adds an Undo button that runs it. */
  notify(message, undo) {
    setStatus(message, "var(--ok)");
    if (typeof undo === "function") {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "bf-btn is-sm is-ghost status-undo";
      button.textContent = "Undo";
      button.addEventListener("click", event => {
        event.stopPropagation();
        clearStatus();
        undo();
      });
      statusEl.append(" ", button);
    }
  },
  bgmLabel(key) {
    if (!key) {
      return "";
    }
    return BGM_LIST.find(b => b.key === key)?.label || prettify(key);
  },
  fxLabel(id) {
    return trainerFxById.get(id)?.label || id || "";
  },
  classLabel(name) {
    return name ? prettify(String(name)) : "";
  },
  spriteLabel(key) {
    if (!key) {
      return "";
    }
    return trainerSpriteByKey.get(key)?.label || prettify(key);
  },
  heldItemLabel(key) {
    return HELD_ITEMS.find(h => h.key === key)?.label || prettify(key);
  },
  itemLabel(key) {
    return itemsLabel(key);
  },
  challengeValueLabel(kind, value) {
    return CHALLENGE_VALUES[kind]?.find(o => o.value === Number(value))?.label || null;
  },
  trainerInEditor(key) {
    return Object.hasOwn(ctr.current, key);
  },
  trainerLabel(key) {
    return ctr.current[key]?.name || CTR_LIVE[key]?.name || prettify(key);
  },
  trainers() {
    return Object.entries(ctr.current)
      .filter(([, value]) => value)
      .map(([key, value]) => ({ key, name: value.name || prettify(key) }));
  },
  trainer(key) {
    const value = ctr.current[key] || null;
    return value ? JSON.parse(JSON.stringify(value)) : null;
  },
  currentValue(file, key) {
    const sources = {
      "egg-moves": egg.current,
      "species-tuning": sp.current,
      learnsets: learn.current,
      "tm-learnsets": tms.current,
      "species-abilities": abil.current,
      "item-tuning": item.current,
      "balance-tuning": bal.current,
      "custom-trainers": CTR_LIVE,
      "custom-trainers-config": ctrConfig.current,
      "custom-abilities": window.erAbilityStudio?.getCurrentMap?.() || null,
      "custom-moves": window.erMoveStudio?.getCatalog?.() || null,
      "custom-items": window.erItemStudio?.getCatalog?.() || null,
      "custom-encounters": window.erEncounterStudio?.getCatalog?.() || null,
      "custom-conditions": window.erConditionStudio?.getCatalog?.() || null,
    };
    const source = sources[file];
    if (!source) {
      return null;
    }
    const value = key === undefined ? source : source[key];
    return value === undefined ? null : JSON.parse(JSON.stringify(value));
  },
  applyChanges(changes, options) {
    const mergeEntries = (target, delta) => {
      for (const [key, value] of Object.entries(delta || {})) {
        if (value === null) {
          delete target[key];
        } else if (
          value
          && typeof value === "object"
          && !Array.isArray(value)
          && target[key]
          && typeof target[key] === "object"
          && !Array.isArray(target[key])
        ) {
          target[key] = { ...target[key], ...JSON.parse(JSON.stringify(value)) };
        } else {
          target[key] = JSON.parse(JSON.stringify(value));
        }
      }
    };
    const remappedAbilityIds = { ...(options?.abilityIdRemap || {}) };
    if (changes && (Object.hasOwn(changes, "custom-abilities") || Object.hasOwn(changes, "custom-items"))) {
      void loadAbilityData();
    }
    if (changes && Object.hasOwn(changes, "custom-abilities")) {
      const res = window.erAbilityStudio?.applyDelta?.(changes["custom-abilities"]);
      if (res?.remappedIds) {
        Object.assign(remappedAbilityIds, res.remappedIds);
      }
    }
    const remappedMoveIds = { ...(options?.moveIdRemap || {}) };
    if (changes && Object.hasOwn(changes, "custom-moves")) {
      const res = window.erMoveStudio?.applyDelta?.(changes["custom-moves"], options?.baseline?.["custom-moves"]);
      if (res?.remappedIds) {
        Object.assign(remappedMoveIds, res.remappedIds);
      }
    }
    const remapMoveId = id => {
      const n = Number(id);
      return Number.isInteger(n) && Object.hasOwn(remappedMoveIds, n) ? remappedMoveIds[n] : id;
    };
    const remapMoveListDelta = delta => {
      if (!delta || typeof delta !== "object" || Object.keys(remappedMoveIds).length === 0) {
        return delta;
      }
      const walk = v => {
        if (typeof v === "number") {
          return remapMoveId(v);
        }
        if (Array.isArray(v)) {
          return v.map(walk);
        }
        if (v && typeof v === "object") {
          const out = {};
          for (const [k, val] of Object.entries(v)) {
            out[k] = k === "move" || k === "moveId" ? remapMoveId(val) : walk(val);
          }
          return out;
        }
        return v;
      };
      return walk(delta);
    };
    const remapAbilityId = id => {
      const n = Number(id);
      return Number.isInteger(n) && Object.hasOwn(remappedAbilityIds, n) ? remappedAbilityIds[n] : id;
    };
    const remapSpeciesAbilities = delta => {
      if (!delta || typeof delta !== "object" || Object.keys(remappedAbilityIds).length === 0) {
        return delta;
      }
      const next = {};
      for (const [speciesKey, entry] of Object.entries(delta)) {
        if (!entry || typeof entry !== "object") {
          next[speciesKey] = entry;
          continue;
        }
        const copy = JSON.parse(JSON.stringify(entry));
        for (const slot of ["ability1", "ability2", "hidden"]) {
          if (copy[slot] !== undefined) {
            copy[slot] = remapAbilityId(copy[slot]);
          }
        }
        if (Array.isArray(copy.innates)) {
          copy.innates = copy.innates.map(remapAbilityId);
        }
        next[speciesKey] = copy;
      }
      return next;
    };
    for (const [file, delta] of Object.entries(changes || {})) {
      if (file === "custom-abilities" || file === "custom-moves") {
      } else if (file === "egg-moves") {
        mergeEntries(egg.current, remapMoveListDelta(delta));
      } else if (file === "species-tuning") {
        mergeEntries(sp.current, delta);
      } else if (file === "learnsets") {
        mergeEntries(learn.current, remapMoveListDelta(delta));
      } else if (file === "tm-learnsets") {
        mergeEntries(tms.current, remapMoveListDelta(delta));
      } else if (file === "species-abilities") {
        mergeEntries(abil.current, remapSpeciesAbilities(delta));
      } else if (file === "item-tuning") {
        mergeEntries(item.current, delta);
      } else if (file === "balance-tuning") {
        mergeEntries(bal.current, delta);
      } else if (file === "custom-trainers-config") {
        mergeEntries(ctrConfig.current, delta);
      } else if (file === "custom-trainers") {
        for (const [key, value] of Object.entries(delta || {})) {
          if (value === null) {
            if (Object.hasOwn(ctr.baseline, key)) {
              ctr.current[key] = null;
            } else {
              delete ctr.current[key];
            }
          } else {
            ctr.current[key] = ctrLiveToEdit(JSON.parse(JSON.stringify(value)));
          }
        }
      } else if (file === "custom-items") {
        window.erItemStudio?.applyDelta?.(delta);
      } else if (file === "custom-encounters") {
        window.erEncounterStudio?.applyDelta?.(delta);
      } else if (file === "custom-conditions") {
        window.erConditionStudio?.applyDelta?.(delta);
      }
    }
    refreshChrome();
    return { remappedAbilityIds, remappedMoveIds };
  },
  /**
   * Jump the editor to the place a suggestion applies to: activates the tab,
   * selects the species/trainer, clears the header search when it would hide
   * the target, re-renders and updates the tab chrome. suggestions.js sets its
   * own reveal state before calling this; the decorate hook then drops the
   * expanded review card at that target and scrolls it into view.
   */
  navigate(target, opts) {
    // The Timeline calls navigate(tab, opts); the suggestion inbox passes one { tab, key, kind } object.
    if (typeof target === "string") {
      target = { ...(opts || {}), tab: target };
    }
    if (!target?.tab) {
      return;
    }
    const search = $("#search");
    if (search?.value) {
      search.value = "";
    }
    // Species-level suggestions (egg moves, cost/tier, learnset, TMs, abilities)
    // land in the single-Pokémon Hub with that section's suggestion drawer open,
    // so the review card sits next to the exact field it changes.
    const hubSection = HUB_SUGGESTION_SECTIONS.has(target.tab) && spByConst.has(target.key) ? target.tab : "";
    activeTab = hubSection ? "pokedex" : target.tab;
    document
      .querySelectorAll("nav.tabs button[data-tab]")
      .forEach(x => x.classList.toggle("active", x.dataset.tab === activeTab));
    syncPillarChrome();
    if (hubSection) {
      pdSelected = target.key;
      hubOpenSugSection = hubSection;
      if (hubSection === "learnsets" || hubSection === "tms") {
        hubMoveTab = hubSection;
      }
      const s = spByConst.get(target.key);
      const filteredOut =
        hubTierFilter === "modified"
          ? !isSpeciesAnyDirty(target.key)
          : hubTierFilter !== "all" && usageTierOf(s) !== hubTierFilter;
      if (filteredOut) {
        hubTierFilter = "all";
      }
      if (hubAbilFilterId > 0 && hubSpeciesAbilSlots(target.key, hubAbilFilterId, hubAbilFilterScope).length === 0) {
        hubAbilFilterId = 0;
        hubAbilFilterScope = "all";
        hubAbilFilterEditing = false;
      }
      closeAbilDrops();
    } else if (POKEDEX_TABS.has(target.tab) && target.key) {
      pdSelected = target.key;
      closeAbilDrops();
    } else if (target.tab === "customtrainers" && target.kind === "trainer" && ctr.current[target.key]) {
      ctrSelected = target.key;
      ctrResetMemberUiState();
    } else if (target.tab === "customtrainers" && target.kind === "trainer" && !ctr.current[target.key]) {
      // A brand-new trainer proposal: show it on its own, never on top of another trainer's config.
      ctrSelected = null;
      ctrResetMemberUiState();
    }
    render();
    const knobKey = target.tab === "game" ? target.knobKey || target.key : "";
    if (knobKey) {
      requestAnimationFrame(() => {
        document
          .querySelector(`#content [data-bk-key="${CSS.escape(knobKey)}"]`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    }
  },
};

/** The overridden trainer-frequency fields of one difficulty ("" = default applies → omitted). */
function trFreqOverrides(state, difficulty) {
  const freq = state?.freq?.[difficulty];
  const out = {};
  for (const field of Object.keys(FX_KNOBS)) {
    if (typeof freq?.[field] === "number") {
      out[field] = freq[field];
    }
  }
  return out;
}

/** A Timeline write through erAppBridge: record it so it does not echo back, then refresh badges + Save. */
function timelineBridgeWrote() {
  timelineCrossSig = timelineCrossStudioSig();
  refreshChrome();
}

const WHOLE_ENTITY_BASELINE_FILES = new Set([
  "custom-abilities",
  "custom-moves",
  "custom-items",
  "custom-encounters",
  "custom-conditions",
  "custom-trainers",
]);

/** Files whose edit state (and baseline) lives in a studio module on window. */
const STUDIO_BY_FILE = {
  "custom-abilities": "erAbilityStudio",
  "custom-moves": "erMoveStudio",
  "custom-items": "erItemStudio",
  "custom-encounters": "erEncounterStudio",
  "custom-conditions": "erConditionStudio",
  "biome-overrides": "erBiomeStudio",
  "mode-timeline-overrides": "erTimelineStudio",
};

function communityBaselineSource(file) {
  if (file === "egg-moves") {
    return egg.baseline;
  }
  if (file === "species-tuning") {
    return sp.baseline;
  }
  if (file === "item-tuning") {
    return item.baseline;
  }
  if (file === "balance-tuning") {
    return bal.baseline;
  }
  if (file === "learnsets") {
    return learn.baseline;
  }
  if (file === "tm-learnsets") {
    return tms.baseline;
  }
  if (file === "species-abilities") {
    return abil.baseline;
  }
  if (file === "custom-trainers") {
    return CTR_LIVE;
  }
  if (file === "custom-trainers-config") {
    return ctrConfig.baseline;
  }
  if (Object.hasOwn(STUDIO_BY_FILE, file)) {
    return window[STUDIO_BY_FILE[file]]?.getBaselineMap?.() || {};
  }
  if (file === "trainer-tuning") {
    return {
      frequency: tr.baseline?.freq || {},
      sets: {
        factoryExcludeSpecies: tr.baseline?.excluded || [],
        factorySetOverrides: trSets.baseline,
      },
    };
  }
  return {};
}

function communityProjectBaseline(change, source) {
  if (source === undefined) {
    return null;
  }
  if (!change || typeof change !== "object" || Array.isArray(change)) {
    return JSON.parse(JSON.stringify(source));
  }
  const result = {};
  for (const [key, value] of Object.entries(change)) {
    result[key] = communityProjectBaseline(value, source?.[key]);
  }
  return result;
}

function communityBaselineFor(deltas) {
  return Object.fromEntries(
    Object.entries(deltas).map(([file, delta]) => {
      const source = communityBaselineSource(file);
      if (WHOLE_ENTITY_BASELINE_FILES.has(file) && delta && typeof delta === "object" && !Array.isArray(delta)) {
        const projected = {};
        for (const key of Object.keys(delta)) {
          const prev = source?.[key];
          projected[key] = prev === undefined ? null : JSON.parse(JSON.stringify(prev));
        }
        return [file, projected];
      }
      return [file, communityProjectBaseline(delta, source)];
    }),
  );
}

function communityLeafCount(value) {
  if (!value || typeof value !== "object") {
    return 1;
  }
  return Object.values(value).reduce((total, entry) => total + communityLeafCount(entry), 0);
}

function communitySuggestionIdentity(deltas) {
  const refs = [];
  for (const [file, delta] of Object.entries(deltas)) {
    for (const key of Object.keys(delta)) {
      refs.push({ file, key });
    }
  }
  const uniqueKeys = [...new Set(refs.map(ref => ref.key))];
  if (uniqueKeys.length !== 1) {
    return {
      entityType: "other",
      entityKey: `BATCH_${Date.now()}`,
      entityLabel: `Editor proposal (${communityLeafCount(deltas)} changes)`,
    };
  }
  const key = uniqueKeys[0];
  const files = new Set(refs.map(ref => ref.file));
  const species = spByConst.get(key) || SPECIES.find(entry => entry.const === key);
  if (species) {
    return { entityType: "pokemon", entityKey: key, entityLabel: species.name };
  }
  const itemEntry = ITEMS.find(entry => entry.key === key);
  if (itemEntry) {
    return { entityType: "item", entityKey: key, entityLabel: prettify(key) };
  }
  if (files.has("custom-trainers")) {
    return {
      entityType: "trainer",
      entityKey: key,
      entityLabel: ctr.current[key]?.name || CTR_LIVE[key]?.name || prettify(key),
    };
  }
  const STUDIO_ENTITY_MAP = {
    "custom-abilities": "ability",
    "custom-items": "item",
    "custom-moves": "move",
    "custom-encounters": "encounter",
    "custom-conditions": "condition",
    "biome-overrides": "biome",
    "mode-timeline-overrides": "timeline",
    "custom-mons": "pokemon",
  };
  for (const [fKey, eType] of Object.entries(STUDIO_ENTITY_MAP)) {
    if (files.has(fKey)) {
      const entry = deltas[fKey]?.[key];
      const lbl = (entry && typeof entry === "object" && (entry.name || entry.title || entry.label)) || prettify(key);
      return {
        entityType: eType,
        entityKey: /^[A-Za-z0-9_.:-]+$/.test(key) ? key : `STUDIO_${Date.now()}`,
        entityLabel: String(lbl).slice(0, 80),
      };
    }
  }
  const knob = KNOBS.find(entry => entry.key === key);
  return {
    entityType: files.has("trainer-tuning") ? "trainer" : "game",
    entityKey: /^[A-Za-z0-9_.:-]+$/.test(key) ? key : `CHANGE_${Date.now()}`,
    entityLabel: knob?.label || prettify(key),
  };
}

function markCommunitySuggested(files, deltas) {
  for (const file of files) {
    if (file === "custom-trainers") {
      ctr.baseline = JSON.parse(JSON.stringify(ctr.current));
      for (const [key, value] of Object.entries(deltas[file] || {})) {
        if (value === null) {
          delete CTR_LIVE[key];
        } else {
          CTR_LIVE[key] = JSON.parse(JSON.stringify(value));
        }
      }
    } else {
      markSaved(file);
    }
  }
}

async function submitCommunitySuggestion() {
  await loadAbilityDataIfStudioDirty();
  const { deltas, bad, firstIssue } = buildDeltas();
  if (bad.length > 0) {
    setStatus(`Fix ${bad.length} issue(s): ${bad.slice(0, 3).join("; ")}${bad.length > 3 ? "..." : ""}`, ERR);
    focusFirstInvalidField(firstIssue);
    return;
  }
  const files = Object.keys(deltas);
  if (files.length === 0) {
    setStatus("Make at least one change first.");
    return;
  }
  if (files.length > 6 || communityLeafCount(deltas) > 2000) {
    setStatus("This proposal is too large. Submit it as a few focused suggestions.", ERR);
    return;
  }
  saveBtn.disabled = true;
  lockEditing(true);
  try {
    const version = await fetchJson("./version.json", {});
    const identity = communitySuggestionIdentity(deltas);
    const fieldCount = communityLeafCount(deltas);
    const result = await communityMode.submitDraft(
      {
        ...identity,
        reason: "",
        sourceRevision: version.sourceSha || "",
        changes: deltas,
        baseline: communityBaselineFor(deltas),
      },
      `${fieldCount} changed value${fieldCount === 1 ? "" : "s"} across ${files.length} editor section${files.length === 1 ? "" : "s"}. Staff will see the exact before and after values.`,
    );
    if (!result) {
      setStatus("Suggestion cancelled.");
      return;
    }
    markCommunitySuggested(files, deltas);
    render();
    setStatus("Suggestion submitted for staff review.", "var(--ok)");
  } catch (error) {
    setStatus(error.message || String(error), ERR);
  } finally {
    lockEditing(false);
    refreshChrome();
  }
}

// ---- Save / deploy --------------------------------------------------------------------
const swallowKey = event => event.stopImmediatePropagation();

/** Edits made while a save is in flight would be marked saved and lost, so the editing area is inert. */
function lockEditing(locked) {
  // inert does not reach the studios' document key handlers; no preventDefault, so the suggestion dialog still types.
  window[locked ? "addEventListener" : "removeEventListener"]("keydown", swallowKey, true);
  for (const el of [$("#content"), undoBtn]) {
    el?.toggleAttribute("inert", locked);
  }
}

/** Marks the committed suggestions applied; returns the warning to add to the save message when that fails. */
async function markSuggestionsApplied(password) {
  const marked = await window.communitySuggestions?.markStagedApplied?.(password);
  return marked?.ok === false
    ? " Warning: the applied suggestions could not be marked. The next save will retry, so do not apply them again."
    : "";
}

/** Scrolls the first field marked aria-invalid in the open view into the centre and focuses it. */
function focusFirstInvalidField(issue = null) {
  const scrollAndFocus = () => {
    const field = document.querySelector('#content [aria-invalid="true"], #content .is-invalid, #content .is-bad');
    if (field) {
      field.scrollIntoView({ block: "center", behavior: "smooth" });
      if (typeof field.focus === "function") {
        field.focus({ preventScroll: true });
      }
      return true;
    }
    return false;
  };
  if (issue?.tab) {
    const needsSwitch =
      activeTab !== issue.tab
      || (issue.speciesConst && pdSelected !== issue.speciesConst)
      || (issue.moveTab && hubMoveTab !== issue.moveTab)
      || (issue.trainerKey && ctrSelected !== issue.trainerKey);
    if (needsSwitch || !scrollAndFocus()) {
      if (issue.speciesConst) {
        pdSelected = issue.speciesConst;
        if (issue.moveTab) {
          hubMoveTab = issue.moveTab;
        }
      }
      if (issue.trainerKey) {
        ctrSelected = issue.trainerKey;
      }
      if (activeTab === issue.tab) {
        render();
      } else {
        switchEditorTab(issue.tab);
      }
      if (issue.studio) {
        window.erAbilityStudio?.setMode?.("studio");
        const S = window.erAbilityStudio?.flowStudio?.();
        const badAb = S?.changedIds?.().find(id => S.saveProblems?.(S.get(id))?.length > 0);
        if (badAb !== undefined) {
          S.openAbility(badAb);
        }
      }
      requestAnimationFrame(() => {
        if (!scrollAndFocus() && issue.itemKey) {
          const row = document.querySelector(`#content [data-item="${CSS.escape(issue.itemKey)}"]`);
          row?.scrollIntoView({ block: "center", behavior: "smooth" });
        }
        if (issue.knobKey) {
          const knobEl = document.querySelector(`#content [data-knob="${CSS.escape(issue.knobKey)}"]`);
          knobEl?.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      });
      return;
    }
  }
  scrollAndFocus();
}

// Files the Mode & Run Timeline edits together; with more than one dirty they save as one
// /save-batch commit (fallback order when the worker lacks it: overrides → balance → trainer → config).
const BATCH_SAVE_FILES = ["mode-timeline-overrides", "balance-tuning", "trainer-tuning", "custom-trainers-config"];
let saveBatchUnavailable = false; // set once the worker answers /save-batch with 404/405/501

/** Adds a "Retry remaining" action to the status toast: re-runs the save for what is still dirty. */
function appendRetryRemaining(deploy) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "bf-btn is-sm is-ghost status-undo";
  button.textContent = "Retry remaining";
  button.addEventListener("click", event => {
    event.stopPropagation();
    clearStatus();
    void commit({ deploy });
  });
  statusEl.append(" ", button);
}

let commitInFlight = false;
async function commit(options) {
  // Loading rule data or a studio refresh can leave Save clickable while a commit is still running.
  if (commitInFlight) {
    setStatus("Another save is still running. Try again when it is done.");
    return;
  }
  commitInFlight = true;
  try {
    await runCommit(options);
  } finally {
    commitInFlight = false;
  }
}

async function runCommit({ deploy }) {
  if (communityMode?.enabled) {
    await submitCommunitySuggestion();
    return;
  }
  await loadAbilityDataIfStudioDirty();
  // Problems first (they need edits, not credentials), then the password.
  const { deltas, bad, firstIssue } = buildDeltas();
  window.communitySuggestions?.mergeStagedDeltas?.(deltas);
  if (bad.length > 0 || saveBtn.getAttribute("aria-invalid") === "true") {
    setStatus(
      bad.length > 0
        ? `Fix ${bad.length} issue${bad.length === 1 ? "" : "s"}: ${bad.slice(0, 3).join("; ")}${bad.length > 3 ? "…" : ""}`
        : "Fix the fields outlined in red before saving.",
      ERR,
    );
    focusFirstInvalidField(firstIssue);
    return;
  }
  // Strip whitespace + invisible zero-width characters (e.g. from Discord copy-paste).
  const password = getEditorPassword();
  if (!password) {
    // The popover itself asks (ruby field + action-specific hint); a toast would only repeat it.
    openStaffAuth({ invalid: true, action: deploy ? "deploy" : "save" });
    return;
  }
  const files = Object.keys(deltas);
  if (!deploy && files.length === 0) {
    setStatus("No changes to save.");
    return;
  }
  saveBtn.disabled = true;
  deployBtn.disabled = true;
  lockEditing(true);

  try {
    // Deploy-only: nothing changed, just rebuild + ship the current branch.
    if (deploy && files.length === 0) {
      setStatus("Triggering staging deploy…");
      const res = await fetch(`${WORKER_URL}/deploy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || data.error === "unauthorized") {
        handleStaffUnauthorized("deploy");
        setStatus("Deploy failed: wrong editor password — check Staff Auth (top right) and try again.", ERR);
        return;
      }
      let markWarning = "";
      if (res.ok && data.ok) {
        markStaffAuthVerified(password);
        closeStaffAuth();
        markWarning = await markSuggestionsApplied(password);
      }
      setStatus(
        !res.ok || !data.ok
          ? `Deploy failed: ${data.error || res.status}`
          : `Deploy triggered ✓ — staging rebuilds in a few minutes.${markWarning}`,
        !res.ok || !data.ok || markWarning ? ERR : "var(--ok)",
      );
      return;
    }

    const author = $("#author").value;
    let lastSha = "";
    let ctrConflicts = [];
    const savedFiles = [];
    let authVerified = false;
    const earlierText = () => (savedFiles.length > 0 ? ` (earlier files saved fine: ${savedFiles.join(", ")})` : "");
    /** Reports a failed save response; false when it was the password (no retry offered). */
    const reportSaveFailure = (what, res, data, detail = "") => {
      if (res.status === 401 || data.error === "unauthorized") {
        handleStaffUnauthorized(deploy ? "deploy" : "save");
        setStatus(
          `Save of ${what} failed: wrong editor password — check Staff Auth (top right) and try again${earlierText()}.`,
          ERR,
        );
        return false;
      }
      setStatus(`Save of ${what} failed: ${data.error || res.status}${detail}${earlierText()}`, ERR);
      return true;
    };
    /** Adopts one saved file: new baselines (custom trainers: server ids + conflicts). */
    const adoptSaved = (file, data) => {
      if (!authVerified) {
        authVerified = true;
        markStaffAuthVerified(password);
        closeStaffAuth();
      }
      lastSha = data.commit ? data.commit.slice(0, 7) : "";
      if (file === "custom-trainers") {
        // Adopt server-assigned ids + keep any conflicted trainers dirty.
        markCustomTrainersSaved(deltas[file], data);
        ctrConflicts = Array.isArray(data.conflicts) ? data.conflicts : [];
      } else {
        if (file === "custom-abilities") {
          rememberSavedCustomAbilities(deltas[file]);
        }
        markSaved(file);
      }
      savedFiles.push(file);
    };
    const postSave = async (file, wantDeploy) => {
      // Custom trainers carry per-trainer baseline hashes so the worker can detect
      // a teammate's concurrent edit (same-trainer conflict) and server-assign ids.
      const body = { password, file, delta: deltas[file], author, deploy: wantDeploy };
      if (file === "custom-trainers") {
        body.baselines = ctrBuildBaselines(deltas[file]);
      }
      const res = await fetch(`${WORKER_URL}/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      return { res, data };
    };
    // The Mode & Run Timeline's linked files (timeline overrides, balance, trainer frequency,
    // spawn window) land as ONE commit via /save-batch when more than one is dirty, so the
    // worker can check the merged timeline before anything is written.
    const batchFiles = BATCH_SAVE_FILES.filter(f => files.includes(f));
    const steps =
      batchFiles.length > 1
        ? [{ batch: batchFiles }, ...files.filter(f => !batchFiles.includes(f)).map(file => ({ file }))]
        : files.map(file => ({ file }));
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      // Only the LAST save triggers the (single) deploy.
      const wantDeploy = deploy && i === steps.length - 1;
      if (step.batch) {
        let batched = false;
        if (!saveBatchUnavailable) {
          setStatus(`Saving ${step.batch.join(", ")} as one commit (${i + 1}/${steps.length})…`);
          let res = null;
          let data = {};
          try {
            res = await fetch(`${WORKER_URL}/save-batch`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                password,
                author,
                files: Object.fromEntries(step.batch.map(f => [f, deltas[f]])),
                deploy: wantDeploy,
              }),
            });
            data = await res.json().catch(() => ({}));
          } catch (err) {
            if (!(err instanceof TypeError)) {
              throw err;
            }
            res = null; // network failure on /save-batch → fall back to one file at a time
          }
          if (!res || [404, 405, 501].includes(res.status)) {
            saveBatchUnavailable = true;
          } else if (!res.ok || !data.ok) {
            const issues = Array.isArray(data.issues) ? data.issues : [];
            const detail =
              issues.length > 0
                ? ` — ${issues
                    .slice(0, 3)
                    .map(x => x?.message || x?.code || String(x))
                    .join("; ")}${issues.length > 3 ? ` (+${issues.length - 3} more)` : ""}`
                : "";
            reportSaveFailure(step.batch.join(", "), res, data, detail);
            return;
          } else {
            for (const f of step.batch) {
              adoptSaved(f, data);
            }
            if (wantDeploy && !data.deployed) {
              setStatus(`Saved ✓ ${lastSha} but deploy failed: ${data.deployError || "unknown"}`, ERR);
              return;
            }
            batched = true;
          }
        }
        if (!batched) {
          // No /save-batch on this worker: save them in order, stopping at the first failure.
          for (let j = 0; j < step.batch.length; j++) {
            const file = step.batch[j];
            const fileDeploy = wantDeploy && j === step.batch.length - 1;
            setStatus(`Saving ${file} (${j + 1}/${step.batch.length}, one file at a time)…`);
            const { res, data } = await postSave(file, fileDeploy);
            if (!res.ok || !data.ok) {
              if (reportSaveFailure(file, res, data)) {
                appendRetryRemaining(deploy);
              }
              return;
            }
            adoptSaved(file, data);
            if (fileDeploy && !data.deployed) {
              setStatus(`Saved ✓ ${lastSha} but deploy failed: ${data.deployError || "unknown"}`, ERR);
              return;
            }
          }
        }
        continue;
      }
      const { file } = step;
      setStatus(`Saving ${file} (${i + 1}/${steps.length})…`);
      const { res, data } = await postSave(file, wantDeploy);
      if (!res.ok || !data.ok) {
        reportSaveFailure(file, res, data);
        return;
      }
      adoptSaved(file, data);
      if (wantDeploy && !data.deployed) {
        setStatus(`Saved ✓ ${lastSha} but deploy failed: ${data.deployError || "unknown"}`, ERR);
        return;
      }
    }
    const markWarning = ctrConflicts.length === 0 ? await markSuggestionsApplied(password) : "";
    render();
    if (ctrConflicts.length > 0) {
      // Partial success: the non-conflicting rest saved, but these trainers were
      // edited by someone else since load and stay DIRTY (reload to see theirs).
      const detail = ctrConflicts
        .slice(0, 3)
        .map(c => c.error || c.key)
        .join("; ");
      setStatus(
        `Saved ✓ ${lastSha}, but ${ctrConflicts.length} trainer(s) were rejected as conflicts and kept dirty: ${detail}${ctrConflicts.length > 3 ? "…" : ""}`,
        ERR,
      );
    } else {
      const savedText = deploy
        ? `Saved ✓ ${lastSha} — deploy triggered, live in a few minutes.`
        : `Saved ✓ ${lastSha} — click "Commit & Deploy" to apply it to staging.`;
      setStatus(`${savedText}${markWarning}`, markWarning ? ERR : "var(--ok)");
      window.erChangeHistory?.notifyLocalCommit?.(lastSha);
    }
  } catch (err) {
    setStatus(`Error: ${err}`, ERR);
  } finally {
    lockEditing(false);
    refreshChrome();
    deployBtn.disabled = false;
  }
}

function markSaved(file) {
  // Saved values are the new baseline: nothing before them can be undone.
  undoStack.length = 0;
  if (file === "egg-moves") {
    egg.baseline = JSON.parse(JSON.stringify(egg.current));
    committed = JSON.parse(JSON.stringify(egg.current));
  } else if (file === "species-tuning") {
    sp.baseline = JSON.parse(JSON.stringify(sp.current));
  } else if (file === "item-tuning") {
    item.baseline = JSON.parse(JSON.stringify(item.current));
  } else if (file === "trainer-tuning") {
    tr.baseline = JSON.parse(JSON.stringify(tr.current));
    trSets.baseline = JSON.parse(JSON.stringify(trSets.current));
  } else if (file === "balance-tuning") {
    bal.baseline = JSON.parse(JSON.stringify(bal.current));
  } else if (file === "learnsets") {
    learn.baseline = JSON.parse(JSON.stringify(learn.current));
  } else if (file === "tm-learnsets") {
    tms.baseline = JSON.parse(JSON.stringify(tms.current));
  } else if (file === "species-abilities") {
    abil.baseline = JSON.parse(JSON.stringify(abil.current));
  } else if (Object.hasOwn(STUDIO_BY_FILE, file)) {
    window[STUDIO_BY_FILE[file]]?.markSaved?.();
  } else if (file === "custom-trainers-config") {
    ctrConfig.baseline = JSON.parse(JSON.stringify(ctrConfig.current));
  }
}

/**
 * Adopt the worker's custom-trainers save response (Batch A multi-staff safety):
 *   - apply `idRemap` (server-assigned real ids) to the local edit state so the UI
 *     reflects the real id without a reload,
 *   - apply `keyRemap` (a NEW trainer whose provisional key collided with a
 *     teammate's was re-keyed to TRAINER_<realId> instead of rejected): rename the
 *     local entry's key so it stays in sync with the committed repo state,
 *   - for every SAVED (non-conflicted) trainer, advance its baseline AND the
 *     load-time CTR_LIVE snapshot (so the next save's baseline hash matches the
 *     new repo state), dropping deleted (null) keys,
 *   - leave every CONFLICTED trainer untouched: it stays DIRTY so the author can
 *     reload the teammate's version (or re-save after reconciling).
 */
function markCustomTrainersSaved(delta, data) {
  const idRemap = data?.idRemap && typeof data.idRemap === "object" ? data.idRemap : {};
  const keyRemap = data?.keyRemap && typeof data.keyRemap === "object" ? data.keyRemap : {};
  const conflicted = new Set((Array.isArray(data?.conflicts) ? data.conflicts : []).map(c => c.key));

  // Apply server-assigned ids to the live edit state (keyed by the ORIGINAL key,
  // which is still the local key at this point - re-keying happens next).
  for (const [key, realId] of Object.entries(idRemap)) {
    if (ctr.current[key] && typeof realId === "number") {
      ctr.current[key].id = realId;
    }
  }

  // Re-key any collided NEW trainer: rename origKey -> newKey in the live edit
  // state + keep the selection pointed at it. The baseline / CTR_LIVE snapshots are
  // (re)written under the NEW key by the delta loop below.
  for (const [origKey, newKey] of Object.entries(keyRemap)) {
    if (typeof newKey !== "string" || origKey === newKey) {
      continue;
    }
    if (ctr.current[origKey]) {
      ctr.current[newKey] = ctr.current[origKey];
      delete ctr.current[origKey];
    }
    delete ctr.baseline[origKey];
    delete CTR_LIVE[origKey];
    if (ctrSelected === origKey) {
      ctrSelected = newKey;
    }
  }

  for (const [key, value] of Object.entries(delta || {})) {
    if (conflicted.has(key)) {
      continue; // rejected by the worker -> keep the local edit DIRTY
    }
    if (value === null) {
      // Deletion committed.
      delete ctr.current[key];
      delete ctr.baseline[key];
      delete CTR_LIVE[key];
      if (ctrSelected === key) {
        ctrSelected = null;
      }
      continue;
    }
    // Saved (created/modified): the committed repo entry is the delta with the
    // final (possibly remapped) id, under the (possibly remapped) key. Advance
    // CTR_LIVE (raw, species by id) so a later save hashes the NEW repo state, and
    // snapshot the baseline as clean.
    const targetKey = typeof keyRemap[key] === "string" ? keyRemap[key] : key;
    const finalId = typeof idRemap[key] === "number" ? idRemap[key] : value.id;
    CTR_LIVE[targetKey] = { ...value, id: finalId };
    if (ctr.current[targetKey]) {
      ctr.baseline[targetKey] = JSON.parse(JSON.stringify(ctr.current[targetKey]));
    }
  }
}

// ---- Init ------------------------------------------------------------------------------
const fetchJson = (url, fallback) =>
  fetch(url)
    .then(r => (r.ok ? r.json() : fallback))
    .catch(() => fallback);

// ability-mechanics.json and ability-components.json are about 26 MB, so they load on first use.
let abilityData = null; // { mechanics, components } once fetched
let abilityDataPromise = null;
function loadAbilityData() {
  abilityDataPromise ||= Promise.all([
    fetchJson("./data/ability-mechanics.json", []),
    fetchJson("./data/ability-components.json", []),
  ]).then(([mechanics, components]) => {
    abilityData = { mechanics, components };
    if (window.erAbilityStudio?.available?.()) {
      window.erAbilityStudio.setRuleCatalogs(mechanics, components);
    }
    window.erItemStudio?.setAbilities?.(components);
    refreshChrome();
  });
  return abilityDataPromise;
}

/** A studio with custom-ability edits cannot validate them without the rule catalogs. */
async function loadAbilityDataIfStudioDirty() {
  if (!abilityData && window.erAbilityStudio?.available?.() && window.erAbilityStudio.dirtyCount() > 0) {
    await loadAbilityData();
  }
}

async function init() {
  try {
    const bust = `?t=${Date.now()}`;
    const [
      species,
      moves,
      items,
      trainers,
      knobs,
      eggLive,
      spLive,
      itemLive,
      trLive,
      balLive,
      monsLive,
      movesRich,
      abilsRich,
      lsData,
      tmData,
      abData,
      lsLive,
      tmLive,
      abLive,
      allSpeciesData,
      speciesFormsData,
      evosData,
      ctrLive,
      ctrConfigLive,
      trainerClassesData,
      bgmData,
      shinyEffectsData,
      trainerFxData,
      heldItemsData,
      challengeValuesData,
      challengePresetsData,
      trainerSpritesData,
      abilityPrimitivesData,
      customAbilitiesLive,
      customItemsLive,
      formulasData,
      observedData,
      abilityVocabularyData,
      abilityBlocksData,
      abilityGatesData,
      abilityInstancesData,
      itemVocabularyData,
      itemCatalogData,
      speciesStatsData,
      encounterCatalogData,
      customEncountersLive,
      moveVocabData,
      moveMechanicsData,
      customMovesLive,
      customConditionsLive,
      biomeCatalogData,
      biomeOverridesLive,
      preOverrideData,
      timelineCatalogData,
      timelineOverridesLive,
      retiredIds,
    ] = await Promise.all([
      fetch("./data/species.json").then(r => r.json()),
      fetch("./data/moves.json").then(r => r.json()),
      fetchJson("./data/items.json", []),
      fetchJson("./data/trainers.json", { frequencyDefaults: { elite: {}, hell: {} }, factorySpecies: [] }),
      fetchJson("./data/balance-knobs.json", []),
      // Live override files (resilient: missing on the branch → start empty).
      fetchJson(`${LIVE_BASE}/er-egg-moves.json${bust}`, {}),
      fetchJson(`${LIVE_BASE}/er-species-tuning.json${bust}`, {}),
      fetchJson(`${LIVE_BASE}/er-item-tuning.json${bust}`, {}),
      fetchJson(`${LIVE_BASE}/er-trainer-tuning.json${bust}`, {}),
      fetchJson(`${LIVE_BASE}/er-balance-tuning.json${bust}`, {}),
      fetchJson(`${LIVE_BASE}/er-custom-mons.json${bust}`, {}),
      // Pokedex editor: rich catalogs + per-species baseline data (keyed by speciesId).
      fetchJson("./data/moves-rich.json", []),
      fetchJson("./data/abilities-rich.json", []),
      fetchJson("./data/learnsets.json", {}),
      fetchJson("./data/tm-learnsets.json", {}),
      fetchJson("./data/species-abilities.json", {}),
      // Live Pokedex override files (resilient: missing → start from baseline).
      fetchJson(`${LIVE_BASE}/er-learnsets.json${bust}`, {}),
      fetchJson(`${LIVE_BASE}/er-tm-learnsets.json${bust}`, {}),
      fetchJson(`${LIVE_BASE}/er-species-abilities.json${bust}`, {}),
      // Pokedex editor: the FULL species universe (evolutions/forms) + evo graph.
      fetchJson("./data/all-species.json", []),
      // Exact form choices used only by Custom Trainer team/fusion selectors.
      fetchJson("./data/species-forms.json", []),
      fetchJson("./data/evolutions.json", {}),
      // Live custom-trainers override file (resilient: missing on the branch → empty).
      fetchJson(`${LIVE_BASE}/er-custom-trainers.json${bust}`, {}),
      // Live custom-trainer spawn-density config (resilient: missing → defaults).
      fetchJson(`${LIVE_BASE}/er-custom-trainers-config.json${bust}`, {}),
      // Trainer-class sprite catalog (generated). Fallback → static list below.
      fetchJson("./data/trainer-classes.json", []),
      // Battle-music catalog (generated). Fallback → empty (picker offers "(default)").
      fetchJson("./data/bgm.json", []),
      // Shiny Lab effect registry (generated). Fallback → empty (picker offers "(none)").
      fetchJson("./data/shiny-effects.json", { palette: [], surface: [], around: [] }),
      // Ghost Trainer FX aura catalog (generated). Fallback → empty (picker offers "(none)").
      fetchJson("./data/trainer-fx.json", []),
      // Held-item catalog (generated). Fallback → the curated HELD_ITEM_OPTIONS below.
      fetchJson("./data/held-items.json", []),
      // Challenge VALUE option lists (generated). Fallback → {} (value dropdown hides).
      fetchJson("./data/challenge-values.json", {}),
      // Named challenge presets (generated). Fallback → [] (preset picker hides).
      fetchJson("./data/challenge-presets.json", []),
      fetchJson(`${LIVE_BASE}/er-custom-trainer-sprites.json${bust}`, {}),
      fetchJson("./data/ability-primitives.json", null),
      fetchJson(`${LIVE_BASE}/er-custom-abilities.json${bust}`, {}),
      fetchJson(`${LIVE_BASE}/er-custom-items.json${bust}`, {}),
      fetchJson("./data/formulas.json", { operations: [], functions: [], formulas: [] }),
      fetchJson(BALANCE_OBSERVATIONS_URL, { windows: {} }),
      // Ability Studio block builder (generated from the game: triggers, conditions, effects, safety rules).
      // Missing files only switch the block builder off; the classic builder keeps working.
      fetchJson("./data/vocabulary.json", null),
      fetchJson("./data/blocks.json", null),
      fetchJson("./data/gates.json", null),
      fetchJson("./data/instances.json", null),
      fetchJson("./data/item-vocabulary.json", null),
      fetchJson("./data/item-catalog.json", null),
      fetchJson(SPECIES_STATS_URL, null),
      fetchJson("./data/encounter-catalog.json", null),
      fetchJson(`${LIVE_BASE}/er-custom-encounters.json${bust}`, {}),
      fetchJson("./data/move-vocabulary.json", null),
      fetchJson("./data/move-mechanics.json", null),
      fetchJson(`${LIVE_BASE}/er-custom-moves.json${bust}`, {}),
      fetchJson(`${LIVE_BASE}/er-custom-conditions.json${bust}`, {}),
      fetchJson("./data/biome-catalog.json", null),
      fetchJson(`${LIVE_BASE}/er-biome-overrides.json${bust}`, { schema: 1, meta: {}, biomes: {} }),
      fetchJson("./data/pokedex-pre-override.json", {}),
      fetchJson("./data/timeline-catalog.json", null),
      fetchJson(`${LIVE_BASE}/er-mode-timeline-overrides.json${bust}`, { schema: 1 }),
      fetchJson(`${LIVE_BASE}/er-retired-ids.json${bust}`, {}),
    ]);
    RETIRED_IDS = retiredIds;
    SPECIES = species;
    MOVES = moves;
    ITEMS = items;
    TRAINER_DEFAULTS = trainers.frequencyDefaults;
    FACTORY_SPECIES = trainers.factorySpecies;
    KNOBS = knobs;
    MONS_LIVE = monsLive;
    FORMULAS = formulasData;
    OBSERVED = observedData;

    // Seed balance-knob overrides from the live tuning file (only keys that
    // are still in the registry; map overrides keep just their own entries).
    for (const knob of KNOBS) {
      if (balLive[knob.key] !== undefined && balLive[knob.key] !== null) {
        bal.current[knob.key] = balLive[knob.key];
      }
    }
    bal.baseline = JSON.parse(JSON.stringify(bal.current));
    for (const m of MOVES) {
      MOVE_SET.add(m);
    }

    // Seed egg moves from the live file (pad to 4 slots for editing).
    for (const s of SPECIES) {
      egg.current[s.const] = (eggLive[s.const] || []).slice(0, 4);
    }
    egg.baseline = JSON.parse(JSON.stringify(egg.current));
    committed = JSON.parse(JSON.stringify(egg.current));

    // Pokedex editor: build rich catalogs + lookups, then seed learn/tm/ability
    // edit state from the baseline data, overlaid with any live override.
    MOVES_RICH = movesRich;
    ABILS_RICH = abilsRich.map(a => ({ ...a, hay: `${a.name} ${a.description}`.toLowerCase() }));
    // Pokedex universe = ALL species (evolutions/forms); fall back to the starter
    // list if the fuller dump isn't present yet. EVOS powers the chain navigator.
    POKEDEX_SPECIES = Array.isArray(allSpeciesData) && allSpeciesData.length > 0 ? allSpeciesData : SPECIES;
    TRAINER_SPECIES_FORMS = Array.isArray(speciesFormsData) ? speciesFormsData : [];
    EVOS = evosData && typeof evosData === "object" ? evosData : {};
    for (const m of MOVES_RICH) {
      moveById.set(m.id, m);
    }
    for (const a of ABILS_RICH) {
      abilById.set(a.id, a);
      abilIdByNormalizedName.set(a.name.trim().toLowerCase(), a.id);
    }
    // Snapshot pristine vocabulary option arrays once so Conditions Studio can mutate
    // abilityVocabularyData in-place whenever a custom Weather, Terrain, Status, or Hazard
    // is created/edited/deleted — immediately propagating to ALL studios with zero reload!
    const baseVocabOptions = new Map();
    if (abilityVocabularyData) {
      for (const sec of ["conditions", "effects"]) {
        for (const item of abilityVocabularyData[sec] || []) {
          for (const p of item.params || []) {
            if (Array.isArray(p.options) && p.options.length > 0) {
              baseVocabOptions.set(p, [...p.options]);
            }
          }
        }
      }
    }
    const syncCustomConditionsToStudios = catalog => {
      const map = catalog && typeof catalog === "object" ? catalog : {};
      window.erCustomConditionCatalog = map;
      const labels = {};
      const weatherKeys = [];
      const terrainKeys = [];
      const primaryStatusKeys = [];
      for (const bp of Object.values(map)) {
        if (!bp || typeof bp !== "object" || bp.enabled === false || !bp.enumKey) {
          continue;
        }
        labels[bp.enumKey] = bp.name || bp.enumKey;
        if (bp.kind === "weather") {
          weatherKeys.push(bp.enumKey);
        } else if (bp.kind === "terrain") {
          terrainKeys.push(bp.enumKey);
        } else if (bp.kind === "status" && bp.status?.mode !== "volatile") {
          primaryStatusKeys.push(bp.enumKey);
        }
      }
      window.erCustomConditionLabels = labels;
      for (const [param, orig] of baseVocabOptions.entries()) {
        let extra = null;
        if (orig.includes("SUNNY") && orig.includes("RAIN")) {
          extra = weatherKeys;
        } else if (orig.includes("MISTY") && orig.includes("ELECTRIC")) {
          extra = terrainKeys;
        } else if (orig.includes("BURN") && orig.includes("PARALYSIS")) {
          extra = primaryStatusKeys;
        }
        if (extra) {
          const seen = new Set(orig);
          param.options = [...orig, ...extra.filter(k => !seen.has(k))];
        }
      }
      window.erConditionStudio?.refreshVocabulary?.();
    };
    syncCustomConditionsToStudios(customConditionsLive);

    if (abilityPrimitivesData && window.erAbilityStudio) {
      window.erAbilityStudio.init({
        catalog: abilityPrimitivesData,
        abilities: ABILS_RICH,
        moves: MOVES_RICH,
        mechanics: abilityData?.mechanics,
        components: abilityData?.components,
        vocabulary: abilityVocabularyData,
        blocks: abilityBlocksData,
        gates: abilityGatesData,
        instances: abilityInstancesData,
        speciesAbilities: abData,
        species: POKEDEX_SPECIES,
        stats: speciesStatsData,
        blueprints: mergeRecentCustomAbilities(customAbilitiesLive),
        aiEndpoint: ABILITY_AI_URL,
        workerUrl: WORKER_URL,
        erAssetsIcons: CUSTOM_ITEM_ICONS,
        onItemIconPublished: entry => upsertCustomItemIcon(entry),
        loadSavedBlueprints: () => fetchJson(`${LIVE_BASE}/er-custom-abilities.json?t=${Date.now()}`, {}),
        community: communityMode?.enabled,
        callbacks: {
          onChange: refreshChrome,
          onCatalogChange: syncStudioAbilityCatalog,
          render,
        },
      });
    }
    if (window.erItemStudio) {
      loadCustomItemIconsManifest();
      window.erItemStudio.init({
        vocabulary: abilityVocabularyData,
        itemVocabulary: itemVocabularyData,
        itemCatalog: itemCatalogData,
        aiEndpoint: ABILITY_AI_URL,
        abilities: abilityData?.components,
        blocks: abilityBlocksData,
        gates: abilityGatesData,
        instances: abilityInstancesData,
        speciesAbilities: abData,
        species: POKEDEX_SPECIES,
        moves: MOVES_RICH,
        items: customItemsLive,
        workerUrl: WORKER_URL,
        erAssetsIcons: CUSTOM_ITEM_ICONS,
        onItemIconPublished: entry => upsertCustomItemIcon(entry),
        callbacks: {
          onChange: () => {
            syncCustomHeldItemsCatalog();
            refreshChrome();
          },
          render,
          getTierTotalWeight: tier => itemsTierStats()[tier]?.total || 0,
        },
      });
    }
    if (window.erEncounterStudio) {
      window.erEncounterStudio.init({
        aiEndpoint: ABILITY_AI_URL,
        catalog: encounterCatalogData,
        species: POKEDEX_SPECIES,
        moves: MOVES_RICH,
        abilities: ABILS_RICH,
        items: ITEMS,
        heldItems: Array.isArray(heldItemsData) ? heldItemsData : [],
        trainerClasses: Array.isArray(trainerClassesData) ? trainerClassesData : [],
        bgm: Array.isArray(bgmData) ? bgmData : [],
        encounters: customEncountersLive,
        getCustomItems: () => window.erItemStudio?.listItems?.() || [],
        getCustomAbilities: () => Object.values(customAbilitiesLive || {}),
        getCustomTrainers: () =>
          Object.entries(ctr.current || {}).map(([key, t]) => ({
            key,
            name: t?.name || key,
            spriteKey: t?.spriteKey || "",
          })),
        callbacks: {
          onChange: refreshChrome,
          render,
        },
      });
    }
    syncCustomMovesToEditor(customMovesLive);
    if (window.erMoveStudio) {
      window.erMoveStudio.init({
        moveVocab: moveVocabData,
        moveMechanics: moveMechanicsData,
        liveCustomMoves: customMovesLive,
        retiredId: retiredIds["custom-moves"],
        species: POKEDEX_SPECIES,
        abilityVocab: abilityVocabularyData,
        itemVocab: itemVocabularyData,
        itemCatalog: itemCatalogData,
        aiEndpoint: ABILITY_AI_URL,
        onDirtyChange: () => {
          syncCustomMovesToEditor(window.erMoveStudio?.getCatalog?.() || customMovesLive);
          refreshChrome();
        },
      });
    }
    if (window.erConditionStudio) {
      window.erConditionStudio.init({
        conditions: customConditionsLive,
        moves: MOVES_RICH,
        vocabulary: abilityVocabularyData,
        blocks: abilityBlocksData,
        gates: abilityGatesData,
        aiEndpoint: ABILITY_AI_URL,
        getCrossStudioCatalogs: () => ({
          abilities: Object.values(customAbilitiesLive || {}),
          items: window.erItemStudio?.listItems?.() || [],
          moves: window.erMoveStudio?.getAllMovesForPickers?.() || [],
          encounters: Object.values(customEncountersLive || {}),
        }),
        callbacks: {
          onCatalogChange: cat => {
            syncCustomConditionsToStudios(cat);
            window.erBiomeStudio?.refreshCrossStudio?.();
          },
          onChange: refreshChrome,
          render,
        },
      });
    }
    if (biomeCatalogData && window.erBiomeStudio) {
      window.erBiomeStudio.init({
        aiEndpoint: ABILITY_AI_URL,
        catalog: biomeCatalogData,
        overrides: biomeOverridesLive,
        species: POKEDEX_SPECIES,
        items: ITEMS,
        bgm: Array.isArray(bgmData) ? bgmData : [],
        encounterCatalog: encounterCatalogData,
        getCustomConditions: () => window.erCustomConditionCatalog || customConditionsLive || {},
        getCustomItems: () => window.erItemStudio?.listItems?.() || [],
        getCustomEncounters: () => Object.values(customEncountersLive || {}),
        getCustomTrainers: () => Object.values(ctr.current || {}),
        callbacks: {
          onChange: refreshChrome,
          render,
          openEncounter: encKey => {
            switchEditorTab("encounters");
            window.erEncounterStudio?.openEncounter?.(encKey);
            render();
          },
        },
      });
    }
    if (window.erChangeHistory) {
      window.erChangeHistory.init({
        workerUrl: WORKER_URL,
        getCatalogs: () => ({
          species: POKEDEX_SPECIES,
          moves: MOVES_RICH,
          customMoves: window.erMoveStudio?.getAllMovesForPickers?.() || [],
          abilities: window.erAbilityStudio?.getAbilityCatalog?.() || ABILS_RICH,
          items: ITEMS,
          customItems: window.erItemStudio?.listItems?.() || [],
          baseData: {
            abData,
            lsData,
            tmData,
            preOverride: preOverrideData || {},
            starterSpecies: SPECIES,
            biomes: encounterCatalogData?.biomes || [],
          },
        }),
        getAuth: () => ({
          author: ($("#author")?.value || "").trim(),
          password: getEditorPassword(),
        }),
        openAuthPopover: () => {
          const btn = $("#staff-auth-btn");
          if (btn && btn.getAttribute("aria-expanded") !== "true") {
            btn.click();
          }
        },
        setStatus: (msg, color) => setStatus(msg, color),
        navigateToEntity: entry => {
          if (!entry) {
            return;
          }
          const fk = entry.fileKey;
          const ek = entry.entityKey;
          if (
            fk === "species-tuning"
            || fk === "egg-moves"
            || fk === "learnsets"
            || fk === "tm-learnsets"
            || fk === "species-abilities"
            || fk === "custom-mons"
          ) {
            if (ek && spByConst.has(ek)) {
              pdSelected = ek;
            }
            switchEditorTab("pokedex");
            render();
            return;
          }
          if (fk === "custom-abilities") {
            switchEditorTab("abilities");
            window.erAbilityStudio?.setMode?.("studio");
            const numId = Number(entry.rawAfter?.id ?? entry.rawBefore?.id ?? ek);
            void loadAbilityData().then(() => {
              if (Number.isFinite(numId) && numId > 0) {
                window.erAbilityStudio?.openAbility?.(numId);
              }
              render();
            });
            return;
          }
          if (fk === "custom-items") {
            switchEditorTab("itemstudio");
            window.erItemStudio?.openItem?.(ek);
            render();
            return;
          }
          if (fk === "item-tuning") {
            switchEditorTab("items");
            const searchEl = $("#search");
            if (searchEl && entry.entityName) {
              searchEl.value = entry.entityName;
            }
            render();
            return;
          }
          if (fk === "custom-moves") {
            switchEditorTab("movestudio");
            window.erMoveStudio?.openMove?.(ek);
            render();
            return;
          }
          if (fk === "custom-conditions") {
            switchEditorTab("conditions");
            window.erConditionStudio?.openCondition?.(ek);
            render();
            return;
          }
          if (fk === "biome-overrides") {
            switchEditorTab("worldstudio");
            window.erBiomeStudio?.openBiome?.(ek);
            render();
            return;
          }
          if (fk === "mode-timeline-overrides") {
            switchEditorTab("timeline");
            render();
            return;
          }
          if (fk === "custom-encounters") {
            switchEditorTab("encounters");
            window.erEncounterStudio?.openEncounter?.(ek);
            render();
            return;
          }
          if (fk === "custom-trainers" || fk === "custom-trainers-config") {
            if (ek && ek !== "__root__" && ctr.current?.[ek]) {
              ctrSelected = ek;
            }
            switchEditorTab("customtrainers");
            render();
            return;
          }
          if (fk === "trainer-tuning") {
            switchEditorTab("trainers");
            render();
            return;
          }
          if (fk === "balance-tuning") {
            switchEditorTab("game");
            render();
          }
        },
        applyRevertResult: res => {
          if (!res || res.noop) {
            return;
          }
          const fk = res.fileKey;
          const ek = res.entityKey;
          const val = res.restoredData;
          if (fk === "custom-moves" && ek) {
            window.erMoveStudio?.applyExternalEntry?.(ek, val);
          } else if (fk === "custom-encounters" && ek) {
            window.erEncounterStudio?.applyExternalEntry?.(ek, val);
          } else if (fk === "custom-items" && ek) {
            window.erItemStudio?.applyExternalEntry?.(ek, val);
            syncCustomHeldItemsCatalog();
          } else if (fk === "species-tuning" && ek) {
            if (val && typeof val === "object" && sp.current?.[ek]) {
              const merged = { ...sp.current[ek], ...val };
              if (merged.name === null) {
                merged.name = spByConst.get(ek)?.name || "";
              }
              sp.current[ek] = merged;
              sp.baseline[ek] = JSON.parse(JSON.stringify(sp.current[ek]));
            } else {
              void init();
              return;
            }
          } else if (fk === "egg-moves" && ek) {
            if (Array.isArray(val)) {
              egg.current[ek] = val.slice();
              egg.baseline[ek] = val.slice();
              committed[ek] = val.slice();
            } else {
              void init();
              return;
            }
          } else if (fk === "learnsets" && ek && Array.isArray(val)) {
            learn.current[ek] = val.map(([l, m]) => [l, m]);
            learn.baseline[ek] = val.map(([l, m]) => [l, m]);
          } else if (fk === "tm-learnsets" && ek && Array.isArray(val)) {
            tms.current[ek] = val.slice();
            tms.baseline[ek] = val.slice();
          } else if (fk === "custom-trainers" && ek) {
            if (val === null) {
              delete ctr.current[ek];
              delete ctr.baseline[ek];
              delete CTR_LIVE[ek];
            } else if (val && typeof val === "object") {
              ctr.current[ek] = JSON.parse(JSON.stringify(val));
              ctr.baseline[ek] = JSON.parse(JSON.stringify(val));
              CTR_LIVE[ek] = JSON.parse(JSON.stringify(val));
            }
          } else if (fk === "balance-tuning" && val && typeof val === "object") {
            bal.current = JSON.parse(JSON.stringify(val));
            bal.baseline = JSON.parse(JSON.stringify(val));
          } else if (
            fk === "custom-abilities"
            || fk === "custom-mons"
            || fk === "species-abilities"
            || fk === "item-tuning"
            || fk === "mode-timeline-overrides"
          ) {
            // Clean full re-sync for deeply cross-referenced catalogs
            void init();
            return;
          }
          refreshChrome();
          render();
        },
      });
    }
    spByConst.clear();
    spById.clear();
    spByBattleIdentity.clear();
    spBySearchKey.clear();
    for (const s of POKEDEX_SPECIES) {
      spByConst.set(s.const, s);
      spById.set(s.id, s);
      spByBattleIdentity.set(battleIdentityKey(s.id, 0), s);
      registerSpeciesSearchEntry(s);
      const base = (lsData[s.id] || []).map(([lvl, mv]) => [lvl, mv]);
      learn.current[s.const] = Array.isArray(lsLive[s.const]) ? lsLive[s.const].map(([lvl, mv]) => [lvl, mv]) : base;
      const tmBase = (tmData[s.id] || []).slice();
      tms.current[s.const] = Array.isArray(tmLive[s.const]) ? tmLive[s.const].slice() : tmBase;
      const abBase = abData[s.id] || EMPTY_ABIL;
      // A live override may be PARTIAL (saves now carry only changed slots), so
      // merge it OVER the shipped base - each absent slot falls back to the
      // shipped value, mirroring what the game's override loader does. Seeding a
      // missing slot to 0 here would make the editor show (and a later save
      // re-write) NONE for an ability the user never touched.
      const o = abLive[s.const] && typeof abLive[s.const] === "object" ? abLive[s.const] : {};
      const oi = Array.isArray(o.innates) ? o.innates : abBase.innates || [0, 0, 0];
      abil.current[s.const] = {
        ability1: o.ability1 ?? abBase.ability1 ?? 0,
        ability2: o.ability2 ?? abBase.ability2 ?? 0,
        hidden: o.hidden ?? abBase.hidden ?? 0,
        innates: [oi[0] || 0, oi[1] || 0, oi[2] || 0],
      };
    }
    for (const form of TRAINER_SPECIES_FORMS) {
      if (!form?.const || !Number.isInteger(form.id) || !Number.isInteger(form.formIndex)) {
        continue;
      }
      spByConst.set(form.const, form);
      spByBattleIdentity.set(battleIdentityKey(form.id, form.formIndex), form);
      registerSpeciesSearchEntry(form);
      const base =
        spByConst.get(form.baseConst) || spByBattleIdentity.get(battleIdentityKey(form.id, 0)) || spById.get(form.id);
      const baseConst = base?.const;
      learn.current[form.const] = JSON.parse(JSON.stringify(learn.current[baseConst] || []));
      tms.current[form.const] = JSON.parse(JSON.stringify(tms.current[baseConst] || []));
      const formAbilities =
        form.abilities && typeof form.abilities === "object" ? form.abilities : abil.current[baseConst];
      abil.current[form.const] = {
        ability1: Number(formAbilities?.ability1) || 0,
        ability2: Number(formAbilities?.ability2) || 0,
        hidden: Number(formAbilities?.hidden) || 0,
        innates: [
          Number(formAbilities?.innates?.[0]) || 0,
          Number(formAbilities?.innates?.[1]) || 0,
          Number(formAbilities?.innates?.[2]) || 0,
        ],
      };
    }
    learn.baseline = JSON.parse(JSON.stringify(learn.current));
    tms.baseline = JSON.parse(JSON.stringify(tms.current));
    abil.baseline = JSON.parse(JSON.stringify(abil.current));

    // Trainer-class sprite catalog (generated). Fall back to the static curated
    // list (no sprite metadata → no preview) when the generated file is absent.
    TRAINER_CLASSES =
      Array.isArray(trainerClassesData) && trainerClassesData.length > 0
        ? trainerClassesData
        : TRAINER_CLASS_OPTIONS.map(name => ({ name, sprite: name.toLowerCase(), genders: false }));
    trainerClassByName.clear();
    for (const c of TRAINER_CLASSES) {
      trainerClassByName.set(c.name, c);
    }

    // Battle-music catalog: battle_* themes first, then everything else (each
    // group alpha-sorted) so the picker surfaces battle tracks up top.
    BGM_LIST = (Array.isArray(bgmData) ? bgmData : [])
      .filter(b => b && typeof b.key === "string")
      .map(b => ({ ...b, key: b.key, battle: b.battle === true }))
      .sort((a, b) => (a.battle === b.battle ? a.key.localeCompare(b.key) : a.battle ? -1 : 1));

    trainerSpriteByKey.clear();
    TRAINER_SPRITES = Object.entries(
      trainerSpritesData && typeof trainerSpritesData === "object" ? trainerSpritesData : {},
    )
      .filter(([key, value]) => /^[a-z0-9_]{2,64}$/.test(key) && value && typeof value === "object")
      .map(([key, value]) => ({ key, spriteKey: key, ...value }))
      .sort((a, b) => String(a.label || a.key).localeCompare(String(b.label || b.key)));
    for (const sprite of TRAINER_SPRITES) {
      trainerSpriteByKey.set(sprite.key, sprite);
    }

    // Shiny Lab effect registry: build the per-category lists + an id→entry index
    // (with its category) for the per-mon shiny picker and the preview swatch.
    const sd = shinyEffectsData && typeof shinyEffectsData === "object" ? shinyEffectsData : {};
    SHINY_EFFECTS = {
      palette: Array.isArray(sd.palette) ? sd.palette : [],
      surface: Array.isArray(sd.surface) ? sd.surface : [],
      around: Array.isArray(sd.around) ? sd.around : [],
    };
    shinyEffectById.clear();
    for (const category of ["palette", "surface", "around"]) {
      for (const e of SHINY_EFFECTS[category]) {
        if (e && typeof e.id === "string") {
          shinyEffectById.set(e.id, { ...e, category });
        }
      }
    }

    // Ghost Trainer FX aura catalog: the per-trainer sprite-effect picker options.
    TRAINER_FX = Array.isArray(trainerFxData) ? trainerFxData.filter(e => e && typeof e.id === "string") : [];
    trainerFxById.clear();
    for (const e of TRAINER_FX) {
      trainerFxById.set(e.id, e);
    }

    // Held-item catalog: the full grouped picker (booster/berry/gem/utility). Fall
    // back to the curated HELD_ITEM_OPTIONS (as "utility") when the generated file
    // is absent or malformed, so the picker is never empty.
    if (Array.isArray(heldItemsData) && heldItemsData.length > 0) {
      HELD_ITEMS = heldItemsData
        .filter(h => h && typeof h.key === "string" && h.key.length > 0)
        .map(h => ({
          key: h.key,
          label: typeof h.label === "string" && h.label ? h.label : prettify(h.key),
          category: typeof h.category === "string" && h.category ? h.category : "utility",
        }));
    }
    syncCustomHeldItemsCatalog(customItemsLive);

    // Challenge VALUE option lists: the per-kind human options for the value
    // dropdown. Keep only well-formed {value:number,label:string} arrays.
    if (challengeValuesData && typeof challengeValuesData === "object") {
      CHALLENGE_VALUES = {};
      for (const [kind, opts] of Object.entries(challengeValuesData)) {
        if (Array.isArray(opts)) {
          CHALLENGE_VALUES[kind] = opts.filter(o => o && typeof o.value === "number" && typeof o.label === "string");
        }
      }
    }

    // Named challenge presets: keep only well-formed {name,challenge,challengeValue}.
    if (Array.isArray(challengePresetsData)) {
      CHALLENGE_PRESETS = challengePresetsData.filter(
        p => p && typeof p.name === "string" && typeof p.challenge === "string" && typeof p.challengeValue === "number",
      );
    }

    // Egg-move source + factory-set index for the per-member legality/set helpers.
    EGG_MOVES_LIVE = eggLive && typeof eggLive === "object" ? eggLive : {};
    factoryByConst.clear();
    legalMovesCache.clear();
    for (const s of FACTORY_SPECIES) {
      if (s?.const) {
        factoryByConst.set(s.const, Array.isArray(s.setsDetail) ? s.setsDetail : []);
      }
    }

    // Seed custom trainers from the live file (species id → CONST for editing).
    // Requires spById to be populated (the POKEDEX_SPECIES loop above).
    CTR_LIVE = ctrLive && typeof ctrLive === "object" ? ctrLive : {};
    for (const [key, entry] of Object.entries(CTR_LIVE)) {
      if (entry && typeof entry === "object") {
        ctr.current[key] = ctrLiveToEdit(entry);
      }
    }
    ctr.baseline = JSON.parse(JSON.stringify(ctr.current));

    // Seed the global spawn-density config (normalized; missing file => defaults).
    const cfgLive = ctrConfigLive && typeof ctrConfigLive === "object" ? ctrConfigLive : {};
    ctrConfig.current = {
      windowSize: normalizeCtrWindowSize(cfgLive.windowSize),
      windowChancePct: normalizeCtrWindowChance(cfgLive.windowChancePct),
    };
    ctrConfig.baseline = JSON.parse(JSON.stringify(ctrConfig.current));

    // Seed species tuning: snapshot values overlaid with any live override.
    for (const s of SPECIES) {
      const o = spLive[s.const] || {};
      sp.current[s.const] = {
        eggTier: s.eggTier === null ? null : typeof o.eggTier === "number" ? o.eggTier : s.eggTier,
        cost: typeof o.cost === "number" ? o.cost : s.cost,
      };
    }
    for (const s of POKEDEX_SPECIES) {
      const o = spLive[s.const] || {};
      const base = Array.isArray(s.baseStats) && s.baseStats.length === 6 ? s.baseStats.slice() : null;
      const liveStats = Array.isArray(o.baseStats) && o.baseStats.length === 6 ? o.baseStats.slice() : null;
      const baseTypes = Array.isArray(s.types) && s.types.length > 0 ? s.types.map(t => String(t).toUpperCase()) : null;
      const liveTypes = Array.isArray(o.types) && o.types.length > 0 ? o.types.map(t => String(t).toUpperCase()) : null;
      const liveName = typeof o.name === "string" && o.name.trim() ? o.name.trim() : null;
      const baseName = typeof s.name === "string" ? s.name : "";
      const resolvedName = liveName || baseName;
      if (base || liveStats || baseTypes || liveTypes || resolvedName) {
        sp.current[s.const] = {
          ...(sp.current[s.const] || {}),
          ...(base || liveStats ? { baseStats: liveStats || base } : {}),
          ...(baseTypes || liveTypes ? { types: liveTypes || baseTypes } : {}),
          ...(resolvedName ? { name: resolvedName } : {}),
        };
      }
    }
    sp.baseline = JSON.parse(JSON.stringify(sp.current));

    // Seed item tuning the same way ("" = no weight override on a dynamic item).
    for (const it of ITEMS) {
      const o = itemLive[it.key] || {};
      item.current[it.key] = {
        tier: typeof o.tier === "string" ? o.tier : it.tier,
        weight: typeof o.weight === "number" ? o.weight : (it.weight ?? ""),
        ...(Object.hasOwn(ER_MAX_STACK_BASE, it.key)
          ? { maxStack: typeof o.maxStack === "number" ? o.maxStack : ER_MAX_STACK_BASE[it.key] }
          : {}),
      };
    }
    item.baseline = JSON.parse(JSON.stringify(item.current));

    // Seed trainer tuning ("" = no override, default applies).
    const freqOf = diff => ({
      trainerCadence:
        typeof trLive.frequency?.[diff]?.trainerCadence === "number" ? trLive.frequency[diff].trainerCadence : "",
      factoryTeamPct:
        typeof trLive.frequency?.[diff]?.factoryTeamPct === "number" ? trLive.frequency[diff].factoryTeamPct : "",
    });
    tr.current = {
      freq: { elite: freqOf("elite"), hell: freqOf("hell") },
      excluded: [...(trLive.sets?.factoryExcludeSpecies || [])].sort(),
    };
    tr.baseline = JSON.parse(JSON.stringify(tr.current));
    // Live factory-set overrides (only entries whose species we can show).
    for (const [c, sets] of Object.entries(trLive.sets?.factorySetOverrides || {})) {
      if (Array.isArray(sets)) {
        trSets.current[c] = sets.map(set => ({
          moves: [...(set.moves || []), "", "", "", ""].slice(0, 4),
          abilitySlot: set.abilitySlot ?? 0,
        }));
      }
    }
    trSets.baseline = JSON.parse(JSON.stringify(trSets.current));

    // Mode & Run Timeline: reads balance knobs, trainer frequency and the spawn window through
    // erAppBridge, so it initialises after those states are seeded above.
    if (timelineCatalogData && window.erTimelineStudio) {
      window.erTimelineStudio.init({
        aiEndpoint: ABILITY_AI_URL,
        catalog: timelineCatalogData,
        overrides: timelineOverridesLive,
        getCustomEncounters: () => Object.values(customEncountersLive || {}),
        getCustomTrainers: () => Object.values(ctr.current || {}),
        telemetryUrl: BALANCE_OBSERVATIONS_URL,
        callbacks: {
          onChange: refreshChrome,
          render,
          navigate: (tab, opts) => window.erAppBridge.navigate(tab, opts),
          openBiomeAtWave: (mode, wave) => {
            switchEditorTab("worldstudio");
            window.erBiomeStudio?.focusWave?.(mode, wave);
          },
        },
      });
      timelineCrossSig = timelineCrossStudioSig();
      timelineStudioReady = true;
    }

    // One shared datalist for all move inputs (light + searchable).
    const dl = document.createElement("datalist");
    dl.id = "moves-list";
    dl.innerHTML = MOVES.map(m => `<option value="${m}">${prettify(m)}</option>`).join("");
    document.body.appendChild(dl);
    // Ability names for the Add-a-Mon autocomplete.
    const adl = document.createElement("datalist");
    adl.id = "abilities-list";
    adl.innerHTML = fullAbilityCatalog()
      .map(a => `<option value="${esc(a.name)}"></option>`)
      .join("");
    document.body.appendChild(adl);
    // Custom Trainers: species picker (full universe). Trainer classes use a
    // closed select in the form so a display-only sprite label can never be
    // committed as a runtime TrainerType again.
    const sdl = document.createElement("datalist");
    sdl.id = "species-list";
    sdl.innerHTML = speciesDatalistOptionsHtml(
      [...POKEDEX_SPECIES, ...TRAINER_SPECIES_FORMS].sort((a, b) => a.name.localeCompare(b.name)),
    );
    document.body.appendChild(sdl);
    // NB: the held-item datalist (#helditems-list) is rendered INSIDE the Custom
    // Trainers section (heldItemsDatalistHtml) so it reflects the full grouped
    // HELD_ITEMS catalog loaded above — no global body-level datalist here.

    render();
    // Load success needs no toast (the sub-bar meta shows the counts); only the "Loading…" one goes.
    clearStatus();

    // Usage tiers: same nightly CDN JSON the game uses; "unranked" fallback.
    fetchJson(USAGE_TIERS_URL, null).then(data => {
      if (data && typeof data === "object" && data.lines) {
        usage.lines = data.lines;
        usage.loaded = true;
        if (activeTab === "eggmoves" || activeTab === "species" || activeTab === "pokedex") {
          render();
        }
      } else {
        usage.failed = true;
        if (activeTab === "pokedex") {
          render();
        }
      }
    });

    const content = $("#content");
    content.addEventListener("input", onInput);
    content.addEventListener("change", e => {
      if (activeTab === "conditions" && window.erConditionStudio?.handleInput?.(e)) {
        return;
      }
      if (activeTab === "worldstudio" && window.erBiomeStudio?.handleInput?.(e)) {
        return;
      }
      if (activeTab === "timeline" && window.erTimelineStudio?.handleInput?.(e)) {
        return;
      }
    });
    content.addEventListener("click", onClick);
    content.addEventListener("pointerdown", e => {
      if (activeTab === "customtrainers") {
        onCustomTrainerSpeciesPointerDown(e);
      }
    });
    content.addEventListener("keydown", e => {
      if (activeTab === "abilities" && window.erAbilityStudio?.handleKeyDown?.(e)) {
        return;
      }
      if (activeTab === "encounters" && window.erEncounterStudio?.handleKeyDown?.(e)) {
        return;
      }
      if (activeTab === "timeline" && window.erTimelineStudio?.handleKeydown?.(e)) {
        return;
      }
      if (activeTab === "customtrainers") {
        onCustomTrainerSpeciesKeyDown(e);
      }
    });
    // `change` fires once per completed edit (blur / pick from list) → one undo step,
    // and on the Trainers tab it refreshes the default/overridden badges.
    content.addEventListener("change", e => {
      if (activeTab === "itemstudio" && window.erItemStudio?.handleInput?.(e)) {
        return;
      }
      if (activeTab === "encounters" && window.erEncounterStudio?.handleInput?.(e)) {
        return;
      }
      if (activeTab === "movestudio" && window.erMoveStudio?.handleInput?.(e)) {
        return;
      }
      if (activeTab === "assets" && e.target.id === "asset-media-file") {
        onMediaFileChange(e.target);
        return;
      }
      if (activeTab === "assets" && e.target.id?.startsWith("asset-file-")) {
        void onAssetFileChange(e.target);
        return;
      }
      if (activeTab === "customtrainers" && onCustomTrainerChange(e.target)) {
        return;
      }
      if (e.target.classList.contains("slot")) {
        pushUndoIfChanged(e.target.dataset.const);
      } else if (e.target.id === "mon-file-front") {
        readMonSpriteFile(e.target, "front");
      } else if (e.target.id === "mon-file-back") {
        readMonSpriteFile(e.target, "back");
      } else if (e.target.id === "mon-file-shinyf") {
        readMonSpriteFile(e.target, "shinyFront");
      } else if (e.target.id === "mon-file-shinyb") {
        readMonSpriteFile(e.target, "shinyBack");
      } else if (e.target.classList.contains("set-move") || e.target.classList.contains("set-slot")) {
        normalizeSetOverride(e.target.dataset.setconst);
        fxCommitUndo(fxMoveUndoLabel(e.target));
        fxRenderKeepFocus();
      } else if (e.target.classList.contains("tr-knob")) {
        fxCommitUndo(
          `${e.target.dataset.diff === "hell" ? "Hell" : "Elite"} ${FX_KNOBS[e.target.dataset.knob]?.label.toLowerCase()}`,
        );
        fxRenderKeepFocus();
      } else if (
        e.target.classList.contains("bal-num")
        || e.target.classList.contains("bal-text")
        || e.target.classList.contains("bal-map")
        || e.target.classList.contains("ls-level")
      ) {
        // .ls-level: re-render to re-sort rows by their new level (on blur/commit).
        render();
      }
    });

    // ---- Pokedex tabs: ability combobox open/close + move drag-and-drop -----
    content.addEventListener("focusin", e => {
      if (e.target.classList?.contains("abil-input")) {
        openAbilDrop(e.target.dataset.slot, e.target.value);
      }
      if (
        e.target.classList
        && (e.target.classList.contains("ctr-species") || e.target.classList.contains("ctr-fusion-species"))
      ) {
        openCtrSpeciesDrop(e.target);
      }
    });
    content.addEventListener("focusout", e => {
      if (e.target.closest?.(".as-runtime-search") && !e.relatedTarget?.closest?.(".as-runtime-search")) {
        window.erAbilityStudio?.closeRuntimeMoveSearch?.();
      }
      // Delay so a click on an option registers before the dropdown closes.
      if (e.target.classList?.contains("abil-input")) {
        setTimeout(closeAbilDrops, 150);
      }
      if (
        e.target.classList
        && (e.target.classList.contains("ctr-species") || e.target.classList.contains("ctr-fusion-species"))
      ) {
        setTimeout(closeCtrSpeciesDrops, 150);
      }
    });
    let dragMoveId = null;
    content.addEventListener("dragstart", e => {
      if (
        activeTab === "abilities"
        && window.erAbilityStudio?.mode?.() === "studio"
        && window.erAbilityStudio.handleDragStart?.(e)
      ) {
        return;
      }
      const pal = e.target.closest?.(".pal-move");
      if (pal) {
        dragMoveId = Number(pal.dataset.moveid);
        e.dataTransfer.effectAllowed = "copy";
      }
    });
    content.addEventListener("dragover", e => {
      if (
        activeTab === "abilities"
        && window.erAbilityStudio?.mode?.() === "studio"
        && window.erAbilityStudio.handleDragOver?.(e)
      ) {
        return;
      }
      const zone = e.target.closest?.("[data-drop]");
      if (zone && dragMoveId !== null) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        zone.classList.add("drag");
      }
    });
    content.addEventListener("dragleave", e => {
      const zone = e.target.closest?.("[data-drop]");
      if (zone) {
        zone.classList.remove("drag");
      }
    });
    content.addEventListener("drop", e => {
      if (
        activeTab === "abilities"
        && window.erAbilityStudio?.mode?.() === "studio"
        && window.erAbilityStudio.handleDrop?.(e)
      ) {
        return;
      }
      const zone = e.target.closest?.("[data-drop]");
      if (zone && dragMoveId !== null) {
        e.preventDefault();
        zone.classList.remove("drag");
        pdAddMove(dragMoveId);
        dragMoveId = null;
      }
    });
    content.addEventListener("dragend", e => {
      if (activeTab === "abilities" && window.erAbilityStudio?.mode?.() === "studio") {
        window.erAbilityStudio.handleDragEnd?.(e);
      }
    });
    $("#search").addEventListener("input", render);
    $("#sort").addEventListener("change", render);
    document.querySelectorAll("nav.tabs button[data-tab]").forEach(b =>
      b.addEventListener("click", () => {
        switchEditorTab(b.dataset.tab);
      }),
    );
    initBattleFrontierChrome();
    saveBtn.addEventListener("click", () => commit({ deploy: false }));
    deployBtn.addEventListener("click", () => commit({ deploy: true }));
    undoBtn.addEventListener("click", undo);
  } catch (err) {
    setStatus(`Failed to load data: ${err}`, ERR);
  }
}

// =============================================================================
// TOURNAMENTS tab (P3 admin ops). Talks DIRECTLY to the er-telemetry tournament
// routes (a SEPARATE worker from er-editor-api). Those routes authenticate with
// the game's session token (HMAC), NOT the editor password, and gate admin
// actions by the TOURNAMENT_ADMIN_UIDS allowlist off the token uid. The editor
// page has no session token of its own, so — per the design handoff's "worst case
// a token field" — the admin pastes their game session token here (persisted in
// localStorage) and it is sent as `Authorization: Bearer <token>`. CORS on
// er-telemetry allows any origin, so this cross-origin call works from the SPA.
// Self-contained: builds its own DOM + listeners each render; does not touch the
// egg-move/save pipeline.
// =============================================================================

const TOURNAMENT_URL = "https://er-telemetry.heraklines.workers.dev";
const TOUR_TOKEN_KEY = "er-tournament-token";

const tourState = {
  list: null, // cached /tournament/list result
  detail: null, // the selected tournament's full view (with bracket)
  selectedId: null,
  loading: false,
  error: null,
};

function tourToken() {
  return localStorage.getItem(TOUR_TOKEN_KEY) || "";
}

function tEsc(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}

/**
 * Call an er-telemetry tournament route. Admin auth is the shared EDITOR PASSWORD (the top-right
 * field the whole team already uses to save) sent as `X-Editor-Auth` — the PRIMARY path. A pasted
 * game session token (Bearer) is an optional alternative/addition (attributes the organizer to your
 * account). Either credential authorizes admin actions. Throws on !ok.
 */
async function tourApi(path, { method = "GET", body } = {}) {
  const token = tourToken();
  const editorPw = getEditorPassword();
  if (!editorPw && !token) {
    throw new Error("Enter the editor password (top right) — or paste a game session token below.");
  }
  const headers = {};
  if (editorPw) {
    headers["X-Editor-Auth"] = editorPw;
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${TOURNAMENT_URL}${path}`, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-json (auth text) */
  }
  if (!res.ok) {
    throw new Error(data?.error || `${res.status} ${res.statusText}`);
  }
  return data;
}

function tourRelTime(ms) {
  if (typeof ms !== "number") {
    return "never";
  }
  const d = Math.max(0, Date.now() - ms);
  if (d < 60_000) {
    return "just now";
  }
  const m = Math.floor(d / 60_000);
  if (m < 60) {
    return `${m}m ago`;
  }
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

async function tourLoadList() {
  tourState.loading = true;
  tourState.error = null;
  render();
  try {
    const data = await tourApi("/tournament/list");
    tourState.list = data.tournaments || [];
  } catch (e) {
    tourState.error = e.message || String(e);
    tourState.list = [];
  } finally {
    tourState.loading = false;
    render();
  }
}

async function tourLoadDetail(id) {
  tourState.loading = true;
  tourState.error = null;
  tourState.selectedId = id;
  render();
  try {
    const data = await tourApi(`/tournament/bracket?id=${encodeURIComponent(id)}`);
    tourState.detail = data.tournament;
  } catch (e) {
    tourState.error = e.message || String(e);
    tourState.detail = null;
  } finally {
    tourState.loading = false;
    render();
  }
}

/** Run an async action, surface errors, then reload the current view. */
async function tourAction(fn, reload = "detail") {
  try {
    setStatus("Working…");
    await fn();
    setStatus("Done ✓", "var(--ok)");
    if (reload === "detail" && tourState.selectedId) {
      await tourLoadDetail(tourState.selectedId);
    } else {
      await tourLoadList();
    }
  } catch (e) {
    tourState.error = e.message || String(e);
    setStatus(tourState.error, ERR);
    render();
  }
}

function renderTournaments(root) {
  const pw = Boolean(getEditorPassword());
  const tok = Boolean(tourToken());
  const auth = `<div class="tr-auth">
      <span class="tr-auth-state${pw || tok ? " is-ok" : ""}" data-tip-title="Tournament admin auth" data-tip="The editor password (top right) authorizes tournament admin. A pasted game session token is an optional alternative that attributes the organizer to your account.">${pw ? "Editor password set" : tok ? "Session token set" : "No credentials yet"}</span>
      <input id="tour-token" type="password" class="bf-input is-sm" placeholder="Optional game session token" aria-label="Optional game session token" autocomplete="off" spellcheck="false" value="${tEsc(tourToken())}" />
      <button type="button" class="bf-btn is-sm" id="tour-refresh" data-tour-refresh>↻ Refresh</button>
    </div>`;
  const head = `<header class="tr-head"><div><span class="bf-kicker">Game &amp; Balance</span><h2 class="bf-title">Tournaments admin</h2><p class="tr-sub">Create brackets, seed entrants, settle disputes and grant rewards on the tournament worker.</p></div>${auth}</header>`;
  // Signed out is the normal first state, not a failure: say what unlocks the worker, in info tone.
  const signedOut = !pw && !tok;
  const err = tourState.error
    ? signedOut
      ? '<div class="tr-alert is-info" role="status"><b>Signed out.</b> Enter the editor password (top right), or paste a game session token in the field above, to load and create tournaments.</div>'
      : `<div class="tr-alert" role="alert"><b>Tournament worker:</b> ${tEsc(tourState.error)}</div>`
    : "";
  const body =
    tourState.selectedId && tourState.detail
      ? tourDetailHtml(tourState.detail)
      : `<div class="tr-grid">${tourListHtml()}<details class="tr-card tr-create" open><summary class="tr-card-h"><h3>Create tournament</h3><span class="tr-hint">Players register from the in-game board.</span></summary>${tourFormHtml("tc")}</details></div>`;
  const n = tourState.list?.length;
  const meta = signedOut
    ? "Signed out · tournament worker locked"
    : tourState.error
      ? "Tournament worker unreachable"
      : n === undefined
        ? "Tournaments not loaded yet"
        : `${n} tournament${n === 1 ? "" : "s"}`;
  root.innerHTML = `${pillarSubbarHtml("game", { meta })}<div class="tour-wrap">${head}${err}${body}</div>`;
  tourBind(root);
}

/** Create (`tc`) and edit (`te`) share one form; `t` pre-fills the edit form. */
function tourFormHtml(p, t) {
  const closeVal = t?.closeAt
    ? new Date(t.closeAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    : "";
  const opts = (map, cur) =>
    Object.entries(map)
      .map(([v, label]) => `<option value="${v}"${cur === v ? " selected" : ""}>${label}</option>`)
      .join("");
  return `<div class="tr-form">
      <div class="tr-fields">
        <label class="tr-field is-wide"><span>Name</span><input type="text" class="bf-input" id="${p}-name" placeholder="Continental Masters" value="${tEsc(t?.name ?? "")}" /></label>
        <label class="tr-field"><span>Entrant cap</span><span class="tr-in"><input type="number" class="bf-input is-num" id="${p}-cap" min="2" max="64" value="${t?.maxEntrants ?? 32}" /><em>2–64</em></span></label>
        <label class="tr-field"><span>Round window</span><span class="tr-in"><input type="number" class="bf-input is-num" id="${p}-window" min="8" max="48" value="${t ? Math.round((t.roundWindowMs || 0) / 3600000) : 24}" /><em>h · 8–48</em></span></label>
        <label class="tr-field is-wide"><span>Registration closes</span><input type="datetime-local" class="bf-input" id="${p}-closeat" value="${closeVal}" /></label>
        <label class="tr-field"><span>Battle</span><select class="bf-select" id="${p}-battle">${opts(TOUR_BATTLE, t?.battleFormat ?? "singles")}</select></label>
        <label class="tr-field"><span>Series</span><select class="bf-select" id="${p}-series">${opts(TOUR_SERIES, t?.seriesFormat ?? "single")}</select></label>
      </div>
      ${tourRewardFieldsHtml(p, t?.rewardPool)}
      <div class="tr-form-foot"><button type="button" class="bf-btn is-primary" id="${p === "tc" ? "tour-create" : "tour-edit"}"${getEditorPassword() || tourToken() ? "" : ' disabled data-tip="Enter the editor password (top right) or a game session token first"'}>${p === "tc" ? "Create tournament" : "Save edits"}</button></div>
    </div>`;
}

// Reward pool editor — TYPE-SELECTABLE rows (shiny chosen / shiny random / lab effect / candies /
// currency / item), each mapping onto the settlement mutation vocabulary the tournament worker
// accepts. Prefix `p` differs for create (tc) vs edit (te).
const TOUR_REWARD_PLACES = [
  ["champion", "Champion"],
  ["runnerUp", "Runner-up"],
  ["semifinalist", "Semifinalists"],
];
const TOUR_ROWS_PER_PLACE = 4;
// Which fields each reward TYPE uses (drives per-row show/hide + serialization).
const TOUR_REWARD_FIELDS = {
  "shiny-chosen": ["species", "tier"],
  "shiny-random": ["tier", "unowned", "pool"],
  "lab-effect": ["species", "effect"],
  candies: ["species", "amount"],
};

/** Build the grouped shiny-lab effect <option> list; each value encodes `category:index` (1-based). */
function tourEffectOptions(selected) {
  const group = (cat, list) => {
    if (!list || list.length === 0) {
      return "";
    }
    const opts = list
      .map((e, i) => {
        const val = `${cat}:${i + 1}`;
        return `<option value="${val}"${val === selected ? " selected" : ""}>${tEsc(e.label || e.id)}</option>`;
      })
      .join("");
    return `<optgroup label="${cat}">${opts}</optgroup>`;
  };
  return (
    `<option value="">— pick effect —</option>`
    + group("palette", SHINY_EFFECTS.palette)
    + group("surface", SHINY_EFFECTS.surface)
    + group("around", SHINY_EFFECTS.around)
  );
}

/** Map an existing mutation to a {type, species, tier, unowned, pool, effect, amount, item, count} row model. */
function tourMutToRow(m) {
  switch (m?.kind) {
    case "grantShinyChosen":
      return { type: "shiny-chosen", species: m.speciesId, tier: m.tier };
    case "grantShinyRandom":
      return { type: "shiny-random", tier: m.tier, unowned: m.unownedOnly, pool: (m.speciesPool || []).join(",") };
    case "grantLabEffect":
      return { type: "lab-effect", species: m.speciesId, effect: `${m.category}:${m.effectIndex}` };
    case "grantCandy":
      return { type: "candies", species: m.speciesId, amount: m.candy };
    default:
      return { type: "" };
  }
}

/** One reward row (all fields present; JS toggles visibility by the selected type). Empty rows stay hidden until "Add reward". */
function tourRewardRowHtml(p, place, idx, row, hidden) {
  const id = f => `${p}-rw-${place}-${idx}-${f}`;
  const typeOpt = (v, label) => `<option value="${v}"${row.type === v ? " selected" : ""}>${label}</option>`;
  return `
    <div class="tour-reward-row" data-rwrow="${p}-${place}-${idx}"${hidden ? " hidden" : ""}>
      <select class="rw-type bf-select is-sm" id="${id("type")}" aria-label="Reward type">
        ${typeOpt("", "— none —")}
        ${typeOpt("shiny-chosen", "Shiny (chosen)")}
        ${typeOpt("shiny-random", "Shiny (random)")}
        ${typeOpt("lab-effect", "Shiny-lab effect")}
        ${typeOpt("candies", "Candies")}
      </select>
      <span data-f="species"><input type="number" class="bf-input is-sm is-num" min="0" placeholder="species id" aria-label="Species id" id="${id("species")}" value="${tEsc(row.species ?? "")}" /></span>
      <span data-f="tier"><select class="bf-select is-sm" id="${id("tier")}" aria-label="Shiny tier">
        <option value="1"${row.tier === 1 ? " selected" : ""}>T1</option>
        <option value="2"${row.tier === 2 ? " selected" : ""}>T2</option>
        <option value="3"${row.tier === 3 ? " selected" : ""}>T3</option>
        <option value="4"${row.tier === 4 ? " selected" : ""}>Black (T4)</option>
      </select></span>
      <span data-f="unowned"><label class="tr-check"><input type="checkbox" id="${id("unowned")}"${row.unowned ? " checked" : ""} /> unowned only</label></span>
      <span data-f="pool"><input type="text" class="bf-input is-sm" placeholder="pool ids (opt)" aria-label="Species pool ids" id="${id("pool")}" value="${tEsc(row.pool ?? "")}" /></span>
      <span data-f="effect"><select class="bf-select is-sm" id="${id("effect")}" aria-label="Shiny-lab effect">${tourEffectOptions(row.effect || "")}</select></span>
      <span data-f="amount"><input type="number" class="bf-input is-sm is-num" min="0" placeholder="amount" aria-label="Candy amount" id="${id("amount")}" value="${tEsc(row.amount ?? "")}" /></span>
      <span data-f="count"><input type="number" class="bf-input is-sm is-num" min="1" placeholder="×" aria-label="Count" id="${id("count")}" value="${tEsc(row.count ?? "")}" /></span>
      <button type="button" class="tr-rw-del" data-rw-del aria-label="Remove this reward" data-tip="Remove this reward">×</button>
    </div>`;
}

function tourRewardFieldsHtml(p, pool) {
  const placeBlock = (place, label, n) => {
    const muts = ((pool || []).find(e => e.place === place)?.mutations || []).map(tourMutToRow);
    const filled = muts.filter(m => m.type).length;
    const rows = [];
    for (let i = 0; i < TOUR_ROWS_PER_PLACE; i++) {
      rows.push(tourRewardRowHtml(p, place, i, muts[i] || { type: "" }, i >= filled));
    }
    return `<div class="tour-reward-place" data-rwplace="${p}-${place}"><div class="tr-place-h"><span class="tr-medal tr-medal-${n}">${n === 3 ? "3–4" : n}</span><b>${label}</b><span class="tr-place-none"${filled ? " hidden" : ""}>No reward</span></div>${rows.join("")}<button type="button" class="tr-rw-add" data-rw-add${filled >= TOUR_ROWS_PER_PLACE ? " disabled" : ""}>+ Add reward</button></div>`;
  };
  return `
    <fieldset class="tr-rewards">
      <legend>Reward pool <span>delivered on the winners' next login sweep</span></legend>
      ${TOUR_REWARD_PLACES.map(([pl, lbl], i) => placeBlock(pl, lbl, i + 1)).join("")}
    </fieldset>`;
}

/** Show only the fields the selected reward TYPE uses (called on render + on every type change). */
function tourSyncRewardRow(rowEl) {
  const type = rowEl.querySelector(".rw-type")?.value || "";
  const fields = TOUR_REWARD_FIELDS[type] || [];
  rowEl.querySelectorAll("[data-f]").forEach(span => {
    span.style.display = fields.includes(span.dataset.f) ? "" : "none";
  });
}

/** Read the reward rows for prefix `p` into a RewardPool array of the settlement mutation vocabulary. */
function tourReadRewardPool(root, p) {
  const q = (place, idx, f) => root.querySelector(`#${p}-rw-${place}-${idx}-${f}`);
  const numOf = el => (el && el.value !== "" ? Number(el.value) : 0);
  const pool = [];
  for (const [place] of TOUR_REWARD_PLACES) {
    const muts = [];
    for (let i = 0; i < TOUR_ROWS_PER_PLACE; i++) {
      const type = q(place, i, "type")?.value || "";
      if (!type) {
        continue;
      }
      const species = numOf(q(place, i, "species"));
      const tier = Number(q(place, i, "tier")?.value) || 1;
      if (type === "shiny-chosen" && species > 0) {
        muts.push({ kind: "grantShinyChosen", speciesId: species, tier });
      } else if (type === "shiny-random") {
        const poolIds = (q(place, i, "pool")?.value || "")
          .split(",")
          .map(s => Number(s.trim()))
          .filter(n => Number.isFinite(n) && n > 0);
        muts.push({
          kind: "grantShinyRandom",
          tier,
          unownedOnly: !!q(place, i, "unowned")?.checked,
          speciesPool: poolIds,
        });
      } else if (type === "lab-effect" && species > 0) {
        const [cat, idx] = (q(place, i, "effect")?.value || "").split(":");
        if (cat && idx) {
          muts.push({ kind: "grantLabEffect", speciesId: species, category: cat, effectIndex: Number(idx) });
        }
      } else if (type === "candies" && species > 0) {
        muts.push({ kind: "grantCandy", speciesId: species, candy: numOf(q(place, i, "amount")) });
      }
    }
    if (muts.length > 0) {
      pool.push({ place, mutations: muts });
    }
  }
  return pool;
}

const TOUR_STATES = {
  registration: ["Registration", "is-ok"],
  in_progress: ["In progress", "is-warn"],
  complete: ["Complete", "is-info"],
  cancelled: ["Cancelled", "is-danger"],
};
const TOUR_BATTLE = { singles: "Singles", doubles: "Doubles", triples: "Triples" };
const TOUR_SERIES = { single: "Single game", bo3: "Best of 3", bo5: "Best of 5" };

function tourStateBadge(state) {
  const [label, cls] = TOUR_STATES[state] || [state || "unknown", ""];
  return `<span class="bf-badge tour-state ${cls}">${tEsc(label)}</span>`;
}

function tourFormatText(t) {
  const battle = TOUR_BATTLE[t.battleFormat] || t.battleFormat || "Singles";
  const series = TOUR_SERIES[t.seriesFormat] || t.seriesFormat || "Single game";
  return `${battle} · ${series}`;
}

function tourListHtml() {
  const list = tourState.list;
  const count = list ? `<span class="bf-count">${list.length}</span>` : "";
  let body = "";
  if (tourState.loading && !list) {
    body =
      '<div class="tr-skels" aria-label="Loading tournaments"><span class="bf-skel"></span><span class="bf-skel"></span><span class="bf-skel"></span></div>';
  } else if (!list) {
    body = `<div class="bf-empty tr-empty"><img src="./assets/ui/nav-trainers.webp" alt="" width="40" height="40" /><b>Not loaded yet</b><span>Tournaments live on the tournament worker. Load them with the editor password set (top right).</span><button type="button" class="bf-btn is-sm" data-tour-refresh>Load tournaments</button></div>${tourGhostHtml()}`;
  } else if (list.length === 0) {
    body = `<div class="bf-empty tr-empty"><img src="./assets/ui/nav-trainers.webp" alt="" width="40" height="40" /><b>No tournaments yet</b><span>Create the first one with the form — players register from the in-game board.</span></div>${tourGhostHtml()}`;
  } else {
    body = `<div class="tour-list">${list
      .map(t => {
        const cap = Math.max(1, Number(t.maxEntrants) || 1);
        const fill = Math.min(100, Math.round(((Number(t.entrantCount) || 0) / cap) * 100));
        const wait = (t.waitlist || []).length;
        const meta = `${tourFormatText(t)}${wait ? ` · ${wait} on waitlist` : ""}`;
        // One-line meta (full text in the tip); the champion sits under the state badge so every row keeps one height.
        return `<button type="button" class="tour-item" data-tour-open="${tEsc(t.id)}">
          <span class="tr-item-main"><b>${tEsc(t.name)}</b><span class="tr-item-meta" data-tip="${tEsc(meta)}">${tEsc(meta)}</span></span>
          <span class="tr-item-cap"><span class="tr-meter" aria-hidden="true"><i style="width:${fill}%"></i></span><span>${t.entrantCount} / ${t.maxEntrants} entrants</span></span>
          <span class="tr-item-state">${tourStateBadge(t.state)}${t.champion ? `<small class="tr-item-champ" data-tip="Champion">♛ ${tEsc(t.champion)}</small>` : ""}</span>
        </button>`;
      })
      .join("")}</div>${tourSeasonHtml(list)}`;
  }
  return `<section class="tr-card tr-list-card"><header class="tr-card-h"><h3>Tournaments</h3>${count}</header>${body}</section>`;
}

/** Footer tally under the list: tournaments per state and entrants across the board. */
function tourSeasonHtml(list) {
  const entrants = list.reduce((n, t) => n + (Number(t.entrantCount) || 0), 0);
  const stats = Object.entries(TOUR_STATES)
    .map(([state, [label, cls]]) => {
      const n = list.filter(t => t.state === state).length;
      return n ? `<span class="tr-season-stat ${cls}"><b>${n}</b>${tEsc(label)}</span>` : "";
    })
    .join("");
  return `<footer class="tr-season" aria-label="Tournament summary">${stats}<span class="tr-season-stat is-total"><b>${entrants.toLocaleString()}</b>entrants</span></footer>`;
}

/** Preview of what a tournament card holds, shown while there are none (values "—", actions disabled). */
function tourGhostHtml() {
  const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  return `<div class="tr-ghost" aria-label="Preview of a tournament card">
    <div class="tr-ghost-h"><b>Your first tournament</b><span class="bf-badge">Draft</span></div>
    <dl class="tr-facts">${row("Dates", "Registration closes —")}${row("Bracket &amp; ruleset", "— entrants · — battle · — series")}${row("Status", "—")}</dl>
    <div class="tour-actions"><button type="button" class="bf-btn is-sm" disabled data-tip="Available once the tournament exists">Close registration + generate</button><button type="button" class="bf-btn is-sm" disabled data-tip="Available after the final">Grant rewards</button></div>
  </div>`;
}

function tourDetailHtml(t) {
  const b = t.bracket;
  const closeAt = t.closeAt
    ? new Date(t.closeAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "—";
  const wait = (t.waitlist || []).length;
  const fact = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const facts = `<dl class="tr-facts">
      ${fact("Entrants", `${(t.entrants || []).length} / ${t.maxEntrants}${wait ? ` · +${wait} waitlist` : ""}`)}
      ${fact("Format", tEsc(tourFormatText(t)))}
      ${fact("Round window", `${Math.round((t.roundWindowMs || 0) / 3600000)} h`)}
      ${fact("Registration closes", tEsc(closeAt))}
      ${fact("Champion", t.champion ? `<b>${tEsc(t.champion)}</b>` : "—")}
      ${fact("Rewards", t.rewardsGranted ? '<span class="tr-ok">Granted ✓</span>' : "Not granted")}
    </dl>`;

  // action buttons (state-dependent; the worker enforces validity too)
  const actions = [];
  if (t.state === "registration") {
    actions.push(
      `<button type="button" class="bf-btn is-primary" id="tour-close">Close registration + generate</button>`,
    );
  }
  if (t.state === "in_progress") {
    actions.push(
      `<button type="button" class="bf-btn" id="tour-reseed" data-tip="Only while zero matches have been played">Re-seed bracket</button>`,
    );
  }
  if (t.state === "complete") {
    actions.push(
      `<button type="button" class="bf-btn is-gold" id="tour-grant"${t.rewardsGranted ? " disabled" : ""}>${t.rewardsGranted ? "Rewards granted" : "Grant rewards"}</button>`,
    );
  }
  if (t.state !== "cancelled" && t.state !== "complete") {
    actions.push(`<button type="button" class="bf-btn" id="tour-cancel">Cancel tournament</button>`);
  }
  actions.push(`<button type="button" class="bf-btn is-danger" id="tour-delete">Delete</button>`);

  // entrants table
  const rows = (t.entrants || [])
    .map(
      e => `
      <tr>
        <td class="is-num">${e.seed ?? "—"}</td>
        <td><b>${tEsc(e.participant)}</b></td>
        <td>${tEsc(e.ghost?.name || "—")}${e.ghost?.title ? ` <small>“${tEsc(e.ghost.title)}”</small>` : ""}</td>
        <td>${tEsc(e.presetName || "—")}</td>
        <td>${tEsc(tourRelTime(e.lastSeen))}</td>
        <td class="is-act"><button type="button" class="bf-btn is-sm is-ghost tour-kick" data-tour-kick="${tEsc(e.participant)}">Kick</button></td>
      </tr>`,
    )
    .join("");
  const entrantsTable = `<section class="tr-card"><header class="tr-card-h"><h3>Entrants</h3><span class="bf-count">${(t.entrants || []).length}</span></header>
    <table class="tour-table">
      <thead><tr><th class="is-num">Seed</th><th>Username</th><th>Ghost identity</th><th>Preset</th><th>Last seen</th><th class="is-act"></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="6" class="tr-none">No one has registered yet.</td></tr>'}</tbody>
    </table></section>`;

  // waitlist
  const wl = (t.waitlist || [])
    .map(
      (e, i) => `
      <tr>
        <td class="is-num">${i + 1}</td><td><b>${tEsc(e.participant)}</b></td><td>${tEsc(e.presetName || "—")}</td>
        <td class="is-act"><button type="button" class="bf-btn is-sm is-ghost tour-kick" data-tour-kick="${tEsc(e.participant)}">Remove</button></td>
      </tr>`,
    )
    .join("");
  const waitlistTable = wait
    ? `<section class="tr-card"><header class="tr-card-h"><h3>Waitlist</h3><span class="bf-count">${wait}</span></header>
       <table class="tour-table">
         <thead><tr><th class="is-num">#</th><th>Username</th><th>Preset</th><th class="is-act"></th></tr></thead>
         <tbody>${wl}</tbody></table></section>`
    : "";

  // disputed matches
  const disputed = [];
  if (b) {
    for (const round of b.rounds) {
      for (const m of round) {
        if (m.disputed && m.winner === null) {
          disputed.push(m);
        }
      }
    }
  }
  const disputedHtml =
    disputed.length > 0
      ? `<section class="tr-card tr-disputed"><header class="tr-card-h"><h3>Disputed matches</h3><span class="bf-count">${disputed.length}</span><span class="tr-hint">Both players reported a win — pick the real winner.</span></header>
       ${disputed
         .map(
           m => `<div class="tr-dispute">
             <span><b>${tEsc(m.a)}</b> vs <b>${tEsc(m.b)}</b></span>
             <button type="button" class="bf-btn is-sm" data-tour-resolve="${tEsc(m.id)}|${tEsc(m.a)}">Winner: ${tEsc(m.a)}</button>
             <button type="button" class="bf-btn is-sm" data-tour-resolve="${tEsc(m.id)}|${tEsc(m.b)}">Winner: ${tEsc(m.b)}</button>
           </div>`,
         )
         .join("")}</section>`
      : "";

  // edit form (registration only)
  const editHtml =
    t.state === "registration"
      ? `<section class="tr-card tr-create"><header class="tr-card-h"><h3>Edit tournament</h3><span class="tr-hint">Registration only — the format locks once the bracket is generated.</span></header>${tourFormHtml("te", t)}</section>`
      : "";

  return `<div class="tr-detail">
    <button type="button" class="bf-btn is-ghost is-sm tour-back" id="tour-back"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M13 8H3.5M7.5 4l-4 4 4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>All tournaments</button>
    <section class="tr-card tr-hero"><header class="tr-hero-h"><div><span class="bf-kicker">Tournament</span><h2 class="bf-title">${tEsc(t.name)}</h2></div>${tourStateBadge(t.state)}</header>${facts}<div class="tour-actions">${actions.join("")}</div></section>
    ${disputedHtml}
    ${entrantsTable}
    ${waitlistTable}
    ${editHtml}
  </div>`;
}

/** Attach listeners to the freshly-rendered tournaments DOM (old listeners die with the old DOM). */
function tourBind(root) {
  const tok = root.querySelector("#tour-token");
  if (tok) {
    tok.addEventListener("change", () => localStorage.setItem(TOUR_TOKEN_KEY, tok.value.trim()));
  }
  // Reward rows: show only the fields the selected reward TYPE uses; re-sync on every type change.
  root.querySelectorAll("[data-rwrow]").forEach(rowEl => {
    tourSyncRewardRow(rowEl);
    const sel = rowEl.querySelector(".rw-type");
    if (sel) {
      sel.addEventListener("change", () => tourSyncRewardRow(rowEl));
    }
  });
  const on = (sel, fn) => {
    const el = root.querySelector(sel);
    if (el) {
      el.addEventListener("click", fn);
    }
  };
  root
    .querySelectorAll("[data-tour-refresh]")
    .forEach(el =>
      el.addEventListener("click", () =>
        tourState.selectedId ? tourLoadDetail(tourState.selectedId) : tourLoadList(),
      ),
    );
  // Reward pool: reveal the next empty row / clear and hide a row.
  root.querySelectorAll("[data-rwplace]").forEach(place => {
    const sync = () => {
      const rows = [...place.querySelectorAll("[data-rwrow]")];
      place.querySelector("[data-rw-add]").disabled = rows.every(r => !r.hidden);
      place.querySelector(".tr-place-none").hidden = rows.some(r => !r.hidden);
    };
    place.querySelector("[data-rw-add]").addEventListener("click", () => {
      const next = place.querySelector("[data-rwrow][hidden]");
      if (next) {
        next.hidden = false;
        next.querySelector(".rw-type").focus();
      }
      sync();
    });
    place.querySelectorAll("[data-rw-del]").forEach(btn =>
      btn.addEventListener("click", () => {
        const rowEl = btn.closest("[data-rwrow]");
        rowEl.querySelector(".rw-type").value = "";
        tourSyncRewardRow(rowEl);
        rowEl.hidden = true;
        sync();
      }),
    );
  });
  on("#tour-back", () => {
    tourState.selectedId = null;
    tourState.detail = null;
    tourLoadList();
  });

  // open a tournament
  root
    .querySelectorAll("[data-tour-open]")
    .forEach(el => el.addEventListener("click", () => tourLoadDetail(el.dataset.tourOpen)));

  // create
  on("#tour-create", () => {
    const g = id => root.querySelector(`#${id}`);
    const closeVal = g("tc-closeat").value;
    tourAction(
      () =>
        tourApi("/tournament/create", {
          method: "POST",
          body: {
            name: g("tc-name").value.trim(),
            maxEntrants: Number(g("tc-cap").value) || 32,
            roundWindowMs: (Number(g("tc-window").value) || 24) * 3600000,
            battleFormat: g("tc-battle").value,
            seriesFormat: g("tc-series").value,
            rewardPool: tourReadRewardPool(root, "tc"),
            ...(closeVal ? { closeAt: new Date(closeVal).getTime() } : {}),
          },
        }),
      "list",
    );
  });

  // detail actions
  const id = tourState.selectedId;
  on("#tour-close", () =>
    tourAction(() => tourApi("/tournament/close-registration", { method: "POST", body: { id } })),
  );
  on("#tour-reseed", () => tourAction(() => tourApi("/tournament/reseed", { method: "POST", body: { id } })));
  on("#tour-grant", () =>
    tourAction(async () => {
      const r = await tourApi("/tournament/grant-rewards", { method: "POST", body: { id } });
      setStatus(`Granted ${(r.granted || []).length} reward(s) — ${r.note || ""}`, "var(--ok)");
    }),
  );
  on("#tour-cancel", () => {
    if (confirm("Cancel this tournament? Entrants are notified in-game and the board shows cancelled.")) {
      tourAction(() => tourApi("/tournament/cancel", { method: "POST", body: { id } }));
    }
  });
  on("#tour-delete", () => {
    if (confirm("DELETE this tournament permanently? This cannot be undone.")) {
      tourAction(() => tourApi("/tournament/delete", { method: "POST", body: { id } }), "list");
    }
  });
  on("#tour-edit", () => {
    const g = tid => root.querySelector(`#${tid}`);
    const closeVal = g("te-closeat").value;
    tourAction(() =>
      tourApi("/tournament/edit", {
        method: "POST",
        body: {
          id,
          name: g("te-name").value.trim(),
          maxEntrants: Number(g("te-cap").value),
          roundWindowMs: (Number(g("te-window").value) || 24) * 3600000,
          battleFormat: g("te-battle").value,
          seriesFormat: g("te-series").value,
          rewardPool: tourReadRewardPool(root, "te"),
          closeAt: closeVal ? new Date(closeVal).getTime() : null,
        },
      }),
    );
  });

  // kick / remove-from-waitlist
  root.querySelectorAll("[data-tour-kick]").forEach(el =>
    el.addEventListener("click", () => {
      const participant = el.dataset.tourKick;
      if (confirm(`Kick ${participant}?`)) {
        tourAction(() => tourApi("/tournament/kick", { method: "POST", body: { id, participant } }));
      }
    }),
  );

  // resolve disputed match
  root.querySelectorAll("[data-tour-resolve]").forEach(el =>
    el.addEventListener("click", () => {
      const [matchId, winner] = el.dataset.tourResolve.split("|");
      tourAction(() => tourApi("/tournament/resolve", { method: "POST", body: { tournamentId: id, matchId, winner } }));
    }),
  );

  // lazy-load the list the first time the tab opens
  if (!tourState.selectedId && tourState.list === null && !tourState.loading) {
    tourLoadList();
  }
}

// =============================================================================
// BATTLE FRONTIER EMERALD V4 — True Moodboard Spec Helpers, Illustrated RPG Icons,
// Screen 06 Pokédex Hub Bento, Screen 14 Matrix/Sparklines & Screen 15 Preview
// =============================================================================
let hubTierFilter = "all";
let hubAbilFilterId = 0;
let hubAbilFilterScope = "all"; // "all" | "active" | "innate"
let hubAbilFilterEditing = false;
let hubMoveTab = "learnsets";
let hubOpenSugSection = "";
let userRailPref = null;
// Set by a Hub "Studio" jump: the header shows "← <Pokémon>" while the Studio is open.
let shellReturn = null;
let moveByConstCache = null;

const ROMAN_NUMS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

const TAB_TO_PILLAR = {
  pokedex: "pokedex",
  eggmoves: "pokedex",
  species: "pokedex",
  learnsets: "pokedex",
  tms: "pokedex",
  addmon: "pokedex",
  abilities: "abilities",
  itemstudio: "itemstudio",
  encounters: "encounters",
  movestudio: "movestudio",
  conditions: "conditions",
  worldstudio: "worldstudio",
  timeline: "timeline",
  items: "items",
  trainers: "trainers",
  customtrainers: "trainers",
  game: "game",
  tournaments: "game",
  stats: "game",
  assets: "assets",
  suggestions: "suggestions",
};

// Pillar titles: the header page title, the Save breakdown tip and the Undo tip.
const PILLAR_TITLES = {
  pokedex: "Pok\u00e9dex Hub",
  abilities: "Ability Studio",
  itemstudio: "Item Studio",
  encounters: "Encounter Studio",
  movestudio: "Move Studio",
  conditions: "Conditions",
  worldstudio: "Biome & World",
  timeline: "Mode & Run Timeline",
  items: "Reward Pool",
  trainers: "Trainer Workbench",
  game: "Game & Balance",
  assets: "Assets Workbench",
  suggestions: "Suggestions Inbox",
};

function switchEditorTab(tab) {
  if (!tab) {
    return;
  }
  activeTab = tab;
  if (TAB_TO_PILLAR[tab] !== "abilities") {
    shellReturn = null;
  }
  // A stale notice or error from the previous view must not follow the user (progress stays).
  if (statusEl.dataset.tone !== "busy") {
    clearStatus();
  }
  if (tab === "abilities" && window.erAbilityStudio?.available?.()) {
    window.erAbilityStudio.setMode?.("studio");
  }
  document
    .querySelectorAll("nav.tabs button[data-tab]")
    .forEach(x => x.classList.toggle("active", x.dataset.tab === tab));
  syncPillarChrome();
  render();
}

function syncBodyModes() {
  const isStudio = activeTab === "abilities" && window.erAbilityStudio?.mode?.() === "studio";
  document.body.classList.toggle("studio-active", Boolean(isStudio));
  const autoCompact =
    isStudio || activeTab === "customtrainers" || activeTab === "encounters" || activeTab === "movestudio";
  const compact = Boolean(userRailPref === null ? autoCompact : userRailPref);
  document.body.classList.toggle("rail-compact", compact);
  const railToggle = document.getElementById("rail-toggle");
  if (railToggle) {
    railToggle.setAttribute("aria-pressed", String(compact));
    railToggle.dataset.tip = compact ? "Expand the rail" : "Collapse the rail to icons";
  }
}

// What the global header search filters on each tab; tabs without an entry ignore it.
const SHELL_SEARCH_SCOPES = {
  pokedex: "Species or ability…",
  eggmoves: "Search species…",
  species: "Search species…",
  learnsets: "Species or ability…",
  tms: "Species or ability…",
  items: "Search items…",
  trainers: "Search factory species…",
  game: "Search knobs…",
  stats: "Search formulas…",
};
const SHELL_SORT_TABS = new Set(["pokedex", "eggmoves", "species", "learnsets", "tms"]);
// Tabs that keep the header search + sort in place but switched off (so the header does not
// change between sub-tabs of one pillar), with the reason as the tooltip.
const SHELL_SEARCH_PARKED = {
  addmon: "Search filters the species lists; Add a Mon has its own species search.",
};

function syncPillarChrome() {
  const activePillar = TAB_TO_PILLAR[activeTab] || activeTab;
  document.querySelectorAll("nav.tabs button.pillar-btn").forEach(btn => {
    const pKey = btn.dataset.pillar || btn.dataset.tab;
    btn.classList.toggle("pillar-active", pKey === activePillar);
    btn.classList.toggle("active", btn.dataset.tab === activeTab || pKey === activePillar);
  });
  const crumbEl = document.getElementById("pillar-crumb-text");
  if (crumbEl) {
    crumbEl.textContent = PILLAR_TITLES[activePillar] || "Battle Frontier";
  }
  const backBtn = document.getElementById("hdr-back");
  if (backBtn) {
    backBtn.hidden = !shellReturn;
    if (shellReturn) {
      backBtn.querySelector("span").textContent = shellReturn.label;
      backBtn.dataset.tip = `Back to ${shellReturn.label} in the ${PILLAR_TITLES[TAB_TO_PILLAR[shellReturn.tab]]}`;
    }
  }
  const parked = SHELL_SEARCH_PARKED[activeTab];
  const searchEl = $("#search");
  if (searchEl) {
    const scope = SHELL_SEARCH_SCOPES[activeTab];
    searchEl.disabled = !scope;
    if (scope) {
      searchEl.placeholder = scope;
    }
    const wrap = searchEl.closest(".hdr-search-wrap");
    if (wrap) {
      wrap.classList.toggle("is-hidden", !scope && !parked);
      if (parked && !scope) {
        wrap.dataset.tip = parked;
      } else {
        delete wrap.dataset.tip;
      }
    }
  }
  const sortEl = $("#sort");
  if (sortEl) {
    const sorts = SHELL_SORT_TABS.has(activeTab);
    sortEl.disabled = !sorts;
    sortEl.closest(".hdr-sort")?.classList.toggle("is-hidden", !sorts && !parked);
  }
  // One suggestion badge per pillar: the open counts of every tab in it (suggestions.js
  // stores them as data-sug-count on the tab buttons). The Suggestions pillar shows its
  // inbox total in #suggestion-nav-count instead.
  document.querySelectorAll("nav.tabs button.pillar-btn").forEach(pBtn => {
    const pillar = pBtn.dataset.pillar || pBtn.dataset.tab;
    if (pillar === "suggestions") {
      return;
    }
    let totalSug = 0;
    for (const [tab, p] of Object.entries(TAB_TO_PILLAR)) {
      if (p === pillar) {
        totalSug += Number(document.querySelector(`nav.tabs button[data-tab="${tab}"]`)?.dataset.sugCount) || 0;
      }
    }
    let badge = pBtn.querySelector(".pillar-sug-badge");
    // The compact rail draws the badge as a bare pip, so the tile's tip carries the number.
    pBtn.dataset.tipBase ??= pBtn.dataset.tipTitle || "";
    pBtn.dataset.tipTitle =
      totalSug > 0
        ? `${pBtn.dataset.tipBase} · ${totalSug} open suggestion${totalSug === 1 ? "" : "s"}`
        : pBtn.dataset.tipBase;
    if (totalSug > 0) {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "pillar-sug-badge";
        pBtn.appendChild(badge);
      }
      badge.textContent = String(totalSug);
      badge.dataset.tip = `${totalSug} open community suggestion${totalSug === 1 ? "" : "s"} in ${PILLAR_TITLES[pillar]}`;
    } else if (badge) {
      badge.remove();
    }
  });
  const inboxCount = document.getElementById("suggestion-nav-count");
  if (inboxCount) {
    const n = Number(inboxCount.textContent) || 0;
    const tile = inboxCount.closest("button.pillar-btn");
    if (tile) {
      tile.dataset.tipBase ??= tile.dataset.tipTitle || "";
      tile.dataset.tipTitle =
        n > 0 ? `${tile.dataset.tipBase} · ${n} ${communityMode?.enabled ? "sent" : "open"}` : tile.dataset.tipBase;
    }
    if (n > 0) {
      inboxCount.dataset.tip = communityMode?.enabled
        ? `${n} suggestion${n === 1 ? "" : "s"} you sent`
        : `${n} open suggestion${n === 1 ? "" : "s"} waiting for review`;
    } else {
      delete inboxCount.dataset.tip;
    }
  }
  syncUndoButton();
  syncBodyModes();
}
window.erSyncPillarChrome = syncPillarChrome;

let BF_MOVE_DESCS = {};
let BF_ITEM_ICONS = { _atlas: { w: 491, h: 767 }, items: {}, sprites: {} };
const ITEM_ATLAS_URL = `${ER_ASSETS_R2_BASE}/images/items.png`;

function loadBattleFrontierAssetMaps() {
  if (typeof fetch !== "function") {
    return;
  }
  fetch("./assets/move-descs.json")
    .then(r => (r.ok ? r.json() : null))
    .then(d => {
      if (d) {
        BF_MOVE_DESCS = d;
        if (activeTab === "pokedex") {
          render();
        }
      }
    })
    .catch(() => {});
  fetch("./assets/item-icons.json?v=20261207-sprites1")
    .then(r => (r.ok ? r.json() : null))
    .then(d => {
      if (d?.items) {
        BF_ITEM_ICONS = d;
        if (activeTab === "items" || activeTab === "itemstudio" || activeTab === "encounters") {
          render();
        }
      }
    })
    .catch(() => {});
  fetch("./assets/item-descs.json")
    .then(r => (r.ok ? r.json() : null))
    .then(d => {
      if (d) {
        BF_ITEM_DESCS = d;
        if (activeTab === "items") {
          render();
        }
      }
    })
    .catch(() => {});
}

/** Resolve an item icon entry by modifier key OR canonical Phaser frame/texture key. */
function resolveItemIconEntry(itemKey) {
  if (!itemKey) {
    return null;
  }
  const key = String(itemKey).trim();
  const items = BF_ITEM_ICONS.items || {};
  const sprites = BF_ITEM_ICONS.sprites || {};
  if (items[key]) {
    return items[key];
  }
  if (sprites[key]) {
    return sprites[key];
  }
  const low = key.toLowerCase();
  if (sprites[low]) {
    return sprites[low];
  }
  const up = key.toUpperCase();
  if (items[up]) {
    return items[up];
  }
  if (sprites[`er_${low}`]) {
    return sprites[`er_${low}`];
  }
  if (items[`ER_${up}`]) {
    return items[`ER_${up}`];
  }
  const bare = low.replace(/^er_/, "");
  if (sprites[bare]) {
    return sprites[bare];
  }
  return null;
}

/** In-game item sprite at an integer pixel scale: atlas frame (optionally tinted like the game's setTint) or a standalone er-assets image. scale "fit" = 2× for tiny trimmed frames (≤16px), else 1×. */
window.erGetItemIcons = () => BF_ITEM_ICONS;
window.erResolveItemIcon = itemKey => resolveItemIconEntry(itemKey);
window.erRealItemSpriteHtml = (itemKey, fallbackTier, scale = 1, tintOverride = "") =>
  realItemSpriteHtml(itemKey, fallbackTier, scale, tintOverride);

function realItemSpriteHtml(itemKey, fallbackTier, scale = 1, tintOverride = "") {
  const entry = resolveItemIconEntry(itemKey);
  if (scale === "fit") {
    scale = entry && typeof entry.x === "number" && Math.max(entry.w, entry.h) <= 16 ? 2 : 1;
  }
  if (entry && typeof entry.x === "number") {
    const atlas = BF_ITEM_ICONS._atlas || { w: 491, h: 767 };
    const tint = tintOverride || entry.tint || "";
    const vars = `--spr-img:url('${ITEM_ATLAS_URL}');--spr-size:${atlas.w * scale}px ${atlas.h * scale}px;--spr-pos:-${entry.x * scale}px -${entry.y * scale}px`;
    return `<span class="real-item-spr${tint ? " is-tinted" : ""}" style="width:${entry.w * scale}px;height:${entry.h * scale}px;${vars}${tint ? `;--spr-tint:${esc(tint)}` : ""}" aria-hidden="true"></span>`;
  }
  if (entry?.url) {
    const raw = entry.url.replace(
      "cdn.jsdelivr.net/gh/Heraklines/er-assets@main",
      "raw.githubusercontent.com/Heraklines/er-assets/main",
    );
    const cdn = raw.replace(
      "raw.githubusercontent.com/Heraklines/er-assets/main",
      "cdn.jsdelivr.net/gh/Heraklines/er-assets@main",
    );
    const alt = cdn === raw ? "" : cdn;
    return `<img class="real-item-img" src="${esc(raw)}"${alt ? ` data-alt="${esc(alt)}"` : ""} alt="" style="zoom:${scale}" loading="lazy" onerror="if(this.dataset.alt){this.src=this.dataset.alt;this.dataset.alt=''}else{this.onerror=null;this.src='./assets/ui/ball-poke.webp'}" />`;
  }
  return `<img class="real-item-img is-ball" src="./assets/ui/${ITEMS_TIER_BALL[fallbackTier] || "ball-poke.webp"}" alt="" width="${20 * scale}" height="${20 * scale}" />`;
}

function moveDescFor(moveConst, moveNameStr) {
  const k1 = String(moveConst || "")
    .trim()
    .toUpperCase();
  const customInfo = k1 ? moveInfoByConst(k1) : null;
  if (customInfo?.isCustom && customInfo.description) {
    return customInfo.description;
  }
  if (k1 && BF_MOVE_DESCS[k1]) {
    return BF_MOVE_DESCS[k1];
  }
  const k2 = String(moveNameStr || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return (k2 && BF_MOVE_DESCS[k2]) || "";
}

const STAFF_AUTHOR_STORAGE_KEY = "er-editor:staff-author:v1";
const STAFF_PW_SESSION_KEY = "er-editor:staff-pw:v1";
let staffAuthState = "empty"; // "empty" | "unverified" | "checking" | "verified" | "invalid"
let staffVerifiedPw = "";
let staffVerifySeq = 0;
let staffVerifyTimer = 0;
let staffAuthOpenedAt = 0;
let syncStaffAuthUi = () => {};

/** Strip whitespace and invisible copy-paste chars (zero-width spaces / BOM) from the editor password. */
function cleanEditorPassword(raw) {
  return String(raw || "")
    .replace(/[\u200B-\u200D\uFEFF\u00AD\r\n]/g, "")
    .trim();
}

function getEditorPassword() {
  return cleanEditorPassword(document.getElementById("password")?.value || "");
}
window.erGetEditorPassword = getEditorPassword;
// The AI builder only generates for a signed-in caller: community members send their account token, staff the editor password.
window.erAiHeaders = () =>
  communityMode?.enabled ? { Authorization: communityMode.token() } : { "X-Editor-Auth": getEditorPassword() };

function persistVerifiedSessionPassword(pw) {
  try {
    if (pw) {
      sessionStorage.setItem(STAFF_PW_SESSION_KEY, pw);
    } else {
      sessionStorage.removeItem(STAFF_PW_SESSION_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

function setStaffHint(text, tone = "") {
  const hint = document.querySelector("#staff-auth-pop .staff-auth-hint");
  if (!hint) {
    return;
  }
  hint.dataset.def ??= hint.textContent;
  hint.textContent = text || hint.dataset.def;
  hint.classList.toggle("is-alert", tone === "alert");
  hint.classList.toggle("is-ok", tone === "ok");
}

function markStaffAuthVerified(pw) {
  const clean = cleanEditorPassword(pw);
  if (!clean) {
    return;
  }
  clearTimeout(staffVerifyTimer);
  staffVerifiedPw = clean;
  staffAuthState = "verified";
  persistVerifiedSessionPassword(clean);
  syncStaffAuthUi();
  setStaffHint("Password verified for this browser session.", "ok");
}

function handleStaffUnauthorized(action = "save") {
  clearTimeout(staffVerifyTimer);
  staffVerifiedPw = "";
  staffAuthState = "invalid";
  persistVerifiedSessionPassword("");
  syncStaffAuthUi();
  openStaffAuth({ invalid: true, action, reason: "wrong" });
}

/** Closes the Staff Auth popover safely: blurs hidden inputs, resets password visibility, and marks `inert` so stray keystrokes can never corrupt `#password`. */
function closeStaffAuth({ restoreFocus = false } = {}) {
  const authBtn = document.getElementById("staff-auth-btn");
  const authPop = document.getElementById("staff-auth-pop");
  const passIn = document.getElementById("password");
  const eyeBtn = document.getElementById("staff-pw-toggle");
  if (!authPop) {
    return;
  }
  const hadFocus = authPop.contains(document.activeElement);
  if (hadFocus && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  if (passIn && passIn.type === "text") {
    passIn.type = "password";
    eyeBtn?.setAttribute("aria-pressed", "false");
    eyeBtn?.setAttribute("aria-label", "Show password");
  }
  authPop.classList.remove("open");
  authPop.inert = true;
  authBtn?.setAttribute("aria-expanded", "false");
  if (restoreFocus && hadFocus) {
    // Focus goes home without re-announcing the chip's tooltip over the closing popover.
    authBtn?.setAttribute("data-tip-quiet", "");
    authBtn?.focus();
  }
}

/** Live-checks `#password` against `${WORKER_URL}/auth-check` (stateless, zero side effects). */
async function verifyStaffPassword({ closeOnSuccess = false, silentNetworkError = true } = {}) {
  const pw = getEditorPassword();
  if (!pw) {
    staffAuthState = "empty";
    staffVerifiedPw = "";
    persistVerifiedSessionPassword("");
    syncStaffAuthUi();
    setStaffHint("", "");
    return false;
  }
  if (staffAuthState === "verified" && pw === staffVerifiedPw) {
    if (closeOnSuccess) {
      closeStaffAuth();
    }
    return true;
  }
  const seq = ++staffVerifySeq;
  staffAuthState = "checking";
  syncStaffAuthUi();
  setStaffHint("Checking editor password…", "");
  try {
    const res = await fetch(`${WORKER_URL}/auth-check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pw }),
    });
    if (seq !== staffVerifySeq || getEditorPassword() !== pw) {
      return false;
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      markStaffAuthVerified(pw);
      if (closeOnSuccess) {
        closeStaffAuth();
      }
      return true;
    }
    if (res.status === 401) {
      staffVerifiedPw = "";
      staffAuthState = "invalid";
      persistVerifiedSessionPassword("");
      syncStaffAuthUi();
      setStaffHint("Wrong editor password — click the eye icon to check for typos, Caps Lock, or autofill.", "alert");
      return false;
    }
    staffAuthState = "unverified";
    syncStaffAuthUi();
    setStaffHint(`Could not verify right now (HTTP ${res.status}).`, "");
    return false;
  } catch {
    if (seq !== staffVerifySeq) {
      return false;
    }
    staffAuthState = "unverified";
    syncStaffAuthUi();
    if (silentNetworkError) {
      setStaffHint("", "");
    } else {
      setStaffHint("Could not reach the save API to verify — your password will be checked on save.", "");
    }
    return false;
  }
}

/** Opens the Staff Auth popover; `invalid` marks the chip and password field red (and the hint names `action`) until a valid password is typed. */
function openStaffAuth({ invalid = false, action = "save", reason = "missing" } = {}) {
  const authBtn = document.getElementById("staff-auth-btn");
  const authPop = document.getElementById("staff-auth-pop");
  if (!authBtn || !authPop) {
    return;
  }
  // The arrow (and the spring's origin) sit over the chip's centre, whatever its label width.
  authPop.style.setProperty("--auth-anchor", `${authBtn.offsetWidth / 2}px`);
  staffAuthOpenedAt = performance.now();
  authPop.inert = false;
  authPop.classList.add("open");
  authBtn.setAttribute("aria-expanded", "true");
  if (invalid) {
    authBtn.setAttribute("aria-invalid", "true");
    document.getElementById("password")?.setAttribute("aria-invalid", "true");
    setStaffHint(
      reason === "wrong"
        ? `Password rejected for ${action} — click the eye icon to inspect or re-enter it.`
        : `Enter the editor password to ${action}.`,
      "alert",
    );
  }
  const authorIn = document.getElementById("author");
  const passIn = document.getElementById("password");
  const target = reason === "wrong" || (authorIn?.value || "").trim() ? passIn : authorIn;
  target?.focus();
  if (reason === "wrong" && passIn) {
    passIn.select();
  }
}

function initBattleFrontierChrome() {
  loadBattleFrontierAssetMaps();
  const authBtn = document.getElementById("staff-auth-btn");
  const authPop = document.getElementById("staff-auth-pop");
  const authLbl = document.getElementById("staff-auth-lbl");
  const authorIn = document.getElementById("author");
  const passIn = document.getElementById("password");
  const eyeBtn = document.getElementById("staff-pw-toggle");
  const verifyBtn = document.getElementById("staff-auth-verify");
  const clearBtn = document.getElementById("staff-auth-clear");

  // Restore saved author name (localStorage) and session-scoped verified password (sessionStorage).
  try {
    const savedAuthor = localStorage.getItem(STAFF_AUTHOR_STORAGE_KEY);
    if (authorIn && savedAuthor && !authorIn.value) {
      authorIn.value = savedAuthor;
    }
    const savedPw = cleanEditorPassword(sessionStorage.getItem(STAFF_PW_SESSION_KEY) || "");
    if (passIn && savedPw && !passIn.value) {
      passIn.value = savedPw;
      staffAuthState = "unverified";
    }
  } catch {
    // ignore storage restrictions
  }

  const syncAuthBadge = () => {
    if (!authBtn || !authLbl) {
      return;
    }
    const name = (authorIn?.value || "").trim();
    const pw = getEditorPassword();
    if (!pw) {
      staffAuthState = "empty";
      staffVerifiedPw = "";
    } else if (staffAuthState === "verified" && pw !== staffVerifiedPw) {
      staffAuthState = "unverified";
    } else if (staffAuthState === "empty") {
      staffAuthState = "unverified";
    }
    const isVerified = staffAuthState === "verified";
    const isInvalid = staffAuthState === "invalid";
    authBtn.classList.toggle("authed", isVerified);
    authBtn.dataset.authState = staffAuthState;
    if (isInvalid) {
      authBtn.setAttribute("aria-invalid", "true");
      passIn?.setAttribute("aria-invalid", "true");
    } else if (pw) {
      authBtn.removeAttribute("aria-invalid");
      passIn?.removeAttribute("aria-invalid");
    }
    if (clearBtn) {
      clearBtn.hidden = !pw;
    }
    if (verifyBtn) {
      verifyBtn.disabled = !pw || staffAuthState === "checking";
      verifyBtn.textContent = staffAuthState === "checking" ? "Checking…" : isVerified ? "Verified ✓" : "Verify";
    }
    authLbl.textContent = name
      ? name
      : isVerified
        ? "Verified"
        : isInvalid
          ? "Bad Password"
          : pw
            ? "Unverified"
            : "Staff Auth";
    authPop?.style.setProperty("--auth-anchor", `${authBtn.offsetWidth / 2}px`);
  };
  syncStaffAuthUi = syncAuthBadge;
  syncAuthBadge();

  // If a session password was restored on load, verify it quietly in the background.
  if (getEditorPassword()) {
    void verifyStaffPassword({ silentNetworkError: true });
  }

  authorIn?.addEventListener("input", () => {
    try {
      const v = authorIn.value.trim();
      if (v) {
        localStorage.setItem(STAFF_AUTHOR_STORAGE_KEY, v);
      } else {
        localStorage.removeItem(STAFF_AUTHOR_STORAGE_KEY);
      }
    } catch {
      // ignore storage restrictions
    }
    syncAuthBadge();
  });

  const onPassEdited = () => {
    const pw = getEditorPassword();
    clearTimeout(staffVerifyTimer);
    if (!pw) {
      staffAuthState = "empty";
      staffVerifiedPw = "";
      persistVerifiedSessionPassword("");
      setStaffHint("", "");
      syncAuthBadge();
      return;
    }
    if (pw === staffVerifiedPw) {
      staffAuthState = "verified";
      setStaffHint("Password verified for this browser session.", "ok");
      syncAuthBadge();
      return;
    }
    staffAuthState = "unverified";
    setStaffHint("Checking editor password…", "");
    syncAuthBadge();
    staffVerifyTimer = setTimeout(() => {
      void verifyStaffPassword({ silentNetworkError: true });
    }, 550);
  };
  passIn?.addEventListener("input", onPassEdited);
  passIn?.addEventListener("change", () => {
    const pw = getEditorPassword();
    if (pw && pw !== staffVerifiedPw) {
      clearTimeout(staffVerifyTimer);
      void verifyStaffPassword({ silentNetworkError: true });
    }
  });
  passIn?.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(staffVerifyTimer);
      void verifyStaffPassword({ closeOnSuccess: true, silentNetworkError: false });
    }
  });
  eyeBtn?.addEventListener("click", e => {
    e.stopPropagation();
    if (!passIn) {
      return;
    }
    const reveal = passIn.type === "password";
    passIn.type = reveal ? "text" : "password";
    eyeBtn.setAttribute("aria-pressed", String(reveal));
    eyeBtn.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
    passIn.focus();
  });
  verifyBtn?.addEventListener("click", e => {
    e.stopPropagation();
    clearTimeout(staffVerifyTimer);
    void verifyStaffPassword({ closeOnSuccess: true, silentNetworkError: false });
  });
  clearBtn?.addEventListener("click", e => {
    e.stopPropagation();
    clearTimeout(staffVerifyTimer);
    staffVerifySeq++;
    if (passIn) {
      passIn.value = "";
      passIn.focus();
    }
    staffVerifiedPw = "";
    staffAuthState = "empty";
    persistVerifiedSessionPassword("");
    setStaffHint("", "");
    syncAuthBadge();
  });

  authBtn?.addEventListener("click", e => {
    e.stopPropagation();
    if (authPop?.classList.contains("open")) {
      closeStaffAuth();
    } else {
      openStaffAuth();
    }
  });
  document.addEventListener("click", e => {
    // Save / Deploy open the popover themselves when the password is missing.
    if (
      authPop?.classList.contains("open")
      && performance.now() - staffAuthOpenedAt > 50
      && !e.target.closest(".staff-auth-wrap, #save, #deploy")
    ) {
      closeStaffAuth();
    }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && authPop?.classList.contains("open")) {
      closeStaffAuth({ restoreFocus: true });
      return;
    }
    // "/" jumps to the header search (the hint chip inside the field shows the key).
    const typing = e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]");
    const search = $("#search");
    if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && search && !search.disabled) {
      e.preventDefault();
      search.focus();
      search.select();
    }
  });
  const railToggle = document.getElementById("rail-toggle");
  railToggle?.addEventListener("click", () => {
    const nowCompact = document.body.classList.contains("rail-compact");
    userRailPref = !nowCompact;
    syncBodyModes();
  });
  statusEl?.addEventListener("click", clearStatus);
  document.getElementById("hdr-back")?.addEventListener("click", () => {
    if (shellReturn) {
      switchEditorTab(shellReturn.tab);
    }
  });
  syncPillarChrome();
}

function moveInfoByConst(moveConst) {
  if (!moveConst) {
    return null;
  }
  if (!moveByConstCache && typeof moveById !== "undefined" && moveById.size > 0) {
    moveByConstCache = new Map();
    for (const m of moveById.values()) {
      if (m.isCustom) {
        continue;
      }
      const k = String(m.name || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_|_$/g, "");
      if (k) {
        moveByConstCache.set(k, m);
      }
    }
    for (const m of moveById.values()) {
      if (!m.isCustom) {
        continue;
      }
      if (m.constKey) {
        moveByConstCache.set(m.constKey, m);
      }
      const k = String(m.name || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_|_$/g, "");
      if (k && !moveByConstCache.has(k)) {
        moveByConstCache.set(k, m);
      }
    }
  }
  return moveByConstCache?.get(String(moveConst).trim().toUpperCase()) || null;
}

/* ---- Balance console helpers: units, axes, crests, icons, inline charts ---- */
const BAL_DIFFS = [
  ["youngster", "YNG", "Youngster"],
  ["ace", "ACE", "Ace"],
  ["elite", "ELT", "Elite"],
  ["hell", "HLL", "Hell"],
];

/** The single difficulty a knob targets (by whole label word), or null for shared / multi-difficulty knobs. */
function balDifficulty(knob) {
  const words = new Set(knob.label.toLowerCase().split(/[^a-z]+/));
  const hits = BAL_DIFFS.filter(([w]) => words.has(w));
  return hits.length === 1 ? hits[0] : null;
}

function balCrest(diff) {
  return diff ? `<span class="bal-diff-tag bd-${diff[0]}" data-tip="${diff[2]} difficulty">${diff[1]}</span>` : "";
}

// Unit per knob, derived from its registry key (first matching rule wins).
const BAL_UNIT_RULES = [
  [/^er\.ai\.(enabled|experimentalHell)$/, { u: "", bool: true, name: "On / off switch" }],
  [/^er\.rewards\.(shiny|candy)[A-Z]/, { u: "×", name: "rate multiplier" }],
  [/^er\.rewards\.voucher/, { u: "vch", name: "vouchers per trainer win" }],
  [/^er\.rewards\.endlessStepAmount$/, { u: "×", name: "Rate added per step" }],
  [/^er\.rewards\.totalRateCap$/, { u: "×", name: "Rate cap" }],
  [/hellTrainingCache$|candy\.|passiveSlotStep$/, { u: "candy", name: "Candy" }],
  [/FromWave$|megaMinWaveNonHell$/, { u: "wave", name: "First wave" }],
  [/[Ww]aves|PresenceRequired$|waveProgressionSpan$|tierFactor$/, { u: "waves", name: "Waves" }],
  [/Pct$|\.gates$/, { u: "%", name: "Percent" }],
  [/Mult$|MultClassic$|PriceMod$|switchThreshold/, { u: "×", name: "Multiplier" }],
  [/^vanilla\.(money\.starting|shop\.reroll)/, { u: "₽", name: "Poké Dollars" }],
  [
    /Denominator$|shinyRate$|haRate$|manaphyRate$|EggMoveRates$|modifierChance$/,
    { u: "", pre: "1 in", name: "Odds (1 in X)" },
  ],
  [/gachaThresholds$/, { u: "/256", name: "Roll threshold out of 256" }],
  [/\.pity$/, { u: "pulls", name: "Pulls" }],
  [/^er\.favour\./, { u: "fav", name: "Favour" }],
  [/^vanilla\.friendship\./, { u: "pts", name: "Friendship points" }],
  [/pokerusCount$/, { u: "mons", name: "Starters" }],
  [/Charges$/, { u: "uses", name: "CC blocks" }],
  [/bstBossHeadroom$/, { u: "BST", name: "Base stat total" }],
  [/waveSlope$|quadDivisor$/, { u: "÷", name: "Divisor" }],
  [/sharpness|convertChance$/, { u: "prob", name: "Probability 0–1" }],
];

function balUnit(knob) {
  if (knob.kind === "pairs") {
    return knob.key.endsWith("bstCaps")
      ? { u: "BST", name: "BST cap ladder", x: "up-to wave", y: "BST cap", xShort: "W", yShort: "BST" }
      : { u: "×", name: "Capture multiplier ladder", x: "dex count", y: "multiplier", xShort: "dex", yShort: "×" };
  }
  const rule = BAL_UNIT_RULES.find(([re]) => re.test(knob.key));
  return rule ? rule[1] : { u: "", name: "Value" };
}

const BAL_EGG_TIERS = new Set(["common", "rare", "epic", "legendary"]);

/** Cell labels for list knobs, read from the registry help text (tiers I–X, [named slots], cost 1–N, waves). */
function balAxis(knob) {
  const n = knob.default.length;
  const count = Array.from({ length: n }, (_, i) => String(i + 1));
  if (knob.key.startsWith("er.rewards.") && n === 10) {
    return { title: "Reward tier", labels: ROMAN_NUMS.slice(0, 10), noun: "tiers" };
  }
  const list = knob.help.match(/\[([^\]]+)\]/);
  const parts = list ? list[1].split(",").map(s => s.trim()) : [];
  if (parts.length === n) {
    const lower = parts.map(p => p.toLowerCase());
    const title = lower.includes("master")
      ? "Item tier"
      : lower.some(p => BAL_EGG_TIERS.has(p))
        ? "Egg tier"
        : lower.includes("uu")
          ? "Usage tier"
          : "Setting";
    return { title, labels: parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)), noun: "slots" };
  }
  if (/starter cost 1-\d+/.test(knob.help)) {
    return { title: "Starter cost", labels: count, noun: "costs" };
  }
  const waves = knob.help.match(/waves ([\d, and]+)/);
  const nums = waves ? waves[1].match(/\d+/g) : [];
  if (nums && nums.length === n) {
    return { title: "Equiv. wave", labels: nums.map(w => `W${w}`), noun: "waves" };
  }
  return { title: "Slot", labels: count, noun: "values" };
}

const BAL_KEY_LABELS = {
  pokeball: "Poké Ball",
  greatBall: "Great Ball",
  ultraBall: "Ultra Ball",
  rogueBall: "Rogue Ball",
  luxuryBall: "Luxury Ball",
  gachaDefault: "Gacha",
  gachaShinyUp: "Gacha, shiny-up",
  sameSpecies: "Same species",
  classicBoss: "Classic boss",
  classicNonBoss: "Classic non-boss",
  endlessBoss: "Endless boss",
  endlessNonBoss: "Endless non-boss",
};

/** "SINGLE_GENERATION" → "Single Generation"; "gachaShinyUp" → "Gacha, shiny-up"; "rare" → "Rare". */
function balKeyLabel(k) {
  if (BAL_KEY_LABELS[k]) {
    return BAL_KEY_LABELS[k];
  }
  if (/^[A-Z0-9_]+$/.test(k)) {
    return k
      .toLowerCase()
      .split("_")
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }
  const s = k.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Leading icon for a map entry: difficulty crest, Ward Stone seal, egg or Poké Ball art. */
function balMapLead(k) {
  const diff = BAL_DIFFS.find(d => d[0] === k.toLowerCase());
  if (diff) {
    return balCrest(diff);
  }
  const seal = { minor: "seal-emerald", greater: "seal-gold", prime: "seal-amethyst" }[k];
  if (seal) {
    return `<img src="./assets/ui/${seal}.webp" alt="" width="20" height="20" />`;
  }
  return balMapKeyIcon(k === "staple" ? "pokeball" : k);
}

/** Rail / section-title label: Title Case, short enough for one rail line; "(advanced)" becomes a badge. */
const BAL_GROUP_LABELS = {
  "friendship & candy costs": "Friendship & Candy",
  "trainer held items": "Trainer Held Items",
  "difficulty curves (advanced)": "Difficulty Curves",
  "depth reward economy": "Depth Rewards",
};
function balGroupLabel(name) {
  const raw = String(name || "");
  const mapped = BAL_GROUP_LABELS[raw.toLowerCase()];
  const base = mapped || raw.replace(/\s*\(advanced\)\s*/i, "").replace(/\b[a-z]/g, c => c.toUpperCase());
  return { label: base, advanced: /\(advanced\)/i.test(raw) };
}

/* Screen 14 Hand-Painted WebP RPG Icons for all 10 Balance Sections */
function balSectionIcon(groupName) {
  const g = (groupName || "").toLowerCase();
  let file = "bal-depth.webp";
  if (g.includes("depth") || g.includes("reward")) {
    file = "bal-depth.webp";
  } else if (g.includes("shiny")) {
    file = "bal-shiny.webp";
  } else if (g.includes("challenge") || g.includes("favour")) {
    file = "bal-challenge.webp";
  } else if (g.includes("money") || g.includes("shop")) {
    file = "bal-money.webp";
  } else if (g.includes("egg")) {
    file = "bal-eggs.webp";
  } else if (g.includes("friendship")) {
    file = "bal-friendship.webp";
  } else if (g.includes("catch")) {
    file = "bal-catching.webp";
  } else if (g.includes("held")) {
    file = "bal-held.webp";
  } else if (g.includes("difficulty") || g.includes("curve")) {
    file = "bal-curves.webp";
  } else if (g.includes("ai")) {
    file = "bal-ai.webp";
  }
  return `<img src="./assets/ui/${file}" alt="" width="32" height="32" />`;
}

/* Screen 14 Hand-Painted Spotted Eggs & Glossy Poké Balls on Map Rows */
function balMapKeyIcon(entryKey) {
  const k = String(entryKey || "").toUpperCase();
  if (k.includes("LUXURY")) {
    // No painted Luxury Ball exists yet; a drawn black-and-gold ball keeps it distinct from the Poké Ball.
    return '<svg class="bk-ball-lux" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="8.5" fill="#1f1d1a" stroke="#0b0a09"/><path d="M1.6 10h16.8" stroke="#d9b15c" stroke-width="2.2"/><path d="M4 6.2h12" stroke="#b8322e" stroke-width="1.3"/><circle cx="10" cy="10" r="2.6" fill="#f3e3b0" stroke="#d9b15c" stroke-width="1.2"/></svg>';
  }
  let file = "";
  if (k.includes("MASTER")) {
    file = "ball-master.webp";
  } else if (k.includes("ROGUE")) {
    file = "ball-rogue.webp";
  } else if (k.includes("ULTRA")) {
    file = "ball-ultra.webp";
  } else if (k.includes("GREAT")) {
    file = "ball-great.webp";
  } else if (k.includes("POKE") || k.includes("BALL")) {
    file = "ball-poke.webp";
  } else if (k.includes("MANAPHY")) {
    file = "egg-manaphy.webp";
  } else if (k.includes("LEGENDARY")) {
    file = "egg-legendary.webp";
  } else if (k.includes("EPIC")) {
    file = "egg-epic.webp";
  } else if (k.includes("RARE")) {
    file = "egg-rare.webp";
  } else if (k.includes("COMMON")) {
    file = "egg-common.webp";
  }
  return file ? `<img src="./assets/ui/${file}" alt="" width="20" height="20" />` : "";
}

/** 16px stroke glyph per knob kind (dial, bars, grid, key list, step curve, toggle). */
function balKindGlyph(kind) {
  const paths = {
    scalar: '<path d="M2.5 11.5a5.5 5.5 0 0 1 11 0"/><path d="M8 11.5l2.6-3.4"/><circle cx="8" cy="11.5" r="1"/>',
    switch: '<rect x="1.5" y="4.5" width="13" height="7" rx="3.5"/><circle cx="11" cy="8" r="2"/>',
    matrix: '<rect x="2" y="2" width="12" height="12" rx="1.5"/><path d="M2 6.5h12M2 10.5h12M6.5 2v12M10.5 2v12"/>',
    array: '<path d="M3 13.5V9.5M6.3 13.5V7.5M9.7 13.5V5.5M13 13.5V3"/>',
    map: '<path d="M2.5 4h2M2.5 8h2M2.5 12h2M7 4h6.5M7 8h6.5M7 12h6.5"/>',
    pairs: '<path d="M2 13.5h3.5V10H9V6.5h3.5V3H14"/>',
  };
  return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${paths[kind] || paths.scalar}</svg>`;
}

/** Shared gradients for the knob charts (one copy per Balance render; referenced from balance.css). */
const BAL_SVG_DEFS = `<svg class="bk-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
  <linearGradient id="bk-g-em" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34d399" stop-opacity="0.42"/><stop offset="1" stop-color="#34d399" stop-opacity="0"/></linearGradient>
  <linearGradient id="bk-g-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f5b942" stop-opacity="0.45"/><stop offset="1" stop-color="#f5b942" stop-opacity="0"/></linearGradient>
</defs></svg>`;

/** Axis labels + unit for a list knob's chart callouts. */
function balSparkMeta(knob) {
  const ax = balAxis(knob);
  return { title: ax.title, labels: ax.labels, unit: balUnit(knob) };
}

function balUnitText(u, v) {
  return `${u.pre ? `${u.pre} ` : ""}${balFmt(v)}${u.u ? ` ${u.u}` : ""}`;
}

/** Trend line of a list knob with a soft area fill and a callout per point; the dashed line is the default when overridden. */
function balSparklineSvg(vals, defVals, meta = {}) {
  const nums = (vals || []).map(Number);
  if (nums.length < 2 || !nums.every(Number.isFinite)) {
    return "";
  }
  const def = (defVals || []).map(Number);
  const changed = def.length === nums.length && def.some((v, i) => v !== nums[i]);
  const pool = changed ? [...nums, ...def] : nums;
  const min = Math.min(...pool);
  const max = Math.max(...pool);
  const W = 64;
  const H = 24;
  const x = i => (i / (nums.length - 1)) * (W - 6) + 3;
  const y = v => (max === min ? H / 2 : H - 4 - ((v - min) / (max - min)) * (H - 8));
  const line = list => list.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const u = meta.unit || { u: "" };
  const step = (W - 6) / (nums.length - 1);
  const hits = nums
    .map((v, i) => {
      const label = meta.labels?.[i] ?? String(i + 1);
      const was = changed && def[i] !== v ? ` · default ${balUnitText(u, def[i])} (${balSigned(v - def[i])})` : "";
      return `<g class="bk-spark-hit" data-tip-title="${esc(`${meta.title || "Slot"} ${label}`)}" data-tip="${esc(`${balUnitText(u, v)}${was}`)}"><rect x="${(x(i) - step / 2).toFixed(1)}" y="0" width="${step.toFixed(1)}" height="${H}"/><line x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="2" y2="${H}"/><circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.6"/></g>`;
    })
    .join("");
  const last = nums.length - 1;
  return `<svg class="bal-spark${changed ? " is-chg" : ""}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path class="bk-spark-area" d="${line(nums)}L${x(last).toFixed(1)},${H}L${x(0).toFixed(1)},${H}Z"/>${changed ? `<path class="bk-spark-def" d="${line(def)}"/>` : ""}<path class="bk-spark-cur" pathLength="1" d="${line(nums)}"/><circle class="bk-spark-end" cx="${x(last).toFixed(1)}" cy="${y(nums[last]).toFixed(1)}" r="2.2"/>${hits}</svg>`;
}

function balShort(v) {
  const a = Math.abs(v);
  if (a >= 1e6 && v % 1e5 === 0) {
    return `${v / 1e6}M`;
  }
  if (a >= 1e4 && v % 100 === 0) {
    return `${v / 1e3}k`;
  }
  return balFmt(v);
}

/** Range gauge for a single value: fill = current, gold tick = default (log scale for very wide ranges). */
function balGaugeHtml(knob) {
  const v = balEffective(knob);
  const def = knob.default;
  const lo = knob.min;
  const hi = knob.max;
  const log = hi - lo >= 1000 && Math.abs(def - lo) < (hi - lo) / 50;
  const pos = x => {
    if (!Number.isFinite(x)) {
      return 0;
    }
    const c = Math.min(hi, Math.max(lo, x));
    const t = log ? Math.log10(1 + c - lo) / Math.log10(1 + hi - lo) : (c - lo) / (hi - lo || 1);
    return Math.round(t * 1000) / 10;
  };
  return `<span class="bk-gauge${balIsOverridden(knob) ? " is-over" : ""}" style="--v:${pos(v)}%;--d:${pos(def)}%" data-tip="Range ${esc(balRangeText(knob))}${log ? " (log scale)" : ""}. Gold tick = default ${esc(balFmt(def))}."><span class="bk-gauge-track"><span class="bk-gauge-fill"></span><span class="bk-gauge-def"></span></span><span class="bk-gauge-ends"><span>${balShort(lo)}</span><span>${balShort(hi)}</span></span></span>`;
}

/** Step chart of a pair ladder with labelled axes; the dashed gold line is the default ladder. */
function balStepChartSvg(knob) {
  const u = balUnit(knob);
  const ok = list =>
    Array.isArray(list)
    && list.length > 0
    && list.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const eff = balEffective(knob);
  const cur = ok(eff) ? eff : knob.default;
  const def = knob.default;
  const changed = !jsonEq(cur, def);
  const W = 336;
  const H = 128;
  const L = 40;
  const R = 20;
  const T = 12;
  const B = 24;
  const upto = /up-to-wave/.test(knob.help);
  const all = changed ? [...cur, ...def] : cur;
  const maxX = Math.max(...all.map(p => p[0])) * (upto ? 1 : 1.12) || 1;
  const rawMin = Math.min(...all.map(p => p[1]));
  const rawMax = Math.max(...all.map(p => p[1]));
  const rough = (rawMax - rawMin) / 2 || Math.abs(rawMax) || 1;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= rough);
  const minY = Math.max(0, Math.floor(rawMin / step) * step);
  const maxY = Math.max(minY + step, Math.ceil(rawMax / step) * step);
  const sx = x => L + (x / maxX) * (W - L - R);
  const sy = yv => T + (1 - (yv - minY) / (maxY - minY)) * (H - T - B);
  const path = list => {
    let d = upto
      ? `M${sx(0).toFixed(1)},${sy(list[0][1]).toFixed(1)}`
      : `M${sx(list[0][0]).toFixed(1)},${sy(list[0][1]).toFixed(1)}`;
    list.forEach((p, i) => {
      const next = list[i + 1];
      if (upto) {
        d += ` H${sx(p[0]).toFixed(1)}${next ? ` V${sy(next[1]).toFixed(1)}` : ""}`;
      } else {
        d += next ? ` H${sx(next[0]).toFixed(1)} V${sy(next[1]).toFixed(1)}` : ` H${sx(maxX).toFixed(1)}`;
      }
    });
    return d;
  };
  const line = path(cur);
  const startX = upto ? sx(0) : sx(cur[0][0]);
  const endX = upto ? sx(cur.at(-1)[0]) : sx(maxX);
  const area = `${line} V${sy(minY).toFixed(1)} H${startX.toFixed(1)} Z`;
  const ticks = [];
  for (let v = minY; v <= maxY + step / 1000; v += step) {
    ticks.push(Math.round(v * 1000) / 1000);
  }
  const grid = ticks
    .map(
      v =>
        `<line class="bk-step-grid" x1="${L}" x2="${W - R}" y1="${sy(v).toFixed(1)}" y2="${sy(v).toFixed(1)}"/><text class="bk-step-tx" x="${L - 6}" y="${(sy(v) + 3.5).toFixed(1)}" text-anchor="end">${balShort(v)}</text>`,
    )
    .join("");
  const xl = cur
    .map(
      p =>
        `<text class="bk-step-tx" x="${sx(p[0]).toFixed(1)}" y="${H - 8}" text-anchor="middle">${u.xShort === "W" ? `W${p[0]}` : p[0]}</text>`,
    )
    .join("");
  const pts = cur
    .map(p => `<circle class="bk-step-pt" cx="${sx(p[0]).toFixed(1)}" cy="${sy(p[1]).toFixed(1)}" r="3"/>`)
    .join("");
  // Hover callouts: one hit column per breakpoint with a guide line, halo and the before/after in the tooltip.
  const xs = cur.map(p => sx(p[0]));
  const hits = cur
    .map((p, i) => {
      const a = i === 0 ? L : (xs[i - 1] + xs[i]) / 2;
      const b = i === cur.length - 1 ? W - R : (xs[i] + xs[i + 1]) / 2;
      const d = def[i];
      const was = changed
        ? d
          ? d[0] !== p[0] || d[1] !== p[1]
            ? ` · default ${d[0]} → ${d[1]}`
            : " · default"
          : " · new breakpoint"
        : "";
      return `<g class="bk-step-hit" data-tip-title="${esc(`${u.x.charAt(0).toUpperCase()}${u.x.slice(1)} ${p[0]}`)}" data-tip="${esc(`${u.y}: ${balFmt(p[1])}${was}`)}"><rect x="${a.toFixed(1)}" y="${T}" width="${(b - a).toFixed(1)}" height="${H - T - B}"/><line x1="${xs[i].toFixed(1)}" x2="${xs[i].toFixed(1)}" y1="${T}" y2="${sy(minY).toFixed(1)}"/><circle cx="${xs[i].toFixed(1)}" cy="${sy(p[1]).toFixed(1)}" r="6"/></g>`;
    })
    .join("");
  return `<svg class="bk-step${changed ? " is-chg" : ""}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(knob.label)}: ${esc(fmtPairs(cur))}">${grid}<line class="bk-step-axis" x1="${L}" x2="${endX.toFixed(1)}" y1="${sy(minY).toFixed(1)}" y2="${sy(minY).toFixed(1)}"/><path class="bk-step-area" d="${area}"/>${changed ? `<path class="bk-step-def" d="${path(def)}"/>` : ""}<path class="bk-step-line" pathLength="1" d="${line}"/>${pts}${xl}${hits}</svg>`;
}

/* Screen 15 Hand-Painted Glass Vitamin Bottle WebPs (keys match CTR_VITAMIN_OPTIONS). */
function ctrVitaminIcon(statKey) {
  const f = ["hp", "atk", "def", "spatk", "spdef", "spd"].includes(statKey) ? statKey : "hp";
  return `<img class="ctr-vit-img" src="./assets/ui/vit-${f}.webp" alt="" width="22" height="22" />`;
}

/**
 * The 52px pillar sub-bar every pillar renders first: sub-view tabs (or the single view's
 * name), an optional surface slot (`extra`: legends, inline filters), a "Review N" jump when
 * the view has open suggestions, and the right-hand meta chip (`meta` overrides the default).
 */
function pillarSubbarHtml(pillar, { meta = "", extra = "" } = {}) {
  const counts = chromeDirtyCounts || dirtyCounts();
  const sugCount = tab => Number(document.querySelector(`nav.tabs button[data-tab="${tab}"]`)?.dataset.sugCount) || 0;
  const itemsByPillar = {
    pokedex: [
      { tab: "pokedex", label: "Single Pok\u00e9mon", dirty: counts.eggN + counts.spN + counts.lsN + counts.tmN },
      { tab: "eggmoves", label: "Bulk Egg Moves", dirty: counts.eggN, sug: sugCount("eggmoves") },
      { tab: "species", label: "Bulk Tier & Cost", dirty: counts.spN, sug: sugCount("species") },
      { tab: "addmon", label: "+ Add a Mon", dirty: 0 },
    ],
    items: [{ tab: "items", label: "Reward Pool Items", dirty: counts.itemN, sug: sugCount("items") }],
    trainers: [
      { tab: "trainers", label: "Battle Factory & Frequency", dirty: counts.trN },
      { tab: "customtrainers", label: "Custom Boss Trainers", dirty: counts.ctrN, sug: sugCount("customtrainers") },
    ],
    game: [
      { tab: "game", label: `Balance Knobs (${KNOBS.length})`, dirty: counts.balN, sug: sugCount("game") },
      { tab: "tournaments", label: "Tournaments", dirty: 0 },
      { tab: "stats", label: "Stats & Formulas", dirty: 0 },
    ],
    assets: [{ tab: "assets", label: "Music & Sprites", dirty: 0 }],
    suggestions: [{ tab: "suggestions", label: "Review Inbox", dirty: 0 }],
  };
  const items = itemsByPillar[pillar];
  if (!items) {
    return "";
  }
  const metaText =
    meta
    || {
      pokedex: `${SPECIES.length.toLocaleString()} species indexed`,
      items: `${ITEMS.length} items \u00b7 5 tiers`,
      trainers: `${FACTORY_SPECIES.length} factory species \u00b7 ${Object.keys(ctr.current).length} custom bosses`,
      game: `${KNOBS.length} validated knobs \u00b7 10 sections`,
    }[pillar]
    || "";
  const reviewN = pillar === "suggestions" ? 0 : sugCount(activeTab);
  const sugHtml = it =>
    it.sug > 0
      ? `<span class="sub-sug" data-tip="${it.sug} open suggestion${it.sug === 1 ? "" : "s"}">${it.sug}</span>`
      : "";
  const dotHtml = it =>
    it.dirty > 0
      ? `<span class="sub-dot" role="img" aria-label="Unsaved changes" data-tip="${it.dirty} unsaved change${it.dirty === 1 ? "" : "s"}"></span>`
      : "";
  // A pillar with one view names it on a static plaque: a one-option switcher is not a control.
  const seg =
    items.length === 1
      ? `<div class="pillar-seg is-single"><h2 class="pillar-title" data-sub-title="${items[0].tab}"><span>${esc(items[0].label)}</span>${sugHtml(items[0])}${dotHtml(items[0])}</h2></div>`
      : `<div class="pillar-seg" role="tablist" aria-label="${esc(PILLAR_TITLES[pillar])} views">
      ${items
        .map(
          it => `<button type="button" role="tab" class="${activeTab === it.tab ? "active" : ""}" aria-selected="${activeTab === it.tab}" data-sub-tab="${it.tab}">
            <span>${esc(it.label)}</span>
            ${sugHtml(it)}
            ${dotHtml(it)}
          </button>`,
        )
        .join("")}
    </div>`;
  return `<div class="pillar-subbar">
    ${seg}
    ${extra ? `<div class="pillar-sub-extra">${extra}</div>` : ""}
    <div class="pillar-sub-end">
      ${reviewN > 0 ? `<button type="button" class="bf-btn is-sm is-gold pillar-sub-review" data-sug-review="${activeTab}">Review ${reviewN} suggestion${reviewN === 1 ? "" : "s"}</button>` : ""}
      ${metaText ? `<span class="pillar-sub-meta">${esc(metaText)}</span>` : ""}
    </div>
  </div>`;
}

function isSpeciesAnyDirty(speciesConst) {
  return (
    !jsonEq(egg.current[speciesConst] || [], egg.baseline[speciesConst] || [])
    || !jsonEq(sp.current[speciesConst], sp.baseline[speciesConst])
    || !jsonEq(learn.current[speciesConst] || [], learn.baseline[speciesConst] || [])
    || !jsonEq(tms.current[speciesConst] || [], tms.baseline[speciesConst] || [])
    || !jsonEq(abil.current[speciesConst], abil.baseline[speciesConst])
  );
}

/* =============================================================================
   POKÉDEX HUB — single-Pokémon dossier (V8 Battle Frontier Emerald)
   Browser column · hero (types, base stats, evolution line, starter & egg pool)
   · egg moves · abilities & innates · learnset / TM workbench with the Move
   Palette · field-exact community suggestions with an inline review card.
   ============================================================================= */
const HUB_DEX_URL = "https://er-stats.pages.dev/data/species-extra.json";
const HUB_STATS = [
  ["HP", "HP"],
  ["Atk", "Attack"],
  ["Def", "Defense"],
  ["SpA", "Sp. Atk"],
  ["SpD", "Sp. Def"],
  ["Spe", "Speed"],
];
const HUB_EGG_ICONS = ["egg-common", "egg-rare", "egg-epic", "egg-legendary"];
const HUB_SUG_SECTIONS = ["species", "eggmoves", "abilities", "learnsets", "tms"];
const HUB_ABIL_SLOTS = ["ability1", "ability2", "hidden", "innate0", "innate1", "innate2"];
/** Slot medallion: gold 1 / 2 / H for the active slots, emerald 1 / 2 / 3 for the ER innates. */
const HUB_ABIL_SHORT = {
  ability1: "1",
  ability2: "2",
  hidden: "H",
  innate0: "1",
  innate1: "2",
  innate2: "3",
};
const HUB_ABIL_BADGE = {
  ability1: "A1",
  ability2: "A2",
  hidden: "H",
  innate0: "I1",
  innate1: "I2",
  innate2: "I3",
};

function hubAbilityById(id) {
  const n = Number(id) || 0;
  if (!n) {
    return null;
  }
  return abilById.get(n) || fullAbilityCatalog().find(a => a.id === n) || null;
}

/** Return matching ability slot keys for a species+ability under scope ("all"|"active"|"innate"). */
function hubSpeciesAbilSlots(speciesConst, abilityId, scope = "all") {
  const cur = abil.current[speciesConst];
  const target = Number(abilityId) || 0;
  if (!cur || !target) {
    return [];
  }
  const slots = [];
  if (scope === "all" || scope === "active") {
    if (cur.ability1 === target) {
      slots.push("ability1");
    }
    if (cur.ability2 === target) {
      slots.push("ability2");
    }
    if (cur.hidden === target) {
      slots.push("hidden");
    }
  }
  if (scope === "all" || scope === "innate") {
    const inn = cur.innates || [];
    if (inn[0] === target) {
      slots.push("innate0");
    }
    if (inn[1] === target) {
      slots.push("innate1");
    }
    if (inn[2] === target) {
      slots.push("innate2");
    }
  }
  return slots;
}

/** Live per-ability unique holder counts across the full Pokédex universe. */
function hubAbilityHolderCounts() {
  const counts = new Map();
  const bump = (id, isInnate, seenAll, seenAct, seenInn) => {
    if (!id) {
      return;
    }
    let rec = counts.get(id);
    if (!rec) {
      rec = { all: 0, active: 0, innate: 0 };
      counts.set(id, rec);
    }
    if (!seenAll.has(id)) {
      seenAll.add(id);
      rec.all += 1;
    }
    if (isInnate) {
      if (!seenInn.has(id)) {
        seenInn.add(id);
        rec.innate += 1;
      }
    } else if (!seenAct.has(id)) {
      seenAct.add(id);
      rec.active += 1;
    }
  };
  for (const s of pokedexSpeciesUniverse()) {
    const cur = abil.current[s.const];
    if (!cur) {
      continue;
    }
    const seenAll = new Set();
    const seenAct = new Set();
    const seenInn = new Set();
    bump(cur.ability1, false, seenAll, seenAct, seenInn);
    bump(cur.ability2, false, seenAll, seenAct, seenInn);
    bump(cur.hidden, false, seenAll, seenAct, seenInn);
    const inn = cur.innates || [];
    bump(inn[0], true, seenAll, seenAct, seenInn);
    bump(inn[1], true, seenAll, seenAct, seenInn);
    bump(inn[2], true, seenAll, seenAct, seenInn);
  }
  return counts;
}

/** Match a species's live abilities against the header search query (>=2 chars). */
function hubQueryAbilityMatches(speciesConst, qLow, qKey) {
  if (!qLow || qLow.length < 2) {
    return null;
  }
  const cur = abil.current[speciesConst];
  if (!cur) {
    return null;
  }
  let bestRank = 99;
  const matched = [];
  for (const slot of HUB_ABIL_SLOTS) {
    const id = getAbilSlot(cur, slot);
    if (!id) {
      continue;
    }
    const a = abilById.get(id);
    if (!a?.name) {
      continue;
    }
    const nLow = a.name.toLowerCase();
    const nKey = speciesSearchKey(a.name);
    let r = 99;
    if (nLow === qLow || (qKey && nKey === qKey)) {
      r = 5;
    } else if (nLow.startsWith(qLow) || (qKey && nKey.startsWith(qKey))) {
      r = 6;
    } else if (nLow.includes(qLow) || (qKey && nKey.includes(qKey))) {
      r = 7;
    }
    if (r < 99) {
      bestRank = Math.min(bestRank, r);
      matched.push({ slot, id, name: a.name });
    }
  }
  return matched.length > 0 ? { rank: bestRank, matched } : null;
}

function hubOpenAbilFilterDrop(input) {
  const drop = input?.parentElement?.querySelector(".hub-abil-filter-drop");
  if (!drop) {
    return;
  }
  const raw = input.value.trim().toLowerCase().replace(/_/g, " ");
  const counts = hubAbilityHolderCounts();
  const catalog = fullAbilityCatalog().map(a => ({
    ...a,
    hay: a.hay || `${a.name} ${a.description || ""}`.toLowerCase(),
    _cnt: counts.get(a.id)?.all || 0,
  }));
  let list;
  if (raw) {
    const ranked = hubPickRank(catalog, raw, a => a.name);
    const bucket = a => {
      const n = a.name.toLowerCase();
      if (n === raw) {
        return 0;
      }
      if (n.startsWith(raw)) {
        return 1;
      }
      if (n.includes(raw)) {
        return 2;
      }
      return 3;
    };
    list = ranked.sort(
      (a, b) =>
        bucket(a) - bucket(b)
        || (b._cnt > 0 ? 1 : 0) - (a._cnt > 0 ? 1 : 0)
        || b._cnt - a._cnt
        || a.name.localeCompare(b.name),
    );
  } else {
    list = catalog.sort((a, b) => b._cnt - a._cnt || a.name.localeCompare(b.name));
  }
  const total = list.length;
  const shown = list.slice(0, 60);
  const clearOpt =
    !raw && hubAbilFilterId > 0
      ? `<button type="button" class="hub-move-opt is-clear" role="option" aria-selected="false" data-hub-pick="0"><b>Show all abilities (clear filter)</b></button>`
      : "";
  const rows = shown.map(a => {
    const isCur = a.id === hubAbilFilterId;
    const customTag = a.custom ? ' <span class="hub-af-custom">✦ Custom</span>' : "";
    const cntCls = a._cnt === 0 ? " is-zero" : "";
    return `<button type="button" class="hub-move-opt is-abil hub-af-opt${isCur ? " is-current" : ""}${a._cnt === 0 ? " is-empty-cnt" : ""}" role="option" aria-selected="false" data-hub-pick="${a.id}"><span class="hub-af-top"><b>${esc(a.name)}${customTag}</b><span class="hub-af-cnt${cntCls}">${a._cnt}</span></span><small>${esc(a.description || "No description recorded.")}</small></button>`;
  });
  drop.innerHTML =
    rows.length > 0
      ? clearOpt
        + rows.join("")
        + (total > shown.length
          ? `<div class="hub-move-more">${total - shown.length} more abilities — keep typing to narrow</div>`
          : "")
      : `<div class="hub-move-empty">No ability matches “${esc(input.value.trim())}”</div>`;
  drop.classList.add("open");
  input.setAttribute("aria-expanded", "true");
  hubPickActivate(input, drop.querySelector(".hub-move-opt:not(:disabled)"));
}

function hubCloseAbilFilterDrop(input) {
  if (!input) {
    return;
  }
  input.parentElement?.querySelector(".hub-abil-filter-drop")?.classList.remove("open");
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
}

function hubSetAbilFilter(id, scope = "all", { autoSelect = true } = {}) {
  const nextId = Number(id) || 0;
  hubAbilFilterId = nextId;
  hubAbilFilterScope = nextId > 0 ? scope || "all" : "all";
  hubAbilFilterEditing = false;
  if (
    autoSelect
    && hubAbilFilterId > 0
    && (!pdSelected || hubSpeciesAbilSlots(pdSelected, hubAbilFilterId, hubAbilFilterScope).length === 0)
  ) {
    const universe = pokedexSpeciesUniverse();
    const firstHolder =
      universe.find(
        s =>
          hubSpeciesAbilSlots(s.const, hubAbilFilterId, hubAbilFilterScope).length > 0
          && (hubTierFilter === "all"
            || (hubTierFilter === "modified" ? isSpeciesAnyDirty(s.const) : usageTierOf(s) === hubTierFilter)),
      ) || universe.find(s => hubSpeciesAbilSlots(s.const, hubAbilFilterId, hubAbilFilterScope).length > 0);
    if (firstHolder) {
      pdSelected = firstHolder.const;
    }
  }
  render();
}
const HUB_CAT = { PHYSICAL: ["PHY", "Physical"], SPECIAL: ["SPE", "Special"], STATUS: ["STA", "Status"] };
const HUB_TYPES = [
  "NORMAL",
  "FIRE",
  "WATER",
  "ELECTRIC",
  "GRASS",
  "ICE",
  "FIGHTING",
  "POISON",
  "GROUND",
  "FLYING",
  "PSYCHIC",
  "BUG",
  "ROCK",
  "GHOST",
  "DRAGON",
  "DARK",
  "STEEL",
  "FAIRY",
];
const HUB_SUG_ICON =
  '<svg class="hub-sug-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h10a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H7.4L4 14.2v-2.7H3a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" fill="currentColor"/><circle cx="5" cy="6.75" r="1" fill="#3a2a06"/><circle cx="8" cy="6.75" r="1" fill="#3a2a06"/><circle cx="11" cy="6.75" r="1" fill="#3a2a06"/></svg>';
const HUB_GRIP_ICON =
  '<svg viewBox="0 0 8 14" aria-hidden="true"><g fill="currentColor"><circle cx="2" cy="2" r="1.2"/><circle cx="6" cy="2" r="1.2"/><circle cx="2" cy="7" r="1.2"/><circle cx="6" cy="7" r="1.2"/><circle cx="2" cy="12" r="1.2"/><circle cx="6" cy="12" r="1.2"/></g></svg>';
const HUB_BOLT_ICON =
  '<svg viewBox="0 0 12 16" aria-hidden="true"><path d="M7.5 0 0 9h4.5L3.5 16 12 6H7l.5-6Z" fill="currentColor"/></svg>';
const HUB_REVERT_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 6.2A5.5 5.5 0 1 1 2.5 9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M1.5 2.8v4h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const HUB_SEARCH_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m10.6 10.6 3.6 3.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
let hubDex = null; // species id → { types, baseStats, bst } from the stats site's species-extra.json
let hubDexState = "idle"; // idle | loading | ready | error
let hubLsSort = "level"; // level | name | type | power
let hubTmSort = "name"; // name | type | power
let hubPalType = "";
let hubPalCat = "";
let hubPalOrder = "name"; // name | type | power
let hubSugPickId = ""; // suggestion the open review card shows (else the revealed / first one)
let hubEggDragFrom = null;
let hubMoveCatalogCache = null;
let hubPointerDown = false;

/**
 * Re-render after a committed edit (blur/Enter). When the edit was committed by
 * pressing on another control, wait until that press has produced its click so
 * the re-render cannot swallow it.
 */
function hubRenderSoon() {
  if (!hubPointerDown) {
    render();
    return;
  }
  document.addEventListener("pointerup", () => setTimeout(render, 0), { once: true, capture: true });
}

/** Types + base stats are not part of the editor data; the stats site publishes them for every species. */
function hubLoadDex() {
  if (hubDexState !== "idle" || typeof fetch !== "function") {
    return;
  }
  hubDexState = "loading";
  fetch(HUB_DEX_URL)
    .then(r => (r.ok ? r.json() : null))
    .then(d => {
      if (!d?.species) {
        hubDexState = "error";
        return;
      }
      hubDex = new Map();
      for (const [id, e] of Object.entries(d.species)) {
        hubDex.set(Number(id), { types: e.types || [], baseStats: e.baseStats || [], bst: e.bst || 0 });
      }
      hubDexState = "ready";
    })
    .catch(() => {
      hubDexState = "error";
    })
    .finally(() => {
      if (activeTab === "pokedex") {
        hubPatchDex();
      }
    });
}

/** Swap the hero's types + stats in place once the dex arrives (a full render would steal focus). */
function hubPatchDex() {
  const s = pdSelected ? spByConst.get(pdSelected) : null;
  if (!s) {
    return;
  }
  const stats = document.querySelector(".hub-shell .hub-hero-stats");
  if (stats) {
    stats.outerHTML = hubStatsHtml(s);
  }
  const types = document.querySelector(".hub-shell .hub-hero-types");
  if (types) {
    types.outerHTML = hubTypesHtml(s);
  }
}

function hubTypeChip(type, extra = "") {
  const t = String(type || "").toUpperCase();
  const known = HUB_TYPES.includes(t);
  return `<span class="hub-type t-${known ? t.toLowerCase() : "unknown"}${extra ? ` ${extra}` : ""}">${esc(t || "—")}</span>`;
}

/** Category tag; `tip` off inside rows whose hover preview already names the category. */
function hubCatTag(cat, tip = true) {
  const c = HUB_CAT[cat];
  return c
    ? `<span class="hub-cat is-${c[0].toLowerCase()}"${tip ? ` data-tip="${c[1]} move"` : ""}>${c[0]}</span>`
    : '<span class="hub-cat is-none">—</span>';
}

const hubPow = m => (m && m.power > 1 ? String(m.power) : "—");
const hubAcc = m => (m && m.accuracy > 0 ? `${m.accuracy}%` : "—");
const hubSprite = s => (s?.slug ? `${SPRITE_BASE}/${s.slug}/front.png` : "");
const hubIconSprite = s => (s?.slug ? `${SPRITE_BASE}/${s.slug}/icon.png` : "");
const HUB_SPR_ROOT = SPRITE_BASE.replace(/\/elite-redux$/, "");
const hubThumbCache = new Map();
const HUB_SPR_PH = "./assets/ui/ball-poke.webp";
const HUB_SPR_BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const HUB_FORMS = {
  GALAR: "Galar",
  ALOLA: "Alola",
  HISUI: "Hisui",
  PALDEA: "Paldea",
  BLOODMOON: "Bloodmoon",
  ETERNAL: "Eternal",
};
const HUB_FORM_RE =
  /^SPECIES_(GALAR|ALOLA|HISUI|PALDEA|BLOODMOON|ETERNAL)_|_(GALAR|ALOLA|HISUI|PALDEA|BLOODMOON|ETERNAL)$/;
/** Sprite per species const: a keyed data URL, "" (the source is already transparent) or null (no sprite anywhere). */
const hubSprCache = new Map();

/** Regional / special form read from the species constant ("Galar" for SPECIES_GALAR_MEOWTH), or "". */
function hubFormOf(s) {
  const m = HUB_FORM_RE.exec(s?.const || "");
  return m ? HUB_FORMS[m[1] || m[2]] : "";
}

function hubFormHtml(s, cls = "hub-mon-form") {
  const form = hubFormOf(s);
  return form && !String(s.name).includes(form) ? ` <span class="${cls}">${form}</span>` : "";
}

/** Forms with no vanilla atlas in er-assets (jsDelivr can leave those requests hanging): straight to the placeholder. */
const HUB_SPR_NO_ATLAS = new Set(["SPECIES_PALDEA_TAUROS", "SPECIES_ETERNAL_FLOETTE", "SPECIES_BLOODMOON_URSALUNA"]);

/** Vanilla atlas used when the Elite Redux sheet is missing (forms carry their suffix: 52-galar). */
function hubSprFallback(s) {
  if (s?.dex === null || s?.dex === undefined || HUB_SPR_NO_ATLAS.has(s.const)) {
    return "";
  }
  const form = hubFormOf(s);
  return `${HUB_SPR_ROOT}/${s.dex}${form ? `-${form.toLowerCase()}` : ""}`;
}

/**
 * Species sprite <img>. GBA sheets ship without alpha (palette 0 is a flat backdrop), so the
 * backdrop colour is keyed out once per species and cached; a missing sheet falls back to the
 * vanilla atlas's first frame, then to a Poké Ball placeholder.
 */
function hubSprImg(s, size, cls = "", alt = "") {
  const hit = s ? hubSprCache.get(s.const) : null;
  const attrs = `alt="${esc(alt)}" width="${size}" height="${size}" draggable="false"`;
  if (hit === null) {
    return `<img class="${cls} is-ph" src="${HUB_SPR_PH}" ${attrs} />`;
  }
  if (hit !== undefined) {
    return `<img class="${cls}" src="${hit || hubSprite(s)}" ${attrs} />`;
  }
  return `<img class="${cls}" src="${hubSprite(s) || HUB_SPR_BLANK}" ${attrs} crossorigin="anonymous" loading="lazy" data-hub-spr="${s.const}" data-hub-fb="${hubSprFallback(s)}" onload="hubSprLoad(this)" onerror="hubSprFail(this)" />`;
}

/** Lightweight 40x40 list thumbnail: loads 0.5 KB 32x64 icon.png (no JSON fetch) and falls back to front.png. */
function hubSprThumbImg(s, size, cls = "", alt = "") {
  const hit = s ? hubThumbCache.get(s.const) : null;
  const attrs = `alt="${esc(alt)}" width="${size}" height="${size}" draggable="false"`;
  if (hit === null) {
    return `<img class="${cls} is-ph" src="${HUB_SPR_PH}" ${attrs} />`;
  }
  if (hit !== undefined) {
    return `<img class="${cls}" src="${hit || hubIconSprite(s)}" ${attrs} />`;
  }
  const iconUrl = hubIconSprite(s);
  if (!iconUrl) {
    return hubSprImg(s, size, cls, alt);
  }
  return `<img class="${cls}" src="${iconUrl}" ${attrs} crossorigin="anonymous" loading="lazy" data-hub-thumb="${s.const}" data-hub-front="${hubSprite(s)}" data-hub-fb="${hubSprFallback(s)}" onload="hubSprThumbLoad(this)" onerror="hubSprThumbFail(this)" />`;
}

/** True when a loaded Pokemon sprite image is an animated multi-frame atlas or strip rather than a single frame. */
function isMultiFramePokemonSheet(img) {
  const w = img?.naturalWidth || 0;
  const h = img?.naturalHeight || 0;
  if (w <= 0 || h <= 0) {
    return false;
  }
  return w > 128 || h > 128 || h > w * 1.5 || w > h * 1.5;
}

/** Fetch & cache any Pokemon TexturePacker/Phaser atlas JSON by exact URL (4s timeout). */
function fetchPokemonAtlasUrl(jsonUrl) {
  if (!jsonUrl || typeof fetch !== "function") {
    return Promise.resolve(null);
  }
  if (pokemonAtlasCache.has(jsonUrl)) {
    return Promise.resolve(pokemonAtlasCache.get(jsonUrl));
  }
  if (pokemonAtlasInflight.has(jsonUrl)) {
    return pokemonAtlasInflight.get(jsonUrl);
  }
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 4000) : 0;
  const req = fetch(jsonUrl, ctl ? { signal: ctl.signal } : undefined)
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null)
    .finally(() => clearTimeout(timer))
    .then(atlas => {
      pokemonAtlasCache.set(jsonUrl, atlas);
      pokemonAtlasInflight.delete(jsonUrl);
      return atlas;
    });
  pokemonAtlasInflight.set(jsonUrl, req);
  return req;
}

const erFirstFrameCache = new Map();
const erFirstFrameInflight = new Map();

/** Draw `frame` of a loaded image; clear every pixel of the corner colour when the sheet has no alpha. */
function hubSprKeyOut(img, frame) {
  try {
    const f = frame || { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
    if (f.w <= 0 || f.h <= 0) {
      return "";
    }
    const c = document.createElement("canvas");
    c.width = f.w;
    c.height = f.h;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    const d = g.getImageData(0, 0, f.w, f.h);
    const p = d.data;
    if (p[3] !== 0) {
      const [r, gr, b] = p;
      for (let i = 0; i < p.length; i += 4) {
        if (p[i] === r && p[i + 1] === gr && p[i + 2] === b) {
          p[i + 3] = 0;
        }
      }
      g.putImageData(d, 0, 0);
    } else if (!frame) {
      return "";
    }
    if (frame && f.w !== f.h) {
      const side = Math.max(f.w, f.h);
      const sq = document.createElement("canvas");
      sq.width = side;
      sq.height = side;
      const sg = sq.getContext("2d");
      sg.drawImage(c, Math.floor((side - f.w) / 2), Math.floor((side - f.h) / 2));
      return sq.toDataURL();
    }
    return c.toDataURL();
  } catch {
    return "";
  }
}

/** Crop frame 0 from a multi-frame Pokemon sheet (2D TexturePacker atlas or legacy strip), cached per URL. */
function erCropMultiFrameSprite(img, rawUrl) {
  const url = String(rawUrl || img?.currentSrc || img?.src || "");
  if (!url || url.startsWith("data:")) {
    return Promise.resolve("");
  }
  if (erFirstFrameCache.has(url)) {
    return Promise.resolve(erFirstFrameCache.get(url));
  }
  if (erFirstFrameInflight.has(url)) {
    return erFirstFrameInflight.get(url);
  }
  const fallbackCropFor = loadedImg => {
    const w = loadedImg.naturalWidth;
    const h = loadedImg.naturalHeight;
    if (h > w * 1.5) {
      return { x: 0, y: 0, w, h: w };
    }
    if (w > h * 1.5) {
      return { x: 0, y: 0, w: h, h };
    }
    const side = Math.min(64, w, h);
    return { x: 0, y: 0, w: side, h: side };
  };
  const jsonUrl = /\.png(?:\?.*)?$/i.test(url) ? url.replace(/\.png(?:\?.*)?$/i, ".json") : "";
  const task = fetchPokemonAtlasUrl(jsonUrl)
    .then(atlas => {
      const info = atlas ? firstAtlasFrame(atlas) : null;
      const tryCrop = loadedImg => {
        const crop = info?.crop || fallbackCropFor(loadedImg);
        return hubSprKeyOut(loadedImg, crop);
      };
      if (img && img.naturalWidth > 0) {
        const direct = tryCrop(img);
        if (direct) {
          return direct;
        }
      }
      // Reload with CORS enabled when the original <img> omitted crossorigin="anonymous".
      return new Promise(resolve => {
        const corsImg = new Image();
        corsImg.crossOrigin = "anonymous";
        corsImg.onload = () => resolve(tryCrop(corsImg));
        corsImg.onerror = () => resolve("");
        corsImg.src = url;
      });
    })
    .then(dataUrl => {
      if (dataUrl) {
        erFirstFrameCache.set(url, dataUrl);
      }
      erFirstFrameInflight.delete(url);
      return dataUrl || "";
    });
  erFirstFrameInflight.set(url, task);
  return task;
}

/** Normalize an Image object for <canvas> rendering (returns single-frame Image when source is a spritesheet). */
function erNormalizeSpriteImage(img, rawUrl, onReady) {
  if (!img || !isMultiFramePokemonSheet(img)) {
    onReady(img);
    return;
  }
  erCropMultiFrameSprite(img, rawUrl).then(dataUrl => {
    if (!dataUrl) {
      onReady(img);
      return;
    }
    const single = new Image();
    single.onload = () => onReady(single);
    single.onerror = () => onReady(img);
    single.src = dataUrl;
  });
}
window.erNormalizeSpriteImage = erNormalizeSpriteImage;

function hubSprApply(key, url) {
  hubSprCache.set(key, url);
  for (const el of document.querySelectorAll(`img[data-hub-spr="${key}"]`)) {
    delete el.dataset.hubSpr;
    el.style.visibility = "";
    if (url === null) {
      el.classList.add("is-ph");
      el.src = HUB_SPR_PH;
    } else if (url) {
      el.src = url;
    }
  }
}

function hubSprThumbApply(key, url) {
  hubThumbCache.set(key, url);
  for (const el of document.querySelectorAll(`img[data-hub-thumb="${key}"]`)) {
    delete el.dataset.hubThumb;
    el.style.visibility = "";
    if (url === null) {
      el.classList.add("is-ph");
      el.src = HUB_SPR_PH;
    } else if (url) {
      el.src = url;
    }
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from the sprite <img onload> attribute in hubSprThumbImg.
function hubSprThumbLoad(img) {
  const key = img.dataset.hubThumb;
  if (!key) {
    return;
  }
  const w = img.naturalWidth || 0;
  const h = img.naturalHeight || 0;
  // Standard ER mini-icon strip is 32x64 (2 frames vertically): crop top 32x32 frame synchronously with zero JSON fetch.
  if (w > 0 && h === w * 2) {
    const cropped = hubSprKeyOut(img, { x: 0, y: 0, w, h: w });
    hubSprThumbApply(key, cropped || hubSprKeyOut(img, null));
    return;
  }
  if (isMultiFramePokemonSheet(img)) {
    img.style.visibility = "hidden";
    erCropMultiFrameSprite(img, img.currentSrc || img.src).then(url => {
      hubSprThumbApply(key, url || hubSprKeyOut(img, null));
    });
    return;
  }
  hubSprThumbApply(key, hubSprKeyOut(img, null));
}

// biome-ignore lint/correctness/noUnusedVariables: called from the sprite <img onerror> attribute in hubSprThumbImg.
function hubSprThumbFail(img) {
  const key = img.dataset.hubThumb;
  if (!key) {
    return;
  }
  const front = img.dataset.hubFront || "";
  if (front) {
    delete img.dataset.hubFront;
    img.src = front;
    return;
  }
  // Fallback to raw.githubusercontent.com once if R2 is still syncing a brand-new upload
  if (img.src.startsWith(ER_ASSETS_R2_BASE) && !img.dataset.hubRawTried) {
    img.dataset.hubRawTried = "1";
    img.src = img.src.replace(ER_ASSETS_R2_BASE, ER_ASSETS_RAW_BASE);
    return;
  }
  // Fall back to standard vanilla atlas / Poké Ball handler
  delete img.dataset.hubThumb;
  img.dataset.hubSpr = key;
  img.onload = () => hubSprLoad(img);
  img.onerror = () => hubSprFail(img);
  hubSprFail(img);
}

// biome-ignore lint/correctness/noUnusedVariables: called from the sprite <img onload> attribute in hubSprImg.
function hubSprLoad(img) {
  const key = img.dataset.hubSpr;
  if (!key) {
    return;
  }
  if (img.src === HUB_SPR_BLANK) {
    hubSprFail(img);
    return;
  }
  if (isMultiFramePokemonSheet(img)) {
    img.style.visibility = "hidden";
    erCropMultiFrameSprite(img, img.currentSrc || img.src).then(url => {
      hubSprApply(key, url || hubSprKeyOut(img, null));
    });
    return;
  }
  const url = hubSprKeyOut(img, null);
  hubSprApply(key, url);
}

// Global capture-phase guard: any Pokemon spritesheet <img> across every studio/tab
// (Trainers, Add a Mon, Encounters, Biome Habitat, Move Studio, Change History, Suggestions)
// automatically crops to frame 0 when its loaded dimensions indicate an animated sheet.
if (typeof document !== "undefined") {
  document.addEventListener(
    "load",
    e => {
      const img = e.target;
      if (!img || img.tagName !== "IMG") {
        return;
      }
      if (img.dataset.hubSpr || img.dataset.hubThumb || img.dataset.erFramed || img.classList.contains("is-sheet")) {
        return;
      }
      const src = img.currentSrc || img.src || "";
      if (!src || src.startsWith("data:") || !src.includes("/images/pokemon/")) {
        return;
      }
      if (!isMultiFramePokemonSheet(img)) {
        return;
      }
      img.dataset.erFramed = "1";
      const cached = erFirstFrameCache.get(src);
      if (cached) {
        img.src = cached;
        return;
      }
      img.style.visibility = "hidden";
      erCropMultiFrameSprite(img, src).then(dataUrl => {
        if (!img.isConnected) {
          return;
        }
        if (dataUrl) {
          img.src = dataUrl;
        }
        img.style.visibility = "";
      });
    },
    true,
  );
}

/** Vanilla atlas fetches by base path, so each fallback URL is requested at most once. */
const hubSprFallbackTried = new Map();

function hubSprFail(img) {
  const key = img.dataset.hubSpr;
  const fb = img.dataset.hubFb;
  if (!key || img.dataset.hubTried) {
    return;
  }
  if (img.src.startsWith(ER_ASSETS_R2_BASE) && !img.dataset.hubRawTried) {
    img.dataset.hubRawTried = "1";
    img.src = img.src.replace(ER_ASSETS_R2_BASE, ER_ASSETS_RAW_BASE);
    return;
  }
  img.dataset.hubTried = "1";
  if (!fb || typeof fetch !== "function") {
    hubSprApply(key, null);
    return;
  }
  // jsDelivr can leave some 403/404 atlas requests hanging in Chrome: give up after 4s (once per atlas).
  if (!hubSprFallbackTried.has(fb)) {
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 4000) : 0;
    hubSprFallbackTried.set(
      fb,
      fetch(`${fb}.json`, ctl ? { signal: ctl.signal } : undefined)
        .then(r => (r.ok ? r.json() : null))
        .catch(() => null)
        .finally(() => clearTimeout(timer)),
    );
  }
  hubSprFallbackTried
    .get(fb)
    .then(atlas => {
      const info = atlas ? firstAtlasFrame(atlas) : null;
      if (!info) {
        return null;
      }
      return new Promise(resolve => {
        const sheet = new Image();
        sheet.crossOrigin = "anonymous";
        sheet.onload = () => resolve(hubSprKeyOut(sheet, info.crop) || null);
        sheet.onerror = () => resolve(null);
        sheet.src = `${fb}.png`;
      });
    })
    .catch(() => null)
    .then(url => hubSprApply(key, url));
}
const hubPlural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

let hubTypePop = null; // { const: string, slot: number | "add" }

function hubTypesHtml(s) {
  const meta = Array.isArray(s?.types) && s.types.length > 0 ? s : spByConst.get(s?.const);
  const runtimeForm = isRuntimeSpeciesForm(s);
  const c = s?.const;
  const liveTypes =
    !runtimeForm && c && Array.isArray(sp.current[c]?.types) && sp.current[c].types.length > 0
      ? sp.current[c].types
      : null;
  const baseTypes = !runtimeForm && c && Array.isArray(sp.baseline[c]?.types) ? sp.baseline[c].types : null;
  const localTypes =
    Array.isArray(meta?.types) && meta.types.length > 0 ? meta.types.map(t => String(t).toUpperCase()) : null;
  const types =
    liveTypes || localTypes || (runtimeForm ? null : hubDex?.get(s.id)?.types?.map(t => String(t).toUpperCase())) || [];
  if (types.length === 0) {
    return !runtimeForm && (hubDexState === "idle" || hubDexState === "loading")
      ? '<div class="hub-hero-types" aria-busy="true"><span class="hub-type is-lg is-skel bf-skel"></span><span class="hub-type is-lg is-skel bf-skel"></span></div>'
      : '<div class="hub-hero-types"><span class="hub-hero-note">Types not published</span></div>';
  }
  const editable = !runtimeForm && !!c;
  if (!editable) {
    return `<div class="hub-hero-types">${types.map(t => hubTypeChip(t, "is-lg")).join("")}</div>`;
  }
  const dirty = !!(baseTypes && !jsonEq(types, baseTypes));
  const popOpen = hubTypePop && hubTypePop.const === c;
  const ord = n => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);
  const chips = types
    .map((t, idx) => {
      const active = popOpen && hubTypePop.slot === idx ? " is-editing" : "";
      return `<button type="button" class="hub-type-btn${active}" data-hub-type-slot="${idx}" data-const="${esc(c)}" title="Click to change or remove ${ord(idx + 1)} type">${hubTypeChip(t, "is-lg")}</button>`;
    })
    .join("");
  const addBtn =
    types.length < 6
      ? `<button type="button" class="hub-type-add${popOpen && hubTypePop.slot === "add" ? " is-editing" : ""}" data-hub-type-add="1" data-const="${esc(c)}" title="Add ${ord(types.length + 1)} type" aria-label="Add ${ord(types.length + 1)} type">+</button>`
      : "";
  const resetBtn = dirty
    ? `<button type="button" class="hub-type-reset" data-hub-revert="types" title="Reset types to saved">Reset</button>`
    : "";
  let popHtml = "";
  if (popOpen) {
    const isAdd = hubTypePop.slot === "add";
    const curSlotType = isAdd ? null : types[hubTypePop.slot];
    const title = isAdd ? `Add ${ord(types.length + 1)} type` : `Change ${ord(hubTypePop.slot + 1)} type`;
    const grid = HUB_TYPES.map(t => {
      const isCurrent = t === curSlotType;
      const isUsedElsewhere = !isCurrent && types.includes(t);
      return `<button type="button" class="hub-type-opt${isCurrent ? " is-current" : ""}${isUsedElsewhere ? " is-used" : ""}" data-hub-type-pick="${t}" data-const="${esc(c)}"${isUsedElsewhere ? " disabled" : ""}>${hubTypeChip(t)}</button>`;
    }).join("");
    const remBtn =
      !isAdd && types.length > 1
        ? `<button type="button" class="hub-type-rem" data-hub-type-remove="${hubTypePop.slot}" data-const="${esc(c)}">Remove ${esc(curSlotType)}</button>`
        : "";
    popHtml = `<div class="hub-type-pop" role="dialog" aria-label="${esc(title)}"><div class="hub-type-pop-hd"><span>${esc(title)}</span>${remBtn}<button type="button" class="hub-type-pop-x" data-hub-type-close="1" aria-label="Close">×</button></div><div class="hub-type-pop-grid">${grid}</div></div>`;
  }
  return `<div class="hub-hero-types is-editable${dirty ? " is-dirty" : ""}">${chips}${addBtn}${resetBtn}${popHtml}</div>`;
}

function hubStatsHtml(s) {
  const meta = spByConst.get(s?.const) || s;
  const runtimeForm = isRuntimeSpeciesForm(s);
  const liveRaw = sp.current[s?.const]?.baseStats;
  const baseRaw = sp.baseline[s?.const]?.baseStats;
  const editable = !runtimeForm && Array.isArray(liveRaw) && liveRaw.length === 6;
  const localVals = editable
    ? liveRaw
    : Array.isArray(meta?.baseStats) && meta.baseStats.length === 6
      ? meta.baseStats.map(Number)
      : null;
  const d = !localVals && !runtimeForm ? hubDex?.get(s.id) : null;
  const loading = !localVals && !d && !runtimeForm && (hubDexState === "idle" || hubDexState === "loading");
  const vals = localVals || (d?.baseStats?.length === 6 ? d.baseStats.map(Number) : null);
  const numOf = v => (v === "" || v === null || v === undefined ? Number.NaN : Number(v));
  const bst = vals ? vals.reduce((a, b) => a + (Number.isFinite(numOf(b)) ? numOf(b) : 0), 0) : 0;
  const baseBst =
    editable && Array.isArray(baseRaw)
      ? baseRaw.reduce((a, b) => a + (Number.isFinite(numOf(b)) ? numOf(b) : 0), 0)
      : bst;
  const diff = editable ? bst - baseBst : 0;
  const dirty = editable && !jsonEq(liveRaw, baseRaw);
  const head = `<div class="hub-stats-head">
    <span class="hub-stats-title">Base stats${editable ? '<span class="hub-stats-hint">Click to edit</span>' : ""}</span>
    <span class="hub-stats-meta">
      ${editable && dirty ? `<button type="button" class="hub-stats-revert" data-hub-revert="stats" data-tip="Discard unsaved base stat edits for this Pokémon">${HUB_REVERT_ICON}<span>Revert</span></button>` : ""}
      ${vals ? `<span class="hub-bst" data-tip="Base stat total">BST <b>${bst}</b>${diff === 0 ? "" : `<small class="hub-stat-diff${diff > 0 ? " is-pos" : " is-neg"}">(${diff > 0 ? "+" : ""}${diff})</small>`}</span>` : ""}
    </span>
  </div>`;
  if (!vals && !loading) {
    return `<div class="hub-hero-stats is-empty">${head}<p class="hub-hero-note">${
      hubDexState === "error"
        ? "Base stats could not be loaded from the stats site."
        : "No published base stats for this species yet."
    }</p></div>`;
  }
  const rows = HUB_STATS.map(([label, name], i) => {
    if (!vals) {
      return `<div class="hub-stat"><span class="hub-stat-l">${label}</span><span class="hub-stat-v">—</span><span class="hub-stat-bar bf-skel"></span></div>`;
    }
    const rawV = vals[i];
    const numV = numOf(rawV);
    const safeV = Number.isFinite(numV) ? Math.max(0, numV) : 0;
    const band = safeV >= 120 ? "hi" : safeV >= 90 ? "good" : safeV >= 60 ? "mid" : "low";
    const ratio = (Math.min(180, safeV) / 180).toFixed(3);
    if (editable) {
      const bv = baseRaw?.[i];
      const bad = !(Number.isInteger(numV) && numV >= 1 && numV <= 255);
      const rowDirty = rawV !== bv;
      return `<label class="hub-stat is-editable${rowDirty ? " is-dirty" : ""}${bad ? " is-invalid" : ""}" style="--i:${i}" title="Click to edit ${name} (1–255)"><span class="hub-stat-l">${label}</span><input type="number" class="hub-stat-v hub-stat-in" min="1" max="255" step="1" value="${esc(rawV ?? "")}" data-hub-stat="${i}" data-const="${esc(s.const)}"${bad ? ' aria-invalid="true"' : ""} aria-label="${esc(s.name)} base ${name}" /><span class="hub-stat-bar"><i class="is-${band}" style="--hub-v:${ratio}"></i></span></label>`;
    }
    // The fill is a full-width bar scaled from the left (transform only, so it can animate in).
    return `<div class="hub-stat" style="--i:${i}" aria-label="${name} ${safeV}"><span class="hub-stat-l">${label}</span><span class="hub-stat-v">${safeV}</span><span class="hub-stat-bar"><i class="is-${band}" style="--hub-v:${ratio}"></i></span></div>`;
  }).join("");
  return `<div class="hub-hero-stats${editable ? " is-editable" : ""}${dirty ? " is-dirty" : ""}"${loading ? ' aria-busy="true"' : ""}>${head}<div class="hub-stats-grid">${rows}</div></div>`;
}

function hubTierCrestHtml(s, tier) {
  if (!tier) {
    // Loading: a shimmer where the crest lands; loaded without a tier: no empty shield at all.
    return usage.loaded || usage.failed
      ? ""
      : '<span class="hub-crest is-loading bf-skel" aria-label="Usage tier loading" data-tip="Usage tier appears once usage data has loaded."></span>';
  }
  const pct = usagePctOf(s);
  const floored = eggBandIndex(currentEggTierOf(s)) < usageBandIndex(pct);
  const tip = `${tier} by usage (${pct.toFixed(2)}%)${floored ? ` — floored by its ${EGG_TIER_NAMES[currentEggTierOf(s)]} egg tier` : ""}`;
  return `<span class="hub-crest" data-tip="${esc(tip)}" aria-label="Usage tier ${esc(tier)}"><img src="./assets/ui/crest-tier-shield.webp" alt="" width="44" height="44" /><b>${esc(tier)}</b></span>`;
}

const HUB_LINE_VARIANT_RE =
  /(?:^SPECIES_|_)(REDUX_B|REDUX|ALOLAN?|GALAR(?:IAN)?|HISUI(?:AN)?|PALDEA(?:N)?|SEVII(?:AN)?|BLOODMOON|ETERNAL|PARTNER)(?:_|$)/;

/** Regional / Redux variant tag for separating independent evo lines (e.g. Redux vs base, Alola vs base). */
function hubLineVariant(s) {
  const m = HUB_LINE_VARIANT_RE.exec(s?.const || "");
  if (!m) {
    return "";
  }
  const v = m[1];
  if (v === "ALOLAN") {
    return "ALOLA";
  }
  if (v === "GALARIAN") {
    return "GALAR";
  }
  if (v === "HISUIAN") {
    return "HISUI";
  }
  if (v === "PALDEAN") {
    return "PALDEA";
  }
  if (v === "SEVIIAN") {
    return "SEVII";
  }
  return v;
}

/** Find the base form of a Mega / alternate form within the SAME regional/Redux variant. */
function hubFormParent(s) {
  if (!s) {
    return null;
  }
  if (isRuntimeSpeciesForm(s)) {
    return spByConst.get(s.baseConst) || spById.get(s.id) || null;
  }
  const variant = hubLineVariant(s);
  if (s.dex !== null && s.dex !== undefined) {
    const sameDex = POKEDEX_SPECIES.filter(p => p.dex === s.dex && hubLineVariant(p) === variant);
    const base =
      sameDex.find(p => EVOS[p.id]?.from?.length > 0 || EVOS[p.id]?.to?.length > 0)
      || sameDex.find(p => p.id === s.dex)
      || sameDex.slice().sort((a, b) => a.const.length - b.const.length || a.id - b.id)[0];
    if (base && base.id !== s.id) {
      return base;
    }
  }
  // Custom ER Megas/forms with dex === null: match longest base const prefix with the same variant.
  let best = null;
  for (const cand of POKEDEX_SPECIES) {
    if (
      cand.id !== s.id
      && hubLineVariant(cand) === variant
      && s.const.startsWith(`${cand.const}_`)
      && (!best || cand.const.length > best.const.length)
    ) {
      best = cand;
    }
  }
  return best;
}

/** Walk from any species/form up to the root base form of its evolution line. */
function hubRootBase(s) {
  if (!s) {
    return null;
  }
  let root = isRuntimeSpeciesForm(s) ? (hubFormParent(s)?.id ?? s.id) : s.id;
  if (!(EVOS[root]?.from?.length > 0 || EVOS[root]?.to?.length > 0)) {
    const parent = hubFormParent(s);
    if (parent) {
      root = parent.id;
    }
  }
  const up = new Set([root]);
  for (let guard = 0; guard < 20; guard++) {
    const prevo = (EVOS[root]?.from || []).find(p => !up.has(p) && spById.has(p));
    if (prevo === undefined) {
      break;
    }
    up.add(prevo);
    root = prevo;
  }
  return spById.get(root) || s;
}

/** The whole evolution line by stage, plus same-dex and prefix-matched Mega & alternate forms, clickable. */
function hubEvoHtml(s) {
  const root = hubRootBase(s)?.id ?? s.id;
  const idStages = [];
  const seenIds = new Set([root]);
  let level = [root];
  while (level.length > 0 && idStages.length < 6) {
    idStages.push(level);
    const next = [];
    for (const id of level) {
      for (const to of EVOS[id]?.to || []) {
        if (!seenIds.has(to) && spById.has(to)) {
          seenIds.add(to);
          next.push(to);
        }
      }
    }
    level = next;
  }
  const stages = idStages.map(ids => ids.map(id => spById.get(id)?.const).filter(Boolean)).filter(st => st.length > 0);
  const seenConsts = new Set(stages.flat());
  // Append Mega and alternate forms that belong to the SAME regional/Redux variant as a species in this line.
  const lineMembers = stages
    .flat()
    .map(c => spByConst.get(c))
    .filter(Boolean);
  const lineDexVariants = new Set(
    lineMembers.filter(m => m.dex !== null && m.dex !== undefined).map(m => `${m.dex}|${hubLineVariant(m)}`),
  );
  const linePrefixEntries = lineMembers.map(m => ({ pre: `${m.const}_`, variant: hubLineVariant(m) }));
  const forms = [];
  for (const cand of POKEDEX_SPECIES) {
    if (seenIds.has(cand.id) || seenConsts.has(cand.const) || !spById.has(cand.id)) {
      continue;
    }
    const candVariant = hubLineVariant(cand);
    const byDex = cand.dex !== null && cand.dex !== undefined && lineDexVariants.has(`${cand.dex}|${candVariant}`);
    const byPrefix = !byDex && linePrefixEntries.some(e => e.variant === candVariant && cand.const.startsWith(e.pre));
    if (byDex || byPrefix) {
      seenIds.add(cand.id);
      seenConsts.add(cand.const);
      forms.push(cand.const);
    }
  }
  // Also append newcomer/runtime battle forms (e.g. Mega Y Kingdra, Mega Z Lucario, Partner Rowlet) keyed by baseConst.
  const lineConsts = new Set([...stages.flat(), ...forms]);
  for (const cand of TRAINER_SPECIES_FORMS) {
    if (!cand?.const || seenConsts.has(cand.const)) {
      continue;
    }
    if (cand.baseConst && lineConsts.has(cand.baseConst)) {
      seenConsts.add(cand.const);
      forms.push(cand.const);
    }
  }
  if (forms.length > 0) {
    stages.push(forms);
  }
  if (stages.length < 2) {
    return '<div class="hub-evo"><span class="hub-evo-label">Evolution</span><span class="hub-hero-note">Does not evolve</span></div>';
  }
  const formSet = new Set(forms);
  const chip = (speciesConst, compact) => {
    const rel = spByConst.get(speciesConst);
    if (!rel) {
      return "";
    }
    const fullLabel = `${rel.name}${hubFormOf(rel) && !rel.name.includes(hubFormOf(rel)) ? ` (${hubFormOf(rel)})` : ""}`;
    let shortLabel = fullLabel;
    if (formSet.has(speciesConst)) {
      const base =
        (isRuntimeSpeciesForm(rel) ? spByConst.get(rel.baseConst) : null)
        || (rel.dex !== null && rel.dex !== undefined
          ? POKEDEX_SPECIES.find(p => p.dex === rel.dex && !formSet.has(p.const))
          : null)
        || hubFormParent(rel);
      if (base && rel.name.startsWith(`${base.name} `)) {
        shortLabel = rel.name.slice(base.name.length + 1);
      } else if (base && rel.name.endsWith(` ${base.name}`)) {
        shortLabel = rel.name.slice(0, -(base.name.length + 1));
      }
    }
    const img = hubSprImg(rel, compact ? 32 : 28, "", "");
    const name = compact ? "" : `<span>${esc(shortLabel)}</span>`;
    if (speciesConst === s.const) {
      return `<span class="hub-evo-chip is-here${compact ? " is-compact" : ""}" aria-current="true"${compact || shortLabel !== fullLabel ? ` data-tip="${esc(fullLabel)}"` : ""} aria-label="${esc(fullLabel)}">${img}${name}</span>`;
    }
    if (!spByConst.has(rel.const)) {
      return `<span class="hub-evo-chip is-static${compact ? " is-compact" : ""}" data-tip="${esc(fullLabel)} is not in the starter pool" aria-label="${esc(fullLabel)}">${img}${name}</span>`;
    }
    const dirty = isSpeciesAnyDirty(rel.const);
    return `<button type="button" class="hub-evo-chip${compact ? " is-compact" : ""}${dirty ? " is-dirty" : ""}" data-pdpick="${rel.const}" data-tip="Open ${esc(fullLabel)}${dirty ? " (unsaved edits)" : ""}" aria-label="Open ${esc(fullLabel)}">${img}${name}</button>`;
  };
  const arrow = '<span class="hub-evo-arrow" aria-hidden="true">›</span>';
  const cols = stages.map(consts => {
    const compact = consts.length > 2;
    const inner = consts.map(c => chip(c, compact)).join("");
    return consts.length > 1
      ? `<span class="hub-evo-branch${compact ? " is-fan" : ""}" role="group" aria-label="Branches">${inner}</span>`
      : inner;
  });
  // No visible label: the › arrows read as a line, and the row keeps its 44px height for every species.
  return `<div class="hub-evo" role="group" aria-label="Evolution line"><div class="hub-evo-line">${cols.join(arrow)}</div></div>`;
}

/** After a render: hero sprite at an integer multiple of its sheet (64 → 128, 96 → 96); evo line fades where it scrolls. */
function hubHeroFit(shell) {
  const line = shell.querySelector(".hub-evo-line");
  if (line) {
    const edge = () => {
      line.classList.toggle("is-clip-end", line.scrollLeft + line.clientWidth < line.scrollWidth - 1);
      line.classList.toggle("is-clip-start", line.scrollLeft > 1);
    };
    const here = line.querySelector(".is-here");
    if (here && line.scrollWidth > line.clientWidth + 1) {
      const targetRight = here.offsetLeft + here.offsetWidth;
      if (targetRight > line.clientWidth) {
        line.scrollLeft = targetRight - line.clientWidth + 4;
      }
    }
    line.addEventListener("scroll", edge, { passive: true });
    edge();
  }
  const img = shell.querySelector(".hub-mon-hero-spr");
  if (!img) {
    return;
  }
  const fit = () => {
    const n = img.naturalWidth;
    const px = !n || n >= 128 || img.classList.contains("is-ph") ? 128 : n * Math.floor(128 / n);
    img.style.setProperty("--hub-spr-px", `${px}px`);
  };
  img.addEventListener("load", fit);
  if (img.complete) {
    fit();
  }
}

function hubMonRowHtml(s, abilMatch = null) {
  const curSp = sp.current[s.const] || {};
  const isStarter = curSp.cost !== undefined || s.cost !== undefined;
  const active = s.const === pdSelected;
  const dirty = isSpeciesAnyDirty(s.const);
  const tier = usageTierOf(s);
  const eggTier = currentEggTierOf(s);
  const cost = curSp.cost ?? s.cost ?? "?";
  const costBad = isStarter && !hubCostOk(cost);
  const sugN = window.communitySuggestions?.speciesCount?.(s.const) || 0;
  let relHint = "";
  if (!isStarter) {
    const formParent = hubFormParent(s);
    const rootBase = hubRootBase(s);
    if (formParent && formParent.const !== s.const) {
      relHint = `Form of ${formParent.name}`;
    } else if (rootBase && rootBase.const !== s.const) {
      relHint = `Evo of ${rootBase.name}`;
    }
  }
  return `<button type="button" class="hub-mon-row${active ? " active" : ""}${dirty ? " dirty" : ""}" data-pdpick="${s.const}" aria-current="${active ? "true" : "false"}" tabindex="${active ? "0" : "-1"}">
    <span class="hub-mon-spr">${hubSprThumbImg(s, 40)}</span>
    <span class="hub-mon-main">
      <span class="hub-mon-name">${esc(currentSpeciesName(s))}${hubFormHtml(s)}</span>
      <span class="hub-mon-sub">${s.dex === null || s.dex === undefined ? "" : `<span class="hub-mon-dex">${pbkDex(s)}</span>`}${
        relHint ? `<span class="hub-mon-dex">${esc(relHint)}</span>` : ""
      }${tier ? `<span class="hub-tier t-${tier}">${tier}</span>` : ""}${
        eggTier === null || eggTier === undefined || !HUB_EGG_ICONS[eggTier]
          ? ""
          : `<img class="hub-mon-egg" src="./assets/ui/${HUB_EGG_ICONS[eggTier]}.webp" alt="${EGG_TIER_NAMES[eggTier]} egg" width="14" height="14" />`
      }${
        abilMatch?.slots?.length > 0
          ? abilMatch.viaQueryName
            ? `<span class="hub-ab-hit-pill" data-tip="Matched ability: ${esc(abilMatch.viaQueryName)} (${abilMatch.slots.map(sl => ABIL_SLOT_LABEL[sl]).join(", ")})">${esc(abilMatch.viaQueryName)} · ${abilMatch.slots.map(sl => HUB_ABIL_BADGE[sl]).join("/")}</span>`
            : abilMatch.slots
                .map(
                  sl =>
                    `<span class="hub-ab-slot-pill${sl.startsWith("innate") ? " is-inn" : " is-act"}" data-tip="${ABIL_SLOT_LABEL[sl]}">${HUB_ABIL_BADGE[sl]}</span>`,
                )
                .join("")
          : ""
      }${dirty ? '<span class="bf-dirty-dot" aria-label="Unsaved edits"></span>' : ""}${
        sugN > 0
          ? `<span class="hub-sug-dot" data-tip="${hubPlural(sugN, "open community suggestion")}">${HUB_SUG_ICON}${sugN}</span>`
          : ""
      }</span>
    </span>
    ${
      isStarter
        ? `<span class="hub-mon-cost${costBad ? " is-invalid" : ""}" aria-label="Starter cost ${esc(cost)}${costBad ? " (invalid)" : ""}">${esc(cost)}</span>`
        : ""
    }
  </button>`;
}

/** Starter cost is a whole number 1–50 (the same rule Save and the bulk view enforce). */
function hubCostOk(cost) {
  return cost !== "" && cost !== null && Number.isInteger(Number(cost)) && Number(cost) >= 1 && Number(cost) <= 50;
}

/* ---- Field-exact community suggestions ------------------------------------ */
function hubSugMoveConstHtml(value) {
  if (!value) {
    return '<span class="hub-sugc-empty">Empty</span>';
  }
  const info = moveInfoByConst(value);
  return `${info ? hubTypeChip(info.type) : ""}<b>${esc(info?.name || prettify(String(value)))}</b>`;
}

function hubSugMoveIdHtml(id) {
  const m = moveById.get(Number(id));
  return `${m ? hubTypeChip(m.type) : ""}<b>${esc(m?.name || `Move ${id}`)}</b>`;
}

const hubSugText = v => `<b>${esc(v)}</b>`;
const hubSugNone = v => `<span class="hub-sugc-empty">${esc(v)}</span>`;

/** Which exact fields one suggestion changes, with the before → after for each. */
function hubSugDiffs(tab, before, after) {
  const out = [];
  if (tab === "eggmoves") {
    const b = Array.isArray(before) ? before : [];
    const a = Array.isArray(after) ? after : [];
    for (let i = 0; i < 4; i++) {
      if ((b[i] || "") !== (a[i] || "")) {
        out.push({
          field: `egg:${i}`,
          label: `Egg move ${i + 1}`,
          from: hubSugMoveConstHtml(b[i]),
          to: hubSugMoveConstHtml(a[i]),
        });
      }
    }
  } else if (tab === "species") {
    const b = before || {};
    const a = after || {};
    if (b.eggTier !== a.eggTier) {
      out.push({
        field: "sp:eggTier",
        label: "Egg tier",
        from: hubSugText(EGG_TIER_NAMES[b.eggTier] ?? "Not in pool"),
        to: hubSugText(EGG_TIER_NAMES[a.eggTier] ?? "Not in pool"),
      });
    }
    if (b.cost !== a.cost) {
      out.push({
        field: "sp:cost",
        label: "Starter cost",
        from: hubSugText(b.cost ?? "—"),
        to: hubSugText(a.cost ?? "—"),
      });
    }
  } else if (tab === "abilities") {
    for (const slot of HUB_ABIL_SLOTS) {
      const x = getAbilSlot(before || EMPTY_ABIL, slot);
      const y = getAbilSlot(after || EMPTY_ABIL, slot);
      if (x !== y) {
        out.push({
          field: `ab:${slot}`,
          label: ABIL_SLOT_LABEL[slot],
          from: x ? hubSugText(abilById.get(x)?.name || `Ability ${x}`) : hubSugNone("Empty"),
          to: y ? hubSugText(abilById.get(y)?.name || `Ability ${y}`) : hubSugNone("Empty"),
        });
      }
    }
  } else if (tab === "learnsets") {
    const b = new Map((Array.isArray(before) ? before : []).map(([l, m]) => [m, l]));
    const a = new Map((Array.isArray(after) ? after : []).map(([l, m]) => [m, l]));
    for (const mv of new Set([...b.keys(), ...a.keys()])) {
      if (b.get(mv) !== a.get(mv)) {
        out.push({
          field: `ls:${mv}`,
          label: `${moveById.get(mv)?.name || `Move ${mv}`}${b.has(mv) && a.has(mv) ? " · level" : ""}`,
          from: b.has(mv) ? hubSugText(`Lv ${b.get(mv)}`) : hubSugNone("Not learned"),
          to: a.has(mv) ? hubSugText(`Lv ${a.get(mv)}`) : hubSugNone("Removed"),
        });
      }
    }
  } else if (tab === "tms") {
    const b = new Set(Array.isArray(before) ? before : []);
    const a = new Set(Array.isArray(after) ? after : []);
    for (const mv of a) {
      if (!b.has(mv)) {
        out.push({
          field: `tm:${mv}`,
          label: "Add to TM pool",
          from: hubSugNone("Not in pool"),
          to: hubSugMoveIdHtml(mv),
        });
      }
    }
    for (const mv of b) {
      if (!a.has(mv)) {
        out.push({
          field: `tm:${mv}`,
          label: "Remove from TM pool",
          from: hubSugMoveIdHtml(mv),
          to: hubSugNone("Removed"),
        });
      }
    }
  }
  return out;
}

/** Every open suggestion for one species, indexed by the exact field it targets. */
function hubSugModel(speciesConst) {
  const api = window.communitySuggestions;
  const sections = {};
  const fields = new Map();
  const all = [];
  for (const tab of HUB_SUG_SECTIONS) {
    const entries = (api?.hubEntries?.(tab, speciesConst) || []).map(e => ({
      ...e,
      tab,
      diffs: hubSugDiffs(tab, e.before, e.after),
    }));
    sections[tab] = entries;
    for (const e of entries) {
      all.push(e);
      for (const d of e.diffs) {
        if (!fields.has(d.field)) {
          fields.set(d.field, []);
        }
        fields.get(d.field).push(e);
      }
    }
  }
  const open = sections[hubOpenSugSection] || [];
  const active = open.find(e => e.id === hubSugPickId) || open.find(e => e.revealed) || open[0] || null;
  return { sections, fields, all, active, activeFields: new Set(active ? active.diffs.map(d => d.field) : []) };
}

/** Small golden icon beside the exact field a suggestion wants to change. */
function hubSugDotHtml(sug, field, label) {
  const list = sug.fields.get(field);
  if (!list || list.length === 0) {
    return "";
  }
  const on = sug.activeFields.has(field);
  const what = `${hubPlural(list.length, "community suggestion")} for ${label}`;
  return `<button type="button" class="hub-sug-pill is-field${on ? " is-on" : ""}" data-hub-sug-toggle="${list[0].tab}" data-hub-sug-id="${esc(list[0].id)}" aria-expanded="${on}" aria-label="${esc(what)}" data-tip="${esc(`${what} — click to review`)}">${HUB_SUG_ICON}${
    list.length > 1 ? `<b>${list.length}</b>` : ""
  }</button>`;
}

/** Section-level count (catches proposals with no visible field yet, e.g. a new TM). */
function hubSugHeadHtml(sug, tab, label) {
  const n = sug.sections[tab]?.length || 0;
  if (n === 0) {
    return "";
  }
  const open = hubOpenSugSection === tab && Boolean(sug.active);
  return `<button type="button" class="hub-sug-pill is-head${open ? " is-on" : ""}" data-hub-sug-toggle="${tab}" aria-expanded="${open}" data-tip="${esc(`${hubPlural(n, "open community suggestion")} for ${label}`)}">${HUB_SUG_ICON}<span>${n}</span></button>`;
}

function hubSugDrawerHtml(sug, tab, s) {
  const e = sug.active;
  if (hubOpenSugSection !== tab || !e || e.tab !== tab) {
    return "";
  }
  const st = e.authorStats || {};
  const meta =
    [
      st.sessionsWon == null ? "" : `${Number(st.sessionsWon).toLocaleString()} wins`,
      st.achievementPoints == null ? "" : `${Number(st.achievementPoints).toLocaleString()} pts`,
    ]
      .filter(Boolean)
      .join(" · ")
    || (e.authorSuggestionCount ? `${e.authorAppliedCount || 0} of ${e.authorSuggestionCount} applied` : "");
  const total = sug.all.length;
  const at = sug.all.indexOf(e) + 1;
  const diffs =
    e.diffs.length > 0
      ? e.diffs
          .map(
            d =>
              `<div class="hub-sugc-diff"><span class="hub-sugc-field">${esc(d.label)}</span><span class="hub-sugc-old">${d.from}</span><span class="hub-sugc-arrow" aria-hidden="true"><svg viewBox="0 0 20 10"><path d="M1 5h16m-4-4 4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="hub-sugc-new">${d.to}</span></div>`,
          )
          .join("")
      : '<p class="hub-sugc-none">Already matches the current values — nothing left to change.</p>';
  const busy = e.pending ? " disabled" : "";
  return `<div class="hub-sug-drawer" data-hub-sug-mount="${tab}">
    <section class="sug-ctx hub-sug-card" id="suggestion-review-${esc(e.id)}" tabindex="-1" aria-label="${esc(`Community suggestion ${at} of ${total} for ${s.name}`)}">
      <div class="hub-sugc-head">
        <span class="hub-sugc-badge">${HUB_SUG_ICON}</span>
        <span class="hub-sugc-kicker">Community suggestion</span>
        <span class="hub-sugc-author"><span class="hub-sugc-avatar" aria-hidden="true">${esc(e.author[0]?.toUpperCase() || "?")}</span><span class="hub-sugc-who"><b>${esc(e.author)}</b>${meta ? `<small>${esc(meta)}</small>` : ""}</span></span>${
          total > 1
            ? `<span class="hub-sugc-count" data-tip="${esc(`Open suggestions for ${s.name}, across every section`)}">${at} of ${total}</span>
        <button type="button" class="bf-btn is-sm hub-sugc-next" data-hub-sug-next="${esc(e.id)}" data-tip="${esc(`Next open suggestion for ${s.name}`)}">Next <span aria-hidden="true">→</span></button>`
            : ""
        }
        <button type="button" class="bf-btn is-sm is-icon is-ghost hub-sugc-close" data-hub-sug-toggle="${tab}" data-hub-sug-close aria-label="Close suggestion">✕</button>
      </div>
      <div class="hub-sugc-diffs">${diffs}</div>
      <p class="hub-sugc-reason">${esc(e.reason || "No reasoning was provided.")}</p>
      ${e.error ? `<div class="hub-sugc-error" role="alert"><span class="hub-sugc-err-ico" aria-hidden="true">▲</span>${esc(e.error)}</div>` : ""}
      <div class="hub-sugc-actions">
        <button type="button" class="bf-btn is-primary" data-hub-sug-act="approve" data-sug-id="${esc(e.id)}"${busy} data-tip="Applies it here as an unsaved edit — Save commits it">✓ Approve &amp; stage</button>
        <button type="button" class="bf-btn is-danger" data-hub-sug-act="dismiss" data-sug-id="${esc(e.id)}"${busy}>✕ Dismiss</button>
        <button type="button" class="bf-btn hub-sugc-inbox" data-hub-sug-inbox="${esc(e.id)}" data-tip="Open this suggestion in the Suggestions inbox">Open in Inbox <span aria-hidden="true">→</span></button>
      </div>
    </section>
  </div>`;
}

/* ---- Dossier sections ----------------------------------------------------- */
function hubRevertBtn(section, label, dirty) {
  return dirty
    ? `<button type="button" class="bf-btn is-sm is-ghost hub-revert" data-hub-revert="${section}" data-tip="Discard unsaved ${label} edits for this Pokémon">${HUB_REVERT_ICON}<span>Revert</span></button>`
    : "";
}

function hubPlaqueHtml(s, sug, runtimeForm) {
  const curSp = sp.current[s.const] || {};
  const isStarter = curSp.cost !== undefined || s.cost !== undefined;
  if (!isStarter) {
    const root = hubRootBase(s);
    const starterRoot =
      root
      && root.const !== s.const
      && spByConst.has(root.const)
      && (sp.current[root.const]?.cost !== undefined || root.cost !== undefined)
        ? root
        : null;
    return `<div class="hub-ivory-plaque" aria-label="Starter and egg pool">
      <div class="hub-plaque-head"><span class="hub-plaque-title">Starter &amp; Egg Pool</span></div>
      <div class="hub-plaque-body">
        <div class="hub-plaque-field"><span class="hub-plaque-note">${
          runtimeForm ? "Battle form — not in the starter or egg pool" : "Not in the starter or egg pool"
        }</span></div>
        ${
          starterRoot
            ? `<div class="hub-plaque-field"><button type="button" class="hub-plaque-link" data-pdpick="${starterRoot.const}" data-tip="Open ${esc(starterRoot.name)} to edit starter cost &amp; egg tier">Edit on ${esc(starterRoot.name)} →</button></div>`
            : ""
        }
      </div>
    </div>`;
  }
  const baseSp = sp.baseline[s.const] || {};
  const dirty = curSp.cost !== baseSp.cost || curSp.eggTier !== baseSp.eggTier;
  const curTier =
    curSp.eggTier === null || curSp.eggTier === "" || curSp.eggTier === undefined ? null : Number(curSp.eggTier);
  const tierField =
    s.eggTier === null
      ? '<span class="hub-plaque-note">Not in the egg pool</span>'
      : `<div class="hub-eggseg${sug.activeFields.has("sp:eggTier") ? " is-sug-target" : ""}" role="radiogroup" aria-label="Egg tier">${EGG_TIER_NAMES.map(
          (n, i) =>
            `<button type="button" role="radio" aria-checked="${curTier === i}" class="hub-eggseg-btn" data-const="${s.const}" data-hub-egg-tier="${i}" data-tip="${n} egg tier"${runtimeForm ? " disabled" : ""}><img src="./assets/ui/${HUB_EGG_ICONS[i]}.webp" alt="" width="16" height="16" /><span>${n}</span></button>`,
        ).join("")}${hubSugDotHtml(sug, "sp:eggTier", "the egg tier")}</div>`;
  const costDirty = curSp.cost !== sp.baseline[s.const]?.cost;
  const costBad = !hubCostOk(curSp.cost);
  return `<div class="hub-ivory-plaque${dirty ? " is-dirty" : ""}" aria-label="Starter and egg pool">
    <div class="hub-plaque-head"><span class="hub-plaque-title">Starter &amp; Egg Pool</span>${
      dirty
        ? `<button type="button" class="hub-plaque-revert" data-hub-revert="sp" data-tip="Discard the unsaved egg tier / cost edit" aria-label="Revert starter and egg pool">${HUB_REVERT_ICON}</button>`
        : ""
    }</div>
    <div class="hub-plaque-body">
    <div class="hub-plaque-field">${tierField}</div>
    <div class="hub-plaque-field hub-cost-field">
      ${
        costBad
          ? '<span class="hub-cost-note" id="hub-cost-err" data-tip="Starter cost must be a whole number from 1 to 50; Save is blocked until it is.">1–50</span>'
          : '<img class="hub-cost-gem" src="./assets/ui/crest-cost-gem.webp" alt="" width="20" height="20" data-tip="Starter cost: 1–50 points" />'
      }
      <div class="hub-cost${sug.activeFields.has("sp:cost") ? " is-sug-target" : ""}">
        <button type="button" class="hub-cost-step" data-const="${s.const}" data-hub-cost-step="-1" aria-label="Decrease starter cost"${runtimeForm || Number(curSp.cost) <= 1 ? " disabled" : ""}>−</button>
        <input type="number" class="sp-cost hub-cost-input${costDirty ? " is-dirty" : ""}${costBad ? " is-invalid" : ""}" data-const="${s.const}" min="1" max="50" step="1" value="${esc(curSp.cost ?? "")}" aria-label="Starter cost"${costBad ? ' aria-invalid="true" aria-describedby="hub-cost-err"' : ""}${runtimeForm ? " disabled" : ""} />
        <button type="button" class="hub-cost-step" data-const="${s.const}" data-hub-cost-step="1" aria-label="Increase starter cost"${runtimeForm || Number(curSp.cost) >= 50 ? " disabled" : ""}>+</button>
        ${hubSugDotHtml(sug, "sp:cost", "the starter cost")}
      </div>
    </div>
    </div>
  </div>`;
}

function hubHeroHtml(s, sug, runtimeForm) {
  const dirty = isSpeciesAnyDirty(s.const);
  const curName = currentSpeciesName(s);
  const baseName = sp.baseline[s.const]?.name ?? s.name;
  const nameDirty = curName !== baseName;
  const trimmedName = curName.trim();
  const nameBad =
    trimmedName.length === 0 || trimmedName.length > 40 || [...trimmedName].some(ch => ch.charCodeAt(0) < 32);
  const renamedFromDefault = Boolean(trimmedName && trimmedName !== s.name);
  const form = hubFormOf(s);
  const long = curName.length > 16;
  const nameWidthCh = Math.max(8, Math.min(34, curName.length + 1));
  const titleEl = runtimeForm
    ? `<h2>${esc(curName)}${form && !curName.includes(form) ? `<small class="hub-hero-form">${form} form</small>` : ""}</h2>`
    : `<div class="hub-name-wrap${nameDirty ? " is-dirty" : ""}${nameBad ? " is-invalid" : ""}${sug.activeFields.has("sp:name") ? " is-sug-target" : ""}">
        <div class="hub-name-stack">
          <input type="text" class="hub-name-input" data-hub-name="${esc(s.const)}" data-prev="${esc(curName)}" value="${esc(curName)}" maxlength="40" size="${nameWidthCh}" style="width:${nameWidthCh}ch" aria-label="Pokémon display name" aria-invalid="${nameBad ? "true" : "false"}" placeholder="${esc(s.name)}" data-tip="Click to rename this Pokémon in-game (1–40 chars)" />
          ${form && !curName.includes(form) ? `<small class="hub-hero-form">${form} form</small>` : ""}
        </div>
        <button type="button" class="hub-name-edit-btn" data-hub-focus-name="${esc(s.const)}" title="Rename Pokémon" aria-label="Rename Pokémon">✎</button>
        ${nameDirty ? `<button type="button" class="hub-name-revert" data-hub-revert="name" data-tip="Discard unsaved name edit">${HUB_REVERT_ICON}<span>Revert</span></button>` : ""}
      </div>`;
  return `<section class="hub-hero" aria-label="${esc(curName)} overview">
    <div class="hub-pedestal">
      <img class="hub-pedestal-img" src="./assets/ui/pedestal.webp" alt="" width="168" height="110" />
      ${hubSprImg(s, 128, "hub-mon-hero-spr", curName)}
    </div>
    <div class="hub-hero-id">
      <div class="hub-hero-title${long ? " is-long" : ""}">${titleEl}${hubTierCrestHtml(s, usageTierOf(s))}${
        dirty ? '<span class="bf-badge is-warn hub-hero-dirty">Unsaved edits</span>' : ""
      }</div>
      <div class="hub-hero-meta">${
        s.dex === null || s.dex === undefined ? "" : `<span class="hub-dex-num">${pbkDex(s)}</span>`
      }<code class="hub-const" data-tip="Species constant">${esc(s.const)}</code>${
        renamedFromDefault
          ? `<span class="hub-renamed-orig" data-tip="Original default species name">was ${esc(s.name)}</span>`
          : ""
      }${
        runtimeForm
          ? '<span class="bf-badge is-info" data-tip="Battle form: bespoke types, stats &amp; abilities; moves come from its base species">Battle form</span>'
          : ""
      }</div>
      ${hubTypesHtml(s)}
    </div>
    ${hubStatsHtml(s)}
    ${hubEvoHtml(s)}
    ${hubPlaqueHtml(s, sug, runtimeForm)}
  </section>
  ${hubSugDrawerHtml(sug, "species", s)}`;
}

function hubEggRowHtml(s, i, val, base, sug) {
  const info = val ? moveInfoByConst(val) : null;
  const valid = !val || MOVE_SET.size === 0 || MOVE_SET.has(val);
  const name = info?.name || (val ? prettify(val) : "");
  const desc = val ? moveDescFor(val, info?.name) : "";
  const field = `egg:${i}`;
  const cls = [
    "hub-egg-row",
    val === base ? "" : "is-dirty",
    val ? "" : "is-empty",
    valid ? "" : "is-invalid",
    sug.activeFields.has(field) ? "is-sug-target" : "",
    i === 3 ? "is-rare" : "",
    info && HUB_TYPES.includes(String(info.type).toUpperCase()) ? `t-${String(info.type).toLowerCase()}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const descText = desc
    ? esc(desc)
    : valid
      ? "No effect text recorded for this move."
      : `“${esc(val)}” is not a known move.`;
  const stats = info
    ? `${hubCatTag(info.category, false)}<span class="hub-egg-stats"><span class="hub-num">${hubPow(info)}${info.power > 1 ? "<small>BP</small>" : ""}</span><span class="hub-num">${hubAcc(info)}</span><span class="hub-num">${info.pp ?? "—"}<small>PP</small></span></span>`
    : "";
  return `<div class="${cls}" data-hub-egg-idx="${i}" role="listitem">
    <button type="button" class="hub-grip" draggable="true" data-hub-egg-grip="${i}" aria-label="Reorder egg move ${i + 1} (drag, or Alt+Arrow keys)" data-tip="Drag to reorder · Alt+↑/↓">${HUB_GRIP_ICON}</button>
    <span class="hub-egg-n"${i === 3 ? ' data-tip="Slot 4 is the rare egg move"' : ""}>${i === 3 ? "★" : i + 1}</span>
    <div class="hub-egg-pick">
      <button type="button" class="hub-egg-name" data-hub-egg-edit="${i}" aria-label="Change egg move ${i + 1}${name ? ` (${esc(name)})` : ""}">${
        val
          ? `<b>${esc(name)}</b>`
          : `<span class="hub-egg-ph">${i === 3 ? "Choose the rare egg move…" : "Choose a move…"}</span>`
      }</button>
      <input class="hub-egg-input" data-pick="move" data-current="${esc(val)}" data-const="${s.const}" data-slot="${i}" value="" placeholder="${val ? `${esc(name)} — type to replace` : "Search moves…"}" spellcheck="false" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="hub-move-drop-${i}" aria-label="Search a move for egg slot ${i + 1}" />
      <div class="hub-move-drop" id="hub-move-drop-${i}" data-hub-move-drop="${i}" role="listbox" aria-label="Matching moves"></div>
      ${hubSugDotHtml(sug, field, `egg move ${i + 1}`)}
    </div>
    ${val ? `<div class="hub-egg-meta">${info ? hubTypeChip(info.type) : ""}${stats}</div>` : ""}
    ${val ? `<p class="hub-egg-desc">${descText}</p>` : ""}
  </div>`;
}

function hubEggReadOnlyRowHtml(i, val) {
  const info = val ? moveInfoByConst(val) : null;
  const name = info?.name || (val ? prettify(val) : "");
  const desc = val ? moveDescFor(val, info?.name) : "";
  const cls = [
    "hub-egg-row",
    "is-readonly",
    val ? "" : "is-empty",
    i === 3 ? "is-rare" : "",
    info && HUB_TYPES.includes(String(info.type).toUpperCase()) ? `t-${String(info.type).toLowerCase()}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const stats = info
    ? `${hubCatTag(info.category, false)}<span class="hub-egg-stats"><span class="hub-num">${hubPow(info)}${info.power > 1 ? "<small>BP</small>" : ""}</span><span class="hub-num">${hubAcc(info)}</span><span class="hub-num">${info.pp ?? "—"}<small>PP</small></span></span>`
    : "";
  return `<div class="${cls}" role="listitem">
    <span class="hub-egg-n"${i === 3 ? ' data-tip="Slot 4 is the rare egg move"' : ""}>${i === 3 ? "★" : i + 1}</span>
    <div class="hub-egg-pick"><span class="hub-egg-name">${val ? `<b>${esc(name)}</b>` : '<span class="hub-egg-ph">Empty</span>'}</span></div>
    ${val ? `<div class="hub-egg-meta">${info ? hubTypeChip(info.type) : ""}${stats}</div>` : ""}
    ${val && desc ? `<p class="hub-egg-desc">${esc(desc)}</p>` : ""}
  </div>`;
}

function hubEggHtml(s, sug) {
  if (!Object.hasOwn(egg.current, s.const)) {
    const root = hubRootBase(s);
    const starterRoot = root && root.const !== s.const && Object.hasOwn(egg.current, root.const) ? root : null;
    const inherited = starterRoot ? egg.current[starterRoot.const] || [] : [];
    return `<section class="hub-card hub-egg" aria-label="Egg moves">
      <div class="hub-sec-head">
        <h3><img src="./assets/ui/egg-common.webp" alt="" width="20" height="20" />Egg Moves</h3>
        <span class="hub-sec-sub">${starterRoot ? `Inherited from ${esc(starterRoot.name)}` : "Not in the egg pool"}</span>
        <span class="hub-sec-tools">${
          starterRoot
            ? `<button type="button" class="bf-btn is-sm is-ghost" data-pdpick="${starterRoot.const}" data-tip="Open ${esc(starterRoot.name)} to edit egg moves">Edit on ${esc(starterRoot.name)} →</button>`
            : ""
        }</span>
      </div>
      ${
        starterRoot
          ? `<div class="hub-egg-list" role="list">${[0, 1, 2, 3].map(i => hubEggReadOnlyRowHtml(i, inherited[i] || "")).join("")}</div>`
          : '<div class="bf-empty" style="padding:18px 12px"><span>This Pokémon does not hatch from eggs and has no starter egg moves.</span></div>'
      }
    </section>`;
  }
  const cur = egg.current[s.const] || [];
  const base = egg.baseline[s.const] || [];
  const dirty = !jsonEq(cur, base);
  return `<section class="hub-card hub-egg" aria-label="Egg moves">
    <div class="hub-sec-head">
      <h3><img src="./assets/ui/egg-common.webp" alt="" width="20" height="20" />Egg Moves</h3>
      <span class="hub-sec-sub">★ rare pick · drag to reorder</span>
      <span class="hub-sec-tools">${hubSugHeadHtml(sug, "eggmoves", "the egg moves")}${hubRevertBtn("egg", "egg move", dirty)}</span>
    </div>
    <div class="hub-egg-list" role="list">${[0, 1, 2, 3].map(i => hubEggRowHtml(s, i, cur[i] || "", base[i] || "", sug)).join("")}</div>
  </section>`;
}

function hubAbilRowHtml(cur, base, slot, sug, readOnly = false, matchIds = null) {
  const id = getAbilSlot(cur, slot);
  const a = abilById.get(id);
  const field = `ab:${slot}`;
  const isInnate = slot.startsWith("innate");
  const scopeOk =
    !hubAbilFilterId || hubAbilFilterScope === "all" || (hubAbilFilterScope === "innate" ? isInnate : !isInnate);
  const isMatch = Boolean(id && matchIds?.has(id) && (id !== hubAbilFilterId || scopeOk));
  const findOn = Boolean(id && hubAbilFilterId === id);
  const findBtn = a
    ? `<button type="button" class="hub-find-abil-btn${findOn ? " is-on" : ""}" data-hub-find-abil="${a.id}" aria-pressed="${findOn}" data-tip="${findOn ? `Clear ability filter (${esc(a.name)})` : `Show all Pokémon with ${esc(a.name)}`}" aria-label="${findOn ? `Clear filter for ${esc(a.name)}` : `Show all Pokémon with ${esc(a.name)}`}">${HUB_SEARCH_ICON}<span>Holders</span></button>`
    : "";
  const studio =
    a && window.erAbilityStudio?.available?.()
      ? `<button type="button" class="hub-studio-btn" data-open-studio="${a.id}" data-tip="Open ${esc(a.name)} in Ability Studio" aria-label="Open ${esc(a.name)} in Ability Studio">${HUB_BOLT_ICON}<span>Studio</span></button>`
      : "";
  const acts = findBtn || studio ? `<span class="hub-abil-acts">${findBtn}${studio}</span>` : "";
  const name = a ? a.name : id ? `Ability ${id}` : "";
  return `<div class="hub-abil-row${id === getAbilSlot(base, slot) ? "" : " is-dirty"}${id ? "" : " is-empty"}${sug.activeFields.has(field) ? " is-sug-target" : ""}${isMatch ? " is-abil-match" : ""}" data-abil-slot="${slot}">
    <span class="hub-abil-slot" aria-hidden="true" data-tip="${ABIL_SLOT_LABEL[slot]}">${HUB_ABIL_SHORT[slot]}</span>
    <div class="hub-abil-combo">
      <button type="button" class="hub-abil-name" data-hub-abil-edit="${slot}"${readOnly ? " disabled" : ""} aria-label="${ABIL_SLOT_LABEL[slot]}${name ? `: ${esc(name)}` : ": empty"}${readOnly ? "" : " — change"}">${
        name ? `<b>${esc(name)}</b>` : '<span class="hub-egg-ph">Choose an ability…</span>'
      }</button>
      ${
        readOnly
          ? ""
          : `<input class="hub-abil-input" data-pick="ability" data-current="${id || ""}" data-slot="${slot}" value="" placeholder="Search abilities…" spellcheck="false" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="hub-abil-drop-${slot}" aria-label="Search an ability for ${ABIL_SLOT_LABEL[slot]}" />
      <div class="hub-move-drop is-abil" id="hub-abil-drop-${slot}" role="listbox" aria-label="Matching abilities"></div>`
      }
      ${hubSugDotHtml(sug, field, ABIL_SLOT_LABEL[slot])}
    </div>
    ${acts}
    <p class="hub-abil-desc">${a ? esc(a.description || "No description recorded.") : "Empty slot."}</p>
  </div>`;
}

function hubAbilHtml(s, sug, runtimeForm, matchIds = null) {
  const cur = abil.current[s.const] || EMPTY_ABIL;
  const base = abil.baseline[s.const] || EMPTY_ABIL;
  const dirty = !jsonEq(abil.current[s.const], abil.baseline[s.const]);
  return `<section class="hub-card hub-abil" aria-label="Abilities and ER innates">
    <div class="hub-sec-head">
      <h3><img src="./assets/ui/nav-studio.webp" alt="" width="20" height="20" />Abilities &amp; Innates</h3>
      <span class="hub-sec-sub">${runtimeForm ? (s.abilities ? "Bespoke battle form kit (read-only)" : "Inherited from the base species") : '<span class="hub-abil-key"><i></i>3 active<i class="is-innate"></i>3 ER innate</span>'}</span>
      <span class="hub-sec-tools">${hubSugHeadHtml(sug, "abilities", "the abilities")}${runtimeForm ? "" : hubRevertBtn("abil", "ability", dirty)}</span>
    </div>
    <div class="hub-abil-grid" data-pick-group><span class="hub-abil-glabel">Active</span><span class="hub-abil-glabel is-innate">ER innates</span>${[
      "ability1",
      "innate0",
      "ability2",
      "innate1",
      "hidden",
      "innate2",
    ]
      .map(slot => hubAbilRowHtml(cur, base, slot, sug, runtimeForm, matchIds))
      .join("")}</div>
  </section>`;
}

function hubMoveCompare(order) {
  const byName = (a, b) => (a.m?.name || "").localeCompare(b.m?.name || "");
  if (order === "type") {
    return (a, b) => (a.m?.type || "").localeCompare(b.m?.type || "") || byName(a, b);
  }
  if (order === "power") {
    return (a, b) => (b.m?.power || 0) - (a.m?.power || 0) || byName(a, b);
  }
  if (order === "level") {
    return (a, b) => a.lvl - b.lvl || a.idx - b.idx;
  }
  return byName;
}

function hubMoveCells(m) {
  return `${m ? hubTypeChip(m.type) : '<span class="hub-type is-blank">—</span>'}${hubCatTag(m?.category)}<span class="hub-num is-pow">${hubPow(m)}</span><span class="hub-num is-acc">${hubAcc(m)}</span><span class="hub-num is-pp">${m?.pp ?? "—"}</span>`;
}

function hubPalRowHtml(m, known) {
  const desc = m.isCustom && m.description ? m.description : moveDescFor(m.constKey || "", m.name);
  const has = known.has(m.id);
  const customBadge = m.isCustom
    ? `<span class="badge" style="font-size:10px;padding:1px 5px;margin-left:4px;background:rgba(217,180,90,0.18);border:1px solid rgba(217,180,90,0.5);color:#f5df9c" title="Custom Move #${m.id} (${esc(m.customSlug || "")})">✦ Custom</span>`
    : "";
  return `<button type="button" class="pal-move${has ? " is-known" : ""}" draggable="true" role="listitem" data-moveid="${m.id}" data-type="${esc(m.type)}" data-cat="${esc(m.category)}" aria-label="${esc(
    `${m.name}${m.isCustom ? ` (Custom #${m.id})` : ""}: ${prettify(m.type)} · ${prettify(m.category)} · Pow ${hubPow(m)} · Acc ${hubAcc(m)} · PP ${m.pp} — ${desc || "No effect text recorded."}${has ? " (already in this list)" : ""}`,
  )}"><i class="hub-pal-type t-${String(m.type).toLowerCase()}" aria-hidden="true"></i><span class="mname">${esc(m.name)}${customBadge}</span>${
    has ? '<span class="hub-pal-known" aria-label="Already in the list">✓</span>' : ""
  }${hubCatTag(m.category, false)}<span class="hub-num">${hubPow(m)}</span></button>`;
}

const HUB_PAL_CHUNK = 120;
let hubPalMatches = [];
let hubPalShown = 0;
let hubPalKnown = new Set();

/** Hub palette: match every usable move against search + type + category, then render it in chunks as it scrolls. */
function hubPalFill() {
  const pal = document.getElementById("pal");
  if (!pal) {
    return;
  }
  const q = palQuery.trim().toLowerCase();
  const c = pdSelected;
  hubPalKnown = new Set(hubMoveTab === "learnsets" ? (learn.current[c] || []).map(([, m]) => m) : tms.current[c] || []);
  hubPalMatches = MOVES_RICH.filter(
    m =>
      hubMoveUsable(m)
      && (!hubPalType || m.type === hubPalType)
      && (!hubPalCat || m.category === hubPalCat)
      && (!q
        || `${m.name} ${m.type} ${m.category} ${m.isCustom ? `custom ${m.customSlug || ""} ${m.id}` : ""}`
          .toLowerCase()
          .includes(q)),
  )
    .map(m => ({ m }))
    .sort(hubMoveCompare(hubPalOrder))
    .map(x => x.m);
  hubPalShown = 0;
  pal.innerHTML = "";
  const n = hubPalMatches.length;
  const count = document.getElementById("pal-count");
  if (count) {
    count.textContent = `${n.toLocaleString()} move${n === 1 ? "" : "s"}`;
  }
  if (n === 0) {
    const why = [
      q ? `“${palQuery.trim()}”` : "",
      hubPalType ? prettify(hubPalType) : "",
      hubPalCat ? HUB_CAT[hubPalCat]?.[1] : "",
    ]
      .filter(Boolean)
      .join(" · ");
    pal.innerHTML = `<div class="bf-empty hub-pal-empty"><strong>No move matches</strong><span>${esc(why)}</span><button type="button" class="bf-btn is-sm" data-hub-pal-clear>Clear search &amp; filters</button></div>`;
    return;
  }
  hubPalMore();
}

function hubPalMore() {
  const pal = document.getElementById("pal");
  if (!pal || hubPalShown >= hubPalMatches.length) {
    return;
  }
  const next = hubPalMatches.slice(hubPalShown, hubPalShown + HUB_PAL_CHUNK);
  hubPalShown += next.length;
  pal.insertAdjacentHTML("beforeend", next.map(m => hubPalRowHtml(m, hubPalKnown)).join(""));
}

/** Collect all pre-evolution ancestors for a species (nearest first), including base form for Megas/forms. */
function prevoSpeciesFor(s) {
  if (!s) {
    return [];
  }
  const result = [];
  const seen = new Set([s.id]);
  const queue = [];
  if (EVOS[s.id]?.from?.length > 0) {
    for (const p of EVOS[s.id].from) {
      queue.push(p);
    }
  } else {
    const parent = hubFormParent(s);
    if (parent && !seen.has(parent.id)) {
      queue.push(parent.id);
    }
  }
  while (queue.length > 0 && result.length < 12) {
    const pid = queue.shift();
    if (seen.has(pid)) {
      continue;
    }
    seen.add(pid);
    const spObj = spById.get(pid);
    if (spObj) {
      result.push(spObj);
    }
    for (const up of EVOS[pid]?.from || []) {
      if (!seen.has(up)) {
        queue.push(up);
      }
    }
  }
  return result;
}

/** Compute moves present on any pre-evolution that the species doesn't already have. */
function missingPrevoMoves(s, mode) {
  const prevos = prevoSpeciesFor(s);
  if (prevos.length === 0) {
    return { prevos, missing: [] };
  }
  const c = s.const;
  if (mode === "learnsets") {
    const known = new Set((learn.current[c] || []).map(([, mv]) => mv));
    const missingByMove = new Map();
    for (const p of prevos) {
      for (const [lvl, mv] of learn.current[p.const] || []) {
        if (known.has(mv)) {
          continue;
        }
        const prev = missingByMove.get(mv);
        if (prev === undefined || lvl < prev) {
          missingByMove.set(mv, lvl);
        }
      }
    }
    const missing = [...missingByMove.entries()]
      .map(([mv, lvl]) => [lvl, mv])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return { prevos, missing };
  }
  const known = new Set(tms.current[c] || []);
  const missingSet = new Set();
  for (const p of prevos) {
    for (const mv of tms.current[p.const] || []) {
      if (!known.has(mv)) {
        missingSet.add(mv);
      }
    }
  }
  return { prevos, missing: [...missingSet] };
}

function hubMovesHtml(s, sug, runtimeForm) {
  const c = s.const;
  const isLs = hubMoveTab === "learnsets";
  const lsCur = learn.current[c] || [];
  const lsBase = learn.baseline[c] || [];
  const tmCur = tms.current[c] || [];
  const tmBase = tms.baseline[c] || [];
  let listHtml;
  let removed;
  let dirty;
  let moved = 0;
  const drawer = hubSugDrawerHtml(sug, isLs ? "learnsets" : "tms", s);
  let drawerPlaced = false;
  // The review card mounts right under the first row it changes (else above the list).
  const withDrawer = (html, field) => {
    if (drawer && !drawerPlaced && sug.activeFields.has(field)) {
      drawerPlaced = true;
      return html + drawer;
    }
    return html;
  };
  if (isLs) {
    const baseKeys = new Set(lsBase.map(([l, m]) => `${l}:${m}`));
    const curKeys = new Set(lsCur.map(([l, m]) => `${l}:${m}`));
    const baseIds = new Set(lsBase.map(([, m]) => m));
    const curIds = new Set(lsCur.map(([, m]) => m));
    removed = [...baseIds].filter(m => !curIds.has(m)).length;
    moved = [...baseKeys].filter(k => !curKeys.has(k) && curIds.has(Number(k.split(":")[1]))).length;
    dirty = !jsonEq(lsCur, lsBase);
    const rows = lsCur.map(([lvl, mv], idx) => ({ lvl, mv, idx, m: moveById.get(mv) })).sort(hubMoveCompare(hubLsSort));
    listHtml = rows
      .map(r => {
        const name = r.m?.name || `Move #${r.mv}`;
        const field = `ls:${r.mv}`;
        return withDrawer(
          `<div class="hub-ml-row${baseKeys.has(`${r.lvl}:${r.mv}`) ? "" : " is-dirty"}${sug.activeFields.has(field) ? " is-sug-target" : ""}" data-idx="${r.idx}" data-moveid="${r.mv}">
          <input class="ls-level" type="number" min="1" max="100" value="${r.lvl}" data-idx="${r.idx}" aria-label="Level for ${esc(name)}"${runtimeForm ? " disabled" : ""} />
          <span class="hub-ml-name"><b>${esc(name)}</b>${r.m?.isCustom ? '<span class="badge" style="font-size:10px;padding:1px 5px;margin-left:5px;background:rgba(217,180,90,0.18);border:1px solid rgba(217,180,90,0.5);color:#f5df9c">✦ Custom</span>' : ""}${r.lvl === 1 ? '<span class="hub-ml-start" aria-label="Known from the start">Start</span>' : ""}${hubSugDotHtml(sug, field, name)}</span>
          ${hubMoveCells(r.m)}
          <span class="hub-sug-slot"></span>
          ${runtimeForm ? "<span></span>" : `<button type="button" class="ls-del hub-ml-del" data-idx="${r.idx}" aria-label="Remove ${esc(name)}">✕</button>`}
        </div>`,
          field,
        );
      })
      .join("");
  } else {
    removed = tmBase.filter(id => !tmCur.includes(id)).length;
    dirty = !jsonEq(tmCur, tmBase);
    const rows = tmCur.map((mv, idx) => ({ mv, idx, lvl: 0, m: moveById.get(mv) })).sort(hubMoveCompare(hubTmSort));
    listHtml = rows
      .map(r => {
        const name = r.m?.name || `Move #${r.mv}`;
        const field = `tm:${r.mv}`;
        return withDrawer(
          `<div class="hub-ml-row${tmBase.includes(r.mv) ? "" : " is-dirty"}${sug.activeFields.has(field) ? " is-sug-target" : ""}" data-moveid="${r.mv}">
          <span class="hub-ml-name"><b>${esc(name)}</b>${r.m?.isCustom ? '<span class="badge" style="font-size:10px;padding:1px 5px;margin-left:5px;background:rgba(217,180,90,0.18);border:1px solid rgba(217,180,90,0.5);color:#f5df9c">✦ Custom</span>' : ""}${hubSugDotHtml(sug, field, name)}</span>
          ${hubMoveCells(r.m)}
          <span class="hub-sug-slot"></span>
          ${runtimeForm ? "<span></span>" : `<button type="button" class="tm-del hub-ml-del" data-moveid="${r.mv}" aria-label="Remove ${esc(name)}">✕</button>`}
        </div>`,
          field,
        );
      })
      .join("");
  }
  const count = isLs ? lsCur.length : tmCur.length;
  const sortOpts = (isLs ? [["level", "Level"]] : []).concat([
    ["name", "Name"],
    ["type", "Type"],
    ["power", "Power"],
  ]);
  const sortVal = isLs ? hubLsSort : hubTmSort;
  const empty = `<div class="bf-empty hub-ml-empty">${
    runtimeForm
      ? `This battle form uses its base species ${isLs ? "level-up" : "TM"} pool.`
      : `No ${isLs ? "level-up" : "TM"} moves yet. Click or drag a move from the Move Palette.`
  }</div>`;
  const palette = runtimeForm
    ? `<aside class="hub-pal is-off"><div class="bf-empty">Inherited from the base species — edit it there.</div></aside>`
    : `<aside class="hub-pal" aria-label="Move Palette">
        <div class="hub-pal-head"><h4>Move Palette</h4><span class="hub-pal-count" id="pal-count"></span></div>
        <label class="hub-search">${HUB_SEARCH_ICON}<input id="pal-search" type="search" class="bf-input is-sm" placeholder="Search moves…" autocomplete="off" value="${esc(palQuery)}" aria-label="Search moves" /></label>
        <div class="hub-pal-filters">
          <select class="bf-select is-sm" data-hub-pal="type" aria-label="Filter by type"><option value="">All types</option>${HUB_TYPES.map(t => `<option value="${t}"${hubPalType === t ? " selected" : ""}>${prettify(t)}</option>`).join("")}</select>
          <select class="bf-select is-sm" data-hub-pal="cat" aria-label="Filter by category"><option value="">All cats</option>${Object.entries(
            HUB_CAT,
          )
            .map(([k, v]) => `<option value="${k}"${hubPalCat === k ? " selected" : ""}>${v[1]}</option>`)
            .join("")}</select>
          <select class="bf-select is-sm" data-hub-pal="order" aria-label="Sort moves">${[
            ["name", "A–Z"],
            ["type", "By type"],
            ["power", "By power"],
          ]
            .map(([k, v]) => `<option value="${k}"${hubPalOrder === k ? " selected" : ""}>${v}</option>`)
            .join("")}</select>
        </div>
        <div class="hub-pal-add">${
          isLs
            ? `<label>Add at Lv <input id="pd-newlevel" class="bf-input is-sm is-num" type="number" min="1" max="100" value="${newMoveLevel}" /></label><span>click or drag a move in</span>`
            : "<span>Click or drag a move into the TM pool</span>"
        }</div>
        <div class="pal hub-pal-list" id="pal" role="list" aria-label="Moves to add"></div>
      </aside>`;
  return `<section class="hub-card hub-moves" aria-label="Moves">
    <div class="hub-moves-head">
      <div class="hub-tabs" role="tablist" aria-label="Move pools">
        <button type="button" role="tab" class="hub-tab${isLs ? " active" : ""}" aria-selected="${isLs}" data-hub-move-tab="learnsets">Level-Up Learnset <span class="hub-tab-n">${lsCur.length}</span>${
          jsonEq(lsCur, lsBase) ? "" : '<span class="bf-dirty-dot" aria-label="Unsaved edits"></span>'
        }</button>
        <button type="button" role="tab" class="hub-tab${isLs ? "" : " active"}" aria-selected="${!isLs}" data-hub-move-tab="tms">TM Pool <span class="hub-tab-n">${tmCur.length}</span>${
          jsonEq(tmCur, tmBase) ? "" : '<span class="bf-dirty-dot" aria-label="Unsaved edits"></span>'
        }</button>
      </div>
      <span class="hub-sec-tools">
        ${(() => {
          if (runtimeForm) {
            return "";
          }
          const mode = isLs ? "learnsets" : "tms";
          const { prevos, missing } = missingPrevoMoves(s, mode);
          if (missing.length === 0) {
            return "";
          }
          const fromLabel = prevos.length === 1 ? prevos[0].name : "prevos";
          const fromList = prevos.map(p => p.name).join(", ");
          const kind = isLs ? "level-up" : "TM";
          return `<button type="button" class="bf-btn is-sm" data-hub-inherit-prevos="${mode}" title="Add ${missing.length} missing ${kind} move${missing.length === 1 ? "" : "s"} from ${esc(fromList)}">+ ${missing.length} from ${esc(fromLabel)}</button>`;
        })()}
        ${
          removed + moved > 0
            ? `<span class="bf-badge is-warn">${[removed ? `${removed} removed` : "", moved ? `${moved} moved` : ""].filter(Boolean).join(" · ")}</span>`
            : ""
        }
        ${hubSugHeadHtml(sug, isLs ? "learnsets" : "tms", isLs ? "the learnset" : "the TM pool")}
        <label class="bf-sort hub-sort">Sort <select class="bf-select" data-hub-sort="${isLs ? "learnsets" : "tms"}" aria-label="Sort ${isLs ? "learnset" : "TM pool"}">${sortOpts
          .map(([k, v]) => `<option value="${k}"${sortVal === k ? " selected" : ""}>${v}</option>`)
          .join("")}</select></label>
        ${runtimeForm ? "" : hubRevertBtn(isLs ? "learn" : "tm", isLs ? "learnset" : "TM pool", dirty)}
      </span>
    </div>
    <div class="hub-moves-body">
      <div class="hub-movelist${isLs ? " is-ls" : " is-tm"}" data-drop="${isLs ? "learn" : "tm"}" aria-label="${isLs ? "Level-up learnset" : "TM pool"}, ${hubPlural(count, "move")}">
        <div class="hub-ml-cols" aria-hidden="true">${isLs ? "<span>Lv</span>" : ""}<span>Move</span><span>Type</span><span>Cat</span><span class="is-pow">Pow</span><span class="is-acc">Acc</span><span class="is-pp">PP</span><span></span><span></span></div>
        ${drawer && !drawerPlaced ? drawer : ""}${listHtml || empty}
      </div>
      ${palette}
    </div>
  </section>`;
}

/* ---- Shared move / ability picker (Hub, Bulk Egg Moves, Add a Mon) ---------- */
/** Real, learnable moves only: Z-moves and Max moves carry no type / category in the build data. */
function hubMoveUsable(info) {
  return Boolean(info && HUB_TYPES.includes(String(info.type || "").toUpperCase()) && HUB_CAT[info.category]);
}

function hubMoveCatalog() {
  if (!hubMoveCatalogCache || hubMoveCatalogCache.src !== MOVES) {
    const list = [];
    for (const c of MOVES) {
      const info = moveInfoByConst(c);
      if (!hubMoveUsable(info)) {
        continue;
      }
      list.push({
        c,
        info,
        name: info.name || prettify(c),
        hay: `${info.name} ${c.replace(/_/g, " ")} ${info.type} ${info.isCustom ? `custom ${info.customSlug || ""} ${info.id}` : ""}`.toLowerCase(),
      });
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    hubMoveCatalogCache = { src: MOVES, list };
  }
  return hubMoveCatalogCache.list;
}

/** Values already used next to this picker (the other egg slots / abilities), so they can't be picked twice. */
function hubPickTaken(input) {
  const kind = input.dataset.pick || "move";
  const slot = input.dataset.slot;
  if (kind === "move" && input.dataset.const && slot !== undefined) {
    return new Set((egg.current[input.dataset.const] || []).filter((v, i) => v && i !== Number(slot)));
  }
  const group = input.closest("[data-pick-group]");
  if (!group) {
    return new Set();
  }
  return new Set(
    [...group.querySelectorAll(`[data-pick="${kind}"]`)]
      .filter(el => el !== input)
      .map(el => el.dataset.current || (kind === "move" && el.dataset.was === undefined ? el.value : ""))
      .filter(Boolean),
  );
}

/** Rank: name starts with the query, then name contains it, then the rest of the haystack (effect text). */
function hubPickRank(list, raw, nameOf) {
  if (!raw) {
    return list;
  }
  const starts = [];
  const contains = [];
  const other = [];
  for (const x of list) {
    const n = nameOf(x).toLowerCase();
    if (n.startsWith(raw)) {
      starts.push(x);
    } else if (n.includes(raw)) {
      contains.push(x);
    } else if (x.hay.includes(raw)) {
      other.push(x);
    }
  }
  return [...starts, ...contains, ...other];
}

/** Fill the picker's listbox from its input (data-pick = move | ability, data-current = stored value). */
function hubOpenMoveDrop(input) {
  const drop = input.parentElement?.querySelector(".hub-move-drop");
  if (!drop) {
    return;
  }
  const kind = input.dataset.pick || "move";
  const raw = input.value.trim().toLowerCase().replace(/_/g, " ");
  const taken = hubPickTaken(input);
  const current = input.dataset.current || "";
  const takenMsg =
    kind === "move" ? "Already one of this Pokémon's egg moves" : "Already one of this Pokémon's abilities";
  let rows;
  let total;
  if (kind === "ability") {
    const list = hubPickRank(
      fullAbilityCatalog().map(a => ({ ...a, hay: a.hay || `${a.name} ${a.description || ""}`.toLowerCase() })),
      raw,
      a => a.name,
    );
    total = list.length;
    rows = list.slice(0, 40).map(a => {
      const v = String(a.id);
      return `<button type="button" class="hub-move-opt is-abil${v === current ? " is-current" : ""}" role="option" aria-selected="false" data-hub-pick="${v}"><b>${esc(a.name)}</b><small>${esc(a.description || "No description recorded.")}</small></button>`;
    });
  } else {
    const list = hubPickRank(hubMoveCatalog(), raw, m => m.name);
    total = list.length;
    rows = list.slice(0, 40).map(m => {
      const used = taken.has(m.c);
      const desc = m.info.isCustom && m.info.description ? m.info.description : moveDescFor(m.c, m.info.name);
      const customBadge = m.info.isCustom
        ? ` <span class="badge" style="font-size:10px;padding:1px 5px;background:rgba(217,180,90,0.18);border:1px solid rgba(217,180,90,0.5);color:#f5df9c">✦ Custom #${m.info.id}</span>`
        : "";
      return `<button type="button" class="hub-move-opt${m.c === current ? " is-current" : ""}" role="option" aria-selected="false" data-hub-pick="${m.c}"${used ? " disabled" : ""}>${hubTypeChip(m.info.type)}<b>${esc(m.name)}${customBadge}</b>${hubCatTag(m.info.category)}<span class="hub-num">${hubPow(m.info)}</span><small>${used ? takenMsg : esc(desc || "No effect text recorded.")}</small></button>`;
    });
  }
  const clearOpt =
    !raw && current
      ? `<button type="button" class="hub-move-opt is-clear" role="option" aria-selected="false" data-hub-pick=""><b>Leave this slot empty</b></button>`
      : "";
  drop.innerHTML =
    rows.length > 0
      ? clearOpt
        + rows.join("")
        + (total > rows.length
          ? `<div class="hub-move-more">${total - rows.length} more — keep typing to narrow</div>`
          : "")
      : `<div class="hub-move-more">No ${kind === "ability" ? "ability" : "move"} matches “${esc(input.value)}”.</div>`;
  const first = drop.querySelector(
    raw ? ".hub-move-opt:not(:disabled)" : ".hub-move-opt.is-current, .hub-move-opt:not(:disabled)",
  );
  hubPickActivate(input, first);
  drop.classList.add("open");
  input.setAttribute("aria-expanded", "true");
}

function hubPickActivate(input, opt) {
  const drop = input.parentElement?.querySelector(".hub-move-drop");
  drop?.querySelectorAll(".hub-move-opt").forEach((o, i) => {
    const on = o === opt;
    o.classList.toggle("is-active", on);
    o.setAttribute("aria-selected", String(on));
    if (!o.id) {
      o.id = `${drop.id || "hub-pick"}-o${i}`;
    }
  });
  if (opt) {
    input.setAttribute("aria-activedescendant", opt.id);
    opt.scrollIntoView?.({ block: "nearest" });
  } else {
    input.removeAttribute("aria-activedescendant");
  }
}

/** Keyboard for any picker input: ↑/↓ move, Enter picks, Esc closes. Returns true when handled. */
function hubPickKeyDown(e, input, commit, close) {
  const drop = input.parentElement?.querySelector(".hub-move-drop");
  if (!drop) {
    return false;
  }
  if (!drop.classList.contains("open") && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    hubOpenMoveDrop(input);
    return true;
  }
  const opts = [...drop.querySelectorAll(".hub-move-opt:not(:disabled)")];
  const cur = opts.findIndex(o => o.classList.contains("is-active"));
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const step = e.key === "ArrowDown" ? 1 : -1;
    hubPickActivate(input, opts[Math.max(0, Math.min(opts.length - 1, cur + step))]);
    return true;
  }
  if (e.key === "Enter" && drop.classList.contains("open")) {
    e.preventDefault();
    const pick = opts[cur] || opts[0];
    if (pick) {
      commit(pick.dataset.hubPick);
    }
    return true;
  }
  if (e.key === "Escape" && drop.classList.contains("open")) {
    e.preventDefault();
    e.stopPropagation();
    close();
    return true;
  }
  return false;
}

function hubCloseMoveDrop(input) {
  input.closest(".hub-egg-row, .hub-abil-row")?.classList.remove("is-editing");
  input.parentElement?.querySelector(".hub-move-drop")?.classList.remove("open");
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
  input.value = "";
}

function hubPickEggMove(input, moveConst) {
  const c = input.dataset.const;
  const arr = [0, 1, 2, 3].map(i => (egg.current[c] || [])[i] || "");
  arr[Number(input.dataset.slot)] = moveConst;
  while (arr.length > 0 && !arr.at(-1)) {
    arr.pop();
  }
  egg.current[c] = arr;
  pushUndoIfChanged(c);
  refreshChrome();
  render();
  document.querySelector(`.hub-shell [data-hub-egg-edit="${input.dataset.slot}"]`)?.focus();
}

/** Commit a picked ability id ("" clears the slot); the face shows only what is stored. */
function hubPickAbility(input, value) {
  const c = pdSelected;
  if (!c) {
    return;
  }
  const before = abil.current[c];
  abil.current[c] = setAbilSlot(abil.current[c] || EMPTY_ABIL, input.dataset.slot, Number(value) || 0);
  if (!jsonEq(before, abil.current[c]) && typeof pushUndo === "function") {
    pushUndo(activeTab, `${spByConst.get(c)?.name || c} ${ABIL_SLOT_LABEL[input.dataset.slot]}`, () => {
      abil.current[c] = before;
      return false;
    });
  }
  refreshChrome();
  render();
  document.querySelector(`.hub-shell [data-hub-abil-edit="${input.dataset.slot}"]`)?.focus();
}

function hubPickCommit(input, value) {
  if (input.dataset.pick === "ability") {
    hubPickAbility(input, value);
  } else {
    hubPickEggMove(input, value);
  }
}

function hubPickOpenFor(btn) {
  const row = btn.closest(".hub-egg-row, .hub-abil-row");
  const input = row?.querySelector(".hub-egg-input, .hub-abil-input");
  if (row && input) {
    row.classList.add("is-editing");
    input.focus();
    hubOpenMoveDrop(input);
  }
}

function hubReorderEgg(c, from, to) {
  if (from === to || to < 0 || to > 3) {
    return;
  }
  const arr = [0, 1, 2, 3].map(i => (egg.current[c] || [])[i] || "");
  const [moved] = arr.splice(from, 1);
  arr.splice(to, 0, moved);
  while (arr.length > 0 && !arr.at(-1)) {
    arr.pop();
  }
  egg.current[c] = arr;
  pushUndoIfChanged(c);
  refreshChrome();
  render();
  document.querySelector(`.hub-shell [data-hub-egg-grip="${to}"]`)?.focus();
}

function hubRevert(section) {
  const c = pdSelected;
  if (!c) {
    return;
  }
  const copy = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  if (section === "egg") {
    egg.current[c] = copy(egg.baseline[c]) || [];
    pushUndoIfChanged(c);
  } else if (section === "sp") {
    const baseSp = sp.baseline[c] || {};
    sp.current[c] = {
      ...(sp.current[c] || {}),
      ...("eggTier" in baseSp ? { eggTier: baseSp.eggTier } : {}),
      ...("cost" in baseSp ? { cost: baseSp.cost } : {}),
    };
  } else if (section === "abil") {
    abil.current[c] = copy(abil.baseline[c]);
  } else if (section === "learn") {
    learn.current[c] = copy(learn.baseline[c]);
  } else if (section === "tm") {
    tms.current[c] = copy(tms.baseline[c]);
  }
  refreshChrome();
  render();
}

function hubOpenSuggestion(tab, id) {
  hubOpenSugSection = tab;
  hubSugPickId = id || "";
  if (tab === "learnsets" || tab === "tms") {
    hubMoveTab = tab;
  }
  render();
  hubRevealSug();
}

/** Scroll the dossier so the field a suggestion changes is in view, with its review card if both fit. */
function hubRevealSug() {
  const dossier = document.querySelector(".hub-shell .hub-dossier");
  const card = dossier?.querySelector(".hub-sug-card");
  if (!card) {
    return;
  }
  const target = dossier.querySelector(".is-sug-target") || card;
  const box = dossier.getBoundingClientRect();
  const t = target.getBoundingClientRect();
  const c = card.getBoundingClientRect();
  const top = Math.min(t.top, c.top);
  const bottom = Math.max(t.bottom, c.bottom);
  const room = box.height - 32;
  dossier.scrollTop +=
    bottom - top <= room ? (top + bottom) / 2 - (box.top + box.bottom) / 2 : t.top - box.top - Math.min(96, room / 4);
  card.focus({ preventScroll: true });
}

/** Close the review card: it folds away (reverse unfold), then `then` runs on animationend; instant under reduced motion. */
function hubSugFoldThenRender(then = render) {
  const drawer = document.querySelector(".hub-shell .hub-sug-drawer");
  if (!drawer || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    then();
    return;
  }
  let done = false;
  const finish = () => {
    if (!done) {
      done = true;
      then();
    }
  };
  drawer.addEventListener("animationend", e => e.target === drawer && finish());
  drawer.classList.add("is-closing");
  setTimeout(finish, 400); // the fold is 200ms; never leave a closed card on screen
}

/* ---- Hover previews: one floating card for egg / ability slots, move rows and the palette ---- */
const HUB_PEEK_SEL = ".hub-egg-row:not(.is-empty), .hub-abil-row:not(.is-empty), .hub-ml-name, .hub-pal-list .pal-move";
let hubPeekEl = null;
let hubPeekFor = null;
let hubPeekTimer = 0;

function hubPeekHtml(el) {
  if (el.classList.contains("hub-abil-row")) {
    const slot = el.dataset.abilSlot;
    const a = abilById.get(getAbilSlot(abil.current[pdSelected] || EMPTY_ABIL, slot));
    return a
      ? `<div class="hub-peek-head"><b>${esc(a.name)}</b><span class="hub-peek-tag${slot.startsWith("innate") ? " is-innate" : ""}">${ABIL_SLOT_LABEL[slot]}</span></div><p>${esc(a.description || "No description recorded.")}</p>${
          el.querySelector(".hub-studio-btn")
            ? '<small class="hub-peek-hint">⚡ opens it in the Ability Studio</small>'
            : ""
        }`
      : "";
  }
  let m = null;
  let tag = "";
  let hint = "";
  if (el.classList.contains("hub-egg-row")) {
    m = moveInfoByConst(el.querySelector(".hub-egg-input")?.dataset.current);
    tag = el.classList.contains("is-rare") ? '<span class="hub-peek-tag is-rare">★ Rare slot</span>' : "";
  } else {
    m = moveById.get(Number(el.closest("[data-moveid]")?.dataset.moveid)) || null;
    if (el.classList.contains("pal-move")) {
      hint = el.classList.contains("is-known")
        ? "Already in this list"
        : hubMoveTab === "learnsets"
          ? `Click to add at Lv ${newMoveLevel} · or drag it in`
          : "Click to add to the TM pool · or drag it in";
    }
  }
  if (!m) {
    return "";
  }
  return `<div class="hub-peek-head"><b>${esc(m.name)}</b>${tag}</div>
    <div class="hub-peek-meta">${hubTypeChip(m.type)}${hubCatTag(m.category, false)}<span class="hub-peek-stats"><span><small>Pow</small>${hubPow(m)}</span><span><small>Acc</small>${hubAcc(m)}</span><span><small>PP</small>${m.pp ?? "—"}</span></span></div>
    <p>${esc(moveDescFor("", m.name) || "No effect text recorded.")}</p>${hint ? `<small class="hub-peek-hint">${hint}</small>` : ""}`;
}

function hubPeekShow(el) {
  const html = el.isConnected && !el.closest(".is-editing") ? hubPeekHtml(el) : "";
  if (!html) {
    return;
  }
  // Lives in the shell (fixed, so no scroller clips it) and inherits the Hub's type / category chip styles.
  const shell = el.closest(".hub-shell");
  if (hubPeekEl?.parentNode !== shell) {
    hubPeekEl = document.createElement("div");
    hubPeekEl.className = "hub-peek";
    hubPeekEl.setAttribute("role", "tooltip");
    shell.appendChild(hubPeekEl);
  }
  const p = hubPeekEl;
  p.innerHTML = html;
  const r = el.getBoundingClientRect();
  const w = p.offsetWidth;
  const h = p.offsetHeight;
  // Palette rows open the card to their left; slots and list rows below (above near the bottom edge),
  // flush with the tile's outer edge (left edge for tiles in the left half, right edge otherwise).
  const side = el.classList.contains("pal-move") ? "left" : r.bottom + h + 12 > window.innerHeight ? "top" : "bottom";
  const outerRight = side !== "left" && r.left + r.width / 2 > window.innerWidth / 2 && r.width < w;
  const want = side === "left" ? r.left - w - 10 : outerRight ? r.right - w : r.left;
  const top = side === "left" ? r.top + r.height / 2 - h / 2 : side === "bottom" ? r.bottom + 8 : r.top - h - 8;
  const left = Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, want)));
  const y = Math.round(Math.max(8, Math.min(window.innerHeight - h - 8, top)));
  p.style.left = `${left}px`;
  p.style.top = `${y}px`;
  // Caret points into the hovered control near its outer edge (clamped clear of the card's corners).
  const cx = r.left + r.width / 2;
  const caret =
    side === "left"
      ? r.top + r.height / 2 - y
      : (outerRight ? Math.max(cx, r.right - 28) : Math.min(cx, r.left + 28)) - left;
  p.style.setProperty(
    "--hub-peek-caret",
    `${Math.round(Math.max(14, Math.min((side === "left" ? h : w) - 14, caret)))}px`,
  );
  p.dataset.side = side;
  p.classList.add("is-on");
}

function hubPeekHide() {
  clearTimeout(hubPeekTimer);
  hubPeekFor = null;
  hubPeekEl?.classList.remove("is-on");
}

function hubPeekOver(e) {
  const slot = e.target.closest?.(HUB_PEEK_SEL) || null;
  // A control inside the slot with its own tooltip (grip, Studio key, suggestion pill) keeps the bubble to itself.
  const own = e.target.closest?.("[data-tip]");
  const el = own && slot?.contains(own) && own !== slot ? null : slot;
  if (el === hubPeekFor) {
    return;
  }
  hubPeekHide();
  if (el && e.pointerType !== "touch") {
    hubPeekFor = el;
    hubPeekTimer = setTimeout(() => hubPeekShow(el), 420);
  }
}

/* ---- Hub-local events (bound to the freshly rendered .hub-shell) ---------- */
function hubOnClick(e) {
  const t = e.target;
  const sugBtn = t.closest("[data-hub-sug-toggle]");
  if (sugBtn) {
    e.stopPropagation();
    const tab = sugBtn.dataset.hubSugToggle;
    const id = sugBtn.dataset.hubSugId || "";
    const shownId = document
      .querySelector(`.hub-shell [data-hub-sug-mount="${tab}"] .hub-sug-card`)
      ?.id.replace(/^suggestion-review-/, "");
    if (hubOpenSugSection === tab && (sugBtn.hasAttribute("data-hub-sug-close") || !id || id === shownId)) {
      hubOpenSugSection = "";
      hubSugPickId = "";
      hubSugFoldThenRender();
      return;
    }
    hubOpenSuggestion(tab, id);
    return;
  }
  const next = t.closest("[data-hub-sug-next]");
  if (next) {
    e.stopPropagation();
    const all = hubSugModel(pdSelected).all;
    const at = all.findIndex(x => x.id === next.dataset.hubSugNext);
    const n = all[(at + 1) % all.length];
    if (n) {
      hubOpenSuggestion(n.tab, n.id);
    }
    return;
  }
  const act = t.closest("[data-hub-sug-act]");
  if (act) {
    e.stopPropagation();
    const api = window.communitySuggestions;
    if (!api?.review) {
      return;
    }
    act
      .closest(".hub-sug-card")
      ?.querySelectorAll("[data-hub-sug-act]")
      .forEach(b => {
        b.disabled = true;
      });
    const approve = act.dataset.hubSugAct === "approve";
    const id = act.dataset.sugId;
    hubSugPickId = "";
    // The card folds away first; the review's re-render then lands on a closed drawer.
    hubSugFoldThenRender(() =>
      Promise.resolve(api.review(id, act.dataset.hubSugAct)).then(() => {
        if (document.querySelector(".hub-shell .hub-sug-drawer.is-closing")) {
          render();
        }
        setStatus(
          approve ? "Suggestion approved — staged as an unsaved edit. Save to commit it." : "Suggestion dismissed.",
        );
      }),
    );
    return;
  }
  const inbox = t.closest("[data-hub-sug-inbox]");
  if (inbox) {
    e.stopPropagation();
    window.communitySuggestions?.hubSelect?.(inbox.dataset.hubSugInbox);
    switchEditorTab("suggestions");
    return;
  }
  const edit = t.closest("[data-hub-egg-edit], [data-hub-abil-edit]");
  if (edit) {
    hubPickOpenFor(edit);
    return;
  }
  const opt = t.closest(".hub-move-opt");
  if (opt) {
    if (opt.closest(".hub-abil-filter-drop")) {
      if (!opt.disabled) {
        hubSetAbilFilter(Number(opt.dataset.hubPick) || 0, "all");
      }
      return;
    }
    const input = opt.closest(".hub-egg-pick, .hub-abil-combo")?.querySelector(".hub-egg-input, .hub-abil-input");
    if (input && !opt.disabled) {
      hubPickCommit(input, opt.dataset.hubPick);
    }
    return;
  }
  const findAbil = t.closest("[data-hub-find-abil]");
  if (findAbil) {
    const id = Number(findAbil.dataset.hubFindAbil) || 0;
    hubSetAbilFilter(hubAbilFilterId === id ? 0 : id, "all", { autoSelect: false });
    return;
  }
  const afScope = t.closest("[data-hub-af-scope]");
  if (afScope) {
    hubSetAbilFilter(hubAbilFilterId, afScope.dataset.hubAfScope || "all");
    return;
  }
  if (t.closest("[data-hub-af-change]")) {
    hubAbilFilterEditing = true;
    render();
    const inp = document.querySelector(".hub-shell #hub-abil-filter-input");
    if (inp) {
      inp.focus();
      hubOpenAbilFilterDrop(inp);
    }
    return;
  }
  if (t.closest("[data-hub-af-clear]")) {
    hubSetAbilFilter(0, "all", { autoSelect: false });
    return;
  }
  if (t.closest("[data-hub-pal-clear]")) {
    palQuery = "";
    hubPalType = "";
    hubPalCat = "";
    const search = $("#pal-search");
    if (search) {
      search.value = "";
    }
    document.querySelectorAll(".hub-shell [data-hub-pal='type'], .hub-shell [data-hub-pal='cat']").forEach(s => {
      s.value = "";
    });
    filterPalette();
    search?.focus();
    return;
  }
  const ensureEditableTypes = c => {
    if (Array.isArray(sp.current[c]?.types) && sp.current[c].types.length > 0) {
      return sp.current[c].types.slice();
    }
    const meta = spByConst.get(c);
    const seed = (
      Array.isArray(meta?.types) && meta.types.length > 0 ? meta.types : hubDex?.get(meta?.id)?.types || []
    ).map(x => String(x).toUpperCase());
    if (seed.length > 0) {
      sp.current[c] = { ...(sp.current[c] || {}), types: seed.slice() };
      if (!sp.baseline[c]?.types) {
        sp.baseline[c] = { ...(sp.baseline[c] || {}), types: seed.slice() };
      }
    }
    return seed;
  };
  const typeSlotBtn = t.closest("[data-hub-type-slot]");
  if (typeSlotBtn) {
    const c = typeSlotBtn.dataset.const;
    const slot = Number(typeSlotBtn.dataset.hubTypeSlot);
    hubTypePop = hubTypePop && hubTypePop.const === c && hubTypePop.slot === slot ? null : { const: c, slot };
    render();
    return;
  }
  const typeAddBtn = t.closest("[data-hub-type-add]");
  if (typeAddBtn) {
    const c = typeAddBtn.dataset.const;
    hubTypePop = hubTypePop && hubTypePop.const === c && hubTypePop.slot === "add" ? null : { const: c, slot: "add" };
    render();
    return;
  }
  const typePickBtn = t.closest("[data-hub-type-pick]");
  if (typePickBtn && !typePickBtn.disabled) {
    const c = typePickBtn.dataset.const;
    const picked = String(typePickBtn.dataset.hubTypePick || "").toUpperCase();
    const prev = ensureEditableTypes(c);
    if (prev.length > 0 && HUB_TYPES.includes(picked) && hubTypePop && hubTypePop.const === c) {
      const next = prev.slice();
      if (hubTypePop.slot === "add") {
        if (!next.includes(picked) && next.length < 6) {
          next.push(picked);
        }
      } else {
        const idx = hubTypePop.slot;
        if (idx >= 0 && idx < next.length && (next[idx] === picked || !next.includes(picked))) {
          next[idx] = picked;
        }
      }
      if (!jsonEq(prev, next)) {
        if (typeof pushUndo === "function") {
          const snap = prev.slice();
          pushUndo(`Change ${spByConst.get(c)?.name || c} types`, () => {
            sp.current[c] = { ...(sp.current[c] || {}), types: snap.slice() };
          });
        }
        sp.current[c] = { ...(sp.current[c] || {}), types: next };
      }
    }
    hubTypePop = null;
    refreshChrome();
    render();
    return;
  }
  const typeRemBtn = t.closest("[data-hub-type-remove]");
  if (typeRemBtn) {
    const c = typeRemBtn.dataset.const;
    const idx = Number(typeRemBtn.dataset.hubTypeRemove);
    const prev = ensureEditableTypes(c);
    if (prev.length > 1 && idx >= 0 && idx < prev.length) {
      const next = prev.filter((_, i) => i !== idx);
      if (typeof pushUndo === "function") {
        const snap = prev.slice();
        pushUndo(`Remove ${spByConst.get(c)?.name || c} type`, () => {
          sp.current[c] = { ...(sp.current[c] || {}), types: snap.slice() };
        });
      }
      sp.current[c] = { ...(sp.current[c] || {}), types: next };
    }
    hubTypePop = null;
    refreshChrome();
    render();
    return;
  }
  if (t.closest("[data-hub-type-close]")) {
    hubTypePop = null;
    render();
    return;
  }
  if (hubTypePop && !t.closest(".hub-type-pop")) {
    hubTypePop = null;
    render();
  }
  const focusName = t.closest("[data-hub-focus-name]");
  if (focusName) {
    const inp = document.querySelector(
      `input.hub-name-input[data-hub-name="${CSS.escape(focusName.dataset.hubFocusName)}"]`,
    );
    if (inp) {
      inp.focus();
      inp.select();
    }
    return;
  }
  const revert = t.closest("[data-hub-revert]");
  if (revert) {
    if (revert.dataset.hubRevert === "name") {
      const c = pdSelected;
      if (c) {
        const orig = sp.baseline[c]?.name ?? spByConst.get(c)?.name ?? "";
        sp.current[c] = { ...(sp.current[c] || {}), name: orig };
        refreshChrome();
        render();
      }
      return;
    }
    if (revert.dataset.hubRevert === "stats") {
      const c = pdSelected;
      if (c && sp.baseline[c]?.baseStats) {
        sp.current[c] = { ...(sp.current[c] || {}), baseStats: sp.baseline[c].baseStats.slice() };
        refreshChrome();
        render();
      }
      return;
    }
    if (revert.dataset.hubRevert === "types") {
      const c = pdSelected;
      if (c && sp.baseline[c]?.types) {
        sp.current[c] = { ...(sp.current[c] || {}), types: sp.baseline[c].types.slice() };
        hubTypePop = null;
        refreshChrome();
        render();
      }
      return;
    }
    hubRevert(revert.dataset.hubRevert);
    return;
  }
  if (t.closest("[data-hub-clear-search]")) {
    $("#search").value = "";
    render();
    $("#search").focus();
  }
}

function hubOnChange(e) {
  const el = e.target;
  if (el.dataset.hubPal) {
    if (el.dataset.hubPal === "type") {
      hubPalType = el.value;
    } else if (el.dataset.hubPal === "cat") {
      hubPalCat = el.value;
    } else {
      hubPalOrder = el.value;
    }
    filterPalette();
    $("#pal")?.scrollTo?.(0, 0);
  } else if (el.dataset.hubSort) {
    if (el.dataset.hubSort === "learnsets") {
      hubLsSort = el.value;
    } else {
      hubTmSort = el.value;
    }
    render();
  } else if (el.dataset.hubName !== undefined) {
    const c = el.dataset.hubName || pdSelected;
    if (c && sp.current[c]) {
      const prev = el.dataset.prev ?? sp.baseline[c]?.name ?? "";
      const trimmed = el.value.trim();
      const next =
        trimmed.length > 0 && trimmed.length <= 40 && ![...trimmed].some(ch => ch.charCodeAt(0) < 32)
          ? trimmed
          : el.value;
      if (next !== el.value) {
        el.value = next;
      }
      sp.current[c] = { ...sp.current[c], name: next };
      if (prev !== next && typeof pushUndo === "function") {
        pushUndo(activeTab, `${spByConst.get(c)?.name || c} display name`, () => {
          sp.current[c] = { ...sp.current[c], name: prev };
          return false;
        });
      }
      el.dataset.prev = next;
      refreshChrome();
    }
  } else if (el.dataset.hubStat !== undefined) {
    const c = el.dataset.const || pdSelected;
    if (c && sp.current[c]?.baseStats && el.dataset.prev && typeof pushUndo === "function") {
      try {
        const before = JSON.parse(el.dataset.prev);
        if (Array.isArray(before) && !jsonEq(before, sp.current[c].baseStats)) {
          pushUndo(activeTab, `${spByConst.get(c)?.name || c} base stats`, () => {
            sp.current[c] = { ...sp.current[c], baseStats: before.slice() };
            return false;
          });
          el.dataset.prev = JSON.stringify(sp.current[c].baseStats);
        }
      } catch {
        // ignore
      }
    }
    const activeRow = document.querySelector(`.hub-mon-row[data-pdpick="${CSS.escape(c || "")}"]`);
    if (activeRow && c) {
      activeRow.classList.toggle("dirty", isSpeciesAnyDirty(c));
    }
  } else if (el.classList.contains("sp-cost")) {
    const c = el.dataset.const;
    const before = el.defaultValue === "" ? "" : Number(el.defaultValue);
    if (c && sp.current[c] && before !== sp.current[c].cost && typeof pushUndo === "function") {
      pushUndo(activeTab, `${spByConst.get(c)?.name || c} starter cost`, () => {
        sp.current[c] = { ...sp.current[c], cost: before };
        return false;
      });
    }
    hubRenderSoon();
  } else if (el.classList.contains("ls-level")) {
    // Re-sorts rows by the new level; replaces the shared re-render so a press elsewhere still lands.
    e.stopPropagation();
    hubRenderSoon();
  }
}

function hubOnInput(e) {
  const el = e.target;
  if (el.dataset.hubName !== undefined) {
    const c = el.dataset.hubName || pdSelected;
    if (c) {
      const val = el.value;
      sp.current[c] = { ...(sp.current[c] || {}), name: val };
      const trimmed = val.trim();
      const bad = trimmed.length === 0 || trimmed.length > 40 || [...trimmed].some(ch => ch.charCodeAt(0) < 32);
      const baseName = sp.baseline[c]?.name ?? spByConst.get(c)?.name ?? "";
      const isDirtyNow = val !== baseName;
      const widthCh = Math.max(8, Math.min(34, val.length + 1));
      el.style.width = `${widthCh}ch`;
      el.setAttribute("aria-invalid", bad ? "true" : "false");
      const wrap = el.closest(".hub-name-wrap");
      wrap?.classList.toggle("is-invalid", bad);
      wrap?.classList.toggle("is-dirty", isDirtyNow);
      el.closest(".hub-hero-title")?.classList.toggle("is-long", val.length > 16);
      if (wrap) {
        const revBtn = wrap.querySelector('[data-hub-revert="name"]');
        if (isDirtyNow && !revBtn) {
          const editBtn = wrap.querySelector(".hub-name-edit-btn");
          const html = `<button type="button" class="hub-name-revert" data-hub-revert="name" data-tip="Discard unsaved name edit">${HUB_REVERT_ICON}<span>Revert</span></button>`;
          if (editBtn) {
            editBtn.insertAdjacentHTML("afterend", html);
          } else {
            wrap.insertAdjacentHTML("beforeend", html);
          }
        } else if (!isDirtyNow && revBtn) {
          revBtn.remove();
        }
      }
      const activeRow = document.querySelector(`.hub-mon-row[data-pdpick="${CSS.escape(c)}"]`);
      if (activeRow) {
        activeRow.classList.toggle("dirty", isSpeciesAnyDirty(c));
        const nameEl = activeRow.querySelector(".hub-mon-name");
        const sObj = spByConst.get(c);
        if (nameEl && sObj) {
          nameEl.innerHTML = `${esc(val || sObj.name)}${hubFormHtml(sObj)}`;
        }
      }
      refreshChrome();
    }
    return;
  }
  if (el.dataset.hubStat !== undefined) {
    const idx = Number(el.dataset.hubStat);
    const c = el.dataset.const || pdSelected;
    if (c && Number.isInteger(idx) && idx >= 0 && idx < 6 && sp.current[c]?.baseStats) {
      const raw = el.value.trim();
      const num = raw === "" ? Number.NaN : Number(raw);
      const next = sp.current[c].baseStats.slice();
      next[idx] = Number.isFinite(num) ? num : raw;
      sp.current[c] = { ...sp.current[c], baseStats: next };
      const bad = !(Number.isInteger(num) && num >= 1 && num <= 255);
      el.setAttribute("aria-invalid", bad ? "true" : "false");
      const statRow = el.closest(".hub-stat");
      statRow?.classList.toggle("is-invalid", bad);
      const bv = sp.baseline[c]?.baseStats?.[idx];
      statRow?.classList.toggle("is-dirty", next[idx] !== bv);
      const safeV = Number.isFinite(num) ? Math.max(0, num) : 0;
      const band = safeV >= 120 ? "hi" : safeV >= 90 ? "good" : safeV >= 60 ? "mid" : "low";
      const bar = statRow?.querySelector(".hub-stat-bar i");
      if (bar) {
        bar.style.setProperty("--hub-v", (Math.min(180, safeV) / 180).toFixed(3));
        bar.className = `is-${band}`;
      }
      const box = el.closest(".hub-hero-stats");
      const baseArr = sp.baseline[c]?.baseStats;
      const isDirtyNow = !jsonEq(next, baseArr);
      box?.classList.toggle("is-dirty", isDirtyNow);
      const bstVal = next.reduce((s2, v) => s2 + (Number.isFinite(Number(v)) && v !== "" ? Number(v) : 0), 0);
      const baseBstVal = Array.isArray(baseArr)
        ? baseArr.reduce((s2, v) => s2 + (Number.isFinite(Number(v)) ? Number(v) : 0), 0)
        : bstVal;
      const diffVal = bstVal - baseBstVal;
      const bstEl = box?.querySelector(".hub-bst");
      if (bstEl) {
        bstEl.innerHTML = `BST <b>${bstVal}</b>${diffVal === 0 ? "" : `<small class="hub-stat-diff${diffVal > 0 ? " is-pos" : " is-neg"}">(${diffVal > 0 ? "+" : ""}${diffVal})</small>`}`;
      }
      const metaEl = box?.querySelector(".hub-stats-meta");
      if (metaEl) {
        const revBtn = metaEl.querySelector('[data-hub-revert="stats"]');
        if (isDirtyNow && !revBtn) {
          metaEl.insertAdjacentHTML(
            "afterbegin",
            `<button type="button" class="hub-stats-revert" data-hub-revert="stats" data-tip="Discard unsaved base stat edits for this Pokémon">${HUB_REVERT_ICON}<span>Revert</span></button>`,
          );
        } else if (!isDirtyNow && revBtn) {
          revBtn.remove();
        }
      }
      const activeRow = document.querySelector(`.hub-mon-row[data-pdpick="${CSS.escape(c)}"]`);
      if (activeRow) {
        activeRow.classList.toggle("dirty", isSpeciesAnyDirty(c));
      }
      refreshChrome();
    }
    return;
  }
  if (el.id === "hub-abil-filter-input") {
    hubOpenAbilFilterDrop(el);
    return;
  }
  if (el.classList.contains("hub-egg-input") || el.classList.contains("hub-abil-input")) {
    el.closest(".hub-egg-row, .hub-abil-row")?.classList.add("is-editing");
    hubOpenMoveDrop(el);
  } else if (el.classList.contains("sp-cost")) {
    const base = sp.baseline[el.dataset.const]?.cost;
    const bad = !hubCostOk(el.value);
    el.classList.toggle("is-dirty", el.value === "" || Number(el.value) !== base);
    el.classList.toggle("is-invalid", bad);
    el.setAttribute("aria-invalid", String(bad));
  }
}

function hubOnKeyDown(e) {
  const el = e.target;
  if (el.dataset.hubName !== undefined) {
    if (e.key === "Enter") {
      e.preventDefault();
      el.blur();
      return;
    }
    if (e.key === "Escape") {
      const c = el.dataset.hubName || pdSelected;
      if (c && el.dataset.prev !== undefined) {
        el.value = el.dataset.prev;
        sp.current[c] = { ...(sp.current[c] || {}), name: el.dataset.prev };
        refreshChrome();
        render();
      }
      el.blur();
      return;
    }
  }
  if (el.dataset.hubStat !== undefined) {
    if (e.key === "Enter") {
      e.preventDefault();
      el.blur();
      return;
    }
    if (e.key === "Escape") {
      const idx = Number(el.dataset.hubStat);
      if (el.dataset.prev) {
        try {
          const prevArr = JSON.parse(el.dataset.prev);
          if (Array.isArray(prevArr) && prevArr[idx] !== undefined) {
            el.value = String(prevArr[idx]);
            el.dispatchEvent(new Event("input", { bubbles: true }));
          }
        } catch {
          // ignore
        }
      }
      el.blur();
      return;
    }
    return;
  }
  if (el.id === "hub-abil-filter-input") {
    if (
      !el.parentElement?.querySelector(".hub-abil-filter-drop")?.classList.contains("open")
      && (e.key === "ArrowDown" || e.key === "ArrowUp")
    ) {
      e.preventDefault();
      hubOpenAbilFilterDrop(el);
      return;
    }
    hubPickKeyDown(
      e,
      el,
      v => hubSetAbilFilter(Number(v) || 0, "all"),
      () => {
        hubCloseAbilFilterDrop(el);
        if (hubAbilFilterEditing) {
          hubAbilFilterEditing = false;
          render();
        } else {
          el.blur();
        }
      },
    );
    return;
  }
  if (el.classList.contains("hub-egg-input") || el.classList.contains("hub-abil-input")) {
    hubPickKeyDown(
      e,
      el,
      v => hubPickCommit(el, v),
      () => {
        hubCloseMoveDrop(el);
        el.closest(".hub-egg-row, .hub-abil-row")?.querySelector(".hub-egg-name, .hub-abil-name")?.focus();
      },
    );
    return;
  }
  const row = el.closest?.(".hub-mon-row");
  if (row && ["ArrowDown", "ArrowUp", "Home", "End", "PageDown", "PageUp"].includes(e.key)) {
    // Roving focus through the species list; Enter / Space opens the focused row.
    e.preventDefault();
    const rows = [...row.parentElement.querySelectorAll(".hub-mon-row")];
    const i = rows.indexOf(row);
    const page = Math.max(1, Math.floor(row.parentElement.clientHeight / Math.max(1, row.offsetHeight)) - 1);
    const to = {
      ArrowDown: i + 1,
      ArrowUp: i - 1,
      Home: 0,
      End: rows.length - 1,
      PageDown: i + page,
      PageUp: i - page,
    }[e.key];
    const next = rows[Math.max(0, Math.min(rows.length - 1, to))];
    row.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
    next.scrollIntoView?.({ block: "nearest" });
    return;
  }
  const grip = el.closest?.("[data-hub-egg-grip]");
  if (grip && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault();
    const from = Number(grip.dataset.hubEggGrip);
    hubReorderEgg(pdSelected, from, from + (e.key === "ArrowUp" ? -1 : 1));
    return;
  }
  if (e.key === "Escape" && el.closest?.(".hub-sug-card") && hubOpenSugSection) {
    hubOpenSugSection = "";
    hubSugPickId = "";
    hubSugFoldThenRender();
  }
}

function hubOnFocusOut(e) {
  const el = e.target;
  if (el.id === "hub-abil-filter-input") {
    setTimeout(() => {
      if (el.isConnected && el !== document.activeElement) {
        hubCloseAbilFilterDrop(el);
        if (hubAbilFilterEditing) {
          hubAbilFilterEditing = false;
          render();
        }
      }
    }, 150);
    return;
  }
  if (!el.classList?.contains("hub-egg-input") && !el.classList?.contains("hub-abil-input")) {
    return;
  }
  // Leaving without a pick restores the stored value's face (nothing typed is ever kept unstored).
  setTimeout(() => {
    if (el.isConnected && el !== document.activeElement) {
      hubCloseMoveDrop(el);
    }
  }, 150);
}

function hubOnDragStart(e) {
  const grip = e.target.closest?.("[data-hub-egg-grip]");
  if (!grip) {
    return;
  }
  hubEggDragFrom = Number(grip.dataset.hubEggGrip);
  const row = grip.closest(".hub-egg-row");
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", String(hubEggDragFrom));
  e.dataTransfer.setDragImage?.(row, 24, 20);
  row.classList.add("is-dragging");
}

function hubOnDragOver(e) {
  if (hubEggDragFrom === null) {
    return;
  }
  const row = e.target.closest?.(".hub-egg-row");
  if (!row) {
    return;
  }
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  const to = Number(row.dataset.hubEggIdx);
  document.querySelectorAll(".hub-shell .hub-egg-row").forEach(r => {
    r.classList.toggle("is-drop-above", r === row && to < hubEggDragFrom);
    r.classList.toggle("is-drop-below", r === row && to > hubEggDragFrom);
  });
}

function hubOnDrop(e) {
  if (hubEggDragFrom === null) {
    return;
  }
  const row = e.target.closest?.(".hub-egg-row");
  if (row) {
    e.preventDefault();
    const from = hubEggDragFrom;
    hubEggDragFrom = null;
    hubReorderEgg(pdSelected, from, Number(row.dataset.hubEggIdx));
  }
}

function hubOnDragEnd() {
  hubEggDragFrom = null;
  document
    .querySelectorAll(".hub-shell .hub-egg-row")
    .forEach(r => r.classList.remove("is-dragging", "is-drop-above", "is-drop-below"));
}

function hubBindShell(shell) {
  shell.addEventListener("pointerdown", () => {
    hubPeekHide();
    hubPointerDown = true;
    document.addEventListener(
      "pointerup",
      () => {
        hubPointerDown = false;
      },
      { once: true },
    );
  });
  shell.addEventListener("click", hubOnClick);
  shell.addEventListener("pointerover", hubPeekOver);
  shell.addEventListener("pointerleave", hubPeekHide);
  shell.addEventListener("scroll", hubPeekHide, true);
  shell.addEventListener("change", hubOnChange);
  shell.addEventListener("input", hubOnInput);
  shell.addEventListener("keydown", hubOnKeyDown);
  shell.addEventListener("focusin", e => {
    const inp = e.target;
    if (inp?.id === "hub-abil-filter-input") {
      hubOpenAbilFilterDrop(inp);
      return;
    }
    if (inp?.dataset?.hubStat !== undefined) {
      const c = inp.dataset.const || pdSelected;
      if (c && sp.current[c]?.baseStats) {
        inp.dataset.prev = JSON.stringify(sp.current[c].baseStats);
      }
      requestAnimationFrame(() => {
        if (document.activeElement === inp) {
          inp.select();
        }
      });
    }
  });
  shell.addEventListener("focusout", hubOnFocusOut);
  shell.addEventListener("dragstart", hubOnDragStart);
  shell.addEventListener("dragover", hubOnDragOver);
  shell.addEventListener("drop", hubOnDrop);
  shell.addEventListener("dragend", hubOnDragEnd);
  // Keep focus in the egg-move search while an option is pressed.
  shell.addEventListener("mousedown", e => {
    if (e.target.closest?.(".hub-move-drop")) {
      e.preventDefault();
    }
  });
}

/** Selector that finds the "same" control after a re-render (for focus restore). */
function hubFocusKey(el, scope) {
  if (!el || !scope?.contains(el) || el === scope) {
    return "";
  }
  if (el.id) {
    return `#${el.id}`;
  }
  const attrs = [...el.attributes]
    .filter(a => a.name.startsWith("data-") && !a.name.startsWith("data-tip") && a.name !== "data-orig")
    .map(a => `[${a.name}="${String(a.value).replace(/["\\]/g, "\\$&")}"]`)
    .join("");
  const cls = el.classList.contains("sp-cost") ? ".sp-cost" : "";
  return attrs || cls ? `${el.tagName.toLowerCase()}${cls}${attrs}` : "";
}

function renderPokedexHub(root) {
  const prev = root.querySelector(".hub-shell");
  const memo = prev
    ? {
        pd: prev.dataset.pd,
        list: prev.querySelector(".hub-list")?.scrollTop || 0,
        dossier: prev.querySelector(".hub-dossier")?.scrollTop || 0,
        pal: prev.querySelector("#pal")?.scrollTop || 0,
        tab: prev.dataset.moveTab,
        listKey: prev.dataset.listKey,
        focus: hubFocusKey(document.activeElement, prev),
        sugCard: prev.querySelector(".hub-sug-card")?.id || "",
      }
    : null;
  hubPeekHide();
  hubLoadDex();
  const query = ($("#search")?.value || "").trim();
  const qLow = query.toLowerCase();
  const qKey = speciesSearchKey(query);
  const qTokens = qKey.split(" ").filter(Boolean);
  const qDex = qLow.startsWith("#") ? qLow.slice(1) : qLow;
  const isDexQuery = Boolean(qDex && /^\d+$/.test(qDex));
  const universe = pokedexSpeciesUniverse();
  const starterByConst = new Map(SPECIES.map(s => [s.const, s]));
  const abilMatchByConst = new Map();
  const activeAbil = hubAbilFilterId > 0 ? hubAbilityById(hubAbilFilterId) : null;
  if (hubAbilFilterId > 0 && !activeAbil) {
    hubAbilFilterId = 0;
    hubAbilFilterScope = "all";
    hubAbilFilterEditing = false;
  }
  const scopedUniverse =
    hubAbilFilterId > 0
      ? universe.filter(s => {
          const slots = hubSpeciesAbilSlots(s.const, hubAbilFilterId, hubAbilFilterScope);
          if (slots.length > 0) {
            abilMatchByConst.set(s.const, { slots, ids: new Set([hubAbilFilterId]) });
            return true;
          }
          return false;
        })
      : universe;
  const matchRank = s => {
    if (isDexQuery && String(s.dex ?? "") === qDex) {
      return 0;
    }
    let best = 99;
    if (qKey) {
      for (const value of speciesSearchValues(s)) {
        const key = speciesSearchKey(value);
        if (key === qKey) {
          best = Math.min(best, 0);
        } else if (key.startsWith(qKey)) {
          best = Math.min(best, 1);
        } else if (key.includes(qKey)) {
          best = Math.min(best, 2);
        } else if (qTokens.length > 0 && qTokens.every(tok => key.includes(tok))) {
          best = Math.min(best, 3);
        }
      }
    }
    if (best === 99 && (s.name.toLowerCase().includes(qLow) || s.const.toLowerCase().includes(qLow))) {
      best = 4;
    }
    if (best === 99 && hubAbilFilterId === 0) {
      const abHit = hubQueryAbilityMatches(s.const, qLow, qKey);
      if (abHit) {
        best = abHit.rank;
        abilMatchByConst.set(s.const, {
          slots: abHit.matched.map(m => m.slot),
          ids: new Set(abHit.matched.map(m => m.id)),
          viaQueryName: abHit.matched[0].name,
        });
      }
    }
    return best;
  };
  const sortMode = $("#sort")?.value || "name";
  const sortEntries = list => {
    if (sortMode === "dex") {
      return [...list].sort((a, b) => (a.dex ?? 99999) - (b.dex ?? 99999) || a.name.localeCompare(b.name));
    }
    if (sortMode === "usage") {
      return [...list].sort((a, b) => {
        const ta = usageTierOf(a);
        const tb = usageTierOf(b);
        if (ta === null && tb === null) {
          return a.name.localeCompare(b.name);
        }
        if (ta === null) {
          return 1;
        }
        if (tb === null) {
          return -1;
        }
        return BANDS.indexOf(ta) - BANDS.indexOf(tb) || usagePctOf(b) - usagePctOf(a) || a.name.localeCompare(b.name);
      });
    }
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  };
  const allSorted = query
    ? scopedUniverse
        .map(s => ({ s: starterByConst.get(s.const) || s, rank: matchRank(s) }))
        .filter(e => e.rank < 99)
        .sort((a, b) => a.rank - b.rank || (a.s.dex ?? 99999) - (b.s.dex ?? 99999) || a.s.name.localeCompare(b.s.name))
        .map(e => e.s)
    : hubAbilFilterId > 0
      ? sortEntries(scopedUniverse.map(s => starterByConst.get(s.const) || s))
      : sortedSpecies();
  const tierCount = { all: allSorted.length, modified: 0 };
  const dirtyOf = new Map();
  for (const s of allSorted) {
    const t = usageTierOf(s);
    if (t) {
      tierCount[t] = (tierCount[t] || 0) + 1;
    }
    const d = isSpeciesAnyDirty(s.const);
    dirtyOf.set(s.const, d);
    if (d) {
      tierCount.modified += 1;
    }
  }
  const visible = allSorted.filter(s => {
    if (hubTierFilter === "modified") {
      return dirtyOf.get(s.const);
    }
    if (hubTierFilter !== "all") {
      return usageTierOf(s) === hubTierFilter;
    }
    return true;
  });
  if (!pdSelected || !spByConst.has(pdSelected)) {
    pdSelected = (visible[0] || SPECIES[0])?.const || null;
  }
  const listKey = `${hubTierFilter}|${hubAbilFilterId}:${hubAbilFilterScope}:${hubAbilFilterEditing ? 1 : 0}|${query}|${sortMode}|${usage.loaded}|${visible.length}|${visible[0]?.const}|${visible.at(-1)?.const}`;
  const tierBtns = ["all", ...BANDS]
    .map(t => {
      const off = t !== "all" && !usage.loaded;
      const tip = off
        ? usage.failed
          ? "Usage data unavailable — tiers can't be filtered right now"
          : "Usage tiers are still loading"
        : `${tierCount[t] || 0} Pokémon`;
      return `<button type="button" class="bf-chip hub-seg-btn${off && !usage.failed ? " is-loading" : ""}" data-hub-tier="${t}" aria-pressed="${hubTierFilter === t}" data-tip="${tip}"${off ? " disabled" : ""}>${t === "all" ? "All" : t}</button>`;
    })
    .join("");

  let abilFilterHtml = "";
  if (hubAbilFilterId > 0 && activeAbil && !hubAbilFilterEditing) {
    const cntRec = hubAbilityHolderCounts().get(hubAbilFilterId) || { all: 0, active: 0, innate: 0 };
    const scopeBtns = [
      ["all", "All", `All slots: ${cntRec.all} Pokémon`],
      ["active", "Act", `Active slots (Ability 1, 2, Hidden): ${cntRec.active} Pokémon`],
      ["innate", "Inn", `ER Innates (1, 2, 3): ${cntRec.innate} Pokémon`],
    ]
      .map(
        ([k, lbl, tip]) =>
          `<button type="button" class="hub-af-scope-btn${hubAbilFilterScope === k ? " is-on" : ""}" data-hub-af-scope="${k}" aria-pressed="${hubAbilFilterScope === k}" data-tip="${tip}">${lbl}</button>`,
      )
      .join("");
    abilFilterHtml = `<div class="hub-abil-filter is-active">
      <div class="hub-af-pill">
        <button type="button" class="hub-af-name" data-hub-af-change data-tip="${esc(`${activeAbil.name} — ${activeAbil.description || "Click to pick another ability"}`)}">${HUB_BOLT_ICON}<span>${esc(activeAbil.name)}</span></button>
        <div class="hub-af-scopes" role="group" aria-label="Ability slot scope">${scopeBtns}</div>
        <button type="button" class="hub-af-clear" data-hub-af-clear aria-label="Clear ability filter" data-tip="Clear ability filter">✕</button>
      </div>
    </div>`;
  } else {
    abilFilterHtml = `<div class="hub-abil-filter">
      <div class="hub-abil-filter-combo">
        ${HUB_BOLT_ICON}
        <input id="hub-abil-filter-input" class="hub-abil-filter-input bf-input is-sm" type="search" placeholder="${activeAbil ? `${esc(activeAbil.name)} — type to switch…` : "Filter by ability…"}" aria-label="Filter Pokédex by ability" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="hub-abil-filter-drop" autocomplete="off" spellcheck="false" />
        <div class="hub-move-drop is-abil hub-abil-filter-drop" id="hub-abil-filter-drop" role="listbox" aria-label="Filter by ability"></div>
      </div>
    </div>`;
  }

  let dossierHtml = '<div class="bf-empty">Select a Pokémon from the browser to inspect and edit its dossier.</div>';
  if (pdSelected && spByConst.has(pdSelected)) {
    const s = spByConst.get(pdSelected);
    const runtimeForm = isRuntimeSpeciesForm(s);
    const sug = hubSugModel(s.const);
    const dossierMatchIds =
      hubAbilFilterId > 0 ? new Set([hubAbilFilterId]) : abilMatchByConst.get(s.const)?.ids || null;
    // A bento review card is a full-width bento row under both cards: the two columns never reflow.
    dossierHtml = `${hubHeroHtml(s, sug, runtimeForm)}<div class="hub-bento">${hubEggHtml(s, sug)}${hubAbilHtml(s, sug, runtimeForm, dossierMatchIds)}${hubSugDrawerHtml(sug, "eggmoves", s)}${hubSugDrawerHtml(sug, "abilities", s)}</div>${hubMovesHtml(s, sug, runtimeForm)}`;
  }

  const totalBase = query || hubAbilFilterId > 0 ? universe.length : SPECIES.length;
  const metaHtml = `<span class="hub-browser-count"><b>${visible.length.toLocaleString()}</b> of ${totalBase.toLocaleString()}</span>
            ${query ? `<button type="button" class="hub-search-chip" data-hub-clear-search data-tip="Clear the header search">“${esc(query)}”<span aria-hidden="true">✕</span></button>` : ""}
            <button type="button" class="hub-mod-toggle" data-hub-tier="${hubTierFilter === "modified" ? "all" : "modified"}" aria-pressed="${hubTierFilter === "modified"}" data-tip="Only Pokémon with unsaved edits"><span class="bf-dirty-dot"></span>Modified<b>${tierCount.modified}</b></button>`;
  let shell = prev;
  if (prev && memo.listKey === listKey && visible.length > 0) {
    // Same list: patch only the rows whose state changed and swap the dossier (no 700-row rebuild).
    root.querySelector(":scope > .pillar-subbar")?.insertAdjacentHTML("beforebegin", pillarSubbarHtml("pokedex"));
    root.querySelector(":scope > .pillar-subbar + .pillar-subbar")?.remove();
    prev.dataset.pd = pdSelected || "";
    prev.dataset.moveTab = hubMoveTab;
    prev.querySelector(".hub-tierseg").innerHTML = tierBtns;
    const afHost = prev.querySelector(".hub-abil-filter");
    if (afHost && !afHost.contains(document.activeElement)) {
      afHost.outerHTML = abilFilterHtml;
    }
    prev.querySelector(".hub-browser-meta").innerHTML = metaHtml;
    for (const row of prev.querySelectorAll(".hub-mon-row")) {
      const c = row.dataset.pdpick;
      if (c === pdSelected || c === memo.pd || row.classList.contains("dirty") !== Boolean(dirtyOf.get(c))) {
        row.outerHTML = hubMonRowHtml(spByConst.get(c), abilMatchByConst.get(c) || null);
      }
    }
    prev.querySelector(".hub-dossier").innerHTML = dossierHtml;
  } else {
    const filterLabel = hubTierFilter === "all" ? "" : hubTierFilter === "modified" ? "modified " : `${hubTierFilter} `;
    const abLabel = activeAbil
      ? ` with ${esc(activeAbil.name)}${hubAbilFilterScope === "active" ? " (Active)" : hubAbilFilterScope === "innate" ? " (Innate)" : ""}`
      : "";
    const listHtml =
      visible.map(s => hubMonRowHtml(s, abilMatchByConst.get(s.const) || null)).join("")
      || `<div class="bf-empty hub-list-empty"><img src="./assets/ui/nav-pokedex.webp" alt="" width="48" height="48" /><strong>No ${filterLabel}Pokémon found</strong><span>${
        query && activeAbil
          ? `Nothing matches “${esc(query)}”${abLabel}.`
          : activeAbil
            ? `No Pokémon currently has ${esc(activeAbil.name)}${hubAbilFilterScope === "active" ? " in an active slot" : hubAbilFilterScope === "innate" ? " as an ER innate" : ""}.`
            : query
              ? `Nothing matches “${esc(query)}”.`
              : "Nothing is in this filter yet."
      }</span>${activeAbil ? '<button type="button" class="bf-btn is-sm" data-hub-af-clear>Clear ability filter</button>' : ""}${query ? '<button type="button" class="bf-btn is-sm" data-hub-clear-search>Clear search</button>' : ""}${
        hubTierFilter === "all"
          ? ""
          : '<button type="button" class="bf-btn is-sm" data-hub-tier="all">Show all tiers</button>'
      }</div>`;
    root.innerHTML = `${pillarSubbarHtml("pokedex")}
    <div class="hub-shell" data-pd="${pdSelected || ""}" data-move-tab="${hubMoveTab}" data-list-key="${esc(listKey)}">
      <aside class="hub-browser" aria-label="Pok\u00e9dex species browser">
        <div class="hub-browser-head">
          <div class="bf-seg hub-tierseg" role="group" aria-label="Filter by usage tier">${tierBtns}</div>
          ${abilFilterHtml}
          <div class="hub-browser-meta">${metaHtml}</div>
        </div>
        <div class="hub-list" role="listbox" aria-label="Species">${listHtml}</div>
      </aside>
      <div class="hub-dossier">${dossierHtml}</div>
    </div>`;
    shell = root.querySelector(".hub-shell");
    hubBindShell(shell);
    // Rows cascade in on mount and on a tier-filter change only, never per search keystroke.
    shell
      .querySelector(".hub-list")
      .classList.toggle("is-cascade", !memo || memo.listKey.split("|")[0] !== hubTierFilter);
  }
  // Entrance motion (sprite, stat fills, tiles) plays on a species switch, not on every edit re-render.
  shell.classList.toggle("is-switch", !memo || memo.pd !== pdSelected);
  shell.classList.toggle("is-tabswitch", Boolean(memo) && memo.tab !== hubMoveTab);
  hubHeroFit(shell);
  // Ambient loops (pedestal aura, sprite float) keep one phase across re-renders.
  shell.style.setProperty("--hub-phase", `${-Math.round(performance.now() % 6000)}ms`);
  const list = shell.querySelector(".hub-list");
  // Roving tabindex: when the selected species is filtered out, the first row takes the tab stop.
  if (!list.querySelector('.hub-mon-row[tabindex="0"]')) {
    const first = list.querySelector(".hub-mon-row");
    if (first) {
      first.tabIndex = 0;
    }
  }
  if (pdSelected && !isRuntimeSpeciesForm(spByConst.get(pdSelected))) {
    filterPalette();
  }
  if (memo) {
    if (shell !== prev) {
      list.scrollTop = memo.list;
    }
    if (memo.pd === pdSelected) {
      shell.querySelector(".hub-dossier").scrollTop = memo.dossier;
      const pal = shell.querySelector("#pal");
      while (pal && memo.pal > pal.scrollHeight - pal.clientHeight && hubPalShown < hubPalMatches.length) {
        hubPalMore();
      }
      if (pal) {
        pal.scrollTop = memo.pal;
      }
    } else {
      shell.querySelector(".hub-dossier").scrollTop = 0;
    }
    if (memo.focus) {
      shell.querySelector(memo.focus)?.focus({ preventScroll: true });
    }
  }
  shell.querySelector("#pal")?.addEventListener("scroll", e => {
    const p = e.currentTarget;
    if (p.scrollTop + p.clientHeight > p.scrollHeight - 240) {
      hubPalMore();
    }
  });
  const activeRow = list.querySelector(".hub-mon-row.active");
  if (activeRow && (!memo || memo.pd !== pdSelected || memo.listKey !== listKey)) {
    const lr = list.getBoundingClientRect();
    const rr = activeRow.getBoundingClientRect();
    if (rr.top < lr.top || rr.bottom > lr.bottom) {
      activeRow.scrollIntoView?.({ block: "center" });
    }
  }
  // The open review card animates in when it first appears, not again when an edit re-renders it.
  const card = shell.querySelector(".hub-sug-card");
  if (card && card.id === memo?.sugCard) {
    card.classList.add("is-shown");
  }
  // Point the open review card's caret at the field it is about.
  const drawer = shell.querySelector(".hub-sug-drawer");
  const target =
    drawer
    && (shell.querySelector(".hub-sug-pill.is-field.is-on")
      || shell.querySelector(".is-sug-target")
      || shell.querySelector(".hub-sug-pill.is-head.is-on"));
  if (drawer && target) {
    const x = target.getBoundingClientRect().left + target.offsetWidth / 2 - drawer.getBoundingClientRect().left;
    drawer.style.setProperty("--hub-caret-x", `${Math.max(24, Math.min(drawer.offsetWidth - 24, Math.round(x)))}px`);
  }
}

init();
