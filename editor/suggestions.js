(() => {
  const API = "https://er-save-api.heraklines.workers.dev";
  const EDITOR_API = "https://er-editor-api.heraklines.workers.dev";
  const STAGED_KEY = "er-editor-staged-community-suggestions";
  // Ids already committed whose "applied" mark failed; kept apart from staged edits so they never re-apply.
  const UNMARKED_KEY = "er-editor-unmarked-applied-suggestions";
  const IGNORED_KEY = "er-editor-ignored-suggestion-authors";
  const DEMO_QUEUE_KEY = "er-community-editor-demo-suggestions";
  const DEMO_REVIEW_KEY = "er-community-editor-demo-reviews-v3";
  const demo = new URLSearchParams(location.search).has("suggestion-demo");
  const FILE_TABS = {
    "egg-moves": "eggmoves",
    "species-tuning": "species",
    learnsets: "learnsets",
    "tm-learnsets": "tms",
    "species-abilities": "abilities",
    "item-tuning": "items",
    "balance-tuning": "game",
    "custom-trainers": "customtrainers",
    "custom-trainers-config": "customtrainers",
    "custom-mons": "addmon",
    "custom-abilities": "abilities",
    "custom-items": "items",
    "custom-moves": "moves",
    "custom-encounters": "encounters",
    "custom-conditions": "conditions",
    "biome-overrides": "biomes",
    "mode-timeline-overrides": "timeline",
  };
  const TAB_LABELS = {
    eggmoves: "Egg Moves",
    species: "Species",
    learnsets: "Learnsets",
    tms: "TMs",
    abilities: "Ability Studio",
    items: "Item Studio",
    moves: "Move Studio",
    encounters: "Encounter Studio",
    conditions: "Condition Studio",
    biomes: "Biome & World Studio",
    timeline: "Mode & Run Timeline",
    addmon: "Add a Mon",
    game: "Game",
    customtrainers: "Custom Trainers",
  };
  const FIELD_LABELS = {
    eggTier: "Egg tier",
    types: "Types",
    baseStats: "Base stats",
    cost: "Starter cost",
    tier: "Rarity tier",
    weight: "Reward weight",
    maxStack: "Maximum stack",
    ability1: "Ability 1",
    ability2: "Ability 2",
    hidden: "Hidden Ability",
    innates: "Innates",
    name: "Name",
    trainerClass: "Battle class",
    trainerSprite: "Uploaded art",
    gender: "Gender",
    battleType: "Battle type",
    difficulties: "Difficulties",
    minWave: "Minimum wave",
    maxWave: "Maximum wave",
    endless: "Endless eligibility",
    challenge: "Challenge",
    challengeValue: "Challenge value",
    battleBgm: "Battle music",
    introDialogue: "Intro line",
    victoryDialogue: "Defeated line",
    defeatDialogue: "Victory line",
    trainerEffect: "Sprite effect",
    team: "Team",
    windowSize: "Spawn window",
    windowChancePct: "Chance per window",
  };
  const esc = value =>
    String(value ?? "").replace(
      /[&<>"']/g,
      char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
    );
  const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  let items = [];
  let loaded = false;
  let loading = false;
  let error = "";
  let reviewErrorId = "";
  const pendingReviews = new Set();
  let aggregateRoot = null;
  let selectedId = "";
  let revealId = "";
  let landPending = false;
  const collapsedGroups = new Set();
  let status = "open";
  let query = "";
  let showIgnored = false;
  const ignored = new Set(JSON.parse(localStorage.getItem(IGNORED_KEY) || "[]"));
  const appliedStaged = new Set();
  const authorAbilityRemaps = new Map();
  const authorMoveRemaps = new Map();
  function applySuggestionChanges(item, changes) {
    const authorKey = String(item?.author || "")
      .trim()
      .toLowerCase();
    const existingAbility = authorKey ? authorAbilityRemaps.get(authorKey) : undefined;
    const existingMove = authorKey ? authorMoveRemaps.get(authorKey) : undefined;
    const opts = {
      ...(existingAbility ? { abilityIdRemap: existingAbility } : {}),
      ...(existingMove ? { moveIdRemap: existingMove } : {}),
      ...(item?.baseline ? { baseline: item.baseline } : {}),
    };
    const res = bridge()?.applyChanges?.(changes, Object.keys(opts).length > 0 ? opts : undefined);
    if (authorKey && res?.remappedAbilityIds && Object.keys(res.remappedAbilityIds).length > 0) {
      authorAbilityRemaps.set(authorKey, { ...(existingAbility || {}), ...res.remappedAbilityIds });
    }
    if (authorKey && res?.remappedMoveIds && Object.keys(res.remappedMoveIds).length > 0) {
      authorMoveRemaps.set(authorKey, { ...(existingMove || {}), ...res.remappedMoveIds });
    }
  }
  let staged = JSON.parse(localStorage.getItem(STAGED_KEY) || "[]");
  if (demo) {
    staged = staged.filter(item => item.sourceRevision !== "demo" || item.demoRevision === 3);
    localStorage.setItem(STAGED_KEY, JSON.stringify(staged));
  }

  const bridge = () => window.erAppBridge;
  const password = () =>
    window.erGetEditorPassword?.()
    ?? (document.querySelector("#password")?.value || "").replace(/[\u200B-\u200D\uFEFF\u00AD\r\n]/g, "").trim();
  const persistStaged = () => localStorage.setItem(STAGED_KEY, JSON.stringify(staged));
  const titleCase = value =>
    String(value || "")
      .replace(/^SPECIES_/, "")
      .replace(/[_:.]+/g, " ")
      .replace(/\b\w/g, char => char.toUpperCase());

  // ---- Presentation helpers (inbox rows, inspector, contextual cards) ----
  const GROUP_ICONS = {
    eggmoves: "egg-common.webp",
    species: "crest-cost-gem.webp",
    learnsets: "skill-stat.webp",
    tms: "skill-water.webp",
    abilities: "nav-studio.webp",
    items: "nav-items.webp",
    game: "nav-balance.webp",
    customtrainers: "nav-trainers.webp",
  };
  const STATUS_LABELS = { open: "Open", approved: "Approved", dismissed: "Dismissed", applied: "Applied" };
  const STATUS_TONES = { open: "is-gold", approved: "is-ok", dismissed: "is-danger", applied: "is-info" };
  const STATUS_EMPTY_DETAILS = {
    approved: "Approved suggestions are staged as unsaved edits — approve one from Open to see it here.",
    dismissed: "Suggestions you dismiss from Open are kept here, so a decision can be revisited.",
    applied: "Approved edits move here once Save commits them to the game files.",
  };
  const AVATAR_TONES = ["is-emerald", "is-sapphire", "is-amethyst", "is-gold", "is-ruby"];
  const ICON_CHEVRON =
    '<svg class="sug-chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_ARROW =
    '<svg class="sug-arrow-ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h9.5M8.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_SEARCH =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m10.5 10.5 3.2 3.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const ICON_REFRESH =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M13.2 6.4A5.4 5.4 0 0 0 3.1 5.2M2.8 9.6a5.4 5.4 0 0 0 10.1 1.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M2.6 2.4v3.2h3.2M13.4 13.6v-3.2h-3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_CHECK =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_CROSS =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
  const ICON_INFO =
    '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 7.2v4M8 4.8v.1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const uiIcon = (file, size = 20) =>
    `<img src="./assets/ui/${file}" alt="" width="${size}" height="${size}" class="sug-ui-ico" />`;

  function avatarHtml(name, size = "") {
    const label = String(name || "Trainer");
    let hash = 0;
    for (const char of label) {
      hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    }
    return `<span class="sug-avatar ${AVATAR_TONES[hash % AVATAR_TONES.length]}${size ? ` ${size}` : ""}" aria-hidden="true">${esc(label[0].toUpperCase())}</span>`;
  }

  function statusBadge(value) {
    return `<span class="bf-badge ${STATUS_TONES[value] || ""} sug-status ${esc(value)}">${esc(STATUS_LABELS[value] || titleCase(value))}</span>`;
  }

  function timeAgo(value) {
    const ms = Date.now() - Number(value || 0);
    if (!value || !Number.isFinite(ms) || ms < 0) {
      return "";
    }
    const minutes = Math.round(ms / 60000);
    if (minutes < 1) {
      return "just now";
    }
    if (minutes < 60) {
      return `${minutes} min ago`;
    }
    const hours = Math.round(minutes / 60);
    if (hours < 24) {
      return `${hours} h ago`;
    }
    const days = Math.round(hours / 24);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }

  /** Row/inspector art: real species sprite or item icon, else the section's hand-painted icon. */
  function artHtml(item, context, size = 32) {
    if (context?.file && item.entityType === "pokemon") {
      const url = bridge()?.speciesSprite?.(item.entityKey);
      if (url) {
        return `<span class="sug-art is-mon" style="--sug-art:${size}px"><img src="${esc(url)}" alt="" loading="lazy" onerror="this.remove()" /></span>`;
      }
    }
    if (item.entityType === "item") {
      const icon = bridge()?.itemIconHtml?.(item.entityKey);
      if (icon) {
        return `<span class="sug-art is-item" style="--sug-art:${size}px">${icon}</span>`;
      }
    }
    return `<span class="sug-art" style="--sug-art:${size}px">${uiIcon(GROUP_ICONS[context?.tab] || "nav-suggestions.webp", Math.round(size * 0.75))}</span>`;
  }

  const dash = value => (value === "-" || value === "" ? "—" : value);

  /** Before → after chips; rows named in `bad` (label → message) get an invalid "after" chip and its reason. */
  function diffChipsHtml(rows, bad = new Map()) {
    const type = value =>
      value ? `<i class="sug-type" style="--sug-t:var(--bf-t-${value})">${esc(titleCase(value))}</i>` : "";
    return `<div class="sug-diff">${rows
      .map(row => {
        const issue = bad.get(row.label);
        return `<div class="sug-diff-row${issue ? " is-bad" : ""}"><span class="sug-diff-field">${esc(row.label)}</span><span class="sug-chip is-old">${type(row.beforeType)}<span class="sug-chip-v">${esc(dash(row.before))}</span></span>${ICON_ARROW}<span class="sug-chip is-new${issue ? " is-bad" : ""}"${issue ? ` data-tip="${esc(issue)}"` : ""}>${type(row.afterType)}<span class="sug-chip-v">${esc(dash(row.after))}</span></span>${issue ? `<p class="sug-diff-err" role="alert">${esc(issue)}</p>` : ""}</div>`;
      })
      .join("")}</div>`;
  }

  function localDemoItems() {
    try {
      const value = JSON.parse(localStorage.getItem(DEMO_QUEUE_KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function demoReviews() {
    try {
      return JSON.parse(localStorage.getItem(DEMO_REVIEW_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function persistDemoReview(item, nextStatus) {
    const reviews = demoReviews();
    reviews[item.id] = nextStatus;
    localStorage.setItem(DEMO_REVIEW_KEY, JSON.stringify(reviews));
    const queue = localDemoItems();
    const queued = queue.find(entry => entry.id === item.id);
    if (queued) {
      queued.status = nextStatus;
      localStorage.setItem(DEMO_QUEUE_KEY, JSON.stringify(queue));
    }
  }

  // Demo community profiles: each author has their own record (a veteran, regulars, a newcomer).
  const DEMO_AUTHORS = {
    UmbraKai: { applied: 12, total: 15, stats: [8425, 31, 184, 126, 41872, 17] },
    Sable: { applied: 4, total: 9, stats: [3960, 12, 71, 38, 18240, 9] },
    BalanceNerd: { applied: 0, total: 2, stats: [640, 1, 6, 2, 3115, 1] },
    LeafG: { applied: 2, total: 5, stats: [2185, 7, 40, 19, 12608, 5] },
    CyrusT: { applied: 0, total: 1, stats: [95, 0, 0, 0, 884, 0] },
  };

  function demoAuthor(name, offset, extra = {}) {
    const profile = DEMO_AUTHORS[name] || { applied: 0, total: 1, stats: [0, 0, 0, 0, 0, 0] };
    const [achievementPoints, sessionsWon, ribbons, shinySpecies, highestDamage, uniqueRelics] = profile.stats;
    return {
      author: name,
      status: "open",
      createdAt: Date.now() - offset,
      sourceRevision: "demo",
      demoRevision: 3,
      authorSuggestionCount: profile.total,
      authorAppliedCount: profile.applied,
      authorStats: { achievementPoints, sessionsWon, ribbons, shinySpecies, highestDamage, uniqueRelics },
      ...extra,
    };
  }

  function builtInDemoItems() {
    const catalogs = bridge()?.catalogs?.() || {};
    const species = catalogs.SPECIES || [];
    const moves = catalogs.MOVES_RICH || [];
    const abilities = catalogs.ABILS_RICH || [];
    const trainers = bridge()?.trainers?.() || [];
    const targetSpecies =
      species.find(entry => entry.const === "SPECIES_ZYGARDE")
      || [...species].sort((a, b) => String(b.name).localeCompare(String(a.name)))[0]
      || species[0];
    const second = species.find(entry => entry.const !== targetSpecies?.const) || targetSpecies;
    const item = (catalogs.ITEMS || []).find(entry => entry.key === "ER_LUCKY_HEART") || catalogs.ITEMS?.[0];
    const knob = (catalogs.KNOBS || []).find(entry => entry.kind === "scalar") || catalogs.KNOBS?.[0];
    const namedMove = (...names) => moves.find(entry => names.includes(entry.name)) || moves[0];
    const namedAbility = (...names) => abilities.find(entry => names.includes(entry.name)) || abilities[0];
    const trainer = trainers[0];
    const currentTrainer = trainer ? bridge()?.currentValue?.("custom-trainers", trainer.key) : null;
    const speciesId = Number(targetSpecies?.id) || 1;
    const rows = [];
    if (targetSpecies) {
      const eggBefore = bridge()?.currentValue?.("egg-moves", targetSpecies.const) || [];
      const eggFirst = [...eggBefore];
      const eggSecond = [...eggBefore];
      const eggReplacement = eggBefore[1] === "EXPANDING_FORCE" ? "MOONBLAST" : "EXPANDING_FORCE";
      const fourthReplacement = eggBefore[3] === "MOONBLAST" ? "PSYSTRIKE" : "MOONBLAST";
      eggFirst[1] = eggReplacement;
      eggSecond[3] = fourthReplacement;

      const speciesBefore = bridge()?.currentValue?.("species-tuning", targetSpecies.const) || { cost: 3, eggTier: 0 };
      const speciesAfter = {
        ...speciesBefore,
        cost: Math.max(1, Number(speciesBefore.cost || 1) + 1),
        eggTier: Math.min(3, Number(speciesBefore.eggTier || 0) + 1),
      };

      const learnBefore = bridge()?.currentValue?.("learnsets", targetSpecies.const) || [];
      const learnAfter = clone(learnBefore);
      const learnIndex = learnAfter.findIndex(entry => Number(entry?.[0]) > 1);
      if (learnIndex >= 0) {
        learnAfter[learnIndex][0] = Math.max(1, Number(learnAfter[learnIndex][0]) - 6);
      } else {
        learnAfter.push([18, namedMove("Psyshock", "Psychic")?.id || 1]);
      }

      const tmBefore = bridge()?.currentValue?.("tm-learnsets", targetSpecies.const) || [];
      const tmCandidate =
        moves.find(
          entry => !tmBefore.includes(entry.id) && ["Psyshock", "Mystical Fire", "Aura Sphere"].includes(entry.name),
        ) || moves.find(entry => !tmBefore.includes(entry.id));
      const tmAfter = tmCandidate ? [...tmBefore, tmCandidate.id] : [...tmBefore];

      const abilityBefore = bridge()?.currentValue?.("species-abilities", targetSpecies.const) || {};
      const occupied = new Set([
        abilityBefore.ability1,
        abilityBefore.ability2,
        abilityBefore.hidden,
        ...(abilityBefore.innates || []),
      ]);
      const abilityCandidate =
        [namedAbility("Trace"), namedAbility("Magic Guard"), namedAbility("Synchronize")].find(
          entry => entry && !occupied.has(entry.id),
        ) || abilities.find(entry => !occupied.has(entry.id));
      const abilityAfter = { ...clone(abilityBefore), ability2: abilityCandidate?.id || abilityBefore.ability2 };

      rows.push(
        {
          id: "sample-egg-zygarde",
          entityType: "pokemon",
          entityKey: targetSpecies.const,
          entityLabel: targetSpecies.name,
          reason: "Gives this starter a more useful early utility option without raising its damage ceiling.",
          changes: { "egg-moves": { [targetSpecies.const]: eggFirst } },
          baseline: { "egg-moves": { [targetSpecies.const]: eggBefore } },
          ...demoAuthor("UmbraKai", 3600000),
        },
        {
          id: "sample-egg-zygarde-two",
          entityType: "pokemon",
          entityKey: targetSpecies.const,
          entityLabel: targetSpecies.name,
          reason: "An alternate fourth slot proposal for players testing special wall matchups.",
          changes: { "egg-moves": { [targetSpecies.const]: eggSecond } },
          baseline: { "egg-moves": { [targetSpecies.const]: eggBefore } },
          ...demoAuthor("Sable", 4200000),
        },
        {
          id: "sample-species-zygarde",
          entityType: "pokemon",
          entityKey: targetSpecies.const,
          entityLabel: targetSpecies.name,
          reason: "The current cost underrates how consistently this line converts its early utility into a clear.",
          changes: { "species-tuning": { [targetSpecies.const]: speciesAfter } },
          baseline: { "species-tuning": { [targetSpecies.const]: speciesBefore } },
          ...demoAuthor("BalanceNerd", 5200000),
        },
        {
          id: "sample-learnset-zygarde",
          entityType: "pokemon",
          entityKey: targetSpecies.const,
          entityLabel: targetSpecies.name,
          reason: "Moves the reliable STAB option earlier so the line is not dependent on one reward roll.",
          changes: { learnsets: { [targetSpecies.const]: learnAfter } },
          baseline: { learnsets: { [targetSpecies.const]: learnBefore } },
          ...demoAuthor("UmbraKai", 6200000),
        },
        {
          id: "sample-tm-zygarde",
          entityType: "pokemon",
          entityKey: targetSpecies.const,
          entityLabel: targetSpecies.name,
          reason: "Adds one coverage option that already matches the line's intended special-attacker role.",
          changes: { "tm-learnsets": { [targetSpecies.const]: tmAfter } },
          baseline: { "tm-learnsets": { [targetSpecies.const]: tmBefore } },
          ...demoAuthor("LeafG", 7200000),
        },
        {
          id: "sample-abilities-zygarde",
          entityType: "pokemon",
          entityKey: targetSpecies.const,
          entityLabel: targetSpecies.name,
          reason: "The proposed choice ability creates a distinct support line while leaving the innates unchanged.",
          changes: { "species-abilities": { [targetSpecies.const]: abilityAfter } },
          baseline: { "species-abilities": { [targetSpecies.const]: abilityBefore } },
          ...demoAuthor("CyrusT", 8200000),
        },
      );
    }
    if (item) {
      const itemBefore = bridge()?.currentValue?.("item-tuning", item.key) || {};
      const itemAfter = {
        ...itemBefore,
        tier: itemBefore.tier === "ROGUE" ? "ULTRA" : "ROGUE",
        weight: Math.max(1, Number(itemBefore.weight || 5) - 1),
        maxStack: Math.max(1, Number(itemBefore.maxStack || 2) - 1),
      };
      rows.push({
        id: "sample-item",
        entityType: "item",
        entityKey: item.key,
        entityLabel: bridge()?.itemLabel?.(item.key) || titleCase(item.key),
        reason: "The current cap crowds out more interesting Rogue rewards after the first copy.",
        changes: { "item-tuning": { [item.key]: itemAfter } },
        baseline: { "item-tuning": { [item.key]: itemBefore } },
        ...demoAuthor("Sable", 9200000),
      });
    }
    if (knob) {
      const current = bridge()?.currentValue?.("balance-tuning", knob.key);
      const before = typeof current === "number" ? current : typeof knob.default === "number" ? knob.default : 1;
      rows.push({
        id: "sample-game",
        entityType: "game",
        entityKey: knob.key,
        entityLabel: knob.label,
        reason: "This keeps the reward curve aligned with the longer run length without changing encounter difficulty.",
        changes: { "balance-tuning": { [knob.key]: before + 0.25 } },
        baseline: { "balance-tuning": { [knob.key]: before } },
        ...demoAuthor("BalanceNerd", 10200000),
      });
    }
    if (trainer && currentTrainer) {
      rows.push({
        id: "sample-trainer-edit",
        entityType: "trainer",
        entityKey: trainer.key,
        entityLabel: trainer.name,
        reason: "The narrower wave range makes this team appear after its intended answers enter the reward pool.",
        changes: {
          "custom-trainers": {
            [trainer.key]: { ...currentTrainer, minWave: Math.max(20, Number(currentTrainer.minWave || 1) + 10) },
          },
        },
        baseline: { "custom-trainers": { [trainer.key]: currentTrainer } },
        ...demoAuthor("UmbraKai", 11200000),
      });
    }
    if (second) {
      rows.push({
        id: "sample-trainer-new",
        entityType: "trainer",
        entityKey: "COMMUNITY_NEW_TRAINER",
        entityLabel: "Nyx, Rift Researcher",
        reason:
          "A late-game doubles trainer built around weather denial and pivoting, with clear dialogue and a focused roster.",
        changes: {
          "custom-trainers": {
            COMMUNITY_NEW_TRAINER: {
              id: 9999,
              name: "Nyx, Rift Researcher",
              trainerClass: "SCIENTIST",
              battleType: "double",
              difficulties: ["elite", "hell"],
              minWave: 90,
              maxWave: 180,
              weight: 80,
              challenge: "none",
              introDialogue: "Every anomaly leaves a pattern. Yours ends here.",
              victoryDialogue: "The result was outside my model.",
              defeatDialogue: "Predictable.",
              team: [
                {
                  species: Number(second.id) || speciesId,
                  abilitySlot: 0,
                  moves: ["PROTECT", "TAILWIND"],
                  heldItems: [{ item: "LEFTOVERS", count: 1 }],
                },
                { species: speciesId, abilitySlot: 1, moves: ["PSYCHIC", "RECOVER"] },
              ],
            },
          },
        },
        baseline: { "custom-trainers": { COMMUNITY_NEW_TRAINER: null } },
        ...demoAuthor("LeafG", 12200000),
      });
    }
    return rows;
  }

  function contexts(item) {
    const result = [];
    for (const [file, delta] of Object.entries(item.changes || {})) {
      const tab = FILE_TABS[file];
      if (!tab || !delta || typeof delta !== "object") {
        continue;
      }
      if (file === "custom-trainers-config") {
        result.push({ tab, file, key: "__config", kind: "config" });
        continue;
      }
      for (const key of Object.keys(delta)) {
        result.push({
          tab,
          file,
          key,
          kind: file === "custom-trainers" ? "trainer" : tab === "game" ? "knob" : "entity",
        });
      }
    }
    return result;
  }

  function contextValue(item, context, side) {
    const source = side === "before" ? item.baseline : item.changes;
    const value = source?.[context.file];
    return context.key === "__config" ? value : value?.[context.key];
  }

  const openItems = () => items.filter(item => item.status === "open");
  const itemsFor = (tab, key) =>
    openItems().filter(item => contexts(item).some(context => context.tab === tab && context.key === key));
  const firstContext = (item, preferredTab = "") =>
    contexts(item).find(context => context.tab === preferredTab) || contexts(item)[0] || null;

  function visibleItems() {
    const needle = query.trim().toLowerCase();
    return items.filter(item => {
      if (status !== "all" && item.status !== status) {
        return false;
      }
      if (!showIgnored && ignored.has(item.author)) {
        return false;
      }
      const hay = `${item.entityLabel} ${item.entityKey} ${item.author} ${item.reason} ${contexts(item)
        .map(context => TAB_LABELS[context.tab])
        .join(" ")}`.toLowerCase();
      return !needle || hay.includes(needle);
    });
  }

  async function staffRequest(path, body) {
    if (demo) {
      return { ok: true };
    }
    const isReview = path === "/community/editor-suggestions/staff/review";
    const approval = isReview && body.action === "approve";
    const editorReview = isReview && (body.action === "dismiss" || body.action === "applied");
    if (!approval && !password()) {
      document.querySelector("#password")?.focus();
      throw new Error("Enter the editor password at the top, then retry the review.");
    }
    const endpoint = approval
      ? `${EDITOR_API}/suggestions/approve`
      : editorReview
        ? `${EDITOR_API}/suggestions/review`
        : `${API}${path}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(approval ? { id: body.id } : { password: password(), ...body }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed (${response.status})`);
    }
    return data;
  }

  async function suggestionListRequest() {
    const response = await fetch(`${API}/community/editor-suggestions/staff/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "all" }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed (${response.status})`);
    }
    return data;
  }

  async function load(force = false) {
    if (loading || (loaded && !force)) {
      return;
    }
    loading = true;
    error = "";
    drawAggregate();
    try {
      items = demo ? [...localDemoItems(), ...builtInDemoItems()] : (await suggestionListRequest()).items || [];
      if (demo) {
        const reviews = demoReviews();
        items.forEach(item => {
          if (reviews[item.id]) {
            item.status = reviews[item.id];
          }
        });
      }
      loaded = true;
      const serverStatusById = new Map(items.map(entry => [entry.id, entry.status]));
      const beforeStagedLen = staged.length;
      staged = staged.filter(item => {
        const st = serverStatusById.get(item.id);
        return st !== "applied" && st !== "dismissed";
      });
      if (staged.length !== beforeStagedLen) {
        persistStaged();
      }
      staged.forEach(item => {
        if (!appliedStaged.has(item.id)) {
          applySuggestionChanges(item, item.changes);
          appliedStaged.add(item.id);
        }
      });
      if (!items.some(item => item.id === selectedId)) {
        selectedId = visibleItems()[0]?.id || "";
      }
    } catch (cause) {
      error = cause.message;
      items = [];
      loaded = true;
    } finally {
      loading = false;
      syncNavBadges();
      if (bridge()?.activeTab?.() === "suggestions") {
        drawAggregate();
      } else {
        bridge()?.render?.();
      }
    }
  }

  const tabCount = tab => openItems().filter(item => contexts(item).some(context => context.tab === tab)).length;

  function activateBadge(element, handler) {
    element.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      handler();
    });
    element.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        handler();
      }
    });
  }

  // The rail draws one badge per pillar from these per-tab counts (app.js syncPillarChrome).
  function syncNavBadges() {
    for (const tab of Object.keys(TAB_LABELS)) {
      const button = document.querySelector(`nav.tabs [data-tab="${tab}"]`);
      if (!button) {
        continue;
      }
      const count = tabCount(tab);
      if (count) {
        button.dataset.sugCount = String(count);
      } else {
        delete button.dataset.sugCount;
      }
    }
    const total = openItems().length;
    const aggregate = document.querySelector("#suggestion-nav-count");
    if (aggregate) {
      aggregate.className = total ? "suggestion-count" : "";
      aggregate.textContent = total ? String(total) : "";
    }
    window.erSyncPillarChrome?.();
  }

  function reviewFirst(tab) {
    const item = openItems().find(entry => contexts(entry).some(context => context.tab === tab));
    if (item) {
      navigateTo(item.id, tab);
    }
  }

  function entityBadge(tab, key, relevant) {
    const badge = document.createElement("span");
    badge.className = "sug-ent";
    badge.setAttribute("role", "button");
    badge.tabIndex = 0;
    badge.textContent = String(relevant.length);
    badge.dataset.tip = `${relevant.length} open suggestion${relevant.length === 1 ? "" : "s"} · click to review`;
    badge.setAttribute("aria-label", badge.dataset.tip);
    activateBadge(badge, () => navigateTo(relevant[0].id, tab, key));
    return badge;
  }

  function moveName(value) {
    return typeof value === "number"
      ? bridge()?.moveLabel?.(value) || `Move ${value}`
      : bridge()?.moveLabel?.(value) || titleCase(value);
  }
  /** Lower-case move type ("fire") for a move id or constant, or "" when unknown. */
  function moveType(value) {
    if (value === undefined || value === null || value === "") {
      return "";
    }
    const label = moveName(value);
    const move = (bridge()?.catalogs?.().MOVES_RICH || []).find(entry => entry.id === value || entry.name === label);
    return /^[a-z]+$/i.test(move?.type || "") ? move.type.toLowerCase() : "";
  }
  function abilityName(value) {
    return value ? bridge()?.abilityLabel?.(value) || `Ability ${value}` : "None";
  }
  function speciesName(value) {
    return typeof value === "number"
      ? bridge()?.speciesById?.(value)?.name || `Species ${value}`
      : bridge()?.speciesLabel?.(value) || titleCase(value);
  }

  function fieldLabel(path, context) {
    const leaf = path.split(".").pop();
    if (context.tab === "game" && path === "") {
      return bridge()?.knob?.(context.key)?.label || titleCase(context.key);
    }
    if (path === "") {
      if (context.file === "egg-moves") {
        return "Egg moves";
      }
      if (context.file === "learnsets") {
        return "Level-up learnset";
      }
      if (context.file === "tm-learnsets") {
        return "TM pool";
      }
      if (context.file === "species-abilities") {
        return "Abilities";
      }
      if (context.file === "custom-trainers") {
        return "Trainer";
      }
    }
    if (/^innates\.\d+$/.test(path)) {
      return `Innate ${Number(leaf) + 1}`;
    }
    return FIELD_LABELS[leaf] || titleCase(leaf || context.key);
  }

  function trainerMember(member) {
    if (!member || typeof member !== "object") {
      return {};
    }
    return Array.isArray(member.variants) && member.variants.length > 0 ? member.variants[0] || {} : member;
  }
  function trainerMemberName(member) {
    const value = trainerMember(member);
    const base = speciesName(value.species);
    return Array.isArray(member?.variants) && member.variants.length > 1
      ? `${base} (+${member.variants.length - 1} variants)`
      : base;
  }

  function formatValue(value, path, context) {
    if (value === undefined || value === null || value === "") {
      return "-";
    }
    if (context.file === "egg-moves") {
      return Array.isArray(value) ? value.map(moveName).join(", ") : moveName(value);
    }
    if (context.file === "learnsets" && Array.isArray(value)) {
      return value.map(entry => `Lv. ${entry[0]} ${moveName(entry[1])}`).join("; ");
    }
    if (context.file === "tm-learnsets" && Array.isArray(value)) {
      return value.map(moveName).join(", ");
    }
    if (context.file === "species-abilities") {
      if (Array.isArray(value)) {
        return value.map(abilityName).join(", ");
      }
      if (path.includes("ability") || path.includes("innate")) {
        return abilityName(value);
      }
    }
    if (path.endsWith("eggTier") && Number.isFinite(Number(value))) {
      return bridge()?.catalogs?.().EGG_TIER_NAMES?.[Number(value)] || String(value);
    }
    if (path.endsWith("trainerClass")) {
      return bridge()?.classLabel?.(value) || titleCase(value);
    }
    if (path.endsWith("trainerSprite")) {
      return bridge()?.spriteLabel?.(value) || titleCase(value);
    }
    if (path.endsWith("battleBgm")) {
      return bridge()?.bgmLabel?.(value) || titleCase(value);
    }
    if (path.endsWith("trainerEffect")) {
      return bridge()?.fxLabel?.(value) || titleCase(value);
    }
    if (path.endsWith("difficulties") && Array.isArray(value)) {
      return value.map(titleCase).join(", ");
    }
    if (path.endsWith("team") && Array.isArray(value)) {
      return value.map(member => trainerMemberName(member)).join(", ");
    }
    if (Array.isArray(value)) {
      return value
        .map(entry => {
          if (!entry || typeof entry !== "object") {
            return String(entry);
          }
          const lbl =
            entry.name
            || entry.title
            || entry.label
            || entry.kind
            || entry.type
            || entry.effect
            || entry.trigger
            || entry.id;
          return lbl ? titleCase(lbl) : "Entry";
        })
        .join(", ");
    }
    if (typeof value === "boolean") {
      return value ? "Yes" : "No";
    }
    if (typeof value === "object") {
      return Object.entries(value)
        .map(([key, entry]) => `${titleCase(key)}: ${formatValue(entry, `${path}.${key}`, context)}`)
        .join("; ");
    }
    return String(value);
  }

  function diffRows(before, after, context, path = "") {
    if (equal(before, after)) {
      return [];
    }
    if (path === "" && context.file === "egg-moves" && Array.isArray(before) && Array.isArray(after)) {
      const rows = [];
      const length = Math.max(before.length, after.length);
      for (let index = 0; index < length; index += 1) {
        if (!equal(before[index], after[index])) {
          rows.push({
            label: `Egg Move ${index + 1}`,
            before: formatValue(before[index], `${index}`, context),
            after: formatValue(after[index], `${index}`, context),
            beforeType: moveType(before[index]),
            afterType: moveType(after[index]),
          });
        }
      }
      return rows;
    }
    if (path === "" && context.file === "learnsets" && Array.isArray(before) && Array.isArray(after)) {
      const rows = [];
      const previous = new Map(before.map(entry => [entry[1], entry[0]]));
      const proposed = new Map(after.map(entry => [entry[1], entry[0]]));
      for (const move of new Set([...previous.keys(), ...proposed.keys()])) {
        const oldLevel = previous.get(move);
        const newLevel = proposed.get(move);
        if (oldLevel === newLevel) {
          continue;
        }
        rows.push({
          label: moveName(move),
          before: oldLevel === undefined ? "-" : `Lv. ${oldLevel}`,
          after: newLevel === undefined ? "-" : `Lv. ${newLevel}`,
        });
      }
      return rows;
    }
    if (path === "" && context.file === "tm-learnsets" && Array.isArray(before) && Array.isArray(after)) {
      const rows = [];
      for (const move of before.filter(value => !after.includes(value))) {
        rows.push({ label: "TM removal", before: moveName(move), after: "-" });
      }
      for (const move of after.filter(value => !before.includes(value))) {
        rows.push({ label: "TM addition", before: "-", after: moveName(move) });
      }
      return rows;
    }
    if (context.file === "species-abilities" && path === "innates" && Array.isArray(before) && Array.isArray(after)) {
      const rows = [];
      const length = Math.max(before.length, after.length);
      for (let index = 0; index < length; index += 1) {
        if (!equal(before[index], after[index])) {
          rows.push({
            label: `Innate ${index + 1}`,
            before: abilityName(before[index]),
            after: abilityName(after[index]),
          });
        }
      }
      return rows;
    }
    const STUDIO_FILES = new Set([
      "custom-abilities",
      "custom-items",
      "custom-moves",
      "custom-encounters",
      "custom-conditions",
      "biome-overrides",
      "mode-timeline-overrides",
      "custom-mons",
    ]);
    if (
      path === ""
      && STUDIO_FILES.has(context.file)
      && (before === null || before === undefined)
      && after
      && typeof after === "object"
      && !Array.isArray(after)
    ) {
      before = {};
    }
    if (
      before
      && after
      && typeof before === "object"
      && typeof after === "object"
      && !Array.isArray(before)
      && !Array.isArray(after)
    ) {
      const rows = [];
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        rows.push(...diffRows(before[key], after[key], context, path ? `${path}.${key}` : key));
      }
      return rows;
    }
    return [
      {
        label: fieldLabel(path, context),
        before: formatValue(before, path, context),
        after: formatValue(after, path, context),
      },
    ];
  }

  function trainerTeamHtml(team) {
    if (!Array.isArray(team) || team.length === 0) {
      return '<span class="sug-note">No team members.</span>';
    }
    return `<ol>${team
      .map(member => {
        const value = trainerMember(member);
        const moves = (value.moves || []).map(moveName).join(", ") || "Default moves";
        const held = (value.heldItems || [])
          .map(
            entry =>
              `@${bridge()?.heldItemLabel?.(entry.item) || titleCase(entry.item)}${entry.count > 1 ? ` ×${entry.count}` : ""}`,
          )
          .join(", ");
        return `<li><strong>${esc(trainerMemberName(member))}</strong> · ${esc(moves)}${held ? ` · ${esc(held)}` : ""}</li>`;
      })
      .join("")}</ol>`;
  }

  function trainerPreviewHtml(value) {
    if (!value || typeof value !== "object") {
      return '<div class="sug-note">Trainer removed.</div>';
    }
    const wave = value.endless
      ? `${value.minWave || 1}+`
      : `${value.minWave || 1}-${value.maxWave || value.minWave || 1}`;
    return `<div class="sug-preview"><div><h4>Identity</h4><div class="kv"><strong>${esc(value.name || "Unnamed trainer")}</strong></div><div class="kv"><b>Class:</b> ${esc(bridge()?.classLabel?.(value.trainerClass) || titleCase(value.trainerClass))}</div>${value.trainerSprite ? `<div class="kv"><b>Art:</b> ${esc(bridge()?.spriteLabel?.(value.trainerSprite) || titleCase(value.trainerSprite))}</div>` : ""}</div><div><h4>Spawn rules</h4><div class="kv"><b>Battle:</b> ${esc(titleCase(value.battleType || "single"))}</div><div class="kv"><b>Waves:</b> ${esc(wave)}</div><div class="kv"><b>Difficulty:</b> ${esc((value.difficulties || []).map(titleCase).join(", ") || "Any")}</div></div><div class="full"><h4>Team</h4>${trainerTeamHtml(value.team)}</div><div class="full"><h4>Dialogue and presentation</h4>${value.introDialogue ? `<div class="kv"><b>Intro:</b> ${esc(value.introDialogue)}</div>` : ""}${value.victoryDialogue ? `<div class="kv"><b>Defeated:</b> ${esc(value.victoryDialogue)}</div>` : ""}${value.defeatDialogue ? `<div class="kv"><b>Victory:</b> ${esc(value.defeatDialogue)}</div>` : ""}${value.battleBgm ? `<div class="kv"><b>Music:</b> ${esc(bridge()?.bgmLabel?.(value.battleBgm) || titleCase(value.battleBgm))}</div>` : ""}${value.trainerEffect ? `<div class="kv"><b>Effect:</b> ${esc(bridge()?.fxLabel?.(value.trainerEffect) || titleCase(value.trainerEffect))}</div>` : ""}</div></div>`;
  }

  const contextFor = (item, tab, key) =>
    contexts(item).find(context => context.tab === tab && context.key === key) || firstContext(item, tab);

  /** Field-rule problems of a suggestion's proposed value in one context, as diff-row label → message. */
  function validationFor(item, context) {
    const bad = new Map();
    if (context.key === "__config") {
      return bad;
    }
    const before = contextValue(item, context, "before");
    const after = contextValue(item, context, "after");
    const value =
      before === null || before === undefined ? after : approvedEntityValue(context.file, context.key, before, after);
    const issue = bridge()?.validateSuggestion?.(context.file, context.key, value);
    if (issue) {
      bad.set(fieldLabel(issue.field, context), issue.message);
    }
    return bad;
  }

  /** First rule problem across every context of a suggestion (blocks Approve), or "". */
  function blockingIssue(item) {
    for (const context of contexts(item)) {
      const first = [...validationFor(item, context).values()][0];
      if (first) {
        return first;
      }
    }
    return "";
  }

  function approveButtonHtml(item) {
    const issue = blockingIssue(item);
    return `<button type="button" class="bf-btn is-primary approve" data-sug-action="approve" data-sug-id="${esc(item.id)}"${issue ? ` data-sug-blocked="1" disabled data-tip-title="Can't approve as proposed" data-tip="${esc(issue)}. Edit the value in place, or dismiss."` : ""}>${ICON_CHECK}Approve &amp; stage</button>`;
  }

  /** Body of a suggestion for one context: diff chips, or a full preview for a brand-new trainer. */
  function suggestionBodyHtml(item, context) {
    const before = contextValue(item, context, "before");
    const after = contextValue(item, context, "after");
    if (context.file === "custom-trainers" && (!before || !after)) {
      return trainerPreviewHtml(after);
    }
    const rows = diffRows(before, after, context);
    return rows.length > 0
      ? diffChipsHtml(rows, validationFor(item, context))
      : '<div class="sug-note">No changed values in this context.</div>';
  }

  function suggestionItemHtml(item, tab, key) {
    const context = contextFor(item, tab, key);
    if (!context) {
      return "";
    }
    const before = contextValue(item, context, "before");
    const isNewTrainer = context.file === "custom-trainers" && (before === null || before === undefined);
    // Counter and Next walk the same list: every open suggestion on this tab.
    const sameTab = openItems().filter(entry => contexts(entry).some(entryContext => entryContext.tab === tab));
    const at = sameTab.findIndex(entry => entry.id === item.id) + 1;
    const position = sameTab.length > 1 && at > 0 ? `${at} of ${sameTab.length}` : "";
    const next = position
      ? `<button type="button" class="bf-btn is-sm sug-next" data-sug-next="${esc(item.id)}" data-tip="Suggestion ${(at % sameTab.length) + 1} of ${sameTab.length} on this page">Next ${ICON_ARROW}</button>`
      : "";
    const st = item.authorStats || {};
    const meta =
      [
        st.sessionsWon == null ? "" : `${Number(st.sessionsWon).toLocaleString()} wins`,
        st.achievementPoints == null ? "" : `${Number(st.achievementPoints).toLocaleString()} pts`,
      ]
        .filter(Boolean)
        .join(" · ") || `${Number(item.authorAppliedCount || 0)} of ${Number(item.authorSuggestionCount || 0)} applied`;
    // Same head / diff / quote / actions anatomy as the Pokédex Hub card (.hub-sug-card).
    return `<article class="sug-item" data-suggestion-item="${esc(item.id)}">
      <div class="sug-ctx-head">
        <span class="sug-ctx-badge">${uiIcon("nav-suggestions.webp", 20)}</span>
        <span class="sug-ctx-title"><span class="sug-ctx-title-pre">Community </span>suggestion</span>
        ${position ? `<span class="sug-ctx-pos" aria-label="Suggestion ${esc(position)}">${esc(position)}</span>` : ""}
        ${isNewTrainer ? '<span class="bf-badge is-gold">New trainer</span>' : ""}
        <span class="sug-ctx-author">${avatarHtml(item.author, "is-sm")}<span><strong>${esc(item.author || "Trainer")}</strong><small>${esc(meta)}</small></span></span>
        ${next}
        <button type="button" class="bf-btn is-sm is-icon is-ghost sug-ctx-close" data-sug-close aria-label="Close suggestion">${ICON_CROSS}</button>
      </div>
      ${suggestionBodyHtml(item, context)}
      <p class="sug-reason-line">${esc(item.reason || "No reasoning was provided.")}</p>
      <div class="sug-item-actions">
        ${approveButtonHtml(item)}
        <button type="button" class="bf-btn is-danger dismiss" data-sug-action="dismiss" data-sug-id="${esc(item.id)}">${ICON_CROSS}Dismiss</button>
        <button type="button" class="bf-btn sug-open-inbox" data-sug-inbox="${esc(item.id)}" data-tip="Review it beside every other open suggestion">Open in Inbox ${ICON_ARROW}</button>
      </div>
    </article>`;
  }

  function makeContextPanel(tab, key, relevant, options = {}) {
    const active = relevant.find(item => item.id === revealId) || relevant[0];
    const panel = document.createElement("section");
    panel.className = `sug-ctx${options.drawer ? " sug-review-drawer" : ""}`;
    panel.id = `suggestion-review-${active.id}`;
    panel.tabIndex = -1;
    panel.setAttribute("aria-label", `Community suggestion for ${options.title || TAB_LABELS[tab] || "this field"}`);
    panel.innerHTML = suggestionItemHtml(active, tab, key);
    if (error && reviewErrorId === active.id) {
      panel.insertAdjacentHTML("beforeend", reviewErrorHtml());
    }
    bindReviewActions(panel, tab, key);
    return panel;
  }

  function bindReviewActions(container, tab, key) {
    container.querySelectorAll("[data-sug-id]").forEach(button => {
      button.disabled = pendingReviews.has(button.dataset.sugId) || button.dataset.sugBlocked === "1";
    });
    container.querySelectorAll("[data-sug-action]").forEach(button =>
      button.addEventListener("click", event => {
        event.stopPropagation();
        void reviewById(button.dataset.sugId, button.dataset.sugAction);
      }),
    );
    container.querySelectorAll("[data-sug-next]").forEach(button =>
      button.addEventListener("click", event => {
        event.stopPropagation();
        navigateNext(button.dataset.sugNext, tab, key);
      }),
    );
    container.querySelectorAll("[data-sug-inbox]").forEach(button =>
      button.addEventListener("click", event => {
        event.stopPropagation();
        selectedId = button.dataset.sugInbox;
        revealId = "";
        bridge()?.navigate?.({ tab: "suggestions" });
      }),
    );
    container.querySelectorAll("[data-sug-close]").forEach(button =>
      button.addEventListener("click", event => {
        event.stopPropagation();
        revealId = "";
        const panel = button.closest(".sug-ctx");
        if (panel) {
          closeContextPanel(panel);
        } else {
          bridge()?.render?.();
        }
      }),
    );
  }

  /**
   * FLIP: whatever follows `anchor` in the layout (its later siblings, and theirs up the tree) glides from where it
   * was instead of jumping when `mutate` reflows the page. Transform only; instant under reduced motion.
   */
  function sugFlip(anchor, mutate) {
    if (!sugMotionOk() || !anchor?.isConnected || typeof Element.prototype.animate !== "function") {
      mutate();
      return Promise.resolve();
    }
    const movers = [];
    for (let node = anchor; node && node !== document.body && node.id !== "content"; node = node.parentElement) {
      for (let sibling = node.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
        movers.push(sibling);
      }
    }
    const before = movers.map(element => element.getBoundingClientRect());
    mutate();
    const view = window.innerHeight;
    const animations = [];
    movers.forEach((element, index) => {
      const was = before[index];
      const now = element.getBoundingClientRect();
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      const near = Math.min(was.top, now.top) < view && Math.max(was.bottom, now.bottom) > 0;
      if (!element.isConnected || now.width === 0 || !near || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) {
        return;
      }
      animations.push(
        element
          .animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }], {
            duration: 360,
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            composite: "add",
          })
          .finished.catch(() => {}),
      );
    });
    return Promise.all(animations);
  }

  /** Take an inline review card off the page: it slides back up, then the layout below closes the gap (FLIP). */
  function removeContextPanel(panel) {
    return sugFlip(panel, () => {
      panel.remove();
      document.querySelectorAll(".sug-open").forEach(element => element.classList.remove("sug-open"));
      document.querySelectorAll(".sug-review-open").forEach(element => element.classList.remove("sug-review-open"));
      document.querySelectorAll(".sug-land").forEach(element => element.classList.remove("sug-land"));
    });
  }

  function closeContextPanel(panel) {
    if (!sugMotionOk()) {
      void removeContextPanel(panel);
      return;
    }
    panel.classList.add("is-closing");
    panel.inert = true;
    let gone = false;
    const finish = () => {
      if (!gone) {
        gone = true;
        void removeContextPanel(panel);
      }
    };
    panel.addEventListener("animationend", event => event.target === panel && finish());
    setTimeout(finish, 400);
  }

  function decorateCards(root, tab, selector, keyFromElement, insertTarget) {
    for (const element of root.querySelectorAll(selector)) {
      const key = keyFromElement(element);
      const relevant = itemsFor(tab, key);
      if (relevant.length === 0) {
        continue;
      }
      const name = element.querySelector(".name, .ctr-card-head, .nm") || element;
      name.appendChild(entityBadge(tab, key, relevant));
      element.addEventListener("click", event => {
        if (event.target.closest("input, select, textarea, button, [role=button]")) {
          return;
        }
        navigateTo(relevant[0].id, tab, key);
      });
      if (revealId && relevant.some(item => item.id === revealId)) {
        const target = insertTarget === undefined ? element : insertTarget(element);
        element.classList.add("sug-open");
        if (tab === "items") {
          element.after(makeContextPanel(tab, key, relevant));
        } else {
          target?.appendChild(makeContextPanel(tab, key, relevant));
        }
      }
    }
  }

  function decoratePokedex(root, tab) {
    decorateCards(
      root,
      tab,
      "[data-pdpick]",
      element => element.dataset.pdpick,
      () => null,
    );
    const selectedElement = root.querySelector("[data-pdpick].sel");
    const selected = selectedElement?.dataset.pdpick;
    const relevant = selected ? itemsFor(tab, selected) : [];
    if (relevant.length === 0) {
      return;
    }
    if (!revealId || !relevant.some(item => item.id === revealId)) {
      revealId = relevant[0].id;
    }
    const layout = root.querySelector(".pd");
    if (layout) {
      layout.classList.add("sug-review-open");
      layout.appendChild(makeContextPanel(tab, selected, relevant, { drawer: true, title: TAB_LABELS[tab] }));
    }
    requestAnimationFrame(() =>
      selectedElement.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" }),
    );
  }

  function decorateGame(root) {
    for (const item of openItems()) {
      for (const context of contexts(item).filter(entry => entry.tab === "game")) {
        const input = root.querySelector(`[data-balkey="${CSS.escape(context.key)}"]`);
        const row = input?.closest(".knob-row2");
        if (!row) {
          continue;
        }
        const relevant = itemsFor("game", context.key);
        if (!row.querySelector(".sug-ent")) {
          const badge = entityBadge("game", context.key, relevant);
          badge.classList.add("bf-badge", "is-gold");
          (row.querySelector(".bk-name") || row.querySelector(".klabel"))?.appendChild(badge);
        }
        if (revealId && relevant.some(entry => entry.id === revealId) && !row.querySelector(".sug-ctx")) {
          row.appendChild(makeContextPanel("game", context.key, relevant));
        }
      }
    }
  }

  function decorateCustomTrainers(root) {
    decorateCards(
      root,
      "customtrainers",
      "[data-ctropen]",
      element => element.dataset.ctropen,
      () => root.querySelector(".ctr-layout-main"),
    );
    const config = itemsFor("customtrainers", "__config");
    const density = root.querySelector(".ctr-density");
    if (config.length > 0 && density) {
      density.querySelector("legend")?.appendChild(entityBadge("customtrainers", "__config", config));
      if (revealId && config.some(item => item.id === revealId)) {
        density.appendChild(makeContextPanel("customtrainers", "__config", config));
      }
    }
    const newItems = openItems().filter(item =>
      contexts(item).some(
        context =>
          context.file === "custom-trainers"
          && (contextValue(item, context, "before") === null || contextValue(item, context, "before") === undefined),
      ),
    );
    if (newItems.length > 0) {
      // The proposal count lives in the roster header; the revealed proposal replaces the config area.
      const main = root.querySelector(".ctr-layout-main") || root.querySelector(".ctr-stage") || root;
      const railHead = root.querySelector(".ctr-rail-h");
      const strip = document.createElement("div");
      strip.className = "sug-strip";
      const label = document.createElement("span");
      label.className = "sug-new-proposals";
      label.textContent = `${newItems.length} proposed boss${newItems.length === 1 ? "" : "es"}`;
      const first = firstContext(newItems[0], "customtrainers");
      label.appendChild(entityBadge("customtrainers", first.key, newItems));
      strip.appendChild(label);
      (railHead || main).append(strip);
      const revealed = newItems.find(item => item.id === revealId);
      if (revealed) {
        const context = firstContext(revealed, "customtrainers");
        main.prepend(makeContextPanel("customtrainers", context.key, [revealed]));
      }
    }
    // An edit proposal sits directly under the form section holding the field it changes.
    const panel = revealId ? root.querySelector(`.ctr-layout-main > #suggestion-review-${CSS.escape(revealId)}`) : null;
    const item = panel && items.find(entry => entry.id === revealId);
    const field = item ? landingTargets(item, "customtrainers", root)[0] : null;
    const section = field?.closest(".ctr-sec, fieldset, section");
    if (section && section !== panel && root.querySelector(".ctr-layout-main")?.contains(section)) {
      section.after(panel);
    }
  }

  function decorate(tab, root) {
    if (document.body.classList.contains("community-mode")) {
      return;
    }
    if (!loaded) {
      void load();
      return;
    }
    syncNavBadges();
    if (tab === "eggmoves" || tab === "species" || tab === "items") {
      decorateCards(root, tab, "[data-card]", element => element.dataset.card);
    } else if (["learnsets", "tms", "abilities"].includes(tab)) {
      decoratePokedex(root, tab);
    } else if (tab === "game") {
      decorateGame(root);
    } else if (tab === "customtrainers") {
      decorateCustomTrainers(root);
    }
    if (landPending) {
      landPending = false;
      // Land once layout transitions (e.g. the rail folding to compact) settle; scrolling mid-transition misses the field.
      requestAnimationFrame(() => {
        const moving = (document.getAnimations?.() || []).filter(
          animation => animation instanceof CSSTransition && animation.playState === "running",
        );
        void Promise.all(moving.map(animation => animation.finished.catch(() => {}))).then(() => land(tab, root));
      });
    }
  }

  // ---- Landing: put the reviewer on the exact field a suggestion changes ----
  const HUB_TABS = new Set(["eggmoves", "species", "learnsets", "tms", "abilities"]);
  const TRAINER_FIELD_IDS = {
    name: "ctr-name",
    id: "ctr-id",
    trainerClass: "ctr-class",
    trainerSprite: "ctr-sprite",
    battleBgm: "ctr-bgm",
    introDialogue: "ctr-intro",
    victoryDialogue: "ctr-victory",
    defeatDialogue: "ctr-defeat",
    trainerEffect: "ctr-effect",
    minWave: "ctr-minwave",
    maxWave: "ctr-maxwave",
    endless: "ctr-endless",
    weight: "ctr-weight",
    battleType: "ctr-battletype",
    challenge: "ctr-challenge",
    windowSize: "ctr-density-window",
    windowChancePct: "ctr-density-chance",
  };
  const ITEM_FIELD_CLASSES = { tier: "it-tier", weight: "it-weight", maxStack: "it-stack" };

  /** Top-level keys (objects) or indices (arrays) whose values differ. */
  function changedKeys(before, after) {
    if (Array.isArray(before) || Array.isArray(after)) {
      const a = Array.isArray(before) ? before : [];
      const b = Array.isArray(after) ? after : [];
      return [...new Array(Math.max(a.length, b.length)).keys()].filter(index => !equal(a[index], b[index]));
    }
    if (before && after && typeof before === "object" && typeof after === "object") {
      return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
        key => !equal(before[key], after[key]),
      );
    }
    return equal(before, after) ? [] : [""];
  }

  /** DOM elements for the exact fields `item` changes on the rendered `tab`. */
  function landingTargets(item, tab, root) {
    const context = tab === "pokedex" ? contexts(item).find(entry => HUB_TABS.has(entry.tab)) : firstContext(item, tab);
    if (!context) {
      return [];
    }
    const before = contextValue(item, context, "before");
    const after = contextValue(item, context, "after");
    const key = CSS.escape(context.key);
    const pick = selector => [...root.querySelectorAll(selector)];
    const found = [];
    if (context.file === "egg-moves") {
      for (const index of changedKeys(before, after)) {
        found.push(
          ...pick(`input.slot[data-slot="${index}"][data-const="${key}"]`).map(
            el => el.closest(".hub-move-tile") || el,
          ),
        );
      }
    } else if (context.file === "species-tuning") {
      for (const field of changedKeys(before, after)) {
        if (field === "cost") {
          found.push(
            ...pick(`input.sp-cost[data-const="${key}"]`).map(el => el.closest(".hub-cost-medallion-wrap") || el),
          );
        } else if (field === "eggTier") {
          found.push(
            ...pick("[data-hub-egg-tier]")
              .slice(0, 1)
              .map(el => el.parentElement),
          );
        } else if (field === "name") {
          found.push(...pick(`input.hub-name-input[data-hub-name="${key}"]`));
        }
      }
    } else if (context.file === "species-abilities") {
      for (const field of changedKeys(before, after)) {
        const slots =
          field === "innates"
            ? changedKeys(before?.innates, after?.innates).map(index => `innate${index}`)
            : [String(field)];
        for (const slot of slots) {
          found.push(
            ...pick(`input.abil-input[data-slot="${CSS.escape(slot)}"]`).map(el => el.closest(".abil-slot") || el),
          );
        }
      }
    } else if (context.file === "learnsets" || context.file === "tm-learnsets") {
      const learn = context.file === "learnsets";
      const ids = entries => new Map((entries || []).map(entry => (learn ? [entry[1], entry[0]] : [entry, true])));
      const was = ids(before);
      const now = ids(after);
      const current = bridge()?.currentValue?.(context.file, context.key) || [];
      for (const move of new Set([...was.keys(), ...now.keys()])) {
        if (was.get(move) === now.get(move)) {
          continue;
        }
        if (learn) {
          const index = current.findIndex(entry => entry[1] === move);
          found.push(...pick(`.ls-row[data-idx="${index}"], .hub-ls-row[data-idx="${index}"]`).slice(0, 1));
        } else {
          const rows = pick(`[data-moveid="${move}"]`);
          found.push(...rows.filter(el => !el.classList.contains("pal-move")).slice(0, 1));
          if (found.length === 0) {
            found.push(...rows.slice(0, 1));
          }
        }
      }
    } else if (context.file === "item-tuning") {
      for (const field of changedKeys(before, after)) {
        if (ITEM_FIELD_CLASSES[field]) {
          found.push(...pick(`.${ITEM_FIELD_CLASSES[field]}[data-key="${key}"]`));
        }
      }
    } else if (context.file === "balance-tuning") {
      found.push(...pick(`[data-balkey="${key}"]`).slice(0, 1));
    } else if ((context.file === "custom-trainers" || context.file === "custom-trainers-config") && before && after) {
      for (const field of changedKeys(before, after)) {
        const el = TRAINER_FIELD_IDS[field] && root.querySelector(`#${TRAINER_FIELD_IDS[field]}`);
        if (el) {
          found.push(el);
        }
      }
    }
    return [...new Set(found.filter(Boolean))];
  }

  function scrollParent(element) {
    for (let node = element?.parentElement; node && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) {
        return node;
      }
    }
    return document.scrollingElement;
  }

  /** Scroll so `elements` (review card + exact fields) share the viewport of their scroller. */
  function bringIntoView(elements) {
    const list = elements.filter(Boolean);
    if (list.length === 0) {
      return;
    }
    const scroller = scrollParent(list[0]);
    const box =
      scroller === document.scrollingElement ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
    const rects = list.map(element => element.getBoundingClientRect());
    const top = Math.min(...rects.map(rect => rect.top));
    const bottom = Math.max(...rects.map(rect => rect.bottom));
    const room = box.bottom - box.top - 32;
    const delta = bottom - top <= room ? (top + bottom) / 2 - (box.top + box.bottom) / 2 : top - box.top - 16;
    scroller.scrollTop += delta;
  }

  function land(tab, root) {
    const item = items.find(entry => entry.id === revealId);
    if (!item) {
      return;
    }
    const panel = document.querySelector(`#suggestion-review-${CSS.escape(revealId)}`);
    // The Hub's own suggestion card lights its field itself; elsewhere ring the changed controls.
    const hubCard = tab === "pokedex" && root.querySelector(".hub-sug-card");
    const targets = hubCard ? [] : landingTargets(item, tab, root);
    document.querySelectorAll(".sug-land").forEach(element => element.classList.remove("sug-land"));
    targets.forEach(element => element.classList.add("sug-land"));
    for (const target of targets) {
      const own = scrollParent(target);
      if (panel && own !== scrollParent(panel)) {
        bringIntoView([target]);
      }
    }
    const activeRow = tab === "pokedex" ? root.querySelector(".hub-mon-row.active") : null;
    if (activeRow) {
      bringIntoView([activeRow]);
    }
    bringIntoView([panel, ...targets.filter(target => !panel || scrollParent(target) === scrollParent(panel))]);
    panel?.focus({ preventScroll: true });
  }

  function navigateTo(id, preferredTab = "", preferredKey = "") {
    const item = items.find(entry => entry.id === id);
    if (!item) {
      return;
    }
    const context =
      contexts(item).find(entry => entry.tab === preferredTab && (!preferredKey || entry.key === preferredKey))
      || firstContext(item, preferredTab);
    if (!context) {
      return;
    }
    revealId = id;
    selectedId = id;
    landPending = true;
    bridge()?.navigate?.(context);
  }

  /** Next walks the card's "n of m" list (every open suggestion on the tab), wrapping, on the field it changes. */
  function navigateNext(id, tab, key) {
    const sameTab = openItems().filter(item => contexts(item).some(context => context.tab === tab));
    const index = sameTab.findIndex(item => item.id === id);
    const next = sameTab[index + 1] || sameTab[0];
    if (next && next.id !== id) {
      navigateTo(next.id, tab, itemsFor(tab, key).some(item => item.id === next.id) ? key : "");
    }
  }

  function stage(item) {
    if (!staged.some(entry => entry.id === item.id)) {
      staged.push(clone(item));
      persistStaged();
    }
  }

  function patchChangedLeaves(current, before, after) {
    if (equal(before, after)) {
      return clone(current);
    }
    if (
      before
      && after
      && current
      && typeof before === "object"
      && !Array.isArray(before)
      && typeof after === "object"
      && !Array.isArray(after)
      && typeof current === "object"
      && !Array.isArray(current)
    ) {
      const result = clone(current);
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (!equal(before[key], after[key])) {
          result[key] = patchChangedLeaves(current[key], before[key], after[key]);
        }
      }
      return result;
    }
    return clone(after);
  }

  function approvedEntityValue(file, key, before, after) {
    // An explicit null delta means delete this entity — never resurrect current even if before was null.
    if (after === null) {
      return null;
    }
    const current = bridge()?.currentValue?.(file, key);
    if (file === "egg-moves" && Array.isArray(before) && Array.isArray(after)) {
      const result = Array.isArray(current) ? [...current] : [...before];
      for (let index = 0; index < Math.max(before.length, after.length); index += 1) {
        if (!equal(before[index], after[index])) {
          result[index] = clone(after[index]);
        }
      }
      return result;
    }
    if (file === "learnsets" && Array.isArray(before) && Array.isArray(after)) {
      const result = Array.isArray(current) ? clone(current) : clone(before);
      const beforeByMove = new Map(before.map(entry => [entry[1], entry[0]]));
      const afterByMove = new Map(after.map(entry => [entry[1], entry[0]]));
      for (const move of new Set([...beforeByMove.keys(), ...afterByMove.keys()])) {
        if (beforeByMove.get(move) === afterByMove.get(move)) {
          continue;
        }
        const index = result.findIndex(entry => entry[1] === move);
        if (!afterByMove.has(move)) {
          if (index >= 0) {
            result.splice(index, 1);
          }
        } else if (index >= 0) {
          result[index][0] = afterByMove.get(move);
        } else {
          result.push([afterByMove.get(move), move]);
        }
      }
      return result;
    }
    if (file === "tm-learnsets" && Array.isArray(before) && Array.isArray(after)) {
      const result = new Set(Array.isArray(current) ? current : before);
      before.filter(move => !after.includes(move)).forEach(move => result.delete(move));
      after.filter(move => !before.includes(move)).forEach(move => result.add(move));
      return [...result];
    }
    return patchChangedLeaves(current ?? before, before, after);
  }

  function approvedChanges(item) {
    const result = {};
    for (const context of contexts(item)) {
      const before = contextValue(item, context, "before");
      const after = contextValue(item, context, "after");
      if (context.key === "__config") {
        result[context.file] = patchChangedLeaves(bridge()?.currentValue?.(context.file), before, after);
      } else {
        result[context.file] ||= {};
        result[context.file][context.key] = approvedEntityValue(context.file, context.key, before, after);
      }
    }
    return result;
  }

  function sugMotionOk() {
    return typeof window.matchMedia === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  /**
   * Approve/dismiss feedback: the reviewed row and its cards play a short exit before the view redraws. An inline
   * card with nothing queued behind it then leaves the page and the layout below glides up before the redraw.
   */
  function reviewFeedback(id, outcome) {
    if (!sugMotionOk()) {
      return Promise.resolve();
    }
    const selector = `.sug-rowitem[data-suggestion="${CSS.escape(id)}"], #suggestion-review-${CSS.escape(id)}`;
    const targets = [...document.querySelectorAll(selector)];
    const inspector =
      aggregateRoot?.isConnected && aggregateRoot.dataset.sugShown === id && aggregateRoot.querySelector(".sug-insp");
    if (inspector) {
      targets.push(inspector);
    }
    targets.forEach(element => element.classList.add(`is-${outcome}`));
    const panel = targets.find(element => element.matches(".sug-ctx:not(.hub-sug-card)"));
    const exit = targets.length > 0 ? new Promise(resolve => setTimeout(resolve, 380)) : Promise.resolve();
    return exit.then(() => (panel?.isConnected && !revealId ? removeContextPanel(panel) : undefined));
  }

  /**
   * Reverses an approval's staged edit: every entity it touched gets its pre-approval value back (an entity that
   * did not exist is removed again). One applyChanges call, so no render ever sees a half-restored entity.
   */
  function approvalRestorer(item) {
    const restore = {};
    for (const context of contexts(item)) {
      if (context.key === "__config") {
        restore[context.file] = bridge()?.currentValue?.(context.file);
      } else {
        restore[context.file] ||= {};
        restore[context.file][context.key] = bridge()?.currentValue?.(context.file, context.key);
      }
    }
    return () => bridge()?.applyChanges?.(restore);
  }

  async function reviewById(id, action) {
    const item = items.find(entry => entry.id === id);
    if (!item || pendingReviews.has(id)) {
      return;
    }
    error = "";
    reviewErrorId = "";
    pendingReviews.add(id);
    document.querySelectorAll("[data-sug-id]").forEach(button => {
      if (button.dataset.sugId === id) {
        button.disabled = true;
      }
    });
    try {
      const context = firstContext(item);
      const remaining = context ? itemsFor(context.tab, context.key).filter(entry => entry.id !== id) : [];
      const changes = action === "approve" ? approvedChanges(item) : null;
      const restoreEdit = action === "approve" && demo ? approvalRestorer(item) : null;
      await staffRequest("/community/editor-suggestions/staff/review", { id, action });
      if (action === "approve") {
        stage({ ...item, status: "approved", changes });
        applySuggestionChanges(item, changes);
        appliedStaged.add(item.id);
      }
      const nextStatus = action === "approve" ? "approved" : "dismissed";
      item.status = nextStatus;
      if (demo) {
        persistDemoReview(item, nextStatus);
      }
      revealId = remaining[0]?.id || "";
      const { entity, field } = titleParts(item, context);
      const what = field ? `${entity} · ${field}` : entity;
      const redraw = () => {
        syncNavBadges();
        bridge()?.activeTab?.() === "suggestions" ? drawAggregate() : bridge()?.render?.();
      };
      // Demo reviews live on this device, so either decision can be taken back from its toast.
      const reopen = demo
        ? () => {
            if (restoreEdit) {
              restoreEdit();
              staged = staged.filter(entry => entry.id !== item.id);
              persistStaged();
              appliedStaged.delete(item.id);
            }
            item.status = "open";
            persistDemoReview(item, "open");
            redraw();
          }
        : undefined;
      bridge()?.notify?.(
        action === "approve" ? `Approved ${what} — staged as an unsaved edit; Save commits it.` : `Dismissed ${what}.`,
        reopen,
      );
      await reviewFeedback(id, nextStatus);
    } catch (cause) {
      error =
        cause.name === "TimeoutError"
          ? "Review timed out. Refresh suggestions to check its status before retrying."
          : cause.message || "Could not review the suggestion. Please retry.";
      reviewErrorId = id;
    } finally {
      pendingReviews.delete(id);
      syncNavBadges();
      bridge()?.activeTab?.() === "suggestions" ? drawAggregate() : bridge()?.render?.();
    }
  }

  function reviewErrorHtml() {
    return error ? `<div class="sug-review-error" role="alert">${esc(error)}</div>` : "";
  }

  function summaryFor(item, context) {
    if (!context) {
      return item.entityLabel;
    }
    const before = contextValue(item, context, "before");
    const after = contextValue(item, context, "after");
    if (context.file === "custom-trainers" && (before === null || before === undefined)) {
      return "New custom trainer";
    }
    const labels = diffRows(before, after, context).map(row =>
      context.file === "tm-learnsets" ? `${row.label}: ${row.after === "-" ? row.before : row.after}` : row.label,
    );
    if (labels.length === 0) {
      return item.entityLabel;
    }
    return labels.length > 2 ? `${labels.slice(0, 2).join(", ")} & ${labels.length - 2} more` : labels.join(", ");
  }

  /** "Zygarde" + "Egg Move 2"; the field part is dropped when it only repeats the entity. */
  function titleParts(item, context) {
    const entity = item.entityLabel || titleCase(item.entityKey) || "Suggestion";
    const field = summaryFor(item, context);
    return { entity, field: field && field !== entity ? field : "" };
  }

  /** Where a suggestion opens: species sections all land in the Pokédex Hub. */
  const HUB_SECTION_NAMES = {
    eggmoves: "Egg moves",
    species: "Starter & egg pool",
    learnsets: "Level-up learnset",
    tms: "TM pool",
    abilities: "Abilities",
  };
  const gotoLabel = tab =>
    HUB_SECTION_NAMES[tab]
      ? "Pokédex"
      : { game: "Balance Knobs", items: "Items", customtrainers: "Custom Trainers" }[tab]
        || TAB_LABELS[tab]
        || "Editor";
  /** Precise target for the goto tooltip: "Zygarde › Egg moves › Egg Move 2". */
  function gotoTip(item, context) {
    const { entity, field } = titleParts(item, context);
    return [entity, HUB_SECTION_NAMES[context.tab], field].filter(Boolean).join(" › ");
  }
  function gotoButtonHtml(item, context, cls) {
    return `<button type="button" class="bf-btn ${cls}" data-sug-goto="${esc(item.id)}" data-sug-tab="${esc(context.tab)}" data-tip="${esc(gotoTip(item, context))}"><span>Open in ${esc(gotoLabel(context.tab))}</span>${ICON_ARROW}</button>`;
  }

  function rowHtml(item, context, focusable) {
    const { entity, field } = titleParts(item, context);
    const active = selectedId === item.id;
    return `<div class="sug-rowitem${active ? " active" : ""}" data-suggestion="${esc(item.id)}" role="option" aria-selected="${active}" tabindex="${focusable ? 0 : -1}">
      <span class="sug-radio" aria-hidden="true"></span>
      ${artHtml(item, context, 32)}
      <span class="sug-main"><strong class="sug-entity">${esc(entity)}</strong>${field ? `<span class="sug-field">${esc(field)}</span>` : ""}</span>
      ${statusBadge(item.status)}
      <span class="sug-by">${avatarHtml(item.author, "is-sm")}<span class="sug-by-name">${esc(item.author || "Trainer")}</span></span>
      ${context ? gotoButtonHtml(item, context, "is-sm sug-goto") : '<span class="sug-goto-none"></span>'}
    </div>`;
  }

  function renderAggregateRows(list) {
    // Group by destination: every species-section suggestion for one Pokémon opens the same Hub page.
    const groups = new Map();
    for (const item of list) {
      const context = firstContext(item);
      const tab = context?.tab || "other";
      const hub = Boolean(HUB_SECTION_NAMES[tab]);
      const id = hub ? `pokedex:${item.entityKey}` : tab;
      if (!groups.has(id)) {
        groups.set(id, {
          label: hub
            ? `Pokédex · ${item.entityLabel || titleCase(item.entityKey)}`
            : gotoLabel(tab) === "Editor"
              ? "Other"
              : gotoLabel(tab),
          icon: hub ? "nav-pokedex.webp" : GROUP_ICONS[tab] || "nav-suggestions.webp",
          entries: [],
        });
      }
      groups.get(id).entries.push({ item, context });
    }
    if (list.length === 0) {
      if (loading) {
        return `<div class="sug-loading" aria-busy="true">${'<div class="bf-skel sug-skel-row"></div>'.repeat(5)}</div>`;
      }
      const filtered = query.trim() || status !== "open";
      const heading = error
        ? "Could not load suggestions"
        : query.trim()
          ? "No suggestions match this search"
          : filtered
            ? `No ${status === "all" ? "" : `${String(STATUS_LABELS[status] || "").toLowerCase()} `}suggestions yet`
            : "Inbox clear";
      const detail =
        error
        || (query.trim()
          ? `Nothing matches “${query.trim()}” in ${status === "all" ? "any" : String(STATUS_LABELS[status]).toLowerCase()} suggestions.`
          : filtered
            ? STATUS_EMPTY_DETAILS[status] || "Community suggestions appear here as players submit them."
            : "Every community suggestion has been reviewed.");
      return `<div class="bf-empty sug-empty">${uiIcon("nav-suggestions.webp", 40)}<strong>${esc(heading)}</strong><span>${esc(detail)}</span></div>`;
    }
    const focusId = list.some(item => item.id === selectedId) ? selectedId : list[0].id;
    return [...groups.entries()]
      .map(([tab, { label, icon, entries }]) => {
        const open = !collapsedGroups.has(tab);
        return `<section class="sug-group${open ? "" : " is-collapsed"}" data-sug-group="${esc(tab)}">
          <button type="button" class="sug-group-head" data-sug-toggle="${esc(tab)}" aria-expanded="${open}">${ICON_CHEVRON}${uiIcon(icon, 20)}<span class="sug-group-name">${esc(label)}</span><span class="bf-count sug-groupheadbadge">${entries.length}</span></button>
          <div class="sug-group-body" role="listbox" aria-label="${esc(label)} suggestions"${open ? "" : " hidden"}>${entries.map(({ item, context }) => rowHtml(item, context, item.id === focusId)).join("")}</div>
        </section>`;
      })
      .join("");
  }

  function stat(label, value) {
    return `<div class="sug-stat"><b>${Number(value || 0).toLocaleString()}</b><small>${esc(label)}</small></div>`;
  }

  function renderInspector(item) {
    if (!item) {
      return `<div class="bf-empty sug-insp-empty">${uiIcon("nav-suggestions.webp", 40)}<strong>No suggestion selected</strong><span>Pick a row to see the proposed change, the reasoning and its author.</span></div>`;
    }
    const stats = item.authorStats || {};
    const context = firstContext(item);
    const { entity, field } = titleParts(item, context);
    const isIgnored = ignored.has(item.author);
    const applied = Number(item.authorAppliedCount || 0);
    const total = Number(item.authorSuggestionCount || 0);
    const when = timeAgo(item.createdAt);
    const all = contexts(item);
    const bodies = all
      .map(
        entry =>
          `${all.length > 1 ? `<div class="sug-insp-ctx">${esc(HUB_SECTION_NAMES[entry.tab] || gotoLabel(entry.tab))}</div>` : ""}${suggestionBodyHtml(item, entry)}`,
      )
      .join("");
    const reviewActions =
      item.status === "open"
        ? `<div class="sug-item-actions sug-insp-actions">${approveButtonHtml(item)}<button type="button" class="bf-btn is-danger dismiss" data-sug-action="dismiss" data-sug-id="${esc(item.id)}">${ICON_CROSS}Dismiss</button></div>`
        : "";
    const goto = context ? gotoButtonHtml(item, context, "sug-insp-goto") : "";
    const statusNote = "Aggregate game stats are visible only to authenticated editor staff.";
    const isProposal = context?.file === "custom-trainers" && (contextValue(item, context, "before") ?? null) === null;
    const where = context
      ? HUB_SECTION_NAMES[context.tab]
        ? `Pokédex · ${HUB_SECTION_NAMES[context.tab]}`
        : gotoLabel(context.tab)
      : "";
    return `<div class="sug-insp">
      <div class="sug-insp-head">${artHtml(item, context, 48)}<div class="sug-insp-titles">${where ? `<span class="bf-kicker">${esc(where)}</span>` : ""}<h3 class="sug-insp-title">${esc(entity)}${field ? `<span class="sug-insp-field">${esc(field)}</span>` : ""}</h3></div><div class="sug-insp-side">${statusBadge(item.status)}${when ? `<span class="sug-insp-time">${esc(when)}</span>` : ""}</div></div>
      <section class="sug-insp-sec"><h4 class="sug-insp-label">${isProposal ? "Proposal" : 'Before <span aria-hidden="true">→</span> After'}</h4>${bodies}</section>
      <section class="sug-insp-sec"><h4 class="sug-insp-label">Reasoning</h4><blockquote class="bf-plaque sug-quote">${esc(item.reason || "No reasoning was provided.")}</blockquote></section>
      ${reviewActions}
      ${goto}
      <section class="sug-author-card">
        <div class="sug-author-head">${avatarHtml(item.author, "is-lg")}<div class="sug-author-id"><strong>${esc(item.author || "Trainer")}</strong><small>${applied} applied of ${total} suggestion${total === 1 ? "" : "s"}</small></div><span class="sug-author-info" tabindex="0" role="img" data-tip="${statusNote}" aria-label="${statusNote}">${ICON_INFO}</span></div>
        <div class="sug-meter" role="img" aria-label="${applied} of ${total} applied"><span style="width:${total ? Math.round((applied / total) * 100) : 0}%"></span></div>
        <div class="sug-stats">${stat("Achievement pts", stats.achievementPoints)}${stat("Runs won", stats.sessionsWon)}${stat("Ribbons", stats.ribbons)}${stat("Shiny species", stats.shinySpecies)}${stat("Max damage", stats.highestDamage)}${stat("Unique relics", stats.uniqueRelics)}</div>
      </section>
      <button type="button" class="bf-btn sug-ignore" data-ignore="${esc(item.author)}">${isIgnored ? `Show ${esc(item.author)} again` : `Ignore ${esc(item.author)} on this device`}</button>
    </div>`;
  }

  function statusCount(value) {
    return items.filter(
      item => (value === "all" || item.status === value) && (showIgnored || !ignored.has(item.author)),
    ).length;
  }

  function toolbarHtml() {
    const statuses = ["open", "approved", "dismissed", "applied", "all"];
    const label = value => (value === "all" ? "All" : STATUS_LABELS[value]);
    const tabs = statuses
      .map(
        value =>
          `<button type="button" class="sug-tab" role="tab" aria-selected="${status === value}" tabindex="${status === value ? 0 : -1}" data-sug-status="${value}">${label(value)}<span class="sug-tab-n">${statusCount(value)}</span></button>`,
      )
      .join("");
    const ignoredCount = items.filter(item => ignored.has(item.author)).length;
    const canShowIgnored = ignored.size > 0;
    return `<div class="sug-toolbarline">
      <div id="sug-status" class="sug-tabs" role="tablist" aria-label="Suggestion status">${tabs}</div>
      <div class="sug-filterrow">
        <label class="sug-search">${ICON_SEARCH}<input id="sug-search" class="bf-input" type="search" placeholder="Filter by Pokémon, field, tab, or author" value="${esc(query)}" aria-label="Filter suggestions"></label>
        <label class="sug-check${canShowIgnored ? "" : " is-disabled"}"${canShowIgnored ? "" : ' data-tip="No authors are ignored on this device."'}><input id="sug-ignored" type="checkbox"${showIgnored ? " checked" : ""}${canShowIgnored ? "" : " disabled"}><span>Show ignored${ignoredCount ? ` <span class="sug-tab-n">${ignoredCount}</span>` : ""}</span></label>
        <button type="button" id="sug-refresh" class="bf-btn${loading ? " is-busy" : ""}"${loading ? " disabled" : ""}>${ICON_REFRESH}${loading ? "Refreshing" : "Refresh"}</button>
      </div>
    </div>`;
  }

  function drawAggregate() {
    if (!aggregateRoot || bridge()?.activeTab?.() !== "suggestions") {
      return;
    }
    const list = visibleItems();
    const selected = list.find(item => item.id === selectedId) || list[0] || null;
    const selectionChanged = (selected?.id || "") !== aggregateRoot.dataset.sugShown;
    if (selected && selected.id !== selectedId) {
      selectedId = selected.id;
    }
    const listScroll = aggregateRoot.querySelector(".sug-index")?.scrollTop || 0;
    const inspectorScroll = aggregateRoot.querySelector(".sug-inspector")?.scrollTop || 0;
    const rowFocused = document.activeElement?.closest?.("[data-suggestion]");
    const authors = new Set(openItems().map(item => item.author)).size;
    const newest = openItems().reduce((max, item) => Math.max(max, Number(item.createdAt || 0)), 0);
    const summary = loaded
      ? [
          `${openItems().length} open`,
          `${authors} author${authors === 1 ? "" : "s"}`,
          newest ? `newest ${timeAgo(newest)}` : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : "Loading community suggestions…";
    aggregateRoot.dataset.sugShown = selected?.id || "";
    // Entrance motion is gated: the row cascade plays when the list itself changes (visit, status tab, first load),
    // never on search keystrokes; the inspector cross-fades only when the selection changes.
    const listKey = `${status}|${loaded}`;
    const fresh = aggregateRoot.dataset.sugList !== listKey;
    aggregateRoot.dataset.sugList = listKey;
    const leaving = selectionChanged && !fresh && sugMotionOk() ? aggregateRoot.querySelector(".sug-insp") : null;
    // The shared pillar sub-bar carries the page title and summary; with nothing listed the inspector folds away.
    const subbar =
      typeof window.pillarSubbarHtml === "function" ? window.pillarSubbarHtml("suggestions", { meta: summary }) : "";
    aggregateRoot.innerHTML = `${subbar}<div class="sug-shell${list.length === 0 ? " is-empty" : ""}${fresh ? " is-fresh" : ""}" data-status="${esc(status)}"><section class="sug-index" aria-label="Suggestions Review Inbox">
      ${subbar ? "" : `<div class="sug-pagehead">${uiIcon("nav-suggestions.webp", 32)}<div><h2 class="sug-pagetitle">Suggestions Review Inbox</h2><p class="sug-pagesub">${esc(summary)}</p></div></div>`}
      ${toolbarHtml()}
      <div class="sug-groups">${reviewErrorHtml()}${renderAggregateRows(list)}</div>
    </section><aside class="sug-inspector${selectionChanged ? " is-swapping" : ""}" aria-label="Suggestion details"${list.length === 0 ? " hidden" : ""}>${renderInspector(selected)}</aside></div>`;
    aggregateRoot.querySelector(".sug-index").scrollTop = listScroll;
    const inspector = aggregateRoot.querySelector(".sug-inspector");
    inspector.scrollTop = selectionChanged ? 0 : inspectorScroll;
    if (leaving && list.length > 0) {
      // The previous card fades out on top while the new one rises in underneath.
      leaving.classList.add("is-leaving");
      leaving.setAttribute("aria-hidden", "true");
      leaving.inert = true;
      leaving.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"));
      leaving.style.setProperty("--sug-leave-y", `${-inspectorScroll}px`);
      inspector.append(leaving);
      const drop = () => leaving.remove();
      leaving.addEventListener("animationend", event => event.target === leaving && drop());
      setTimeout(drop, 500);
    }
    if (rowFocused) {
      aggregateRoot.querySelector(".sug-rowitem.active")?.focus({ preventScroll: true });
    }
    bindAggregate();
  }

  function selectRow(id, focus = false) {
    selectedId = id;
    drawAggregate();
    const row = aggregateRoot.querySelector(".sug-rowitem.active");
    if (focus && row) {
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest" });
    }
  }

  function bindAggregate() {
    bindReviewActions(aggregateRoot, "", "");
    const tabs = [...aggregateRoot.querySelectorAll("[data-sug-status]")];
    const pickStatus = value => {
      status = value;
      selectedId = "";
      drawAggregate();
      aggregateRoot.querySelector(`[data-sug-status="${status}"]`)?.focus();
    };
    tabs.forEach((button, index) => {
      button.addEventListener("click", () => pickStatus(button.dataset.sugStatus));
      button.addEventListener("keydown", event => {
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (step) {
          event.preventDefault();
          pickStatus(tabs[(index + step + tabs.length) % tabs.length].dataset.sugStatus);
        }
      });
    });
    aggregateRoot.querySelector("#sug-search")?.addEventListener("input", event => {
      query = event.target.value;
      selectedId = "";
      drawAggregate();
      const search = aggregateRoot.querySelector("#sug-search");
      search?.focus();
      search?.setSelectionRange(query.length, query.length);
    });
    aggregateRoot.querySelector("#sug-ignored")?.addEventListener("change", event => {
      showIgnored = event.target.checked;
      selectedId = "";
      drawAggregate();
    });
    aggregateRoot.querySelector("#sug-refresh")?.addEventListener("click", () => void load(true));
    const rows = [...aggregateRoot.querySelectorAll(".sug-groups [data-suggestion]")];
    rows.forEach((row, index) => {
      row.addEventListener("click", event => {
        if (!event.target.closest("[data-sug-goto]")) {
          selectRow(row.dataset.suggestion);
        }
      });
      row.addEventListener("keydown", event => {
        if (event.target !== row) {
          return;
        }
        const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
        if (step) {
          event.preventDefault();
          const next = rows[index + step];
          if (next) {
            selectRow(next.dataset.suggestion, true);
          }
        } else if (event.key === " ") {
          event.preventDefault();
          selectRow(row.dataset.suggestion, true);
        } else if (event.key === "Enter") {
          event.preventDefault();
          row.querySelector("[data-sug-goto]")?.click();
        }
      });
    });
    aggregateRoot.querySelectorAll("[data-sug-goto]").forEach(button =>
      button.addEventListener("click", event => {
        event.stopPropagation();
        navigateTo(button.dataset.sugGoto, button.dataset.sugTab);
      }),
    );
    aggregateRoot.querySelectorAll("[data-sug-toggle]").forEach(button =>
      button.addEventListener("click", () => {
        const tab = button.dataset.sugToggle;
        const open = collapsedGroups.has(tab);
        if (open) {
          collapsedGroups.delete(tab);
        } else {
          collapsedGroups.add(tab);
        }
        const group = button.closest(".sug-group");
        const body = button.nextElementSibling;
        button.setAttribute("aria-expanded", String(open));
        group?.classList.remove("is-opening", "is-closing");
        group?.classList.toggle("is-collapsed", !open);
        if (!group || !sugMotionOk()) {
          body.hidden = !open;
          return;
        }
        // Rows fold away, then the body hides and the groups below glide up (FLIP); reopening glides them down
        // while the rows cascade back in.
        void group.offsetWidth;
        group.classList.add(open ? "is-opening" : "is-closing");
        if (open) {
          void sugFlip(body, () => {
            body.hidden = false;
          });
          return;
        }
        setTimeout(() => {
          group.classList.remove("is-closing");
          void sugFlip(body, () => {
            body.hidden = collapsedGroups.has(tab);
          });
        }, 120);
      }),
    );
    aggregateRoot.querySelectorAll("[data-ignore]").forEach(button =>
      button.addEventListener("click", event => {
        const author = event.currentTarget.dataset.ignore;
        if (ignored.has(author)) {
          ignored.delete(author);
        } else {
          ignored.add(author);
        }
        localStorage.setItem(IGNORED_KEY, JSON.stringify([...ignored]));
        selectedId = "";
        drawAggregate();
      }),
    );
  }

  function mergeMissing(target, source) {
    for (const [key, value] of Object.entries(source || {})) {
      if (!(key in target)) {
        target[key] = clone(value);
      } else if (
        value
        && typeof value === "object"
        && !Array.isArray(value)
        && target[key]
        && typeof target[key] === "object"
        && !Array.isArray(target[key])
      ) {
        mergeMissing(target[key], value);
      }
    }
    return target;
  }

  window.communitySuggestions = {
    describe(item) {
      return contexts(item).map(context => ({
        tab: context.tab,
        tabLabel: TAB_LABELS[context.tab] || titleCase(context.tab),
        rows: diffRows(contextValue(item, context, "before"), contextValue(item, context, "after"), context),
      }));
    },
    render(container) {
      aggregateRoot = container;
      // A fresh visit replays the list cascade and the inspector entrance once.
      delete container.dataset.sugList;
      delete container.dataset.sugShown;
      drawAggregate();
      void load();
    },
    decorate,
    reviewFirst,
    speciesCount(speciesConst) {
      if (!speciesConst) {
        return 0;
      }
      const tabs = new Set(["eggmoves", "species", "learnsets", "tms", "abilities"]);
      return openItems().filter(item =>
        contexts(item).some(context => tabs.has(context.tab) && context.key === speciesConst),
      ).length;
    },
    sectionCount(tab, key) {
      return itemsFor(tab, key).length;
    },
    mountInlineReview(container, tab, key, title) {
      if (!container) {
        return false;
      }
      const relevant = itemsFor(tab, key);
      container.innerHTML = "";
      if (relevant.length === 0) {
        return false;
      }
      container.appendChild(
        makeContextPanel(tab, key, relevant, { title: title || TAB_LABELS[tab] || "Proposed changes" }),
      );
      return true;
    },
    stagedCount() {
      return 0;
    },
    mergeStagedDeltas(deltas) {
      // Files already applied into live editor/studio state via applyChanges() are built
      // cleanly by buildDeltas() (with any staff edits and colliding-ID remaps). Only merge
      // raw staged deltas for file types that applyChanges() does not manage directly.
      const managedByEditor = new Set([
        "egg-moves",
        "species-tuning",
        "learnsets",
        "tm-learnsets",
        "species-abilities",
        "item-tuning",
        "balance-tuning",
        "custom-trainers",
        "custom-trainers-config",
        "custom-abilities",
        "custom-moves",
        "custom-items",
        "custom-encounters",
        "custom-conditions",
      ]);
      for (const item of staged) {
        for (const [file, delta] of Object.entries(item.changes || {})) {
          if (managedByEditor.has(file)) {
            continue;
          }
          deltas[file] = mergeMissing(deltas[file] || {}, delta);
        }
      }
    },
    async markStagedApplied(editorPassword) {
      const toClear = staged.slice();
      // Always clear local staged edits once Save succeeded so already-committed
      // suggestions can never re-apply on reload and revert later edits.
      staged = [];
      persistStaged();
      const unmarked = JSON.parse(localStorage.getItem(UNMARKED_KEY) || "[]");
      const ids = [...new Set([...unmarked, ...toClear.map(item => item?.id).filter(Boolean)])];
      if (ids.length === 0) {
        return { ok: true, updated: 0 };
      }
      const markLocalApplied = () => {
        const appliedSet = new Set(ids);
        const now = Date.now();
        let changed = false;
        for (const entry of items) {
          if (appliedSet.has(entry.id) && entry.status === "approved") {
            entry.status = "applied";
            entry.appliedAt = now;
            changed = true;
          }
        }
        if (changed) {
          syncNavBadges();
          if (bridge()?.activeTab?.() === "suggestions") {
            drawAggregate();
          }
        }
      };
      if (demo) {
        markLocalApplied();
        return { ok: true, updated: ids.length };
      }
      const postApplied = () =>
        fetch(`${EDITOR_API}/suggestions/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: editorPassword, ids, action: "applied" }),
          signal: AbortSignal.timeout(20_000),
        });
      let response = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          response = await postApplied();
          if (response.ok || response.status < 500) {
            break;
          }
        } catch {
          response = null;
        }
      }
      if (response?.ok) {
        localStorage.removeItem(UNMARKED_KEY);
        markLocalApplied();
        return { ok: true, ids };
      }
      localStorage.setItem(UNMARKED_KEY, JSON.stringify(ids));
      return { ok: false, ids, status: response?.status || 0 };
    },
    /** Open suggestions for one Pokédex Hub section, each reduced to its before/after value for that section. */
    hubEntries(tab, key) {
      return itemsFor(tab, key).map(item => {
        const context = contextFor(item, tab, key);
        return {
          id: item.id,
          author: item.author || "Trainer",
          authorStats: clone(item.authorStats) || null,
          authorSuggestionCount: item.authorSuggestionCount ?? null,
          authorAppliedCount: item.authorAppliedCount ?? null,
          createdAt: item.createdAt || null,
          reason: item.reason || "",
          before: context ? clone(contextValue(item, context, "before")) : undefined,
          after: context ? clone(contextValue(item, context, "after")) : undefined,
          pending: pendingReviews.has(item.id),
          error: reviewErrorId === item.id ? error : "",
          revealed: item.id === revealId,
        };
      });
    },
    review(id, action) {
      return reviewById(id, action);
    },
    /** Preselect one suggestion so the inbox opens on it (the Hub card's "Open in Inbox"). */
    hubSelect(id) {
      selectedId = id;
    },
  };

  window.addEventListener("storage", event => {
    if (demo && event.key === DEMO_QUEUE_KEY) {
      loaded = false;
      void load(true);
    }
  });
  window.addEventListener("community-demo-suggestion", () => {
    if (demo) {
      loaded = false;
      void load(true);
    }
  });
  document.querySelector("#password")?.addEventListener("change", () => {
    if (!demo) {
      loaded = false;
      void load(true);
    }
  });
  if (!demo && !window.communityEditorMode?.enabled) {
    fetch(`${API}/community/editor-suggestions/counts`)
      .then(response => response.json())
      .then(data => {
        const count = (data.items || []).reduce((sum, item) => sum + Number(item.count || 0), 0);
        const aggregate = document.querySelector("#suggestion-nav-count");
        if (aggregate && count && !loaded) {
          aggregate.className = "suggestion-count";
          aggregate.textContent = String(count);
        }
      })
      .catch(() => {});
  }
})();
