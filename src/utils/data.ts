import { loggedInUser } from "#app/account";
import { saveKey } from "#app/constants";
import type { FunModeConfig } from "#data/elite-redux/er-fun-mode";
import type { Starter, StarterAttributes } from "#types/save-data";
import { measureSyncSpan } from "#utils/perf-diagnostics";
import { encodeSavePayload, SAVE_COMPRESS_PREFIX } from "#utils/save-codec";
import { AES, enc } from "crypto-js";
import { decompressFromBase64 } from "lz-string";

/**
 * Perform a deep copy of an object.
 * @param values - The object to be deep copied.
 * @returns A new object that is a deep copy of the input.
 */
export function deepCopy<T extends object>(values: T): T {
  // Convert the object to a JSON string and parse it back to an object to perform a deep copy
  return JSON.parse(JSON.stringify(values));
}

/**
 * Deeply merge two JSON objects' common properties together.
 * This copies all values from `source` that match properties inside `dest`,
 * checking recursively for non-null nested objects.

 * If a property in `source` does not exist in `dest` or its `typeof` evaluates differently, it is skipped.
 * If it is a non-array object, its properties are recursed into and checked in turn.
 * All other values are copied verbatim.
 * @param dest - The object to merge values into
 * @param source - The object to source merged values from
 * @remarks Do not use for regular objects; this is specifically made for JSON copying.
 */
export function deepMergeSpriteData(dest: object, source: object) {
  for (const key of Object.keys(source)) {
    if (
      !(key in dest)
      || typeof source[key] !== typeof dest[key]
      || Array.isArray(source[key]) !== Array.isArray(dest[key])
    ) {
      continue;
    }

    // Pure objects get recursed into; everything else gets overwritten
    if (typeof source[key] !== "object" || source[key] === null || Array.isArray(source[key])) {
      dest[key] = source[key];
    } else {
      deepMergeSpriteData(dest[key], source[key]);
    }
  }
}

export function encrypt(data: string, bypassLogin: boolean): string {
  return measureSyncSpan(
    bypassLogin ? "save:compress" : "save:compress+aes",
    () => encodeSavePayload(data, bypassLogin, saveKey),
    `bytes=${data.length}`,
  );
}

/** A stuck worker must never hang a save: after this long it is dropped and the sync path takes over. */
const SAVE_WORKER_TIMEOUT_MS = 4000;

let saveWorker: Worker | null | undefined; // undefined = not started, null = unavailable (permanent sync fallback)
const pendingSaveJobs = new Map<number, (result: string | null) => void>();
let nextSaveJobId = 0;
let encryptAsyncChain: Promise<unknown> = Promise.resolve();

function dropSaveWorker(): void {
  saveWorker?.terminate();
  saveWorker = null;
  for (const settle of pendingSaveJobs.values()) {
    settle(null);
  }
  pendingSaveJobs.clear();
}

