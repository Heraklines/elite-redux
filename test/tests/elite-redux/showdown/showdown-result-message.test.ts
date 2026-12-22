import { showdownResultMessage } from "#phases/showdown-result-phase";
import { describe, expect, it } from "vitest";

describe("Showdown result message", () => {
  it.each(["checksum", "illegalTeam", "earlyDisconnect"] as const)("explains a %s void in words", reason => {
    const message = showdownResultMessage(true, false, reason);
    expect(message).toMatch(/^The match was voided because .+\.$/);
    expect(message).not.toContain(reason);
  });

  it("keeps the win and loss lines", () => {
    expect(showdownResultMessage(false, true, "victory")).toBe("You won the Showdown!");
    expect(showdownResultMessage(false, false, "victory")).toBe("You lost the Showdown.");
  });
});
