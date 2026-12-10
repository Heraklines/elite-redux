import { globalScene, initGlobalScene } from "#app/global-scene";
import { compileCustomEncounter } from "#data/elite-redux/encounter-studio/compile-custom-encounter";
import type {
  CustomEncounterBlueprint,
  CustomEncountersFile,
} from "#data/elite-redux/encounter-studio/encounter-blueprint";
import { deriveOptionTooltip } from "#data/elite-redux/encounter-studio/encounter-blueprint";
import {
  ensureRuntimeState,
  executeEffects,
  resolveStageSpriteConfigs,
  restoreStashedTrialParty,
} from "#data/elite-redux/encounter-studio/encounter-effects-runtime";
import {
  compileSceneLeaf,
  ExactWaveRequirement,
} from "#data/elite-redux/encounter-studio/encounter-requirements-compiler";
import {
  consumeStagingTestEncounterOverride,
  findGuaranteedExactWaveCustomEncounter,
  getCustomEncounterWeightMultiplier,
  getStagingTestEncounterOverride,
  initCustomEncounters,
  makeCustomEncounterEnumKey,
  resolveCustomEncounterIdBySlug,
  setStagingTestEncounterOverrideForTests,
} from "#data/elite-redux/encounter-studio/init-custom-encounters";
import {
  validateCustomEncountersDelta,
  validateCustomEncountersMap,
  validateEncounterBlueprint,
} from "#data/elite-redux/encounter-studio/validate-encounter";
import { clearAllBattleMoveAuras, getActiveMoveAuras } from "#data/elite-redux/move-studio/move-aura-hook";
import { BiomeId } from "#enums/biome-id";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { MysteryEncounterSaveData } from "#mystery-encounters/mystery-encounter-save-data";
import {
  allMysteryEncounters,
  initMysteryEncounters,
  mysteryEncountersByBiome,
} from "#mystery-encounters/mystery-encounters";
import { getEncounterText, interpolateInlineDialogueTokens } from "#mystery-encounters/utils/encounter-dialogue-utils";
import * as encounterPhaseUtils from "#mystery-encounters/utils/encounter-phase-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

function makeValidBlueprint(overrides: Partial<CustomEncounterBlueprint> = {}): CustomEncounterBlueprint {
  return {
    id: 40001,
    slug: "shrine-of-echoes",
    enabled: true,
    version: 1,
    title: "Shrine of Echoes",
    description: "An ancient emerald altar hums in {{biomeName}}. Offer {{fee}} or face its guardian.",
    query: "How do you answer the shrine?",
    tier: "ULTRA",
    weightMultiplier: 1.5,
    waveRange: { min: 15, max: 160 },
    maxPerRun: 1,
    biomeMode: "CUSTOM",
    biomes: [BiomeId.TEMPLE, BiomeId.RUINS],
    stage: {
      previewBiome: BiomeId.TEMPLE,
      introCue: "CRY_FIRST_MON",
      autoHideIntroVisuals: true,
      actors: [{ id: "a1", kind: "species", speciesId: 151, x: 0, y: 0, scale: 1.2, hasShadow: true }],
    },
    introDialogue: [{ speaker: "Shrine Keeper", text: "Welcome to {{biomeName}}, traveler." }],
    variables: [{ name: "fee", kind: "waveMoney", multiplier: 1.5, minAmount: 500 }],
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
            dialogue: [{ text: "{{chosenMon}} steps onto the stone circle!" }],
            battle: {
              kind: "BOSS",
              enemies: [{ speciesId: 151, isBoss: true, bossSegments: 3, omniBoost: 1 }],
              twists: { oneVsOneTrial: true, nonLethalSpar: true, catchAllowed: false },
              onWinKO: {
                dialogue: [{ text: "The shrine awakens {{chosenMon}}'s dormant power!" }],
                effects: [{ kind: "grantAbility", target: "PICKED", abilityId: 0, slot: "UNLOCK_ALL_INNATES" }],
              },
              onLossOrFlee: {
                dialogue: [{ text: "The shrine spares your fallen champion." }],
              },
            },
          },
        },
      },
      {
        id: "opt-pay",
        mode: "DISABLED_OR_DEFAULT",
        label: "Offer {{fee}}",
        tooltipMode: "AUTO",
        primaryRequirements: {
          op: "AND",
          items: [{ scope: "scene", kind: "money", varRef: "fee" }],
        },
        picker: { kind: "PAY_MONEY", varRef: "fee" },
        outcome: {
          kind: "WEIGHTED_RNG",
          entries: [
            {
              id: "r1",
              label: "Blessing",
              weight: 70,
              branch: {
                effects: [{ kind: "healParty", percent: 100, cureStatus: true }],
                rewards: { guaranteedTiers: ["ULTRA"], fillRemaining: true },
              },
            },
            {
              id: "r2",
              label: "Curse",
              weight: 30,
              branch: {
                effects: [{ kind: "damageParty", percent: 25, canFaint: false }],
              },
            },
          ],
        },
      },
      {
        id: "opt-leave",
        mode: "DEFAULT",
        label: "Leave Quietly",
        tooltipMode: "AUTO",
        outcome: {
          kind: "DIRECT",
          branch: { leaveWithoutBattle: true },
        },
      },
    ],
    ...overrides,
  };
}

