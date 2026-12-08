import { globalScene } from "#app/global-scene";
import type { UiMode } from "#enums/ui-mode";
import { AwaitableUiHandler } from "#ui/awaitable-ui-handler";
import { getMessageHoldMs } from "#system/text-speed";
import { fixedInt, getFrameMs } from "#utils/common";

export abstract class MessageUiHandler extends AwaitableUiHandler {
  protected textTimer: Phaser.Time.TimerEvent | null;
  protected textCallbackTimer: Phaser.Time.TimerEvent | null;
  public pendingPrompt: boolean;
  private promptGeneration = 0;

  public message: Phaser.GameObjects.Text;
  public prompt: Phaser.GameObjects.Sprite;

  constructor(mode: UiMode | null = null) {
    super(mode);

    this.pendingPrompt = false;
  }

  /**
   * Add the sprite to be displayed at the end of messages with prompts
   * @param container the container to add the sprite to
   */
  initPromptSprite(container: Phaser.GameObjects.Container) {
    if (!this.prompt) {
      const promptSprite = globalScene.add.sprite(0, 0, "prompt");
      promptSprite.setVisible(false);
      promptSprite.setOrigin(0, 0);
      this.prompt = promptSprite;
    }

    if (container) {
      container.add(this.prompt);
    }
  }

  showText(
    text: string,
    delay?: number | null,
    callback?: (() => void) | null,
    callbackDelay?: number | null,
    prompt?: boolean | null,
    promptDelay?: number | null,
  ) {
    this.showTextInternal(text, delay, callback, callbackDelay, prompt, promptDelay);
  }

  showDialogue(
    text: string,
    _name?: string,
    delay?: number | null,
    callback?: (() => void) | null,
    callbackDelay?: number | null,
    prompt?: boolean | null,
    promptDelay?: number | null,
  ) {
    this.showTextInternal(text, delay, callback, callbackDelay, prompt, promptDelay);
  }

  private showTextInternal(
    text: string,
    delay?: number | null,
    callback?: (() => void) | null,
    callbackDelay?: number | null,
    prompt?: boolean | null,
    promptDelay?: number | null,
  ) {
    if (delay === null || delay === undefined) {
      delay = 20;
    }

    // Pattern matching regex that checks for @c{}, @f{}, @s{}, and @f{} patterns within message text and parses them to their respective behaviors.
    const charVarMap = new Map<number, string>();
    const delayMap = new Map<number, number>();
    const soundMap = new Map<number, string>();
    const fadeMap = new Map<number, number>();
    const actionPattern = /@(c|d|s|f)\{(.*?)\}/;
    let actionMatch: RegExpExecArray | null;
    const pokename: string[] = [];
    // One placeholder per field slot: triples have 3, and a missing one made join(undefined) insert ",".
    const repname = globalScene.getPlayerField().map((_, p) => `#POKEMON${p + 1}`);
    for (let p = 0; p < globalScene.getPlayerField().length; p++) {
      pokename.push(globalScene.getPlayerField()[p].getNameToRender());
      text = text.split(pokename[p]).join(repname[p]);
    }
    while ((actionMatch = actionPattern.exec(text))) {
      switch (actionMatch[1]) {
        case "c":
          charVarMap.set(actionMatch.index, actionMatch[2]);
          break;
        case "d":
          delayMap.set(actionMatch.index, Number.parseInt(actionMatch[2]));
          break;
        case "s":
          soundMap.set(actionMatch.index, actionMatch[2]);
          break;
        case "f":
          fadeMap.set(actionMatch.index, Number.parseInt(actionMatch[2]));
          break;
      }
      text = text.slice(0, actionMatch.index) + text.slice(actionMatch.index + actionMatch[2].length + 4);
    }

    for (let p = 0; p < globalScene.getPlayerField().length; p++) {
      text = text.split(repname[p]).join(pokename[p]);
    }
    if (text) {
      // Predetermine overflow line breaks to avoid words breaking while displaying
      const textWords = text.split(" ");
      let lastLineCount = 1;
      let newText = "";
      for (const textWord of textWords) {
        const nextWordText = newText ? `${newText} ${textWord}` : textWord;

        if (textWord.includes("\n")) {
          newText = nextWordText;
          lastLineCount++;
        } else {
          const lineCount = this.message.runWordWrap(nextWordText).split(/\n/g).length;
          if (lineCount > lastLineCount) {
            lastLineCount = lineCount;
            newText = `${newText}\n${textWord}`;
          } else {
            newText = nextWordText;
          }
        }
      }

      text = newText;
    }

    if (this.textTimer) {
      this.textTimer.remove();
      if (this.textCallbackTimer) {
        this.textCallbackTimer.callback();
      }
    }
    if (prompt) {
      const originalCallback = callback;
      callback = () => {
        const showPrompt = () => this.showPrompt(originalCallback, callbackDelay);
        if (promptDelay) {
          globalScene.time.delayedCall(promptDelay, showPrompt);
        } else {
          showPrompt();
        }
      };
    }
    if (delay) {
      this.clearText();
      if (prompt) {
        this.pendingPrompt = true;
      }
      this.textTimer = globalScene.time.addEvent({
        delay,
        callback: () => {
          const charIndex = text.length - this.textTimer?.repeatCount!; // TODO: is this bang correct?
          const charVar = charVarMap.get(charIndex);
          const charSound = soundMap.get(charIndex);
          const charDelay = delayMap.get(charIndex);
          const charFade = fadeMap.get(charIndex);
          this.message.setText(text.slice(0, charIndex));
          const advance = () => {
            if (charVar) {
              globalScene.charSprite.setVariant(charVar);
            }
            if (charSound) {
              globalScene.playSound(charSound);
            }
            if (callback && !this.textTimer?.repeatCount) {
              if (callbackDelay && !prompt) {
                // Text Speed floor: a real-time hold that game speed does not shorten.
                const holdMs = getMessageHoldMs(callbackDelay, globalScene.gameSpeed, globalScene.textHoldMs);
                this.textCallbackTimer = globalScene.time.delayedCall(
                  holdMs === null ? callbackDelay : fixedInt(holdMs),
                  () => {
                    if (this.textCallbackTimer) {
                      this.textCallbackTimer.destroy();
                      this.textCallbackTimer = null;
                    }
                    callback();
                  },
                );
              } else {
                callback();
              }
            }
          };
          if (charDelay) {
            this.textTimer!.paused = true; // TODO: is the bang correct?
            globalScene.tweens.addCounter({
              duration: getFrameMs(charDelay),
              onComplete: () => {
                this.textTimer!.paused = false; // TODO: is the bang correct?
                advance();
              },
            });
          } else if (charFade) {
            this.textTimer!.paused = true;
            globalScene.time.delayedCall(150, () => {
              globalScene.ui.fadeOut(750).then(() => {
                const delay = getFrameMs(charFade);
                globalScene.time.delayedCall(delay, () => {
                  globalScene.ui.fadeIn(500).then(() => {
                    this.textTimer!.paused = false;
                    advance();
                  });
                });
              });
            });
          } else {
            advance();
          }
        },
        repeat: text.length,
      });
    } else {
      this.message.setText(text);
      if (prompt) {
        this.pendingPrompt = true;
      }
      if (callback) {
        callback();
      }
    }
  }

