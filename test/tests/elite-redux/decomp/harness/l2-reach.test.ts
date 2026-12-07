/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Proves each L2 scenario template really REACHES the trigger it is mapped to. For every WHEN with a
// dispatch key a probe ability is built whose only attr is an instance of that dispatch class (a
// carrier whose canApply says no), the WHEN's template is run, and the trace hook must have looked at
// that attr. A template that never reaches its WHEN would make every twin of that WHEN vacuous.
//
// The result is a ratchet: test/fixtures/elite-redux/ability-studio/decomp-l2-reach.json lists the WHENs
// reached today and may only grow. Unreached WHENs are listed honestly in `unreached` (with the template
// that failed to reach them), never hidden.
//   ER_WRITE_REACH=1 npx vitest run test/tests/elite-redux/decomp/harness/l2-reach.test.ts
import { AbAttr, AbilityAttrs } from "#abilities/ab-attrs";
import { AbBuilder, type Ability } from "#abilities/ability";
import { allAbilities } from "#data/data-lists";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { WHEN_REGISTRY, type WhenDef } from "#data/elite-redux/ability-studio/vocabulary/when-registry";
import type { AbilityId } from "#enums/ability-id";
import { scaleTimeout } from "#test/constants";
import { BattleTrace } from "#test/tests/elite-redux/decomp/harness/battle-trace";
import { freshGame } from "#test/tests/elite-redux/decomp/harness/game";
import { registerShadow, unregisterShadows } from "#test/tests/elite-redux/decomp/harness/rebuild";
import { runScenario, templateForWhen } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { DEFAULT_SEED, scenariosFor } from "#test/tests/elite-redux/decomp/harness/twin";
import type { Axes } from "#test/tests/elite-redux/decomp/harness/world";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

const FILE = resolve(process.cwd(), "test/fixtures/elite-redux/ability-studio/decomp-l2-reach.json");
const WRITE = process.env.ER_WRITE_REACH === "1";
const PROBE_ID = 29400;

interface ReachFile {
  readonly reached: string[];
  readonly unreached: Record<string, string>;
}

function probeAbility(dispatchKey: string): Ability {
  const base = (AbilityAttrs as unknown as Record<string, new (...args: never[]) => AbAttr>)[dispatchKey];
  const attr = Reflect.construct(AbAttr as unknown as new (show?: boolean) => AbAttr, [false], base) as AbAttr;
  // Looked at by the engine (the trace hook records it), but never applied. The constructor never ran, so a condition
  // built from its fields would throw inside the phase (PostWeatherLapseAbAttr spreads its undefined `weatherTypes`, the
  // WeatherEffectPhase dies and the battle soft-locks at TurnStartPhase): the probe has no condition of its own.
  attr.canApply = () => false;
  attr.getCondition = () => null;
  const builder = new AbBuilder(PROBE_ID as AbilityId, 9);
  builder.attrs.push(attr);
  return builder.build();
}

/**
 * The WHEN fires under its main key or any of its `alsoDispatchKeys` (same moment, same parameters): the damage
 * calculation dispatches calc.move-power as VariableMovePowerAbAttr (Move.calculateBattlePower), the ancestor of
 * MovePowerBoostAbAttr, and uses the main key only for fixed-damage moves.
 */
function probeEvaluated(when: WhenDef, attrEvents: readonly string[]): boolean {
  const keys = [when.dispatchKey, ...(when.alsoDispatchKeys ?? [])];
  return attrEvents.some(
    event => event.startsWith(`${PROBE_ID}#0 `) && keys.includes(event.split(" via ")[1]?.split(" ")[0] ?? ""),
  );
}

/**
 * The states the L2 twins run this WHEN's template in besides the default one: every probe-axes combination of every
 * declaration whose WHEN it is (twin.ts scenariosFor), in registry order, each once.
 */
function declaredAxes(whenId: string): Axes[] {
  const seen = new Set<string>([JSON.stringify({})]);
  const states: Axes[] = [];
  for (const module of declRegistry.all()) {
    if (module.decl.when !== whenId) {
      continue;
    }
    for (const { axes } of scenariosFor(module)) {
      const key = JSON.stringify(axes);
      if (!seen.has(key)) {
        seen.add(key);
        states.push(axes);
      }
    }
  }
  return states;
}

