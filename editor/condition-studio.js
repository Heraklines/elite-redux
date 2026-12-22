/*
 * Conditions Studio — Weather, Terrain, Status (Primary & Volatile) &
 * Field/Side Hazard (Entry Hazard, Side Screen, Field Room) Studio
 * with live Battle-Stage VFX Atelier, V2 Composition Rules, Cross-Studio
 * Parameter Sync, and Multi-Turn AI Condition Forger.
 */
(() => {
  const RAW_ASSETS = "https://assets.pkex.uk";
  const POKEAPI_SPRITE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";

  const ALL_TYPES = [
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
    "STELLAR",
  ];
  const ALL_STATS = ["ATK", "DEF", "SPATK", "SPDEF", "SPD"];
  const AMBIENT_SPRITES = [
    { id: "none", label: "None" },
    { id: "fog_horizontal", label: "Drifting Fog (Horiz)" },
    { id: "fog_diagonal", label: "Slanted Mist (Diag)" },
    { id: "rain", label: "Rain Streaks" },
    { id: "snow0", label: "Snow Flurries" },
    { id: "snow1", label: "Heavy Blizzard" },
    { id: "sandstorm", label: "Sandstorm Grit" },
    { id: "ash", label: "Volcanic Ash / Embers" },
    { id: "bubble", label: "Floating Bubbles / Spores" },
    { id: "cloud", label: "Rolling Storm Clouds" },
    { id: "custom", label: "Custom Uploaded PNG" },
  ];
  const COMMON_ANIMS = [
    "SUNNY",
    "RAIN",
    "SANDSTORM",
    "HAIL",
    "SNOW",
    "WIND",
    "HEAVY_RAIN",
    "HARSH_SUN",
    "STRONG_WINDS",
    "FOG",
    "MISTY_TERRAIN",
    "ELECTRIC_TERRAIN",
    "GRASSY_TERRAIN",
    "PSYCHIC_TERRAIN",
    "POISON",
    "TOXIC",
    "PARALYSIS",
    "SLEEP",
    "FROZEN",
    "BURN",
    "CONFUSION",
    "ATTRACT",
    "CURSE",
    "CURSE_NO_GHOST",
    "LEECH_SEED",
    "SALT_CURE",
    "POWDER",
    "FIRE_SPIN",
    "WHIRLPOOL",
    "SAND_TOMB",
    "MAGMA_STORM",
    "INFESTATION",
    "PROTECT",
    "HEALTH_UP",
  ];
  const RECOLOR_THEMES = [
    { id: "orig", label: "Original", spec: {} },
    {
      id: "blood",
      label: "Blood Moon",
      spec: { tint: "#ff2a55", hue: -20, saturate: 1.7, brightness: 1.05, additive: true },
    },
    {
      id: "emerald",
      label: "Emerald Plasma",
      spec: { tint: "#10b981", hue: 95, saturate: 1.6, brightness: 1.15, additive: true },
    },
    {
      id: "void",
      label: "Cosmic Void",
      spec: { tint: "#a855f7", hue: 140, saturate: 1.7, brightness: 1.0, invert: true, additive: true },
    },
    {
      id: "frost",
      label: "Frostfire Cyan",
      spec: { tint: "#38bdf8", hue: 175, saturate: 1.5, brightness: 1.2, additive: true },
    },
    {
      id: "solar",
      label: "Solar Gold",
      spec: { tint: "#f59e0b", hue: 25, saturate: 1.6, brightness: 1.2, additive: true },
    },
    { id: "toxic", label: "Toxic Neon", spec: { tint: "#84cc16", hue: 75, saturate: 2.0, brightness: 1.15 } },
    {
      id: "obsidian",
      label: "Obsidian Eclipse",
      spec: { tint: "#6366f1", hue: -120, saturate: 1.3, brightness: 0.72, invert: true },
    },
  ];

  const KIND_META = {
    weather: { icon: "🌩️", label: "Weather", accent: "#38bdf8" },
    terrain: { icon: "🌋", label: "Terrain", accent: "#10b981" },
    status: { icon: "☠️", label: "Status", accent: "#c084fc" },
    hazard: { icon: "🛡️", label: "Hazard / Field", accent: "#f59e0b" },
  };

  const AI_WACKY_CHIPS = [
    {
      label: "Blood Moon Weather",
      kind: "weather",
      prompt:
        "Blood Moon weather (5 turns): boosts Ghost & Dark moves 1.3x, weakens Fairy 0.7x, Weather Ball becomes Ghost, crimson drifting fog with glowing red ash particles and a crimson screen wash, plus a V2 rule raising critical-hit stage by +1.",
    },
    {
      label: "Magma Field Terrain",
      kind: "terrain",
      prompt:
        "Magma Field terrain (5 turns): grounded Fire moves 1.3x, deals 1/16 max HP burn chip at turn end to grounded non-Fire Pokemon, glowing lava orange floor (#ff4500) with rising embers.",
    },
    {
      label: "Blight Status",
      kind: "status",
      prompt:
        "Blight primary status: Poison & Steel types are immune, deals escalating 1/16 max HP chip per turn like Toxic, lowers Sp. Atk to 0.75x, violet HUD pill [BLIGHT], subtle purple sprite tint, recolored Toxic/Hex trigger anim.",
    },
    {
      label: "Shattered Volatile",
      kind: "status",
      prompt:
        "Shattered stackable volatile status (up to 3 stacks, persists on switch): cuts Defense 0.85x per stack, negates positive stat stages, icy cyan [SHAT] badge, recolored Ice Shard/Curse VFX.",
    },
    {
      label: "Glass Shards Hazard",
      kind: "hazard",
      prompt:
        "Glass Shards entry hazard (up to 3 layers): deals 1/8, 1/6, 1/4 switch-in damage scaled by Ice type effectiveness, drops switch-in Speed by -1, absorbed by Steel types, clearable by Rapid Spin & Defog.",
    },
    {
      label: "Zero-G Room",
      kind: "hazard",
      prompt:
        "Zero-G Chamber field room (5 turns, toggleable on reuse): cuts incoming Physical damage to 0.8x, boosts Speed 1.25x, floating cosmic snow/bubble particles tinted indigo with subtle deep-violet wash.",
    },
  ];

  const STARTER_ARCHETYPES = [
    {
      name: "Blood Moon",
      slug: "blood-moon",
      kind: "weather",
      description: "An eerie crimson eclipse empowers Ghost and Dark attacks while weakening Fairy moves.",
      weather: {
        defaultTurns: 5,
        immutable: false,
        typeMultipliers: { GHOST: 1.3, DARK: 1.3, FAIRY: 0.7 },
        weatherBallType: "GHOST",
        messages: {
          start: "A crimson Blood Moon rose over the battlefield!",
          lapse: "The Blood Moon casts an ominous crimson glare.",
          clear: "The Blood Moon receded behind the clouds.",
        },
      },
      vfx: {
        animSourceKind: "common",
        commonAnim: "FOG",
        animRecolor: { tint: "#ff2a55", saturate: 1.6, additive: true },
        ambientSprite: "ash",
        ambientTint: "#ff335c",
        ambientAlpha: 0.55,
        ambientScrollX: 0.45,
        ambientScrollY: -0.35,
        ambientScale: 1.1,
        ambientAdditive: true,
        screenWashColor: "#5c071b",
        screenWashAlpha: 0.22,
      },
      composition: [],
    },
    {
      name: "Acid Rain",
      slug: "acid-rain",
      kind: "weather",
      description: "Corrosive rain empowers Poison moves and burns non-Poison, non-Steel Pokémon each turn.",
      weather: {
        defaultTurns: 5,
        typeMultipliers: { POISON: 1.3, WATER: 1.15 },
        endTurnDamageFraction: 0.0625,
        damageImmuneTypes: ["POISON", "STEEL"],
        weatherBallType: "POISON",
        messages: {
          start: "Corrosive Acid Rain began to pour!",
          lapse: "Acid Rain pelts the battlefield.",
          damage: "{{pokemon}} is scorched by the Acid Rain!",
          clear: "The Acid Rain stopped.",
        },
      },
      vfx: {
        animSourceKind: "common",
        commonAnim: "RAIN",
        animRecolor: { tint: "#84cc16", hue: 75, saturate: 1.9 },
        ambientSprite: "rain",
        ambientTint: "#a3e635",
        ambientAlpha: 0.52,
        ambientScrollX: -0.9,
        ambientScrollY: 2.2,
        ambientScale: 1,
        screenWashColor: "#1d3808",
        screenWashAlpha: 0.18,
      },
      composition: [],
    },
    {
      name: "Magma Field",
      slug: "magma-field",
      kind: "terrain",
      description: "Molten rock boosts grounded Fire moves by 30% and sears non-Fire grounded foes each turn.",
      terrain: {
        defaultTurns: 5,
        groundedOnly: true,
        typeMultipliers: { FIRE: 1.3 },
        endTurnDamageFraction: 0.0625,
        damageImmuneTypes: ["FIRE"],
        terrainPulseType: "FIRE",
        messages: {
          start: "Molten magma erupted across the battlefield!",
          damage: "{{pokemon}} is seared by the Magma Field!",
          clear: "The Magma Field cooled and hardened.",
        },
      },
      vfx: {
        animSourceKind: "common",
        commonAnim: "MAGMA_STORM",
        animRecolor: { tint: "#ff5500", saturate: 1.5, additive: true },
        ambientSprite: "ash",
        ambientTint: "#ff7828",
        ambientAlpha: 0.45,
        ambientScrollX: 0.2,
        ambientScrollY: -0.7,
        ambientScale: 1,
        ambientAdditive: true,
        groundColor: "#e84a18",
        screenWashColor: "#4a1204",
        screenWashAlpha: 0.14,
      },
      composition: [],
    },
    {
      name: "Aether Sanctuary",
      slug: "aether-sanctuary",
      kind: "terrain",
      description:
        "Sacred emerald ground restores 1/16 HP per turn and shields grounded Pokémon from all status ailments.",
      terrain: {
        defaultTurns: 5,
        groundedOnly: true,
        typeMultipliers: { FAIRY: 1.2 },
        immuneStatuses: ["ALL"],
        endTurnDamageFraction: -0.0625,
        terrainPulseType: "FAIRY",
        messages: {
          start: "An Aether Sanctuary blossomed beneath the battlefield!",
          heal: "{{pokemon}} was bathed in Aether Sanctuary's light!",
          block: "{{pokemon}} is shielded by Aether Sanctuary!",
          clear: "The Aether Sanctuary faded away.",
        },
      },
      vfx: {
        animSourceKind: "common",
        commonAnim: "GRASSY_TERRAIN",
        animRecolor: { tint: "#34d399", saturate: 1.4, brightness: 1.15, additive: true },
        ambientSprite: "bubble",
        ambientTint: "#6ee7b7",
        ambientAlpha: 0.4,
        ambientScrollX: 0.15,
        ambientScrollY: -0.45,
        ambientScale: 1.1,
        ambientAdditive: true,
        groundColor: "#14b882",
      },
      composition: [],
    },
    {
      name: "Blight",
      slug: "blight",
      kind: "status",
      description: "Wasting affliction that saps Sp. Atk by 25% and deals escalating wither damage each turn.",
      status: {
        mode: "primary",
        immuneTypes: ["POISON", "STEEL"],
        endTurnDamageFraction: 0.0625,
        escalatingDamage: true,
        statMultipliers: { SPATK: 0.75 },
        catchRateMultiplier: 1.75,
        messages: {
          obtain: "{{pokemon}} was struck by Blight!",
          tick: "{{pokemon}} withers from Blight!",
          cure: "{{pokemon}} was cleansed of Blight!",
        },
      },
      vfx: {
        animSourceKind: "common",
        commonAnim: "TOXIC",
        animRecolor: { tint: "#a855f7", hue: -40, saturate: 1.7 },
        ambientSprite: "none",
        badgeLabel: "BLIGHT",
        badgeColor: "#f3e8ff",
        badgeBgColor: "#6b21a8",
        spriteTint: "#a855f7",
        spriteTintAlpha: 0.28,
      },
      composition: [],
    },
    {
      name: "Shattered",
      slug: "shattered",
      kind: "status",
      description: "Stackable crystalline fracture (up to 3×) that lowers Defense per stack and negates stat boosts.",
      status: {
        mode: "volatile",
        immuneTypes: ["STEEL"],
        persistsOnSwitch: true,
        maxStacks: 3,
        statMultipliers: { DEF: 0.85 },
        negatesStatStages: true,
        messages: {
          obtain: "{{pokemon}}'s defenses were Shattered!",
          cure: "{{pokemon}}'s defenses mended!",
        },
      },
      vfx: {
        animSourceKind: "common",
        commonAnim: "CURSE",
        animRecolor: { tint: "#38bdf8", hue: 165, saturate: 1.6, additive: true },
        ambientSprite: "none",
        badgeLabel: "SHAT",
        badgeColor: "#e0f2fe",
        badgeBgColor: "#0369a1",
        spriteTint: "#38bdf8",
        spriteTintAlpha: 0.24,
      },
      composition: [],
    },
    {
      name: "Glass Shards",
      slug: "glass-shards",
      kind: "hazard",
      description: "Razor crystal shards (up to 3 layers) dealing Ice-scaled switch-in damage and slowing foes.",
      hazard: {
        scope: "entry-hazard",
        maxLayers: 3,
        groundedOnly: true,
        clearableByRapidSpin: true,
        clearableByDefog: true,
        switchInDamageFractions: [0.125, 0.1667, 0.25],
        switchInDamageType: "ICE",
        switchInStatChanges: { SPD: -1 },
        absorbedByTypes: ["STEEL"],
        messages: {
          start: "Razor-sharp Glass Shards scattered across the ground!",
          trigger: "{{pokemon}} was shredded by the Glass Shards!",
          end: "The Glass Shards shattered into dust!",
        },
      },
      vfx: {
        animSourceKind: "common",
        commonAnim: "HAIL",
        animRecolor: { tint: "#7dd3fc", brightness: 1.2, additive: true },
        ambientSprite: "none",
        badgeLabel: "SHARD",
        badgeColor: "#e0f2fe",
        badgeBgColor: "#0284c7",
      },
      composition: [],
    },
    {
      name: "Astral Veil",
      slug: "astral-veil",
      kind: "hazard",
      description:
        "A shimmering side barrier that reduces incoming Physical & Special damage and boosts allies' Speed.",
      hazard: {
        scope: "side-screen",
        defaultTurns: 5,
        clearableByDefog: true,
        incomingPhysicalMult: 0.7,
        incomingSpecialMult: 0.7,
        speedMult: 1.25,
        messages: {
          start: "An Astral Veil shimmered around the team!",
          end: "The Astral Veil dissolved.",
        },
      },
      vfx: {
        animSourceKind: "common",
        commonAnim: "PROTECT",
        animRecolor: { tint: "#f5d683", saturate: 1.5, additive: true },
        ambientSprite: "none",
        badgeLabel: "VEIL",
        badgeColor: "#fef3c7",
        badgeBgColor: "#92400e",
      },
      composition: [],
    },
    {
      name: "Zero-G Chamber",
      slug: "zero-g-chamber",
      kind: "hazard",
      description:
        "A cosmic low-gravity field room (toggleable) that softens physical impacts and accelerates all battlers.",
      hazard: {
        scope: "field-room",
        defaultTurns: 5,
        toggleOnReuse: true,
        incomingPhysicalMult: 0.8,
        speedMult: 1.25,
        messages: {
          start: "Gravity vanished inside the Zero-G Chamber!",
          end: "Gravity returned to normal.",
        },
      },
      vfx: {
        animSourceKind: "common",
        commonAnim: "PSYCHIC_TERRAIN",
        animRecolor: { tint: "#818cf8", hue: 145, saturate: 1.6, additive: true },
        ambientSprite: "snow0",
        ambientTint: "#a5b4fc",
        ambientAlpha: 0.42,
        ambientScrollX: 0.12,
        ambientScrollY: -0.35,
        ambientScale: 1.25,
        ambientAdditive: true,
        screenWashColor: "#1e1b4b",
        screenWashAlpha: 0.2,
        badgeLabel: "0-G",
        badgeColor: "#e0e7ff",
        badgeBgColor: "#3730a3",
      },
      composition: [],
    },
  ];

  const state = {
    baseline: {},
    current: {},
    selectedSlug: null,
    filterKind: "all",
    search: "",
    moves: [],
    movesById: new Map(),
    vocabulary: null,
    blocks: null,
    gates: null,
    cbModel: null,
    aiEndpoint: "",
    callbacks: {},
    getCrossStudioCatalogs: () => ({}),
    // Multi-turn AI state
    aiPrompt: "",
    aiKindHint: "",
    aiBusy: false,
    aiStatus: "",
    aiError: "",
    aiAbort: null,
    aiHistory: [], // [{role, content}]
    aiUndoSnapshot: null,
    // VFX Picker modal state
    vfxPickerOpen: false,
    vfxPickerSearch: "",
    // Live battle-stage animation cache
    imgCache: new Map(),
    animJsonCache: new Map(),
    stageRaf: 0,
    stageScrollX: 0,
    stageScrollY: 0,
    stagePlayFrame: -1,
    stagePlayTick: 0,
    stageLastMs: 0,
  };

  const esc = s =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const clone = v => JSON.parse(JSON.stringify(v));

  function slugify(text) {
    return (
      String(text || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 44) || "custom-condition"
    );
  }

  function canonicalEnumKey(kind, slug, statusMode) {
    const core =
      String(slug || "custom")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 34) || "CUSTOM";
    if (kind === "status" && statusMode === "volatile") {
      return core.startsWith("ER_CUSTOM_STATUS_") ? core : `ER_CUSTOM_STATUS_${core}`;
    }
    if (kind === "hazard") {
      return core.startsWith("ER_CUSTOM_ARENA_") ? core : `ER_CUSTOM_ARENA_${core}`;
    }
    return core;
  }

  function nextFreeId(kind) {
    const used = new Set(
      Object.values(state.current)
        .filter(c => c && c.kind === kind && (kind !== "status" || c.status?.mode !== "volatile"))
        .map(c => Number(c.id))
        .filter(Number.isInteger),
    );
    for (let id = 100; id <= 999; id++) {
      if (!used.has(id)) {
        return id;
      }
    }
    return 100;
  }

  function uniqueSlug(base) {
    const clean = slugify(base);
    if (!state.current[clean]) {
      return clean;
    }
    for (let i = 2; i < 999; i++) {
      const cand = `${clean.slice(0, 40)}-${i}`;
      if (!state.current[cand]) {
        return cand;
      }
    }
    return `${clean}-${Date.now() % 10000}`;
  }

  function buildCbModel() {
    if (!window.erCompositionBuilder || !state.vocabulary) {
      return null;
    }
    state.cbModel = window.erCompositionBuilder.createModel(state.vocabulary, state.blocks, state.gates, {
      moveNames: state.moves.map(m => m.name),
    });
    return state.cbModel;
  }

  function notifyChange() {
    state.callbacks.onCatalogChange?.(state.current);
    state.callbacks.onChange?.();
    buildCbModel();
  }

  function rerender() {
    const root = document.getElementById("content");
    if (root && document.querySelector('.pillar-btn.active[data-tab="conditions"]')) {
      renderContent(root);
    } else {
      state.callbacks.render?.();
    }
  }

  function getSelected() {
    return state.selectedSlug && state.current[state.selectedSlug] ? state.current[state.selectedSlug] : null;
  }

  function isEntryDirty(slug) {
    return JSON.stringify(state.current[slug] ?? null) !== JSON.stringify(state.baseline[slug] ?? null);
  }

  function dirtyCount() {
    const keys = new Set([...Object.keys(state.baseline), ...Object.keys(state.current)]);
    let n = 0;
    for (const k of keys) {
      if (isEntryDirty(k)) {
        n++;
      }
    }
    return n;
  }

  function validateEntry(bp) {
    const errors = [];
    if (!bp) {
      return errors;
    }
    if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(bp.slug || "")) {
      errors.push("Slug must be kebab-case (2–48 chars).");
    }
    if (!bp.name || !bp.name.trim()) {
      errors.push("Name is required.");
    }
    if (!bp.description || !bp.description.trim()) {
      errors.push("Description is required.");
    }
    if (!/^[A-Z][A-Z0-9_]{1,55}$/.test(bp.enumKey || "")) {
      errors.push("Enum Key must be SCREAMING_SNAKE_CASE.");
    }
    if (bp.kind === "status" && bp.status?.mode === "volatile" && !String(bp.enumKey).startsWith("ER_CUSTOM_STATUS_")) {
      errors.push('Volatile status enumKey must start with "ER_CUSTOM_STATUS_".');
    }
    if (bp.kind === "hazard" && !String(bp.enumKey).startsWith("ER_CUSTOM_ARENA_")) {
      errors.push('Hazard/Field enumKey must start with "ER_CUSTOM_ARENA_".');
    }
    if (
      (bp.kind === "weather" || bp.kind === "terrain" || (bp.kind === "status" && bp.status?.mode !== "volatile"))
      && !(Number.isInteger(bp.id) && bp.id >= 100 && bp.id <= 999)
    ) {
      errors.push("Numeric ID must be 100–999.");
    }
    if (Array.isArray(bp.composition) && bp.composition.length > 0 && state.cbModel) {
      errors.push(...window.erCompositionBuilder.entryErrors(state.cbModel, bp));
    }
    return errors;
  }

  function buildDelta() {
    const delta = {};
    const errors = [];
    const keys = new Set([...Object.keys(state.baseline), ...Object.keys(state.current)]);
    for (const k of keys) {
      if (!isEntryDirty(k)) {
        continue;
      }
      if (state.current[k]) {
        const errs = validateEntry(state.current[k]);
        for (const e of errs) {
          errors.push(`Condition "${state.current[k].name || k}": ${e}`);
        }
        delta[k] = clone(state.current[k]);
      } else {
        delta[k] = null;
      }
    }
    return { delta, errors };
  }

  function findCrossStudioRefs(enumKey) {
    if (!enumKey) {
      return [];
    }
    const refs = [];
    const cats = state.getCrossStudioCatalogs?.() || {};
    const scan = (items, studioLabel) => {
      for (const item of items || []) {
        if (!item) {
          continue;
        }
        try {
          if (JSON.stringify(item).includes(enumKey)) {
            refs.push({ studio: studioLabel, name: item.name || item.title || item.slug || item.key || "Unnamed" });
          }
        } catch {}
      }
    };
    scan(cats.abilities, "Ability Studio");
    scan(cats.items, "Item Studio");
    scan(cats.moves, "Move Studio");
    scan(cats.encounters, "Encounter Studio");
    // Also other custom conditions
    for (const other of Object.values(state.current)) {
      if (other && other.enumKey !== enumKey) {
        try {
          if (JSON.stringify(other).includes(enumKey)) {
            refs.push({ studio: "Conditions Studio", name: other.name || other.slug });
          }
        } catch {}
      }
    }
    return refs;
  }

  function createFromArchetype(arch) {
    const slug = uniqueSlug(arch.slug || arch.name);
    const kind = arch.kind;
    const statusMode = kind === "status" ? arch.status?.mode || "primary" : undefined;
    const bp = {
      version: 1,
      slug,
      enumKey: canonicalEnumKey(kind, slug, statusMode),
      ...(kind === "weather" || kind === "terrain" || (kind === "status" && statusMode === "primary")
        ? { id: nextFreeId(kind) }
        : {}),
      kind,
      name: arch.name,
      description: arch.description,
      enabled: true,
      vfx: clone(arch.vfx || { animSourceKind: "common", commonAnim: "FOG", ambientSprite: "none" }),
      ...(arch.weather ? { weather: clone(arch.weather) } : {}),
      ...(arch.terrain ? { terrain: clone(arch.terrain) } : {}),
      ...(arch.status ? { status: clone(arch.status) } : {}),
      ...(arch.hazard ? { hazard: clone(arch.hazard) } : {}),
      composition: clone(arch.composition || []),
    };
    state.current[slug] = bp;
    state.selectedSlug = slug;
    state.aiHistory = [];
    state.aiUndoSnapshot = null;
    notifyChange();
    rerender();
  }

  function createBlank(kind) {
    const defaults = {
      weather: STARTER_ARCHETYPES[0],
      terrain: STARTER_ARCHETYPES[2],
      status: STARTER_ARCHETYPES[4],
      hazard: STARTER_ARCHETYPES[6],
    };
    const base = clone(defaults[kind] || STARTER_ARCHETYPES[0]);
    base.name = `New ${KIND_META[kind]?.label || "Condition"}`;
    base.slug = `new-${kind}`;
    base.description = "Custom battle condition created in Conditions Studio.";
    createFromArchetype(base);
  }

  // -------------------------------------------------------------------------
  // Live Battle-Stage VFX Atelier Canvas Engine (60 FPS ambient + anim + HUD)
  // -------------------------------------------------------------------------
  function loadImageCached(url) {
    if (!url) {
      return null;
    }
    const hit = state.imgCache.get(url);
    if (hit) {
      return hit;
    }
    const entry = { status: "loading", img: null };
    state.imgCache.set(url, entry);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      entry.status = "ready";
      entry.img = img;
    };
    img.onerror = () => {
      entry.status = "error";
    };
    img.src = url;
    return entry;
  }

  function animSlug(name) {
    return (
      String(name || "tackle")
        .toLowerCase()
        .replace(/['’]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "tackle"
    );
  }

  function loadAnimJson(vfx) {
    if (!vfx || vfx.animSourceKind === "none") {
      return null;
    }
    const cacheKey =
      vfx.animSourceKind === "move" && vfx.animSourceMoveId
        ? `move:${vfx.animSourceMoveId}`
        : `common:${vfx.commonAnim || "FOG"}`;
    const cached = state.animJsonCache.get(cacheKey);
    if (cached) {
      return cached;
    }
    const entry = { status: "loading", anim: null, graphic: "" };
    state.animJsonCache.set(cacheKey, entry);

    const urls = [];
    if (vfx.animSourceKind === "move" && vfx.animSourceMoveId) {
      const m = state.movesById.get(Number(vfx.animSourceMoveId));
      const sl = animSlug(m?.name || "tackle");
      urls.push(`${RAW_ASSETS}/battle-anims/${sl}.json`, `${RAW_ASSETS}/battle-anims-er/${sl}.json`);
    } else {
      const sl = animSlug(vfx.commonAnim || "fog");
      if (sl === "fog") {
        urls.push(`${RAW_ASSETS}/battle-anims-er/eerie-fog.json`, `${RAW_ASSETS}/battle-anims/common-rain.json`);
      } else {
        urls.push(`${RAW_ASSETS}/battle-anims/common-${sl}.json`, `${RAW_ASSETS}/battle-anims/${sl}.json`);
      }
    }
    (async () => {
      for (const u of urls) {
        try {
          const r = await fetch(u);
          if (!r.ok) {
            continue;
          }
          const j = await r.json();
          const cfg = Array.isArray(j) ? j[0] : j;
          if (cfg && Array.isArray(cfg.frames) && cfg.frames.length > 0) {
            entry.anim = cfg;
            entry.graphic = cfg.graphic || "";
            entry.status = "ready";
            if (entry.graphic) {
              loadImageCached(`${RAW_ASSETS}/images/battle_anims/${encodeURIComponent(entry.graphic)}.png`);
            }
            return;
          }
        } catch {}
      }
      entry.status = "missing";
    })();
    return entry;
  }

  function triggerStageAnim() {
    state.stagePlayFrame = 0;
    state.stagePlayTick = 0;
  }

  function startStageLoop() {
    if (state.stageRaf) {
      return;
    }
    const tick = now => {
      const canvas = document.getElementById("cs-vfx-stage");
      if (!canvas) {
        state.stageRaf = 0;
        return;
      }
      const dt = Math.min(50, now - (state.stageLastMs || now));
      state.stageLastMs = now;
      drawStage(canvas, dt);
      state.stageRaf = requestAnimationFrame(tick);
    };
    state.stageRaf = requestAnimationFrame(tick);
  }

  function hexToRgba(hex, alpha) {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex || "")) {
      return `rgba(0,0,0,${alpha})`;
    }
    const r = Number.parseInt(hex.slice(1, 3), 16);
    const g = Number.parseInt(hex.slice(3, 5), 16);
    const b = Number.parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function drawStage(canvas, dt) {
    const bp = getSelected();
    if (!bp) {
      return;
    }
    const vfx = bp.vfx || {};
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // 1. Arena sky & ground backdrop
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.65);
    sky.addColorStop(0, "#10212b");
    sky.addColorStop(1, "#1b3a40");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const floorGrad = ctx.createLinearGradient(0, H * 0.56, 0, H);
    floorGrad.addColorStop(0, "#1f4238");
    floorGrad.addColorStop(1, "#112420");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, H * 0.56, W, H * 0.44);

    // 2. Terrain ground RGB glow (mirrors WebGL FieldSpritePipeline.terrainColor!)
    if (bp.kind === "terrain" && vfx.groundColor) {
      ctx.save();
      const gGrad = ctx.createLinearGradient(0, H * 0.54, 0, H);
      gGrad.addColorStop(0, hexToRgba(vfx.groundColor, 0.15));
      gGrad.addColorStop(0.5, hexToRgba(vfx.groundColor, 0.48));
      gGrad.addColorStop(1, hexToRgba(vfx.groundColor, 0.65));
      ctx.fillStyle = gGrad;
      ctx.fillRect(0, H * 0.54, W, H * 0.46);
      ctx.restore();
    }

    // Battle platforms
    const drawPad = (cx, cy, rx, ry) => {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle =
        bp.kind === "terrain" && vfx.groundColor ? hexToRgba(vfx.groundColor, 0.45) : "rgba(42, 92, 74, 0.72)";
      ctx.fill();
      ctx.strokeStyle = "rgba(245, 214, 131, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    };
    drawPad(W * 0.25, H * 0.79, 54, 15);
    drawPad(W * 0.74, H * 0.55, 48, 13);

    // Entry hazard floor spikes/shards indicator on foe pad
    if (bp.kind === "hazard" && bp.hazard?.scope === "entry-hazard") {
      ctx.save();
      const hc = vfx.badgeBgColor || "#38bdf8";
      const layers = Math.max(1, Math.min(3, bp.hazard?.maxLayers || 1));
      for (let i = 0; i < layers * 3; i++) {
        const px = W * 0.66 + ((i * 17) % 72);
        const py = H * 0.57 + ((i * 7) % 10) - 4;
        ctx.fillStyle = hc;
        ctx.beginPath();
        ctx.moveTo(px, py - 8);
        ctx.lineTo(px - 5, py + 2);
        ctx.lineTo(px + 5, py + 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = vfx.badgeColor || "#fff";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Side screen barrier shimmer around player pad
    if (bp.kind === "hazard" && bp.hazard?.scope === "side-screen") {
      ctx.save();
      ctx.strokeStyle = vfx.animRecolor?.tint || vfx.badgeColor || "#f5d683";
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.55 + Math.sin(performance.now() / 350) * 0.2;
      ctx.beginPath();
      ctx.arc(W * 0.25, H * 0.67, 46, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Player & Foe Pokémon sprites (with optional afflicted spriteTint!)
    const pSprite = loadImageCached(`${POKEAPI_SPRITE}/25.png`);
    const eSprite = loadImageCached(`${POKEAPI_SPRITE}/94.png`);
    if (eSprite?.status === "ready" && eSprite.img) {
      ctx.save();
      if (bp.kind === "status" && vfx.spriteTint && (vfx.spriteTintAlpha || 0) > 0) {
        ctx.filter = `drop-shadow(0 0 8px ${vfx.spriteTint})`;
      }
      ctx.drawImage(eSprite.img, W * 0.74 - 38, H * 0.42 - 36, 76, 76);
      if (bp.kind === "status" && vfx.spriteTint && (vfx.spriteTintAlpha || 0) > 0) {
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = hexToRgba(vfx.spriteTint, Math.min(0.6, vfx.spriteTintAlpha));
        ctx.fillRect(W * 0.74 - 40, H * 0.42 - 38, 80, 80);
      }
      ctx.restore();
    }
    if (pSprite?.status === "ready" && pSprite.img) {
      ctx.save();
      ctx.translate(W * 0.25, H * 0.67);
      ctx.scale(-1, 1);
      ctx.drawImage(pSprite.img, -38, -38, 76, 76);
      ctx.restore();
    }

    // 4. Atmospheric Screen Wash
    if (vfx.screenWashColor && (vfx.screenWashAlpha || 0) > 0) {
      ctx.save();
      ctx.fillStyle = hexToRgba(vfx.screenWashColor, Math.min(0.65, Number(vfx.screenWashAlpha)));
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 5. Persistent Scrolling Ambient Particle Layer (9 built-in ROM weather PNGs OR custom PNG!)
    if (vfx.ambientSprite && vfx.ambientSprite !== "none") {
      const ambUrl =
        vfx.ambientSprite === "custom"
          ? vfx.customAmbientDataUrl || vfx.customAmbientUrl || ""
          : `${RAW_ASSETS}/images/elite-redux/weather/${encodeURIComponent(vfx.ambientSprite)}.png`;
      const ambEntry = loadImageCached(ambUrl);
      if (ambEntry?.status === "ready" && ambEntry.img) {
        const scale = Math.max(0.25, Math.min(4, Number(vfx.ambientScale ?? 1) || 1));
        const step = dt / 16.666;
        state.stageScrollX = (state.stageScrollX + (Number(vfx.ambientScrollX ?? 0.35) || 0) * step) % 512;
        state.stageScrollY = (state.stageScrollY + (Number(vfx.ambientScrollY ?? 0.05) || 0) * step) % 512;
        const tw = Math.max(16, ambEntry.img.width * scale);
        const th = Math.max(16, ambEntry.img.height * scale);

        // Offscreen tint canvas for crisp colored particles
        const off = document.createElement("canvas");
        off.width = Math.ceil(tw);
        off.height = Math.ceil(th);
        const octx = off.getContext("2d");
        octx.imageSmoothingEnabled = false;
        octx.drawImage(ambEntry.img, 0, 0, off.width, off.height);
        if (vfx.ambientTint && vfx.ambientTint.toLowerCase() !== "#ffffff") {
          octx.globalCompositeOperation = "multiply";
          octx.fillStyle = vfx.ambientTint;
          octx.fillRect(0, 0, off.width, off.height);
          octx.globalCompositeOperation = "destination-in";
          octx.drawImage(ambEntry.img, 0, 0, off.width, off.height);
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, Number(vfx.ambientAlpha ?? 0.45)));
        if (vfx.ambientAdditive) {
          ctx.globalCompositeOperation = "lighter";
        }
        const ox = ((-state.stageScrollX % off.width) + off.width) % off.width;
        const oy = ((-state.stageScrollY % off.height) + off.height) % off.height;
        for (let x = ox - off.width; x < W + off.width; x += off.width) {
          for (let y = oy - off.height; y < H + off.height; y += off.height) {
            ctx.drawImage(off, x, y);
          }
        }
        ctx.restore();
      }
    }

    // 6. Trigger / Summon Animation Frame (reuses CommonAnim or any of 1,100+ Move animations + recolor!)
    const animEntry = loadAnimJson(vfx);
    if (state.stagePlayFrame >= 0 && animEntry?.status === "ready" && animEntry.anim) {
      const frames = animEntry.anim.frames;
      const speed = Math.max(0.4, Math.min(2.5, Number(vfx.animRecolor?.speed ?? 1) || 1));
      state.stagePlayTick += (dt / 26) * speed;
      const fIdx = Math.floor(state.stagePlayTick);
      if (fIdx >= frames.length) {
        state.stagePlayFrame = -1;
      } else {
        state.stagePlayFrame = fIdx;
        const sheet = loadImageCached(`${RAW_ASSETS}/images/battle_anims/${encodeURIComponent(animEntry.graphic)}.png`);
        if (sheet?.status === "ready" && sheet.img) {
          const frameItems = frames[fIdx] || [];
          const ar = vfx.animRecolor || {};
          const scaleMul = Math.max(0.4, Math.min(2.5, Number(ar.scale ?? 1) || 1));
          const cols = Math.max(1, Math.floor(sheet.img.width / 96));
          ctx.save();
          const filters = [];
          if (ar.hue) {
            filters.push(`hue-rotate(${ar.hue}deg)`);
          }
          if (ar.saturate !== undefined && ar.saturate !== 1) {
            filters.push(`saturate(${ar.saturate})`);
          }
          if (ar.brightness !== undefined && ar.brightness !== 1) {
            filters.push(`brightness(${ar.brightness})`);
          }
          if (ar.invert) {
            filters.push("invert(1)");
          }
          if (filters.length > 0) {
            ctx.filter = filters.join(" ");
          }
          if (ar.additive) {
            ctx.globalCompositeOperation = "lighter";
          }
          for (const item of frameItems) {
            if (!item || typeof item.graphicFrame !== "number" || item.graphicFrame < 0) {
              continue;
            }
            const sx = (item.graphicFrame % cols) * 96;
            const sy = Math.floor(item.graphicFrame / cols) * 96;
            const px = W * 0.74 + (Number(item.x) || 0) * 0.75;
            const py = H * 0.44 + (Number(item.y) || 0) * 0.75;
            const sc = ((Number(item.zoomX ?? 100) || 100) / 100) * 0.72 * scaleMul;
            ctx.save();
            ctx.globalAlpha = Math.max(0.1, Math.min(1, (Number(item.opacity ?? 255) || 255) / 255));
            ctx.translate(px, py);
            if (item.angle) {
              ctx.rotate((Number(item.angle) * Math.PI) / 180);
            }
            ctx.drawImage(sheet.img, sx, sy, 96, 96, -48 * sc, -48 * sc, 96 * sc, 96 * sc);
            ctx.restore();
          }
          ctx.restore();
        }
      }
    }

    // 7. Live In-Battle HUD Bar + Custom Status / Field Badge Preview
    ctx.save();
    // Foe HUD plate (top-left)
    ctx.fillStyle = "rgba(8, 19, 17, 0.88)";
    ctx.strokeStyle = "rgba(245, 214, 131, 0.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(10, 10, 152, 34, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f2fbf8";
    ctx.font = "bold 11px system-ui, sans-serif";
    ctx.fillText("Gengar  Lv.50", 17, 23);
    // HP bar
    ctx.fillStyle = "#1d3530";
    ctx.fillRect(17, 29, 86, 6);
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(17, 29, 64, 6);

    // Status or Hazard pill badge!
    const badgeLabel = (vfx.badgeLabel || bp.name.slice(0, 5) || "COND").toUpperCase().slice(0, 7);
    const badgeBg =
      vfx.badgeBgColor || (bp.kind === "weather" ? "#0c4a6e" : bp.kind === "terrain" ? "#065f46" : "#581c87");
    const badgeFg = vfx.badgeColor || "#f8fafc";
    ctx.fillStyle = badgeBg;
    ctx.beginPath();
    ctx.roundRect(108, 25, 48, 14, 4);
    ctx.fill();
    ctx.fillStyle = badgeFg;
    ctx.font = "bold 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(badgeLabel, 132, 35);
    ctx.textAlign = "left";

    // Field banner pill (top-right)
    const banner = `${KIND_META[bp.kind]?.icon || ""} ${bp.name}`;
    ctx.font = "bold 10.5px system-ui, sans-serif";
    const bw = Math.min(185, ctx.measureText(banner).width + 18);
    ctx.fillStyle = "rgba(8, 19, 17, 0.84)";
    ctx.beginPath();
    ctx.roundRect(W - bw - 10, 10, bw, 22, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(52, 211, 153, 0.5)";
    ctx.stroke();
    ctx.fillStyle = "#d1fae5";
    ctx.fillText(banner, W - bw - 1, 24);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Multi-Turn AI Condition Forger (/generate-condition)
  // -------------------------------------------------------------------------
  function aiConditionEndpoint() {
    const ep = String(state.aiEndpoint || "").trim();
    if (!ep) {
      return "";
    }
    if (ep.endsWith("/generate-condition")) {
      return ep;
    }
    if (ep.endsWith("/generate")) {
      return `${ep.slice(0, -"/generate".length)}/generate-condition`;
    }
    return `${ep.replace(/\/+$/, "")}/generate-condition`;
  }

  async function runAiForge(isNew) {
    const prompt = String(state.aiPrompt || "").trim();
    const url = aiConditionEndpoint();
    if (!prompt || !url || state.aiBusy) {
      return;
    }
    const cur = isNew ? null : getSelected();
    state.aiBusy = true;
    state.aiError = "";
    state.aiStatus = isNew ? "Forging brand-new condition & VFX…" : `Refining ${cur?.name || "condition"}…`;
    if (isNew) {
      state.aiHistory = [];
      state.aiUndoSnapshot = null;
    } else if (cur) {
      state.aiUndoSnapshot = clone(cur);
    }
    const ctrl = new AbortController();
    state.aiAbort = ctrl;
    rerender();

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson, application/json",
          ...window.erAiHeaders?.(),
        },
        body: JSON.stringify({
          prompt,
          kind: state.aiKindHint || cur?.kind || undefined,
          currentCondition: cur || undefined,
          customConditions: Object.values(state.current),
          conversationHistory: state.aiHistory.slice(-8),
          moveIndex: state.moves.slice(0, 200).map(m => ({ id: m.id, name: m.name, type: m.type })),
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        let msg = `Condition AI request failed (${res.status})`;
        try {
          const j = await res.json();
          if (j?.error) {
            msg = j.error;
          }
        } catch {}
        throw new Error(msg);
      }

      const ct = res.headers.get("content-type") || "";
      let finalResult = null;
      if (ct.includes("ndjson") && res.body) {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() || "";
          for (const line of lines) {
            if (!line.trim()) {
              continue;
            }
            const ev = JSON.parse(line);
            if (ev.type === "status") {
              state.aiStatus = ev.message || "Forging…";
              const stEl = document.getElementById("cs-ai-status-text");
              if (stEl) {
                stEl.textContent = state.aiStatus;
              }
            } else if (ev.type === "error") {
              throw new Error(ev.message || "AI Forger error");
            } else if (ev.type === "result") {
              finalResult = ev;
            }
          }
        }
      } else {
        finalResult = await res.json();
      }

      if (!finalResult?.condition) {
        throw new Error("Condition AI returned no condition blueprint.");
      }
      const cond = finalResult.condition;
      // Preserve slug if refining existing, or ensure unique slug if new
      if (cur) {
        cond.slug = cur.slug;
      } else {
        cond.slug = uniqueSlug(cond.slug || cond.name);
        if (
          cond.kind === "weather"
          || cond.kind === "terrain"
          || (cond.kind === "status" && cond.status?.mode !== "volatile")
        ) {
          cond.id = nextFreeId(cond.kind);
        }
        cond.enumKey = canonicalEnumKey(cond.kind, cond.slug, cond.status?.mode);
      }
      state.current[cond.slug] = cond;
      state.selectedSlug = cond.slug;
      state.aiHistory.push(
        { role: "user", content: prompt },
        { role: "assistant", content: finalResult.summary || `Updated ${cond.name}.` },
      );
      state.aiPrompt = "";
      state.aiStatus = finalResult.summary || `Forged ${cond.name}!`;
      triggerStageAnim();
      notifyChange();
    } catch (err) {
      if (err?.name !== "AbortError") {
        state.aiError = err?.message || String(err);
      }
    } finally {
      state.aiBusy = false;
      state.aiAbort = null;
      rerender();
    }
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------
  function renderTypeMultipliersEditor(mapObj, prefix) {
    const map = mapObj || {};
    const rows = Object.entries(map)
      .map(
        ([t, m]) => `
        <div class="cs-mult-row">
          <select data-cs-mult-type="${esc(prefix)}" data-cs-mult-old="${esc(t)}" style="width:130px">
            ${ALL_TYPES.map(tk => `<option value="${tk}"${tk === t ? " selected" : ""}>${tk}</option>`).join("")}
          </select>
          <input type="number" step="0.05" min="0.1" max="4" value="${esc(m)}" data-cs-mult-val="${esc(prefix)}" data-cs-mult-key="${esc(t)}" style="width:82px" />
          <span style="font-size:11.5px;color:#93b8ac">× damage</span>
          <button type="button" class="cs-btn sm danger" data-cs-mult-del="${esc(prefix)}" data-cs-mult-key="${esc(t)}">×</button>
        </div>`,
      )
      .join("");
    return `
      <div>
        ${rows || '<div style="font-size:11.5px;color:#7ca195;margin-bottom:6px">No type multipliers yet.</div>'}
        <button type="button" class="cs-btn sm" data-cs-mult-add="${esc(prefix)}">+ Add Type Multiplier</button>
      </div>`;
  }

  function renderTypeToggleRow(selectedList, actionKey) {
    const set = new Set(selectedList || []);
    return `<div class="cs-type-grid">${ALL_TYPES.map(
      t =>
        `<button type="button" class="cs-type-pill${set.has(t) ? " active" : ""}" data-cs-toggle-type="${esc(actionKey)}" data-cs-type="${t}">${t}</button>`,
    ).join("")}</div>`;
  }

  function renderNativeMechanics(bp) {
    if (bp.kind === "weather") {
      const w = (bp.weather = bp.weather || { defaultTurns: 5 });
      const m = (w.messages = w.messages || {});
      return `
        <div class="cs-grid-3" style="margin-bottom:10px">
          <div class="cs-field">
            <label>Default Turns (0 = ∞)</label>
            <input type="number" min="0" max="15" value="${esc(w.defaultTurns ?? 5)}" data-cs-num="weather.defaultTurns" />
          </div>
          <div class="cs-field">
            <label>End-Turn HP Fraction (+Chip / -Heal)</label>
            <input type="number" step="0.0125" min="-0.5" max="0.5" value="${esc(w.endTurnDamageFraction ?? 0)}" data-cs-float="weather.endTurnDamageFraction" placeholder="0.0625 = 1/16" />
          </div>
          <div class="cs-field">
            <label>Weather Ball Type</label>
            <select data-cs-str="weather.weatherBallType">
              <option value="">Default (Normal)</option>
              ${ALL_TYPES.map(t => `<option value="${t}"${w.weatherBallType === t ? " selected" : ""}>${t}</option>`).join("")}
            </select>
          </div>
        </div>
        <label class="cs-check" style="margin-bottom:10px">
          <input type="checkbox"${w.immutable ? " checked" : ""} data-cs-bool="weather.immutable" />
          <span>Primal / Extreme Weather (cannot be overwritten by normal weather)</span>
        </label>
        <div class="cs-field" style="margin-bottom:10px">
          <label>Attack Type Multipliers</label>
          ${renderTypeMultipliersEditor(w.typeMultipliers, "weather.typeMultipliers")}
        </div>
        <div class="cs-field" style="margin-bottom:10px">
          <label>Blocked Attack Types (fizzle outright)</label>
          ${renderTypeToggleRow(w.blockedMoveTypes, "weather.blockedMoveTypes")}
        </div>
        <div class="cs-field" style="margin-bottom:10px">
          <label>Types Immune to End-of-Turn Chip</label>
          ${renderTypeToggleRow(w.damageImmuneTypes, "weather.damageImmuneTypes")}
        </div>
        <div class="cs-grid-2">
          <div class="cs-field"><label>Start Message</label><input type="text" value="${esc(m.start || "")}" data-cs-str="weather.messages.start" placeholder="{{name}} swept across the battlefield!" /></div>
          <div class="cs-field"><label>Turn Lapse Message</label><input type="text" value="${esc(m.lapse || "")}" data-cs-str="weather.messages.lapse" placeholder="{{name}} continues to rage." /></div>
          <div class="cs-field"><label>Chip/Heal Message ({{pokemon}})</label><input type="text" value="${esc(m.damage || "")}" data-cs-str="weather.messages.damage" placeholder="{{pokemon}} is buffeted by {{name}}!" /></div>
          <div class="cs-field"><label>Clear Message</label><input type="text" value="${esc(m.clear || "")}" data-cs-str="weather.messages.clear" placeholder="{{name}} faded away." /></div>
        </div>`;
    }

    if (bp.kind === "terrain") {
      const t = (bp.terrain = bp.terrain || { defaultTurns: 5, groundedOnly: true });
      const m = (t.messages = t.messages || {});
      return `
        <div class="cs-grid-3" style="margin-bottom:10px">
          <div class="cs-field">
            <label>Default Turns (0 = ∞)</label>
            <input type="number" min="0" max="15" value="${esc(t.defaultTurns ?? 5)}" data-cs-num="terrain.defaultTurns" />
          </div>
          <div class="cs-field">
            <label>End-Turn HP Fraction (+Chip / -Heal)</label>
            <input type="number" step="0.0125" min="-0.5" max="0.5" value="${esc(t.endTurnDamageFraction ?? 0)}" data-cs-float="terrain.endTurnDamageFraction" placeholder="-0.0625 heals 1/16" />
          </div>
          <div class="cs-field">
            <label>Terrain Pulse Type</label>
            <select data-cs-str="terrain.terrainPulseType">
              <option value="">Default (Normal)</option>
              ${ALL_TYPES.map(tk => `<option value="${tk}"${t.terrainPulseType === tk ? " selected" : ""}>${tk}</option>`).join("")}
            </select>
          </div>
        </div>
        <div style="display:flex;gap:18px;flex-wrap:wrap;margin-bottom:10px">
          <label class="cs-check"><input type="checkbox"${t.groundedOnly === false ? "" : " checked"} data-cs-bool="terrain.groundedOnly" /><span>Grounded Pokémon only</span></label>
          <label class="cs-check"><input type="checkbox"${t.blocksPriorityMoves ? " checked" : ""} data-cs-bool="terrain.blocksPriorityMoves" /><span>Blocks Priority Moves (Psychic Terrain style)</span></label>
        </div>
        <div class="cs-field" style="margin-bottom:10px">
          <label>Status Immunities (comma-separated, e.g. ALL or SLEEP,BURN)</label>
          <input type="text" value="${esc((t.immuneStatuses || []).join(", "))}" data-cs-csv="terrain.immuneStatuses" placeholder="ALL or SLEEP, BURN, POISON" />
        </div>
        <div class="cs-field" style="margin-bottom:10px">
          <label>Attack Type Multipliers</label>
          ${renderTypeMultipliersEditor(t.typeMultipliers, "terrain.typeMultipliers")}
        </div>
        <div class="cs-field" style="margin-bottom:10px">
          <label>Types Immune to End-of-Turn Chip</label>
          ${renderTypeToggleRow(t.damageImmuneTypes, "terrain.damageImmuneTypes")}
        </div>
        <div class="cs-grid-2">
          <div class="cs-field"><label>Start Message</label><input type="text" value="${esc(m.start || "")}" data-cs-str="terrain.messages.start" placeholder="{{name}} covered the battlefield!" /></div>
          <div class="cs-field"><label>Clear Message</label><input type="text" value="${esc(m.clear || "")}" data-cs-str="terrain.messages.clear" placeholder="{{name}} faded away." /></div>
          <div class="cs-field"><label>Chip Message ({{pokemon}})</label><input type="text" value="${esc(m.damage || "")}" data-cs-str="terrain.messages.damage" /></div>
          <div class="cs-field"><label>Heal Message ({{pokemon}})</label><input type="text" value="${esc(m.heal || "")}" data-cs-str="terrain.messages.heal" /></div>
        </div>`;
    }

    if (bp.kind === "status") {
      const s = (bp.status = bp.status || { mode: "primary" });
      const m = (s.messages = s.messages || {});
      const sm = (s.statMultipliers = s.statMultipliers || {});
      return `
        <div class="cs-grid-3" style="margin-bottom:10px">
          <div class="cs-field">
            <label>Status Mode</label>
            <select data-cs-status-mode>
              <option value="primary"${s.mode === "volatile" ? "" : " selected"}>Primary (Non-Volatile, persists on switch)</option>
              <option value="volatile"${s.mode === "volatile" ? " selected" : ""}>Volatile (Stackable Tag, like ER Bleed)</option>
            </select>
          </div>
          <div class="cs-field">
            <label>Auto-Cure Turns (0 = until cured)</label>
            <input type="number" min="0" max="15" value="${esc(s.defaultTurns ?? 0)}" data-cs-num="status.defaultTurns" />
          </div>
          ${
            s.mode === "volatile"
              ? `<div class="cs-field"><label>Max Stacks (1–5)</label><input type="number" min="1" max="5" value="${esc(s.maxStacks ?? 1)}" data-cs-num="status.maxStacks" /></div>`
              : `<div class="cs-field"><label>Catch Rate Multiplier</label><input type="number" step="0.1" min="0.5" max="4" value="${esc(s.catchRateMultiplier ?? 1.5)}" data-cs-float="status.catchRateMultiplier" /></div>`
          }
        </div>
        <div class="cs-grid-3" style="margin-bottom:10px">
          <div class="cs-field">
            <label>End-Turn HP Fraction (+Chip / -Heal)</label>
            <input type="number" step="0.0125" min="-0.5" max="0.5" value="${esc(s.endTurnDamageFraction ?? 0)}" data-cs-float="status.endTurnDamageFraction" />
          </div>
          <div class="cs-field">
            <label>Skip-Turn Chance % (0–100)</label>
            <input type="number" min="0" max="100" value="${esc(s.skipTurnChancePct ?? 0)}" data-cs-num="status.skipTurnChancePct" />
          </div>
          <div class="cs-field">
            <label>Spontaneous Cure % / Turn</label>
            <input type="number" min="0" max="100" value="${esc(s.cureOnRollChancePct ?? 0)}" data-cs-num="status.cureOnRollChancePct" />
          </div>
        </div>
        <div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:10px">
          <label class="cs-check"><input type="checkbox"${s.escalatingDamage ? " checked" : ""} data-cs-bool="status.escalatingDamage" /><span>Escalating Toxic-style damage each turn</span></label>
          <label class="cs-check"><input type="checkbox"${s.negatesStatStages ? " checked" : ""} data-cs-bool="status.negatesStatStages" /><span>Negates Stat Stages (like ER Bleed)</span></label>
          ${s.mode === "volatile" ? `<label class="cs-check"><input type="checkbox"${s.persistsOnSwitch ? " checked" : ""} data-cs-bool="status.persistsOnSwitch" /><span>Persists on Switch-Out</span></label>` : ""}
        </div>
        <div class="cs-field" style="margin-bottom:10px">
          <label>Passive Stat Multipliers (leave 1 for neutral)</label>
          <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">
            ${ALL_STATS.map(
              sk =>
                `<div class="cs-field"><label>${sk}</label><input type="number" step="0.05" min="0.1" max="4" value="${esc(sm[sk] ?? 1)}" data-cs-stat-mult="${sk}" /></div>`,
            ).join("")}
          </div>
        </div>
        <div class="cs-field" style="margin-bottom:10px">
          <label>Immune Pokémon Types</label>
          ${renderTypeToggleRow(s.immuneTypes, "status.immuneTypes")}
        </div>
        <div class="cs-field" style="margin-bottom:10px">
          <label>Cured When Hit By Move Types (e.g. Fire thaws Freeze)</label>
          ${renderTypeToggleRow(s.curedByMoveTypes, "status.curedByMoveTypes")}
        </div>
        <div class="cs-grid-2">
          <div class="cs-field"><label>Obtain Message</label><input type="text" value="${esc(m.obtain || "")}" data-cs-str="status.messages.obtain" placeholder="{{pokemon}} was afflicted with {{name}}!" /></div>
          <div class="cs-field"><label>End-Turn Tick Message</label><input type="text" value="${esc(m.tick || "")}" data-cs-str="status.messages.tick" placeholder="{{pokemon}} is hurt by {{name}}!" /></div>
          <div class="cs-field"><label>Skip-Turn Message</label><input type="text" value="${esc(m.skip || "")}" data-cs-str="status.messages.skip" placeholder="{{pokemon}} couldn't move!" /></div>
          <div class="cs-field"><label>Cure Message</label><input type="text" value="${esc(m.cure || "")}" data-cs-str="status.messages.cure" placeholder="{{pokemon}} recovered from {{name}}!" /></div>
        </div>`;
    }

    // Hazard / Side Screen / Field Room
    const h = (bp.hazard = bp.hazard || { scope: "entry-hazard", maxLayers: 1, groundedOnly: true });
    const m = (h.messages = h.messages || {});
    const scope = h.scope || "entry-hazard";
    const sc = (h.switchInStatChanges = h.switchInStatChanges || {});
    const fracs = Array.isArray(h.switchInDamageFractions) ? h.switchInDamageFractions : [];
    const customStatusOpts = Object.values(state.current)
      .filter(c => c && c.kind === "status" && c.enabled !== false)
      .map(
        c =>
          `<option value="${esc(c.enumKey)}"${h.switchInStatus === c.enumKey ? " selected" : ""}>✦ ${esc(c.name)}</option>`,
      )
      .join("");
    return `
      <div class="cs-grid-3" style="margin-bottom:10px">
        <div class="cs-field">
          <label>Field / Hazard Scope</label>
          <select data-cs-str="hazard.scope">
            <option value="entry-hazard"${scope === "entry-hazard" ? " selected" : ""}>Entry Hazard (Spikes / Stealth Rock)</option>
            <option value="side-screen"${scope === "side-screen" ? " selected" : ""}>Side Screen (Reflect / Tailwind)</option>
            <option value="field-room"${scope === "field-room" ? " selected" : ""}>Field Room (Trick Room / Gravity)</option>
          </select>
        </div>
        ${
          scope === "entry-hazard"
            ? `<div class="cs-field"><label>Max Layers (1–3)</label><input type="number" min="1" max="3" value="${esc(h.maxLayers ?? 1)}" data-cs-num="hazard.maxLayers" /></div>
               <div class="cs-field"><label>Damage Effectiveness Type</label><select data-cs-str="hazard.switchInDamageType"><option value="">Flat HP (no type chart)</option>${ALL_TYPES.map(tk => `<option value="${tk}"${h.switchInDamageType === tk ? " selected" : ""}>${tk}</option>`).join("")}</select></div>`
            : `<div class="cs-field"><label>Duration Turns (0 = ∞)</label><input type="number" min="0" max="15" value="${esc(h.defaultTurns ?? 5)}" data-cs-num="hazard.defaultTurns" /></div>
               <div class="cs-field"><label>Speed Multiplier</label><input type="number" step="0.05" min="0.25" max="4" value="${esc(h.speedMult ?? 1)}" data-cs-float="hazard.speedMult" /></div>`
        }
      </div>
      ${
        scope === "entry-hazard"
          ? `
            <div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:10px">
              <label class="cs-check"><input type="checkbox"${h.groundedOnly === false ? "" : " checked"} data-cs-bool="hazard.groundedOnly" /><span>Grounded Switch-Ins Only</span></label>
              <label class="cs-check"><input type="checkbox"${h.clearableByRapidSpin === false ? "" : " checked"} data-cs-bool="hazard.clearableByRapidSpin" /><span>Cleared by Rapid Spin</span></label>
              <label class="cs-check"><input type="checkbox"${h.clearableByDefog === false ? "" : " checked"} data-cs-bool="hazard.clearableByDefog" /><span>Cleared by Defog</span></label>
            </div>
            <div class="cs-grid-2" style="margin-bottom:10px">
              <div class="cs-field">
                <label>Switch-In HP Fractions by Layer (comma-sep, e.g. 0.125, 0.1667, 0.25)</label>
                <input type="text" value="${esc(fracs.join(", "))}" data-cs-fracs="hazard.switchInDamageFractions" placeholder="0.125, 0.1667, 0.25" />
              </div>
              <div class="cs-field">
                <label>Switch-In Status (Vanilla OR Custom!)</label>
                <select data-cs-str="hazard.switchInStatus">
                  <option value="">None</option>
                  ${["POISON", "TOXIC", "BURN", "PARALYSIS", "SLEEP", "FREEZE"].map(st => `<option value="${st}"${h.switchInStatus === st ? " selected" : ""}>${st}</option>`).join("")}
                  ${customStatusOpts}
                </select>
              </div>
            </div>
            <div class="cs-field" style="margin-bottom:10px">
              <label>Switch-In Stat Stage Changes (-6 to +6)</label>
              <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">
                ${ALL_STATS.map(
                  sk =>
                    `<div class="cs-field"><label>${sk}</label><input type="number" min="-6" max="6" value="${esc(sc[sk] ?? 0)}" data-cs-hz-stat="${sk}" /></div>`,
                ).join("")}
              </div>
            </div>
            <div class="cs-field" style="margin-bottom:10px">
              <label>Absorbed & Cleared On Switch-In By Types (like Poison absorbs Toxic Spikes)</label>
              ${renderTypeToggleRow(h.absorbedByTypes, "hazard.absorbedByTypes")}
            </div>`
          : `
            <div class="cs-grid-2" style="margin-bottom:10px">
              <div class="cs-field"><label>Incoming Physical Damage Mult (0.5 = Reflect)</label><input type="number" step="0.05" min="0.25" max="4" value="${esc(h.incomingPhysicalMult ?? 1)}" data-cs-float="hazard.incomingPhysicalMult" /></div>
              <div class="cs-field"><label>Incoming Special Damage Mult (0.5 = Light Screen)</label><input type="number" step="0.05" min="0.25" max="4" value="${esc(h.incomingSpecialMult ?? 1)}" data-cs-float="hazard.incomingSpecialMult" /></div>
            </div>
            <div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:10px">
              ${scope === "side-screen" ? `<label class="cs-check"><input type="checkbox"${h.clearableByDefog === false ? "" : " checked"} data-cs-bool="hazard.clearableByDefog" /><span>Cleared by Defog</span></label>` : ""}
              ${scope === "field-room" ? `<label class="cs-check"><input type="checkbox"${h.toggleOnReuse ? " checked" : ""} data-cs-bool="hazard.toggleOnReuse" /><span>Toggle Off on Reuse (Trick Room style)</span></label>` : ""}
            </div>`
      }
      <div class="cs-grid-2">
        <div class="cs-field"><label>Set Message</label><input type="text" value="${esc(m.start || "")}" data-cs-str="hazard.messages.start" placeholder="{{name}} took effect!" /></div>
        <div class="cs-field"><label>Trigger Message ({{pokemon}})</label><input type="text" value="${esc(m.trigger || "")}" data-cs-str="hazard.messages.trigger" placeholder="{{pokemon}} was hurt by {{name}}!" /></div>
        <div class="cs-field"><label>Clear / End Message</label><input type="text" value="${esc(m.end || "")}" data-cs-str="hazard.messages.end" placeholder="{{name}} wore off." /></div>
      </div>`;
  }

  function renderVfxAtelier(bp) {
    const vfx = (bp.vfx = bp.vfx || { animSourceKind: "common", commonAnim: "FOG", ambientSprite: "none" });
    const ar = (vfx.animRecolor = vfx.animRecolor || {});
    const pickedMove =
      vfx.animSourceKind === "move" && vfx.animSourceMoveId ? state.movesById.get(Number(vfx.animSourceMoveId)) : null;

    return `
      <div class="cs-card">
        <div class="cs-card-head">
          <span class="cs-card-title">🎬 Live VFX &amp; Asset Atelier</span>
          <span class="cs-pill">60 FPS Preview</span>
        </div>
        <div class="cs-stage-wrap">
          <canvas id="cs-vfx-stage" class="cs-stage-canvas" width="384" height="240"></canvas>
        </div>
        <div class="cs-stage-controls">
          <div style="display:flex;gap:6px">
            <button type="button" class="cs-btn sm primary" data-cs-play-vfx>▶ Play Trigger Anim</button>
            <button type="button" class="cs-btn sm" data-cs-open-vfx-picker>✨ Borrow Any Move VFX (${state.moves.length})</button>
          </div>
          <span style="font-size:11px;color:#8cb2a6">
            ${vfx.animSourceKind === "move" && pickedMove ? `Move #${pickedMove.id}: ${esc(pickedMove.name)}` : vfx.animSourceKind === "none" ? "No Trigger Anim" : `CommonAnim: ${esc(vfx.commonAnim || "FOG")}`}
          </span>
        </div>

        <hr style="border:0;border-top:1px solid rgba(255,255,255,0.08);margin:12px 0" />

        <div class="cs-grid-2" style="margin-bottom:8px">
          <div class="cs-field">
            <label>Trigger Animation Source</label>
            <select data-cs-str="vfx.animSourceKind">
              <option value="common"${vfx.animSourceKind !== "move" && vfx.animSourceKind !== "none" ? " selected" : ""}>Built-in CommonAnim (34)</option>
              <option value="move"${vfx.animSourceKind === "move" ? " selected" : ""}>Any Move Animation (1,100+)</option>
              <option value="none"${vfx.animSourceKind === "none" ? " selected" : ""}>None</option>
            </select>
          </div>
          ${
            vfx.animSourceKind === "move"
              ? `<div class="cs-field"><label>Source Move ID</label><input type="number" min="1" value="${esc(vfx.animSourceMoveId || 247)}" data-cs-num="vfx.animSourceMoveId" /></div>`
              : `<div class="cs-field"><label>CommonAnim Preset</label><select data-cs-str="vfx.commonAnim">${COMMON_ANIMS.map(a => `<option value="${a}"${(vfx.commonAnim || "FOG") === a ? " selected" : ""}>${a}</option>`).join("")}</select></div>`
          }
        </div>

        <div class="cs-field" style="margin-bottom:8px">
          <label>One-Click Animation Recolor Themes</label>
          <div class="cs-theme-row">
            ${RECOLOR_THEMES.map(th => `<button type="button" class="cs-chip" data-cs-theme="${th.id}">${esc(th.label)}</button>`).join("")}
          </div>
        </div>

        <div class="cs-grid-3" style="margin-bottom:10px">
          <div class="cs-field">
            <label>Anim Tint</label>
            <div class="cs-color-row">
              <input type="color" value="${esc(ar.tint || "#ffffff")}" data-cs-str="vfx.animRecolor.tint" />
              <input type="text" value="${esc(ar.tint || "")}" data-cs-str="vfx.animRecolor.tint" placeholder="#rrggbb" />
            </div>
          </div>
          <div class="cs-field"><label>Hue (${ar.hue ?? 0}°)</label><input type="range" min="-180" max="180" value="${esc(ar.hue ?? 0)}" data-cs-num="vfx.animRecolor.hue" /></div>
          <div class="cs-field"><label>Scale (${ar.scale ?? 1}×)</label><input type="range" min="0.5" max="2.2" step="0.05" value="${esc(ar.scale ?? 1)}" data-cs-float="vfx.animRecolor.scale" /></div>
        </div>

        <hr style="border:0;border-top:1px solid rgba(255,255,255,0.08);margin:10px 0" />

        <div class="cs-grid-2" style="margin-bottom:8px">
          <div class="cs-field">
            <label>Persistent Ambient Overlay</label>
            <select data-cs-str="vfx.ambientSprite">
              ${AMBIENT_SPRITES.map(a => `<option value="${a.id}"${(vfx.ambientSprite || "none") === a.id ? " selected" : ""}>${esc(a.label)}</option>`).join("")}
            </select>
          </div>
          <div class="cs-field">
            <label>Ambient Particle Tint</label>
            <div class="cs-color-row">
              <input type="color" value="${esc(vfx.ambientTint || "#ffffff")}" data-cs-str="vfx.ambientTint" />
              <input type="text" value="${esc(vfx.ambientTint || "#ffffff")}" data-cs-str="vfx.ambientTint" />
            </div>
          </div>
        </div>

        ${
          vfx.ambientSprite === "custom"
            ? `<div class="cs-field" style="margin-bottom:8px">
                <label>Upload Custom Seamless Particle PNG (auto-published to er-assets)</label>
                <input type="file" accept="image/png,image/webp" data-cs-upload="ambient" />
               </div>`
            : ""
        }

        ${
          vfx.ambientSprite && vfx.ambientSprite !== "none"
            ? `<div class="cs-grid-3" style="margin-bottom:8px">
                <div class="cs-field"><label>Opacity (${Math.round((vfx.ambientAlpha ?? 0.45) * 100)}%)</label><input type="range" min="0.05" max="1" step="0.05" value="${esc(vfx.ambientAlpha ?? 0.45)}" data-cs-float="vfx.ambientAlpha" /></div>
                <div class="cs-field"><label>Scroll X (${vfx.ambientScrollX ?? 0.35})</label><input type="range" min="-4" max="4" step="0.1" value="${esc(vfx.ambientScrollX ?? 0.35)}" data-cs-float="vfx.ambientScrollX" /></div>
                <div class="cs-field"><label>Scroll Y (${vfx.ambientScrollY ?? 0.05})</label><input type="range" min="-4" max="4" step="0.1" value="${esc(vfx.ambientScrollY ?? 0.05)}" data-cs-float="vfx.ambientScrollY" /></div>
               </div>
               <label class="cs-check" style="margin-bottom:8px"><input type="checkbox"${vfx.ambientAdditive ? " checked" : ""} data-cs-bool="vfx.ambientAdditive" /><span>Additive Glow Blend (embers / magic particles)</span></label>`
            : ""
        }

        <div class="cs-grid-2" style="margin-bottom:8px">
          <div class="cs-field">
            <label>Screen Wash Color</label>
            <div class="cs-color-row">
              <input type="color" value="${esc(vfx.screenWashColor || "#000000")}" data-cs-str="vfx.screenWashColor" />
              <input type="range" min="0" max="0.5" step="0.02" value="${esc(vfx.screenWashAlpha ?? 0)}" data-cs-float="vfx.screenWashAlpha" style="flex:1" />
            </div>
          </div>
          ${
            bp.kind === "terrain"
              ? `<div class="cs-field"><label>Terrain Floor RGB Glow</label><div class="cs-color-row"><input type="color" value="${esc(vfx.groundColor || "#10b981")}" data-cs-str="vfx.groundColor" /><input type="text" value="${esc(vfx.groundColor || "#10b981")}" data-cs-str="vfx.groundColor" /></div></div>`
              : `<div class="cs-field"><label>Afflicted Sprite Tint</label><div class="cs-color-row"><input type="color" value="${esc(vfx.spriteTint || "#a855f7")}" data-cs-str="vfx.spriteTint" /><input type="range" min="0" max="0.55" step="0.05" value="${esc(vfx.spriteTintAlpha ?? 0)}" data-cs-float="vfx.spriteTintAlpha" style="flex:1" /></div></div>`
          }
        </div>

        <hr style="border:0;border-top:1px solid rgba(255,255,255,0.08);margin:10px 0" />

        <div class="cs-grid-3">
          <div class="cs-field"><label>HUD Badge Text</label><input type="text" maxlength="7" value="${esc(vfx.badgeLabel || "")}" data-cs-str="vfx.badgeLabel" placeholder="BLIGHT" /></div>
          <div class="cs-field"><label>Badge Text Color</label><input type="color" value="${esc(vfx.badgeColor || "#f8fafc")}" data-cs-str="vfx.badgeColor" /></div>
          <div class="cs-field"><label>Badge Pill BG</label><input type="color" value="${esc(vfx.badgeBgColor || "#581c87")}" data-cs-str="vfx.badgeBgColor" /></div>
        </div>
      </div>`;
  }

  function renderVfxPickerModal() {
    if (!state.vfxPickerOpen) {
      return "";
    }
    const q = state.vfxPickerSearch.trim().toLowerCase();
    const list = state.moves
      .filter(
        m =>
          !q
          || String(m.name || "")
            .toLowerCase()
            .includes(q)
          || String(m.id) === q
          || String(m.type || "")
            .toLowerCase()
            .includes(q),
      )
      .slice(0, 80);
    return `
      <div class="cs-modal-backdrop" data-cs-close-vfx-modal>
        <div class="cs-modal" onclick="event.stopPropagation()">
          <div class="cs-card-head" style="margin:0">
            <span class="cs-card-title">✨ Borrow Any Move Animation (${state.moves.length})</span>
            <button type="button" class="cs-btn sm" data-cs-close-vfx-modal>Close</button>
          </div>
          <input type="text" class="cs-search" id="cs-vfx-modal-search" value="${esc(state.vfxPickerSearch)}" placeholder="Search move animation (e.g. Roar of Time, Hex, Blizzard, Magma Storm)..." data-cs-vfx-search />
          <div class="cs-modal-list">
            ${list
              .map(
                m => `<button type="button" class="cs-btn sm" style="text-align:left" data-cs-pick-move-vfx="${m.id}">
                  <strong>${esc(m.name)}</strong><br><span style="font-size:10.5px;color:#8cb2a6">#${m.id} · ${esc(m.type || "")}</span>
                </button>`,
              )
              .join("")}
          </div>
        </div>
      </div>`;
  }

  function renderContent(root) {
    if (!root) {
      return;
    }
    if (!state.cbModel) {
      buildCbModel();
    }
    const entries = Object.values(state.current).sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || "")),
    );
    const q = state.search.trim().toLowerCase();
    const filtered = entries.filter(c => {
      if (state.filterKind !== "all" && c.kind !== state.filterKind) {
        return false;
      }
      if (q && !`${c.name} ${c.slug} ${c.enumKey} ${c.description}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const bp = getSelected();
    const errs = bp ? validateEntry(bp) : [];
    const refs = bp ? findCrossStudioRefs(bp.enumKey) : [];

    const sidebarHtml = `
      <aside class="cs-sidebar">
        <div class="cs-sidebar-head">
          <span class="cs-sidebar-title">Conditions (${entries.length})</span>
          <button type="button" class="cs-btn sm primary" data-cs-new="weather">+ New</button>
        </div>
        <div class="cs-kind-tabs">
          ${[
            ["all", "All"],
            ["weather", "🌩️"],
            ["terrain", "🌋"],
            ["status", "☠️"],
            ["hazard", "🛡️"],
          ]
            .map(
              ([k, lbl]) =>
                `<button type="button" class="cs-kind-tab${state.filterKind === k ? " active" : ""}" data-cs-filter="${k}" title="${k}">${lbl}</button>`,
            )
            .join("")}
        </div>
        <input type="text" class="cs-search" value="${esc(state.search)}" placeholder="Filter conditions..." data-cs-search />
        <div class="cs-list">
          ${
            filtered.length === 0
              ? `<div style="font-size:12px;color:#7da397;padding:12px 4px;text-align:center">No custom conditions yet.<br>Forge one with AI or clone a starter archetype!</div>`
              : filtered
                  .map(c => {
                    const km = KIND_META[c.kind] || KIND_META.weather;
                    const bg = c.vfx?.badgeBgColor || c.vfx?.groundColor || c.vfx?.ambientTint || km.accent;
                    const sub =
                      c.kind === "status"
                        ? c.status?.mode === "volatile"
                          ? "Volatile Status"
                          : `Primary #${c.id}`
                        : c.kind === "hazard"
                          ? c.hazard?.scope || "entry-hazard"
                          : `${km.label} #${c.id}`;
                    return `<button type="button" class="cs-list-item${state.selectedSlug === c.slug ? " active" : ""}" data-cs-select="${esc(c.slug)}">
                      <span class="cs-swatch" style="background:${esc(bg)}33;border-color:${esc(bg)}">${km.icon}</span>
                      <span class="cs-item-meta">
                        <div class="cs-item-name">${esc(c.name)}</div>
                        <div class="cs-item-sub">${esc(sub)} · ${esc(c.enumKey)}</div>
                      </span>
                      ${isEntryDirty(c.slug) ? '<span class="cs-dirty-dot" title="Unsaved changes"></span>' : ""}
                    </button>`;
                  })
                  .join("")
          }
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08)">
          <button type="button" class="cs-btn sm" data-cs-new="weather">+ Weather</button>
          <button type="button" class="cs-btn sm" data-cs-new="terrain">+ Terrain</button>
          <button type="button" class="cs-btn sm" data-cs-new="status">+ Status</button>
          <button type="button" class="cs-btn sm" data-cs-new="hazard">+ Hazard</button>
        </div>
      </aside>`;

    const aiCardHtml = `
      <section class="cs-card cs-ai-card">
        <div class="cs-card-head" style="margin-bottom:8px">
          <span class="cs-card-title">✨ AI Condition Forger <span class="cs-pill">Multi-Turn Mechanics + VFX</span></span>
          <div style="display:flex;gap:6px;align-items:center">
            <select data-cs-ai-kind style="background:rgba(5,13,12,0.9);border:1px solid rgba(255,255,255,0.16);border-radius:8px;color:#e6f2ee;padding:4px 8px;font-size:11.5px">
              <option value="">Auto Family</option>
              <option value="weather"${state.aiKindHint === "weather" ? " selected" : ""}>🌩️ Weather</option>
              <option value="terrain"${state.aiKindHint === "terrain" ? " selected" : ""}>🌋 Terrain</option>
              <option value="status"${state.aiKindHint === "status" ? " selected" : ""}>☠️ Status</option>
              <option value="hazard"${state.aiKindHint === "hazard" ? " selected" : ""}>🛡️ Hazard / Field</option>
            </select>
            ${state.aiUndoSnapshot ? `<button type="button" class="cs-btn sm" data-cs-ai-undo>↩ Undo AI Pass</button>` : ""}
          </div>
        </div>
        <div class="cs-ai-row">
          <input type="text" class="cs-ai-input" value="${esc(state.aiPrompt)}" data-cs-ai-prompt placeholder="${bp ? `Refine ${bp.name} (mechanics, V2 rules, or VFX: e.g. 'make the particles neon emerald and add +1 crit')…` : "Describe any custom Weather, Terrain, Status, or Field/Side Hazard + its VFX…"}" ${state.aiBusy ? "disabled" : ""} />
          ${
            state.aiBusy
              ? `<button type="button" class="cs-btn danger" data-cs-ai-cancel>Stop</button>`
              : `${bp ? `<button type="button" class="cs-btn primary" data-cs-ai-run="refine">✨ Refine ${esc(bp.name.slice(0, 16))}</button>` : ""}
                 <button type="button" class="cs-btn${bp ? "" : " primary"}" data-cs-ai-run="new">+ Forge New</button>`
          }
        </div>
        <div class="cs-ai-chips">
          ${AI_WACKY_CHIPS.map((c, i) => `<button type="button" class="cs-chip" data-cs-ai-chip="${i}">✨ ${esc(c.label)}</button>`).join("")}
        </div>
        ${state.aiBusy || state.aiStatus ? `<div style="margin-top:8px;font-size:12px;color:#6ee7b7" id="cs-ai-status-text">${state.aiBusy ? "⏳ " : "✓ "}${esc(state.aiStatus)}</div>` : ""}
        ${state.aiError ? `<div class="cs-errors" style="margin-top:8px">${esc(state.aiError)}</div>` : ""}
        ${
          state.aiHistory.length > 0
            ? `<div class="cs-ai-log">${state.aiHistory
                .map(
                  t =>
                    `<div class="${t.role === "user" ? "cs-ai-turn-u" : "cs-ai-turn-a"}"><strong>${t.role === "user" ? "You:" : "Forger:"}</strong> ${esc(t.content)}</div>`,
                )
                .join("")}</div>`
            : ""
        }
      </section>`;

    let mainBodyHtml = "";
    if (bp) {
      const cbHtml =
        state.cbModel && window.erCompositionBuilder
          ? window.erCompositionBuilder.sectionHtml(state.cbModel, bp, bp.slug, {
              title: "V2 Composition Rules (143 IFs × 128 DOs active while this condition is live)",
              emptyText:
                "Add any Ability/Item/Move V2 rule that fires on every affected battler while this condition is active!",
            })
          : "";

      mainBodyHtml = `
        <section class="cs-card">
          <div class="cs-card-head">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="cs-card-title">${KIND_META[bp.kind]?.icon || ""} ${esc(bp.name)}</span>
              <span class="cs-pill gold">${esc(bp.enumKey)}</span>
              ${typeof bp.id === "number" ? `<span class="cs-pill">#${bp.id}</span>` : ""}
              ${
                bp.vfx?.badgeLabel
                  ? `<span class="cs-badge-preview" style="color:${esc(bp.vfx.badgeColor || "#fff")};background:${esc(bp.vfx.badgeBgColor || "#4c1d95")}">${esc(bp.vfx.badgeLabel)}</span>`
                  : ""
              }
            </div>
            <div style="display:flex;gap:6px">
              <button type="button" class="cs-btn sm" data-cs-duplicate>Duplicate</button>
              <button type="button" class="cs-btn sm danger" data-cs-delete>Delete</button>
            </div>
          </div>
          ${errs.length > 0 ? `<div class="cs-errors" style="margin-bottom:10px">${errs.map(e => `<div>• ${esc(e)}</div>`).join("")}</div>` : ""}
          <div class="cs-grid-3" style="margin-bottom:8px">
            <div class="cs-field"><label>Display Name</label><input type="text" maxlength="40" value="${esc(bp.name)}" data-cs-str="name" /></div>
            <div class="cs-field"><label>Enum Key (Cross-Studio Param)</label><input type="text" maxlength="55" value="${esc(bp.enumKey)}" data-cs-enum-key /></div>
            <div class="cs-field">
              <label>Enabled</label>
              <label class="cs-check" style="margin-top:6px"><input type="checkbox"${bp.enabled === false ? "" : " checked"} data-cs-bool="enabled" /><span>Active in Game &amp; All Studios</span></label>
            </div>
          </div>
          <div class="cs-field">
            <label>In-Game Description</label>
            <input type="text" maxlength="260" value="${esc(bp.description)}" data-cs-str="description" />
          </div>
        </section>

        <div class="cs-workbench">
          ${renderVfxAtelier(bp)}
          <div style="display:flex;flex-direction:column;gap:14px;min-width:0">
            <section class="cs-card">
              <div class="cs-card-head">
                <span class="cs-card-title">⚙️ Native ${KIND_META[bp.kind]?.label || ""} Mechanics</span>
                <span class="cs-pill">Engine Native</span>
              </div>
              ${renderNativeMechanics(bp)}
            </section>
            <section class="cs-card">
              <div class="cs-card-head">
                <span class="cs-card-title">🔗 Cross-Studio Usage (${refs.length})</span>
                <span class="cs-pill gold">Live Parameter: ${esc(bp.enumKey)}</span>
              </div>
              ${
                refs.length > 0
                  ? `<div class="cs-ref-list">${refs.map(r => `<span class="cs-pill">${esc(r.studio)}: ${esc(r.name)}</span>`).join("")}</div>`
                  : `<div style="font-size:12px;color:#8cb2a6">Ready to pick as <strong>✦ ${esc(bp.name)}</strong> inside Ability Studio, Item Studio, Move Studio, Encounter Studio, and all AI Forgers right now!</div>`
              }
            </section>
          </div>
        </div>

        <section class="cs-card" id="cs-v2-composition-host">
          ${cbHtml}
        </section>`;
    } else {
      mainBodyHtml = `
        <section class="cs-card">
          <div class="cs-card-head">
            <span class="cs-card-title">🧪 Conditions Studio — Starter Archetypes</span>
            <span class="cs-pill gold">First-Class Cross-Studio Parameters</span>
          </div>
          <p style="font-size:12.5px;color:#a8c8be;margin:0 0 10px">
            Every Weather, Terrain, Status Condition, or Field/Side Hazard you forge here becomes an instant selectable parameter inside
            <strong>Ability Studio</strong>, <strong>Item Studio</strong>, <strong>Move Studio</strong>, <strong>Encounter Studio</strong>, and every AI Forger — with zero code changes.
          </p>
          <div class="cs-archetypes-grid">
            ${STARTER_ARCHETYPES.map((a, idx) => {
              const km = KIND_META[a.kind];
              return `<button type="button" class="cs-arch-card" data-cs-clone-arch="${idx}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                  <strong style="font-size:13.5px">${km.icon} ${esc(a.name)}</strong>
                  <span class="cs-pill">${esc(km.label)}</span>
                </div>
                <div style="font-size:11.5px;color:#9bc0b4;line-height:1.35">${esc(a.description)}</div>
              </button>`;
            }).join("")}
          </div>
        </section>`;
    }

    root.innerHTML = `
      <div class="cs-shell">
        ${sidebarHtml}
        <div class="cs-main">
          ${aiCardHtml}
          ${mainBodyHtml}
        </div>
      </div>
      ${renderVfxPickerModal()}`;

    if (bp) {
      startStageLoop();
      if (state.cbModel && window.erCompositionBuilder) {
        const host = document.getElementById("cs-v2-composition-host");
        if (host) {
          window.erCompositionBuilder.afterRender(host, state.cbModel, bp);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Deep field path setter + DOM event delegation
  // -------------------------------------------------------------------------
  function setPath(obj, path, value) {
    const parts = path.split(".");
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") {
        cur[parts[i]] = {};
      }
      cur = cur[parts[i]];
    }
    cur[parts.at(-1)] = value;
  }

  function handleInput(e) {
    const t = e.target;
    if (!t) {
      return false;
    }
    if (t.matches("[data-cs-search]")) {
      state.search = t.value;
      rerender();
      return true;
    }
    if (t.matches("[data-cs-vfx-search]")) {
      state.vfxPickerSearch = t.value;
      rerender();
      const el = document.getElementById("cs-vfx-modal-search");
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
      return true;
    }
    if (t.matches("[data-cs-ai-prompt]")) {
      state.aiPrompt = t.value;
      return true;
    }
    if (t.matches("[data-cs-ai-kind]")) {
      state.aiKindHint = t.value;
      return true;
    }

    const bp = getSelected();
    if (!bp) {
      return false;
    }

    // Forward V2 Composition Builder events
    const cbHost = t.closest("#cs-v2-composition-host");
    if (cbHost && state.cbModel && window.erCompositionBuilder) {
      const handled =
        e.type === "change"
          ? window.erCompositionBuilder.handleChange(e, state.cbModel, bp, () => {
              notifyChange();
              rerender();
            })
          : window.erCompositionBuilder.handleInput(e, state.cbModel, bp, () => {
              notifyChange();
            });
      if (handled) {
        return true;
      }
    }

    if (t.matches("[data-cs-enum-key]")) {
      bp.enumKey = t.value.toUpperCase().replace(/[^A-Z0-9_]/g, "");
      notifyChange();
      return true;
    }
    if (t.matches("[data-cs-status-mode]")) {
      bp.status = bp.status || {};
      bp.status.mode = t.value === "volatile" ? "volatile" : "primary";
      if (bp.status.mode === "volatile") {
        bp.id = undefined;
        bp.enumKey = canonicalEnumKey("status", bp.slug, "volatile");
      } else {
        bp.id = nextFreeId("status");
        bp.enumKey = canonicalEnumKey("status", bp.slug, "primary");
      }
      notifyChange();
      rerender();
      return true;
    }
    if (t.dataset.csStr) {
      setPath(bp, t.dataset.csStr, t.value);
      notifyChange();
      if (
        t.tagName === "SELECT"
        || t.dataset.csStr === "vfx.ambientSprite"
        || t.dataset.csStr === "vfx.animSourceKind"
      ) {
        rerender();
      }
      return true;
    }
    if (t.dataset.csNum) {
      setPath(bp, t.dataset.csNum, Math.round(Number(t.value) || 0));
      notifyChange();
      return true;
    }
    if (t.dataset.csFloat) {
      setPath(bp, t.dataset.csFloat, Number(t.value) || 0);
      notifyChange();
      return true;
    }
    if (t.dataset.csBool) {
      setPath(bp, t.dataset.csBool, Boolean(t.checked));
      notifyChange();
      return true;
    }
    if (t.dataset.csCsv) {
      const list = t.value
        .split(",")
        .map(s => s.trim().toUpperCase())
        .filter(Boolean);
      setPath(bp, t.dataset.csCsv, list);
      notifyChange();
      return true;
    }
    if (t.dataset.csFracs) {
      const list = t.value
        .split(",")
        .map(s => Number(s.trim()))
        .filter(n => Number.isFinite(n) && n >= 0 && n <= 0.5)
        .slice(0, 3);
      setPath(bp, t.dataset.csFracs, list);
      notifyChange();
      return true;
    }
    if (t.dataset.csStatMult) {
      bp.status = bp.status || { mode: "primary" };
      bp.status.statMultipliers = bp.status.statMultipliers || {};
      const num = Number(t.value);
      if (!Number.isFinite(num) || num === 1) {
        delete bp.status.statMultipliers[t.dataset.csStatMult];
      } else {
        bp.status.statMultipliers[t.dataset.csStatMult] = Math.max(0.1, Math.min(4, num));
      }
      notifyChange();
      return true;
    }
    if (t.dataset.csHzStat) {
      bp.hazard = bp.hazard || { scope: "entry-hazard" };
      bp.hazard.switchInStatChanges = bp.hazard.switchInStatChanges || {};
      const num = Math.round(Number(t.value) || 0);
      if (num === 0) {
        delete bp.hazard.switchInStatChanges[t.dataset.csHzStat];
      } else {
        bp.hazard.switchInStatChanges[t.dataset.csHzStat] = Math.max(-6, Math.min(6, num));
      }
      notifyChange();
      return true;
    }
    if (t.dataset.csMultVal) {
      const parts = t.dataset.csMultVal.split(".");
      const box = bp[parts[0]]?.[parts[1]];
      if (box) {
        box[t.dataset.csMultKey] = Math.max(0.1, Math.min(4, Number(t.value) || 1));
        notifyChange();
      }
      return true;
    }
    if (t.dataset.csMultType) {
      const parts = t.dataset.csMultType.split(".");
      const box = bp[parts[0]]?.[parts[1]];
      const oldK = t.dataset.csMultOld;
      if (box && oldK && t.value !== oldK) {
        const val = box[oldK];
        delete box[oldK];
        box[t.value] = val;
        notifyChange();
        rerender();
      }
      return true;
    }
    if (t.dataset.csUpload) {
      const file = t.files?.[0];
      if (!file) {
        return true;
      }
      const reader = new FileReader();
      reader.onload = () => {
        bp.vfx = bp.vfx || {};
        if (t.dataset.csUpload === "ambient") {
          bp.vfx.ambientSprite = "custom";
          bp.vfx.customAmbientDataUrl = String(reader.result || "");
        } else {
          bp.vfx.customBadgeDataUrl = String(reader.result || "");
        }
        notifyChange();
        rerender();
      };
      reader.readAsDataURL(file);
      return true;
    }
    return false;
  }

  function handleClick(e) {
    const t = e.target;
    if (!t) {
      return false;
    }
    const bp = getSelected();

    // Forward V2 Composition Builder clicks first
    const cbHost = t.closest("#cs-v2-composition-host");
    if (
      cbHost
      && bp
      && state.cbModel
      && window.erCompositionBuilder
      && window.erCompositionBuilder.handleClick(e, state.cbModel, bp, () => {
        notifyChange();
        rerender();
      })
    ) {
      return true;
    }

    const filterBtn = t.closest("[data-cs-filter]");
    if (filterBtn) {
      state.filterKind = filterBtn.dataset.csFilter;
      rerender();
      return true;
    }
    const selBtn = t.closest("[data-cs-select]");
    if (selBtn) {
      state.selectedSlug = selBtn.dataset.csSelect;
      state.aiHistory = [];
      state.aiUndoSnapshot = null;
      triggerStageAnim();
      rerender();
      return true;
    }
    const newBtn = t.closest("[data-cs-new]");
    if (newBtn) {
      createBlank(newBtn.dataset.csNew);
      return true;
    }
    const cloneArch = t.closest("[data-cs-clone-arch]");
    if (cloneArch) {
      const arch = STARTER_ARCHETYPES[Number(cloneArch.dataset.csCloneArch)];
      if (arch) {
        createFromArchetype(arch);
      }
      return true;
    }
    const aiChip = t.closest("[data-cs-ai-chip]");
    if (aiChip) {
      const chip = AI_WACKY_CHIPS[Number(aiChip.dataset.csAiChip)];
      if (chip) {
        state.aiPrompt = chip.prompt;
        state.aiKindHint = chip.kind || "";
        rerender();
      }
      return true;
    }
    const aiRun = t.closest("[data-cs-ai-run]");
    if (aiRun) {
      runAiForge(aiRun.dataset.csAiRun === "new");
      return true;
    }
    if (t.closest("[data-cs-ai-cancel]")) {
      state.aiAbort?.abort();
      return true;
    }
    if (t.closest("[data-cs-ai-undo]") && state.aiUndoSnapshot) {
      const snap = clone(state.aiUndoSnapshot);
      state.current[snap.slug] = snap;
      state.selectedSlug = snap.slug;
      state.aiUndoSnapshot = null;
      notifyChange();
      rerender();
      return true;
    }
    if (t.closest("[data-cs-play-vfx]")) {
      triggerStageAnim();
      return true;
    }
    if (t.closest("[data-cs-open-vfx-picker]")) {
      state.vfxPickerOpen = true;
      state.vfxPickerSearch = "";
      rerender();
      return true;
    }
    if (t.closest("[data-cs-close-vfx-modal]")) {
      state.vfxPickerOpen = false;
      rerender();
      return true;
    }
    const pickMove = t.closest("[data-cs-pick-move-vfx]");
    if (pickMove && bp) {
      bp.vfx = bp.vfx || {};
      bp.vfx.animSourceKind = "move";
      bp.vfx.animSourceMoveId = Number(pickMove.dataset.csPickMoveVfx);
      state.vfxPickerOpen = false;
      triggerStageAnim();
      notifyChange();
      rerender();
      return true;
    }
    const themeBtn = t.closest("[data-cs-theme]");
    if (themeBtn && bp) {
      const th = RECOLOR_THEMES.find(x => x.id === themeBtn.dataset.csTheme);
      if (th) {
        bp.vfx = bp.vfx || {};
        bp.vfx.animRecolor = clone(th.spec);
        triggerStageAnim();
        notifyChange();
        rerender();
      }
      return true;
    }
    const toggleType = t.closest("[data-cs-toggle-type]");
    if (toggleType && bp) {
      const path = toggleType.dataset.csToggleType;
      const tk = toggleType.dataset.csType;
      const parts = path.split(".");
      let cur = bp;
      for (let i = 0; i < parts.length - 1; i++) {
        cur[parts[i]] = cur[parts[i]] || {};
        cur = cur[parts[i]];
      }
      const last = parts.at(-1);
      const arr = Array.isArray(cur[last]) ? [...cur[last]] : [];
      const idx = arr.indexOf(tk);
      if (idx >= 0) {
        arr.splice(idx, 1);
      } else {
        arr.push(tk);
      }
      cur[last] = arr;
      notifyChange();
      rerender();
      return true;
    }
    const addMult = t.closest("[data-cs-mult-add]");
    if (addMult && bp) {
      const parts = addMult.dataset.csMultAdd.split(".");
      bp[parts[0]] = bp[parts[0]] || {};
      bp[parts[0]][parts[1]] = bp[parts[0]][parts[1]] || {};
      const nextT = ALL_TYPES.find(tk => bp[parts[0]][parts[1]][tk] === undefined) || "FIRE";
      bp[parts[0]][parts[1]][nextT] = 1.3;
      notifyChange();
      rerender();
      return true;
    }
    const delMult = t.closest("[data-cs-mult-del]");
    if (delMult && bp) {
      const parts = delMult.dataset.csMultDel.split(".");
      if (bp[parts[0]]?.[parts[1]]) {
        delete bp[parts[0]][parts[1]][delMult.dataset.csMultKey];
        notifyChange();
        rerender();
      }
      return true;
    }
    if (t.closest("[data-cs-duplicate]") && bp) {
      const copy = clone(bp);
      copy.name = `${bp.name.slice(0, 32)} Copy`;
      copy.slug = uniqueSlug(`${bp.slug}-copy`);
      createFromArchetype(copy);
      return true;
    }
    if (t.closest("[data-cs-delete]") && bp) {
      const refs = findCrossStudioRefs(bp.enumKey);
      const warn =
        refs.length > 0
          ? `Warning: ${bp.name} (${bp.enumKey}) is referenced by ${refs.length} item(s): ${refs.map(r => r.name).join(", ")}.\n\nDelete anyway?`
          : `Delete custom condition "${bp.name}"?`;
      if (window.confirm(warn)) {
        delete state.current[bp.slug];
        state.selectedSlug = Object.keys(state.current)[0] || null;
        notifyChange();
        rerender();
      }
      return true;
    }
    return false;
  }

  window.erConditionStudio = {
    init(opts) {
      const raw = opts?.conditions && typeof opts.conditions === "object" ? opts.conditions : {};
      state.baseline = clone(raw);
      state.current = clone(raw);
      state.selectedSlug = Object.keys(state.current)[0] || null;
      state.moves = Array.isArray(opts?.moves) ? opts.moves : [];
      state.movesById = new Map(state.moves.map(m => [Number(m.id), m]));
      state.vocabulary = opts?.vocabulary || null;
      state.blocks = opts?.blocks || null;
      state.gates = opts?.gates || null;
      state.aiEndpoint = opts?.aiEndpoint || "";
      state.callbacks = opts?.callbacks || {};
      state.getCrossStudioCatalogs = opts?.getCrossStudioCatalogs || (() => ({}));
      buildCbModel();
      state.callbacks.onCatalogChange?.(state.current);
    },
    renderContent,
    handleInput,
    handleClick,
    dirtyCount,
    buildDelta,
    markSaved() {
      state.baseline = clone(state.current);
      notifyChange();
    },
    getCatalog() {
      return state.current;
    },
    getBaselineMap() {
      return clone(state.baseline);
    },
    listConditions() {
      return Object.values(state.current);
    },
    openCondition(slug) {
      if (slug && state.current[slug]) {
        state.selectedSlug = slug;
      }
      rerender();
    },
    applyDelta(delta) {
      if (!delta || typeof delta !== "object") {
        return;
      }
      for (const [slug, val] of Object.entries(delta)) {
        if (val === null || val === undefined) {
          delete state.current[slug];
        } else {
          state.current[slug] = clone(val);
        }
      }
      state.callbacks.onCatalogChange?.(state.current);
      notifyChange();
    },
    refreshVocabulary() {
      buildCbModel();
    },
  };
})();
