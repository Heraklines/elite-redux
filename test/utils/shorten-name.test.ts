import { shortenNameStep } from "#utils/strings";
import { describe, expect, it } from "vitest";

/** Shorten until it fits `max` characters, the way the party slot and battle box loops do. */
function shortenToFit(name: string, max: number): string {
  let out = name;
  while (out.length > max) {
    out = shortenNameStep(out);
  }
  return out;
}

describe("shortenNameStep", () => {
  it("never cuts the last word mid-word (Darkrai Nightmare)", () => {
    expect(shortenToFit("Darkrai Nightmare", 14)).toBe("Darkrai N.");
    expect(shortenToFit("Darkrai Nightmare", 9)).toBe("Darkrai");
  });

  it("drops a trailing one-letter word whole", () => {
    expect(shortenToFit("Mega Charizard X", 15)).toBe("Mega Charizard");
  });

  it("single words lose a letter and keep one period", () => {
    expect(shortenNameStep("Charizard")).toBe("Charizar.");
    expect(shortenNameStep("Charizar.")).toBe("Chariza.");
  });
});
