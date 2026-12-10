/**
 * Battle Frontier Emerald — Top-Bar Change History & Audit Ledger (v2)
 * - Fast batched hydration + Cloudflare edge-cached immutable commit diffs
 * - Baseline-aware first-override diffing (shows real From → To values vs shipped base!)
 * - 100% real Ability / Move / Item / Biome / Egg Tier name resolution (NEVER raw IDs!)
 * - Real 2-frame animated GBA Pokémon chibi mini-icons
 * - Clickable Move / Ability / Item description popovers
 * - Auditable per-entry reverts & one-click Open & Edit jumps
 */
(() => {
  const SPRITE_BASE = "https://raw.githubusercontent.com/Heraklines/er-assets/main/images/pokemon/elite-redux";
  const EGG_TIERS = { 0: "Common", 1: "Rare", 2: "Epic", 3: "Legendary", 4: "Manaphy" };
  const OVERRIDE_FILE_KEYS = new Set([
    "species-abilities",
    "learnsets",
    "tm-learnsets",
    "species-tuning",
    "egg-moves",
    "item-tuning",
    "trainer-tuning",
    "balance-tuning",
    "mode-timeline-overrides",
  ]);
  const STAT_LABELS = ["HP", "Atk", "Def", "SpA", "SpD", "Spe"];

  const CATEGORY_ICON = {
    species: "🧬",
    abilities: "⚡",
    items: "🎒",
    moves: "⚔️",
    conditions: "🌩️",
    world: "🗺️",
    timeline: "⏳",
    encounters: "🌌",
    trainers: "🏆",
    balance: "⚖️",
    code: "⚙",
  };

  let opts = {
    workerUrl: "",
    getCatalogs: () => ({}),
    getAuth: () => ({ author: "", password: "" }),
    openAuthPopover: () => {},
    navigateToEntity: () => {},
    applyRevertResult: () => {},
    setStatus: () => {},
  };

  const state = {
    open: false,
    branch: "",
    repo: "",
    commits: [],
    page: 1,
    hasMore: false,
    loadingList: false,
    loadingMore: false,
    hydratingBatch: false,
    listError: "",
    lastSeenTopSha: "",
    hasUnread: false,
    diffCache: new Map(), // sha -> { status: "loading"|"ready"|"error", data?, error? }
    tab: "staff", // staff | all | reversions | code
    search: "",
    author: "all",
    category: "all",
    showEmptyCommits: false,
    selectedSha: "",
    selectedEntryIdx: 0,
    showRawJson: false,
    confirmRevertKey: null,
    reverting: false,
    revertError: "",
  };

  let backdropEl = null;
  let popoverEl = null;
  let triggerBtnEl = null;

  // Fast catalog lookup maps built on demand from live editor catalogs
  let idxStamp = 0;
  let abilityById = new Map();
  let abilityByNorm = new Map();
  let moveById = new Map();
  let moveByNorm = new Map();
  let speciesByConst = new Map();
  let speciesById = new Map();
  let starterByConst = new Map();
  let starterById = new Map();
  let biomeById = new Map();
  let itemByNorm = new Map();

  function normKey(v) {
    return String(v ?? "")
      .toLowerCase()
      .replace(/^(move_|ability_|item_|er_custom_|species_)/, "")
      .replace(/[^a-z0-9]+/g, "");
  }

  function refreshIndexes() {
    const now = Date.now();
    if (now - idxStamp < 1500 && abilityById.size > 0) {
      return;
    }
    idxStamp = now;
    const cats = opts.getCatalogs() || {};

    abilityById = new Map();
    abilityByNorm = new Map();
    for (const a of cats.abilities || []) {
      if (!a) {
        continue;
      }
      if (a.id !== undefined) {
        abilityById.set(Number(a.id), a);
      }
      if (a.name) {
        abilityByNorm.set(normKey(a.name), a);
      }
      if (a.const) {
        abilityByNorm.set(normKey(a.const), a);
      }
    }

    moveById = new Map();
    moveByNorm = new Map();
    for (const m of cats.moves || []) {
      if (!m) {
        continue;
      }
      if (m.id !== undefined) {
        moveById.set(Number(m.id), m);
      }
      if (m.name) {
        moveByNorm.set(normKey(m.name), m);
      }
      if (m.const) {
        moveByNorm.set(normKey(m.const), m);
      }
    }
    for (const cm of cats.customMoves || []) {
      if (!cm) {
        continue;
      }
      const wrapped = { ...cm, _isCustom: true };
      if (cm.id !== undefined) {
        moveById.set(Number(cm.id), wrapped);
      }
      if (cm.name) {
        moveByNorm.set(normKey(cm.name), wrapped);
      }
    }

    speciesByConst = new Map();
    speciesById = new Map();
    for (const s of cats.species || []) {
      if (!s) {
        continue;
      }
      if (s.const) {
        speciesByConst.set(s.const, s);
      }
      if (s.id !== undefined) {
        speciesById.set(Number(s.id), s);
      }
    }

    starterByConst = new Map();
    starterById = new Map();
    for (const st of cats.baseData?.starterSpecies || []) {
      if (!st) {
        continue;
      }
      if (st.const) {
        starterByConst.set(st.const, st);
      }
      if (st.id !== undefined) {
        starterById.set(Number(st.id), st);
      }
    }

    biomeById = new Map();
    for (const b of cats.baseData?.biomes || []) {
      if (b && b.id !== undefined) {
        biomeById.set(Number(b.id), b.label || b.name || `Biome #${b.id}`);
      }
    }

    itemByNorm = new Map();
    for (const it of cats.items || []) {
      if (it?.key) {
        itemByNorm.set(normKey(it.key), it);
      }
      if (it?.name) {
        itemByNorm.set(normKey(it.name), it);
      }
    }
    for (const ci of cats.customItems || []) {
      const wrapped = { ...ci, _isCustom: true };
      if (ci?.key) {
        itemByNorm.set(normKey(ci.key), wrapped);
      }
      if (ci?.id) {
        itemByNorm.set(normKey(ci.id), wrapped);
      }
      if (ci?.name) {
        itemByNorm.set(normKey(ci.name), wrapped);
      }
    }
  }

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function resolveAbilityName(idOrName) {
    refreshIndexes();
    if (idOrName === null || idOrName === undefined || idOrName === 0 || idOrName === "0") {
      return "None";
    }
    const num = typeof idOrName === "number" ? idOrName : /^\d+$/.test(String(idOrName)) ? Number(idOrName) : null;
    if (num !== null) {
      const hit = abilityById.get(num);
      return hit?.name || `Ability #${num}`;
    }
    const hit = abilityByNorm.get(normKey(idOrName));
    return hit?.name || String(idOrName);
  }

  function resolveMoveName(idOrName) {
    refreshIndexes();
    if (idOrName === null || idOrName === undefined || idOrName === 0 || idOrName === "0") {
      return "None";
    }
    const num = typeof idOrName === "number" ? idOrName : /^\d+$/.test(String(idOrName)) ? Number(idOrName) : null;
    if (num !== null) {
      const hit = moveById.get(num);
      return hit?.name || `Move #${num}`;
    }
    const hit = moveByNorm.get(normKey(idOrName));
    return hit?.name || String(idOrName);
  }

  function resolveItemName(keyOrName) {
    refreshIndexes();
    if (!keyOrName) {
      return "None";
    }
    const hit = itemByNorm.get(normKey(keyOrName));
    return hit?.name || String(keyOrName);
  }

  function resolveToken(tok) {
    if (!tok) {
      return null;
    }
    refreshIndexes();
    const out = { ...tok };
    if (tok.refKind === "ability") {
      out.label = resolveAbilityName(tok.refId ?? tok.label);
    } else if (tok.refKind === "move") {
      out.label = resolveMoveName(tok.refId ?? tok.label);
    } else if (tok.refKind === "item") {
      out.label = resolveItemName(tok.refId ?? tok.label);
    } else if (tok.refKind === "biome") {
      const n = Number(tok.refId);
      out.label = Number.isFinite(n) && biomeById.has(n) ? biomeById.get(n) : tok.label;
    }
    return out;
  }

  function formatEggTier(v) {
    if (v === null || v === undefined) {
      return null;
    }
    const s = String(v).trim();
    if (/^[0-4]$/.test(s)) {
      return EGG_TIERS[Number(s)];
    }
    return s;
  }

  function resolveInlineRefIds(text) {
    if (typeof text !== "string" || !text.includes("#")) {
      return text;
    }
    return text
      .replace(/\bAbility #(\d+)\b/g, (_, id) => resolveAbilityName(Number(id)))
      .replace(/\bMove #(\d+)\b/g, (_, id) => resolveMoveName(Number(id)))
      .replace(/\bBiome #(\d+)\b/g, (m, id) => biomeById.get(Number(id)) || m);
  }

  function formatBaseStats(arr) {
    if (!Array.isArray(arr) || arr.length !== 6) {
      return null;
    }
    const bst = arr.reduce((s, n) => s + Number(n || 0), 0);
    return `${arr.map((n, i) => `${STAT_LABELS[i]} ${n}`).join(" / ")} (BST ${bst})`;
  }

  function resolveSpeciesRecord(speciesConst) {
    if (!speciesConst) {
      return null;
    }
    refreshIndexes();
    if (speciesConst.startsWith("SPECIES_ID_")) {
      return speciesById.get(Number(speciesConst.slice("SPECIES_ID_".length))) || null;
    }
    return speciesByConst.get(speciesConst) || null;
  }

  /**
   * Enrich a Worker semantic entry using live editor catalogs & TRUE pre-override ER base:
   * 1. Override files (species-abilities, learnsets, tm-learnsets, species-tuning, etc.) are
   *    ALWAYS "edited" (never "Created Donphan"!).
   * 2. Merge sparse before/after overrides over `preOverride` (captured before `applyErPokedexOverrides`
   *    and `applyErSpeciesTuning` ran!) so both first-time AND partial follow-up overrides show
   *    exact `Before → After` slot diffs with real clickable names.
   * 3. Resolve EVERY ability ID, move ID, item key, egg tier, and biome ID to real human names!
   */
  function enrichEntry(rawEntry) {
    refreshIndexes();
    const cats = opts.getCatalogs() || {};
    const baseData = cats.baseData || {};
    const preOverride = baseData.preOverride || {};
    const sp = resolveSpeciesRecord(rawEntry.speciesConst || rawEntry.entityKey);
    const isOverrideFile = OVERRIDE_FILE_KEYS.has(rawEntry.fileKey);
    const isOverrideReset = isOverrideFile && rawEntry.rawAfter === null;

    const action = isOverrideFile ? "edited" : rawEntry.action;
    const entityName =
      rawEntry.fileKey === "custom-encounters"
      || rawEntry.fileKey === "custom-conditions"
      || rawEntry.fileKey === "biome-overrides"
      || rawEntry.fileKey === "mode-timeline-overrides"
        ? rawEntry.entityName
        : sp?.name || rawEntry.entityName;
    const fmtToks = list => list.map(t => `${t.prefix ? `${t.prefix} ` : ""}${t.label}${t.suffix || ""}`).join(", ");
    let fieldDiffs = (rawEntry.fieldDiffs || []).map(d => {
      const bToks = Array.isArray(d.beforeTokens) ? d.beforeTokens.map(resolveToken) : undefined;
      const aToks = Array.isArray(d.afterTokens) ? d.afterTokens.map(resolveToken) : undefined;
      return {
        ...d,
        before: bToks
          ? fmtToks(bToks)
          : d.field === "Egg Tier"
            ? formatEggTier(d.before)
            : resolveInlineRefIds(d.before),
        after: aToks ? fmtToks(aToks) : d.field === "Egg Tier" ? formatEggTier(d.after) : resolveInlineRefIds(d.after),
        ...(bToks ? { beforeTokens: bToks } : {}),
        ...(aToks ? { afterTokens: aToks } : {}),
      };
    });

    // Baseline-aware diffing over TRUE pre-override ER 2.65 values!
    if (sp && isOverrideFile) {
      if (rawEntry.fileKey === "species-abilities") {
        const base = preOverride.abilities?.[sp.id] || baseData.abData?.[sp.id] || null;
        if (base) {
          const bObj = rawEntry.rawBefore && typeof rawEntry.rawBefore === "object" ? rawEntry.rawBefore : {};
          const aObj = rawEntry.rawAfter && typeof rawEntry.rawAfter === "object" ? rawEntry.rawAfter : {};
          const effBefore = {
            ability1: bObj.ability1 ?? base.ability1 ?? 0,
            ability2: bObj.ability2 ?? base.ability2 ?? 0,
            hidden: bObj.hidden ?? base.hidden ?? 0,
            innates: Array.isArray(bObj.innates)
              ? bObj.innates
              : Array.isArray(base.innates)
                ? base.innates
                : [0, 0, 0],
          };
          const effAfter = {
            ability1: aObj.ability1 ?? base.ability1 ?? 0,
            ability2: aObj.ability2 ?? base.ability2 ?? 0,
            hidden: aObj.hidden ?? base.hidden ?? 0,
            innates: Array.isArray(aObj.innates)
              ? aObj.innates
              : Array.isArray(base.innates)
                ? base.innates
                : [0, 0, 0],
          };
          const computed = [];
          for (const [k, lbl] of [
            ["ability1", "Ability 1"],
            ["ability2", "Ability 2"],
            ["hidden", "Hidden Ability"],
          ]) {
            const bId = Number(effBefore[k] ?? 0);
            const aId = Number(effAfter[k] ?? 0);
            if (bId !== aId) {
              const bTok = { refKind: "ability", refId: bId, label: resolveAbilityName(bId) };
              const aTok = { refKind: "ability", refId: aId, label: resolveAbilityName(aId) };
              computed.push({
                field: lbl,
                before: bTok.label,
                after: aTok.label,
                refKind: "ability",
                beforeTokens: [bTok],
                afterTokens: [aTok],
              });
            }
          }
          const maxInn = Math.max(effBefore.innates.length, effAfter.innates.length);
          for (let i = 0; i < maxInn; i++) {
            const bId = Number(effBefore.innates[i] ?? 0);
            const aId = Number(effAfter.innates[i] ?? 0);
            if (bId !== aId) {
              const bTok = { refKind: "ability", refId: bId, label: resolveAbilityName(bId) };
              const aTok = { refKind: "ability", refId: aId, label: resolveAbilityName(aId) };
              computed.push({
                field: `Innate #${i + 1}`,
                before: bTok.label,
                after: aTok.label,
                refKind: "ability",
                beforeTokens: [bTok],
                afterTokens: [aTok],
              });
            }
          }
          if (computed.length > 0) {
            fieldDiffs = computed;
          }
        }
      } else if (rawEntry.fileKey === "learnsets") {
        const baseLs = preOverride.learnsets?.[sp.id] || baseData.lsData?.[sp.id];
        if (Array.isArray(baseLs) && (rawEntry.rawBefore === null || rawEntry.rawAfter === null)) {
          const bRaw = Array.isArray(rawEntry.rawBefore) ? rawEntry.rawBefore : baseLs;
          const aRaw = Array.isArray(rawEntry.rawAfter) ? rawEntry.rawAfter : baseLs;
          const bPairs = bRaw.map(([lv, mv]) => ({ key: `${lv}:${mv}`, lv, mv }));
          const aPairs = aRaw.map(([lv, mv]) => ({ key: `${lv}:${mv}`, lv, mv }));
          const bSet = new Set(bPairs.map(x => x.key));
          const aSet = new Set(aPairs.map(x => x.key));
          const removed = bPairs
            .filter(x => !aSet.has(x.key))
            .map(x => ({ refKind: "move", refId: Number(x.mv), prefix: `Lv.${x.lv}`, label: resolveMoveName(x.mv) }));
          const added = aPairs
            .filter(x => !bSet.has(x.key))
            .map(x => ({ refKind: "move", refId: Number(x.mv), prefix: `Lv.${x.lv}`, label: resolveMoveName(x.mv) }));
          if (removed.length > 0 || added.length > 0) {
            const fmt = arr => arr.map(t => `${t.prefix} ${t.label}`).join(", ");
            fieldDiffs = [
              {
                field: "Level-Up Moves",
                before: removed.length > 0 ? fmt(removed) : null,
                after: added.length > 0 ? fmt(added) : null,
                refKind: "move",
                ...(removed.length > 0 ? { beforeTokens: removed } : {}),
                ...(added.length > 0 ? { afterTokens: added } : {}),
              },
            ];
          }
        }
      } else if (rawEntry.fileKey === "tm-learnsets") {
        const baseTm = preOverride.tmLearnsets?.[sp.id] || baseData.tmData?.[sp.id];
        if (Array.isArray(baseTm) && (rawEntry.rawBefore === null || rawEntry.rawAfter === null)) {
          const bSet = new Set((Array.isArray(rawEntry.rawBefore) ? rawEntry.rawBefore : baseTm).map(Number));
          const aSet = new Set((Array.isArray(rawEntry.rawAfter) ? rawEntry.rawAfter : baseTm).map(Number));
          const removed = [...bSet]
            .filter(id => !aSet.has(id))
            .map(id => ({ refKind: "move", refId: id, label: resolveMoveName(id) }));
          const added = [...aSet]
            .filter(id => !bSet.has(id))
            .map(id => ({ refKind: "move", refId: id, label: resolveMoveName(id) }));
          if (removed.length > 0 || added.length > 0) {
            fieldDiffs = [
              {
                field: "TMs",
                before: removed.length > 0 ? removed.map(t => t.label).join(", ") : null,
                after: added.length > 0 ? added.map(t => t.label).join(", ") : null,
                refKind: "move",
                ...(removed.length > 0 ? { beforeTokens: removed } : {}),
                ...(added.length > 0 ? { afterTokens: added } : {}),
              },
            ];
          }
        }
      } else if (rawEntry.fileKey === "species-tuning") {
        const preTune = preOverride.speciesTuning?.[sp.id] || {};
        const starter = starterById.get(sp.id) || starterByConst.get(sp.const) || {};
        const baseCost = preTune.cost ?? starter.cost;
        const baseTier = preTune.eggTier ?? starter.eggTier;
        const baseStats = preTune.baseStats ?? sp.baseStats;
        const bObj = rawEntry.rawBefore && typeof rawEntry.rawBefore === "object" ? rawEntry.rawBefore : {};
        const aObj = rawEntry.rawAfter && typeof rawEntry.rawAfter === "object" ? rawEntry.rawAfter : {};
        const effBeforeCost = bObj.cost ?? baseCost;
        const effAfterCost = aObj.cost ?? baseCost;
        const effBeforeTier = bObj.eggTier ?? baseTier;
        const effAfterTier = aObj.eggTier ?? baseTier;
        const effBeforeStats = bObj.baseStats ?? baseStats;
        const effAfterStats = aObj.baseStats ?? baseStats;
        const computed = [];
        if (
          effBeforeCost !== undefined
          && effAfterCost !== undefined
          && Number(effBeforeCost) !== Number(effAfterCost)
        ) {
          computed.push({ field: "Starter Cost", before: String(effBeforeCost), after: String(effAfterCost) });
        }
        if (
          effBeforeTier !== undefined
          && effAfterTier !== undefined
          && formatEggTier(effBeforeTier) !== formatEggTier(effAfterTier)
        ) {
          computed.push({
            field: "Egg Tier",
            before: formatEggTier(effBeforeTier),
            after: formatEggTier(effAfterTier),
          });
        }
        if (
          Array.isArray(effBeforeStats)
          && Array.isArray(effAfterStats)
          && JSON.stringify(effBeforeStats) !== JSON.stringify(effAfterStats)
        ) {
          computed.push({
            field: "Base Stats",
            before: formatBaseStats(effBeforeStats),
            after: formatBaseStats(effAfterStats),
          });
        }
        if (computed.length > 0) {
          fieldDiffs = computed;
        }
      }
    }

    // Build crisp resolved 1-line summary (zero raw numbers, never repeats entity name!)
    const firstDistinctAfter = fieldDiffs.find(
      d => d.after && d.after.trim().toLowerCase() !== entityName.trim().toLowerCase(),
    )?.after;
    const summary = isOverrideReset
      ? `Reset ${entityName} to ER default`
      : action === "created"
        ? `Created ${entityName}${firstDistinctAfter ? ` · ${firstDistinctAfter}` : ""}`
        : action === "removed"
          ? `Removed ${entityName}`
          : fieldDiffs
              .slice(0, 2)
              .map(d =>
                d.before && d.after
                  ? `${d.field}: ${d.before} → ${d.after}`
                  : d.after
                    ? `${d.field}: ${d.after}`
                    : `− ${d.field}: ${d.before}`,
              )
              .join(" · ");

    return {
      ...rawEntry,
      action,
      entityName,
      fieldDiffs,
      summary: summary.slice(0, 180),
    };
  }

  function enrichDiffPayload(rawDiff) {
    if (!rawDiff || !Array.isArray(rawDiff.entries)) {
      return rawDiff;
    }
    return {
      ...rawDiff,
      entries: rawDiff.entries.map(enrichEntry),
    };
  }

  function relativeTime(iso) {
    if (!iso) {
      return "";
    }
    const diffMs = Date.now() - new Date(iso).getTime();
    if (!Number.isFinite(diffMs)) {
      return "";
    }
    const s = Math.max(0, Math.floor(diffMs / 1000));
    if (s < 60) {
      return "just now";
    }
    const m = Math.floor(s / 60);
    if (m < 60) {
      return `${m}m ago`;
    }
    const h = Math.floor(m / 60);
    if (h < 24) {
      return `${h}h ago`;
    }
    const d = Math.floor(h / 24);
    if (d < 14) {
      return `${d}d ago`;
    }
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function dateGroupLabel(iso) {
    if (!iso) {
      return "Recent";
    }
    const d = new Date(iso);
    const now = new Date();
    const sameDay = (a, b) =>
      a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (sameDay(d, now)) {
      return "Today";
    }
    const yest = new Date(now.getTime() - 86400_000);
    if (sameDay(d, yest)) {
      return "Yesterday";
    }
    return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  }

  function chibiHtml(speciesConst, fallbackIcon, altName) {
    const sp = resolveSpeciesRecord(speciesConst);
    if (sp?.slug) {
      const slug = encodeURIComponent(sp.slug);
      return `<span class="ch-chibi" title="${esc(sp.name || altName || "")}">
        <img class="is-sheet" src="${SPRITE_BASE}/${slug}/icon.png" alt="${esc(sp.name || altName || "")}" loading="lazy"
          onerror="if(!this.dataset.fb){this.dataset.fb='1';this.className='is-front';this.src='${SPRITE_BASE}/${slug}/front.png';}else{this.remove();}" />
      </span>`;
    }
    return `<span class="ch-icon-glyph" aria-hidden="true">${fallbackIcon || "✦"}</span>`;
  }

  function lookupReference(refKind, refId, label) {
    refreshIndexes();
    const numId = /^\d+$/.test(String(refId ?? "")) ? Number(refId) : null;

    if (refKind === "move") {
      const mv =
        (numId === null ? null : moveById.get(numId))
        || moveByNorm.get(normKey(refId || label))
        || moveByNorm.get(normKey(label));
      if (mv) {
        if (mv._isCustom) {
          const blocks = [
            ...(mv.nativeBlocks || []).map(b => b.block),
            ...(mv.abilityHooks || []).map(h => h.label || h.moment),
            ...(mv.auras || []).map(a => a.name || "Aura"),
          ];
          return {
            kind: "move",
            name: mv.name,
            badge: `Custom Move #${mv.id} · ${mv.type}`,
            meta: `${mv.category} · Pow ${mv.power ?? "—"} · Acc ${mv.accuracy ?? "—"} · PP ${mv.pp ?? "—"}`,
            desc: mv.description || "Custom move authored in Move Studio.",
            extra: blocks.length > 0 ? `Mechanics: ${blocks.join(" · ")}` : "Custom Move Studio blueprint",
          };
        }
        return {
          kind: "move",
          name: mv.name,
          badge: mv.type || "MOVE",
          meta: `${mv.category || ""} · Pow ${mv.power > 0 ? mv.power : "—"} · Acc ${mv.accuracy > 0 ? mv.accuracy : "—"} · PP ${mv.pp ?? "—"}`,
          desc: mv.description || mv.desc || "Built-in PokéRogue / Elite Redux move.",
          extra: mv.flags?.length > 0 ? `Flags: ${mv.flags.join(", ")}` : `Move #${mv.id}`,
        };
      }
    }

    if (refKind === "ability") {
      const ab =
        (numId === null ? null : abilityById.get(numId))
        || abilityByNorm.get(normKey(refId || label))
        || abilityByNorm.get(normKey(label));
      if (ab) {
        return {
          kind: "ability",
          name: ab.name,
          badge: Number(ab.id) >= 20000 ? `Custom Ability #${ab.id}` : `Ability #${ab.id}`,
          meta: "",
          desc: ab.description || ab.desc || "No description recorded.",
          extra: Number(ab.id) >= 20000 ? "Authored in Ability Studio" : "Built-in / Elite Redux Ability",
        };
      }
    }

    if (refKind === "item") {
      const it = itemByNorm.get(normKey(refId || label)) || itemByNorm.get(normKey(label));
      if (it) {
        return {
          kind: "item",
          name: it.name || it.key?.replace(/_/g, " ") || label,
          badge: it._isCustom ? `Custom Item · ${it.tier || "CUSTOM"}` : `Reward Pool · ${it.tier || "ITEM"}`,
          meta: `Weight ${it.weight ?? "—"} · Cap ${it.maxStack ?? it.maxWeight ?? "—"}`,
          desc: it.description || it.desc || "In-game item.",
          extra: it.kind ? `Kind: ${it.kind}` : it.key ? `Key: ${it.key}` : "",
        };
      }
    }

    return {
      kind: refKind || "move",
      name: label || String(refId || ""),
      badge: (refKind || "ref").toUpperCase(),
      meta: "",
      desc: "Detailed description not found in loaded catalog.",
      extra: refId ? `Ref: ${refId}` : "",
    };
  }

  function renderTokensOrText(text, tokens) {
    if (Array.isArray(tokens) && tokens.length > 0) {
      return tokens
        .map(t => {
          const pre = t.prefix
            ? `<span style="color:#789a90;margin-right:3px;font-family:var(--bf-font-num);font-size:11px;">${esc(t.prefix)}</span>`
            : "";
          const suf = t.suffix ? `<span style="color:#89aaa0;font-size:11.5px;">${esc(t.suffix)}</span>` : "";
          if (t.refKind === "biome" || t.label === "None") {
            return `${pre}<span>${esc(t.label)}</span>${suf}`;
          }
          const cls = t.refKind === "ability" ? "is-ability" : t.refKind === "item" ? "is-item" : "is-move";
          return `${pre}<button type="button" class="ch-ref ${cls}" data-ch-ref-kind="${esc(t.refKind)}" data-ch-ref-id="${esc(t.refId ?? "")}" data-ch-ref-label="${esc(t.label)}">${esc(t.label)}</button>${suf}`;
        })
        .join(", ");
    }
    if (text === null || text === undefined || text === "") {
      return `<span class="ch-diff-empty">—</span>`;
    }
    return esc(text);
  }

  function updateTriggerBadge() {
    if (!triggerBtnEl) {
      return;
    }
    triggerBtnEl.classList.toggle("is-open", state.open);
    triggerBtnEl.classList.toggle("has-unread", state.hasUnread && !state.open);
  }

  async function fetchCommitDiff(sha) {
    if (!sha || !opts.workerUrl) {
      return;
    }
    const existing = state.diffCache.get(sha);
    if (existing && (existing.status === "ready" || existing.status === "loading")) {
      return;
    }
    state.diffCache.set(sha, { status: "loading" });
    if (state.open && state.selectedSha === sha) {
      renderDetailOnly();
    }
    try {
      const res = await fetch(`${opts.workerUrl}/history/diff?sha=${encodeURIComponent(sha)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `Diff failed (${res.status})`);
      }
      state.diffCache.set(sha, { status: "ready", data: enrichDiffPayload(json) });
    } catch (err) {
      state.diffCache.set(sha, { status: "error", error: err?.message || String(err) });
    }
    if (state.open) {
      renderModalBody();
    }
  }

  /** Hydrate up to 12 recent staff/reversion commits in ONE single fast Worker batch request! */
  async function hydrateBatch(commits) {
    if (!opts.workerUrl) {
      return;
    }
    const need = commits
      .filter(c => (c.scope === "staff" || c.scope === "reversion") && !state.diffCache.has(c.sha))
      .slice(0, 15)
      .map(c => c.sha);
    if (need.length === 0) {
      return;
    }
    for (const sha of need) {
      state.diffCache.set(sha, { status: "loading" });
    }
    state.hydratingBatch = true;
    try {
      const res = await fetch(`${opts.workerUrl}/history/batch?shas=${encodeURIComponent(need.join(","))}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        const map = json?.diffs || {};
        for (const [sha, rawDiff] of Object.entries(map)) {
          if (rawDiff?.ok) {
            state.diffCache.set(sha, { status: "ready", data: enrichDiffPayload(rawDiff) });
          }
        }
      }
    } catch {
      // fallback: clicking any row still fetches on-demand via /history/diff
    } finally {
      state.hydratingBatch = false;
      if (state.open) {
        renderModalBody();
      }
    }
  }

  async function loadHistory(page = 1, append = false) {
    if (!opts.workerUrl) {
      return;
    }
    if (append) {
      state.loadingMore = true;
    } else {
      state.loadingList = true;
      state.listError = "";
    }
    if (state.open) {
      renderModalBody();
    }
    try {
      const res = await fetch(`${opts.workerUrl}/history?page=${page}&perPage=40`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `History fetch failed (${res.status})`);
      }
      state.branch = json.branch || state.branch;
      state.repo = json.repo || state.repo;
      state.page = page;
      state.hasMore = Boolean(json.hasMore);
      const fresh = Array.isArray(json.commits) ? json.commits : [];
      if (append) {
        const seen = new Set(state.commits.map(c => c.sha));
        for (const c of fresh) {
          if (!seen.has(c.sha)) {
            state.commits.push(c);
          }
        }
      } else {
        state.commits = fresh;
        if (fresh[0]?.sha) {
          state.lastSeenTopSha = fresh[0].sha;
          state.hasUnread = false;
          updateTriggerBadge();
        }
      }
      const visibleNow = filteredCommits();
      if (!state.selectedSha && (visibleNow[0] || state.commits[0])) {
        state.selectedSha = (visibleNow[0] || state.commits[0]).sha;
      }
      state.loadingList = false;
      state.loadingMore = false;
      // Fire single fast batch hydration BEFORE renderModalBody so selected staff commit uses the batch!
      const pBatch = hydrateBatch(fresh);
      if (state.open) {
        renderModalBody();
      }
      if (state.selectedSha && !state.diffCache.has(state.selectedSha)) {
        void fetchCommitDiff(state.selectedSha);
      }
      await pBatch;
    } catch (err) {
      state.loadingList = false;
      state.loadingMore = false;
      state.listError = err?.message || String(err);
      if (state.open) {
        renderModalBody();
      }
    }
  }

  async function checkUnreadQuietly() {
    if (!opts.workerUrl || state.open) {
      return;
    }
    try {
      const res = await fetch(`${opts.workerUrl}/history?page=1&perPage=5`, { cache: "no-store" });
      if (!res.ok) {
        return;
      }
      const json = await res.json();
      const top = json?.commits?.[0]?.sha;
      if (!top) {
        return;
      }
      if (!state.lastSeenTopSha) {
        state.lastSeenTopSha = top;
      } else if (top !== state.lastSeenTopSha) {
        state.hasUnread = true;
        updateTriggerBadge();
      }
    } catch {
      // silent
    }
  }

  function isStaffCommit(c) {
    return c.scope === "staff" || (c.scope === "reversion" && String(c.message || "").startsWith("editor:"));
  }

  function isEmptyCommit(c) {
    const d = state.diffCache.get(c.sha)?.data;
    return Boolean(d && (d.emptyCommit || (d.entries.length === 0 && d.codeFiles.length === 0)));
  }

  function filteredCommits() {
    const q = state.search.trim().toLowerCase();
    return state.commits.filter(c => {
      if (!state.showEmptyCommits && isEmptyCommit(c)) {
        return false;
      }
      if (state.tab === "staff" && !isStaffCommit(c)) {
        return false;
      }
      if (state.tab === "reversions" && c.scope !== "reversion" && !c.revertedBy) {
        return false;
      }
      if (state.tab === "code" && c.scope !== "code") {
        return false;
      }
      if (state.author !== "all" && c.author !== state.author) {
        return false;
      }
      const diff = state.diffCache.get(c.sha)?.data;
      if (state.category !== "all") {
        if (state.category === "code") {
          if (c.scope !== "code") {
            return false;
          }
        } else if (diff) {
          if (!diff.entries.some(e => e.category === state.category)) {
            return false;
          }
        } else {
          const hayCat = `${c.targetLabel || ""} ${c.message}`.toLowerCase();
          const kwMap = {
            species: ["species", "egg", "learnset", "tm", "mon"],
            abilities: ["custom abilit"],
            items: ["item"],
            moves: ["move"],
            conditions: ["condition", "weather", "terrain", "status", "hazard"],
            world: ["biome", "world", "route", "atlas"],
            timeline: ["timeline", "pacing", "mode & run"],
            encounters: ["encounter"],
            trainers: ["trainer"],
            balance: ["balance"],
          };
          if (!(kwMap[state.category] || []).some(k => hayCat.includes(k))) {
            return false;
          }
        }
      }
      if (q) {
        const entriesHay = diff
          ? diff.entries
              .map(
                e =>
                  `${e.entityName} ${e.entityKey} ${e.summary} ${e.subtitle || ""} ${e.fieldDiffs.map(f => `${f.before || ""} ${f.after || ""}`).join(" ")}`,
              )
              .join(" ")
          : "";
        const hay =
          `${c.message} ${c.author} ${c.shortSha} ${c.targetLabel || ""} ${c.revertedAuthor || ""} ${entriesHay}`.toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }

  function renderCommitRow(c) {
    const diffState = state.diffCache.get(c.sha);
    const diff = diffState?.data;
    const entries = diff?.entries || [];
    const first = entries[0] || null;
    const isSel = c.sha === state.selectedSha;

    let dotCls = "is-edited";
    if (c.scope === "reversion") {
      dotCls = "is-reverted";
    } else if (c.scope === "code") {
      dotCls = "is-code";
    } else if (first?.action === "created") {
      dotCls = "is-created";
    } else if (first?.action === "removed") {
      dotCls = "is-removed";
    }

    let title = c.targetLabel || c.message;
    let subtitle = "";
    let summary = c.message;
    let avatar = `<span class="ch-icon-glyph">${c.scope === "code" ? "⚙" : c.scope === "reversion" ? "↺" : "✦"}</span>`;

    if (first) {
      if (entries.length === 1) {
        title = first.entityName;
        subtitle = first.subtitle || first.fileLabel;
        summary = first.summary;
      } else {
        const names = entries.slice(0, 2).map(e => e.entityName);
        title = `${names.join(", ")}${entries.length > 2 ? ` +${entries.length - 2}` : ""}`;
        subtitle = first.fileLabel;
        summary = `${entries.length} entries changed · ${first.summary}`;
      }
      avatar = chibiHtml(first.speciesConst, CATEGORY_ICON[first.category] || "✦", first.entityName);
    } else if (isEmptyCommit(c)) {
      subtitle = "No file changes";
      summary = "Empty re-save commit (0 diffs)";
    } else if (c.scope === "reversion" && c.revertedAuthor) {
      summary = `Reverted ${c.revertedAuthor}'s commit #${c.revertedSha || ""}`;
    } else if (c.scope === "code") {
      subtitle = `commit #${c.shortSha}`;
    } else if (state.hydratingBatch && (c.scope === "staff" || c.scope === "reversion")) {
      summary = "Reading changes…";
    }

    return `
      <div class="ch-row ${isSel ? "is-selected" : ""} ${c.revertedBy ? "is-reverted" : ""}" data-ch-select="${esc(c.sha)}">
        <span class="ch-dot ${dotCls}"></span>
        ${avatar}
        <div class="ch-row-main">
          <div class="ch-row-top">
            <span class="ch-row-title ${first?.action === "removed" && entries.length === 1 ? "is-del" : ""}">${esc(title)}</span>
            ${subtitle ? `<span class="ch-row-sub">${esc(subtitle)}</span>` : ""}
            ${c.revertedBy ? `<span class="ch-row-revtag">· ↺ Reverted by ${esc(c.revertedBy.author)}</span>` : ""}
          </div>
          <div class="ch-row-sum">${esc(summary)}</div>
        </div>
        <div class="ch-row-meta">
          <div class="ch-author">${esc(c.author)}</div>
          <div class="ch-time">${esc(relativeTime(c.date))}</div>
        </div>
      </div>`;
  }

  function renderDetailPane(commit) {
    if (!commit) {
      return `<div class="ch-empty">Select any commit on the left to inspect its Before → After diff.</div>`;
    }
    const diffState = state.diffCache.get(commit.sha);
    if (!diffState || diffState.status === "loading") {
      return `<div class="ch-empty">Loading exact Before → After diff for <span style="font-family:var(--bf-font-num)">#${esc(commit.shortSha)}</span>…</div>`;
    }
    if (diffState.status === "error") {
      return `<div class="ch-empty">Could not load diff: ${esc(diffState.error)}</div>`;
    }
    const diff = diffState.data;
    const entries = diff.entries || [];
    const entry = entries[Math.min(state.selectedEntryIdx, Math.max(0, entries.length - 1))] || null;

    const actWord =
      commit.scope === "reversion"
        ? `<span class="ch-act-reverted">↺ Reverted</span>`
        : commit.scope === "code"
          ? `<span class="ch-act-code">Engine / Code</span>`
          : entry?.action === "created"
            ? `<span class="ch-act-created">Created</span>`
            : entry?.action === "removed"
              ? `<span class="ch-act-removed">Removed</span>`
              : `<span class="ch-act-edited">Edited</span>`;

    const headAvatar = entry
      ? chibiHtml(entry.speciesConst, CATEGORY_ICON[entry.category] || "✦", entry.entityName)
      : `<span class="ch-icon-glyph">${commit.scope === "code" ? "⚙" : "✦"}</span>`;

    const headTitle = entry ? entry.entityName : commit.message;
    const headSub = entry ? `${entry.subtitle || entry.fileLabel}` : `Commit #${commit.shortSha}`;

    const revertKey = entry ? `${commit.sha}:${entry.fileKey}:${entry.entityKey}` : null;
    const isConfirming = Boolean(revertKey && state.confirmRevertKey === revertKey);
    const canRevert = Boolean(entry && commit.parentSha && !commit.revertedBy);

    const batchStrip =
      entries.length > 1
        ? `<div class="ch-batch-strip">
            ${entries
              .map(
                (e, i) => `
              <button type="button" class="ch-batch-btn ${i === state.selectedEntryIdx ? "is-on" : ""}" data-ch-entry-idx="${i}">
                <span>${esc(e.entityName)}</span>
              </button>`,
              )
              .join("")}
          </div>`
        : "";

    const banners = [
      commit.revertedBy
        ? `<div class="ch-banner">
            <span>↺ Reverted by <strong>${esc(commit.revertedBy.author)}</strong> (${esc(relativeTime(commit.revertedBy.date))}, <code>#${esc(commit.revertedBy.shortSha)}</code>)</span>
            <button type="button" class="ch-banner-link" data-ch-jump-sha="${esc(commit.revertedBy.sha)}">View revert →</button>
          </div>`
        : "",
      commit.revertedSha
        ? `<div class="ch-banner">
            <span>↺ Undid ${commit.revertedAuthor ? `<strong>${esc(commit.revertedAuthor)}</strong>'s ` : ""}commit <code>#${esc(commit.revertedSha.slice(0, 8))}</code></span>
            <button type="button" class="ch-banner-link" data-ch-jump-sha="${esc(commit.revertedSha)}">View original →</button>
          </div>`
        : "",
    ]
      .filter(Boolean)
      .join("");

    let bodyHtml = "";
    if (entry) {
      if (state.showRawJson) {
        bodyHtml = `
          <div class="ch-raw-grid">
            <div class="ch-raw-col">
              <div style="color:#fda4af;font-weight:700;">Before (JSON)</div>
              <pre>${esc(entry.rawBefore === null ? "// shipped base default" : JSON.stringify(entry.rawBefore, null, 2))}</pre>
            </div>
            <div class="ch-raw-col is-after">
              <div style="color:#6ee7b7;font-weight:700;">After (JSON)</div>
              <pre>${esc(entry.rawAfter === null ? "// removed" : JSON.stringify(entry.rawAfter, null, 2))}</pre>
            </div>
          </div>`;
      } else {
        bodyHtml = `
          <div>
            <div class="ch-diff-head">
              <div>Field</div>
              <div class="is-b">Before</div>
              <div class="is-a">After</div>
            </div>
            ${entry.fieldDiffs
              .map(
                d => `
              <div class="ch-diff-row">
                <div class="ch-diff-field">${esc(d.field)}</div>
                <div class="ch-diff-before">${renderTokensOrText(d.before, d.beforeTokens)}</div>
                <div class="ch-diff-after">${renderTokensOrText(d.after, d.afterTokens)}</div>
              </div>`,
              )
              .join("")}
          </div>`;
      }
    } else if ((diff.codeFiles || []).length > 0) {
      bodyHtml = `
        <div>
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#6d8f85;padding-bottom:6px;border-bottom:1px solid rgba(47,90,80,.7);">
            Changed Files (${diff.codeFiles.length})
          </div>
          ${diff.codeFiles
            .slice(0, 25)
            .map(
              f => `
            <div class="ch-code-row">
              <span class="ch-code-path" title="${esc(f.filename)}">${esc(f.filename)}</span>
              <span class="ch-code-stat"><span class="is-add">+${f.additions}</span><span class="is-del">−${f.deletions}</span></span>
            </div>`,
            )
            .join("")}
        </div>`;
    } else {
      bodyHtml = `<div class="ch-empty">No file differences in this commit (unchanged re-save).</div>`;
    }

    const confirmBox = isConfirming
      ? `<div class="ch-revert-confirm">
          <div>
            Revert <strong>${esc(commit.author)}</strong>'s change to <strong>${esc(entry.entityName)}</strong>?
            <div style="color:#b8d0c8;margin-top:3px;">
              Restores its exact pre-commit values without touching later teammate edits. Logged in History as your reversion of <code>#${esc(commit.shortSha)}</code>.
            </div>
            ${state.revertError ? `<div style="color:#fda4af;margin-top:6px;font-weight:600;">⚠ ${esc(state.revertError)}</div>` : ""}
          </div>
          <div class="ch-revert-confirm-btns">
            <button type="button" class="ch-btn-danger" data-ch-confirm-revert="1" ${state.reverting ? "disabled" : ""}>${state.reverting ? "Reverting…" : "Confirm Revert"}</button>
            <button type="button" class="ch-ghost-btn" data-ch-cancel-revert="1" ${state.reverting ? "disabled" : ""}>Cancel</button>
          </div>
        </div>`
      : "";

    return `
      <div class="ch-detail-inner">
        <div class="ch-detail-head">
          <div class="ch-detail-title-wrap">
            ${headAvatar}
            <div style="min-width:0;">
              <div class="ch-detail-kicker">
                ${actWord}
                <span>·</span>
                <strong style="color:#d8ebe4;">${esc(commit.author)}</strong>
                <span>·</span>
                <span>${esc(relativeTime(commit.date))}</span>
                <span>·</span>
                <span style="font-family:var(--bf-font-num);color:#608479;">#${esc(commit.shortSha)}</span>
              </div>
              <h3 class="ch-detail-h">${esc(headTitle)}</h3>
              <div class="ch-detail-sub">${esc(headSub)}</div>
            </div>
          </div>
          ${
            entry
              ? `<button type="button" class="ch-ghost-btn" data-ch-toggle-raw="1" title="Toggle Raw JSON (J)">${state.showRawJson ? "Semantic" : "{ } JSON"}</button>`
              : ""
          }
        </div>

        ${batchStrip}
        ${banners}
        ${bodyHtml}
        ${confirmBox}

        <div class="ch-actions">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${
              entry
                ? `<button type="button" class="ch-btn-primary" data-ch-open-studio="1">
                    <span>${entry.action === "removed" ? "Open Studio" : "Open & Edit"}</span>
                    <span>↗</span>
                  </button>`
                : ""
            }
            ${
              commit.htmlUrl
                ? `<a href="${esc(commit.htmlUrl)}" target="_blank" rel="noopener" class="ch-ghost-btn" style="display:inline-flex;align-items:center;text-decoration:none;">GitHub ↗</a>`
                : ""
            }
          </div>
          ${
            canRevert && !isConfirming
              ? `<button type="button" class="ch-btn-revert" data-ch-start-revert="${esc(revertKey)}">
                  ↺ ${entry.action === "removed" ? "Restore Deleted" : `Revert ${esc(commit.author)}'s Change`}
                </button>`
              : ""
          }
        </div>
      </div>`;
  }

  function renderDetailOnly() {
    if (!backdropEl) {
      return;
    }
    const detailEl = backdropEl.querySelector("[data-ch-detail]");
    if (detailEl) {
      const selected = state.commits.find(c => c.sha === state.selectedSha) || null;
      detailEl.innerHTML = renderDetailPane(selected);
    }
  }

  function renderModalBody() {
    if (!backdropEl) {
      return;
    }
    const list = filteredCommits();
    if (list.length > 0 && !list.some(c => c.sha === state.selectedSha)) {
      state.selectedSha = list[0].sha;
      state.selectedEntryIdx = 0;
      if (!state.diffCache.has(state.selectedSha)) {
        void fetchCommitDiff(state.selectedSha);
      }
    }

    const visibleAll = state.commits.filter(c => state.showEmptyCommits || !isEmptyCommit(c));
    const emptyHidden = state.commits.length - visibleAll.length;
    const authors = [...new Set(visibleAll.map(c => c.author).filter(Boolean))].sort();
    const nStaff = visibleAll.filter(isStaffCommit).length;
    const nRev = visibleAll.filter(c => c.scope === "reversion" || c.revertedBy).length;
    const nCode = visibleAll.filter(c => c.scope === "code").length;

    const tabsEl = backdropEl.querySelector("[data-ch-tabs]");
    if (tabsEl) {
      tabsEl.innerHTML = [
        ["staff", "Staff Balance & Studios", nStaff],
        ["all", "All Commits", visibleAll.length],
        ["reversions", "↺ Reversions", nRev],
        ["code", "Engine & Deploys", nCode],
      ]
        .map(
          ([k, lbl, cnt]) => `
          <button type="button" class="ch-tab ${state.tab === k ? "is-on" : ""}" data-ch-tab="${k}">
            <span>${lbl}</span><span class="ch-tab-cnt">${cnt}</span>
          </button>`,
        )
        .join("");
    }

    const branchEl = backdropEl.querySelector("[data-ch-branch]");
    if (branchEl) {
      branchEl.textContent = state.branch ? state.branch : "";
    }

    const authorSel = backdropEl.querySelector("[data-ch-author]");
    if (authorSel) {
      const prev = state.author;
      authorSel.innerHTML =
        `<option value="all">All authors</option>`
        + authors.map(a => `<option value="${esc(a)}" ${a === prev ? "selected" : ""}>${esc(a)}</option>`).join("");
    }

    const feedEl = backdropEl.querySelector("[data-ch-feed]");
    if (feedEl) {
      if (state.loadingList) {
        feedEl.innerHTML = `<div class="ch-empty">Reading latest commit history from branch…</div>`;
      } else if (state.listError) {
        feedEl.innerHTML = `<div class="ch-empty" style="color:#fda4af;">⚠ ${esc(state.listError)}</div>`;
      } else if (list.length === 0) {
        feedEl.innerHTML = `<div class="ch-empty">No commits match your current filters.</div>`;
      } else {
        let html = "";
        let lastGrp = "";
        for (const c of list) {
          const grp = dateGroupLabel(c.date);
          if (grp !== lastGrp) {
            lastGrp = grp;
            html += `<div class="ch-date-grp">${esc(grp)}</div>`;
          }
          html += renderCommitRow(c);
        }
        if (state.hasMore) {
          html += `<button type="button" class="ch-load-more" data-ch-load-more="1" ${state.loadingMore ? "disabled" : ""}>
            ${state.loadingMore ? "Loading older commits…" : "↓ Load older commits from branch history…"}
          </button>`;
        }
        feedEl.innerHTML = html;
      }
    }

    const emptyBtn = backdropEl.querySelector("[data-ch-empty-toggle]");
    if (emptyBtn) {
      if (emptyHidden > 0 || state.showEmptyCommits) {
        emptyBtn.hidden = false;
        emptyBtn.textContent = state.showEmptyCommits
          ? "Hide empty saves"
          : `${emptyHidden} empty save${emptyHidden === 1 ? "" : "s"} hidden`;
      } else {
        emptyBtn.hidden = true;
      }
    }

    renderDetailOnly();
  }

  function showRefPopover(refKind, refId, label, anchorEl) {
    if (!popoverEl) {
      return;
    }
    const info = lookupReference(refKind, refId, label);
    const badgeCls = info.kind === "ability" ? "is-ability" : info.kind === "item" ? "is-item" : "";
    popoverEl.innerHTML = `
      <div class="ch-pop-head">
        <div>
          <div class="ch-pop-name">${esc(info.name)}</div>
          <div class="ch-pop-meta">
            <span class="ch-pop-badge ${badgeCls}">${esc(info.badge)}</span>
            ${info.meta ? `<span>${esc(info.meta)}</span>` : ""}
          </div>
        </div>
        <button type="button" class="ch-close-btn" data-ch-close-pop="1" aria-label="Close">✕</button>
      </div>
      <p class="ch-pop-desc">${esc(info.desc)}</p>
      ${info.extra ? `<div class="ch-pop-extra">${esc(info.extra)}</div>` : ""}`;
    popoverEl.hidden = false;
    const r = anchorEl.getBoundingClientRect();
    const top = Math.min(window.innerHeight - 210, r.bottom + 8);
    const left = Math.min(window.innerWidth - 344, Math.max(12, r.left));
    popoverEl.style.top = `${Math.max(12, top)}px`;
    popoverEl.style.left = `${left}px`;
  }

  function hidePopover() {
    if (popoverEl) {
      popoverEl.hidden = true;
    }
  }

  async function executeRevert() {
    const commit = state.commits.find(c => c.sha === state.selectedSha);
    const diff = state.diffCache.get(state.selectedSha)?.data;
    const entry = diff?.entries?.[state.selectedEntryIdx];
    if (!commit || !entry) {
      return;
    }
    const auth = opts.getAuth() || {};
    if (!auth.password) {
      state.revertError = "Enter your Staff Auth password in the top bar first to revert changes.";
      renderDetailOnly();
      opts.openAuthPopover?.();
      return;
    }
    state.reverting = true;
    state.revertError = "";
    renderDetailOnly();

    try {
      const res = await fetch(`${opts.workerUrl}/history/revert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: auth.password,
          author: auth.author || "staff",
          sha: commit.sha,
          fileKey: entry.fileKey,
          entityKey: entry.entityKey,
          entityLabel: entry.entityName,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `Revert failed (${res.status})`);
      }
      state.reverting = false;
      state.confirmRevertKey = null;
      opts.applyRevertResult?.(json);
      opts.setStatus?.(
        json.noop
          ? `${entry.entityName} already matches its pre-commit state.`
          : `Reverted ${commit.author}'s change to ${entry.entityName} ✓ (${json.shortSha})`,
        "var(--ok)",
      );
      state.selectedSha = json.sha || "";
      state.selectedEntryIdx = 0;
      await loadHistory(1, false);
    } catch (err) {
      state.reverting = false;
      state.revertError = err?.message || String(err);
      renderDetailOnly();
    }
  }

  function ensureDom() {
    if (backdropEl) {
      return;
    }
    backdropEl = document.createElement("div");
    backdropEl.className = "ch-backdrop";
    backdropEl.hidden = true;
    backdropEl.innerHTML = `
      <div class="ch-sheet" role="dialog" aria-modal="true" aria-label="Change History & Audit Log">
        <div class="ch-head">
          <div class="ch-head-left">
            <h2 class="ch-title">Change History</h2>
            <span class="ch-branch" data-ch-branch></span>
          </div>
          <div class="ch-head-right">
            <button type="button" class="ch-ghost-btn" data-ch-empty-toggle="1" hidden></button>
            <button type="button" class="ch-ghost-btn" data-ch-refresh="1">↻ Refresh</button>
            <button type="button" class="ch-close-btn" data-ch-close="1" aria-label="Close">✕</button>
          </div>
        </div>
        <div class="ch-subbar">
          <div class="ch-tabs" data-ch-tabs></div>
          <div class="ch-filters">
            <input type="search" class="ch-input" data-ch-search placeholder="Search mon, move, ability, author, SHA…" />
            <select class="ch-select" data-ch-author><option value="all">All authors</option></select>
            <select class="ch-select" data-ch-cat>
              <option value="all">All areas</option>
              <option value="species">Pokémon &amp; Egg Moves</option>
              <option value="abilities">Custom Abilities</option>
              <option value="items">Items</option>
              <option value="moves">Moves</option>
              <option value="conditions">Conditions &amp; Hazards</option>
              <option value="world">Biome &amp; World</option>
              <option value="timeline">Mode &amp; Run Timeline</option>
              <option value="encounters">Mystery Encounters</option>
              <option value="trainers">Trainers</option>
              <option value="balance">Balance</option>
              <option value="code">Engine / Code</option>
            </select>
          </div>
        </div>
        <div class="ch-body">
          <div class="ch-feed" data-ch-feed></div>
          <div class="ch-detail" data-ch-detail></div>
        </div>
        <div class="ch-foot">
          <span>Click any dotted Move, Ability, or Item name to read its full description · Click Open &amp; Edit to jump straight to that screen.</span>
          <span style="font-family:var(--bf-font-num)">↑ / ↓ navigate · J raw JSON · Esc close</span>
        </div>
      </div>`;
    document.body.appendChild(backdropEl);

    popoverEl = document.createElement("div");
    popoverEl.className = "ch-popover";
    popoverEl.hidden = true;
    document.body.appendChild(popoverEl);

    backdropEl.addEventListener("click", e => {
      if (e.target === backdropEl) {
        close();
        return;
      }
      const refBtn = e.target.closest("[data-ch-ref-kind]");
      if (refBtn) {
        e.stopPropagation();
        showRefPopover(refBtn.dataset.chRefKind, refBtn.dataset.chRefId, refBtn.dataset.chRefLabel, refBtn);
        return;
      }
      hidePopover();
      if (e.target.closest("[data-ch-close]")) {
        close();
        return;
      }
      if (e.target.closest("[data-ch-empty-toggle]")) {
        state.showEmptyCommits = !state.showEmptyCommits;
        renderModalBody();
        return;
      }
      if (e.target.closest("[data-ch-refresh]")) {
        state.diffCache.clear();
        void loadHistory(1, false);
        return;
      }
      const tabBtn = e.target.closest("[data-ch-tab]");
      if (tabBtn) {
        state.tab = tabBtn.dataset.chTab;
        state.confirmRevertKey = null;
        renderModalBody();
        return;
      }
      const row = e.target.closest("[data-ch-select]");
      if (row) {
        state.selectedSha = row.dataset.chSelect;
        state.selectedEntryIdx = 0;
        state.confirmRevertKey = null;
        state.revertError = "";
        renderModalBody();
        void fetchCommitDiff(state.selectedSha);
        return;
      }
      const entryBtn = e.target.closest("[data-ch-entry-idx]");
      if (entryBtn) {
        state.selectedEntryIdx = Number(entryBtn.dataset.chEntryIdx) || 0;
        state.confirmRevertKey = null;
        state.revertError = "";
        renderDetailOnly();
        return;
      }
      const jumpBtn = e.target.closest("[data-ch-jump-sha]");
      if (jumpBtn) {
        const needle = jumpBtn.dataset.chJumpSha.toLowerCase();
        const found = state.commits.find(c => c.sha.toLowerCase().startsWith(needle));
        if (found) {
          state.tab = "all";
          state.selectedSha = found.sha;
          state.selectedEntryIdx = 0;
          renderModalBody();
          void fetchCommitDiff(found.sha);
        }
        return;
      }
      if (e.target.closest("[data-ch-toggle-raw]")) {
        state.showRawJson = !state.showRawJson;
        renderDetailOnly();
        return;
      }
      if (e.target.closest("[data-ch-load-more]")) {
        void loadHistory(state.page + 1, true);
        return;
      }
      const startRev = e.target.closest("[data-ch-start-revert]");
      if (startRev) {
        state.confirmRevertKey = startRev.dataset.chStartRevert;
        state.revertError = "";
        renderDetailOnly();
        return;
      }
      if (e.target.closest("[data-ch-cancel-revert]")) {
        state.confirmRevertKey = null;
        state.revertError = "";
        renderDetailOnly();
        return;
      }
      if (e.target.closest("[data-ch-confirm-revert]")) {
        void executeRevert();
        return;
      }
      if (e.target.closest("[data-ch-open-studio]")) {
        const diff = state.diffCache.get(state.selectedSha)?.data;
        const entry = diff?.entries?.[state.selectedEntryIdx];
        if (entry) {
          close();
          opts.navigateToEntity?.(entry);
        }
      }
    });

    popoverEl.addEventListener("click", e => {
      if (e.target.closest("[data-ch-close-pop]")) {
        hidePopover();
      }
    });

    backdropEl.querySelector("[data-ch-search]")?.addEventListener("input", e => {
      state.search = e.target.value;
      renderModalBody();
    });
    backdropEl.querySelector("[data-ch-author]")?.addEventListener("change", e => {
      state.author = e.target.value;
      renderModalBody();
    });
    backdropEl.querySelector("[data-ch-cat]")?.addEventListener("change", e => {
      state.category = e.target.value;
      renderModalBody();
    });

    document.addEventListener("keydown", e => {
      if (!state.open) {
        return;
      }
      if (e.key === "Escape") {
        if (popoverEl && !popoverEl.hidden) {
          hidePopover();
        } else {
          close();
        }
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
        return;
      }
      const list = filteredCommits();
      if (list.length === 0) {
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const i = list.findIndex(c => c.sha === state.selectedSha);
        const next = e.key === "ArrowDown" ? Math.min(list.length - 1, i + 1) : Math.max(0, i - 1);
        state.selectedSha = list[next].sha;
        state.selectedEntryIdx = 0;
        state.confirmRevertKey = null;
        renderModalBody();
        void fetchCommitDiff(state.selectedSha);
      } else if (e.key.toLowerCase() === "j") {
        state.showRawJson = !state.showRawJson;
        renderDetailOnly();
      }
    });
  }

  function open() {
    ensureDom();
    state.open = true;
    state.hasUnread = false;
    backdropEl.hidden = false;
    updateTriggerBadge();
    renderModalBody();
    void loadHistory(1, false);
  }

  function close() {
    state.open = false;
    hidePopover();
    if (backdropEl) {
      backdropEl.hidden = true;
    }
    updateTriggerBadge();
  }

  function init(config) {
    opts = { ...opts, ...config };
    triggerBtnEl = document.getElementById("change-history-btn");
    if (triggerBtnEl && !triggerBtnEl.__chBound) {
      triggerBtnEl.__chBound = true;
      triggerBtnEl.addEventListener("click", () => {
        if (state.open) {
          close();
        } else {
          open();
        }
      });
    }
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        void checkUnreadQuietly();
      }
    });
    setTimeout(() => void checkUnreadQuietly(), 2500);
  }

  function notifyLocalCommit(sha) {
    if (sha) {
      state.lastSeenTopSha = sha;
    }
    state.hasUnread = false;
    updateTriggerBadge();
    if (state.open) {
      void loadHistory(1, false);
    }
  }

  window.erChangeHistory = {
    init,
    open,
    close,
    notifyLocalCommit,
    refresh: () => loadHistory(1, false),
  };
})();