function getSaveWorker(): Worker | null {
  if (saveWorker !== undefined) {
    return saveWorker;
  }
  if (typeof Worker === "undefined") {
    return (saveWorker = null);
  }
  try {
    const worker = new Worker(new URL("./save-codec.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; result: string | null }>) => {
      pendingSaveJobs.get(data.id)?.(data.result);
    };
    worker.onerror = dropSaveWorker;
    saveWorker = worker;
  } catch {
    saveWorker = null;
  }
  return saveWorker;
}

/**
 * Same output as {@linkcode encrypt} (byte-identical for guest saves; AES output differs only by its random salt),
 * but the LZ compression and AES run on a Web Worker so the main thread does not hitch. Falls back to the sync
 * {@linkcode encrypt} when Workers are unavailable or the worker fails or stalls. Only for callers that are already
 * async: page-unload writes must keep using {@linkcode encrypt}.
 *
 * Calls are queued, so results resolve in call order even when one falls back to the sync path; a later
 * save's bytes can therefore never be written before an earlier one's.
 */
export function encryptAsync(data: string, bypassLogin: boolean): Promise<string> {
  const run = async (): Promise<string> => {
    const worker = getSaveWorker();
    if (worker) {
      const result = await new Promise<string | null>(resolve => {
        const id = nextSaveJobId++;
        const timer = setTimeout(dropSaveWorker, SAVE_WORKER_TIMEOUT_MS);
        pendingSaveJobs.set(id, answer => {
          clearTimeout(timer);
          pendingSaveJobs.delete(id);
          resolve(answer);
        });
        try {
          worker.postMessage({ id, data, bypassLogin, key: saveKey });
        } catch {
          pendingSaveJobs.get(id)?.(null);
        }
      });
      if (result != null) {
        return result;
      }
    }
    return encrypt(data, bypassLogin);
  };
  const job = encryptAsyncChain.then(run);
  encryptAsyncChain = job.catch(() => {});
  return job;
}

/**
 * Thrown when a stored save payload cannot be DECODED - a corrupt or truncated
 * localStorage blob, a wrong-codec guest/AES mix, or a failed decompression.
 *
 * The underlying codecs raise BARE, unclassifiable errors: crypto-js throws
 * `Error: Malformed UTF-8 data` when an AES blob decrypts to invalid UTF-8 bytes
 * (the exact error a live save-loss report showed ESCAPING UNCAUGHT during
 * save-load, attributed to the dynamically-imported chunk that happens to bundle
 * crypto-js), and the guest path's `atob`/`decodeURIComponent` throw
 * `URIError: URI malformed`. Wrapping both at this single decode boundary means
 * callers can tell "these bytes are corrupt" from any other failure, and the raw
 * codec error is LOGGED here instead of surfacing alone with no context.
 */
export class SaveDecodeError extends Error {
  constructor(cause: unknown) {
    super(`Save data could not be decoded: ${cause instanceof Error ? cause.message : String(cause)}`);
    this.name = "SaveDecodeError";
    // Preserve the original codec error for anyone inspecting the chain.
    (this as { cause?: unknown }).cause = cause;
  }
}

export function decrypt(data: string, bypassLogin: boolean): string {
  try {
    if (bypassLogin) {
      // New (compressed) guest saves are stored as the bare marked payload; legacy
      // guest saves are btoa(encodeURIComponent(json)).
      return data.startsWith(SAVE_COMPRESS_PREFIX)
        ? (decompressFromBase64(data.slice(SAVE_COMPRESS_PREFIX.length)) ?? "")
        : decodeURIComponent(atob(data));
    }
    const plain = AES.decrypt(data, saveKey).toString(enc.Utf8);
    // Legacy AES saves decrypt straight to JSON; new ones to the marked payload.
    return plain.startsWith(SAVE_COMPRESS_PREFIX)
      ? (decompressFromBase64(plain.slice(SAVE_COMPRESS_PREFIX.length)) ?? "")
      : plain;
  } catch (err) {
    // A corrupt / truncated / wrong-codec blob makes crypto-js throw "Malformed
    // UTF-8 data" (AES path) or atob/decodeURIComponent throw "URI malformed"
    // (guest path). Classify + LOG the corruption here so no raw, unattributable
    // codec error escapes the save/boot path, then rethrow a TYPED error so every
    // caller keeps the SAME throw-contract. We deliberately do NOT swallow this
    // and return "" - a caller that mistook empty for "no save" could overwrite
    // good local data. Preserving the throw keeps corrupt bytes untouched.
    console.error("[save] decrypt failed - corrupt or wrong-codec save payload:", err);
    throw new SaveDecodeError(err);
  }
}

/**
 * Decode an imported `.prsv` file supporting BOTH flavours produced by PokeRogue
 * and PokeRogue Redux:
 *  1. Bare `LZ1:...` (guest-mode export)
 *  2. AES-encrypted `.prsv` (standard export — decrypts to either `LZ1:...` or JSON)
 *  3. Plain JSON or legacy base64 guest save
 */
export function decodeImportedPrsvText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new SaveDecodeError("Empty save payload");
  }
  if (trimmed.startsWith(SAVE_COMPRESS_PREFIX)) {
    const decoded = decrypt(trimmed, true);
    if (decoded) {
      return decoded;
    }
    throw new SaveDecodeError("Failed to decompress LZ1 save payload");
  }
  if (trimmed.startsWith("{")) {
    return trimmed;
  }
  try {
    const aesDecoded = decrypt(trimmed, false);
    if (aesDecoded) {
      return aesDecoded;
    }
  } catch {
    // Fall through to legacy base64 guest decode
  }
  return decrypt(trimmed, true);
}

/** Validate an imported RUN_HISTORY JSON string: every entry must have exact keys. */
export function validateImportedRunHistory(dataStr: string): boolean {
  const data = JSON.parse(dataStr);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return false;
  }
  const keys = Object.keys(data);
  if (keys.length === 0) {
    return false;
  }
  return keys.every(key => {
    const entry = data[key];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return false;
    }
    const entryKeys = Object.keys(entry);
    return entryKeys.length === 3 && ["isFavorite", "isVictory", "entry"].every(v => entryKeys.includes(v));
  });
}

export interface ImportBackupResult {
  readonly ok: boolean;
  readonly backedUp: boolean;
}

