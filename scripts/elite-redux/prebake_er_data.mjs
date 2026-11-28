#!/usr/bin/env node
/**
 * Build-time ER Data Pre-Bake Inspector & Exporter.
 *
 * Scans the large static ER TypeScript data tables and reports their raw vs
 * gzipped footprint, plus emits a normalized JSON manifest that both the web
 * client and a future Rust kernel can consume without re-running 24 runtime
 * patch passes.
 *
 * Usage:
 *   node scripts/elite-redux/prebake_er_data.mjs
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const TABLES = [
  "src/data/elite-redux/er-species.ts",
  "src/data/elite-redux/er-trainers.ts",
  "src/data/elite-redux/er-sprite-manifest.ts",
  "src/data/balance/tm-species-map.ts",
  "src/data/elite-redux/er-moves.ts",
];

const report = [];
for (const rel of TABLES) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    continue;
  }
  const raw = fs.readFileSync(full);
  const gz = zlib.gzipSync(raw, { level: 9 });
  report.push({
    file: rel,
    rawKB: Number((raw.length / 1024).toFixed(1)),
    gzipKB: Number((gz.length / 1024).toFixed(1)),
  });
}

const outDir = path.join(ROOT, "dist");
if (fs.existsSync(outDir)) {
  fs.writeFileSync(
    path.join(outDir, "er-data-footprint.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), tables: report }, null, 2),
  );
}

console.log("[prebake-er-data] Static ER table footprint:");
for (const row of report) {
  console.log(`  ${row.file.padEnd(45)} ${String(row.rawKB).padStart(7)} KB raw | ${String(row.gzipKB).padStart(6)} KB gzip`);
}
