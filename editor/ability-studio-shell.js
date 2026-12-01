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
    const gdot = g =>
      `<i class="g" style="width:8px;height:8px;border-radius:2px;flex:none;background:${(GROUPS[g] || GROUPS.Other)[1]}"></i>`;
    function pickWhen(anchor, rule, group) {
      const members = group && group.length > 1 ? group.map(S.findRule).filter(Boolean) : [rule];
      listPop(anchor, {
        title: "When does this rule run?",
        placeholder: "Search moments — entry, hit, end of turn…",
        hint: "Dimmed moments can’t run this rule; each says why.",
        items: q => {
          const k = S.norm(q);
          let h = "";
          let g = null;
          for (const w of D.whens) {
            if (k && !S.norm(`${w.label} ${w.group} ${(w.synonyms || []).join(" ")}`).includes(k)) {
              continue;
            }
            const bad = w.id === rule.when ? "" : members.map(r => S.whyWhen(r, w.id)).find(Boolean) || "";
            if (w.group !== g) {
              g = w.group;
              h += `<div class="grp">${esc(g)}</div>`;
            }
            h += `<button type="button" class="opt${w.id === rule.when ? " on" : ""}${bad ? " off" : ""}" data-v="${w.id}" ${bad ? "disabled" : ""}>${gdot(w.group)}<span>${esc(w.label)}${bad ? `<small>${esc(bad)}</small>` : ""}</span>${w.id === rule.when ? `<span class="tick">✓</span>` : ""}</button>`;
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
    /* ================= rule tokens (shared by the sentences and the diagram) ================= */
    const SIGNED = /^[+-]\d+$/;
    const isStatList = v =>
      String(v)
        .split(/,\s*/)
        .every(x => S.STAT[x]);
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
    /** On/off settings of a rule that players can switch. */
    const switches = rule =>
      rule.params.filter(
        p =>
          p.control === "boolean" && p.path !== rule.chanceParam && p.editable && !p.locked && !S.condShaped(rule, p),
      );
    /** What a rule does, as words: "Attack −1", "×0.5", "Burn"; options that are on are counted, not listed. */
    S.h.settings = (rule, skip) => {
      const ps = rule.params.filter(
        p => p.path !== rule.chanceParam && S.isSet(p) && !p.locked && !S.condShaped(rule, p) && !skip?.has(p.path),
      );
      const vals = ps.filter(p => p.value !== "Yes");
      const ons = ps.filter(p => p.value === "Yes");
      const out = [];
      for (let i = 0; i < vals.length; i++) {
        const p = vals[i];
        const q = vals[i + 1];
        if (isStatList(p.value) && q && SIGNED.test(q.value)) {
          out.push(`<span class="pair">${S.h.setTok(rule, p)} ${S.h.setTok(rule, q)}</span>`);
          i++;
        } else if (/^-?\d+(\.\d+)?$/.test(p.value)) {
          out.push(`<span class="kv"><span class="k">${esc(p.label)}</span> ${S.h.setTok(rule, p)}</span>`);
        } else {
          out.push(S.h.setTok(rule, p));
        }
      }
      if (ons.length > 0) {
        out.push(
          `<button type="button" class="tk-more" data-act="opts" data-rule="${rule.uid}" title="${esc(ons.map(p => p.dlabel || p.label).join(" · "))}">+${ons.length} option${ons.length > 1 ? "s" : ""}</button>`,
        );
      }
      return out.join(" ");
    };
    /** Whether a rule rolls a chance worth saying ("30% chance"); 100% and no roll read as nothing. */
    S.rolls = rule => rule.chance != null && rule.chance < 100;
    /** The effect's name as shown: "Sometimes …" / "Chance to …" drop that word when the chance token says it. */
    const doLabel = rule => {
      const l = S.block(rule).l;
      const m = S.rolls(rule) ? /^(?:Sometimes|Chance to)\s+(.)(.*)$/s.exec(l) : null;
      return m ? m[1].toUpperCase() + m[2] : l;
    };
    /**
     * What the rule does as a phrase, from the block's summary template filled with this rule's settings as clickable
     * words: "give a contact attacker Burn", "damage I take is multiplied by ×0.5". The template's opening "When …,"
     * (the moment shows that), its chance ("30% chance", the chance word shows that), its example and its fine print
     * are left out. Null when a setting the phrase needs is not set (the block's title is shown then).
     */
    const effectPhrase = (S.effectPhrase = (rule, cap) => {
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
      // A follow-up after a real stat drop ("FEAR_10_PERCENT_2_TURNS") reads as its own clause, never as the drop's chance.
      const after = rule.params.find(
        p => !used.has(p.path) && /fear\D*?(\d+)[_\s]*percent\D*?(\d+)[_\s]*turn/i.test(String(p.value)),
      );
      if (after) {
        const [, pc, turns] = /(\d+)[_\s]*percent\D*?(\d+)/i.exec(String(after.value));
        used.add(after.path);
        return {
          html: `${html}, then ${S.h.setTok(rule, after, `${pc}% chance: Fear for ${turns} turn${turns === "1" ? "" : "s"}`)}`,
          used,
        };
      }
      return { html, used };
    });
    /** DO: what the rule does, as a phrase with its settings as clickable words (or the block's title and settings).
     * `cap`: the phrase starts the line. */
    S.h.doPart = (rule, cap = true) => {
      if (rule.building) {
        return `<span class="do"><span class="do-l">${esc(S.block(rule).l)}</span> <span class="sk" style="width:80px"></span></span>`;
      }
      const ph = effectPhrase(rule, cap);
      const rest = S.h.settings(rule, ph.used);
      return ph.html
        ? `<span class="do" title="${esc(S.block(rule).l)}"><span class="do-p">${ph.html}</span>${rest ? ` <span class="sets">${rest}</span>` : ""}</span>`
        : `<span class="do"><button type="button" class="do-l" data-act="sel" data-rule="${rule.uid}" title="${esc(S.block(rule).l)}: everything about this rule">${esc(doLabel(rule))}</button> <span class="sets">${rest}</span></span>`;
    };
    /** Faint "+ condition" / "+ chance" for a sentence row that has neither, shown on hover and focus. */
    S.h.quietAdds = rule =>
      rule.building
        ? ""
        : `${rule.conds.length === 0 && !rule.legacy ? `<button type="button" class="tk-add" data-act="conds" data-rule="${rule.uid}" title="No condition: it happens every time. Click to add one.">+ condition</button>` : ""}${rule.chance != null && rule.chance >= 100 ? `<button type="button" class="tk-add" data-act="chance" data-rule="${rule.uid}" title="It happens every time. Click to give it a chance.">+ chance</button>` : ""}`;
    /** IF: "always" when there is no condition, else "if" and the conditions with their clickable words. */
    S.h.ifPart = (rule, ev) => {
      if (rule.building && rule.building < 3) {
        return `<span class="sk" style="width:90px"></span>`;
      }
      if (rule.conds.length === 0 && !rule.legacy) {
        return `<button type="button" class="tk tk-if none" data-act="conds" data-rule="${rule.uid}" title="No condition: it happens every time. Click to add one.">always</button>`;
      }
      // Mid-sentence, "The move…" / "My HP…" read as "the move…" / "my HP…" ("I am…" stays).
      const conds = S.h
        .conds(rule, { noAdd: true, noDel: true, ev })
        .replace(
          /(<span class="cd[^>]*>(?:<button[^>]*>NOT<\/button>)?(?:<button[^>]*>)?)(The|A|An|My) /g,
          (_m, pre, w) => `${pre}${w.toLowerCase()} `,
        );
      return `<span class="ifs"><button type="button" class="tk-kw" data-act="conds" data-rule="${rule.uid}" title="Add or remove conditions">if</button> ${conds}</span>`;
    };
    /** CHANCE: "30% chance" (click to change), or "every time" when the rule rolls nothing. */
    S.h.chanceTok = (rule, short) => {
      if (rule.building && rule.building < 4) {
        return `<span class="sk" style="width:40px"></span>`;
      }
      if (rule.chance == null || (short && rule.chance >= 100)) {
        // In the diagram a rule that always happens shows a plain connector; "every time" appears on hover.
        const tip =
          rule.chance == null ? "No chance roll: it happens every time" : "Every time: click to give it a chance";
        return short
          ? rule.chance == null
            ? `<span class="tk-ch quiet" title="${tip}">every time</span>`
            : `<button type="button" class="tk tk-ch quiet${markCls(rule, "chance")}" data-act="chance" data-rule="${rule.uid}" title="${tip}">every time</button>`
          : `<span class="tk-ch none" title="${tip}">every time</span>`;
      }
      const txt = rule.chance >= 100 ? "every time" : short ? `${rule.chance}%` : `${rule.chance}% chance`;
      return `<button type="button" class="tk tk-ch${markCls(rule, "chance")}" data-act="chance" data-rule="${rule.uid}" title="Chance each time it triggers: click to change">${txt}</button>`;
    };
    /** WHEN of a group of rules that share a moment. */
    S.h.whenTok = rules => {
      const r0 = rules[0];
      const uids = rules.map(r => r.uid);
      const fl =
        (uids.some(u => S.isMark(u, "when")) ? " new" : "")
        + (uids.some(u => state.flash.has(`${u}:when`)) ? " flash" : "");
      return r0.building === 1
        ? `<span class="sk" style="width:130px"></span>`
        : `<button type="button" class="tk tk-when${fl}" data-act="when" data-rule="${r0.uid}" data-group="${uids.join(",")}" title="Change when ${uids.length > 1 ? `these ${uids.length} rules run` : "this rule runs"}">${esc(S.whenLabel(r0))}</button>`;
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

    /* ---- small popovers on a rule ---- */
    const condsPop = rule => {
      const r = S.findRule(rule.uid) || rule;
      return `<h4>Only if…</h4><p class="hint">${r.conds.length > 0 || r.legacy ? "All of these must be true, or the rule does nothing." : "No condition yet: the rule runs every time."}</p><div class="cl">${S.h.conds(r, { noAdd: true })}</div><div class="pop-f"><button type="button" class="btn sm" data-act="cadd" data-rule="${r.uid}">+ Add a condition</button></div>`;
    };
    const optsPop = rule => {
      const r = S.findRule(rule.uid) || rule;
      return `<h4>Options</h4><div class="swl">${switches(r)
        .map(
          p =>
            `<button type="button" class="sw-row" role="switch" aria-checked="${p.value === "Yes"}" data-act="param" data-rule="${r.uid}" data-path="${esc(p.path)}"><span>${esc(p.dlabel || p.label)}</span><i class="sw" aria-hidden="true"></i></button>`,
        )
        .join("")}</div>`;
    };
    const menuPop = rule => {
      const n = S.ab().rules.indexOf(rule) + 1;
      return `<h4>Rule ${n}</h4><div class="menu"><button type="button" class="mi" data-act="sel" data-rule="${rule.uid}">Details</button><button type="button" class="mi" data-act="when" data-rule="${rule.uid}">Change when it runs</button><button type="button" class="mi" data-act="rdup" data-rule="${rule.uid}">Duplicate</button><button type="button" class="mi bad" data-act="rdel" data-rule="${rule.uid}">Remove</button></div>`;
    };

    /* ================= "Add a rule": a guided picker ================= */
    /** Plain groups of moments, from the vocabulary's `station` / `group` (a moment can sit in two). */
    const PICK_GROUPS = [
      ["enter", "When I enter", "Switching in, the start of a battle", w => w.station === "enter"],
      ["attack", "When I attack", "My moves, as they start or land", w => w.group === "Attacking"],
      ["hit", "When I’m hit", "A foe’s move reaches me", w => w.group === "Being hit"],
      ["turn", "Each turn", "The start or the end of every turn", w => w.group === "Turn"],
      ["faint", "When a Pokémon faints", "Knock-outs, mine or a foe’s", w => w.station === "ko"],
      [
        "damage",
        "While calculating damage",
        "Power, damage dealt and taken, type matchups",
        w => w.kind === "calc" && (w.group === "Damage and power" || w.group === "Type"),
      ],
      ["field", "Weather and terrain", "When the field changes", w => w.group === "Field"],
      ["status", "Status", "Burns, sleep, poison and the like", w => /status/i.test(`${w.id} ${w.label}`)],
      ["always", "Always on", "No moment: always active", w => w.group === "Always on"],
    ];
    const groupWhens = g => {
      if (g === "more") {
        return D.whens.filter(w => !PICK_GROUPS.some(x => x[3](w)));
      }
      const def = PICK_GROUPS.find(x => x[0] === g);
      return def ? D.whens.filter(def[3]) : [];
    };
    const whenFit = w => (env.model ? env.model.whenFit(w) : { ok: true, reason: "" });
    const groupOf = id => {
      const w = WHEN[id];
      const hit = w && PICK_GROUPS.find(x => x[3](w));
      return hit ? hit[0] : "more";
    };
    /** The block's own description without its trailing example (shown on its own line). */
    const sumParts = b => {
      const m = /^(.*?)\s*Example:\s*(.*)$/s.exec(b.sum || "");
      return m ? [m[1], m[2]] : [b.sum || "", ""];
    };
    let ruleIndex = null;
    /** Every rule of every ability as searchable words (stats spelled out), for "rules other abilities already have". */
    const ruleWords = () => {
      if (!ruleIndex) {
        ruleIndex = [];
        D.abilities.forEach(x =>
          x.r.forEach((r, i) => {
            const vals = r.p
              .map(p =>
                String(p[2])
                  .split(/,\s*/)
                  .map(v => S.STATN[v] || v)
                  .join(" "),
              )
              .join(" ");
            ruleIndex.push({ id: x.id, i, w: r.w, k: S.norm(`${x.n} ${D.blocks[r.b].l} ${vals} ${r.su || ""}`) });
          }),
        );
      }
      return ruleIndex;
    };
    /** A rule in plain words, without the block's example or the "(as shipped)" note (for picker lists). */
    const plainText = r =>
      (S.h.plain(r) || S.ruleSentence(r))
        .replace(/<[^>]+>/g, "")
        .replace(/\s*Example:.*$/s, "")
        .replace(/\s*\(as shipped\)/g, "")
        .replace(/\s+/g, " ")
        .trim();
    let pk = null;
    let pkEl = null;
    S.openPicker = (o = {}) => {
      const a = S.realAb();
      if (!a) {
        return;
      }
      closePop();
      const w = o.when && WHEN[o.when];
      pk = {
        step: 1,
        group: "enter",
        when: null,
        q: "",
        at: o.at ?? null,
        uid: null,
        base: 0,
        b: null,
        donor: null,
        dq: "",
      };
      if (w) {
        pk.group = groupOf(w.id);
        if (whenFit(w).ok) {
          pk.when = w.id;
          pk.step = 2;
        }
      }
      pkEl = document.createElement("div");
      pkEl.className = "pk-wrap";
      root.appendChild(pkEl);
      drawPicker(true);
    };
    /** Takes the provisional rule out again (every edit made to it in the picker goes with it). */
    const dropProvisional = () => {
      const a = S.realAb();
      if (pk?.uid && a) {
        while (a._undo.length > pk.base && S.undo()) {
          /* undo the provisional rule and its edits */
        }
      }
      if (pk) {
        pk.uid = null;
        pk.b = null;
      }
    };
    const closePicker = keep => {
      if (!pk) {
        return;
      }
      closePop();
      if (!keep) {
        dropProvisional();
      }
      const uid = keep ? pk.uid : null;
      pk = null;
      pkEl?.remove();
      pkEl = null;
      if (uid) {
        const a = S.realAb();
        const n = a.rules.findIndex(r => r.uid === uid) + 1;
        state.sel = uid;
        S.emit();
        S.toast(`Added rule ${n}.`, "Undo", () => S.undo());
      } else {
        S.emit();
      }
      $(".lt .ers-addrule")?.focus({ preventScroll: true });
    };
    S.closePicker = closePicker;
    /** Adds the rule `fn` makes as a provisional one (Cancel takes it out again); `b` is its block, if any. */
    const addProvisional = (fn, b = null, focus = true) => {
      dropProvisional();
      const a = S.realAb();
      pk.base = a._undo.length;
      const before = new Set(a.rules.map(r => r.uid));
      fn();
      const added = S.realAb().rules.find(r => !before.has(r.uid));
      pk.uid = added ? added.uid : null;
      pk.b = b;
      pk.step = 3;
      drawPicker(focus);
    };
    const STEPS = [
      [1, "When"],
      [2, "What"],
      [3, "Fine-tune"],
    ];
    function pickerStep1() {
      const g = pk.group;
      const list = groupWhens(g);
      const groups = [...PICK_GROUPS.map(x => [x[0], x[1], x[2]]), ["more", "More…", "Everything else"]];
      const ok = list.filter(w => whenFit(w).ok);
      // Moments that can't take new rules are listed under their reason (composition-builder's whenFit).
      const refused = new Map();
      for (const w of list) {
        const fit = whenFit(w);
        if (!fit.ok) {
          refused.set(fit.reason, [...(refused.get(fit.reason) || []), w]);
        }
      }
      return `<div class="pk-s1"><div class="pk-groups" role="group" aria-label="Kinds of moments">${groups
        .map(([id, label, sub]) => {
          const n = groupWhens(id).filter(w => whenFit(w).ok).length;
          return `<button type="button" class="pk-g${id === g ? " on" : ""}" data-pk="group" data-g="${id}" aria-pressed="${id === g}" title="${esc(sub)}"><b>${esc(label)}</b><em class="num" title="${n} moment${n === 1 ? "" : "s"} can take new rules">${n || "–"}</em></button>`;
        })
        .join(
          "",
        )}<button type="button" class="pk-g pk-copy" data-pk="copy"><b>Copy a rule from another ability</b><small>Take a rule another ability already has</small></button></div>
      <div class="pk-moments"><h4>${esc((groups.find(x => x[0] === g) || groups[0])[1])}<span class="dim"> · ${ok.length} of ${list.length} can take new rules</span></h4>${ok
        .map(
          w =>
            `<button type="button" class="pk-m" data-pk="when" data-w="${w.id}"><b>${esc(w.label)}</b><small>${esc(sumParts({ sum: w.summary })[0])}</small></button>`,
        )
        .join("")}${ok.length === 0 ? `<p class="muted">None of these moments can take new rules yet.</p>` : ""}${[
        ...refused,
      ]
        .map(
          ([reason, ws]) =>
            `<div class="pk-off"><p class="why">Not available for new rules yet: ${esc(reason)}.</p><ul>${ws.map(w => `<li class="pk-m off" aria-disabled="true" data-w="${w.id}" title="${esc(sumParts({ sum: w.summary })[0])}">${esc(w.label)}</li>`).join("")}</ul></div>`,
        )
        .join("")}</div></div>`;
    }
    function pickerStep2() {
      const w = WHEN[pk.when];
      const q = pk.q.trim();
      const blocks = S.searchBlocks(q, 400, b => b.w === pk.when).sort((x, y) => (q ? 0 : y.b.n - x.b.n));
      const words = S.norm(q)
        .split(/\s+/)
        .filter(x => x.length > 1);
      const ready =
        words.length > 0
          ? ruleWords()
              .filter(x => x.w === pk.when && x.id !== state.cur && words.every(k => x.k.includes(k)))
              .slice(0, 8)
          : [];
      const item = x => {
        const [sum, ex] = sumParts(x.b);
        const users = S.usersOf(x.i).slice(0, 3);
        return `<button type="button" class="pk-item" data-pk="block" data-b="${x.i}"><b>${esc(x.b.l)}</b><span class="pk-d">${esc(sum)}</span>${ex ? `<span class="pk-ex">Example: ${esc(ex)}</span>` : ""}<small>Used by ${x.b.n} abilit${x.b.n === 1 ? "y" : "ies"}${users.length > 0 ? `: ${users.map(u => esc(u[1])).join(", ")}${x.b.n > 3 ? "…" : ""}` : ""}</small></button>`;
      };
      return `<div class="pk-s2"><div class="pk-when"><span class="dim">When:</span> <button type="button" class="tk tk-when" data-pk="back1" title="Pick another moment">${esc(w.label)}</button></div>
      <label class="pk-q"><span class="sr">Search what it should do</span><input type="search" data-pkq data-focus value="${esc(pk.q)}" placeholder="Search what it should do — “speed”, “burn”, “heal”…" autocomplete="off"></label>
      ${
        ready.length > 0
          ? `<h4>Rules other abilities already have</h4><div class="pk-list">${ready
              .map(x => {
                const r = S.get(x.id).rules[x.i];
                return `<button type="button" class="pk-item rd-made" data-pk="copyrule" data-id="${x.id}" data-i="${x.i}"><b>${esc(S.raw(x.id).n)}</b><span class="pk-d">${esc(plainText(r))}</span></button>`;
              })
              .join("")}</div>`
          : ""
      }
      <h4>${blocks.length} effect${blocks.length === 1 ? "" : "s"} at this moment${q ? " matching" : ", most used first"}</h4><div class="pk-list">${blocks.map(item).join("") || `<p class="muted">Nothing matches. Try other words, or describe the rule to the AI.</p>`}</div></div>`;
    }
    function pickerStep3() {
      const rule = S.findRule(pk.uid);
      if (!rule) {
        return `<p class="muted">The new rule is gone. Go back and pick again.</p>`;
      }
      const sets = rule.params.filter(p => p.path !== rule.chanceParam && !S.condShaped(rule, p));
      const users =
        pk.b == null
          ? []
          : S.usersOf(pk.b)
              .filter(u => u[0] !== state.cur)
              .slice(0, 9);
      const userChip = u => {
        const raw = S.raw(u[0]);
        const idx = raw.r.findIndex(r => r.b === pk.b);
        const r = S.get(u[0]).rules[idx];
        const on = rule.from === raw.n;
        return `<button type="button" class="pk-from${on ? " on" : ""}" data-pk="from" data-id="${u[0]}" data-i="${idx}" aria-pressed="${on}"><b>${esc(raw.n)}</b><small>${esc(plainText(r))}</small></button>`;
      };
      return `<div class="pk-s3"><div class="pk-prev"><span class="dim">${esc(S.whenLabel(rule))}</span> · ${S.h.ifPart(rule)} · ${S.h.chanceTok(rule)} → ${S.h.doPart(rule)}</div>
      ${users.length > 1 ? `<h4>Start from the settings of</h4><div class="pk-froms">${users.map(userChip).join("")}</div>` : ""}
      <h4>Settings</h4><div class="setg">${
        sets
          .map(p =>
            p.control === "boolean" && p.editable && !p.locked
              ? `<button type="button" class="sw-row" role="switch" aria-checked="${p.value === "Yes"}" data-act="param" data-rule="${rule.uid}" data-path="${esc(p.path)}"><span>${esc(p.dlabel || p.label)}</span><i class="sw" aria-hidden="true"></i></button>`
              : `<div class="set"><span>${esc(p.dlabel || p.label)}</span>${S.h.setTok(rule, p)}</div>`,
          )
          .join("") || `<p class="muted">This effect has no settings.</p>`
      }</div>
      <h4>Only if… <span class="dim">(optional)</span></h4><div class="cl">${S.h.conds(rule)}</div>
      ${rule.chance == null ? "" : `<h4>Chance</h4><div>${S.h.chanceTok(rule)}</div>`}</div>`;
    }
    function pickerCopy() {
      const q = pk.dq.trim();
      const found = q ? S.searchAbilities(q, 8).filter(x => x.id !== state.cur && x.r > 0) : [];
      const recent = state.open.filter(id => id !== state.cur && S.get(id)?.rules.length > 0).slice(-4);
      const don = pk.donor == null ? null : S.get(pk.donor);
      return `<div class="pk-sc"><label class="pk-q"><span class="sr">Which ability?</span><input type="search" data-pkdq data-focus value="${esc(pk.dq)}" placeholder="Which ability? — “Static”, “Rough Skin”…" autocomplete="off"></label>
      <div class="pk-abs">${(found.length > 0
        ? found.map(x => [x.id, x.n, x.r])
        : recent.map(id => [id, S.get(id).name, S.get(id).rules.length])
      )
        .map(
          ([id, n, r]) =>
            `<button type="button" class="chip${id === pk.donor ? " on" : ""}" data-pk="donor" data-id="${id}">${esc(n)} <span class="dim num">${r}</span></button>`,
        )
        .join("")}${q && found.length === 0 ? `<p class="muted">No ability with that name.</p>` : ""}</div>
      ${
        don
          ? `<div class="pk-donor"><div class="pk-dh"><b>${esc(don.name)}</b><span class="dim">${esc(don.desc)}</span><button type="button" class="btn sm" data-pk="copyall">Copy all ${don.rules.length} rule${don.rules.length === 1 ? "" : "s"}</button></div>${don.rules
              .map(
                (r, i) =>
                  `<div class="pk-dr"><span class="num dim">${i + 1}</span><span class="pk-d">${esc(plainText(r))}</span><button type="button" class="btn sm" data-pk="copyone" data-i="${i}">Copy</button></div>`,
              )
              .join("")}</div>`
          : `<p class="muted">Search for an ability, then copy one of its rules or all of them. Copies get their own names when saved.</p>`
      }</div>`;
    }
    function drawPicker(focus) {
      if (!pk || !pkEl) {
        return;
      }
      const ae = document.activeElement;
      const keep = !focus && ae && pkEl.contains(ae) ? ae : null;
      const keepSel = keep && keep.matches("input") ? [keep.selectionStart, keep.selectionEnd] : null;
      const sc = pkEl.querySelector(".pk-b")?.scrollTop || 0;
      const step = pk.step === "copy" ? 1 : pk.step;
      const title =
        pk.step === "copy"
          ? "Copy a rule from another ability"
          : ["", "When should it happen?", "What should it do?", "Fine-tune it (optional)"][pk.step];
      const body =
        pk.step === "copy"
          ? pickerCopy()
          : pk.step === 1
            ? pickerStep1()
            : pk.step === 2
              ? pickerStep2()
              : pickerStep3();
      pkEl.innerHTML = `<div class="pk-scrim" data-pk="cancel"></div><div class="pk-sheet" role="dialog" aria-modal="true" aria-labelledby="ers-pk-t">
      <div class="pk-h"><div><span class="pk-k">Add a rule to ${esc(S.realAb().name)}</span><h3 id="ers-pk-t">${esc(title)}</h3></div><ol class="pk-steps">${STEPS.map(([n, l]) => `<li class="${n === step && pk.step !== "copy" ? "on" : n < step ? "done" : ""}"><span class="num">${n}</span>${l}</li>`).join("")}</ol><button type="button" class="btn sm ghost" data-pk="cancel" aria-label="Close the picker" title="Close (Esc)">✕</button></div>
      <div class="pk-b" data-pkbody>${body}</div>
      <div class="pk-f">${pk.step === 1 ? "" : `<button type="button" class="btn" data-pk="back">← Back</button>`}<span class="sp"></span><button type="button" class="btn ghost" data-pk="cancel">Cancel</button>${pk.step === 3 ? `<button type="button" class="btn pri" data-pk="done">Add rule</button>` : ""}</div></div>`;
      const b = pkEl.querySelector(".pk-b");
      if (!focus) {
        b.scrollTop = sc;
      }
      const qi = pkEl.querySelector("[data-pkq], [data-pkdq]");
      if (qi) {
        qi.oninput = () => {
          if (qi.hasAttribute("data-pkq")) {
            pk.q = qi.value;
          } else {
            pk.dq = qi.value;
          }
          drawPicker();
        };
        qi.onkeydown = e => {
          if (e.key === "Enter") {
            e.preventDefault();
            pkEl.querySelector(".pk-list [data-pk], .pk-abs [data-pk]")?.click();
          }
        };
      }
      if (keep) {
        const again = keep.matches("[data-pkq]")
          ? pkEl.querySelector("[data-pkq]")
          : keep.matches("[data-pkdq]")
            ? pkEl.querySelector("[data-pkdq]")
            : sameControl(keep) || null;
        if (again && pkEl.contains(again)) {
          again.focus({ preventScroll: true });
          if (keepSel && again.setSelectionRange) {
            again.setSelectionRange(keepSel[0], keepSel[1]);
          }
        }
      } else if (focus) {
        const f =
          pkEl.querySelector("[data-focus]")
          || pkEl.querySelector(".pk-g.on, .pk-m:not(.off), .pk-sheet button:not([disabled])");
        f?.focus({ preventScroll: true });
      }
    }
    function pickerClick(e) {
      const t = e.target.closest?.("[data-pk]");
      if (!t || !pk) {
        return;
      }
      const a = S.realAb();
      switch (t.dataset.pk) {
        case "cancel":
          closePicker(false);
          return;
        case "done":
          closePicker(true);
          return;
        case "back":
          if (pk.step === 3) {
            dropProvisional();
            pk.step = 2;
          } else {
            pk.step = 1;
          }
          drawPicker(true);
          return;
        case "back1":
          pk.step = 1;
          drawPicker(true);
          return;
        case "group":
          pk.group = t.dataset.g;
          drawPicker();
          pkEl.querySelector(`.pk-g[data-g="${pk.group}"]`)?.focus({ preventScroll: true });
          return;
        case "when":
          pk.when = t.dataset.w;
          pk.q = "";
          pk.step = 2;
          drawPicker(true);
          return;
        case "copy":
          pk.step = "copy";
          drawPicker(true);
          return;
        case "block": {
          const b = +t.dataset.b;
          addProvisional(() => S.ops.addRule(b, pk.at), b);
          return;
        }
        case "copyrule": {
          const src = S.get(+t.dataset.id);
          addProvisional(() => S.ops.copyRule(src.id, src.rules[+t.dataset.i].uid, pk.at));
          return;
        }
        case "from": {
          const b = pk.b;
          addProvisional(() => S.ops.addRule(b, pk.at, [+t.dataset.id, +t.dataset.i]), b, false);
          pkEl.querySelector(`[data-pk="from"][data-id="${t.dataset.id}"]`)?.focus({ preventScroll: true });
          return;
        }
        case "donor":
          pk.donor = +t.dataset.id;
          drawPicker();
          return;
        case "copyone": {
          const don = S.get(pk.donor);
          S.ops.copyRule(don.id, don.rules[+t.dataset.i].uid, pk.at);
          const uid = S.realAb().rules.at(pk.at == null ? -1 : pk.at)?.uid;
          pk.uid = null;
          closePicker(false);
          state.sel = uid || null;
          S.emit();
          S.toast(`Copied a rule of ${esc(don.name)}.`, "Undo", () => S.undo());
          return;
        }
        case "copyall": {
          const don = S.get(pk.donor);
          S.ops.copyAll(don.id);
          pk.uid = null;
          closePicker(false);
          S.toast(
            `Copied ${don.rules.length === 1 ? "the rule" : `all ${don.rules.length} rules`} of ${esc(don.name)}.`,
            "Undo",
            () => S.undo(),
          );
          return;
        }
      }
      if (a) {
        drawPicker();
      }
    }
    root.addEventListener("click", pickerClick);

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
      const build = n => {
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
        steps.slice(0, n).forEach(s => s.fn(v));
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
      return { steps, ok: real, build };
    }
    let aiAbort = null;
    function startDraft(q) {
      const a = S.realAb();
      if (!a || !q.trim() || state.draft) {
        return;
      }
      closePop();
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
      const a = S.realAb();
      let plan;
      if (!result || error) {
        plan = {
          steps: [{ t: "Couldn’t build it", d: esc(error || "No answer came back."), fn: () => {}, marks: {} }],
          ok: false,
          build: () => d.view,
        };
      } else {
        const res = S.fromBlueprint(result.blueprint);
        plan = draftSteps(a, res, result.explanation || "");
      }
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
      const fin = d.build(d.steps.length);
      state.draft = null;
      state.hint = null;
      $(".ers-ai").value = "";
      if (d.ok) {
        S.edit(a => {
          a.name = fin.name;
          a.desc = fin.desc;
          a.extra = fin.extra || null;
          a.rules = fin.rules.map(({ building: _assembling, ...r }) => r);
        });
        S.toast("Draft applied. It’s in your changes.", "Undo", () => S.undo());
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
        $(".ers-ai").value = "";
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
    /** Side panel: closed (null) or one of its tabs; remembered between visits. Selecting a rule opens "Rule". */
    const TABS = [
      ["rule", "Rule"],
      ["mons", "Pokémon"],
      ["test", "Test"],
      ["checks", "Checks"],
    ];
    const ui = { tab: TABS.some(x => x[0] === store.get("ers.panel")) ? store.get("ers.panel") : null, auto: false };
    state.dir = store.get("ers.view") === "A" ? "A" : "S";
    const setTab = (tab, auto = false) => {
      ui.tab = tab;
      ui.auto = auto && !!tab;
      if (!auto) {
        store.set("ers.panel", tab || "");
      }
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
        && !/^(draft-|home|open|changes|close-drawer|tab|sit|sel|save|deploy|classic|assign|view|more)/.test(act)
      ) {
        S.toast(BUSY);
        return;
      }
      // A choice in a menu closes the menu first.
      if (t.classList.contains("mi")) {
        closePop();
      }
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
        case "conds":
          pop(t, condsPop(rule), null, () => condsPop(rule));
          break;
        case "opts":
          pop(t, optsPop(rule), null, () => optsPop(rule));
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
        case "tab-close":
          setTab(null);
          state.sel = null;
          S.emit();
          break;
        case "view":
          state.dir = t.dataset.view;
          store.set("ers.view", state.dir);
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
          S.openPicker({ when: t.dataset.when || null });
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
        case "open":
          state.hint = null;
          $(".ers-ai").value = "";
          if (t.dataset.key) {
            env.openSaved(t.dataset.key);
          } else {
            S.openAbility(+t.dataset.id);
          }
          scrollTo(0, 0);
          break;
        case "home":
          state.view = "home";
          state.draft = null;
          state.sel = null;
          S.emit();
          $(".ers-ask")?.focus({ preventScroll: true });
          break;
        case "new":
          S.openAbility(S.newAbility().id);
          $(".ers-ai").focus();
          break;
        case "more":
          pop(
            t,
            `<h4>More</h4><div class="menu"><button type="button" class="mi" data-act="changes">Review all changes</button><button type="button" class="mi fl-lib">Show the library (every block, condition and moment)</button><button type="button" class="mi" data-act="classic" title="The older editor: older-style rules, included abilities and always-on modifiers">Open the blueprint editor</button><button type="button" class="mi" data-act="new">Start a new, empty ability</button></div>`,
          );
          break;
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
        case "revert":
          S.revert(+t.dataset.id);
          drawDrawer();
          S.toast("Reverted.");
          break;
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
        case "sit": {
          const t2 = S.SITS.find(x => x.id === t.dataset.sit);
          state.sc = state.sc.on && state.sc.sit === t2.id ? { ...state.sc, on: false, sit: null } : S.sitScenario(t2);
          S.emit();
          break;
        }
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
        case "deploy":
          env.deploy();
          break;
        case "classic":
          env.classic();
          break;
      }
    });
    root.addEventListener("change", e => {
      const t = e.target;
      if (t.dataset.wi) {
        const k = t.dataset.wi;
        const v = t.value;
        state.sc[k] = k === "contact" ? v === "true" : v === "" ? null : v;
        if (k === "moment" || k === "cat" || k === "contact") {
          state.sc.sit = null;
        }
        S.emit();
      } else if (t.classList.contains("ers-nm")) {
        const v = t.value.trim();
        if (v) {
          S.ops.setName(v.slice(0, 40));
        }
        S.endEditRun();
      } else if (t.classList.contains("ers-desc")) {
        S.ops.setDesc(t.value.slice(0, 500));
        S.endEditRun();
      }
    });
    /** The text box grows with its text (one to four lines) and counts what is left. */
    const fitText = t => {
      t.style.height = "auto";
      t.style.height = `${Math.min(t.scrollHeight + 2, 120)}px`;
      const c = $(".idt .cnt");
      if (c) {
        c.textContent = `${t.value.length}/500`;
      }
    };
    root.addEventListener("input", e => {
      if (e.target.classList?.contains("ers-desc")) {
        fitText(e.target);
      }
    });

    /* ================= shared panels ================= */
    S.h.head = a =>
      `<label class="sr" for="ers-nm">Ability name</label><input id="ers-nm" class="nm ers-nm" maxlength="40" value="${esc(a.name)}" ${state.draft ? "readonly" : ""} spellcheck="false" title="Rename it: the new ability is saved under this name">`;
    S.h.textPanel = a =>
      `<textarea id="ers-desc" rows="1" maxlength="500" class="ers-desc${state.draft?.textNew ? " new" : ""}" placeholder="What players read on the summary screen" ${state.draft ? "readonly" : ""} spellcheck="true">${esc(a.desc)}</textarea>`;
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
    const BUCKET = {
      full: ["full", "Built from blocks", "This rule is a block the studio understands end to end."],
      partly: [
        "part",
        "Partly",
        "A safety rule, a fine-print note or a built-in condition still lives in the game’s code.",
      ],
      packageOnly: ["one", "One piece", "Kept whole on purpose: it works as one piece."],
      engineQuery: ["one", "Engine", "Answered by the game engine when it asks; nothing to rebuild."],
      notStarted: ["none", "Not yet", "Not described as blocks yet."],
    };
    S.h.bucketBadge = rule => {
      const b = rule.unpacked
        ? ["full", "Editable blocks", "Saved as plain WHEN / IF / DO blocks."]
        : BUCKET[rule.bucket];
      return b ? `<span class="bfb ${b[0]}" title="${esc(b[2])}">${b[1]}</span>` : "";
    };
    /** "Turn into editable blocks" (compositionModel.unpackInfo decides, exactly as the blueprint editor's Unpack). */
    function unpackHtml(rule) {
      const why =
        "Its built-in trigger is replaced by plain When / If / Do blocks, so its moment and conditions can change. What it does stays the same.";
      if (rule.unpacked) {
        return `<section class="rd-s"><h4>Editable blocks</h4><p class="muted">Done: this rule is saved as plain When / If / Do blocks, so its moment and conditions can change.</p></section>`;
      }
      if (rule.unpack == null || state.draft) {
        return "";
      }
      const info = S.unpackInfoFor(rule);
      return `<section class="rd-s"><h4>Turn into editable blocks</h4><p class="muted">${why}</p>${
        info.available
          ? `<button type="button" class="btn pri sm" data-act="unpack" data-rule="${rule.uid}">Turn into editable blocks</button>`
          : `<p class="why"${info.detail || rule.unpackDetail ? ` title="${esc(info.detail || rule.unpackDetail)}"` : ""}>Can’t be turned into blocks yet: ${esc(info.reason)}.</p><button type="button" class="btn sm" data-act="unpack" data-rule="${rule.uid}" disabled aria-disabled="true">Turn into editable blocks</button>`
      }</section>`;
    }
    /** Everything about one rule, for the Rule tab: plain words, its parts, all settings, fine print, who else uses it. */
    S.h.ruleDetail = rule => {
      const a = S.ab();
      const n = a.rules.indexOf(rule) + 1;
      const b = S.block(rule);
      const plain = S.h.plain(rule);
      const users = S.usersOf(rule.b).filter(u => u[0] !== state.cur);
      const guards = (b.guards || []).map(g => (D.guards.find(x => x.id === g) || { label: g }).label);
      const settings = rule.params.filter(p => p.path !== rule.chanceParam && !S.condShaped(rule, p));
      const problem = S.ruleProblems(S.realAb())[n];
      return `<div class="rd"><div class="rd-head"><span class="row-n num">${n}</span><b>${esc(b.l)}</b>${S.h.bucketBadge(rule)}</div>
  ${problem ? `<div class="chk warn"><i aria-hidden="true">!</i><span>Can’t be saved yet: ${esc(problem)}</span></div>` : ""}
  ${plain ? `<p class="plain">${plain}</p>` : ""}
  <dl class="rd-parts"><dt>When</dt><dd>${S.h.when(rule)}</dd><dt>Only if</dt><dd class="cl">${S.h.conds(rule)}</dd><dt>Chance</dt><dd>${S.h.chanceTok(rule)}</dd></dl>
  ${settings.length > 0 ? `<section class="rd-s"><h4>Settings</h4><div class="setg">${settings.map(p => (p.control === "boolean" && p.editable && !p.locked ? `<button type="button" class="sw-row" role="switch" aria-checked="${p.value === "Yes"}" data-act="param" data-rule="${rule.uid}" data-path="${esc(p.path)}"><span>${esc(p.dlabel || p.label)}</span><i class="sw" aria-hidden="true"></i></button>` : `<div class="set"><span>${esc(p.dlabel || p.label)}</span>${S.h.setTok(rule, p)}</div>`)).join("")}</div></section>` : ""}
  ${unpackHtml(rule)}
  ${(b.feas || []).length > 0 || guards.length > 0 || rule.legacy ? `<section class="rd-s"><h4>Fine print</h4><ul class="fp">${guards.map(g => `<li class="lock" title="Safety rule: always on">${esc(g)}</li>`).join("")}${(b.feas || []).map(f => `<li>${esc(f)}</li>`).join("")}${rule.legacy ? `<li>Built-in condition: ${esc(rule.legacy)}</li>` : ""}</ul></section>` : ""}
  <section class="rd-s"><h4>Also used by ${users.length} other abilit${users.length === 1 ? "y" : "ies"}</h4><div class="hold">${users
    .slice(0, 10)
    .map(u => `<button type="button" class="chip" data-act="open" data-id="${u[0]}">${esc(u[1])}</button>`)
    .join(
      "",
    )}${users.length > 10 ? `<span class="chip">+${users.length - 10}</span>` : ""}${users.length > 0 ? "" : `<span class="muted">Only this ability uses it.</span>`}</div>${rule.from ? `<p class="muted">Settings copied from ${esc(rule.from)}.</p>` : ""}</section>
  <div class="rd-acts"><button type="button" class="btn sm" data-act="rdup" data-rule="${rule.uid}">Duplicate</button><button type="button" class="btn sm bad" data-act="rdel" data-rule="${rule.uid}">Remove rule</button></div></div>`;
    };

    /* ================= home: ability index ================= */
    const meta = new Map();
    function rawMeta(a) {
      if (!meta.has(a.id)) {
        const g = new Set(a.r.map(r => (r.w && WHEN[r.w] ? WHEN[r.w].group : "Other")));
        // Share of rules fully rebuilt from blocks (the coverage bucket "full"), not merely documented by a block.
        const ok = a.r.filter(r => r.bk === "full").length;
        meta.set(a.id, { groups: S.GROUP_ORDER.filter(x => g.has(x)), ready: a.r.length > 0 ? ok / a.r.length : 0 });
      }
      return meta.get(a.id);
    }
    /** "Built from blocks" as a small badge; the cell carries the share of fully built rules (0 to 100). */
    const readyCell = ready => {
      const pct = Math.round(ready * 100);
      const badge =
        pct === 100
          ? `<span class="bfb full">Built from blocks</span>`
          : pct > 0
            ? `<span class="bfb part" title="${pct}% of its rules are built from blocks">Partly <span class="num">${pct}%</span></span>`
            : `<span class="bfb none">Not yet</span>`;
      return `<td class="r hide-s" data-ready="${pct}">${badge}</td>`;
    };
    const GROUP_WORD = { "Cancel checks": "Prevents things", Other: "Engine" };
    function renderHome(el) {
      const changed = new Set(S.changedIds());
      const k = S.norm(state.q).trim();
      if (state.homeState === "saved") {
        const saved = env
          .savedBlueprints()
          .filter(([, e]) => !k || S.norm(e.name).includes(k) || S.norm(e.description).includes(k));
        el.className = "ers-view home";
        el.innerHTML = `${homeFilters(saved.length, saved.length)}<table class="tbl idx"><thead><tr><th>New ability</th><th class="hide-s">What players read</th><th class="r">Id</th></tr></thead><tbody>${saved
          .map(
            ([key, e]) =>
              `<tr data-act="open" data-key="${esc(key)}" tabindex="0"><td><div class="nm">${esc(e.name)}</div></td><td class="hide-s"><div class="ds">${esc(e.description)}</div></td><td class="r"><span class="num">#${e.id}</span></td></tr>`,
          )
          .join(
            "",
          )}</tbody></table>${saved.length > 0 ? "" : `<div class="empty">No saved new abilities yet. Change any ability and save it: it becomes one.</div>`}`;
        return;
      }
      const list = D.abilities.filter(
        a =>
          (!state.homeGroup || rawMeta(a).groups.includes(state.homeGroup))
          && (state.homeState === "all" || (state.homeState === "changed" ? changed.has(a.id) : rawMeta(a).ready < 1))
          && (!k || S.norm(a.n).includes(k) || S.norm(a.d).includes(k)),
      );
      const key = state.homeSort;
      const dir = state.homeDir;
      const val = a =>
        key === "n" ? a.n.toLowerCase() : key === "r" ? a.r.length : key === "ready" ? rawMeta(a).ready : a.hn;
      // A search puts names that start with it first.
      const lead = a => (k && S.norm(a.n).startsWith(k) ? 0 : 1);
      list.sort(
        (x, y) => lead(x) - lead(y) || (val(x) < val(y) ? -1 : val(x) > val(y) ? 1 : 0) * dir || x.n.localeCompare(y.n),
      );
      const th = (k2, label, cls = "", title = "") =>
        `<th class="${cls}"${key === k2 ? ` aria-sort="${dir > 0 ? "ascending" : "descending"}"` : ""}><button type="button" data-act="sort" data-k="${k2}"${title ? ` title="${title}"` : ""}>${label}${key === k2 ? (dir > 0 ? " ▲" : " ▼") : ""}</button></th>`;
      el.className = "ers-view home";
      el.innerHTML = `${homeFilters(list.length, D.abilities.length)}
  <table class="tbl idx"><thead><tr>${th("n", "Ability")}<th class="hide-s">What players read</th>${th("r", "Rules", "r")}${th("hn", "Pokémon", "r")}${th("ready", "Built from blocks", "r hide-s", "Sort by the share of rules built from blocks")}</tr></thead><tbody>
  ${list
    .slice(0, state.homeLimit)
    .map(a => {
      const m = rawMeta(a);
      return `<tr data-act="open" data-id="${a.id}" tabindex="0"><td><div class="nm">${esc(a.n)}${changed.has(a.id) ? `<i class="chg" title="Changed, not saved yet"></i>` : ""}</div><div class="gb">${m.groups.map(g => `<i style="background:${GROUPS[g][1]}" title="${esc(GROUP_WORD[g] || g)}"></i>`).join("")}<small class="num">#${a.id}</small></div></td><td class="hide-s"><div class="ds">${esc(a.d)}</div></td>
    <td class="r num">${a.r.length}</td><td class="r num">${a.hn}</td>${readyCell(m.ready)}</tr>`;
    })
    .join(
      "",
    )}</tbody></table>${list.length > state.homeLimit ? `<button type="button" class="btn idx-more" data-act="more-rows">Show more (${(list.length - state.homeLimit).toLocaleString("en-US")} left)</button>` : ""}${list.length > 0 ? "" : `<div class="empty">No ability matches. Clear the search or the filters.</div>`}`;
    }
    const homeFilters = (n, of) =>
      `<div class="filters"><div class="fl-row"><span class="fl">Show</span>${[
        ["all", "All abilities"],
        ["changed", "Changed by me"],
        ["todo", "Not fully built from blocks"],
        ["saved", "Saved new abilities"],
      ]
        .map(
          s =>
            `<button type="button" class="chip${state.homeState === s[0] ? " on" : ""}" data-act="fstate" data-s="${s[0]}" aria-pressed="${state.homeState === s[0]}">${s[1]}</button>`,
        )
        .join("")}<span class="cntr num">${n.toLocaleString("en-US")} of ${of.toLocaleString("en-US")}</span></div>
    <div class="fl-row"><span class="fl">Acts</span>${S.GROUP_ORDER.slice(0, 12)
      .map(
        g =>
          `<button type="button" class="chip gchip${state.homeGroup === g ? " on" : ""}" style="--g:${GROUPS[g][1]}" data-act="fgroup" data-g="${esc(g)}" aria-pressed="${state.homeGroup === g}"><i></i>${esc(GROUP_WORD[g] || g)}</button>`,
      )
      .join("")}</div></div>`;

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
      items.push(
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
      if (drawerKind === "changes") {
        const ids = S.changedIds();
        const blocked = ids.filter(id => S.saveProblems(S.get(id)).length);
        el.innerHTML = `<div class="dhead"><div><h3>${ids.length > 0 ? `Review changes: ${ids.length} abilit${ids.length > 1 ? "ies" : "y"}` : "No changes yet"}</h3><p>Every change is saved as a new ability (id 20000 and up); the game’s own abilities stay as they are. Check every line before it goes to the beta server.</p></div><button type="button" class="btn ghost icon x" data-act="close-drawer" aria-label="Close" title="Close (Esc)">✕</button></div><div class="dbody">
    ${ids
      .map(id => {
        const a = S.get(id);
        const bp = env.blueprintOf(a);
        const problems = S.saveProblems(a);
        return `<section class="diff"><header><b>${esc(a.name)}</b><button type="button" class="lk" data-act="open" data-id="${id}">Open</button><button type="button" class="lk" data-act="revert" data-id="${id}">${a.isNew ? "Discard" : "Revert"}</button></header>${bp ? `<p class="saves">Saves as <b>${esc(bp.name)}</b> <span class="num">#${bp.id}</span>${S.raw(a.id) ? `, a new ability built from ${esc(S.raw(a.id).n)}` : ""}.</p>` : ""}${problems.map(t => `<div class="chk warn"><i>!</i><span>${esc(t)}</span></div>`).join("")}${linesHtml(diffLines(a._origObj, a, a.isNew))}</section>`;
      })
      .join("")}
    ${ids.length > 0 ? `${blocked.length > 0 ? `<div class="chk warn"><i>!</i><span>${blocked.length} abilit${blocked.length > 1 ? "ies" : "y"} can’t be saved yet; fix the lines marked above.</span></div>` : ""}<div class="dacts"><button type="button" class="btn" data-act="save">Save</button><button type="button" class="btn pri" data-act="deploy">Commit &amp; deploy to beta</button></div><p class="muted">The same Save and Commit &amp; Deploy as the editor’s top bar (your name and the editor password go there). To put a new ability on a Pokémon, use Assignments.</p>` : `<p class="muted">Change any value, add a rule, or ask the AI. Changes collect here.</p>`}</div>`;
      } else {
        const a = S.realAb();
        const bp = a && env.blueprintOf(a);
        el.innerHTML = `<div class="dhead"><div><h3>Give ${esc(a ? a.name : "it")} to a Pokémon</h3><p>Who has which ability is set in Assignments, on each Pokémon’s ability slots.</p></div><button type="button" class="btn ghost icon x" data-act="close-drawer" aria-label="Close" title="Close (Esc)">✕</button></div><div class="dbody">
      ${bp ? `<p>Your changes save as <b>${esc(bp.name)}</b> <span class="num">#${bp.id}</span>. In Assignments, pick the Pokémon and put this ability on a slot; save both together.</p><button type="button" class="btn pri" data-act="assign">Open Assignments</button>` : `<p class="muted">Change something first: an edited ability is saved as a new one, and that new ability is what you give to a Pokémon. The game’s own abilities are already in Assignments.</p><button type="button" class="btn" data-act="assign">Open Assignments</button>`}</div>`;
      }
    }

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
    function drawHeader(home, a) {
      const ids = S.changedIds();
      const blocked = ids.filter(id => S.saveProblems(S.get(id)).length > 0);
      root.classList.toggle("is-home", home);
      const ask = $(".ers-ask");
      ask.placeholder = home
        ? `Search ${D.abilities.length.toLocaleString("en-US")} abilities by name or by what players read…`
        : "Find an ability…";
      if (home) {
        $(".sh-l").innerHTML = `<span class="brand">Ability Studio</span>`;
      } else {
        const real = S.realAb();
        const bp = env.blueprintOf(real);
        const changed = S.isChanged(real);
        $(".sh-l").innerHTML =
          `<button type="button" class="btn ghost icon" data-act="home" aria-label="Back to all abilities" title="All abilities">${ICON.back}</button><div class="idn">${S.h.head(a)}<div class="meta"><span class="num">#${a.id}</span><span>${a.rules.length} rule${a.rules.length === 1 ? "" : "s"}</span><button type="button" class="lk" data-act="tab" data-tab="mons" title="Who has it">${a.holderCount} Pokémon</button>${
            changed
              ? `<span class="becomes" title="Edits never change the game’s own abilities: they are saved as a new one">Saves as a new ability${bp ? `: <b>${esc(bp.name)}</b> <span class="num">#${bp.id}</span>` : ""}</span>`
              : `<span class="dim">No changes</span>`
          }</div></div><div class="sh-turn" title="Where in a battle turn this ability acts">${S.h.turnStrip(a)}</div>`;
      }
      const n = ids.length;
      const saveTitle =
        n === 0
          ? "Change something first: every change is saved as a new ability"
          : blocked.length > 0
            ? "Something can’t be saved yet: click to see why"
            : `Save ${n === 1 ? "the changed ability" : `all ${n} changed abilities`} as new abilities. This is the editor’s Save (the same as “Save … changes” at the top, which also counts these), so your name and the editor password go there.`;
      $(".sh-r").innerHTML = `${
        home
          ? `<button type="button" class="btn ghost" data-act="new">+ New ability</button>`
          : `<button type="button" class="btn ghost" data-act="undo" title="Undo (Ctrl+Z)">${ICON.undo}<span>Undo</span></button>`
      }<button type="button" class="btn ghost" data-act="assign" title="Give abilities to Pokémon (the editor’s Assignments)">Assignments</button><button type="button" class="btn ghost icon" data-act="more" aria-label="More" title="More: review changes, library, blueprint editor">⋯</button>${
        n > 0
          ? `<button type="button" class="btn ghost" data-act="changes" title="Every change, line by line">Review</button>`
          : ""
      }<button type="button" class="btn pri save${blocked.length > 0 ? " warn" : ""}" data-act="save"${n === 0 ? " disabled" : ""} title="${saveTitle}">${blocked.length > 0 ? "Can’t save yet" : n > 1 ? "Save as new abilities" : "Save as new ability"}<span class="cnt num" aria-label="${n} changed">${n}</span></button>`;
    }

    /* ================= turn strip ================= */
    const TS = {
      enter: "Enter",
      start: "Start",
      use: "Move",
      calc: "Calc",
      land: "Hit",
      ko: "KO",
      end: "End",
      leave: "Exit",
      any: "Any",
    };
    /** Where in a battle turn the ability acts: one node per moment (the vocabulary's `station`), lit where it has rules. */
    S.h.turnStrip = a => {
      const by = {};
      a.rules.forEach(r => {
        const st = S.place(r).station;
        by[st] = by[st] || [];
        by[st].push(r.uid);
      });
      const path = state.sc.on ? S.MOMENTS[state.sc.moment][1] : [];
      return `<div class="tstrip" role="img" aria-label="Moments of the turn where this ability acts">${S.STATIONS.map(
        st => {
          const u = by[st.id] || [];
          return `<span class="ts${u.length > 0 ? " on" : ""}${path.includes(st.id) ? " path" : ""}${st.id === "any" ? " any" : ""}" data-uids="${u.join(" ")}" title="${esc(st.label)}${u.length > 0 ? `: ${u.length} rule${u.length > 1 ? "s" : ""}` : ": nothing here"}"><i></i><b>${TS[st.id]}</b></span>`;
        },
      ).join("")}</div>`;
    };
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

    /* ================= workspace: text, toolbar, the rules, the side panel ================= */
    function workspaceHtml(a) {
      const problems = state.draft ? [] : S.saveProblems(S.realAb());
      return `<div class="col">
  <section class="idt"><div class="idt-h"><label for="ers-desc">What players read</label><span class="cnt num">${a.desc.length}/500</span>${a.rules.length > 0 && !state.draft ? `<button type="button" class="lk" data-act="write-text" title="Replace the text with a draft written from the rules">Write it from the rules</button>` : ""}</div>${S.h.textPanel(a)}</section>
  <div class="lt"><div class="ai-slot"></div><button type="button" class="btn ers-addrule" data-act="radd" title="Pick when it happens, then what it does">+ Add a rule</button><div class="seg" role="group" aria-label="Show the rules as">${[
    ["S", "Sentences"],
    ["A", "Diagram"],
  ]
    .map(
      ([k, l]) =>
        `<button type="button" data-act="view" data-view="${k}" aria-pressed="${state.dir === k}" class="${state.dir === k ? "on" : ""}">${l}</button>`,
    )
    .join(
      "",
    )}</div><button type="button" class="btn ghost fl-lib" title="Every block, condition and moment, to drag onto the rules (advanced)">Library</button></div>
  <div class="tray-slot"></div>
  ${
    problems.length > 0
      ? `<div class="attn" role="alert"><div><b>Can’t be saved yet</b>${problems
          .map(t => {
            const m = /^Rule (\d+): /.exec(t);
            return `<p>${m ? `Rule ${m[1]}: see the note under it.` : esc(t)}</p>`;
          })
          .join("")}</div><button type="button" class="btn sm" data-act="undo">Undo the last change</button></div>`
      : ""
  }
  <div class="stage dir-${state.dir}"></div></div>${sideHtml(a)}`;
    }
    const sideTitle = (tab, a) =>
      tab === "rule"
        ? state.sel
          ? `Rule ${a.rules.findIndex(r => r.uid === state.sel) + 1}`
          : "Rule"
        : tab === "mons"
          ? `Pokémon with ${a.name}`
          : tab === "test"
            ? "Test it"
            : "Checks";
    function sideHtml(a) {
      const warn = S.checks(a).filter(c => c.level === "warn").length;
      const sel = state.sel ? S.findRule(state.sel) : null;
      const badge = {
        rule: sel ? a.rules.indexOf(sel) + 1 : "",
        mons: a.holderCount || "",
        test: state.sc.on ? "on" : "",
        checks: warn || "",
      };
      const tabs = `<div class="side-tabs" role="tablist" aria-label="Details" aria-orientation="vertical">${TABS.map(
        ([k, l]) =>
          `<button type="button" role="tab" id="ers-tab-${k}" class="st${ui.tab === k ? " on" : ""}${k === "checks" && warn ? " warn" : ""}" data-act="tab" data-tab="${k}" aria-selected="${ui.tab === k}"${ui.tab === k ? ' aria-controls="ers-sp"' : ""} title="${l}${ui.tab === k ? " (click to close)" : ""}">${ICON[k]}<span>${l}</span>${badge[k] === "" ? "" : `<em class="num">${badge[k]}</em>`}</button>`,
      ).join("")}</div>`;
      if (!ui.tab) {
        return `<aside class="side" aria-label="Details">${tabs}</aside>`;
      }
      const body =
        ui.tab === "rule"
          ? sel
            ? S.h.ruleDetail(sel)
            : `<p class="muted">Click a rule to see everything about it: its settings in plain words, the fine print, and whether it can be turned into editable blocks.</p><ol class="pickl">${a.rules.map((r, i) => `<li><button type="button" class="lk" data-act="sel" data-rule="${r.uid}"><span class="num">${i + 1}</span> ${esc(S.block(r).l)}</button></li>`).join("")}</ol>`
          : ui.tab === "mons"
            ? S.h.whoPanel(a)
            : ui.tab === "test"
              ? S.h.testPanel(a)
              : `${S.h.checksPanel(a)}<h4>What the rules really do</h4>${S.h.plainPanel(a)}<h4>How other abilities and moves treat it</h4>${S.h.flagsPanel(a)}`;
      return `<aside class="side open" aria-label="Details">${tabs}<section class="side-p" id="ers-sp" role="tabpanel" aria-labelledby="ers-tab-${ui.tab}"><header class="side-h"><h3>${esc(sideTitle(ui.tab, a))}</h3><button type="button" class="btn ghost icon sm" data-act="tab-close" aria-label="Close the panel" title="Close (Esc)">✕</button></header><div class="side-b" data-scroll="side">${body}</div></section></aside>`;
    }
    /** "Test it": pick a situation, see which rules fire (the rows light up too). */
    S.h.testPanel = a => {
      const sits = S.SITS.filter(
        t =>
          !t.rare
          || a.rules.some(r => {
            const st = S.place(r).station;
            return st === t.rare && (t.id !== "faint" || r.when === "event.faint");
          }),
      );
      const sc = state.sc;
      const act = sc.on ? sc.sit : null;
      const SIT_WORD = {
        "hit-c": "A foe hits me with contact",
        "hit-r": "A foe hits me from range",
        "atk-c": "I hit with contact",
        "atk-r": "I hit from range",
        entry: "I enter the battle",
        end: "The turn ends",
        ko: "I knock out a foe",
        faint: "I faint",
        leave: "I switch out",
      };
      const mv = sc.on && (sc.moment === "hit" || sc.moment === "attack");
      const sel = (k, label, opts) =>
        `<label class="wi"><span>${label}</span><select data-wi="${k}">${opts.map(o => `<option value="${o[0]}"${String(sc[k] == null ? "" : sc[k]) === String(o[0]) ? " selected" : ""}>${esc(o[1])}</option>`).join("")}</select></label>`;
      const weathers = (D.opts[1] || []).slice(0, 7);
      const why = (r, ev) =>
        ev.fire === "idle"
          ? "Not part of this situation"
          : ev.fire === "yes"
            ? "Fires"
            : ev.fire === "roll"
              ? `Fires ${r.chance}% of the time`
              : ev.fire === "no"
                ? `Skipped: ${r.conds
                    .filter((_n, k) => ev.conds[k] === false)
                    .map(n => S.h.nodeText(r, n))
                    .join("; ")}`
                : `Depends on: ${
                    r.conds
                      .filter((_n, k) => ev.conds[k] == null)
                      .map(n => S.h.nodeText(r, n))
                      .join("; ") || "a built-in condition"
                  }`;
      return `<p class="muted">Pick a situation: the rules that would fire light up in the list.</p><div class="sits">${sits
        .map(
          t =>
            `<button type="button" class="chip${act === t.id ? " on" : ""}" data-act="sit" data-sit="${t.id}" aria-pressed="${act === t.id}">${SIT_WORD[t.id] || `${t.label} ${t.sub}`}</button>`,
        )
        .join("")}</div>${
        sc.on
          ? `<div class="wis">${
              mv
                ? sel(
                    "type",
                    "Move type",
                    [["", "any type"]].concat(
                      Object.keys(TYPES)
                        .filter(t => t !== "STELLAR")
                        .map(t => [t, nice(t)]),
                    ),
                  )
                : ""
            }${sel("hp", "My HP", [
              ["", "any"],
              ["full", "full"],
              ["half", "half"],
              ["low", "low"],
            ])}${sel("weather", "Weather", [["", "any"]].concat(weathers.map(w => [w.replace(/ /g, "_"), w === "NONE" ? "none" : nice(w)])))}</div>
        <div class="tturn">${S.h.turnStrip(a)}</div>
        <ol class="tres">${a.rules
          .map((r, i) => {
            const ev = S.evalRule(r, sc);
            return `<li class="f-${ev.fire}" data-rule="${r.uid}">${S.h.fire(ev)}<span><b><span class="num">${i + 1}</span> ${esc(S.block(r).l)}</b><small>${esc(why(r, ev))}</small></span></li>`;
          })
          .join("")}</ol>`
          : ""
      }`;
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
        : `idle:${a.id}:${a.rules.length}`;
      if (key === composerKey) {
        return;
      }
      composerKey = key;
      el.classList.toggle("busy", !!d);
      if (!d) {
        tray.hidden = true;
        tray.innerHTML = "";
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
      const lines = d.ok ? diffLines(a, d.build(d.steps.length), false) : [];
      tray.innerHTML = `<div class="rv"><div class="rv-bg"><span class="no">✕ Discard</span><span class="yes">Apply ✓</span></div><div class="rv-card" tabindex="0" aria-label="AI draft. Swipe right or press Enter to apply, swipe left or press Escape to discard.">
    <div class="tr-h"><b>${d.ok ? "Built: check the changes, then apply" : esc(d.steps.at(-1).t)}</b><div class="pls">${d.ok ? pills : ""}</div></div>
    ${d.ok ? `<div class="diff rv-diff">${linesHtml(lines)}</div>` : `<p class="muted" style="margin:6px 0 12px">${d.steps.at(-1).d}</p>`}
    <div class="rv-f"><button type="button" class="btn sm" data-act="draft-discard">${d.ok ? "Discard" : "Close"} <span class="kbd">Esc</span></button>${d.ok ? `<span class="grip">Changes are outlined in amber in the rules. You can also swipe the card.</span><button type="button" class="btn sm pri" data-act="draft-apply">Apply <span class="kbd">Enter</span></button>` : ""}</div></div></div>`;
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
        if (e.target.closest("button")) {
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
      const a = S.ab();
      const home = state.view === "home" || !a;
      if (state.sel && (home || !S.findRule(state.sel))) {
        state.sel = null;
      }
      // Selecting a rule opens the Rule tab; when the panel opened only for it, unselecting closes it again.
      if (state.sel && state.sel !== lastSel && ui.tab !== "rule") {
        setTab("rule", !ui.tab);
      } else if (!state.sel && lastSel && ui.auto && ui.tab === "rule") {
        setTab(null, true);
      }
      lastSel = state.sel;
      const key = home ? "home" : `${state.dir}:${state.cur}`;
      const first = key !== lastKey;
      lastKey = key;
      const ae = document.activeElement;
      const keep =
        ae && root.contains(ae) && ae.id && !pkEl?.contains(ae)
          ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd }
          : null;
      const prev = first ? null : flipBefore();
      const scr = first ? [] : $$("[data-scroll]", view).map(e => [e.dataset.scroll, e.scrollTop, e.scrollLeft]);
      drawHeader(home, a);
      fitTop();
      // The AI input and its tray keep their state (typing, the draft review): they move into the new layout.
      const comp = $(".composer");
      const tray = $(".c-tray");
      root.append(comp, tray);
      if (home) {
        renderHome(view);
      } else {
        view.className = `ers-view ws${state.draft ? " drafting" : ""}${ui.tab ? " panel-open" : ""}`;
        view.innerHTML = workspaceHtml(a);
        $(".ai-slot", view).replaceWith(comp);
        $(".tray-slot", view).replaceWith(tray);
        const dir = innerWidth < 760 ? S.dirs.S : S.dirs[state.dir] || S.dirs.S;
        dir.render($(".stage", view), a);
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
      } else if (home && lastView !== "home" && !pkEl && (!ae || ae === document.body || !root.contains(ae))) {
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
      if (pk && pk.step === 3 && pk.uid) {
        drawPicker();
      }
    }
    S.render = render;
    S.mount = () => {
      root.innerHTML = `<header class="sh"><div class="sh-l"></div><label class="ask">${ICON.search}<span class="sr">Search abilities</span><input id="ers-ask" class="ers-ask" type="search" autocomplete="off" spellcheck="false"></label><div class="sh-r"></div></header>
    <main class="ers-view"></main>
    <div class="composer" hidden><form class="c-bar"><span class="c-ai" aria-hidden="true">${ICON.spark}</span><label class="sr" for="ers-ai">Describe a change for the AI</label><input id="ers-ai" class="ers-ai" autocomplete="off" spellcheck="false" maxlength="4000" placeholder="Describe a change… e.g. “make the burn chance 50%”"><button type="submit" class="btn ers-aigo">Build</button></form><div class="c-sug"></div></div>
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
          if (popEl && (popEl.contains(t) || t === document.body)) {
            trap(popEl, e);
          } else if (pkEl) {
            trap(pkEl.querySelector(".pk-sheet"), e);
          }
          return;
        }
        if (e.key === "Escape") {
          if (popEl) {
            closePop(true);
          } else if (pk) {
            closePicker(false);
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
      S.on(render);
      render();
    };
  }

  window.erAbilityStudioShell = { install };
})();
