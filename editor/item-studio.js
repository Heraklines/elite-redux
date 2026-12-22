/*
 * Elite Redux — Item Studio ("Emerald Frontier Relic Forge").
 * Shell around window.erItemForge: header, AI Forge bar, settings strip + shelf, and a 3-column workbench
 * (forge palette | rule canvas / consumable pipeline / passive sections | Rule Details + Live Preview dock),
 * plus the home gallery (custom items + Reference Vault cloning) and the Icon & Recolor Atelier.
 * Saved items keep their JSON shape (composition / effects / passiveEffects / ui / charges); legacy
 * `studioBlueprint` data is carried through load and save untouched.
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
  const TIER_COLOR = {
    COMMON: "#94a3b8",
    GREAT: "#38bdf8",
    ULTRA: "#f59e0b",
    ROGUE: "#f43f5e",
    MASTER: "#c084fc",
  };
  const KINDS = ["held", "consumable", "passive"];
  const KIND_LABEL = { held: "Held", consumable: "Consumable", passive: "Passive" };
  const DEFAULT_NAMES = new Set(["New Item", "New Held Item", "New Consumable", "New Passive Relic"]);
  const STACK_MODES = [
    ["none", "No scaling", "Only one copy counts, however many the Pokémon holds."],
    ["additive", "Additive", "Each extra copy adds the full effect again."],
    ["multiplicative", "Multiplicative", "Each extra copy compounds the effect."],
  ];
  const PARTY_FILTERS = [
    ["any", "Any Pokémon"],
    ["injured", "Injured"],
    ["fainted", "Fainted"],
    ["statused", "Statused"],
    ["can-evolve", "Can evolve"],
    ["has-moves", "Has moves"],
  ];
  // [id, chip label, what the player chooses, sample rows for the in-game menu simulator]
  const LIST_PICKERS = [
    ["none", "No menu", "", []],
    ["known-moves", "Known moves", "one of the Pokémon's moves", ["Tackle", "Quick Attack", "Thunderbolt", "Protect"]],
    [
      "learnable-moves",
      "Learnable moves",
      "a move the Pokémon can learn",
      ["Close Combat", "Ice Beam", "Recover", "Swords Dance"],
    ],
    ["tm-moves", "TM moves", "a TM move", ["Earthquake", "U-turn", "Scald", "Flamethrower"]],
    ["abilities", "Abilities", "an ability", ["Intimidate", "Levitate", "Speed Boost", "Technician"]],
    ["innates", "Innates", "an innate", ["Tough Claws", "Magic Guard", "Prankster", "Adaptability"]],
    ["natures", "Natures", "a nature", ["Adamant", "Modest", "Jolly", "Timid"]],
    ["stats", "Stats", "a stat", ["HP", "Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed"]],
    ["types", "Types", "a type", ["Fire", "Water", "Grass", "Electric", "Dragon", "Fairy"]],
    ["custom-list", "Custom choices", "one of your custom options", []],
  ];
  const CHARGE_RESET_SCOPES = [
    ["never", "Never resets", ""],
    ["battle", "Start of each battle", "at the start of each battle"],
    ["wave", "After each wave", "after each wave"],
    ["biome", "Every new biome", "in every new biome"],
    ["switch", "When the holder switches out", "when the holder switches out"],
  ];
  const RESET_SCOPE_IDS = CHARGE_RESET_SCOPES.map(s => s[0]);
  const AI_STEPS = ["Analyzing request", "Selecting mechanics", "Validating engine rules", "Complete!"];
  const LAUNCH_CARDS = [
    {
      kind: "held",
      accent: "brass",
      icon: "er_life_orb",
      tier: "ROGUE",
      title: "Forge a Held Battle Item",
      text: "Battle rules that fire while a Pokémon holds it: boosts, locks, wards and reactions.",
    },
    {
      kind: "consumable",
      accent: "emerald",
      icon: "tm_case",
      tier: "GREAT",
      title: "Forge a Consumable or Shrine",
      text: "A one-use item with an optional Pokémon pick and choice menu, like potions, mints or shrines.",
    },
    {
      kind: "passive",
      accent: "amethyst",
      icon: "shiny_charm",
      tier: "MASTER",
      title: "Forge a Run or Party Relic",
      text: "Run-wide perks from the bag, plus an optional battle aura for your whole party.",
    },
  ];

  const SPRITE_CATS = [
    ["all", "All"],
    ["held", "Held & Battle"],
    ["relic", "ER Relics"],
    ["consumable", "Consumables"],
    ["berry", "Berries"],
    ["ball_evo", "Balls & Stones"],
    ["mega", "Mega & Forms"],
    ["misc", "More"],
  ];

  const ASSET_STORAGE_KEY = "er_custom_item_assets_v1";
  const ITEM_ATLAS_CORS_URL = "https://assets.pkex.uk/images/items.png";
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
  let itemVocab = null;
  let itemCatalog = [];
  let aiEndpoint = "";
  let aiState = freshAiState();
  let forgeOpts = null;
  let forge = null;
  let movesList = [];
  let callbacks = {};
  let view = "home"; // "home" | "editor"
  let selectedKey = null;
  let selectedChoiceIdx = 0;
  let homeFilter = "all"; // "all" | "held" | "consumable" | "passive"
  let listQuery = "";
  let vaultMode = "all";
  let vaultCat = "All";
  let vaultQuery = "";
  let dockTab = "preview"; // "details" | "preview"
  let lastSelectionSig = "";
  let shelfOpen = false;
  let descPopOpen = false;
  let paletteTarget = "rules"; // held "rules" · passive "passive" | "aura" · consumable "option" | "effects"
  let fxFlash = false;
  const auraForced = new Set();
  const history = new Map(); // item key -> { past, future, last }
  let toast = null; // { message, title, undo }
  let toastTimer = 0;
  let iconQuery = "";
  let iconCat = "all";
  let iconTab = "atlas"; // "atlas" | "library" | "upload" | "recolor"
  let atelierBg = "shop"; // "shop" | "battle" | "bag"
  let atelierCharge = true;
  let iconModalOpen = false;
  let isRendering = false;
  let sharedAssets = []; // [{ id, name, dataUrl, customIconUrl?, erAssets?, key?, createdAt }]
  let workerUrl = "";
  let onItemIconPublished = null;
  let iconUploadStatus = "";
  let iconUploadBusy = false;
  let wiredRoot = null;
  let pointerIsDown = false;
  let pendingRender = false;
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
      if (!e?.file) {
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

  function getGameSpritesMap() {
    const data = window.erGetItemIcons?.();
    if (data?.sprites && Object.keys(data.sprites).length > 0) {
      return data.sprites;
    }
    return data?.items || {};
  }

  function resolveIconKey(rawIcon) {
    const data = window.erGetItemIcons?.() || {};
    const sprites = data.sprites || {};
    const items = data.items || {};
    const raw = String(rawIcon || "").trim();
    if (raw) {
      if (sprites[raw]) {
        return raw;
      }
      const low = raw.toLowerCase();
      if (sprites[low]) {
        return low;
      }
      if (sprites[`er_${low}`]) {
        return `er_${low}`;
      }
      const bare = low.replace(/^er_/, "");
      const up = raw.toUpperCase();
      const itemEntry = items[raw] || items[up] || items[`ER_${up}`];
      if (itemEntry?.f && sprites[itemEntry.f]) {
        return itemEntry.f;
      }
      if (itemEntry?.url) {
        const m = String(itemEntry.url).match(/\/([a-z0-9_-]+)\.(?:png|webp)$/i);
        if (m) {
          const fname = m[1].toLowerCase();
          if (sprites[fname]) {
            return fname;
          }
          const fb = fname.replace(/^er_/, "");
          if (sprites[fb]) {
            return fb;
          }
        }
      }
      if (sprites[bare]) {
        return bare;
      }
      if (items[raw]) {
        return raw;
      }
      if (items[up]) {
        return up;
      }
      if (items[`ER_${up}`]) {
        return `ER_${up}`;
      }
    }
    if (sprites.er_eject_button) {
      return "er_eject_button";
    }
    return Object.keys(sprites)[0] || (items.ER_EJECT_BUTTON ? "ER_EJECT_BUTTON" : Object.keys(items)[0] || "pb");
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
        raw?.icon || (kind === "passive" ? "shiny_charm" : kind === "consumable" ? "tm_case" : "er_eject_button"),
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
          resetScope: RESET_SCOPE_IDS.includes(raw.charges.resetScope) ? raw.charges.resetScope : "never",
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
          resetScope: RESET_SCOPE_IDS.includes(raw.charges.resetScope) ? raw.charges.resetScope : "never",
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

  /** Plain-English item-level problems; `fix` tells the Live Preview chip where to send the user. */
  function itemProblems(item) {
    const out = [];
    if (!item.name?.trim()) {
      out.push({ message: "Give the item a name.", fix: "name" });
    }
    if (!item.description?.trim()) {
      out.push({ message: "Write the description players read in the shop.", fix: "description" });
    }
    if (!TIERS.includes(item.tier)) {
      out.push({ message: "Pick a Pokéball tier.", fix: "shelf" });
    }
    if (!(Number.isFinite(item.weight) && item.weight >= 0 && item.weight <= 1000)) {
      out.push({ message: "Drop weight must be between 0 and 1000.", fix: "shelf" });
    }
    if (!(Number.isInteger(item.maxStack) && item.maxStack >= 1 && item.maxStack <= 99)) {
      out.push({ message: "Max stack must be between 1 and 99.", fix: "shelf" });
    }
    if (item.kind === "held") {
      const hasRules =
        (Array.isArray(item.composition) && item.composition.length > 0)
        || (Array.isArray(item.studioBlueprint?.rules) && item.studioBlueprint.rules.length > 0)
        || (Array.isArray(item.studioBlueprint?.componentRules) && item.studioBlueprint.componentRules.length > 0)
        || (Array.isArray(item.studioBlueprint?.modifiers) && item.studioBlueprint.modifiers.length > 0);
      if (!hasRules) {
        out.push({ message: "Add at least one battle rule.", fix: "" });
      }
    } else if (item.kind === "passive") {
      const hasPassives = Array.isArray(item.passiveEffects) && item.passiveEffects.length > 0;
      const hasAura = Array.isArray(item.composition) && item.composition.length > 0;
      if (!hasPassives && !hasAura) {
        out.push({ message: "Add a run-wide passive effect or a party battle aura rule.", fix: "" });
      }
    } else if (item.ui?.listPicker === "custom-list" && (item.ui.customOptions?.length ?? 0) === 0) {
      out.push({ message: "The custom choice menu needs at least one option.", fix: "" });
    } else if (item.ui?.listPicker !== "custom-list" && (item.effects?.length ?? 0) === 0) {
      out.push({ message: "Add at least one effect.", fix: "" });
    }
    return out;
  }

  function validateItem(key, item) {
    return itemProblems(item).map(p => `${item.name || key}: ${p.message}`);
  }

  function trimRuleNode(node) {
    if (!node || typeof node !== "object") {
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(trimRuleNode);
      return;
    }
    if (node.params && typeof node.params === "object") {
      for (const [pk, pv] of Object.entries(node.params)) {
        if (typeof pv === "string") {
          node.params[pk] = pv.trim();
        }
      }
    }
    if (Array.isArray(node.all)) {
      node.all.forEach(trimRuleNode);
    }
    if (Array.isArray(node.any)) {
      node.any.forEach(trimRuleNode);
    }
    if (node.not) {
      trimRuleNode(node.not);
    }
    if (Array.isArray(node.if)) {
      node.if.forEach(trimRuleNode);
    }
    if (Array.isArray(node.do)) {
      node.do.forEach(trimRuleNode);
    }
  }

  function sanitizeItemForSave(raw) {
    const clean = clone(raw);
    if (typeof clean.name === "string") {
      clean.name = clean.name.trim();
    }
    if (typeof clean.description === "string") {
      clean.description = clean.description.trim();
    }
    if (typeof clean.icon === "string") {
      clean.icon = clean.icon.trim();
    }
    if (typeof clean.customIconUrl === "string") {
      clean.customIconUrl = clean.customIconUrl.trim();
    }
    if (Array.isArray(clean.composition)) {
      clean.composition.forEach(trimRuleNode);
    }
    return clean;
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
        const cleaned = sanitizeItemForSave(cur);
        const errs = validateItem(k, cleaned);
        if (errs.length > 0) {
          errors.push(...errs);
        }
        delta[k] = cleaned;
      }
    }
    return { delta, errors };
  }

  function freshAiState() {
    return { prompt: "", busy: false, step: -1, status: "", error: "" };
  }

  /** Selector that finds the same control after a re-render (built from its data-* attributes). */
  function focusSelector(ae) {
    if (!ae?.closest?.(".is-v10") || !ae.attributes) {
      return null;
    }
    const parts = [];
    for (const a of ae.attributes) {
      if (a.name.startsWith("data-") && a.name !== "data-tip" && a.name !== "data-tip-title") {
        parts.push(`[${a.name}="${CSS.escape(a.value)}"]`);
      }
    }
    return parts.length > 0 ? `.is-v10 ${ae.tagName.toLowerCase()}${parts.join("")}` : null;
  }

  /** Identity of a scroll container that survives an innerHTML re-render (its classes + scope markers). */
  function scrollKey(n) {
    return `${n.tagName}.${[...n.classList].sort().join(".")}|${n.dataset.isScroll || ""}|${n.dataset.forgeScope || ""}`;
  }

  function captureScroll(root) {
    const m = new Map();
    for (const n of root.querySelectorAll(".is-v10, .is-v10 *")) {
      if (n.scrollTop > 0 || n.scrollLeft > 0) {
        const k = scrollKey(n);
        if (!m.has(k)) {
          m.set(k, [n.scrollTop, n.scrollLeft]);
        }
      }
    }
    return m;
  }

  function restoreScroll(root, m) {
    if (m.size === 0) {
      return;
    }
    for (const n of root.querySelectorAll(".is-v10, .is-v10 *")) {
      const v = m.get(scrollKey(n));
      if (v) {
        n.scrollTop = v[0];
        n.scrollLeft = v[1];
        m.delete(scrollKey(n));
      }
    }
  }

  function preserveFocusAndRender() {
    if (isRendering) {
      return;
    }
    isRendering = true;
    try {
      const ae = document.activeElement;
      const sel = focusSelector(ae);
      let start = null;
      let end = null;
      if (sel) {
        try {
          start = ae.selectionStart;
          end = ae.selectionEnd;
        } catch {
          // number/select inputs don't support selectionStart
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

  /** Record an undo step for the open item and re-render. */
  function commit() {
    recordChange();
    notify();
  }

  /**
   * Record an undo step without tearing the DOM down under a pending click: a blur-driven commit
   * re-renders after the pointer is released so the button the user pressed still receives its click.
   */
  function commitSoft() {
    recordChange();
    const cur = selectedKey ? state[selectedKey] : null;
    if (cur) {
      liveUpdate(cur);
    }
    callbacks.onChange?.();
    if (pointerIsDown) {
      pendingRender = true;
    } else {
      notify();
    }
  }

  // ---- Item-level undo / redo (snapshots taken after every forge or shell edit) ----
  function historyFor(key) {
    let h = history.get(key);
    if (!h && state[key]) {
      h = { past: [], future: [], last: clone(state[key]) };
      history.set(key, h);
    }
    return h;
  }

  function recordChange() {
    const cur = selectedKey ? state[selectedKey] : null;
    if (!cur) {
      return;
    }
    const h = historyFor(selectedKey);
    if (eq(h.last, cur)) {
      return;
    }
    h.past.push(h.last);
    if (h.past.length > 120) {
      h.past.shift();
    }
    h.future = [];
    h.last = clone(cur);
  }

  function stepHistory(dir) {
    const cur = selectedKey ? state[selectedKey] : null;
    if (!cur) {
      return false;
    }
    recordChange();
    const h = historyFor(selectedKey);
    const from = dir < 0 ? h.past : h.future;
    const to = dir < 0 ? h.future : h.past;
    if (from.length === 0) {
      return false;
    }
    to.push(clone(cur));
    const snap = from.pop();
    state[selectedKey] = clone(snap);
    h.last = clone(snap);
    forge?.closePopover();
    notify();
    return true;
  }

  function defaultPaletteTarget(cur) {
    if (cur?.kind === "passive") {
      return "passive";
    }
    if (cur?.kind === "consumable") {
      return cur.ui?.listPicker === "custom-list" ? "option" : "effects";
    }
    return "rules";
  }

  function openEditor(key) {
    selectedKey = key;
    selectedChoiceIdx = 0;
    iconModalOpen = false;
    shelfOpen = false;
    descPopOpen = false;
    dockTab = "preview";
    lastSelectionSig = "";
    paletteTarget = defaultPaletteTarget(state[key]);
    aiState = freshAiState();
    forge?.closePopover();
    historyFor(key);
    view = "editor";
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
    openEditor(key);
    notify();
  }

  /** Clone a decomposed game item (icon, tier, metadata and every rule) into a new custom item. */
  function cloneCatalogEntry(id) {
    const entry = itemCatalog.find(e => e?.id === id);
    if (!entry?.blueprint) {
      return false;
    }
    const bp = clone(entry.blueprint);
    const name = String(bp.name || entry.name || "Cloned Item");
    const key = uniqueKey(name);
    state[key] = normalizeItem(
      {
        ...bp,
        id: key,
        name,
        icon: bp.icon || entry.icon,
        tier: bp.tier || entry.tier,
        iconTint: bp.iconTint || entry.iconTint || "",
      },
      key,
    );
    openEditor(key);
    showToast(`Cloned ${name} into a new item`);
    notify();
    return true;
  }

  // ---- Approximate Drop Probability % against real Reward Pool tier total ----
  function approxTierProbability(cur) {
    const w = Number.isFinite(Number(cur.weight)) ? Math.max(0, Number(cur.weight)) : 0;
    if (w <= 0) {
      return { pct: 0, label: "Never rolls (weight 0)", short: "off", total: 0 };
    }
    const tierTotal = Number(callbacks.getTierTotalWeight?.(cur.tier) || 0);
    // tierTotal already includes custom items when Reward Pool stats run; if 0 fall back to w
    const denom = Math.max(w, tierTotal);
    const pct = denom > 0 ? (w / denom) * 100 : 100;
    const fmt = pct >= 10 ? `${pct.toFixed(1)}%` : `${pct.toFixed(2)}%`;
    return {
      pct,
      label: `~${fmt} of ${TIER_LABEL[cur.tier] || cur.tier} rolls`,
      short: fmt,
      total: denom,
    };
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
      } else if (cur.customIconUrl) {
        const u = erAssetIconUrls(cur.customIconUrl);
        const img = await new Promise((res, rej) => {
          const i = new Image();
          i.crossOrigin = "anonymous";
          i.onload = () => res(i);
          i.onerror = rej;
          i.src = u.raw;
        });
        const scale =
          Math.max(img.naturalWidth, img.naturalHeight) > 64 ? 64 / Math.max(img.naturalWidth, img.naturalHeight) : 1;
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      } else {
        const entry =
          window.erResolveItemIcon?.(recolorState.sourceKey)
          || getGameSpritesMap()[recolorState.sourceKey]
          || window.erGetItemIcons?.()?.items?.[recolorState.sourceKey];
        if (entry && typeof entry.x === "number") {
          const atlas = await loadAtlasImage();
          canvas.width = entry.w;
          canvas.height = entry.h;
          const ctx = canvas.getContext("2d");
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(atlas, entry.x, entry.y, entry.w, entry.h, 0, 0, entry.w, entry.h);
        } else if (entry?.url) {
          const rawUrl = entry.url.replace(
            "cdn.jsdelivr.net/gh/Heraklines/er-assets@main",
            "raw.githubusercontent.com/Heraklines/er-assets/main",
          );
          const img = await new Promise((res, rej) => {
            const i = new Image();
            i.crossOrigin = "anonymous";
            i.onload = () => res(i);
            i.onerror = rej;
            i.src = rawUrl;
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
      cdn: `https://assets.pkex.uk/${clean}`,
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
      return `<span class="is-spr-wrap"><img class="is-upload-spr" src="${esc(u.raw)}" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${esc(u.cdn)}';}" alt="" width="${px}" height="${px}" /></span>`;
    }
    const key = resolveIconKey(item.icon);
    const inner = window.erRealItemSpriteHtml
      ? window.erRealItemSpriteHtml(key, item.tier, scale, item.iconTint || "")
      : `<img src="./assets/ui/${TIER_BALL[item.tier] || "ball-poke.webp"}" alt="" width="${24 * scale}" height="${24 * scale}" />`;
    return `<span class="is-spr-wrap">${inner}</span>`;
  }

  function recolorHasEdits() {
    return (
      Object.values(recolorState.swaps).some(Boolean)
      || recolorState.hue !== 0
      || recolorState.sat !== 100
      || recolorState.bright !== 100
    );
  }

  function prettyIconName(id) {
    const sp = getGameSpritesMap()[id];
    if (sp?.n) {
      return sp.n;
    }
    return String(id || "")
      .replace(/^ER_/i, "")
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, c => c.toUpperCase());
  }

  function iconSourceLabel(cur) {
    if (cur.customIconUrl) {
      return "Custom er-assets icon";
    }
    if (cur.customIconDataUrl) {
      return "Uploaded or recolored icon";
    }
    return `Game sprite · ${prettyIconName(resolveIconKey(cur.icon))}`;
  }

  function renderAtelierPane(cur) {
    const iq = iconQuery.trim().toLowerCase();
    const search = placeholder =>
      `<input type="search" class="isx-search" placeholder="${esc(placeholder)}" value="${esc(iconQuery)}" data-is-iconq aria-label="${esc(placeholder)}" />`;
    if (iconTab === "library") {
      const shown = sharedAssets.filter(
        a =>
          !iq
          || String(a.name || "")
            .toLowerCase()
            .includes(iq),
      );
      return `${search("Search your icons…")}<div class="isx-at-grid">${
        shown.length > 0
          ? shown
              .map(a => {
                const on = a.customIconUrl
                  ? cur.customIconUrl === a.customIconUrl
                  : cur.customIconDataUrl === a.dataUrl;
                return `<button type="button" class="isx-at-opt${on ? " on" : ""}" data-is-pick-asset="${esc(a.id)}" aria-pressed="${on}">
                  <img class="is-upload-spr" src="${esc(a.dataUrl)}"${a.rawUrl ? ` onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${esc(a.rawUrl)}';}"` : ""} alt="" width="40" height="40" />
                  <span>${esc(a.name)}</span>${a.erAssets ? '<em class="isx-at-tag">er-assets</em>' : ""}
                </button>`;
              })
              .join("")
          : '<p class="isx-at-empty">No custom icons yet. Upload a PNG or recolor a sprite and it appears here for every item.</p>'
      }</div>`;
    }
    if (iconTab === "upload") {
      return `<label class="isx-drop" data-is-dropzone>
        <input type="file" class="isx-file" accept="image/png,image/webp,image/gif" data-is-upload-icon />
        <span class="isx-drop-ico" aria-hidden="true">⇪</span>
        <b>Drop a PNG or WebP here</b>
        <span>or click to choose a file. Pixel art between 24 and 64 px looks best.</span>
      </label>`;
    }
    if (iconTab === "recolor") {
      const swatches = recolorState.loading
        ? '<p class="isx-muted">Sampling the sprite colours…</p>'
        : recolorState.palette.length > 0
          ? recolorState.palette
              .map(p => {
                const curHex = recolorState.swaps[p.hex] || p.hex;
                const changed = curHex.toLowerCase() !== p.hex.toLowerCase();
                return `<label class="isx-swatch${changed ? " on" : ""}" title="Replace ${esc(p.hex)}">
                  <span style="background:${esc(p.hex)}"></span><i aria-hidden="true">→</i>
                  <input type="color" value="${esc(curHex)}" data-is-swap-color="${esc(p.hex)}" aria-label="Replacement for ${esc(p.hex)}" />
                </label>`;
              })
              .join("")
          : `<p class="isx-muted">${esc(recolorState.error || "Pick a sprite or upload a PNG to edit its colours.")}</p>`;
      return `<div class="isx-rc">
        <h4>Sprite colours <small>click a colour to replace it</small></h4>
        <div class="isx-swatches">${swatches}</div>
        <div class="isx-rc-sliders">
          <label><span>Hue <b class="num">${recolorState.hue}°</b></span><input type="range" min="-180" max="180" step="1" value="${recolorState.hue}" data-is-hsl="hue" /></label>
          <label><span>Saturation <b class="num">${recolorState.sat}%</b></span><input type="range" min="0" max="200" step="5" value="${recolorState.sat}" data-is-hsl="sat" /></label>
          <label><span>Brightness <b class="num">${recolorState.bright}%</b></span><input type="range" min="50" max="150" step="5" value="${recolorState.bright}" data-is-hsl="bright" /></label>
        </div>
        ${recolorHasEdits() ? '<button type="button" class="isx-btn" data-is-act="reset-recolor">Reset colours</button>' : ""}
      </div>`;
    }
    const spritesObj = getGameSpritesMap();
    const allKeys = Object.keys(spritesObj);
    const catCounts = { all: allKeys.length };
    for (const k of allKeys) {
      const c = spritesObj[k]?.c || "misc";
      catCounts[c] = (catCounts[c] || 0) + 1;
    }
    const catLabelById = Object.fromEntries(SPRITE_CATS);
    const norm = s =>
      String(s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
    const iqNorm = norm(iq);
    const keys = allKeys.filter(k => {
      const entry = spritesObj[k] || {};
      const cat = entry.c || "misc";
      if (!iqNorm && iconCat !== "all" && cat !== iconCat) {
        return false;
      }
      if (!iqNorm) {
        return true;
      }
      const label = norm(prettyIconName(k));
      const catLabel = norm(catLabelById[cat] || "");
      const hay = `${k.toLowerCase()} ${k.toLowerCase().replace(/_/g, " ")} ${label} ${label.replace(/[^a-z0-9]+/g, "")} ${catLabel}`;
      return iqNorm.split(/\s+/).every(tok => !tok || hay.includes(tok));
    });
    const curKey = cur.customIconDataUrl || cur.customIconUrl ? "" : resolveIconKey(cur.icon);
    const catsHtml = `<div class="isx-at-cats" role="tablist" aria-label="Sprite categories">${SPRITE_CATS.filter(
      ([cid]) => cid === "all" || (catCounts[cid] || 0) > 0,
    )
      .map(
        ([cid, label]) =>
          `<button type="button" role="tab" aria-selected="${!iqNorm && iconCat === cid}" class="isx-at-cat${!iqNorm && iconCat === cid ? " on" : ""}" data-is-iconcat="${cid}">${esc(label)} <span class="num">${catCounts[cid] || 0}</span></button>`,
      )
      .join("")}</div>`;
    const metaBar = `<div class="isx-at-metabar"><span>${
      iqNorm
        ? `<b class="num">${keys.length}</b> ${keys.length === 1 ? "sprite" : "sprites"} matching &ldquo;${esc(iconQuery.trim())}&rdquo; across all ${allKeys.length} in-game sprites`
        : `Showing <b class="num">${keys.length}</b> ${iconCat === "all" ? "in-game sprites" : `${esc(catLabelById[iconCat] || iconCat)} sprites`}`
    }</span>${iqNorm ? '<button type="button" class="isx-at-clear" data-is-act="clear-iconq">Clear search</button>' : ""}</div>`;
    return `${search(`Search all ${allKeys.length} sprites: assault vest, life orb, berry, ball…`)}${catsHtml}${metaBar}<div class="isx-at-grid">${
      keys.length > 0
        ? keys
            .map(
              id =>
                `<button type="button" class="isx-at-opt${curKey === id ? " on" : ""}" data-is-pick-icon="${esc(id)}" aria-pressed="${curKey === id}">${window.erRealItemSpriteHtml ? window.erRealItemSpriteHtml(id, cur.tier, 1.5) : ""}<span>${esc(prettyIconName(id))}</span></button>`,
            )
            .join("")
        : '<p class="isx-at-empty">No game sprites match that search. Try &ldquo;vest&rdquo;, &ldquo;orb&rdquo;, &ldquo;berry&rdquo;, &ldquo;ball&rdquo;, or &ldquo;gem&rdquo;.</p>'
    }</div>`;
  }

  function renderAtelier(cur) {
    if (!iconModalOpen) {
      return "";
    }
    const spritesObj = getGameSpritesMap();
    const ch = cur.charges;
    const hasEdits = recolorHasEdits();
    const preview =
      recolorState.previewDataUrl && recolorState.width
        ? `<img class="isx-at-img" src="${esc(recolorState.previewDataUrl)}" alt="Icon preview" style="width:${recolorState.width * 4}px;height:${recolorState.height * 4}px" />`
        : itemSpriteHtml(cur, 4);
    const tabs = [
      ["atlas", "Game sprites", Object.keys(spritesObj).length],
      ["library", "Custom er-assets library", sharedAssets.length],
      ["upload", "Upload", null],
      ["recolor", "Recolor", null],
    ];
    const canPublish = Boolean(recolorState.previewDataUrl || cur.customIconDataUrl) && !iconUploadBusy;
    return `<div class="isx-modal-back" data-is-act="close-icon-modal">
      <div class="isx-atelier" role="dialog" aria-modal="true" aria-label="Icon and Recolor Atelier">
        <header class="isx-at-head">
          <div><h2>Icon &amp; Recolor Atelier</h2><p>Pick a sprite, recolor it pixel by pixel, or upload your own art.</p></div>
          <button type="button" class="isx-btn isx-icon-btn" data-is-act="close-icon-modal" aria-label="Close the atelier">×</button>
        </header>
        <div class="isx-at-body">
          <section class="isx-at-left">
            <div class="isx-at-stage" data-bg="${atelierBg}" style="--tier:${TIER_COLOR[cur.tier]}">
              <span class="isx-at-halo" aria-hidden="true"></span>
              ${preview}
              ${ch && atelierCharge ? `<span class="isx-charge-badge num">⚡ ${ch.startCharges}/${ch.maxCharges}</span>` : ""}
            </div>
            <div class="isx-seg isx-seg-sm" role="radiogroup" aria-label="Preview background">${[
              ["shop", "Shop"],
              ["battle", "Battle"],
              ["bag", "Bag"],
            ]
              .map(
                ([v, l]) =>
                  `<button type="button" role="radio" aria-checked="${atelierBg === v}" class="${atelierBg === v ? "on" : ""}" data-is-atbg="${v}">${l}</button>`,
              )
              .join("")}</div>
            ${ch ? `<div class="isx-swrow"><span>Show charge badge</span>${switchHtml("atcharge", atelierCharge, "Show charge badge")}</div>` : ""}
            <dl class="isx-at-meta">
              <div><dt>Source</dt><dd>${esc(iconSourceLabel(cur))}</dd></div>
              <div><dt>Size</dt><dd class="num">${recolorState.width ? `${recolorState.width} × ${recolorState.height} px` : "Atlas sprite"}</dd></div>
            </dl>
            <div class="isx-at-acts">
              <button type="button" class="isx-btn isx-gold" data-is-act="apply-recolor">${hasEdits ? "Apply recolor" : "Done"}</button>
              <button type="button" class="isx-btn" data-is-act="publish-er-asset"${canPublish ? "" : " disabled"} title="Upload this icon to the shared er-assets library">${iconUploadBusy ? "Publishing…" : "Publish to er-assets"}</button>
            </div>
            ${iconUploadBusy ? '<div class="isx-progress" role="progressbar" aria-label="Publishing icon"><i></i></div>' : ""}
            ${iconUploadStatus ? `<p class="isx-at-status" role="status">${esc(iconUploadStatus)}</p>` : ""}
          </section>
          <section class="isx-at-right">
            <div class="isx-tabs" role="tablist">${tabs
              .map(
                ([v, l, n]) =>
                  `<button type="button" role="tab" aria-selected="${iconTab === v}" class="${iconTab === v ? "on" : ""}" data-is-icontab="${v}">${esc(l)}${n === null ? "" : ` <span class="num">${n}</span>`}</button>`,
              )
              .join("")}</div>
            <div class="isx-at-pane" data-is-scroll="atelier-${iconTab}">${renderAtelierPane(cur)}</div>
          </section>
        </div>
      </div>
    </div>`;
  }

  function readIconFile(file) {
    const cur = selectedKey ? state[selectedKey] : null;
    if (!cur || !file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      if (!dataUrl) {
        return;
      }
      cur.customIconDataUrl = dataUrl;
      cur.customIconUrl = "";
      cur.iconTint = "";
      saveSharedAsset(file.name, dataUrl);
      iconTab = "recolor";
      recordChange();
      callbacks.onChange?.();
      initRecolorFromItem(cur);
    };
    reader.readAsDataURL(file);
  }

  function publishIcon(cur) {
    const dataUrl = recolorState.previewDataUrl || cur.customIconDataUrl || "";
    if (!dataUrl.startsWith("data:image/")) {
      iconUploadStatus = "Upload or recolor a PNG first.";
      callbacks.render?.();
      return;
    }
    if (!workerUrl) {
      iconUploadStatus = "Publishing isn't connected on this editor.";
      callbacks.render?.();
      return;
    }
    const pw = (document.getElementById("password")?.value || "").trim();
    const rawKey = (cur.name || selectedKey || "custom_item")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const key = rawKey.startsWith("er_custom_") ? rawKey : `er_custom_${rawKey || "item"}`;
    iconUploadBusy = true;
    iconUploadStatus = "Uploading to the er-assets library…";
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
        iconUploadStatus = `Published ${json.path}`;
        recordChange();
        showToast("Icon published to er-assets");
        callbacks.onChange?.();
      })
      .catch(err => {
        iconUploadStatus = `Publishing failed: ${err.message || String(err)}`;
      })
      .finally(() => {
        iconUploadBusy = false;
        callbacks.render?.();
      });
  }

  /** Donor list for Ability Studio's "From Item" library (custom items + decomposed catalog items). */
  function getDonorItems(q, returnAll = false) {
    const lq = String(q || "")
      .trim()
      .toLowerCase();
    const label = c => (forge ? forge.sentence(c) : "Battle rule");
    const out = [];
    for (const [k, it] of visibleEntries()) {
      const ruleCount = it.composition ? it.composition.length : 0;
      if (k === selectedKey || (it.kind !== "held" && it.kind !== "passive") || ruleCount === 0) {
        continue;
      }
      if (lq && !it.name.toLowerCase().includes(lq) && !k.toLowerCase().includes(lq)) {
        continue;
      }
      out.push({
        key: `custom:${k}`,
        name: it.name,
        spriteHtml: itemSpriteHtml(it, 1),
        rules: it.composition.map(c => ({ label: label(c), moment: "Custom item", comp: c })),
      });
    }
    for (const entry of itemCatalog) {
      if (!entry?.blueprint?.composition || entry.blueprint.composition.length === 0) {
        continue;
      }
      const hay =
        `${entry.name} ${entry.description || ""} ${entry.category || ""} ${(entry.tags || []).join(" ")}`.toLowerCase();
      const compRules = entry.blueprint.composition.map(c => ({
        label: label(c),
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
    return returnAll ? out : out.slice(0, lq ? 48 : 80);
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

  // ---- Small shared helpers ----
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const fmtNum = n => (Number.isInteger(Number(n)) ? String(Number(n)) : Number(n).toFixed(1));
  const typeName = t => String(t).charAt(0) + String(t).slice(1).toLowerCase();
  const pickerMeta = id => LIST_PICKERS.find(p => p[0] === id) || LIST_PICKERS[0];
  const optLabel = (cur, i) => cur.ui?.customOptions?.[i]?.label?.trim() || `Option ${i + 1}`;
  const isCustomMenu = cur => cur.ui?.listPicker === "custom-list" && (cur.ui.customOptions?.length ?? 0) > 0;
  const auraOn = cur => cur.kind === "passive" && ((cur.composition?.length ?? 0) > 0 || auraForced.has(selectedKey));
  const isEditable = el =>
    Boolean(el)
    && (el.isContentEditable
      || el.tagName === "TEXTAREA"
      || el.tagName === "SELECT"
      || (el.tagName === "INPUT" && !["checkbox", "radio", "range", "button", "color", "file"].includes(el.type)));

  function countRules(item) {
    if (item.kind === "consumable") {
      const optFx = (item.ui?.customOptions || []).reduce((n, o) => n + (o.effects?.length || 0), 0);
      return (item.effects?.length || 0) + optFx;
    }
    if (item.kind === "passive") {
      return (item.passiveEffects?.length || 0) + (item.composition?.length || 0);
    }
    const rules = item.composition ? item.composition.length : 0;
    return rules > 0 ? rules : (item.studioBlueprint?.rules?.length ?? 0);
  }

  function ruleCountLabel(item) {
    if (item.kind === "consumable") {
      return isCustomMenu(item)
        ? plural(item.ui.customOptions.length, "choice")
        : plural(item.effects?.length || 0, "effect");
    }
    if (item.kind === "passive") {
      const aura = item.composition?.length || 0;
      return `${plural(item.passiveEffects?.length || 0, "perk")}${aura ? ` · ${plural(aura, "aura rule")}` : ""}`;
    }
    return plural(countRules(item), "rule");
  }

  function stackLabel(cur) {
    return (STACK_MODES.find(s => s[0] === cur.stackMode) || STACK_MODES[0])[1];
  }

  function stackPillText(cur) {
    return cur.kind === "consumable" ? `Stack ${cur.maxStack}×` : `Stack ${cur.maxStack}× · ${stackLabel(cur)}`;
  }

  function filterSummary(cur) {
    const f = cur.speciesFilter || {};
    const parts = [];
    if (f.species && f.species.length > 0) {
      parts.push(plural(f.species.length, "species", "species"));
    }
    if (f.types && f.types.length > 0) {
      parts.push(f.types.length <= 2 ? f.types.map(typeName).join(", ") : plural(f.types.length, "type"));
    }
    if (f.notFullyEvolved) {
      parts.push("Not fully evolved");
    }
    return parts.length > 0 ? parts.join(" · ") : "Any Pokémon";
  }

  function pipsHtml(ch) {
    const max = ch.maxCharges;
    const start = ch.startCharges ?? max;
    const shown = Math.min(max, 12);
    let s = "";
    for (let i = 0; i < shown; i++) {
      s += `<i class="${i < start ? "on" : ""}" style="--i:${i}">${i < start ? "◆" : "◇"}</i>`;
    }
    return `${s}${max > shown ? `<em class="num">+${max - shown}</em>` : ""}`;
  }

  function chargeSentence(ch) {
    const parts = [`Starts with ${ch.startCharges} of ${plural(ch.maxCharges, "charge")}`];
    if (ch.rechargeWaves > 0) {
      parts.push(
        ch.rechargeAmount > 0
          ? `Refills ${ch.rechargeAmount} every ${plural(ch.rechargeWaves, "wave")}`
          : `Refills fully every ${plural(ch.rechargeWaves, "wave")}`,
      );
    }
    const reset = CHARGE_RESET_SCOPES.find(s => s[0] === ch.resetScope);
    if (reset?.[2]) {
      parts.push(`Resets ${reset[2]}`);
    }
    if (ch.drainOnSteal) {
      parts.push("Arrives empty when stolen");
    }
    return parts.join(" · ");
  }

  function defaultMenuTitle(cur) {
    const meta = pickerMeta(cur.ui?.listPicker || "none");
    return meta[0] === "custom-list" ? "Choose one" : `Choose ${meta[2]}`;
  }

  function switchHtml(field, on, label) {
    return `<button type="button" role="switch" aria-checked="${on}" aria-label="${esc(label)}" class="isx-sw${on ? " on" : ""}" data-is-toggle="${field}"><i></i></button>`;
  }

  function switchRow(field, on, label, tip) {
    return `<div class="isx-swrow"${tip ? ` title="${esc(tip)}"` : ""}><span>${esc(label)}</span>${switchHtml(field, on, label)}</div>`;
  }

  function showToast(message, undo = null, title = "") {
    toast = { message, undo, title };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast = null;
      document.querySelector("#content .is-v10 .isx-toast")?.remove();
    }, 6500);
  }

  function toastHtml() {
    if (!toast) {
      return "";
    }
    return `<div class="isx-toast" role="status" aria-live="polite"${toast.title ? ` title="${esc(toast.title)}"` : ""}><span>${esc(toast.message)}</span>${toast.undo ? '<i aria-hidden="true">·</i><button type="button" data-is-act="toast-undo">Undo</button>' : ""}</div>`;
  }

  // ---- Forge (window.erItemForge) ----
  function ensureForge() {
    if (forge || !forgeOpts || !window.erItemForge) {
      return forge;
    }
    forge = window.erItemForge.create({
      vocabulary: forgeOpts.vocabulary || null,
      itemVocabulary: forgeOpts.itemVocabulary || null,
      catalog: itemCatalog,
      gates: forgeOpts.gates || null,
      blocks: forgeOpts.blocks || null,
      abilities: Array.isArray(forgeOpts.abilities) ? forgeOpts.abilities : [],
      species: Array.isArray(forgeOpts.species) ? forgeOpts.species : [],
      moves: movesList,
      customItems: () => visibleEntries().filter(([k]) => k !== selectedKey),
      spriteHtml: (itemLike, scale) => itemSpriteHtml(itemLike || {}, scale ?? 1),
      onChange: () => {
        recordChange();
        followSelection();
        notify();
      },
      requestRender: () => {
        followSelection();
        notify();
      },
    });
    return forge;
  }

  /** Newly selected rule → bring the Rule Details tab forward (and aim the passive palette at its scope). */
  function followSelection() {
    const sel = forge?.selection?.() || null;
    const sig = sel ? `${sel.scope}:${sel.ruleIndex}` : "";
    if (sig && sig !== lastSelectionSig) {
      dockTab = "details";
      if (sel.scope === "aura" || sel.scope === "passive") {
        paletteTarget = sel.scope;
      }
    }
    lastSelectionSig = sig;
  }

  function paletteScope(cur) {
    if (cur.kind === "held") {
      return "rules";
    }
    if (cur.kind === "passive") {
      return paletteTarget === "aura" && auraOn(cur) ? "aura" : "passive";
    }
    return isCustomMenu(cur) && paletteTarget !== "effects" ? `option:${selectedChoiceIdx}` : "effects";
  }

  function renderedScopes(cur) {
    if (cur.kind === "held") {
      return ["rules"];
    }
    if (cur.kind === "passive") {
      return auraOn(cur) ? ["passive", "aura"] : ["passive"];
    }
    return isCustomMenu(cur) ? [`option:${selectedChoiceIdx}`, "effects"] : ["effects"];
  }

  function paletteTargetBar(cur) {
    let opts = null;
    if (cur.kind === "passive" && auraOn(cur)) {
      opts = [
        ["passive", "Run-wide perks"],
        ["aura", "Battle aura"],
      ];
    } else if (cur.kind === "consumable" && isCustomMenu(cur)) {
      opts = [
        ["option", optLabel(cur, selectedChoiceIdx)],
        ["effects", "After any choice"],
      ];
    }
    if (!opts) {
      return "";
    }
    const scope = paletteScope(cur);
    const active = scope.startsWith("option:") ? "option" : scope;
    return `<div class="isx-paltarget" role="radiogroup" aria-label="Add effects to"><span>Add to</span>${opts
      .map(
        ([v, l]) =>
          `<button type="button" role="radio" aria-checked="${active === v}" class="${active === v ? "on" : ""}" data-is-paltarget="${v}">${esc(l)}</button>`,
      )
      .join("")}</div>`;
  }

  // ---- AI Forge ----
  async function requestAiItem(promptOverride) {
    const key = selectedKey;
    const cur = key ? state[key] : null;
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
      aiState.error = "The AI Forge isn't connected on this editor.";
      callbacks.render?.();
      return null;
    }
    recordChange();
    aiState = { prompt, busy: true, step: 0, status: "", error: "" };
    callbacks.render?.();
    try {
      const spritesObj = getGameSpritesMap();
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...window.erAiHeaders?.() },
        body: JSON.stringify({
          prompt,
          kindHint: cur.kind,
          currentItem: cur,
          customConditions: Object.values(window.erConditionStudio?.getCatalog?.() || {}),
          availableIcons: Object.keys(spritesObj)
            .map(k => k.toLowerCase())
            .slice(0, 200),
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.error || `The AI Forge request failed (${resp.status}).`);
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
              aiState.step = Math.min(2, aiState.step + 1);
              callbacks.render?.();
            } else if (ev.type === "error") {
              throw new Error(ev.message || "The AI Forge couldn't build this item.");
            } else if (ev.type === "result") {
              finalResult = ev;
            }
          }
        }
      } else {
        finalResult = await resp.json();
      }
      if (!finalResult?.item) {
        throw new Error("The AI Forge returned no item.");
      }
      const latest = state[key] || cur;
      const applied = normalizeItem({ ...finalResult.item, id: key }, key);
      applied.customIconDataUrl = latest.customIconDataUrl || "";
      applied.customIconUrl = latest.customIconUrl || "";
      // A name the user already typed wins over the AI's suggestion (no snap-back).
      const typedName = String(latest.name || "").trim();
      if (typedName && !DEFAULT_NAMES.has(typedName)) {
        applied.name = latest.name;
      }
      const stamp = Date.now().toString(36);
      (applied.composition || []).forEach((r, i) => {
        if (r && !r.key) {
          r.key = `ai-${stamp}-${i + 1}`;
        }
      });
      state[key] = applied;
      const n = countRules(applied);
      if (key === selectedKey) {
        selectedChoiceIdx = 0;
        paletteTarget = defaultPaletteTarget(applied);
        forge?.flashNew((applied.composition || []).map(r => r.key));
        recordChange();
        showToast(`Forged ${plural(n, "rule")}`, () => stepHistory(-1), finalResult.explanation || "");
      }
      aiState = { ...freshAiState(), prompt };
      notify();
      return finalResult;
    } catch (err) {
      aiState = { ...aiState, busy: false, step: -1, status: "", error: err?.message || String(err) };
      callbacks.render?.();
      return null;
    }
  }

  // ---- Editor chrome ----
  function renderHeader(cur, dirty) {
    const h = historyFor(selectedKey);
    const canUndo = h.past.length > 0 || !eq(h.last, cur);
    const canRedo = h.future.length > 0;
    return `<header class="isx-head">
      <button type="button" class="isx-back" data-is-act="back-home">← Gallery</button>
      <button type="button" class="isx-ped" data-is-act="open-icon-modal" aria-label="Change the icon" title="Icon & Recolor Atelier"><span class="isx-ped-halo" aria-hidden="true"></span>${itemSpriteHtml(cur, 1)}</button>
      <label class="isx-name"><input type="text" value="${esc(cur.name)}" data-is-field="name" maxlength="40" aria-label="Item name" spellcheck="false" /><span class="isx-name-pen" aria-hidden="true">✎</span></label>
      ${dirty ? '<span class="isx-dirty" title="Unsaved changes" role="img" aria-label="Unsaved changes"></span>' : ""}
      <div class="isx-modes" role="tablist" aria-label="Item mode">${KINDS.map(
        k =>
          `<button type="button" role="tab" aria-selected="${cur.kind === k}" class="${cur.kind === k ? "on" : ""}" data-is-kind="${k}">${KIND_LABEL[k]}</button>`,
      ).join("")}</div>
      <div class="isx-head-r">
        <button type="button" class="isx-btn isx-icon-btn" data-is-act="undo"${canUndo ? "" : " disabled"} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
        <button type="button" class="isx-btn isx-icon-btn" data-is-act="redo"${canRedo ? "" : " disabled"} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
        <button type="button" class="isx-btn${dockTab === "preview" ? " on" : ""}" data-is-act="show-preview" aria-pressed="${dockTab === "preview"}">Preview</button>
        <button type="button" class="isx-btn isx-gold" data-is-act="trigger-save">Save Item</button>
      </div>
    </header>`;
  }

  function renderAiBar(cur) {
    const ph =
      cur.kind === "consumable"
        ? 'Describe a consumable, e.g. "Shrine Elixir: pick Full Restore, Max PP or +1 level"…'
        : cur.kind === "passive"
          ? 'Describe a relic, e.g. "Sun Crown: +20% prize money and party Fire moves hit 1.2× harder"…'
          : 'Describe a held item, e.g. "Choice Specs for Speed" or "Ward Stone with 3 charges"…';
    const steps = aiState.busy
      ? `<ol class="isx-ai-steps" aria-label="Forge progress">${AI_STEPS.map(
          (s, i) =>
            `<li class="${i < aiState.step ? "done" : i === aiState.step ? "now" : ""}"${i === aiState.step && aiState.status ? ` title="${esc(aiState.status)}"` : ""}>${esc(s)}</li>`,
        ).join("")}</ol>`
      : aiState.error
        ? `<span class="isx-ai-err" role="alert" title="${esc(aiState.error)}">${esc(aiState.error)}</span>`
        : "";
    return `<div class="isx-ai${aiState.busy ? " busy" : ""}">
      <span class="isx-ai-badge" aria-hidden="true">✨ AI Forge</span>
      <input type="text" class="isx-ai-in" data-is-aiprompt value="${esc(aiState.prompt)}" placeholder="${esc(ph)}" aria-label="Describe the item for the AI Forge"${aiState.busy ? " disabled" : ""} />
      ${steps}
      <button type="button" class="isx-btn isx-gold" data-is-act="ai-generate"${aiState.busy ? " disabled" : ""}>${aiState.busy ? "Forging…" : "Forge"}</button>
      ${aiState.busy ? `<i class="isx-ai-bar" style="--p:${((aiState.step + 1) / AI_STEPS.length) * 100}%" aria-hidden="true"></i>` : ""}
    </div>`;
  }

  function renderStrip(cur) {
    const odds = approxTierProbability(cur);
    const ch = cur.charges;
    const pills = [
      `<button type="button" class="isx-pill isx-pill-tier" data-is-act="toggle-shelf" aria-expanded="${shelfOpen}" title="Tier, weight and roll chance"><img src="./assets/ui/${TIER_BALL[cur.tier] || TIER_BALL.GREAT}" alt="" width="16" height="16" /><b>${esc(TIER_LABEL[cur.tier] || cur.tier)}</b><span class="num" data-is-live="tier-pill">${fmtNum(cur.weight)} wt · ${esc(odds.short)}</span></button>`,
      `<button type="button" class="isx-pill" data-is-act="toggle-shelf" aria-expanded="${shelfOpen}"><span data-is-live="stack-pill">${esc(stackPillText(cur))}</span></button>`,
    ];
    if (cur.kind === "held") {
      pills.push(
        `<button type="button" class="isx-pill${cur.transferable ? " on" : ""}" data-is-toggle="transferable" aria-pressed="${cur.transferable}" title="Can players move it between party Pokémon?">${cur.transferable ? "Transferable" : "Locked to holder"}</button>`,
        `<button type="button" class="isx-pill${cur.consumable ? " on" : ""}" data-is-toggle="consumable" aria-pressed="${cur.consumable}" title="Does it break after triggering once?">${cur.consumable ? "Breaks after use" : "Reusable"}</button>`,
      );
    }
    if (cur.kind !== "consumable") {
      pills.push(
        `<button type="button" class="isx-pill isx-pill-charge${ch ? " on" : ""}" data-is-act="toggle-shelf" aria-expanded="${shelfOpen}">⚡ <span class="num">${ch ? `Charges ${ch.startCharges}/${ch.maxCharges}` : "Charges off"}</span></button>`,
      );
    }
    if (cur.kind === "held") {
      pills.push(
        `<button type="button" class="isx-pill" data-is-act="toggle-shelf" aria-expanded="${shelfOpen}">Filters: ${esc(filterSummary(cur))}</button>`,
      );
    }
    pills.push(
      `<button type="button" class="isx-pill isx-pill-desc${cur.description ? "" : " is-empty"}" data-is-act="toggle-desc" aria-expanded="${descPopOpen}"><span class="isx-pill-k">Description</span><span class="isx-pill-q" data-is-live="desc-pill">${esc(cur.description || "Not written yet")}</span><span aria-hidden="true">✎</span></button>`,
    );
    return `<div class="isx-strip">
      <div class="isx-pills">${pills.join("")}</div>
      <button type="button" class="isx-btn isx-config" data-is-act="toggle-shelf" aria-expanded="${shelfOpen}">Configure <span aria-hidden="true">${shelfOpen ? "▴" : "▾"}</span></button>
      ${
        descPopOpen
          ? `<div class="isx-desc-pop" role="dialog" aria-label="Description">
              <textarea rows="4" maxlength="220" data-is-field="description" placeholder="What players read in the shop and bag…" aria-label="Description players read">${esc(cur.description)}</textarea>
              <div class="isx-desc-foot"><span class="num" data-is-live="desc-count">${(cur.description || "").length}/220</span><button type="button" class="isx-btn" data-is-act="toggle-desc">Done</button></div>
            </div>`
          : ""
      }
    </div>${shelfOpen ? renderShelf(cur) : ""}`;
  }

  function stepperHtml(field, value, min, max, label) {
    return `<div class="isx-stepper" role="group" aria-label="${esc(label)}"><span>${esc(label)}</span><button type="button" data-is-step="${field}" data-d="-1" aria-label="Decrease ${esc(label)}"${value <= min ? " disabled" : ""}>−</button><input type="number" min="${min}" max="${max}" value="${esc(value)}" data-is-field="${field}" aria-label="${esc(label)}" /><button type="button" data-is-step="${field}" data-d="1" aria-label="Increase ${esc(label)}"${value >= max ? " disabled" : ""}>+</button></div>`;
  }

  function renderShelf(cur) {
    const odds = approxTierProbability(cur);
    const wMax = Math.max(100, Math.ceil(cur.weight));
    const ch = cur.charges;
    const secs = [];
    secs.push(`<section class="isx-shelf-sec">
      <h4>Shop pool</h4>
      <div class="isx-tier-chips" role="radiogroup" aria-label="Pokéball tier">${TIERS.map(
        t =>
          `<button type="button" role="radio" aria-checked="${cur.tier === t}" class="isx-tier-chip${cur.tier === t ? " on" : ""}" style="--chip:${TIER_COLOR[t]}" data-is-tier="${t}"><img src="./assets/ui/${TIER_BALL[t]}" alt="" width="14" height="14" />${TIER_LABEL[t]}</button>`,
      ).join("")}</div>
      <div class="isx-weight">
        <span>Drop weight</span>
        <input type="range" min="0" max="${wMax}" step="1" value="${esc(cur.weight)}" data-is-field="weight" aria-label="Drop weight" />
        <input type="number" min="0" max="1000" value="${esc(cur.weight)}" data-is-field="weight" data-is-num aria-label="Drop weight value" />
      </div>
      <p class="isx-odds num" data-is-live="odds">${esc(odds.label)}</p>
    </section>`);
    secs.push(`<section class="isx-shelf-sec">
      <h4>Stacking${cur.kind === "held" ? " &amp; behaviour" : ""}</h4>
      ${stepperHtml("maxStack", cur.maxStack, 1, 99, "Max stack")}
      ${
        cur.kind === "consumable"
          ? ""
          : `<div class="isx-seg isx-seg-sm" role="radiogroup" aria-label="Stack scaling">${STACK_MODES.map(
              ([v, l, tip]) =>
                `<button type="button" role="radio" aria-checked="${cur.stackMode === v}" class="${cur.stackMode === v ? "on" : ""}" data-is-stack="${v}" title="${esc(tip)}">${esc(l)}</button>`,
            ).join("")}</div>`
      }
      ${
        cur.kind === "held"
          ? `${switchRow("transferable", cur.transferable, "Transferable", "Players can move it between party Pokémon between waves.")}${switchRow("consumable", cur.consumable, "Breaks after it triggers", "Destroyed after its battle effect fires once, like Focus Sash.")}`
          : ""
      }
    </section>`);
    if (cur.kind !== "consumable") {
      secs.push(`<section class="isx-shelf-sec isx-charge">
        <h4>Charge pool ${switchHtml("charges", Boolean(ch), "Use charges")}</h4>
        ${
          ch
            ? `<div class="isx-pips" role="img" aria-label="${ch.startCharges} of ${ch.maxCharges} charges">${pipsHtml(ch)}</div>
              <div class="isx-charge-grid">
                ${stepperHtml("charges.maxCharges", ch.maxCharges, 1, 99, "Max")}
                ${stepperHtml("charges.startCharges", ch.startCharges, 0, ch.maxCharges, "Start")}
                ${stepperHtml("charges.rechargeWaves", ch.rechargeWaves, 0, 999, "Refill every N waves")}
                ${stepperHtml("charges.rechargeAmount", ch.rechargeAmount, 0, ch.maxCharges, "Refill amount")}
              </div>
              <label class="isx-field isx-field-row"><span>Resets</span><select data-is-charge-reset aria-label="When charges reset">${CHARGE_RESET_SCOPES.map(
                ([v, l]) =>
                  `<option value="${v}"${(ch.resetScope || "never") === v ? " selected" : ""}>${esc(l)}</option>`,
              ).join("")}</select></label>
              ${cur.kind === "held" ? switchRow("drainOnSteal", ch.drainOnSteal, "Arrives empty when stolen", "Ward Stone behaviour: a stolen copy starts at 0 charges.") : ""}
              <p class="isx-muted">Refill amount 0 means a full refill.</p>`
            : '<p class="isx-muted">Turn on for Ward Stones, recharging shields, or items that build up charges.</p>'
        }
      </section>`);
    }
    if (cur.kind === "held") {
      const f = cur.speciesFilter || { species: [], types: [], notFullyEvolved: false };
      secs.push(`<section class="isx-shelf-sec">
        <h4>Who can use it</h4>
        <label class="isx-field"><span>Species</span><input type="text" value="${esc((f.species || []).join(", "))}" data-is-sfilter="species" placeholder="Any species, e.g. Pikachu, Raichu" /></label>
        <div class="isx-type-chips" role="group" aria-label="Types">${FALLBACK_TYPES.map(t => {
          const on = (f.types || []).includes(t);
          return `<button type="button" class="isx-type${on ? " on" : ""}" style="--type:var(--bf-t-${t.toLowerCase()})" data-is-type="${t}" aria-pressed="${on}">${typeName(t)}</button>`;
        }).join("")}</div>
        ${switchRow("nfe", Boolean(f.notFullyEvolved), "Not fully evolved only", "Only works on Pokémon that can still evolve, like Eviolite.")}
      </section>`);
    }
    return `<div class="isx-shelf" role="region" aria-label="Item settings">${secs.join("")}</div>`;
  }

  // ---- Center column ----
  function renderCenter(cur) {
    if (cur.kind === "held") {
      return `<div class="isx-scroll" data-is-scroll="center-held">${forge.rulesHtml("rules", cur.composition)}</div>`;
    }
    if (cur.kind === "passive") {
      const on = auraOn(cur);
      return `<div class="isx-scroll" data-is-scroll="center-passive">
        <section class="isx-sec">
          <header class="isx-sec-h"><div><h3>Run-wide passive effects</h3><p>Permanent perks while the relic sits in the bag.</p></div></header>
          ${forge.effectsHtml("passive", cur.passiveEffects, "passive")}
        </section>
        <section class="isx-sec isx-aura${on ? " on" : ""}">
          <header class="isx-sec-h"><div><h3>Party-wide battle aura</h3><p>Battle rules every Pokémon in your party gets automatically.</p></div>${switchHtml("aura", on, "Party-wide battle aura")}</header>
          ${on ? forge.rulesHtml("aura", cur.composition) : ""}
        </section>
      </div>`;
    }
    return renderPipeline(cur);
  }

  function renderPipeline(cur) {
    const ui = cur.ui || {};
    const lp = ui.listPicker || "none";
    const meta = pickerMeta(lp);
    const opts = ui.customOptions || [];
    const custom = lp === "custom-list";
    if (custom && selectedChoiceIdx >= opts.length) {
      selectedChoiceIdx = Math.max(0, opts.length - 1);
    }
    const picker = ui.partyPicker !== false;
    const filter = ui.partyFilter || "any";
    const step1 = `<section class="isx-step">
      <header class="isx-step-h"><span class="isx-step-n">1</span><h3>Who picks?</h3></header>
      <div class="isx-seg" role="radiogroup" aria-label="Who picks">
        <button type="button" role="radio" aria-checked="${picker}" class="${picker ? "on" : ""}" data-is-ui-set="partyPicker" data-v="1">A party Pokémon</button>
        <button type="button" role="radio" aria-checked="${!picker}" class="${picker ? "" : "on"}" data-is-ui-set="partyPicker" data-v="0">No one · applies instantly</button>
      </div>
      ${
        picker
          ? `<div class="isx-chiprow"><span class="isx-muted">Only offer</span><div class="isx-chips">${PARTY_FILTERS.map(
              ([v, l]) =>
                `<button type="button" class="isx-chip${filter === v ? " on" : ""}" data-is-pfilter="${v}" aria-pressed="${filter === v}">${esc(l)}</button>`,
            ).join("")}</div></div>`
          : ""
      }
    </section>`;
    const step2 = `<section class="isx-step">
      <header class="isx-step-h"><span class="isx-step-n">2</span><h3>Choice menu</h3></header>
      <div class="isx-chips">${LIST_PICKERS.map(
        ([v, l]) =>
          `<button type="button" class="isx-chip${lp === v ? " on" : ""}" data-is-lpicker="${v}" aria-pressed="${lp === v}">${esc(l)}</button>`,
      ).join("")}</div>
      ${
        lp === "none"
          ? '<p class="isx-muted">No menu: the effects apply as soon as the item is used.</p>'
          : `<label class="isx-field"><span>Menu title</span><input type="text" maxlength="60" value="${esc(ui.listTitle || "")}" placeholder="${esc(defaultMenuTitle(cur))}" data-is-ui="listTitle" /></label>`
      }
      ${
        custom
          ? `<div class="isx-opts">${opts
              .map(
                (o, i) => `<div class="isx-opt${i === selectedChoiceIdx ? " on" : ""}">
                  <button type="button" class="isx-opt-n" data-is-sel-copt="${i}" aria-pressed="${i === selectedChoiceIdx}" aria-label="Edit the effects of option ${i + 1}">${i + 1}</button>
                  <input type="text" maxlength="40" value="${esc(o.label)}" placeholder="Option name" aria-label="Option ${i + 1} name" data-is-copt="${i}" data-cfield="label" />
                  <input type="text" maxlength="60" value="${esc(o.description || "")}" placeholder="Badge, e.g. Heal 50% HP" aria-label="Option ${i + 1} badge" data-is-copt="${i}" data-cfield="description" />
                  <span class="isx-opt-count num">${plural(o.effects?.length || 0, "effect")}</span>
                  <button type="button" class="isx-x" data-is-act="rm-copt" data-oi="${i}" aria-label="Remove option ${i + 1}">×</button>
                </div>`,
              )
              .join("")}<button type="button" class="isx-add" data-is-act="add-copt">+ Add option</button></div>`
          : lp === "none"
            ? ""
            : `<p class="isx-muted">Players choose ${esc(meta[2])}; the effects below use that choice.</p>`
      }
    </section>`;
    let fx;
    if (custom && opts.length > 0) {
      const opt = opts[selectedChoiceIdx];
      fx = `<div class="isx-opt-tabs" role="tablist" aria-label="Options">${opts
        .map(
          (_o, i) =>
            `<button type="button" role="tab" aria-selected="${i === selectedChoiceIdx}" class="${i === selectedChoiceIdx ? "on" : ""}" data-is-sel-copt="${i}">${esc(optLabel(cur, i))}</button>`,
        )
        .join("")}</div>
        <div class="isx-fx-block isx-fx-hl"><h4>When “${esc(optLabel(cur, selectedChoiceIdx))}” is chosen</h4>${forge.effectsHtml(`option:${selectedChoiceIdx}`, opt.effects, "consumable")}</div>
        <div class="isx-fx-block"><h4>After any choice</h4>${forge.effectsHtml("effects", cur.effects, "consumable")}</div>`;
    } else {
      fx = `<div class="isx-fx-block isx-fx-hl">${forge.effectsHtml("effects", cur.effects, "consumable")}</div>`;
    }
    const step3 = `<section class="isx-step isx-step-fx">
      <header class="isx-step-h"><span class="isx-step-n">3</span><h3>Effects applied</h3></header>
      ${fx}
      <p class="isx-consume">Then one <b data-is-live="name">${esc(cur.name || "item")}</b> is used up.</p>
    </section>`;
    return `<div class="isx-scroll isx-pipe" data-is-scroll="center-consumable">${step1}<div class="isx-step-link" aria-hidden="true"></div>${step2}<div class="isx-step-link" aria-hidden="true"></div>${step3}</div>`;
  }

  // ---- Right dock ----
  function renderGameCard(cur) {
    const ch = cur.charges;
    const len = (cur.description || "").length;
    return `<figure class="isx-card">
      <div class="isx-card-stage"><span class="isx-card-halo" aria-hidden="true"></span>${itemSpriteHtml(cur, 2.5)}${ch ? `<span class="isx-charge-badge num" title="Charges">⚡ ${ch.startCharges}/${ch.maxCharges}</span>` : ""}</div>
      <figcaption>
        <div class="isx-card-title"><img src="./assets/ui/${TIER_BALL[cur.tier] || TIER_BALL.GREAT}" alt="${esc(TIER_LABEL[cur.tier] || "")} tier" width="18" height="18" /><b data-is-live="name">${esc(cur.name || "Unnamed item")}</b></div>
        <div class="isx-card-desc" contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="Description players read (click to edit)" data-is-desc-edit data-placeholder="Click to write what players read…">${esc(cur.description)}</div>
        <div class="isx-card-foot"><span>${esc(TIER_LABEL[cur.tier] || "")} · ${KIND_LABEL[cur.kind]}</span><span class="num${len > 200 ? " warn" : ""}" data-is-live="desc-count">${len}/220</span></div>
      </figcaption>
    </figure>
    <div class="isx-bag" aria-label="In the bag">
      <span class="isx-bag-ico">${itemSpriteHtml(cur, 1)}${ch ? `<em class="num">${ch.startCharges}</em>` : ""}</span>
      <b data-is-live="name">${esc(cur.name || "Unnamed item")}</b>
      <span class="num">×${cur.maxStack}</span>
    </div>`;
  }

  function optionSentences(refs) {
    return (refs || []).map(r => forge.sentence(r, "consumable")).filter(Boolean);
  }

  function renderSimulator(cur) {
    const ui = cur.ui || {};
    const lp = ui.listPicker || "none";
    const meta = pickerMeta(lp);
    const picker = ui.partyPicker !== false;
    const filterLabel = (PARTY_FILTERS.find(f => f[0] === (ui.partyFilter || "any")) || PARTY_FILTERS[0])[1];
    let rows = [];
    let effects = optionSentences(cur.effects);
    if (lp === "custom-list") {
      rows = (ui.customOptions || []).map((o, i) => ({
        label: optLabel(cur, i),
        badge: o.description || optionSentences(o.effects)[0] || "",
      }));
      const opt = ui.customOptions?.[selectedChoiceIdx];
      effects = [...optionSentences(opt?.effects), ...optionSentences(cur.effects)];
    } else if (lp !== "none") {
      rows = meta[3].map(label => ({ label, badge: "" }));
    }
    const sel = Math.min(selectedChoiceIdx, Math.max(0, rows.length - 1));
    const head =
      lp === "none"
        ? picker
          ? `Choose a Pokémon · ${filterLabel}`
          : "Applies instantly, no menu"
        : ui.listTitle || defaultMenuTitle(cur);
    return `<section class="isx-sim" aria-label="In-game menu preview">
      <h4 class="isx-dock-h">In-game menu</h4>
      <div class="isx-sim-win">
        <header>${esc(head)}</header>
        ${
          rows.length > 0
            ? `<div class="isx-sim-rows">${rows
                .map(
                  (r, i) =>
                    `<button type="button" class="isx-sim-row${i === sel ? " on" : ""}" data-is-sel-copt="${i}" aria-pressed="${i === sel}"><span class="isx-sim-arrow" aria-hidden="true">${i === sel ? "▸" : ""}</span><b>${esc(r.label)}</b>${r.badge ? `<small>${esc(r.badge)}</small>` : ""}</button>`,
                )
                .join("")}</div>`
            : ""
        }
      </div>
      <div class="isx-sim-out"><h5>${rows.length > 0 ? "This choice will" : "Using it will"}</h5>${
        effects.length > 0
          ? `<ul>${effects.map(s => `<li>${esc(s)}</li>`).join("")}</ul>`
          : '<p class="isx-muted">No effects yet.</p>'
      }</div>
    </section>`;
  }

  function summaryLines(cur) {
    const lines = [];
    if (cur.kind === "held") {
      for (const r of cur.composition || []) {
        lines.push(forge.sentence(r));
      }
      if (cur.consumable) {
        lines.push("Breaks after it triggers once.");
      }
      if (!cur.transferable) {
        lines.push("Can't be moved to another Pokémon.");
      }
      const f = filterSummary(cur);
      if (f !== "Any Pokémon") {
        lines.push(`Only works for: ${f}.`);
      }
    } else if (cur.kind === "passive") {
      for (const r of cur.passiveEffects || []) {
        lines.push(forge.sentence(r, "passive"));
      }
      for (const r of cur.composition || []) {
        lines.push(`Party aura: ${forge.sentence(r)}`);
      }
    } else {
      const ui = cur.ui || {};
      const lp = ui.listPicker || "none";
      lines.push(
        ui.partyPicker === false
          ? "Applies instantly when used."
          : `The player picks a party Pokémon${ui.partyFilter && ui.partyFilter !== "any" ? ` (${(PARTY_FILTERS.find(f => f[0] === ui.partyFilter) || PARTY_FILTERS[0])[1].toLowerCase()} only)` : ""}.`,
      );
      if (lp === "custom-list") {
        (ui.customOptions || []).forEach((o, i) => {
          const fx = optionSentences(o.effects);
          lines.push(`“${optLabel(cur, i)}”: ${fx.length > 0 ? fx.join("; ") : "no effects yet"}.`);
        });
        for (const s of optionSentences(cur.effects)) {
          lines.push(`After any choice: ${s}`);
        }
      } else {
        if (lp !== "none") {
          lines.push(`Then they choose ${pickerMeta(lp)[2]}.`);
        }
        lines.push(...optionSentences(cur.effects));
      }
      lines.push("Used up after one use.");
    }
    if (cur.charges) {
      lines.push(chargeSentence(cur.charges));
    }
    if (cur.maxStack > 1 && cur.kind !== "consumable") {
      lines.push(
        `Stacks up to ${cur.maxStack}×${cur.stackMode && cur.stackMode !== "none" ? ` (${stackLabel(cur).toLowerCase()})` : ", only one copy counts"}.`,
      );
    }
    return lines.filter(Boolean);
  }

  function scopeLabel(cur, scope, i) {
    const n = Number(i) + 1;
    if (scope === "rules") {
      return `Rule ${n}`;
    }
    if (scope === "aura") {
      return `Aura rule ${n}`;
    }
    if (scope === "passive") {
      return `Perk ${n}`;
    }
    if (scope.startsWith("option:")) {
      return `${optLabel(cur, Number(scope.slice(7)))} · effect ${n}`;
    }
    return `Effect ${n}`;
  }

  function collectProblems(cur) {
    const out = itemProblems(cur).map(p => ({ ...p }));
    for (const scope of renderedScopes(cur)) {
      for (const p of forge.problems(scope) || []) {
        out.push({ message: p.message, scope, ruleIndex: p.ruleIndex, fix: "rule" });
      }
    }
    return out;
  }

  function renderChecks(cur) {
    const problems = collectProblems(cur);
    if (problems.length === 0) {
      return '<div class="isx-ready" role="status"><span aria-hidden="true">✓</span> Ready for battle</div>';
    }
    return `<div class="isx-fixes">${problems
      .map(p => {
        const hasRule = p.fix === "rule" && Number.isInteger(p.ruleIndex);
        const prefix = hasRule ? `<b>${esc(scopeLabel(cur, p.scope, p.ruleIndex))}</b> ` : "";
        return p.fix
          ? `<button type="button" class="isx-fix" data-is-fix="${esc(p.fix)}"${hasRule ? ` data-scope="${esc(p.scope)}" data-ri="${p.ruleIndex}"` : ""}><span aria-hidden="true">⚠</span><span>${prefix}${esc(p.message)}</span></button>`
          : `<div class="isx-fix is-static"><span aria-hidden="true">⚠</span><span>${esc(p.message)}</span></div>`;
      })
      .join("")}</div>`;
  }

  function renderPreview(cur) {
    const lines = summaryLines(cur);
    return `${renderGameCard(cur)}
      ${cur.kind === "consumable" ? renderSimulator(cur) : ""}
      <section class="isx-summary"><h4 class="isx-dock-h">In battle</h4>${
        lines.length > 0
          ? `<ul>${lines.map(s => `<li>${esc(s)}</li>`).join("")}</ul>`
          : '<p class="isx-muted">Add rules to see what this item does.</p>'
      }</section>
      <section class="isx-checks"><h4 class="isx-dock-h">Checks</h4>${renderChecks(cur)}</section>`;
  }

  function renderDock(cur) {
    const tab = (id, label) =>
      `<button type="button" role="tab" aria-selected="${dockTab === id}" class="${dockTab === id ? "on" : ""}" data-is-dock="${id}">${label}</button>`;
    let body;
    if (dockTab === "details") {
      body =
        forge.inspectorHtml()
        || '<div class="isx-empty"><b>No rule selected</b><p>Click a rule card to tune its trigger, conditions and effects here.</p></div>';
    } else {
      body = renderPreview(cur);
    }
    return `<div class="isx-dock-tabs" role="tablist" aria-label="Dock">${tab("details", "Rule Details")}${tab("preview", "Live Preview &amp; Checks")}</div>
      <div class="isx-dock-body" data-is-scroll="dock-${dockTab}">${body}</div>`;
  }

  function renderEditor(root) {
    const cur = state[selectedKey];
    if (!ensureForge()) {
      root.innerHTML =
        '<div class="is-v10 isx-home"><p class="isx-empty">The Relic Forge module did not load. Reload the editor to continue.</p></div>';
      return;
    }
    const dirty = !eq(cur, baseline[selectedKey] || null);
    const center = renderCenter(cur);
    const palette = forge.paletteHtml(paletteScope(cur));
    const dock = renderDock(cur);
    const flash = fxFlash;
    fxFlash = false;
    root.innerHTML = `<div class="is-v10 isx-editor${flash ? " isx-fx-flash" : ""}" data-kind="${cur.kind}" style="--tier:${TIER_COLOR[cur.tier] || TIER_COLOR.GREAT}">
      ${renderHeader(cur, dirty)}
      ${renderAiBar(cur)}
      ${renderStrip(cur)}
      <div class="isx-bench">
        <aside class="isx-pal" aria-label="Effect library">${paletteTargetBar(cur)}<div class="isx-pal-body" data-is-scroll="pal-${cur.kind}">${palette}</div></aside>
        <main class="isx-center" aria-label="Item rules">${center}</main>
        <aside class="isx-dock" aria-label="Rule details and live preview">${dock}</aside>
      </div>
      ${renderAtelier(cur)}
      ${toastHtml()}
    </div>`;
  }

  // ---- Home gallery ----
  function renderCustomCard([k, v]) {
    const ch = v.charges;
    const dirty = !eq(v, baseline[k] || null);
    return `<article class="isx-icard" style="--tier:${TIER_COLOR[v.tier] || TIER_COLOR.GREAT}" data-is-open="${esc(k)}" tabindex="0" role="button" aria-label="Edit ${esc(v.name)}">
      <div class="isx-icard-stage"><span class="isx-card-halo" aria-hidden="true"></span>${itemSpriteHtml(v, 2)}${ch ? `<span class="isx-charge-badge num">⚡ ${ch.startCharges}/${ch.maxCharges}</span>` : ""}</div>
      <div class="isx-icard-body">
        <b>${esc(v.name)}</b>
        <div class="isx-icard-meta"><span class="isx-mode-pill" data-kind="${v.kind}">${KIND_LABEL[v.kind]}</span><span class="num">${esc(ruleCountLabel(v))}</span>${dirty ? '<span class="isx-dirty" title="Unsaved changes" role="img" aria-label="Unsaved changes"></span>' : ""}</div>
        <p>${esc(v.description || "No description yet.")}</p>
      </div>
      <div class="isx-icard-acts">
        <button type="button" class="isx-btn isx-gold" data-is-act="edit-item" data-key="${esc(k)}">Edit</button>
        <button type="button" class="isx-btn" data-is-act="dup-item" data-key="${esc(k)}">Duplicate</button>
        <button type="button" class="isx-btn isx-danger" data-is-act="del-item" data-key="${esc(k)}">Delete</button>
      </div>
    </article>`;
  }

  function renderVaultCard(entry) {
    const kind = entry.kind || entry.blueprint?.kind || "held";
    const bp = { ...entry.blueprint, kind };
    return `<article class="isx-vcard" style="--tier:${TIER_COLOR[entry.tier] || TIER_COLOR.GREAT}">
      <div class="isx-vcard-top">
        <span class="isx-vcard-ico">${itemSpriteHtml({ icon: entry.icon, tier: entry.tier || "GREAT", iconTint: entry.iconTint || "" }, 1.5)}</span>
        <div><b>${esc(entry.name)}</b><span>${esc(entry.category || "Item")} · ${KIND_LABEL[kind] || "Held"}</span></div>
      </div>
      <p>${esc(entry.description || "")}</p>
      <div class="isx-vcard-foot"><span class="num">${esc(ruleCountLabel(bp))}</span><button type="button" class="isx-btn isx-gold-ghost" data-is-clone="${esc(entry.id)}">Clone into new item</button></div>
    </article>`;
  }

  function renderHome(root) {
    const entries = visibleEntries();
    const q = listQuery.trim().toLowerCase();
    const mine = entries.filter(
      ([k, v]) =>
        (homeFilter === "all" || v.kind === homeFilter)
        && (!q
          || v.name.toLowerCase().includes(q)
          || k.toLowerCase().includes(q)
          || (v.description || "").toLowerCase().includes(q)),
    );
    const catCounts = new Map();
    for (const e of itemCatalog) {
      const c = e.category || "Other";
      catCounts.set(c, (catCounts.get(c) || 0) + 1);
    }
    const cats = ["All", ...[...catCounts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c)];
    if (!cats.includes(vaultCat)) {
      vaultCat = "All";
    }
    const vq = vaultQuery.trim().toLowerCase();
    const vault = itemCatalog.filter(e => {
      const kind = e.kind || e.blueprint?.kind || "held";
      return (
        (vaultMode === "all" || kind === vaultMode)
        && (vaultCat === "All" || (e.category || "Other") === vaultCat)
        && (!vq || `${e.name} ${e.description || ""} ${(e.tags || []).join(" ")}`.toLowerCase().includes(vq))
      );
    });
    const modeChips = (attr, current, counts) =>
      [["all", "All"], ...KINDS.map(k => [k, KIND_LABEL[k]])]
        .map(
          ([v, l]) =>
            `<button type="button" class="isx-chip${current === v ? " on" : ""}" data-${attr}="${v}" aria-pressed="${current === v}">${l}${counts ? ` <span class="num">${counts[v] ?? 0}</span>` : ""}</button>`,
        )
        .join("");
    const mineCounts = { all: entries.length };
    for (const [, v] of entries) {
      mineCounts[v.kind] = (mineCounts[v.kind] || 0) + 1;
    }
    root.innerHTML = `<div class="is-v10 isx-home">
      <section class="isx-launch" aria-label="Start a new item">${LAUNCH_CARDS.map(
        c => `<button type="button" class="isx-launch-card" data-accent="${c.accent}" data-is-act="new-${c.kind}">
          <span class="isx-launch-ico">${itemSpriteHtml({ icon: c.icon, tier: c.tier }, 2)}</span>
          <span class="isx-launch-txt"><b>${esc(c.title)}</b><span>${esc(c.text)}</span></span>
          <span class="isx-launch-cta" aria-hidden="true">Start →</span>
        </button>`,
      ).join("")}</section>
      <section class="isx-hsec">
        <header class="isx-hsec-h">
          <h2>Your custom items <span class="num">${entries.length}</span></h2>
          <div class="isx-hsec-tools">
            <input type="search" class="isx-search" placeholder="Search your items…" value="${esc(listQuery)}" data-is-search aria-label="Search your items" />
            <div class="isx-chips">${modeChips("is-hfilter", homeFilter, mineCounts)}</div>
          </div>
        </header>
        ${
          mine.length > 0
            ? `<div class="isx-grid">${mine.map(renderCustomCard).join("")}</div>`
            : `<p class="isx-empty">${entries.length > 0 ? "No custom items match this filter." : "No custom items yet. Start from a card above or clone a game item from the Reference Vault below."}</p>`
        }
      </section>
      <section class="isx-hsec isx-vault">
        <header class="isx-hsec-h">
          <h2>Reference Vault <span class="num">${itemCatalog.length}</span></h2>
          <p>Every game item, broken into editable rules. Clone one to start from its icon, tier and rules.</p>
          <div class="isx-hsec-tools">
            <input type="search" class="isx-search" placeholder="Search game items…" value="${esc(vaultQuery)}" data-is-vaultq aria-label="Search game items" />
            <div class="isx-chips">${modeChips("is-vmode", vaultMode, null)}</div>
          </div>
          <div class="isx-chips isx-cat-chips">${cats
            .map(
              c =>
                `<button type="button" class="isx-chip${vaultCat === c ? " on" : ""}" data-is-vcat="${esc(c)}" aria-pressed="${vaultCat === c}">${esc(c)}${c === "All" ? "" : ` <span class="num">${catCounts.get(c)}</span>`}</button>`,
            )
            .join("")}</div>
        </header>
        ${
          vault.length > 0
            ? `<div class="isx-grid isx-vault-grid">${vault.map(renderVaultCard).join("")}</div>`
            : '<p class="isx-empty">No game items match this filter.</p>'
        }
      </section>
      ${toastHtml()}
    </div>`;
  }

  function renderContent(root) {
    wireRoot(root);
    const scroll = captureScroll(root);
    if (view === "home" || !selectedKey || !state[selectedKey]) {
      view = "home";
      renderHome(root);
    } else {
      renderEditor(root);
    }
    restoreScroll(root, scroll);
  }

  /** Refresh text that mirrors a field without re-rendering (keeps the caret and slider drags alive). */
  function liveUpdate(cur) {
    const host = document.querySelector("#content .is-v10");
    if (!host) {
      return;
    }
    const ae = document.activeElement;
    const odds = approxTierProbability(cur);
    const len = (cur.description || "").length;
    const set = (k, v) => {
      for (const n of host.querySelectorAll(`[data-is-live="${k}"]`)) {
        if (n !== ae) {
          n.textContent = v;
        }
      }
    };
    set("name", cur.name || "Unnamed item");
    set("desc-pill", cur.description || "Not written yet");
    set("desc-count", `${len}/220`);
    set("odds", odds.label);
    set("tier-pill", `${fmtNum(cur.weight)} wt · ${odds.short}`);
    set("stack-pill", stackPillText(cur));
    for (const n of host.querySelectorAll('input[data-is-field="weight"]')) {
      if (n !== ae) {
        n.value = String(cur.weight);
      }
    }
    for (const n of host.querySelectorAll("[data-is-desc-edit]")) {
      if (n !== ae) {
        n.textContent = cur.description || "";
      }
    }
    for (const n of host.querySelectorAll('textarea[data-is-field="description"]')) {
      if (n !== ae) {
        n.value = cur.description || "";
      }
    }
  }

  function setNumField(cur, f, raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      return;
    }
    if (f === "weight") {
      cur.weight = Math.max(0, Math.min(1000, n));
    } else if (f === "maxStack") {
      cur.maxStack = Math.max(1, Math.min(99, Math.round(n)));
    } else if (f.startsWith("charges.") && cur.charges) {
      const ch = cur.charges;
      const v = Math.round(n);
      const k = f.slice(8);
      if (k === "maxCharges") {
        ch.maxCharges = Math.max(1, Math.min(99, v || 1));
        ch.startCharges = Math.min(ch.startCharges ?? ch.maxCharges, ch.maxCharges);
        ch.rechargeAmount = Math.min(ch.rechargeAmount ?? 0, ch.maxCharges);
      } else if (k === "startCharges") {
        ch.startCharges = Math.max(0, Math.min(ch.maxCharges, v));
      } else if (k === "rechargeWaves") {
        ch.rechargeWaves = Math.max(0, Math.min(999, v));
      } else if (k === "rechargeAmount") {
        ch.rechargeAmount = Math.max(0, Math.min(ch.maxCharges, v));
      }
    }
  }

  function numFieldValue(cur, f) {
    if (f.startsWith("charges.")) {
      return Number(cur.charges?.[f.slice(8)] ?? 0);
    }
    return Number(cur[f] ?? 0);
  }

  function setKind(cur, kind) {
    const next = normalizeItem({ ...cur, kind }, selectedKey);
    if (kind === "passive" && next.passiveEffects.length === 0 && next.composition.length === 0) {
      next.passiveEffects = [defaultItemEffectRef("passive")];
    }
    state[selectedKey] = next;
    selectedChoiceIdx = 0;
    paletteTarget = defaultPaletteTarget(next);
    lastSelectionSig = "";
    dockTab = "preview";
    forge?.closePopover();
    commit();
  }

  function handleFix(t, cur) {
    const fix = t.dataset.isFix;
    if (fix === "rule") {
      forge.select(t.dataset.scope, Number(t.dataset.ri));
      followSelection();
      dockTab = "details";
      notify();
    } else if (fix === "name") {
      document.querySelector('#content .is-v10 input[data-is-field="name"]')?.focus();
    } else if (fix === "description") {
      dockTab = "preview";
      callbacks.render?.();
      document.querySelector("#content .is-v10 [data-is-desc-edit]")?.focus();
    } else if (fix === "shelf") {
      shelfOpen = true;
      callbacks.render?.();
    }
    return Boolean(cur);
  }

  function handleClick(e) {
    // Never intercept native file input or colour picker clicks
    if (e.target.tagName === "INPUT" && (e.target.type === "file" || e.target.type === "color")) {
      return false;
    }
    if (!e.target.closest?.(".is-v10")) {
      return false;
    }
    if (view === "editor" && forge?.handleClick(e)) {
      followSelection();
      return true;
    }
    const t = e.target.closest(
      "[data-is-open],[data-is-hfilter],[data-is-vmode],[data-is-vcat],[data-is-clone],[data-is-act],[data-is-kind],[data-is-tier],[data-is-toggle],[data-is-stack],[data-is-step],[data-is-type],[data-is-pfilter],[data-is-lpicker],[data-is-ui-set],[data-is-sel-copt],[data-is-pick-icon],[data-is-pick-asset],[data-is-icontab],[data-is-iconcat],[data-is-atbg],[data-is-dock],[data-is-paltarget],[data-is-fix]",
    );
    if (!t) {
      return false;
    }
    const act = t.dataset.isAct;
    if (act === "close-icon-modal") {
      if (e.target === t || t.tagName === "BUTTON") {
        iconModalOpen = false;
        callbacks.render?.();
        return true;
      }
      return false;
    }
    forge?.closePopover();

    // Home gallery
    if (t.dataset.isOpen) {
      openEditor(t.dataset.isOpen);
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isHfilter) {
      homeFilter = t.dataset.isHfilter;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isVmode) {
      vaultMode = t.dataset.isVmode;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isVcat) {
      vaultCat = t.dataset.isVcat;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isClone) {
      cloneCatalogEntry(t.dataset.isClone);
      return true;
    }
    if (act === "new-held" || act === "new-consumable" || act === "new-passive") {
      createBlankItem(act.slice(4));
      return true;
    }
    if (act === "edit-item") {
      openEditor(t.dataset.key);
      callbacks.render?.();
      return true;
    }
    if (act === "dup-item") {
      const src = state[t.dataset.key];
      if (src) {
        const name = `${src.name} Copy`.slice(0, 40);
        const key = uniqueKey(name);
        state[key] = normalizeItem({ ...clone(src), id: key, name }, key);
        openEditor(key);
        showToast(`Duplicated ${src.name}`);
        notify();
      }
      return true;
    }
    if (act === "del-item") {
      const k = t.dataset.key;
      const prev = state[k];
      if (prev) {
        if (Object.hasOwn(baseline, k)) {
          state[k] = null;
        } else {
          delete state[k];
        }
        showToast(`Deleted ${prev.name}`, () => {
          state[k] = prev;
          notify();
        });
        notify();
      }
      return true;
    }
    if (act === "toast-undo") {
      const undo = toast?.undo;
      toast = null;
      clearTimeout(toastTimer);
      if (undo) {
        undo();
      } else {
        callbacks.render?.();
      }
      return true;
    }
    if (act === "back-home") {
      recordChange();
      view = "home";
      iconModalOpen = false;
      callbacks.render?.();
      return true;
    }
    if (act === "trigger-save") {
      recordChange();
      document.getElementById("save")?.click();
      return true;
    }

    const cur = selectedKey ? state[selectedKey] : null;
    if (!cur) {
      return false;
    }

    if (act === "ai-generate") {
      requestAiItem();
      return true;
    }
    if (act === "undo" || act === "redo") {
      stepHistory(act === "undo" ? -1 : 1);
      return true;
    }
    if (act === "show-preview") {
      dockTab = "preview";
      callbacks.render?.();
      return true;
    }
    if (act === "toggle-shelf") {
      shelfOpen = !shelfOpen;
      descPopOpen = false;
      callbacks.render?.();
      return true;
    }
    if (act === "toggle-desc") {
      descPopOpen = !descPopOpen;
      recordChange();
      callbacks.render?.();
      if (descPopOpen) {
        document.querySelector('#content .is-v10 textarea[data-is-field="description"]')?.focus();
      }
      return true;
    }
    if (t.dataset.isDock) {
      dockTab = t.dataset.isDock;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isPaltarget) {
      paletteTarget = t.dataset.isPaltarget;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isFix) {
      return handleFix(t, cur);
    }

    // Icon & Recolor Atelier
    if (act === "open-icon-modal") {
      iconModalOpen = true;
      iconUploadStatus = "";
      initRecolorFromItem(cur);
      return true;
    }
    if (act === "publish-er-asset") {
      publishIcon(cur);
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
      if (recolorHasEdits() && recolorState.previewDataUrl) {
        cur.customIconDataUrl = recolorState.previewDataUrl;
        cur.customIconUrl = "";
        cur.iconTint = "";
        saveSharedAsset(`${cur.name || cur.icon} (Recolored)`, recolorState.previewDataUrl);
      }
      iconModalOpen = false;
      commit();
      return true;
    }
    if (t.dataset.isIcontab) {
      iconTab = t.dataset.isIcontab;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isIconcat) {
      iconCat = t.dataset.isIconcat;
      iconQuery = "";
      callbacks.render?.();
      return true;
    }
    if (act === "clear-iconq") {
      iconQuery = "";
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isAtbg) {
      atelierBg = t.dataset.isAtbg;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isPickIcon) {
      cur.icon = t.dataset.isPickIcon;
      cur.customIconDataUrl = "";
      cur.customIconUrl = "";
      cur.iconTint = "";
      recordChange();
      callbacks.onChange?.();
      initRecolorFromItem(cur);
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
        recordChange();
        callbacks.onChange?.();
        initRecolorFromItem(cur);
      }
      return true;
    }

    // Item settings
    if (t.dataset.isKind) {
      if (t.dataset.isKind !== cur.kind) {
        setKind(cur, t.dataset.isKind);
      }
      return true;
    }
    if (t.dataset.isTier) {
      cur.tier = t.dataset.isTier;
      commit();
      return true;
    }
    if (t.dataset.isStack) {
      cur.stackMode = t.dataset.isStack;
      commit();
      return true;
    }
    if (t.dataset.isStep) {
      const f = t.dataset.isStep;
      setNumField(cur, f, numFieldValue(cur, f) + Number(t.dataset.d || 0));
      commit();
      return true;
    }
    if (t.dataset.isType) {
      cur.speciesFilter = cur.speciesFilter || { species: [], types: [], notFullyEvolved: false };
      const types = new Set(cur.speciesFilter.types || []);
      if (types.has(t.dataset.isType)) {
        types.delete(t.dataset.isType);
      } else {
        types.add(t.dataset.isType);
      }
      cur.speciesFilter.types = FALLBACK_TYPES.filter(x => types.has(x));
      commit();
      return true;
    }
    if (t.dataset.isToggle) {
      const f = t.dataset.isToggle;
      if (f === "atcharge") {
        atelierCharge = !atelierCharge;
        callbacks.render?.();
        return true;
      }
      if (f === "transferable" || f === "consumable") {
        cur[f] = !cur[f];
      } else if (f === "nfe") {
        cur.speciesFilter = cur.speciesFilter || { species: [], types: [], notFullyEvolved: false };
        cur.speciesFilter.notFullyEvolved = !cur.speciesFilter.notFullyEvolved;
      } else if (f === "charges") {
        if (cur.charges) {
          cur.charges = undefined;
        } else {
          cur.charges = {
            maxCharges: 3,
            startCharges: 3,
            rechargeWaves: 10,
            rechargeAmount: 0,
            drainOnSteal: false,
            resetScope: "never",
          };
        }
      } else if (f === "drainOnSteal" && cur.charges) {
        cur.charges.drainOnSteal = !cur.charges.drainOnSteal;
      } else if (f === "aura") {
        if (auraOn(cur)) {
          auraForced.delete(selectedKey);
          paletteTarget = "passive";
          const removed = cur.composition.splice(0).length;
          if (removed > 0) {
            showToast(`Removed ${plural(removed, "aura rule")}`, () => {
              auraForced.add(selectedKey);
              stepHistory(-1);
            });
          }
        } else {
          auraForced.add(selectedKey);
          paletteTarget = "aura";
        }
      }
      commit();
      return true;
    }

    // Consumable pipeline
    if (t.dataset.isUiSet) {
      cur.ui = cur.ui || {};
      cur.ui[t.dataset.isUiSet] = t.dataset.v === "1";
      commit();
      return true;
    }
    if (t.dataset.isPfilter) {
      cur.ui = cur.ui || {};
      cur.ui.partyFilter = t.dataset.isPfilter;
      commit();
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
            description: "",
            effects: [defaultItemEffectRef("consumable", "none")],
          },
        ];
      }
      if (nextPicker !== "custom-list" && (cur.effects?.length ?? 0) === 0) {
        cur.effects = [defaultItemEffectRef("consumable", nextPicker)];
      }
      selectedChoiceIdx = 0;
      paletteTarget = defaultPaletteTarget(cur);
      commit();
      return true;
    }
    if (t.dataset.isSelCopt !== undefined) {
      selectedChoiceIdx = Number(t.dataset.isSelCopt);
      fxFlash = true;
      callbacks.render?.();
      return true;
    }
    if (act === "add-copt") {
      cur.ui.customOptions = cur.ui.customOptions || [];
      const n = cur.ui.customOptions.length + 1;
      cur.ui.customOptions.push({
        id: `opt-${Date.now().toString(36)}`,
        label: `Option ${n}`,
        description: "",
        effects: [defaultItemEffectRef("consumable", "none")],
      });
      selectedChoiceIdx = n - 1;
      paletteTarget = "option";
      commit();
      return true;
    }
    if (act === "rm-copt") {
      cur.ui.customOptions.splice(Number(t.dataset.oi), 1);
      selectedChoiceIdx = Math.max(0, Math.min(selectedChoiceIdx, cur.ui.customOptions.length - 1));
      commit();
      return true;
    }
    return false;
  }

  function handleInput(e) {
    if (isRendering) {
      return true;
    }
    const el = e.target;
    if (!el?.closest?.(".is-v10")) {
      return false;
    }
    if (view === "editor" && forge && (e.type === "change" ? forge.handleChange(e) : forge.handleInput(e))) {
      return true;
    }
    const isCommit = e.type === "change";
    if (el.dataset.isAiprompt !== undefined) {
      aiState.prompt = el.value;
      return true;
    }
    if (el.dataset.isSearch !== undefined || el.dataset.isVaultq !== undefined || el.dataset.isIconq !== undefined) {
      if (!isCommit) {
        if (el.dataset.isSearch === undefined && el.dataset.isVaultq === undefined) {
          iconQuery = el.value;
        } else if (el.dataset.isSearch === undefined) {
          vaultQuery = el.value;
        } else {
          listQuery = el.value;
        }
        preserveFocusAndRender();
      }
      return true;
    }
    if (el.dataset.isSwapColor || el.dataset.isHsl) {
      if (el.dataset.isSwapColor) {
        recolorState.swaps[el.dataset.isSwapColor] = el.value;
      } else {
        recolorState[el.dataset.isHsl] = Number(el.value);
        const b = el.closest("label")?.querySelector("b");
        if (b) {
          b.textContent = el.dataset.isHsl === "hue" ? `${recolorState.hue}°` : `${recolorState[el.dataset.isHsl]}%`;
        }
      }
      renderRecolorCanvas();
      const img = document.querySelector("#content .is-v10 .isx-at-img");
      if (img && recolorState.previewDataUrl) {
        img.src = recolorState.previewDataUrl;
      }
      return true;
    }

    const cur = selectedKey ? state[selectedKey] : null;
    if (!cur) {
      return false;
    }
    if (el.dataset.isUploadIcon !== undefined) {
      if (isCommit && el.files?.[0]) {
        readIconFile(el.files[0]);
      }
      return true;
    }
    if (el.dataset.isDescEdit !== undefined) {
      let text = String(el.innerText || "").replace(/\s*\n\s*/g, " ");
      if (text.length > 220) {
        text = text.slice(0, 220);
        el.textContent = text;
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      cur.description = text;
      liveUpdate(cur);
      callbacks.onChange?.();
      return true;
    }
    if (el.dataset.isField) {
      const f = el.dataset.isField;
      if (f === "weight" || f === "maxStack") {
        setNumField(cur, f, el.value);
      } else if (f === "name" || f === "description") {
        cur[f] = String(el.value || "").slice(0, f === "name" ? 40 : 220);
      } else if (f.startsWith("charges.")) {
        setNumField(cur, f, el.value);
      }
      if (isCommit) {
        commitSoft();
      } else {
        liveUpdate(cur);
        callbacks.onChange?.();
      }
      return true;
    }
    if (el.dataset.isChargeReset !== undefined) {
      if (isCommit && cur.charges) {
        cur.charges.resetScope = RESET_SCOPE_IDS.includes(el.value) ? el.value : "never";
        commit();
      }
      return true;
    }
    if (el.dataset.isSfilter) {
      cur.speciesFilter = cur.speciesFilter || { species: [], types: [], notFullyEvolved: false };
      cur.speciesFilter[el.dataset.isSfilter] = String(el.value || "")
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);
      if (isCommit) {
        commitSoft();
      } else {
        callbacks.onChange?.();
      }
      return true;
    }
    if (el.dataset.isUi) {
      cur.ui = cur.ui || {};
      cur.ui[el.dataset.isUi] = el.value;
      if (isCommit) {
        commitSoft();
      } else {
        callbacks.onChange?.();
      }
      return true;
    }
    if (el.dataset.isCopt !== undefined) {
      const opt = cur.ui?.customOptions?.[Number(el.dataset.isCopt)];
      if (opt && el.dataset.cfield) {
        opt[el.dataset.cfield] = el.value;
        if (isCommit) {
          commitSoft();
        } else {
          callbacks.onChange?.();
        }
      }
      return true;
    }
    return false;
  }

  // ---- Event wiring that app.js does not route (drag & drop, blur, keyboard) ----
  const inStudio = e => Boolean(e.target?.closest?.(".is-v10"));

  function wireRoot(root) {
    if (wiredRoot === root) {
      return;
    }
    wiredRoot = root;
    root.addEventListener("dragstart", e => {
      if (inStudio(e) && view === "editor") {
        forge?.handleDragStart(e);
      }
    });
    root.addEventListener("dragover", e => {
      if (!inStudio(e)) {
        return;
      }
      const dz = e.target.closest("[data-is-dropzone]");
      if (dz) {
        e.preventDefault();
        dz.classList.add("drag");
        return;
      }
      if (view === "editor") {
        forge?.handleDragOver(e);
      }
    });
    root.addEventListener("dragleave", e => {
      const dz = e.target.closest?.("[data-is-dropzone]");
      if (dz && !dz.contains(e.relatedTarget)) {
        dz.classList.remove("drag");
      }
    });
    root.addEventListener("drop", e => {
      if (!inStudio(e)) {
        return;
      }
      const dz = e.target.closest("[data-is-dropzone]");
      if (dz) {
        e.preventDefault();
        dz.classList.remove("drag");
        const file = e.dataTransfer?.files?.[0];
        if (file) {
          readIconFile(file);
        }
        return;
      }
      if (view === "editor") {
        forge?.handleDrop(e);
      }
    });
    root.addEventListener("dragend", e => {
      if (inStudio(e) && view === "editor") {
        forge?.handleDragEnd(e);
      }
    });
    root.addEventListener("focusout", e => {
      if (inStudio(e) && e.target?.dataset?.isDescEdit !== undefined) {
        commitSoft();
      }
    });
  }

  document.addEventListener(
    "pointerdown",
    () => {
      pointerIsDown = true;
    },
    true,
  );
  document.addEventListener(
    "pointerup",
    () => {
      pointerIsDown = false;
      if (pendingRender) {
        pendingRender = false;
        setTimeout(() => notify(), 0);
      }
    },
    true,
  );

  document.addEventListener("keydown", e => {
    const host = document.querySelector("#content .is-v10");
    if (!host) {
      return;
    }
    const t = e.target;
    const inHost = host.contains(t) || t === document.body || t === document.documentElement;
    if (!inHost && isEditable(t)) {
      return;
    }
    if (view === "editor" && forge?.handleKeydown(e)) {
      return;
    }
    if (!inHost) {
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (view === "editor" && mod && !e.altKey && (key === "z" || key === "y")) {
      if (isEditable(t)) {
        return;
      }
      e.preventDefault();
      stepHistory(key === "y" || e.shiftKey ? 1 : -1);
      return;
    }
    if (e.key === "Escape") {
      if (iconModalOpen) {
        iconModalOpen = false;
      } else if (descPopOpen) {
        descPopOpen = false;
        recordChange();
      } else if (shelfOpen) {
        shelfOpen = false;
      } else {
        return;
      }
      e.preventDefault();
      notify();
      return;
    }
    if (e.key === "Enter" && t?.dataset?.isAiprompt !== undefined) {
      e.preventDefault();
      aiState.prompt = t.value;
      requestAiItem();
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && t?.dataset?.isOpen && t.getAttribute("role") === "button") {
      e.preventDefault();
      openEditor(t.dataset.isOpen);
      callbacks.render?.();
    }
  });

  window.erItemStudio = {
    mergeErAssetsIcons(entries) {
      mergeErAssetsIcons(entries);
    },
    init(opts = {}) {
      workerUrl = opts.workerUrl || workerUrl;
      onItemIconPublished = opts.onItemIconPublished || onItemIconPublished;
      if (Array.isArray(opts.erAssetsIcons)) {
        mergeErAssetsIcons(opts.erAssetsIcons);
      }
      itemVocab = opts.itemVocabulary || null;
      itemCatalog = Array.isArray(opts.itemCatalog?.items) ? opts.itemCatalog.items : [];
      aiEndpoint = String(opts.aiEndpoint || "");
      aiState = freshAiState();
      movesList = Array.isArray(opts.moves) ? opts.moves : [];
      forgeOpts = opts;
      forge = null;
      callbacks = opts.callbacks || {};
      state = {};
      const src = opts.items && typeof opts.items === "object" ? opts.items : {};
      for (const [k, v] of Object.entries(src)) {
        if (v && typeof v === "object") {
          state[k] = normalizeItem(v, k);
        }
      }
      baseline = clone(state);
      history.clear();
      auraForced.clear();
      selectedKey = visibleEntries()[0]?.[0] || null;
      view = "home";
      loadSharedAssets();
      ensureForge();
    },
    setAbilities(abilities) {
      forgeOpts = { ...forgeOpts, abilities };
      forge = null;
      ensureForge();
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
      openEditor(key);
      return true;
    },
    applyExternalEntry(key, val) {
      if (!key) {
        return;
      }
      if (val === null || val === undefined) {
        delete state[key];
        delete baseline[key];
      } else {
        state[key] = clone(val);
        baseline[key] = clone(val);
      }
      callbacks.onChange?.();
      callbacks.render?.();
    },
    applyDelta(delta) {
      if (!delta || typeof delta !== "object") {
        return;
      }
      for (const [key, val] of Object.entries(delta)) {
        if (val === null || val === undefined) {
          delete state[key];
        } else {
          state[key] = clone(val);
        }
      }
      callbacks.onChange?.();
      callbacks.render?.();
    },
    getCatalog() {
      return state;
    },
    getBaselineMap() {
      return clone(baseline);
    },
    markSaved() {
      for (const key of Object.keys(state)) {
        if (state[key] === null || state[key] === undefined) {
          delete state[key];
        }
      }
      baseline = clone(state);
      callbacks.onChange?.();
      callbacks.render?.();
    },
  };
})();
