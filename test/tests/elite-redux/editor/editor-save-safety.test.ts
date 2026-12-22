// jsdom harness over editor/app.js and its studios: save locking, suggestion marking,
// on-demand ability data and id allocation. Pure DOM, no game boot.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const appSource = read("editor/app.js").replace(/\ninit\(\);\s*$/, "\n");
const windows: any[] = [];

afterEach(() => windows.splice(0).forEach(w => w.close()));

const HTML = `<!doctype html><body><div id="status"></div><button id="save"></button><button id="deploy"></button>
<button id="undo"></button><input id="search"><select id="sort"><option>name</option></select>
<input id="author"><input id="password" value="test-password"><div id="content"></div></body>`;

const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

function makeEditor(fetchImpl: (url: string, init?: any) => any) {
  const win: any = new JSDOM(HTML, {
    url: "https://er-editor.pages.dev/",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  }).window;
  windows.push(win);
  const fetch = vi.fn(async (url: string, init?: any) => fetchImpl(String(url), init));
  win.fetch = fetch;
  win.AbortSignal.timeout = AbortSignal.timeout;
  win.eval(`${appSource}
    ;window.__app = {
      init, commit, render, egg, ctrConfig, MOVE_SET,
      setSpecies(v) { SPECIES = v; }, setTab(v) { activeTab = v; },
    };`);
  return { win, app: win.__app, fetch };
}

function dirtyTwoFiles(app: any) {
  app.setSpecies([{ const: "SPECIES_ABRA", name: "Abra" }]);
  app.MOVE_SET.add("TACKLE");
  app.egg.current = { SPECIES_ABRA: ["TACKLE"] };
  app.egg.baseline = {};
  app.ctrConfig.current = { windowSize: 10, windowChancePct: 30 };
  app.ctrConfig.baseline = { windowSize: 10, windowChancePct: 25 };
}

