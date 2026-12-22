import { pokerogueApi } from "#api/api";
import { loggedInUser, updateUserInfo } from "#app/account";
import { isDevToolsEnabled } from "#app/dev-tools/registry";
import { globalScene } from "#app/global-scene";
import { handleTutorial, Tutorial } from "#app/tutorial";
import { bypassLogin, isBeta, isDev } from "#constants/app-constants";
import { clearCoopRuntime } from "#data/elite-redux/coop/coop-runtime";
import { submitBugReport } from "#data/elite-redux/er-bug-report";
import { isErEndlessContinuationActive } from "#data/elite-redux/er-endless-continuation";
import { getFunModeConfig, isFunDebugModeActive } from "#data/elite-redux/er-fun-mode";
import { getMoodyEnemyBoonLoadout } from "#data/elite-redux/moody/moody-enemy";
import { getMoodyModeState } from "#data/elite-redux/moody/moody-state";
import { AdminMode, getAdminModeName } from "#enums/admin-mode";
import { Button } from "#enums/buttons";
import { GameDataType } from "#enums/game-data-type";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import type { OptionSelectConfig, OptionSelectItem } from "#ui/abstract-option-select-ui-handler";
import type { AwaitableUiHandler } from "#ui/awaitable-ui-handler";
import { BgmBar } from "#ui/bgm-bar";
import { MessageUiHandler } from "#ui/message-ui-handler";
import { getMoodyLivePresentationSnapshot } from "#ui/moody/moody-live-presentation";
import { addTextObject, getTextStyleOptions } from "#ui/text";
import { addWindow, WindowVariant } from "#ui/ui-theme";
import { fixedInt, sessionIdKey } from "#utils/common";
import { getCookie } from "#utils/cookies";
import { getEnumValues } from "#utils/enums";
import { buildDiagnosticLogReport, saveLogReportToDisk } from "#utils/send-logs-button";
import { toCamelCase } from "#utils/strings";
import i18next from "i18next";

enum MenuOptions {
  GAME_SETTINGS,
  ACHIEVEMENTS,
  STATS,
  EGG_LIST,
  EGG_GACHA,
  POKEDEX,
  MANAGE_DATA,
  COMMUNITY,
  SAVE_AND_QUIT,
  LOG_OUT,
  MOODY_LEDGER,
  MOODY_ENEMY,
  ENDLESS_RIFT_LEDGER,
  // Showdown 1v1 (D4): concede the duel. Shown only inside a live showdown battle.
  FORFEIT,
  // Dev builds only (isDevToolsEnabled): Fusion Builder test menu, shown inside a run.
  FUSION_DEV,
}

let wikiUrl = "https://wiki.pokerogue.net/start";
const discordUrl = "https://discord.gg/pokerogue";
const githubUrl = "https://github.com/pagefaultgames/pokerogue";
const redditUrl = "https://www.reddit.com/r/pokerogue";
const donateUrl = "https://github.com/sponsors/pagefaultgames";
// Elite Redux community + source (AGPL: the source link must be discoverable).
const erDiscordUrl = "https://discord.gg/g6Gt448sp";
const erSourceUrl = "https://github.com/Heraklines/elite-redux";
const isOauthConfigured = (value: string | undefined) => !!value && value !== "placeholder" && value !== "1234567890";

export class MenuUiHandler extends MessageUiHandler {
  private static readonly VISIBLE_MENU_ROWS = 9;

  private readonly textPadding = 8;
  private readonly defaultMessageBoxWidth = 220;
  private readonly defaultWordWrapWidth = 1224;

  private menuContainer: Phaser.GameObjects.Container;
  private menuMessageBoxContainer: Phaser.GameObjects.Container;
  private menuOverlay: Phaser.GameObjects.Rectangle;

  private menuBg: Phaser.GameObjects.NineSlice;
  protected optionSelectText: Phaser.GameObjects.Text;

  private cursorObj: Phaser.GameObjects.Image | null;
  private menuScrollUpArrow: Phaser.GameObjects.Image | null = null;
  private menuScrollDownArrow: Phaser.GameObjects.Image | null = null;
  private menuScrollTop = 0;
  private menuLabels: string[] = [];

  private excludedMenus: () => ConditionalMenu[];
  private menuOptions: MenuOptions[];

  protected manageDataConfig: OptionSelectConfig;
  protected communityConfig: OptionSelectConfig;

  // Windows for the default message box and the message box for testing dialogue
  private menuMessageBox: Phaser.GameObjects.NineSlice;
  private dialogueMessageBox: Phaser.GameObjects.NineSlice;

  protected scale = 0.1666666667;

  public bgmBar: BgmBar;

