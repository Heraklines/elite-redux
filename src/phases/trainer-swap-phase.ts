import { globalScene } from "#app/global-scene";
import type { EnemyPokemon, PlayerPokemon } from "#field/pokemon";
import { UiMode } from "#enums/ui-mode";
import { BattlePhase } from "#phases/battle-phase";

/**
 * Fun Mode — Trainer Swap (Psiell's mode):
 * After defeating any Trainer, the player must pick 1 Pokémon from the
 * opposing trainer's team and swap it in for 1 of their own party Pokémon.
 */
export class TrainerSwapPhase extends BattlePhase {
  public readonly phaseName = "TrainerSwapPhase";

  constructor(
    private readonly enemyRoster: EnemyPokemon[],
    private readonly trainerName: string,
  ) {
    super();
  }

  start(): void {
    super.start();
    const party = globalScene.getPlayerParty();
    const validEnemies = this.enemyRoster.filter(p => p != null);
    if (validEnemies.length === 0 || party.length === 0) {
      this.end();
      return;
    }

    const ui = globalScene.ui;

    const openPartyPicker = (chosenEnemy: EnemyPokemon) => {
      const partyOptions = party.map((member, slotIdx) => ({
        label: `${member.getNameToRender()} Lv.${member.level}`,
        onHover: () => {
          ui.showText(
            `Swap out ${member.getNameToRender()} (Lv.${member.level}) for ${chosenEnemy.getNameToRender()} (Lv.${chosenEnemy.level})?`,
            null,
            undefined,
            undefined,
            true,
          );
        },
        handler: () => {
          ui.revertMode();
          this.performSwap(slotIdx, chosenEnemy);
          return true;
        },
      }));

      ui.showText(
        `Pick a party Pokemon to swap out for ${chosenEnemy.getNameToRender()}:`,
        null,
        () => {
          void ui.setOverlayMode(UiMode.MENU_OPTION_SELECT, {
            supportHover: true,
            options: partyOptions,
          });
        },
        undefined,
        true,
      );
    };

    const enemyOptions = validEnemies.map(enemy => ({
      label: `${enemy.getNameToRender()} Lv.${enemy.level}`,
      onHover: () => {
        const abName = enemy.getAbility()?.name ?? "Unknown";
        ui.showText(
          `Take ${enemy.getNameToRender()} (Lv.${enemy.level}, Ability: ${abName}) from ${this.trainerName}.`,
          null,
          undefined,
          undefined,
          true,
        );
      },
      handler: () => {
        ui.revertMode();
        openPartyPicker(enemy);
        return true;
      },
    }));

    ui.showText(
      `Trainer Swap! Pick a Pokemon from ${this.trainerName}'s team:`,
      null,
      () => {
        void ui.setOverlayMode(UiMode.MENU_OPTION_SELECT, {
          supportHover: true,
          options: enemyOptions,
        });
      },
      undefined,
      true,
    );
  }

  private performSwap(slotIdx: number, chosenEnemy: EnemyPokemon): void {
    const party = globalScene.getPlayerParty();
    const oldMember = party[slotIdx];
    const oldName = oldMember?.getNameToRender() ?? "your Pokemon";

    const replacement: PlayerPokemon = globalScene.addPlayerPokemon(
      chosenEnemy.species,
      chosenEnemy.level,
      chosenEnemy.abilityIndex,
      chosenEnemy.formIndex,
      chosenEnemy.gender,
      chosenEnemy.shiny,
      chosenEnemy.variant,
      chosenEnemy.ivs.slice(0),
      chosenEnemy.nature,
      chosenEnemy,
    );
    replacement.hp = replacement.getMaxHp();
    replacement.resetStatus(true, false, false);
    replacement.setVisible(false);

    // Replace the chosen party slot cleanly.
    if (oldMember?.isOnField()) {
      oldMember.leaveField(true, true, true);
    }
    party[slotIdx] = replacement;
    void replacement.loadAssets(false);

    globalScene.ui.showText(
      `Swapped ${oldName} for ${replacement.getNameToRender()}!`,
      null,
      () => this.end(),
      1200,
      true,
    );
  }
}
