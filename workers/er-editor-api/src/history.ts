/**
 * Change History, Semantic Diff Engine & Auditable Per-Entity Revert
 * for `er-editor-api`.
 */

export type HistoryScope = "staff" | "reversion" | "code";
export type HistoryAction = "created" | "edited" | "removed" | "reverted" | "deploy";
export type HistoryCategory =
  | "species"
  | "abilities"
  | "items"
  | "moves"
  | "encounters"
  | "trainers"
  | "balance"
  | "code";

export interface ParsedCommitMeta {
  scope: HistoryScope;
  author: string;
  title: string;
  targetLabel?: string;
  revertedAuthor?: string;
  revertedSha?: string;
}

export interface HistoryCommitSummary {
  sha: string;
  shortSha: string;
  parentSha: string | null;
  date: string;
  author: string;
  gitAuthor: string;
  message: string;
  scope: HistoryScope;
  targetLabel?: string;
  revertedAuthor?: string;
  revertedSha?: string;
  revertedBy?: {
    author: string;
    sha: string;
    shortSha: string;
    date: string;
  };
  htmlUrl?: string;
}

export interface SemanticFieldDiff {
  field: string;
  before: string | null;
  after: string | null;
  /** Optional interactive popover token metadata so the UI can make moves/abilities/items clickable. */
  refKind?: "move" | "ability" | "item" | "species";
  beforeTokens?: Array<{ label: string; refKind: "move" | "ability" | "item" | "species"; refId?: string | number }>;
  afterTokens?: Array<{ label: string; refKind: "move" | "ability" | "item" | "species"; refId?: string | number }>;
}

export interface SemanticChangeEntry {
  id: string;
  fileKey: string;
  fileLabel: string;
  category: HistoryCategory;
  entityKey: string;
  entityName: string;
  subtitle?: string;
  speciesConst?: string;
  action: "created" | "edited" | "removed";
  summary: string;
  fieldDiffs: SemanticFieldDiff[];
  rawBefore: unknown;
  rawAfter: unknown;
}

export interface CodeFileDiffSummary {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patchExcerpt?: string;
}

export interface CommitDiffResponse {
  ok: true;
  sha: string;
  shortSha: string;
  parentSha: string | null;
  date: string;
  author: string;
  message: string;
  scope: HistoryScope;
  revertedAuthor?: string;
  revertedSha?: string;
  htmlUrl?: string;
  entries: SemanticChangeEntry[];
  codeFiles: CodeFileDiffSummary[];
}

export function fileKeyToCategory(fileKey: string): HistoryCategory {
  switch (fileKey) {
    case "egg-moves":
    case "species-tuning":
    case "custom-mons":
    case "learnsets":
    case "tm-learnsets":
    case "species-abilities":
      return "species";
    case "custom-abilities":
      return "abilities";
    case "item-tuning":
    case "custom-items":
      return "items";
    case "custom-moves":
      return "moves";
    case "custom-encounters":
      return "encounters";
    case "trainer-tuning":
    case "custom-trainers":
    case "custom-trainers-config":
      return "trainers";
    case "balance-tuning":
      return "balance";
    default:
      return "code";
  }
}

/**
 * Parse standardized editor commit messages (both normal saves and reverts)
 * as well as git reverts and standard engineering commits.
 */