describe("Mystery Encounter Studio v1 — Schema, Linter & Tooltips", () => {
  it("accepts a full valid blueprint with zero errors", () => {
    const res = validateEncounterBlueprint(makeValidBlueprint());
    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it("allows blank choice query prompt with non-blocking warning and runtime fallback", () => {
    const bp = makeValidBlueprint({ query: "   " });
    const res = validateEncounterBlueprint(bp);
    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.warnings.some(w => w.code === "EMPTY_QUERY")).toBe(true);
    const compiled = compileCustomEncounter(bp);
    expect(compiled.dialogue.encounterOptionsDialogue?.query).toBe("What will you do?");
  });

  it("rejects IDs outside reserved range 40000..49999", () => {
    const low = validateEncounterBlueprint(makeValidBlueprint({ id: 39999 }));
    const high = validateEncounterBlueprint(makeValidBlueprint({ id: 50000 }));
    expect(low.ok).toBe(false);
    expect(low.errors.some(e => e.code === "INVALID_ID")).toBe(true);
    expect(high.ok).toBe(false);
    expect(high.errors.some(e => e.code === "INVALID_ID")).toBe(true);
  });

  it("catches soft-lock when every option can be disabled or blocked for a 0-money player", () => {
    const locked = makeValidBlueprint({
      options: [
        {
          id: "only-paid-1",
          mode: "DISABLED_OR_DEFAULT",
          label: "Pay Fee",
          tooltipMode: "AUTO",
          primaryRequirements: { op: "AND", items: [{ scope: "scene", kind: "money", varRef: "fee" }] },
          picker: { kind: "PAY_MONEY", varRef: "fee" },
          outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
        },
        {
          id: "only-paid-2",
          mode: "DEFAULT",
          label: "Give Held Item",
          tooltipMode: "AUTO",
          picker: { kind: "PICK_HELD_ITEM" },
          outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
        },
      ],
    });
    const res = validateEncounterBlueprint(locked);
    expect(res.ok).toBe(false);
    expect(res.errors.some(e => e.code === "SOFT_LOCK_NO_FALLBACK")).toBe(true);
  });

  it("catches unknown dialogue tokens, bad RNG sums, and sub-choice depth > 5", () => {
    const bad = makeValidBlueprint({
      description: "Meet {{nonExistentToken}} in {{biomeName}}",
      options: [
        {
          id: "rng",
          mode: "DEFAULT",
          label: "Roll",
          tooltipMode: "AUTO",
          outcome: {
            kind: "WEIGHTED_RNG",
            entries: [
              { id: "a", label: "A", weight: 50, branch: { leaveWithoutBattle: true } },
              { id: "b", label: "B", weight: 30, branch: { leaveWithoutBattle: true } },
            ],
          },
        },
        {
          id: "sub",
          mode: "DEFAULT",
          label: "Dig Deeper",
          tooltipMode: "AUTO",
          outcome: {
            kind: "SUB_CHOICE",
            prompt: "Keep digging?",
            maxDepth: 9,
            choices: [
              { label: "Dig", continueLoop: true, resolution: { leaveWithoutBattle: false } },
              { label: "Stop", resolution: { leaveWithoutBattle: true } },
            ],
          },
        },
      ],
    });
    const res = validateEncounterBlueprint(bad);
    expect(res.ok).toBe(false);
    const codes = new Set(res.errors.map(e => e.code));
    expect(codes.has("UNKNOWN_TOKEN")).toBe(true);
    expect(codes.has("RNG_WEIGHT_SUM")).toBe(true);
    expect(codes.has("SUB_CHOICE_DEPTH")).toBe(true);
  });

  it("warns on Snow + Volcano impossible climate, >140-char description, and COMMON free Master reward", () => {
    const warnBp = makeValidBlueprint({
      tier: "COMMON",
      description: "A".repeat(165),
      biomeMode: "CUSTOM",
      biomes: [BiomeId.VOLCANO],
      sceneRequirements: { op: "AND", items: [{ scope: "scene", kind: "weather", weathers: [4] }] },
      options: [
        {
          id: "free-master",
          mode: "DEFAULT",
          label: "Take Free Relic",
          tooltipMode: "AUTO",
          outcome: {
            kind: "DIRECT",
            branch: { rewards: { guaranteedTiers: ["MASTER"] } },
          },
        },
        {
          id: "leave",
          mode: "DEFAULT",
          label: "Leave",
          tooltipMode: "AUTO",
          outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
        },
      ],
    });
    const res = validateEncounterBlueprint(warnBp);
    expect(res.ok).toBe(true);
    const warnCodes = new Set(res.warnings.map(w => w.code));
    expect(warnCodes.has("DESCRIPTION_LONG")).toBe(true);
    expect(warnCodes.has("IMPOSSIBLE_WEATHER_BIOME")).toBe(true);
    expect(warnCodes.has("EV_BALANCE_MISMATCH")).toBe(true);
  });

  it("blocks duplicate encounter IDs across map and worker deltas", () => {
    const a = makeValidBlueprint({ id: 40010, slug: "first-altar" });
    const b = makeValidBlueprint({ id: 40010, slug: "second-altar" });
    const mapRes = validateCustomEncountersMap({ "first-altar": a, "second-altar": b });
    expect(mapRes.ok).toBe(false);
    expect(mapRes.errors.some(e => e.code === "DUPLICATE_ID")).toBe(true);

    const deltaRes = validateCustomEncountersDelta({ "second-altar": b }, { "first-altar": a });
    expect(deltaRes.ok).toBe(false);

    const deleteRes = validateCustomEncountersDelta({ "first-altar": null }, { "first-altar": a });
    expect(deleteRes.ok).toBe(true);
  });

  it("derives green/red/gold auto tooltips and respects MYSTERIOUS and MANUAL modes", () => {
    const bp = makeValidBlueprint();
    const trialTip = deriveOptionTooltip(bp.options[0]);
    expect(trialTip).toContain("(-) Boss Battle (1v1 Trial, Non-Lethal)");
    expect(trialTip).toContain("(!) Choose a Party Pokémon");

    const payTip = deriveOptionTooltip(bp.options[1]);
    expect(payTip).toContain("(-) Pay {{fee}}");
    expect(payTip).toContain("70% Blessing / 30% Curse");

    const myst = deriveOptionTooltip({ ...bp.options[2], tooltipMode: "MYSTERIOUS" });
    expect(myst).toBe("???");

    const manual = deriveOptionTooltip({ ...bp.options[2], tooltipMode: "MANUAL", manualTooltip: "Custom hint" });
    expect(manual).toBe("Custom hint");
  });
});

describe("Mystery Encounter Studio v1 — Registration, Bidirectional Enum & Staging Override", () => {
  afterEach(() => {
    setStagingTestEncounterOverrideForTests(null);
    // Clean up test enum entries
    const enumObj = MysteryEncounterType as unknown as Record<string | number, unknown>;
    for (const id of [40001, 40002]) {
      const k = enumObj[id];
      if (typeof k === "string") {
        delete enumObj[k];
      }
      delete enumObj[id];
      delete allMysteryEncounters[id as MysteryEncounterType];
      for (const list of mysteryEncountersByBiome.values()) {
        const idx = list.indexOf(id as MysteryEncounterType);
        if (idx >= 0) {
          list.splice(idx, 1);
        }
      }
    }
  });

  it("registers enabled encounters into biome pools and draft encounters into allMysteryEncounters only, with bidirectional ER_CUSTOM_ enum", () => {
    initMysteryEncounters();
    const liveBp = makeValidBlueprint({ id: 40001, slug: "shrine-of-echoes", enabled: true, weightMultiplier: 2 });
    const draftBp = makeValidBlueprint({ id: 40002, slug: "draft-altar", enabled: false });
    const catalog: CustomEncountersFile = {
      "shrine-of-echoes": liveBp,
      "draft-altar": draftBp,
    };

    const res = initCustomEncounters(catalog);
    expect(res.registered).toBe(2);
    expect(res.enabledInPool).toBe(1);
    expect(res.draftOnly).toBe(1);
    expect(res.skippedInvalid).toBe(0);

    // Bidirectional enum & ER_ prefix (required for Fortune Teller, Co-op logs & ER 10x weight)
    const liveKey = makeCustomEncounterEnumKey("shrine-of-echoes");
    expect(liveKey).toBe("ER_CUSTOM_SHRINE_OF_ECHOES");
    expect(MysteryEncounterType[40001 as MysteryEncounterType]).toBe(liveKey);
    expect((MysteryEncounterType as unknown as Record<string, number>)[liveKey]).toBe(40001);

    // Both exist in allMysteryEncounters (so ?testEncounter works for drafts too)
    expect(allMysteryEncounters[40001 as MysteryEncounterType]).toBeDefined();
    expect(allMysteryEncounters[40002 as MysteryEncounterType]).toBeDefined();

    // Only enabled encounter is added to its target biomes
    expect(mysteryEncountersByBiome.get(BiomeId.TEMPLE)).toContain(40001);
    expect(mysteryEncountersByBiome.get(BiomeId.RUINS)).toContain(40001);
    expect(mysteryEncountersByBiome.get(BiomeId.VOLCANO)).not.toContain(40001);
    expect(mysteryEncountersByBiome.get(BiomeId.TEMPLE)).not.toContain(40002);

    // Weight multiplier lookup
    expect(getCustomEncounterWeightMultiplier(40001 as MysteryEncounterType)).toBe(2);
    expect(getCustomEncounterWeightMultiplier(40002 as MysteryEncounterType)).toBe(1.5);
    expect(getCustomEncounterWeightMultiplier(49999 as MysteryEncounterType)).toBe(1);
  });

  it("compiles an encounter with 3 options and preserves non-lethal onGameOver & doContinueEncounter hooks", () => {
    const compiled = compileCustomEncounter(makeValidBlueprint());
    expect(compiled.encounterType).toBe(40001);
    expect(compiled.options.length).toBe(3);
    expect(typeof compiled.onInit).toBe("function");
    expect(typeof compiled.onVisualsStart).toBe("function");
    expect(typeof compiled.doContinueEncounter).toBe("function");
    expect(typeof compiled.onGameOver).toBe("function");
  });

  it("supports one-shot staging test override getter/consumer", () => {
    setStagingTestEncounterOverrideForTests(40001 as MysteryEncounterType);
    expect(getStagingTestEncounterOverride()).toBe(40001);
    expect(consumeStagingTestEncounterOverride()).toBe(40001);
    expect(getStagingTestEncounterOverride()).toBeNull();
  });

  it("interpolates {{tokens}} inside raw inline strings via getEncounterText", () => {
    const direct = interpolateInlineDialogueTokens(
      "Pay {{fee}} in {{biomeName}} to bless {{chosenMon}} ({{missing}}).",
      { fee: "1,500₽", biomeName: "Temple", chosenMon: "Gengar" },
    );
    expect(direct).toBe("Pay 1,500₽ in Temple to bless Gengar ({{missing}}).");

    if (globalScene) {
      const prevBattle = (globalScene as unknown as { currentBattle?: unknown }).currentBattle;
      try {
        (globalScene as unknown as { currentBattle: unknown }).currentBattle = {
          mysteryEncounter: {
            dialogueTokens: { fee: "1,500₽", biomeName: "Temple", chosenMon: "Gengar" },
          },
        };
        const out = getEncounterText("Pay {{fee}} in {{biomeName}} to bless {{chosenMon}} ({{missing}}).");
        expect(out).toBe("Pay 1,500₽ in Temple to bless Gengar ({{missing}}).");
      } finally {
        (globalScene as unknown as { currentBattle?: unknown }).currentBattle = prevBattle;
      }
    } else {
      initGlobalScene({
        currentBattle: {
          mysteryEncounter: {
            dialogueTokens: { fee: "1,500₽", biomeName: "Temple", chosenMon: "Gengar" },
          },
        },
      } as never);
      const out = getEncounterText("Pay {{fee}} in {{biomeName}} to bless {{chosenMon}} ({{missing}}).");
      expect(out).toBe("Pay 1,500₽ in Temple to bless Gengar ({{missing}}).");
      initGlobalScene(undefined as never);
    }
  });
});

describe("Mystery Encounter Studio v2 — Battle Auras, Mirror/Rental, Run Memory & ER Mutators", () => {
  afterEach(() => {
    clearAllBattleMoveAuras();
  });

  it("validates mirrorPlayerParty with empty enemies, battleAuras, rentalParty, {{flag_*}} tokens, and all v2 effects", () => {
    const bp = makeValidBlueprint({
      id: 40010,
      slug: "eclipse-mirror-syndicate",
      description: "Standing: {{flag_syndicate_rep}} in {{biomeName}}. Face your reflection or claim the vault.",
      stage: {
        previewBiome: BiomeId.TEMPLE,
        stageTint: "#4a0e2e",
        ambientVfx: { animSourceMoveId: 464, recolor: { hueShift: 45, tintHex: "#ff3366" } },
        introCue: "CRY_FIRST_MON",
        autoHideIntroVisuals: true,
        actors: [{ id: "mirror", kind: "species", speciesId: 491, x: 0, y: 0, scale: 1.2, hasShadow: true }],
      },
      options: [
        {
          id: "opt-mirror",
          mode: "DEFAULT",
          label: "Shadow Mirror Trial",
          tooltipMode: "AUTO",
          outcome: {
            kind: "DIRECT",
            branch: {
              dialogue: [{ text: "Your mirror squad emerges under Eclipse rules!" }],
              battle: {
                kind: "BOSS",
                enemies: [],
                twists: {
                  mirrorPlayerParty: { levelOffset: 0, omniBoost: 1, copyItems: true, shiny: true },
                  nonLethalSpar: true,
                  playerStart: { hpPercent: 75, omniBoost: 0, startWithSubstitute: true },
                  battleAuras: [
                    {
                      name: "Eclipse Surge",
                      target: "enemy-side",
                      duration: "rest-of-battle",
                      rules: [
                        {
                          key: "eclipse-surge",
                          when: { block: "event.end-of-turn" },
                          if: [],
                          do: [{ block: "effect.stat-stages", params: { target: "me", stats: "Speed", stages: 1 } }],
                          chance: 100,
                        },
                      ],
                    },
                  ],
                },
                onWinKO: {
                  effects: [
                    { kind: "giveVoucher", voucherType: "PLUS", amount: 1 },
                    { kind: "giveEgg", tier: "EPIC", count: 1 },
                    { kind: "givePokeballs", ballType: "ROGUE_BALL", amount: 3 },
                    { kind: "upgradeShiny", target: "LEAD", variant: 1 },
                    { kind: "setRunFlag", key: "eclipse.cleared", value: true },
                    { kind: "incRunCounter", key: "syndicate_rep", delta: 2 },
                  ],
                },
              },
            },
          },
        },
        {
          id: "opt-rental",
          mode: "DEFAULT",
          label: "Rental Puzzle & Mutators",
          tooltipMode: "AUTO",
          outcome: {
            kind: "DIRECT",
            branch: {
              effects: [
                { kind: "changeTeraType", target: "LEAD", teraType: 15 },
                { kind: "addBonusType", target: "LEAD", pokemonType: 7 },
                { kind: "tempBattleBoost", stat: "SPATK", stages: 2, waves: 5 },
                {
                  kind: "applyRunAura",
                  name: "Lunar Blessing",
                  target: "player-side",
                  rules: [
                    {
                      key: "lunar-blessing",
                      when: { block: "calc.move-power" },
                      if: [],
                      do: [{ block: "effect.multiply-power", params: { multiplier: 1.2 } }],
                      chance: 100,
                    },
                  ],
                },
              ],
              battle: {
                kind: "BOSS",
                enemies: [{ speciesId: 376, isBoss: true, bossSegments: 3 }],
                twists: {
                  rentalParty: [
                    { speciesId: 212, levelOffset: 0, moveIds: [418, 404] },
                    { speciesId: 94, levelOffset: 0, moveIds: [247, 188] },
                  ],
                },
              },
            },
          },
        },
        {
          id: "opt-leave",
          mode: "DEFAULT",
          label: "Leave Quietly",
          tooltipMode: "AUTO",
          outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
        },
      ],
    });

    const res = validateEncounterBlueprint(bp);
    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);

    const compiled = compileCustomEncounter(bp);
    expect(compiled.options.length).toBe(3);

    const tipMirror = deriveOptionTooltip(bp.options[0]);
    expect(tipMirror).toContain("Mirror Match");
    expect(tipMirror).toContain("1 Custom Rule");

    const tipRental = deriveOptionTooltip(bp.options[1]);
    expect(tipRental).toContain("Rental Team");
    expect(tipRental).toContain("Add 3rd Bonus Type");
  });

  it("rejects invalid battleAuras (empty rules) and invalid runFlag keys", () => {
    const bp = makeValidBlueprint();
    bp.options[0].outcome = {
      kind: "DIRECT",
      branch: {
        effects: [{ kind: "setRunFlag", key: "bad key with spaces!", value: true }],
        battle: {
          kind: "BOSS",
          enemies: [{ speciesId: 150, isBoss: true }],
          twists: {
            battleAuras: [{ name: "Broken Aura", target: "field", rules: [] }],
          },
        },
      },
    };
    const res = validateEncounterBlueprint(bp);
    expect(res.ok).toBe(false);
    expect(res.errors.some(e => e.code === "INVALID_BATTLE_AURA")).toBe(true);
    expect(res.errors.some(e => e.code === "INVALID_FLAG_KEY")).toBe(true);
  });

  it("evaluates RunFlagRequirement, RunCounterRequirement, v2 effects, applyRunAura, and rentalParty restoration", async () => {
    const prevScene = globalScene;
    const fakeMon = {
      id: 1,
      teraType: 0,
      customPokemonData: { types: [] as number[] },
      summonData: { addedType: 0 },
      shiny: false,
      variant: 0,
      isPlayer: () => true,
      isFainted: () => false,
      usesFormDerivedAbilities: () => false,
      updateInfo: () => {},
      loadAssets: () => {},
    };
    const stashedOriginal = [{ id: 10 }, { id: 11 }];
    const partyRef: unknown[] = [fakeMon];
    const saveData = new MysteryEncounterSaveData();
    const pokeballCounts = [5, 0, 0, 0, 0];

    const mockScene = {
      mysteryEncounterSaveData: saveData,
      pokeballCounts,
      getPlayerParty: () => partyRef,
      getEnemyParty: () => [],
      currentBattle: { mysteryEncounter: { dialogueTokens: {} } },
    };

    try {
      initGlobalScene(mockScene as never);

      // Test RunFlagRequirement & RunCounterRequirement before/after effects
      const flagReq = compileSceneLeaf({ kind: "runFlag", key: "syndicate.ally", expected: true });
      const counterReq = compileSceneLeaf({ kind: "runCounter", key: "syndicate_rep", op: ">=", value: 2 });
      expect(flagReq.meetsRequirement()).toBe(false);
      expect(counterReq.meetsRequirement()).toBe(false);

      const encStub = { dialogueTokens: {} as Record<string, string> } as never;
      await executeEffects(
        [
          { kind: "setRunFlag", key: "syndicate.ally", value: true },
          { kind: "incRunCounter", key: "syndicate_rep", delta: 1 },
          { kind: "incRunCounter", key: "syndicate_rep", delta: 2 },
          { kind: "changeTeraType", target: "LEAD", teraType: 15 },
          { kind: "addBonusType", target: "LEAD", pokemonType: 7 },
          { kind: "upgradeShiny", target: "LEAD", variant: 2 },
          { kind: "givePokeballs", ballType: "ROGUE_BALL", amount: 4 },
          {
            kind: "applyRunAura",
            name: "Syndicate Pact",
            target: "player-side",
            rules: [
              {
                key: "syndicate-pact",
                when: { block: "calc.move-power" },
                if: [],
                do: [{ block: "effect.multiply-power", params: { multiplier: 1.25 } }],
                chance: 100,
              },
            ],
          },
        ],
        encStub,
      );

      expect(saveData.runFlags["syndicate.ally"]).toBe(true);
      expect(saveData.runFlags.syndicate_rep).toBe(3);
      expect(flagReq.meetsRequirement()).toBe(true);
      expect(counterReq.meetsRequirement()).toBe(true);

      // String "false" should cleanly evaluate as unset
      saveData.runFlags["syndicate.ally"] = "false";
      expect(flagReq.meetsRequirement()).toBe(false);

      // ER mutators & Poké Balls applied cleanly
      expect(fakeMon.teraType).toBe(15);
      expect(fakeMon.customPokemonData.types.slice(2)).toContain(7);
      expect(fakeMon.shiny).toBe(true);
      expect(fakeMon.variant).toBe(2);
      expect(pokeballCounts[3]).toBe(4);

      // Run-wide V2 Aura registered onto move-aura-hook
      const activeAuras = getActiveMoveAuras(fakeMon as never);
      expect(activeAuras.some(a => a.name === "Syndicate Pact")).toBe(true);

      // Rental party full restore
      const rtState = ensureRuntimeState(encStub);
      rtState.stashedParty = stashedOriginal as never;
      rtState.wasRentalParty = true;
      restoreStashedTrialParty(encStub);
      expect(partyRef).toEqual(stashedOriginal);
      expect(rtState.stashedParty).toBeUndefined();
      expect(rtState.wasRentalParty).toBe(false);
    } finally {
      initGlobalScene(prevScene as never);
    }
  });
});

