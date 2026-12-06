import { getMessageHoldMs } from "#system/text-speed";
import { Setting, SettingKeys } from "#system/settings";
import { describe, expect, it } from "vitest";

describe("Text Speed", () => {
  it("applies no floor when Instant or when there is no delay", () => {
    expect(getMessageHoldMs(1500, 10, 0)).toBeNull();
    expect(getMessageHoldMs(0, 10, 1000)).toBeNull();
  });

  it("holds the floor in real time at 10x game speed", () => {
    // 1500 ms message delay is 150 ms at 10x; the floor lifts it to the chosen hold.
    expect(getMessageHoldMs(1500, 10, 500)).toBe(500);
    expect(getMessageHoldMs(1500, 10, 1000)).toBe(1000);
    expect(getMessageHoldMs(1500, 10, 1500)).toBe(1500);
  });

  it("never shortens a delay that is already longer than the floor", () => {
    expect(getMessageHoldMs(1500, 1, 1000)).toBe(1500);
  });

  it("registers a persisted setting that defaults to Instant", () => {
    const setting = Setting.find(s => s.key === SettingKeys.Text_Speed)!;
    expect(setting.options.map(o => o.value)).toEqual(["0", "500", "1000", "1500"]);
    expect(setting.options[setting.default].label).toBe("Instant");
    expect(setting.description).toBeTruthy();
  });
});
