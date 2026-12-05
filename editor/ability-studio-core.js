/*
 * Ability Studio (Flow view): the shared core. One working model per ability (rules, settings, conditions,
 * chance), edits with undo, the what-if evaluator, checks ("the text says 30% but no rule uses 30%") and the
 * plain sentences built from each block's summary template.
 *
 * Everything comes from the folded studio data (`ER_DATA` shape, built in the browser by ability-studio-model.js);
 * every rule about which moment or condition fits where is asked of composition-builder.js (`whenFit`,
 * `conditionFit`), so there is one rule set. Works in the browser (window.erAbilityStudioCore) and in Node
 * (module.exports): the parts below never touch the DOM, they only build HTML strings.
 */
((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module !== null && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.erAbilityStudioCore = api;
  }
})(typeof window === "undefined" ? undefined : window, () => {
  const esc = s =>
    String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const clone = o => JSON.parse(JSON.stringify(o));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const nice = v => {
    const s = String(v)
      .replace(/^ER[ _]/, "")
      .replace(/_/g, " ");
    return /[a-z]/.test(s) ? s : cap(s.toLowerCase());
  };

  /* ---------- semantic vocab: types, statuses, stats, trigger families ---------- */
  const TYPES = {
    NORMAL: "#9fa19f",
    FIGHTING: "#ff8000",
    FLYING: "#81b9ef",
    POISON: "#9141cb",
    GROUND: "#915121",
    ROCK: "#afa981",
    BUG: "#91a119",
    GHOST: "#704170",
    STEEL: "#60a1b8",
    FIRE: "#e62829",
    WATER: "#2980ef",
    GRASS: "#3fa129",
    ELECTRIC: "#fac000",
    PSYCHIC: "#ef4179",
    ICE: "#3dcef3",
    DRAGON: "#5060e1",
    DARK: "#624d4e",
    FAIRY: "#ef70ef",
    STELLAR: "#40b5a5",
  };
  const STATUS = {
    BURN: ["BRN", "#e8663a"],
    PARALYSIS: ["PAR", "#d9a90c"],
    POISON: ["PSN", "#a54cd6"],
    TOXIC: ["TOX", "#7e2fb8"],
    SLEEP: ["SLP", "#7b8aa8"],
    FREEZE: ["FRZ", "#3bb3db"],
  };
  const STAT = {
    HP: "#5fd07a",
    ATK: "#f08a4b",
    DEF: "#f5c542",
    SPATK: "#5b8cff",
    SPDEF: "#3fc6c0",
    SPD: "#f0608a",
    ACC: "#b9c0d4",
    EVA: "#b9c0d4",
  };
  const STATN = {
    HP: "HP",
    ATK: "Attack",
    DEF: "Defense",
    SPATK: "Sp. Atk",
    SPDEF: "Sp. Def",
    SPD: "Speed",
    ACC: "Accuracy",
    EVA: "Evasion",
  };
  const GROUPS = {
    "Entry and exit": ["ENTRY", "#2aa79b"],
    Turn: ["TURN", "#7c8db5"],
    Attacking: ["ATTACK", "#e8743b"],
    "Being hit": ["DEFEND", "#4a7dff"],
    Field: ["FIELD", "#3fa129"],
    "Stat stages": ["STAGES", "#d99a1c"],
    "Move flow": ["FLOW", "#9b6dff"],
    "Damage and power": ["DAMAGE", "#e0484a"],
    Stats: ["STATS", "#e85a9b"],
    Type: ["TYPE", "#c2a01e"],
    "Cancel checks": ["PREVENT", "#64748b"],
    "Always on": ["ALWAYS", "#8b93a5"],
    Other: ["ENGINE", "#525a6e"],
  };

  /* Moments of a battle turn, used by the band strip and the what-if evaluator. */
  const STATIONS = [
    { id: "enter", label: "Enters battle", short: "ENTER" },
    { id: "start", label: "Turn starts", short: "TURN START" },
    { id: "use", label: "A move is used", short: "MOVE USED" },
    { id: "calc", label: "Damage is worked out", short: "DAMAGE CALC" },
    { id: "land", label: "The hit lands", short: "HIT LANDS" },
    { id: "ko", label: "Knock-out", short: "KNOCK-OUT" },
    { id: "end", label: "Turn ends", short: "TURN END" },
    { id: "leave", label: "Leaves battle", short: "LEAVE" },
    { id: "any", label: "Any time", short: "ANY TIME" },
  ];
  /*
   * Fallback only: where each moment sits when vocabulary.json does not carry `station` / `lane` on its WHENs yet.
   * The vocabulary is the source of truth (a lint requires `station` on every moment); this map is never extended.
   */
  const FALLBACK_STATION = {
    enter: "event.on-entry event.before-entry event.battle-start calc.double-battle-chance",
    start: "event.turn-start calc.priority calc.speed-bypass calc.redirect-move",
    use: "event.before-i-use-move event.my-move-starts calc.move-type calc.accuracy calc.incoming-accuracy calc.always-hit-check calc.move-immunity calc.ignore-type-immunity calc.ability-bypass cancel.reflect-status-move cancel.explosive-moves cancel.infiltrate",
    calc: "calc.move-power calc.outgoing-move calc.incoming-move calc.stab calc.attack-stat calc.stat-value calc.foe-stat-value calc.ally-stat-aura calc.ignore-stat-stages calc.defensive-stat-substitute calc.defensive-stat-pick calc.type-matchup calc.my-attack-matchup calc.my-type-chart-override calc.crit-stage calc.crit-multiplier calc.crit-roll cancel.crit calc.hit-count calc.max-multi-hit calc.damage-roll calc.weather-type-debuff calc.damage-dealt calc.damage-taken cancel.burn-attack-cut calc.weight cancel.one-hit-ko",
    land: "event.before-hit-lands event.after-my-hit event.after-hit event.after-taking-damage event.after-crit-taken calc.effect-chance calc.incoming-effect-chance event.after-inflicting-status event.got-status cancel.status cancel.status-immunity cancel.status-immunity-field cancel.status-type-immunity cancel.battle-effect cancel.battle-effect-immunity cancel.battle-effect-immunity-field event.item-lost cancel.item-theft calc.recoil-taken event.flinched event.after-any-move",
    ko: "event.on-ko event.faint event.on-win",
    end: "event.end-of-turn event.weather-each-turn event.berry-phase-end event.berry-eaten calc.berry-effect calc.berry-threshold cancel.berry-use calc.burn-damage calc.status-duration cancel.indirect-damage cancel.weather-damage event.wake-up",
    leave: "event.switch-out event.leave-field event.foe-switches-out cancel.forced-switch event.after-battle",
  };
  const FALLBACK_LANE = {
    me: "event.before-i-use-move event.my-move-starts event.after-my-hit event.on-ko event.on-win event.after-inflicting-status calc.priority calc.speed-bypass calc.move-type calc.accuracy calc.always-hit-check calc.move-power calc.outgoing-move calc.damage-dealt calc.stab calc.attack-stat calc.crit-stage calc.crit-multiplier calc.crit-roll calc.hit-count calc.max-multi-hit calc.effect-chance calc.my-attack-matchup calc.my-type-chart-override calc.ignore-type-immunity calc.ignore-stat-stages calc.ability-bypass calc.defensive-stat-pick calc.weather-type-debuff calc.recoil-taken cancel.infiltrate",
    foe: "event.after-hit event.after-taking-damage event.after-crit-taken event.before-hit-lands calc.redirect-move calc.incoming-accuracy calc.move-immunity calc.type-matchup calc.incoming-move calc.damage-taken calc.incoming-effect-chance calc.defensive-stat-substitute cancel.crit cancel.one-hit-ko cancel.reflect-status-move cancel.status cancel.status-immunity cancel.status-immunity-field cancel.status-type-immunity cancel.battle-effect cancel.battle-effect-immunity cancel.battle-effect-immunity-field event.got-status event.item-lost cancel.item-theft event.faint",
  };
  const invert = table => {
    const out = {};
    for (const [key, list] of Object.entries(table)) {
      for (const id of list.split(" ")) {
        out[id] = key;
      }
    }
    return out;
  };
  const fallbackStationOf = invert(FALLBACK_STATION);
  const fallbackLaneOf = invert(FALLBACK_LANE);

  const UNSET = new Set(["No", "None", "Optional", "Optional; uses the source setting", "", "UNKNOWN", "none", "NONE"]);
  const isSet = p => !UNSET.has(p.value);
  const QUIET = new Set(["move.damaging", "hit.landed-damage", "mon.protected-from-effects"]);
  const CMP = { lt: "<", lte: "≤", eq: "=", gte: "≥", gt: ">" };
  const ABBR = {
    NORMAL: "NOR",
    FIGHTING: "FIG",
    FLYING: "FLY",
    POISON: "POI",
    GROUND: "GRO",
    ROCK: "ROC",
    BUG: "BUG",
    GHOST: "GHO",
    STEEL: "STE",
    FIRE: "FIR",
    WATER: "WAT",
    GRASS: "GRA",
    ELECTRIC: "ELE",
    PSYCHIC: "PSY",
    ICE: "ICE",
    DRAGON: "DRA",
    DARK: "DAR",
    FAIRY: "FAI",
  };
  const SHORT = { HP: "HP", ATK: "ATK", DEF: "DEF", SPATK: "SPA", SPDEF: "SPD", SPD: "SPE", ACC: "ACC", EVA: "EVA" };
  const HPV = { full: 100, half: 50, low: 20 };
  const MOMENTS = {
    hit: ["A foe hits me", ["start", "use", "calc", "land"], "foe"],
    attack: ["I hit a foe", ["start", "use", "calc", "land"], "me"],
    entry: ["I enter the battle", ["enter"], null],
    end: ["The turn ends", ["end"], null],
    ko: ["I knock out a foe", ["ko"], "me"],
    faint: ["I faint", ["ko"], "foe"],
    leave: ["I switch out", ["leave"], null],
  };
  const SITS = [
    { id: "hit-c", label: "Hit", sub: "contact", sc: { moment: "hit", cat: "PHYSICAL", contact: true } },
    { id: "hit-r", label: "Hit", sub: "ranged", sc: { moment: "hit", cat: "SPECIAL", contact: false } },
    { id: "atk-c", label: "Attack", sub: "contact", sc: { moment: "attack", cat: "PHYSICAL", contact: true } },
    { id: "atk-r", label: "Attack", sub: "ranged", sc: { moment: "attack", cat: "SPECIAL", contact: false } },
    { id: "entry", label: "Enter", sub: "battle", sc: { moment: "entry" } },
    { id: "end", label: "Turn", sub: "ends", sc: { moment: "end" } },
    { id: "ko", label: "KO", sub: "a foe", sc: { moment: "ko" } },
    { id: "faint", label: "Faint", sub: "", sc: { moment: "faint" }, rare: "ko" },
    { id: "leave", label: "Leave", sub: "", sc: { moment: "leave" }, rare: "leave" },
  ];
  const FLAGS = [
    ["suppressable", "Can be suppressed", "Gastro Acid and Neutralizing Gas turn it off"],
    ["copiable", "Can be copied", "Trace, Role Play and Receiver can copy it"],
    ["replaceable", "Can be swapped", "Skill Swap and Entrainment can replace it"],
    ["ignorable", "Mold Breaker ignores it", "Attackers with Mold Breaker skip it"],
    ["bypassFaint", "Still works when fainting", "Triggers even on the hit that knocks it out"],
  ];
  const SLOTS = {
    1: ["Ability 1", "#6e97ff"],
    2: ["Ability 2", "#5bc8e8"],
    3: ["Hidden", "#a88bfa"],
    4: ["Innate", "#f5b942"],
    0: ["Other", "#8b93a5"],
  };
  const norm = s =>
    String(s)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[^\w\s%+.-]/g, "");
  const fixName = n =>
    /^[a-z_]+\.name$/.test(n)
      ? n
          .replace(/\.name$/, "")
          .split("_")
          .map(w => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ")
      : n;
  const dark = c => {
    const n = Number.parseInt(c.slice(1), 16);
    return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 165;
  };

  /**
   * Builds the studio core over the folded data `D` (ER_DATA shape).
   * opts.model: the composition-builder model (createModel); the only judge of which moment / condition fits.
   * opts.newId(): the id of a new ability (a free Ability Studio id, 20000+).
   */
  function create(D, opts = {}) {
    const model = opts.model || null;
    const S = {
      D,
      dirs: {},
      h: {},
      esc,
      clone,
      nice,
      TYPES,
      STATUS,
      STAT,
      STATN,
      GROUPS,
      STATIONS,
      MOMENTS,
      SITS,
      FLAGS,
      SLOTS,
    };
    const byId = l => Object.fromEntries(l.map(x => [x.id, x]));
    const WHEN = (S.WHEN = byId(D.whens));
    const COND = (S.COND = byId(D.conds));
    S.EFFECT = byId(D.effects);
    S.GROUP_ORDER = Object.keys(GROUPS);
    S.isSet = isSet;
    S.norm = norm;
    S.fixName = fixName;
    const whenGroup = (S.whenGroup = r => (r.when && WHEN[r.when] ? WHEN[r.when].group : "Other"));
    const whenLabel = (S.whenLabel = r => (r.when && WHEN[r.when] ? WHEN[r.when].label : r.hook || "Built-in moment"));
    const whenKind = (S.whenKind = r =>
      r.when && WHEN[r.when] ? WHEN[r.when].kind : r.hookMode === "calculation" ? "calc" : "event");

    /** Where a moment sits in the turn: { station, lane }. Read from the vocabulary; the old map is only a fallback. */
    const placeOf = id => {
      const w = id && WHEN[id];
      if (w && typeof w.station === "string") {
        return { station: w.station, lane: w.lane === "me" || w.lane === "foe" ? w.lane : "any" };
      }
      return { station: (id && fallbackStationOf[id]) || "any", lane: (id && fallbackLaneOf[id]) || "any" };
    };
    S.place = r => placeOf(r.when);
    S.whensAt = station => D.whens.filter(w => placeOf(w.id).station === station);

    /* ---------- working model ---------- */
    let UID = 0;
    const ruleSnap = r =>
      JSON.stringify({
        b: r.b,
        w: r.when,
        c: r.conds,
        ch: r.chance,
        lg: r.legacy,
        p: r.params.map(p => p.value),
      });
    /**
     * One rule of the working model, from row `idx` of ability `aid` in the folded data. `src` remembers that row (it
     * is the same index as the ability's rules in ability-components.json), `base` how it shipped, so saving can tell
     * which settings changed.
     */
    function normRule(r, aid, idx) {
      const blk = D.blocks[r.b];
      const rule = {
        uid: `r${++UID}`,
        b: r.b,
        label: r.l || null,
        when: r.w || null,
        hook: r.h || "",
        hookMode: r.hm || "",
        conds: [],
        chance: null,
        legacy: r.lg || null,
        scope: r.sc || "primitive",
        bucket: r.bk || null,
        unpack: r.u == null ? null : r.u,
        unpackDetail: r.ud || null,
        summary: r.su || null,
        src: [aid, idx],
        fixed: (r.x || []).map(x => ({ id: x[0], label: x[1], value: x[2] })),
        params: r.p.map(p => ({
          path: p[0],
          label: p[1],
          value: p[2],
          base: p[2],
          control: p[3],
          editable: !!p[4],
          opts: p[5],
          min: p[6],
          max: p[7],
          step: p[8],
          optional: !!p[9],
        })),
      };
      for (const dp of blk.ps || []) {
        const m = rule.params.find(x => x.path === dp.path);
        if (m) {
          m.did = dp.id;
          if (dp.label) {
            m.dlabel = dp.label;
          }
          if (dp.editable === false) {
            m.locked = true;
          }
        }
      }
      const flat = [];
      const push = n => (n.all ? n.all.forEach(push) : flat.push(n));
      (r.i || []).forEach(push);
      for (const n of flat) {
        if (n.block === "rng.chance") {
          rule.chance = n.params.pct;
        } else {
          rule.conds.push(clone(n));
        }
      }
      const cp = rule.params.find(p => p.path === "chance" || /^Activation chance/.test(p.label));
      if (cp) {
        rule.chanceParam = cp.path;
        const v = Number.parseFloat(cp.value);
        if (!Number.isNaN(v)) {
          rule.chance = v;
        }
      }
      rule.base = ruleSnap(rule);
      return rule;
    }
    S.normRule = normRule;
    S.ruleSnap = ruleSnap;
    S.isRuleChanged = r => !!r.unpacked || ruleSnap(r) !== r.base;
    D.abilities.forEach(a => {
      a.n = fixName(a.n);
    });
    const rawById = new Map(D.abilities.map(a => [a.id, a]));
    S.raw = id => rawById.get(id);
    const cache = new Map();
    const snap = (S.snap = a =>
      JSON.stringify({
        n: a.name,
        d: a.desc,
        f: a.flags,
        h: a.holders,
        x: a.extra || null,
        r: a.rules.map(r => ({
          b: r.b,
          w: r.when,
          c: r.conds,
          ch: r.chance,
          lg: r.legacy,
          u: r.unpacked || null,
          p: r.params.map(p => p.value),
        })),
      }));
    const flagsOf = f => ({
      bypassFaint: !!(f & 1),
      ignorable: !!(f & 2),
      suppressable: !!(f & 4),
      copiable: !!(f & 8),
      replaceable: !!(f & 16),
    });
    /** Stores a finished working ability (one of the game's, or a saved blueprint reopened) as the open state. */
    const remember = a => {
      a._orig = a.isNew ? "" : snap(a);
      a._origObj = clone(a);
      a._undo = [];
      cache.set(a.id, a);
      return a;
    };
    S.remember = remember;
    S.get = id => {
      if (cache.has(id)) {
        return cache.get(id);
      }
      const raw = rawById.get(id);
      if (!raw) {
        return null;
      }
      const a = {
        id: raw.id,
        name: fixName(raw.n),
        desc: raw.d,
        isNew: false,
        flags: flagsOf(raw.f),
        holders: raw.h.map(h => [h[0], h[1]]),
        holderCount: raw.hn,
        rules: raw.r.map((r, i) => Object.assign(normRule(r, raw.id, i), { inc: raw.id })),
      };
      a.extraHolders = raw.hn - raw.h.length;
      a.bucket = raw.bk || null;
      a.full = !!raw.full;
      return remember(a);
    };
    S.has = id => cache.has(id);
    S.flagsOf = flagsOf;
    /** The block a rule is built from. A rule may carry its own label when the block has none of its own. */
    S.block = r => (r.label ? Object.assign(Object.create(D.blocks[r.b]), { l: r.label }) : D.blocks[r.b]);
    /*
     * Whether an ability differs from how it was opened. Every change goes through S.edit / S.undo / S.revert, which
     * bump `rev`, so the answer is remembered per ability until the next change (or a new baseline in `_orig`): the
     * header and the blueprint sync ask on every render, for every ability opened so far.
     */
    let rev = 0;
    const changedMemo = new WeakMap();
    S.isChanged = a => {
      // A new ability counts as a change once it has something to save (a rule or its text), not as soon as it opens.
      if (a.isNew) {
        return a.rules.length > 0 || a.desc.trim() !== "" || !!a.extra?.count;
      }
      const m = changedMemo.get(a);
      if (m && m.rev === rev && m.orig === a._orig) {
        return m.changed;
      }
      const changed = snap(a) !== a._orig;
      changedMemo.set(a, { rev, orig: a._orig, changed });
      return changed;
    };
    S.changedIds = () => [...cache.values()].filter(S.isChanged).map(a => a.id);
    S.cached = () => [...cache.values()];

    /* ---------- state + events ---------- */
    const state = (S.state = {
      dir: "A",
      view: "home",
      open: [],
      cur: null,
      sc: {
        on: false,
        moment: "hit",
        type: "FIRE",
        cat: "PHYSICAL",
        contact: true,
        hp: "full",
        weather: "NONE",
        status: "NONE",
      },
      draft: null,
      hint: null,
      sel: null,
      flash: new Set(),
      expanded: new Set(),
      q: "",
      homeSort: "hn",
      homeDir: -1,
      homeGroup: null,
      homeState: "all",
      homeLimit: 120,
    });
    const subs = [];
    S.on = fn => subs.push(fn);
    S.emit = () => subs.forEach(fn => fn());
    /** The ability the workspace shows: the AI draft preview while one is running, otherwise the real one. */
    S.ab = () =>
      state.draft && state.draft.id === state.cur ? state.draft.view : state.cur == null ? null : S.get(state.cur);
    S.realAb = () => (state.cur == null ? null : S.get(state.cur));
    S.select = uid => {
      state.sel = state.sel === uid ? null : uid;
      S.emit();
    };
    S.findRule = uid => {
      const a = S.ab();
      return a?.rules.find(r => r.uid === uid);
    };
    const flashFor = keys => {
      keys.forEach(k => state.flash.add(k));
      setTimeout(() => keys.forEach(k => state.flash.delete(k)), 950);
    };

    /* ---------- edits + undo ---------- */
    let lastKey = null;
    const editable = a => ({
      name: a.name,
      desc: a.desc,
      flags: clone(a.flags),
      holders: clone(a.holders),
      holderCount: a.holderCount,
      extra: a.extra ? clone(a.extra) : null,
      rules: clone(a.rules),
    });
    /** All changes go through here: fn mutates the ability; `key` merges rapid edits (a slider drag) into one undo step. */
    S.edit = (fn, opt = {}) => {
      if (state.draft) {
        return;
      }
      const a = S.realAb();
      if (!a) {
        return;
      }
      if (!opt.key || opt.key !== lastKey) {
        a._undo.push(JSON.stringify(editable(a)));
        if (a._undo.length > 80) {
          a._undo.shift();
        }
      }
      lastKey = opt.key || null;
      fn(a);
      rev++;
      if (opt.flash) {
        flashFor(opt.flash);
      }
      S.emit();
    };
    S.endEditRun = () => {
      lastKey = null;
    };
    S.undo = () => {
      const a = S.realAb();
      if (!a || a._undo.length === 0 || state.draft) {
        return false;
      }
      Object.assign(a, JSON.parse(a._undo.pop()));
      rev++;
      lastKey = null;
      S.emit();
      return true;
    };
    S.revert = id => {
      const a = S.get(id);
      if (a.isNew) {
        cache.delete(id);
        state.open = state.open.filter(x => x !== id);
        if (state.cur === id) {
          state.cur = state.open[0] || null;
          if (!state.cur) {
            state.view = "home";
          }
        }
      } else {
        a._undo.push(JSON.stringify(editable(a)));
        Object.assign(a, editable(a._origObj));
      }
      rev++;
      S.emit();
    };

    const ruleOf = (a, uid) => a.rules.find(r => r.uid === uid);
    /**
     * A copy (Duplicate, X + Y) is a NEW rule: same settings, conditions and chance, but no saved identity, so saving
     * gives it a key of its own. A copy of a reopened block rule keeps its blocks as the content to save.
     */
    const fresh = (rule, from) => {
      const { loaded: _saved, ...c } = rule;
      c.uid = `r${++UID}`;
      c.added = true;
      c.inc = null;
      if (from) {
        c.from = from;
      }
      flashFor([c.uid]);
      return c;
    };
    S.nodeAt = (rule, path) => {
      let n = { all: rule.conds };
      for (const k of String(path).split(".")) {
        if (k === "n") {
          n = n.not;
        } else if (n.all) {
          n = n.all[+k];
        } else if (n.any) {
          n = n.any[+k];
        }
        if (!n) {
          return null;
        }
      }
      return n;
    };
    S.ops = {
      setParam: (uid, path, value, key) =>
        S.edit(
          a => {
            const r = ruleOf(a, uid);
            const p = r.params.find(x => x.path === path);
            p.value = value;
            if (r.chanceParam === path) {
              const v = Number.parseFloat(value);
              if (!Number.isNaN(v)) {
                r.chance = v;
              }
            }
          },
          { key, flash: [`${uid}:${path}`] },
        ),
      setChance: (uid, v, key) =>
        S.edit(
          a => {
            const r = ruleOf(a, uid);
            r.chance = v;
            if (r.chanceParam) {
              r.params.find(x => x.path === r.chanceParam).value = `${v}%`;
            }
          },
          { key, flash: [`${uid}:chance`] },
        ),
      setWhen: (uid, id) =>
        S.edit(
          a => {
            ruleOf(a, uid).when = id;
          },
          { flash: [`${uid}:when`] },
        ),
      setCondParam: (uid, path, pid, value, key) =>
        S.edit(
          a => {
            const r = ruleOf(a, uid);
            const n = S.nodeAt(r, path);
            const old = n.params[pid];
            n.params[pid] = value;
            if (pid === "type") {
              const p = r.params.find(x => x.value === old && /type/i.test(x.label));
              if (p) {
                p.value = value;
              }
            }
          },
          { key, flash: [`${uid}:c${path}`] },
        ),
      /** Adds a ready-made condition (used when a block is dragged or copied from another rule). */
      addCondNode: (uid, node) =>
        S.edit(
          a => {
            ruleOf(a, uid).conds.push(clone(node));
          },
          { flash: [`${uid}:c${S.findRule(uid).conds.length}`] },
        ),
      /** Moves the condition at top-level index `idx` of one rule to another rule of the same ability. */
      moveCond: (fromUid, idx, toUid) =>
        S.edit(
          a => {
            const f = ruleOf(a, fromUid);
            const t = ruleOf(a, toUid);
            if (!f || !t || f === t) {
              return;
            }
            const [n] = f.conds.splice(idx, 1);
            if (n) {
              t.conds.push(n);
            }
          },
          { flash: [`${toUid}:c${S.findRule(toUid).conds.length}`] },
        ),
      addCond: (uid, id) =>
        S.edit(
          a => {
            const r = ruleOf(a, uid);
            const def = COND[id];
            const params = {};
            for (const p of def.params) {
              params[p.id] = p.default;
            }
            r.conds.push({ block: id, params });
          },
          { flash: [`${uid}:c${S.findRule(uid).conds.length}`] },
        ),
      delCond: (uid, path) =>
        S.edit(a => {
          const r = ruleOf(a, uid);
          const parts = String(path).split(".");
          if (parts.length === 1 || (parts.length === 2 && parts[1] === "n")) {
            r.conds.splice(+parts[0], 1);
          } else {
            const par = S.nodeAt(r, parts.slice(0, -1).join("."));
            (par.any || par.all).splice(+parts.at(-1), 1);
          }
        }),
      toggleNot: (uid, path) =>
        S.edit(
          a => {
            const r = ruleOf(a, uid);
            const i = +String(path).split(".")[0];
            const n = r.conds[i];
            r.conds[i] = n.not ? n.not : { not: n };
          },
          { flash: [`${uid}:c${String(path).split(".")[0]}`] },
        ),
      delRule: uid =>
        S.edit(a => {
          a.rules = a.rules.filter(r => r.uid !== uid);
        }),
      dupRule: uid =>
        S.edit(a => {
          const i = a.rules.findIndex(r => r.uid === uid);
          a.rules.splice(i + 1, 0, fresh(clone(a.rules[i])));
        }),
      moveRule: (uid, toIndex) =>
        S.edit(a => {
          const i = a.rules.findIndex(r => r.uid === uid);
          if (i < 0) {
            return;
          }
          const [r] = a.rules.splice(i, 1);
          a.rules.splice(Math.max(0, Math.min(a.rules.length, toIndex)), 0, r);
        }),
      /** Adds a rule built from a block; settings start as a copy of how an existing ability uses it. */
      addRule: (b, at, from) => {
        let uid;
        S.edit(a => {
          const r = S.newRule(b, from);
          uid = r.uid;
          flashFor([uid]);
          a.rules.splice(at == null ? a.rules.length : at, 0, r);
        });
        return uid;
      },
      /** Copies one rule of another ability into the current one: the "X + Y" workflow. */
      copyRule: (fromId, fromUid, at) =>
        S.edit(a => {
          const src = S.get(fromId).rules.find(r => r.uid === fromUid);
          if (!src) {
            return;
          }
          a.rules.splice(at == null ? a.rules.length : at, 0, fresh(clone(src), S.get(fromId).name));
        }),
      /** Copies every rule of another ability (the "X + Y" shelf and "borrow a whole ability"). */
      copyAll: fromId =>
        S.edit(a => {
          const src = S.get(fromId);
          src.rules.forEach(r => a.rules.push(fresh(clone(r), src.name)));
        }),
      /**
       * Unpack: the rule's event gate is replaced by its plain WHEN / IF / DO blocks. `info` is what
       * compositionModel.unpackInfo() returned for this rule; saving writes `info.rule` into the composition, exactly
       * as the blueprint editor's Unpack button does.
       */
      unpack: (uid, info) =>
        S.edit(
          a => {
            const r = ruleOf(a, uid);
            r.unpacked = { rule: clone(info.rule), keepFlags: info.keepFlags ? clone(info.keepFlags) : null };
            if (info.keepFlags?.bypassFaint) {
              a.flags.bypassFaint = true;
            }
          },
          { flash: [uid] },
        ),
      setFlag: (k, v) =>
        S.edit(a => {
          a.flags[k] = v;
        }),
      setName: v =>
        S.edit(
          a => {
            a.name = v;
          },
          { key: "name" },
        ),
      setDesc: v =>
        S.edit(
          a => {
            a.desc = v;
          },
          { key: "desc" },
        ),
    };
    const sample = new Map();
    /**
     * The plainest real usage of a block, [abilityId, ruleIndex]: the starting settings of a new rule. Plain means it
     * can be moved and given conditions (Unpack works), has no conditions or built-in leftovers, no follow-up, as few
     * switches on as possible and raises rather than lowers (Intrepid Sword's "my Attack +1" before Intimidate's).
     */
    const plainness = r =>
      (r.u === 1 ? 0 : 4)
      + (r.i ? r.i.length * 2 : 0)
      + (r.lg ? 3 : 0)
      + (r.x ? 3 : 0)
      + r.p.filter(p => p[3] === "boolean" && p[2] === "Yes").length
      + r.p.filter(p => /^-\d/.test(String(p[2]))).length;
    S.sampleOf = b => {
      if (sample.size === 0) {
        const best = new Map();
        D.abilities.forEach(a =>
          a.r.forEach((r, i) => {
            const score = plainness(r);
            const was = best.get(r.b);
            if (!was || score < was[0]) {
              best.set(r.b, [score, a.id, i]);
            }
          }),
        );
        best.forEach(([, id, i], k) => sample.set(k, [id, i]));
      }
      return sample.get(b);
    };
    /** The abilities that use block `b`, one usage each: [abilityId, ruleIndex], plainest first (for "Start from"). */
    S.usagesOf = b => {
      const out = [];
      D.abilities.forEach(a => {
        const i = a.r.findIndex(r => r.b === b);
        if (i >= 0) {
          out.push([plainness(a.r[i]), a.id, i]);
        }
      });
      return out.sort((x, y) => x[0] - y[0]).map(([, id, i]) => [id, i]);
    };
    S.newRule = (b, from) => {
      const sm = from || S.sampleOf(b);
      const src = rawById.get(sm[0]);
      const r = normRule(src.r[sm[1]], sm[0], sm[1]);
      r.added = true;
      r.inc = null;
      r.from = src.n;
      return r;
    };
    /** Restarts a rule from the settings of another usage of its block (`from` = [abilityId, ruleIndex]). */
    S.ops.reseed = (uid, from) =>
      S.edit(
        a => {
          const i = a.rules.findIndex(r => r.uid === uid);
          const old = a.rules[i];
          if (!old) {
            return;
          }
          const r = S.newRule(old.b, from);
          r.uid = old.uid;
          r.when = old.when;
          a.rules[i] = r;
        },
        { flash: [uid] },
      );
    /** Puts the rule of placement `src` (see S.placements) at moment `when`; returns its uid. */
    S.ops.placeRule = (src, when) => {
      let uid = null;
      if (src.uid) {
        const rule = S.findRule(src.uid);
        if (rule && when && rule.when !== when) {
          S.ops.setWhen(src.uid, when);
        }
        return src.uid;
      }
      S.edit(a => {
        const from = src.from ? S.get(src.from[0]) : null;
        const base = from ? from.rules.find(r => r.uid === src.from[1]) : null;
        const r = base ? fresh(clone(base), from.name) : S.newRule(src.b);
        if (when && r.when !== when) {
          r.when = when;
        }
        uid = r.uid;
        flashFor([uid]);
        a.rules.push(r);
      });
      return uid;
    };
    S.newAbility = () => {
      const id = opts.newId();
      return remember({
        id,
        name: "New ability",
        desc: "",
        isNew: true,
        flags: { bypassFaint: false, ignorable: false, suppressable: true, copiable: true, replaceable: true },
        holders: [],
        holderCount: 0,
        extraHolders: 0,
        rules: [],
      });
    };
    S.openAbility = id => {
      if (!state.open.includes(id)) {
        state.open.push(id);
      }
      state.cur = id;
      state.view = "ability";
      state.draft = null;
      state.expanded.clear();
      S.emit();
    };
    S.closeAbility = id => {
      state.open = state.open.filter(x => x !== id);
      if (state.cur === id) {
        state.cur = state.open.at(-1) || null;
        if (state.cur == null) {
          state.view = "home";
        }
      }
      S.emit();
    };

    /* ---------- which moment / condition fits (composition-builder.js is the judge) ---------- */
    const NOUN = {
      move: "move",
      moveUser: "move",
      other: "other Pokémon",
      damage: "damage number",
      stat: "stat",
      stages: "stat change",
      status: "status",
      weather: "weather",
      terrain: "terrain",
      ally: "ally",
      tag: "battle effect",
      hitResult: "hit result",
      hits: "hit count",
    };
    S.NOUN = NOUN;
    const whenDef = id => model?.when(id) || WHEN[id];
    const atoms = node => {
      const out = [];
      const walk = n => {
        if (!n) {
          return;
        }
        if (n.block) {
          out.push(n);
        }
        (n.all || n.any || []).forEach(walk);
        walk(n.not);
      };
      walk(node);
      return out;
    };
    /** Why condition `node` cannot sit on a rule that runs at moment `w` (empty when it can). */
    const condWhy = (node, w) => {
      if (!w || !model) {
        return "";
      }
      for (const atom of atoms(node)) {
        const def = model.condition(atom.block);
        if (!def) {
          continue;
        }
        const fit = model.conditionFit(def, w, atom.params);
        if (!fit.ok) {
          return fit.reason;
        }
      }
      return "";
    };
    /** The moment picker's verdict: why rule `rule` cannot move to moment `id` (empty when it can). */
    S.whyWhen = (rule, id) => {
      const w = whenDef(id);
      if (!w) {
        return "Unknown moment.";
      }
      if (rule.when === id) {
        return "This rule already runs at that moment.";
      }
      if (model) {
        const fit = model.whenFit(w);
        if (!fit.ok) {
          return `“${w.label}”: ${fit.reason}.`;
        }
      }
      const kind = whenKind(rule);
      if (w.kind !== kind) {
        return kind === "calc"
          ? "This rule changes a number, so it needs a “While the game…” moment."
          : w.kind === "calc"
            ? "This rule does something when an event happens. A calculation moment can’t run it."
            : "This rule needs a moment that happens, not an always-on one.";
      }
      const bad = condWhy({ all: rule.conds }, w);
      return bad ? `A condition of this rule ${bad}.` : "";
    };
    /** Why condition `node` (or a new condition `{ block }`) cannot go onto `rule` (empty when it can). */
    S.whyCond = (rule, node) => {
      if (rule.building) {
        return "This rule is still being assembled.";
      }
      if (!rule.unpacked && rule.unpack !== 1) {
        return "Its trigger is built into the game, so it can’t take a new condition yet.";
      }
      const def = node.block && model ? model.condition(node.block) : null;
      if (def && model) {
        const fit = model.conditionFit(def, undefined, node.params);
        if (!fit.ok) {
          return `This condition ${fit.reason}.`;
        }
      }
      const w = rule.when && whenDef(rule.when);
      const bad = condWhy(node, w);
      return bad ? `This condition ${bad}.` : "";
    };

    /* ---------- where a rule can go on the turn board ---------- */
    /** The rule a placement is about: `{ b }` a new rule of block b, `{ from: [abilityId, uid] }` a copy of another
     * ability's rule, `{ uid }` a rule of the open ability (moved to another moment). */
    const sourceRule = src =>
      src.uid
        ? S.findRule(src.uid)
        : src.from
          ? S.get(src.from[0])?.rules.find(r => r.uid === src.from[1]) || null
          : src.b != null && S.sampleOf(src.b)
            ? S.newRule(src.b)
            : null;
    S.sourceRule = sourceRule;
    /** Would the rule save with its moment moved to `when`? (the save path's own answer, when it is installed) */
    const savesAt = (rule, when) => {
      if (!S.toBlueprint) {
        return "";
      }
      const { loaded: _saved, ...copy } = clone(rule);
      const trial = { ...copy, when, added: true, inc: null };
      const { problems } = S.toBlueprint(
        { id: 29999, name: "Trial", desc: "Trial text", isNew: true, flags: {}, rules: [trial], extra: null },
        29999,
      );
      return (problems[0] || "").replace(/^Rule \d+:\s*/, "");
    };
    /**
     * Why rule `rule` can't move to moment `id` (empty when it can): a moment of its own, a moment the block builder
     * can't run (composition-builder's whenFit), a built-in trigger that can't be taken apart, the moment's own rules
     * (S.whyWhen), and finally the save itself.
     */
    S.whyMove = (rule, id) => {
      if (rule.when === id) {
        return "";
      }
      const label = whenLabel(rule);
      if (!rule.when || !WHEN[rule.when]) {
        return `It has a moment of its own (“${label}”), so it stays there.`;
      }
      const w = whenDef(id);
      const fit = w && model ? model.whenFit(w) : { ok: !!w?.composable, reason: "" };
      if (!fit.ok) {
        return `Only effects made for “${w ? w.label : id}” run there: a rule can’t be moved onto it yet${fit.reason ? ` (${fit.reason})` : ""}.`;
      }
      if (!rule.unpacked && rule.unpack !== 1) {
        return `Its trigger is built into the game${typeof rule.unpack === "string" ? ` (${rule.unpack})` : ""}, so it only runs at “${label}”.`;
      }
      return S.whyWhen(rule, id) || savesAt(rule, id);
    };
    /**
     * For every moment of the turn (STATIONS): can the rule go there? { ok, when, home, why }. A rule always fits its
     * own moment; another moment needs one of the moments the block builder can run (composition-builder's whenFit),
     * a rule whose built-in trigger can be taken apart (Unpack), and a save that works.
     */
    S.placements = src => {
      const rule = sourceRule(src);
      const out = {};
      if (!rule) {
        return out;
      }
      const home = placeOf(rule.when).station;
      for (const st of STATIONS) {
        if (st.id === home) {
          out[st.id] = { ok: true, when: rule.when, home: true, why: "" };
          continue;
        }
        const free = D.whens.filter(
          w => placeOf(w.id).station === st.id && (model ? model.whenFit(w).ok : w.composable),
        );
        if (free.length === 0 || !rule.when || !WHEN[rule.when] || (!rule.unpacked && rule.unpack !== 1)) {
          out[st.id] = {
            ok: false,
            why:
              free.length === 0 && rule.when && WHEN[rule.when] && (rule.unpacked || rule.unpack === 1)
                ? "Only effects made for this moment go here: none of its moments can take a moved rule yet."
                : S.whyMove(rule, free[0]?.id || "") || "It can’t go here.",
          };
          continue;
        }
        let why = "";
        let when = null;
        for (const w of free) {
          const bad = S.whyMove(rule, w.id);
          if (!bad) {
            when = w.id;
            break;
          }
          why = why || bad;
        }
        out[st.id] = when
          ? { ok: true, when, home: false, why: "" }
          : { ok: false, why: why || "No moment here can run it." };
      }
      return out;
    };

    /* ---------- value tokens ---------- */
    const tchip = (S.h.tchip = (t, attr = "") => {
      const k = String(t).toUpperCase();
      const c = TYPES[k];
      return c
        ? `<span class="tchip${dark(c) ? " dk" : ""}" style="background:${c}" ${attr}>${esc(k)}</span>`
        : `<span class="tchip ol" ${attr}>${esc(nice(t))}</span>`;
    });
    /** Turns a raw value ("WATER", "BURN, POISON", "+1", "1.5x", "30%") into its badge / coloured text. */
    const valHtml = (S.h.val = v => {
      const s = String(v);
      const parts = s.split(/,\s*/);
      if (parts.length > 1 && parts.every(x => TYPES[x] || STATUS[x] || STAT[x] || /^[A-Z][A-Z _]+$/.test(x))) {
        return parts.map(valHtml).join(" ");
      }
      if (TYPES[s]) {
        return tchip(s);
      }
      if (STATUS[s]) {
        return `<span class="tchip" style="background:${STATUS[s][1]}">${STATUS[s][0]}</span>`;
      }
      if (STAT[s]) {
        return `<span style="color:${STAT[s]}">${STATN[s]}</span>`;
      }
      if (/^[+-]\d+$/.test(s)) {
        return `<span class="${s[0] === "+" ? "up" : "down"}">${s[0] === "+" ? "▲" : "▼"} ${s.slice(1)}</span>`;
      }
      if (/^[\d.]+x$/.test(s)) {
        return `×${+Number.parseFloat(s).toFixed(3)}`;
      }
      if (s === "NONE") {
        return "none";
      }
      if (s === "ANY") {
        return "any";
      }
      return esc(nice(s));
    });
    /** Settings that the IF column already shows as conditions. */
    const condShaped = (rule, p) =>
      (rule.conds.length > 0 || rule.legacy)
      && (/^(filter|hitFilter)\./.test(p.path)
        || /^(Type|Move Type|Require contact|Only non-contact moves|Require a critical hit|Required target volatile effect)$/.test(
          p.label,
        ));
    S.condShaped = condShaped;
    /* ---------- WHEN / IF / CHANCE / DO ---------- */
    S.h.when = (rule, tag = "button") => {
      const g = whenGroup(rule);
      const m = GROUPS[g] || GROUPS.Other;
      const k = whenKind(rule);
      const cls =
        "wh"
        + (k === "calc" ? " calc" : "")
        + (state.flash.has(`${rule.uid}:when`) ? " flash" : "")
        + (S.isMark(rule.uid, "when") ? " new" : "");
      return tag === "button"
        ? `<button type="button" class="${cls}" data-act="when" data-rule="${rule.uid}" title="${esc(g)} · ${k === "calc" ? "runs while the game works out a number" : "runs when this happens"}"><i class="g" style="background:${m[1]}"></i>${esc(whenLabel(rule))}</button>`
        : `<span class="${cls}"><i class="g" style="background:${m[1]}"></i>${esc(whenLabel(rule))}</span>`;
    };
    const whoWord = (v, rule) =>
      v === "holder"
        ? "I"
        : v === "ally"
          ? "my ally"
          : whenGroup(rule) === "Being hit"
            ? "the attacker"
            : whenGroup(rule) === "Attacking"
              ? "the target"
              : "the other Pokémon";
    const condVal = (pid, v) => {
      if (pid === "cmp") {
        return CMP[v] || v;
      }
      if (pid === "status" && v === "NONE") {
        return "no status";
      }
      if (pid === "status" && v === "ANY") {
        return "any status";
      }
      if (pid === "weather" && v === "NONE") {
        return "no weather";
      }
      if (pid === "terrain" && v === "NONE") {
        return "no terrain";
      }
      if (pid === "ratio") {
        return `${Math.round(v * 100)}%`;
      }
      if (pid === "flag") {
        return nice(String(v).replace(/_MOVE$/, "")).toLowerCase();
      }
      if (typeof v === "boolean") {
        return v ? "yes" : "no";
      }
      return valHtml(v);
    };
    /** One condition atom as text with clickable value tokens. `path` addresses it inside rule.conds. */
    function atomHtml(rule, node, path, ro) {
      const def = COND[node.block];
      if (!def) {
        return esc(nice(node.block.replace(/^[a-z]+\./, "").replace(/-/g, " ")));
      }
      const tok = (pid, text) =>
        ro
          ? `<span class="tok ro">${text}</span>`
          : `<button type="button" class="tok" data-act="cparam" data-rule="${rule.uid}" data-cpath="${path}" data-pid="${pid}">${text}</button>`;
      const P = node.params || {};
      if ((node.block === "move.flag" || node.block === "move.inherent-flag") && P.flag === "MAKES_CONTACT") {
        return `The move makes ${tok("flag", "contact")}`;
      }
      if (node.block === "move.flag" || node.block === "move.inherent-flag") {
        return `The move is a ${tok("flag", condVal("flag", P.flag))} move`;
      }
      let out = "";
      let rest = def.label;
      let m = rest.match(/\{(\w+)\}/);
      while (m) {
        const before = rest.slice(0, m.index);
        let after = rest.slice(m.index + m[0].length);
        const pid = m[1];
        const v = P[pid];
        let text;
        if (pid === "who" || def.whoParam === pid) {
          text = whoWord(v, rule);
          if (v === "holder") {
            if (after.startsWith("'s ")) {
              text = "My";
              after = after.slice(2);
            } else {
              after = after
                .replace(/^ is /, " am ")
                .replace(/^ has /, " have ")
                .replace(/^ holds /, " hold ");
            }
          }
          if (!out && !before) {
            text = cap(text);
          }
        } else {
          text = v == null ? "…" : condVal(pid, v);
        }
        out += esc(before) + tok(pid, text);
        rest = after;
        m = rest.match(/\{(\w+)\}/);
      }
      // Settings the sentence template doesn't mention (e.g. which direction a stat moved) still need to be visible.
      const extra = def.params
        .filter(
          pd =>
            !def.label.includes(`{${pd.id}}`)
            && !["rounding", "effective", "key"].includes(pd.id)
            && P[pd.id] != null
            && P[pd.id] !== "any",
        )
        .map(pd => tok(pd.id, condVal(pd.id, P[pd.id])));
      return out + esc(rest) + (extra.length > 0 ? ` <span class="dim">·</span> ${extra.join(" ")}` : "");
    }
    function groupHtml(rule, node, path, ro) {
      const list = node.any || node.all;
      const word = node.any ? "or" : "and";
      const parts = list.map((n, i) =>
        n.block
          ? atomHtml(rule, n, `${path}.${i}`, ro)
          : n.not?.block
            ? `<span class="not">NOT</span> ${atomHtml(rule, n.not, `${path}.${i}.n`, ro)}`
            : n.not
              ? `<span class="not">NOT</span> (${groupHtml(rule, n.not, `${path}.${i}.n`, ro)})`
              : `(${groupHtml(rule, n, `${path}.${i}`, ro)})`,
      );
      // "The weather is Sunny or The weather is Rain or …" reads as one clause: "The weather is any of Sunny · Rain".
      if (list.length > 2 && list.every(n => n.block && n.block === list[0].block)) {
        let pre = parts[0];
        for (const h of parts) {
          let k = 0;
          while (k < pre.length && pre[k] === h[k]) {
            k++;
          }
          pre = pre.slice(0, k);
        }
        pre = pre.includes("<") ? pre.slice(0, pre.indexOf("<")) : pre;
        if (/\S\s$/.test(pre)) {
          return `${pre}<span class="anyof">${node.any ? "any of" : "all of"}</span> ${parts.map(h => h.slice(pre.length)).join(` <span class="dim">·</span> `)}`;
        }
      }
      return `<span class="anyof">${node.any ? "ANY OF" : "ALL OF"}</span> ${parts.join(` <span class="dim">${word}</span> `)}`;
    }
    function condNode(rule, node, path, ev, noDel, ro) {
      const res = ev?.conds[String(path).split(".")[0]];
      const st = res == null ? "" : res === true ? " pass" : res === false ? " fail" : " unk";
      const fl =
        (state.flash.has(`${rule.uid}:c${path}`) ? " flash" : "") + (S.isMark(rule.uid, `c${path}`) ? " new" : "");
      const del =
        noDel || ro
          ? ""
          : `<button type="button" class="x" data-act="cdel" data-rule="${rule.uid}" data-cpath="${path}" aria-label="Remove condition" title="Remove this condition">✕</button>`;
      const top = String(path).indexOf(".") < 0 ? ` data-drag="cmove" data-uid="${rule.uid}" data-idx="${path}"` : "";
      if (node.not) {
        const not = ro
          ? `<span class="not">NOT</span>`
          : `<button type="button" class="not" data-act="cnot" data-rule="${rule.uid}" data-cpath="${path}" title="Click to remove NOT">NOT</button>`;
        return `<span class="cd neg${st}${fl}"${top}>${not}${node.not.block ? atomHtml(rule, node.not, `${path}.n`, ro) : groupHtml(rule, node.not, `${path}.n`, ro)}${del}</span>`;
      }
      if (node.any || node.all) {
        return `<span class="cd${st}${fl}"${top}>${groupHtml(rule, node, path, ro)}${del}</span>`;
      }
      const quiet = QUIET.has(node.block) || (node.block === "status.has" && node.params.status === "NONE");
      return `<span class="cd${quiet ? " q" : ""}${st}${fl}"${top}>${atomHtml(rule, node, path, ro)}${del}</span>`;
    }
    /** The IF part: every real condition, the built-in marker if one remains, and an add button (opt.noAdd: none;
     * opt.noDel: no remove buttons, for sentences that only read the conditions). A rule whose built-in trigger
     * can't be taken apart can't save a changed condition, so its conditions are read-only. */
    S.h.conds = (rule, opt = {}) => {
      const ev = opt.ev;
      const ro = !rule.unpacked && rule.unpack !== 1;
      let h = rule.conds.map((n, i) => condNode(rule, n, String(i), ev, opt.noDel, ro)).join("");
      if (rule.legacy) {
        h += `<span class="cd lg" title="${esc(rule.legacy)}">a built-in condition</span>`;
      }
      if (!opt.noAdd) {
        h += `<button type="button" class="cdadd" data-act="cadd" data-rule="${rule.uid}" aria-label="Add a condition" title="Add a condition">+ Add a condition</button>`;
      }
      return h;
    };
    S.h.nodeText = (rule, n) => {
      const t = h =>
        h
          .replace(/<[^>]+>/g, "")
          .replace(/\s+/g, " ")
          .trim();
      return n.not
        ? `not: ${t(n.not.block ? atomHtml(rule, n.not, "0", 1) : groupHtml(rule, n.not, "0", 1))}`
        : t(n.block ? atomHtml(rule, n, "0", 1) : groupHtml(rule, n, "0", 1));
    };
    S.h.condsText = rule =>
      rule.conds.map(n => S.h.nodeText(rule, n)).join(" · ")
      + (rule.legacy ? `${rule.conds.length > 0 ? " · " : ""}built-in condition` : "");
    /** A small square that shows a rule's outcome at a glance: status badge, stat change, multiplier, percentage, type… */
    S.h.mark = (rule, cls = "") => {
      const ps = rule.params.filter(p => p.path !== rule.chanceParam && isSet(p) && !p.locked);
      const vals = ps.map(p => p.value.split(", ")[0]);
      const box = (txt, bg) => `<span class="mk ${cls}${dark(bg) ? " dk" : ""}" style="background:${bg}">${txt}</span>`;
      const st = vals.find(v => STATUS[v]);
      if (st) {
        return box(STATUS[st][0], STATUS[st][1]);
      }
      const stat = vals.find(v => STAT[v]);
      const stage = vals.find(v => /^[+-]\d+$/.test(v));
      if (stat) {
        return `<span class="mk ol ${cls}" style="color:${STAT[stat]}">${SHORT[stat]}${stage ? `<small class="${stage[0] === "+" ? "up" : "down"}">${stage[0] === "+" ? "▲" : "▼"}${stage.slice(1)}</small>` : ""}</span>`;
      }
      const mult = vals.find(v => /^[\d.]+x$/.test(v));
      if (mult) {
        return `<span class="mk ol ${cls}">×${+Number.parseFloat(mult).toFixed(2)}</span>`;
      }
      const pc = vals.find(v => /^[\d.]+%$/.test(v));
      if (pc) {
        return `<span class="mk ol ${cls}">${pc}</span>`;
      }
      const pty = vals.find(v => TYPES[v]);
      if (pty) {
        return box(ABBR[pty] || pty.slice(0, 3), TYPES[pty]);
      }
      const word = vals.find(v => /^[A-Z][A-Z _]+$/.test(v) && !["YES", "NO", "NONE"].includes(v));
      if (word) {
        return `<span class="mk ol tag ${cls}">${esc(nice(word).slice(0, 4))}</span>`;
      }
      const ty = rule.conds.map(n => n.params?.type).find(v => TYPES[v]);
      if (ty) {
        return box(ABBR[ty] || ty.slice(0, 3), TYPES[ty]);
      }
      const m = GROUPS[whenGroup(rule)] || GROUPS.Other;
      return `<span class="mk ol ${cls}"><i style="background:${m[1]}"></i></span>`;
    };
    /** The block's own plain-language sentence, filled with this rule's numbers. Null when it can't be filled safely. */
    S.h.plain = rule => {
      // When the template can't be filled from the settings, the library's own sentence for the shipped values is shown.
      const shipped = () => (rule.summary ? `${esc(rule.summary)} <span class="dim">(as shipped)</span>` : null);
      const b = S.block(rule);
      if (!b.tpl || /NaN|undefined|\[object/.test(b.tpl)) {
        return shipped();
      }
      let ok = true;
      const unset = id => {
        const p = rule.params.find(x => x.did === id);
        return !p || !isSet(p) || p.value === "Yes";
      };
      const STATUS_WORD = {
        Burn: "burned",
        Paralysis: "paralyzed",
        Poison: "poisoned",
        Toxic: "badly poisoned",
        Sleep: "asleep",
        Freeze: "frozen",
      };
      const text = b.tpl
        .replace(/\s*Example:.*$/s, "")
        .replace(/\s*\((?:or|and|plus)\s+⟦(\w+)⟧[^)]*\)/g, (m, id) => (unset(id) ? "" : m))
        .replace(/⟦(\w+)⟧(%?)/g, (_m, id, pct) => {
          const p = rule.params.find(x => x.did === id);
          if (!p || !isSet(p) || p.value === "Yes") {
            ok = false;
            return "";
          }
          let v = p.value;
          if (/^[\d.]+%$/.test(v)) {
            v = pct ? v.slice(0, -1) : v;
          } else if (/^[\d.]+x$/.test(v)) {
            v = v.slice(0, -1);
          }
          return `<b>${esc(nice(v).replace(/,\s*/g, ", "))}</b>${pct}`;
        })
        .replace(
          /(becomes|is|are) <b>(Burn|Paralysis|Poison|Toxic|Sleep|Freeze)<\/b>/g,
          (_m, verb, st) => `${verb} <b>${STATUS_WORD[st]}</b>`,
        );
      return ok ? text.replace(/\(\s*\)/g, "").trim() : shipped();
    };
    /**
     * Follow-ups the game fixes on a rule ("FEAR_10_PERCENT_2_TURNS" after a real stat drop): { pct, what, turns,
     * text, label }. Read-only: the game takes each as one ready choice, not as numbers.
     */
    S.followUps = rule =>
      (rule.fixed || [])
        .map(f => {
          const m = /^([A-Z_]+?)_(\d+(?:\.\d+)?)_PERCENT(?:_(\d+)_TURNS?)?$/.exec(String(f.value));
          if (!m) {
            return null;
          }
          const what = nice(m[1]);
          const turns = m[3] == null ? null : +m[3];
          return {
            pct: +m[2],
            what,
            turns,
            label: f.label,
            text: `${m[2]}% chance: ${what}${turns == null ? "" : ` for ${turns} turn${turns === 1 ? "" : "s"}`}`,
          };
        })
        .filter(Boolean);
    /** One-line plain text of a rule; used for diffs, search and tooltips. */
    S.ruleText = rule => {
      const c = S.h.condsText(rule);
      const ps = rule.params
        .filter(p => p.path !== rule.chanceParam && isSet(p) && !p.locked && !condShaped(rule, p))
        .map(p => (p.value === "Yes" ? p.label : `${p.label} ${p.value}`))
        .join(", ");
      return (
        whenLabel(rule)
        + (c ? ` — if ${c}` : "")
        + (rule.chance != null && rule.chance < 100 ? ` — ${rule.chance}% chance` : "")
        + ` → ${S.block(rule).l}`
        + (ps ? ` (${ps})` : "")
        + S.followUps(rule)
          .map(f => `, then ${f.text}`)
          .join("")
      );
    };
    /** A short sentence assembled from the rule's parts, for when the block's own sentence can't be filled. */
    S.ruleSentence = rule => {
      const low = t => t.charAt(0).toLowerCase() + t.slice(1);
      const cs = rule.conds
        .filter(n => !(n.block && (QUIET.has(n.block) || (n.block === "status.has" && n.params.status === "NONE"))))
        .map(n => {
          const t = S.h.nodeText(rule, n).replace(/^not: The move makes contact$/, "the move makes no contact");
          return /^I /.test(t) ? t : low(t);
        });
      const ps = rule.params
        .filter(p => p.path !== rule.chanceParam && isSet(p) && !p.locked && !condShaped(rule, p) && p.value !== "Yes")
        .map(p => `<b>${esc(nice(p.value))}</b>`)
        .join(", ");
      return `${esc(whenLabel(rule))}${cs.length > 0 ? `, if ${esc(cs.join(" and "))}` : ""}: ${rule.chance != null && rule.chance < 100 ? `<b>${rule.chance}%</b> chance — ` : ""}${esc(low(S.block(rule).l))}${ps ? ` (${ps})` : ""}.`;
    };
    /** Pick data from the run statistics: lines that run this ability, [name, pick %, runs, line win %, tier]. */
    S.usageOf = a => D.use?.[a.name] || [];

    /* ---------- AI draft marks ---------- */
    S.isMark = (uid, field) => {
      const m = state.draft ? state.draft.marks : state.hint ? state.hint.marks : null;
      return !!(m?.[uid] && (m[uid] === true || m[uid].has(field)));
    };
    S.isNewRule = uid => {
      const d = state.draft;
      return !!(d && d.marks[uid] === true);
    };

    /* ---------- what-if ---------- */
    function evalNode(n, sc) {
      if (n.not) {
        const r = evalNode(n.not, sc);
        return r == null ? null : !r;
      }
      if (n.any) {
        const rs = n.any.map(x => evalNode(x, sc));
        return rs.includes(true) ? true : rs.every(x => x === false) ? false : null;
      }
      if (n.all) {
        const rs = n.all.map(x => evalNode(x, sc));
        return rs.includes(false) ? false : rs.every(x => x === true) ? true : null;
      }
      const p = n.params || {};
      const hasMove = sc.moment === "hit" || sc.moment === "attack";
      switch (n.block) {
        case "move.type":
          return hasMove && sc.type ? p.type === sc.type : null;
        case "move.category":
          return hasMove ? p.category === sc.cat : null;
        case "move.flag":
        case "move.inherent-flag":
          return hasMove && p.flag === "MAKES_CONTACT" ? sc.contact && sc.cat !== "STATUS" : null;
        case "move.damaging":
        case "hit.landed-damage":
          return hasMove ? sc.cat !== "STATUS" : null;
        case "hp.full":
          return p.who === "holder" && sc.hp ? sc.hp === "full" : null;
        case "hp.at-most":
          return p.who === "holder" && sc.hp ? HPV[sc.hp] <= p.pct : null;
        case "hp.at-least":
          return p.who === "holder" && sc.hp ? HPV[sc.hp] >= p.pct : null;
        case "hp.crossed-below":
          return p.who === "holder" && sc.hp ? sc.moment === "hit" && HPV[sc.hp] < p.ratio * 100 : null;
        case "field.weather":
          return sc.weather ? p.weather === sc.weather : null;
        case "status.has":
          return p.who === "other"
            ? p.status === "NONE"
              ? sc.status === "NONE"
              : p.status === "ANY"
                ? sc.status !== "NONE"
                : p.status === sc.status
            : null;
        case "side.is":
          return p.kind === "foe" ? true : null;
        default:
          return null;
      }
    }
    /** Does this rule respond in the chosen situation? fire: yes | roll | no | maybe | idle (not part of it). */
    S.evalRule = (rule, scIn) => {
      // scIn must be a scenario object; callers such as rules.map(S.evalRule) pass an index here, which is ignored.
      const own = scIn && typeof scIn === "object";
      const sc = own ? scIn : state.sc;
      if (!own && !sc.on) {
        return null;
      }
      const m = MOMENTS[sc.moment];
      const pl = S.place(rule);
      const rel =
        rule.when === "while.active" || (m[1].includes(pl.station) && (pl.lane === "any" || !m[2] || pl.lane === m[2]));
      if (!rel) {
        return { rel: false, conds: [], fire: "idle" };
      }
      const conds = rule.conds.map(n => evalNode(n, sc));
      const fire = conds.includes(false)
        ? "no"
        : conds.includes(null) || rule.legacy
          ? "maybe"
          : rule.chance != null && rule.chance < 100
            ? "roll"
            : "yes";
      return { rel: true, conds, fire };
    };
    S.sitScenario = sit => ({
      on: true,
      sit: sit.id,
      type: null,
      hp: null,
      weather: null,
      status: "NONE",
      cat: "PHYSICAL",
      contact: false,
      ...sit.sc,
    });
    S.h.fire = ev =>
      ev
        ? {
            yes: `<span class="fire yes"><i>✓</i>Fires</span>`,
            roll: `<span class="fire roll"><i>%</i>Rolls</span>`,
            no: `<span class="fire no"><i>✕</i>Skipped</span>`,
            maybe: `<span class="fire maybe"><i>?</i>Depends</span>`,
            idle: `<span class="fire idle"><i></i>Not now</span>`,
          }[ev.fire]
        : "";

    /* ---------- checks ---------- */
    /** Things staff should look at before saving. Each: { level: warn | info | ok, text }. */
    S.checks = a => {
      const out = [];
      const pcts = (a.desc.match(/(\d+(?:\.\d+)?)\s*%/g) || []).map(x => Number.parseFloat(x));
      const used = new Set();
      a.rules.forEach(r => {
        if (r.chance != null) {
          used.add(r.chance);
        }
        r.params.forEach(p => {
          const m = /^([\d.]+)%$/.exec(p.value);
          if (m) {
            used.add(Number.parseFloat(m[1]));
          }
          const x = /^([\d.]+)x$/.exec(p.value);
          if (x) {
            used.add(Math.round((Number.parseFloat(x[1]) - 1) * 100));
          }
          // A choice can carry its own chance: "FEAR_10_PERCENT_2_TURNS" uses 10%.
          const c = /(\d+(?:\.\d+)?)\s*(?:%|[_\s]percent)/i.exec(String(p.value));
          if (c) {
            used.add(Number.parseFloat(c[1]));
          }
        });
        S.followUps(r).forEach(f => used.add(f.pct));
      });
      if (!a.desc.trim()) {
        out.push({ level: "warn", text: "Players will see an empty description." });
      }
      [...new Set(pcts)]
        .filter(p => !used.has(p) && p !== 100)
        .forEach(p => out.push({ level: "warn", text: `The text says ${p}%, but no rule uses ${p}%.` }));
      if (a.rules.length === 0 && !a.extra?.count) {
        out.push({ level: "warn", text: "This ability has no rules yet, so it does nothing." });
      }
      if (S.saveProblems && S.has(a.id)) {
        S.saveProblems(a).forEach(text => out.push({ level: "warn", text }));
      }
      const lg = a.rules.filter(r => r.legacy).length;
      const pend = a.rules.filter(r => !S.block(r).dc).length;
      const pk = a.rules.filter(r => r.scope === "package").length;
      if (lg) {
        out.push({
          level: "info",
          text: `${lg} rule${lg > 1 ? "s keep" : " keeps"} a built-in condition that isn't a block yet. Its settings can still be changed.`,
        });
      }
      if (pk) {
        out.push({
          level: "info",
          text: `${pk} part${pk > 1 ? "s work" : " works"} as one piece inside the game engine and can't be taken apart.`,
        });
      }
      if (pend) {
        out.push({
          level: "info",
          text: `${pend} rule${pend > 1 ? "s are" : " is"} not described as a block yet, so ${pend > 1 ? "they show their" : "it shows its"} older label.`,
        });
      }
      if (a.full) {
        out.push({
          level: "info",
          text: "Built from blocks: every rule is a block the studio understands end to end.",
        });
      } else if (a.bucket === "partly") {
        const nf = a.rules.filter(r => r.bucket && r.bucket !== "full").length;
        if (nf) {
          out.push({
            level: "info",
            text: `Partly built from blocks: ${nf} rule${nf > 1 ? "s still keep" : " still keeps"} a part the blocks don't express.`,
          });
        }
      }
      const up = a.rules.filter(r => r.unpack === 1 && !r.unpacked).length;
      if (up) {
        out.push({
          level: "info",
          text: `${up} rule${up > 1 ? "s" : ""} can be turned into editable blocks (Rule tab), so ${up > 1 ? "their" : "its"} moment and conditions can change.`,
        });
      }
      if (!out.some(c => c.level === "warn")) {
        out.unshift({ level: "ok", text: "Text and rules agree. Nothing flagged." });
      }
      return out;
    };

    /* ---------- search ---------- */
    let searchIndex = null;
    S.searchAbilities = (q, limit = 8) => {
      if (!searchIndex) {
        searchIndex = D.abilities.map(a => ({ id: a.id, n: a.n, k: norm(a.n), d: norm(a.d), hn: a.hn, r: a.r.length }));
      }
      const k = norm(q).trim();
      if (!k) {
        return [];
      }
      const out = [];
      for (const x of searchIndex) {
        const i = x.k.indexOf(k);
        const sc = i === 0 ? 100 : i > 0 ? 60 : x.d.includes(k) ? 20 : 0;
        if (sc) {
          out.push([sc + Math.min(x.hn, 30) / 10, x]);
        }
      }
      return out
        .sort((a, b) => b[0] - a[0])
        .slice(0, limit)
        .map(x => x[1]);
    };
    let blockIndex = null;
    /** Finds blocks by their plain label, synonyms and examples. Declared blocks first. */
    S.searchBlocks = (q, limit = 30, filter) => {
      if (!blockIndex) {
        // Besides its words, a block is found by the stats it can change and by the moment it runs at ("speed enter").
        const STAT_WORDS = norm(Object.values(STATN).join(" "));
        blockIndex = D.blocks.map((b, i) => ({
          i,
          b,
          k: norm(b.l),
          syn: norm((b.syn || []).join(" | ")),
          ex: norm((b.ex || []).join(" | ")),
          more: norm(
            `${(b.ps || []).some(p => /stat/i.test(`${p.id} ${p.label}`)) ? STAT_WORDS : ""} ${b.w && WHEN[b.w] ? `${WHEN[b.w].label} ${(WHEN[b.w].synonyms || []).join(" ")}` : ""}`,
          ),
        }));
      }
      const words = norm(q)
        .split(/\s+/)
        .filter(w => w.length > 1);
      const out = [];
      for (const x of blockIndex) {
        if (filter && !filter(x.b)) {
          continue;
        }
        let sc = 0;
        if (words.length === 0) {
          sc = 1;
        } else {
          for (const w of words) {
            if (x.k.includes(w)) {
              sc += 10;
            } else if (x.syn.includes(w)) {
              sc += 7;
            } else if (x.ex.includes(w)) {
              sc += 3;
            } else if (x.more.includes(w)) {
              sc += 4;
            }
          }
        }
        if (sc) {
          out.push([sc + (x.b.dc ? 2 : 0) + Math.min(x.b.n, 40) / 20, x]);
        }
      }
      return out
        .sort((a, b) => b[0] - a[0])
        .slice(0, limit)
        .map(x => x[1]);
    };
    return S;
  }

  return { create };
});
