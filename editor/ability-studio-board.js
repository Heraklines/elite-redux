/*
 * Ability Studio: the turn board. The moments of a battle are columns in turn order (Enter battle … Always on, from
 * the vocabulary's `station`); every rule is a card in the column of its moment, empty moments are quiet slots. Under
 * the board the effect palette (every block, by category, searchable, plus the rules of other abilities) is dragged or
 * clicked onto the board: the columns that can take the effect glow, the others dim and say why (S.placements, which
 * asks composition-builder.js and the save path). The inspector (the side panel's Rule view) shows the selected rule as
 * one sentence and every setting as a real control. "Try it" plays a turn for a chosen situation: a playhead sweeps
 * across the columns and the rules that fire light up (S.evalRule).
 *
 * Renders into `.stage` (S.dirs.B) and the palette dock (one persistent element, so its search and scroll survive the
 * re-renders); everything is scoped under the studio root `.ers`. Motion lives in ability-studio-board.css and is off
 * under prefers-reduced-motion.
 */
(() => {
  function install(S, env) {
    const D = S.D;
    const { esc, state, WHEN, TYPES, STATUS, STAT, STATN, nice } = S;
    const root = S.root;
    const $ = (s, r = root) => r.querySelector(s);
    const $$ = (s, r = root) => [...r.querySelectorAll(s)];
    const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const BUSY = "Apply or discard the AI draft first.";

    /* ================= icons ================= */
    const svg = (d, w = 16) =>
      `<svg class="ic" viewBox="0 0 16 16" width="${w}" height="${w}" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const P = {
      enter: "M2 8h8M7 5l3 3-3 3M11 2.5h2.5v11H11",
      start: "M2 12.5h12M4.5 12.5a3.5 3.5 0 017 0M8 3.5v2M3.5 6.5l1.2 1.2M12.5 6.5l-1.2 1.2",
      use: "M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z",
      calc: "M3.5 2.5h9v11h-9zM5.5 5h5M5.5 8.2h1M9.5 8.2h1M5.5 11h1M9.5 11h1",
      land: "M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.4 3.4l2.1 2.1M10.5 10.5l2.1 2.1M12.6 3.4l-2.1 2.1M5.5 10.5l-2.1 2.1",
      ko: "M8 2a6 6 0 100 12A6 6 0 008 2zM5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8",
      end: "M12.5 10A5.5 5.5 0 016 3.5a5.5 5.5 0 106.5 6.5z",
      leave: "M6 8h8M11 5l3 3-3 3M5 2.5H2.5v11H5",
      any: "M5 5.5a2.5 2.5 0 100 5c2 0 4-5 6-5a2.5 2.5 0 110 5c-2 0-4-5-6-5z",
      play: "M5 3l8 5-8 5z",
      stop: "M4 4h8v8H4z",
      plus: "M8 3v10M3 8h10",
      lock: "M4.5 7.5h7v6h-7zM6 7.5V5.5a2 2 0 014 0v2",
      search: "M7 11.6A4.6 4.6 0 107 2.4a4.6 4.6 0 000 9.2zM10.4 10.4L14 14",
      up: "M8 13V3M4 7l4-4 4 4",
      down: "M8 3v10M4 9l4 4 4-4",
      x: "M4 4l8 8M12 4l-8 8",
      chev: "M6 4l4 4-4 4",
      copy: "M5.5 5.5h7v8h-7zM3.5 10.5v-8h7",
      more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
      check: "M3 8.5l3 3 7-7",
    };
    const ic = (k, w) => svg(P[k] || P.any, w);
    /* The palette's categories (blocks.json `category`): colour and icon. */
    const CATS = [
      ["Stats", "#f5b942", "M5 13V3M2.5 5.5L5 3l2.5 2.5M11 3v10M8.5 10.5L11 13l2.5-2.5"],
      ["Status conditions", "#e85a9b", "M8 14c-2.5 0-4-1.7-4-4 0-3 4-4 3-8 2.5 1.5 5 4 5 8 0 2.3-1.5 4-4 4z"],
      ["Damage", "#ef5b5b", P.land],
      ["Healing", "#5fd07a", "M6 2.5h4v3.5h3.5v4H10v3.5H6V10H2.5V6H6z"],
      [
        "Weather & terrain",
        "#3fc6c0",
        "M5 6.5a3 3 0 115.7 1.3M4 13h7.5a2.5 2.5 0 000-5 3.5 3.5 0 00-6.7.8A2.1 2.1 0 004 13z",
      ],
      ["Types & immunities", "#5b8cff", "M8 1.8l5 2v4c0 3.2-2.3 5.4-5 6.4-2.7-1-5-3.2-5-6.4v-4z"],
      ["Moves", "#e8743b", P.use],
      ["Switching", "#2aa79b", "M2.5 5.5h9L9 3M13.5 10.5h-9L7 13"],
      ["Items", "#c79a5a", "M3.5 6h9l-1 8h-7zM6 6V4.5a2 2 0 014 0V6"],
      ["Form changes", "#a78bfa", "M3 5h9l-2-2M13 11H4l2 2"],
      ["Other", "#8b93a5", "M3.5 8h.01M8 8h.01M12.5 8h.01"],
    ];
    const CAT = Object.fromEntries(CATS.map(c => [c[0], c]));
    const catOf = b => CAT[b?.cat] || CAT.Other;

    /* ================= the moments of a turn ================= */
    const COLS = [
      ["enter", "Enter battle", "#2aa79b", "Enter"],
      ["start", "Turn starts", "#7c8db5", "Turn start"],
      ["use", "I use a move", "#e8743b", "Move"],
      ["calc", "Damage is worked out", "#ef5b5b", "Damage"],
      ["land", "A hit lands", "#5b8cff", "Hit"],
      ["ko", "Someone faints", "#a78bfa", "Faint"],
      ["end", "Turn ends", "#6f7fd6", "Turn end"],
      ["leave", "I leave", "#3fa1a8", "Leave"],
      ["any", "Always on", "#8b93a5", "Always"],
    ];
    const COL = Object.fromEntries(COLS.map(c => [c[0], c]));
    S.COLS = COLS;
    const stationOf = r => S.place(r).station;

    /* ================= values as effect tiles ================= */
    const SIGNED = /^[+-]\d+$/;
    const isStats = v =>
      String(v)
        .split(/,\s*/)
        .every(x => STAT[x]);
    const WEATHER = {
      SUNNY: ["☀", "Sun", "#f5b942"],
      "HARSH SUN": ["☀", "Harsh sun", "#f08a4b"],
      RAIN: ["☂", "Rain", "#5b8cff"],
      "HEAVY RAIN": ["☂", "Heavy rain", "#3d6fe0"],
      SANDSTORM: ["≋", "Sand", "#c2a01e"],
      HAIL: ["❄", "Hail", "#3dcef3"],
      SNOW: ["❄", "Snow", "#9fe3f5"],
      FOG: ["≈", "Fog", "#8b93a5"],
      "STRONG WINDS": ["≋", "Winds", "#81b9ef"],
    };
    const TERRAIN = { MISTY: "#ef70ef", ELECTRIC: "#fac000", GRASSY: "#3fa129", PSYCHIC: "#ef4179", TOXIC: "#9141cb" };
    /** Words for a yes/no "who" setting: Me / the foes (and the label for the segmented control). */
    const TARGET_BOOL = {
      "Self Target": ["Me", "Foes"],
      "Target the holder": ["Me", "Target"],
      "Target all opponents": ["All foes", "One foe"],
    };
    /** A setting's name without the typing instructions the generated labels carry ("(comma separated names)"):
     * [name, hint]. */
    const nameOf = p => {
      const full = String(p.dlabel || p.label);
      const m = /^(.*?)\s*\((.*)\)\s*$/.exec(full);
      const hint = m && !/comma separated|names?$/i.test(m[2]) ? m[2] : "";
      return [m ? m[1] : full, hint];
    };
    const shortLabel = p =>
      String(p.dlabel || p.label)
        .replace(/\s*\(.*$/, "")
        .replace(/\bmultiplier\b/i, "")
        .replace(/\s+\d+$/, "")
        .trim() || "value";
    const shown = (rule, p) => p.path !== rule.chanceParam && S.isSet(p) && !p.locked && !S.condShaped(rule, p);
    /** What a rule does, as tiles: stat arrows on their target, statuses, weather, multipliers, types, numbers. */
    function tilesOf(rule) {
      const ps = rule.params.filter(p => shown(rule, p) && p.value !== "Yes" && p.control !== "boolean");
      const who = rule.params.find(p => TARGET_BOOL[p.label] && p.control === "boolean");
      const target = who ? TARGET_BOOL[who.label][who.value === "Yes" ? 0 : 1].toLowerCase() : "";
      const out = [];
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        const v = String(p.value);
        const next = ps[i + 1];
        if (isStats(v) && next && SIGNED.test(next.value)) {
          const n = +next.value;
          v.split(/,\s*/).forEach(st =>
            out.push({
              cls: n > 0 ? "up" : "down",
              color: STAT[st],
              main: `${S.STATN[st]} ${n > 0 ? "▲" : "▼"}${Math.abs(n)}`,
              sub: target ? `on ${target === "me" ? "me" : target}` : "stat stage",
              path: next.path,
              tick: `${rule.uid}:${next.path}`,
            }),
          );
          i++;
          continue;
        }
        const parts = v.split(/,\s*/);
        const isTerrainParam = /terrain/i.test(`${p.path || ""} ${shortLabel(p)}`);
        if (isTerrainParam && parts.every(x => TERRAIN[x])) {
          parts.forEach(x => out.push({ cls: "wx", color: TERRAIN[x], main: nice(x), sub: "terrain", path: p.path }));
          continue;
        }
        if (parts.every(x => STATUS[x])) {
          parts.forEach(x =>
            out.push({
              cls: "st",
              color: STATUS[x][1],
              main: nice(x),
              badge: STATUS[x][0],
              sub: "status",
              path: p.path,
            }),
          );
          continue;
        }
        if (parts.every(x => WEATHER[x])) {
          parts.forEach(x =>
            out.push({
              cls: "wx",
              color: WEATHER[x][2],
              main: WEATHER[x][1],
              badge: WEATHER[x][0],
              sub: "weather",
              path: p.path,
            }),
          );
          continue;
        }
        if (parts.every(x => TERRAIN[x])) {
          parts.forEach(x => out.push({ cls: "wx", color: TERRAIN[x], main: nice(x), sub: "terrain", path: p.path }));
          continue;
        }
        if (parts.every(x => TYPES[x])) {
          parts.forEach(x =>
            out.push({ cls: "ty", color: TYPES[x], main: nice(x), sub: shortLabel(p).toLowerCase(), path: p.path }),
          );
          continue;
        }
        if (isStats(v)) {
          parts.forEach(x =>
            out.push({ cls: "stat", color: STAT[x], main: S.STATN[x], sub: shortLabel(p).toLowerCase(), path: p.path }),
          );
          continue;
        }
        if (/^[\d.]+x$/.test(v)) {
          out.push({
            cls: "mul",
            main: `×${+Number.parseFloat(v).toFixed(2)}`,
            // A bare "stat" or "value" caption under ×1.5 says nothing: it is the multiplier.
            sub: ["stat", "value"].includes(shortLabel(p).toLowerCase()) ? "multiplier" : shortLabel(p).toLowerCase(),
            path: p.path,
            tick: `${rule.uid}:${p.path}`,
          });
          continue;
        }
        if (/^[\d.]+%$/.test(v)) {
          out.push({
            cls: "pct",
            main: v,
            sub: shortLabel(p).toLowerCase(),
            path: p.path,
            tick: `${rule.uid}:${p.path}`,
          });
          continue;
        }
        if (/^\d+\/\d+/.test(v)) {
          out.push({
            cls: "frac",
            main: v.split(" ")[0],
            sub: v.split(" ").slice(1).join(" ") || shortLabel(p).toLowerCase(),
            path: p.path,
          });
          continue;
        }
        if (SIGNED.test(v) || /^-?\d+(\.\d+)?$/.test(v)) {
          out.push({
            cls: "num",
            main: v,
            sub: shortLabel(p).toLowerCase(),
            path: p.path,
            tick: `${rule.uid}:${p.path}`,
          });
          continue;
        }
        out.push({ cls: "word", main: nice(v).replace(/,\s*/g, ", "), sub: shortLabel(p).toLowerCase(), path: p.path });
      }
      return out;
    }
    const canEdit = p => p.editable && !p.locked && p.control !== "fixed";
    /* ---- dirty state: what changed since the ability was opened (value, card, lane, track node) ---- */
    const sbOrigRule = rule => {
      const a = S.realAb();
      return a && !a.isNew && a._origObj ? a._origObj.rules.find(r => r.uid === rule.uid) || "new" : null;
    };
    const sbParamDirty = (rule, p) => {
      const o = sbOrigRule(rule);
      return o === "new" || (!!o && o.params.find(x => x.path === p.path)?.value !== p.value);
    };
    const sbRuleDirty = rule => {
      const o = sbOrigRule(rule);
      return (
        o === "new"
        || (!!o
          && (stationOf(o) !== stationOf(rule)
            || JSON.stringify(o.conds) !== JSON.stringify(rule.conds)
            || rule.params.some(p => sbParamDirty(rule, p))))
      );
    };
    const tileHtml = (rule, t) => {
      const p = rule.params.find(x => x.path === t.path);
      const inner = `${t.badge ? `<i class="tl-b" style="background:${t.color}">${esc(t.badge)}</i>` : ""}<b${t.tick ? ` data-tick="${esc(t.tick)}"` : ""}>${esc(t.main)}</b> <small>${esc(t.sub)}</small>`;
      const style = t.color ? ` style="--tc:${t.color}"` : "";
      const dirty = p && sbOrigRule(rule) !== "new" && sbParamDirty(rule, p) ? " is-dirty" : "";
      return p && canEdit(p)
        ? `<button type="button" class="tl ${t.cls}${dirty}"${style} data-act="param" data-rule="${rule.uid}" data-path="${esc(p.path)}" data-tip="${esc(p.dlabel || p.label)}: click to change">${inner}</button>`
        : `<span class="tl ${t.cls}${dirty}"${style}${p ? ` data-tip="${esc(p.dlabel || p.label)}"` : ""}>${inner}</span>`;
    };
    /** The chance as a ring ("10%"); every-time rules show none. */
    const ring = (pct, size = 34, attrs = "") => {
      const r = size / 2 - 3;
      const c = 2 * Math.PI * r;
      return `<span class="ring" style="--rs:${size}px" ${attrs}><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="rg-bg"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="rg-fg" stroke-dasharray="${((pct / 100) * c).toFixed(2)} ${c.toFixed(2)}"/></svg><b>${Math.round(pct)}<small>%</small></b></span>`;
    };
    S.h.ring = ring;

    /** Why a rule fires or not in the situation being tried, in words. */
    const whyFire = (r, ev) =>
      ev.fire === "idle"
        ? "Not part of this situation"
        : ev.fire === "yes"
          ? "every time this happens"
          : ev.fire === "roll"
            ? `Fires ${r.chance}% of the time`
            : ev.fire === "no"
              ? `Skipped: ${r.conds
                  .filter((_n, k) => ev.conds[k] === false)
                  .map(n => S.h.nodeText(r, n))
                  .join("; ")}`
              : `Depends on ${
                  r.conds
                    .filter((_n, k) => ev.conds[k] == null)
                    .map(n => S.h.nodeText(r, n))
                    .join("; ") || "a built-in condition"
                }`;
    const STATUS_STEM = {
      BURN: "burn",
      PARALYSIS: "paraly",
      POISON: "poison",
      TOXIC: "toxic",
      SLEEP: "sleep",
      FREEZE: "fr",
    };
    /** The in-game text with the phrases that belong to `rule` marked (numbers, stats, statuses, its moment). */
    S.h.markText = (text, rule) => {
      const safe = esc(text);
      if (!rule || !text) {
        return safe;
      }
      const words = new Set();
      const add = w => {
        const s = String(w || "").toLowerCase();
        if (s.length > 1) {
          words.add(s);
        }
      };
      const vals = [
        ...rule.params.filter(p => S.isSet(p) && p.path !== rule.chanceParam).map(p => p.value),
        ...rule.conds.flatMap(n => Object.values(n.params || n.not?.params || {})),
      ];
      for (const v of vals) {
        for (const x of String(v).split(/,\s*/)) {
          if (STAT[x]) {
            add(STATN[x]);
          } else if (STATUS[x]) {
            add(STATUS_STEM[x]);
          } else if (TYPES[x]) {
            add(nice(x));
          } else if (/^[\d.]+%$/.test(x)) {
            add(x);
          } else if (/^[\d.]+x$/.test(x)) {
            add(`${Math.round(Math.abs(Number.parseFloat(x) - 1) * 100)}%`);
            add(x);
          } else if (/^[A-Z][A-Z _]{2,}$/.test(x) && !/^(NONE|ANY|YES|NO)$/.test(x)) {
            add(nice(x));
          }
        }
      }
      if (S.rolls(rule)) {
        add(`${rule.chance}%`);
      }
      S.followUps(rule).forEach(f => {
        add(`${f.pct}%`);
        add(f.what);
      });
      if (words.size === 0) {
        return safe;
      }
      // Only the rule's own values are marked: generic moment words ("damage", "hit") would light up unrelated text.
      const list = [...words].sort((x, y) => y.length - x.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      return safe.replace(new RegExp(`(?<![\\w])(${list.join("|")})`, "gi"), "<mark>$1</mark>");
    };
    /* ================= rule cards ================= */
    const plainOf = html =>
      String(html)
        .replace(/<[^>]*>/g, "")
        .replace(/\s+/g, " ")
        .trim();
    const flags = rule =>
      rule.params.filter(p => p.control === "boolean" && shown(rule, p) && p.value === "Yes" && !TARGET_BOOL[p.label]);
    function card(rule, i, problems, ev) {
      const b = S.block(rule);
      const cat = catOf(b);
      const ph = rule.building ? null : S.effectPhrase(rule, true);
      const tiles = rule.building ? [] : tilesOf(rule);
      const conds = rule.conds.length > 0 || rule.legacy;
      const fu = S.followUps(rule);
      const problem = problems[i + 1];
      const cls = [
        "card",
        state.sel === rule.uid ? "sel" : "",
        S.isNewRule(rule.uid) ? "isnew" : "",
        state.flash.has(rule.uid) ? "added" : "",
        ev ? `f-${ev.fire}` : "",
        problem ? "warn" : "",
        rule.building ? "building" : "",
        sbRuleDirty(rule) ? "is-dirty" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const bucket = S.h.bucketBadge(rule);
      const when = S.whenLabel(rule);
      return `<article class="${cls}" data-rule="${rule.uid}" data-row data-act="sel" tabindex="0" data-flip="r:${rule.uid}" style="--cc:${cat[1]}" aria-label="Rule ${i + 1}: ${esc(b.l)}">
  <div class="cd-top"><span class="cd-n num" aria-hidden="true">${i + 1}</span>${sbRuleDirty(rule) ? `<i class="bf-dirty-dot" data-tip="Changed since you opened it"></i>` : ""}<span class="kw">When</span><span class="cd-w">${esc(when)}</span>${bucket}${ev && ev.fire !== "idle" ? `<span class="cd-stamp" data-tip="${esc(whyFire(rule, ev))}">${S.h.fire(ev)}</span>` : ""}<button type="button" class="cd-m" data-act="rmenu" data-rule="${rule.uid}" aria-label="More for rule ${i + 1}" data-tip="Details, change when it runs, duplicate, remove">${ic("more", 16)}</button></div>
  ${conds ? `<div class="cd-if"><span class="kw">If</span><div class="cd-cl">${S.h.conds(rule, { noAdd: true, noDel: true, ev }).replace(/Pokemon/g, "Pokémon")}</div></div>` : ""}
  <div class="cd-do"><span class="kw">Do</span><div class="cd-plq"><img class="cd-art" src="${sbArt(b)}" alt="" width="32" height="32" data-tip="${esc(b.cat || "Other")}" />${S.rolls(rule) ? `<button type="button" class="cd-ch" data-act="chance" data-rule="${rule.uid}" data-tip="Chance each time it triggers: click to change">${ring(rule.chance, 36, `data-tick-ring="${rule.uid}"`)}</button>` : ""}<div class="cd-bd"><div class="tls">${tiles.map(t => tileHtml(rule, t)).join("")}${tiles.length === 0 && !rule.building && !(!ph.html || plainOf(ph.html).toLowerCase() === String(b.l).toLowerCase()) ? `<span class="tl word"><b>${esc(b.l)}</b></span>` : ""}</div><p class="cd-ph">${rule.building ? `<span class="sk" style="width:70%"></span>` : ph.html ? ph.html.replace(/Pokemon/g, "Pokémon") : esc(b.l)}</p></div></div></div>
  ${
    flags(rule).length > 0
      ? `<div class="cd-fl">${flags(rule)
          .map(
            p =>
              `<button type="button" class="fl-on" data-act="param" data-rule="${rule.uid}" data-path="${esc(p.path)}" data-tip="${esc(p.dlabel || p.label)}: on. Click to switch it off.">${ic("check", 12)}${esc(nameOf(p)[0])}</button>`,
          )
          .join("")}</div>`
      : ""
  }
  ${fu.map(f => `<div class="cd-fu" data-tip="${esc(f.label)}: fixed by the game, so its chance and turns can’t change yet">${ring(f.pct, 24)}<span>then <b>${esc(f.text)}</b></span>${ic("lock", 12)}</div>`).join("")}
  ${problem ? `<p class="cd-warn">${esc(problem)}</p>` : ""}${rule.from && rule.added ? `<p class="cd-from">Settings copied from ${esc(rule.from)}</p>` : ""}
</article>`;
    }

    /* ================= placing (drag or click) ================= */
    /** What is being placed: { src, label, fits } (S.placements), or null. `drag` while the pointer holds it. */
    let placing = null;
    const startPlacing = (src, label) => {
      if (state.draft) {
        S.toast(BUSY);
        return false;
      }
      placing = { src, label, fits: S.placements(src) };
      return true;
    };
    const stopPlacing = () => {
      placing = null;
      root.classList.remove("placing", "dragging");
      $$(".bc, .bd-node", root).forEach(c => c.classList.remove("ok", "no", "over"));
      $$(".bd-node[data-tip0]", root).forEach(n => {
        n.dataset.tip = n.dataset.tip0;
      });
      $(".bd-hint")?.remove();
      $$(".ef.on", root).forEach(t => t.classList.remove("on"));
    };
    /** Lights up the columns for the piece being placed (no re-render: the board keeps its cards). */
    const paintPlacing = () => {
      if (!placing) {
        return;
      }
      root.classList.add("placing");
      for (const c of $$(".bc", root)) {
        const f = placing.fits[c.dataset.station] || { ok: false, why: "" };
        c.classList.toggle("ok", !!f.ok);
        c.classList.toggle("no", !f.ok);
        c.title = f.ok ? `Drop here: ${f.home ? "its own moment" : WHEN[f.when]?.label || ""}` : f.why;
        const why = $(".bc-why", c);
        if (why) {
          why.textContent = f.ok
            ? f.home
              ? "Drop here: its own moment"
              : `Drop here: runs as “${WHEN[f.when]?.label || ""}”`
            : f.why;
        }
      }
      // The turn track takes the piece too: its moments glow or dim, and say why in their tooltip.
      for (const n of $$(".bd-node", root)) {
        const f = placing.fits[n.dataset.station] || { ok: false, why: "" };
        n.classList.toggle("ok", !!f.ok);
        n.classList.toggle("no", !f.ok);
        n.dataset.tip0 = n.dataset.tip0 ?? n.dataset.tip ?? "";
        n.dataset.tip = f.ok
          ? `Drop here: ${f.home ? "its own moment" : `runs as “${WHEN[f.when]?.label || ""}”`}`
          : f.why || "It can’t go there.";
      }
      const okN = Object.values(placing.fits).filter(f => f.ok).length;
      let hint = $(".bd-hint");
      if (!hint) {
        hint = document.createElement("div");
        hint.className = "bd-hint";
        hint.setAttribute("role", "status");
        // It takes the place of the AI / Try it bar above the board, so it never covers a drop pad.
        $(".lt")?.append(hint);
      }
      hint.innerHTML = `<span class="bd-hint-i" aria-hidden="true">${ic("plus", 14)}</span><span class="bd-hint-t"><b>${esc(placing.label)}</b><span>${okN === 0 ? "No moment of this ability can take it." : `${placing.drag ? "Drop it" : "Click"} on a glowing moment · ${okN} of ${COLS.length} fit`}</span></span><button type="button" class="btn sm ghost" data-act="bd-cancel">Cancel <span class="kbd">Esc</span></button>`;
    };
    /** Puts the piece on column `st` (when it fits), selects the new rule and says so. */
    const placeOn = st => {
      if (!placing) {
        return;
      }
      const f = placing.fits[st];
      const p = placing;
      if (!f?.ok) {
        S.toast(esc(f?.why || "It can’t go there."));
        return;
      }
      stopPlacing();
      const moved = !!p.src.uid;
      const before = moved ? S.findRule(p.src.uid)?.when : null;
      const uid = S.ops.placeRule(p.src, f.when);
      if (!uid) {
        return;
      }
      if (moved && before === f.when) {
        return;
      }
      state.sel = uid;
      S.emit();
      const n = S.realAb().rules.findIndex(r => r.uid === uid) + 1;
      S.toast(moved ? `Rule ${n} now runs at “${esc(COL[st][1])}”.` : `Added rule ${n}: ${esc(p.label)}.`, "Undo", () =>
        S.undo(),
      );
    };

    /* ---- pointer drag: palette tiles and cards ---- */
    let press = null;
    let ghost = null;
    let swallowClick = false;
    const srcOf = el => {
      if (el.dataset.ef != null) {
        const [k, x, y] = el.dataset.ef.split(":");
        return k === "b" ? { b: +x } : { from: [+x, y] };
      }
      return { uid: el.dataset.rule };
    };
    // A moment column of the board or a moment of the turn track above it.
    const colAt = (x, y) => document.elementFromPoint(x, y)?.closest?.(".ers .bc, .ers .bd-node") || null;
    root.addEventListener("pointerdown", e => {
      if (e.button !== 0 || state.view !== "ability") {
        return;
      }
      if (e.target.closest("[data-act='bd-copyone']")) {
        return;
      }
      const tile = e.target.closest(".ef[data-ef]");
      const cardEl = tile ? null : e.target.closest(".card[data-rule]");
      if (!tile && !(cardEl && !e.target.closest("button, input, select, textarea"))) {
        return;
      }
      press = { el: tile || cardEl, x: e.clientX, y: e.clientY, card: !!cardEl, id: e.pointerId };
      // Holding a tile or a card picks it up; it never starts a text selection.
      e.preventDefault();
    });
    addEventListener("pointermove", e => {
      if (!press || !root.isConnected) {
        return;
      }
      if (!placing?.drag) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) {
          return;
        }
        const label = press.card ? S.block(S.findRule(press.el.dataset.rule) || {}).l : press.el.dataset.label;
        if (!startPlacing(srcOf(press.el), label || "Rule")) {
          press = null;
          return;
        }
        placing.drag = true;
        root.classList.add("dragging");
        ghost = press.el.cloneNode(true);
        ghost.classList.add("dghost");
        ghost.removeAttribute("data-rule");
        ghost.removeAttribute("data-flip");
        const r = press.el.getBoundingClientRect();
        ghost.style.width = `${Math.min(r.width, 260)}px`;
        ghost.style.setProperty("--gx", `${press.x - r.left}px`);
        ghost.style.setProperty("--gy", `${press.y - r.top}px`);
        root.appendChild(ghost);
        press.el.classList.add("lifted");
        paintPlacing();
      }
      ghost.style.left = `${e.clientX}px`;
      ghost.style.top = `${e.clientY}px`;
      const over = colAt(e.clientX, e.clientY);
      $$(".bc.over, .bd-node.over", root).forEach(c => c !== over && c.classList.remove("over"));
      over?.classList.add("over");
    });
    const endPress = e => {
      if (!press) {
        return;
      }
      const p = press;
      press = null;
      p.el.classList.remove("lifted");
      if (placing?.drag) {
        swallowClick = true;
        setTimeout(() => {
          swallowClick = false;
        }, 0);
        ghost?.remove();
        ghost = null;
        const over = e && e.type === "pointerup" ? colAt(e.clientX, e.clientY) : null;
        if (over && placing.fits[over.dataset.station]?.ok) {
          placeOn(over.dataset.station);
        } else {
          const onBoard =
            !over && e && e.type === "pointerup"
              ? document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".ers .bd-empty, .ers .bd, .ers .stage")
              : null;
          const homeSt = onBoard
            ? Object.entries(placing.fits).find(([, f]) => f.ok && f.home)?.[0]
              || Object.entries(placing.fits).find(([, f]) => f.ok)?.[0]
            : null;
          if (homeSt) {
            placeOn(homeSt);
          } else {
            if (over) {
              S.toast(esc(placing.fits[over.dataset.station]?.why || "It can’t go there."));
            }
            stopPlacing();
          }
        }
      }
    };
    addEventListener("pointerup", endPress);
    addEventListener("pointercancel", endPress);
    // A drag ends without the click that would otherwise select the card or pick the tile. While a clicked tile is
    // being placed, a click on a column places it (before the card under the pointer would be selected), a click on
    // a dim column says why not, and a click anywhere else but the palette puts it down.
    root.addEventListener(
      "click",
      e => {
        if (swallowClick) {
          e.stopPropagation();
          e.preventDefault();
          return;
        }
        if (!placing || placing.drag || e.target.closest(".ef[data-ef], .bd-hint, .dock")) {
          return;
        }
        const col = e.target.closest(".bc, .bd-node");
        e.stopPropagation();
        e.preventDefault();
        if (col) {
          placeOn(col.dataset.station);
        } else {
          stopPlacing();
        }
      },
      true,
    );

    /* ================= the board ================= */
    let lastPlay = 0;
    function board(el, a) {
      const problems = state.draft ? {} : S.ruleProblems(S.realAb());
      const by = Object.fromEntries(COLS.map(c => [c[0], []]));
      const compBy = Object.fromEntries(COLS.map(c => [c[0], []]));
      const primBy = Object.fromEntries(COLS.map(c => [c[0], []]));
      const modBy = Object.fromEntries(COLS.map(c => [c[0], []]));
      a.rules.forEach((r, i) => by[stationOf(r)]?.push([r, i]));
      const extraComps = Array.isArray(a.extra?.composition) ? a.extra.composition : [];
      extraComps.forEach((comp, ci) => {
        const w = WHEN[comp?.when?.block];
        const st = w?.station && COL[w.station] ? w.station : "any";
        compBy[st]?.push([comp, ci]);
      });
      const primStation = pr => {
        const tr = String(pr?.trigger || pr?.kind || pr?.effect || "").toLowerCase();
        if (tr.includes("entry") || tr.includes("summon")) {
          return "enter";
        }
        if (tr.includes("turn-start")) {
          return "start";
        }
        if (tr.includes("turn") || tr.includes("end")) {
          return "end";
        }
        if (tr.includes("ko")) {
          return "ko";
        }
        if (tr.includes("switch") || tr.includes("faint") || tr.includes("leave")) {
          return "leave";
        }
        if (tr.includes("hit") || tr.includes("attack") || tr.includes("contact")) {
          return "land";
        }
        if (tr.includes("power") || tr.includes("damage") || tr.includes("stat-mult") || tr.includes("priority")) {
          return "calc";
        }
        return "any";
      };
      const extraPrims = Array.isArray(a.extra?.rules) ? a.extra.rules : [];
      extraPrims.forEach((pr, pi) => {
        const st = primStation(pr);
        primBy[st]?.push([pr, pi]);
      });
      const extraMods = Array.isArray(a.extra?.modifiers) ? a.extra.modifiers : [];
      extraMods.forEach((md, mi) => {
        modBy.calc?.push([md, mi]);
      });
      const formatCompDo = d => {
        const effName = String(d?.block || "effect")
          .replace(/^effect\./, "")
          .replace(/-/g, " ");
        const entries = Object.entries(d?.params || {}).filter(
          ([, val]) => val !== undefined && val !== null && val !== "",
        );
        return entries.length > 0
          ? `${effName} (${entries.map(([k2, val]) => `${k2}: ${Array.isArray(val) ? val.join(", ") : val}`).join(", ")})`
          : effName;
      };
      const compCard = (comp, ci, num) => {
        const wLabel =
          WHEN[comp?.when?.block]?.label
          || String(comp?.when?.block || "Rule")
            .replace(/^event\./, "")
            .replace(/-/g, " ");
        const doList = Array.isArray(comp?.do) ? comp.do : [];
        const title = doList.length > 0 ? doList.map(formatCompDo).join(" · ") : comp?.key || "Composed rule";
        const fmtCondNode = c => {
          if (!c || typeof c !== "object") {
            return "";
          }
          if (Array.isArray(c.any)) {
            return `(${c.any.map(fmtCondNode).filter(Boolean).join(" OR ")})`;
          }
          if (Array.isArray(c.all)) {
            return c.all.map(fmtCondNode).filter(Boolean).join(" & ");
          }
          if (c.not) {
            return `NOT ${fmtCondNode(c.not)}`;
          }
          const name = String(c.block || "")
            .replace(/^cond\./, "")
            .replace(/-/g, " ");
          const vals = Object.values(c.params || {}).filter(v => v !== undefined && v !== null && v !== "");
          return vals.length > 0 ? `${name} (${vals.join(", ")})` : name;
        };
        const ifList = Array.isArray(comp?.if) ? comp.if : [];
        const condText = ifList.map(fmtCondNode).filter(Boolean).join(" & ");
        const condLine = condText ? `<div class="cd-if"><small>If</small> ${esc(condText)}</div>` : "";
        const isSel = state.sel === `comp:${ci}`;
        return `<article class="card is-comp${isSel ? " sel" : ""}" data-act="bd-sel-comp" data-comp-idx="${ci}" tabindex="0"><header class="cd-h"><span class="cd-n num">${num}</span><b class="cd-t">${esc(title)}</b><span class="cd-tag">Edit</span><button type="button" class="cd-x" data-act="bd-rm-comp" data-comp-idx="${ci}" aria-label="Remove composed rule" data-tip="Remove this rule">${ic("x", 12)}</button></header><div class="cd-b"><div class="cd-w">${esc(wLabel)}</div>${condLine}</div></article>`;
      };
      const primCard = (pr, pi, num) => {
        const isSel = state.sel === `prim:${pi}`;
        const trig = String(pr?.trigger || pr?.kind || "Rule").replace(/-/g, " ");
        const effs = Array.isArray(pr?.effects) ? pr.effects : pr?.effect ? [pr] : [];
        const desc =
          effs.length > 0
            ? effs
                .map(ef => {
                  const k = String(ef.kind || ef.effect || ef.type || "effect").replace(/-/g, " ");
                  const bits = Object.entries(ef)
                    .filter(
                      ([ek, ev]) =>
                        !["kind", "effect", "type", "trigger", "conditions", "effects"].includes(ek)
                        && ev !== undefined
                        && ev !== null
                        && ev !== "",
                    )
                    .map(([ek, ev]) => `${ek}: ${Array.isArray(ev) ? ev.join(", ") : ev}`);
                  return bits.length > 0 ? `${k} (${bits.join(", ")})` : k;
                })
                .join(" · ")
            : String(pr?.summary || pr?.label || trig);
        return `<article class="card is-comp is-prim${isSel ? " sel" : ""}" data-act="bd-sel-prim" data-prim-idx="${pi}" tabindex="0"><header class="cd-h"><span class="cd-n num">${num}</span><b class="cd-t">${esc(desc)}</b><span class="cd-tag">Edit</span><button type="button" class="cd-x" data-act="bd-rm-prim" data-prim-idx="${pi}" aria-label="Remove rule" data-tip="Remove this rule">${ic("x", 12)}</button></header><div class="cd-b"><div class="cd-w">${esc(trig)}</div></div></article>`;
      };
      const modCard = (md, mi, num) => {
        const isSel = state.sel === `mod:${mi}`;
        const kind = String(md?.kind || "modifier").replace(/-/g, " ");
        const bits = [];
        if (md?.multiplier != null) {
          bits.push(`×${md.multiplier}`);
        }
        if (md?.stat) {
          bits.push(String(md.stat));
        }
        if (md?.type) {
          bits.push(String(md.type));
        }
        if (md?.filter && typeof md.filter === "object") {
          Object.entries(md.filter)
            .filter(([, v]) => v !== undefined && v !== null && v !== "")
            .forEach(([fk, fv]) => bits.push(`${fk}: ${fv}`));
        }
        const desc = bits.length > 0 ? `${kind} (${bits.join(", ")})` : kind;
        return `<article class="card is-comp is-mod${isSel ? " sel" : ""}" data-act="bd-sel-mod" data-mod-idx="${mi}" tabindex="0"><header class="cd-h"><span class="cd-n num">${num}</span><b class="cd-t">${esc(desc)}</b><span class="cd-tag">Edit</span><button type="button" class="cd-x" data-act="bd-rm-mod" data-mod-idx="${mi}" aria-label="Remove modifier" data-tip="Remove this modifier">${ic("x", 12)}</button></header><div class="cd-b"><div class="cd-w">Modifier · During calculation</div></div></article>`;
      };
      const sc = state.sc.on ? state.sc : null;
      const path = sc ? S.MOMENTS[sc.moment][1] : [];
      const fresh = !!(state.play && state.play.id !== lastPlay && sc);
      const sweep = fresh && !calm();
      if (state.play) {
        lastPlay = state.play.id;
      }
      let k = 0;
      const cols = COLS.map(([id, label, color, short]) => {
        const list = by[id];
        const clist = compBy[id];
        const plist = primBy[id];
        const mlist = modBy[id];
        const total = list.length + clist.length + plist.length + mlist.length;
        const lit = path.includes(id) || (sc && id === "any");
        const order = k++;
        return `<section class="bc${total > 0 ? " has" : ""}${lit ? " lit" : ""}${list.some(([r]) => sbRuleDirty(r)) ? " is-dirty" : ""}" data-station="${id}" style="--k:${color};--i:${order}" aria-label="${esc(label)}: ${total} rule${total === 1 ? "" : "s"}">
  <header class="bc-h" data-tip="${esc(S.STATIONS.find(s => s.id === id)?.label || label)}"><span class="bc-ic">${ic(id, 14)}</span><b class="bc-n">${esc(label)}</b><b class="bc-s" aria-hidden="true">${esc(short)}</b>${total > 0 ? `<em class="num">${total}</em>` : ""}</header>
  <div class="bc-b">${list.map(([r, i]) => card(r, i, problems, sc ? S.evalRule(r, sc) : null)).join("")}${clist.map(([comp, ci]) => compCard(comp, ci, a.rules.length + ci + 1)).join("")}${plist.map(([pr, pi]) => primCard(pr, pi, a.rules.length + extraComps.length + pi + 1)).join("")}${mlist.map(([md, mi]) => modCard(md, mi, a.rules.length + extraComps.length + extraPrims.length + mi + 1)).join("")}<div class="bc-drop"><span class="bc-plus">${ic("plus", 16)}</span><span class="bc-why"></span></div></div>
</section>`;
      }).join("");
      // The turn in order: every moment, the ones with rules lit with their count. A moment with rules jumps to its
      // column; while an effect is being placed every moment is a drop target too.
      const selRule = state.sel ? a.rules.find(r => r.uid === state.sel) : null;
      const selSt = selRule ? stationOf(selRule) : null;
      const track = `<nav class="bd-track" aria-label="The turn, in order">${COLS.map(
        ([id, label, color, short], i) => {
          const n = by[id].length + compBy[id].length + primBy[id].length + modBy[id].length;
          const lit = path.includes(id) || (sc && id === "any");
          const tip =
            n > 0
              ? `${label}: ${n} rule${n === 1 ? "" : "s"}. Click to jump to ${n === 1 ? "it" : "them"}.`
              : `${label}: nothing happens here yet. Drag an effect onto it.`;
          return `<button type="button" class="bd-node${n > 0 ? " has" : ""}${lit ? " lit" : ""}${by[id].some(([r]) => sbRuleDirty(r)) ? " is-dirty" : ""}${id === selSt ? " cur" : ""}" data-act="bd-node" data-station="${id}" style="--k:${color};--i:${i}" data-tip="${esc(tip)}" aria-label="${esc(`${label}: ${n} rule${n === 1 ? "" : "s"}`)}"><span class="bd-dot" aria-hidden="true">${ic(id, 12)}</span><b>${esc(short)}</b>${n > 0 ? `<em class="num">${n}</em>` : ""}</button>`;
        },
      ).join(
        `<i class="bd-link" aria-hidden="true"></i>`,
      )}${sc ? `<div class="bd-ph" aria-hidden="true"></div>` : ""}</nav>`;
      // Try it: what the turn did, rule by rule, in turn order (with two rules or more; one rule says it on its card).
      // Rules of other moments are counted, not listed.
      const evs = sc ? a.rules.map((r, i) => [r, i, S.evalRule(r, sc)]) : [];
      const ran = evs.filter(x => x[2].fire !== "idle");
      const idle = evs.length - ran.length;
      const log =
        sc && a.rules.length > 1
          ? `<section class="bd-log" aria-label="What happened in this turn"><h4 class="lg-h">Turn log<span>${esc(SIT_WORD[state.sc.sit] || "")}</span></h4><ol>${ran
              .sort(
                (x, y) => COLS.findIndex(c => c[0] === stationOf(x[0])) - COLS.findIndex(c => c[0] === stationOf(y[0])),
              )
              .map(
                ([r, i, ev]) =>
                  `<li class="lg f-${ev.fire}" data-tip="${esc(whyFire(r, ev))}" data-tip-title="Rule ${i + 1}"><span class="lg-n num">${i + 1}</span><span class="lg-m">${esc(COL[stationOf(r)][3])}</span><span class="lg-t">${esc(S.block(r).l)}</span>${S.h.fire(ev)}</li>`,
              )
              .join(
                "",
              )}${ran.length === 0 ? `<li class="lg none">No rule of ${esc(a.name)} runs in this situation.</li>` : ""}</ol>${idle > 0 ? `<p class="lg-idle">${idle} other rule${idle === 1 ? "" : "s"} wait${idle === 1 ? "s" : ""} for another moment.</p>` : ""}</section>`
          : "";
      const describeExtraRule = item => {
        if (!item || typeof item !== "object") {
          return String(item || "");
        }
        if (item.when && Array.isArray(item.do)) {
          const wLabel =
            WHEN[item.when.block]?.label
            || String(item.when.block || "")
              .replace(/^event\./, "")
              .replace(/-/g, " ");
          const doStr = item.do
            .map(d => {
              const effName = String(d.block || "effect")
                .replace(/^effect\./, "")
                .replace(/-/g, " ");
              const p = d.params || {};
              const bits = Object.entries(p)
                .filter(([, v]) => v !== false && v !== null && v !== undefined && v !== "")
                .map(([k, v]) => `${k}: ${v}`);
              return `${effName}${bits.length > 0 ? ` (${bits.join(", ")})` : ""}`;
            })
            .join(" · ");
          return `${wLabel} → ${doStr}`;
        }
        if (item.hook?.attrType) {
          const ov = Object.assign(
            {},
            item.hook.parameterOverrides || {},
            ...(item.effects || []).map(e => e.parameterOverrides || {}),
          );
          const bits = Object.entries(ov).map(([k, v]) => `${k}=${v}`);
          return `${item.hook.attrType}${bits.length > 0 ? ` (${bits.join(", ")})` : ""}`;
        }
        const trig = item.trigger ? String(item.trigger).replace(/-/g, " ") : "";
        const eff = item.effect && typeof item.effect === "object" ? item.effect : null;
        if (eff) {
          const kind = String(eff.kind || eff.type || "effect").replace(/-/g, " ");
          const bits = [];
          if (eff.stat) {
            bits.push(String(eff.stat));
          }
          if (eff.stages != null) {
            bits.push(`${eff.stages > 0 ? "+" : ""}${eff.stages}`);
          }
          if (eff.move || eff.moveId) {
            bits.push(String(eff.move || eff.moveId));
          }
          if (eff.status) {
            bits.push(String(eff.status));
          }
          if (eff.target) {
            bits.push(`on ${eff.target}`);
          }
          return `${trig ? `${trig}: ` : ""}${kind}${bits.length > 0 ? ` (${bits.join(" ")})` : ""}`;
        }
        return item.label || item.name || item.kind || item.id || item.key || "Custom blueprint rule";
      };
      const extraItems = a.extra
        ? [
            ...(a.extra.rules || []),
            ...(a.extra.mechanics || []),
            ...(a.extra.modifiers || []),
            ...(a.extra.componentRules || []),
          ]
        : [];
      const extra =
        extraItems.length > 0
          ? `<section class="bd-extra-card" aria-label="Applied blueprint rules"><div class="bd-extra-h"><b>${extraItems.length} additional blueprint part${extraItems.length > 1 ? "s" : ""}</b><small>Saved with this ability</small></div><ul class="bd-extra-list">${extraItems
              .slice(0, 8)
              .map(it => `<li>${esc(describeExtraRule(it))}</li>`)
              .join("")}</ul></section>`
          : "";
      const empty =
        a.rules.length === 0 && extraComps.length === 0 && extraItems.length === 0
          ? `<div class="bd-empty"><b>This ability does nothing yet.</b> Drag an effect from the palette onto a moment of the turn (or anywhere here), click one and then a moment, or describe it to the AI above.</div>`
          : "";
      // The turn log sits under the lanes so trying a situation never pushes the rules down; the first rule that
      // fires is brought into view instead.
      el.innerHTML = `<div class="bd rules-host${a.rules.length === 0 ? " none" : ""}${sweep ? " sweep" : ""}${sc ? " tried" : ""}" style="--n:${COLS.length}">${track}${empty}<div class="bd-cols">${cols}</div>${log}</div>${extra}`;
      if (placing) {
        paintPlacing();
      }
      if (fresh) {
        // The shell restores the scroll positions after this redraw: the first rule that fires is centred after it.
        const hit = el.querySelector(".card.f-yes, .card.f-roll, .card.f-maybe");
        requestAnimationFrame(
          () => hit?.isConnected && hit.scrollIntoView({ block: "center", behavior: sweep ? "smooth" : "auto" }),
        );
      } else if (state.flash.size > 0) {
        el.querySelector(".card.added")?.scrollIntoView?.({ block: "center" });
      }
    }
    S.dirs.B = { name: "Board", render: board };

    /* ================= try it ================= */
    const SIT_WORD = {
      "hit-c": "A foe hits me (contact)",
      "hit-r": "A foe hits me (ranged)",
      "atk-c": "I hit a foe (contact)",
      "atk-r": "I hit a foe (ranged)",
      entry: "I enter the battle",
      end: "The turn ends",
      ko: "I knock out a foe",
      faint: "I faint",
      leave: "I switch out",
    };
    let playN = 0;
    S.h.tryBar = a => {
      const sc = state.sc;
      const cur = sc.on ? sc.sit : state.trySit || S.suggestSit(a);
      const opts = S.SITS.map(
        t => `<option value="${t.id}"${t.id === cur ? " selected" : ""}>${esc(SIT_WORD[t.id] || t.label)}</option>`,
      ).join("");
      // While a situation plays: how many rules fire, roll, depend or are skipped in it.
      let sum = "";
      if (sc.on && a.rules.length > 0) {
        const n = { yes: 0, roll: 0, maybe: 0, no: 0, idle: 0 };
        a.rules.forEach(r => {
          n[S.evalRule(r, sc).fire]++;
        });
        const parts = [
          [n.yes, n.yes === 1 ? "fires" : "fire", "yes"],
          [n.roll, n.roll === 1 ? "rolls" : "roll", "roll"],
          [n.maybe, n.maybe === 1 ? "depends" : "depend", "maybe"],
          [n.no, "skipped", "no"],
        ].filter(p => p[0] > 0);
        sum = `<span class="try-sum" role="status">${parts.map(p => `<b class="${p[2]}">${p[0]} ${p[1]}</b>`).join("") || `<b class="idle">Nothing runs</b>`}</span>`;
      }
      return `<div class="try${sc.on ? " on" : ""}"><label class="try-l" for="ers-sit">Situation</label><select id="ers-sit" data-try data-tip="The situation to play: one turn of it runs on the board">${opts}</select>${sum}${
        sc.on
          ? `<button type="button" class="btn sm" data-act="bd-play" data-tip="Play it again">${ic("play", 12)}<span>Replay</span></button><button type="button" class="btn sm ghost icon" data-act="bd-stop" aria-label="Stop trying" data-tip="Back to editing">${ic("x", 12)}</button>`
          : `<button type="button" class="btn sm try-go" data-act="bd-play" data-tip="Play one turn of this situation: the rules that fire light up">${ic("play", 12)}<span>Try it</span></button>`
      }</div>`;
    };
    /** A situation that fits the ability: the one that lights the most of its rules (firing first, then rolling or
     * depending), else its first rule's moment. */
    S.suggestSit = a => {
      const st = a.rules.map(stationOf)[0];
      let best =
        {
          enter: "entry",
          end: "end",
          ko: "ko",
          leave: "leave",
          use: "atk-c",
          calc: "hit-c",
          land: "hit-c",
          start: "atk-c",
        }[st] || "hit-c";
      let top = 0;
      for (const sit of S.SITS) {
        const sc = S.sitScenario(sit);
        const score = a.rules.reduce((s, r) => s + ({ yes: 3, roll: 2, maybe: 1 }[S.evalRule(r, sc).fire] || 0), 0);
        if (score > top) {
          top = score;
          best = sit.id;
        }
      }
      return best;
    };
    const play = sitId => {
      const sit = S.SITS.find(x => x.id === sitId) || S.SITS[0];
      state.trySit = sit.id;
      state.sc = S.sitScenario(sit);
      state.play = { id: ++playN };
      S.emit();
    };
    S.play = play;

    /* ================= palette dock ================= */
    const pal = { cat: null, q: "", tab: "fx", donor: null, dq: "", key: "", min: false };
    let sbDockList = "";
    const dock = document.createElement("section");
    dock.className = "dock";
    dock.setAttribute("aria-label", "Effects to add");
    S.dockEl = () => dock;
    const blockList = () => D.blocks.map((b, i) => ({ b, i })).filter(x => x.b.n > 0 && S.sampleOf(x.i));
    let allBlocks = null;
    /* Hand-painted art for an effect (assets/ui): the subject its words name (a stat, a status, a weather, a shield),
     * else the art of its kind, so neighbouring tiles read apart at a glance. */
    const ART_WORDS = [
      [/\bsp(ecial)?\.? ?(atk|attack)\b/, "vit-spatk"],
      [/\bsp(ecial)?\.? ?(def|defense)\b/, "vit-spdef"],
      [/\bspeed\b/, "vit-spd"],
      [/\bburn|\bfire\b|flame|\bsun\b|\bheat\b/, "skill-flame"],
      [/paraly|electric|charge|thunder|lightning/, "skill-bolt"],
      [/heal|recover|regenerat|drain|leech|\bcure/, "skill-heal"],
      [/poison|toxic|sleep|confus|curse|infest|nightmare|drowsy|yawn|\bstatus\b|lasting effect/, "skill-status"],
      [/\brain\b|water|drench|\bwet\b/, "skill-water"],
      [/terrain/, "pedestal"],
      [/wind|\bfog\b|flying/, "skill-wind"],
      [/\bsound\b|\bsong\b|voice/, "nav-assets"],
      [/berr(y|ies)/, "bal-held"],
      [/\bitems?\b|\bheld\b|steal/, "nav-items"],
      [/survive|immune|block|resist|less\b|halve|dodge|protect|cannot be hit|no damage|prevent|reduce/, "skill-shield"],
      [/crit/, "bal-depth"],
      [/recoil|hurt myself|lose a share/, "vit-hp"],
      [/extra (hits|times|strikes)|hit extra|several times|hits? once/, "skill-wind"],
      [/priority|first turn|go first|move first/, "skill-wind"],
      [/\battack\b/, "vit-atk"],
      [/\bdefen[cs]e\b/, "vit-def"],
      [/\bhp\b/, "vit-hp"],
      [/accuracy|evasion/, "bal-depth"],
      [/multipl/, "bal-curves"],
    ];
    const ART_CAT = {
      Stats: "skill-stat",
      "Status conditions": "skill-status",
      Damage: "skill-sword",
      Healing: "skill-heal",
      "Weather & terrain": "skill-water",
      "Types & immunities": "crest-tier-shield",
      Moves: "skill-bolt",
      Switching: "ball-poke",
      Items: "bal-held",
      "Form changes": "egg-manaphy",
      Other: "bal-ai",
    };
    const sbArt = b => {
      const k = String(b?.l || "").toLowerCase();
      const hit = ART_WORDS.find(([re]) => re.test(k));
      return `./assets/ui/${hit ? hit[1] : ART_CAT[catOf(b)[0]]}.webp`;
    };
    /** The short name of a kind of effect, for the palette's filter chips. */
    const CAT_SHORT = {
      "Status conditions": "Status",
      "Weather & terrain": "Weather",
      "Types & immunities": "Types",
      "Form changes": "Forms",
    };
    const tileFor = x => {
      const b = x.b;
      const st = b.w && WHEN[b.w] ? S.place({ when: b.w }).station : "any";
      return `<button type="button" class="ef" data-ef="b:${x.i}" data-label="${esc(b.l)}" style="--c:${catOf(b)[1]}" data-tip="${esc(b.sum || b.l)}" data-tip-title="${esc(`${b.cat || "Other"} · ${COL[st][1]} · used by ${b.n} abilit${b.n === 1 ? "y" : "ies"}`)}"><span class="ef-i"><img class="ef-art" src="${sbArt(b)}" alt="" width="36" height="36" loading="lazy" /></span><span class="ef-t"><b>${esc(b.l)}</b><small>${ic(st, 11)}<span>at ${esc(COL[st][3])}</span><span class="ef-n num">${b.n}</span></small></span></button>`;
    };
    const ruleTile = (ab, r) => {
      const b = S.block(r);
      const st = stationOf(r);
      const text = (S.h.plain(r) || S.ruleSentence(r))
        .replace(/<[^>]+>/g, "")
        .replace(/\s*\(as shipped\)/g, "")
        .replace(/\s*Example:.*$/s, "");
      return `<button type="button" class="ef rule" data-ef="r:${ab.id}:${r.uid}" data-label="${esc(`${ab.name}: ${b.l}`)}" style="--c:${catOf(b)[1]}" data-tip="${esc(text)}" data-tip-title="${esc(`${ab.name} · ${COL[st][1]}`)}"><span class="ef-i"><img class="ef-art" src="${sbArt(b)}" alt="" width="36" height="36" loading="lazy" /></span><span class="ef-t"><b>${esc(b.l)}</b><small>${ic(st, 11)}<span>at ${esc(COL[st][3])}</span></small></span><span class="ef-add" role="button" tabindex="0" data-act="bd-copyone" data-id="${ab.id}" data-uid="${esc(r.uid)}" title="Add directly to ${esc(COL[st][1])}" aria-label="Add rule to ${esc(COL[st][1])}">+</span></button>`;
    };
    /** Well-known abilities whose rules are worth borrowing: the "From an ability" tab offers them from the start. */
    const DONORS = ["Intimidate", "Speed Boost", "Magic Guard", "Multiscale"];
    /** The palette well's empty state: an emblem, what happened, and (after a search) a way back. */
    const dkEmpty = (title, text, clear = true) =>
      `<div class="bf-empty dk-empty"><img src="./assets/ui/skill-stat.webp" alt="" width="48" height="48" /><b>${title}</b><span>${text}</span>${clear ? `<button type="button" class="btn sm" data-act="bd-clearq">Clear search</button>` : ""}</div>`;
    let dkRove = "";
    function drawDock() {
      const a = S.realAb();
      if (!a) {
        return;
      }
      allBlocks = allBlocks || blockList();
      const counts = {};
      allBlocks.forEach(x => {
        const c = catOf(x.b)[0];
        counts[c] = (counts[c] || 0) + 1;
      });
      const q = pal.q.trim();
      let body;
      let chips = "";
      if (pal.tab === "copy") {
        const found = pal.dq.trim() ? S.searchAbilities(pal.dq, 10).filter(x => x.id !== a.id && x.r > 0) : [];
        // Recently opened abilities first, then well-known donors, so the tab never opens on an empty well.
        const seed = [...state.open.slice(-5).reverse(), ...DONORS.map(n => S.searchAbilities(n, 1)[0]?.id)]
          .filter((id, i, l) => id != null && id !== a.id && l.indexOf(id) === i && S.get(id)?.rules.length > 0)
          .slice(0, 6);
        const list =
          found.length > 0
            ? found.map(x => [x.id, x.n, x.r])
            : pal.dq.trim()
              ? []
              : seed.map(id => [id, S.get(id).name, S.get(id).rules.length]);
        const dqTrim = pal.dq.trim();
        const dqLow = dqTrim.toLowerCase();
        const rawItemDonors = typeof env?.donorItems === "function" ? env.donorItems(dqTrim) : [];
        const itemDonors = dqTrim ? rawItemDonors.slice(0, 10) : rawItemDonors.slice(0, 8);
        const activeItemDonor = pal.itemDonor
          ? rawItemDonors.find(x => x.key === pal.itemDonor)
            || (env?.donorItems?.("", true) || []).find(x => x.key === pal.itemDonor)
          : null;
        const don = activeItemDonor ? null : pal.donor == null ? null : S.get(pal.donor);
        const nameScore = name => {
          if (!dqLow) {
            return 2;
          }
          const nl = String(name || "").toLowerCase();
          if (nl === dqLow) {
            return 0;
          }
          if (nl.startsWith(dqLow)) {
            return 1;
          }
          if (nl.includes(dqLow)) {
            return 2;
          }
          return 3;
        };
        const chipEntries = [
          ...list.map(([id, n, r], idx) => ({
            score: nameScore(n),
            kind: 0,
            idx,
            html: `<button type="button" class="chip${!pal.itemDonor && id === pal.donor ? " on" : ""}" data-act="bd-donor" data-id="${id}" aria-pressed="${!pal.itemDonor && id === pal.donor}">${esc(n)} <em class="num">${r}</em></button>`,
          })),
          ...itemDonors.map((it, idx) => ({
            score: nameScore(it.name),
            kind: 1,
            idx,
            html: `<button type="button" class="chip dk-item-chip${pal.itemDonor === it.key ? " on" : ""}" data-act="bd-item-donor" data-item-key="${esc(it.key)}" aria-pressed="${pal.itemDonor === it.key}"><span class="dk-item-spr">${it.spriteHtml}</span>${esc(it.name)} <em class="num">${it.rules.length}</em></button>`,
          })),
        ];
        if (dqTrim) {
          chipEntries.sort((x, y) => x.score - y.score || x.kind - y.kind || x.idx - y.idx);
        }
        chips =
          chipEntries.length > 0
            ? `<div class="dk-abs" role="group" aria-label="Abilities and items to copy from">${chipEntries.map(c => c.html).join("")}</div>`
            : "";
        body = `<div class="dk-grid">${
          activeItemDonor
            ? `<h4 class="dk-sec dk-item-sec"><span class="dk-item-spr">${activeItemDonor.spriteHtml}</span>Rules of ${esc(activeItemDonor.name)}</h4>${activeItemDonor.rules
                .map(
                  (ir, ri) =>
                    `<button type="button" class="ef rule" data-act="bd-copy-item-rule" data-item-key="${esc(activeItemDonor.key)}" data-ri="${ri}" data-tip="${esc(ir.summary || ir.label)}"><span class="ef-i dk-item-ef-i">${activeItemDonor.spriteHtml}</span><span class="ef-t"><b>${esc(ir.label)}</b><small><span>${esc(ir.moment || "Item rule")}</span></small></span><span class="ef-add" aria-hidden="true">+</span></button>`,
                )
                .join("")}`
            : don
              ? `<h4 class="dk-sec">Rules of ${esc(don.name)}</h4>${don.rules.map(r => ruleTile(don, r)).join("")}<button type="button" class="ef all" data-act="bd-copyall" data-id="${don.id}"><span class="ef-i">${ic("copy", 16)}</span><span class="ef-t"><b>Copy all ${don.rules.length} rule${don.rules.length === 1 ? "" : "s"}</b><small><span>Each at its own moment</span></small></span></button>`
              : dqTrim && found.length === 0 && itemDonors.length === 0
                ? dkEmpty(
                    `No ability or item called “${esc(dqTrim)}” has rules to copy.`,
                    "Try another name, or pick one of the abilities or items above.",
                  )
                : dkEmpty(
                    "Pick an ability or item above to borrow its rules.",
                    "Its rules show here: click or drag one onto your ability.",
                    false,
                  )
        }</div>`;
      } else {
        const list = q
          ? S.searchBlocks(q, 80, b => b.n > 0).filter(x => S.sampleOf(x.i))
          : allBlocks.filter(x => !pal.cat || catOf(x.b)[0] === pal.cat).sort((x, y) => y.b.n - x.b.n);
        body = `<div class="dk-grid">${
          list.map(tileFor).join("")
          || dkEmpty(
            `No effect matches “${esc(q)}”.`,
            "Try fewer or other words, or describe the change to the AI above the board.",
          )
        }</div>`;
        chips = `<div class="dk-cats" role="group" aria-label="Kinds of effects"><button type="button" class="dk-c${pal.cat ? "" : " on"}" data-act="bd-cat" data-cat="" aria-pressed="${!pal.cat}">All</button>${CATS.filter(
          c => counts[c[0]],
        )
          .map(
            c =>
              `<button type="button" class="dk-c${pal.cat === c[0] ? " on" : ""}" data-act="bd-cat" data-cat="${esc(c[0])}" style="--c:${c[1]}" aria-pressed="${pal.cat === c[0]}" data-tip="${esc(`${c[0]}: ${counts[c[0]]} effects`)}"><i aria-hidden="true"></i>${esc(CAT_SHORT[c[0]] || c[0])}</button>`,
          )
          .join("")}</div>`;
      }
      const ae = document.activeElement;
      const keep = ae && dock.contains(ae) && ae.matches("input") ? [ae.dataset.dk, ae.selectionStart] : null;
      const scroll = $(".dk-grid", dock)?.scrollTop || 0;
      dock.classList.toggle("min", pal.min);
      const tabs = `<div class="dk-tabs" role="tablist" aria-label="Add from"><button type="button" role="tab" class="${pal.tab === "fx" ? "on" : ""}" aria-selected="${pal.tab === "fx"}" data-act="bd-tab" data-tab="fx">Effects <em class="num">${allBlocks.length}</em></button><button type="button" role="tab" class="${pal.tab === "copy" ? "on" : ""}" aria-selected="${pal.tab === "copy"}" data-act="bd-tab" data-tab="copy">${typeof env?.donorItems === "function" ? "From ability / item" : "From an ability"}</button></div>`;
      const minBtn = `<button type="button" class="dk-min" data-act="bd-min" aria-expanded="${!pal.min}" aria-label="${pal.min ? "Show the effects" : "Hide the effects"}" data-tip="${pal.min ? "Show the effects" : "Hide the effects to give the board more room"}">${ic("chev", 14)}</button>`;
      dock.innerHTML = pal.min
        ? `<div class="dk-h">${minBtn}</div><span class="dk-vt" aria-hidden="true">Effects</span>`
        : `<div class="dk-h">${tabs}${minBtn}</div><label class="dk-q">${ic("search", 14)}<span class="sr">${pal.tab === "copy" ? "Which ability?" : "Find an effect"}</span><input type="search" id="ers-dkq" data-dk="${pal.tab}" value="${esc(pal.tab === "copy" ? pal.dq : pal.q)}" placeholder="${pal.tab === "copy" ? (typeof env?.donorItems === "function" ? "Search an ability or item to copy from…" : "Search an ability to copy from…") : "Search effects…"}" autocomplete="off" spellcheck="false"></label>${chips}${body}`;
      if (keep) {
        const i = $(`input[data-dk="${keep[0]}"]`, dock);
        if (i) {
          i.focus({ preventScroll: true });
          i.setSelectionRange(keep[1], keep[1]);
        }
      }
      const g = $(".dk-grid", dock);
      if (g) {
        g.scrollTop = scroll;
        // A new list (tab, kind, donor) rises in; typing in the search only swaps the tiles.
        const list = `${pal.tab}:${pal.cat}:${pal.donor}:${pal.itemDonor || ""}`;
        g.classList.toggle("sb-in", list !== sbDockList);
        sbDockList = list;
        // One Tab stop for the whole well (the last tile used, else the first); the arrows move inside it.
        const tiles = $$(".ef", g);
        const cur = tiles.find(t => t.dataset.ef === dkRove) || tiles[0];
        tiles.forEach(t => {
          t.tabIndex = t === cur ? 0 : -1;
        });
      }
    }
    dock.addEventListener("input", e => {
      const i = e.target.closest("input[data-dk]");
      if (!i) {
        return;
      }
      if (i.dataset.dk === "copy") {
        pal.dq = i.value;
        if (pal.itemDonor && pal.dq.trim()) {
          const hits = typeof env?.donorItems === "function" ? env.donorItems(pal.dq.trim()) : [];
          if (!hits.some(x => x.key === pal.itemDonor)) {
            pal.itemDonor = null;
          }
        }
      } else {
        pal.q = i.value;
      }
      drawDock();
    });
    dock.addEventListener("focusin", e => {
      const t = e.target.closest?.(".dk-grid .ef");
      if (t) {
        dkRove = t.dataset.ef || "";
        $$(".dk-grid .ef", dock).forEach(x => {
          x.tabIndex = x === t ? 0 : -1;
        });
      }
    });
    dock.addEventListener("keydown", e => {
      if (e.key === "Enter" && e.target.matches("input[data-dk]")) {
        e.preventDefault();
        $(".dk-abs .chip, .dk-grid .ef", dock)?.click();
        return;
      }
      const t = e.target.closest?.(".dk-grid .ef");
      const tiles = $$(".dk-grid .ef", dock);
      if (e.key === "ArrowDown" && e.target.matches("input[data-dk]") && tiles.length > 0) {
        e.preventDefault();
        (tiles.find(x => x.tabIndex === 0) || tiles[0]).focus();
        return;
      }
      if (!t || !["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
        return;
      }
      e.preventDefault();
      const i = tiles.indexOf(t);
      let n = i;
      if (e.key === "Home") {
        n = 0;
      } else if (e.key === "End") {
        n = tiles.length - 1;
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        n = i + (e.key === "ArrowRight" ? 1 : -1);
      } else {
        // Up and down keep the column: the nearest tile on the next row.
        const r = t.getBoundingClientRect();
        const down = e.key === "ArrowDown";
        const row = tiles.filter(x => {
          const y = x.getBoundingClientRect().top;
          return down ? y > r.top + 4 : y < r.top - 4;
        });
        const y0 = row.length > 0 ? row[down ? 0 : row.length - 1].getBoundingClientRect().top : null;
        const next = row
          .filter(x => Math.abs(x.getBoundingClientRect().top - y0) < 4)
          .sort(
            (x, y) =>
              Math.abs(x.getBoundingClientRect().left - r.left) - Math.abs(y.getBoundingClientRect().left - r.left),
          )[0];
        n = next ? tiles.indexOf(next) : i;
      }
      tiles[Math.max(0, Math.min(tiles.length - 1, n))].focus();
    });
    S.drawDock = drawDock;

    /* ================= inspector: the selected rule ================= */
    /** Reads a number setting: { v, min, max, step, kind (signed | pct | x | frac | plain), fmt(v) }. */
    function numOf(p) {
      const s = String(p.value);
      let m = /^(\d+)\/(\d+)(.*)$/.exec(s);
      if (m) {
        const [, num, , rest] = m;
        return { v: +m[2], min: 1, max: 16, step: 1, kind: "frac", fmt: v => `${num}/${v}${rest}` };
      }
      m = /^([+-]?)([\d.]+)(%|x)?$/.exec(s);
      if (!m) {
        return null;
      }
      const unit = m[3] || "";
      const signed = !!m[1] || (p.min != null && p.min < 0);
      let min = p.min;
      let max = p.max;
      let step = p.step || (unit === "x" ? 0.05 : 1);
      if (unit === "%" && max != null && max <= 1) {
        min = (min || 0) * 100;
        max *= 100;
        step = Math.max(0.5, (p.step || 0.01) * 100);
      }
      if (signed && /stage/i.test(`${p.label} ${p.dlabel || ""}`)) {
        min = Math.max(min ?? -6, -6);
        max = Math.min(max ?? 6, 6);
      }
      min = min ?? (signed ? -6 : 0);
      max = max ?? (unit === "%" ? 100 : unit === "x" ? 5 : signed ? 6 : 100);
      const kind = signed ? "signed" : unit === "%" ? "pct" : unit === "x" ? "x" : "plain";
      const dec = (String(step).split(".")[1] || "").length;
      return {
        v: Number.parseFloat(m[1] + m[2]),
        min,
        max,
        step,
        kind,
        fmt: v => {
          const n = +(+v).toFixed(Math.min(dec, 4));
          return (signed ? (n > 0 ? "+" : "") : "") + n + unit;
        },
      };
    }
    S.numOf = numOf;
    const optsOf = p => (p.opts == null ? null : D.opts[p.opts]);
    const ctlAttrs = (rule, p) => `data-rule="${rule.uid}" data-path="${esc(p.path)}"`;
    const chipBtn = (rule, p, v, on, inner, extra = "") =>
      `<button type="button" class="ch${on ? " on" : ""}" data-act="bd-set" ${ctlAttrs(rule, p)} data-v="${esc(v)}" aria-pressed="${on}"${extra}>${inner}</button>`;
    /** One setting as a real control: chips, steppers, sliders, segmented controls, pickers. */
    function control(rule, p) {
      const [name, hint] = nameOf(p);
      const label = esc(name);
      const head = (extra = "") =>
        `<span class="ctl-l">${label}${hint ? ` <small class="dim">${esc(hint)}</small>` : ""}${extra}</span>`;
      if (!canEdit(p)) {
        return `<div class="ctl ro">${head()}<span class="ctl-v">${S.h.val(p.value)} ${ic("lock", 11)}</span></div>`;
      }
      if (p.control === "boolean") {
        const tb = TARGET_BOOL[p.label];
        if (tb) {
          return `<div class="ctl">${tb[0] === "Me" ? `<span class="ctl-l">Who is affected</span>` : head()}<div class="seg">${[
            ["Yes", tb[0]],
            ["No", tb[1]],
          ]
            .map(
              ([v, l]) =>
                `<button type="button" data-act="bd-set" ${ctlAttrs(rule, p)} data-v="${v}" class="${p.value === v ? "on" : ""}" aria-pressed="${p.value === v}">${l}</button>`,
            )
            .join("")}</div></div>`;
        }
        return `<button type="button" class="sw-row" role="switch" aria-checked="${p.value === "Yes"}" data-act="bd-set" ${ctlAttrs(rule, p)} data-v="${p.value === "Yes" ? "No" : "Yes"}"><span>${label}${hint ? `<small>${esc(hint)}</small>` : ""}</span><i class="sw" aria-hidden="true"></i></button>`;
      }
      const opts = optsOf(p);
      if (opts && (p.control === "select" || p.control === "multi-select")) {
        const multi = p.control === "multi-select";
        const cur = new Set(String(p.value).split(/,\s*/));
        const list = opts.filter(x => x !== "UNKNOWN" && !(multi && x === "NONE"));
        const attr = multi ? ` data-multi="1"` : "";
        let inner = null;
        if (list.every(x => STAT[x])) {
          inner = list
            .map(x => chipBtn(rule, p, x, cur.has(x), `<i style="background:${STAT[x]}"></i>${esc(S.STATN[x])}`, attr))
            .join("");
        } else if (list.filter(x => x !== "NONE").every(x => STATUS[x] || x === "FAINT")) {
          inner = list
            .map(x =>
              chipBtn(
                rule,
                p,
                x,
                cur.has(x),
                STATUS[x]
                  ? `<i class="sb" style="background:${STATUS[x][1]}">${STATUS[x][0]}</i>${esc(nice(x))}`
                  : esc(nice(x)),
                attr,
              ),
            )
            .join("");
        } else if (list.filter(x => TYPES[x]).length >= 10) {
          inner = list
            .map(x => chipBtn(rule, p, x, cur.has(x), TYPES[x] ? S.h.tchip(x) : esc(nice(x)), `${attr} data-ty="1"`))
            .join("");
        } else if (list.filter(x => WEATHER[x]).length >= 3) {
          inner = list
            .map(x =>
              chipBtn(
                rule,
                p,
                x,
                cur.has(x),
                WEATHER[x]
                  ? `<i class="wxi" style="color:${WEATHER[x][2]}">${WEATHER[x][0]}</i>${esc(WEATHER[x][1])}`
                  : esc(nice(x)),
                attr,
              ),
            )
            .join("");
        } else if (list.length <= 14) {
          inner = list.map(x => chipBtn(rule, p, x, cur.has(x), esc(nice(x)), attr)).join("");
        }
        if (inner) {
          return `<div class="ctl">${head(multi ? ` <small class="dim">pick one or more</small>` : "")}<div class="chips${list.filter(x => TYPES[x]).length >= 10 ? " types" : ""}" role="group" aria-label="${label}">${inner}</div></div>`;
        }
        return multi
          ? `<div class="ctl">${head()}<button type="button" class="pick" data-act="param" ${ctlAttrs(rule, p)}>${S.h.val(p.value)} <span class="dim">· change</span></button></div>`
          : `<div class="ctl">${head()}<select class="slt" data-bd-sel ${ctlAttrs(rule, p)} aria-label="${label}">${opts.map(x => `<option value="${esc(x)}"${x === p.value ? " selected" : ""}>${esc(nice(x))}</option>`).join("")}</select></div>`;
      }
      const n = p.control === "number" || p.control === "slider" ? numOf(p) : null;
      if (n) {
        const shownV =
          n.kind === "signed"
            ? n.fmt(n.v).replace("-", "−")
            : n.kind === "x"
              ? `×${n.v}`
              : n.kind === "pct"
                ? `${n.v}%`
                : n.kind === "frac"
                  ? n.fmt(n.v)
                  : String(n.v);
        const stepper = `<div class="stepr" role="group" aria-label="${label}"><button type="button" class="stepr-b" data-act="bd-step" ${ctlAttrs(rule, p)} data-d="-1" aria-label="Less"${n.v - n.step < n.min - 1e-9 ? " disabled" : ""}>${n.kind === "signed" ? "▼" : "−"}</button><output class="stepr-v${n.kind === "signed" ? (n.v > 0 ? " up" : n.v < 0 ? " down" : "") : ""}" data-tick="in:${rule.uid}:${esc(p.path)}">${esc(shownV)}</output><button type="button" class="stepr-b" data-act="bd-step" ${ctlAttrs(rule, p)} data-d="1" aria-label="More"${n.v + n.step > n.max + 1e-9 ? " disabled" : ""}>${n.kind === "signed" ? "▲" : "+"}</button></div>`;
        const slider =
          n.kind === "pct" || n.kind === "x"
            ? `<input type="range" class="rng" data-bd-range ${ctlAttrs(rule, p)} min="${n.min}" max="${n.max}" step="${n.step}" value="${n.v}" aria-label="${label}">`
            : "";
        return `<div class="ctl num">${head()}<div class="ctl-r">${stepper}${slider}</div></div>`;
      }
      if (p.control === "move" || p.control === "ability") {
        return `<div class="ctl">${head()}<button type="button" class="pick" data-act="bd-pick" ${ctlAttrs(rule, p)}>${esc(p.value === "None" ? "Pick one…" : p.value)} <span class="dim">· change</span></button></div>`;
      }
      return `<div class="ctl">${head()}<input type="text" class="txt" data-bd-text ${ctlAttrs(rule, p)} value="${esc(p.value)}" spellcheck="false" aria-label="${label}"><small class="dim">${p.control === "move-list" ? "Move names, separated by commas" : p.control === "number-list" ? "Numbers, separated by commas" : "Press Enter to apply"}</small></div>`;
    }
    /** Why a rule is not fully built from blocks, with its real fine print (the Unpack section below says what Unpack
     * can't do). Empty for a rule that is fully built or saved as plain blocks. */
    const builtHtml = rule => {
      if (!rule.bucket || rule.bucket === "full" || rule.unpacked) {
        return "";
      }
      const b = S.block(rule);
      const parts = [];
      S.followUps(rule).forEach(f =>
        parts.push(`Its follow-up “${f.text}” is not a block yet: the game keeps it as one ready-made piece.`),
      );
      if (rule.legacy) {
        parts.push(`A built-in condition still lives in the game’s code: ${rule.legacy}.`);
      }
      if (rule.scope === "package") {
        parts.push("It works as one piece inside the game engine and can’t be taken apart.");
      }
      const fine = [
        ...(b.guards || []).map(g => (D.guards.find(x => x.id === g) || { label: g }).label),
        ...(b.feas || []),
      ];
      if (parts.length === 0 && fine.length === 0) {
        parts.push(
          {
            partly: "A safety rule, a fine-print note or a built-in condition still lives in the game’s code.",
            packageOnly: "It is kept whole on purpose: it works as one piece.",
            engineQuery: "The game engine answers it when it asks; there is nothing to rebuild.",
            notStarted: "It is not described as blocks yet.",
          }[rule.bucket] || "Part of it still lives in the game’s code.",
        );
      }
      const head = {
        partly: "Why it is Partly",
        packageOnly: "Why it is one piece",
        engineQuery: "Why it is one piece",
        notStarted: "Why it isn’t built yet",
      }[rule.bucket];
      const lead =
        rule.bucket === "partly"
          ? "What you change here is blocks. This fine print stays in the game’s code and can’t be changed:"
          : "";
      return `<section class="in-sec built b-${rule.bucket}"><h4>${head || "Why it isn’t fully built from blocks"}</h4>${lead ? `<p class="bl">${lead}</p>` : ""}<ul class="fp">${parts.map(t => `<li>${esc(t)}</li>`).join("")}${fine.map(t => `<li class="lock">${esc(t)}</li>`).join("")}</ul></section>`;
    };
    /** The rule as one sentence: moment, conditions, chance, what it does and its follow-ups. */
    const sentence = rule => {
      const ph = S.effectPhrase(rule, false);
      const conds =
        rule.conds.length > 0
          ? `, if ${rule.conds
              .map(n => S.h.nodeText(rule, n).replace(/^(The|My|A|An) /, m => m.toLowerCase()))
              .join(" and ")}`
          : rule.legacy
            ? ", if its built-in condition holds"
            : "";
      const what = ph.html ? ph.html.replace(/<[^>]+>/g, "") : S.block(rule).l.toLowerCase();
      const fu = S.followUps(rule)
        .map(f => `, then ${f.text}`)
        .join("");
      return `${S.whenLabel(rule)}${conds}: ${S.rolls(rule) ? `${rule.chance}% chance to ` : ""}${what}${fu}.`.replace(
        /\bi\b(?=[\s’'])/g,
        "I",
      );
    };
    S.ruleSentenceFull = sentence;
    S.h.inspector = rule => {
      const a = S.ab();
      const n = a.rules.indexOf(rule) + 1;
      const b = S.block(rule);
      const cat = catOf(b);
      const settings = rule.params.filter(p => p.path !== rule.chanceParam && !S.condShaped(rule, p));
      // What it does: every setting the phrase uses and every value. Advanced (counted): the other on/off switches and
      // optional settings left unset. Fixed values are listed read-only there; unset fixed ones the game ignores.
      const used = S.effectPhrase(rule, true).used || new Set();
      const isAdv = p =>
        (p.control === "boolean" && !TARGET_BOOL[p.label] && !used.has(p.path))
        || (p.control !== "boolean" && !S.isSet(p));
      const core = settings.filter(p => canEdit(p) && !isAdv(p));
      const adv = settings.filter(p => canEdit(p) && isAdv(p));
      const fixed = settings.filter(p => !canEdit(p) && S.isSet(p));
      const open = state.expanded.has(`adv:${rule.uid}`);
      const users = S.usersOf(rule.b).filter(u => u[0] !== state.cur);
      const guards = (b.guards || []).map(g => (D.guards.find(x => x.id === g) || { label: g }).label);
      const fu = S.followUps(rule);
      const st = stationOf(rule);
      // A rule just added (from the palette or copied) can start from the settings of any ability that uses its block.
      const starts =
        rule.added && rule.b != null
          ? S.usagesOf(rule.b)
              .filter(u => u[0] !== state.cur)
              .slice(0, 8)
          : [];
      const startHtml =
        starts.length > 1
          ? `<section class="in-sec"><h4>Start from <span class="dim">the settings of</span></h4><div class="from">${starts
              .map(([id, i]) => {
                const raw = S.raw(id);
                const r = S.get(id).rules[i];
                const on = rule.from === raw.n;
                return `<button type="button" class="chip${on ? " on" : ""}" data-act="bd-from" data-rule="${rule.uid}" data-id="${id}" data-i="${i}" aria-pressed="${on}" title="${esc(sentence(r))}">${esc(S.fixName(raw.n))}<small>${esc(
                  tilesOf(r)
                    .map(t => `${t.main}${t.sub && t.cls !== "num" ? ` ${t.sub}` : ""}`)
                    .join(", ")
                    .slice(0, 34),
                )}</small></button>`;
              })
              .join("")}</div></section>`
          : "";
      const built = builtHtml(rule);
      return `<div class="ins" style="--cc:${cat[1]}">
  <div class="in-head"><span class="cd-n num">${n}</span><span class="in-cat">${svg(cat[2], 14)}${esc(b.cat || "Other")}</span>${S.h.bucketBadge(rule)}</div>
  <h3 class="in-t">${esc(b.l)}</h3>
  <div class="in-pv"><span class="in-k">Rule preview</span><p class="in-s">${esc(sentence(rule))}</p></div>
  <section class="in-sec"><h4>When</h4><button type="button" class="in-when" data-act="when" data-rule="${rule.uid}" data-tip="Change when it runs">${ic(st, 15)}<span><b>${esc(S.whenLabel(rule))}</b><small>${esc(COL[st][1])}</small></span><span class="dim">Change ${ic("chev", 12)}</span></button></section>
  <section class="in-sec"><h4>Only if <span class="dim">${rule.conds.length === 0 && !rule.legacy ? "· every time" : ""}</span></h4><div class="in-conds cl">${S.h.conds(rule, { noAdd: true, noDel: !(rule.unpacked || rule.unpack === 1) })}${
    rule.unpacked || rule.unpack === 1
      ? `<button type="button" class="cdadd" data-act="cadd" data-rule="${rule.uid}">${ic("plus", 12)} condition</button>`
      : `<span class="in-lock">${ic("lock", 11)}<span>Its trigger is built into the game, so its conditions can’t change yet.</span></span>`
  }</div></section>
  ${
    rule.chance == null
      ? ""
      : `<section class="in-sec"><h4>Chance <span class="dim">each time it triggers</span></h4><div class="in-ch">${ring(rule.chance, 46, `data-tick-ring="${rule.uid}"`)}<input type="range" class="rng" data-bd-chance data-rule="${rule.uid}" min="1" max="100" step="1" value="${rule.chance}" aria-label="Chance"><div class="pre">${[10, 20, 30, 50, 100].map(v => `<button type="button" class="chip${rule.chance === v ? " on" : ""}" data-act="bd-chance" data-rule="${rule.uid}" data-v="${v}">${v === 100 ? "Always" : `${v}%`}</button>`).join("")}</div></div></section>`
  }
  ${startHtml}${core.length > 0 ? `<section class="in-sec"><h4>What it does</h4><div class="ctls">${core.map(p => control(rule, p)).join("")}</div></section>` : ""}
  ${
    fu.length > 0
      ? `<section class="in-sec"><h4>Then</h4>${fu.map(f => `<div class="in-fu">${ring(f.pct, 30)}<div><b>${esc(f.text)}</b><small>${ic("lock", 11)} Fixed by the game: it takes this follow-up as one ready choice (${esc(f.what)}, ${f.pct}%${f.turns == null ? "" : `, ${f.turns} turns`}) or none, so its chance and turns can’t be changed yet.</small></div></div>`).join("")}</section>`
      : ""
  }
  ${
    adv.length + fixed.length > 0
      ? `<section class="in-sec adv"><button type="button" class="in-more" data-act="bd-adv" data-rule="${rule.uid}" aria-expanded="${open}">${ic("chev", 12)}Advanced settings <em class="num">${adv.length + fixed.length}</em></button>${open ? `<div class="ctls">${adv.map(p => control(rule, p)).join("")}${fixed.map(p => control(rule, p)).join("")}</div>` : ""}</section>`
      : ""
  }
  ${built}${S.h.unpack(rule)}
  ${!built && ((b.feas || []).length > 0 || guards.length > 0 || rule.legacy) ? `<section class="in-sec"><h4>Fine print</h4><ul class="fp">${guards.map(g => `<li class="lock">${esc(g)}</li>`).join("")}${(b.feas || []).map(f => `<li>${esc(f)}</li>`).join("")}${rule.legacy ? `<li>Built-in condition: ${esc(rule.legacy)}</li>` : ""}</ul></section>` : ""}
  <section class="in-sec"><h4>Also used by ${users.length} other abilit${users.length === 1 ? "y" : "ies"}</h4><div class="hold">${users
    .slice(0, 10)
    .map(u => `<button type="button" class="chip" data-act="open" data-id="${u[0]}">${esc(u[1])}</button>`)
    .join(
      "",
    )}${users.length > 10 ? `<span class="chip">+${users.length - 10}</span>` : ""}${users.length > 0 ? "" : `<span class="muted">Only this ability uses it.</span>`}</div></section>
  <div class="rd-acts"><button type="button" class="btn sm icon" data-act="bd-move" data-rule="${rule.uid}" data-d="-1"${n <= 1 ? " disabled" : ""} aria-label="Move it earlier in the list" data-tip="Move it earlier in the list">${ic("up", 12)}</button><button type="button" class="btn sm icon" data-act="bd-move" data-rule="${rule.uid}" data-d="1"${n >= a.rules.length ? " disabled" : ""} aria-label="Move it later in the list" data-tip="Move it later in the list">${ic("down", 12)}</button><button type="button" class="btn sm" data-act="rdup" data-rule="${rule.uid}">Duplicate</button><button type="button" class="btn sm bad" data-act="rdel" data-rule="${rule.uid}">Remove rule</button></div>
</div>`;
    };

    /* ================= events ================= */
    const setVal = (t, v, key) => S.ops.setParam(t.dataset.rule, t.dataset.path, v, key);
    root.addEventListener("click", e => {
      const t = e.target.closest("[data-act^='bd-'], .ef[data-ef]");
      if (!t || !root.contains(t)) {
        return;
      }
      if (t.matches(".ef[data-ef]")) {
        if (placing && !placing.drag && placing.tile === t.dataset.ef) {
          stopPlacing();
          return;
        }
        stopPlacing();
        if (startPlacing(srcOf(t), t.dataset.label)) {
          placing.tile = t.dataset.ef;
          t.classList.add("on");
          paintPlacing();
        }
        return;
      }
      const act = t.dataset.act;
      if (state.draft && !/^bd-(tab|cat|cancel|adv|node)$/.test(act)) {
        S.toast(BUSY);
        return;
      }
      const rule = t.dataset.rule ? S.findRule(t.dataset.rule) : null;
      switch (act) {
        case "bd-sel-comp": {
          const ci = Number(t.dataset.compIdx);
          if (Number.isInteger(ci) && ci >= 0) {
            state.sel = `comp:${ci}`;
            S.render();
          }
          return true;
        }
        case "bd-sel-prim": {
          const pi = Number(t.dataset.primIdx);
          if (Number.isInteger(pi) && pi >= 0) {
            state.sel = `prim:${pi}`;
            S.render();
          }
          return true;
        }
        case "bd-rm-prim": {
          const pi = Number(t.dataset.primIdx);
          if (Number.isInteger(pi) && pi >= 0) {
            S.edit(ab => {
              if (!ab.extra || !Array.isArray(ab.extra.rules) || pi >= ab.extra.rules.length) {
                return;
              }
              ab.extra.rules.splice(pi, 1);
              ab.extra.count = Math.max(0, (ab.extra.count || 1) - 1);
              if (ab.extra.count === 0) {
                ab.extra = null;
              }
            });
          }
          return true;
        }
        case "bd-sel-mod": {
          const mi = Number(t.dataset.modIdx);
          if (Number.isInteger(mi) && mi >= 0) {
            state.sel = `mod:${mi}`;
            S.render();
          }
          return true;
        }
        case "bd-rm-mod": {
          const mi = Number(t.dataset.modIdx);
          if (Number.isInteger(mi) && mi >= 0) {
            S.edit(ab => {
              if (!ab.extra || !Array.isArray(ab.extra.modifiers) || mi >= ab.extra.modifiers.length) {
                return;
              }
              ab.extra.modifiers.splice(mi, 1);
              ab.extra.count = Math.max(0, (ab.extra.count || 1) - 1);
              if (ab.extra.count === 0) {
                ab.extra = null;
              }
            });
          }
          return true;
        }
        case "bd-item-donor": {
          pal.itemDonor = t.dataset.itemKey || null;
          pal.donor = null;
          drawDock();
          return true;
        }
        case "bd-copy-item-rule": {
          const ik = t.dataset.itemKey;
          const ri = Number(t.dataset.ri || 0);
          const donors = [...(env?.donorItems?.(pal.dq || "") || []), ...(env?.donorItems?.("", true) || [])];
          const dItem = donors.find(x => x.key === ik);
          const ruleObj = dItem?.rules?.[ri];
          if (ruleObj) {
            S.edit(ab => {
              ab.extra = ab.extra || {
                includes: [],
                mechanics: [],
                componentRules: [],
                composition: [],
                rules: [],
                count: 0,
              };
              ab.extra.composition = ab.extra.composition || [];
              ab.extra.composition.push(JSON.parse(JSON.stringify(ruleObj.comp)));
              ab.extra.count =
                (ab.extra.includes?.length || 0)
                + (ab.extra.mechanics?.length || 0)
                + (ab.extra.componentRules?.length || 0)
                + (ab.extra.composition?.length || 0)
                + (ab.extra.rules?.length || 0)
                + (ab.extra.modifiers?.length || 0);
              state.sel = `comp:${ab.extra.composition.length - 1}`;
            });
          }
          return true;
        }
        case "bd-rm-comp": {
          const ci = Number(t.dataset.compIdx);
          if (Number.isInteger(ci) && ci >= 0) {
            S.edit(ab => {
              if (!ab.extra || !Array.isArray(ab.extra.composition) || ci >= ab.extra.composition.length) {
                return;
              }
              ab.extra.composition.splice(ci, 1);
              ab.extra.count =
                (ab.extra.includes?.length || 0)
                + (ab.extra.mechanics?.length || 0)
                + (ab.extra.componentRules?.length || 0)
                + (ab.extra.composition?.length || 0)
                + (ab.extra.rules?.length || 0)
                + (ab.extra.modifiers?.length || 0);
              if (ab.extra.count === 0) {
                ab.extra = null;
              }
            });
          }
          return true;
        }
        case "bd-node": {
          const col = $(`.bc[data-station="${t.dataset.station}"]`);
          if (!col?.classList.contains("has")) {
            S.toast(
              `Nothing happens at “${esc(COL[t.dataset.station][1])}” yet. Drag an effect onto it, or click an effect and then this moment.`,
            );
            break;
          }
          col.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
          col.classList.remove("ping");
          void col.offsetWidth;
          col.classList.add("ping");
          break;
        }
        case "bd-cancel":
          stopPlacing();
          break;
        case "bd-set": {
          const p = rule.params.find(x => x.path === t.dataset.path);
          let v = t.dataset.v;
          if (t.dataset.multi) {
            const cur = String(p.value)
              .split(/,\s*/)
              .filter(x => x && x !== "None" && x !== "NONE");
            const next = cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v];
            if (next.length === 0) {
              S.toast("Keep at least one.");
              return;
            }
            const order = optsOf(p) || [];
            v = next.sort((x, y) => order.indexOf(x) - order.indexOf(y)).join(", ");
          }
          setVal(t, v);
          S.endEditRun();
          break;
        }
        case "bd-step": {
          const p = rule.params.find(x => x.path === t.dataset.path);
          const n = numOf(p);
          const v = Math.max(n.min, Math.min(n.max, n.v + +t.dataset.d * n.step));
          let out = n.fmt(v);
          // A stat change of 0 does nothing; the stepper skips over it.
          if (n.kind === "signed" && v === 0 && /stage/i.test(p.label)) {
            out = n.fmt(v + +t.dataset.d * n.step);
          }
          setVal(t, out, `step${t.dataset.rule}${t.dataset.path}`);
          break;
        }
        case "bd-chance":
          S.ops.setChance(t.dataset.rule, +t.dataset.v);
          S.endEditRun();
          break;
        case "bd-from":
          S.ops.reseed(t.dataset.rule, [+t.dataset.id, +t.dataset.i]);
          break;
        case "bd-adv": {
          const k = `adv:${t.dataset.rule}`;
          if (state.expanded.has(k)) {
            state.expanded.delete(k);
          } else {
            state.expanded.add(k);
          }
          S.emit();
          break;
        }
        case "bd-move": {
          const a = S.realAb();
          const i = a.rules.findIndex(r => r.uid === t.dataset.rule);
          S.ops.moveRule(t.dataset.rule, i + +t.dataset.d);
          break;
        }
        case "bd-pick": {
          const p = rule.params.find(x => x.path === t.dataset.path);
          const names = p.control === "ability" ? D.abilities.map(x => x.n) : env.moves ? env.moves() : [];
          S.listPop(t, {
            title: p.dlabel || p.label,
            placeholder: p.control === "ability" ? "Search abilities…" : "Search moves…",
            items: q => {
              const k = S.norm(q);
              return (
                names
                  .filter(x => !k || S.norm(x).includes(k))
                  .slice(0, 60)
                  .map(
                    x =>
                      `<button type="button" class="opt${x === p.value ? " on" : ""}" data-v="${esc(x)}"><span>${esc(x)}</span></button>`,
                  )
                  .join("") || `<div class="empty">Nothing matches.</div>`
              );
            },
            onPick: v => S.ops.setParam(rule.uid, p.path, v),
          });
          break;
        }
        case "bd-play":
          play($("[data-try]")?.value || state.trySit);
          break;
        case "bd-stop":
          state.sc = { ...state.sc, on: false, sit: null };
          state.play = null;
          S.emit();
          break;
        case "bd-min":
          pal.min = !pal.min;
          drawDock();
          // The board changed width: the text box re-fits its lines.
          $(".ers-desc")?.dispatchEvent(new Event("input", { bubbles: true }));
          break;
        case "bd-tab":
          pal.tab = t.dataset.tab;
          drawDock();
          $("input[data-dk]", dock)?.focus({ preventScroll: true });
          break;
        case "bd-cat":
          pal.cat = t.dataset.cat || null;
          pal.q = "";
          drawDock();
          break;
        case "bd-clearq":
          if (pal.tab === "copy") {
            pal.dq = "";
            pal.itemDonor = null;
            pal.donor = null;
          } else {
            pal.q = "";
          }
          drawDock();
          $("input[data-dk]", dock)?.focus({ preventScroll: true });
          break;
        case "bd-donor":
          pal.itemDonor = null;
          pal.donor = +t.dataset.id;
          drawDock();
          break;
        case "bd-copyone": {
          const don = S.get(+t.dataset.id);
          const rule = don?.rules.find(r => r.uid === t.dataset.uid);
          if (don && rule) {
            const uid = S.ops.placeRule({ from: [don.id, rule.uid] }, rule.when);
            if (uid) {
              state.sel = uid;
              S.emit();
              S.toast(`Added “${esc(S.block(rule).l)}” from ${esc(don.name)}.`, "Undo", () => S.undo());
            }
          }
          break;
        }
        case "bd-copyall": {
          const don = S.get(+t.dataset.id);
          S.ops.copyAll(don.id);
          S.toast(
            `Copied ${don.rules.length === 1 ? "the rule" : `all ${don.rules.length} rules`} of ${esc(don.name)}.`,
            "Undo",
            () => S.undo(),
          );
          break;
        }
      }
    });
    root.addEventListener("input", e => {
      const t = e.target;
      if (t.matches("[data-bd-range]")) {
        const p = S.findRule(t.dataset.rule)?.params.find(x => x.path === t.dataset.path);
        if (p) {
          setVal(t, numOf(p).fmt(+t.value), `rng${t.dataset.rule}${t.dataset.path}`);
        }
      } else if (t.matches("[data-bd-chance]")) {
        S.ops.setChance(t.dataset.rule, +t.value, `chance${t.dataset.rule}`);
      }
    });
    root.addEventListener("change", e => {
      const t = e.target;
      if (t.matches("[data-bd-sel]")) {
        setVal(t, t.value);
        S.endEditRun();
      } else if (t.matches("[data-bd-range], [data-bd-chance]")) {
        S.endEditRun();
      } else if (t.matches("[data-try]")) {
        state.trySit = t.value;
        if (state.sc.on) {
          play(t.value);
        }
      } else if (t.matches("[data-bd-text]")) {
        setVal(t, t.value.trim() || "None");
        S.endEditRun();
      }
    });
    document.addEventListener(
      "keydown",
      e => {
        if (e.key === "Escape" && placing && root.isConnected) {
          stopPlacing();
          e.stopPropagation();
        }
      },
      true,
    );

    /* ================= after every render: numbers tick ================= */
    const seen = new Map();
    const tickTo = (el, from, to) => {
      const m = /^([^\d−-]*)([−-]?[\d.]+)(.*)$/.exec(el.textContent);
      if (!m || calm() || !el.animate) {
        return;
      }
      el.animate(
        [
          { transform: "translateY(-35%)", opacity: 0.2 },
          { transform: "none", opacity: 1 },
        ],
        {
          duration: 220,
          easing: "cubic-bezier(.2,.8,.2,1)",
        },
      );
      const a0 = Number.parseFloat(String(from).replace("−", "-"));
      const a1 = Number.parseFloat(m[2].replace("−", "-"));
      if (Number.isNaN(a0) || Number.isNaN(a1) || a0 === a1) {
        return;
      }
      const dec = (m[2].split(".")[1] || "").length;
      const t0 = performance.now();
      const step = now => {
        const k = Math.min(1, (now - t0) / 240);
        const v = a0 + (a1 - a0) * (1 - (1 - k) ** 3);
        el.textContent = `${m[1]}${(v < 0 ? "−" : "") + Math.abs(v).toFixed(dec)}${m[3]}`;
        if (k < 1 && el.isConnected) {
          requestAnimationFrame(step);
        }
      };
      requestAnimationFrame(step);
      void to;
    };
    S.afterRender = () => {
      if (state.view !== "ability") {
        stopPlacing();
        return;
      }
      const now = new Map();
      for (const el of $$("[data-tick]")) {
        const k = el.dataset.tick;
        const m = /([−-]?[\d.]+)/.exec(el.textContent);
        const v = m ? m[1] : el.textContent;
        if (!now.has(k)) {
          now.set(k, v);
        }
        if (seen.has(k) && seen.get(k) !== v) {
          tickTo(el, seen.get(k), v);
        }
      }
      for (const el of $$("[data-tick-ring]")) {
        const k = `ring:${el.dataset.tickRing}`;
        const v = el.querySelector("b")?.firstChild?.textContent || "";
        if (seen.has(k) && seen.get(k) !== v) {
          tickTo(el.querySelector("b"), seen.get(k), v);
          el.classList.remove("bump");
          void el.offsetWidth;
          el.classList.add("bump");
        }
        now.set(k, v);
      }
      seen.clear();
      now.forEach((v, k) => seen.set(k, v));
      const key = `${state.cur}:${S.realAb()?.rules.length}`;
      if (key !== pal.key || !dock.innerHTML) {
        pal.key = key;
        drawDock();
      }
    };
  }

  window.erAbilityStudioBoard = { install };
})();
