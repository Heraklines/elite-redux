import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Evos = Record<string, { to: number[]; from: number[] }>;

describe("editor evolutions data", () => {
  it("does not link a base line to a Redux-only evolution (Araquanid -> Frostula, Fearow -> Terrow)", () => {
    const evos = JSON.parse(readFileSync("editor/data/evolutions.json", "utf8")) as Evos;
    expect(evos["752"].to).not.toContain(10049);
    expect(evos["22"].to).not.toContain(10879);
    expect(evos["10049"].from).not.toContain(752);
  });
});

describe("editor species names", () => {
  it("every Mega species is named as a Mega (Ogerpon Wellspring Mega, not Ogerpon Wellspring)", () => {
    const all = JSON.parse(readFileSync("editor/data/all-species.json", "utf8")) as Array<{
      const: string;
      name: string;
    }>;
    const unnamed = all.filter(s => /_MEGA(_|$)/.test(s.const) && !s.name.includes("Mega"));
    expect(unnamed.map(s => s.const)).toEqual([]);
  });
});
