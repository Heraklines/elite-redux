/*
 * Ability Studio: the two ways to show an ability's rules, WHEN → IF → CHANCE → DO.
 *  - Sentences (S, the default): one readable row per rule, grouped under the moment it runs at. Every part is a
 *    clickable word (the tokens of ability-studio-shell.js) that opens a small popover.
 *  - Diagram (A): the same rules as a wiring diagram; rules that share a moment fan out of one node. A situation picked
 *    in the Test tab sends a signal down the wires that respond. It shows the same tokens.
 * Both put every rule in an element with `data-row` (the library rail drops between them) inside `.rules-host`.
 */
(() => {
  function install(S) {
    const { esc, state, GROUPS } = S;
    const root = S.root;
    const keyOf = r => (r.building === 1 ? `b:${r.uid}` : r.when || `h:${r.hook}`);
    /** Rules grouped by moment, in order of first appearance: [{ k, rules: [[rule, index]] }]. */
    const groupsOf = a => {
      const groups = [];
      const seen = new Map();
      a.rules.forEach((r, i) => {
        const k = keyOf(r);
        if (!seen.has(k)) {
          seen.set(k, groups.length);
          groups.push({ k, rules: [] });
        }
        groups[seen.get(k)].rules.push([r, i]);
      });
      return groups;
    };
    const empty = () =>
      `<div class="fl-empty"><h3>This ability does nothing yet</h3><p>Describe what it should do in the box above, or add a rule yourself: pick when it happens, then what it does.</p><button type="button" class="btn pri" data-act="radd">+ Add a rule</button></div>`;
    const extra = a =>
      a.extra?.count
        ? `<p class="xnote">+ ${a.extra.count} part${a.extra.count > 1 ? "s" : ""} made in the blueprint editor, kept exactly as saved (the Checks tab reads ${a.extra.count > 1 ? "them" : "it"} out).</p>`
        : "";
    const unpackedBadge = r =>
      r.unpacked ? `<span class="bfb full" title="Saved as plain When / If / Do blocks">Blocks</span>` : "";
    const menuBtn = (r, i) =>
      `<button type="button" class="row-m" data-act="rmenu" data-rule="${r.uid}" aria-label="More for rule ${i + 1}" title="Details, duplicate, remove">⋯</button>`;

    /* ---------- sentences ---------- */
    function row(r, i, problems) {
      const ev = S.evalRule(r);
      const cls = [
        "row",
        state.sel === r.uid ? "sel" : "",
        S.isNewRule(r.uid) ? "isnew" : "",
        state.flash.has(r.uid) ? "added" : "",
        ev && !ev.rel ? "idle" : "",
        ev ? `f-${ev.fire}` : "",
        problems[i + 1] ? "warn" : "",
      ]
        .filter(Boolean)
        .join(" ");
      // Only the parts that say something: no "always" for no condition, no "every time" for no roll.
      const lead = [
        r.conds.length > 0 || r.legacy || (r.building && r.building < 3) ? S.h.ifPart(r, ev) : "",
        S.rolls(r) || (r.building && r.building < 4) ? S.h.chanceTok(r) : "",
      ].filter(Boolean);
      return `<li class="${cls}" data-rule="${r.uid}" data-row data-act="sel" tabindex="0" data-flip="r:${r.uid}"><span class="row-n num" title="Rule ${i + 1}">${i + 1}</span>
      <div class="row-s">${lead.join(`<span class="sep" aria-hidden="true">·</span>`)}${lead.length > 0 ? `<span class="sep" aria-hidden="true">→</span>` : ""}${S.h.doPart(r, lead.length === 0)}</div>
      <div class="row-r">${S.h.quietAdds(r)}${ev ? S.h.fire(ev) : ""}${unpackedBadge(r)}${menuBtn(r, i)}</div>${
        problems[i + 1] ? `<p class="row-w">Can’t be saved yet: ${esc(problems[i + 1])}</p>` : ""
      }${r.from && r.added ? `<p class="row-from">Settings copied from ${esc(r.from)}: adjust them.</p>` : ""}</li>`;
    }
    function sentences(el, a) {
      if (a.rules.length === 0) {
        el.innerHTML = `${empty()}${extra(a)}`;
        return;
      }
      const problems = state.draft ? {} : S.ruleProblems(S.realAb());
      el.innerHTML = `<div class="sl rules-host">${groupsOf(a)
        .map(g => {
          const r0 = g.rules[0][0];
          const m = GROUPS[S.whenGroup(r0)] || GROUPS.Other;
          const calc = S.whenKind(r0) === "calc";
          const rules = g.rules.map(x => x[0]);
          return `<section class="mg${calc ? " calc" : ""}" style="--g:${m[1]}" data-uids="${rules.map(r => r.uid).join(" ")}" data-flip="g:${esc(g.k)}"><div class="mg-h"><i class="mg-dot" aria-hidden="true"></i>${S.h.whenTok(rules)}${calc ? `<span class="mg-k">while the game works out a number</span>` : ""}<span class="sp"></span><button type="button" class="mg-add" data-act="radd" data-when="${esc(r0.when || "")}" title="Add another rule at this moment">+ Add here</button></div><ol class="mg-rows">${g.rules.map(([r, i]) => row(r, i, problems)).join("")}</ol></section>`;
        })
        .join("")}</div>${extra(a)}`;
    }
    S.dirs.S = { name: "Sentences", render: sentences };

    /* ---------- diagram ---------- */
    const curve = (p, q) => {
      const dx = Math.max(18, (q[0] - p[0]) * 0.5);
      return `M${p[0].toFixed(1)},${p[1].toFixed(1)} C${(p[0] + dx).toFixed(1)},${p[1].toFixed(1)} ${(q[0] - dx).toFixed(1)},${q[1].toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}`;
    };
    /** Draws the wires between the WHEN, IF, chance and DO nodes of every rule (a rule with no condition skips IF). */
    function wires(el) {
      const body = el.querySelector(".fl-body");
      const svg = el.querySelector(".wires");
      if (!body || !svg) {
        return;
      }
      const grid = el.querySelector(".fl-grid");
      const W = body.offsetWidth;
      const H = body.offsetHeight;
      const gx = grid.offsetLeft;
      const gy = grid.offsetTop;
      const at = (n, side) => [
        gx + n.offsetLeft + (side === "l" ? 0 : n.offsetWidth),
        gy + n.offsetTop + n.offsetHeight / 2,
      ];
      svg.setAttribute("width", W);
      svg.setAttribute("height", H);
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const path = (a, b, cls, uid) =>
        `<path class="w ${cls}" data-rule="${uid}" d="${curve(a, b)}" pathLength="1"/><circle class="port ${cls}" data-rule="${uid}" cx="${b[0].toFixed(1)}" cy="${b[1].toFixed(1)}" r="2.6"/>`;
      let h = "";
      for (const d of el.querySelectorAll(".ndo[data-rule]")) {
        const uid = d.dataset.rule;
        const w = el.querySelector(`.nw[data-uids~="${uid}"]`);
        const i = el.querySelector(`.ni[data-rule="${uid}"]`);
        const c = el.querySelector(`.nc[data-rule="${uid}"]`);
        if (!w || !i || !c) {
          continue;
        }
        const st = d.dataset.st || "";
        const dead = st === "no" ? " dead" : "";
        const noIf = i.classList.contains("none");
        const from = w.classList.contains("bus") ? [at(w, "r")[0], at(noIf ? c : i, "l")[1]] : at(w, "r");
        const legs = noIf
          ? [[from, at(c, "l"), "a"]]
          : [
              [from, at(i, "l"), "a"],
              [at(i, "r"), at(c, "l"), "b"],
            ];
        legs.push([at(c, "r"), at(d, "l"), "c"]);
        legs.forEach(([p, q, k], n) => {
          h += path(p, q, `${k} ${n === 0 && st === "no" ? "reach" : st}${n > 0 ? dead : ""}`, uid);
        });
        if (st === "yes" || st === "roll" || st === "no") {
          // One journey of 1.8 s: travel each wire, pause in the node it reaches; a skipped rule's pulse dies at IF.
          const run = st === "no" ? legs.slice(0, 1) : legs;
          const T = 1.8;
          run.forEach(([p, q], k) => {
            const b0 = (k * 0.55).toFixed(2);
            const last = k === run.length - 1;
            h += `<circle class="pulse ${st}${last && st === "no" ? " die" : ""}" r="${last && st !== "no" ? 4 : 3.2}" opacity="0"><animateMotion dur="0.5s" begin="${b0}s;p${uid}${k}.end+${(T - 0.5).toFixed(2)}s" id="p${uid}${k}" fill="freeze" path="${curve(p, q)}" calcMode="spline" keyTimes="0;1" keySplines=".45 0 .35 1"/><animate attributeName="opacity" dur="0.5s" begin="${b0}s;p${uid}${k}.end+${(T - 0.5).toFixed(2)}s" values="1;1;0" keyTimes="0;.8;1" fill="freeze"/></circle>`;
          });
        }
      }
      svg.innerHTML = h;
      if (state.sel) {
        el.querySelectorAll(`.w[data-rule="${state.sel}"],.port[data-rule="${state.sel}"]`).forEach(x =>
          x.classList.add("hl"),
        );
      }
    }
    const flowEl = () => root.querySelector(".stage.dir-A .flow");
    let t = 0;
    let wasNarrow = innerWidth < 760;
    addEventListener("resize", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (!root.isConnected) {
          return;
        }
        const n = innerWidth < 760;
        if (n !== wasNarrow) {
          wasNarrow = n;
          S.emit();
        } else if (flowEl()) {
          wires(flowEl());
        }
      }, 80);
    });
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => flowEl() && wires(flowEl()));
    }
    // Hovering a rule (or a moment of the turn strip) lights up its row, its wires and its nodes.
    root.addEventListener("mouseover", e => {
      const n = e.target.closest?.(".stage [data-rule], .sh .ts[data-uids]");
      const host = root.querySelector(".stage .rules-host");
      if (!host) {
        return;
      }
      const uid = n && (n.dataset.rule || n.dataset.uids);
      if (host._hl === uid) {
        return;
      }
      host._hl = uid;
      host.querySelectorAll(".hl").forEach(x => x.classList.remove("hl"));
      [...(uid ? uid.split(" ") : []), state.sel]
        .filter(Boolean)
        .forEach(u =>
          host.querySelectorAll(`[data-rule="${u}"],.nw[data-uids~="${u}"]`).forEach(x => x.classList.add("hl")),
        );
    });
    /** Below this width the four columns don't fit: the rules show as sentences instead. */
    const DIAGRAM_MIN = 640;
    S.dirs.A = {
      name: "Diagram",
      render(el, a) {
        if (a.rules.length === 0) {
          el.innerHTML = `${empty()}${extra(a)}`;
          return;
        }
        if (el.clientWidth > 0 && el.clientWidth < DIAGRAM_MIN) {
          sentences(el, a);
          el.insertAdjacentHTML(
            "afterbegin",
            `<p class="xnote">The diagram needs more room: close the side panel or the library to see it. Showing sentences.</p>`,
          );
          return;
        }
        const problems = state.draft ? {} : S.ruleProblems(S.realAb());
        let line = 1;
        let h = "";
        for (const g of groupsOf(a)) {
          const r0 = g.rules[0][0];
          const m = GROUPS[S.whenGroup(r0)] || GROUPS.Other;
          const calc = S.whenKind(r0) === "calc";
          const rules = g.rules.map(x => x[0]);
          const uids = rules.map(r => r.uid);
          const neww =
            rules.every(r => S.isNewRule(r.uid)) || uids.some(u => S.isMark(u, "when") || state.flash.has(`${u}:when`));
          h += `<div class="nd nw${g.rules.length > 4 ? " bus" : ""}${neww ? " isnew" : ""}${calc ? " calc" : ""}" data-flip="w:${esc(g.k)}" data-uids="${uids.join(" ")}" style="grid-row:${line} / span ${g.rules.length};--g:${m[1]}"><div class="nw-in">${S.h.whenTok(rules)}<small>${calc ? "while the game works out a number" : "when this happens"}</small></div><button type="button" class="nw-add" data-act="radd" data-when="${esc(r0.when || "")}" aria-label="Add another rule at this moment" title="Add another rule at this moment">+</button></div>`;
          for (const [r, i] of g.rules) {
            const ev = S.evalRule(r);
            const isnew = S.isNewRule(r.uid) ? " isnew" : "";
            const sel = state.sel === r.uid ? " sel" : "";
            const idle = ev && !ev.rel ? " idle" : "";
            const st = ev ? ev.fire : S.isNewRule(r.uid) ? "draw" : "";
            const noIf = r.conds.length === 0 && !r.legacy && !(r.building && r.building < 3);
            h += noIf
              ? `<div class="ni none${idle}" data-rule="${r.uid}" style="grid-row:${line}"><button type="button" class="ni-add" data-act="conds" data-rule="${r.uid}" title="No condition: it happens every time. Click to add one.">+ condition</button></div>`
              : `<div class="nd ni${isnew}${sel}${idle}" data-flip="i:${r.uid}" data-rule="${r.uid}" data-act="sel" style="grid-row:${line}">${S.h.ifPart(r, ev)}</div>`;
            h += `<div class="nc${idle}" data-flip="c:${r.uid}" data-rule="${r.uid}" style="grid-row:${line}">${S.h.chanceTok(r, true)}</div>
          <div class="nd ndo${isnew}${sel}${idle}${state.flash.has(r.uid) ? " added" : ""}${problems[i + 1] ? " warn" : ""}" data-flip="d:${r.uid}" data-rule="${r.uid}" data-row data-st="${st}" data-act="sel" tabindex="0" style="grid-row:${line}">${r.building ? `<span class="mk ol"></span>` : S.h.mark(r)}<div class="nd-b">${S.h.doPart(r)}${problems[i + 1] ? `<p class="row-w">Can’t be saved yet: ${esc(problems[i + 1])}</p>` : ""}${r.from && r.added ? `<p class="row-from">Settings copied from ${esc(r.from)}: adjust them.</p>` : ""}</div>
            <div class="nd-r">${ev ? S.h.fire(ev) : ""}${unpackedBadge(r)}<span class="row-n num" title="Rule ${i + 1}">${i + 1}</span>${menuBtn(r, i)}</div></div>`;
            line++;
          }
        }
        el.innerHTML = `<div class="flow rules-host"><div class="fl-cols" aria-hidden="true"><span>When</span><span>If</span><span>Chance</span><span>Do</span></div><div class="fl-body"><svg class="wires" aria-hidden="true"></svg><div class="fl-grid">${h}</div></div></div>${extra(a)}`;
        wires(el.querySelector(".flow"));
        requestAnimationFrame(() => {
          const f = el.querySelector(".flow");
          if (f) {
            wires(f);
          }
        });
      },
    };
  }

  window.erAbilityStudioFlow = { install };
})();