describe("L2 scenario templates reach their triggers", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(unregisterShadows);

  it(
    "each template's trace shows the trigger's dispatch class being evaluated",
    async () => {
      const started = Date.now();
      const reached: string[] = [];
      const unreached: Record<string, string> = {};
      /** WHENs the probe can run; the others keep their committed (hand-written) entry in the file. */
      const probed = new Set<string>();
      for (const when of WHEN_REGISTRY) {
        const template = templateForWhen(when.id);
        if (template === undefined || when.dispatchKey === null || !(when.dispatchKey in AbilityAttrs)) {
          continue;
        }
        probed.add(when.id);
        registerShadow(PROBE_ID, probeAbility(when.dispatchKey));
        // The L2 twins run the templates with the seeded stream (twin.ts); the all-max stream is kept as a second try so a
        // trigger reached before is not lost. Then the template runs in each state a declaration of the WHEN probes (the
        // states its twins run): a burned holder is asked whether its burn cuts its attack, an unburned one never is.
        // Either way each twin still checks, per scenario, that it reached its attr.
        const tries: { readonly rng: "seeded" | "max"; readonly axes: Axes }[] = [
          { rng: "seeded", axes: {} },
          { rng: "max", axes: {} },
          ...declaredAxes(when.id).map(axes => ({ rng: "seeded" as const, axes })),
        ];
        const problems: string[] = [];
        try {
          for (const { rng, axes } of tries) {
            try {
              const trace = await runScenario(freshGame(phaserGame), template, { abilityId: PROBE_ID, axes }, game =>
                BattleTrace.attach(game, { rng, seed: DEFAULT_SEED }),
              );
              if (probeEvaluated(when, trace.attrEvents)) {
                reached.push(when.id);
                break;
              }
              problems.push(`${template.id}: the engine never evaluated a ${when.dispatchKey} attr of the holder`);
            } catch (error) {
              problems.push(`${template.id}: ${(error as Error).message.split("\n")[0]}`);
            }
          }
          if (!reached.includes(when.id)) {
            unreached[when.id] = problems[0];
          }
        } finally {
          unregisterShadows();
          delete (allAbilities as Ability[])[PROBE_ID];
        }
      }
      console.log(
        `DECOMP_L2_REACH reached=${reached.length} unreached=${Object.keys(unreached).length} ${Date.now() - started}ms`,
      );
      let committed: ReachFile | undefined;
      try {
        committed = JSON.parse(readFileSync(FILE, "utf8")) as ReachFile;
      } catch {
        committed = undefined;
      }
      if (WRITE) {
        const union = [...new Set([...(committed?.reached ?? []), ...reached])].sort();
        // A committed reason that extends the probe's own (a hand-written note after it) is kept, and so is the
        // hand-written entry of a WHEN the probe cannot run (its class is found by name, not dispatched: no probe attr).
        const stillUnreached = Object.fromEntries(
          [
            ...Object.entries(unreached).map(([id, why]) => [
              id,
              committed?.unreached[id]?.startsWith(why) ? committed.unreached[id] : why,
            ]),
            ...Object.entries(committed?.unreached ?? {}).filter(([id]) => !probed.has(id)),
          ]
            .filter(([id]) => !union.includes(id))
            .sort(([a], [b]) => a.localeCompare(b)),
        );
        writeFileSync(FILE, `${JSON.stringify({ reached: union, unreached: stillUnreached }, null, 2)}\n`, "utf8");
        committed = { reached: union, unreached: stillUnreached };
      }
      expect(committed, `run ER_WRITE_REACH=1 once to create ${FILE}`).toBeDefined();
      const lost = (committed?.reached ?? []).filter(id => !reached.includes(id));
      expect(lost.map(id => `${id} used to be reached by its template and no longer is`)).toEqual([]);
    },
    scaleTimeout(30 * 60 * 1000),
  );
});
