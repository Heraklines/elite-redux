// Every animated mid-battle form change left a hidden tint sprite on the field and a listener on the battle sprite.
import type { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import { QuietFormChangePhase } from "#phases/quiet-form-change-phase";
import Phaser from "phaser";
import { afterEach, describe, expect, it } from "vitest";

describe("QuietFormChangePhase clean up", () => {
  const previous = globalScene;
  afterEach(() => initGlobalScene(previous));

  it("leaves the field and the sprite's listeners as they were after two form changes", async () => {
    const field: object[] = [];
    const tintSprite = () => {
      const s: Record<string, unknown> = { destroy: () => field.splice(field.indexOf(s), 1) };
      for (const method of ["setAlpha", "setTintFill", "setVisible", "setScale", "setFrame", "stop"]) {
        s[method] = () => s;
      }
      s.play = () => s;
      field.push(s);
      return s;
    };
    initGlobalScene({
      playSound: () => {},
      tweens: { add: (config: { onComplete?: () => void }) => config.onComplete?.() },
    } as unknown as BattleScene);
    const sprite = new Phaser.Events.EventEmitter();
    const phase = {
      pokemon: {
        getSprite: () => sprite,
        setVisible: () => {},
        getBattleSpriteKey: () => "k",
        getSpriteScale: () => 1,
      },
      getPokemonSprite: tintSprite,
      doChangeForm: async () => {},
      showFormChangeTextAndEnd: () => {},
    };
    const tween = (QuietFormChangePhase.prototype as unknown as { playFormChangeTween: () => Promise<void> })
      .playFormChangeTween;

    await tween.call(phase);
    await tween.call(phase);

    expect(field).toHaveLength(0);
    expect(sprite.listenerCount("animationupdate")).toBe(0);
  });
});
