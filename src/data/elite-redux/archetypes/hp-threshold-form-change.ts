/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux — `hp-threshold-form-change` archetype.
//
// Subclasses pokerogue's PostDefendAbAttr. When the holder's HP drops below
// a configured threshold AFTER taking damage, enqueues a form change to a
// target form key. Optionally cures the holder's status as part of the
// transformation. Wires ER abilities like:
//
//   - Ape Shift (734)        — "Transforms below 50% HP, curing status and
//                              always critting." → form key "transformed"
//   - Locust Swarm (884)     — "Changes into Hivemind form until 1/4 HP or
//                              less." → form key "hivemind"
//   - Revelation (885)       — same shape as Locust Swarm
//
// Implementation note: triggers via pokerogue's existing pokemonFormChanges
// pipeline rather than mutating the species directly. The form must already
// be present on the species (typically injected via init-elite-redux-species
// form-injection). Uses `globalScene.triggerPokemonFormChange` to fire the
// change phase, matching how Zen Mode / Bibarel-style triggers work.
// =============================================================================

import { PostBattleInitAbAttr, PostDefendAbAttr, PostFaintAbAttr, PostSummonAbAttr, PostTurnAbAttr } from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import { type GatedAttr, gatedCanApply } from "#data/elite-redux/ability-studio/gate-residual";
import { SpeciesFormChangeManualTrigger } from "#data/pokemon-forms/form-change-triggers";
import type { Pokemon } from "#field/pokemon";
import type { AbAttrBaseParams, PostMoveInteractionAbAttrParams } from "#types/ability-types";

/** Construction options for {@linkcode HpThresholdFormChangeAbAttr}. */
export interface HpThresholdFormChangeOptions {
  /**
   * HP fraction (0..1) below which the form change fires. E.g. 0.5 = below
   * 50% HP, 0.25 = below 25% HP.
   */
  readonly hpThreshold: number;
  /**
   * Form key to switch to (must exist on the holder's species). Common
   * values: "transformed", "hivemind", "revelation", "berserk".
   */
  readonly targetFormKey: string;
  /**
   * Whether to clear the holder's status on transformation (matches Ape Shift's
   * "curing status" rider).
   * @defaultValue `false`
   */
  readonly cureStatus?: boolean;
  /**
   * Direction of the HP gate:
   *  - `false` (default): the target form is the LOW-HP form — transform when HP
   *    is AT/BELOW the threshold, revert when it recovers above (Ape Shift).
   *  - `true`: the target form is the HIGH-HP form — be in it while ABOVE the
   *    threshold, revert AT/BELOW it (Wishiwashi-style School; Locust Swarm /
   *    Hivemind: "Hivemind form UNTIL 1/4 HP or less").
   * @defaultValue `false`
   */
  readonly formAboveThreshold?: boolean;
}

/**
 * Parameterized AbAttr implementing the `hp-threshold-form-change` archetype.
 *
 * Bidirectional and re-checkable every time the holder is hit:
 *
 *   - HP at/below the threshold AND not yet in the target form -> transform
 *     into `targetFormKey` (the original "below X% HP -> transform" behavior).
 *   - HP above the threshold AND currently in the target form -> revert toward
 *     the base form (the previously-MISSING recovery path — e.g. Locust Swarm
 *     stayed in Hivemind form even after healing back above 25%).
 *
 * Both edges fire through pokerogue's `triggerPokemonFormChange` pipeline, which
 * REQUIRES (a) the target form to exist on the holder's species and (b) matching
 * `pokemonFormChanges` entries for the `<base> -> targetFormKey` (transform) and
 * `targetFormKey -> ""` (revert) edges. ER models several of these forms as
 * separate dump species (e.g. SPECIES_WISPYWASPY_HIVEMIND, mirroring
 * SPECIES_UNOWN_REVELATION) that are NOT automatically forms on the base
 * species. Without a Revelation-style init wiring (form injection + form-change
 * registration; see `init-elite-redux-unown-school.ts`) the form key is absent
 * and the change is a no-op — now logged once via a console.warn so the missing
 * wiring is VISIBLE rather than silently swallowed.
 */
