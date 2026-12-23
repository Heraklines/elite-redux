/**
 * Mystery Encounter Studio v1.5 — Visual Director Redesign.
 *
 * Relic Forge-inspired UX:
 *  - Gallery Home (Your Encounters + 8 illustrated Archetype Starter Cards)
 *  - Full-width Workbench with compact Metadata Pill Ribbon & Popovers
 *  - Direct-Manipulation 1:1 Stage (click & drag actors, click HUD choices)
 *  - Plain-English Visual Choice Storyboard
 *  - Unified Contextual Inspector (Choice + Battle + Rewards together — zero tab-hopping)
 *  - Zero raw ID inputs (every Species, Trainer, Item, Ability, Move & Effect uses Visual Pickers)
 */
(() => {
  const STAGING_GAME_URL = "https://elite-redux-staging.pages.dev";

  const MOCK_PARTIES = [
    {
      id: "early",
      label: "Wave 20 Early",
      wave: 20,
      money: 1200,
      biome: "Forest",
      party: [
        {
          name: "Ivysaur",
          types: [11, 3],
          level: 22,
          hpPct: 85,
          held: "ORAN_BERRY",
          moves: ["RAZOR_LEAF", "SLEEP_POWDER", "SWEET_SCENT"],
          abilities: ["OVERGROW"],
        },
        {
          name: "Pikachu",
          types: [12],
          level: 21,
          hpPct: 90,
          held: "",
          moves: ["THUNDERBOLT", "QUICK_ATTACK", "CHARM"],
          abilities: ["STATIC"],
        },
      ],
    },
    {
      id: "rich",
      label: "Wave 120 Rich",
      wave: 120,
      money: 28500,
      biome: "Temple",
      party: [
        {
          name: "Garchomp",
          types: [15, 4],
          level: 118,
          hpPct: 100,
          held: "LEFTOVERS",
          moves: ["EARTHQUAKE", "DRAGON_CLAW", "SWORDS_DANCE"],
          abilities: ["ROUGH_SKIN", "INTIMIDATE"],
        },
        {
          name: "Gengar",
          types: [7, 3],
          level: 115,
          hpPct: 92,
          held: "FOCUS_BAND",
          moves: ["SHADOW_BALL", "THIEF", "PROTECT"],
          abilities: ["CURSED_BODY"],
        },
        {
          name: "Arcanine",
          types: [9],
          level: 114,
          hpPct: 100,
          held: "CHARCOAL",
          moves: ["FLARE_BLITZ", "EXTREME_SPEED", "ROAR"],
          abilities: ["INTIMIDATE", "FLASH_FIRE"],
        },
      ],
    },
    {
      id: "broke",
      label: "0₽ Broke",
      wave: 45,
      money: 0,
      biome: "Cavern",
      party: [
        {
          name: "Raticate",
          types: [0],
          level: 42,
          hpPct: 60,
          held: "",
          moves: ["HYPER_FANG", "CRUNCH"],
          abilities: ["GUTS"],
        },
      ],
    },
    {
      id: "critical",
      label: "1-HP Last Mon",
      wave: 88,
      money: 150,
      biome: "Volcano",
      party: [
        {
          name: "Charizard",
          types: [9, 2],
          level: 85,
          hpPct: 2,
          held: "",
          moves: ["FLAMETHROWER", "AIR_SLASH"],
          abilities: ["BLAZE"],
        },
      ],
    },
  ];

  const SCENE_REQ_TYPES = [
    ["money", "Has Money (₽ or Var)"],
    ["partySize", "Party Size"],
    ["weather", "Active Weather"],
    ["timeOfDay", "Time of Day"],
    ["waveRange", "Wave Range"],
    ["previousEncounter", "Seen Prior Encounter"],
    ["persistentModifier", "Has Relic / Charm"],
    ["runFlag", "Run / Faction Flag"],
    ["runCounter", "Run / Faction Counter"],
  ];

  const PARTY_REQ_TYPES = [
    ["type", "Has Pokémon Type"],
    ["moveGroup", "Has Move / Ability Group"],
    ["species", "Has Specific Pokémon"],
    ["move", "Knows Move"],
    ["ability", "Has Ability"],
    ["heldItem", "Holds Item"],
    ["nature", "Has Nature"],
    ["status", "Has Status"],
    ["level", "Level Range"],
    ["hpRatio", "HP Ratio"],
  ];

  let catalog = null;
  let speciesList = [];
  let speciesById = new Map();
  let movesList = [];
  let movesById = new Map();
  let abilitiesList = [];
  let abilitiesById = new Map();
  let itemsList = [];
  let heldItemsList = [];
  let trainerClasses = [];
  let bgmList = [];
  let getCustomItemsFn = () => [];
  let getCustomAbilitiesFn = () => [];
  let getCustomTrainersFn = () => [];
  let aiEndpoint = "";
  let callbacks = { onChange: () => {}, render: () => {} };

  const ES_AI_CHIPS = [
    {
      label: "Crimson Eclipse Boss Aura",
      prompt:
        "A Rogue-tier Crimson Eclipse boss fight against Darkrai with Inverse Room, blood-red stage tint, and 2 custom V2 Battle Auras: boss gains +1 Speed every turn and heals 15% HP on Dark/Ghost hits. Victory awards a Voucher Plus and Rogue shop; peaceful option lets a Dark-type absorb a Ghost 3rd bonus type.",
    },
    {
      label: "Shadow Mirror Match",
      prompt:
        "A mysterious Hall of Reflections event where the player can fight a non-lethal Shiny Mirror Match against their own live party (copy items, +1 omni-boost) to earn a Shiny Upgrade and full heal, or pay a wave-scaled fee to refract a party member's Tera Type, or leave safely.",
    },
    {
      label: "Rental Puzzle Trial",
      prompt:
        "A Master Tactician's Rental Trial where the player's real party is stashed and they pilot a preset 2-Pokémon rental squad (Scizor + Gengar) against a Metagross boss in a non-lethal duel for an Epic Egg and Ultra loot, plus a safe observe option.",
    },
    {
      label: "Syndicate Faction Quest",
      prompt:
        "A recurring Shadow Syndicate broker event using persisted run memory counters (faction.syndicate_rep). Players can invest money to gain +1 rep and Rogue Balls, unlock a secret inner-circle special option at rep >= 2 for a Legendary Egg & Voucher, or walk away.",
    },
    {
      label: "3rd-Type & Shiny Shrine",
      prompt:
        "An ancient Prismatic Altar in Temple/Fairy Cave with 3 choices: gamble with weighted RNG (60% grant a Dragon 3rd bonus type + Shiny upgrade, 40% ambush boss fight), sacrifice 25% party HP for a guaranteed Tera Type change + temp +2 SpAtk boost for 5 waves, or leave peacefully.",
    },
    {
      label: "Cursed Handicap Duel",
      prompt:
        "A Blood Oath arena where the player can accept a brutal 1v1 Trial Duel starting at 50% HP with a custom player-side V2 aura (+40% move power) against a fierce Garchomp boss for a Voucher Premium and Master Balls, or take a small money tribute and leave.",
    },
  ];

  const PRESET_BATTLE_AURAS = [
    {
      name: "Boss Turn Surge",
      description: "Enemy gains +1 Speed at the end of every turn.",
      target: "enemy-side",
      duration: "rest-of-battle",
      rules: [
        {
          key: "boss-turn-surge",
          when: { block: "event.end-of-turn" },
          if: [],
          do: [{ block: "effect.stat-stages", params: { target: "me", stats: "Speed", stages: 1 } }],
          chance: 100,
        },
      ],
    },
    {
      name: "Vampiric Drain",
      description: "Enemy drains 20% of damage dealt as HP on damaging hits.",
      target: "enemy-side",
      duration: "rest-of-battle",
      rules: [
        {
          key: "vampiric-drain",
          when: { block: "event.after-my-hit" },
          if: [{ block: "move.damaging" }],
          do: [{ block: "effect.drain", params: { percent: 20 } }],
          chance: 100,
        },
      ],
    },
    {
      name: "Blood Oath Fury",
      description: "Player side deals +30% move power across all attacks.",
      target: "player-side",
      duration: "rest-of-battle",
      rules: [
        {
          key: "blood-oath-fury",
          when: { block: "calc.move-power" },
          if: [],
          do: [{ block: "effect.multiply-power", params: { multiplier: 1.3 } }],
          chance: 100,
        },
      ],
    },
    {
      name: "Iron Bastion",
      description: "Enemy takes 25% less damage from all attacks.",
      target: "enemy-side",
      duration: "rest-of-battle",
      rules: [
        {
          key: "iron-bastion",
          when: { block: "calc.damage-taken" },
          if: [],
          do: [{ block: "effect.multiply-damage-taken", params: { multiplier: 0.75 } }],
          chance: 100,
        },
      ],
    },
  ];

  const ES_AI_FOLLOWUP_CHIPS = [
    {
      label: "Make 2-Round Gauntlet",
      prompt:
        "Upgrade the main battle option into a 2-round Gauntlet: add a dramatic Round 2 boss wave with 50% intermission heal, status cure, and a custom V2 Battle Aura.",
    },
    {
      label: "Restrict Biomes & Waves",
      prompt:
        "Set biomeMode to CUSTOM in Space, Abyss, and Temple between waves 60 and 150, with weightMultiplier 1.8 so it shows up noticeably there.",
    },
    {
      label: "Guarantee Wave 50 & 100",
      prompt:
        "Configure exactWaves [50, 100] with guaranteedOnExactWaves true so this event is guaranteed to trigger on those milestone waves when requirements are met.",
    },
    {
      label: "Add Shop & Key Item Loot",
      prompt:
        "Upgrade the victory rewards to grant a permanent +1 Reward Shop slot (modifyShop extraSlots 1) plus a Mega Bracelet or Lock Capsule (grantKeyItem).",
    },
    {
      label: "Add Multi-Step Sub-Menu",
      prompt:
        "Add or upgrade an option into an interactive push-your-luck SUB_CHOICE multi-step menu (up to 3 loops) with rising risk and reward.",
    },
    {
      label: "🎭 Add Silhouette Unmask + Stage Cue",
      prompt:
        "Set the lead stage actor to silhouette: true so it starts darkened, and add a stageCue REVEAL + FLASH_TINT effect when the player engages the main option.",
    },
    {
      label: "⚗️ Add 2-Mon Fusion / Party Chaos",
      prompt:
        "Add a dramatic option with chained PICK_PARTY_MON + secondaryPicker PICK_PARTY_MON that fuses {{chosenMon}} and {{chosenMon2}} (or shuffles party types/abilities) and grants Starter Candy.",
    },
    {
      label: "Add Secret Egg Move Branch",
      prompt:
        "Add a DEFAULT_OR_SPECIAL secret branch requiring a Dragon or Fairy party member that teaches a real random Egg Move (grantRandomEggMove) and boosts IVs.",
    },
  ];

  const esAi = {
    prompt: "",
    busy: false,
    status: "",
    error: "",
    lastSummary: "",
    abortController: null,
    threads: {},
  };

  function getAiThread(slug) {
    const key = slug || "__gallery__";
    if (!esAi.threads[key]) {
      esAi.threads[key] = [];
    }
    return esAi.threads[key];
  }

  let baseline = {};
  let current = {};
  let viewMode = "gallery"; // "gallery" | "workbench"
  let selectedSlug = null;
  let inspectorMode = "choice"; // "choice" | "stage" | "sim"
  let activeOptionIdx = 0;
  let activeBranchCtx = "base"; // "base" | "special" | "rng:i" | "sub:i"
  let selectedActorIdx = 0;
  let openPopover = null; // null | "tier" | "waves" | "biomes" | "spawn" | "vars" | "settings" | "addCast"
  let gallerySearch = "";
  let rootEl = null;

  const sim = {
    presetId: "rich",
    stage: "intro",
    introStep: 0,
    log: [],
    money: 28500,
    partyHp: 100,
    queued: [],
    warpedBiome: null,
    pendingRngEntries: null,
    pendingSubChoice: null,
    subDepth: 0,
    tokens: {},
  };

  // Dragging state for direct-manipulation stage actors
  let dragState = null;

  const P = () => window.erEncounterPickers;
  const C = () => window.erEncounterCore;
  const esc = s => P().esc(s);
  const humanize = s => P().humanize(s);
  const clone = v => JSON.parse(JSON.stringify(v));

  function getPickerCtx() {
    return {
      speciesList,
      movesList,
      abilitiesList,
      itemsList,
      heldItems: heldItemsList,
      trainerClasses,
      getCustomItems: getCustomItemsFn,
      getCustomAbilities: getCustomAbilitiesFn,
      getCustomTrainers: getCustomTrainersFn,
    };
  }

  function speciesName(id) {
    return speciesById.get(Number(id))?.name || `Pokémon #${id}`;
  }

  function moveName(id) {
    return movesById.get(Number(id))?.name || `Move #${id}`;
  }

  function abilityName(id) {
    const custom = (getCustomAbilitiesFn() || []).find(a => a.id === Number(id));
    if (custom) {
      return `★ ${custom.name || custom.const}`;
    }
    return abilitiesById.get(Number(id))?.name || `Ability #${id}`;
  }

  function itemDisplayName(key) {
    if (!key) {
      return "Pick Item…";
    }
    if (key.startsWith("custom:")) {
      const slug = key.slice(7);
      const ci = (getCustomItemsFn() || []).find(x => (x.key || x.slug) === slug);
      return `★ ${ci?.item?.name || ci?.name || humanize(slug)}`;
    }
    const held = heldItemsList.find(h => h.key === key);
    return held?.label || humanize(key);
  }

  function trainerDisplayName(actor) {
    if (actor.kind === "customTrainer") {
      const ct = (getCustomTrainersFn() || []).find(t => t.key === actor.customTrainerKey);
      return ct ? `★ ${ct.name || ct.key}` : "Choose Custom Trainer…";
    }
    const tc = trainerClasses[actor.trainerType ?? 0];
    return tc ? humanize(tc.name) : "Trainer";
  }

  function actorTrainerFile(actor) {
    if (actor.kind === "trainer") {
      const tc = trainerClasses[actor.trainerType ?? 0] || trainerClasses[0];
      const sp = tc?.sprite || "backpacker";
      const suffix = tc?.genders ? (actor.female ? "_f" : "_m") : "";
      return `${sp}${suffix}`;
    }
    if (actor.kind === "customTrainer") {
      const ct = (getCustomTrainersFn() || []).find(t => t.key === actor.customTrainerKey);
      return ct?.spriteKey || "ace_trainer_m";
    }
    return null;
  }

  function nextAvailableId() {
    const used = new Set(
      Object.values(current)
        .map(e => e?.id)
        .filter(Number.isInteger),
    );
    for (let id = 40000; id <= 49999; id++) {
      if (!used.has(id)) {
        return id;
      }
    }
    return 40000;
  }

  function uniqueSlug(base) {
    const clean =
      String(base || "custom-encounter")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || "custom-encounter";
    if (!current[clean]) {
      return clean;
    }
    for (let i = 2; i < 999; i++) {
      const cand = `${clean}-${i}`;
      if (!current[cand]) {
        return cand;
      }
    }
    return `${clean}-${Date.now()}`;
  }

  function getSelected() {
    if (!selectedSlug || !current[selectedSlug]) {
      return null;
    }
    return current[selectedSlug];
  }

  function getActiveOption(enc) {
    const opts = enc.options || [];
    if (activeOptionIdx >= opts.length) {
      activeOptionIdx = Math.max(0, opts.length - 1);
    }
    return opts[activeOptionIdx] || null;
  }

  function getBranchInfo(opt) {
    if (!opt) {
      return { branch: null, path: "" };
    }
    const op = `options.${activeOptionIdx}`;
    if (activeBranchCtx === "special" && opt.specialOutcome) {
      if (opt.specialOutcome.kind === "DIRECT") {
        return { branch: opt.specialOutcome.branch, path: `${op}.specialOutcome.branch` };
      }
      return { branch: opt.specialOutcome.entries?.[0]?.branch || null, path: `${op}.specialOutcome.entries.0.branch` };
    }
    if (opt.outcome?.kind === "DIRECT") {
      return { branch: opt.outcome.branch, path: `${op}.outcome.branch` };
    }
    if (opt.outcome?.kind === "WEIGHTED_RNG") {
      const idx = activeBranchCtx.startsWith("rng:") ? Number(activeBranchCtx.slice(4)) : 0;
      const safe = Math.min(idx, Math.max(0, (opt.outcome.entries || []).length - 1));
      return { branch: opt.outcome.entries?.[safe]?.branch || null, path: `${op}.outcome.entries.${safe}.branch` };
    }
    if (opt.outcome?.kind === "SUB_CHOICE") {
      const idx = activeBranchCtx.startsWith("sub:") ? Number(activeBranchCtx.slice(4)) : 0;
      const safe = Math.min(idx, Math.max(0, (opt.outcome.choices || []).length - 1));
      return {
        branch: opt.outcome.choices?.[safe]?.resolution || null,
        path: `${op}.outcome.choices.${safe}.resolution`,
      };
    }
    return { branch: null, path: "" };
  }

  function getPreviewTokens(enc, presetOverride) {
    const preset = presetOverride || MOCK_PARTIES.find(p => p.id === sim.presetId) || MOCK_PARTIES[1];
    const biomeObj = (catalog?.biomes || []).find(b => b.id === (enc.stage?.previewBiome ?? enc.biomes?.[0] ?? 1));
    const tokens = {
      biomeName: biomeObj?.label || preset.biome,
      wave: String(preset.wave),
      leadMon: preset.party[0]?.name || "Pikachu",
      chosenMon: preset.party[0]?.name || "Pikachu",
      chosenItem: humanize(preset.party[0]?.held || "Leftovers"),
      chosenMove: humanize(preset.party[0]?.moves?.[0] || "Tackle"),
      playerMoney: `${preset.money.toLocaleString()}₽`,
    };
    for (const v of enc.variables || []) {
      if (!v.name) {
        continue;
      }
      if (v.kind === "waveMoney") {
        const amt = Math.max(v.minAmount || 0, Math.round(preset.wave * 150 * (v.multiplier || 1)));
        tokens[v.name] = `${amt.toLocaleString()}₽`;
      } else if (v.kind === "rolledPokemon") {
        const spId = v.speciesPool?.[0] || 151;
        tokens[v.name] = speciesName(spId);
      } else if (v.kind === "rolledItem") {
        tokens[v.name] = itemDisplayName(v.itemPool?.[0] || "LEFTOVERS");
      } else if (v.kind === "rolledMove") {
        tokens[v.name] = moveName(v.movePool?.[0] || 85);
      } else if (v.kind === "partyMember") {
        tokens[v.name] = preset.party[0]?.name || "Pikachu";
      }
    }
    return tokens;
  }

  function notifyChange(rerender = true) {
    callbacks.onChange?.();
    if (rerender && rootEl) {
      renderContent(rootEl);
    }
  }

  function setByPath(obj, pathStr, val) {
    const parts = pathStr.split(".");
    let ref = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      const k = parts[i];
      if (ref[k] === undefined || ref[k] === null) {
        ref[k] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      }
      ref = ref[k];
    }
    const last = parts.at(-1);
    ref[last] = val;
  }

  function getByPath(obj, pathStr) {
    return pathStr.split(".").reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
  }

  // Live 60fps Stage HUD sync while typing — zero cursor focus loss!
  function syncLiveHudPreview(enc) {
    if (!rootEl || !enc) {
      return;
    }
    const tokens = getPreviewTokens(enc);
    const interp = s => C().interpolateTokens(s, tokens);
    const tEl = rootEl.querySelector(".es-hud-title");
    const dEl = rootEl.querySelector(".es-hud-desc");
    const qEl = rootEl.querySelector(".es-hud-query");
    if (tEl) {
      tEl.textContent = interp(enc.title);
    }
    if (dEl) {
      dEl.textContent = interp(enc.description);
    }
    if (qEl) {
      qEl.textContent = interp(enc.query?.trim() ? enc.query : "What will you do?");
    }
    const topTitle = rootEl.querySelector(".es-wb-title-input");
    if (topTitle && document.activeElement !== topTitle) {
      topTitle.value = enc.title || "";
    }
    const opt = getActiveOption(enc);
    if (opt) {
      const hudBtn = rootEl.querySelector(`[data-es-hud-opt="${activeOptionIdx}"]`);
      if (hudBtn) {
        hudBtn.textContent = `${activeOptionIdx + 1}. ${interp(opt.label)}`;
      }
      const cardTitle = rootEl.querySelector(`[data-es-story-opt="${activeOptionIdx}"] .es-story-title`);
      if (cardTitle) {
        cardTitle.textContent = interp(opt.label);
      }
    }
    const descMeter = rootEl.querySelector("[data-es-desc-meter]");
    if (descMeter) {
      const len = (enc.description || "").length;
      descMeter.textContent = `${len}/140`;
      descMeter.classList.toggle("is-over", len > 140);
    }
    const lblMeter = rootEl.querySelector("[data-es-label-meter]");
    if (lblMeter && opt) {
      const len = (opt.label || "").length;
      lblMeter.textContent = `${len}/32`;
      lblMeter.classList.toggle("is-over", len > 32);
    }
  }

  // -------------------------------------------------------------------------
  // CRUD Actions
  // -------------------------------------------------------------------------

  function openEncounter(slug) {
    if (!current[slug]) {
      return;
    }
    selectedSlug = slug;
    viewMode = "workbench";
    inspectorMode = "choice";
    activeOptionIdx = 0;
    activeBranchCtx = "base";
    selectedActorIdx = 0;
    openPopover = null;
    resetSim();
    renderContent(rootEl);
  }

  function createBlankEncounter() {
    const id = nextAvailableId();
    const slug = uniqueSlug("new-encounter");
    current[slug] = {
      id,
      slug,
      enabled: false,
      version: 1,
      title: "Mysterious Clearing",
      description: "A strange presence lingers along the path in {{biomeName}}.",
      query: "What will you do?",
      tier: "GREAT",
      weightMultiplier: 1,
      waveRange: { min: 15, max: 165 },
      maxPerRun: 1,
      biomeMode: "ANY",
      biomes: [],
      disallowedModes: [],
      disallowedChallenges: [],
      stage: {
        previewBiome: 5,
        introCue: "NONE",
        autoHideIntroVisuals: true,
        actors: [{ id: "actor-1", kind: "species", speciesId: 25, x: 0, y: 0, scale: 1.1, hasShadow: true }],
      },
      introDialogue: [{ text: "A curious silhouette watches from the brush..." }],
      variables: [],
      options: [
        {
          id: "opt-1",
          mode: "DEFAULT",
          label: "Investigate Closer",
          tooltipMode: "AUTO",
          outcome: {
            kind: "DIRECT",
            branch: {
              dialogue: [{ text: "You uncover a hidden cache of supplies!" }],
              rewards: { guaranteedTiers: ["GREAT"], fillRemaining: true },
            },
          },
        },
        {
          id: "opt-leave",
          mode: "DEFAULT",
          label: "Continue Onward",
          tooltipMode: "AUTO",
          outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
        },
      ],
      catchAllowed: true,
      fleeAllowed: true,
    };
    selectedSlug = slug;
    viewMode = "workbench";
    inspectorMode = "stage";
    activeOptionIdx = 0;
    activeBranchCtx = "base";
    openPopover = null;
    resetSim();
    notifyChange(true);
  }

  function cloneArchetype(archetypeKey) {
    const arch = C().ARCHETYPES.find(a => a.key === archetypeKey);
    if (!arch) {
      return;
    }
    const id = nextAvailableId();
    const slug = uniqueSlug(arch.key);
    const bp = clone(arch.blueprint);
    bp.id = id;
    bp.slug = slug;
    bp.enabled = false;
    bp.version = 1;
    current[slug] = bp;
    selectedSlug = slug;
    viewMode = "workbench";
    inspectorMode = "choice";
    activeOptionIdx = 0;
    activeBranchCtx = "base";
    openPopover = null;
    resetSim();
    notifyChange(true);
  }

  function duplicateEncounter(slug) {
    const src = current[slug];
    if (!src) {
      return;
    }
    const id = nextAvailableId();
    const nextSlug = uniqueSlug(`${src.slug}-copy`);
    const copy = clone(src);
    copy.id = id;
    copy.slug = nextSlug;
    copy.title = `${src.title} (Copy)`;
    copy.enabled = false;
    current[nextSlug] = copy;
    selectedSlug = nextSlug;
    viewMode = "workbench";
    resetSim();
    notifyChange(true);
  }

  function deleteEncounter(slug) {
    if (!current[slug]) {
      return;
    }
    current[slug] = undefined;
    const next = {};
    for (const [k, v] of Object.entries(current)) {
      if (v) {
        next[k] = v;
      }
    }
    current = next;
    if (selectedSlug === slug) {
      selectedSlug = Object.keys(current).sort()[0] || null;
      if (!selectedSlug) {
        viewMode = "gallery";
      }
    }
    notifyChange(true);
  }

  // -------------------------------------------------------------------------
  // Walkthrough Simulator Engine
  // -------------------------------------------------------------------------

  function resetSim(presetId) {
    if (presetId) {
      sim.presetId = presetId;
    }
    const enc = getSelected();
    const preset = MOCK_PARTIES.find(p => p.id === sim.presetId) || MOCK_PARTIES[1];
    sim.stage = enc?.introDialogue?.length > 0 ? "intro" : "menu";
    sim.introStep = 0;
    sim.log = [];
    sim.money = preset.money;
    sim.partyHp = Math.round(preset.party.reduce((s, p) => s + p.hpPct, 0) / Math.max(1, preset.party.length));
    sim.queued = [];
    sim.warpedBiome = null;
    sim.pendingRngEntries = null;
    sim.pendingSubChoice = null;
    sim.subDepth = 0;
    sim.tokens = enc ? getPreviewTokens(enc, preset) : {};
  }

  function evalSimReqGroup(group, preset) {
    if (!group?.items || group.items.length === 0) {
      return true;
    }
    const check = item => {
      if (item.op && Array.isArray(item.items)) {
        return evalSimReqGroup(item, preset);
      }
      if (item.scope === "scene") {
        if (item.kind === "money") {
          const need = item.varRef
            ? Number(String(sim.tokens[item.varRef] || "0").replace(/[^0-9]/g, "")) || 0
            : item.amount || 0;
          return sim.money >= need;
        }
        if (item.kind === "partySize") {
          return preset.party.length >= item.min && preset.party.length <= item.max;
        }
        if (item.kind === "waveRange") {
          return preset.wave >= item.min && preset.wave <= item.max;
        }
        return true;
      }
      const matches = preset.party.filter(p => {
        if (item.kind === "type") {
          return (item.types || []).some(t => p.types.includes(t));
        }
        if (item.kind === "moveGroup") {
          if (item.group === "CHARMING_MOVES") {
            return p.moves.includes("CHARM") || p.moves.includes("SWEET_SCENT");
          }
          if (item.group === "STEALING_MOVES") {
            return p.moves.includes("THIEF");
          }
          if (item.group === "PROTECTING_MOVES") {
            return p.moves.includes("PROTECT");
          }
          if (item.group === "DANCING_MOVES") {
            return p.moves.includes("SWORDS_DANCE");
          }
          if (item.group === "EXTORTION_ABILITIES") {
            return p.abilities.includes("INTIMIDATE");
          }
          if (item.group === "EXTORTION_MOVES") {
            return p.moves.includes("ROAR");
          }
          if (item.group === "FIRE_RESISTANT_ABILITIES") {
            return p.abilities.includes("FLASH_FIRE");
          }
          return false;
        }
        if (item.kind === "heldItem") {
          return Boolean(p.held);
        }
        if (item.kind === "hpRatio") {
          return p.hpPct / 100 >= item.min && p.hpPct / 100 <= item.max;
        }
        if (item.kind === "level") {
          return p.level >= item.min && p.level <= item.max;
        }
        return true;
      });
      const ok = matches.length >= (item.minCount || 1);
      return item.invert ? !ok : ok;
    };
    return group.op === "OR" ? group.items.some(check) : group.items.every(check);
  }

  function simApplyBranch(branch) {
    const interp = s => C().interpolateTokens(s, sim.tokens);
    for (const d of branch.dialogue || []) {
      sim.log.push(d.speaker ? `${interp(d.speaker)}: "${interp(d.text)}"` : interp(d.text));
    }
    for (const fx of branch.effects || []) {
      if (fx.kind === "giveMoney") {
        const amt = fx.varRef ? Number(String(sim.tokens[fx.varRef] || "0").replace(/[^0-9]/g, "")) : fx.amount || 500;
        sim.money += amt;
        sim.log.push(`(+) Gained ${amt.toLocaleString()}₽ (Now ${sim.money.toLocaleString()}₽)`);
      } else if (fx.kind === "takeMoney") {
        const amt = fx.varRef ? Number(String(sim.tokens[fx.varRef] || "0").replace(/[^0-9]/g, "")) : fx.amount || 500;
        sim.money = Math.max(0, sim.money - amt);
        sim.log.push(`(-) Paid ${amt.toLocaleString()}₽ (Left ${sim.money.toLocaleString()}₽)`);
      } else if (fx.kind === "healParty" || fx.kind === "healTarget") {
        sim.partyHp = Math.min(100, sim.partyHp + (fx.percent || 50));
        sim.log.push(`(+) Healed +${fx.percent || 50}% HP`);
      } else if (fx.kind === "damageParty" || fx.kind === "damageTarget") {
        sim.partyHp = Math.max(1, sim.partyHp - (fx.percent || 25));
        sim.log.push(`(-) Took ${fx.percent || 25}% HP damage`);
      } else if (fx.kind === "warpNextBiome") {
        const b = (catalog?.biomes || []).find(x => x.id === fx.biomeId);
        sim.warpedBiome = b?.label || `Biome #${fx.biomeId}`;
        sim.log.push(`(!) Warped next biome → ${sim.warpedBiome}`);
      } else if (fx.kind === "queueEncounter") {
        sim.queued.push(`#${fx.encounterId} (${fx.spawnPercent}%)`);
        sim.log.push(`(!) Queued follow-up event #${fx.encounterId} (${fx.spawnPercent}%)`);
      } else if (fx.kind === "grantAbility") {
        sim.log.push(
          `(+) ${fx.slot === "UNLOCK_ALL_INNATES" ? "Unlocked all dormant ER Innates!" : `Granted ${abilityName(fx.abilityId)} (${fx.slot})`}`,
        );
      } else if (fx.kind === "giveHeldItem" || fx.kind === "givePersistentModifier") {
        const nm = fx.itemVarRef ? sim.tokens[fx.itemVarRef] : itemDisplayName(fx.itemKey || fx.modifierKey);
        sim.log.push(`(+) Received ${nm}`);
      } else if (fx.kind === "addPokemonToParty") {
        const nm = fx.varRef ? sim.tokens[fx.varRef] : speciesName(fx.speciesId);
        sim.log.push(`(+) Recruited ${fx.shiny ? "Shiny ★ " : ""}${nm}`);
      } else {
        sim.log.push(`• ${describeEffectPlain(fx, sim.tokens)}`);
      }
    }
    if (branch.battle) {
      const b = branch.battle;
      const twists = [];
      if (b.twists?.oneVsOneTrial) {
        twists.push("1v1 Trial");
      }
      if (b.twists?.nonLethalSpar) {
        twists.push("Non-Lethal");
      }
      if (b.twists?.mirrorPlayerParty) {
        twists.push("Mirror");
      }
      if (b.twists?.rentalParty?.length > 0) {
        twists.push("Rental");
      }
      if (b.twists?.battleAuras?.length > 0) {
        twists.push(`${b.twists.battleAuras.length} Aura${b.twists.battleAuras.length === 1 ? "" : "s"}`);
      }
      if (b.gauntlet?.length > 0) {
        twists.push(`${b.gauntlet.length + 1}R Gauntlet`);
      }
      sim.log.push(`⚔ Battle: ${humanize(b.kind)}${twists.length > 0 ? ` (${twists.join(", ")})` : ""}`);
      if (b.onWinKO) {
        sim.log.push("  ↳ On Win (KO): Victory rewards / effects");
      }
      if (b.onWinCatch) {
        sim.log.push("  ↳ On Win (Catch): Split catch reward");
      }
      if (b.twists?.nonLethalSpar) {
        sim.log.push("  ↳ On Loss: Safe recovery (run continues)");
      }
    }
    if (branch.rewards) {
      const tiers = (branch.rewards.guaranteedTiers || []).join(", ");
      sim.log.push(`(+) Reward Shop opened${tiers ? ` (${tiers})` : ""}`);
    }
    if (!branch.battle && !branch.rewards) {
      sim.log.push("→ Encounter completes cleanly.");
    }
  }

  function simSelectOption(optIdx) {
    const enc = getSelected();
    if (!enc) {
      return;
    }
    const opt = enc.options[optIdx];
    const preset = MOCK_PARTIES.find(p => p.id === sim.presetId) || MOCK_PARTIES[1];
    if (!opt) {
      return;
    }
    const primaryOk = evalSimReqGroup(opt.primaryRequirements, preset);
    const specialOk = evalSimReqGroup(opt.specialRequirements, preset);
    const disabled = (opt.mode === "DISABLED_OR_DEFAULT" || opt.mode === "DISABLED_OR_SPECIAL") && !primaryOk;
    if (disabled) {
      sim.log.push(`🔒 Locked for ${preset.label}.`);
      renderContent(rootEl);
      return;
    }
    const useSpecial =
      (opt.mode === "DEFAULT_OR_SPECIAL" || opt.mode === "DISABLED_OR_SPECIAL") && opt.specialOutcome && specialOk;
    sim.log.push(`▶ Chose "${C().interpolateTokens(opt.label, sim.tokens)}"${useSpecial ? " ★ GOLD SPECIAL" : ""}`);

    if (opt.picker?.kind === "PAY_MONEY") {
      const amt = opt.picker.varRef
        ? Number(String(sim.tokens[opt.picker.varRef] || "0").replace(/[^0-9]/g, ""))
        : opt.picker.amount || 0;
      if (sim.money < amt) {
        sim.log.push(`✖ Not enough money (${sim.money}₽ < ${amt}₽).`);
        renderContent(rootEl);
        return;
      }
      sim.money -= amt;
      sim.log.push(`(-) Paid ${amt.toLocaleString()}₽ upfront.`);
    } else if (opt.picker?.kind === "PICK_PARTY_MON") {
      sim.tokens.chosenMon = preset.party[0]?.name || "Lead";
      sim.log.push(`(!) Picked Pokémon: ${sim.tokens.chosenMon}`);
    } else if (opt.picker?.kind === "PICK_HELD_ITEM") {
      const holder = preset.party.find(p => p.held);
      if (!holder) {
        sim.log.push("✖ No party Pokémon holds an eligible item.");
        renderContent(rootEl);
        return;
      }
      sim.log.push(`(!) Picked held item: ${humanize(holder.held)}`);
    }

    const out = useSpecial ? opt.specialOutcome : opt.outcome;
    if (out.kind === "DIRECT") {
      simApplyBranch(out.branch);
      sim.stage = "done";
    } else if (out.kind === "WEIGHTED_RNG") {
      sim.stage = "rng";
      sim.pendingRngEntries = out.entries;
    } else if (out.kind === "SUB_CHOICE") {
      sim.stage = "sub";
      sim.pendingSubChoice = out;
      sim.subDepth = 0;
    }
    renderContent(rootEl);
  }

  // -------------------------------------------------------------------------
  // Plain-English Summarizers (Makes the Studio Readable at a Glance!)
  // -------------------------------------------------------------------------

  function describeEffectPlain(fx, tokens) {
    const t = s => C().interpolateTokens(s || "", tokens);
    switch (fx.kind) {
      case "giveMoney":
        return `Gain ${fx.varRef ? t(`{{${fx.varRef}}}`) : `${fx.amount || 0}₽`}`;
      case "takeMoney":
        return `Pay ${fx.varRef ? t(`{{${fx.varRef}}}`) : `${fx.amount || 0}₽`}`;
      case "healParty":
        return `Heal party ${fx.percent || 50}%`;
      case "damageParty":
        return `Hurt party ${fx.percent || 25}%`;
      case "healTarget":
        return `Heal ${humanize(fx.target)} ${fx.percent || 50}%`;
      case "damageTarget":
        return `Hurt ${humanize(fx.target)} ${fx.percent || 25}%`;
      case "grantAbility":
        return fx.slot === "UNLOCK_ALL_INNATES"
          ? "Unlock all Innates"
          : `Grant ${abilityName(fx.abilityId)} (${humanize(fx.slot)})`;
      case "giveHeldItem":
        return `Give ${fx.itemVarRef ? t(`{{${fx.itemVarRef}}}`) : itemDisplayName(fx.itemKey)}`;
      case "givePersistentModifier":
        return `Give Relic ${fx.itemVarRef ? t(`{{${fx.itemVarRef}}}`) : itemDisplayName(fx.modifierKey)}`;
      case "transmuteHeldItem":
        return `Transmute → ${fx.itemVarRef ? t(`{{${fx.itemVarRef}}}`) : itemDisplayName(fx.newItemKey)}`;
      case "addPokemonToParty":
        return `Recruit ${fx.varRef ? t(`{{${fx.varRef}}}`) : speciesName(fx.speciesId)}`;
      case "teachMove":
        return `Teach ${fx.moveVarRef ? t(`{{${fx.moveVarRef}}}`) : moveName(fx.moveId)}`;
      case "warpNextBiome": {
        const b = (catalog?.biomes || []).find(x => x.id === fx.biomeId);
        return `Warp → ${b?.label || "Biome"}`;
      }
      case "queueEncounter":
        return `Queue Event (${fx.spawnPercent}%)`;
      case "boostIVs":
        return `+${fx.amount || 5} IVs`;
      case "grantLevels":
        return `+${fx.levels || 1} Lvl`;
      case "grantExp":
        return `+${fx.baseExp || 200} EXP`;
      case "changeFriendship":
        return `Friendship ${fx.delta >= 0 ? "+" : ""}${fx.delta}`;
      case "setRunFlag":
        return `Flag ${fx.key || "?"}=${fx.value ?? true}`;
      case "incRunCounter":
        return `${fx.key || "rep"} ${fx.delta >= 0 ? "+" : ""}${fx.delta ?? 1}`;
      case "giveVoucher":
        return `🎟 ${fx.amount ?? 1}× ${fx.voucherType || "REGULAR"} Voucher`;
      case "giveEgg":
        return `🥚 ${fx.count ?? 1}× ${fx.tier || "RARE"} Egg`;
      case "givePokeballs":
        return `🔴 ${fx.amount || 5}× ${humanize(fx.ballType || "ULTRA_BALL")}`;
      case "changeTeraType": {
        const tp = (catalog?.types || []).find(x => x.id === fx.teraType);
        return `💎 Tera → ${tp?.label || "Type"}`;
      }
      case "addBonusType": {
        const tp = (catalog?.types || []).find(x => x.id === fx.pokemonType);
        return `🔺 +3rd Type ${tp?.label || "Type"}`;
      }
      case "upgradeShiny":
        return `✨ Shiny Tier ${(fx.variant ?? 0) + 1}`;
      case "tempBattleBoost":
        return `⚡ +${fx.stages || 1} ${fx.stat || "ATK"} (${fx.waves || 5}w)`;
      case "applyRunAura":
        return `🌌 Aura: ${fx.name || "Custom"}`;
      case "modifyShop":
        return `🏪 Shop +${fx.extraSlots || 1} slot${fx.waves ? ` (${fx.waves}w)` : ""}`;
      case "grantRandomEggMove":
        return "🥚 Random Egg Move";
      case "grantKeyItem":
        return `🔑 ${humanize(fx.itemKey || "SHINY_CHARM")}`;
      case "tradePokemon":
        return `🔄 Trade → ${fx.varRef ? t(`{{${fx.varRef}}}`) : speciesName(fx.speciesId || 133)}`;
      case "grantStarterCandy":
        return `🍬 +${fx.amount || 2} Starter Candy`;
      case "restorePP":
        return `🔋 Restore ${fx.percent ?? 100}% PP`;
      case "grantVitamin":
        return `💊 +${fx.count ?? 1} ${fx.stat || "ATK"} Vitamin`;
      case "replaceTypes": {
        const t1 = (catalog?.types || []).find(x => x.id === fx.type1)?.label || "Type";
        const t2 = fx.type2 === undefined ? null : (catalog?.types || []).find(x => x.id === fx.type2)?.label;
        return `🎨 Rewrite → ${t2 ? `${t1}/${t2}` : t1}`;
      }
      case "shuffleParty":
        return `🔀 Shuffle Party ${fx.mode === "ABILITIES" ? "Abilities" : "Types"}`;
      case "randomizeParty":
        return `🌀 Randomize Party (+${fx.minBstBoost ?? 40} BST)`;
      case "clonePartyMon":
        return "🧬 Clone Party Mon";
      case "fusePickedMons":
        return "⚗️ Fuse 2 Picked Mons";
      case "unfuseMon":
        return "✂️ Unfuse Mon";
      case "forceFormChange":
        return "🦋 Trigger Form Change";
      case "stageCue":
        return `🎭 Stage: ${humanize(fx.action || "REVEAL")}`;
      default:
        return humanize(fx.kind);
    }
  }

  function describeBranchFlowPills(branch, tokens) {
    if (!branch) {
      return [`<span class="es-flow-pill">Leave peacefully</span>`];
    }
    const pills = [];
    for (const fx of (branch.effects || []).slice(0, 3)) {
      const isNeg = [
        "takeMoney",
        "damageParty",
        "damageTarget",
        "inflictStatus",
        "removeHeldItem",
        "removePickedPokemon",
      ].includes(fx.kind);
      pills.push(
        `<span class="es-flow-pill ${isNeg ? "is-neg" : "is-pos"}">${esc(describeEffectPlain(fx, tokens))}</span>`,
      );
    }
    if ((branch.effects || []).length > 3) {
      pills.push(`<span class="es-flow-pill">+${branch.effects.length - 3} more</span>`);
    }
    if (branch.battle) {
      const b = branch.battle;
      const twists = [];
      if (b.twists?.oneVsOneTrial) {
        twists.push("1v1");
      }
      if (b.twists?.nonLethalSpar) {
        twists.push("Non-Lethal");
      }
      pills.push(
        `<span class="es-flow-pill is-battle">⚔ ${esc(humanize(b.kind))}${twists.length > 0 ? ` · ${twists.join(" ")}` : ""}</span>`,
      );
    }
    if (branch.rewards) {
      const tier = branch.rewards.guaranteedTiers?.[0];
      pills.push(`<span class="es-flow-pill is-gold">🎁 ${tier ? `${tier} Shop` : "Reward Shop"}</span>`);
    }
    if (pills.length === 0) {
      pills.push(`<span class="es-flow-pill">Leave peacefully</span>`);
    }
    return pills;
  }

  function renderActorVisual(actor, enc, size = 92) {
    const wrap = inner => {
      const cls = `es-actor-fx${actor.silhouette ? " is-silhouette" : ""}${actor.hidden ? " is-hidden-actor" : ""}`;
      return `<span class="${cls}">${inner}</span>`;
    };
    const tFile = actorTrainerFile(actor);
    if (tFile) {
      return wrap(
        `<div class="es-trainer-frame" data-es-trainer-file="${esc(tFile)}" data-es-trainer-h="${size}"></div>`,
      );
    }
    if (actor.kind === "species") {
      let id = actor.speciesId || 25;
      if (actor.varRef) {
        const v = (enc.variables || []).find(x => x.name === actor.varRef);
        if (v?.speciesPool?.[0]) {
          id = v.speciesPool[0];
        } else {
          id = actor.speciesId || 151;
        }
      }
      const sp = speciesById.get(Number(id));
      return wrap(P().pokemonSpriteHtml(sp, id, size, Boolean(actor.isShiny)));
    }
    if (actor.kind === "item") {
      let key = actor.itemKey || "LEFTOVERS";
      if (!actor.itemKey && actor.varRef) {
        const v = (enc.variables || []).find(x => x.name === actor.varRef);
        key = v?.itemPool?.[0] || "LEFTOVERS";
      }
      return wrap(P().itemSpriteHtml(key, getCustomItemsFn(), size > 56 ? 2 : 1.5));
    }
    if (actor.kind === "customSprite") {
      const src =
        actor.dataUrl
        || (actor.spriteKey
          ? `${P().RAW_ASSETS}/images/${actor.fileRoot || "mystery-encounters"}/${actor.spriteKey}.png`
          : "");
      if (src) {
        return wrap(
          `<img class="es-custom-spr" src="${esc(src)}" alt="" style="max-width:${size}px;max-height:${size}px;" />`,
        );
      }
      return `<div class="es-actor-fallback">Upload PNG</div>`;
    }
    return `<div class="es-actor-fallback">Cast</div>`;
  }

  function renderTooltipHtml(rawText, tokens) {
    const text = C().interpolateTokens(rawText || "", tokens);
    return text
      .split("\n")
      .map(line => {
        const cls = line.startsWith("(+)")
          ? "es-tip-pos"
          : line.startsWith("(-)")
            ? "es-tip-neg"
            : line.startsWith("(!)")
              ? "es-tip-spe"
              : "";
        return `<div class="${cls}">${esc(line)}</div>`;
      })
      .join("");
  }

  function renderTokenChips(enc, targetPath) {
    const vars = (enc.variables || []).map(v => v.name).filter(Boolean);
    const toks = [...(catalog?.builtinTokens || []).map(t => t.token), ...vars];
    return `
      <div class="es-token-bar">
        <span class="es-token-lbl">Insert dynamic text:</span>
        ${toks.map(t => `<button type="button" class="es-token-chip" data-es-insert-token="{{${esc(t)}}}" data-es-token-target="${esc(targetPath)}">{{${esc(t)}}}</button>`).join("")}
      </div>`;
  }

  // -------------------------------------------------------------------------
  // VIEW 1: Gallery Home (Relic Forge Style)
  // -------------------------------------------------------------------------

  function describeAuraRuleBrief(rule) {
    if (!rule || typeof rule !== "object") {
      return "Rule";
    }
    const whenBlock = typeof rule.when === "string" ? rule.when : rule.when?.block || "hook";
    const when = whenBlock.replace(/^(event|calc|cancel|check)\./, "").replace(/-/g, " ");
    const actions = Array.isArray(rule.do) ? rule.do : [];
    const fx = actions
      .map(a => {
        const b = String(a?.block || "effect").replace(/^effect\./, "");
        const pr = a?.params || {};
        if (b === "multiply-power" || b === "multiply-damage-dealt") {
          return `×${pr.multiplier ?? 1.2} dmg`;
        }
        if (b === "multiply-damage-taken") {
          return `×${pr.multiplier ?? 0.8} dmg taken`;
        }
        if (b === "stat-stages" || b === "stat-stage") {
          return `${(pr.stages ?? 1) > 0 ? "+" : ""}${pr.stages ?? 1} ${pr.stats || pr.stat || "Stat"}`;
        }
        if (b === "drain") {
          return `drain ${pr.percent ?? 15}%`;
        }
        if (b === "heal-fraction-of-max-hp") {
          return `heal 1/${pr.denominator ?? 16}`;
        }
        return b.replace(/-/g, " ");
      })
      .join(", ");
    return `${when} → ${fx || rule.key || "effect"}`;
  }

  function renderAiEncounterBar(enc) {
    if (!aiEndpoint) {
      return "";
    }
    const hasCurrent = Boolean(enc);
    const thread = hasCurrent ? getAiThread(enc.slug) : getAiThread("__gallery__");
    const chips = hasCurrent ? ES_AI_FOLLOWUP_CHIPS : ES_AI_CHIPS;
    const chipsHtml = chips
      .map(
        (c, i) =>
          `<button type="button" class="es-ai-chip" data-es-ai-chip="${i}" data-es-ai-chip-ctx="${hasCurrent ? "edit" : "new"}" ${esAi.busy ? "disabled" : ""}>✨ ${esc(c.label)}</button>`,
      )
      .join("");

    const threadHtml =
      thread.length > 0
        ? `
      <div class="es-ai-thread" data-es-ai-thread="1">
        ${thread
          .map((m, mi) => {
            if (m.role === "user") {
              return `
              <div class="es-ai-msg is-user">
                <span class="es-ai-msg-role">You</span>
                <div class="es-ai-msg-text">${esc(m.text)}</div>
              </div>`;
            }
            const changes = Array.isArray(m.changeSummary) ? m.changeSummary : [];
            return `
              <div class="es-ai-msg is-ai">
                <div class="es-ai-msg-head">
                  <span class="es-ai-msg-role">✨ AI Director</span>
                  ${
                    hasCurrent && m.snapshotBefore
                      ? `<button type="button" class="es-ai-revert-btn" data-es-ai-revert="${mi}" title="Revert encounter to state before this AI turn">↺ Revert</button>`
                      : ""
                  }
                </div>
                <div class="es-ai-msg-text">${esc(m.text)}</div>
                ${
                  changes.length > 0
                    ? `<div class="es-ai-changes">${changes.map(ch => `<span class="es-ai-change-pill">✓ ${esc(ch)}</span>`).join("")}</div>`
                    : ""
                }
              </div>`;
          })
          .join("")}
      </div>`
        : "";

    return `
      <div class="es-ai-bar">
        <div class="es-ai-head">
          <h3>✨ AI Mystery Event Director <span class="es-ai-badge">Multi-Turn Chat · V2 Auras · Gauntlets · Spawn Controls</span></h3>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="es-muted">${hasCurrent ? "Keep talking to iterate & refine this event — every turn is undoable!" : "Describe any event, boss gimmick, biome/wave spawn rule, or faction chain"}</span>
            ${thread.length > 0 ? `<button type="button" class="es-btn is-sm" data-es-ai-clear="1" ${esAi.busy ? "disabled" : ""}>Clear Chat</button>` : ""}
          </div>
        </div>
        ${threadHtml}
        <div class="es-ai-row">
          <input type="text" class="es-ai-input" data-es-ai-input="1" value="${esc(esAi.prompt)}" placeholder="${hasCurrent ? "Continue the conversation… (e.g. 'Add a 2-round gauntlet, only spawn in Volcano waves 60-150, reward Extra Shop Slot')" : "Describe a Mystery Event (e.g. 'Crimson boss in Space/Temple waves 50-150 with V2 auras & Voucher reward')…"}" ${esAi.busy ? "disabled" : ""} />
          ${
            esAi.busy
              ? `<button type="button" class="es-btn is-danger" data-es-ai-cancel="1">Cancel</button>`
              : hasCurrent
                ? `<button type="button" class="es-btn is-emerald" data-es-ai-run="edit">💬 Send &amp; Iterate</button>
                   <button type="button" class="es-btn is-gold" data-es-ai-run="new">+ Forge New</button>`
                : `<button type="button" class="es-btn is-emerald is-lg" data-es-ai-run="new">✨ Forge Mystery Event</button>`
          }
        </div>
        <div class="es-ai-chips">${chipsHtml}</div>
        ${esAi.status ? `<div class="es-ai-status"><span class="es-ai-dot"></span> ${esc(esAi.status)}</div>` : ""}
        ${esAi.error ? `<div class="es-ai-err">⚠ ${esc(esAi.error)}</div>` : ""}
      </div>`;
  }

  async function runAiEncounterForge(mode) {
    if (!aiEndpoint || esAi.busy) {
      return;
    }
    const prompt = esAi.prompt.trim();
    if (prompt.length < 3) {
      esAi.error = "Describe the Mystery Event or change you want (at least 3 characters).";
      renderContent(rootEl);
      return;
    }
    const activeEnc = mode === "edit" ? getSelected() : null;
    const prevSnapshot = activeEnc ? clone(activeEnc) : null;
    const threadBefore = activeEnc ? getAiThread(activeEnc.slug) : [];
    const conversationHistory = threadBefore.slice(-10).map(m => ({
      role: m.role,
      content:
        m.role === "assistant" && m.changeSummary?.length > 0
          ? `${m.text} Changes: ${m.changeSummary.join("; ")}`
          : m.text,
    }));

    esAi.busy = true;
    esAi.error = "";
    esAi.lastSummary = "";
    esAi.status = activeEnc
      ? `Iterating on "${activeEnc.title}" (turn ${Math.floor(threadBefore.length / 2) + 1})…`
      : "Contacting AI Mystery Event Director…";
    esAi.abortController = new AbortController();
    renderContent(rootEl);

    try {
      const res = await fetch(`${aiEndpoint.replace(/\/$/, "")}/generate-encounter`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson, application/json",
          ...window.erAiHeaders?.(),
        },
        body: JSON.stringify({
          prompt,
          currentEncounter: activeEnc || undefined,
          customConditions: Object.values(window.erConditionStudio?.getCatalog?.() || {}),
          conversationHistory: conversationHistory.length > 0 ? conversationHistory : undefined,
        }),
        signal: esAi.abortController.signal,
      });

      if (!res.ok) {
        let msg = `AI request failed (${res.status})`;
        try {
          const j = await res.json();
          if (j?.error) {
            msg = j.error;
          }
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      const ct = res.headers.get("content-type") || "";
      let finalPayload = null;

      if (ct.includes("ndjson") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) {
            break;
          }
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() || "";
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) {
              continue;
            }
            let ev = null;
            try {
              ev = JSON.parse(line);
            } catch {
              continue;
            }
            if (ev.type === "status" || ev.type === "progress") {
              esAi.status = ev.message || "Forging encounter…";
              renderContent(rootEl);
            } else if (ev.type === "result" || ev.type === "done") {
              finalPayload = ev;
            } else if (ev.type === "error") {
              throw new Error(ev.message || ev.error || "Encounter generation failed");
            }
          }
        }
      } else {
        finalPayload = await res.json();
      }

      if (!finalPayload?.encounter) {
        throw new Error("AI finished without returning an encounter blueprint.");
      }

      const bp = clone(finalPayload.encounter);
      if (activeEnc) {
        bp.id = activeEnc.id;
        bp.slug = activeEnc.slug;
        bp.enabled = Boolean(activeEnc.enabled);
        bp.version = 1;
        current[activeEnc.slug] = bp;
        selectedSlug = activeEnc.slug;
      } else {
        bp.id = nextAvailableId();
        bp.slug = uniqueSlug(bp.slug || bp.title || "ai-encounter");
        bp.enabled = false;
        bp.version = 1;
        current[bp.slug] = bp;
        selectedSlug = bp.slug;
      }

      const targetThread = getAiThread(bp.slug);
      targetThread.push({ role: "user", text: prompt });
      const summaryText = finalPayload.explanation || `Forged "${bp.title}" (${(bp.options || []).length} choices).`;
      const changeSummary = Array.isArray(finalPayload.changeSummary) ? finalPayload.changeSummary : [];
      targetThread.push({
        role: "assistant",
        text: summaryText,
        changeSummary,
        snapshotBefore: prevSnapshot,
      });

      viewMode = "workbench";
      inspectorMode = "choice";
      if (activeOptionIdx >= (bp.options || []).length) {
        activeOptionIdx = 0;
      }
      activeBranchCtx = "base";
      openPopover = null;
      resetSim();

      esAi.prompt = "";
      esAi.busy = false;
      esAi.status = "";
      esAi.abortController = null;
      esAi.lastSummary = summaryText;
      notifyChange(true);
      const thr = rootEl?.querySelector("[data-es-ai-thread]");
      if (thr) {
        thr.scrollTop = thr.scrollHeight;
      }
    } catch (err) {
      esAi.busy = false;
      esAi.status = "";
      esAi.abortController = null;
      if (err?.name === "AbortError") {
        esAi.error = "Generation cancelled.";
      } else {
        esAi.error = String(err?.message || err || "AI generation failed.");
      }
      renderContent(rootEl);
    }
  }

  function renderGalleryHome() {
    const slugs = Object.keys(current).sort();
    const q = gallerySearch.trim().toLowerCase();
    const myEncs = slugs
      .map(s => current[s])
      .filter(e => !q || `${e.title} ${e.slug} ${e.tier} ${e.description}`.toLowerCase().includes(q));
    const templates = C().ARCHETYPES.filter(
      a => !q || `${a.blueprint.title} ${a.category} ${a.badge} ${a.summary}`.toLowerCase().includes(q),
    );
    const biomes = catalog?.biomes || [];

    return `
      <div class="es-gallery">
        <div class="es-gallery-hero">
          <div>
            <div class="es-kicker">MYSTERY ENCOUNTER STUDIO · V1</div>
            <h2 class="es-hero-title">Design Roguelike Encounters Visually</h2>
            <p class="es-hero-sub">Pick real Pokémon, Trainers, Item Studio Relics & Ability Studio Innates — drag actors on stage, simulate every branch, and 1-click playtest live on Staging.</p>
          </div>
          <div class="es-hero-actions">
            <input type="search" class="es-search es-hero-search" placeholder="Search encounters or templates…" data-es-gallery-search="1" value="${esc(gallerySearch)}" />
            <button type="button" class="es-btn is-emerald is-lg" data-es-new="1">+ Blank Encounter</button>
          </div>
        </div>

        ${renderAiEncounterBar(null)}

        ${
          myEncs.length > 0
            ? `
          <div class="es-gallery-section">
            <div class="es-gallery-sec-head">
              <h3>Your Custom Encounters</h3>
              <span class="es-pill is-live">${myEncs.length} total</span>
            </div>
            <div class="es-card-grid">
              ${myEncs
                .map(e => {
                  const biomeObj = biomes.find(b => b.id === (e.stage?.previewBiome ?? e.biomes?.[0] ?? 5));
                  const bg = biomeObj ? `${P().RAW_ASSETS}/images/arenas/${biomeObj.bgKey}_bg.png` : "";
                  const leadActor = e.stage?.actors?.[0];
                  const dirty = JSON.stringify(e) !== JSON.stringify(baseline[e.slug]);
                  return `
                  <div class="es-gal-card" data-es-open="${esc(e.slug)}">
                    <div class="es-gal-banner" style="${bg ? `background-image:url('${esc(bg)}')` : ""}">
                      <div class="es-gal-banner-scrim"></div>
                      <div class="es-gal-badges">
                        <span class="es-pill tier-${esc(e.tier)}">${esc(e.tier)}</span>
                        <span class="es-pill ${e.enabled ? "is-live" : "is-draft"}">${e.enabled ? "LIVE" : "DRAFT"}</span>
                      </div>
                      <div class="es-gal-spr">${leadActor ? renderActorVisual(leadActor, e, 58) : ""}</div>
                    </div>
                    <div class="es-gal-body">
                      <div class="es-gal-title">${dirty ? "● " : ""}${esc(e.title)}</div>
                      <div class="es-gal-desc">${esc(e.description)}</div>
                      <div class="es-gal-foot">
                        <span>#${e.id} · ${(e.options || []).length} choices</span>
                        <div style="display:flex;gap:5px;">
                          <button type="button" class="es-btn is-sm is-gold" data-es-open="${esc(e.slug)}">Edit</button>
                          <button type="button" class="es-btn is-sm" data-es-dup-slug="${esc(e.slug)}" title="Duplicate">⧉</button>
                          <button type="button" class="es-btn is-sm is-danger" data-es-del-slug="${esc(e.slug)}" title="Delete">🗑</button>
                        </div>
                      </div>
                    </div>
                  </div>`;
                })
                .join("")}
            </div>
          </div>`
            : ""
        }

        <div class="es-gallery-section">
          <div class="es-gallery-sec-head">
            <h3>Start From a Curated Archetype</h3>
            <span class="es-muted">Click any template to clone into a live editable Workbench</span>
          </div>
          <div class="es-card-grid">
            ${templates
              .map(a => {
                const bp = a.blueprint;
                const biomeObj = biomes.find(b => b.id === (bp.stage?.previewBiome ?? 5));
                const bg = biomeObj ? `${P().RAW_ASSETS}/images/arenas/${biomeObj.bgKey}_bg.png` : "";
                const leadActor = bp.stage?.actors?.[0];
                return `
                <div class="es-gal-card is-template" data-es-clone-archetype="${esc(a.key)}">
                  <div class="es-gal-banner" style="${bg ? `background-image:url('${esc(bg)}')` : ""}">
                    <div class="es-gal-banner-scrim"></div>
                    <div class="es-gal-badges">
                      <span class="es-pill tier-${esc(bp.tier)}">${esc(a.category)}</span>
                      <span class="es-pill is-gold-soft">${esc(a.badge)}</span>
                    </div>
                    <div class="es-gal-spr">${leadActor ? renderActorVisual(leadActor, bp, 58) : ""}</div>
                  </div>
                  <div class="es-gal-body">
                    <div class="es-gal-title">${esc(bp.title)}</div>
                    <div class="es-gal-desc">${esc(a.summary)}</div>
                    <div class="es-gal-foot">
                      <span>${(bp.options || []).length} choices · ${esc(biomeObj?.label || "Any Biome")}</span>
                      <button type="button" class="es-btn is-sm is-gold" data-es-clone-archetype="${esc(a.key)}">Use Template →</button>
                    </div>
                  </div>
                </div>`;
              })
              .join("")}
          </div>
        </div>
      </div>`;
  }

  // -------------------------------------------------------------------------
  // Metadata Popover Drawer (Relic Forge-Style Top Pill Bar)
  // -------------------------------------------------------------------------

  function renderConditionRows(group, groupPath) {
    const g = group || { op: "AND", items: [] };
    const items = g.items || [];
    const types = catalog?.types || [];
    const weathers = catalog?.weathers || [];
    const times = catalog?.timesOfDay || [];
    const moveGroups = catalog?.moveGroups || [];
    const builtIns = catalog?.builtInEncounters || [];
    const natures = catalog?.natures || [];
    const statuses = catalog?.statuses || [];

    return `
      <div class="es-cond-box">
        <div class="es-cond-head">
          <select class="es-mini-sel" data-es-req-op="${esc(groupPath)}">
            <option value="AND" ${g.op === "AND" ? "selected" : ""}>All conditions must match</option>
            <option value="OR" ${g.op === "OR" ? "selected" : ""}>Any condition can match</option>
          </select>
          <div style="display:flex;gap:5px;">
            <button type="button" class="es-btn is-sm" data-es-req-add="${esc(groupPath)}" data-es-req-scope="party">+ Party Rule</button>
            <button type="button" class="es-btn is-sm" data-es-req-add="${esc(groupPath)}" data-es-req-scope="scene">+ Run / Money Rule</button>
          </div>
        </div>
        ${items.length === 0 ? `<div class="es-empty-note">No conditions — always satisfied.</div>` : ""}
        ${items
          .map((item, idx) => {
            const p = `${groupPath}.items.${idx}`;
            let ctrl = "";
            if (item.scope === "scene") {
              if (item.kind === "money") {
                ctrl = `<input type="number" class="es-inline-num" min="0" data-es-path="${p}.amount" value="${esc(item.amount ?? 0)}" placeholder="₽" /> <span class="es-muted">or var</span> <input type="text" class="es-inline-txt" data-es-path="${p}.varRef" value="${esc(item.varRef || "")}" placeholder="fee" />`;
              } else if (item.kind === "partySize" || item.kind === "waveRange") {
                ctrl = `<input type="number" class="es-inline-num" data-es-path="${p}.min" value="${esc(item.min ?? 1)}" /> to <input type="number" class="es-inline-num" data-es-path="${p}.max" value="${esc(item.max ?? 6)}" />`;
              } else if (item.kind === "weather") {
                const cur = item.weathers?.[0] ?? 1;
                ctrl = `<select class="es-mini-sel" data-es-num-arr="${p}.weathers">${weathers.map(w => `<option value="${w.id}" ${w.id === cur ? "selected" : ""}>${esc(w.label)}</option>`).join("")}</select>`;
              } else if (item.kind === "timeOfDay") {
                const cur = item.times?.[0] ?? 0;
                ctrl = `<select class="es-mini-sel" data-es-num-arr="${p}.times">${times.map(t => `<option value="${t.id}" ${t.id === cur ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select>`;
              } else if (item.kind === "previousEncounter") {
                const cur = item.encounterId ?? 0;
                ctrl = `<select class="es-mini-sel" data-es-num="${p}.encounterId">${builtIns.map(b => `<option value="${b.id}" ${b.id === cur ? "selected" : ""}>${esc(b.label)}</option>`).join("")}</select>`;
              } else if (item.kind === "persistentModifier") {
                const key = item.modifierKeys?.[0] || "SHINY_CHARM";
                ctrl = `<button type="button" class="es-visual-chip" data-es-pick="item" data-es-pick-arr="${p}.modifierKeys">${P().itemSpriteHtml(key, getCustomItemsFn(), 1)} <span>${esc(itemDisplayName(key))}</span></button>`;
              } else if (item.kind === "runFlag") {
                ctrl = `<input type="text" class="es-inline-txt" data-es-path="${p}.key" value="${esc(item.key || "")}" placeholder="faction.ally" /> <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.expected" ${item.expected === false ? "" : "checked"} /> is set</label>`;
              } else if (item.kind === "runCounter") {
                ctrl = `<input type="text" class="es-inline-txt" data-es-path="${p}.key" value="${esc(item.key || "")}" placeholder="syndicate_rep" />
                  <select class="es-mini-sel" data-es-path="${p}.op">${[">=", "<=", ">", "<", "=="].map(op => `<option value="${op}" ${(item.op || ">=") === op ? "selected" : ""}>${op}</option>`).join("")}</select>
                  <input type="number" class="es-inline-num" data-es-path="${p}.value" value="${esc(item.value ?? 1)}" />`;
              }
              return `
                <div class="es-cond-row">
                  <select class="es-mini-sel" data-es-req-kind="${p}">${SCENE_REQ_TYPES.map(([k, l]) => `<option value="${k}" ${item.kind === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
                  <div class="es-cond-ctrl">${ctrl}</div>
                  <button type="button" class="es-icon-del" data-es-req-del="${esc(groupPath)}" data-es-idx="${idx}">✕</button>
                </div>`;
            }

            if (item.kind === "type") {
              const cur = item.types?.[0] ?? 9;
              ctrl = `<select class="es-mini-sel" data-es-num-arr="${p}.types">${types.map(t => `<option value="${t.id}" ${t.id === cur ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select>`;
            } else if (item.kind === "moveGroup") {
              ctrl = `<select class="es-mini-sel" data-es-path="${p}.group">${moveGroups.map(mg => `<option value="${mg.key}" ${item.group === mg.key ? "selected" : ""}>${esc(mg.label)}</option>`).join("")}</select>`;
            } else if (item.kind === "species") {
              const sid = item.speciesIds?.[0] ?? 25;
              ctrl = `<button type="button" class="es-visual-chip" data-es-pick="species" data-es-pick-num-arr="${p}.speciesIds">${P().pokemonSpriteHtml(speciesById.get(sid), sid, 24)} <span>${esc(speciesName(sid))}</span></button>`;
            } else if (item.kind === "move") {
              const mid = item.moveIds?.[0] ?? 85;
              ctrl = `<button type="button" class="es-visual-chip" data-es-pick="move" data-es-pick-num-arr="${p}.moveIds"><span>${esc(moveName(mid))}</span></button>`;
            } else if (item.kind === "ability") {
              const aid = item.abilityIds?.[0] ?? 22;
              ctrl = `<button type="button" class="es-visual-chip" data-es-pick="ability" data-es-pick-num-arr="${p}.abilityIds"><span>${esc(abilityName(aid))}</span></button>`;
            } else if (item.kind === "heldItem") {
              const key = item.itemKeys?.[0] || "LEFTOVERS";
              ctrl = `<button type="button" class="es-visual-chip" data-es-pick="item" data-es-pick-arr="${p}.itemKeys">${P().itemSpriteHtml(key, getCustomItemsFn(), 1)} <span>${esc(itemDisplayName(key))}</span></button>`;
            } else if (item.kind === "nature") {
              const cur = item.natures?.[0] ?? 3;
              ctrl = `<select class="es-mini-sel" data-es-num-arr="${p}.natures">${natures.map(n => `<option value="${n.id}" ${n.id === cur ? "selected" : ""}>${esc(n.label)}</option>`).join("")}</select>`;
            } else if (item.kind === "status") {
              const cur = item.statuses?.[0] ?? 1;
              ctrl = `<select class="es-mini-sel" data-es-num-arr="${p}.statuses">${statuses.map(s => `<option value="${s.id}" ${s.id === cur ? "selected" : ""}>${esc(s.label)}</option>`).join("")}</select>`;
            } else if (item.kind === "level" || item.kind === "hpRatio") {
              const step = item.kind === "hpRatio" ? "0.05" : "1";
              ctrl = `<input type="number" step="${step}" class="es-inline-num" data-es-path="${p}.min" value="${esc(item.min ?? 0)}" /> to <input type="number" step="${step}" class="es-inline-num" data-es-path="${p}.max" value="${esc(item.max ?? 1)}" />`;
            }
            return `
              <div class="es-cond-row">
                <select class="es-mini-sel" data-es-req-kind="${p}">${PARTY_REQ_TYPES.map(([k, l]) => `<option value="${k}" ${item.kind === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
                <div class="es-cond-ctrl">${ctrl}</div>
                <button type="button" class="es-icon-del" data-es-req-del="${esc(groupPath)}" data-es-idx="${idx}">✕</button>
              </div>`;
          })
          .join("")}
      </div>`;
  }

  function renderTopPopover(enc) {
    if (!openPopover) {
      return "";
    }
    const biomes = catalog?.biomes || [];
    const tiers = catalog?.tiers || [];
    const biomeModes = catalog?.biomeModes || [];
    const disallowedModes = catalog?.disallowedModes || [];
    let body = "";
    let title = "";

    if (openPopover === "tier") {
      title = "Rarity Tier & Spawn Weight";
      body = `
        <div class="es-seg-row">
          ${tiers.map(t => `<button type="button" class="es-seg-btn ${enc.tier === t.key ? "is-on" : ""}" data-es-set-tier="${t.key}"><strong>${esc(t.label)}</strong><span>${esc(t.weightHint)}</span></button>`).join("")}
        </div>
        <div class="es-field" style="margin-top:10px;">
          <label>Relative Spawn Weight <strong style="color:var(--bf-gold-hi);">${enc.weightMultiplier ?? 1}×</strong></label>
          <input type="range" min="0.25" max="3" step="0.25" data-es-path="weightMultiplier" value="${esc(enc.weightMultiplier ?? 1)}" />
        </div>`;
    } else if (openPopover === "waves") {
      title = "Wave Window & Per-Run Limit";
      body = `
        <div class="es-grid-3">
          <div class="es-field"><label>Earliest Wave</label><input type="number" min="1" max="200" data-es-path="waveRange.min" value="${esc(enc.waveRange?.min ?? 15)}" /></div>
          <div class="es-field"><label>Latest Wave</label><input type="number" min="1" max="200" data-es-path="waveRange.max" value="${esc(enc.waveRange?.max ?? 165)}" /></div>
          <div class="es-field"><label>Max Times Per Run</label><input type="number" min="1" max="99" data-es-path="maxPerRun" value="${esc(enc.maxPerRun ?? 1)}" /></div>
        </div>
        <div class="es-grid-2" style="margin-top:10px;">
          <div class="es-field">
            <label>Exact Milestone Waves (optional, comma-separated)</label>
            <input type="text" data-es-exact-waves="1" value="${esc((enc.exactWaves || []).join(", "))}" placeholder="e.g. 50, 100, 150" />
          </div>
          <div class="es-field" style="justify-content:flex-end;">
            <label class="es-inline-chk" style="margin-top:18px;">
              <input type="checkbox" data-es-bool="guaranteedOnExactWaves" ${enc.guaranteedOnExactWaves ? "checked" : ""} />
              ⚡ Guarantee Spawn on Exact Waves
            </label>
          </div>
        </div>
        <div class="es-muted" style="margin-top:6px;">Tip: Toggle <strong>● Live in Pool</strong> in the top bar (and Commit &amp; Deploy) so this encounter spawns in real runs! Drafts only launch via <strong>▶ Test Live in Staging</strong>.</div>`;
    } else if (openPopover === "biomes") {
      title = "Where Can This Encounter Spawn?";
      body = `
        <div class="es-chip-grid" style="margin-bottom:10px;">
          ${biomeModes.map(m => `<button type="button" class="es-chip ${enc.biomeMode === m.key ? "is-on" : ""}" data-es-set-bmode="${m.key}">${esc(m.label)}</button>`).join("")}
        </div>
        ${
          enc.biomeMode === "CUSTOM"
            ? `
          <div class="es-muted" style="margin-bottom:6px;">Select which biomes can roll this encounter:</div>
          <div class="es-chip-grid">
            ${biomes.map(b => `<button type="button" class="es-chip ${(enc.biomes || []).includes(b.id) ? "is-on" : ""}" data-es-toggle-biome="${b.id}">${esc(b.label)}</button>`).join("")}
          </div>`
            : `<div class="es-muted">Click "Specific Biomes…" above if you want to hand-pick individual biomes.</div>`
        }
        <div class="es-field" style="margin-top:10px;">
          <label>Stage Preview Backdrop</label>
          <select data-es-num="stage.previewBiome">
            ${biomes.map(b => `<option value="${b.id}" ${b.id === (enc.stage?.previewBiome ?? 5) ? "selected" : ""}>${esc(b.label)}</option>`).join("")}
          </select>
        </div>`;
    } else if (openPopover === "spawn") {
      title = "Optional Spawn Conditions";
      body = `
        <div class="es-muted" style="margin-bottom:8px;">Only spawn this encounter when these run or party conditions are met:</div>
        ${renderConditionRows(enc.sceneRequirements, "sceneRequirements")}
        <div style="height:8px;"></div>
        ${renderConditionRows(enc.partyRequirements, "partyRequirements")}`;
    } else if (openPopover === "vars") {
      const vars = enc.variables || [];
      title = "Dynamic Rolled Variables (Computed on Spawn)";
      body = `
        <div class="es-muted" style="margin-bottom:8px;">Roll wave-scaled fees, random Pokémon, or mystery items once when the encounter starts, then insert <code>{{varName}}</code> in any dialogue or choice!</div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${vars
            .map((v, idx) => {
              const p = `variables.${idx}`;
              let cfg = "";
              if (v.kind === "waveMoney") {
                cfg = `<div class="es-grid-2"><div class="es-field"><label>Wave Multiplier</label><input type="number" step="0.1" data-es-path="${p}.multiplier" value="${esc(v.multiplier ?? 1)}" /></div><div class="es-field"><label>Min ₽</label><input type="number" data-es-path="${p}.minAmount" value="${esc(v.minAmount ?? 300)}" /></div></div>`;
              } else if (v.kind === "rolledPokemon") {
                cfg = `<div class="es-grid-3"><div class="es-field"><label>Source</label><select data-es-path="${p}.source">${["STARTER_COST", "BIOME", "POOL", "TYPE"].map(s => `<option value="${s}" ${v.source === s ? "selected" : ""}>${humanize(s)}</option>`).join("")}</select></div><div class="es-field"><label>Min Cost</label><input type="number" min="1" max="10" data-es-path="${p}.minCost" value="${esc(v.minCost ?? 2)}" /></div><div class="es-field"><label>Max Cost</label><input type="number" min="1" max="10" data-es-path="${p}.maxCost" value="${esc(v.maxCost ?? 6)}" /></div></div>`;
              } else if (v.kind === "rolledItem") {
                const pool = v.itemPool || [];
                cfg = `<div class="es-chip-grid">${pool.map((k, ki) => `<span class="es-visual-chip">${P().itemSpriteHtml(k, getCustomItemsFn(), 1)} ${esc(itemDisplayName(k))} <button type="button" class="es-chip-x" data-es-arr-rem="${p}.itemPool" data-es-idx="${ki}">✕</button></span>`).join("")}<button type="button" class="es-btn is-sm" data-es-pick="item" data-es-pick-push="${p}.itemPool">+ Add Item</button></div>`;
              } else if (v.kind === "partyMember") {
                cfg = `<div class="es-field"><label>Which Party Member?</label><select data-es-path="${p}.selector">${["RANDOM", "LEAD", "HIGHEST_LEVEL", "LOWEST_LEVEL", "HIGHEST_BST"].map(s => `<option value="${s}" ${v.selector === s ? "selected" : ""}>${humanize(s)}</option>`).join("")}</select></div>`;
              }
              return `
              <div class="es-row-card">
                <div class="es-row-head">
                  <input type="text" class="es-inline-code" data-es-path="${p}.name" value="${esc(v.name || "")}" placeholder="varName" />
                  <select class="es-mini-sel" data-es-var-kind="${idx}">
                    <option value="waveMoney" ${v.kind === "waveMoney" ? "selected" : ""}>Wave-Scaled ₽</option>
                    <option value="rolledPokemon" ${v.kind === "rolledPokemon" ? "selected" : ""}>Rolled Pokémon</option>
                    <option value="rolledItem" ${v.kind === "rolledItem" ? "selected" : ""}>Rolled Item / Relic</option>
                    <option value="rolledMove" ${v.kind === "rolledMove" ? "selected" : ""}>Rolled Move</option>
                    <option value="partyMember" ${v.kind === "partyMember" ? "selected" : ""}>Party Member</option>
                  </select>
                  <button type="button" class="es-icon-del" data-es-var-del="${idx}">✕</button>
                </div>
                ${cfg}
              </div>`;
            })
            .join("")}
        </div>
        <button type="button" class="es-btn is-emerald is-sm" style="margin-top:8px;" data-es-var-add="1">+ Add Dynamic Variable</button>`;
    } else if (openPopover === "settings") {
      title = "Audio, Modes & Technical ID";
      body = `
        <div class="es-grid-2">
          <div class="es-field"><label>URL / Test Slug</label><input type="text" data-es-slug="1" value="${esc(enc.slug)}" /></div>
          <div class="es-field"><label>Save-Safe ID (40000–49999)</label><input type="number" min="40000" max="49999" data-es-path="id" value="${esc(enc.id)}" /></div>
        </div>
        <div class="es-field" style="margin-top:8px;">
          <label>Encounter Music (BGM)</label>
          <select data-es-path="stage.bgm">
            <option value="">Default Biome Theme</option>
            ${bgmList.map(b => `<option value="${esc(b.key)}" ${enc.stage?.bgm === b.key ? "selected" : ""}>${esc(b.key)}</option>`).join("")}
          </select>
        </div>
        <div class="es-field" style="margin-top:8px;">
          <label>Exclude From Game Modes</label>
          <div class="es-chip-grid">
            ${disallowedModes.map(m => `<button type="button" class="es-chip ${(enc.disallowedModes || []).includes(m) ? "is-on" : ""}" data-es-toggle-arr="disallowedModes" data-es-val="${m}">${esc(humanize(m))}</button>`).join("")}
          </div>
        </div>`;
    } else if (openPopover === "addCast") {
      title = "Add Cast Member to Stage";
      body = `
        <div class="es-addcast-grid">
          <button type="button" class="es-addcast-btn" data-es-add-actor="species"><span>🐾</span><strong>Pokémon</strong><small>Search all 1,962 species & Redux forms</small></button>
          <button type="button" class="es-addcast-btn" data-es-add-actor="trainer"><span>🧢</span><strong>Trainer / ★ Custom Boss</strong><small>249 built-in classes + Custom Trainers</small></button>
          <button type="button" class="es-addcast-btn" data-es-add-actor="item"><span>💎</span><strong>Item / ★ Relic Prop</strong><small>Standard items & Item Studio relics</small></button>
          <button type="button" class="es-addcast-btn" data-es-add-actor="customSprite"><span>🖼</span><strong>Custom PNG Sprite</strong><small>Upload NPC or prop art to er-assets</small></button>
        </div>`;
    }

    return `
      <div class="es-pop-drawer">
        <div class="es-pop-head">
          <strong>${esc(title)}</strong>
          <button type="button" class="es-btn is-sm" data-es-pop-close="1">Done</button>
        </div>
        <div class="es-pop-body">${body}</div>
      </div>`;
  }

  // -------------------------------------------------------------------------
  // RIGHT INSPECTOR: Unified Choice Builder + Stage/Story + Playtest
  // -------------------------------------------------------------------------

  function renderEffectSentenceRow(fx, idx, basePath, enc) {
    const p = `${basePath}.${idx}`;
    const targetSel = `
      <select class="es-mini-sel" data-es-path="${p}.target">
        ${[
          ["PICKED", "Chosen Mon"],
          ["LEAD", "Lead Mon"],
          ["ALL_PARTY", "Whole Party"],
          ["RANDOM", "Random Mon"],
          ["HIGHEST_LEVEL", "Highest Level"],
          ["LOWEST_LEVEL", "Lowest Level"],
        ]
          .map(([k, l]) => `<option value="${k}" ${(fx.target || "LEAD") === k ? "selected" : ""}>${l}</option>`)
          .join("")}
      </select>`;
    const itemVars = (enc.variables || []).filter(v => v.kind === "rolledItem").map(v => v.name);
    const monVars = (enc.variables || []).filter(v => v.kind === "rolledPokemon").map(v => v.name);
    const moveVars = (enc.variables || []).filter(v => v.kind === "rolledMove").map(v => v.name);

    let sentence = "";
    switch (fx.kind) {
      case "giveMoney":
      case "takeMoney":
        sentence = `<span>${fx.kind === "giveMoney" ? "Give" : "Charge"}</span>
          <input type="number" class="es-inline-num" min="0" data-es-path="${p}.amount" value="${esc(fx.amount ?? 500)}" />
          <span>₽</span> <span class="es-muted">or var</span>
          <input type="text" class="es-inline-txt" data-es-path="${p}.varRef" value="${esc(fx.varRef || "")}" placeholder="fee" />`;
        break;
      case "healParty":
        sentence = `<span>Heal whole party by</span>
          <input type="number" class="es-inline-num" min="1" max="100" data-es-path="${p}.percent" value="${esc(fx.percent ?? 50)}" /><span>% HP</span>
          <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.cureStatus" ${fx.cureStatus ? "checked" : ""} /> Cure Status</label>
          <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.reviveFainted" ${fx.reviveFainted ? "checked" : ""} /> Revive</label>`;
        break;
      case "damageParty":
        sentence = `<span>Deal</span>
          <input type="number" class="es-inline-num" min="1" max="100" data-es-path="${p}.percent" value="${esc(fx.percent ?? 20)}" /><span>% HP recoil to party</span>
          <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.canFaint" ${fx.canFaint ? "checked" : ""} /> Can faint</label>`;
        break;
      case "healTarget":
      case "damageTarget":
        sentence = `<span>${fx.kind === "healTarget" ? "Heal" : "Hurt"}</span> ${targetSel} <span>by</span>
          <input type="number" class="es-inline-num" min="1" max="100" data-es-path="${p}.percent" value="${esc(fx.percent ?? 50)}" /><span>% HP</span>`;
        break;
      case "grantAbility":
        sentence = `<span>On</span> ${targetSel}
          <select class="es-mini-sel" data-es-path="${p}.slot">
            <option value="UNLOCK_ALL_INNATES" ${fx.slot === "UNLOCK_ALL_INNATES" ? "selected" : ""}>Unlock ALL ER Innates</option>
            <option value="PRIMARY" ${fx.slot === "PRIMARY" ? "selected" : ""}>Set Primary Ability</option>
            <option value="INNATE_1" ${fx.slot === "INNATE_1" ? "selected" : ""}>Set Innate Slot 1</option>
            <option value="INNATE_2" ${fx.slot === "INNATE_2" ? "selected" : ""}>Set Innate Slot 2</option>
            <option value="INNATE_3" ${fx.slot === "INNATE_3" ? "selected" : ""}>Set Innate Slot 3</option>
          </select>
          ${fx.slot === "UNLOCK_ALL_INNATES" ? "" : `<button type="button" class="es-visual-chip" data-es-pick="ability" data-es-pick-path="${p}.abilityId"><span>★ ${esc(abilityName(fx.abilityId ?? 90))}</span></button>`}`;
        break;
      case "giveHeldItem":
      case "transmuteHeldItem":
      case "givePersistentModifier": {
        const keyField =
          fx.kind === "transmuteHeldItem"
            ? "newItemKey"
            : fx.kind === "givePersistentModifier"
              ? "modifierKey"
              : "itemKey";
        const verb =
          fx.kind === "transmuteHeldItem"
            ? "Transmute item into"
            : fx.kind === "givePersistentModifier"
              ? "Give Relic"
              : "Give held item";
        const label = fx.itemVarRef ? `Rolled {{${fx.itemVarRef}}}` : itemDisplayName(fx[keyField]);
        sentence = `<span>${verb}</span>
          <button type="button" class="es-visual-chip" data-es-pick="item" data-es-pick-path="${p}.${keyField}" data-es-pick-var-path="${p}.itemVarRef" data-es-pick-vars="${esc(itemVars.join(","))}">
            ${fx.itemVarRef ? "🎲" : P().itemSpriteHtml(fx[keyField], getCustomItemsFn(), 1)} <span>${esc(label)}</span>
          </button>
          ${fx.kind === "givePersistentModifier" ? "" : `<span>to</span> ${targetSel}`}`;
        break;
      }
      case "addPokemonToParty": {
        const label = fx.varRef ? `Rolled {{${fx.varRef}}}` : speciesName(fx.speciesId ?? 25);
        sentence = `<span>Recruit</span>
          <button type="button" class="es-visual-chip" data-es-pick="species" data-es-pick-path="${p}.speciesId" data-es-pick-var-path="${p}.varRef" data-es-pick-vars="${esc(monVars.join(","))}">
            ${fx.varRef ? "🎲" : P().pokemonSpriteHtml(speciesById.get(fx.speciesId ?? 25), fx.speciesId ?? 25, 24, Boolean(fx.shiny))}
            <span>${esc(label)}</span>
          </button>
          <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.shiny" ${fx.shiny ? "checked" : ""} /> Shiny ★</label>`;
        break;
      }
      case "teachMove": {
        const label = fx.moveVarRef ? `Rolled {{${fx.moveVarRef}}}` : moveName(fx.moveId ?? 85);
        sentence = `<span>Teach</span>
          <button type="button" class="es-visual-chip" data-es-pick="move" data-es-pick-path="${p}.moveId" data-es-pick-var-path="${p}.moveVarRef" data-es-pick-vars="${esc(moveVars.join(","))}">
            <span>📘 ${esc(label)}</span>
          </button>
          <span>to</span> ${targetSel}`;
        break;
      }
      case "warpNextBiome":
        sentence = `<span>Warp run to</span>
          <select class="es-mini-sel" data-es-num="${p}.biomeId">${(catalog?.biomes || []).map(b => `<option value="${b.id}" ${b.id === (fx.biomeId ?? 31) ? "selected" : ""}>${esc(b.label)}</option>`).join("")}</select>`;
        break;
      case "queueEncounter": {
        const builtIns = catalog?.builtInEncounters || [];
        sentence = `<span>Queue</span>
          <select class="es-mini-sel" data-es-num="${p}.encounterId">${Object.values(current)
            .map(
              ce =>
                `<option value="${ce.id}" ${ce.id === fx.encounterId ? "selected" : ""}>★ ${esc(ce.title)}</option>`,
            )
            .join(
              "",
            )}${builtIns.map(b => `<option value="${b.id}" ${b.id === fx.encounterId ? "selected" : ""}>${esc(b.label)}</option>`).join("")}</select>
          <input type="text" class="es-inline-txt" style="width:120px;" data-es-path="${p}.encounterSlug" value="${esc(fx.encounterSlug || "")}" placeholder="or custom-slug" />
          <input type="number" class="es-inline-num" min="1" max="100" data-es-path="${p}.spawnPercent" value="${esc(fx.spawnPercent ?? 60)}" /><span>%</span>`;
        break;
      }
      case "showMessage":
        sentence = `<input type="text" class="es-inline-txt" style="flex:1;" data-es-path="${p}.text" value="${esc(fx.text || "")}" placeholder="Message text…" />`;
        break;
      case "inflictStatus":
        sentence = `<span>Inflict</span> <select class="es-mini-sel" data-es-num="${p}.status">${(catalog?.statuses || []).map(s => `<option value="${s.id}" ${s.id === fx.status ? "selected" : ""}>${esc(s.label)}</option>`).join("")}</select> <span>on</span> ${targetSel}`;
        break;
      case "changeNature":
        sentence = `<span>Change</span> ${targetSel} <span>to</span> <select class="es-mini-sel" data-es-num="${p}.nature">${(catalog?.natures || []).map(n => `<option value="${n.id}" ${n.id === fx.nature ? "selected" : ""}>${esc(n.label)}</option>`).join("")}</select>`;
        break;
      case "grantLevels":
      case "boostIVs":
      case "changeFriendship":
      case "grantExp": {
        const key =
          fx.kind === "grantLevels"
            ? "levels"
            : fx.kind === "boostIVs"
              ? "amount"
              : fx.kind === "grantExp"
                ? "baseExp"
                : "delta";
        const unit =
          fx.kind === "grantLevels"
            ? "levels"
            : fx.kind === "boostIVs"
              ? "IVs"
              : fx.kind === "grantExp"
                ? "EXP"
                : "friendship";
        sentence = `<span>Give</span> <input type="number" class="es-inline-num" data-es-path="${p}.${key}" value="${esc(fx[key] ?? 5)}" /> <span>${unit} to</span> ${targetSel}`;
        break;
      }
      case "setRunFlag":
        sentence = `<span>Set Run Flag</span>
          <input type="text" class="es-inline-txt" data-es-path="${p}.key" value="${esc(fx.key || "")}" placeholder="faction.ally" />
          <span>=</span>
          <input type="text" class="es-inline-txt" style="width:72px;" data-es-path="${p}.value" value="${esc(fx.value ?? "true")}" />`;
        break;
      case "incRunCounter":
        sentence = `<span>Adjust Counter</span>
          <input type="text" class="es-inline-txt" data-es-path="${p}.key" value="${esc(fx.key || "")}" placeholder="syndicate_rep" />
          <span>by</span>
          <input type="number" class="es-inline-num" data-es-path="${p}.delta" value="${esc(fx.delta ?? 1)}" />`;
        break;
      case "giveVoucher":
        sentence = `<span>Grant</span>
          <input type="number" class="es-inline-num" min="1" max="5" data-es-path="${p}.amount" value="${esc(fx.amount ?? 1)}" />
          <span>×</span>
          <select class="es-mini-sel" data-es-path="${p}.voucherType">
            ${["REGULAR", "PLUS", "PREMIUM"].map(t => `<option value="${t}" ${(fx.voucherType || "REGULAR") === t ? "selected" : ""}>${t} Voucher</option>`).join("")}
          </select>`;
        break;
      case "giveEgg":
        sentence = `<span>Grant</span>
          <input type="number" class="es-inline-num" min="1" max="3" data-es-path="${p}.count" value="${esc(fx.count ?? 1)}" />
          <span>×</span>
          <select class="es-mini-sel" data-es-path="${p}.tier">
            ${["COMMON", "RARE", "EPIC", "LEGENDARY", "MANAPHY"].map(t => `<option value="${t}" ${(fx.tier || "RARE") === t ? "selected" : ""}>${t} Egg</option>`).join("")}
          </select>`;
        break;
      case "givePokeballs":
        sentence = `<span>Give</span>
          <input type="number" class="es-inline-num" min="1" max="20" data-es-path="${p}.amount" value="${esc(fx.amount ?? 5)}" />
          <span>×</span>
          <select class="es-mini-sel" data-es-path="${p}.ballType">
            ${["POKEBALL", "GREAT_BALL", "ULTRA_BALL", "ROGUE_BALL", "MASTER_BALL"].map(t => `<option value="${t}" ${(fx.ballType || "ULTRA_BALL") === t ? "selected" : ""}>${humanize(t)}</option>`).join("")}
          </select>`;
        break;
      case "changeTeraType":
        sentence = `<span>Set</span> ${targetSel} <span>Tera Type →</span>
          <select class="es-mini-sel" data-es-num="${p}.teraType">${(catalog?.types || []).map(t => `<option value="${t.id}" ${t.id === (fx.teraType ?? 0) ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select>`;
        break;
      case "addBonusType":
        sentence = `<span>Add 3rd Type</span>
          <select class="es-mini-sel" data-es-num="${p}.pokemonType">${(catalog?.types || []).map(t => `<option value="${t.id}" ${t.id === (fx.pokemonType ?? 15) ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select>
          <span>to</span> ${targetSel}`;
        break;
      case "upgradeShiny":
        sentence = `<span>Upgrade</span> ${targetSel} <span>to</span>
          <select class="es-mini-sel" data-es-num="${p}.variant">
            <option value="0" ${(fx.variant ?? 0) === 0 ? "selected" : ""}>★ Shiny (Tier 1)</option>
            <option value="1" ${fx.variant === 1 ? "selected" : ""}>★★ Rare Shiny (Tier 2)</option>
            <option value="2" ${fx.variant === 2 ? "selected" : ""}>★★★ Epic Shiny (Tier 3)</option>
          </select>`;
        break;
      case "tempBattleBoost":
        sentence = `<span>Boost</span>
          <select class="es-mini-sel" data-es-path="${p}.stat">
            ${["ATK", "DEF", "SPATK", "SPDEF", "SPD", "CRIT"].map(st => `<option value="${st}" ${(fx.stat || "ATK") === st ? "selected" : ""}>${st}</option>`).join("")}
          </select>
          <span>+</span><input type="number" class="es-inline-num" min="1" max="6" data-es-path="${p}.stages" value="${esc(fx.stages ?? 1)}" />
          <span>for</span><input type="number" class="es-inline-num" min="1" max="20" data-es-path="${p}.waves" value="${esc(fx.waves ?? 5)}" /><span>waves</span>`;
        break;
      case "applyRunAura":
        sentence = `<span>🌌 Run Aura</span>
          <input type="text" class="es-inline-txt" data-es-path="${p}.name" value="${esc(fx.name || "Run Aura")}" />
          <select class="es-mini-sel" data-es-path="${p}.target">
            <option value="player-side" ${(fx.target || "player-side") === "player-side" ? "selected" : ""}>Player Side</option>
            <option value="field" ${fx.target === "field" ? "selected" : ""}>Field</option>
          </select>
          <span class="es-aura-rule-chip">${(fx.rules || []).length} V2 rule${(fx.rules || []).length === 1 ? "" : "s"}</span>`;
        break;
      case "modifyShop":
        sentence = `<span>🏪 Shop</span>
          <label class="es-muted">+Slots <input type="number" class="es-inline-num" min="0" max="3" data-es-path="${p}.extraSlots" value="${esc(fx.extraSlots ?? 1)}" /></label>
          <label class="es-muted">Waves (0=perm) <input type="number" class="es-inline-num" min="0" max="25" data-es-path="${p}.waves" value="${esc(fx.waves ?? 0)}" /></label>
          <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.healDiscount" ${fx.healDiscount ? "checked" : ""} /> Heal Disc.</label>
          <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.moneyInterest" ${fx.moneyInterest ? "checked" : ""} /> Interest</label>`;
        break;
      case "grantRandomEggMove":
        sentence = `<span>🥚 Teach real species Egg Move to</span> ${targetSel}`;
        break;
      case "grantKeyItem":
        sentence = `<span>🔑 Grant Key Item</span>
          <select class="es-mini-sel" data-es-path="${p}.itemKey">
            ${[
              "MEGA_BRACELET",
              "TERA_ORB",
              "DYNAMAX_BAND",
              "DNA_SPLICERS",
              "LOCK_CAPSULE",
              "SHINY_CHARM",
              "ABILITY_CHARM",
              "CATCHING_CHARM",
              "HEALING_CHARM",
              "EXP_CHARM",
              "SUPER_EXP_CHARM",
              "AMULET_COIN",
              "GOLDEN_POKEBALL",
              "MAP",
            ]
              .map(
                k =>
                  `<option value="${k}" ${(fx.itemKey || "MEGA_BRACELET") === k ? "selected" : ""}>${humanize(k)}</option>`,
              )
              .join("")}
          </select>`;
        break;
      case "tradePokemon": {
        const label = fx.varRef ? `Rolled {{${fx.varRef}}}` : speciesName(fx.speciesId ?? 133);
        sentence = `<span>🔄 Trade chosen/lead mon for</span>
          <button type="button" class="es-visual-chip" data-es-pick="species" data-es-pick-path="${p}.speciesId" data-es-pick-var-path="${p}.varRef" data-es-pick-vars="${esc(monVars.join(","))}">
            ${fx.varRef ? "🎲" : P().pokemonSpriteHtml(speciesById.get(fx.speciesId ?? 133), fx.speciesId ?? 133, 24, Boolean(fx.shiny))}
            <span>${esc(label)}</span>
          </button>
          <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.shiny" ${fx.shiny ? "checked" : ""} /> Shiny</label>`;
        break;
      }
      case "grantStarterCandy":
        sentence = `<span>🍬 Grant</span>
          <input type="number" class="es-in-num" min="1" max="25" data-es-path="${p}.amount" value="${esc(fx.amount ?? 3)}" />
          <span>Starter Candy for</span> ${targetSel}`;
        break;
      case "restorePP":
        sentence = `<span>🔋 Restore</span>
          <input type="number" class="es-in-num" min="1" max="100" data-es-path="${p}.percent" value="${esc(fx.percent ?? 100)}" />%
          <span>Move PP on</span> ${targetSel}`;
        break;
      case "grantVitamin":
        sentence = `<span>💊 Grant</span>
          <input type="number" class="es-in-num" min="1" max="10" data-es-path="${p}.count" value="${esc(fx.count ?? 1)}" />×
          <select class="es-in-sel" data-es-path="${p}.stat">
            ${["HP", "ATK", "DEF", "SPATK", "SPDEF", "SPD"]
              .map(st => `<option value="${st}" ${(fx.stat || "ATK") === st ? "selected" : ""}>${st}</option>`)
              .join("")}
          </select>
          <span>Vitamin to</span> ${targetSel}`;
        break;
      case "replaceTypes":
        sentence = `<span>🎨 Rewrite</span> ${targetSel} <span>types →</span>
          <select class="es-in-sel" data-es-path="${p}.type1" data-es-num="1">
            ${(catalog?.types || []).map(tp => `<option value="${tp.id}" ${Number(fx.type1 ?? 0) === tp.id ? "selected" : ""}>${esc(tp.label)}</option>`).join("")}
          </select>
          <span>/</span>
          <select class="es-in-sel" data-es-path="${p}.type2" data-es-num="1">
            <option value="">(Mono-type)</option>
            ${(catalog?.types || []).map(tp => `<option value="${tp.id}" ${Number(fx.type2) === tp.id ? "selected" : ""}>${esc(tp.label)}</option>`).join("")}
          </select>`;
        break;
      case "shuffleParty":
        sentence = `<span>🔀 Shuffle all living party</span>
          <select class="es-in-sel" data-es-path="${p}.mode">
            <option value="TYPES" ${(fx.mode || "TYPES") === "TYPES" ? "selected" : ""}>Types</option>
            <option value="ABILITIES" ${fx.mode === "ABILITIES" ? "selected" : ""}>Abilities</option>
          </select>`;
        break;
      case "randomizeParty":
        sentence = `<span>🌀 Randomize entire party (+</span>
          <input type="number" class="es-in-num" min="0" max="200" data-es-path="${p}.minBstBoost" value="${esc(fx.minBstBoost ?? 40)}" />
          <span>BST)</span>`;
        break;
      case "clonePartyMon":
        sentence = `<span>🧬 Clone</span> ${targetSel} <span>into open party slot</span>`;
        break;
      case "fusePickedMons":
        sentence = "<span>⚗️ DNA-Fuse 1st &amp; 2nd Picked Party Pokémon ({{chosenMon}} + {{chosenMon2}})</span>";
        break;
      case "unfuseMon":
        sentence = `<span>✂️ Unfuse</span> ${targetSel}`;
        break;
      case "forceFormChange":
        sentence = `<span>🦋 Trigger Form Change on</span> ${targetSel}
          <span>(form #</span><input type="number" class="es-in-num" min="0" max="20" data-es-path="${p}.formIndex" value="${esc(fx.formIndex ?? "")}" placeholder="next" /><span>)</span>`;
        break;
      case "stageCue":
        sentence = `<span>🎭 Stage Cue:</span>
          <select class="es-in-sel" data-es-path="${p}.action">
            ${[
              ["REVEAL", "Reveal Silhouette"],
              ["SHOW", "Show Actor"],
              ["HIDE", "Hide Actor"],
              ["SLIDE_OUT", "Slide Actor Out"],
              ["FLASH_TINT", "Screen Flash Tint"],
            ]
              .map(([k, l]) => `<option value="${k}" ${(fx.action || "REVEAL") === k ? "selected" : ""}>${l}</option>`)
              .join("")}
          </select>
          ${
            fx.action === "FLASH_TINT"
              ? `<input type="color" data-es-path="${p}.tintHex" value="${esc(fx.tintHex || "#a855f7")}" style="width:32px;height:24px;padding:1px;" />`
              : `<span>actor #</span><input type="number" class="es-in-num" min="0" max="3" data-es-path="${p}.actorIndex" value="${esc(fx.actorIndex ?? 0)}" />`
          }`;
        break;
      default:
        sentence = `<span>${esc(humanize(fx.kind))}</span> ${fx.kind === "removePickedPokemon" ? "" : targetSel}`;
    }

    return `
      <div class="es-fx-sentence">
        <div class="es-fx-sentence-body">${sentence}</div>
        <button type="button" class="es-icon-del" data-es-fx-del="${esc(basePath)}" data-es-idx="${idx}" title="Remove effect">✕</button>
      </div>`;
  }

  function renderChoiceInspector(enc) {
    const opt = getActiveOption(enc);
    if (!opt) {
      return "";
    }
    const oi = activeOptionIdx;
    const op = `options.${oi}`;
    const { branch, path: branchPath } = getBranchInfo(opt);
    const isSpecialMode = opt.mode === "DEFAULT_OR_SPECIAL" || opt.mode === "DISABLED_OR_SPECIAL";
    const monVars = (enc.variables || []).filter(v => v.kind === "rolledPokemon").map(v => v.name);
    const weathers = catalog?.weathers || [];
    const terrains = catalog?.terrains || [];
    const arenaTags = catalog?.arenaTags || [];

    return `
      <div class="es-insp-scroll">
        <!-- 1. BUTTON & AVAILABILITY -->
        <div class="es-card">
          <div class="es-card-h">
            <span>Choice ${oi + 1} Button & Rules</span>
            ${(enc.options || []).length > 2 ? `<button type="button" class="es-btn is-sm is-danger" data-es-opt-del="${oi}">Delete Choice</button>` : ""}
          </div>
          <div class="es-field">
            <label>Button Text <span class="es-meter ${(opt.label || "").length > 32 ? "is-over" : ""}" data-es-label-meter="1">${(opt.label || "").length}/32</span></label>
            <input type="text" data-es-live="1" data-es-path="${op}.label" value="${esc(opt.label)}" />
            ${renderTokenChips(enc, `${op}.label`)}
          </div>
          <div class="es-grid-2">
            <div class="es-field">
              <label>Availability</label>
              <select data-es-opt-mode="${oi}">
                <option value="DEFAULT" ${opt.mode === "DEFAULT" ? "selected" : ""}>Always Available</option>
                <option value="DISABLED_OR_DEFAULT" ${opt.mode === "DISABLED_OR_DEFAULT" ? "selected" : ""}>Locked Until Condition Met</option>
                <option value="DEFAULT_OR_SPECIAL" ${opt.mode === "DEFAULT_OR_SPECIAL" ? "selected" : ""}>Normal → ★ Gold Special</option>
                <option value="DISABLED_OR_SPECIAL" ${opt.mode === "DISABLED_OR_SPECIAL" ? "selected" : ""}>Locked → ★ Secret Gold</option>
              </select>
            </div>
            <div class="es-field">
              <label>Hover Tooltip</label>
              <select data-es-path="${op}.tooltipMode">
                <option value="AUTO" ${opt.tooltipMode === "AUTO" ? "selected" : ""}>Auto (+)/(-)/(!) Summary</option>
                <option value="MYSTERIOUS" ${opt.tooltipMode === "MYSTERIOUS" ? "selected" : ""}>Mysterious (???)</option>
                <option value="MANUAL" ${opt.tooltipMode === "MANUAL" ? "selected" : ""}>Custom Text</option>
              </select>
            </div>
          </div>
          ${opt.tooltipMode === "MANUAL" ? `<div class="es-field"><label>Custom Tooltip</label><textarea data-es-path="${op}.manualTooltip">${esc(opt.manualTooltip || "")}</textarea></div>` : ""}
          ${opt.mode === "DEFAULT" ? "" : `<div style="margin-top:4px;"><div class="es-sub-lbl">Unlock Condition</div>${renderConditionRows(opt.primaryRequirements, `${op}.primaryRequirements`)}</div>`}
          ${isSpecialMode ? `<div style="margin-top:4px;"><div class="es-sub-lbl" style="color:var(--bf-gold-hi);">★ Gold Special Condition</div>${renderConditionRows(opt.specialRequirements, `${op}.specialRequirements`)}</div>` : ""}
        </div>

        <!-- 2. UPFRONT COST / PICKER -->
        <div class="es-card">
          <div class="es-card-h"><span>Upfront Cost or Selection (Cancellable)</span></div>
          <div class="es-picker-strip">
            ${[
              ["NONE", "Free"],
              ["PAY_MONEY", "₽ Pay"],
              ["PICK_PARTY_MON", "🐾 Pick Mon"],
              ["PICK_HELD_ITEM", "🎒 Pick Item"],
              ["PICK_MOVE", "📘 Pick Move"],
            ]
              .map(
                ([k, l]) =>
                  `<button type="button" class="es-mini-pill ${(opt.picker?.kind || "NONE") === k ? "is-on" : ""}" data-es-set-picker="${oi}:${k}">${l}</button>`,
              )
              .join("")}
          </div>
          ${
            opt.picker?.kind === "PAY_MONEY"
              ? `
            <div class="es-grid-2" style="margin-top:6px;">
              <div class="es-field"><label>Flat Cost (₽)</label><input type="number" min="0" data-es-path="${op}.picker.amount" value="${esc(opt.picker.amount ?? 0)}" /></div>
              <div class="es-field"><label>Or Dynamic Var</label><input type="text" data-es-path="${op}.picker.varRef" value="${esc(opt.picker.varRef || "")}" placeholder="e.g. fee" /></div>
            </div>`
              : ""
          }
          ${
            opt.picker?.kind && opt.picker.kind !== "NONE"
              ? `
            <div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--bf-border);">
              <div class="es-sub-lbl">Optional Chained 2nd Picker (e.g. {{chosenMon2}} for Fusion)</div>
              <div class="es-picker-strip">
                ${[
                  ["NONE", "None"],
                  ["PICK_PARTY_MON", "🐾 2nd Mon"],
                  ["PAY_MONEY", "₽ Pay"],
                  ["PICK_HELD_ITEM", "🎒 Item"],
                  ["PICK_MOVE", "📘 Move"],
                ]
                  .map(
                    ([k, l]) =>
                      `<button type="button" class="es-mini-pill ${(opt.secondaryPicker?.kind || "NONE") === k ? "is-on" : ""}" data-es-set-sec-picker="${oi}:${k}">${l}</button>`,
                  )
                  .join("")}
              </div>
              ${
                opt.secondaryPicker?.kind === "PAY_MONEY"
                  ? `<div class="es-grid-2" style="margin-top:6px;">
                      <div class="es-field"><label>2nd Cost (₽)</label><input type="number" min="0" data-es-path="${op}.secondaryPicker.amount" value="${esc(opt.secondaryPicker.amount ?? 0)}" /></div>
                      <div class="es-field"><label>Or Dynamic Var</label><input type="text" data-es-path="${op}.secondaryPicker.varRef" value="${esc(opt.secondaryPicker.varRef || "")}" placeholder="e.g. fee" /></div>
                    </div>`
                  : ""
              }
            </div>`
              : ""
          }
        </div>

        <!-- 3. OUTCOME STRUCTURE -->
        <div class="es-card">
          <div class="es-card-h">
            <span>What Happens Next?</span>
            <div class="es-picker-strip">
              ${[
                ["DIRECT", "Direct"],
                ["WEIGHTED_RNG", "Chance %"],
                ["SUB_CHOICE", "Loop"],
              ]
                .map(
                  ([k, l]) =>
                    `<button type="button" class="es-mini-pill ${opt.outcome?.kind === k ? "is-on" : ""}" data-es-set-outcome="${oi}:${k}">${l}</button>`,
                )
                .join("")}
            </div>
          </div>

          ${
            isSpecialMode
              ? `
            <div class="es-branch-tabs">
              <button type="button" class="es-branch-tab ${activeBranchCtx === "special" ? "" : "is-on"}" data-es-branch-ctx="base">Normal Outcome</button>
              <button type="button" class="es-branch-tab is-gold ${activeBranchCtx === "special" ? "is-on" : ""}" data-es-branch-ctx="special">★ Gold Special Outcome</button>
            </div>`
              : ""
          }

          ${
            opt.outcome?.kind === "WEIGHTED_RNG" && activeBranchCtx !== "special"
              ? `
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="es-muted">Total weight: <strong style="color:${(opt.outcome.entries || []).reduce((s, e) => s + (Number(e.weight) || 0), 0) === 100 ? "#6ee7b7" : "#fb7185"};">${(opt.outcome.entries || []).reduce((s, e) => s + (Number(e.weight) || 0), 0)}%</strong></span>
              <button type="button" class="es-btn is-sm" data-es-rng-add="${oi}">+ Outcome</button>
            </div>
            <div class="es-branch-tabs">
              ${(opt.outcome.entries || []).map((e, ri) => `<button type="button" class="es-branch-tab ${activeBranchCtx === `rng:${ri}` || (activeBranchCtx === "base" && ri === 0) ? "is-on" : ""}" data-es-branch-ctx="rng:${ri}">${e.weight}% ${esc(e.label)}</button>`).join("")}
            </div>
            ${(() => {
              const ri = activeBranchCtx.startsWith("rng:") ? Number(activeBranchCtx.slice(4)) : 0;
              const entry = opt.outcome.entries?.[ri];
              if (!entry) {
                return "";
              }
              return `<div class="es-grid-2">
                <div class="es-field"><label>Roll Label</label><input type="text" data-es-path="${op}.outcome.entries.${ri}.label" value="${esc(entry.label)}" /></div>
                <div class="es-field"><label>Chance (%)</label><input type="number" min="1" max="100" data-es-path="${op}.outcome.entries.${ri}.weight" value="${esc(entry.weight)}" /></div>
              </div>`;
            })()}`
              : ""
          }

          ${
            opt.outcome?.kind === "SUB_CHOICE" && activeBranchCtx !== "special"
              ? `
            <div class="es-grid-2">
              <div class="es-field"><label>Follow-Up Prompt</label><input type="text" data-es-path="${op}.outcome.prompt" value="${esc(opt.outcome.prompt || "")}" /></div>
              <div class="es-field"><label>Max Loops (1–5)</label><input type="number" min="1" max="5" data-es-path="${op}.outcome.maxDepth" value="${esc(opt.outcome.maxDepth ?? 3)}" /></div>
            </div>
            <div class="es-branch-tabs">
              ${(opt.outcome.choices || []).map((c, ci) => `<button type="button" class="es-branch-tab ${activeBranchCtx === `sub:${ci}` || (activeBranchCtx === "base" && ci === 0) ? "is-on" : ""}" data-es-branch-ctx="sub:${ci}">${esc(c.label)}${c.continueLoop ? " ↻" : ""}</button>`).join("")}
              ${(opt.outcome.choices || []).length < 4 ? `<button type="button" class="es-btn is-sm" data-es-sub-add="${oi}">+</button>` : ""}
            </div>
            ${(() => {
              const ci = activeBranchCtx.startsWith("sub:") ? Number(activeBranchCtx.slice(4)) : 0;
              const ch = opt.outcome.choices?.[ci];
              if (!ch) {
                return "";
              }
              const sp = `${op}.outcome.choices.${ci}`;
              return `<div class="es-grid-2">
                <div class="es-field"><label>Sub-Choice Label</label><input type="text" data-es-path="${sp}.label" value="${esc(ch.label)}" /></div>
                <label class="es-inline-chk" style="margin-top:18px;"><input type="checkbox" data-es-bool="${sp}.continueLoop" ${ch.continueLoop ? "checked" : ""} /> Repeat Loop ↻</label>
              </div>
              <div style="margin-top:6px;">
                <div class="es-sub-lbl">Sub-Choice Picker (Optional)</div>
                <div class="es-picker-strip">
                  ${[
                    ["NONE", "Free"],
                    ["PAY_MONEY", "₽ Pay"],
                    ["PICK_PARTY_MON", "🐾 Pick Mon"],
                    ["PICK_HELD_ITEM", "🎒 Pick Item"],
                    ["PICK_MOVE", "📘 Pick Move"],
                  ]
                    .map(
                      ([k, l]) =>
                        `<button type="button" class="es-mini-pill ${(ch.picker?.kind || "NONE") === k ? "is-on" : ""}" data-es-set-sub-picker="${oi}:${ci}:${k}">${l}</button>`,
                    )
                    .join("")}
                </div>
                ${
                  ch.picker?.kind === "PAY_MONEY"
                    ? `<div class="es-grid-2" style="margin-top:4px;">
                        <div class="es-field"><label>Cost (₽)</label><input type="number" min="0" data-es-path="${sp}.picker.amount" value="${esc(ch.picker.amount ?? 0)}" /></div>
                        <div class="es-field"><label>Or Var</label><input type="text" data-es-path="${sp}.picker.varRef" value="${esc(ch.picker.varRef || "")}" placeholder="e.g. fee" /></div>
                      </div>`
                    : ""
                }
              </div>
              <div style="margin-top:6px;">
                <div class="es-sub-lbl">Sub-Choice Gate Conditions (locks button if unmet)</div>
                ${renderConditionRows(ch.requirements, `${sp}.requirements`)}
                ${
                  ch.requirements?.items?.length > 0
                    ? `<div class="es-field" style="margin-top:4px;"><label>Locked Tooltip</label><input type="text" data-es-path="${sp}.disabledTooltip" value="${esc(ch.disabledTooltip || "")}" placeholder="e.g. Need more Pokédollars!" /></div>`
                    : ""
                }
              </div>`;
            })()}`
              : ""
          }

          ${
            branch
              ? `
            <!-- DIALOGUE -->
            <div class="es-sub-section">
              <div class="es-sub-head">
                <span>Dialogue Lines</span>
                <button type="button" class="es-btn is-sm" data-es-dialogue-add="${esc(branchPath)}.dialogue">+ Line</button>
              </div>
              ${(branch.dialogue || [])
                .map(
                  (d, di) => `
                <div class="es-beat-row">
                  <input type="text" class="es-beat-spk" data-es-path="${branchPath}.dialogue.${di}.speaker" value="${esc(d.speaker || "")}" placeholder="Speaker (opt)" />
                  <input type="text" class="es-beat-txt" data-es-path="${branchPath}.dialogue.${di}.text" value="${esc(d.text || "")}" placeholder="What happens…" />
                  <button type="button" class="es-icon-del" data-es-dialogue-del="${esc(branchPath)}.dialogue" data-es-idx="${di}">✕</button>
                </div>`,
                )
                .join("")}
            </div>

            <!-- EFFECTS -->
            <div class="es-sub-section">
              <div class="es-sub-head">
                <span>Effects (${(branch.effects || []).length})</span>
                <button type="button" class="es-btn is-sm is-emerald" data-es-pick="effect" data-es-pick-fx-path="${esc(branchPath)}.effects">+ Add Effect</button>
              </div>
              ${(branch.effects || []).length === 0 ? `<div class="es-empty-note">No direct effects — add heals, money, items, abilities, or biome warps.</div>` : ""}
              ${(branch.effects || []).map((fx, fi) => renderEffectSentenceRow(fx, fi, `${branchPath}.effects`, enc)).join("")}
            </div>

            <!-- INLINE BATTLE BLOCK -->
            <div class="es-sub-section">
              <div class="es-sub-head">
                <span>⚔ Battle & Twists</span>
                <button type="button" class="es-btn is-sm ${branch.battle ? "is-danger" : "is-gold"}" data-es-battle-toggle="${esc(branchPath)}">
                  ${branch.battle ? "Remove Battle" : "+ Trigger Battle"}
                </button>
              </div>
              ${
                branch.battle
                  ? `
                <div class="es-battle-panel">
                  <div class="es-picker-strip">
                    ${[
                      ["WILD_SINGLE", "Wild"],
                      ["WILD_DOUBLE", "Double"],
                      ["BOSS", "Boss"],
                      ["TRAINER", "Trainer"],
                      ["CUSTOM_TRAINER", "★ Custom Boss"],
                    ]
                      .map(
                        ([k, l]) =>
                          `<button type="button" class="es-mini-pill ${branch.battle.kind === k ? "is-on" : ""}" data-es-set-bkind="${esc(branchPath)}.battle:${k}">${l}</button>`,
                      )
                      .join("")}
                  </div>
                  ${
                    branch.battle.kind === "CUSTOM_TRAINER" || branch.battle.kind === "TRAINER"
                      ? `
                    <div style="display:flex;align-items:center;gap:8px;margin-top:6px;">
                      <button type="button" class="es-visual-chip is-lg" data-es-pick="trainer" data-es-pick-battle-trainer="${esc(branchPath)}.battle">
                        <span>🧢 ${esc(branch.battle.kind === "CUSTOM_TRAINER" ? (branch.battle.customTrainerKey ? `★ ${branch.battle.customTrainerKey}` : "Choose Custom Trainer…") : humanize(trainerClasses[branch.battle.trainerType ?? 0]?.name || "Trainer"))}</span>
                      </button>
                      <div class="es-field" style="width:92px;"><label>Lvl +/-</label><input type="number" data-es-path="${branchPath}.battle.levelAdditiveModifier" value="${esc(branch.battle.levelAdditiveModifier ?? 0)}" /></div>
                    </div>`
                      : ""
                  }
                  ${
                    branch.battle.kind === "CUSTOM_TRAINER"
                      ? ""
                      : `
                    <div class="es-sub-head" style="margin-top:8px;">
                      <span>Enemy Pokémon (${(branch.battle.enemies || []).length})</span>
                      <button type="button" class="es-btn is-sm is-emerald" data-es-enemy-add="${esc(branchPath)}.battle.enemies">+ Add Enemy</button>
                    </div>
                    ${(branch.battle.enemies || [])
                      .map((en, ei) => {
                        const ep = `${branchPath}.battle.enemies.${ei}`;
                        const enLabel = en.varRef ? `Rolled {{${en.varRef}}}` : speciesName(en.speciesId ?? 150);
                        return `
                        <div class="es-enemy-card">
                          <div class="es-enemy-top">
                            <button type="button" class="es-visual-chip" data-es-pick="species" data-es-pick-path="${ep}.speciesId" data-es-pick-var-path="${ep}.varRef" data-es-pick-vars="${esc(monVars.join(","))}">
                              ${en.varRef ? "🎲" : P().pokemonSpriteHtml(speciesById.get(en.speciesId ?? 150), en.speciesId ?? 150, 28, Boolean(en.shiny))}
                              <span>${esc(enLabel)}</span>
                            </button>
                            <div style="display:flex;gap:5px;align-items:center;">
                              <span class="es-muted">Bars</span><input type="number" class="es-inline-num" min="1" max="8" data-es-path="${ep}.bossSegments" value="${esc(en.bossSegments ?? 3)}" />
                              <span class="es-muted">Omni+</span><input type="number" class="es-inline-num" min="0" max="6" data-es-path="${ep}.omniBoost" value="${esc(en.omniBoost ?? 0)}" />
                              <button type="button" class="es-icon-del" data-es-enemy-del="${esc(branchPath)}.battle.enemies" data-es-idx="${ei}">✕</button>
                            </div>
                          </div>
                          <div class="es-enemy-chips">
                            <button type="button" class="es-visual-chip is-xs" data-es-pick="ability" data-es-pick-path="${ep}.abilityId">
                              Ability: ${esc(en.abilityId ? abilityName(en.abilityId) : "Default")}
                            </button>
                            <button type="button" class="es-visual-chip is-xs" data-es-pick="ability" data-es-pick-path="${ep}.innateAbilityId">
                              Innate: ${esc(en.innateAbilityId ? abilityName(en.innateAbilityId) : "Default")}
                            </button>
                          </div>
                        </div>`;
                      })
                      .join("")}`
                  }

                  <div class="es-sub-lbl" style="margin-top:8px;">Battle Twists</div>
                  <div class="es-chip-grid">
                    <button type="button" class="es-chip ${branch.battle.twists?.oneVsOneTrial ? "is-on" : ""}" data-es-toggle-bool="${branchPath}.battle.twists.oneVsOneTrial">⚔ 1v1 Trial Duel</button>
                    <button type="button" class="es-chip ${branch.battle.twists?.nonLethalSpar ? "is-on" : ""}" data-es-toggle-bool="${branchPath}.battle.twists.nonLethalSpar">🛡 Non-Lethal Spar</button>
                    <button type="button" class="es-chip ${branch.battle.twists?.catchAllowed === false ? "" : "is-on"}" data-es-toggle-bool="${branchPath}.battle.twists.catchAllowed">⚪ Catchable</button>
                    <button type="button" class="es-chip ${branch.battle.twists?.fleeAllowed === false ? "" : "is-on"}" data-es-toggle-bool="${branchPath}.battle.twists.fleeAllowed">🏃 Fleeable</button>
                    ${arenaTags
                      .slice(0, 8)
                      .map(tag => {
                        const on = (branch.battle.twists?.arenaTags || []).some(a => a.tag === tag.key);
                        return `<button type="button" class="es-chip ${on ? "is-on" : ""}" data-es-toggle-arena-tag="${esc(branchPath)}.battle.twists.arenaTags" data-es-tag="${tag.key}" data-es-side="${tag.side}">${esc(tag.label)}</button>`;
                      })
                      .join("")}
                  </div>
                  <div class="es-grid-2" style="margin-top:6px;">
                    <div class="es-field"><label>Weather</label><select data-es-num="${branchPath}.battle.twists.weather">${weathers.map(w => `<option value="${w.id}" ${w.id === (branch.battle.twists?.weather ?? 0) ? "selected" : ""}>${esc(w.label)}</option>`).join("")}</select></div>
                    <div class="es-field"><label>Terrain</label><select data-es-num="${branchPath}.battle.twists.terrain">${terrains.map(t => `<option value="${t.id}" ${t.id === (branch.battle.twists?.terrain ?? 0) ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select></div>
                  </div>

                  <!-- MIRROR MATCH, RENTAL PARTY, PLAYER START & CROSS-STUDIO V2 BATTLE AURAS -->
                  <div class="es-twist-box">
                    <div class="es-sub-head">
                      <span>🪞 Mirror Match &amp; Rental Puzzle Team</span>
                      <div style="display:flex;gap:5px;">
                        <button type="button" class="es-mini-pill ${branch.battle.twists?.mirrorPlayerParty ? "is-on" : ""}" data-es-toggle-mirror="${esc(branchPath)}.battle.twists">🪞 Mirror Party</button>
                        <button type="button" class="es-mini-pill ${branch.battle.twists?.rentalParty?.length > 0 ? "is-on" : ""}" data-es-rental-add="${esc(branchPath)}.battle.twists">+ Rental Mon</button>
                        <button type="button" class="es-mini-pill ${branch.battle.twists?.playerStart ? "is-on" : ""}" data-es-toggle-pstart="${esc(branchPath)}.battle.twists">⚠ Player Handicap</button>
                      </div>
                    </div>
                    ${
                      branch.battle.twists?.mirrorPlayerParty
                        ? `
                      <div class="es-twist-row">
                        <span class="es-pill tier-ULTRA">Shadow Clones of Player's Live Party</span>
                        <label class="es-muted">Lvl+/- <input type="number" class="es-inline-num" data-es-path="${branchPath}.battle.twists.mirrorPlayerParty.levelOffset" value="${esc(branch.battle.twists.mirrorPlayerParty.levelOffset ?? 0)}" /></label>
                        <label class="es-muted">Omni+ <input type="number" class="es-inline-num" min="0" max="6" data-es-path="${branchPath}.battle.twists.mirrorPlayerParty.omniBoost" value="${esc(branch.battle.twists.mirrorPlayerParty.omniBoost ?? 0)}" /></label>
                        <label class="es-inline-chk"><input type="checkbox" data-es-bool="${branchPath}.battle.twists.mirrorPlayerParty.copyItems" ${branch.battle.twists.mirrorPlayerParty.copyItems ? "checked" : ""} /> Copy Items</label>
                        <label class="es-inline-chk"><input type="checkbox" data-es-bool="${branchPath}.battle.twists.mirrorPlayerParty.shiny" ${branch.battle.twists.mirrorPlayerParty.shiny ? "checked" : ""} /> Shiny Clones</label>
                      </div>`
                        : ""
                    }
                    ${
                      branch.battle.twists?.rentalParty?.length > 0
                        ? `
                      <div class="es-twist-sub">
                        <div class="es-muted" style="margin-bottom:4px;">Stashes real party &amp; restores automatically after battle (${branch.battle.twists.rentalParty.length}/6):</div>
                        <div class="es-chip-grid">
                          ${branch.battle.twists.rentalParty
                            .map(
                              (rm, ri) => `
                            <span class="es-visual-chip">
                              <button type="button" style="all:unset;display:inline-flex;align-items:center;gap:4px;cursor:pointer;" data-es-pick="species" data-es-pick-path="${branchPath}.battle.twists.rentalParty.${ri}.speciesId">
                                ${P().pokemonSpriteHtml(speciesById.get(rm.speciesId ?? 25), rm.speciesId ?? 25, 22, Boolean(rm.shiny))}
                                <span>${esc(speciesName(rm.speciesId ?? 25))}</span>
                              </button>
                              <button type="button" class="es-chip-x" data-es-arr-rem="${branchPath}.battle.twists.rentalParty" data-es-idx="${ri}">✕</button>
                            </span>`,
                            )
                            .join("")}
                        </div>
                      </div>`
                        : ""
                    }
                    ${
                      branch.battle.twists?.playerStart
                        ? `
                      <div class="es-twist-row">
                        <span class="es-pill is-warn">Player Start</span>
                        <label class="es-muted">HP% <input type="number" class="es-inline-num" min="1" max="100" data-es-path="${branchPath}.battle.twists.playerStart.hpPercent" value="${esc(branch.battle.twists.playerStart.hpPercent ?? 50)}" /></label>
                        <label class="es-muted">Omni+/- <input type="number" class="es-inline-num" min="-6" max="6" data-es-path="${branchPath}.battle.twists.playerStart.omniBoost" value="${esc(branch.battle.twists.playerStart.omniBoost ?? 0)}" /></label>
                        <label class="es-inline-chk"><input type="checkbox" data-es-bool="${branchPath}.battle.twists.playerStart.startWithSubstitute" ${branch.battle.twists.playerStart.startWithSubstitute ? "checked" : ""} /> Substitute</label>
                      </div>`
                        : ""
                    }
                  </div>

                  <div class="es-twist-box">
                    <div class="es-sub-head">
                      <span>🌌 Cross-Studio Battle Rules (${(branch.battle.twists?.battleAuras || []).length})</span>
                      <select class="es-mini-sel" data-es-aura-preset="${esc(branchPath)}.battle.twists.battleAuras">
                        <option value="">+ Add Preset Aura…</option>
                        ${PRESET_BATTLE_AURAS.map((pa, pai) => `<option value="${pai}">${esc(pa.name)}</option>`).join("")}
                      </select>
                    </div>
                    ${
                      (branch.battle.twists?.battleAuras || []).length === 0
                        ? `<div class="es-empty-note">Add a preset Boss Aura or ask the AI Director for custom V2 battle rules!</div>`
                        : (branch.battle.twists?.battleAuras || [])
                            .map(
                              (au, aui) => `
                          <div class="es-aura-card">
                            <div class="es-aura-top">
                              <input type="text" class="es-inline-txt" style="flex:1;font-weight:700;" data-es-path="${branchPath}.battle.twists.battleAuras.${aui}.name" value="${esc(au.name || "")}" />
                              <select class="es-mini-sel" data-es-path="${branchPath}.battle.twists.battleAuras.${aui}.target">
                                <option value="enemy-side" ${au.target === "enemy-side" ? "selected" : ""}>Enemy Side</option>
                                <option value="player-side" ${au.target === "player-side" ? "selected" : ""}>Player Side</option>
                                <option value="field" ${au.target === "field" ? "selected" : ""}>Whole Field</option>
                              </select>
                              <select class="es-mini-sel" data-es-path="${branchPath}.battle.twists.battleAuras.${aui}.duration">
                                ${["rest-of-battle", "5-turns", "3-turns", "1-turn"].map(d => `<option value="${d}" ${(au.duration || "rest-of-battle") === d ? "selected" : ""}>${d}</option>`).join("")}
                              </select>
                              <button type="button" class="es-icon-del" data-es-arr-rem="${branchPath}.battle.twists.battleAuras" data-es-idx="${aui}">✕</button>
                            </div>
                            ${au.description ? `<div class="es-muted" style="margin:2px 0 4px;">${esc(au.description)}</div>` : ""}
                            <div class="es-chip-grid">
                              ${(au.rules || []).map(r => `<span class="es-aura-rule-chip">⚙ ${esc(describeAuraRuleBrief(r))}</span>`).join("")}
                            </div>
                          </div>`,
                            )
                            .join("")
                    }
                  </div>
                  <div class="es-twist-box">
                    <div class="es-sub-head">
                      <span>🔥 Multi-Round Gauntlet (${(branch.battle.gauntlet || []).length} follow-up round${(branch.battle.gauntlet || []).length === 1 ? "" : "s"})</span>
                      ${(branch.battle.gauntlet || []).length < 3 ? `<button type="button" class="es-btn is-sm is-gold" data-es-gauntlet-add="${esc(branchPath)}.battle.gauntlet">+ Add Round</button>` : ""}
                    </div>
                    ${
                      (branch.battle.gauntlet || []).length === 0
                        ? `<div class="es-empty-note">Single battle. Add up to 3 back-to-back Gauntlet boss rounds (with optional intermission heal &amp; V2 auras)!</div>`
                        : (branch.battle.gauntlet || [])
                            .map(
                              (gw, gi) => `
                          <div class="es-gauntlet-card">
                            <div class="es-aura-top">
                              <span class="es-pill tier-ROGUE">Round ${gi + 2}</span>
                              <input type="text" class="es-inline-txt" style="flex:1;" data-es-path="${branchPath}.battle.gauntlet.${gi}.label" value="${esc(gw.label || `Round ${gi + 2}`)}" />
                              <label class="es-muted">Heal% <input type="number" class="es-inline-num" min="0" max="100" data-es-path="${branchPath}.battle.gauntlet.${gi}.healBetweenRoundsPercent" value="${esc(gw.healBetweenRoundsPercent ?? 50)}" /></label>
                              <button type="button" class="es-icon-del" data-es-arr-rem="${branchPath}.battle.gauntlet" data-es-idx="${gi}">✕</button>
                            </div>
                            <div class="es-chip-grid" style="margin-top:4px;">
                              ${(gw.enemies || [])
                                .map(
                                  (ge, gei) => `
                                <button type="button" class="es-visual-chip" data-es-pick="species" data-es-pick-path="${branchPath}.battle.gauntlet.${gi}.enemies.${gei}.speciesId">
                                  ${P().pokemonSpriteHtml(speciesById.get(ge.speciesId ?? 487), ge.speciesId ?? 487, 22, Boolean(ge.shiny))}
                                  <span>${esc(speciesName(ge.speciesId ?? 487))}</span>
                                </button>`,
                                )
                                .join("")}
                              ${(gw.battleAuras || []).map(a => `<span class="es-aura-rule-chip">🌌 ${esc(a.name)}</span>`).join("")}
                            </div>
                          </div>`,
                            )
                            .join("")
                    }
                  </div>

                  <div class="es-grid-2" style="margin-top:6px;">
                    <div class="es-field"><label>Victory (KO) Loot Tier</label>
                      <select data-es-tier-arr="${branchPath}.battle.onWinKO.rewards.guaranteedTiers">
                        <option value="">Default</option>
                        ${["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"].map(t => `<option value="${t}" ${branch.battle.onWinKO?.rewards?.guaranteedTiers?.[0] === t ? "selected" : ""}>${t}</option>`).join("")}
                      </select>
                    </div>
                    <div class="es-field"><label>Victory (Catch) Split Line</label>
                      <input type="text" data-es-single-beat="${branchPath}.battle.onWinCatch.dialogue" value="${esc(branch.battle.onWinCatch?.dialogue?.[0]?.text || "")}" placeholder="Optional catch dialogue" />
                    </div>
                  </div>
                </div>`
                  : ""
              }
            </div>

            <!-- INLINE REWARD SHOP BLOCK -->
            <div class="es-sub-section">
              <div class="es-sub-head">
                <span>🎁 Reward Shop</span>
                <button type="button" class="es-btn is-sm ${branch.rewards ? "is-danger" : "is-emerald"}" data-es-rewards-toggle="${esc(branchPath)}">
                  ${branch.rewards ? "Remove Shop" : "+ Open Reward Shop"}
                </button>
              </div>
              ${
                branch.rewards
                  ? `
                <div class="es-reward-panel">
                  <div class="es-chip-grid" style="margin-bottom:6px;">
                    ${(branch.rewards.guaranteedItemKeys || []).map((k, ki) => `<span class="es-visual-chip">${P().itemSpriteHtml(k, getCustomItemsFn(), 1)} ${esc(itemDisplayName(k))} <button type="button" class="es-chip-x" data-es-arr-rem="${branchPath}.rewards.guaranteedItemKeys" data-es-idx="${ki}">✕</button></span>`).join("")}
                    <button type="button" class="es-btn is-sm" data-es-pick="item" data-es-pick-push="${branchPath}.rewards.guaranteedItemKeys">+ Guaranteed Item / ★ Relic</button>
                  </div>
                  <div class="es-grid-2">
                    <div class="es-field"><label>Guaranteed Tier</label>
                      <select data-es-tier-arr="${branchPath}.rewards.guaranteedTiers">
                        <option value="">Any / Standard</option>
                        ${["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"].map(t => `<option value="${t}" ${branch.rewards.guaranteedTiers?.[0] === t ? "selected" : ""}>${t}</option>`).join("")}
                      </select>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:4px;justify-content:center;font-size:11.5px;">
                      <label><input type="checkbox" data-es-bool="${branchPath}.rewards.fillRemaining" ${branch.rewards.fillRemaining === false ? "" : "checked"} /> Fill remaining slots</label>
                      <label><input type="checkbox" data-es-bool="${branchPath}.rewards.allowReroll" ${branch.rewards.allowReroll === false ? "" : "checked"} /> Allow reroll</label>
                    </div>
                  </div>
                </div>`
                  : ""
              }
            </div>
          `
              : ""
          }
        </div>
      </div>`;
  }

  function renderStageStoryInspector(enc) {
    const actors = enc.stage?.actors || [];
    const monVars = (enc.variables || []).filter(v => v.kind === "rolledPokemon").map(v => v.name);
    const itemVars = (enc.variables || []).filter(v => v.kind === "rolledItem").map(v => v.name);

    return `
      <div class="es-insp-scroll">
        <!-- STORY & DIALOGUE BOX -->
        <div class="es-card">
          <div class="es-card-h"><span>Encounter Story & Dialogue Box</span></div>
          <div class="es-field">
            <label>Description <span class="es-meter ${(enc.description || "").length > 140 ? "is-over" : ""}" data-es-desc-meter="1">${(enc.description || "").length}/140</span></label>
            <textarea data-es-live="1" data-es-path="description">${esc(enc.description)}</textarea>
            ${renderTokenChips(enc, "description")}
          </div>
          <div class="es-field">
            <label>Choice Prompt Question <span class="es-muted" style="font-weight:400;">(optional — defaults to "What will you do?")</span></label>
            <input type="text" data-es-live="1" data-es-path="query" placeholder="What will you do?" value="${esc(enc.query)}" />
          </div>
        </div>

        <!-- CAST ON STAGE (VISUAL CARDS + PICKERS!) -->
        <div class="es-card">
          <div class="es-card-h">
            <span>Cast on Stage (${actors.length}/4)</span>
            ${actors.length < 4 ? `<button type="button" class="es-btn is-sm is-emerald" data-es-pop="addCast">+ Add Cast</button>` : ""}
          </div>
          <div class="es-muted">Tip: Click &amp; drag any sprite directly on the Stage to position it!</div>
          ${actors
            .map((a, idx) => {
              const p = `stage.actors.${idx}`;
              const isSel = idx === selectedActorIdx;
              let pickerBtn = "";
              if (a.kind === "species") {
                const nm = a.varRef ? `Rolled {{${a.varRef}}}` : speciesName(a.speciesId ?? 25);
                pickerBtn = `<button type="button" class="es-btn is-gold is-sm" data-es-pick="species" data-es-pick-path="${p}.speciesId" data-es-pick-var-path="${p}.varRef" data-es-pick-vars="${esc(monVars.join(","))}">Choose Pokémon: ${esc(nm)} ▾</button>
                <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.isShiny" ${a.isShiny ? "checked" : ""} /> Shiny ★</label>`;
              } else if (a.kind === "trainer" || a.kind === "customTrainer") {
                pickerBtn = `<button type="button" class="es-btn is-gold is-sm" data-es-pick="trainer" data-es-pick-actor-trainer="${idx}">Choose Trainer: ${esc(trainerDisplayName(a))} ▾</button>
                ${a.kind === "trainer" ? `<label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.female" ${a.female ? "checked" : ""} /> Female</label>` : ""}`;
              } else if (a.kind === "item") {
                const nm = a.varRef ? `Rolled {{${a.varRef}}}` : itemDisplayName(a.itemKey);
                pickerBtn = `<button type="button" class="es-btn is-gold is-sm" data-es-pick="item" data-es-pick-path="${p}.itemKey" data-es-pick-var-path="${p}.varRef" data-es-pick-vars="${esc(itemVars.join(","))}">Choose Item: ${esc(nm)} ▾</button>`;
              } else if (a.kind === "customSprite") {
                pickerBtn = `<label class="es-btn is-gold is-sm" style="cursor:pointer;">Upload PNG / WebP<input type="file" accept="image/png,image/webp" data-es-sprite-upload="${idx}" style="display:none;" /></label>`;
              }

              return `
              <div class="es-cast-card ${isSel ? "is-selected" : ""}" data-es-select-actor="${idx}">
                <div class="es-cast-thumb">${renderActorVisual(a, enc, 50)}</div>
                <div class="es-cast-info">
                  <div class="es-cast-top">
                    <span class="es-pill is-draft">${esc(humanize(a.kind))}</span>
                    <div style="display:flex;gap:4px;">
                      ${actors.length > 1 ? `<button type="button" class="es-icon-del" data-es-actor-del="${idx}">✕</button>` : ""}
                    </div>
                  </div>
                  <div class="es-cast-pick-row">${pickerBtn}</div>
                  <div class="es-cast-sliders">
                    <label>Size <strong>${(a.scale ?? 1).toFixed(1)}×</strong><input type="range" min="0.5" max="2.2" step="0.1" data-es-path="${p}.scale" value="${esc(a.scale ?? 1)}" /></label>
                    <span class="es-muted">Pos (${Math.round(a.x || 0)}, ${Math.round(a.y || 0)})</span>
                  </div>
                  <div style="display:flex;gap:10px;margin-top:4px;flex-wrap:wrap;">
                    <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.silhouette" ${a.silhouette ? "checked" : ""} /> 🎭 Silhouette</label>
                    <label class="es-inline-chk"><input type="checkbox" data-es-bool="${p}.hidden" ${a.hidden ? "checked" : ""} /> 👻 Start Hidden</label>
                  </div>
                </div>
              </div>`;
            })
            .join("")}
        </div>

        <!-- INTRO CUE & OPENING DIALOGUE -->
        <div class="es-card">
          <div class="es-card-h">
            <span>Opening Cutscene & Cue</span>
            <button type="button" class="es-btn is-sm" data-es-dialogue-add="introDialogue">+ Opening Line</button>
          </div>
          <div class="es-picker-strip">
            ${[
              ["NONE", "No Cue"],
              ["EXCLAMATION", "! Exclamation Pop"],
              ["CRY_FIRST_MON", "🔊 Pokémon Cry"],
            ]
              .map(
                ([k, l]) =>
                  `<button type="button" class="es-mini-pill ${(enc.stage?.introCue || "NONE") === k ? "is-on" : ""}" data-es-set-cue="${k}">${l}</button>`,
              )
              .join("")}
          </div>
          ${(enc.introDialogue || [])
            .map(
              (b, i) => `
            <div class="es-beat-row">
              <input type="text" class="es-beat-spk" data-es-path="introDialogue.${i}.speaker" value="${esc(b.speaker || "")}" placeholder="Speaker (opt)" />
              <input type="text" class="es-beat-txt" data-es-path="introDialogue.${i}.text" value="${esc(b.text || "")}" placeholder="Opening dialogue…" />
              <button type="button" class="es-icon-del" data-es-dialogue-del="introDialogue" data-es-idx="${i}">✕</button>
            </div>`,
            )
            .join("")}
        </div>

        <!-- ENVIRONMENT TINT & AMBIENT VFX -->
        <div class="es-card">
          <div class="es-card-h"><span>🎨 Stage Mood &amp; Ambient VFX</span></div>
          <div class="es-grid-2">
            <div class="es-field">
              <label>Atmosphere Tint</label>
              <div style="display:flex;gap:6px;align-items:center;">
                <input type="color" data-es-path="stage.stageTint" value="${esc(enc.stage?.stageTint || "#3a0b24")}" style="width:40px;height:30px;padding:2px;cursor:pointer;" />
                <span class="es-muted">${esc(enc.stage?.stageTint || "None")}</span>
                ${enc.stage?.stageTint ? `<button type="button" class="es-btn is-sm" data-es-clear-path="stage.stageTint">Clear</button>` : ""}
              </div>
            </div>
            <div class="es-field">
              <label>Ambient Move VFX</label>
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                <button type="button" class="es-visual-chip" data-es-pick="move" data-es-pick-path="stage.ambientVfx.animSourceMoveId">
                  <span>✨ ${esc(enc.stage?.ambientVfx?.animSourceMoveId ? moveName(enc.stage.ambientVfx.animSourceMoveId) : "Pick Move VFX…")}</span>
                </button>
                ${enc.stage?.ambientVfx ? `<button type="button" class="es-btn is-sm" data-es-clear-path="stage.ambientVfx">Clear</button>` : ""}
              </div>
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderSimInspector(enc, lint) {
    const preset = MOCK_PARTIES.find(p => p.id === sim.presetId) || MOCK_PARTIES[1];
    const interp = s => C().interpolateTokens(s, sim.tokens);

    return `
      <div class="es-insp-scroll">
        <div class="es-card is-sim">
          <div class="es-card-h">
            <span>Playtest Walkthrough</span>
            <button type="button" class="es-btn is-sm is-gold" data-es-sim-reset="1">↻ Restart</button>
          </div>
          <div class="es-chip-grid">
            ${MOCK_PARTIES.map(mp => `<button type="button" class="es-chip ${mp.id === sim.presetId ? "is-on" : ""}" data-es-sim-preset="${mp.id}">${esc(mp.label)}</button>`).join("")}
          </div>
          <div class="es-sim-stats">
            <span>Wave ${preset.wave}</span>
            <span>₽ ${sim.money.toLocaleString()}</span>
            <span>Avg HP ${sim.partyHp}%</span>
            ${sim.warpedBiome ? `<span style="color:#7dd3fc;">→ ${esc(sim.warpedBiome)}</span>` : ""}
          </div>

          ${
            sim.stage === "intro"
              ? `
            <div class="es-row-card">
              <div style="font-size:11px;color:var(--bf-gold);font-weight:700;">Opening Line ${sim.introStep + 1}/${(enc.introDialogue || []).length}</div>
              <div style="font-size:12.5px;">${esc(interp(enc.introDialogue[sim.introStep]?.text || ""))}</div>
              <button type="button" class="es-btn is-sm is-emerald" data-es-sim-next-intro="1">Continue →</button>
            </div>`
              : ""
          }

          ${
            sim.stage === "menu"
              ? `
            <div style="display:flex;flex-direction:column;gap:5px;">
              ${(enc.options || [])
                .map((o, idx) => {
                  const pOk = evalSimReqGroup(o.primaryRequirements, preset);
                  const sOk = evalSimReqGroup(o.specialRequirements, preset);
                  const locked = (o.mode === "DISABLED_OR_DEFAULT" || o.mode === "DISABLED_OR_SPECIAL") && !pOk;
                  const gold = (o.mode === "DEFAULT_OR_SPECIAL" || o.mode === "DISABLED_OR_SPECIAL") && sOk && !locked;
                  return `<button type="button" class="es-btn ${gold ? "is-gold" : ""}" style="justify-content:space-between;${locked ? "opacity:.48;" : ""}" data-es-sim-opt="${idx}">
                  <span>${idx + 1}. ${esc(interp(o.label))}</span>
                  <span style="font-size:10px;">${locked ? "🔒 LOCKED" : gold ? "★ GOLD" : "CHOOSE →"}</span>
                </button>`;
                })
                .join("")}
            </div>`
              : ""
          }

          ${
            sim.stage === "rng" && sim.pendingRngEntries
              ? `
            <div class="es-sub-lbl" style="color:var(--bf-gold-hi);">Force Any Chance Outcome:</div>
            <div style="display:flex;flex-direction:column;gap:5px;">
              ${sim.pendingRngEntries.map((e, ri) => `<button type="button" class="es-btn is-gold" data-es-sim-force-rng="${ri}">🎲 Force ${e.weight}% — ${esc(e.label)}</button>`).join("")}
            </div>`
              : ""
          }

          ${
            sim.stage === "sub" && sim.pendingSubChoice
              ? `
            <div class="es-sub-lbl" style="color:#7dd3fc;">${esc(interp(sim.pendingSubChoice.prompt))} (${sim.subDepth}/${sim.pendingSubChoice.maxDepth || 3})</div>
            <div style="display:flex;flex-direction:column;gap:5px;">
              ${(sim.pendingSubChoice.choices || []).map((c, ci) => `<button type="button" class="es-btn" data-es-sim-sub="${ci}">${esc(interp(c.label))}${c.continueLoop ? " ↻" : ""}</button>`).join("")}
            </div>`
              : ""
          }

          <div class="es-sim-log">
            ${sim.log.length === 0 ? `<span class="es-muted">Click through your encounter above to verify every branch!</span>` : sim.log.map(line => `<div>${esc(line)}</div>`).join("")}
          </div>
        </div>

        <div class="es-card">
          <div class="es-card-h">
            <span>Safety & Reachability Checks</span>
            <span class="es-pill ${lint.errors.length > 0 ? "is-err" : lint.warnings.length > 0 ? "is-warn" : "is-ok"}">
              ${lint.errors.length > 0 ? `${lint.errors.length} Fix` : "✓ Ready"}${lint.warnings.length > 0 ? ` · ${lint.warnings.length} Tip` : ""}
            </span>
          </div>
          ${lint.errors.length === 0 && lint.warnings.length === 0 ? `<div style="font-size:12px;color:#6ee7b7;">✓ No soft-locks, broken tokens, or invalid references detected.</div>` : ""}
          ${lint.errors.map(e => `<div class="es-lint-item is-err"><div><strong>${esc(e.code)}</strong>: ${esc(e.message)}</div><button type="button" class="es-btn is-sm" data-es-jump-err="${esc(e.tab || "choice")}" data-es-jump-path="${esc(e.path || "")}">Fix</button></div>`).join("")}
          ${lint.warnings.map(w => `<div class="es-lint-item is-warn"><div><strong>${esc(w.code)}</strong>: ${esc(w.message)}</div>${w.path ? `<button type="button" class="es-btn is-sm" data-es-jump-err="${esc(w.tab || "stage")}" data-es-jump-path="${esc(w.path)}">Edit</button>` : ""}</div>`).join("")}
        </div>

        <details class="es-card">
          <summary style="cursor:pointer;font-size:11.5px;font-weight:700;color:var(--bf-text-2);">Raw Blueprint JSON</summary>
          <pre style="margin:8px 0 0;max-height:200px;overflow:auto;font-size:10.5px;font-family:var(--bf-font-num);background:var(--bf-s0);padding:8px;border-radius:6px;">${esc(JSON.stringify(enc, null, 2))}</pre>
        </details>
      </div>`;
  }

  // -------------------------------------------------------------------------
  // VIEW 2: Full-Width Visual Workbench
  // -------------------------------------------------------------------------

  function renderWorkbench(enc) {
    const lint = C().lintEncounter(enc, current);
    const tokens = getPreviewTokens(enc);
    const interp = s => C().interpolateTokens(s, tokens);
    const previewBiome = (catalog?.biomes || []).find(b => b.id === (enc.stage?.previewBiome ?? enc.biomes?.[0] ?? 5));
    const bgUrl = previewBiome ? `${P().RAW_ASSETS}/images/arenas/${previewBiome.bgKey}_bg.png` : "";
    const activeOpt = getActiveOption(enc);
    const spawnReqCount = (enc.sceneRequirements?.items?.length || 0) + (enc.partyRequirements?.items?.length || 0);
    const biomeLabel = enc.biomeMode === "CUSTOM" ? `${(enc.biomes || []).length} Biomes` : humanize(enc.biomeMode);

    return `
      <div class="es-workbench">
        <!-- ROW 1: TOP STUDIO BAR -->
        <div class="es-wb-bar">
          <div class="es-wb-left">
            <button type="button" class="es-btn is-sm" data-es-back-gallery="1">← Gallery</button>
            <input type="text" class="es-wb-title-input" data-es-live="1" data-es-path="title" value="${esc(enc.title)}" aria-label="Encounter title" />
            <span class="es-id-tag">#${enc.id}</span>
          </div>
          <div class="es-wb-right">
            <button type="button" class="es-btn is-sm ${enc.enabled ? "is-emerald" : ""}" data-es-toggle-enabled="1" title="Draft encounters only launch via Test Live in Staging; Live encounters spawn in runs.">
              ${enc.enabled ? "● Live in Pool" : "○ Draft"}
            </button>
            <button type="button" class="es-pill ${lint.errors.length > 0 ? "is-err" : lint.warnings.length > 0 ? "is-warn" : "is-ok"}" style="cursor:pointer;" data-es-insp="sim">
              ${lint.errors.length > 0 ? `${lint.errors.length} Fix` : "✓ Ready"}
            </button>
            <button type="button" class="es-btn is-sm is-gold" data-es-test-staging="1">▶ Test Live in Staging</button>
          </div>
        </div>

        <!-- ROW 2: RELIC FORGE METADATA PILL RIBBON -->
        <div class="es-ribbon">
          <button type="button" class="es-rib-pill ${openPopover === "tier" ? "is-open" : ""}" data-es-pop="tier">
            <span class="es-dot tier-${esc(enc.tier)}"></span> ${esc(humanize(enc.tier))} · ${enc.weightMultiplier ?? 1}× ▾
          </button>
          <button type="button" class="es-rib-pill ${openPopover === "waves" ? "is-open" : ""}" data-es-pop="waves">
            ${enc.exactWaves?.length > 0 ? `${enc.guaranteedOnExactWaves ? "⚡ " : ""}Waves ${enc.exactWaves.join(",")}` : `Waves ${enc.waveRange?.min ?? 15}–${enc.waveRange?.max ?? 165}`} · Max ${enc.maxPerRun ?? 1}/run ▾
          </button>
          <button type="button" class="es-rib-pill ${openPopover === "biomes" ? "is-open" : ""}" data-es-pop="biomes">
            🗺 ${esc(biomeLabel)} ▾
          </button>
          <button type="button" class="es-rib-pill ${openPopover === "spawn" ? "is-open" : ""}" data-es-pop="spawn">
            🎯 Spawn Rules${spawnReqCount ? ` (${spawnReqCount})` : ""} ▾
          </button>
          <button type="button" class="es-rib-pill ${openPopover === "vars" ? "is-open" : ""}" data-es-pop="vars">
            🎲 Dynamic Vars (${(enc.variables || []).length}) ▾
          </button>
          <button type="button" class="es-rib-pill ${openPopover === "settings" ? "is-open" : ""}" data-es-pop="settings">
            ⚙ Settings ▾
          </button>
        </div>

        ${renderTopPopover(enc)}

        ${renderAiEncounterBar(enc)}

        <!-- ROW 3: MAIN 2-COLUMN VISUAL DIRECTOR -->
        <div class="es-wb-grid">
          <!-- LEFT: DIRECT-MANIPULATION STAGE + VISUAL CHOICE STORYBOARD -->
          <div class="es-stage-col">
            <div class="es-stage-frame">
              <div class="es-stage-canvas" data-es-stage-canvas="1">
                ${bgUrl ? `<img class="es-stage-bg" src="${esc(bgUrl)}" alt="" onerror="this.style.display='none'" />` : ""}
                ${enc.stage?.stageTint ? `<div class="es-stage-tint-overlay" style="background:${esc(enc.stage.stageTint)};"></div>` : ""}
                <div class="es-stage-top-bar">
                  <button type="button" class="es-stage-pill" data-es-pop="biomes">🗺 ${esc(previewBiome?.label || "Forest")} ▾</button>
                  <button type="button" class="es-stage-pill is-gold" data-es-pop="addCast">+ Add Cast</button>
                </div>
                <div class="es-stage-actors">
                  ${(enc.stage?.actors || [])
                    .map((a, ai) => {
                      const style = `margin-left:${(a.x || 0) * 2}px;margin-bottom:${-(a.y || 0) * 1.5}px;transform:translateX(-50%) scale(${a.scale || 1});opacity:${a.alpha ?? 1};`;
                      return `
                      <div class="es-actor-node ${ai === selectedActorIdx && inspectorMode === "stage" ? "is-selected" : ""}" style="${style}" data-es-drag-actor="${ai}" title="Click to edit · Drag to move">
                        ${renderActorVisual(a, enc, 94)}
                        ${a.hasShadow === false ? "" : `<div class="es-actor-shadow"></div>`}
                      </div>`;
                    })
                    .join("")}
                </div>
                <div class="es-hud-box">
                  <div class="es-hud-narrative" data-es-insp="stage" title="Click to edit Encounter Story">
                    <div class="es-hud-title">${esc(interp(enc.title))}</div>
                    <div class="es-hud-desc">${esc(interp(enc.description))}</div>
                    <div class="es-hud-query">${esc(interp(enc.query?.trim() ? enc.query : "What will you do?"))}</div>
                  </div>
                  <div class="es-hud-opts">
                    ${(enc.options || [])
                      .map(
                        (o, oi) => `
                      <button type="button" class="es-hud-opt ${oi === activeOptionIdx ? "is-active" : ""} ${o.mode.includes("SPECIAL") ? "is-special" : ""} ${o.mode.startsWith("DISABLED") ? "is-disabled" : ""}" data-es-hud-opt="${oi}">
                        ${oi + 1}. ${esc(interp(o.label))}
                      </button>`,
                      )
                      .join("")}
                  </div>
                </div>
              </div>

              ${
                activeOpt
                  ? `
                <div class="es-hud-tooltip">
                  <span class="es-tip-k">HOVER PREVIEW · CHOICE ${activeOptionIdx + 1}</span>
                  <div class="es-tip-lines">${renderTooltipHtml(C().deriveOptionTooltip(activeOpt, activeBranchCtx === "special"), tokens)}</div>
                </div>`
                  : ""
              }
            </div>

            <!-- VISUAL CHOICE STORYBOARD -->
            <div class="es-storyboard">
              <div class="es-sb-head">
                <h4>Player Choices (${(enc.options || []).length}/4)</h4>
                ${(enc.options || []).length < 4 ? `<button type="button" class="es-btn is-sm is-emerald" data-es-opt-add="1">+ Add Choice</button>` : ""}
              </div>
              <div class="es-story-list">
                ${(enc.options || [])
                  .map((o, oi) => {
                    const isActive = oi === activeOptionIdx && inspectorMode === "choice";
                    const modeBadge =
                      o.mode === "DEFAULT"
                        ? `<span class="es-pill is-ok">Always</span>`
                        : o.mode === "DISABLED_OR_DEFAULT"
                          ? `<span class="es-pill is-draft">🔒 Conditional</span>`
                          : `<span class="es-pill tier-ULTRA">★ Gold Special</span>`;
                    let flowHtml = "";
                    if (o.outcome?.kind === "DIRECT") {
                      flowHtml = describeBranchFlowPills(o.outcome.branch, tokens).join(
                        `<span class="es-arrow">→</span>`,
                      );
                    } else if (o.outcome?.kind === "WEIGHTED_RNG") {
                      flowHtml = (o.outcome.entries || [])
                        .map(e => `<span class="es-flow-pill is-gold">🎲 ${e.weight}% ${esc(e.label)}</span>`)
                        .join(" ");
                    } else if (o.outcome?.kind === "SUB_CHOICE") {
                      flowHtml = `<span class="es-flow-pill is-gold">↻ Push-Your-Luck (${(o.outcome.choices || []).length} sub-choices)</span>`;
                    }
                    return `
                    <button type="button" class="es-story-card ${isActive ? "is-active" : ""}" data-es-story-opt="${oi}">
                      <div class="es-story-top">
                        <span class="es-story-num">${oi + 1}</span>
                        <span class="es-story-title">${esc(interp(o.label))}</span>
                        ${modeBadge}
                      </div>
                      <div class="es-story-flow">${flowHtml}</div>
                    </button>`;
                  })
                  .join("")}
              </div>
            </div>
          </div>

          <!-- RIGHT: 3-MODE CONTEXTUAL INSPECTOR -->
          <aside class="es-insp-col">
            <div class="es-insp-tabs">
              <button type="button" class="es-insp-tab ${inspectorMode === "choice" ? "is-active" : ""}" data-es-insp="choice">Choice ${activeOptionIdx + 1}</button>
              <button type="button" class="es-insp-tab ${inspectorMode === "stage" ? "is-active" : ""}" data-es-insp="stage">Stage &amp; Story</button>
              <button type="button" class="es-insp-tab ${inspectorMode === "sim" ? "is-active" : ""}" data-es-insp="sim">Playtest${lint.errors.length > 0 ? ` (${lint.errors.length})` : ""}</button>
            </div>
            ${inspectorMode === "choice" ? renderChoiceInspector(enc) : ""}
            ${inspectorMode === "stage" ? renderStageStoryInspector(enc) : ""}
            ${inspectorMode === "sim" ? renderSimInspector(enc, lint) : ""}
          </aside>
        </div>
      </div>`;
  }

  function renderContent(root) {
    rootEl = root;
    const enc = getSelected();
    if (viewMode === "workbench" && !enc) {
      viewMode = "gallery";
    }

    root.innerHTML = `
      <div class="es-root">
        ${viewMode === "gallery" ? renderGalleryHome() : renderWorkbench(enc)}
        ${P().renderModal(getPickerCtx())}
      </div>`;

    P().hydrateTrainerSprites(root);
    bindStageDragging(root);
  }

  // -------------------------------------------------------------------------
  // Direct-Manipulation Mouse Dragging on Stage Actors
  // -------------------------------------------------------------------------

  function bindStageDragging(root) {
    const canvas = root.querySelector("[data-es-stage-canvas]");
    if (!canvas) {
      return;
    }
    canvas.addEventListener("pointerdown", e => {
      const node = e.target.closest("[data-es-drag-actor]");
      if (!node) {
        return;
      }
      const idx = Number(node.dataset.esDragActor);
      const enc = getSelected();
      const actor = enc?.stage?.actors?.[idx];
      if (!actor) {
        return;
      }
      e.preventDefault();
      dragState = {
        idx,
        startX: e.clientX,
        startY: e.clientY,
        origX: actor.x || 0,
        origY: actor.y || 0,
        moved: false,
        node,
      };
      const onMove = ev => {
        if (!dragState) {
          return;
        }
        const dx = ev.clientX - dragState.startX;
        const dy = ev.clientY - dragState.startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
          dragState.moved = true;
        }
        const nx = Math.max(-140, Math.min(140, Math.round(dragState.origX + dx / 2)));
        const ny = Math.max(-60, Math.min(60, Math.round(dragState.origY + dy / 1.5)));
        actor.x = nx;
        actor.y = ny;
        dragState.node.style.marginLeft = `${nx * 2}px`;
        dragState.node.style.marginBottom = `${-ny * 1.5}px`;
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        const wasMoved = dragState?.moved;
        dragState = null;
        selectedActorIdx = idx;
        inspectorMode = "stage";
        if (wasMoved) {
          notifyChange(true);
        } else {
          renderContent(rootEl);
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
  }

  // -------------------------------------------------------------------------
  // Event Handling (Delegated from app.js)
  // -------------------------------------------------------------------------

  function createDefaultEffect(kind) {
    if (kind === "giveMoney" || kind === "takeMoney") {
      return { kind, amount: 500 };
    }
    if (kind === "healParty" || kind === "damageParty") {
      return { kind, percent: 50, cureStatus: kind === "healParty" };
    }
    if (kind === "healTarget" || kind === "damageTarget") {
      return { kind, target: "PICKED", percent: 50 };
    }
    if (kind === "grantAbility") {
      return { kind, target: "PICKED", abilityId: 90, slot: "INNATE_1" };
    }
    if (kind === "giveHeldItem") {
      return { kind, target: "LEAD", itemKey: "LEFTOVERS", count: 1 };
    }
    if (kind === "transmuteHeldItem") {
      return { kind, target: "PICKED", newItemKey: "LEFTOVERS" };
    }
    if (kind === "givePersistentModifier") {
      return { kind, modifierKey: "GOLDEN_POKEBALL", count: 1 };
    }
    if (kind === "addPokemonToParty") {
      return { kind, speciesId: 151, levelOffset: 0 };
    }
    if (kind === "teachMove") {
      return { kind, target: "PICKED", moveId: 85 };
    }
    if (kind === "warpNextBiome") {
      return { kind, biomeId: 31 };
    }
    if (kind === "queueEncounter") {
      return { kind, encounterId: 0, spawnPercent: 60 };
    }
    if (kind === "showMessage") {
      return { kind, text: "A mysterious power stirs..." };
    }
    if (kind === "inflictStatus") {
      return { kind, target: "LEAD", status: 1 };
    }
    if (kind === "cureStatus" || kind === "removeHeldItem") {
      return { kind, target: "LEAD" };
    }
    if (kind === "changeNature") {
      return { kind, target: "PICKED", nature: 3 };
    }
    if (kind === "grantLevels") {
      return { kind, target: "LEAD", levels: 2 };
    }
    if (kind === "grantExp") {
      return { kind, target: "ALL_PARTY", baseExp: 200 };
    }
    if (kind === "boostIVs") {
      return { kind, target: "PICKED", amount: 5 };
    }
    if (kind === "changeFriendship") {
      return { kind, target: "ALL_PARTY", delta: 15 };
    }
    if (kind === "setRunFlag") {
      return { kind, key: "faction.ally", value: true };
    }
    if (kind === "incRunCounter") {
      return { kind, key: "syndicate_rep", delta: 1 };
    }
    if (kind === "giveVoucher") {
      return { kind, voucherType: "REGULAR", amount: 1 };
    }
    if (kind === "giveEgg") {
      return { kind, tier: "RARE", count: 1 };
    }
    if (kind === "givePokeballs") {
      return { kind, ballType: "ULTRA_BALL", amount: 5 };
    }
    if (kind === "changeTeraType") {
      return { kind, target: "LEAD", teraType: 15 };
    }
    if (kind === "addBonusType") {
      return { kind, target: "LEAD", pokemonType: 15 };
    }
    if (kind === "upgradeShiny") {
      return { kind, target: "LEAD", variant: 0 };
    }
    if (kind === "tempBattleBoost") {
      return { kind, stat: "ATK", stages: 1, waves: 5 };
    }
    if (kind === "modifyShop") {
      return { kind, extraSlots: 1, waves: 0, healDiscount: false };
    }
    if (kind === "grantRandomEggMove") {
      return { kind, target: "LEAD" };
    }
    if (kind === "grantKeyItem") {
      return { kind, itemKey: "MEGA_BRACELET" };
    }
    if (kind === "tradePokemon") {
      return { kind, speciesId: 133, levelOffset: 0, boostIvs: 5 };
    }
    if (kind === "grantStarterCandy") {
      return { kind, target: "LEAD", amount: 3 };
    }
    if (kind === "restorePP") {
      return { kind, target: "ALL_PARTY", percent: 100 };
    }
    if (kind === "grantVitamin") {
      return { kind, target: "LEAD", stat: "ATK", count: 1 };
    }
    if (kind === "replaceTypes") {
      return { kind, target: "LEAD", type1: 7 };
    }
    if (kind === "shuffleParty") {
      return { kind, mode: "TYPES" };
    }
    if (kind === "randomizeParty") {
      return { kind, minBstBoost: 40, keepItems: true };
    }
    if (kind === "clonePartyMon") {
      return { kind, target: "LEAD" };
    }
    if (kind === "fusePickedMons") {
      return { kind };
    }
    if (kind === "unfuseMon") {
      return { kind, target: "LEAD" };
    }
    if (kind === "forceFormChange") {
      return { kind, target: "LEAD" };
    }
    if (kind === "stageCue") {
      return { kind, action: "REVEAL", actorIndex: 0 };
    }
    if (kind === "applyRunAura") {
      return {
        kind,
        name: "Arcane Surge",
        target: "player-side",
        rules: [
          {
            key: "arcane-surge",
            when: { block: "calc.move-power" },
            if: [],
            do: [{ block: "effect.multiply-power", params: { multiplier: 1.15 } }],
            chance: 100,
          },
        ],
      };
    }
    return { kind };
  }

  function openVisualPickerFromButton(btn, enc) {
    const kind = btn.dataset.esPick;
    const varOptions = (btn.dataset.esPickVars || "").split(",").filter(Boolean);
    const titles = {
      species: "Choose a Pokémon",
      trainer: "Choose a Trainer or ★ Custom Boss",
      item: "Choose an Item or ★ Item Studio Relic",
      ability: "Choose an Ability or ★ Ability Studio Custom",
      move: "Choose a Move",
      effect: "Add an Effect to This Choice",
    };

    P().open({
      kind,
      title: titles[kind] || "Select",
      varOptions,
      onPick: res => {
        if (kind === "effect" && btn.dataset.esPickFxPath) {
          const arr = getByPath(enc, btn.dataset.esPickFxPath) || [];
          arr.push(createDefaultEffect(res.value));
          setByPath(enc, btn.dataset.esPickFxPath, arr);
          notifyChange(true);
          return;
        }
        if (btn.dataset.esPickActorTrainer !== undefined) {
          const idx = Number(btn.dataset.esPickActorTrainer);
          const a = enc.stage.actors[idx];
          if (a) {
            if (res.customTrainerKey) {
              a.kind = "customTrainer";
              a.customTrainerKey = res.customTrainerKey;
              a.trainerType = undefined;
            } else {
              a.kind = "trainer";
              a.trainerType = Number(res.value);
              a.customTrainerKey = undefined;
            }
            notifyChange(true);
          }
          return;
        }
        if (btn.dataset.esPickBattleTrainer) {
          const battle = getByPath(enc, btn.dataset.esPickBattleTrainer);
          if (battle) {
            if (res.customTrainerKey) {
              battle.kind = "CUSTOM_TRAINER";
              battle.customTrainerKey = res.customTrainerKey;
            } else {
              battle.kind = "TRAINER";
              battle.trainerType = Number(res.value);
            }
            notifyChange(true);
          }
          return;
        }
        if (btn.dataset.esPickPush) {
          const arr = getByPath(enc, btn.dataset.esPickPush) || [];
          if (res.value && !arr.includes(res.value)) {
            arr.push(res.value);
          }
          setByPath(enc, btn.dataset.esPickPush, arr);
          notifyChange(true);
          return;
        }
        if (btn.dataset.esPickArr) {
          setByPath(enc, btn.dataset.esPickArr, [res.value]);
          notifyChange(true);
          return;
        }
        if (btn.dataset.esPickNumArr) {
          setByPath(enc, btn.dataset.esPickNumArr, [Number(res.value)]);
          notifyChange(true);
          return;
        }
        if (btn.dataset.esPickPath) {
          const varPath = btn.dataset.esPickVarPath;
          if (res.varRef && varPath) {
            setByPath(enc, varPath, res.varRef);
            setByPath(enc, btn.dataset.esPickPath, undefined);
          } else {
            if (varPath) {
              setByPath(enc, varPath, undefined);
            }
            const val = kind === "item" ? res.value : Number(res.value);
            setByPath(enc, btn.dataset.esPickPath, val);
          }
          notifyChange(true);
        }
      },
    });
    renderContent(rootEl);
  }

  function handleClick(e) {
    if (P().handleClick(e, () => renderContent(rootEl))) {
      return true;
    }

    const el = e.target.closest(
      "[data-es-ai-run],[data-es-ai-cancel],[data-es-ai-chip],[data-es-ai-revert],[data-es-ai-clear],[data-es-gauntlet-add],[data-es-toggle-mirror],[data-es-rental-add],[data-es-toggle-pstart],[data-es-clear-path],[data-es-new],[data-es-clone-archetype],[data-es-open],[data-es-dup-slug],[data-es-del-slug],[data-es-back-gallery],[data-es-toggle-enabled],[data-es-test-staging],[data-es-pop],[data-es-pop-close],[data-es-set-tier],[data-es-set-bmode],[data-es-toggle-biome],[data-es-toggle-arr],[data-es-add-actor],[data-es-insp],[data-es-hud-opt],[data-es-story-opt],[data-es-opt-add],[data-es-opt-del],[data-es-set-picker],[data-es-set-outcome],[data-es-branch-ctx],[data-es-rng-add],[data-es-sub-add],[data-es-insert-token],[data-es-dialogue-add],[data-es-dialogue-del],[data-es-fx-del],[data-es-battle-toggle],[data-es-set-bkind],[data-es-enemy-add],[data-es-enemy-del],[data-es-toggle-bool],[data-es-toggle-arena-tag],[data-es-rewards-toggle],[data-es-arr-rem],[data-es-req-add],[data-es-req-del],[data-es-var-add],[data-es-var-del],[data-es-select-actor],[data-es-actor-del],[data-es-set-cue],[data-es-pick],[data-es-sim-reset],[data-es-sim-preset],[data-es-sim-next-intro],[data-es-sim-opt],[data-es-sim-force-rng],[data-es-sim-sub],[data-es-jump-err]",
    );
    if (!el) {
      return false;
    }

    if (el.dataset.esAiChip !== undefined) {
      const pool = el.dataset.esAiChipCtx === "edit" ? ES_AI_FOLLOWUP_CHIPS : ES_AI_CHIPS;
      const chip = pool[Number(el.dataset.esAiChip)];
      if (chip) {
        esAi.prompt = chip.prompt;
        esAi.error = "";
        renderContent(rootEl);
        const inp = rootEl?.querySelector("[data-es-ai-input]");
        inp?.focus();
      }
      return true;
    }
    if (el.dataset.esAiClear) {
      const cur = getSelected();
      const key = cur ? cur.slug : "__gallery__";
      esAi.threads[key] = [];
      esAi.error = "";
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esAiRevert !== undefined) {
      const cur = getSelected();
      if (cur) {
        const thread = getAiThread(cur.slug);
        const idx = Number(el.dataset.esAiRevert);
        const msg = thread[idx];
        if (msg?.snapshotBefore) {
          current[cur.slug] = clone(msg.snapshotBefore);
          thread.splice(Math.max(0, idx - 1));
          resetSim();
          notifyChange(true);
        }
      }
      return true;
    }
    if (el.dataset.esAiCancel) {
      esAi.abortController?.abort();
      return true;
    }
    if (el.dataset.esAiRun) {
      void runAiEncounterForge(el.dataset.esAiRun);
      return true;
    }
    if (el.dataset.esNew) {
      createBlankEncounter();
      return true;
    }
    if (el.dataset.esCloneArchetype) {
      cloneArchetype(el.dataset.esCloneArchetype);
      return true;
    }
    if (el.dataset.esDupSlug) {
      e.stopPropagation();
      duplicateEncounter(el.dataset.esDupSlug);
      return true;
    }
    if (el.dataset.esDelSlug) {
      e.stopPropagation();
      deleteEncounter(el.dataset.esDelSlug);
      return true;
    }
    if (el.dataset.esOpen) {
      openEncounter(el.dataset.esOpen);
      return true;
    }
    if (el.dataset.esBackGallery) {
      viewMode = "gallery";
      openPopover = null;
      renderContent(rootEl);
      return true;
    }

    const enc = getSelected();
    if (!enc) {
      return true;
    }

    if (el.dataset.esPick) {
      openVisualPickerFromButton(el, enc);
      return true;
    }
    if (el.dataset.esToggleEnabled) {
      enc.enabled = !enc.enabled;
      notifyChange(true);
      return true;
    }
    if (el.dataset.esTestStaging) {
      window.open(`${STAGING_GAME_URL}/?testEncounter=${encodeURIComponent(enc.slug)}`, "_blank", "noopener");
      return true;
    }
    if (el.dataset.esPop) {
      openPopover = openPopover === el.dataset.esPop ? null : el.dataset.esPop;
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esPopClose) {
      openPopover = null;
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esSetTier) {
      enc.tier = el.dataset.esSetTier;
      notifyChange(true);
      return true;
    }
    if (el.dataset.esSetBmode) {
      enc.biomeMode = el.dataset.esSetBmode;
      notifyChange(true);
      return true;
    }
    if (el.dataset.esToggleBiome) {
      const id = Number(el.dataset.esToggleBiome);
      enc.biomes = enc.biomes || [];
      const i = enc.biomes.indexOf(id);
      if (i >= 0) {
        enc.biomes.splice(i, 1);
      } else {
        enc.biomes.push(id);
      }
      notifyChange(true);
      return true;
    }
    if (el.dataset.esToggleArr) {
      const k = el.dataset.esToggleArr;
      const v = el.dataset.esVal;
      enc[k] = enc[k] || [];
      const i = enc[k].indexOf(v);
      if (i >= 0) {
        enc[k].splice(i, 1);
      } else {
        enc[k].push(v);
      }
      notifyChange(true);
      return true;
    }
    if (el.dataset.esAddActor) {
      const k = el.dataset.esAddActor;
      openPopover = null;
      const offsetX = (enc.stage.actors.length % 2 === 0 ? -1 : 1) * 28;
      const actor = { id: `actor-${Date.now()}`, kind: k, x: offsetX, y: 0, scale: 1, hasShadow: true };
      if (k === "species") {
        actor.speciesId = 150;
      } else if (k === "trainer") {
        actor.trainerType = 0;
      } else if (k === "item") {
        actor.itemKey = "LEFTOVERS";
      } else {
        actor.spriteKey = "";
      }
      enc.stage.actors.push(actor);
      selectedActorIdx = enc.stage.actors.length - 1;
      inspectorMode = "stage";
      notifyChange(true);
      // Immediately open the Visual Picker for the brand new actor!
      if (k === "species" || k === "trainer" || k === "item") {
        const fakeBtn = {
          dataset:
            k === "species"
              ? {
                  esPick: "species",
                  esPickPath: `stage.actors.${selectedActorIdx}.speciesId`,
                  esPickVarPath: `stage.actors.${selectedActorIdx}.varRef`,
                }
              : k === "trainer"
                ? { esPick: "trainer", esPickActorTrainer: String(selectedActorIdx) }
                : {
                    esPick: "item",
                    esPickPath: `stage.actors.${selectedActorIdx}.itemKey`,
                    esPickVarPath: `stage.actors.${selectedActorIdx}.varRef`,
                  },
        };
        openVisualPickerFromButton(fakeBtn, enc);
      }
      return true;
    }
    if (el.dataset.esInsp) {
      inspectorMode = el.dataset.esInsp;
      if (inspectorMode === "sim") {
        resetSim();
      }
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esHudOpt !== undefined || el.dataset.esStoryOpt !== undefined) {
      activeOptionIdx = Number(el.dataset.esHudOpt ?? el.dataset.esStoryOpt);
      activeBranchCtx = "base";
      inspectorMode = "choice";
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esOptAdd) {
      enc.options.push({
        id: `opt-${Date.now()}`,
        mode: "DEFAULT",
        label: `Choice ${enc.options.length + 1}`,
        tooltipMode: "AUTO",
        outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
      });
      activeOptionIdx = enc.options.length - 1;
      activeBranchCtx = "base";
      inspectorMode = "choice";
      notifyChange(true);
      return true;
    }
    if (el.dataset.esOptDel !== undefined) {
      enc.options.splice(Number(el.dataset.esOptDel), 1);
      activeOptionIdx = Math.max(0, activeOptionIdx - 1);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esSetPicker) {
      const [oi, kind] = el.dataset.esSetPicker.split(":");
      const opt = enc.options[Number(oi)];
      if (opt) {
        opt.picker = kind === "NONE" ? { kind: "NONE" } : kind === "PAY_MONEY" ? { kind, amount: 500 } : { kind };
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esSetSecPicker) {
      const [oi, kind] = el.dataset.esSetSecPicker.split(":");
      const opt = enc.options[Number(oi)];
      if (opt) {
        opt.secondaryPicker = kind === "NONE" ? undefined : kind === "PAY_MONEY" ? { kind, amount: 500 } : { kind };
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esSetSubPicker) {
      const [oi, ci, kind] = el.dataset.esSetSubPicker.split(":");
      const ch = enc.options[Number(oi)]?.outcome?.choices?.[Number(ci)];
      if (ch) {
        ch.picker = kind === "NONE" ? undefined : kind === "PAY_MONEY" ? { kind, amount: 500 } : { kind };
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esSetOutcome) {
      const [oi, kind] = el.dataset.esSetOutcome.split(":");
      const opt = enc.options[Number(oi)];
      if (opt) {
        if (kind === "DIRECT") {
          opt.outcome = { kind: "DIRECT", branch: { leaveWithoutBattle: true } };
        } else if (kind === "WEIGHTED_RNG") {
          opt.outcome = {
            kind: "WEIGHTED_RNG",
            entries: [
              {
                id: "r1",
                label: "Jackpot",
                weight: 70,
                branch: { rewards: { guaranteedTiers: ["GREAT"], fillRemaining: true } },
              },
              {
                id: "r2",
                label: "Backfire",
                weight: 30,
                branch: { effects: [{ kind: "damageParty", percent: 20, canFaint: false }], leaveWithoutBattle: true },
              },
            ],
          };
        } else {
          opt.outcome = {
            kind: "SUB_CHOICE",
            prompt: "Push your luck again?",
            maxDepth: 3,
            choices: [
              {
                label: "Keep Going",
                continueLoop: true,
                resolution: { effects: [{ kind: "giveMoney", amount: 500 }] },
              },
              { label: "Stop Safely", continueLoop: false, resolution: { leaveWithoutBattle: true } },
            ],
          };
        }
        activeBranchCtx = "base";
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esBranchCtx) {
      activeBranchCtx = el.dataset.esBranchCtx;
      const opt = getActiveOption(enc);
      if (activeBranchCtx === "special" && opt && !opt.specialOutcome) {
        opt.specialOutcome = {
          kind: "DIRECT",
          branch: { dialogue: [{ text: "A special bonus triggers!" }], leaveWithoutBattle: true },
        };
      }
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esRngAdd !== undefined) {
      const opt = enc.options[Number(el.dataset.esRngAdd)];
      if (opt?.outcome?.kind === "WEIGHTED_RNG") {
        opt.outcome.entries.push({
          id: `rng-${Date.now()}`,
          label: "New Outcome",
          weight: 20,
          branch: { leaveWithoutBattle: true },
        });
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esSubAdd !== undefined) {
      const opt = enc.options[Number(el.dataset.esSubAdd)];
      if (opt?.outcome?.kind === "SUB_CHOICE") {
        opt.outcome.choices.push({
          label: "Sub-Option",
          continueLoop: false,
          resolution: { leaveWithoutBattle: true },
        });
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esInsertToken) {
      const prev = String(getByPath(enc, el.dataset.esTokenTarget) || "");
      setByPath(enc, el.dataset.esTokenTarget, prev ? `${prev} ${el.dataset.esInsertToken}` : el.dataset.esInsertToken);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esDialogueAdd) {
      const arr = getByPath(enc, el.dataset.esDialogueAdd) || [];
      arr.push({ text: "" });
      setByPath(enc, el.dataset.esDialogueAdd, arr);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esDialogueDel) {
      const arr = getByPath(enc, el.dataset.esDialogueDel) || [];
      arr.splice(Number(el.dataset.esIdx), 1);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esFxDel) {
      const arr = getByPath(enc, el.dataset.esFxDel);
      if (Array.isArray(arr)) {
        arr.splice(Number(el.dataset.esIdx), 1);
      }
      notifyChange(true);
      return true;
    }
    if (el.dataset.esBattleToggle) {
      const branch = getByPath(enc, el.dataset.esBattleToggle);
      if (branch) {
        if (branch.battle) {
          branch.battle = undefined;
        } else {
          branch.battle = {
            kind: "BOSS",
            enemies: [{ speciesId: 150, isBoss: true, bossSegments: 3, omniBoost: 1 }],
            twists: { catchAllowed: true, fleeAllowed: true },
            onWinKO: { rewards: { guaranteedTiers: ["ULTRA"], fillRemaining: true } },
          };
        }
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esSetBkind) {
      const [bp, kind] = el.dataset.esSetBkind.split(":");
      const b = getByPath(enc, bp);
      if (b) {
        b.kind = kind;
        if (kind === "TRAINER" && b.trainerType == null) {
          b.trainerType = 0;
        }
        if ((kind === "WILD_SINGLE" || kind === "WILD_DOUBLE" || kind === "BOSS") && b.enemies?.length === 0) {
          b.enemies = [{ speciesId: 150, isBoss: kind === "BOSS", bossSegments: 3 }];
        }
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esEnemyAdd) {
      const arr = getByPath(enc, el.dataset.esEnemyAdd) || [];
      arr.push({ speciesId: 150, isBoss: false, levelOffset: 0 });
      setByPath(enc, el.dataset.esEnemyAdd, arr);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esEnemyDel) {
      const arr = getByPath(enc, el.dataset.esEnemyDel);
      if (Array.isArray(arr)) {
        arr.splice(Number(el.dataset.esIdx), 1);
      }
      notifyChange(true);
      return true;
    }
    if (el.dataset.esGauntletAdd) {
      const arr = getByPath(enc, el.dataset.esGauntletAdd) || [];
      if (arr.length < 3) {
        arr.push({
          label: `Round ${arr.length + 2}: Boss Phase`,
          healBetweenRoundsPercent: 50,
          cureStatusBetweenRounds: true,
          kind: "BOSS",
          enemies: [{ speciesId: 487, isBoss: true, bossSegments: 3, levelOffset: 1 }],
        });
        setByPath(enc, el.dataset.esGauntletAdd, arr);
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esToggleMirror) {
      const tw = getByPath(enc, el.dataset.esToggleMirror) || {};
      if (tw.mirrorPlayerParty) {
        tw.mirrorPlayerParty = undefined;
      } else {
        tw.mirrorPlayerParty = { levelOffset: 0, omniBoost: 1, copyItems: true, shiny: true };
      }
      setByPath(enc, el.dataset.esToggleMirror, tw);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esRentalAdd) {
      const tw = getByPath(enc, el.dataset.esRentalAdd) || {};
      tw.rentalParty = Array.isArray(tw.rentalParty) ? tw.rentalParty : [];
      if (tw.rentalParty.length < 6) {
        tw.rentalParty.push({ speciesId: 212, levelOffset: 0 });
      }
      setByPath(enc, el.dataset.esRentalAdd, tw);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esTogglePstart) {
      const tw = getByPath(enc, el.dataset.esTogglePstart) || {};
      if (tw.playerStart) {
        tw.playerStart = undefined;
      } else {
        tw.playerStart = { hpPercent: 50, omniBoost: 0, startWithSubstitute: false };
      }
      setByPath(enc, el.dataset.esTogglePstart, tw);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esClearPath) {
      setByPath(enc, el.dataset.esClearPath, undefined);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esToggleBool) {
      const cur = Boolean(getByPath(enc, el.dataset.esToggleBool));
      setByPath(enc, el.dataset.esToggleBool, !cur);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esToggleArenaTag) {
      const arr = getByPath(enc, el.dataset.esToggleArenaTag) || [];
      const tag = el.dataset.esTag;
      const side = el.dataset.esSide || "BOTH";
      const i = arr.findIndex(a => a.tag === tag);
      if (i >= 0) {
        arr.splice(i, 1);
      } else {
        arr.push({ tag, side, turns: 5 });
      }
      setByPath(enc, el.dataset.esToggleArenaTag, arr);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esRewardsToggle) {
      const branch = getByPath(enc, el.dataset.esRewardsToggle);
      if (branch) {
        if (branch.rewards) {
          branch.rewards = undefined;
        } else {
          branch.rewards = {
            guaranteedTiers: ["GREAT"],
            fillRemaining: true,
            allowReroll: true,
            allowLuckUpgrades: true,
          };
        }
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esArrRem) {
      const arr = getByPath(enc, el.dataset.esArrRem);
      if (Array.isArray(arr)) {
        arr.splice(Number(el.dataset.esIdx), 1);
      }
      notifyChange(true);
      return true;
    }
    if (el.dataset.esReqAdd) {
      const gp = el.dataset.esReqAdd;
      const scope = el.dataset.esReqScope;
      let g = getByPath(enc, gp);
      if (!g) {
        g = { op: "AND", items: [] };
        setByPath(enc, gp, g);
      }
      g.items.push(
        scope === "scene"
          ? { scope: "scene", kind: "money", amount: 500 }
          : { scope: "party", kind: "type", types: [9] },
      );
      notifyChange(true);
      return true;
    }
    if (el.dataset.esReqDel) {
      const g = getByPath(enc, el.dataset.esReqDel);
      if (g?.items) {
        g.items.splice(Number(el.dataset.esIdx), 1);
      }
      notifyChange(true);
      return true;
    }
    if (el.dataset.esVarAdd) {
      enc.variables = enc.variables || [];
      enc.variables.push({ name: `var${enc.variables.length + 1}`, kind: "waveMoney", multiplier: 1, minAmount: 300 });
      notifyChange(true);
      return true;
    }
    if (el.dataset.esVarDel !== undefined) {
      enc.variables.splice(Number(el.dataset.esVarDel), 1);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esSelectActor !== undefined) {
      selectedActorIdx = Number(el.dataset.esSelectActor);
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esActorDel !== undefined) {
      enc.stage.actors.splice(Number(el.dataset.esActorDel), 1);
      selectedActorIdx = Math.max(0, selectedActorIdx - 1);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esSetCue) {
      enc.stage.introCue = el.dataset.esSetCue;
      notifyChange(true);
      return true;
    }
    if (el.dataset.esJumpErr) {
      const t = el.dataset.esJumpErr;
      const p = el.dataset.esJumpPath || "";
      openPopover = null;
      const optMatch = /^options\[(\d+)\]/.exec(p);
      if (optMatch) {
        activeOptionIdx = Math.max(0, Math.min((enc.options || []).length - 1, Number(optMatch[1])));
        inspectorMode = "choice";
      } else if (
        t === "stage"
        || p === "title"
        || p === "description"
        || p === "query"
        || p.startsWith("introDialogue")
        || p.startsWith("stage.")
      ) {
        inspectorMode = "stage";
      } else if (t === "spawn") {
        if (p === "waveRange") {
          openPopover = "waves";
        } else if (p === "biomes") {
          openPopover = "biomes";
        } else if (p === "tier") {
          openPopover = "tier";
        } else if (p === "sceneRequirements") {
          openPopover = "spawn";
        } else {
          openPopover = "settings";
        }
      } else {
        inspectorMode = "choice";
      }
      renderContent(rootEl);
      requestAnimationFrame(() => {
        if (!rootEl) {
          return;
        }
        let target = null;
        if (p === "title") {
          target = rootEl.querySelector(".es-wb-title-input");
        } else if (p === "description" || p === "query") {
          target = rootEl.querySelector(`[data-es-path="${p}"]`);
        } else if (optMatch) {
          target = rootEl.querySelector(`[data-es-path="options.${optMatch[1]}.label"]`);
        }
        if (target && typeof target.focus === "function") {
          target.scrollIntoView({ block: "center", behavior: "smooth" });
          target.focus();
          if (typeof target.select === "function") {
            target.select();
          }
        }
      });
      return true;
    }

    // Simulator
    if (el.dataset.esSimReset) {
      resetSim();
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esSimPreset) {
      resetSim(el.dataset.esSimPreset);
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esSimNextIntro) {
      const beat = enc.introDialogue?.[sim.introStep];
      if (beat) {
        sim.log.push(C().interpolateTokens(beat.text, sim.tokens));
      }
      sim.introStep++;
      if (sim.introStep >= (enc.introDialogue || []).length) {
        sim.stage = "menu";
      }
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esSimOpt !== undefined) {
      simSelectOption(Number(el.dataset.esSimOpt));
      return true;
    }
    if (el.dataset.esSimForceRng !== undefined) {
      const entry = sim.pendingRngEntries?.[Number(el.dataset.esSimForceRng)];
      if (entry) {
        sim.log.push(`🎲 Forced ${entry.weight}% — ${entry.label}`);
        simApplyBranch(entry.branch);
        sim.stage = "done";
      }
      renderContent(rootEl);
      return true;
    }
    if (el.dataset.esSimSub !== undefined) {
      const ch = sim.pendingSubChoice?.choices?.[Number(el.dataset.esSimSub)];
      if (ch) {
        sim.subDepth++;
        sim.log.push(`↳ Sub-choice: ${C().interpolateTokens(ch.label, sim.tokens)}`);
        simApplyBranch(ch.resolution);
        if (!ch.continueLoop || sim.subDepth >= (sim.pendingSubChoice.maxDepth || 3) || ch.resolution.battle) {
          sim.stage = "done";
        }
      }
      renderContent(rootEl);
      return true;
    }

    return false;
  }

  function handleInput(e) {
    if (P().handleInput(e, rootEl, getPickerCtx())) {
      return true;
    }
    const el = e.target;
    if (!el?.closest(".es-root")) {
      return false;
    }

    if (el.dataset.esAiInput !== undefined) {
      esAi.prompt = el.value;
      return true;
    }
    if (el.dataset.esExactWaves !== undefined) {
      const cur = getSelected();
      if (cur && e.type === "change") {
        const nums = el.value
          .split(/[^0-9]+/)
          .map(x => Number(x))
          .filter(n => Number.isInteger(n) && n >= 1 && n <= 200);
        const clean = Array.from(new Set(nums))
          .sort((a, b) => a - b)
          .slice(0, 20);
        cur.exactWaves = clean.length > 0 ? clean : undefined;
        if (!cur.exactWaves) {
          cur.guaranteedOnExactWaves = false;
        }
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esGallerySearch !== undefined) {
      gallerySearch = el.value;
      renderContent(rootEl);
      const inp = rootEl.querySelector("[data-es-gallery-search]");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(gallerySearch.length, gallerySearch.length);
      }
      return true;
    }

    const enc = getSelected();
    if (!enc) {
      return true;
    }

    if (el.dataset.esSlug) {
      if (e.type !== "change") {
        return true;
      }
      const oldSlug = enc.slug;
      const nextSlug = uniqueSlug(el.value);
      if (nextSlug !== oldSlug) {
        enc.slug = nextSlug;
        current[nextSlug] = enc;
        current[oldSlug] = undefined;
        const clean = {};
        for (const [k, v] of Object.entries(current)) {
          if (v) {
            clean[k] = v;
          }
        }
        current = clean;
        selectedSlug = nextSlug;
        notifyChange(true);
      }
      return true;
    }

    if (el.dataset.esSpriteUpload !== undefined) {
      const idx = Number(el.dataset.esSpriteUpload);
      const file = el.files?.[0];
      if (!file) {
        return true;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const actor = enc.stage.actors[idx];
        if (actor && actor.kind === "customSprite") {
          actor.dataUrl = String(reader.result || "");
          actor.spriteKey = `er_custom_${enc.slug.replace(/[^a-z0-9]+/g, "_")}_${idx}`;
          actor.fileRoot = "mystery-encounters";
          notifyChange(true);
        }
      };
      reader.readAsDataURL(file);
      return true;
    }

    if (el.dataset.esPath) {
      const raw =
        el.type === "number" || el.type === "range" ? (el.value === "" ? undefined : Number(el.value)) : el.value;
      setByPath(enc, el.dataset.esPath, raw);
      if (el.dataset.esLive && e.type === "input") {
        syncLiveHudPreview(enc);
        callbacks.onChange?.();
      } else {
        notifyChange(e.type === "change" || el.type === "range");
      }
      return true;
    }
    if (el.dataset.esNum) {
      setByPath(enc, el.dataset.esNum, Number(el.value));
      notifyChange(true);
      return true;
    }
    if (el.dataset.esBool) {
      setByPath(enc, el.dataset.esBool, Boolean(el.checked));
      notifyChange(true);
      return true;
    }
    if (el.dataset.esNumArr) {
      setByPath(enc, el.dataset.esNumArr, [Number(el.value)]);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esTierArr) {
      setByPath(enc, el.dataset.esTierArr, el.value ? [el.value] : []);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esSingleBeat) {
      setByPath(enc, el.dataset.esSingleBeat, el.value.trim() ? [{ text: el.value }] : []);
      notifyChange(e.type === "change");
      return true;
    }
    if (el.dataset.esOptMode !== undefined) {
      const opt = enc.options[Number(el.dataset.esOptMode)];
      if (opt) {
        opt.mode = el.value;
        if ((opt.mode === "DEFAULT_OR_SPECIAL" || opt.mode === "DISABLED_OR_SPECIAL") && !opt.specialOutcome) {
          opt.specialOutcome = {
            kind: "DIRECT",
            branch: { dialogue: [{ text: "Special outcome!" }], leaveWithoutBattle: true },
          };
        }
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esVarKind !== undefined) {
      const idx = Number(el.dataset.esVarKind);
      const name = enc.variables[idx]?.name || `var${idx + 1}`;
      const k = el.value;
      if (k === "waveMoney") {
        enc.variables[idx] = { name, kind: k, multiplier: 1, minAmount: 300 };
      } else if (k === "rolledPokemon") {
        enc.variables[idx] = { name, kind: k, source: "STARTER_COST", minCost: 2, maxCost: 6 };
      } else if (k === "rolledItem") {
        enc.variables[idx] = { name, kind: k, source: "POOL", itemPool: ["LEFTOVERS"] };
      } else if (k === "rolledMove") {
        enc.variables[idx] = { name, kind: k, source: "POOL", movePool: [85] };
      } else {
        enc.variables[idx] = { name, kind: "partyMember", selector: "RANDOM" };
      }
      notifyChange(true);
      return true;
    }
    if (el.dataset.esAuraPreset) {
      const idx = el.value === "" ? -1 : Number(el.value);
      const preset = PRESET_BATTLE_AURAS[idx];
      if (preset) {
        const arr = getByPath(enc, el.dataset.esAuraPreset) || [];
        arr.push(clone(preset));
        setByPath(enc, el.dataset.esAuraPreset, arr);
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esReqOp) {
      const g = getByPath(enc, el.dataset.esReqOp) || { op: el.value, items: [] };
      g.op = el.value;
      setByPath(enc, el.dataset.esReqOp, g);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esReqKind) {
      const prev = getByPath(enc, el.dataset.esReqKind) || {};
      const k = el.value;
      const scope = prev.scope || "scene";
      let next = { scope, kind: k };
      if (k === "money") {
        next = { scope: "scene", kind: k, amount: 500 };
      } else if (k === "partySize") {
        next = { scope: "scene", kind: k, min: 1, max: 6 };
      } else if (k === "waveRange") {
        next = { scope: "scene", kind: k, min: 15, max: 165 };
      } else if (k === "weather") {
        next = { scope: "scene", kind: k, weathers: [1] };
      } else if (k === "timeOfDay") {
        next = { scope: "scene", kind: k, times: [0] };
      } else if (k === "previousEncounter") {
        next = { scope: "scene", kind: k, encounterId: 0 };
      } else if (k === "persistentModifier") {
        next = { scope: "scene", kind: k, modifierKeys: ["SHINY_CHARM"] };
      } else if (k === "runFlag") {
        next = { scope: "scene", kind: k, key: "faction.ally", expected: true };
      } else if (k === "runCounter") {
        next = { scope: "scene", kind: k, key: "syndicate_rep", op: ">=", value: 2 };
      } else if (k === "type") {
        next = { scope: "party", kind: k, types: [9] };
      } else if (k === "moveGroup") {
        next = { scope: "party", kind: k, group: "CHARMING_MOVES" };
      } else if (k === "species") {
        next = { scope: "party", kind: k, speciesIds: [25] };
      } else if (k === "move") {
        next = { scope: "party", kind: k, moveIds: [85] };
      } else if (k === "ability") {
        next = { scope: "party", kind: k, abilityIds: [22] };
      } else if (k === "heldItem") {
        next = { scope: "party", kind: k, itemKeys: ["LEFTOVERS"] };
      } else if (k === "nature") {
        next = { scope: "party", kind: k, natures: [3] };
      } else if (k === "status") {
        next = { scope: "party", kind: k, statuses: [1] };
      } else if (k === "level") {
        next = { scope: "party", kind: k, min: 1, max: 100 };
      } else if (k === "hpRatio") {
        next = { scope: "party", kind: k, min: 0, max: 0.5 };
      }
      setByPath(enc, el.dataset.esReqKind, next);
      notifyChange(true);
      return true;
    }

    return true;
  }

  // -------------------------------------------------------------------------
  // Public Studio API
  // -------------------------------------------------------------------------

  function dirtyCount() {
    let n = 0;
    const allKeys = new Set([...Object.keys(baseline), ...Object.keys(current)]);
    for (const k of allKeys) {
      if (JSON.stringify(baseline[k]) !== JSON.stringify(current[k])) {
        n++;
      }
    }
    return n;
  }

  function buildDelta() {
    const delta = {};
    const errors = [];
    const allKeys = new Set([...Object.keys(baseline), ...Object.keys(current)]);
    for (const k of allKeys) {
      const a = baseline[k];
      const b = current[k];
      if (JSON.stringify(a) === JSON.stringify(b)) {
        continue;
      }
      if (b) {
        const out = clone(b);
        if (typeof out.query !== "string" || !out.query.trim()) {
          out.query = "What will you do?";
        }
        const res = C().lintEncounter(out, current);
        if (!res.ok) {
          errors.push(`Encounter "${out.title || k}": ${res.errors[0].message}`);
        }
        delta[k] = out;
      } else {
        delta[k] = null;
      }
    }
    return { delta, errors };
  }

  function markSaved() {
    for (const enc of Object.values(current)) {
      if (enc && (typeof enc.query !== "string" || !enc.query.trim())) {
        enc.query = "What will you do?";
      }
    }
    baseline = clone(current);
    if (rootEl) {
      renderContent(rootEl);
    }
  }

  function init(opts) {
    catalog = opts.catalog || null;
    speciesList = opts.species || [];
    speciesById = new Map(speciesList.map(s => [Number(s.id), s]));
    movesList = opts.moves || [];
    movesById = new Map(movesList.map(m => [Number(m.id), m]));
    abilitiesList = opts.abilities || [];
    abilitiesById = new Map(abilitiesList.map(a => [Number(a.id), a]));
    itemsList = opts.items || [];
    heldItemsList = opts.heldItems || [];
    trainerClasses = opts.trainerClasses || [];
    bgmList = opts.bgm || [];
    getCustomItemsFn = opts.getCustomItems || (() => []);
    getCustomAbilitiesFn = opts.getCustomAbilities || (() => []);
    getCustomTrainersFn = opts.getCustomTrainers || (() => []);
    aiEndpoint = opts.aiEndpoint || "";
    callbacks = opts.callbacks || callbacks;
    baseline = clone(opts.encounters && typeof opts.encounters === "object" ? opts.encounters : {});
    current = clone(baseline);
    selectedSlug = Object.keys(current).sort()[0] || null;
    viewMode = "gallery";
    resetSim();
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey && e.target?.dataset?.esAiInput !== undefined) {
      e.preventDefault();
      void runAiEncounterForge(viewMode === "workbench" && getSelected() ? "edit" : "new");
      return true;
    }
    return false;
  }

  function applyExternalEntry(slug, val) {
    if (!slug) {
      return;
    }
    if (val === null || val === undefined) {
      delete current[slug];
      delete baseline[slug];
      if (selectedSlug === slug) {
        selectedSlug = Object.keys(current).sort()[0] || null;
        viewMode = "gallery";
      }
    } else {
      current[slug] = clone(val);
      baseline[slug] = clone(val);
    }
    notifyChange(true);
  }

  window.erEncounterStudio = {
    init,
    dirtyCount,
    buildDelta,
    markSaved,
    renderContent,
    handleClick,
    handleInput,
    handleKeyDown,
    openEncounter,
    applyExternalEntry,
    applyDelta(delta) {
      if (!delta || typeof delta !== "object") {
        return;
      }
      for (const [slug, val] of Object.entries(delta)) {
        if (val === null || val === undefined) {
          delete current[slug];
          if (selectedSlug === slug) {
            selectedSlug = Object.keys(current).sort()[0] || null;
            viewMode = "gallery";
          }
        } else {
          current[slug] = clone(val);
        }
      }
      notifyChange(true);
    },
    getCatalog: () => current,
    getBaselineMap: () => clone(baseline),
    listEncounters: () => Object.values(current),
    cloneArchetype,
  };
})();
