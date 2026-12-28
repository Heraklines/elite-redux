import { describe, expect, it } from "vitest";
import {
  computeSurgicalRevertResult,
  diffManagedJsonFile,
  type HistoryCommitSummary,
  linkCommitReversions,
  parseCommitMessage,
} from "../../../../workers/er-editor-api/src/history";

describe("ER Editor Change History — Commit Parser, Reversion Cross-Linker, Semantic Diff & Surgical Revert", () => {
  it("parses normal staff saves, auditable editor reverts, git reverts, and engineering commits", () => {
    const staff = parseCommitMessage("editor: update species tuning (by GameMan654)", "bot");
    expect(staff).toMatchObject({ scope: "staff", author: "GameMan654", targetLabel: "species tuning" });

    const rev = parseCommitMessage("editor: revert GameMan654's species tuning: Rayquaza (9ca9aa37) (by Hera)", "bot");
    expect(rev).toMatchObject({
      scope: "reversion",
      author: "Hera",
      revertedAuthor: "GameMan654",
      revertedSha: "9ca9aa37",
      targetLabel: "species tuning: Rayquaza",
    });

    const gitRev = parseCommitMessage(
      'Revert "feat(move-studio): test"\n\nThis reverts commit 1234567890abcdef.',
      "Dev",
    );
    expect(gitRev).toMatchObject({ scope: "reversion", author: "Dev", revertedSha: "1234567890abcdef" });

    const code = parseCommitMessage("feat(studios): ship Bucket A", "Heraklines");
    expect(code).toMatchObject({ scope: "code", author: "Heraklines" });
  });

  it("cross-links reversion commits onto the original commits they reverted", () => {
    const list: HistoryCommitSummary[] = [
      {
        sha: "8d42f91b0000",
        shortSha: "8d42f91b",
        parentSha: "4fb64de20000",
        date: "2026-12-10T00:50:00Z",
        author: "Hera",
        gitAuthor: "bot",
        message: "editor: revert GameMan654's species tuning: Rayquaza (9ca9aa37) (by Hera)",
        scope: "reversion",
        revertedAuthor: "GameMan654",
        revertedSha: "9ca9aa37",
      },
      {
        sha: "9ca9aa371111",
        shortSha: "9ca9aa37",
        parentSha: "000000000000",
        date: "2026-12-09T23:38:00Z",
        author: "GameMan654",
        gitAuthor: "bot",
        message: "editor: update species tuning (by GameMan654)",
        scope: "staff",
      },
    ];
    linkCommitReversions(list);
    expect(list[1]?.revertedBy).toEqual({
      author: "Hera",
      sha: "8d42f91b0000",
      shortSha: "8d42f91b",
      date: "2026-12-10T00:50:00Z",
    });
  });

  it("produces rich semantic diffs with clickable move/ability/item tokens and speciesConst across studio files", () => {
    // 1. Species tuning + chibi speciesConst
    const spDiffs = diffManagedJsonFile(
      "species-tuning",
      "species tuning",
      { SPECIES_KINGDRA: { cost: 7, eggTier: "EPIC" } },
      { SPECIES_KINGDRA: { cost: 6, eggTier: "RARE" } },
    );
    expect(spDiffs).toHaveLength(1);
    expect(spDiffs[0]).toMatchObject({
      action: "edited",
      speciesConst: "SPECIES_KINGDRA",
      entityName: "Kingdra",
    });
    expect(spDiffs[0]?.fieldDiffs).toEqual([
      { field: "Starter Cost", before: "7", after: "6" },
      { field: "Egg Tier", before: "Epic", after: "Rare" },
    ]);

    // 1b. Numeric eggTier + species-abilities tokens (Ability 1/2/Hidden/Innates)
    const numSpDiffs = diffManagedJsonFile(
      "species-tuning",
      "species tuning",
      { SPECIES_PYUKUMUKU: { cost: 4, eggTier: 1 } },
      { SPECIES_PYUKUMUKU: { cost: 2, eggTier: 0 } },
    );
    expect(numSpDiffs[0]?.fieldDiffs).toEqual([
      { field: "Starter Cost", before: "4", after: "2" },
      { field: "Egg Tier", before: "Rare", after: "Common" },
    ]);

    const spAbDiffs = diffManagedJsonFile(
      "species-abilities",
      "species abilities",
      { SPECIES_KELDEO: { ability1: 154, innates: [142, 5242, 0] } },
      { SPECIES_KELDEO: { ability1: 20043, innates: [5242, 154, 142] } },
    );
    expect(spAbDiffs[0]?.fieldDiffs[0]).toMatchObject({
      field: "Ability 1",
      refKind: "ability",
      beforeTokens: [{ refKind: "ability", refId: 154 }],
      afterTokens: [{ refKind: "ability", refId: 20043 }],
    });
    expect(spAbDiffs[0]?.fieldDiffs.some(d => d.field === "Innate #1" && d.afterTokens?.[0]?.refId === 5242)).toBe(
      true,
    );

    // 2. Egg moves with clickable move tokens
    const eggDiffs = diffManagedJsonFile(
      "egg-moves",
      "egg moves",
      { SPECIES_GARCHOMP: ["BITTER_BLADE", "DRAGON_DANCE", "THRASH"] },
      { SPECIES_GARCHOMP: ["BITTER_BLADE", "DRAGON_DANCE", "SCALE_SHOT"] },
    );
    expect(eggDiffs).toHaveLength(1);
    expect(eggDiffs[0]?.fieldDiffs[0]?.beforeTokens?.[0]).toMatchObject({ refKind: "move", refId: "THRASH" });
    expect(eggDiffs[0]?.fieldDiffs[0]?.afterTokens?.[0]).toMatchObject({ refKind: "move", refId: "SCALE_SHOT" });

    // 3. Custom abilities (created + edited + removed)
    const abDiffs = diffManagedJsonFile(
      "custom-abilities",
      "custom abilities",
      {
        "20038": {
          id: 20038,
          name: "Solar Eclipse",
          description: "Old",
          composition: [{ when: { block: "calc.move-power" }, do: [{ block: "effect.multiply-power" }] }],
        },
        "20041": { id: 20041, name: "Old Static Test", description: "Temp" },
      },
      {
        "20038": {
          id: 20038,
          name: "Solar Eclipse",
          description: "New",
          composition: [
            { when: { block: "calc.move-power" }, do: [{ block: "effect.multiply-power" }] },
            { when: { block: "event.on-ko" }, do: [{ block: "effect.heal-percent" }] },
          ],
        },
      },
    );
    expect(abDiffs.map(d => [d.entityName, d.action])).toEqual([
      ["Solar Eclipse", "edited"],
      ["Old Static Test", "removed"],
    ]);

    // 4. Custom moves (created with VFX & nativeBlocks)
    const mvDiffs = diffManagedJsonFile(
      "custom-moves",
      "custom moves",
      {},
      {
        custom_move_7000: {
          id: 7000,
          name: "Light That Burns the Sky",
          type: "PSYCHIC",
          category: "SPECIAL",
          power: 200,
          accuracy: 100,
          pp: 1,
          animSourceMoveId: 449,
          animRecolor: { tint: "#ffb800", scale: 2 },
          nativeBlocks: [{ block: "move.adaptive-category" }],
        },
      },
    );
    expect(mvDiffs).toHaveLength(1);
    expect(mvDiffs[0]).toMatchObject({ action: "created", entityName: "Light That Burns the Sky" });
    expect(mvDiffs[0]?.fieldDiffs.some(f => f.field === "Animation & VFX" && f.after?.includes("#449"))).toBe(true);

    // 5. Custom encounters (speciesConst from lead actor, human waveRange, no repeated title)
    const encDiffs = diffManagedJsonFile(
      "custom-encounters",
      "custom encounters",
      {},
      {
        "phantom-masquerade-vault": {
          title: "Phantom Masquerade Vault",
          tier: "ROGUE",
          enabled: true,
          waveRange: { min: 151, max: 200 },
          exactWaves: [75, 135],
          stage: { actors: [{ kind: "species", speciesId: 720, silhouette: true }], stageTint: "#3b0764" },
          options: [{ label: "Unmask & Splice" }, { label: "Leave" }],
        },
      },
    );
    expect(encDiffs[0]?.speciesConst).toBe("SPECIES_ID_720");
    expect(encDiffs[0]?.summary).toBe("Created Phantom Masquerade Vault · ROGUE");
    expect(encDiffs[0]?.fieldDiffs.find(f => f.field === "Wave Range")?.after).toBe("Waves 151–200");

    // 6. First-time sparse overrides for existing Pokémon MUST be "edited", never "created"
    const donphanFirst = diffManagedJsonFile(
      "species-abilities",
      "species abilities",
      {},
      { SPECIES_DONPHAN: { innates: [5031, 24, 4] } },
    );
    expect(donphanFirst[0]?.action).toBe("edited");
    expect(donphanFirst[0]?.summary).not.toContain("Created Donphan");

    const pyukuFirst = diffManagedJsonFile(
      "species-tuning",
      "species tuning",
      {},
      { SPECIES_PYUKUMUKU: { cost: 4, eggTier: 1 } },
    );
    expect(pyukuFirst[0]?.action).toBe("edited");
    expect(pyukuFirst[0]?.summary).not.toContain("Created Pyukumuku");
  });

  it("surgically reverts one entity without clobbering later teammate edits to other keys", () => {
    const beforeCommit = {
      SPECIES_KINGDRA: { cost: 7, eggTier: "EPIC" },
      SPECIES_GARCHOMP: { cost: 6, eggTier: "EPIC" },
    };
    const afterCommit = {
      SPECIES_KINGDRA: { cost: 5, eggTier: "RARE" },
      SPECIES_GARCHOMP: { cost: 6, eggTier: "EPIC" },
      SPECIES_NEW_TEST: { cost: 3, eggTier: "COMMON" },
    };
    // Later teammate edited SPECIES_GARCHOMP and added SPECIES_RAYQUAZA
    const latestLive = {
      SPECIES_KINGDRA: { cost: 5, eggTier: "RARE" },
      SPECIES_GARCHOMP: { cost: 8, eggTier: "LEGENDARY" },
      SPECIES_NEW_TEST: { cost: 3, eggTier: "COMMON" },
      SPECIES_RAYQUAZA: { cost: 9, eggTier: "LEGENDARY" },
    };

    // Revert ONLY SPECIES_KINGDRA
    const r1 = computeSurgicalRevertResult(latestLive, beforeCommit, afterCommit, "SPECIES_KINGDRA");
    expect(r1.restoredKeys).toEqual(["SPECIES_KINGDRA"]);
    expect(r1.merged.SPECIES_KINGDRA).toEqual({ cost: 7, eggTier: "EPIC" });
    expect(r1.merged.SPECIES_GARCHOMP).toEqual({ cost: 8, eggTier: "LEGENDARY" }); // teammate preserved!
    expect(r1.merged.SPECIES_RAYQUAZA).toEqual({ cost: 9, eggTier: "LEGENDARY" }); // teammate preserved!

    // Revert newly-created SPECIES_NEW_TEST -> cleanly removes it!
    const r2 = computeSurgicalRevertResult(latestLive, beforeCommit, afterCommit, "SPECIES_NEW_TEST");
    expect(r2.restoredKeys).toEqual(["SPECIES_NEW_TEST"]);
    expect("SPECIES_NEW_TEST" in r2.merged).toBe(false);
    expect(r2.delta.SPECIES_NEW_TEST).toBeNull();
  });

  it("diffs species Display Name and multi-layer multi-color Move Studio VFX", () => {
    const renameDiffs = diffManagedJsonFile(
      "species-tuning",
      "species tuning",
      {},
      { SPECIES_FALINKS_CONVERGENT: { name: "Phalanx" } },
    );
    const nameField = renameDiffs[0]?.fieldDiffs.find(f => f.field === "Display Name");
    expect(nameField?.before).toBeNull();
    expect(nameField?.after).toBe("Phalanx");

    const vfxDiffs = diffManagedJsonFile(
      "custom-moves",
      "custom moves",
      {
        prism_burst: {
          name: "Prism Burst",
          animSourceMoveId: 63,
        },
      },
      {
        prism_burst: {
          name: "Prism Burst",
          animSourceMoveId: 63,
          animLayers: [
            {
              animSourceMoveId: 63,
              recolor: { colors: ["#ff4500", "#00e5ff"], colorMode: "gradient" },
            },
            {
              animSourceMoveId: 434,
              delayMs: 350,
              recolor: { colors: ["#a855f7", "#ffd700"], colorMode: "cycle" },
            },
          ],
        },
      },
    );
    const vfxField = vfxDiffs[0]?.fieldDiffs.find(f => f.field === "Animation & VFX");
    expect(vfxField?.after).toContain("Move #63");
    expect(vfxField?.after).toContain("Move #434 +350ms");
    expect(vfxField?.after).toContain("gradient #ff4500→#00e5ff");
    expect(vfxField?.after).toContain("cycle #a855f7→#ffd700");
  });
});
