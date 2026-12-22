(() => {
  const params = new URLSearchParams(location.search);
  const enabled = window.ER_EDITOR_MODE === "community" || params.get("mode") === "community";
  const demo = enabled && params.has("demo");
  const API = "https://er-save-api.heraklines.workers.dev";
  const TOKEN_KEY = "er-community-editor-token";
  const USER_KEY = "er-community-editor-user";
  const DEMO_QUEUE_KEY = "er-community-editor-demo-suggestions";
  const STATUS_META = {
    open: { label: "Pending", className: "pending" },
    approved: { label: "Approved", className: "approved" },
    applied: { label: "Applied", className: "applied" },
    dismissed: { label: "Rejected", className: "rejected" },
    withdrawn: { label: "Withdrawn", className: "withdrawn" },
  };

  let token = demo ? "demo" : localStorage.getItem(TOKEN_KEY) || "";
  let username = demo ? "UmbraKai" : localStorage.getItem(USER_KEY) || "";
  let eligibility = demo
    ? { eligible: true, achievementCount: 96, requiredAchievements: 82, totalAchievements: 164 }
    : null;
  let mineRoot = null;
  let mineItems = [];
  let mineLoaded = false;
  let mineLoading = false;
  let mineError = "";
  let mineFilter = "all";
  let notifDrawerOpen = false;
  let toastDismissedSig = "";
  const REVIEWED_STATUSES = new Set(["approved", "applied", "dismissed"]);
  const seenKey = () => (username ? `er-community-seen-statuses:${username.toLowerCase()}` : "");
  function readSeenMap() {
    const k = seenKey();
    if (!k) return {};
    try {
      const parsed = JSON.parse(localStorage.getItem(k) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  function writeSeenMap(map) {
    const k = seenKey();
    if (k) {
      try {
        localStorage.setItem(k, JSON.stringify(map));
      } catch {
        // ignore storage quota errors
      }
    }
  }
  function reviewedItems() {
    return mineItems
      .filter(item => REVIEWED_STATUSES.has(item.status))
      .sort((a, b) => Number(b.appliedAt || b.reviewedAt || b.createdAt || 0) - Number(a.appliedAt || a.reviewedAt || a.createdAt || 0));
  }
  function unseenReviewedItems() {
    const seen = readSeenMap();
    return reviewedItems().filter(item => seen[item.id] !== item.status);
  }
  function markAllNotifsSeen() {
    const seen = readSeenMap();
    for (const item of reviewedItems()) {
      seen[item.id] = item.status;
    }
    writeSeenMap(seen);
    renderNotifications();
  }
  function renderNotifications() {
    const wrap = $("#community-notif-wrap");
    const btn = $("#community-notif-btn");
    const badge = $("#community-notif-badge");
    const drawer = $("#community-notif-drawer");
    const toast = $("#community-notif-toast");
    if (!wrap || !enabled) return;
    wrap.hidden = !token;
    if (!token) {
      notifDrawerOpen = false;
      if (drawer) drawer.hidden = true;
      if (toast) toast.hidden = true;
      return;
    }
    const reviewed = reviewedItems();
    const unseen = unseenReviewedItems();
    const unseenIds = new Set(unseen.map(i => i.id));
    if (badge) {
      badge.hidden = unseen.length === 0;
      badge.textContent = unseen.length > 99 ? "99+" : String(unseen.length);
    }
    if (btn) {
      btn.classList.toggle("has-unread", unseen.length > 0);
      btn.setAttribute("aria-expanded", String(notifDrawerOpen));
    }
    if (drawer) {
      drawer.hidden = !notifDrawerOpen;
      if (notifDrawerOpen) {
        const rowsHtml = reviewed.length === 0
          ? `<div class="cnotif-empty">No reviewed suggestions yet. When staff approves or applies your proposals, they'll show up here!</div>`
          : reviewed.slice(0, 25).map(item => {
              const st = item.status;
              const pill = st === "applied" ? "✓ Applied" : st === "approved" ? "✓ Approved" : "✕ Rejected";
              const tone = st === "applied" ? "is-applied" : st === "approved" ? "is-approved" : "is-rejected";
              const when = formatDate(item.appliedAt || item.reviewedAt || item.createdAt);
              const title = item.entityLabel || item.entityKey || "Suggestion";
              const isNew = unseenIds.has(item.id);
              return `<button type="button" class="cnotif-row${isNew ? " is-unseen" : ""}" data-cnotif-open="1">
                <span class="cnotif-pill ${tone}">${pill}</span>
                <span class="cnotif-body"><strong>${esc(title)}</strong><small>${esc(when)}</small></span>
                ${isNew ? '<span class="cnotif-dot" aria-label="New"></span>' : ""}
              </button>`;
            }).join("");
        drawer.innerHTML = `
          <div class="cnotif-hd">
            <strong>Suggestion Updates</strong>
            ${unseen.length > 0 ? '<button type="button" class="cnotif-mark" data-cnotif-mark="1">Mark read</button>' : ""}
            <button type="button" class="cnotif-x" data-cnotif-close="1" aria-label="Close">×</button>
          </div>
          <div class="cnotif-list">${rowsHtml}</div>
          <div class="cnotif-ft">
            <button type="button" class="cnotif-all" data-cnotif-open="1">Open My Suggestions →</button>
          </div>`;
      }
    }
    if (toast) {
      const sig = unseen.map(i => `${i.id}:${i.status}`).join("|");
      if (unseen.length > 0 && !notifDrawerOpen && sig !== toastDismissedSig) {
        const approvedCount = unseen.filter(i => i.status === "approved" || i.status === "applied").length;
        const appliedCount = unseen.filter(i => i.status === "applied").length;
        let headline = "";
        if (appliedCount > 0 && appliedCount === unseen.length) {
          headline = appliedCount === 1 ? "Your suggestion is now live in the game!" : `${appliedCount} of your suggestions are now live!`;
        } else if (approvedCount > 0) {
          headline = approvedCount === 1 ? "Your suggestion was approved!" : `${approvedCount} of your suggestions were approved!`;
        } else {
          headline = unseen.length === 1 ? "1 suggestion was reviewed" : `${unseen.length} suggestions were reviewed`;
        }
        const names = unseen.slice(0, 3).map(i => i.entityLabel || i.entityKey || "Suggestion").join(" · ");
        const more = unseen.length > 3 ? ` +${unseen.length - 3} more` : "";
        toast.innerHTML = `
          <div class="cnotif-toast-ico" aria-hidden="true">${approvedCount > 0 ? "✦" : "i"}</div>
          <div class="cnotif-toast-copy">
            <strong>${esc(headline)}</strong>
            <span>${esc(names + more)}</span>
            <div class="cnotif-toast-acts">
              <button type="button" class="cnotif-toast-view" data-cnotif-toast-view="1">View updates</button>
              <button type="button" class="cnotif-toast-dim" data-cnotif-toast-dismiss="1">Dismiss</button>
            </div>
          </div>
          <button type="button" class="cnotif-x" data-cnotif-toast-dismiss="1" aria-label="Dismiss notification">×</button>`;
        toast.hidden = false;
      } else {
        toast.hidden = true;
      }
    }
  }

  const $ = selector => document.querySelector(selector);
  const esc = value =>
    String(value ?? "").replace(
      /[&<>"']/g,
      char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
    );

  function demoMineItems() {
    try {
      const queue = JSON.parse(localStorage.getItem(DEMO_QUEUE_KEY) || "[]");
      return Array.isArray(queue) ? queue.filter(item => item.author === username) : [];
    } catch {
      return [];
    }
  }

  function mineCount(status) {
    return mineItems.filter(item => status === "all" || item.status === status).length;
  }

  function updateMineBadge() {
    const badge = $("#suggestion-nav-count");
    if (!badge || !enabled) {
      return;
    }
    const count = mineItems.length;
    badge.className = count ? "suggestion-count" : "";
    badge.textContent = count ? String(count) : "";
  }

  async function refreshMine(force = false) {
    if (mineLoading || (mineLoaded && !force)) {
      return;
    }
    if (!token) {
      mineItems = [];
      mineLoaded = true;
      mineError = "";
      updateMineBadge();
      drawMine();
      return;
    }
    mineLoading = true;
    mineError = "";
    drawMine();
    try {
      if (demo) {
        mineItems = demoMineItems();
      } else {
        const response = await fetch(`${API}/community/editor-suggestions/mine`, {
          headers: { Authorization: token },
        });
        if (response.status === 401) {
          logout();
          return;
        }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || `Could not load suggestions (${response.status})`);
        }
        mineItems = Array.isArray(data.items) ? data.items : [];
      }
      mineItems.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      mineLoaded = true;
      updateMineBadge();
      renderNotifications();
    } catch (error) {
      mineError = error.message;
    } finally {
      mineLoading = false;
      drawMine();
    }
  }

  function formatDate(value) {
    const date = new Date(Number(value || 0));
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  }

  function describe(item) {
    return window.communitySuggestions?.describe?.(item) || [];
  }

  const STATUS_TONES = { pending: "is-gold", approved: "is-ok", applied: "is-info", rejected: "is-danger" };
  const ARROW =
    '<svg class="sug-arrow-ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h9.5M8.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const dash = value => (value === "-" || value === "" ? "—" : value);

  function diffRowHtml(row) {
    return `<div class="sug-diff-row"><span class="sug-diff-field">${esc(row.label)}</span><span class="sug-chip is-old">${esc(dash(row.before))}</span>${ARROW}<span class="sug-chip is-new">${esc(dash(row.after))}</span></div>`;
  }

  /** Up to three changes inline; any further rows fold into a "Show N more" disclosure. */
  function diffHtml(item) {
    const rows = describe(item).flatMap(group => group.rows);
    if (rows.length === 0) {
      return `<p class="mine-empty-diff">The proposed data is attached to this suggestion.</p>`;
    }
    const shown = rows.slice(0, 3).map(diffRowHtml).join("");
    const rest = rows.slice(3);
    return `<div class="sug-diff mine-diff">${shown}${rest.length > 0 ? `<details class="mine-more"><summary>Show ${rest.length} more change${rest.length === 1 ? "" : "s"}</summary><div class="sug-diff">${rest.map(diffRowHtml).join("")}</div></details>` : ""}</div>`;
  }

  function suggestionCard(item) {
    const meta = STATUS_META[item.status] || { label: item.status || "Unknown", className: "unknown" };
    const groups = describe(item);
    const field = groups[0]?.rows[0]?.label;
    const title = item.entityLabel || item.entityKey || "Suggestion";
    const dates = [
      `Submitted ${formatDate(item.createdAt)}`,
      item.reviewedAt ? `Reviewed ${formatDate(item.reviewedAt)}` : "",
      item.appliedAt ? `Applied ${formatDate(item.appliedAt)}` : "",
    ].filter(Boolean);
    const withdraw =
      item.status === "open"
        ? `<button type="button" class="bf-btn is-sm is-danger mine-withdraw" data-mine-withdraw="${esc(item.id)}">Withdraw</button>`
        : "";
    return `<article class="mine-card"><div class="mine-card-head"><h3>${esc(title)}${field && field !== title ? `<span> · ${esc(field)}</span>` : ""}</h3><span class="bf-badge ${STATUS_TONES[meta.className] || ""} mine-status ${esc(meta.className)}">${esc(meta.label)}</span></div>${diffHtml(item)}<p class="mine-reason${item.reason ? "" : " is-muted"}">${esc(item.reason || "No reasoning supplied.")}</p><div class="mine-card-foot"><span>${esc(dates.join(" · "))}</span>${withdraw}</div></article>`;
  }

  function drawMine() {
    if (!mineRoot?.isConnected) {
      return;
    }
    if (!token) {
      mineRoot.innerHTML = `<section class="mine-suggestions"><div class="bf-empty mine-empty"><img src="./assets/ui/nav-suggestions.webp" alt="" width="40" height="40" /><strong>My Suggestions</strong><span>Log in with your game account to see every suggestion you have submitted and its review status.</span><button type="button" class="bf-btn is-gold" id="mine-login">Log in</button></div></section>`;
      mineRoot.querySelector("#mine-login")?.addEventListener("click", () => $("#community-login-dialog").showModal());
      return;
    }
    const filters = ["all", "open", "approved", "applied", "dismissed", "withdrawn"];
    const visible = mineItems.filter(item => mineFilter === "all" || item.status === mineFilter);
    const accountCopy = demo
      ? `Demo suggestions saved for ${esc(username)} in this browser.`
      : `Only suggestions submitted by the logged-in account ${esc(username)} are shown here.`;
    const filterLabel = (STATUS_META[mineFilter]?.label || mineFilter).toLowerCase();
    const body = mineLoading
      ? `<div class="mine-list">${'<div class="bf-skel mine-skel"></div>'.repeat(3)}</div>`
      : mineError
        ? `<div class="sug-review-error" role="alert">${esc(mineError)}</div>`
        : visible.length > 0
          ? `<div class="mine-list">${visible.map(suggestionCard).join("")}</div>`
          : `<div class="bf-empty mine-empty"><img src="./assets/ui/nav-suggestions.webp" alt="" width="40" height="40" /><strong>No ${mineFilter === "all" ? "" : `${filterLabel} `}suggestions</strong><span>Your submitted suggestions will appear here.</span></div>`;
    mineRoot.innerHTML = `<section class="mine-suggestions"><div class="mine-head"><div><h2>My Suggestions</h2><p>${accountCopy}</p></div><button type="button" class="bf-btn" id="mine-refresh">Refresh</button></div><div class="mine-filters" role="radiogroup" aria-label="Status">${filters
      .map(filter => {
        const meta = filter === "all" ? { label: "All" } : STATUS_META[filter];
        return `<button type="button" class="bf-chip" role="radio" aria-checked="${mineFilter === filter}" aria-pressed="${mineFilter === filter}" data-mine-filter="${filter}">${esc(meta.label)}<span class="bf-chip-n">${mineCount(filter)}</span></button>`;
      })
      .join("")}</div>${body}</section>`;
    mineRoot.querySelector("#mine-refresh")?.addEventListener("click", () => void refreshMine(true));
    mineRoot.querySelectorAll("[data-mine-filter]").forEach(button =>
      button.addEventListener("click", () => {
        mineFilter = button.dataset.mineFilter;
        drawMine();
      }),
    );
    mineRoot
      .querySelectorAll("[data-mine-withdraw]")
      .forEach(button => button.addEventListener("click", () => void withdrawMine(button.dataset.mineWithdraw)));
  }

  async function withdrawMine(id) {
    const item = mineItems.find(entry => entry.id === id);
    if (!item || item.status !== "open") {
      return;
    }
    try {
      if (demo) {
        const queue = JSON.parse(localStorage.getItem(DEMO_QUEUE_KEY) || "[]");
        const queued = queue.find(entry => entry.id === id);
        if (queued) {
          queued.status = "withdrawn";
        }
        localStorage.setItem(DEMO_QUEUE_KEY, JSON.stringify(queue));
      } else {
        const response = await fetch(`${API}/community/editor-suggestions/withdraw`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: token },
          body: JSON.stringify({ id }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || `Could not withdraw suggestion (${response.status})`);
        }
      }
      item.status = "withdrawn";
      drawMine();
    } catch (error) {
      mineError = error.message;
      drawMine();
    }
  }

  function setAccess(message, state = "") {
    const element = $("#community-access");
    if (!element) {
      return;
    }
    element.textContent = message;
    element.dataset.state = state;
  }

  function updateAccount() {
    const button = $("#community-login");
    if (!button) {
      return;
    }
    button.textContent = token ? username : "Log in";
    button.title = token ? `Logged in as ${username}. Click to log out.` : "Log in with your game account";
  }

  function logout() {
    token = "";
    username = "";
    eligibility = null;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    updateAccount();
    renderNotifications();
    setAccess("Log in to make suggestions");
    mineItems = [];
    mineLoaded = true;
    updateMineBadge();
    drawMine();
  }

  async function refreshEligibility() {
    if (demo) {
      setAccess("Eligible: 96 Redux achievements (82 required)", "eligible");
      return;
    }
    if (!token) {
      setAccess("Log in to make suggestions");
      return;
    }
    setAccess("Checking Redux achievements...");
    try {
      const response = await fetch(`${API}/community/editor-suggestions/eligibility`, {
        headers: { Authorization: token },
      });
      if (response.status === 401) {
        logout();
        return;
      }
      eligibility = response.ok ? await response.json() : null;
      if (!eligibility) {
        setAccess("Eligibility unavailable", "error");
        return;
      }
      setAccess(
        eligibility.eligible
          ? `Eligible: ${Number(eligibility.achievementCount).toLocaleString()} Redux achievements (${Number(eligibility.requiredAchievements).toLocaleString()} required)`
          : `${Number(eligibility.achievementCount).toLocaleString()} / ${Number(eligibility.requiredAchievements).toLocaleString()} Redux achievements required`,
        eligibility.eligible ? "eligible" : "locked",
      );
    } catch {
      setAccess("Eligibility unavailable", "error");
    }
  }

  async function login(user, password) {
    const body = new URLSearchParams({ username: user, password });
    const response = await fetch(`${API}/account/login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!response.ok) {
      throw new Error((await response.text()) || "Login failed");
    }
    const data = await response.json();
    token = data.token;
    username = user;
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, username);
    updateAccount();
    await refreshEligibility();
    mineLoaded = false;
    await refreshMine(true);
  }

  function promptReason(summary) {
    const dialog = $("#community-reason-dialog");
    const copy = $("#community-reason-summary");
    const input = $("#community-reason");
    copy.textContent = summary;
    input.value = "";
    dialog.showModal();
    input.focus();
    return new Promise(resolve => {
      const finish = value => {
        dialog.removeEventListener("close", onClose);
        resolve(value);
      };
      const onClose = () => finish(dialog.returnValue === "submit" ? input.value.trim() : null);
      dialog.addEventListener("close", onClose, { once: true });
    });
  }

  function saveDemoDraft(draft) {
    const queue = JSON.parse(localStorage.getItem(DEMO_QUEUE_KEY) || "[]");
    const item = {
      ...draft,
      id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      author: username || "Demo player",
      status: "open",
      createdAt: Date.now(),
      authorSuggestionCount: queue.filter(entry => entry.author === username).length + 1,
      authorAppliedCount: 0,
      authorStats: {
        achievementPoints: 7425,
        sessionsWon: 31,
        ribbons: 184,
        shinySpecies: 126,
        highestDamage: 41872,
        uniqueRelics: 17,
      },
    };
    queue.unshift(item);
    localStorage.setItem(DEMO_QUEUE_KEY, JSON.stringify(queue.slice(0, 30)));
    window.dispatchEvent(new CustomEvent("community-demo-suggestion", { detail: item }));
    return item;
  }

  async function submitDraft(draft, summary) {
    if (!token) {
      $("#community-login-dialog").showModal();
      throw new Error("Log in before submitting this suggestion.");
    }
    if (!eligibility?.eligible) {
      throw new Error("This account is not eligible to submit suggestions yet.");
    }
    const reason = await promptReason(summary);
    if (reason === null) {
      return null;
    }
    const payload = { ...draft, reason };
    if (demo) {
      const saved = saveDemoDraft(payload);
      mineLoaded = false;
      void refreshMine(true);
      return saved;
    }
    const response = await fetch(`${API}/community/editor-suggestions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || data.errors?.join("; ") || `Submission failed (${response.status})`);
    }
    mineLoaded = false;
    void refreshMine(true);
    return data;
  }

  function bindDialogs() {
    $("#community-login")?.addEventListener("click", () => {
      if (token) {
        logout();
      } else {
        $("#community-login-dialog").showModal();
      }
    });
    $("#community-login-form")?.addEventListener("submit", async event => {
      event.preventDefault();
      const status = $("#community-login-status");
      status.textContent = "Logging in...";
      try {
        await login($("#community-username").value.trim(), $("#community-password").value);
        status.textContent = "";
        $("#community-login-dialog").close();
      } catch (error) {
        status.textContent = error.message;
      }
    });
    $("#community-login-cancel")?.addEventListener("click", () => $("#community-login-dialog").close());
    $("#community-reason-cancel")?.addEventListener("click", () => $("#community-reason-dialog").close("cancel"));
    $("#community-notif-btn")?.addEventListener("click", event => {
      event.stopPropagation();
      notifDrawerOpen = !notifDrawerOpen;
      renderNotifications();
    });
    $("#community-notif-drawer")?.addEventListener("click", event => {
      const target = event.target;
      if (target.closest("[data-cnotif-mark]")) {
        markAllNotifsSeen();
      } else if (target.closest("[data-cnotif-close]")) {
        notifDrawerOpen = false;
        renderNotifications();
      } else if (target.closest("[data-cnotif-open]")) {
        markAllNotifsSeen();
        notifDrawerOpen = false;
        renderNotifications();
        document.querySelector('nav.tabs [data-tab="suggestions"]')?.click();
      }
    });
    $("#community-notif-toast")?.addEventListener("click", event => {
      const target = event.target;
      if (target.closest("[data-cnotif-toast-dismiss]")) {
        toastDismissedSig = unseenReviewedItems().map(i => `${i.id}:${i.status}`).join("|");
        markAllNotifsSeen();
      } else if (target.closest("[data-cnotif-toast-view]")) {
        notifDrawerOpen = true;
        renderNotifications();
      }
    });
    document.addEventListener("click", event => {
      if (notifDrawerOpen && !event.target.closest("#community-notif-wrap")) {
        notifDrawerOpen = false;
        renderNotifications();
      }
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && notifDrawerOpen) {
        notifDrawerOpen = false;
        renderNotifications();
      }
    });
    setInterval(() => {
      if (token && !document.hidden) {
        void refreshMine(true);
      }
    }, 180_000);
  }

  function init() {
    if (!enabled) {
      return;
    }
    document.body.classList.add("community-mode");
    document.title = "PKRM Community Editor";
    const heading = document.querySelector("header h1");
    if (heading) {
      heading.textContent = "PKRM Community Editor";
    }
    const suggestionTab = document.querySelector('nav.tabs [data-tab="suggestions"]');
    const suggestionLabel = suggestionTab?.querySelector(".nav-lbl");
    if (suggestionLabel) {
      suggestionLabel.textContent = "My Suggestions";
      suggestionTab.dataset.tipTitle = "My Suggestions";
      suggestionTab.dataset.tip = "Suggestions you sent and their review status.";
    } else if (suggestionTab) {
      suggestionTab.innerHTML = `My Suggestions <span id="suggestion-nav-count"></span>`;
    }
    updateAccount();
    bindDialogs();
    void refreshEligibility();
    void refreshMine();
  }

  window.communityEditorMode = {
    enabled,
    demo,
    init,
    submitDraft,
    renderSuggestions(root) {
      mineRoot = root;
      drawMine();
      void refreshMine();
    },
    username: () => username,
    token: () => token,
    demoQueueKey: DEMO_QUEUE_KEY,
  };
})();
