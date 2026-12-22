/**
 * Plays one Mystery Encounter option headless, answering whatever prompt comes up,
 * until a battle or the next wave is reached.
 */

import { BattleAnim } from "#data/battle-anims";
import { BattleStyle } from "#enums/battle-style";
import { Button } from "#enums/buttons";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { allMysteryEncounters } from "#mystery-encounters/mystery-encounters";
import { GameManager } from "#test/framework/game-manager";
import { PromptHandler } from "#test/helpers/prompt-handler";
import type { MysteryEncounterUiHandler } from "#ui/mystery-encounter-ui-handler";
import type { PartyUiHandler } from "#ui/party-ui-handler";
import { vi } from "vitest";

const ROW_TIMEOUT = 15_000;
const STOP_PHASES = ["CommandPhase", "NewBattlePhase", "GameOverPhase"] as const;
// One free slot, so a gifted or caught Pokemon joins without a release menu.
const defaultParty = [SpeciesId.SNORLAX, SpeciesId.GENGAR, SpeciesId.GYARADOS, SpeciesId.MACHAMP, SpeciesId.ALAKAZAM];

export interface PlaythroughSetup {
  party?: SpeciesId[];
  wave?: number;
  /** Runs before the run starts (overrides). */
  before?: (game: GameManager) => void;
  /** Runs once the encounter is initialised, before the options are shown. */
  after?: (game: GameManager) => void;
}

/**
 * Answer the current prompt. `tries` counts inputs made against this same phase and mode,
 * so a rejected answer moves on to a different one.
 */
function answer(game: GameManager, mode: UiMode, tries: number): void {
  const { ui, phaseManager } = game.scene;
  const handler = ui.getHandler();
  const press = (...buttons: Button[]) => buttons.forEach(button => ui.processInput(button));
  switch (mode) {
    case UiMode.PARTY:
      // A menu still open from the last try means that pick was refused: close it first.
      if ((handler as PartyUiHandler)["optionsMode"]) {
        press(Button.CANCEL);
        return;
      }
      // Every slot refused (nothing left to give): back out of the party screen.
      if (tries > 2 * game.scene.getPlayerParty().length) {
        press(Button.CANCEL);
        return;
      }
      handler.setCursor(tries % game.scene.getPlayerParty().length);
      press(Button.ACTION, Button.ACTION);
      return;
    case UiMode.OPTION_SELECT:
      if (tries > 0) {
        press(Button.DOWN);
      }
      press(Button.ACTION);
      return;
    case UiMode.CONFIRM:
      // Never switch out before a battle; anything else (skip rewards, etc.) is a yes.
      press(phaseManager.getCurrentPhase().is("CheckSwitchPhase") ? Button.CANCEL : Button.ACTION);
      return;
    case UiMode.LEARN_MOVE_BATCH:
      press(Button.CANCEL);
      if (ui.getMode() === UiMode.LEARN_MOVE_BATCH) {
        press(Button.RIGHT, Button.ACTION);
      }
      return;
    case UiMode.MODIFIER_SELECT:
    case UiMode.SUMMARY:
      press(Button.CANCEL);
      return;
    case UiMode.MESSAGE:
    case UiMode.ER_QUIZ:
    case UiMode.COLOSSEUM:
      press(Button.ACTION);
      return;
    default:
      // Shops and other screens: leave, or confirm when leaving is refused.
      press(tries % 2 === 0 ? Button.CANCEL : Button.ACTION);
  }
}

/**
 * @param optionIndex - 0-based index into the encounter's options
 * @returns nothing; throws with the reason when the option does not reach a battle or the next wave
 */
