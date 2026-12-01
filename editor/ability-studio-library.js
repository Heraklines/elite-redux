/*
 * Ability Studio: the library rail, an optional advanced panel (closed by default). Every block, condition and moment,
 * draggable onto the rules, plus "Copy from" (the rules of another ability). While a piece is held, the rules that can
 * take it light up and the ones that can't say why (the reasons come from composition-builder.js through S.whyWhen /
 * S.whyCond). Works on both ways of showing the rules: each rule sits in a `[data-row]` inside `.stage .rules-host`.
 */
(() => {
  function install(S) {
    const D = S.D;
    const { esc, state, WHEN, COND, GROUPS } = S;
    const root = S.root;
    const $ = (s, r = root) => r.querySelector(s);
    const $$ = (s, r = root) => [...r.querySelectorAll(s)];
    const store = {
      get: k => {
        try {
          return localStorage.getItem(k);
        } catch {
          return null;
        }
      },
      set: (k, v) => {
        try {
          localStorage.setItem(k, v);
        } catch {
          /* private window */
        }
      },
    };
    const L = {
      open: store.get("ers.lib.open") === "1",
      tab: store.get("ers.lib.tab") || "blocks",
      q: "",
      donor: null,
    };
    const BUSY = "Apply or discard the AI draft first.";
    const on = () =>
      root.isConnected
      && state.view === "ability"
      && !(typeof matchMedia === "function" && matchMedia("(max-width:1000px)").matches);
    const host = () => $(".stage .rules-host");
    const afterRender = () => {
      draw();
      $$(".fl-lib").forEach(b => {
        b.classList.toggle("on", L.open);
        b.setAttribute("aria-pressed", String(L.open));
      });
    };
    const gd = g => `<i class="gd" style="background:${(GROUPS[g] || GROUPS.Other)[1]}"></i>`;
    const condText = c => S.condText(c);
    const KNOWS = {
      move: "the move",
      other: "the other Pokémon",
      damage: "the damage",
      stat: "the stat",
      stages: "the stat change",
      status: "the status",
      weather: "the weather",
      terrain: "the terrain",
      ally: "my ally",
      tag: "the battle effect",
      hitResult: "how the hit went",
      hits: "the hit count",
    };

    /* ---------- the "Copy from" tab: copy rules of another ability ---------- */
    let nameIdx = null;
    /** Abilities named in this ability's own text. ER descriptions are very often literally "Crystalline Armor + Rough Skin." */
    function namedIn(a) {
      if (!/\+/.test(a.desc)) {
        return [];
      }
      if (!nameIdx) {
        nameIdx = new Map();
        D.abilities.forEach(x => {
          const k = S.norm(x.n).trim();
          if (x.r.length > 0 && !nameIdx.has(k)) {
            nameIdx.set(k, x.id);
          }
        });
      }
      const out = [];
      a.desc.split(/\s*\+\s*|[.;]\s*/).forEach(part => {
        const id = nameIdx.get(S.norm(part).trim());
        if (id && id !== a.id && !out.includes(id)) {
          out.push(id);
        }
      });
      return out;
    }
    function donorAb(a) {
      if (L.donor == null || L.donor === a.id || !S.raw(L.donor)) {
        const named = namedIn(a)[0];
        const p = named
          ? { id: named }
          : ["Static", "Intimidate", "Flame Body"]
              .map(n => D.abilities.find(x => x.n === n && x.r.length > 0))
              .find(x => x && x.id !== a.id);
        L.donor = (p || D.abilities.find(x => x.id !== a.id && x.r.length > 0)).id;
      }
      return S.get(L.donor);
    }
    const vals = (rule, n) =>
      rule.params
        .filter(p => p.path !== rule.chanceParam && S.isSet(p) && !p.locked && !S.condShaped(rule, p))
        .slice(0, n)
        .map(p => `<span class="sv">${p.value === "Yes" ? `✓ ${esc(p.label)}` : S.h.val(p.value)}</span>`)
        .join("");
    function borrowList(a, q) {
      const don = donorAb(a);
      const named = namedIn(a);
      let h = "";
      if (q) {
        const res = S.searchAbilities(q, 6).filter(x => x.id !== a.id && x.r);
        h +=
          `<div class="lg">Abilities</div>`
          + (res
            .map(
              x =>
                `<button type="button" class="c-ab${x.id === don.id ? " on" : ""}" data-lc="donor" data-id="${x.id}"><b>${esc(x.n)}</b><small>${x.r} rule${x.r === 1 ? "" : "s"}</small></button>`,
            )
            .join("") || `<p class="ln">No ability with that name.</p>`);
      } else {
        const open = state.open
          .filter(id => id !== a.id && !named.includes(id) && S.get(id) && S.get(id).rules.length > 0)
          .slice(0, 4);
        const chips = l =>
          `<div class="c-qp">${l.map(id => `<button type="button" class="chip${id === don.id ? " on" : ""}" data-lc="donor" data-id="${id}">${esc(S.get(id).name)}</button>`).join("")}</div>`;
        if (named.length > 0) {
          h += `<div class="lg">Named in this ability’s text</div>${chips(named)}`;
        }
        if (open.length > 0) {
          h += `<div class="lg">Open abilities</div>${chips(open)}`;
        }
      }
      const nd = don.rules.length;
      h += `<div class="c-donor"><div class="c-dn"><span class="btitle">Copy from</span><b>${esc(don.name)}</b></div>${don.desc ? `<p class="c-dd">${esc(don.desc)}</p>` : ""}<button type="button" class="c-all" data-lc="addall">+ Copy ${nd === 1 ? "its rule" : `all ${nd} rules`} to this ability</button></div>
    <div class="lg">Or one rule at a time</div>`;
      return (
        h
        + don.rules
          .map(
            (r, i) =>
              `<button type="button" class="lp c-mini" data-lk="rule" data-from="${don.id}" data-idx="${i}"><b class="sr">${esc(S.block(r).l)}</b><span class="c-mp k-when">${esc(S.whenLabel(r))}</span>${r.conds.length > 0 || r.legacy ? `<span class="c-mp k-cond">${esc(S.h.condsText(r))}</span>` : ""}${r.chance != null && r.chance < 100 ? `<span class="c-mp k-chance num">${r.chance}% chance</span>` : ""}<span class="c-mp k-eff">${esc(S.block(r).l)}${vals(r, 3) ? ` <span class="svs">${vals(r, 3)}</span>` : ""}</span></button>`,
          )
          .join("")
      );
    }

    function list() {
      const q = L.q.trim();
      const k = S.norm(q);
      const a = S.realAb();
      if (L.tab === "from") {
        return a ? borrowList(a, q) : "";
      }
      if (L.tab === "blocks") {
        const res = S.searchBlocks(q, 60);
        return (
          `<div class="lg">${q ? `${res.length}${res.length === 60 ? "+" : ""} matching` : "Most used first"}</div>`
          + (res
            .map(x => {
              const w = x.b.w && WHEN[x.b.w];
              return `<button type="button" class="lp k-eff" data-lk="block" data-b="${x.i}"><b>${esc(x.b.l)}</b><small>${gd(w ? w.group : "Other")}<span>${esc(w ? w.label : "Built-in moment")}</span><em class="num">${x.b.n}</em></small></button>`;
            })
            .join("") || `<p class="ln">No block matches. Try fewer words, or ask the AI below.</p>`)
        );
      }
      if (L.tab === "conds") {
        let h = "";
        let g = null;
        if (!k || "chance percent roll random sometimes".includes(k)) {
          h += `<div class="lg">Chance</div><button type="button" class="lp k-chance" data-lk="chance"><b>…% chance</b><small><span>Rolled each time the rule would trigger</span></small></button>`;
        }
        for (const c of D.conds) {
          if (c.escapeHatch || c.id === "rng.chance") {
            continue;
          }
          const text = condText(c);
          if (k && !S.norm(`${text} ${c.group} ${(c.synonyms || []).join(" ")}`).includes(k)) {
            continue;
          }
          if (c.group !== g) {
            g = c.group;
            h += `<div class="lg">${esc(g)}</div>`;
          }
          const need = [...new Set((c.requires || []).filter(x => KNOWS[x]).map(x => KNOWS[x]))];
          h += `<button type="button" class="lp k-cond" data-lk="cond" data-id="${c.id}"><b>${esc(text)}</b>${need.length > 0 ? `<small><span>Needs ${esc(need.join(" and "))}</span></small>` : ""}</button>`;
        }
        return h || `<p class="ln">No condition matches.</p>`;
      }
      let h = "";
      let g = null;
      for (const w of D.whens) {
        if (k && !S.norm(`${w.label} ${w.group} ${(w.synonyms || []).join(" ")}`).includes(k)) {
          continue;
        }
        if (w.group !== g) {
          g = w.group;
          h += `<div class="lg">${gd(g)}${esc(g)}</div>`;
        }
        h += `<button type="button" class="lp k-when${w.kind === "calc" ? " calc" : ""}${w.composable ? "" : " nc"}" data-lk="when" data-id="${w.id}"${w.composable ? "" : ` title="Listed for planning only: not offered for new rules yet"`}><b>${esc(w.label)}</b>${w.composable ? "" : "<small><span>Not offered for new rules yet</span></small>"}</button>`;
      }
      return h || `<p class="ln">No moment matches.</p>`;
    }
    const HINT = {
      blocks: "Drag a block between two rules to add a rule there, or click it to add one at the end.",
      conds: "Drag a condition onto a rule. Rules that can take it light up.",
      whens: "Drag a moment onto a rule to change when it runs.",
      from: "Drag a rule between two rules to copy it there, or click it to copy it at the end.",
    };
    const TABS = [
      ["blocks", "Blocks", () => D.blocks.length],
      ["conds", "Conditions", () => D.conds.filter(c => !c.escapeHatch && c.id !== "rng.chance").length],
      ["whens", "When", () => D.whens.length],
      ["from", "Copy from", () => "ability"],
    ];
    const PH = {
      blocks: "Search blocks — heal, burn, priority…",
      conds: "Search conditions — HP, contact, weather…",
      whens: "Search moments — entry, hit, end of turn…",
      from: "Copy from which ability?",
    };

    let rail = null;
    function draw() {
      if (!rail) {
        rail = document.createElement("aside");
        rail.className = "lib";
        rail.setAttribute("aria-label", "Library");
        rail.hidden = true;
      }
      if (rail.parentNode !== root) {
        root.appendChild(rail);
      }
      const show = L.open && on();
      rail.hidden = !show;
      root.classList.toggle("lib-open", show);
      if (!show) {
        return;
      }
      // Under the studio's header, down the left edge of the studio; the rules make room for it (.lib-open).
      const sh = $(".sh");
      rail.style.top = `${Math.max(0, sh ? sh.getBoundingClientRect().bottom : 48)}px`;
      rail.style.left = `${Math.max(0, root.getBoundingClientRect().left)}px`;
      const ae = document.activeElement;
      const keep = ae?.classList?.contains("ers-libq");
      const pos = keep ? ae.selectionStart : 0;
      const sc = rail.querySelector(".ll") ? rail.querySelector(".ll").scrollTop : 0;
      rail.innerHTML = `<div class="lh"><b>Library</b><span class="sp"></span><button type="button" class="btn ghost icon sm" data-lc="close" aria-label="Close the library" title="Close">✕</button></div>
    <div class="ltabs" role="tablist">${TABS.map(([key, n, c]) => `<button type="button" role="tab" aria-selected="${L.tab === key}" class="${L.tab === key ? "on" : ""}" data-lc="tab" data-t="${key}">${n}<span class="num">${c()}</span></button>`).join("")}</div>
    <div class="lq"><input class="ers-libq" type="search" placeholder="${PH[L.tab]}" value="${esc(L.q)}" aria-label="Search the library"></div>
    <div class="ll">${list()}</div><p class="lf">${HINT[L.tab]}</p>`;
      rail.querySelector(".ll").scrollTop = L.tab === L.lastTab ? sc : 0;
      L.lastTab = L.tab;
      const q = $(".ers-libq", rail);
      q.oninput = () => {
        L.q = q.value;
        draw();
      };
      if (keep) {
        q.focus();
        q.setSelectionRange(pos, pos);
      }
    }
    const toggle = v => {
      L.open = v == null ? !L.open : v;
      store.set("ers.lib.open", L.open ? "1" : "0");
      S.emit();
    };
    // Once before each render (this listener is registered before the shell's), so the rules are laid out with the
    // rail already open or closed; once after it, for the Library buttons.
    S.on(() => {
      draw();
      requestAnimationFrame(afterRender);
    });
    addEventListener("resize", () => requestAnimationFrame(draw));
    addEventListener(
      "scroll",
      () =>
        requestAnimationFrame(() => {
          const sh = $(".sh");
          if (rail && !rail.hidden && sh) {
            rail.style.top = `${Math.max(0, sh.getBoundingClientRect().bottom)}px`;
          }
        }),
      { passive: true },
    );

    /* ---------- applying a piece ---------- */
    const ruleIdx = uid => S.realAb().rules.findIndex(r => r.uid === uid);
    const defaults = id => {
      const params = {};
      for (const p of COND[id].params) {
        params[p.id] = p.default;
      }
      return params;
    };
    /** Why piece `kind` (with its data) can't go onto rule `uid`; empty when it can. */
    function why(kind, d, uid) {
      const r = S.findRule(uid);
      if (!r) {
        return "";
      }
      if (r.building) {
        return "This rule is still being assembled.";
      }
      if (kind === "cond") {
        return S.whyCond(r, { block: d.id, params: defaults(d.id) });
      }
      if (kind === "chance") {
        return r.chance == null ? "" : "This rule already has a chance. Click its number to change it.";
      }
      if (kind === "when") {
        return S.whyWhen(r, d.id);
      }
      return "";
    }
    function apply(kind, d, uid) {
      if (state.draft) {
        S.toast(BUSY);
        return;
      }
      const w = why(kind, d, uid);
      if (w) {
        S.toast(esc(w));
        return;
      }
      if (kind === "cond") {
        S.ops.addCond(uid, d.id);
      } else if (kind === "chance") {
        S.ops.setChance(uid, 30);
      } else if (kind === "when") {
        S.ops.setWhen(uid, d.id);
      }
      S.toast(
        kind === "cond"
          ? `Added “${esc(condText(COND[d.id]))}” to rule ${ruleIdx(uid) + 1}.`
          : kind === "chance"
            ? `Rule ${ruleIdx(uid) + 1} now rolls a 30% chance: click it to change it.`
            : `Rule ${ruleIdx(uid) + 1} now runs “${esc(WHEN[d.id].label)}”.`,
        "Undo",
        () => S.undo(),
      );
    }
    function addPiece(d, at) {
      if (state.draft) {
        S.toast(BUSY);
        return;
      }
      if (d.kind === "rule") {
        const from = S.get(d.from);
        S.ops.copyRule(d.from, from.rules[d.idx].uid, at);
        S.toast(`Copied a rule of ${esc(from.name)}. Click it to fine-tune its settings.`, "Undo", () => S.undo());
        return;
      }
      const uid = S.ops.addRule(d.b, at);
      const n = S.realAb().rules.findIndex(r => r.uid === uid) + 1;
      S.toast(`Added rule ${n}. Click it to fine-tune its settings.`, "Undo", () => S.undo());
    }

    /* ---------- drag and drop ---------- */
    let drag = null;
    let swallow = false;
    const inserts = kind => kind === "block" || kind === "rule";
    const pieceData = el => ({
      kind: el.dataset.lk,
      b: +el.dataset.b,
      id: el.dataset.id,
      from: +el.dataset.from,
      idx: +el.dataset.idx,
      label: el.querySelector("b").textContent,
    });
    function begin() {
      const g = (drag.ghost = document.createElement("div"));
      g.className = `lghost ${drag.el.className.replace(/\b(lp|c-mini)\b/g, "").trim()}`;
      g.innerHTML = `<b>${esc(drag.d.label)}</b><small></small>`;
      root.appendChild(g);
      root.classList.add("lib-dragging", `lib-${drag.d.kind}`);
      const f = host();
      drag.flow = f;
      if (f && !inserts(drag.d.kind)) {
        // mark every rule as able or not able to take the piece
        $$("[data-row][data-rule]", f).forEach(n => {
          const u = n.dataset.rule;
          const ok = !why(drag.d.kind, drag.d, u);
          $$(`[data-rule="${u}"]`, f).forEach(x => x.classList.add(ok ? "lib-can" : "lib-cant"));
        });
      }
      if (f && inserts(drag.d.kind)) {
        const line = (drag.line = document.createElement("div"));
        line.className = "lline";
        line.hidden = true;
        root.appendChild(line);
      }
    }
    function move(e) {
      drag.ghost.style.transform = `translate(${e.clientX + 14}px,${e.clientY + 12}px)`;
      const f = drag.flow;
      const small = drag.ghost.querySelector("small");
      drag.target = null;
      drag.at = null;
      $$(".lib-over").forEach(x => x.classList.remove("lib-over", "lib-no"));
      if (!f) {
        return;
      }
      const fr = f.getBoundingClientRect();
      const inside =
        e.clientX >= fr.left && e.clientX <= fr.right && e.clientY >= fr.top - 20 && e.clientY <= fr.bottom + 20;
      if (inserts(drag.d.kind)) {
        if (!inside) {
          drag.line.hidden = true;
          small.textContent = "";
          return;
        }
        // Rows show grouped by moment, so the drop place is the rule's own position, not the row's.
        const rows = $$("[data-row][data-rule]", f);
        const count = S.realAb().rules.length;
        let at = count;
        let y = rows.length > 0 ? Math.max(...rows.map(x => x.getBoundingClientRect().bottom)) + 6 : fr.top + 40;
        for (const row of rows) {
          const r = row.getBoundingClientRect();
          if (e.clientY < r.top + r.height / 2) {
            at = ruleIdx(row.dataset.rule);
            y = r.top - 5;
            break;
          }
        }
        const gr = f.getBoundingClientRect();
        Object.assign(drag.line.style, { left: `${gr.left}px`, width: `${gr.width}px`, top: `${y}px` });
        drag.line.hidden = false;
        drag.at = at;
        const verb = drag.d.kind === "rule" ? "copy it" : "add it";
        small.textContent = at === count ? `Drop to ${verb} as the last rule` : `Drop to ${verb} as rule ${at + 1}`;
        return;
      }
      drag.ghost.style.visibility = "hidden";
      const el = document.elementFromPoint(e.clientX, e.clientY);
      drag.ghost.style.visibility = "";
      const n = el?.closest?.(".stage .rules-host [data-rule]");
      if (!n) {
        small.textContent = "";
        return;
      }
      const uid = n.dataset.rule;
      const w = why(drag.d.kind, drag.d, uid);
      $$(`[data-rule="${uid}"]`, f).forEach(x => x.classList.add("lib-over", ...(w ? ["lib-no"] : [])));
      small.textContent = w || `Drop to put it on rule ${ruleIdx(uid) + 1}`;
      drag.ghost.classList.toggle("no", !!w);
      drag.target = w ? null : uid;
    }
    function end(commit) {
      const d = drag;
      drag = null;
      if (!d?.on) {
        return;
      }
      d.ghost.remove();
      if (d.line) {
        d.line.remove();
      }
      root.classList.remove("lib-dragging", "lib-block", "lib-cond", "lib-when", "lib-chance", "lib-rule");
      $$(".lib-can,.lib-cant,.lib-over,.lib-no").forEach(x =>
        x.classList.remove("lib-can", "lib-cant", "lib-over", "lib-no"),
      );
      if (!commit) {
        return;
      }
      if (inserts(d.d.kind) && d.at != null) {
        addPiece(d.d, d.at);
      } else if (d.target) {
        apply(d.d.kind, d.d, d.target);
      }
    }
    document.addEventListener("pointerdown", e => {
      const p = e.target.closest?.(".lib .lp");
      if (!p || e.button !== 0 || !root.contains(p)) {
        return;
      }
      drag = { el: p, d: pieceData(p), id: e.pointerId, sx: e.clientX, sy: e.clientY, on: false };
    });
    document.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.id) {
        return;
      }
      if (!drag.on) {
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) {
          return;
        }
        if (state.draft) {
          drag = null;
          S.toast(BUSY);
          return;
        }
        drag.on = true;
        begin();
      }
      e.preventDefault();
      move(e);
    });
    document.addEventListener("pointerup", e => {
      if (drag && e.pointerId === drag.id) {
        if (drag.on) {
          end(true);
          swallow = true;
          setTimeout(() => {
            swallow = false;
          }, 0);
        } else {
          drag = null;
        }
      }
    });
    document.addEventListener("pointercancel", () => end(false));
    document.addEventListener(
      "keydown",
      e => {
        if (e.key === "Escape" && drag && drag.on) {
          e.stopPropagation();
          end(false);
        }
      },
      true,
    );

    /* ---------- clicks ---------- */
    root.addEventListener(
      "click",
      e => {
        const t = e.target.closest?.("[data-lc], .lib .lp, .fl-lib");
        if (!t) {
          return;
        }
        if (swallow) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (t.classList.contains("fl-lib")) {
          e.preventDefault();
          e.stopPropagation();
          S.closePop();
          toggle();
          if (L.open) {
            setTimeout(() => {
              const q = $(".ers-libq");
              if (q) {
                q.focus();
              }
            }, 30);
          }
          return;
        }
        const lc = t.dataset.lc;
        if (lc === "close") {
          toggle(false);
          return;
        }
        if (lc === "tab") {
          L.tab = t.dataset.t;
          store.set("ers.lib.tab", L.tab);
          L.q = "";
          draw();
          return;
        }
        if (lc === "donor") {
          L.donor = +t.dataset.id;
          L.q = "";
          draw();
          return;
        }
        if (lc === "addall") {
          if (state.draft) {
            S.toast(BUSY);
            return;
          }
          const don = donorAb(S.realAb());
          S.ops.copyAll(don.id);
          S.toast(
            `Added ${don.rules.length === 1 ? "the rule" : `all ${don.rules.length} rules`} of ${esc(don.name)}.`,
            "Undo",
            () => S.undo(),
          );
          return;
        }
        const d = pieceData(t);
        if (inserts(d.kind)) {
          const i = state.sel ? ruleIdx(state.sel) : -1;
          addPiece(d, i >= 0 ? i + 1 : null);
          return;
        }
        if (!state.sel) {
          S.toast("Drag it onto a rule, or click a rule first and then click this.");
          return;
        }
        apply(d.kind, d, state.sel);
      },
      true,
    );
  }

  window.erAbilityStudioLibrary = { install };
})();
