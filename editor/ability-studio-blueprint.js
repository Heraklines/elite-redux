/*
 * Ability Studio (Flow view): saving. The game can only save an ability as a blueprint (a NEW ability, id 20000+),
 * so the Flow working model is mapped onto one:
 *  - an existing ability whose rules are untouched is `includes`d whole (name, text and behaviour may still change);
 *  - otherwise each rule is copied as a `componentRule` of the ability it comes from, with the changed settings as
 *    `parameterOverrides` (the same references the blueprint editor writes);
 *  - a rule whose moment or conditions changed, a rule that was unpacked, and a NEW rule whose event gate can be
 *    unpacked go to `composition`, through compositionModel.unpackInfo(): exactly what the blueprint editor's Unpack
 *    button does, with the edits then written into the composed rule and checked by compositionModel.validate();
 *  - anything the Flow view cannot show (rules of a blueprint made elsewhere) is carried through unchanged.
 * `fromBlueprint` reads a saved blueprint back into a working model. Works in the browser
 * (window.erAbilityStudioBlueprint) and in Node (module.exports).
 */
((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module !== null && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.erAbilityStudioBlueprint = api;
  }
})(typeof window === "undefined" ? undefined : window, () => {
  const clone = value => JSON.parse(JSON.stringify(value));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const UNSET_WORDS = new Set(["None", "Optional; uses the source setting", "Optional", ""]);
  const KEY_PATTERN = /^a(\d+)-(\d+)(?:-\d+)?$/;
  const nameKey = text =>
    String(text)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, " ")
      .trim();

  /** The label of option `value` of a component setting, as the Flow view shows it. */
  const optionLabel = (param, value) => {
    const option = (param.options || []).find(item => (item && typeof item === "object" ? item.value : item) === value);
    return option === undefined ? String(value) : String(option && typeof option === "object" ? option.label : option);
  };
  const optionValue = (param, label) => {
    for (const item of param.options || []) {
      const value = item && typeof item === "object" ? item.value : item;
      const text = item && typeof item === "object" ? String(item.label) : String(item);
      if (text === label) {
        return { ok: true, value };
      }
    }
    const loose = (param.options || []).find(
      item => String(item && typeof item === "object" ? item.value : item) === label,
    );
    return loose === undefined ? { ok: false } : { ok: true, value: typeof loose === "object" ? loose.value : loose };
  };

  /**
   * The game value of a component setting (ability-components.json `parameters[]`) for the text the Flow view shows
   * ("30%", "1.5x", "+1", "BURN, PARALYSIS", "Yes"). `{ ok: false }` when the text is not a value of that setting.
   * `lookup.move(text)` / `lookup.ability(text)` resolve names to ids.
   */
  function rawFromDisplay(param, display, lookup = {}) {
    const text = String(display).trim();
    if (text === String(param.value)) {
      return { ok: true, value: param.rawValue };
    }
    if (UNSET_WORDS.has(text)) {
      if (param.optional) {
        return { ok: true, value: null };
      }
      if (param.control === "multi-select" || param.control === "move-list") {
        return { ok: true, value: [] };
      }
      return { ok: false };
    }
    const list = text.split(/,\s*/).filter(Boolean);
    switch (param.control) {
      case "boolean":
        return text === "Yes" ? { ok: true, value: true } : text === "No" ? { ok: true, value: false } : { ok: false };
      case "number": {
        let m = /^(\d+)\/(\d+)(.*)$/.exec(text);
        if (m && /^\d+\/\d+/.test(String(param.value))) {
          return { ok: true, value: Number(m[2]) };
        }
        m = /^([+-]?)(\d+(?:\.\d+)?)(%|x)?$/.exec(text);
        if (!m) {
          return { ok: false };
        }
        let value = Number(m[1] + m[2]);
        if (m[3] === "%" && param.max != null && param.max <= 1) {
          value = +(value / 100).toFixed(6);
        }
        return { ok: true, value };
      }
      case "number-list": {
        const values = list.map(Number);
        return values.every(Number.isFinite) ? { ok: true, value: values } : { ok: false };
      }
      case "select":
        return optionValue(param, text);
      case "multi-select": {
        const values = list.map(label => optionValue(param, label));
        return values.every(item => item.ok) ? { ok: true, value: values.map(item => item.value) } : { ok: false };
      }
      case "move":
      case "ability": {
        const id = /^\d+$/.test(text) ? Number(text) : lookup[param.control]?.(text);
        return Number.isInteger(id) ? { ok: true, value: id } : { ok: false };
      }
      case "move-list": {
        const ids = list.map(label => (/^\d+$/.test(label) ? Number(label) : lookup.move?.(label)));
        return ids.every(Number.isInteger) ? { ok: true, value: ids } : { ok: false };
      }
      case "text":
        return { ok: true, value: text };
      default:
        return { ok: false };
    }
  }

  /** The text the Flow view shows for game value `raw` of a component setting (the inverse of rawFromDisplay). */
  function displayFromRaw(param, raw, lookup = {}) {
    if (same(raw, param.rawValue)) {
      return String(param.value);
    }
    if (raw === null || raw === undefined) {
      return "None";
    }
    switch (param.control) {
      case "boolean":
        return raw ? "Yes" : "No";
      case "number": {
        const shown = String(param.value);
        const fraction = /^(\d+)\/(\d+)(.*)$/.exec(shown);
        if (fraction) {
          return `${fraction[1]}/${raw}${fraction[3]}`;
        }
        const m = /^([+-]?)(\d+(?:\.\d+)?)(%|x)?$/.exec(shown);
        if (m?.[3] === "%") {
          return `${param.max != null && param.max <= 1 ? +(raw * 100).toFixed(2) : raw}%`;
        }
        if (m?.[3] === "x") {
          return `${raw}x`;
        }
        if (m?.[1]) {
          return `${raw > 0 ? "+" : ""}${raw}`;
        }
        return String(raw);
      }
      case "number-list":
        return Array.isArray(raw) ? raw.join(", ") || "None" : String(raw);
      case "select":
        return optionLabel(param, raw);
      case "multi-select":
        return Array.isArray(raw)
          ? raw.map(value => optionLabel(param, value)).join(", ") || "None"
          : optionLabel(param, raw);
      case "move":
        return lookup.moveName?.(raw) ?? String(raw);
      case "move-list":
        return Array.isArray(raw)
          ? raw.map(id => lookup.moveName?.(id) ?? String(id)).join(", ") || "None"
          : String(raw);
      default:
        return String(raw);
    }
  }

  /**
   * Adds saving to the studio core `S`.
   * ctx.model: compositionModel (createModel with `sourceAbilities`), ctx.components: ability-components.json,
   * ctx.gates: gates.json, ctx.blocks: blocks.json (each block's settings and how they reach its Unpack effect),
   * ctx.moves: [{ id, name }] for move settings.
   */
  function install(S, ctx) {
    const model = ctx.model;
    const comps = new Map((ctx.components || []).map(ability => [ability.id, ability]));
    const gates = ctx.gates?.gates || {};
    const moveIds = new Map((ctx.moves || []).map(move => [nameKey(move.name), Number(move.id)]));
    const moveNames = new Map((ctx.moves || []).map(move => [Number(move.id), nameKey(move.name)]));
    const abilityIds = new Map((ctx.components || []).map(ability => [nameKey(ability.name), ability.id]));
    const lookup = {
      move: text => moveIds.get(nameKey(text)),
      moveName: id => moveNames.get(Number(id)),
      ability: text => abilityIds.get(nameKey(text)),
    };
    const sourceKey = source => `${source.abilityId}:${source.attrIndex}:${source.attrType}`;
    const componentRule = src => comps.get(src[0])?.rules?.[src[1]];
    const ruleBase = rule => JSON.parse(rule.base);
    const sameConds = (rule, base) => same(rule.conds, base.c);
    const blockByClass = new Map((ctx.blocks?.blocks || []).map(block => [block.className, block]));

    /*
     * A setting of a rule lives in three shapes: the game value of the component setting (ability-components.json,
     * e.g. stats [5], selfTarget true), the block setting of its declaration (gates.json `params`, e.g. "SPD", "ME"),
     * and the setting of the Unpack effect the block's `effect.settings` fill (e.g. "SPD", "me"). The game turns a
     * game value into a block setting with the declaration's codec; the rows of gates.json show which game value each
     * shipped block setting came from, and the option names cover the values no ability ships.
     */
    const pairCache = new Map();
    /** [game value, block setting] of block setting `pid` of class `className`, for every shipped row. */
    function shippedPairs(className, pid) {
      const key = `${className}:${pid}`;
      if (!pairCache.has(key)) {
        const pairs = [];
        for (const gate of Object.values(gates)) {
          const path = gate.paramPaths?.[pid];
          if (gate.className !== className || !path || !gate.params || !(pid in gate.params)) {
            continue;
          }
          const source = comps
            .get(gate.abilityId)
            ?.rules?.find(rule => rule.source.attrIndex === gate.attrIndex && rule.source.attrType === className);
          const def = (source?.parameters || []).find(item => (item.path || item.key) === path);
          if (def) {
            pairs.push([def.rawValue, gate.params[pid]]);
          }
        }
        pairCache.set(key, pairs);
      }
      return pairCache.get(key);
    }
    /** The other side of `value` in `pairs` (side `from` is 0 for a game value), when exactly one value pairs with it. */
    const paired = (pairs, value, from) => {
      const hits = new Set(pairs.filter(pair => same(pair[from], value)).map(pair => JSON.stringify(pair[1 - from])));
      return hits.size === 1 ? { ok: true, value: JSON.parse([...hits][0]) } : { ok: false };
    };
    /** Whether `value` is a value of block setting `bp` (composition-builder's validateParamValues takes it). */
    const fitsBlockParam = (bp, value) => {
      switch (bp.control) {
        case "number":
        case "slider":
          return typeof value === "number" && Number.isFinite(value);
        case "boolean":
          return typeof value === "boolean";
        case "select":
          return (bp.options || []).includes(value);
        case "text":
          return typeof value === "string" && value.length <= 120;
        default:
          return false;
      }
    };

    /** Block setting `bp` (of class `className`) for game value `raw` of component setting `def`. */
    function blockFromRaw(className, bp, def, raw) {
      const shipped = paired(shippedPairs(className, bp.id), raw, 0);
      if (shipped.ok) {
        return shipped;
      }
      if (fitsBlockParam(bp, raw)) {
        return { ok: true, value: raw };
      }
      // Option names: a list of choices is the block's comma separated names ("ATK,SPD"), one choice its name.
      const names = (Array.isArray(raw) ? raw : [raw]).map(item =>
        typeof item === "string" ? item : optionLabel(def, item),
      );
      const value = bp.control === "text" ? names.join(",") : names.length === 1 ? names[0] : undefined;
      return names.length > 0
        && bp.options
        && names.every(name => bp.options.includes(name))
        && fitsBlockParam(bp, value)
        ? { ok: true, value }
        : { ok: false };
    }

    /** Game value of component setting `def` for block setting `bp` (of class `className`) = `value`. */
    function rawFromBlock(className, bp, def, value) {
      const shipped = paired(shippedPairs(className, bp.id), value, 1);
      if (shipped.ok) {
        return shipped;
      }
      const names = typeof value === "string" ? value.split(",").map(name => name.trim()) : [];
      const fromName = name => {
        const option = optionValue(def, name);
        return option.ok ? option.value : name;
      };
      const candidates = [value, def.control === "multi-select" ? names.map(fromName) : fromName(value)];
      // A candidate counts when the Flow view shows it and reads it back as the same game value.
      const raw = candidates.find(candidate => {
        const back = rawFromDisplay(def, displayFromRaw(def, candidate, lookup), lookup);
        return back.ok && same(back.value, candidate);
      });
      return raw === undefined ? { ok: false } : { ok: true, value: raw };
    }

    /** The `effect.settings` entries block setting `pid` of `block` fills (one per setting, the same name without). */
    const settingEntries = (block, pid) =>
      block.effect.settings
        ? block.effect.settings.filter(entry => entry.param === pid || (entry.params || []).includes(pid))
        : block.effect.params.includes(pid)
          ? [{ setting: pid, param: pid }]
          : [];

    /**
     * Writes game value `raw` of component setting `def` into the Unpack effects of the block of `gate` in `doList`
     * (a composed rule's `do`), the way the game fills them from the block setting (define-decl effectSettingValues).
     * False when it can't be written.
     */
    function writeSetting(gate, pid, def, raw, doList) {
      const block = blockByClass.get(gate.className);
      const bp = block?.params?.find(item => item.id === pid);
      const entries = block?.effect ? settingEntries(block, pid) : [];
      const refs = block?.effect ? doList.filter(ref => ref.block === block.effect.id) : [];
      const value = bp ? blockFromRaw(gate.className, bp, def, raw) : { ok: false };
      if (!value.ok || entries.length === 0 || entries.some(entry => entry.params) || refs.length === 0) {
        return false;
      }
      const writes = [];
      for (const entry of entries) {
        const key = String(value.value);
        if (entry.accept && !entry.accept.map(String).includes(key)) {
          return false;
        }
        if (entry.setting === undefined) {
          continue;
        }
        let out = value.value;
        if (entry.values) {
          if (!Object.hasOwn(entry.values, key)) {
            return false;
          }
          out = entry.values[key];
        }
        if (typeof out === "number" && (entry.scale !== undefined || entry.offset !== undefined)) {
          out = Number((out * (entry.scale ?? 1) + (entry.offset ?? 0)).toPrecision(12));
        }
        writes.push([entry.setting, out]);
      }
      for (const ref of refs) {
        ref.params = { ...(ref.params || {}) };
        for (const [setting, out] of writes) {
          ref.params[setting] = out;
        }
      }
      return true;
    }

    /**
     * The game value of component setting `def` that the Unpack effects of the block of `gate` in `doList` hold for
     * block setting `pid`: { ok, value }, or { skip: true } when no effect setting carries it.
     */
    function readSetting(gate, pid, def, doList) {
      const block = blockByClass.get(gate.className);
      const bp = block?.params?.find(item => item.id === pid);
      const entry = block?.effect
        ? settingEntries(block, pid).find(item => item.setting !== undefined && !item.params)
        : undefined;
      const ref =
        entry && doList.find(item => item.block === block.effect.id && item.params && entry.setting in item.params);
      if (!bp || !ref) {
        return { skip: true };
      }
      let value = ref.params[entry.setting];
      if (entry.values) {
        const keys = Object.keys(entry.values).filter(key => same(entry.values[key], value));
        if (keys.length !== 1) {
          return { ok: false };
        }
        value =
          bp.control === "boolean"
            ? keys[0] === "true"
            : bp.control === "number" || bp.control === "slider"
              ? Number(keys[0])
              : keys[0];
      }
      if (typeof value === "number" && (entry.scale !== undefined || entry.offset !== undefined)) {
        value = Number(((value - (entry.offset ?? 0)) / (entry.scale ?? 1)).toPrecision(12));
      }
      return rawFromBlock(gate.className, bp, def, value);
    }

    /** Which parts of a rule differ from how it shipped: { when, conds, chance, params: [param] }. */
    function changesOf(rule) {
      const base = ruleBase(rule);
      return {
        when: rule.when !== base.w,
        conds: !sameConds(rule, base),
        chance: !rule.chanceParam && rule.chance !== base.ch,
        chanceAdded: !rule.chanceParam && base.ch == null && rule.chance != null,
        params: rule.params.filter(p => p.value !== p.base),
      };
    }

    /**
     * Where a changed setting is written: the effect that owns it (the blueprint editor does the same; the game hands it
     * to the trigger and the gate of the same source too), else the effect of the rule's own source. -1 means the hook.
     */
    function overrideTarget(source, effects, path) {
      const owner = effects.findIndex(
        (effect, i) =>
          "abilityId" in effect && (source.effects[i].parameters || []).some(item => (item.path || item.key) === path),
      );
      return owner >= 0
        ? owner
        : effects.findIndex(effect => "abilityId" in effect && sourceKey(effect) === sourceKey(source.source));
    }

    /** A rule as a componentRule of the ability it comes from, with its changed settings as overrides. */
    function asComponentRule(rule, key, number, problems) {
      const source = componentRule(rule.src);
      const out = {
        key,
        prerequisiteHooks: [],
        hook: clone(source.hook.source),
        chance: 100,
        conditionLogic: "all",
        conditions: source.conditions.map(condition => ({ ...clone(condition.source), kind: condition.kind })),
        effects: source.effects.map(effect => clone(effect.source)),
      };
      const ch = changesOf(rule);
      if (ch.chanceAdded) {
        out.chance = rule.chance;
      }
      for (const p of ch.params) {
        const def = (source.parameters || []).find(item => (item.path || item.key) === p.path);
        const raw = def ? rawFromDisplay(def, p.value, lookup) : { ok: false };
        if (!raw.ok) {
          problems.push(`Rule ${number}: “${p.dlabel || p.label}” is set to “${p.value}”, which the game can’t read.`);
          continue;
        }
        const at = overrideTarget(source, out.effects, p.path);
        const target = at >= 0 ? out.effects[at] : out.hook;
        target.parameterOverrides = { ...(target.parameterOverrides || {}), [p.path]: raw.value };
      }
      return out;
    }

    /** The composed rule for an unpacked (or restructured) rule: Unpack's rule with this rule's edits written in. */
    function composedRule(rule, info, number, problems) {
      const start = rule.unpacked?.fromSave ? clone(rule.unpacked.rule) : clone(info.rule);
      const ch = changesOf(rule);
      const conds = ch.conds || ch.chance ? clone(rule.conds) : start.if || [];
      const out = {
        key: info.rule.key,
        when: ch.when ? { block: rule.when } : start.when,
        ...(conds.length > 0 ? { if: conds } : {}),
        do: start.do,
        chance: ch.conds || ch.chance ? (rule.chance == null ? 100 : Math.round(rule.chance)) : start.chance,
      };
      const source = componentRule(rule.src);
      const gate = gates[`${source.hook.source.abilityId}:${source.hook.source.attrIndex}`] || {};
      for (const p of ch.params) {
        if (
          p.path === rule.chanceParam
          && ch.params.length > 0
          && !(gate.paramPaths && Object.values(gate.paramPaths).includes(p.path))
        ) {
          out.chance = rule.chance == null ? 100 : Math.round(rule.chance);
          continue;
        }
        const pid = Object.keys(gate.paramPaths || {}).find(id => gate.paramPaths[id] === p.path);
        const def = (source.parameters || []).find(item => (item.path || item.key) === p.path);
        const raw = def ? rawFromDisplay(def, p.value, lookup) : { ok: false };
        if (!pid || !raw.ok || !writeSetting(gate, pid, def, raw.value, out.do || [])) {
          problems.push(
            `Rule ${number}: “${p.dlabel || p.label}” can’t be changed on a rule rebuilt from blocks yet. Set it back, or undo the unpack.`,
          );
        }
      }
      const errors = model.validate([out]);
      if (errors.length > 0) {
        problems.push(`Rule ${number}: ${errors[0].replace(/^composition\[0\][^:]*:\s*/, "")}.`);
        return null;
      }
      return out;
    }

    const isNamedAfterSource = a => {
      if (a.loaded || a.isNew) {
        return false;
      }
      const raw = S.raw(a.id);
      return !!raw && a.name.trim().toLowerCase() === raw.n.trim().toLowerCase();
    };
    /** The name the saved blueprint gets: a forked built-in ability keeps its name with "(edited)" until renamed; saved custom abilities keep their exact edited name. */
    S.blueprintName = a => {
      const trimmed = String(a.name || "").trim();
      return isNamedAfterSource(a) ? `${trimmed.slice(0, 31)} (edited)` : trimmed;
    };

    /** The blueprint flags for working flags `f`. */
    const flagsFor = f => ({
      ...(f.bypassFaint ? { bypassFaint: true } : {}),
      ...(f.ignorable ? { ignorable: true } : {}),
      ...(f.suppressable ? {} : { unsuppressable: true }),
      ...(f.copiable ? {} : { uncopiable: true }),
      ...(f.replaceable ? {} : { unreplaceable: true }),
    });
    /** Everything about the rules of a working ability (what a reopened blueprint compares against). */
    const rulesKey = a =>
      JSON.stringify({ r: a.rules.map(r => [r.uid, S.ruleSnap(r), r.unpacked || null]), x: a.extra || null });
    /** Puts carried-through parts back at the places they had in the saved blueprint. */
    const placeAt = (list, carried, slots) => {
      const out = list.slice();
      carried.forEach((item, n) => out.splice(Math.min(slots[n], out.length), 0, clone(item)));
      return out;
    };

    /** Maps working ability `a` onto a blueprint with id `id`. Returns { entry, problems } (problems in plain words). */
    S.toBlueprint = (a, id, opt = {}) => {
      const keys = new Map();
      const problems = [];
      const loaded = a.loaded;
      const flags = loaded && same(a.flags, loaded.flags) ? loaded.entry.flags : flagsFor(a.flags);
      // A reopened blueprint whose rules nobody touched is saved back exactly as it was (only name, text, flags move).
      if (loaded && !opt.expand && rulesKey(a) === loaded.rulesKey) {
        if (!a.desc || a.desc.trim().length < 2) {
          problems.push("Write the text players read (at least 2 characters) before saving.");
        }
        // Spread first, so every field keeps its place in the saved JSON.
        const entry = {
          ...clone(loaded.entry),
          id,
          name: S.blueprintName(a),
          description: a.desc,
          ...(flags ? { flags: clone(flags) } : {}),
        };
        return { entry, problems, keys };
      }
      const extra = a.extra || {};
      // Leading rules that are a whole, untouched ability stay one `includes` entry.
      const includes = [];
      let i = 0;
      while (!opt.expand && i < a.rules.length && a.rules[i].inc != null) {
        const inc = a.rules[i].inc;
        const n = S.raw(inc) ? S.raw(inc).r.length : 0;
        const group = a.rules.slice(i, i + n);
        const intact =
          n > 0
          && group.length === n
          && group.every((r, k) => r.inc === inc && r.src[0] === inc && r.src[1] === k && !S.isRuleChanged(r));
        if (!intact) {
          break;
        }
        includes.push(inc);
        i += n;
      }
      const entry = {
        version: 1,
        id,
        name: S.blueprintName(a),
        description: a.desc,
        generation: 9,
        includes: [...(extra.includes || []), ...includes],
        mechanics: clone(extra.mechanics || []),
        componentRules: [],
        rules: clone(extra.rules || []),
        modifiers: clone(extra.modifiers || []),
        flags: clone(flags || {}),
      };
      // Every key already taken (carried parts and the saved rules of a reopened blueprint), in both lists, so a new or
      // copied rule, and the composed rule Unpack derives from its key, never reuse one.
      const used = new Set([
        ...(extra.componentRules || []).map(rule => rule.key),
        ...(extra.composition || []).map(rule => rule.key),
        ...a.rules.filter(rule => rule.loaded).map(rule => (rule.loaded.cr || rule.loaded.comp).key),
      ]);
      const keyFor = src => {
        let key = `a${src[0]}-${src[1]}`;
        for (let n = 2; used.has(key); n++) {
          key = `a${src[0]}-${src[1]}-${n}`;
        }
        used.add(key);
        return key;
      };
      const plan = [];
      // Composition rules of a reopened blueprint stay where they were: [slot, rule] pairs.
      const savedComposition = [];
      a.rules.slice(i).forEach((rule, k) => {
        const number = i + k + 1;
        const source = componentRule(rule.src);
        if (!source?.hook?.source) {
          problems.push(`Rule ${number}: the game has no copy of this rule to build from.`);
          return;
        }
        // A rule of a reopened blueprint that nobody touched is written back exactly as it was saved.
        const untouched = !!rule.loaded && S.ruleSnap(rule) === rule.loaded.snap;
        if (rule.unpacked?.fromSave) {
          // A saved block rule keeps its key and place; a copy of one is a new block rule at the end.
          const composed = untouched
            ? clone(rule.loaded.comp)
            : composedRule(
                rule,
                { rule: { key: rule.loaded ? rule.loaded.comp.key : keyFor(rule.src) } },
                number,
                problems,
              );
          if (composed) {
            savedComposition.push([rule.loaded ? rule.loaded.slot : Number.MAX_SAFE_INTEGER, composed]);
          }
          return;
        }
        const ch = changesOf(rule);
        const comp =
          untouched && !rule.unpacked
            ? clone(rule.loaded.cr)
            : asComponentRule(rule, rule.loaded?.cr ? rule.loaded.cr.key : keyFor(rule.src), number, problems);
        keys.set(rule.uid, comp.key);
        const structural = ch.when || ch.conds || (ch.chance && !ch.chanceAdded);
        plan.push({ rule, number, comp, want: rule.unpacked || structural ? "must" : rule.added ? "try" : "keep" });
        entry.componentRules.push(comp);
      });
      entry.componentRules = placeAt(entry.componentRules, extra.componentRules || [], extra.componentRuleSlots || []);
      entry.composition = [];
      // Last to first, like pressing Unpack on each: every unpacked rule goes to the front of the composition.
      for (const step of plan.slice().reverse()) {
        if (step.want === "keep") {
          continue;
        }
        const index = entry.componentRules.indexOf(step.comp);
        const gate = step.comp.conditions.findIndex(condition => condition.kind === "event");
        // Unpack refuses changed settings; they are written into the composed rule instead.
        const bare = {
          ...step.comp,
          hook: { ...step.comp.hook, parameterOverrides: undefined },
          effects: step.comp.effects.map(effect => ({ ...effect, parameterOverrides: undefined })),
        };
        entry.componentRules[index] = JSON.parse(JSON.stringify(bare));
        const info =
          gate < 0
            ? { available: false, reason: "it has no event gate to unpack" }
            : model.unpackInfo(entry, index, gate);
        const composed = info.available
          ? composedRule(step.rule, info, step.number, step.want === "must" ? problems : [])
          : null;
        if (!composed) {
          entry.componentRules[index] = step.comp;
          if (step.want === "must" && !info.available) {
            problems.push(
              step.rule.unpacked
                ? `Rule ${step.number} can’t stay unpacked: ${info.reason}.`
                : `Rule ${step.number}: changing when it runs or its conditions can’t be saved for this rule yet (${info.reason}). Undo that change, or remove the rule.`,
            );
          }
          continue;
        }
        entry.componentRules.splice(index, 1);
        entry.composition.unshift(composed);
        if (info.keepFlags) {
          Object.assign(entry.flags, info.keepFlags);
        }
      }
      const carried = [
        ...savedComposition,
        ...(extra.composition || []).map((rule, n) => [extra.compositionSlots?.[n] ?? Number.MAX_SAFE_INTEGER, rule]),
      ].sort((x, y) => x[0] - y[0]);
      // A blueprint without block rules stays version 1 with no `composition` key (the editor saves it that way too).
      const { composition: built, ...plain } = entry;
      const composition = [...built, ...carried.map(([, rule]) => clone(rule))];
      const saved = composition.length > 0 ? { ...plain, version: 2, composition } : plain;
      if (
        saved.includes.length === 0
        && saved.componentRules.length === 0
        && composition.length === 0
        && saved.rules.length === 0
        && saved.modifiers.length === 0
        && saved.mechanics.length === 0
      ) {
        problems.push("This ability has no rules yet, so it can’t be saved.");
      }
      // The game refuses two rules with one key in either list; say so instead of saving it.
      for (const list of [saved.componentRules, composition]) {
        const seen = new Set();
        for (const rule of list) {
          if (seen.has(rule.key)) {
            problems.push(
              `Two rules would be saved under the same name (“${rule.key}”). Remove one of them and add it again.`,
            );
          }
          seen.add(rule.key);
        }
      }
      if (!a.desc || a.desc.trim().length < 2) {
        problems.push("Write the text players read (at least 2 characters) before saving.");
      }
      return { entry: saved, problems, keys };
    };

    /**
     * What the inspector's Unpack button would do for `rule` of the open ability: compositionModel.unpackInfo() on the
     * blueprint this ability saves as, at the rule's event gate. Same judge, same answer as the blueprint editor.
     */
    S.unpackInfoFor = rule => {
      const a = S.realAb();
      if (!a?.rules.includes(rule)) {
        return { available: false, reason: "this rule is not part of the open ability" };
      }
      if (rule.unpacked) {
        return { available: false, reason: "it is already unpacked" };
      }
      const { entry, keys } = S.toBlueprint(a, 20000, { expand: true });
      const index = entry.componentRules.findIndex(item => item.key === keys.get(rule.uid));
      if (index < 0) {
        return {
          available: false,
          reason:
            "it is already saved as plain WHEN / IF / DO blocks (new rules are rebuilt from blocks when they can be)",
        };
      }
      const gate = entry.componentRules[index].conditions.findIndex(condition => condition.kind === "event");
      return gate < 0
        ? { available: false, reason: "this rule has no event gate to unpack" }
        : model.unpackInfo(entry, index, gate);
    };

    const problemCache = new Map();
    /** Why this ability can't be saved as it is (empty when it can). Shown with the checks. */
    S.saveProblems = a => {
      if (!S.isChanged(a)) {
        return [];
      }
      const key = S.snap(a);
      const hit = problemCache.get(a.id);
      if (hit && hit.key === key) {
        return hit.problems;
      }
      const { problems } = S.toBlueprint(a, 20000);
      problemCache.set(a.id, { key, problems });
      return problems;
    };

    const RULE_FIELDS = new Set([
      "key",
      "prerequisiteHooks",
      "hook",
      "chance",
      "conditionLogic",
      "conditions",
      "effects",
    ]);
    const COMPOSED_FIELDS = new Set(["key", "when", "if", "do", "chance"]);
    const onlyFields = (item, allowed) => Object.keys(item).every(field => allowed.has(field));

    /**
     * A working rule from a componentRule of a saved blueprint, or null when the Flow view can't show it exactly (it is
     * then carried through unchanged): "any" conditions, chained triggers, other fields, a wrapper chance on a rule that
     * rolls its own chance, overrides on the trigger or on another part than Flow would write them, or a value that
     * does not read back to the same game value.
     */
    function ruleFromComponent(cr) {
      const hook = cr.hook;
      const ability = comps.get(hook?.abilityId);
      const raw = ability && S.raw(ability.id);
      if (
        !raw
        || !onlyFields(cr, RULE_FIELDS)
        || (cr.prerequisiteHooks || []).length > 0
        || (cr.conditionLogic ?? "all") !== "all"
        || !Number.isInteger(cr.chance)
        || !Array.isArray(cr.conditions)
        || !Array.isArray(cr.effects)
      ) {
        return null;
      }
      const index = ability.rules.findIndex(
        rule => rule.source.attrIndex === hook.attrIndex && rule.source.attrType === hook.attrType,
      );
      if (index < 0 || !raw.r[index]) {
        return null;
      }
      const source = ability.rules[index];
      const plain = item => {
        const { parameterOverrides: _drop, ...rest } = item;
        return rest;
      };
      const expectedConds = source.conditions.map(condition => ({ ...condition.source, kind: condition.kind }));
      const onlyDefaultEventGates =
        cr.conditions.length === 0
        && source.conditions.length > 0
        && source.conditions.every(c => c.kind === "event" && same(c.source, source.hook.source));
      if (
        !same(plain(hook), source.hook.source)
        || (!onlyDefaultEventGates && !same(cr.conditions, expectedConds))
        || !same(
          cr.effects.map(plain),
          source.effects.map(effect => effect.source),
        )
      ) {
        return null;
      }
      const rule = S.normRule(raw.r[index], ability.id, index);
      rule.inc = null;
      const chance = cr.chance ?? 100;
      if (chance !== 100 && (rule.chanceParam || rule.chance != null)) {
        return null;
      }
      const mergedAt0 = { ...(hook.parameterOverrides || {}), ...(cr.effects[0]?.parameterOverrides || {}) };
      const overrideSources = [
        [0, mergedAt0],
        ...cr.effects.slice(1).map((e, i) => [i + 1, e.parameterOverrides || {}]),
      ];
      for (const [at, overrides] of overrideSources) {
        for (const [path, value] of Object.entries(overrides)) {
          const p = rule.params.find(item => item.path === path);
          const def = (source.parameters || []).find(item => (item.path || item.key) === path);
          if (!p || !def) {
            return null;
          }
          const targetAt = overrideTarget(source, cr.effects, path);
          if (targetAt >= 0 && targetAt !== at) {
            return null;
          }
          p.value = displayFromRaw(def, value, lookup);
          const back = rawFromDisplay(def, p.value, lookup);
          if (!back.ok || !same(back.value, value)) {
            return null;
          }
          if (rule.chanceParam === path) {
            rule.chance = Number.parseFloat(p.value);
          }
        }
      }
      if (chance !== 100) {
        rule.chance = chance;
      }
      return rule;
    }

    /** A working rule from a composition rule that the Flow view unpacked, or null when it can't show it exactly. */
    function ruleFromComposition(comp) {
      const m = KEY_PATTERN.exec(comp.key || "");
      const ability = m && comps.get(Number(m[1]));
      const index = ability ? ability.rules.findIndex(rule => rule.source.attrIndex === Number(m[2])) : -1;
      const raw = ability && S.raw(ability.id);
      if (!raw || index < 0 || !raw.r[index] || !onlyFields(comp, COMPOSED_FIELDS)) {
        return null;
      }
      const source = ability.rules[index];
      const gate = gates[`${source.hook.source.abilityId}:${source.hook.source.attrIndex}`];
      if (!gate || gate.unpackable !== true || !S.WHEN[comp.when?.block]) {
        return null;
      }
      const rule = S.normRule(raw.r[index], ability.id, index);
      rule.inc = null;
      rule.when = comp.when.block;
      rule.conds = clone(comp.if || []);
      if (!rule.chanceParam) {
        rule.chance = comp.chance >= 100 && rule.chance == null ? null : comp.chance;
      }
      for (const [pid, path] of Object.entries(gate.paramPaths || {})) {
        const p = rule.params.find(item => item.path === path);
        const def = (source.parameters || []).find(item => (item.path || item.key) === path);
        const read = p && def ? readSetting(gate, pid, def, comp.do || []) : { skip: true };
        if (read.skip) {
          continue;
        }
        if (!read.ok) {
          return null;
        }
        p.value = displayFromRaw(def, read.value, lookup);
      }
      rule.unpacked = { rule: clone(comp), keepFlags: null, fromSave: true };
      rule.base = S.ruleSnap(rule);
      return rule;
    }

    /**
     * Reads a saved blueprint back into a working ability. What the Flow view can't show exactly is carried in `extra`
     * with its place; every imported rule remembers how it was saved, so saving without touching it writes it back
     * unchanged, and a blueprint whose rules nobody touched is saved back exactly (`loaded`).
     */
    S.fromBlueprint = entry => {
      const f = entry.flags || {};
      const extra = {
        includes: [],
        mechanics: clone(entry.mechanics || []),
        componentRules: [],
        componentRuleSlots: [],
        composition: [],
        compositionSlots: [],
        rules: clone(entry.rules || []),
        modifiers: clone(entry.modifiers || []),
      };
      const rules = [];
      for (const id of entry.includes || []) {
        const raw = S.raw(id);
        if (raw) {
          raw.r.forEach((row, i) => rules.push(Object.assign(S.normRule(row, id, i), { inc: id })));
        } else {
          extra.includes.push(id);
        }
      }
      (entry.componentRules || []).forEach((cr, slot) => {
        const rule = ruleFromComponent(cr);
        if (rule) {
          rule.loaded = { cr: clone(cr), slot, snap: S.ruleSnap(rule) };
          rules.push(rule);
        } else {
          extra.componentRules.push(clone(cr));
          extra.componentRuleSlots.push(slot);
        }
      });
      (entry.composition || []).forEach((comp, slot) => {
        const rule = ruleFromComposition(comp);
        if (rule) {
          rule.loaded = { comp: clone(comp), slot, snap: S.ruleSnap(rule) };
          rules.push(rule);
        } else {
          extra.composition.push(clone(comp));
          extra.compositionSlots.push(slot);
        }
      });
      extra.count =
        extra.includes.length
        + extra.mechanics.length
        + extra.componentRules.length
        + extra.composition.length
        + extra.rules.length
        + extra.modifiers.length;
      const a = {
        id: entry.id,
        name: entry.name,
        desc: entry.description || "",
        isNew: false,
        flags: {
          bypassFaint: !!f.bypassFaint,
          ignorable: !!f.ignorable,
          suppressable: !f.unsuppressable,
          copiable: !f.uncopiable,
          replaceable: !f.unreplaceable,
        },
        holders: [],
        holderCount: 0,
        extraHolders: 0,
        rules,
        extra: extra.count ? extra : null,
      };
      a.loaded = { entry: clone(entry), flags: clone(a.flags), rulesKey: rulesKey(a) };
      return a;
    };
    return S;
  }

  return { install, rawFromDisplay, displayFromRaw };
});