  constructor(mode: UiMode | null = null) {
    super(mode);

    this.excludedMenus = () => [
      {
        condition: [UiMode.COMMAND, UiMode.TITLE].includes(mode ?? UiMode.TITLE),
        options: [MenuOptions.EGG_GACHA, MenuOptions.EGG_LIST],
      },
      { condition: bypassLogin, options: [MenuOptions.LOG_OUT] },
      // Showdown 1v1 (D4): Forfeit shows ONLY inside a live showdown battle.
      {
        condition: !(globalScene.gameMode.isShowdown && globalScene.currentBattle != null),
        options: [MenuOptions.FORFEIT],
      },
      // A unilateral save-and-title transition destroys only one side of a shared run. Co-op
      // persistence/resume must cross the two-player transaction boundary instead.
      { condition: globalScene.gameMode.isCoop, options: [MenuOptions.SAVE_AND_QUIT] },
      {
        condition: !(globalScene.gameMode.isFun && getFunModeConfig().moodyMode && getMoodyModeState() != null),
        options: [MenuOptions.MOODY_LEDGER, MenuOptions.MOODY_ENEMY],
      },
      { condition: getMoodyEnemyBoonLoadout() == null, options: [MenuOptions.MOODY_ENEMY] },
      { condition: !isErEndlessContinuationActive(), options: [MenuOptions.ENDLESS_RIFT_LEDGER] },
      { condition: !isDevToolsEnabled() || !globalScene.currentBattle, options: [MenuOptions.FUSION_DEV] },
    ];

    this.menuOptions = getEnumValues(MenuOptions).filter(m => {
      return !this.excludedMenus().some(exclusion => exclusion.condition && exclusion.options.includes(m));
    });
  }

