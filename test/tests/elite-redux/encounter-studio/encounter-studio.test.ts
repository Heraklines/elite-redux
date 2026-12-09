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
  restoreStashedTrialParty,
} from "#data/elite-redux/encounter-studio/encounter-effects-runtime";
import { compileSceneLeaf } from "#data/elite-redux/encounter-studio/encounter-requirements-compiler";
import {
  consumeStagingTestEncounterOverride,
  getCustomEncounterWeightMultiplier,
  getStagingTestEncounterOverride,
  initCustomEncounters,
  makeCustomEncounterEnumKey,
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
import { afterEach, describe, expect, it } from "vitest";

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
