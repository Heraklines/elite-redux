import { globalScene } from "#app/global-scene";
import { drawMagicCardChoices, getMagicCardLevel, pickMagicCard } from "#data/elite-redux/er-magic-run";
import { UiMode } from "#enums/ui-mode";
import { BattlePhase } from "#phases/battle-phase";

/**
 * Magic Run Mode: every 5 waves, presents 3 buff/debuff cards via the standard
 * option-select overlay. Picking an already-owned card fuses it to the next tier.
 */
export class SelectMagicCardPhase extends BattlePhase {
  public readonly phaseName = "SelectMagicCardPhase";

  constructor(private readonly waveIndex: number) {
    super();
  }

  start(): void {
    super.start();
    const seedNum = Array.from(globalScene.seed ?? "magic").reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const choices = drawMagicCardChoices(this.waveIndex, seedNum);
    if (choices.length === 0) {
      this.end();
      return;
    }

    const ui = globalScene.ui;
    const options = choices.map(card => {
      const curLv = getMagicCardLevel(card.id);
      const label = curLv > 0 ? `${card.name} (FUSE Lv.${curLv + 1})` : `${card.name} (Lv.1)`;
      return {
        label,
        onHover: () => {
          ui.showText(`+ ${card.buffSummary}  |  - ${card.debuffSummary}`, null, undefined, undefined, true);
        },
        handler: () => {
          const { level, fused } = pickMagicCard(card.id);
          ui.revertMode();
          const verb = fused ? `fused to Lv.${level}` : `activated (Lv.${level})`;
          ui.showText(`Magic Card ${card.name} ${verb}!`, null, () => this.end(), 1200, true);
          return true;
        },
      };
    });

    ui.showText(
      `Magic Run - Wave ${this.waveIndex}: Choose 1 of 3 cards!`,
      null,
      () => {
        void ui.setOverlayMode(UiMode.MENU_OPTION_SELECT, {
          supportHover: true,
          options,
          noCancel: true,
        });
      },
      undefined,
      true,
    );
  }
}
