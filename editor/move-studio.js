/*
 * Move Studio v1 — Relic Forge Workbench + 1,109-Move Deconstructed Explorer
 * Unifies Native Move Blocks, Borrowed Donor MoveAttrs, Ability Studio Rules & Timed Auras,
 * and Battle-Safe Item Studio Effects in a single intuitive visual editor.
 *
 * Exposes `window.erMoveStudio`.
 */
(() => {
  const RAW_ASSETS = "https://raw.githubusercontent.com/Heraklines/er-assets/main";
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
    abilityMechanics: [],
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
    palettePickMode: null, // null | "ability-cond" | "ability-effect" | "anim"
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

  function nextCustomId() {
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
    if (!bp.name || !bp.name.trim()) {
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
      const srcMove = state.movesById.get(bp.animSourceMoveId || 33);
      return `<div class="ms-popover">
        <div class="ms-popover-head"><h3>Battle Visual Animation (Borrow Any Built-In Move VFX)</h3>${closeBtn}</div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <div class="ms-chip is-emerald" style="font-size:13px;padding:6px 12px">Current VFX: ${esc(srcMove ? `${srcMove.name} (#${srcMove.id})` : `Move #${bp.animSourceMoveId || 33}`)}</div>
          <button type="button" class="ms-btn is-primary is-sm" data-ms-pick-anim>🔍 Search All 1,109 Move Animations</button>
        </div>
        ${
          bp.moveClass.startsWith("Charging")
            ? `<div class="ms-field" style="margin-top:8px">
          <label>Two-Turn Charge Message (use {USER})</label>
          <input type="text" class="ms-input" data-ms-field="chargeText" value="${esc(bp.chargeText || "")}" placeholder="{USER} drew in radiant power!" />
        </div>`
            : ""
        }
      </div>`;
    }

    if (state.openPopover === "learnsets") {
      const la = bp.learnsetAssignments || { levelUp: [], eggMoves: [], tmCompatible: [] };
      const luChips = (la.levelUp || [])
        .map((row, idx) => {
          const sp = state.speciesById.get(row.speciesId);
          return `<span class="ms-chip is-emerald">${esc(sp?.name || `#${row.speciesId}`)} Lv.${row.level} <button type="button" data-ms-del-lu="${idx}" style="background:none;border:none;color:inherit;cursor:pointer;font-weight:900">×</button></span>`;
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
          .map(
            (c, ci) =>
              `<span class="ms-chip is-violet">IF ${esc(c.block)} <button type="button" data-ms-del-hcond="${idx}:${ci}" style="background:none;border:none;color:inherit;cursor:pointer;font-weight:900">×</button></span>`,
          )
          .join("");
        const doChips = (h.do || [])
          .map(
            (d, di) =>
              `<span class="ms-chip is-emerald">DO ${esc(d.block)} <button type="button" data-ms-del-hdo="${idx}:${di}" style="background:none;border:none;color:inherit;cursor:pointer;font-weight:900">×</button></span>`,
          )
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
          .map(
            r =>
              `<span class="ms-chip is-gold">${esc(r.when?.block || "rule")} → ${(r.do || []).map(d => d.block).join(", ")}</span>`,
          )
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
        <div style="display:flex;flex-wrap:wrap;gap:5px">${ruleSummary}</div>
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
          <span>${esc(animMove?.name || `#${bp.animSourceMoveId || 33}`)}</span>
        </button>
        <button type="button" class="ms-pill${state.openPopover === "learnsets" ? " is-open" : ""}" data-ms-pop="learnsets">
          <span class="ms-pill-k">Learnsets</span>
          <span>${distCount} assigned</span>
        </button>
      </div>

      ${renderPopover(bp)}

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
    const title =
      state.palettePickMode === "anim"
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
          <button type="button" class="ms-btn is-sm is-ghost" data-ms-close-modal>✕ Close</button>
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
      bp.animSourceMoveId = Number(btn.dataset.msChooseAnim);
      state.paletteOpen = false;
      state.palettePickMode = null;
      notifyDirty();
      rerender();
      return true;
    }

    // Learnset Distribution via visual Species Picker
    if (btn.dataset.msAddDist) {
      const kind = btn.dataset.msAddDist;
      const openSpecies = window.erEncounterPickers?.openSpeciesPicker;
      if (typeof openSpecies === "function") {
        openSpecies({
          species: state.species,
          title: `Pick Pokémon to Learn ${bp.name}`,
          onPick: sp => {
            bp.learnsetAssignments = bp.learnsetAssignments || { levelUp: [], eggMoves: [], tmCompatible: [] };
            if (kind === "levelUp") {
              bp.learnsetAssignments.levelUp = bp.learnsetAssignments.levelUp || [];
              bp.learnsetAssignments.levelUp.push({ speciesId: sp.id, level: 30 });
            } else {
              bp.learnsetAssignments[kind] = bp.learnsetAssignments[kind] || [];
              if (!bp.learnsetAssignments[kind].includes(sp.id)) {
                bp.learnsetAssignments[kind].push(sp.id);
              }
            }
            notifyDirty();
            rerender();
          },
        });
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
      const side = btn.dataset.msSimPick;
      const openSpecies = window.erEncounterPickers?.openSpeciesPicker;
      if (typeof openSpecies === "function") {
        openSpecies({
          species: state.species,
          title: side === "attacker" ? "Pick Attacker Pokémon" : "Pick Defender Pokémon",
          onPick: sp => {
            if (side === "attacker") {
              state.sim.attackerId = sp.id;
            } else {
              state.sim.defenderId = sp.id;
            }
            rerender();
          },
        });
      }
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
        h.if.push({ block: btn.dataset.msChooseHcond, params: {} });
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
        h.do.push({ block: btn.dataset.msChooseHdo, params: {} });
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

    const bp = activeMove();
    if (!bp) {
      return false;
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
        rerender();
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
      state.abilityMechanics = opts.abilityMechanics || [];
      state.itemVocab = opts.itemVocab || null;
      state.itemCatalog = opts.itemCatalog?.items || [];
      state.baseline = clone(opts.liveCustomMoves || {});
      state.current = clone(opts.liveCustomMoves || {});
      state.onDirtyChange = opts.onDirtyChange || null;
      state.initialized = true;
    },

    renderContent(root) {
      state.rootEl = root;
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
          const check = lintMove(cur);
          if (check.errors.length > 0) {
            errors.push(`${cur.name || k}: ${check.errors[0]}`);
          }
          delta[k] = clone(cur);
        } else {
          delta[k] = null;
        }
      }
      return { delta, errors };
    },

    markSaved() {
      state.baseline = clone(state.current);
      notifyDirty();
    },

    getAllMovesForPickers() {
      return Object.values(state.current);
    },
  };
})();
