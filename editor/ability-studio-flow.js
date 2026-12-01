/*
 * Ability Studio: the Flow view. The ability drawn as a wiring diagram: WHEN → IF → chance → DO, one wire per rule;
 * rules that share a moment fan out of one node. What-if sends a signal down the wires that respond; an AI draft
 * draws its new wires in. Narrow screens get the same rules as cards (no wires).
 */
(() => {
  function install(S) {
    const { esc, state, GROUPS } = S;
    const root = S.root;
    const sk = w => `<span class="sk" style="width:${w}px"></span>`;
    const keyOf = r => (r.building === 1 ? `b:${r.uid}` : r.when || `h:${r.hook}`);
    function ring(rule) {
      const c = rule.chance;
      const C = 2 * Math.PI * 17;
      const fl = (state.flash.has(`${rule.uid}:chance`) ? " flash" : "") + (S.isMark(rule.uid, "chance") ? " new" : "");
      if (c == null) {
        return `<span class="thru" title="No chance roll — it always applies"></span>`;
      }
      return `<button type="button" class="ring${fl}" data-act="chance" data-rule="${rule.uid}" title="Chance each time it triggers"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="17" class="tr"/><circle cx="22" cy="22" r="17" class="ar" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - Math.min(100, c) / 100)).toFixed(1)}"/></svg><b class="num">${c}%</b></button>`;
    }
    const curve = (p, q) => {
      const dx = Math.max(18, (q[0] - p[0]) * 0.5);
      return `M${p[0].toFixed(1)},${p[1].toFixed(1)} C${(p[0] + dx).toFixed(1)},${p[1].toFixed(1)} ${(q[0] - dx).toFixed(1)},${q[1].toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}`;
    };
    /** Draws the wires between the WHEN, IF, chance and DO nodes of every rule. */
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
        const from = w.classList.contains("bus") ? [at(w, "r")[0], at(i, "l")[1]] : at(w, "r");
        h +=
          path(from, at(i, "l"), `a ${st === "no" ? "reach" : st}`, uid)
          + path(at(i, "r"), at(c, "l"), `b ${st}${dead}`, uid)
          + path(at(c, "r"), at(d, "l"), `c ${st}${dead}`, uid);
        if (st === "yes" || st === "roll" || st === "no") {
          // one journey of 1.8 s: travel each wire, pause briefly in the node it reaches; a skipped rule's pulse dies at its conditions
          const legs =
            st === "no"
              ? [curve(from, at(i, "l"))]
              : [curve(from, at(i, "l")), curve(at(i, "r"), at(c, "l")), curve(at(c, "r"), at(d, "l"))];
          const T = 1.8;
          legs.forEach((d0, k) => {
            const b0 = (k * 0.55).toFixed(2);
            const last = k === legs.length - 1;
            h += `<circle class="pulse ${st}${last && st === "no" ? " die" : ""}" r="${last && st !== "no" ? 4 : 3.2}" opacity="0"><animateMotion dur="0.5s" begin="${b0}s;p${uid}${k}.end+${(T - 0.5).toFixed(2)}s" id="p${uid}${k}" fill="freeze" path="${d0}" calcMode="spline" keyTimes="0;1" keySplines=".45 0 .35 1"/><animate attributeName="opacity" dur="0.5s" begin="${b0}s;p${uid}${k}.end+${(T - 0.5).toFixed(2)}s" values="1;1;0" keyTimes="0;.8;1" fill="freeze"/></circle>`;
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
    // Hovering a rule (or a moment of the band strip) lights up its wires and nodes.
    root.addEventListener("mouseover", e => {
      const n = e.target.closest?.(".stage.dir-A [data-rule], .band .ts[data-uids]");
      const f = flowEl();
      if (!f) {
        return;
      }
      const uid = n && (n.dataset.rule || n.dataset.uids);
      if (f._hl === uid) {
        return;
      }
      f._hl = uid;
      const stage = f.closest(".stage") || f;
      stage.querySelectorAll(".hl").forEach(x => x.classList.remove("hl"));
      [...(uid ? uid.split(" ") : []), state.sel]
        .filter(Boolean)
        .forEach(u =>
          stage.querySelectorAll(`[data-rule="${u}"],.nw[data-uids~="${u}"]`).forEach(x => x.classList.add("hl")),
        );
    });
    S.dirs.A = {
      name: "Flow",
      render(el, a) {
        if (a.rules.length === 0) {
          el.innerHTML = `<div class="fl-empty"><div class="ghost"><span>When<br><b>something happens</b></span><i></i><span>If<br><b>conditions hold</b></span><i></i><span>Chance<br><b>maybe a roll</b></span><i></i><span>Do<br><b>the effect</b></span></div>
        <h3>This ability does nothing yet</h3><p>Tell the AI below what it should do, or pick a block yourself.</p><div class="fl-acts"><button type="button" class="btn" data-act="radd">+ Add a rule from the library</button><button type="button" class="btn fl-lib" aria-label="Library of blocks, conditions and moments">▤ Library</button></div></div>${S.h.dock(a)}`;
          return;
        }
        if (innerWidth < 760) {
          el.innerHTML = `<div class="fl-cards">${a.rules.map((r, i) => S.h.ruleCard(r, i)).join("")}</div><button type="button" class="btn fl-add" data-act="radd">+ Add a rule</button>${S.h.dock(a)}`;
          return;
        }
        // group rules by moment, keeping first-appearance order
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
        let row = 1;
        let h = "";
        for (const g of groups) {
          const r0 = g.rules[0][0];
          const m = GROUPS[S.whenGroup(r0)] || GROUPS.Other;
          const kind = S.whenKind(r0);
          const uids = g.rules.map(x => x[0].uid);
          const neww =
            g.rules.every(x => S.isNewRule(x[0].uid))
            || uids.some(u => S.isMark(u, "when") || state.flash.has(`${u}:when`));
          h += `<div class="nd nw${g.rules.length > 4 ? " bus" : ""}${neww ? " isnew" : ""}${kind === "calc" ? " calc" : ""}" data-flip="w:${esc(g.k)}" data-uids="${uids.join(" ")}" style="grid-row:${row} / span ${g.rules.length};--g:${m[1]}"><div class="nw-in"><span class="nw-g">${m[0]}</span>${r0.building === 1 ? sk(130) : `<button type="button" class="nw-l" data-act="when" data-rule="${r0.uid}" data-group="${uids.join(",")}" title="Change when ${uids.length > 1 ? `these ${uids.length} rules run` : "this rule runs"}">${esc(S.whenLabel(r0))}</button>`}<small>${kind === "calc" ? "while the game works out a number" : "when this happens"}</small></div>
        <button type="button" class="nw-add" data-act="radd" data-station="${S.place(r0).station}" data-title="Add a rule at this moment" aria-label="Add another rule at this moment" title="Add another rule at this moment">+</button></div>`;
          for (const [r, i] of g.rules) {
            const ev = S.evalRule(r);
            const b = r.building;
            const isnew = S.isNewRule(r.uid) ? " isnew" : "";
            const sel = state.sel === r.uid ? " sel" : "";
            const idle = ev && !ev.rel ? " idle" : "";
            const st = ev ? ev.fire : S.isNewRule(r.uid) ? "draw" : "";
            const unpacked = r.unpacked
              ? ` <span class="nd-up" title="Unpacked: saved as plain WHEN / IF / DO blocks">blocks</span>`
              : "";
            h += `<div class="nd ni${isnew}${sel}${idle}" data-flip="i:${r.uid}" data-rule="${r.uid}" data-act="sel" style="grid-row:${row}">${b && b < 3 ? sk(120) : (r.conds.length > 0 || r.legacy ? "" : `<span class="always">always</span>`) + S.h.conds(r, { ev })}</div>
          <div class="nc${idle}" data-flip="c:${r.uid}" data-rule="${r.uid}" style="grid-row:${row}">${b && b < 4 ? `<span class="thru"></span>` : ring(r)}</div>
          <div class="nd ndo${isnew}${sel}${idle}${state.flash.has(r.uid) ? " added" : ""}" data-flip="d:${r.uid}" data-rule="${r.uid}" data-st="${st}" data-act="sel" style="grid-row:${row}">${b ? `<span class="mk ol"><span class="sk" style="width:20px;height:10px"></span></span>` : S.h.mark(r)}<div class="nd-b">${b ? `<span class="do"><span class="lbl">${esc(S.block(r).l)}</span>${sk(90)}</span>` : S.h.does(r)}${r.from && r.added ? `<div class="rc-from">settings copied from ${esc(r.from)} — adjust them</div>` : ""}</div>
            <div class="nd-r">${ev ? S.h.fire(ev) : ""}${unpacked}<span class="nd-n num" title="Rule ${i + 1}">${i + 1}</span><span class="rc-acts"><button type="button" data-act="sel" data-rule="${r.uid}" title="Details and fine print" aria-label="Details">ⓘ</button><button type="button" data-act="rdup" data-rule="${r.uid}" title="Duplicate" aria-label="Duplicate">⧉</button><button type="button" data-act="rdel" data-rule="${r.uid}" title="Remove" aria-label="Remove">✕</button></span></div></div>`;
            row++;
          }
        }
        const n = a.rules.length;
        el.innerHTML = `<div class="flow${n <= 2 ? " big" : n > 8 ? " dense" : ""}"><div class="fl-cols"><span>When</span><span>If</span><span>Chance</span><span>Do<span class="fl-acts"><button type="button" class="fl-lib" aria-label="Library of blocks, conditions and moments" title="Drag blocks, conditions and moments onto the diagram">▤ Library</button><button type="button" class="fl-addr" data-act="radd">+ Add a rule</button></span></span></div><div class="fl-body"><svg class="wires" aria-hidden="true"></svg><div class="fl-grid">${h}</div></div></div>${S.h.dock(a)}`;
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
