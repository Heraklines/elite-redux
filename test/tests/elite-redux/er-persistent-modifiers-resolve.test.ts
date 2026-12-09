import { resolveErModifierClass } from "#data/elite-redux/er-persistent-modifiers";
import { describe, expect, it } from "vitest";

describe("resolveErModifierClass", () => {
  it("resolves a registered class", () => {
    expect(resolveErModifierClass("ErGemModifier")).toBeTypeOf("function");
  });

  it("ignores names that only exist on Object.prototype", () => {
    expect(resolveErModifierClass("constructor")).toBeUndefined();
    expect(resolveErModifierClass("toString")).toBeUndefined();
  });
});