  setup(): void {
    const ui = this.getUi();
    // wiki url directs based on languges available on wiki
    const lang = i18next.resolvedLanguage?.slice(0, 2)!; // TODO: is this bang correct?
    if (["de", "fr", "ko", "zh"].includes(lang)) {
      wikiUrl = `https://wiki.pokerogue.net/${lang}:start`;
    }

    this.bgmBar = new BgmBar();
    this.bgmBar.setup();

    ui.bgmBar = this.bgmBar;

    this.menuContainer = globalScene.add.container(1, -globalScene.scaledCanvas.height + 1);
    this.menuContainer.setName("menu");
    this.menuContainer.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, globalScene.scaledCanvas.width, globalScene.scaledCanvas.height),
      Phaser.Geom.Rectangle.Contains,
    );

    this.menuOverlay = new Phaser.GameObjects.Rectangle(
      globalScene,
      -1,
      -1,
      globalScene.scaledCanvas.width,
      globalScene.scaledCanvas.height,
      0xffffff,
      0.3,
    );
    this.menuOverlay.setName("menu-overlay");
    this.menuOverlay.setOrigin(0, 0);
    this.menuContainer.add(this.menuOverlay);

    this.menuContainer.add(this.bgmBar);

    this.menuContainer.setVisible(false);
  }

  render() {
    const ui = this.getUi();
    this.excludedMenus = () => [
      {
        condition: globalScene.phaseManager.getCurrentPhase().is("SelectModifierPhase"),
        options: [MenuOptions.EGG_GACHA],
      },
      // Debug runs never touch the account's eggs or vouchers.
      {
        condition: isFunDebugModeActive(globalScene.gameMode?.isFun),
        options: [MenuOptions.EGG_GACHA, MenuOptions.EGG_LIST],
      },
      { condition: bypassLogin, options: [MenuOptions.LOG_OUT] },
      { condition: !globalScene.currentBattle, options: [MenuOptions.SAVE_AND_QUIT] },
      // Showdown 1v1 (D4): a versus match is ephemeral (never saved) - hide Save and Quit and offer
      // Forfeit instead. Forfeit shows ONLY inside a live showdown battle.
      { condition: globalScene.gameMode.isShowdown, options: [MenuOptions.SAVE_AND_QUIT] },
      { condition: globalScene.gameMode.isCoop, options: [MenuOptions.SAVE_AND_QUIT] },
      {
        condition: !(globalScene.gameMode.isShowdown && globalScene.currentBattle != null),
        options: [MenuOptions.FORFEIT],
      },
      {
        condition: !(globalScene.gameMode.isFun && getFunModeConfig().moodyMode && getMoodyModeState() != null),
        options: [MenuOptions.MOODY_LEDGER, MenuOptions.MOODY_ENEMY],
      },
      { condition: getMoodyEnemyBoonLoadout() == null, options: [MenuOptions.MOODY_ENEMY] },
      { condition: !isErEndlessContinuationActive(), options: [MenuOptions.ENDLESS_RIFT_LEDGER] },
      { condition: !isDevToolsEnabled() || !globalScene.currentBattle, options: [MenuOptions.FUSION_DEV] },
    ];

    this.menuOptions = getEnumValues(MenuOptions).filter(m => {
      return !this.excludedMenus().some(exclusion => exclusion.condition && exclusion.options.includes(m));
    });

    this.menuLabels = this.menuOptions.map(o =>
      o === MenuOptions.FORFEIT
        ? i18next.t("menuUiHandler:forfeit", { defaultValue: "Forfeit" })
        : o === MenuOptions.MOODY_LEDGER
          ? "Boons & Curses"
          : o === MenuOptions.MOODY_ENEMY
            ? "Enemy Boons"
            : o === MenuOptions.ENDLESS_RIFT_LEDGER
              ? "Rift Ledger"
              : o === MenuOptions.FUSION_DEV
                ? "Fusion Dev"
                : i18next.t(`menuUiHandler:${toCamelCase(MenuOptions[o])}`),
    );
    this.optionSelectText = addTextObject(0, 0, this.menuLabels.join("\n"), TextStyle.WINDOW, {
      maxLines: MenuUiHandler.VISIBLE_MENU_ROWS,
    });
    this.optionSelectText.setLineSpacing(12);

    this.scale = getTextStyleOptions(TextStyle.WINDOW).scale;
    this.menuBg = addWindow(
      globalScene.scaledCanvas.width - (this.optionSelectText.displayWidth + 25),
      0,
      this.optionSelectText.displayWidth + 19 + 24 * this.scale,
      globalScene.scaledCanvas.height - 2,
    );
    this.menuBg.setOrigin(0, 0);

    this.optionSelectText.setPositionRelative(this.menuBg, 10 + 24 * this.scale, 6);
    this.optionSelectText.setText(this.menuLabels.slice(0, MenuUiHandler.VISIBLE_MENU_ROWS).join("\n"));

    this.menuContainer.add(this.menuBg);

    this.menuContainer.add(this.optionSelectText);

    this.menuScrollUpArrow?.destroy();
    this.menuScrollDownArrow?.destroy();
    this.menuScrollUpArrow = globalScene.add
      .image(this.menuBg.x + this.menuBg.width - 7, 8, "cursor")
      .setScale(0.42)
      .setAngle(-90)
      .setAlpha(0.8)
      .setVisible(false);
    this.menuScrollDownArrow = globalScene.add
      .image(this.menuBg.x + this.menuBg.width - 7, this.menuBg.height - 9, "cursor")
      .setScale(0.42)
      .setAngle(90)
      .setAlpha(0.8)
      .setVisible(false);
    this.menuContainer.add([this.menuScrollUpArrow, this.menuScrollDownArrow]);

    ui.add(this.menuContainer);

    this.menuMessageBoxContainer = globalScene.add.container(0, 130);
    this.menuMessageBoxContainer.setName("menu-message-box");
    this.menuMessageBoxContainer.setVisible(false);

    // Window for general messages
    this.menuMessageBox = addWindow(0, 0, this.defaultMessageBoxWidth, 48);
    this.menuMessageBox.setOrigin(0, 0);
    this.menuMessageBoxContainer.add(this.menuMessageBox);

    // Full-width window used for testing dialog messages in debug mode
    this.dialogueMessageBox = addWindow(
      -this.textPadding,
      0,
      globalScene.scaledCanvas.width + this.textPadding * 2,
      49,
      false,
      false,
      0,
      0,
      WindowVariant.THIN,
    );
    this.dialogueMessageBox.setOrigin(0, 0);
    this.menuMessageBoxContainer.add(this.dialogueMessageBox);

    const menuMessageText = addTextObject(this.textPadding, this.textPadding, "", TextStyle.WINDOW, { maxLines: 2 });
    menuMessageText.setName("menu-message");
    menuMessageText.setOrigin(0, 0);
    this.menuMessageBoxContainer.add(menuMessageText);

    this.initTutorialOverlay(this.menuContainer);
    this.initPromptSprite(this.menuMessageBoxContainer);

    this.message = menuMessageText;

    // By default we use the general purpose message window
    this.setDialogTestMode(false);

    this.menuContainer.add(this.menuMessageBoxContainer);

    const manageDataOptions: any[] = []; // TODO: proper type

    const confirmSlot = (message: string, slotFilter: (i: number) => boolean, callback: (i: number) => void) => {
      ui.revertMode();
      ui.showText(message, null, () => {
        const config: OptionSelectConfig = {
          options: new Array(5)
            .fill(null)
            .map((_, i) => i)
            .filter(slotFilter)
            .map(i => {
              return {
                label: i18next.t("menuUiHandler:slot", { slotNumber: i + 1 }),
                handler: () => {
                  callback(i);
                  ui.revertMode();
                  ui.showText("", 0);
                  return true;
                },
              };
            })
            .concat([
              {
                label: i18next.t("menuUiHandler:cancel"),
                handler: () => {
                  ui.revertMode();
                  ui.showText("", 0);
                  return true;
                },
              },
            ]),
          xOffset: 98,
        };
        ui.setOverlayMode(UiMode.MENU_OPTION_SELECT, config);
      });
    };

    // ER: import is the core save-migration path (guest save → cloud account) and
    // must be available to ALL players — including the login-required prod build
    // (where none of isBeta/isDev/isApp/bypassLogin are set). Vanilla hides import
    // outside beta/dev/app; ER intentionally always surfaces it. (#227)
    manageDataOptions.push({
      label: i18next.t("menuUiHandler:importSession"),
      handler: () => {
        confirmSlot(
          i18next.t("menuUiHandler:importSlotSelect"),
          () => true,
          slotId => globalScene.gameData.importData(GameDataType.SESSION, slotId),
        );
        return true;
      },
      keepOpen: true,
    });
    manageDataOptions.push({
      label: i18next.t("menuUiHandler:exportSession"),
      handler: () => {
        const dataSlots: number[] = [];
        Promise.all(
          new Array(5).fill(null).map((_, i) => {
            const slotId = i;
            return globalScene.gameData.getSession(slotId).then(data => {
              if (data) {
                dataSlots.push(slotId);
              }
            });
          }),
        ).then(() => {
          confirmSlot(
            i18next.t("menuUiHandler:exportSlotSelect"),
            i => dataSlots.indexOf(i) > -1,
            slotId => globalScene.gameData.tryExportData(GameDataType.SESSION, slotId),
          );
        });
        return true;
      },
      keepOpen: true,
    });
    manageDataOptions.push({
      label: i18next.t("menuUiHandler:importRunHistory"),
      handler: () => {
        ui.revertMode();
        globalScene.gameData.importData(GameDataType.RUN_HISTORY);
        return true;
      },
      keepOpen: true,
    });
    manageDataOptions.push({
      label: i18next.t("menuUiHandler:exportRunHistory"),
      handler: () => {
        globalScene.gameData.tryExportData(GameDataType.RUN_HISTORY);
        return true;
      },
      keepOpen: true,
    });
    // ER: always surface full system-data import (see importSession note above). (#227)
    manageDataOptions.push({
      label: i18next.t("menuUiHandler:importData"),
      handler: () => {
        ui.revertMode();
        globalScene.gameData.importData(GameDataType.SYSTEM);
        return true;
      },
      keepOpen: true,
    });
    if (globalScene.gameData.hasSystemBackup()) {
      manageDataOptions.push(
        {
          label: "Restore Backup",
          handler: () => {
            ui.revertMode();
            globalScene.gameData.restoreSystemBackup();
            return true;
          },
          keepOpen: true,
        },
        {
          label: "Discard Backup",
          handler: () => {
            ui.revertMode();
            globalScene.gameData.discardSystemBackup();
            return true;
          },
          keepOpen: true,
        },
      );
    }
    manageDataOptions.push(
      {
        label: i18next.t("menuUiHandler:exportData"),
        handler: () => {
          globalScene.gameData.tryExportData(GameDataType.SYSTEM);
          return true;
        },
        keepOpen: true,
      },
      {
        // Note: i18n key is under `menu`, not `menuUiHandler` to avoid duplication
        label: i18next.t("menu:changePassword"),
        handler: () => {
          ui.setOverlayMode(UiMode.CHANGE_PASSWORD_FORM, {
            buttonActions: [() => ui.revertMode(), () => ui.revertMode()],
          });
          return true;
        },
        keepOpen: true,
      },
    );
    if (isBeta || isDev) {
      manageDataOptions.push({
        label: "Test Dialogue",
        handler: () => {
          ui.playSelect();
          const prefilledText = "";
          const buttonAction: any = {};
          buttonAction["buttonActions"] = [
            (sanitizedName: string) => {
              ui.revertMode();
              ui.playSelect();
              const dialogueTestName = sanitizedName;
              const dialogueName = decodeURIComponent(escape(atob(dialogueTestName)));
              const handler = ui.getHandler() as AwaitableUiHandler;
              handler.tutorialActive = true;
              const interpolatorOptions: any = {};
              const splitArr = dialogueName.split(" "); // this splits our inputted text into words to cycle through later
              const translatedString = splitArr[0]; // this is our outputted i18 string
              const regex = /\{\{(\w*)\}\}/g; // this is a regex expression to find all the text between {{ }} in the i18 output
              const matches = i18next.t(translatedString).match(regex) ?? [];
              if (matches.length > 0) {
                for (let match = 0; match < matches.length; match++) {
                  // we add 1 here  because splitArr[0] is our first value for the translatedString, and after that is where the variables are
                  // the regex here in the replace (/\W/g) is to remove the {{ and }} and just give us all alphanumeric characters
                  if (typeof splitArr[match + 1] !== "undefined") {
                    interpolatorOptions[matches[match].replace(/\W/g, "")] = i18next.t(splitArr[match + 1]);
                  }
                }
              }
              // Switch to the dialog test window
              this.setDialogTestMode(true);
              ui.showText(
                String(i18next.t(translatedString, interpolatorOptions)),
                null,
                () =>
                  globalScene.ui.showText("", 0, () => {
                    handler.tutorialActive = false;
                    // Go back to the default message window
                    this.setDialogTestMode(false);
                  }),
                null,
                true,
              );
            },
            () => {
              ui.revertMode();
            },
          ];
          ui.setMode(UiMode.TEST_DIALOGUE, buttonAction, prefilledText);
          return true;
        },
        keepOpen: true,
      });
    }
    manageDataOptions.push({
      label: i18next.t("menuUiHandler:cancel"),
      handler: () => {
        globalScene.ui.revertMode();
        return true;
      },
      keepOpen: true,
    });

    //Thank you Vassiat
    this.manageDataConfig = {
      xOffset: 98,
      options: manageDataOptions,
      maxOptions: 7,
    };

    const communityOptions: OptionSelectItem[] = [
      {
        label: "Elite Redux Discord",
        handler: () => {
          window.open(erDiscordUrl, "_blank")?.focus();
          return true;
        },
        keepOpen: true,
      },
      {
        label: "Elite Redux Source",
        handler: () => {
          window.open(erSourceUrl, "_blank")?.focus();
          return true;
        },
        keepOpen: true,
      },
      {
        label: "Wiki",
        handler: () => {
          window.open(wikiUrl, "_blank")?.focus();
          return true;
        },
        keepOpen: true,
      },
      {
        label: "Discord",
        handler: () => {
          window.open(discordUrl, "_blank")?.focus();
          return true;
        },
        keepOpen: true,
      },
      {
        label: "GitHub",
        handler: () => {
          window.open(githubUrl, "_blank")?.focus();
          return true;
        },
        keepOpen: true,
      },
      {
        label: "Reddit",
        handler: () => {
          window.open(redditUrl, "_blank")?.focus();
          return true;
        },
        keepOpen: true,
      },
      {
        label: i18next.t("menuUiHandler:donate"),
        handler: () => {
          window.open(donateUrl, "_blank")?.focus();
          return true;
        },
        keepOpen: true,
      },
    ];
    if (bypassLogin || loggedInUser?.hasAdminRole) {
      communityOptions.push({
        label: "Admin",
        handler: () => {
          const skippedAdminModes: AdminMode[] = [AdminMode.ADMIN]; // this is here so that we can skip the menu populating enums that aren't meant for the menu, such as the AdminMode.ADMIN
          const options: OptionSelectItem[] = [];
          Object.values(AdminMode)
            .filter(v => !Number.isNaN(Number(v)) && !skippedAdminModes.includes(v as AdminMode))
            .forEach(mode => {
              // this gets all the enums in a way we can use
              options.push({
                label: getAdminModeName(mode as AdminMode),
                handler: () => {
                  ui.playSelect();
                  ui.setOverlayMode(
                    UiMode.ADMIN,
                    {
                      buttonActions: [
                        // we double revert here and below to go back 2 layers of menus
                        () => {
                          ui.revertMode();
                          ui.revertMode();
                        },
                        () => {
                          ui.revertMode();
                          ui.revertMode();
                        },
                      ],
                    },
                    mode,
                  ); // mode is our AdminMode enum
                  return true;
                },
              });
            });
          options.push({
            label: "Cancel",
            handler: () => {
              ui.revertMode();
              return true;
            },
          });
          globalScene.ui.setOverlayMode(UiMode.OPTION_SELECT, {
            options,
            delay: 0,
          });
          return true;
        },
        keepOpen: true,
      });
    }
    // ER: Report Bug lives in the Community submenu (not the top-level menu) so
    // the in-battle pause menu doesn't overflow once Save & Quit + Log Out are
    // also present under the login build.
    communityOptions.push({
      label: i18next.t("menuUiHandler:reportBug"),
      handler: () => {
        globalScene.ui.setOverlayMode(UiMode.BUG_REPORT_FORM, {
          buttonActions: [
            (description: string) => {
              globalScene.ui.revertMode().then(() => {
                submitBugReport(description).then(result => {
                  const key = result.sent ? "menuUiHandler:reportBugSent" : "menuUiHandler:reportBugSaved";
                  globalScene.ui.showText(i18next.t(key), null, () => globalScene.ui.showText("", 0), 1500);
                });
              });
            },
            () => globalScene.ui.revertMode(),
          ],
        });
        return true;
      },
      keepOpen: true,
    });
    communityOptions.push({
      label: "Download Logs",
      handler: () => {
        const report = buildDiagnosticLogReport("");
        void saveLogReportToDisk(report).then(result => {
          const msg =
            result === "picked" || result === "downloaded"
              ? "Diagnostic logs saved."
              : result === "cancelled"
                ? ""
                : "Could not save diagnostic logs.";
          if (msg) {
            globalScene.ui.showText(msg, null, () => globalScene.ui.showText("", 0), 1500);
          }
        });
        return true;
      },
      keepOpen: true,
    });
    communityOptions.push({
      label: i18next.t("menuUiHandler:cancel"),
      handler: () => {
        globalScene.ui.revertMode();
        return true;
      },
    });
    this.communityConfig = {
      xOffset: 98,
      maxOptions: 8,
      options: communityOptions,
    };
    this.setCursor(0);
  }

  show(args: any[]): boolean {
    this.render();
    super.show(args);

    this.menuOptions = getEnumValues(MenuOptions).filter(m => {
      return !this.excludedMenus().some(exclusion => exclusion.condition && exclusion.options.includes(m));
    });

    this.menuContainer.setVisible(true);
    this.menuScrollTop = 0;
    this.setCursor(0);

    this.getUi().moveTo(this.menuContainer, this.getUi().length - 1);

    this.getUi().hideTooltip();

    globalScene.playSound("ui/menu_open");

    // Make sure the tutorial overlay sits above everything, but below the message box
    this.menuContainer.bringToTop(this.tutorialOverlay);
    this.menuContainer.bringToTop(this.menuMessageBoxContainer);
    handleTutorial(Tutorial.MENU);

    this.bgmBar.toggleBgmBar(true);

    return true;
  }

  /**
   * Showdown 1v1 (D4): concede the duel. Confirms, then routes BOTH clients to the ephemeral result:
   * {@linkcode ShowdownResultPhase} (localWon=false, reason forfeit) emits `showdownResult{winner:
   * opponent, forfeit}` to the peer - whose wireShowdownResult routes its own silent result - and
   * returns both to the title. The in-flight turn is cleared so the duel ends immediately.
   */
  private forfeitShowdown(): void {
    const ui = this.getUi();
    ui.showText(
      i18next.t("menuUiHandler:forfeitShowdownConfirm", {
        defaultValue: "Forfeit the Showdown? You will lose the match.",
      }),
      null,
      () => {
        ui.setOverlayMode(
          UiMode.CONFIRM,
          () => {
            globalScene.phaseManager.clearPhaseQueue();
            globalScene.phaseManager.unshiftNew("ShowdownResultPhase", false, "forfeit", false, false);
            // End the current battle phase so the manager runs the queued result phase; CommandPhase.end
            // resets the UI to MESSAGE, dropping the menu + confirm overlays before the result renders.
            globalScene.phaseManager.getCurrentPhase()?.end();
          },
          () => {
            ui.revertMode();
            this.showText("", 0);
          },
          false,
          -98,
        );
      },
    );
  }

  processInput(button: Button): boolean {
    const ui = this.getUi();

    let success = false;
    let error = false;

    // A prompt (the Save and Quit warnings) takes ACTION/CANCEL before the menu does.
    if ((button === Button.ACTION || button === Button.CANCEL) && (this.pendingPrompt || this.awaitingActionInput)) {
      const advance = this.awaitingActionInput ? this.onActionInput : null;
      if (!advance) {
        return false; // still typing
      }
      this.clearPrompt();
      ui.playSelect();
      advance();
      return true;
    }

    if (button === Button.ACTION) {
      // Showdown 1v1 (D4): Forfeit is resolved from the actual selected option.
      if (this.menuOptions[this.cursor] === MenuOptions.FORFEIT) {
        this.forfeitShowdown();
        ui.playSelect();
        return true;
      }
      if (this.menuOptions[this.cursor] === MenuOptions.MOODY_LEDGER) {
        ui.setOverlayMode(UiMode.MOODY_LEDGER);
        ui.playSelect();
        return true;
      }
      if (this.menuOptions[this.cursor] === MenuOptions.MOODY_ENEMY) {
        const loadout = getMoodyEnemyBoonLoadout();
        if (loadout != null) {
          const fogOfWar = getMoodyModeState()?.curses.some(curse => curse.curseId === "fog-of-war") === true;
          ui.setOverlayMode(UiMode.MOODY_ENEMY_PANEL, {
            boons: loadout.boons,
            rosterSize: Math.max(1, globalScene.getEnemyParty().length),
            hiddenReserves: true,
            fogOfWar,
            ...(getMoodyLivePresentationSnapshot()?.observedEnemyBoonInstanceIds == null
              ? {}
              : { observedInstanceIds: new Set(getMoodyLivePresentationSnapshot()!.observedEnemyBoonInstanceIds) }),
          });
          ui.playSelect();
          return true;
        }
      }
      if (this.menuOptions[this.cursor] === MenuOptions.FUSION_DEV) {
        ui.playSelect();
        void import("#app/dev-tools/fusion-dev").then(m => m.openFusionDevMenu());
        return true;
      }
      if (this.menuOptions[this.cursor] === MenuOptions.ENDLESS_RIFT_LEDGER) {
        ui.setOverlayMode(UiMode.ENDLESS_RIFT_LEDGER);
        ui.playSelect();
        return true;
      }
      // The visible list already has every hidden option removed, so read the selection from it.
      // Recomputing it from only the first active hide rule picked the wrong entry whenever more
      // than one rule was active (e.g. Log Out is always hidden in guest builds).
      const adjustedCursor = this.menuOptions[this.cursor];
      this.showText("", 0);
      switch (adjustedCursor) {
        case MenuOptions.GAME_SETTINGS:
          ui.setOverlayMode(UiMode.SETTINGS);
          success = true;
          break;
        case MenuOptions.ACHIEVEMENTS:
          ui.setOverlayMode(UiMode.ACHIEVEMENTS);
          success = true;
          break;
        case MenuOptions.STATS:
          ui.setOverlayMode(UiMode.GAME_STATS);
          success = true;
          break;
        case MenuOptions.EGG_LIST:
          if (globalScene.gameData.eggs.length > 0) {
            ui.revertMode();
            ui.setOverlayMode(UiMode.EGG_LIST);
            success = true;
          } else {
            ui.showText(i18next.t("menuUiHandler:noEggs"), null, () => ui.showText(""), fixedInt(1500));
            error = true;
          }
          break;
        case MenuOptions.EGG_GACHA:
          ui.revertMode();
          ui.setOverlayMode(UiMode.EGG_GACHA);
          success = true;
          break;
        case MenuOptions.POKEDEX:
          ui.revertMode();
          ui.setOverlayMode(UiMode.POKEDEX);
          success = true;
          break;
        case MenuOptions.MANAGE_DATA:
          if (
            !bypassLogin
            && !this.manageDataConfig.options.some(
              o =>
                o.label === i18next.t("menuUiHandler:linkDiscord")
                || o.label === i18next.t("menuUiHandler:unlinkDiscord"),
            )
          ) {
            // Elite Redux: only offer account-linking for OAuth providers that are
            // actually configured. The ER deploy is username/password-only (no
            // client ids), so without this guard "Link Discord/Google" would show
            // and open broken `client_id=undefined` URLs.
            const linkOptions: OptionSelectItem[] = [];
            if (isOauthConfigured(import.meta.env.VITE_DISCORD_CLIENT_ID)) {
              linkOptions.push({
                label:
                  loggedInUser?.discordId === ""
                    ? i18next.t("menuUiHandler:linkDiscord")
                    : i18next.t("menuUiHandler:unlinkDiscord"),
                handler: () => {
                  if (loggedInUser?.discordId === "") {
                    const token = getCookie(sessionIdKey);
                    const redirectUri = encodeURIComponent(`${import.meta.env.VITE_SERVER_URL}/auth/discord/callback`);
                    const discordId = import.meta.env.VITE_DISCORD_CLIENT_ID;
                    const discordUrl = `https://discord.com/api/oauth2/authorize?client_id=${discordId}&redirect_uri=${redirectUri}&response_type=code&scope=identify&state=${token}&prompt=none`;
                    window.open(discordUrl, "_self");
                    return true;
                  }
                  pokerogueApi.unlinkDiscord().then(_isSuccess => {
                    updateUserInfo().then(() => globalScene.reset(true, true));
                  });
                  return true;
                },
              });
            }
            if (isOauthConfigured(import.meta.env.VITE_GOOGLE_CLIENT_ID)) {
              linkOptions.push({
                label:
                  loggedInUser?.googleId === ""
                    ? i18next.t("menuUiHandler:linkGoogle")
                    : i18next.t("menuUiHandler:unlinkGoogle"),
                handler: () => {
                  if (loggedInUser?.googleId === "") {
                    const token = getCookie(sessionIdKey);
                    const redirectUri = encodeURIComponent(`${import.meta.env.VITE_SERVER_URL}/auth/google/callback`);
                    const googleId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
                    const googleUrl = `https://accounts.google.com/o/oauth2/auth?client_id=${googleId}&response_type=code&redirect_uri=${redirectUri}&scope=openid&state=${token}`;
                    window.open(googleUrl, "_self");
                    return true;
                  }
                  pokerogueApi.unlinkGoogle().then(_isSuccess => {
                    updateUserInfo().then(() => globalScene.reset(true, true));
                  });
                  return true;
                },
              });
            }
            if (linkOptions.length > 0) {
              this.manageDataConfig.options.splice(this.manageDataConfig.options.length - 1, 0, ...linkOptions);
            }
          }
          ui.setOverlayMode(UiMode.MENU_OPTION_SELECT, this.manageDataConfig);
          success = true;
          break;
        case MenuOptions.COMMUNITY:
          ui.setOverlayMode(UiMode.MENU_OPTION_SELECT, this.communityConfig);
          success = true;
          break;
        case MenuOptions.SAVE_AND_QUIT: {
          success = true;
          // Defense in depth for a stale menu rendered just before mode changed to co-op.
          if (globalScene.gameMode.isCoop) {
            ui.showText("Save & Quit is unavailable during a live co-op session.", null, undefined, 3000);
            break;
          }
          // ER (#389): the save runs BEFORE switching to the loading screen so
          // a failed cloud push can be surfaced - the full save (system +
          // session) is force-pushed (forceSync bypasses the sync throttle and
          // backoff), and if the push fails the player is told the save is
          // local-only right now instead of silently quitting.
          const doSaveQuit = () => {
            const finishQuit = () => {
              ui.setMode(UiMode.LOADING, {
                buttonActions: [],
                fadeOut: () => globalScene.reset(true),
              });
            };
            // The CONFIRM box has already cleared itself; leave it so the menu gets the text and the input.
            const leaveConfirm = async () => {
              if (ui.getMode() === UiMode.CONFIRM) {
                await ui.revertMode();
              }
            };
            globalScene.gameData.saveAll(true, true, true, true, true).then(
              async () => {
                if (!this.active) {
                  finishQuit();
                  return;
                }
                if (globalScene.gameData.lastCloudSyncFailed) {
                  await leaveConfirm();
                  ui.showText(i18next.t("menuUiHandler:cloudSyncFailedWarning"), null, () => finishQuit(), null, true);
                } else {
                  finishQuit();
                }
              },
              async err => {
                console.error("Save and Quit could not save:", err);
                await leaveConfirm();
                ui.showText(i18next.t("menuUiHandler:saveFailed"), null, () => this.showText("", 0), null, true);
              },
            );
          };
          if (globalScene.currentBattle.turn > 1) {
            ui.showText(i18next.t("menuUiHandler:losingProgressionWarning"), null, () => {
              if (!this.active) {
                this.showText("", 0);
                return;
              }
              ui.setOverlayMode(
                UiMode.CONFIRM,
                doSaveQuit,
                () => {
                  ui.revertMode();
                  this.showText("", 0);
                },
                false,
                -98,
              );
            });
          } else {
            doSaveQuit();
          }
          break;
        }
        case MenuOptions.LOG_OUT: {
          success = true;
          const doLogout = () => {
            clearCoopRuntime();
            ui.setMode(UiMode.LOADING, {
              buttonActions: [],
              fadeOut: () =>
                pokerogueApi.account.logout().then(() => {
                  updateUserInfo().then(() => globalScene.reset(true, true));
                }),
            });
          };
          if (globalScene.currentBattle) {
            ui.showText(i18next.t("menuUiHandler:losingProgressionWarning"), null, () => {
              if (!this.active) {
                this.showText("", 0);
                return;
              }
              ui.setOverlayMode(
                UiMode.CONFIRM,
                doLogout,
                () => {
                  ui.revertMode();
                  this.showText("", 0);
                },
                false,
                -98,
              );
            });
          } else {
            doLogout();
          }
          break;
        }
      }
    } else if (button === Button.CANCEL) {
      success = true;
      ui.revertMode().then(result => {
        if (!result) {
          ui.setMode(UiMode.MESSAGE);
        }
      });
    } else {
      switch (button) {
        case Button.UP:
          if (this.cursor) {
            success = this.setCursor(this.cursor - 1);
          } else {
            success = this.setCursor(this.menuOptions.length - 1);
          }
          break;
        case Button.DOWN:
          if (this.cursor + 1 < this.menuOptions.length) {
            success = this.setCursor(this.cursor + 1);
          } else {
            success = this.setCursor(0);
          }
          break;
      }
    }

    if (success) {
      ui.playSelect();
    } else if (error) {
      ui.playError();
    }

    return success || error;
  }

  /**
   * Switch the message window style and size when we are replaying dialog for debug purposes
   * In "dialog test mode", the window takes the whole width of the screen and the text
   * is set up to wrap around the same way as the dialogue during the game
   * @param isDialogMode whether to use the dialog test
   */
  setDialogTestMode(isDialogMode: boolean) {
    this.menuMessageBox.setVisible(!isDialogMode);
    this.dialogueMessageBox.setVisible(isDialogMode);
    // If we're testing dialog, we use the same word wrapping as the battle message handler
    this.message.setWordWrapWidth(
      isDialogMode ? globalScene.ui.getMessageHandler().wordWrapWidth : this.defaultWordWrapWidth,
    );
    this.message.setX(isDialogMode ? this.textPadding + 1 : this.textPadding);
    this.message.setY(isDialogMode ? this.textPadding + 0.4 : this.textPadding);
  }

  showText(
    text: string,
    delay?: number,
    callback?: () => void,
    callbackDelay?: number,
    prompt?: boolean,
    promptDelay?: number,
  ): void {
    this.menuMessageBoxContainer.setVisible(!!text);
    if (!prompt) {
      this.clearPrompt(); // replaced text must not leave ACTION waiting on a prompt that is gone
    }

    super.showText(text, delay, callback, callbackDelay, prompt, promptDelay);
  }

  setCursor(cursor: number): boolean {
    const ret = super.setCursor(cursor);

    if (this.cursor < this.menuScrollTop) {
      this.menuScrollTop = this.cursor;
    } else if (this.cursor >= this.menuScrollTop + MenuUiHandler.VISIBLE_MENU_ROWS) {
      this.menuScrollTop = this.cursor - MenuUiHandler.VISIBLE_MENU_ROWS + 1;
    }
    this.menuScrollTop = Math.max(
      0,
      Math.min(this.menuScrollTop, Math.max(0, this.menuOptions.length - MenuUiHandler.VISIBLE_MENU_ROWS)),
    );
    this.optionSelectText?.setText(
      this.menuLabels.slice(this.menuScrollTop, this.menuScrollTop + MenuUiHandler.VISIBLE_MENU_ROWS).join("\n"),
    );
    this.menuScrollUpArrow?.setVisible(this.menuScrollTop > 0);
    this.menuScrollDownArrow?.setVisible(
      this.menuScrollTop + MenuUiHandler.VISIBLE_MENU_ROWS < this.menuOptions.length,
    );

    if (!this.cursorObj) {
      this.cursorObj = globalScene.add.image(0, 0, "cursor");
      this.cursorObj.setOrigin(0, 0);
      this.menuContainer.add(this.cursorObj);
    }

    this.cursorObj.setScale(this.scale * 6);
    this.cursorObj.setPositionRelative(this.menuBg, 7, 6 + (18 + (this.cursor - this.menuScrollTop) * 96) * this.scale);

    return ret;
  }

  private clearPrompt(): void {
    this.pendingPrompt = false;
    this.awaitingActionInput = false;
    this.onActionInput = null;
    this.prompt?.setVisible(false);
  }

  clear() {
    super.clear();
    // Text still typing would arm its prompt on the hidden menu.
    this.textTimer?.remove();
    this.textTimer = null;
    this.clearPrompt();
    this.menuContainer.setVisible(false);
    this.bgmBar.toggleBgmBar(false);
    this.eraseCursor();
  }

  eraseCursor() {
    if (this.cursorObj) {
      this.cursorObj.destroy();
    }
    this.cursorObj = null;
  }
}

interface ConditionalMenu {
  condition: boolean;
  options: MenuOptions[];
}
