/*
 * Ability Studio model: folds the generated editor data into the one object the studio views read.
 *
 * Inputs (all generated from the game, fetched by app.js):
 *   components        ability-components.json   every ability, its rules and their editable settings
 *   instances         instances.json            per ability rule: its block, conditions, built-in leftovers, bucket
 *   vocabulary        vocabulary.json           moments (WHEN, with station/lane), conditions, effects, safety rules
 *   blocks            blocks.json               one entry per class declaration (summary template, param paths, rng)
 *   gates             gates.json                per ability rule: the Unpack row (usable, or the plain reason)
 *   speciesAbilities  species-abilities.json    who holds each ability (by species id)
 *   species           [{ id, name }]            species names for the holders (optional; the id is shown otherwise)
 *   stats             species-stats.json        run statistics for the usage panel (optional; null hides it)
 *
 * Output (`build`): { meta, whens, conds, effects, guards, slots, opts, blocks, abilities, use, stats }.
 *   abilities[i] = { id, n (name), d (in-game text), f (flag bits), r (rules), h (holders [name, slot], at most 80),
 *                    hn (holder count), full (1 when every rule is rebuilt from blocks), bk (ability bucket) }
 *   r[j] follows components[i].rules[j] (same order): { b (index into blocks), p (settings), bk (rule bucket),
 *     w (WHEN id) or h/hm (own moment label and mode), i (conditions per slot), lg (built-in leftovers),
 *     su (sentence), sc (scope), u (1 = Unpack usable, with uf { if, do, guards }; else the plain reason, ud detail),
 *     l (per-ability label of an undeclared block), x (follow-ups the game fixes: [[param id, label, value]], from the
 *     block's settings that ability-components.json does not carry, e.g. Intimidate's Fear after a real drop) }
 *   p[k] = [path, label, value, control, editable 0/1, options (index into opts) or null, min, max, step, optional 0/1]
 *   blocks[k] = { c (class), old, n (abilities using it), l, w or wl, k (kind), t (tier), s (status), cat, sum, tpl
 *                 (summary with ⟦param⟧ holes or null), syn, ex, feas, guards, eff, ps [{ id, path, control, label,
 *                 editable, min, max, step }], slots, rng, dc (1 = declared), pkg }
 *
 * Works in the browser (window.erAbilityStudioModel) and in Node (module.exports) so it is unit-tested against the
 * generated files.
 */
