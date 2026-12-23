// SPDX-FileCopyrightText: 2024-2026 Pagefault Games
// SPDX-License-Identifier: AGPL-3.0-only

// Runs the Elite Redux tests the co-op workflows do not cover, and fails on any failure that is not
// listed in test/er-known-failures.txt. A crash, an unhandled error or a run without tests always fails.
//
//   node scripts/run-er-tests.mjs --shard=1/8
//   node scripts/run-er-tests.mjs test/tests/elite-redux/er-pokedex-overrides.test.ts
//
// The decomp proof folders (B01-B18, precedents, harness, ai, engine-query) are left out: their battle
// sweeps run for many minutes each and exhaust the heap. The top-level decomp tests still run.

import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { parseCLI, startVitest } from "vitest/node";

const KNOWN = "test/er-known-failures.txt";

// Without this the gated suites skip themselves and the run looks clean.
process.env.ER_SCENARIO ??= "1";

const { filter, options } = parseCLI([
  "vitest",
  "run",
  "--exclude=**/elite-redux/coop/**",
  "--exclude=**/elite-redux/showdown/**",
  "--exclude=**/*triple*",
  "--exclude=**/elite-redux/tools/**",
  "--exclude=**/elite-redux/decomp/*/**",
  "--silent=true",
  "--reporter=dot",
  ...process.argv.slice(2),
]);
const files = filter.length > 0 ? filter : ["test/tests/elite-redux/", "test/data/elite-redux/"];

const vitest = await startVitest("test", files, { ...options, watch: false });

const failures = [];
let ran = 0;
for (const module of vitest.state.getTestModules()) {
  const name = relative(process.cwd(), module.moduleId).replaceAll("\\", "/");
  for (const test of module.children.allTests()) {
    const { state } = test.result();
    ran += state === "passed" || state === "failed" ? 1 : 0;
    if (state === "failed") {
      failures.push(`${name} :: ${test.fullName.replaceAll(" > ", " ")}`);
    }
  }
  // An import or hook error skips tests without failing any one of them.
  if (module.errors().length > 0 || [...module.children.allSuites()].some(suite => suite.errors().length > 0)) {
    failures.push(`${name} :: (file)`);
  }
}
const crashes = vitest.state.getUnhandledErrors();
await vitest.close();

const known = new Set(readFileSync(KNOWN, "utf8").replaceAll(" > ", " ").split(/\r?\n/));
const unexpected = failures.filter(failure => !known.has(failure));
console.log(`\n${ran} ran, ${failures.length - unexpected.length} known failure(s), ${unexpected.length} new.`);
for (const failure of unexpected) {
  console.log(`NEW ${failure}`);
}
if (crashes.length > 0) {
  console.log(`${crashes.length} crash(es) or unhandled error(s), listed above.`);
}
process.exit(unexpected.length > 0 || crashes.length > 0 || ran === 0 ? 1 : 0);
