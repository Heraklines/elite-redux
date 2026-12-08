import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import { Page, SummaryUiMode } from "#ui/handlers/summary-ui-handler";

/** Fusion Builder result: opens the Summary screen on the fused mon (Status page first). Solo runs only. */
export class FusionSummaryPhase extends Phase {
  public readonly phaseName = "FusionSummaryPhase";

  constructor(private readonly pokemon: PlayerPokemon) {
    super();
  }

  override start(): void {
    super.start();
    if (!globalScene.getPlayerParty().includes(this.pokemon)) {
      this.end();
      return;
    }
    globalScene.ui.setMode(UiMode.SUMMARY, this.pokemon, SummaryUiMode.DEFAULT, Page.PROFILE, () => {
      // The summary calls back before its own setMode(MESSAGE); end a tick later so the next screen wins.
      void Promise.resolve().then(() => this.end());
    });
  }
}
