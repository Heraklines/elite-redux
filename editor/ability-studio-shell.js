/*
 * Ability Studio (Flow view): the shell around the Flow diagram. Popover editors, delegated actions, the AI bar
 * (the editor's real AI endpoint, shown step by step), the identity band, the docked rule inspector (with Unpack),
 * the panels under the diagram, the home index of all abilities and the "Changes" drawer.
 *
 * Everything renders inside one root element (class `ers`), which also holds the floating parts (popovers, toasts,
 * the library rail), so the studio's CSS never leaks into the other editor tabs and the editor's event routing
 * (which stops clicks at the tab's content) still reaches it. A view registers with S.dirs[key] = { render(el, a) }.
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
    let factKind = null;
    const closePop = (S.closePop = () => {
      if (popEl) {
        popEl.remove();
        popEl = null;
        factKind = null;
        S.endEditRun();
      }
    });
    function pop(anchor, html, onMount) {
      closePop();
      const el = document.createElement("div");
      el.className = "pop";
      el.setAttribute("role", "dialog");
      el.innerHTML = html;
      root.appendChild(el);
      const r = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const hh = el.offsetHeight;
      const below = innerHeight - r.bottom - 14;
      const above = r.top - 14;
      const up = hh > below && above > below;
      const room = Math.max(160, up ? above : below);
      el.style.maxHeight = `${room}px`;
      const left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
      const top = up ? Math.max(8, r.top - Math.min(hh, room) - 6) : r.bottom + 6;
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      popEl = el;
      if (onMount) {
        onMount(el);
      }
      const f = el.querySelector("[data-focus]") || el.querySelector("input");
      if (f) {
        f.focus({ preventScroll: true });
        if (f.select && f.type !== "range") {
          f.select();
        }
      }
      return el;
    }
    S.pop = pop;
    document.addEventListener(
      "pointerdown",
      e => {
        if (popEl && !popEl.contains(e.target)) {
          closePop();
        }
      },
      true,
    );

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
            closePop();
          }
        };
      });
    }
    /** Option list. Types and statuses show as their badges; long lists get a filter box. */
    function selPop(anchor, o) {
      const opts = o.options;
      const isType = opts.filter(x => TYPES[x]).length >= 10;
      const cur = new Set(o.multi ? o.value : [o.value]);
      const lab = x => (o.label ? o.label(x) : nice(x));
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
      pop(anchor, `<h4>${esc(o.title)}</h4>${body}${o.hint ? `<p class="hint">${o.hint}</p>` : ""}`, el => {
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
              closePop();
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
              closePop();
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
                closePop();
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
    /** Block finder: every real block by plain name / synonyms, plus rules of any ability you name ("static"). */
    function pickBlock(anchor, o = {}) {
      listPop(anchor, {
        title: o.title || "Add a rule",
        placeholder: "What should it do? — “heal when hit by water”, or an ability name",
        hint: "New rules start with the settings of an ability that already uses the block.",
        items: q => {
          let h = "";
          const bl = S.searchBlocks(q, 14, o.filter);
          if (bl.length > 0) {
            h += `<div class="grp">Blocks</div>${bl
              .map(x => {
                const sm = S.sampleOf(x.i);
                const w = x.b.w && WHEN[x.b.w];
                return `<button type="button" class="opt" data-v="b:${x.i}">${gdot(w ? w.group : "Other")}<span>${esc(x.b.l)}<small>${esc(w ? w.label : "Built-in moment")} · used by ${x.b.n} abilit${x.b.n === 1 ? "y" : "ies"}${sm ? `, e.g. ${esc(S.raw(sm[0]).n)}` : ""}</small></span></button>`;
              })
              .join("")}`;
          }
          if (q.length > 1) {
            for (const ab of S.searchAbilities(q, 3)) {
              if (ab.id === state.cur) {
                continue;
              }
              const a = S.get(ab.id);
              if (a.rules.length === 0) {
                continue;
              }
              h += `<div class="grp">Copy a rule from ${esc(a.name)}</div>${a.rules
                .slice(0, 6)
                .map(
                  r =>
                    `<button type="button" class="opt" data-v="r:${a.id}:${r.uid}"><span>${esc(S.block(r).l)}<small>${esc(S.ruleText(r).slice(0, 110))}</small></span></button>`,
                )
                .join("")}`;
            }
          }
          return h || `<div class="empty">Nothing matches. Try other words, or ask the AI below.</div>`;
        },
        onPick: v => {
          const p = v.split(":");
          if (p[0] === "b") {
            S.ops.addRule(+p[1], o.at);
          } else {
            S.ops.copyRule(+p[1], p[2], o.at);
          }
        },
      });
    }
    S.pickBlock = pickBlock;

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
          `${res.extra.count} part${res.extra.count > 1 ? "s" : ""} the diagram can’t draw yet; ${res.extra.count > 1 ? "they are" : "it is"} saved as the AI wrote ${res.extra.count > 1 ? "them" : "it"}`,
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
        add(
          "Couldn’t build it",
          "The AI’s answer changes nothing the diagram can show. Try saying what should happen.",
        );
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
    root.addEventListener("click", e => {
      const t = e.target.closest("[data-act]");
      if (!t || !root.contains(t)) {
        return;
      }
      const act = t.dataset.act;
      const rule = t.dataset.rule ? S.findRule(t.dataset.rule) : null;
      if (
        state.draft
        && !/^(draft-|home|open|changes|close-drawer|expand|wi-|sit|fact|sel|save|deploy|classic)/.test(act)
      ) {
        S.toast(BUSY);
        return;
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
          pickWhen(t, rule, t.dataset.group ? t.dataset.group.split(",") : null);
          break;
        case "fact": {
          const k = t.dataset.k;
          const open = factKind === k && popEl;
          closePop();
          if (!open) {
            pop(t, FACTS[k](S.ab()));
            factKind = k;
          }
          break;
        }
        case "sel":
          S.select(t.dataset.rule);
          break;
        case "addblock":
          S.ops.addRule(+t.dataset.b);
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
        case "borrow": {
          const src = S.get(+t.dataset.id);
          S.ops.copyAll(src.id);
          S.toast(
            `Copied ${src.rules.length} rule${src.rules.length === 1 ? "" : "s"} from ${esc(src.name)}.`,
            "Undo",
            () => S.undo(),
          );
          break;
        }
        case "sel-close":
          state.sel = null;
          S.emit();
          break;
        case "unpack": {
          const info = S.unpackInfoFor(rule);
          if (info.available) {
            S.ops.unpack(rule.uid, info);
            S.toast(
              "Unpacked: this rule is now plain WHEN / IF / DO blocks. Its moment and conditions can be changed.",
              "Undo",
              () => S.undo(),
            );
          } else {
            S.toast(esc(`Can’t unpack: ${info.reason}.`));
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
          pickBlock(t, {
            at: t.dataset.at == null ? null : +t.dataset.at,
            filter: t.dataset.station ? b => b.w && S.place({ when: b.w }).station === t.dataset.station : null,
            title: t.dataset.title,
          });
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
        case "close-tab":
          e.stopPropagation();
          S.closeAbility(+t.dataset.id);
          break;
        case "home":
          state.view = "home";
          state.draft = null;
          state.sel = null;
          S.emit();
          break;
        case "new":
          S.openAbility(S.newAbility().id);
          $(".ers-ai").focus();
          break;
        case "changes":
          openDrawer("changes");
          break;
        case "give":
          openDrawer("give");
          break;
        case "assign":
          closeDrawer();
          env.assign(S.realAb());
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
            ? `<div class="btitle" style="margin:10px 0 6px">Its other abilities</div><div class="hold">${others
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
        case "wi-toggle":
          state.sc.on = !state.sc.on;
          if (state.sc.on && !state.sc.type) {
            Object.assign(state.sc, { type: "FIRE", hp: "full", weather: "NONE", sit: null });
          }
          S.emit();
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
        case "more":
          state.homeLimit += 200;
          S.emit();
          break;
        case "save":
          env.save();
          break;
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

    /* ================= shared panels ================= */
    S.h.head = a =>
      `<label class="sr" for="ers-nm">Ability name</label><input id="ers-nm" class="nm ers-nm" maxlength="40" value="${esc(a.name)}" ${state.draft ? "readonly" : ""} spellcheck="false">`;
    S.h.groupBadges = a =>
      S.groupsOf(a)
        .map(g => S.h.groupBadge(g))
        .join(" ");
    S.h.textPanel = a =>
      `<div class="gbox"><label class="sr" for="ers-desc">In-game description</label><textarea id="ers-desc" maxlength="500" class="ers-desc${state.draft?.textNew ? " new" : ""}" placeholder="What players read on the summary screen" ${state.draft ? "readonly" : ""}>${esc(a.desc)}</textarea></div>`;
    /** The rules read back as plain sentences (the decomposition's own wording), to compare with the in-game text. */
    S.h.plainPanel = a =>
      a.rules.length > 0 || a.extra?.count
        ? `<ol class="pl">${a.rules.map(r => `<li data-rule="${r.uid}"${r.building ? ' class="dim"' : ""}>${S.h.plain(r) || S.ruleSentence(r)}</li>`).join("")}${extraLines(
            a,
          )
            .map(t => `<li class="dim">${esc(t)}</li>`)
            .join("")}</ol>`
        : `<p class="muted" style="margin:0">Nothing yet.</p>`;
    /** Parts of a saved blueprint the diagram can't draw; they are saved back unchanged. */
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
    S.h.checksPanel = a =>
      S.checks(a)
        .map(
          c =>
            `<div class="chk ${c.level}"><i>${c.level === "ok" ? "✓" : c.level === "warn" ? "!" : "i"}</i><span>${esc(c.text)}</span></div>`,
        )
        .join("");
    S.h.flagsPanel = a =>
      `<div class="flist">${S.FLAGS.map(f => `<button type="button" class="fl-row${a.flags[f[0]] ? " on" : ""}" data-act="flag" data-flag="${f[0]}" role="switch" aria-checked="${a.flags[f[0]]}"><span><b>${esc(f[1])}</b><small>${esc(f[2])}</small></span><i class="sw" aria-hidden="true"></i></button>`).join("")}</div>`;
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
    S.h.holdersPanel = (a, limit = 18) => {
      if (a.holders.length === 0) {
        return `<p class="muted" style="margin:0 0 8px">No Pokémon has it yet.</p><button type="button" class="btn sm" data-act="give">+ Give to a Pokémon</button>`;
      }
      let h = "";
      for (const s of [1, 2, 3, 4, 0]) {
        const l = a.holders.filter(x => x[1] === s);
        if (l.length === 0) {
          continue;
        }
        const m = S.SLOTS[s];
        const room = Math.max(4, Math.round((limit * l.length) / a.holders.length));
        h += `<div class="hgrp"><div class="hlab"><i style="background:${m[1]}"></i>${m[0]} <span class="num">${l.length}</span></div><div class="hold pkgrid">${l
          .slice(0, room)
          .map(
            x =>
              `<button type="button" class="pkrow" data-act="mon" data-n="${esc(x[0])}">${S.h.mon(x[0])}<span>${esc(x[0])}</span></button>`,
          )
          .join("")}${l.length > room ? `<span class="chip">+${l.length - room}</span>` : ""}</div></div>`;
      }
      return `${h}${a.extraHolders > 0 ? `<p class="dim" style="margin:8px 0 0;font-size:11.5px">and ${a.extraHolders} more</p>` : ""}<button type="button" class="btn sm" data-act="give" style="margin-top:10px">+ Give to a Pokémon</button>`;
    };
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
    const BUCKET_TEXT = {
      full: "Fully rebuilt: this rule is a block the studio understands end to end.",
      partly: "Partly rebuilt: a safety rule, a fine-print note or a built-in condition still lives in code.",
      packageOnly: "Works as one piece: kept whole on purpose.",
      engineQuery: "Answered by the game engine when it asks; nothing to rebuild.",
      notStarted: "Not rebuilt yet: no block declaration for it.",
    };
    /** The "Rebuilt from blocks" section: the bucket, and Unpack (compositionModel.unpackInfo decides). */
    function rebuiltHtml(rule) {
      const parts = [];
      if (rule.bucket) {
        parts.push(`<li>${esc(BUCKET_TEXT[rule.bucket] || rule.bucket)}</li>`);
      }
      if (rule.unpacked) {
        parts.push(
          "<li>Unpacked: saved as plain WHEN / IF / DO blocks, so its moment and conditions can be changed.</li>",
        );
      } else if (rule.unpack != null && !state.draft) {
        const info = S.unpackInfoFor(rule);
        parts.push(
          info.available
            ? `<li>Unpack: ready. Its gate can be replaced by plain WHEN / IF / DO blocks.<div class="in-unpack"><button type="button" class="btn sm" data-act="unpack" data-rule="${rule.uid}" title="Replace this rule's gate with its explicit blocks and locked safety rules">Unpack into blocks</button></div></li>`
            : `<li class="lg"${info.detail || rule.unpackDetail ? ` title="${esc(info.detail || rule.unpackDetail)}"` : ""}>Unpack: not yet, ${esc(info.reason)}.<div class="in-unpack"><button type="button" class="btn sm" data-act="unpack" data-rule="${rule.uid}" disabled aria-disabled="true">Unpack into blocks</button></div></li>`,
        );
      }
      return parts.length > 0
        ? `<div class="rd-s"><div class="btitle">Rebuilt from blocks</div><ul class="fp">${parts.join("")}</ul></div>`
        : "";
    }
    /** Everything about one rule, for the inspector: plain sentence, all settings, fine print, who else uses the block. */
    S.h.ruleDetail = rule => {
      const b = S.block(rule);
      const plain = S.h.plain(rule);
      const users = S.usersOf(rule.b).filter(u => u[0] !== state.cur);
      const guards = (b.guards || []).map(g => (D.guards.find(x => x.id === g) || { label: g }).label);
      const settings = rule.params.filter(p => p.path !== rule.chanceParam);
      return `<div class="rd">${plain ? `<div class="rd-s"><div class="btitle">In plain words</div><p class="plain">${plain}</p></div>` : ""}
  ${settings.length > 0 ? `<div class="rd-s"><div class="btitle">All settings</div><div class="setg">${settings.map(p => `<div class="set"><span>${esc(p.dlabel || p.label)}</span>${S.h.paramTok(rule, p)}</div>`).join("")}</div></div>` : ""}
  ${(b.feas || []).length > 0 || guards.length > 0 || rule.legacy ? `<div class="rd-s"><div class="btitle">Fine print</div><ul class="fp">${guards.map(g => `<li class="lock" title="Safety rule — always on">${esc(g)}</li>`).join("")}${(b.feas || []).map(f => `<li>${esc(f)}</li>`).join("")}${rule.legacy ? `<li class="lg">Built-in condition: ${esc(rule.legacy)}</li>` : ""}</ul></div>` : ""}
  ${rebuiltHtml(rule)}
  <div class="rd-s"><div class="btitle">Also used by ${users.length} other abilit${users.length === 1 ? "y" : "ies"}</div><div class="hold">${users
    .slice(0, 10)
    .map(u => `<button type="button" class="chip" data-act="open" data-id="${u[0]}">${esc(u[1])}</button>`)
    .join(
      "",
    )}${users.length > 10 ? `<span class="chip">+${users.length - 10}</span>` : ""}${users.length > 0 ? "" : `<span class="muted">Only this ability uses it.</span>`}</div><div style="margin-top:10px">${S.h.status(rule)}${rule.from ? ` <span class="dim" style="font-size:11.5px">· settings copied from ${esc(rule.from)}</span>` : ""}</div></div></div>`;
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
    function renderHome(el) {
      const changed = new Set(S.changedIds());
      const k = S.norm(state.q).trim();
      if (state.homeState === "saved") {
        const saved = env
          .savedBlueprints()
          .filter(([, e]) => !k || S.norm(e.name).includes(k) || S.norm(e.description).includes(k));
        el.className = "home";
        el.innerHTML = `${homeFilters(saved.length, saved.length)}<table class="tbl idx"><thead><tr><th>New ability</th><th class="hide-s">What players read</th><th class="r">Id</th></tr></thead><tbody>${saved
          .map(
            ([key, e]) =>
              `<tr data-act="open" data-key="${esc(key)}" tabindex="0"><td><div class="nm">${esc(e.name)}</div></td><td class="hide-s"><div class="ds">${esc(e.description)}</div></td><td class="r"><span class="num">#${e.id}</span></td></tr>`,
          )
          .join(
            "",
          )}</tbody></table>${saved.length > 0 ? "" : `<div class="empty">No saved new abilities yet. Edit any ability and save: it becomes one.</div>`}`;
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
      list.sort((x, y) => (val(x) < val(y) ? -1 : val(x) > val(y) ? 1 : 0) * dir || x.n.localeCompare(y.n));
      const th = (k2, label, cls = "") =>
        `<th class="${cls}"><button type="button" data-act="sort" data-k="${k2}">${label}${key === k2 ? (dir > 0 ? " ▲" : " ▼") : ""}</button></th>`;
      el.className = "home";
      el.innerHTML = `${homeFilters(list.length, D.abilities.length)}
  <table class="tbl idx"><thead><tr>${th("n", "Ability")}<th class="hide-s">What players read</th>${th("r", "Rules", "r")}${th("hn", "Pokémon", "r")}${th("ready", '<span title="Share of the rules that are fully rebuilt from blocks">Rebuilt from blocks</span>', "r hide-s")}</tr></thead><tbody>
  ${list
    .slice(0, state.homeLimit)
    .map(a => {
      const m = rawMeta(a);
      return `<tr data-act="open" data-id="${a.id}" tabindex="0"><td><div class="nm">${esc(a.n)}<small class="num">#${a.id}</small>${changed.has(a.id) ? `<i class="chg" title="Changed"></i>` : ""}</div><div class="gb">${m.groups.map(g => S.h.groupBadge(g)).join("")}</div></td><td class="hide-s"><div class="ds">${esc(a.d)}</div></td>
    <td class="r"><span class="barcell"><span class="num">${a.r.length}</span><span class="bar"><i style="width:${Math.min(100, (a.r.length / 8) * 100)}%;background:#717a92"></i></span></span></td>
    <td class="r"><span class="barcell"><span class="num">${a.hn}</span><span class="bar"><i style="width:${Math.min(100, (a.hn / 60) * 100)}%"></i></span></span></td>
    <td class="r hide-s"><span class="barcell"><span class="num">${Math.round(m.ready * 100)}%</span><span class="bar"><i style="width:${m.ready * 100}%;background:${m.ready === 1 ? "var(--ok)" : "var(--amber)"}"></i></span></span></td></tr>`;
    })
    .join(
      "",
    )}</tbody></table>${list.length > state.homeLimit ? `<button type="button" class="btn idx-more" data-act="more">Show more (${(list.length - state.homeLimit).toLocaleString("en-US")} left)</button>` : ""}${list.length > 0 ? "" : `<div class="empty">No ability matches. Clear the search or the filters.</div>`}`;
    }
    const homeFilters = (n, of) =>
      `<div class="filters"><span class="fl">Trigger</span>${S.GROUP_ORDER.slice(0, 12)
        .map(
          g =>
            `<button type="button" class="tchip${state.homeGroup === g ? "" : " ol"}" style="background:${GROUPS[g][1]}" data-act="fgroup" data-g="${esc(g)}" aria-pressed="${state.homeGroup === g}" title="${esc(g)}">${GROUPS[g][0]}</button>`,
        )
        .join("")}
    <span class="fl" style="margin-left:10px">Show</span>${[
      ["all", "All"],
      ["changed", "Changed"],
      ["todo", "Not fully decomposed"],
      ["saved", "Saved new abilities"],
    ]
      .map(
        s =>
          `<button type="button" class="chip${state.homeState === s[0] ? " on" : ""}" data-act="fstate" data-s="${s[0]}">${s[1]}</button>`,
      )
      .join("")}
    <span class="cntr">${n.toLocaleString("en-US")} of ${of.toLocaleString("en-US")} abilities</span></div>`;

    /* ================= palette (search abilities, blocks and actions) ================= */
    let palEl = null;
    let palKb = 0;
    const closePal = () => {
      if (palEl) {
        palEl.remove();
        palEl = null;
      }
    };
    function drawPal() {
      const ask = $(".ers-ask");
      const q = ask.value.trim();
      const a = state.view === "ability" ? S.realAb() : null;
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
      palEl.style.left = `${r.left + r.width / 2}px`;
      palEl.style.top = `${r.bottom + 4}px`;
      palEl.style.width = `${Math.max(r.width, Math.min(620, innerWidth - 20))}px`;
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
        el.innerHTML = `<div class="dhead"><div><h3>${ids.length > 0 ? `${ids.length} abilit${ids.length > 1 ? "ies" : "y"} changed` : "No changes yet"}</h3><p>Every change is saved as a new ability (id 20000 and up); the game’s own abilities stay as they are. Check every line before it goes to the beta server.</p></div><button type="button" class="btn sm x" data-act="close-drawer" aria-label="Close">✕</button></div><div class="dbody">
    ${ids
      .map(id => {
        const a = S.get(id);
        const bp = env.blueprintOf(a);
        const problems = S.saveProblems(a);
        return `<section class="diff"><header><b>${esc(a.name)}</b><button type="button" class="lk" data-act="open" data-id="${id}">Open</button><button type="button" class="lk" data-act="revert" data-id="${id}">${a.isNew ? "Discard" : "Revert"}</button></header>${bp ? `<p class="dim" style="margin:0 0 6px;font-size:12px">Saves as <b>${esc(bp.name)}</b> <span class="num">#${bp.id}</span>${S.raw(a.id) ? `, a new ability built from ${esc(S.raw(a.id).n)}` : ""}.</p>` : ""}${problems.map(t => `<div class="chk warn"><i>!</i><span>${esc(t)}</span></div>`).join("")}${linesHtml(diffLines(a._origObj, a, a.isNew))}</section>`;
      })
      .join("")}
    ${ids.length > 0 ? `${blocked.length > 0 ? `<p class="chk warn"><i>!</i><span>${blocked.length} abilit${blocked.length > 1 ? "ies" : "y"} can’t be saved yet; fix the lines marked above.</span></p>` : ""}<div style="display:flex;gap:8px"><button type="button" class="btn" data-act="save" style="flex:1;justify-content:center;height:38px">Save</button><button type="button" class="btn pri" data-act="deploy" style="flex:1;justify-content:center;height:38px">Commit &amp; deploy to beta</button></div><p class="dim" style="margin:0;font-size:12px">The same Save and Commit &amp; Deploy as the editor’s top bar (your name and the editor password go there). To put a new ability on a Pokémon, use Assignments.</p>` : `<p class="muted">Edit any value, add a rule, or ask the AI. Changes collect here.</p>`}</div>`;
      } else {
        const a = S.realAb();
        const bp = a && env.blueprintOf(a);
        el.innerHTML = `<div class="dhead"><div><h3>Give ${esc(a ? a.name : "it")} to a Pokémon</h3><p>Who has which ability is set in Assignments, on each Pokémon’s ability slots.</p></div><button type="button" class="btn sm x" data-act="close-drawer" aria-label="Close">✕</button></div><div class="dbody">
      ${bp ? `<p>Your changes save as <b>${esc(bp.name)}</b> <span class="num">#${bp.id}</span>. In Assignments, pick the Pokémon and put this ability on a slot; save both together.</p><button type="button" class="btn pri" data-act="assign" style="justify-content:center;height:36px">Open Assignments</button>` : `<p class="muted">Change something first: an edited ability is saved as a new one, and that new ability is what you give to a Pokémon. The game’s own abilities are already in Assignments.</p><button type="button" class="btn" data-act="assign" style="justify-content:center;height:36px">Open Assignments</button>`}</div>`;
      }
    }

    /* ================= identity band, inspector, rule card ================= */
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
          return `<span class="ts${u.length > 0 ? " on" : ""}${path.includes(st.id) ? " path" : ""}${st.id === "any" ? " any" : ""}" data-uids="${u.join(" ")}" title="${esc(st.label)}${u.length > 0 ? ` — ${u.length} rule${u.length > 1 ? "s" : ""}` : " — nothing here"}"><i></i><b>${TS[st.id]}</b>${u.length > 0 ? `<em class="num">${u.length}</em>` : ""}</span>`;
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
    S.h.band = a => {
      const cs = S.checks(a);
      const warn = cs.filter(c => c.level === "warn").length;
      const on = S.FLAGS.filter(f => a.flags[f[0]]).length;
      return `<section class="band"><div class="b-id"><button type="button" class="b-back" data-act="home" aria-label="All abilities" title="All abilities">←</button><div class="b-t">${S.h.head(a)}<div class="meta"><span class="num">#${a.id}</span><span class="num">${a.rules.length} rule${a.rules.length === 1 ? "" : "s"}</span>${S.h.groupBadges(a)}${S.isChanged(S.get(a.id) || a) ? `<span class="chgd">changed</span>` : ""}</div>${S.h.turnStrip(a)}</div></div>
  <div class="b-text"><div class="btitle">What players read<span class="sp"></span>${a.rules.length > 0 && !state.draft ? `<button type="button" class="lk b-write" data-act="write-text" title="Replace the text with a draft written from the rules">✦ write from the rules</button>` : ""}<span class="dim num">${a.desc.length}</span></div>${S.h.textPanel(a)}</div>
  <div class="facts">
    <button type="button" class="fact ${warn ? "warn" : "ok"}" data-act="fact" data-k="checks" title="${esc(warn ? cs.find(c => c.level === "warn").text : "Text and rules agree. Click to read the rules back in plain words.")}"><b>${warn ? `! ${warn}` : "✓"}</b><span>${warn ? "to check" : "Checks out"}</span></button>
    <button type="button" class="fact" data-act="fact" data-k="mons" title="Who has it"><b class="num">${a.holderCount}</b><span>Pokémon</span></button>
    <button type="button" class="fact" data-act="fact" data-k="flags" title="Suppress, copy, swap, Mold Breaker, fainting"><b class="num">${on}<small>/${S.FLAGS.length}</small></b><span>Behaviour</span></button>
  </div></section>`;
    };
    const FACTS = {
      checks: a =>
        `<h4>Checks</h4>${S.h.checksPanel(a)}<h4 style="margin-top:14px">What the rules really do</h4>${S.h.plainPanel(a)}`,
      mons: a => `<h4>Pokémon with ${esc(a.name)}</h4>${S.h.holdersPanel(a, 30)}`,
      flags: a => `<h4>Behaviour</h4>${S.h.flagsPanel(a)}`,
    };
    const fmtRuns = n => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));
    /** "Responds when": every rule against the standard situations. Clicking a situation makes it the live what-if. */
    S.h.respondPanel = a => {
      const sits = S.SITS.filter(
        t =>
          !t.rare
          || a.rules.some(r => {
            const st = S.place(r).station;
            return st === t.rare && (t.id !== "faint" || r.when === "event.faint");
          }),
      );
      const act = state.sc.on ? state.sc.sit : null;
      const counts = sits.map(() => 0);
      const rows = a.rules
        .map(
          (r, i) =>
            `<div class="mx-r" data-rule="${r.uid}"><span class="mx-l"><span class="num">${i + 1}</span>${S.h.mark(r, "sm")}</span>${sits
              .map((t, ci) => {
                const isLive = act === t.id;
                const ev = S.evalRule(r, isLive ? state.sc : S.sitScenario(t));
                if (ev.fire === "yes" || ev.fire === "roll") {
                  counts[ci]++;
                }
                const why =
                  ev.fire === "idle"
                    ? "Not part of this situation"
                    : ev.fire === "yes"
                      ? "Responds"
                      : ev.fire === "roll"
                        ? `Rolls ${r.chance}%`
                        : ev.fire === "no"
                          ? `Skipped — ${r.conds
                              .filter((_n, k) => ev.conds[k] === false)
                              .map(n => S.h.nodeText(r, n))
                              .join("; ")}`
                          : `Depends on — ${
                              r.conds
                                .filter((_n, k) => ev.conds[k] == null)
                                .map(n => S.h.nodeText(r, n))
                                .join("; ") || "a built-in condition"
                            }`;
                return `<span class="mx-c${isLive ? " on" : ""}" title="${esc(why)}"><i class="c ${ev.fire}">${ev.fire === "roll" ? r.chance : ev.fire === "maybe" ? "?" : ev.fire === "no" ? "✕" : ""}</i></span>`;
              })
              .join("")}</div>`,
        )
        .join("");
      const sc = state.sc;
      const mv = sc.on && (sc.moment === "hit" || sc.moment === "attack");
      const sel = (k, opts) =>
        `<select data-wi="${k}" aria-label="${k}">${opts.map(o => `<option value="${o[0]}"${String(sc[k] == null ? "" : sc[k]) === String(o[0]) ? " selected" : ""}>${esc(o[1])}</option>`).join("")}</select>`;
      const weathers = (D.opts[1] || []).slice(0, 7);
      return `<section class="panel dpn dk-resp"><div class="btitle">Responds when<span class="sp"></span><span class="hint">${act ? "click again to stop" : "click a situation to send it down the wires"}</span></div>
    <div class="mx" style="--n:${sits.length}"><div class="mx-r mx-h"><span class="mx-l"></span>${sits.map(t => `<button type="button" class="mx-c${act === t.id ? " on" : ""}" data-act="sit" data-sit="${t.id}" aria-pressed="${act === t.id}"><b>${t.label}</b><small>${t.sub}</small></button>`).join("")}</div>
    <div class="mx-b">${rows || `<p class="muted" style="margin:10px 0">No rules yet.</p>`}</div>
    <div class="mx-r mx-t"><span class="mx-l">rules</span>${counts.map((n, ci) => `<span class="mx-c${act === sits[ci].id ? " on" : ""}"><b class="num${n ? "" : " dim"}">${n}</b></span>`).join("")}</div></div>
    ${
      sc.on
        ? `<div class="mx-f">${
            mv
              ? sel(
                  "type",
                  [["", "any move type"]].concat(
                    Object.keys(TYPES)
                      .filter(t => t !== "STELLAR")
                      .map(t => [t, `${nice(t)} move`]),
                  ),
                )
              : ""
          }${sel("hp", [
            ["", "any HP"],
            ["full", "full HP"],
            ["half", "half HP"],
            ["low", "low HP"],
          ])}${sel("weather", [["", "any weather"]].concat(weathers.map(w => [w.replace(/ /g, "_"), w === "NONE" ? "no weather" : nice(w)])))}</div>`
        : `<div class="mx-k"><span><i class="c yes"></i>responds</span><span><i class="c roll">%</i>rolls</span><span><i class="c maybe">?</i>depends</span><span><i class="c no">✕</i>skipped</span></div>`
    }</section>`;
    };
    /** "Who has it": slots, and the lines that pick it in real runs (when run statistics are loaded). */
    S.h.whoPanel = a => {
      const use = S.usageOf(a);
      const st = D.stats;
      const byS = [1, 2, 3, 4, 0].map(k => [k, a.holders.filter(h => h[1] === k)]).filter(x => x[1].length);
      const picked = new Map(use.map(u => [u[0], u]));
      const MAXW = 80;
      const wall = [];
      byS.forEach(([k, l]) => l.forEach(h => wall.push([h, k])));
      const more = a.holderCount - Math.min(wall.length, MAXW);
      const cell = ([h, k]) => {
        const u = picked.get(h[0]);
        return `<button type="button" class="pkc" data-act="mon" data-n="${esc(h[0])}" style="--sc:${S.SLOTS[k][1]}" title="${esc(h[0])} · ${S.SLOTS[k][0]}${u ? ` · picked ${Math.round(u[1])}% of ${fmtRuns(u[2])} runs` : ""}">${S.h.mon(h[0])}${u ? `<em class="num">${Math.round(u[1])}</em>` : ""}</button>`;
      };
      return `<section class="panel dpn dk-who"><div class="btitle">Who has it <span class="dim num">${a.holderCount}</span><span class="sp"></span>${byS.map(([k, l]) => `<span class="slk" title="${S.SLOTS[k][0]}: ${l.length}"><i style="background:${S.SLOTS[k][1]}"></i>${l.length}</span>`).join("")}</div>
    ${a.holderCount ? `<div class="pkw" data-total="${a.holderCount}" data-rows="${use.length > 0 ? 2 : 5}">${wall.slice(0, MAXW).map(cell).join("")}<button type="button" class="pkc pkmore" data-act="fact" data-k="mons" title="Show all ${a.holderCount}" hidden>+${more}</button><button type="button" class="pkc pkgive" data-act="give" title="Give ${esc(a.name)} to another Pokémon">+</button></div>` : `<p class="muted" style="margin:0 0 8px">Nobody has it yet. <button type="button" class="lk" data-act="give">Give it to a Pokémon</button></p>`}
    ${
      st
        ? `<div class="btitle dk-sub">Picked in real runs<span class="sp"></span><span class="hint" title="Last ${st.days} days, up to ${esc(st.date)}">${use.length > 5 ? `${use.length} lines · ` : `${st.days} days · `}${fmtRuns(st.runs)} runs</span></div>
    ${
      use.length > 0
        ? `<div class="use">${use
            .slice(0, 40)
            .map(
              u =>
                `<div class="u-r" data-mon="${esc(u[0])}">${S.h.mon(u[0], "sm")}<span class="u-n">${esc(u[0])}</span><span class="bar"><i style="width:${Math.min(100, u[1])}%"></i></span><span class="num u-p">${Math.round(u[1])}%</span><span class="num u-s">${fmtRuns(u[2])} runs</span></div>`,
            )
            .join("")}</div>`
        : `<p class="muted" style="margin:0;font-size:12.5px;line-height:1.5">No pick data. It is only ever an innate (always active, never chosen), or too few runs chose it.</p>`
    }`
        : ""
    }</section>`;
    };
    /** "Built from": the blocks in use and the abilities closest to this one. */
    S.h.builtPanel = a => {
      const seen = new Set();
      const blocks = a.rules.filter(r => !seen.has(r.b) && seen.add(r.b));
      const rel = S.related(a, blocks.length >= 3 ? 3 : blocks.length === 2 ? 4 : 5);
      return `<section class="panel dpn dk-built"><div class="btitle">Built from <span class="dim num">${blocks.length} block${blocks.length === 1 ? "" : "s"}</span></div>
    <div class="bl">${
      blocks
        .slice(0, 4)
        .map(r => {
          const b = S.block(r);
          const st = S.ruleStatus(r);
          return `<button type="button" class="bl-r" data-act="sel" data-rule="${r.uid}" title="${esc(b.l)} — ${esc(st[1])}"><i style="background:${st[2]}"></i><span class="bl-n">${esc(b.l)}</span><span class="num bl-u">${b.n}</span></button>`;
        })
        .join("") || `<p class="muted" style="margin:0">Nothing yet.</p>`
    }${blocks.length > 4 ? `<p class="hint" style="margin:4px 0 0">and ${blocks.length - 4} more</p>` : ""}</div>
    <div class="btitle dk-sub">Closest abilities<span class="sp"></span><span class="hint">shared blocks</span></div>
    <div class="bl">${
      rel
        .map(
          x =>
            `<button type="button" class="bl-r" data-act="open" data-id="${x.id}"><span class="bl-n">${esc(S.fixName(x.name))}</span><span class="pips">${Array.from({ length: Math.min(5, blocks.length) }, (_, i) => `<i class="${i < x.shared ? "on" : ""}"></i>`).join("")}</span><span class="num bl-u">${x.holders}</span></button>`,
        )
        .join("") || `<p class="muted" style="margin:0;font-size:12.5px">No other ability uses these blocks.</p>`
    }</div></section>`;
    };
    S.h.saysPanel = a => {
      const cs = S.checks(a).filter(c => c.level !== "ok");
      return `<section class="panel dpn dk-says"><div class="btitle">What the rules really do</div>${cs.length > 0 ? `<div class="says-c">${cs.map(c => `<div class="chk ${c.level}"><i>${c.level === "warn" ? "!" : "i"}</i><span>${esc(c.text)}</span></div>`).join("")}</div>` : ""}${S.h.plainPanel(a)}</section>`;
    };
    let topBlocks = null;
    let topAbilities = null;
    S.h.startPanels = () => {
      topBlocks =
        topBlocks
        || D.blocks
          .map((b, i) => [b, i])
          .filter(x => x[0].dc && x[0].w)
          .sort((x, y) => y[0].n - x[0].n)
          .slice(0, 7);
      topAbilities =
        topAbilities
        || D.abilities
          .filter(x => x.r.length > 0 && x.r.length <= 4 && x.r.every(r => D.blocks[r.b].dc))
          .sort((x, y) => y.hn - x.hn)
          .slice(0, 7);
      return `<section class="panel dpn"><div class="btitle">Start from a block<span class="sp"></span><span class="hint">most used · click to add</span></div><div class="bl">${topBlocks.map(([b, i]) => `<button type="button" class="bl-r" data-act="addblock" data-b="${i}"><i style="background:${(GROUPS[WHEN[b.w]?.group] || GROUPS.Other)[1]}"></i><span class="bl-n">${esc(b.l)}</span><span class="num bl-u">${b.n}</span></button>`).join("")}</div></section>
    <section class="panel dpn"><div class="btitle">Or borrow a whole ability<span class="sp"></span><span class="hint">copies its rules · then change them</span></div><div class="bl">${topAbilities.map(x => `<button type="button" class="bl-r" data-act="borrow" data-id="${x.id}"><span class="bl-n" style="grid-column:1 / span 2;font-weight:600">${esc(x.n)}</span><span class="hint">${x.r.length} rule${x.r.length === 1 ? "" : "s"}</span><span class="num bl-u">${x.hn}</span></button>`).join("")}</div></section>`;
    };
    /** The row of panels under the diagram. */
    S.h.dock = a =>
      `<div class="dockw">${a.rules.length > 0 ? `<div class="dock">${S.h.respondPanel(a)}${S.h.whoPanel(a)}${S.h.builtPanel(a)}${S.h.saysPanel(a)}</div>` : `<div class="dock dock-start">${S.h.startPanels()}${S.h.saysPanel(a)}</div>`}</div>`;
    /** A rule as a self-contained card (the Flow view on narrow screens). */
    S.h.ruleCard = (rule, i, opt = {}) => {
      const ev = "ev" in opt ? opt.ev : S.evalRule(rule);
      const b = rule.building;
      const g = S.whenGroup(rule);
      const sk = w => `<span class="sk" style="width:${w}px"></span>`;
      const cls = [
        "rc",
        state.sel === rule.uid ? "sel" : "",
        S.isNewRule(rule.uid) ? "isnew" : "",
        state.flash.has(rule.uid) ? "added" : "",
        ev && !ev.rel ? "idle" : "",
        ev ? `f-${ev.fire}` : "",
        opt.cls || "",
      ].join(" ");
      return `<article class="${cls}" data-flip="rc:${rule.uid}" data-rule="${rule.uid}" data-card><header><span class="rc-n num">${i + 1}</span>${S.h.groupBadge(g)}<span class="sp"></span>${ev ? S.h.fire(ev) : ""}<span class="rc-acts"><button type="button" data-act="sel" data-rule="${rule.uid}" title="Details and fine print" aria-label="Details">ⓘ</button><button type="button" data-act="rdup" data-rule="${rule.uid}" title="Duplicate" aria-label="Duplicate">⧉</button><button type="button" data-act="rdel" data-rule="${rule.uid}" title="Remove" aria-label="Remove">✕</button></span></header>
    <div class="rc-row" data-zone="when"><span class="rc-k k-when">When</span><div>${b === 1 ? sk(150) : S.h.when(rule)}</div></div>
    <div class="rc-row" data-zone="if"><span class="rc-k k-if">If</span><div class="rc-cds">${b && b < 3 ? sk(120) : (rule.conds.length > 0 || rule.legacy ? "" : `<span class="always">always</span>`) + S.h.conds(rule, { ev })}</div></div>
    <div class="rc-row"><span class="rc-k k-do">Do</span><div class="rc-do">${b && b < 4 ? "" : rule.chance == null ? "" : S.h.chance(rule)}${b ? `<span class="do"><span class="lbl">${esc(S.block(rule).l)}</span>${sk(80)}</span>` : S.h.does(rule)}</div></div>
    ${rule.from && rule.added ? `<footer class="rc-from">settings copied from ${esc(rule.from)} — adjust them</footer>` : ""}</article>`;
    };
    function drawInsp() {
      const el = $(".insp");
      const rule = state.sel && state.view === "ability" ? S.findRule(state.sel) : null;
      if (!rule) {
        el.hidden = true;
        el.innerHTML = "";
        return;
      }
      const a = S.ab();
      const i = a.rules.indexOf(rule);
      el.hidden = false;
      el.innerHTML = `<div class="in-h"><span class="rc-n num">${i + 1}</span><b>${esc(S.block(rule).l)}</b><button type="button" class="btn sm" data-act="sel-close" aria-label="Close details">✕</button></div>
    <div class="in-b"><div class="in-flow"><div class="rc-row"><span class="rc-k k-when">When</span><div>${S.h.when(rule)}</div></div><div class="rc-row"><span class="rc-k k-if">If</span><div class="rc-cds">${rule.conds.length > 0 || rule.legacy ? "" : `<span class="always">always</span>`}${S.h.conds(rule)}</div></div>${rule.chance == null ? "" : `<div class="rc-row"><span class="rc-k k-ch">Chance</span><div>${S.h.chance(rule)}</div></div>`}</div>
    ${S.h.ruleDetail(rule)}<div class="in-acts"><button type="button" class="btn sm" data-act="rdup" data-rule="${rule.uid}">Duplicate</button><button type="button" class="btn sm" data-act="rdel" data-rule="${rule.uid}" style="color:var(--bad)">Remove rule</button></div></div>`;
    }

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
        tray.innerHTML = `<div class="tk"><span class="spin"></span><div class="pls">${pills}</div><button type="button" class="btn sm" data-act="draft-discard">Stop</button></div><div class="tk-now k-${k[1]}">${d.done ? `<span class="pc-k">${esc(k[0])}</span><span class="pc-d">${cur.d}</span>` : `<span class="pc-d">Thinking about “${esc(d.q)}”…</span>`}</div>`;
        return;
      }
      const lines = d.ok ? diffLines(a, d.build(d.steps.length), false) : [];
      tray.innerHTML = `<div class="rv"><div class="rv-bg"><span class="no">✕ Discard</span><span class="yes">Apply ✓</span></div><div class="rv-card" tabindex="0" aria-label="AI draft. Swipe right or press Enter to apply, swipe left or press Escape to discard.">
    <div class="tr-h"><b>${d.ok ? "Built — check it, then swipe" : esc(d.steps.at(-1).t)}</b><div class="pls">${d.ok ? pills : ""}</div></div>
    ${d.ok ? `<div class="diff rv-diff">${linesHtml(lines)}</div>` : `<p class="muted" style="margin:6px 0 12px">${d.steps.at(-1).d}</p>`}
    <div class="rv-f"><button type="button" class="btn sm" data-act="draft-discard">${d.ok ? "← Discard" : "Close"} <span class="kbd">esc</span></button>${d.ok ? `<span class="grip" aria-hidden="true"><i></i><i></i><i></i> swipe the card · changes are outlined in amber</span><button type="button" class="btn sm pri" data-act="draft-apply">Apply <span class="kbd">↵</span> →</button>` : ""}</div></div></div>`;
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
    /** Keeps the studio's sticky bar under the editor's own sticky header. */
    function fitTop() {
      const header = document.querySelector("body > header");
      const h = header && getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
      root.style.setProperty("--ers-top", `${h}px`);
      // Floating parts (inspector, toasts) sit under the studio's bar, wherever the page is scrolled.
      const tb = $(".tb");
      if (tb) {
        root.style.setProperty("--float", `${Math.max(h + tb.offsetHeight, tb.getBoundingClientRect().bottom)}px`);
      }
    }
    addEventListener("scroll", () => live() && requestAnimationFrame(fitTop), { passive: true });
    let lastKey = "";
    function render() {
      if (!live()) {
        return;
      }
      fitTop();
      const view = $(".ers-view");
      const a = S.ab();
      const home = state.view === "home" || !a;
      const ch = S.changedIds();
      const chg = $(".ers-chg");
      chg.textContent = ch.length;
      chg.classList.toggle("on", ch.length > 0);
      $(".ers-navhome").classList.toggle("on", home);
      const tabs = $(".ers-tabs");
      tabs.innerHTML = `${state.open
        .map(id => {
          const x = S.get(id);
          return `<span class="tab${!home && id === state.cur ? " on" : ""}"><button type="button" data-act="open" data-id="${id}">${esc(x.name)}</button>${S.isChanged(x) ? `<i class="dot" title="Changed"></i>` : ""}<button type="button" class="x" data-act="close-tab" data-id="${id}" aria-label="Close ${esc(x.name)}">✕</button></span>`;
        })
        .join("")}<button type="button" class="tab add" data-act="new" title="New ability">+ New</button>`;
      const on = tabs.querySelector(".tab.on");
      if (on) {
        const tr = tabs.getBoundingClientRect();
        const r = on.getBoundingClientRect();
        if (r.left < tr.left) {
          tabs.scrollLeft -= tr.left - r.left + 8;
        } else if (r.right > tr.right - 26) {
          tabs.scrollLeft += r.right - tr.right + 26;
        }
      }
      if (state.sel && (home || !S.findRule(state.sel))) {
        state.sel = null;
      }
      const key = home ? "home" : `${state.dir}:${state.cur}`;
      const first = key !== lastKey;
      lastKey = key;
      const ae = document.activeElement;
      const keep = ae && view.contains(ae) && ae.id ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd } : null;
      const prev = first ? null : flipBefore();
      const scr = first ? [] : $$("[data-scroll]", view).map(e => [e.dataset.scroll, e.scrollTop, e.scrollLeft]);
      if (home) {
        renderHome(view);
      } else {
        view.className = `ers-view ws${state.draft ? " drafting" : ""}${state.sel ? " has-insp" : ""}`;
        view.innerHTML = `${S.h.band(a)}<div class="stage dir-${state.dir}"></div>`;
        const dir = S.dirs[state.dir] || S.dirs[Object.keys(S.dirs)[0]];
        dir.render($(".stage", view), a);
      }
      if (home) {
        view.classList.add("ers-view");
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
      }
      if (prev) {
        flipAfter(prev);
      }
      drawComposer();
      drawInsp();
      if (state.draft && !home) {
        requestAnimationFrame(() => {
          const els = $$(".stage .isnew, .stage .new, .stage .flash");
          if (els.length === 0) {
            return;
          }
          let top = Number.POSITIVE_INFINITY;
          let bottom = Number.NEGATIVE_INFINITY;
          els.forEach(e => {
            const r = e.getBoundingClientRect();
            top = Math.min(top, r.top);
            bottom = Math.max(bottom, r.bottom);
          });
          const limit = $(".composer").getBoundingClientRect().top - 28;
          if (bottom > limit) {
            scrollBy({ top: bottom - limit, behavior: "smooth" });
          } else if (top < 70) {
            scrollBy({ top: top - 90, behavior: "smooth" });
          }
        });
      }
      if (popEl && factKind && !home) {
        const st = popEl.scrollTop;
        popEl.innerHTML = FACTS[factKind](a);
        popEl.scrollTop = st;
      }
      if (drawerKind) {
        drawDrawer();
      }
      fitWalls();
    }
    S.render = render;
    /** Trim each Pokémon icon wall to its rows, keeping "+N more" and "+ give" visible. */
    function fitWalls() {
      $$(".pkw:not(.tall)").forEach(w => {
        const cells = $$(".pkc:not(.pkmore):not(.pkgive)", w);
        const more = $(".pkmore", w);
        const give = $(".pkgive", w);
        const total = +w.dataset.total || cells.length > 0;
        cells.forEach(c => {
          c.hidden = false;
        });
        if (more) {
          more.hidden = true;
        }
        const per = Math.max(1, Math.floor((w.clientWidth + 2) / 36));
        const room = per * (+w.dataset.rows || 2) - 1;
        const shown = total > room ? room - 1 : Math.min(cells.length, room);
        cells.forEach((c, i) => {
          c.hidden = i >= shown;
        });
        if (more) {
          more.hidden = total <= shown;
          more.textContent = `+${total - shown}`;
        }
        if (give) {
          give.hidden = false;
        }
      });
    }
    addEventListener("resize", () => requestAnimationFrame(() => live() && fitWalls()));
    S.mount = () => {
      root.innerHTML = `<header class="tb"><span class="brand"><b>Ability Studio</b><span> · Flow</span></span><button type="button" class="navl ers-navhome" data-act="home">All abilities</button>
    <div class="tabs ers-tabs" role="navigation" aria-label="Open abilities"></div>
    <label class="ask"><svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.6 10.6L14 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span class="sr">Search abilities</span><input class="ers-ask" autocomplete="off" spellcheck="false" placeholder="Search abilities…"></label>
    <button type="button" class="btn ghost" data-act="undo" title="Undo (Ctrl+Z)" aria-label="Undo"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 3L2.5 6.5 6 10M3 6.5h6.5a3.5 3.5 0 010 7H7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    <button type="button" class="btn ghost" data-act="classic" title="The older blueprint editor: rules, included abilities and always-on modifiers">Blueprint editor</button>
    <button type="button" class="btn pri" data-act="changes"><span class="lbl">Changes</span><span class="cnt ers-chg">0</span></button></header>
    <main class="ers-view"></main>
    <aside class="insp" aria-label="Rule details" hidden></aside>
    <div class="composer" hidden><div class="c-in"><div class="c-tray" hidden></div>
      <form class="c-bar"><span class="c-ai" aria-hidden="true"><svg viewBox="0 0 20 20" width="18" height="18"><path d="M10 1.5l1.9 5.1 5.1 1.9-5.1 1.9L10 15.5 8.1 10.4 3 8.5l5.1-1.9z" fill="currentColor"/><path d="M16 13l.8 2.2L19 16l-2.2.8L16 19l-.8-2.2L13 16l2.2-.8z" fill="currentColor" opacity=".7"/></svg></span>
      <label class="sr" for="ers-ai">Tell the AI what this ability should do</label><input id="ers-ai" class="ers-ai" autocomplete="off" spellcheck="false" maxlength="4000" placeholder="Tell the AI what this ability should do, or what to change"><button type="submit" class="btn pri ers-aigo">Build</button></form><div class="c-sug"></div></div></div>
    <div class="scrim" data-act="close-drawer"></div><aside class="drawer" aria-label="Panel"></aside>`;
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
          if (palEl) {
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
        if (e.key === "Escape") {
          if (popEl) {
            closePop();
          } else if (drawerKind) {
            closeDrawer();
          } else if (state.draft && !typing) {
            S.discardDraft();
          } else if (state.sel && !typing) {
            S.select(state.sel);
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
        if (e.key === "Enter" && t && t.matches && t.matches("tr[data-act]")) {
          t.click();
        }
      });
      S.on(render);
      render();
    };
  }

  window.erAbilityStudioShell = { install };
})();
