/**
 * Change History, Semantic Diff Engine & Auditable Per-Entity Revert
 * for `er-editor-api`.
 */

import { TIMELINE_DEFAULTS } from "../../../src/data/elite-redux/timeline-studio/er-timeline-core";

export type HistoryScope = "staff" | "reversion" | "code";
export type HistoryCategory =
  | "species"
  | "abilities"
  | "items"
  | "moves"
  | "conditions"
  | "encounters"
  | "trainers"
  | "world"
  | "balance"
  | "timeline"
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

export interface SemanticRefToken {
  label: string;
  refKind: "move" | "ability" | "item" | "species" | "biome";
  refId?: string | number;
  prefix?: string;
  suffix?: string;
}

/**
 * Sparse override & tuning files modify existing game species/items/knobs —
 * adding a key for the first time edits that entity from its ER 2.65 default,
 * it NEVER creates a new Pokémon or item!
 */
const OVERRIDE_FILE_KEYS = new Set([
  "biome-overrides",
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

export interface SemanticFieldDiff {
  field: string;
  before: string | null;
  after: string | null;
  refKind?: "move" | "ability" | "item" | "species" | "biome";
  beforeTokens?: SemanticRefToken[];
  afterTokens?: SemanticRefToken[];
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
  emptyCommit?: boolean;
  entries: SemanticChangeEntry[];
  codeFiles: CodeFileDiffSummary[];
}

const EGG_TIER_NAMES: Record<number, string> = {
  0: "Common",
  1: "Rare",
  2: "Epic",
  3: "Legendary",
  4: "Manaphy",
};

export function formatEggTier(v: unknown): string | null {
  if (v === undefined || v === null) {
    return null;
  }
  if (typeof v === "number" && v in EGG_TIER_NAMES) {
    return EGG_TIER_NAMES[v];
  }
  const s = String(v).trim();
  if (/^[0-4]$/.test(s)) {
    return EGG_TIER_NAMES[Number(s)];
  }
  return s ? humanizeConst(s) : null;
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
    case "custom-conditions":
      return "conditions";
    case "biome-overrides":
      return "world";
    case "custom-encounters":
      return "encounters";
    case "trainer-tuning":
    case "custom-trainers":
    case "custom-trainers-config":
      return "trainers";
    case "balance-tuning":
      return "balance";
    case "mode-timeline-overrides":
      return "timeline";
    default:
      return "code";
  }
}

export function parseCommitMessage(message: string, gitAuthorName: string): ParsedCommitMeta {
  const firstLine =
    String(message || "")
      .split(/\r?\n/)[0]
      ?.trim() || "(no message)";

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

function summarizeComponentRuleV1(rule: unknown): string {
  if (!isPlainRecord(rule)) {
    return "Component Rule";
  }
  const effs = Array.isArray(rule.effects)
    ? rule.effects
        .map(e =>
          isPlainRecord(e)
            ? String(e.attrType || "Effect")
                .replace(/AbAttr$/, "")
                .replace(/([a-z])([A-Z])/g, "$1 $2")
            : "",
        )
        .filter(Boolean)
    : [];
  return effs.length > 0 ? effs.join(" + ") : "Borrowed Ability Rule";
}

function buildMoveToken(raw: unknown, prefix?: string): SemanticRefToken {
  const num = typeof raw === "number" ? raw : /^\d+$/.test(String(raw ?? "")) ? Number(raw) : null;
  if (num !== null) {
    return {
      label: `Move #${num}`,
      refKind: "move",
      refId: num,
      ...(prefix ? { prefix } : {}),
    };
  }
  const s = String(raw || "");
  return {
    label: /^[A-Z0-9_]+$/.test(s) ? humanizeConst(s) : s,
    refKind: "move",
    refId: s,
    ...(prefix ? { prefix } : {}),
  };
}

function buildAbilityToken(raw: unknown): SemanticRefToken {
  const num = typeof raw === "number" ? raw : /^\d+$/.test(String(raw ?? "")) ? Number(raw) : null;
  if (num !== null) {
    return {
      label: num === 0 ? "None" : `Ability #${num}`,
      refKind: "ability",
      refId: num,
    };
  }
  const s = String(raw || "");
  return {
    label: /^[A-Z0-9_]+$/.test(s) ? humanizeConst(s) : s,
    refKind: "ability",
    refId: s,
  };
}

function buildItemToken(raw: unknown): SemanticRefToken {
  const s = String(raw || "");
  return {
    label: /^[A-Z0-9_]+$/.test(s) ? humanizeConst(s) : s,
    refKind: "item",
    refId: s,
  };
}

function buildBiomeToken(raw: unknown): SemanticRefToken {
  const num = typeof raw === "number" ? raw : /^\d+$/.test(String(raw ?? "")) ? Number(raw) : null;
  return {
    label: num === null ? humanizeConst(String(raw || "")) : `Biome #${num}`,
    refKind: "biome",
    refId: num ?? String(raw || ""),
  };
}

function diffSimpleRefArray(
  field: string,
  beforeArr: unknown,
  afterArr: unknown,
  refKind: "move" | "ability" | "item",
): SemanticFieldDiff[] {
  const normVal = (x: unknown) => (typeof x === "number" ? x : /^\d+$/.test(String(x ?? "")) ? Number(x) : String(x));
  const bList = Array.isArray(beforeArr) ? beforeArr.map(normVal) : [];
  const aList = Array.isArray(afterArr) ? afterArr.map(normVal) : [];
  const bSet = new Set(bList.map(String));
  const aSet = new Set(aList.map(String));
  const removed = bList.filter(x => !aSet.has(String(x)));
  const added = aList.filter(x => !bSet.has(String(x)));
  if (removed.length === 0 && added.length === 0) {
    return [];
  }
  const mkTok = (x: string | number) =>
    refKind === "move" ? buildMoveToken(x) : refKind === "ability" ? buildAbilityToken(x) : buildItemToken(x);
  const bToks = removed.map(mkTok);
  const aToks = added.map(mkTok);
  return [
    {
      field,
      before: bToks.length > 0 ? bToks.map(t => t.label).join(", ") : null,
      after: aToks.length > 0 ? aToks.map(t => t.label).join(", ") : null,
      refKind,
      ...(bToks.length > 0 ? { beforeTokens: bToks } : {}),
      ...(aToks.length > 0 ? { afterTokens: aToks } : {}),
    },
  ];
}

function diffLearnsetEntries(beforeArr: unknown, afterArr: unknown): SemanticFieldDiff[] {
  const parse = (entry: unknown): { key: string; token: SemanticRefToken } => {
    if (Array.isArray(entry) && entry.length >= 2) {
      const lv = Number(entry[0]);
      const mv = entry[1];
      const tok = buildMoveToken(mv, Number.isFinite(lv) ? `Lv.${lv}` : undefined);
      return { key: `${lv}:${mv}`, token: tok };
    }
    const tok = buildMoveToken(entry);
    return { key: String(entry), token: tok };
  };
  const bItems = (Array.isArray(beforeArr) ? beforeArr : []).map(parse);
  const aItems = (Array.isArray(afterArr) ? afterArr : []).map(parse);
  const bKeys = new Set(bItems.map(x => x.key));
  const aKeys = new Set(aItems.map(x => x.key));
  const removed = bItems.filter(x => !aKeys.has(x.key)).map(x => x.token);
  const added = aItems.filter(x => !bKeys.has(x.key)).map(x => x.token);
  if (removed.length === 0 && added.length === 0) {
    return [];
  }
  return [
    {
      field: "Level-Up Moves",
      before: removed.length > 0 ? removed.map(t => (t.prefix ? `${t.prefix} ${t.label}` : t.label)).join(", ") : null,
      after: added.length > 0 ? added.map(t => (t.prefix ? `${t.prefix} ${t.label}` : t.label)).join(", ") : null,
      refKind: "move",
      ...(removed.length > 0 ? { beforeTokens: removed } : {}),
      ...(added.length > 0 ? { afterTokens: added } : {}),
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

export function diffManagedJsonFile(
  fileKey: string,
  fileLabel: string,
  beforeRaw: unknown,
  afterRaw: unknown,
): SemanticChangeEntry[] {
  const beforeMap = isPlainRecord(beforeRaw) ? beforeRaw : {};
  const afterMap = isPlainRecord(afterRaw) ? afterRaw : {};
  const category = fileKeyToCategory(fileKey);

  if (fileKey === TIMELINE_FILE_KEY) {
    return diffTimelineOverrides(fileLabel, beforeMap, afterMap);
  }
  if (fileKey === "biome-overrides") {
    const bBiomes = isPlainRecord(beforeMap.biomes) ? beforeMap.biomes : {};
    const aBiomes = isPlainRecord(afterMap.biomes) ? afterMap.biomes : {};
    const aMeta = isPlainRecord(afterMap.meta) ? afterMap.meta : {};
    const biomeKeys = [...new Set([...Object.keys(bBiomes), ...Object.keys(aBiomes)])].sort();
    const out: SemanticChangeEntry[] = [];
    const fmtLinks = (links: unknown): string | null => {
      if (!Array.isArray(links)) {
        return null;
      }
      return links
        .map(l => (Array.isArray(l) ? `${humanizeConst(String(l[0]))} (1 in ${l[1]})` : humanizeConst(String(l))))
        .join(", ");
    };
    for (const bKey of biomeKeys) {
      const bv = bBiomes[bKey];
      const av = aBiomes[bKey];
      if (canonicalJson(bv) === canonicalJson(av)) {
        continue;
      }
      const bRec = isPlainRecord(bv) ? bv : {};
      const aRec = isPlainRecord(av) ? av : {};
      const isReset = av === undefined || av === null;
      const diffs: SemanticFieldDiff[] = [];
      if (isReset) {
        diffs.push({ field: "Overlay", before: "Modified", after: "Reset to Vanilla" });
      } else {
        if (canonicalJson(bRec.biomeLinks) !== canonicalJson(aRec.biomeLinks)) {
          diffs.push({ field: "Routes", before: fmtLinks(bRec.biomeLinks), after: fmtLinks(aRec.biomeLinks) });
        }
        if (canonicalJson(bRec.pokemonPool) !== canonicalJson(aRec.pokemonPool)) {
          const countCells = (p: unknown) => (isPlainRecord(p) ? Object.keys(p).length : 0);
          diffs.push({
            field: "Wild Spawns",
            before: bRec.pokemonPool ? `${countCells(bRec.pokemonPool)} tier override(s)` : "Vanilla",
            after: aRec.pokemonPool ? `${countCells(aRec.pokemonPool)} tier override(s)` : "Vanilla",
          });
        }
        if (canonicalJson(bRec.trainerPool) !== canonicalJson(aRec.trainerPool)) {
          diffs.push({
            field: "Trainer Pool",
            before: bRec.trainerPool ? "Modified" : "Vanilla",
            after: aRec.trainerPool ? "Modified" : "Vanilla",
          });
        }
        if (bRec.trainerChance !== aRec.trainerChance) {
          const fmtOdds = (v: unknown) => (typeof v === "number" ? (v === 0 ? "No trainers" : `1 in ${v}`) : "Vanilla");
          diffs.push({
            field: "Trainer Odds",
            before: fmtOdds(bRec.trainerChance),
            after: fmtOdds(aRec.trainerChance),
          });
        }
        if (canonicalJson(bRec.weatherPool) !== canonicalJson(aRec.weatherPool)) {
          diffs.push({
            field: "Weather Pool",
            before: bRec.weatherPool ? "Modified" : "Vanilla",
            after: aRec.weatherPool ? "Modified" : "Vanilla",
          });
        }
        if (canonicalJson(bRec.terrainPool) !== canonicalJson(aRec.terrainPool)) {
          diffs.push({
            field: "Terrain Pool",
            before: bRec.terrainPool ? "Modified" : "Vanilla",
            after: aRec.terrainPool ? "Modified" : "Vanilla",
          });
        }
        if (canonicalJson(bRec.rules) !== canonicalJson(aRec.rules)) {
          diffs.push({ field: "Identity Rules", before: fmtScalar(bRec.rules), after: fmtScalar(aRec.rules) });
        }
        if (canonicalJson(bRec.economy) !== canonicalJson(aRec.economy)) {
          diffs.push({ field: "Market Economy", before: fmtScalar(bRec.economy), after: fmtScalar(aRec.economy) });
        }
        if (canonicalJson(bRec.encounters) !== canonicalJson(aRec.encounters)) {
          diffs.push({ field: "Encounters", before: fmtScalar(bRec.encounters), after: fmtScalar(aRec.encounters) });
        }
        if (canonicalJson(bRec.itemFlavor) !== canonicalJson(aRec.itemFlavor)) {
          diffs.push({
            field: "Enemy Held Items",
            before: fmtScalar(bRec.itemFlavor),
            after: fmtScalar(aRec.itemFlavor),
          });
        }
        if (bRec.bgm !== aRec.bgm) {
          diffs.push({ field: "BGM", before: fmtScalar(bRec.bgm), after: fmtScalar(aRec.bgm) });
        }
      }
      const ackNote =
        typeof aMeta.lastAckReason === "string" && aMeta.lastAckReason ? ` · Ack: "${aMeta.lastAckReason}"` : "";
      out.push({
        id: `biome-overrides:biomes.${bKey}`,
        fileKey,
        fileLabel,
        category,
        entityKey: `biomes.${bKey}`,
        entityName: humanizeConst(bKey),
        subtitle: `Biome & World · ${bKey}${ackNote}`,
        action: "edited",
        summary:
          diffs
            .slice(0, 3)
            .map(d => `${d.field}: ${d.before ?? "Vanilla"} → ${d.after ?? "Vanilla"}`)
            .join(" · ") || "Updated biome overlay",
        fieldDiffs: diffs.slice(0, 24),
        rawBefore: bv ?? null,
        rawAfter: av ?? null,
      });
    }
    return out;
  }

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
    const isOverrideFile = OVERRIDE_FILE_KEYS.has(fileKey);
    const isOverrideReset = isOverrideFile && aVal === undefined;
    const action: "created" | "edited" | "removed" = isOverrideFile
      ? "edited"
      : bVal === undefined
        ? "created"
        : aVal === undefined
          ? "removed"
          : "edited";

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
          before: formatEggTier(bRec.eggTier),
          after: formatEggTier(aRec.eggTier),
        });
      }
      if (bRec.name !== aRec.name) {
        fieldDiffs.push({
          field: "Display Name",
          before: typeof bRec.name === "string" ? bRec.name : null,
          after: typeof aRec.name === "string" ? aRec.name : null,
        });
      }
      fieldDiffs.push(...diffRecordFields(bRec, aRec, new Set(["cost", "eggTier", "name"])));
    } else if (fileKey === "egg-moves") {
      speciesConst = key;
      subtitle = "Egg Moves";
      const bArr = Array.isArray(bVal) ? bVal : [];
      const aArr = Array.isArray(aVal) ? aVal : [];
      const maxLen = Math.max(bArr.length, aArr.length);
      for (let i = 0; i < maxLen; i++) {
        if (bArr[i] !== aArr[i]) {
          const bTok = bArr[i] === undefined ? null : buildMoveToken(bArr[i]);
          const aTok = aArr[i] === undefined ? null : buildMoveToken(aArr[i]);
          fieldDiffs.push({
            field: `Egg Move #${i + 1}`,
            before: bTok ? bTok.label : null,
            after: aTok ? aTok.label : null,
            refKind: "move",
            ...(bTok ? { beforeTokens: [bTok] } : {}),
            ...(aTok ? { afterTokens: [aTok] } : {}),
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
      fieldDiffs = diffSimpleRefArray("TMs", bVal, aVal, "move");
    } else if (fileKey === "species-abilities") {
      speciesConst = key;
      subtitle = "Species Abilities & Innates";
      for (const [slotKey, slotLabel] of [
        ["ability1", "Ability 1"],
        ["ability2", "Ability 2"],
        ["hidden", "Hidden Ability"],
      ] as const) {
        if (bRec[slotKey] !== aRec[slotKey]) {
          const bTok = bRec[slotKey] === undefined ? null : buildAbilityToken(bRec[slotKey]);
          const aTok = aRec[slotKey] === undefined ? null : buildAbilityToken(aRec[slotKey]);
          fieldDiffs.push({
            field: slotLabel,
            before: bTok ? bTok.label : null,
            after: aTok ? aTok.label : null,
            refKind: "ability",
            ...(bTok ? { beforeTokens: [bTok] } : {}),
            ...(aTok ? { afterTokens: [aTok] } : {}),
          });
        }
      }
      if (canonicalJson(bRec.innates) !== canonicalJson(aRec.innates)) {
        const bInn = Array.isArray(bRec.innates) ? bRec.innates : [];
        const aInn = Array.isArray(aRec.innates) ? aRec.innates : [];
        const maxI = Math.max(bInn.length, aInn.length);
        for (let i = 0; i < maxI; i++) {
          if (bInn[i] !== aInn[i]) {
            const bTok = bInn[i] === undefined ? null : buildAbilityToken(bInn[i]);
            const aTok = aInn[i] === undefined ? null : buildAbilityToken(aInn[i]);
            fieldDiffs.push({
              field: `Innate #${i + 1}`,
              before: bTok ? bTok.label : null,
              after: aTok ? aTok.label : null,
              refKind: "ability",
              ...(bTok ? { beforeTokens: [bTok] } : {}),
              ...(aTok ? { afterTokens: [aTok] } : {}),
            });
          }
        }
      }
      if (canonicalJson(bRec.abilities) !== canonicalJson(aRec.abilities)) {
        fieldDiffs.push(...diffSimpleRefArray("Abilities", bRec.abilities, aRec.abilities, "ability"));
      }
    } else if (fileKey === "item-tuning") {
      subtitle = "Reward Pool Tuning";
      entityName = humanizeConst(key);
      fieldDiffs = diffRecordFields(bRec, aRec);
      if (fieldDiffs.length > 0) {
        fieldDiffs[0].refKind = "item";
        fieldDiffs[0].afterTokens = [buildItemToken(key)];
      }
    } else if (fileKey === "custom-abilities") {
      entityName = String(activeRec.name || humanizeConst(key));
      subtitle = `Custom Ability · #${activeRec.id ?? key}`;
      if (bRec.name !== aRec.name) {
        fieldDiffs.push({
          field: "Ability",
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
      if (canonicalJson(bRec.componentRules) !== canonicalJson(aRec.componentRules)) {
        const bComp = Array.isArray(bRec.componentRules) ? bRec.componentRules : [];
        const aComp = Array.isArray(aRec.componentRules) ? aRec.componentRules : [];
        const maxC = Math.max(bComp.length, aComp.length);
        for (let i = 0; i < maxC; i++) {
          if (canonicalJson(bComp[i]) !== canonicalJson(aComp[i])) {
            fieldDiffs.push({
              field: `Component #${i + 1}`,
              before: bComp[i] ? summarizeComponentRuleV1(bComp[i]) : null,
              after: aComp[i] ? summarizeComponentRuleV1(aComp[i]) : null,
            });
          }
        }
      }
      fieldDiffs.push(
        ...diffRecordFields(
          bRec,
          aRec,
          new Set(["name", "description", "composition", "componentRules", "rules", "id", "version"]),
        ),
      );
    } else if (fileKey === "custom-items") {
      entityName = String(activeRec.name || humanizeConst(key));
      subtitle = `Custom Item · ${String(activeRec.tier || "CUSTOM")}`;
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
          new Set([
            "name",
            "description",
            "tier",
            "weight",
            "maxStack",
            "kind",
            "composition",
            "iconDataUrl",
            "version",
          ]),
        ),
      );
    } else if (fileKey === "custom-moves") {
      entityName = String(activeRec.name || humanizeConst(key));
      subtitle = `Custom Move · #${activeRec.id ?? key}`;
      const fmtStats = (r: Record<string, unknown>) =>
        Object.keys(r).length === 0
          ? null
          : `${r.type || "?"} · ${r.category || "?"} · ${r.power ?? "—"} BP · ${r.accuracy ?? "—"}% Acc · ${r.pp ?? "—"} PP`;
      const bStat = fmtStats(bRec);
      const aStat = fmtStats(aRec);
      if (bRec.name !== aRec.name) {
        fieldDiffs.push({
          field: "Move",
          before: bRec.name ? String(bRec.name) : null,
          after: aRec.name ? String(aRec.name) : null,
          refKind: "move",
          ...(bRec.name ? { beforeTokens: [buildMoveToken(bRec.name)] } : {}),
          ...(aRec.name ? { afterTokens: [buildMoveToken(aRec.name)] } : {}),
        });
      }
      if (bStat !== aStat) {
        fieldDiffs.push({
          field: "Core Stats",
          before: bStat,
          after: aStat,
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
        || canonicalJson(bRec.animLayers) !== canonicalJson(aRec.animLayers)
      ) {
        const fmtRecolor = (rcRaw: unknown) => {
          const rc = isPlainRecord(rcRaw) ? rcRaw : null;
          if (!rc) {
            return "";
          }
          const colorPart =
            Array.isArray(rc.colors) && rc.colors.length >= 2
              ? `${rc.colorMode === "cycle" ? "cycle" : "gradient"} ${rc.colors.join("→")}`
              : rc.tint
                ? `tint ${rc.tint}`
                : "";
          const rcParts = [
            colorPart,
            rc.hue ? `hue ${rc.hue}°` : "",
            rc.scale && rc.scale !== 1 ? `${rc.scale}×` : "",
            rc.invert ? "invert" : "",
          ]
            .filter(Boolean)
            .join(", ");
          return rcParts ? ` (${rcParts})` : "";
        };
        const fmtVfx = (r: Record<string, unknown>) => {
          if (Array.isArray(r.animLayers) && r.animLayers.length > 0) {
            return r.animLayers
              .map(layer => {
                if (!isPlainRecord(layer) || typeof layer.animSourceMoveId !== "number") {
                  return null;
                }
                const delay = typeof layer.delayMs === "number" && layer.delayMs > 0 ? ` +${layer.delayMs}ms` : "";
                return `Move #${layer.animSourceMoveId}${delay}${fmtRecolor(layer.recolor)}`;
              })
              .filter(Boolean)
              .join(" + ");
          }
          if (!r.animSourceMoveId) {
            return null;
          }
          return `Move #${r.animSourceMoveId}${fmtRecolor(r.animRecolor)}`;
        };
        const buildLayerTokens = (r: Record<string, unknown>) => {
          if (Array.isArray(r.animLayers) && r.animLayers.length > 0) {
            return r.animLayers
              .filter(layer => isPlainRecord(layer) && typeof layer.animSourceMoveId === "number")
              .map(layer => {
                const l = layer as Record<string, unknown>;
                const delay = typeof l.delayMs === "number" && l.delayMs > 0 ? ` +${l.delayMs}ms` : "";
                const suffix = `${delay}${fmtRecolor(l.recolor)}`;
                return {
                  ...buildMoveToken(l.animSourceMoveId as number),
                  ...(suffix ? { suffix } : {}),
                };
              });
          }
          if (typeof r.animSourceMoveId === "number") {
            const suffix = fmtRecolor(r.animRecolor);
            return [{ ...buildMoveToken(r.animSourceMoveId), ...(suffix ? { suffix } : {}) }];
          }
          return [];
        };
        const bTokens = buildLayerTokens(bRec);
        const aTokens = buildLayerTokens(aRec);
        fieldDiffs.push({
          field: "Animation & VFX",
          before: fmtVfx(bRec),
          after: fmtVfx(aRec),
          refKind: "move",
          ...(bTokens.length > 0 ? { beforeTokens: bTokens } : {}),
          ...(aTokens.length > 0 ? { afterTokens: aTokens } : {}),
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
    } else if (fileKey === "custom-conditions") {
      entityName = String(activeRec.name || humanizeConst(key));
      const kind = String(activeRec.kind || "condition");
      const subMode =
        kind === "status"
          ? String((activeRec.status as Record<string, unknown> | undefined)?.mode || "primary")
          : kind === "hazard"
            ? String((activeRec.hazard as Record<string, unknown> | undefined)?.scope || "entry-hazard")
            : "";
      const kindLabel =
        kind === "weather"
          ? "Custom Weather"
          : kind === "terrain"
            ? "Custom Terrain"
            : kind === "status"
              ? subMode === "volatile"
                ? "Volatile Status"
                : "Primary Status"
              : subMode === "side-screen"
                ? "Side Screen"
                : subMode === "field-room"
                  ? "Field Room"
                  : "Entry Hazard";
      const idStr = typeof activeRec.id === "number" ? ` · #${activeRec.id}` : "";
      subtitle = `${kindLabel} · ${String(activeRec.enumKey || key)}${idStr}`;
      for (const [k, lbl] of [
        ["name", "Name"],
        ["description", "Description"],
        ["enumKey", "Enum Key"],
        ["enabled", "Enabled"],
      ] as const) {
        if (canonicalJson(bRec[k]) !== canonicalJson(aRec[k])) {
          fieldDiffs.push({ field: lbl, before: fmtScalar(bRec[k]), after: fmtScalar(aRec[k]) });
        }
      }
      for (const cfgKey of ["weather", "terrain", "status", "hazard"] as const) {
        if (canonicalJson(bRec[cfgKey]) !== canonicalJson(aRec[cfgKey])) {
          const fmtCfg = (v: unknown) => {
            if (!isPlainRecord(v)) {
              return null;
            }
            const parts: string[] = [];
            if (typeof v.defaultTurns === "number") {
              parts.push(`${v.defaultTurns || "∞"}t`);
            }
            if (v.immutable) {
              parts.push("Immutable");
            }
            if (v.mode) {
              parts.push(String(v.mode));
            }
            if (v.scope) {
              parts.push(String(v.scope));
            }
            if (typeof v.endTurnDamageFraction === "number" && v.endTurnDamageFraction !== 0) {
              parts.push(
                v.endTurnDamageFraction > 0
                  ? `Chip ${Math.round(v.endTurnDamageFraction * 100)}%`
                  : `Heal ${Math.round(-v.endTurnDamageFraction * 100)}%`,
              );
            }
            if (isPlainRecord(v.typeMultipliers) && Object.keys(v.typeMultipliers).length > 0) {
              parts.push(
                Object.entries(v.typeMultipliers)
                  .map(([t, m]) => `${t}×${m}`)
                  .join(", "),
              );
            }
            if (Array.isArray(v.switchInDamageFractions) && v.switchInDamageFractions.length > 0) {
              parts.push(
                `Switch-in ${v.switchInDamageFractions.map(f => `${Math.round(Number(f) * 100)}%`).join("/")}`,
              );
            }
            return parts.join(" · ") || "Configured";
          };
          fieldDiffs.push({ field: "Mechanics", before: fmtCfg(bRec[cfgKey]), after: fmtCfg(aRec[cfgKey]) });
        }
      }
      if (canonicalJson(bRec.vfx) !== canonicalJson(aRec.vfx)) {
        const fmtVfx = (v: unknown) => {
          if (!isPlainRecord(v)) {
            return null;
          }
          const parts: string[] = [];
          if (v.ambientSprite && v.ambientSprite !== "none") {
            parts.push(`Ambient: ${v.ambientSprite}`);
          }
          if (v.animSourceKind === "move" && v.animSourceMoveId) {
            parts.push(`MoveAnim #${v.animSourceMoveId}`);
          } else if (v.commonAnim) {
            parts.push(`Anim: ${v.commonAnim}`);
          }
          if (v.groundColor) {
            parts.push(`Ground ${v.groundColor}`);
          }
          if (v.badgeLabel) {
            parts.push(`Badge [${v.badgeLabel}]`);
          }
          return parts.join(" · ") || "Default VFX";
        };
        fieldDiffs.push({ field: "VFX & Assets", before: fmtVfx(bRec.vfx), after: fmtVfx(aRec.vfx) });
      }
      if (canonicalJson(bRec.composition) !== canonicalJson(aRec.composition)) {
        const fmtRules = (r: unknown) =>
          Array.isArray(r) && r.length > 0 ? `${r.length} V2 rule${r.length === 1 ? "" : "s"}` : null;
        fieldDiffs.push({ field: "V2 Rules", before: fmtRules(bRec.composition), after: fmtRules(aRec.composition) });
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
        ["waveRange", "Wave Range"],
        ["exactWaves", "Exact Waves"],
        ["guaranteedOnExactWaves", "Guaranteed Exact Wave"],
      ] as const) {
        if (canonicalJson(bRec[k]) !== canonicalJson(aRec[k])) {
          const fmtEncField = (val: unknown): string | null => {
            if (val === undefined || val === null) {
              return null;
            }
            if (k === "waveRange" && isPlainRecord(val)) {
              const mn = val.min ?? 1;
              const mx = val.max ?? 200;
              return `Waves ${mn}–${mx}`;
            }
            if (k === "exactWaves" && Array.isArray(val)) {
              return val.length > 0 ? `Waves ${val.join(", ")}` : null;
            }
            return fmtScalar(val);
          };
          fieldDiffs.push({
            field: lbl,
            before: fmtEncField(bRec[k]),
            after: fmtEncField(aRec[k]),
          });
        }
      }
      if (canonicalJson(bRec.biomes) !== canonicalJson(aRec.biomes)) {
        const bToks = Array.isArray(bRec.biomes) ? bRec.biomes.map(buildBiomeToken) : [];
        const aToks = Array.isArray(aRec.biomes) ? aRec.biomes.map(buildBiomeToken) : [];
        fieldDiffs.push({
          field: "Biomes",
          before: bToks.length > 0 ? bToks.map(t => t.label).join(", ") : null,
          after: aToks.length > 0 ? aToks.map(t => t.label).join(", ") : null,
          refKind: "biome",
          ...(bToks.length > 0 ? { beforeTokens: bToks } : {}),
          ...(aToks.length > 0 ? { afterTokens: aToks } : {}),
        });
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

// =============================================================================
// Mode & Run Timeline (er-mode-timeline-overrides.json): leaf-level diff + nested revert
// =============================================================================

export const TIMELINE_FILE_KEY = "mode-timeline-overrides";

const TIMELINE_PACING_LABELS: Record<string, string> = { normal: "Classic", sprint: "Sprint" };
const TIMELINE_DIFF_LABELS: Record<string, string> = { elite: "Elite", hell: "Hell" };
const TIMELINE_PACING_FIELD_LABELS: Record<string, string> = {
  mysteryEncounterMaxWave: "ME Max Wave",
  mysteryEncounterTarget: "ME Target",
  finaleRoutingStartWave: "Finale Start",
  gymInterval: "Gym Interval",
  earlyMovePowerCapWave: "Move Power Cap Wave",
};

/** Every editable leaf of the overrides file as a dotted path (the history entity keys). `meta` is never a leaf. */
export const TIMELINE_LEAF_PATHS: readonly string[] = [
  ...["ghostWaves", "extraRivals"].flatMap(list =>
    ["normal", "sprint"].flatMap(pacing => ["elite", "hell"].map(diff => `schedules.${list}.${pacing}.${diff}`)),
  ),
  ...["normal", "sprint"].flatMap(pacing =>
    Object.keys(TIMELINE_PACING_FIELD_LABELS).map(field => `pacing.${pacing}.${field}`),
  ),
  "pacing.sprint.sprintVoucherCredit",
  "pacing.earlyMovePowerStartPct",
  "difficulty.hellLevelHandicap",
  "difficulty.youngsterInnateUnlockLevels",
];

export function getAtPath(obj: unknown, path: readonly string[]): unknown {
  let cur = obj;
  for (const key of path) {
    if (!isPlainRecord(cur)) {
      return;
    }
    cur = cur[key];
  }
  return cur;
}

/** Set `value` at `path`, creating plain-object parents as needed (mutates `obj`). */
export function setAtPath(obj: Record<string, unknown>, path: readonly string[], value: unknown): void {
  let cur = obj;
  for (const key of path.slice(0, -1)) {
    if (!isPlainRecord(cur[key])) {
      cur[key] = {};
    }
    cur = cur[key] as Record<string, unknown>;
  }
  cur[path.at(-1)] = value;
}

/** Delete the key at `path` and prune every parent the deletion leaves empty (mutates `obj`). */
export function deleteAtPath(obj: Record<string, unknown>, path: readonly string[]): void {
  if (path.length === 0) {
    return;
  }
  const parents: Record<string, unknown>[] = [obj];
  for (const key of path.slice(0, -1)) {
    const next = parents.at(-1)[key];
    if (!isPlainRecord(next)) {
      return;
    }
    parents.push(next);
  }
  delete parents.at(-1)[path.at(-1)];
  for (let i = parents.length - 1; i > 0; i--) {
    if (Object.keys(parents[i]).length > 0) {
      break;
    }
    delete parents[i - 1][path[i - 1]];
  }
}

/** Human label of a timeline leaf, e.g. `Ghost Waves · Classic · Hell` or `Gym Interval · Sprint`. */
export function timelineLeafLabel(leaf: string): string {
  const parts = leaf.split(".");
  if (parts[0] === "schedules") {
    const list = parts[1] === "ghostWaves" ? "Ghost Waves" : "Extra Rivals";
    return `${list} · ${TIMELINE_PACING_LABELS[parts[2]] ?? parts[2]} · ${TIMELINE_DIFF_LABELS[parts[3]] ?? parts[3]}`;
  }
  if (leaf === "pacing.sprint.sprintVoucherCredit") {
    return "Sprint voucher add-on";
  }
  if (leaf === "pacing.earlyMovePowerStartPct") {
    return "Early Move Power Start";
  }
  if (leaf === "difficulty.hellLevelHandicap") {
    return "Hell Level Handicap";
  }
  if (leaf === "difficulty.youngsterInnateUnlockLevels") {
    return "Youngster Innate Unlocks";
  }
  if (parts[0] === "pacing" && parts.length === 3) {
    return `${TIMELINE_PACING_FIELD_LABELS[parts[2]] ?? humanizeConst(parts[2])} · ${TIMELINE_PACING_LABELS[parts[1]] ?? parts[1]}`;
  }
  return humanizeConst(leaf);
}

/** The shipped default a leaf falls back to when the overrides file omits it. */
function timelineShippedValue(leaf: string): unknown {
  const parts = leaf.split(".");
  return getAtPath(TIMELINE_DEFAULTS, parts[0] === "schedules" ? parts.slice(1) : parts);
}

function timelineRivalList(v: unknown): Array<{ wave: number; stage: string }> {
  return Array.isArray(v)
    ? v
        .filter(isPlainRecord)
        .filter(e => typeof e.wave === "number")
        .map(e => ({ wave: e.wave as number, stage: String(e.stage ?? "") }))
    : [];
}

function fmtHandicapRows(v: unknown): string {
  const rows = Array.isArray(v) ? v.filter(isPlainRecord) : [];
  return rows.length === 0 ? "None" : rows.map(r => `<W${r.belowProgressionWave}: −${r.levels} Lv`).join(", ");
}

/** Field diffs + summary tail for one timeline leaf (absent values compare as the shipped default). */
function diffTimelineLeaf(leaf: string, bv: unknown, av: unknown): { fieldDiffs: SemanticFieldDiff[]; tail: string } {
  const shipped = timelineShippedValue(leaf);
  const b = bv === undefined ? shipped : bv;
  const a = av === undefined ? shipped : av;
  if (leaf.startsWith("schedules.ghostWaves.")) {
    const [bl, al] = [b, a].map(v => (Array.isArray(v) ? v.filter((w): w is number => typeof w === "number") : []));
    const added = al.filter(w => !bl.includes(w));
    const removed = bl.filter(w => !al.includes(w));
    const parts = [
      added.length > 0 ? `Added ${added.map(w => `W${w}`).join(", ")}` : "",
      removed.length > 0 ? `Removed ${removed.map(w => `W${w}`).join(", ")}` : "",
    ].filter(Boolean);
    const fmt = (l: number[]) => (l.length === 0 ? "None" : l.map(w => `W${w}`).join(", "));
    return {
      fieldDiffs: [{ field: "Ghost waves", before: fmt(bl), after: fmt(al) }],
      tail: parts.join(" · ") || "No wave change",
    };
  }
  if (leaf.startsWith("schedules.extraRivals.")) {
    const bl = timelineRivalList(b);
    const al = timelineRivalList(a);
    const key = (e: { wave: number; stage: string }) => `${e.wave}:${e.stage}`;
    const aKeys = new Set(al.map(key));
    const bKeys = new Set(bl.map(key));
    const removed = bl.filter(e => !aKeys.has(key(e)));
    const added = al.filter(e => !bKeys.has(key(e)));
    const parts: string[] = [];
    const fmtEntry = (e: { wave: number; stage: string }) =>
      `W${e.wave} ${e.stage === "RIVAL" ? "Rival 1" : e.stage.replace(/^RIVAL_/, "Rival ")}`;
    for (const r of [...removed]) {
      // Pair a removed rival with an added one on the same wave (stage change) or the same stage (move).
      const sameWave = added.findIndex(x => x.wave === r.wave);
      const idx = sameWave >= 0 ? sameWave : added.findIndex(x => x.stage === r.stage);
      if (idx >= 0) {
        parts.push(`${fmtEntry(r)} → ${fmtEntry(added[idx])}`);
        added.splice(idx, 1);
        removed.splice(removed.indexOf(r), 1);
      }
    }
    parts.push(...added.map(e => `Added ${fmtEntry(e)}`), ...removed.map(e => `Removed ${fmtEntry(e)}`));
    const fmt = (l: Array<{ wave: number; stage: string }>) => (l.length === 0 ? "None" : l.map(fmtEntry).join(", "));
    return {
      fieldDiffs: [{ field: "Extra rivals", before: fmt(bl), after: fmt(al) }],
      tail: parts.join(" · ") || "No rival change",
    };
  }
  if (leaf === "pacing.sprint.sprintVoucherCredit") {
    const bRec = isPlainRecord(b) ? b : {};
    const aRec = isPlainRecord(a) ? a : {};
    const shippedRates = isPlainRecord(shipped) && isPlainRecord(shipped.rates) ? shipped.rates : {};
    const modeLabel = (m: unknown) => (m === "additive" ? "Additive" : "Off");
    const fieldDiffs: SemanticFieldDiff[] = [];
    if (modeLabel(bRec.mode) !== modeLabel(aRec.mode)) {
      fieldDiffs.push({ field: "Mode", before: modeLabel(bRec.mode), after: modeLabel(aRec.mode) });
    }
    const bRates = isPlainRecord(bRec.rates) ? bRec.rates : {};
    const aRates = isPlainRecord(aRec.rates) ? aRec.rates : {};
    for (const diff of ["youngster", "ace", "elite", "hell"]) {
      const br = bRates[diff] ?? shippedRates[diff];
      const ar = aRates[diff] ?? shippedRates[diff];
      if (br !== ar) {
        fieldDiffs.push({ field: `Rate (${humanizeConst(diff)})`, before: fmtScalar(br), after: fmtScalar(ar) });
      }
    }
    return {
      fieldDiffs,
      tail: fieldDiffs
        .map(d => (d.field === "Mode" ? `${d.before} → ${d.after}` : `${d.field} ${d.before} → ${d.after}`))
        .join(" · "),
    };
  }
  if (leaf === "difficulty.hellLevelHandicap") {
    const bRows = Array.isArray(b) ? b : [];
    const aRows = Array.isArray(a) ? a : [];
    const fieldDiffs: SemanticFieldDiff[] = [];
    for (let i = 0; i < Math.max(bRows.length, aRows.length); i++) {
      if (canonicalJson(bRows[i]) !== canonicalJson(aRows[i])) {
        fieldDiffs.push({
          field: `Row ${i + 1}`,
          before: bRows[i] === undefined ? null : fmtHandicapRows([bRows[i]]),
          after: aRows[i] === undefined ? null : fmtHandicapRows([aRows[i]]),
        });
      }
    }
    return { fieldDiffs, tail: `${fmtHandicapRows(bRows)} → ${fmtHandicapRows(aRows)}` };
  }
  if (leaf === "difficulty.youngsterInnateUnlockLevels") {
    const bRec = isPlainRecord(b) ? b : {};
    const aRec = isPlainRecord(a) ? a : {};
    const fieldDiffs: SemanticFieldDiff[] = [];
    for (const [slot, label] of [
      ["slot2", "Slot 2"],
      ["slot3", "Slot 3"],
    ] as const) {
      if (bRec[slot] !== aRec[slot]) {
        fieldDiffs.push({ field: label, before: `Lv${fmtScalar(bRec[slot])}`, after: `Lv${fmtScalar(aRec[slot])}` });
      }
    }
    return { fieldDiffs, tail: fieldDiffs.map(d => `${d.field} ${d.before} → ${d.after}`).join(" · ") };
  }
  const suffix = leaf === "pacing.earlyMovePowerStartPct" ? "%" : "";
  const fb = `${fmtScalar(b)}${suffix}`;
  const fa = `${fmtScalar(a)}${suffix}`;
  return { fieldDiffs: [{ field: timelineLeafLabel(leaf), before: fb, after: fa }], tail: `${fb} → ${fa}` };
}

/** One semantic entry per changed timeline leaf; `meta.daily` / `meta.lastNote` ride along in the subtitle. */
export function diffTimelineOverrides(
  fileLabel: string,
  beforeMap: Record<string, unknown>,
  afterMap: Record<string, unknown>,
): SemanticChangeEntry[] {
  const meta = isPlainRecord(afterMap.meta) ? afterMap.meta : {};
  const daily = isPlainRecord(meta.daily) ? meta.daily : null;
  const dailyNote =
    daily && typeof daily.effectiveFromUtc === "string"
      ? ` · Daily keeps previous rules until ${daily.effectiveFromUtc.slice(0, 16).replace("T", " ")} UTC`
      : "";
  const note = typeof meta.lastNote === "string" && meta.lastNote ? ` · Note: "${meta.lastNote.slice(0, 80)}"` : "";
  const subtitle = `Mode & Run Timeline${dailyNote}${note}`;
  const out: SemanticChangeEntry[] = [];
  for (const leaf of TIMELINE_LEAF_PATHS) {
    const path = leaf.split(".");
    const bv = getAtPath(beforeMap, path);
    const av = getAtPath(afterMap, path);
    if (canonicalJson(bv) === canonicalJson(av)) {
      continue;
    }
    const label = timelineLeafLabel(leaf);
    const { fieldDiffs, tail } = diffTimelineLeaf(leaf, bv, av);
    const isReset = av === undefined || av === null;
    out.push({
      id: `${TIMELINE_FILE_KEY}:${leaf}`,
      fileKey: TIMELINE_FILE_KEY,
      fileLabel,
      category: "timeline",
      entityKey: leaf,
      entityName: label,
      subtitle,
      action: "edited",
      summary: `${label}: ${tail || "Updated"}${isReset ? " (reset to shipped)" : ""}`.slice(0, 180),
      fieldDiffs: (fieldDiffs.length > 0
        ? fieldDiffs
        : [{ field: label, before: fmtScalar(bv), after: fmtScalar(av) }]
      ).slice(0, 24),
      rawBefore: bv ?? null,
      rawAfter: av ?? null,
    });
  }
  return out;
}

/**
 * Surgical revert for the timeline file: restore one leaf (`entityKey` = dotted leaf path) or, for the whole
 * commit (`__root__` / none), every leaf the commit changed. Missing pre-commit values delete the key and
 * prune empty parents; `delta` carries `null` there (shipped reset). `meta` is never restored.
 */
export function computeTimelineRevertResult(
  latestLive: Record<string, unknown>,
  beforeCommit: Record<string, unknown>,
  afterCommit: Record<string, unknown>,
  entityKey?: string,
): { merged: Record<string, unknown>; delta: Record<string, unknown>; restoredKeys: string[] } {
  const merged = structuredClone(latestLive);
  const delta: Record<string, unknown> = {};
  const restoredKeys: string[] = [];
  const leaves =
    entityKey && entityKey !== "__root__"
      ? TIMELINE_LEAF_PATHS.filter(leaf => leaf === entityKey)
      : TIMELINE_LEAF_PATHS.filter(
          leaf =>
            canonicalJson(getAtPath(beforeCommit, leaf.split(".")))
            !== canonicalJson(getAtPath(afterCommit, leaf.split("."))),
        );
  for (const leaf of leaves) {
    const path = leaf.split(".");
    const prev = getAtPath(beforeCommit, path);
    if (prev === undefined || prev === null) {
      deleteAtPath(merged, path);
      setAtPath(delta, path, null);
    } else {
      setAtPath(merged, path, structuredClone(prev));
      setAtPath(delta, path, structuredClone(prev));
    }
    restoredKeys.push(leaf);
  }
  return { merged, delta, restoredKeys };
}

/**
 * The other timeline leaves a reverted leaf interacts with: changed by the same commit but not reverted
 * (`sameCommit`), or edited after it (`later`, live ≠ post-commit). Labels, for 409 messages.
 */
export function timelineRevertCompanions(
  latestLive: Record<string, unknown>,
  beforeCommit: Record<string, unknown>,
  afterCommit: Record<string, unknown>,
  restoredKeys: readonly string[],
): { sameCommit: string[]; later: string[] } {
  const differs = (x: unknown, y: unknown, leaf: string) =>
    canonicalJson(getAtPath(x, leaf.split("."))) !== canonicalJson(getAtPath(y, leaf.split(".")));
  const others = TIMELINE_LEAF_PATHS.filter(leaf => !restoredKeys.includes(leaf));
  return {
    sameCommit: others.filter(leaf => differs(beforeCommit, afterCommit, leaf)).map(timelineLeafLabel),
    later: others.filter(leaf => differs(afterCommit, latestLive, leaf)).map(timelineLeafLabel),
  };
}

export function computeSurgicalRevertResult(
  latestLive: Record<string, unknown>,
  beforeCommit: Record<string, unknown>,
  afterCommit: Record<string, unknown>,
  entityKey?: string,
): { merged: Record<string, unknown>; delta: Record<string, unknown>; restoredKeys: string[] } {
  const merged: Record<string, unknown> = { ...latestLive };
  const delta: Record<string, unknown> = {};
  const restoredKeys: string[] = [];

  // Support nested biome overlay keys (`biomes.<BIOME_KEY>`) for clean per-biome revert
  if (entityKey && entityKey.startsWith("biomes.")) {
    const subKey = entityKey.slice("biomes.".length);
    const liveBiomes = isPlainRecord(merged.biomes) ? { ...(merged.biomes as Record<string, unknown>) } : {};
    const beforeBiomes = isPlainRecord(beforeCommit.biomes) ? (beforeCommit.biomes as Record<string, unknown>) : {};
    if (beforeBiomes[subKey] === undefined) {
      delete liveBiomes[subKey];
      merged.biomes = liveBiomes;
      delta.biomes = { [subKey]: null };
    } else {
      liveBiomes[subKey] = structuredClone(beforeBiomes[subKey]);
      merged.biomes = liveBiomes;
      delta.biomes = { [subKey]: structuredClone(beforeBiomes[subKey]) };
    }
    return { merged, delta, restoredKeys: [entityKey] };
  }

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