/**
 * Snapshot an existing localStorage save slot before an import overwrites it.
 * Two slots: `<key>_bak` holds the save from before the FIRST import (kept until
 * restored or discarded), `<key>_bak_prev` holds the save from just before the
 * LATEST import (replaced on every later import). So a wrong-file import cannot
 * lose the original, and weeks of play before a later import are still backed up.
 * Returns `{ ok: false }` on storage failure (e.g. quota) so the caller can abort.
 */
export function backupLocalStorageBeforeImport(dataKey: string): ImportBackupResult {
  try {
    const existing = localStorage.getItem(dataKey);
    if (existing == null) {
      return { ok: true, backedUp: false };
    }
    const bakKey = localStorage.getItem(`${dataKey}_bak`) == null ? `${dataKey}_bak` : `${dataKey}_bak_prev`;
    localStorage.setItem(bakKey, existing);
    const stored = localStorage.getItem(bakKey) === existing;
    return { ok: stored, backedUp: stored };
  } catch {
    return { ok: false, backedUp: false };
  }
}

export function hasLocalStorageBackup(dataKey: string): boolean {
  try {
    return localStorage.getItem(`${dataKey}_bak_prev`) != null || localStorage.getItem(`${dataKey}_bak`) != null;
  } catch {
    return false;
  }
}

/**
 * Restore the newest backup into `<key>` and remove it to reclaim quota:
 * `<key>_bak_prev` first, then `<key>_bak`. Restoring twice steps back to the
 * save from before the first import.
 */
export function restoreLocalStorageBackup(dataKey: string): boolean {
  try {
    const bakKey = localStorage.getItem(`${dataKey}_bak_prev`) == null ? `${dataKey}_bak` : `${dataKey}_bak_prev`;
    const bak = localStorage.getItem(bakKey);
    if (bak == null) {
      return false;
    }
    localStorage.setItem(dataKey, bak);
    if (localStorage.getItem(dataKey) !== bak) {
      return false;
    }
    localStorage.removeItem(bakKey);
    return true;
  } catch {
    return false;
  }
}

/** Discard both backups to reclaim localStorage quota once the player is happy with their import. */
export function discardLocalStorageBackup(dataKey: string): void {
  try {
    localStorage.removeItem(`${dataKey}_bak_prev`);
    localStorage.removeItem(`${dataKey}_bak`);
  } catch {
    // ignore storage errors on cleanup
  }
}

/** A stored JSON object, or `{}` when the key is absent or damaged, so bad bytes can't stop the game starting. */
export function readStoredObject(key: string): Record<string, any> {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value;
    }
    console.warn(`Ignoring damaged "${key}" in localStorage: not an object`);
  } catch (err) {
    console.warn(`Ignoring damaged "${key}" in localStorage:`, err);
  }
  return {};
}

/**
 * Check if an object has no properties of its own (its shape is `{}`). An empty array is considered a bare object.
 * @param obj - Object to check
 * @returns - Whether the object is bare
 */
export function isBareObject(obj: any): boolean {
  if (typeof obj !== "object") {
    return false;
  }
  // biome-ignore lint/suspicious/useGuardForIn: Checking a bare object should include prototype chain
  for (const _ in obj) {
    return false;
  }
  return true;
}

// the latest data saved/loaded for the Starter Preferences. Required to reduce read/writes. Initialize as "{}", since this is the default value and no data needs to be stored if present.
// if they ever add private static variables, move this into StarterPrefs
const StarterPrefers_DEFAULT: string = "{}";
let StarterPrefers_private_latest: string = StarterPrefers_DEFAULT;

export interface StarterPreferences {
  [key: number]: StarterAttributes | undefined;
}
// called on starter selection show once

export function loadStarterPreferences(): StarterPreferences {
  return JSON.parse(
    (StarterPrefers_private_latest =
      localStorage.getItem(`starterPrefs_${loggedInUser?.username}`) || StarterPrefers_DEFAULT),
  );
}

export function saveStarterPreferences(prefs: StarterPreferences): void {
  // Fastest way to check if an object has any properties (does no allocation)
  if (isBareObject(prefs)) {
    console.warn("Refusing to save empty starter preferences");
    return;
  }
  // no reason to store `{}` (for starters not customized)
  const pStr: string = JSON.stringify(prefs, (_, value) => (isBareObject(value) ? undefined : value));
  if (pStr !== StarterPrefers_private_latest) {
    console.log("%cSaving starter preferences", "color: blue");
    // something changed, store the update
    localStorage.setItem(`starterPrefs_${loggedInUser?.username}`, pStr);
    // update the latest prefs
    StarterPrefers_private_latest = pStr;
  }
}

