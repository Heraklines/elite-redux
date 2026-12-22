import { globalScene } from "#app/global-scene";
import type { EggHatchData } from "#data/egg-hatch-data";
import { isErBlackShiny } from "#data/elite-redux/er-black-shinies";
import { ErCustomSpecies } from "#data/elite-redux/init-elite-redux-custom-species";
import { Gender } from "#data/gender";
import type { PokemonSpecies } from "#data/pokemon-species";
import { DexAttr } from "#enums/dex-attr";
import { getVariantTint } from "#sprites/variant";
import type { PokemonIconAnimHelper } from "#ui/pokemon-icon-anim-helper";
import { PokemonIconAnimMode } from "#ui/pokemon-icon-anim-helper";
import Phaser from "phaser";

/**
 * A container for a Pokemon's sprite and icons to get displayed in the egg summary screen
 * Shows the Pokemon's sprite, surrounded by icons for:
 * shiny variant, hidden ability, new egg move, new catch
 */
export class HatchedPokemonContainer extends Phaser.GameObjects.Container {
  public species: PokemonSpecies;
  public icon: Phaser.GameObjects.Sprite;
  public shinyIcon: Phaser.GameObjects.Image;
  public hiddenAbilityIcon: Phaser.GameObjects.Image;
  public pokeballIcon: Phaser.GameObjects.Image;
  public eggMoveIcon: Phaser.GameObjects.Image;
  /** Atlas of the icon this container shows now; a late load for an earlier one is ignored. */
  private iconKey = "";

  /**
   * @param x x position
   * @param y y position
   * @param hatchData the {@linkcode EggHatchData} to load the icons and sprites for
   */
  constructor(x: number, y: number, hatchData: EggHatchData) {
    super(globalScene, x, y);

    const displayPokemon = hatchData.pokemon;
    this.species = displayPokemon.species;

    const offset = 2;
    const rightSideX = 12;
    const female = displayPokemon.gender === Gender.FEMALE;
    const formIndex = displayPokemon.formIndex;
    const variant = displayPokemon.variant;
    const isShiny = displayPokemon.shiny;

    // Pokemon sprite
    const pokemonIcon = globalScene.add.sprite(-offset, offset, "pkmn__sub");
    pokemonIcon.setScale(0.5);
    pokemonIcon.setOrigin(0, 0);
    this.icon = pokemonIcon;
    this.showIcon(female, formIndex, isShiny, variant);
    this.add(this.icon);

    // Shiny icon
    this.shinyIcon = globalScene.add.image(rightSideX, offset, "shiny_star_small");
    this.shinyIcon.setOrigin(0, 0);
    this.shinyIcon.setScale(0.5);
    this.add(this.shinyIcon);

    // Hidden ability icon
    const haIcon = globalScene.add.image(rightSideX, offset * 4, "ha_capsule");
    haIcon.setOrigin(0, 0);
    haIcon.setScale(0.5);
    this.hiddenAbilityIcon = haIcon;
    this.add(this.hiddenAbilityIcon);

    // Pokeball icon
    const pokeballIcon = globalScene.add.image(rightSideX, offset * 7, "icon_owned");
    pokeballIcon.setOrigin(0, 0);
    pokeballIcon.setScale(0.5);
    this.pokeballIcon = pokeballIcon;
    this.add(this.pokeballIcon);

    // Egg move icon
    const eggMoveIcon = globalScene.add.image(0, offset, "icon_egg_move");
    eggMoveIcon.setOrigin(0, 0);
    eggMoveIcon.setScale(0.5);
    this.eggMoveIcon = eggMoveIcon;
    this.add(this.eggMoveIcon);
  }

