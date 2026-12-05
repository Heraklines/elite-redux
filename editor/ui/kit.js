// Battle Frontier Emerald shared UI kit (progressive enhancement; app code never depends on it).
// 1. One fixed tooltip bubble for every element carrying data-tip="text" (optional
//    data-tip-title="Heading", data-tip-pos="right" for rails, data-tip-when="compact" for
//    rail items whose tip only repeats their visible label). Fixed positioning keeps
//    tooltips from being clipped by scrolling panels; the arrow tracks the anchor.
// 2. .bf-stepper [data-step] buttons step their sibling number input and fire input/change.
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
    let side = el.getAttribute("data-tip-pos") === "right" ? "right" : "top";
    let left;
    let top;
    if (side === "right") {
      left = r.right + GAP;
      top = Math.max(EDGE, Math.min(window.innerHeight - h - EDGE, r.top + r.height / 2 - h / 2));
      t.style.setProperty("--bf-tip-a", `${Math.round(r.top + r.height / 2 - top)}px`);
    } else {
      top = r.top - h - GAP;
      if (top < EDGE) {
        side = "bottom";
        top = r.bottom + GAP;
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

  document.addEventListener("pointerover", e => {
    const el = tipOwner(e.target);
    if (el === owner) {
      return;
    }
    if (el) {
      show(el, 350);
    } else {
      hide();
    }
  });
  document.addEventListener("focusin", e => {
    const el = tipOwner(e.target);
    if (el?.matches(":focus-visible")) {
      show(el, 0);
    }
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide, true);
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
