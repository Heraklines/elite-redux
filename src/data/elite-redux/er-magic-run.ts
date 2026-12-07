import { Stat } from "#enums/stat";

/**
 * Magic Run Mode (Phase 2A):
 * Every 5 waves, the player is offered 1 of 3 buff/debuff cards.
 * Picking a duplicate card fuses it into a higher tier (Lv.1 -> Lv.2 -> Lv.3+),
 * scaling its buff effect stronger while keeping its tradeoff manageable.
 */

export type MagicCardId =
  | "glass_cannon"
  | "iron_bastion"
  | "vampiric_edge"
  | "golden_greed"
  | "hyper_focus"
  | "swift_tailwind"
  | "arcane_surge"
  | "resilient_spirit";

export interface MagicCardDefinition {
  readonly id: MagicCardId;
  readonly name: string;
  readonly buffSummary: string;
  readonly debuffSummary: string;
  /** Per-level buff scaling (multiplied by fused level). */
  readonly buffPerLevel: number;
  /** Per-level debuff scaling (scales slower than buff when fused). */
  readonly debuffPerLevel: number;
  readonly maxLevel: number;
}

export interface ActiveMagicCard {
  readonly id: MagicCardId;
  level: number;
}

export const MAGIC_RUN_WAVE_INTERVAL = 5;

export const MAGIC_CARD_CATALOG: readonly MagicCardDefinition[] = [
  {
    id: "glass_cannon",
    name: "Glass Cannon",
    buffSummary: "+15% outgoing damage per tier",
    debuffSummary: "+8% damage taken per tier",
    buffPerLevel: 0.15,
    debuffPerLevel: 0.08,
    maxLevel: 5,
  },
  {
    id: "iron_bastion",
    name: "Iron Bastion",
    buffSummary: "-12% damage taken per tier",
    debuffSummary: "-6% Speed per tier",
    buffPerLevel: 0.12,
    debuffPerLevel: 0.06,
    maxLevel: 5,
  },
  {
    id: "vampiric_edge",
    name: "Vampiric Edge",
    buffSummary: "Heal 8% of damage dealt per tier",
    debuffSummary: "-10% shop healing per tier",
    buffPerLevel: 0.08,
    debuffPerLevel: 0.1,
    maxLevel: 5,
  },
  {
    id: "golden_greed",
    name: "Golden Greed",
    buffSummary: "+30% money earned per tier",
    debuffSummary: "+5% enemy HP per tier",
    buffPerLevel: 0.3,
    debuffPerLevel: 0.05,
    maxLevel: 5,
  },
  {
    id: "hyper_focus",
    name: "Hyper Focus",
    buffSummary: "+1 crit stage & +10% accuracy per tier",
    debuffSummary: "-5% Defense per tier",
    buffPerLevel: 1,
    debuffPerLevel: 0.05,
    maxLevel: 3,
  },
  {
    id: "swift_tailwind",
    name: "Swift Tailwind",
    buffSummary: "+15% Speed per tier",
    debuffSummary: "-5% Sp. Def per tier",
    buffPerLevel: 0.15,
    debuffPerLevel: 0.05,
    maxLevel: 5,
  },
  {
    id: "arcane_surge",
    name: "Arcane Surge",
    buffSummary: "+20% secondary effect chance per tier",
    debuffSummary: "-5% Attack per tier",
    buffPerLevel: 20,
    debuffPerLevel: 0.05,
    maxLevel: 4,
  },
  {
    id: "resilient_spirit",
    name: "Resilient Spirit",
    buffSummary: "Heal 6% max HP at end of turn per tier",
    debuffSummary: "-5% outgoing damage per tier",
    buffPerLevel: 0.06,
    debuffPerLevel: 0.05,
    maxLevel: 5,
  },
];

const activeDeck = new Map<MagicCardId, ActiveMagicCard>();

export function resetMagicRunState(): void {
  activeDeck.clear();
}

export function getActiveMagicCards(): readonly ActiveMagicCard[] {
  return [...activeDeck.values()];
}

export function getMagicCardLevel(id: MagicCardId): number {
  return activeDeck.get(id)?.level ?? 0;
}

/** True on every 5th wave (5, 10, 15, ...). */
export function isMagicRunDraftWave(waveIndex: number): boolean {
  return waveIndex > 0 && waveIndex % MAGIC_RUN_WAVE_INTERVAL === 0;
}