export function parseCommitMessage(message: string, gitAuthorName: string): ParsedCommitMeta {
  const firstLine =
    String(message || "")
      .split(/\r?\n/)[0]
      ?.trim() || "(no message)";

  // 1. Editor auditable revert format:
  //    "editor: revert GameMan654's species tuning: Kingdra (4fb64de2) (by Hera)"
  const edRevert = firstLine.match(
    /^editor:\s*revert\s+(.+?)'s\s+(.+?)\s*\(([0-9a-f]{7,40})\)(?:\s*\(by\s+([^)]+)\))?$/i,
  );
  if (edRevert) {
    return {
      scope: "reversion",
      author: (edRevert[4] || gitAuthorName || "staff").trim(),
      title: firstLine,
      targetLabel: edRevert[2].trim(),
      revertedAuthor: edRevert[1].trim(),
      revertedSha: edRevert[3].trim().toLowerCase(),
    };
  }

  // 2. Standard git revert format: `Revert "..."` with optional `This reverts commit <sha>.` in body
  if (/^Revert\s+"/i.test(firstLine)) {
    const bodySha = String(message || "").match(/reverts commit\s+([0-9a-f]{7,40})/i);
    return {
      scope: "reversion",
      author: gitAuthorName || "dev",
      title: firstLine,
      targetLabel: firstLine.replace(/^Revert\s+"|"$/gi, "").slice(0, 80),
      ...(bodySha ? { revertedSha: bodySha[1].toLowerCase() } : {}),
    };
  }

  // 3. Standard editor save format:
  //    "editor: update species tuning (by GameMan654)"
  //    "editor: add custom mon SPECIES_FOO (by Hera)"
  const edSave = firstLine.match(
    /^editor:\s*(?:update|add|create|remove|delete|upload|sync)\s+(.+?)(?:\s*\(by\s+([^)]+)\))?$/i,
  );
  if (edSave) {
    return {
      scope: "staff",
      author: (edSave[2] || gitAuthorName || "staff").trim(),
      title: firstLine,
      targetLabel: edSave[1].trim(),
    };
  }

  // Fallback for any other "editor: ..." commit
  if (/^editor:/i.test(firstLine)) {
    const byM = firstLine.match(/\(by\s+([^)]+)\)\s*$/i);
    return {
      scope: "staff",
      author: (byM?.[1] || gitAuthorName || "staff").trim(),
      title: firstLine,
      targetLabel: firstLine
        .replace(/^editor:\s*/i, "")
        .replace(/\s*\(by\s+[^)]+\)\s*$/i, "")
        .trim(),
    };
  }

  return {
    scope: "code",
    author: gitAuthorName || "dev",
    title: firstLine,
  };
}

/**
 * Cross-link reversion commits with the earlier commits they reverted.
 * Input is ordered newest -> oldest (GitHub API default).
 */
export function linkCommitReversions(commits: HistoryCommitSummary[]): HistoryCommitSummary[] {
  const byPrefix = new Map<string, HistoryCommitSummary>();
  for (const c of commits) {
    byPrefix.set(c.sha.toLowerCase(), c);
    byPrefix.set(c.shortSha.toLowerCase(), c);
    if (c.sha.length >= 7) {
      byPrefix.set(c.sha.slice(0, 7).toLowerCase(), c);
    }
  }
  for (const rev of commits) {
    if (rev.scope !== "reversion" || !rev.revertedSha) {
      continue;
    }
    const needle = rev.revertedSha.toLowerCase();
    const orig =
      byPrefix.get(needle)
      || byPrefix.get(needle.slice(0, 8))
      || byPrefix.get(needle.slice(0, 7))
      || commits.find(c => c.sha.toLowerCase().startsWith(needle));
    if (orig && orig.sha !== rev.sha && !orig.revertedBy) {
      orig.revertedBy = {
        author: rev.author,
        sha: rev.sha,
        shortSha: rev.shortSha,
        date: rev.date,
      };
      if (!rev.revertedAuthor) {
        rev.revertedAuthor = orig.author;
      }
    }
  }
  return commits;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") {
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) {
    return `[${v.map(canonicalJson).join(",")}]`;
  }
  const obj = v as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

export function humanizeConst(raw: string): string {
  return String(raw || "")
    .replace(/^(SPECIES_|MOVE_|ABILITY_|ITEM_|ER_CUSTOM_|TRAINER_)/, "")
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, ch => ch.toUpperCase())
    .trim();
}

function fmtScalar(v: unknown): string {
  if (v === undefined || v === null || v === "") {
    return "—";
  }
  if (typeof v === "boolean") {
    return v ? "Yes" : "No";
  }
  if (typeof v === "number") {
    return String(v);
  }
  if (typeof v === "string") {
    return v.length > 140 ? `${v.slice(0, 137)}…` : v;
  }
  if (Array.isArray(v)) {
    if (v.length === 0) {
      return "None";
    }
    if (v.every(x => typeof x === "string" || typeof x === "number")) {
      return v.map(String).join(", ");
    }
    return `${v.length} item${v.length === 1 ? "" : "s"}`;
  }
  return JSON.stringify(v).slice(0, 140);
}