export async function playEncounterOption(
  phaserGame: Phaser.Game,
  type: MysteryEncounterType,
  optionIndex: number,
  setup: PlaythroughSetup = {},
): Promise<void> {
  // One GameManager per row, several rows per test.
  clearInterval(PromptHandler.runInterval);
  PromptHandler.runInterval = undefined;
  const game = new GameManager(phaserGame);
  const scene = game.scene;
  game.override
    .mysteryEncounterChance(100)
    .startingWave(setup.wave ?? 45)
    .startingLevel(100);
  setup.before?.(game);
  game.settings.battleStyle(BattleStyle.SET);
  vi.spyOn(scene, "playSoundWithoutBgm").mockImplementation(
    () => ({ totalDuration: 1, destroy: () => null, on: () => null, once: () => null }) as any,
  );

  // Presentation only, and headless the tweens never finish.
  vi.spyOn(BattleAnim.prototype, "play").mockImplementation((_onSubstitute, callback) => callback?.());

  await game.runToMysteryEncounter(type, setup.party ?? defaultParty);
  game.promptHandler.clearPrompts();
  scene.money = 1_000_000;
  setup.after?.(game);

  const interceptor = game.phaseInterceptor;
  interceptor.clearLogs();
  let lastPhase: unknown;
  let lastMode: UiMode | undefined;
  let tries = 0;
  let selectors = 0;
  let selectorPhase: unknown;
  let problem: string | undefined;
  const where = () => `phase ${scene.phaseManager.getCurrentPhase().phaseName}, UI ${UiMode[scene.ui.getMode()]}`;

  const pump = setInterval(() => {
    try {
      const phase = scene.phaseManager.getCurrentPhase();
      const mode = scene.ui.getMode();
      const handler = scene.ui.getHandler();
      if (!handler.active || (STOP_PHASES as readonly string[]).includes(phase.phaseName)) {
        return;
      }
      tries = phase === lastPhase && mode === lastMode ? tries + 1 : 0;
      lastPhase = phase;
      lastMode = mode;
      if (mode !== UiMode.MYSTERY_ENCOUNTER) {
        answer(game, mode, tries);
        return;
      }
      if (phase.phaseName !== "MysteryEncounterPhase") {
        return;
      }
      if (phase !== selectorPhase) {
        selectorPhase = phase;
        selectors++;
      }
      const meHandler = handler as MysteryEncounterUiHandler;
      const count = meHandler["encounterOptions"].length;
      if (selectors === 1 && count !== allMysteryEncounters[type].options.length) {
        problem = `the screen offers ${count} options, so the table misses some`;
        return;
      }
      // Follow-up menus: the last option is the way out (flee, stop, leave).
      const pick = selectors === 1 ? optionIndex : count - 1 - (tries % count);
      meHandler.unblockInput();
      meHandler.setCursor(pick);
      if (!scene.ui.processInput(Button.ACTION) && selectors === 1 && tries === 0) {
        problem = "the option is disabled or refused";
      }
    } catch (error) {
      problem = `${error instanceof Error ? error.stack : error}`;
    }
  }, 10);
  const rejections: unknown[] = [];
  const onRejection = (reason: unknown) => rejections.push(reason);
  process.on("unhandledRejection", onRejection);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let watch: ReturnType<typeof setInterval> | undefined;
  try {
    const reached = await Promise.race([
      interceptor.toFirst(STOP_PHASES),
      new Promise<never>((_, reject) => {
        const fail = (why: string) => reject(new Error(`${why} (${where()}; ran ${interceptor.log.join(" > ")})`));
        timer = setTimeout(() => fail("hung"), ROW_TIMEOUT);
        watch = setInterval(() => problem && fail(problem), 20);
      }),
    ]);
    const ran = interceptor.log;
    const fail = (why: string) => {
      throw new Error(`${why} (ran ${ran.join(" > ")})`);
    };
    if (rejections.length > 0) {
      fail(`threw: ${rejections.map(r => (r instanceof Error ? r.stack : String(r))).join("\n")}`);
    }
    if (reached === "GameOverPhase") {
      fail("ended in a game over");
    }
    if (reached === "CommandPhase") {
      // Fun And Games starts its minigame without a battle phase. Every other encounter that drops
      // into a command menu without one has lost its "leave" call.
      if (!ran.includes("MysteryEncounterBattlePhase") && type !== MysteryEncounterType.FUN_AND_GAMES) {
        fail("fell through to a command menu without the encounter starting a battle");
      }
      if (!scene.getEnemyField().some(p => !p.isFainted())) {
        fail("reached a command menu with no enemy");
      }
    } else if (!ran.includes("PostMysteryEncounterPhase")) {
      fail("started the next wave without finishing the encounter");
    }
  } catch (error) {
    // Let the abandoned interceptor loop finish so it cannot drive the next row's phases.
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue({
      phaseName: "GameOverPhase",
      is: () => false,
    } as any);
    interceptor["state"] = "idling";
    await new Promise(resolve => setTimeout(resolve, 200));
    vi.mocked(scene.phaseManager.getCurrentPhase).mockRestore();
    throw error;
  } finally {
    clearInterval(pump);
    clearInterval(watch);
    clearTimeout(timer);
    process.off("unhandledRejection", onRejection);
  }
}
