// Battle Frontier Emerald shared UI kit (progressive enhancement; app code never depends on it).
// 1. One fixed tooltip bubble for every element carrying data-tip="text" (optional
//    data-tip-title="Heading", data-tip-pos="right" for rails or "bottom" to prefer below, data-tip-when="compact" for
//    rail items whose tip only repeats their visible label). Fixed positioning keeps
//    tooltips from being clipped by scrolling panels; the arrow tracks the anchor.
// 2. .bf-stepper [data-step] buttons step their sibling number input and fire input/change.
// 3. Shell motion layer (rail + sub-tab gliders, view transitions, ripple, toast life) below.
(() => {
  const GAP = 8;
  const EDGE = 8;
  let tip = null;
  let owner = null;
  let timer = 0;

  function bubble() {
    if (!tip) {
      tip = document.createElement("div");
      tip.id = "bf-tip";
      tip.setAttribute("role", "tooltip");
      document.body.appendChild(tip);
    }
    return tip;
  }

  function place(el) {
    const t = bubble();
    const title = el.getAttribute("data-tip-title");
    t.textContent = "";
    if (title) {
      const b = document.createElement("b");
      b.textContent = title;
      t.appendChild(b);
    }
    t.appendChild(document.createTextNode(el.getAttribute("data-tip") || ""));
    const r = el.getBoundingClientRect();
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    const pos = el.getAttribute("data-tip-pos");
    let side = pos === "right" || pos === "bottom" ? pos : "top";
    let left;
    let top;
    if (side === "right") {
      left = r.right + GAP;
      top = Math.max(EDGE, Math.min(window.innerHeight - h - EDGE, r.top + r.height / 2 - h / 2));
      t.style.setProperty("--bf-tip-a", `${Math.round(r.top + r.height / 2 - top)}px`);
    } else {
      // Top by default (bottom on request); flips when the preferred side runs off the viewport.
      if (side === "bottom") {
        top = r.bottom + GAP;
        if (top + h > window.innerHeight - EDGE) {
          side = "top";
          top = r.top - h - GAP;
        }
      } else {
        top = r.top - h - GAP;
        if (top < EDGE) {
          side = "bottom";
          top = r.bottom + GAP;
        }
      }
      left = Math.max(EDGE, Math.min(window.innerWidth - w - EDGE, r.left + r.width / 2 - w / 2));
      t.style.setProperty("--bf-tip-a", `${Math.round(r.left + r.width / 2 - left)}px`);
    }
    t.dataset.side = side;
    t.style.left = `${Math.round(left)}px`;
    t.style.top = `${Math.round(top)}px`;
    t.classList.add("is-on");
  }

  function show(el, delay) {
    clearTimeout(timer);
    owner = el;
    timer = setTimeout(() => {
      if (owner === el && el.isConnected) {
        place(el);
      }
    }, delay);
  }

  function hide() {
    clearTimeout(timer);
    owner = null;
    if (tip) {
      tip.classList.remove("is-on");
    }
  }

  /** The element whose tip applies to `target`, or null (no tip, or a compact-only tip while the rail is expanded). */
  function tipOwner(target) {
    const el = target instanceof Element ? target.closest("[data-tip]") : null;
    if (!el?.getAttribute("data-tip")) {
      return null;
    }
    if (el.getAttribute("data-tip-when") === "compact" && !document.body.classList.contains("rail-compact")) {
      return null;
    }
    return el;
  }

  // A press hides the tip and keeps it hidden while the pointer stays on that control, even when the click
  // re-renders it (a fresh element with the same tip), so it never covers the control's own feedback.
  let hushed = null;
  document.addEventListener("pointerover", e => {
    const el = tipOwner(e.target);
    if (hushed !== null) {
      if (el?.getAttribute("data-tip") === hushed) {
        return;
      }
      hushed = null;
    }
    if (el === owner) {
      return;
    }
    if (el) {
      show(el, 350);
    } else {
      hide();
    }
  });
  // data-tip-quiet: a programmatic focus return (e.g. Esc closing a popover) skips the tip once.
  document.addEventListener("focusin", e => {
    const el = tipOwner(e.target);
    if (el?.hasAttribute("data-tip-quiet")) {
      el.removeAttribute("data-tip-quiet");
      return;
    }
    if (el?.matches(":focus-visible")) {
      show(el, 0);
    }
  });
  document.addEventListener("focusout", hide);
  document.addEventListener(
    "pointerdown",
    e => {
      hide();
      hushed = tipOwner(e.target)?.getAttribute("data-tip") ?? null;
    },
    true,
  );
  document.addEventListener("scroll", hide, true);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      hide();
    }
  });

  document.addEventListener("click", e => {
    const btn = e.target instanceof Element ? e.target.closest(".bf-stepper [data-step]") : null;
    const input = btn?.parentElement.querySelector("input[type='number']");
    if (!input || input.disabled || btn.disabled) {
      return;
    }
    if (Number(btn.getAttribute("data-step")) < 0) {
      input.stepDown();
    } else {
      input.stepUp();
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
})();

// 3. Shell motion (GPU-only transform/opacity; nothing runs under prefers-reduced-motion):
//    - .bf-rail-glider: one illuminated tile in the left rail that glides to the active
//      pillar on a spring; the arriving icon answers with a small pop.
//    - .bf-sub-glider: the pillar sub-bar's active pill, which glides between sub-tabs (FLIP:
//      it is placed on the new tab, then slides in from the old tab's centre, never scaled).
//    - View transition: when the pillar or sub-tab changes, the new workspace slides in from
//      the direction of travel (down/up the rail, left/right along the sub-bar) and the
//      header's page title rises in. Re-renders of the same view (typing, selecting a row,
//      the Hub's in-place patches) never re-trigger it: the key is pillar + sub-tab.
//    - Ripple: Undo / Revert / Reset buttons and the header actions answer a press.
//    - Toast: each new #status message restarts its remaining-life hairline and tone pip.
(() => {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => reduce.matches;
  const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
  const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";
  const nav = document.querySelector("nav.tabs");
  const content = document.getElementById("content");
  if (!nav || !content) {
    return;
  }

  // ---- Rail glider ----
  // Shown/hidden with the `hidden` attribute: the observer below watches class changes only,
  // so placing the glider never re-triggers itself.
  const railGlider = document.createElement("span");
  railGlider.className = "bf-rail-glider";
  railGlider.setAttribute("aria-hidden", "true");
  railGlider.hidden = true;
  nav.appendChild(railGlider);
  // Before anything else renders: active rail / sub-bar buttons go transparent over gliders.
  document.documentElement.classList.add("bf-gliders");
  let railY = null;
  function placeRail() {
    const btn = nav.querySelector("button.pillar-btn.pillar-active") || nav.querySelector("button.pillar-btn.active");
    railGlider.hidden = !btn?.offsetParent;
    if (railGlider.hidden) {
      return;
    }
    const y = btn.offsetTop;
    railGlider.style.width = `${btn.offsetWidth}px`;
    railGlider.style.height = `${btn.offsetHeight}px`;
    railGlider.style.transform = `translate(${btn.offsetLeft}px, ${y}px)`;
    if (railY !== null && railY !== y && !calm()) {
      btn
        .querySelector(".nav-ico")
        ?.animate([{ transform: "scale(1)" }, { transform: "scale(1.14)", offset: 0.45 }, { transform: "scale(1)" }], {
          duration: 420,
          delay: 120,
          easing: SPRING,
        });
    }
    railY = y;
  }

  // ---- Sub-bar glider ----
  let subMemo = null;
  function placeSub() {
    const seg = content.querySelector(":scope > .pillar-subbar .pillar-seg");
    const btn = seg?.querySelector("[data-sub-tab][aria-selected='true']");
    if (!btn) {
      // Single-view pillars show a static plaque; coming back to a switcher fades its glider in.
      subMemo &&= { pillar: null };
      return;
    }
    let g = seg.querySelector(":scope > .bf-sub-glider");
    if (!g) {
      g = document.createElement("span");
      g.className = "bf-sub-glider";
      g.setAttribute("aria-hidden", "true");
      seg.appendChild(g);
    }
    const x = btn.offsetLeft;
    const w = btn.offsetWidth;
    g.style.width = `${w}px`;
    g.style.transform = `translateX(${x}px)`;
    const pillar = seg.getAttribute("aria-label");
    if (subMemo && !calm()) {
      if (subMemo.pillar === pillar && subMemo.tab !== btn.dataset.subTab) {
        // Travel at the new width (never scaled: a squashed plate warps its 1px border and radius),
        // starting centred on the old tab. While it travels the inactive tabs drop their outlines
        // and the new label inks in late (CSS), so nothing doubles up under the moving plate.
        const x0 = subMemo.x + (subMemo.w - w) / 2;
        seg.classList.add("is-gliding");
        g.animate(
          [
            { transform: `translateX(${x0}px)`, opacity: 0.7 },
            { transform: `translateX(${x}px)`, opacity: 1 },
          ],
          {
            duration: 340,
            easing: EASE_OUT,
          },
        ).finished.then(
          () => seg.classList.remove("is-gliding"),
          () => seg.classList.remove("is-gliding"),
        );
      } else if (subMemo.pillar !== pillar) {
        g.animate(
          [
            { opacity: 0, transform: `translateX(${x}px) scale(0.92)` },
            { opacity: 1, transform: `translateX(${x}px)` },
          ],
          {
            duration: 260,
            delay: 60,
            easing: EASE_OUT,
            fill: "backwards",
          },
        );
      }
    }
    subMemo = { pillar, tab: btn.dataset.subTab, x, w };
  }

  // ---- View transition ----
  let viewKey = null;
  let viewPillar = -1;
  let viewSub = -1;
  const rise = (el, from, opts) =>
    el.animate(
      [
        { opacity: 0, transform: from },
        { opacity: 1, transform: "none" },
      ],
      { easing: EASE_OUT, fill: "backwards", ...opts },
    );
  function viewTransition() {
    const pIdx = [...nav.querySelectorAll("button.pillar-btn")].findIndex(b => b.classList.contains("pillar-active"));
    const subs = [...content.querySelectorAll(":scope > .pillar-subbar [data-sub-tab]")];
    const sIdx = subs.findIndex(b => b.getAttribute("aria-selected") === "true");
    const key = `${pIdx}:${subs[sIdx]?.dataset.subTab || ""}`;
    if (key === viewKey) {
      return;
    }
    const first = viewKey === null;
    const samePillar = pIdx === viewPillar;
    const dir = (samePillar ? Math.sign(sIdx - viewSub) : Math.sign(pIdx - viewPillar)) || 1;
    viewKey = key;
    viewPillar = pIdx;
    viewSub = sIdx;
    if (first || calm()) {
      return;
    }
    const from = samePillar ? `translateX(${dir * 18}px)` : `translateY(${dir * 14}px)`;
    for (const el of content.children) {
      if (!el.classList.contains("pillar-subbar")) {
        rise(el, from, { duration: 280 });
      }
    }
    if (!samePillar) {
      const bar = content.querySelector(":scope > .pillar-subbar");
      [...(bar?.children || [])].forEach((el, i) => rise(el, "translateY(-4px)", { duration: 240, delay: i * 22 }));
      const title = document.getElementById("pillar-crumb-text");
      if (title) {
        rise(title, `translateY(${dir * 6}px)`, { duration: 300 });
      }
    }
  }

  let queued = false;
  function sync() {
    if (queued) {
      return;
    }
    queued = true;
    queueMicrotask(() => {
      queued = false;
      placeRail();
      placeSub();
      viewTransition();
    });
  }
  new MutationObserver(sync).observe(nav, { subtree: true, attributes: true, attributeFilter: ["class"] });
  new MutationObserver(sync).observe(content, { childList: true });
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", sync);
  // The rail width animates when it collapses: re-measure once it settles.
  document.body.addEventListener("transitionend", e => {
    if (e.target === document.body) {
      sync();
    }
  });
  sync();
  // Transitions switch on after the first placement, so the glider never flies in from 0,0.
  requestAnimationFrame(() => requestAnimationFrame(() => nav.classList.add("is-live")));

  // ---- Press ripple ----
  const RIPPLE =
    "#undo, #save, #deploy, #staff-auth-btn, button[class*='revert'], button[class*='reset'], [data-ripple]";
  document.addEventListener("pointerdown", e => {
    const btn = e.target instanceof Element ? e.target.closest(RIPPLE) : null;
    if (!btn || btn.disabled || calm() || e.button !== 0) {
      return;
    }
    const r = btn.getBoundingClientRect();
    const d = Math.hypot(r.width, r.height) * 2;
    const host = document.createElement("span");
    host.className = "bf-ripple-host";
    host.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${getComputedStyle(btn).borderRadius}`;
    const dot = document.createElement("span");
    dot.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    host.appendChild(dot);
    document.body.appendChild(host);
    dot
      .animate(
        [
          { opacity: 0.9, transform: "scale(0.06)" },
          { opacity: 0, transform: "scale(1)" },
        ],
        {
          duration: 620,
          easing: EASE_OUT,
        },
      )
      .finished.then(() => host.remove());
  });

  // ---- Toast: restart the life hairline + tone pip for every new message ----
  const status = document.getElementById("status");
  if (status) {
    new MutationObserver(() => {
      for (const a of status.getAnimations({ subtree: true })) {
        if (a.animationName === "bf-toast-life" || a.animationName === "bf-pop") {
          a.cancel();
          a.play();
        }
      }
    }).observe(status, { childList: true });
  }
})();
