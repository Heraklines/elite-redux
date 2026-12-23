import { getButtonNameFromIcon, getIconWithSettingName } from "#inputs/config-handler";
import { PAD_DUALSHOCK } from "#inputs/pad-dualshock";
import { PAD_XBOX360 } from "#inputs/pad-xbox360";
import { SettingKeyboard } from "#system/settings-keyboard";
import type { InterfaceConfig } from "#types/configs/inputs";
import { describe, expect, it } from "vitest";

describe("pad button names in text", () => {
  it.each([
    [PAD_XBOX360, ["A", "B", "LB", "Select"]],
    [PAD_DUALSHOCK, ["Cross", "Circle", "L1", "Select"]],
  ])("names the buttons of $padType", (pad, expected) => {
    const config = { ...pad, custom: { ...pad.default } } as unknown as InterfaceConfig;
    const settings = [
      SettingKeyboard.BUTTON_ACTION,
      SettingKeyboard.BUTTON_CANCEL,
      SettingKeyboard.BUTTON_CYCLE_FORM,
      SettingKeyboard.BUTTON_STATS,
    ];
    expect(getButtonNameFromIcon("Trigger_L.png", "?")).toBe("LT");
    expect(settings.map(s => getButtonNameFromIcon(getIconWithSettingName(config, s), "?"))).toEqual(expected);
  });
});