describe("Mystery Encounter Studio Option B — Spawning, Multi-Round Gauntlets, Sub-Choices & Slug Chains", () => {
  afterEach(() => {
    clearAllBattleMoveAuras();
    const enumObj = MysteryEncounterType as unknown as Record<string | number, unknown>;
    for (const id of [40021, 40022, 40023]) {
      const k = enumObj[id];
      if (typeof k === "string") {
        delete enumObj[k];
      }
      delete enumObj[id];
      delete allMysteryEncounters[id as MysteryEncounterType];
      for (const list of mysteryEncountersByBiome.values()) {
        const idx = list.indexOf(id as MysteryEncounterType);
        if (idx >= 0) {
          list.splice(idx, 1);
        }
      }
    }
  });

  it("enforces exactWaves, guaranteedOnExactWaves, CUSTOM biome pools, and slug-based queueEncounter chains", async () => {
    initMysteryEncounters();
    const prevScene = globalScene;
    const part1 = makeValidBlueprint({
      id: 40021,
      slug: "syndicate-milestone-raid",
      enabled: true,
      biomeMode: "CUSTOM",
      biomes: [BiomeId.VOLCANO, BiomeId.ABYSS],
      waveRange: { min: 40, max: 160 },
      exactWaves: [55, 115],
      guaranteedOnExactWaves: true,
    });
    const part2 = makeValidBlueprint({
      id: 40022,
      slug: "syndicate-vault-finale",
      enabled: true,
      biomeMode: "ANY",
    });
    const draftGuaranteed = makeValidBlueprint({
      id: 40023,
      slug: "draft-milestone-ignored",
      enabled: false,
      biomeMode: "CUSTOM",
      biomes: [BiomeId.VOLCANO],
      exactWaves: [55],
      guaranteedOnExactWaves: true,
    });

    const reg = initCustomEncounters({
      "syndicate-milestone-raid": part1,
      "syndicate-vault-finale": part2,
      "draft-milestone-ignored": draftGuaranteed,
    });
    expect(reg.registered).toBe(3);
    expect(reg.enabledInPool).toBe(2);
    expect(reg.draftOnly).toBe(1);
    expect(resolveCustomEncounterIdBySlug("syndicate-vault-finale")).toBe(40022);

    // Biome isolation check
    expect(mysteryEncountersByBiome.get(BiomeId.VOLCANO)).toContain(40021);
    expect(mysteryEncountersByBiome.get(BiomeId.ABYSS)).toContain(40021);
    expect(mysteryEncountersByBiome.get(BiomeId.FOREST)).not.toContain(40021);

    // Guaranteed exact-wave spawn matcher (ignores drafts, enforces wave & biome!)
    expect(findGuaranteedExactWaveCustomEncounter(55, BiomeId.VOLCANO, () => true)).toBe(40021);
    expect(findGuaranteedExactWaveCustomEncounter(54, BiomeId.VOLCANO, () => true)).toBeNull();
    expect(findGuaranteedExactWaveCustomEncounter(55, BiomeId.FOREST, () => true)).toBeNull();
    expect(findGuaranteedExactWaveCustomEncounter(55, BiomeId.VOLCANO, () => false)).toBeNull();

    // ExactWaveRequirement + slug-based queueEncounter runtime test
    const saveData = new MysteryEncounterSaveData();
    const mockScene = {
      currentBattle: { waveIndex: 54, mysteryEncounter: { dialogueTokens: {} } },
      mysteryEncounterSaveData: saveData,
      getPlayerParty: () => [],
    };
    try {
      initGlobalScene(mockScene as never);
      const exactReq = new ExactWaveRequirement([55, 115]);
      expect(exactReq.meetsRequirement()).toBe(false);
      mockScene.currentBattle.waveIndex = 55;
      expect(exactReq.meetsRequirement()).toBe(true);

      await executeEffects([{ kind: "queueEncounter", encounterSlug: "syndicate-vault-finale", spawnPercent: 100 }], {
        dialogueTokens: {},
      } as never);
      expect(saveData.queuedEncounters).toEqual([{ type: 40022, spawnPercent: 100 }]);
    } finally {
      initGlobalScene(prevScene as never);
    }
  });

  it("executes Option B effects (modifyShop, grantRandomEggMove, grantKeyItem, tradePokemon) cleanly", async () => {
    const prevScene = globalScene;
    const addedMods: unknown[] = [];
    const leadMon = {
      id: 1,
      level: 35,
      species: { speciesId: 25, getRootSpeciesId: () => 172 },
      moveset: [{ moveId: 84 }],
      isFainted: () => false,
      updateInfo: () => {},
    };
    const party: unknown[] = [leadMon];
    const mockScene = {
      currentBattle: { waveIndex: 50 },
      mysteryEncounterSaveData: new MysteryEncounterSaveData(),
      getPlayerParty: () => party,
      addModifier: (m: unknown) => {
        addedMods.push(m);
        return true;
      },
      addPlayerPokemon: (species: unknown, level: number) => ({
        id: 2,
        species,
        level,
        shiny: false,
        ivs: [15, 15, 15, 15, 15, 15],
        moveset: [],
        calculateStats: () => {},
        updateInfo: () => {},
      }),
    };

    try {
      initGlobalScene(mockScene as never);
      await executeEffects(
        [
          { kind: "modifyShop", extraSlots: 1, healDiscount: true, moneyInterest: true },
          { kind: "grantRandomEggMove", target: "LEAD" },
          { kind: "grantKeyItem", itemKey: "MEGA_BRACELET" },
        ],
        { dialogueTokens: {} } as never,
      );

      expect(addedMods.length).toBeGreaterThanOrEqual(4);
      expect(leadMon.moveset.length).toBe(2);

      await executeEffects([{ kind: "tradePokemon", speciesId: 133, levelOffset: 2, shiny: true, boostIvs: 10 }], {
        dialogueTokens: {},
      } as never);
      const traded = party[0] as { id: number; level: number; shiny: boolean; ivs: number[] };
      expect(traded.id).toBe(2);
      expect(traded.level).toBe(37);
      expect(traded.shiny).toBe(true);
      expect(traded.ivs[0]).toBe(25);
    } finally {
      initGlobalScene(prevScene as never);
    }
  });

  it("validates and advances Multi-Round Gauntlets with intermission healing, Round 2 V2 aura, and deferred party restore", async () => {
    const prevScene = globalScene;
    const bp = makeValidBlueprint({
      id: 40021,
      slug: "gauntlet-citadel-test",
      options: [
        {
          id: "opt-gauntlet",
          mode: "DEFAULT",
          label: "Enter 2-Round Gauntlet",
          tooltipMode: "AUTO",
          outcome: {
            kind: "DIRECT",
            branch: {
              battle: {
                kind: "BOSS",
                enemies: [{ speciesId: 229, isBoss: true, bossSegments: 2 }],
                gauntlet: [
                  {
                    label: "Round 2 Boss",
                    healBetweenRoundsPercent: 50,
                    cureStatusBetweenRounds: true,
                    kind: "BOSS",
                    enemies: [{ speciesId: 487, isBoss: true, bossSegments: 4 }],
                    battleAuras: [
                      {
                        name: "Phase Two Fury",
                        target: "enemy-side",
                        duration: "rest-of-battle",
                        rules: [
                          {
                            key: "phase-two-fury",
                            when: { block: "calc.move-power" },
                            if: [],
                            do: [{ block: "effect.multiply-power", params: { multiplier: 1.25 } }],
                            chance: 100,
                          },
                        ],
                      },
                    ],
                  },
                ],
                onWinKO: {
                  effects: [{ kind: "setRunFlag", key: "gauntlet.won", value: true }],
                },
              },
            },
          },
        },
        {
          id: "opt-sub",
          mode: "DEFAULT",
          label: "Multi-Step Hub",
          tooltipMode: "AUTO",
          outcome: {
            kind: "SUB_CHOICE",
            prompt: "Push your luck?",
            maxDepth: 2,
            choices: [
              {
                label: "Draw Relic",
                continueLoop: true,
                resolution: { effects: [{ kind: "incRunCounter", key: "hub_draws", delta: 1 }] },
              },
              {
                label: "Leave",
                resolution: { leaveWithoutBattle: true },
              },
            ],
          },
        },
        {
          id: "opt-leave",
          mode: "DEFAULT",
          label: "Leave",
          tooltipMode: "AUTO",
          outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
        },
      ],
    });

    const val = validateEncounterBlueprint(bp);
    expect(val.ok).toBe(true);
    expect(deriveOptionTooltip(bp.options[0])).toContain("2-Round Gauntlet");

    const compiled = compileCustomEncounter(bp);
    let healedBy = 0;
    let cured = false;
    const rentalMon = {
      id: 99,
      isPlayer: () => true,
      isFainted: () => false,
      getMaxHp: () => 100,
      heal: (amt: number) => {
        healedBy += amt;
      },
      resetStatus: () => {
        cured = true;
      },
      updateInfo: () => {},
    };
    const enemyMon = { id: 200, isPlayer: () => false };
    const stashedReal = [{ id: 1 }, { id: 2 }];
    const partyRef: unknown[] = [rentalMon];
    const saveData = new MysteryEncounterSaveData();
    const encInstance: Record<string, unknown> = {
      dialogueTokens: {},
      continuousEncounter: true,
      expMultiplier: 1,
    };
    const rt = ensureRuntimeState(encInstance as never);
    const battleBp = (bp.options[0].outcome as { kind: "DIRECT"; branch: { battle: unknown } }).branch.battle;
    rt.activeBattle = battleBp as never;
    rt.gauntletIndex = 0;
    rt.stashedParty = stashedReal as never;
    rt.wasRentalParty = true;

    const mockScene = {
      mysteryEncounterSaveData: saveData,
      currentBattle: {
        waveIndex: 55,
        mysteryEncounter: encInstance,
        enemyParty: [enemyMon],
        battleSpec: 0,
        getLevelForWave: () => 55,
      },
      phaseManager: {
        prependToPhase: () => {},
        unshiftPhase: () => {},
        pushPhase: () => {},
        getCurrentPhase: () => null,
      },
      ui: { setMode: () => Promise.resolve(), showText: () => {} },
      arena: { trySetWeather: () => {}, trySetTerrain: () => {}, addTag: () => {} },
      getPlayerParty: () => partyRef,
      getEnemyParty: () => [enemyMon],
    };

    const initBattleSpy = vi.spyOn(encounterPhaseUtils, "initBattleWithEnemyConfig").mockResolvedValue(undefined);
    const victorySpy = vi.spyOn(encounterPhaseUtils, "handleMysteryEncounterVictory").mockImplementation(() => {});
    try {
      initGlobalScene(mockScene as never);
      // Round 1 won -> advances to Round 2 (heals, cures, applies Round 2 V2 aura, keeps rental stashed!)
      await compiled.doContinueEncounter?.();
      expect(initBattleSpy).toHaveBeenCalledTimes(1);
      const round2Cfg = initBattleSpy.mock.calls[0]?.[0];
      expect(round2Cfg?.pokemonConfigs?.[0]?.species?.speciesId).toBe(487);
      expect(rt.gauntletIndex).toBe(1);
      expect(encInstance.continuousEncounter).toBe(true);
      expect(healedBy).toBe(50);
      expect(cured).toBe(true);
      expect(partyRef).toEqual([rentalMon]);
      expect(getActiveMoveAuras(enemyMon as never).some(a => a.name === "Phase Two Fury")).toBe(true);
      expect(saveData.runFlags["gauntlet.won"]).toBeUndefined();

      // Round 2 won -> restores real party & triggers final onWinKO effects!
      await compiled.doContinueEncounter?.();
      expect(encInstance.continuousEncounter).toBe(false);
      expect(partyRef).toEqual(stashedReal);
      expect(saveData.runFlags["gauntlet.won"]).toBe(true);
      expect(victorySpy).toHaveBeenCalledTimes(1);
    } finally {
      initBattleSpy.mockRestore();
      victorySpy.mockRestore();
      initGlobalScene(prevScene as never);
    }
  });
});