function summarizeRuleV2(rule: unknown): string {
  if (!isPlainRecord(rule)) {
    return "Rule";
  }
  const when = isPlainRecord(rule.when) ? String(rule.when.block || "trigger") : "trigger";
  const dos = Array.isArray(rule.do)
    ? rule.do
        .map(d => (isPlainRecord(d) ? String(d.block || "").replace(/^effect\./, "") : ""))
        .filter(Boolean)
        .join(" + ")
    : "";
  const ifs = Array.isArray(rule.if) && rule.if.length > 0 ? ` (${rule.if.length} cond)` : "";
  return `${when.replace(/^(calc|event)\./, "")}${ifs} → ${dos || "effect"}`;
}

function buildMoveToken(raw: unknown): { label: string; refKind: "move"; refId?: string | number } {
  if (typeof raw === "number") {
    return { label: `Move #${raw}`, refKind: "move", refId: raw };
  }
  const s = String(raw || "");
  return { label: /^[A-Z0-9_]+$/.test(s) ? humanizeConst(s) : s, refKind: "move", refId: s };
}

function buildAbilityToken(raw: unknown): { label: string; refKind: "ability"; refId?: string | number } {
  if (typeof raw === "number") {
    return { label: `Ability #${raw}`, refKind: "ability", refId: raw };
  }
  const s = String(raw || "");
  return { label: /^[A-Z0-9_]+$/.test(s) ? humanizeConst(s) : s, refKind: "ability", refId: s };
}

function buildItemToken(raw: unknown): { label: string; refKind: "item"; refId?: string | number } {
  const s = String(raw || "");
  return { label: /^[A-Z0-9_]+$/.test(s) ? humanizeConst(s) : s, refKind: "item", refId: s };
}

function diffSimpleStringArray(
  field: string,
  beforeArr: unknown,
  afterArr: unknown,
  refKind?: "move" | "ability" | "item",
): SemanticFieldDiff[] {
  const bList = Array.isArray(beforeArr) ? beforeArr.map(String) : [];
  const aList = Array.isArray(afterArr) ? afterArr.map(String) : [];
  const bSet = new Set(bList);
  const aSet = new Set(aList);
  const removed = bList.filter(x => !aSet.has(x));
  const added = aList.filter(x => !bSet.has(x));
  if (removed.length === 0 && added.length === 0) {
    if (canonicalJson(bList) !== canonicalJson(aList)) {
      return [
        {
          field: `${field} Order`,
          before: bList.map(humanizeConst).join(", "),
          after: aList.map(humanizeConst).join(", "),
        },
      ];
    }
    return [];
  }
  const mkTok = (x: string) =>
    refKind === "move"
      ? buildMoveToken(x)
      : refKind === "ability"
        ? buildAbilityToken(x)
        : refKind === "item"
          ? buildItemToken(x)
          : undefined;
  return [
    {
      field,
      before: removed.length > 0 ? removed.map(x => (/^[A-Z0-9_]+$/.test(x) ? humanizeConst(x) : x)).join(", ") : null,
      after: added.length > 0 ? added.map(x => (/^[A-Z0-9_]+$/.test(x) ? humanizeConst(x) : x)).join(", ") : null,
      ...(refKind ? { refKind } : {}),
      ...(refKind && removed.length > 0 ? { beforeTokens: removed.map(x => mkTok(x)!) } : {}),
      ...(refKind && added.length > 0 ? { afterTokens: added.map(x => mkTok(x)!) } : {}),
    },
  ];
}

function diffLearnsetEntries(beforeArr: unknown, afterArr: unknown): SemanticFieldDiff[] {
  const fmt = (entry: unknown): { key: string; label: string; move: string } => {
    if (Array.isArray(entry) && entry.length >= 2) {
      const lv = entry[0];
      const mv = String(entry[1]);
      return { key: `${lv}:${mv}`, label: `Lv.${lv} ${humanizeConst(mv)}`, move: mv };
    }
    const mv = String(entry);
    return { key: mv, label: humanizeConst(mv), move: mv };
  };
  const bItems = (Array.isArray(beforeArr) ? beforeArr : []).map(fmt);
  const aItems = (Array.isArray(afterArr) ? afterArr : []).map(fmt);
  const bKeys = new Set(bItems.map(x => x.key));
  const aKeys = new Set(aItems.map(x => x.key));
  const removed = bItems.filter(x => !aKeys.has(x.key));
  const added = aItems.filter(x => !bKeys.has(x.key));
  if (removed.length === 0 && added.length === 0) {
    return [];
  }
  return [
    {
      field: "Level-Up Moves",
      before: removed.length > 0 ? removed.map(x => x.label).join(", ") : null,
      after: added.length > 0 ? added.map(x => x.label).join(", ") : null,
      refKind: "move",
      ...(removed.length > 0
        ? { beforeTokens: removed.map(x => ({ label: x.label, refKind: "move" as const, refId: x.move })) }
        : {}),
      ...(added.length > 0
        ? { afterTokens: added.map(x => ({ label: x.label, refKind: "move" as const, refId: x.move })) }
        : {}),
    },
  ];
}

