/*
 * Ability Studio (Flow view): everything around the rules. One studio header (name, what players read, the turn
 * strip, "Save as new ability"), the rule tokens and their popovers, the guided "Add a rule" picker, the AI input at
 * the top of the rule list (the editor's real AI endpoint, shown step by step), the side panel with its Rule /
 * Pokémon / Test / Checks tabs, the home index of all abilities and the review-changes drawer. The two ways to show the
 * rules (sentences, the wiring diagram) live in ability-studio-flow.js and share the tokens built here.
 *
 * Everything renders inside one root element (class `ers`), which also holds the floating parts (popovers, toasts,
 * the picker, the library rail), so the studio's CSS never leaks into the other editor tabs and the editor's event
 * routing (which stops clicks at the tab's content) still reaches it. A view registers with
 * S.dirs[key] = { name, render(el, a) }.
 */
(() => {
  function install(S, env) {
    const D = S.D;
    const { esc, state, WHEN, COND, GROUPS, TYPES, STATUS, nice, clone } = S;
    const root = (S.root = env.root);
    const $ = (s, r = root) => r.querySelector(s);
    const $$ = (s, r = root) => [...r.querySelectorAll(s)];
    const live = () => root.isConnected;

    /* ================= popovers ================= */
    let popEl = null;
    let popAnchor = null;
    /** A popover whose content follows the ability (re-rendered after every change while it is open). */
    let popLive = null;
    /** The same control after a re-render: matched by what it does and on which rule. */
    const sameControl = el => {
      if (el.isConnected) {
        return el;
      }
      const d = el.dataset || {};
      const sel = ["act", "rule", "path", "cpath", "pid", "tab"]
        .filter(k => d[k] != null)
        .map(k => `[data-${k}="${String(d[k]).replace(/["\\]/g, "\\$&")}"]`)
        .join("");
      return sel ? $(sel) : null;
    };
    const closePop = (S.closePop = (refocus = false) => {
      if (popEl) {
        popEl.remove();
        popEl = null;
        popLive = null;
        S.endEditRun();
        // Keyboard users go back to the token that opened it.
        const back = refocus && popAnchor ? sameControl(popAnchor) : null;
        if (back) {
          back.focus({ preventScroll: true });
        }
        popAnchor = null;
      }
    });
    function place(el, anchor) {
      const r = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const hh = el.offsetHeight;
      const below = innerHeight - r.bottom - 16;
      const above = r.top - 16;
      const up = hh > below && above > below;
      const room = Math.max(160, up ? above : below);
      el.style.maxHeight = `${room}px`;
      el.style.left = `${Math.min(Math.max(8, r.left), innerWidth - w - 8)}px`;
      el.style.top = `${up ? Math.max(8, r.top - Math.min(hh, room) - 6) : r.bottom + 6}px`;
    }
    function pop(anchor, html, onMount, live) {
      closePop();
      const el = document.createElement("div");
      el.className = "pop";
      el.setAttribute("role", "dialog");
      el.innerHTML = html;
      root.appendChild(el);
      place(el, anchor);
      popEl = el;
      popAnchor = anchor;
      popLive = live || null;
      if (onMount) {
        onMount(el);
      }
      const f =
        el.querySelector("[data-focus]")
        || el.querySelector("input, textarea, select, button:not([disabled]), [tabindex='0']");
      if (f) {
        f.focus({ preventScroll: true });
        if (f.select && f.type !== "range" && f.tagName === "INPUT") {
          f.select();
        }
      }
      return el;
    }
    document.addEventListener(
      "pointerdown",
      e => {
        if (popEl && !popEl.contains(e.target)) {
          closePop();
        }
      },
      true,
    );
    /** Tab stays inside an open popover or the picker (they are dialogs); Shift+Tab goes round the other way. */
    const trap = (box, e) => {
      const list = [
        ...box.querySelectorAll(
          "button:not([disabled]), input:not([disabled]), textarea, select, [tabindex='0'], [href]",
        ),
      ].filter(x => !x.closest("[hidden]") && x.offsetParent !== null);
      if (list.length === 0) {
        return;
      }
      const i = list.indexOf(document.activeElement);
      const next = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : i < 0 || i === list.length - 1 ? 0 : i + 1;
      e.preventDefault();
      list[next].focus();
    };

    const roundTo = (v, step) => {
      const d = (String(step).split(".")[1] || "").length;
      return +(+v).toFixed(Math.min(d, 4));
    };
    /** Reads "30%", "1.5x", "+1", "1/8 max HP" into a number plus a way to write it back in the same shape. */
    function parseNum(p) {
      const s = p.value;
      let m = /^(\d+)\/(\d+)(.*)$/.exec(s);
      if (m) {
        const [, num, , rest] = m;
        return {
          v: +m[2],
          unit: "",
          pre: `${num}/`,
          post: rest,
          min: 1,
          max: 16,
          step: 1,
          fmt: v => `${num}/${v}${rest}`,
        };
      }
      m = /^([+-]?)([\d.]+)(%|x)?$/.exec(s);
      if (m) {
        const sign = m[1];
        const unit = m[3] || "";
        let min = p.min;
        let max = p.max;
        let step = p.step || (unit === "x" ? 0.05 : 1);
        if (unit === "%" && max != null && max <= 1) {
          min = (min || 0) * 100;
          max *= 100;
          step = Math.max(0.5, (p.step || 0.01) * 100);
        }
        if (min == null) {
          min = sign ? -6 : 0;
        }
        if (max == null) {
          max = unit === "%" ? 100 : unit === "x" ? 5 : sign ? 6 : 100;
        }
        return {
          v: Number.parseFloat(sign + m[2]),
          unit,
          pre: "",
          post: "",
          min,
          max,
          step,
          signed: !!sign,
          fmt: v => (sign ? (v > 0 ? "+" : "") : "") + v + unit,
        };
      }
      return null;
    }
    function numPop(anchor, o) {
      const pre =
        o.presets
        || (o.unit === "%"
          ? [10, 20, 25, 30, 50, 100]
          : o.unit === "x"
            ? [0.5, 1.2, 1.3, 1.5, 2]
            : o.signed
              ? [-2, -1, 1, 2]
              : []);
      const html = `<h4>${esc(o.title)}</h4><div class="big"><button type="button" class="step" data-d="-1" aria-label="Less">−</button>${o.pre ? `<span class="u">${esc(o.pre)}</span>` : ""}<input type="number" data-focus value="${o.v}" min="${o.min}" max="${o.max}" step="${o.step}" aria-label="${esc(o.title)}"><span class="u">${esc(o.unit === "x" ? "×" : o.unit || o.post || "")}</span><button type="button" class="step" data-d="1" aria-label="More">+</button></div>
  <input type="range" min="${o.min}" max="${o.max}" step="${o.step}" value="${o.v}" aria-label="${esc(o.title)} slider">
  ${pre.length > 0 ? `<div class="pre">${pre.map(x => `<button type="button" class="chip" data-v="${x}">${o.presetLabel ? o.presetLabel(x) : (o.signed && x > 0 ? "+" : "") + x + (o.unit === "x" ? "×" : o.unit || "")}</button>`).join("")}</div>` : ""}
  ${o.hint ? `<p class="hint">${o.hint}</p>` : ""}<div data-bulk></div>`;
      pop(anchor, html, el => {
        const num = $("input[type=number]", el);
        const rng = $("input[type=range]", el);
        const bulk = v => {
          const b = o.bulk(v);
          $("[data-bulk]", el).innerHTML = b
            ? `<div class="bulk"><span>${b.text}</span><button type="button" class="btn sm" data-bulkgo>${b.label}</button></div>`
            : "";
          const g = $("[data-bulkgo]", el);
          if (g) {
            g.onclick = () => {
              b.go();
              closePop();
            };
          }
        };
        const set = (v0, from) => {
          const v = Math.max(o.min, Math.min(o.max, roundTo(v0, o.step)));
          if (Number.isNaN(v)) {
            return;
          }
          if (from !== num) {
            num.value = v;
          }
          if (from !== rng) {
            rng.value = v;
          }
          o.onInput(v);
          if (o.bulk) {
            bulk(v);
          }
        };
        num.oninput = () => set(Number.parseFloat(num.value), num);
        rng.oninput = () => set(Number.parseFloat(rng.value), rng);
        $$(".step", el).forEach(b => {
          b.onclick = () => set(Number.parseFloat(num.value) + +b.dataset.d * o.step);
        });
        $$("[data-v]", el).forEach(b => {
          b.onclick = () => set(+b.dataset.v);
        });
        num.onkeydown = e => {
          if (e.key === "Enter") {
            closePop(true);
          }
        };
      });
    }
    /** Option list. Types and statuses show as their badges; long lists get a filter box. */
    function selPop(anchor, o) {
      const opts = o.options;
      const isType = opts.filter(x => TYPES[x]).length >= 10;
      const cur = new Set(o.multi ? o.value : [o.value]);
      const lab = x => (o.label ? o.label(x) : S.STATN[x] || nice(x));
      const body = isType
        ? `<div class="grid">${opts
            .filter(x => x !== "UNKNOWN")
            .map(
              x =>
                `<button type="button" data-v="${esc(x)}" class="${cur.has(x) ? "on" : ""}">${S.h.tchip(x)}</button>`,
            )
            .join("")}</div>`
        : `${opts.length > 10 ? `<input type="search" data-focus placeholder="Filter…" aria-label="Filter options">` : ""}<div class="opts" style="margin-top:${opts.length > 10 ? 6 : 0}px">${opts
            .map(
              x =>
                `<button type="button" class="opt${cur.has(x) ? " on" : ""}" data-v="${esc(x)}"><span>${STATUS[x] ? `${S.h.val(x)} ` : ""}${esc(lab(x))}</span>${cur.has(x) ? `<span class="tick">✓</span>` : ""}</button>`,
            )
            .join("")}</div>`;
      const done = o.multi
        ? `<div class="pop-f"><button type="button" class="btn sm pri" data-done>Done</button></div>`
        : "";
      pop(anchor, `<h4>${esc(o.title)}</h4>${body}${o.hint ? `<p class="hint">${o.hint}</p>` : ""}${done}`, el => {
        const d = $("[data-done]", el);
        if (d) {
          d.onclick = () => closePop(true);
        }
        $$("[data-v]", el).forEach(b => {
          b.onclick = () => {
            const v = b.dataset.v;
            if (o.multi) {
              if (cur.has(v)) {
                cur.delete(v);
              } else {
                cur.add(v);
              }
              b.classList.toggle("on");
              const t = b.querySelector(".tick");
              if (t) {
                t.remove();
              } else if (!isType) {
                b.insertAdjacentHTML("beforeend", `<span class="tick">✓</span>`);
              }
              o.onPick([...cur]);
            } else {
              o.onPick(v);
              closePop(true);
            }
          };
        });
        const f = $("input[type=search]", el);
        if (f) {
          f.oninput = () => {
            const k = f.value.toLowerCase();
            $$(".opt", el).forEach(b => {
              b.hidden = !b.textContent.toLowerCase().includes(k);
            });
          };
        }
      });
    }
    function textPop(anchor, o) {
      pop(
        anchor,
        `<h4>${esc(o.title)}</h4><input type="text" data-focus value="${esc(o.value)}" aria-label="${esc(o.title)}"><p class="hint">${o.hint || "Press Enter to apply."}</p>`,
        el => {
          const i = $("input", el);
          i.onkeydown = e => {
            if (e.key === "Enter") {
              o.onPick(i.value.trim());
              closePop(true);
            }
          };
        },
      );
    }
    function editParam(anchor, rule, p) {
      const title = p.dlabel || p.label;
      const opts = p.opts == null ? null : D.opts[p.opts];
      const set = (v, key) => S.ops.setParam(rule.uid, p.path, v, key);
      if (p.control === "boolean") {
        return set(p.value === "Yes" ? "No" : "Yes");
      }
      if (p.control === "select" && opts) {
        return selPop(anchor, { title, options: opts, value: p.value, onPick: v => set(v) });
      }
      if (p.control === "multi-select" && opts) {
        return selPop(anchor, {
          title,
          options: opts.filter(x => x !== "NONE"),
          multi: true,
          value: p.value.split(/,\s*/),
          onPick: l => set(l.length > 0 ? l.join(", ") : "None", `m${p.path}`),
          hint: "Pick one or more. With several, one is chosen at random.",
        });
      }
      const n = parseNum(p);
      if (n) {
        const a = S.realAb();
        const old = p.value;
        const same = a.rules
          .filter(r => r.uid !== rule.uid)
          .map(r => [r, r.params.find(x => x.label === p.label && x.value === old)])
          .filter(x => x[1]);
        return numPop(anchor, {
          ...n,
          title,
          onInput: v => set(n.fmt(v), `n${p.path}`),
          bulk:
            same.length > 0
              ? v =>
                  n.fmt(v) === old
                    ? null
                    : {
                        text: `${same.length} other rule${same.length > 1 ? "s" : ""} had ${esc(old)}`,
                        label: `Set all to ${esc(n.fmt(v))}`,
                        go: () =>
                          S.edit(
                            ab =>
                              same.forEach(([r, q]) => {
                                const rr = ab.rules.find(x => x.uid === r.uid);
                                const pp = rr.params.find(x => x.path === q.path);
                                pp.value = n.fmt(v);
                                if (rr.chanceParam === pp.path) {
                                  rr.chance = v;
                                }
                              }),
                            {
                              flash: same
                                .map(([r, q]) => `${r.uid}:${q.path}`)
                                .concat(same.map(([r]) => `${r.uid}:chance`)),
                            },
                          ),
                      }
              : null,
        });
      }
      return textPop(anchor, { title, value: p.value, onPick: v => set(v || "None") });
    }
    function editChance(anchor, rule) {
      const a = S.realAb();
      const old = rule.chance;
      const same = a.rules.filter(r => r.uid !== rule.uid && r.chance === old);
      numPop(anchor, {
        title: "Chance each time it triggers",
        v: rule.chance == null ? 100 : rule.chance,
        unit: "%",
        min: 1,
        max: 100,
        step: 1,
        presetLabel: x => (x === 100 ? "Always" : `${x}%`),
        hint: "Rolled every time the trigger and the conditions are met.",
        onInput: v => S.ops.setChance(rule.uid, v, `chance${rule.uid}`),
        bulk:
          same.length > 0
            ? v =>
                v === old
                  ? null
                  : {
                      text: `${same.length} other rule${same.length > 1 ? "s" : ""} had ${old}%`,
                      label: `Set all to ${v}%`,
                      go: () =>
                        S.edit(
                          ab =>
                            same.forEach(r => {
                              const rr = ab.rules.find(x => x.uid === r.uid);
                              rr.chance = v;
                              if (rr.chanceParam) {
                                rr.params.find(x => x.path === rr.chanceParam).value = `${v}%`;
                              }
                            }),
                          { flash: same.map(r => `${r.uid}:chance`) },
                        ),
                    }
            : null,
      });
    }
    function editCondParam(anchor, rule, path, pid) {
      const node = S.nodeAt(rule, path);
      const def = COND[node.block];
      const pd = def.params.find(x => x.id === pid);
      const v = node.params[pid];
      const set = (x, key) => S.ops.setCondParam(rule.uid, path, pid, x, key);
      const WHO = { holder: "Me (the ability owner)", other: "The other Pokémon", ally: "My ally" };
      const CMPL = { lt: "less than", lte: "at most", eq: "exactly", gte: "at least", gt: "more than" };
      if (pd.control === "boolean") {
        return set(!v);
      }
      if (pd.control === "select") {
        return selPop(anchor, {
          title: pd.label,
          options: pd.options,
          value: v,
          label: x => WHO[x] || CMPL[x] || nice(x),
          onPick: x => set(x),
        });
      }
      if (pd.control === "slider" || pd.control === "number") {
        const ratio = pid === "ratio";
        return numPop(anchor, {
          title: pd.label,
          v: ratio ? Math.round(v * 100) : v,
          unit: /pct|ratio/i.test(pid) ? "%" : "",
          min: ratio ? 1 : pd.min,
          max: ratio ? 99 : pd.max,
          step: ratio ? 1 : pd.step || 1,
          presets: /pct|ratio/i.test(pid) ? [25, 33, 50, 75] : [],
          onInput: x => set(ratio ? x / 100 : x, `c${path}${pid}`),
        });
      }
      return textPop(anchor, {
        title: pd.label,
        value: v == null ? "" : String(v),
        onPick: x => set(x.toUpperCase().replace(/ /g, "_")),
      });
    }
    function listPop(anchor, o) {
      pop(
        anchor,
        `<h4>${esc(o.title)}</h4><input type="search" data-focus placeholder="${esc(o.placeholder || "Search…")}" aria-label="Search"><div class="opts" data-list style="margin-top:6px"></div>${o.hint ? `<p class="hint">${o.hint}</p>` : ""}`,
        el => {
          const f = $("input", el);
          const list = $("[data-list]", el);
          let kb = 0;
          const draw = () => {
            list.innerHTML = o.items(f.value.trim());
            const os = $$(".opt:not(.off)", list);
            kb = Math.min(kb, Math.max(0, os.length - 1));
            os.forEach((b, i) => {
              b.classList.toggle("kb", i === kb);
              b.onclick = () => {
                o.onPick(b.dataset.v);
                closePop(true);
              };
            });
          };
          f.oninput = () => {
            kb = 0;
            draw();
          };
          setTimeout(() => {
            const on = $(".opt.on", list);
            if (on && popEl === el) {
              el.scrollTop = Math.max(0, on.offsetTop - 120);
            }
          }, 0);
          f.onkeydown = e => {
            const os = $$(".opt:not(.off)", list);
            if (e.key === "ArrowDown") {
              kb = Math.min(os.length - 1, kb + 1);
              e.preventDefault();
            } else if (e.key === "ArrowUp") {
              kb = Math.max(0, kb - 1);
              e.preventDefault();
            } else if (e.key === "Enter" && os[kb]) {
              os[kb].click();
              return;
            } else {
              return;
            }
            os.forEach((b, i) => b.classList.toggle("kb", i === kb));
            if (os[kb]) {
              os[kb].scrollIntoView({ block: "nearest" });
            }
          };
          draw();
        },
      );
    }
    S.listPop = listPop;
    const gdot = g =>
      `<i class="g" style="width:8px;height:8px;border-radius:2px;flex:none;background:${(GROUPS[g] || GROUPS.Other)[1]}"></i>`;
    function pickWhen(anchor, rule, group) {
      const members = group && group.length > 1 ? group.map(S.findRule).filter(Boolean) : [rule];
      listPop(anchor, {
        title: "When does this rule run?",
        placeholder: "Search moments: entry, hit, end of turn…",
        hint: "Pick a moment. The ones that can’t run this rule are folded at the bottom, with the reason.",
        items: q => {
          const k = S.norm(q);
          const list = D.whens.filter(
            w => !k || S.norm(`${w.label} ${w.group} ${(w.synonyms || []).join(" ")}`).includes(k),
          );
          const why = new Map(list.map(w => [w.id, members.map(r => S.whyMove(r, w.id)).find(Boolean) || ""]));
          const ok = list.filter(w => !why.get(w.id));
          const off = list.filter(w => why.get(w.id));
          let h = "";
          let g = null;
          for (const w of ok) {
            if (w.group !== g) {
              g = w.group;
              h += `<div class="grp">${esc(g)}</div>`;
            }
            h += `<button type="button" class="opt${w.id === rule.when ? " on" : ""}" data-v="${w.id}">${gdot(w.group)}<span>${esc(w.label)}</span>${w.id === rule.when ? `<span class="tick">✓</span>` : ""}</button>`;
          }
          if (off.length > 0) {
            // Unusable moments stay out of the way: one closed group, each reason written once above its moments.
            const byWhy = new Map();
            off.forEach(w => byWhy.set(why.get(w.id), [...(byWhy.get(why.get(w.id)) || []), w]));
            h += `<details class="off-grp"${k && ok.length === 0 ? " open" : ""}><summary class="grp">${off.length} moment${off.length === 1 ? "" : "s"} can’t run this rule</summary>${[
              ...byWhy,
            ]
              .map(
                ([reason, ws]) =>
                  `<p class="why">${esc(reason)}</p>${ws.map(w => `<button type="button" class="opt off" data-v="${w.id}" disabled>${gdot(w.group)}<span>${esc(w.label)}</span></button>`).join("")}`,
              )
              .join("")}</details>`;
          }
          return h || `<div class="empty">No moment matches.</div>`;
        },
        onPick: id =>
          members.length > 1
            ? S.edit(
                a =>
                  a.rules.forEach(r => {
                    if (group.includes(r.uid)) {
                      r.when = id;
                    }
                  }),
                { flash: group.map(u => `${u}:when`) },
              )
            : S.ops.setWhen(rule.uid, id),
      });
    }
    const condText = (S.condText = c =>
      c.label
        .replace(/\{who\}'s/g, "My")
        .replace(/\{who\} (is|has|holds|lost|can)/g, (_m, v) => `I ${{ is: "am", has: "have", holds: "hold" }[v] || v}`)
        .replace(/\{(\w+)\}/g, "…"));
    function pickCond(anchor, rule) {
      listPop(anchor, {
        title: "Add a condition",
        placeholder: "Search — HP, contact, weather, type…",
        hint: "All conditions must be true. Click NOT on a condition to flip it.",
        items: q => {
          const k = S.norm(q);
          let h = "";
          let g = null;
          for (const c of D.conds) {
            if (c.escapeHatch || c.id === "rng.chance") {
              continue;
            }
            const text = condText(c);
            if (k && !S.norm(`${text} ${c.group} ${(c.synonyms || []).join(" ")}`).includes(k)) {
              continue;
            }
            const params = {};
            for (const p of c.params) {
              params[p.id] = p.default;
            }
            const bad = S.whyCond(rule, { block: c.id, params });
            if (c.group !== g) {
              g = c.group;
              h += `<div class="grp">${esc(g)}</div>`;
            }
            h += `<button type="button" class="opt${bad ? " off" : ""}" data-v="${c.id}" ${bad ? "disabled" : ""}><span>${esc(text)}<small>${esc(bad || (c.examples || [])[0] || "")}</small></span></button>`;
          }
          return h || `<div class="empty">No condition matches.</div>`;
        },
        onPick: id => S.ops.addCond(rule.uid, id),
      });
    }
    /* ================= rule tokens (the effect phrase on the cards and in the inspector) ================= */
    const SIGNED = /^[+-]\d+$/;
    /** A setting's value in words: "+1" / "−1", "Attack, Speed", type and status badges, "×1.5". */
    const fmtVal = v => {
      const s = String(v);
      if (SIGNED.test(s)) {
        return `${s[0] === "+" ? "+" : "−"}${s.slice(1)}`;
      }
      const parts = s.split(/,\s*/);
      if (parts.every(x => S.STAT[x])) {
        return parts.map(x => esc(S.STATN[x])).join(", ");
      }
      // Statuses by name ("Burn"), in their colour.
      if (parts.every(x => STATUS[x])) {
        return parts
          .map(x => `<span class="tchip" style="background:${STATUS[x][1]}">${esc(nice(x))}</span>`)
          .join(" ");
      }
      return S.h.val(s);
    };
    const markCls = (rule, field) =>
      (state.flash.has(`${rule.uid}:${field}`) ? " flash" : "") + (S.isMark(rule.uid, field) ? " new" : "");
    /** One setting as a clickable word (or plain text when the block fixes it). */
    S.h.setTok = (rule, p, words) => {
      const dir = SIGNED.test(p.value) ? (p.value[0] === "+" ? " up" : " down") : "";
      const can = p.editable && !p.locked && p.control !== "fixed";
      const title = esc(p.dlabel || p.label);
      return can
        ? `<button type="button" class="tk${dir}${markCls(rule, p.path)}" data-act="param" data-rule="${rule.uid}" data-path="${esc(p.path)}" title="${title}">${words == null ? fmtVal(p.value) : esc(words)}</button>`
        : `<span class="tk ro${dir}" title="${title} (fixed by this block)">${words == null ? fmtVal(p.value) : esc(words)}</span>`;
    };
    /** Whether a rule rolls a chance worth saying ("30% chance"); 100% and no roll read as nothing. */
    S.rolls = rule => rule.chance != null && rule.chance < 100;
    /**
     * What the rule does as a phrase, from the block's summary template filled with this rule's settings as clickable
     * words: "give a contact attacker Burn", "damage I take is multiplied by ×0.5". The template's opening "When …,"
     * (the moment shows that), its chance ("30% chance", the chance word shows that), its example and its fine print
     * are left out. Null when a setting the phrase needs is not set (the block's title is shown then).
     */
    S.effectPhrase = (rule, cap) => {
      const tpl = S.block(rule).tpl;
      if (!tpl || /NaN|undefined|\[object/.test(tpl)) {
        return { missing: ["(no template)"] };
      }
      // The block names its settings by id; a rule whose setting carries no id is matched by its path or label.
      const squash = s =>
        String(s)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
      // Nested settings use their own names: "rules.0.defenderType" fills ⟦targetType⟧, "source.type" fills ⟦source⟧.
      const ALIAS = { targettype: ["defendertype"], multiplier: ["newmultiplier"], source: ["type", "flag"] };
      const param = id =>
        rule.params.find(x => x.did === id)
        || [squash(id), ...(ALIAS[squash(id)] || [])]
          .map(key =>
            rule.params.find(x => !x.did && (squash(x.path.split(".").pop()) === key || squash(x.label) === key)),
          )
          .find(Boolean);
      const unset = id => !param(id) || !S.isSet(param(id)) || param(id).value === "Yes";
      // A value the block keeps in a condition (e.g. the move's type) reads from that condition.
      const fromCond = id => {
        const walk = n => n && (n.params?.[id] == null ? (walkList(n.all || n.any) ?? walk(n.not)) : n.params[id]);
        const walkList = l => (l || []).map(walk).find(v => v != null);
        return walkList(rule.conds);
      };
      let t = tpl
        .replace(/\s*Example:.*$/s, "")
        .replace(/^(.*?\S[.!?])\s+[A-Z].*$/s, "$1")
        // "⟦target⟧ get ⟦stats⟧ changed by ⟦stages⟧ stage(s)": the target is a yes/no setting (me / the foes)
        .replace(/⟦target⟧ get ⟦stats⟧ changed by ⟦stages⟧ stage\(s\)/, "⟦~stages⟧ ⟦~target⟧ ⟦stats⟧ by ⟦stages⟧")
        .replace(/\s*\((?:or|and|plus)\s+⟦(\w+)⟧[^)]*\)/g, (m, id) => (unset(id) ? "" : m))
        .replace(/\s*\([^()⟦]*⟦(\w+)⟧[^()]*\)/g, (m, id) => (unset(id) && fromCond(id) == null ? "" : m))
        .replace(/\s*\(⟦\w+⟧% chance\)/g, "")
        .replace(/(?:there is an? )?⟦\w+⟧% chance(?: that| to| of)?\s*/g, "")
        .replace(/^(?:When|After|While|Whenever|If)\b[^,]*,\s*/, "")
        .replace(/\s*stage\(s\)|\s+stages\b/g, "")
        // "the target becomes Burn" reads as "give the target Burn"
        .replace(/\b(the (?:target|attacker|foe)) becomes (⟦\w+⟧)/g, "give $1 $2")
        // a value that already says "1/8 max HP" needs no "1/" before it or "of their max HP" after it
        .replace(/\b\d+\/(⟦(\w+)⟧)/g, (m, ph, id) => (/\//.test(param(id)?.value || "") ? ph : m))
        .replace(/(⟦(\w+)⟧) of (?:their|my|its) max HP/g, (m, ph, id) =>
          /max HP/.test(param(id)?.value || "") ? ph : m,
        )
        // a value that already says "2x" needs no "x" before it
        .replace(/\bx(⟦(\w+)⟧)/g, (m, ph, id) => (/x$/i.test(param(id)?.value || "") ? ph : m))
        // filters a rule leaves empty ("that are ⟦flag⟧", "and are used in ⟦weather⟧ weather") are not said
        .replace(
          /\s+(?:that are|and are(?: used in)?|and hit a target that is) ⟦(\w+)⟧(?: moves| weather)?/g,
          (m, id) => (unset(id) && fromCond(id) == null ? "" : m),
        )
        .replace(/\bmoves and (are|hit)\b/, "moves that $1")
        .replace(/[\s.]+$/, "")
        .trim();
      if (!t) {
        return { missing: ["(no template)"] };
      }
      // A phrase without settings is used as it is when it is short enough to read in a row.
      if (!t.includes("⟦")) {
        return t.length <= 70
          ? { html: esc((cap ? t.charAt(0).toUpperCase() : t.charAt(0).toLowerCase()) + t.slice(1)), used: new Set() }
          : { missing: ["(no setting in the phrase)"] };
      }
      t = (cap || /^I\b/.test(t) ? t.charAt(0).toUpperCase() : t.charAt(0).toLowerCase()) + t.slice(1);
      const used = new Set();
      const missing = [];
      const html = esc(t).replace(/⟦(~?)(\w+)⟧(%?)/g, (_m, word, id, pct) => {
        const p = param(id);
        if (word && p) {
          // Words for a setting: the direction of a stat change, whose stats change.
          used.add(p.path);
          if (id === "stages" && SIGNED.test(p.value)) {
            return p.value[0] === "+" ? "raise" : "lower";
          }
          if (p.control === "boolean") {
            return S.h.setTok(rule, p, p.value === "Yes" ? "my" : "each foe’s");
          }
        }
        if (unset(id)) {
          const v = fromCond(id);
          if (v != null && !p) {
            return S.h.val(v);
          }
          missing.push(p ? `${id}=${p.value}` : `${id} (no such setting)`);
          return "";
        }
        used.add(p.path);
        if (id === "stages" && SIGNED.test(p.value) && /⟦~stages⟧/.test(t)) {
          return S.h.setTok(rule, p, p.value.slice(1));
        }
        return S.h.setTok(rule, p) + (pct && !/%$/.test(p.value) ? "%" : "");
      });
      if (missing.length > 0) {
        return { missing };
      }
      // A phrase that opens a line starts with a capital, also when its first word comes from a setting ("lower").
      return { html: cap ? html.replace(/^[a-z]/, c => c.toUpperCase()) : html, used };
    };
    /** Plain-word problems of the open ability by rule number (from the save check), e.g. { 1: "changing when…" }. */
    S.ruleProblems = a => {
      const out = {};
      for (const t of S.saveProblems(a)) {
        const m = /^Rule (\d+): (.*)$/.exec(t);
        if (m) {
          out[m[1]] = m[2];
        }
      }
      return out;
    };

    const menuPop = rule => {
      const n = S.ab().rules.indexOf(rule) + 1;
      const mi = d =>
        `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      return `<h4>Rule ${n}</h4><div class="menu rmenu"><button type="button" class="mi" data-act="sel" data-rule="${rule.uid}">${mi("M8 14A6 6 0 108 2a6 6 0 000 12zM8 7.5V11M8 5h.01")}Details</button><button type="button" class="mi" data-act="when" data-rule="${rule.uid}">${mi("M8 14A6 6 0 108 2a6 6 0 000 12zM8 4.5V8l2.5 1.5")}Change when it runs</button>${S.unpackInfoFor(rule).available && !rule.unpacked ? `<button type="button" class="mi" data-act="unpack" data-rule="${rule.uid}">${mi("M3 3h4v4H3zM9 9h4v4H9zM7 5h2.5a1.5 1.5 0 011.5 1.5V9")}Turn into editable blocks</button>` : ""}<button type="button" class="mi" data-act="rdup" data-rule="${rule.uid}">${mi("M5.5 5.5h7v8h-7zM3.5 10.5v-8h7")}Duplicate</button><button type="button" class="mi bad" data-act="rdel" data-rule="${rule.uid}">${mi("M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9")}Remove</button></div>`;
    };

    /* ================= toast ================= */
    let toastT = 0;
    S.toast = (msg, label, fn) => {
      const o = $(".toast");
      if (o) {
        o.remove();
      }
      const el = document.createElement("div");
      el.className = "toast";
      el.setAttribute("role", "status");
      el.innerHTML = `<span>${msg}</span>${label ? `<button type="button" class="lk">${label}</button>` : ""}`;
      root.appendChild(el);
      // On the board the toast sits over the palette's foot, never over the rule cards it reports on.
      const dk = $(".ers-view.ws .dock");
      if (dk && !dk.hidden && !dk.classList.contains("min") && dk.offsetWidth > 160) {
        const r = dk.getBoundingClientRect();
        el.classList.add("on-dock");
        el.style.left = `${Math.round(r.left + r.width / 2)}px`;
        el.style.maxWidth = `${Math.round(r.width - 16)}px`;
      }
      if (label) {
        $(".lk", el).onclick = () => {
          fn();
          el.remove();
        };
      }
      clearTimeout(toastT);
      toastT = setTimeout(() => el.remove(), 4200);
    };

    /* ================= AI draft: the editor's AI endpoint, shown step by step ================= */
    const KIND = {
      Reading: ["Request", "muted"],
      Thinking: ["Thinking", "muted"],
      Block: ["Block", "do"],
      Trigger: ["When", "when"],
      Conditions: ["If", "if"],
      Chance: ["Chance", "ch"],
      Effect: ["Do", "do"],
      Changed: ["Change", "do"],
      Name: ["Name", "muted"],
      "In-game text": ["Text", "muted"],
      Kept: ["Kept", "muted"],
      Remove: ["Remove", "bad"],
      Check: ["Check", "ok"],
      "Couldn’t build it": ["Stopped", "bad"],
    };
    /** The request sent to the AI: the open ability as it is now, then what staff asked for. */
    function aiPrompt(q, a) {
      if (a.rules.length === 0 && a.isNew) {
        return q;
      }
      const lines = a.rules.map((r, i) => `${i + 1}. ${S.ruleText(r)}`).join("\n");
      return `Start from the ability "${a.name}"${S.raw(a.id) ? ` (#${a.id})` : ""}: ${a.desc}\nIts rules now:\n${lines}\nKeep everything else as it is and change it like this: ${q}`;
    }
    /** Steps that turn working ability `a` into the AI's result `res`, one visible change at a time. */
    function draftSteps(a, res, explanation) {
      const steps = [];
      const add = (t, d, fn, marks) => steps.push({ t, d, fn: fn || (() => {}), marks: marks || {} });
      // The AI's rules are new rules: they carry no saved key of their own (saving gives them unique ones).
      res.rules = res.rules.map(({ loaded: _fromAi, ...r }) => r);
      // Rules the AI kept from this ability keep their identity, so only real changes light up.
      const pool = a.rules.slice();
      for (const r of res.rules) {
        const i = pool.findIndex(x => x.src[0] === r.src[0] && x.src[1] === r.src[1]);
        if (i >= 0) {
          r.uid = pool[i].uid;
          r.inc = pool[i].inc;
          pool.splice(i, 1);
        } else {
          r.added = true;
        }
      }
      const kept = new Set(res.rules.map(r => r.uid));
      const gone = a.rules.filter(r => !kept.has(r.uid));
      if (explanation) {
        add("Reading", esc(explanation));
      }
      if (a.isNew && res.name && res.name !== a.name) {
        add("Name", `<b>${esc(res.name)}</b>`, v => {
          v.name = res.name;
        });
      }
      if (gone.length > 0) {
        add(
          "Remove",
          `<b>${gone.length} rule${gone.length > 1 ? "s" : ""}</b>: ${gone
            .slice(0, 2)
            .map(r => esc(S.block(r).l))
            .join("; ")}${gone.length > 2 ? "…" : ""}`,
          v => {
            const ids = new Set(gone.map(r => r.uid));
            v.rules = v.rules.filter(r => !ids.has(r.uid));
          },
        );
      }
      for (const r of res.rules) {
        const old = a.rules.find(x => x.uid === r.uid);
        const uid = r.uid;
        if (old) {
          if (S.ruleText(old) !== S.ruleText(r)) {
            const fields = new Set(
              r.params.filter((p, k) => old.params[k] && old.params[k].value !== p.value).map(p => p.path),
            );
            if (old.chance !== r.chance) {
              fields.add("chance");
            }
            if (old.when !== r.when) {
              fields.add("when");
            }
            add(
              "Changed",
              esc(S.ruleText(r)),
              v => {
                const k = v.rules.findIndex(x => x.uid === uid);
                if (k >= 0) {
                  v.rules[k] = clone(r);
                }
              },
              { [uid]: fields },
            );
          }
          continue;
        }
        const full = clone(r);
        add(
          "Block",
          `<b>${esc(S.block(full).l)}</b> — used by ${S.block(full).n} abilit${S.block(full).n === 1 ? "y" : "ies"}`,
          v => v.rules.push({ ...clone(full), conds: [], chance: null, params: [], building: 1 }),
          { [uid]: true },
        );
        add(
          "Trigger",
          `<b>${esc(S.whenLabel(full))}</b>`,
          v => {
            v.rules.find(x => x.uid === uid).building = 2;
          },
          { [uid]: true },
        );
        if (full.conds.length > 0 || full.legacy) {
          add(
            "Conditions",
            full.conds.length > 0 ? esc(S.h.condsText(full)) : "keeps its built-in condition",
            v => {
              const x = v.rules.find(y => y.uid === uid);
              x.conds = clone(full.conds);
              x.building = 3;
            },
            { [uid]: true },
          );
        }
        if (full.chance != null) {
          add(
            "Chance",
            `<b>${full.chance >= 100 ? "Always" : `${full.chance}%`}</b>`,
            v => {
              const x = v.rules.find(y => y.uid === uid);
              x.chance = full.chance;
              x.building = 4;
            },
            { [uid]: true },
          );
        }
        add(
          "Effect",
          full.params
            .filter(S.isSet)
            .map(p => `${esc(p.label)} <b>${esc(nice(p.value))}</b>`)
            .slice(0, 4)
            .join(" · ") || "no settings needed",
          v => {
            const k = v.rules.findIndex(x => x.uid === uid);
            v.rules[k] = clone(full);
          },
          { [uid]: true },
        );
      }
      if (res.extra?.count) {
        add(
          "Kept",
          `${res.extra.count} part${res.extra.count > 1 ? "s" : ""} the studio can’t show yet; ${res.extra.count > 1 ? "they are" : "it is"} saved as the AI wrote ${res.extra.count > 1 ? "them" : "it"}`,
          v => {
            v.extra = clone(res.extra);
          },
        );
      }
      if (res.desc && res.desc !== a.desc) {
        add(
          "In-game text",
          `“${esc(res.desc)}”`,
          v => {
            v.desc = res.desc;
          },
          { text: true },
        );
      }
      // Last: the rules in the AI's order.
      const order = new Map(res.rules.map((r, i) => [r.uid, i]));
      const real = steps.some(s => s.t !== "Reading");
      // Assign each actionable step a toggleable part index (steps affecting the ability)
      const parts = [];
      let curPart = null;
      steps.forEach((s, idx) => {
        if (s.t === "Reading" || s.t === "Check" || s.t === "Couldn’t build it") {
          s.partId = null;
          return;
        }
        // Group multi-step rule assembly (When/If/Chance/Effect for same uid) under one selectable part!
        const uidKey = s.marks ? Object.keys(s.marks).find(k => k !== "text") : null;
        if (uidKey && curPart && curPart.uidKey === uidKey) {
          s.partId = curPart.id;
          curPart.stepIdxs.push(idx);
          if (s.t === "Effect" || s.t === "Changed") {
            curPart.detail = s.d;
          }
          return;
        }
        const id = `p${parts.length}`;
        const part = {
          id,
          uidKey: uidKey || null,
          kind: s.t,
          detail: s.d,
          stepIdxs: [idx],
          // Default checked, EXCEPT if AI wants to remove existing rules while adding 0 board rules,
          // let user opt in explicitly so existing work isn't accidentally wiped!
          checked: !(s.t === "Remove" && res.rules.length === 0),
        };
        parts.push(part);
        curPart = part;
        s.partId = id;
      });
      const build = (n, useSelection = false) => {
        const v = {
          id: a.id,
          isNew: a.isNew,
          extraHolders: a.extraHolders,
          ...clone({
            name: a.name,
            desc: a.desc,
            flags: a.flags,
            holders: a.holders,
            holderCount: a.holderCount,
            extra: a.extra || null,
            rules: a.rules,
          }),
        };
        const enabled = useSelection ? new Set(parts.filter(p => p.checked).map(p => p.id)) : null;
        steps.slice(0, n).forEach(s => {
          if (enabled && s.partId && !enabled.has(s.partId)) {
            return;
          }
          s.fn(v);
        });
        if (n >= steps.length) {
          v.rules.sort((x, y) => (order.get(x.uid) ?? 0) - (order.get(y.uid) ?? 0));
        }
        return v;
      };
      if (real) {
        const w = S.checks(build(steps.length)).filter(c => c.level === "warn");
        add(
          "Check",
          w.length > 0
            ? `<span style="color:var(--amber)">${esc(w[0].text)}</span>`
            : "Text and rules agree · nothing flagged",
        );
      } else {
        add("Couldn’t build it", "The AI’s answer changes nothing the studio can show. Try saying what should happen.");
      }
      return { steps, parts, ok: real, build };
    }
    let aiAbort = null;
    /** The last request's failure, in plain words (shown under the AI bar until the next request). */
    let aiError = "";
    /** The AI endpoint answers only the live editor's origin; any other page gets a refused (network) request. */
    const plainAiError = e => {
      const s = String(e || "");
      if (/failed to fetch|networkerror|load failed|network request failed|cors/i.test(s)) {
        return /(^|\.)er-editor\.pages\.dev$/.test(location.hostname)
          ? "Couldn’t reach the AI helper (network error). Check your connection and try again."
          : "The AI helper only works in the live editor (er-editor.pages.dev): this page can’t reach it.";
      }
      return s;
    };
    S.aiError = () => aiError;
    function startDraft(q) {
      const a = S.realAb();
      if (!a || !q.trim() || state.draft) {
        return;
      }
      closePop();
      aiError = "";
      const d = (state.draft = {
        id: a.id,
        q,
        steps: [{ t: "Thinking", d: "Sending it to the AI…", fn: () => {}, marks: {} }],
        done: 1,
        waiting: true,
        ok: false,
        view: null,
        marks: {},
        textNew: false,
        build: () => d.view,
      });
      d.view = clone({ ...a, _undo: [], _origObj: null });
      S.emit();
      if (!env.ai) {
        finishDraft(d, null, "The AI is not set up in this editor.");
        return;
      }
      aiAbort = typeof AbortController === "function" ? new AbortController() : null;
      env
        .ai(
          aiPrompt(q, a),
          ev => {
            if (state.draft !== d) {
              return;
            }
            if (ev.type === "status" && ev.message) {
              d.steps[0].d = esc(ev.message);
              composerKey = "";
              S.emit();
            }
          },
          aiAbort?.signal,
        )
        .then(result => finishDraft(d, result, null))
        .catch(error =>
          finishDraft(d, null, error && error.name === "AbortError" ? null : String(error.message || error)),
        );
    }
    function finishDraft(d, result, error) {
      if (state.draft !== d) {
        return;
      }
      // A failed request ends the draft: the bar is ready again ("Build") and says, in plain words, what went wrong.
      if (!result || error) {
        state.draft = null;
        aiError = plainAiError(error || "No answer came back.");
        composerKey = "";
        S.emit();
        return;
      }
      const a = S.realAb();
      const plan = draftSteps(a, S.fromBlueprint(result.blueprint), result.explanation || "");
      Object.assign(d, plan, { waiting: false, done: 0, marks: {}, textNew: false });
      d.view = d.build(0);
      const tick = () => {
        if (state.draft !== d) {
          return;
        }
        d.done++;
        d.view = d.build(d.done);
        const m = {};
        d.steps.slice(0, d.done).forEach(s =>
          Object.entries(s.marks).forEach(([k, v]) => {
            if (k === "text") {
              d.textNew = true;
            } else if (v === true) {
              m[k] = true;
            } else if (m[k] !== true) {
              m[k] = new Set([...(m[k] || []), ...v]);
            }
          }),
        );
        d.marks = m;
        S.emit();
        if (d.done < d.steps.length) {
          setTimeout(tick, 620);
        }
      };
      S.emit();
      setTimeout(tick, 380);
    }
    S.startDraft = startDraft;
    S.applyDraft = () => {
      const d = state.draft;
      if (!d || d.waiting || d.done < d.steps.length) {
        return;
      }
      const chosenCount = (d.parts || []).filter(p => p.checked).length;
      if (d.ok && (d.parts || []).length > 0 && chosenCount === 0) {
        S.toast("Select at least one part to apply.");
        return;
      }
      const fin = d.build(d.steps.length, true);
      state.draft = null;
      state.hint = null;
      const aiInp = $(".ers-ai");
      if (aiInp) {
        aiInp.value = "";
      }
      if (d.ok) {
        S.edit(a => {
          a.name = d.customName || fin.name;
          a.desc = fin.desc;
          a.extra = fin.extra || null;
          a.rules = fin.rules.map(({ building: _assembling, ...r }) => r);
        });
        S.toast(
          chosenCount < (d.parts || []).length
            ? `Applied ${chosenCount} of ${d.parts.length} parts. It’s in your changes.`
            : "Draft applied. It’s in your changes.",
          "Undo",
          () => S.undo(),
        );
      } else {
        S.emit();
      }
    };
    S.discardDraft = () => {
      if (state.draft) {
        if (state.draft.waiting && aiAbort) {
          aiAbort.abort();
        }
        state.draft = null;
        state.hint = null;
        const aiInp = $(".ers-ai");
        if (aiInp) {
          aiInp.value = "";
        }
        S.emit();
      }
    };
    const hasContact = (r, neg) =>
      r.conds.some(n =>
        neg ? n.not?.params && n.not.params.flag === "MAKES_CONTACT" : n.params && n.params.flag === "MAKES_CONTACT",
      );
    /** Example requests that fit the open ability. */
    S.suggest = a => {
      const out = [];
      const ch = a.rules.find(r => r.chance != null && r.chance < 100);
      if (ch) {
        out.push(`${ch.chance === 30 ? 50 : 30}% ${a.rules.some(r => hasContact(r)) ? "on contact" : "chance"}`);
      }
      if (a.rules.some(r => r.params.some(p => p.opts === 3 && STATUS[p.value]))) {
        out.push("Paralyze instead");
      }
      if (a.rules.some(r => hasContact(r, true))) {
        out.push("Remove the non-contact rules");
      }
      out.push("Add: raise my Speed when I enter", "Add: heal a share of the damage I deal");
      return out.slice(0, 4);
    };

    /* ================= delegated actions ================= */
    const BUSY = "Apply or discard the AI draft first.";
    /** Side panel: closed (null), "rule" (the inspector, opened by selecting a rule), "mons" or "checks" (opened by the
     * header's Pokémon icons and Checks pill). */
    const ui = { tab: null, auto: false };
    state.dir = "B";
    const setTab = (tab, auto = false) => {
      ui.tab = tab;
      ui.auto = auto && !!tab;
    };
    S.openTab = tab => {
      setTab(tab);
      S.emit();
    };
    S.panelTab = () => ui.tab;
    root.addEventListener("click", e => {
      const t = e.target.closest("[data-act]");
      if (!t || !root.contains(t)) {
        return;
      }
      const act = t.dataset.act;
      const rule = t.dataset.rule ? S.findRule(t.dataset.rule) : null;
      if (
        state.draft
        && !/^(draft-|home|open|changes|close-drawer|tab|sel|save|deploy|classic|assign|more|bd-tab|bd-cat)/.test(act)
      ) {
        S.toast(BUSY);
        return;
      }
      // A choice in a menu closes the menu first.
      if (t.classList.contains("mi")) {
        closePop();
      }
      // A filter or a sort on home fades the list in (see renderHome); typing doesn't.
      ixFx = /^(sort|fgroup|fstate|fcov|fclear)$/.test(act) ? act : ixFx;
      switch (act) {
        case "param":
          editParam(
            t,
            rule,
            rule.params.find(x => x.path === t.dataset.path),
          );
          break;
        case "chance":
          editChance(t, rule);
          break;
        case "when":
          pickWhen(
            t.isConnected ? t : $(`[data-row][data-rule="${rule.uid}"]`) || t,
            rule,
            t.dataset.group ? t.dataset.group.split(",") : null,
          );
          break;
        case "rmenu":
          pop(t, menuPop(rule));
          break;
        case "sel":
          if (state.sel === t.dataset.rule && (t.classList.contains("mi") || t.classList.contains("do-l"))) {
            setTab("rule");
            S.emit();
          } else {
            S.select(t.dataset.rule);
          }
          break;
        case "tab":
          setTab(ui.tab === t.dataset.tab ? null : t.dataset.tab);
          S.emit();
          break;
        case "tab-to":
          // The side panel's own tabs switch without closing (the header pills toggle).
          setTab(t.dataset.tab);
          S.emit();
          break;
        case "comp-add-if": {
          const ci = Number(t.dataset.ci);
          const fc = ((env.vocabulary || env.model?.vocabulary || D.vocabulary)?.conditions || []).find(
            c => c.implemented !== false,
          );
          if (fc) {
            S.edit(ab => {
              const comp = ab.extra?.composition?.[ci];
              if (comp) {
                comp.if = comp.if || [];
                comp.if.push({ block: fc.id, params: {} });
              }
            });
          }
          break;
        }
        case "comp-rm-if": {
          const ci = Number(t.dataset.ci);
          const idx = Number(t.dataset.pidx);
          S.edit(ab => ab.extra?.composition?.[ci]?.if?.splice(idx, 1));
          break;
        }
        case "comp-add-do": {
          const ci = Number(t.dataset.ci);
          S.edit(ab => {
            const comp = ab.extra?.composition?.[ci];
            if (comp) {
              comp.do = comp.do || [];
              comp.do.push({ block: "effect.stat-stage", params: { target: "holder", stat: "ATK", stages: 1 } });
            }
          });
          break;
        }
        case "comp-rm-do": {
          const ci = Number(t.dataset.ci);
          const idx = Number(t.dataset.pidx);
          S.edit(ab => ab.extra?.composition?.[ci]?.do?.splice(idx, 1));
          break;
        }
        case "tab-close":
          setTab(null);
          state.sel = null;
          S.emit();
          break;
        case "write-text": {
          const a2 = S.realAb();
          const txt = S.textFromRules(a2);
          if (txt && txt !== a2.desc) {
            S.ops.setDesc(txt);
            S.endEditRun();
            S.toast("Wrote the text from the rules. Edit it freely.", "Undo", () => S.undo());
          } else {
            S.toast("The text already says what the rules do.");
          }
          break;
        }
        case "unpack": {
          const info = S.unpackInfoFor(rule);
          if (info.available) {
            S.ops.unpack(rule.uid, info);
            S.toast("Turned into editable blocks: its moment and conditions can now change.", "Undo", () => S.undo());
          } else {
            S.toast(esc(`Can’t turn it into blocks yet: ${info.reason}.`));
          }
          break;
        }
        case "cparam":
          editCondParam(t, rule, t.dataset.cpath, t.dataset.pid);
          break;
        case "cadd":
          pickCond(t, rule);
          break;
        case "cdel":
          S.ops.delCond(rule.uid, t.dataset.cpath);
          break;
        case "cnot":
          S.ops.toggleNot(rule.uid, t.dataset.cpath);
          break;
        case "radd":
          // The palette is the way to add a rule: its search takes the words.
          S.drawDock?.();
          $(".dock input[data-dk]")?.focus({ preventScroll: true });
          $(".dock")?.classList.remove("nudge");
          void $(".dock")?.offsetWidth;
          $(".dock")?.classList.add("nudge");
          break;
        case "rdel": {
          const txt = S.block(rule).l;
          if (state.sel === rule.uid) {
            state.sel = null;
          }
          S.ops.delRule(rule.uid);
          S.toast(`Removed “${esc(txt)}”.`, "Undo", () => S.undo());
          break;
        }
        case "rdup":
          S.ops.dupRule(rule.uid);
          break;
        case "flag":
          S.ops.setFlag(t.dataset.flag, !S.realAb().flags[t.dataset.flag]);
          break;
        case "open": {
          state.hint = null;
          const aiInp = $(".ers-ai");
          if (aiInp) {
            aiInp.value = "";
          }
          if (t.dataset.key) {
            env.openSaved(t.dataset.key);
          } else {
            const openId = +t.dataset.id;
            const savedMatch = env.savedBlueprints().find(([, e]) => e.id === openId);
            if (savedMatch) {
              env.openSaved(savedMatch[0]);
            } else {
              S.openAbility(openId);
            }
          }
          scrollTo(0, 0);
          break;
        }
        case "home":
          state.view = "home";
          state.draft = null;
          state.sel = null;
          state.sc = { ...state.sc, on: false, sit: null };
          S.emit();
          $(".ers-ask")?.focus({ preventScroll: true });
          break;
        case "new":
          S.openAbility(S.newAbility().id);
          // A new ability starts with its name: typing replaces "New ability".
          $(".ers-nm")?.focus();
          $(".ers-nm")?.select();
          break;
        case "more": {
          const open = state.view === "ability" ? S.realAb() : null;
          const savedKey = open && env.savedKey ? env.savedKey(open) : null;
          const nChanged = S.changedIds().length;
          const mi = (act, icon, label, sub, cls = "") =>
            `<button type="button" class="mi${cls}" data-act="${act}" role="menuitem"><span class="mi-i">${icon}</span><span class="mi-t"><b>${label}</b><small>${sub}</small></span></button>`;
          const el = pop(
            t,
            `<div class="menu ix-menu" role="menu" aria-label="More">${mi(
              "changes",
              IDX_ICON.review,
              "Review all changes",
              nChanged > 0
                ? `${nChanged} changed abilit${nChanged === 1 ? "y" : "ies"}, line by line`
                : "Nothing changed yet",
            )}${
              open
                ? mi(
                    "dup-ab",
                    IDX_ICON.copy,
                    `Start a new ability from ${esc(open.name)}`,
                    "Copies every rule, its text and its switches",
                  )
                : ""
            }<i class="mi-sep" role="separator"></i>${mi(
              "classic",
              IDX_ICON.blueprint,
              "Open the blueprint editor",
              "For what the board can’t build yet: older-style rules, mechanics, “any” conditions",
            )}${
              savedKey
                ? `<i class="mi-sep" role="separator"></i>${mi("del-saved", IDX_ICON.trash, `Delete the saved ability ${esc(open.name)}`, "Removed from the game data on the next Save", " bad")}`
                : ""
            }</div>`,
          );
          el.classList.add("pop-menu");
          break;
        }
        case "dup-ab": {
          // A copy of the open ability as a new one: same rules (each at its moment), text and switches.
          const src = S.realAb();
          const copy = S.newAbility();
          S.openAbility(copy.id);
          S.edit(a => {
            a.name = `${src.name.slice(0, 35)} copy`;
            a.desc = src.desc;
            a.flags = { ...src.flags };
          });
          S.ops.copyAll(src.id);
          S.toast(`New ability from ${esc(src.name)}: every rule copied.`, "Undo", () => S.undo());
          break;
        }
        case "del-saved": {
          const ab = S.realAb();
          idxConfirm(t, {
            title: `Delete ${ab.name}?`,
            body: "This saved new ability is removed on the next Save, as the blueprint editor’s Delete does. The game’s own abilities are not touched.",
            ok: "Delete ability",
            danger: true,
            run: () => {
              if (env.deleteSaved?.(ab)) {
                S.toast("Deleted. Save to send the deletion.");
              }
            },
          });
          break;
        }
        case "changes":
          openDrawer("changes");
          break;
        case "give":
          openDrawer("give");
          break;
        case "assign":
          closeDrawer();
          env.assign(state.view === "ability" ? S.realAb() : null);
          break;
        case "mon": {
          const a = S.ab();
          const n = t.dataset.n;
          const h = a.holders.find(x => x[0] === n);
          if (!h) {
            break;
          }
          const u = pickOf(a, n);
          const others = (species || buildSpecies()).get(n) || [];
          pop(
            t,
            `<div class="moncard">${S.h.mon(n, "lg")}<div><h4>${esc(n)}</h4><p class="muted"><i class="sdot" style="background:${S.SLOTS[h[1]][1]}"></i>${S.SLOTS[h[1]][0]}${u ? ` · picked <b>${Math.round(u[1])}%</b> of ${fmtRuns(u[2])} runs · wins ${u[3]}%` : ""}</p></div></div>
        ${
          others.length > 1
            ? `<h4 style="margin-top:12px">Its other abilities</h4><div class="hold">${others
                .filter(x => x[0] !== a.name && S.fixName(x[0]) !== a.name)
                .slice(0, 8)
                .map(
                  x =>
                    `<span class="chip"><i style="background:${S.SLOTS[x[1]][1]}"></i>${esc(S.fixName(x[0]))}</span>`,
                )
                .join("")}</div>`
            : ""
        }
        <p class="hint">Change who has it in Assignments.</p>`,
          );
          break;
        }
        case "close-drawer":
          closeDrawer();
          break;
        case "revert": {
          const id = +t.dataset.id;
          const ab = S.get(id);
          idxConfirm(t, {
            title: ab.isNew ? `Discard ${ab.name}?` : `Revert ${ab.name}?`,
            body: ab.isNew
              ? "This new ability was never saved: its rules and text are thrown away."
              : "Every unsaved change to it goes back to how the game has it now. Ctrl+Z in the ability brings the changes back.",
            ok: ab.isNew ? "Discard ability" : "Revert changes",
            at: t.closest(".diff"),
            danger: true,
            run: () => {
              S.revert(id);
              drawDrawer();
              S.toast(ab.isNew ? "Discarded." : "Reverted.");
            },
          });
          break;
        }
        case "undo":
          if (!S.undo()) {
            S.toast("Nothing to undo.");
          }
          break;
        case "draft-apply":
          S.applyDraft();
          break;
        case "draft-discard":
          S.discardDraft();
          break;
        case "ai-x":
          aiError = "";
          composerKey = "";
          S.emit();
          break;
        case "try":
          state.hint = null;
          $(".ers-ai").value = t.dataset.q;
          startDraft(t.dataset.q);
          break;
        case "sort":
          if (state.homeSort === t.dataset.k) {
            state.homeDir *= -1;
          } else {
            state.homeSort = t.dataset.k;
            state.homeDir = t.dataset.k === "n" ? 1 : -1;
          }
          S.emit();
          break;
        case "fgroup":
          state.homeGroup = state.homeGroup === t.dataset.g ? null : t.dataset.g;
          state.homeLimit = 120;
          S.emit();
          break;
        case "fstate":
          state.homeState = t.dataset.s;
          state.homeLimit = 120;
          S.emit();
          break;
        case "fcov":
          state.homeBk = state.homeBk === t.dataset.c ? null : t.dataset.c;
          state.homeLimit = 120;
          S.emit();
          break;
        case "fclear": {
          state.q = "";
          state.homeBk = null;
          state.homeGroup = null;
          state.homeState = "all";
          state.homeLimit = 120;
          const ask = $(".ers-ask");
          ask.value = "";
          S.emit();
          ask.focus({ preventScroll: true });
          break;
        }
        case "more-rows":
          state.homeLimit += 200;
          S.emit();
          break;
        case "save": {
          // An ability that can't be saved yet says why instead of sending a save the editor would refuse.
          const blocked = S.changedIds().filter(id => S.saveProblems(S.get(id)).length > 0);
          if (blocked.length > 0) {
            if (state.view === "ability" && blocked.includes(state.cur)) {
              setTab("checks");
              S.emit();
            } else {
              openDrawer("changes");
            }
            S.toast(
              `${blocked.length === 1 ? "One changed ability" : `${blocked.length} changed abilities`} can’t be saved yet. The reason is shown in amber.`,
            );
            break;
          }
          env.save();
          break;
        }
        case "deploy": {
          const blocked = S.changedIds().filter(id => S.saveProblems(S.get(id)).length > 0);
          if (blocked.length > 0) {
            if (state.view === "ability" && blocked.includes(state.cur)) {
              setTab("checks");
              S.emit();
            } else {
              openDrawer("changes");
            }
            S.toast(
              `${blocked.length === 1 ? "One changed ability" : `${blocked.length} changed abilities`} can’t be deployed yet. The reason is shown in amber.`,
            );
            break;
          }
          env.deploy();
          break;
        }
        case "classic":
          env.classic();
          break;
      }
    });
    root.addEventListener("change", e => {
      const t = e.target;
      if (t.classList.contains("ers-nm")) {
        const v = t.value.trim().slice(0, 40);
        if (v) {
          if (state.draft) {
            state.draft.customName = v;
            if (state.draft.view) {
              state.draft.view.name = v;
            }
          } else if (S.realAb()?.name !== v) {
            S.ops.setName(v);
          }
        }
        S.endEditRun();
      } else if (t.classList.contains("ers-desc")) {
        commitDesc(t);
        S.endEditRun();
      }
    });
    /** The phrases of the selected rule in the in-game text, marked (a mirror under the text box). */
    const mirror = text => {
      const rule = state.sel ? S.findRule(state.sel) : null;
      return S.h.markText ? S.h.markText(text, rule) : esc(text);
    };
    /** The text box grows with its text (one to four lines), counts what is left and keeps its mirror in step. */
    const fitText = t => {
      t.style.height = "auto";
      t.style.height = `${Math.min(t.scrollHeight + 2, 120)}px`;
      const c = $(".idt .cnt");
      if (c) {
        c.textContent = `${t.value.length}/500`;
        c.style.setProperty("--f", t.value.length / 500);
      }
      const m = t.previousElementSibling;
      if (m?.classList.contains("idt-mir")) {
        m.innerHTML = `${mirror(t.value)}\n`;
      }
    };
    /** The text is staged as it is typed (a short pause commits it), so the change count, Undo and the dirty plaque
     * follow the typing and a board redraw never loses words. */
    let descTimer = 0;
    let descAb = null;
    const commitDesc = t => {
      clearTimeout(descTimer);
      descTimer = 0;
      const v = t.value.slice(0, 500);
      if (!state.draft && !t.readOnly && S.realAb() && S.realAb() === (descAb || S.realAb()) && v !== S.realAb().desc) {
        S.ops.setDesc(v);
      }
      descAb = null;
    };
    const handleExtraEdit = t => {
      if (t.dataset?.compWhen !== undefined) {
        const ci = Number(t.dataset.compWhen);
        S.edit(ab => {
          if (ab.extra?.composition?.[ci]) {
            ab.extra.composition[ci].when = { block: t.value };
          }
        });
        return true;
      }
      if (t.dataset?.compChance !== undefined) {
        const ci = Number(t.dataset.compChance);
        S.edit(ab => {
          if (ab.extra?.composition?.[ci]) {
            ab.extra.composition[ci].chance = Math.max(1, Math.min(100, Number(t.value) || 100));
          }
        });
        return true;
      }
      if (t.dataset?.compIf !== undefined) {
        const ci = Number(t.dataset.compIf);
        const idx = Number(t.dataset.pidx);
        S.edit(ab => {
          const c = ab.extra?.composition?.[ci]?.if?.[idx];
          if (c) {
            c.block = t.value;
            c.params = {};
          }
        });
        return true;
      }
      if (t.dataset?.compDo !== undefined) {
        const ci = Number(t.dataset.compDo);
        const idx = Number(t.dataset.pidx);
        S.edit(ab => {
          const d = ab.extra?.composition?.[ci]?.do?.[idx];
          if (d) {
            d.block = t.value;
            d.params = {};
          }
        });
        return true;
      }
      if (t.dataset?.compEdit !== undefined) {
        const ci = Number(t.dataset.compEdit);
        const part = t.dataset.part;
        const idx = Number(t.dataset.pidx);
        const pid = t.dataset.pid;
        S.edit(ab => {
          const list = part === "if" ? ab.extra?.composition?.[ci]?.if : ab.extra?.composition?.[ci]?.do;
          const node = list?.[idx];
          if (node) {
            node.params = node.params || {};
            node.params[pid] = t.type === "checkbox" ? t.checked : t.type === "number" ? Number(t.value) : t.value;
          }
        });
        return true;
      }
      if (t.dataset?.primEdit !== undefined) {
        const pi = Number(t.dataset.primEdit);
        const pk = t.dataset.pk;
        S.edit(ab => {
          const pr = ab.extra?.rules?.[pi];
          if (pr && pk) {
            pr[pk] = t.type === "checkbox" ? t.checked : t.type === "number" ? Number(t.value) : t.value;
          }
        });
        return true;
      }
      if (t.dataset?.modEdit !== undefined) {
        const mi = Number(t.dataset.modEdit);
        const mk = t.dataset.mk;
        S.edit(ab => {
          const md = ab.extra?.modifiers?.[mi];
          if (md && mk) {
            const val = t.type === "checkbox" ? t.checked : t.type === "number" ? Number(t.value) : t.value;
            if (mk.startsWith("filter.")) {
              md.filter = md.filter || {};
              md.filter[mk.slice(7)] = val;
            } else {
              md[mk] = val;
            }
          }
        });
        return true;
      }
      return false;
    };
    root.addEventListener("change", e => {
      handleExtraEdit(e.target);
    });
    root.addEventListener("input", e => {
      const t = e.target;
      if (t.tagName === "INPUT" && handleExtraEdit(t)) {
        return;
      }
      if (t.classList?.contains("ers-nm")) {
        const rawVal = t.value.slice(0, 40);
        if (rawVal.trim()) {
          if (state.draft) {
            state.draft.customName = rawVal.trim();
            if (state.draft.view) {
              state.draft.view.name = rawVal;
            }
          } else {
            const real = S.realAb();
            if (real && real.name !== rawVal) {
              S.ops.setName(rawVal);
            }
          }
        }
        return;
      }
      if (t.classList?.contains("ers-desc")) {
        fitText(t);
        clearTimeout(descTimer);
        descAb = S.realAb();
        if (!e.isComposing) {
          descTimer = setTimeout(() => t.isConnected && commitDesc(t), 160);
        }
      }
    });

    /* ================= shared panels ================= */
    S.h.head = a =>
      `<label class="sr" for="ers-nm">Ability name</label><input id="ers-nm" class="nm ers-nm" maxlength="40" value="${esc(a.name)}" ${state.draft?.waiting ? "readonly" : ""} spellcheck="false" title="Click to rename this ability">`;
    S.h.textPanel = a =>
      `<div class="idt-box"><div class="idt-mir" aria-hidden="true">${mirror(a.desc)}\n</div><textarea id="ers-desc" rows="1" maxlength="500" class="ers-desc${state.draft?.textNew ? " new" : ""}" placeholder="What players read on the summary screen" ${state.draft ? "readonly" : ""} spellcheck="true">${esc(a.desc)}</textarea></div>`;
    /** The rules read back as plain sentences (the decomposition's own wording), to compare with the in-game text. */
    S.h.plainPanel = a =>
      a.rules.length > 0 || a.extra?.count
        ? `<ol class="pl">${a.rules.map(r => `<li data-rule="${r.uid}"${r.building ? ' class="dim"' : ""}>${S.h.plain(r) || S.ruleSentence(r)}</li>`).join("")}${extraLines(
            a,
          )
            .map(t => `<li class="dim">${esc(t)}</li>`)
            .join("")}</ol>`
        : `<p class="muted" style="margin:0">Nothing yet.</p>`;
    /** Parts of a saved blueprint the studio can't show; they are saved back unchanged. */
    const extraLines = a => {
      const x = a.extra;
      if (!x?.count) {
        return [];
      }
      const model = env.model;
      const out = [];
      (x.composition || []).forEach(r => out.push(model ? model.sentence(r) : r.key));
      (x.includes || []).forEach(id => out.push(`Everything ability #${id} does`));
      const n =
        (x.componentRules || []).length
        + (x.rules || []).length
        + (x.modifiers || []).length
        + (x.mechanics || []).length;
      if (n) {
        out.push(`${n} more part${n > 1 ? "s" : ""} built in the blueprint editor (kept as they are)`);
      }
      return out;
    };
    const chk = c =>
      `<div class="chk ${c.level}"><i aria-hidden="true">${c.level === "ok" ? "✓" : c.level === "warn" ? "!" : "i"}</i><span>${esc(c.text)}</span></div>`;
    /** Checks in plain words: what blocks saving or needs a look first, then what is good to know. */
    S.h.checksPanel = a => {
      const cs = S.checks(a);
      const warn = cs.filter(c => c.level === "warn");
      const info = cs.filter(c => c.level === "info");
      return `${
        warn.length > 0
          ? `<h4>Needs attention</h4>${warn.map(chk).join("")}`
          : cs
              .filter(c => c.level === "ok")
              .map(chk)
              .join("")
      }${info.length > 0 ? `<h4>Good to know</h4>${info.map(chk).join("")}` : ""}`;
    };
    S.h.flagsPanel = a =>
      `<div class="swl">${S.FLAGS.map(f => `<button type="button" class="sw-row" data-act="flag" data-flag="${f[0]}" role="switch" aria-checked="${a.flags[f[0]]}"><span><b>${esc(f[1])}</b><small>${esc(f[2])}</small></span><i class="sw" aria-hidden="true"></i></button>`).join("")}</div>`;
    /** A Pokémon's party icon from the icon atlas when one is loaded; a plain dot otherwise. */
    S.h.mon = (name, cls = "") => {
      const ICN = env.icons ? env.icons() : null;
      const i = ICN?.i[name];
      if (i == null) {
        return `<i class="pki none ${cls}" aria-hidden="true"></i>`;
      }
      return `<i class="pki ${cls}" aria-hidden="true" style="--x:${-(i % ICN.cols) * ICN.w}px;--y:${-Math.floor(i / ICN.cols) * ICN.h}px"></i>`;
    };
    const pickOf = (a, name) => S.usageOf(a).find(x => x[0] === name) || null;
    const usersCache = new Map();
    S.usersOf = b => {
      if (!usersCache.has(b)) {
        usersCache.set(
          b,
          D.abilities.filter(a => a.r.some(r => r.b === b)).map(a => [a.id, a.n]),
        );
      }
      return usersCache.get(b);
    };
    /*
     * How much is built from blocks: one vocabulary for a rule (card, inspector) and an ability (home list), from the
     * coverage buckets of the generated data (an ability's bucket is its rules', model.abilityBucket).
     */
    const BUCKET = {
      full: ["full", "Built from blocks", "Every part is a block the studio understands end to end."],
      partly: [
        "part",
        "Partly",
        "Some of it is blocks; a safety rule, a fine-print note, a follow-up or a built-in condition still lives in the game’s code.",
      ],
      packageOnly: ["one", "One piece", "Kept whole on purpose: it works as one piece inside the game engine."],
      engineQuery: ["one", "One piece", "Answered by the game engine when it asks: kept whole, nothing to rebuild."],
      notStarted: ["none", "Not yet", "Not described as blocks yet."],
    };
    const BUILT_TIP = `How much is rebuilt from the game’s blocks. ${["full", "partly", "packageOnly", "notStarted"]
      .map(k => `${BUCKET[k][1]}: ${BUCKET[k][2]}`)
      .join(
        " ",
      )} An ability is Built from blocks when every rule is, Not yet when none of its rules is started, One piece when all are kept whole, Partly otherwise. The same words are on each rule card.`;
    S.h.bucketBadge = rule => {
      const b = BUCKET[rule.bucket];
      const tip = b ? `${b[2]}${rule.unpacked ? " Saved as plain When / If / Do blocks." : ""}` : "";
      return b ? `<span class="bfb ${b[0]}" title="${esc(tip)}">${b[1]}</span>` : "";
    };
    /** "Turn into editable blocks" (compositionModel.unpackInfo decides, exactly as the blueprint editor's Unpack). */
    S.h.unpack = rule => {
      if (rule.unpacked) {
        return `<section class="in-sec in-unpack done"><h4>Editable blocks</h4><p class="muted">Done: this rule is saved as plain When / If / Do blocks, so its moment and conditions can change.</p></section>`;
      }
      // A new rule is saved as plain blocks whenever it can be; there is nothing to turn into blocks by hand.
      if (rule.unpack == null || state.draft || rule.added) {
        return "";
      }
      const info = S.unpackInfoFor(rule);
      const detail = info.detail || rule.unpackDetail;
      return `<section class="in-sec in-unpack${info.available ? "" : " locked"}"><h4>Turn into editable blocks</h4><p class="muted">Its built-in trigger becomes plain When / If / Do blocks, so its moment and conditions can change. What it does stays the same.</p>${
        info.available
          ? `<button type="button" class="btn pri sm" data-act="unpack" data-rule="${rule.uid}">Turn into editable blocks</button>`
          : `<p class="why"${detail ? ` data-tip="${esc(detail)}"` : ""}>Can’t be turned into blocks yet: ${esc(info.reason)}.</p><button type="button" class="btn sm" data-act="unpack" data-rule="${rule.uid}" disabled aria-disabled="true">Turn into editable blocks</button>`
      }</section>`;
    };

    /* ================= home: ability index ================= */
    const meta = new Map();
    function rawMeta(a) {
      if (!meta.has(a.id)) {
        const g = new Set(a.r.map(r => (r.w && WHEN[r.w] ? WHEN[r.w].group : "Other")));
        // Share of rules fully rebuilt from blocks (the coverage bucket "full"), not merely documented by a block.
        const ok = a.r.filter(r => r.bk === "full").length;
        meta.set(a.id, {
          groups: S.GROUP_ORDER.filter(x => g.has(x)),
          ready: a.r.length > 0 ? ok / a.r.length : 0,
          full: ok,
          cov: (BUCKET[a.bk] || BUCKET.notStarted)[0],
        });
      }
      return meta.get(a.id);
    }
    /** The four coverage states of the home list, in the words of the rule cards. */
    const IDX_COV = [
      ["full", "Built from blocks"],
      ["part", "Partly"],
      ["one", "One piece"],
      ["none", "Not yet"],
    ];
    const IDX_COV_TIP = {
      full: "Every rule is a block the studio understands end to end: everything in it can be changed here.",
      part: "Its rules are blocks, but at least one keeps fine print in the game’s code (a target or safety rule, a built-in condition or a follow-up). Its values still change here; the fine print doesn’t.",
      one: "Kept whole on purpose: the game engine runs it as one piece, so there is nothing to rebuild.",
      none: "Not described as blocks yet.",
    };
    /** Counts for the filter chips and the "why Partly" note; the generated data never changes while open. */
    let idxStats = null;
    const idxCounts = () => {
      if (!idxStats) {
        const cov = { full: 0, part: 0, one: 0, none: 0 };
        const grp = {};
        let partRules = 0;
        let finePrint = 0;
        D.abilities.forEach(a => {
          const m = rawMeta(a);
          cov[m.cov]++;
          m.groups.forEach(g => {
            grp[g] = (grp[g] || 0) + 1;
          });
          a.r.forEach(r => {
            if (r.bk === "partly") {
              partRules++;
              if ((D.blocks[r.b]?.feas || []).length > 0) {
                finePrint++;
              }
            }
          });
        });
        idxStats = { cov, grp, partRules, finePrint };
      }
      return idxStats;
    };
    const fmtN = n => n.toLocaleString("en-US");
    /** This ability's own reason for its badge: how many rules are fully built, and the first fine print in code. */
    const idxCovTip = (a, m) => {
      const n = a.r.length;
      const head = `${fmtN(m.full)} of ${n} rule${n === 1 ? "" : "s"} fully built from blocks`;
      if (m.cov !== "part") {
        return [head, n === 0 && m.cov === "none" ? "It has no rules the studio can read yet." : IDX_COV_TIP[m.cov]];
      }
      const part = a.r.filter(r => r.bk === "partly");
      const fine = part.map(r => (D.blocks[r.b]?.feas || [])[0]).find(Boolean);
      const legacy = part.some(r => r.lg);
      const whole = a.r.filter(r => r.bk === "packageOnly" || r.bk === "engineQuery").length;
      return [
        head,
        `${part.length === 1 ? "One rule keeps" : `${part.length} rules keep`} fine print in the game’s code${fine ? `, such as “${fine.replace(/\.$/, "")}”` : ""}.${legacy ? " A built-in condition also stays in code." : ""}${whole ? ` ${whole} ${whole === 1 ? "rule is" : "rules are"} kept whole as one piece.` : ""} Open it to see each rule’s reason.`,
      ];
    };
    /** An ability's badge, in the same words as its rule cards; the cell carries the share of fully built rules (0 to
     * 100) for sorting. */
    const readyCell = (a, m) => {
      const b = BUCKET[a.bk] || BUCKET.notStarted;
      const [tt, tip] = idxCovTip(a, m);
      return `<td class="r hide-s c-cov" data-ready="${Math.round(m.ready * 100)}"><span class="bfb ${b[0]}" data-tip-title="${esc(tt)}" data-tip="${esc(tip)}">${b[1]}</span></td>`;
    };
    const GROUP_WORD = { "Cancel checks": "Prevents things", Other: "Engine" };
    const idxSortIcon = (on, dir) =>
      `<svg class="so" viewBox="0 0 10 14" width="10" height="14" aria-hidden="true"><path d="M5 1.5L8.5 5.5h-7z" fill="currentColor" opacity="${on && dir > 0 ? 1 : 0.32}"/><path d="M5 12.5L1.5 8.5h7z" fill="currentColor" opacity="${on && dir < 0 ? 1 : 0.32}"/></svg>`;
    /** One row of the list: name with its moment dots and id, what players read, rules, holders, coverage. */
    const idxRow = (a, changed, first) => {
      if (a._savedKey) {
        const rulesN = a._ruleCount || 0;
        const mons = (a.h || [])
          .slice(0, 3)
          .map(h => S.h.mon(h[0], "sm"))
          .join("");
        return `<tr data-act="open" data-key="${esc(a._savedKey)}" tabindex="${first ? 0 : -1}"${changed ? ` class="is-chg"` : ""}><td class="c-ab"><div class="nm"><span class="nm-t">${esc(a.n)}</span>${changed ? `<i class="chg" data-tip="Changed, not saved yet"></i>` : ""}<small class="num ix-id">#${a.id}</small></div></td><td class="hide-s c-ds"><div class="ds"${a.d.length > 150 ? ` data-tip="${esc(a.d)}"` : ""}>${esc(a.d) || `<span class="dim">No text yet</span>`}</div></td>
    <td class="r num c-n">${rulesN}</td><td class="r num c-pk">${mons ? `<span class="pk">${mons}</span>` : ""}<span class="pk-n">${fmtN(a.hn || 0)}</span></td><td class="r hide-s c-cov"><span class="cov c-full"><i></i>Custom</span></td></tr>`;
      }
      const m = rawMeta(a);
      const labels = a.r.map((r, i) => `${i + 1}. ${D.blocks[r.b]?.l || "Rule"}`);
      const rulesTip =
        labels.length > 0
          ? `${labels.slice(0, 6).join(" · ")}${labels.length > 6 ? ` · and ${labels.length - 6} more` : ""}`
          : "";
      const mons = a.h
        .slice(0, 3)
        .map(h => S.h.mon(h[0], "sm"))
        .join("");
      return `<tr data-act="open" data-id="${a.id}" tabindex="${first ? 0 : -1}"${changed ? ` class="is-chg"` : ""}><td class="c-ab"><div class="nm"><span class="nm-t">${esc(a.n)}</span>${changed ? `<i class="chg" data-tip="Changed, not saved yet"></i>` : ""}<small class="num ix-id">#${a.id}</small></div><div class="gb">${m.groups.map(g => `<i style="--g:${GROUPS[g][1]}" data-tip="${esc(GROUP_WORD[g] || g)}"></i>`).join("")}</div></td><td class="hide-s c-ds"><div class="ds"${a.d.length > 150 ? ` data-tip="${esc(a.d)}"` : ""}>${esc(a.d) || `<span class="dim">No text yet</span>`}</div></td>
    <td class="r num c-n"${rulesTip ? ` data-tip-title="${esc(`${a.n} · ${a.r.length} rule${a.r.length === 1 ? "" : "s"}`)}" data-tip="${esc(rulesTip)}"` : ""}>${a.r.length}</td><td class="r num c-pk"><span class="pk">${mons}</span><span class="pk-n">${fmtN(a.hn)}</span></td>${readyCell(a, m)}</tr>`;
    };
    /* Home motion: each filter group's indicator glides from the chip that was on, the counter ticks, and the first
     * rows rise in once per visit, i.e. the first time home is drawn on screen after another view or after the Studio
     * was hidden (a filter or sort fades the list instead; typing in the search never animates it). */
    let ixFx = "";
    let ixSeen = false;
    let ixEnterAt = -1e9;
    let ixHtml = "";
    const IX_IND = `<span class="ix-ind" aria-hidden="true"></span>`;
    let ixCount = null;
    const ixChipAt = c => [c.offsetLeft, c.offsetTop, c.offsetWidth];
    const ixBefore = el => {
      const was = {};
      $$(".ix-chips", el).forEach(g => {
        const on = $(".chip.on", g);
        if (on?.offsetWidth) {
          was[g.getAttribute("aria-labelledby")] = ixChipAt(on);
        }
      });
      return was;
    };
    const ixAfter = (el, was, n, enter) => {
      const cs = getComputedStyle(root);
      const dur = Number.parseFloat(cs.getPropertyValue("--bf-dur-2")) || 0;
      const easing = cs.getPropertyValue("--bf-ease-out").trim() || "ease-out";
      $$(".ix-chips", el).forEach(g => {
        const ind = $(".ix-ind", g);
        const on = $(".chip.on", g);
        const old = was[g.getAttribute("aria-labelledby")];
        const at = on ? ixChipAt(on) : old;
        if (!ind || !at?.[2]) {
          return;
        }
        ind.style.cssText = `left:${at[0]}px;top:${at[1]}px;width:${at[2]}px`;
        ind.classList.toggle("on", !!on);
        if (on && !enter && (!old || old.join() !== at.join())) {
          on.classList.add("ix-just");
        }
        if (!dur || !ind.animate || (on && old && old.join() === at.join())) {
          return;
        }
        const frames = old
          ? on
            ? [
                { transform: `translate(${old[0] - at[0]}px, ${old[1] - at[1]}px) scaleX(${old[2] / at[2]})` },
                { transform: "none" },
              ]
            : [
                { opacity: 1, transform: "none" },
                { opacity: 0, transform: "scale(0.7)" },
              ]
          : [
              { opacity: 0, transform: "scale(0.7)" },
              { opacity: 1, transform: "none" },
            ];
        ind.animate(frames, { duration: dur * (on && old ? 1.2 : 1), easing, fill: on ? "none" : "forwards" });
      });
      const b = $(".cntr b", el);
      if (b && ixCount != null && ixCount !== n && !enter) {
        b.classList.add("tick");
      }
      ixCount = n;
    };
    /** Draws home unless it would draw exactly what is on screen (the arrival, the roving focus and the indicators
     * then carry on undisturbed). A draw that changes something during the arrival (the sprites arrive) picks the
     * arrival up where it was instead of starting it over. */
    const ixPaint = (el, was, n, enter, html) => {
      if (html === ixHtml && $(".ix-f", el)) {
        return;
      }
      ixHtml = html;
      el.innerHTML = html;
      const t = performance.now() - ixEnterAt;
      if (enter && t > 0) {
        el.getAnimations({ subtree: true }).forEach(x => {
          x.currentTime = t;
        });
      }
      ixAfter(el, was, n, enter);
    };
    /** Home: one gold ring glides to the row that has keyboard focus (roving focus) and fades when focus leaves it. */
    const ixRing = e => {
      const row = x => (x?.matches?.(".home tbody tr[data-act='open']") ? x : null);
      const tr = row(e.type === "focusin" ? e.target : e.relatedTarget);
      const tw = $(".home .ix-tw");
      const ring = tw && $(".ix-ring", tw);
      if (!ring || (e.type === "focusout" && tr)) {
        return;
      }
      if (!tr?.matches(":focus-visible")) {
        ring.classList.remove("on");
        return;
      }
      ring.classList.toggle("glide", ring.classList.contains("on"));
      ring.style.height = `${tr.offsetHeight}px`;
      ring.style.transform = `translateY(${tr.getBoundingClientRect().top - tw.getBoundingClientRect().top}px)`;
      ring.classList.add("on");
    };
    function renderHome(el) {
      const changed = new Set(S.changedIds());
      const k = S.norm(state.q).trim();
      const savedAll = env.savedBlueprints();
      const savedIds = new Set(savedAll.map(([, e]) => e.id));
      const baseOnlyCount = D.abilities.filter(a => !savedIds.has(a.id)).length;
      const counts = { all: baseOnlyCount + savedAll.length, changed: changed.size, saved: savedAll.length };
      const was = ixBefore(el);
      const shown = root.getClientRects().length > 0;
      // The app draws home a few times while the Studio opens: draws during the arrival keep it (and ixPaint skips
      // the identical ones, so it isn't cut short).
      const enter = shown && (!ixSeen || lastView !== "home" || performance.now() - ixEnterAt < 600);
      ixSeen = shown;
      if (enter && performance.now() - ixEnterAt >= 600) {
        ixEnterAt = performance.now();
      }
      const body = enter ? `<tbody class="bf-stagger">` : ixFx ? `<tbody class="ix-swap ix-${ixFx}">` : "<tbody>";
      ixFx = "";
      el.className = "ers-view home";
      if (state.homeState === "saved") {
        const saved = savedAll.filter(([, e]) => !k || S.norm(e.name).includes(k) || S.norm(e.description).includes(k));
        ixPaint(
          el,
          was,
          saved.length,
          enter,
          `${homeFilters(saved.length, savedAll.length, counts)}<div class="ix-tw"><span class="ix-ring" aria-hidden="true"></span><table class="tbl idx sv"><colgroup><col class="w-ab"><col><col class="w-id"></colgroup><thead><tr><th class="c-ab">New ability</th><th class="hide-s c-ds">What players read</th><th class="r c-id">Id</th></tr></thead>${body}${saved
            .map(
              ([key, e], i) =>
                `<tr data-act="open" data-key="${esc(key)}" tabindex="${i === 0 ? 0 : -1}"><td class="c-ab"><div class="nm"><span class="nm-t">${esc(e.name)}</span></div></td><td class="hide-s c-ds"><div class="ds">${esc(e.description)}</div></td><td class="r c-id"><span class="num">#${e.id}</span></td></tr>`,
            )
            .join(
              "",
            )}</tbody></table>${saved.length > 0 ? "" : `<div class="ix-empty"><b>${savedAll.length > 0 ? "No saved new ability matches the search." : "No saved new abilities yet."}</b><span>${savedAll.length > 0 ? "Clear the search to see all of them." : "Change any ability and save it: it is saved as a new ability (id 20000 and up) and listed here."}</span></div>`}</div>`,
        );
        return;
      }
      const cov = state.homeBk || null;
      const savedRows =
        (state.homeState === "all" || state.homeState === "changed") && !state.homeGroup && !cov
          ? savedAll
              .filter(
                ([, e]) =>
                  (state.homeState !== "changed" || changed.has(e.id))
                  && (!k || S.norm(e.name).includes(k) || S.norm(e.description).includes(k)),
              )
              .map(([savedKey, e]) => {
                const raw = S.raw(e.id);
                return {
                  id: e.id,
                  n: e.name,
                  d: e.description || "",
                  r: [],
                  hn: raw?.hn || 0,
                  h: raw?.h || [],
                  _savedKey: savedKey,
                  _ruleCount:
                    (e.composition?.length || 0)
                    + (e.rules?.length || 0)
                    + (e.componentRules?.length || 0)
                    + (e.mechanics?.length || 0)
                    + (e.includes?.length || 0)
                    + (e.modifiers?.length || 0),
                };
              })
          : [];
      const list = [
        ...D.abilities.filter(
          a =>
            !savedIds.has(a.id)
            && (!state.homeGroup || rawMeta(a).groups.includes(state.homeGroup))
            && (!cov || rawMeta(a).cov === cov)
            && (state.homeState !== "changed" || changed.has(a.id))
            && (!k || S.norm(a.n).includes(k) || S.norm(a.d).includes(k)),
        ),
        ...savedRows,
      ];
      const key = state.homeSort;
      const dir = state.homeDir;
      const val = a =>
        key === "n"
          ? a.n.toLowerCase()
          : key === "r"
            ? a._savedKey
              ? a._ruleCount
              : a.r.length
            : key === "ready"
              ? a._savedKey
                ? 1
                : rawMeta(a).ready
              : a.hn;
      // A search puts names that start with it first.
      const lead = a => (k && S.norm(a.n).startsWith(k) ? 0 : 1);
      list.sort(
        (x, y) => lead(x) - lead(y) || (val(x) < val(y) ? -1 : val(x) > val(y) ? 1 : 0) * dir || x.n.localeCompare(y.n),
      );
      const th = (k2, label, cls = "", title = "") =>
        `<th class="${cls}"${key === k2 ? ` aria-sort="${dir > 0 ? "ascending" : "descending"}"` : ""}><button type="button" data-act="sort" data-k="${k2}"${title ? ` title="${title}"` : ""}${key === k2 ? ` class="on"` : ""}><span>${label}</span>${idxSortIcon(key === k2, dir)}</button></th>`;
      const filtered = !!(k || cov || state.homeGroup || state.homeState === "changed");
      ixPaint(
        el,
        was,
        list.length,
        enter,
        `${homeFilters(list.length, counts.all, counts)}<div class="ix-tw"><span class="ix-ring" aria-hidden="true"></span>
  <table class="tbl idx${list.length === 0 ? " is-empty" : ""}"><colgroup><col class="w-ab"><col><col class="w-r"><col class="w-pk"><col class="w-cov"></colgroup><thead><tr>${th("n", k ? "Ability · name matches first" : "Ability", "c-ab")}<th class="hide-s c-ds">What players read</th>${th("r", "Rules", "r c-n")}${th("hn", "Pokémon", "r c-pk")}${th("ready", "Built from blocks", "r hide-s c-cov", esc(BUILT_TIP))}</tr></thead>${body}
  ${list
    .slice(0, state.homeLimit)
    .map((a, i) => idxRow(a, changed.has(a.id), i === 0))
    .join(
      "",
    )}</tbody></table>${list.length > state.homeLimit ? `<div class="ix-more"><span class="num">Showing ${fmtN(state.homeLimit)} of ${fmtN(list.length)}</span><button type="button" class="btn idx-more bf-tactile" data-act="more-rows">Show ${fmtN(Math.min(200, list.length - state.homeLimit))} more</button></div>` : ""}${
    list.length > 0
      ? ""
      : `<div class="ix-empty"><b>${state.homeState === "changed" && changed.size === 0 ? "You haven’t changed any ability yet." : "No ability matches."}</b><span>${state.q ? `Nothing is called or reads “${esc(state.q)}”${cov || state.homeGroup || state.homeState === "changed" ? " with these filters" : ""}.` : state.homeState === "changed" && changed.size === 0 ? "Open any ability and change a value, a rule or its text: it shows up here." : "No ability has all of these filters."}</span>${filtered && !(state.homeState === "changed" && changed.size === 0 && !k) ? `<button type="button" class="btn sm" data-act="fclear">Clear search and filters</button>` : state.homeState === "changed" ? `<button type="button" class="btn sm" data-act="fclear">Show all abilities</button>` : ""}</div>`
  }</div>`,
      );
    }
    const homeFilters = (n, of, counts) => {
      const st = idxCounts();
      const chip = (cls, on, attrs, label, count, extra = "") =>
        `<button type="button" class="chip ${cls}${on ? " on" : ""}" ${attrs} aria-pressed="${on}"${extra}>${label}${count == null ? "" : `<span class="ix-cn num">${fmtN(count)}</span>`}</button>`;
      const why = `Partly means the values of its rules are blocks you can change here, while their fine print (who they can target, safety rules, built-in conditions) stays as the game has it. Only ${fmtN(st.cov.full)} abilities have no fine print at all.`;
      return `<section class="filters ix-f" aria-label="Filter the abilities">
  <div class="fl-row"><span class="fl" id="ix-l-show">Show</span><div class="ix-chips" role="group" aria-labelledby="ix-l-show">${IX_IND}${[
    ["all", "All abilities"],
    ["changed", "Changed by me"],
    ["saved", "Saved new abilities"],
  ]
    .map(s => chip("", state.homeState === s[0], `data-act="fstate" data-s="${s[0]}"`, s[1], counts[s[0]]))
    .join("")}</div><span class="cntr num" aria-live="polite"><b>${fmtN(n)}</b> of ${fmtN(of)}</span></div>${
    // Saved new abilities are only searched: the moment and coverage filters belong to the game's abilities.
    state.homeState === "saved"
      ? ""
      : `
  <div class="fl-row"><span class="fl" id="ix-l-acts">Acts</span><div class="ix-chips" role="group" aria-labelledby="ix-l-acts">${IX_IND}${S.GROUP_ORDER.slice(
    0,
    12,
  )
    .map(g =>
      chip(
        "gchip",
        state.homeGroup === g,
        `style="--g:${GROUPS[g][1]}" data-act="fgroup" data-g="${esc(g)}"`,
        `<i></i>${esc(GROUP_WORD[g] || g)}`,
        null,
        ` data-tip="${fmtN(st.grp[g] || 0)} abilities have a rule of this kind"`,
      ),
    )
    .join("")}</div></div>
  <div class="fl-row ix-cov"><span class="fl" id="ix-l-cov">Built</span><div class="ix-chips" role="group" aria-labelledby="ix-l-cov">${IX_IND}${IDX_COV.map(
    ([c, label]) =>
      chip(
        `cchip c-${c}`,
        (state.homeBk || null) === c,
        `data-act="fcov" data-c="${c}"`,
        `<i></i>${label}`,
        st.cov[c],
        ` data-tip-title="${esc(label)}" data-tip="${esc(IDX_COV_TIP[c])}"`,
      ),
  ).join(
    "",
  )}</div><span class="ix-bar" aria-hidden="true">${IDX_COV.map(([c]) => `<i class="c-${c}" style="flex:${st.cov[c]}"></i>`).join("")}</span><button type="button" class="ix-why" data-tip-title="Why so many abilities are Partly" data-tip="${esc(why)}" aria-label="${esc(`Why so many abilities are Partly: ${why}`)}">Why so many Partly?</button></div>`
  }
</section>`;
    };

    /* ================= palette (search abilities, blocks and actions) ================= */
    let palEl = null;
    let palKb = 0;
    const closePal = () => {
      if (palEl) {
        palEl.remove();
        palEl = null;
      }
    };
    /** Under the search box of an open ability: abilities, effects to add and actions. (Home filters its list instead.) */
    function drawPal() {
      const ask = $(".ers-ask");
      if (state.view !== "ability") {
        closePal();
        return;
      }
      const q = ask.value.trim();
      const a = S.realAb();
      const items = [];
      const hl = s => {
        const i = s.toLowerCase().indexOf(q.toLowerCase());
        return i < 0 || !q
          ? esc(s)
          : `${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + q.length))}</mark>${esc(s.slice(i + q.length))}`;
      };
      const abs = q ? S.searchAbilities(q, 6) : [];
      const qn = S.norm(q);
      const savedMatches = q
        ? env
            .savedBlueprints()
            .filter(([, e]) => S.norm(e.name).includes(qn) || S.norm(e.description).includes(qn))
            .slice(0, 4)
        : [];
      items.push(
        ...savedMatches.map(([savedKey, e]) => ({
          g: "Abilities",
          h: `<span class="t"><b>${hl(e.name)}</b><small>${esc((e.description || "").slice(0, 90))}</small></span><span class="r">Custom · #${e.id}</span>`,
          go: () => env.openSaved(savedKey),
        })),
        ...abs.map(x => ({
          g: "Abilities",
          h: `<span class="t"><b>${hl(x.n)}</b><small>${esc(S.raw(x.id).d.slice(0, 90))}</small></span><span class="r">${x.r} rule${x.r === 1 ? "" : "s"} · ${x.hn} Pokémon</span>`,
          go: () => S.openAbility(x.id),
        })),
      );
      if (a && q.length > 1) {
        S.searchBlocks(q, 4).forEach(x =>
          items.push({
            g: `Add a rule to ${a.name}`,
            h: `<span class="t"><b>${esc(x.b.l)}</b><small>${esc(x.b.w && WHEN[x.b.w] ? WHEN[x.b.w].label : "Built-in moment")} · used by ${x.b.n} abilities</small></span><span class="r">add</span>`,
            go: () => S.ops.addRule(x.i),
          }),
        );
      }
      if (!q) {
        state.open
          .filter(id => id !== state.cur)
          .slice(-4)
          .forEach(id =>
            items.push({
              g: "Open",
              h: `<span class="t"><b>${esc(S.get(id).name)}</b></span>`,
              go: () => S.openAbility(id),
            }),
          );
        items.push(
          {
            g: "Actions",
            h: `<span class="t"><b>New ability</b><small>Start empty, then describe it or add rules</small></span>`,
            go: () => S.openAbility(S.newAbility().id),
          },
          {
            g: "Actions",
            h: `<span class="t"><b>All abilities</b><small>Browse and filter all ${D.abilities.length.toLocaleString("en-US")}</small></span>`,
            go: () => {
              state.view = "home";
              S.emit();
            },
          },
        );
      }
      if (items.length === 0) {
        closePal();
        return;
      }
      if (!palEl) {
        palEl = document.createElement("div");
        palEl.className = "pal";
        palEl.setAttribute("role", "listbox");
        root.appendChild(palEl);
      }
      palKb = Math.min(palKb, items.length - 1);
      let g = null;
      palEl.innerHTML = items
        .map((it, i) => {
          const head = it.g === g ? "" : `<div class="grp">${esc(it.g)}</div>`;
          g = it.g;
          return `${head}<button type="button" class="it${i === palKb ? " kb" : ""}" data-i="${i}" role="option">${it.h}</button>`;
        })
        .join("");
      palEl._items = items;
      const r = ask.getBoundingClientRect();
      const w = Math.min(520, innerWidth - 16);
      palEl.style.width = `${w}px`;
      palEl.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
      palEl.style.top = `${r.bottom + 6}px`;
      $$(".it", palEl).forEach(b => {
        b.onmousedown = e => {
          e.preventDefault();
          run(+b.dataset.i);
        };
      });
    }
    function run(i) {
      const it = palEl?._items[i];
      if (!it) {
        return;
      }
      const ask = $(".ers-ask");
      closePal();
      if (!state.draft) {
        ask.value = "";
      }
      ask.blur();
      it.go();
      if (state.view === "home" && !state.draft) {
        state.q = "";
      }
    }

    /* ================= drawers ================= */
    let drawerKind = null;
    const openDrawer = k => {
      drawerKind = k;
      drawDrawer();
      $(".drawer").classList.add("open");
      $(".scrim").classList.add("on");
    };
    const closeDrawer = () => {
      drawerKind = null;
      $(".drawer").classList.remove("open");
      $(".scrim").classList.remove("on");
    };
    let species = null;
    function buildSpecies() {
      if (!species) {
        const m = new Map();
        D.abilities.forEach(x =>
          x.h.forEach(h => {
            const l = m.get(h[0]) || [];
            l.push([x.n, h[1]]);
            m.set(h[0], l);
          }),
        );
        species = m;
      }
      return species;
    }
    function drawDrawer() {
      const el = $(".drawer");
      if (!drawerKind) {
        return;
      }
      const head = (kicker, title, sub) =>
        `<div class="dhead"><div><span class="dk">${kicker}</span><h3>${title}</h3><p>${sub}</p></div><button type="button" class="btn ghost icon x" data-act="close-drawer" aria-label="Close (Esc)">${IDX_ICON.close}</button></div>`;
      if (drawerKind === "changes") {
        const ids = S.changedIds();
        const blocked = ids.filter(id => S.saveProblems(S.get(id)).length);
        el.setAttribute("aria-label", "Review changes");
        el.innerHTML = `${head(
          "Review changes",
          ids.length > 0 ? `${ids.length} changed abilit${ids.length > 1 ? "ies" : "y"}` : "No changes yet",
          "Every change is saved as a new ability (id 20000 and up); the game’s own abilities stay as they are. Check every line before it goes to the beta server.",
        )}<div class="dbody">
    ${ids
      .map(id => {
        const a = S.get(id);
        const bp = env.blueprintOf(a);
        const problems = S.saveProblems(a);
        return `<section class="diff${problems.length > 0 ? " is-bad" : ""}"><header><b>${esc(a.name)}</b>${problems.length > 0 ? `<span class="bf-badge is-warn">Can’t save yet</span>` : ""}<button type="button" class="btn sm ghost" data-act="open" data-id="${id}">Open</button><button type="button" class="btn sm ghost bad" data-act="revert" data-id="${id}">${a.isNew ? "Discard" : "Revert"}</button></header>${bp ? `<p class="saves">Saves as <b>${esc(bp.name)}</b> <span class="num">#${bp.id}</span>${S.raw(a.id) ? `, a new ability built from ${esc(S.raw(a.id).n)}` : ""}.</p>` : ""}${problems.map(t => `<div class="chk warn"><i>!</i><span>${esc(t)}</span></div>`).join("")}${linesHtml(diffLines(a._origObj, a, a.isNew))}</section>`;
      })
      .join(
        "",
      )}${ids.length > 0 ? "" : `<div class="ix-empty"><b>Nothing to review.</b><span>Change any value, add a rule, or ask the AI. Changes collect here, one card per ability.</span></div>`}</div>${
      ids.length > 0
        ? `<div class="dfoot">${blocked.length > 0 ? `<div class="chk warn"><i>!</i><span>${blocked.length} abilit${blocked.length > 1 ? "ies" : "y"} can’t be saved yet; fix the lines marked above.</span></div>` : ""}<div class="dacts"><button type="button" class="btn" data-act="save">Save as new ability</button><button type="button" class="btn pri" data-act="deploy">Commit &amp; deploy to beta</button></div><p class="muted">Save as new ability stores each change as its own ability; Commit &amp; deploy also puts the saved ones on the beta site. Your name and the editor password are in Staff Auth. To put a new ability on a Pokémon, use Assignments.</p></div>`
        : document.body.classList.contains("community-mode")
          ? ""
          : `<div class="dfoot"><div class="dacts"><button type="button" class="btn pri" data-act="deploy">Deploy saved changes to beta</button></div><p class="muted">No unsaved local edits. Deploy rebuilds and publishes the latest saved changes on the branch to the beta site.</p></div>`
    }`;
      } else {
        const a = S.realAb();
        const bp = a && env.blueprintOf(a);
        el.setAttribute("aria-label", "Give it to a Pokémon");
        el.innerHTML = `${head("Assignments", `Give ${esc(a ? a.name : "it")} to a Pokémon`, "Who has which ability is set in Assignments, on each Pokémon’s ability slots.")}<div class="dbody">
      ${bp ? `<p>Your changes save as <b>${esc(bp.name)}</b> <span class="num">#${bp.id}</span>. In Assignments, pick the Pokémon and put this ability on a slot; save both together.</p>` : `<p class="muted">Change something first: an edited ability is saved as a new one, and that new ability is what you give to a Pokémon. The game’s own abilities are already in Assignments.</p>`}</div><div class="dfoot"><div class="dacts"><button type="button" class="btn${bp ? " pri" : ""}" data-act="assign">Open Assignments</button></div></div>`;
      }
    }
    /* ================= confirm dialog (discard, revert, delete) ================= */
    let dlgEl = null;
    let dlgBack = null;
    const closeDlg = () => {
      if (!dlgEl) {
        return;
      }
      const box = dlgEl;
      dlgEl = null;
      box.classList.remove("on");
      box.classList.add("out");
      setTimeout(() => box.remove(), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160);
      const back = dlgBack && sameControl(dlgBack);
      dlgBack = null;
      if (back) {
        back.focus({ preventScroll: true });
      }
    };
    /** A small confirm that names exactly what is lost. It opens beside the button that asked (so the lines being
     * discarded stay readable), centred when that button is gone (a menu item). Cancel has the focus; Esc, the scrim
     * and Cancel keep everything. */
    function idxConfirm(anchor, o) {
      closeDlg();
      dlgBack = anchor;
      const box = document.createElement("div");
      box.className = "dlg-wrap";
      box.innerHTML = `<div class="dlg-scrim" data-dlg="no"></div><section class="dlg${o.danger ? " danger" : ""}" role="alertdialog" aria-modal="true" aria-labelledby="ers-dlg-t" aria-describedby="ers-dlg-b"><span class="dlg-i" aria-hidden="true">${o.danger ? IDX_ICON.trash : IDX_ICON.review}</span><h3 id="ers-dlg-t">${esc(o.title)}</h3><p id="ers-dlg-b">${esc(o.body)}</p><div class="dlg-a"><button type="button" class="btn" data-dlg="no">Cancel</button><button type="button" class="btn ${o.danger ? "danger" : "pri"}" data-dlg="ok">${esc(o.ok)}</button></div></section>`;
      root.appendChild(box);
      // Placed under `o.at` (the whole card, so its lines stay readable) or the button itself.
      const at = o.at?.isConnected ? o.at : anchor?.isConnected ? anchor : null;
      const ar = at ? at.getBoundingClientRect() : null;
      if (ar) {
        const dlg = $(".dlg", box);
        box.classList.add("anchored");
        const w = dlg.offsetWidth;
        const h = dlg.offsetHeight;
        const below = ar.bottom + 8 + h <= innerHeight - 8;
        dlg.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - w - 8, ar.right - w)))}px`;
        dlg.style.top = `${Math.round(below ? ar.bottom + 8 : Math.max(8, ar.top - h - 8))}px`;
      }
      dlgEl = box;
      box.addEventListener("click", e => {
        const b = e.target.closest("[data-dlg]");
        if (!b) {
          return;
        }
        const ok = b.dataset.dlg === "ok";
        closeDlg();
        if (ok) {
          o.run();
        }
      });
      requestAnimationFrame(() => box.classList.add("on"));
      $("[data-dlg='no'].btn", box).focus({ preventScroll: true });
    }
    const idxIcon = d =>
      `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const IDX_ICON = {
      review: idxIcon("M3 2.5h7l3 3v8H3zM10 2.5v3h3M5.5 8.5h5M5.5 11h3.5"),
      plus: idxIcon("M8 3v10M3 8h10"),
      copy: idxIcon("M5.5 5.5h7v7h-7zM3.5 10.5v-7h7"),
      blueprint: idxIcon("M2.5 3.5h11v9h-11zM2.5 6.5h11M6 6.5v6"),
      trash: idxIcon("M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5M7 7v4M9 7v4"),
      close: idxIcon("M4 4l8 8M12 4l-8 8"),
    };

    const fmtRuns = n => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));
    const svg = (d, extra = "") =>
      `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" ${extra}><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const ICON = {
      back: svg("M10 3L5 8l5 5"),
      undo: svg("M6 3L2.5 6.5 6 10M3 6.5h6.5a3.5 3.5 0 010 7H7"),
      search: svg("M7 11.6A4.6 4.6 0 107 2.4a4.6 4.6 0 000 9.2zM10.4 10.4L14 14"),
      rule: svg("M3 4h10M3 8h10M3 12h6"),
      mons: svg(
        "M8 2.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2.5 8h3.6M9.9 8h3.6M8 9.6a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2z",
      ),
      test: svg("M5 2.5v4L2.5 13a.8.8 0 00.7 1h9.6a.8.8 0 00.7-1L11 6.5v-4M4 2.5h8M4.2 10h7.6"),
      checks: svg("M3 8.5l3 3 7-7"),
      spark: `<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M10 1.5l1.9 5.1 5.1 1.9-5.1 1.9L10 15.5 8.1 10.4 3 8.5l5.1-1.9z" fill="currentColor"/><path d="M16 13l.8 2.2L19 16l-2.2.8L16 19l-.8-2.2L13 16l2.2-.8z" fill="currentColor" opacity=".7"/></svg>`,
    };

    /* ================= studio header ================= */
    /** The one primary action, updated in place so its states morph (CSS transitions) instead of being redrawn. */
    let saveWas = "";
    function drawSave(n, blocked, savesAs = "", inPlace = false) {
      const btn = $(".sh .save");
      const kind = n === 0 ? "off" : blocked > 0 ? "warn" : "ready";
      // The status pill says "Can't save yet"; the button keeps its name and turns amber (it opens the checks then).
      const text = inPlace ? "Save changes" : n > 1 ? "Save abilities" : "Save as new ability";
      btn.disabled = n === 0;
      btn.classList.toggle("warn", kind === "warn");
      btn.classList.toggle("ready", kind === "ready");
      btn.dataset.tip =
        n === 0
          ? inPlace
            ? "Change the name, text, or rules to update this custom ability in place"
            : "Change something first: edits to built-in abilities save as a new custom copy"
          : blocked > 0
            ? "Something can’t be saved yet: click to see why"
            : inPlace
              ? `${savesAs}Update ${n === 1 ? "this custom ability" : `all ${n} custom abilities`} in place. Your name and the editor password are in Staff Auth.`
              : `${savesAs}Save ${n === 1 ? "the changed ability" : `all ${n} changed abilities`}. Your name and the editor password are in Staff Auth.`;
      const label = $(".sv-t", btn);
      const cnt = $(".cnt", btn);
      if (label.textContent !== text) {
        label.textContent = text;
        if (saveWas && label.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
          label.animate(
            [
              { opacity: 0, transform: "translateY(40%)" },
              { opacity: 1, transform: "none" },
            ],
            {
              duration: 200,
              easing: "cubic-bezier(.2,.8,.2,1)",
            },
          );
        }
      }
      cnt.textContent = String(n);
      cnt.setAttribute("aria-label", `${n} changed`);
      if (saveWas && saveWas !== kind && kind !== "off") {
        btn.classList.remove("morph");
        void btn.offsetWidth;
        btn.classList.add("morph");
      }
      saveWas = kind;
    }
    S.savedFlash = () => {
      const btn = $(".sh .save");
      if (btn) {
        btn.classList.remove("morph", "saved");
        void btn.offsetWidth;
        btn.classList.add("saved");
      }
    };
    function drawHeader(home, a) {
      const ids = S.changedIds();
      const blocked = ids.filter(id => S.saveProblems(S.get(id)).length > 0);
      root.classList.toggle("is-home", home);
      const nmFocused = document.activeElement?.id === "ers-nm";
      const nmSel = nmFocused
        ? [document.activeElement.selectionStart, document.activeElement.selectionEnd, document.activeElement.value]
        : null;
      const ask = $(".ers-ask");
      ask.placeholder = home
        ? `Search ${D.abilities.length.toLocaleString("en-US")} abilities by name or by what players read…`
        : "Find an ability…";
      const n = ids.length;
      let pills = "";
      if (home) {
        $(".sh-l").innerHTML =
          `<img class="sh-crest" src="./assets/ui/nav-studio.webp" alt="Ability Studio" width="40" height="40" data-ability-mode="studio" />`;
      } else {
        const real = S.realAb();
        const changed = S.isChanged(real);
        const problems = state.draft ? [] : S.saveProblems(real);
        const warns = S.checks(a).filter(c => c.level === "warn");
        const icons = a.holders
          .slice(0, 6)
          .map(h => S.h.mon(h[0], "sm"))
          .join("");
        const isSavedCustom = Boolean(env.savedKey?.(real));
        const modeNote = isSavedCustom
          ? "Custom · edits &amp; rename save in place"
          : real.isNew
            ? "New custom ability"
            : "Built-in · edits save as a new custom copy";
        $(".sh-l").innerHTML =
          `<button type="button" class="btn ghost icon sh-back" data-act="home" aria-label="Back to all abilities" data-tip="All abilities">${ICON.back}</button><img class="sh-crest" src="./assets/ui/nav-studio.webp" alt="" width="40" height="40" /><div class="idn">${S.h.head(a)}<div class="meta"><span class="num">#${a.id}</span><span>${a.rules.length + (a.extra?.count || 0)} rule${a.rules.length + (a.extra?.count || 0) === 1 ? "" : "s"}</span><span>${modeNote}</span></div></div><button type="button" class="mons-lk" data-act="tab" data-tab="mons" data-tip="Who has it: click for the list by slot"><span class="mons-k">Holders</span>${icons ? `<span class="mons">${icons}</span>` : ""}<b class="num">${a.holderCount}</b><span class="mons-w">Pokémon</span></button>`;
        const nChg = changed
          ? Math.max(1, diffLines(real._origObj, real, real.isNew).filter(l => l[0] === "add").length)
          : 0;
        // One pill for the checks: what blocks saving, else what is worth a look, else all good. Hover lists the
        // reasons, a click opens Checks. A savable change also shows its count (a click opens the review).
        const reasons = warns.map(c => c.text).join(" · ");
        const [kind, label, mark] =
          problems.length > 0
            ? ["bad", `Can’t save yet · ${warns.length}`, "!"]
            : warns.length > 0
              ? ["note", `${warns.length} to check`, "i"]
              : ["ok", "All good", "✓"];
        pills = `<button type="button" class="pill chk-p ${kind}${ui.tab === "checks" ? " on" : ""}" data-act="tab" data-tab="checks" role="status" title="${esc(reasons ? `${reasons} (click to see the checks)` : "Text and rules agree; nothing blocks saving. Click to see the checks.")}"><i>${mark}</i>${esc(label)}</button>${
          changed && problems.length === 0
            ? `<button type="button" class="pill st chg" data-act="changes" data-tip="Every change, line by line"><b class="num" data-tick="chg">${nChg}</b> change${nChg === 1 ? "" : "s"}</button>`
            : `<span class="pill st chg is-slot" aria-hidden="true"><b class="num">0</b> changes</span>`
        }`;
      }
      const canUndo = !home && S.realAb()?._undo.length > 0;
      $(".sh-acts").innerHTML = `${pills}${
        home
          ? `<button type="button" class="btn ghost bf-tactile" data-act="new">+ New ability</button>`
          : `<button type="button" class="btn ghost" data-act="undo" data-tip="Undo (Ctrl+Z)"${canUndo ? "" : " disabled"}>${ICON.undo}<span>Undo</span></button>`
      }<button type="button" class="btn ghost" data-act="assign" data-tip="Give abilities to Pokémon (the editor’s Assignments)">Assignments</button><button type="button" class="btn ghost icon" data-act="more" aria-label="More" data-tip="More: review changes, blueprint editor">⋯</button>${
        n > 0 && home
          ? `<button type="button" class="btn ghost" data-act="changes" data-tip="Every change, line by line">Review</button>`
          : ""
      }`;
      const opened = home ? null : S.realAb();
      const bpNow = opened && S.isChanged(opened) ? env.blueprintOf(opened) : null;
      const allSavedInPlace =
        n > 0 ? ids.every(id => Boolean(env.savedKey?.(S.get(id)))) : Boolean(opened && env.savedKey?.(opened));
      drawSave(n, blocked.length, bpNow ? `Saves as ${bpNow.name} #${bpNow.id}. ` : "", allSavedInPlace);
      if (nmSel) {
        const nextNm = $("#ers-nm");
        if (nextNm) {
          nextNm.value = nmSel[2];
          nextNm.focus({ preventScroll: true });
          if (nmSel[0] != null && nmSel[1] != null) {
            try {
              nextNm.setSelectionRange(nmSel[0], nmSel[1]);
            } catch {}
          }
        }
      }
    }

    /** A first draft of the in-game text, written from what the rules really do. */
    S.textFromRules = a =>
      a.rules
        .map(r =>
          (S.h.plain(r) || S.ruleSentence(r))
            .replace(/<[^>]+>/g, "")
            .replace(/\s*(If several are listed|With several statuses)[^.]*\./g, "")
            .replace(/\s*Foes that block[^.]*\./g, "")
            .replace(/\s*\(as shipped\)/g, "")
            .trim(),
        )
        .filter((t, i, l) => l.indexOf(t) === i)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 500);

    /* ================= workspace: text, AI + Try it, the turn board, the palette, the side panel ================= */
    function workspaceHtml(a) {
      return `<div class="dock-slot"></div><div class="col">
  <section class="idt${a._origObj && a.desc !== a._origObj.desc ? " dirty" : ""}"><div class="idt-h"><label for="ers-desc">What players read</label>${a._origObj && a.desc !== a._origObj.desc ? `<i class="bf-dirty-dot" data-tip="Changed since you opened it"></i>` : ""}${
    state.sel
    && a.desc
    && S.h
      .markText(
        a.desc,
        a.rules.find(r => r.uid === state.sel),
      )
      .includes("<mark>")
      ? `<span class="idt-mk">Marked: the words of rule ${a.rules.findIndex(r => r.uid === state.sel) + 1}</span>`
      : ""
  }<span class="cnt num" style="--f:${a.desc.length / 500}" data-tip="Characters used of the 500 the summary screen shows">${a.desc.length}/500</span>${a.rules.length > 0 && !state.draft ? `<button type="button" class="lk" data-act="write-text" data-tip="Replace the text with a draft written from the rules">Write it from the rules</button>` : ""}</div>${S.h.textPanel(a)}</section>
  <div class="lt"><div class="ai-slot"></div>${S.h.tryBar(a)}</div>
  <div class="tray-slot"></div>
  <div class="stage dir-B" data-scroll="stage"></div></div>${sideHtml(a)}`;
    }
    const sideTitle = (tab, a) =>
      tab === "rule"
        ? state.sel
          ? `Rule ${a.rules.findIndex(r => r.uid === state.sel) + 1}`
          : "Rules"
        : tab === "mons"
          ? `Pokémon with ${a.name}`
          : "Checks";
    /** The side panel: the inspector of the selected rule, who has the ability, or the checks. Closed: nothing. It slides
     * in when it opens, and its body settles in again only when another rule or tab is shown (not on every edit). */
    let panelWas = null;
    let sideKey = "";
    function extraRuleInspectorHtml(a, selId) {
      const vocab = env.vocabulary || env.model?.vocabulary || D.vocabulary || {};
      const allWhens = vocab.whens || [];
      const whens = allWhens.some(w => w.composable === true)
        ? allWhens.filter(w => w.composable === true)
        : allWhens.filter(w => w.implemented !== false);
      const conds = (vocab.conditions || []).filter(c => c.implemented !== false && c.escapeHatch !== true);
      const effs = (vocab.effects || []).filter(e => e.implemented !== false && e.kind !== "package");
      const STATS = ["HP", "ATK", "DEF", "SPATK", "SPDEF", "SPD", "ACC", "EVA"];
      const TYPES = [
        "NORMAL",
        "FIRE",
        "WATER",
        "ELECTRIC",
        "GRASS",
        "ICE",
        "FIGHTING",
        "POISON",
        "GROUND",
        "FLYING",
        "PSYCHIC",
        "BUG",
        "ROCK",
        "GHOST",
        "DRAGON",
        "DARK",
        "STEEL",
        "FAIRY",
      ];

      const renderParam = (ci, part, pidx, pDef, curVal) => {
        const val = curVal ?? pDef.default ?? "";
        const attrs = `data-comp-edit="${ci}" data-part="${part}" data-pidx="${pidx}" data-pid="${esc(pDef.id)}"`;
        const ctrl = pDef.control || pDef.type || "text";
        if (Array.isArray(pDef.options) && pDef.options.length > 0) {
          const opts = pDef.options
            .map(o => {
              const ov = typeof o === "object" ? o.value : o;
              const ol = typeof o === "object" ? o.label : pDef.optionLabels?.[o] || o;
              return `<option value="${esc(ov)}"${String(ov) === String(val) ? " selected" : ""}>${esc(ol)}</option>`;
            })
            .join("");
          return `<label class="er-ci-fld"><span>${esc(pDef.label || pDef.id)}</span><select ${attrs}>${opts}</select></label>`;
        }
        if (ctrl === "stat") {
          return `<label class="er-ci-fld"><span>${esc(pDef.label || pDef.id)}</span><select ${attrs}>${STATS.map(st => `<option value="${st}"${String(val).toUpperCase() === st ? " selected" : ""}>${st}</option>`).join("")}</select></label>`;
        }
        if (ctrl === "type") {
          return `<label class="er-ci-fld"><span>${esc(pDef.label || pDef.id)}</span><select ${attrs}>${TYPES.map(tp => `<option value="${tp}"${String(val).toUpperCase() === tp ? " selected" : ""}>${tp}</option>`).join("")}</select></label>`;
        }
        if (ctrl === "boolean") {
          const chk = val === true || val === "true";
          return `<label class="er-ci-chk"><input type="checkbox" ${attrs}${chk ? " checked" : ""} /><span>${esc(pDef.label || pDef.id)}</span></label>`;
        }
        if (ctrl === "number" || ctrl === "integer") {
          return `<label class="er-ci-fld"><span>${esc(pDef.label || pDef.id)}</span><input type="number" ${attrs} value="${esc(val)}"${pDef.min == null ? "" : ` min="${pDef.min}"`}${pDef.max == null ? "" : ` max="${pDef.max}"`} step="${pDef.step ?? (pDef.integer ? 1 : 0.05)}" /></label>`;
        }
        return `<label class="er-ci-fld"><span>${esc(pDef.label || pDef.id)}</span><input type="text" ${attrs} value="${esc(val)}" /></label>`;
      };

      if (selId.startsWith("comp:")) {
        const ci = Number(selId.slice(5));
        const comp = a.extra?.composition?.[ci];
        if (!comp) {
          return `<p class="muted">Rule not found.</p>`;
        }
        return `<div class="er-ci-wrap">
          <label class="er-ci-fld"><span>Trigger (WHEN)</span><select data-comp-when="${ci}">${whens
            .map(
              w =>
                `<option value="${esc(w.id)}"${comp.when?.block === w.id ? " selected" : ""}>${esc(w.label || w.id)}</option>`,
            )
            .join("")}</select></label>
          <label class="er-ci-fld"><span>Chance (%)</span><input type="number" min="1" max="100" value="${esc(comp.chance ?? 100)}" data-comp-chance="${ci}" /></label>
          <div class="er-ci-sec"><b>Conditions (IF)</b><button type="button" class="btn sm ghost" data-act="comp-add-if" data-ci="${ci}">+ If</button></div>
          ${(comp.if || [])
            .map((c, idx) => {
              if (!c?.block && (c?.any || c?.all || c?.not)) {
                const descNode = n =>
                  n
                    ? Array.isArray(n.any)
                      ? `(${n.any.map(descNode).join(" OR ")})`
                      : Array.isArray(n.all)
                        ? `(${n.all.map(descNode).join(" AND ")})`
                        : n.not
                          ? `NOT ${descNode(n.not)}`
                          : `${n.block}${
                              n.params
                                ? `(${Object.entries(n.params)
                                    .map(([k, v]) => `${k}=${v}`)
                                    .join(", ")})`
                                : ""
                            }`
                    : "";
                return `<div class="er-ci-blk"><div class="er-ci-row"><span class="er-ci-grp">${esc(descNode(c))}</span><button type="button" class="btn sm ghost" data-act="comp-rm-if" data-ci="${ci}" data-pidx="${idx}">×</button></div></div>`;
              }
              const cDef = conds.find(x => x.id === c.block);
              return `<div class="er-ci-blk"><div class="er-ci-row"><select data-comp-if="${ci}" data-pidx="${idx}">${conds
                .map(
                  o =>
                    `<option value="${esc(o.id)}"${o.id === c.block ? " selected" : ""}>${esc(o.label || o.id)}</option>`,
                )
                .join(
                  "",
                )}</select><button type="button" class="btn sm ghost" data-act="comp-rm-if" data-ci="${ci}" data-pidx="${idx}">×</button></div>${(
                cDef?.params || []
              )
                .map(p => renderParam(ci, "if", idx, p, c.params?.[p.id]))
                .join("")}</div>`;
            })
            .join("")}
          <div class="er-ci-sec"><b>Effects (DO)</b><button type="button" class="btn sm ghost" data-act="comp-add-do" data-ci="${ci}">+ Do</button></div>
          ${(comp.do || [])
            .map((d, idx) => {
              const eDef = effs.find(x => x.id === d.block);
              return `<div class="er-ci-blk"><div class="er-ci-row"><select data-comp-do="${ci}" data-pidx="${idx}">${effs
                .map(
                  o =>
                    `<option value="${esc(o.id)}"${o.id === d.block ? " selected" : ""}>${esc(o.label || o.id)}</option>`,
                )
                .join(
                  "",
                )}</select><button type="button" class="btn sm ghost" data-act="comp-rm-do" data-ci="${ci}" data-pidx="${idx}">×</button></div>${
                eDef?.summary ? `<p class="muted er-ci-help">${esc(eDef.summary)}</p>` : ""
              }${(eDef?.params || []).map(p => renderParam(ci, "do", idx, p, d.params?.[p.id])).join("")}</div>`;
            })
            .join("")}
        </div>`;
      }
      if (selId.startsWith("prim:")) {
        const pi = Number(selId.slice(5));
        const pr = a.extra?.rules?.[pi];
        if (!pr) {
          return `<p class="muted">Rule not found.</p>`;
        }
        const fields = Object.entries(pr).filter(([, v]) => typeof v !== "object" || v === null);
        return `<div class="er-ci-wrap">
          <div class="er-ci-sec"><b>Rule Parameters</b></div>
          ${fields
            .map(([k, v]) => {
              const typ = typeof v === "number" ? "number" : typeof v === "boolean" ? "checkbox" : "text";
              if (typ === "checkbox") {
                return `<label class="er-ci-chk"><input type="checkbox" data-prim-edit="${pi}" data-pk="${esc(k)}"${v ? " checked" : ""} /><span>${esc(k)}</span></label>`;
              }
              return `<label class="er-ci-fld"><span>${esc(k)}</span><input type="${typ}" data-prim-edit="${pi}" data-pk="${esc(k)}" value="${esc(v ?? "")}" /></label>`;
            })
            .join("")}
        </div>`;
      }
      if (selId.startsWith("mod:")) {
        const mi = Number(selId.slice(4));
        const md = a.extra?.modifiers?.[mi];
        if (!md) {
          return `<p class="muted">Modifier not found.</p>`;
        }
        const flat = [];
        for (const [k, v] of Object.entries(md)) {
          if (k === "filter" && v && typeof v === "object") {
            for (const [fk, fv] of Object.entries(v)) {
              if (typeof fv !== "object" || fv === null) {
                flat.push([`filter.${fk}`, fv]);
              }
            }
          } else if (typeof v !== "object" || v === null) {
            flat.push([k, v]);
          }
        }
        return `<div class="er-ci-wrap">
          <div class="er-ci-sec"><b>Modifier Parameters</b></div>
          ${flat
            .map(([k, v]) => {
              const typ = typeof v === "number" ? "number" : typeof v === "boolean" ? "checkbox" : "text";
              if (typ === "checkbox") {
                return `<label class="er-ci-chk"><input type="checkbox" data-mod-edit="${mi}" data-mk="${esc(k)}"${v ? " checked" : ""} /><span>${esc(k)}</span></label>`;
              }
              return `<label class="er-ci-fld"><span>${esc(k)}</span><input type="${typ}"${typ === "number" ? ' step="0.05"' : ""} data-mod-edit="${mi}" data-mk="${esc(k)}" value="${esc(v ?? "")}" /></label>`;
            })
            .join("")}
        </div>`;
      }
      return "";
    }

    function sideHtml(a) {
      const opened = !!ui.tab && !panelWas;
      const swap = !opened && !!ui.tab && sideKey !== `${ui.tab}:${state.sel}`;
      panelWas = ui.tab;
      sideKey = `${ui.tab}:${state.sel}`;
      if (!ui.tab) {
        return `<aside class="side" aria-label="Details"></aside>`;
      }
      const sel = state.sel ? S.findRule(state.sel) : null;
      const isExtra =
        !sel
        && typeof state.sel === "string"
        && (state.sel.startsWith("comp:") || state.sel.startsWith("prim:") || state.sel.startsWith("mod:"));
      const body =
        ui.tab === "rule"
          ? sel
            ? S.h.inspector(sel)
            : isExtra
              ? extraRuleInspectorHtml(a, state.sel)
              : a.rules.length > 0
                ? `<div class="side-pick"><p class="muted">Pick a rule, here or on the board: its moment, conditions and values open in this panel.</p>${a.rules
                    .map(
                      (r, i) =>
                        `<button type="button" class="side-rule" data-act="sel" data-rule="${r.uid}"><span class="cd-n num">${i + 1}</span><span class="sr-t"><b>${esc(S.block(r).l)}</b><small>${esc(S.whenLabel(r))}</small></span>${S.h.bucketBadge(r)}</button>`,
                    )
                    .join("")}</div>`
                : `<div class="ix-empty"><b>No rules yet.</b><span>Drag an effect from the palette onto a moment, or describe it to the AI.</span></div>`
          : ui.tab === "mons"
            ? S.h.whoPanel(a)
            : `${S.h.checksPanel(a)}<h4>What the rules really do</h4>${S.h.plainPanel(a)}<h4>How other abilities and moves treat it</h4>${S.h.flagsPanel(a)}`;
      const warns = S.checks(a).filter(c => c.level === "warn").length;
      const tab = (id, label, n, cls = "") =>
        `<button type="button" class="side-tab${cls}" role="tab" data-act="tab-to" data-tab="${id}" aria-selected="${ui.tab === id}" aria-controls="ers-sp-b">${label}${n == null ? "" : `<span class="num">${n}</span>`}</button>`;
      return `<aside class="side open${opened ? " enter" : swap ? " swap" : ""}" aria-label="Details"><section class="side-p" id="ers-sp" role="region" aria-label="${esc(sideTitle(ui.tab, a))}"><header class="side-h"><h3>${esc(sideTitle(ui.tab, a))}</h3><button type="button" class="btn ghost icon sm" data-act="tab-close" aria-label="Close the panel (Esc)">${IDX_ICON.close}</button></header><nav class="side-tabs" role="tablist" aria-label="Panel">${tab("rule", "Rules", a.rules.length + (a.extra?.composition?.length || 0) + (a.extra?.rules?.length || 0) + (a.extra?.modifiers?.length || 0))}${tab("mons", "Pokémon", a.holderCount)}${tab("checks", "Checks", warns > 0 ? warns : null, warns > 0 ? " warn" : "")}</nav><div class="side-b" id="ers-sp-b" role="tabpanel" data-scroll="side-${ui.tab}">${body}</div></section></aside>`;
    }
    /** The panel that just closed leaves as a fading copy over the board instead of vanishing (unless motion is off). */
    const sideLeave = (side, p) => {
      if (!side || !p) {
        return;
      }
      [p, ...$$("[id]", p)].forEach(e => e.removeAttribute("id"));
      p.inert = true;
      side.classList.add("leaving");
      side.append(p);
      const end = () => {
        p.remove();
        side.classList.remove("leaving");
      };
      if (p.getAnimations?.().length > 0) {
        p.addEventListener("animationend", e => e.target === p && end());
      } else {
        end();
      }
    };
    /** "Pokémon": who has it, by slot, and the lines that pick it in real runs (when run statistics are loaded). */
    S.h.whoPanel = a => {
      const use = S.usageOf(a);
      const st = D.stats;
      const byS = [1, 2, 3, 4, 0].map(k => [k, a.holders.filter(h => h[1] === k)]).filter(x => x[1].length);
      return `${
        a.holderCount
          ? byS
              .map(
                ([k, l]) =>
                  `<h4><i class="sdot" style="background:${S.SLOTS[k][1]}"></i>${S.SLOTS[k][0]} <span class="dim num">${l.length}</span></h4><div class="pkgrid">${l.map(h => `<button type="button" class="pkrow" data-act="mon" data-n="${esc(h[0])}">${S.h.mon(h[0])}<span>${esc(h[0])}</span></button>`).join("")}</div>`,
              )
              .join("") + (a.extraHolders > 0 ? `<p class="muted">and ${a.extraHolders} more forms</p>` : "")
          : `<p class="muted">Nobody has it yet.</p>`
      }<p><button type="button" class="btn sm" data-act="give">+ Give it to a Pokémon</button></p>${
        st
          ? `<h4>Picked in real runs <span class="dim" title="Last ${st.days} days, up to ${esc(st.date)}">${fmtRuns(st.runs)} runs</span></h4>${
              use.length > 0
                ? `<div class="use">${use
                    .slice(0, 40)
                    .map(
                      u =>
                        `<div class="u-r">${S.h.mon(u[0], "sm")}<span class="u-n">${esc(u[0])}</span><span class="bar"><i style="width:${Math.min(100, u[1])}%"></i></span><span class="num">${Math.round(u[1])}%</span></div>`,
                    )
                    .join("")}</div>`
                : `<p class="muted">No pick data: it is only ever an innate (always active, never chosen), or too few runs chose it.</p>`
            }`
          : ""
      }`;
    };

    /* ================= changes as lines ================= */
    /** Lines describing how `a` differs from `o` (both abilities): [kind, text] with kind add | del. */
    function diffLines(o, a, isNew) {
      const lines = [];
      if (isNew) {
        lines.push(["add", "New ability"]);
      } else if (o.name !== a.name) {
        lines.push(["del", `Name: ${o.name}`], ["add", `Name: ${a.name}`]);
      }
      if (o.desc !== a.desc) {
        if (o.desc) {
          lines.push(["del", `Text: ${o.desc}`]);
        }
        lines.push(["add", `Text: ${a.desc}`]);
      }
      const ou = new Map(o.rules.map(r => [r.uid, r]));
      const cu = new Map(a.rules.map(r => [r.uid, r]));
      o.rules.forEach(r => {
        if (!cu.has(r.uid)) {
          lines.push(["del", S.ruleText(r)]);
        } else if (S.ruleText(r) !== S.ruleText(cu.get(r.uid))) {
          lines.push(["del", S.ruleText(r)], ["add", S.ruleText(cu.get(r.uid))]);
        } else if (cu.get(r.uid).unpacked && !r.unpacked) {
          lines.push(["add", `Unpacked into blocks: ${S.ruleText(r)}`]);
        }
      });
      a.rules.forEach(r => {
        if (!ou.has(r.uid)) {
          lines.push(["add", S.ruleText(r)]);
        }
      });
      S.FLAGS.forEach(f => {
        if (o.flags[f[0]] !== a.flags[f[0]]) {
          lines.push(["add", `${f[1]}: ${a.flags[f[0]] ? "yes" : "no"}`]);
        }
      });
      return lines;
    }
    const linesHtml = lines =>
      lines
        .map((l, i) => {
          const other =
            l[0] === "add" && lines[i - 1] && lines[i - 1][0] === "del"
              ? lines[i - 1][1]
              : l[0] === "del" && lines[i + 1] && lines[i + 1][0] === "add"
                ? lines[i + 1][1]
                : null;
          let t = esc(l[1]);
          if (other) {
            const ow = new Set(other.split(" "));
            t = l[1]
              .split(" ")
              .map(w => (ow.has(w) ? esc(w) : `<b>${esc(w)}</b>`))
              .join(" ");
          }
          return `<div class="ln ${l[0]}"><i>${l[0] === "add" ? "+" : "−"}</i><span>${t}</span></div>`;
        })
        .join("");
    S.diffLines = diffLines;
    S.linesHtml = linesHtml;

    /* ================= AI bar ================= */
    let composerKey = "";
    function drawComposer() {
      const el = $(".composer");
      const a = state.view === "ability" ? S.realAb() : null;
      el.hidden = !a;
      if (!a) {
        $(".c-tray").hidden = true;
        return;
      }
      const d = state.draft;
      const ai = $(".ers-ai");
      const tray = $(".c-tray");
      const sug = $(".c-sug");
      const go = $(".ers-aigo");
      const key = d
        ? `d${d.done}:${d.steps.length}:${d.waiting ? d.steps[0].d : ""}`
        : `idle:${a.id}:${a.rules.length}:${aiError}`;
      if (key === composerKey) {
        return;
      }
      composerKey = key;
      el.classList.toggle("busy", !!d);
      if (!d) {
        tray.hidden = !aiError;
        tray.classList.toggle("err", !!aiError);
        tray.innerHTML = aiError
          ? `<div class="c-err" role="alert"><i aria-hidden="true">!</i><span>${esc(aiError)}</span><button type="button" class="btn sm ghost" data-act="ai-x">Dismiss</button></div>`
          : "";
        ai.disabled = !env.ai;
        go.disabled = !env.ai;
        go.textContent = "Build";
        sug.innerHTML = env.ai
          ? `<span class="c-try">Try</span>${S.suggest(a)
              .map(s => `<button type="button" class="chip" data-act="try" data-q="${esc(s)}">${esc(s)}</button>`)
              .join("")}`
          : `<span class="c-try">The AI is not set up in this editor.</span>`;
        return;
      }
      tray.classList.remove("err");
      const fin = !d.waiting && d.done >= d.steps.length;
      ai.value = d.q;
      ai.disabled = true;
      go.disabled = true;
      go.textContent = fin ? "Built" : "Building…";
      sug.innerHTML = "";
      tray.hidden = false;
      const pills = d.steps
        .map((st, n) => {
          const k = KIND[st.t] || [st.t, "muted"];
          return `<i class="stp k-${k[1]}${n < d.done ? " on" : ""}${n === d.done - 1 && !fin ? " now" : ""}">${esc(k[0])}</i>`;
        })
        .join("");
      if (!fin) {
        const cur = d.steps[Math.max(0, d.done - 1)];
        const k = KIND[cur.t] || [cur.t, "muted"];
        tray.innerHTML = `<div class="tkr"><span class="spin"></span><div class="pls">${pills}</div><button type="button" class="btn sm" data-act="draft-discard">Stop</button></div><div class="tk-now k-${k[1]}">${d.done ? `<span class="pc-k">${esc(k[0])}</span><span class="pc-d">${cur.d}</span>` : `<span class="pc-d">Thinking about “${esc(d.q)}”…</span>`}</div>`;
        return;
      }
      const parts = d.parts || [];
      const pickedN = parts.filter(p => p.checked).length;
      const partsHtml =
        parts.length > 0
          ? `<div class="rv-parts" role="group" aria-label="Select parts to apply">${parts
              .map(
                p =>
                  `<label class="rv-part${p.checked ? " on" : ""}${p.kind === "Remove" ? " rem" : ""}"><input type="checkbox" data-draft-part="${esc(p.id)}"${p.checked ? " checked" : ""}><b>${esc(p.kind)}</b><span>${p.detail}</span></label>`,
              )
              .join("")}</div>`
          : "";
      const applyLabel = parts.length > 0 && pickedN < parts.length ? `Apply ${pickedN}/${parts.length}` : "Apply";
      tray.innerHTML = `<div class="rv"><div class="rv-bg"><span class="no">✕ Discard</span><span class="yes">Apply ✓</span></div><div class="rv-card" tabindex="0" aria-label="AI draft. Pick which parts to apply, then click Apply or press Enter.">
    <div class="tr-h"><b>${d.ok ? "Built: pick the parts to apply" : esc(d.steps.at(-1).t)}</b><div class="pls">${d.ok ? pills : ""}</div></div>
    ${d.ok ? partsHtml : `<p class="muted" style="margin:6px 0 12px">${d.steps.at(-1).d}</p>`}
    <div class="rv-f"><button type="button" class="btn sm" data-act="draft-discard">${d.ok ? "Discard draft" : "Close"} <span class="kbd">Esc</span></button>${d.ok ? `<span class="grip">Uncheck any part you want to skip.</span><button type="button" class="btn sm pri" data-act="draft-apply"${parts.length > 0 && pickedN === 0 ? " disabled" : ""}>${applyLabel} <span class="kbd">Enter</span></button>` : ""}</div></div></div>`;
      tray.querySelectorAll("input[data-draft-part]").forEach(cb => {
        cb.addEventListener("change", () => {
          const p = (d.parts || []).find(x => x.id === cb.dataset.draftPart);
          if (p) {
            p.checked = cb.checked;
            d.view = d.build(d.steps.length, true);
            composerKey = "";
            S.emit();
          }
        });
      });
      const card = $(".rv-card");
      if (!card || !d.ok) {
        return;
      }
      let x0 = null;
      let dx = 0;
      const rv = card.parentElement;
      const paint = () => {
        card.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
        rv.dataset.side = dx > 30 ? "yes" : dx < -30 ? "no" : "";
      };
      card.onpointerdown = e => {
        if (e.target.closest("button, input, label")) {
          return;
        }
        x0 = e.clientX;
        card.classList.add("drag");
        card.setPointerCapture(e.pointerId);
      };
      card.onpointermove = e => {
        if (x0 === null) {
          return;
        }
        dx = e.clientX - x0;
        paint();
      };
      card.onpointerup = () => {
        if (x0 === null) {
          return;
        }
        x0 = null;
        card.classList.remove("drag");
        const w = card.offsetWidth;
        if (Math.abs(dx) > w * 0.28) {
          const yes = dx > 0;
          card.style.transform = `translateX(${yes ? 130 : -130}%) rotate(${yes ? 10 : -10}deg)`;
          card.style.opacity = 0;
          setTimeout(() => (yes ? S.applyDraft() : S.discardDraft()), 220);
        } else {
          dx = 0;
          card.style.transform = "";
          rv.dataset.side = "";
        }
      };
      card.onpointercancel = card.onpointerup;
    }

    /* ================= shell ================= */
    function flipBefore() {
      const m = new Map();
      $$("[data-flip]").forEach(e => m.set(e.dataset.flip, e.getBoundingClientRect()));
      return m;
    }
    function flipAfter(prev) {
      if (!window.matchMedia || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
      }
      $$("[data-flip]").forEach(e => {
        const o = prev.get(e.dataset.flip);
        const n = e.getBoundingClientRect();
        if (!o) {
          e.classList.add("flip-in");
          return;
        }
        const dx = o.left - n.left;
        const dy = o.top - n.top;
        if ((Math.abs(dx) > 1 || Math.abs(dy) > 1) && e.animate) {
          e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], {
            duration: 260,
            easing: "cubic-bezier(.2,.8,.2,1)",
          });
        }
      });
    }
    /** Keeps the studio's sticky header under the editor's own sticky header; --stick is where the studio's ends. */
    function fitTop() {
      const header = document.querySelector("body > header");
      const h = header && getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
      root.style.setProperty("--ers-top", `${h}px`);
      const sh = $(".sh");
      if (sh) {
        root.style.setProperty("--stick", `${h + sh.offsetHeight}px`);
      }
      // The workspace fills the window below everything above it, so the page itself never scrolls.
      const view = $(".ers-view");
      if (view) {
        root.style.setProperty("--ws-y", `${Math.round(view.getBoundingClientRect().top + scrollY)}px`);
      }
    }
    addEventListener("scroll", () => live() && requestAnimationFrame(fitTop), { passive: true });
    let lastKey = "";
    let lastSel = null;
    let lastView = null;
    function render() {
      if (!live()) {
        return;
      }
      const view = $(".ers-view");
      // Typed words not yet staged are staged first (that edit redraws), so the redraw below never drops them.
      const ta = descTimer && $(".ers-desc", view);
      if (ta && descAb === S.realAb() && ta.value.slice(0, 500) !== descAb?.desc) {
        commitDesc(ta);
        return;
      }
      const a = S.ab();
      const home = state.view === "home" || !a;
      const isExtraSel = selId => {
        if (typeof selId !== "string" || !a?.extra) {
          return false;
        }
        if (selId.startsWith("comp:")) {
          const ci = Number(selId.slice(5));
          return Number.isInteger(ci) && ci >= 0 && ci < (a.extra.composition?.length || 0);
        }
        if (selId.startsWith("prim:")) {
          const pi = Number(selId.slice(5));
          return Number.isInteger(pi) && pi >= 0 && pi < (a.extra.rules?.length || 0);
        }
        return false;
      };
      if (state.sel && (home || (!S.findRule(state.sel) && !isExtraSel(state.sel)))) {
        state.sel = null;
      }
      // Selecting a rule opens the Rule tab; when the panel opened only for it, unselecting closes it again.
      if (state.sel && state.sel !== lastSel && ui.tab !== "rule") {
        setTab("rule", !ui.tab);
      } else if (!state.sel && lastSel && ui.auto && ui.tab === "rule") {
        setTab(null, true);
      }
      // The board's entrance plays once per ability, the rule card's selection pulse once per pick (CSS: .sb-in, .sb-pick).
      const picked = !!state.sel && state.sel !== lastSel;
      lastSel = state.sel;
      const key = home ? "home" : `${state.dir}:${state.cur}`;
      const first = key !== lastKey;
      lastKey = key;
      const ae = document.activeElement;
      const keep = ae && root.contains(ae) && ae.id ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd } : null;
      const prev = first ? null : flipBefore();
      const scr = first ? [] : $$("[data-scroll]", view).map(e => [e.dataset.scroll, e.scrollTop, e.scrollLeft]);
      drawHeader(home, a);
      fitTop();
      // The AI input, its tray and the palette keep their state (typing, the draft review, the search): they move into
      // the new layout.
      const comp = $(".composer");
      const tray = $(".c-tray");
      const dock = S.dockEl();
      root.append(comp, tray, dock);
      dock.hidden = home;
      if (home) {
        renderHome(view);
      } else {
        view.className = `ers-view ws${state.draft ? " drafting" : ""}${ui.tab ? " panel-open" : ""}${first ? " sb-in" : ""}${picked ? " sb-pick" : ""}`;
        const leaving = ui.tab ? null : $(".side.open > .side-p", view);
        view.innerHTML = workspaceHtml(a);
        sideLeave($(".side", view), leaving);
        $(".ai-slot", view).replaceWith(comp);
        $(".tray-slot", view).replaceWith(tray);
        $(".dock-slot", view).replaceWith(dock);
        S.dirs.B.render($(".stage", view), a);
        fitText($(".ers-desc", view));
      }
      scr.forEach(([k, t, l]) => {
        const e = $(`[data-scroll="${k}"]`, view);
        if (e) {
          e.scrollTop = t;
          e.scrollLeft = l;
        }
      });
      if (keep) {
        const n = document.getElementById(keep.id);
        if (n) {
          n.focus({ preventScroll: true });
          try {
            n.setSelectionRange(keep.s, keep.e);
          } catch {
            /* not a text field */
          }
        }
      } else if (home && lastView !== "home" && (!ae || ae === document.body || !root.contains(ae))) {
        // Home starts with the search: type to find an ability, Enter opens the first one.
        $(".ers-ask").focus({ preventScroll: true });
      }
      lastView = home ? "home" : "ability";
      if (prev) {
        flipAfter(prev);
      }
      drawComposer();
      if (state.draft && !home) {
        requestAnimationFrame(() => {
          const el = $(".stage .isnew, .stage .new, .stage .flash");
          if (el) {
            el.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }
        });
      }
      if (popEl && popLive && !home) {
        const st = popEl.scrollTop;
        popEl.innerHTML = popLive();
        popEl.scrollTop = st;
        const anchor = popAnchor && sameControl(popAnchor);
        if (anchor) {
          popAnchor = anchor;
          place(popEl, anchor);
        }
      }
      if (drawerKind) {
        drawDrawer();
      }
      S.afterRender?.();
    }
    S.render = render;
    S.mount = () => {
      root.innerHTML = `<header class="sh"><div class="sh-l"></div><label class="ask">${ICON.search}<span class="sr">Search abilities</span><input id="ers-ask" class="ers-ask" type="search" autocomplete="off" spellcheck="false"></label><div class="sh-r"><div class="sh-acts"></div><button type="button" class="btn pri save" data-act="save" disabled><span class="sv-t">Save as new ability</span><span class="cnt num">0</span></button></div></header>
    <main class="ers-view"></main>
    <div class="composer" hidden><form class="c-bar"><span class="c-ai" aria-hidden="true">${ICON.spark}</span><label class="c-lbl" for="ers-ai">AI Composer</label><input id="ers-ai" class="ers-ai" autocomplete="off" spellcheck="false" maxlength="4000" placeholder="Describe a change…"><button type="submit" class="btn ers-aigo">Build</button></form><div class="c-sug"></div></div>
    <div class="c-tray" hidden></div>
    <div class="scrim" data-act="close-drawer"></div><aside class="drawer" aria-label="Review changes"></aside>`;
      const ask = $(".ers-ask");
      const ai = $(".ers-ai");
      ask.addEventListener("input", () => {
        palKb = 0;
        if (state.view === "home") {
          state.q = ask.value;
          state.homeLimit = 120;
          render();
        }
        drawPal();
      });
      ask.addEventListener("focus", () => {
        palKb = 0;
        drawPal();
      });
      ask.addEventListener("blur", () => setTimeout(closePal, 120));
      ask.addEventListener("keydown", e => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (!palEl) {
            // Home: ArrowDown leaves the search for the list (the focused row, else the first one).
            if (state.view === "home" && e.key === "ArrowDown") {
              const row = $(".home tbody tr[tabindex='0']") || $(".home tbody tr[data-act='open']");
              if (row) {
                e.preventDefault();
                row.focus();
              }
            }
            return;
          }
          palKb = Math.max(0, Math.min(palEl._items.length - 1, palKb + (e.key === "ArrowDown" ? 1 : -1)));
          $$(".it", palEl).forEach((b, i) => b.classList.toggle("kb", i === palKb));
          const k = $(".it.kb", palEl);
          if (k) {
            k.scrollIntoView({ block: "nearest" });
          }
          e.preventDefault();
        } else if (e.key === "Enter") {
          if (state.view === "home" && ask.value.trim()) {
            const first = $(".home tr[data-act='open']");
            if (first) {
              ask.value = "";
              state.q = "";
              first.click();
            }
          } else if (palEl) {
            run(palKb);
          }
        } else if (e.key === "Escape") {
          ask.value = "";
          state.q = "";
          closePal();
          ask.blur();
          if (state.view === "home") {
            render();
          }
        }
      });
      $(".c-bar").addEventListener("submit", e => {
        e.preventDefault();
        if (ai.value.trim()) {
          state.hint = null;
          startDraft(ai.value);
          ai.blur();
        }
      });
      ai.addEventListener("keydown", e => {
        if (e.key === "Escape") {
          ai.blur();
        }
      });
      document.addEventListener("keydown", e => {
        if (!live() || !root.offsetParent) {
          return;
        }
        const t = e.target;
        const typing =
          t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
        if (t && t !== document.body && !root.contains(t)) {
          return;
        }
        if (e.key === "Tab") {
          if (dlgEl) {
            trap($(".dlg", dlgEl), e);
          } else if (popEl && (popEl.contains(t) || t === document.body)) {
            trap(popEl, e);
          }
          return;
        }
        if (e.key === "Escape") {
          if (dlgEl) {
            closeDlg();
          } else if (popEl) {
            closePop(true);
          } else if (drawerKind) {
            closeDrawer();
          } else if (state.draft && !typing) {
            S.discardDraft();
          } else if (state.sel && !typing) {
            S.select(state.sel);
          } else if (ui.tab && !typing) {
            setTab(null);
            S.emit();
          }
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !typing) {
          e.preventDefault();
          if (!S.undo()) {
            S.toast("Nothing to undo.");
          }
          return;
        }
        if (typing) {
          return;
        }
        if (
          e.key === "Enter"
          && state.draft
          && !state.draft.waiting
          && state.draft.done >= state.draft.steps.length
          && state.draft.ok
        ) {
          e.preventDefault();
          S.applyDraft();
          return;
        }
        // Home: "/" jumps to the search; arrows, Page and Home/End walk the list (one tab stop, roving focus).
        if (state.view === "home" && e.key === "/" && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          $(".ers-ask").focus();
          return;
        }
        if (state.view === "home" && t?.matches?.(".home tbody tr[data-act='open']")) {
          const rows = $$(".home tbody tr[data-act='open']");
          const i = rows.indexOf(t);
          const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key];
          const to =
            step == null
              ? e.key === "Home"
                ? 0
                : e.key === "End"
                  ? rows.length - 1
                  : null
              : Math.max(0, Math.min(rows.length - 1, i + step));
          if (to != null) {
            e.preventDefault();
            if (e.key === "ArrowUp" && i === 0) {
              $(".ers-ask").focus();
              return;
            }
            rows.forEach(r => {
              r.tabIndex = -1;
            });
            rows[to].tabIndex = 0;
            rows[to].focus();
            rows[to].scrollIntoView({ block: "nearest" });
            return;
          }
        }
        // Rows and table lines that act on click act on Enter (buttons already do).
        if ((e.key === "Enter" || e.key === " ") && t?.matches?.("[data-act][tabindex]:not(button)")) {
          e.preventDefault();
          t.click();
        }
      });
      addEventListener("resize", () => {
        if (popEl && popAnchor?.isConnected) {
          place(popEl, popAnchor);
        }
      });
      root.addEventListener("focusin", ixRing);
      root.addEventListener("focusout", ixRing);
      S.on(render);
      render();
    };
  }

  window.erAbilityStudioShell = { install };
})();
