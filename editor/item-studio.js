/*
 * Elite Redux — Item Studio (V1).
 * Tailored editor for creating custom Held Battle Items (reusing the V2
 * Ability Studio vocabulary: 112 whens, 128 conditions, 106 effects) and
 * Consumable / List-Picker UI Items (Party picker + Move/Ability/Innate/
 * Nature/Stat/Type/Custom-List picker + Instant out-of-battle effects).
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
  const STACK_MODES = [
    ["none", "No stack scaling"],
    ["additive", "Additive per stack"],
    ["multiplicative", "Multiplicative per stack"],
  ];
  const PARTY_FILTERS = [
    ["any", "Any party Pokémon"],
    ["injured", "Injured (HP < 100%)"],
    ["fainted", "Fainted only"],
    ["statused", "Has a status condition"],
    ["can-evolve", "Can evolve / form-change"],
    ["has-moves", "Knows at least 1 move"],
  ];
  const LIST_PICKERS = [
    ["none", "No list picker (instant on selected Pokémon)"],
    ["known-moves", "Known moves list"],
    ["learnable-moves", "Learnable / Egg moves list"],
    ["tm-moves", "TM moves list"],
    ["abilities", "Active abilities list"],
    ["innates", "ER Innates list"],
    ["natures", "Natures list"],
    ["stats", "Stats list (HP / Atk / Def / SpA / SpD / Spe)"],
    ["types", "Pokémon types list"],
    ["custom-list", "Custom choice list (author-defined options)"],
  ];
  const INSTANT_EFFECTS = [
    ["heal-hp-percent", "Heal HP (% of max HP)", "percent", 50, 1, 100],
    ["revive-percent", "Revive fainted Pokémon (% HP)", "percent", 50, 1, 100],
    ["cure-status", "Cure all status conditions", null, null, null, null],
    ["level-up", "Gain levels", "levels", 1, 1, 20],
    ["set-nature", "Change Nature (from picker)", null, null, null, null],
    ["change-ability", "Change Active Ability (from picker)", null, null, null, null],
    ["unlock-innate", "Unlock / Swap ER Innate (from picker)", null, null, null, null],
    ["teach-move", "Teach Move (from picker)", null, null, null, null],
    ["pp-restore", "Restore PP on chosen move", "amount", 10, 1, 64],
    ["pp-up", "Raise Max PP on chosen move", "amount", 1, 1, 3],
    ["boost-base-stat", "Permanently boost chosen Base Stat", "amount", 5, 1, 50],
    ["boost-iv", "Boost chosen IV", "amount", 5, 1, 31],
    ["change-tera-type", "Change Tera Type (from picker)", null, null, null, null],
    ["evolve-or-form", "Trigger Evolution / Form Change", null, null, null, null],
    ["add-money", "Grant Pokédollars", "amount", 2500, 100, 100000],
    ["add-pokeballs", "Grant Pokéballs", "amount", 5, 1, 25],
  ];
  const ICONS = [
    "leftovers",
    "life_orb",
    "choice_band",
    "choice_specs",
    "choice_scarf",
    "focus_sash",
    "assault_vest",
    "rocky_helmet",
    "red_card",
    "eject_button",
    "weakness_policy",
    "sitrus_berry",
    "lum_berry",
    "ability_capsule",
    "rare_candy",
    "pp_up",
    "tm_case",
    "memory_mushroom",
    "mint",
    "revive",
    "potion",
    "master_ball",
  ];

  const TEMPLATES = [
    {
      key: "tpl-held-booster",
      badge: "Held",
      name: "Held Battle Booster",
      summary: "Passive or triggered battle effect using V2 blocks (e.g. stat boost or damage boost).",
      make: () => ({
        name: "Arcane Lens",
        description: "Raises the holder's Sp. Atk by 1 stage on entry.",
        kind: "held",
        tier: "ULTRA",
        weight: 8,
        maxStack: 1,
        icon: "choice_specs",
        iconTint: "#60a5fa",
        consumable: false,
        transferable: true,
        stackMode: "none",
        lapsingWaves: 0,
        speciesFilter: { species: [], types: [], notFullyEvolved: false },
        composition: [
          {
            key: "entry-boost",
            when: { block: "event.on-entry" },
            if: [],
            do: [{ block: "effect.stat-stage", params: { target: "holder", stat: "SPATK", stages: 1 } }],
            chance: 100,
          },
        ],
      }),
    },
    {
      key: "tpl-held-reactive",
      badge: "Held · Consumable",
      name: "Reactive Pop Item (Red Card / Berry)",
      summary: "Triggers once on hit or entry, then consumes itself (works with Berry Pouch / Harvest).",
      make: () => ({
        name: "Repel Charm",
        description: "On entry, forces the opposing side to switch out, then consumes itself.",
        kind: "held",
        tier: "GREAT",
        weight: 10,
        maxStack: 3,
        icon: "red_card",
        iconTint: "#f87171",
        consumable: true,
        transferable: true,
        stackMode: "none",
        lapsingWaves: 0,
        speciesFilter: { species: [], types: [], notFullyEvolved: false },
        composition: [
          {
            key: "entry-phaze",
            when: { block: "event.on-entry" },
            if: [],
            do: [{ block: "effect.force-other-out", params: { target: "opposing-side" } }],
            chance: 100,
          },
        ],
      }),
    },
    {
      key: "tpl-picker-moves",
      badge: "UI Picker",
      name: "Move Tutor List-Picker Item",
      summary: "Opens Party picker → Learnable/TM Moves list modal → teaches the chosen move.",
      make: () => ({
        name: "Frontier Scroll",
        description: "Pick a party Pokémon, then choose a learnable move from its list to teach immediately.",
        kind: "consumable",
        tier: "ULTRA",
        weight: 6,
        maxStack: 1,
        icon: "memory_mushroom",
        iconTint: "#fbbf24",
        ui: {
          partyPicker: true,
          partyFilter: "any",
          listPicker: "learnable-moves",
          listTitle: "Choose a move to learn",
          customOptions: [],
        },
        effect: { kind: "teach-move" },
      }),
    },
    {
      key: "tpl-picker-ability",
      badge: "UI Picker",
      name: "Ability / Innate Picker Item",
      summary: "Opens Party picker → ER Innates / Abilities list modal → unlocks or swaps the chosen ability.",
      make: () => ({
        name: "Prism Capsule",
        description: "Pick a party Pokémon and choose an ER Innate from the list to unlock or swap.",
        kind: "consumable",
        tier: "ROGUE",
        weight: 4,
        maxStack: 1,
        icon: "ability_capsule",
        iconTint: "#c084fc",
        ui: {
          partyPicker: true,
          partyFilter: "any",
          listPicker: "innates",
          listTitle: "Choose an ER Innate",
          customOptions: [],
        },
        effect: { kind: "unlock-innate" },
      }),
    },
    {
      key: "tpl-picker-custom",
      badge: "Custom Menu",
      name: "Custom Choice Menu Item",
      summary: "Opens a custom list of author-defined options where each choice runs its own effect.",
      make: () => ({
        name: "Tactician's Kit",
        description: "Pick a party Pokémon, then choose a tactical boost from the menu.",
        kind: "consumable",
        tier: "GREAT",
        weight: 9,
        maxStack: 1,
        icon: "tm_case",
        iconTint: "#34d399",
        ui: {
          partyPicker: true,
          partyFilter: "any",
          listPicker: "custom-list",
          listTitle: "Choose a Tactical Upgrade",
          customOptions: [
            {
              id: "opt-heal",
              label: "Field Patch (Heal 100% HP)",
              description: "Fully restores HP.",
              effect: { kind: "heal-hp-percent", percent: 100 },
            },
            {
              id: "opt-level",
              label: "Combat Drill (+1 Level)",
              description: "Raises level by 1.",
              effect: { kind: "level-up", levels: 1 },
            },
          ],
        },
        effect: { kind: "heal-hp-percent", percent: 100 },
      }),
    },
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
  let callbacks = {};
  let mode = "pool"; // "pool" | "studio"
  let selectedKey = null;
  let subtab = "identity"; // "identity" | "rules" | "ui" | "preview"
  let listQuery = "";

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

  function normalizeItem(raw, key) {
    const kind = raw?.kind === "consumable" ? "consumable" : "held";
    const base = {
      version: 1,
      id: raw?.id || key,
      name: String(raw?.name || "New Item"),
      description: String(raw?.description || ""),
      kind,
      tier: TIERS.includes(raw?.tier) ? raw.tier : "GREAT",
      weight: Number.isFinite(Number(raw?.weight)) ? Number(raw.weight) : 8,
      maxStack: Number.isFinite(Number(raw?.maxStack)) ? Number(raw.maxStack) : 1,
      icon: String(raw?.icon || "leftovers"),
      iconTint: String(raw?.iconTint || ""),
    };
    if (kind === "held") {
      base.consumable = Boolean(raw?.consumable);
      base.transferable = raw?.transferable !== false;
      base.stackMode = ["none", "additive", "multiplicative"].includes(raw?.stackMode) ? raw.stackMode : "none";
      base.lapsingWaves = Number.isInteger(Number(raw?.lapsingWaves)) ? Math.max(0, Number(raw.lapsingWaves)) : 0;
      base.speciesFilter = {
        species: Array.isArray(raw?.speciesFilter?.species) ? raw.speciesFilter.species.slice() : [],
        types: Array.isArray(raw?.speciesFilter?.types) ? raw.speciesFilter.types.slice() : [],
        notFullyEvolved: Boolean(raw?.speciesFilter?.notFullyEvolved),
      };
      base.composition = Array.isArray(raw?.composition) ? clone(raw.composition) : [];
    } else {
      base.ui = {
        partyPicker: raw?.ui?.partyPicker !== false,
        partyFilter: String(raw?.ui?.partyFilter || "any"),
        listPicker: String(raw?.ui?.listPicker || "none"),
        listTitle: String(raw?.ui?.listTitle || ""),
        customOptions: Array.isArray(raw?.ui?.customOptions) ? clone(raw.ui.customOptions) : [],
      };
      base.effect =
        raw?.effect && typeof raw.effect === "object" ? clone(raw.effect) : { kind: "heal-hp-percent", percent: 50 };
    }
    return base;
  }

  function validateItem(key, item) {
    const errs = [];
    if (!item.name || !item.name.trim()) {
      errs.push(`${key}: item needs a name`);
    }
    if (!item.description || !item.description.trim()) {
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
      if (!Array.isArray(item.composition) || item.composition.length === 0) {
        errs.push(`${item.name || key}: held item needs at least 1 battle rule`);
      }
    } else if (
      item.ui?.listPicker === "custom-list"
      && (!item.ui.customOptions || item.ui.customOptions.length === 0)
    ) {
      errs.push(`${item.name || key}: custom choice list needs at least 1 option`);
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

  function notify() {
    callbacks.onChange?.();
    callbacks.render?.();
  }

  function createFromTemplate(tpl) {
    const draft = tpl ? tpl.make() : TEMPLATES[0].make();
    const key = uniqueKey(draft.name);
    state[key] = normalizeItem({ ...draft, id: key }, key);
    selectedKey = key;
    subtab = draft.kind === "held" ? "rules" : "ui";
    mode = "studio";
    notify();
  }

  function whenOptions() {
    return (vocab?.whens || []).filter(w => w.implemented !== false);
  }
  function condOptions() {
    return (vocab?.conditions || []).filter(c => c.implemented !== false);
  }
  function effectOptions() {
    return (vocab?.effects || []).filter(e => e.implemented !== false);
  }

  function renderParamControl(ruleIdx, part, partIdx, pDef, currentVal) {
    const val = currentVal ?? pDef.default ?? "";
    const attrs = `data-is-rparam="${ruleIdx}" data-part="${part}" data-pidx="${partIdx}" data-pid="${esc(pDef.id)}"`;
    if (Array.isArray(pDef.options) && pDef.options.length > 0) {
      const opts = pDef.options
        .map(o => {
          const ov = typeof o === "object" ? o.value : o;
          const ol = typeof o === "object" ? o.label : pDef.optionLabels?.[o] || o;
          return `<option value="${esc(ov)}"${String(ov) === String(val) ? " selected" : ""}>${esc(ol)}</option>`;
        })
        .join("");
      return `<label class="is-param"><span>${esc(pDef.label || pDef.id)}</span><select ${attrs}>${opts}</select></label>`;
    }
    if (pDef.type === "boolean") {
      return `<label class="is-param is-bool"><input type="checkbox" ${attrs}${val ? " checked" : ""} /><span>${esc(pDef.label || pDef.id)}</span></label>`;
    }
    if (pDef.type === "number" || pDef.type === "integer") {
      return `<label class="is-param"><span>${esc(pDef.label || pDef.id)}</span><input type="number" ${attrs} value="${esc(val)}"${pDef.min == null ? "" : ` min="${pDef.min}"`}${pDef.max == null ? "" : ` max="${pDef.max}"`}${pDef.step == null ? "" : ` step="${pDef.step}"`} /></label>`;
    }
    return `<label class="is-param"><span>${esc(pDef.label || pDef.id)}</span><input type="text" ${attrs} value="${esc(val)}" /></label>`;
  }

  function renderHeldRules(item) {
    const whens = whenOptions();
    const effs = effectOptions();
    const conds = condOptions();
    const rules = item.composition || [];
    const cards = rules
      .map((r, ri) => {
        const wBlock = r.when?.block || "event.on-entry";
        const wSelect = `<select data-is-rwhen="${ri}">${whens
          .map(
            w => `<option value="${esc(w.id)}"${w.id === wBlock ? " selected" : ""}>${esc(w.label || w.id)}</option>`,
          )
          .join("")}</select>`;
        const doList = (r.do || [])
          .map((d, di) => {
            const def = effs.find(e => e.id === d.block);
            const paramsHtml = (def?.params || [])
              .map(p => renderParamControl(ri, "do", di, p, d.params?.[p.id]))
              .join("");
            return `<div class="is-step">
              <div class="is-step-head">
                <span class="is-pill is-do">DO</span>
                <select data-is-rdo="${ri}" data-pidx="${di}">${effs
                  .map(
                    e =>
                      `<option value="${esc(e.id)}"${e.id === d.block ? " selected" : ""}>${esc(e.label || e.id)}</option>`,
                  )
                  .join("")}</select>
                ${(r.do || []).length > 1 ? `<button type="button" class="bf-btn is-sm is-ghost" data-is-act="rm-do" data-ri="${ri}" data-pidx="${di}">✕</button>` : ""}
              </div>
              ${paramsHtml ? `<div class="is-params">${paramsHtml}</div>` : ""}
            </div>`;
          })
          .join("");
        const ifList = (r.if || [])
          .map((c, ci) => {
            const def = conds.find(x => x.id === c.block);
            const paramsHtml = (def?.params || [])
              .map(p => renderParamControl(ri, "if", ci, p, c.params?.[p.id]))
              .join("");
            return `<div class="is-step">
              <div class="is-step-head">
                <span class="is-pill is-if">IF</span>
                <select data-is-rif="${ri}" data-pidx="${ci}">${conds
                  .map(
                    x =>
                      `<option value="${esc(x.id)}"${x.id === c.block ? " selected" : ""}>${esc(x.label || x.id)}</option>`,
                  )
                  .join("")}</select>
                <button type="button" class="bf-btn is-sm is-ghost" data-is-act="rm-if" data-ri="${ri}" data-pidx="${ci}">✕</button>
              </div>
              ${paramsHtml ? `<div class="is-params">${paramsHtml}</div>` : ""}
            </div>`;
          })
          .join("");
        return `<article class="is-rule-card">
          <header class="is-rule-head">
            <span class="is-pill is-when">WHEN</span>
            ${wSelect}
            <label class="is-chance"><span>Chance %</span><input type="number" min="1" max="100" value="${esc(r.chance ?? 100)}" data-is-rchance="${ri}" /></label>
            <button type="button" class="bf-btn is-sm is-danger" data-is-act="rm-rule" data-ri="${ri}">Remove</button>
          </header>
          <div class="is-rule-body">
            ${ifList}
            ${doList}
            <div class="is-rule-foot">
              <button type="button" class="bf-btn is-sm" data-is-act="add-if" data-ri="${ri}">+ Add condition</button>
              <button type="button" class="bf-btn is-sm" data-is-act="add-do" data-ri="${ri}">+ Add effect</button>
            </div>
          </div>
        </article>`;
      })
      .join("");

    return `<div class="is-section">
      <div class="is-grid-2">
        <label class="is-check"><input type="checkbox" data-is-field="consumable"${item.consumable ? " checked" : ""} /><span><b>Consumable held item</b><small>Pops after triggering (respects Berry Pouch / Symbiosis)</small></span></label>
        <label class="is-check"><input type="checkbox" data-is-field="transferable"${item.transferable ? " checked" : ""} /><span><b>Transferable</b><small>Can be Knocked Off, Tricked, or Flung</small></span></label>
        <label class="is-field"><span>Stack Scaling</span><select data-is-field="stackMode">${STACK_MODES.map(([v, l]) => `<option value="${v}"${item.stackMode === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="is-field"><span>Temporary Duration (waves, 0 = permanent)</span><input type="number" min="0" max="50" value="${esc(item.lapsingWaves ?? 0)}" data-is-field="lapsingWaves" /></label>
        <label class="is-check"><input type="checkbox" data-is-sfilter="notFullyEvolved"${item.speciesFilter?.notFullyEvolved ? " checked" : ""} /><span><b>Not Fully Evolved only</b><small>Like Eviolite</small></span></label>
        <label class="is-field"><span>Restrict to Species (comma-separated consts, optional)</span><input type="text" value="${esc((item.speciesFilter?.species || []).join(", "))}" placeholder="e.g. SPECIES_PIKACHU, SPECIES_MAROWAK" data-is-sfilter="species" /></label>
      </div>
      <div class="is-rules-head">
        <h3>Battle Rules (${rules.length})</h3>
        <button type="button" class="bf-btn is-primary is-sm" data-is-act="add-rule">+ Add battle rule</button>
      </div>
      ${cards || '<div class="bf-empty">No battle rules yet. Click <b>+ Add battle rule</b> to attach a V2 trigger &amp; effect.</div>'}
    </div>`;
  }

  function renderEffectPicker(eff, prefixAttr) {
    const kind = eff?.kind || "heal-hp-percent";
    const meta = INSTANT_EFFECTS.find(e => e[0] === kind) || INSTANT_EFFECTS[0];
    const [, , pKey, pDef, pMin, pMax] = meta;
    return `<div class="is-eff-row">
      <label class="is-field"><span>Effect</span><select ${prefixAttr}="kind">${INSTANT_EFFECTS.map(([k, l]) => `<option value="${k}"${k === kind ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      ${pKey ? `<label class="is-field"><span>${esc(pKey)}</span><input type="number" ${prefixAttr}="${pKey}" min="${pMin}" max="${pMax}" value="${esc(eff?.[pKey] ?? pDef)}" /></label>` : ""}
    </div>`;
  }

  function renderConsumableUi(item) {
    const ui = item.ui || {};
    const customOpts = ui.customOptions || [];
    const customListHtml =
      ui.listPicker === "custom-list"
        ? `<div class="is-custom-list">
            <div class="is-rules-head">
              <h4>Custom Choice Options (${customOpts.length})</h4>
              <button type="button" class="bf-btn is-sm is-primary" data-is-act="add-copt">+ Add choice</button>
            </div>
            ${customOpts
              .map(
                (opt, oi) => `<div class="is-copt-card">
                  <div class="is-grid-2">
                    <label class="is-field"><span>Choice Label</span><input type="text" value="${esc(opt.label)}" data-is-copt="${oi}" data-cfield="label" /></label>
                    <label class="is-field"><span>Subtitle / Hint</span><input type="text" value="${esc(opt.description || "")}" data-is-copt="${oi}" data-cfield="description" /></label>
                  </div>
                  ${renderEffectPicker(opt.effect, `data-is-copt="${oi}" data-ceff`)}
                  <button type="button" class="bf-btn is-sm is-danger" data-is-act="rm-copt" data-oi="${oi}">Remove choice</button>
                </div>`,
              )
              .join("")}
          </div>`
        : "";

    return `<div class="is-section">
      <h3>Selection UI Flow</h3>
      <div class="is-flow-steps">
        <div class="is-flow-card">
          <span class="is-pill is-when">STEP 1 · TARGET</span>
          <label class="is-check"><input type="checkbox" data-is-ui="partyPicker"${ui.partyPicker === false ? "" : " checked"} /><span><b>Open Party Pokémon Picker</b><small>Player selects which party member receives the item</small></span></label>
          ${ui.partyPicker === false ? "" : `<label class="is-field"><span>Party Eligibility Filter</span><select data-is-ui="partyFilter">${PARTY_FILTERS.map(([v, l]) => `<option value="${v}"${ui.partyFilter === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>`}
        </div>
        <div class="is-flow-card">
          <span class="is-pill is-if">STEP 2 · LIST PICKER UI</span>
          <label class="is-field"><span>Selection List Modal</span><select data-is-ui="listPicker">${LIST_PICKERS.map(([v, l]) => `<option value="${v}"${ui.listPicker === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
          ${ui.listPicker && ui.listPicker !== "none" ? `<label class="is-field"><span>Modal Header Title</span><input type="text" value="${esc(ui.listTitle || "")}" placeholder="e.g. Choose a move to teach" data-is-ui="listTitle" /></label>` : ""}
        </div>
      </div>
      ${customListHtml}
      ${
        ui.listPicker === "custom-list"
          ? ""
          : `<div class="is-flow-card is-mt">
              <span class="is-pill is-do">STEP 3 · INSTANT EFFECT</span>
              ${renderEffectPicker(item.effect, "data-is-eff")}
            </div>`
      }
    </div>`;
  }

  function renderPreview(key, item) {
    const errs = validateItem(key, item);
    const flowSummary =
      item.kind === "held"
        ? `${item.consumable ? "Consumable held item" : "Permanent held item"} · ${(item.composition || []).length} battle rule(s)`
        : `${item.ui?.partyPicker === false ? "" : "Party Picker → "}${LIST_PICKERS.find(x => x[0] === (item.ui?.listPicker || "none"))?.[1] || "Instant"}`;
    return `<div class="is-section">
      <div class="is-shop-preview" data-tier="${esc(item.tier)}">
        <div class="is-icon-box" style="${item.iconTint ? `--tint:${esc(item.iconTint)}` : ""}"><span>${esc(item.icon.slice(0, 2).toUpperCase())}</span></div>
        <div class="is-shop-info">
          <div class="is-shop-top"><b>${esc(item.name)}</b><span class="bf-badge">${esc(TIER_LABEL[item.tier] || item.tier)}</span><span class="bf-badge">${item.kind === "held" ? "Held" : "Consumable UI"}</span></div>
          <p>${esc(item.description || "No description yet.")}</p>
          <small>Weight ${item.weight} · Max stack ${item.maxStack} · ${esc(flowSummary)}</small>
        </div>
      </div>
      <div class="is-checks">
        <h4>Validation</h4>
        ${
          errs.length === 0
            ? '<div class="is-chk is-ok">✓ Ready to save and deploy to beta.</div>'
            : errs.map(e => `<div class="is-chk is-err">! ${esc(e)}</div>`).join("")
        }
      </div>
    </div>`;
  }

  function renderContent(root) {
    const entries = visibleEntries();
    if (!selectedKey || !state[selectedKey]) {
      selectedKey = entries[0]?.[0] || null;
    }
    const q = listQuery.trim().toLowerCase();
    const filtered = entries.filter(
      ([k, v]) =>
        !q || v.name.toLowerCase().includes(q) || k.includes(q) || (v.description || "").toLowerCase().includes(q),
    );
    const cur = selectedKey ? state[selectedKey] : null;
    const isDirty = selectedKey ? !eq(state[selectedKey], baseline[selectedKey]) : false;

    const subtabs = cur
      ? [
          ["identity", "Identity & Shop Pool"],
          cur.kind === "held"
            ? ["rules", `Battle Rules (${(cur.composition || []).length})`]
            : ["ui", "Selection UI & Effect"],
          ["preview", "Preview & Checks"],
        ]
      : [];
    if (cur && !subtabs.some(([id]) => id === subtab)) {
      subtab = subtabs[0][0];
    }

    let bodyHtml = `<div class="is-empty-stage">
      <h3>Create a Custom Item</h3>
      <p>Pick a starter template on the left or click <b>+ New item</b> to build a Held Battle Item (using the V2 block engine) or a Consumable List-Picker UI Item.</p>
      <div class="is-tpl-grid">${TEMPLATES.map(
        t =>
          `<button type="button" class="is-tpl-card" data-is-tpl="${t.key}"><span class="bf-badge">${esc(t.badge)}</span><b>${esc(t.name)}</b><small>${esc(t.summary)}</small></button>`,
      ).join("")}</div>
    </div>`;

    if (cur) {
      let tabContent = "";
      if (subtab === "identity") {
        tabContent = `<div class="is-section">
          <div class="is-grid-2">
            <label class="is-field"><span>Item Name</span><input type="text" value="${esc(cur.name)}" data-is-field="name" maxlength="40" /></label>
            <label class="is-field"><span>Item Kind</span><select data-is-field="kind"><option value="held"${cur.kind === "held" ? " selected" : ""}>Held Battle Item (V2 rules)</option><option value="consumable"${cur.kind === "consumable" ? " selected" : ""}>Consumable / List-Picker UI Item</option></select></label>
            <label class="is-field is-span2"><span>In-Game Description</span><textarea rows="2" data-is-field="description" maxlength="220">${esc(cur.description)}</textarea></label>
            <label class="is-field"><span>Shop Pool Tier</span><select data-is-field="tier">${TIERS.map(t => `<option value="${t}"${cur.tier === t ? " selected" : ""}>${TIER_LABEL[t]}</option>`).join("")}</select></label>
            <label class="is-field"><span>Drop Weight (0-1000)</span><input type="number" min="0" max="1000" value="${esc(cur.weight)}" data-is-field="weight" /></label>
            <label class="is-field"><span>Max Stack (1-99)</span><input type="number" min="1" max="99" value="${esc(cur.maxStack)}" data-is-field="maxStack" /></label>
            <label class="is-field"><span>Icon Sprite</span><select data-is-field="icon">${ICONS.map(ic => `<option value="${ic}"${cur.icon === ic ? " selected" : ""}>${ic.replace(/_/g, " ")}</option>`).join("")}</select></label>
            <label class="is-field"><span>Optional Icon Tint (hex)</span><input type="text" value="${esc(cur.iconTint || "")}" placeholder="#c084fc" data-is-field="iconTint" /></label>
          </div>
        </div>`;
      } else if (subtab === "rules") {
        tabContent = renderHeldRules(cur);
      } else if (subtab === "ui") {
        tabContent = renderConsumableUi(cur);
      } else {
        tabContent = renderPreview(selectedKey, cur);
      }

      bodyHtml = `<div class="is-stage">
        <header class="is-head">
          <div>
            <h2>${esc(cur.name)}${isDirty ? ' <span class="bf-dirty-dot" title="Unsaved changes"></span>' : ""}</h2>
            <span class="is-sub">${esc(selectedKey)} · ${cur.kind === "held" ? "Held Battle Item" : "Consumable UI Item"} · ${esc(TIER_LABEL[cur.tier])}</span>
          </div>
          <div class="is-head-acts">
            <button type="button" class="bf-btn is-sm is-danger" data-is-act="delete">Delete</button>
          </div>
        </header>
        <nav class="is-subtabs">${subtabs
          .map(
            ([id, label]) =>
              `<button type="button" class="is-subtab${subtab === id ? " active" : ""}" data-is-subtab="${id}">${esc(label)}</button>`,
          )
          .join("")}</nav>
        ${tabContent}
      </div>`;
    }

    root.innerHTML = `<div class="is-shell">
      <aside class="is-rail">
        <div class="is-rail-head">
          <input type="search" class="is-search" placeholder="Search custom items…" value="${esc(listQuery)}" data-is-search />
          <button type="button" class="bf-btn is-primary is-sm" data-is-act="new">+ New</button>
        </div>
        <div class="is-list">
          ${
            filtered.length > 0
              ? filtered
                  .map(
                    ([k, v]) =>
                      `<button type="button" class="is-item-row${k === selectedKey ? " active" : ""}${eq(v, baseline[k]) ? "" : " dirty"}" data-is-pick="${esc(k)}"><b>${esc(v.name)}</b><small>${v.kind === "held" ? "Held" : "UI Picker"} · ${esc(TIER_LABEL[v.tier] || v.tier)}</small></button>`,
                  )
                  .join("")
              : '<div class="is-rail-empty">No custom items yet.</div>'
          }
        </div>
        <div class="is-rail-tpls">
          <span class="is-rail-lbl">Start from template</span>
          ${TEMPLATES.map(t => `<button type="button" class="is-tpl-mini" data-is-tpl="${t.key}">+ ${esc(t.name)}</button>`).join("")}
        </div>
      </aside>
      <main class="is-main">${bodyHtml}</main>
    </div>`;
  }

  function handleClick(e) {
    const t = e.target.closest("[data-is-pick],[data-is-subtab],[data-is-tpl],[data-is-act]");
    if (!t) {
      return false;
    }
    if (t.dataset.isPick) {
      selectedKey = t.dataset.isPick;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isSubtab) {
      subtab = t.dataset.isSubtab;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isTpl) {
      const tpl = TEMPLATES.find(x => x.key === t.dataset.isTpl);
      createFromTemplate(tpl);
      return true;
    }
    const act = t.dataset.isAct;
    const cur = selectedKey ? state[selectedKey] : null;
    if (act === "new") {
      createFromTemplate(TEMPLATES[0]);
      return true;
    }
    if (!cur) {
      return false;
    }
    if (act === "delete") {
      if (Object.hasOwn(baseline, selectedKey)) {
        state[selectedKey] = null;
      } else {
        delete state[selectedKey];
      }
      selectedKey = visibleEntries()[0]?.[0] || null;
      notify();
      return true;
    }
    if (act === "add-rule") {
      cur.composition = cur.composition || [];
      cur.composition.push({
        key: `rule-${cur.composition.length + 1}`,
        when: { block: "event.on-entry" },
        if: [],
        do: [{ block: "effect.stat-stage", params: { target: "holder", stat: "ATK", stages: 1 } }],
        chance: 100,
      });
      notify();
      return true;
    }
    if (act === "rm-rule") {
      cur.composition.splice(Number(t.dataset.ri), 1);
      notify();
      return true;
    }
    if (act === "add-if") {
      const r = cur.composition[Number(t.dataset.ri)];
      const firstCond = condOptions()[0];
      if (r && firstCond) {
        r.if = r.if || [];
        r.if.push({ block: firstCond.id, params: {} });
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
        r.do = r.do || [];
        r.do.push({ block: "effect.stat-stage", params: { target: "holder", stat: "ATK", stages: 1 } });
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
        effect: { kind: "heal-hp-percent", percent: 50 },
      });
      notify();
      return true;
    }
    if (act === "rm-copt") {
      cur.ui.customOptions.splice(Number(t.dataset.oi), 1);
      notify();
      return true;
    }
    return false;
  }

  function handleInput(e) {
    const el = e.target;
    if (el.dataset.isSearch !== undefined) {
      listQuery = el.value;
      callbacks.render?.();
      return true;
    }
    const cur = selectedKey ? state[selectedKey] : null;
    if (!cur) {
      return false;
    }
    if (el.dataset.isField) {
      const f = el.dataset.isField;
      if (el.type === "checkbox") {
        cur[f] = el.checked;
      } else if (f === "weight" || f === "maxStack" || f === "lapsingWaves") {
        cur[f] = Number(el.value);
      } else if (f === "kind") {
        state[selectedKey] = normalizeItem({ ...cur, kind: el.value }, selectedKey);
        subtab = el.value === "held" ? "rules" : "ui";
      } else {
        cur[f] = el.value;
      }
      notify();
      return true;
    }
    if (el.dataset.isSfilter) {
      cur.speciesFilter = cur.speciesFilter || { species: [], types: [], notFullyEvolved: false };
      if (el.dataset.isSfilter === "notFullyEvolved") {
        cur.speciesFilter.notFullyEvolved = el.checked;
      } else {
        cur.speciesFilter[el.dataset.isSfilter] = el.value
          .split(",")
          .map(s => s.trim().toUpperCase())
          .filter(Boolean);
      }
      notify();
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
      const r = cur.composition[Number(el.dataset.isRdo)];
      r.do[Number(el.dataset.pidx)] = { block: el.value, params: {} };
      notify();
      return true;
    }
    if (el.dataset.isRif !== undefined) {
      const r = cur.composition[Number(el.dataset.isRif)];
      r.if[Number(el.dataset.pidx)] = { block: el.value, params: {} };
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
      cur.effect[el.dataset.isEff] = el.type === "number" ? Number(el.value) : el.value;
      notify();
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

  window.erItemStudio = {
    init(opts = {}) {
      vocab = opts.vocabulary || null;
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
    },
    mode: () => mode,
    setMode(v) {
      mode = v === "studio" ? "studio" : "pool";
      callbacks.render?.();
    },
    renderContent,
    handleClick,
    handleInput,
    buildDelta,
    dirtyCount: () => Object.keys(buildDelta().delta).length,
    markSaved() {
      baseline = clone(state);
      callbacks.onChange?.();
      callbacks.render?.();
    },
  };
})();
