import { loadPositionalTag, type ToSerializedPosTag } from "#data/positional-tags/load-positional-tag";
import type { PositionalTag } from "#data/positional-tags/positional-tag";
import type { BattlerIndex } from "#enums/battler-index";
import { PositionalTagType } from "#enums/positional-tag-type";

/** A manager for the {@linkcode PositionalTag}s in the arena. */
export class PositionalTagManager {
  /**
   * Array containing all pending unactivated {@linkcode PositionalTag}s,
   * sorted by order of creation (oldest first).
   */
  public tags: PositionalTag[] = [];

  /**
   * Add a new {@linkcode PositionalTag} to the arena.
   * @param tag - The parameters required to construct the given tag.
   * @remarks
   * This function does not perform any checking if the added tag is valid.
   */
  public addTag<T extends PositionalTagType>(tag: ToSerializedPosTag<T>): void {
    this.tags.push(loadPositionalTag(tag));
  }

  /**
   * Check whether a new {@linkcode PositionalTag} can be added to the battlefield.
   * @param tagType - The {@linkcode PositionalTagType} being created
   * @param targetIndex - The {@linkcode BattlerIndex} being targeted
   * @returns Whether the tag can be added.
   */
  public canAddTag(tagType: PositionalTagType, targetIndex: BattlerIndex): boolean {
    return !this.tags.some(t => t.tagType === tagType && t.targetIndex === targetIndex);
  }

  /**
   * Swap the slots two battler indices point at, so pending tags (Future Sight, Wish) follow their Pokemon
   * when two player Pokemon trade slots. The Electrodynamics mark belongs to the slot itself and stays.
   */
  public swapTargetIndices(a: BattlerIndex, b: BattlerIndex): void {
    for (const tag of this.tags) {
      if (tag.tagType === PositionalTagType.ELECTRODYNAMICS_POSITION) {
        continue;
      }
      // targetIndex is readonly to everything but this manager.
      const t = tag as { targetIndex: BattlerIndex };
      if (t.targetIndex === a) {
        t.targetIndex = b;
      } else if (t.targetIndex === b) {
        t.targetIndex = a;
      }
    }
  }

  /**
   * Drop every pending slot effect (Future Sight, Wish, ...) when a battle ends. Tags store a raw
   * field slot, and slot numbers mean different Pokemon (or the other side) once the next battle
   * has another format. Electrodynamics markers manage their own lifetime.
   */
  public clearBattleTags(): void {
    this.tags = this.tags.filter(t => t.tagType === PositionalTagType.ELECTRODYNAMICS_POSITION);
  }

  /**
   * Decrement turn counts of and trigger all pending {@linkcode PositionalTag}s on field.
   * @remarks
   * If multiple tags trigger simultaneously, they will activate in order of **initial creation**, regardless of current speed order.
   * (Source: [Smogon](<https://www.smogon.com/forums/threads/sword-shield-battle-mechanics-research.3655528/page-64#post-9244179>))
   */
  public activateAllTags(): void {
    const leftoverTags: PositionalTag[] = [];
    for (const tag of this.tags) {
      // Electrodynamics installs a permanent marker for this battler slot.
      if (tag.tagType === PositionalTagType.ELECTRODYNAMICS_POSITION) {
        leftoverTags.push(tag);
        continue;
      }
      if (--tag.turnCount > 0) {
        // tag still cooking
        leftoverTags.push(tag);
        continue;
      }

      if (tag.shouldTrigger()) {
        tag.trigger();
      }
    }
    this.tags = leftoverTags;
  }
}