export class HpThresholdFormChangeAbAttr
  extends PostDefendAbAttr
  implements GatedAttr<PostMoveInteractionAbAttrParams>
{
  private readonly hpThreshold: number;
  private readonly targetFormKey: string;
  private readonly cureStatus: boolean;
  private readonly formAboveThreshold: boolean;
  /** Guards the missing-form warning so it logs at most once per attr instance. */
  private readonly warnState = { warned: false };

  constructor(options: HpThresholdFormChangeOptions) {
    // showAbility = true (default): the HP-threshold form change is a discrete,
    // player-visible activation, so the ability banner must flash — matching
    // vanilla convention for form-change abilities (same popup-display defect
    // class as the counter-attack archetype).
    super();
    if (!(options.hpThreshold > 0 && options.hpThreshold <= 1)) {
      throw new Error(`[HpThresholdFormChangeAbAttr] hpThreshold must be in (0, 1]; got ${options.hpThreshold}`);
    }
    if (!options.targetFormKey) {
      throw new Error("[HpThresholdFormChangeAbAttr] targetFormKey must be non-empty");
    }
    this.hpThreshold = options.hpThreshold;
    this.targetFormKey = options.targetFormKey;
    this.cureStatus = options.cureStatus ?? false;
    this.formAboveThreshold = options.formAboveThreshold ?? false;
  }

  /** Set by the ability studio compiler to replace {@linkcode gate} on a freshly built instance. */
  public declare gateOverride: ((params: PostMoveInteractionAbAttrParams) => boolean) | undefined;

  /** Tier B (ability studio spec 3.1): the safety rule, then the replaceable HP-and-form test. */
  override canApply(params: PostMoveInteractionAbAttrParams): boolean {
    return gatedCanApply<PostMoveInteractionAbAttrParams>(this, params);
  }

  /** Safety rule (guard id `not-fainted`): a fainted holder never changes form. */
  public guards({ pokemon }: PostMoveInteractionAbAttrParams): boolean {
    return !pokemon.isFainted();
  }

  /**
   * The replaceable condition. Exactly one edge is open at a time: enter the target form (HP says "be in it" and
   * the holder is not) or leave it (HP says "not in it" and the holder is). The test itself is the shared helper
   * {@linkcode shouldToggleHpThresholdForm}.
   */
  public gate({ pokemon }: PostMoveInteractionAbAttrParams): boolean {
    return shouldToggleHpThresholdForm(pokemon, this.hpThreshold, this.targetFormKey, this.formAboveThreshold);
  }

  override apply(params: PostMoveInteractionAbAttrParams): void {
    if (params.simulated) {
      return;
    }
    const { pokemon } = params;
    const enteringTargetForm = !isInTargetForm(pokemon, this.targetFormKey);
    if (!triggerHpThresholdFormChange(pokemon, this.targetFormKey, this.warnState)) {
      return;
    }
    // Cure status only on the transform edge — entering the target form (matches
    // Ape Shift's rider; direction-agnostic so it's correct for both HP gates).
    if (enteringTargetForm && this.cureStatus && pokemon.status) {
      pokemon.resetStatus(false);
    }
  }
}

function isInTargetForm(
  pokemon: { species: { forms: { formKey: string }[] }; formIndex: number },
  targetFormKey: string,
): boolean {
  return pokemon.species.forms[pokemon.formIndex]?.formKey === targetFormKey;
}

function shouldToggleHpThresholdForm(
  pokemon: { isFainted(): boolean; hp: number; getMaxHp(): number; species: { forms: { formKey: string }[] }; formIndex: number },
  hpThreshold: number,
  targetFormKey: string,
  formAboveThreshold: boolean,
): boolean {
  if (pokemon.isFainted()) {
    return false;
  }
  const belowThreshold = pokemon.hp / pokemon.getMaxHp() <= hpThreshold;
  const inTarget = isInTargetForm(pokemon, targetFormKey);
  const shouldBeInTarget = formAboveThreshold ? !belowThreshold : belowThreshold;
  return shouldBeInTarget ? !inTarget : inTarget;
}

