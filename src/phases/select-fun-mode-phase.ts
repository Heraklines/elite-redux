import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { UiMode } from "#enums/ui-mode";

export class SelectFunModePhase extends Phase {
  public readonly phaseName = "SelectFunModePhase";

  start(): void {
    super.start();
    // Backing out of the Debug starter screen lands here, not on the title. Roll Debug's
    // in-memory account edits back now, or turning Debug off and starting a run would save them.
    globalScene.gameData.restoreFunDebugSystemIsolation();
    globalScene.playBgm("menu");
    globalScene.ui.setMode(UiMode.FUN_MODE_SELECT);
  }
}
