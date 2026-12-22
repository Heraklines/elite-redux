import { updateUserInfo } from "#app/account";
import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { handleTutorial, Tutorial } from "#app/tutorial";
import { bypassLogin } from "#constants/app-constants";
import { UiMode } from "#enums/ui-mode";
import { executeIf, sessionIdKey } from "#utils/common";
import { getCookie, removeCookie } from "#utils/cookies";
import i18next, { t } from "i18next";

/**
 * Resolves only once the save has loaded. A failure offers Retry or Reload, so the game
 * never carries on (and saves) without the player's data. When this device's own save is
 * the unreadable source, the player can also set it aside and start fresh.
 */
export async function loadSaveOrRetry(load: () => Promise<boolean>): Promise<void> {
  const { ui } = globalScene;
  for (;;) {
    try {
      if (await load()) {
        return;
      }
    } catch (error) {
      console.error("Could not load the save:", error);
    }
    await new Promise<void>(retry => {
      const offerOptions = () => {
        const startFresh = {
          label: "Start fresh (keeps a copy)",
          handler: () => {
            const { gameData } = globalScene;
            ui.setMode(UiMode.MESSAGE);
            ui.showText("Start a new save? The unreadable one will be kept as a copy in this browser.", null, () => {
              ui.setOverlayMode(
                UiMode.CONFIRM,
                () => {
                  if (gameData.setAsideLocalSave()) {
                    // A half-applied load may be in memory, so start over with a clean page.
                    window.location.reload();
                    return;
                  }
                  ui.setMode(UiMode.MESSAGE);
                  ui.showText("Browser storage is full, so no copy could be made. Nothing was changed.", null, () =>
                    offerOptions(),
                  );
                },
                () => {
                  ui.setMode(UiMode.MESSAGE);
                  offerOptions();
                },
              );
            });
            return true;
          },
        };
        ui.setOverlayMode(UiMode.OPTION_SELECT, {
          noCancel: true,
          options: [
            {
              label: "Retry",
              handler: () => {
                ui.setMode(UiMode.LOADING, { buttonActions: [] });
                retry();
                return true;
              },
            },
            {
              label: "Reload",
              handler: () => {
                window.location.reload();
                return true;
              },
            },
            ...(globalScene.gameData.localSaveUnreadable ? [startFresh] : []),
          ],
        });
      };
      ui.setMode(UiMode.MESSAGE);
      ui.showText(t("menu:failedToLoadSaveData"), null, offerOptions);
    });
  }
}

export class LoginPhase extends Phase {
  public readonly phaseName = "LoginPhase";

  /**
   * Whether to load the "login or register" text.
   * Only `true` the first time the phase runs, the text stays on screen after that.
   * @defaultValue `true`
   */
  private readonly showText: boolean;

  constructor(showText = true) {
    super();

    this.showText = showText;
  }

  public override async start(): Promise<void> {
    const { gameData, ui } = globalScene;

    super.start();

    const hasSession = !!getCookie(sessionIdKey);

    ui.setMode(UiMode.LOADING, { buttonActions: [] });

    const response = await executeIf(bypassLogin || hasSession, updateUserInfo);
    const success = response?.[0] ?? false;
    const statusCode = response ? response[1] : null;

    if (!success) {
      this.checkStatus(statusCode);
      return;
    }

    await loadSaveOrRetry(() => gameData.loadSystem());
    await this.end();
  }

  public override async end(): Promise<void> {
    globalScene.ui.setMode(UiMode.MESSAGE);

    if (!globalScene.gameData.gender) {
      globalScene.phaseManager.unshiftNew("SelectGenderPhase");
    }

    await handleTutorial(Tutorial.INTRO);
    super.end();
  }

  private checkStatus(statusCode: number | null): void {
    if (!statusCode || statusCode === 400) {
      this.showLoginRegister();
      return;
    }

    if (statusCode === 401) {
      removeCookie(sessionIdKey);
      globalScene.reset(true, true);
      return;
    }

    globalScene.phaseManager.unshiftNew("UnavailablePhase");
    super.end();
  }

  private showLoginRegister(): void {
    const { ui } = globalScene;

    const goToLoginButton = () => {
      this.goToLogin();
    };

    const goToRegistrationButton = () => {
      this.goToRegister();
    };

    if (this.showText) {
      ui.showText(i18next.t("menu:logInOrCreateAccount"));
    }

    globalScene.playSound("ui/menu_open");

    ui.setMode(UiMode.LOGIN_OR_REGISTER, { buttonActions: [goToLoginButton, goToRegistrationButton] });
  }

  private async checkUserInfo(): Promise<boolean> {
    globalScene.ui.playSelect();
    const success = await updateUserInfo();
    if (!success[0]) {
      removeCookie(sessionIdKey);
      globalScene.reset(true, true);
      return false;
    }
    return true;
  }

  public goToLogin(): void {
    const { gameData, ui, phaseManager } = globalScene;

    const backButton = () => {
      phaseManager.unshiftNew("LoginPhase", false);
      this.end();
    };

    const loginButton = async () => {
      const success = await this.checkUserInfo();
      if (!success) {
        return;
      }
      await loadSaveOrRetry(() => gameData.loadSystem());
      if (this.maybeOfferLocalSaveImport()) {
        return; // the import prompt owns end() from here
      }
      this.end();
    };
    globalScene.playSound("ui/menu_open");

    ui.setMode(UiMode.LOGIN_FORM, { buttonActions: [loginButton, backButton] });
  }

  public goToRegister(): void {
    const { gameData, phaseManager, ui } = globalScene;

    const backButton = () => {
      phaseManager.unshiftNew("LoginPhase", false);
      this.end();
    };

    const registerButton = async () => {
      const success = await this.checkUserInfo();
      if (!success) {
        return;
      }
      // A brand-new account has no cloud save; loadSystem() will 404 and set
      // cloudSaveMissing, enabling the local-save import offer (#229).
      await loadSaveOrRetry(() => gameData.loadSystem());
      if (this.maybeOfferLocalSaveImport()) {
        return; // the import prompt owns end() from here
      }
      this.end();
    };
    globalScene.playSound("ui/menu_open");

    ui.setMode(UiMode.REGISTRATION_FORM, { buttonActions: [registerButton, backButton] });
  }

  /**
   * If the just-authenticated account has no cloud save (`cloudSaveMissing`) AND
   * a local save exists on this device, offer a one-time CONFIRM prompt to import
   * it into the account (#229). Returns `true` if it took over the flow (it will
   * call {@linkcode end} itself), `false` if the caller should proceed normally.
   */
  private maybeOfferLocalSaveImport(): boolean {
    const { gameData, ui } = globalScene;
    if (bypassLogin || !gameData.cloudSaveMissing) {
      return false;
    }
    const localSave = gameData.findImportableLocalSaveBundle();
    if (!localSave) {
      return false;
    }
    ui.showText(
      "We found existing save data on this device. Import it into your account? (Choose No to start fresh.)",
      null,
      () => {
        ui.setMode(
          UiMode.CONFIRM,
          () => {
            ui.setMode(UiMode.LOADING, { buttonActions: [] });
            gameData
              .importLocalSaveBundle(localSave)
              .catch(err => console.error("Local save import failed:", err))
              .finally(() => {
                ui.setMode(UiMode.MESSAGE);
                this.end();
              });
          },
          () => {
            ui.setMode(UiMode.MESSAGE);
            this.end();
          },
        );
      },
    );
    return true;
  }
}