describe("Mystery Encounter Studio Bucket A — Sub-Choice Gates/Pickers, Candy, Chaos, Fusion & Stage Choreography", () => {
  it("validates silhouette/hidden stage actors, secondaryPicker {{chosenMon2}}, and per-sub-choice requirements/pickers", () => {
    const bp = makeValidBlueprint({
      id: 40070,
      slug: "phantom-masquerade-test",
      title: "Phantom Masquerade Vault",
      tier: "ROGUE",
      variables: [{ name: "fee", kind: "waveMoney", multiplier: 1.5, roundTo: 100 }],
      stage: {
        previewBiome: BiomeId.SPACE,
        introCue: "EXCLAMATION",
        actors: [
          { id: "a1", kind: "species", speciesId: 720, x: 0, y: 0, scale: 1, silhouette: true },
          { id: "a2", kind: "species", speciesId: 151, x: 32, y: 0, scale: 0.9, hidden: true },
        ],
      },
      options: [
        {
          id: "opt-fuse",
          mode: "DEFAULT",
          label: "Unmask & Splice Two Allies",
          tooltipMode: "AUTO",
          picker: { kind: "PICK_PARTY_MON" },
          secondaryPicker: { kind: "PICK_PARTY_MON" },
          outcome: {
            kind: "DIRECT",
            branch: {
              dialogue: [{ text: "Unmasking! {{chosenMon}} and {{chosenMon2}} fuse!" }],
              effects: [
                { kind: "stageCue", action: "REVEAL", actorIndex: 0 },
                { kind: "stageCue", action: "SHOW", actorIndex: 1 },
                { kind: "stageCue", action: "FLASH_TINT", tintHex: "#a855f7" },
                { kind: "fusePickedMons" },
                { kind: "grantStarterCandy", target: "PICKED", amount: 3 },
              ],
              leaveWithoutBattle: true,
            },
          },
        },
        {
          id: "opt-hub",
          mode: "DEFAULT",
          label: "Shadow Curios",
          tooltipMode: "AUTO",
          outcome: {
            kind: "SUB_CHOICE",
            prompt: "Choose a curio:",
            maxDepth: 3,
            choices: [
              {
                label: "Buy Candy ({{fee}})",
                tooltip: "(+) +3 Starter Candy & Full PP",
                disabledTooltip: "Need more money!",
                requirements: { op: "AND", items: [{ scope: "scene", kind: "money", varRef: "fee" }] },
                picker: { kind: "PICK_PARTY_MON" },
                continueLoop: true,
                resolution: {
                  dialogue: [{ text: "{{chosenMon}} glows!" }],
                  effects: [
                    { kind: "takeMoney", varRef: "fee" },
                    { kind: "grantStarterCandy", target: "PICKED", amount: 3 },
                    { kind: "restorePP", target: "PICKED", percent: 100 },
                  ],
                },
              },
              {
                label: "Leave",
                continueLoop: false,
                resolution: { leaveWithoutBattle: true },
              },
            ],
          },
        },
        {
          id: "opt-leave",
          mode: "DEFAULT",
          label: "Step Away",
          tooltipMode: "AUTO",
          outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
        },
      ],
    });

    const val = validateEncounterBlueprint(bp);
    expect(val.ok).toBe(true);
    expect(val.errors).toEqual([]);
    expect(deriveOptionTooltip(bp.options[0])).toContain("Fuse Two Party Pokémon");
    expect(deriveOptionTooltip(bp.options[0])).toContain("+3 Starter Candy");

    const encStub = { dialogueTokens: {} };
    const sprites = resolveStageSpriteConfigs(bp, encStub as never);
    expect(sprites).toHaveLength(2);
    expect(sprites[0]?.tint).toBe(1);
    expect(sprites[0]?.hidden).toBe(false);
    expect(sprites[1]?.hidden).toBe(true);

    const compiled = compileCustomEncounter(bp);
    expect(compiled.options).toHaveLength(3);
  });

  it("executes all 11 Bucket A effects cleanly (candy, PP, vitamin, replaceTypes, shuffle, randomize, clone, fuse/unfuse, formChange, stageCue)", async () => {
    const prevScene = globalScene;
    const candyLog: [number, number][] = [];
    const addedMods: Array<{ type?: { id?: string } }> = [];
    let fusedWith: unknown = null;
    let unfused = false;
    let tintCleared = false;
    let visibleState = false;
    let flashedRgb: number[] = [];

    const makeMockMon = (id: number, spId: number, name: string, t1: number, abId: number) => ({
      id,
      name,
      level: 40,
      shiny: id === 1,
      variant: id === 1 ? 1 : 0,
      teraType: t1,
      ivs: [31, 31, 31, 31, 31, 31],
      abilityIndex: 0,
      formIndex: 0,
      species: {
        speciesId: spId,
        baseTotal: 450,
        type1: t1,
        type2: 18,
        forms: [{ formKey: "" }, { formKey: "unbound" }],
        getRootSpeciesId: () => spId,
      },
      customPokemonData: { ability: abId, types: [t1, 18] as number[] },
      moveset: [{ moveId: 33, ppUsed: 8, getMovePp: () => 20 }],
      getNameToRender: () => name,
      isFainted: () => false,
      isFusion: () => id === 3,
      usesFormDerivedAbilities: () => false,
      getAbility: () => ({ id: abId }),
      getTypes: () => [t1, 18],
      fuse: (partner: unknown) => {
        fusedWith = partner;
      },
      unfuse: async () => {
        unfused = true;
      },
      calculateStats: () => {},
      updateInfo: () => {},
    });

    const mon1 = makeMockMon(1, 25, "Pikachu", 12, 9);
    const mon2 = makeMockMon(2, 6, "Charizard", 9, 66);
    const mon3 = makeMockMon(3, 150, "Mewtwo", 13, 46);
    const party: ReturnType<typeof makeMockMon>[] = [mon1, mon2, mon3];

    const encStub = { dialogueTokens: {} as Record<string, string> };
    const rt = ensureRuntimeState(encStub as never);
    rt.pickedPokemon = mon1 as never;
    rt.secondaryPickedPokemon = mon2 as never;

    const fakeSprite = {
      x: 50,
      clearTint: () => {
        tintCleared = true;
      },
      setVisible: (v: boolean) => {
        visibleState = v;
      },
    };

    const mockScene = {
      gameData: {
        addStarterCandy: (rootId: number, amt: number) => {
          candyLog.push([rootId, amt]);
        },
      },
      currentBattle: {
        waveIndex: 40,
        mysteryEncounter: {
          ...encStub,
          introVisuals: {
            getSpriteAtIndex: () => [fakeSprite],
          },
        },
        getLevelForWave: () => 40,
      },
      cameras: {
        main: {
          flash: (_d: number, r: number, g: number, b: number) => {
            flashedRgb = [r, g, b];
          },
        },
      },
      getPlayerParty: () => party,
      addModifier: (m: { type?: { id?: string } }) => {
        addedMods.push(m);
      },
      addPlayerPokemon: (sp: { speciesId: number }, _lvl: number) => makeMockMon(99, sp.speciesId, "CloneMon", 0, 1),
    };

    try {
      initGlobalScene(mockScene as never);
      await executeEffects(
        [
          { kind: "grantStarterCandy", target: "PICKED", amount: 4 },
          { kind: "restorePP", target: "PICKED", percent: 100 },
          { kind: "grantVitamin", target: "PICKED", stat: "SPATK", count: 2 },
          { kind: "replaceTypes", target: "PICKED", type1: 15, type2: 7 },
          { kind: "shuffleParty", mode: "TYPES" },
          { kind: "shuffleParty", mode: "ABILITIES" },
          { kind: "clonePartyMon", target: "PICKED" },
          { kind: "fusePickedMons" },
          { kind: "unfuseMon", target: "ALL_PARTY" },
          { kind: "forceFormChange", target: "PICKED", formIndex: 1 },
          { kind: "stageCue", action: "REVEAL", actorIndex: 0 },
          { kind: "stageCue", action: "FLASH_TINT", tintHex: "#a855f7" },
        ],
        encStub as never,
      );

      expect(candyLog).toEqual([[25, 4]]);
      expect(mon1.moveset[0]?.ppUsed).toBe(0);
      expect(addedMods).toHaveLength(2);
      expect(addedMods[0]?.type?.id).toBe("BASE_STAT_BOOSTER");
      expect(mon1.customPokemonData.types[0]).toBe(9); // rotated from mon2!
      expect(mon1.customPokemonData.ability).toBe(66); // rotated from mon2!
      expect(party.length).toBe(4); // cloned mon1 into open slot!
      expect(party[3]?.shiny).toBe(true);
      expect(fusedWith).toBe(mon2);
      expect(unfused).toBe(true);
      expect(mon1.formIndex).toBe(1);
      expect(tintCleared).toBe(true);
      expect(visibleState).toBe(true);
      expect(flashedRgb).toEqual([168, 85, 247]);

      // Also verify randomizeParty replaces living party slots preserving shiny!
      await executeEffects([{ kind: "randomizeParty", minBstBoost: 50 }], encStub as never);
      expect(party[0]?.name).toBe("CloneMon");
      expect(party[0]?.shiny).toBe(true);
    } finally {
      initGlobalScene(prevScene as never);
    }
  });

  it("chains primary picker + secondaryPicker sequentially and populates {{chosenMon}} and {{chosenMon2}}", async () => {
    const prevScene = globalScene;
    const bp = makeValidBlueprint({
      id: 40071,
      slug: "chained-picker-test",
      options: [
        {
          id: "opt-chain",
          mode: "DEFAULT",
          label: "Fuse Two",
          tooltipMode: "AUTO",
          picker: { kind: "PICK_PARTY_MON" },
          secondaryPicker: { kind: "PICK_PARTY_MON" },
          outcome: {
            kind: "DIRECT",
            branch: {
              effects: [{ kind: "fusePickedMons" }],
              leaveWithoutBattle: true,
            },
          },
        },
        {
          id: "opt-leave",
          mode: "DEFAULT",
          label: "Leave",
          tooltipMode: "AUTO",
          outcome: { kind: "DIRECT", branch: { leaveWithoutBattle: true } },
        },
      ],
    });
    const compiled = compileCustomEncounter(bp);
    const encStub = { dialogueTokens: {} as Record<string, string> };
    const monA = { id: 1, name: "Gengar", isFainted: () => false, getNameToRender: () => "Gengar" };
    const monB = { id: 2, name: "Alakazam", isFainted: () => false, getNameToRender: () => "Alakazam" };
    let pickCall = 0;

    const selSpy = vi
      .spyOn(encounterPhaseUtils, "selectPokemonForOption")
      .mockImplementation(async (onSelect, _onCancel, filterFn) => {
        pickCall++;
        if (pickCall === 1) {
          onSelect(monA as never);
          return true;
        }
        // Verify secondary picker blocks choosing the exact same mon twice!
        expect(filterFn?.(monA as never)).toBe("Choose a different Pokémon.");
        expect(filterFn?.(monB as never)).toBeNull();
        onSelect(monB as never);
        return true;
      });

    const mockScene = {
      currentBattle: { mysteryEncounter: encStub },
      getPlayerParty: () => [monA, monB],
    };

    try {
      initGlobalScene(mockScene as never);
      const ok = await compiled.options[0]?.onPreOptionPhase?.();
      expect(ok).toBe(true);
      expect(pickCall).toBe(2);
      const rt = ensureRuntimeState(encStub as never);
      expect(rt.pickedPokemon).toBe(monA);
      expect(rt.secondaryPickedPokemon).toBe(monB);
      expect(encStub.dialogueTokens.chosenMon).toBe("Gengar");
      expect(encStub.dialogueTokens.chosenMon2).toBe("Alakazam");
    } finally {
      selSpy.mockRestore();
      initGlobalScene(prevScene as never);
    }
  });
});
