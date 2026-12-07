import type { PokemonSpecies } from "#data/pokemon-species";

export interface ResolvedPokemonIcon {
  atlasKey: string;
  frameId: string;
}

/**
 * Resolve a loaded `(atlasKey, frameId)` pair for a species icon without ever
 * asking Phaser to select a missing frame (which logs an error and silently
 * falls back to frame 0 of that atlas, showing an unrelated species).
 */
export function resolvePokemonIcon(
  textures: Phaser.Textures.TextureManager | undefined,
  species: PokemonSpecies,
  female: boolean,
  formIndex: number,
  shiny: boolean,
  variant: number,
): ResolvedPokemonIcon {
  const candidates: ResolvedPokemonIcon[] = [
    {
      atlasKey: species.getIconAtlasKey(formIndex, shiny, variant),
      frameId: species.getIconId(female, formIndex, shiny, variant),
    },
  ];

  if (shiny) {
    // 1. Fall back to tier-1 shiny (variant 0) if a higher shiny variant frame is missing.
    if (variant !== 0) {
      candidates.push({
        atlasKey: species.getIconAtlasKey(formIndex, true, 0),
        frameId: species.getIconId(female, formIndex, true, 0),
      });
    }
    // 2. Explicitly try the standard shiny frame (`<id>s`) in the non-variant atlas.
    const normalAtlas = species.getIconAtlasKey(formIndex, false, 0);
    const normalFrame = species.getIconId(female, formIndex, false, 0);
    const dashIndex = normalFrame.indexOf("-");
    const shinyFrame =
      dashIndex >= 0 ? `${normalFrame.slice(0, dashIndex)}s${normalFrame.slice(dashIndex)}` : `${normalFrame}s`;
    candidates.push({ atlasKey: normalAtlas, frameId: shinyFrame });
  }

  // 3. Fall back to non-shiny same form (requested gender, then default gender).
  candidates.push({
    atlasKey: species.getIconAtlasKey(formIndex, false, 0),
    frameId: species.getIconId(female, formIndex, false, 0),
  });
  if (female) {
    candidates.push({
      atlasKey: species.getIconAtlasKey(formIndex, false, 0),
      frameId: species.getIconId(false, formIndex, false, 0),
    });
  }

  // 4. Fall back to non-shiny base form (formIndex 0).
  if (formIndex !== 0) {
    candidates.push({
      atlasKey: species.getIconAtlasKey(0, false, 0),
      frameId: species.getIconId(false, 0, false, 0),
    });
  }

  if (textures) {
    for (const candidate of candidates) {
      if (textures.exists(candidate.atlasKey) && textures.get(candidate.atlasKey).has(candidate.frameId)) {
        return candidate;
      }
    }
    if (textures.exists("pokemon_icons_0") && textures.get("pokemon_icons_0").has("unknown")) {
      return { atlasKey: "pokemon_icons_0", frameId: "unknown" };
    }
  }

  return candidates[0];
}

export function applyPokemonIconTexture(
  icon: Phaser.GameObjects.Sprite,
  textures: Phaser.Textures.TextureManager | undefined,
  species: PokemonSpecies,
  female: boolean,
  formIndex: number,
  shiny: boolean,
  variant: number,
): ResolvedPokemonIcon {
  const resolved = resolvePokemonIcon(textures, species, female, formIndex, shiny, variant);
  icon.setTexture(resolved.atlasKey, resolved.frameId);
  return resolved;
}
