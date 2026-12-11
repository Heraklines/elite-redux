#!/usr/bin/env node
// Pure-Node (zero deps) sync script: mirrors Heraklines/er-assets -> Cloudflare R2 via er-assets-sync Worker.
// Usage:
//   ER_ASSETS_SYNC_URL=... ER_ASSETS_SYNC_SECRET=... node sync-er-assets-r2.mjs --full <dir> [--concurrency 48] [--prune]
//   ER_ASSETS_SYNC_URL=... ER_ASSETS_SYNC_SECRET=... node sync-er-assets-r2.mjs --delta <dir> --upload <listfile> [--delete <listfile>]
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const SYNC_URL = (process.env.ER_ASSETS_SYNC_URL || "").replace(/\/+$/, "");
const SYNC_SECRET = (process.env.ER_ASSETS_SYNC_SECRET || "").trim();
if (!SYNC_URL || !SYNC_SECRET) {
  console.error("Missing ER_ASSETS_SYNC_URL or ER_ASSETS_SYNC_SECRET");
  process.exit(1);
}

const MIME = {
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const MUTABLE_KEYS = new Set([
  "usage-tiers.json",
  "starter-colors.json",
  "exp-sprites.json",
  "biome-bgm-loop-points.json",
  "manifest.webmanifest",
  "images/items/custom/manifest.json",
]);

function contentTypeFor(key) {
  return MIME[path.extname(key).toLowerCase()] || "application/octet-stream";
}

function cacheControlFor(key) {
  return MUTABLE_KEYS.has(key) ? "public, max-age=300" : "public, max-age=31536000, immutable";
}

function shouldIgnore(rel) {
  const norm = rel.replace(/\\/g, "/");
  return (
    !norm
    || norm.startsWith(".git/")
    || norm === ".git"
    || norm.startsWith(".github/")
    || norm.startsWith("node_modules/")
    || norm.endsWith(".DS_Store")
  );
}

async function fetchWithRetry(url, init, attempts = 5) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, init);
      if (res.ok || (res.status >= 400 && res.status < 429 && res.status !== 408)) {
        return res;
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    if (i < attempts) {
      await new Promise(r => setTimeout(r, Math.min(8000, 300 * 2 ** (i - 1) + Math.random() * 200)));
    }
  }
  throw lastErr;
}

async function listRemote() {
  const map = new Map();
  let cursor = null;
  let pages = 0;
  do {
    const qs = new URLSearchParams({ limit: "1000" });
    if (cursor) {
      qs.set("cursor", cursor);
    }
    const res = await fetchWithRetry(`${SYNC_URL}/_list?${qs}`, {
      headers: { Authorization: `Bearer ${SYNC_SECRET}` },
    });
    if (!res.ok) {
      throw new Error(`List failed: HTTP ${res.status}`);
    }
    const data = await res.json();
    for (const o of data.objects || []) {
      map.set(o.key, { size: o.size, etag: String(o.etag || "").replace(/^"|"$/g, "") });
    }
    cursor = data.truncated ? data.cursor : null;
    pages++;
  } while (cursor);
  console.log(`Listed ${map.size} existing R2 object(s) in ${pages} page(s).`);
  return map;
}

async function walkDir(rootDir) {
  const out = [];
  async function walk(cur, prefix) {
    const entries = await fsp.readdir(cur, { withFileTypes: true });
    for (const ent of entries) {
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      if (shouldIgnore(rel)) {
        continue;
      }
      const abs = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        await walk(abs, rel);
      } else if (ent.isFile()) {
        out.push({ key: rel, abs });
      }
    }
  }
  await walk(rootDir, "");
  return out;
}

function encodeKeyPath(key) {
  return key.split("/").map(encodeURIComponent).join("/");
}

async function uploadOne(item, remoteMap) {
  const buf = await fsp.readFile(item.abs);
  if (remoteMap) {
    const rem = remoteMap.get(item.key);
    if (rem && rem.size === buf.byteLength) {
      const md5 = crypto.createHash("md5").update(buf).digest("hex");
      if (rem.etag === md5) {
        return "skipped";
      }
    }
  }
  const res = await fetchWithRetry(`${SYNC_URL}/obj/${encodeKeyPath(item.key)}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${SYNC_SECRET}`,
      "x-r2-content-type": contentTypeFor(item.key),
      "x-r2-cache-control": cacheControlFor(item.key),
      "content-type": "application/octet-stream",
    },
    body: buf,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`PUT ${item.key} -> HTTP ${res.status}: ${txt.slice(0, 120)}`);
  }
  return "uploaded";
}

