/*
 * Elite Redux — Item Studio (V9 Battle Frontier Emerald).
 * - Clean blank-start item creation (no clutter templates).
 * - Copy-paste decomposed rules from all 1,284 Elite Redux abilities or any custom item,
 *   plus categorized V2 effect blocks with plain-English summaries and working parameterized controls.
 * - Native V9 tooltips on every behavior toggle (Consumable, Transferable, Stack Scaling, NFE Only).
 * - Live approximate Drop Probability % calculated against the actual Reward Pool tier total.
 * - Real Canvas Pixel-Art Recolorer (per-color palette swap + Hue/Sat/Bright sliders + full color picker)
 *   and working PNG/WebP upload saved into a reusable shared Custom Assets library.
 * - Context-aware Step 3 effects strictly filtered by Step 2's chosen List Picker type.
 */
(() => {
  const TIERS = ["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"];
  const TIER_LABEL = {
    COMMON: "Common",
    GREAT: "Great",
    ULTRA: "Ultra",
    ROGUE: "Rogue",
    MASTER: "Master",
  };
  const TIER_BALL = {
    COMMON: "ball-poke.webp",
    GREAT: "ball-great.webp",
    ULTRA: "ball-ultra.webp",
    ROGUE: "ball-rogue.webp",
    MASTER: "ball-master.webp",
  };
  const _STATIONS = [
    ["entry", "Entry", "#fbbf24"],
    ["turn", "Turn", "#34d399"],
    ["attack", "Attacking", "#f87171"],
    ["defend", "Being hit", "#60a5fa"],
    ["field", "Field", "#a78bfa"],
    ["always", "Always on", "#2dd4bf"],
  ];
  const STACK_MODES = [
    ["none", "Stack Scaling: None"],
    ["additive", "Stack Scaling: Additive"],
    ["multiplicative", "Stack Scaling: Multiplicative"],
  ];
  const PARTY_FILTERS = [
    ["any", "Any party Pokémon"],
    ["injured", "Injured"],
    ["fainted", "Fainted"],
    ["statused", "Statused"],
    ["can-evolve", "Can evolve"],
    ["has-moves", "Has moves"],
  ];
  const LIST_PICKERS = [
    ["none", "None (instant)", null, []],
    ["known-moves", "Known Moves", "chosenMove", ["Tackle", "Quick Attack", "Thunderbolt", "Protect"]],
    ["learnable-moves", "Learnable Moves", "chosenMove", ["Close Combat", "Ice Beam", "Recover", "Swords Dance"]],
    ["tm-moves", "TM Moves", "chosenMove", ["Earthquake", "U-turn", "Scald", "Flamethrower"]],
    ["abilities", "Abilities", "chosenAbility", ["Intimidate", "Levitate", "Speed Boost", "Technician"]],
    ["innates", "ER Innates", "chosenInnate", ["Tough Claws", "Magic Guard", "Prankster", "Adaptability"]],
    [
      "natures",
      "Natures",
      "chosenNature",
      ["Adamant (+Atk -SpA)", "Modest (+SpA -Atk)", "Jolly (+Spe -SpA)", "Timid (+Spe -Atk)"],
    ],
    ["stats", "Stats", "chosenStat", ["HP", "Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed"]],
    ["types", "Types", "chosenType", ["Fire", "Water", "Grass", "Electric", "Dragon", "Fairy"]],
    ["custom-list", "Custom Choice List", "chosenOption", []],
  ];

  // Each effect lists which Step 2 listPickers it makes sense for (`scopes`).
  // [id, label, paramKey, defaultVal, min, max, scopes]
  const INSTANT_EFFECTS = [
    // Instant / Party-only effects
    ["heal-hp-percent", "Heal HP (% of max)", "percent", 50, 1, 100, ["none", "custom-list"]],
    ["revive-percent", "Revive fainted (% HP)", "percent", 50, 1, 100, ["none", "custom-list"]],
    ["cure-status", "Cure all status conditions", null, null, null, null, ["none", "custom-list"]],
    ["level-up", "Gain levels", "levels", 1, 1, 20, ["none", "custom-list"]],
    ["evolve-or-form", "Trigger Evolution / Form Change", null, null, null, null, ["none", "custom-list"]],
    ["add-money", "Grant Pokédollars", "amount", 2500, 100, 100000, ["none", "custom-list"]],
    ["add-pokeballs", "Grant Pokéballs", "amount", 5, 1, 25, ["none", "custom-list"]],
    // Known Moves effects
    ["pp-restore", "Restore PP on chosen Move", "amount", 10, 1, 64, ["known-moves"]],
    ["pp-up", "Raise Max PP on chosen Move", "amount", 1, 1, 3, ["known-moves"]],
    ["boost-move-power", "Boost chosen Move's Base Power (+BP)", "amount", 10, 5, 60, ["known-moves"]],
    ["forget-move", "Forget / Clear chosen Move slot", null, null, null, null, ["known-moves"]],
    // Learnable / TM Moves effects
    ["teach-move", "Teach chosen Move to Pokémon", null, null, null, null, ["learnable-moves", "tm-moves"]],
    // Abilities effects
    ["change-ability", "Set Primary Ability to chosen Ability", null, null, null, null, ["abilities"]],
    // ER Innates effects
    ["unlock-innate", "Unlock / Swap chosen ER Innate", null, null, null, null, ["innates"]],
    // Natures effects
    ["set-nature", "Change Nature to chosen Nature", null, null, null, null, ["natures"]],
    // Stats effects
    ["boost-base-stat", "Boost chosen Base Stat (+N)", "amount", 5, 1, 50, ["stats", "custom-list"]],
    ["boost-iv", "Boost chosen IV (+N)", "amount", 5, 1, 31, ["stats", "custom-list"]],
    ["max-iv", "Maximize chosen IV to 31", null, null, null, null, ["stats"]],
    // Types effects
    ["change-tera-type", "Set Tera Type to chosen Type", null, null, null, null, ["types"]],
  ];

  const ASSET_STORAGE_KEY = "er_custom_item_assets_v1";
  const ITEM_ATLAS_CORS_URL = "https://cdn.jsdelivr.net/gh/Heraklines/er-assets@main/images/items.png";
  const FALLBACK_STATS = ["HP", "ATK", "DEF", "SPATK", "SPDEF", "SPD", "ACC", "EVA"];
  const FALLBACK_TYPES = [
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

  const esc = s =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const clone = x => JSON.parse(JSON.stringify(x));
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const slugify = s =>
    String(s || "custom-item")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "custom-item";

  let state = {};
  let baseline = {};
  let vocab = null;
  let itemVocab = null;
  let itemCatalog = [];
  let aiEndpoint = "";
  let aiState = { prompt: "", busy: false, status: "", error: "", explanation: "" };
  let abilityComponents = [];
  let abilityInstances = [];
  let abilityBlocksById = new Map();
  let movesList = [];
  let flowInitOpts = null;
  let itemFlow = null; // { S, root, keyToId: Map<string, number>, idToKey: Map<number, string>, nextId: number }
  let syncingFromFlow = false;
  let callbacks = {};
  let view = "home"; // "home" | "editor"
  let selectedKey = null;
  let selectedRuleIdx = 0;
  let selectedChoiceIdx = 0;
  let homeFilter = "all"; // "all" | "held" | "consumable" | "passive"
  let listQuery = "";
  let _palMode = "copy"; // "copy" | "blocks"
  let _palCat = "All";
  let _palQuery = "";
  let copyQuery = "";
  let iconQuery = "";
  let iconTab = "atlas"; // "atlas" | "uploads"
  let iconModalOpen = false;
  let isRendering = false;
  let sharedAssets = []; // [{ id, name, dataUrl, customIconUrl?, erAssets?, key?, createdAt }]
  let workerUrl = "";
  let onItemIconPublished = null;
  let iconUploadStatus = "";
  let iconUploadBusy = false;

  // Pixel-Art Recolor Studio state (for the currently open modal)
  let recolorState = {
    sourceKey: "",
    sourceDataUrl: "",
    width: 0,
    height: 0,
    origPixels: null, // Uint8ClampedArray
    palette: [], // [{ hex, r, g, b, count }]
    swaps: {}, // { origHex: newHex }
    hue: 0,
    sat: 100,
    bright: 100,
    previewDataUrl: "",
    loading: false,
    error: "",
  };
  let cachedAtlasImg = null;

  function mergeErAssetsIcons(entries) {
    if (!Array.isArray(entries)) {
      return;
    }
    for (const e of entries) {
      if (!e || !e.file) {
        continue;
      }
      const u = erAssetIconUrls(e.file);
      const id = `er-asset-${e.key}`;
      const existing = sharedAssets.find(a => a.id === id || a.customIconUrl === e.file);
      const itemObj = {
        id,
        key: e.key,
        name: e.label || e.key,
        dataUrl: u.cdn,
        rawUrl: u.raw,
        customIconUrl: e.file,
        erAssets: true,
        createdAt: e.updatedAt || "",
      };
      if (existing) {
        Object.assign(existing, itemObj);
      } else {
        sharedAssets.unshift(itemObj);
      }
    }
  }

  function loadSharedAssets() {
    try {
      const raw = localStorage.getItem(ASSET_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      sharedAssets = Array.isArray(arr) ? arr.filter(a => a?.dataUrl) : [];
    } catch {
      sharedAssets = [];
    }
    // Also collect any custom uploaded/baked icons already saved in items
    for (const [k, it] of Object.entries(state)) {
      if (it?.customIconDataUrl && !sharedAssets.some(a => a.dataUrl === it.customIconDataUrl)) {
        sharedAssets.push({
          id: `item-${k}`,
          name: `${it.name || k} Icon`,
          dataUrl: it.customIconDataUrl,
          createdAt: Date.now(),
        });
      }
    }
  }

  function saveSharedAsset(name, dataUrl) {
    if (!dataUrl) {
      return;
    }
    if (!sharedAssets.some(a => a.dataUrl === dataUrl)) {
      sharedAssets.unshift({
        id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: String(name || "Custom Icon")
          .replace(/\.[^.]+$/, "")
          .slice(0, 32),
        dataUrl,
        createdAt: Date.now(),
      });
      if (sharedAssets.length > 60) {
        sharedAssets = sharedAssets.slice(0, 60);
      }
      try {
        localStorage.setItem(ASSET_STORAGE_KEY, JSON.stringify(sharedAssets));
      } catch {
        // Ignore quota errors
      }
    }
  }

  const whenOptions = () => (vocab?.whens || []).filter(w => w.implemented !== false);
  const condOptions = () => (vocab?.conditions || []).filter(c => c.implemented !== false);
  const effectOptions = () => (vocab?.effects || []).filter(e => e.implemented !== false);
  const consumableEffectDefs = () => itemVocab?.consumableEffects || [];
  const passiveEffectDefs = () => itemVocab?.passiveEffects || [];

  function legacyToV2EffectRef(legacy) {
    if (!legacy || typeof legacy !== "object") {
      return null;
    }
    if (typeof legacy.block === "string") {
      return { block: legacy.block, params: legacy.params ? clone(legacy.params) : {} };
    }
    const k = String(legacy.kind || "").trim();
    if (!k) {
      return null;
    }
    switch (k) {
      case "heal-hp-percent":
        return { block: "item.heal-hp-percent", params: { percent: Number(legacy.percent ?? 50), scope: "target" } };
      case "revive-percent":
        return { block: "item.revive-percent", params: { percent: Number(legacy.percent ?? 50), scope: "target" } };
      case "cure-status":
        return { block: "item.cure-status", params: { status: "ANY", scope: "target" } };
      case "level-up":
        return { block: "item.level-up", params: { levels: Number(legacy.levels ?? 1), scope: "target" } };
      case "set-nature":
        return { block: "item.set-nature", params: { nature: "chosen-nature" } };
      case "pp-restore":
        return {
          block: "item.pp-restore",
          params: { amount: Number(legacy.amount ?? 10), which: "chosen-move", scope: "target" },
        };
      case "pp-up":
        return { block: "item.pp-up", params: { amount: Number(legacy.amount ?? 1), which: "chosen-move" } };
      case "boost-iv":
        return { block: "item.boost-iv", params: { stat: "chosen-stat", amount: Number(legacy.amount ?? 5) } };
      case "max-iv":
        return { block: "item.boost-iv", params: { stat: "chosen-stat", amount: 31, setToMax: true } };
      case "boost-base-stat":
        return { block: "item.boost-base-stat", params: { stat: "chosen-stat", amount: Number(legacy.amount ?? 1) } };
      case "teach-move":
        return { block: "item.teach-move", params: { moveSource: "chosen-move" } };
      case "forget-move":
        return { block: "item.forget-move", params: { moveSource: "chosen-move" } };
      case "change-ability":
        return { block: "item.change-ability", params: { abilitySource: "chosen-ability" } };
      case "unlock-innate":
        return { block: "item.unlock-innate", params: { slot: "chosen-innate" } };
      case "change-tera-type":
        return { block: "item.change-tera-type", params: { teraType: "chosen-type" } };
      case "evolve-or-form":
        return { block: "item.evolve-or-form", params: { allowAnyEligible: true } };
      case "add-money":
        return { block: "item.add-money", params: { amount: Number(legacy.amount ?? 2500) } };
      case "add-pokeballs":
        return { block: "item.add-pokeballs", params: { ballType: "POKEBALL", amount: Number(legacy.amount ?? 5) } };
      default:
        return { block: "item.heal-hp-percent", params: { percent: 50, scope: "target" } };
    }
  }

  function defaultItemEffectRef(domain, picker) {
    const defs = domain === "passive" ? passiveEffectDefs() : consumableEffectDefs();
    if (domain === "consumable" && picker && picker !== "none" && picker !== "custom-list") {
      const matched = defs.find(d => d.usesPicker === picker);
      if (matched) {
        return { block: matched.id, params: defaultParamsFor(matched) };
      }
    }
    const first = defs[0];
    if (first) {
      return { block: first.id, params: defaultParamsFor(first) };
    }
    return domain === "passive"
      ? { block: "passive.exp-multiplier", params: { percent: 25 } }
      : { block: "item.heal-hp-percent", params: { percent: 50, scope: "target" } };
  }

  function formatItemEffectSummary(ref, defs) {
    if (!ref || typeof ref !== "object") {
      return "No effect";
    }
    const def = (defs || []).find(d => d.id === ref.block);
    if (!def) {
      return ref.block || "Effect";
    }
    let txt = def.label || def.id;
    const params = { ...defaultParamsFor(def), ...(ref.params || {}) };
    for (const [k, v] of Object.entries(params)) {
      const pDef = (def.params || []).find(p => p.id === k);
      const pretty = pDef?.optionLabels?.[v] || v;
      txt = txt.replace(`{${k}}`, String(pretty));
    }
    return txt.replace(/\{[^}]+\}/g, "…");
  }

  function _effectsForPicker(listPicker) {
    const scope = listPicker || "none";
    const list = INSTANT_EFFECTS.filter(e => e[6].includes(scope));
    return list.length > 0 ? list : INSTANT_EFFECTS.filter(e => e[6].includes("none"));
  }

  function _skillIconFor(effectId) {
    const id = String(effectId || "");
    if (id.includes("heal") || id.includes("cure") || id.includes("drain")) {
      return "skill-heal.webp";
    }
    if (id.includes("stat") || id.includes("stage") || id.includes("crit")) {
      return "skill-stat.webp";
    }
    if (id.includes("status") || id.includes("burn") || id.includes("poison") || id.includes("sleep")) {
      return "skill-status.webp";
    }
    if (id.includes("damage") || id.includes("power") || id.includes("attack") || id.includes("move")) {
      return "skill-sword.webp";
    }
    if (id.includes("immune") || id.includes("shield") || id.includes("protect") || id.includes("reduce")) {
      return "skill-shield.webp";
    }
    if (id.includes("switch") || id.includes("force") || id.includes("priority") || id.includes("speed")) {
      return "skill-wind.webp";
    }
    if (id.includes("weather") || id.includes("rain") || id.includes("water")) {
      return "skill-water.webp";
    }
    if (id.includes("fire") || id.includes("sun")) {
      return "skill-flame.webp";
    }
    return "skill-bolt.webp";
  }

  function _stationOfWhen(blockId) {
    const id = String(blockId || "");
    if (id.includes("entry") || id.includes("summon") || id.includes("switch")) {
      return "entry";
    }
    if (id.includes("turn") || id.includes("round") || id.includes("end")) {
      return "turn";
    }
    if (id.includes("attack") || id.includes("move") || id.includes("crit") || id.includes("ko")) {
      return "attack";
    }
    if (id.includes("hit") || id.includes("damage") || id.includes("contact") || id.includes("hurt")) {
      return "defend";
    }
    if (id.includes("weather") || id.includes("terrain") || id.includes("field") || id.includes("hazard")) {
      return "field";
    }
    return "always";
  }

  function defaultWhenForEffect(eff) {
    if (!eff) {
      return "event.on-entry";
    }
    if (eff.kind === "calc") {
      if (eff.modifies === "power") {
        return "calc.move-power";
      }
      if (eff.modifies === "damage") {
        return "calc.damage-dealt";
      }
      if (eff.modifies === "stat") {
        return "calc.stat";
      }
      if (eff.modifies === "priority") {
        return "calc.move-priority";
      }
      if (eff.modifies === "accuracy") {
        return "calc.move-accuracy";
      }
      const calcWhen = whenOptions().find(w => w.kind === "calc");
      if (calcWhen) {
        return calcWhen.id;
      }
    }
    const req = eff.requires || [];
    if (req.includes("move") || req.includes("damage")) {
      return "event.after-move-hit";
    }
    if (req.includes("other")) {
      return "event.after-being-hit";
    }
    return "event.on-entry";
  }

  function defaultParamsFor(def) {
    const params = {};
    for (const p of def?.params || []) {
      if (p.default !== undefined) {
        params[p.id] = p.default;
      } else if (Array.isArray(p.options) && p.options.length > 0) {
        params[p.id] = typeof p.options[0] === "object" ? p.options[0].value : p.options[0];
      } else if (p.control === "number") {
        params[p.id] = p.min ?? 1;
      } else if (p.control === "boolean") {
        params[p.id] = false;
      }
    }
    return params;
  }

  function visibleEntries() {
    return Object.entries(state)
      .filter(([, v]) => v && typeof v === "object")
      .sort(([, a], [, b]) => String(a.name || "").localeCompare(String(b.name || "")));
  }

  function uniqueKey(baseName) {
    const base = slugify(baseName);
    if (!Object.hasOwn(state, base) && !Object.hasOwn(baseline, base)) {
      return base;
    }
    for (let i = 2; i < 999; i++) {
      const k = `${base}-${i}`;
      if (!Object.hasOwn(state, k) && !Object.hasOwn(baseline, k)) {
        return k;
      }
    }
    return `${base}-${Date.now()}`;
  }

  function resolveIconKey(rawIcon) {
    const icons = window.erGetItemIcons?.()?.items || {};
    if (rawIcon && icons[rawIcon]) {
      return rawIcon;
    }
    const upper = String(rawIcon || "").toUpperCase();
    if (icons[upper]) {
      return upper;
    }
    if (icons[`ER_${upper}`]) {
      return `ER_${upper}`;
    }
    return icons.ER_EJECT_BUTTON ? "ER_EJECT_BUTTON" : Object.keys(icons)[0] || "POKEBALL";
  }

  function normalizeItem(raw, key) {
    const kind = raw?.kind === "consumable" ? "consumable" : raw?.kind === "passive" ? "passive" : "held";
    const base = {
      version: 1,
      id: raw?.id || key,
      name: String(raw?.name || "New Item"),
      description: String(raw?.description || ""),
      kind,
      tier: TIERS.includes(raw?.tier) ? raw.tier : "GREAT",
      weight: Number.isFinite(Number(raw?.weight)) ? Number(raw.weight) : 8,
      maxStack: Number.isFinite(Number(raw?.maxStack)) ? Number(raw.maxStack) : 1,
      icon: String(
        raw?.icon || (kind === "passive" ? "SHINY_CHARM" : kind === "consumable" ? "TM_CASE" : "ER_EJECT_BUTTON"),
      ),
      iconTint: String(raw?.iconTint || ""),
      customIconDataUrl: String(raw?.customIconDataUrl || ""),
      customIconUrl: String(raw?.customIconUrl || ""),
    };
    if (kind === "held") {
      base.consumable = Boolean(raw?.consumable);
      base.transferable = raw?.transferable !== false;
      base.stackMode = ["none", "additive", "multiplicative"].includes(raw?.stackMode) ? raw.stackMode : "none";
      base.lapsingWaves = Number.isInteger(Number(raw?.lapsingWaves)) ? Math.max(0, Number(raw.lapsingWaves)) : 0;
      if (raw?.charges && typeof raw.charges === "object" && Number(raw.charges.maxCharges) >= 1) {
        const mc = Math.max(1, Math.min(99, Math.round(Number(raw.charges.maxCharges))));
        const sc =
          raw.charges.startCharges === undefined || raw.charges.startCharges === null
            ? mc
            : Math.max(0, Math.min(mc, Math.round(Number(raw.charges.startCharges))));
        base.charges = {
          maxCharges: mc,
          startCharges: sc,
          rechargeWaves: Math.max(0, Math.min(999, Math.round(Number(raw.charges.rechargeWaves ?? 0)))),
          rechargeAmount: Math.max(0, Math.min(mc, Math.round(Number(raw.charges.rechargeAmount ?? 0)))),
          drainOnSteal: Boolean(raw.charges.drainOnSteal),
          resetScope: ["never", "battle", "wave", "switch"].includes(raw.charges.resetScope)
            ? raw.charges.resetScope
            : "never",
        };
      }
      base.speciesFilter = {
        species: Array.isArray(raw?.speciesFilter?.species) ? raw.speciesFilter.species.slice() : [],
        types: Array.isArray(raw?.speciesFilter?.types) ? raw.speciesFilter.types.slice() : [],
        notFullyEvolved: Boolean(raw?.speciesFilter?.notFullyEvolved),
      };
      base.composition = Array.isArray(raw?.composition) ? clone(raw.composition) : [];
      if (raw?.studioBlueprint && typeof raw.studioBlueprint === "object") {
        base.studioBlueprint = clone(raw.studioBlueprint);
      }
    } else if (kind === "passive") {
      if (raw?.charges && typeof raw.charges === "object" && Number(raw.charges.maxCharges) >= 1) {
        const mc = Math.max(1, Math.min(99, Math.round(Number(raw.charges.maxCharges))));
        const sc =
          raw.charges.startCharges === undefined || raw.charges.startCharges === null
            ? mc
            : Math.max(0, Math.min(mc, Math.round(Number(raw.charges.startCharges))));
        base.charges = {
          maxCharges: mc,
          startCharges: sc,
          rechargeWaves: Math.max(0, Math.min(999, Math.round(Number(raw.charges.rechargeWaves ?? 0)))),
          rechargeAmount: Math.max(0, Math.min(mc, Math.round(Number(raw.charges.rechargeAmount ?? 0)))),
          drainOnSteal: Boolean(raw.charges.drainOnSteal),
          resetScope: ["never", "battle", "wave", "switch"].includes(raw.charges.resetScope)
            ? raw.charges.resetScope
            : "never",
        };
      }
      base.stackMode = ["none", "additive", "multiplicative"].includes(raw?.stackMode) ? raw.stackMode : "none";
      base.passiveEffects = Array.isArray(raw?.passiveEffects) ? clone(raw.passiveEffects) : [];
      base.composition = Array.isArray(raw?.composition) ? clone(raw.composition) : [];
      if (raw?.studioBlueprint && typeof raw.studioBlueprint === "object") {
        base.studioBlueprint = clone(raw.studioBlueprint);
      }
    } else {
      const lp = String(raw?.ui?.listPicker || "none");
      const rawOpts = Array.isArray(raw?.ui?.customOptions) ? clone(raw.ui.customOptions) : [];
      const normOpts = rawOpts.map((opt, idx) => {
        const optEffs =
          Array.isArray(opt?.effects) && opt.effects.length > 0
            ? clone(opt.effects)
            : opt?.effect
              ? [legacyToV2EffectRef(opt.effect)].filter(Boolean)
              : [defaultItemEffectRef("consumable", "none")];
        return {
          id: String(opt?.id || `opt-${idx + 1}`),
          label: String(opt?.label || `Option ${idx + 1}`),
          description: String(opt?.description || ""),
          effects: optEffs,
        };
      });
      base.ui = {
        partyPicker: raw?.ui?.partyPicker !== false,
        partyFilter: String(raw?.ui?.partyFilter || "any"),
        listPicker: lp,
        listTitle: String(raw?.ui?.listTitle || ""),
        customOptions: normOpts,
      };
      if (Array.isArray(raw?.effects) && raw.effects.length > 0) {
        base.effects = clone(raw.effects);
      } else {
        const migrated = [];
        if (raw?.effect) {
          const m = legacyToV2EffectRef(raw.effect);
          if (m) {
            migrated.push(m);
          }
        }
        for (const ce of raw?.chainedEffects || []) {
          const m = legacyToV2EffectRef(ce);
          if (m) {
            migrated.push(m);
          }
        }
        base.effects =
          migrated.length > 0 ? migrated : lp === "custom-list" ? [] : [defaultItemEffectRef("consumable", lp)];
      }
    }
    return base;
  }

  function validateItem(key, item) {
    const errs = [];
    if (!item.name?.trim()) {
      errs.push(`${key}: item needs a name`);
    }
    if (!item.description?.trim()) {
      errs.push(`${item.name || key}: add a player-facing description`);
    }
    if (!TIERS.includes(item.tier)) {
      errs.push(`${item.name || key}: invalid tier`);
    }
    if (!(Number.isFinite(item.weight) && item.weight >= 0 && item.weight <= 1000)) {
      errs.push(`${item.name || key}: weight must be 0-1000`);
    }
    if (!(Number.isInteger(item.maxStack) && item.maxStack >= 1 && item.maxStack <= 99)) {
      errs.push(`${item.name || key}: max stack must be 1-99`);
    }
    if (item.kind === "held") {
      const hasRules =
        (Array.isArray(item.composition) && item.composition.length > 0)
        || (Array.isArray(item.studioBlueprint?.rules) && item.studioBlueprint.rules.length > 0)
        || (Array.isArray(item.studioBlueprint?.componentRules) && item.studioBlueprint.componentRules.length > 0)
        || (Array.isArray(item.studioBlueprint?.modifiers) && item.studioBlueprint.modifiers.length > 0);
      if (!hasRules) {
        errs.push(`${item.name || key}: drag or add at least 1 battle effect onto the board`);
      }
    } else if (item.kind === "passive") {
      const hasPassives = Array.isArray(item.passiveEffects) && item.passiveEffects.length > 0;
      const hasAura = Array.isArray(item.composition) && item.composition.length > 0;
      if (!hasPassives && !hasAura) {
        errs.push(`${item.name || key}: add at least 1 run-wide passive effect or party-wide battle rule`);
      }
    } else if (item.ui?.listPicker === "custom-list" && (item.ui.customOptions?.length ?? 0) === 0) {
      errs.push(`${item.name || key}: custom choice list needs at least 1 option`);
    } else if (item.ui?.listPicker !== "custom-list" && (item.effects?.length ?? 0) === 0) {
      errs.push(`${item.name || key}: add at least 1 consumable effect`);
    }
    return errs;
  }

  function buildDelta() {
    const delta = {};
    const errors = [];
    const keys = new Set([...Object.keys(baseline), ...Object.keys(state)]);
    for (const k of keys) {
      const cur = state[k] ?? null;
      const base = baseline[k] ?? null;
      if (eq(cur, base)) {
        continue;
      }
      if (cur === null) {
        delta[k] = null;
      } else {
        const errs = validateItem(k, cur);
        if (errs.length > 0) {
          errors.push(...errs);
        }
        delta[k] = clone(cur);
      }
    }
    return { delta, errors };
  }

  function preserveFocusAndRender() {
    if (isRendering) {
      return;
    }
    isRendering = true;
    try {
      const ae = document.activeElement;
      let sel = null;
      let start = null;
      let end = null;
      if (ae?.closest?.(".is-v9")) {
        const attrs = [
          "data-is-field",
          "data-is-sfilter",
          "data-is-aiprompt",
          "data-is-search",
          "data-is-palq",
          "data-is-copyq",
          "data-is-iconq",
          "data-is-rwhen",
          "data-is-rchance",
          "data-is-rdo",
          "data-is-rif",
          "data-is-rparam",
          "data-is-ui",
          "data-is-eff",
          "data-is-ceff",
          "data-is-peff",
          "data-is-copteff",
          "data-is-chain",
          "data-is-copt",
        ];
        const parts = [];
        for (const a of attrs) {
          if (ae.hasAttribute(a)) {
            parts.push(`[${a}="${CSS.escape(ae.getAttribute(a) || "")}"]`);
          }
        }
        for (const extra of [
          "data-part",
          "data-pidx",
          "data-pid",
          "data-cfield",
          "data-ceff",
          "data-cheff",
          "data-v2field",
          "data-v2param",
          "data-copt",
        ]) {
          if (ae.hasAttribute(extra)) {
            parts.push(`[${extra}="${CSS.escape(ae.getAttribute(extra) || "")}"]`);
          }
        }
        if (parts.length > 0) {
          sel = `.is-v9 ${parts.join("")}`;
          try {
            start = ae.selectionStart;
            end = ae.selectionEnd;
          } catch {
            // number/select inputs don't support selectionStart
          }
        }
      }
      callbacks.onChange?.();
      callbacks.render?.();
      if (sel) {
        const next = document.querySelector(sel);
        if (next && typeof next.focus === "function") {
          next.focus({ preventScroll: true });
          if (start !== null && end !== null && typeof next.setSelectionRange === "function") {
            try {
              next.setSelectionRange(start, end);
            } catch {
              // ignore
            }
          }
        }
      }
    } finally {
      isRendering = false;
    }
  }

  function notify() {
    preserveFocusAndRender();
  }

  function createBlankItem(kind = "held") {
    const name = kind === "consumable" ? "New Consumable" : kind === "passive" ? "New Passive Relic" : "New Held Item";
    const key = uniqueKey(name);
    state[key] = normalizeItem(
      {
        id: key,
        name,
        description: "",
        kind,
        tier: kind === "passive" ? "ULTRA" : "GREAT",
        weight: 8,
        maxStack: kind === "passive" ? 3 : 1,
        icon: kind === "passive" ? "SHINY_CHARM" : kind === "consumable" ? "TM_CASE" : "ER_EJECT_BUTTON",
        iconTint: "",
        customIconDataUrl: "",
        consumable: false,
        transferable: true,
        stackMode: "none",
        composition: [],
        passiveEffects: kind === "passive" ? [defaultItemEffectRef("passive")] : [],
      },
      key,
    );
    selectedKey = key;
    selectedRuleIdx = 0;
    selectedChoiceIdx = 0;
    iconModalOpen = false;
    aiState = { prompt: "", busy: false, status: "", error: "", explanation: "" };
    view = "editor";
    notify();
  }

  // ---- Approximate Drop Probability % against real Reward Pool tier total ----
  function approxTierProbability(cur) {
    const w = Number.isFinite(Number(cur.weight)) ? Math.max(0, Number(cur.weight)) : 0;
    if (w <= 0) {
      return { pct: 0, label: "0% (Off)", total: 0 };
    }
    const tierTotal = Number(callbacks.getTierTotalWeight?.(cur.tier) || 0);
    // tierTotal already includes custom items when Reward Pool stats run; if 0 fallback to w
    const denom = Math.max(w, tierTotal);
    const pct = denom > 0 ? (w / denom) * 100 : 100;
    const fmt = pct >= 10 ? `${pct.toFixed(1)}%` : pct >= 1 ? `${pct.toFixed(2)}%` : `${pct.toFixed(2)}%`;
    return {
      pct,
      label: `~${fmt} of ${TIER_LABEL[cur.tier] || cur.tier}`,
      total: denom,
    };
  }

  // ---- Decomposed Ability & Item Rule Converter (for Copy-Paste) ----
  function convertDecomposedRuleToV2(compRule, sourceName) {
    // Convert an ability-components.json rule or instance into a valid editable CompositionRuleV2
    const effs = effectOptions();
    const whens = whenOptions();
    const conds = condOptions();

    const kind = String(compRule?.kind || compRule?.block || "").toLowerCase();
    const params = compRule?.params || {};
    let whenBlock = "event.on-entry";
    let doList = [];
    const ifList = [];

    // Direct V2 rule (e.g. copied from another custom item)
    if (compRule?.when?.block && Array.isArray(compRule?.do)) {
      return clone({
        key: `copy-${Date.now().toString(36)}`,
        when: compRule.when,
        if: compRule.if || [],
        do: compRule.do,
        chance: compRule.chance ?? 100,
      });
    }

    // Heuristic mapping from decomposed ability block / component rule to real implemented V2 blocks
    const text = `${kind} ${compRule?.summary || ""} ${compRule?.label || ""} ${JSON.stringify(params)}`.toLowerCase();

    if (kind.includes("power") || text.includes("move's power") || text.includes("base power")) {
      const m = Number(params.multiplier ?? params.powerMultiplier ?? params.mult ?? 1.3);
      whenBlock = whens.find(w => w.id === "calc.move-power")?.id || "calc.move-power";
      doList = [{ block: "effect.multiply-power", params: { multiplier: Number.isFinite(m) ? m : 1.3 } }];
    } else if (kind.includes("damage-taken") || text.includes("damage taken") || text.includes("damage i take")) {
      const m = Number(params.multiplier ?? params.mult ?? 0.5);
      whenBlock = whens.find(w => w.id === "calc.damage-taken")?.id || "calc.damage-taken";
      doList = [{ block: "effect.multiply-damage-taken", params: { multiplier: Number.isFinite(m) ? m : 0.5 } }];
    } else if (kind.includes("damage") && (text.includes("deal") || text.includes("boost"))) {
      const m = Number(params.multiplier ?? params.mult ?? 1.3);
      whenBlock = whens.find(w => w.id === "calc.damage-dealt")?.id || "calc.damage-dealt";
      doList = [{ block: "effect.multiply-damage-dealt", params: { multiplier: Number.isFinite(m) ? m : 1.3 } }];
    } else if (kind.includes("priority") || text.includes("priority")) {
      const delta = Number(params.delta ?? params.priority ?? 1);
      whenBlock = whens.find(w => w.id === "calc.move-priority")?.id || "calc.move-priority";
      const prioEff = effs.find(e => e.id.includes("priority"));
      doList = [
        { block: prioEff?.id || "effect.change-priority", params: { delta: Number.isFinite(delta) ? delta : 1 } },
      ];
    } else if (kind.includes("stat-stage") || kind.includes("intimidate") || text.includes("stage")) {
      const st = String(
        params.stat || (text.includes("speed") ? "SPD" : text.includes("sp. atk") ? "SPATK" : "ATK"),
      ).toUpperCase();
      const stages = Number(
        params.stages ?? params.delta ?? (text.includes("lower") || text.includes("drop") ? -1 : 1),
      );
      const target =
        text.includes("foe") || text.includes("oppos") || text.includes("enemy") ? "opposing-side" : "holder";
      whenBlock = text.includes("turn")
        ? "event.on-turn-end"
        : text.includes("hit")
          ? "event.after-being-hit"
          : "event.on-entry";
      doList = [
        { block: "effect.stat-stage", params: { target, stat: st, stages: Number.isFinite(stages) ? stages : 1 } },
      ];
    } else if (kind.includes("stat") && (text.includes("multiply") || text.includes("double") || params.multiplier)) {
      const m = Number(params.multiplier ?? 1.5);
      const st = String(
        params.stat || (text.includes("speed") ? "SPD" : text.includes("attack") ? "ATK" : "SPATK"),
      ).toUpperCase();
      whenBlock = whens.find(w => w.id === "calc.stat")?.id || "calc.stat";
      const statEff = effs.find(e => e.id.includes("multiply-stat") || e.modifies === "stat");
      doList = [
        {
          block: statEff?.id || "effect.multiply-stat",
          params: { stat: st, multiplier: Number.isFinite(m) ? m : 1.5 },
        },
      ];
    } else if (kind.includes("heal") || text.includes("heal") || text.includes("restore") || text.includes("recover")) {
      const frac = Number(params.fraction ?? params.percent ?? 0.125);
      const healEff = effs.find(e => e.id.includes("heal"));
      whenBlock = text.includes("switch")
        ? "event.on-switch-out"
        : text.includes("turn")
          ? "event.on-turn-end"
          : "event.on-entry";
      doList = [{ block: healEff?.id || "effect.heal-hp", params: defaultParamsFor(healEff) }];
      if (healEff?.params?.some(p => p.id === "fraction")) {
        doList[0].params.fraction = frac;
      }
    } else if (
      kind.includes("weather")
      || text.includes("rain")
      || text.includes("sun")
      || text.includes("sand")
      || text.includes("snow")
    ) {
      const wEff = effs.find(e => e.id.includes("weather"));
      whenBlock = "event.on-entry";
      doList = [
        {
          block: wEff?.id || "effect.set-weather",
          params: { ...defaultParamsFor(wEff), ...(params.weather ? { weather: params.weather } : {}) },
        },
      ];
    } else if (kind.includes("terrain") || text.includes("terrain")) {
      const tEff = effs.find(e => e.id.includes("terrain"));
      whenBlock = "event.on-entry";
      doList = [
        {
          block: tEff?.id || "effect.set-terrain",
          params: { ...defaultParamsFor(tEff), ...(params.terrain ? { terrain: params.terrain } : {}) },
        },
      ];
    } else if (
      kind.includes("status")
      || text.includes("burn")
      || text.includes("paraly")
      || text.includes("poison")
      || text.includes("sleep")
    ) {
      const sEff = effs.find(e => e.id.includes("status"));
      whenBlock = text.includes("contact") || text.includes("hit") ? "event.after-being-hit" : "event.after-move-hit";
      doList = [{ block: sEff?.id || "effect.apply-status", params: defaultParamsFor(sEff) }];
    } else if (kind.includes("force") || text.includes("switch out") || text.includes("phaze")) {
      whenBlock = "event.on-entry";
      doList = [{ block: "effect.force-other-out", params: { target: "opposing-side" } }];
    } else if (kind.includes("immune") || text.includes("immune")) {
      const imEff = effs.find(e => e.id.includes("immune"));
      whenBlock = defaultWhenForEffect(imEff);
      doList = [{ block: imEff?.id || "effect.immune-move", params: defaultParamsFor(imEff) }];
    } else {
      // Fallback to first implemented stat-stage or power boost so the rule is immediately editable
      const fallback = effs[0];
      whenBlock = defaultWhenForEffect(fallback);
      doList = [{ block: fallback?.id || "effect.multiply-power", params: defaultParamsFor(fallback) }];
    }

    // Add contact condition if the source rule mentions contact
    if (text.includes("contact")) {
      const c = conds.find(x => x.id.includes("contact"));
      if (c) {
        ifList.push({ block: c.id, params: defaultParamsFor(c) });
      }
    }
    // Verify whenBlock exists in implemented whens
    if (!whens.some(w => w.id === whenBlock)) {
      whenBlock = whens[0]?.id || "event.on-entry";
    }

    return {
      key: `copy-${slugify(sourceName)}-${Date.now().toString(36).slice(-3)}`,
      when: { block: whenBlock },
      if: ifList,
      do: doList,
      chance: Number(params.chance ?? 100) || 100,
    };
  }

  function searchCopyableSources(q) {
    const query = q.trim().toLowerCase();
    const results = [];

    // 1. Existing custom items first (exact 1:1 rule copy!)
    for (const [k, it] of visibleEntries()) {
      if (k === selectedKey || it.kind !== "held" || it.composition?.length === 0) {
        continue;
      }
      if (!query || it.name.toLowerCase().includes(query) || (it.description || "").toLowerCase().includes(query)) {
        results.push({
          sourceType: "item",
          id: `item:${k}`,
          name: it.name,
          desc: it.description || `${it.composition.length} custom battle rule(s)`,
          rules: it.composition.map((r, i) => ({
            summary: ruleCardTitle(r),
            raw: r,
            idx: i,
          })),
        });
      }
    }

    // 2. Decomposed abilities from ability-components.json + instances.json
    const instByAb = new Map();
    for (const inst of abilityInstances) {
      if (!instByAb.has(inst.abilityId)) {
        instByAb.set(inst.abilityId, []);
      }
      instByAb.get(inst.abilityId).push(inst);
    }

    const featuredNames = [
      "Intimidate",
      "Technician",
      "Tough Claws",
      "Speed Boost",
      "Huge Power",
      "Multiscale",
      "Regenerator",
      "Adaptability",
      "Drizzle",
      "Drought",
      "Prankster",
      "Magic Guard",
    ];
    const pool = query
      ? abilityComponents
          .filter(
            a =>
              (a.name || "").toLowerCase().includes(query)
              || (a.description || "").toLowerCase().includes(query)
              || (instByAb.get(a.id) || []).some(i => (i.summary || "").toLowerCase().includes(query)),
          )
          .sort((a, b) => {
            const an = (a.name || "").toLowerCase();
            const bn = (b.name || "").toLowerCase();
            const as = an === query ? 0 : an.startsWith(query) ? 1 : an.includes(query) ? 2 : 3;
            const bs = bn === query ? 0 : bn.startsWith(query) ? 1 : bn.includes(query) ? 2 : 3;
            return as - bs || an.localeCompare(bn);
          })
      : abilityComponents.filter(a => featuredNames.includes(a.name));

    for (const a of pool.slice(0, 18)) {
      const insts = instByAb.get(a.id) || [];
      const rules =
        insts.length > 0
          ? insts.map((inst, i) => ({
              summary: inst.summary || abilityBlocksById.get(inst.block)?.label || inst.block,
              raw: { block: inst.block, params: inst.params || {}, summary: inst.summary || a.description || "" },
              idx: i,
            }))
          : [
              {
                summary: a.description || a.name,
                raw: { block: a.name, params: {}, summary: a.description || a.name },
                idx: 0,
              },
            ];
      results.push({
        sourceType: "ability",
        id: `ab:${a.id}`,
        name: a.name,
        desc: a.description || "",
        rules,
      });
    }
    return results;
  }

  // ---- Real Canvas Pixel-Art Palette Extractor & Recolorer ----
  function rgbToHex(r, g, b) {
    return `#${[r, g, b]
      .map(v =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  }
  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ""));
    if (!m) {
      return [255, 255, 255];
    }
    return [Number.parseInt(m[1], 16), Number.parseInt(m[2], 16), Number.parseInt(m[3], 16)];
  }
  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) {
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      } else if (max === g) {
        h = ((b - r) / d + 2) / 6;
      } else {
        h = ((r - g) / d + 4) / 6;
      }
    }
    return [h * 360, s * 100, l * 100];
  }
  function hslToRgb(h, s, l) {
    h = (((h % 360) + 360) % 360) / 360;
    s = Math.max(0, Math.min(100, s)) / 100;
    l = Math.max(0, Math.min(100, l)) / 100;
    if (s === 0) {
      const v = Math.round(l * 255);
      return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = t => {
      if (t < 0) {
        t += 1;
      }
      if (t > 1) {
        t -= 1;
      }
      if (t < 1 / 6) {
        return p + (q - p) * 6 * t;
      }
      if (t < 1 / 2) {
        return q;
      }
      if (t < 2 / 3) {
        return p + (q - p) * (2 / 3 - t) * 6;
      }
      return p;
    };
    return [Math.round(hue2rgb(h + 1 / 3) * 255), Math.round(hue2rgb(h) * 255), Math.round(hue2rgb(h - 1 / 3) * 255)];
  }

  function extractPaletteFromPixels(data) {
    // Quantize pixels into distinct color buckets (step 24) and keep up to 8 most prominent colors
    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 40) {
        continue;
      }
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // Skip near-pure black outlines so users recolor the actual sprite colors
      if (r < 28 && g < 28 && b < 28) {
        continue;
      }
      const qr = Math.round(r / 28) * 28;
      const qg = Math.round(g / 28) * 28;
      const qb = Math.round(b / 28) * 28;
      const k = `${qr},${qg},${qb}`;
      const entry = buckets.get(k) || { rSum: 0, gSum: 0, bSum: 0, count: 0 };
      entry.rSum += r;
      entry.gSum += g;
      entry.bSum += b;
      entry.count += 1;
      buckets.set(k, entry);
    }
    return [...buckets.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .map(b => {
        const r = Math.round(b.rSum / b.count);
        const g = Math.round(b.gSum / b.count);
        const bl = Math.round(b.bSum / b.count);
        return { hex: rgbToHex(r, g, bl), r, g, b: bl, count: b.count };
      });
  }

  function renderRecolorCanvas() {
    if (!recolorState.origPixels || !recolorState.width || !recolorState.height) {
      return "";
    }
    const { width, height, origPixels, palette, swaps, hue, sat, bright } = recolorState;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const out = ctx.createImageData(width, height);
    const dst = out.data;

    // Precompute swapped palette entries
    const swapEntries = palette
      .filter(p => swaps[p.hex] && swaps[p.hex].toLowerCase() !== p.hex.toLowerCase())
      .map(p => ({ orig: p, targetRgb: hexToRgb(swaps[p.hex]) }));

    for (let i = 0; i < origPixels.length; i += 4) {
      const a = origPixels[i + 3];
      dst[i + 3] = a;
      if (a < 10) {
        dst[i] = 0;
        dst[i + 1] = 0;
        dst[i + 2] = 0;
        continue;
      }
      let r = origPixels[i];
      let g = origPixels[i + 1];
      let b = origPixels[i + 2];

      // 1. Per-color palette swap (nearest palette cluster within color distance 52)
      if (swapEntries.length > 0 && !(r < 28 && g < 28 && b < 28)) {
        let best = null;
        let bestD = 56;
        for (const se of swapEntries) {
          const d = Math.hypot(r - se.orig.r, g - se.orig.g, b - se.orig.b);
          if (d < bestD) {
            bestD = d;
            best = se;
          }
        }
        if (best) {
          // Preserve relative shading/luminance of the pixel!
          const [, , origL] = rgbToHsl(best.orig.r, best.orig.g, best.orig.b);
          const [, , pixL] = rgbToHsl(r, g, b);
          const [tH, tS, tL] = rgbToHsl(best.targetRgb[0], best.targetRgb[1], best.targetRgb[2]);
          const shiftedL = Math.max(8, Math.min(95, tL + (pixL - origL) * 0.85));
          [r, g, b] = hslToRgb(tH, tS, shiftedL);
        }
      }

      // 2. Global Hue / Saturation / Brightness adjustments
      if (hue !== 0 || sat !== 100 || bright !== 100) {
        const [h0, s0, l0] = rgbToHsl(r, g, b);
        [r, g, b] = hslToRgb(h0 + hue, s0 * (sat / 100), l0 * (bright / 100));
      }

      dst[i] = r;
      dst[i + 1] = g;
      dst[i + 2] = b;
    }
    ctx.putImageData(out, 0, 0);
    recolorState.previewDataUrl = canvas.toDataURL("image/png");
    return recolorState.previewDataUrl;
  }

  function loadAtlasImage() {
    if (cachedAtlasImg?.complete && cachedAtlasImg.naturalWidth > 0) {
      return Promise.resolve(cachedAtlasImg);
    }
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        cachedAtlasImg = img;
        resolve(img);
      };
      img.onerror = reject;
      img.src = ITEM_ATLAS_CORS_URL;
    });
  }

  async function initRecolorFromItem(cur) {
    recolorState = {
      sourceKey: resolveIconKey(cur.icon),
      sourceDataUrl: cur.customIconDataUrl || "",
      width: 0,
      height: 0,
      origPixels: null,
      palette: [],
      swaps: {},
      hue: 0,
      sat: 100,
      bright: 100,
      previewDataUrl: cur.customIconDataUrl || "",
      loading: true,
      error: "",
    };
    callbacks.render?.();

    try {
      const canvas = document.createElement("canvas");
      if (cur.customIconDataUrl) {
        const img = await new Promise((res, rej) => {
          const i = new Image();
          i.onload = () => res(i);
          i.onerror = rej;
          i.src = cur.customIconDataUrl;
        });
        const scale =
          Math.max(img.naturalWidth, img.naturalHeight) > 64 ? 64 / Math.max(img.naturalWidth, img.naturalHeight) : 1;
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      } else {
        const icons = window.erGetItemIcons?.()?.items || {};
        const entry = icons[recolorState.sourceKey];
        if (entry && typeof entry.x === "number") {
          const atlas = await loadAtlasImage();
          canvas.width = entry.w;
          canvas.height = entry.h;
          const ctx = canvas.getContext("2d");
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(atlas, entry.x, entry.y, entry.w, entry.h, 0, 0, entry.w, entry.h);
        } else if (entry?.url) {
          const img = await new Promise((res, rej) => {
            const i = new Image();
            i.crossOrigin = "anonymous";
            i.onload = () => res(i);
            i.onerror = rej;
            i.src = entry.url;
          });
          canvas.width = img.naturalWidth || 32;
          canvas.height = img.naturalHeight || 32;
          const ctx = canvas.getContext("2d");
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, 0, 0);
        }
      }
      if (canvas.width > 0 && canvas.height > 0) {
        const ctx = canvas.getContext("2d");
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        recolorState.width = canvas.width;
        recolorState.height = canvas.height;
        recolorState.origPixels = new Uint8ClampedArray(imgData.data);
        recolorState.palette = extractPaletteFromPixels(recolorState.origPixels);
        recolorState.previewDataUrl = canvas.toDataURL("image/png");
      }
      recolorState.loading = false;
    } catch {
      recolorState.loading = false;
      recolorState.error = "Could not sample sprite pixels (CORS); upload a PNG to recolor individual pixels.";
    }
    callbacks.render?.();
  }

  /** Renders a real pixel-art game item sprite (from BF_ITEM_ICONS atlas/er-assets or uploaded/recolored PNG). */
  function erAssetIconUrls(relPath) {
    const clean = String(relPath || "").replace(/^\/+/, "");
    return {
      cdn: `https://cdn.jsdelivr.net/gh/Heraklines/er-assets@main/${clean}`,
      raw: `https://raw.githubusercontent.com/Heraklines/er-assets/main/${clean}`,
    };
  }

  function itemSpriteHtml(item, scale = 2) {
    if (item.customIconDataUrl) {
      const px = Math.round(24 * scale);
      return `<span class="is-spr-wrap"><img class="is-upload-spr" src="${esc(item.customIconDataUrl)}" alt="" width="${px}" height="${px}" /></span>`;
    }
    if (item.customIconUrl) {
      const px = Math.round(24 * scale);
      const u = erAssetIconUrls(item.customIconUrl);
      return `<span class="is-spr-wrap"><img class="is-upload-spr" src="${esc(u.cdn)}" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${esc(u.raw)}';}" alt="" width="${px}" height="${px}" /></span>`;
    }
    const key = resolveIconKey(item.icon);
    const inner = window.erRealItemSpriteHtml
      ? window.erRealItemSpriteHtml(key, item.tier, scale)
      : `<img src="./assets/ui/${TIER_BALL[item.tier] || "ball-poke.webp"}" alt="" width="${24 * scale}" height="${24 * scale}" />`;
    return `<span class="is-spr-wrap">${inner}</span>`;
  }

  function _effectSummary(eff) {
    if (!eff) {
      return "No effect";
    }
    const meta = INSTANT_EFFECTS.find(e => e[0] === eff.kind);
    const label = meta ? meta[1] : eff.kind;
    const pKey = meta?.[2];
    return pKey && eff[pKey] !== undefined ? `${label.replace(/\s*\(.*\)/, "")} (${eff[pKey]})` : label;
  }

  function ruleCardTitle(r) {
    const doList = r.do || [];
    if (doList.length === 0) {
      return "Empty rule";
    }
    return doList
      .map(d => {
        const def = effectOptions().find(e => e.id === d.block);
        let txt =
          def?.label
          || String(d.block || "")
            .replace(/^effect\./, "")
            .replace(/-/g, " ");
        for (const [k, v] of Object.entries(d.params || {})) {
          const prettyV = def?.params?.find(p => p.id === k)?.optionLabels?.[v] || v;
          txt = txt.replace(`{${k}}`, String(prettyV));
        }
        return txt.replace(/\{[^}]+\}/g, "…");
      })
      .join(" · ");
  }

  function _renderParamControl(ruleIdx, part, partIdx, pDef, currentVal) {
    const val = currentVal ?? pDef.default ?? "";
    const attrs = `data-is-rparam="${ruleIdx}" data-part="${part}" data-pidx="${partIdx}" data-pid="${esc(pDef.id)}"`;
    const ctrl = pDef.control || pDef.type || "text";
    const tipAttr = pDef.summary || pDef.help ? ` data-tip="${esc(pDef.summary || pDef.help)}"` : "";

    if (Array.isArray(pDef.options) && pDef.options.length > 0) {
      const opts = pDef.options
        .map(o => {
          const ov = typeof o === "object" ? o.value : o;
          const ol = typeof o === "object" ? o.label : pDef.optionLabels?.[o] || o;
          return `<option value="${esc(ov)}"${String(ov) === String(val) ? " selected" : ""}>${esc(ol)}</option>`;
        })
        .join("");
      return `<label class="is-iparam"${tipAttr}><span>${esc(pDef.label || pDef.id)}</span><select ${attrs}>${opts}</select></label>`;
    }
    if (ctrl === "stat") {
      return `<label class="is-iparam"${tipAttr}><span>${esc(pDef.label || pDef.id)}</span><select ${attrs}>${FALLBACK_STATS.map(
        s => `<option value="${s}"${String(val).toUpperCase() === s ? " selected" : ""}>${s}</option>`,
      ).join("")}</select></label>`;
    }
    if (ctrl === "type") {
      return `<label class="is-iparam"${tipAttr}><span>${esc(pDef.label || pDef.id)}</span><select ${attrs}>${FALLBACK_TYPES.map(
        t => `<option value="${t}"${String(val).toUpperCase() === t ? " selected" : ""}>${t}</option>`,
      ).join("")}</select></label>`;
    }
    if (ctrl === "move") {
      return `<label class="is-iparam"${tipAttr}><span>${esc(pDef.label || pDef.id)}</span><input type="text" list="is-moves-dl" ${attrs} value="${esc(val)}" placeholder="Search move (e.g. SCRATCH)…" /></label>`;
    }
    if (ctrl === "boolean") {
      const checked = val === true || val === "true";
      return `<label class="is-sw-row"${tipAttr}><span>${esc(pDef.label || pDef.id)}</span><span class="is-sw${checked ? " on" : ""}"><input type="checkbox" ${attrs}${checked ? " checked" : ""} /><i></i></span></label>`;
    }
    if (ctrl === "number" || ctrl === "integer") {
      const step = pDef.step ?? (pDef.integer ? 1 : 0.05);
      return `<label class="is-iparam"${tipAttr}><span>${esc(pDef.label || pDef.id)}</span><input type="number" ${attrs} value="${esc(val)}"${pDef.min == null ? "" : ` min="${pDef.min}"`}${pDef.max == null ? "" : ` max="${pDef.max}"`} step="${step}" /></label>`;
    }
    return `<label class="is-iparam"${tipAttr}><span>${esc(pDef.label || pDef.id)}</span><input type="text" ${attrs} value="${esc(val)}" /></label>`;
  }

  function renderIconModal(cur) {
    if (!iconModalOpen) {
      return "";
    }
    const iconsObj = window.erGetItemIcons?.()?.items || {};
    const allKeys = Object.keys(iconsObj).sort();
    const iq = iconQuery.trim().toLowerCase();
    const shown = allKeys.filter(k => !iq || k.toLowerCase().includes(iq)).slice(0, 72);
    const hasRecolorEdits =
      Object.values(recolorState.swaps).some(Boolean)
      || recolorState.hue !== 0
      || recolorState.sat !== 100
      || recolorState.bright !== 100;

    return `<div class="is-modal-backdrop" data-is-act="close-icon-modal">
      <div class="is-icon-modal" role="dialog" aria-label="Item Icon & Pixel Recolor Studio">
        <header class="is-im-head">
          <div>
            <b>Item Icon &amp; Pixel Recolor Studio</b>
            <small>Recolor individual pixel colors on any sprite, adjust Hue/Sat/Brightness, or upload a reusable PNG/WebP icon.</small>
          </div>
          <div class="is-im-head-btns">
            ${hasRecolorEdits ? '<button type="button" class="bf-btn is-sm is-ghost" data-is-act="reset-recolor">Reset Colors</button>' : ""}
            <button type="button" class="is-save-gold is-sm-gold" data-is-act="apply-recolor">Apply &amp; Save Icon</button>
            <button type="button" class="bf-btn is-sm is-ghost" data-is-act="close-icon-modal">Close</button>
          </div>
        </header>

        <section class="is-recolor-workbench">
          <div class="is-rc-preview-box">
            ${
              recolorState.previewDataUrl
                ? `<img class="is-rc-big-spr" src="${esc(recolorState.previewDataUrl)}" alt="Live recolored sprite preview" />`
                : itemSpriteHtml(cur, 3)
            }
            <span class="is-rc-dim">${recolorState.width ? `${recolorState.width}×${recolorState.height}px` : "Sprite"}</span>
          </div>
          <div class="is-rc-controls">
            <div class="is-rc-row">
              <span class="is-rc-lbl">Sprite Colors (click any color to replace it directly)</span>
              <div class="is-pal-swatches">
                ${
                  recolorState.loading
                    ? '<span class="is-rc-hint">Sampling sprite pixels…</span>'
                    : recolorState.palette.length > 0
                      ? recolorState.palette
                          .map(p => {
                            const curHex = recolorState.swaps[p.hex] || p.hex;
                            const changed = curHex.toLowerCase() !== p.hex.toLowerCase();
                            return `<label class="is-px-swatch${changed ? " is-changed" : ""}" title="Replace ${p.hex} → ${curHex}">
                              <span class="is-px-orig" style="background:${p.hex}"></span>
                              <span class="is-px-arrow">→</span>
                              <input type="color" class="is-px-color" value="${esc(curHex)}" data-is-swap-color="${esc(p.hex)}" />
                            </label>`;
                          })
                          .join("")
                      : `<span class="is-rc-hint">${esc(recolorState.error || "Pick a sprite or upload a PNG to edit its palette.")}</span>`
                }
              </div>
            </div>
            <div class="is-rc-sliders">
              <label class="is-rc-sl"><span>Hue <b>${recolorState.hue}°</b></span><input type="range" min="-180" max="180" step="1" value="${recolorState.hue}" data-is-hsl="hue" /></label>
              <label class="is-rc-sl"><span>Saturation <b>${recolorState.sat}%</b></span><input type="range" min="0" max="200" step="5" value="${recolorState.sat}" data-is-hsl="sat" /></label>
              <label class="is-rc-sl"><span>Brightness <b>${recolorState.bright}%</b></span><input type="range" min="50" max="150" step="5" value="${recolorState.bright}" data-is-hsl="bright" /></label>
            </div>
          </div>
        </section>

        <div class="is-im-tools">
          <div class="is-im-tabs">
            <button type="button" class="is-qchip${iconTab === "atlas" ? " on" : ""}" data-is-icontab="atlas">Game Sprites (${allKeys.length})</button>
            <button type="button" class="is-qchip${iconTab === "uploads" ? " on" : ""}" data-is-icontab="uploads">My Uploaded &amp; Custom Assets (${sharedAssets.length})</button>
          </div>
          <input type="search" class="is-pal-q" placeholder="Search sprites (e.g. orb, capsule, gem, berry, lens)…" value="${esc(iconQuery)}" data-is-iconq />
          <button type="button" class="bf-btn is-sm is-primary" data-is-act="trigger-upload">Upload PNG / WebP</button>
          <button type="button" class="bf-btn is-sm" data-is-act="publish-er-asset"${iconUploadBusy || !(recolorState.previewDataUrl || cur.customIconDataUrl) ? " disabled" : ""}>${iconUploadBusy ? "Publishingâ€¦" : "Publish to er-assets"}</button>
          ${iconUploadStatus ? `<span class="is-upload-stat">${esc(iconUploadStatus)}</span>` : ""}
          <input type="file" id="is-upload-file" accept="image/png,image/webp,image/gif" data-is-upload-icon style="display:none" />
        </div>

        ${
          iconTab === "uploads"
            ? `<div class="is-im-grid">${
                sharedAssets.length > 0
                  ? sharedAssets
                      .filter(a => !iq || a.name.toLowerCase().includes(iq))
                      .map(
                        a => `<button type="button" class="is-im-opt${cur.customIconDataUrl === a.dataUrl ? " on" : ""}" data-is-pick-asset="${esc(a.id)}">
                          <img class="is-upload-spr" src="${esc(a.dataUrl)}" alt="" width="36" height="36" />
                          <span>${esc(a.name)}</span>
                        </button>`,
                      )
                      .join("")
                  : '<div class="is-im-empty">No uploaded or custom-recolored icons yet. Click <b>Upload PNG / WebP</b> above (or recolor a sprite and click Apply) — it will be saved here for all items to reuse!</div>'
              }</div>`
            : `<div class="is-im-grid">${shown
                .map(
                  id =>
                    `<button type="button" class="is-im-opt${!cur.customIconDataUrl && resolveIconKey(cur.icon) === id ? " on" : ""}" data-is-pick-icon="${esc(id)}">${window.erRealItemSpriteHtml ? window.erRealItemSpriteHtml(id, cur.tier, 1.5) : ""}<span>${esc(id.replace(/^ER_/, "").replace(/_/g, " "))}</span></button>`,
                )
                .join("")}</div>`
        }
      </div>
    </div>`;
  }

  function renderShopCard(cur) {
    return `<div class="is-shop-card" data-tier="${esc(cur.tier)}">
      <div class="is-sc-stage">
        <div class="is-sc-glow"></div>
        ${itemSpriteHtml(cur, 2.5)}
      </div>
      <div class="is-sc-ribbon">${esc(cur.name)}</div>
      <div class="is-sc-parchment">${esc(cur.description || "Describe what players read when this item appears in the shop.")}</div>
    </div>`;
  }

  function ensureItemFlow() {
    if (itemFlow) {
      return itemFlow;
    }
    if (
      !flowInitOpts
      || !window.erAbilityStudioModel
      || !window.erAbilityStudioCore
      || !window.erAbilityStudioBlueprint
      || !window.erAbilityStudioShell
      || !window.erAbilityStudioBoard
      || !window.erCompositionBuilder
    ) {
      return null;
    }
    const moveNames = movesList.map(m => (typeof m === "string" ? m : m.name || m.const || "")).filter(Boolean);
    const compModel = window.erCompositionBuilder.createModel(
      flowInitOpts.vocabulary,
      flowInitOpts.blocks,
      flowInitOpts.gates,
      { moveNames },
    );
    const data = window.erAbilityStudioModel.build({
      components: flowInitOpts.abilities || [],
      instances: flowInitOpts.instances,
      vocabulary: flowInitOpts.vocabulary,
      blocks: flowInitOpts.blocks,
      gates: flowInitOpts.gates,
      speciesAbilities: flowInitOpts.speciesAbilities || {},
      species: flowInitOpts.species || [],
      stats: null,
    });
    let nextVirtualId = 90001;
    const S = window.erAbilityStudioCore.create(data, { model: compModel, newId: () => nextVirtualId++ });
    window.erAbilityStudioBlueprint.install(S, {
      model: compModel,
      components: flowInitOpts.abilities || [],
      gates: flowInitOpts.gates,
      blocks: flowInitOpts.blocks,
      moves: movesList,
    });
    const flowRoot = document.createElement("div");
    flowRoot.className = "ers is-embedded-flow";
    itemFlow = {
      S,
      root: flowRoot,
      keyToId: new Map(),
      idToKey: new Map(),
      nextId: () => nextVirtualId++,
    };
    window.erAbilityStudioShell.install(S, {
      root: flowRoot,
      model: compModel,
      vocabulary: flowInitOpts.vocabulary,
      ai: window.erAbilityStudio?.requestAiBlueprint || null,
      save: () => document.getElementById("save")?.click(),
      deploy: () => document.getElementById("deploy")?.click(),
      blueprintOf: () => null,
      savedBlueprints: () => [],
      openSaved: () => {},
      icons: () => null,
      savedKey: () => null,
      deleteSaved: () => false,
    });
    const donorItems = (q, returnAll = false) => getDonorItems(q, returnAll);
    window.erAbilityStudioBoard.install(S, { moves: () => moveNames, donorItems });
    S.on(() => syncItemFromFlow());
    S.mount();
    return itemFlow;
  }

  function getDonorItems(q, returnAll = false) {
    const lq = String(q || "")
      .trim()
      .toLowerCase();
    const out = [];
    for (const [k, it] of visibleEntries()) {
      if (k === selectedKey || (it.kind !== "held" && it.kind !== "passive") || it.composition?.length === 0) {
        continue;
      }
      if (lq && !it.name.toLowerCase().includes(lq) && !k.toLowerCase().includes(lq)) {
        continue;
      }
      out.push({
        key: `custom:${k}`,
        name: it.name,
        spriteHtml: itemSpriteHtml(it, 1),
        rules: it.composition.map(c => ({ label: ruleCardTitle(c), moment: "Custom item", comp: c })),
      });
    }
    const battleCatalogItems = (itemCatalog || []).filter(
      e => e?.blueprint?.composition && e.blueprint.composition.length > 0,
    );
    for (const entry of battleCatalogItems) {
      const hay =
        `${entry.name} ${entry.description || ""} ${entry.category || ""} ${(entry.tags || []).join(" ")}`.toLowerCase();
      const compRules = entry.blueprint.composition.map(c => ({
        label: ruleCardTitle(c),
        moment: entry.category || "Item",
        comp: c,
      }));
      if (lq && !hay.includes(lq) && !compRules.some(r => r.label.toLowerCase().includes(lq))) {
        continue;
      }
      out.push({
        key: `catalog:${entry.id}`,
        name: entry.name,
        spriteHtml: itemSpriteHtml({ icon: entry.icon, tier: entry.tier || "ULTRA", iconTint: entry.iconTint }, 1),
        rules: compRules,
      });
    }
    return returnAll ? out : out.slice(0, lq ? 16 : 8);
  }

  function openItemInFlow(key, cur) {
    const fl = ensureItemFlow();
    if (!fl) {
      return null;
    }
    const { S } = fl;
    let vid = fl.keyToId.get(key);
    if (!vid || !S.has(vid)) {
      vid = fl.nextId();
      fl.keyToId.set(key, vid);
      fl.idToKey.set(vid, key);
      const bp = cur.studioBlueprint
        ? {
            ...clone(cur.studioBlueprint),
            id: vid,
            name: cur.name || "New Held Item",
            description: cur.description || "",
          }
        : {
            id: vid,
            name: cur.name || "New Held Item",
            description: cur.description || "",
            rules: [],
            composition: Array.isArray(cur.composition) ? clone(cur.composition) : [],
          };
      const ab = S.fromBlueprint(bp);
      ab.isNew = true;
      S.remember(ab);
    }
    if (S.state.cur !== vid || S.state.view !== "ability") {
      syncingFromFlow = true;
      try {
        S.openAbility(vid);
      } finally {
        syncingFromFlow = false;
      }
    }
    return fl;
  }

  function syncItemFromFlow() {
    if (syncingFromFlow || !itemFlow || !selectedKey) {
      return;
    }
    const cur = state[selectedKey];
    if (!cur || (cur.kind !== "held" && cur.kind !== "passive")) {
      return;
    }
    const vid = itemFlow.keyToId.get(selectedKey);
    if (!vid || !itemFlow.S.has(vid)) {
      return;
    }
    const ab = itemFlow.S.get(vid);
    if (!ab) {
      return;
    }
    try {
      const { entry } = itemFlow.S.toBlueprint(ab, vid);
      const nextComp = Array.isArray(entry?.composition) ? clone(entry.composition) : [];
      const nextBp = entry ? clone(entry) : null;
      let metaChanged = false;
      const aiName = String(ab.name || "").trim();
      const aiDesc = String(ab.desc || "").trim();
      if (aiName && aiName !== "New Held Item" && (!cur.name || cur.name === "New Held Item")) {
        cur.name = aiName.slice(0, 40);
        const inp = document.querySelector('.is-v9 [data-is-field="name"]');
        if (inp) {
          inp.value = cur.name;
        }
        metaChanged = true;
      }
      if (aiDesc && !cur.description) {
        cur.description = aiDesc.slice(0, 220);
        const ta = document.querySelector('.is-v9 [data-is-field="description"]');
        if (ta) {
          ta.value = cur.description;
        }
        const cnt = document.querySelector(".is-v9 .is-parchment-plaque .is-pl-head .num");
        if (cnt) {
          cnt.textContent = `${cur.description.length}/220`;
        }
        metaChanged = true;
      }
      const changed = metaChanged || !eq(cur.composition, nextComp) || !eq(cur.studioBlueprint || null, nextBp);
      if (changed) {
        cur.composition = nextComp;
        cur.studioBlueprint = nextBp;
        callbacks.onChange?.();
      }
    } catch {
      // ignore transient invalid states while user is dragging/editing
    }
  }

  function resetItemFlowForKey(key) {
    if (!itemFlow) {
      return;
    }
    itemFlow.keyToId.delete(key);
  }

  function itemAiUrl() {
    if (!aiEndpoint) {
      return "";
    }
    if (aiEndpoint.endsWith("/generate-item")) {
      return aiEndpoint;
    }
    if (aiEndpoint.endsWith("/generate")) {
      return `${aiEndpoint.slice(0, -"/generate".length)}/generate-item`;
    }
    return `${aiEndpoint.replace(/\/+$/, "")}/generate-item`;
  }

  async function requestAiItem(promptOverride) {
    const cur = selectedKey ? state[selectedKey] : null;
    if (!cur || aiState.busy) {
      return null;
    }
    const prompt = String(promptOverride ?? aiState.prompt ?? "").trim();
    if (prompt.length < 3) {
      aiState.error = "Describe the item you want in at least 3 characters.";
      callbacks.render?.();
      return null;
    }
    const url = itemAiUrl();
    if (!url) {
      aiState.error = "AI Item Composer endpoint is not configured.";
      callbacks.render?.();
      return null;
    }
    aiState = { prompt, busy: true, status: "Sending request to AI Item Composer…", error: "", explanation: "" };
    callbacks.render?.();
    try {
      const iconsObj = window.erGetItemIcons?.()?.items || {};
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          kindHint: cur.kind,
          currentItem: cur,
          availableIcons: Object.keys(iconsObj)
            .map(k => k.toLowerCase())
            .slice(0, 120),
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.error || `AI request failed (${resp.status})`);
      }
      const reader = resp.body?.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let finalResult = null;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() || "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) {
              continue;
            }
            const ev = JSON.parse(trimmed);
            if (ev.type === "status" && ev.message) {
              aiState.status = ev.message;
              const statusEl = document.querySelector(".is-v9 .is-ai-status-txt");
              if (statusEl) {
                statusEl.textContent = ev.message;
              }
            } else if (ev.type === "error") {
              throw new Error(ev.message || "AI item generation failed");
            } else if (ev.type === "result") {
              finalResult = ev;
            }
          }
        }
      } else {
        finalResult = await resp.json();
      }
      if (!finalResult?.item) {
        throw new Error("AI Item Composer returned no item blueprint.");
      }
      const applied = normalizeItem({ ...finalResult.item, id: selectedKey }, selectedKey);
      applied.customIconDataUrl = cur.customIconDataUrl || "";
      applied.customIconUrl = cur.customIconUrl || "";
      state[selectedKey] = applied;
      resetItemFlowForKey(selectedKey);
      selectedRuleIdx = 0;
      selectedChoiceIdx = 0;
      aiState = {
        prompt,
        busy: false,
        status: "",
        error: "",
        explanation: finalResult.explanation || "Item blueprint generated and validated.",
      };
      notify();
      return finalResult;
    } catch (err) {
      aiState = {
        ...aiState,
        busy: false,
        status: "",
        error: err?.message || String(err),
      };
      callbacks.render?.();
      return null;
    }
  }

  function renderAiItemBar(cur) {
    const placeholder =
      cur.kind === "consumable"
        ? 'Describe any consumable or picker item (e.g. "4-choice Shrine Elixir: Full Restore, Max PP, Gold Bottle Cap, or 5-wave X-Attack + Dire Hit")…'
        : cur.kind === "passive"
          ? 'Describe any run-wide charm or party aura relic (e.g. "Golden Sun Relic: +1 Shiny Charm, +40% prize money, +1 shop slot, and all party Fire moves deal 1.2x damage")…'
          : 'Describe any held battle item (e.g. "Storm Balloon: immune to Ground moves, pops when hit to raise Speed by +2, additive stack scaling")…';
    return `<div class="is-ai-bar">
      <div class="is-ai-row">
        <span class="is-ai-badge">AI Item Composer</span>
        <input type="text" class="is-ai-in" data-is-aiprompt value="${esc(aiState.prompt)}" placeholder="${esc(placeholder)}"${aiState.busy ? " disabled" : ""} />
        <button type="button" class="is-ai-btn" data-is-act="ai-generate"${aiState.busy ? " disabled" : ""}>${aiState.busy ? "Building…" : "Build with AI"}</button>
      </div>
      ${aiState.busy ? `<div class="is-ai-msg is-ai-status-txt">${esc(aiState.status || "Building item…")}</div>` : ""}
      ${aiState.error ? `<div class="is-ai-msg is-ai-err">${esc(aiState.error)}</div>` : ""}
      ${!aiState.busy && !aiState.error && aiState.explanation ? `<div class="is-ai-msg">✓ ${esc(aiState.explanation)}</div>` : ""}
    </div>`;
  }

  function renderV2ItemEffectCard(ref, idx, defs, scopePrefix, extraAttrs = "", canRemove = true) {
    const list = defs || [];
    const curDef = list.find(d => d.id === ref?.block) || list[0];
    const params = { ...defaultParamsFor(curDef), ...(ref?.params || {}) };
    const byCat = new Map();
    for (const d of list) {
      const cat = d.category || "Effects";
      if (!byCat.has(cat)) {
        byCat.set(cat, []);
      }
      byCat.get(cat).push(d);
    }
    const selectHtml = `<select class="is-v2-eff-sel" ${scopePrefix}="${idx}" ${extraAttrs} data-v2field="block">${[
      ...byCat.entries(),
    ]
      .map(
        ([cat, items]) =>
          `<optgroup label="${esc(cat)}">${items
            .map(d => {
              const txt =
                d.id === curDef?.id
                  ? formatItemEffectSummary({ block: d.id, params }, list)
                  : formatItemEffectSummary({ block: d.id, params: defaultParamsFor(d) }, list);
              return `<option value="${esc(d.id)}"${d.id === curDef?.id ? " selected" : ""}>${esc(txt)}</option>`;
            })
            .join("")}</optgroup>`,
      )
      .join("")}</select>`;
    const paramControls = (curDef?.params || [])
      .map(p => {
        const val = params[p.id] ?? p.default ?? "";
        const attrs = `${scopePrefix}="${idx}" ${extraAttrs} data-v2param="${esc(p.id)}"`;
        if (p.control === "select" && Array.isArray(p.options)) {
          return `<label class="is-v2-pfield"><span>${esc(p.label)}</span><select ${attrs}>${p.options
            .map(
              o =>
                `<option value="${esc(o)}"${String(o) === String(val) ? " selected" : ""}>${esc(p.optionLabels?.[o] || o)}</option>`,
            )
            .join("")}</select></label>`;
        }
        if (p.control === "boolean") {
          const chk = val === true || val === "true";
          return `<label class="is-v2-pchk"><input type="checkbox" ${attrs}${chk ? " checked" : ""} /><span>${esc(p.label)}</span></label>`;
        }
        if (p.control === "number" || p.control === "slider") {
          return `<label class="is-v2-pfield"><span>${esc(p.label)}</span><input type="number" ${attrs} value="${esc(val)}"${p.min == null ? "" : ` min="${p.min}"`}${p.max == null ? "" : ` max="${p.max}"`} step="${p.step ?? 1}" /></label>`;
        }
        return `<label class="is-v2-pfield"><span>${esc(p.label)}</span><input type="text" ${attrs} value="${esc(val)}" /></label>`;
      })
      .join("");
    const rmAction = extraAttrs.includes("data-copt")
      ? `data-is-act="rm-copt-eff" data-ei="${idx}" ${extraAttrs}`
      : scopePrefix === "data-is-peff"
        ? `data-is-act="rm-peff" data-ei="${idx}"`
        : `data-is-act="rm-ceff" data-ei="${idx}"`;
    return `<div class="is-v2-eff-card">
      <div class="is-v2-eff-head">
        ${selectHtml}
        ${canRemove ? `<button type="button" class="is-rc-x" ${rmAction} title="Remove effect">×</button>` : ""}
      </div>
      ${paramControls ? `<div class="is-v2-eff-params">${paramControls}</div>` : ""}
      ${curDef?.summary ? `<div class="is-v2-eff-sum">${esc(curDef.summary)}</div>` : ""}
    </div>`;
  }

  const CHARGE_RESET_SCOPES = [
    ["never", "Reset: Never (persists across waves & saves)"],
    ["battle", "Reset: Start of each battle"],
    ["wave", "Reset: After each wave"],
    ["switch", "Reset: When holder switches out"],
  ];

  function renderChargePoolPanel(cur) {
    const ch = cur.charges || null;
    const enabled = Boolean(ch && ch.maxCharges >= 1);
    const pill = enabled
      ? `<span class="is-charge-pill">âš¡ ${ch.startCharges ?? ch.maxCharges}/${ch.maxCharges} charges${ch.rechargeWaves > 0 ? ` Â· refills /${ch.rechargeWaves}w` : ""}${ch.drainOnSteal ? " Â· drains on steal" : ""}</span>`
      : '<span class="is-charge-hint">Enable for Ward Stones, recharging shields, or conditional charge-buildup items</span>';
    return `<div class="is-charge-panel${enabled ? " on" : ""}">
      <div class="is-charge-head">
        <label class="is-jtoggle${enabled ? " on" : ""}" data-tip-title="Persistent Charge Pool" data-tip="Gives this item a persistent charge counter (green/red icon badge, save persistence, wave recharge, and binding for charge.compare / effect.gain-charge / effect.spend-charge / effect.negate-with-charge).">
          <span>Use Charges</span>
          <span class="is-sw${enabled ? " on" : ""}"><input type="checkbox" data-is-charge="enabled"${enabled ? " checked" : ""} /><i></i></span>
        </label>
        ${pill}
      </div>
      ${
        enabled
          ? `<div class="is-charge-row">
              <label class="is-num-box"><span>Max Charges</span><input type="number" min="1" max="99" value="${esc(ch.maxCharges)}" data-is-charge="maxCharges" /></label>
              <label class="is-num-box"><span>Start Charges</span><input type="number" min="0" max="${esc(ch.maxCharges)}" value="${esc(ch.startCharges ?? ch.maxCharges)}" data-is-charge="startCharges" /></label>
              <label class="is-num-box"><span>Recharge Waves</span><input type="number" min="0" max="999" value="${esc(ch.rechargeWaves ?? 0)}" data-is-charge="rechargeWaves" title="Won waves to recharge (0 = event-only)" /></label>
              <label class="is-num-box"><span>Recharge Amt</span><input type="number" min="0" max="${esc(ch.maxCharges)}" value="${esc(ch.rechargeAmount ?? 0)}" data-is-charge="rechargeAmount" title="0 = full refill to maxCharges" /></label>
              <select class="is-mini-sel" data-is-charge="resetScope">${CHARGE_RESET_SCOPES.map(([v, l]) => `<option value="${v}"${(ch.resetScope || "never") === v ? " selected" : ""}>${l}</option>`).join("")}</select>
              ${
                cur.kind === "held"
                  ? `<label class="is-jtoggle${ch.drainOnSteal ? " on" : ""}" data-tip-title="Drain When Stolen" data-tip="When ON, stealing this item onto a player PokÃ©mon arrives at 0 charges (Ward Stone behavior)."><span>Drain on Steal</span><span class="is-sw${ch.drainOnSteal ? " on" : ""}"><input type="checkbox" data-is-charge="drainOnSteal"${ch.drainOnSteal ? " checked" : ""} /><i></i></span></label>`
                  : ""
              }
            </div>`
          : ""
      }
    </div>`;
  }

  function renderHeldWorkspace(cur) {
    const odds = approxTierProbability(cur);
    const spText = (cur.speciesFilter?.species || []).join(", ");
    const tyText = (cur.speciesFilter?.types || []).join(", ");

    return `<div class="is-top-strip">
      <div class="is-parchment-plaque">
        <div class="is-pl-head"><span>WHAT PLAYERS READ</span><span class="num">${(cur.description || "").length}/220</span></div>
        <textarea rows="2" maxlength="220" data-is-field="description" placeholder="Write the in-game shop & summary description…">${esc(cur.description)}</textarea>
        <div class="is-budget"><i style="width:${Math.min(100, Math.round(((cur.description || "").length / 220) * 100))}%"></i></div>
      </div>
      <div class="is-pool-plaque">
        <span class="is-legend-pill">Shop Pool &amp; Held Behavior</span>
        <div class="is-pool-row">
          <div class="is-pool-grp">
            <span class="is-mini-lbl">Pokéball Tier</span>
            <div class="is-tier-seg">${TIERS.map(
              t =>
                `<button type="button" class="is-tbtn${cur.tier === t ? " on" : ""}" data-is-tier="${t}" data-tip="Roll in the ${TIER_LABEL[t]} reward tier."><img src="./assets/ui/${TIER_BALL[t]}" alt="" width="14" height="14" />${TIER_LABEL[t]}</button>`,
            ).join("")}</div>
          </div>
          <label class="is-num-box" data-tip-title="Drop Weight & Roll Odds" data-tip="Relative weight in the ${TIER_LABEL[cur.tier]} reward pool (0 = never rolls). Live approximate roll chance: ${odds.label}.">
            <span>Drop Weight</span>
            <div class="is-wt-pair">
              <input type="number" min="0" max="1000" value="${esc(cur.weight)}" data-is-field="weight" />
              <span class="is-prob-pill num">${esc(odds.label)}</span>
            </div>
          </label>
          <label class="is-num-box" data-tip-title="Max Stack" data-tip="Maximum copies of this item one Pokémon can hold at the same time (1–99)."><span>Max Stack</span><input type="number" min="1" max="99" value="${esc(cur.maxStack)}" data-is-field="maxStack" /></label>
        </div>
        <div class="is-behavior-row">
          <label class="is-jtoggle${cur.consumable ? " on" : ""}" data-tip-title="Consumable · Pops on trigger" data-tip="Destroyed after its battle effect triggers once (like Red Card, Eject Button, or Focus Sash)."><span>Consumable · Pops on trigger</span><span class="is-sw${cur.consumable ? " on" : ""}"><input type="checkbox" data-is-field="consumable"${cur.consumable ? " checked" : ""} /><i></i></span></label>
          <label class="is-jtoggle${cur.transferable ? " on" : ""}" data-tip-title="Transferable" data-tip="When ON, players can move this item between party Pokémon on the Transfer screen between waves. Turn OFF to lock it to the Pokémon that received it."><span>Transferable</span><span class="is-sw${cur.transferable ? " on" : ""}"><input type="checkbox" data-is-field="transferable"${cur.transferable ? " checked" : ""} /><i></i></span></label>
          <select class="is-mini-sel" data-is-field="stackMode" data-tip-title="Stack Scaling" data-tip="How multiple copies scale numeric effects: None (only 1 copy applies), Additive (+100% per extra copy), or Multiplicative (compounds per copy).">${STACK_MODES.map(([v, l]) => `<option value="${v}"${cur.stackMode === v ? " selected" : ""}>${l}</option>`).join("")}</select>
          <label class="is-jtoggle${cur.speciesFilter?.notFullyEvolved ? " on" : ""}" data-tip-title="NFE Only" data-tip="Restricts this item so its battle effect only activates on Not-Fully-Evolved Pokémon (like Eviolite)."><span>NFE Only</span><span class="is-sw${cur.speciesFilter?.notFullyEvolved ? " on" : ""}"><input type="checkbox" data-is-sfilter="notFullyEvolved"${cur.speciesFilter?.notFullyEvolved ? " checked" : ""} /><i></i></span></label>
        </div>
        <div class="is-species-row">
          <input type="text" class="is-species-in" data-is-sfilter="species" value="${esc(spText)}" placeholder="Species filter (optional, e.g. Pikachu, Raichu)" />
          <input type="text" class="is-species-in" data-is-sfilter="types" value="${esc(tyText)}" placeholder="Type filter (optional, e.g. FIRE, DRAGON)" />
        </div>
        ${renderChargePoolPanel(cur)}
      </div>
    </div>
    <div class="is-embedded-wrap">
      <span class="is-legend-pill">Battle Effect Board &amp; Drag-and-Drop Library (77 Decomposed Items + All Abilities)</span>
      <div id="is-embedded-flow-host" class="is-embedded-flow-host"></div>
    </div>`;
  }

  function renderPassiveWorkspace(cur, errs) {
    const odds = approxTierProbability(cur);
    const defs = passiveEffectDefs();
    const passives = cur.passiveEffects || [];

    return `<div class="is-top-strip">
      <div class="is-parchment-plaque">
        <div class="is-pl-head"><span>WHAT PLAYERS READ</span><span class="num">${(cur.description || "").length}/220</span></div>
        <textarea rows="2" maxlength="220" data-is-field="description" placeholder="Write the in-game shop & summary description…">${esc(cur.description)}</textarea>
        <div class="is-budget"><i style="width:${Math.min(100, Math.round(((cur.description || "").length / 220) * 100))}%"></i></div>
      </div>
      <div class="is-pool-plaque">
        <span class="is-legend-pill">Shop Pool &amp; Passive Relic Settings</span>
        <div class="is-pool-row">
          <div class="is-pool-grp">
            <span class="is-mini-lbl">Pokéball Tier</span>
            <div class="is-tier-seg">${TIERS.map(
              t =>
                `<button type="button" class="is-tbtn${cur.tier === t ? " on" : ""}" data-is-tier="${t}"><img src="./assets/ui/${TIER_BALL[t]}" alt="" width="14" height="14" />${TIER_LABEL[t]}</button>`,
            ).join("")}</div>
          </div>
          <label class="is-num-box">
            <span>Drop Weight</span>
            <div class="is-wt-pair">
              <input type="number" min="0" max="1000" value="${esc(cur.weight)}" data-is-field="weight" />
              <span class="is-prob-pill num">${esc(odds.label)}</span>
            </div>
          </label>
          <label class="is-num-box"><span>Max Stack</span><input type="number" min="1" max="99" value="${esc(cur.maxStack)}" data-is-field="maxStack" /></label>
          <select class="is-mini-sel" data-is-field="stackMode">${STACK_MODES.map(([v, l]) => `<option value="${v}"${cur.stackMode === v ? " selected" : ""}>${l}</option>`).join("")}</select>
          <button type="button" class="is-tint-btn" data-is-act="open-icon-modal">Icon &amp; Recolor</button>
        </div>
        ${renderChargePoolPanel(cur)}
      </div>
    </div>
    <div class="is-body-grid">
      <div class="is-passive-panel">
        <span class="is-legend-pill">Run-Wide Passive Effects (Permanent Charms, Shop Perks &amp; Mechanic Unlocks)</span>
        <div class="is-v2-eff-list">
          ${
            passives.length > 0
              ? passives.map((ref, idx) => renderV2ItemEffectCard(ref, idx, defs, "data-is-peff")).join("")
              : '<div class="is-auto-list-note">No run-wide passive effects yet — click <b>+ Add Passive Effect</b> below or add a Party-Wide Battle Aura rule underneath.</div>'
          }
        </div>
        <button type="button" class="is-add-choice" data-is-act="add-peff">+ Add Passive Effect</button>
      </div>
      <aside class="is-inspector">
        <span class="is-legend-pill">Live Shop Relic Preview</span>
        ${renderShopCard(cur)}
        ${passives.map(ref => `<div class="is-chain-pill is-ok">✓ ${esc(formatItemEffectSummary(ref, defs))}</div>`).join("")}
        ${(cur.composition || []).length > 0 ? `<div class="is-chain-pill is-target">★ Party Battle Aura (${cur.composition.length} rule${cur.composition.length === 1 ? "" : "s"})</div>` : ""}
        ${
          errs.length === 0
            ? '<div class="is-chk is-ok">✓ Validated — ready to save to beta.</div>'
            : errs.map(e => `<div class="is-chk is-err">! ${esc(e)}</div>`).join("")
        }
      </aside>
    </div>
    <div class="is-embedded-wrap">
      <span class="is-legend-pill">Optional Party-Wide Battle Aura (Applied Automatically to Every Player Pokémon in Battle)</span>
      <div id="is-embedded-flow-host" class="is-embedded-flow-host"></div>
    </div>`;
  }

  function renderConsumableWorkspace(cur, errs) {
    const ui = cur.ui || {};
    const listPicker = ui.listPicker || "none";
    const lpMeta = LIST_PICKERS.find(x => x[0] === listPicker) || LIST_PICKERS[0];
    const [, lpLabel, outVar, sampleRows] = lpMeta;
    const customOpts = ui.customOptions || [];
    if (selectedChoiceIdx >= customOpts.length) {
      selectedChoiceIdx = Math.max(0, customOpts.length - 1);
    }

    const consDefs = consumableEffectDefs();
    const curEffects = cur.effects || [];
    const odds = approxTierProbability(cur);

    const optSummary = opt =>
      (opt?.effects || []).map(r => formatItemEffectSummary(r, consDefs)).join(" + ") || "No effect";

    const modalPreviewRows =
      listPicker === "custom-list"
        ? customOpts.map((o, i) => ({
            label: o.label || `Option ${i + 1}`,
            badge: o.description || optSummary(o),
            idx: i,
          }))
        : sampleRows.map((s, i) => ({ label: s, badge: outVar || "", idx: i }));

    const activeOpt = listPicker === "custom-list" ? customOpts[selectedChoiceIdx] : null;
    const step3Summary =
      listPicker === "custom-list"
        ? activeOpt
          ? `Apply “${activeOpt.label}”: ${optSummary(activeOpt)}`
          : "Apply Chosen Effect"
        : curEffects.map(r => formatItemEffectSummary(r, consDefs)).join(" + ") || "No effect";

    return `<div class="is-top-strip is-strip-picker">
      <div class="is-parchment-plaque">
        <div class="is-pl-head"><span>WHAT PLAYERS READ</span><span class="num">${(cur.description || "").length}/220</span></div>
        <textarea rows="2" maxlength="220" data-is-field="description" placeholder="Write the in-game shop description…">${esc(cur.description)}</textarea>
        <div class="is-budget"><i style="width:${Math.min(100, Math.round(((cur.description || "").length / 220) * 100))}%"></i></div>
      </div>
      <div class="is-pool-plaque">
        <span class="is-legend-pill">Shop Pool &amp; Icon</span>
        <div class="is-pool-row">
          <div class="is-tier-seg">${TIERS.map(
            t =>
              `<button type="button" class="is-tbtn${cur.tier === t ? " on" : ""}" data-is-tier="${t}"><img src="./assets/ui/${TIER_BALL[t]}" alt="" width="14" height="14" />${TIER_LABEL[t]}</button>`,
          ).join("")}</div>
          <label class="is-num-box" data-tip-title="Drop Weight & Roll Odds" data-tip="Approximate roll probability in the ${TIER_LABEL[cur.tier]} reward pool: ${odds.label}.">
            <span>Weight</span>
            <div class="is-wt-pair">
              <input type="number" min="0" max="1000" value="${esc(cur.weight)}" data-is-field="weight" />
              <span class="is-prob-pill num">${esc(odds.label)}</span>
            </div>
          </label>
          <label class="is-num-box"><span>Max Stack</span><input type="number" min="1" max="99" value="${esc(cur.maxStack)}" data-is-field="maxStack" /></label>
          <button type="button" class="is-tint-btn" data-is-act="open-icon-modal">Icon &amp; Recolor</button>
        </div>
      </div>
    </div>
    <div class="is-body-grid">
      <div class="is-flow-canvas">
        <section class="is-fstep">
          <header class="is-fs-head">STEP 1 · TARGET PICKER</header>
          <label class="is-sw-row" data-tip-title="Party Pokémon Picker" data-tip="When ON, players first pick a party Pokémon (selectedMon) before Step 2 opens."><span>Party Pokémon Picker</span><span class="is-sw${ui.partyPicker === false ? "" : " on"}"><input type="checkbox" data-is-ui="partyPicker"${ui.partyPicker === false ? "" : " checked"} /><i></i></span></label>
          ${
            ui.partyPicker === false
              ? '<div class="is-out-pipe"><span>Runs immediately</span><code>playerRun / party</code></div>'
              : `<div class="is-fs-sub">Quick Filter</div>
                 <div class="is-qchips">${PARTY_FILTERS.map(
                   ([v, l]) =>
                     `<button type="button" class="is-qchip${(ui.partyFilter || "any") === v ? " on" : ""}" data-is-pfilter="${v}">${esc(l)}</button>`,
                 ).join("")}</div>
                 <div class="is-out-pipe"><span>Outputs</span><code>selectedMon</code></div>`
          }
        </section>
        <div class="is-farrow" aria-hidden="true">→</div>
        <section class="is-fstep is-fstep-mid">
          <header class="is-fs-head">STEP 2 · LIST PICKER MODAL</header>
          <div class="is-qchips">${LIST_PICKERS.map(
            ([v, l]) =>
              `<button type="button" class="is-qchip${listPicker === v ? " on" : ""}" data-is-lpicker="${v}">${esc(l)}</button>`,
          ).join("")}</div>
          ${
            listPicker === "none"
              ? ""
              : `<label class="is-iparam"><span>Modal Header</span><input type="text" value="${esc(ui.listTitle || "")}" placeholder="e.g. Choose a Move to Upgrade" data-is-ui="listTitle" /></label>
                 <div class="is-out-pipe"><span>Binds selection to</span><code>${esc(outVar)}</code></div>`
          }
          ${
            listPicker === "custom-list"
              ? `<div class="is-copt-list">${customOpts
                  .map(
                    (
                      opt,
                      oi,
                    ) => `<div class="is-copt-item${oi === selectedChoiceIdx ? " sel" : ""}" data-is-sel-copt="${oi}">
                      <div class="is-copt-top">
                        <span class="is-copt-chk">✓</span>
                        <span class="is-copt-n">${oi + 1}.</span>
                        <input type="text" class="is-copt-in" value="${esc(opt.label)}" placeholder="Option label" data-is-copt="${oi}" data-cfield="label" />
                        <input type="text" class="is-copt-sub" value="${esc(opt.description || "")}" placeholder="Badge" data-is-copt="${oi}" data-cfield="description" />
                        <button type="button" class="is-rc-x" data-is-act="rm-copt" data-oi="${oi}" title="Remove choice">×</button>
                      </div>
                      <div class="is-v2-eff-list">
                        ${(opt.effects || [])
                          .map((ef, ei) =>
                            renderV2ItemEffectCard(
                              ef,
                              ei,
                              consDefs,
                              "data-is-copteff",
                              `data-copt="${oi}"`,
                              (opt.effects || []).length > 1,
                            ),
                          )
                          .join("")}
                      </div>
                      <button type="button" class="is-add-choice" data-is-act="add-copt-eff" data-oi="${oi}">+ Chain effect on option #${oi + 1}</button>
                    </div>`,
                  )
                  .join("")}
                  <button type="button" class="is-add-choice" data-is-act="add-copt">+ Add choice</button>
                </div>`
              : listPicker === "none"
                ? ""
                : `<div class="is-auto-list-note">Reads <b>${esc(lpLabel)}</b> from <code>selectedMon</code> and binds <code>${esc(outVar)}</code> into Step 3 effects below.</div>`
          }
        </section>
        <div class="is-farrow" aria-hidden="true">→</div>
        <section class="is-fstep">
          <header class="is-fs-head">STEP 3 · PARAMETERIZED EFFECTS (${consDefs.length} BLOCKS)</header>
          <div class="is-chain-box">
            <div class="is-chain-pill is-ok">✓ ${esc(step3Summary)}</div>
            <div class="is-v2-eff-list">
              ${curEffects
                .map((ef, ei) =>
                  renderV2ItemEffectCard(
                    ef,
                    ei,
                    consDefs,
                    "data-is-ceff",
                    "",
                    listPicker === "custom-list" || curEffects.length > 1,
                  ),
                )
                .join("")}
            </div>
            <button type="button" class="is-add-choice" data-is-act="add-ceff">+ ${listPicker === "custom-list" ? "Add shared bonus effect (runs after any choice)" : "Add / chain consumable effect"}</button>
          </div>
          <div class="is-chain-pill is-target">Target ${ui.partyPicker === false ? "Player Run / Party" : "Selected Party Mon"}</div>
          <div class="is-chain-pill is-consume">Consume 1× ${esc(cur.name)}</div>
        </section>
      </div>
      <aside class="is-inspector">
        <span class="is-legend-pill">Live In-Game UI Preview</span>
        ${renderShopCard(cur)}
        ${
          listPicker === "none"
            ? ""
            : `<div class="is-game-modal">
                <header class="is-gm-head">${esc(ui.listTitle || `Choose ${lpLabel}`)}</header>
                <div class="is-gm-rows">${modalPreviewRows
                  .map(
                    r =>
                      `<button type="button" class="is-gm-row${r.idx === selectedChoiceIdx ? " sel" : ""}" data-is-sel-copt="${r.idx}"><span class="is-gm-arrow">${r.idx === selectedChoiceIdx ? "▸" : ""}</span><b>${esc(r.label)}</b><small>${esc(r.badge)}</small></button>`,
                  )
                  .join("")}</div>
              </div>`
        }
        ${
          errs.length === 0
            ? '<div class="is-chk is-ok">✓ Validated — ready to save to beta.</div>'
            : errs.map(e => `<div class="is-chk is-err">! ${esc(e)}</div>`).join("")
        }
      </aside>
    </div>`;
  }

  function renderHome(root) {
    const entries = visibleEntries();
    const q = listQuery.trim().toLowerCase();
    const filtered = entries.filter(
      ([k, v]) =>
        (homeFilter === "all" || v.kind === homeFilter)
        && (!q
          || v.name.toLowerCase().includes(q)
          || k.toLowerCase().includes(q)
          || (v.description || "").toLowerCase().includes(q)),
    );
    root.innerHTML = `<div class="is-v9 is-home">
      <div class="is-home-bar">
        <input type="search" class="is-home-q" placeholder="Search custom items by name or description…" value="${esc(listQuery)}" data-is-search />
        <div class="is-home-pills">
          <button type="button" class="is-qchip${homeFilter === "all" ? " on" : ""}" data-is-hfilter="all">All (${entries.length})</button>
          <button type="button" class="is-qchip${homeFilter === "held" ? " on" : ""}" data-is-hfilter="held">Held Battle Items</button>
          <button type="button" class="is-qchip${homeFilter === "consumable" ? " on" : ""}" data-is-hfilter="consumable">Consumable / Picker UI</button>
          <button type="button" class="is-qchip${homeFilter === "passive" ? " on" : ""}" data-is-hfilter="passive">Run / Party Passive</button>
        </div>
        <button type="button" class="is-save-gold" data-is-act="new-held">+ New Held Item</button>
        <button type="button" class="bf-btn is-sm" data-is-act="new-consumable">+ New Consumable</button>
        <button type="button" class="bf-btn is-sm" data-is-act="new-passive">+ New Passive</button>
      </div>
      <section class="is-idx-wrap">
        <table class="is-idx">
          <thead><tr><th>Custom Item</th><th>What players read</th><th>Kind</th><th>Tier</th><th>Drop Odds</th></tr></thead>
          <tbody>
            ${
              filtered.length > 0
                ? filtered
                    .map(([k, v]) => {
                      const odds = approxTierProbability(v);
                      const kindLbl = v.kind === "held" ? "Held" : v.kind === "passive" ? "Passive" : "Picker UI";
                      return `<tr data-is-open="${esc(k)}">
                        <td><div class="is-idx-nm">${itemSpriteHtml(v, 1.5)}<span><b>${esc(v.name)}</b><small>${esc(k)}</small></span></div></td>
                        <td><div class="is-idx-ds">${esc(v.description)}</div></td>
                        <td><span class="is-sc-kind">${kindLbl}</span></td>
                        <td><span class="is-sc-tier"><img src="./assets/ui/${TIER_BALL[v.tier]}" alt="" width="14" height="14" />${esc(TIER_LABEL[v.tier])}</span></td>
                        <td class="num">${esc(odds.label)}</td>
                      </tr>`;
                    })
                    .join("")
                : '<tr><td colspan="5" class="is-idx-empty">No custom items created yet. Click <b>+ New Held Item</b>, <b>+ New Consumable</b>, or <b>+ New Passive</b> above to craft one — it will also appear in Reward Pool automatically.</td></tr>'
            }
          </tbody>
        </table>
      </section>
    </div>`;
  }

  function renderContent(root) {
    if (view === "home" || !selectedKey || !state[selectedKey]) {
      view = "home";
      renderHome(root);
      return;
    }
    const cur = state[selectedKey];
    const errs = validateItem(selectedKey, cur);
    const dirty = !eq(cur, baseline[selectedKey] || null);

    const movesDatalist = `<datalist id="is-moves-dl">${movesList
      .slice(0, 1200)
      .map(m => `<option value="${esc(m.const || m.name || m)}">${esc(m.name || m)}</option>`)
      .join("")}</datalist>`;

    root.innerHTML = `<div class="is-v9">
      <header class="is-v9-head">
        <button type="button" class="is-crumb" data-is-act="back-home">← ITEM STUDIO</button>
        <div class="is-hero-id">
          <button type="button" class="is-pedestal" data-is-act="open-icon-modal" data-tip-title="Icon & Pixel Recolor Studio" data-tip="Click to pick from 128 sprites, swap individual pixel colors, adjust Hue/Sat/Brightness, or upload a reusable PNG/WebP icon.">${itemSpriteHtml(cur, 2)}</button>
          <input type="text" class="is-title-in" value="${esc(cur.name)}" data-is-field="name" maxlength="40" aria-label="Item name" />
          ${dirty ? '<span class="bf-dirty-dot" title="Unsaved changes"></span>' : ""}
        </div>
        <div class="is-kind-seg" role="group" aria-label="Item kind">
          <button type="button" class="${cur.kind === "held" ? "on" : ""}" data-is-kind="held">Held Battle Item</button>
          <button type="button" class="${cur.kind === "consumable" ? "on" : ""}" data-is-kind="consumable">Consumable / Picker UI</button>
          <button type="button" class="${cur.kind === "passive" ? "on" : ""}" data-is-kind="passive">Run / Party Passive</button>
        </div>
        <div class="is-head-r">
          <button type="button" class="bf-btn is-sm is-ghost" data-is-act="delete">Delete</button>
          <button type="button" class="is-save-gold" data-is-act="trigger-save">Save item</button>
        </div>
      </header>
      ${renderAiItemBar(cur)}
      ${cur.kind === "held" ? renderHeldWorkspace(cur) : cur.kind === "passive" ? renderPassiveWorkspace(cur, errs) : renderConsumableWorkspace(cur, errs)}
      ${renderIconModal(cur)}
      ${movesDatalist}
    </div>`;

    if (cur.kind === "held" || cur.kind === "passive") {
      const host = root.querySelector("#is-embedded-flow-host");
      const fl = ensureItemFlow();
      if (host && fl?.root) {
        host.appendChild(fl.root);
        openItemInFlow(selectedKey, cur);
        fl.S.render?.();
      }
    }
  }

  function handleClick(e) {
    if (e.target.closest?.(".ers.is-embedded-flow")) {
      return false;
    }
    // Never intercept native file input or color picker clicks
    if (e.target.tagName === "INPUT" && (e.target.type === "file" || e.target.type === "color")) {
      return false;
    }
    const t = e.target.closest(
      "[data-is-open],[data-is-hfilter],[data-is-act],[data-is-kind],[data-is-tier],[data-is-sel-rule],[data-is-add-eff],[data-is-itab],[data-is-pfilter],[data-is-lpicker],[data-is-sel-copt],[data-is-pick-icon],[data-is-pick-asset],[data-is-icontab],[data-is-palmode],[data-is-palcat],[data-is-copy-src]",
    );
    if (!t) {
      return false;
    }

    if (t.dataset.isOpen) {
      selectedKey = t.dataset.isOpen;
      selectedRuleIdx = 0;
      selectedChoiceIdx = 0;
      view = "editor";
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isHfilter) {
      homeFilter = t.dataset.isHfilter;
      callbacks.render?.();
      return true;
    }
    const act = t.dataset.isAct;
    if (act === "new-held" || act === "new") {
      createBlankItem("held");
      return true;
    }
    if (act === "new-consumable") {
      createBlankItem("consumable");
      return true;
    }
    if (act === "new-passive") {
      createBlankItem("passive");
      return true;
    }
    if (act === "ai-generate") {
      void requestAiItem();
      return true;
    }
    if (act === "back-home") {
      view = "home";
      iconModalOpen = false;
      callbacks.render?.();
      return true;
    }
    if (act === "trigger-save") {
      document.getElementById("save")?.click();
      return true;
    }

    const cur = selectedKey ? state[selectedKey] : null;
    if (!cur) {
      return false;
    }

    if (act === "open-icon-modal") {
      iconModalOpen = true;
      void initRecolorFromItem(cur);
      return true;
    }
    if (act === "close-icon-modal") {
      if (e.target === t || t.tagName === "BUTTON") {
        iconModalOpen = false;
        callbacks.render?.();
        return true;
      }
      return false;
    }
    if (act === "publish-er-asset") {
      const dataUrl = recolorState.previewDataUrl || cur.customIconDataUrl || "";
      if (!dataUrl || !dataUrl.startsWith("data:image/")) {
        iconUploadStatus = "Upload or recolor a PNG first.";
        callbacks.render?.();
        return true;
      }
      if (!workerUrl) {
        iconUploadStatus = "Worker URL not configured.";
        callbacks.render?.();
        return true;
      }
      const pw = (document.getElementById("password")?.value || "").trim();
      const rawKey = (cur.name || selectedKey || "custom_item")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
      const key = rawKey.startsWith("er_custom_") ? rawKey : `er_custom_${rawKey || "item"}`;
      iconUploadBusy = true;
      iconUploadStatus = "Uploading to Heraklines/er-assetsâ€¦";
      callbacks.render?.();
      fetch(`${workerUrl}/upload-item-icon`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: pw,
          key,
          label: cur.name || key,
          pngBase64: dataUrl,
          tags: [cur.kind, "item-studio"],
          license: "original",
          rightsConfirmed: true,
        }),
      })
        .then(async res => {
          const json = await res.json().catch(() => ({}));
          if (!res.ok || !json.ok) {
            throw new Error(json.error || `HTTP ${res.status}`);
          }
          cur.icon = json.key;
          cur.customIconUrl = json.path;
          cur.customIconDataUrl = "";
          mergeErAssetsIcons([json.entry]);
          if (typeof onItemIconPublished === "function") {
            onItemIconPublished(json.entry);
          }
          iconUploadStatus = `âœ“ Published ${json.path} to er-assets`;
          callbacks.onChange?.();
        })
        .catch(err => {
          iconUploadStatus = `Upload failed: ${err.message || String(err)}`;
        })
        .finally(() => {
          iconUploadBusy = false;
          callbacks.render?.();
        });
      return true;
    }
    if (act === "trigger-upload") {
      document.getElementById("is-upload-file")?.click();
      return true;
    }
    if (act === "reset-recolor") {
      recolorState.swaps = {};
      recolorState.hue = 0;
      recolorState.sat = 100;
      recolorState.bright = 100;
      renderRecolorCanvas();
      callbacks.render?.();
      return true;
    }
    if (act === "apply-recolor") {
      const hasEdits =
        Object.values(recolorState.swaps).some(Boolean)
        || recolorState.hue !== 0
        || recolorState.sat !== 100
        || recolorState.bright !== 100;
      if (hasEdits && recolorState.previewDataUrl) {
        cur.customIconDataUrl = recolorState.previewDataUrl;
        cur.iconTint = "";
        saveSharedAsset(`${cur.name || cur.icon} (Recolored)`, recolorState.previewDataUrl);
      }
      iconModalOpen = false;
      notify();
      return true;
    }
    if (t.dataset.isIcontab) {
      iconTab = t.dataset.isIcontab;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isPickIcon) {
      cur.icon = t.dataset.isPickIcon;
      cur.customIconDataUrl = "";
      cur.customIconUrl = "";
      cur.iconTint = "";
      callbacks.onChange?.();
      void initRecolorFromItem(cur);
      return true;
    }
    if (t.dataset.isPickAsset) {
      const asset = sharedAssets.find(a => a.id === t.dataset.isPickAsset);
      if (asset) {
        if (asset.customIconUrl) {
          cur.customIconUrl = asset.customIconUrl;
          cur.icon = asset.key || cur.icon;
          cur.customIconDataUrl = "";
        } else {
          cur.customIconDataUrl = asset.dataUrl;
          cur.customIconUrl = "";
        }
        cur.iconTint = "";
        callbacks.onChange?.();
        void initRecolorFromItem(cur);
      }
      return true;
    }
    if (t.dataset.isPalmode) {
      _palMode = t.dataset.isPalmode;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isPalcat) {
      _palCat = t.dataset.isPalcat;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isCopySrc) {
      const srcId = t.dataset.isCopySrc;
      const rIdx = Number(t.dataset.copyIdx || 0);
      const sources = searchCopyableSources(copyQuery);
      const found = sources.find(s => s.id === srcId);
      const picked = found?.rules?.[rIdx];
      if (picked) {
        const v2Rule = convertDecomposedRuleToV2(picked.raw, found.name);
        cur.composition = cur.composition || [];
        cur.composition.push(v2Rule);
        selectedRuleIdx = cur.composition.length - 1;
        notify();
      }
      return true;
    }
    if (t.dataset.isKind) {
      state[selectedKey] = normalizeItem({ ...cur, kind: t.dataset.isKind }, selectedKey);
      resetItemFlowForKey(selectedKey);
      selectedRuleIdx = 0;
      selectedChoiceIdx = 0;
      notify();
      return true;
    }
    if (t.dataset.isTier) {
      cur.tier = t.dataset.isTier;
      notify();
      return true;
    }
    if (t.dataset.isSelRule !== undefined) {
      selectedRuleIdx = Number(t.dataset.isSelRule);
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isAddEff) {
      const effDef = effectOptions().find(x => x.id === t.dataset.isAddEff);
      cur.composition = cur.composition || [];
      cur.composition.push({
        key: `rule-${cur.composition.length + 1}`,
        when: { block: defaultWhenForEffect(effDef) },
        if: [],
        do: [{ block: t.dataset.isAddEff, params: defaultParamsFor(effDef) }],
        chance: 100,
      });
      selectedRuleIdx = cur.composition.length - 1;
      notify();
      return true;
    }
    if (t.dataset.isPfilter) {
      cur.ui = cur.ui || {};
      cur.ui.partyFilter = t.dataset.isPfilter;
      notify();
      return true;
    }
    if (t.dataset.isLpicker) {
      cur.ui = cur.ui || {};
      const nextPicker = t.dataset.isLpicker;
      cur.ui.listPicker = nextPicker;
      if (nextPicker === "custom-list" && (cur.ui.customOptions?.length ?? 0) === 0) {
        cur.ui.customOptions = [
          {
            id: "opt-1",
            label: "Option 1",
            description: "Heal 50% HP",
            effects: [defaultItemEffectRef("consumable", "none")],
          },
        ];
      }
      if (nextPicker !== "custom-list" && (cur.effects?.length ?? 0) === 0) {
        cur.effects = [defaultItemEffectRef("consumable", nextPicker)];
      }
      notify();
      return true;
    }
    if (t.dataset.isSelCopt !== undefined) {
      selectedChoiceIdx = Number(t.dataset.isSelCopt);
      callbacks.render?.();
      return true;
    }
    if (act === "delete") {
      if (Object.hasOwn(baseline, selectedKey)) {
        state[selectedKey] = null;
      } else {
        delete state[selectedKey];
      }
      selectedKey = visibleEntries()[0]?.[0] || null;
      view = "home";
      notify();
      return true;
    }
    if (act === "rm-rule") {
      cur.composition.splice(Number(t.dataset.ri), 1);
      selectedRuleIdx = Math.max(0, Math.min(selectedRuleIdx, cur.composition.length - 1));
      notify();
      return true;
    }
    if (act === "add-if") {
      const r = cur.composition[Number(t.dataset.ri)];
      const fc = condOptions()[0];
      if (r && fc) {
        r.if = r.if || [];
        r.if.push({ block: fc.id, params: defaultParamsFor(fc) });
        notify();
      }
      return true;
    }
    if (act === "rm-if") {
      cur.composition[Number(t.dataset.ri)]?.if?.splice(Number(t.dataset.pidx), 1);
      notify();
      return true;
    }
    if (act === "add-do") {
      const r = cur.composition[Number(t.dataset.ri)];
      if (r) {
        const def = effectOptions().find(x => x.id === "effect.stat-stage") || effectOptions()[0];
        r.do = r.do || [];
        r.do.push({ block: def.id, params: defaultParamsFor(def) });
        notify();
      }
      return true;
    }
    if (act === "rm-do") {
      cur.composition[Number(t.dataset.ri)]?.do?.splice(Number(t.dataset.pidx), 1);
      notify();
      return true;
    }
    if (act === "add-copt") {
      cur.ui.customOptions = cur.ui.customOptions || [];
      cur.ui.customOptions.push({
        id: `opt-${cur.ui.customOptions.length + 1}`,
        label: `Option ${cur.ui.customOptions.length + 1}`,
        description: "",
        effects: [defaultItemEffectRef("consumable", "none")],
      });
      selectedChoiceIdx = cur.ui.customOptions.length - 1;
      notify();
      return true;
    }
    if (act === "rm-copt") {
      cur.ui.customOptions.splice(Number(t.dataset.oi), 1);
      selectedChoiceIdx = Math.max(0, Math.min(selectedChoiceIdx, cur.ui.customOptions.length - 1));
      notify();
      return true;
    }
    if (act === "add-copt-eff") {
      const opt = cur.ui?.customOptions?.[Number(t.dataset.oi)];
      if (opt) {
        opt.effects = opt.effects || [];
        opt.effects.push(defaultItemEffectRef("consumable", "none"));
        notify();
      }
      return true;
    }
    if (act === "rm-copt-eff") {
      const opt = cur.ui?.customOptions?.[Number(t.dataset.copt)];
      if (opt?.effects) {
        opt.effects.splice(Number(t.dataset.ei), 1);
        notify();
      }
      return true;
    }
    if (act === "add-ceff") {
      cur.effects = cur.effects || [];
      cur.effects.push(defaultItemEffectRef("consumable", cur.ui?.listPicker || "none"));
      notify();
      return true;
    }
    if (act === "rm-ceff") {
      cur.effects?.splice(Number(t.dataset.ei), 1);
      notify();
      return true;
    }
    if (act === "add-peff") {
      cur.passiveEffects = cur.passiveEffects || [];
      cur.passiveEffects.push(defaultItemEffectRef("passive"));
      notify();
      return true;
    }
    if (act === "rm-peff") {
      cur.passiveEffects?.splice(Number(t.dataset.ei), 1);
      notify();
      return true;
    }
    if (act === "add-chain") {
      cur.effects = cur.effects || [];
      cur.effects.push(defaultItemEffectRef("consumable", "none"));
      notify();
      return true;
    }
    if (act === "rm-chain") {
      cur.effects?.splice(Number(t.dataset.ci), 1);
      notify();
      return true;
    }
    return false;
  }

  function handleInput(e) {
    if (e.target.closest?.(".ers.is-embedded-flow")) {
      return false;
    }
    if (isRendering) {
      return true;
    }
    const el = e.target;
    if (el.dataset.isAiprompt !== undefined) {
      aiState.prompt = el.value;
      return true;
    }
    if (el.dataset.isSearch !== undefined) {
      listQuery = el.value;
      preserveFocusAndRender();
      return true;
    }
    if (el.dataset.isPalq !== undefined) {
      _palQuery = el.value;
      preserveFocusAndRender();
      return true;
    }
    if (el.dataset.isCopyq !== undefined) {
      copyQuery = el.value;
      preserveFocusAndRender();
      return true;
    }
    if (el.dataset.isIconq !== undefined) {
      iconQuery = el.value;
      preserveFocusAndRender();
      return true;
    }
    if (el.dataset.isSwapColor) {
      recolorState.swaps[el.dataset.isSwapColor] = el.value;
      renderRecolorCanvas();
      const img = document.querySelector(".is-rc-big-spr");
      if (img && recolorState.previewDataUrl) {
        img.src = recolorState.previewDataUrl;
      }
      return true;
    }
    if (el.dataset.isHsl) {
      recolorState[el.dataset.isHsl] = Number(el.value);
      renderRecolorCanvas();
      const img = document.querySelector(".is-rc-big-spr");
      if (img && recolorState.previewDataUrl) {
        img.src = recolorState.previewDataUrl;
      }
      const b = el.closest(".is-rc-sl")?.querySelector("b");
      if (b) {
        b.textContent = el.dataset.isHsl === "hue" ? `${recolorState.hue}°` : `${recolorState[el.dataset.isHsl]}%`;
      }
      return true;
    }

    const cur = selectedKey ? state[selectedKey] : null;
    if (!cur) {
      return false;
    }

    if (el.dataset.isUploadIcon !== undefined && el.files?.[0]) {
      const file = el.files[0];
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        if (!dataUrl) {
          return;
        }
        cur.customIconDataUrl = dataUrl;
        cur.iconTint = "";
        saveSharedAsset(file.name, dataUrl);
        iconTab = "uploads";
        callbacks.onChange?.();
        void initRecolorFromItem(cur);
      };
      reader.readAsDataURL(file);
      return true;
    }
    if (el.dataset.isField) {
      const f = el.dataset.isField;
      if (el.type === "checkbox") {
        cur[f] = el.checked;
      } else if (f === "weight" || f === "maxStack" || f === "lapsingWaves") {
        cur[f] = Number(el.value);
      } else {
        cur[f] = el.value;
      }
      notify();
      return true;
    }
    if (el.dataset.isCharge) {
      const ck = el.dataset.isCharge;
      if (ck === "enabled") {
        if (el.checked) {
          cur.charges = cur.charges || {
            maxCharges: 3,
            startCharges: 3,
            rechargeWaves: 10,
            rechargeAmount: 0,
            drainOnSteal: false,
            resetScope: "never",
          };
        } else {
          cur.charges = undefined;
        }
        callbacks.onChange?.();
        callbacks.render?.();
        return;
      }
      if (!cur.charges) {
        return;
      }
      if (ck === "drainOnSteal") {
        cur.charges.drainOnSteal = el.checked;
        callbacks.onChange?.();
        callbacks.render?.();
        return;
      }
      if (ck === "resetScope") {
        cur.charges.resetScope = String(el.value || "never");
        callbacks.onChange?.();
        callbacks.render?.();
        return;
      }
      const num = Math.round(Number(el.value || 0));
      if (ck === "maxCharges") {
        cur.charges.maxCharges = Math.max(1, Math.min(99, num || 1));
        if ((cur.charges.startCharges ?? 0) > cur.charges.maxCharges) {
          cur.charges.startCharges = cur.charges.maxCharges;
        }
      } else if (ck === "startCharges") {
        cur.charges.startCharges = Math.max(0, Math.min(cur.charges.maxCharges, num));
      } else if (ck === "rechargeWaves") {
        cur.charges.rechargeWaves = Math.max(0, Math.min(999, num));
      } else if (ck === "rechargeAmount") {
        cur.charges.rechargeAmount = Math.max(0, Math.min(cur.charges.maxCharges, num));
      }
      callbacks.onChange?.();
      callbacks.render?.();
      return;
    }
    if (el.dataset.isSfilter) {
      cur.speciesFilter = cur.speciesFilter || { species: [], types: [], notFullyEvolved: false };
      const k = el.dataset.isSfilter;
      if (el.type === "checkbox") {
        cur.speciesFilter[k] = el.checked;
      } else {
        cur.speciesFilter[k] = String(el.value || "")
          .split(",")
          .map(s => (k === "types" ? s.trim().toUpperCase() : s.trim()))
          .filter(Boolean);
      }
      notify();
      return true;
    }
    if (el.dataset.isCeff !== undefined || el.dataset.isPeff !== undefined || el.dataset.isCopteff !== undefined) {
      const isPassive = el.dataset.isPeff !== undefined;
      const isCopt = el.dataset.isCopteff !== undefined;
      const idx = Number(isPassive ? el.dataset.isPeff : isCopt ? el.dataset.isCopteff : el.dataset.isCeff);
      const defs = isPassive ? passiveEffectDefs() : consumableEffectDefs();
      const targetList = isPassive
        ? (cur.passiveEffects = cur.passiveEffects || [])
        : isCopt
          ? cur.ui?.customOptions?.[Number(el.dataset.copt)]?.effects || []
          : (cur.effects = cur.effects || []);
      const ref = targetList[idx];
      if (ref) {
        if (el.dataset.v2field === "block") {
          const def = defs.find(d => d.id === el.value);
          targetList[idx] = { block: el.value, params: defaultParamsFor(def) };
        } else if (el.dataset.v2param) {
          ref.params = ref.params || {};
          ref.params[el.dataset.v2param] =
            el.type === "checkbox" ? el.checked : el.type === "number" ? Number(el.value) : el.value;
        }
        notify();
      }
      return true;
    }
    if (el.dataset.isRwhen !== undefined) {
      cur.composition[Number(el.dataset.isRwhen)].when = { block: el.value };
      notify();
      return true;
    }
    if (el.dataset.isRchance !== undefined) {
      cur.composition[Number(el.dataset.isRchance)].chance = Math.max(1, Math.min(100, Number(el.value) || 100));
      notify();
      return true;
    }
    if (el.dataset.isRdo !== undefined) {
      const def = effectOptions().find(x => x.id === el.value);
      cur.composition[Number(el.dataset.isRdo)].do[Number(el.dataset.pidx)] = {
        block: el.value,
        params: defaultParamsFor(def),
      };
      notify();
      return true;
    }
    if (el.dataset.isRif !== undefined) {
      const def = condOptions().find(x => x.id === el.value);
      cur.composition[Number(el.dataset.isRif)].if[Number(el.dataset.pidx)] = {
        block: el.value,
        params: defaultParamsFor(def),
      };
      notify();
      return true;
    }
    if (el.dataset.isRparam !== undefined) {
      const r = cur.composition[Number(el.dataset.isRparam)];
      const list = el.dataset.part === "if" ? r.if : r.do;
      const node = list[Number(el.dataset.pidx)];
      node.params = node.params || {};
      node.params[el.dataset.pid] =
        el.type === "checkbox" ? el.checked : el.type === "number" ? Number(el.value) : el.value;
      notify();
      return true;
    }
    if (el.dataset.isUi) {
      cur.ui = cur.ui || {};
      cur.ui[el.dataset.isUi] = el.type === "checkbox" ? el.checked : el.value;
      notify();
      return true;
    }
    if (el.dataset.isEff) {
      cur.effect = cur.effect || {};
      if (el.dataset.isEff === "kind") {
        const meta = INSTANT_EFFECTS.find(x => x[0] === el.value);
        cur.effect = meta?.[2] ? { kind: el.value, [meta[2]]: meta[3] } : { kind: el.value };
      } else {
        cur.effect[el.dataset.isEff] = el.type === "number" ? Number(el.value) : el.value;
      }
      notify();
      return true;
    }
    if (el.dataset.isChain !== undefined) {
      const ce = cur.chainedEffects?.[Number(el.dataset.isChain)];
      if (ce && el.dataset.cheff) {
        ce[el.dataset.cheff] = el.type === "number" ? Number(el.value) : el.value;
        notify();
      }
      return true;
    }
    if (el.dataset.isCopt !== undefined) {
      const opt = cur.ui?.customOptions?.[Number(el.dataset.isCopt)];
      if (opt) {
        if (el.dataset.cfield) {
          opt[el.dataset.cfield] = el.value;
        } else if (el.dataset.ceff) {
          opt.effect = opt.effect || {};
          opt.effect[el.dataset.ceff] = el.type === "number" ? Number(el.value) : el.value;
        }
        notify();
      }
      return true;
    }
    return false;
  }

  document.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target?.dataset?.isAiprompt !== undefined) {
      e.preventDefault();
      aiState.prompt = e.target.value;
      void requestAiItem();
    }
  });

  window.erItemStudio = {
    mergeErAssetsIcons(entries) {
      mergeErAssetsIcons(entries);
    },
    init(opts = {}) {
      vocab = opts.vocabulary || null;
      workerUrl = opts.workerUrl || workerUrl;
      onItemIconPublished = opts.onItemIconPublished || onItemIconPublished;
      if (Array.isArray(opts.erAssetsIcons)) {
        mergeErAssetsIcons(opts.erAssetsIcons);
      }
      itemVocab = opts.itemVocabulary || null;
      itemCatalog = Array.isArray(opts.itemCatalog?.items) ? opts.itemCatalog.items : [];
      aiEndpoint = String(opts.aiEndpoint || "");
      aiState = { prompt: "", busy: false, status: "", error: "", explanation: "" };
      abilityComponents = Array.isArray(opts.abilities) ? opts.abilities : [];
      abilityInstances = Array.isArray(opts.instances?.instances) ? opts.instances.instances : [];
      abilityBlocksById = new Map((opts.blocks?.blocks || []).map(b => [b.id, b]));
      movesList = Array.isArray(opts.moves) ? opts.moves : [];
      flowInitOpts = opts;
      itemFlow = null;
      callbacks = opts.callbacks || {};
      state = {};
      const src = opts.items && typeof opts.items === "object" ? opts.items : {};
      for (const [k, v] of Object.entries(src)) {
        if (v && typeof v === "object") {
          state[k] = normalizeItem(v, k);
        }
      }
      baseline = clone(state);
      selectedKey = visibleEntries()[0]?.[0] || null;
      view = "home";
      loadSharedAssets();
    },
    renderContent,
    handleClick,
    handleInput,
    buildDelta,
    getDonorItems,
    getCurrentItem: () => (selectedKey ? clone(state[selectedKey]) : null),
    generateWithAi: prompt => requestAiItem(prompt),
    dirtyCount: () => Object.keys(buildDelta().delta).length,
    listItems() {
      return visibleEntries().map(([k, v]) => ({
        key: k,
        item: v,
        base: baseline[k] || null,
        dirty: !eq(v, baseline[k] || null),
        spriteHtml: itemSpriteHtml(v, 1.25),
      }));
    },
    updatePoolField(key, field, value) {
      const cur = state[key];
      if (!cur) {
        return false;
      }
      if (field === "tier" && TIERS.includes(value)) {
        cur.tier = value;
      } else if (field === "weight") {
        cur.weight = Math.max(0, Math.min(1000, Number(value) || 0));
      } else if (field === "maxStack") {
        cur.maxStack = Math.max(1, Math.min(99, Math.round(Number(value) || 1)));
      } else {
        return false;
      }
      notify();
      return true;
    },
    openItem(key) {
      if (!state[key]) {
        return false;
      }
      selectedKey = key;
      selectedRuleIdx = 0;
      selectedChoiceIdx = 0;
      iconModalOpen = false;
      view = "editor";
      return true;
    },
    markSaved() {
      baseline = clone(state);
      callbacks.onChange?.();
      callbacks.render?.();
    },
  };
})();
