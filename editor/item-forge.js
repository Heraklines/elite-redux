/*
 * Elite Redux — Item Studio "Relic Forge" rule editor (window.erItemForge).
 *
 * A native rule canvas for item compositions (CompositionRuleV2[]) and item effect lists (ItemEffectRef[]):
 * - Mad-Libs rule cards: every rule reads as an English sentence and every setting is a pill inside it.
 * - Param popovers appended to document.body (presets, slider, auto-focused input, stat/type/status chips).
 * - Phase Timeline Strip (filter + drop target), AND/OR/NOT condition rails, chance badge, rule tools.
 * - Rule Details inspector, Effects palette and From Item / Ability donor library.
 *
 * Plain string rendering + event delegation, like item-studio.js. Everything the forge knows comes from the
 * generated data files (vocabulary.json, item-vocabulary.json, item-catalog.json, gates.json); validation,
 * slot fit and default settings reuse window.erCompositionBuilder so the editor and the game agree.
 */
(() => {
  // ---- constants ------------------------------------------------------------------------------

  const STATIONS = [
    { id: "enter", name: "Enter", long: "Entering battle", color: "#fbbf24" },
    { id: "start", name: "Turn Start", long: "Turn start & move choice", color: "#f59e0b" },
    { id: "use", name: "Move", long: "Using a move", color: "#f87171" },
    { id: "calc", name: "Calculation", long: "While the game calculates", color: "#38bdf8" },
    { id: "land", name: "Hit", long: "When hits land", color: "#fb7185" },
    { id: "ko", name: "Faint", long: "Knock-outs & fainting", color: "#c084fc" },
    { id: "end", name: "Turn End", long: "End of turn", color: "#34d399" },
    { id: "leave", name: "Leave", long: "Switching & leaving", color: "#94a3b8" },
    { id: "any", name: "Always", long: "Anytime", color: "#2dd4bf" },
  ];
  const STATION_BY_ID = new Map(STATIONS.map(station => [station.id, station]));

  // Preferred triggers when the forge has to pick one for an effect (first fitting wins).
  const PREFERRED_WHENS = [
    "calc.stat-value",
    "calc.move-power",
    "calc.damage-dealt",
    "calc.damage-taken",
    "calc.accuracy",
    "calc.priority",
    "cancel.move-selection",
    "event.on-entry",
    "event.after-my-hit",
    "event.after-hit",
    "event.end-of-turn",
    "event.switch-out",
    "event.faint",
    "event.on-ko",
    "event.before-i-use-move",
  ];

  const STAT_INFO = {
    HP: ["HP", "#fb7185"],
    ATK: ["Attack", "#f59e0b"],
    DEF: ["Defense", "#38bdf8"],
    SPATK: ["Sp. Atk", "#a78bfa"],
    SPDEF: ["Sp. Def", "#2dd4bf"],
    SPD: ["Speed", "#34d399"],
    ACC: ["Accuracy", "#cbd5e1"],
    EVA: ["Evasion", "#94a3b8"],
  };
  const STAT_LIST_NAMES = ["Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed", "Accuracy", "Evasion"];
  const TYPE_LIST = [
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
  const STATUS_INFO = {
    BURN: ["Burn", "#f97316"],
    PARALYSIS: ["Paralysis", "#facc15"],
    POISON: ["Poison", "#c084fc"],
    TOXIC: ["Bad poison", "#a855f7"],
    SLEEP: ["Sleep", "#94a3b8"],
    FREEZE: ["Freeze", "#67e8f9"],
    ANY: ["Any status", "#e2b857"],
    NONE: ["No status", "#64748b"],
  };
  const STATUS_LIST_NAMES = ["Burn", "Paralysis", "Poison", "Toxic", "Sleep", "Freeze"];
  const BATTLE_EFFECT_NAMES = [
    "Bleed",
    "Frostbite",
    "Fear",
    "Flinch",
    "Confusion",
    "Infatuation",
    "Taunt",
    "Encore",
    "Torment",
    "Disable",
    "Leech Seed",
    "Curse",
    "Drowsy",
    "Trapped",
    "Perish Song",
    "Enrage",
    "Drenched",
    "Despair",
    "Quashed",
    "Breached",
    "Embedded",
    "Confected",
    "Decay Poison",
    "Parasitic Spores",
  ];
  const FIELD_EFFECT_NAMES = [
    "Stealth Rock",
    "Spikes",
    "Toxic Spikes",
    "Sticky Web",
    "Reflect",
    "Light Screen",
    "Aurora Veil",
    "Tailwind",
    "Safeguard",
    "Mist",
    "Trick Room",
    "Inverse Room",
    "Magic Room",
    "Wonder Room",
    "Gravity",
    "Smokescreen",
    "Hot Coals",
    "Foamy Web",
    "Creeping Thorns",
  ];
  const CMP_WORDS = { lt: "below", lte: "at most", eq: "exactly", gte: "at least", gt: "above" };
  const GROUP_INFO = {
    all: { chip: "All of", joiner: "and", tag: "AND" },
    any: { chip: "Any of", joiner: "or", tag: "OR" },
    not: { chip: "Not", joiner: "not", tag: "NOT" },
  };
  const MODIFIES_WORDS = {
    statValue: "a stat",
    power: "move power",
    damage: "damage",
    accuracy: "accuracy",
    priority: "move priority",
    cancelled: "whether something is blocked",
    hitCount: "how many times a move hits",
    critStage: "the critical-hit stage",
    critMultiplier: "critical-hit damage",
    isCritical: "whether a hit is critical",
    rollMultiplier: "the damage roll",
    stab: "the same-type bonus",
    typeMultiplier: "the type matchup",
    moveType: "the move's type",
    moveCategory: "the move's category",
    effectChance: "a move's effect chance",
    numStages: "how far stats move",
    duration: "how long a status lasts",
    burnDamage: "burn damage",
    effectValue: "a berry's healing",
    hpRatioRequired: "when a berry is eaten",
    weight: "weight",
    chance: "a chance roll",
    trapped: "whether a foe can escape",
    bypass: "the turn order",
    bypassed: "whether screens are bypassed",
    reflected: "whether a move is bounced back",
    ignored: "whether stat stages count",
    blockCrit: "whether critical hits can land",
  };
  const MULT_PRESETS = [0.5, 0.75, 1.1, 1.2, 1.3, 1.5, 2];
  const PCT_PRESETS = [5, 10, 20, 25, 33, 50, 75, 100];
  const CHANCE_PRESETS = [10, 20, 25, 30, 50, 100];
  const GROUP_ICON = {
    "stats-damage": "skill-sword",
    "move-type": "skill-bolt",
    "charges-shields": "skill-shield",
    "status-cc": "skill-status",
    "healing-hp": "skill-heal",
    "field-hazards": "skill-water",
    "items-switching": "skill-wind",
    "special-rules": "skill-stat",
  };
  const KEY_PATTERN = /^[a-z0-9-]{2,48}$/;
  const FLASH_MS = 760;
  const PULSE_MS = 200;
  const DONOR_FILTERS = [
    ["all", "All"],
    ["item", "Items"],
    ["custom", "My items"],
    ["ability", "Abilities"],
  ];

  // ---- small helpers --------------------------------------------------------------------------

  const esc = value =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const clone = value => JSON.parse(JSON.stringify(value));
  const isObject = value => typeof value === "object" && value !== null && !Array.isArray(value);
  const isConst = value => typeof value === "string" && /^[A-Z][A-Z0-9_]+$/.test(value);
  const pretty = value =>
    String(value)
      .replace(/[_-]+/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, c => c.toUpperCase());
  const upperFirst = text => (text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text);
  const lowerFirst = text =>
    text.length > 1 && !/^(I\b|Gravity\b|Trick Room\b|[A-Z]{2}|[A-Z][a-z]*\.)/.test(text)
      ? text[0].toLowerCase() + text.slice(1)
      : text;
  const slug = text =>
    String(text || "rule")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36) || "rule";
  /** Item wording: an item has a holder, not an ability owner; Pokémon keeps its accent. */
  const fixWords = text =>
    String(text ?? "")
      .replace(/\bThe ability owner\b/g, "The holder")
      .replace(/\bthe ability owner\b/gi, "the holder")
      .replace(/\bability owner\b/gi, "holder")
      .replace(/\bPokemon\b/g, "Pokémon");
  const stripParen = text =>
    String(text || "")
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .trim();
  const roundNum = value => Math.round(value * 1000) / 1000;
  const numText = value => (Number.isFinite(value) ? String(roundNum(value)) : "…");
  const multText = value => {
    if (!Number.isFinite(value)) {
      return "…";
    }
    const r = roundNum(value);
    return Number.isInteger(r * 10) ? r.toFixed(1) : String(r);
  };
  const tokensOf = query =>
    String(query || "")
      .toLowerCase()
      .split(/[^a-z0-9%.]+/)
      .filter(Boolean);
  const matchesQuery = (haystack, query) => {
    const tokens = tokensOf(query);
    return tokens.length === 0 || tokens.every(token => haystack.includes(token));
  };
  const typeColor = type =>
    type === "STELLAR" ? "#e2b857" : TYPE_LIST.includes(type) ? `var(--bf-t-${type.toLowerCase()})` : "#94a3b8";
  const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

  // ---- module-level glue (one active instance owns popovers and global listeners) ---------------

  let active = null;
  let globalsInstalled = false;

  function installGlobals() {
    if (globalsInstalled) {
      return;
    }
    globalsInstalled = true;
    document.addEventListener(
      "mousedown",
      event => {
        active?.onDocumentPointer(event);
      },
      true,
    );
    window.addEventListener("resize", () => active?.placePopover(), { passive: true });
    window.addEventListener("scroll", () => active?.placePopover(), { passive: true, capture: true });
    document.addEventListener("dragend", () => active?.clearDrag(), true);
  }

  // ---- the forge --------------------------------------------------------------------------------

  function create(options) {
    const opts = options || {};
    const cb = window.erCompositionBuilder;
    const vocab = isObject(opts.vocabulary) ? opts.vocabulary : null;
    const itemVocab = isObject(opts.itemVocabulary) ? opts.itemVocabulary : {};
    const catalogItems = Array.isArray(opts.catalog)
      ? opts.catalog
      : Array.isArray(opts.catalog?.items)
        ? opts.catalog.items
        : [];
    const abilityList = Array.isArray(opts.abilities) ? opts.abilities : [];
    const abilityNames = abilityList.map(ab => ab?.name).filter(Boolean);
    const speciesNames = (Array.isArray(opts.species) ? opts.species : []).map(sp => sp?.name).filter(Boolean);
    const moveNames = (Array.isArray(opts.moves) ? opts.moves : []).map(move => move?.name).filter(Boolean);
    const gateTable = isObject(opts.gates?.gates) ? opts.gates.gates : {};
    const customItems = () => {
      try {
        const list = typeof opts.customItems === "function" ? opts.customItems() : [];
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    };
    const spriteHtml = (item, scale) => {
      if (typeof opts.spriteHtml !== "function") {
        return "";
      }
      try {
        return opts.spriteHtml(item, scale) || "";
      } catch {
        return "";
      }
    };

    let model = null;
    const getModel = () => {
      if (model === null && cb && Array.isArray(vocab?.whens)) {
        model = cb.createModel(vocab, opts.blocks, opts.gates, { moveNames });
      }
      return model;
    };

    const state = {
      scopes: new Map(), // scope -> { list, domain }
      selection: null, // { scope, ruleIndex }
      stationFilter: new Map(), // scope -> station id
      pal: new Map(), // domain -> palette UI state
      expanded: new Set(), // fine-print rows unfolded: `${scope}~${index}~${part}~${path}`
      flash: new Map(), // rule key -> start time
      pulses: new Map(), // pill id -> start time
      whenQuery: "",
      triggerOpen: false,
      pop: null,
      drag: null,
      donorIndex: new Map(),
      pendingPopover: null,
      pendingScroll: null,
    };

    // ---- vocabulary lookups ----

    const whenDef = id => getModel()?.when(id);
    const condDef = id => getModel()?.condition(id);
    const effectDef = id => getModel()?.effect(id);
    const itemDefs = domain =>
      domain === "passive"
        ? Array.isArray(itemVocab.passiveEffects)
          ? itemVocab.passiveEffects
          : []
        : Array.isArray(itemVocab.consumableEffects)
          ? itemVocab.consumableEffects
          : [];
    const itemDef = (domain, id) => itemDefs(domain).find(def => def.id === id);
    const stationOf = when => (when?.station && STATION_BY_ID.has(when.station) ? when.station : "any");
    const composableWhens = () =>
      (vocab?.whens || []).filter(
        when => when.composable === true && when.kind !== "while-active" && when.baseClassOnly !== true,
      );
    const paletteVisible = def =>
      def.implemented === true
      && def.paletteHidden !== true
      && def.itemPaletteHidden !== true
      && def.kind !== "package";
    const effectTitle = def => {
      if (!def) {
        return "Unknown effect";
      }
      if (typeof def.title === "string" && def.title.length > 0) {
        return fixWords(def.title);
      }
      const stripped = fixWords(String(def.label || ""))
        .replace(/\{[A-Za-z0-9_]+\}('s\b)?/g, " ")
        .replace(/[%×()]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/(\s+(by|to|for|of|with|and|or|the|a|an|on|in|at|from|into|my|its))+$/i, "")
        .trim();
      return stripped.length > 0
        ? stripped.replace(/(^|\s)([a-z])/g, (_w, pre, c) => pre + c.toUpperCase())
        : pretty(String(def.id).split(".").slice(1).join(" ") || def.id);
    };
    const paletteGroups = () => (Array.isArray(vocab?.paletteGroups) ? vocab.paletteGroups : []);
    const groupLabel = id => paletteGroups().find(group => group.id === id)?.label;
    const defaultParams = def => (cb ? cb.defaultParams(def) : {});
    const valuesOf = (def, ref) => ({ ...defaultParams(def), ...(isObject(ref?.params) ? ref.params : {}) });
    const inferDomain = scope =>
      scope === "passive" ? "passive" : scope === "effects" || /^option:/.test(String(scope)) ? "consumable" : "rules";
    const domainOf = scope => state.scopes.get(scope)?.domain || inferDomain(scope);
    const listOf = scope => state.scopes.get(scope)?.list;

    function palState(domain) {
      if (!state.pal.has(domain)) {
        state.pal.set(domain, {
          tab: "effects",
          query: "",
          group: "all",
          donorQuery: "",
          donorFilter: "all",
          open: new Set(),
        });
      }
      return state.pal.get(domain);
    }

    // ---- value words ----

    function paramKind(param, owner) {
      const id = String(param?.id || "");
      const label = String(param?.label || "");
      if (param.control === "boolean") {
        return "boolean";
      }
      if (param.control === "select") {
        const options = param.options || [];
        if (options.includes("ATK") && options.includes("SPATK")) {
          return "stat";
        }
        if (options.includes("FIRE") && options.includes("WATER")) {
          return "type";
        }
        if (options.includes("BURN") || options.includes("PARALYSIS")) {
          return "status";
        }
        return "select";
      }
      if (param.control === "number" || param.control === "slider") {
        if (id === "ratio") {
          return "ratio";
        }
        if (/multiplier$/i.test(id) || id === "mult" || /^multiplier/i.test(label)) {
          return "multiplier";
        }
        if (
          /^(pct|minPct|maxPct|percent|percentPerStack|percentPerCharge|maxPercent|chance)$/.test(id)
          || /%|percent/i.test(label)
        ) {
          return "percent";
        }
        if (/charge/i.test(id) || (/charge/i.test(label) && /^(n|amount|count|cost)$/.test(id))) {
          return "charges";
        }
        if (/charge/i.test(String(owner?.id || "")) && /^(n|amount|count)$/.test(id)) {
          return "charges";
        }
        return "number";
      }
      if (id === "moveId") {
        return "move";
      }
      if (id === "ability") {
        return "ability";
      }
      if (id === "species") {
        return "species";
      }
      if (
        id === "hazard"
        || (id === "tag"
          && (owner?.id === "field.arena-tag" || owner?.id === "effect.arena-tag" || /field effect/i.test(label)))
      ) {
        return "field-effect";
      }
      if (
        id === "tag"
        && (/battle effect/i.test(label)
          || /^tag\./.test(String(owner?.id || ""))
          || owner?.id === "effect.apply-tag"
          || owner?.id === "effect.remove-tag")
      ) {
        return "battle-effect";
      }
      if (listOptions(param, owner).length > 0) {
        return "list";
      }
      return "text";
    }

    function selectOptionsFor(paramId) {
      for (const def of [...(vocab?.conditions || []), ...(vocab?.effects || [])]) {
        const found = (def.params || []).find(param => param.id === paramId && param.control === "select");
        if (found) {
          return (found.options || [])
            .filter(option => option !== "NONE" && option !== "ANY")
            .map(option => found.optionLabels?.[option] ?? pretty(option));
        }
      }
      return [];
    }

    /** Names offered as chips for comma-separated text settings (stats, types, statuses, "Any of: …"). */
    function listOptions(param, owner) {
      const id = String(param?.id || "");
      const label = String(param?.label || "");
      if (param.control !== "text") {
        return [];
      }
      if (id === "stats") {
        const highest =
          /highest/i.test(label) || /highest/i.test(String(param.default || "")) || /highest/i.test(owner?.label || "");
        return highest ? [...STAT_LIST_NAMES, "Highest Stat"] : STAT_LIST_NAMES;
      }
      if (/types$/i.test(id)) {
        return TYPE_LIST.map(type => pretty(type));
      }
      if (id === "statuses") {
        return STATUS_LIST_NAMES;
      }
      if (id === "weathers") {
        return selectOptionsFor("weather");
      }
      if (id === "terrains") {
        return selectOptionsFor("terrain");
      }
      if (id === "tags") {
        return BATTLE_EFFECT_NAMES;
      }
      const anyOf = /Any of:\s*(.+)$/i.exec(label);
      if (anyOf) {
        return anyOf[1]
          .split(",")
          .map(part => part.trim())
          .filter(Boolean);
      }
      return [];
    }

    function optionText(param, value, inSentence) {
      const kind = paramKind(param);
      let text;
      if (value === "holder" && param.id !== "side") {
        text = "the holder";
      } else if (param.optionLabels?.[value] !== undefined) {
        text = param.optionLabels[value];
      } else if (kind === "stat" && STAT_INFO[value]) {
        text = STAT_INFO[value][0];
      } else if (kind === "status" && STATUS_INFO[value]) {
        text = STATUS_INFO[value][0];
      } else if (CMP_WORDS[value] === undefined) {
        text = pretty(value);
      } else {
        text = CMP_WORDS[value];
      }
      text = fixWords(text);
      if (inSentence && !isConst(value)) {
        text = lowerFirst(text);
      } else if (!inSentence) {
        text = upperFirst(text);
      }
      return text;
    }

    function listText(value) {
      const parts = String(value ?? "")
        .split(",")
        .map(part => part.trim())
        .filter(Boolean)
        .map(part => (isConst(part) ? pretty(part) : part));
      return parts.length > 0 ? parts.join(", ") : "none";
    }

    /** The words a value reads as. `after` is the template text right after the token (avoids "35%%"). */
    function valueText(param, rawValue, owner, after = "", inSentence = true) {
      const value = rawValue === undefined ? param.default : rawValue;
      const kind = paramKind(param, owner);
      const next = String(after || "");
      switch (kind) {
        case "boolean":
          return value === true ? "yes" : "no";
        case "stat":
        case "type":
        case "status":
        case "select":
          return value === undefined || value === null || value === "" ? "…" : optionText(param, value, inSentence);
        case "multiplier":
          return /^\s*(×|x\b)/i.test(next) ? multText(Number(value)) : `${multText(Number(value))}×`;
        case "percent":
          return /^\s*%/.test(next) || /^\s*percent/i.test(next)
            ? numText(Number(value))
            : `${numText(Number(value))}%`;
        case "ratio":
          return /^\s*%/.test(next) ? String(Math.round(Number(value) * 100)) : `${Math.round(Number(value) * 100)}%`;
        case "charges": {
          const n = Number(value);
          if (/^\s*(charge|stack)/i.test(next)) {
            return numText(n);
          }
          return `${numText(n)} charge${n === 1 ? "" : "s"}`;
        }
        case "number":
          return numText(Number(value));
        case "list":
          return listText(value);
        case "move":
          return value ? (isConst(value) ? pretty(value) : String(value)) : "not set";
        default:
          return value === undefined || value === null || String(value).length === 0 ? "not set" : String(value);
      }
    }

    function pillColor(param, value, owner) {
      const kind = paramKind(param, owner);
      const v = value === undefined ? param.default : value;
      if (kind === "stat") {
        return STAT_INFO[v]?.[1] || "";
      }
      if (kind === "type") {
        return typeColor(v);
      }
      if (kind === "status") {
        return STATUS_INFO[v]?.[1] || "";
      }
      return "";
    }

    const possessive = word => (/s$/.test(word) ? `${word}'` : `${word}'s`);
    const singularize = (text, lastNumber) =>
      lastNumber === 1 || lastNumber === -1
        ? text.replace(/^(\s+)(stage|turn|time|hit|charge|wave|use|stack)s\b/, "$1$2")
        : text;

    /**
     * Turns a label template into text or html. `pill(param, word, value)` renders a token in html mode.
     * Returns { out, used } where `used` lists the param ids that appeared as tokens.
     */
    function renderTemplate(template, params, values, owner, mode, pill) {
      const tpl = fixWords(template || "");
      const re = /\{([A-Za-z0-9_]+)\}('s\b)?/g;
      const used = new Set();
      let out = "";
      let last = 0;
      let lastNumber = null;
      let match = re.exec(tpl);
      while (match !== null) {
        const text = singularize(tpl.slice(last, match.index), lastNumber);
        out += mode === "html" ? esc(text) : text;
        const param = (params || []).find(p => p.id === match[1]);
        last = re.lastIndex;
        if (param === undefined) {
          out += "…";
          lastNumber = null;
        } else {
          used.add(param.id);
          const value = values[param.id] === undefined ? param.default : values[param.id];
          let word = valueText(param, value, owner, tpl.slice(last));
          if (match[2]) {
            word = possessive(word);
          }
          out += mode === "html" ? pill(param, word, value) : word;
          lastNumber = typeof value === "number" ? value : null;
        }
        match = re.exec(tpl);
      }
      const tail = singularize(tpl.slice(last), lastNumber);
      out += mode === "html" ? esc(tail) : tail;
      return { out, used };
    }

    // ---- plain-text sentences ----

    function condText(node, top = true) {
      if (!isObject(node)) {
        return "…";
      }
      if (cb?.isGroup(node)) {
        const kind = cb.groupKind(node);
        const parts = cb.childrenOf(node).map(child => condText(child, false));
        if (kind === "not") {
          return parts.length === 0 ? "not …" : `not (${parts[0]})`;
        }
        if (parts.length === 0) {
          return "…";
        }
        const joined = parts.join(` ${GROUP_INFO[kind].joiner} `);
        return top || parts.length === 1 ? joined : `(${joined})`;
      }
      const def = condDef(node.block);
      if (!def) {
        return "a condition this editor does not know yet";
      }
      return lowerFirst(renderTemplate(def.label, def.params, valuesOf(def, node), def, "text").out);
    }

    function effectText(ref) {
      const def = effectDef(ref?.block);
      if (!def) {
        return "an effect this editor does not know yet";
      }
      return renderTemplate(def.label, def.params, valuesOf(def, ref), def, "text").out;
    }

    function whenText(ref) {
      const def = whenDef(ref?.block);
      return def ? fixWords(def.label) : "An unknown trigger";
    }

    function ruleText(rule) {
      const ifs = Array.isArray(rule?.if) ? rule.if : [];
      const dos = Array.isArray(rule?.do) ? rule.do : [];
      const ifPart = ifs.length > 0 ? `, if ${ifs.map(node => condText(node, false)).join(" and ")}` : "";
      const doPart = dos.length > 0 ? dos.map(ref => lowerFirst(effectText(ref))).join(", then ") : "do nothing yet";
      const chance = Number.isInteger(rule?.chance) && rule.chance < 100 ? ` (${rule.chance}% chance)` : "";
      return `${whenText(rule?.when)}${ifPart}: ${doPart}${chance}.`;
    }

    function refText(ref, domain) {
      const def = itemDef(domain, ref?.block);
      if (!def) {
        return "An effect this editor does not know yet";
      }
      return upperFirst(renderTemplate(def.label, def.params, valuesOf(def, ref), def, "text").out);
    }

    function sentence(ruleOrRef, domain) {
      if (!isObject(ruleOrRef)) {
        return "";
      }
      if (domain === "consumable" || domain === "passive") {
        return refText(ruleOrRef, domain);
      }
      if (ruleOrRef.when) {
        return ruleText(ruleOrRef);
      }
      if (typeof ruleOrRef.block === "string") {
        if (ruleOrRef.block.startsWith("passive.")) {
          return refText(ruleOrRef, "passive");
        }
        if (ruleOrRef.block.startsWith("item.")) {
          return refText(ruleOrRef, "consumable");
        }
        return upperFirst(effectText(ruleOrRef));
      }
      return "";
    }

    // ---- validation ----

    function nameForId(id) {
      const effect = effectDef(id);
      if (effect) {
        return effectTitle(effect);
      }
      const cond = condDef(id);
      if (cond) {
        return upperFirst(renderTemplate(cond.label, cond.params, defaultParams(cond), cond, "text").out);
      }
      const when = whenDef(id);
      if (when) {
        return fixWords(when.label);
      }
      const item = itemDef("consumable", id) || itemDef("passive", id);
      if (item) {
        return upperFirst(renderTemplate(item.label, item.params, defaultParams(item), item, "text").out);
      }
      return pretty(String(id).split(".").slice(1).join(" ") || id);
    }

    function friendly(message) {
      const text = String(message);
      const effectsLimit = /\.do must list between 1 and (\d+) effects/.exec(text);
      if (effectsLimit) {
        return `Add an effect with “+ Then do…” (up to ${effectsLimit[1]} per rule).`;
      }
      if (/\.chance must be 100 for/.test(text)) {
        return "Chance must stay at 100% while the game is calculating; use a “something happens” trigger for random rolls.";
      }
      if (/\.chance must be a whole number/.test(text)) {
        return "Chance must be a whole number from 1 to 100.";
      }
      if (/\.key must use/.test(text) || /duplicate key/.test(text)) {
        return "This rule shares its internal name with another rule; duplicate it and delete the original to repair it.";
      }
      if (/groups need between 1 and (\d+) conditions/.test(text)) {
        return "A condition group is empty: add a condition to it or remove the group.";
      }
      if (/\.not must be an object/.test(text)) {
        return "A NOT group needs the condition that must not be true.";
      }
      if (/mixes group operators/.test(text)) {
        return "A condition group mixes AND, OR and NOT; split it into separate groups.";
      }
      if (/nests groups more than/.test(text)) {
        return "Condition groups are nested too deeply; flatten them.";
      }
      if (/there is no trigger called/.test(text)) {
        return "This trigger no longer exists; pick another one.";
      }
      if (/\.if must be a list of at most (\d+)/.test(text)) {
        return "This rule has too many conditions.";
      }
      if (/must contain at most (\d+) rules/.test(text)) {
        return "This item has too many rules.";
      }
      let rest = text.replace(/^composition\[\d+\](?:\.[A-Za-z]+(?:\[\d+\])?|\[\d+\])*:?\s*/, "");
      rest = rest.replace(/changes (\w+), but (.+?) lets you change (\w+)/, (_whole, a, when, b) => {
        return `changes ${MODIFIES_WORDS[a] || pretty(a).toLowerCase()}, but ${when} changes ${MODIFIES_WORDS[b] || pretty(b).toLowerCase()}`;
      });
      rest = rest.replace(
        /"?\b((?:effect|hp|move|field|status|tag|stage|time|item|side|party|mon|rng|battle|run|hazard|charge|escape|calc|cancel|event|passive|weather|terrain|ability|type|stat)\.[a-z0-9.-]+[a-z0-9])\b"?/g,
        (_whole, id) => `“${nameForId(id)}”`,
      );
      rest = fixWords(rest.replace(/"([^"]+)"/g, "“$1”"));
      return upperFirst(rest.trim()).replace(/([^.!?])$/, "$1.");
    }

    function ruleProblems(list) {
      const m = getModel();
      if (!m || !Array.isArray(list)) {
        return [];
      }
      const out = [];
      const seen = new Set();
      for (const message of m.validate(list)) {
        const at = /^composition\[(\d+)\]/.exec(message);
        const ruleIndex = at ? Number(at[1]) : -1;
        const text = friendly(message);
        const dedupe = `${ruleIndex}|${text}`;
        if (!seen.has(dedupe)) {
          seen.add(dedupe);
          out.push({ ruleIndex, message: text });
        }
      }
      return out;
    }

    function refProblems(list, domain) {
      const out = [];
      if (!Array.isArray(list) || !cb) {
        return out;
      }
      list.forEach((ref, index) => {
        const def = itemDef(domain, ref?.block);
        if (!def) {
          out.push({ ruleIndex: index, message: "This effect is not available for this kind of item; replace it." });
          return;
        }
        const title = upperFirst(renderTemplate(def.label, def.params, defaultParams(def), def, "text").out);
        for (const message of cb.validateParamValues(title, def.params || [], ref.params)) {
          out.push({ ruleIndex: index, message: fixWords(message) });
        }
      });
      return out;
    }

    function problems(scope) {
      const entry = state.scopes.get(scope);
      if (!entry) {
        return [];
      }
      return entry.domain === "rules" ? ruleProblems(entry.list) : refProblems(entry.list, entry.domain);
    }

    // ---- target resolution ----

    /** A target names one settings owner: a rule's when/condition/effect, its chance, or an item effect ref. */
    function readTarget(el) {
      const host = el.closest("[data-forge-scope]");
      const scope = el.dataset.forgeScope ?? host?.dataset.forgeScope ?? "";
      const ruleRaw = el.dataset.forgeRule ?? el.closest("[data-forge-rule]")?.dataset.forgeRule;
      return {
        scope,
        rule: ruleRaw === undefined || ruleRaw === "" ? -1 : Number(ruleRaw),
        part: el.dataset.forgePart || "",
        path: el.dataset.forgePath ?? "",
        param: el.dataset.forgeParam || "",
      };
    }

    const targetAttrs = t =>
      `data-forge-scope="${esc(t.scope)}" data-forge-rule="${t.rule}" data-forge-part="${esc(t.part)}" data-forge-path="${esc(t.path)}"`;
    const pillId = (t, param) => `${t.scope}~${t.rule}~${t.part}~${t.path}~${param}`;

    function ownerOf(t) {
      const list = listOf(t.scope);
      if (!Array.isArray(list)) {
        return null;
      }
      if (t.part === "ref") {
        const ref = list[Number(t.path)];
        return ref ? { ref, def: itemDef(domainOf(t.scope), ref.block), rule: null } : null;
      }
      const rule = list[t.rule];
      if (!isObject(rule)) {
        return null;
      }
      if (t.part === "chance") {
        return { ref: rule, def: null, rule };
      }
      if (t.part === "if") {
        const node = cb.nodeAt(rule.if || [], cb.parsePath(t.path));
        return node ? { ref: node, def: condDef(node.block), rule } : null;
      }
      if (t.part === "do") {
        const ref = (rule.do || [])[Number(t.path)];
        return ref ? { ref, def: effectDef(ref.block), rule } : null;
      }
      return { ref: rule, def: null, rule };
    }

    const CHANCE_PARAM = {
      id: "chance",
      label: "Chance this rule runs (%)",
      control: "slider",
      min: 1,
      max: 100,
      step: 1,
      integer: true,
      default: 100,
    };

    function paramOf(t) {
      if (t.part === "chance") {
        return CHANCE_PARAM;
      }
      const owner = ownerOf(t);
      return owner?.def?.params?.find(param => param.id === t.param);
    }

    function currentValue(t) {
      const owner = ownerOf(t);
      if (!owner) {
        return;
      }
      if (t.part === "chance") {
        return Number.isInteger(owner.rule.chance) ? owner.rule.chance : 100;
      }
      const param = paramOf(t);
      const given = isObject(owner.ref.params) ? owner.ref.params[t.param] : undefined;
      return given === undefined ? param?.default : given;
    }

    function coerce(param, raw) {
      if (!param) {
        return null;
      }
      switch (param.control) {
        case "number":
        case "slider": {
          let value =
            typeof raw === "number"
              ? raw
              : Number(
                  String(raw)
                    .replace(",", ".")
                    .replace(/[×x%\s]/gi, ""),
                );
          if (!Number.isFinite(value)) {
            return null;
          }
          if (param.min !== undefined) {
            value = Math.max(param.min, value);
          }
          if (param.max !== undefined) {
            value = Math.min(param.max, value);
          }
          return param.integer === true ? Math.round(value) : roundNum(value);
        }
        case "boolean":
          return raw === true || raw === "true";
        case "select":
          return (param.options || []).includes(raw) ? raw : null;
        default:
          return String(raw ?? "").slice(0, 120);
      }
    }

    // ---- emitting changes (focus survives shell re-renders) ----

    function captureFocus() {
      const el = document.activeElement;
      const key = el?.dataset?.forgeFocus;
      if (!key) {
        return null;
      }
      let start = null;
      let end = null;
      try {
        start = el.selectionStart;
        end = el.selectionEnd;
      } catch {
        // number and range inputs have no selection
      }
      return { key, start, end };
    }

    function restoreFocus(saved) {
      if (!saved || document.activeElement?.dataset?.forgeFocus === saved.key) {
        return;
      }
      const next = document.querySelector(`[data-forge-focus="${CSS.escape(saved.key)}"]`);
      if (!next) {
        return;
      }
      next.focus({ preventScroll: true });
      if (saved.start !== null && typeof next.setSelectionRange === "function") {
        try {
          next.setSelectionRange(saved.start, saved.end);
        } catch {
          // not a text input
        }
      }
    }

    function afterRender() {
      if (state.pendingScroll) {
        const card = document.querySelector(`.ff-card[data-forge-key="${CSS.escape(state.pendingScroll)}"]`);
        if (card) {
          state.pendingScroll = null;
          card.scrollIntoView({
            block: "nearest",
            behavior: state.pendingPopover || reducedMotion() ? "auto" : "smooth",
          });
        }
      }
      if (state.pop) {
        placePopover();
      }
      if (state.pendingPopover) {
        const pending = state.pendingPopover;
        const anchor = document.querySelector(pending.anchorSel);
        if (anchor) {
          state.pendingPopover = null;
          openPopover(pending.spec, anchor);
        }
      }
    }

    function emit(scope, reason, keys) {
      const saved = captureFocus();
      opts.onChange?.({ scope, reason, keys: keys || [] });
      restoreFocus(saved);
      afterRender();
      requestAnimationFrame(afterRender);
    }

    function rerender() {
      const saved = captureFocus();
      opts.requestRender?.();
      restoreFocus(saved);
      afterRender();
      requestAnimationFrame(afterRender);
    }

    function setValue(t, value, pulse = true) {
      const owner = ownerOf(t);
      if (!owner) {
        return false;
      }
      if (t.part === "chance") {
        owner.rule.chance = value;
      } else {
        owner.ref.params = { ...(isObject(owner.ref.params) ? owner.ref.params : {}), [t.param]: value };
      }
      if (pulse) {
        state.pulses.set(pillId(t, t.part === "chance" ? "chance" : t.param), performance.now());
      }
      emit(t.scope, "param", owner.rule?.key ? [owner.rule.key] : []);
      return true;
    }

    // ---- default triggers ----

    function whenScore(when, def) {
      let score = PREFERRED_WHENS.indexOf(when.id);
      score = score === -1 ? 100 : score;
      const hint = `${def?.id || ""} ${def?.label || ""}`.toLowerCase();
      if (/taken|i take|incoming|against me/.test(hint) && /taken|incoming|after-hit|being-hit/.test(when.id)) {
        score -= 50;
      }
      return score;
    }

    function bestWhen(def, station) {
      const m = getModel();
      if (!m) {
        return null;
      }
      const pool = composableWhens().filter(
        when => (station ? stationOf(when) === station : true) && (!def || m.effectFit(def, when).ok),
      );
      if (pool.length === 0) {
        return null;
      }
      return pool
        .map((when, order) => ({ when, order, score: whenScore(when, def) }))
        .sort((a, b) => a.score - b.score || a.order - b.order)[0].when;
    }

    const stationCache = new Map();
    function effectStation(def) {
      if (!stationCache.has(def.id)) {
        const when = bestWhen(def, null);
        stationCache.set(def.id, when ? stationOf(when) : "");
      }
      return stationCache.get(def.id);
    }

    function validStations(def) {
      const m = getModel();
      const out = new Set();
      if (!m) {
        return out;
      }
      for (const when of composableWhens()) {
        if (!def || m.effectFit(def, when).ok) {
          out.add(stationOf(when));
        }
      }
      return out;
    }

    // ---- rule edits ----

    function uniqueKey(list, base) {
      const m = getModel();
      return m ? m.uniqueRuleKey(list, base) : `${slug(base)}-${list.length + 1}`;
    }

    function sanitizeRule(rule, list) {
      const key = typeof rule?.key === "string" && KEY_PATTERN.test(rule.key) ? rule.key : "rule";
      const out = {
        key: uniqueKey(list, key),
        when: { block: String(rule?.when?.block || "event.on-entry") },
        if: Array.isArray(rule?.if) ? clone(rule.if) : [],
        do: Array.isArray(rule?.do) ? clone(rule.do) : [],
        chance: Number.isInteger(rule?.chance) && rule.chance >= 1 && rule.chance <= 100 ? rule.chance : 100,
      };
      if (isObject(rule?.when?.params) && Object.keys(rule.when.params).length > 0) {
        out.when.params = clone(rule.when.params);
      }
      return out;
    }

    function flashKey(key) {
      state.flash.set(key, performance.now());
    }

    function insertRules(scope, rules, at, reason) {
      const list = listOf(scope);
      if (!Array.isArray(list) || rules.length === 0) {
        return [];
      }
      const added = [];
      let index = at === undefined ? list.length : at;
      for (const rule of rules) {
        const clean = sanitizeRule(rule, list);
        list.splice(index, 0, clean);
        added.push(clean.key);
        flashKey(clean.key);
        index++;
      }
      state.selection = { scope, ruleIndex: index - 1 };
      state.pendingScroll = added.at(-1);
      emit(scope, reason, added);
      return added;
    }

    function addRuleForEffect(scope, effectId, station) {
      const def = effectDef(effectId);
      if (!def) {
        return;
      }
      const when = bestWhen(def, station || state.stationFilter.get(scope) || null) || bestWhen(def, null);
      const list = listOf(scope);
      if (!when || !Array.isArray(list)) {
        return;
      }
      insertRules(
        scope,
        [
          {
            key: slug(effectTitle(def)),
            when: { block: when.id },
            if: [],
            do: [{ block: def.id, params: defaultParams(def) }],
            chance: 100,
          },
        ],
        undefined,
        "add-rule",
      );
    }

    function addBlankRule(scope) {
      const list = listOf(scope);
      if (!Array.isArray(list)) {
        return;
      }
      const station = state.stationFilter.get(scope) || null;
      const when = bestWhen(null, station) || bestWhen(null, null);
      if (!when) {
        return;
      }
      const [key] = insertRules(
        scope,
        [{ key: "rule", when: { block: when.id }, if: [], do: [], chance: 100 }],
        undefined,
        "add-rule",
      );
      const index = list.findIndex(rule => rule.key === key);
      if (index >= 0) {
        const t = { scope, rule: index, part: "do", path: "", param: "" };
        state.pendingPopover = {
          anchorSel: `[data-forge-act="open-picker"][data-forge-picker="effect"][data-forge-scope="${CSS.escape(scope)}"][data-forge-rule="${index}"]`,
          spec: { kind: "picker", picker: "effect", t },
        };
        afterRender();
      }
    }

    function appendEffect(scope, ruleIndex, effectId) {
      const list = listOf(scope);
      const rule = list?.[ruleIndex];
      const def = effectDef(effectId);
      if (!rule || !def) {
        return;
      }
      rule.do = Array.isArray(rule.do) ? rule.do : [];
      if (rule.do.length >= (cb?.LIMITS?.effectsPerRule ?? 8)) {
        return;
      }
      rule.do.push({ block: def.id, params: defaultParams(def) });
      state.selection = { scope, ruleIndex };
      emit(scope, "add-effect", [rule.key]);
    }

    function addCondition(t, condId) {
      const owner = ownerOf({ ...t, part: "rule" });
      const def = condDef(condId);
      if (!owner?.rule || !def) {
        return;
      }
      const node = { block: def.id };
      const params = defaultParams(def);
      if (Object.keys(params).length > 0) {
        node.params = params;
      }
      if (cb.addCondition(owner.rule, cb.parsePath(t.path), node)) {
        emit(t.scope, "add-condition", [owner.rule.key]);
      }
    }

    function addGroup(t, kind) {
      const owner = ownerOf({ ...t, part: "rule" });
      if (!owner?.rule) {
        return;
      }
      if (cb.addCondition(owner.rule, cb.parsePath(t.path), cb.newGroup(kind))) {
        emit(t.scope, "add-group", [owner.rule.key]);
      }
    }

    function addRef(scope, defId) {
      const list = listOf(scope);
      const def = itemDef(domainOf(scope), defId);
      if (!Array.isArray(list) || !def) {
        return;
      }
      list.push({ block: def.id, params: defaultParams(def) });
      flashKey(`ref:${scope}:${list.length - 1}`);
      emit(scope, "add-effect", []);
    }

    function setWhen(scope, ruleIndex, whenId) {
      const rule = listOf(scope)?.[ruleIndex];
      const def = whenDef(whenId);
      if (!rule || !def) {
        return;
      }
      rule.when = { block: def.id };
      if (def.kind === "calc") {
        rule.chance = 100;
      }
      emit(scope, "set-when", [rule.key]);
    }

    function moveSelection(scope, from, to) {
      if (state.selection?.scope !== scope) {
        return;
      }
      if (state.selection.ruleIndex === from) {
        state.selection.ruleIndex = to;
      } else if (state.selection.ruleIndex === to) {
        state.selection.ruleIndex = from;
      }
    }

    function ruleTool(act, t) {
      const list = listOf(t.scope);
      if (!Array.isArray(list)) {
        return;
      }
      const i = t.rule;
      const rule = list[i];
      if (!rule) {
        return;
      }
      if (act === "rule-del") {
        list.splice(i, 1);
        if (state.selection?.scope === t.scope) {
          if (state.selection.ruleIndex === i) {
            state.selection = null;
          } else if (state.selection.ruleIndex > i) {
            state.selection.ruleIndex--;
          }
        }
        emit(t.scope, "delete-rule", [rule.key]);
      } else if (act === "rule-dup") {
        const copy = clone(rule);
        copy.key = uniqueKey(list, `${rule.key}-copy`);
        list.splice(i + 1, 0, copy);
        flashKey(copy.key);
        state.selection = { scope: t.scope, ruleIndex: i + 1 };
        emit(t.scope, "duplicate-rule", [copy.key]);
      } else if (act === "rule-up" || act === "rule-down") {
        const j = act === "rule-up" ? i - 1 : i + 1;
        if (j < 0 || j >= list.length) {
          return;
        }
        [list[i], list[j]] = [list[j], list[i]];
        moveSelection(t.scope, i, j);
        emit(t.scope, "move-rule", [rule.key]);
      }
    }

    function refTool(act, t) {
      const list = listOf(t.scope);
      const i = Number(t.path);
      if (!Array.isArray(list) || !list[i]) {
        return;
      }
      if (act === "ref-del") {
        list.splice(i, 1);
        emit(t.scope, "delete-effect", []);
      } else if (act === "ref-dup") {
        list.splice(i + 1, 0, clone(list[i]));
        flashKey(`ref:${t.scope}:${i + 1}`);
        emit(t.scope, "duplicate-effect", []);
      } else {
        const j = act === "ref-up" ? i - 1 : i + 1;
        if (j < 0 || j >= list.length) {
          return;
        }
        [list[i], list[j]] = [list[j], list[i]];
        emit(t.scope, "move-effect", []);
      }
    }

    function conditionTool(act, t) {
      const owner = ownerOf({ ...t, part: "rule" });
      if (!owner?.rule) {
        return;
      }
      const path = cb.parsePath(t.path);
      let done = false;
      if (act === "cond-del") {
        done = cb.removeCondition(owner.rule, path);
      } else if (act === "cond-up") {
        done = cb.moveCondition(owner.rule, path, -1);
      } else if (act === "cond-down") {
        done = cb.moveCondition(owner.rule, path, 1);
      }
      if (done) {
        emit(t.scope, act === "cond-del" ? "delete-condition" : "move-condition", [owner.rule.key]);
      }
    }

    function effectTool(act, t) {
      const owner = ownerOf({ ...t, part: "rule" });
      const list = owner?.rule?.do;
      const i = Number(t.path);
      if (!Array.isArray(list) || !list[i]) {
        return;
      }
      if (act === "effect-del") {
        list.splice(i, 1);
      } else {
        const j = act === "effect-up" ? i - 1 : i + 1;
        if (j < 0 || j >= list.length) {
          return;
        }
        [list[i], list[j]] = [list[j], list[i]];
      }
      emit(t.scope, act === "effect-del" ? "delete-effect" : "move-effect", [owner.rule.key]);
    }

    // ---- html: pills and sentences ----

    function animStyle(map, key, duration, stagger = 0) {
      const start = map.get(key);
      if (start === undefined) {
        return null;
      }
      const elapsed = performance.now() - start;
      if (elapsed > duration + stagger) {
        map.delete(key);
        return null;
      }
      return `animation-delay:${Math.round(stagger - elapsed)}ms`;
    }

    function pillHtml(t, param, word, value, owner, extraClass = "") {
      const kind = paramKind(param, owner);
      const id = pillId(t, param.id);
      const pulse = animStyle(state.pulses, id, PULSE_MS);
      const color = pillColor(param, value, owner);
      const styles = [color ? `--ff-pc:${color}` : "", pulse ? `--ff-pulse-delay:${pulse.split(":")[1]}` : ""]
        .filter(Boolean)
        .join(";");
      return `<button type="button" class="ff-pill ff-pill-${kind}${color ? " ff-pill-tinted" : ""}${pulse ? " ff-pulse" : ""}${extraClass ? ` ${extraClass}` : ""}" data-forge-act="pill" ${targetAttrs(t)} data-forge-param="${esc(param.id)}" data-forge-pill="${esc(id)}" data-forge-focus="${esc(id)}" aria-haspopup="dialog" aria-label="${esc(`${stripParen(fixWords(param.label))}: ${word}`)}" title="${esc(fixWords(param.label))}"${styles ? ` style="${styles}"` : ""}><span class="ff-pill-v">${esc(word)}</span><span class="ff-caret" aria-hidden="true"></span></button>`;
    }

    /** Sentence html for one settings owner + its trailing (not-in-label) settings as fine-print pills. */
    function sentenceHtml(t, def, ref, capital) {
      const values = valuesOf(def, ref);
      const { out, used } = renderTemplate(def.label, def.params, values, def, "html", (param, word, value) =>
        pillHtml(t, param, word, value, def),
      );
      const body = capital ? out.replace(/^([^<\w]*)(\w)/, (_w, pre, c) => pre + c.toUpperCase()) : out;
      const extras = (def.params || []).filter(param => !used.has(param.id));
      return { body, extras: extrasHtml(t, def, values, extras) };
    }

    function extrasHtml(t, def, values, extras) {
      if (extras.length === 0) {
        return "";
      }
      const key = `${t.scope}~${t.rule}~${t.part}~${t.path}`;
      const open = state.expanded.has(key);
      const changed = extras.filter(param => JSON.stringify(values[param.id]) !== JSON.stringify(param.default));
      const shown = open ? extras : changed;
      const hidden = extras.length - shown.length;
      const items = shown
        .map(param => {
          const word = upperFirst(valueText(param, values[param.id], def, "", false));
          return `<span class="ff-fine-item"><span class="ff-fine-k">${esc(stripParen(fixWords(param.label)))}</span>${pillHtml(t, param, word, values[param.id], def, "ff-pill-sm")}</span>`;
        })
        .join("");
      const toggle =
        hidden > 0 || open
          ? `<button type="button" class="ff-more" data-forge-act="more-toggle" data-forge-key="${esc(key)}" aria-expanded="${open}">${open ? "Fewer settings" : `${hidden} more setting${hidden === 1 ? "" : "s"}`}</button>`
          : "";
      return `<div class="ff-fine">${items}${toggle}</div>`;
    }

    function iconButton(act, t, label, glyph, extra = "") {
      return `<button type="button" class="ff-icon-btn" data-forge-act="${act}" ${targetAttrs(t)} aria-label="${esc(label)}" title="${esc(label)}"${extra}>${glyph}</button>`;
    }
    const GLYPH = {
      up: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 4l5 5-1.4 1.4L8 6.8 4.4 10.4 3 9z" fill="currentColor"/></svg>',
      down: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 12L3 7l1.4-1.4L8 9.2l3.6-3.6L13 7z" fill="currentColor"/></svg>',
      dup: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 2h7a2 2 0 0 1 2 2v7h-2V4H5zM2 6a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zm2 0v6h5V6z" fill="currentColor"/></svg>',
      del: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.3 3L8 6.7 11.7 3 13 4.3 9.3 8l3.7 3.7-1.3 1.3L8 9.3 4.3 13 3 11.7 6.7 8 3 4.3z" fill="currentColor"/></svg>',
      plus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 3h2v4h4v2H9v4H7V9H3V7h4z" fill="currentColor"/></svg>',
      chevron:
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5-1.4-1.4L8.2 8 4.6 4.4z" fill="currentColor"/></svg>',
      search:
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 2a5 5 0 0 1 4 8l3 3-1.4 1.4-3-3A5 5 0 1 1 7 2zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" fill="currentColor"/></svg>',
    };

    function conditionNodeHtml(t, rule, node, path, joiner, depth) {
      const pathText = path.join(".");
      const nt = { ...t, part: "if", path: pathText };
      const kw = `<span class="ff-kw">${esc(joiner)}</span>`;
      const tools = `<span class="ff-row-tools">${iconButton("cond-del", nt, "Remove condition", GLYPH.del)}</span>`;
      if (cb.isGroup(node)) {
        const kind = cb.groupKind(node);
        const children = cb.childrenOf(node);
        const chips = ["all", "any", "not"]
          .map(
            k =>
              `<button type="button" class="ff-gchip${k === kind ? " is-on" : ""}" data-forge-act="group-kind" data-forge-kind="${k}" ${targetAttrs(nt)} aria-pressed="${k === kind}"${k === "not" && children.length > 1 ? " disabled" : ""}>${GROUP_INFO[k].chip}</button>`,
          )
          .join("");
        const rows = children
          .map((child, index) =>
            conditionNodeHtml(
              t,
              rule,
              child,
              kind === "not" ? [...path, 0] : [...path, index],
              index === 0 ? (kind === "not" ? "not" : "if") : GROUP_INFO[kind].joiner,
              depth + 1,
            ),
          )
          .join("");
        const canAdd = kind !== "not" || children.length === 0;
        const add = canAdd
          ? `<button type="button" class="ff-add-inline" data-forge-act="open-picker" data-forge-picker="cond" ${targetAttrs({ ...t, part: "group", path: pathText })}>${GLYPH.plus}<span>Condition</span></button>`
          : "";
        return `<div class="ff-group ff-group-${kind}" role="group" aria-label="${esc(GROUP_INFO[kind].chip)} group">
          <div class="ff-group-head">${kw}<span class="ff-gchips" role="radiogroup" aria-label="Group type">${chips}</span>${tools}</div>
          <div class="ff-group-body">${rows || '<p class="ff-group-empty">Empty group: add the first condition.</p>'}${add}</div>
        </div>`;
      }
      const def = condDef(node.block);
      if (!def) {
        return `<div class="ff-cond ff-unknown">${kw}<span>a condition this editor does not know yet</span>${tools}</div>`;
      }
      const { body, extras } = sentenceHtml(nt, def, node, false);
      return `<div class="ff-cond">${kw}<span class="ff-cond-text">${body}</span>${tools}${extras}</div>`;
    }

    function cardHtml(scope, list, rule, index, problemList, staggerIndex) {
      const t = { scope, rule: index, part: "rule", path: "", param: "" };
      const when = whenDef(rule?.when?.block);
      const station = STATION_BY_ID.get(stationOf(when)) || STATION_BY_ID.get("any");
      const selected = state.selection?.scope === scope && state.selection.ruleIndex === index;
      const flash = rule?.key ? animStyle(state.flash, rule.key, FLASH_MS, staggerIndex * 45) : null;
      const chance = Number.isInteger(rule?.chance) ? rule.chance : 100;
      const chanceT = { ...t, part: "chance" };
      const chancePill = `<button type="button" class="ff-chance${chance < 100 ? " is-warm" : ""}" data-forge-act="pill" ${targetAttrs(chanceT)} data-forge-param="chance" data-forge-pill="${esc(pillId(chanceT, "chance"))}" data-forge-focus="${esc(pillId(chanceT, "chance"))}" aria-haspopup="dialog" aria-label="Chance: ${chance}%" title="${when?.kind === "calc" ? "Calculation rules always run (100%)" : "Chance this rule runs"}"><span class="ff-pill-v">${chance < 100 ? `${chance}% chance` : "100%"}</span></button>`;
      const ifs = Array.isArray(rule?.if) ? rule.if : [];
      const dos = Array.isArray(rule?.do) ? rule.do : [];
      const condRows = ifs.map((node, i) => conditionNodeHtml(t, rule, node, [i], i === 0 ? "if" : "and", 0)).join("");
      const doRows = dos
        .map((ref, i) => {
          const et = { ...t, part: "do", path: String(i) };
          const def = effectDef(ref?.block);
          const lead = `<span class="ff-kw ff-kw-do">${i === 0 ? "→" : "then"}</span>`;
          const tools = `<span class="ff-row-tools">${iconButton("effect-del", et, "Remove effect", GLYPH.del)}</span>`;
          if (!def) {
            return `<div class="ff-do ff-unknown">${lead}<span>an effect this editor does not know yet</span>${tools}</div>`;
          }
          const { body, extras } = sentenceHtml(et, def, ref, true);
          return `<div class="ff-do">${lead}<span class="ff-do-text">${body}</span>${tools}${extras}</div>`;
        })
        .join("");
      const whenLabel = when ? fixWords(when.label) : "Pick a trigger";
      const whenPill = `<button type="button" class="ff-trigger" data-forge-act="open-picker" data-forge-picker="when" ${targetAttrs(t)} data-forge-focus="when~${esc(scope)}~${index}" aria-haspopup="dialog" title="Change the trigger">${esc(whenLabel)}<span class="ff-caret" aria-hidden="true"></span></button>`;
      const issues = problemList.filter(problem => problem.ruleIndex === index);
      const issuesHtml =
        issues.length > 0
          ? `<ul class="ff-issues" role="list">${issues.map(problem => `<li>${esc(problem.message)}</li>`).join("")}</ul>`
          : "";
      const n = list.length;
      return `<article class="ff-card${selected ? " is-selected" : ""}${flash ? " ff-enter" : ""}${issues.length > 0 ? " has-issues" : ""}" data-forge-act="select-rule" ${targetAttrs(t)} data-forge-drop="rule" data-forge-key="${esc(rule?.key || "")}" tabindex="0" aria-label="Rule ${index + 1} of ${n}" aria-current="${selected}" style="--ff-st:${station.color}${flash ? `;${flash}` : ""}">
        <header class="ff-card-head">
          <span class="ff-num" aria-hidden="true">${index + 1}</span>
          <span class="ff-st-tag">${esc(station.name)}</span>
          <span class="ff-of">Rule ${index + 1} of ${n}</span>
          <span class="ff-head-gap"></span>
          ${chancePill}
          <span class="ff-tools">${iconButton("rule-up", t, "Move rule up", GLYPH.up, index === 0 ? " disabled" : "")}${iconButton("rule-down", t, "Move rule down", GLYPH.down, index === n - 1 ? " disabled" : "")}${iconButton("rule-dup", t, "Duplicate rule", GLYPH.dup)}${iconButton("rule-del", t, "Delete rule", GLYPH.del)}</span>
        </header>
        <div class="ff-sentence">
          <div class="ff-when">${whenPill}<span class="ff-punct">${ifs.length > 0 ? "," : ":"}</span></div>
          ${condRows ? `<div class="ff-conds">${condRows}</div>` : ""}
          <div class="ff-dos">${doRows || '<p class="ff-do-empty">Nothing happens yet: choose what this rule does.</p>'}</div>
          <div class="ff-card-actions">
            <button type="button" class="ff-add-inline" data-forge-act="open-picker" data-forge-picker="cond" ${targetAttrs({ ...t, part: "group", path: "" })}>${GLYPH.plus}<span>Condition</span></button>
            <button type="button" class="ff-add-inline ff-add-do" data-forge-act="open-picker" data-forge-picker="effect" ${targetAttrs(t)}>${GLYPH.plus}<span>Then do…</span></button>
          </div>
        </div>
        ${issuesHtml}
      </article>`;
    }

    function timelineHtml(scope, list) {
      const counts = new Map();
      for (const rule of list) {
        const station = stationOf(whenDef(rule?.when?.block));
        counts.set(station, (counts.get(station) || 0) + 1);
      }
      const filter = state.stationFilter.get(scope);
      const buttons = STATIONS.map(station => {
        const count = counts.get(station.id) || 0;
        const on = filter === station.id;
        return `<button type="button" class="ff-station${on ? " is-active" : ""}${count > 0 ? " has-rules" : ""}" data-forge-act="station-filter" data-forge-scope="${esc(scope)}" data-forge-station="${station.id}" data-forge-drop="station" aria-pressed="${on}" title="${esc(station.long)}${count > 0 ? ` · ${count} rule${count === 1 ? "" : "s"}` : ""}" style="--ff-st:${station.color}"><span class="ff-st-dot" aria-hidden="true"></span><span class="ff-st-name">${esc(station.name)}</span>${count > 0 ? `<span class="ff-st-count">${count}</span>` : ""}</button>`;
      }).join('<span class="ff-st-link" aria-hidden="true"></span>');
      return `<nav class="ff-timeline" role="toolbar" aria-label="Battle phases: click to filter, drop an effect to add a rule there">${buttons}</nav>`;
    }

    function rulesHtml(scope, rules) {
      const list = Array.isArray(rules) ? rules : [];
      state.scopes.set(scope, { list, domain: "rules" });
      if (state.selection?.scope === scope && !list[state.selection.ruleIndex]) {
        state.selection = null;
      }
      if (!getModel()) {
        return `<div class="ff-canvas" data-forge-scope="${esc(scope)}"><p class="ff-loading">Loading the rule vocabulary…</p></div>`;
      }
      const filter = state.stationFilter.get(scope);
      const problemList = ruleProblems(list);
      let stagger = 0;
      const cards = [];
      list.forEach((rule, index) => {
        if (filter && stationOf(whenDef(rule?.when?.block)) !== filter) {
          return;
        }
        const flashing = rule?.key && state.flash.has(rule.key);
        cards.push(cardHtml(scope, list, rule, index, problemList, flashing ? stagger : 0));
        if (flashing) {
          stagger++;
        }
      });
      const station = filter ? STATION_BY_ID.get(filter) : null;
      const bar = station
        ? `<div class="ff-filter-bar"><span>Showing <strong>${esc(station.name)}</strong> rules · ${cards.length} of ${list.length}</span><button type="button" class="ff-link" data-forge-act="station-filter" data-forge-scope="${esc(scope)}" data-forge-station="${station.id}">Show all</button></div>`
        : "";
      const empty =
        list.length === 0
          ? `<div class="ff-empty">
              <div class="ff-empty-glyph" aria-hidden="true">✦</div>
              <h3>Forge the first rule</h3>
              <p>Drag an effect from the library onto this canvas or a battle phase above, press <strong>+ Add</strong> on any effect, or copy rules from an existing item.</p>
              <button type="button" class="ff-btn ff-btn-gold" data-forge-act="add-rule" data-forge-scope="${esc(scope)}">${GLYPH.plus}<span>Add Rule</span></button>
            </div>`
          : cards.length === 0
            ? `<p class="ff-none">No rules run during ${esc(station?.name || "this phase")} yet. Drop an effect on the phase above to add one.</p>`
            : "";
      const foot =
        list.length > 0
          ? `<div class="ff-canvas-foot"><button type="button" class="ff-btn ff-btn-ghost" data-forge-act="add-rule" data-forge-scope="${esc(scope)}">${GLYPH.plus}<span>Add Rule</span></button></div>`
          : "";
      return `<div class="ff-canvas" data-forge-scope="${esc(scope)}" data-forge-drop="canvas">
        ${timelineHtml(scope, list)}
        ${bar}
        <div class="ff-cards">${cards.join("")}</div>
        ${empty}${foot}
      </div>`;
    }

    // ---- html: item effect cards ----

    function effectsHtml(scope, refs, domain) {
      const dom = domain === "passive" ? "passive" : "consumable";
      const list = Array.isArray(refs) ? refs : [];
      state.scopes.set(scope, { list, domain: dom });
      const problemList = refProblems(list, dom);
      let stagger = 0;
      const cards = list
        .map((ref, index) => {
          const t = { scope, rule: -1, part: "ref", path: String(index), param: "" };
          const def = itemDef(dom, ref?.block);
          const fk = `ref:${scope}:${index}`;
          const flash = animStyle(state.flash, fk, FLASH_MS, state.flash.has(fk) ? stagger++ * 45 : 0);
          const issues = problemList.filter(problem => problem.ruleIndex === index);
          const tools = `<span class="ff-tools">${iconButton("ref-up", t, "Move effect up", GLYPH.up, index === 0 ? " disabled" : "")}${iconButton("ref-down", t, "Move effect down", GLYPH.down, index === list.length - 1 ? " disabled" : "")}${iconButton("ref-dup", t, "Duplicate effect", GLYPH.dup)}${iconButton("ref-del", t, "Remove effect", GLYPH.del)}</span>`;
          let body = '<span class="ff-do-text">An effect this editor does not know yet</span>';
          let extras = "";
          if (def) {
            const rendered = sentenceHtml(t, def, ref, true);
            body = `<span class="ff-do-text">${rendered.body}</span>`;
            extras = rendered.extras;
          }
          return `<article class="ff-card ff-ref-card${flash ? " ff-enter" : ""}${issues.length > 0 ? " has-issues" : ""}" ${targetAttrs(t)} data-forge-drop="refs" style="--ff-st:${dom === "passive" ? "#c084fc" : "#e2b857"}${flash ? `;${flash}` : ""}">
            <header class="ff-card-head"><span class="ff-num" aria-hidden="true">${index + 1}</span><span class="ff-st-tag">${esc(def?.category || "Effect")}</span><span class="ff-of">Effect ${index + 1} of ${list.length}</span><span class="ff-head-gap"></span>${tools}</header>
            <div class="ff-sentence"><div class="ff-do">${body}${extras}</div></div>
            ${issues.length > 0 ? `<ul class="ff-issues" role="list">${issues.map(problem => `<li>${esc(problem.message)}</li>`).join("")}</ul>` : ""}
          </article>`;
        })
        .join("");
      const t = { scope, rule: -1, part: "refs", path: "", param: "" };
      const empty =
        list.length === 0
          ? `<p class="ff-none">No effects yet. Add one from the library or with the button below.</p>`
          : "";
      return `<div class="ff-effects" data-forge-scope="${esc(scope)}" data-forge-drop="refs">
        <div class="ff-cards">${cards}</div>${empty}
        <button type="button" class="ff-btn ff-btn-ghost ff-add-ref" data-forge-act="open-picker" data-forge-picker="ref" ${targetAttrs(t)}>${GLYPH.plus}<span>Add effect</span></button>
      </div>`;
    }

    // ---- html: palette ----

    function effectTiles() {
      const vocabEffects = (vocab?.effects || []).filter(paletteVisible);
      return vocabEffects.map(def => {
        const title = effectTitle(def);
        const station = STATION_BY_ID.get(effectStation(def));
        const label = renderTemplate(def.label, def.params, defaultParams(def), def, "text").out;
        const summary = fixWords(String(def.summary || "").split(/(?<=\.)\s/)[0] || label);
        const group = def.paletteGroup || "special-rules";
        const groups = Array.isArray(def.paletteGroups) ? def.paletteGroups : [group];
        const hay = [title, label, summary, ...(def.synonyms || []), groupLabel(group) || "", station?.name || ""]
          .join(" ")
          .toLowerCase();
        return { id: def.id, title, station, summary, groups, hay, group };
      });
    }

    function refTiles(domain) {
      return itemDefs(domain).map(def => {
        const label = upperFirst(renderTemplate(def.label, def.params, defaultParams(def), def, "text").out);
        const title = typeof def.title === "string" && def.title ? fixWords(def.title) : label;
        const summary = fixWords(String(def.summary || "").split(/(?<=\.)\s/)[0] || "");
        const hay = [title, label, summary, def.category || "", ...(def.synonyms || [])].join(" ").toLowerCase();
        return {
          id: def.id,
          title,
          summary,
          groups: [slug(def.category || "other")],
          hay,
          category: def.category || "Other",
        };
      });
    }

    function tileHtml(tile, domain, ps) {
      const visible = matchesQuery(tile.hay, ps.query) && (ps.group === "all" || tile.groups.includes(ps.group));
      const icon = GROUP_ICON[tile.group] || "skill-bolt";
      const act = domain === "rules" ? "add-effect" : "add-ref";
      return `<div class="ff-tile" draggable="true" data-forge-drag="${domain === "rules" ? "effect" : "ref"}:${esc(tile.id)}" data-forge-hay="${esc(tile.hay)}" data-forge-groups="${esc(tile.groups.join(" "))}"${visible ? "" : " hidden"}>
        <span class="ff-tile-ic" aria-hidden="true"><img src="./assets/ui/${icon}.webp" alt="" width="22" height="22" draggable="false"></span>
        <span class="ff-tile-main">
          <span class="ff-tile-title">${esc(tile.title)}</span>
          <span class="ff-tile-sub">${tile.station ? `<span class="ff-phase" style="--ff-st:${tile.station.color}">${esc(tile.station.name)}</span>` : ""}<span class="ff-tile-sum">${esc(tile.summary)}</span></span>
        </span>
        <button type="button" class="ff-tile-add" data-forge-act="${act}" data-forge-id="${esc(tile.id)}" aria-label="Add ${esc(tile.title)}">${GLYPH.plus}<span>Add</span></button>
      </div>`;
    }

    function effectsTabHtml(scope, domain, ps) {
      const tiles = domain === "rules" ? effectTiles() : refTiles(domain);
      let chips;
      if (domain === "rules") {
        chips = [{ id: "all", label: "All" }, ...paletteGroups()];
      } else {
        const cats = [];
        for (const tile of tiles) {
          if (!cats.some(cat => cat.id === tile.groups[0])) {
            cats.push({ id: tile.groups[0], label: tile.category });
          }
        }
        chips = [{ id: "all", label: "All" }, ...cats];
      }
      if (!chips.some(chip => chip.id === ps.group)) {
        ps.group = "all";
      }
      const chipHtml = chips
        .map(chip => {
          const count = chip.id === "all" ? tiles.length : tiles.filter(tile => tile.groups.includes(chip.id)).length;
          return `<button type="button" class="ff-chip${ps.group === chip.id ? " is-on" : ""}" data-forge-act="palette-group" data-forge-scope="${esc(scope)}" data-forge-group="${esc(chip.id)}" aria-pressed="${ps.group === chip.id}">${esc(chip.label)}<span class="ff-chip-n">${count}</span></button>`;
        })
        .join("");
      const body = tiles.map(tile => tileHtml(tile, domain, ps)).join("");
      const anyVisible = tiles.some(
        tile => matchesQuery(tile.hay, ps.query) && (ps.group === "all" || tile.groups.includes(ps.group)),
      );
      return `<div class="ff-pal-tools">
          <label class="ff-search">${GLYPH.search}<input type="search" placeholder="Search effects (burn, charge, priority…)" value="${esc(ps.query)}" data-forge-q="effects" data-forge-scope="${esc(scope)}" data-forge-focus="pal-q-${esc(domain)}" aria-label="Search effects"></label>
          <div class="ff-chips" role="group" aria-label="Effect categories">${chipHtml}</div>
        </div>
        <div class="ff-pal-list" data-forge-list="effects">${body}<p class="ff-pal-empty"${anyVisible ? " hidden" : ""}>No effects match this search.</p></div>`;
    }

    function refsForDonor(source, domain) {
      if (domain === "passive") {
        return Array.isArray(source?.passiveEffects) ? source.passiveEffects : [];
      }
      if (domain === "consumable") {
        const own = Array.isArray(source?.effects) ? source.effects : [];
        const options = Array.isArray(source?.ui?.customOptions) ? source.ui.customOptions : [];
        return [...own, ...options.flatMap(option => (Array.isArray(option?.effects) ? option.effects : []))];
      }
      return Array.isArray(source?.composition) ? source.composition : [];
    }

    let abilityDonorCache = null;
    function abilityDonors() {
      if (abilityDonorCache) {
        return abilityDonorCache;
      }
      const byAbility = new Map();
      for (const gate of Object.values(gateTable)) {
        if (gate?.unpackable !== true || typeof gate.when !== "string" || !Array.isArray(gate.do)) {
          continue;
        }
        if (!byAbility.has(gate.abilityId)) {
          byAbility.set(gate.abilityId, []);
        }
        byAbility.get(gate.abilityId).push(gate);
      }
      const out = [];
      for (const ability of abilityList) {
        const gates = byAbility.get(ability?.id);
        if (!gates || gates.length === 0) {
          continue;
        }
        gates.sort((a, b) => a.attrIndex - b.attrIndex);
        const base = slug(ability.name || "ability");
        out.push({
          id: `ability:${ability.id}`,
          kind: "ability",
          name: ability.name || "Ability",
          meta: "Ability",
          desc: ability.description || "",
          sprite: '<span class="ff-ab-badge" aria-hidden="true">AB</span>',
          rules: gates.map((gate, i) => ({
            key: `${base}-${i + 1}`,
            when: { block: gate.when },
            if: Array.isArray(gate.if) ? clone(gate.if) : [],
            do: clone(gate.do),
            chance: 100,
          })),
        });
      }
      out.sort((a, b) => a.name.localeCompare(b.name));
      abilityDonorCache = out;
      return out;
    }

    function donorEntries(domain) {
      const out = [];
      for (const [key, item] of customItems()) {
        if (!isObject(item)) {
          continue;
        }
        out.push({
          id: `custom:${key}`,
          kind: "custom",
          name: item.name || "Custom item",
          meta: "My item",
          desc: item.description || "",
          sprite: spriteHtml(item, 1),
          rules: refsForDonor(item, domain),
        });
      }
      const catalog = catalogItems
        .filter(isObject)
        .map(entry => {
          const blueprint = isObject(entry.blueprint) ? entry.blueprint : entry;
          return {
            id: `item:${entry.id}`,
            kind: "item",
            name: entry.name || blueprint.name || "Item",
            meta: entry.category || pretty(entry.kind || "item"),
            desc: entry.description || blueprint.description || "",
            sprite: spriteHtml(
              {
                ...blueprint,
                icon: entry.icon ?? blueprint.icon,
                tier: entry.tier ?? blueprint.tier,
                iconTint: entry.iconTint ?? blueprint.iconTint,
              },
              1,
            ),
            rules: refsForDonor(blueprint, domain),
          };
        })
        .sort((a, b) => (b.rules.length > 0) - (a.rules.length > 0) || a.name.localeCompare(b.name));
      out.push(...catalog);
      if (domain === "rules") {
        out.push(...abilityDonors());
      }
      return out;
    }

    function donorRuleText(rule, domain) {
      return domain === "rules" ? ruleText(rule) : refText(rule, domain);
    }

    function donorsTabHtml(scope, domain, ps) {
      const donors = donorEntries(domain);
      state.donorIndex = new Map(donors.map(donor => [donor.id, donor]));
      const counts = { all: donors.length, item: 0, custom: 0, ability: 0 };
      for (const donor of donors) {
        counts[donor.kind]++;
      }
      const filters = DONOR_FILTERS.filter(([id]) => id === "all" || counts[id] > 0)
        .map(
          ([id, label]) =>
            `<button type="button" class="ff-chip${ps.donorFilter === id ? " is-on" : ""}" data-forge-act="donor-filter" data-forge-scope="${esc(scope)}" data-forge-filter="${id}" aria-pressed="${ps.donorFilter === id}">${label}<span class="ff-chip-n">${counts[id]}</span></button>`,
        )
        .join("");
      const unit = domain === "rules" ? "rule" : "effect";
      let anyVisible = false;
      const rows = donors
        .map(donor => {
          const texts = donor.rules.map(rule => donorRuleText(rule, domain));
          const hay = [donor.name, donor.meta, donor.desc, ...texts].join(" ").toLowerCase();
          const visible =
            matchesQuery(hay, ps.donorQuery) && (ps.donorFilter === "all" || ps.donorFilter === donor.kind);
          anyVisible ||= visible;
          const n = donor.rules.length;
          const open = ps.open.has(donor.id) && n > 0;
          const body =
            n > 0
              ? `<div class="ff-donor-body"${open ? "" : " hidden"}>
                  <ol class="ff-donor-rules">${texts
                    .map(
                      (text, i) =>
                        `<li class="ff-donor-rule" draggable="true" data-forge-drag="donor:${esc(donor.id)}:${i}"><span class="ff-donor-n">${i + 1}</span><span class="ff-donor-text">${esc(text)}</span><button type="button" class="ff-icon-btn ff-donor-add" data-forge-act="donor-add" data-forge-scope="${esc(scope)}" data-forge-donor="${esc(donor.id)}" data-forge-index="${i}" aria-label="Copy ${unit} ${i + 1} from ${esc(donor.name)}" title="Copy this ${unit}">${GLYPH.plus}</button></li>`,
                    )
                    .join("")}</ol>
                  <button type="button" class="ff-btn ff-btn-gold ff-copy-all" data-forge-act="donor-all" data-forge-scope="${esc(scope)}" data-forge-donor="${esc(donor.id)}">Copy all ${n} ${unit}${n === 1 ? "" : "s"}</button>
                </div>`
              : "";
          return `<section class="ff-donor${open ? " is-open" : ""}${n === 0 ? " is-empty" : ""}" data-forge-donor-id="${esc(donor.id)}" data-forge-hay="${esc(hay)}" data-forge-kind="${donor.kind}"${visible ? "" : " hidden"}>
            <button type="button" class="ff-donor-head" data-forge-act="donor-toggle" data-forge-scope="${esc(scope)}" data-forge-donor="${esc(donor.id)}" aria-expanded="${open}"${n === 0 ? " disabled" : ""}>
              <span class="ff-donor-spr">${donor.sprite}</span>
              <span class="ff-donor-main"><span class="ff-donor-name">${esc(donor.name)}</span><span class="ff-donor-meta">${esc(donor.meta)} · ${n > 0 ? `${n} ${unit}${n === 1 ? "" : "s"}` : `no ${unit}s to copy`}</span></span>
              ${n > 0 ? `<span class="ff-chev" aria-hidden="true">${GLYPH.chevron}</span>` : ""}
            </button>
            ${body}
          </section>`;
        })
        .join("");
      return `<div class="ff-pal-tools">
          <label class="ff-search">${GLYPH.search}<input type="search" placeholder="Search items and abilities" value="${esc(ps.donorQuery)}" data-forge-q="donors" data-forge-scope="${esc(scope)}" data-forge-focus="pal-dq-${esc(domain)}" aria-label="Search items and abilities"></label>
          <div class="ff-chips" role="group" aria-label="Sources">${filters}</div>
        </div>
        <div class="ff-pal-list ff-donor-list" data-forge-list="donors">${rows}<p class="ff-pal-empty"${anyVisible ? " hidden" : ""}>Nothing matches this search.</p></div>`;
    }

    function paletteHtml(scope, domainHint) {
      const domain = domainHint === "passive" || domainHint === "consumable" ? domainHint : domainOf(scope);
      const ps = palState(domain);
      if (!getModel() && domain === "rules") {
        return `<div class="ff-palette" data-forge-scope="${esc(scope)}"><p class="ff-loading">Loading effects…</p></div>`;
      }
      const tabs = [
        ["effects", "Effects"],
        ["donors", domain === "rules" ? "From Item / Ability" : "From Items"],
      ];
      const tabHtml = tabs
        .map(
          ([id, label]) =>
            `<button type="button" role="tab" class="ff-tab${ps.tab === id ? " is-on" : ""}" data-forge-act="palette-tab" data-forge-scope="${esc(scope)}" data-forge-tab="${id}" aria-selected="${ps.tab === id}">${esc(label)}</button>`,
        )
        .join("");
      const body = ps.tab === "donors" ? donorsTabHtml(scope, domain, ps) : effectsTabHtml(scope, domain, ps);
      return `<div class="ff-palette" data-forge-scope="${esc(scope)}" data-forge-domain="${domain}">
        <div class="ff-tabs" role="tablist" aria-label="Library">${tabHtml}</div>
        ${body}
      </div>`;
    }

    // ---- html: inspector ----

    function controlHtml(t, param, value, owner) {
      const kind = paramKind(param, owner);
      const current = value === undefined ? param.default : value;
      const attrs = `${targetAttrs(t)} data-forge-param="${esc(param.id)}"`;
      const label = fixWords(param.label);
      const focus = `data-forge-focus="ctl-${esc(pillId(t, param.id))}"`;
      let control = "";
      if (kind === "boolean") {
        control = `<button type="button" class="ff-switch${current === true ? " is-on" : ""}" role="switch" aria-checked="${current === true}" data-forge-act="ctl-set" data-forge-value="${current === true ? "false" : "true"}" ${attrs} aria-label="${esc(label)}"><i></i><span>${current === true ? "On" : "Off"}</span></button>`;
      } else if (param.control === "select") {
        const options = param.options || [];
        if (options.length <= 8 || kind === "stat" || kind === "status") {
          control = `<div class="ff-seg${kind === "stat" || kind === "status" ? " ff-seg-color" : ""}" role="radiogroup" aria-label="${esc(label)}">${options
            .map(option => {
              const color = pillColor(param, option, owner);
              return `<button type="button" class="ff-seg-btn${option === current ? " is-on" : ""}" role="radio" aria-checked="${option === current}" data-forge-act="ctl-set" data-forge-value="${esc(option)}" ${attrs}${color ? ` style="--ff-pc:${color}"` : ""}>${esc(optionText(param, option, false))}</button>`;
            })
            .join("")}</div>`;
        } else {
          control = `<select class="ff-select" data-forge-ctl="select" ${attrs} ${focus} aria-label="${esc(label)}">${options
            .map(
              option =>
                `<option value="${esc(option)}"${option === current ? " selected" : ""}>${esc(optionText(param, option, false))}</option>`,
            )
            .join("")}</select>`;
        }
      } else if (param.control === "number" || param.control === "slider") {
        const bounded = param.min !== undefined && param.max !== undefined;
        const step = param.step ?? (param.integer ? 1 : 0.05);
        const range =
          bounded && (param.max - param.min) / step <= 4000
            ? `<input type="range" class="ff-range" min="${param.min}" max="${param.max}" step="${step}" value="${esc(current)}" data-forge-ctl="range" ${attrs} aria-label="${esc(label)}">`
            : "";
        const unit = kind === "multiplier" ? "×" : kind === "percent" ? "%" : kind === "charges" ? "charges" : "";
        control = `<div class="ff-num-ctl">${range}<span class="ff-num-box"><input type="number" class="ff-num-input" ${param.min === undefined ? "" : `min="${param.min}"`} ${param.max === undefined ? "" : `max="${param.max}"`} step="${step}" value="${esc(current)}" data-forge-ctl="number" ${attrs} ${focus} aria-label="${esc(label)}">${unit ? `<span class="ff-unit">${unit}</span>` : ""}</span></div>`;
      } else if (kind === "list") {
        const chosen = new Set(
          String(current ?? "")
            .split(",")
            .map(part => part.trim().toLowerCase())
            .filter(Boolean),
        );
        control = `<div class="ff-seg ff-seg-wrap" role="group" aria-label="${esc(label)}">${listOptions(param, owner)
          .map(
            name =>
              `<button type="button" class="ff-seg-btn${chosen.has(name.toLowerCase()) ? " is-on" : ""}" aria-pressed="${chosen.has(name.toLowerCase())}" data-forge-act="ctl-list" data-forge-value="${esc(name)}" ${attrs}>${esc(name)}</button>`,
          )
          .join("")}</div>`;
      } else {
        const listId =
          kind === "move" && moveNames.length > 0
            ? "ff-move-names"
            : kind === "battle-effect"
              ? "ff-battle-effects"
              : kind === "field-effect"
                ? "ff-field-effects"
                : kind === "ability" && abilityNames.length > 0
                  ? "ff-ability-names"
                  : kind === "species" && speciesNames.length > 0
                    ? "ff-species-names"
                    : "";
        control = `<input type="text" class="ff-text" maxlength="120" value="${esc(current)}" data-forge-ctl="text" ${attrs} ${focus} aria-label="${esc(label)}"${listId ? ` list="${listId}"` : ""}>`;
      }
      return `<div class="ff-ctl ff-ctl-${kind}"><span class="ff-ctl-label">${esc(stripParen(label) || label)}</span>${control}</div>`;
    }

    function controlsHtml(t, def, ref) {
      const values = valuesOf(def, ref);
      return (def.params || []).length > 0
        ? `<div class="ff-ctls">${def.params.map(param => controlHtml(t, param, values[param.id], def)).join("")}</div>`
        : '<p class="ff-ctl-none">No settings.</p>';
    }

    function inspectorCondHtml(t, node, path, joiner) {
      const nt = { ...t, part: "if", path: path.join(".") };
      const tools = `<span class="ff-tools">${iconButton("cond-up", nt, "Move condition up", GLYPH.up)}${iconButton("cond-down", nt, "Move condition down", GLYPH.down)}${iconButton("cond-del", nt, "Remove condition", GLYPH.del)}</span>`;
      if (cb.isGroup(node)) {
        const kind = cb.groupKind(node);
        const children = cb.childrenOf(node);
        const chips = ["all", "any", "not"]
          .map(
            k =>
              `<button type="button" class="ff-gchip${k === kind ? " is-on" : ""}" data-forge-act="group-kind" data-forge-kind="${k}" ${targetAttrs(nt)} aria-pressed="${k === kind}"${k === "not" && children.length > 1 ? " disabled" : ""}>${GROUP_INFO[k].chip}</button>`,
          )
          .join("");
        const inner = children
          .map((child, i) =>
            inspectorCondHtml(
              t,
              child,
              kind === "not" ? [...path, 0] : [...path, i],
              i === 0 ? "" : GROUP_INFO[kind].tag,
            ),
          )
          .join("");
        const canAdd = kind !== "not" || children.length === 0;
        return `<div class="ff-iblock ff-igroup ff-group-${kind}">
          <div class="ff-iblock-head">${joiner ? `<span class="ff-join">${joiner}</span>` : ""}<span class="ff-gchips">${chips}</span>${tools}</div>
          <div class="ff-group-body">${inner}${canAdd ? `<button type="button" class="ff-add-inline" data-forge-act="open-picker" data-forge-picker="cond" ${targetAttrs({ ...t, part: "group", path: path.join(".") })}>${GLYPH.plus}<span>Condition</span></button>` : ""}</div>
        </div>`;
      }
      const def = condDef(node.block);
      const title = def
        ? upperFirst(renderTemplate(def.label, def.params, valuesOf(def, node), def, "text").out)
        : "A condition this editor does not know yet";
      return `<div class="ff-iblock">
        <div class="ff-iblock-head">${joiner ? `<span class="ff-join">${joiner}</span>` : ""}<span class="ff-iblock-title">${esc(title)}</span>${tools}</div>
        ${def ? controlsHtml(nt, def, node) : ""}
      </div>`;
    }

    function triggerListHtml(t, currentId) {
      const m = getModel();
      const whens = composableWhens();
      const groups = STATIONS.map(station => {
        const items = whens.filter(when => stationOf(when) === station.id);
        if (items.length === 0) {
          return "";
        }
        const rows = items
          .map(when => {
            const hay = [when.label, ...(when.synonyms || []), when.group || "", station.name].join(" ").toLowerCase();
            const visible = matchesQuery(hay, state.whenQuery);
            const summary = fixWords(String(when.summary || "").split(/(?<=\.)\s/)[0]);
            return `<button type="button" class="ff-trig-opt${when.id === currentId ? " is-on" : ""}" data-forge-act="set-when" ${targetAttrs(t)} data-forge-id="${esc(when.id)}" data-forge-hay="${esc(hay)}" aria-pressed="${when.id === currentId}" title="${esc(summary)}"${visible ? "" : " hidden"}>${esc(fixWords(when.label))}<span class="ff-trig-kind">${when.kind === "calc" ? "calculation" : "event"}</span></button>`;
          })
          .join("");
        return `<div class="ff-trig-group" data-forge-trig-group style="--ff-st:${station.color}"><div class="ff-trig-gh">${esc(station.long)}</div>${rows}</div>`;
      }).join("");
      return m
        ? `<div class="ff-trig-list" data-forge-list="when">${groups}<p class="ff-pal-empty" hidden>No trigger matches this search.</p></div>`
        : "";
    }

    function inspectorHtml() {
      const sel = state.selection;
      const list = sel ? listOf(sel.scope) : null;
      const rule = list?.[sel?.ruleIndex];
      if (!sel || !rule || !getModel()) {
        return "";
      }
      const t = { scope: sel.scope, rule: sel.ruleIndex, part: "rule", path: "", param: "" };
      const when = whenDef(rule.when?.block);
      const station = STATION_BY_ID.get(stationOf(when)) || STATION_BY_ID.get("any");
      const n = list.length;
      const ifs = Array.isArray(rule.if) ? rule.if : [];
      const dos = Array.isArray(rule.do) ? rule.do : [];
      const issues = ruleProblems(list).filter(problem => problem.ruleIndex === sel.ruleIndex);
      const condBlocks = ifs.map((node, i) => inspectorCondHtml(t, node, [i], i === 0 ? "" : "AND")).join("");
      const effectBlocks = dos
        .map((ref, i) => {
          const et = { ...t, part: "do", path: String(i) };
          const def = effectDef(ref?.block);
          const tools = `<span class="ff-tools">${iconButton("effect-up", et, "Move effect up", GLYPH.up, i === 0 ? " disabled" : "")}${iconButton("effect-down", et, "Move effect down", GLYPH.down, i === dos.length - 1 ? " disabled" : "")}${iconButton("effect-del", et, "Remove effect", GLYPH.del)}</span>`;
          const summary = def ? fixWords(String(def.summary || "").split(/(?<=\.)\s/)[0]) : "";
          return `<div class="ff-iblock ff-ieffect">
            <div class="ff-iblock-head"><span class="ff-join">${i === 0 ? "DO" : "THEN"}</span><span class="ff-iblock-title ff-effect-title">${esc(def ? effectTitle(def) : "Unknown effect")}</span>${tools}</div>
            ${summary ? `<p class="ff-iblock-sum">${esc(summary)}</p>` : ""}
            ${def ? controlsHtml(et, def, ref) : ""}
          </div>`;
        })
        .join("");
      const chance = Number.isInteger(rule.chance) ? rule.chance : 100;
      const chanceCtl =
        when?.kind === "calc"
          ? '<p class="ff-ctl-none">Calculation rules always run (100%). Pick a “something happens” trigger for random rolls.</p>'
          : `<div class="ff-ctls">${controlHtml({ ...t, part: "chance" }, CHANCE_PARAM, chance, null)}</div>`;
      const plain =
        ifs.length > 0
          ? `Runs only if ${ifs.map(node => condText(node, false)).join(" and ")}.`
          : "Runs every time the trigger happens.";
      return `<div class="ff-insp" data-forge-scope="${esc(sel.scope)}" data-forge-rule="${sel.ruleIndex}">
        <header class="ff-insp-head" style="--ff-st:${station.color}">
          <div class="ff-insp-title"><span class="ff-num">${sel.ruleIndex + 1}</span><h3>Rule ${sel.ruleIndex + 1} of ${n}</h3><span class="ff-st-tag">${esc(station.name)}</span></div>
          <div class="ff-tools">${iconButton("rule-up", t, "Move rule up", GLYPH.up, sel.ruleIndex === 0 ? " disabled" : "")}${iconButton("rule-down", t, "Move rule down", GLYPH.down, sel.ruleIndex === n - 1 ? " disabled" : "")}${iconButton("rule-dup", t, "Duplicate rule", GLYPH.dup)}${iconButton("rule-del", t, "Delete rule", GLYPH.del)}</div>
        </header>
        ${issues.length > 0 ? `<ul class="ff-issues" role="list">${issues.map(problem => `<li>${esc(problem.message)}</li>`).join("")}</ul>` : ""}
        <section class="ff-isec">
          <h4 class="ff-isec-h">Trigger <span>When</span></h4>
          <div class="ff-trig-current"><span class="ff-trig-cur-text"><strong>${esc(when ? fixWords(when.label) : "Pick a trigger")}</strong>${when?.summary ? `<span>${esc(fixWords(String(when.summary).split(/(?<=\.)\s/)[0]))}</span>` : ""}</span><button type="button" class="ff-btn ff-btn-ghost ff-trig-toggle" data-forge-act="toggle-trigger" ${targetAttrs(t)} aria-expanded="${state.triggerOpen}">${state.triggerOpen ? "Done" : "Change"}</button></div>
          ${
            state.triggerOpen
              ? `<label class="ff-search">${GLYPH.search}<input type="search" placeholder="Search triggers (hit, enter, turn end…)" value="${esc(state.whenQuery)}" data-forge-q="when" data-forge-focus="insp-when-q" aria-label="Search triggers"></label>
          ${triggerListHtml(t, rule.when?.block)}`
              : ""
          }
        </section>
        <section class="ff-isec">
          <h4 class="ff-isec-h">Conditions <span>If</span></h4>
          <p class="ff-isec-sum">${esc(plain)}</p>
          ${condBlocks}
          <button type="button" class="ff-add-inline" data-forge-act="open-picker" data-forge-picker="cond" ${targetAttrs({ ...t, part: "group", path: "" })}>${GLYPH.plus}<span>Condition</span></button>
        </section>
        <section class="ff-isec">
          <h4 class="ff-isec-h">Effects <span>Do</span></h4>
          ${effectBlocks || '<p class="ff-ctl-none">No effects yet.</p>'}
          <button type="button" class="ff-add-inline ff-add-do" data-forge-act="open-picker" data-forge-picker="effect" ${targetAttrs(t)} data-forge-in="inspector">${GLYPH.plus}<span>Then do…</span></button>
        </section>
        <section class="ff-isec">
          <h4 class="ff-isec-h">Chance</h4>
          ${chanceCtl}
        </section>
        ${moveNames.length > 0 ? `<datalist id="ff-move-names">${moveNames.map(name => `<option value="${esc(name)}"></option>`).join("")}</datalist>` : ""}
        <datalist id="ff-battle-effects">${BATTLE_EFFECT_NAMES.map(name => `<option value="${esc(name)}"></option>`).join("")}</datalist>
        <datalist id="ff-field-effects">${FIELD_EFFECT_NAMES.map(name => `<option value="${esc(name)}"></option>`).join("")}</datalist>
        ${abilityNames.length > 0 ? `<datalist id="ff-ability-names">${abilityNames.map(name => `<option value="${esc(name)}"></option>`).join("")}</datalist>` : ""}
        ${speciesNames.length > 0 ? `<datalist id="ff-species-names">${speciesNames.map(name => `<option value="${esc(name)}"></option>`).join("")}</datalist>` : ""}
      </div>`;
    }

    // ---- popovers ----

    function closePopover(restore = false) {
      const pop = state.pop;
      if (!pop) {
        return;
      }
      state.pop = null;
      if (pop.revertText !== undefined) {
        const anchor = document.querySelector(pop.anchorSel);
        const value = anchor?.querySelector(".ff-pill-v");
        if (value) {
          value.textContent = pop.revertText;
        }
      }
      pop.el.remove();
      document.querySelectorAll(".ff-pill.is-open, .is-pop-anchor").forEach(el => {
        el.classList.remove("is-open", "is-pop-anchor");
        el.setAttribute?.("aria-expanded", "false");
      });
      if (restore) {
        const anchor = document.querySelector(pop.anchorSel);
        anchor?.focus({ preventScroll: true });
      }
    }

    function anchorSelector(el) {
      if (el.dataset.forgePill) {
        return `[data-forge-pill="${CSS.escape(el.dataset.forgePill)}"]`;
      }
      const parts = ["act", "picker", "scope", "rule", "part", "path", "in"]
        .map(key => {
          const attr = `forge${key[0].toUpperCase()}${key.slice(1)}`;
          return el.dataset[attr] === undefined ? "" : `[data-forge-${key}="${CSS.escape(el.dataset[attr])}"]`;
        })
        .join("");
      return parts;
    }

    function placePopover() {
      const pop = state.pop;
      if (!pop) {
        return;
      }
      const anchor = document.querySelector(pop.anchorSel);
      if (anchor) {
        anchor.classList.add(anchor.classList.contains("ff-pill") ? "is-open" : "is-pop-anchor");
        anchor.setAttribute("aria-expanded", "true");
        pop.rect = anchor.getBoundingClientRect();
      }
      const r = pop.rect;
      if (!r) {
        return;
      }
      const el = pop.el;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let top = r.bottom + 8;
      let placement = "below";
      if (top + h > vh - 8 && r.top - 8 - h >= 8) {
        top = r.top - 8 - h;
        placement = "above";
      }
      top = Math.max(8, Math.min(top, vh - h - 8));
      let left = r.left + r.width / 2 - w / 2;
      left = Math.max(8, Math.min(left, vw - w - 8));
      el.style.top = `${Math.round(top)}px`;
      el.style.left = `${Math.round(left)}px`;
      el.dataset.placement = placement;
      el.style.setProperty(
        "--ff-arrow-x",
        `${Math.round(Math.min(w - 16, Math.max(16, r.left + r.width / 2 - left)))}px`,
      );
    }

    function openPopover(spec, anchor) {
      closePopover();
      const el = document.createElement("div");
      el.className = `ff-pop ff-pop-${spec.kind}${spec.picker ? ` ff-pop-${spec.picker}` : ""}`;
      el.setAttribute("role", "dialog");
      el.dataset.forgePop = "1";
      const pop = { el, spec, anchorSel: anchorSelector(anchor), rect: anchor.getBoundingClientRect() };
      const content = spec.kind === "param" ? paramPopHtml(spec.t) : pickerPopHtml(spec);
      if (!content) {
        return;
      }
      el.innerHTML = content;
      el.setAttribute("aria-label", el.querySelector(".ff-pop-title")?.textContent || "Settings");
      if (spec.kind === "param") {
        pop.revertText = anchor.querySelector(".ff-pill-v")?.textContent;
      }
      document.body.appendChild(el);
      state.pop = pop;
      el.addEventListener("click", onPopClick);
      el.addEventListener("input", onPopInput);
      el.addEventListener("change", onPopChange);
      el.addEventListener("keydown", onPopKeydown);
      placePopover();
      const focusEl =
        el.querySelector("[data-pop-autofocus]") || el.querySelector("input, button.is-on, button:not([disabled])");
      if (focusEl) {
        focusEl.focus({ preventScroll: true });
        if (typeof focusEl.select === "function" && focusEl.type !== "range") {
          focusEl.select();
        }
      }
    }

    function presetList(kind, param) {
      const min = param.min ?? Number.NEGATIVE_INFINITY;
      const max = param.max ?? Number.POSITIVE_INFINITY;
      const inRange = list => list.filter(v => v >= min && v <= max);
      if (param.id === "chance" && param === CHANCE_PARAM) {
        return CHANCE_PRESETS;
      }
      if (kind === "multiplier") {
        return inRange(MULT_PRESETS);
      }
      if (kind === "percent") {
        return inRange(PCT_PRESETS);
      }
      if (kind === "ratio") {
        return inRange([0.1, 0.25, 0.33, 0.5, 0.75, 1]);
      }
      if (param.integer && Number.isFinite(min) && Number.isFinite(max) && max - min <= 10) {
        const out = [];
        for (let v = min; v <= max; v++) {
          out.push(v);
        }
        return out;
      }
      if (kind === "charges") {
        return inRange([1, 2, 3, 4, 5, 6]);
      }
      return [];
    }

    function presetLabel(kind, param, value) {
      if (kind === "multiplier") {
        return `${multText(value)}×`;
      }
      if (kind === "percent" || param === CHANCE_PARAM) {
        return `${value}%`;
      }
      if (kind === "ratio") {
        return `${Math.round(value * 100)}%`;
      }
      return String(value);
    }

    function paramPopHtml(t) {
      const param = paramOf(t);
      const owner = ownerOf(t);
      if (!param || !owner) {
        return "";
      }
      const def = owner.def;
      const kind = t.part === "chance" ? "percent" : paramKind(param, def);
      const value = currentValue(t);
      const title = esc(stripParen(fixWords(param.label)) || fixWords(param.label));
      const hint =
        param.label && stripParen(param.label) !== param.label
          ? `<p class="ff-pop-help">${esc(fixWords(param.label))}</p>`
          : "";
      const head = `<div class="ff-pop-head"><span class="ff-pop-title">${title}</span><button type="button" class="ff-icon-btn" data-pop-act="close" aria-label="Close">${GLYPH.del}</button></div>${hint}`;
      if (t.part === "chance") {
        const when = whenDef(owner.rule.when?.block);
        if (when?.kind === "calc") {
          return `${head}<p class="ff-pop-note">Calculation rules always run (100%): a random roll cannot happen while the game is only calculating. Pick a “something happens” trigger to use a chance.</p>`;
        }
      }
      if (param.control === "number" || param.control === "slider") {
        const presets = presetList(kind, param)
          .map(
            v =>
              `<button type="button" class="ff-preset${roundNum(v) === roundNum(Number(value)) ? " is-on" : ""}" data-pop-act="preset" data-value="${v}" data-pop-nav>${esc(presetLabel(kind, param, v))}</button>`,
          )
          .join("");
        const step = param.step ?? (param.integer ? 1 : 0.05);
        const bounded = param.min !== undefined && param.max !== undefined && (param.max - param.min) / step <= 4000;
        const unit =
          kind === "multiplier"
            ? "×"
            : kind === "percent"
              ? "%"
              : kind === "charges"
                ? Number(value) === 1
                  ? "charge"
                  : "charges"
                : "";
        const modeParam = def?.params?.find(p => p.id === "mode" && p.control === "select");
        const modeValue = modeParam ? (owner.ref.params?.mode ?? modeParam.default) : undefined;
        const modes =
          modeParam && param.id !== "mode"
            ? `<div class="ff-pop-modes" role="radiogroup" aria-label="Scaling">${modeParam.options
                .map(
                  option =>
                    `<button type="button" class="ff-mode${option === modeValue ? " is-on" : ""}" role="radio" aria-checked="${option === modeValue}" data-pop-act="mode" data-value="${esc(option)}">${esc(optionText(modeParam, option, false))}</button>`,
                )
                .join("")}</div>`
            : "";
        const slot = def?.params?.find(p => p.id === "slot" && p.control === "text");
        const slotHtml =
          kind === "charges" && slot
            ? `<label class="ff-pop-slot"><span>${esc(stripParen(fixWords(slot.label)) || "Charge slot")}</span><input type="text" value="${esc(owner.ref.params?.slot ?? slot.default ?? "")}" data-pop-slot maxlength="40"></label>`
            : "";
        return `${head}${modes}${presets ? `<div class="ff-presets" role="group" aria-label="Presets">${presets}</div>` : ""}
          ${bounded ? `<input type="range" class="ff-range" min="${param.min}" max="${param.max}" step="${step}" value="${esc(value)}" data-pop-range aria-label="${title}">` : ""}
          <div class="ff-pop-input">
            <button type="button" class="ff-step" data-pop-act="step" data-delta="-1" aria-label="Decrease">−</button>
            <span class="ff-num-box"><input type="number" class="ff-num-input" ${param.min === undefined ? "" : `min="${param.min}"`} ${param.max === undefined ? "" : `max="${param.max}"`} step="${step}" value="${esc(value)}" data-pop-input data-pop-autofocus aria-label="${title}">${unit ? `<span class="ff-unit">${unit}</span>` : ""}</span>
            <button type="button" class="ff-step" data-pop-act="step" data-delta="1" aria-label="Increase">+</button>
            <button type="button" class="ff-btn ff-btn-gold ff-apply" data-pop-act="apply">Apply</button>
          </div>
          ${slotHtml}
          <p class="ff-pop-hint">Enter applies · Esc cancels</p>`;
      }
      if (param.control === "select") {
        const options = param.options || [];
        const searchable = options.length > 12;
        const chips = options
          .map(option => {
            const color = pillColor(param, option, def);
            return `<button type="button" class="ff-opt${option === value ? " is-on" : ""}${color ? " ff-opt-tinted" : ""}" data-pop-act="choose" data-value="${esc(option)}" data-pop-nav data-forge-hay="${esc(optionText(param, option, false).toLowerCase())}"${color ? ` style="--ff-pc:${color}"` : ""} aria-pressed="${option === value}">${esc(optionText(param, option, false))}</button>`;
          })
          .join("");
        return `${head}${searchable ? `<label class="ff-search">${GLYPH.search}<input type="search" placeholder="Filter" data-pop-filter data-pop-autofocus aria-label="Filter options"></label>` : ""}<div class="ff-opts${kind === "stat" || kind === "type" || kind === "status" ? " ff-opts-grid" : ""}" role="group" aria-label="${title}">${chips}</div>`;
      }
      if (param.control === "boolean") {
        return `${head}<div class="ff-opts ff-opts-grid" role="group" aria-label="${title}">
          <button type="button" class="ff-opt${value === true ? " is-on" : ""}" data-pop-act="choose" data-value="true" data-pop-nav aria-pressed="${value === true}">Yes</button>
          <button type="button" class="ff-opt${value === true ? "" : " is-on"}" data-pop-act="choose" data-value="false" data-pop-nav aria-pressed="${value !== true}">No</button>
        </div>`;
      }
      if (kind === "list") {
        const chosen = new Set(
          String(value ?? "")
            .split(",")
            .map(part => part.trim().toLowerCase())
            .filter(Boolean),
        );
        const names = listOptions(param, def);
        const extra = String(value ?? "")
          .split(",")
          .map(part => part.trim())
          .filter(part => part && !names.some(name => name.toLowerCase() === part.toLowerCase()));
        const chips = [...names, ...extra]
          .map(name => {
            const on = chosen.has(name.toLowerCase());
            const typeKey = name.toUpperCase();
            const color = TYPE_LIST.includes(typeKey) ? typeColor(typeKey) : "";
            return `<button type="button" class="ff-opt${on ? " is-on" : ""}${color ? " ff-opt-tinted" : ""}" data-pop-act="toggle" data-value="${esc(name)}" data-pop-nav aria-pressed="${on}"${color ? ` style="--ff-pc:${color}"` : ""}>${esc(name)}</button>`;
          })
          .join("");
        return `${head}<div class="ff-opts ff-opts-grid" role="group" aria-label="${title}">${chips}</div>
          <div class="ff-pop-foot"><button type="button" class="ff-btn ff-btn-ghost" data-pop-act="clear-list">Clear</button><button type="button" class="ff-btn ff-btn-gold" data-pop-act="apply-list" data-pop-autofocus>Apply</button></div>`;
      }
      const popPresets =
        kind === "battle-effect" ? BATTLE_EFFECT_NAMES : kind === "field-effect" ? FIELD_EFFECT_NAMES : [];
      const popListId =
        kind === "move" && moveNames.length > 0
          ? "ff-pop-moves"
          : kind === "ability" && abilityNames.length > 0
            ? "ff-pop-abilities"
            : kind === "species" && speciesNames.length > 0
              ? "ff-pop-species"
              : popPresets.length > 0
                ? "ff-pop-effects"
                : "";
      const popListNames =
        kind === "move"
          ? moveNames
          : kind === "ability"
            ? abilityNames
            : kind === "species"
              ? speciesNames
              : popPresets;
      const presetChips =
        popPresets.length > 0
          ? `<div class="ff-opts ff-opts-grid" role="group" aria-label="Quick picks">${popPresets
              .map(
                name =>
                  `<button type="button" class="ff-opt${
                    String(value ?? "")
                      .trim()
                      .toLowerCase() === name.toLowerCase()
                      ? " is-on"
                      : ""
                  }" data-pop-act="choose" data-value="${esc(name)}" data-pop-nav aria-pressed="${
                    String(value ?? "")
                      .trim()
                      .toLowerCase() === name.toLowerCase()
                  }">${esc(name)}</button>`,
              )
              .join("")}</div>`
          : "";
      return `${head}${presetChips}<div class="ff-pop-input ff-pop-text"><input type="text" class="ff-text" maxlength="120" value="${esc(value ?? "")}" data-pop-input data-pop-autofocus aria-label="${title}"${popListId ? ` list="${popListId}"` : ""}><button type="button" class="ff-btn ff-btn-gold ff-apply" data-pop-act="apply">Apply</button></div>
        ${popListId ? `<datalist id="${popListId}">${popListNames.map(name => `<option value="${esc(name)}"></option>`).join("")}</datalist>` : ""}
        <p class="ff-pop-hint">Pick one above or type any name · Enter applies · Esc cancels</p>`;
    }

    function pickerPopHtml(spec) {
      const t = spec.t;
      const m = getModel();
      const head = title =>
        `<div class="ff-pop-head"><span class="ff-pop-title">${esc(title)}</span><button type="button" class="ff-icon-btn" data-pop-act="close" aria-label="Close">${GLYPH.del}</button></div>
        <label class="ff-search">${GLYPH.search}<input type="search" placeholder="Search" data-pop-filter data-pop-autofocus aria-label="Search"></label>`;
      const groupedHtml = groups =>
        `<div class="ff-pick-list">${groups
          .filter(group => group.items.length > 0)
          .map(
            group =>
              `<div class="ff-pick-group" data-pick-group><div class="ff-pick-gh"${group.color ? ` style="--ff-st:${group.color}"` : ""}>${esc(group.label)}</div>${group.items
                .map(
                  item =>
                    `<button type="button" class="ff-pick${item.on ? " is-on" : ""}" data-pop-act="pick" data-value="${esc(item.id)}" data-forge-hay="${esc(item.hay)}" data-pop-nav title="${esc(item.summary || "")}"><span class="ff-pick-t">${esc(item.title)}</span>${item.sub ? `<span class="ff-pick-s">${esc(item.sub)}</span>` : ""}</button>`,
                )
                .join("")}</div>`,
          )
          .join("")}<p class="ff-pal-empty" hidden>Nothing matches this search.</p></div>`;
      if (spec.picker === "ref") {
        const domain = domainOf(t.scope);
        const groups = [];
        for (const def of itemDefs(domain)) {
          const category = def.category || "Other";
          let group = groups.find(g => g.label === category);
          if (!group) {
            group = { label: category, items: [] };
            groups.push(group);
          }
          const title = upperFirst(renderTemplate(def.label, def.params, defaultParams(def), def, "text").out);
          const summary = fixWords(String(def.summary || "").split(/(?<=\.)\s/)[0]);
          group.items.push({
            id: def.id,
            title,
            sub: summary,
            summary,
            hay: [title, summary, category, ...(def.synonyms || [])].join(" ").toLowerCase(),
          });
        }
        return head("Add an effect") + groupedHtml(groups);
      }
      if (!m) {
        return "";
      }
      const rule = listOf(t.scope)?.[t.rule];
      if (!rule) {
        return "";
      }
      if (spec.picker === "when") {
        const groups = STATIONS.map(station => ({
          label: station.long,
          color: station.color,
          items: composableWhens()
            .filter(when => stationOf(when) === station.id)
            .map(when => ({
              id: when.id,
              title: fixWords(when.label),
              sub: when.kind === "calc" ? "Calculation" : "",
              summary: fixWords(String(when.summary || "").split(/(?<=\.)\s/)[0]),
              on: when.id === rule.when?.block,
              hay: [when.label, ...(when.synonyms || []), when.group || "", station.name].join(" ").toLowerCase(),
            })),
        }));
        return head("Pick a trigger") + groupedHtml(groups);
      }
      if (spec.picker === "cond") {
        const results = m.searchConditions("", rule.when?.block, false).results;
        const groups = [];
        for (const { def } of results) {
          const label = def.group || "Other";
          let group = groups.find(g => g.label === label);
          if (!group) {
            group = { label, items: [] };
            groups.push(group);
          }
          const title = upperFirst(renderTemplate(def.label, def.params, defaultParams(def), def, "text").out);
          const summary = fixWords(String(def.summary || "").split(/(?<=\.)\s/)[0]);
          group.items.push({
            id: def.id,
            title,
            summary,
            hay: [title, summary, label, ...(def.synonyms || [])].join(" ").toLowerCase(),
          });
        }
        groups.sort((a, b) => a.label.localeCompare(b.label));
        const depth = cb.parsePath(t.path).length;
        const groupButtons =
          depth < (cb.LIMITS?.groupDepth ?? 4)
            ? `<div class="ff-pick-groups"><span>Group:</span>${["all", "any", "not"]
                .map(
                  kind =>
                    `<button type="button" class="ff-gchip" data-pop-act="group" data-value="${kind}">${GROUP_INFO[kind].tag}</button>`,
                )
                .join("")}</div>`
            : "";
        return head("Add a condition") + groupButtons + groupedHtml(groups);
      }
      const results = m.searchEffects("", rule.when?.block, false).results.filter(({ def }) => paletteVisible(def));
      const groups = [];
      for (const { def } of results) {
        const label = groupLabel(def.paletteGroup) || def.category || "Other";
        let group = groups.find(g => g.label === label);
        if (!group) {
          group = { label, items: [] };
          groups.push(group);
        }
        const title = effectTitle(def);
        const sub = renderTemplate(def.label, def.params, defaultParams(def), def, "text").out;
        group.items.push({
          id: def.id,
          title,
          sub,
          summary: fixWords(String(def.summary || "").split(/(?<=\.)\s/)[0]),
          hay: [title, sub, def.summary || "", label, ...(def.synonyms || [])].join(" ").toLowerCase(),
        });
      }
      const when = whenDef(rule.when?.block);
      const note =
        results.length === 0
          ? `<p class="ff-pop-note">No effect fits “${esc(when ? fixWords(when.label) : "this trigger")}”. Change the trigger to unlock more effects.</p>`
          : "";
      return head("Then do…") + note + groupedHtml(groups);
    }

    function filterList(container, query) {
      let any = false;
      container.querySelectorAll("[data-forge-hay]").forEach(el => {
        const visible = matchesQuery(el.dataset.forgeHay || "", query);
        el.hidden = !visible;
        any ||= visible;
      });
      container.querySelectorAll("[data-pick-group], [data-forge-trig-group]").forEach(group => {
        group.hidden = !group.querySelector("[data-forge-hay]:not([hidden])");
      });
      const empty = container.querySelector(".ff-pal-empty");
      if (empty) {
        empty.hidden = any;
      }
    }

    function commitFromPop(value, close) {
      const pop = state.pop;
      if (!pop) {
        return;
      }
      const t = pop.spec.t;
      const param = paramOf(t);
      const coerced = coerce(param, value);
      if (coerced === null) {
        pop.el.querySelector("[data-pop-input]")?.classList.add("is-invalid");
        return;
      }
      pop.revertText = undefined;
      if (close) {
        closePopover(true);
      }
      if (JSON.stringify(coerced) !== JSON.stringify(currentValue(t))) {
        setValue(t, coerced);
      }
      if (!close && state.pop) {
        refreshPopover();
      }
    }

    function refreshPopover() {
      const pop = state.pop;
      if (!pop || pop.spec.kind !== "param") {
        return;
      }
      const focusedAttr = document.activeElement?.closest?.(".ff-pop") ? document.activeElement : null;
      const marker = focusedAttr
        ? focusedAttr.hasAttribute("data-pop-input")
          ? "[data-pop-input]"
          : focusedAttr.hasAttribute("data-pop-range")
            ? "[data-pop-range]"
            : focusedAttr.dataset.popAct
              ? `[data-pop-act="${focusedAttr.dataset.popAct}"]${focusedAttr.dataset.delta ? `[data-delta="${focusedAttr.dataset.delta}"]` : ""}${focusedAttr.dataset.value ? `[data-value="${CSS.escape(focusedAttr.dataset.value)}"]` : ""}`
              : null
        : null;
      pop.el.innerHTML = paramPopHtml(pop.spec.t);
      const anchor = document.querySelector(pop.anchorSel);
      pop.revertText = anchor?.querySelector(".ff-pill-v")?.textContent;
      placePopover();
      const again = marker ? pop.el.querySelector(marker) : null;
      (again || pop.el.querySelector("[data-pop-input]"))?.focus({ preventScroll: true });
    }

    function onPopClick(event) {
      const button = event.target.closest("[data-pop-act]");
      const pop = state.pop;
      if (!button || !pop) {
        return;
      }
      event.preventDefault();
      const act = button.dataset.popAct;
      const value = button.dataset.value;
      const t = pop.spec.t;
      switch (act) {
        case "close":
          closePopover(true);
          break;
        case "preset":
          commitFromPop(Number(value), true);
          break;
        case "choose":
          commitFromPop(paramOf(t)?.control === "boolean" ? value === "true" : value, true);
          break;
        case "apply": {
          const input = pop.el.querySelector("[data-pop-input]");
          const slotInput = pop.el.querySelector("[data-pop-slot]");
          if (slotInput) {
            applySlot(slotInput.value);
          }
          commitFromPop(input ? input.value : "", true);
          break;
        }
        case "step": {
          const param = paramOf(t);
          const input = pop.el.querySelector("[data-pop-input]");
          const step = param?.step ?? (param?.integer ? 1 : 0.05);
          const base = Number(input?.value);
          commitFromPop(
            (Number.isFinite(base) ? base : Number(param?.default ?? 0)) + step * Number(button.dataset.delta),
            false,
          );
          break;
        }
        case "mode": {
          const owner = ownerOf(t);
          if (owner) {
            owner.ref.params = { ...(owner.ref.params || {}), mode: value };
            state.pulses.set(pillId(t, "mode"), performance.now());
            emit(t.scope, "param", owner.rule?.key ? [owner.rule.key] : []);
            refreshPopover();
          }
          break;
        }
        case "toggle": {
          const on = !button.classList.contains("is-on");
          button.classList.toggle("is-on", on);
          button.setAttribute("aria-pressed", String(on));
          break;
        }
        case "clear-list":
          pop.el.querySelectorAll('[data-pop-act="toggle"].is-on').forEach(chip => {
            chip.classList.remove("is-on");
            chip.setAttribute("aria-pressed", "false");
          });
          break;
        case "apply-list": {
          const names = [...pop.el.querySelectorAll('[data-pop-act="toggle"].is-on')].map(chip => chip.dataset.value);
          commitFromPop(names.join(", "), true);
          break;
        }
        case "pick":
          pickFromPop(pop.spec, value);
          break;
        case "group": {
          const spec = pop.spec;
          closePopover();
          addGroup(spec.t, value);
          break;
        }
      }
    }

    function applySlot(raw) {
      const t = state.pop?.spec.t;
      const owner = t ? ownerOf(t) : null;
      const slotDef = owner?.def?.params?.find(p => p.id === "slot");
      if (!owner || !slotDef) {
        return;
      }
      const value = String(raw || "").trim() || String(slotDef.default ?? "default");
      if (value !== (owner.ref.params?.slot ?? slotDef.default)) {
        owner.ref.params = { ...(owner.ref.params || {}), slot: value.slice(0, 40) };
      }
    }

    function pickFromPop(spec, id) {
      closePopover();
      const t = spec.t;
      if (spec.picker === "when") {
        setWhen(t.scope, t.rule, id);
      } else if (spec.picker === "cond") {
        addCondition(t, id);
      } else if (spec.picker === "effect") {
        appendEffect(t.scope, t.rule, id);
      } else if (spec.picker === "ref") {
        addRef(t.scope, id);
      }
    }

    function onPopInput(event) {
      const pop = state.pop;
      if (!pop) {
        return;
      }
      const el = event.target;
      if (el.hasAttribute("data-pop-filter")) {
        filterList(pop.el, el.value);
        return;
      }
      if (el.hasAttribute("data-pop-range")) {
        const input = pop.el.querySelector("[data-pop-input]");
        if (input) {
          input.value = el.value;
        }
        livePreview(el.value);
      } else if (el.hasAttribute("data-pop-input")) {
        el.classList.remove("is-invalid");
        const range = pop.el.querySelector("[data-pop-range]");
        if (range && el.value !== "") {
          range.value = el.value;
        }
        livePreview(el.value);
      }
    }

    function livePreview(raw) {
      const pop = state.pop;
      const t = pop?.spec.t;
      const param = t ? paramOf(t) : null;
      const value = coerce(param, raw);
      if (value === null) {
        return;
      }
      const anchor = document.querySelector(pop.anchorSel);
      const target = anchor?.querySelector(".ff-pill-v");
      if (!target) {
        return;
      }
      if (t.part === "chance") {
        target.textContent = value < 100 ? `${value}% chance` : "100%";
        return;
      }
      const owner = ownerOf(t);
      const fine = anchor.classList.contains("ff-pill-sm");
      let word = valueText(param, value, owner?.def, "", !fine);
      if (pop.revertText && !/[%×]$/.test(pop.revertText)) {
        word = word.replace(/[%×]$/, "");
      }
      target.textContent = fine ? upperFirst(word) : word;
    }

    function onPopChange(event) {
      const el = event.target;
      if (el.hasAttribute("data-pop-range")) {
        commitFromPop(el.value, false);
      } else if (el.hasAttribute("data-pop-slot")) {
        applySlot(el.value);
        const t = state.pop?.spec.t;
        const owner = t ? ownerOf(t) : null;
        if (t) {
          emit(t.scope, "param", owner?.rule?.key ? [owner.rule.key] : []);
        }
      }
    }

    function onPopKeydown(event) {
      const pop = state.pop;
      if (!pop) {
        return;
      }
      const el = event.target;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closePopover(true);
        return;
      }
      if (event.key === "Enter") {
        if (el.hasAttribute("data-pop-input")) {
          event.preventDefault();
          const slotInput = pop.el.querySelector("[data-pop-slot]");
          if (slotInput) {
            applySlot(slotInput.value);
          }
          commitFromPop(el.value, true);
          return;
        }
        if (el.hasAttribute("data-pop-slot")) {
          event.preventDefault();
          applySlot(el.value);
          commitFromPop(pop.el.querySelector("[data-pop-input]")?.value ?? currentValue(pop.spec.t), true);
          return;
        }
        if (el.hasAttribute("data-pop-filter")) {
          event.preventDefault();
          const first = pop.el.querySelector("[data-pop-nav]:not([hidden])");
          first?.click();
          return;
        }
      }
      if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        if (
          el.matches("input[type=range], input[type=number], input[type=text]")
          && !(el.hasAttribute("data-pop-filter") && event.key === "ArrowDown")
        ) {
          return;
        }
        const items = [...pop.el.querySelectorAll("[data-pop-nav]")].filter(
          item => !item.hidden && !item.closest("[hidden]"),
        );
        if (items.length === 0) {
          return;
        }
        event.preventDefault();
        const index = items.indexOf(el);
        const forward = event.key === "ArrowDown" || event.key === "ArrowRight";
        const next = index === -1 ? items[0] : items[(index + (forward ? 1 : -1) + items.length) % items.length];
        next.focus();
        next.scrollIntoView?.({ block: "nearest" });
      }
      if (event.key === "Tab") {
        const focusables = [...pop.el.querySelectorAll("button:not([disabled]), input")].filter(
          item => !item.closest("[hidden]"),
        );
        if (focusables.length === 0) {
          return;
        }
        const first = focusables[0];
        const last = focusables.at(-1);
        if (event.shiftKey && el === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && el === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    function onDocumentPointer(event) {
      const pop = state.pop;
      if (!pop) {
        return;
      }
      if (pop.el.contains(event.target)) {
        return;
      }
      const anchor = document.querySelector(pop.anchorSel);
      if (anchor?.contains(event.target)) {
        return;
      }
      closePopover();
    }

    // ---- palette DOM filtering ----

    function applyPaletteFilter(root, domain) {
      const ps = palState(domain);
      const list = root.querySelector('[data-forge-list="effects"]');
      if (!list) {
        return;
      }
      let any = false;
      list.querySelectorAll(".ff-tile").forEach(tile => {
        const groups = (tile.dataset.forgeGroups || "").split(" ");
        const visible =
          matchesQuery(tile.dataset.forgeHay || "", ps.query) && (ps.group === "all" || groups.includes(ps.group));
        tile.hidden = !visible;
        any ||= visible;
      });
      const empty = list.querySelector(".ff-pal-empty");
      if (empty) {
        empty.hidden = any;
      }
    }

    function applyDonorFilter(root, domain) {
      const ps = palState(domain);
      const list = root.querySelector('[data-forge-list="donors"]');
      if (!list) {
        return;
      }
      let any = false;
      list.querySelectorAll(".ff-donor").forEach(donor => {
        const visible =
          matchesQuery(donor.dataset.forgeHay || "", ps.donorQuery)
          && (ps.donorFilter === "all" || ps.donorFilter === donor.dataset.forgeKind);
        donor.hidden = !visible;
        any ||= visible;
      });
      const empty = list.querySelector(".ff-pal-empty");
      if (empty) {
        empty.hidden = any;
      }
    }

    // ---- event handlers ----

    function select(scope, ruleIndex) {
      const list = listOf(scope);
      if (!Array.isArray(list) || !list[ruleIndex]) {
        return false;
      }
      state.selection = { scope, ruleIndex };
      rerender();
      requestAnimationFrame(() => {
        const card = document.querySelector(
          `.ff-card[data-forge-act="select-rule"][data-forge-scope="${CSS.escape(scope)}"][data-forge-rule="${ruleIndex}"]`,
        );
        card?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
      });
      return true;
    }

    function handleClick(event) {
      const el = event.target?.closest?.("[data-forge-act]");
      if (!el || el.disabled) {
        return false;
      }
      const act = el.dataset.forgeAct;
      const t = readTarget(el);
      switch (act) {
        case "pill": {
          if (state.pop && state.pop.anchorSel === anchorSelector(el)) {
            closePopover(true);
            return true;
          }
          if (t.rule >= 0 && domainOf(t.scope) === "rules") {
            state.selection = { scope: t.scope, ruleIndex: t.rule };
          }
          openPopover({ kind: "param", t }, el);
          return true;
        }
        case "open-picker": {
          if (state.pop && state.pop.anchorSel === anchorSelector(el)) {
            closePopover(true);
            return true;
          }
          openPopover({ kind: "picker", picker: el.dataset.forgePicker, t }, el);
          return true;
        }
        case "select-rule": {
          if (event.target.closest("button, input, select, textarea, a")) {
            return true;
          }
          const already = state.selection?.scope === t.scope && state.selection.ruleIndex === t.rule;
          state.selection = { scope: t.scope, ruleIndex: t.rule };
          if (!already) {
            rerender();
          }
          return true;
        }
        case "rule-up":
        case "rule-down":
        case "rule-dup":
        case "rule-del":
          closePopover();
          ruleTool(act, t);
          return true;
        case "ref-up":
        case "ref-down":
        case "ref-dup":
        case "ref-del":
          closePopover();
          refTool(act, t);
          return true;
        case "cond-del":
        case "cond-up":
        case "cond-down":
          closePopover();
          conditionTool(act, t);
          return true;
        case "effect-del":
        case "effect-up":
        case "effect-down":
          closePopover();
          effectTool(act, t);
          return true;
        case "group-kind": {
          const owner = ownerOf({ ...t, part: "rule" });
          if (owner?.rule && cb.setGroupKind(owner.rule, cb.parsePath(t.path), el.dataset.forgeKind)) {
            emit(t.scope, "group-kind", [owner.rule.key]);
          }
          return true;
        }
        case "set-when":
          state.triggerOpen = false;
          setWhen(t.scope, t.rule, el.dataset.forgeId);
          return true;
        case "toggle-trigger":
          state.triggerOpen = !state.triggerOpen;
          rerender();
          if (state.triggerOpen) {
            document.querySelector('[data-forge-focus="insp-when-q"]')?.focus({ preventScroll: true });
          }
          return true;
        case "add-rule":
          addBlankRule(t.scope);
          return true;
        case "add-effect": {
          const scope = t.scope;
          addRuleForEffect(scope, el.dataset.forgeId, null);
          return true;
        }
        case "add-ref":
          addRef(t.scope, el.dataset.forgeId);
          return true;
        case "station-filter": {
          const id = el.dataset.forgeStation;
          if (state.stationFilter.get(t.scope) === id) {
            state.stationFilter.delete(t.scope);
          } else {
            state.stationFilter.set(t.scope, id);
          }
          rerender();
          return true;
        }
        case "more-toggle": {
          const key = el.dataset.forgeKey;
          if (state.expanded.has(key)) {
            state.expanded.delete(key);
          } else {
            state.expanded.add(key);
          }
          rerender();
          return true;
        }
        case "palette-tab": {
          const ps = palState(domainOf(t.scope));
          ps.tab = el.dataset.forgeTab;
          rerender();
          return true;
        }
        case "palette-group": {
          const domain = domainOf(t.scope);
          const ps = palState(domain);
          ps.group = el.dataset.forgeGroup;
          const root = el.closest(".ff-palette");
          root?.querySelectorAll('[data-forge-act="palette-group"]').forEach(chip => {
            const on = chip.dataset.forgeGroup === ps.group;
            chip.classList.toggle("is-on", on);
            chip.setAttribute("aria-pressed", String(on));
          });
          if (root) {
            applyPaletteFilter(root, domain);
          }
          return true;
        }
        case "donor-filter": {
          const domain = domainOf(t.scope);
          const ps = palState(domain);
          ps.donorFilter = el.dataset.forgeFilter;
          const root = el.closest(".ff-palette");
          root?.querySelectorAll('[data-forge-act="donor-filter"]').forEach(chip => {
            const on = chip.dataset.forgeFilter === ps.donorFilter;
            chip.classList.toggle("is-on", on);
            chip.setAttribute("aria-pressed", String(on));
          });
          if (root) {
            applyDonorFilter(root, domain);
          }
          return true;
        }
        case "donor-toggle": {
          const ps = palState(domainOf(t.scope));
          const id = el.dataset.forgeDonor;
          const open = !ps.open.has(id);
          if (open) {
            ps.open.add(id);
          } else {
            ps.open.delete(id);
          }
          const section = el.closest(".ff-donor");
          section?.classList.toggle("is-open", open);
          el.setAttribute("aria-expanded", String(open));
          const body = section?.querySelector(".ff-donor-body");
          if (body) {
            body.hidden = !open;
          }
          return true;
        }
        case "donor-add":
        case "donor-all": {
          copyFromDonor(t.scope, el.dataset.forgeDonor, act === "donor-all" ? null : Number(el.dataset.forgeIndex));
          return true;
        }
        case "ctl-set": {
          const param = paramOf({ ...t, param: el.dataset.forgeParam });
          const raw = el.dataset.forgeValue;
          const value = coerce(param, param?.control === "boolean" ? raw === "true" : raw);
          if (value !== null) {
            setValue({ ...t, param: el.dataset.forgeParam }, value);
          }
          return true;
        }
        case "ctl-list": {
          const target = { ...t, param: el.dataset.forgeParam };
          const name = el.dataset.forgeValue;
          const parts = String(currentValue(target) ?? "")
            .split(",")
            .map(part => part.trim())
            .filter(Boolean);
          const at = parts.findIndex(part => part.toLowerCase() === name.toLowerCase());
          if (at >= 0) {
            parts.splice(at, 1);
          } else {
            parts.push(name);
          }
          setValue(target, parts.join(", "));
          return true;
        }
      }
      return false;
    }

    function copyFromDonor(scope, donorId, index) {
      const domain = domainOf(scope);
      let donor = state.donorIndex.get(donorId);
      if (!donor) {
        donor = donorEntries(domain).find(entry => entry.id === donorId);
      }
      if (!donor) {
        return;
      }
      const picked = index === null ? donor.rules : [donor.rules[index]].filter(Boolean);
      if (picked.length === 0) {
        return;
      }
      if (domain === "rules") {
        insertRules(scope, picked, undefined, index === null ? "copy-rules" : "copy-rule");
        return;
      }
      const list = listOf(scope);
      if (!Array.isArray(list)) {
        return;
      }
      for (const ref of picked) {
        list.push({ block: ref.block, params: isObject(ref.params) ? clone(ref.params) : {} });
        flashKey(`ref:${scope}:${list.length - 1}`);
      }
      emit(scope, index === null ? "copy-effects" : "copy-effect", []);
    }

    function handleInput(event) {
      const el = event.target;
      if (!el?.dataset) {
        return false;
      }
      const q = el.dataset.forgeQ;
      if (q) {
        if (q === "when") {
          state.whenQuery = el.value;
          const list = el.closest(".ff-isec")?.querySelector('[data-forge-list="when"]');
          if (list) {
            filterList(list, el.value);
          }
          return true;
        }
        const domain = domainOf(el.dataset.forgeScope);
        const ps = palState(domain);
        const root = el.closest(".ff-palette");
        if (q === "effects") {
          ps.query = el.value;
          if (root) {
            applyPaletteFilter(root, domain);
          }
        } else {
          ps.donorQuery = el.value;
          if (root) {
            applyDonorFilter(root, domain);
          }
        }
        return true;
      }
      const ctl = el.dataset.forgeCtl;
      if (!ctl) {
        return false;
      }
      if (ctl === "range") {
        const box = el.parentElement?.querySelector('[data-forge-ctl="number"]');
        if (box) {
          box.value = el.value;
        }
        const t = readTarget(el);
        const param = paramOf({ ...t, param: el.dataset.forgeParam });
        const value = coerce(param, el.value);
        const pill = document.querySelector(
          `[data-forge-pill="${CSS.escape(pillId(t, el.dataset.forgeParam))}"] .ff-pill-v`,
        );
        if (pill && value !== null) {
          pill.textContent = valueText(param, value, ownerOf(t)?.def);
        }
      }
      return true;
    }

    function handleChange(event) {
      const el = event.target;
      const ctl = el?.dataset?.forgeCtl;
      if (!ctl) {
        return Boolean(el?.dataset?.forgeQ);
      }
      const t = { ...readTarget(el), param: el.dataset.forgeParam };
      const param = paramOf(t);
      const value = coerce(param, el.value);
      if (value === null) {
        el.classList.add("is-invalid");
        return true;
      }
      if (JSON.stringify(value) !== JSON.stringify(currentValue(t))) {
        setValue(t, value);
      }
      return true;
    }

    function handleKeydown(event) {
      if (state.pop && event.key === "Escape") {
        event.preventDefault();
        closePopover(true);
        return true;
      }
      const el = event.target;
      if (!el?.closest || el.closest(".ff-pop")) {
        return false;
      }
      if (el.matches?.('.ff-card[data-forge-act="select-rule"]')) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          const t = readTarget(el);
          state.selection = { scope: t.scope, ruleIndex: t.rule };
          rerender();
          const again = document.querySelector(
            `.ff-card[data-forge-act="select-rule"][data-forge-scope="${CSS.escape(t.scope)}"][data-forge-rule="${t.rule}"]`,
          );
          again?.focus({ preventScroll: true });
          return true;
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          const cards = [
            ...(el.closest(".ff-cards")?.querySelectorAll('.ff-card[data-forge-act="select-rule"]') || []),
          ];
          const index = cards.indexOf(el);
          const next = cards[index + (event.key === "ArrowDown" ? 1 : -1)];
          if (next) {
            event.preventDefault();
            next.focus();
            return true;
          }
        }
      }
      if (el.matches?.("[data-forge-ctl='number'], [data-forge-ctl='text']") && event.key === "Enter") {
        event.preventDefault();
        el.blur();
        return true;
      }
      return false;
    }

    function clearDrag() {
      state.drag = null;
      document
        .querySelectorAll(".ff-drop-ok, .ff-drop-hover, .ff-dragging")
        .forEach(el => el.classList.remove("ff-drop-ok", "ff-drop-hover", "ff-dragging"));
      document.querySelectorAll(".ff-canvas.is-drag-active, .ff-effects.is-drag-active").forEach(el => {
        el.classList.remove("is-drag-active");
      });
    }

    function handleDragStart(event) {
      const el = event.target?.closest?.("[data-forge-drag]");
      if (!el) {
        return false;
      }
      const raw = el.dataset.forgeDrag;
      const at = raw.indexOf(":");
      const kind = raw.slice(0, at);
      const rest = raw.slice(at + 1);
      let payload;
      if (kind === "donor") {
        const cut = rest.lastIndexOf(":");
        payload = { kind, donor: rest.slice(0, cut), index: Number(rest.slice(cut + 1)) };
      } else {
        payload = { kind, id: rest };
      }
      state.drag = payload;
      closePopover();
      try {
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData("text/plain", raw);
      } catch {
        // some browsers refuse custom data during synthetic drags
      }
      el.classList.add("ff-dragging");
      document.querySelectorAll(".ff-canvas, .ff-effects").forEach(area => area.classList.add("is-drag-active"));
      if (kind === "effect") {
        const stations = validStations(effectDef(payload.id));
        document.querySelectorAll(".ff-station").forEach(station => {
          station.classList.toggle("ff-drop-ok", stations.has(station.dataset.forgeStation));
        });
      } else if (kind === "donor") {
        document.querySelectorAll(".ff-station").forEach(station => station.classList.add("ff-drop-ok"));
      }
      return true;
    }

    function dropTargetOf(event) {
      const drag = state.drag;
      if (!drag) {
        return null;
      }
      const zone = event.target?.closest?.("[data-forge-drop]");
      if (!zone) {
        return null;
      }
      const type = zone.dataset.forgeDrop;
      const scope = zone.dataset.forgeScope ?? zone.closest("[data-forge-scope]")?.dataset.forgeScope;
      const domain = domainOf(scope);
      if (drag.kind === "ref") {
        return domain !== "rules" && (type === "refs" || type === "canvas") ? { zone, type, scope } : null;
      }
      if (domain !== "rules") {
        return drag.kind === "donor" && type === "refs" ? { zone, type, scope } : null;
      }
      if (type === "rule" && drag.kind === "effect") {
        return { zone, type, scope };
      }
      if (type === "rule") {
        const canvas = zone.closest('[data-forge-drop="canvas"]');
        return canvas ? { zone: canvas, type: "canvas", scope } : null;
      }
      return type === "station" || type === "canvas" ? { zone, type, scope } : null;
    }

    function handleDragOver(event) {
      const target = dropTargetOf(event);
      if (!target) {
        return false;
      }
      event.preventDefault();
      try {
        event.dataTransfer.dropEffect = "copy";
      } catch {
        // read-only in some browsers
      }
      document.querySelectorAll(".ff-drop-hover").forEach(el => {
        if (el !== target.zone) {
          el.classList.remove("ff-drop-hover");
        }
      });
      target.zone.classList.add("ff-drop-hover");
      return true;
    }

    function handleDrop(event) {
      const target = dropTargetOf(event);
      const drag = state.drag;
      if (!target || !drag) {
        clearDrag();
        return false;
      }
      event.preventDefault();
      clearDrag();
      const { scope, type, zone } = target;
      if (drag.kind === "ref") {
        addRef(scope, drag.id);
      } else if (drag.kind === "donor") {
        copyFromDonor(scope, drag.donor, drag.index);
      } else if (type === "rule") {
        appendEffect(scope, Number(zone.dataset.forgeRule), drag.id);
      } else if (type === "station") {
        addRuleForEffect(scope, drag.id, zone.dataset.forgeStation);
      } else {
        addRuleForEffect(scope, drag.id, null);
      }
      return true;
    }

    function handleDragEnd() {
      clearDrag();
      return true;
    }

    function flashNew(keys) {
      for (const key of Array.isArray(keys) ? keys : []) {
        if (typeof key === "string") {
          flashKey(key);
        }
      }
    }

    const api = {
      paletteHtml,
      rulesHtml,
      effectsHtml,
      inspectorHtml,
      selection: () => (state.selection ? { ...state.selection } : null),
      select,
      problems,
      sentence,
      flashNew,
      handleClick,
      handleInput,
      handleChange,
      handleKeydown,
      handleDragStart,
      handleDragOver,
      handleDrop,
      handleDragEnd,
      closePopover: () => closePopover(false),
    };

    active = { onDocumentPointer, placePopover, clearDrag };
    installGlobals();
    return api;
  }

  window.erItemForge = { create };
})();
