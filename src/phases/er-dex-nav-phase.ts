/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { isCoopAbilityPresentationAuthorityActive } from "#data/elite-redux/coop/coop-ability-operation";
import { COOP_ABILITY_OP } from "#data/elite-redux/coop/coop-ability-picker-relay";
import type { CoopAbilityPresentationPayload } from "#data/elite-redux/coop/coop-operation-envelope";
import { failCoopSharedSession, notifyCoopV2InteractionSurfaceReady } from "#data/elite-redux/coop/coop-runtime";
import { UiMode } from "#enums/ui-mode";
import { ErAbilityPickerPhase } from "#phases/er-ability-picker-phase";
import type { OptionSelectItem } from "#ui/abstract-option-select-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/**
 * ER Dex Nav (#392): register two current-biome species in the item user's account dex.
 *
 * In co-op this is a fully ordered nested interaction. The authority freezes the candidate species,
 * the alternating owner alone drives the picker and performs the per-account writes, and the watcher
 * consumes the exact result before either reward continuation may advance. The account dex itself is
 * intentionally not mirrored to the other player or included in the shared run checksum.
 */
export class ErDexNavPhase extends ErAbilityPickerPhase {
  public readonly phaseName = "ErDexNavPhase";
  protected readonly coopLogTag = "dexNav";
  protected readonly coopFailureLabel = "Dex Nav";
  protected readonly coopMismatchLabel = "Dex Nav result";
  public static readonly PICK_COUNT = 2;

  private picksLeft = ErDexNavPhase.PICK_COUNT;
  private candidateSpeciesIds: number[] | null = null;
  private readonly pickedSpeciesIds: number[] = [];
  private started = false;
  private surfaceOpened = false;

  constructor(partyIndex = 0, coopSeq = -1, coopIsWatcher = false) {
    // partyIndex is only constructor parity with the other nested picker projections; Dex Nav has no target.
    super(partyIndex, coopSeq, coopIsWatcher);
  }

  /**
   * Read-only ordered UI generation for the public two-browser oracle. Dex Nav intentionally reuses
   * one phase object for two distinct species picks; without this counter the second real picker is
   * byte-similar enough to be mistaken for the already-consumed first appearance.
   */
  public coopV2SurfaceGeneration(): number {
    return ErDexNavPhase.PICK_COUNT - this.picksLeft + 1;
  }

  start(): void {
    super.start();
    this.started = true;
    if (this.isCoopPresentingHost()) {
      const candidates = this.localCandidateSpeciesIds();
      const content = { workflow: "dex-nav" as const, candidateSpeciesIds: candidates };
      if (!this.commitCoopPresentation(content, candidates.length >= ErDexNavPhase.PICK_COUNT)) {
        return;
      }
      this.candidateSpeciesIds = candidates;
    }

    if (this.coopIsWatcher) {
      this.openWatcherSurface();
      void this.coopApplyRelayedOutcome(
        data => this.applyRelayedPicks(data),
        (data, timedOut) => `data=[${data.join(",")}] timedOut=${timedOut}`,
      );
      return;
    }

    if (
      this.coopSeq >= 0
      && isCoopAbilityPresentationAuthorityActive(this.coopOperationBinding)
      && this.candidateSpeciesIds == null
    ) {
      // A guest-owned picker must not derive candidates or open input before the authority presentation
      // arrives. The projector calls installCoopV2AbilityPresentation on this exact phase generation.
      return;
    }
    this.promptPick();
  }

  /** Adopt the authority's literal biome pool without consulting replica arena/RNG state. */
  public installCoopV2AbilityPresentation(operationId: string, presentation: CoopAbilityPresentationPayload): boolean {
    const candidates = presentation.candidateSpeciesIds;
    if (
      operationId.length === 0
      || presentation.workflow !== "dex-nav"
      || presentation.pinned !== this.coopSeq
      || presentation.partyIndex !== this.partyIndex
      || presentation.rolledAbilityIds !== undefined
      || !Array.isArray(candidates)
      || candidates.length < ErDexNavPhase.PICK_COUNT
      || !candidates.every(id => Number.isSafeInteger(id) && id > 0)
      || new Set(candidates).size !== candidates.length
      || (this.coopV2ControlOperationId != null && this.coopV2ControlOperationId !== operationId)
    ) {
      return false;
    }
    this.candidateSpeciesIds = [...candidates];
    this.coopV2ControlOperationId = operationId;
    if (this.started) {
      if (this.coopIsWatcher) {
        this.openWatcherSurface();
      } else {
        this.promptPick();
      }
    }
    return true;
  }

  private localCandidateSpeciesIds(): number[] {
    return [...new Set(globalScene.arena.getErDexNavSpeciesPool())].filter(id => Number.isSafeInteger(id) && id > 0);
  }

  private openWatcherSurface(): void {
    if (this.surfaceOpened) {
      notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime);
      return;
    }
    this.surfaceOpened = true;
    this.installCoopWatcherSurface();
  }

  private promptPick(): void {
    if (this.surfaceOpened || this.coopIsWatcher) {
      return;
    }
    const pool = (this.candidateSpeciesIds ?? this.localCandidateSpeciesIds()).filter(
      id => !this.pickedSpeciesIds.includes(id),
    );
    if (this.picksLeft <= 0) {
      this.commitAndEnd();
      return;
    }
    if (pool.length < this.picksLeft) {
      if (this.coopSeq >= 0) {
        failCoopSharedSession(`Dex Nav ${this.coopSeq} has no complete authority-owned candidate set`);
      } else {
        this.cancelAndEnd();
      }
      return;
    }
    const options: OptionSelectItem[] = pool
      .map(id => getPokemonSpecies(id))
      .sort((a, b) => a.getName().localeCompare(b.getName()))
      .map(species => ({
        label: species.getName(),
        handler: () => {
          this.surfaceOpened = false;
          void globalScene.ui.setMode(UiMode.MESSAGE);
          void this.registerCatch(species.speciesId);
          return true;
        },
      }));
    globalScene.ui.showText(
      `The Dex Nav scanned the area! Choose a Pokémon to register (${this.picksLeft} left).`,
      null,
      () => {
        Promise.resolve(
          globalScene.ui.setMode(UiMode.OPTION_SELECT, {
            options,
            maxOptions: 8,
            delay: 500,
            noCancel: true,
          }),
        ).then(() => notifyCoopV2InteractionSurfaceReady(this.coopOwningRuntime));
        this.surfaceOpened = true;
      },
    );
  }

  private async registerCatch(speciesId: number): Promise<void> {
    if (
      this.candidateSpeciesIds != null
      && (!this.candidateSpeciesIds.includes(speciesId) || this.pickedSpeciesIds.includes(speciesId))
    ) {
      failCoopSharedSession(`Dex Nav ${this.coopSeq} selected species outside its authority presentation`);
      return;
    }
    const species = getPokemonSpecies(speciesId);
    const level = globalScene.currentBattle?.enemyLevels?.[0] ?? Math.max(globalScene.currentBattle?.waveIndex ?? 5, 5);
    const tempPokemon = globalScene.addPlayerPokemon(species, level, undefined, undefined, undefined, false);
    try {
      await globalScene.gameData.setPokemonCaught(tempPokemon, true, false, true);
      this.pickedSpeciesIds.push(speciesId);
      this.picksLeft--;
    } catch (error) {
      console.error("[ER] Dex Nav registration failed:", error);
    } finally {
      tempPokemon.destroy();
    }
    this.promptPick();
  }

  protected override commitAndEnd(): void {
    this.coopOutcome = [COOP_ABILITY_OP.DEX_NAV, ...this.pickedSpeciesIds];
    super.commitAndEnd();
  }

  protected override isCoopCommitData(data: readonly number[]): boolean {
    return data[0] === COOP_ABILITY_OP.DEX_NAV;
  }

  /** WATCHER: per-account dex writes belong only to the item owner, so only the continuation closes. */
  private applyRelayedPicks(data: number[]): boolean | null {
    const committed =
      data[0] === COOP_ABILITY_OP.DEX_NAV
      && data.length === ErDexNavPhase.PICK_COUNT + 1
      && data.slice(1).every(id => Number.isSafeInteger(id) && this.candidateSpeciesIds?.includes(id) === true)
      && new Set(data.slice(1)).size === ErDexNavPhase.PICK_COUNT;
    if (data[0] !== COOP_ABILITY_OP.CANCEL && !committed) {
      failCoopSharedSession(`Dex Nav result ${this.coopSeq} is outside its immutable candidate set`);
      return null;
    }
    return committed;
  }

  end(): void {
    this.surfaceOpened = false;
    void globalScene.ui.setMode(UiMode.MESSAGE);
    super.end();
  }
}
