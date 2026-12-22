import { globalScene } from "#app/global-scene";
import { getBiomeHasProps } from "#data/biome-props";
import { ensureBiomeCoreAssetsLoaded } from "#data/elite-redux/er-deferred-assets";
import type { BiomeId } from "#enums/biome-id";
import { getBiomeKey } from "#field/arena";
import { randSeedInt } from "#utils/common";

// TODO: this needs documentation
export class ArenaBase extends Phaser.GameObjects.Container {
  public player: boolean;
  public biome: BiomeId;
  public propValue: number;
  public base: Phaser.GameObjects.Sprite;
  /**
   * Player pads only: the pad art stops at y 132 (the normal battle box line), so the bottom half
   * of the pad does not exist. A vertically flipped copy drawn right below completes it, which lets
   * a shorter battle box show the whole pad. The rest of the art is transparent, so only the pad shows.
   */
  public baseMirror: Phaser.GameObjects.Sprite | null = null;
  /** The pad's last art row, stretched over a few px between the art and its mirror so the ends round off. */
  public baseMiddle: Phaser.GameObjects.Sprite | null = null;
  private static readonly PAD_MIDDLE_PX = 6;
  public props: Phaser.GameObjects.Sprite[];
  private pendingBiome: BiomeId | null = null;

  constructor(player: boolean) {
    super(globalScene, 0, 0);

    this.player = player;

    this.base = globalScene.addFieldSprite(0, 0, "plains_a", undefined, 1);
    this.base.setOrigin(0, 0);
    if (player) {
      this.baseMiddle = globalScene.addFieldSprite(0, 0, "plains_a", undefined, 1).setOrigin(0, 0);
      this.baseMirror = globalScene.addFieldSprite(0, 0, "plains_a", undefined, 1).setOrigin(0, 0).setFlipY(true);
    }

    this.props = [];
    if (!player) {
      for (let i = 0; i < 3; i++) {
        const ret = globalScene.addFieldSprite(0, 0, "plains_b", undefined, 1);
        ret.setOrigin(0, 0);
        ret.setVisible(false);
        this.props.push(ret);
      }
    }
  }

  setBiome(biome: BiomeId, propValue?: number, allowDefer = true): void {
    const hasProps = getBiomeHasProps(biome);
    const biomeKey = getBiomeKey(biome);
    const baseKey = `${biomeKey}_${this.player ? "a" : "b"}`;

    const textures = globalScene?.textures;
    if (allowDefer && textures && typeof textures.exists === "function") {
      let missing = !textures.exists(baseKey);
      if (!missing && !this.player && hasProps) {
        for (let p = 1; p <= 3; p++) {
          if (!textures.exists(`${biomeKey}_b_${p}`)) {
            missing = true;
            break;
          }
        }
      }
      if (missing) {
        let preservedPropValue = propValue;
        if (!this.player && preservedPropValue === undefined) {
          globalScene.executeWithSeedOffset(
            () => {
              preservedPropValue = hasProps ? randSeedInt(8) : 0;
            },
            globalScene.currentBattle?.waveIndex || 0,
            globalScene.waveSeed,
          );
          this.propValue = preservedPropValue!;
        }
        this.pendingBiome = biome;
        ensureBiomeCoreAssetsLoaded(globalScene, biome, () => {
          // The load failed for good: keep the old base rather than draw the missing texture.
          if (this.pendingBiome === biome && this.scene && globalScene.textures.exists(baseKey)) {
            this.pendingBiome = null;
            this.setBiome(biome, preservedPropValue, false);
          }
        });
        return;
      }
    }
    this.pendingBiome = null;

    if (biome !== this.biome) {
      this.base.setTexture(baseKey);

      if (this.base.texture.frameTotal > 1) {
        const baseFrameNames = globalScene.anims.generateFrameNames(baseKey, {
          zeroPad: 4,
          suffix: ".png",
          start: 1,
          end: this.base.texture.frameTotal - 1,
        });
        if (!globalScene.anims.exists(baseKey)) {
          globalScene.anims.create({
            key: baseKey,
            frames: baseFrameNames,
            frameRate: 12,
            repeat: -1,
          });
        }
        this.base.play(baseKey);
      } else {
        this.base.stop();
      }

      this.add(this.base);
      if (this.baseMirror && this.baseMiddle) {
        const h = this.base.height;
        const mid = ArenaBase.PAD_MIDDLE_PX;
        this.baseMiddle
          .setTexture(baseKey)
          .setScale(1, mid)
          .setY(h - (h - 1) * mid);
        this.baseMirror.setTexture(baseKey).setY(h + mid);
        for (const s of [this.baseMiddle, this.baseMirror]) {
          if (this.base.texture.frameTotal > 1) {
            s.play(baseKey);
          } else {
            s.stop();
          }
        }
        this.baseMiddle.setCrop(0, h - 1, this.base.width, 1);
        this.add([this.baseMiddle, this.baseMirror]);
      }
    }

    if (!this.player) {
      globalScene.executeWithSeedOffset(
        () => {
          this.propValue = propValue === undefined ? (hasProps ? randSeedInt(8) : 0) : propValue;
          this.props.forEach((prop, p) => {
            const propKey = `${biomeKey}_b${hasProps ? `_${p + 1}` : ""}`;
            prop.setTexture(propKey);

            if (hasProps && prop.texture.frameTotal > 1) {
              const propFrameNames = globalScene.anims.generateFrameNames(propKey, {
                zeroPad: 4,
                suffix: ".png",
                start: 1,
                end: prop.texture.frameTotal - 1,
              });
              if (!globalScene.anims.exists(propKey)) {
                globalScene.anims.create({
                  key: propKey,
                  frames: propFrameNames,
                  frameRate: 12,
                  repeat: -1,
                });
              }
              prop.play(propKey);
            } else {
              prop.stop();
            }

            prop.setVisible(
              hasProps && !!(this.propValue & (1 << p)) && globalScene.textures?.exists(propKey) !== false,
            );
            this.add(prop);
          });
        },
        globalScene.currentBattle?.waveIndex || 0,
        globalScene.waveSeed,
      );
    }
  }
}
