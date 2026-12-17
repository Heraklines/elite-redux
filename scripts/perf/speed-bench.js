// @ts-nocheck: dev-only perf tooling run by hand with node or pasted into the page, not shipped.
// Speed-order microbenchmark (run by triple-profile.mjs --bench, or paste at an idle command prompt of a dev triple battle).
// Do not use on a save, in co-op, or with Moody, Endless or custom effects.
// biome-ignore lint/nursery/noFloatingPromises: page.evaluate awaits this expression value
(async (iterations = 1000) => {
  const scene = globalThis.dev?.scene;
  const battle = scene?.currentBattle;
  const mons = scene?.getField(true);
  if (
    !battle
    || mons?.length !== 6
    || new Set(mons).size !== 6
    || mons.filter(p => p.isPlayer()).length !== 3
    || scene.turnCommandManager.setOrder
    || battle.turn <= battle.erQuashUntilTurn
    || !Number.isInteger(iterations)
    || iterations < 1
  ) {
    throw new Error("Need an idle 3v3 with ordinary speed ordering and positive iterations");
  }
  const pm = scene.phaseManager;
  // PostSummonPhasePriorityQueue extends PokemonPhasePriorityQueue. Instantiate
  // only its parent, whose reorder is identical to PokemonPriorityQueue's.
  const post = pm.dynamicQueueManager.dynamicPhaseMap.get("PostSummonPhase");
  const Queue = Object.getPrototypeOf(post.constructor);
  if (!/^_?PokemonPhasePriorityQueue$/.test(Queue.name)) {
    throw new Error("Unexpected dev queue hierarchy");
  }
  const SPD = 5;
  const snapshot = () =>
    JSON.stringify([
      battle.turn,
      battle.battleSeedState,
      scene.rngOffset,
      scene.rngSeedOverride,
      pm.getQueuedPhaseNames(),
      scene
        .getField(true)
        .map(p => [p.id, p.hp, p.status?.effect, p.getStatStages(), p.summonData.tags.map(t => t.tagType)]),
    ]);
  const before = snapshot();
  function check() {
    if (
      battle !== scene.currentBattle
      || before !== snapshot()
      || !scene.getField(true).every((p, i) => p === mons[i])
    ) {
      throw new Error("Battle changed, discard run");
    }
  }
  const eligible = "n/a";
  function drain() {
    const q = new Queue();
    for (const p of scene.getField(true)) {
      q.push(p);
    }
    let order = 0;
    for (let i = 0; i < 6; i++) {
      order = order * 10 + q.pop().getBattlerIndex() + 1;
    }
    if (!q.isEmpty()) {
      throw new Error("Incomplete drain");
    }
    return order;
  }
  const order = drain();
  if ([...String(order)].sort().join("") !== "123456") {
    throw new Error("Wrong field slots");
  }
  const speeds = mons.map(p => p.getEffectiveStat(SPD));
  const sources = mons.map(p => p.getActiveAbilitySources().length);
  if (!speeds.every(s => Number.isFinite(s) && s > 0) || !sources.some(Boolean)) {
    throw new Error("Empty reads");
  }
  console.log({ eligible, orderSlotsPlusOne: order, speeds, sources, turn: battle.turn });
  const rows = [];
  async function measure(name, fn, expected, calls) {
    const run = () => {
      if (fn() !== expected) {
        throw new Error(name + " changed during benchmark");
      }
    };
    for (let i = 0; i < 5; i++) {
      run();
    }
    let ms = 0;
    for (let i = 0; i < iterations; ) {
      await new Promise(resolve => setTimeout(resolve, 0));
      check();
      const start = performance.now();
      do {
        run();
        i++;
      } while (i < iterations && performance.now() - start < 30);
      ms += performance.now() - start;
      check();
    }
    if (!(ms > 0)) {
      throw new Error("Missing timings");
    }
    rows.push({ name, iterations, ms, msPerBatch: ms / iterations, usPerCall: (ms * 1000) / iterations / calls });
  }
  await measure("six-pop drain", drain, order, 1);
  await measure("effective SPD", () => mons.every((p, i) => p.getEffectiveStat(SPD) === speeds[i]), true, 6);
  await measure(
    "active sources",
    () => mons.every((p, i) => p.getActiveAbilitySources().length === sources[i]),
    true,
    6,
  );
  console.table(rows);
  return rows;
})();