function diffRecordFields(
  beforeObj: Record<string, unknown>,
  afterObj: Record<string, unknown>,
  skipKeys = new Set<string>(),
): SemanticFieldDiff[] {
  const keys = [...new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)])].filter(k => !skipKeys.has(k));
  const out: SemanticFieldDiff[] = [];
  for (const k of keys) {
    const bv = beforeObj[k];
    const av = afterObj[k];
    if (canonicalJson(bv) === canonicalJson(av)) {
      continue;
    }
    out.push({
      field: humanizeConst(k.replace(/([a-z])([A-Z])/g, "$1 $2")),
      before: bv === undefined ? null : fmtScalar(bv),
      after: av === undefined ? null : fmtScalar(av),
    });
  }
  return out;
}

/**
 * Compute crisp, human-readable per-entity semantic diffs for ANY of the 15 editor JSON files.
 */
export function diffManagedJsonFile(
  fileKey: string,
  fileLabel: string,
  beforeRaw: unknown,
  afterRaw: unknown,
): SemanticChangeEntry[] {
  const beforeMap = isPlainRecord(beforeRaw) ? beforeRaw : {};
  const afterMap = isPlainRecord(afterRaw) ? afterRaw : {};
  const category = fileKeyToCategory(fileKey);

  // Singleton config files (balance-tuning, custom-trainers-config) diff top-level keys directly
  if (fileKey === "balance-tuning" || fileKey === "custom-trainers-config") {
    const diffs = diffRecordFields(beforeMap, afterMap);
    if (diffs.length === 0) {
      return [];
    }
    return [
      {
        id: `${fileKey}:__root__`,
        fileKey,
        fileLabel,
        category,
        entityKey: "__root__",
        entityName: fileKey === "balance-tuning" ? "Game Balance Knobs" : "Custom Trainer Spawn Density",
        subtitle: fileLabel,
        action: "edited",
        summary: diffs
          .slice(0, 3)
          .map(d => `${d.field} ${d.before ?? "—"} → ${d.after ?? "—"}`)
          .join(" · "),
        fieldDiffs: diffs.slice(0, 24),
        rawBefore: beforeMap,
        rawAfter: afterMap,
      },
    ];
  }

  const allKeys = [...new Set([...Object.keys(beforeMap), ...Object.keys(afterMap)])].sort();
  const entries: SemanticChangeEntry[] = [];

  for (const key of allKeys) {
    const bVal = beforeMap[key];
    const aVal = afterMap[key];
    if (canonicalJson(bVal) === canonicalJson(aVal)) {
      continue;
    }
    const action: "created" | "edited" | "removed" =
      bVal === undefined ? "created" : aVal === undefined ? "removed" : "edited";

    const bRec = isPlainRecord(bVal) ? bVal : {};
    const aRec = isPlainRecord(aVal) ? aVal : {};
    const activeRec = action === "removed" ? bRec : aRec;

    let entityName = humanizeConst(key);
    let subtitle = fileLabel;
    let speciesConst: string | undefined;
    let fieldDiffs: SemanticFieldDiff[] = [];

    if (fileKey === "species-tuning") {
      speciesConst = key;
      subtitle = "Species Tuning";
      if (bRec.cost !== aRec.cost) {
        fieldDiffs.push({
          field: "Starter Cost",
          before: bRec.cost === undefined ? null : String(bRec.cost),
          after: aRec.cost === undefined ? null : String(aRec.cost),
        });
      }
      if (bRec.eggTier !== aRec.eggTier) {
        fieldDiffs.push({
          field: "Egg Tier",
          before: bRec.eggTier === undefined ? null : String(bRec.eggTier),
          after: aRec.eggTier === undefined ? null : String(aRec.eggTier),
        });
      }
      fieldDiffs.push(...diffRecordFields(bRec, aRec, new Set(["cost", "eggTier"])));
    } else if (fileKey === "egg-moves") {
      speciesConst = key;
      subtitle = "Egg Moves";
      const bArr = Array.isArray(bVal) ? bVal : [];
      const aArr = Array.isArray(aVal) ? aVal : [];
      const maxLen = Math.max(bArr.length, aArr.length);
      for (let i = 0; i < maxLen; i++) {
        if (bArr[i] !== aArr[i]) {
          fieldDiffs.push({
            field: `Egg Move #${i + 1}`,
            before: bArr[i] ? humanizeConst(String(bArr[i])) : null,
            after: aArr[i] ? humanizeConst(String(aArr[i])) : null,
            refKind: "move",
            ...(bArr[i] ? { beforeTokens: [buildMoveToken(bArr[i])] } : {}),
            ...(aArr[i] ? { afterTokens: [buildMoveToken(aArr[i])] } : {}),
          });
        }
      }
    } else if (fileKey === "learnsets") {
      speciesConst = key;
      subtitle = "Level-Up Learnset";
      fieldDiffs = diffLearnsetEntries(bVal, aVal);
    } else if (fileKey === "tm-learnsets") {
      speciesConst = key;
      subtitle = "TM Learnset";
      fieldDiffs = diffSimpleStringArray("TMs", bVal, aVal, "move");
    } else if (fileKey === "species-abilities") {
      speciesConst = key;
      subtitle = "Species Abilities & Innates";
      if (canonicalJson(bRec.abilities) !== canonicalJson(aRec.abilities)) {
        fieldDiffs.push(...diffSimpleStringArray("Abilities", bRec.abilities, aRec.abilities, "ability"));
      }
      if (canonicalJson(bRec.innates) !== canonicalJson(aRec.innates)) {
        fieldDiffs.push(...diffSimpleStringArray("Innates", bRec.innates, aRec.innates, "ability"));
      }
      fieldDiffs.push(...diffRecordFields(bRec, aRec, new Set(["abilities", "innates"])));
    } else if (fileKey === "item-tuning") {
      subtitle = "Reward Pool Tuning";
      entityName = humanizeConst(key);
      fieldDiffs = diffRecordFields(bRec, aRec);
      if (fieldDiffs.length > 0) {
        fieldDiffs[0].refKind = "item";
      }
    } else if (fileKey === "custom-abilities") {
      entityName = String(activeRec.name || humanizeConst(key));
      subtitle = `Ability Studio · #${activeRec.id ?? key}`;
      if (bRec.name !== aRec.name) {
        fieldDiffs.push({
          field: "Name",
          before: bRec.name ? String(bRec.name) : null,
          after: aRec.name ? String(aRec.name) : null,
          refKind: "ability",
          ...(bRec.name ? { beforeTokens: [buildAbilityToken(bRec.name)] } : {}),
          ...(aRec.name ? { afterTokens: [buildAbilityToken(aRec.name)] } : {}),
        });
      }
      if (bRec.description !== aRec.description) {
        fieldDiffs.push({
          field: "Description",
          before: bRec.description ? String(bRec.description) : null,
          after: aRec.description ? String(aRec.description) : null,
        });
      }
      if (canonicalJson(bRec.composition) !== canonicalJson(aRec.composition)) {
        const bRules = Array.isArray(bRec.composition) ? bRec.composition : [];
        const aRules = Array.isArray(aRec.composition) ? aRec.composition : [];
        const maxR = Math.max(bRules.length, aRules.length);
        for (let i = 0; i < maxR; i++) {
          if (canonicalJson(bRules[i]) !== canonicalJson(aRules[i])) {
            fieldDiffs.push({
              field: `Rule #${i + 1}`,
              before: bRules[i] ? summarizeRuleV2(bRules[i]) : null,
              after: aRules[i] ? summarizeRuleV2(aRules[i]) : null,
            });
          }
        }
      }
      fieldDiffs.push(
        ...diffRecordFields(bRec, aRec, new Set(["name", "description", "composition", "id", "version"])),
      );
    } else if (fileKey === "custom-items") {
      entityName = String(activeRec.name || humanizeConst(key));
      subtitle = `Item Studio · ${String(activeRec.tier || "CUSTOM")}`;
      for (const [fk, lbl] of [
        ["name", "Name"],
        ["description", "Description"],
        ["tier", "Shop Tier"],
        ["weight", "Drop Weight"],
        ["maxStack", "Stack Cap"],
        ["kind", "Item Kind"],
      ] as const) {
        if (canonicalJson(bRec[fk]) !== canonicalJson(aRec[fk])) {
          fieldDiffs.push({
            field: lbl,
            before: bRec[fk] === undefined ? null : fmtScalar(bRec[fk]),
            after: aRec[fk] === undefined ? null : fmtScalar(aRec[fk]),
            ...(fk === "name"
              ? {
                  refKind: "item" as const,
                  ...(bRec.name ? { beforeTokens: [buildItemToken(bRec.name)] } : {}),
                  ...(aRec.name ? { afterTokens: [buildItemToken(aRec.name)] } : {}),
                }
              : {}),
          });
        }
      }
      if (canonicalJson(bRec.composition) !== canonicalJson(aRec.composition)) {
        const bRules = Array.isArray(bRec.composition) ? bRec.composition : [];
        const aRules = Array.isArray(aRec.composition) ? aRec.composition : [];
        fieldDiffs.push({
          field: "Battle Rules",
          before: bRules.length > 0 ? bRules.map(summarizeRuleV2).join(" ; ") : null,
          after: aRules.length > 0 ? aRules.map(summarizeRuleV2).join(" ; ") : null,
        });
      }
      fieldDiffs.push(
        ...diffRecordFields(
          bRec,
          aRec,
          new Set(["name", "description", "tier", "weight", "maxStack", "kind", "composition", "iconDataUrl"]),
        ),
      );
    } else if (fileKey === "custom-moves") {
      entityName = String(activeRec.name || humanizeConst(key));
      subtitle = `Move Studio · #${activeRec.id ?? key}`;
      const fmtStats = (r: Record<string, unknown>) =>
        Object.keys(r).length === 0
          ? null
          : `${r.type || "?"} · ${r.category || "?"} · ${r.power ?? "—"} BP · ${r.accuracy ?? "—"}% Acc · ${r.pp ?? "—"} PP`;
      const bStat = fmtStats(bRec);
      const aStat = fmtStats(aRec);
      if (bStat !== aStat) {
        fieldDiffs.push({
          field: "Core Stats",
          before: bStat,
          after: aStat,
          refKind: "move",
          ...(aRec.name ? { afterTokens: [buildMoveToken(aRec.name)] } : {}),
        });
      }
      if (bRec.description !== aRec.description) {
        fieldDiffs.push({
          field: "Description",
          before: bRec.description ? String(bRec.description) : null,
          after: aRec.description ? String(aRec.description) : null,
        });
      }
      if (
        bRec.animSourceMoveId !== aRec.animSourceMoveId
        || canonicalJson(bRec.animRecolor) !== canonicalJson(aRec.animRecolor)
      ) {
        const fmtVfx = (r: Record<string, unknown>) => {
          if (!r.animSourceMoveId) {
            return null;
          }
          const rc = isPlainRecord(r.animRecolor) ? r.animRecolor : null;
          const rcParts = rc
            ? [
                rc.tint ? `tint ${rc.tint}` : "",
                rc.hue ? `hue ${rc.hue}°` : "",
                rc.scale && rc.scale !== 1 ? `${rc.scale}×` : "",
                rc.invert ? "invert" : "",
              ]
                .filter(Boolean)
                .join(", ")
            : "";
          return `Move #${r.animSourceMoveId}${rcParts ? ` (${rcParts})` : ""}`;
        };
        fieldDiffs.push({
          field: "Animation & VFX",
          before: fmtVfx(bRec),
          after: fmtVfx(aRec),
          refKind: "move",
          ...(typeof bRec.animSourceMoveId === "number"
            ? { beforeTokens: [buildMoveToken(bRec.animSourceMoveId)] }
            : {}),
          ...(typeof aRec.animSourceMoveId === "number"
            ? { afterTokens: [buildMoveToken(aRec.animSourceMoveId)] }
            : {}),
        });
      }
      for (const [k, lbl] of [
        ["flags", "Flags"],
        ["nativeBlocks", "Native Move Blocks"],
        ["borrowedAttrs", "Borrowed Attrs"],
        ["abilityHooks", "Ability Hooks"],
        ["auras", "Battle Auras"],
        ["itemEffects", "Item Effects"],
      ] as const) {
        if (canonicalJson(bRec[k]) !== canonicalJson(aRec[k])) {
          const summarizeList = (arr: unknown) => {
            if (!Array.isArray(arr) || arr.length === 0) {
              return null;
            }
            return arr
              .map(x =>
                typeof x === "string"
                  ? humanizeConst(x)
                  : isPlainRecord(x)
                    ? String(x.label || x.name || x.block || x.moment || x.sourceMoveId || "block")
                    : String(x),
              )
              .join(", ");
          };
          fieldDiffs.push({ field: lbl, before: summarizeList(bRec[k]), after: summarizeList(aRec[k]) });
        }
      }
    } else if (fileKey === "custom-encounters") {
      entityName = String(activeRec.title || humanizeConst(key));
      subtitle = `Mystery Encounter · ${String(activeRec.tier || "ULTRA")}${activeRec.enabled ? " · LIVE" : " · DRAFT"}`;
      const leadActor = Array.isArray((activeRec.stage as Record<string, unknown> | undefined)?.actors)
        ? ((activeRec.stage as Record<string, unknown>).actors as Record<string, unknown>[])[0]
        : undefined;
      if (leadActor?.kind === "species" && leadActor.speciesId) {
        speciesConst = `SPECIES_ID_${leadActor.speciesId}`;
      }
      for (const [k, lbl] of [
        ["title", "Title"],
        ["tier", "Tier"],
        ["enabled", "Live Status"],
        ["biomeMode", "Biome Mode"],
        ["biomes", "Biomes"],
        ["waveRange", "Wave Range"],
        ["exactWaves", "Exact Waves"],
        ["guaranteedOnExactWaves", "Guaranteed Exact Wave"],
      ] as const) {
        if (canonicalJson(bRec[k]) !== canonicalJson(aRec[k])) {
          fieldDiffs.push({
            field: lbl,
            before: bRec[k] === undefined ? null : fmtScalar(bRec[k]),
            after: aRec[k] === undefined ? null : fmtScalar(aRec[k]),
          });
        }
      }
      if (canonicalJson(bRec.options) !== canonicalJson(aRec.options)) {
        const fmtOpts = (opts: unknown) =>
          Array.isArray(opts) && opts.length > 0
            ? opts.map((o, i) => `${i + 1}) ${isPlainRecord(o) ? String(o.label || "Option") : "Option"}`).join(" · ")
            : null;
        fieldDiffs.push({ field: "Options", before: fmtOpts(bRec.options), after: fmtOpts(aRec.options) });
      }
      if (canonicalJson(bRec.stage) !== canonicalJson(aRec.stage)) {
        const fmtStage = (st: unknown) => {
          if (!isPlainRecord(st)) {
            return null;
          }
          const acts = Array.isArray(st.actors) ? st.actors.length : 0;
          const tint = st.stageTint ? ` · tint ${st.stageTint}` : "";
          return `${acts} actor${acts === 1 ? "" : "s"}${tint}`;
        };
        fieldDiffs.push({ field: "Stage & Cast", before: fmtStage(bRec.stage), after: fmtStage(aRec.stage) });
      }
    } else if (fileKey === "custom-trainers" || fileKey === "trainer-tuning") {
      entityName = String(activeRec.name || humanizeConst(key));
      subtitle = fileKey === "custom-trainers" ? "Custom Trainer" : "Trainer Tuning";
      const partyA = Array.isArray(aRec.party) ? aRec.party : [];
      const partyB = Array.isArray(bRec.party) ? bRec.party : [];
      const firstSp =
        (partyA[0] as Record<string, unknown> | undefined)?.species
        || (partyB[0] as Record<string, unknown> | undefined)?.species;
      if (typeof firstSp === "string" && firstSp.startsWith("SPECIES_")) {
        speciesConst = firstSp;
      }
      if (canonicalJson(partyB) !== canonicalJson(partyA)) {
        const maxSlots = Math.max(partyB.length, partyA.length);
        const fmtSlot = (sl: unknown) => {
          if (!isPlainRecord(sl)) {
            return null;
          }
          const sp = sl.species ? humanizeConst(String(sl.species)) : "Slot";
          const items = Array.isArray(sl.heldItems)
            ? sl.heldItems.map(h => (isPlainRecord(h) && h.item ? humanizeConst(String(h.item)) : "")).filter(Boolean)
            : [];
          const moves = Array.isArray(sl.moves) ? sl.moves.filter(Boolean).map(m => humanizeConst(String(m))) : [];
          return `${sp}${items.length > 0 ? ` @ ${items.join("/")}` : ""}${moves.length > 0 ? ` (${moves.slice(0, 4).join(", ")})` : ""}`;
        };
        for (let i = 0; i < maxSlots; i++) {
          if (canonicalJson(partyB[i]) !== canonicalJson(partyA[i])) {
            fieldDiffs.push({
              field: `Party Slot #${i + 1}`,
              before: fmtSlot(partyB[i]),
              after: fmtSlot(partyA[i]),
            });
          }
        }
      }
      fieldDiffs.push(...diffRecordFields(bRec, aRec, new Set(["party"])));
    } else if (fileKey === "custom-mons") {
      speciesConst = key;
      entityName = String(activeRec.name || humanizeConst(key));
      subtitle = "Custom Pokémon";
      fieldDiffs = diffRecordFields(bRec, aRec, new Set(["sprites"]));
    } else {
      fieldDiffs =
        isPlainRecord(bVal) || isPlainRecord(aVal)
          ? diffRecordFields(bRec, aRec)
          : [
              {
                field: fileLabel,
                before: bVal === undefined ? null : fmtScalar(bVal),
                after: aVal === undefined ? null : fmtScalar(aVal),
              },
            ];
    }

    if (fieldDiffs.length === 0) {
      fieldDiffs.push({
        field: "Entry",
        before: action === "created" ? null : fmtScalar(bVal),
        after: action === "removed" ? null : fmtScalar(aVal),
      });
    }

    const summary =
      action === "created"
        ? `Created ${entityName}${fieldDiffs[0]?.after ? ` · ${fieldDiffs[0].after}` : ""}`
        : action === "removed"
          ? `Removed ${entityName}`
          : fieldDiffs
              .slice(0, 2)
              .map(d =>
                d.before && d.after
                  ? `${d.field}: ${d.before} → ${d.after}`
                  : d.after
                    ? `+ ${d.field}: ${d.after}`
                    : `− ${d.field}: ${d.before}`,
              )
              .join(" · ");

    entries.push({
      id: `${fileKey}:${key}`,
      fileKey,
      fileLabel,
      category,
      entityKey: key,
      entityName,
      subtitle,
      ...(speciesConst ? { speciesConst } : {}),
      action,
      summary: summary.slice(0, 180),
      fieldDiffs: fieldDiffs.slice(0, 24),
      rawBefore: bVal ?? null,
      rawAfter: aVal ?? null,
    });
  }

  return entries;
}

