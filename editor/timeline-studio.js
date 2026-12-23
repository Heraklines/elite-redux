/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Mode & Run Timeline Studio (Option A) — `window.erTimelineStudio`.
//
// Three lenses over one draft of er-mode-timeline-overrides.json:
//   ① Run Timeline  — multi-track wave canvas (ghost / rival schedules, cadence, windows)
//   ② Curve Lab     — level / EXP / BST / ramp curves with draggable target handles
//   ③ Mode Matrix   — which rule applies in which mode, with the pacing rule editors
// plus a shared Wave Inspector drawer and the ✧ AI Timeline Forger (POST /generate-timeline).
//
// Every number comes from the pure core (`ErTimelineCore`, editor/timeline-core.js). Balance,
// trainer-cadence and custom-trainer values are read and written ONLY through
// window.erAppBridge.{balance,trainerFreq,ctrConfig}, so those edits land in the tabs that own
// them (one Save, one set of dirty badges). This file owns only the overrides draft.
// =============================================================================

(() => {
  // ---- Small utilities ------------------------------------------------------
  const core = () => window.ErTimelineCore;
  const ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ESC_MAP[ch]);
  const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
  const sameJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const isObj = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
  const round1 = value => Math.round(value * 10) / 10;
  const num = (value, digits = 1) => {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) {
      return "—";
    }
    const n = Number(value);
    return Number.isInteger(n) ? String(n) : n.toFixed(digits);
  };
  const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  const roman = n => ROMAN[n - 1] || String(n);
  const stageShort = stage => (stage === "RIVAL" ? "R1" : String(stage).replace("RIVAL_", "R"));
  const stageLabel = stage => (stage === "RIVAL" ? "Rival 1" : `Rival ${String(stage).replace("RIVAL_", "")}`);
  const tipAttr = text => (text ? ` data-tip="${esc(text)}"` : "");

  const DIFFS = [
    { key: "youngster", chip: "Y", label: "Youngster" },
    { key: "ace", chip: "A", label: "Ace" },
    { key: "elite", chip: "E", label: "Elite" },
    { key: "hell", chip: "H", label: "Hell" },
  ];
  const DIFF_LABEL = { youngster: "Youngster", ace: "Ace", elite: "Elite", hell: "Hell", mystery: "Mystery" };
  const PACE_LABEL = { normal: "Normal", sprint: "Sprint" };
  const LENSES = [
    ["run", "① Run Timeline"],
    ["curve", "② Curve Lab"],
    ["matrix", "③ Mode Matrix"],
  ];
  const TF_FIELDS = ["trainerCadence", "factoryTeamPct"];
  const CTR_FIELDS = ["windowSize", "windowChancePct"];
  const AI_FILES = ["mode-timeline-overrides", "balance-tuning", "trainer-tuning", "custom-trainers-config"];
  const FILE_LABELS = {
    "mode-timeline-overrides": "Mode & Run Timeline",
    "balance-tuning": "Game & Balance",
    "trainer-tuning": "Trainer tuning",
    "custom-trainers-config": "Custom trainer windows",
  };
  /** Balance knobs a Daily Run reads immediately (F7): Daily plays Normal pacing at its default difficulty. */
  const DAILY_READ_KEYS = [
    "vanilla.level.waveSlope",
    "vanilla.level.quadDivisor",
    "vanilla.level.bossMult",
    "er.elite.bstCaps",
    "er.elite.bstBossHeadroom",
    "er.elite.legendFromWave",
    "er.trainer.waveProgressionSpan",
    "er.trainer.megaMinWaveNonHell",
    "er.items.wardStoneFromWave",
    "er.rewards.tierEquivalentWaves",
  ];
  /** Used when the app's knob registry (erAppBridge.knob) is unavailable; mirrors editor/data/balance-knobs.json. */
  const KNOB_FALLBACK = {
    "vanilla.level.waveSlope": { label: "Enemy level: linear divisor", min: 0.5, max: 10 },
    "vanilla.level.quadDivisor": { label: "Enemy level: quadratic divisor", min: 5, max: 100 },
    "vanilla.level.bossMult": { label: "Boss level multiplier", min: 1, max: 3 },
    "er.elite.bstCaps": { label: "Elite trainer BST cap ladder", min: 1, max: 800 },
    "er.hell.bstCaps": { label: "Hell spawn BST cap ladder", min: 1, max: 800 },
    "er.elite.bstBossHeadroom": { label: "Boss BST headroom", min: 0, max: 200 },
    "er.elite.legendFromWave": { label: "Elite legendaries from wave", min: 0, max: 200 },
    "er.trainer.waveProgressionSpan": { label: "Trainer strength ramp span", min: 50, max: 500 },
    "er.trainer.megaMinWaveNonHell": { label: "Trainer megas from wave (Ace/Elite)", min: 0, max: 200 },
    "er.items.wardStoneFromWave": { label: "Ward Stones from wave", min: 1, max: 500 },
    "er.rewards.tierEquivalentWaves": { label: "Equivalent waves per reward tier", min: 1, max: 200 },
    "er.rewards.hellTrainingCache": { label: "Hell Training Cache candy", min: 0, max: 50 },
    "er.rewards.hellTrainingPresenceRequired": { label: "Training Cache presence", min: 1, max: 50 },
  };
  const AI_PRESETS = [
    {
      label: "Sprint Hell: a ghost every chapter after W50",
      prompt: "Sprint Hell: a ghost in every chapter after W50",
    },
    { label: "Classic gyms every 40 waves", prompt: "Gyms every 40 waves in Classic, keep rivals" },
    { label: "Ease Elite at W40–60", prompt: "Elite too hard at W40–60, keep W100 at 600" },
    { label: "Hell: no early ghosts, 2× rivals", prompt: "Hell: no ghosts before W100, double the rivals" },
    { label: "Elite trainer every 10 waves", prompt: "Elite trainer every 10 waves" },
  ];
  const CURVES = [
    { key: "enemy", label: "Enemy Lv", cls: "c-enemy" },
    { key: "boss", label: "Boss Lv", cls: "c-boss" },
    { key: "exp", label: "EXP cap", cls: "c-exp" },
    { key: "bstElite", label: "BST Elite", cls: "c-bste" },
    { key: "bstHell", label: "BST Hell", cls: "c-bsth" },
    { key: "move", label: "Move %", cls: "c-move" },
    { key: "hcap", label: "Handicap", cls: "c-hcap" },
    { key: "tier", label: "Tier", cls: "c-tier" },
    { key: "str", label: "Strength", cls: "c-str" },
  ];
  const MINOR_CURVES = ["move", "hcap", "tier", "str"];
  const FIGHT_KINDS = new Set(["fixed", "gym", "rival", "ghost", "forced-trainer"]);
  const KIND_META = {
    final: { glyph: "★", label: "Final boss" },
    fixed: { glyph: "◆", label: "Story battle" },
    gym: { glyph: "●", label: "Gym leader" },
    boss: { glyph: "▣", label: "Boss wave" },
    rival: { glyph: "◇", label: "Extra rival" },
    ghost: { glyph: "✦", label: "Ghost trainer" },
    "forced-trainer": { glyph: "▮", label: "Forced trainer" },
    wild: { glyph: "·", label: "Wild (biome roll)" },
  };
  const REASON_SHORT = {
    exact: "exact",
    taken: "taken",
    E_FIXED_WAVE: "fixed",
    E_BOSS_WAVE: "boss",
    E_GYM_WAVE: "gym",
    E_X1_WAVE: "x1",
    W_CHAPTER_START: "ch-start",
    E_RIVAL_NEAR_FIXED: "near story",
    E_GHOST_RIVAL_SAME: "clash",
    E_WAVE_ONE: "W1",
    E_FINAL_WAVE: "final",
    E_WAVE_RANGE: "range",
  };
  const MATRIX_ROWS = [
    ["classic", "normal"],
    ["classic", "sprint"],
    ["challenge", "normal"],
    ["challenge", "sprint"],
    ["fun", "normal"],
    ["fun", "sprint"],
    ["coop", "normal"],
    ["llm", "normal"],
    ["daily", "normal"],
    ["endless", "normal"],
    ["splicedEndless", "normal"],
    ["showdown", "normal"],
  ];

  // ---- State ----------------------------------------------------------------
  const state = {
    initialized: false,
    catalog: null,
    aiEndpoint: "",
    telemetryUrl: "",
    callbacks: {},
    getCustomEncounters: () => [],
    getCustomTrainers: () => [],
    /** The live file as loaded (meta included: Daily deferral chip). */
    liveFile: { schema: 1 },
    /** Normalised live payload (no meta). */
    live: { schema: 1 },
    /** Normalised draft payload (no meta). */
    draft: { schema: 1 },
    lens: "run",
    mode: "classic",
    pacing: "normal",
    difficulty: "hell",
    seed: "A",
    axis: "run",
    compare: false,
    zoom: 20,
    winStart: 51,
    cursor: { wave: 63, pacing: "normal" },
    drawerOpen: true,
    drawerTab: "wave",
    history: [],
    future: [],
    touched: { bal: new Set(), tf: new Set(), ctr: new Set() },
    mirror: null,
    lanePop: null,
    flash: null,
    suppressClickUntil: 0,
    telemetry: { status: "idle", data: null, window: "", simulated: false, error: "" },
    curve: {
      show: {
        enemy: true,
        boss: true,
        exp: true,
        bstElite: true,
        bstHell: false,
        move: false,
        hcap: false,
        tier: false,
        str: false,
      },
      axis: "run",
      pace: "",
      preview: null,
      drag: null,
      frozen: null,
      size: { w: 760, h: 300 },
      scale: null,
      cache: null,
    },
    ai: {
      open: false,
      prompt: "",
      busy: false,
      status: "",
      error: "",
      history: [],
      proposal: null,
      refusal: null,
      clarify: null,
      scope: "focus",
      checked: {},
    },
  };

  let mountRoot = null;
  let rafQueued = false;
  let chartObserver = null;
  let flashTimer = 0;
  let keyListenerBound = false;

  // ---- Bridge (contract C2) -------------------------------------------------
  const bridge = () => window.erAppBridge || null;
  const balApi = () => bridge()?.balance || null;
  const tfApi = () => bridge()?.trainerFreq || null;
  const ctrApi = () => bridge()?.ctrConfig || null;
  const editKeys = () => core().TIMELINE_EDITABLE_BALANCE_KEYS;

  function safeCall(fn, fallback) {
    try {
      const value = fn();
      return value === undefined ? fallback : value;
    } catch (err) {
      console.error("[timeline-studio] bridge call failed", err);
      return fallback;
    }
  }
  const balGet = key => safeCall(() => balApi()?.get?.(key), undefined);
  const balBase = key => safeCall(() => balApi()?.baseline?.(key), undefined);
  const tfGet = diff => safeCall(() => tfApi()?.get?.(diff), null);
  const tfBase = diff => safeCall(() => tfApi()?.baseline?.(diff), null);
  const ctrGet = () => safeCall(() => ctrApi()?.get?.(), null);
  const ctrBase = () => safeCall(() => ctrApi()?.baseline?.(), null);

  function tfAll(getter) {
    const out = {};
    for (const diff of ["youngster", "ace", "elite", "hell"]) {
      const value = getter(diff);
      if (isObj(value)) {
        out[diff] = clone(value);
      }
    }
    return out;
  }

  function knobsNow() {
    return core().knobsFromSources({ balance: balGet, trainerFrequency: tfAll(tfGet), ctrConfig: ctrGet() });
  }

  function knobsSaved() {
    return core().knobsFromSources({ balance: balBase, trainerFrequency: tfAll(tfBase), ctrConfig: ctrBase() });
  }

  function knobMeta(key) {
    const fromApp = safeCall(() => bridge()?.knob?.(key), null);
    return { ...(KNOB_FALLBACK[key] || {}), ...(fromApp || {}) };
  }

  function balanceValues() {
    const out = {};
    for (const key of editKeys()) {
      const value = balGet(key);
      out[key] = value === undefined ? null : clone(value);
    }
    return out;
  }

  function cadenceDefault(diff) {
    return state.catalog?.trainerFrequencyDefaults?.trainerCadence?.[diff] ?? core().DEFAULT_TRAINER_CADENCE[diff];
  }

  // ---- Model ----------------------------------------------------------------
  let memo = { key: "", value: null };

  function invalidate() {
    memo = { key: "", value: null };
  }

  function applyPreview(knobs) {
    const pv = state.curve.preview;
    if (!pv) {
      return knobs;
    }
    const C = core();
    const out = clone(knobs);
    if (pv.handle === "lvl100" || pv.handle === "lvl200") {
      const l100 = pv.handle === "lvl100" ? pv.value : C.enemyLevelBase(100, knobs);
      const l200 = pv.handle === "lvl200" ? pv.value : C.enemyLevelBase(200, knobs);
      const sol = C.solveLevelCurve(l100, l200);
      out.waveSlope = sol.waveSlope;
      out.quadDivisor = sol.quadDivisor;
    } else if (pv.handle === "bst") {
      const field = pv.key === "er.hell.bstCaps" ? "hellBstCaps" : "eliteBstCaps";
      if (out[field][pv.row]) {
        out[field][pv.row][1] = pv.value;
      }
    }
    return out;
  }

  function ctxFor(mode = state.mode, pacing = state.pacing, difficulty = state.difficulty) {
    return { mode, pacing: core().effectivePacing(mode, pacing), difficulty, seedB: state.seed === "B" };
  }

  function model() {
    const C = core();
    const knobsRaw = knobsNow();
    const knobs = applyPreview(knobsRaw);
    const knobsBase = knobsSaved();
    const key = JSON.stringify([state.draft, state.live, knobs, knobsBase]);
    if (memo.key !== key) {
      const r = C.resolveTimeline(state.draft);
      const rLive = C.resolveTimeline(state.live);
      const validation = C.validateTimelineCollisions(r, knobs, { baseline: rLive, baselineKnobs: knobsBase });
      memo = { key, value: { r, rLive, knobs, knobsRaw, knobsBase, validation } };
    }
    const v = memo.value;
    const ctx = ctxFor();
    const ui = uiIssues(v, ctx);
    const issues = [...v.validation.issues, ...ui];
    const count = (sev, onlyNew) => issues.filter(i => i.severity === sev && (!onlyNew || !i.baseline)).length;
    return {
      ...v,
      ctx,
      issues,
      newErrors: count("error", true),
      newWarnings: count("warning", true),
      newInfos: count("info", true),
      baselineCount: issues.filter(i => i.baseline && i.severity !== "info").length,
      final: C.finalWaveFor(ctx.mode, ctx.pacing),
    };
  }

  function customEncounters() {
    const list = safeCall(() => state.getCustomEncounters(), []);
    return (Array.isArray(list) ? list : []).filter(
      e => isObj(e) && e.enabled !== false && isObj(e.waveRange) && Number.isFinite(Number(e.waveRange.min)),
    );
  }

  function customTrainers() {
    const list = safeCall(() => state.getCustomTrainers(), []);
    return (Array.isArray(list) ? list : []).filter(t => isObj(t));
  }

  function uiIssues(v, ctx) {
    const C = core();
    const out = [];
    const dailyChanged = DAILY_READ_KEYS.filter(key => !sameJson(balGet(key), balBase(key)));
    if (dailyChanged.length > 0) {
      out.push({
        code: "W_DAILY_IMMEDIATE",
        severity: "warning",
        message: `${C.TIMELINE_ISSUE_DOCS.W_DAILY_IMMEDIATE} (${dailyChanged.map(k => knobMeta(k).label || k).join(", ")})`,
      });
    }
    if (ctx.pacing === "sprint") {
      for (const diff of ["elite", "hell"]) {
        if (v.knobs.trainerCadence[diff] !== v.knobsBase.trainerCadence[diff]) {
          out.push({
            code: "I_SPRINT_IGNORES_CADENCE",
            severity: "info",
            pacing: "sprint",
            difficulty: diff,
            message: `${DIFF_LABEL[diff]} cadence edited: ${C.TIMELINE_ISSUE_DOCS.I_SPRINT_IGNORES_CADENCE}`,
          });
        }
      }
    }
    const sprintMax = v.r.pacing.sprint.mysteryEncounterMaxWave;
    for (const enc of customEncounters()) {
      const min = Number(enc.waveRange.min);
      const max = Number(enc.waveRange.max ?? min);
      if (min > sprintMax) {
        out.push({
          code: "I_CUSTOM_ME_SPRINT_UNREACHABLE",
          severity: "info",
          pacing: "sprint",
          message: `"${enc.title || enc.slug || "Custom encounter"}" (W${min}–${max}) sits above the Sprint ME max W${sprintMax}.`,
        });
      }
    }
    return out;
  }

  // ---- View geometry ----------------------------------------------------------
  const effPacing = () => core().effectivePacing(state.mode, state.pacing);
  const compareOn = () => state.compare && core().sprintCapable(state.mode);
  const isEndless = (mode = state.mode) => mode === "endless" || mode === "splicedEndless";

  function maxWaveFor(pacing) {
    if (isEndless()) {
      return 500;
    }
    return core().finalWaveFor(state.mode, core().effectivePacing(state.mode, pacing));
  }

  function domainMax() {
    if (compareOn()) {
      return 200;
    }
    return maxWaveFor(effPacing());
  }

  function zoomOptions() {
    if (isEndless()) {
      return [25, 50, 100];
    }
    if (state.mode === "daily") {
      return [10, 25, 50];
    }
    if (state.mode === "showdown") {
      return [1];
    }
    return [10, 20, 40];
  }

  function defaultZoom() {
    if (isEndless()) {
      return 100;
    }
    if (state.mode === "daily") {
      return 50;
    }
    if (state.mode === "showdown") {
      return 1;
    }
    return 20;
  }

  const windowSize = () => Math.max(1, Math.min(state.zoom, domainMax()));

  function chapterLen() {
    if (compareOn()) {
      return 10;
    }
    if (isEndless()) {
      return 50;
    }
    return core().checkpointInterval(effPacing());
  }

  /** Axis units ("columns") a wave of `lanePacing` occupies. Compare mode runs on the Progression axis. */
  function units(wave, lanePacing) {
    if (compareOn() && lanePacing === "sprint") {
      return [2 * wave - 1, 2 * wave];
    }
    return [wave, wave];
  }

  function visibleWaves(lanePacing) {
    const s = state.winStart;
    const e = s + windowSize() - 1;
    const max = maxWaveFor(lanePacing);
    const out = [];
    const [from, to] = compareOn() && lanePacing === "sprint" ? [Math.ceil(s / 2), Math.ceil(e / 2)] : [s, e];
    for (let w = Math.max(1, from); w <= Math.min(to, max); w++) {
      out.push(w);
    }
    return out;
  }

  function clampWindow() {
    const D = domainMax();
    const n = windowSize();
    state.winStart = clamp(Math.round(state.winStart), 1, Math.max(1, D - n + 1));
  }

  function normalizeView() {
    const C = core();
    if (!C.TIMELINE_MODES.includes(state.mode)) {
      state.mode = "classic";
    }
    if (!C.sprintCapable(state.mode)) {
      state.pacing = "normal";
      state.compare = false;
    }
    if (!zoomOptions().includes(state.zoom)) {
      state.zoom = defaultZoom();
    }
    if (compareOn()) {
      state.axis = "prog";
    }
    const cp = compareOn() ? state.cursor.pacing : effPacing();
    state.cursor = { wave: clamp(state.cursor.wave, 1, maxWaveFor(cp)), pacing: cp };
    clampWindow();
  }

  function ensureCursorVisible() {
    const [a, b] = units(state.cursor.wave, state.cursor.pacing);
    const n = windowSize();
    if (a < state.winStart) {
      state.winStart = a;
    } else if (b > state.winStart + n - 1) {
      state.winStart = b - n + 1;
    }
    clampWindow();
  }

  function centerOnCursor() {
    const [a] = units(state.cursor.wave, state.cursor.pacing);
    state.winStart = a - Math.floor(windowSize() / 2);
    clampWindow();
  }

  function setCursor(wave, pacing) {
    const p = compareOn() ? pacing || state.cursor.pacing : effPacing();
    state.cursor = { wave: clamp(Math.round(wave), 1, maxWaveFor(p)), pacing: p };
    ensureCursorVisible();
  }

  /** Keep the cursor on the same progression depth when the pacing/mode changes. */
  function remapCursor(prevPacing) {
    const C = core();
    const pw = C.progressionWave(state.cursor.wave, prevPacing);
    const next = effPacing();
    const scale = C.TIMELINE_DEFAULTS.locked.progressionScale[next];
    state.cursor = { wave: clamp(Math.ceil(pw / scale), 1, maxWaveFor(next)), pacing: next };
    if (!zoomOptions().includes(state.zoom)) {
      state.zoom = defaultZoom();
    }
    centerOnCursor();
  }

  function canEdit(pacing) {
    const C = core();
    if (!C.isClassicFamily(state.mode)) {
      return {
        ok: false,
        reason:
          "Ghost and extra-rival schedules only run in Classic-family modes (Classic, Challenge, Fun, Co-op, LLM).",
      };
    }
    if (state.difficulty !== "elite" && state.difficulty !== "hell") {
      return {
        ok: false,
        reason: "Ace and Youngster stay pure vanilla (#345): they have no ghost or extra-rival schedule.",
      };
    }
    if (pacing === "sprint" && !C.sprintCapable(state.mode)) {
      return { ok: false, reason: "This mode never runs Sprint pacing." };
    }
    if (windowSize() > 20) {
      return { ok: false, reason: "Zoom in to 10 or 20 waves to edit schedules." };
    }
    return { ok: true, reason: "" };
  }

  // ---- Change plumbing --------------------------------------------------------
  function emitChange() {
    try {
      document.dispatchEvent(new CustomEvent("er:timeline-change", { detail: { pacing: livePacing() } }));
    } catch (err) {
      console.error("[timeline-studio] change event failed", err);
    }
  }

  function bridgeSnapshot() {
    const bal = {};
    for (const key of editKeys()) {
      const value = balGet(key);
      bal[key] = value === undefined ? null : clone(value);
    }
    return {
      bal,
      tf: { elite: clone(tfGet("elite") || {}), hell: clone(tfGet("hell") || {}) },
      ctr: clone(ctrGet() || {}),
    };
  }

  /** Push `target` bridge values wherever they differ from `from`. */
  function applyBridge(target, from) {
    let ok = true;
    for (const key of Object.keys(target.bal)) {
      if (!sameJson(target.bal[key], from.bal[key]) && target.bal[key] !== null) {
        ok = safeCall(() => balApi()?.set?.(key, clone(target.bal[key])), false) !== false && ok;
      }
    }
    for (const diff of ["elite", "hell"]) {
      for (const field of TF_FIELDS) {
        const a = target.tf[diff]?.[field];
        if (!sameJson(a, from.tf[diff]?.[field])) {
          ok = safeCall(() => tfApi()?.set?.(diff, field, a ?? null), false) !== false && ok;
        }
      }
    }
    for (const field of CTR_FIELDS) {
      const a = target.ctr?.[field];
      if (a !== undefined && !sameJson(a, from.ctr?.[field])) {
        ok = safeCall(() => ctrApi()?.set?.(field, a), false) !== false && ok;
      }
    }
    return ok;
  }

  function noteTouched(before, after) {
    for (const key of Object.keys(after.bal)) {
      if (!sameJson(before.bal[key], after.bal[key])) {
        state.touched.bal.add(key);
      }
    }
    for (const diff of ["elite", "hell"]) {
      if (!sameJson(before.tf[diff], after.tf[diff])) {
        state.touched.tf.add(diff);
      }
    }
    for (const field of CTR_FIELDS) {
      if (!sameJson(before.ctr?.[field], after.ctr?.[field])) {
        state.touched.ctr.add(field);
      }
    }
  }

  function changed() {
    invalidate();
    emitChange();
    try {
      state.callbacks.onChange?.();
    } catch (err) {
      console.error("[timeline-studio] onChange failed", err);
    }
    renderNow();
  }

  /**
   * One undoable step. `mutate` edits state.draft and/or calls bridge setters; returning false (or
   * throwing) rolls everything back. The draft is shape-checked before it is accepted.
   */
  function commit(label, mutate) {
    if (!state.initialized || !core()) {
      return false;
    }
    const C = core();
    const before = { draft: clone(state.draft), bridge: bridgeSnapshot() };
    let result;
    try {
      result = mutate();
    } catch (err) {
      result = false;
      flash(err?.message || String(err), "bad");
    }
    if (result !== false) {
      const check = C.validateTimelineOverridesDelta(state.draft);
      if (!check.ok) {
        flash(`Not applied: ${check.error}`, "bad");
        result = false;
      }
    }
    if (result === false) {
      state.draft = before.draft;
      applyBridge(before.bridge, bridgeSnapshot());
      invalidate();
      renderNow();
      return false;
    }
    state.draft = C.normalizeTimelineOverrides(state.draft);
    const after = { draft: clone(state.draft), bridge: bridgeSnapshot() };
    if (sameJson(before, after)) {
      renderNow();
      return false;
    }
    noteTouched(before.bridge, after.bridge);
    state.history.push({ label, before, after });
    if (state.history.length > 150) {
      state.history.shift();
    }
    state.future = [];
    changed();
    return true;
  }

  function undo() {
    const entry = state.history.pop();
    if (!entry) {
      return;
    }
    state.draft = clone(entry.before.draft);
    applyBridge(entry.before.bridge, bridgeSnapshot());
    state.future.push(entry);
    flash(`Undid: ${entry.label}`, "ok");
    changed();
  }

  function redo() {
    const entry = state.future.pop();
    if (!entry) {
      return;
    }
    state.draft = clone(entry.after.draft);
    applyBridge(entry.after.bridge, bridgeSnapshot());
    state.history.push(entry);
    flash(`Redid: ${entry.label}`, "ok");
    changed();
  }

  function resetAll() {
    const ok = commit("Reset timeline to saved", () => {
      state.draft = clone(state.live);
      for (const key of state.touched.bal) {
        const base = balBase(key);
        if (base !== undefined) {
          balApi()?.set?.(key, clone(base));
        }
      }
      for (const diff of state.touched.tf) {
        const base = tfBase(diff) || {};
        for (const field of TF_FIELDS) {
          tfApi()?.set?.(diff, field, base[field] ?? null);
        }
      }
      const cbase = ctrBase() || {};
      for (const field of state.touched.ctr) {
        if (cbase[field] !== undefined) {
          ctrApi()?.set?.(field, cbase[field]);
        }
      }
    });
    if (ok) {
      flash("Timeline reset to the saved rules (Undo brings the draft back).", "ok");
      renderNow();
    }
  }

  function setDraftPath(path, value) {
    let node = state.draft;
    for (let i = 0; i < path.length - 1; i++) {
      if (!isObj(node[path[i]])) {
        node[path[i]] = {};
      }
      node = node[path[i]];
    }
    const last = path.at(-1);
    if (value === null || value === undefined) {
      delete node[last];
    } else {
      node[last] = clone(value);
    }
  }

  function flash(text, tone = "ok") {
    state.flash = { text: String(text), tone, at: Date.now() };
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      state.flash = null;
      mountRoot?.querySelector(".tl-toast")?.remove();
    }, 5200);
  }

  // ---- Schedule edits -----------------------------------------------------------
  const ghostPath = (pacing, diff) => ["schedules", "ghostWaves", pacing, diff];
  const rivalPath = (pacing, diff) => ["schedules", "extraRivals", pacing, diff];

  function guardEdit(pacing) {
    const edit = canEdit(pacing);
    if (!edit.ok) {
      flash(edit.reason, "warn");
      renderNow();
    }
    return edit.ok;
  }

  function toggleGhost(wave, pacing) {
    if (!guardEdit(pacing)) {
      return false;
    }
    const C = core();
    const m = model();
    const diff = state.difficulty;
    const list = C.ghostWavesFor(m.r, pacing, diff).slice();
    setCursor(wave, pacing);
    if (list.includes(wave)) {
      return commit(`Remove ghost W${wave} (${PACE_LABEL[pacing]} · ${DIFF_LABEL[diff]})`, () =>
        setDraftPath(
          ghostPath(pacing, diff),
          list.filter(w => w !== wave),
        ),
      );
    }
    const err = C.waveLegality(wave, "ghost", pacing, diff, m.r).find(i => i.severity === "error");
    if (err) {
      flash(`No ghost on W${wave}: ${err.message}`, "bad");
      renderNow();
      return false;
    }
    if (list.length >= C.TIMELINE_RANGES.ghostCount[pacing]) {
      flash(`At most ${C.TIMELINE_RANGES.ghostCount[pacing]} ${PACE_LABEL[pacing]} ghost waves.`, "bad");
      renderNow();
      return false;
    }
    return commit(`Add ghost W${wave} (${PACE_LABEL[pacing]} · ${DIFF_LABEL[diff]})`, () =>
      setDraftPath(
        ghostPath(pacing, diff),
        [...list, wave].sort((a, b) => a - b),
      ),
    );
  }

  function moveGhost(from, to, pacing) {
    if (!guardEdit(pacing) || from === to) {
      return false;
    }
    const C = core();
    const m = model();
    const diff = state.difficulty;
    const list = C.ghostWavesFor(m.r, pacing, diff).filter(w => w !== from);
    if (list.includes(to)) {
      flash(`W${to} already has a ghost.`, "bad");
      renderNow();
      return false;
    }
    const err = C.waveLegality(to, "ghost", pacing, diff, m.r).find(i => i.severity === "error");
    if (err) {
      flash(`Can't move the ghost to W${to}: ${err.message}`, "bad");
      renderNow();
      return false;
    }
    setCursor(to, pacing);
    return commit(`Move ghost W${from} → W${to}`, () =>
      setDraftPath(
        ghostPath(pacing, diff),
        [...list, to].sort((a, b) => a - b),
      ),
    );
  }

  function inferStage(wave, pacing, r) {
    const seq = core()
      .rivalSequence(r, pacing, state.difficulty)
      .filter(e => e.wave < wave);
    return seq.length > 0 ? seq.at(-1).stage : "RIVAL";
  }

  function toggleRival(wave, pacing) {
    if (!guardEdit(pacing)) {
      return false;
    }
    const C = core();
    const m = model();
    const diff = state.difficulty;
    const list = clone(C.extraRivalsFor(m.r, pacing, diff));
    setCursor(wave, pacing);
    if (list.some(e => e.wave === wave)) {
      return commit(`Remove rival W${wave} (${PACE_LABEL[pacing]} · ${DIFF_LABEL[diff]})`, () =>
        setDraftPath(
          rivalPath(pacing, diff),
          list.filter(e => e.wave !== wave),
        ),
      );
    }
    if (C.CANONICAL_RIVALS[pacing].some(e => e.wave === wave)) {
      flash(`W${wave} is a canonical story rival — locked.`, "warn");
      renderNow();
      return false;
    }
    const err = C.waveLegality(wave, "rival", pacing, diff, m.r).find(i => i.severity === "error");
    if (err) {
      flash(`No rival on W${wave}: ${err.message}`, "bad");
      renderNow();
      return false;
    }
    if (list.length >= C.TIMELINE_RANGES.rivalCount[pacing]) {
      flash(`At most ${C.TIMELINE_RANGES.rivalCount[pacing]} ${PACE_LABEL[pacing]} extra rivals.`, "bad");
      renderNow();
      return false;
    }
    const stage = inferStage(wave, pacing, m.r);
    return commit(`Add rival W${wave} ${stageLabel(stage)} (${PACE_LABEL[pacing]} · ${DIFF_LABEL[diff]})`, () =>
      setDraftPath(
        rivalPath(pacing, diff),
        [...list, { wave, stage }].sort((a, b) => a.wave - b.wave),
      ),
    );
  }

  function setRivalStage(wave, pacing, stage) {
    if (!guardEdit(pacing)) {
      return false;
    }
    const C = core();
    const m = model();
    const diff = state.difficulty;
    const list = clone(C.extraRivalsFor(m.r, pacing, diff));
    const entry = list.find(e => e.wave === wave);
    if (!entry || !C.RIVAL_STAGES.includes(stage)) {
      return false;
    }
    entry.stage = stage;
    return commit(`Rival W${wave} → ${stageLabel(stage)}`, () => setDraftPath(rivalPath(pacing, diff), list));
  }

  function cycleRivalStage(wave, pacing) {
    const C = core();
    const entry = C.extraRivalsFor(model().r, pacing, state.difficulty).find(e => e.wave === wave);
    if (!entry) {
      return false;
    }
    const stages = C.RIVAL_STAGES;
    return setRivalStage(wave, pacing, stages[(stages.indexOf(entry.stage) + 1) % stages.length]);
  }

  // ---- Mirror → Sprint (§1.5) ---------------------------------------------------
  const exactP = (normalWaves, sprintWaves) => sprintWaves.filter(sw => normalWaves.includes(2 * sw)).length;

  function startMirror(kind) {
    const C = core();
    const diff = state.difficulty;
    if (diff !== "elite" && diff !== "hell") {
      flash("Mirror works on the Elite and Hell schedules.", "warn");
      renderNow();
      return;
    }
    const m = model();
    const extras = C.extraRivalsFor(m.r, "normal", diff);
    const source = kind === "ghost" ? C.ghostWavesFor(m.r, "normal", diff) : extras.map(e => e.wave);
    const res = C.mirrorToSprint(source, kind, diff, m.r);
    const cap = kind === "ghost" ? C.TIMELINE_RANGES.ghostCount.sprint : C.TIMELINE_RANGES.rivalCount.sprint;
    let list;
    if (kind === "ghost") {
      list = res.waves.slice(0, cap);
    } else {
      const stageOf = new Map(extras.map(e => [e.wave, e.stage]));
      list = res.moves
        .filter(mv => mv.to !== null)
        .map(mv => ({ wave: mv.to, stage: stageOf.get(mv.from) || "RIVAL" }))
        .sort((a, b) => a.wave - b.wave)
        .slice(0, cap);
    }
    const overCap = (kind === "ghost" ? res.waves.length : res.moves.filter(mv => mv.to !== null).length) - list.length;
    const path = kind === "ghost" ? ghostPath("sprint", diff) : rivalPath("sprint", diff);
    const candDraft = clone(state.draft);
    let node = candDraft;
    for (let i = 0; i < path.length - 1; i++) {
      node[path[i]] = isObj(node[path[i]]) ? node[path[i]] : {};
      node = node[path[i]];
    }
    node[path.at(-1)] = clone(list);
    const candR = C.resolveTimeline(candDraft);
    const candV = C.validateTimelineCollisions(candR, m.knobs, { baseline: m.rLive, baselineKnobs: m.knobsBase });
    const currentSprint =
      kind === "ghost" ? C.ghostWavesFor(m.r, "sprint", diff) : C.extraRivalsFor(m.r, "sprint", diff).map(e => e.wave);
    const listWaves = kind === "ghost" ? list : list.map(e => e.wave);
    state.mirror = {
      kind,
      diff,
      list,
      moves: res.moves,
      overCap,
      newIssues: candV.newErrors + candV.newWarnings - (m.validation.newErrors + m.validation.newWarnings),
      newErrorsAfter: candV.newErrors,
      parityBefore: exactP(source, currentSprint),
      parityAfter: exactP(source, listWaves),
      countBefore: currentSprint.length,
      countAfter: listWaves.length,
    };
    renderNow();
  }

  function applyMirror() {
    const mi = state.mirror;
    if (!mi) {
      return;
    }
    const path = mi.kind === "ghost" ? ghostPath("sprint", mi.diff) : rivalPath("sprint", mi.diff);
    state.mirror = null;
    if (
      commit(`Mirror ${mi.kind === "ghost" ? "ghosts" : "rivals"} → Sprint (${DIFF_LABEL[mi.diff]})`, () =>
        setDraftPath(path, mi.list),
      )
    ) {
      flash(
        `Sprint ${mi.kind === "ghost" ? "ghost" : "rival"} schedule mirrored from Normal. Undo is available.`,
        "ok",
      );
      renderNow();
    }
  }

  // ---- Balance / trainer / custom-trainer edits (bridge setters only) --------
  function bridgeMissing(api, what) {
    if (!api?.set) {
      flash(`${what} is not reachable from this editor build (erAppBridge).`, "bad");
      renderNow();
      return true;
    }
    return false;
  }

  function setBal(key, value, label) {
    const api = balApi();
    if (bridgeMissing(api, "Game & Balance")) {
      return false;
    }
    const meta = knobMeta(key);
    return commit(label || `Set ${meta.label || key}`, () => {
      if (api.set(key, clone(value)) === false) {
        throw new Error(`${meta.label || key}: value rejected by the Game & Balance rules.`);
      }
    });
  }

  function setBalMany(entries, label) {
    const api = balApi();
    if (bridgeMissing(api, "Game & Balance")) {
      return false;
    }
    return commit(label, () => {
      for (const [key, value] of entries) {
        if (api.set(key, clone(value)) === false) {
          throw new Error(`${knobMeta(key).label || key}: value rejected by the Game & Balance rules.`);
        }
      }
    });
  }

  function setCadence(diff, value) {
    const api = tfApi();
    if (bridgeMissing(api, "Trainer tuning")) {
      return false;
    }
    return commit(
      value === null ? `Revert ${DIFF_LABEL[diff]} cadence` : `${DIFF_LABEL[diff]} cadence → ${value}`,
      () => {
        if (api.set(diff, "trainerCadence", value) === false) {
          throw new Error(`${DIFF_LABEL[diff]} cadence ${value}: rejected by the trainer-tuning rules.`);
        }
      },
    );
  }

  function currentCadence(diff) {
    const cur = tfGet(diff)?.trainerCadence;
    return typeof cur === "number" && cur >= 1 ? Math.floor(cur) : cadenceDefault(diff);
  }

  function savedCadence(diff) {
    const base = tfBase(diff)?.trainerCadence;
    return typeof base === "number" && base >= 1 ? Math.floor(base) : cadenceDefault(diff);
  }

  function setCtr(field, value) {
    const api = ctrApi();
    if (bridgeMissing(api, "Custom trainer config")) {
      return false;
    }
    const label = field === "windowSize" ? "Custom-trainer window size" : "Custom-trainer window chance";
    return commit(`${label} → ${value}`, () => {
      if (api.set(field, value) === false) {
        throw new Error(`${label} ${value}: rejected by the Custom Trainers rules.`);
      }
    });
  }

  function editLadder(key, row, col, raw) {
    const C = core();
    const field = key === "er.hell.bstCaps" ? "hellBstCaps" : "eliteBstCaps";
    const pairs = clone(knobsNow()[field]);
    if (!pairs[row] || !Number.isFinite(raw)) {
      return false;
    }
    const meta = knobMeta(key);
    const v = Math.round(raw);
    const lo = row > 0 ? pairs[row - 1][col] + 1 : col === 0 ? 1 : Number(meta.min ?? 1);
    const hi = row < pairs.length - 1 ? pairs[row + 1][col] - 1 : col === 0 ? 200 : Number(meta.max ?? 800);
    const next = clamp(v, lo, hi);
    if (next !== v) {
      flash(
        `Clamped to ${next} so the ${field === "hellBstCaps" ? "Hell" : "Elite"} ladder keeps rising (${lo}–${hi}).`,
        "warn",
      );
    }
    pairs[row][col] = next;
    void C;
    return setBal(key, pairs, `${field === "hellBstCaps" ? "Hell" : "Elite"} BST ladder row ${row + 1}`);
  }

  function editLevelTarget(which, value) {
    const C = core();
    if (!Number.isFinite(value) || value <= 1) {
      flash("Enter a level above 1.", "bad");
      renderNow();
      return false;
    }
    const k = knobsNow();
    const l100 = which === 100 ? value : C.enemyLevelBase(100, k);
    const l200 = which === 200 ? value : C.enemyLevelBase(200, k);
    const sol = C.solveLevelCurve(l100, l200);
    if (!sol.feasible) {
      flash(
        `W100 ${num(l100)} and W200 ${num(l200)} can't both be hit (W200 must exceed 2×W100 − 1 = ${num(2 * l100 - 1)}). Clamped to slope ${sol.waveSlope} · divisor ${sol.quadDivisor}.`,
        "warn",
      );
    }
    return setBalMany(
      [
        ["vanilla.level.waveSlope", sol.waveSlope],
        ["vanilla.level.quadDivisor", sol.quadDivisor],
      ],
      `Level curve: W${which} enemy level → ${num(value)}`,
    );
  }

  // ---- Telemetry ------------------------------------------------------------------
  const TELE_WINDOWS = [
    ["currentPatch", "Current patch"],
    ["last7Days", "Last 7 days"],
    ["last30Days", "Last 30 days"],
    ["previousPatch", "Previous patch"],
  ];

  function loadTelemetry() {
    if (!state.telemetryUrl || state.telemetry.status === "loading") {
      return;
    }
    state.telemetry.status = "loading";
    fetch(state.telemetryUrl, { cache: "no-store" })
      .then(res => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.json();
      })
      .then(data => {
        state.telemetry.data = isObj(data) ? data : null;
        state.telemetry.status = "ready";
        const windows = state.telemetry.data?.windows || {};
        state.telemetry.window = TELE_WINDOWS.map(([k]) => k).find(k => windows[k]) || "currentPatch";
        if (isVisible()) {
          renderNow();
        }
      })
      .catch(err => {
        state.telemetry.status = "error";
        state.telemetry.error = err?.message || String(err);
        if (isVisible()) {
          renderNow();
        }
      });
  }

  function teleWindow() {
    const windows = state.telemetry.data?.windows;
    return isObj(windows) ? windows[state.telemetry.window] || null : null;
  }

  function teleBands(pacing) {
    const win = teleWindow();
    if (!win || !Array.isArray(win.wipeHotspots)) {
      return [];
    }
    return win.wipeHotspots
      .filter(h => h && h.difficulty === state.difficulty)
      .map(h =>
        pacing === "sprint"
          ? { ...h, a: Math.ceil(h.waveStart / 2), b: Math.ceil(h.waveEnd / 2) }
          : { ...h, a: h.waveStart, b: h.waveEnd },
      );
  }

  function teleDifficultyRow() {
    const win = teleWindow();
    return Array.isArray(win?.difficulties)
      ? win.difficulties.find(d => d.difficulty === state.difficulty) || null
      : null;
  }

  /** §6.3 heuristic pressure per chapter (labelled "Simulated · not player data"). */
  function pressureByChapter(ctx, r, knobs) {
    const C = core();
    const pacing = ctx.pacing;
    const final = isEndless(ctx.mode) ? 500 : C.finalWaveFor(ctx.mode, pacing);
    const chLen = C.checkpointInterval(pacing);
    const capped = ctx.difficulty === "elite" || ctx.difficulty === "hell" || ctx.difficulty === "mystery";
    const ladder = ctx.difficulty === "elite" ? knobs.eliteBstCaps : knobs.hellBstCaps;
    const out = [];
    let prevCap = null;
    for (let c = 0; c * chLen < final; c++) {
      const a = c * chLen + 1;
      const b = Math.min(final, (c + 1) * chLen);
      let fights = 0;
      for (let w = a; w <= b; w++) {
        if (FIGHT_KINDS.has(C.battleKindAt(w, ctx, r, knobs))) {
          fights++;
        }
      }
      let cap = 0;
      if (capped) {
        const raw = C.bstCapAt(C.progressionWave(b, pacing), ctx.difficulty, false, knobs);
        cap = raw ?? (ladder.length > 0 ? ladder.at(-1)[1] : 600) + 60;
      }
      const dCap = prevCap === null ? 0 : Math.max(0, cap - prevCap);
      prevCap = cap;
      const dw = C.difficultyWave(b, ctx.mode, pacing);
      const band = C.bossLevelBand(dw, knobs, C.isWaveFinal(b, ctx.mode, pacing));
      const exp = C.playerExpCap(b, ctx.mode, pacing);
      const p = 0.4 * (fights / chLen) + 0.3 * (dCap / 60) + 0.3 * (Math.max(0, band[1] - exp) / 10);
      out.push({ a, b, p: Math.round(p * 100) / 100 });
    }
    return out;
  }

  // ---- AI Forger (contract C4) ------------------------------------------------------
  function currentHashes() {
    const C = core();
    return {
      "mode-timeline-overrides": C.hashCanonical(C.normalizeTimelineOverrides(state.draft)),
      "balance-tuning": C.hashCanonical(balanceValues()),
      "trainer-tuning": C.hashCanonical(tfAll(tfGet)),
      "custom-trainers-config": C.hashCanonical(ctrGet() || {}),
    };
  }

  function telemetrySummary() {
    const win = teleWindow();
    if (!win) {
      return;
    }
    return {
      window: state.telemetry.window,
      label: win.label || state.telemetry.window,
      summary: win.summary || null,
      difficulties: Array.isArray(win.difficulties) ? win.difficulties : [],
      wipeHotspots: Array.isArray(win.wipeHotspots) ? win.wipeHotspots : [],
    };
  }

  function aiContext(m) {
    const focus = { mode: state.mode, pacing: m.ctx.pacing, difficulty: state.difficulty };
    if (state.ai.scope === "wave") {
      focus.wave = state.cursor.wave;
    }
    const context = {
      focus,
      overrides: core().normalizeTimelineOverrides(state.draft),
      knobs: m.knobsRaw,
      balanceValues: balanceValues(),
      trainerFrequency: tfAll(tfGet),
      customTrainersConfig: ctrGet() || {},
      baseHashes: currentHashes(),
    };
    const telemetry = telemetrySummary();
    if (telemetry) {
      context.telemetry = telemetry;
    }
    return context;
  }

  function hunkAllowed(h) {
    const C = core();
    if (!isObj(h) || !AI_FILES.includes(h.file) || !Array.isArray(h.path) || h.path.length === 0) {
      return false;
    }
    if (h.path.some(seg => typeof seg !== "string" || seg === "")) {
      return false;
    }
    switch (h.file) {
      case "mode-timeline-overrides":
        return ["schedules", "pacing", "difficulty"].includes(h.path[0]);
      case "balance-tuning":
        return h.path.length === 1 && C.TIMELINE_EDITABLE_BALANCE_KEYS.includes(h.path[0]);
      case "trainer-tuning":
        return (
          h.path.length === 3
          && h.path[0] === "frequency"
          && (h.path[1] === "elite" || h.path[1] === "hell")
          && TF_FIELDS.includes(h.path[2])
        );
      case "custom-trainers-config":
        return h.path.length === 1 && CTR_FIELDS.includes(h.path[0]);
      default:
        return false;
    }
  }

  function hunkStale(h, proposal, hashes) {
    const base = proposal.baseHashes?.[h.file];
    return typeof base === "string" && base !== hashes[h.file];
  }

  function prepareProposal(evt) {
    const hunks = (Array.isArray(evt.hunks) ? evt.hunks : [])
      .filter(isObj)
      .map((h, i) => ({ ...h, id: String(h.id ?? `h${i + 1}`) }));
    const proposal = { ...evt, hunks, dependsOn: isObj(evt.dependsOn) ? evt.dependsOn : {} };
    const hashes = currentHashes();
    const checked = {};
    for (const h of hunks) {
      checked[h.id] = !proposal.blocked && hunkAllowed(h) && !hunkStale(h, proposal, hashes);
    }
    state.ai.checked = checked;
    return proposal;
  }

  function depsOf(proposal, id) {
    const deps = proposal.dependsOn?.[id];
    return Array.isArray(deps) ? deps.map(String) : [];
  }

  function setHunkChecked(id, on) {
    const p = state.ai.proposal;
    if (!p) {
      return;
    }
    const visit = (hid, value, seen) => {
      if (seen.has(hid)) {
        return;
      }
      seen.add(hid);
      state.ai.checked[hid] = value;
      if (value) {
        for (const dep of depsOf(p, hid)) {
          visit(dep, true, seen);
        }
      } else {
        for (const h of p.hunks) {
          if (depsOf(p, h.id).includes(hid)) {
            visit(h.id, false, seen);
          }
        }
      }
    };
    visit(id, on, new Set());
  }

  function orderHunks(selected, proposal) {
    const byId = new Map(selected.map(h => [h.id, h]));
    const out = [];
    const seen = new Set();
    const visit = h => {
      if (seen.has(h.id)) {
        return;
      }
      seen.add(h.id);
      for (const dep of depsOf(proposal, h.id)) {
        if (byId.has(dep)) {
          visit(byId.get(dep));
        }
      }
      out.push(h);
    };
    for (const h of selected) {
      visit(h);
    }
    return out;
  }

  /** Worker deepMerge semantics: objects merge, lists replace, null deletes (resets to shipped). */
  function deepMergeInto(target, patch) {
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) {
        delete target[key];
      } else if (isObj(value) && isObj(target[key])) {
        deepMergeInto(target[key], value);
      } else if (isObj(value)) {
        target[key] = {};
        deepMergeInto(target[key], value);
      } else {
        target[key] = clone(value);
      }
    }
    return target;
  }

  function applyHunk(h) {
    switch (h.file) {
      case "mode-timeline-overrides": {
        const existing = getPath(state.draft, h.path);
        if (isObj(h.after) && isObj(existing)) {
          setDraftPath(h.path, deepMergeInto(existing, h.after));
        } else if (isObj(h.after)) {
          setDraftPath(h.path, deepMergeInto({}, h.after));
        } else {
          setDraftPath(h.path, h.after);
        }
        return true;
      }
      case "balance-tuning":
        return balApi()?.set?.(h.path[0], clone(h.after)) !== false && Boolean(balApi()?.set);
      case "trainer-tuning":
        return tfApi()?.set?.(h.path[1], h.path[2], h.after ?? null) !== false && Boolean(tfApi()?.set);
      case "custom-trainers-config":
        return ctrApi()?.set?.(h.path[0], h.after) !== false && Boolean(ctrApi()?.set);
      default:
        return false;
    }
  }

  function applyProposal() {
    const p = state.ai.proposal;
    if (!p || p.blocked) {
      return;
    }
    const hashes = currentHashes();
    const usable = h => state.ai.checked[h.id] && hunkAllowed(h) && !hunkStale(h, p, hashes);
    const selected = p.hunks.filter(usable);
    if (selected.length === 0) {
      flash("Select at least one current (non-stale) change to apply.", "warn");
      renderNow();
      return;
    }
    const missing = selected.find(h => depsOf(p, h.id).some(dep => !selected.some(s => s.id === dep)));
    if (missing) {
      flash(
        `Change ${missing.id} depends on ${depsOf(p, missing.id).join(", ")}, which is not selected or is stale.`,
        "bad",
      );
      renderNow();
      return;
    }
    const ordered = orderHunks(selected, p);
    const ok = commit(`✧ AI: ${p.title || "timeline proposal"}`, () => {
      for (const h of ordered) {
        if (!applyHunk(h)) {
          throw new Error(
            `${h.id} (${hunkPathLabel(h)}) was rejected by ${FILE_LABELS[h.file]} validation; nothing applied.`,
          );
        }
      }
    });
    if (ok) {
      state.ai.proposal = null;
      state.ai.checked = {};
      flash(
        `Applied ${ordered.length} AI change${ordered.length === 1 ? "" : "s"} to the draft. Review, then Save. Undo is available.`,
        "ok",
      );
      state.drawerTab = state.lens === "curve" ? "handles" : state.lens === "matrix" ? "rules" : "wave";
      renderNow();
    }
  }

  function pushAiHistory(prompt, assistant) {
    state.ai.history = [
      ...state.ai.history,
      { role: "user", content: prompt },
      { role: "assistant", content: assistant },
    ].slice(-12);
  }

  async function runForge(promptText) {
    const prompt = String(promptText ?? state.ai.prompt ?? "").trim();
    if (state.ai.busy) {
      return;
    }
    if (!prompt) {
      state.ai.error = "Describe the timeline or difficulty change you want.";
      renderNow();
      return;
    }
    if (!state.aiEndpoint) {
      state.ai.error = "AI Forger endpoint is not configured in this editor environment.";
      renderNow();
      return;
    }
    const m = model();
    Object.assign(state.ai, {
      busy: true,
      error: "",
      status: "Connecting to the Timeline Forger…",
      refusal: null,
      clarify: null,
      prompt,
    });
    renderNow();
    let proposal = null;
    let clarify = null;
    let refusal = null;
    try {
      const res = await fetch(`${state.aiEndpoint.replace(/\/$/, "")}/generate-timeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...window.erAiHeaders?.() },
        body: JSON.stringify({ prompt, conversationHistory: state.ai.history.slice(), context: aiContext(m) }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `AI service returned HTTP ${res.status}`);
      }
      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error("Streaming response unavailable");
      }
      const decoder = new TextDecoder();
      let buf = "";
      const handle = line => {
        const trimmed = line.trim();
        if (!trimmed) {
          return;
        }
        let evt;
        try {
          evt = JSON.parse(trimmed);
        } catch {
          return;
        }
        if (evt.type === "status" && evt.message) {
          state.ai.status = String(evt.message);
          const el = document.getElementById("tl-ai-status-txt");
          if (el) {
            el.textContent = state.ai.status;
          }
        } else if (evt.type === "clarify") {
          clarify = {
            question: String(evt.question || ""),
            options: Array.isArray(evt.options) ? evt.options.map(String) : [],
          };
        } else if (evt.type === "proposal") {
          if (!(clarify && (!Array.isArray(evt.hunks) || evt.hunks.length === 0))) {
            proposal = evt;
          }
        } else if (evt.type === "refusal") {
          refusal = {
            message: String(evt.message || "That change is locked."),
            alternatives: Array.isArray(evt.alternatives) ? evt.alternatives.map(String) : [],
          };
        } else if (evt.type === "error") {
          throw new Error(evt.message || "AI generation failed");
        }
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          handle(line);
        }
      }
      handle(buf + decoder.decode());
      if (proposal) {
        state.ai.proposal = prepareProposal(proposal);
        pushAiHistory(
          prompt,
          JSON.stringify({
            title: proposal.title || "",
            rationale: proposal.rationale || "",
            hunks: state.ai.proposal.hunks.map(h => ({ id: h.id, file: h.file, path: h.path, after: h.after })),
          }),
        );
      } else if (clarify) {
        state.ai.clarify = clarify;
        pushAiHistory(prompt, `Clarifying question: ${clarify.question}`);
      } else if (refusal) {
        state.ai.refusal = refusal;
        pushAiHistory(prompt, `Refused: ${refusal.message}`);
      } else {
        throw new Error("AI stream ended without a proposal");
      }
      state.ai.prompt = "";
      state.drawerOpen = true;
      state.drawerTab = "ai";
    } catch (err) {
      state.ai.error = err?.message || String(err);
    } finally {
      state.ai.busy = false;
      state.ai.status = "";
      renderNow();
    }
  }

  // ---- Formatting helpers -------------------------------------------------------------
  function fmtVal(value) {
    if (value === null || value === undefined) {
      return "shipped default";
    }
    if (Array.isArray(value)) {
      if (value.length === 0) {
        return "none";
      }
      if (value.every(v => typeof v === "number")) {
        return value.join(", ");
      }
      if (value.every(v => Array.isArray(v) && v.length === 2)) {
        return value.map(([a, b]) => `≤P${a}: ${b}`).join(" · ");
      }
      if (value.every(v => isObj(v) && "wave" in v && "stage" in v)) {
        return value.map(v => `W${v.wave} ${stageShort(v.stage)}`).join(", ");
      }
      if (value.every(v => isObj(v) && "belowProgressionWave" in v)) {
        return value.map(v => `<P${v.belowProgressionWave}: −${v.levels}`).join(" · ");
      }
      return JSON.stringify(value);
    }
    if (isObj(value)) {
      return Object.entries(value)
        .map(([k, v]) => `${k}: ${isObj(v) || Array.isArray(v) ? fmtVal(v) : v}`)
        .join(" · ");
    }
    if (typeof value === "number") {
      return num(value, 3).replace(/\.?0+$/, m => (m.includes(".") ? "" : m));
    }
    return String(value);
  }

  function overridePathLabel(path) {
    const [root, a, b, c] = path;
    if (root === "schedules") {
      const what = a === "ghostWaves" ? "Ghost waves" : a === "extraRivals" ? "Extra rivals" : a;
      return [what, PACE_LABEL[b] || b, DIFF_LABEL[c] || c].filter(Boolean).join(" · ");
    }
    if (root === "pacing") {
      if (a === "earlyMovePowerStartPct") {
        return "Early move power start %";
      }
      const names = {
        mysteryEncounterMaxWave: "ME max wave",
        mysteryEncounterTarget: "ME target",
        finaleRoutingStartWave: "Finale routing start",
        gymInterval: "Gym interval",
        earlyMovePowerCapWave: "Early move power cap wave",
        sprintVoucherCredit: "Sprint voucher add-on",
      };
      return [names[b] || b || "Pacing", PACE_LABEL[a] || a, c].filter(Boolean).join(" · ");
    }
    if (root === "difficulty") {
      return a === "hellLevelHandicap"
        ? "Hell level handicap"
        : a === "youngsterInnateUnlockLevels"
          ? "Youngster innate unlocks"
          : a;
    }
    return path.join(" · ");
  }

  function hunkPathLabel(h) {
    switch (h.file) {
      case "mode-timeline-overrides":
        return overridePathLabel(h.path);
      case "balance-tuning":
        return knobMeta(h.path[0]).label || h.path[0];
      case "trainer-tuning":
        return `${h.path[2] === "trainerCadence" ? "Forced-trainer cadence" : "Factory team %"} · ${DIFF_LABEL[h.path[1]] || h.path[1]}`;
      case "custom-trainers-config":
        return h.path[0] === "windowSize" ? "Custom-trainer window size" : "Custom-trainer window chance %";
      default:
        return (h.path || []).join(" · ");
    }
  }

  function issueWhere(i) {
    return [
      i.pacing ? PACE_LABEL[i.pacing] : "",
      i.difficulty ? DIFF_LABEL[i.difficulty] : "",
      i.wave ? `W${i.wave}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }

  const sevGlyph = sev => (sev === "error" ? "✕" : sev === "warning" ? "⚠" : "ℹ");

  function deltaBadge(after, before, digits = 1, { invert = false } = {}) {
    if (!Number.isFinite(after) || !Number.isFinite(before)) {
      if (after === before || (after == null && before == null)) {
        return "";
      }
      return `<span class="tl-delta is-flat" data-tip="Saved: ${esc(before ?? "none")}">≠</span>`;
    }
    const d = after - before;
    if (Math.abs(d) < 0.05) {
      return "";
    }
    const up = d > 0;
    const harder = invert ? !up : up;
    return `<span class="tl-delta ${harder ? "is-up" : "is-down"}" data-tip="Saved: ${esc(num(before, digits))}">${up ? "▲" : "▼"}${esc(num(Math.abs(d), digits))}</span>`;
  }

  // ---- Rendering: shell --------------------------------------------------------------
  function isVisible() {
    if (!mountRoot) {
      return false;
    }
    const el = mountRoot.querySelector?.(":scope > .tl-root");
    if (!el || !el.isConnected) {
      return false;
    }
    const tab = safeCall(() => bridge()?.activeTab?.(), "timeline");
    return tab === "timeline" || tab === undefined || tab === null;
  }

  function captureUi() {
    const keep = { scroll: {}, focus: null };
    if (!mountRoot?.querySelectorAll) {
      return keep;
    }
    for (const el of mountRoot.querySelectorAll("[data-tl-scroll]")) {
      keep.scroll[el.getAttribute("data-tl-scroll")] = el.scrollTop;
    }
    const active = document.activeElement;
    if (active && mountRoot.contains(active) && active.getAttribute?.("data-tl-focus")) {
      keep.focus = {
        key: active.getAttribute("data-tl-focus"),
        start: typeof active.selectionStart === "number" ? active.selectionStart : null,
        end: typeof active.selectionEnd === "number" ? active.selectionEnd : null,
      };
    }
    return keep;
  }

  function restoreUi(keep) {
    for (const [key, top] of Object.entries(keep.scroll)) {
      const el = mountRoot.querySelector(`[data-tl-scroll="${key}"]`);
      if (el) {
        el.scrollTop = top;
      }
    }
    if (keep.focus) {
      const el = mountRoot.querySelector(`[data-tl-focus="${CSS.escape(keep.focus.key)}"]`);
      if (el && !el.disabled) {
        el.focus({ preventScroll: true });
        if (keep.focus.start !== null && typeof el.setSelectionRange === "function") {
          try {
            el.setSelectionRange(keep.focus.start, keep.focus.end);
          } catch {
            // number inputs reject selection ranges
          }
        }
      }
    }
  }

  function scheduleRender() {
    if (rafQueued) {
      return;
    }
    rafQueued = true;
    requestAnimationFrame(() => {
      rafQueued = false;
      renderNow();
    });
  }

  function renderNow() {
    if (!mountRoot) {
      return;
    }
    if (!core()) {
      mountRoot.innerHTML =
        '<div class="tl-root"><div class="tl-fatal">The timeline engine (timeline-core.js) did not load, so the Mode &amp; Run Timeline cannot be shown.</div></div>';
      return;
    }
    if (!state.initialized) {
      mountRoot.innerHTML =
        '<div class="tl-root"><div class="tl-fatal">Loading the Mode &amp; Run Timeline…</div></div>';
      return;
    }
    const keep = captureUi();
    let html;
    try {
      normalizeView();
      html = rootHtml(model());
    } catch (err) {
      console.error("[timeline-studio] render failed", err);
      html = `<div class="tl-root"><div class="tl-fatal">The Mode &amp; Run Timeline failed to render: ${esc(err?.message || err)}</div></div>`;
    }
    chartObserver?.disconnect();
    mountRoot.innerHTML = html;
    const rootEl = mountRoot.querySelector(":scope > .tl-root");
    if (rootEl) {
      bindRoot(rootEl);
    }
    restoreUi(keep);
    observeChart();
  }

  function rootHtml(m) {
    let body;
    if (state.lens === "curve") {
      body = curveLens(m);
    } else if (state.lens === "matrix") {
      body = matrixLens(m);
    } else {
      body = runLens(m);
    }
    return `<div class="tl-root${state.ai.open ? " has-ai" : ""}" data-lens="${state.lens}">
      ${contextBar(m)}
      ${ribbonHtml(m)}
      ${state.ai.open ? aiRibbon(m) : ""}
      <div class="tl-main${state.drawerOpen ? "" : " is-collapsed"}">
        <section class="tl-stage tl-lens-${state.lens}" aria-label="${esc(LENSES.find(l => l[0] === state.lens)?.[1] || "")}">${body}${toastHtml()}</section>
        ${drawerHtml(m)}
      </div>
    </div>`;
  }

  function toastHtml() {
    const f = state.flash;
    if (!f) {
      return "";
    }
    return `<div class="tl-toast is-${esc(f.tone)}" role="status"><span>${esc(f.text)}</span><button type="button" class="tl-toast-x" data-tl-act="toast-x" aria-label="Dismiss">✕</button></div>`;
  }

  function segBtn(act, value, label, on, { tip = "", disabled = false, cls = "" } = {}) {
    return `<button type="button" class="tl-seg-btn${on ? " is-on" : ""}${cls ? ` ${cls}` : ""}" data-tl-act="${act}" data-v="${esc(value)}" aria-pressed="${on}"${disabled ? ' aria-disabled="true"' : ""}${tipAttr(tip)}>${label}</button>`;
  }

  function dailyChip() {
    const C = core();
    const daily = state.liveFile?.meta?.daily;
    if (isObj(daily) && Date.now() < Date.parse(daily.effectiveFromUtc)) {
      const when = new Date(daily.effectiveFromUtc);
      const diffKeys = projectionDiff(daily.previous, state.live);
      return `<span class="tl-chip tl-chip-gold"${tipAttr(
        `A saved change touched rules the Daily Run reads. Today's Daily keeps the previous rules until ${when.toUTCString()}.${diffKeys ? ` Deferred: ${diffKeys}.` : ""}`,
      )}>◷ Daily deferred</span>`;
    }
    const pending = projectionDiff(state.live, state.draft);
    if (pending) {
      return `<span class="tl-chip tl-chip-gold is-soft"${tipAttr(
        `This draft changes rules the Daily Run reads (${pending}). After Save they reach the Daily at the next 00:00 UTC; today's Daily keeps the current rules.`,
      )}>◷ Daily at 00:00 UTC</span>`;
    }
    void C;
    return "";
  }

  function projectionDiff(a, b) {
    const C = core();
    const pa = C.timelineDailyProjection(a || {});
    const pb = C.timelineDailyProjection(b || {});
    const names = {
      ghosts: "ghost waves ≤ W50",
      rivals: "extra rivals ≤ W50",
      difficulty: "difficulty rules",
      earlyMovePowerStartPct: "early move power start",
      earlyMovePowerCapWave: "early move power cap",
    };
    return Object.keys(names)
      .filter(k => !sameJson(pa[k], pb[k]))
      .map(k => names[k])
      .join(", ");
  }

  function contextBar(m) {
    const C = core();
    const sprintOk = C.sprintCapable(state.mode);
    const eff = m.ctx.pacing;
    const lenses = LENSES.map(
      ([key, label]) =>
        `<button type="button" class="tl-lens-btn${state.lens === key ? " is-active" : ""}" data-tl-act="lens" data-v="${key}" aria-pressed="${state.lens === key}">${label}</button>`,
    ).join("");
    const modeOpts = C.TIMELINE_MODES.map(
      key =>
        `<option value="${key}"${state.mode === key ? " selected" : ""}>${esc(C.TIMELINE_MODE_LABELS[key])}</option>`,
    ).join("");
    const pace = ["normal", "sprint"]
      .map(p =>
        segBtn("pacing", p, PACE_LABEL[p], eff === p, {
          disabled: p === "sprint" && !sprintOk,
          tip:
            p === "sprint" && !sprintOk
              ? `${C.TIMELINE_MODE_LABELS[state.mode]} always runs Normal pacing. Sprint exists in Classic, Challenge and Fun.`
              : p === "sprint"
                ? "Sprint: 100-wave run, chapters of 5, progression ×2"
                : "Normal: 200-wave run, chapters of 10",
        }),
      )
      .join("");
    const diffs = DIFFS.map(
      d =>
        `<button type="button" class="tl-diff tl-diff-${d.key}${state.difficulty === d.key ? " is-on" : ""}" data-tl-act="diff" data-v="${d.key}" aria-pressed="${state.difficulty === d.key}" aria-label="${d.label}"${tipAttr(d.label)}>${d.chip}</button>`,
    ).join("");
    const seedTip = eff === "sprint" ? "Sprint ignores the seed coin: gyms always sit on W10/25/40/55/70/85." : "";
    const seeds = [
      ["A", "A", seedTip || "Seed A: gyms on W20/50/80/110/140/170"],
      ["B", "B", seedTip || "Seed B: gyms on W30/60/90/120/150/180"],
      ["both", "Both", seedTip || "Show both seed alignments"],
    ]
      .map(([v, label, tip]) => segBtn("seed", v, label, state.seed === v, { tip }))
      .join("");
    const cmp = compareOn();
    const axis = [
      ["run", "Run"],
      ["prog", "Prog"],
    ]
      .map(([v, label]) =>
        segBtn("axis", v, label, (cmp ? "prog" : state.axis) === v, {
          disabled: cmp,
          tip: cmp
            ? "Compare Sprint forces the Progression axis (P = 2 × Sprint wave)."
            : v === "run"
              ? "Label columns by run wave"
              : "Label columns by progression wave (Sprint P = 2W)",
        }),
      )
      .join("");
    const issueTone = m.newErrors > 0 ? "is-bad" : m.newWarnings > 0 ? "is-warn" : "is-ok";
    const canUndo = state.history.length > 0;
    const canRedo = state.future.length > 0;
    return `<header class="tl-bar">
      <div class="tl-bar-row">
        <h2 class="tl-title tl-sr">Mode &amp; Run Timeline</h2>
        <div class="tl-lenses" role="tablist" aria-label="Lens">${lenses}</div>
        <select class="tl-select tl-mode-sel" data-tl-in="mode" data-tl-focus="mode" aria-label="Mode"${tipAttr("Mode")}>${modeOpts}</select>
        <div class="tl-seg" role="group" aria-label="Pacing">${pace}</div>
        <div class="tl-diffs" role="group" aria-label="Difficulty">${diffs}</div>
        <span class="tl-bar-sp"></span>
        <button type="button" class="tl-pill ${issueTone}" data-tl-act="issues"${tipAttr(
          `${m.newErrors} new error(s) and ${m.newWarnings} new warning(s) compared with the saved rules. ${m.baselineCount} issue(s) already exist in the saved data (greyed). Errors block Save.`,
        )}>✕${m.newErrors} ⚠${m.newWarnings} new${m.baselineCount > 0 ? `<small> · ${m.baselineCount} base</small>` : ""}</button>
      </div>
      <div class="tl-bar-row">
        <span class="tl-field-l">Gyms</span><div class="tl-seg" role="group" aria-label="Seed alignment">${seeds}</div>
        <span class="tl-field-l">Axis</span><div class="tl-seg" role="group" aria-label="Axis">${axis}</div>
        <button type="button" class="tl-btn${cmp ? " is-on" : ""}" data-tl-act="compare" aria-pressed="${cmp}"${sprintOk ? "" : ' aria-disabled="true"'}${tipAttr(
          sprintOk
            ? "Interleave Normal and Sprint lanes on one Progression axis (story drift, parity, Mirror → Sprint)."
            : "Compare needs a Sprint-capable mode (Classic, Challenge, Fun).",
        )}>⇄ Compare Sprint</button>
        <label class="tl-goto"${tipAttr("Go to a wave: 145 (run wave), W73, or P145 (progression; Sprint snaps to W73). Shortcut: /")}><span aria-hidden="true">⌖</span>
          <input type="text" class="tl-input tl-goto-in" data-tl-in="goto" data-tl-focus="goto" placeholder="Go to 145 · P145" aria-label="Go to wave" autocomplete="off" /></label>
        <div class="tl-hist" role="group" aria-label="History">
          <button type="button" class="tl-icon-btn" data-tl-act="undo"${canUndo ? "" : " disabled"}${tipAttr(canUndo ? `Undo: ${state.history.at(-1).label}` : "Nothing to undo")} aria-label="Undo">↶</button>
          <button type="button" class="tl-icon-btn" data-tl-act="redo"${canRedo ? "" : " disabled"}${tipAttr(canRedo ? `Redo: ${state.future.at(-1).label}` : "Nothing to redo")} aria-label="Redo">↷</button>
          <button type="button" class="tl-icon-btn" data-tl-act="reset"${canUndo || dirtyCount() > 0 ? "" : " disabled"}${tipAttr("Reset the timeline draft (and values this studio changed) to the saved rules")} aria-label="Reset">⟲</button>
        </div>
        <span class="tl-bar-sp"></span>
        ${m.issues.some(i => i.code === "W_DAILY_IMMEDIATE") ? `<span class="tl-chip tl-chip-amber"${tipAttr(`Affects today's Daily now. ${m.issues.find(i => i.code === "W_DAILY_IMMEDIATE").message}`)}>⚠ Daily now</span>` : ""}
        ${dailyChip()}
        <button type="button" class="tl-ai-toggle${state.ai.open ? " is-on" : ""}" data-tl-act="ai-toggle" aria-pressed="${state.ai.open}"${tipAttr("Describe a pacing or difficulty change in plain words; the Forger proposes reviewable, undoable edits. It never saves.")}>✧ AI TIMELINE FORGER</button>
      </div>
    </header>`;
  }

  function ribbonHtml(m) {
    const C = core();
    if (state.mode === "showdown") {
      return '<div class="tl-ms"><span class="tl-ms-lbl">Milestones</span><span class="tl-ms-empty">Showdown is a single wave-1 duel: there is no run to chart.</span></div>';
    }
    const rows = C.milestones(m.ctx, m.r, m.knobs);
    const base = C.milestones(m.ctx, m.rLive, m.knobsBase);
    const pills = rows
      .map((row, i) => {
        const b = base[i] || row;
        const band = row.bossBand ? `${row.bossBand[0]}–${row.bossBand[1]}` : "—";
        const bst =
          row.bstCap === null ? (state.difficulty === "elite" || state.difficulty === "hell" ? "∞" : "—") : row.bstCap;
        const bandTip = row.bossBand
          ? `Boss band ${band}${row.bossOverCap ? " — over the EXP cap by more than 6" : ""}`
          : "Not a boss wave";
        return `<button type="button" class="tl-ms-pill${state.cursor.wave === row.wave ? " is-cur" : ""}" data-tl-act="goto-wave" data-wave="${row.wave}" data-pacing="${m.ctx.pacing}"${tipAttr(
          `W${row.wave}: enemy base Lv ${num(row.enemyBase)} · EXP cap ${row.expCap} · ${bandTip} · BST cap ${bst} · Tier ${roman(row.rewardTier)}`,
        )}>
          <span class="tl-ms-w">${row.label}</span>
          <span class="tl-ms-l1"><b class="tl-num">Lv ${num(row.enemyBase)}</b>${deltaBadge(row.enemyBase, b.enemyBase)}<span class="tl-num tl-ms-bst">BST ${bst}</span>${deltaBadge(row.bstCap, b.bstCap, 0)}</span>
          <span class="tl-ms-l2"><span class="tl-num${row.bossOverCap ? " is-warn" : ""}">${row.bossBand ? `Boss ${band}` : `Cap ${row.expCap}`}</span>${row.bossBand ? deltaBadge(row.bossBand[1], b.bossBand?.[1], 0) : deltaBadge(row.expCap, b.expCap, 0)}</span>
        </button>`;
      })
      .join("");
    const label = state.mode === "daily" ? "Daily" : m.ctx.pacing === "sprint" ? "Sprint" : "Normal";
    return `<div class="tl-ms" aria-label="Milestone impact"><span class="tl-ms-lbl">Milestones<small>${label} · ${DIFF_LABEL[state.difficulty]}</small></span><div class="tl-ms-pills">${pills}</div></div>`;
  }

  function aiRibbon(m) {
    const turns = Math.floor(state.ai.history.length / 2);
    const focus = `${core().TIMELINE_MODE_LABELS[state.mode]} · ${PACE_LABEL[m.ctx.pacing]} · ${DIFF_LABEL[state.difficulty]}`;
    const busy = state.ai.busy;
    let sub;
    if (busy) {
      sub = `<div class="tl-ai-status" role="status"><span class="tl-spin" aria-hidden="true"></span><span id="tl-ai-status-txt">${esc(state.ai.status || "Forging…")}</span></div>`;
    } else if (state.ai.error) {
      sub = `<div class="tl-ai-err" role="alert">⛔ ${esc(state.ai.error)}<button type="button" class="tl-link" data-tl-act="ai-clear-err">Dismiss</button></div>`;
    } else {
      sub = `<span class="tl-ai-try">Try:</span>${AI_PRESETS.map(
        (p, i) =>
          `<button type="button" class="tl-ai-preset" data-tl-act="ai-preset" data-v="${i}"${tipAttr(p.prompt)}>${esc(p.label)}</button>`,
      ).join("")}`;
    }
    return `<div class="tl-ai">
      <div class="tl-ai-row">
        <span class="tl-ai-badge">✧ AI TIMELINE FORGER</span>
        <select class="tl-select tl-ai-scope" data-tl-in="ai-scope" data-tl-focus="ai-scope" aria-label="Forger scope">
          <option value="focus"${state.ai.scope === "focus" ? " selected" : ""}>Focus: ${esc(focus)}</option>
          <option value="wave"${state.ai.scope === "wave" ? " selected" : ""}>Focus: ${esc(focus)} · W${state.cursor.wave}</option>
        </select>
        <input type="text" class="tl-ai-input" data-tl-in="ai-prompt" data-tl-focus="ai-prompt" value="${esc(state.ai.prompt)}" placeholder="${turns > 0 ? "Follow-up refinement (e.g. 'keep W96 free, move that ghost earlier')…" : "Describe a pacing or difficulty change (ghosts, rivals, gyms, curves, cadence)…"}" aria-label="Forger prompt"${busy ? " disabled" : ""} />
        <button type="button" class="tl-btn tl-btn-gold" data-tl-act="ai-run"${busy ? " disabled" : ""}>${busy ? "Forging…" : turns > 0 ? "✧ Refine" : "✧ Forge"}</button>
        ${turns > 0 ? `<button type="button" class="tl-btn" data-tl-act="ai-reset"${busy ? " disabled" : ""}${tipAttr("Start a fresh multi-turn thread")}>↺ New Thread (${turns})</button>` : ""}
      </div>
      <div class="tl-ai-row tl-ai-sub">${sub}</div>
    </div>`;
  }

  // ---- Rendering: ① Run Timeline ----------------------------------------------------------
  function laneCtx(pacing) {
    return {
      mode: state.mode,
      pacing: core().effectivePacing(state.mode, pacing),
      difficulty: state.difficulty,
      seedB: state.seed === "B",
    };
  }

  function gutHtml(icon, name, { lock = false, edit = false, controls = "", sub = "" } = {}) {
    return `<span class="tl-gut-main"><span class="tl-gut-ico" aria-hidden="true">${icon}</span><span class="tl-gut-name">${esc(name)}</span>${lock ? '<span class="tl-gut-lock" aria-label="locked">🔒</span>' : ""}${edit ? '<span class="tl-gut-edit" aria-label="editable">✎</span>' : ""}${sub}</span>${controls ? `<span class="tl-gut-ctl">${controls}</span>` : ""}`;
  }

  const popBtn = (id, tip) =>
    `<button type="button" class="tl-icon-btn tl-pop-btn${state.lanePop === id ? " is-on" : ""}" data-tl-act="pop" data-v="${id}" aria-expanded="${state.lanePop === id}"${tipAttr(tip)}>⚙</button>`;

  function noteItem(text, pacing) {
    const s = state.winStart;
    return { a: s, b: s + windowSize() - 1, cls: "tl-note", html: esc(text), pacing };
  }

  function laneIssues(m, pacing, kind, wave) {
    return m.issues.filter(
      i =>
        i.pacing === pacing && i.difficulty === state.difficulty && i.kind === kind && i.wave === wave && !i.baseline,
    );
  }

  function storyLane(_m, pacing, twin) {
    const C = core();
    const items = [];
    const fixed = C.fixedBattleWaves(state.mode, pacing);
    let drifted = 0;
    for (const w of fixed) {
      const [a, b] = units(w, pacing);
      const label = C.fixedBattleLabel(w, state.mode, pacing);
      let tip = `W${w} · ${label}`;
      if (pacing === "sprint") {
        tip += ` (replays Classic W${C.storySourceWave(w, "sprint")})`;
      }
      let drift = "";
      if (twin) {
        const src = C.SPRINT_STORY_SOURCE_WAVES[w];
        const d = 2 * w - src;
        if (d === 0) {
          tip += " · exact progression match";
        } else {
          drifted++;
          drift = `<span class="tl-drift">+${d}</span>`;
          tip += ` · drift +${d}: P${2 * w} vs Classic W${src}`;
        }
      }
      tip += " · Story battles are locked in Option A.";
      items.push({
        a,
        b,
        cls: "tl-story",
        html: `<span class="tl-g">◆</span><span class="tl-lbl">${esc(storyShortLabel(label))}</span>${drift}`,
        tip,
        wave: w,
        pacing,
      });
    }
    if (fixed.length === 0) {
      items.push(noteItem("No story battles in this mode.", pacing));
    }
    if (twin) {
      items.push(storyLinks(fixed));
    }
    return {
      id: twin ? "story-s" : "story",
      pacing,
      twin,
      gutter: twin
        ? gutHtml("↳", "Sprint", {
            lock: true,
            sub: `<span class="tl-parity"${tipAttr(`${drifted} Sprint story battles sit one progression wave after their Classic source; the rest match exactly.`)}>${drifted} drift</span>`,
          })
        : gutHtml("◆", "Story", { lock: true }),
      tip: "Scripted story battles (fixed). Locked: the final wave, story beats and canonical rivals are not editable in Option A.",
      items,
    };
  }

  function storyShortLabel(label) {
    if (!label) {
      return "◆";
    }
    let match = /^Rival (\d)$/.exec(label);
    if (match) {
      return `R${match[1]}`;
    }
    match = /^Evil (Grunt|Admin|Boss) (\d)$/.exec(label);
    if (match) {
      return `${match[1][0]}${match[2]}`;
    }
    match = /^Elite Four (\d)$/.exec(label);
    if (match) {
      return `E${match[1]}`;
    }
    if (label === "Champion") {
      return "CH";
    }
    if (label === "Town Youngster") {
      return "TY";
    }
    return label.slice(0, 2).toUpperCase();
  }

  /** Hairlines from each Classic story wave (row above) to its Sprint replay (this row). */
  function storyLinks(sprintFixed) {
    const C = core();
    const s = state.winStart;
    const n = windowSize();
    const lines = sprintFixed
      .map(w => {
        const src = C.SPRINT_STORY_SOURCE_WAVES[w];
        const x1 = src - s + 0.5;
        const x2 = 2 * w - 1 - s + 1;
        if ((x1 < 0 && x2 < 0) || (x1 > n && x2 > n)) {
          return "";
        }
        return `<line x1="${x1}" y1="0.5" x2="${x2}" y2="1.5" class="${src === 2 * w ? "is-exact" : "is-drift"}" vector-effect="non-scaling-stroke" />`;
      })
      .join("");
    return {
      a: s,
      b: s + n - 1,
      cls: "tl-links",
      html: `<svg class="tl-links-svg" viewBox="0 0 ${n} 2" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>`,
      passive: true,
    };
  }

  function gymLane(m, pacing, twin) {
    const C = core();
    const ctx = laneCtx(pacing);
    const ctxA = { ...ctx, seedB: false };
    const ctxB = { ...ctx, seedB: true };
    const items = [];
    for (const w of visibleWaves(pacing)) {
      const [a, b] = units(w, pacing);
      if (C.isWaveFinal(w, ctx.mode, ctx.pacing)) {
        items.push({
          a,
          b,
          cls: "tl-final",
          html: '<span class="tl-g">★</span>',
          tip: `W${w}: final boss (locked)`,
          wave: w,
          pacing,
        });
        continue;
      }
      const gA = C.isGymWave(w, ctxA, m.r);
      const gB = C.isGymWave(w, ctxB, m.r);
      const showA = state.seed !== "B" && gA;
      const showB = state.seed !== "A" && gB;
      if (showA || showB) {
        const seedTxt = ctx.pacing === "sprint" ? "" : gA && gB ? " (both seeds)" : gA ? " (Seed A)" : " (Seed B)";
        const onlyB = !showA && showB && state.seed === "both" && ctx.pacing === "normal";
        items.push({
          a,
          b,
          cls: `tl-gym${onlyB ? " is-seedb" : ""}`,
          html: `<span class="tl-g">${onlyB ? "◐" : "●"}</span><span class="tl-lbl">GL${C.gymTemplateAt(w)}</span>`,
          tip: `W${w}: gym leader${seedTxt} · party template GL${C.gymTemplateAt(w)} · every ${C.gymIntervalFor(ctx, m.r)} waves`,
          wave: w,
          pacing,
        });
      } else if (state.mode === "daily" && C.isTrainerBossWave(w, ctx, m.r)) {
        items.push({
          a,
          b,
          cls: "tl-boss",
          html: '<span class="tl-g">♜</span>',
          tip: `W${w}: Daily trainer boss`,
          wave: w,
          pacing,
        });
      } else if (C.isBossWave(w, ctx.mode, ctx.pacing)) {
        items.push({
          a,
          b,
          cls: "tl-boss",
          html: '<span class="tl-g">▣</span>',
          tip: `W${w}: boss wave (chapter end)`,
          wave: w,
          pacing,
        });
      }
    }
    let sub = "";
    if (twin) {
      const sprintP = C.gymWaves({ ...ctxA, pacing: "sprint" }, m.r).map(w => 2 * w);
      const nA = C.gymWaves({ ...ctxA, mode: state.mode, pacing: "normal" }, m.r);
      const exact = sprintP.filter(p => nA.includes(p)).length;
      sub = `<span class="tl-parity"${tipAttr(`${exact} of ${sprintP.length} Sprint gyms land on the same progression wave as Classic Seed A; Seed B sits 10 waves off.`)}>${exact}/${sprintP.length} =P</span>`;
    }
    const edited = m.r.pacing[ctx.pacing].gymInterval !== m.rLive.pacing[ctx.pacing].gymInterval;
    return {
      id: twin ? "gym-s" : "gym",
      pacing,
      twin,
      gutter: twin
        ? gutHtml("↳", "Sprint", { sub })
        : gutHtml("●", "Gym / Boss", { sub: edited ? '<span class="tl-gut-dot" aria-label="edited"></span>' : "" }),
      tip: `Gym leaders (${state.seed === "both" ? "both seed alignments: ● Seed A, ◐ Seed B only" : `Seed ${state.seed}`}) and chapter boss waves. Gym interval is edited in ③ Mode Matrix.`,
      items,
    };
  }

  function superExpLane(m, pacing) {
    const C = core();
    const ctx = laneCtx(pacing);
    const wa = C.superExpCharmWaves({ ...ctx, seedB: false });
    const wb = C.superExpCharmWaves({ ...ctx, seedB: true });
    const items = [];
    const visible = new Set(visibleWaves(pacing));
    const shown = new Map();
    if (state.seed !== "B") {
      for (const w of wa) {
        shown.set(w, "A");
      }
    }
    if (state.seed !== "A") {
      for (const w of wb) {
        shown.set(w, shown.has(w) ? "AB" : "B");
      }
    }
    const desync = m.r.pacing[ctx.pacing].gymInterval !== C.TIMELINE_DEFAULTS.pacing[ctx.pacing].gymInterval;
    for (const [w, seed] of shown) {
      if (!visible.has(w)) {
        continue;
      }
      const [a, b] = units(w, pacing);
      const onGym = C.isGymWave(w, { ...ctx, seedB: seed === "B" }, m.r);
      items.push({
        a,
        b,
        cls: `tl-sexp${seed === "B" && state.seed === "both" ? " is-seedb" : ""}${desync && !onGym ? " is-desync" : ""}`,
        html: '<span class="tl-g">✪</span>',
        tip: `W${w}: Super EXP Charm (${seed === "AB" ? "both seeds" : `Seed ${seed}`})${desync && !onGym ? " — no longer on a gym wave" : ""}. Fixed 30-wave cycle (locked).`,
        wave: w,
        pacing,
      });
    }
    if (C.isClassicFamily(state.mode) === false && !isEndless() && shown.size === 0) {
      items.push(noteItem("No Super EXP Charm in this mode.", pacing));
    }
    const warn = desync
      ? `<span class="tl-gut-warn"${tipAttr(m.issues.find(i => i.code === "W_SUPER_EXP_DESYNC" && i.pacing === ctx.pacing)?.message || C.TIMELINE_ISSUE_DOCS.W_SUPER_EXP_DESYNC)}>⚠</span>`
      : "";
    return {
      id: "superexp",
      pacing,
      gutter: gutHtml("✪", "Super EXP", { lock: true, sub: warn }),
      tip: "Locked (owner decision D3): the Super EXP Charm keeps its fixed 30-wave cycle (15 in Sprint). Editing the gym interval makes it drift off the gyms (W_SUPER_EXP_DESYNC).",
      items,
    };
  }

  function scheduleCells(m, pacing, kind, twin) {
    const C = core();
    const diff = state.difficulty;
    const edit = canEdit(pacing);
    const r = m.r;
    const cells = [];
    const ghosts = C.ghostWavesFor(r, pacing, diff);
    const extras = C.extraRivalsFor(r, pacing, diff);
    const seq = C.rivalSequence(r, pacing, diff);
    const canon = new Set(C.CANONICAL_RIVALS[pacing].map(e => e.wave));
    const others = kind === "ghost" ? extras.map(e => e.wave) : ghosts;
    const preview =
      state.mirror && state.mirror.kind === kind && twin && pacing === "sprint"
        ? new Set(kind === "ghost" ? state.mirror.list : state.mirror.list.map(e => e.wave))
        : null;
    for (const w of visibleWaves(pacing)) {
      const [a, b] = units(w, pacing);
      const base = { a, b, lane: kind, wave: w, pacing };
      const isCur = state.cursor.wave === w && state.cursor.pacing === pacing;
      const prev = preview?.has(w) ? " is-preview" : "";
      if (kind === "rival" && canon.has(w)) {
        const pos = seq.findIndex(e => e.wave === w);
        const entry = seq[pos];
        cells.push({
          ...base,
          cls: `is-canon${prev}`,
          disabled: true,
          html: `<span class="tl-g">◇</span><small>${esc(stageShort(entry?.stage || "RIVAL"))}</small>`,
          tip: `W${w}: canonical rival ${stageLabel(entry?.stage || "RIVAL")} → ER team ${C.ER_RIVAL_LADDER[entry?.ladderIndex ?? 0]} (story beat, locked).`,
          cur: isCur,
        });
        continue;
      }
      const isOn = kind === "ghost" ? ghosts.includes(w) : extras.some(e => e.wave === w);
      if (isOn) {
        const issues = laneIssues(m, pacing, kind, w);
        const err = issues.some(i => i.severity === "error");
        const warn = issues.some(i => i.severity !== "error");
        let html;
        let tip;
        if (kind === "ghost") {
          const idx = ghosts.indexOf(w);
          html = `<span class="tl-g">✦</span><small>#${idx + 1}</small>`;
          tip = `W${w}: ghost #${idx + 1} of ${ghosts.length} (triple-battle roll slot ${idx}).`;
        } else {
          const entry = seq.find(e => e.wave === w);
          html = `<span class="tl-g">◆</span><small>${esc(stageShort(entry.stage))}</small>`;
          tip = `W${w}: extra rival ${stageLabel(entry.stage)} → ER team ${C.ER_RIVAL_LADDER[entry.ladderIndex]} (#${seq.indexOf(entry) + 1} of ${seq.length}). R cycles the stage.`;
        }
        if (issues.length > 0) {
          tip += ` ${issues.map(i => `${sevGlyph(i.severity)} ${i.message}`).join(" ")}`;
        }
        tip += edit.ok
          ? kind === "ghost"
            ? " Click to remove · drag to move."
            : " Click to remove."
          : ` ${edit.reason}`;
        cells.push({
          ...base,
          cls: `is-on is-${kind}${err ? " has-err" : warn ? " has-warn" : ""}${prev}${edit.ok && kind === "ghost" ? " is-drag" : ""}`,
          disabled: !edit.ok,
          html,
          tip,
          cur: isCur,
        });
        continue;
      }
      if (!edit.ok) {
        cells.push({
          ...base,
          cls: `is-off${prev}`,
          disabled: true,
          html: "",
          tip: `W${w}: ${edit.reason}`,
          cur: isCur,
        });
        continue;
      }
      const issues = C.waveLegality(w, kind, pacing, diff, r, others);
      const err = issues.find(i => i.severity === "error");
      const soft = issues.filter(i => i.severity !== "error");
      const what = kind === "ghost" ? "ghost" : "extra rival";
      if (err) {
        cells.push({
          ...base,
          cls: `is-illegal${prev}`,
          disabled: true,
          html: '<span class="tl-halo-x" aria-hidden="true">✕</span>',
          tip: `W${w}: no ${what} here — ${issues
            .filter(i => i.severity === "error")
            .map(i => i.message)
            .join(" ")}`,
          cur: isCur,
        });
      } else if (soft.length > 0) {
        cells.push({
          ...base,
          cls: `is-warn${prev}`,
          html: '<span class="tl-halo-g" aria-hidden="true">!</span>',
          tip: `W${w}: ${what} allowed with a caveat — ${soft.map(i => i.message).join(" ")} Click to add.`,
          cur: isCur,
        });
      } else {
        cells.push({
          ...base,
          cls: `is-legal${prev}`,
          html: '<span class="tl-halo-g" aria-hidden="true">+</span>',
          tip: `W${w}: legal ${what} slot — click to add${kind === "ghost" ? " (G)" : " (R)"}.`,
          cur: isCur,
        });
      }
    }
    return cells;
  }

  function mirrorBtn(kind) {
    const C = core();
    if (!C.sprintCapable(state.mode) || (state.difficulty !== "elite" && state.difficulty !== "hell")) {
      return "";
    }
    if (!compareOn() && effPacing() !== "normal") {
      return "";
    }
    return `<button type="button" class="tl-mini-btn${state.mirror?.kind === kind ? " is-on" : ""}" data-tl-act="mirror" data-v="${kind}"${tipAttr(
      `Mirror the Normal ${DIFF_LABEL[state.difficulty]} ${kind === "ghost" ? "ghost" : "extra-rival"} schedule onto Sprint: each wave maps to round(W/2), then to the nearest legal Sprint wave within ±3. Preview first; nothing changes until Apply.`,
    )}>⇢ Sprint</button>`;
  }

  function parityChip(m, kind) {
    const C = core();
    const diff = state.difficulty;
    const normal =
      kind === "ghost" ? C.ghostWavesFor(m.r, "normal", diff) : C.extraRivalsFor(m.r, "normal", diff).map(e => e.wave);
    const sprint =
      kind === "ghost" ? C.ghostWavesFor(m.r, "sprint", diff) : C.extraRivalsFor(m.r, "sprint", diff).map(e => e.wave);
    const exact = exactP(normal, sprint);
    return `<span class="tl-parity"${tipAttr(`Normal ${normal.length} · Sprint ${sprint.length}; ${exact} Sprint ${kind === "ghost" ? "ghosts" : "rivals"} land on exactly the same progression wave as a Normal one.`)}>${sprint.length}/${normal.length} · ${exact}=P</span>`;
  }

  function rivalLane(m, pacing, twin) {
    const C = core();
    const items = [];
    if (!C.isClassicFamily(state.mode)) {
      items.push(noteItem("No extra rivals outside the Classic family.", pacing));
    }
    const ok = C.isClassicFamily(state.mode);
    return {
      id: twin ? "rival-s" : "rival",
      pacing,
      twin,
      gutter: twin
        ? gutHtml("↳", "Sprint", { edit: canEdit(pacing).ok, sub: parityChip(m, "rival") })
        : gutHtml("◆", "Rivals", { edit: canEdit(pacing).ok, controls: mirrorBtn("rival") }),
      tip: "Extra rivals: click a green-ringed cell to add, click a rival to remove, R cycles its stage. Adding or removing reshuffles the ER team stage of later rivals.",
      items,
      cells: ok ? scheduleCells(m, pacing, "rival", twin) : [],
    };
  }

  function ghostLane(m, pacing, twin) {
    const C = core();
    const items = [];
    if (!C.isClassicFamily(state.mode)) {
      items.push(noteItem("No ghost gauntlet outside the Classic family.", pacing));
    }
    const ok = C.isClassicFamily(state.mode);
    return {
      id: twin ? "ghost-s" : "ghost",
      pacing,
      twin,
      gutter: twin
        ? gutHtml("↳", "Sprint", { edit: canEdit(pacing).ok, sub: parityChip(m, "ghost") })
        : gutHtml("✦", "Ghosts", { edit: canEdit(pacing).ok, controls: mirrorBtn("ghost") }),
      tip: "Ghost gauntlet: click a green-ringed cell to add (G), click a ghost to remove, drag a ghost to move it. The gauntlet index drives the triple-battle roll.",
      items,
      cells: ok ? scheduleCells(m, pacing, "ghost", twin) : [],
    };
  }

  function forcedLane(m, pacing) {
    const C = core();
    const ctx = laneCtx(pacing);
    const items = [];
    const diff = state.difficulty;
    let controls = "";
    let sub = "";
    if (!C.isClassicFamily(state.mode)) {
      items.push(noteItem("No forced trainers outside the Classic family.", pacing));
    } else if (diff !== "elite" && diff !== "hell") {
      items.push(noteItem("Pure vanilla (#345): Ace and Youngster never force trainers.", pacing));
      sub = '<span class="tl-gut-lock" aria-label="locked">🔒</span>';
    } else {
      for (const w of visibleWaves(pacing)) {
        const fa = C.forcedTrainerWave(w, { ...ctx, seedB: false }, m.r, m.knobs);
        const fb = C.forcedTrainerWave(w, { ...ctx, seedB: true }, m.r, m.knobs);
        const show = state.seed === "A" ? fa : state.seed === "B" ? fb : fa || fb;
        if (!show) {
          continue;
        }
        const [a, b] = units(w, pacing);
        const partial = state.seed === "both" && fa !== fb;
        items.push({
          a,
          b,
          cls: `tl-forced${partial ? " is-partial" : ""}`,
          html: '<span class="tl-g">▮</span>',
          tip: `W${w}: forced generic trainer${partial ? ` (Seed ${fa ? "A" : "B"} only)` : ""}.`,
          wave: w,
          pacing,
        });
      }
      if (ctx.pacing === "normal") {
        const cad = currentCadence(diff);
        const edited = cad !== savedCadence(diff);
        controls = `<span class="tl-step"${tipAttr(`${DIFF_LABEL[diff]} cadence ${cad}: every ${cad}th wave forces a trainer (x0/x1, gyms, story and rival waves excluded) ≈ ${C.cadenceDensityPer10(cad)} per 10 waves.${cad % 10 === 0 ? " ⚠ A multiple of 10 forces nothing." : ""}`)}>
          <button type="button" class="tl-step-b" data-tl-act="cad-step" data-diff="${diff}" data-v="-1" aria-label="Lower cadence (more trainers)"${cad <= 1 ? " disabled" : ""}>−</button>
          <button type="button" class="tl-step-v tl-step-pop${edited ? " is-edited" : ""}${cad % 10 === 0 ? " is-warn" : ""}" data-tl-act="pop" data-v="forced" aria-label="Cadence ${cad}: details">${cad}</button>
          <button type="button" class="tl-step-b" data-tl-act="cad-step" data-diff="${diff}" data-v="1" aria-label="Raise cadence (fewer trainers)"${cad >= 30 ? " disabled" : ""}>+</button></span>`;
      } else {
        sub = `<span class="tl-parity"${tipAttr("Sprint ignores cadence: Elite forces chapter slot 3; Hell forces slots 2–4 minus slots already holding a story, rival or ghost battle.")}>slots</span>`;
      }
    }
    return {
      id: "forced",
      pacing,
      gutter: gutHtml("▮", "Forced", { sub, controls: controls || popBtn("forced", "Cadence details") }),
      tip: "Deterministic forced trainers. Normal pacing uses the cadence (trainer-tuning, shared with the Trainers tab); Sprint uses chapter slots.",
      items,
    };
  }

  function meLane(m, pacing) {
    const C = core();
    const ctx = laneCtx(pacing);
    const items = [];
    const [min, max] = C.meLegalWaves(ctx.mode, ctx.pacing, m.r);
    const s = state.winStart;
    const e = s + windowSize() - 1;
    if (max === 0) {
      items.push(noteItem(`No Mystery Encounters in ${C.TIMELINE_MODE_LABELS[state.mode]} (window [0, 0]).`, pacing));
    } else {
      const target = C.meTarget(ctx.mode, ctx.pacing, m.r);
      const [ua] = units(Math.max(1, min), pacing);
      const [, ub] = units(max, pacing);
      if (ub >= s && ua <= e) {
        const span = Math.min(ub, e) - Math.max(ua, s) + 1;
        items.push({
          a: ua,
          b: ub,
          cls: "tl-me-band",
          html: span >= 6 ? `<span class="tl-lbl">ME ${min}–${max} · target ${target}</span>` : "",
          tip: `Mystery Encounters on W${min}–${max} (never on boss or chapter-start waves), target ${target} per run.`,
          passive: true,
        });
      }
      for (const w of visibleWaves(pacing)) {
        if (C.isMeEligibleWave(w, ctx.mode, ctx.pacing, m.r)) {
          const [a, b] = units(w, pacing);
          items.push({ a, b, cls: "tl-me-dot", html: "", tip: `W${w}: ME-eligible wave`, wave: w, pacing });
        }
      }
      let row = 0;
      for (const enc of customEncounters()) {
        const lo = Number(enc.waveRange.min);
        const hi = Number(enc.waveRange.max ?? lo);
        const title = enc.title || enc.slug || "Custom encounter";
        const reachHi = Math.min(hi, max);
        const segs = [];
        if (lo <= reachHi) {
          segs.push([lo, reachHi, false]);
        }
        if (hi > max) {
          segs.push([Math.max(lo, max + 1), hi, true]);
        }
        let drawn = false;
        for (const [sa, sb, unreach] of segs) {
          const [a] = units(sa, pacing);
          const [, b] = units(Math.min(sb, maxWaveFor(pacing)), pacing);
          if (b < s || a > e) {
            continue;
          }
          drawn = true;
          items.push({
            a,
            b,
            cls: `tl-cme${unreach ? " is-unreach" : ""}`,
            style: `margin-top:${3 + (row % 3) * 6}px`,
            html: "",
            tip: `${title}: raw waves ${lo}–${hi}${unreach ? ` — W${sa}–${sb} is past the ${PACE_LABEL[ctx.pacing]} ME max W${max} (unreachable)` : ""}. Click for details.`,
            wave: Math.max(sa, s),
            pacing,
          });
        }
        if (drawn) {
          row++;
        }
      }
    }
    return {
      id: "me",
      pacing,
      gutter: gutHtml("◌", "ME window", { controls: popBtn("me", "Mystery Encounter window & custom encounters") }),
      tip: "Mystery Encounter window and target, plus custom encounter wave bands (raw waves). Hatched = past this pacing's ME max.",
      items,
    };
  }

  function eligibleTrainers(pw, diff) {
    return customTrainers().filter(t => {
      const lo = Number(t.minWave ?? 1);
      const hi = Number(t.maxWave ?? 9999);
      const diffs = Array.isArray(t.difficulties) ? t.difficulties : null;
      return pw >= lo && (pw <= hi || (t.endless && isEndless())) && (!diffs || diffs.includes(diff));
    });
  }

  function customLane(m, pacing) {
    const C = core();
    const ctx = laneCtx(pacing);
    const items = [];
    const res = C.customTrainerWindows(m.knobs, ctx.mode, ctx.pacing);
    const s = state.winStart;
    const e = s + windowSize() - 1;
    for (const win of res.windows) {
      const [a] = units(win.from, pacing);
      const [, b] = units(Math.min(win.to, maxWaveFor(pacing)), pacing);
      if (b < s || a > e) {
        continue;
      }
      const span = Math.min(b, e) - Math.max(a, s) + 1;
      const pw = C.progressionWave(win.from, ctx.pacing);
      const elig = eligibleTrainers(pw, state.difficulty).length;
      items.push({
        a,
        b,
        cls: `tl-ct${win.index % 2 ? " is-alt" : ""}`,
        html:
          span >= 4
            ? `<span class="tl-lbl">CT ${win.index + 1} · ${win.chancePct}%</span>`
            : span >= 2
              ? `<span class="tl-lbl">${win.index + 1}</span>`
              : "",
        tip: `Custom-trainer window ${win.index + 1}: W${win.from}–${win.to}, ${win.chancePct}% chance of one custom trainer. ${elig} custom trainer(s) eligible at P${pw} on ${DIFF_LABEL[state.difficulty]}.`,
        wave: Math.max(win.from, s),
        pacing,
      });
    }
    const k = m.knobs.ctr;
    return {
      id: "custom",
      pacing,
      gutter: gutHtml("◈", "Custom", {
        controls: `<button type="button" class="tl-mini-btn tl-num${state.lanePop === "custom" ? " is-on" : ""}" data-tl-act="pop" data-v="custom" aria-expanded="${state.lanePop === "custom"}"${tipAttr(`Custom-trainer windows of ${k.windowSize} waves at ${k.windowChancePct}% ≈ ${res.expected} custom trainers per run. Click to change size, chance and see eligible trainers.`)}>${k.windowSize}w · ${k.windowChancePct}%</button>`,
      }),
      tip: "Custom Trainer windows on the run axis (one anchor per window). Size and chance are shared with the Custom Trainers tab.",
      items,
    };
  }

  function finaleLane(m, pacing) {
    const C = core();
    const ctx = laneCtx(pacing);
    const items = [];
    if (C.isClassicFamily(state.mode)) {
      const start = C.finaleStartFor(ctx.pacing, m.r);
      const final = C.finalWaveFor(ctx.mode, ctx.pacing);
      const end = C.endEntryWave(ctx.pacing);
      const [a] = units(start, pacing);
      const [, b] = units(final, pacing);
      const s = state.winStart;
      const e = s + windowSize() - 1;
      if (b >= s && a <= e) {
        const span = Math.min(b, e) - Math.max(a, s) + 1;
        items.push({
          a,
          b,
          cls: "tl-finale",
          html: span >= 5 ? `<span class="tl-lbl">World-map routing from W${start}</span>` : "",
          tip: `Finale zone: world-map routing steers toward the END from W${start} (editable in ③ Mode Matrix). No overstay notoriety inside it.`,
          wave: Math.max(start, s),
          pacing,
        });
      }
      if (end <= final) {
        const [ea, eb] = units(end, pacing);
        items.push({
          a: ea,
          b: eb,
          cls: "tl-end",
          html: '<span class="tl-lbl">END</span>',
          tip: `W${end}: END biome entry (locked).`,
          wave: end,
          pacing,
        });
      }
    } else {
      items.push(noteItem("No finale routing outside the Classic family.", pacing));
    }
    const edited = m.r.pacing[ctx.pacing].finaleRoutingStartWave !== m.rLive.pacing[ctx.pacing].finaleRoutingStartWave;
    return {
      id: "finale",
      pacing,
      gutter: gutHtml("⚑", "Finale", {
        sub: edited ? '<span class="tl-gut-dot" aria-label="edited"></span>' : "",
        controls: popBtn("finale", "Finale routing start"),
      }),
      tip: "Finale routing zone and END entry.",
      items,
    };
  }

  function gatesLane(m, pacing) {
    const C = core();
    const ctx = laneCtx(pacing);
    const diff = state.difficulty;
    const scale = C.TIMELINE_DEFAULTS.locked.progressionScale[ctx.pacing];
    const max = maxWaveFor(pacing);
    const marks = [];
    if (diff === "elite" || diff === "hell") {
      const ladder = diff === "elite" ? m.knobs.eliteBstCaps : m.knobs.hellBstCaps;
      for (let i = 1; i < ladder.length; i++) {
        const w = Math.floor(ladder[i - 1][0] / scale) + 1;
        marks.push({
          w,
          glyph: String(ladder[i][1]),
          tip: `From W${w} (P${ladder[i - 1][0] + 1}): ${DIFF_LABEL[diff]} trainer BST cap ${ladder[i][1]} (boss +${m.knobs.bstBossHeadroom}).`,
        });
      }
      if (ladder.length > 0) {
        const w = Math.floor(ladder.at(-1)[0] / scale) + 1;
        marks.push({
          w,
          glyph: "∞",
          tip: `From W${w}: BST uncapped (past the last ladder row P${ladder.at(-1)[0]}).`,
        });
      }
    }
    const firstWhere = fn => {
      for (let w = 1; w <= max; w++) {
        if (fn(C.progressionWave(w, ctx.pacing))) {
          return w;
        }
      }
      return null;
    };
    if (diff !== "hell") {
      const lw = firstWhere(pw => C.legendAllowed(pw, diff, m.knobs));
      if (lw && lw > 1) {
        marks.push({
          w: lw,
          glyph: "♛",
          tip: `From W${lw}: legendary-likes allowed on ${DIFF_LABEL[diff]} trainer teams (P${m.knobs.legendFromWave}).`,
        });
      }
      const mw = firstWhere(pw => C.megaAllowed(pw, diff, m.knobs));
      if (mw && mw > 1) {
        marks.push({
          w: mw,
          glyph: "M",
          tip: `From W${mw}: trainer mons may Mega-evolve (P${m.knobs.megaMinWaveNonHell}).`,
        });
      }
    }
    const ww = firstWhere(pw => C.wardStoneActive(pw, diff, m.knobs));
    if (ww) {
      marks.push({ w: ww, glyph: "◈", tip: `From W${ww}: Ward Stones may appear on ${DIFF_LABEL[diff]}.` });
    }
    const visible = new Set(visibleWaves(pacing));
    const byWave = new Map();
    for (const mk of marks) {
      if (mk.w <= max) {
        byWave.set(mk.w, [...(byWave.get(mk.w) || []), mk]);
      }
    }
    const items = [];
    for (const [w, list] of byWave) {
      if (!visible.has(w)) {
        continue;
      }
      const [a, b] = units(w, pacing);
      items.push({
        a,
        b,
        cls: "tl-gate",
        html: `<span class="tl-lbl">${list.map(mk => esc(mk.glyph)).join("")}</span>`,
        tip: list.map(mk => mk.tip).join(" "),
        wave: w,
        pacing,
      });
    }
    if (diff === "hell") {
      items.push({ ...noteItem("", pacing), html: "", cls: "tl-gate-note" });
    }
    return {
      id: "gates",
      pacing,
      gutter: gutHtml("⋮", "Gates", {
        sub:
          diff === "hell"
            ? `<span class="tl-parity"${tipAttr("Hell allows legendaries and megas from wave 1.")}>♛M on</span>`
            : "",
      }),
      tip: "Unlock gates: BST ladder steps (numbers), ∞ uncapped, ♛ legendaries, M megas, ◈ Ward Stones. Edit them in ② Curve Lab.",
      items: items.filter(it => it.cls !== "tl-gate-note"),
    };
  }

  function telemetryLane(m, pacing) {
    const C = core();
    const items = [];
    const s = state.winStart;
    const e = s + windowSize() - 1;
    const tele = state.telemetry;
    let sub = "";
    if (tele.simulated) {
      const ctx = laneCtx(pacing);
      const edited = pressureByChapter(ctx, m.r, m.knobs);
      const base = pressureByChapter(ctx, m.rLive, m.knobsBase);
      for (let i = 0; i < edited.length; i++) {
        const ch = edited[i];
        const [a] = units(ch.a, pacing);
        const [, b] = units(ch.b, pacing);
        if (b < s || a > e) {
          continue;
        }
        const pe = Math.min(100, Math.round((ch.p / 1.2) * 100));
        const pb = Math.min(100, Math.round(((base[i]?.p ?? 0) / 1.2) * 100));
        items.push({
          a,
          b,
          cls: "tl-press",
          html: `<i class="tl-press-ed" style="height:${pe}%"></i><i class="tl-press-van" style="height:${pb}%"></i>`,
          tip: `Simulated · not player data. W${ch.a}–${ch.b}: pressure ${ch.p} (saved ${base[i]?.p ?? 0}). Heuristic: 0.4 × forced fights per wave + 0.3 × BST jump/60 + 0.3 × boss over EXP cap/10.`,
          wave: Math.max(ch.a, s),
          pacing,
        });
      }
      sub = `<span class="tl-parity is-sim"${tipAttr("Simulated · not player data. Solid = draft, dotted outline = saved.")}>sim</span>`;
    } else if (tele.status === "loading") {
      items.push(noteItem("Loading live run telemetry…", pacing));
    } else {
      const bands = teleBands(pacing);
      if (bands.length === 0) {
        const s2 = state.winStart;
        items.push({
          a: s2,
          b: s2 + windowSize() - 1,
          cls: "tl-note tl-tele-empty",
          html: `<span>${state.telemetryUrl ? (tele.status === "error" ? "Telemetry unavailable." : "No live runs in this window yet.") : "No telemetry source configured."}</span><button type="button" class="tl-mini-btn" data-tl-act="tele-sim">Simulated pressure</button>`,
          passive: true,
        });
      } else {
        const maxShare = Math.max(...bands.map(h => h.share), 0.01);
        for (const h of bands) {
          const [a] = units(h.a, pacing);
          const [, b] = units(h.b, pacing);
          if (b < s || a > e) {
            continue;
          }
          const span = Math.min(b, e) - Math.max(a, s) + 1;
          items.push({
            a,
            b,
            cls: "tl-heat",
            style: `--tl-heat:${(h.share / maxShare).toFixed(2)}`,
            html: span >= 2 ? `<span class="tl-lbl">${Math.round(h.share * 100)}%</span>` : "",
            tip: `P${h.waveStart}–${h.waveEnd}: ${h.defeats} wipes (${Math.round(h.share * 100)}% of ${DIFF_LABEL[state.difficulty]} wipes in ${teleWindow()?.label || "this window"}).${pacing === "sprint" ? " Mapped to Sprint waves; telemetry has no pacing split." : ""}`,
            wave: Math.max(h.a, s),
            pacing,
          });
        }
        const rowsForDiff = (teleWindow()?.wipeHotspots || []).filter(h => h.difficulty === state.difficulty).length;
        const parts = [];
        if (rowsForDiff < 18) {
          parts.push("partial · top 18 global");
        }
        if (pacing === "sprint") {
          parts.push("no pacing split");
        }
        if (parts.length > 0) {
          sub = `<span class="tl-parity"${tipAttr(parts.join(" · "))}>partial</span>`;
        }
      }
    }
    const dRow = teleDifficultyRow();
    void C;
    return {
      id: "telemetry",
      pacing,
      gutter: gutHtml(tele.simulated ? "⚗" : "▤", tele.simulated ? "Pressure" : "Telemetry", {
        sub,
        controls: popBtn("telemetry", "Telemetry window & simulated pressure"),
      }),
      tip: dRow
        ? `${DIFF_LABEL[state.difficulty]}: ${dRow.runs} runs, win rate ${Math.round((dRow.winRate || 0) * 100)}%, median wave P${num(dRow.medianWave)}.`
        : "Live wipe hotspots (10-wave progression bands) or a simulated pressure estimate.",
      items,
    };
  }

  function summaryLane(m) {
    const C = core();
    const ctx = laneCtx("normal");
    const items = [];
    const [, max] = C.meLegalWaves(ctx.mode, "normal", m.r);
    const [, smax] = C.meLegalWaves(ctx.mode, "sprint", m.r);
    const s = state.winStart;
    const e = s + windowSize() - 1;
    if (max > 0) {
      items.push({ a: 1, b: max, cls: "tl-sum-me", html: "", tip: `Normal ME window W1–${max}`, passive: true });
    }
    if (smax > 0) {
      items.push({
        a: 1,
        b: 2 * smax,
        cls: "tl-sum-me is-sprint",
        html: "",
        tip: `Sprint ME window W1–${smax} (P${2 * smax})`,
        passive: true,
      });
    }
    const fs = C.finaleStartFor("normal", m.r);
    const ss = C.finaleStartFor("sprint", m.r);
    items.push({ a: fs, b: 200, cls: "tl-sum-fin", html: "", tip: `Normal finale routing from W${fs}`, passive: true });
    items.push({
      a: 2 * ss - 1,
      b: 200,
      cls: "tl-sum-fin is-sprint",
      html: "",
      tip: `Sprint finale routing from W${ss} (P${2 * ss})`,
      passive: true,
    });
    void e;
    void s;
    return {
      id: "summary",
      pacing: "normal",
      gutter: gutHtml("≡", "ME · Finale"),
      tip: "Compare summary: ME windows (top) and finale zones (bottom), Normal emerald / Sprint gold.",
      items,
    };
  }

  function placeStyle(a, b, row, s, e, extra = "") {
    const ca = Math.max(a, s);
    const cb = Math.min(b, e);
    if (cb < ca) {
      return null;
    }
    return `grid-row:${row};grid-column:${ca - s + 2} / ${cb - s + 3};${extra}`;
  }

  function overviewHtml(m) {
    const C = core();
    const cmp = compareOn();
    const D = domainMax();
    const n = windowSize();
    const s = state.winStart;
    const pacing = cmp ? "normal" : m.ctx.pacing;
    const ctx = laneCtx(pacing);
    const heights = { final: 30, fixed: 26, gym: 24, rival: 22, ghost: 22, "forced-trainer": 14, boss: 16, wild: 4 };
    const bars = [];
    for (let w = 1; w <= D; w++) {
      const kind = C.battleKindAt(w, ctx, m.r, m.knobs);
      const h = heights[kind] ?? 4;
      bars.push(`<rect x="${w - 1}" y="${32 - h}" width="0.82" height="${h}" class="k-${kind}"></rect>`);
    }
    let twin = "";
    if (cmp) {
      const sctx = laneCtx("sprint");
      for (let w = 1; w <= 100; w++) {
        const kind = C.battleKindAt(w, sctx, m.r, m.knobs);
        if (kind === "wild") {
          continue;
        }
        twin += `<rect x="${2 * w - 2}" y="33" width="1.6" height="3" class="k-${kind} is-twin"></rect>`;
      }
    }
    const [ca] = units(state.cursor.wave, state.cursor.pacing);
    return `<div class="tl-ov">
      <div class="tl-ov-gut"><span class="tl-ov-t">Overview</span><span class="tl-num">1–${D}${cmp ? " P" : ""}</span></div>
      <div class="tl-ov-track" data-tl-ov="1"${tipAttr("Drag the window to pan · click to jump · gold = story, emerald = gyms, violet = ghosts, blue = rivals")}>
        <svg class="tl-ov-svg" viewBox="0 0 ${D} 36" preserveAspectRatio="none" aria-hidden="true">${bars.join("")}${twin}</svg>
        <div class="tl-ov-brush" style="left:${((s - 1) / D) * 100}%;width:${(n / D) * 100}%"><span class="tl-ov-grip"></span></div>
        <div class="tl-ov-cur" style="left:${((ca - 0.5) / D) * 100}%"></div>
      </div>
    </div>`;
  }

  function runLens(m) {
    const C = core();
    const cmp = compareOn();
    const n = windowSize();
    const s = state.winStart;
    const e = s + n - 1;
    const pacing = m.ctx.pacing;
    const lanes = cmp
      ? [
          storyLane(m, "normal", false),
          storyLane(m, "sprint", true),
          gymLane(m, "normal", false),
          gymLane(m, "sprint", true),
          rivalLane(m, "normal", false),
          rivalLane(m, "sprint", true),
          ghostLane(m, "normal", false),
          ghostLane(m, "sprint", true),
          summaryLane(m),
        ]
      : [
          storyLane(m, pacing, false),
          gymLane(m, pacing, false),
          superExpLane(m, pacing),
          rivalLane(m, pacing, false),
          ghostLane(m, pacing, false),
          forcedLane(m, pacing),
          meLane(m, pacing),
          customLane(m, pacing),
          finaleLane(m, pacing),
          gatesLane(m, pacing),
          telemetryLane(m, pacing),
        ];
    const L = lanes.length;
    const parts = [];
    const axisLbl = cmp
      ? "P · Normal W"
      : state.axis === "prog"
        ? pacing === "sprint"
          ? "P (= 2W)"
          : "P (= W)"
        : "Wave";
    parts.push(`<div class="tl-lh tl-lh-gut" style="grid-row:1;grid-column:1">${esc(axisLbl)}</div>`);
    const labelEvery = n <= 20 ? 1 : n <= 40 ? 2 : n <= 50 ? 5 : 10;
    const chLen = chapterLen();
    for (let u = s; u <= e; u++) {
      const isCh = (u - 1) % chLen === 0;
      const show = (u - s) % labelEvery === 0 || isCh;
      const label = cmp ? u : state.axis === "prog" ? C.progressionWave(u, pacing) : u;
      const curU = units(state.cursor.wave, state.cursor.pacing);
      const isCur = u >= curU[0] && u <= curU[1];
      parts.push(
        `<button type="button" class="tl-lh${isCh ? " is-ch" : ""}${isCur ? " is-cur" : ""}" style="grid-row:1;grid-column:${u - s + 2}" data-tl-act="cursor" data-wave="${u}" data-pacing="${cmp ? "normal" : pacing}" aria-label="Wave ${u}">${show ? label : ""}</button>`,
      );
    }
    for (let c = Math.floor((s - 1) / chLen); c * chLen + 1 <= e; c++) {
      if (c % 2 === 1) {
        const style = placeStyle(c * chLen + 1, (c + 1) * chLen, `2 / span ${L}`, s, e);
        if (style) {
          parts.push(`<div class="tl-zebra" style="${style}"></div>`);
        }
      }
    }
    const [cua, cub] = units(state.cursor.wave, state.cursor.pacing);
    const curStyle = placeStyle(cua, cub, `1 / span ${L + 1}`, s, e);
    if (curStyle) {
      parts.push(`<div class="tl-curband" style="${curStyle}"></div>`);
    }
    lanes.forEach((lane, i) => {
      const row = i + 2;
      parts.push(
        `<div class="tl-gut${lane.twin ? " is-twin" : ""}" style="grid-row:${row};grid-column:1"${tipAttr(lane.tip)}>${lane.gutter}</div>`,
      );
      parts.push(
        `<div class="tl-lane-bg${lane.twin ? " is-twin" : ""}${lane.cells ? " is-edit" : ""}" style="grid-row:${row};grid-column:2 / -1" data-tl-act="lanebg" data-pacing="${lane.pacing}" data-lane="${lane.id}"></div>`,
      );
      for (const it of lane.items) {
        const style = placeStyle(it.a, it.b, row, s, e, it.style || "");
        if (!style) {
          continue;
        }
        const act =
          it.passive || !it.wave ? "" : ` data-tl-act="cursor" data-wave="${it.wave}" data-pacing="${it.pacing}"`;
        parts.push(
          `<div class="tl-it ${it.cls}${it.passive ? " is-passive" : ""}" style="${style}"${act}${tipAttr(it.tip)}>${it.html}</div>`,
        );
      }
      for (const c of lane.cells || []) {
        const style = placeStyle(c.a, c.b, row, s, e);
        if (!style) {
          continue;
        }
        parts.push(
          `<button type="button" class="tl-cell ${c.cls}${c.cur ? " is-cur" : ""}${lane.twin ? " is-twin" : ""}" style="${style}" data-tl-act="cell" data-lane="${c.lane}" data-wave="${c.wave}" data-pacing="${c.pacing}" data-tl-focus="cell:${c.lane}:${c.pacing}:${c.wave}"${c.disabled ? ' aria-disabled="true"' : ""}${tipAttr(c.tip)} aria-label="${esc(c.tip)}">${c.html}</button>`,
        );
      }
    });
    const popIdx = lanes.findIndex(l => l.id === state.lanePop);
    const pop = popIdx >= 0 ? lanePopover(m, state.lanePop, popIdx, L) : "";
    const zoom = zoomOptions()
      .map(z => segBtn("zoom", z, String(z), state.zoom === z, { tip: `${z}-wave window ([ / ] keys)` }))
      .join("");
    const editHint =
      n > 20 && C.isClassicFamily(state.mode) ? '<span class="tl-chip tl-chip-amber">Zoom in to edit</span>' : "";
    return `<div class="tl-run">
      ${overviewHtml(m)}
      <div class="tl-lanes-wrap">
        <div class="tl-lanes${n > 20 ? " is-dense" : ""}" style="--tl-n:${n};--tl-lanes:${L}" role="group" aria-label="Run timeline W${s}–${e}">${parts.join("")}</div>
        ${pop}
        ${mirrorStrip()}
      </div>
      <div class="tl-runfoot">
        <button type="button" class="tl-icon-btn" data-tl-act="pan" data-v="-1" aria-label="Pan left"${tipAttr("Pan left")}>◄</button>
        <div class="tl-seg" role="group" aria-label="Zoom">${zoom}</div>
        <button type="button" class="tl-icon-btn" data-tl-act="pan" data-v="1" aria-label="Pan right"${tipAttr("Pan right")}>►</button>
        <span class="tl-num tl-runfoot-win">${cmp ? `P${s}–P${e}` : `W${s}–${e}`}</span>
        ${editHint}
        <span class="tl-bar-sp"></span>
        <span class="tl-legend"><span class="tl-lg is-legal">+</span>legal <span class="tl-lg is-warn">!</span>caveat <span class="tl-lg is-illegal">✕</span>blocked</span>
        <span class="tl-keys"${tipAttr("←/→ wave · ⇧←/→ chapter · G ghost · R rival (add / cycle stage) · [ ] zoom · / go to · Esc close")}>⌨ ← → · ⇧ · G · R · [ ] · /</span>
      </div>
    </div>`;
  }

  function lanePopover(m, id, idx, L) {
    const C = core();
    const pacing = m.ctx.pacing;
    const anchor =
      idx >= L / 2
        ? `bottom:calc((100% - 24px) * ${L - idx - 1} / ${L})`
        : `top:calc(24px + (100% - 24px) * ${idx} / ${L})`;
    let title = "";
    let body = "";
    if (id === "forced") {
      title = "Forced trainers";
      const rows = ["elite", "hell"]
        .map(diff => {
          const cad = currentCadence(diff);
          const saved = savedCadence(diff);
          return `<div class="tl-prow"><span class="tl-prow-l">${DIFF_LABEL[diff]} cadence</span>
            <span class="tl-step"><button type="button" class="tl-step-b" data-tl-act="cad-step" data-diff="${diff}" data-v="-1"${cad <= 1 ? " disabled" : ""} aria-label="Lower ${DIFF_LABEL[diff]} cadence">−</button><b class="tl-step-v${cad === saved ? "" : " is-edited"}${cad % 10 === 0 ? " is-warn" : ""}">${cad}</b><button type="button" class="tl-step-b" data-tl-act="cad-step" data-diff="${diff}" data-v="1"${cad >= 30 ? " disabled" : ""} aria-label="Raise ${DIFF_LABEL[diff]} cadence">+</button></span>
            <span class="tl-num tl-prow-v">${C.cadenceDensityPer10(cad)}/10w</span>
            ${cad === saved ? "" : `<button type="button" class="tl-revert" data-tl-act="cad-revert" data-diff="${diff}"${tipAttr(`Revert to saved (${saved})`)}>↺</button>`}</div>
            ${cad % 10 === 0 ? `<div class="tl-pwarn">⚠ ${esc(C.TIMELINE_ISSUE_DOCS.W_CADENCE_ZERO)}</div>` : ""}`;
        })
        .join("");
      body = `${rows}
        <p class="tl-pnote">🔒 Ace and Youngster are pure vanilla PokéRogue (#345): forced-trainer cadence is ignored there by design.</p>
        <p class="tl-pnote">${pacing === "sprint" ? "You are viewing Sprint: " : ""}Sprint ignores cadence and forces chapter slots (Elite slot 3, Hell slots 2–4).</p>
        <p class="tl-pnote">Shared with the Trainers tab (trainer tuning) — one Save.</p>`;
    } else if (id === "custom") {
      title = "Custom trainer windows";
      const k = m.knobs.ctr;
      const base = m.knobsBase.ctr;
      const res = C.customTrainerWindows(m.knobs, "classic", "normal");
      const resS = C.customTrainerWindows(m.knobs, "classic", "sprint");
      const stepper = (field, value, saved, step, lo, hi, label) =>
        `<div class="tl-prow"><span class="tl-prow-l">${label}</span><span class="tl-step"><button type="button" class="tl-step-b" data-tl-act="ctr-step" data-field="${field}" data-v="${-step}"${value - step < lo ? " disabled" : ""} aria-label="Decrease ${label}">−</button><b class="tl-step-v${value === saved ? "" : " is-edited"}">${value}</b><button type="button" class="tl-step-b" data-tl-act="ctr-step" data-field="${field}" data-v="${step}"${value + step > hi ? " disabled" : ""} aria-label="Increase ${label}">+</button></span>${value === saved ? "" : `<button type="button" class="tl-revert" data-tl-act="ctr-revert" data-field="${field}"${tipAttr(`Revert to saved (${saved})`)}>↺</button>`}</div>`;
      const cur = C.progressionWave(state.cursor.wave, pacing);
      const elig = eligibleTrainers(cur, state.difficulty);
      body = `${stepper("windowSize", k.windowSize, base.windowSize, 1, 1, 100, "Window size (waves)")}
        ${stepper("windowChancePct", k.windowChancePct, base.windowChancePct, 5, 0, 100, "Chance per window %")}
        <p class="tl-pnote">≈ <b class="tl-num">${res.expected}</b> per Classic run · ≈ <b class="tl-num">${resS.expected}</b> per Sprint run.</p>
        ${res.tailPastFinal ? `<div class="tl-pwarn">ℹ ${esc(C.TIMELINE_ISSUE_DOCS.W_CT_WINDOW_TAIL)}</div>` : ""}
        <div class="tl-psub">Eligible at W${state.cursor.wave} (P${cur}) on ${DIFF_LABEL[state.difficulty]}: ${elig.length}</div>
        <div class="tl-chips">${elig
          .slice(0, 10)
          .map(
            t =>
              `<button type="button" class="tl-chip tl-chip-link" data-tl-act="link" data-tab="customtrainers" data-key="trainerKey" data-id="${esc(t.id ?? t.key ?? "")}"${tipAttr(`P${t.minWave ?? 1}–${t.maxWave ?? "∞"} · weight ${t.weight ?? "?"}`)}>${esc(t.name || t.id || "Trainer")}</button>`,
          )
          .join("")}${elig.length > 10 ? `<span class="tl-chip">+${elig.length - 10}</span>` : ""}</div>`;
    } else if (id === "me") {
      title = `Mystery Encounters · ${PACE_LABEL[pacing]}`;
      body = meControls(m, pacing) + meCustomList(m, pacing);
    } else if (id === "finale") {
      title = `Finale routing · ${PACE_LABEL[pacing]}`;
      body = finaleControls(m, pacing);
    } else if (id === "telemetry") {
      title = "Telemetry";
      const windows = state.telemetry.data?.windows || {};
      const opts = TELE_WINDOWS.map(
        ([k, label]) =>
          `<option value="${k}"${state.telemetry.window === k ? " selected" : ""}${windows[k] ? "" : " disabled"}>${esc(windows[k]?.label || label)}${windows[k] ? "" : " (no data)"}</option>`,
      ).join("");
      const dRow = teleDifficultyRow();
      body = `<div class="tl-prow"><span class="tl-prow-l">Window</span><select class="tl-select" data-tl-in="tele-window" data-tl-focus="tele-window"${state.telemetry.data ? "" : " disabled"}>${opts}</select></div>
        ${dRow ? `<p class="tl-pnote">${DIFF_LABEL[state.difficulty]}: <b class="tl-num">${dRow.runs}</b> runs · win rate <b class="tl-num">${Math.round((dRow.winRate || 0) * 100)}%</b> · median P<b class="tl-num">${num(dRow.medianWave)}</b></p>` : `<p class="tl-pnote">No live runs in this window yet.</p>`}
        <label class="tl-check"><input type="checkbox" data-tl-in="tele-sim"${state.telemetry.simulated ? " checked" : ""} /> Simulated pressure <span class="tl-chip tl-chip-amber">Simulated · not player data</span></label>
        <p class="tl-pnote">Heuristic weights (not tuned on player data): 0.4 × forced fights per wave + 0.3 × BST-cap jump / 60 + 0.3 × boss level over the EXP cap / 10. Solid = draft, dotted = saved.</p>
        <p class="tl-pnote">Hotspots are 10-wave progression bands, top 18 globally, with no pacing or mode split.</p>`;
    }
    return `<div class="tl-pop" style="${anchor}" role="dialog" aria-label="${esc(title)}">
      <div class="tl-pop-h"><span>${esc(title)}</span><button type="button" class="tl-icon-btn" data-tl-act="pop-close" aria-label="Close">✕</button></div>
      <div class="tl-pop-b">${body}</div>
    </div>`;
  }

  function mirrorStrip() {
    const mi = state.mirror;
    if (!mi) {
      return "";
    }
    const chips = mi.moves
      .map(mv => {
        const cls = mv.to === null ? "is-drop" : mv.to === mv.ideal ? "is-exact" : "is-shift";
        const reason = REASON_SHORT[mv.reason] || mv.reason;
        const text =
          mv.to === mv.ideal
            ? `${mv.from}→${mv.to}`
            : mv.to === null
              ? `${mv.from}→${mv.ideal} ✕ ${reason} → dropped`
              : `${mv.from}→${mv.ideal} ✕ ${reason} → ${mv.to}`;
        const tip =
          mv.to === null
            ? `No legal Sprint wave within ±3 of W${mv.ideal}; this ${mi.kind} is dropped.`
            : mv.to === mv.ideal
              ? `Normal W${mv.from} maps exactly to Sprint W${mv.to}.`
              : `Ideal Sprint W${mv.ideal} is blocked (${core().TIMELINE_ISSUE_DOCS[mv.reason] || mv.reason}); nearest legal wave W${mv.to}.`;
        return `<span class="tl-mv ${cls}"${tipAttr(tip)}>${esc(text)}</span>`;
      })
      .join("");
    const issueTxt =
      mi.newIssues > 0
        ? `+${mi.newIssues} new issue${mi.newIssues === 1 ? "" : "s"}`
        : mi.newIssues < 0
          ? `${-mi.newIssues} fewer issues`
          : "no new issues";
    return `<div class="tl-mirror" role="dialog" aria-label="Mirror to Sprint preview">
      <div class="tl-mirror-h">
        <b>Mirror ${mi.kind === "ghost" ? "ghosts" : "extra rivals"} → Sprint · ${DIFF_LABEL[mi.diff]}</b>
        <span class="tl-chip">count ${mi.countBefore} → ${mi.countAfter}</span>
        <span class="tl-chip"${tipAttr("Sprint entries on exactly the same progression wave as a Normal entry")}>exact P ${mi.parityBefore} → ${mi.parityAfter}</span>
        <span class="tl-chip ${mi.newErrorsAfter > 0 ? "tl-chip-red" : mi.newIssues > 0 ? "tl-chip-amber" : "tl-chip-emerald"}">${esc(issueTxt)}</span>
        ${mi.overCap > 0 ? `<span class="tl-chip tl-chip-amber">${mi.overCap} over the Sprint cap, trimmed</span>` : ""}
        <span class="tl-bar-sp"></span>
        <button type="button" class="tl-btn tl-btn-emerald" data-tl-act="mirror-apply"${mi.newErrorsAfter > 0 ? ` aria-disabled="true"${tipAttr("Resolve the new errors first")}` : ""}>✓ Apply</button>
        <button type="button" class="tl-btn" data-tl-act="mirror-cancel">Cancel</button>
      </div>
      <div class="tl-mirror-moves">${chips || '<span class="tl-pnote">Nothing to mirror.</span>'}</div>
    </div>`;
  }

  // ---- Shared rule controls (Mode Matrix rules tab + lane popovers) ------------------------
  function revertBtn(path, saved) {
    return `<button type="button" class="tl-revert" data-tl-act="ov-revert" data-path="${esc(path.join("."))}"${tipAttr(`Revert to saved (${fmtVal(saved)})`)} aria-label="Revert">↺</button>`;
  }

  function meControls(m, pacing) {
    const C = core();
    const R = C.TIMELINE_RANGES;
    const p = m.r.pacing[pacing];
    const s = m.rLive.pacing[pacing];
    const issues = m.issues.filter(
      i => i.pacing === pacing && (i.code === "W_ME_TARGET_INFEASIBLE" || i.code === "W_ME_INTO_E4"),
    );
    return `<div class="tl-prow"><span class="tl-prow-l"${tipAttr(pacing === "normal" ? "Normal ME max is limited to 100–180 (D2): 89 encounters hard-cap themselves at W180." : "Sprint ME max 50–95.")}>ME max wave</span>
        <input type="number" class="tl-num-in" data-tl-in="pace-field" data-pace="${pacing}" data-field="mysteryEncounterMaxWave" data-tl-focus="me-max-${pacing}" min="${R.mysteryEncounterMaxWave[pacing][0]}" max="${R.mysteryEncounterMaxWave[pacing][1]}" step="1" value="${p.mysteryEncounterMaxWave}" />
        <span class="tl-num tl-prow-v">${R.mysteryEncounterMaxWave[pacing][0]}–${R.mysteryEncounterMaxWave[pacing][1]}</span>
        ${p.mysteryEncounterMaxWave === s.mysteryEncounterMaxWave ? "" : revertBtn(["pacing", pacing, "mysteryEncounterMaxWave"], s.mysteryEncounterMaxWave)}</div>
      <div class="tl-prow"><span class="tl-prow-l">ME target / run</span>
        <input type="number" class="tl-num-in" data-tl-in="pace-field" data-pace="${pacing}" data-field="mysteryEncounterTarget" data-tl-focus="me-target-${pacing}" min="${R.mysteryEncounterTarget[pacing][0]}" max="${R.mysteryEncounterTarget[pacing][1]}" step="1" value="${p.mysteryEncounterTarget}" />
        <span class="tl-num tl-prow-v">${R.mysteryEncounterTarget[pacing][0]}–${R.mysteryEncounterTarget[pacing][1]}</span>
        ${p.mysteryEncounterTarget === s.mysteryEncounterTarget ? "" : revertBtn(["pacing", pacing, "mysteryEncounterTarget"], s.mysteryEncounterTarget)}</div>
      ${issues.map(i => `<div class="tl-pwarn">⚠ ${esc(i.message)}</div>`).join("")}`;
  }

  function meCustomList(m, pacing) {
    const max = m.r.pacing[pacing].mysteryEncounterMaxWave;
    const list = customEncounters();
    if (list.length === 0) {
      return '<p class="tl-pnote">No custom encounters.</p>';
    }
    return `<div class="tl-psub">Custom encounters (raw waves)</div><div class="tl-chips">${list
      .map(enc => {
        const lo = Number(enc.waveRange.min);
        const hi = Number(enc.waveRange.max ?? lo);
        const unreach = lo > max;
        return `<button type="button" class="tl-chip tl-chip-link${unreach ? " is-dim" : ""}" data-tl-act="link" data-tab="encounters" data-key="encounterId" data-id="${esc(enc.slug || enc.id || "")}"${tipAttr(`${enc.title || enc.slug}: W${lo}–${hi}${unreach ? ` — unreachable in ${PACE_LABEL[pacing]} (ME max W${max})` : hi > max ? ` — W${max + 1}+ unreachable` : ""}`)}>${esc(enc.title || enc.slug || "Encounter")} <span class="tl-num">${lo}–${hi}</span></button>`;
      })
      .join("")}</div>`;
  }

  function finaleControls(m, pacing) {
    const C = core();
    const cur = m.r.pacing[pacing].finaleRoutingStartWave;
    const saved = m.rLive.pacing[pacing].finaleRoutingStartWave;
    const chips = C.TIMELINE_RANGES.finaleRoutingStartWave[pacing]
      .map(v =>
        segBtn("finale-set", `${pacing}:${v}`, `W${v}`, cur === v, {
          tip: `World-map routing steers toward the END from W${v} (${C.TIMELINE_DEFAULTS.locked.finalWave[pacing] - v} waves before the finale).`,
        }),
      )
      .join("");
    return `<div class="tl-prow"><span class="tl-prow-l">${PACE_LABEL[pacing]} routing start</span>${cur === saved ? "" : revertBtn(["pacing", pacing, "finaleRoutingStartWave"], saved)}</div><div class="tl-seg tl-seg-full">${chips}</div>
      <p class="tl-pnote">🔒 END entry W${C.endEntryWave(pacing)} and the W${C.TIMELINE_DEFAULTS.locked.finalWave[pacing]} finale are locked. Biome &amp; World reads this live (unsaved) value.</p>`;
  }

  // ---- Rendering: ② Curve Lab ---------------------------------------------------------------
  function curveCtx() {
    const C = core();
    const pace = state.curve.pace || (state.mode === "daily" ? "daily" : effPacing());
    if (pace === "daily") {
      return { mode: "daily", pacing: "normal", difficulty: state.difficulty, seedB: state.seed === "B", pace };
    }
    let mode = state.mode;
    if (pace === "sprint" && !C.sprintCapable(mode)) {
      mode = "classic";
    }
    if (pace === "normal" && (mode === "daily" || mode === "showdown")) {
      mode = "classic";
    }
    return { mode, pacing: pace, difficulty: state.difficulty, seedB: state.seed === "B", pace };
  }

  function curveSeries(ctx, r, knobs) {
    const C = core();
    const final = C.finalWaveFor(ctx.mode, ctx.pacing);
    const isHell = ctx.difficulty === "hell";
    const pts = [];
    for (let w = 1; w <= final; w++) {
      const dw = C.difficultyWave(w, ctx.mode, ctx.pacing);
      const pw = C.progressionWave(w, ctx.pacing);
      const base = C.enemyLevelBase(dw, knobs);
      const isFinal = C.isWaveFinal(w, ctx.mode, ctx.pacing) && C.isClassicFamily(ctx.mode);
      const band = C.bossLevelBand(dw, knobs, isFinal);
      pts.push({
        w,
        pw,
        dw,
        enemy: base,
        boss: (band[0] + band[1]) / 2,
        bossLo: band[0],
        bossHi: band[1],
        isBoss: C.isBossWave(w, ctx.mode, ctx.pacing),
        exp: C.playerExpCap(w, ctx.mode, ctx.pacing),
        bstElite: C.bstCapAt(pw, "elite", false, knobs),
        bstHell: C.bstCapAt(pw, "hell", false, knobs),
        move: C.earlyMovePowerMult(w, ctx.mode, ctx.pacing, r) * 100,
        hcap: isHell ? C.hellHandicapAt(pw, r) : C.hellHandicapAt(pw, r),
        tier: C.rewardTierAt(w, ctx.pacing, knobs),
        str: C.trainerStrengthFrac(pw, ctx.difficulty, knobs) * 100,
      });
    }
    return pts;
  }

  const niceCeil = (v, step) => Math.ceil(v / step) * step;

  function pathFor(pts, xf, yf, key, { step = false } = {}) {
    let d = "";
    let open = false;
    let lastY = 0;
    for (const p of pts) {
      const v = p[key];
      if (v === null || v === undefined || !Number.isFinite(v)) {
        open = false;
        continue;
      }
      const x = xf(p).toFixed(1);
      const y = yf(v).toFixed(1);
      if (!open) {
        d += `M${x} ${y}`;
        open = true;
      } else if (step) {
        d += `H${x}V${y}`;
      } else {
        d += `L${x} ${y}`;
      }
      lastY = y;
    }
    void lastY;
    return d;
  }

  function curveDomain(edited, base, knobs) {
    if (state.curve.drag && state.curve.frozen) {
      return state.curve.frozen;
    }
    const show = state.curve.show;
    let levelMax = 20;
    for (const pts of [edited, base]) {
      for (const p of pts) {
        if (show.enemy) {
          levelMax = Math.max(levelMax, p.enemy);
        }
        if (show.boss) {
          levelMax = Math.max(levelMax, p.bossHi);
        }
        if (show.exp) {
          levelMax = Math.max(levelMax, p.exp);
        }
      }
    }
    levelMax = niceCeil(levelMax * 1.04, levelMax > 120 ? 50 : 25);
    const caps = [];
    for (const ladder of [show.bstElite ? knobs.eliteBstCaps : [], show.bstHell ? knobs.hellBstCaps : []]) {
      for (const [, cap] of ladder) {
        caps.push(cap);
      }
    }
    const bstLo = caps.length > 0 ? Math.floor((Math.min(...caps) - 60) / 50) * 50 : 300;
    const bstHi = caps.length > 0 ? niceCeil(Math.max(...caps) + knobs.bstBossHeadroom + 40, 50) : 800;
    return { levelMax, bstLo, bstHi };
  }

  function curveChart(m, cc, edited, base) {
    const C = core();
    const show = state.curve.show;
    const W = state.curve.size.w;
    const H = state.curve.size.h;
    const minor = MINOR_CURVES.some(k => show[k]);
    const ML = 46;
    const MR = 52;
    const MT = 22;
    const MB = 22;
    const stripH = minor ? 54 : 0;
    const gap = minor ? 14 : 0;
    const plotW = Math.max(80, W - ML - MR);
    const plotH = Math.max(60, H - MT - MB - stripH - gap);
    const prog = state.curve.axis === "prog";
    const xv = p => (prog ? p.pw : p.w);
    const x0 = xv(edited[0]);
    const x1 = xv(edited.at(-1));
    const X = v => ML + (x1 === x0 ? plotW / 2 : ((v - x0) / (x1 - x0)) * plotW);
    const XP = p => X(xv(p));
    const dom = curveDomain(edited, base, m.knobs);
    const YL = v => MT + plotH - (v / dom.levelMax) * plotH;
    const YB = v => MT + plotH - ((v - dom.bstLo) / (dom.bstHi - dom.bstLo)) * plotH;
    const stripTop = MT + plotH + gap;
    const YS = v => stripTop + stripH - (clamp(v, 0, 100) / 100) * stripH;
    state.curve.scale = { ML, MT, plotW, plotH, x0, x1, prog, dom, stripTop, stripH, W, H };
    const g = [];
    // grid + axes
    const lvlStep = dom.levelMax > 200 ? 50 : dom.levelMax > 100 ? 25 : 10;
    for (let v = 0; v <= dom.levelMax; v += lvlStep) {
      g.push(
        `<line class="tl-cg" x1="${ML}" x2="${ML + plotW}" y1="${YL(v).toFixed(1)}" y2="${YL(v).toFixed(1)}"/><text class="tl-ct tl-ct-l" x="${ML - 6}" y="${(YL(v) + 3).toFixed(1)}">${v}</text>`,
      );
    }
    if (show.bstElite || show.bstHell) {
      const bstStep = dom.bstHi - dom.bstLo > 300 ? 100 : 50;
      for (let v = Math.ceil(dom.bstLo / bstStep) * bstStep; v <= dom.bstHi; v += bstStep) {
        g.push(`<text class="tl-ct tl-ct-b" x="${ML + plotW + 6}" y="${(YB(v) + 3).toFixed(1)}">${v}</text>`);
      }
      g.push(`<text class="tl-ct tl-ct-b tl-ct-axis" x="${ML + plotW + 6}" y="${MT - 9}">BST</text>`);
    }
    g.push(`<text class="tl-ct tl-ct-l tl-ct-axis" x="${ML - 6}" y="${MT - 9}">Lv</text>`);
    const xStep = x1 - x0 > 120 ? 20 : x1 - x0 > 60 ? 10 : 5;
    for (let v = Math.ceil(x0 / xStep) * xStep; v <= x1; v += xStep) {
      g.push(
        `<line class="tl-cg is-v" x1="${X(v).toFixed(1)}" x2="${X(v).toFixed(1)}" y1="${MT}" y2="${MT + plotH}"/><text class="tl-ct tl-ct-x" x="${X(v).toFixed(1)}" y="${H - 6}">${prog ? "P" : "W"}${v}</text>`,
      );
    }
    // milestone ticks
    const msWaves = cc.mode === "daily" ? [10, 20, 30, 40, 45, 50] : C.MILESTONE_WAVES[cc.pacing];
    for (const w of msWaves) {
      const p = edited.find(pt => pt.w === w);
      if (p) {
        g.push(
          `<line class="tl-cms" x1="${XP(p).toFixed(1)}" x2="${XP(p).toFixed(1)}" y1="${MT}" y2="${MT + plotH}"/>`,
        );
      }
    }
    // boss band shading (edited)
    if (show.boss) {
      const top = edited.map(p => `${XP(p).toFixed(1)},${YL(p.bossHi).toFixed(1)}`);
      const bot = edited
        .slice()
        .reverse()
        .map(p => `${XP(p).toFixed(1)},${YL(p.bossLo).toFixed(1)}`);
      g.push(`<polygon class="tl-cband" points="${top.join(" ")} ${bot.join(" ")}"/>`);
    }
    const series = [];
    const add = (key, yf, cls, opts = {}) => {
      series.push(`<path class="tl-cv ${cls} is-base" d="${pathFor(base, XP, yf, key, opts)}"/>`);
      series.push(`<path class="tl-cv ${cls}" d="${pathFor(edited, XP, yf, key, opts)}"/>`);
    };
    if (show.enemy) {
      add("enemy", YL, "c-enemy");
    }
    if (show.boss) {
      add("boss", YL, "c-boss");
    }
    if (show.exp) {
      add("exp", YL, "c-exp", { step: true });
    }
    const handles = [];
    const ladderLayer = (key, field, flag, cls) => {
      if (!show[flag]) {
        return;
      }
      add(flag, YB, cls, { step: true });
      const ladder = m.knobs[field];
      const scale = C.TIMELINE_DEFAULTS.locked.progressionScale[cc.pacing];
      const lastRow = ladder.at(-1);
      if (lastRow) {
        const endW = Math.floor(lastRow[0] / scale);
        const p = edited.find(pt => pt.w === endW);
        if (p && endW < edited.length) {
          const uncapLbl = `${field === "hellBstCaps" ? "Hell" : "Elite"} uncapped ▸`;
          const uncapX = Math.min(ML + plotW - 76, XP(p) + 10);
          series.push(
            `<line class="tl-cv ${cls} is-uncap" x1="${XP(p).toFixed(1)}" x2="${(ML + plotW).toFixed(1)}" y1="${YB(lastRow[1]).toFixed(1)}" y2="${YB(lastRow[1]).toFixed(1)}"/><text class="tl-ct tl-ct-unc ${cls}" x="${uncapX.toFixed(1)}" y="${(YB(lastRow[1]) - 5).toFixed(1)}">${uncapLbl}</text>`,
          );
        }
      }
      ladder.forEach(([maxWave, cap], row) => {
        const w = maxWave / scale;
        if (!Number.isInteger(w)) {
          return;
        }
        const p = edited.find(pt => pt.w === w);
        if (!p) {
          return;
        }
        const x = XP(p).toFixed(1);
        const y = YB(cap).toFixed(1);
        handles.push(
          `<g class="tl-hdl ${cls}" data-tl-handle="bst" data-key="${key}" data-row="${row}" tabindex="-1"><rect class="tl-hdl-hit" x="${(XP(p) - 14).toFixed(1)}" y="${(YB(cap) - 14).toFixed(1)}" width="28" height="28"/><rect class="tl-hdl-dot" x="${(XP(p) - 5).toFixed(1)}" y="${(YB(cap) - 5).toFixed(1)}" width="10" height="10"/><title>${esc(`${field === "hellBstCaps" ? "Hell" : "Elite"} ladder row ${row + 1}: up to P${maxWave} → BST ${cap}. Drag up/down.`)}</title></g>`,
        );
        void x;
        void y;
      });
    };
    ladderLayer("er.elite.bstCaps", "eliteBstCaps", "bstElite", "c-bste");
    ladderLayer("er.hell.bstCaps", "hellBstCaps", "bstHell", "c-bsth");
    if (minor) {
      g.push(
        `<rect class="tl-cstrip" x="${ML}" y="${stripTop}" width="${plotW}" height="${stripH}"/><text class="tl-ct tl-ct-l" x="${ML - 6}" y="${stripTop + 8}">100%</text><text class="tl-ct tl-ct-l" x="${ML - 6}" y="${stripTop + stripH}">0</text>`,
      );
      if (show.move) {
        add("move", YS, "c-move");
      }
      if (show.hcap) {
        const maxH = Math.max(
          1,
          ...m.r.difficulty.hellLevelHandicap.map(s => s.levels),
          ...m.rLive.difficulty.hellLevelHandicap.map(s => s.levels),
        );
        const yh = v => YS((v / maxH) * 100);
        add("hcap", yh, "c-hcap", { step: true });
      }
      if (show.tier) {
        add("tier", v => YS(v * 10), "c-tier", { step: true });
      }
      if (show.str) {
        add("str", YS, "c-str");
      }
    }
    if (show.enemy) {
      for (const target of [100, 200]) {
        const p = edited.find(pt => pt.dw === target);
        if (!p) {
          continue;
        }
        handles.push(
          `<g class="tl-hdl c-enemy" data-tl-handle="lvl${target}" tabindex="-1"><circle class="tl-hdl-hit" cx="${XP(p).toFixed(1)}" cy="${YL(p.enemy).toFixed(1)}" r="14"/><circle class="tl-hdl-dot" cx="${XP(p).toFixed(1)}" cy="${YL(p.enemy).toFixed(1)}" r="6"/><text class="tl-ct tl-hdl-lbl" x="${(XP(p) - 10).toFixed(1)}" y="${(YL(p.enemy) - 12).toFixed(1)}">Lv ${num(p.enemy)}</text><title>${esc(`Enemy level target at difficulty wave ${target}: ${num(p.enemy)}. Drag to reshape the curve (solves slope + divisor).`)}</title></g>`,
        );
      }
    }
    return `<svg class="tl-chart-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Difficulty curves">
      ${g.join("")}${series.join("")}${handles.join("")}
      <line class="tl-cross" x1="-10" x2="-10" y1="${MT}" y2="${MT + plotH + gap + stripH}"/>
    </svg>`;
  }

  function curveLens(m) {
    const C = core();
    const cc = curveCtx();
    const edited = curveSeries(cc, m.r, m.knobs);
    const base = curveSeries(cc, m.rLive, m.knobsBase);
    state.curve.cache = { cc, edited, base };
    const toggles = CURVES.map(
      c =>
        `<button type="button" class="tl-ctog ${c.cls}${state.curve.show[c.key] ? " is-on" : ""}" data-tl-act="curve-toggle" data-v="${c.key}" aria-pressed="${state.curve.show[c.key]}"><i class="tl-ctog-sw" aria-hidden="true"></i>${esc(c.label)}${c.key === "exp" && C.milestones(cc, m.r, m.knobs).some(r => r.bossOverCap) ? '<span class="tl-ctog-warn" aria-label="boss over cap">⚠</span>' : ""}</button>`,
    ).join("");
    const axis = [
      ["run", "Run"],
      ["prog", "Prog"],
    ]
      .map(([v, l]) => segBtn("curve-axis", v, l, state.curve.axis === v))
      .join("");
    const paces = [
      ["normal", "Normal"],
      ["sprint", "Sprint"],
      ["daily", "Daily"],
    ]
      .map(([v, l]) => segBtn("curve-pace", v, l, cc.pace === v))
      .join("");
    const daily = m.issues.find(i => i.code === "W_DAILY_IMMEDIATE");
    return `<div class="tl-curve">
      <div class="tl-curve-bar">
        <div class="tl-ctogs" role="group" aria-label="Curves">${toggles}</div>
        <span class="tl-bar-sp"></span>
        ${daily ? `<span class="tl-chip tl-chip-amber"${tipAttr(daily.message)}>⚠ affects today's Daily now</span>` : ""}
        <div class="tl-seg" role="group" aria-label="Curve axis">${axis}</div>
        <div class="tl-seg" role="group" aria-label="Curve pacing">${paces}</div>
      </div>
      <div class="tl-chart-wrap" data-tl-chart="1">
        ${curveChart(m, cc, edited, base)}
        <div class="tl-chart-tip" hidden></div>
        <div class="tl-chart-legend"><span><i class="is-solid"></i>draft</span><span><i class="is-dot"></i>saved</span><span><i class="is-band"></i>boss band</span></div>
      </div>
      ${milestoneTable(m, cc)}
    </div>`;
  }

  function milestoneTable(m, cc) {
    const C = core();
    const rows = C.milestones(cc, m.r, m.knobs);
    const base = C.milestones(cc, m.rLive, m.knobsBase);
    const bstName = `BST cap (${DIFF_LABEL[cc.difficulty]})`;
    const metrics = [
      ["Enemy base Lv", r => r.enemyBase, 1, false],
      ["Boss band", r => r.bossBand, 0, false],
      ["EXP cap", r => r.expCap, 0, true],
      [bstName, r => r.bstCap, 0, false],
      ["Ghosts so far", r => r.ghostsSoFar, 0, false],
      ["Rivals so far", r => r.rivalsSoFar, 0, false],
      ["Reward tier", r => r.rewardTier, 0, true],
      ["Move power %", r => r.movePowerPct, 1, true],
      ["Hell handicap", r => r.hellHandicap, 0, true],
    ];
    const head = rows
      .map(
        r =>
          `<th scope="col"><button type="button" class="tl-link" data-tl-act="goto-wave" data-wave="${r.wave}" data-pacing="${cc.pacing}">${r.label}</button></th>`,
      )
      .join("");
    const body = metrics
      .map(([name, get, digits, invert]) => {
        const cells = rows
          .map((r, i) => {
            const a = get(r);
            const b = base[i] ? get(base[i]) : a;
            if (Array.isArray(a) || name === "Boss band") {
              const txt = a ? `${a[0]}–${a[1]}` : "—";
              const warn = r.bossOverCap
                ? `<span class="tl-warn-badge"${tipAttr("Boss band top exceeds the player EXP cap by more than 6 levels")}>⚠</span>`
                : "";
              return `<td class="tl-num">${txt}${a && b ? deltaBadge(a[1], b[1], 0) : ""}${warn}</td>`;
            }
            const txt =
              a === null
                ? name === bstName && (cc.difficulty === "elite" || cc.difficulty === "hell")
                  ? "∞"
                  : "—"
                : name === "Reward tier"
                  ? roman(a)
                  : name === "Hell handicap"
                    ? a
                      ? `−${a}`
                      : "0"
                    : num(a, digits);
            return `<td class="tl-num">${txt}${deltaBadge(a, b, digits, { invert })}</td>`;
          })
          .join("");
        return `<tr><th scope="row">${esc(name)}</th>${cells}</tr>`;
      })
      .join("");
    return `<div class="tl-mstable-wrap"><table class="tl-mstable"><caption>Milestones · ${esc(cc.pace === "daily" ? "Daily" : `${C.TIMELINE_MODE_LABELS[cc.mode]} ${PACE_LABEL[cc.pacing]}`)} · ${DIFF_LABEL[cc.difficulty]} <small>▲/▼ vs saved</small></caption><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  // ---- Rendering: ③ Mode Matrix ----------------------------------------------------------------
  function matrixCells(mode, pacing, r, knobs) {
    const C = core();
    const ctx = { mode, pacing: C.effectivePacing(mode, pacing), difficulty: state.difficulty, seedB: false };
    const p = ctx.pacing;
    const diff = state.difficulty;
    const classic = C.isClassicFamily(mode);
    const sched = diff === "elite" || diff === "hell";
    const cells = {};
    const final = C.finalWaveFor(mode, p);
    cells.final = {
      sym: "🔒",
      text: isEndless(mode) ? "%250" : String(final),
      tip: "Final wave is locked (story beats hang off it).",
    };
    if (classic) {
      const both = C.gymWavesBoth(ctx, r);
      cells.gyms = {
        sym: "●",
        text: `${C.gymIntervalFor(ctx, r)} · ${p === "sprint" ? "fixed" : "A|B"}`,
        tip:
          p === "sprint"
            ? `Gyms on W${both.seedA.join("/")}`
            : `Seed A W${both.seedA.join("/")} · Seed B W${both.seedB.join("/")}`,
      };
    } else if (isEndless(mode)) {
      cells.gyms = { sym: "●", text: "30 · A", tip: "Endless keeps its 30-wave gym cycle (not editable)." };
    } else if (mode === "daily") {
      cells.gyms = { sym: "○", text: "bosses", tip: "Daily has trainer bosses on W20/30/40, no gym cycle." };
    } else {
      cells.gyms = { sym: "○", text: "—", tip: "No gyms." };
    }
    cells.story = classic
      ? { sym: "🔒", text: String(C.fixedBattleWaves(mode, p).length), tip: "Scripted story battles (locked)." }
      : { sym: "○", text: "—", tip: "No story battles." };
    if (classic) {
      cells.ghosts = sched
        ? {
            sym: "●",
            text: String(C.ghostWavesFor(r, p, diff).length),
            tip: `${DIFF_LABEL[diff]} ghost waves (${PACE_LABEL[p]}).`,
          }
        : { sym: "🔒", text: "0", tip: "Ace/Youngster are pure vanilla (#345): no ghost schedule." };
      cells.rivals = {
        sym: sched ? "●" : "🔒",
        text: `${C.CANONICAL_RIVALS[p].length}+${C.extraRivalsFor(r, p, diff).length}`,
        tip: "Canonical (locked) + extra rivals.",
      };
    } else if (mode === "daily") {
      // A2: every Daily starts on Normal pacing at the default (Ace) difficulty, which has no ghost or extra-rival schedule.
      cells.ghosts = {
        sym: "○",
        text: "0",
        tip: "Daily runs at the default (Ace) difficulty: pure vanilla, no ghost waves.",
      };
      cells.rivals = { sym: "○", text: "0", tip: "Daily runs at the default (Ace) difficulty: no extra rivals." };
    } else {
      cells.ghosts = { sym: "○", text: "—", tip: "No ghosts." };
      cells.rivals = { sym: "○", text: "—", tip: "No rivals." };
    }
    if (classic && sched) {
      cells.forced =
        p === "sprint"
          ? { sym: "●", text: "slots", tip: "Sprint forces chapter slots (Elite 3, Hell 2–4); cadence is ignored." }
          : {
              sym: "●",
              text: `cad ${C.effectiveCadence(diff, knobs)}`,
              tip: `Every ${C.effectiveCadence(diff, knobs)}th wave ≈ ${C.cadenceDensityPer10(C.effectiveCadence(diff, knobs) || 0)} per 10 waves.`,
            };
    } else if (classic) {
      cells.forced = { sym: "🔒", text: "vanilla", tip: "Ace/Youngster never force trainers (#345)." };
    } else {
      cells.forced = { sym: "○", text: "—", tip: "No forced trainers." };
    }
    const [mmin, mmax] = C.meLegalWaves(mode, p, r);
    cells.mes =
      mmax > 0
        ? { sym: "●", text: `${mmin}–${mmax}·${C.meTarget(mode, p, r)}`, tip: "ME window · target per run." }
        : { sym: "○", text: "[0,0]", tip: "No Mystery Encounters in this mode." };
    cells.finale = classic
      ? {
          sym: "●",
          text: `W${C.finaleStartFor(p, r)}`,
          tip: `World-map routing from W${C.finaleStartFor(p, r)}; END entry W${C.endEntryWave(p)} (locked).`,
        }
      : { sym: "○", text: "—", tip: "No finale routing." };
    cells.power =
      mode === "showdown"
        ? {
            sym: "○",
            text: "exempt",
            tip: "Showdown is exempt from early move power (Appendix A3 fix): its wave-1 duel deals full power.",
          }
        : {
            sym: "●",
            text: `W${r.pacing[p].earlyMovePowerCapWave}·${r.pacing.earlyMovePowerStartPct}%`,
            tip: `Moves start at ${r.pacing.earlyMovePowerStartPct}% power and reach 100% at W${r.pacing[p].earlyMovePowerCapWave}.${mode === "daily" ? " Daily resets to Normal pacing (Appendix A2 fix)." : mode === "fun" && p === "sprint" ? " Fun follows Sprint (Appendix A1 fix)." : ""}`,
          };
    const hash = C.computeTimelineHash(state.draft);
    if (mode === "coop") {
      cells.hash = {
        sym: "●",
        text: hash === "vanilla" ? "vanilla" : hash.slice(0, 6),
        tip: "Co-op parity gate: both players must run the same timeline hash (Normal pacing only).",
      };
    } else if (classic || mode === "daily") {
      cells.hash = {
        sym: "●",
        text: "pinned",
        tip: `Each new run pins the rules + hash ${hash === "vanilla" ? "vanilla" : hash.slice(0, 8)}${mode === "daily" ? "; Daily uses the deferred payload until 00:00 UTC" : ""}.`,
      };
    } else {
      cells.hash = { sym: "○", text: "—", tip: "No timeline pin." };
    }
    return cells;
  }

  function matrixLens(m) {
    const C = core();
    const cols = [
      ["final", "Final 🔒"],
      ["gyms", "Gyms"],
      ["story", "Story 🔒"],
      ["ghosts", "Ghosts"],
      ["rivals", "Rivals"],
      ["forced", "Forced"],
      ["mes", "MEs"],
      ["finale", "Finale"],
      ["power", "Early pwr"],
      ["hash", "Hash"],
    ];
    const head = cols.map(([, label]) => `<th scope="col">${esc(label)}</th>`).join("");
    const body = MATRIX_ROWS.map(([mode, pacing]) => {
      const draft = matrixCells(mode, pacing, m.r, m.knobs);
      const saved = matrixCells(mode, pacing, m.rLive, m.knobsBase);
      const isCur = state.mode === mode && m.ctx.pacing === pacing;
      const name = `${C.TIMELINE_MODE_LABELS[mode]}${pacing === "sprint" ? " Sprint" : ""}`;
      const tds = cols
        .map(([key]) => {
          const c = draft[key];
          const drift = key !== "hash" && c.text !== saved[key].text;
          const sym = drift ? "⚠" : c.sym;
          const cls = sym === "●" ? "is-on" : sym === "○" ? "is-na" : sym === "🔒" ? "is-lock" : "is-drift";
          return `<td class="tl-mx ${cls}"${tipAttr(`${c.tip}${drift ? ` Edited: saved ${saved[key].text} → draft ${c.text}.` : ""}`)}><span class="tl-mx-s" aria-hidden="true">${sym}</span><span class="tl-num">${esc(c.text)}</span></td>`;
        })
        .join("");
      return `<tr class="${isCur ? "is-cur" : ""}"><th scope="row"><button type="button" class="tl-mx-row" data-tl-act="matrix-focus" data-mode="${mode}" data-pacing="${pacing}"${tipAttr(`Focus ${name}`)}>${esc(name)}</button></th>${tds}</tr>`;
    }).join("");
    return `<div class="tl-matrix">
      <div class="tl-matrix-head">
        <span class="tl-sec-t">Mode Matrix · ${DIFF_LABEL[state.difficulty]}</span>
        <span class="tl-legend"><span class="tl-mx-s is-on">●</span>applies <span class="tl-mx-s is-na">○</span>n/a <span class="tl-mx-s is-lock">🔒</span>locked <span class="tl-mx-s is-drift">⚠</span>edited (drift from saved)</span>
      </div>
      <div class="tl-matrix-scroll"><table class="tl-mxt"><thead><tr><th scope="col">Mode</th>${head}</tr></thead><tbody>${body}</tbody></table></div>
      <div class="tl-matrix-foot">⚙ Editable in the <button type="button" class="tl-link" data-tl-act="drawer-tab" data-v="rules">Rules</button> panel: gym interval · finale start · ME max (≤180 Normal) / target · Sprint voucher add-on · Youngster unlock levels. Daily resets to Normal pacing and its default difficulty (A2); Fun follows Sprint (A1); Showdown is exempt from early power (A3).</div>
    </div>`;
  }

  function gymPreviewText(pacing, interval, r) {
    const C = core();
    const rr = clone(r);
    rr.pacing[pacing].gymInterval = interval;
    const both = C.gymWavesBoth({ mode: "classic", pacing, difficulty: state.difficulty, seedB: false }, rr);
    return pacing === "sprint"
      ? `Every ${interval}: W${both.seedA.join(" · ")}`
      : `Every ${interval} · Seed A: W${both.seedA.join(" · ")} · Seed B: W${both.seedB.join(" · ")}`;
  }

  function rulesTab(m) {
    const C = core();
    const R = C.TIMELINE_RANGES;
    const gymBlock = pacing => {
      const cur = m.r.pacing[pacing].gymInterval;
      const saved = m.rLive.pacing[pacing].gymInterval;
      const chips = R.gymInterval[pacing]
        .map(
          v =>
            `<button type="button" class="tl-vchip${cur === v ? " is-on" : ""}" data-tl-act="gym-set" data-pace="${pacing}" data-v="${v}" data-tl-gym-preview="${pacing}:${v}" aria-pressed="${cur === v}">${v}</button>`,
        )
        .join("");
      const issues = m.issues.filter(
        i =>
          i.pacing === pacing
          && ["W_SUPER_EXP_DESYNC", "W_GYM_COUNT_LOW", "I_TEMPLATE_GAP"].includes(i.code)
          && !i.baseline,
      );
      return `<div class="tl-rblock"><div class="tl-rblock-h">Gym interval · ${PACE_LABEL[pacing]}${cur === saved ? "" : revertBtn(["pacing", pacing, "gymInterval"], saved)}</div>
        <div class="tl-vchips">${chips}</div>
        <div class="tl-gym-preview tl-num" data-tl-gym-out="${pacing}">${esc(gymPreviewText(pacing, cur, m.r))}</div>
        ${issues.map(i => `<div class="tl-pwarn">${sevGlyph(i.severity)} ${esc(i.message)}</div>`).join("")}</div>`;
    };
    const voucher = m.r.pacing.sprintVoucherCredit;
    const voucherSaved = m.rLive.pacing.sprintVoucherCredit;
    const rates = ["youngster", "ace", "elite", "hell"]
      .map(
        diff =>
          `<div class="tl-prow"><span class="tl-prow-l">${DIFF_LABEL[diff]}</span><input type="number" class="tl-num-in" data-tl-in="vrate" data-diff="${diff}" data-tl-focus="vrate-${diff}" min="0" max="5" step="0.25" value="${voucher.rates[diff]}"${voucher.mode === "additive" ? "" : " disabled"} /><span class="tl-num tl-prow-v"${tipAttr("Expected extra vouchers per Sprint run at this rate")}>≈ +${voucher.mode === "additive" ? C.expectedSprintVoucherExtra(diff, m.r, m.knobs) : 0}/run</span></div>`,
      )
      .join("");
    const y = m.r.difficulty.youngsterInnateUnlockLevels;
    const ys = m.rLive.difficulty.youngsterInnateUnlockLevels;
    return `<div class="tl-rules">
      ${gymBlock("normal")}
      ${gymBlock("sprint")}
      <div class="tl-rblock"><div class="tl-rblock-h">Finale routing start</div>${finaleControls(m, "normal")}${finaleControls(m, "sprint")}</div>
      <div class="tl-rblock"><div class="tl-rblock-h">Mystery Encounters · Normal</div>${meControls(m, "normal")}</div>
      <div class="tl-rblock"><div class="tl-rblock-h">Mystery Encounters · Sprint</div>${meControls(m, "sprint")}</div>
      <div class="tl-rblock"><div class="tl-rblock-h">Sprint trainer voucher add-on${sameJson(voucher, voucherSaved) ? "" : revertBtn(["pacing", "sprint", "sprintVoucherCredit"], voucherSaved)}</div>
        <div class="tl-prow"><span class="tl-prow-l">Mode</span><div class="tl-seg">${segBtn("voucher-mode", "off", "Off", voucher.mode === "off")}${segBtn("voucher-mode", "additive", "Additive", voucher.mode === "additive", { tip: "Opt-in: each Sprint trainer victory adds the rate below to a voucher credit; whole credits pay out." })}</div></div>
        ${rates}
        <p class="tl-pnote">Rates 0–5 in steps of 0.25. Off by default (no production caller before this add-on).</p></div>
      <div class="tl-rblock"><div class="tl-rblock-h">Youngster free innate slots${sameJson(y, ys) ? "" : revertBtn(["difficulty", "youngsterInnateUnlockLevels"], ys)}</div>
        <div class="tl-prow"><span class="tl-prow-l">Slot 2 from Lv</span><input type="number" class="tl-num-in" data-tl-in="youngster" data-slot="slot2" data-tl-focus="y-slot2" min="2" max="99" step="1" value="${y.slot2}" /></div>
        <div class="tl-prow"><span class="tl-prow-l">Slot 3 from Lv</span><input type="number" class="tl-num-in" data-tl-in="youngster" data-slot="slot3" data-tl-focus="y-slot3" min="3" max="100" step="1" value="${y.slot3}" /></div>
        <p class="tl-pnote">Slot 2 must stay below slot 3 (2 ≤ slot 2 &lt; slot 3 ≤ 100).</p></div>
    </div>`;
  }

  // ---- Curve Lab handles tab ------------------------------------------------------------------------
  function hrow(label, input, { edited = false, revert = "", tip = "", suffix = "" } = {}) {
    return `<div class="tl-hrow${edited ? " is-edited" : ""}"${tipAttr(tip)}><span class="tl-hrow-l">${label}</span>${input}${suffix ? `<span class="tl-hrow-s">${suffix}</span>` : ""}${edited ? revert : '<span class="tl-revert-sp"></span>'}</div>`;
  }

  function balInput(key, value, { sub = "", step = 1, min, max, focus } = {}) {
    const meta = knobMeta(key);
    const lo = min ?? meta.min;
    const hi = max ?? meta.max;
    return `<input type="number" class="tl-num-in" data-tl-in="${sub ? "bal-map" : "bal"}" data-key="${esc(key)}"${sub ? ` data-sub="${esc(sub)}"` : ""} data-tl-focus="${esc(focus || `bal-${key}-${sub}`)}"${lo === undefined ? "" : ` min="${lo}"`}${hi === undefined ? "" : ` max="${hi}"`} step="${step}" value="${esc(value)}"${balApi()?.set ? "" : " disabled"} />`;
  }

  const balRevert = keys =>
    `<button type="button" class="tl-revert" data-tl-act="bal-revert" data-keys="${esc(keys.join(","))}"${tipAttr("Revert to saved")} aria-label="Revert">↺</button>`;

  function handlesTab(m) {
    const C = core();
    const k = m.knobsRaw;
    const kb = m.knobsBase;
    const l100 = round1(C.enemyLevelBase(100, k));
    const l200 = round1(C.enemyLevelBase(200, k));
    const levelEdited = k.waveSlope !== kb.waveSlope || k.quadDivisor !== kb.quadDivisor;
    const lvlRevert = balRevert(["vanilla.level.waveSlope", "vanilla.level.quadDivisor"]);
    const noBridge = balApi()?.set
      ? ""
      : '<div class="tl-pwarn">⛔ Game &amp; Balance bridge unavailable: balance handles are read-only.</div>';
    const ladder = (key, field, name) => {
      const rows = k[field]
        .map(
          ([wave, cap], row) =>
            `<div class="tl-lrow"><span class="tl-hrow-l">≤ P</span><input type="number" class="tl-num-in tl-num-sm" data-tl-in="ladder" data-key="${key}" data-row="${row}" data-col="0" data-tl-focus="ladder-${key}-${row}-0" step="1" value="${wave}"${balApi()?.set ? "" : " disabled"} aria-label="${name} row ${row + 1} up-to wave" /><span class="tl-hrow-l">BST</span><input type="number" class="tl-num-in tl-num-sm" data-tl-in="ladder" data-key="${key}" data-row="${row}" data-col="1" data-tl-focus="ladder-${key}-${row}-1" step="5" value="${cap}"${balApi()?.set ? "" : " disabled"} aria-label="${name} row ${row + 1} cap" /><span class="tl-hrow-s tl-num">${kb[field][row] && kb[field][row][1] !== cap ? `was ${kb[field][row][1]}` : ""}</span></div>`,
        )
        .join("");
      const edited = !sameJson(k[field], kb[field]);
      return `<div class="tl-rblock"><div class="tl-rblock-h">${name} BST ladder${edited ? balRevert([key]) : ""}</div>${rows}<p class="tl-pnote">Rows stay rising: each value is clamped between its neighbours. Uncapped past the last row.</p></div>`;
    };
    const hcap = m.r.difficulty.hellLevelHandicap;
    const hcapSaved = m.rLive.difficulty.hellLevelHandicap;
    const hcapRows = hcap
      .map(
        (row, i) =>
          `<div class="tl-lrow"><span class="tl-hrow-l">below P</span><input type="number" class="tl-num-in tl-num-sm" data-tl-in="hcap" data-row="${i}" data-col="belowProgressionWave" data-tl-focus="hcap-${i}-w" min="2" max="200" step="1" value="${row.belowProgressionWave}" /><span class="tl-hrow-l">−Lv</span><input type="number" class="tl-num-in tl-num-sm" data-tl-in="hcap" data-row="${i}" data-col="levels" data-tl-focus="hcap-${i}-l" min="1" max="20" step="1" value="${row.levels}" /><button type="button" class="tl-icon-btn" data-tl-act="hcap-del" data-row="${i}" aria-label="Remove row"${tipAttr("Remove this step")}>✕</button></div>`,
      )
      .join("");
    const ward = k.wardStoneFromWave;
    const span = k.waveProgressionSpan;
    const start = m.r.pacing.earlyMovePowerStartPct;
    return `<div class="tl-handles">
      ${noBridge}
      <div class="tl-rblock"><div class="tl-rblock-h">Enemy level curve${levelEdited ? lvlRevert : ""}</div>
        ${hrow("W100 enemy level", `<input type="number" class="tl-num-in" data-tl-in="lvl" data-which="100" data-tl-focus="lvl-100" min="2" max="400" step="0.5" value="${l100}"${balApi()?.set ? "" : " disabled"} />`, { tip: "Enemy base level at difficulty wave 100 (Sprint W50). Drag the emerald handle on the chart too." })}
        ${hrow("W200 enemy level", `<input type="number" class="tl-num-in" data-tl-in="lvl" data-which="200" data-tl-focus="lvl-200" min="3" max="800" step="0.5" value="${l200}"${balApi()?.set ? "" : " disabled"} />`, { tip: "Enemy base level at difficulty wave 200 (Sprint W100)." })}
        <div class="tl-derived tl-num">⇒ waveSlope ${num(k.waveSlope, 3)} · quadDivisor ${num(k.quadDivisor, 2)}${levelEdited ? ` <small>(saved ${num(kb.waveSlope, 3)} · ${num(kb.quadDivisor, 2)})</small>` : ""}</div>
        <p class="tl-pnote">Exact fit needs W200 &gt; 2 × W100 − 1 (now &gt; ${num(2 * l100 - 1)}). Otherwise the solver clamps slope 0.5–10, divisor 5–100.</p>
        ${hrow("Boss multiplier", balInput("vanilla.level.bossMult", k.bossMult, { step: 0.05 }), { edited: k.bossMult !== kb.bossMult, revert: balRevert(["vanilla.level.bossMult"]), suffix: "×" })}
      </div>
      ${ladder("er.elite.bstCaps", "eliteBstCaps", "Elite")}
      ${ladder("er.hell.bstCaps", "hellBstCaps", "Hell")}
      <div class="tl-rblock"><div class="tl-rblock-h">Gates</div>
        ${hrow("Boss BST headroom", balInput("er.elite.bstBossHeadroom", k.bstBossHeadroom), { edited: k.bstBossHeadroom !== kb.bstBossHeadroom, revert: balRevert(["er.elite.bstBossHeadroom"]), suffix: "+BST" })}
        ${hrow("Legends from (Elite)", balInput("er.elite.legendFromWave", k.legendFromWave), { edited: k.legendFromWave !== kb.legendFromWave, revert: balRevert(["er.elite.legendFromWave"]), suffix: "P" })}
        ${hrow("Megas from (non-Hell)", balInput("er.trainer.megaMinWaveNonHell", k.megaMinWaveNonHell), { edited: k.megaMinWaveNonHell !== kb.megaMinWaveNonHell, revert: balRevert(["er.trainer.megaMinWaveNonHell"]), suffix: "P" })}
        ${["ace", "elite", "hell"].map(d => hrow(`Ward Stones · ${DIFF_LABEL[d]}`, balInput("er.items.wardStoneFromWave", ward[d], { sub: d }), { edited: ward[d] !== kb.wardStoneFromWave[d], revert: balRevert(["er.items.wardStoneFromWave"]), suffix: "P" })).join("")}
        ${["elite", "hell"].map(d => hrow(`Strength span · ${DIFF_LABEL[d]}`, balInput("er.trainer.waveProgressionSpan", span[d], { sub: d }), { edited: span[d] !== kb.waveProgressionSpan[d], revert: balRevert(["er.trainer.waveProgressionSpan"]), suffix: "P" })).join("")}
      </div>
      <div class="tl-rblock"><div class="tl-rblock-h">Early move power</div>
        ${hrow("Start power", `<input type="number" class="tl-num-in" data-tl-in="start-pct" data-tl-focus="start-pct" min="10" max="100" step="1" value="${start}" />`, { edited: start !== m.rLive.pacing.earlyMovePowerStartPct, revert: revertBtn(["pacing", "earlyMovePowerStartPct"], m.rLive.pacing.earlyMovePowerStartPct), suffix: "%", tip: "Move power on wave 1; 100 turns the feature off. Showdown is exempt." })}
        ${["normal", "sprint"].map(p => hrow(`Full power at · ${PACE_LABEL[p]}`, `<input type="number" class="tl-num-in" data-tl-in="pace-field" data-pace="${p}" data-field="earlyMovePowerCapWave" data-tl-focus="cap-${p}" min="${C.TIMELINE_RANGES.earlyMovePowerCapWave[p][0]}" max="${C.TIMELINE_RANGES.earlyMovePowerCapWave[p][1]}" step="1" value="${m.r.pacing[p].earlyMovePowerCapWave}" />`, { edited: m.r.pacing[p].earlyMovePowerCapWave !== m.rLive.pacing[p].earlyMovePowerCapWave, revert: revertBtn(["pacing", p, "earlyMovePowerCapWave"], m.rLive.pacing[p].earlyMovePowerCapWave), suffix: "W" })).join("")}
      </div>
      <div class="tl-rblock"><div class="tl-rblock-h">Hell level handicap${sameJson(hcap, hcapSaved) ? "" : revertBtn(["difficulty", "hellLevelHandicap"], hcapSaved)}</div>
        ${hcapRows || '<p class="tl-pnote">No handicap: Hell enemies match the top party level from wave 1.</p>'}
        <div class="tl-hbtns"><button type="button" class="tl-btn" data-tl-act="hcap-add"${hcap.length >= C.TIMELINE_RANGES.hellHandicapRows ? " disabled" : ""}>+ Add step</button>${hcap.length > 0 ? '<button type="button" class="tl-btn" data-tl-act="hcap-none">No handicap</button>' : ""}</div>
        <p class="tl-pnote">Waves ascend, levels strictly descend (max ${C.TIMELINE_RANGES.hellHandicapRows} steps).</p>
      </div>
      <div class="tl-rblock"><div class="tl-rblock-h">Rewards</div>
        ${hrow("Waves per reward tier", balInput("er.rewards.tierEquivalentWaves", k.tierEquivalentWaves), { edited: k.tierEquivalentWaves !== kb.tierEquivalentWaves, revert: balRevert(["er.rewards.tierEquivalentWaves"]) })}
        ${hrow("Training Cache presence", balInput("er.rewards.hellTrainingPresenceRequired", k.hellTrainingPresenceRequired), { edited: k.hellTrainingPresenceRequired !== kb.hellTrainingPresenceRequired, revert: balRevert(["er.rewards.hellTrainingPresenceRequired"]), suffix: "W" })}
        <div class="tl-lrow"><span class="tl-hrow-l">Cache candy</span>${k.hellTrainingCache.map((v, i) => `<input type="number" class="tl-num-in tl-num-xs" data-tl-in="cache" data-i="${i}" data-tl-focus="cache-${i}" min="0" max="50" step="1" value="${v}"${balApi()?.set ? "" : " disabled"} aria-label="Training cache payout ${i + 1}" />`).join("")}${sameJson(k.hellTrainingCache, kb.hellTrainingCache) ? "" : balRevert(["er.rewards.hellTrainingCache"])}</div>
      </div>
      <button type="button" class="tl-btn tl-btn-wide" data-tl-act="link" data-tab="game"${tipAttr("Shiny, candy, voucher rates and every other balance knob live in Game & Balance")}>Game &amp; Balance ↗</button>
    </div>`;
  }

  // ---- Drawer ---------------------------------------------------------------------------------------
  function drawerTabs(m) {
    const tabs = [];
    if (state.lens === "curve") {
      tabs.push(["handles", "Handles"]);
    } else if (state.lens === "matrix") {
      tabs.push(["rules", "Rules"]);
    }
    tabs.push(["wave", `Wave ${state.cursor.wave}`]);
    tabs.push([
      "issues",
      `Issues ${m.newErrors > 0 ? `✕${m.newErrors}` : ""}${m.newWarnings > 0 ? ` ⚠${m.newWarnings}` : ""}`.trim(),
    ]);
    if (state.ai.proposal || state.ai.refusal || state.ai.clarify) {
      tabs.push(["ai", "✧ Forger"]);
    }
    return tabs;
  }

  function drawerHtml(m) {
    if (!state.drawerOpen) {
      return `<aside class="tl-drawer is-closed"><button type="button" class="tl-drawer-open" data-tl-act="drawer-open" aria-label="Open inspector"${tipAttr("Open the inspector")}>◂<span>Inspector</span></button></aside>`;
    }
    const tabs = drawerTabs(m);
    if (!tabs.some(t => t[0] === state.drawerTab)) {
      state.drawerTab = tabs[0][0];
    }
    let body;
    if (state.drawerTab === "handles") {
      body = handlesTab(m);
    } else if (state.drawerTab === "rules") {
      body = rulesTab(m);
    } else if (state.drawerTab === "issues") {
      body = issuesTab(m);
    } else if (state.drawerTab === "ai") {
      body = aiTab(m);
    } else {
      body = waveTab(m);
    }
    return `<aside class="tl-drawer" aria-label="Inspector">
      <div class="tl-drawer-head">
        <div class="tl-drawer-tabs" role="tablist">${tabs
          .map(
            ([key, label]) =>
              `<button type="button" role="tab" class="tl-dtab${state.drawerTab === key ? " is-on" : ""}" data-tl-act="drawer-tab" data-v="${key}" aria-selected="${state.drawerTab === key}">${esc(label)}</button>`,
          )
          .join("")}</div>
        <button type="button" class="tl-icon-btn" data-tl-act="drawer-close" aria-label="Close inspector"${tipAttr("Close (Esc)")}>✕</button>
      </div>
      <div class="tl-drawer-body" data-tl-scroll="drawer">${body}</div>
    </aside>`;
  }

  function kv(label, value, { warn = false, tip = "" } = {}) {
    return `<div class="tl-kv"${tipAttr(tip)}><span class="tl-kv-k">${esc(label)}</span><span class="tl-kv-v${warn ? " is-warn" : ""}">${value}</span></div>`;
  }

  const yn = v => (v ? '<span class="tl-yes">✓</span>' : '<span class="tl-no">✗</span>');

  function waveTab(m) {
    const C = core();
    const { wave, pacing } = state.cursor;
    const ctx = { ...m.ctx, pacing: C.effectivePacing(state.mode, pacing) };
    const snap = C.waveSnapshot(wave, ctx, m.r, m.knobs);
    const was = C.waveSnapshot(wave, ctx, m.rLive, m.knobsBase);
    const diff = state.difficulty;
    const final = maxWaveFor(ctx.pacing);
    const kind = KIND_META[snap.kind] || KIND_META.wild;
    const head = `<div class="tl-insp-h">
      <div class="tl-insp-t">WAVE ${wave} <small>· ${esc(C.TIMELINE_MODE_LABELS[state.mode])} · ${DIFF_LABEL[diff]}${ctx.pacing === "normal" ? ` · Seed ${state.seed === "both" ? "A/B" : state.seed}` : " · Sprint"}</small></div>
      <div class="tl-insp-s tl-num">Chapter ${snap.chapter} · slot ${snap.slot} · P${snap.progressionWave} · dw ${snap.difficultyWave} · Tier ${roman(snap.rewardTier)}</div>
      ${compareOn() ? `<div class="tl-insp-twin tl-num">${ctx.pacing === "sprint" ? `P${2 * wave}: Sprint W${wave} ⇄ Classic W${2 * wave}` : `P${wave}: Classic W${wave} ⇄ Sprint W${Math.ceil(wave / 2)}`}</div>` : ""}
    </div>`;
    const secs = [];
    // battle
    const battle = [kv("Type", `<b>${kind.glyph} ${esc(kind.label)}</b>`)];
    if (snap.fixedLabel) {
      battle.push(
        kv(
          "Story",
          `${esc(snap.fixedLabel)}${ctx.pacing === "sprint" ? ` <small>(Classic W${C.storySourceWave(wave, "sprint")})</small>` : ""} 🔒`,
        ),
      );
    }
    const edit = canEdit(ctx.pacing);
    if (snap.rival) {
      const ripple = m.issues.find(
        i => i.code === "W_RIVAL_STAGE_RIPPLE" && i.pacing === ctx.pacing && i.difficulty === diff,
      );
      battle.push(
        kv(
          "Rival",
          `${esc(stageLabel(snap.rival.stage))} → ER <b>${esc(snap.rival.ladder)}</b> <small>pos ${snap.rival.position}/${snap.rival.of}${snap.rival.extra ? " · extra" : " · canonical 🔒"}</small>`,
        ),
      );
      if (snap.rival.extra && edit.ok) {
        const opts = C.RIVAL_STAGES.map(
          s => `<option value="${s}"${s === snap.rival.stage ? " selected" : ""}>${esc(stageLabel(s))}</option>`,
        ).join("");
        battle.push(
          `<div class="tl-kv"><span class="tl-kv-k">Stage</span><span class="tl-kv-v"><select class="tl-select" data-tl-in="rival-stage" data-wave="${wave}" data-pacing="${ctx.pacing}" data-tl-focus="rival-stage">${opts}</select><button type="button" class="tl-btn tl-btn-danger" data-tl-act="cell" data-lane="rival" data-wave="${wave}" data-pacing="${ctx.pacing}">Remove</button></span></div>`,
        );
      }
      if (ripple) {
        battle.push(`<div class="tl-pwarn">⚠ Ripple: ${esc(ripple.message)}</div>`);
      }
    }
    if (snap.ghost) {
      const shift = m.issues.find(
        i => i.code === "W_GHOST_INDEX_SHIFT" && i.pacing === ctx.pacing && i.difficulty === diff,
      );
      battle.push(
        kv(
          "Ghost",
          `#${snap.ghost.index + 1} of ${snap.ghost.of} <small>· triple-roll slot ${snap.ghost.index}</small>${edit.ok ? ` <button type="button" class="tl-btn tl-btn-danger" data-tl-act="cell" data-lane="ghost" data-wave="${wave}" data-pacing="${ctx.pacing}">Remove</button>` : ""}`,
        ),
      );
      if (shift) {
        battle.push(`<div class="tl-pwarn">⚠ ${esc(shift.message)}</div>`);
      }
    }
    const gymTxt =
      ctx.pacing === "sprint"
        ? snap.gym.seedA
          ? "Gym leader"
          : "—"
        : `A ${snap.gym.seedA ? "✓" : "—"} · B ${snap.gym.seedB ? "✓" : "—"}`;
    battle.push(kv("Gym", `${gymTxt} <small>· template GL${snap.gym.template}</small>`));
    if (snap.superExpCharm.seedA || snap.superExpCharm.seedB) {
      battle.push(
        kv(
          "Super EXP",
          `✪ ${snap.superExpCharm.seedA && snap.superExpCharm.seedB ? "both seeds" : snap.superExpCharm.seedA ? "Seed A" : "Seed B"} 🔒`,
        ),
      );
    }
    secs.push(section("Battle", battle.join("")));
    // placement check
    if (
      C.isClassicFamily(state.mode)
      && (diff === "elite" || diff === "hell")
      && !snap.ghost
      && !snap.rival
      && snap.kind !== "fixed"
      && snap.kind !== "final"
    ) {
      const place = ["ghost", "rival"]
        .map(k => {
          const issues = C.waveLegality(wave, k, ctx.pacing, diff, m.r);
          const err = issues.filter(i => i.severity === "error");
          const soft = issues.filter(i => i.severity !== "error");
          const status =
            err.length > 0
              ? `<span class="tl-no">✕ blocked</span>`
              : soft.length > 0
                ? `<span class="tl-warn-t">! caveat</span>`
                : `<span class="tl-yes">✓ legal</span>`;
          const btn =
            err.length === 0 && edit.ok
              ? `<button type="button" class="tl-btn" data-tl-act="cell" data-lane="${k}" data-wave="${wave}" data-pacing="${ctx.pacing}">+ Add ${k}</button>`
              : "";
          return `<div class="tl-place"><div class="tl-kv"><span class="tl-kv-k">${k === "ghost" ? "Ghost here" : "Rival here"}</span><span class="tl-kv-v">${status} ${btn}</span></div>${issues.map(i => `<div class="tl-issue-mini is-${i.severity}">${sevGlyph(i.severity)} ${esc(i.message)}</div>`).join("")}</div>`;
        })
        .join("");
      secs.push(
        section("Can I put something here?", place + (edit.ok ? "" : `<p class="tl-pnote">${esc(edit.reason)}</p>`)),
      );
    }
    // enemy
    const overCap = snap.bossBand && snap.bossBand[1] > snap.expCap + 6;
    const enemy = [
      kv("Enemy base", `<b class="tl-num">Lv ${num(snap.enemyBase)}</b>${deltaBadge(snap.enemyBase, was.enemyBase)}`),
      kv("EXP cap", `<span class="tl-num">${snap.expCap}</span>`, { tip: "Player level cap (divisors are hardcoded)" }),
    ];
    if (snap.bossBand) {
      enemy.push(
        kv(
          "Boss band",
          `<span class="tl-num">${snap.bossBand[0]}–${snap.bossBand[1]}</span>${deltaBadge(snap.bossBand[1], was.bossBand?.[1], 0)}${overCap ? " ⚠ over cap" : ""}`,
          { warn: overCap },
        ),
      );
    }
    if (diff === "hell") {
      enemy.push(kv("Hell handicap", snap.hellHandicap ? `−${snap.hellHandicap} Lv vs top party` : "none"));
    }
    enemy.push(
      kv(
        "Move power",
        `<span class="tl-num">${num(snap.movePowerPct)}%</span>${deltaBadge(snap.movePowerPct, was.movePowerPct)}`,
      ),
    );
    enemy.push(kv("Trainer strength", `<span class="tl-num">${num(snap.strengthFrac * 100)}%</span>`));
    secs.push(section("Enemy", enemy.join("")));
    // gates
    const bstTxt =
      snap.bstCap === null
        ? diff === "elite" || diff === "hell"
          ? "uncapped"
          : "n/a (vanilla difficulty)"
        : `${snap.bstCap}${snap.isBoss ? " (boss)" : ""}`;
    secs.push(
      section(
        "Gates",
        [
          kv("BST cap", `<span class="tl-num">${bstTxt}</span>${deltaBadge(snap.bstCap, was.bstCap, 0)}`),
          kv("Legends", yn(snap.legendAllowed)),
          kv("Megas", yn(snap.megaAllowed)),
          kv("Ward Stones", yn(snap.wardStone)),
        ].join(""),
      ),
    );
    // run systems
    const win = snap.customTrainerWindow;
    const elig = eligibleTrainers(snap.progressionWave, diff);
    const cmes = customEncounters().filter(
      e => wave >= Number(e.waveRange.min) && wave <= Number(e.waveRange.max ?? e.waveRange.min),
    );
    const sys = [
      kv(
        "Reward tier",
        `<span class="tl-num">${roman(snap.rewardTier)}</span>${snap.trainingCache ? " · Training Cache ✓" : ""}`,
      ),
      kv("Mystery Enc.", `${yn(snap.meEligible)} <small>window ${snap.meWindow[0]}–${snap.meWindow[1]}</small>`),
      kv(
        "Custom trainer",
        win
          ? `window ${win.index + 1} <small>(W${win.from}–${win.to}) · ${win.chancePct}% · ${elig.length} eligible</small>`
          : "—",
      ),
      kv("Finale zone", snap.finaleZone ? "inside (routing to END)" : "no"),
    ];
    if (elig.length > 0) {
      sys.push(
        `<div class="tl-chips">${elig
          .slice(0, 6)
          .map(
            t =>
              `<button type="button" class="tl-chip tl-chip-link" data-tl-act="link" data-tab="customtrainers" data-key="trainerKey" data-id="${esc(t.id ?? t.key ?? "")}">${esc(t.name || t.id || "Trainer")}</button>`,
          )
          .join("")}${elig.length > 6 ? `<span class="tl-chip">+${elig.length - 6}</span>` : ""}</div>`,
      );
    }
    if (cmes.length > 0) {
      sys.push(
        `<div class="tl-chips">${cmes
          .map(
            e =>
              `<button type="button" class="tl-chip tl-chip-link" data-tl-act="link" data-tab="encounters" data-key="encounterId" data-id="${esc(e.slug || e.id || "")}">◌ ${esc(e.title || e.slug)}</button>`,
          )
          .join("")}</div>`,
      );
    }
    const band = teleBands(ctx.pacing).find(h => wave >= h.a && wave <= h.b);
    if (band) {
      sys.push(kv("Telemetry", `P${band.waveStart}–${band.waveEnd}: ${Math.round(band.share * 100)}% of wipes`));
    }
    secs.push(section("Run systems", sys.join("")));
    // issues
    const here = m.issues.filter(
      i => i.wave === wave && (!i.pacing || i.pacing === ctx.pacing) && (!i.difficulty || i.difficulty === diff),
    );
    if (here.length > 0) {
      secs.push(section("Issues", here.map(issueRow).join("")));
    }
    // vanilla vs edited
    const diffs = snapshotDiffs(was, snap);
    secs.push(
      section(
        "Vanilla vs Edited",
        diffs.length > 0
          ? diffs
              .map(
                ([k, a, b]) =>
                  `<div class="tl-vs"><span class="tl-kv-k">${esc(k)}</span><span class="tl-vs-a tl-num">${esc(a)}</span><span aria-hidden="true">→</span><span class="tl-vs-b tl-num">${esc(b)}</span></div>`,
              )
              .join("")
          : '<p class="tl-pnote">Same as the saved rules.</p>',
      ),
    );
    const links = `<div class="tl-links-row">
      <button type="button" class="tl-btn" data-tl-act="biome-link"${tipAttr("Open Biome & World at this wave")}>Biome &amp; World ↗</button>
      <button type="button" class="tl-btn" data-tl-act="link" data-tab="encounters">Encounters ↗</button>
      <button type="button" class="tl-btn" data-tl-act="link" data-tab="trainers">Trainers ↗</button>
      <button type="button" class="tl-btn" data-tl-act="link" data-tab="customtrainers">Custom Trainers ↗</button>
      <button type="button" class="tl-btn" data-tl-act="link" data-tab="game">Game &amp; Balance ↗</button>
    </div>`;
    const nav = `<div class="tl-insp-nav">
      <button type="button" class="tl-btn" data-tl-act="insp-nav" data-v="-1"${wave <= 1 ? " disabled" : ""}>◁ W${Math.max(1, wave - 1)}</button>
      <button type="button" class="tl-btn" data-tl-act="insp-nav" data-v="1"${wave >= final ? " disabled" : ""}>W${Math.min(final, wave + 1)} ▷</button>
    </div>`;
    return head + nav + secs.join("") + links;
  }

  function section(title, body) {
    return `<section class="tl-sec"><h3 class="tl-sec-t">${esc(title)}</h3>${body}</section>`;
  }

  function snapshotDiffs(a, b) {
    const rows = [];
    const add = (label, va, vb) => {
      if (!sameJson(va, vb)) {
        rows.push([
          label,
          va === null || va === undefined ? "—" : String(va),
          vb === null || vb === undefined ? "—" : String(vb),
        ]);
      }
    };
    add("Battle", KIND_META[a.kind]?.label, KIND_META[b.kind]?.label);
    add("Enemy base", num(a.enemyBase), num(b.enemyBase));
    add(
      "Boss band",
      a.bossBand ? `${a.bossBand[0]}–${a.bossBand[1]}` : null,
      b.bossBand ? `${b.bossBand[0]}–${b.bossBand[1]}` : null,
    );
    add("BST cap", a.bstCap, b.bstCap);
    add("Legends", a.legendAllowed ? "yes" : "no", b.legendAllowed ? "yes" : "no");
    add("Megas", a.megaAllowed ? "yes" : "no", b.megaAllowed ? "yes" : "no");
    add("Ward Stones", a.wardStone ? "yes" : "no", b.wardStone ? "yes" : "no");
    add("Trainer strength", `${num(a.strengthFrac * 100)}%`, `${num(b.strengthFrac * 100)}%`);
    add("Move power", `${num(a.movePowerPct)}%`, `${num(b.movePowerPct)}%`);
    add("Hell handicap", a.hellHandicap, b.hellHandicap);
    add("Reward tier", roman(a.rewardTier), roman(b.rewardTier));
    add("ME eligible", a.meEligible ? "yes" : "no", b.meEligible ? "yes" : "no");
    add("Finale zone", a.finaleZone ? "yes" : "no", b.finaleZone ? "yes" : "no");
    add(
      "Rival",
      a.rival ? `${stageLabel(a.rival.stage)} · ${a.rival.ladder}` : null,
      b.rival ? `${stageLabel(b.rival.stage)} · ${b.rival.ladder}` : null,
    );
    add(
      "Ghost",
      a.ghost ? `#${a.ghost.index + 1}/${a.ghost.of}` : null,
      b.ghost ? `#${b.ghost.index + 1}/${b.ghost.of}` : null,
    );
    add(
      "Gym",
      `A${a.gym.seedA ? "✓" : "—"} B${a.gym.seedB ? "✓" : "—"}`,
      `A${b.gym.seedA ? "✓" : "—"} B${b.gym.seedB ? "✓" : "—"}`,
    );
    add(
      "Custom window",
      a.customTrainerWindow ? `${a.customTrainerWindow.index + 1} (${a.customTrainerWindow.chancePct}%)` : null,
      b.customTrainerWindow ? `${b.customTrainerWindow.index + 1} (${b.customTrainerWindow.chancePct}%)` : null,
    );
    return rows;
  }

  function issueRow(i) {
    const where = issueWhere(i);
    const clickable = i.wave !== undefined;
    const tag = clickable ? "button" : "div";
    const attrs = clickable
      ? ` type="button" data-tl-act="issue-goto" data-wave="${i.wave}" data-pacing="${i.pacing || ""}" data-diff="${i.difficulty || ""}"`
      : "";
    return `<${tag} class="tl-issue is-${i.severity}${i.baseline ? " is-base" : ""}"${attrs}${tipAttr(core().TIMELINE_ISSUE_DOCS[i.code] || "")}><span class="tl-issue-g" aria-hidden="true">${sevGlyph(i.severity)}</span><span class="tl-issue-b"><span class="tl-issue-m">${esc(i.message)}</span><span class="tl-issue-c">${esc(i.code)}${where ? ` · ${esc(where)}` : ""}${i.baseline ? " · already in saved data" : ""}</span></span></${tag}>`;
  }

  function issuesTab(m) {
    const fresh = m.issues.filter(i => !i.baseline);
    const groups = [
      ["Errors (block Save)", fresh.filter(i => i.severity === "error")],
      ["Warnings", fresh.filter(i => i.severity === "warning")],
      ["Info", fresh.filter(i => i.severity === "info")],
      ["Already in the saved data", m.issues.filter(i => i.baseline)],
    ];
    const html = groups
      .filter(([, list]) => list.length > 0)
      .map(([title, list]) => section(`${title} · ${list.length}`, list.map(issueRow).join("")))
      .join("");
    return html || '<p class="tl-pnote">No issues. Every schedule is legal against both seed alignments.</p>';
  }

  function scheduleStrip(h) {
    const pacing = h.path[2] === "sprint" ? "sprint" : "normal";
    const final = core().TIMELINE_DEFAULTS.locked.finalWave[pacing];
    const waves = v =>
      Array.isArray(v) ? v.map(x => (isObj(x) ? Number(x.wave) : Number(x))).filter(Number.isFinite) : [];
    const before = waves(h.before);
    const after = waves(h.after);
    const dots = [];
    for (const w of before) {
      dots.push(
        `<circle cx="${w}" cy="6" r="${final > 100 ? 1.6 : 1}" class="${after.includes(w) ? "is-keep" : "is-del"}"/>`,
      );
    }
    for (const w of after) {
      dots.push(
        `<circle cx="${w}" cy="16" r="${final > 100 ? 1.6 : 1}" class="${before.includes(w) ? "is-keep" : "is-add"}"/>`,
      );
    }
    return `<svg class="tl-hunk-strip" viewBox="0 0 ${final + 1} 22" preserveAspectRatio="none" aria-hidden="true"><line x1="1" x2="${final}" y1="6" y2="6"/><line x1="1" x2="${final}" y1="16" y2="16"/>${dots.join("")}</svg>`;
  }

  function aiTab(m) {
    void m;
    const ai = state.ai;
    if (ai.clarify) {
      return `<div class="tl-prop">
        <div class="tl-prop-h"><b>✧ The Forger needs one detail</b></div>
        <p class="tl-prop-q">${esc(ai.clarify.question)}</p>
        <div class="tl-chips">${ai.clarify.options.map(o => `<button type="button" class="tl-ai-preset" data-tl-act="ai-option" data-v="${esc(o)}">${esc(o)}</button>`).join("")}</div>
        <p class="tl-pnote">Pick an option or type your answer in the Forger bar (it continues this thread).</p>
      </div>`;
    }
    if (ai.refusal) {
      return `<div class="tl-prop is-refusal">
        <div class="tl-prop-h"><b>🔒 Not possible in Option A</b></div>
        <p class="tl-prop-q">${esc(ai.refusal.message)}</p>
        ${ai.refusal.alternatives.length > 0 ? `<div class="tl-psub">Allowed alternatives</div><div class="tl-chips">${ai.refusal.alternatives.map(a => `<button type="button" class="tl-ai-preset" data-tl-act="ai-alt" data-v="${esc(a)}">${esc(a)}</button>`).join("")}</div>` : ""}
        <button type="button" class="tl-btn" data-tl-act="ai-discard">Dismiss</button>
      </div>`;
    }
    const p = ai.proposal;
    if (!p) {
      return '<p class="tl-pnote">No proposal yet.</p>';
    }
    const hashes = currentHashes();
    const turns = Math.floor(ai.history.length / 2);
    const groups = AI_FILES.map(file => [file, p.hunks.filter(h => h.file === file)]).filter(
      ([, list]) => list.length > 0,
    );
    const unknown = p.hunks.filter(h => !AI_FILES.includes(h.file));
    const hunkHtml = h => {
      const allowed = hunkAllowed(h);
      const stale = hunkStale(h, p, hashes);
      const disabled = !allowed || stale || p.blocked;
      const checked = Boolean(ai.checked[h.id]) && !disabled;
      const deps = depsOf(p, h.id);
      const hunkIssues = [...(p.validation?.errors || []), ...(p.validation?.warnings || [])].filter(
        i => i.hunk === h.id,
      );
      return `<label class="tl-hunk${checked ? "" : " is-unchecked"}${stale ? " is-stale" : ""}">
        <input type="checkbox" data-tl-in="ai-hunk" data-id="${esc(h.id)}"${checked ? " checked" : ""}${disabled ? " disabled" : ""} />
        <span class="tl-hunk-b">
          <span class="tl-hunk-t"><b>${esc(hunkPathLabel(h))}</b> <small class="tl-num">${esc(h.id)}</small>${stale ? '<span class="tl-chip tl-chip-red">stale — value changed since the proposal</span>' : ""}${allowed ? "" : '<span class="tl-chip tl-chip-red">outside the allowlist</span>'}</span>
          <span class="tl-hunk-v tl-num"><span class="tl-vs-a">${esc(fmtVal(h.before))}</span> → <span class="tl-vs-b">${esc(fmtVal(h.after))}</span></span>
          ${h.file === "mode-timeline-overrides" && h.path[0] === "schedules" ? scheduleStrip(h) : ""}
          ${h.why ? `<span class="tl-hunk-why">${esc(h.why)}</span>` : ""}
          ${deps.length > 0 ? `<span class="tl-hunk-dep">needs ${esc(deps.join(", "))}</span>` : ""}
          ${hunkIssues.map(i => `<span class="tl-issue-mini is-${i.severity === "error" || p.validation?.errors?.includes(i) ? "error" : "warning"}">${sevGlyph(p.validation?.errors?.includes(i) ? "error" : "warning")} ${esc(i.code)}${i.message ? `: ${esc(i.message)}` : ""}</span>`).join("")}
        </span>
      </label>`;
    };
    const errs = (p.validation?.errors || []).filter(i => !i.baseline);
    const warns = (p.validation?.warnings || []).filter(i => !i.baseline);
    const repairs = p.validation?.repairs || [];
    const dropped = Array.isArray(p.dropped) ? p.dropped : [];
    const ms = p.milestones;
    let msHtml = "";
    if (ms && Array.isArray(ms.rows) && ms.rows.length > 0) {
      const first = ms.rows[0].cells || ms.rows[0];
      const cols = Object.keys(first).filter(k => /^W\d+$/.test(k));
      msHtml = `<div class="tl-psub">Milestone impact · ${esc(ms.lane || "")}${ms.pacing ? ` · ${esc(ms.pacing)}` : ""}</div>
        <div class="tl-prop-ms"><table class="tl-mstable is-compact"><thead><tr><th></th>${cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${ms.rows
          .map(row => {
            const cells = row.cells || row;
            return `<tr><th scope="row">${esc(row.metric)}</th>${cols
              .map(c => {
                const pair = Array.isArray(cells[c]) ? cells[c] : [null, null];
                const [a, b] = pair.map(v =>
                  Array.isArray(v) ? `${v[0]}–${v[1]}` : v === null || v === undefined ? "—" : String(v),
                );
                return `<td class="tl-num${a === b ? "" : " is-chg"}">${a === b ? esc(b) : `${esc(a)}→<b>${esc(b)}</b>`}</td>`;
              })
              .join("")}</tr>`;
          })
          .join("")}</tbody></table></div>`;
    }
    const nSel = p.hunks.filter(h => ai.checked[h.id] && hunkAllowed(h) && !hunkStale(h, p, hashes)).length;
    return `<div class="tl-prop">
      <div class="tl-prop-h">
        <b>✧ ${esc(p.title || "Proposal")}</b>
        ${turns > 0 ? `<span class="tl-chip tl-chip-emerald tl-num">Turn ${turns}</span>` : ""}
        ${p.blocked ? '<span class="tl-chip tl-chip-red">Blocked — unresolved errors</span>' : ""}
      </div>
      ${p.rationale ? `<p class="tl-prop-r">${esc(p.rationale)}</p>` : ""}
      ${errs.length + warns.length > 0 ? `<div class="tl-chips">${errs.map(i => `<span class="tl-chip tl-chip-red"${tipAttr(i.message || "")}>✕ ${esc(i.code)}${i.wave ? ` W${i.wave}` : ""}</span>`).join("")}${warns.map(i => `<span class="tl-chip tl-chip-amber"${tipAttr(i.message || "")}>⚠ ${esc(i.code)}${i.wave ? ` W${i.wave}` : ""}</span>`).join("")}</div>` : ""}
      ${repairs.length > 0 ? `<div class="tl-psub">Automatic repairs</div><ul class="tl-repairs">${repairs.map(r => `<li><span class="tl-num">#${esc(r.attempt ?? 1)}</span> ${esc(r.code || "")} ${r.from === undefined ? "" : `<span class="tl-num">${esc(fmtVal(r.from))} → ${esc(fmtVal(r.to))}</span>`}${r.hunk ? ` <small>(${esc(r.hunk)})</small>` : ""}${r.note ? ` — ${esc(r.note)}` : ""}</li>`).join("")}</ul>` : ""}
      ${dropped.length > 0 ? `<div class="tl-psub">Dropped (outside the allowlist)</div><ul class="tl-repairs">${dropped.map(d => `<li>${esc([d.file, Array.isArray(d.path) ? d.path.join(" · ") : d.path, d.hunk].filter(Boolean).join(" · "))} — ${esc(d.reason || "not allowed")}</li>`).join("")}</ul>` : ""}
      ${groups.map(([file, list]) => `<div class="tl-hunk-g"><div class="tl-psub">${esc(FILE_LABELS[file])}</div>${list.map(hunkHtml).join("")}</div>`).join("")}
      ${unknown.length > 0 ? `<div class="tl-hunk-g"><div class="tl-psub">Unsupported files</div>${unknown.map(hunkHtml).join("")}</div>` : ""}
      ${msHtml}
      <div class="tl-prop-act">
        <button type="button" class="tl-btn tl-btn-emerald" data-tl-act="ai-apply"${p.blocked || nSel === 0 ? " disabled" : ""}>✓ Apply Selected (${nSel})</button>
        <button type="button" class="tl-btn tl-btn-danger" data-tl-act="ai-discard">✕ Discard</button>
      </div>
      <p class="tl-pnote">Apply stages into the draft only (undoable). Nothing is saved until you press Save. Refine from the Forger bar to continue this thread.</p>
    </div>`;
  }

  // ---- Pointer interactions ---------------------------------------------------------------------------
  function bindRoot(rootEl) {
    rootEl.addEventListener("pointerdown", onPointerDown);
    rootEl.addEventListener("pointermove", onChartHover);
    rootEl.addEventListener("pointerleave", hideChartHover);
    rootEl.addEventListener("pointerover", onPointerOver);
  }

  function onPointerOver(e) {
    const el = e.target.closest?.("[data-tl-gym-preview]");
    if (!el) {
      return;
    }
    const [pacing, v] = el.getAttribute("data-tl-gym-preview").split(":");
    const out = mountRoot?.querySelector(`[data-tl-gym-out="${pacing}"]`);
    if (out) {
      out.textContent = gymPreviewText(pacing, Number(v), model().r);
      out.classList.add("is-preview");
    }
    el.addEventListener(
      "pointerleave",
      () => {
        const o = mountRoot?.querySelector(`[data-tl-gym-out="${pacing}"]`);
        if (o) {
          o.textContent = gymPreviewText(pacing, model().r.pacing[pacing].gymInterval, model().r);
          o.classList.remove("is-preview");
        }
      },
      { once: true },
    );
  }

  function trackDrag(onMove, onUp) {
    const move = ev => onMove(ev);
    const up = ev => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
      onUp(ev);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
  }

  function onPointerDown(e) {
    if (e.button !== 0) {
      return;
    }
    const ov = e.target.closest?.("[data-tl-ov]");
    if (ov) {
      e.preventDefault();
      startBrushDrag(e, ov);
      return;
    }
    const handle = e.target.closest?.("[data-tl-handle]");
    if (handle) {
      e.preventDefault();
      startHandleDrag(e, handle);
      return;
    }
    const cell = e.target.closest?.('[data-tl-act="cell"][data-lane="ghost"].is-on.is-drag');
    if (cell) {
      startGhostDrag(e, cell);
    }
  }

  function startBrushDrag(e, track) {
    const D = domainMax();
    const n = windowSize();
    const rect = track.getBoundingClientRect();
    const at = ev => 1 + ((ev.clientX - rect.left) / rect.width) * D;
    const u = at(e);
    const inside = u >= state.winStart && u <= state.winStart + n;
    const offset = inside ? u - state.winStart : n / 2;
    state.winStart = Math.round(u - offset);
    clampWindow();
    scheduleRender();
    trackDrag(
      ev => {
        state.winStart = Math.round(at(ev) - offset);
        clampWindow();
        scheduleRender();
      },
      () => {
        const [a, b] = units(state.cursor.wave, state.cursor.pacing);
        if (b < state.winStart || a > state.winStart + n - 1) {
          const p = compareOn() ? "normal" : effPacing();
          state.cursor = { wave: clamp(state.winStart + Math.floor(n / 2), 1, maxWaveFor(p)), pacing: p };
        }
        renderNow();
      },
    );
  }

  function startGhostDrag(e, cell) {
    const from = Number(cell.dataset.wave);
    const pacing = cell.dataset.pacing;
    const startX = e.clientX;
    let target = null;
    let moved = false;
    trackDrag(
      ev => {
        if (!moved && Math.abs(ev.clientX - startX) < 6) {
          return;
        }
        moved = true;
        cell.classList.add("is-dragging");
        const over = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest?.('[data-tl-act="cell"][data-lane="ghost"]');
        const next = over && over.dataset.pacing === pacing ? over : null;
        if (next !== target) {
          target?.classList.remove("is-drop", "is-drop-bad");
          target = next;
          if (target) {
            target.classList.add(
              target.getAttribute("aria-disabled") === "true" && Number(target.dataset.wave) !== from
                ? "is-drop-bad"
                : "is-drop",
            );
          }
        }
      },
      () => {
        cell.classList.remove("is-dragging");
        target?.classList.remove("is-drop", "is-drop-bad");
        if (!moved) {
          return;
        }
        state.suppressClickUntil = Date.now() + 400;
        const to = target ? Number(target.dataset.wave) : from;
        if (to !== from) {
          moveGhost(from, to, pacing);
        }
      },
    );
  }

  function svgPoint(svg, ev) {
    const rect = svg.getBoundingClientRect();
    const sc = state.curve.scale;
    return {
      x: ((ev.clientX - rect.left) / rect.width) * sc.W,
      y: ((ev.clientY - rect.top) / rect.height) * sc.H,
    };
  }

  function startHandleDrag(e, handle) {
    const svg = handle.closest("svg");
    const sc = state.curve.scale;
    if (!svg || !sc || !balApi()?.set) {
      if (!balApi()?.set) {
        flash("Game & Balance bridge unavailable: curve handles are read-only.", "bad");
        renderNow();
      }
      return;
    }
    const kind = handle.getAttribute("data-tl-handle");
    const key = handle.getAttribute("data-key");
    const row = Number(handle.getAttribute("data-row"));
    state.curve.frozen = sc.dom;
    state.curve.drag = { kind, key, row };
    const k = knobsNow();
    const field = key === "er.hell.bstCaps" ? "hellBstCaps" : "eliteBstCaps";
    const valueAt = ev => {
      const pt = svgPoint(svg, ev);
      const frac = clamp((sc.MT + sc.plotH - pt.y) / sc.plotH, 0, 1);
      if (kind === "bst") {
        const ladder = k[field];
        const lo = row > 0 ? ladder[row - 1][1] + 1 : 1;
        const hi = row < ladder.length - 1 ? ladder[row + 1][1] - 1 : 800;
        return clamp(Math.round((sc.dom.bstLo + frac * (sc.dom.bstHi - sc.dom.bstLo)) / 5) * 5, lo, hi);
      }
      return clamp(Math.round(frac * sc.dom.levelMax * 2) / 2, 2, 800);
    };
    const preview = ev => {
      const value = valueAt(ev);
      state.curve.preview = kind === "bst" ? { handle: "bst", key, row, value } : { handle: kind, value };
      scheduleRender();
    };
    preview(e);
    trackDrag(preview, () => {
      const pv = state.curve.preview;
      state.curve.preview = null;
      state.curve.drag = null;
      state.curve.frozen = null;
      invalidate();
      if (!pv) {
        renderNow();
        return;
      }
      if (pv.handle === "bst") {
        editLadder(pv.key, pv.row, 1, pv.value);
      } else {
        editLevelTarget(pv.handle === "lvl100" ? 100 : 200, pv.value);
      }
    });
  }

  function onChartHover(e) {
    const svg = e.target.closest?.(".tl-chart-svg");
    if (!svg || state.curve.drag || !state.curve.cache || !state.curve.scale) {
      if (!svg) {
        hideChartHover();
      }
      return;
    }
    const sc = state.curve.scale;
    const pt = svgPoint(svg, e);
    if (pt.x < sc.ML || pt.x > sc.ML + sc.plotW) {
      hideChartHover();
      return;
    }
    const v = sc.x0 + ((pt.x - sc.ML) / sc.plotW) * (sc.x1 - sc.x0);
    const { edited, base, cc } = state.curve.cache;
    let best = edited[0];
    for (const p of edited) {
      if (Math.abs((sc.prog ? p.pw : p.w) - v) < Math.abs((sc.prog ? best.pw : best.w) - v)) {
        best = p;
      }
    }
    const b = base[best.w - 1] || best;
    const x = sc.ML + (((sc.prog ? best.pw : best.w) - sc.x0) / Math.max(1, sc.x1 - sc.x0)) * sc.plotW;
    const line = svg.querySelector(".tl-cross");
    if (line) {
      line.setAttribute("x1", x.toFixed(1));
      line.setAttribute("x2", x.toFixed(1));
    }
    const tip = mountRoot?.querySelector(".tl-chart-tip");
    if (!tip) {
      return;
    }
    const show = state.curve.show;
    const rowsHtml = [];
    const r = (label, a, bb, _digits = 1) =>
      rowsHtml.push(
        `<div><span>${label}</span><b class="tl-num">${a}</b>${a === bb ? "" : `<small class="tl-num">saved ${bb}</small>`}</div>`,
      );
    if (show.enemy) {
      r("Enemy", num(best.enemy), num(b.enemy));
    }
    if (show.boss && best.isBoss) {
      r("Boss", `${best.bossLo}–${best.bossHi}`, `${b.bossLo}–${b.bossHi}`);
    }
    if (show.exp) {
      r("EXP cap", String(best.exp), String(b.exp));
    }
    if (show.bstElite) {
      r("BST Elite", best.bstElite ?? "∞", b.bstElite ?? "∞");
    }
    if (show.bstHell) {
      r("BST Hell", best.bstHell ?? "∞", b.bstHell ?? "∞");
    }
    if (show.move) {
      r("Move", `${num(best.move)}%`, `${num(b.move)}%`);
    }
    if (show.hcap) {
      r("Handicap", `−${best.hcap}`, `−${b.hcap}`);
    }
    if (show.tier) {
      r("Tier", roman(best.tier), roman(b.tier));
    }
    if (show.str) {
      r("Strength", `${num(best.str)}%`, `${num(b.str)}%`);
    }
    tip.innerHTML = `<div class="tl-chart-tip-h">W${best.w} · P${best.pw} · dw ${best.dw}${cc.mode === "daily" ? " · Daily" : ""}</div>${rowsHtml.join("")}`;
    tip.hidden = false;
    const wrap = tip.parentElement.getBoundingClientRect();
    const px = (x / sc.W) * svg.getBoundingClientRect().width;
    tip.style.left = `${Math.round(px + 14 + 190 > wrap.width ? px - 200 : px + 14)}px`;
    tip.style.top = "10px";
  }

  function hideChartHover() {
    const tip = mountRoot?.querySelector?.(".tl-chart-tip");
    if (tip) {
      tip.hidden = true;
    }
    const line = mountRoot?.querySelector?.(".tl-cross");
    if (line) {
      line.setAttribute("x1", "-10");
      line.setAttribute("x2", "-10");
    }
  }

  function observeChart() {
    const wrap = mountRoot?.querySelector?.("[data-tl-chart]");
    if (!wrap || typeof ResizeObserver === "undefined") {
      return;
    }
    chartObserver = new ResizeObserver(entries => {
      const box = entries[0]?.contentRect;
      if (!box) {
        return;
      }
      const w = Math.max(200, Math.floor(box.width));
      const h = Math.max(140, Math.floor(box.height));
      if (Math.abs(w - state.curve.size.w) > 2 || Math.abs(h - state.curve.size.h) > 2) {
        state.curve.size = { w, h };
        scheduleRender();
      }
    });
    chartObserver.observe(wrap);
  }

  // ---- Events (contract C1) -----------------------------------------------------------------------------
  function ownRoot() {
    return mountRoot?.querySelector?.(":scope > .tl-root") || null;
  }

  function goTo(text) {
    const C = core();
    const match = /^\s*([pPwW])?\s*(\d+)\s*$/.exec(String(text || ""));
    if (!match) {
      flash("Type a wave like 145, W73 or P145.", "warn");
      renderNow();
      return;
    }
    const n = Number(match[2]);
    const prefix = (match[1] || "").toUpperCase();
    const pacing = compareOn() ? "normal" : effPacing();
    const scale = C.TIMELINE_DEFAULTS.locked.progressionScale[pacing];
    const wave = prefix === "P" ? Math.ceil(n / scale) : n;
    const max = maxWaveFor(pacing);
    if (wave < 1 || wave > max) {
      flash(`W${wave} is outside this run (1–${max}).`, "warn");
      renderNow();
      return;
    }
    state.cursor = { wave, pacing };
    centerOnCursor();
    if (state.lens === "matrix") {
      state.lens = "run";
    }
    state.drawerOpen = true;
    state.drawerTab = "wave";
    const input = mountRoot?.querySelector('[data-tl-in="goto"]');
    if (input) {
      input.value = "";
      input.blur();
    }
    if (prefix === "P" && scale > 1) {
      flash(
        `P${n} → Sprint W${wave}${C.fixedBattleLabel(wave, state.mode, pacing) ? ` (${C.fixedBattleLabel(wave, state.mode, pacing)})` : ""}.`,
        "ok",
      );
    }
    renderNow();
  }

  function switchContext(apply) {
    const prev = effPacing();
    const wasCmp = compareOn();
    apply();
    normalizeView();
    if (compareOn() !== wasCmp) {
      state.cursor.pacing = compareOn() ? state.cursor.pacing : effPacing();
    }
    if (compareOn()) {
      centerOnCursor();
    } else {
      remapCursor(prev);
    }
    state.mirror = null;
    state.lanePop = null;
    renderNow();
  }

  function navigate(tab, opts) {
    try {
      if (state.callbacks.navigate) {
        state.callbacks.navigate(tab, opts || {});
      } else {
        bridge()?.navigate?.(tab, opts || {});
      }
    } catch (err) {
      console.error("[timeline-studio] navigate failed", err);
    }
  }

  function handleClick(e) {
    const rootEl = ownRoot();
    if (!rootEl || !rootEl.contains(e.target)) {
      return false;
    }
    const el = e.target.closest("[data-tl-act]");
    if (!el || !rootEl.contains(el)) {
      return true;
    }
    if (el.disabled || el.getAttribute("aria-disabled") === "true") {
      if (el.dataset.tlAct === "cell" || el.dataset.tlAct === "pacing" || el.dataset.tlAct === "compare") {
        const tip = el.getAttribute("data-tip");
        if (el.dataset.tlAct === "cell") {
          state.cursor = { wave: Number(el.dataset.wave), pacing: el.dataset.pacing };
        }
        if (tip) {
          flash(tip, "warn");
        }
        renderNow();
      }
      return true;
    }
    const act = el.dataset.tlAct;
    const v = el.dataset.v;
    const C = core();
    switch (act) {
      case "lens":
        state.lens = v;
        state.lanePop = null;
        state.drawerTab = v === "curve" ? "handles" : v === "matrix" ? "rules" : "wave";
        if (v === "curve") {
          state.curve.pace = "";
        }
        renderNow();
        break;
      case "pacing":
        switchContext(() => {
          state.pacing = v;
        });
        break;
      case "diff":
        state.difficulty = v;
        state.mirror = null;
        renderNow();
        break;
      case "seed":
        state.seed = v;
        renderNow();
        break;
      case "axis":
        state.axis = v;
        renderNow();
        break;
      case "compare":
        switchContext(() => {
          state.compare = !state.compare;
          if (state.compare) {
            state.cursor = { wave: C.progressionWave(state.cursor.wave, effPacing()), pacing: "normal" };
            state.lens = "run";
          }
        });
        break;
      case "zoom":
        state.zoom = Number(v);
        clampWindow();
        ensureCursorVisible();
        renderNow();
        break;
      case "pan":
        state.winStart += Number(v) * Math.max(1, Math.floor(windowSize() / 2));
        clampWindow();
        renderNow();
        break;
      case "undo":
        undo();
        break;
      case "redo":
        redo();
        break;
      case "reset":
        resetAll();
        break;
      case "issues":
        state.drawerOpen = true;
        state.drawerTab = "issues";
        renderNow();
        break;
      case "ai-toggle":
        state.ai.open = !state.ai.open;
        renderNow();
        if (state.ai.open) {
          mountRoot?.querySelector('[data-tl-in="ai-prompt"]')?.focus();
        }
        break;
      case "drawer-open":
        state.drawerOpen = true;
        renderNow();
        break;
      case "drawer-close":
        state.drawerOpen = false;
        renderNow();
        break;
      case "drawer-tab":
        state.drawerOpen = true;
        state.drawerTab = v;
        renderNow();
        break;
      case "toast-x":
        state.flash = null;
        el.closest(".tl-toast")?.remove();
        break;
      case "cursor":
      case "goto-wave": {
        const pacing = el.dataset.pacing || effPacing();
        const wave = Number(el.dataset.wave);
        if (compareOn() && act === "cursor" && el.dataset.pacing === "normal" && el.classList.contains("tl-lh")) {
          state.cursor = { wave, pacing: "normal" };
        } else {
          setCursor(wave, pacing);
        }
        state.drawerOpen = true;
        if (state.drawerTab === "issues" || state.drawerTab === "ai") {
          state.drawerTab = "wave";
        }
        if (act === "goto-wave") {
          state.drawerTab = "wave";
          centerOnCursor();
        }
        renderNow();
        break;
      }
      case "lanebg": {
        const rect = el.getBoundingClientRect();
        const n = windowSize();
        const u = state.winStart + clamp(Math.floor(((e.clientX - rect.left) / rect.width) * n), 0, n - 1);
        const pacing = el.dataset.pacing;
        const wave = compareOn() && pacing === "sprint" ? Math.ceil(u / 2) : u;
        setCursor(wave, pacing);
        renderNow();
        break;
      }
      case "cell": {
        if (Date.now() < state.suppressClickUntil) {
          break;
        }
        const wave = Number(el.dataset.wave);
        const pacing = el.dataset.pacing;
        if (el.dataset.lane === "ghost") {
          toggleGhost(wave, pacing);
        } else {
          toggleRival(wave, pacing);
        }
        break;
      }
      case "mirror":
        if (state.mirror?.kind === v) {
          state.mirror = null;
          renderNow();
        } else {
          startMirror(v);
        }
        break;
      case "mirror-apply":
        applyMirror();
        break;
      case "mirror-cancel":
        state.mirror = null;
        renderNow();
        break;
      case "pop":
        state.lanePop = state.lanePop === v ? null : v;
        renderNow();
        break;
      case "pop-close":
        state.lanePop = null;
        renderNow();
        break;
      case "cad-step": {
        const diff = el.dataset.diff;
        setCadence(diff, clamp(currentCadence(diff) + Number(v), 1, 30));
        break;
      }
      case "cad-revert": {
        const diff = el.dataset.diff;
        const base = tfBase(diff)?.trainerCadence;
        setCadence(diff, typeof base === "number" ? base : null);
        break;
      }
      case "ctr-step": {
        const field = el.dataset.field;
        const cur = model().knobs.ctr[field];
        setCtr(field, clamp(cur + Number(v), field === "windowSize" ? 1 : 0, 100));
        break;
      }
      case "ctr-revert": {
        const field = el.dataset.field;
        const base = ctrBase()?.[field];
        if (base !== undefined) {
          setCtr(field, base);
        }
        break;
      }
      case "tele-sim":
        state.telemetry.simulated = !state.telemetry.simulated;
        renderNow();
        break;
      case "insp-nav": {
        const max = maxWaveFor(state.cursor.pacing);
        setCursor(clamp(state.cursor.wave + Number(v), 1, max), state.cursor.pacing);
        renderNow();
        break;
      }
      case "link": {
        const opts = el.dataset.key && el.dataset.id ? { [el.dataset.key]: el.dataset.id } : {};
        opts.wave = state.cursor.wave;
        opts.mode = state.mode;
        opts.difficulty = state.difficulty;
        navigate(el.dataset.tab, opts);
        break;
      }
      case "biome-link": {
        try {
          if (state.callbacks.openBiomeAtWave) {
            state.callbacks.openBiomeAtWave(state.mode, state.cursor.wave);
          } else {
            navigate("worldstudio", { wave: state.cursor.wave, mode: state.mode });
          }
        } catch (err) {
          console.error("[timeline-studio] openBiomeAtWave failed", err);
        }
        break;
      }
      case "issue-goto": {
        const pacing = el.dataset.pacing;
        const diff = el.dataset.diff;
        switchContext(() => {
          if (pacing === "sprint" && !C.sprintCapable(state.mode)) {
            state.mode = "classic";
          }
          if ((el.dataset.pacing || diff) && !C.isClassicFamily(state.mode)) {
            state.mode = "classic";
          }
          if (pacing) {
            state.pacing = pacing;
          }
          if (diff && DIFFS.some(d => d.key === diff)) {
            state.difficulty = diff;
          }
          state.lens = "run";
        });
        setCursor(Number(el.dataset.wave), compareOn() ? pacing || "normal" : effPacing());
        centerOnCursor();
        state.drawerTab = "wave";
        renderNow();
        break;
      }
      case "curve-toggle":
        state.curve.show[v] = !state.curve.show[v];
        renderNow();
        break;
      case "curve-axis":
        state.curve.axis = v;
        renderNow();
        break;
      case "curve-pace":
        state.curve.pace = v;
        renderNow();
        break;
      case "gym-set": {
        const pacing = el.dataset.pace;
        const value = Number(v);
        commit(`${PACE_LABEL[pacing]} gym interval → ${value}`, () =>
          setDraftPath(["pacing", pacing, "gymInterval"], value),
        );
        break;
      }
      case "finale-set": {
        const [pacing, value] = v.split(":");
        commit(`${PACE_LABEL[pacing]} finale routing → W${value}`, () =>
          setDraftPath(["pacing", pacing, "finaleRoutingStartWave"], Number(value)),
        );
        break;
      }
      case "voucher-mode": {
        const cur = model().r.pacing.sprintVoucherCredit;
        commit(`Sprint voucher add-on → ${v === "additive" ? "Additive" : "Off"}`, () =>
          setDraftPath(["pacing", "sprint", "sprintVoucherCredit"], { mode: v, rates: { ...cur.rates } }),
        );
        break;
      }
      case "ov-revert": {
        const path = el.dataset.path.split(".");
        const saved = getPath(state.live, path);
        commit(`Revert ${overridePathLabel(path)}`, () => setDraftPath(path, saved === undefined ? null : saved));
        break;
      }
      case "bal-revert": {
        const keys = el.dataset.keys.split(",");
        setBalMany(
          keys.filter(k => balBase(k) !== undefined).map(k => [k, balBase(k)]),
          `Revert ${keys.map(k => knobMeta(k).label || k).join(", ")}`,
        );
        break;
      }
      case "hcap-add": {
        const rows = clone(model().r.difficulty.hellLevelHandicap);
        const last = rows.at(-1);
        if (last && last.levels <= 1) {
          flash("Levels must strictly descend: the last step is already −1. Raise earlier steps first.", "warn");
          renderNow();
          break;
        }
        rows.push(
          last
            ? { belowProgressionWave: Math.min(200, last.belowProgressionWave + 20), levels: last.levels - 1 }
            : { belowProgressionWave: 10, levels: 3 },
        );
        commit("Add Hell handicap step", () => setDraftPath(["difficulty", "hellLevelHandicap"], rows));
        break;
      }
      case "hcap-del": {
        const rows = clone(model().r.difficulty.hellLevelHandicap);
        rows.splice(Number(el.dataset.row), 1);
        commit("Remove Hell handicap step", () => setDraftPath(["difficulty", "hellLevelHandicap"], rows));
        break;
      }
      case "hcap-none":
        commit("No Hell handicap", () => setDraftPath(["difficulty", "hellLevelHandicap"], []));
        break;
      case "matrix-focus":
        switchContext(() => {
          state.mode = el.dataset.mode;
          state.pacing = el.dataset.pacing;
        });
        break;
      case "ai-run": {
        const input = mountRoot?.querySelector('[data-tl-in="ai-prompt"]');
        runForge(input ? input.value : state.ai.prompt);
        break;
      }
      case "ai-preset": {
        const preset = AI_PRESETS[Number(v)];
        if (preset) {
          state.ai.prompt = preset.prompt;
          runForge(preset.prompt);
        }
        break;
      }
      case "ai-option":
      case "ai-alt":
        state.ai.open = true;
        runForge(v);
        break;
      case "ai-reset":
        Object.assign(state.ai, { history: [], proposal: null, refusal: null, clarify: null, checked: {}, error: "" });
        renderNow();
        break;
      case "ai-clear-err":
        state.ai.error = "";
        renderNow();
        break;
      case "ai-apply":
        applyProposal();
        break;
      case "ai-discard":
        Object.assign(state.ai, { proposal: null, refusal: null, clarify: null, checked: {} });
        renderNow();
        break;
      default:
        break;
    }
    return true;
  }

  function getPath(obj, path) {
    let node = obj;
    for (const seg of path) {
      if (!isObj(node)) {
        return;
      }
      node = node[seg];
    }
    return clone(node);
  }

  function numFrom(el) {
    const raw = String(el.value).trim();
    if (raw === "") {
      return Number.NaN;
    }
    return Number(raw);
  }

  function handleInput(e) {
    const rootEl = ownRoot();
    if (!rootEl || !rootEl.contains(e.target)) {
      return false;
    }
    const el = e.target;
    const kind = el.dataset?.tlIn;
    if (!kind) {
      return true;
    }
    const isChange = e.type === "change";
    const C = core();
    switch (kind) {
      case "ai-prompt":
        state.ai.prompt = el.value;
        return true;
      case "goto":
        return true;
      case "mode":
        if (isChange) {
          switchContext(() => {
            state.mode = el.value;
          });
        }
        return true;
      case "ai-scope":
        if (isChange) {
          state.ai.scope = el.value === "wave" ? "wave" : "focus";
        }
        return true;
      case "tele-window":
        if (isChange) {
          state.telemetry.window = el.value;
          renderNow();
        }
        return true;
      case "tele-sim":
        if (isChange) {
          state.telemetry.simulated = el.checked;
          renderNow();
        }
        return true;
      case "ai-hunk":
        if (isChange) {
          setHunkChecked(el.dataset.id, el.checked);
          renderNow();
        }
        return true;
      case "rival-stage":
        if (isChange) {
          setRivalStage(Number(el.dataset.wave), el.dataset.pacing, el.value);
        }
        return true;
      default:
        break;
    }
    if (!isChange) {
      return true;
    }
    const value = numFrom(el);
    if (!Number.isFinite(value)) {
      flash("Enter a number.", "bad");
      renderNow();
      return true;
    }
    const m = model();
    switch (kind) {
      case "pace-field": {
        const pacing = el.dataset.pace;
        const field = el.dataset.field;
        const range = C.TIMELINE_RANGES[field]?.[pacing];
        const v = Math.round(value);
        if (range && (v < range[0] || v > range.at(-1))) {
          flash(
            `${overridePathLabel(["pacing", pacing, field])} must be ${range[0]}–${range.at(-1)}${field === "mysteryEncounterMaxWave" && pacing === "normal" ? " (D2: 89 encounters cap at W180)" : ""}.`,
            "bad",
          );
          renderNow();
          return true;
        }
        commit(`${overridePathLabel(["pacing", pacing, field])} → ${v}`, () =>
          setDraftPath(["pacing", pacing, field], v),
        );
        return true;
      }
      case "start-pct": {
        const v = Math.round(value);
        commit(`Early move power start → ${v}%`, () => setDraftPath(["pacing", "earlyMovePowerStartPct"], v));
        return true;
      }
      case "youngster": {
        const cur = { ...m.r.difficulty.youngsterInnateUnlockLevels, [el.dataset.slot]: Math.round(value) };
        if (!(cur.slot2 >= 2 && cur.slot2 < cur.slot3 && cur.slot3 <= 100)) {
          flash(C.TIMELINE_ISSUE_DOCS.E_YOUNGSTER_ORDER, "bad");
          renderNow();
          return true;
        }
        commit("Youngster innate unlock levels", () =>
          setDraftPath(["difficulty", "youngsterInnateUnlockLevels"], cur),
        );
        return true;
      }
      case "vrate": {
        const v = Math.round(value * 4) / 4;
        if (v < 0 || v > 5) {
          flash(C.TIMELINE_ISSUE_DOCS.E_VOUCHER_RATE, "bad");
          renderNow();
          return true;
        }
        const cur = m.r.pacing.sprintVoucherCredit;
        commit(`Sprint voucher rate · ${DIFF_LABEL[el.dataset.diff]} → ${v}`, () =>
          setDraftPath(["pacing", "sprint", "sprintVoucherCredit"], {
            mode: cur.mode,
            rates: { ...cur.rates, [el.dataset.diff]: v },
          }),
        );
        return true;
      }
      case "hcap": {
        const rows = clone(m.r.difficulty.hellLevelHandicap);
        const row = rows[Number(el.dataset.row)];
        if (!row) {
          return true;
        }
        row[el.dataset.col] = Math.round(value);
        const check = C.validateTimelineOverridesDelta({ difficulty: { hellLevelHandicap: rows } });
        if (!check.ok) {
          flash(`${C.TIMELINE_ISSUE_DOCS.E_HANDICAP_ORDER} (${check.error})`, "bad");
          renderNow();
          return true;
        }
        commit("Hell handicap step", () => setDraftPath(["difficulty", "hellLevelHandicap"], rows));
        return true;
      }
      case "bal":
        setBal(el.dataset.key, value);
        return true;
      case "bal-map": {
        const key = el.dataset.key;
        const cur = clone(balGet(key)) || {};
        const field = key === "er.items.wardStoneFromWave" ? "wardStoneFromWave" : "waveProgressionSpan";
        const next = { ...clone(m.knobsRaw[field]), ...(isObj(cur) ? cur : {}), [el.dataset.sub]: Math.round(value) };
        setBal(
          key,
          next,
          `${knobMeta(key).label || key} · ${DIFF_LABEL[el.dataset.sub] || el.dataset.sub} → ${Math.round(value)}`,
        );
        return true;
      }
      case "ladder":
        editLadder(el.dataset.key, Number(el.dataset.row), Number(el.dataset.col), value);
        return true;
      case "lvl":
        editLevelTarget(Number(el.dataset.which), value);
        return true;
      case "cache": {
        const list = clone(m.knobsRaw.hellTrainingCache);
        list[Number(el.dataset.i)] = Math.round(value);
        setBal("er.rewards.hellTrainingCache", list, "Hell Training Cache candy");
        return true;
      }
      default:
        return true;
    }
  }

  function handleKeydown(e) {
    const rootEl = ownRoot();
    if (!rootEl || !isVisible()) {
      return false;
    }
    const t = e.target;
    const inField = t instanceof Element && t.matches("input, textarea, select");
    if (inField) {
      if (!rootEl.contains(t)) {
        return false;
      }
      if (e.key === "Enter" && t.dataset.tlIn === "goto") {
        e.preventDefault();
        goTo(t.value);
        return true;
      }
      if (e.key === "Enter" && t.dataset.tlIn === "ai-prompt") {
        e.preventDefault();
        runForge(t.value);
        return true;
      }
      if (e.key === "Escape" && (t.dataset.tlIn === "goto" || t.dataset.tlIn === "ai-prompt")) {
        t.blur();
        e.preventDefault();
        return true;
      }
      return false;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return false;
    }
    if (t instanceof Element && !rootEl.contains(t) && t !== document.body && !t.matches("main#content")) {
      return false;
    }
    const cur = state.cursor;
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowRight": {
        if (state.lens === "matrix") {
          return false;
        }
        const dir = e.key === "ArrowLeft" ? -1 : 1;
        const step = e.shiftKey ? core().checkpointInterval(cur.pacing) : 1;
        setCursor(clamp(cur.wave + dir * step, 1, maxWaveFor(cur.pacing)), cur.pacing);
        break;
      }
      case "g":
      case "G":
        if (state.lens !== "run") {
          return false;
        }
        toggleGhost(cur.wave, cur.pacing);
        e.preventDefault();
        return true;
      case "r":
      case "R": {
        if (state.lens !== "run") {
          return false;
        }
        const has = core()
          .extraRivalsFor(model().r, cur.pacing, state.difficulty)
          .some(x => x.wave === cur.wave);
        if (has) {
          cycleRivalStage(cur.wave, cur.pacing);
        } else {
          toggleRival(cur.wave, cur.pacing);
        }
        e.preventDefault();
        return true;
      }
      case "[":
      case "]": {
        const opts = zoomOptions();
        const i = opts.indexOf(state.zoom);
        const next = opts[clamp(i + (e.key === "[" ? 1 : -1), 0, opts.length - 1)];
        state.zoom = next;
        clampWindow();
        ensureCursorVisible();
        break;
      }
      case "/": {
        e.preventDefault();
        mountRoot?.querySelector('[data-tl-in="goto"]')?.focus();
        return true;
      }
      case "Escape":
        if (state.lanePop) {
          state.lanePop = null;
        } else if (state.mirror) {
          state.mirror = null;
        } else if (state.drawerOpen) {
          state.drawerOpen = false;
        } else {
          return false;
        }
        break;
      default:
        return false;
    }
    e.preventDefault();
    renderNow();
    return true;
  }

  // ---- Public API (contract C1) -------------------------------------------------------------------------
  const ATOMIC_KEYS = new Set(["youngsterInnateUnlockLevels", "sprintVoucherCredit"]);

  function diffDelta(live, draft) {
    const out = {};
    const keys = new Set([...Object.keys(live || {}), ...Object.keys(draft || {})]);
    for (const key of keys) {
      if (key === "schema" || key === "meta") {
        continue;
      }
      const a = live?.[key];
      const b = draft?.[key];
      if (sameJson(a, b)) {
        continue;
      }
      if (b === undefined) {
        out[key] = null;
      } else if (isObj(a) && isObj(b) && !ATOMIC_KEYS.has(key)) {
        const sub = diffDelta(a, b);
        if (Object.keys(sub).length > 0) {
          out[key] = sub;
        }
      } else {
        out[key] = clone(b);
      }
    }
    return out;
  }

  function countLeafDiffs(a, b) {
    const ao = isObj(a);
    const bo = isObj(b);
    if ((ao || a === undefined) && (bo || b === undefined) && (ao || bo)) {
      const A = a || {};
      const B = b || {};
      let n = 0;
      for (const key of new Set([...Object.keys(A), ...Object.keys(B)])) {
        if (key !== "schema" && key !== "meta") {
          n += countLeafDiffs(A[key], B[key]);
        }
      }
      return n;
    }
    return sameJson(a, b) ? 0 : 1;
  }

  function dirtyCount() {
    if (!state.initialized || !core()) {
      return 0;
    }
    return countLeafDiffs(state.live, core().normalizeTimelineOverrides(state.draft));
  }

  function buildDelta() {
    if (!state.initialized || !core()) {
      return { delta: {}, errors: [] };
    }
    const C = core();
    const draft = C.normalizeTimelineOverrides(state.draft);
    const live = C.normalizeTimelineOverrides(state.liveFile);
    const body = diffDelta(live, draft);
    const delta = Object.keys(body).length > 0 ? { schema: 1, ...body } : {};
    const errors = [];
    if (Object.keys(delta).length > 0) {
      const check = C.validateTimelineOverridesDelta(delta);
      if (!check.ok) {
        errors.push(`Mode & Run Timeline: ${check.error}`);
      }
    }
    for (const issue of model().validation.issues) {
      if (issue.severity === "error" && !issue.baseline) {
        const where = issueWhere(issue);
        errors.push(`Mode & Run Timeline${where ? ` (${where})` : ""}: ${issue.message} [${issue.code}]`);
      }
    }
    return { delta, errors };
  }

  function markSaved() {
    if (!state.initialized || !core()) {
      return;
    }
    const C = core();
    const next = C.normalizeTimelineOverrides(state.draft);
    const daily = C.stampTimelineDailyMeta(state.liveFile, next, Date.now());
    const { daily: _previousDaily, ...meta } = isObj(state.liveFile.meta) ? clone(state.liveFile.meta) : {};
    if (daily) {
      meta.daily = daily;
    }
    state.liveFile = { ...clone(next), ...(Object.keys(meta).length > 0 ? { meta } : {}) };
    state.live = clone(next);
    state.draft = clone(next);
    state.touched = { bal: new Set(), tf: new Set(), ctr: new Set() };
    invalidate();
    emitChange();
    if (isVisible()) {
      renderNow();
    }
  }

  function livePacing() {
    const C = core();
    if (!C) {
      return null;
    }
    return C.worldRulesPacing(C.resolveTimeline(state.draft));
  }

  function openAt(wave, opts = {}) {
    if (!state.initialized || !core()) {
      return;
    }
    const C = core();
    if (opts.mode && C.TIMELINE_MODES.includes(opts.mode)) {
      state.mode = opts.mode;
    }
    if (opts.pacing === "normal" || opts.pacing === "sprint") {
      state.pacing = opts.pacing;
    }
    if (opts.difficulty && DIFFS.some(d => d.key === opts.difficulty)) {
      state.difficulty = opts.difficulty;
    }
    state.compare = false;
    normalizeView();
    const pacing = effPacing();
    state.cursor = { wave: clamp(Math.round(Number(wave) || 1), 1, maxWaveFor(pacing)), pacing };
    centerOnCursor();
    if (state.lens === "matrix") {
      state.lens = "run";
    }
    state.drawerOpen = true;
    state.drawerTab = "wave";
    state.mirror = null;
    if (mountRoot) {
      renderNow();
    }
  }

  function refreshCrossStudio() {
    invalidate();
    if (isVisible()) {
      renderNow();
    }
  }

  function init(cfg = {}) {
    state.aiEndpoint = typeof cfg.aiEndpoint === "string" ? cfg.aiEndpoint : "";
    state.catalog = isObj(cfg.catalog) ? cfg.catalog : null;
    state.telemetryUrl = typeof cfg.telemetryUrl === "string" ? cfg.telemetryUrl : "";
    state.getCustomEncounters = typeof cfg.getCustomEncounters === "function" ? cfg.getCustomEncounters : () => [];
    state.getCustomTrainers = typeof cfg.getCustomTrainers === "function" ? cfg.getCustomTrainers : () => [];
    state.callbacks = isObj(cfg.callbacks) ? cfg.callbacks : {};
    const live = isObj(cfg.overrides) ? cfg.overrides : { schema: 1 };
    state.liveFile = clone(live);
    state.live = core() ? core().normalizeTimelineOverrides(live) : { schema: 1 };
    state.draft = clone(state.live);
    state.history = [];
    state.future = [];
    state.touched = { bal: new Set(), tf: new Set(), ctr: new Set() };
    state.mirror = null;
    state.lanePop = null;
    Object.assign(state.ai, { proposal: null, refusal: null, clarify: null, checked: {}, error: "", busy: false });
    state.telemetry = { status: "idle", data: null, window: "", simulated: false, error: "" };
    state.initialized = true;
    invalidate();
    normalizeView();
    centerOnCursor();
    if (state.telemetryUrl) {
      loadTelemetry();
    }
    if (!keyListenerBound) {
      keyListenerBound = true;
      document.addEventListener("keydown", e => {
        if (!e.defaultPrevented && isVisible()) {
          handleKeydown(e);
        }
      });
    }
  }

  window.erTimelineStudio = {
    init,
    renderContent(root) {
      mountRoot = root || null;
      renderNow();
    },
    handleInput,
    handleClick,
    handleKeydown,
    buildDelta,
    dirtyCount,
    markSaved,
    getBaselineMap: () => clone(state.live || {}),
    livePacing,
    openAt,
    refreshCrossStudio,
  };
})();
