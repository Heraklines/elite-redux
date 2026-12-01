import { beforeEach, describe, expect, it } from "vitest";
import { AES } from "crypto-js";
import { saveKey } from "#app/constants";
import { coopServerBase, isCoopNetworkingConfigured } from "#data/elite-redux/coop/coop-webrtc-connect";
import {
  SaveDecodeError,
  backupLocalStorageBeforeImport,
  decodeImportedPrsvText,
  encrypt,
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

  it("snapshots existing localStorage save to <key>_bak before import overwrite", () => {
    expect(backupLocalStorageBeforeImport("data_guest")).toBe(false);
    localStorage.setItem("data_guest", "LZ1:original-save");
    expect(backupLocalStorageBeforeImport("data_guest")).toBe(true);
    expect(localStorage.getItem("data_guest_bak")).toBe("LZ1:original-save");
  });

  it("does not default co-op networking to an external worker when VITE_COOP_SERVER_URL is unset", () => {
    expect(coopServerBase()).toBe("");
    expect(isCoopNetworkingConfigured()).toBe(false);
  });
});
