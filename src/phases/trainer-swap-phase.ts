import { globalScene } from "#app/global-scene";
import type { EnemyPokemon, PlayerPokemon } from "#field/pokemon";
import { UiMode } from "#enums/ui-mode";
import { PokemonHeldItemModifier } from "#modifiers/modifier";
import { BattlePhase } from "#phases/battle-phase";
import { PartyOption, PartyUiHandler, PartyUiMode } from "#ui/handlers/party-ui-handler";

/**
 * Fun Mode — Trainer Swap (Psiell's mode):
 * After defeating any Trainer, opens the native Party + Summary screens for
 * the opposing trainer's team (so the player can inspect stats, moves, ability,
 * 3 innates, nature, IVs, and held items), then opens the player's own Party +
 * Summary screen to pick which party member to swap out.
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
    const realParty = globalScene.getPlayerParty();
    const validEnemies = this.enemyRoster.filter(p => p != null);
    if (validEnemies.length === 0 || realParty.length === 0) {
      this.end();
      return;
    }

    // Build full PlayerPokemon previews of the trainer's team (including held items)
    // so the native Party & Summary screens show stats, moves, innates, and items.
    const previewTeam: PlayerPokemon[] = [];
    const tempItemsByPreview = new Map<number, PokemonHeldItemModifier[]>();

    for (const enemy of validEnemies) {
      const preview = globalScene.addPlayerPokemon(
        enemy.species,
        enemy.level,
        enemy.abilityIndex,
        enemy.formIndex,
        enemy.gender,
        enemy.shiny,
        enemy.variant,
        enemy.ivs.slice(0),
        enemy.nature,
        enemy,
      );
      preview.hp = preview.getMaxHp();
      preview.resetStatus(true, false, false);
      preview.setVisible(false);
      void preview.loadAssets(false);
      previewTeam.push(preview);

      const clonedItems: PokemonHeldItemModifier[] = [];
      for (const item of enemy.getHeldItems()) {
        const clone = item.clone() as PokemonHeldItemModifier;
        clone.pokemonId = preview.id;
        globalScene.modifiers.push(clone);
        clonedItems.push(clone);
      }
      tempItemsByPreview.set(preview.id, clonedItems);
    }

    const cleanupUnusedPreviews = (keepPreviewId?: number) => {
      for (const mon of previewTeam) {
        if (mon.id === keepPreviewId) {
          continue;
        }
        const items = tempItemsByPreview.get(mon.id) ?? [];
        for (const item of items) {
          const idx = globalScene.modifiers.indexOf(item);
          if (idx !== -1) {
            globalScene.modifiers.splice(idx, 1);
          }
        }
        mon.destroy();
      }
    };

    const setActivePartyList = (list: PlayerPokemon[]) => {
      (globalScene as unknown as { party: PlayerPokemon[] }).party = list;
    };

    const ui = globalScene.ui;

    const openTrainerTeamScreen = () => {
      setActivePartyList(previewTeam);
      void ui
        .setMode(
          UiMode.PARTY,
          PartyUiMode.SELECT,
          -1,
          (enemySlotIdx: number, option: PartyOption) => {
            // Always restore the real party as soon as the trainer screen closes.
            setActivePartyList(realParty);
            if (
              option === PartyOption.CANCEL
              || enemySlotIdx < 0
              || enemySlotIdx >= previewTeam.length
            ) {
              // Trainer Swap is mandatory: re-open trainer team picker on cancel.
              openTrainerTeamScreen();
              return;
            }
            openPlayerPartyScreen(enemySlotIdx);
          },
          PartyUiHandler.FilterAll,
        )
        .then(() => {
          ui.showText(
            `Trainer Swap: Inspect (Summary) & select a Pokemon from ${this.trainerName}'s team!`,
            null,
            undefined,
            undefined,
            true,
          );
        });
    };

    const openPlayerPartyScreen = (enemySlotIdx: number) => {
      const chosenPreview = previewTeam[enemySlotIdx];
      setActivePartyList(realParty);
      void ui
        .setMode(
          UiMode.PARTY,
          PartyUiMode.SELECT,
          -1,
          (playerSlotIdx: number, option: PartyOption) => {
            if (
              option === PartyOption.CANCEL
              || playerSlotIdx < 0
              || playerSlotIdx >= realParty.length
            ) {
              // Let the player back out to pick a different trainer mon!
              openTrainerTeamScreen();
              return;
            }
            const oldMember = realParty[playerSlotIdx];
            const oldName = oldMember?.getNameToRender() ?? "your Pokemon";
            if (oldMember?.isOnField()) {
              oldMember.leaveField(true, true, true);
            }
            cleanupUnusedPreviews(chosenPreview.id);
            realParty[playerSlotIdx] = chosenPreview;
            globalScene.updateModifiers(true);

            void ui.setMode(UiMode.MESSAGE).then(() => {
              ui.showText(
                `Swapped ${oldName} for ${chosenPreview.getNameToRender()}!`,
                null,
                () => this.end(),
                1200,
                true,
              );
            });
          },
          PartyUiHandler.FilterAll,
        )
        .then(() => {
          ui.showText(
            `Pick a party Pokemon to swap out for ${chosenPreview.getNameToRender()} (Cancel to go back).`,
            null,
            undefined,
            undefined,
            true,
          );
        });
    };

    openTrainerTeamScreen();
  }
}
