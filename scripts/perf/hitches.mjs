// Find long busy stretches (hitches) in a .cpuprofile and show which functions they spend time in (inclusive).
// Usage: node scripts/perf/hitches.mjs <file.cpuprofile> [minMs=40] [top=25]
import fs from "node:fs";
const [file, minArg, topArg] = process.argv.slice(2);
const minMs = Number(minArg ?? 40);
const top = Number(topArg ?? 25);
const prof = JSON.parse(fs.readFileSync(file, "utf8"));
const byId = new Map(prof.nodes.map(n => [n.id, n]));
const parent = new Map();
for (const n of prof.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const label = n => {
  const cf = n.callFrame;
  return `${cf.functionName || "(anon)"} ${cf.url.replace(/^.*\/src\//, "src/").replace(/^.*node_modules\//, "nm/").replace(/\?.*$/, "")}:${cf.lineNumber + 1}`;
};
let t = 0;
const samples = prof.samples.map((id, i) => ((t += prof.timeDeltas[i]), { id, t: t / 1000 }));
const idle = id => ["(idle)", "(program)", "(root)"].includes(byId.get(id).callFrame.functionName);
// group consecutive non-idle samples (gap < 2ms) into stretches
const stretches = [];
let cur = null;
for (const s of samples) {
  if (idle(s.id)) { if (cur && s.t - cur.end > 2) { stretches.push(cur); cur = null; } continue; }
  if (!cur) cur = { start: s.t, end: s.t, ids: [] };
  cur.end = s.t; cur.ids.push(s.id);
}
if (cur) stretches.push(cur);
const long = stretches.filter(s => s.end - s.start >= minMs);
console.log(`${long.length} stretches >= ${minMs}ms, total ${long.reduce((a, s) => a + s.end - s.start, 0).toFixed(0)}ms; longest ${Math.max(0, ...long.map(s => s.end - s.start)).toFixed(0)}ms`);
const incl = new Map();
let total = 0;
for (const s of long) for (const id of s.ids) {
  total++;
  const seen = new Set();
  for (let n = id; n != null; n = parent.get(n)) {
    const l = label(byId.get(n));
    if (!seen.has(l)) { seen.add(l); incl.set(l, (incl.get(l) ?? 0) + 1); }
  }
}
for (const [l, c] of [...incl].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`${((100 * c) / total).toFixed(1)}%  ${l}`);
