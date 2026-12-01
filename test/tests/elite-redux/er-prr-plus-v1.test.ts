import { beforeEach, describe, expect, it, vi } from "vitest";
import { AES } from "crypto-js";
import { saveKey } from "#app/constants";
import { coopServerBase, isCoopNetworkingConfigured } from "#data/elite-redux/coop/coop-webrtc-connect";
import { preloadErUsageTiers } from "#data/elite-redux/er-usage-tiers";
import {
  SaveDecodeError,
  backupLocalStorageBeforeImport,
  decodeImportedPrsvText,
  discardLocalStorageBackup,
  encrypt,
  hasLocalStorageBackup,
  restoreLocalStorageBackup,
  validateImportedRunHistory,
} from "#utils/data";

describe("PRR+ Guest v1 save import & leak guards", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => store.clear(),
      },
    });
  });

  it("decodes bare LZ1 guest exports, AES-encrypted .prsv exports, and plain JSON", () => {
    const sample = JSON.stringify({ dexData: { 1: { seenCount: 3 } }, timestamp: 1700000000 });
    const guestLz1 = encrypt(sample, true);
    const aesWrappedLz1 = encrypt(sample, false);
    const legacyAesJson = AES.encrypt(sample, saveKey).toString();

    expect(guestLz1.startsWith("LZ1:")).toBe(true);
    expect(decodeImportedPrsvText(guestLz1)).toBe(sample);
    expect(decodeImportedPrsvText(aesWrappedLz1)).toBe(sample);
    expect(decodeImportedPrsvText(legacyAesJson)).toBe(sample);
    expect(decodeImportedPrsvText(sample)).toBe(sample);
    expect(() => decodeImportedPrsvText("")).toThrow(SaveDecodeError);
  });

  it("validates every RUN_HISTORY entry instead of keeping only the last entry result", () => {
    const allValid = JSON.stringify({
      run1: { isFavorite: false, isVictory: true, entry: { wave: 200 } },
      run2: { isFavorite: true, isVictory: false, entry: { wave: 45 } },
    });
    const badFirstGoodLast = JSON.stringify({
      run1: { isFavorite: false, badKey: 123 },
      run2: { isFavorite: true, isVictory: true, entry: { wave: 200 } },
    });

    expect(validateImportedRunHistory(allValid)).toBe(true);
    expect(validateImportedRunHistory(badFirstGoodLast)).toBe(false);
    expect(validateImportedRunHistory("{}")).toBe(false);
  });

  it("preserves the first _bak across repeated imports, restores and frees it, and aborts on quota error", () => {
    expect(backupLocalStorageBeforeImport("data_guest")).toEqual({ ok: true, backedUp: false });
    expect(hasLocalStorageBackup("data_guest")).toBe(false);

    localStorage.setItem("data_guest", "LZ1:original-save");
    expect(backupLocalStorageBeforeImport("data_guest")).toEqual({ ok: true, backedUp: true });
    expect(localStorage.getItem("data_guest_bak")).toBe("LZ1:original-save");
    expect(hasLocalStorageBackup("data_guest")).toBe(true);

    // Second import must NOT clobber the original pre-import backup
    localStorage.setItem("data_guest", "LZ1:imported-save-1");
    expect(backupLocalStorageBeforeImport("data_guest")).toEqual({ ok: true, backedUp: true });
    expect(localStorage.getItem("data_guest_bak")).toBe("LZ1:original-save");

    // Restoring writes original back and frees _bak to reclaim quota
    expect(restoreLocalStorageBackup("data_guest")).toBe(true);
    expect(localStorage.getItem("data_guest")).toBe("LZ1:original-save");
    expect(hasLocalStorageBackup("data_guest")).toBe(false);

    // Discard frees _bak
    expect(backupLocalStorageBeforeImport("data_guest")).toEqual({ ok: true, backedUp: true });
    discardLocalStorageBackup("data_guest");
    expect(hasLocalStorageBackup("data_guest")).toBe(false);

    // Quota failure returns { ok: false } so importData aborts
    const throwingStorage = {
      getItem: (k: string) => (k === "data_guest" ? "LZ1:original-save" : null),
      setItem: () => {
        throw new DOMException("QuotaExceededError");
      },
      removeItem: () => {},
      clear: () => {},
    };
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: throwingStorage });
    expect(backupLocalStorageBeforeImport("data_guest")).toEqual({ ok: false, backedUp: false });
  });

  it("does not default co-op networking to an external worker when VITE_COOP_SERVER_URL is unset", () => {
    expect(coopServerBase()).toBe("");
    expect(isCoopNetworkingConfigured()).toBe(false);
  });

  it("does not fetch remote usage-tiers.json in guest mode (bypassLogin)", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    preloadErUsageTiers();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