async function deleteOne(key) {
  const res = await fetchWithRetry(`${SYNC_URL}/obj/${encodeKeyPath(key)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${SYNC_SECRET}` },
  });
  if (!res.ok) {
    throw new Error(`DELETE ${key} -> HTTP ${res.status}`);
  }
}

async function runPool(items, concurrency, fn, onTick) {
  let idx = 0;
  const failures = [];
  const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (true) {
      const i = idx++;
      if (i >= items.length) {
        break;
      }
      const item = items[i];
      try {
        const outcome = await fn(item);
        onTick(outcome);
      } catch (err) {
        failures.push({ item, error: String(err?.message || err) });
        onTick("failed");
      }
    }
  });
  await Promise.all(workers);
  return failures;
}

const args = process.argv.slice(2);
const flag = name => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const hasFlag = name => args.includes(name);
const concurrency = Number(flag("--concurrency")) || 48;

const t0 = Date.now();

if (hasFlag("--full")) {
  const dir = path.resolve(flag("--full"));
  const prune = hasFlag("--prune");
  const [remoteMap, files] = await Promise.all([listRemote(), walkDir(dir)]);
  console.log(`Syncing ${files.length} local file(s) from ${dir} (concurrency=${concurrency})...`);
  let done = 0;
  let uploaded = 0;
  let skipped = 0;
  let failed = 0;
  const failures = await runPool(
    files,
    concurrency,
    item => uploadOne(item, remoteMap),
    outcome => {
      done++;
      if (outcome === "uploaded") {
        uploaded++;
      } else if (outcome === "skipped") {
        skipped++;
      } else {
        failed++;
      }
      if (done % 2500 === 0 || done === files.length) {
        const secs = Math.max(0.1, (Date.now() - t0) / 1000);
        const rate = done / secs;
        const eta = Math.round((files.length - done) / Math.max(0.1, rate));
        console.log(
          `[${done}/${files.length}] uploaded=${uploaded} skipped=${skipped} failed=${failed} (${rate.toFixed(0)}/s, ETA ${eta}s)`,
        );
      }
    },
  );
  if (prune && failures.length === 0) {
    const localKeys = new Set(files.map(f => f.key));
    const toDelete = [...remoteMap.keys()].filter(k => !localKeys.has(k));
    if (toDelete.length > 0) {
      console.log(`Pruning ${toDelete.length} stale R2 object(s)...`);
      const delFails = await runPool(
        toDelete,
        Math.min(24, concurrency),
        k => deleteOne(k),
        () => {},
      );
      if (delFails.length > 0) {
        failures.push(...delFails);
      }
    }
  }
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`Done in ${elapsed}s: uploaded=${uploaded}, skipped=${skipped}, failed=${failures.length}`);
  if (failures.length > 0) {
    console.error("First 10 failures:", failures.slice(0, 10));
    process.exit(1);
  }
} else if (hasFlag("--delta")) {
  const dir = path.resolve(flag("--delta"));
  const upFile = flag("--upload");
  const delFile = flag("--delete");
  const readLines = p =>
    p && fs.existsSync(p)
      ? fs
          .readFileSync(p, "utf8")
          .split(/\r?\n/)
          .map(s => s.trim().replace(/\\/g, "/"))
          .filter(s => s && !shouldIgnore(s))
      : [];
  const upKeys = [...new Set(readLines(upFile))];
  const delKeys = [...new Set(readLines(delFile))];
  const upItems = upKeys
    .map(key => ({ key, abs: path.join(dir, key) }))
    .filter(item => fs.existsSync(item.abs) && fs.statSync(item.abs).isFile());
  console.log(`Delta sync: ${upItems.length} upload(s), ${delKeys.length} delete(s) (concurrency=${concurrency})`);
  let uploaded = 0;
  const failures = [];
  if (upItems.length > 0) {
    failures.push(
      ...(await runPool(
        upItems,
        Math.min(concurrency, upItems.length),
        item => uploadOne(item, null),
        o => {
          if (o === "uploaded") {
            uploaded++;
          }
        },
      )),
    );
  }
  let deleted = 0;
  if (delKeys.length > 0) {
    failures.push(
      ...(await runPool(
        delKeys,
        Math.min(24, delKeys.length),
        key => deleteOne(key),
        o => {
          if (o !== "failed") {
            deleted++;
          }
        },
      )),
    );
  }
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`Delta done in ${elapsed}s: uploaded=${uploaded}, deleted=${deleted}, failed=${failures.length}`);
  if (failures.length > 0) {
    console.error("First 10 failures:", failures.slice(0, 10));
    process.exit(1);
  }
} else {
  console.error("Pass --full <dir> or --delta <dir>");
  process.exit(1);
}
