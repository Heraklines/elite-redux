/*
 * Move Studio v1 — Relic Forge Workbench + 1,109-Move Deconstructed Explorer
 * Unifies Native Move Blocks, Borrowed Donor MoveAttrs, Ability Studio Rules & Timed Auras,
 * and Battle-Safe Item Studio Effects in a single intuitive visual editor.
 *
 * Exposes `window.erMoveStudio`.
 */
(() => {
  const RAW_ASSETS = "https://assets.pkex.uk";
  const POKEAPI_SPRITE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
  const CUSTOM_MOVE_ID_MIN = 7000;
  const CUSTOM_MOVE_ID_MAX = 7999;

  // Standard Gen-9 18-type effectiveness chart for the "Try It" Simulator
  const TYPE_CHART = {
    NORMAL: { ROCK: 0.5, GHOST: 0, STEEL: 0.5 },
    FIGHTING: {
      NORMAL: 2,
      FLYING: 0.5,
      POISON: 0.5,
      ROCK: 2,
      BUG: 0.5,
      GHOST: 0,
      STEEL: 2,
      PSYCHIC: 0.5,
      ICE: 2,
      DARK: 2,
      FAIRY: 0.5,
    },
    FLYING: { FIGHTING: 2, ROCK: 0.5, BUG: 2, STEEL: 0.5, GRASS: 2, ELECTRIC: 0.5 },
    POISON: { POISON: 0.5, GROUND: 0.5, ROCK: 0.5, GHOST: 0.5, STEEL: 0, GRASS: 2, FAIRY: 2 },
    GROUND: { FLYING: 0, POISON: 2, ROCK: 2, BUG: 0.5, STEEL: 2, FIRE: 2, GRASS: 0.5, ELECTRIC: 2 },
    ROCK: { FIGHTING: 0.5, FLYING: 2, GROUND: 0.5, BUG: 2, STEEL: 0.5, FIRE: 2, ICE: 2 },
    BUG: {
      FIGHTING: 0.5,
      FLYING: 0.5,
      POISON: 0.5,
      GHOST: 0.5,
      STEEL: 0.5,
      FIRE: 0.5,
      GRASS: 2,
      PSYCHIC: 2,
      DARK: 2,
      FAIRY: 0.5,
    },
    GHOST: { NORMAL: 0, GHOST: 2, PSYCHIC: 2, DARK: 0.5 },
    STEEL: { ROCK: 2, STEEL: 0.5, FIRE: 0.5, WATER: 0.5, ELECTRIC: 0.5, ICE: 2, FAIRY: 2 },
    FIRE: { ROCK: 0.5, BUG: 2, STEEL: 2, FIRE: 0.5, WATER: 0.5, GRASS: 2, ICE: 2, DRAGON: 0.5 },
    WATER: { GROUND: 2, ROCK: 2, FIRE: 2, WATER: 0.5, GRASS: 0.5, DRAGON: 0.5 },
    GRASS: {
      FLYING: 0.5,
      POISON: 0.5,
      GROUND: 2,
      ROCK: 2,
      BUG: 0.5,
      STEEL: 0.5,
      FIRE: 0.5,
      WATER: 2,
      GRASS: 0.5,
      DRAGON: 0.5,
    },
    ELECTRIC: { FLYING: 2, GROUND: 0, WATER: 2, GRASS: 0.5, ELECTRIC: 0.5, DRAGON: 0.5 },
    PSYCHIC: { FIGHTING: 2, POISON: 2, STEEL: 0.5, PSYCHIC: 0.5, DARK: 0 },
    ICE: { FLYING: 2, GROUND: 2, STEEL: 0.5, FIRE: 0.5, WATER: 0.5, GRASS: 2, ICE: 0.5, DRAGON: 2 },
    DRAGON: { STEEL: 0.5, DRAGON: 2, FAIRY: 0 },
    DARK: { FIGHTING: 0.5, GHOST: 2, PSYCHIC: 2, DARK: 0.5, FAIRY: 0.5 },
    FAIRY: { FIGHTING: 2, POISON: 0.5, STEEL: 0.5, FIRE: 0.5, DRAGON: 2, DARK: 2 },
  };

  const TYPE_COLORS = {
    NORMAL: "#9ca3af",
    FIGHTING: "#dc2626",
    FLYING: "#60a5fa",
    POISON: "#a855f7",
    GROUND: "#d97706",
    ROCK: "#b45309",
    BUG: "#84cc16",
    GHOST: "#7c3aed",
    STEEL: "#94a3b8",
    FIRE: "#f97316",
    WATER: "#3b82f6",
    GRASS: "#22c55e",
    ELECTRIC: "#eab308",
    PSYCHIC: "#ec4899",
    ICE: "#22d3ee",
    DRAGON: "#6366f1",
    DARK: "#475569",
    FAIRY: "#f472b6",
  };

  const state = {
    initialized: false,
    vocab: null,
    mechanics: null,
    movesById: new Map(),
    species: [],
    speciesById: new Map(),
    abilityVocab: null,
    retiredId: 0,
    itemVocab: null,
    itemCatalog: [],
    baseline: {},
    current: {},
    view: "gallery", // "gallery" | "workbench"
    activeSlug: null,
    openPopover: null, // "type" | "stats" | "target" | "flags" | "anim" | "charge" | "learnsets" | null
    // Explorer filters
    explorerQuery: "",
    explorerType: "",
    explorerCategory: "",
    explorerFlag: "",
    explorerOnlyEffects: false,
    // Unified 4-tab Visual Effect Palette Modal
    paletteOpen: false,
    paletteTab: "move", // "move" | "borrow" | "ability" | "item"
    paletteQuery: "",
    paletteCategory: "",
    paletteMoment: "move.on-hit",
    paletteTargetHookIdx: null, // when picking an Ability condition/effect for an existing hook
    palettePickMode: null, // null | "ability-cond" | "ability-effect" | "anim" | "species"
    speciesPickCtx: null, // { target: "dist", kind } | { target: "sim", side } | null
    aiEndpoint: "",
    aiPrompt: "",
    aiBusy: false,
    aiStatus: "",
    aiError: "",
    aiExplanation: "",
    aiAbort: null,
    aiThreads: {},
    // Live Battle VFX Animation Canvas & Recolor Atelier
    vfxPlaying: true,
    vfxTarget: "main", // "main" | "charge"
    vfxFrameIdx: 0,
    vfxLastTs: 0,
    vfxRafId: 0,
    vfxAnimKey: "",
    vfxJsonCache: new Map(),
    vfxSheetCache: new Map(),
    vfxSpriteCache: new Map(),
    vfxOffscreen: null,
    // Try It Simulator state
    sim: {
      attackerId: 25, // Pikachu
      defenderId: 6, // Charizard
      attackerHpPct: 100,
      defenderHpPct: 100,
      defenderStatus: "NONE",
      weather: "NONE",
      terrain: "NONE",
      isCrit: false,
    },
    onDirtyChange: null,
    rootEl: null,
  };

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function slugify(name) {
    return String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 44);
  }

  function prettify(s) {
    return String(s || "")
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, c => c.toUpperCase());
  }

  function typeColor(t) {
    return TYPE_COLORS[String(t || "NORMAL").toUpperCase()] || "#64748b";
  }

  /** Highest custom-range id in a move map. */
  function highestCustomId(map) {
    let high = 0;
    for (const bp of Object.values(map)) {
      if (bp && Number.isInteger(bp.id) && bp.id > high && bp.id <= CUSTOM_MOVE_ID_MAX) {
        high = bp.id;
      }
    }
    return high;
  }

  function nextCustomId() {
    // Saves refer to moves by id, so a deleted move's id is never handed out again.
    const next =
      Math.max(
        CUSTOM_MOVE_ID_MIN - 1,
        state.retiredId,
        highestCustomId(state.current),
        highestCustomId(state.baseline),
      ) + 1;
    if (next <= CUSTOM_MOVE_ID_MAX) {
      return next;
    }
    const used = new Set();
    for (const bp of Object.values(state.current)) {
      if (bp && Number.isInteger(bp.id)) {
        used.add(bp.id);
      }
    }
    for (const bp of Object.values(state.baseline)) {
      if (bp && Number.isInteger(bp.id)) {
        used.add(bp.id);
      }
    }
    for (let id = CUSTOM_MOVE_ID_MIN; id <= CUSTOM_MOVE_ID_MAX; id++) {
      if (!used.has(id)) {
        return id;
      }
    }
    return CUSTOM_MOVE_ID_MIN;
  }

  function uniqueSlug(base) {
    let s = slugify(base) || "custom_move";
    if (s.length < 2) {
      s = `${s}_move`;
    }
    if (!state.current[s]) {
      return s;
    }
    let n = 2;
    while (state.current[`${s}_${n}`]) {
      n++;
    }
    return `${s}_${n}`;
  }

  function notifyDirty() {
    if (typeof state.onDirtyChange === "function") {
      state.onDirtyChange();
    }
  }

  function activeMove() {
    return state.activeSlug ? state.current[state.activeSlug] || null : null;
  }

  function spriteUrlForSpecies(sp) {
    if (!sp) {
      return "";
    }
    if (sp.slug) {
      return `${RAW_ASSETS}/images/pokemon/elite-redux/${sp.slug}/front.png`;
    }
    return `${POKEAPI_SPRITE}/${sp.dex || sp.id}.png`;
  }

  function speciesFallbackUrl(sp) {
    if (!sp) {
      return "";
    }
    return `${POKEAPI_SPRITE}/${sp.dex || sp.id}.png`;
  }

  function formatItemEffectLabel(effDef, params) {
    if (!effDef) {
      return "";
    }
    const pMap = {};
    for (const p of effDef.params || []) {
      const k = p.id || p.key;
      const raw = params && params[k] !== undefined ? params[k] : p.default === undefined ? p.defaultValue : p.default;
      pMap[k] = p.optionLabels?.[raw] || (typeof raw === "string" ? prettify(raw) : raw);
    }
    return String(effDef.label || effDef.id || "").replace(/\{(\w+)\}/g, (_, k) =>
      pMap[k] === undefined ? k : String(pMap[k]),
    );
  }

  function getBlockDef(id) {
    return (state.vocab?.blocks || []).find(b => b.id === id) || null;
  }

  function getFlagMeta(id) {
    return (state.vocab?.flags || []).find(f => f.id === id) || null;
  }

  function computeSynergies(bp) {
    const out = new Set();
    for (const f of bp.flags || []) {
      const meta = getFlagMeta(f);
      for (const s of meta?.synergies || []) {
        out.add(s);
      }
    }
    if (bp.category !== "STATUS" && bp.power > 0 && bp.power <= 60) {
      out.add("Technician (1.5×)");
    }
    if (bp.chance > 0 && bp.chance < 100 && bp.category !== "STATUS") {
      out.add("Sheer Force (1.3×)");
      out.add("Serene Grace (2× chance)");
    }
    if ((bp.nativeBlocks || []).some(b => b.block === "move.multi-hit")) {
      out.add("Skill Link (Max hits)");
      out.add("Loaded Dice");
    }
    if ((bp.nativeBlocks || []).some(b => b.block === "move.high-crit" || b.block === "move.always-crit")) {
      out.add("Sniper (2.25× crit)");
      out.add("Super Luck");
    }
    return [...out];
  }

  function lintMove(bp) {
    const errors = [];
    const warnings = [];
    if (!bp.name?.trim()) {
      errors.push("Give the move a name.");
    }
    if (bp.mode === "custom" && (bp.id < CUSTOM_MOVE_ID_MIN || bp.id > CUSTOM_MOVE_ID_MAX)) {
      errors.push(`Custom move ID must be ${CUSTOM_MOVE_ID_MIN}-${CUSTOM_MOVE_ID_MAX}.`);
    }
    if (bp.pp < 1 || bp.pp > 64) {
      errors.push("PP must be 1–64.");
    }
    if (bp.accuracy !== -1 && (bp.accuracy < 1 || bp.accuracy > 100)) {
      errors.push("Accuracy must be -1 (never miss) or 1–100.");
    }
    if (bp.category !== "STATUS" && bp.power === -1) {
      const hasVar = (bp.nativeBlocks || []).some(b =>
        [
          "move.fixed-damage",
          "move.level-damage",
          "move.target-half-hp",
          "move.match-hp",
          "move.user-hp-damage",
          "move.ohko",
          "move.user-hp-power",
          "move.target-hp-power",
          "move.weight-power",
          "move.compare-weight-power",
          "move.gyro-ball-power",
          "move.electro-ball-power",
        ].includes(b.block),
      );
      if (!hasVar && (bp.borrowedAttrs || []).length === 0) {
        warnings.push("Attacking move has variable (-1) power without a fixed/variable damage block.");
      }
    }
    if (bp.category === "STATUS" && bp.power > 0) {
      warnings.push("Status moves ignore Base Power.");
    }
    if (
      (bp.moveClass === "ChargingAttackMove" || bp.moveClass === "ChargingSelfStatusMove")
      && !bp.chargeText?.trim()
    ) {
      warnings.push("Add a custom charge message for this two-turn move.");
    }
    for (const a of bp.auras || []) {
      if (!a.rules || a.rules.length === 0) {
        errors.push(`Aura "${a.name}" needs at least 1 Ability/Item rule.`);
      }
    }
    return { errors, warnings };
  }

  function totalEffectCount(bp) {
    return (
      (bp.nativeBlocks?.length || 0)
      + (bp.borrowedAttrs?.length || 0)
      + (bp.abilityHooks?.length || 0)
      + (bp.auras?.length || 0)
      + (bp.itemEffects?.length || 0)
    );
  }

  function createBlankMove() {
    const id = nextCustomId();
    const slug = uniqueSlug(`custom_move_${id}`);
    const bp = {
      version: 1,
      id,
      slug,
      name: "New Custom Move",
      description: "A custom technique forged in Move Studio.",
      mode: "custom",
      moveClass: "AttackMove",
      type: "NORMAL",
      category: "PHYSICAL",
      power: 80,
      accuracy: 100,
      pp: 15,
      priority: 0,
      chance: -1,
      target: "NEAR_OTHER",
      flags: ["MAKES_CONTACT"],
      animSourceMoveId: 33, // Tackle
      nativeBlocks: [],
      borrowedAttrs: [],
      abilityHooks: [],
      auras: [],
      itemEffects: [],
    };
    state.current[slug] = bp;
    state.activeSlug = slug;
    state.view = "workbench";
    state.openPopover = null;
    notifyDirty();
    rerender();
  }

  function createFromArchetype(archId) {
    const arch = (window.erMoveArchetypes || []).find(a => a.id === archId);
    if (!arch) {
      return;
    }
    const bp = clone(arch.template);
    bp.id = nextCustomId();
    bp.slug = uniqueSlug(bp.slug || bp.name);
    state.current[bp.slug] = bp;
    state.activeSlug = bp.slug;
    state.view = "workbench";
    state.openPopover = null;
    notifyDirty();
    rerender();
  }

  function cloneOrPatchExistingMove(moveId, mode) {
    const src = state.movesById.get(Number(moveId));
    if (!src) {
      return;
    }
    // Check if an override for this exact move already exists
    if (mode === "override") {
      const existing = Object.values(state.current).find(m => m.mode === "override" && m.id === src.id);
      if (existing) {
        state.activeSlug = existing.slug;
        state.view = "workbench";
        state.openPopover = null;
        rerender();
        return;
      }
    }
    const isCustom = mode !== "override";
    const slug = uniqueSlug(isCustom ? `${src.name}_remix` : `patch_${src.name}`);
    // Preserve Tier-1 blocks AND borrow any Tier-2 unmapped signature attrs automatically!
    const borrowed = (src.rawAttrs || [])
      .filter(a => !a.mappedBlock)
      .map(a => ({
        sourceMoveId: src.id,
        attrIndex: a.index,
        isCharge: Boolean(a.isCharge),
        label: `${src.name}: ${a.label}`,
      }));
    const bp = {
      version: 1,
      id: isCustom ? nextCustomId() : src.id,
      slug,
      name: isCustom ? `${src.name} II` : src.name,
      description: src.description || "",
      mode: isCustom ? "custom" : "override",
      baseMoveId: src.id,
      moveClass: src.moveClass || "AttackMove",
      type: src.type || "NORMAL",
      category: src.category || "PHYSICAL",
      power: src.power,
      accuracy: src.accuracy,
      pp: src.pp,
      priority: src.priority || 0,
      chance: src.chance ?? -1,
      target: src.target || "NEAR_OTHER",
      flags: clone(src.flags || []),
      animSourceMoveId: src.animId || src.id,
      ...(src.chargeText ? { chargeText: src.chargeText } : {}),
      nativeBlocks: clone(src.blocks || []),
      borrowedAttrs: borrowed,
      abilityHooks: [],
      auras: [],
      itemEffects: [],
    };
    state.current[slug] = bp;
    state.activeSlug = slug;
    state.view = "workbench";
    state.openPopover = null;
    notifyDirty();
    rerender();
  }

  // ---- Try It Live Damage & Mechanics Simulator ----
  function runSimulator(bp) {
    const atk = state.speciesById.get(state.sim.attackerId) || state.species[0];
    const def = state.speciesById.get(state.sim.defenderId) || state.species[1] || atk;
    const atkTypes = (atk?.types || ["NORMAL"]).map(t => String(t).toUpperCase());
    const defTypes = (def?.types || ["NORMAL"]).map(t => String(t).toUpperCase());
    const sim = state.sim;
    const log = [];

    // 1. Resolve effective move type
    let effType = bp.type || "NORMAL";
    const matchUser = (bp.nativeBlocks || []).find(b => b.block === "move.match-user-type");
    if (matchUser) {
      effType = matchUser.params?.slot === "SECONDARY" && atkTypes[1] ? atkTypes[1] : atkTypes[0];
      log.push(`Type shifts to user's ${prettify(effType)} type.`);
    }
    for (const h of bp.abilityHooks || []) {
      if (h.moment === "move.calc-type" && h.overrideType) {
        effType =
          h.overrideType === "USER_PRIMARY"
            ? atkTypes[0]
            : h.overrideType === "USER_SECONDARY"
              ? atkTypes[1] || atkTypes[0]
              : h.overrideType;
        log.push(`Ability Hook shifts move type → ${prettify(effType)}.`);
      }
    }

    // 2. Resolve effectiveness (including Dual-Type & Type Overrides)
    const calcVs = (mType, targetTypes) => {
      const chart = TYPE_CHART[mType] || {};
      let m = 1;
      for (const dt of targetTypes) {
        if (chart[dt] !== undefined) {
          m *= chart[dt];
        }
      }
      return m;
    };
    let mult = calcVs(effType, defTypes);
    for (const b of bp.nativeBlocks || []) {
      if (b.block === "move.dual-type" && b.params?.secondType) {
        const m2 = calcVs(b.params.secondType, defTypes);
        mult *= m2;
        log.push(`Dual-Type (+${prettify(b.params.secondType)}) applies ×${m2}.`);
      }
      if (
        b.block === "move.super-effective-vs-type"
        && b.params?.vsType
        && defTypes.includes(String(b.params.vsType).toUpperCase())
      ) {
        const override = Number(b.params.multiplier || 2);
        mult = mult === 0 ? override : Math.max(mult, override);
        log.push(`Type Override vs ${prettify(b.params.vsType)} → ${override}×!`);
      }
      if (b.block === "move.hits-same-type" && defTypes.includes(effType) && mult < 1) {
        mult = 1;
        log.push("Ignores same-type resistance → 1×.");
      }
    }

    // 3. Resolve effective Base Power
    let power = bp.category === "STATUS" ? 0 : Math.max(0, bp.power);
    for (const b of bp.nativeBlocks || []) {
      if (b.block === "move.user-hp-power") {
        power = Math.max(1, Math.floor((Number(b.params?.maxPower || 150) * sim.attackerHpPct) / 100));
        log.push(`User HP Scaling (${sim.attackerHpPct}% HP) → ${power} BP.`);
      }
      if (b.block === "move.target-hp-power") {
        power = Math.max(1, Math.floor((Number(b.params?.maxPower || 120) * sim.defenderHpPct) / 100));
        log.push(`Target HP Scaling (${sim.defenderHpPct}% HP) → ${power} BP.`);
      }
      if (b.block === "move.conditional-power") {
        const cond = b.params?.condition;
        const m = Number(b.params?.multiplier || 2);
        const hit =
          (cond === "TARGET_STATUSED" && sim.defenderStatus !== "NONE")
          || (cond === "TARGET_POISONED" && (sim.defenderStatus === "POISON" || sim.defenderStatus === "TOXIC"))
          || (cond === "TARGET_BELOW_HALF" && sim.defenderHpPct <= 50)
          || (cond === "USER_BELOW_HALF" && sim.attackerHpPct <= 50)
          || (cond === "ANY_WEATHER" && sim.weather !== "NONE")
          || (cond === "ANY_TERRAIN" && sim.terrain !== "NONE");
        if (hit) {
          power = Math.floor(power * m);
          log.push(`Conditional Power (${prettify(cond)}) triggers → ×${m} (${power} BP)!`);
        }
      }
      if (b.block === "move.multi-hit") {
        const ht = b.params?.hitType || "TWO_TO_FIVE";
        const hits = ht === "TWO" ? 2 : ht === "THREE" ? 3 : ht === "TEN" ? 10 : 3;
        if (b.params?.escalating) {
          const total = power * ((hits * (hits + 1)) / 2);
          log.push(`Escalating ${hits}-Hit Combo → ${total} effective total BP!`);
          power = total;
        } else {
          log.push(`Multi-Hit (${ht}) → ~${hits} hits (${power * hits} total BP).`);
          power *= hits;
        }
      }
    }
    for (const h of bp.abilityHooks || []) {
      if (h.moment === "move.calc-power") {
        const m = Number(h.powerMultiplier || 1);
        const add = Number(h.powerAdd || 0);
        // Estimate simple condition match for live feedback
        const conds = h.if || [];
        let matched = true;
        for (const c of conds) {
          if (c.block === "hp.at-most" && sim.attackerHpPct > Number(c.params?.pct || 50)) {
            matched = false;
          }
          if (c.block === "status.has-any" && sim.defenderStatus === "NONE") {
            matched = false;
          }
          if (c.block === "field.weather" && sim.weather !== c.params?.weather) {
            matched = false;
          }
          if (c.block === "field.terrain" && sim.terrain !== c.params?.terrain) {
            matched = false;
          }
        }
        if (matched && (m !== 1 || add !== 0)) {
          power = Math.max(1, Math.floor((power + add) * m));
          log.push(`Ability Hook (${h.label || "calc-power"}) triggered → ${power} BP!`);
        }
      }
    }

    // 4. Weather / Terrain / STAB / Crit damage estimate (Lv 50 standard)
    let dmgMin = 0;
    let dmgMax = 0;
    let pctMin = 0;
    let pctMax = 0;
    const isStab = atkTypes.includes(effType);
    const atkStats = atk?.baseStats || atk?.stats || [80, 90, 80, 90, 80, 80];
    const defStats = def?.baseStats || def?.stats || [80, 80, 80, 80, 80, 80];
    const defMaxHp = Math.floor(defStats[0] * 2 + 60);
    const useDefAtk = (bp.nativeBlocks || []).some(b => b.block === "move.use-def-as-atk");
    const hitsDef = (bp.nativeBlocks || []).some(b => b.block === "move.hits-def");
    const alwaysCrit = (bp.nativeBlocks || []).some(b => b.block === "move.always-crit");
    const crit = sim.isCrit || alwaysCrit;

    if (bp.category !== "STATUS" && power > 0 && mult > 0) {
      const offBase = useDefAtk ? atkStats[2] : bp.category === "PHYSICAL" ? atkStats[1] : atkStats[3];
      const defBase = bp.category === "PHYSICAL" || hitsDef ? defStats[2] : defStats[4];
      const offStat = offBase * 2 + 20;
      const defStat = Math.max(1, defBase * 2 + 20);
      let base = Math.floor((22 * power * offStat) / defStat / 50 + 2);
      if (isStab) {
        base = Math.floor(base * 1.5);
      }
      if (sim.weather === "SUNNY" && effType === "FIRE") {
        base = Math.floor(base * 1.5);
      }
      if (sim.weather === "SUNNY" && effType === "WATER") {
        base = Math.floor(base * 0.5);
      }
      if (sim.weather === "RAIN" && effType === "WATER") {
        base = Math.floor(base * 1.5);
      }
      if (sim.weather === "RAIN" && effType === "FIRE") {
        base = Math.floor(base * 0.5);
      }
      if (sim.terrain === "ELECTRIC" && effType === "ELECTRIC") {
        base = Math.floor(base * 1.3);
      }
      if (sim.terrain === "GRASSY" && effType === "GRASS") {
        base = Math.floor(base * 1.3);
      }
      if (sim.terrain === "PSYCHIC" && effType === "PSYCHIC") {
        base = Math.floor(base * 1.3);
      }
      if (crit) {
        base = Math.floor(base * 1.5);
      }
      base = Math.floor(base * mult);
      dmgMin = Math.max(1, Math.floor(base * 0.85));
      dmgMax = Math.max(1, base);
      pctMin = Math.round((dmgMin / defMaxHp) * 100);
      pctMax = Math.round((dmgMax / defMaxHp) * 100);
    }

    // 5. Log post-hit effects across all layers
    for (const b of bp.nativeBlocks || []) {
      const defB = getBlockDef(b.block);
      if (defB && !["damage", "type", "multi-crit"].includes(defB.category)) {
        log.push(`[Move] ${defB.label}`);
      }
    }
    for (const br of bp.borrowedAttrs || []) {
      log.push(`[Borrowed] ${br.label || `Move #${br.sourceMoveId} attr #${br.attrIndex}`}`);
    }
    for (const h of bp.abilityHooks || []) {
      if (!h.moment.startsWith("move.calc-")) {
        log.push(`[Ability ${h.moment}] ${(h.do || []).map(d => d.block).join(", ") || "(select DO effect)"}`);
      }
    }
    for (const a of bp.auras || []) {
      log.push(
        `[Timed Aura] Applies "${a.name}" to ${a.target} (${a.duration}, ${a.rules.length} rule${a.rules.length === 1 ? "" : "s"}).`,
      );
    }
    for (const ie of bp.itemEffects || []) {
      log.push(`[Item ${ie.trigger}] ${ie.effect.block} → ${ie.target}`);
    }

    return { atk, def, effType, power, mult, isStab, crit, dmgMin, dmgMax, pctMin, pctMax, log };
  }

  // ---- Rendering: Gallery Home ----

  // ===========================================================================
  // Live Battle VFX Animation Player & Recolor Atelier + AI Move Builder
  // ===========================================================================
  const VFX_RECOLOR_PRESETS = [
    { id: "original", label: "Original", swatch: "#cbd5e1", spec: null },
    {
      id: "match-type",
      label: "Match Move Type",
      swatch: "linear-gradient(135deg,#f97316,#3b82f6,#a855f7)",
      spec: "MATCH_TYPE",
    },
    {
      id: "cosmic-void",
      label: "Cosmic Void",
      swatch: "#8b5cf6",
      spec: { hue: -85, saturate: 1.55, brightness: 0.9, tint: "#8b5cf6", tintStrength: 0.65 },
    },
    {
      id: "blood-moon",
      label: "Blood Moon",
      swatch: "#e11d48",
      spec: { hue: -30, saturate: 1.85, brightness: 0.92, tint: "#e11d48", tintStrength: 0.72 },
    },
    {
      id: "emerald-plasma",
      label: "Emerald Plasma",
      swatch: "#10b981",
      spec: { hue: 105, saturate: 1.65, brightness: 1.12, tint: "#10b981", tintStrength: 0.6 },
    },
    {
      id: "frostfire-cyan",
      label: "Frostfire Cyan",
      swatch: "#06b6d4",
      spec: { hue: 175, saturate: 1.55, brightness: 1.15, tint: "#06b6d4", tintStrength: 0.62 },
    },
    {
      id: "solar-gold",
      label: "Solar Gold",
      swatch: "#f59e0b",
      spec: { hue: 25, saturate: 1.75, brightness: 1.25, tint: "#f59e0b", tintStrength: 0.65 },
    },
    {
      id: "toxic-neon",
      label: "Toxic Neon",
      swatch: "#84cc16",
      spec: { hue: 80, saturate: 2.1, brightness: 1.1, tint: "#84cc16", tintStrength: 0.68 },
    },
    {
      id: "phantom-invert",
      label: "Phantom Invert",
      swatch: "#c084fc",
      spec: { hue: 0, saturate: 1.4, brightness: 1.05, invert: true, tint: "#a855f7", tintStrength: 0.45 },
    },
    {
      id: "obsidian-eclipse",
      label: "Obsidian Eclipse",
      swatch: "#334155",
      spec: { hue: 0, saturate: 0.25, brightness: 0.58, tint: "#475569", tintStrength: 0.75 },
    },
  ];

  const VFX_QUICK_DONORS = [
    { id: 63, label: "Hyper Beam" },
    { id: 53, label: "Flamethrower" },
    { id: 56, label: "Hydro Pump" },
    { id: 85, label: "Thunderbolt" },
    { id: 58, label: "Ice Beam" },
    { id: 247, label: "Shadow Ball" },
    { id: 585, label: "Moonblast" },
    { id: 434, label: "Draco Meteor" },
    { id: 459, label: "Roar of Time" },
    { id: 460, label: "Spacial Rend" },
    { id: 449, label: "Judgment" },
    { id: 94, label: "Psychic" },
    { id: 89, label: "Earthquake" },
    { id: 309, label: "Meteor Mash" },
    { id: 153, label: "Explosion" },
    { id: 433, label: "Trick Room" },
  ];

  const AI_WACKY_PROMPTS = [
    {
      label: "Chrono Inversion",
      prompt:
        "Chrono Inversion: 95 BP Psychic Special move that inverts all of the target's stat stages, activates Inverse Room for 5 turns, and grants the user a 3-turn Chrono Warp aura (+1 priority to Psychic moves). Reuse Roar of Time animation recolored Cosmic Void inverted violet.",
    },
    {
      label: "Vampiric Roulette",
      prompt:
        "Vampiric Roulette: 85 BP Ghost adaptive move (Physical if Atk > SpA else Special) that splits HP like Pain Split, drains 50% of damage dealt, swaps held items, and curses the target with a 3-turn Blood Hex aura. Reuse Shadow Ball recolored Blood Moon crimson.",
    },
    {
      label: "Gravity Anvil",
      prompt:
        "Gravity Anvil: 105 BP Steel Physical hammer move that breaks screens, summons Gravity for 5 turns, and chains an automatic 45 BP Earthquake follow-up hit. Reuse Meteor Mash recolored dark obsidian cyan, 1.35x scale, slower heavy impact.",
    },
    {
      label: "Prismatic Mirror Dance",
      prompt:
        "Prismatic Mirror Dance: 80 BP Fairy never-miss Dance move that copies the target's stat boosts, swaps all hazards and screens via Court Change, adds Fairy typing to the target, and deals 1.5x power if the target has any stat boosts. Reuse Moonblast recolored vibrant emerald prism.",
    },
    {
      label: "Plague Meteor",
      prompt:
        "Plague Meteor: 115 BP Poison Special bomb move that inflicts Bleed (ER_BLEED) at 50% chance, ignores Substitute and Protect, and heals the user for 25% HP on KO. Reuse Draco Meteor recolored toxic neon green.",
    },
    {
      label: "Frostfire Tempest",
      prompt:
        "Frostfire Tempest: 95 BP Ice Special wind move that is 2x super-effective against Water-types, inflicts Frostbite (30%), doubles power during Sun or Snow, and reuses Fire Blast recolored glowing frostfire cyan.",
    },
  ];

  function moveAnimSlug(moveName) {
    return (
      String(moveName || "tackle")
        .toLowerCase()
        .replace(/['’]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "tackle"
    );
  }

  function hasActiveRecolor(rc) {
    if (!rc || typeof rc !== "object") {
      return false;
    }
    return Boolean(
      (rc.hue && rc.hue !== 0)
        || (rc.saturate !== undefined && Math.abs(rc.saturate - 1) > 0.01)
        || (rc.brightness !== undefined && Math.abs(rc.brightness - 1) > 0.01)
        || rc.tint
        || rc.invert
        || (rc.speed !== undefined && Math.abs(rc.speed - 1) > 0.01)
        || (rc.scale !== undefined && Math.abs(rc.scale - 1) > 0.01)
        || (rc.angleOffset && rc.angleOffset !== 0)
        || (rc.opacity !== undefined && Math.abs(rc.opacity - 1) > 0.01)
        || rc.flipX
        || rc.flipY
        || rc.additive,
    );
  }

  function getActiveRecolor(bp) {
    if (!bp) {
      return {};
    }
    const key = state.vfxTarget === "charge" ? "chargeAnimRecolor" : "animRecolor";
    return bp[key] && typeof bp[key] === "object" ? bp[key] : {};
  }

  function setActiveRecolor(bp, mutator) {
    const key = state.vfxTarget === "charge" ? "chargeAnimRecolor" : "animRecolor";
    const next = { ...(bp[key] || {}) };
    mutator(next);
    const clean = {};
    if (next.hue) {
      clean.hue = next.hue;
    }
    if (next.saturate !== undefined && Math.abs(next.saturate - 1) > 0.01) {
      clean.saturate = next.saturate;
    }
    if (next.brightness !== undefined && Math.abs(next.brightness - 1) > 0.01) {
      clean.brightness = next.brightness;
    }
    if (next.tint) {
      clean.tint = next.tint;
      if (next.tintStrength !== undefined) {
        clean.tintStrength = next.tintStrength;
      }
    }
    if (next.invert) {
      clean.invert = true;
    }
    if (next.speed !== undefined && Math.abs(next.speed - 1) > 0.01) {
      clean.speed = next.speed;
    }
    if (next.scale !== undefined && Math.abs(next.scale - 1) > 0.01) {
      clean.scale = next.scale;
    }
    if (next.angleOffset) {
      clean.angleOffset = next.angleOffset;
    }
    if (next.opacity !== undefined && Math.abs(next.opacity - 1) > 0.01) {
      clean.opacity = next.opacity;
    }
    if (next.flipX) {
      clean.flipX = true;
    }
    if (next.flipY) {
      clean.flipY = true;
    }
    if (next.additive) {
      clean.additive = true;
    }
    bp[key] = Object.keys(clean).length > 0 ? clean : undefined;
  }

  function loadCachedImage(url, cacheMap) {
    if (!url) {
      return null;
    }
    const existing = cacheMap.get(url);
    if (existing) {
      return existing;
    }
    const entry = { status: "loading", img: null };
    cacheMap.set(url, entry);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (url.includes("/images/pokemon/") && typeof window.erNormalizeSpriteImage === "function") {
        window.erNormalizeSpriteImage(img, url, normImg => {
          entry.status = "ready";
          entry.img = normImg;
        });
        return;
      }
      entry.status = "ready";
      entry.img = img;
    };
    img.onerror = () => {
      entry.status = "error";
    };
    img.src = url;
    return entry;
  }

  function getMoveAnimAsset(moveId) {
    const mid = Number(moveId || 33);
    const cached = state.vfxJsonCache.get(mid);
    if (cached) {
      return cached;
    }
    const m = state.movesById.get(mid);
    const slugOverrides = { 216: "return", 603: "focus-energy" };
    const slug = slugOverrides[mid] || (m?.name === "Ivory Impact" ? "bone-rush" : moveAnimSlug(m?.name || "tackle"));
    const entry = { status: "loading", anim: null, graphic: "", slug, error: "" };
    state.vfxJsonCache.set(mid, entry);

    const tryUrls =
      mid >= 2000
        ? [`${RAW_ASSETS}/battle-anims-er/${slug}.json`, `${RAW_ASSETS}/battle-anims/${slug}.json`]
        : [`${RAW_ASSETS}/battle-anims/${slug}.json`, `${RAW_ASSETS}/battle-anims-er/${slug}.json`];

    (async () => {
      for (const u of tryUrls) {
        try {
          const res = await fetch(u);
          if (!res.ok) {
            continue;
          }
          const json = await res.json();
          const cfg = Array.isArray(json) ? json[0] : json;
          if (cfg && Array.isArray(cfg.frames) && cfg.frames.length > 0) {
            entry.anim = cfg;
            entry.graphic = cfg.graphic || "";
            entry.status = "ready";
            if (entry.graphic) {
              const sheetUrl = `${RAW_ASSETS}/images/battle_anims/${encodeURIComponent(entry.graphic)}.png`;
              loadCachedImage(sheetUrl, state.vfxSheetCache);
            }
            return;
          }
        } catch {
          // try fallback
        }
      }
      entry.status = "error";
      entry.error = `No animation frames found for "${m?.name || `#${mid}`}"`;
    })();
    return entry;
  }

  function drawRecoloredVfxFrame(ctx, sheet, sx, sy, sw, sh, rc) {
    const hue = Number(rc?.hue || 0);
    const sat = rc?.saturate === undefined ? 1 : Number(rc.saturate);
    const br = rc?.brightness === undefined ? 1 : Number(rc.brightness);
    const inv = rc?.invert === true;
    const tint = rc?.tint || "";
    const tintStr = rc?.tintStrength === undefined ? 0.65 : Number(rc.tintStrength);

    const needsFilter = hue !== 0 || Math.abs(sat - 1) > 0.01 || Math.abs(br - 1) > 0.01 || inv;
    const needsTint = Boolean(tint && tintStr > 0);

    if (!needsFilter && !needsTint) {
      ctx.drawImage(sheet, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
      return;
    }
    if (!state.vfxOffscreen) {
      const c = document.createElement("canvas");
      c.width = 96;
      c.height = 96;
      state.vfxOffscreen = c;
    }
    const oc = state.vfxOffscreen;
    if (oc.width !== sw || oc.height !== sh) {
      oc.width = sw;
      oc.height = sh;
    }
    const octx = oc.getContext("2d");
    octx.save();
    octx.clearRect(0, 0, sw, sh);
    octx.globalCompositeOperation = "source-over";
    octx.globalAlpha = 1;
    const parts = [];
    if (hue !== 0) {
      parts.push(`hue-rotate(${hue}deg)`);
    }
    if (Math.abs(sat - 1) > 0.01) {
      parts.push(`saturate(${sat})`);
    }
    if (Math.abs(br - 1) > 0.01) {
      parts.push(`brightness(${br})`);
    }
    if (inv) {
      parts.push("invert(1)");
    }
    octx.filter = parts.length > 0 ? parts.join(" ") : "none";
    octx.drawImage(sheet, sx, sy, sw, sh, 0, 0, sw, sh);
    octx.filter = "none";
    if (needsTint) {
      octx.globalCompositeOperation = "source-atop";
      octx.globalAlpha = Math.max(0, Math.min(1, tintStr));
      octx.fillStyle = tint;
      octx.fillRect(0, 0, sw, sh);
    }
    octx.restore();
    ctx.drawImage(oc, 0, 0, sw, sh, -sw / 2, -sh / 2, sw, sh);
  }

  function renderVfxToCanvas(canvas, bp) {
    if (!canvas || !bp) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const W = canvas.width;
    const H = canvas.height;
    const mid =
      state.vfxTarget === "charge" ? bp.chargeAnimSourceMoveId || bp.animSourceMoveId || 33 : bp.animSourceMoveId || 33;
    const rc = getActiveRecolor(bp);
    const vfxScale = Math.max(0.5, Math.min(2.0, Number(rc?.scale ?? 1) || 1));

    // Backdrop: emerald battle arena sky + stage platforms
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#0d1b2a");
    grad.addColorStop(0.58, "#162c3a");
    grad.addColorStop(1, "#0b191d");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle type-accent glow behind target
    const tc = typeColor(bp.type);
    const rg = ctx.createRadialGradient(228, 66, 6, 228, 66, 85);
    rg.addColorStop(0, `${tc}38`);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);

    // Arena ground ellipses
    const drawPad = (cx, cy, rx, ry) => {
      ctx.save();
      ctx.fillStyle = "rgba(52, 211, 153, 0.14)";
      ctx.strokeStyle = "rgba(52, 211, 153, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    const userX = 88;
    const userY = 132;
    const targetX = 232;
    const targetY = 72;
    drawPad(userX, userY + 20, 50, 14);
    drawPad(targetX, targetY + 20, 44, 12);

    // Draw Attacker & Defender sprites from live simulator matchup
    const atkSp = state.speciesById.get(state.sim.attackerId) || state.species[0];
    const defSp = state.speciesById.get(state.sim.defenderId) || state.species[5] || state.species[0];
    const atkEntry = atkSp ? loadCachedImage(spriteUrlForSpecies(atkSp), state.vfxSpriteCache) : null;
    const defEntry = defSp ? loadCachedImage(spriteUrlForSpecies(defSp), state.vfxSpriteCache) : null;

    const asset = getMoveAnimAsset(mid);
    const frames = asset?.anim?.frames || [];
    const frameList = frames.length > 0 ? frames[state.vfxFrameIdx % frames.length] : [];

    // Check if frame moves user/target sprites slightly
    let userOffX = 0;
    let userOffY = 0;
    let targOffX = 0;
    let targOffY = 0;
    for (const f of frameList) {
      if (f.target === 0 && f.visible !== false) {
        userOffX = (f.x || 0) * 0.4;
        userOffY = (f.y || 0) * 0.4;
      } else if (f.target === 1 && f.visible !== false) {
        targOffX = (f.x || 0) * 0.4;
        targOffY = (f.y || 0) * 0.4;
      }
    }

    ctx.imageSmoothingEnabled = false;
    if (defEntry?.status === "ready" && defEntry.img) {
      const sz = 68;
      ctx.drawImage(defEntry.img, targetX - sz / 2 + targOffX, targetY - sz / 2 + targOffY, sz, sz);
    }
    if (atkEntry?.status === "ready" && atkEntry.img) {
      const sz = 74;
      ctx.save();
      ctx.translate(userX + userOffX, userY + userOffY);
      ctx.scale(-1, 1);
      ctx.drawImage(atkEntry.img, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }

    // Draw actual 96x96 VFX frames from the battle-anims spritesheet!
    if (asset?.status === "ready" && asset.graphic) {
      const sheetUrl = `${RAW_ASSETS}/images/battle_anims/${encodeURIComponent(asset.graphic)}.png`;
      const sheetEntry = state.vfxSheetCache.get(sheetUrl);
      if (sheetEntry?.status === "ready" && sheetEntry.img) {
        const sheet = sheetEntry.img;
        const cell = 96;
        const cols = Math.max(1, Math.floor(sheet.width / cell));
        // Origin mapping: PokéRogue 320x180 GBA battle coordinates
        for (const f of frameList) {
          if (f.target !== 2 || f.visible === false || f.graphicFrame < 0) {
            continue;
          }
          const idx = Math.floor(f.graphicFrame);
          const sx = (idx % cols) * cell;
          const sy = Math.floor(idx / cols) * cell;
          if (sy + cell > sheet.height) {
            continue;
          }
          // Focus determines coordinate anchor: 0=target, 1=user, 2=field center, 3=target
          let baseX = targetX;
          let baseY = targetY;
          if (f.focus === 1) {
            baseX = userX;
            baseY = userY;
          } else if (f.focus === 2) {
            baseX = W / 2;
            baseY = H / 2;
          }
          const px = baseX + (Number(f.x) || 0) * 0.55;
          const py = baseY + (Number(f.y) || 0) * 0.55;
          const vfxFlipX = rc?.flipX ? -1 : 1;
          const vfxFlipY = rc?.flipY ? -1 : 1;
          const vfxAngleOff = Number(rc?.angleOffset || 0);
          const vfxOpacity = rc?.opacity === undefined ? 1 : Math.max(0.2, Math.min(1, Number(rc.opacity) || 1));
          const zx = ((Number(f.zoomX) || 100) / 100) * 0.72 * vfxScale * (f.mirror ? -1 : 1) * vfxFlipX;
          const zy = ((Number(f.zoomY) || 100) / 100) * 0.72 * vfxScale * vfxFlipY;
          const alpha = Math.max(0, Math.min(1, ((f.opacity ?? 255) / 255) * vfxOpacity));
          if (alpha <= 0.01) {
            continue;
          }
          ctx.save();
          ctx.translate(px, py);
          const totalAngle = (Number(f.angle) || 0) + vfxAngleOff;
          if (totalAngle) {
            ctx.rotate((-totalAngle * Math.PI) / 180);
          }
          ctx.scale(zx, zy);
          ctx.globalAlpha = alpha;
          if (f.blendType === 1 || rc?.additive) {
            ctx.globalCompositeOperation = "lighter";
          }
          drawRecoloredVfxFrame(ctx, sheet, sx, sy, cell, cell, rc);
          ctx.restore();
        }
      }
    }

    // Update overlay badge text if present
    const wrap = canvas.closest(".ms-vfx-stage-wrap");
    const badge = wrap?.querySelector("[data-ms-vfx-status]");
    if (badge) {
      if (asset?.status === "loading") {
        badge.textContent = "Loading battle animation frames…";
      } else if (asset?.status === "error") {
        badge.textContent = asset.error || "Animation preview unavailable";
      } else if (frames.length > 0) {
        const curF = (state.vfxFrameIdx % frames.length) + 1;
        badge.textContent = `Frame ${curF}/${frames.length} · ${asset.graphic || "VFX"}`;
      }
    }
  }

  function startVfxLoop() {
    if (state.vfxRafId) {
      return;
    }
    const tick = ts => {
      const bp = activeMove();
      const canvases = state.rootEl ? state.rootEl.querySelectorAll("canvas[data-ms-vfx-canvas]") : [];
      if (!bp || state.view !== "workbench" || canvases.length === 0) {
        state.vfxRafId = 0;
        return;
      }
      const rc = getActiveRecolor(bp);
      const speed = Math.max(0.5, Math.min(2.0, Number(rc?.speed ?? 1) || 1));
      const stepMs = 50 / speed; // 20fps base PokéRogue 3-tick cadence
      if (state.vfxPlaying) {
        if (!state.vfxLastTs) {
          state.vfxLastTs = ts;
        } else if (ts - state.vfxLastTs >= stepMs) {
          state.vfxFrameIdx += 1;
          state.vfxLastTs = ts;
        }
      }
      for (const cv of canvases) {
        renderVfxToCanvas(cv, bp);
      }
      state.vfxRafId = requestAnimationFrame(tick);
    };
    state.vfxRafId = requestAnimationFrame(tick);
  }

  function renderVfxAtelier(bp, compact = false) {
    const isCharging = bp.moveClass.startsWith("Charging");
    if (!isCharging && state.vfxTarget === "charge") {
      state.vfxTarget = "main";
    }
    const activeMid =
      state.vfxTarget === "charge" ? bp.chargeAnimSourceMoveId || bp.animSourceMoveId || 33 : bp.animSourceMoveId || 33;
    const donorMove = state.movesById.get(activeMid);
    const rc = getActiveRecolor(bp);
    const hue = Number(rc.hue ?? 0);
    const sat = Number(rc.saturate ?? 1);
    const br = Number(rc.brightness ?? 1);
    const tint = rc.tint || "";
    const tintStr = Number(rc.tintStrength ?? 0.65);
    const inv = rc.invert === true;
    const scale = Number(rc.scale ?? 1);
    const speed = Number(rc.speed ?? 1);
    const angleOffset = Number(rc.angleOffset ?? 0);
    const opacity = Number(rc.opacity ?? 1);
    const flipX = rc.flipX === true;
    const flipY = rc.flipY === true;
    const additive = rc.additive === true;

    const presetBtns = VFX_RECOLOR_PRESETS.map(
      pr =>
        `<button type="button" class="ms-vfx-preset" data-ms-vfx-preset="${pr.id}">
          <span class="ms-vfx-swatch" style="background:${pr.swatch}"></span>
          <span>${esc(pr.label)}</span>
        </button>`,
    ).join("");

    const quickDonorBtns = VFX_QUICK_DONORS.map(
      d =>
        `<button type="button" class="ms-mini-toggle${activeMid === d.id ? " is-on" : ""}" data-ms-quick-anim="${d.id}">${esc(d.label)}</button>`,
    ).join("");

    return `<section class="ms-vfx-card">
      <div class="ms-vfx-head">
        <h3>🎬 Animation Reuse &amp; Recolor Atelier</h3>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          ${
            isCharging
              ? `<button type="button" class="ms-mini-toggle${state.vfxTarget === "main" ? " is-on" : ""}" data-ms-vfx-slot="main">Attack VFX</button>
                 <button type="button" class="ms-mini-toggle${state.vfxTarget === "charge" ? " is-on" : ""}" data-ms-vfx-slot="charge">Charge VFX</button>`
              : ""
          }
          <span class="ms-chip is-emerald">${esc(donorMove ? `${donorMove.name} (#${donorMove.id})` : `Move #${activeMid}`)}</span>
          <button type="button" class="ms-btn is-sm is-primary" data-ms-pick-anim>🔍 Browse 1,109 VFX</button>
        </div>
      </div>

      <div class="ms-vfx-stage-wrap">
        <canvas class="ms-vfx-canvas" data-ms-vfx-canvas="1" width="320" height="180"></canvas>
        <div class="ms-vfx-overlay">
          <span data-ms-vfx-status>Loading VFX…</span>
          <span>${hasActiveRecolor(rc) ? "🎨 Recolored" : "Original Colors"}</span>
        </div>
      </div>

      <div class="ms-vfx-transport">
        <button type="button" class="ms-btn is-sm" data-ms-vfx-toggle>${state.vfxPlaying ? "⏸ Pause" : "▶ Play"}</button>
        <button type="button" class="ms-btn is-sm" data-ms-vfx-replay>↻ Replay</button>
        ${hasActiveRecolor(rc) ? `<button type="button" class="ms-btn is-sm is-ghost" data-ms-vfx-preset="original">Reset Colors</button>` : ""}
      </div>

      <div>
        <div class="ms-phase-label" style="margin-bottom:5px">One-Click Recolor Themes</div>
        <div class="ms-vfx-presets">${presetBtns}</div>
      </div>

      <div class="ms-vfx-sliders">
        <div class="ms-vfx-slider-row">
          <label><span>Hue Shift</span><span data-ms-rc-out="hue">${hue}°</span></label>
          <input type="range" min="-180" max="180" step="5" value="${hue}" data-ms-rc-range="hue" />
        </div>
        <div class="ms-vfx-slider-row">
          <label><span>Saturation</span><span data-ms-rc-out="saturate">${sat.toFixed(2)}×</span></label>
          <input type="range" min="0" max="2.5" step="0.05" value="${sat}" data-ms-rc-range="saturate" />
        </div>
        <div class="ms-vfx-slider-row">
          <label><span>Brightness</span><span data-ms-rc-out="brightness">${br.toFixed(2)}×</span></label>
          <input type="range" min="0.3" max="2.0" step="0.05" value="${br}" data-ms-rc-range="brightness" />
        </div>
        <div class="ms-vfx-slider-row">
          <label><span>VFX Scale</span><span data-ms-rc-out="scale">${scale.toFixed(2)}×</span></label>
          <input type="range" min="0.5" max="2.0" step="0.05" value="${scale}" data-ms-rc-range="scale" />
        </div>
        <div class="ms-vfx-slider-row">
          <label><span>Speed</span><span data-ms-rc-out="speed">${speed.toFixed(2)}×</span></label>
          <input type="range" min="0.5" max="2.0" step="0.05" value="${speed}" data-ms-rc-range="speed" />
        </div>
        <div class="ms-vfx-slider-row">
          <label><span>Tint Wash</span><span data-ms-rc-out="tintStrength">${tint ? `${Math.round(tintStr * 100)}%` : "Off"}</span></label>
          <div style="display:flex;gap:5px;align-items:center">
            <input type="color" value="${esc(tint || typeColor(bp.type))}" data-ms-rc-color="1" style="width:28px;height:22px;border:none;background:none;cursor:pointer;padding:0" />
            <input type="range" min="0" max="1" step="0.05" value="${tint ? tintStr : 0}" data-ms-rc-range="tintStrength" style="flex:1" />
            ${tint ? `<button type="button" class="ms-btn is-sm is-ghost" style="padding:2px 5px" data-ms-rc-clear-tint title="Clear tint">×</button>` : ""}
          </div>
        </div>
        <div class="ms-vfx-slider-row">
          <label><span>Rotation</span><span data-ms-rc-out="angleOffset">${angleOffset}°</span></label>
          <input type="range" min="-180" max="180" step="15" value="${angleOffset}" data-ms-rc-range="angleOffset" />
        </div>
        <div class="ms-vfx-slider-row">
          <label><span>Opacity</span><span data-ms-rc-out="opacity">${Math.round(opacity * 100)}%</span></label>
          <input type="range" min="0.2" max="1" step="0.05" value="${opacity}" data-ms-rc-range="opacity" />
        </div>
        <div class="ms-vfx-slider-row" style="grid-column:1/-1;flex-direction:row;flex-wrap:wrap;gap:6px;align-items:center">
          <label class="ms-mini-toggle${inv ? " is-on" : ""}" style="display:inline-flex;align-items:center;gap:5px;padding:4px 8px">
            <input type="checkbox" data-ms-rc-flag="invert"${inv ? " checked" : ""} style="accent-color:#a855f7" /> Void Invert
          </label>
          <label class="ms-mini-toggle${additive ? " is-on" : ""}" style="display:inline-flex;align-items:center;gap:5px;padding:4px 8px">
            <input type="checkbox" data-ms-rc-flag="additive"${additive ? " checked" : ""} style="accent-color:#34d399" /> Neon Glow
          </label>
          <label class="ms-mini-toggle${flipX ? " is-on" : ""}" style="display:inline-flex;align-items:center;gap:5px;padding:4px 8px">
            <input type="checkbox" data-ms-rc-flag="flipX"${flipX ? " checked" : ""} style="accent-color:#38bdf8" /> Mirror X
          </label>
          <label class="ms-mini-toggle${flipY ? " is-on" : ""}" style="display:inline-flex;align-items:center;gap:5px;padding:4px 8px">
            <input type="checkbox" data-ms-rc-flag="flipY"${flipY ? " checked" : ""} style="accent-color:#38bdf8" /> Flip Y
          </label>
        </div>
      </div>

      ${
        compact
          ? ""
          : `<div>
              <div class="ms-phase-label" style="margin-bottom:5px">Signature Donor Animations (Click to Swap Live)</div>
              <div style="display:flex;flex-wrap:wrap;gap:5px">${quickDonorBtns}</div>
            </div>`
      }
      ${
        isCharging
          ? `<div class="ms-field">
              <label>Two-Turn Charge Message (use {USER})</label>
              <input type="text" class="ms-input" data-ms-field="chargeText" value="${esc(bp.chargeText || "")}" placeholder="{USER} drew in radiant power!" />
            </div>`
          : ""
      }
    </section>`;
  }

  function resolveMoveAiEndpoint() {
    const ep = String(state.aiEndpoint || "").trim();
    if (!ep) {
      return "";
    }
    if (ep.endsWith("/generate-move")) {
      return ep;
    }
    if (ep.endsWith("/generate-item")) {
      return `${ep.slice(0, -"/generate-item".length)}/generate-move`;
    }
    if (ep.endsWith("/generate")) {
      return `${ep.slice(0, -"/generate".length)}/generate-move`;
    }
    return `${ep.replace(/\/+$/, "")}/generate-move`;
  }

  const AI_FOLLOWUP_PROMPTS = [
    {
      label: "🎨 Cosmic Violet Glow",
      prompt:
        "Keep all battle mechanics identical. Fine-tune the VFX look: tint it electric violet (#9b5cff, tintStrength 0.7), enable additive glow, enlarge scale to 1.35x, and set speed to 1.2x.",
    },
    {
      label: "🎬 Swap Animation Style",
      prompt:
        "Keep all battle mechanics and stats identical, but swap the base animation (animSourceMoveId) to a dramatic cosmic beam or meteor impact move with bright saturation and 1.3x scale.",
    },
    {
      label: "⚡ Faster & Bigger VFX",
      prompt:
        "Keep all battle mechanics identical. Make the animation snappier and larger: speed 1.6x, scale 1.5x, saturation 1.6x, brightness 1.25x, additive glow on.",
    },
    {
      label: "🔄 Flip & Crimson Tint",
      prompt:
        "Keep all battle mechanics identical. Flip the animation horizontally (flipX true), tilt angleOffset by 20 degrees, and recolor it blood crimson (#ff2a55, tintStrength 0.65).",
    },
    {
      label: "➕ Add Secondary Effect",
      prompt:
        "Keep the current animation look and core hit identical, and add a 30% chance to inflict Bleed or lower the target's Defense by 1 stage.",
    },
    {
      label: "🌌 Add 3-Turn Stance Aura",
      prompt:
        "Keep the current animation look and main hit identical, and add a 3-turn self-buff Aura triggered on hit that boosts move power by 25%.",
    },
  ];

  function getMoveAiThread(slug) {
    const key = slug || "__gallery__";
    if (!state.aiThreads[key]) {
      state.aiThreads[key] = [];
    }
    return state.aiThreads[key];
  }

  function renderAiBar(bp) {
    const endpoint = resolveMoveAiEndpoint();
    if (!endpoint) {
      return "";
    }
    const editing = Boolean(bp);
    const thread = editing ? getMoveAiThread(bp.slug) : getMoveAiThread("__gallery__");
    const chipPool = editing ? AI_FOLLOWUP_PROMPTS : AI_WACKY_PROMPTS;
    const chips = chipPool
      .map(
        (p, i) =>
          `<button type="button" class="ms-ai-chip" data-ms-ai-preset="${i}" data-ms-ai-preset-ctx="${editing ? "edit" : "new"}" ${state.aiBusy ? "disabled" : ""}>${editing ? "" : "✨ "}${esc(p.label)}</button>`,
      )
      .join("");

    const threadHtml =
      thread.length > 0
        ? `<div class="ms-ai-thread" data-ms-ai-thread="1">
            ${thread
              .map((m, mi) => {
                if (m.role === "user") {
                  return `<div class="ms-ai-msg is-user">
                    <span class="ms-ai-msg-role">You</span>
                    <div class="ms-ai-msg-text">${esc(m.text)}</div>
                  </div>`;
                }
                const changes = Array.isArray(m.changeSummary) ? m.changeSummary : [];
                return `<div class="ms-ai-msg is-ai">
                  <div class="ms-ai-msg-head">
                    <span class="ms-ai-msg-role">✨ AI Move Forger</span>
                    ${
                      editing && m.snapshotBefore
                        ? `<button type="button" class="ms-ai-revert-btn" data-ms-ai-revert="${mi}" title="Revert move & VFX to before this AI turn">↺ Revert</button>`
                        : ""
                    }
                  </div>
                  <div class="ms-ai-msg-text">${esc(m.text)}</div>
                  ${
                    m.vfxDiff
                      ? `<div class="ms-ai-changes"><span class="ms-ai-change-pill" style="background:rgba(139,92,246,0.18);border-color:rgba(167,139,250,0.45);color:#ddd6fe;">🎬 ${esc(m.vfxDiff)}</span></div>`
                      : ""
                  }
                  ${
                    changes.length > 0
                      ? `<div class="ms-ai-changes">${changes.map(ch => `<span class="ms-ai-change-pill">✓ ${esc(ch)}</span>`).join("")}</div>`
                      : ""
                  }
                </div>`;
              })
              .join("")}
          </div>`
        : "";

    return `<section class="ms-ai-bar">
      <div class="ms-ai-head">
        <h3>✨ AI Move Forger <span class="ms-chip is-emerald">Multi-Turn Chat · 5 Layers · VFX Fine-Tuning</span></h3>
        <div style="display:flex;align-items:center;gap:8px;">
          <span style="font-size:11.5px;color:rgba(244,241,230,0.68)">${
            editing
              ? `Keep chatting to refine <b>${esc(bp.name)}</b>'s mechanics or animation/VFX look (every turn is undoable)`
              : "Describe any signature or wacky move — then keep chatting to tune mechanics & animation look!"
          }</span>
          ${thread.length > 0 ? `<button type="button" class="ms-btn is-sm is-ghost" data-ms-ai-clear-chat="1" ${state.aiBusy ? "disabled" : ""}>Clear Chat</button>` : ""}
        </div>
      </div>
      ${threadHtml}
      <div class="ms-ai-row">
        <input type="text" class="ms-ai-input" data-ms-ai-input="1" value="${esc(state.aiPrompt)}" placeholder="${
          editing
            ? "Continue chatting… (e.g. 'Keep mechanics, make VFX electric violet with additive glow & 1.4x scale' or 'Add 20% Burn')"
            : "e.g. Chrono Inversion: Psychic move that triggers Inverse Room, flips foe stats, and plays Cosmic Void Roar of Time…"
        }" ${state.aiBusy ? "disabled" : ""} />
        ${
          state.aiBusy
            ? `<button type="button" class="ms-btn is-danger" data-ms-ai-cancel>✕ Cancel</button>`
            : `<button type="button" class="ms-btn is-primary" data-ms-ai-run="auto">${editing ? "💬 Send & Iterate" : "✨ Forge Move with AI"}</button>
               ${editing ? `<button type="button" class="ms-btn" data-ms-ai-run="new">+ Forge New</button>` : ""}`
        }
      </div>
      <div class="ms-ai-chips">
        <span style="font-size:11px;font-weight:700;opacity:0.65">${editing ? "Fine-tune VFX or mechanics:" : "Try wacky ideas:"}</span>
        ${chips}
      </div>
      ${state.aiBusy ? `<div class="ms-ai-status"><span>⏳ ${esc(state.aiStatus || "Forging custom move…")}</span></div>` : ""}
      ${state.aiError ? `<div class="ms-ai-status is-err"><span>⚠ ${esc(state.aiError)}</span><button type="button" class="ms-btn is-sm is-ghost" data-ms-ai-clear>Dismiss</button></div>` : ""}
    </section>`;
  }

  async function runAiMoveBuilder(mode = "auto") {
    const endpoint = resolveMoveAiEndpoint();
    if (!endpoint || state.aiBusy) {
      return;
    }
    const prompt = String(state.aiPrompt || "").trim();
    if (prompt.length < 3) {
      state.aiError = "Describe the move or VFX tweak you want (or click one of the chips!).";
      rerender();
      return;
    }
    const existing = mode === "new" ? null : activeMove();
    const prevSnapshot = existing ? clone(existing) : null;
    const threadBefore = existing ? getMoveAiThread(existing.slug) : [];
    const conversationHistory = threadBefore.slice(-10).map(m => ({
      role: m.role,
      content:
        m.role === "assistant" && m.changeSummary?.length > 0
          ? `${m.text} Changes: ${m.changeSummary.join("; ")}`
          : m.text,
    }));

    state.aiBusy = true;
    state.aiError = "";
    state.aiStatus = existing
      ? `Iterating on "${existing.name}" (turn ${Math.floor(threadBefore.length / 2) + 1})…`
      : "Connecting to Move Studio AI…";
    const ctrl = new AbortController();
    state.aiAbort = ctrl;
    rerender();

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          currentMove: existing || undefined,
          customConditions: Object.values(window.erConditionStudio?.getCatalog?.() || {}),
          conversationHistory: conversationHistory.length > 0 ? conversationHistory : undefined,
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        let msg = `Move AI request failed (${res.status})`;
        try {
          const errJson = await res.json();
          if (errJson?.error) {
            msg = errJson.error;
          }
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const reader = res.body?.getReader?.();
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
        let nl = buf.indexOf("\n");
        while (nl >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line) {
            try {
              const ev = JSON.parse(line);
              if (ev.type === "status" && ev.message) {
                state.aiStatus = ev.message;
                const statusEl = state.rootEl?.querySelector(".ms-ai-status span");
                if (statusEl) {
                  statusEl.textContent = `⏳ ${ev.message}`;
                }
              } else if (ev.type === "error") {
                throw new Error(ev.message || "AI Move Builder failed");
              } else if (ev.type === "result") {
                finalResult = ev;
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && !parseErr.message.includes("JSON")) {
                throw parseErr;
              }
            }
          }
          nl = buf.indexOf("\n");
        }
      }
      if (!finalResult?.move) {
        throw new Error("AI Move Builder returned no move blueprint.");
      }

      const generated = clone(finalResult.move);
      generated.version = 1;
      if (existing && mode !== "new") {
        generated.id = existing.id;
        generated.slug = existing.slug;
        generated.mode = existing.mode;
        if (existing.baseMoveId !== undefined) {
          generated.baseMoveId = existing.baseMoveId;
        }
        state.current[existing.slug] = generated;
        state.activeSlug = existing.slug;
      } else {
        const id = nextCustomId();
        const slug = uniqueSlug(generated.slug || generated.name || `custom_move_${id}`);
        generated.id = id;
        generated.slug = slug;
        generated.mode = "custom";
        state.current[slug] = generated;
        state.activeSlug = slug;
      }

      const targetThread = getMoveAiThread(generated.slug);
      targetThread.push({ role: "user", text: prompt });
      const summaryText = String(finalResult.explanation || `Updated "${generated.name}"!`);
      const changeSummary = Array.isArray(finalResult.changeSummary) ? finalResult.changeSummary : [];
      let vfxDiff = "";
      if (prevSnapshot) {
        const oldMid = prevSnapshot.animSourceMoveId || 33;
        const newMid = generated.animSourceMoveId || 33;
        const oldNm = state.movesById.get(oldMid)?.name || `#${oldMid}`;
        const newNm = state.movesById.get(newMid)?.name || `#${newMid}`;
        const recolorChanged =
          JSON.stringify(prevSnapshot.animRecolor || {}) !== JSON.stringify(generated.animRecolor || {});
        if (oldMid !== newMid) {
          vfxDiff = `VFX Base: ${oldNm} (#${oldMid}) → ${newNm} (#${newMid})${recolorChanged ? " · 🎨 Recolor updated" : ""}`;
        } else if (recolorChanged) {
          vfxDiff = `VFX Base: ${newNm} (#${newMid}) (kept) · 🎨 Recolor/transform updated`;
        }
      } else {
        const newMid = generated.animSourceMoveId || 33;
        const newNm = state.movesById.get(newMid)?.name || `#${newMid}`;
        vfxDiff = `VFX Base: ${newNm} (#${newMid})${hasActiveRecolor(generated.animRecolor) ? " · 🎨 Recolored" : ""}`;
      }
      targetThread.push({
        role: "assistant",
        text: summaryText,
        changeSummary,
        vfxDiff,
        snapshotBefore: prevSnapshot,
      });

      state.view = "workbench";
      state.vfxPlaying = true;
      state.vfxFrameIdx = 0;
      state.vfxLastTs = 0;
      state.aiPrompt = "";
      state.aiExplanation = summaryText;
      state.aiStatus = "";
      state.aiBusy = false;
      state.aiAbort = null;
      notifyDirty();
      rerender();
      const thr = state.rootEl?.querySelector("[data-ms-ai-thread]");
      if (thr) {
        thr.scrollTop = thr.scrollHeight;
      }
    } catch (err) {
      state.aiBusy = false;
      state.aiAbort = null;
      if (err?.name === "AbortError") {
        state.aiError = "Generation cancelled.";
      } else {
        state.aiError = err?.message || String(err);
      }
      rerender();
    }
  }

  // ===========================================================================
  // Inline Editable Parameter Controls for Ability Hooks & Timed Auras
  // ===========================================================================
  function findAbDef(blockId, kind) {
    const list = kind === "cond" ? state.abilityVocab?.conditions : state.abilityVocab?.effects;
    return (list || []).find(d => d.id === blockId) || null;
  }

  function renderAbBlockParams(def, paramsObj, attrPrefix) {
    const params = def?.params || [];
    if (params.length === 0) {
      return "";
    }
    const fields = params
      .map(p => {
        const pk = p.id || p.key;
        const pDef = p.default === undefined ? p.defaultValue : p.default;
        const val = paramsObj?.[pk] === undefined ? pDef : paramsObj[pk];
        if (p.control === "boolean" || p.type === "boolean") {
          return `<label class="ms-mini-toggle${val ? " is-on" : ""}" style="display:inline-flex;align-items:center;gap:4px">
            <input type="checkbox" data-ms-abparam-bool="${esc(attrPrefix)}:${esc(pk)}"${val ? " checked" : ""} style="accent-color:#34d399" /> ${esc(p.label || pk)}
          </label>`;
        }
        if (Array.isArray(p.options) && p.options.length > 0) {
          const opts = p.options
            .map(o => {
              const ov = typeof o === "object" && o !== null ? o.value : o;
              const ol = typeof o === "object" && o !== null ? o.label : p.optionLabels?.[o] || prettify(o);
              return `<option value="${esc(ov)}"${String(val) === String(ov) ? " selected" : ""}>${esc(ol)}</option>`;
            })
            .join("");
          return `<div class="ms-field"><label>${esc(p.label || pk)}</label><select class="ms-select" data-ms-abparam="${esc(attrPrefix)}:${esc(pk)}">${opts}</select></div>`;
        }
        if (p.control === "number" || p.control === "slider" || p.type === "number" || p.type === "percent") {
          return `<div class="ms-field" style="width:92px"><label>${esc(p.label || pk)}</label><input type="number" class="ms-input" data-ms-abparam-num="${esc(attrPrefix)}:${esc(pk)}" value="${esc(val ?? 0)}" min="${p.min ?? ""}" max="${p.max ?? ""}" step="${p.step ?? 1}" /></div>`;
        }
        const dlAttr = pk === "moveId" ? ' list="ms-move-names"' : "";
        return `<div class="ms-field" style="min-width:120px"><label>${esc(p.label || pk)}</label><input type="text" class="ms-input" data-ms-abparam="${esc(attrPrefix)}:${esc(pk)}" value="${esc(val ?? "")}"${dlAttr} /></div>`;
      })
      .join("");
    return `<div class="ms-subblock-params">${fields}</div>`;
  }

  function sanitizeMoveBlueprint(bp) {
    const clean = clone(bp);
    const trimStr = v => (typeof v === "string" ? v.trim() : v);
    clean.name = trimStr(clean.name);
    clean.description = trimStr(clean.description);
    if (clean.chargeText !== undefined) {
      clean.chargeText = trimStr(clean.chargeText);
      if (!clean.chargeText) {
        clean.chargeText = undefined;
      }
    }
    const trimParams = obj => {
      if (!obj || typeof obj !== "object") {
        return;
      }
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === "string") {
          obj[k] = v.trim();
        }
      }
    };
    for (const b of clean.nativeBlocks || []) {
      trimParams(b.params);
    }
    for (const h of clean.abilityHooks || []) {
      if (h.label) {
        h.label = trimStr(h.label);
      }
      for (const c of h.if || []) {
        trimParams(c.params);
      }
      for (const d of h.do || []) {
        trimParams(d.params);
      }
    }
    for (const a of clean.auras || []) {
      a.name = trimStr(a.name);
      if (a.description) {
        a.description = trimStr(a.description);
      }
      for (const r of a.rules || []) {
        for (const c of r.if || []) {
          trimParams(c.params);
        }
        for (const d of r.do || []) {
          trimParams(d.params);
        }
      }
    }
    for (const ie of clean.itemEffects || []) {
      trimParams(ie.effect?.params);
    }
    return clean;
  }

  function renderMoveDatalist() {
    const names = (state.mechanics?.moves || []).map(m => `<option value="${esc(m.name)}"></option>`).join("");
    return `<datalist id="ms-move-names">${names}</datalist>`;
  }

  function renderGallery() {
    const customList = Object.values(state.current).sort((a, b) => a.id - b.id);
    const archetypes = window.erMoveArchetypes || [];
    const stats = state.mechanics?.stats || { totalMoves: 0, totalAttrs: 0, tier1MappedAttrs: 0, tier2OnlyAttrs: 0 };
    const abEffects = state.abilityVocab?.effects?.length || 128;
    const abConds = state.abilityVocab?.conditions?.length || 143;
    const itemSafe = state.vocab?.battleSafeItemEffects?.length || 17;

    const customCards =
      customList.length > 0
        ? customList
            .map(m => {
              const c = typeColor(m.type);
              const effN = totalEffectCount(m);
              return `<div class="ms-card" style="--ms-t:${c}" data-ms-open="${esc(m.slug)}">
          <div class="ms-card-top">
            <div>
              <div class="ms-card-title">${esc(m.name)}</div>
              <div style="font-size:11px;color:rgba(244,241,230,0.52);margin-top:2px">#${m.id} · ${m.mode === "override" ? "Rebalance Patch" : "Custom Move"}</div>
            </div>
            <span class="ms-type-badge" style="--ms-t:${c}">${esc(m.type)}</span>
          </div>
          <div class="ms-card-desc">${esc(m.description || "No description yet.")}</div>
          <div class="ms-card-meta">
            <span class="ms-cat-badge is-${esc(m.category)}">${esc(m.category)}</span>
            <span class="ms-chip">BP ${m.power > 0 ? m.power : "—"}</span>
            <span class="ms-chip">Acc ${m.accuracy < 0 ? "∞" : `${m.accuracy}%`}</span>
            <span class="ms-chip">PP ${m.pp}</span>
            ${effN > 0 ? `<span class="ms-chip is-emerald">${effN} effect${effN === 1 ? "" : "s"}</span>` : ""}
            ${(m.auras?.length || 0) > 0 ? `<span class="ms-chip is-gold">Aura</span>` : ""}
            ${hasActiveRecolor(m.animRecolor) ? `<span class="ms-chip is-violet">🎨 Recolored VFX</span>` : ""}
          </div>
        </div>`;
            })
            .join("")
        : `<div class="ms-empty-pipe" style="grid-column:1/-1">No custom or patched moves yet. Click <b>+ New Custom Move</b>, pick a curated archetype below, or clone any of the ${stats.totalMoves.toLocaleString()} deconstructed moves!</div>`;

    const archCards = archetypes
      .map(a => {
        const c = typeColor(a.previewType);
        return `<button type="button" class="ms-card" style="--ms-t:${c}" data-ms-archetype="${esc(a.id)}">
        <div class="ms-card-top">
          <div class="ms-card-title">${esc(a.name)}</div>
          <span class="ms-chip is-gold">${esc(a.badge)}</span>
        </div>
        <div class="ms-card-desc">${esc(a.tagline)}</div>
        <div class="ms-card-meta">
          <span class="ms-type-badge" style="--ms-t:${c}">${esc(a.previewType)}</span>
          <span class="ms-cat-badge is-${esc(a.previewCategory)}">${esc(a.previewCategory)}</span>
          <span class="ms-chip is-emerald">Use Template →</span>
        </div>
      </button>`;
      })
      .join("");

    // Filter deconstructed moves
    const q = state.explorerQuery.trim().toLowerCase();
    const allDecon = state.mechanics?.moves || [];
    const filtered = allDecon.filter(m => {
      if (state.explorerType && m.type !== state.explorerType) {
        return false;
      }
      if (state.explorerCategory && m.category !== state.explorerCategory) {
        return false;
      }
      if (state.explorerFlag && !(m.flags || []).includes(state.explorerFlag)) {
        return false;
      }
      if (state.explorerOnlyEffects && (m.rawAttrs?.length || 0) === 0) {
        return false;
      }
      if (q) {
        const hay =
          `${m.name} ${m.description} ${m.id} ${(m.flags || []).join(" ")} ${(m.rawAttrs || []).map(a => a.label).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      return true;
    });

    const visibleMoves = filtered.slice(0, 60);
    const explorerRows = visibleMoves
      .map(m => {
        const c = typeColor(m.type);
        const attrChips = (m.rawAttrs || [])
          .slice(0, 3)
          .map(a => `<span class="ms-chip ${a.mappedBlock ? "is-emerald" : "is-sky"}">${esc(a.label)}</span>`)
          .join("");
        const moreAttrs =
          (m.rawAttrs?.length || 0) > 3 ? `<span class="ms-chip">+${m.rawAttrs.length - 3} more</span>` : "";
        const flagChips = (m.flags || [])
          .slice(0, 3)
          .map(f => `<span class="ms-chip">${esc(prettify(f))}</span>`)
          .join("");
        return `<div class="ms-move-row" style="--ms-t:${c}">
        <div class="ms-move-row-head">
          <strong style="font-size:13.5px;color:#fff">${esc(m.name)} <span style="opacity:0.45;font-size:11px">#${m.id}</span></strong>
          <div style="display:flex;gap:5px;align-items:center">
            <span class="ms-type-badge" style="--ms-t:${c}">${esc(m.type)}</span>
            <span class="ms-cat-badge is-${esc(m.category)}">${esc(m.category)}</span>
          </div>
        </div>
        <div style="display:flex;gap:8px;font-size:11.5px;color:rgba(244,241,230,0.68)">
          <span>BP <b>${m.power > 0 ? m.power : "—"}</b></span>
          <span>Acc <b>${m.accuracy < 0 ? "∞" : `${m.accuracy}%`}</b></span>
          <span>PP <b>${m.pp}</b></span>
          ${m.priority ? `<span>Prio <b>${m.priority > 0 ? `+${m.priority}` : m.priority}</b></span>` : ""}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:4px">${attrChips}${moreAttrs}${flagChips}</div>
        <div class="ms-move-row-actions">
          <button type="button" class="ms-btn is-sm is-primary" data-ms-clone="${m.id}">Clone &amp; Remix</button>
          <button type="button" class="ms-btn is-sm" data-ms-patch="${m.id}">Patch Move</button>
        </div>
      </div>`;
      })
      .join("");

    const typeOpts = (state.vocab?.types || [])
      .map(t => `<option value="${t}"${state.explorerType === t ? " selected" : ""}>${prettify(t)}</option>`)
      .join("");
    const flagOpts = (state.vocab?.flags || [])
      .map(f => `<option value="${f.id}"${state.explorerFlag === f.id ? " selected" : ""}>${esc(f.label)}</option>`)
      .join("");

    return `<div class="ms-root">
      <section class="ms-hero">
        <div>
          <h1>⚔️ Move Studio <span class="ms-count">v1 Unified Forge</span></h1>
          <p>Forge brand-new custom moves or remix any of the ${stats.totalMoves.toLocaleString()} deconstructed Pokémon &amp; Elite Redux moves. Combine native move mechanics, borrowed signature attrs, Ability Studio hooks &amp; timed stances, and battle-safe Item Studio effects.</p>
          <div class="ms-hero-stats">
            <span class="ms-stat-pill">📖 ${stats.totalMoves.toLocaleString()} Deconstructed Moves (${stats.totalAttrs.toLocaleString()} Attrs)</span>
            <span class="ms-stat-pill">🧩 ${state.vocab?.blocks?.length || 0} Move Blocks · 31 Flags</span>
            <span class="ms-stat-pill">✨ ${abConds} Ability Conditions · ${abEffects} Effects</span>
            <span class="ms-stat-pill">🎒 ${itemSafe} Battle-Safe Item Effects + Held Auras</span>
          </div>
        </div>
        <div class="ms-hero-actions">
          <button type="button" class="ms-btn is-primary" data-ms-new>+ New Custom Move</button>
        </div>
      </section>

      ${renderAiBar(null)}

      <div class="ms-sec-head">
        <h2>Your Custom &amp; Patched Moves <span class="ms-count">${customList.length}</span></h2>
      </div>
      <div class="ms-grid">${customCards}</div>

      <div class="ms-sec-head">
        <h2>Curated Move Archetypes <span class="ms-count">${archetypes.length} Templates</span></h2>
      </div>
      <div class="ms-grid">${archCards}</div>

      <div class="ms-sec-head">
        <h2>All ${stats.totalMoves.toLocaleString()} Deconstructed Moves Explorer <span class="ms-count">${filtered.length} matching</span></h2>
      </div>
      <section class="ms-explorer">
        <div class="ms-filter-bar">
          <input type="search" class="ms-input ms-search-input" data-ms-exp-q value="${esc(state.explorerQuery)}" placeholder="Search moves, flags, or deconstructed mechanics (e.g. Freeze-Dry, slicing, recoil, pivot)…" />
          <select class="ms-select" data-ms-exp-type><option value="">All Types</option>${typeOpts}</select>
          <select class="ms-select" data-ms-exp-cat>
            <option value="">All Categories</option>
            <option value="PHYSICAL"${state.explorerCategory === "PHYSICAL" ? " selected" : ""}>Physical</option>
            <option value="SPECIAL"${state.explorerCategory === "SPECIAL" ? " selected" : ""}>Special</option>
            <option value="STATUS"${state.explorerCategory === "STATUS" ? " selected" : ""}>Status</option>
          </select>
          <select class="ms-select" data-ms-exp-flag><option value="">All 31 Flags</option>${flagOpts}</select>
          <label class="ms-mini-toggle${state.explorerOnlyEffects ? " is-on" : ""}" style="display:inline-flex;align-items:center;gap:5px">
            <input type="checkbox" data-ms-exp-eff${state.explorerOnlyEffects ? " checked" : ""} style="accent-color:#34d399" /> With Effects Only
          </label>
        </div>
        <div class="ms-explorer-list">${explorerRows || `<div class="ms-empty-pipe">No moves match those filters.</div>`}</div>
        ${filtered.length > 60 ? `<div style="font-size:11.5px;color:rgba(244,241,230,0.52);text-align:right">Showing first 60 of ${filtered.length} matching moves — narrow your search to pinpoint any move.</div>` : ""}
      </section>
    </div>`;
  }

  // ---- Rendering: Metadata Ribbon Popovers ----
  function renderPopover(bp) {
    if (!state.openPopover) {
      return "";
    }
    const closeBtn = `<button type="button" class="ms-btn is-sm is-ghost" data-ms-close-pop>Done ✓</button>`;

    if (state.openPopover === "type") {
      const types = (state.vocab?.types || [])
        .map(t => {
          const c = typeColor(t);
          const on = bp.type === t;
          return `<button type="button" class="ms-mini-toggle${on ? " is-on" : ""}" style="${on ? `background:${c};border-color:#fff;color:#fff` : `border-color:${c}66`}" data-ms-set-type="${t}">${prettify(t)}</button>`;
        })
        .join("");
      const cats = ["PHYSICAL", "SPECIAL", "STATUS"]
        .map(
          c =>
            `<button type="button" class="ms-btn is-sm${bp.category === c ? " is-primary" : ""}" data-ms-set-cat="${c}">${prettify(c)}</button>`,
        )
        .join("");
      const classes = (state.vocab?.moveClasses || [])
        .map(cls => `<option value="${cls}"${bp.moveClass === cls ? " selected" : ""}>${cls}</option>`)
        .join("");
      return `<div class="ms-popover">
        <div class="ms-popover-head"><h3>Type, Category &amp; Move Class</h3>${closeBtn}</div>
        <div class="ms-multi-checks">${types}</div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center">
          <div style="display:flex;gap:6px">${cats}</div>
          <div class="ms-field" style="min-width:210px">
            <label>Engine Move Class</label>
            <select class="ms-select" data-ms-field="moveClass">${classes}</select>
          </div>
        </div>
      </div>`;
    }

    if (state.openPopover === "stats") {
      return `<div class="ms-popover">
        <div class="ms-popover-head"><h3>Combat Numbers</h3>${closeBtn}</div>
        <div class="ms-form-grid">
          <div class="ms-field">
            <label>Base Power (-1 = Var/Status)</label>
            <input type="number" class="ms-input" data-ms-num="power" min="-1" max="500" value="${bp.power}" />
          </div>
          <div class="ms-field">
            <label>Accuracy (-1 = Never Miss)</label>
            <input type="number" class="ms-input" data-ms-num="accuracy" min="-1" max="100" value="${bp.accuracy}" />
          </div>
          <div class="ms-field">
            <label>PP (1–64)</label>
            <input type="number" class="ms-input" data-ms-num="pp" min="1" max="64" value="${bp.pp}" />
          </div>
          <div class="ms-field">
            <label>Priority (-7 to +6)</label>
            <input type="number" class="ms-input" data-ms-num="priority" min="-7" max="6" value="${bp.priority}" />
          </div>
          <div class="ms-field">
            <label>Secondary Effect Chance (-1 or 0–100%)</label>
            <input type="number" class="ms-input" data-ms-num="chance" min="-1" max="100" value="${bp.chance}" />
          </div>
        </div>
      </div>`;
    }

    if (state.openPopover === "target") {
      const opts = (state.vocab?.targets || [])
        .map(
          t =>
            `<button type="button" class="ms-flag-btn${bp.target === t.id ? " is-on" : ""}" data-ms-set-target="${t.id}"><span>${esc(t.label)}</span></button>`,
        )
        .join("");
      return `<div class="ms-popover">
        <div class="ms-popover-head"><h3>Targeting Mode</h3>${closeBtn}</div>
        <div class="ms-flag-grid" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr))">${opts}</div>
      </div>`;
    }

    if (state.openPopover === "flags") {
      const groups = [
        ["contact-weapon", "Contact & Weapon Flags (ER + Vanilla)"],
        ["elemental", "Elemental & Sound / Wind / Pulse Flags"],
        ["rules", "Battle Rule & Bypass Flags"],
      ];
      const sections = groups
        .map(([gid, title]) => {
          const items = (state.vocab?.flags || [])
            .filter(f => f.group === gid)
            .map(f => {
              const on = (bp.flags || []).includes(f.id);
              const syn = f.synergies.length > 0 ? ` · ${f.synergies.slice(0, 2).join(", ")}` : "";
              return `<button type="button" class="ms-flag-btn${on ? " is-on" : ""}" data-ms-toggle-flag="${f.id}" title="${esc(f.description + syn)}">
            <span>${esc(f.label)}</span><span>${on ? "✓" : ""}</span>
          </button>`;
            })
            .join("");
          return `<div><div class="ms-phase-label" style="margin-bottom:6px">${title}</div><div class="ms-flag-grid">${items}</div></div>`;
        })
        .join("");
      return `<div class="ms-popover">
        <div class="ms-popover-head"><h3>Move Flags (${bp.flags?.length || 0} active · Powers ER Ability Synergies)</h3>${closeBtn}</div>
        ${sections}
      </div>`;
    }

    if (state.openPopover === "anim") {
      return `<div class="ms-popover">
        <div class="ms-popover-head"><h3>Battle Visual Animation &amp; Recolor Atelier</h3>${closeBtn}</div>
        ${renderVfxAtelier(bp, false)}
      </div>`;
    }

    if (state.openPopover === "learnsets") {
      const la = bp.learnsetAssignments || { levelUp: [], eggMoves: [], tmCompatible: [] };
      const luChips = (la.levelUp || [])
        .map((row, idx) => {
          const sp = state.speciesById.get(row.speciesId);
          return `<span class="ms-chip is-emerald" style="display:inline-flex;align-items:center;gap:4px">${esc(sp?.name || `#${row.speciesId}`)} Lv.<input type="number" min="1" max="100" value="${Number(row.level) || 1}" data-ms-lu-lvl="${idx}" aria-label="Learn level" style="width:44px;padding:1px 4px;border-radius:4px;border:1px solid rgba(255,255,255,0.22);background:rgba(0,0,0,0.32);color:inherit;font-size:11px;font-weight:700" /><button type="button" data-ms-del-lu="${idx}" style="background:none;border:none;color:inherit;cursor:pointer;font-weight:900">×</button></span>`;
        })
        .join("");
      const eggChips = (la.eggMoves || [])
        .map((sid, idx) => {
          const sp = state.speciesById.get(sid);
          return `<span class="ms-chip is-gold">${esc(sp?.name || `#${sid}`)} <button type="button" data-ms-del-egg="${idx}" style="background:none;border:none;color:inherit;cursor:pointer;font-weight:900">×</button></span>`;
        })
        .join("");
      const tmChips = (la.tmCompatible || [])
        .map((sid, idx) => {
          const sp = state.speciesById.get(sid);
          return `<span class="ms-chip is-sky">${esc(sp?.name || `#${sid}`)} <button type="button" data-ms-del-tm="${idx}" style="background:none;border:none;color:inherit;cursor:pointer;font-weight:900">×</button></span>`;
        })
        .join("");
      return `<div class="ms-popover">
        <div class="ms-popover-head"><h3>Distribution — Who Learns ${esc(bp.name)}?</h3>${closeBtn}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="ms-btn is-sm is-primary" data-ms-add-dist="levelUp">+ Add Level-Up Pokémon</button>
          <button type="button" class="ms-btn is-sm" data-ms-add-dist="eggMoves">+ Add Egg Move Pokémon</button>
          <button type="button" class="ms-btn is-sm" data-ms-add-dist="tmCompatible">+ Add TM-Compatible Pokémon</button>
        </div>
        ${luChips ? `<div><div class="ms-phase-label" style="margin-bottom:5px">Level-Up Learnset</div><div style="display:flex;flex-wrap:wrap;gap:6px">${luChips}</div></div>` : ""}
        ${eggChips ? `<div><div class="ms-phase-label" style="margin-bottom:5px">Egg Moves</div><div style="display:flex;flex-wrap:wrap;gap:6px">${eggChips}</div></div>` : ""}
        ${tmChips ? `<div><div class="ms-phase-label" style="margin-bottom:5px">TM Compatible</div><div style="display:flex;flex-wrap:wrap;gap:6px">${tmChips}</div></div>` : ""}
        ${!luChips && !eggChips && !tmChips ? `<div style="font-size:12px;color:rgba(244,241,230,0.58)">No species assigned yet — add Pokémon here or assign later in Pokédex / Custom Trainers.</div>` : ""}
      </div>`;
    }
    return "";
  }

  // ---- Rendering: Effect Pipeline Cards ----
  function renderParamControl(blockIdx, param, val) {
    const v = val === undefined ? param.defaultValue : val;
    if (param.type === "boolean") {
      return `<label class="ms-mini-toggle${v ? " is-on" : ""}" style="display:inline-flex;align-items:center;gap:5px">
        <input type="checkbox" data-ms-bparam-bool="${blockIdx}:${esc(param.key)}"${v ? " checked" : ""} style="accent-color:#34d399" /> ${esc(param.label)}
      </label>`;
    }
    if (param.type === "multi-select") {
      const arr = Array.isArray(v) ? v : [];
      const btns = (param.options || [])
        .map(opt => {
          const on = arr.includes(opt.value);
          return `<button type="button" class="ms-mini-toggle${on ? " is-on" : ""}" data-ms-bparam-multi="${blockIdx}:${esc(param.key)}:${esc(opt.value)}">${esc(opt.label)}</button>`;
        })
        .join("");
      return `<div class="ms-field" style="width:100%"><label>${esc(param.label)}</label><div class="ms-multi-checks">${btns}</div></div>`;
    }
    if (param.type === "type") {
      const opts = (state.vocab?.types || [])
        .map(t => `<option value="${t}"${v === t ? " selected" : ""}>${prettify(t)}</option>`)
        .join("");
      return `<div class="ms-field"><label>${esc(param.label)}</label><select class="ms-select" data-ms-bparam="${blockIdx}:${esc(param.key)}">${opts}</select></div>`;
    }
    if (param.type === "select") {
      const opts = (param.options || [])
        .map(
          o =>
            `<option value="${esc(o.value)}"${String(v) === String(o.value) ? " selected" : ""}>${esc(o.label)}</option>`,
        )
        .join("");
      return `<div class="ms-field"><label>${esc(param.label)}</label><select class="ms-select" data-ms-bparam="${blockIdx}:${esc(param.key)}">${opts}</select></div>`;
    }
    if (param.type === "string" || param.type === "text") {
      const dl = param.key === "moveId" ? ' list="ms-move-names"' : "";
      return `<div class="ms-field" style="min-width:155px">
        <label>${esc(param.label)}</label>
        <input type="text" class="ms-input" data-ms-bparam="${blockIdx}:${esc(param.key)}" value="${esc(v ?? "")}"${dl} placeholder="e.g. EARTHQUAKE" />
      </div>`;
    }
    return `<div class="ms-field" style="min-width:120px">
      <label>${esc(param.label)}</label>
      <input type="number" class="ms-input" data-ms-bparam-num="${blockIdx}:${esc(param.key)}" value="${esc(v)}" min="${param.min ?? ""}" max="${param.max ?? ""}" step="${param.step ?? 1}" />
    </div>`;
  }

  function renderPipeline(bp) {
    const nativeHtml = (bp.nativeBlocks || [])
      .map((ref, idx) => {
        const def = getBlockDef(ref.block);
        const controls = (def?.params || []).map(p => renderParamControl(idx, p, ref.params?.[p.key])).join("");
        return `<div class="ms-effect-card is-native">
        <div class="ms-effect-head">
          <div class="ms-effect-title">
            <span class="ms-chip is-emerald">MOVE</span>
            <span>${esc(def?.label || ref.block)}</span>
            ${ref.isCharge ? `<span class="ms-chip is-gold">Charge Turn</span>` : ""}
          </div>
          <button type="button" class="ms-btn is-sm is-danger" data-ms-del-block="${idx}">Remove</button>
        </div>
        ${def?.summary ? `<div style="font-size:11.5px;color:rgba(244,241,230,0.62)">${esc(def.summary)}</div>` : ""}
        ${controls ? `<div class="ms-effect-params">${controls}</div>` : ""}
      </div>`;
      })
      .join("");

    const borrowedHtml = (bp.borrowedAttrs || [])
      .map((ref, idx) => {
        const donor = state.movesById.get(ref.sourceMoveId);
        return `<div class="ms-effect-card is-borrowed">
        <div class="ms-effect-head">
          <div class="ms-effect-title">
            <span class="ms-chip is-sky">BORROWED</span>
            <span>${esc(ref.label || `${donor?.name || `Move #${ref.sourceMoveId}`} · Attr #${ref.attrIndex}`)}</span>
          </div>
          <button type="button" class="ms-btn is-sm is-danger" data-ms-del-borrow="${idx}">Remove</button>
        </div>
        <div style="font-size:11.5px;color:rgba(244,241,230,0.58)">Cloned directly from <b>${esc(donor?.name || `Move #${ref.sourceMoveId}`)}</b> at runtime (isolated copy).</div>
      </div>`;
      })
      .join("");

    const abilityHtml = (bp.abilityHooks || [])
      .map((h, idx) => {
        const momentOpts = (state.vocab?.abilityMoments || [])
          .map(m => `<option value="${m.id}"${h.moment === m.id ? " selected" : ""}>${esc(m.label)}</option>`)
          .join("");
        const isCalc = h.moment.startsWith("move.calc-");
        const condChips = (h.if || [])
          .map((c, ci) => {
            if (!c?.block) {
              return `<div class="ms-subblock is-cond"><div class="ms-subblock-head"><span>IF (Compound Logic)</span><button type="button" class="ms-btn is-sm is-ghost" data-ms-del-hcond="${idx}:${ci}">×</button></div></div>`;
            }
            const cDef = findAbDef(c.block, "cond");
            return `<div class="ms-subblock is-cond">
              <div class="ms-subblock-head">
                <span>IF · ${esc(cDef?.label || c.block)}</span>
                <button type="button" class="ms-btn is-sm is-ghost" data-ms-del-hcond="${idx}:${ci}">×</button>
              </div>
              ${renderAbBlockParams(cDef, c.params, `hc:${idx}:${ci}`)}
            </div>`;
          })
          .join("");
        const doChips = (h.do || [])
          .map((d, di) => {
            const dDef = findAbDef(d.block, "eff");
            return `<div class="ms-subblock is-do">
              <div class="ms-subblock-head">
                <span>DO · ${esc(dDef?.label || d.block)}</span>
                <button type="button" class="ms-btn is-sm is-ghost" data-ms-del-hdo="${idx}:${di}">×</button>
              </div>
              ${renderAbBlockParams(dDef, d.params, `hd:${idx}:${di}`)}
            </div>`;
          })
          .join("");
        let calcFields = "";
        if (h.moment === "move.calc-power") {
          calcFields = `<div class="ms-field"><label>Power Multiplier</label><input type="number" step="0.1" min="0.1" max="10" class="ms-input" data-ms-hnum="${idx}:powerMultiplier" value="${h.powerMultiplier ?? 1.5}" /></div>
          <div class="ms-field"><label>Power Bonus (+BP)</label><input type="number" step="5" min="-100" max="200" class="ms-input" data-ms-hnum="${idx}:powerAdd" value="${h.powerAdd ?? 0}" /></div>`;
        } else if (h.moment === "move.calc-type") {
          const typeOpts = ["USER_PRIMARY", "USER_SECONDARY", "TERA", ...(state.vocab?.types || [])]
            .map(t => `<option value="${t}"${h.overrideType === t ? " selected" : ""}>${prettify(t)}</option>`)
            .join("");
          calcFields = `<div class="ms-field"><label>Override Move Type</label><select class="ms-select" data-ms-hstr="${idx}:overrideType">${typeOpts}</select></div>`;
        } else if (h.moment === "move.calc-accuracy") {
          calcFields = `<div class="ms-field"><label>Override Accuracy (-1 = Never Miss)</label><input type="number" min="-1" max="100" class="ms-input" data-ms-hnum="${idx}:overrideAccuracy" value="${h.overrideAccuracy ?? -1}" /></div>`;
        } else if (h.moment === "move.calc-priority") {
          calcFields = `<div class="ms-field"><label>Priority Delta (-6..+6)</label><input type="number" min="-6" max="6" class="ms-input" data-ms-hnum="${idx}:priorityDelta" value="${h.priorityDelta ?? 1}" /></div>`;
        }
        return `<div class="ms-effect-card is-ability">
        <div class="ms-effect-head">
          <div class="ms-effect-title">
            <span class="ms-chip is-violet">ABILITY HOOK</span>
            <select class="ms-select" style="padding:4px 8px;font-size:12px" data-ms-hstr="${idx}:moment">${momentOpts}</select>
          </div>
          <button type="button" class="ms-btn is-sm is-danger" data-ms-del-hook="${idx}">Remove</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
          ${condChips || `<span style="font-size:11.5px;color:rgba(244,241,230,0.5)">Always (no IF condition)</span>`}
          <button type="button" class="ms-btn is-sm is-ghost" data-ms-add-hcond="${idx}">+ Add IF Condition (143)</button>
        </div>
        ${
          isCalc
            ? `<div class="ms-effect-params">${calcFields}</div>`
            : `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
              ${doChips || `<span style="font-size:11.5px;color:#fca5a5">Add at least one Ability Studio DO effect</span>`}
              <button type="button" class="ms-btn is-sm is-primary" data-ms-add-hdo="${idx}">+ Add DO Effect (128)</button>
              <div class="ms-field" style="width:90px"><label>Chance %</label><input type="number" min="1" max="100" class="ms-input" data-ms-hnum="${idx}:chance" value="${h.chance ?? 100}" /></div>
            </div>`
        }
      </div>`;
      })
      .join("");

    const auraHtml = (bp.auras || [])
      .map((a, idx) => {
        const targetOpts = ["user", "target", "ally", "user-side", "enemy-side", "field"]
          .map(
            t => `<option value="${t}"${a.target === t ? " selected" : ""}>${prettify(t.replace(/-/g, " "))}</option>`,
          )
          .join("");
        const durOpts = ["1-turn", "2-turns", "3-turns", "4-turns", "5-turns", "until-switch", "rest-of-battle"]
          .map(
            d =>
              `<option value="${d}"${a.duration === d ? " selected" : ""}>${prettify(d.replace(/-/g, " "))}</option>`,
          )
          .join("");
        const trigOpts = ["before-use", "on-hit", "on-crit", "on-ko"]
          .map(
            t => `<option value="${t}"${a.trigger === t ? " selected" : ""}>${prettify(t.replace(/-/g, " "))}</option>`,
          )
          .join("");
        const ruleSummary = (a.rules || [])
          .map((r, ri) => {
            const whenDef = (state.abilityVocab?.whens || []).find(w => w.id === r.when?.block);
            const condsHtml = (r.if || [])
              .map((c, ci) => {
                if (!c?.block) {
                  return "";
                }
                const cDef = findAbDef(c.block, "cond");
                return `<div class="ms-subblock is-cond"><div class="ms-subblock-head"><span>IF · ${esc(cDef?.label || c.block)}</span></div>${renderAbBlockParams(cDef, c.params, `ac:${idx}:${ri}:${ci}`)}</div>`;
              })
              .join("");
            const dosHtml = (r.do || [])
              .map((d, di) => {
                const dDef = findAbDef(d.block, "eff");
                return `<div class="ms-subblock is-do"><div class="ms-subblock-head"><span>DO · ${esc(dDef?.label || d.block)}</span></div>${renderAbBlockParams(dDef, d.params, `ad:${idx}:${ri}:${di}`)}</div>`;
              })
              .join("");
            return `<div class="ms-subblock is-rule">
              <div class="ms-subblock-head">
                <span>WHEN · ${esc(whenDef?.label || r.when?.block || "rule")}</span>
                ${(a.rules?.length || 0) > 1 ? `<button type="button" class="ms-btn is-sm is-ghost" data-ms-del-arule="${idx}:${ri}">Remove Rule</button>` : ""}
              </div>
              ${condsHtml}${dosHtml}
            </div>`;
          })
          .join("");
        return `<div class="ms-effect-card is-aura">
        <div class="ms-effect-head">
          <div class="ms-effect-title">
            <span class="ms-chip is-gold">TIMED AURA</span>
            <input type="text" class="ms-input" style="padding:4px 8px;font-weight:800;width:190px" data-ms-astr="${idx}:name" value="${esc(a.name)}" />
            ${a.sourceLabel ? `<span class="ms-chip">${esc(a.sourceLabel)}</span>` : ""}
          </div>
          <button type="button" class="ms-btn is-sm is-danger" data-ms-del-aura="${idx}">Remove</button>
        </div>
        <div class="ms-effect-params">
          <div class="ms-field"><label>Applies To</label><select class="ms-select" data-ms-astr="${idx}:target">${targetOpts}</select></div>
          <div class="ms-field"><label>Duration</label><select class="ms-select" data-ms-astr="${idx}:duration">${durOpts}</select></div>
          <div class="ms-field"><label>Trigger</label><select class="ms-select" data-ms-astr="${idx}:trigger">${trigOpts}</select></div>
          <div class="ms-field" style="width:85px"><label>Chance %</label><input type="number" min="1" max="100" class="ms-input" data-ms-anum="${idx}:chance" value="${a.chance ?? 100}" /></div>
        </div>
        <div class="ms-subblock-list">${ruleSummary}</div>
      </div>`;
      })
      .join("");

    const itemHtml = (bp.itemEffects || [])
      .map((ie, idx) => {
        const trigOpts = ["before-use", "on-hit", "on-crit", "on-ko"]
          .map(
            t =>
              `<option value="${t}"${ie.trigger === t ? " selected" : ""}>${prettify(t.replace(/-/g, " "))}</option>`,
          )
          .join("");
        const targOpts = ["user", "target", "party"]
          .map(t => `<option value="${t}"${ie.target === t ? " selected" : ""}>${prettify(t)}</option>`)
          .join("");
        const blockId = ie.effect?.block || "";
        const effDef = [...(state.itemVocab?.consumableEffects || []), ...(state.itemVocab?.passiveEffects || [])].find(
          e => e.id === blockId,
        );
        const paramInputs = (effDef?.params || [])
          .map(p => {
            const pKey = p.id || p.key;
            const pDefault = p.default === undefined ? (p.defaultValue ?? 0) : p.default;
            const pv = ie.effect?.params?.[pKey] === undefined ? pDefault : ie.effect.params[pKey];
            if (p.options?.length > 0) {
              const opts = p.options
                .map(o => {
                  const ov = typeof o === "string" ? o : o.value;
                  const ol = typeof o === "string" ? p.optionLabels?.[o] || prettify(o) : o.label;
                  return `<option value="${esc(ov)}"${String(pv) === String(ov) ? " selected" : ""}>${esc(ol)}</option>`;
                })
                .join("");
              return `<div class="ms-field"><label>${esc(p.label)}</label><select class="ms-select" data-ms-iparam="${idx}:${esc(pKey)}">${opts}</select></div>`;
            }
            if (p.control === "boolean") {
              return `<label class="ms-mini-toggle${pv ? " is-on" : ""}" style="display:inline-flex;align-items:center;gap:5px"><input type="checkbox" data-ms-iparam-bool="${idx}:${esc(pKey)}"${pv ? " checked" : ""} /> ${esc(p.label)}</label>`;
            }
            return `<div class="ms-field" style="min-width:115px"><label>${esc(p.label)}</label><input type="number" class="ms-input" data-ms-iparam-num="${idx}:${esc(pKey)}" value="${esc(pv)}" min="${p.min ?? ""}" max="${p.max ?? ""}" step="${p.step ?? 1}" /></div>`;
          })
          .join("");
        return `<div class="ms-effect-card is-item">
        <div class="ms-effect-head">
          <div class="ms-effect-title">
            <span class="ms-chip is-gold">ITEM EFFECT</span>
            <span>${esc(formatItemEffectLabel(effDef, ie.effect?.params) || blockId)}</span>
          </div>
          <button type="button" class="ms-btn is-sm is-danger" data-ms-del-item="${idx}">Remove</button>
        </div>
        <div class="ms-effect-params">
          <div class="ms-field"><label>Trigger</label><select class="ms-select" data-ms-istr="${idx}:trigger">${trigOpts}</select></div>
          <div class="ms-field"><label>Target</label><select class="ms-select" data-ms-istr="${idx}:target">${targOpts}</select></div>
          <div class="ms-field" style="width:85px"><label>Chance %</label><input type="number" min="1" max="100" class="ms-input" data-ms-inum="${idx}:chance" value="${ie.chance ?? 100}" /></div>
          ${paramInputs}
        </div>
      </div>`;
      })
      .join("");

    const empty = totalEffectCount(bp) === 0;
    return `<section class="ms-pipeline">
      <div class="ms-pipeline-head">
        <h2>Unified Effect Pipeline <span class="ms-count">${totalEffectCount(bp)}</span></h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="ms-btn is-primary is-sm" data-ms-open-palette="move">+ Move Effect</button>
          <button type="button" class="ms-btn is-sm" data-ms-open-palette="borrow">🧬 Borrow from Move</button>
          <button type="button" class="ms-btn is-sm" data-ms-open-palette="ability">✨ Ability / Aura</button>
          <button type="button" class="ms-btn is-sm" data-ms-open-palette="item">🎒 Item Effect</button>
        </div>
      </div>
      ${empty ? `<div class="ms-empty-pipe">Pure base attack so far! Click any button above to stack <b>Native Move Mechanics</b>, <b>Borrow from Any of the 1,109 Moves</b>, attach <b>Ability Studio Hooks &amp; Timed Stances</b>, or trigger <b>Item Studio Effects</b>.</div>` : ""}
      ${nativeHtml ? `<div class="ms-phase-group"><div class="ms-phase-label">🟢 Native Move Mechanics</div>${nativeHtml}</div>` : ""}
      ${borrowedHtml ? `<div class="ms-phase-group"><div class="ms-phase-label">🔵 Borrowed Signature Move Attrs</div>${borrowedHtml}</div>` : ""}
      ${abilityHtml ? `<div class="ms-phase-group"><div class="ms-phase-label">🟣 Ability Studio Move Hooks (143 IFs · 128 DOs)</div>${abilityHtml}</div>` : ""}
      ${auraHtml ? `<div class="ms-phase-group"><div class="ms-phase-label">🟠 Timed Stances &amp; Curses (Ability / Held-Item Auras)</div>${auraHtml}</div>` : ""}
      ${itemHtml ? `<div class="ms-phase-group"><div class="ms-phase-label">🟡 Item Studio Battle Effects</div>${itemHtml}</div>` : ""}
    </section>`;
  }

  // ---- Rendering: Workbench ----
  function renderWorkbench(bp) {
    const c = typeColor(bp.type);
    const synergies = computeSynergies(bp);
    const { errors, warnings } = lintMove(bp);
    const simRes = runSimulator(bp);
    const animMove = state.movesById.get(bp.animSourceMoveId || 33);
    const targetMeta = (state.vocab?.targets || []).find(t => t.id === bp.target);
    const distCount =
      (bp.learnsetAssignments?.levelUp?.length || 0)
      + (bp.learnsetAssignments?.eggMoves?.length || 0)
      + (bp.learnsetAssignments?.tmCompatible?.length || 0);

    const lintHtml =
      errors.length > 0
        ? `<div class="ms-lint-bar is-err">⚠ ${esc(errors[0])}${errors.length > 1 ? ` (+${errors.length - 1} more)` : ""}</div>`
        : warnings.length > 0
          ? `<div class="ms-lint-bar is-warn">💡 ${esc(warnings[0])}</div>`
          : `<div class="ms-lint-bar is-ok">✓ Valid Move Studio blueprint · Ready to save &amp; playtest</div>`;

    return `<div class="ms-root" style="--ms-t:${c}">
      <div class="ms-topbar">
        <div class="ms-topbar-left">
          <button type="button" class="ms-btn is-sm" data-ms-back>← Gallery</button>
          <input type="text" class="ms-title-input" data-ms-live-name value="${esc(bp.name)}" placeholder="Move Name" maxlength="40" />
          <span class="ms-chip ${bp.mode === "override" ? "is-gold" : "is-emerald"}">${bp.mode === "override" ? `Patching #${bp.id}` : `Custom #${bp.id}`}</span>
          <span style="font-size:11px;color:rgba(244,241,230,0.45);font-family:monospace">${esc(bp.slug)}</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="ms-btn is-sm is-accent" href="https://elite-redux-staging.pages.dev/?testMove=${encodeURIComponent(bp.slug)}" target="_blank" rel="noopener">▶ Playtest Staging</a>
          <button type="button" class="ms-btn is-sm" data-ms-dup>Duplicate</button>
          <button type="button" class="ms-btn is-sm is-danger" data-ms-delete>Delete</button>
        </div>
      </div>

      <div class="ms-ribbon">
        <button type="button" class="ms-pill${state.openPopover === "type" ? " is-open" : ""}" data-ms-pop="type">
          <span class="ms-pill-k">Type</span>
          <span class="ms-type-badge" style="--ms-t:${c}">${esc(bp.type)}</span>
          <span class="ms-cat-badge is-${esc(bp.category)}">${esc(bp.category)}</span>
        </button>
        <button type="button" class="ms-pill${state.openPopover === "stats" ? " is-open" : ""}" data-ms-pop="stats">
          <span class="ms-pill-k">Stats</span>
          <span>BP ${bp.power > 0 ? bp.power : "—"} · Acc ${bp.accuracy < 0 ? "∞" : `${bp.accuracy}%`} · PP ${bp.pp}${bp.priority ? ` · Prio ${bp.priority > 0 ? `+${bp.priority}` : bp.priority}` : ""}</span>
        </button>
        <button type="button" class="ms-pill${state.openPopover === "target" ? " is-open" : ""}" data-ms-pop="target">
          <span class="ms-pill-k">Target</span>
          <span>${esc(targetMeta?.label?.split(" (")[0] || prettify(bp.target))}</span>
        </button>
        <button type="button" class="ms-pill${state.openPopover === "flags" ? " is-open" : ""}" data-ms-pop="flags">
          <span class="ms-pill-k">Flags</span>
          <span>${bp.flags?.length || 0} active</span>
        </button>
        <button type="button" class="ms-pill${state.openPopover === "anim" ? " is-open" : ""}" data-ms-pop="anim">
          <span class="ms-pill-k">VFX</span>
          <span>${esc(animMove?.name || `#${bp.animSourceMoveId || 33}`)}${hasActiveRecolor(bp.animRecolor) ? " 🎨" : ""}</span>
        </button>
        <button type="button" class="ms-pill${state.openPopover === "learnsets" ? " is-open" : ""}" data-ms-pop="learnsets">
          <span class="ms-pill-k">Learnsets</span>
          <span>${distCount} assigned</span>
        </button>
      </div>

      ${renderAiBar(bp)}

      ${renderPopover(bp)}

      ${renderMoveDatalist()}

      <div class="ms-workbench">
        <div class="ms-col">
          <section class="ms-preview-card" style="--ms-t:${c}">
            <div class="ms-ingame-btn">
              <div style="display:flex;align-items:center;gap:8px">
                <span class="ms-ingame-name" data-ms-prev-name>${esc(bp.name || "Untitled Move")}</span>
                <span class="ms-cat-badge is-${esc(bp.category)}">${esc(bp.category)}</span>
              </div>
              <span class="ms-ingame-pp">PP ${bp.pp}/${bp.pp}</span>
            </div>
            <div class="ms-stat-strip">
              <div class="ms-stat-box"><small>Power</small><strong>${bp.category === "STATUS" ? "—" : bp.power > 0 ? bp.power : "Var"}</strong></div>
              <div class="ms-stat-box"><small>Accuracy</small><strong>${bp.accuracy < 0 ? "∞" : `${bp.accuracy}%`}</strong></div>
              <div class="ms-stat-box"><small>Priority</small><strong>${bp.priority > 0 ? `+${bp.priority}` : bp.priority}</strong></div>
              <div class="ms-stat-box"><small>Chance</small><strong>${bp.chance > 0 ? `${bp.chance}%` : "—"}</strong></div>
            </div>
            <div class="ms-field">
              <label>In-Game Description</label>
              <textarea class="ms-textarea" rows="3" maxlength="320" data-ms-live-desc placeholder="Describe what this move does in battle…">${esc(bp.description || "")}</textarea>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:5px">
              ${(bp.flags || []).map(f => `<span class="ms-chip">${esc(getFlagMeta(f)?.label || prettify(f))}</span>`).join("") || `<span style="font-size:11.5px;color:rgba(244,241,230,0.45)">No move flags set</span>`}
            </div>
            <div class="ms-synergy-box">
              <b>Ability Synergies:</b> ${synergies.length > 0 ? esc(synergies.join(" · ")) : "None yet — toggle flags (Slicing, Punch, Bite, Pulse, Sound…) to unlock ER ability combos!"}
            </div>
            ${lintHtml}
          </section>

          ${state.openPopover === "anim" ? "" : renderVfxAtelier(bp, true)}

          <section class="ms-sim">
            <div class="ms-sim-head">
              <h3>⚡ Try It — Live Damage &amp; Effect Sandbox</h3>
              <label class="ms-mini-toggle${state.sim.isCrit ? " is-on" : ""}" style="display:inline-flex;align-items:center;gap:4px">
                <input type="checkbox" data-ms-sim-crit${state.sim.isCrit ? " checked" : ""} style="accent-color:#facc15" /> Crit
              </label>
            </div>
            <div class="ms-sim-matchup">
              <button type="button" class="ms-sim-mon" data-ms-sim-pick="attacker">
                <img src="${esc(spriteUrlForSpecies(simRes.atk))}" onerror="this.onerror=null;this.src='${esc(speciesFallbackUrl(simRes.atk))}'" alt="" />
                <div>
                  <div style="font-size:10px;opacity:0.58;text-transform:uppercase;font-weight:800">Attacker</div>
                  <div style="font-size:13px;font-weight:800">${esc(simRes.atk?.name || "Pikachu")}</div>
                  <div style="font-size:10.5px;opacity:0.62">BST ${simRes.atk?.bst || "—"}</div>
                </div>
              </button>
              <button type="button" class="ms-sim-mon" data-ms-sim-pick="defender">
                <img src="${esc(spriteUrlForSpecies(simRes.def))}" onerror="this.onerror=null;this.src='${esc(speciesFallbackUrl(simRes.def))}'" alt="" />
                <div>
                  <div style="font-size:10px;opacity:0.58;text-transform:uppercase;font-weight:800">Defender</div>
                  <div style="font-size:13px;font-weight:800">${esc(simRes.def?.name || "Charizard")}</div>
                  <div style="font-size:10.5px;opacity:0.62">BST ${simRes.def?.bst || "—"}</div>
                </div>
              </button>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
              <select class="ms-select" style="font-size:11.5px;padding:5px 7px" data-ms-sim-sel="attackerHpPct">
                <option value="100"${state.sim.attackerHpPct === 100 ? " selected" : ""}>User 100% HP</option>
                <option value="40"${state.sim.attackerHpPct === 40 ? " selected" : ""}>User 40% HP</option>
              </select>
              <select class="ms-select" style="font-size:11.5px;padding:5px 7px" data-ms-sim-sel="defenderStatus">
                <option value="NONE"${state.sim.defenderStatus === "NONE" ? " selected" : ""}>Foe Healthy</option>
                <option value="BURN"${state.sim.defenderStatus === "BURN" ? " selected" : ""}>Foe Burned</option>
                <option value="POISON"${state.sim.defenderStatus === "POISON" ? " selected" : ""}>Foe Poisoned</option>
                <option value="PARALYSIS"${state.sim.defenderStatus === "PARALYSIS" ? " selected" : ""}>Foe Paralyzed</option>
              </select>
              <select class="ms-select" style="font-size:11.5px;padding:5px 7px" data-ms-sim-sel="weather">
                <option value="NONE"${state.sim.weather === "NONE" ? " selected" : ""}>No Weather</option>
                <option value="SUNNY"${state.sim.weather === "SUNNY" ? " selected" : ""}>Sun</option>
                <option value="RAIN"${state.sim.weather === "RAIN" ? " selected" : ""}>Rain</option>
                <option value="SANDSTORM"${state.sim.weather === "SANDSTORM" ? " selected" : ""}>Sandstorm</option>
                <option value="SNOW"${state.sim.weather === "SNOW" ? " selected" : ""}>Snow</option>
              </select>
            </div>
            <div class="ms-sim-out">
              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px">
                <span class="ms-sim-dmg">${bp.category === "STATUS" ? "Status Move" : simRes.mult === 0 ? "0% (Immune)" : `${simRes.pctMin}% – ${simRes.pctMax}% HP`}</span>
                <div style="display:flex;gap:5px;flex-wrap:wrap">
                  <span class="ms-type-badge" style="--ms-t:${typeColor(simRes.effType)}">${esc(simRes.effType)}</span>
                  ${bp.category === "STATUS" ? "" : `<span class="ms-chip ${simRes.mult >= 2 ? "is-emerald" : simRes.mult < 1 ? "is-gold" : ""}">${simRes.mult}×</span>`}
                  ${simRes.isStab && bp.category !== "STATUS" ? `<span class="ms-chip is-sky">STAB</span>` : ""}
                  ${simRes.crit && bp.category !== "STATUS" ? `<span class="ms-chip is-gold">CRIT</span>` : ""}
                </div>
              </div>
              ${simRes.log.length > 0 ? `<div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:6px;display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:rgba(244,241,230,0.8)">${simRes.log.map(l => `<div>• ${esc(l)}</div>`).join("")}</div>` : ""}
            </div>
          </section>
        </div>

        <div class="ms-col">
          ${renderPipeline(bp)}
        </div>
      </div>
    </div>`;
  }

  // ---- Rendering: Unified 4-Tab Visual Palette Modal ----
  function renderPaletteBody() {
    const q = state.paletteQuery.trim().toLowerCase();

    // Specialized picker modes (Animation, Ability IF condition, Ability DO effect)
    if (state.palettePickMode === "species") {
      const bp = activeMove();
      const ctx = state.speciesPickCtx;
      const assignedIds = new Set();
      if (ctx?.target === "dist" && bp?.learnsetAssignments) {
        if (ctx.kind === "levelUp") {
          for (const row of bp.learnsetAssignments.levelUp || []) {
            assignedIds.add(Number(row.speciesId));
          }
        } else {
          for (const sid of bp.learnsetAssignments[ctx.kind] || []) {
            assignedIds.add(Number(sid));
          }
        }
      }
      const all = state.species || [];
      const matches = [];
      for (const sp of all) {
        const nameLow = String(sp.name || "").toLowerCase();
        const hay = `${nameLow} ${sp.slug || ""} #${sp.dex || ""} ${sp.id}`;
        if (q && !hay.includes(q)) {
          continue;
        }
        const rank = q
          ? nameLow === q
            ? 0
            : nameLow.startsWith(q)
              ? 1
              : String(sp.dex || sp.id) === q
                ? 1
                : 2
          : assignedIds.has(Number(sp.id))
            ? 0
            : 1;
        matches.push({ sp, rank });
      }
      matches.sort((a, b) => a.rank - b.rank || (a.sp.dex || a.sp.id) - (b.sp.dex || b.sp.id));
      const shown = matches.slice(0, 80);
      return `<div class="ms-palette-grid">${
        shown
          .map(({ sp }) => {
            const isAssigned = assignedIds.has(Number(sp.id));
            const spr = spriteUrlForSpecies(sp);
            const fb = speciesFallbackUrl(sp);
            return `<button type="button" class="ms-palette-card${isAssigned ? " is-selected" : ""}" data-ms-choose-species="${sp.id}" style="${isAssigned ? "border-color:rgba(52,211,153,0.75);background:rgba(16,185,129,0.14)" : ""}">
          <div style="display:flex;align-items:center;gap:8px">
            <img src="${esc(spr)}" onerror="this.onerror=null;this.src='${esc(fb)}'" alt="" width="36" height="36" style="image-rendering:pixelated;object-fit:contain;flex-shrink:0" />
            <div style="flex:1;min-width:0;text-align:left">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(sp.name || `#${sp.id}`)}</strong>
                ${isAssigned ? `<span class="ms-chip is-emerald">✓ Assigned</span>` : `<span style="font-size:11px;opacity:0.6">#${sp.dex || sp.id}</span>`}
              </div>
              <span style="font-size:11px;opacity:0.72">${ctx?.target === "dist" ? (isAssigned ? "Click to remove" : "Click to assign") : "Click to select"}</span>
            </div>
          </div>
        </button>`;
          })
          .join("") || `<div class="ms-empty-pipe">No Pokémon match "${esc(q)}".</div>`
      }</div>`;
    }

    if (state.palettePickMode === "anim") {
      const list = (state.mechanics?.moves || [])
        .filter(m => !q || `${m.name} ${m.type} ${m.id}`.toLowerCase().includes(q))
        .slice(0, 80);
      return `<div class="ms-palette-grid">${list
        .map(
          m =>
            `<button type="button" class="ms-palette-card" data-ms-choose-anim="${m.id}">
          <div style="display:flex;justify-content:space-between;gap:6px">
            <strong>${esc(m.name)}</strong>
            <span class="ms-type-badge" style="--ms-t:${typeColor(m.type)}">${esc(m.type)}</span>
          </div>
          <span>#${m.id} · ${esc(m.category)} · Use this move's battle animation</span>
        </button>`,
        )
        .join("")}</div>`;
    }

    if (state.palettePickMode === "ability-cond") {
      const conds = (state.abilityVocab?.conditions || [])
        .filter(c => !q || `${c.id} ${c.label || ""} ${c.summary || ""}`.toLowerCase().includes(q))
        .slice(0, 80);
      return `<div class="ms-palette-grid">${conds
        .map(
          c =>
            `<button type="button" class="ms-palette-card" data-ms-choose-hcond="${esc(c.id)}">
          <strong>${esc(c.label || c.id)}</strong>
          <span>${esc(c.summary || c.id)}</span>
        </button>`,
        )
        .join("")}</div>`;
    }

    if (state.palettePickMode === "ability-effect") {
      const effs = (state.abilityVocab?.effects || [])
        .filter(e => !q || `${e.id} ${e.label || ""} ${e.summary || ""}`.toLowerCase().includes(q))
        .slice(0, 80);
      return `<div class="ms-palette-grid">${effs
        .map(
          e =>
            `<button type="button" class="ms-palette-card" data-ms-choose-hdo="${esc(e.id)}">
          <strong>${esc(e.label || e.id)}</strong>
          <span>${esc(e.summary || e.id)}</span>
        </button>`,
        )
        .join("")}</div>`;
    }

    // Tab 1: Native Move Blocks
    if (state.paletteTab === "move") {
      const cats = state.vocab?.blockCategories || [];
      const catPills = `<div class="ms-multi-checks">
        <button type="button" class="ms-mini-toggle${state.paletteCategory ? "" : " is-on"}" data-ms-pcat="">All Categories</button>
        ${cats.map(c => `<button type="button" class="ms-mini-toggle${state.paletteCategory === c.id ? " is-on" : ""}" data-ms-pcat="${c.id}">${c.icon} ${esc(c.label)}</button>`).join("")}
      </div>`;
      const blocks = (state.vocab?.blocks || []).filter(b => {
        if (state.paletteCategory && b.category !== state.paletteCategory) {
          return false;
        }
        if (q && !`${b.label} ${b.summary} ${b.id} ${b.attrClass}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
      return `${catPills}<div class="ms-palette-grid">${
        blocks
          .map(
            b =>
              `<button type="button" class="ms-palette-card" data-ms-add-block="${esc(b.id)}">
          <strong>${esc(b.label)}</strong>
          <span>${esc(b.summary)}</span>
        </button>`,
          )
          .join("") || `<div class="ms-empty-pipe">No move blocks match "${esc(q)}".</div>`
      }</div>`;
    }

    // Tab 2: Borrow from Any of the 1,109 Deconstructed Moves
    if (state.paletteTab === "borrow") {
      const list = (state.mechanics?.moves || [])
        .filter(m => {
          if ((m.rawAttrs?.length || 0) === 0) {
            return false;
          }
          if (!q) {
            return true;
          }
          return `${m.name} ${m.description} ${(m.rawAttrs || []).map(a => a.label).join(" ")}`
            .toLowerCase()
            .includes(q);
        })
        .slice(0, 40);
      return (
        list
          .map(
            m => `<div class="ms-effect-card is-borrowed">
        <div class="ms-effect-head">
          <div class="ms-effect-title">
            <span class="ms-type-badge" style="--ms-t:${typeColor(m.type)}">${esc(m.type)}</span>
            <span>${esc(m.name)} <span style="opacity:0.5;font-size:11px">#${m.id}</span></span>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">
          ${(m.rawAttrs || [])
            .map(
              a =>
                `<button type="button" class="ms-btn is-sm${a.mappedBlock ? " is-primary" : ""}" data-ms-add-borrow="${m.id}:${a.index}:${a.isCharge ? "1" : "0"}">
              + ${esc(a.label)}
            </button>`,
            )
            .join("")}
        </div>
      </div>`,
          )
          .join("")
        || `<div class="ms-empty-pipe">Search any Pokémon or Elite Redux move (e.g. Freeze-Dry, Close Combat, Spectral Thief, Salt Cure, Body Press) to cherry-pick its exact mechanics!</div>`
      );
    }

    // Tab 3: Ability Studio Hooks & Timed Stances/Auras
    if (state.paletteTab === "ability") {
      const moments = (state.vocab?.abilityMoments || [])
        .map(
          m =>
            `<button type="button" class="ms-palette-card" data-ms-add-hook="${esc(m.id)}">
          <div style="display:flex;justify-content:space-between;gap:6px">
            <strong>${esc(m.label)}</strong>
            <span class="ms-chip is-violet">${m.kind}</span>
          </div>
          <span>${esc(m.description)}</span>
        </button>`,
        )
        .join("");
      const presetAuras = [
        {
          name: "Solar Fire Aura (1.5× Fire)",
          rules: [
            {
              key: "r1",
              when: { block: "calc.move-power" },
              if: [{ block: "move.type", params: { type: "FIRE" } }],
              do: [{ block: "effect.multiply-power", params: { multiplier: 1.5 } }],
              chance: 100,
            },
          ],
        },
        {
          name: "Iron Bastion (0.75× Damage Taken)",
          rules: [
            {
              key: "r1",
              when: { block: "calc.damage-taken" },
              do: [{ block: "effect.multiply-damage-taken", params: { multiplier: 0.75 } }],
              chance: 100,
            },
          ],
        },
        {
          name: "Overdrive (1.3× All Attack Power)",
          rules: [
            {
              key: "r1",
              when: { block: "calc.move-power" },
              do: [{ block: "effect.multiply-power", params: { multiplier: 1.3 } }],
              chance: 100,
            },
          ],
        },
        {
          name: "Vampiric Veil (Heal 12% HP End of Turn)",
          rules: [
            {
              key: "r1",
              when: { block: "event.end-of-turn" },
              do: [{ block: "effect.heal-percent", params: { target: "holder", percent: 12 } }],
              chance: 100,
            },
          ],
        },
      ];
      const heldItems = (state.itemCatalog || [])
        .filter(
          it =>
            it.blueprint?.kind === "held"
            && Array.isArray(it.blueprint?.composition)
            && it.blueprint.composition.length > 0
            && (!q || `${it.name} ${it.blueprint?.description || ""}`.toLowerCase().includes(q)),
        )
        .slice(0, 24);
      return `<div>
          <div class="ms-phase-label" style="margin-bottom:8px">Add a Move-Lifecycle Ability Studio Hook (uses all 143 IF Conditions + 128 Effects)</div>
          <div class="ms-palette-grid">${moments}</div>
        </div>
        <div>
          <div class="ms-phase-label" style="margin-bottom:8px">Quick Timed Stance / Curse Auras</div>
          <div class="ms-palette-grid">${presetAuras
            .map(
              (pa, idx) =>
                `<button type="button" class="ms-palette-card" data-ms-add-preset-aura="${idx}">
              <strong>✨ ${esc(pa.name)}</strong>
              <span>3-turn timed aura compiled with Ability Studio V2 engine.</span>
            </button>`,
            )
            .join("")}</div>
        </div>
        <div>
          <div class="ms-phase-label" style="margin-bottom:8px">Import Any Held Item's Battle Rules as a Timed Aura (${heldItems.length} shown)</div>
          <div class="ms-palette-grid">${
            heldItems
              .map(
                it =>
                  `<button type="button" class="ms-palette-card" data-ms-import-item-aura="${esc(it.id)}">
              <strong>🎒 ${esc(it.name)} Aura</strong>
              <span>${esc(it.blueprint?.description || `${it.blueprint.composition.length} battle rule(s)`)}</span>
            </button>`,
              )
              .join("") || `<div class="ms-empty-pipe">No held items match "${esc(q)}".</div>`
          }</div>
        </div>`;
    }

    // Tab 4: Battle-Safe Item Studio Effects
    const safeSet = new Set(state.vocab?.battleSafeItemEffects || []);
    const allItemEffs = [
      ...(state.itemVocab?.consumableEffects || []),
      ...(state.itemVocab?.passiveEffects || []),
    ].filter(
      e =>
        safeSet.has(e.id) && (!q || `${e.label} ${e.summary || e.description || ""} ${e.id}`.toLowerCase().includes(q)),
    );
    return `<div style="font-size:12px;color:rgba(244,241,230,0.66)">Battle-safe Item Studio effects allowed on moves (permanent save/voucher mutators are excluded to protect run balance).</div>
      <div class="ms-palette-grid">${
        allItemEffs
          .map(
            e =>
              `<button type="button" class="ms-palette-card" data-ms-add-item-eff="${esc(e.id)}">
          <div style="display:flex;justify-content:space-between;gap:6px">
            <strong>${esc(formatItemEffectLabel(e, null) || e.id)}</strong>
            <span class="ms-chip is-gold">${e.id.startsWith("passive.") ? "Passive" : "Consumable"}</span>
          </div>
          <span>${esc(e.summary || e.description || e.id)}</span>
        </button>`,
          )
          .join("") || `<div class="ms-empty-pipe">No battle-safe item effects match "${esc(q)}".</div>`
      }</div>`;
  }

  function renderModal() {
    if (!state.paletteOpen) {
      return "";
    }
    const speciesTitle = (() => {
      const ctx = state.speciesPickCtx;
      const bp = activeMove();
      if (ctx?.target === "sim") {
        return ctx.side === "attacker" ? "Pick Attacker Pokémon" : "Pick Defender Pokémon";
      }
      const kindLabel =
        ctx?.kind === "levelUp" ? "Level-Up Learnset" : ctx?.kind === "eggMoves" ? "Egg Move" : "TM Compatible";
      return `Pick Pokémon — ${kindLabel}${bp?.name ? ` (${esc(bp.name)})` : ""}`;
    })();
    const title =
      state.palettePickMode === "species"
        ? speciesTitle
        : state.palettePickMode === "anim"
          ? "Pick Battle Animation (All 1,109 Moves)"
          : state.palettePickMode === "ability-cond"
            ? "Pick Ability Studio IF Condition (143)"
            : state.palettePickMode === "ability-effect"
              ? "Pick Ability Studio DO Effect (128)"
              : "Add Effect to Move Pipeline";
    const tabs = state.palettePickMode
      ? ""
      : `<div class="ms-modal-tabs">
      <button type="button" class="ms-mtab${state.paletteTab === "move" ? " is-active" : ""}" data-ms-ptab="move">🟢 Move Effects (${state.vocab?.blocks?.length || 0})</button>
      <button type="button" class="ms-mtab${state.paletteTab === "borrow" ? " is-active" : ""}" data-ms-ptab="borrow">🔵 Borrow from Any Move (1,109)</button>
      <button type="button" class="ms-mtab${state.paletteTab === "ability" ? " is-active" : ""}" data-ms-ptab="ability">🟣 Ability Studio &amp; Auras</button>
      <button type="button" class="ms-mtab${state.paletteTab === "item" ? " is-active" : ""}" data-ms-ptab="item">🟡 Item Studio (${state.vocab?.battleSafeItemEffects?.length || 0})</button>
    </div>`;
    return `<div class="ms-modal-backdrop" data-ms-modal-backdrop="1">
      <div class="ms-modal">
        <div class="ms-modal-head">
          <h3>${title}</h3>
          <button type="button" class="ms-btn is-sm is-ghost" data-ms-close-modal>${state.palettePickMode === "species" && state.speciesPickCtx?.target === "dist" ? "✓ Done" : "✕ Close"}</button>
        </div>
        ${tabs}
        <div class="ms-modal-search">
          <input type="search" class="ms-input ms-search-input" data-ms-pquery value="${esc(state.paletteQuery)}" placeholder="Search…" autofocus />
        </div>
        <div class="ms-modal-body" data-ms-pbody>${renderPaletteBody()}</div>
      </div>
    </div>`;
  }

  function rerender() {
    if (!state.rootEl) {
      return;
    }
    const bp = activeMove();
    if (state.view === "workbench" && bp) {
      state.rootEl.innerHTML = renderWorkbench(bp) + renderModal();
      startVfxLoop();
    } else {
      state.view = "gallery";
      state.rootEl.innerHTML = renderGallery();
    }
  }

  function rerenderPaletteOnly() {
    const body = state.rootEl?.querySelector("[data-ms-pbody]");
    if (body) {
      body.innerHTML = renderPaletteBody();
    }
  }

  function rerenderExplorerOnly() {
    rerender();
    const inp = state.rootEl?.querySelector("[data-ms-exp-q]");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  }

  // ---- Event Handlers (Delegated by editor/app.js) ----
  function handleClick(e) {
    const t = e.target;
    if (!t || !state.rootEl) {
      return false;
    }

    if (t.dataset?.msModalBackdrop) {
      state.paletteOpen = false;
      state.palettePickMode = null;
      state.speciesPickCtx = null;
      rerender();
      return true;
    }

    const btn = t.closest("button, [data-ms-open]");
    if (!btn) {
      return false;
    }
    const bp = activeMove();

    if (btn.dataset.msNew !== undefined) {
      createBlankMove();
      return true;
    }
    if (btn.dataset.msArchetype) {
      createFromArchetype(btn.dataset.msArchetype);
      return true;
    }
    if (btn.dataset.msOpen) {
      state.activeSlug = btn.dataset.msOpen;
      state.view = "workbench";
      state.openPopover = null;
      rerender();
      return true;
    }
    if (btn.dataset.msClone) {
      cloneOrPatchExistingMove(btn.dataset.msClone, "custom");
      return true;
    }
    if (btn.dataset.msPatch) {
      cloneOrPatchExistingMove(btn.dataset.msPatch, "override");
      return true;
    }
    // AI Move Builder controls (work in both Gallery and Workbench!)
    if (btn.dataset.msAiPreset !== undefined) {
      const pool = btn.dataset.msAiPresetCtx === "edit" ? AI_FOLLOWUP_PROMPTS : AI_WACKY_PROMPTS;
      const preset = pool[Number(btn.dataset.msAiPreset)];
      if (preset) {
        state.aiPrompt = preset.prompt;
        state.aiError = "";
        rerender();
        const inp = state.rootEl?.querySelector("[data-ms-ai-input]");
        if (inp) {
          inp.focus();
        }
      }
      return true;
    }
    if (btn.dataset.msAiClearChat !== undefined) {
      const cur = activeMove();
      const key = cur ? cur.slug : "__gallery__";
      state.aiThreads[key] = [];
      state.aiError = "";
      rerender();
      return true;
    }
    if (btn.dataset.msAiRevert !== undefined) {
      const cur = activeMove();
      if (cur) {
        const thread = getMoveAiThread(cur.slug);
        const idx = Number(btn.dataset.msAiRevert);
        const msg = thread[idx];
        if (msg?.snapshotBefore) {
          state.current[cur.slug] = clone(msg.snapshotBefore);
          thread.splice(Math.max(0, idx - 1));
          state.vfxPlaying = true;
          state.vfxFrameIdx = 0;
          notifyDirty();
          rerender();
        }
      }
      return true;
    }
    if (btn.dataset.msAiRun) {
      runAiMoveBuilder(btn.dataset.msAiRun);
      return true;
    }
    if (btn.dataset.msAiCancel !== undefined) {
      state.aiAbort?.abort?.();
      return true;
    }
    if (btn.dataset.msAiClear !== undefined) {
      state.aiError = "";
      rerender();
      return true;
    }

    if (btn.dataset.msBack !== undefined) {
      state.view = "gallery";
      state.openPopover = null;
      rerender();
      return true;
    }
    if (!bp) {
      return false;
    }

    if (btn.dataset.msCloseModal !== undefined) {
      state.paletteOpen = false;
      state.palettePickMode = null;
      state.speciesPickCtx = null;
      rerender();
      return true;
    }
    if (btn.dataset.msClosePop !== undefined) {
      state.openPopover = null;
      rerender();
      return true;
    }
    if (btn.dataset.msPop) {
      state.openPopover = state.openPopover === btn.dataset.msPop ? null : btn.dataset.msPop;
      rerender();
      return true;
    }
    if (btn.dataset.msDup !== undefined) {
      const copy = clone(bp);
      copy.mode = "custom";
      copy.id = nextCustomId();
      copy.slug = uniqueSlug(`${bp.slug}_copy`);
      copy.name = `${bp.name} Copy`;
      state.current[copy.slug] = copy;
      state.activeSlug = copy.slug;
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msDelete !== undefined) {
      delete state.current[bp.slug];
      state.activeSlug = null;
      state.view = "gallery";
      notifyDirty();
      rerender();
      return true;
    }

    // Popover quick actions
    if (btn.dataset.msSetType) {
      bp.type = btn.dataset.msSetType;
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msSetCat) {
      bp.category = btn.dataset.msSetCat;
      if (bp.category === "STATUS") {
        bp.power = -1;
        if (bp.moveClass === "AttackMove") {
          bp.moveClass = "StatusMove";
        }
      } else if (bp.power < 0) {
        bp.power = 80;
        if (bp.moveClass === "StatusMove" || bp.moveClass === "SelfStatusMove") {
          bp.moveClass = "AttackMove";
        }
      }
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msSetTarget) {
      bp.target = btn.dataset.msSetTarget;
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msToggleFlag) {
      const f = btn.dataset.msToggleFlag;
      bp.flags = bp.flags || [];
      const i = bp.flags.indexOf(f);
      if (i >= 0) {
        bp.flags.splice(i, 1);
      } else {
        bp.flags.push(f);
      }
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msPickAnim !== undefined) {
      state.paletteOpen = true;
      state.palettePickMode = "anim";
      state.paletteQuery = "";
      rerender();
      return true;
    }
    if (btn.dataset.msChooseAnim) {
      if (state.vfxTarget === "charge" && bp.moveClass.startsWith("Charging")) {
        bp.chargeAnimSourceMoveId = Number(btn.dataset.msChooseAnim);
      } else {
        bp.animSourceMoveId = Number(btn.dataset.msChooseAnim);
      }
      state.vfxFrameIdx = 0;
      state.vfxPlaying = true;
      state.paletteOpen = false;
      state.palettePickMode = null;
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msQuickAnim) {
      if (state.vfxTarget === "charge" && bp.moveClass.startsWith("Charging")) {
        bp.chargeAnimSourceMoveId = Number(btn.dataset.msQuickAnim);
      } else {
        bp.animSourceMoveId = Number(btn.dataset.msQuickAnim);
      }
      state.vfxFrameIdx = 0;
      state.vfxPlaying = true;
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msVfxSlot) {
      state.vfxTarget = btn.dataset.msVfxSlot;
      state.vfxFrameIdx = 0;
      rerender();
      return true;
    }
    if (btn.dataset.msVfxToggle !== undefined) {
      state.vfxPlaying = !state.vfxPlaying;
      state.vfxLastTs = 0;
      rerender();
      return true;
    }
    if (btn.dataset.msVfxReplay !== undefined) {
      state.vfxFrameIdx = 0;
      state.vfxPlaying = true;
      state.vfxLastTs = 0;
      return true;
    }
    if (btn.dataset.msVfxPreset) {
      const pr = VFX_RECOLOR_PRESETS.find(x => x.id === btn.dataset.msVfxPreset);
      if (pr) {
        const key = state.vfxTarget === "charge" ? "chargeAnimRecolor" : "animRecolor";
        if (pr.spec === null) {
          bp[key] = undefined;
        } else if (pr.spec === "MATCH_TYPE") {
          bp[key] = { saturate: 1.4, brightness: 1.08, tint: typeColor(bp.type), tintStrength: 0.72 };
        } else {
          bp[key] = clone(pr.spec);
        }
        state.vfxPlaying = true;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (btn.dataset.msRcClearTint !== undefined) {
      setActiveRecolor(bp, rc => {
        rc.tint = undefined;
        rc.tintStrength = undefined;
      });
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msDelArule) {
      const [ai, ri] = btn.dataset.msDelArule.split(":").map(Number);
      bp.auras?.[ai]?.rules?.splice(ri, 1);
      notifyDirty();
      rerender();
      return true;
    }

    // Learnset Distribution via built-in searchable Species Picker modal
    if (btn.dataset.msAddDist) {
      state.speciesPickCtx = { target: "dist", kind: btn.dataset.msAddDist };
      state.paletteOpen = true;
      state.palettePickMode = "species";
      state.paletteQuery = "";
      rerender();
      state.rootEl?.querySelector("[data-ms-pquery]")?.focus();
      return true;
    }
    if (btn.dataset.msChooseSpecies) {
      const sid = Number(btn.dataset.msChooseSpecies);
      const ctx = state.speciesPickCtx;
      if (Number.isInteger(sid) && ctx) {
        if (ctx.target === "dist") {
          const kind = ctx.kind;
          bp.learnsetAssignments = bp.learnsetAssignments || { levelUp: [], eggMoves: [], tmCompatible: [] };
          if (kind === "levelUp") {
            bp.learnsetAssignments.levelUp = bp.learnsetAssignments.levelUp || [];
            const idx = bp.learnsetAssignments.levelUp.findIndex(r => Number(r.speciesId) === sid);
            if (idx >= 0) {
              bp.learnsetAssignments.levelUp.splice(idx, 1);
            } else {
              bp.learnsetAssignments.levelUp.push({ speciesId: sid, level: 30 });
            }
          } else {
            bp.learnsetAssignments[kind] = bp.learnsetAssignments[kind] || [];
            const idx = bp.learnsetAssignments[kind].indexOf(sid);
            if (idx >= 0) {
              bp.learnsetAssignments[kind].splice(idx, 1);
            } else {
              bp.learnsetAssignments[kind].push(sid);
            }
          }
          notifyDirty();
          // Keep modal open for rapid multi-species assignment; update badge & popover behind it
          rerender();
          const inp = state.rootEl?.querySelector("[data-ms-pquery]");
          if (inp) {
            inp.focus();
            inp.setSelectionRange(inp.value.length, inp.value.length);
          }
        } else if (ctx.target === "sim") {
          if (ctx.side === "attacker") {
            state.sim.attackerId = sid;
          } else {
            state.sim.defenderId = sid;
          }
          state.paletteOpen = false;
          state.palettePickMode = null;
          state.speciesPickCtx = null;
          rerender();
        }
      }
      return true;
    }
    if (btn.dataset.msDelLu !== undefined) {
      bp.learnsetAssignments?.levelUp?.splice(Number(btn.dataset.msDelLu), 1);
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msDelEgg !== undefined) {
      bp.learnsetAssignments?.eggMoves?.splice(Number(btn.dataset.msDelEgg), 1);
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msDelTm !== undefined) {
      bp.learnsetAssignments?.tmCompatible?.splice(Number(btn.dataset.msDelTm), 1);
      notifyDirty();
      rerender();
      return true;
    }

    // Try It Simulator species pickers
    if (btn.dataset.msSimPick) {
      state.speciesPickCtx = { target: "sim", side: btn.dataset.msSimPick };
      state.paletteOpen = true;
      state.palettePickMode = "species";
      state.paletteQuery = "";
      rerender();
      state.rootEl?.querySelector("[data-ms-pquery]")?.focus();
      return true;
    }

    // Open 4-tab Visual Effect Palette
    if (btn.dataset.msOpenPalette) {
      state.paletteOpen = true;
      state.palettePickMode = null;
      state.paletteTab = btn.dataset.msOpenPalette;
      state.paletteQuery = "";
      state.paletteCategory = "";
      rerender();
      return true;
    }
    if (btn.dataset.msPtab) {
      state.paletteTab = btn.dataset.msPtab;
      state.paletteCategory = "";
      rerender();
      return true;
    }
    if (btn.dataset.msPcat !== undefined) {
      state.paletteCategory = btn.dataset.msPcat;
      rerenderPaletteOnly();
      return true;
    }

    // Add Native Move Block
    if (btn.dataset.msAddBlock) {
      const def = getBlockDef(btn.dataset.msAddBlock);
      if (def) {
        const params = {};
        for (const p of def.params || []) {
          params[p.key] = clone(p.defaultValue);
        }
        bp.nativeBlocks = bp.nativeBlocks || [];
        bp.nativeBlocks.push({ block: def.id, params });
        state.paletteOpen = false;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (btn.dataset.msDelBlock !== undefined) {
      bp.nativeBlocks.splice(Number(btn.dataset.msDelBlock), 1);
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msBparamMulti) {
      const [bi, key, val] = btn.dataset.msBparamMulti.split(":");
      const ref = bp.nativeBlocks?.[Number(bi)];
      if (ref) {
        ref.params = ref.params || {};
        const arr = Array.isArray(ref.params[key]) ? [...ref.params[key]] : [];
        const i = arr.indexOf(val);
        if (i >= 0 && arr.length > 1) {
          arr.splice(i, 1);
        } else if (i < 0) {
          arr.push(val);
        }
        ref.params[key] = arr;
        notifyDirty();
        rerender();
      }
      return true;
    }

    // Add / Remove Borrowed Donor Attr
    if (btn.dataset.msAddBorrow) {
      const [mid, aidx, isCh] = btn.dataset.msAddBorrow.split(":");
      const donor = state.movesById.get(Number(mid));
      const raw = donor?.rawAttrs?.find(a => a.index === Number(aidx) && Boolean(a.isCharge) === (isCh === "1"));
      // If it maps cleanly to a Tier-1 block, give the user the editable block; otherwise attach Tier-2 borrow!
      const mapped = raw?.mappedBlock ? donor.blocks?.find(b => b.block === raw.mappedBlock) : null;
      if (mapped) {
        bp.nativeBlocks = bp.nativeBlocks || [];
        bp.nativeBlocks.push(clone(mapped));
      } else {
        bp.borrowedAttrs = bp.borrowedAttrs || [];
        bp.borrowedAttrs.push({
          sourceMoveId: Number(mid),
          attrIndex: Number(aidx),
          isCharge: isCh === "1",
          label: `${donor?.name || `Move #${mid}`}: ${raw?.label || `Attr #${aidx}`}`,
        });
      }
      state.paletteOpen = false;
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msDelBorrow !== undefined) {
      bp.borrowedAttrs.splice(Number(btn.dataset.msDelBorrow), 1);
      notifyDirty();
      rerender();
      return true;
    }

    // Ability Studio Hooks
    if (btn.dataset.msAddHook) {
      const moment = btn.dataset.msAddHook;
      bp.abilityHooks = bp.abilityHooks || [];
      bp.abilityHooks.push({
        moment,
        if: [],
        chance: 100,
        ...(moment === "move.calc-power" ? { powerMultiplier: 1.5, powerAdd: 0 } : {}),
        ...(moment === "move.calc-type" ? { overrideType: "USER_PRIMARY" } : {}),
        ...(moment === "move.calc-accuracy" ? { overrideAccuracy: -1 } : {}),
        ...(moment === "move.calc-priority" ? { priorityDelta: 1 } : {}),
        ...(moment.startsWith("move.calc-") ? {} : { do: [] }),
      });
      state.paletteOpen = false;
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msDelHook !== undefined) {
      bp.abilityHooks.splice(Number(btn.dataset.msDelHook), 1);
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msAddHcond !== undefined) {
      state.paletteOpen = true;
      state.palettePickMode = "ability-cond";
      state.paletteTargetHookIdx = Number(btn.dataset.msAddHcond);
      state.paletteQuery = "";
      rerender();
      return true;
    }
    if (btn.dataset.msChooseHcond) {
      const h = bp.abilityHooks?.[state.paletteTargetHookIdx];
      if (h) {
        h.if = h.if || [];
        const cDef = findAbDef(btn.dataset.msChooseHcond, "cond");
        const cParams = {};
        for (const p of cDef?.params || []) {
          const pk = p.id || p.key;
          if (p.default !== undefined) {
            cParams[pk] = clone(p.default);
          } else if (p.defaultValue !== undefined) {
            cParams[pk] = clone(p.defaultValue);
          }
        }
        h.if.push({ block: btn.dataset.msChooseHcond, params: cParams });
        state.paletteOpen = false;
        state.palettePickMode = null;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (btn.dataset.msDelHcond) {
      const [hi, ci] = btn.dataset.msDelHcond.split(":").map(Number);
      bp.abilityHooks?.[hi]?.if?.splice(ci, 1);
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msAddHdo !== undefined) {
      state.paletteOpen = true;
      state.palettePickMode = "ability-effect";
      state.paletteTargetHookIdx = Number(btn.dataset.msAddHdo);
      state.paletteQuery = "";
      rerender();
      return true;
    }
    if (btn.dataset.msChooseHdo) {
      const h = bp.abilityHooks?.[state.paletteTargetHookIdx];
      if (h) {
        h.do = h.do || [];
        const dDef = findAbDef(btn.dataset.msChooseHdo, "eff");
        const dParams = {};
        for (const p of dDef?.params || []) {
          const pk = p.id || p.key;
          if (p.default !== undefined) {
            dParams[pk] = clone(p.default);
          } else if (p.defaultValue !== undefined) {
            dParams[pk] = clone(p.defaultValue);
          }
        }
        h.do.push({ block: btn.dataset.msChooseHdo, params: dParams });
        state.paletteOpen = false;
        state.palettePickMode = null;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (btn.dataset.msDelHdo) {
      const [hi, di] = btn.dataset.msDelHdo.split(":").map(Number);
      bp.abilityHooks?.[hi]?.do?.splice(di, 1);
      notifyDirty();
      rerender();
      return true;
    }

    // Timed Auras (Presets & Held-Item Imports)
    if (btn.dataset.msAddPresetAura !== undefined) {
      const presets = [
        {
          name: "Solar Fire Aura",
          rules: [
            {
              key: "r1",
              when: { block: "calc.move-power" },
              if: [{ block: "move.type", params: { type: "FIRE" } }],
              do: [{ block: "effect.multiply-power", params: { multiplier: 1.5 } }],
              chance: 100,
            },
          ],
        },
        {
          name: "Iron Bastion",
          rules: [
            {
              key: "r1",
              when: { block: "calc.damage-taken" },
              do: [{ block: "effect.multiply-damage-taken", params: { multiplier: 0.75 } }],
              chance: 100,
            },
          ],
        },
        {
          name: "Overdrive Stance",
          rules: [
            {
              key: "r1",
              when: { block: "calc.move-power" },
              do: [{ block: "effect.multiply-power", params: { multiplier: 1.3 } }],
              chance: 100,
            },
          ],
        },
        {
          name: "Vampiric Veil",
          rules: [
            {
              key: "r1",
              when: { block: "event.end-of-turn" },
              do: [{ block: "effect.heal-percent", params: { target: "holder", percent: 12 } }],
              chance: 100,
            },
          ],
        },
      ];
      const p = presets[Number(btn.dataset.msAddPresetAura)];
      if (p) {
        bp.auras = bp.auras || [];
        bp.auras.push({
          id: slugify(p.name) + "_" + Date.now().toString(36),
          name: p.name,
          target: "user",
          duration: "3-turns",
          trigger: "on-hit",
          chance: 100,
          sourceLabel: "Ability Studio Preset",
          rules: clone(p.rules),
        });
        state.paletteOpen = false;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (btn.dataset.msImportItemAura) {
      const it = (state.itemCatalog || []).find(x => x.id === btn.dataset.msImportItemAura);
      if (it?.blueprint?.composition?.length > 0) {
        bp.auras = bp.auras || [];
        bp.auras.push({
          id: `${slugify(it.name)}_aura_${Date.now().toString(36)}`,
          name: `${it.name} Aura`,
          target: "user",
          duration: "3-turns",
          trigger: "on-hit",
          chance: 100,
          sourceLabel: `Item Studio · ${it.name}`,
          rules: clone(it.blueprint.composition),
        });
        state.paletteOpen = false;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (btn.dataset.msDelAura !== undefined) {
      bp.auras.splice(Number(btn.dataset.msDelAura), 1);
      notifyDirty();
      rerender();
      return true;
    }

    // Item Studio Effects
    if (btn.dataset.msAddItemEff) {
      const blockId = btn.dataset.msAddItemEff;
      const effDef = [...(state.itemVocab?.consumableEffects || []), ...(state.itemVocab?.passiveEffects || [])].find(
        x => x.id === blockId,
      );
      const params = {};
      for (const p of effDef?.params || []) {
        params[p.id || p.key] = p.default === undefined ? p.defaultValue : p.default;
      }
      bp.itemEffects = bp.itemEffects || [];
      bp.itemEffects.push({ trigger: "on-hit", target: "user", chance: 100, effect: { block: blockId, params } });
      state.paletteOpen = false;
      notifyDirty();
      rerender();
      return true;
    }
    if (btn.dataset.msDelItem !== undefined) {
      bp.itemEffects.splice(Number(btn.dataset.msDelItem), 1);
      notifyDirty();
      rerender();
      return true;
    }

    return false;
  }

  function handleInput(e) {
    const el = e.target;
    if (!el || !state.rootEl) {
      return false;
    }

    // Modal search — guard against blur/change race destroying clicked card!
    if (el.dataset.msPquery !== undefined) {
      if (e.type !== "input" || state.paletteQuery === el.value) {
        return true;
      }
      state.paletteQuery = el.value;
      rerenderPaletteOnly();
      return true;
    }

    // Explorer search & filters
    if (el.dataset.msExpQ !== undefined) {
      if (e.type !== "input" || state.explorerQuery === el.value) {
        return true;
      }
      state.explorerQuery = el.value;
      rerenderExplorerOnly();
      return true;
    }
    if (el.dataset.msExpType !== undefined) {
      state.explorerType = el.value;
      rerender();
      return true;
    }
    if (el.dataset.msExpCat !== undefined) {
      state.explorerCategory = el.value;
      rerender();
      return true;
    }
    if (el.dataset.msExpFlag !== undefined) {
      state.explorerFlag = el.value;
      rerender();
      return true;
    }
    if (el.dataset.msExpEff !== undefined) {
      state.explorerOnlyEffects = el.checked;
      rerender();
      return true;
    }

    // AI Move Builder prompt typing (works in Gallery and Workbench)
    if (el.dataset.msAiInput !== undefined) {
      state.aiPrompt = el.value;
      return true;
    }

    const bp = activeMove();
    if (!bp) {
      return false;
    }

    // Smooth 60fps live VFX Recolor sliders & controls (NO DOM teardown while dragging!)
    if (el.dataset.msRcRange) {
      const k = el.dataset.msRcRange;
      const num = Number(el.value);
      if (Number.isFinite(num)) {
        setActiveRecolor(bp, rc => {
          if (k === "tintStrength") {
            if (num <= 0.01) {
              rc.tint = undefined;
              rc.tintStrength = undefined;
            } else {
              rc.tint = rc.tint || typeColor(bp.type);
              rc.tintStrength = num;
            }
          } else {
            rc[k] = num;
          }
        });
        const out = state.rootEl.querySelector(`[data-ms-rc-out="${k}"]`);
        if (out) {
          out.textContent =
            k === "hue" || k === "angleOffset"
              ? `${Math.round(num)}°`
              : k === "opacity"
                ? `${Math.round(num * 100)}%`
                : k === "tintStrength"
                  ? num <= 0.01
                    ? "Off"
                    : `${Math.round(num * 100)}%`
                  : `${num.toFixed(2)}×`;
        }
        notifyDirty();
      }
      return true;
    }
    if (el.dataset.msRcColor !== undefined) {
      setActiveRecolor(bp, rc => {
        rc.tint = el.value;
        if (rc.tintStrength === undefined || rc.tintStrength <= 0) {
          rc.tintStrength = 0.65;
        }
      });
      notifyDirty();
      if (e.type === "change") {
        rerender();
      }
      return true;
    }
    if (el.dataset.msRcFlag) {
      const fk = el.dataset.msRcFlag;
      setActiveRecolor(bp, rc => {
        rc[fk] = el.checked;
      });
      notifyDirty();
      rerender();
      return true;
    }

    // Inline Ability Hook & Aura sub-block parameter editors
    const mutateAbParam = (specStr, val, doRerender) => {
      const parts = specStr.split(":");
      const kind = parts[0];
      let targetRef = null;
      let pKey = "";
      if (kind === "hc") {
        targetRef = bp.abilityHooks?.[Number(parts[1])]?.if?.[Number(parts[2])];
        pKey = parts[3];
      } else if (kind === "hd") {
        targetRef = bp.abilityHooks?.[Number(parts[1])]?.do?.[Number(parts[2])];
        pKey = parts[3];
      } else if (kind === "ac") {
        targetRef = bp.auras?.[Number(parts[1])]?.rules?.[Number(parts[2])]?.if?.[Number(parts[3])];
        pKey = parts[4];
      } else if (kind === "ad") {
        targetRef = bp.auras?.[Number(parts[1])]?.rules?.[Number(parts[2])]?.do?.[Number(parts[3])];
        pKey = parts[4];
      }
      if (targetRef && pKey) {
        targetRef.params = targetRef.params || {};
        targetRef.params[pKey] = val;
        notifyDirty();
        if (doRerender) {
          rerender();
        }
      }
    };
    if (el.dataset.msAbparamBool) {
      mutateAbParam(el.dataset.msAbparamBool, el.checked, true);
      return true;
    }
    if (el.dataset.msAbparam) {
      mutateAbParam(el.dataset.msAbparam, el.value, el.tagName === "SELECT");
      return true;
    }
    if (el.dataset.msAbparamNum) {
      const num = Number(el.value);
      if (!Number.isNaN(num)) {
        mutateAbParam(el.dataset.msAbparamNum, num, e.type === "change");
      }
      return true;
    }

    // 60fps live typing without re-rendering DOM & losing cursor focus
    if (el.dataset.msLiveName !== undefined) {
      bp.name = el.value;
      const prev = state.rootEl.querySelector("[data-ms-prev-name]");
      if (prev) {
        prev.textContent = bp.name || "Untitled Move";
      }
      notifyDirty();
      return true;
    }
    if (el.dataset.msLiveDesc !== undefined) {
      bp.description = el.value;
      notifyDirty();
      return true;
    }
    if (el.dataset.msField) {
      bp[el.dataset.msField] = el.value;
      notifyDirty();
      if (el.tagName === "SELECT") {
        rerender();
      }
      return true;
    }
    if (el.dataset.msNum) {
      const n = Number(el.value);
      if (!Number.isNaN(n)) {
        bp[el.dataset.msNum] = Math.trunc(n);
        notifyDirty();
        if (e.type === "change") {
          rerender();
        }
      }
      return true;
    }

    // Native block params
    if (el.dataset.msBparamBool) {
      const [bi, key] = el.dataset.msBparamBool.split(":");
      const ref = bp.nativeBlocks?.[Number(bi)];
      if (ref) {
        ref.params = ref.params || {};
        ref.params[key] = el.checked;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (el.dataset.msBparam) {
      const [bi, key] = el.dataset.msBparam.split(":");
      const ref = bp.nativeBlocks?.[Number(bi)];
      if (ref) {
        ref.params = ref.params || {};
        ref.params[key] = el.value;
        notifyDirty();
        if (el.tagName === "SELECT") {
          rerender();
        }
      }
      return true;
    }
    if (el.dataset.msBparamNum) {
      const [bi, key] = el.dataset.msBparamNum.split(":");
      const ref = bp.nativeBlocks?.[Number(bi)];
      if (ref && !Number.isNaN(Number(el.value))) {
        ref.params = ref.params || {};
        ref.params[key] = Number(el.value);
        notifyDirty();
        if (e.type === "change") {
          rerender();
        }
      }
      return true;
    }

    // Ability hook fields
    if (el.dataset.msHstr) {
      const [hi, key] = el.dataset.msHstr.split(":");
      const h = bp.abilityHooks?.[Number(hi)];
      if (h) {
        h[key] = el.value;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (el.dataset.msHnum) {
      const [hi, key] = el.dataset.msHnum.split(":");
      const h = bp.abilityHooks?.[Number(hi)];
      if (h && !Number.isNaN(Number(el.value))) {
        h[key] = Number(el.value);
        notifyDirty();
        if (e.type === "change") {
          rerender();
        }
      }
      return true;
    }

    // Aura fields
    if (el.dataset.msAstr) {
      const [ai, key] = el.dataset.msAstr.split(":");
      const a = bp.auras?.[Number(ai)];
      if (a) {
        a[key] = el.value;
        notifyDirty();
        if (el.tagName === "SELECT") {
          rerender();
        }
      }
      return true;
    }
    if (el.dataset.msAnum) {
      const [ai, key] = el.dataset.msAnum.split(":");
      const a = bp.auras?.[Number(ai)];
      if (a && !Number.isNaN(Number(el.value))) {
        a[key] = Number(el.value);
        notifyDirty();
      }
      return true;
    }

    // Item effect fields
    if (el.dataset.msIstr) {
      const [ii, key] = el.dataset.msIstr.split(":");
      const ie = bp.itemEffects?.[Number(ii)];
      if (ie) {
        ie[key] = el.value;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (el.dataset.msInum) {
      const [ii, key] = el.dataset.msInum.split(":");
      const ie = bp.itemEffects?.[Number(ii)];
      if (ie && !Number.isNaN(Number(el.value))) {
        ie[key] = Number(el.value);
        notifyDirty();
      }
      return true;
    }
    if (el.dataset.msIparamBool) {
      const [ii, key] = el.dataset.msIparamBool.split(":");
      const ie = bp.itemEffects?.[Number(ii)];
      if (ie) {
        ie.effect.params = ie.effect.params || {};
        ie.effect.params[key] = el.checked;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (el.dataset.msIparam) {
      const [ii, key] = el.dataset.msIparam.split(":");
      const ie = bp.itemEffects?.[Number(ii)];
      if (ie) {
        ie.effect.params = ie.effect.params || {};
        ie.effect.params[key] = el.value;
        notifyDirty();
        rerender();
      }
      return true;
    }
    if (el.dataset.msIparamNum) {
      const [ii, key] = el.dataset.msIparamNum.split(":");
      const ie = bp.itemEffects?.[Number(ii)];
      if (ie && !Number.isNaN(Number(el.value))) {
        ie.effect.params = ie.effect.params || {};
        ie.effect.params[key] = Number(el.value);
        notifyDirty();
        if (e.type === "change") {
          rerender();
        }
      }
      return true;
    }

    // Level-Up Distribution inline learn level (1..100)
    if (el.dataset.msLuLvl !== undefined) {
      const idx = Number(el.dataset.msLuLvl);
      const row = bp.learnsetAssignments?.levelUp?.[idx];
      const num = Math.round(Number(el.value));
      if (row && Number.isFinite(num)) {
        row.level = Math.max(1, Math.min(100, num));
        notifyDirty();
      }
      return true;
    }

    // Simulator controls
    if (el.dataset.msSimCrit !== undefined) {
      state.sim.isCrit = el.checked;
      rerender();
      return true;
    }
    if (el.dataset.msSimSel) {
      const k = el.dataset.msSimSel;
      state.sim[k] = k.endsWith("Pct") ? Number(el.value) : el.value;
      rerender();
      return true;
    }

    return false;
  }

  // ---- Public Studio Interface (matches erEncounterStudio & erItemStudio) ----
  window.erMoveStudio = {
    init(opts) {
      state.vocab = opts.moveVocab || null;
      state.mechanics = opts.moveMechanics || null;
      state.movesById = new Map((state.mechanics?.moves || []).map(m => [m.id, m]));
      state.species = opts.species || [];
      state.speciesById = new Map(state.species.map(s => [s.id, s]));
      state.abilityVocab = opts.abilityVocab || null;
      state.itemVocab = opts.itemVocab || null;
      state.itemCatalog = opts.itemCatalog?.items || [];
      state.retiredId = Number(opts.retiredId) || 0;
      state.baseline = clone(opts.liveCustomMoves || {});
      state.current = clone(opts.liveCustomMoves || {});
      state.aiEndpoint = opts.aiEndpoint || "";
      state.onDirtyChange = opts.onDirtyChange || null;
      state.initialized = true;
    },

    renderContent(root) {
      state.rootEl = root;
      if (root && !root.__msKeydownBound) {
        root.__msKeydownBound = true;
        root.addEventListener("keydown", ev => {
          if (ev.key === "Enter" && ev.target?.dataset?.msAiInput !== undefined && !state.aiBusy) {
            ev.preventDefault();
            runAiMoveBuilder("auto");
          }
        });
      }
      rerender();
    },

    handleClick,
    handleInput,

    dirtyCount() {
      let n = 0;
      const keys = new Set([...Object.keys(state.baseline), ...Object.keys(state.current)]);
      for (const k of keys) {
        if (JSON.stringify(state.baseline[k] ?? null) !== JSON.stringify(state.current[k] ?? null)) {
          n++;
        }
      }
      return n;
    },

    buildDelta() {
      const delta = {};
      const errors = [];
      const keys = new Set([...Object.keys(state.baseline), ...Object.keys(state.current)]);
      for (const k of keys) {
        const cur = state.current[k];
        const base = state.baseline[k];
        if (JSON.stringify(cur ?? null) === JSON.stringify(base ?? null)) {
          continue;
        }
        if (cur) {
          const sanitized = sanitizeMoveBlueprint(cur);
          state.current[k] = sanitized;
          const check = lintMove(sanitized);
          if (check.errors.length > 0) {
            errors.push(`${sanitized.name || k}: ${check.errors[0]}`);
          }
          delta[k] = clone(sanitized);
        } else {
          delta[k] = null;
        }
      }
      return { delta, errors };
    },

    markSaved() {
      for (const key of Object.keys(state.current)) {
        if (state.current[key] === null || state.current[key] === undefined) {
          delete state.current[key];
        }
      }
      // Ids dropped by this save stay retired for the rest of the session.
      state.retiredId = Math.max(state.retiredId, highestCustomId(state.baseline));
      state.baseline = clone(state.current);
      notifyDirty();
    },

    openMove(slug) {
      if (!slug || !state.current[slug]) {
        return false;
      }
      state.activeSlug = slug;
      state.view = "workbench";
      state.openPopover = null;
      rerender();
      return true;
    },

    applyExternalEntry(slug, val) {
      if (!slug) {
        return;
      }
      if (val === null || val === undefined) {
        state.retiredId = Math.max(state.retiredId, highestCustomId(state.baseline));
        delete state.current[slug];
        delete state.baseline[slug];
        if (state.activeSlug === slug) {
          state.activeSlug = null;
          state.view = "gallery";
        }
      } else {
        state.current[slug] = clone(val);
        state.baseline[slug] = clone(val);
      }
      notifyDirty();
      rerender();
    },

    getAllMovesForPickers() {
      return Object.values(state.current);
    },

    applyDelta(delta, baselineDelta) {
      const remappedIds = {};
      if (!delta || typeof delta !== "object") {
        return { remappedIds };
      }
      const usedIds = new Map();
      for (const [k, bp] of Object.entries(state.current)) {
        if (bp && Number.isInteger(bp.id)) {
          usedIds.set(bp.id, k);
        }
      }
      for (const [slug, val] of Object.entries(delta)) {
        if (val === null || val === undefined) {
          if (state.current[slug] && Number.isInteger(state.current[slug].id)) {
            usedIds.delete(state.current[slug].id);
          }
          delete state.current[slug];
          if (state.activeSlug === slug) {
            state.activeSlug = null;
            state.view = "gallery";
          }
          continue;
        }
        const copy = clone(val);
        let targetSlug = slug;
        if (copy.mode === "custom") {
          const existing = state.current[slug];
          const isNewMove =
            baselineDelta && typeof baselineDelta === "object"
              ? !Object.hasOwn(baselineDelta, slug) || baselineDelta[slug] == null
              : false;
          const existingName = String(existing?.name || "")
            .trim()
            .toLowerCase();
          const incomingName = String(copy.name || "")
            .trim()
            .toLowerCase();
          const sameName = Boolean(existingName && incomingName && existingName === incomingName);
          // Only re-allocate a new id/slug when an existing move with a DIFFERENT name already owns
          // this slot (true collision between two distinct new moves). Same-slug edits to the same
          // move update in place even if an older suggestion had a missing/null baseline.
          const sameSlugCollision =
            Boolean(existing)
            && !sameName
            && (isNewMove || (!baselineDelta && /^custom_move_\d+$/.test(slug) && existing.mode === "custom"));
          const idOwner = Number.isInteger(copy.id) ? usedIds.get(copy.id) : undefined;
          const idCollision = Boolean(idOwner && idOwner !== slug);
          if (sameSlugCollision || idCollision) {
            const oldId = copy.id;
            const newId = nextCustomId();
            copy.id = newId;
            if (/^custom_move_\d+$/.test(slug) || state.current[slug]) {
              targetSlug = uniqueSlug(`custom_move_${newId}`);
            }
            copy.slug = targetSlug;
            if (Number.isInteger(oldId) && oldId !== newId) {
              remappedIds[oldId] = newId;
            }
          }
        }
        if (state.current[targetSlug] && Number.isInteger(state.current[targetSlug].id)) {
          usedIds.delete(state.current[targetSlug].id);
        }
        state.current[targetSlug] = copy;
        if (Number.isInteger(copy.id)) {
          usedIds.set(copy.id, targetSlug);
        }
      }
      notifyDirty();
      rerender();
      return { remappedIds };
    },

    getCatalog() {
      return state.current;
    },
    getBaselineMap() {
      return clone(state.baseline);
    },
  };
})();
