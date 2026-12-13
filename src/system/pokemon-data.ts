import { globalScene } from "#app/global-scene";
import type { CoopRole } from "#data/elite-redux/coop/coop-transport";
import { erSavedFormIndex } from "#data/elite-redux/er-disassembly-cooldown";
import type { Gender } from "#data/gender";
import { CustomPokemonData, PokemonBattleData, PokemonSummonData } from "#data/pokemon-data";
import { type ErFusionBuild, sanitizeErFusionBuild } from "#data/elite-redux/fusion-builder";
import { Status } from "#data/status-effect";
import { BattleType } from "#enums/battle-type";
import type { BiomeId } from "#enums/biome-id";
import type { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { PokeballType } from "#enums/pokeball";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
// biome-ignore lint/suspicious/noImportCycles: PokemonData and the long-standing battle model mutually serialize each other.
import { EnemyPokemon, Pokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import type { Variant } from "#sprites/variant";
import { getPokemonSpecies, getPokemonSpeciesForm } from "#utils/pokemon-utils";

/** Pre-dedup custom id formerly assigned to ER Floette Eternal Flower. */
const LEGACY_ER_ETERNAL_FLOETTE_ID = 10308;

export class PokemonData {
  public id: number;
  public player: boolean;
  public species: SpeciesId;
  public nickname: string;
  public formIndex: number;
  public abilityIndex: number;
  public passive: boolean;
  public shiny: boolean;
  public variant: Variant;
  public pokeball: PokeballType;
  public level: number;
  public exp: number;
  public levelExp: number;
  public gender: Gender;
  public hp: number;
  public stats: number[];
  public ivs: number[];
  public nature: Nature;
  public moveset: PokemonMove[];
  public status: Status | null;
  public friendship: number;
  public metLevel: number;
  public metBiome: BiomeId | -1; // -1 for starters
  public metSpecies: SpeciesId;
  public metWave: number; // 0 for unknown (previous saves), -1 for starters
  public luck: number;
  public pauseEvolutions: boolean;
  public pokerus: boolean;
  public usedTMs: MoveId[];
  public teraType: PokemonType;
  public isTerastallized: boolean;
  public stellarTypesBoosted: PokemonType[];

  public fusionSpecies: SpeciesId;
  public fusionFormIndex: number;
  public fusionAbilityIndex: number;
  public fusionShiny: boolean;
  public fusionVariant: Variant;
  public fusionGender: Gender;
  public fusionLuck: number;
  public fusionTeraType: PokemonType;
  /** ER Fusion Builder build; `null` = legacy fusion rules (old saves, enemy fusions). */
  public erFusionBuild: ErFusionBuild | null;

  public boss: boolean;
  public bossSegments: number;

  /**
   * Co-op ownership tag (#633, P1g): which player owns this mon in the shared
   * co-op party. Persisted so the per-player 3-cap survives save/reload.
   * `undefined` for every non-co-op mon.
   */
  public coopOwner?: CoopRole;

  // Effects that need to be preserved between waves
  public summonData: PokemonSummonData;
  public battleData: PokemonBattleData;
  public summonDataSpeciesFormIndex: number;

  public customPokemonData: CustomPokemonData;
  public fusionCustomPokemonData: CustomPokemonData;

  // Deprecated attributes, needed for now to allow SessionData migration (see PR#4619 comments)
  // TODO: Remove these once pre-session migration is implemented
  public natureOverride: Nature | -1;
  public mysteryEncounterPokemonData: CustomPokemonData | null;
  public fusionMysteryEncounterPokemonData: CustomPokemonData | null;

  /**
   * Construct a new {@linkcode PokemonData} instance out of a {@linkcode Pokemon}
   * or JSON representation thereof.
   * @param source The {@linkcode Pokemon} to convert into data (or a JSON object representing one)
   */
  // TODO: Remove any from type signature in favor of 2 separate method funcs
  constructor(source: Pokemon | any) {
    const sourcePokemon = source instanceof Pokemon ? source : undefined;

    this.id = source.id;
    this.player = sourcePokemon?.isPlayer() ?? source.player;
    const sourceSpecies = sourcePokemon?.species.speciesId ?? source.species;
    this.species = (sourceSpecies === LEGACY_ER_ETERNAL_FLOETTE_ID ? 2670 : sourceSpecies) as SpeciesId;
    this.nickname = source.nickname;
    // A Mega reverted by Disassembly Override is saved as the Mega.
    const formIndex = sourcePokemon ? erSavedFormIndex(sourcePokemon) : source.formIndex;
    this.formIndex = Math.max(Math.min(formIndex, getPokemonSpecies(this.species).forms.length - 1), 0);
    this.abilityIndex = source.abilityIndex;
    // `passive`/`shiny` are declared `boolean`, but a FRESHLY-GENERATED Pokemon (not built from a
    // dataSource) never assigns `passive` (Pokemon only sets it via `!!dataSource.passive` on the load
    // path), so `source.passive` is `undefined` here on a fresh mon. JSON.stringify then DROPS the key,
    // and the co-op fresh first-save CAS validator (er-save-api isPokemonDataShape) requires
    // `typeof passive === "boolean"` -> the whole first save is rejected (409). Default to a real boolean
    // at this serialization boundary so the persisted shape is always valid (symmetric with the load
    // path's `!!`). `false` is the correct default: an un-unlocked passive is inactive.
    this.passive = source.passive ?? false;
    this.shiny = source.shiny ?? false;
    this.variant = source.variant;
    this.pokeball = source.pokeball ?? PokeballType.POKEBALL;
    this.level = source.level;
    this.exp = source.exp;
    this.levelExp = source.levelExp;
    this.gender = source.gender;
    this.hp = source.hp;
    this.stats = source.stats;
    this.ivs = source.ivs;

    // TODO: Can't we move some of this verification stuff to an upgrade script?
    this.nature = source.nature ?? Nature.HARDY;
    this.moveset = source.moveset?.map((m: any) => PokemonMove.loadMove(m)) ?? [];
    this.status = source.status
      ? new Status(source.status.effect, source.status.toxicTurnCount, source.status.sleepTurnsRemaining)
      : null;
    this.friendship = source.friendship ?? getPokemonSpecies(this.species).baseFriendship;
    this.metLevel = source.metLevel || 5;
    this.metBiome = source.metBiome ?? -1;
    this.metSpecies = (source.metSpecies === LEGACY_ER_ETERNAL_FLOETTE_ID ? 2670 : source.metSpecies) as SpeciesId;
    this.metWave = source.metWave ?? (this.metBiome === -1 ? -1 : 0);
    this.luck = source.luck ?? (source.shiny ? source.variant + 1 : 0);
    this.pauseEvolutions = !!source.pauseEvolutions;
    this.pokerus = !!source.pokerus;
    this.usedTMs = source.usedTMs ?? [];
    this.teraType = source.teraType as PokemonType;
    this.isTerastallized = !!source.isTerastallized;
    this.stellarTypesBoosted = source.stellarTypesBoosted ?? [];

    // Deprecated, but needed for session data migration
    this.natureOverride = source.natureOverride;
    this.mysteryEncounterPokemonData = source.mysteryEncounterPokemonData
      ? new CustomPokemonData(source.mysteryEncounterPokemonData)
      : null;
    this.fusionMysteryEncounterPokemonData = source.fusionMysteryEncounterPokemonData
      ? new CustomPokemonData(source.fusionMysteryEncounterPokemonData)
      : null;

    const sourceFusionSpecies = sourcePokemon?.fusionSpecies?.speciesId ?? source.fusionSpecies;
    this.fusionSpecies = (
      sourceFusionSpecies === LEGACY_ER_ETERNAL_FLOETTE_ID ? 2670 : sourceFusionSpecies
    ) as SpeciesId;
    this.fusionFormIndex = source.fusionFormIndex;
    this.fusionAbilityIndex = source.fusionAbilityIndex;
    // Same declared-boolean-serialized-as-undefined class as `passive`/`shiny` above (a non-fused mon
    // never sets `fusionShiny`); default it so the serialized shape never carries an undefined boolean.
    this.fusionShiny = source.fusionShiny ?? false;
    this.fusionVariant = source.fusionVariant;
    this.fusionGender = source.fusionGender;
    this.fusionLuck = source.fusionLuck ?? (source.fusionShiny ? source.fusionVariant + 1 : 0);
    this.fusionTeraType = (source.fusionTeraType ?? 0) as PokemonType;
    this.erFusionBuild = this.fusionSpecies ? sanitizeErFusionBuild(source.erFusionBuild) : null;

    this.boss = (source instanceof EnemyPokemon && !!source.bossSegments) || (!this.player && !!source.boss);
    this.bossSegments = source.bossSegments ?? 0;

    // Co-op ownership tag (#633, P1g) - present on the live PlayerPokemon and on
    // the serialized JSON, so this one read round-trips it through save/reload.
    this.coopOwner = source.coopOwner;

    this.summonData = new PokemonSummonData(source.summonData);
    this.battleData = new PokemonBattleData(source.battleData);
    this.summonDataSpeciesFormIndex =
      sourcePokemon?.summonData.speciesForm?.formIndex ?? source.summonDataSpeciesFormIndex;

    this.customPokemonData = new CustomPokemonData(source.customPokemonData);
    this.fusionCustomPokemonData = new CustomPokemonData(source.fusionCustomPokemonData);
  }

  toPokemon(battleType?: BattleType, partyMemberIndex = 0, double = false): Pokemon {
    const species = getPokemonSpecies(this.species);
    const ret: Pokemon = this.player
      ? globalScene.addPlayerPokemon(
          species,
          this.level,
          this.abilityIndex,
          this.formIndex,
          this.gender,
          this.shiny,
          this.variant,
          this.ivs,
          this.nature,
          this,
          playerPokemon => {
            if (this.nickname) {
              playerPokemon.nickname = this.nickname;
            }
          },
        )
      : globalScene.addEnemyPokemon(
          species,
          this.level,
          battleType === BattleType.TRAINER
            ? !double || !(partyMemberIndex % 2)
              ? TrainerSlot.TRAINER
              : TrainerSlot.TRAINER_PARTNER
            : TrainerSlot.NONE,
          this.boss,
          false,
          this,
        );

    if (!this.player) {
      (ret as EnemyPokemon).initialTeamIndex = partyMemberIndex;
    }

    // when loading from saved session, recover summonData.speciesFrom and form index species object
    // used to stay transformed on reload session
    if (this.summonData.speciesForm) {
      ret.summonData.speciesForm = getPokemonSpeciesForm(
        this.summonData.speciesForm.speciesId,
        this.summonDataSpeciesFormIndex,
      );
    }
    return ret;
  }
}
