/**
 * Mystery Encounter Studio v1 — Curated 8-Archetype Vault, Shared JS Linter & Auto-Tooltip Engine.
 * Mirrors `src/data/elite-redux/encounter-studio/validate-encounter.ts` 1:1 for zero-latency browser linting.
 */
(() => {
  const ENCOUNTER_ID_MIN = 40000;
  const ENCOUNTER_ID_MAX = 49999;
  const MIN_OPTIONS = 2;
  const MAX_OPTIONS = 4;
  const MAX_ACTORS = 4;
  const MAX_SUB_CHOICE_DEPTH = 5;
  const DESCRIPTION_SOFT_MAX = 140;
  const LABEL_SOFT_MAX = 32;

  const HOT_BIOME_IDS = new Set([12, 14, 18, 23]); // BADLANDS, DESERT, VOLCANO, WASTELAND
  const COLD_WEATHER_IDS = new Set([4, 5]); // HAIL, SNOW
  const HIGH_REWARD_TIERS = new Set(["ROGUE", "MASTER"]);
  const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const VAR_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;
  const TOKEN_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  const BUILTIN_TOKENS = new Set([
    "biomeName",
    "wave",
    "leadMon",
    "chosenMon",
    "chosenMon2",
    "chosenItem",
    "chosenMove",
    "playerMoney",
  ]);

  function summarizeBranch(branch, positives, negatives, specials) {
    if (!branch || typeof branch !== "object") {
      return;
    }
    if (branch.battle) {
      const b = branch.battle;
      const label =
        b.kind === "BOSS"
          ? "Boss Battle"
          : b.kind === "CUSTOM_TRAINER" || b.kind === "TRAINER"
            ? "Trainer Battle"
            : b.kind === "WILD_DOUBLE"
              ? "Double Wild Battle"
              : "Wild Battle";
      const twists = [];
      if (b.twists?.oneVsOneTrial) {
        twists.push("1v1 Trial");
      }
      if (b.twists?.nonLethalSpar) {
        twists.push("Non-Lethal");
      }
      if (b.twists?.mirrorPlayerParty) {
        twists.push("Mirror Match");
      }
      if (b.twists?.rentalParty?.length > 0) {
        twists.push("Rental Team");
      }
      if (b.twists?.battleAuras?.length > 0) {
        twists.push(`${b.twists.battleAuras.length} Custom Rule${b.twists.battleAuras.length === 1 ? "" : "s"}`);
      }
      if (b.gauntlet?.length > 0) {
        twists.push(`${b.gauntlet.length + 1}-Round Gauntlet`);
      }
      negatives.push(`(-) ${label}${twists.length > 0 ? ` (${twists.join(", ")})` : ""}`);
      if (b.onWinKO?.rewards || b.onWinCatch?.rewards) {
        positives.push("(+) Battle Victory Rewards");
      }
    }
    for (const fx of branch.effects || []) {
      switch (fx.kind) {
        case "giveMoney":
          positives.push(fx.varRef ? `(+) Gain {{${fx.varRef}}}` : `(+) Gain ${fx.amount || 0}₽`);
          break;
        case "takeMoney":
          negatives.push(fx.varRef ? `(-) Pay {{${fx.varRef}}}` : `(-) Pay ${fx.amount || 0}₽`);
          break;
        case "healParty":
          positives.push(`(+) Heal Party ${fx.percent || 50}%${fx.reviveFainted ? " & Revive" : ""}`);
          break;
        case "healTarget":
          positives.push(`(+) Heal Pokémon ${fx.percent || 50}%`);
          break;
        case "damageParty":
          negatives.push(`(-) Party takes ${fx.percent || 25}% HP damage`);
          break;
        case "damageTarget":
          negatives.push(`(-) Pokémon takes ${fx.percent || 25}% HP damage`);
          break;
        case "inflictStatus":
          negatives.push("(-) Inflict Status");
          break;
        case "cureStatus":
          positives.push("(+) Cure Status");
          break;
        case "grantExp":
          positives.push("(+) Gain Bonus EXP");
          break;
        case "grantLevels":
          positives.push(`(+) +${fx.levels || 1} Level${fx.levels === 1 ? "" : "s"}`);
          break;
        case "changeFriendship":
          (fx.delta >= 0 ? positives : negatives).push(
            `${fx.delta >= 0 ? "(+)" : "(-)"} Friendship ${fx.delta >= 0 ? "+" : ""}${fx.delta}`,
          );
          break;
        case "changeNature":
          specials.push("(!) Change Nature");
          break;
        case "boostIVs":
          positives.push(`(+) +${fx.amount || 5} IVs`);
          break;
        case "teachMove":
          positives.push(fx.moveVarRef ? `(+) Learn {{${fx.moveVarRef}}}` : "(+) Learn New Move");
          break;
        case "grantAbility":
          positives.push(fx.slot === "UNLOCK_ALL_INNATES" ? "(+) Unlock All Innates" : "(+) Grant Ability / Innate");
          break;
        case "giveHeldItem":
          positives.push(fx.itemVarRef ? `(+) Gain {{${fx.itemVarRef}}}` : "(+) Receive Held Item");
          break;
        case "removeHeldItem":
          negatives.push("(-) Lose Held Item");
          break;
        case "transmuteHeldItem":
          specials.push("(!) Transmute Held Item");
          break;
        case "givePersistentModifier":
          positives.push(fx.itemVarRef ? `(+) Gain {{${fx.itemVarRef}}}` : "(+) Gain Relic / Persistent Item");
          break;
        case "addPokemonToParty":
          positives.push(fx.varRef ? `(+) Recruit {{${fx.varRef}}}` : "(+) Recruit Pokémon");
          break;
        case "removePickedPokemon":
          negatives.push("(-) Release Chosen Pokémon");
          break;
        case "queueEncounter":
          specials.push("(!) Triggers Follow-Up Event");
          break;
        case "warpNextBiome":
          specials.push("(!) Warp to Another Biome");
          break;
        case "giveVoucher":
          positives.push(`(+) ${fx.amount ?? 1}× Egg Voucher (${fx.voucherType || "REGULAR"})`);
          break;
        case "giveEgg":
          positives.push(`(+) ${fx.count ?? 1}× ${fx.tier || "RARE"} Egg`);
          break;
        case "givePokeballs":
          positives.push(`(+) ${fx.amount || 5}× ${(fx.ballType || "ULTRA_BALL").replace(/_/g, " ")}`);
          break;
        case "changeTeraType":
          specials.push("(!) Change Tera Type");
          break;
        case "addBonusType":
          positives.push("(+) Add 3rd Bonus Type");
          break;
        case "upgradeShiny":
          positives.push("(+) Shiny Upgrade");
          break;
        case "tempBattleBoost":
          positives.push(`(+) +${fx.stages || 1} ${fx.stat || "ATK"} (${fx.waves || 5} waves)`);
          break;
        case "applyRunAura":
          specials.push(`(!) Aura: ${fx.name || "Custom Rule"}`);
          break;
        case "setRunFlag":
        case "incRunCounter":
          specials.push("(!) Updates Run Story / Faction");
          break;
        case "modifyShop":
          positives.push("(+) Upgrade Reward Shop");
          break;
        case "grantRandomEggMove":
          positives.push("(+) Learn Random Egg Move");
          break;
        case "grantKeyItem":
          positives.push(`(+) Key Item: ${(fx.itemKey || "CHARM").replace(/_/g, " ")}`);
          break;
        case "tradePokemon":
          specials.push(fx.varRef ? `(!) Trade for {{${fx.varRef}}}` : "(!) Trade Party Pokémon");
          break;
        case "grantStarterCandy":
          positives.push(`(+) +${fx.amount || 1} Starter Candy`);
          break;
        case "restorePP":
          positives.push("(+) Restore Move PP");
          break;
        case "grantVitamin":
          positives.push(`(+) +${fx.count ?? 1} ${fx.stat || "ATK"} Vitamin`);
          break;
        case "replaceTypes":
          specials.push("(!) Rewrite Pokémon Typing");
          break;
        case "shuffleParty":
          specials.push(`(!) Shuffle Party ${fx.mode === "ABILITIES" ? "Abilities" : "Types"}`);
          break;
        case "randomizeParty":
          specials.push("(!) Transform Entire Party");
          break;
        case "clonePartyMon":
          positives.push("(+) Clone Party Pokémon");
          break;
        case "fusePickedMons":
          specials.push("(!) Fuse Two Party Pokémon");
          break;
        case "unfuseMon":
          specials.push("(!) Unfuse Party Pokémon");
          break;
        case "forceFormChange":
          specials.push("(!) Trigger Form Change");
          break;
        case "stageCue":
          break;
      }
    }
    if (branch.rewards) {
      const tiers = branch.rewards.guaranteedTiers;
      positives.push(tiers && tiers.length > 0 ? `(+) ${tiers[0]} Tier Rewards` : "(+) Reward Shop");
    }
  }

  function deriveOptionTooltip(opt, useSpecial = false) {
    if (!opt) {
      return "";
    }
    if (opt.tooltipMode === "MYSTERIOUS") {
      return "???";
    }
    if (opt.tooltipMode === "MANUAL" && opt.manualTooltip?.trim()) {
      return opt.manualTooltip.trim();
    }
    const positives = [];
    const negatives = [];
    const specials = [];
    if (opt.picker && opt.picker.kind !== "NONE") {
      if (opt.picker.kind === "PAY_MONEY") {
        negatives.push(opt.picker.varRef ? `(-) Pay {{${opt.picker.varRef}}}` : `(-) Pay ${opt.picker.amount || 0}₽`);
      } else if (opt.picker.kind === "PICK_PARTY_MON") {
        specials.push("(!) Choose a Party Pokémon");
      } else if (opt.picker.kind === "PICK_HELD_ITEM") {
        specials.push("(!) Choose a Held Item");
      } else if (opt.picker.kind === "PICK_MOVE") {
        specials.push("(!) Choose a Move");
      }
    }
    const outcome = useSpecial && opt.specialOutcome ? opt.specialOutcome : opt.outcome;
    if (outcome?.kind === "DIRECT") {
      summarizeBranch(outcome.branch, positives, negatives, specials);
    } else if (outcome?.kind === "WEIGHTED_RNG") {
      const s = (outcome.entries || []).map(e => `${e.weight}% ${e.label || "Outcome"}`).join(" / ");
      specials.push(`(!) Chance: ${s}`);
    } else if (outcome?.kind === "SUB_CHOICE") {
      specials.push(`(!) Multi-Step Choice (${(outcome.choices || []).length} paths)`);
    }
    const lines = Array.from(new Set([...positives, ...negatives, ...specials]));
    return lines.length > 0 ? lines.slice(0, 4).join("\n") : "Leave peacefully";
  }

  function interpolateTokens(text, tokens) {
    if (!text || !tokens) {
      return text || "";
    }
    return String(text).replace(TOKEN_RE, (m, key) => (Object.hasOwn(tokens, key) ? String(tokens[key]) : m));
  }

  function optionCanAlwaysBeSelected(opt) {
    const canDisable = opt.mode === "DISABLED_OR_DEFAULT" || opt.mode === "DISABLED_OR_SPECIAL";
    const hasReqs = (opt.primaryRequirements?.items?.length || 0) > 0;
    if (canDisable && hasReqs) {
      return false;
    }
    if (opt.picker?.kind === "PAY_MONEY" && (opt.picker.varRef || (opt.picker.amount || 0) > 0)) {
      return false;
    }
    if (opt.picker?.kind === "PICK_HELD_ITEM") {
      return false;
    }
    if (opt.picker?.kind === "PICK_PARTY_MON" && (opt.picker.filter?.items?.length || 0) > 0) {
      return false;
    }
    return true;
  }

  function lintEncounter(enc, allEncounters) {
    const errors = [];
    const warnings = [];
    if (!enc || typeof enc !== "object") {
      return {
        ok: false,
        errors: [{ code: "NOT_OBJECT", path: "$", tab: "spawn", message: "Invalid encounter object." }],
        warnings,
      };
    }

    const declaredVars = new Set();
    const allowedTokens = new Set(BUILTIN_TOKENS);
    (enc.variables || []).forEach((v, i) => {
      if (!v.name || !VAR_NAME_RE.test(v.name)) {
        errors.push({
          code: "INVALID_VAR_NAME",
          path: `variables[${i}]`,
          tab: "stage",
          message: `Variable #${i + 1} needs a valid alphanumeric name.`,
        });
      } else if (declaredVars.has(v.name)) {
        errors.push({
          code: "DUPLICATE_VAR",
          path: `variables[${i}]`,
          tab: "stage",
          message: `Duplicate variable "${v.name}".`,
        });
      } else {
        declaredVars.add(v.name);
        allowedTokens.add(v.name);
      }
    });

    const checkText = (str, path, tab) => {
      if (!str) {
        return;
      }
      TOKEN_RE.lastIndex = 0;
      let m = TOKEN_RE.exec(str);
      while (m) {
        if (!allowedTokens.has(m[1]) && !m[1].startsWith("flag_")) {
          errors.push({ code: "UNKNOWN_TOKEN", path, tab, message: `Unknown token "{{${m[1]}}}" at ${path}.` });
        }
        m = TOKEN_RE.exec(str);
      }
    };

    if (!Number.isInteger(enc.id) || enc.id < ENCOUNTER_ID_MIN || enc.id > ENCOUNTER_ID_MAX) {
      errors.push({
        code: "INVALID_ID",
        path: "id",
        tab: "spawn",
        message: `ID must be in reserved range ${ENCOUNTER_ID_MIN}–${ENCOUNTER_ID_MAX}.`,
      });
    }
    if (allEncounters) {
      for (const [slug, other] of Object.entries(allEncounters)) {
        if (slug !== enc.slug && other && other.id === enc.id) {
          errors.push({
            code: "DUPLICATE_ID",
            path: "id",
            tab: "spawn",
            message: `ID #${enc.id} collides with "${slug}".`,
          });
        }
      }
    }
    if (!enc.slug || !SLUG_RE.test(enc.slug)) {
      errors.push({
        code: "INVALID_SLUG",
        path: "slug",
        tab: "spawn",
        message: "Slug must be lowercase kebab-case (e.g. blood-altar).",
      });
    }
    if (!enc.title?.trim()) {
      errors.push({ code: "EMPTY_TITLE", path: "title", tab: "stage", message: "Title is required." });
    }
    if (!enc.description?.trim()) {
      errors.push({
        code: "EMPTY_DESCRIPTION",
        path: "description",
        tab: "stage",
        message: "Description is required.",
      });
    } else if (enc.description.length > DESCRIPTION_SOFT_MAX) {
      warnings.push({
        code: "DESCRIPTION_LONG",
        path: "description",
        tab: "stage",
        message: `Description is ${enc.description.length}/${DESCRIPTION_SOFT_MAX} chars (may truncate in-game).`,
      });
    }
    if (!enc.query?.trim()) {
      warnings.push({
        code: "EMPTY_QUERY",
        path: "query",
        tab: "stage",
        message: 'Choice query prompt is blank — defaults to "What will you do?" on save.',
      });
    }
    if (!enc.waveRange || enc.waveRange.min < 1 || enc.waveRange.min > enc.waveRange.max) {
      errors.push({
        code: "INVALID_WAVE_RANGE",
        path: "waveRange",
        tab: "spawn",
        message: "Wave min must be >= 1 and <= max.",
      });
    }
    if (enc.biomeMode === "CUSTOM" && (!enc.biomes || enc.biomes.length === 0)) {
      errors.push({
        code: "EMPTY_CUSTOM_BIOMES",
        path: "biomes",
        tab: "spawn",
        message: "Select at least 1 biome for Custom Biome Mode.",
      });
    }

    // Check impossible weather + biome
    const weathers = [];
    const scanReqs = g => {
      for (const it of g?.items || []) {
        if (it.op && Array.isArray(it.items)) {
          scanReqs(it);
        } else if (it.scope === "scene" && it.kind === "weather") {
          weathers.push(...(it.weathers || []));
        }
      }
    };
    scanReqs(enc.sceneRequirements);
    if (
      enc.biomeMode === "CUSTOM"
      && enc.biomes?.length > 0
      && enc.biomes.every(b => HOT_BIOME_IDS.has(b))
      && weathers.some(w => COLD_WEATHER_IDS.has(w))
    ) {
      warnings.push({
        code: "IMPOSSIBLE_WEATHER_BIOME",
        path: "sceneRequirements",
        tab: "spawn",
        message: "Snow/Hail requirement with only Volcano/Desert/Badlands/Wasteland biomes will almost never spawn.",
      });
    }

    const actors = enc.stage?.actors || [];
    if (actors.length === 0 || actors.length > MAX_ACTORS) {
      errors.push({
        code: "INVALID_ACTOR_COUNT",
        path: "stage.actors",
        tab: "stage",
        message: `Stage needs 1–${MAX_ACTORS} actors.`,
      });
    }
    checkText(enc.title, "title", "stage");
    checkText(enc.description, "description", "stage");
    checkText(enc.query, "query", "stage");
    (enc.introDialogue || []).forEach((b, i) => {
      checkText(b.text, `introDialogue[${i}]`, "stage");
      checkText(b.speaker, `introDialogue[${i}].speaker`, "stage");
    });

    const checkBranch = (branch, path, tab) => {
      if (!branch) {
        return;
      }
      (branch.dialogue || []).forEach((b, i) => checkText(b.text, `${path}.dialogue[${i}]`, tab));
      let hasCost = false;
      let hasHigh = false;
      for (const fx of branch.effects || []) {
        if (
          [
            "takeMoney",
            "damageParty",
            "damageTarget",
            "inflictStatus",
            "removeHeldItem",
            "removePickedPokemon",
          ].includes(fx.kind)
        ) {
          hasCost = true;
        }
        if (
          fx.kind === "grantAbility"
          || fx.kind === "giveVoucher"
          || fx.kind === "giveEgg"
          || fx.kind === "upgradeShiny"
          || fx.kind === "grantKeyItem"
          || fx.kind === "modifyShop"
          || fx.kind === "grantStarterCandy"
          || fx.kind === "clonePartyMon"
          || fx.kind === "fusePickedMons"
          || (fx.kind === "addPokemonToParty" && fx.shiny)
        ) {
          hasHigh = true;
        }
        if (
          (fx.kind === "setRunFlag" || fx.kind === "incRunCounter")
          && (!fx.key || !/^[a-z0-9_.-]{1,48}$/i.test(fx.key))
        ) {
          errors.push({
            code: "INVALID_FLAG_KEY",
            path: `${path}.${fx.kind}`,
            tab,
            message: "Run flag/counter key must be 1–48 alphanumeric/._- chars.",
          });
        }
        if (fx.kind === "showMessage") {
          checkText(fx.text, `${path}.showMessage`, tab);
        }
      }
      if (branch.battle) {
        const b = branch.battle;
        if (b.kind === "CUSTOM_TRAINER" && !b.customTrainerKey) {
          errors.push({
            code: "MISSING_CUSTOM_TRAINER",
            path: `${path}.battle`,
            tab: "battle",
            message: "Custom Trainer battle needs a selected Custom Trainer.",
          });
        } else if (
          ["WILD_SINGLE", "WILD_DOUBLE", "BOSS"].includes(b.kind)
          && !b.twists?.mirrorPlayerParty
          && (!Array.isArray(b.enemies) || b.enemies.length === 0)
        ) {
          errors.push({
            code: "EMPTY_ENEMY_PARTY",
            path: `${path}.battle`,
            tab: "battle",
            message: "Wild/Boss battle requires at least 1 enemy Pokémon.",
          });
        }
        for (const k of ["onWinKO", "onWinCatch", "onLossOrFlee"]) {
          (b[k]?.dialogue || []).forEach((d, i) => checkText(d.text, `${path}.battle.${k}[${i}]`, "battle"));
        }
      }
      const hasHighShop = (branch.rewards?.guaranteedTiers || []).some(t => HIGH_REWARD_TIERS.has(t));
      if (enc.tier === "COMMON" && !branch.battle && !hasCost && (hasHighShop || hasHigh)) {
        warnings.push({
          code: "EV_BALANCE_MISMATCH",
          path,
          tab,
          message:
            "COMMON encounter grants Rogue/Master rewards or ability upgrades for free. Consider raising Tier or adding risk.",
        });
      }
    };

    const checkOutcome = (out, path) => {
      if (!out) {
        errors.push({ code: "MISSING_OUTCOME", path, tab: "choices", message: "Option needs an outcome." });
        return;
      }
      if (out.kind === "DIRECT") {
        checkBranch(out.branch, `${path}.branch`, "choices");
      } else if (out.kind === "WEIGHTED_RNG") {
        const entries = out.entries || [];
        if (entries.length < 2) {
          errors.push({
            code: "RNG_MIN_ENTRIES",
            path,
            tab: "choices",
            message: "Weighted RNG needs at least 2 entries.",
          });
        }
        const sum = entries.reduce((s, e) => s + (Number(e.weight) || 0), 0);
        if (Math.round(sum) !== 100) {
          errors.push({
            code: "RNG_WEIGHT_SUM",
            path,
            tab: "choices",
            message: `Weighted RNG weights sum to ${sum}% (must be 100%).`,
          });
        }
        entries.forEach((e, i) => checkBranch(e.branch, `${path}.entries[${i}]`, "choices"));
      } else if (out.kind === "SUB_CHOICE") {
        checkText(out.prompt, `${path}.prompt`, "choices");
        if ((out.maxDepth || 3) > MAX_SUB_CHOICE_DEPTH) {
          errors.push({
            code: "SUB_CHOICE_DEPTH",
            path,
            tab: "choices",
            message: `Sub-choice maxDepth cannot exceed ${MAX_SUB_CHOICE_DEPTH}.`,
          });
        }
        const choices = out.choices || [];
        if (choices.length < MIN_OPTIONS || choices.length > MAX_OPTIONS) {
          errors.push({ code: "SUB_CHOICE_COUNT", path, tab: "choices", message: "Sub-choice needs 2–4 choices." });
        }
        if (choices.length > 0 && choices.every(c => c.continueLoop)) {
          warnings.push({
            code: "SUB_CHOICE_NO_EXIT",
            path,
            tab: "choices",
            message: "All sub-choices loop; add an explicit exit option.",
          });
        }
        choices.forEach((c, i) => checkBranch(c.resolution, `${path}.choices[${i}]`, "choices"));
      }
    };

    const opts = enc.options || [];
    if (opts.length < MIN_OPTIONS || opts.length > MAX_OPTIONS) {
      errors.push({
        code: "INVALID_OPTION_COUNT",
        path: "options",
        tab: "choices",
        message: `Encounter needs ${MIN_OPTIONS}–${MAX_OPTIONS} options.`,
      });
    } else {
      let reachable = 0;
      opts.forEach((o, i) => {
        if (!o.label?.trim()) {
          errors.push({
            code: "EMPTY_OPTION_LABEL",
            path: `options[${i}]`,
            tab: "choices",
            message: `Option #${i + 1} needs a label.`,
          });
        } else if (o.label.length > LABEL_SOFT_MAX) {
          warnings.push({
            code: "OPTION_LABEL_LONG",
            path: `options[${i}]`,
            tab: "choices",
            message: `Option #${i + 1} label is ${o.label.length}/${LABEL_SOFT_MAX} chars.`,
          });
        }
        checkText(o.label, `options[${i}].label`, "choices");
        checkOutcome(o.outcome, `options[${i}].outcome`);
        if (o.specialOutcome) {
          checkOutcome(o.specialOutcome, `options[${i}].specialOutcome`);
        }
        if (optionCanAlwaysBeSelected(o)) {
          reachable++;
        }
      });
      if (reachable === 0) {
        errors.push({
          code: "SOFT_LOCK_NO_FALLBACK",
          path: "options",
          tab: "choices",
          message:
            "Soft-lock risk: every option can be locked/blocked when the player has 0₽ or lacks a party match. Add an unconditioned fallback (e.g. Leave).",
        });
      }
    }

    return { ok: errors.length === 0, errors, warnings };
  }

  // -------------------------------------------------------------------------
  // Curated 8-Archetype Vault (100% valid, ready to clone & customize)
  // -------------------------------------------------------------------------

  const ARCHETYPES = [
    {
      key: "shrine-1v1-trial",
      category: "Trial & Boss",
      badge: "1v1 + Innate Unlock",
      summary: "Pick one party Pokémon to duel a 3-bar Boss 1v1 (non-lethal). Victory unlocks all dormant ER innates.",
      blueprint: {
        title: "Altar of Awakening",
        description: "An emerald monolith pulses in {{biomeName}}. Step forth alone to awaken dormant power.",
        query: "Will you answer the monolith's challenge?",
        tier: "ULTRA",
        weightMultiplier: 1,
        waveRange: { min: 25, max: 165 },
        maxPerRun: 1,
        biomeMode: "CUSTOM",
        biomes: [29, 22], // TEMPLE, RUINS
        stage: {
          previewBiome: 29,
          introCue: "CRY_FIRST_MON",
          autoHideIntroVisuals: true,
          actors: [{ id: "guardian", kind: "species", speciesId: 151, x: 0, y: -6, scale: 1.25, hasShadow: true }],
        },
        introDialogue: [{ speaker: "Ancient Monolith", text: "Only a lone champion may awaken what sleeps within." }],
        variables: [],
        options: [
          {
            id: "opt-trial",
            mode: "DEFAULT",
            label: "Accept the 1v1 Trial",
            tooltipMode: "AUTO",
            picker: { kind: "PICK_PARTY_MON", prompt: "Choose your champion." },
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "{{chosenMon}} steps into the glowing circle alone!" }],
                battle: {
                  kind: "BOSS",
                  enemies: [{ speciesId: 151, isBoss: true, bossSegments: 3, omniBoost: 1, levelOffset: 2 }],
                  twists: { oneVsOneTrial: true, nonLethalSpar: true, catchAllowed: false, fleeAllowed: false },
                  onWinKO: {
                    dialogue: [{ text: "Emerald fire surges through {{chosenMon}} — all Innates awakened!" }],
                    effects: [{ kind: "grantAbility", target: "PICKED", abilityId: 0, slot: "UNLOCK_ALL_INNATES" }],
                    rewards: { guaranteedTiers: ["ULTRA"], fillRemaining: true },
                  },
                  onLossOrFlee: {
                    dialogue: [{ text: "The monolith gently restores {{chosenMon}}. Return when stronger." }],
                    effects: [{ kind: "healTarget", target: "PICKED", percent: 50, cureStatus: true }],
                  },
                },
              },
            },
          },
          {
            id: "opt-pray",
            mode: "DEFAULT",
            label: "Meditate Briefly",
            tooltipMode: "AUTO",
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "A calm resonance steadies your team." }],
                effects: [{ kind: "healParty", percent: 35, cureStatus: true }],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Leave Respectfully",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "shady-relic-dealer",
      category: "Merchant",
      badge: "Rolled Fee + Gold Special",
      summary:
        "Wave-scaled fee & rolled item. Buy it cleanly, intimidate the dealer with a Gold Special, or walk away.",
      blueprint: {
        title: "The Velvet Peddler",
        description:
          "A cloaked merchant beckons from the shadows of {{biomeName}}, displaying {{offerItem}} for {{fee}}.",
        query: "How do you deal with the merchant?",
        tier: "GREAT",
        weightMultiplier: 1,
        waveRange: { min: 15, max: 170 },
        maxPerRun: 2,
        biomeMode: "CIVILIZATION",
        stage: {
          previewBiome: 4,
          introCue: "EXCLAMATION",
          autoHideIntroVisuals: true,
          actors: [
            { id: "dealer", kind: "trainer", trainerType: 34, x: -24, y: 0, scale: 1, hasShadow: true },
            { id: "merch", kind: "item", varRef: "offerItem", x: 30, y: 8, scale: 1.2, hasShadow: true },
          ],
        },
        introDialogue: [
          { speaker: "Velvet Peddler", text: "Psst! One {{offerItem}}, fresh off the caravan. Only {{fee}}." },
        ],
        variables: [
          { name: "fee", kind: "waveMoney", multiplier: 1.8, minAmount: 600 },
          {
            name: "offerItem",
            kind: "rolledItem",
            source: "POOL",
            itemPool: ["LEFTOVERS", "FOCUS_BAND", "SOUL_DEW", "QUICK_CLAW", "SHELL_BELL"],
          },
        ],
        options: [
          {
            id: "opt-buy",
            mode: "DISABLED_OR_DEFAULT",
            label: "Buy {{offerItem}} ({{fee}})",
            tooltipMode: "AUTO",
            disabledTooltip: "Not enough money ({{fee}} needed)",
            primaryRequirements: { op: "AND", items: [{ scope: "scene", kind: "money", varRef: "fee" }] },
            picker: { kind: "PAY_MONEY", varRef: "fee" },
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ speaker: "Velvet Peddler", text: "Pleasure doing business!" }],
                effects: [{ kind: "giveHeldItem", target: "LEAD", itemVarRef: "offerItem", count: 1 }],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-intimidate",
            mode: "DEFAULT_OR_SPECIAL",
            label: "Haggle Aggressively",
            tooltipMode: "AUTO",
            specialRequirements: {
              op: "AND",
              items: [{ scope: "party", kind: "moveGroup", group: "EXTORTION_ABILITIES" }],
            },
            outcome: {
              kind: "WEIGHTED_RNG",
              entries: [
                {
                  id: "haggle-ok",
                  label: "Free Discount",
                  weight: 50,
                  branch: {
                    dialogue: [{ speaker: "Velvet Peddler", text: "Fine, fine! Take a little gold and leave me be!" }],
                    effects: [{ kind: "giveMoney", waveMultiplier: 1.2 }],
                    leaveWithoutBattle: true,
                  },
                },
                {
                  id: "haggle-fight",
                  label: "Bodyguard Ambush",
                  weight: 50,
                  branch: {
                    dialogue: [{ speaker: "Velvet Peddler", text: "Guards! Teach this punk manners!" }],
                    battle: {
                      kind: "TRAINER",
                      trainerType: 34,
                      enemies: [
                        { speciesId: 430, levelOffset: 1 },
                        { speciesId: 571, levelOffset: 1 },
                      ],
                      onWinKO: { rewards: { guaranteedItemVarRefs: ["offerItem"], fillRemaining: true } },
                    },
                  },
                },
              ],
            },
            specialOutcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [
                  {
                    speaker: "Velvet Peddler",
                    text: "Whoa—keep that terrifying aura away! Just take {{offerItem}} for free!",
                  },
                ],
                effects: [{ kind: "giveHeldItem", target: "LEAD", itemVarRef: "offerItem", count: 1 }],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Walk Away",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "push-your-luck-chest",
      category: "Push-Your-Luck",
      badge: "Sub-Choice Loop + RNG",
      summary: "Keep reaching into a cursed vault for scaling rewards — each pull risks waking the Mimic guardian.",
      blueprint: {
        title: "The Gilded Sarcophagus",
        description: "A jewel-encrusted chest hums ominously in {{biomeName}}. Something stirs beneath the gold.",
        query: "Dare you open the sarcophagus?",
        tier: "GREAT",
        weightMultiplier: 1,
        waveRange: { min: 15, max: 165 },
        maxPerRun: 2,
        biomeMode: "ANY",
        stage: {
          previewBiome: 22,
          introCue: "NONE",
          autoHideIntroVisuals: true,
          actors: [{ id: "chest", kind: "species", speciesId: 999, x: 0, y: 0, scale: 1.15, hasShadow: true }],
        },
        introDialogue: [{ text: "Coins spill from a crack in the ancient sarcophagus..." }],
        variables: [{ name: "haul", kind: "waveMoney", multiplier: 1.4, minAmount: 400 }],
        options: [
          {
            id: "opt-dig",
            mode: "DEFAULT",
            label: "Reach Inside",
            tooltipMode: "AUTO",
            outcome: {
              kind: "SUB_CHOICE",
              prompt: "You grab a handful of treasure! Reach deeper?",
              maxDepth: 4,
              choices: [
                {
                  label: "Grab More Gold (+{{haul}})",
                  tooltip: "(+) Gain {{haul}}\n(-) Party takes 15% recoil",
                  continueLoop: true,
                  resolution: {
                    dialogue: [{ text: "A cold curse nips your fingers as you pocket {{haul}}!" }],
                    effects: [
                      { kind: "giveMoney", varRef: "haul" },
                      { kind: "damageParty", percent: 15, canFaint: false },
                    ],
                  },
                },
                {
                  label: "Pry Open the Core!",
                  tooltip: "(-) Boss Mimic Battle\n(+) Rogue Tier Rewards",
                  continueLoop: false,
                  resolution: {
                    dialogue: [{ text: "The sarcophagus snaps open in fury!" }],
                    battle: {
                      kind: "BOSS",
                      enemies: [{ speciesId: 1000, isBoss: true, bossSegments: 3, omniBoost: 1 }],
                      twists: { catchAllowed: true, fleeAllowed: true },
                      onWinKO: { rewards: { guaranteedTiers: ["ROGUE"], fillRemaining: true } },
                    },
                  },
                },
                {
                  label: "Quit While Ahead",
                  tooltip: "Leave safely with your haul",
                  continueLoop: false,
                  resolution: { leaveWithoutBattle: true },
                },
              ],
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Leave It Sealed",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "ambush-split-catch-ko",
      category: "Wild Boss",
      badge: "Split Catch vs KO",
      summary: "Face a storm-charged wild Boss. Catching it vs knocking it out triggers different dialogue & rewards.",
      blueprint: {
        title: "Tempest Roost",
        description: "Crackling thunder surrounds a fierce {{bossMon}} perched above {{biomeName}}!",
        query: "How do you approach the apex Pokémon?",
        tier: "ULTRA",
        weightMultiplier: 1,
        waveRange: { min: 30, max: 170 },
        maxPerRun: 1,
        biomeMode: "NON_EXTREME",
        stage: {
          previewBiome: 11,
          introCue: "CRY_FIRST_MON",
          autoHideIntroVisuals: true,
          actors: [
            {
              id: "boss",
              kind: "species",
              speciesId: 145,
              varRef: "bossMon",
              x: 0,
              y: -8,
              scale: 1.35,
              hasShadow: true,
            },
          ],
        },
        introDialogue: [{ text: "Static electricity makes the air crackle as {{bossMon}} locks eyes with you!" }],
        variables: [
          { name: "bossMon", kind: "rolledPokemon", source: "STARTER_COST", minCost: 5, maxCost: 7, shinyChance: 0.1 },
        ],
        options: [
          {
            id: "opt-fight",
            mode: "DEFAULT",
            label: "Challenge {{bossMon}}",
            tooltipMode: "AUTO",
            outcome: {
              kind: "DIRECT",
              branch: {
                battle: {
                  kind: "BOSS",
                  enemies: [{ varRef: "bossMon", isBoss: true, bossSegments: 3, omniBoost: 1, levelOffset: 3 }],
                  twists: { weather: 2, terrain: 2, catchAllowed: true, fleeAllowed: true },
                  onWinKO: {
                    dialogue: [{ text: "{{bossMon}} flees into the clouds, leaving rare treasures behind!" }],
                    rewards: { guaranteedTiers: ["ROGUE", "ULTRA"], fillRemaining: true },
                  },
                  onWinCatch: {
                    dialogue: [{ text: "You tamed the storm! {{bossMon}} joins your team at peak vigor!" }],
                    effects: [{ kind: "healParty", percent: 50, cureStatus: true }],
                    rewards: { guaranteedTiers: ["GREAT"], fillRemaining: true },
                  },
                },
              },
            },
          },
          {
            id: "opt-sneak",
            mode: "DEFAULT",
            label: "Slip Past Quietly",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "ability-innate-grafter",
      category: "Roguelike Tradeoff",
      badge: "Ability / Innate Graft",
      summary:
        "Sacrifice party HP & gold to graft a powerful ability (including Ability Studio customs) onto a chosen mon.",
      blueprint: {
        title: "The Splicer's Crucible",
        description: "A strange alchemist offers to rewrite {{leadMon}}'s essence for a steep blood-and-gold price.",
        query: "Will you step into the crucible?",
        tier: "ROGUE",
        weightMultiplier: 1,
        waveRange: { min: 35, max: 165 },
        maxPerRun: 1,
        biomeMode: "ANY",
        stage: {
          previewBiome: 41,
          introCue: "EXCLAMATION",
          autoHideIntroVisuals: true,
          actors: [{ id: "sci", kind: "trainer", trainerType: 38, x: 0, y: 0, scale: 1.05, hasShadow: true }],
        },
        introDialogue: [
          {
            speaker: "Crucible Alchemist",
            text: "One spark of genius, one drop of endurance. Who shall evolve beyond nature?",
          },
        ],
        variables: [{ name: "price", kind: "waveMoney", multiplier: 2.0, minAmount: 1000 }],
        options: [
          {
            id: "opt-graft",
            mode: "DISABLED_OR_DEFAULT",
            label: "Graft Innate ({{price}} + 35% HP)",
            tooltipMode: "AUTO",
            disabledTooltip: "Requires {{price}}",
            primaryRequirements: { op: "AND", items: [{ scope: "scene", kind: "money", varRef: "price" }] },
            picker: { kind: "PICK_PARTY_MON", prompt: "Choose a Pokémon to infuse." },
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ speaker: "Crucible Alchemist", text: "Behold! {{chosenMon}}'s inner trait burns anew!" }],
                effects: [
                  { kind: "takeMoney", varRef: "price" },
                  { kind: "damageParty", percent: 35, canFaint: false },
                  { kind: "grantAbility", target: "PICKED", abilityId: 90, slot: "INNATE_1" },
                ],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-iv",
            mode: "DEFAULT",
            label: "Temper Stats Instead (-20% HP)",
            tooltipMode: "AUTO",
            picker: { kind: "PICK_PARTY_MON", prompt: "Choose a Pokémon to temper." },
            outcome: {
              kind: "DIRECT",
              branch: {
                effects: [
                  { kind: "damageTarget", target: "PICKED", percent: 20, canFaint: false },
                  { kind: "boostIVs", target: "PICKED", amount: 6 },
                ],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Decline the Experiment",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "non-lethal-mentor-spar",
      category: "Trainer Duel",
      badge: "Trick Room + Non-Lethal",
      summary: "Spar with a veteran master under Trick Room! Victory pays big; losing won't end your run.",
      blueprint: {
        title: "Dojo of Reversal",
        description: "A grandmaster bows in {{biomeName}}, challenging your squad to a friendly Trick Room bout.",
        query: "Accept the grandmaster's sparring match?",
        tier: "GREAT",
        weightMultiplier: 1,
        waveRange: { min: 20, max: 165 },
        maxPerRun: 1,
        biomeMode: "HUMAN_TRANSITABLE",
        stage: {
          previewBiome: 20,
          introCue: "EXCLAMATION",
          autoHideIntroVisuals: true,
          actors: [{ id: "master", kind: "trainer", trainerType: 6, x: 0, y: 0, scale: 1.05, hasShadow: true }],
        },
        introDialogue: [
          {
            speaker: "Dojo Grandmaster",
            text: "Speed means nothing here! Show me your resolve — defeat carries no shame.",
          },
        ],
        variables: [],
        options: [
          {
            id: "opt-spar",
            mode: "DEFAULT",
            label: "Accept Trick Room Spar",
            tooltipMode: "AUTO",
            outcome: {
              kind: "DIRECT",
              branch: {
                battle: {
                  kind: "TRAINER",
                  trainerType: 6,
                  enemies: [
                    { speciesId: 297, levelOffset: 1 },
                    { speciesId: 477, levelOffset: 1 },
                  ],
                  twists: {
                    arenaTags: [{ tag: "TRICK_ROOM", side: "BOTH", turns: 8 }],
                    nonLethalSpar: true,
                    catchAllowed: false,
                    fleeAllowed: false,
                  },
                  onWinKO: {
                    dialogue: [
                      { speaker: "Dojo Grandmaster", text: "Splendid footwork! Take this prize and my respect." },
                    ],
                    effects: [{ kind: "grantExp", target: "ALL_PARTY", baseExp: 250 }],
                    rewards: { guaranteedTiers: ["ULTRA"], fillRemaining: true },
                  },
                  onLossOrFlee: {
                    dialogue: [{ speaker: "Dojo Grandmaster", text: "A valiant lesson! Rest up and grow stronger." }],
                    effects: [
                      { kind: "healParty", percent: 100, cureStatus: true, reviveFainted: true },
                      { kind: "changeFriendship", target: "ALL_PARTY", delta: 15 },
                    ],
                  },
                },
              },
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Bow and Depart",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "rift-biome-warper",
      category: "World & Exploration",
      badge: "Biome Warp",
      summary: "Step through a dimensional rift to warp directly to a rare biome, or siphon its energy for loot.",
      blueprint: {
        title: "Astral Waygate",
        description: "A shimmering fissure tears open across {{biomeName}}, revealing distant starlight beyond.",
        query: "What will you do with the Astral Waygate?",
        tier: "ULTRA",
        weightMultiplier: 1,
        waveRange: { min: 20, max: 160 },
        maxPerRun: 1,
        biomeMode: "ANY",
        stage: {
          previewBiome: 25,
          introCue: "CRY_FIRST_MON",
          autoHideIntroVisuals: true,
          actors: [{ id: "rift", kind: "species", speciesId: 720, x: 0, y: -10, scale: 1.2, hasShadow: true }],
        },
        introDialogue: [{ text: "Starlight pours through the swirling ring, humming with cosmic pull..." }],
        variables: [],
        options: [
          {
            id: "opt-warp-space",
            mode: "DEFAULT",
            label: "Step Through → Space",
            tooltipMode: "AUTO",
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "Gravity melts away as your team emerges among the stars!" }],
                effects: [{ kind: "warpNextBiome", biomeId: 25 }],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-siphon",
            mode: "DEFAULT",
            label: "Siphon Starlight",
            tooltipMode: "AUTO",
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "The gate collapses into a shower of gleaming relics." }],
                rewards: { guaranteedTiers: ["GREAT", "ULTRA"], fillRemaining: true },
              },
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Step Back Safely",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "wounded-straggler-rescue",
      category: "Gift & Party Check",
      badge: "Party Check + Recruit",
      summary: "Spot a lost rolled Pokémon. Pay to nurse it back, charm it for free with Charming Moves, or pass by.",
      blueprint: {
        title: "Stranded Wanderer",
        description: "A weary {{strayMon}} shivers beside the trail in {{biomeName}}, watching {{leadMon}} cautiously.",
        query: "How will you help the stranded Pokémon?",
        tier: "COMMON",
        weightMultiplier: 1,
        waveRange: { min: 11, max: 140 },
        maxPerRun: 2,
        biomeMode: "NON_EXTREME",
        stage: {
          previewBiome: 5,
          introCue: "CRY_FIRST_MON",
          autoHideIntroVisuals: true,
          actors: [
            { id: "stray", kind: "species", speciesId: 133, varRef: "strayMon", x: 0, y: 4, scale: 1, hasShadow: true },
          ],
        },
        introDialogue: [{ text: "The injured {{strayMon}} lets out a quiet cry..." }],
        variables: [
          {
            name: "strayMon",
            kind: "rolledPokemon",
            source: "STARTER_COST",
            minCost: 2,
            maxCost: 4,
            shinyChance: 0.08,
          },
          { name: "medCost", kind: "waveMoney", multiplier: 0.8, minAmount: 250 },
        ],
        options: [
          {
            id: "opt-charm",
            mode: "DEFAULT_OR_SPECIAL",
            label: "Soothe & Offer Shelter",
            tooltipMode: "AUTO",
            specialRequirements: { op: "AND", items: [{ scope: "party", kind: "moveGroup", group: "CHARMING_MOVES" }] },
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "{{strayMon}} trusts your gentle approach and drops a thank-you gift!" }],
                effects: [{ kind: "changeFriendship", target: "ALL_PARTY", delta: 10 }],
                rewards: { guaranteedTiers: ["GREAT"], fillRemaining: true },
              },
            },
            specialOutcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "Your soothing aura wins {{strayMon}}'s heart instantly — it joins your party!" }],
                effects: [{ kind: "addPokemonToParty", varRef: "strayMon", levelOffset: 0 }],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-buy-meds",
            mode: "DISABLED_OR_DEFAULT",
            label: "Treat Its Wounds ({{medCost}})",
            tooltipMode: "AUTO",
            disabledTooltip: "Need {{medCost}} for medicine",
            primaryRequirements: { op: "AND", items: [{ scope: "scene", kind: "money", varRef: "medCost" }] },
            picker: { kind: "PAY_MONEY", varRef: "medCost" },
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "Restored to full strength, {{strayMon}} eagerly hops into your Poké Ball!" }],
                effects: [{ kind: "addPokemonToParty", varRef: "strayMon", levelOffset: 1 }],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Leave Food and Go",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "eclipse-aura-titan",
      category: "Cross-Studio Boss",
      badge: "V2 Battle Auras + Voucher",
      summary:
        "Confront a crimson-tinted Eclipse Boss wielding custom V2 Battle Rules (turn-end Speed surge + Inverse Room) for a Voucher Plus.",
      blueprint: {
        title: "Crimson Eclipse Altar",
        description:
          "A blood-red aura bends gravity in {{biomeName}}. An ancient Darkrai awakens beneath an inverted sky.",
        query: "Will you challenge the Eclipse?",
        tier: "ROGUE",
        weightMultiplier: 0.75,
        waveRange: { min: 40, max: 180 },
        maxPerRun: 1,
        biomeMode: "ANY",
        stage: {
          previewBiome: 28,
          bgm: "battle_legendary",
          stageTint: "#4a0e2e",
          ambientVfx: { animSourceMoveId: 464, recolor: { hueShift: 45, tintHex: "#ff3366" } },
          introCue: "CRY_FIRST_MON",
          autoHideIntroVisuals: true,
          actors: [{ id: "titan", kind: "species", speciesId: 491, x: 0, y: -4, scale: 1.35, hasShadow: true }],
        },
        introDialogue: [
          { speaker: "Eclipse Titan", text: "Under the Inverted Moon, the swift devour the hesitant..." },
        ],
        variables: [],
        options: [
          {
            id: "opt-challenge",
            mode: "DEFAULT",
            label: "Challenge Under Eclipse",
            tooltipMode: "AUTO",
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "The altar ignites! Custom Eclipse Battle Rules warp the arena!" }],
                battle: {
                  kind: "BOSS",
                  enemies: [{ speciesId: 491, isBoss: true, bossSegments: 4, levelOffset: 3, omniBoost: 1 }],
                  twists: {
                    catchAllowed: false,
                    fleeAllowed: false,
                    arenaTags: [{ tag: "INVERSE_ROOM", side: "BOTH", turns: 5 }],
                    battleAuras: [
                      {
                        name: "Eclipse Acceleration",
                        description: "The boss gains +1 Speed at the end of every turn.",
                        target: "enemy-side",
                        duration: "rest-of-battle",
                        rules: [
                          {
                            key: "eclipse-speed-surge",
                            when: { block: "event.end-of-turn" },
                            if: [],
                            do: [{ block: "effect.stat-stages", params: { target: "me", stats: "Speed", stages: 1 } }],
                            chance: 100,
                          },
                        ],
                      },
                      {
                        name: "Lunar Resurgence",
                        description: "When the boss lands a damaging hit, it drains 20% of the damage as HP.",
                        target: "enemy-side",
                        duration: "rest-of-battle",
                        rules: [
                          {
                            key: "lunar-resurgence-drain",
                            when: { block: "event.after-my-hit" },
                            if: [{ block: "move.damaging" }],
                            do: [{ block: "effect.drain", params: { percent: 20 } }],
                            chance: 100,
                          },
                        ],
                      },
                    ],
                  },
                  onWinKO: {
                    dialogue: [{ text: "The crimson moon shatters, leaving behind a radiant Voucher!" }],
                    effects: [
                      { kind: "giveVoucher", voucherType: "PLUS", amount: 1 },
                      { kind: "setRunFlag", key: "eclipse.vanquished", value: true },
                    ],
                    rewards: { guaranteedTiers: ["ROGUE"], fillRemaining: true },
                  },
                },
              },
            },
          },
          {
            id: "opt-channel",
            mode: "DEFAULT_OR_SPECIAL",
            label: "Absorb Eclipse Shard",
            tooltipMode: "AUTO",
            specialRequirements: { op: "AND", items: [{ scope: "party", kind: "type", types: [16] }] },
            picker: { kind: "PICK_PARTY_MON" },
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "Dark energy scars {{chosenMon}}, imbuing it with a Ghost bonus typing!" }],
                effects: [
                  { kind: "damageTarget", target: "PICKED", percent: 35, canFaint: false },
                  { kind: "addBonusType", target: "PICKED", pokemonType: 7 },
                ],
                leaveWithoutBattle: true,
              },
            },
            specialOutcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [
                  { text: "Your Dark-type resonates effortlessly — {{chosenMon}} gains a Ghost 3rd type and +10 IVs!" },
                ],
                effects: [
                  { kind: "addBonusType", target: "PICKED", pokemonType: 7 },
                  { kind: "boostIVs", target: "PICKED", amount: 10 },
                ],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Step Out of the Shadow",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "hall-of-mirrors",
      category: "Mirror & Mutator",
      badge: "Mirror Match + Shiny",
      summary:
        "Face spectral Shiny clones of your own live party in a non-lethal mirror trial to awaken a Shiny Upgrade.",
      blueprint: {
        title: "Hall of Reflections",
        description:
          "A towering crystal mirror stands in {{biomeName}}. Inside it, {{leadMon}}'s reflection smirks back.",
        query: "Will you step through the glass?",
        tier: "ULTRA",
        weightMultiplier: 0.85,
        waveRange: { min: 25, max: 165 },
        maxPerRun: 1,
        biomeMode: "ANY",
        stage: {
          previewBiome: 25,
          bgm: "mystery_encounter_mysterious",
          stageTint: "#1b2a52",
          introCue: "EXCLAMATION",
          autoHideIntroVisuals: true,
          actors: [
            { id: "mirror", kind: "species", speciesId: 202, x: 0, y: 2, scale: 1.15, isShiny: true, hasShadow: true },
          ],
        },
        introDialogue: [{ text: "The glass ripples as spectral versions of your entire team step out!" }],
        variables: [],
        options: [
          {
            id: "opt-mirror-duel",
            mode: "DEFAULT",
            label: "Fight Your Shadow Self",
            tooltipMode: "AUTO",
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "Your mirror team steps forward — every move and item mirrored!" }],
                battle: {
                  kind: "BOSS",
                  enemies: [],
                  twists: {
                    mirrorPlayerParty: { levelOffset: 0, omniBoost: 1, copyItems: true, shiny: true },
                    nonLethalSpar: true,
                    catchAllowed: false,
                    fleeAllowed: false,
                  },
                  onWinKO: {
                    dialogue: [{ text: "The glass dissolves into prism dust — your lead awakens as a Radiant Shiny!" }],
                    effects: [
                      { kind: "upgradeShiny", target: "LEAD", variant: 1 },
                      { kind: "healParty", percent: 100, cureStatus: true },
                    ],
                    rewards: { guaranteedTiers: ["ULTRA"], fillRemaining: true },
                  },
                },
              },
            },
          },
          {
            id: "opt-refract-tera",
            mode: "DEFAULT",
            label: "Refract Tera Prism",
            tooltipMode: "AUTO",
            picker: { kind: "PICK_PARTY_MON" },
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "Prismatic light bathes {{chosenMon}}, shifting its Tera Type to Stellar/Fairy!" }],
                effects: [
                  { kind: "changeTeraType", target: "PICKED", teraType: 17 },
                  { kind: "tempBattleBoost", stat: "SPATK", stages: 1, waves: 5 },
                ],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Turn Away Safely",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "syndicate-relic-broker",
      category: "Faction & Rental Trial",
      badge: "Run Flags + Rental Squad",
      summary:
        "Build Syndicate faction reputation across a run, unlock an Epic Egg vault at Rep >= 2, or attempt a Rental Puzzle Trial.",
      blueprint: {
        title: "Syndicate Vault Broker",
        description:
          "A masked broker in {{biomeName}} flashes a silver emblem. Your current standing: {{flag_syndicate_rep}}.",
        query: "How do you deal with the Syndicate?",
        tier: "GREAT",
        weightMultiplier: 1,
        waveRange: { min: 15, max: 165 },
        maxPerRun: 3,
        biomeMode: "ANY",
        stage: {
          previewBiome: 16,
          bgm: "mystery_encounter_fun",
          introCue: "EXCLAMATION",
          autoHideIntroVisuals: true,
          actors: [{ id: "broker", kind: "trainer", trainerType: 34, x: 0, y: 2, scale: 1.05, hasShadow: true }],
        },
        introDialogue: [
          { speaker: "Vault Broker", text: "Earn our trust—or clear our Rental Trial—and the Syndicate vault opens." },
        ],
        variables: [{ name: "bribe", kind: "waveMoney", multiplier: 1.1, minAmount: 400 }],
        options: [
          {
            id: "opt-vault",
            mode: "DEFAULT_OR_SPECIAL",
            label: "Fund Syndicate ({{bribe}})",
            tooltipMode: "AUTO",
            specialRequirements: {
              op: "AND",
              items: [{ scope: "scene", kind: "runCounter", key: "syndicate_rep", op: ">=", value: 2 }],
            },
            picker: { kind: "PAY_MONEY", varRef: "bribe" },
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ speaker: "Vault Broker", text: "Wise investment. Your Syndicate standing rises!" }],
                effects: [
                  { kind: "incRunCounter", key: "syndicate_rep", delta: 1 },
                  { kind: "givePokeballs", ballType: "ROGUE_BALL", amount: 3 },
                ],
                leaveWithoutBattle: true,
              },
            },
            specialOutcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [
                  {
                    speaker: "Vault Broker",
                    text: "An honored Inner Circle partner! Take this Epic Egg on the house.",
                  },
                ],
                effects: [
                  { kind: "incRunCounter", key: "syndicate_rep", delta: 1 },
                  { kind: "giveEgg", tier: "EPIC", count: 1 },
                  { kind: "giveVoucher", voucherType: "REGULAR", amount: 1 },
                ],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-rental-trial",
            mode: "DEFAULT",
            label: "Tactician's Rental Trial",
            tooltipMode: "AUTO",
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [
                  {
                    speaker: "Vault Broker",
                    text: "Your real party is safely stashed. Beat our warden using this preset squad!",
                  },
                ],
                battle: {
                  kind: "BOSS",
                  enemies: [{ speciesId: 376, isBoss: true, bossSegments: 3, levelOffset: 0 }],
                  twists: {
                    rentalParty: [
                      { speciesId: 212, levelOffset: 0, moveIds: [418, 404, 14, 355] },
                      { speciesId: 94, levelOffset: 0, moveIds: [247, 188, 261, 194] },
                    ],
                    nonLethalSpar: true,
                    catchAllowed: false,
                    fleeAllowed: false,
                  },
                  onWinKO: {
                    dialogue: [
                      {
                        speaker: "Vault Broker",
                        text: "Brilliant command! Your real team is returned—with a Syndicate Egg!",
                      },
                    ],
                    effects: [
                      { kind: "incRunCounter", key: "syndicate_rep", delta: 2 },
                      { kind: "giveEgg", tier: "RARE", count: 1 },
                    ],
                    rewards: { guaranteedTiers: ["ULTRA"], fillRemaining: true },
                  },
                },
              },
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Walk Away",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "crimson-gauntlet-citadel",
      category: "Multi-Round Gauntlet",
      badge: "2-Round Boss + Shop Upgrade",
      summary:
        "Guaranteed milestone wave gauntlet: defeat the Vanguard, heal 50%, then topple the V2-Aura Citadel Boss for a permanent Extra Shop Slot.",
      blueprint: {
        title: "Citadel Trial Gauntlet",
        description: "The gates of the Obsidian Citadel slam shut in {{biomeName}}. A two-stage boss trial awaits!",
        query: "Will you enter the Gauntlet?",
        tier: "ROGUE",
        weightMultiplier: 1.5,
        waveRange: { min: 45, max: 165 },
        exactWaves: [55, 115],
        guaranteedOnExactWaves: true,
        maxPerRun: 1,
        biomeMode: "CUSTOM",
        biomes: [18, 22, 25],
        stage: {
          previewBiome: 18,
          bgm: "battle_boss",
          stageTint: "#3a0b24",
          introCue: "EXCLAMATION",
          autoHideIntroVisuals: true,
          actors: [{ id: "warden", kind: "species", speciesId: 487, x: 0, y: -4, scale: 1.3, hasShadow: true }],
        },
        introDialogue: [
          { speaker: "Citadel Warden", text: "Survive two back-to-back trials and the Citadel's vault is yours!" },
        ],
        variables: [],
        options: [
          {
            id: "opt-gauntlet",
            mode: "DEFAULT",
            label: "Enter 2-Round Gauntlet",
            tooltipMode: "AUTO",
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "Round 1: The Vanguard steps onto the volcanic dais!" }],
                battle: {
                  kind: "WILD_DOUBLE",
                  enemies: [
                    { speciesId: 229, levelOffset: 0 },
                    { speciesId: 94, levelOffset: 0 },
                  ],
                  twists: { catchAllowed: false, fleeAllowed: false },
                  gauntlet: [
                    {
                      label: "Round 2: Citadel Sovereign",
                      introDialogue: [
                        { speaker: "Citadel Sovereign", text: "Impressive! Now face the true master of the Citadel!" },
                      ],
                      healBetweenRoundsPercent: 50,
                      cureStatusBetweenRounds: true,
                      kind: "BOSS",
                      enemies: [{ speciesId: 487, isBoss: true, bossSegments: 4, levelOffset: 2 }],
                      battleAuras: [
                        {
                          name: "Citadel Momentum",
                          description: "Boss gains +1 Speed at the end of every turn.",
                          target: "enemy-side",
                          duration: "rest-of-battle",
                          rules: [
                            {
                              key: "citadel-momentum",
                              when: { block: "event.end-of-turn" },
                              if: [],
                              do: [
                                { block: "effect.stat-stages", params: { target: "me", stats: "Speed", stages: 1 } },
                              ],
                              chance: 100,
                            },
                          ],
                        },
                      ],
                    },
                  ],
                  onWinKO: {
                    dialogue: [{ text: "The Citadel yields its ultimate blessing — a permanent Extra Shop Slot!" }],
                    effects: [
                      { kind: "modifyShop", extraSlots: 1 },
                      { kind: "grantKeyItem", itemKey: "LOCK_CAPSULE" },
                    ],
                    rewards: { guaranteedTiers: ["ROGUE"], fillRemaining: true },
                  },
                },
              },
            },
          },
          {
            id: "opt-tutor",
            mode: "DEFAULT",
            label: "Consult Citadel Scribe",
            tooltipMode: "AUTO",
            picker: { kind: "PICK_PARTY_MON" },
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [{ text: "The scribe awakens an ancestral Egg Move inside {{chosenMon}}!" }],
                effects: [{ kind: "grantRandomEggMove", target: "PICKED" }],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Retreat From the Gates",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
    {
      key: "phantom-masquerade-vault",
      icon: "🎭",
      tag: "Silhouette + Fusion + Gated Hub",
      name: "Phantom Masquerade Vault",
      blurb:
        "Showcases silhouette unmasking (stageCue REVEAL), chained 2-mon DNA Fusion (secondaryPicker), and a gated Black Market sub-choice hub selling Candy, Vitamins & Chaos!",
      blueprint: {
        schemaVersion: 1,
        slug: "phantom-masquerade-vault",
        title: "Phantom Masquerade Vault",
        description:
          "A blackened silhouette stands before a cracked DNA prism, offering forbidden splices and rare curios.",
        query: "Whose mask will you lift tonight?",
        enabled: false,
        tier: "ROGUE",
        waveRange: { min: 40, max: 165 },
        maxPerRun: 1,
        biomeMode: "CUSTOM",
        biomes: [33, 21],
        variables: [{ name: "tribute", kind: "waveMoney", multiplier: 1.5, roundTo: 100 }],
        stage: {
          previewBiome: 33,
          bgm: "mystery_encounter_weird_dream",
          introCue: "EXCLAMATION",
          stageTint: "#2e1065",
          actors: [
            {
              id: "actor-1",
              kind: "species",
              speciesId: 720,
              x: 0,
              y: -4,
              scale: 1.1,
              hasShadow: true,
              silhouette: true,
            },
          ],
        },
        introDialogue: [{ speaker: "???", text: "A veiled shadow hovers over the fractured vault..." }],
        options: [
          {
            id: "opt-splice",
            mode: "DEFAULT",
            label: "Unmask & Splice Two Allies",
            tooltipMode: "AUTO",
            picker: { kind: "PICK_PARTY_MON" },
            secondaryPicker: { kind: "PICK_PARTY_MON" },
            outcome: {
              kind: "DIRECT",
              branch: {
                dialogue: [
                  { speaker: "Hoopa", text: "The veil falls! Watch as {{chosenMon}} and {{chosenMon2}} merge as one!" },
                ],
                effects: [
                  { kind: "stageCue", action: "REVEAL", actorIndex: 0 },
                  { kind: "stageCue", action: "FLASH_TINT", tintHex: "#a855f7" },
                  { kind: "fusePickedMons" },
                  { kind: "grantStarterCandy", target: "PICKED", amount: 3 },
                ],
                leaveWithoutBattle: true,
              },
            },
          },
          {
            id: "opt-market",
            mode: "DEFAULT",
            label: "Browse Shadow Curios",
            tooltipMode: "AUTO",
            outcome: {
              kind: "SUB_CHOICE",
              prompt: "Choose a curio from the Phantom Vault:",
              maxDepth: 3,
              choices: [
                {
                  id: "sub-candy",
                  label: "Buy Starter Candy ({{tribute}})",
                  tooltip: "(+) +3 Starter Candy & Full PP Restore",
                  disabledTooltip: "Not enough Pokédollars!",
                  requirements: { op: "AND", items: [{ scope: "scene", kind: "money", varRef: "tribute" }] },
                  picker: { kind: "PICK_PARTY_MON" },
                  continueLoop: true,
                  resolution: {
                    dialogue: [{ text: "A violet lozenge melts into {{chosenMon}}, awakening hidden starter power!" }],
                    effects: [
                      { kind: "takeMoney", varRef: "tribute" },
                      { kind: "grantStarterCandy", target: "PICKED", amount: 3 },
                      { kind: "restorePP", target: "PICKED", percent: 100 },
                    ],
                  },
                },
                {
                  id: "sub-vit",
                  label: "Drink Violet Elixir",
                  tooltip: "(+) +2 Sp. Atk Vitamins & Form Shift",
                  picker: { kind: "PICK_PARTY_MON" },
                  continueLoop: true,
                  resolution: {
                    dialogue: [{ text: "{{chosenMon}} surges with arcane Calcium!" }],
                    effects: [
                      { kind: "grantVitamin", target: "PICKED", stat: "SPATK", count: 2 },
                      { kind: "forceFormChange", target: "PICKED" },
                    ],
                  },
                },
                {
                  id: "sub-chaos",
                  label: "Shuffle Party Types",
                  tooltip: "(!) Scramble party types + Rogue Shop",
                  continueLoop: false,
                  resolution: {
                    dialogue: [{ speaker: "Hoopa", text: "Rings spin through your entire team!" }],
                    effects: [
                      { kind: "stageCue", action: "REVEAL", actorIndex: 0 },
                      { kind: "shuffleParty", mode: "TYPES" },
                    ],
                    rewards: { guaranteedTiers: ["ROGUE"], fillRemaining: true, pickCount: 1 },
                  },
                },
                {
                  id: "sub-exit",
                  label: "Step Back Outside",
                  continueLoop: false,
                  resolution: { leaveWithoutBattle: true },
                },
              ],
            },
          },
          {
            id: "opt-leave",
            mode: "DEFAULT",
            label: "Leave the Vault Sealed",
            tooltipMode: "AUTO",
            outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
          },
        ],
      },
    },
  ];

  window.erEncounterCore = {
    ENCOUNTER_ID_MIN,
    ENCOUNTER_ID_MAX,
    DESCRIPTION_SOFT_MAX,
    LABEL_SOFT_MAX,
    ARCHETYPES,
    deriveOptionTooltip,
    interpolateTokens,
    lintEncounter,
  };
})();