  /**
   * Update the Pokemon's sprite and icons based on new hatch data
   * Animates the pokemon icon if it has a new form or shiny variant
   *
   * @param hatchData the {@linkcode EggHatchData} to base the icons on
   * @param iconAnimHandler the {@linkcode PokemonIconAnimHelper} to use to animate the sprites
   */
  updateAndAnimate(hatchData: EggHatchData, iconAnimHandler: PokemonIconAnimHelper) {
    const displayPokemon = hatchData.pokemon;
    this.species = displayPokemon.species;

    const dexEntry = hatchData.dexEntryBeforeUpdate;
    const caughtAttr = dexEntry.caughtAttr;
    const newShiny = BigInt(1 << (displayPokemon.shiny ? 1 : 0));
    const newVariant = BigInt(1 << (displayPokemon.variant + 4));
    const newShinyOrVariant = (newShiny & caughtAttr) === BigInt(0) || (newVariant & caughtAttr) === BigInt(0);
    const newForm = ((BigInt(1 << displayPokemon.formIndex) * DexAttr.DEFAULT_FORM) & caughtAttr) === BigInt(0);

    const female = displayPokemon.gender === Gender.FEMALE;
    const formIndex = displayPokemon.formIndex;
    const variant = displayPokemon.variant;
    const isShiny = displayPokemon.shiny;

    this.showIcon(female, formIndex, isShiny, variant);

    this.shinyIcon.setVisible(displayPokemon.shiny);
    this.shinyIcon.setTint(isErBlackShiny(displayPokemon) ? 0x0a0a0a : getVariantTint(displayPokemon.variant));

    this.eggMoveIcon.setVisible(hatchData.eggMoveUnlocked);
    this.hiddenAbilityIcon.setVisible(displayPokemon.abilityIndex === 2);
    this.pokeballIcon.setVisible(!caughtAttr || newForm);

    // add animation to the Pokemon sprite for new unlocks (new catch, new shiny or new form)
    if (!caughtAttr || newShinyOrVariant || newForm) {
      iconAnimHandler.addOrUpdate(this.icon, PokemonIconAnimMode.PASSIVE);
    } else {
      iconAnimHandler.addOrUpdate(this.icon, PokemonIconAnimMode.NONE);
    }
  }

  /** Show the species' icon, loading its atlas first when it is not in the texture cache. */
  private showIcon(female: boolean, formIndex: number, shiny: boolean, variant: number): void {
    const key = this.species.getIconAtlasKey(formIndex, shiny, variant);
    this.iconKey = key;
    const apply = () => {
      this.icon.setTexture(key);
      this.icon.setFrame(this.species.getIconId(female, formIndex, shiny, variant));
      this.checkIconId(female, formIndex, shiny, variant);
      // A custom species' base icon is the same atlas, so the fallback can be missing too: stay blank then.
      this.icon.setVisible(this.icon.texture.key !== "__MISSING");
    };
    // Only per-slug ER icons load on demand; the bundled icon sheets are loaded at boot.
    if (!key.startsWith("er_icon__") || globalScene.textures.exists(key)) {
      apply();
      return;
    }
    this.icon.setVisible(false);
    // COMPLETE covers an atlas that failed for good: checkIconId then tries the base icon.
    const events = [`filecomplete-atlasjson-${key}`, Phaser.Loader.Events.COMPLETE];
    const settle = () => {
      for (const event of events) {
        globalScene.load.off(event, settle);
      }
      // The container may be destroyed, or reused for another Pokemon, by now.
      if (this.icon.scene && this.iconKey === key) {
        apply();
      }
    };
    for (const event of events) {
      globalScene.load.once(event, settle);
    }
    if (!globalScene.pendingLoadKeys().has(key)) {
      const slug = key.slice("er_icon__".length);
      // Some species use their front sprite as the icon.
      const own = ErCustomSpecies.getIconAtlasSourcePath(this.species.speciesId);
      globalScene.loadPokemonAtlas(key, own?.startsWith(`elite-redux/${slug}/`) ? own : `elite-redux/${slug}/icon`);
    }
    if (!globalScene.load.isLoading()) {
      globalScene.load.start();
    }
  }

  /**
   * Check if the given Pokemon icon exists, otherwise replace it with a default one
   * @param female `true` to get the female icon
   * @param formIndex the form index
   * @param shiny whether the Pokemon is shiny
   * @param variant the shiny variant
   */
  private checkIconId(female: boolean, formIndex: number, shiny: boolean, variant: number) {
    if (this.icon.frame.name !== this.species.getIconId(female, formIndex, shiny, variant)) {
      console.log(`${this.species.name}'s form/variant icon does not exist. Replacing with base icon.`);
      // Retrying the same form index only swaps shiny -> normal and still leaves
      // Phaser's green/black missing-texture tile when an injected ER form has a
      // front sprite but no dedicated icon atlas (for example Partner Fidough).
      this.icon.setTexture(this.species.getIconAtlasKey(0, false, 0));
      this.icon.setFrame(this.species.getIconId(female, 0, false, 0));
    }
  }
}