  showPrompt(callback?: (() => void) | null, callbackDelay?: number | null) {
    const wrappedTextLines = this.message.runWordWrap(this.message.text).split(/\n/g);
    const textLinesCount = wrappedTextLines.length;
    const lastTextLine = wrappedTextLines.at(-1) ?? "";
    const lastLineTest = globalScene.add.text(0, 0, lastTextLine, {
      font: "96px emerald",
    });
    lastLineTest.setScale(this.message.scale);
    const lastLineWidth = lastLineTest.displayWidth;
    lastLineTest.destroy();
    if (this.prompt) {
      this.prompt.setPosition(this.message.x + lastLineWidth + 2, this.message.y + (textLinesCount - 1) * 18 + 2);
      this.prompt.play("prompt");
    }
    // Publish prompt readiness LAST. The co-op ME input pump uses `pendingPrompt === false` as the
    // handler-ready signal. Publishing it before `awaitingActionInput`/`onActionInput` created a real
    // race where an ACTION was accepted by the pump (and relayed to the peer) while this handler still
    // rejected it locally. The selected-option callback then never ran, parking both clients at MEs
    // such as Hot Spring. Install the complete action continuation before exposing the ready flag.
    this.onActionInput = () => {
      if (this.prompt) {
        this.prompt.anims.stop();
        this.prompt.setVisible(false);
      }
      if (callback) {
        if (callbackDelay) {
          this.textCallbackTimer = globalScene.time.delayedCall(callbackDelay, () => {
            if (this.textCallbackTimer) {
              this.textCallbackTimer.destroy();
              this.textCallbackTimer = null;
            }
            callback();
          });
        } else {
          callback();
        }
      }
    };
    this.promptGeneration += 1;
    this.awaitingActionInput = true;
    this.pendingPrompt = false;
  }

  isTextAnimationInProgress() {
    if (this.textTimer) {
      return this.textTimer.repeatCount < this.textTimer.repeat;
    }

    return false;
  }

  /**
   * Whether ACTION/CANCEL would be consumed by the message handler right now. Co-op input pumps must
   * use this complete contract instead of inferring readiness from animation flags: a prompt can be
   * visually settled while its action continuation is not yet installed (or has already been consumed).
   */
  isAwaitingPromptAction(): boolean {
    return this.awaitingActionInput === true && this.onActionInput != null;
  }

  /**
   * A pure message surface is actionable only after its exact prompt continuation is armed.
   * Menu subclasses such as PartyUiHandler override this because their ordinary cursor input
   * remains actionable while no message prompt is active.
   */
  override isCoopV2InputActionable(): boolean {
    return this.active && this.isAwaitingPromptAction();
  }

  /**
   * Monotonic identity for human-action prompts published by this handler. A single battle phase can
   * show more than one prompt, so phase object identity alone cannot safely deduplicate browser or
   * co-op input drivers.
   */
  getPromptGeneration(): number {
    return this.promptGeneration;
  }

  /**
   * Advance the monotonic prompt-generation identity for a subclass that arms an ACTION prompt WITHOUT
   * routing through {@linkcode showTextInternal} (which bumps it at {@linkcode promptGeneration}). The
   * level-up stat panel ({@linkcode BattleMessageUiHandler.promptLevelUpStats}) and the IV panel each
   * re-arm `awaitingActionInput` in place for a NEW human-action sub-prompt; without a fresh generation
   * the co-op / browser input drivers (which deduplicate one Space per generation) cannot tell the
   * second sub-prompt from the first, so they never advance it and the host parks in LevelUpPhase and
   * never reaches CoopTurnCommitPhase. Bumping keeps each sub-prompt a distinct, advanceable stage.
   */
  protected bumpPromptGeneration(): void {
    this.promptGeneration += 1;
  }

  clearText() {
    this.message.setText("");
    this.pendingPrompt = false;
  }

  clear() {
    super.clear();
  }
}
