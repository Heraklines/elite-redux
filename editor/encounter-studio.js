/**
 * Mystery Encounter Studio v1 — Interactive Editor, 1:1 Stage Preview,
 * Storyboard, Battle Twist Builder, Playable Simulator & Soft-Lock Linter.
 */
(() => {
  const RAW_ASSETS = "https://raw.githubusercontent.com/Heraklines/er-assets/main";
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
      label: "Wave 120 Rich + Diverse",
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

  const EFFECT_TYPES = [
    ["giveMoney", "Give Money (₽)"],
    ["takeMoney", "Take Money (₽)"],
    ["healParty", "Heal Party (% HP)"],
    ["damageParty", "Damage Party (% HP)"],
    ["healTarget", "Heal Target Mon"],
    ["damageTarget", "Damage Target Mon"],
    ["inflictStatus", "Inflict Status"],
    ["cureStatus", "Cure Status"],
    ["grantExp", "Grant Bonus EXP"],
    ["grantLevels", "Grant Levels"],
    ["changeFriendship", "Change Friendship"],
    ["changeNature", "Change Nature"],
    ["boostIVs", "Boost IVs"],
    ["teachMove", "Teach Move"],
    ["grantAbility", "Grant Ability / Innate (Ability Studio)"],
    ["giveHeldItem", "Give Held Item (Item Studio)"],
    ["removeHeldItem", "Remove Held Item"],
    ["transmuteHeldItem", "Transmute Held Item"],
    ["givePersistentModifier", "Give Relic / Persistent Mod (Item Studio)"],
    ["addPokemonToParty", "Recruit Pokémon (incl. Custom Mons)"],
    ["removePickedPokemon", "Release Chosen Pokémon"],
    ["queueEncounter", "Queue Follow-Up Encounter"],
    ["warpNextBiome", "Warp Next Biome"],
    ["showMessage", "Show Narrative Message"],
  ];

  const SCENE_REQ_TYPES = [
    ["money", "Has Money (₽ or Var)"],
    ["partySize", "Party Size Range"],
    ["weather", "Active Weather"],
    ["timeOfDay", "Time of Day"],
    ["waveRange", "Wave Range"],
    ["waveModulus", "Wave Modulus"],
    ["previousEncounter", "Seen Previous Encounter"],
    ["persistentModifier", "Has Persistent Mod / Relic"],
  ];

  const PARTY_REQ_TYPES = [
    ["type", "Has Pokémon Type"],
    ["moveGroup", "Has Move/Ability Group"],
    ["species", "Has Specific Species"],
    ["move", "Knows Move"],
    ["canLearnMove", "Can Learn Move"],
    ["ability", "Has Ability (incl. Custom)"],
    ["nature", "Has Nature"],
    ["status", "Has Status Condition"],
    ["heldItem", "Holds Item"],
    ["level", "Level Range"],
    ["hpRatio", "HP Ratio Range"],
    ["friendship", "Friendship Range"],
  ];

  let catalog = null;
  let speciesList = [];
  let movesList = [];
  let abilitiesList = [];
  let itemsList = [];
  let trainerClasses = [];
  let bgmList = [];
  let getCustomItemsFn = () => [];
  let getCustomAbilitiesFn = () => [];
  let getCustomTrainersFn = () => [];
  let callbacks = { onChange: () => {}, render: () => {} };

  let baseline = {};
  let current = {};
  let selectedSlug = null;
  let activeSubTab = "spawn"; // spawn | stage | choices | battle | sim
  let activeOptionIdx = 0;
  let activeBranchCtx = "base"; // base | special | rng:i | sub:i
  let selectedActorIdx = 0;
  let searchQuery = "";
  let showVaultModal = false;
  let rootEl = null;

  // Interactive simulator state
  const sim = {
    presetId: "rich",
    stage: "intro", // intro | menu | rng | sub | done
    introStep: 0,
    log: [],
    money: 28500,
    partyHp: 100,
    queued: [],
    warpedBiome: null,
    pendingOptionIdx: null,
    pendingRngEntries: null,
    pendingSubChoice: null,
    subDepth: 0,
    tokens: {},
  };

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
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
      const keys = Object.keys(current).sort();
      selectedSlug = keys[0] || null;
    }
    return selectedSlug ? current[selectedSlug] : null;
  }

  function notifyChange(rerender = true) {
    callbacks.onChange?.();
    if (rerender && rootEl) {
      renderContent(rootEl);
    }
  }

  function allMergedAbilities() {
    const out = abilitiesList.slice();
    for (const ca of getCustomAbilitiesFn() || []) {
      if (ca && ca.id != null) {
        out.push({ id: ca.id, name: `★ ${ca.name || ca.const || ca.id}` });
      }
    }
    return out;
  }

  function allMergedItems() {
    const out = itemsList.slice();
    for (const ci of getCustomItemsFn() || []) {
      const key = ci.key || ci.slug;
      const name = ci.item?.name || ci.name || key;
      if (key) {
        out.push({ key: `custom:${key}`, label: `★ ${name} (Item Studio)` });
      }
    }
    return out;
  }

  function getPreviewTokens(enc, presetOverride) {
    const preset = presetOverride || MOCK_PARTIES.find(p => p.id === sim.presetId) || MOCK_PARTIES[1];
    const biomeObj = (catalog?.biomes || []).find(b => b.id === (enc.stage?.previewBiome ?? enc.biomes?.[0] ?? 1));
    const tokens = {
      biomeName: biomeObj?.label || preset.biome,
      wave: String(preset.wave),
      leadMon: preset.party[0]?.name || "Pikachu",
      chosenMon: preset.party[0]?.name || "Pikachu",
      chosenItem: preset.party[0]?.held || "Leftovers",
      chosenMove: preset.party[0]?.moves?.[0] || "Tackle",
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
        const spId = v.speciesPool?.[0] || 25;
        const sp = speciesList.find(s => s.id === spId);
        tokens[v.name] = sp?.name || "Pikachu";
      } else if (v.kind === "rolledItem") {
        tokens[v.name] = humanizeKey(v.itemPool?.[0] || "Leftovers");
      } else if (v.kind === "rolledMove") {
        const mvId = v.movePool?.[0] || 85;
        const mv = movesList.find(m => m.id === mvId);
        tokens[v.name] = mv?.name || "Thunderbolt";
      } else if (v.kind === "partyMember") {
        tokens[v.name] = preset.party[0]?.name || "Pikachu";
      }
    }
    return tokens;
  }

  const trainerAtlasCache = new Map();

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
    root.querySelectorAll("[data-es-trainer-file]").forEach(el => {
      const file = el.dataset.esTrainerFile;
      if (!file) {
        return;
      }
      const paint = info => {
        if (!el.isConnected || !info) {
          return;
        }
        const scale = Math.min(2, 108 / Math.max(1, info.h));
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

  function humanizeKey(k) {
    return String(k || "")
      .replace(/^custom:/, "")
      .replace(/^ER_CUSTOM_/, "")
      .split(/[_-]+/)
      .filter(Boolean)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");
  }

  function actorTrainerFile(actor) {
    if (actor.kind === "trainer") {
      const tc = trainerClasses[actor.trainerType] || trainerClasses[0];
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

  function actorSpriteUrl(actor, enc) {
    if (actor.kind === "customSprite") {
      if (actor.dataUrl) {
        return actor.dataUrl;
      }
      if (actor.spriteKey) {
        return `${RAW_ASSETS}/images/${actor.fileRoot || "mystery-encounters"}/${actor.spriteKey}.png`;
      }
      return "";
    }
    if (actor.kind === "species") {
      let id = actor.speciesId || 25;
      if (actor.varRef) {
        const v = (enc.variables || []).find(x => x.name === actor.varRef);
        if (v?.speciesPool?.[0]) {
          id = v.speciesPool[0];
        }
      }
      return `${RAW_ASSETS}/images/pokemon/elite-redux/${id}.png`;
    }
    if (actor.kind === "trainer") {
      const tc = trainerClasses[actor.trainerType] || trainerClasses[0];
      const sp = tc?.sprite || "backpacker";
      const suffix = tc?.genders ? (actor.female ? "_f" : "_m") : "";
      return `${RAW_ASSETS}/images/trainer/${sp}${suffix}.png`;
    }
    if (actor.kind === "customTrainer") {
      const ct = (getCustomTrainersFn() || []).find(t => t.key === actor.customTrainerKey);
      if (ct?.spriteKey) {
        return `${RAW_ASSETS}/images/trainer/${ct.spriteKey}.png`;
      }
      return `${RAW_ASSETS}/images/trainer/ace_trainer_m.png`;
    }
    if (actor.kind === "item") {
      return `${RAW_ASSETS}/images/items/leftovers.png`;
    }
    return "";
  }

  function getActiveOption(enc) {
    const opts = enc.options || [];
    if (activeOptionIdx >= opts.length) {
      activeOptionIdx = Math.max(0, opts.length - 1);
    }
    return opts[activeOptionIdx] || null;
  }

  function getTargetBranch(opt) {
    if (!opt) {
      return null;
    }
    if (activeBranchCtx === "special" && opt.specialOutcome) {
      return opt.specialOutcome.kind === "DIRECT"
        ? opt.specialOutcome.branch
        : opt.specialOutcome.entries?.[0]?.branch || null;
    }
    if (opt.outcome?.kind === "DIRECT") {
      return opt.outcome.branch;
    }
    if (opt.outcome?.kind === "WEIGHTED_RNG") {
      const idx = activeBranchCtx.startsWith("rng:") ? Number(activeBranchCtx.slice(4)) : 0;
      return opt.outcome.entries?.[idx]?.branch || opt.outcome.entries?.[0]?.branch || null;
    }
    if (opt.outcome?.kind === "SUB_CHOICE") {
      const idx = activeBranchCtx.startsWith("sub:") ? Number(activeBranchCtx.slice(4)) : 0;
      return opt.outcome.choices?.[idx]?.resolution || opt.outcome.choices?.[0]?.resolution || null;
    }
    return null;
  }

  function createBlankEncounter() {
    const id = nextAvailableId();
    const slug = uniqueSlug("new-encounter");
    current[slug] = {
      id,
      slug,
      enabled: false,
      version: 1,
      title: "New Mystery Encounter",
      description: "A strange presence appears along the trail in {{biomeName}}.",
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
        actors: [{ id: "actor-1", kind: "species", speciesId: 25, x: 0, y: 0, scale: 1, hasShadow: true }],
      },
      introDialogue: [{ text: "A curious figure steps onto the path..." }],
      variables: [],
      options: [
        {
          id: "opt-1",
          mode: "DEFAULT",
          label: "Investigate",
          tooltipMode: "AUTO",
          outcome: {
            kind: "DIRECT",
            branch: {
              dialogue: [{ text: "You uncover a modest stash of supplies!" }],
              rewards: { guaranteedTiers: ["GREAT"], fillRemaining: true },
            },
          },
        },
        {
          id: "opt-leave",
          mode: "DEFAULT",
          label: "Move On",
          tooltipMode: "AUTO",
          outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
        },
      ],
      catchAllowed: true,
      fleeAllowed: true,
    };
    selectedSlug = slug;
    activeOptionIdx = 0;
    activeSubTab = "spawn";
    resetSim();
    notifyChange(true);
  }

  function cloneArchetype(archetypeKey) {
    const arch = window.erEncounterCore.ARCHETYPES.find(a => a.key === archetypeKey);
    if (!arch) {
      return;
    }
    const id = nextAvailableId();
    const slug = uniqueSlug(arch.key);
    const bp = clone(arch.blueprint);
    bp.id = id;
    bp.slug = slug;
    bp.enabled = false; // Always starts as Draft until staff enables for live pool
    bp.version = 1;
    current[slug] = bp;
    selectedSlug = slug;
    activeOptionIdx = 0;
    activeBranchCtx = "base";
    showVaultModal = false;
    resetSim();
    notifyChange(true);
  }

  function duplicateSelected() {
    const enc = getSelected();
    if (!enc) {
      return;
    }
    const id = nextAvailableId();
    const slug = uniqueSlug(`${enc.slug}-copy`);
    const copy = clone(enc);
    copy.id = id;
    copy.slug = slug;
    copy.title = `${enc.title} (Copy)`;
    copy.enabled = false;
    current[slug] = copy;
    selectedSlug = slug;
    resetSim();
    notifyChange(true);
  }

  function deleteSelected() {
    const enc = getSelected();
    if (!enc) {
      return;
    }
    delete current[enc.slug];
    selectedSlug = Object.keys(current).sort()[0] || null;
    activeOptionIdx = 0;
    resetSim();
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
    sim.pendingOptionIdx = null;
    sim.pendingRngEntries = null;
    sim.pendingSubChoice = null;
    sim.subDepth = 0;
    sim.tokens = enc ? getPreviewTokens(enc, preset) : {};
  }

  function evalSimRequirementGroup(group, preset) {
    if (!group?.items || group.items.length === 0) {
      return true;
    }
    const checkItem = item => {
      if (item.op) {
        return evalSimRequirementGroup(item, preset);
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
      // Party leaf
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
    return group.op === "OR" ? group.items.some(checkItem) : group.items.every(checkItem);
  }

  function simApplyBranch(branch, _enc) {
    const interp = s => window.erEncounterCore.interpolateTokens(s, sim.tokens);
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
        sim.log.push(`(+) Healed +${fx.percent || 50}% HP (Avg HP ${sim.partyHp}%)`);
      } else if (fx.kind === "damageParty" || fx.kind === "damageTarget") {
        sim.partyHp = Math.max(1, sim.partyHp - (fx.percent || 25));
        sim.log.push(`(-) Took ${fx.percent || 25}% HP damage (Avg HP ${sim.partyHp}%)`);
      } else if (fx.kind === "warpNextBiome") {
        const b = (catalog?.biomes || []).find(x => x.id === fx.biomeId);
        sim.warpedBiome = b?.label || `Biome #${fx.biomeId}`;
        sim.log.push(`(!) Warped next biome → ${sim.warpedBiome}`);
      } else if (fx.kind === "queueEncounter") {
        sim.queued.push(`#${fx.encounterId} (${fx.spawnPercent}%)`);
        sim.log.push(`(!) Queued follow-up encounter #${fx.encounterId} (${fx.spawnPercent}%)`);
      } else if (fx.kind === "showMessage") {
        sim.log.push(interp(fx.text));
      } else {
        sim.log.push(`• Effect: ${fx.kind}`);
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
      if (b.twists?.weather) {
        twists.push("Weather");
      }
      if (b.twists?.terrain) {
        twists.push("Terrain");
      }
      sim.log.push(`⚔ Battle Triggered: ${b.kind}${twists.length > 0 ? ` [${twists.join(", ")}]` : ""}`);
      if (b.onWinKO) {
        sim.log.push(
          `  ↳ On Win (KO): ${b.onWinKO.rewards ? "Rewards Shop + " : ""}${(b.onWinKO.effects || []).length} effect(s)`,
        );
      }
      if (b.onWinCatch) {
        sim.log.push("  ↳ On Win (Catch): custom split resolution");
      }
      if (b.twists?.nonLethalSpar) {
        sim.log.push("  ↳ On Loss: Non-lethal recovery (run continues)");
      }
    }
    if (branch.rewards) {
      const tiers = (branch.rewards.guaranteedTiers || []).join(", ");
      const items = (branch.rewards.guaranteedItemKeys || []).join(", ");
      sim.log.push(`(+) Reward Shop opened${tiers ? ` [Tiers: ${tiers}]` : ""}${items ? ` [Items: ${items}]` : ""}`);
    }
    if (!branch.battle && !branch.rewards) {
      sim.log.push("→ Encounter exits cleanly to next wave.");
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
    const primaryOk = evalSimRequirementGroup(opt.primaryRequirements, preset);
    const specialOk = evalSimRequirementGroup(opt.specialRequirements, preset);
    const disabled = (opt.mode === "DISABLED_OR_DEFAULT" || opt.mode === "DISABLED_OR_SPECIAL") && !primaryOk;
    if (disabled) {
      sim.log.push(`✖ Option "${opt.label}" is LOCKED for ${preset.label}.`);
      notifyChange(true);
      return;
    }
    const useSpecial =
      (opt.mode === "DEFAULT_OR_SPECIAL" || opt.mode === "DISABLED_OR_SPECIAL") && opt.specialOutcome && specialOk;
    sim.log.push(
      `▶ Chose: "${window.erEncounterCore.interpolateTokens(opt.label, sim.tokens)}"${useSpecial ? " ★ GOLD SPECIAL" : ""}`,
    );

    if (opt.picker?.kind === "PAY_MONEY") {
      const amt = opt.picker.varRef
        ? Number(String(sim.tokens[opt.picker.varRef] || "0").replace(/[^0-9]/g, ""))
        : opt.picker.amount || 0;
      if (sim.money < amt) {
        sim.log.push(`✖ Cancelled: insufficient money (${sim.money}₽ < ${amt}₽).`);
        notifyChange(true);
        return;
      }
      sim.money -= amt;
      sim.log.push(`(-) Paid ${amt.toLocaleString()}₽ upfront.`);
    } else if (opt.picker?.kind === "PICK_PARTY_MON") {
      sim.tokens.chosenMon = preset.party[0]?.name || "Lead";
      sim.log.push(`(!) Picked party mon: ${sim.tokens.chosenMon}`);
    } else if (opt.picker?.kind === "PICK_HELD_ITEM") {
      if (!preset.party.some(p => p.held)) {
        sim.log.push("✖ Cancelled: no Pokémon holds an eligible item.");
        notifyChange(true);
        return;
      }
      sim.log.push(`(!) Picked held item: ${preset.party.find(p => p.held)?.held}`);
    }

    const out = useSpecial ? opt.specialOutcome : opt.outcome;
    if (out.kind === "DIRECT") {
      simApplyBranch(out.branch, enc);
      sim.stage = "done";
    } else if (out.kind === "WEIGHTED_RNG") {
      sim.stage = "rng";
      sim.pendingRngEntries = out.entries;
    } else if (out.kind === "SUB_CHOICE") {
      sim.stage = "sub";
      sim.pendingSubChoice = out;
      sim.subDepth = 0;
    }
    notifyChange(true);
  }

  // -------------------------------------------------------------------------
  // Rendering Helpers
  // -------------------------------------------------------------------------

  function renderTooltipHtml(rawText, tokens) {
    const text = window.erEncounterCore.interpolateTokens(rawText || "", tokens);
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

  function renderTokenBar(enc, targetField) {
    const vars = (enc.variables || []).map(v => v.name).filter(Boolean);
    const allToks = [...(catalog?.builtinTokens || []).map(t => t.token), ...vars];
    return `
      <div class="es-token-bar">
        <span style="font-size:10px;color:var(--bf-text-3);">Insert token:</span>
        ${allToks.map(t => `<button type="button" class="es-token-chip" data-es-insert-token="{{${esc(t)}}}" data-es-token-target="${esc(targetField)}">{{${esc(t)}}}</button>`).join("")}
      </div>
    `;
  }

  function renderRequirementEditor(group, groupPath, title) {
    const g = group || { op: "AND", items: [] };
    const items = g.items || [];
    const _biomes = catalog?.biomes || [];
    const types = catalog?.types || [];
    const weathers = catalog?.weathers || [];
    const times = catalog?.timesOfDay || [];
    const moveGroups = catalog?.moveGroups || [];
    const builtIns = catalog?.builtInEncounters || [];
    const natures = catalog?.natures || [];
    const statuses = catalog?.statuses || [];

    return `
      <div class="es-section">
        <div class="es-section-head">
          <h4 class="es-section-title">${esc(title)}</h4>
          <div style="display:flex;gap:5px;align-items:center;">
            <select data-es-req-op="${esc(groupPath)}" style="background:var(--bf-s0);border:1px solid var(--bf-line-2);color:var(--bf-text);border-radius:5px;padding:2px 6px;font-size:11px;">
              <option value="AND" ${g.op === "AND" ? "selected" : ""}>Match ALL (AND)</option>
              <option value="OR" ${g.op === "OR" ? "selected" : ""}>Match ANY (OR)</option>
            </select>
            <button type="button" class="es-btn is-sm" data-es-req-add="${esc(groupPath)}" data-es-req-scope="scene">+ Scene</button>
            <button type="button" class="es-btn is-sm" data-es-req-add="${esc(groupPath)}" data-es-req-scope="party">+ Party</button>
          </div>
        </div>
        ${items.length === 0 ? `<div style="font-size:11.5px;color:var(--bf-text-3);">No requirements — always active.</div>` : ""}
        ${items
          .map((item, idx) => {
            const p = `${groupPath}.items.${idx}`;
            if (item.scope === "scene") {
              let detail = "";
              if (item.kind === "money") {
                detail = `
                  <div class="es-grid-2">
                    <div class="es-field"><label>Flat Amount (₽)</label><input type="number" min="0" data-es-path="${p}.amount" value="${esc(item.amount ?? 0)}" /></div>
                    <div class="es-field"><label>Or Variable Ref</label><input type="text" placeholder="e.g. fee" data-es-path="${p}.varRef" value="${esc(item.varRef || "")}" /></div>
                  </div>`;
              } else if (item.kind === "partySize" || item.kind === "waveRange") {
                detail = `
                  <div class="es-grid-2">
                    <div class="es-field"><label>Min</label><input type="number" data-es-path="${p}.min" value="${esc(item.min ?? 1)}" /></div>
                    <div class="es-field"><label>Max</label><input type="number" data-es-path="${p}.max" value="${esc(item.max ?? (item.kind === "partySize" ? 6 : 180))}" /></div>
                  </div>`;
              } else if (item.kind === "weather") {
                const cur = item.weathers?.[0] ?? 1;
                detail = `<div class="es-field"><label>Weather</label><select data-es-num-arr="${p}.weathers">${weathers.map(w => `<option value="${w.id}" ${w.id === cur ? "selected" : ""}>${esc(w.label)}</option>`).join("")}</select></div>`;
              } else if (item.kind === "timeOfDay") {
                const cur = item.times?.[0] ?? 0;
                detail = `<div class="es-field"><label>Time of Day</label><select data-es-num-arr="${p}.times">${times.map(t => `<option value="${t.id}" ${t.id === cur ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select></div>`;
              } else if (item.kind === "previousEncounter") {
                const cur = item.encounterId ?? 0;
                const customOpts = Object.values(current)
                  .map(
                    ce =>
                      `<option value="${ce.id}" ${ce.id === cur ? "selected" : ""}>★ ${esc(ce.title)} (#${ce.id})</option>`,
                  )
                  .join("");
                detail = `<div class="es-field"><label>Previous Encounter Seen</label><select data-es-num="${p}.encounterId">${customOpts}${builtIns.map(b => `<option value="${b.id}" ${b.id === cur ? "selected" : ""}>${b.isEr ? "[ER] " : ""}${esc(b.label)} (#${b.id})</option>`).join("")}</select></div>`;
              } else if (item.kind === "persistentModifier") {
                detail = `<div class="es-field"><label>Modifier / Relic Key (or custom:slug)</label><input type="text" data-es-str-arr="${p}.modifierKeys" value="${esc((item.modifierKeys || []).join(", "))}" placeholder="SHINY_CHARM, custom:my-relic" /></div>`;
              } else if (item.kind === "waveModulus") {
                detail = `
                  <div class="es-grid-2">
                    <div class="es-field"><label>Divisor</label><input type="number" min="2" data-es-path="${p}.divisor" value="${esc(item.divisor ?? 10)}" /></div>
                    <div class="es-field"><label>Remainders (csv)</label><input type="text" data-es-num-csv="${p}.moduli" value="${esc((item.moduli || [5]).join(","))}" /></div>
                  </div>`;
              }
              return `
                <div class="es-row-card">
                  <div class="es-row-head">
                    <select data-es-req-kind="${p}" style="background:var(--bf-s0);border:1px solid var(--bf-line-2);color:var(--bf-text);border-radius:5px;padding:3px 6px;font-size:11px;">
                      ${SCENE_REQ_TYPES.map(([k, lbl]) => `<option value="${k}" ${item.kind === k ? "selected" : ""}>Scene: ${esc(lbl)}</option>`).join("")}
                    </select>
                    <button type="button" class="es-btn is-sm is-danger" data-es-req-del="${esc(groupPath)}" data-es-idx="${idx}">✕</button>
                  </div>
                  ${detail}
                </div>`;
            }

            // Party leaf
            let detail = "";
            if (item.kind === "type") {
              const cur = item.types?.[0] ?? 9;
              detail = `<div class="es-field"><label>Pokémon Type</label><select data-es-num-arr="${p}.types">${types.map(t => `<option value="${t.id}" ${t.id === cur ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select></div>`;
            } else if (item.kind === "moveGroup") {
              detail = `<div class="es-field"><label>Move / Ability Group</label><select data-es-path="${p}.group">${moveGroups.map(mg => `<option value="${mg.key}" ${item.group === mg.key ? "selected" : ""}>${esc(mg.label)} — ${esc(mg.desc)}</option>`).join("")}</select></div>`;
            } else if (item.kind === "species") {
              const cur = item.speciesIds?.[0] ?? 25;
              detail = `<div class="es-field"><label>Species ID</label><input type="number" data-es-num-arr="${p}.speciesIds" value="${esc(cur)}" /></div>`;
            } else if (item.kind === "move" || item.kind === "canLearnMove") {
              const cur = item.moveIds?.[0] ?? 85;
              detail = `<div class="es-field"><label>Move ID</label><input type="number" data-es-num-arr="${p}.moveIds" value="${esc(cur)}" /></div>`;
            } else if (item.kind === "ability") {
              const cur = item.abilityIds?.[0] ?? 22;
              detail = `<div class="es-field"><label>Ability ID (incl. 20000+ Ability Studio)</label><input type="number" data-es-num-arr="${p}.abilityIds" value="${esc(cur)}" /></div>`;
            } else if (item.kind === "nature") {
              const cur = item.natures?.[0] ?? 3;
              detail = `<div class="es-field"><label>Nature</label><select data-es-num-arr="${p}.natures">${natures.map(n => `<option value="${n.id}" ${n.id === cur ? "selected" : ""}>${esc(n.label)}</option>`).join("")}</select></div>`;
            } else if (item.kind === "status") {
              const cur = item.statuses?.[0] ?? 1;
              detail = `<div class="es-field"><label>Status</label><select data-es-num-arr="${p}.statuses">${statuses.map(s => `<option value="${s.id}" ${s.id === cur ? "selected" : ""}>${esc(s.label)}</option>`).join("")}</select></div>`;
            } else if (item.kind === "heldItem") {
              detail = `<div class="es-field"><label>Held Item Key (or custom:slug)</label><input type="text" data-es-str-arr="${p}.itemKeys" value="${esc((item.itemKeys || []).join(", "))}" placeholder="LEFTOVERS, custom:my-item" /></div>`;
            } else if (item.kind === "level" || item.kind === "hpRatio" || item.kind === "friendship") {
              const step = item.kind === "hpRatio" ? "0.05" : "1";
              detail = `
                <div class="es-grid-2">
                  <div class="es-field"><label>Min</label><input type="number" step="${step}" data-es-path="${p}.min" value="${esc(item.min ?? 0)}" /></div>
                  <div class="es-field"><label>Max</label><input type="number" step="${step}" data-es-path="${p}.max" value="${esc(item.max ?? 1)}" /></div>
                </div>`;
            }
            return `
              <div class="es-row-card">
                <div class="es-row-head">
                  <select data-es-req-kind="${p}" style="background:var(--bf-s0);border:1px solid var(--bf-line-2);color:var(--bf-text);border-radius:5px;padding:3px 6px;font-size:11px;">
                    ${PARTY_REQ_TYPES.map(([k, lbl]) => `<option value="${k}" ${item.kind === k ? "selected" : ""}>Party: ${esc(lbl)}</option>`).join("")}
                  </select>
                  <button type="button" class="es-btn is-sm is-danger" data-es-req-del="${esc(groupPath)}" data-es-idx="${idx}">✕</button>
                </div>
                ${detail}
              </div>`;
          })
          .join("")}
      </div>`;
  }

  function renderEffectsEditor(effects, basePath, _enc) {
    const list = effects || [];
    const biomes = catalog?.biomes || [];
    const natures = catalog?.natures || [];
    const statuses = catalog?.statuses || [];
    const builtIns = catalog?.builtInEncounters || [];
    const _mergedAbilities = allMergedAbilities();
    const _mergedItems = allMergedItems();

    return `
      <div class="es-section">
        <div class="es-section-head">
          <h4 class="es-section-title">Effects Pipeline (${list.length})</h4>
          <button type="button" class="es-btn is-sm is-emerald" data-es-fx-add="${esc(basePath)}">+ Add Effect</button>
        </div>
        ${list.length === 0 ? `<div style="font-size:11.5px;color:var(--bf-text-3);">No direct mutations on this branch.</div>` : ""}
        ${list
          .map((fx, idx) => {
            const p = `${basePath}.${idx}`;
            const targetSelect = `
              <div class="es-field"><label>Target</label>
                <select data-es-path="${p}.target">
                  ${["PICKED", "LEAD", "RANDOM", "HIGHEST_LEVEL", "LOWEST_LEVEL", "ALL_PARTY", "VAR"]
                    .map(t => `<option value="${t}" ${(fx.target || "LEAD") === t ? "selected" : ""}>${t}</option>`)
                    .join("")}
                </select>
              </div>`;
            let body = "";
            if (fx.kind === "giveMoney" || fx.kind === "takeMoney") {
              body = `<div class="es-grid-2">
                <div class="es-field"><label>Flat ₽</label><input type="number" min="0" data-es-path="${p}.amount" value="${esc(fx.amount ?? 500)}" /></div>
                <div class="es-field"><label>Or Var Ref</label><input type="text" placeholder="e.g. fee" data-es-path="${p}.varRef" value="${esc(fx.varRef || "")}" /></div>
              </div>`;
            } else if (fx.kind === "healParty" || fx.kind === "damageParty") {
              body = `<div class="es-grid-2">
                <div class="es-field"><label>% Max HP</label><input type="number" min="1" max="100" data-es-path="${p}.percent" value="${esc(fx.percent ?? 50)}" /></div>
                ${
                  fx.kind === "healParty"
                    ? `<label style="display:flex;align-items:center;gap:6px;font-size:11.5px;margin-top:16px;"><input type="checkbox" data-es-bool="${p}.cureStatus" ${fx.cureStatus ? "checked" : ""} /> Cure Status</label>`
                    : `<label style="display:flex;align-items:center;gap:6px;font-size:11.5px;margin-top:16px;"><input type="checkbox" data-es-bool="${p}.canFaint" ${fx.canFaint ? "checked" : ""} /> Can Faint</label>`
                }
              </div>`;
            } else if (fx.kind === "healTarget" || fx.kind === "damageTarget") {
              body = `<div class="es-grid-2">${targetSelect}<div class="es-field"><label>% Max HP</label><input type="number" min="1" max="100" data-es-path="${p}.percent" value="${esc(fx.percent ?? 50)}" /></div></div>`;
            } else if (fx.kind === "grantAbility") {
              body = `<div class="es-grid-3">${targetSelect}
                <div class="es-field"><label>Slot</label>
                  <select data-es-path="${p}.slot">
                    ${["PRIMARY", "INNATE_1", "INNATE_2", "INNATE_3", "UNLOCK_ALL_INNATES"].map(s => `<option value="${s}" ${fx.slot === s ? "selected" : ""}>${s}</option>`).join("")}
                  </select>
                </div>
                <div class="es-field"><label>Ability ID (★ Custom)</label>
                  <input type="number" list="es-abilities-dl" data-es-path="${p}.abilityId" value="${esc(fx.abilityId ?? 90)}" />
                </div>
              </div>`;
            } else if (
              fx.kind === "giveHeldItem"
              || fx.kind === "transmuteHeldItem"
              || fx.kind === "givePersistentModifier"
            ) {
              const keyField =
                fx.kind === "transmuteHeldItem"
                  ? "newItemKey"
                  : fx.kind === "givePersistentModifier"
                    ? "modifierKey"
                    : "itemKey";
              body = `<div class="es-grid-2">
                ${fx.kind === "givePersistentModifier" ? "" : targetSelect}
                <div class="es-field"><label>Item / Relic Key (★ Item Studio)</label>
                  <input type="text" list="es-items-dl" data-es-path="${p}.${keyField}" value="${esc(fx[keyField] || "")}" placeholder="LEFTOVERS or custom:slug" />
                </div>
                <div class="es-field"><label>Or Item Var Ref</label><input type="text" data-es-path="${p}.itemVarRef" value="${esc(fx.itemVarRef || "")}" placeholder="offerItem" /></div>
              </div>`;
            } else if (fx.kind === "addPokemonToParty") {
              body = `<div class="es-grid-3">
                <div class="es-field"><label>Species ID</label><input type="number" list="es-species-dl" data-es-path="${p}.speciesId" value="${esc(fx.speciesId ?? 25)}" /></div>
                <div class="es-field"><label>Or Var Ref</label><input type="text" data-es-path="${p}.varRef" value="${esc(fx.varRef || "")}" /></div>
                <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;margin-top:16px;"><input type="checkbox" data-es-bool="${p}.shiny" ${fx.shiny ? "checked" : ""} /> Shiny ★</label>
              </div>`;
            } else if (fx.kind === "teachMove") {
              body = `<div class="es-grid-3">${targetSelect}
                <div class="es-field"><label>Move ID</label><input type="number" list="es-moves-dl" data-es-path="${p}.moveId" value="${esc(fx.moveId ?? 85)}" /></div>
                <div class="es-field"><label>Or Move Var</label><input type="text" data-es-path="${p}.moveVarRef" value="${esc(fx.moveVarRef || "")}" /></div>
              </div>`;
            } else if (fx.kind === "warpNextBiome") {
              body = `<div class="es-field"><label>Target Biome</label>
                <select data-es-num="${p}.biomeId">${biomes.map(b => `<option value="${b.id}" ${b.id === (fx.biomeId ?? 31) ? "selected" : ""}>${esc(b.label)}</option>`).join("")}</select>
              </div>`;
            } else if (fx.kind === "queueEncounter") {
              const customOpts = Object.values(current)
                .map(
                  ce =>
                    `<option value="${ce.id}" ${ce.id === fx.encounterId ? "selected" : ""}>★ ${esc(ce.title)} (#${ce.id})</option>`,
                )
                .join("");
              body = `<div class="es-grid-2">
                <div class="es-field"><label>Follow-Up Encounter</label><select data-es-num="${p}.encounterId">${customOpts}${builtIns.map(b => `<option value="${b.id}" ${b.id === fx.encounterId ? "selected" : ""}>${esc(b.label)} (#${b.id})</option>`).join("")}</select></div>
                <div class="es-field"><label>Spawn % (1..100)</label><input type="number" min="1" max="100" data-es-path="${p}.spawnPercent" value="${esc(fx.spawnPercent ?? 60)}" /></div>
              </div>`;
            } else if (fx.kind === "showMessage") {
              body = `<div class="es-grid-2">
                <div class="es-field"><label>Speaker (opt)</label><input type="text" data-es-path="${p}.speaker" value="${esc(fx.speaker || "")}" /></div>
                <div class="es-field"><label>Message Text</label><input type="text" data-es-path="${p}.text" value="${esc(fx.text || "")}" /></div>
              </div>`;
            } else if (fx.kind === "inflictStatus") {
              body = `<div class="es-grid-2">${targetSelect}<div class="es-field"><label>Status</label><select data-es-num="${p}.status">${statuses.map(s => `<option value="${s.id}" ${s.id === fx.status ? "selected" : ""}>${esc(s.label)}</option>`).join("")}</select></div></div>`;
            } else if (fx.kind === "changeNature") {
              body = `<div class="es-grid-2">${targetSelect}<div class="es-field"><label>Nature</label><select data-es-num="${p}.nature">${natures.map(n => `<option value="${n.id}" ${n.id === fx.nature ? "selected" : ""}>${esc(n.label)}</option>`).join("")}</select></div></div>`;
            } else if (
              fx.kind === "grantLevels"
              || fx.kind === "boostIVs"
              || fx.kind === "changeFriendship"
              || fx.kind === "grantExp"
            ) {
              const numKey =
                fx.kind === "grantLevels"
                  ? "levels"
                  : fx.kind === "boostIVs"
                    ? "amount"
                    : fx.kind === "grantExp"
                      ? "baseExp"
                      : "delta";
              body = `<div class="es-grid-2">${targetSelect}<div class="es-field"><label>${numKey}</label><input type="number" data-es-path="${p}.${numKey}" value="${esc(fx[numKey] ?? 5)}" /></div></div>`;
            } else if (fx.kind === "cureStatus" || fx.kind === "removeHeldItem") {
              body = targetSelect;
            }

            return `
              <div class="es-row-card">
                <div class="es-row-head">
                  <select data-es-fx-kind="${p}" style="background:var(--bf-s0);border:1px solid var(--bf-line-2);color:var(--bf-text);border-radius:5px;padding:3px 6px;font-size:11px;max-width:82%;">
                    ${EFFECT_TYPES.map(([k, lbl]) => `<option value="${k}" ${fx.kind === k ? "selected" : ""}>${esc(lbl)}</option>`).join("")}
                  </select>
                  <button type="button" class="es-btn is-sm is-danger" data-es-fx-del="${esc(basePath)}" data-es-idx="${idx}">✕</button>
                </div>
                ${body}
              </div>`;
          })
          .join("")}
      </div>`;
  }

  function renderTabSpawn(enc) {
    const biomes = catalog?.biomes || [];
    const tiers = catalog?.tiers || [];
    const biomeModes = catalog?.biomeModes || [];
    const disallowedModes = catalog?.disallowedModes || [];
    const _disallowedChallenges = catalog?.disallowedChallenges || [];
    const descLen = (enc.description || "").length;

    return `
      <div class="es-section">
        <div class="es-section-head"><h4 class="es-section-title">Identity & Narrative</h4></div>
        <div class="es-grid-2">
          <div class="es-field"><label>Title</label><input type="text" data-es-path="title" value="${esc(enc.title)}" /></div>
          <div class="es-field"><label>Slug (kebab-case)</label><input type="text" data-es-slug="1" value="${esc(enc.slug)}" /></div>
        </div>
        <div class="es-field">
          <label>Description <span class="es-meter ${descLen > 140 ? "is-over" : ""}">${descLen}/140</span></label>
          <textarea data-es-path="description">${esc(enc.description)}</textarea>
          ${renderTokenBar(enc, "description")}
        </div>
        <div class="es-field">
          <label>Choice Query Prompt</label>
          <input type="text" data-es-path="query" value="${esc(enc.query)}" />
        </div>
      </div>

      <div class="es-section">
        <div class="es-section-head"><h4 class="es-section-title">Spawn Pool & Pacing</h4></div>
        <div class="es-grid-3">
          <div class="es-field"><label>Reserved ID</label><input type="number" min="40000" max="49999" data-es-path="id" value="${esc(enc.id)}" /></div>
          <div class="es-field"><label>Tier</label>
            <select data-es-path="tier">
              ${tiers.map(t => `<option value="${t.key}" ${enc.tier === t.key ? "selected" : ""}>${esc(t.label)}</option>`).join("")}
            </select>
          </div>
          <div class="es-field"><label>Weight Mult</label><input type="number" step="0.25" min="0.25" max="3" data-es-path="weightMultiplier" value="${esc(enc.weightMultiplier ?? 1)}" /></div>
        </div>
        <div class="es-grid-3">
          <div class="es-field"><label>Min Wave</label><input type="number" min="1" max="200" data-es-path="waveRange.min" value="${esc(enc.waveRange?.min ?? 15)}" /></div>
          <div class="es-field"><label>Max Wave</label><input type="number" min="1" max="200" data-es-path="waveRange.max" value="${esc(enc.waveRange?.max ?? 165)}" /></div>
          <div class="es-field"><label>Max / Run</label><input type="number" min="1" max="99" data-es-path="maxPerRun" value="${esc(enc.maxPerRun ?? 1)}" /></div>
        </div>
        <div class="es-field"><label>Biome Eligibility</label>
          <select data-es-path="biomeMode">
            ${biomeModes.map(m => `<option value="${m.key}" ${enc.biomeMode === m.key ? "selected" : ""}>${esc(m.label)}</option>`).join("")}
          </select>
        </div>
        ${
          enc.biomeMode === "CUSTOM"
            ? `
          <div class="es-chip-grid">
            ${biomes.map(b => `<button type="button" class="es-chip ${(enc.biomes || []).includes(b.id) ? "is-on" : ""}" data-es-toggle-biome="${b.id}">${esc(b.label)}</button>`).join("")}
          </div>`
            : ""
        }
        <div class="es-field"><label>Disallowed Game Modes</label>
          <div class="es-chip-grid">
            ${disallowedModes.map(m => `<button type="button" class="es-chip ${(enc.disallowedModes || []).includes(m) ? "is-on" : ""}" data-es-toggle-arr="disallowedModes" data-es-val="${m}">${m}</button>`).join("")}
          </div>
        </div>
      </div>

      ${renderRequirementEditor(enc.sceneRequirements, "sceneRequirements", "Scene Spawn Requirements")}
      ${renderRequirementEditor(enc.partyRequirements, "partyRequirements", "Party Spawn Requirements")}
    `;
  }

  function renderTabStage(enc) {
    const biomes = catalog?.biomes || [];
    const actors = enc.stage?.actors || [];
    const vars = enc.variables || [];
    const customTrainers = getCustomTrainersFn() || [];

    return `
      <div class="es-section">
        <div class="es-section-head"><h4 class="es-section-title">Stage Backdrop & Audio</h4></div>
        <div class="es-grid-2">
          <div class="es-field"><label>Preview Biome</label>
            <select data-es-num="stage.previewBiome">
              ${biomes.map(b => `<option value="${b.id}" ${b.id === (enc.stage?.previewBiome ?? 5) ? "selected" : ""}>${esc(b.label)}</option>`).join("")}
            </select>
          </div>
          <div class="es-field"><label>Intro Theatrical Cue</label>
            <select data-es-path="stage.introCue">
              <option value="NONE" ${(enc.stage?.introCue || "NONE") === "NONE" ? "selected" : ""}>None</option>
              <option value="EXCLAMATION" ${enc.stage?.introCue === "EXCLAMATION" ? "selected" : ""}>! Exclamation Pop</option>
              <option value="CRY_FIRST_MON" ${enc.stage?.introCue === "CRY_FIRST_MON" ? "selected" : ""}>First Pokémon Cry</option>
            </select>
          </div>
        </div>
        <div class="es-grid-2">
          <div class="es-field"><label>BGM Override</label>
            <select data-es-path="stage.bgm">
              <option value="">Default Biome / ME Theme</option>
              ${bgmList.map(b => `<option value="${esc(b.key)}" ${enc.stage?.bgm === b.key ? "selected" : ""}>${esc(b.key)}</option>`).join("")}
            </select>
          </div>
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;margin-top:16px;">
            <input type="checkbox" data-es-bool="stage.autoHideIntroVisuals" ${enc.stage?.autoHideIntroVisuals === false ? "" : "checked"} /> Auto-hide visuals on option
          </label>
        </div>
      </div>

      <div class="es-section">
        <div class="es-section-head">
          <h4 class="es-section-title">Stage Actors (${actors.length}/4)</h4>
          ${actors.length < 4 ? `<button type="button" class="es-btn is-sm is-emerald" data-es-actor-add="1">+ Add Actor</button>` : ""}
        </div>
        ${actors
          .map((a, idx) => {
            const p = `stage.actors.${idx}`;
            let spec = "";
            if (a.kind === "species") {
              spec = `<div class="es-grid-3">
              <div class="es-field"><label>Species ID</label><input type="number" list="es-species-dl" data-es-path="${p}.speciesId" value="${esc(a.speciesId ?? 25)}" /></div>
              <div class="es-field"><label>Or Var Ref</label><input type="text" data-es-path="${p}.varRef" value="${esc(a.varRef || "")}" /></div>
              <label style="display:flex;align-items:center;gap:5px;font-size:11px;margin-top:16px;"><input type="checkbox" data-es-bool="${p}.isShiny" ${a.isShiny ? "checked" : ""} /> Shiny</label>
            </div>`;
            } else if (a.kind === "trainer") {
              spec = `<div class="es-grid-2">
              <div class="es-field"><label>Trainer Class</label>
                <select data-es-num="${p}.trainerType">
                  ${trainerClasses.map((tc, ti) => `<option value="${ti}" ${ti === (a.trainerType ?? 0) ? "selected" : ""}>${esc(tc.name)}</option>`).join("")}
                </select>
              </div>
              <label style="display:flex;align-items:center;gap:5px;font-size:11px;margin-top:16px;"><input type="checkbox" data-es-bool="${p}.female" ${a.female ? "checked" : ""} /> Female Variant</label>
            </div>`;
            } else if (a.kind === "customTrainer") {
              spec = `<div class="es-field"><label>Custom Trainer (from Trainers Workbench)</label>
              <select data-es-path="${p}.customTrainerKey">
                <option value="">-- Select Custom Trainer --</option>
                ${customTrainers.map(ct => `<option value="${esc(ct.key)}" ${a.customTrainerKey === ct.key ? "selected" : ""}>★ ${esc(ct.name || ct.key)}</option>`).join("")}
              </select>
            </div>`;
            } else if (a.kind === "item") {
              spec = `<div class="es-grid-2">
              <div class="es-field"><label>Item Key (★ Item Studio)</label><input type="text" list="es-items-dl" data-es-path="${p}.itemKey" value="${esc(a.itemKey || "")}" /></div>
              <div class="es-field"><label>Or Var Ref</label><input type="text" data-es-path="${p}.varRef" value="${esc(a.varRef || "")}" /></div>
            </div>`;
            } else if (a.kind === "customSprite") {
              spec = `<div class="es-grid-2">
              <div class="es-field"><label>Upload PNG/WebP → er-assets</label><input type="file" accept="image/png,image/webp" data-es-sprite-upload="${idx}" /></div>
              <div class="es-field"><label>Sprite Key</label><input type="text" data-es-path="${p}.spriteKey" value="${esc(a.spriteKey || "")}" placeholder="auto-set on upload" /></div>
            </div>`;
            }
            return `
            <div class="es-row-card">
              <div class="es-row-head">
                <select data-es-actor-kind="${idx}" style="background:var(--bf-s0);border:1px solid var(--bf-line-2);color:var(--bf-text);border-radius:5px;padding:3px 6px;font-size:11px;">
                  <option value="species" ${a.kind === "species" ? "selected" : ""}>Pokémon</option>
                  <option value="trainer" ${a.kind === "trainer" ? "selected" : ""}>Built-in Trainer</option>
                  <option value="customTrainer" ${a.kind === "customTrainer" ? "selected" : ""}>★ Custom Trainer</option>
                  <option value="item" ${a.kind === "item" ? "selected" : ""}>Item / Relic Icon</option>
                  <option value="customSprite" ${a.kind === "customSprite" ? "selected" : ""}>Custom PNG Sprite</option>
                </select>
                ${actors.length > 1 ? `<button type="button" class="es-btn is-sm is-danger" data-es-actor-del="${idx}">✕</button>` : ""}
              </div>
              ${spec}
              <div class="es-grid-3">
                <div class="es-field"><label>X Offset</label><input type="number" data-es-path="${p}.x" value="${esc(a.x ?? 0)}" /></div>
                <div class="es-field"><label>Y Offset</label><input type="number" data-es-path="${p}.y" value="${esc(a.y ?? 0)}" /></div>
                <div class="es-field"><label>Scale</label><input type="number" step="0.1" min="0.4" max="2.5" data-es-path="${p}.scale" value="${esc(a.scale ?? 1)}" /></div>
              </div>
            </div>`;
          })
          .join("")}
      </div>

      <div class="es-section">
        <div class="es-section-head">
          <h4 class="es-section-title">onInit Rolled Variables (${vars.length})</h4>
          <button type="button" class="es-btn is-sm is-emerald" data-es-var-add="1">+ Add Variable</button>
        </div>
        ${vars.length === 0 ? `<div style="font-size:11.5px;color:var(--bf-text-3);">Roll dynamic wave-scaled fees, species, items, or moves once when the encounter spawns.</div>` : ""}
        ${vars
          .map((v, idx) => {
            const p = `variables.${idx}`;
            let cfg = "";
            if (v.kind === "waveMoney") {
              cfg = `<div class="es-grid-2">
              <div class="es-field"><label>Wave Mult</label><input type="number" step="0.1" data-es-path="${p}.multiplier" value="${esc(v.multiplier ?? 1)}" /></div>
              <div class="es-field"><label>Min ₽</label><input type="number" data-es-path="${p}.minAmount" value="${esc(v.minAmount ?? 300)}" /></div>
            </div>`;
            } else if (v.kind === "rolledPokemon") {
              cfg = `<div class="es-grid-3">
              <div class="es-field"><label>Source</label><select data-es-path="${p}.source">${["STARTER_COST", "BIOME", "POOL", "TYPE"].map(s => `<option value="${s}" ${v.source === s ? "selected" : ""}>${s}</option>`).join("")}</select></div>
              <div class="es-field"><label>Min Cost</label><input type="number" min="1" max="10" data-es-path="${p}.minCost" value="${esc(v.minCost ?? 2)}" /></div>
              <div class="es-field"><label>Max Cost</label><input type="number" min="1" max="10" data-es-path="${p}.maxCost" value="${esc(v.maxCost ?? 6)}" /></div>
            </div>`;
            } else if (v.kind === "rolledItem") {
              cfg = `<div class="es-field"><label>Item Pool (csv keys or custom:slug)</label><input type="text" data-es-str-arr="${p}.itemPool" value="${esc((v.itemPool || []).join(", "))}" /></div>`;
            } else if (v.kind === "partyMember") {
              cfg = `<div class="es-field"><label>Selector</label><select data-es-path="${p}.selector">${["RANDOM", "LEAD", "HIGHEST_LEVEL", "LOWEST_LEVEL", "HIGHEST_BST"].map(s => `<option value="${s}" ${v.selector === s ? "selected" : ""}>${s}</option>`).join("")}</select></div>`;
            }
            return `
            <div class="es-row-card">
              <div class="es-row-head">
                <input type="text" data-es-path="${p}.name" value="${esc(v.name || "")}" placeholder="varName" style="width:110px;background:var(--bf-s0);border:1px solid var(--bf-line-2);color:#7dd3fc;border-radius:5px;padding:3px 6px;font-family:monospace;font-size:11px;" />
                <select data-es-var-kind="${idx}" style="background:var(--bf-s0);border:1px solid var(--bf-line-2);color:var(--bf-text);border-radius:5px;padding:3px 6px;font-size:11px;">
                  <option value="waveMoney" ${v.kind === "waveMoney" ? "selected" : ""}>Wave-Scaled ₽</option>
                  <option value="rolledPokemon" ${v.kind === "rolledPokemon" ? "selected" : ""}>Rolled Pokémon</option>
                  <option value="rolledItem" ${v.kind === "rolledItem" ? "selected" : ""}>Rolled Item/Relic</option>
                  <option value="rolledMove" ${v.kind === "rolledMove" ? "selected" : ""}>Rolled Move</option>
                  <option value="partyMember" ${v.kind === "partyMember" ? "selected" : ""}>Party Member</option>
                </select>
                <button type="button" class="es-btn is-sm is-danger" data-es-var-del="${idx}">✕</button>
              </div>
              ${cfg}
            </div>`;
          })
          .join("")}
      </div>

      <div class="es-section">
        <div class="es-section-head">
          <h4 class="es-section-title">Intro Dialogue Beats</h4>
          <button type="button" class="es-btn is-sm" data-es-dialogue-add="introDialogue">+ Beat</button>
        </div>
        ${(enc.introDialogue || [])
          .map(
            (b, i) => `
          <div class="es-row-card">
            <div class="es-grid-2">
              <div class="es-field"><label>Speaker (optional)</label><input type="text" data-es-path="introDialogue.${i}.speaker" value="${esc(b.speaker || "")}" /></div>
              <div style="display:flex;justify-content:flex-end;align-items:flex-end;"><button type="button" class="es-btn is-sm is-danger" data-es-dialogue-del="introDialogue" data-es-idx="${i}">✕</button></div>
            </div>
            <div class="es-field"><label>Text</label><input type="text" data-es-path="introDialogue.${i}.text" value="${esc(b.text || "")}" /></div>
          </div>`,
          )
          .join("")}
      </div>
    `;
  }

  function renderTabChoices(enc) {
    const opts = enc.options || [];
    const opt = getActiveOption(enc);
    if (!opt) {
      return "";
    }
    const oi = activeOptionIdx;
    const op = `options.${oi}`;
    const labelLen = (opt.label || "").length;
    const isSpecialMode = opt.mode === "DEFAULT_OR_SPECIAL" || opt.mode === "DISABLED_OR_SPECIAL";

    const branchObj = getTargetBranch(opt);
    let branchPath = `${op}.outcome.branch`;
    if (activeBranchCtx === "special" && opt.specialOutcome?.kind === "DIRECT") {
      branchPath = `${op}.specialOutcome.branch`;
    } else if (opt.outcome?.kind === "WEIGHTED_RNG") {
      const idx = activeBranchCtx.startsWith("rng:") ? Number(activeBranchCtx.slice(4)) : 0;
      branchPath = `${op}.outcome.entries.${idx}.branch`;
    } else if (opt.outcome?.kind === "SUB_CHOICE") {
      const idx = activeBranchCtx.startsWith("sub:") ? Number(activeBranchCtx.slice(4)) : 0;
      branchPath = `${op}.outcome.choices.${idx}.resolution`;
    }

    return `
      <div class="es-section">
        <div class="es-section-head">
          <h4 class="es-section-title">Options Storyboard (${opts.length}/4)</h4>
          <div style="display:flex;gap:5px;">
            ${opts.length < 4 ? `<button type="button" class="es-btn is-sm is-emerald" data-es-opt-add="1">+ Option</button>` : ""}
            ${opts.length > 2 ? `<button type="button" class="es-btn is-sm is-danger" data-es-opt-del="${oi}">Delete Option</button>` : ""}
          </div>
        </div>
        <div class="es-opt-tabs">
          ${opts.map((o, i) => `<button type="button" class="es-opt-tab ${i === oi ? "is-active" : ""}" data-es-opt-select="${i}">${i + 1}. ${esc(o.label || "Option")}</button>`).join("")}
        </div>
      </div>

      <div class="es-section">
        <div class="es-grid-2">
          <div class="es-field">
            <label>Button Label <span class="es-meter ${labelLen > 32 ? "is-over" : ""}">${labelLen}/32</span></label>
            <input type="text" data-es-path="${op}.label" value="${esc(opt.label)}" />
          </div>
          <div class="es-field"><label>Option Mode</label>
            <select data-es-opt-mode="${oi}">
              <option value="DEFAULT" ${opt.mode === "DEFAULT" ? "selected" : ""}>Default (Always Available)</option>
              <option value="DISABLED_OR_DEFAULT" ${opt.mode === "DISABLED_OR_DEFAULT" ? "selected" : ""}>Disabled until Req Met</option>
              <option value="DEFAULT_OR_SPECIAL" ${opt.mode === "DEFAULT_OR_SPECIAL" ? "selected" : ""}>Default → ★ Gold Special</option>
              <option value="DISABLED_OR_SPECIAL" ${opt.mode === "DISABLED_OR_SPECIAL" ? "selected" : ""}>Locked → ★ Secret Gold</option>
            </select>
          </div>
        </div>
        ${renderTokenBar(enc, `${op}.label`)}
        <div class="es-grid-2">
          <div class="es-field"><label>Tooltip Mode</label>
            <select data-es-path="${op}.tooltipMode">
              <option value="AUTO" ${opt.tooltipMode === "AUTO" ? "selected" : ""}>Auto-Derived (+)/(-)/(!)</option>
              <option value="MYSTERIOUS" ${opt.tooltipMode === "MYSTERIOUS" ? "selected" : ""}>Mysterious (???)</option>
              <option value="MANUAL" ${opt.tooltipMode === "MANUAL" ? "selected" : ""}>Manual Override</option>
            </select>
          </div>
          <div class="es-field"><label>Pre-Option Picker (Cancellable)</label>
            <select data-es-picker-kind="${oi}">
              <option value="NONE" ${(opt.picker?.kind || "NONE") === "NONE" ? "selected" : ""}>None</option>
              <option value="PAY_MONEY" ${opt.picker?.kind === "PAY_MONEY" ? "selected" : ""}>Pay Money (₽ or Var)</option>
              <option value="PICK_PARTY_MON" ${opt.picker?.kind === "PICK_PARTY_MON" ? "selected" : ""}>Pick Party Pokémon</option>
              <option value="PICK_HELD_ITEM" ${opt.picker?.kind === "PICK_HELD_ITEM" ? "selected" : ""}>Pick Held Item</option>
              <option value="PICK_MOVE" ${opt.picker?.kind === "PICK_MOVE" ? "selected" : ""}>Pick Move</option>
            </select>
          </div>
        </div>
        ${
          opt.picker?.kind === "PAY_MONEY"
            ? `
          <div class="es-grid-2">
            <div class="es-field"><label>Cost ₽</label><input type="number" min="0" data-es-path="${op}.picker.amount" value="${esc(opt.picker.amount ?? 0)}" /></div>
            <div class="es-field"><label>Or Var Ref</label><input type="text" data-es-path="${op}.picker.varRef" value="${esc(opt.picker.varRef || "")}" placeholder="fee" /></div>
          </div>`
            : ""
        }
        ${opt.tooltipMode === "MANUAL" ? `<div class="es-field"><label>Manual Tooltip</label><textarea data-es-path="${op}.manualTooltip">${esc(opt.manualTooltip || "")}</textarea></div>` : ""}
      </div>

      ${opt.mode === "DEFAULT" ? "" : renderRequirementEditor(opt.primaryRequirements, `${op}.primaryRequirements`, "Primary Option Requirements")}
      ${isSpecialMode ? renderRequirementEditor(opt.specialRequirements, `${op}.specialRequirements`, "★ Gold Special Requirements") : ""}

      <div class="es-section">
        <div class="es-section-head">
          <h4 class="es-section-title">Outcome Structure</h4>
          <select data-es-outcome-kind="${oi}" style="background:var(--bf-s0);border:1px solid var(--bf-line-2);color:var(--bf-text);border-radius:5px;padding:3px 7px;font-size:11px;">
            <option value="DIRECT" ${opt.outcome?.kind === "DIRECT" ? "selected" : ""}>Direct Outcome</option>
            <option value="WEIGHTED_RNG" ${opt.outcome?.kind === "WEIGHTED_RNG" ? "selected" : ""}>Weighted RNG Table (%)</option>
            <option value="SUB_CHOICE" ${opt.outcome?.kind === "SUB_CHOICE" ? "selected" : ""}>Push-Your-Luck / Sub-Choice</option>
          </select>
        </div>

        ${
          isSpecialMode
            ? `
          <div class="es-opt-tabs">
            <button type="button" class="es-opt-tab ${activeBranchCtx === "special" ? "" : "is-active"}" data-es-branch-ctx="base">Base Outcome</button>
            <button type="button" class="es-opt-tab ${activeBranchCtx === "special" ? "is-active" : ""}" data-es-branch-ctx="special">★ Gold Special Outcome</button>
          </div>`
            : ""
        }

        ${
          opt.outcome?.kind === "WEIGHTED_RNG" && activeBranchCtx !== "special"
            ? `
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:11px;color:var(--bf-text-2);">Weight Total: <strong>${(opt.outcome.entries || []).reduce((s, e) => s + (Number(e.weight) || 0), 0)}%</strong> (must be 100%)</span>
            <button type="button" class="es-btn is-sm" data-es-rng-add="${oi}">+ RNG Entry</button>
          </div>
          <div class="es-opt-tabs">
            ${(opt.outcome.entries || []).map((e, ri) => `<button type="button" class="es-opt-tab ${activeBranchCtx === `rng:${ri}` || (activeBranchCtx === "base" && ri === 0) ? "is-active" : ""}" data-es-branch-ctx="rng:${ri}">${e.weight}% ${esc(e.label)}</button>`).join("")}
          </div>
          ${(() => {
            const ri = activeBranchCtx.startsWith("rng:") ? Number(activeBranchCtx.slice(4)) : 0;
            const entry = opt.outcome.entries?.[ri];
            if (!entry) {
              return "";
            }
            return `<div class="es-grid-2">
              <div class="es-field"><label>Entry Label</label><input type="text" data-es-path="${op}.outcome.entries.${ri}.label" value="${esc(entry.label)}" /></div>
              <div class="es-field"><label>Weight (%)</label><input type="number" min="1" max="100" data-es-path="${op}.outcome.entries.${ri}.weight" value="${esc(entry.weight)}" /></div>
            </div>`;
          })()}`
            : ""
        }

        ${
          opt.outcome?.kind === "SUB_CHOICE" && activeBranchCtx !== "special"
            ? `
          <div class="es-grid-2">
            <div class="es-field"><label>Sub-Menu Prompt</label><input type="text" data-es-path="${op}.outcome.prompt" value="${esc(opt.outcome.prompt || "")}" /></div>
            <div class="es-field"><label>Max Loop Depth (1–5)</label><input type="number" min="1" max="5" data-es-path="${op}.outcome.maxDepth" value="${esc(opt.outcome.maxDepth ?? 3)}" /></div>
          </div>
          <div class="es-opt-tabs">
            ${(opt.outcome.choices || []).map((c, ci) => `<button type="button" class="es-opt-tab ${activeBranchCtx === `sub:${ci}` || (activeBranchCtx === "base" && ci === 0) ? "is-active" : ""}" data-es-branch-ctx="sub:${ci}">${esc(c.label)}${c.continueLoop ? " ↻" : ""}</button>`).join("")}
            ${(opt.outcome.choices || []).length < 4 ? `<button type="button" class="es-btn is-sm" data-es-sub-add="${oi}">+</button>` : ""}
          </div>
          ${(() => {
            const ci = activeBranchCtx.startsWith("sub:") ? Number(activeBranchCtx.slice(4)) : 0;
            const ch = opt.outcome.choices?.[ci];
            if (!ch) {
              return "";
            }
            return `<div class="es-grid-2">
              <div class="es-field"><label>Sub-Choice Label</label><input type="text" data-es-path="${op}.outcome.choices.${ci}.label" value="${esc(ch.label)}" /></div>
              <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;margin-top:16px;"><input type="checkbox" data-es-bool="${op}.outcome.choices.${ci}.continueLoop" ${ch.continueLoop ? "checked" : ""} /> Loop back (Push-Your-Luck ↻)</label>
            </div>`;
          })()}`
            : ""
        }
      </div>

      ${
        branchObj
          ? `
        <div class="es-section">
          <div class="es-section-head">
            <h4 class="es-section-title">Branch Dialogue</h4>
            <button type="button" class="es-btn is-sm" data-es-dialogue-add="${esc(branchPath)}.dialogue">+ Beat</button>
          </div>
          ${(branchObj.dialogue || [])
            .map(
              (d, di) => `
            <div class="es-row-card">
              <div class="es-grid-2">
                <div class="es-field"><label>Speaker</label><input type="text" data-es-path="${branchPath}.dialogue.${di}.speaker" value="${esc(d.speaker || "")}" /></div>
                <div style="display:flex;justify-content:flex-end;align-items:flex-end;"><button type="button" class="es-btn is-sm is-danger" data-es-dialogue-del="${esc(branchPath)}.dialogue" data-es-idx="${di}">✕</button></div>
              </div>
              <div class="es-field"><label>Text</label><input type="text" data-es-path="${branchPath}.dialogue.${di}.text" value="${esc(d.text || "")}" /></div>
            </div>`,
            )
            .join("")}
        </div>
        ${renderEffectsEditor(branchObj.effects, `${branchPath}.effects`, enc)}
      `
          : ""
      }
    `;
  }

  function renderTabBattle(enc) {
    const opt = getActiveOption(enc);
    if (!opt) {
      return "";
    }
    const oi = activeOptionIdx;
    const op = `options.${oi}`;
    const branch = getTargetBranch(opt);
    if (!branch) {
      return "";
    }

    let branchPath = `${op}.outcome.branch`;
    if (activeBranchCtx === "special" && opt.specialOutcome?.kind === "DIRECT") {
      branchPath = `${op}.specialOutcome.branch`;
    } else if (opt.outcome?.kind === "WEIGHTED_RNG") {
      const idx = activeBranchCtx.startsWith("rng:") ? Number(activeBranchCtx.slice(4)) : 0;
      branchPath = `${op}.outcome.entries.${idx}.branch`;
    } else if (opt.outcome?.kind === "SUB_CHOICE") {
      const idx = activeBranchCtx.startsWith("sub:") ? Number(activeBranchCtx.slice(4)) : 0;
      branchPath = `${op}.outcome.choices.${idx}.resolution`;
    }

    const battle = branch.battle || null;
    const rewards = branch.rewards || null;
    const weathers = catalog?.weathers || [];
    const terrains = catalog?.terrains || [];
    const arenaTags = catalog?.arenaTags || [];
    const customTrainers = getCustomTrainersFn() || [];

    return `
      <div class="es-section">
        <div class="es-section-head">
          <h4 class="es-section-title">Editing Option ${oi + 1}: "${esc(opt.label)}"</h4>
          <button type="button" class="es-btn is-sm ${battle ? "is-danger" : "is-gold"}" data-es-battle-toggle="${esc(branchPath)}">
            ${battle ? "Remove Battle" : "+ Attach Battle"}
          </button>
        </div>

        ${
          battle
            ? `
          <div class="es-grid-2">
            <div class="es-field"><label>Battle Kind</label>
              <select data-es-path="${branchPath}.battle.kind">
                <option value="WILD_SINGLE" ${battle.kind === "WILD_SINGLE" ? "selected" : ""}>Wild Single</option>
                <option value="WILD_DOUBLE" ${battle.kind === "WILD_DOUBLE" ? "selected" : ""}>Wild Double</option>
                <option value="BOSS" ${battle.kind === "BOSS" ? "selected" : ""}>Boss (Multi-Bar Shield)</option>
                <option value="TRAINER" ${battle.kind === "TRAINER" ? "selected" : ""}>Built-in Trainer</option>
                <option value="CUSTOM_TRAINER" ${battle.kind === "CUSTOM_TRAINER" ? "selected" : ""}>★ Custom Trainer</option>
              </select>
            </div>
            <div class="es-field"><label>Level Offset (+/-)</label><input type="number" data-es-path="${branchPath}.battle.levelAdditiveModifier" value="${esc(battle.levelAdditiveModifier ?? 0)}" /></div>
          </div>

          ${
            battle.kind === "CUSTOM_TRAINER"
              ? `
            <div class="es-field"><label>Custom Trainer (from Trainers Workbench)</label>
              <select data-es-path="${branchPath}.battle.customTrainerKey">
                <option value="">-- Pick Custom Trainer --</option>
                ${customTrainers.map(ct => `<option value="${esc(ct.key)}" ${battle.customTrainerKey === ct.key ? "selected" : ""}>★ ${esc(ct.name || ct.key)}</option>`).join("")}
              </select>
            </div>`
              : ""
          }

          ${
            battle.kind === "TRAINER"
              ? `
            <div class="es-field"><label>Built-in Trainer Class</label>
              <select data-es-num="${branchPath}.battle.trainerType">
                ${trainerClasses.map((tc, ti) => `<option value="${ti}" ${ti === (battle.trainerType ?? 0) ? "selected" : ""}>${esc(tc.name)}</option>`).join("")}
              </select>
            </div>`
              : ""
          }

          ${
            battle.kind === "CUSTOM_TRAINER"
              ? ""
              : `
            <div class="es-section-head" style="margin-top:6px;">
              <h4 class="es-section-title">Enemy Party (${(battle.enemies || []).length})</h4>
              <button type="button" class="es-btn is-sm is-emerald" data-es-enemy-add="${esc(branchPath)}.battle.enemies">+ Enemy</button>
            </div>
            ${(battle.enemies || [])
              .map((en, ei) => {
                const ep = `${branchPath}.battle.enemies.${ei}`;
                return `
                <div class="es-row-card">
                  <div class="es-row-head">
                    <span>Enemy #${ei + 1}</span>
                    <button type="button" class="es-btn is-sm is-danger" data-es-enemy-del="${esc(branchPath)}.battle.enemies" data-es-idx="${ei}">✕</button>
                  </div>
                  <div class="es-grid-3">
                    <div class="es-field"><label>Species ID</label><input type="number" list="es-species-dl" data-es-path="${ep}.speciesId" value="${esc(en.speciesId ?? 150)}" /></div>
                    <div class="es-field"><label>Or Var Ref</label><input type="text" data-es-path="${ep}.varRef" value="${esc(en.varRef || "")}" /></div>
                    <div class="es-field"><label>Boss Bars</label><input type="number" min="1" max="8" data-es-path="${ep}.bossSegments" value="${esc(en.bossSegments ?? 3)}" /></div>
                  </div>
                  <div class="es-grid-3">
                    <div class="es-field"><label>Omni-Boost (+)</label><input type="number" min="0" max="6" data-es-path="${ep}.omniBoost" value="${esc(en.omniBoost ?? 0)}" /></div>
                    <div class="es-field"><label>Ability ID (★)</label><input type="number" list="es-abilities-dl" data-es-path="${ep}.abilityId" value="${esc(en.abilityId ?? "")}" placeholder="default" /></div>
                    <div class="es-field"><label>Innate ID (★)</label><input type="number" list="es-abilities-dl" data-es-path="${ep}.innateAbilityId" value="${esc(en.innateAbilityId ?? "")}" placeholder="default" /></div>
                  </div>
                </div>`;
              })
              .join("")}`
          }

          <div class="es-section-head" style="margin-top:6px;"><h4 class="es-section-title">Roguelike Battle Twists</h4></div>
          <div class="es-grid-2">
            <div class="es-field"><label>Starting Weather</label>
              <select data-es-num="${branchPath}.battle.twists.weather">
                ${weathers.map(w => `<option value="${w.id}" ${w.id === (battle.twists?.weather ?? 0) ? "selected" : ""}>${esc(w.label)}</option>`).join("")}
              </select>
            </div>
            <div class="es-field"><label>Starting Terrain</label>
              <select data-es-num="${branchPath}.battle.twists.terrain">
                ${terrains.map(t => `<option value="${t.id}" ${t.id === (battle.twists?.terrain ?? 0) ? "selected" : ""}>${esc(t.label)}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="es-chip-grid">
            ${arenaTags
              .map(tag => {
                const on = (battle.twists?.arenaTags || []).some(a => a.tag === tag.key);
                return `<button type="button" class="es-chip ${on ? "is-on" : ""}" data-es-toggle-arena-tag="${esc(branchPath)}.battle.twists.arenaTags" data-es-tag="${tag.key}" data-es-side="${tag.side}">${esc(tag.label)}</button>`;
              })
              .join("")}
          </div>
          <div class="es-grid-2" style="font-size:11.5px;gap:6px;">
            <label><input type="checkbox" data-es-bool="${branchPath}.battle.twists.oneVsOneTrial" ${battle.twists?.oneVsOneTrial ? "checked" : ""} /> 1v1 Trial Duel (only chosen mon)</label>
            <label><input type="checkbox" data-es-bool="${branchPath}.battle.twists.nonLethalSpar" ${battle.twists?.nonLethalSpar ? "checked" : ""} /> Non-Lethal Spar (loss won't end run)</label>
            <label><input type="checkbox" data-es-bool="${branchPath}.battle.twists.catchAllowed" ${battle.twists?.catchAllowed === false ? "" : "checked"} /> Catch Allowed</label>
            <label><input type="checkbox" data-es-bool="${branchPath}.battle.twists.fleeAllowed" ${battle.twists?.fleeAllowed === false ? "" : "checked"} /> Flee Allowed</label>
          </div>

          <div class="es-section-head" style="margin-top:8px;"><h4 class="es-section-title">Split Victory / Catch / Loss Outcomes</h4></div>
          <div class="es-grid-2">
            <div class="es-field"><label>Win (KO) Guaranteed Tier</label>
              <select data-es-tier-arr="${branchPath}.battle.onWinKO.rewards.guaranteedTiers">
                <option value="">None / Default</option>
                ${["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"].map(t => `<option value="${t}" ${battle.onWinKO?.rewards?.guaranteedTiers?.[0] === t ? "selected" : ""}>${t}</option>`).join("")}
              </select>
            </div>
            <div class="es-field"><label>Win (Catch) Bonus Dialogue</label>
              <input type="text" data-es-single-beat="${branchPath}.battle.onWinCatch.dialogue" value="${esc(battle.onWinCatch?.dialogue?.[0]?.text || "")}" placeholder="Optional split catch message" />
            </div>
          </div>
          ${
            battle.twists?.nonLethalSpar
              ? `
            <div class="es-field"><label>On Loss (Non-Lethal) Message</label>
              <input type="text" data-es-single-beat="${branchPath}.battle.onLossOrFlee.dialogue" value="${esc(battle.onLossOrFlee?.dialogue?.[0]?.text || "")}" placeholder="Message when player loses spar safely" />
            </div>`
              : ""
          }
        `
            : `<div style="font-size:12px;color:var(--bf-text-3);">No battle attached to this branch. Click "+ Attach Battle" to configure Wild, Boss, Trainer, or Custom Trainer fights with Battle Twists.</div>`
        }
      </div>

      <div class="es-section">
        <div class="es-section-head">
          <h4 class="es-section-title">Reward Shop Surface (Direct Branch)</h4>
          <button type="button" class="es-btn is-sm ${rewards ? "is-danger" : "is-emerald"}" data-es-rewards-toggle="${esc(branchPath)}">
            ${rewards ? "Remove Shop" : "+ Add Reward Shop"}
          </button>
        </div>
        ${
          rewards
            ? `
          <div class="es-grid-2">
            <div class="es-field"><label>Guaranteed Items (csv, ★ Item Studio)</label>
              <input type="text" list="es-items-dl" data-es-str-arr="${branchPath}.rewards.guaranteedItemKeys" value="${esc((rewards.guaranteedItemKeys || []).join(", "))}" placeholder="LEFTOVERS, custom:my-relic" />
            </div>
            <div class="es-field"><label>Guaranteed Tier</label>
              <select data-es-tier-arr="${branchPath}.rewards.guaranteedTiers">
                <option value="">None</option>
                ${["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"].map(t => `<option value="${t}" ${rewards.guaranteedTiers?.[0] === t ? "selected" : ""}>${t}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="es-grid-3" style="font-size:11.5px;">
            <label><input type="checkbox" data-es-bool="${branchPath}.rewards.fillRemaining" ${rewards.fillRemaining === false ? "" : "checked"} /> Fill Shop Slots</label>
            <label><input type="checkbox" data-es-bool="${branchPath}.rewards.allowReroll" ${rewards.allowReroll === false ? "" : "checked"} /> Allow Reroll</label>
            <label><input type="checkbox" data-es-bool="${branchPath}.rewards.allowLuckUpgrades" ${rewards.allowLuckUpgrades === false ? "" : "checked"} /> Luck Upgrades</label>
          </div>
        `
            : `<div style="font-size:12px;color:var(--bf-text-3);">Optional reward shop opened immediately without battle.</div>`
        }
      </div>
    `;
  }

  function renderTabSim(enc, lint) {
    const preset = MOCK_PARTIES.find(p => p.id === sim.presetId) || MOCK_PARTIES[1];
    const interp = s => window.erEncounterCore.interpolateTokens(s, sim.tokens);

    return `
      <div class="es-sim-box">
        <div class="es-section-head">
          <h4 class="es-section-title">Playable Walkthrough Simulator</h4>
          <button type="button" class="es-btn is-sm is-gold" data-es-sim-reset="1">↻ Restart</button>
        </div>
        <div class="es-chip-grid">
          ${MOCK_PARTIES.map(mp => `<button type="button" class="es-chip ${mp.id === sim.presetId ? "is-on" : ""}" data-es-sim-preset="${mp.id}">${esc(mp.label)}</button>`).join("")}
        </div>
        <div style="display:flex;gap:10px;font-size:11px;font-family:var(--bf-font-num);color:var(--bf-text-2);flex-wrap:wrap;">
          <span>Wave ${preset.wave}</span>
          <span>₽ ${sim.money.toLocaleString()}</span>
          <span>Avg HP ${sim.partyHp}%</span>
          ${sim.warpedBiome ? `<span style="color:#7dd3fc;">Warped: ${esc(sim.warpedBiome)}</span>` : ""}
          ${sim.queued.length > 0 ? `<span style="color:#fcd34d;">Queued: ${esc(sim.queued.join(", "))}</span>` : ""}
        </div>

        ${
          sim.stage === "intro"
            ? `
          <div class="es-row-card">
            <div style="font-size:11px;color:var(--bf-gold);font-weight:700;">Intro Beat ${sim.introStep + 1}/${(enc.introDialogue || []).length}</div>
            <div style="font-size:12.5px;">${esc(interp(enc.introDialogue[sim.introStep]?.text || ""))}</div>
            <button type="button" class="es-btn is-sm is-emerald" data-es-sim-next-intro="1">Next →</button>
          </div>`
            : ""
        }

        ${
          sim.stage === "menu"
            ? `
          <div style="font-size:12px;color:#7dd3fc;font-weight:600;">${esc(interp(enc.query))}</div>
          <div style="display:flex;flex-direction:column;gap:5px;">
            ${(enc.options || [])
              .map((o, idx) => {
                const pOk = evalSimRequirementGroup(o.primaryRequirements, preset);
                const sOk = evalSimRequirementGroup(o.specialRequirements, preset);
                const locked = (o.mode === "DISABLED_OR_DEFAULT" || o.mode === "DISABLED_OR_SPECIAL") && !pOk;
                const gold = (o.mode === "DEFAULT_OR_SPECIAL" || o.mode === "DISABLED_OR_SPECIAL") && sOk && !locked;
                return `<button type="button" class="es-btn ${gold ? "is-gold" : ""}" style="justify-content:space-between;${locked ? "opacity:.5;" : ""}" data-es-sim-opt="${idx}">
                <span>${idx + 1}. ${esc(interp(o.label))}</span>
                <span style="font-size:10px;">${locked ? "🔒 LOCKED" : gold ? "★ GOLD" : "PLAY →"}</span>
              </button>`;
              })
              .join("")}
          </div>`
            : ""
        }

        ${
          sim.stage === "rng" && sim.pendingRngEntries
            ? `
          <div style="font-size:11.5px;color:var(--bf-gold);font-weight:700;">Weighted RNG — Force Any Outcome to Test:</div>
          <div style="display:flex;flex-direction:column;gap:5px;">
            ${sim.pendingRngEntries.map((e, ri) => `<button type="button" class="es-btn is-gold" data-es-sim-force-rng="${ri}">Force ${e.weight}% — ${esc(e.label)}</button>`).join("")}
          </div>`
            : ""
        }

        ${
          sim.stage === "sub" && sim.pendingSubChoice
            ? `
          <div style="font-size:11.5px;color:#7dd3fc;font-weight:700;">${esc(interp(sim.pendingSubChoice.prompt))} (Depth ${sim.subDepth}/${sim.pendingSubChoice.maxDepth || 3})</div>
          <div style="display:flex;flex-direction:column;gap:5px;">
            ${(sim.pendingSubChoice.choices || []).map((c, ci) => `<button type="button" class="es-btn" data-es-sim-sub="${ci}">${esc(interp(c.label))}${c.continueLoop ? " ↻" : ""}</button>`).join("")}
          </div>`
            : ""
        }

        <div class="es-sim-log">
          ${sim.log.length === 0 ? `<span style="color:var(--bf-text-3);">Step through the encounter above to trace outcomes.</span>` : sim.log.map(line => `<div>${esc(line)}</div>`).join("")}
        </div>
      </div>

      <div class="es-section">
        <div class="es-section-head">
          <h4 class="es-section-title">Soft-Lock & Reachability Linter</h4>
          <span class="es-pill ${lint.errors.length > 0 ? "is-err" : lint.warnings.length > 0 ? "is-warn" : "is-ok"}">
            ${lint.errors.length} Errors · ${lint.warnings.length} Warnings
          </span>
        </div>
        ${lint.errors.length === 0 && lint.warnings.length === 0 ? `<div style="font-size:12px;color:#6ee7b7;">✓ All reachability, token, ID, and balance checks passed!</div>` : ""}
        ${lint.errors
          .map(
            e => `
          <div class="es-lint-item is-err">
            <div><strong>${esc(e.code)}</strong>: ${esc(e.message)}</div>
            <button type="button" class="es-btn is-sm" data-es-tab="${esc(e.tab || "spawn")}">Fix</button>
          </div>`,
          )
          .join("")}
        ${lint.warnings
          .map(
            w => `
          <div class="es-lint-item is-warn">
            <div><strong>${esc(w.code)}</strong>: ${esc(w.message)}</div>
            <button type="button" class="es-btn is-sm" data-es-tab="${esc(w.tab || "spawn")}">Review</button>
          </div>`,
          )
          .join("")}
      </div>

      <details class="es-section">
        <summary style="cursor:pointer;font-size:11.5px;font-weight:700;color:var(--bf-text-2);">Inspect Raw Blueprint JSON</summary>
        <pre style="margin:8px 0 0;max-height:220px;overflow:auto;font-size:10.5px;font-family:var(--bf-font-num);background:var(--bf-s0);padding:8px;border-radius:6px;">${esc(JSON.stringify(enc, null, 2))}</pre>
      </details>
    `;
  }

  function renderVaultModal() {
    if (!showVaultModal) {
      return "";
    }
    return `
      <div class="es-modal-backdrop" data-es-vault-backdrop="1">
        <div class="es-modal">
          <div class="es-modal-head">
            <div>
              <h3 style="margin:0;font-family:var(--bf-font-display);color:var(--bf-gold-hi);font-size:17px;">Archetype Vault — 8 Curated Templates</h3>
              <div style="font-size:11.5px;color:var(--bf-text-3);">Clone any proven roguelike blueprint into a new Draft encounter in 1 click.</div>
            </div>
            <button type="button" class="es-btn" data-es-vault-close="1">✕ Close</button>
          </div>
          <div class="es-vault-grid">
            ${window.erEncounterCore.ARCHETYPES.map(
              a => `
              <div class="es-vault-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span class="es-pill tier-${a.blueprint.tier}">${esc(a.category)}</span>
                  <span class="es-pill is-draft">${esc(a.badge)}</span>
                </div>
                <h4>${esc(a.blueprint.title)}</h4>
                <p>${esc(a.summary)}</p>
                <button type="button" class="es-btn is-gold" data-es-clone-archetype="${esc(a.key)}">Clone Blueprint</button>
              </div>`,
            ).join("")}
          </div>
        </div>
      </div>`;
  }

  function renderContent(root) {
    rootEl = root;
    const enc = getSelected();
    const slugs = Object.keys(current).sort();
    const filteredSlugs = slugs.filter(s => {
      if (!searchQuery) {
        return true;
      }
      const e = current[s];
      return `${s} ${e.title} ${e.id} ${e.tier}`.toLowerCase().includes(searchQuery.toLowerCase());
    });

    const lint = enc ? window.erEncounterCore.lintEncounter(enc, current) : { ok: true, errors: [], warnings: [] };
    const tokens = enc ? getPreviewTokens(enc) : {};
    const interp = s => window.erEncounterCore.interpolateTokens(s, tokens);
    const previewBiome = enc
      ? (catalog?.biomes || []).find(b => b.id === (enc.stage?.previewBiome ?? enc.biomes?.[0] ?? 5))
      : null;
    const bgUrl = previewBiome ? `${RAW_ASSETS}/images/arenas/${previewBiome.bgKey}_bg.png` : "";
    const activeOpt = enc ? getActiveOption(enc) : null;
    const isDirtyEnc = enc ? JSON.stringify(current[enc.slug]) !== JSON.stringify(baseline[enc.slug]) : false;

    const mergedAbilities = allMergedAbilities();
    const mergedItems = allMergedItems();

    root.innerHTML = `
      <datalist id="es-species-dl">${speciesList
        .slice(0, 1200)
        .map(s => `<option value="${s.id}">${esc(s.name)}</option>`)
        .join("")}</datalist>
      <datalist id="es-moves-dl">${movesList
        .slice(0, 1000)
        .map(m => `<option value="${m.id}">${esc(m.name)}</option>`)
        .join("")}</datalist>
      <datalist id="es-abilities-dl">${mergedAbilities
        .slice(0, 1400)
        .map(a => `<option value="${a.id}">${esc(a.name)}</option>`)
        .join("")}</datalist>
      <datalist id="es-items-dl">${mergedItems
        .slice(0, 500)
        .map(i => `<option value="${esc(i.key)}">${esc(i.label)}</option>`)
        .join("")}</datalist>

      <div class="es-shell">
        <!-- LEFT RAIL -->
        <aside class="es-panel">
          <div class="es-rail-head">
            <h3 class="es-rail-title">
              <span>Encounters</span>
              <span style="font-size:11px;font-family:var(--bf-font-num);color:var(--bf-text-3);">${slugs.length}</span>
            </h3>
            <div class="es-rail-actions">
              <button type="button" class="es-btn is-emerald is-sm" data-es-new="1">+ Blank</button>
              <button type="button" class="es-btn is-gold is-sm" data-es-vault-open="1">✦ Vault (8)</button>
            </div>
            <input type="search" class="es-search" placeholder="Filter encounters…" data-es-search="1" value="${esc(searchQuery)}" />
          </div>
          <div class="es-list">
            ${filteredSlugs.length === 0 ? `<div style="padding:14px 8px;text-align:center;font-size:12px;color:var(--bf-text-3);">No custom encounters yet.<br/>Open <strong>✦ Vault</strong> to clone a template!</div>` : ""}
            ${filteredSlugs
              .map(slug => {
                const item = current[slug];
                const dirty = JSON.stringify(item) !== JSON.stringify(baseline[slug]);
                return `
                <button type="button" class="es-card-item ${slug === selectedSlug ? "is-selected" : ""}" data-es-select="${esc(slug)}">
                  <div class="es-card-top">
                    <span class="es-card-name">${dirty ? "● " : ""}${esc(item.title || slug)}</span>
                    <span class="es-pill ${item.enabled ? "is-live" : "is-draft"}">${item.enabled ? "LIVE" : "DRAFT"}</span>
                  </div>
                  <div class="es-card-meta">
                    <span class="es-pill tier-${esc(item.tier)}">${esc(item.tier)}</span>
                    <span>#${item.id}</span>
                    <span>${(item.options || []).length} opts</span>
                  </div>
                </button>`;
              })
              .join("")}
          </div>
        </aside>

        <!-- CENTER STAGE -->
        <section class="es-center">
          ${
            enc
              ? `
            <div class="es-panel es-topbar">
              <div class="es-topbar-left">
                <h2 class="es-topbar-title">${esc(enc.title)}</h2>
                <span class="es-pill tier-${esc(enc.tier)}">${esc(enc.tier)}</span>
                <span style="font-size:11px;font-family:var(--bf-font-num);color:var(--bf-text-3);">#${enc.id}</span>
              </div>
              <div class="es-topbar-actions">
                <button type="button" class="es-btn is-sm ${enc.enabled ? "is-emerald" : ""}" data-es-toggle-enabled="1" title="Draft encounters don't spawn randomly, but can still be playtested via ?testEncounter">
                  ${enc.enabled ? "● LIVE IN POOL" : "○ DRAFT (TEST ONLY)"}
                </button>
                <button type="button" class="es-pill ${lint.errors.length > 0 ? "is-err" : lint.warnings.length > 0 ? "is-warn" : "is-ok"}" style="cursor:pointer;" data-es-tab="sim">
                  ${lint.errors.length > 0 ? `${lint.errors.length} Err` : "✓ 0 Err"}${lint.warnings.length > 0 ? ` · ${lint.warnings.length} Warn` : ""}
                </button>
                <button type="button" class="es-btn is-sm is-gold" data-es-test-staging="1" title="${isDirtyEnc ? "Save & Deploy first to playtest latest edits on staging" : "Launch elite-redux-staging.pages.dev straight into this encounter"}">
                  ▶ Test Live in Staging
                </button>
                <button type="button" class="es-btn is-sm" data-es-dup="1" title="Duplicate encounter">⧉</button>
                <button type="button" class="es-btn is-sm is-danger" data-es-del="1" title="Delete encounter">🗑</button>
              </div>
            </div>

            <div class="es-panel es-stage-wrap">
              <div class="es-stage-canvas">
                ${bgUrl ? `<img class="es-stage-bg" src="${esc(bgUrl)}" alt="" onerror="this.style.display='none'" />` : ""}
                <div class="es-stage-tint"></div>
                <div class="es-stage-badge-row">
                  <span class="es-pill is-live" style="background:rgba(9,17,22,0.8);">${esc(previewBiome?.label || "Any Biome")} · W${enc.waveRange?.min || 15}–${enc.waveRange?.max || 165}</span>
                  <span class="es-pill is-draft" style="background:rgba(9,17,22,0.8);">${esc(enc.biomeMode)} · 1:1 Preview</span>
                </div>
                <div class="es-stage-actors">
                  ${(enc.stage?.actors || [])
                    .map((a, ai) => {
                      const tFile = actorTrainerFile(a);
                      const src = tFile ? "" : actorSpriteUrl(a, enc);
                      const style = `margin-left:${(a.x || 0) * 2}px;margin-bottom:${-(a.y || 0) * 1.5}px;transform:translateX(-50%) scale(${a.scale || 1});opacity:${a.alpha ?? 1};`;
                      return `
                      <div class="es-actor-node ${ai === selectedActorIdx ? "is-selected" : ""}" style="${style}" data-es-select-actor="${ai}">
                        ${
                          tFile
                            ? `<div class="es-trainer-frame" data-es-trainer-file="${esc(tFile)}"></div>`
                            : src
                              ? `<img src="${esc(src)}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" /><div class="es-actor-fallback" style="display:none;">${esc(a.kind)}</div>`
                              : `<div class="es-actor-fallback">${esc(a.kind)}</div>`
                        }
                        ${a.hasShadow === false ? "" : `<div class="es-actor-shadow"></div>`}
                      </div>`;
                    })
                    .join("")}
                </div>
                <div class="es-hud-box">
                  <div>
                    <div class="es-hud-title">${esc(interp(enc.title))}</div>
                    <div class="es-hud-desc">${esc(interp(enc.description))}</div>
                    <div class="es-hud-query">${esc(interp(enc.query))}</div>
                  </div>
                  <div class="es-hud-opts">
                    ${(enc.options || [])
                      .map(
                        (o, oi) => `
                      <button type="button" class="es-hud-opt ${oi === activeOptionIdx ? "is-active" : ""} ${o.mode.includes("SPECIAL") ? "is-special" : ""} ${o.mode.startsWith("DISABLED") ? "is-disabled" : ""}" data-es-opt-select="${oi}">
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
                  <div style="font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:var(--bf-gold);margin-bottom:3px;">
                    Option ${activeOptionIdx + 1} Live Tooltip (${esc(activeOpt.tooltipMode)})
                  </div>
                  ${renderTooltipHtml(window.erEncounterCore.deriveOptionTooltip(activeOpt, activeBranchCtx === "special"), tokens)}
                </div>`
                  : ""
              }

              <div class="es-pulse-strip">
                <div class="es-pulse-cell">
                  <span class="es-pulse-k">Rolled Variables</span>
                  <span class="es-pulse-v">${(enc.variables || []).length > 0 ? (enc.variables || []).map(v => `<code>{{${esc(v.name)}}}</code> = ${esc(tokens[v.name] || "?")}`).join(" · ") : "None"}</span>
                </div>
                <div class="es-pulse-cell">
                  <span class="es-pulse-k">Option Branches</span>
                  <span class="es-pulse-v">${(enc.options || []).map((o, i) => `${i + 1}. ${esc(o.outcome?.kind || "DIRECT")}${o.mode.includes("SPECIAL") ? " ★" : ""}`).join(" · ")}</span>
                </div>
              </div>
            </div>
          `
              : `
            <div class="es-panel es-empty-hero">
              <h3>Mystery Encounter Studio</h3>
              <p>Design Co-op-safe roguelike encounters with visual stage framing, rolled variables, Battle Twists (1v1 Trials, Non-Lethal Sparring, Weather/Terrain/Rooms), Cross-Studio rewards, and 1-click live Staging playtesting.</p>
              <div style="display:flex;gap:10px;">
                <button type="button" class="es-btn is-gold" data-es-vault-open="1">✦ Browse 8 Archetype Templates</button>
                <button type="button" class="es-btn is-emerald" data-es-new="1">+ Create Blank Encounter</button>
              </div>
            </div>
          `
          }
        </section>

        <!-- RIGHT WORKBENCH -->
        <aside class="es-panel">
          ${
            enc
              ? `
            <div class="es-tabs">
              <button type="button" class="es-tab-btn ${activeSubTab === "spawn" ? "is-active" : ""}" data-es-tab="spawn">1. Spawn</button>
              <button type="button" class="es-tab-btn ${activeSubTab === "stage" ? "is-active" : ""}" data-es-tab="stage">2. Stage</button>
              <button type="button" class="es-tab-btn ${activeSubTab === "choices" ? "is-active" : ""}" data-es-tab="choices">3. Choices</button>
              <button type="button" class="es-tab-btn ${activeSubTab === "battle" ? "is-active" : ""}" data-es-tab="battle">4. Battle</button>
              <button type="button" class="es-tab-btn ${activeSubTab === "sim" ? "is-active" : ""}" data-es-tab="sim">5. Sim${lint.errors.length > 0 ? ` (${lint.errors.length})` : ""}</button>
            </div>
            <div class="es-tab-body">
              ${activeSubTab === "spawn" ? renderTabSpawn(enc) : ""}
              ${activeSubTab === "stage" ? renderTabStage(enc) : ""}
              ${activeSubTab === "choices" ? renderTabChoices(enc) : ""}
              ${activeSubTab === "battle" ? renderTabBattle(enc) : ""}
              ${activeSubTab === "sim" ? renderTabSim(enc, lint) : ""}
            </div>
          `
              : `<div class="es-empty-hero"><p>Select or create an encounter on the left to start authoring.</p></div>`
          }
        </aside>
      </div>
      ${renderVaultModal()}
    `;
    hydrateTrainerSprites(root);
  }

  // -------------------------------------------------------------------------
  // Deep Path Mutator Helpers
  // -------------------------------------------------------------------------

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
    if (val === undefined) {
      delete ref[last];
    } else {
      ref[last] = val;
    }
  }

  function getByPath(obj, pathStr) {
    return pathStr.split(".").reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
  }

  // -------------------------------------------------------------------------
  // Event Delegation (Click & Input)
  // -------------------------------------------------------------------------

  function handleClick(e) {
    if (e.target.dataset?.esVaultBackdrop) {
      showVaultModal = false;
      renderContent(rootEl);
      return true;
    }
    const btn = e.target.closest(
      "[data-es-new],[data-es-vault-open],[data-es-vault-close],[data-es-clone-archetype],[data-es-select],[data-es-tab],[data-es-toggle-enabled],[data-es-dup],[data-es-del],[data-es-test-staging],[data-es-toggle-biome],[data-es-toggle-arr],[data-es-insert-token],[data-es-actor-add],[data-es-actor-del],[data-es-select-actor],[data-es-var-add],[data-es-var-del],[data-es-dialogue-add],[data-es-dialogue-del],[data-es-opt-select],[data-es-opt-add],[data-es-opt-del],[data-es-branch-ctx],[data-es-rng-add],[data-es-sub-add],[data-es-req-add],[data-es-req-del],[data-es-fx-add],[data-es-fx-del],[data-es-battle-toggle],[data-es-enemy-add],[data-es-enemy-del],[data-es-toggle-arena-tag],[data-es-rewards-toggle],[data-es-sim-reset],[data-es-sim-preset],[data-es-sim-next-intro],[data-es-sim-opt],[data-es-sim-force-rng],[data-es-sim-sub]",
    );
    if (!btn) {
      return false;
    }

    if (btn.dataset.esNew) {
      createBlankEncounter();
      return true;
    }
    if (btn.dataset.esVaultOpen) {
      showVaultModal = true;
      renderContent(rootEl);
      return true;
    }
    if (btn.dataset.esVaultClose) {
      showVaultModal = false;
      renderContent(rootEl);
      return true;
    }
    if (btn.dataset.esCloneArchetype) {
      cloneArchetype(btn.dataset.esCloneArchetype);
      return true;
    }
    if (btn.dataset.esSelect) {
      selectedSlug = btn.dataset.esSelect;
      activeOptionIdx = 0;
      activeBranchCtx = "base";
      resetSim();
      renderContent(rootEl);
      return true;
    }
    if (btn.dataset.esTab) {
      activeSubTab = btn.dataset.esTab;
      if (activeSubTab === "sim") {
        resetSim();
      }
      renderContent(rootEl);
      return true;
    }

    const enc = getSelected();
    if (!enc) {
      return true;
    }

    if (btn.dataset.esToggleEnabled) {
      enc.enabled = !enc.enabled;
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esDup) {
      duplicateSelected();
      return true;
    }
    if (btn.dataset.esDel) {
      deleteSelected();
      return true;
    }
    if (btn.dataset.esTestStaging) {
      const url = `${STAGING_GAME_URL}/?testEncounter=${encodeURIComponent(enc.slug)}`;
      window.open(url, "_blank", "noopener");
      return true;
    }
    if (btn.dataset.esToggleBiome) {
      const id = Number(btn.dataset.esToggleBiome);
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
    if (btn.dataset.esToggleArr) {
      const key = btn.dataset.esToggleArr;
      const val = btn.dataset.esVal;
      enc[key] = enc[key] || [];
      const i = enc[key].indexOf(val);
      if (i >= 0) {
        enc[key].splice(i, 1);
      } else {
        enc[key].push(val);
      }
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esInsertToken) {
      const tok = btn.dataset.esInsertToken;
      const target = btn.dataset.esTokenTarget;
      const prev = String(getByPath(enc, target) || "");
      setByPath(enc, target, prev ? `${prev} ${tok}` : tok);
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esSelectActor !== undefined) {
      selectedActorIdx = Number(btn.dataset.esSelectActor);
      renderContent(rootEl);
      return true;
    }
    if (btn.dataset.esActorAdd) {
      enc.stage.actors.push({
        id: `actor-${Date.now()}`,
        kind: "species",
        speciesId: 25,
        x: 24,
        y: 0,
        scale: 1,
        hasShadow: true,
      });
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esActorDel !== undefined) {
      enc.stage.actors.splice(Number(btn.dataset.esActorDel), 1);
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esVarAdd) {
      enc.variables = enc.variables || [];
      enc.variables.push({ name: `var${enc.variables.length + 1}`, kind: "waveMoney", multiplier: 1, minAmount: 300 });
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esVarDel !== undefined) {
      enc.variables.splice(Number(btn.dataset.esVarDel), 1);
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esDialogueAdd) {
      const arr = getByPath(enc, btn.dataset.esDialogueAdd) || [];
      arr.push({ text: "" });
      setByPath(enc, btn.dataset.esDialogueAdd, arr);
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esDialogueDel) {
      const arr = getByPath(enc, btn.dataset.esDialogueDel) || [];
      arr.splice(Number(btn.dataset.esIdx), 1);
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esOptSelect !== undefined) {
      activeOptionIdx = Number(btn.dataset.esOptSelect);
      activeBranchCtx = "base";
      renderContent(rootEl);
      return true;
    }
    if (btn.dataset.esOptAdd) {
      enc.options.push({
        id: `opt-${Date.now()}`,
        mode: "DEFAULT",
        label: `Choice ${enc.options.length + 1}`,
        tooltipMode: "AUTO",
        outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
      });
      activeOptionIdx = enc.options.length - 1;
      activeBranchCtx = "base";
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esOptDel !== undefined) {
      enc.options.splice(Number(btn.dataset.esOptDel), 1);
      activeOptionIdx = Math.max(0, activeOptionIdx - 1);
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esBranchCtx) {
      activeBranchCtx = btn.dataset.esBranchCtx;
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
    if (btn.dataset.esRngAdd !== undefined) {
      const opt = enc.options[Number(btn.dataset.esRngAdd)];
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
    if (btn.dataset.esSubAdd !== undefined) {
      const opt = enc.options[Number(btn.dataset.esSubAdd)];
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
    if (btn.dataset.esReqAdd) {
      const gp = btn.dataset.esReqAdd;
      const scope = btn.dataset.esReqScope;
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
    if (btn.dataset.esReqDel) {
      const g = getByPath(enc, btn.dataset.esReqDel);
      if (g?.items) {
        g.items.splice(Number(btn.dataset.esIdx), 1);
      }
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esFxAdd) {
      const arr = getByPath(enc, btn.dataset.esFxAdd) || [];
      arr.push({ kind: "healParty", percent: 50, cureStatus: true });
      setByPath(enc, btn.dataset.esFxAdd, arr);
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esFxDel) {
      const arr = getByPath(enc, btn.dataset.esFxDel);
      if (Array.isArray(arr)) {
        arr.splice(Number(btn.dataset.esIdx), 1);
      }
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esBattleToggle) {
      const bp = btn.dataset.esBattleToggle;
      const branch = getByPath(enc, bp);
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
    if (btn.dataset.esEnemyAdd) {
      const arr = getByPath(enc, btn.dataset.esEnemyAdd) || [];
      arr.push({ speciesId: 150, isBoss: false, levelOffset: 0 });
      setByPath(enc, btn.dataset.esEnemyAdd, arr);
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esEnemyDel) {
      const arr = getByPath(enc, btn.dataset.esEnemyDel);
      if (Array.isArray(arr)) {
        arr.splice(Number(btn.dataset.esIdx), 1);
      }
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esToggleArenaTag) {
      const arr = getByPath(enc, btn.dataset.esToggleArenaTag) || [];
      const tag = btn.dataset.esTag;
      const side = btn.dataset.esSide || "BOTH";
      const i = arr.findIndex(a => a.tag === tag);
      if (i >= 0) {
        arr.splice(i, 1);
      } else {
        arr.push({ tag, side, turns: 5 });
      }
      setByPath(enc, btn.dataset.esToggleArenaTag, arr);
      notifyChange(true);
      return true;
    }
    if (btn.dataset.esRewardsToggle) {
      const branch = getByPath(enc, btn.dataset.esRewardsToggle);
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

    // Simulator controls
    if (btn.dataset.esSimReset) {
      resetSim();
      renderContent(rootEl);
      return true;
    }
    if (btn.dataset.esSimPreset) {
      resetSim(btn.dataset.esSimPreset);
      renderContent(rootEl);
      return true;
    }
    if (btn.dataset.esSimNextIntro) {
      const beat = enc.introDialogue?.[sim.introStep];
      if (beat) {
        sim.log.push(window.erEncounterCore.interpolateTokens(beat.text, sim.tokens));
      }
      sim.introStep++;
      if (sim.introStep >= (enc.introDialogue || []).length) {
        sim.stage = "menu";
      }
      renderContent(rootEl);
      return true;
    }
    if (btn.dataset.esSimOpt !== undefined) {
      simSelectOption(Number(btn.dataset.esSimOpt));
      return true;
    }
    if (btn.dataset.esSimForceRng !== undefined) {
      const entry = sim.pendingRngEntries?.[Number(btn.dataset.esSimForceRng)];
      if (entry) {
        sim.log.push(`🎲 Forced ${entry.weight}% — ${entry.label}`);
        simApplyBranch(entry.branch, enc);
        sim.stage = "done";
      }
      renderContent(rootEl);
      return true;
    }
    if (btn.dataset.esSimSub !== undefined) {
      const ch = sim.pendingSubChoice?.choices?.[Number(btn.dataset.esSimSub)];
      if (ch) {
        sim.subDepth++;
        sim.log.push(`↳ Sub-choice: ${window.erEncounterCore.interpolateTokens(ch.label, sim.tokens)}`);
        simApplyBranch(ch.resolution, enc);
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
    const el = e.target;
    if (!el?.closest(".es-shell,.es-modal")) {
      return false;
    }

    if (el.dataset.esSearch !== undefined) {
      searchQuery = el.value;
      renderContent(rootEl);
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
        delete current[oldSlug];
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
      const raw = el.type === "number" ? (el.value === "" ? undefined : Number(el.value)) : el.value;
      setByPath(enc, el.dataset.esPath, raw);
      notifyChange(e.type === "change");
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
    if (el.dataset.esNumCsv) {
      const arr = el.value
        .split(",")
        .map(s => Number(s.trim()))
        .filter(n => Number.isFinite(n));
      setByPath(enc, el.dataset.esNumCsv, arr.length > 0 ? arr : [0]);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esStrArr) {
      const arr = el.value
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);
      setByPath(enc, el.dataset.esStrArr, arr);
      notifyChange(e.type === "change");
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
    if (el.dataset.esActorKind !== undefined) {
      const idx = Number(el.dataset.esActorKind);
      const prev = enc.stage.actors[idx] || {};
      const k = el.value;
      const base = {
        id: prev.id || `actor-${idx}`,
        kind: k,
        x: prev.x || 0,
        y: prev.y || 0,
        scale: prev.scale || 1,
        hasShadow: true,
      };
      if (k === "species") {
        base.speciesId = 25;
      } else if (k === "trainer") {
        base.trainerType = 0;
      } else if (k === "customTrainer") {
        base.customTrainerKey = (getCustomTrainersFn() || [])[0]?.key || "";
      } else if (k === "item") {
        base.itemKey = "LEFTOVERS";
      } else if (k === "customSprite") {
        base.spriteKey = "";
      }
      enc.stage.actors[idx] = base;
      notifyChange(true);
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
    if (el.dataset.esPickerKind !== undefined) {
      const opt = enc.options[Number(el.dataset.esPickerKind)];
      if (opt) {
        const k = el.value;
        opt.picker = k === "NONE" ? { kind: "NONE" } : k === "PAY_MONEY" ? { kind: k, amount: 500 } : { kind: k };
        notifyChange(true);
      }
      return true;
    }
    if (el.dataset.esOutcomeKind !== undefined) {
      const opt = enc.options[Number(el.dataset.esOutcomeKind)];
      if (opt) {
        const k = el.value;
        if (k === "DIRECT") {
          opt.outcome = { kind: "DIRECT", branch: { leaveWithoutBattle: true } };
        } else if (k === "WEIGHTED_RNG") {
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
            prompt: "Continue pushing your luck?",
            maxDepth: 3,
            choices: [
              {
                label: "Keep Going",
                continueLoop: true,
                resolution: { effects: [{ kind: "giveMoney", amount: 500 }] },
              },
              { label: "Leave Safely", continueLoop: false, resolution: { leaveWithoutBattle: true } },
            ],
          };
        }
        activeBranchCtx = "base";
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
      } else if (k === "waveModulus") {
        next = { scope: "scene", kind: k, divisor: 10, moduli: [5] };
      } else if (k === "type") {
        next = { scope: "party", kind: k, types: [9] };
      } else if (k === "moveGroup") {
        next = { scope: "party", kind: k, group: "CHARMING_MOVES" };
      } else if (k === "species") {
        next = { scope: "party", kind: k, speciesIds: [25] };
      } else if (k === "move" || k === "canLearnMove") {
        next = { scope: "party", kind: k, moveIds: [85] };
      } else if (k === "ability") {
        next = { scope: "party", kind: k, abilityIds: [22] };
      } else if (k === "nature") {
        next = { scope: "party", kind: k, natures: [3] };
      } else if (k === "status") {
        next = { scope: "party", kind: k, statuses: [1] };
      } else if (k === "heldItem") {
        next = { scope: "party", kind: k, itemKeys: ["LEFTOVERS"] };
      } else if (k === "level") {
        next = { scope: "party", kind: k, min: 1, max: 100 };
      } else if (k === "hpRatio") {
        next = { scope: "party", kind: k, min: 0, max: 0.5 };
      } else if (k === "friendship") {
        next = { scope: "party", kind: k, min: 100, max: 255 };
      }
      setByPath(enc, el.dataset.esReqKind, next);
      notifyChange(true);
      return true;
    }
    if (el.dataset.esFxKind) {
      const k = el.value;
      let next = { kind: k };
      if (k === "giveMoney" || k === "takeMoney") {
        next = { kind: k, amount: 500 };
      } else if (k === "healParty" || k === "damageParty") {
        next = { kind: k, percent: 50 };
      } else if (k === "healTarget" || k === "damageTarget") {
        next = { kind: k, target: "PICKED", percent: 50 };
      } else if (k === "grantAbility") {
        next = { kind: k, target: "PICKED", abilityId: 90, slot: "INNATE_1" };
      } else if (k === "giveHeldItem") {
        next = { kind: k, target: "LEAD", itemKey: "LEFTOVERS", count: 1 };
      } else if (k === "transmuteHeldItem") {
        next = { kind: k, target: "PICKED", newItemKey: "LEFTOVERS" };
      } else if (k === "givePersistentModifier") {
        next = { kind: k, modifierKey: "GOLDEN_POKEBALL", count: 1 };
      } else if (k === "addPokemonToParty") {
        next = { kind: k, speciesId: 25, levelOffset: 0 };
      } else if (k === "teachMove") {
        next = { kind: k, target: "PICKED", moveId: 85 };
      } else if (k === "warpNextBiome") {
        next = { kind: k, biomeId: 31 };
      } else if (k === "queueEncounter") {
        next = { kind: k, encounterId: 0, spawnPercent: 60 };
      } else if (k === "showMessage") {
        next = { kind: k, text: "A mysterious force ripples..." };
      } else if (k === "inflictStatus") {
        next = { kind: k, target: "LEAD", status: 1 };
      } else if (k === "cureStatus" || k === "removeHeldItem") {
        next = { kind: k, target: "LEAD" };
      } else if (k === "changeNature") {
        next = { kind: k, target: "PICKED", nature: 3 };
      } else if (k === "grantLevels") {
        next = { kind: k, target: "LEAD", levels: 2 };
      } else if (k === "grantExp") {
        next = { kind: k, target: "ALL_PARTY", baseExp: 200 };
      } else if (k === "boostIVs") {
        next = { kind: k, target: "PICKED", amount: 5 };
      } else if (k === "changeFriendship") {
        next = { kind: k, target: "ALL_PARTY", delta: 15 };
      }
      setByPath(enc, el.dataset.esFxKind, next);
      notifyChange(true);
      return true;
    }

    return true;
  }

  // -------------------------------------------------------------------------
  // Public Studio API (matches erItemStudio contract in app.js)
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
        const res = window.erEncounterCore.lintEncounter(b, current);
        if (!res.ok) {
          errors.push(`Encounter "${b.title || k}": ${res.errors[0].message}`);
        }
        delta[k] = clone(b);
      } else {
        delta[k] = null;
      }
    }
    return { delta, errors };
  }

  function markSaved() {
    baseline = clone(current);
    if (rootEl) {
      renderContent(rootEl);
    }
  }

  function init(opts) {
    catalog = opts.catalog || null;
    speciesList = opts.species || [];
    movesList = opts.moves || [];
    abilitiesList = opts.abilities || [];
    itemsList = (opts.items || []).map(it => ({ key: it.key || it.id || it.name, label: it.name || it.key }));
    trainerClasses = opts.trainerClasses || [];
    bgmList = opts.bgm || [];
    getCustomItemsFn = opts.getCustomItems || (() => []);
    getCustomAbilitiesFn = opts.getCustomAbilities || (() => []);
    getCustomTrainersFn = opts.getCustomTrainers || (() => []);
    callbacks = opts.callbacks || callbacks;
    baseline = clone(opts.encounters && typeof opts.encounters === "object" ? opts.encounters : {});
    current = clone(baseline);
    selectedSlug = Object.keys(current).sort()[0] || null;
    resetSim();
  }

  window.erEncounterStudio = {
    init,
    dirtyCount,
    buildDelta,
    markSaved,
    renderContent,
    handleClick,
    handleInput,
    listEncounters: () => Object.values(current),
    cloneArchetype,
  };
})();
