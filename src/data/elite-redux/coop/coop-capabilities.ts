/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Co-op CAPABILITY negotiation (task #896 W2e-R2: negotiated capability-bit handshake).
// See docs/plans/2026-07-10-coop-authoritative-run-state-migration.md §5.2 (version gating)
// and §6.2/§6.3 (the fail-closed discipline).
//
// THE PROBLEM (external reviewer, "unnegotiated protocol"): feature activation for the new
// operation surfaces (biome / ME / reward adapters) is today hard-gated only by the coarse
// COOP_PROTOCOL_VERSION string plus a LOCAL flag. A version string is a WHOLE-BUILD stamp - it
// cannot express "this build has surface X enabled but not surface Y". So a flag-flip or a mixed
// build silently activates a surface on ONE peer only, which is exactly the host/guest divergence
// this architecture exists to kill.
//
// THE CURE: each peer ADVERTISES a string-keyed capability SET during the pairing handshake
// (carried additively on `hello` + `rosterSync`). The effective session capabilities are the
// INTERSECTION of both peers' advertised sets, computed IDENTICALLY on both sides (a pure function
// of the two sets), and frozen for the session. A surface activates only if its capability is in
// the negotiated set - so local-flag ON + peer-lacks-capability => the surface stays OFF on BOTH
// sides. FAIL CLOSED.
//
// TIMING (§1.4 / §4.4 rejoin semantics):
//   - Negotiated at pairing, when the peer's advertised set first arrives on `hello`/`rosterSync`.
//   - HOT REJOIN re-runs the handshake (the controller re-announces its `hello`, the peer re-sends
//     its own): the intersection is recomputed from the same two sets, so it is IDENTICAL - a bare
//     wireGeneration bump never clears it (nothing calls clearNegotiatedCoopCapabilities on a flap).
//   - A GENUINE RE-PAIR (a fresh runtime assembly) clears the set first, then renegotiates from the
//     new peer's `hello`.
//
// This module is ENGINE-FREE and dependency-light on purpose: the negotiation MATH must be unit-
// testable without a BattleScene, and it must import nothing from the surface adapters (the adapters
// consult the negotiated set, never the reverse - no cycle).
// =============================================================================

import { coopLog, coopWarn } from "#data/elite-redux/coop/coop-debug";

/**
 * A co-op capability is a stable string key (namespaced `<domain>.<feature>`). String-keyed - not an
 * enum - so an OLDER peer forwards keys it does not itself understand verbatim and a NEWER peer that
 * introduces a key still intersects cleanly (an unknown key simply fails to intersect and drops out).
 */
export type CoopCapabilityKey = string;

// -----------------------------------------------------------------------------
// The known capability keys THIS build reasons about. New surfaces add a key here.
// -----------------------------------------------------------------------------

/** The migrated biome-travel operation surface (coop-biome-operation.ts, §2.5 item 1). */
export const COOP_CAP_OP_BIOME: CoopCapabilityKey = "opSurface.biome";
/** Prefix for Biome & World Studio bundle-hash parity capability (`biomeOverrides.v1.<hash>`). */
export const COOP_CAP_BIOME_OVERRIDES_PREFIX = "biomeOverrides.v1.";
/** Prefix for Mode & Run Timeline Studio rules-hash parity capability (`timelineOverrides.v1.<hash>`). */
export const COOP_CAP_TIMELINE_OVERRIDES_PREFIX = "timelineOverrides.v1.";
/**
 * Editor bundles whose content hash both peers must share before a co-op run may start or resume. Both are
 * ALWAYS advertised (including `vanilla`) by buildLocalCoopCapabilities.
 */
export const COOP_CONTENT_PARITY_BUNDLES: ReadonlyArray<{ prefix: string; label: string }> = [
  { prefix: COOP_CAP_BIOME_OVERRIDES_PREFIX, label: "Biome & World" },
  { prefix: COOP_CAP_TIMELINE_OVERRIDES_PREFIX, label: "Mode & Run Timeline" },
];
/** The migrated mystery-encounter operation surface (coop-me-operation.ts, §2.5 item 2). */
export const COOP_CAP_OP_ME: CoopCapabilityKey = "opSurface.me.v2";
/** The migrated reward-shop operation surface (coop-reward-operation.ts, §2.5 item 3). */
export const COOP_CAP_OP_REWARD: CoopCapabilityKey = "opSurface.reward";
/** The migrated post-battle wave-advance operation surface - THE KEYSTONE (coop-wave-operation.ts, §2.5 item 4). */
export const COOP_CAP_OP_WAVE: CoopCapabilityKey = "opSurface.wave";
/** The migrated Giratina bargain terminal operation (§2.5 item 5). */
export const COOP_CAP_OP_BARGAIN: CoopCapabilityKey = "opSurface.bargain";
/** The migrated multi-round colosseum board/pick stream (§2.5 item 5). */
export const COOP_CAP_OP_COLOSSEUM: CoopCapabilityKey = "opSurface.colosseum";
/** The migrated ER ability consumable picker outcome (§2.5 item 5). */
export const COOP_CAP_OP_ABILITY: CoopCapabilityKey = "opSurface.abilityPicker";
/** The migrated owner-resolved faint replacement intent (§2.5 item 6). */
export const COOP_CAP_OP_FAINT_SWITCH: CoopCapabilityKey = "opSurface.faintSwitch";
/** The migrated Revival Blessing prompt + owner-resolved target stream. */
export const COOP_CAP_OP_REVIVAL: CoopCapabilityKey = "opSurface.revival";
/** The migrated per-move and batch move-learning control stream. */
export const COOP_CAP_OP_LEARN_MOVE: CoopCapabilityKey = "opSurface.learnMove";
/** The migrated wild-catch full-party keep/release control stream. */
export const COOP_CAP_OP_CATCH_FULL: CoopCapabilityKey = "opSurface.catchFull";
/** The migrated one-time Stormglass weather choice. */
export const COOP_CAP_OP_STORMGLASS: CoopCapabilityKey = "opSurface.stormglass";
/** The application-level durability journal (§4, coop-durability.ts / coop-operation-journal.ts). */
export const COOP_CAP_DURABILITY_JOURNAL: CoopCapabilityKey = "durability.journal";
/**
 * The renderer ALLOWLIST-ENFORCE flip (§3): the guest neutralizes any phase outside §3.1∪§3.2 instead
 * of warn-only. This flip MUST only happen when BOTH peers advertise it (a one-sided enforce would
 * neutralize a phase the other peer still runs -> a hang on one side only). This negotiation is the
 * PREREQUISITE for that flip; the flip itself gates on isCoopCapabilityNegotiated(this key).
 */
export const COOP_CAP_RENDERER_ALLOWLIST_ENFORCE: CoopCapabilityKey = "renderer.allowlistEnforce";
/**
 * The authority-v2 SHADOW harness (src/data/elite-redux/coop/authority-v2/shadow.ts). When BOTH peers
 * negotiate it, each independently runs the v2 foundation + adapters ALONGSIDE the live legacy netcode -
 * computing the authoritative progression, exchanging v2 frames, and logging parity - WITHOUT authorizing
 * any progression (legacy controls all mechanics). A one-sided build never activates it (the intersection
 * gates it), so a mixed build can never emit v2 frames a peer that lacks the harness would receive.
 */
export const COOP_CAP_AUTHORITY_V2_SHADOW: CoopCapabilityKey = "authority.v2shadow";
/**
 * The authority-v2 TURN/COMMAND CUTOVER (surface 1, src/data/elite-redux/coop/authority-v2/cutover-turn.ts).
 * When BOTH peers negotiate it (and the shadow harness is present), the turn surface stops being a legacy
 * authority: the host commits ONLY the v2 TURN_COMMIT entry (the legacy turnResolution stays cosmetic - not
 * retained, not resent, not acked), and the guest applies the turn through the v2 replica pipeline (material
 * applier -> checkpoint-apply seam; projector -> the real phase-manager COMMAND control). A one-sided build
 * never activates it (the intersection gates it), so a mixed build can never leave one peer on legacy turn
 * authority while the other is on v2. Advertised default-OFF behind the COOP_AUTHORITY_V2_TURN build flag;
 * CI enables it per-lane. This capability implies (and requires) the v2 shadow harness - the cutover reuses
 * the SAME per-runtime CoopAuthorityLog + frame channel the shadow harness stands up.
 */
export const COOP_CAP_AUTHORITY_V2_TURN: CoopCapabilityKey = "authority.v2turn";
/**
 * The authority-v2 faint/replacement cutover. The owner proposal is staged at the picker boundary and
 * committed only after SwitchSummonPhase supplies a complete post-summon carrier. The V2 log then owns
 * retention/redelivery and the legacy faint-operation + battleCheckpoint loops cease to be authorities.
 */
export const COOP_CAP_AUTHORITY_V2_REPLACEMENT: CoopCapabilityKey = "authority.v2replacement";
/**
 * The Authority V2 post-battle wave/terminal cutover. The complete settled state and host-stated
 * continuation travel in the one global authority log; the legacy WAVE_ADVANCE operation journal and raw
 * wave carriers are compatibility/presentation only.
 */
export const COOP_CAP_AUTHORITY_V2_WAVE: CoopCapabilityKey = "authority.v2wave";
/**
 * The Authority V2 shared-interaction cutover. Complete settled results for every migrated shop, biome,
 * Mystery, learn, ability, bargain, colosseum, revival, catch, and Stormglass surface live in the one V2
 * log; the old `op:global` journal is no longer retained authority for those operations.
 */
export const COOP_CAP_AUTHORITY_V2_INTERACTION: CoopCapabilityKey = "authority.v2interaction";
/**
 * The Authority V2 full-state recovery transaction. Requires the V2 turn and replacement cutovers because
 * a recovery frontier cannot be complete while either progression class still lives in a second legacy log.
 */
export const COOP_CAP_AUTHORITY_V2_RECOVERY: CoopCapabilityKey = "authority.v2recovery";

// -----------------------------------------------------------------------------
// The pure negotiation math (unit-tested engine-free).
// -----------------------------------------------------------------------------

/**
 * Compute the effective session capabilities = the INTERSECTION of the two peers' advertised sets.
 * Pure + symmetric: `negotiateCoopCapabilities(a, b)` and `negotiateCoopCapabilities(b, a)` yield the
 * SAME set, so both peers arrive at an identical result independently (the core correctness property).
 *
 * `peer === undefined` models an OLDER peer that sent NO capability field: it is treated as the EMPTY
 * set, so the intersection is empty and every negotiated feature is off (legacy paths engaged). The
 * result is deduped and sorted for a deterministic, comparable ordering.
 */
export function negotiateCoopCapabilities(
  local: Iterable<CoopCapabilityKey>,
  peer: Iterable<CoopCapabilityKey> | undefined,
): CoopCapabilityKey[] {
  const peerSet = new Set(peer ?? []);
  const result = new Set<CoopCapabilityKey>();
  for (const key of local) {
    if (peerSet.has(key)) {
      result.add(key);
    }
  }
  return [...result].sort();
}

// -----------------------------------------------------------------------------
// Session-scoped frozen negotiated set (the single source of truth surfaces consult).
// -----------------------------------------------------------------------------

/**
 * The frozen negotiated capability set for the LIVE session, or `null` when no negotiation has run yet
 * (pre-handshake, single-player, or a bare test that never paired). The `null` state is load-bearing:
 *   - `isCoopCapabilityNegotiated` FAILS CLOSED on `null` (an un-negotiated capability is never active).
 *   - `isCoopSurfaceCapabilityBlocked` treats `null` as "do NOT block" so a surface's LOCAL flag keeps
 *     its meaning until a real handshake has actually delivered a negotiated set.
 */
let negotiated: ReadonlySet<CoopCapabilityKey> | null = null;

/** Content-parity mismatches computed when the live set froze (see findCoopContentParityMismatches). */
let negotiatedContentParity: CoopContentParityMismatch[] = [];
/**
 * Negotiate + FREEZE the session capabilities from the two advertised sets, storing the result as the
 * live session set and returning it. Idempotent for identical inputs (a hot-rejoin re-handshake yields
 * the same frozen set). Logs the negotiated set and any LOCAL capability the peer did NOT advertise -
 * one clear line per dropped capability, so a surface silently disabled by the peer is diagnosable.
 */
export function setNegotiatedCoopCapabilities(
  local: Iterable<CoopCapabilityKey>,
  peer: Iterable<CoopCapabilityKey> | undefined,
): ReadonlySet<CoopCapabilityKey> {
  const localSet = new Set(local);
  const effective = negotiateCoopCapabilities(localSet, peer);
  if (negotiated !== null) {
    const frozenCurrent = negotiated;
    const unchanged = effective.length === frozenCurrent.size && effective.every(key => frozenCurrent.has(key));
    if (!unchanged) {
      coopWarn(
        "session",
        `capabilities MUTATION REFUSED frozen=[${[...frozenCurrent].sort().join(",")}] `
          + `later=[${effective.join(",")}] - a live session cannot change feature semantics`,
      );
    }
    return frozenCurrent;
  }
  const frozen: ReadonlySet<CoopCapabilityKey> = new Set(effective);
  negotiated = frozen;
  negotiatedContentParity = findCoopContentParityMismatches(localSet, peer);
  coopLog(
    "session",
    `capabilities NEGOTIATED local=[${[...localSet].sort().join(",")}] `
      + `peer=[${peer === undefined ? "<none>" : [...new Set(peer)].sort().join(",")}] `
      + `-> effective=[${effective.join(",")}]`,
  );
  for (const key of [...localSet].sort()) {
    if (!frozen.has(key)) {
      // Local advertised this capability but the peer did not -> the surface stays OFF on BOTH peers
      // (they compute the same intersection). Fail closed, and say WHICH capability was missing.
      coopWarn("session", `capability "${key}" advertised locally but NOT by peer -> surface disabled (fail-closed)`);
    }
  }
  return frozen;
}

/** The live negotiated set, or `null` if no handshake has produced one yet. */
export function getNegotiatedCoopCapabilities(): ReadonlySet<CoopCapabilityKey> | null {
  return negotiated;
}

/** True once a negotiated set exists (a real capability handshake has completed this session). */
export function hasNegotiatedCoopCapabilities(): boolean {
  return negotiated !== null;
}

/**
 * True iff `key` is in the frozen negotiated set. FAILS CLOSED when no set exists yet (`null` -> false),
 * so a capability is never treated as active until BOTH peers have provably advertised it. This is the
 * predicate the renderer-allowlist ENFORCE flip (§3) and any future both-peers-required gate consult.
 */
export function isCoopCapabilityNegotiated(key: CoopCapabilityKey): boolean {
  return negotiated !== null && negotiated.has(key);
}

/**
 * True iff a surface keyed on `key` must be BLOCKED by capability negotiation: a set exists AND it does
 * NOT contain the key. Returns FALSE when no set exists (pre-handshake) so a surface's local flag keeps
 * its standalone meaning until a real negotiation lands. A surface's effective activation is therefore
 * `localFlag && !isCoopSurfaceCapabilityBlocked(key)` - local flag ON + peer lacks capability => OFF.
 */
export function isCoopSurfaceCapabilityBlocked(key: CoopCapabilityKey): boolean {
  return negotiated !== null && !negotiated.has(key);
}

/**
 * Drop the negotiated set (a genuine re-pair / fresh control-plane assembly, §1.4). The NEXT handshake
 * re-negotiates. NEVER called on a hot rejoin (that keeps the same runtime + re-handshakes to the same
 * result); calling it on a bare wireGeneration flap would wrongly clear a still-valid negotiation.
 */
export function clearNegotiatedCoopCapabilities(): void {
  negotiated = null;
  negotiatedContentParity = [];
}

// -----------------------------------------------------------------------------
// Editor content parity (Biome & World + Mode & Run Timeline bundles, owner decision D1).
// -----------------------------------------------------------------------------

/** One editor-authored rule bundle whose content hash both peers must share. */
export interface CoopContentParityMismatch {
  prefix: string;
  label: string;
  localHash: string;
  /** The peer's advertised hash, or null when the peer advertised none for this bundle. */
  peerHash: string | null;
}

/**
 * Pure parity check over the two advertised sets. A bundle mismatches when the peer did not advertise our
 * exact `<prefix><hash>` key AND either our hash is not `vanilla` or the peer advertised any key with the
 * prefix. So two current builds with different rules block, an older peer that never advertises the key
 * only blocks when we run non-vanilla rules, and vanilla vs vanilla always passes. `peer === undefined`
 * (no handshake yet) never blocks.
 */
export function findCoopContentParityMismatches(
  local: Iterable<CoopCapabilityKey>,
  peer: Iterable<CoopCapabilityKey> | undefined,
): CoopContentParityMismatch[] {
  if (peer === undefined) {
    return [];
  }
  const localList = [...local];
  const peerList = [...peer];
  const out: CoopContentParityMismatch[] = [];
  for (const { prefix, label } of COOP_CONTENT_PARITY_BUNDLES) {
    const localKey = localList.find(key => key.startsWith(prefix));
    const peerKey = peerList.find(key => key.startsWith(prefix));
    const localHash = localKey === undefined ? "vanilla" : localKey.slice(prefix.length);
    const matched = localKey !== undefined && peerList.includes(localKey);
    if (!matched && (localHash !== "vanilla" || peerKey !== undefined)) {
      out.push({ prefix, label, localHash, peerHash: peerKey === undefined ? null : peerKey.slice(prefix.length) });
    }
  }
  return out;
}

/** Plain-English refusal both peers show when a content bundle differs. */
export function describeCoopContentParityMismatch(
  mismatch: CoopContentParityMismatch,
  localRole: "host" | "guest",
): string {
  const short = (hash: string | null) =>
    hash === null ? "none" : hash === "vanilla" ? "vanilla" : `${hash.slice(0, 4)}…`;
  const peerLabel = localRole === "host" ? "guest" : "host";
  return `${mismatch.label} rules differ (${peerLabel} ${short(mismatch.peerHash)}, you ${short(mismatch.localHash)}). Both players must refresh.`;
}

/** The content-parity mismatches frozen with the live negotiation (empty when none / not negotiated). */
export function getCoopContentParityMismatches(): readonly CoopContentParityMismatch[] {
  return negotiatedContentParity;
}

/** True when a negotiated session's Mode & Run Timeline rules differ between the peers. */
export function isCoopTimelineParityBlocked(): boolean {
  return negotiatedContentParity.some(m => m.prefix === COOP_CAP_TIMELINE_OVERRIDES_PREFIX);
}

/** True when a negotiated session's Biome & World rules differ between the peers. */
export function isCoopBiomeParityBlocked(): boolean {
  return negotiatedContentParity.some(m => m.prefix === COOP_CAP_BIOME_OVERRIDES_PREFIX);
}
