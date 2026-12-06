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
      preview.resetStatus(true, true, false, false);
      preview.status = null;
      preview.hp = preview.getMaxHp();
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

    // `ui.setMode(UiMode.PARTY, ...)` early-returns when already in `UiMode.PARTY`
    // without calling `clear()` or `show()`, which left the trainer's preview slots
    // stuck on screen when moving from trainer-team pick -> player-party pick (or
    // re-opening on cancel). Re-enter PartyUiHandler directly when already in PARTY.
    const showPartyScreen = (
      partyList: PlayerPokemon[],
      onSelect: (slotIdx: number, option: PartyOption) => void,
      promptText: string,
    ) => {
      setActivePartyList(partyList);
      if (ui.getMode() === UiMode.PARTY) {
        const partyHandler = ui.getHandler() as PartyUiHandler;
        partyHandler.clear();
        partyHandler.show([PartyUiMode.SELECT, -1, onSelect, PartyUiHandler.FilterAll]);
        ui.showText(promptText, 0, null, null, false);
        return;
      }
      void ui
        .setMode(UiMode.PARTY, PartyUiMode.SELECT, -1, onSelect, PartyUiHandler.FilterAll)
        .then(() => {
          ui.showText(promptText, 0, null, null, false);
        });
    };

    const openTrainerTeamScreen = (mandatoryNotice = false) => {
      const promptText = mandatoryNotice
        ? `Trainer Swap is mandatory.\nPick a Pokemon from ${this.trainerName}.`
        : `Trainer Swap: Pick a Pokemon\nfrom ${this.trainerName}'s team.`;
      showPartyScreen(
        previewTeam,
        (enemySlotIdx: number, option: PartyOption) => {
          // Always restore the real party as soon as the trainer screen closes.
          setActivePartyList(realParty);
          if (
            option === PartyOption.CANCEL
            || enemySlotIdx < 0
            || enemySlotIdx >= previewTeam.length
          ) {
            // Trainer Swap is mandatory: re-open trainer team picker on cancel.
            openTrainerTeamScreen(true);
            return;
          }
          openPlayerPartyScreen(enemySlotIdx);
        },
        promptText,
      );
    };

    const openPlayerPartyScreen = (enemySlotIdx: number) => {
      const chosenPreview = previewTeam[enemySlotIdx];
      showPartyScreen(
        realParty,
        (playerSlotIdx: number, option: PartyOption) => {
          if (
            option === PartyOption.CANCEL
            || playerSlotIdx < 0
            || playerSlotIdx >= realParty.length
          ) {
            // Let the player back out to pick a different trainer mon.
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
        `Swap out who for ${chosenPreview.getNameToRender()}?\n(Cancel to go back)`,
      );
    };

    openTrainerTeamScreen();
  }
}
