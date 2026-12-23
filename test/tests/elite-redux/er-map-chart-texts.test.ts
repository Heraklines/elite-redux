import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("encounter texts that point at the World Map", () => {
  it.each([
    "echo-chamber",
    "informant",
    "lost-wanderer",
    "message-in-a-bottle",
    "observatory",
    "sunken-vessel",
  ])("%s fits the two-line message box", name => {
    const text = readFileSync(`locales/en/mystery-encounters/${name}-dialogue.json`, "utf8");
    const line = text.split("\n").find(l => l.includes("Open the World Map"))!;
    const pages = line.slice(line.indexOf(": ") + 3).split("$");
    // Measured in game: 111 characters wrap to two lines, 113 need a third.
    expect(Math.max(...pages.map(p => p.replace(/",?\s*$/, "").length))).toBeLessThanOrEqual(111);
  });
});
