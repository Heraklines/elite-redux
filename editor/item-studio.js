/*
 * Elite Redux — Item Studio (V9 Battle Frontier Emerald).
 * - Held Battle Items: borrows Ability Studio's Turn-Phase Board, sunken Effects Palette,
 *   warm-ivory WHAT PLAYERS READ tablet, and right-hand Rule & Shop Card Inspector.
 * - Consumable / List-Picker UI Items: connected 3-Step Player UI Flow Canvas
 *   (Target Picker -> List Picker Modal -> Chained Execution & Consumption) with explicit
 *   output variable chaining (selectedMon -> chosenMove/chosenOption -> effects) and a live
 *   interactive In-Game Shop Card + List Modal Preview.
 * - Asset & Icon Picker: choose from existing/ER icons, upload custom PNG/WebP icons, and
 *   recolor live with hex/color tinting.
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
  const STATIONS = [
    ["entry", "Entry", "#fbbf24"],
    ["turn", "Turn", "#34d399"],
    ["attack", "Attacking", "#f87171"],
    ["defend", "Being hit", "#60a5fa"],
    ["field", "Field", "#a78bfa"],
    ["always", "Always on", "#2dd4bf"],
  ];
  const STACK_MODES = [
    ["none", "No stack scaling"],
    ["additive", "Additive per stack"],
    ["multiplicative", "Multiplicative per stack"],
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
  const INSTANT_EFFECTS = [
    ["heal-hp-percent", "Heal HP (% of max)", "percent", 50, 1, 100],
    ["revive-percent", "Revive fainted (% HP)", "percent", 50, 1, 100],
    ["cure-status", "Cure all status conditions", null, null, null, null],
    ["level-up", "Gain levels", "levels", 1, 1, 20],
    ["set-nature", "Apply chosen Nature", null, null, null, null],
    ["change-ability", "Apply chosen Ability", null, null, null, null],
    ["unlock-innate", "Unlock / Swap chosen ER Innate", null, null, null, null],
    ["teach-move", "Teach chosen Move", null, null, null, null],
    ["pp-restore", "Restore PP on chosen Move", "amount", 10, 1, 64],
    ["pp-up", "Raise Max PP on chosen Move", "amount", 1, 1, 3],
    ["boost-base-stat", "Boost chosen Base Stat", "amount", 5, 1, 50],
    ["boost-iv", "Boost chosen IV", "amount", 5, 1, 31],
    ["change-tera-type", "Set Tera Type to chosen Type", null, null, null, null],
    ["evolve-or-form", "Trigger Evolution / Form Change", null, null, null, null],
    ["add-money", "Grant Pokédollars", "amount", 2500, 100, 100000],
    ["add-pokeballs", "Grant Pokéballs", "amount", 5, 1, 25],
  ];
  const TINT_PRESETS = [
    ["", "Original"],
    ["#f87171", "Crimson"],
    ["#fbbf24", "Gold"],
    ["#34d399", "Emerald"],
    ["#60a5fa", "Sapphire"],
    ["#c084fc", "Amethyst"],
    ["#f472b6", "Rose"],
  ];
  const ICON_CATALOG = [
    ["red_card", "Red Card", "RC"],
    ["tm_case", "TM Case", "TM"],
    ["leftovers", "Leftovers", "LO"],
    ["life_orb", "Life Orb", "OR"],
    ["choice_band", "Choice Band", "CB"],
    ["choice_specs", "Choice Specs", "CS"],
    ["choice_scarf", "Choice Scarf", "CF"],
    ["focus_sash", "Focus Sash", "FS"],
    ["assault_vest", "Assault Vest", "AV"],
    ["rocky_helmet", "Rocky Helmet", "RH"],
    ["eject_button", "Eject Button", "EB"],
    ["eject_pack", "Eject Pack", "EP"],
    ["weakness_policy", "Weakness Policy", "WP"],
    ["booster_energy", "Booster Energy", "BE"],
    ["clear_amulet", "Clear Amulet", "CA"],
    ["covert_cloak", "Covert Cloak", "CC"],
    ["loaded_dice", "Loaded Dice", "LD"],
    ["punching_glove", "Punching Glove", "PG"],
    ["heavy_duty_boots", "Heavy-Duty Boots", "HB"],
    ["sitrus_berry", "Sitrus Berry", "SB"],
    ["lum_berry", "Lum Berry", "LB"],
    ["ability_capsule", "Ability Capsule", "AC"],
    ["ability_patch", "Ability Patch", "AP"],
    ["memory_mushroom", "Memory Mushroom", "MM"],
    ["rare_candy", "Rare Candy", "CD"],
    ["pp_up", "PP Up", "PP"],
    ["mint", "Nature Mint", "MT"],
    ["revive", "Revive", "RV"],
    ["potion", "Potion", "PT"],
    ["master_ball", "Master Ball", "MB"],
    ["er_omni_gem", "Omni Gem (ER)", "OG"],
    ["er_frostbite_orb", "Frostbite Orb (ER)", "FO"],
  ];
  const ITEM_SPRITE_BASE = "https://cdn.jsdelivr.net/gh/Heraklines/er-assets@main/images/items";

  const TEMPLATES = [
    {
      key: "tpl-held-reactive",
      badge: "Held · Consumable",
      name: "Repel Charm",
      summary: "Forces the opposing side to switch out on entry, then consumes itself.",
      make: () => ({
        name: "Repel Charm",
        description: "On entry, forces the opposing side to switch out, then consumes itself.",
        kind: "held",
        tier: "GREAT",
        weight: 10,
        maxStack: 3,
        icon: "red_card",
        iconTint: "#f87171",
        customIconDataUrl: "",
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
      key: "tpl-held-booster",
      badge: "Held · Permanent",
      name: "Arcane Lens",
      summary: "Raises the holder's Sp. Atk by 1 stage on entry using V2 blocks.",
      make: () => ({
        name: "Arcane Lens",
        description: "Raises the holder's Sp. Atk by 1 stage on entry.",
        kind: "held",
        tier: "ULTRA",
        weight: 8,
        maxStack: 1,
        icon: "choice_specs",
        iconTint: "#60a5fa",
        customIconDataUrl: "",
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
      key: "tpl-picker-custom",
      badge: "UI Picker · Custom Menu",
      name: "Tactician's Kit",
      summary: "Opens Party Picker → Custom Choice List Modal → runs the chosen option's effect.",
      make: () => ({
        name: "Tactician's Kit",
        description: "Pick a party Pokémon, then choose a tactical upgrade from the menu.",
        kind: "consumable",
        tier: "ULTRA",
        weight: 6,
        maxStack: 1,
        icon: "tm_case",
        iconTint: "#34d399",
        customIconDataUrl: "",
        ui: {
          partyPicker: true,
          partyFilter: "any",
          listPicker: "custom-list",
          listTitle: "Choose a Tactical Upgrade",
          customOptions: [
            {
              id: "opt-heal",
              label: "Field Patch",
              description: "Heal 100% HP",
              effect: { kind: "heal-hp-percent", percent: 100 },
            },
            {
              id: "opt-level",
              label: "Combat Drill",
              description: "+1 Level",
              effect: { kind: "level-up", levels: 1 },
            },
            {
              id: "opt-iv",
              label: "Focus Tonic",
              description: "Raise IVs +5",
              effect: { kind: "boost-iv", amount: 5 },
            },
          ],
        },
        effect: { kind: "heal-hp-percent", percent: 100 },
        chainedEffects: [],
      }),
    },
    {
      key: "tpl-picker-moves",
      badge: "UI Picker · Moves",
      name: "Frontier Scroll",
      summary: "Party Picker → Learnable Moves modal → teaches chosenMove to selectedMon.",
      make: () => ({
        name: "Frontier Scroll",
        description: "Pick a party Pokémon, then choose a learnable move from its list to teach immediately.",
        kind: "consumable",
        tier: "ULTRA",
        weight: 6,
        maxStack: 1,
        icon: "memory_mushroom",
        iconTint: "#fbbf24",
        customIconDataUrl: "",
        ui: {
          partyPicker: true,
          partyFilter: "any",
          listPicker: "learnable-moves",
          listTitle: "Choose a move to teach",
          customOptions: [],
        },
        effect: { kind: "teach-move" },
        chainedEffects: [],
      }),
    },
    {
      key: "tpl-picker-ability",
      badge: "UI Picker · Innates",
      name: "Prism Capsule",
      summary: "Party Picker → ER Innates modal → unlocks or swaps chosenInnate.",
      make: () => ({
        name: "Prism Capsule",
        description: "Pick a party Pokémon and choose an ER Innate from the list to unlock or swap.",
        kind: "consumable",
        tier: "ROGUE",
        weight: 4,
        maxStack: 1,
        icon: "ability_capsule",
        iconTint: "#c084fc",
        customIconDataUrl: "",
        ui: {
          partyPicker: true,
          partyFilter: "any",
          listPicker: "innates",
          listTitle: "Choose an ER Innate",
          customOptions: [],
        },
        effect: { kind: "unlock-innate" },
        chainedEffects: [],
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
  let view = "home"; // "home" | "editor"
  let selectedKey = null;
  let selectedRuleIdx = 0;
  let selectedChoiceIdx = 0;
  let inspTab = "rule"; // "rule" | "checks"
  let homeFilter = "all"; // "all" | "held" | "consumable"
  let listQuery = "";
  let palQuery = "";
  let iconModalOpen = false;

  const whenOptions = () => (vocab?.whens || []).filter(w => w.implemented !== false);
  const condOptions = () => (vocab?.conditions || []).filter(c => c.implemented !== false);
  const effectOptions = () => (vocab?.effects || []).filter(e => e.implemented !== false);

  function stationOfWhen(blockId) {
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
    const req = eff?.requires || [];
    if (req.includes("move") || req.includes("damage")) {
      return "event.after-move-hit";
    }
    if (req.includes("other")) {
      return "event.after-being-hit";
    }
    return "event.on-entry";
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
      icon: String(raw?.icon || "red_card"),
      iconTint: String(raw?.iconTint || ""),
      customIconDataUrl: String(raw?.customIconDataUrl || ""),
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
      base.chainedEffects = Array.isArray(raw?.chainedEffects) ? clone(raw.chainedEffects) : [];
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
      if (!Array.isArray(item.composition) || item.composition.length === 0) {
        errs.push(`${item.name || key}: held item needs at least 1 battle rule`);
      }
    } else if (item.ui?.listPicker === "custom-list" && item.ui.customOptions?.length === 0) {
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
    selectedRuleIdx = 0;
    selectedChoiceIdx = 0;
    iconModalOpen = false;
    view = "editor";
    mode = "studio";
    notify();
  }

  function iconSpriteHtml(item, size = 40) {
    const tint = item.iconTint ? `--is-tint:${esc(item.iconTint)};` : "";
    const meta = ICON_CATALOG.find(x => x[0] === item.icon);
    const abbr = meta ? meta[2] : (item.icon || "IT").slice(0, 2).toUpperCase();
    const src = item.customIconDataUrl || `${ITEM_SPRITE_BASE}/${encodeURIComponent(item.icon || "red_card")}.png`;
    return `<span class="is-spr${item.iconTint ? " has-tint" : ""}" style="width:${size}px;height:${size}px;${tint}">
      <img src="${esc(src)}" alt="" width="${size}" height="${size}" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'" />
      <span class="is-spr-fb" style="display:none">${esc(abbr)}</span>
    </span>`;
  }

  function effectSummary(eff) {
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
          txt = txt.replace(`{${k}}`, String(v));
        }
        return txt.replace(/\{[^}]+\}/g, "…");
      })
      .join(" · ");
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
      return `<label class="is-iparam"><span>${esc(pDef.label || pDef.id)}</span><select ${attrs}>${opts}</select></label>`;
    }
    if (pDef.type === "boolean") {
      return `<label class="is-iparam is-bool"><input type="checkbox" ${attrs}${val ? " checked" : ""} /><span>${esc(pDef.label || pDef.id)}</span></label>`;
    }
    if (pDef.type === "number" || pDef.type === "integer") {
      return `<label class="is-iparam"><span>${esc(pDef.label || pDef.id)}</span><input type="number" ${attrs} value="${esc(val)}"${pDef.min == null ? "" : ` min="${pDef.min}"`}${pDef.max == null ? "" : ` max="${pDef.max}"`}${pDef.step == null ? "" : ` step="${pDef.step}"`} /></label>`;
    }
    return `<label class="is-iparam"><span>${esc(pDef.label || pDef.id)}</span><input type="text" ${attrs} value="${esc(val)}" /></label>`;
  }

  function renderIconModal(cur) {
    if (!iconModalOpen) {
      return "";
    }
    return `<div class="is-modal-backdrop" data-is-act="close-icon-modal">
      <div class="is-icon-modal" role="dialog" aria-label="Choose or upload item icon">
        <header class="is-im-head">
          <div><b>Item Icon &amp; Recolor</b><small>Pick an existing sprite, upload a custom PNG/WebP, or tint it live.</small></div>
          <button type="button" class="bf-btn is-sm is-ghost" data-is-act="close-icon-modal">Done</button>
        </header>
        <div class="is-im-tools">
          <label class="bf-btn is-sm is-primary is-upload-lbl">Upload PNG / WebP<input type="file" accept="image/png,image/webp,image/gif" data-is-upload-icon hidden /></label>
          ${cur.customIconDataUrl ? '<button type="button" class="bf-btn is-sm is-ghost" data-is-act="clear-upload-icon">Use sprite icon</button>' : ""}
          <label class="is-tint-ctl"><span>Recolor Tint</span><input type="color" value="${esc(cur.iconTint || "#34d399")}" data-is-field="iconTint" /></label>
          <div class="is-tint-swatches">${TINT_PRESETS.map(
            ([hex, lbl]) =>
              `<button type="button" class="is-swatch${(cur.iconTint || "") === hex ? " on" : ""}" data-is-tint="${esc(hex)}" title="${esc(lbl)}" style="--sw:${hex || "transparent"}">${hex ? "" : "×"}</button>`,
          ).join("")}</div>
        </div>
        <div class="is-im-grid">${ICON_CATALOG.map(
          ([id, label]) =>
            `<button type="button" class="is-im-opt${!cur.customIconDataUrl && cur.icon === id ? " on" : ""}" data-is-pick-icon="${esc(id)}">${iconSpriteHtml({ ...cur, icon: id, customIconDataUrl: "" }, 32)}<span>${esc(label)}</span></button>`,
        ).join("")}</div>
      </div>
    </div>`;
  }

  function renderShopCard(cur) {
    return `<div class="is-shop-card" data-tier="${esc(cur.tier)}">
      <div class="is-sc-art">${iconSpriteHtml(cur, 56)}</div>
      <div class="is-sc-name">${esc(cur.name)}</div>
      <div class="is-sc-badges">
        <span class="is-sc-tier"><img src="./assets/ui/${TIER_BALL[cur.tier]}" alt="" width="14" height="14" />${esc(TIER_LABEL[cur.tier])}</span>
        <span class="is-sc-kind">${cur.kind === "held" ? (cur.consumable ? "Held · Pop" : "Held") : "Picker UI"}</span>
      </div>
      <div class="is-sc-parchment">${esc(cur.description || "Describe what players read when this item appears in the shop.")}</div>
    </div>`;
  }

  function renderHeldWorkspace(cur, errs) {
    const rules = cur.composition || [];
    if (selectedRuleIdx >= rules.length) {
      selectedRuleIdx = Math.max(0, rules.length - 1);
    }
    const bySt = Object.fromEntries(STATIONS.map(([id]) => [id, []]));
    rules.forEach((r, ri) => bySt[stationOfWhen(r.when?.block)]?.push([r, ri]));

    const track = `<nav class="is-track" aria-label="Turn phases">${STATIONS.map(([id, lbl, col]) => {
      const n = bySt[id].length;
      return `<div class="is-tnode${n > 0 ? " has" : ""}" style="--k:${col}"><b>${esc(lbl)}</b>${n > 0 ? `<em class="num">${n}</em>` : ""}</div>`;
    }).join('<i class="is-tarrow" aria-hidden="true">›</i>')}</nav>`;

    const lanes = `<div class="is-lanes">${STATIONS.map(([id, lbl, col]) => {
      const list = bySt[id];
      return `<section class="is-lane${list.length > 0 ? " has" : ""}" style="--k:${col}">
        ${
          list.length > 0
            ? list
                .map(([r, ri]) => {
                  const paramsChips = (r.do || [])
                    .flatMap(d => Object.entries(d.params || {}).map(([k, v]) => `${k}: ${v}`))
                    .slice(0, 3);
                  return `<article class="is-rcard${ri === selectedRuleIdx ? " sel" : ""}" data-is-sel-rule="${ri}">
                    <header class="is-rc-h"><span class="num">${ri + 1}</span><b>${esc(ruleCardTitle(r))}</b><button type="button" class="is-rc-x" data-is-act="rm-rule" data-ri="${ri}" title="Remove rule">×</button></header>
                    <div class="is-rc-chips">${paramsChips.map(c => `<span class="is-jchip">${esc(c)}</span>`).join("")}${cur.consumable ? '<span class="is-jchip is-pop">Pop item after trigger</span>' : ""}</div>
                  </article>`;
                })
                .join("")
            : `<div class="is-lane-drop"><span>${esc(lbl)}</span></div>`
        }
      </section>`;
    }).join("")}</div>`;

    const pq = palQuery.trim().toLowerCase();
    const effList = effectOptions().filter(
      e =>
        !pq
        || (e.label || "").toLowerCase().includes(pq)
        || e.id.toLowerCase().includes(pq)
        || (e.synonyms || []).some(s => s.toLowerCase().includes(pq)),
    );
    const palette = `<section class="is-palette">
      <div class="is-pal-head">
        <span class="is-pal-title">Effects &amp; Item Blocks Palette</span>
        <input type="search" class="is-pal-q" placeholder="Search 106 effects (e.g. force out, stat stage, heal, scripted move)…" value="${esc(palQuery)}" data-is-palq />
      </div>
      <div class="is-pal-tiles">${effList
        .slice(0, 18)
        .map(
          e =>
            `<button type="button" class="is-medallion" data-is-add-eff="${esc(e.id)}" title="${esc(e.label || e.id)}"><span class="is-med-ico">✦</span><span class="is-med-lbl">${esc((e.label || e.id).replace(/\{[^}]+\}/g, "…").slice(0, 34))}</span></button>`,
        )
        .join("")}</div>
    </section>`;

    const selRule = rules[selectedRuleIdx] || null;
    const whens = whenOptions();
    const conds = condOptions();
    const effs = effectOptions();

    const ruleInspHtml = selRule
      ? `<div class="is-insp-rule">
          <label class="is-iparam"><span>Trigger (When)</span><select data-is-rwhen="${selectedRuleIdx}">${whens
            .map(
              w =>
                `<option value="${esc(w.id)}"${w.id === selRule.when?.block ? " selected" : ""}>${esc(w.label || w.id)}</option>`,
            )
            .join("")}</select></label>
          <div class="is-ip-sec">
            <div class="is-ip-sh"><span>Conditions (If)</span><button type="button" class="bf-btn is-xs" data-is-act="add-if" data-ri="${selectedRuleIdx}">+ If</button></div>
            ${(selRule.if || [])
              .map((c, ci) => {
                const def = conds.find(x => x.id === c.block);
                return `<div class="is-ip-box"><div class="is-ip-row"><select data-is-rif="${selectedRuleIdx}" data-pidx="${ci}">${conds
                  .map(
                    x =>
                      `<option value="${esc(x.id)}"${x.id === c.block ? " selected" : ""}>${esc(x.label || x.id)}</option>`,
                  )
                  .join(
                    "",
                  )}</select><button type="button" class="bf-btn is-xs is-ghost" data-is-act="rm-if" data-ri="${selectedRuleIdx}" data-pidx="${ci}">×</button></div>${(def?.params || []).map(p => renderParamControl(selectedRuleIdx, "if", ci, p, c.params?.[p.id])).join("")}</div>`;
              })
              .join("")}
          </div>
          <div class="is-ip-sec">
            <div class="is-ip-sh"><span>Effects (Do)</span><button type="button" class="bf-btn is-xs" data-is-act="add-do" data-ri="${selectedRuleIdx}">+ Do</button></div>
            ${(selRule.do || [])
              .map((d, di) => {
                const def = effs.find(x => x.id === d.block);
                return `<div class="is-ip-box"><div class="is-ip-row"><select data-is-rdo="${selectedRuleIdx}" data-pidx="${di}">${effs
                  .map(
                    x =>
                      `<option value="${esc(x.id)}"${x.id === d.block ? " selected" : ""}>${esc(x.label || x.id)}</option>`,
                  )
                  .join(
                    "",
                  )}</select>${(selRule.do || []).length > 1 ? `<button type="button" class="bf-btn is-xs is-ghost" data-is-act="rm-do" data-ri="${selectedRuleIdx}" data-pidx="${di}">×</button>` : ""}</div>${(def?.params || []).map(p => renderParamControl(selectedRuleIdx, "do", di, p, d.params?.[p.id])).join("")}</div>`;
              })
              .join("")}
          </div>
          <div class="is-ip-row">
            <label class="is-iparam"><span>Chance %</span><input type="number" min="1" max="100" value="${esc(selRule.chance ?? 100)}" data-is-rchance="${selectedRuleIdx}" /></label>
            <label class="is-iparam is-bool"><input type="checkbox" data-is-field="consumable"${cur.consumable ? " checked" : ""} /><span>Consume on Trigger</span></label>
          </div>
        </div>`
      : '<div class="is-insp-empty">Click any effect medallion below to add a battle rule, or select a card on the board.</div>';

    const checksHtml =
      errs.length === 0
        ? '<div class="is-chk is-ok">✓ Validated — ready to save and deploy to beta.</div>'
        : errs.map(e => `<div class="is-chk is-err">! ${esc(e)}</div>`).join("");

    return `<div class="is-top-strip">
      <div class="is-parchment-plaque">
        <div class="is-pl-head"><span>WHAT PLAYERS READ</span><span class="num">${(cur.description || "").length}/220</span></div>
        <textarea rows="2" maxlength="220" data-is-field="description" placeholder="Write the in-game shop & summary description…">${esc(cur.description)}</textarea>
        <div class="is-budget"><i style="width:${Math.min(100, Math.round(((cur.description || "").length / 220) * 100))}%"></i></div>
      </div>
      <div class="is-pool-plaque">
        <div class="is-pl-title">Shop Pool &amp; Held Behavior</div>
        <div class="is-pool-row">
          <div class="is-tier-seg">${TIERS.map(
            t =>
              `<button type="button" class="is-tbtn${cur.tier === t ? " on" : ""}" data-is-tier="${t}"><img src="./assets/ui/${TIER_BALL[t]}" alt="" width="14" height="14" />${TIER_LABEL[t]}</button>`,
          ).join("")}</div>
          <label class="is-num-pill"><span>Weight</span><input type="number" min="0" max="1000" value="${esc(cur.weight)}" data-is-field="weight" /></label>
          <label class="is-num-pill"><span>Max Stack</span><input type="number" min="1" max="99" value="${esc(cur.maxStack)}" data-is-field="maxStack" /></label>
        </div>
        <div class="is-behavior-row">
          <label class="is-jtoggle${cur.consumable ? " on" : ""}"><input type="checkbox" data-is-field="consumable"${cur.consumable ? " checked" : ""} /><span>Consumable · Pops on trigger</span></label>
          <label class="is-jtoggle${cur.transferable ? " on" : ""}"><input type="checkbox" data-is-field="transferable"${cur.transferable ? " checked" : ""} /><span>Transferable</span></label>
          <select class="is-mini-sel" data-is-field="stackMode" title="Stack Scaling">${STACK_MODES.map(([v, l]) => `<option value="${v}"${cur.stackMode === v ? " selected" : ""}>${l}</option>`).join("")}</select>
          <label class="is-jtoggle${cur.speciesFilter?.notFullyEvolved ? " on" : ""}"><input type="checkbox" data-is-sfilter="notFullyEvolved"${cur.speciesFilter?.notFullyEvolved ? " checked" : ""} /><span>NFE Only</span></label>
        </div>
      </div>
    </div>
    <div class="is-body-grid">
      <div class="is-board-frame">
        <div class="is-frame-tag">Turn-Phase Board</div>
        ${track}
        ${lanes}
        ${palette}
      </div>
      <aside class="is-inspector">
        <div class="is-frame-tag">Rule &amp; Item Inspector</div>
        <nav class="is-itabs">
          <button type="button" class="${inspTab === "rule" ? "on" : ""}" data-is-itab="rule">Rule</button>
          <button type="button" class="${inspTab === "checks" ? "on" : ""}" data-is-itab="checks">Checks${errs.length > 0 ? ` (${errs.length})` : ""}</button>
        </nav>
        ${renderShopCard(cur)}
        ${inspTab === "rule" ? ruleInspHtml : checksHtml}
      </aside>
    </div>`;
  }

  function renderEffectSelectRow(eff, prefixAttr, removeBtn = "") {
    const kind = eff?.kind || "heal-hp-percent";
    const meta = INSTANT_EFFECTS.find(e => e[0] === kind) || INSTANT_EFFECTS[0];
    const [, , pKey, pDef, pMin, pMax] = meta;
    return `<div class="is-ceff-row">
      <select ${prefixAttr}="kind">${INSTANT_EFFECTS.map(([k, l]) => `<option value="${k}"${k === kind ? " selected" : ""}>${l}</option>`).join("")}</select>
      ${pKey ? `<input type="number" class="is-ceff-num" ${prefixAttr}="${pKey}" min="${pMin}" max="${pMax}" value="${esc(eff?.[pKey] ?? pDef)}" />` : ""}
      ${removeBtn}
    </div>`;
  }

  function renderConsumableWorkspace(cur, errs) {
    const ui = cur.ui || {};
    const lpMeta = LIST_PICKERS.find(x => x[0] === (ui.listPicker || "none")) || LIST_PICKERS[0];
    const [, lpLabel, outVar, sampleRows] = lpMeta;
    const customOpts = ui.customOptions || [];
    if (selectedChoiceIdx >= customOpts.length) {
      selectedChoiceIdx = Math.max(0, customOpts.length - 1);
    }

    const modalPreviewRows =
      ui.listPicker === "custom-list"
        ? customOpts.map((o, i) => ({
            label: o.label || `Option ${i + 1}`,
            badge: o.description || effectSummary(o.effect),
            idx: i,
          }))
        : sampleRows.map((s, i) => ({ label: s, badge: outVar || "", idx: i }));

    const activeOpt = ui.listPicker === "custom-list" ? customOpts[selectedChoiceIdx] : null;
    const step3Summary =
      ui.listPicker === "custom-list"
        ? activeOpt
          ? `Runs “${activeOpt.label}”: ${effectSummary(activeOpt.effect)}`
          : "Runs the selected choice's effect"
        : effectSummary(cur.effect);

    return `<div class="is-top-strip is-strip-picker">
      <div class="is-parchment-plaque">
        <div class="is-pl-head"><span>WHAT PLAYERS READ</span><span class="num">${(cur.description || "").length}/220</span></div>
        <textarea rows="2" maxlength="220" data-is-field="description" placeholder="Write the in-game shop description…">${esc(cur.description)}</textarea>
        <div class="is-budget"><i style="width:${Math.min(100, Math.round(((cur.description || "").length / 220) * 100))}%"></i></div>
      </div>
      <div class="is-pool-plaque">
        <div class="is-pl-title">Shop Pool &amp; Icon</div>
        <div class="is-pool-row">
          <div class="is-tier-seg">${TIERS.map(
            t =>
              `<button type="button" class="is-tbtn${cur.tier === t ? " on" : ""}" data-is-tier="${t}"><img src="./assets/ui/${TIER_BALL[t]}" alt="" width="14" height="14" />${TIER_LABEL[t]}</button>`,
          ).join("")}</div>
          <label class="is-num-pill"><span>Weight</span><input type="number" min="0" max="1000" value="${esc(cur.weight)}" data-is-field="weight" /></label>
          <button type="button" class="is-tint-btn" data-is-act="open-icon-modal" style="--sw:${esc(cur.iconTint || "#34d399")}">${esc(cur.iconTint || "Icon / Tint")}</button>
        </div>
      </div>
    </div>
    <div class="is-body-grid">
      <div class="is-flow-canvas">
        <section class="is-fstep">
          <header class="is-fs-head">STEP 1 · TARGET PICKER</header>
          <label class="is-jtoggle${ui.partyPicker === false ? "" : " on"}"><input type="checkbox" data-is-ui="partyPicker"${ui.partyPicker === false ? "" : " checked"} /><span>Party Pokémon Picker</span></label>
          ${
            ui.partyPicker === false
              ? '<div class="is-out-pipe"><span>Runs immediately</span><code>playerRun</code></div>'
              : `<div class="is-fs-sub">Eligibility Filter</div>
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
              `<button type="button" class="is-qchip${(ui.listPicker || "none") === v ? " on" : ""}" data-is-lpicker="${v}">${esc(l)}</button>`,
          ).join("")}</div>
          ${
            ui.listPicker && ui.listPicker !== "none"
              ? `<label class="is-iparam"><span>Modal Header</span><input type="text" value="${esc(ui.listTitle || "")}" placeholder="e.g. Choose a Tactical Upgrade" data-is-ui="listTitle" /></label>
                 <div class="is-out-pipe"><span>Binds selection to</span><code>${esc(outVar)}</code></div>`
              : ""
          }
          ${
            ui.listPicker === "custom-list"
              ? `<div class="is-copt-list">${customOpts
                  .map(
                    (
                      opt,
                      oi,
                    ) => `<div class="is-copt-item${oi === selectedChoiceIdx ? " sel" : ""}" data-is-sel-copt="${oi}">
                      <div class="is-copt-top">
                        <span class="is-copt-n">${oi + 1}.</span>
                        <input type="text" class="is-copt-in" value="${esc(opt.label)}" placeholder="Option label" data-is-copt="${oi}" data-cfield="label" />
                        <input type="text" class="is-copt-sub" value="${esc(opt.description || "")}" placeholder="Badge hint" data-is-copt="${oi}" data-cfield="description" />
                        <button type="button" class="is-rc-x" data-is-act="rm-copt" data-oi="${oi}" title="Remove choice">×</button>
                      </div>
                      ${renderEffectSelectRow(opt.effect, `data-is-copt="${oi}" data-ceff`)}
                    </div>`,
                  )
                  .join("")}
                  <button type="button" class="is-add-choice" data-is-act="add-copt">+ Add choice</button>
                </div>`
              : ui.listPicker && ui.listPicker !== "none"
                ? `<div class="is-auto-list-note">Reads <b>${esc(lpLabel)}</b> dynamically from <code>selectedMon</code> and passes <code>${esc(outVar)}</code> to Step 3.</div>`
                : ""
          }
        </section>
        <div class="is-farrow" aria-hidden="true">→</div>
        <section class="is-fstep">
          <header class="is-fs-head">STEP 3 · EXECUTION &amp; CONSUMPTION</header>
          <div class="is-chain-box">
            <div class="is-chain-pill is-ok">✓ ${esc(step3Summary)}</div>
            ${
              ui.listPicker === "custom-list"
                ? ""
                : `<div class="is-iparam"><span>Primary Effect (uses ${esc(outVar || "selectedMon")})</span>${renderEffectSelectRow(cur.effect, "data-is-eff")}</div>`
            }
            ${(cur.chainedEffects || [])
              .map(
                (ce, ci) =>
                  `<div class="is-iparam"><span>Chained Follow-Up #${ci + 2}</span>${renderEffectSelectRow(ce, `data-is-chain="${ci}" data-cheff`, `<button type="button" class="is-rc-x" data-is-act="rm-chain" data-ci="${ci}">×</button>`)}</div>`,
              )
              .join("")}
            <button type="button" class="bf-btn is-xs" data-is-act="add-chain">+ Chain follow-up effect</button>
          </div>
          <div class="is-chain-pill is-target">Target: ${ui.partyPicker === false ? "Player Run" : "selectedMon"}</div>
          <div class="is-chain-pill is-consume">Consume 1× ${esc(cur.name)}</div>
        </section>
      </div>
      <aside class="is-inspector">
        <div class="is-frame-tag">Live In-Game UI Preview</div>
        ${renderShopCard(cur)}
        ${
          ui.listPicker && ui.listPicker !== "none"
            ? `<div class="is-modal-preview">
                <div class="is-mp-head">${esc(ui.listTitle || `Choose ${lpLabel}`)}</div>
                <div class="is-mp-rows">${modalPreviewRows
                  .slice(0, 6)
                  .map(
                    r =>
                      `<button type="button" class="is-mp-row${r.idx === selectedChoiceIdx ? " on" : ""}" data-is-sel-copt="${r.idx}"><span class="is-mp-cur">▸</span><b>${esc(r.label)}</b><small>${esc(r.badge)}</small></button>`,
                  )
                  .join("")}</div>
              </div>`
            : ""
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
        && (!q || v.name.toLowerCase().includes(q) || k.includes(q) || (v.description || "").toLowerCase().includes(q)),
    );
    root.innerHTML = `<div class="is-home">
      <div class="is-home-bar">
        <input type="search" class="is-home-q" placeholder="Search custom items by name or description…" value="${esc(listQuery)}" data-is-search />
        <div class="is-home-pills">
          <button type="button" class="is-qchip${homeFilter === "all" ? " on" : ""}" data-is-hfilter="all">All (${entries.length})</button>
          <button type="button" class="is-qchip${homeFilter === "held" ? " on" : ""}" data-is-hfilter="held">Held Battle Items</button>
          <button type="button" class="is-qchip${homeFilter === "consumable" ? " on" : ""}" data-is-hfilter="consumable">Consumable / Picker UI</button>
        </div>
        <button type="button" class="is-save-gold" data-is-act="new">+ New item</button>
      </div>
      <section class="is-tpl-strip">
        <div class="is-pl-title">Start from a Decomposed Template</div>
        <div class="is-tpl-grid">${TEMPLATES.map(
          t => `<button type="button" class="is-tpl-card" data-is-tpl="${t.key}">
            <span class="is-tpl-badge">${esc(t.badge)}</span>
            <b>${esc(t.name)}</b>
            <small>${esc(t.summary)}</small>
          </button>`,
        ).join("")}</div>
      </section>
      <section class="is-idx-wrap">
        <table class="is-idx">
          <thead><tr><th>Custom Item</th><th>What players read</th><th>Kind</th><th>Tier</th><th>Weight</th></tr></thead>
          <tbody>
            ${
              filtered.length > 0
                ? filtered
                    .map(
                      ([k, v]) => `<tr data-is-open="${esc(k)}">
                        <td><div class="is-idx-nm">${iconSpriteHtml(v, 28)}<span><b>${esc(v.name)}</b><small>${esc(k)}</small></span></div></td>
                        <td><div class="is-idx-ds">${esc(v.description)}</div></td>
                        <td><span class="is-sc-kind">${v.kind === "held" ? "Held" : "Picker UI"}</span></td>
                        <td><span class="is-sc-tier"><img src="./assets/ui/${TIER_BALL[v.tier]}" alt="" width="14" height="14" />${esc(TIER_LABEL[v.tier])}</span></td>
                        <td class="num">${v.weight}</td>
                      </tr>`,
                    )
                    .join("")
                : '<tr><td colspan="5" class="is-idx-empty">No custom items saved yet. Pick any template above or click <b>+ New item</b> to craft one.</td></tr>'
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
    const dirty = !eq(state[selectedKey], baseline[selectedKey]);

    root.innerHTML = `<div class="is-v9">
      <header class="is-v9-head">
        <button type="button" class="is-crumb" data-is-act="back-home">← ITEMS / ITEM STUDIO</button>
        <div class="is-hero-id">
          <button type="button" class="is-pedestal" data-is-act="open-icon-modal" title="Change or upload item icon & recolor">${iconSpriteHtml(cur, 44)}</button>
          <input type="text" class="is-title-in" value="${esc(cur.name)}" data-is-field="name" maxlength="40" aria-label="Item name" />
          ${dirty ? '<span class="bf-dirty-dot" title="Unsaved changes"></span>' : ""}
        </div>
        <div class="is-kind-seg" role="group" aria-label="Item kind">
          <button type="button" class="${cur.kind === "held" ? "on" : ""}" data-is-kind="held">Held Battle Item</button>
          <button type="button" class="${cur.kind === "consumable" ? "on" : ""}" data-is-kind="consumable">Consumable / Picker UI</button>
        </div>
        <div class="is-head-r">
          <button type="button" class="bf-btn is-sm is-ghost" data-is-act="delete">Delete</button>
          <button type="button" class="is-save-gold" data-is-act="trigger-save">Save item</button>
        </div>
      </header>
      ${cur.kind === "held" ? renderHeldWorkspace(cur, errs) : renderConsumableWorkspace(cur, errs)}
      ${renderIconModal(cur)}
    </div>`;
  }

  function handleClick(e) {
    const t = e.target.closest(
      "[data-is-open],[data-is-hfilter],[data-is-tpl],[data-is-act],[data-is-kind],[data-is-tier],[data-is-sel-rule],[data-is-add-eff],[data-is-itab],[data-is-pfilter],[data-is-lpicker],[data-is-sel-copt],[data-is-pick-icon],[data-is-tint]",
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
    if (t.dataset.isTpl) {
      createFromTemplate(TEMPLATES.find(x => x.key === t.dataset.isTpl));
      return true;
    }
    const act = t.dataset.isAct;
    if (act === "new") {
      createFromTemplate(TEMPLATES[0]);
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
      callbacks.render?.();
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
    if (act === "clear-upload-icon") {
      cur.customIconDataUrl = "";
      notify();
      return true;
    }
    if (t.dataset.isPickIcon) {
      cur.icon = t.dataset.isPickIcon;
      cur.customIconDataUrl = "";
      notify();
      return true;
    }
    if (t.dataset.isTint !== undefined) {
      cur.iconTint = t.dataset.isTint;
      notify();
      return true;
    }
    if (t.dataset.isKind) {
      state[selectedKey] = normalizeItem({ ...cur, kind: t.dataset.isKind }, selectedKey);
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
      inspTab = "rule";
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isItab) {
      inspTab = t.dataset.isItab;
      callbacks.render?.();
      return true;
    }
    if (t.dataset.isAddEff) {
      const effDef = effectOptions().find(x => x.id === t.dataset.isAddEff);
      const params = {};
      for (const p of effDef?.params || []) {
        if (p.default !== undefined) {
          params[p.id] = p.default;
        }
      }
      cur.composition = cur.composition || [];
      cur.composition.push({
        key: `rule-${cur.composition.length + 1}`,
        when: { block: defaultWhenForEffect(effDef) },
        if: [],
        do: [{ block: t.dataset.isAddEff, params }],
        chance: 100,
      });
      selectedRuleIdx = cur.composition.length - 1;
      inspTab = "rule";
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
      cur.ui.listPicker = t.dataset.isLpicker;
      if (t.dataset.isLpicker === "custom-list" && cur.ui.customOptions?.length === 0) {
        cur.ui.customOptions = [
          {
            id: "opt-1",
            label: "Option 1",
            description: "Heal 50% HP",
            effect: { kind: "heal-hp-percent", percent: 50 },
          },
        ];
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
        r.if.push({ block: fc.id, params: {} });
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
    if (act === "add-chain") {
      cur.chainedEffects = cur.chainedEffects || [];
      cur.chainedEffects.push({ kind: "cure-status" });
      notify();
      return true;
    }
    if (act === "rm-chain") {
      cur.chainedEffects.splice(Number(t.dataset.ci), 1);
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
    if (el.dataset.isPalq !== undefined) {
      palQuery = el.value;
      callbacks.render?.();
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
        cur.customIconDataUrl = String(reader.result || "");
        notify();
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
    if (el.dataset.isSfilter) {
      cur.speciesFilter = cur.speciesFilter || { species: [], types: [], notFullyEvolved: false };
      cur.speciesFilter[el.dataset.isSfilter] = el.type === "checkbox" ? el.checked : el.value;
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
      cur.composition[Number(el.dataset.isRdo)].do[Number(el.dataset.pidx)] = { block: el.value, params: {} };
      notify();
      return true;
    }
    if (el.dataset.isRif !== undefined) {
      cur.composition[Number(el.dataset.isRif)].if[Number(el.dataset.pidx)] = { block: el.value, params: {} };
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
      view = "home";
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
