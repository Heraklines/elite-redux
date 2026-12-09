/**
 * Mystery Encounter Studio — Visual Asset Resolvers & Searchable Picker Modals.
 * Eliminates raw numeric IDs everywhere: every Species, Trainer, Item/Relic,
 * Ability/Innate, Move, and Effect is chosen visually with live sprites & search.
 */
(() => {
  const RAW_ASSETS = "https://raw.githubusercontent.com/Heraklines/er-assets/main";
  const POKEAPI_SPRITE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
  const ITEM_ATLAS_RAW = `${RAW_ASSETS}/images/items.png`;

  const TYPE_COLORS = {
    NORMAL: "#a8a77a",
    FIRE: "#ee8130",
    WATER: "#6390f0",
    ELECTRIC: "#f7d02c",
    GRASS: "#7ac74c",
    ICE: "#96d9d6",
    FIGHTING: "#c22e28",
    POISON: "#a33ea1",
    GROUND: "#e2bf65",
    FLYING: "#a98ff3",
    PSYCHIC: "#f95587",
    BUG: "#a6b91a",
    ROCK: "#b6a136",
    GHOST: "#735797",
    DRAGON: "#6f35fc",
    DARK: "#705746",
    STEEL: "#b7b7ce",
    FAIRY: "#d685ad",
  };

  const EFFECT_PALETTE = [
    {
      group: "Money & Economy",
      items: [
        { kind: "giveMoney", icon: "₽+", title: "Give Money", desc: "Reward flat or wave-scaled Pokédollars." },
        { kind: "takeMoney", icon: "₽−", title: "Take Money", desc: "Charge the player Pokédollars." },
      ],
    },
    {
      group: "Healing & Hazards",
      items: [
        {
          kind: "healParty",
          icon: "♥+",
          title: "Heal Entire Party",
          desc: "Restore % HP (optionally cure status or revive).",
        },
        {
          kind: "healTarget",
          icon: "♥",
          title: "Heal One Pokémon",
          desc: "Restore % HP to the chosen or lead Pokémon.",
        },
        {
          kind: "damageParty",
          icon: "⚡",
          title: "Damage Entire Party",
          desc: "Deal % recoil/hazard damage across the team.",
        },
        {
          kind: "damageTarget",
          icon: "💢",
          title: "Damage One Pokémon",
          desc: "Deal % HP damage to a single Pokémon.",
        },
        {
          kind: "inflictStatus",
          icon: "☠",
          title: "Inflict Status",
          desc: "Apply Poison, Burn, Paralysis, Sleep, or Freeze.",
        },
        { kind: "cureStatus", icon: "✦", title: "Cure Status", desc: "Cleanse status conditions from target Pokémon." },
      ],
    },
    {
      group: "Pokémon Power-Ups & Roster",
      items: [
        {
          kind: "grantAbility",
          icon: "★",
          title: "Grant Ability / Innate",
          desc: "Assign any Ability Studio or vanilla ability, or unlock all Innates!",
        },
        { kind: "teachMove", icon: "📘", title: "Teach Move", desc: "Teach a specific or rolled move to a Pokémon." },
        {
          kind: "addPokemonToParty",
          icon: "⚪",
          title: "Recruit Pokémon",
          desc: "Add a specific, rolled, or Custom Mon to the player's party.",
        },
        { kind: "grantLevels", icon: "▲", title: "Grant Levels", desc: "Level up target Pokémon immediately." },
        { kind: "grantExp", icon: "XP", title: "Grant Bonus EXP", desc: "Award wave-scaled EXP points." },
        { kind: "boostIVs", icon: "IV+", title: "Boost IVs", desc: "Permanently raise IVs on target Pokémon." },
        { kind: "changeNature", icon: "🌿", title: "Change Nature", desc: "Alter a Pokémon's Nature for the run." },
        { kind: "changeFriendship", icon: "💛", title: "Change Friendship", desc: "Raise or lower friendship." },
        {
          kind: "removePickedPokemon",
          icon: "👋",
          title: "Release Chosen Mon",
          desc: "Sacrifice or release the picked Pokémon (if party > 1).",
        },
      ],
    },
    {
      group: "Items & Relics (Item Studio)",
      items: [
        {
          kind: "giveHeldItem",
          icon: "🎒",
          title: "Give Held Item",
          desc: "Attach any standard or Item Studio held item to a Pokémon.",
        },
        {
          kind: "givePersistentModifier",
          icon: "💎",
          title: "Give Relic / Charm",
          desc: "Grant a run-wide Relic, Charm, or Item Studio passive.",
        },
        {
          kind: "transmuteHeldItem",
          icon: "⚗",
          title: "Transmute Held Item",
          desc: "Transform a held item into a new item or relic.",
        },
        {
          kind: "removeHeldItem",
          icon: "🗑",
          title: "Remove Held Item",
          desc: "Strip a held item from the target Pokémon.",
        },
      ],
    },
    {
      group: "World & Story",
      items: [
        {
          kind: "warpNextBiome",
          icon: "🌀",
          title: "Warp to Biome",
          desc: "Transport the run directly to a chosen Biome.",
        },
        {
          kind: "queueEncounter",
          icon: "📜",
          title: "Queue Follow-Up Event",
          desc: "Increase chance to meet another Mystery Encounter later.",
        },
        {
          kind: "showMessage",
          icon: "💬",
          title: "Show Message",
          desc: "Display an extra narrative beat mid-sequence.",
        },
        {
          kind: "setRunFlag",
          icon: "🚩",
          title: "Set Run / Faction Flag",
          desc: "Persist a named flag across the entire run for quests, factions, and pacts.",
        },
        {
          kind: "incRunCounter",
          icon: "📊",
          title: "Adjust Faction / Quest Counter",
          desc: "Increment or decrement a persisted run counter (e.g. faction.syndicate_rep).",
        },
      ],
    },
    {
      group: "Meta, Shop & ER Mutators",
      items: [
        {
          kind: "giveVoucher",
          icon: "🎟",
          title: "Grant Egg Voucher",
          desc: "Award Regular, Plus, or Premium Egg Gacha vouchers.",
        },
        {
          kind: "giveEgg",
          icon: "🥚",
          title: "Grant Egg",
          desc: "Add a Common, Rare, Epic, Legendary, or Manaphy Egg directly to the incubator.",
        },
        {
          kind: "givePokeballs",
          icon: "🔴",
          title: "Give Poké Balls",
          desc: "Stock up Poké, Great, Ultra, Rogue, or Master Balls.",
        },
        {
          kind: "addBonusType",
          icon: "🔺",
          title: "Add 3rd Bonus Type",
          desc: "Grant an Elite Redux 3rd elemental typing to a party Pokémon.",
        },
        {
          kind: "changeTeraType",
          icon: "💎",
          title: "Change Tera Type",
          desc: "Rewrite a party Pokémon's Tera Type for the rest of the run.",
        },
        {
          kind: "upgradeShiny",
          icon: "✨",
          title: "Shiny Upgrade",
          desc: "Awaken or upgrade a Pokémon to Shiny Tier 1, 2, or 3.",
        },
        {
          kind: "tempBattleBoost",
          icon: "⚡",
          title: "Temp Battle Stat Boost",
          desc: "Grant temporary X-Item / Crit stage boosts for N waves.",
        },
        {
          kind: "applyRunAura",
          icon: "🌌",
          title: "Apply Run-Wide Aura",
          desc: "Attach a persistent cross-studio V2 Battle Rule aura to the player side or field.",
        },
        {
          kind: "modifyShop",
          icon: "🏪",
          title: "Upgrade Reward Shop",
          desc: "Add extra reward shop slots (permanent or timed), heal discounts, or interest.",
        },
        {
          kind: "grantRandomEggMove",
          icon: "🥚",
          title: "Teach Random Egg Move",
          desc: "Unlocks and teaches a real Egg Move from the Pokémon's species egg-move pool.",
        },
        {
          kind: "grantKeyItem",
          icon: "🔑",
          title: "Grant Key Item / Charm",
          desc: "Award Mega Bracelet, Tera Orb, DNA Splicers, Lock Capsule, Shiny Charm, etc.",
        },
        {
          kind: "tradePokemon",
          icon: "🔄",
          title: "Trade Party Pokémon",
          desc: "Swap the chosen or lead Pokémon for a specified/rolled species at matching level.",
        },
      ],
    },
    {
      group: "Chaos, Fusion & Stage Choreography",
      items: [
        {
          kind: "grantStarterCandy",
          icon: "🍬",
          title: "Grant Starter Candy",
          desc: "Award persistent Starter Candy for the target Pokémon's root starter species.",
        },
        {
          kind: "restorePP",
          icon: "🔋",
          title: "Restore Move PP",
          desc: "Restore move PP (partial or full 100%) for target or entire party.",
        },
        {
          kind: "grantVitamin",
          icon: "💊",
          title: "Grant Vitamin Booster",
          desc: "Award save-safe HP Up / Protein / Iron / Calcium / Zinc / Carbos.",
        },
        {
          kind: "replaceTypes",
          icon: "🎨",
          title: "Rewrite Pokémon Typing",
          desc: "Overwrite a Pokémon's primary (and optional secondary) elemental typing.",
        },
        {
          kind: "shuffleParty",
          icon: "🔀",
          title: "Shuffle Party Types / Abilities",
          desc: "Rotate and scramble either Types or Abilities across all living party members.",
        },
        {
          kind: "randomizeParty",
          icon: "🌀",
          title: "Randomize Entire Party",
          desc: "Weird-Dream chaos: transform every living party member into a higher-BST random species.",
        },
        {
          kind: "clonePartyMon",
          icon: "🧬",
          title: "Clone Party Pokémon",
          desc: "Duplicate the chosen or lead Pokémon into an open party slot (if party < 6).",
        },
        {
          kind: "fusePickedMons",
          icon: "⚗️",
          title: "Fuse Two Party Pokémon",
          desc: "DNA-splice the 1st and 2nd picked party Pokémon into a single fusion.",
        },
        {
          kind: "unfuseMon",
          icon: "✂️",
          title: "Unfuse Party Pokémon",
          desc: "Separate a fused party Pokémon back to its base species.",
        },
        {
          kind: "forceFormChange",
          icon: "🦋",
          title: "Trigger Form Change",
          desc: "Switch or cycle a multi-form Pokémon into another form.",
        },
        {
          kind: "stageCue",
          icon: "🎭",
          title: "Stage Cue (Reveal / Slide / Flash)",
          desc: "Unmask a silhouette actor, show/hide or slide sprites off-stage, or flash screen tint.",
        },
      ],
    },
  ];

  const trainerAtlasCache = new Map();

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function humanize(key) {
    return String(key || "")
      .replace(/^custom:/, "")
      .replace(/^ER_CUSTOM_/, "")
      .replace(/^SPECIES_/, "")
      .split(/[_-]+/)
      .filter(Boolean)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");
  }

  function pokemonSpriteHtml(speciesObj, fallbackId, size = 44, isShiny = false) {
    const slug = speciesObj?.slug;
    const dex = speciesObj?.dex || speciesObj?.id || fallbackId || 25;
    const primary = slug
      ? `${RAW_ASSETS}/images/pokemon/elite-redux/${slug}/${isShiny ? "front_shiny" : "front"}.png`
      : `${POKEAPI_SPRITE}/${isShiny ? "shiny/" : ""}${dex}.png`;
    const fallback = `${POKEAPI_SPRITE}/${isShiny ? "shiny/" : ""}${dex}.png`;
    return `<img class="es-pkmn-spr" src="${esc(primary)}" data-fb="${esc(fallback)}" alt="" style="width:${size}px;height:${size}px;" loading="lazy" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.onerror=null;this.style.opacity='0.35';}" />`;
  }

  function itemSpriteHtml(itemKey, customItems, scale = 1.5) {
    const clean = String(itemKey || "");
    if (clean.startsWith("custom:")) {
      const slug = clean.slice(7);
      const ci = (customItems || []).find(x => (x.key || x.slug) === slug);
      const url =
        ci?.item?.customIconDataUrl || (ci?.item?.customIconUrl ? `${RAW_ASSETS}/${ci.item.customIconUrl}` : "");
      if (url) {
        return `<img class="es-item-spr" src="${esc(url)}" alt="" style="width:${Math.round(22 * scale)}px;height:${Math.round(22 * scale)}px;" />`;
      }
      const iconKey = ci?.item?.icon;
      if (iconKey) {
        return itemSpriteHtml(iconKey, null, scale);
      }
    }
    const icons = window.erGetItemIcons?.();
    const entry =
      window.erResolveItemIcon?.(clean)
      || icons?.items?.[clean]
      || icons?.sprites?.[clean.toLowerCase()]
      || icons?.items?.[clean.toUpperCase()];
    if (entry && typeof entry.x === "number") {
      const atlas = icons._atlas || { w: 491, h: 767 };
      const s = Math.max(1, scale);
      const w = Math.round(entry.w * s);
      const h = Math.round(entry.h * s);
      return `<span class="es-atlas-item" style="width:${w}px;height:${h}px;background-image:url('${ITEM_ATLAS_RAW}');background-size:${Math.round(atlas.w * s)}px ${Math.round(atlas.h * s)}px;background-position:${-Math.round(entry.x * s)}px ${-Math.round(entry.y * s)}px;" aria-hidden="true"></span>`;
    }
    if (entry?.url) {
      const raw = entry.url.replace(
        "cdn.jsdelivr.net/gh/Heraklines/er-assets@main",
        "raw.githubusercontent.com/Heraklines/er-assets/main",
      );
      return `<img class="es-item-spr" src="${esc(raw)}" alt="" style="width:${Math.round(20 * scale)}px;height:${Math.round(20 * scale)}px;" />`;
    }
    return `<img class="es-item-spr" src="./assets/ui/ball-poke.webp" alt="" style="width:${Math.round(20 * scale)}px;height:${Math.round(20 * scale)}px;" />`;
  }

  function parseFirstAtlasFrame(atlas) {
    if (!atlas || typeof atlas !== "object") {
      return null;
    }
    if (Array.isArray(atlas.textures) && atlas.textures[0]) {
      const t = atlas.textures[0];
      const f = Array.isArray(t.frames) ? t.frames[0] : null;
      const fr = f?.frame || f;
      if (fr?.w && fr.h) {
        return { x: fr.x || 0, y: fr.y || 0, w: fr.w, h: fr.h, sw: t.size?.w || 0, sh: t.size?.h || 0 };
      }
    }
    if (atlas.frames && typeof atlas.frames === "object") {
      const first = Array.isArray(atlas.frames) ? atlas.frames[0] : Object.values(atlas.frames)[0];
      const fr = first?.frame || first;
      if (fr?.w && fr.h) {
        return {
          x: fr.x || 0,
          y: fr.y || 0,
          w: fr.w,
          h: fr.h,
          sw: atlas.meta?.size?.w || 0,
          sh: atlas.meta?.size?.h || 0,
        };
      }
    }
    return null;
  }

  function hydrateTrainerSprites(root) {
    if (!root) {
      return;
    }
    root.querySelectorAll("[data-es-trainer-file]").forEach(el => {
      const file = el.dataset.esTrainerFile;
      const targetH = Number(el.dataset.esTrainerH) || 104;
      if (!file) {
        return;
      }
      const paint = info => {
        if (!el.isConnected || !info) {
          return;
        }
        const scale = Math.min(2, targetH / Math.max(1, info.h));
        el.style.width = `${Math.round(info.w * scale)}px`;
        el.style.height = `${Math.round(info.h * scale)}px`;
        el.style.backgroundImage = `url("${RAW_ASSETS}/images/trainer/${file}.png")`;
        el.style.backgroundRepeat = "no-repeat";
        el.style.backgroundPosition = `${-Math.round(info.x * scale)}px ${-Math.round(info.y * scale)}px`;
        if (info.sw && info.sh) {
          el.style.backgroundSize = `${Math.round(info.sw * scale)}px ${Math.round(info.sh * scale)}px`;
        }
        el.style.imageRendering = "pixelated";
        el.classList.add("is-loaded");
      };
      if (trainerAtlasCache.has(file)) {
        paint(trainerAtlasCache.get(file));
        return;
      }
      fetch(`${RAW_ASSETS}/images/trainer/${file}.json`)
        .then(r => (r.ok ? r.json() : null))
        .then(atlas => {
          const info = parseFirstAtlasFrame(atlas);
          trainerAtlasCache.set(file, info);
          paint(info);
        })
        .catch(() => trainerAtlasCache.set(file, null));
    });
  }

  // -------------------------------------------------------------------------
  // Unified Visual Picker Modal Controller
  // -------------------------------------------------------------------------

  let activePicker = null; // { kind, title, query, filter, varOptions, data, onPick }

  function renderPickerBody(ctx) {
    const p = activePicker;
    if (!p) {
      return "";
    }
    const q = (p.query || "").trim().toLowerCase();

    if (p.kind === "species") {
      let list = ctx.speciesList || [];
      if (p.filter === "custom") {
        list = list.filter(s => s.id >= 10000);
      } else if (p.filter === "legends") {
        list = list.filter(s => (s.bst || 0) >= 580);
      }
      if (q) {
        list = list.filter(s => `${s.name} ${s.slug || ""} ${s.id} ${s.dex || ""}`.toLowerCase().includes(q));
      }
      const shown = list.slice(0, 72);
      return `
        <div class="es-pick-filters">
          <button type="button" class="es-chip ${p.filter ? "" : "is-on"}" data-es-pk-filter="">All (${(ctx.speciesList || []).length})</button>
          <button type="button" class="es-chip ${p.filter === "legends" ? "is-on" : ""}" data-es-pk-filter="legends">High BST / Bosses</button>
          <button type="button" class="es-chip ${p.filter === "custom" ? "is-on" : ""}" data-es-pk-filter="custom">★ Redux / Forms</button>
          ${(p.varOptions || []).map(vn => `<button type="button" class="es-token-chip" data-es-pk-var="${esc(vn)}">Use Rolled {{${esc(vn)}}}</button>`).join("")}
        </div>
        <div class="es-pick-grid is-species">
          ${shown.length === 0 ? `<div class="es-pick-empty">No Pokémon matched "${esc(p.query)}".</div>` : ""}
          ${shown
            .map(
              s => `
            <button type="button" class="es-pick-card" data-es-pk-val="${s.id}">
              ${pokemonSpriteHtml(s, s.id, 52, false)}
              <div class="es-pick-name">${esc(s.name)}</div>
              <div class="es-pick-sub">#${s.dex || s.id}${s.bst ? ` · BST ${s.bst}` : ""}</div>
            </button>`,
            )
            .join("")}
        </div>
        ${list.length > shown.length ? `<div class="es-pick-more">Showing ${shown.length} of ${list.length} — type a name to narrow down.</div>` : ""}
      `;
    }

    if (p.kind === "trainer") {
      const customTrainers = ctx.getCustomTrainers() || [];
      const builtIns = (ctx.trainerClasses || []).map((tc, idx) => ({
        idx,
        name: humanize(tc.name),
        rawName: tc.name,
        sprite: tc.sprite,
        genders: tc.genders,
      }));
      const isCustomTab = p.filter === "custom";
      const list = isCustomTab
        ? customTrainers.filter(ct => !q || `${ct.name} ${ct.key}`.toLowerCase().includes(q))
        : builtIns.filter(t => !q || `${t.name} ${t.rawName}`.toLowerCase().includes(q));
      const shown = list.slice(0, 60);

      return `
        <div class="es-pick-filters">
          <button type="button" class="es-chip ${isCustomTab ? "" : "is-on"}" data-es-pk-filter="">Built-in Classes (${builtIns.length})</button>
          <button type="button" class="es-chip ${isCustomTab ? "is-on" : ""}" data-es-pk-filter="custom">★ Custom Trainers (${customTrainers.length})</button>
        </div>
        <div class="es-pick-grid is-trainers">
          ${shown.length === 0 ? `<div class="es-pick-empty">No trainers matched "${esc(p.query)}".</div>` : ""}
          ${
            isCustomTab
              ? shown
                  .map(
                    ct => `
                <button type="button" class="es-pick-card" data-es-pk-custom-trainer="${esc(ct.key)}">
                  <div class="es-trainer-frame" data-es-trainer-file="${esc(ct.spriteKey || "ace_trainer_m")}" data-es-trainer-h="56"></div>
                  <div class="es-pick-name">★ ${esc(ct.name || ct.key)}</div>
                  <div class="es-pick-sub">Custom Boss</div>
                </button>`,
                  )
                  .join("")
              : shown
                  .map(t => {
                    const file = `${t.sprite}${t.genders ? "_m" : ""}`;
                    return `
                  <button type="button" class="es-pick-card" data-es-pk-val="${t.idx}">
                    <div class="es-trainer-frame" data-es-trainer-file="${esc(file)}" data-es-trainer-h="56"></div>
                    <div class="es-pick-name">${esc(t.name)}</div>
                    <div class="es-pick-sub">${t.genders ? "M / F variants" : "Standard"}</div>
                  </button>`;
                  })
                  .join("")
          }
        </div>
      `;
    }

    if (p.kind === "item") {
      const customItems = ctx.getCustomItems() || [];
      const heldMap = new Map((ctx.heldItems || []).map(h => [h.key, h.label]));
      const std = (ctx.itemsList || []).map(it => ({
        key: it.key,
        name: heldMap.get(it.key) || humanize(it.key),
        tier: it.tier || "COMMON",
        isCustom: false,
      }));
      // Include held items not already in items.json
      const seen = new Set(std.map(x => x.key));
      for (const h of ctx.heldItems || []) {
        if (!seen.has(h.key)) {
          std.push({ key: h.key, name: h.label || humanize(h.key), tier: "GREAT", isCustom: false });
          seen.add(h.key);
        }
      }
      const customs = customItems.map(ci => ({
        key: `custom:${ci.key || ci.slug}`,
        name: ci.item?.name || ci.name || humanize(ci.key),
        tier: ci.item?.tier || "ROGUE",
        isCustom: true,
      }));
      let list = p.filter === "custom" ? customs : [...customs, ...std];
      if (q) {
        list = list.filter(x => `${x.name} ${x.key} ${x.tier}`.toLowerCase().includes(q));
      }
      const shown = list.slice(0, 72);
      return `
        <div class="es-pick-filters">
          <button type="button" class="es-chip ${p.filter ? "" : "is-on"}" data-es-pk-filter="">All Items & Relics (${customs.length + std.length})</button>
          <button type="button" class="es-chip ${p.filter === "custom" ? "is-on" : ""}" data-es-pk-filter="custom">★ Item Studio (${customs.length})</button>
          ${(p.varOptions || []).map(vn => `<button type="button" class="es-token-chip" data-es-pk-var="${esc(vn)}">Use Rolled {{${esc(vn)}}}</button>`).join("")}
        </div>
        <div class="es-pick-grid is-items">
          ${shown.length === 0 ? `<div class="es-pick-empty">No items matched "${esc(p.query)}".</div>` : ""}
          ${shown
            .map(
              it => `
            <button type="button" class="es-pick-card is-item-row" data-es-pk-val="${esc(it.key)}">
              <div class="es-pick-icon-box">${itemSpriteHtml(it.key, customItems, 1.5)}</div>
              <div style="text-align:left;min-width:0;">
                <div class="es-pick-name">${it.isCustom ? "★ " : ""}${esc(it.name)}</div>
                <div class="es-pick-sub"><span class="es-pill tier-${esc(it.tier)}">${esc(it.tier)}</span></div>
              </div>
            </button>`,
            )
            .join("")}
        </div>
      `;
    }

    if (p.kind === "ability") {
      const customs = (ctx.getCustomAbilities() || []).map(a => ({
        id: a.id,
        name: a.name || a.const || `Custom #${a.id}`,
        description: a.description || "Staff-authored Ability Studio ability.",
        isCustom: true,
      }));
      const std = (ctx.abilitiesList || []).map(a => ({ ...a, isCustom: a.id >= 20000 }));
      let list = p.filter === "custom" ? customs : [...customs, ...std];
      if (q) {
        list = list.filter(a => `${a.name} ${a.description || ""} ${a.id}`.toLowerCase().includes(q));
      }
      const shown = list.slice(0, 60);
      return `
        <div class="es-pick-filters">
          <button type="button" class="es-chip ${p.filter ? "" : "is-on"}" data-es-pk-filter="">All Abilities (${list.length})</button>
          <button type="button" class="es-chip ${p.filter === "custom" ? "is-on" : ""}" data-es-pk-filter="custom">★ Ability Studio (${customs.length})</button>
        </div>
        <div class="es-pick-list">
          ${shown.length === 0 ? `<div class="es-pick-empty">No abilities matched "${esc(p.query)}".</div>` : ""}
          ${shown
            .map(
              a => `
            <button type="button" class="es-pick-row" data-es-pk-val="${a.id}">
              <div class="es-pick-row-top">
                <strong>${a.isCustom ? "★ " : ""}${esc(a.name)}</strong>
                <span class="es-pick-sub">#${a.id}</span>
              </div>
              <div class="es-pick-desc">${esc((a.description || "").slice(0, 140))}</div>
            </button>`,
            )
            .join("")}
        </div>
      `;
    }

    if (p.kind === "move") {
      let list = ctx.movesList || [];
      if (q) {
        list = list.filter(m => `${m.name} ${m.type || ""} ${m.category || ""} ${m.id}`.toLowerCase().includes(q));
      }
      const shown = list.slice(0, 60);
      return `
        <div class="es-pick-filters">
          ${(p.varOptions || []).map(vn => `<button type="button" class="es-token-chip" data-es-pk-var="${esc(vn)}">Use Rolled {{${esc(vn)}}}</button>`).join("")}
        </div>
        <div class="es-pick-list">
          ${shown.length === 0 ? `<div class="es-pick-empty">No moves matched "${esc(p.query)}".</div>` : ""}
          ${shown
            .map(m => {
              const col = TYPE_COLORS[m.type] || "#84a399";
              return `
              <button type="button" class="es-pick-row" data-es-pk-val="${m.id}">
                <div class="es-pick-row-top">
                  <strong>${esc(m.name)}</strong>
                  <span style="display:flex;gap:6px;align-items:center;">
                    <span class="es-type-dot" style="background:${col};">${esc(m.type || "NORMAL")}</span>
                    <span class="es-pick-sub">${esc(m.category || "")}${m.power ? ` · ${m.power} BP` : ""}</span>
                  </span>
                </div>
              </button>`;
            })
            .join("")}
        </div>
      `;
    }

    if (p.kind === "effect") {
      return `
        <div class="es-fx-palette">
          ${EFFECT_PALETTE.map(grp => {
            const matches = grp.items.filter(
              it => !q || `${it.title} ${it.desc} ${grp.group}`.toLowerCase().includes(q),
            );
            if (matches.length === 0) {
              return "";
            }
            return `
              <div class="es-fx-group">
                <h5>${esc(grp.group)}</h5>
                <div class="es-fx-group-grid">
                  ${matches
                    .map(
                      it => `
                    <button type="button" class="es-fx-card" data-es-pk-val="${esc(it.kind)}">
                      <span class="es-fx-ico">${esc(it.icon)}</span>
                      <div style="text-align:left;">
                        <div class="es-pick-name">${esc(it.title)}</div>
                        <div class="es-pick-desc">${esc(it.desc)}</div>
                      </div>
                    </button>`,
                    )
                    .join("")}
                </div>
              </div>`;
          }).join("")}
        </div>
      `;
    }

    return "";
  }

  function renderModal(ctx) {
    if (!activePicker) {
      return "";
    }
    const p = activePicker;
    const placeholders = {
      species: "Search Pokémon by name, form, or dex # (e.g. Gengar, Mew, Mega)…",
      trainer: "Search trainer classes or ★ Custom Trainers…",
      item: "Search items, berries, or ★ Item Studio relics…",
      ability: "Search abilities by name or effect text…",
      move: "Search moves by name or type (e.g. Thunderbolt, Dragon)…",
      effect: "Search effects (heal, money, ability, biome, recruit)…",
    };
    return `
      <div class="es-modal-backdrop" data-es-pk-backdrop="1">
        <div class="es-modal es-picker-modal">
          <div class="es-modal-head">
            <div>
              <h3 style="margin:0;font-family:var(--bf-font-display);color:var(--bf-gold-hi);font-size:16px;">${esc(p.title)}</h3>
            </div>
            <button type="button" class="es-btn is-sm" data-es-pk-close="1">✕ Close</button>
          </div>
          <div class="es-picker-search-bar">
            <input type="search" class="es-search es-picker-search" placeholder="${esc(placeholders[p.kind] || "Search…")}" value="${esc(p.query || "")}" data-es-pk-search="1" autofocus />
          </div>
          <div class="es-picker-body">
            ${renderPickerBody(ctx)}
          </div>
        </div>
      </div>`;
  }

  function open(opts) {
    activePicker = {
      kind: opts.kind,
      title: opts.title || "Choose",
      query: "",
      filter: opts.defaultFilter || "",
      varOptions: opts.varOptions || [],
      onPick: opts.onPick,
    };
  }

  function close() {
    activePicker = null;
  }

  function isOpen() {
    return Boolean(activePicker);
  }

  function handleClick(e, rerender) {
    if (!activePicker) {
      return false;
    }
    if (e.target.dataset?.esPkBackdrop || e.target.closest("[data-es-pk-close]")) {
      activePicker = null;
      rerender();
      return true;
    }
    const fBtn = e.target.closest("[data-es-pk-filter]");
    if (fBtn) {
      activePicker.filter = fBtn.dataset.esPkFilter;
      rerender();
      return true;
    }
    const vBtn = e.target.closest("[data-es-pk-var]");
    if (vBtn) {
      const cb = activePicker.onPick;
      activePicker = null;
      cb?.({ varRef: vBtn.dataset.esPkVar });
      rerender();
      return true;
    }
    const ctBtn = e.target.closest("[data-es-pk-custom-trainer]");
    if (ctBtn) {
      const cb = activePicker.onPick;
      activePicker = null;
      cb?.({ customTrainerKey: ctBtn.dataset.esPkCustomTrainer });
      rerender();
      return true;
    }
    const valBtn = e.target.closest("[data-es-pk-val]");
    if (valBtn) {
      const cb = activePicker.onPick;
      const val = valBtn.dataset.esPkVal;
      activePicker = null;
      cb?.({ value: val });
      rerender();
      return true;
    }
    return Boolean(e.target.closest(".es-picker-modal"));
  }

  function handleInput(e, root, ctx) {
    if (!activePicker) {
      return false;
    }
    if (e.target.dataset?.esPkSearch !== undefined) {
      if (e.type !== "input" || activePicker.query === e.target.value) {
        return true;
      }
      activePicker.query = e.target.value;
      const body = root.querySelector(".es-picker-body");
      if (body) {
        body.innerHTML = renderPickerBody(ctx);
        hydrateTrainerSprites(body);
      }
      return true;
    }
    return false;
  }

  window.erEncounterPickers = {
    RAW_ASSETS,
    TYPE_COLORS,
    EFFECT_PALETTE,
    esc,
    humanize,
    pokemonSpriteHtml,
    itemSpriteHtml,
    hydrateTrainerSprites,
    open,
    close,
    isOpen,
    renderModal,
    handleClick,
    handleInput,
  };
})();