// =============================================================================
// ER "last team" persistence — remembers the exact Starter[] from the player's
// previous run so starter-select can offer a one-tap "use my last team" action.
// User-namespaced raw JSON in localStorage, mirroring the starterPrefs pattern.
// =============================================================================

function lastTeamKey(): string {
  return `lastTeam_${loggedInUser?.username}`;
}

/** Returns the player's previously-used team, or `null` if none is stored / it is malformed. */
export function loadLastTeam(): Starter[] | null {
  const raw = localStorage.getItem(lastTeamKey());
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as Starter[]) : null;
  } catch {
    return null;
  }
}

/** Persist the finalized {@linkcode Starter} array used to start a run. */
export function saveLastTeam(starters: Starter[]): void {
  if (!Array.isArray(starters) || starters.length === 0) {
    return;
  }
  localStorage.setItem(lastTeamKey(), JSON.stringify(starters));
}

// =============================================================================
// ER (#382): last-used challenge configuration, per account. Saved when a
// challenge run actually starts; the challenge screen re-applies it with R.
// =============================================================================

interface SavedChallenge {
  id: number;
  value: number;
  severity: number;
}

function lastChallengesKey(): string {
  return `lastChallenges_${loggedInUser?.username}`;
}

/** The last challenge configuration the player started a run with, or null. */
export function loadLastChallenges(): SavedChallenge[] | null {
  const raw = localStorage.getItem(lastChallengesKey());
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as SavedChallenge[]) : null;
  } catch {
    return null;
  }
}

/** Persist the challenge configuration a run is starting with. */
export function saveLastChallenges(challenges: readonly { id: number; value: number; severity: number }[]): void {
  const active = challenges.filter(c => c.value !== 0).map(({ id, value, severity }) => ({ id, value, severity }));
  if (active.length === 0) {
    return;
  }
  localStorage.setItem(lastChallengesKey(), JSON.stringify(active));
}

export type SavedFunModeConfig = Omit<FunModeConfig, "abilityRerollSeed">;

const FUN_MODE_CONFIG_KEYS: readonly (keyof SavedFunModeConfig)[] = [
  "difficulty",
  "debugMode",
  "randomizePokemon",
  "randomizeTypes",
  "randomizeAbilities",
  "randomizeLevelUpMoves",
  "megaMode",
  "megaMixMode",
  "shuffleStats",
  "shuffleEvolutions",
  "itemChaos",
  "weatherRoulette",
  "scrambleMoves",
  "abilityAvalanche",
  "moodyMode",
  "sprintMode",
  "tierShift",
  "ultraLuck",
  "magicRun",
  "trainerSwap",
  "allInOne",
  "colorfulMons",
];

const LEGACY_FUN_MODE_CONFIG_KEYS: readonly (keyof SavedFunModeConfig)[] = [
  "randomizePokemon",
  "randomizeTypes",
  "randomizeAbilities",
  "randomizeLevelUpMoves",
  "megaMode",
  "shuffleStats",
];

function lastFunModeKey(): string {
  return `lastFunMode_${loggedInUser?.username}`;
}

/** The modifier choices used for the player's previous Fun Mode run. */
export function loadLastFunModeConfig(): SavedFunModeConfig | null {
  const raw = localStorage.getItem(lastFunModeKey());
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<SavedFunModeConfig> | null;
    if (
      !parsed
      || !LEGACY_FUN_MODE_CONFIG_KEYS.every(key => typeof parsed[key] === "boolean")
      || !FUN_MODE_CONFIG_KEYS.every(key =>
        key === "difficulty"
          ? parsed[key] == null || parsed[key] === "youngster" || parsed[key] === "hell"
          : parsed[key] == null || typeof parsed[key] === "boolean",
      )
    ) {
      return null;
    }
    return Object.fromEntries(
      FUN_MODE_CONFIG_KEYS.map(key => [
        key,
        key === "difficulty" ? (parsed[key] === "hell" ? "hell" : "youngster") : parsed[key] === true,
      ]),
    ) as SavedFunModeConfig;
  } catch {
    return null;
  }
}

/** Persist the modifier choices for a Fun Mode run without reusing its ability-reroll seed. */
export function saveLastFunModeConfig(config: Readonly<FunModeConfig>): void {
  const saved = Object.fromEntries(FUN_MODE_CONFIG_KEYS.map(key => [key, config[key]])) as SavedFunModeConfig;
  localStorage.setItem(lastFunModeKey(), JSON.stringify(saved));
}