function triggerHpThresholdFormChange(
  pokemon: Pokemon,
  targetFormKey: string,
  warnState: { warned: boolean },
): boolean {
  const targetIdx = pokemon.species.forms.findIndex(f => f.formKey === targetFormKey);
  if (targetIdx < 0) {
    if (!warnState.warned) {
      console.warn(
        `[HpThresholdFormChangeAbAttr] species ${pokemon.species.speciesId} has no "${targetFormKey}" form; `
          + "form change is a no-op. Inject the form + register pokemonFormChanges edges "
          + "(see init-elite-redux-unown-school.ts for the Revelation precedent).",
      );
      warnState.warned = true;
    }
    return false;
  }
  globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeManualTrigger);
  return true;
}

/**
 * PostBattleInit / PostSummon / PostTurn / PostFaint lifecycle attrs for School-like
 * HP-threshold forms (e.g. Locust Swarm / Hivemind), sharing one threshold/trigger helper.
 */
export class HpThresholdSummonFormChangeAbAttr extends PostSummonAbAttr {
  private readonly warnState = { warned: false };
  constructor(private readonly options: HpThresholdFormChangeOptions) {
    super(true);
  }
  override canApply({ pokemon }: AbAttrBaseParams): boolean {
    return shouldToggleHpThresholdForm(
      pokemon,
      this.options.hpThreshold,
      this.options.targetFormKey,
      this.options.formAboveThreshold ?? false,
    );
  }
  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (!simulated) {
      triggerHpThresholdFormChange(pokemon, this.options.targetFormKey, this.warnState);
    }
  }
}

export class HpThresholdTurnEndFormChangeAbAttr extends PostTurnAbAttr {
  private readonly warnState = { warned: false };
  constructor(private readonly options: HpThresholdFormChangeOptions) {
    super(true);
  }
  override canApply({ pokemon }: AbAttrBaseParams): boolean {
    return shouldToggleHpThresholdForm(
      pokemon,
      this.options.hpThreshold,
      this.options.targetFormKey,
      this.options.formAboveThreshold ?? false,
    );
  }
  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (!simulated) {
      triggerHpThresholdFormChange(pokemon, this.options.targetFormKey, this.warnState);
    }
  }
}

export class HpThresholdFaintRevertAbAttr extends PostFaintAbAttr {
  private readonly warnState = { warned: false };
  constructor(private readonly targetFormKey: string) {
    super(false);
  }
  override canApply({ pokemon }: AbAttrBaseParams): boolean {
    return isInTargetForm(pokemon, this.targetFormKey);
  }
  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (!simulated) {
      triggerHpThresholdFormChange(pokemon, this.targetFormKey, this.warnState);
    }
  }
}

export class HpThresholdBattleInitRevertAbAttr extends PostBattleInitAbAttr {
  private readonly warnState = { warned: false };
  constructor(private readonly targetFormKey: string) {
    super(false);
  }
  override canApply({ pokemon }: AbAttrBaseParams): boolean {
    return isInTargetForm(pokemon, this.targetFormKey);
  }
  override apply({ pokemon, simulated }: AbAttrBaseParams): void {
    if (!simulated) {
      triggerHpThresholdFormChange(pokemon, this.targetFormKey, this.warnState);
    }
  }
}

/** Build the full School-like lifecycle attr set for a high-HP threshold form. */
export function createHpThresholdSchoolLifecycleAttrs(options: HpThresholdFormChangeOptions) {
  return [
    new HpThresholdFormChangeAbAttr(options),
    new HpThresholdBattleInitRevertAbAttr(options.targetFormKey),
    new HpThresholdSummonFormChangeAbAttr(options),
    new HpThresholdTurnEndFormChangeAbAttr(options),
    new HpThresholdFaintRevertAbAttr(options.targetFormKey),
  ];
}