describe("editor save", () => {
  it.each([200, 500])("locks the editing area during the request and releases it after (%i)", async status => {
    let release = () => {};
    const gate = new Promise<void>(done => (release = done));
    const { win, app } = makeEditor(async url => {
      if (url.endsWith("/save")) {
        await gate;
        return reply({ ok: status === 200 }, status);
      }
      return reply({});
    });
    dirtyTwoFiles(app);
    const saving = app.commit({ deploy: false });
    const content = win.document.getElementById("content");
    await vi.waitFor(() => expect(content.hasAttribute("inert")).toBe(true));
    expect(win.document.getElementById("undo").hasAttribute("inert")).toBe(true);
    release();
    await saving.catch(() => {});
    expect(content.hasAttribute("inert")).toBe(false);
  });

  it("keeps key presses from the studios while a save is running", async () => {
    let release = () => {};
    const gate = new Promise<void>(done => (release = done));
    const { win, app } = makeEditor(async url => {
      if (url.endsWith("/save")) {
        await gate;
      }
      return reply({ ok: true });
    });
    const heard = vi.fn();
    win.document.addEventListener("keydown", heard);
    const press = () => win.document.body.dispatchEvent(new win.KeyboardEvent("keydown", { key: "g", bubbles: true }));
    dirtyTwoFiles(app);
    const saving = app.commit({ deploy: false });
    await vi.waitFor(() => expect(win.document.getElementById("content").hasAttribute("inert")).toBe(true));
    press();
    expect(heard).not.toHaveBeenCalled();
    release();
    await saving;
    press();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("ignores a second save while one is running", async () => {
    const { app, fetch } = makeEditor(() => reply({ ok: true }));
    dirtyTwoFiles(app);
    await Promise.all([app.commit({ deploy: false }), app.commit({ deploy: false })]);
    expect(fetch.mock.calls.filter(([url]) => url.endsWith("/save"))).toHaveLength(2);
  });

  it("keeps only the file that failed dirty", async () => {
    let saves = 0;
    const { app } = makeEditor(url => (url.endsWith("/save") && ++saves === 2 ? reply({}, 500) : reply({ ok: true })));
    dirtyTwoFiles(app);
    await app.commit({ deploy: false });
    expect(app.egg.baseline).toEqual(app.egg.current);
    expect(app.ctrConfig.baseline.windowChancePct).toBe(25);
  });

  it("warns when applied suggestions are not marked and posts the same ids on the next save", async () => {
    let reviewStatus = 503;
    const { win, app, fetch } = makeEditor(url => reply({ ok: true }, url.endsWith("/review") ? reviewStatus : 200));
    win.localStorage.setItem("er-editor-staged-community-suggestions", JSON.stringify([{ id: "s1", changes: {} }]));
    app.setTab("items");
    win.eval(read("editor/suggestions.js"));
    const posted = () =>
      fetch.mock.calls
        .filter(([url]) => url.endsWith("/suggestions/review"))
        .map(([, init]) => JSON.parse(init.body).ids);
    dirtyTwoFiles(app);
    await app.commit({ deploy: false });
    expect(win.document.getElementById("status").textContent).toContain("could not be marked");
    const first = posted().length;
    reviewStatus = 200;
    dirtyTwoFiles(app);
    await app.commit({ deploy: false });
    expect(posted().slice(first)).toEqual([["s1"]]);
    expect(win.document.getElementById("status").textContent).not.toContain("could not be marked");
  });
});

describe("large ability files", () => {
  it("are not requested at startup and are requested once on first use", async () => {
    const { app, fetch } = makeEditor(url => reply(url.includes("species.json") ? [] : null, 404));
    const asked = (name: string) => fetch.mock.calls.filter(([url]) => url.includes(name)).length;
    await app.init().catch(() => {});
    expect(asked("ability-mechanics")).toBe(0);
    expect(asked("ability-components")).toBe(0);
    app.setTab("abilities");
    try {
      app.render();
      app.render();
    } catch {}
    expect(asked("ability-mechanics")).toBe(1);
    expect(asked("ability-components")).toBe(1);
  });

  it("do not block saving a suggestion applied before they arrive", async () => {
    let release = () => {};
    const gate = new Promise<void>(done => (release = done));
    const component = { id: 1, name: "Stench", description: "d", rules: [] };
    const { win, app, fetch } = makeEditor(async url => {
      if (url.includes("ability-")) {
        await gate;
        return reply(
          url.includes("components")
            ? [component]
            : [{ ...component, mechanics: [{ type: "X", index: 0, label: "x" }] }],
        );
      }
      return reply({ ok: true });
    });
    win.eval(read("editor/ability-studio.js"));
    const mechanics = [{ abilityId: 1, attrIndex: 0, attrType: "X" }];
    const mine = { id: 20001, name: "Mine", description: "Mine.", includes: [], mechanics };
    win.erAbilityStudio.init({ catalog: { idRange: [20000, 29999] }, abilities: [component], blueprints: { mine } });
    win.erAppBridge.applyChanges({ "custom-abilities": { mine: { ...mine, description: "New." } } });
    const save = win.document.getElementById("save");
    expect(save.hasAttribute("aria-invalid")).toBe(false);
    release();
    await vi.waitFor(() => expect(save.textContent).toBe("Save 1 change"));
    expect(save.hasAttribute("aria-invalid")).toBe(false);
    await app.commit({ deploy: false });
    expect(fetch.mock.calls.filter(([url]) => url.endsWith("/save"))).toHaveLength(1);
  });

  it("give the same custom ability delta when they arrive after init", () => {
    const components = [{ id: 1, name: "Stench", description: "d", rules: [] }];
    const delta = (late: boolean) => {
      const { win } = makeEditor(() => reply({}));
      win.eval(read("editor/ability-studio.js"));
      const studio = win.erAbilityStudio;
      studio.init({
        catalog: { idRange: [20000, 29999] },
        components: late ? undefined : components,
        blueprints: { mine: { id: 20001, name: "Mine", description: "Mine.", includes: [] } },
      });
      if (late) {
        studio.setRuleCatalogs([], components);
      }
      studio.applyDelta({ other: { id: 20002, name: "Other", description: "Other.", includes: [1] } });
      return JSON.parse(JSON.stringify(studio.buildDelta()));
    };
    expect(delta(true)).toEqual(delta(false));
  });
});

describe("move ids", () => {
  it("are not reused after the highest move is deleted", () => {
    const { win } = makeEditor(() => reply({}));
    win.eval(read("editor/move-studio.js"));
    const studio = win.erMoveStudio;
    const move = (id: number) => ({ id, slug: `m${id}`, name: `M${id}`, mode: "custom" });
    const newId = () => {
      const root = win.document.getElementById("content");
      studio.renderContent(root);
      root.innerHTML = "<button data-ms-new></button>";
      studio.handleClick({ target: root.firstChild, preventDefault() {}, stopPropagation() {} });
      return Math.max(...studio.getAllMovesForPickers().map((m: any) => m.id));
    };
    studio.init({ liveCustomMoves: { m7000: move(7000), m7001: move(7001) } });
    studio.applyDelta({ m7001: null });
    studio.markSaved();
    expect(newId()).toBe(7002);
    // After a reload the worker's retired mark carries it.
    studio.init({ liveCustomMoves: { m7000: move(7000) }, retiredId: 7005 });
    expect(newId()).toBe(7006);
  });
});
