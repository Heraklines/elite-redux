import { claimUpdateReload } from "#init/init-update-checker";
import { describe, expect, it } from "vitest";

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("update checker reload guard", () => {
  it("reloads once per deployed build, never twice in a row for the same build", () => {
    const storage = memoryStorage();
    expect(claimUpdateReload("build-a", storage)).toBe(true);
    // After the reload the tab still runs an older bundle (stale cache): no second reload.
    expect(claimUpdateReload("build-a", storage)).toBe(false);
    // A newer deploy may reload again.
    expect(claimUpdateReload("build-b", storage)).toBe(true);
  });

  it("does not reload when storage is unavailable or throws", () => {
    expect(claimUpdateReload("build-a", undefined)).toBe(false);
    const throwing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {},
    };
    expect(claimUpdateReload("build-a", throwing)).toBe(false);
  });
});