/**
 * Surgically revert either a single `entityKey` OR all keys touched by a commit (`beforeCommit` vs `afterCommit`)
 * onto the current live file (`latestLive`) without clobbering unrelated later edits by other teammates!
 */
export function computeSurgicalRevertResult(
  latestLive: Record<string, unknown>,
  beforeCommit: Record<string, unknown>,
  afterCommit: Record<string, unknown>,
  entityKey?: string,
): { merged: Record<string, unknown>; delta: Record<string, unknown>; restoredKeys: string[] } {
  const merged: Record<string, unknown> = { ...latestLive };
  const delta: Record<string, unknown> = {};
  const restoredKeys: string[] = [];

  const keysToRestore: string[] = [];
  if (entityKey && entityKey !== "__root__") {
    keysToRestore.push(entityKey);
  } else {
    const allKeys = new Set([...Object.keys(beforeCommit), ...Object.keys(afterCommit)]);
    for (const k of allKeys) {
      if (canonicalJson(beforeCommit[k]) !== canonicalJson(afterCommit[k])) {
        keysToRestore.push(k);
      }
    }
  }

  for (const k of keysToRestore) {
    if (beforeCommit[k] === undefined) {
      // The commit created this key -> reverting removes it!
      if (k in merged) {
        delete merged[k];
      }
      delta[k] = null;
      restoredKeys.push(k);
    } else {
      merged[k] = structuredClone(beforeCommit[k]);
      delta[k] = structuredClone(beforeCommit[k]);
      restoredKeys.push(k);
    }
  }

  return { merged, delta, restoredKeys };
}