((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module !== null && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.erAbilityStudioModel = api;
  }
})(typeof window === "undefined" ? undefined : window, () => {
  const SLOT_CODE = { ability1: 1, ability2: 2, hidden: 3, innate: 4 };
  const MAX_HOLDERS = 80;
  const MIN_USAGE_SAMPLE = 5;

  const trim = text => (text.length > 260 ? `${text.slice(0, 257)}...` : text);

  const pick = (object, keys) => {
    const out = {};
    for (const key of keys) {
      if (object[key] !== undefined) {
        out[key] = object[key];
      }
    }
    return out;
  };

  /** Ability bucket, same rule as the coverage harness: full only when every rule is full. */
  function abilityBucket(buckets) {
    if (buckets.length === 0) {
      return "noAttrs";
    }
    if (buckets.every(bucket => bucket === "full")) {
      return "full";
    }
    if (buckets.every(bucket => bucket === "packageOnly" || bucket === "engineQuery")) {
      return "packageOnly";
    }
    if (buckets.every(bucket => bucket === "notStarted")) {
      return "notStarted";
    }
    return "partly";
  }

  /**
   * Null when the generated files belong together, else the plain reason why the block views must stay closed
   * (blocks, instances and gates were written from a different vocabulary or block list).
   */
  function consistencyProblem({ vocabulary, blocks, instances, gates }) {
    if (!vocabulary || !blocks || !instances || !gates) {
      return "Some of the generated block data is missing.";
    }
    const stale = [];
    if (blocks.vocabularyHash !== vocabulary.hash) {
      stale.push("blocks.json");
    }
    if (instances.vocabularyHash !== vocabulary.hash || instances.blocksHash !== blocks.hash) {
      stale.push("instances.json");
    }
    if (gates.vocabularyHash !== vocabulary.hash) {
      stale.push("gates.json");
    }
    return stale.length === 0
      ? null
      : `The block data is out of date (${stale.join(", ")} came from a different library); regenerate it.`;
  }

  /** abilityId -> [[species name, slot code]], each species once per ability (its first slot wins). */
  function holdersOf(speciesAbilities, species) {
    const names = new Map((species || []).map(entry => [String(entry.id), entry.name]));
    const holders = new Map();
    for (const [speciesId, slots] of Object.entries(speciesAbilities || {})) {
      if (!slots || typeof slots !== "object") {
        continue;
      }
      const name = names.get(speciesId) || speciesId;
      const seen = new Set();
      const entries = [
        [slots.ability1, "ability1"],
        [slots.ability2, "ability2"],
        [slots.hidden, "hidden"],
        ...(Array.isArray(slots.innates) ? slots.innates.map(id => [id, "innate"]) : []),
      ];
      for (const [abilityId, slot] of entries) {
        if (abilityId == null || abilityId === 0 || seen.has(abilityId)) {
          continue;
        }
        seen.add(abilityId);
        const list = holders.get(abilityId) || [];
        list.push([name, SLOT_CODE[slot]]);
        holders.set(abilityId, list);
      }
    }
    return holders;
  }

  /** The usage panel: ability name -> [[species, pick %, sample, win %, tier]], biggest sample first. */
  function usageOf(stats) {
    const use = {};
    if (!stats || typeof stats !== "object" || !stats.species) {
      return { use, meta: null };
    }
    const meta = {
      runs: stats.totalRuns,
      players: stats.players,
      days: stats.window && stats.window.days,
      date: (stats.generatedAt || "").slice(0, 10),
      baseline: stats.baselineWin,
    };
    const title = slug =>
      slug
        .split("_")
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
    for (const [slug, entry] of Object.entries(stats.species)) {
      for (const ability of (entry && entry.topAbilities) || []) {
        if (!ability || !ability.name || !(ability.sample >= MIN_USAGE_SAMPLE)) {
          continue;
        }
        (use[ability.name] = use[ability.name] || []).push([
          title(slug),
          ability.pct,
          ability.sample,
          entry.winPct ? entry.winPct.all : null,
          entry.tier || "",
        ]);
      }
    }
    for (const key of Object.keys(use)) {
      use[key].sort((a, b) => b[2] - a[2]);
    }
    return { use, meta };
  }

  function build({ components, instances, vocabulary, blocks, gates, speciesAbilities, species, stats }) {
    const blockById = new Map(blocks.blocks.map(block => [block.id, block]));
    const blockByClass = new Map(blocks.blocks.map(block => [block.className, block]));
    const instanceByKey = new Map(instances.instances.map(entry => [`${entry.abilityId}:${entry.attrIndex}`, entry]));
    const gateRows = gates.gates;
    const holders = holdersOf(speciesAbilities, species);

    const whenIds = new Set(vocabulary.whens.map(when => when.id));
    const legacyHook = new Map();
    const dispatch = new Map();
    for (const when of vocabulary.whens) {
      if (when.legacyHookId) {
        legacyHook.set(when.legacyHookId, when.id);
      }
      for (const key of [when.dispatchKey, ...(when.alsoDispatchKeys || [])]) {
        if (key && !dispatch.has(key)) {
          dispatch.set(key, when.id);
        }
      }
    }

    // Option lists are shared: every distinct list is stored once and referenced by index.
    const opts = [];
    const optIndex = new Map();
    const optRef = list => {
      const key = list.join("\u0001");
      if (!optIndex.has(key)) {
        optIndex.set(key, opts.length);
        opts.push(list);
      }
      return optIndex.get(key);
    };

    const outBlocks = [];
    const blockIndex = new Map();
    const users = new Map();
    const blockRef = (className, oldLabel) => {
      if (!blockIndex.has(className)) {
        blockIndex.set(className, outBlocks.length);
        outBlocks.push({ c: className, old: oldLabel });
      }
      return blockIndex.get(className);
    };

    const count = {
      rules: 0,
      decl: 0,
      bound: 0,
      legacy: 0,
      library: 0,
      legacyClosures: 0,
      unpackRows: 0,
      unpackUsable: 0,
      ruleBucket: {},
      abilityBucket: {},
    };
    const abilities = [];
    for (const ability of components) {
      const flags = ability.flags || {};
      const flagBits =
        (flags.bypassFaint ? 1 : 0)
        | (flags.ignorable ? 2 : 0)
        | (flags.suppressable ? 4 : 0)
        | (flags.copiable ? 8 : 0)
        | (flags.replaceable ? 16 : 0);
      const rules = [];
      const buckets = [];
      for (const rule of ability.rules) {
        count.rules++;
        const key = `${ability.id}:${rule.source.attrIndex}`;
        const instance = instanceByKey.get(key);
        const block = instance ? blockById.get(instance.block) : blockByClass.get(rule.source.attrType);
        const className = block ? block.className : rule.source.attrType;
        const index = blockRef(className, rule.label);
        const using = users.get(className) || new Set();
        using.add(ability.id);
        users.set(className, using);
        if (block) {
          count.decl++;
        }
        const hook = rule.hook || {};
        // A block may name a moment outside the vocabulary ("unexposed": never in a battle); it keeps its own label.
        const own = Boolean(block && block.when && !whenIds.has(block.when));
        const when = own
          ? null
          : (block && block.when)
            || legacyHook.get(hook.id)
            || dispatch.get(hook.id)
            || dispatch.get(className)
            || null;
        const settings = (rule.parameters || []).map(param => {
          const options = Array.isArray(param.options)
            ? optRef(
                param.options.map(option =>
                  option && typeof option === "object" ? String(option.label) : String(option),
                ),
              )
            : null;
          return [
            param.path || param.key,
            param.label,
            String(param.value),
            param.control,
            param.editable ? 1 : 0,
            options,
            param.min == null ? null : param.min,
            param.max == null ? null : param.max,
            param.step == null ? null : param.step,
            param.optional ? 1 : 0,
          ];
        });
        const conditions = instance ? Object.values(instance.conditions) : [];
        const leftovers = instance ? Object.values(instance.legacyClosures) : [];
        count.library += conditions.length;
        count.legacyClosures += leftovers.length;
        if (conditions.length > 0) {
          count.bound++;
        }
        if (leftovers.length > 0) {
          count.legacy++;
        }
        const bucket = instance ? instance.bucket : "notStarted";
        buckets.push(bucket);
        count.ruleBucket[bucket] = (count.ruleBucket[bucket] || 0) + 1;
        const row = { b: index, p: settings, bk: bucket };
        if (when) {
          row.w = when;
        } else if (own) {
          row.h = block.whenLabel || block.when;
          row.hm = block.kind === "calc-modifier" ? "calculation" : "event";
        } else {
          row.h = hook.label || "";
          row.hm = hook.mode || "";
        }
        if (conditions.length > 0) {
          row.i = conditions;
        }
        if (leftovers.length > 0) {
          row.lg = trim(leftovers.join(" · "));
        }
        // A follow-up callback (the block's `onChange` setting) is part of the rule but not one of its editable
        // settings: the game takes it as one ready choice, so the studio shows it as fixed.
        const shown = new Set(settings.map(setting => setting[0]));
        const fixed =
          block && instance
            ? (block.params || [])
                .filter(param => param.path === "onChange" && !shown.has(param.path))
                .map(param => [param.id, param.label, instance.params[param.id]])
                .filter(([, , value]) => typeof value === "string" && value !== "NONE")
            : [];
        if (fixed.length > 0) {
          row.x = fixed;
        }
        if (instance && instance.summary) {
          row.su = instance.summary;
        }
        if (rule.scope && rule.scope !== "primitive") {
          row.sc = rule.scope;
        }
        // Unpack: 1 when the library form of this rule's gate can replace it, else the plain reason why not.
        const gate = gateRows[key];
        if (gate) {
          count.unpackRows++;
          if (gate.unpackable === true) {
            count.unpackUsable++;
            row.u = 1;
            row.uf = { if: gate.if, do: gate.do, guards: gate.guards };
          } else {
            row.u = gate.reason || "this gate cannot be unpacked yet";
            if (gate.detail) {
              row.ud = trim(gate.detail);
            }
          }
        }
        // Blocks without a declaration can carry a per-ability label ("Levitate direct engine integration").
        if (!block && rule.label && rule.label !== outBlocks[index].old) {
          row.l = rule.label;
        }
        rules.push(row);
      }
      const bucket = abilityBucket(buckets);
      count.abilityBucket[bucket] = (count.abilityBucket[bucket] || 0) + 1;
      const held = holders.get(ability.id) || [];
      abilities.push({
        id: ability.id,
        n: ability.name,
        d: ability.description || "",
        f: flagBits,
        r: rules,
        h: held.slice(0, MAX_HOLDERS),
        hn: held.length,
        full: bucket === "full" ? 1 : 0,
        bk: bucket,
      });
    }

    for (const entry of outBlocks) {
      const block = blockByClass.get(entry.c);
      entry.n = (users.get(entry.c) || new Set()).size;
      if (!block) {
        Object.assign(entry, { l: entry.old, s: "pending", dc: 0 });
        continue;
      }
      const known = whenIds.has(block.when);
      Object.assign(entry, {
        l: block.label || entry.old,
        w: known ? block.when : undefined,
        wl: known ? undefined : block.whenLabel,
        k: block.kind,
        t: block.tier,
        s: block.status,
        cat: block.category,
        sum: block.summary,
        tpl: block.summaryTemplate ?? null,
        syn: block.synonyms || [],
        ex: block.examples || [],
        feas: block.feasibility || [],
        guards: block.guards || [],
        eff: block.effect && block.effect.id,
        ps: (block.params || []).map(param => ({
          id: param.id,
          path: param.path,
          control: param.control,
          label: param.label,
          editable: param.editable,
          min: param.min,
          max: param.max,
          step: param.step,
        })),
        slots: (block.conditions || []).map(condition => condition.slot),
        rng: block.rng,
        dc: 1,
      });
      if (block.packageReason) {
        entry.pkg = block.packageReason;
      }
    }

    const usage = usageOf(stats);
    const whens = vocabulary.whens.map(when => ({
      ...pick(when, [
        "id",
        "kind",
        "group",
        "category",
        "label",
        "summary",
        "provides",
        "modifies",
        "synonyms",
        "station",
        "lane",
      ]),
      composable: when.composable === true,
    }));
    return {
      meta: {
        generated: new Date().toISOString(),
        vocabularyHash: vocabulary.hash,
        blocksHash: blocks.hash,
        abilities: abilities.length,
        abilitiesFull: count.abilityBucket.full || 0,
        abilityBuckets: count.abilityBucket,
        rules: count.rules,
        rulesWithDeclaration: count.decl,
        rulesWithRealConditions: count.bound,
        rulesWithBuiltInCondition: count.legacy,
        ruleBuckets: count.ruleBucket,
        blocks: outBlocks.length,
        declaredBlocks: outBlocks.filter(entry => entry.dc).length,
        whens: whens.length,
        composableWhens: whens.filter(when => when.composable).length,
        conditions: vocabulary.conditions.length,
        effects: vocabulary.effects.length,
        // Every condition slot of a rule is either a library condition or a built-in leftover.
        bindings: count.library + count.legacyClosures,
        bindingsLibrary: count.library,
        bindingsLegacy: count.legacyClosures,
        unpackRows: count.unpackRows,
        unpackUsable: count.unpackUsable,
      },
      whens,
      conds: vocabulary.conditions.map(condition =>
        pick(condition, [
          "id",
          "group",
          "label",
          "requires",
          "whoParam",
          "params",
          "synonyms",
          "examples",
          "escapeHatch",
          "pure",
        ]),
      ),
      effects: vocabulary.effects.map(effect =>
        pick(effect, [
          "id",
          "kind",
          "label",
          "requires",
          "params",
          "modifies",
          "implemented",
          "guards",
          "feasibility",
          "synonyms",
          "examples",
        ]),
      ),
      guards: vocabulary.guards.map(guard => pick(guard, ["id", "label", "why"])),
      slots: vocabulary.slots.map(slot => pick(slot, ["id", "label", "meaning"])),
      opts,
      blocks: outBlocks,
      abilities,
      use: usage.use,
      stats: usage.meta,
    };
  }

  return { build, consistencyProblem, abilityBucket };
});
