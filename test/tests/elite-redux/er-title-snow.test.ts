import { globalScene, initGlobalScene } from "#app/global-scene";
import { TitleUiHandler } from "#ui/title-ui-handler";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("Title screen snow", () => {
  const original = globalScene;
  afterEach(() => initGlobalScene(original));

  it("keeps only one snow animation running and stops it when the title closes", () => {
    const tweens: { remove: ReturnType<typeof vi.fn> }[] = [];
    initGlobalScene({
      scaledCanvas: { width: 320, height: 180 },
      add: { tileSprite: () => ({ setOrigin: vi.fn(), destroy: vi.fn() }) },
      tweens: {
        add: () => {
          const tween = { remove: vi.fn() };
          tweens.push(tween);
          return tween;
        },
      },
    } as unknown as typeof globalScene);
    const title = Object.assign(Object.create(TitleUiHandler.prototype), {
      titleContainer: { addAt: vi.fn() },
      prsvDropOverlay: null,
      getUi: () => ({ getMessageHandler: () => ({ bg: {} }) }),
      closeRichInboxDetail: vi.fn(),
      closeInboxDetail: vi.fn(),
      optionSelectContainer: { setVisible: vi.fn() },
      eraseCursor: vi.fn(),
    });

    title.getSnow();
    title.getSnow();
    expect(tweens[0].remove).toHaveBeenCalledOnce();

    title.clear();
    expect(tweens[1].remove).toHaveBeenCalledOnce();
  });
});
