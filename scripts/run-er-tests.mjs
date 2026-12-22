// SPDX-FileCopyrightText: 2024-2026 Pagefault Games
// SPDX-License-Identifier: AGPL-3.0-only

// Runs the Elite Redux tests the co-op workflows do not cover, and fails on any failure that is not
// listed in test/er-known-failures.txt.
//
//   ER_SCENARIO=1 node scripts/run-er-tests.mjs --shard=1/8
//   ER_SCENARIO=1 node scripts/run-er-tests.mjs test/tests/elite-redux/er-pokedex-overrides.test.ts
//
// The decomp proof folders (B01-B18, precedents, harness, ai, engine-query) are left out: their battle
// sweeps run for many minutes each and exhaust the heap. The top-level decomp tests still run.

import { spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { relative } from "node:path";

const REPORT = "test-results/er-report.json";
const KNOWN = "test/er-known-failures.txt";

const args = process.argv.slice(2);
const files = args.some(arg => !arg.startsWith("-")) ? [] : ["test/tests/elite-redux/", "test/data/elite-redux/"];

// A crashed run must not pass on the previous run's report.
rmSync(REPORT, { force: true });
const run = spawnSync(
  process.execPath,
  [
    "node_modules/vitest/vitest.mjs",
    "run",
    ...files,
    "--exclude=**/elite-redux/coop/**",
    "--exclude=**/elite-redux/showdown/**",
    "--exclude=**/*triple*",
    "--exclude=**/elite-redux/tools/**",
    "--exclude=**/elite-redux/decomp/*/**",
    "--silent=true",
    "--reporter=dot",
    "--reporter=json",
    `--outputFile.json=${REPORT}`,
    ...args,
  ],
  { stdio: "inherit" },
);

let report;
try {
  report = JSON.parse(readFileSync(REPORT, "utf8"));
} catch {
  console.error(`No test report: vitest stopped early (exit ${run.status ?? run.signal}).`);
  process.exit(1);
}

const failures = [];
for (const file of report.testResults) {
  const name = relative(process.cwd(), file.name).replaceAll("\\", "/");
  const failed = file.assertionResults.filter(test => test.status === "failed");
  failures.push(...failed.map(test => `${name} :: ${test.fullName}`));
  // An import or hook error fails the file without failing any one test.
  if (file.status === "failed" && failed.length === 0) {
    failures.push(`${name} :: (file)`);
  }
}

const known = new Set(readFileSync(KNOWN, "utf8").split(/\r?\n/));
const unexpected = failures.filter(failure => !known.has(failure));
console.log(`\n${failures.length - unexpected.length} known failure(s), ${unexpected.length} new.`);
for (const failure of unexpected) {
  console.log(`NEW ${failure}`);
}
const crashed = run.status !== 0 && failures.length === 0;
process.exit(unexpected.length > 0 || crashed || report.numTotalTests === 0 ? 1 : 0);