/**
 * Picks a card and fuses it if already owned (up to `maxLevel`).
 * Returns the new fused level and whether a fusion occurred.
 */
export function pickMagicCard(id: MagicCardId): { level: number; fused: boolean } {
  const def = MAGIC_CARD_CATALOG.find(c => c.id === id);
  if (!def) {
    return { level: 0, fused: false };
  }
  const existing = activeDeck.get(id);
  if (existing) {
    const nextLevel = Math.min(def.maxLevel, existing.level + 1);
    const fused = nextLevel > existing.level;
    existing.level = nextLevel;
    return { level: nextLevel, fused };
  }
  activeDeck.set(id, { id, level: 1 });
  return { level: 1, fused: false };
}

/**
 * Draws 3 distinct eligible Magic Run cards (excluding already max-level cards)
 * using a deterministic seed so reloads never reroll the draft.
 */
export function drawMagicCardChoices(waveIndex: number, seed = 1337): MagicCardDefinition[] {
  const eligible = MAGIC_CARD_CATALOG.filter(c => getMagicCardLevel(c.id) < c.maxLevel);
  if (eligible.length <= 3) {
    return [...eligible];
  }
  const pool = [...eligible];
  const chosen: MagicCardDefinition[] = [];
  let state = (Math.imul(waveIndex + 1, 2654435761) ^ seed) >>> 0;
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const idx = state % pool.length;
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}

/** Aggregate outgoing damage multiplier from active Magic Run cards. */
export function getMagicRunOutgoingDamageMultiplier(): number {
  const glass = getMagicCardLevel("glass_cannon") * 0.15;
  const spiritPenalty = getMagicCardLevel("resilient_spirit") * 0.05;
  return Math.max(0.5, 1 + glass - spiritPenalty);
}

/** Aggregate incoming damage multiplier from active Magic Run cards. */
export function getMagicRunIncomingDamageMultiplier(): number {
  const glassPenalty = getMagicCardLevel("glass_cannon") * 0.08;
  const bastion = getMagicCardLevel("iron_bastion") * 0.12;
  return Math.max(0.35, 1 + glassPenalty - bastion);
}

/** Aggregate money multiplier from Golden Greed. */
export function getMagicRunMoneyMultiplier(): number {
  return 1 + getMagicCardLevel("golden_greed") * 0.3;
}

/** Critical-hit stage bonus from Hyper Focus (+1 per tier). */
export function getMagicRunCritBonus(): number {
  return getMagicCardLevel("hyper_focus");
}

/** Accuracy multiplier from Hyper Focus (+10% per tier). */
export function getMagicRunAccuracyMultiplier(): number {
  return 1 + getMagicCardLevel("hyper_focus") * 0.1;
}

/** Effective battle stat multiplier from Swift Tailwind, Iron Bastion, Hyper Focus, and Arcane Surge. */
export function getMagicRunStatMultiplier(stat: Stat): number {
  switch (stat) {
    case Stat.SPD:
      return Math.max(0.5, 1 + getMagicCardLevel("swift_tailwind") * 0.15 - getMagicCardLevel("iron_bastion") * 0.06);
    case Stat.DEF:
      return Math.max(0.5, 1 - getMagicCardLevel("hyper_focus") * 0.05);
    case Stat.SPDEF:
      return Math.max(0.5, 1 - getMagicCardLevel("swift_tailwind") * 0.05);
    case Stat.ATK:
      return Math.max(0.5, 1 - getMagicCardLevel("arcane_surge") * 0.05);
    default:
      return 1;
  }
}

/** Lifesteal heal fraction of damage dealt from Vampiric Edge (8% per tier). */
export function getMagicRunLifestealRatio(): number {
  return getMagicCardLevel("vampiric_edge") * 0.08;
}

/** End-of-turn max-HP heal fraction from Resilient Spirit (6% per tier). */
export function getMagicRunEndTurnHealRatio(): number {
  return getMagicCardLevel("resilient_spirit") * 0.06;
}

/** Flat secondary effect chance bonus from Arcane Surge (+20% per tier). */
export function getMagicRunSecondaryEffectBonus(): number {
  return getMagicCardLevel("arcane_surge") * 20;
}
