import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

const source = readFileSync(resolve(process.cwd(), "editor/suggestions.js"), "utf8");
const windows: JSDOM["window"][] = [];

async function setupReview(response: () => Promise<Response>) {
  const dom = new JSDOM('<input id="password"><main id="root"></main>', {
    url: "https://er-editor.pages.dev/",
    runScripts: "outside-only",
  });
  const window = dom.window;
  windows.push(window);
  const root = window.document.getElementById("root");
  const applyChanges = vi.fn();
  const fetch = vi.fn(async (url: string, _init?: RequestInit) =>
    url.endsWith("/staff/list")
      ? new Response(
          JSON.stringify({
            items: [
              {
                id: "review-test",
                entityLabel: "Abra",
                author: "Tester",
                status: "open",
                changes: { "egg-moves": { SPECIES_ABRA: ["ICE_BEAM"] } },
                baseline: { "egg-moves": { SPECIES_ABRA: ["TACKLE"] } },
              },
            ],
          }),
        )
      : response(),
  );
  window.fetch = fetch;
  window.AbortSignal.timeout = AbortSignal.timeout;
  window.erAppBridge = { activeTab: () => "suggestions", applyChanges, catalogs: () => ({}) };
  window.eval(source);
  window.communitySuggestions.render(root);
  await vi.waitFor(() => expect(root?.querySelector('[data-sug-action="approve"]')).not.toBeNull());
  return { window, root, fetch, applyChanges };
}

afterEach(() => {
  windows.splice(0).forEach(window => window.close());
});

describe("suggestion review controls", () => {
  it("still requires a password to dismiss a suggestion", async () => {
    const { root, fetch, applyChanges } = await setupReview(async () => new Response("{}"));
    root?.querySelector<HTMLButtonElement>('[data-sug-action="dismiss"]')?.click();
    await vi.waitFor(() =>
      expect(root?.querySelector('[role="alert"]')?.textContent).toContain("Enter the editor password"),
    );
    expect(fetch.mock.calls.filter(([url]) => url.endsWith("/staff/review"))).toHaveLength(0);
    expect(applyChanges).not.toHaveBeenCalled();
  });

  it("surfaces server errors and re-enables retry without staging anything", async () => {
    const { root, applyChanges } = await setupReview(
      async () =>
        new Response(JSON.stringify({ error: "Suggestion approval is temporarily unavailable." }), { status: 502 }),
    );
    root?.querySelector<HTMLButtonElement>('[data-sug-action="approve"]')?.click();
    await vi.waitFor(() =>
      expect(root?.querySelector('[role="alert"]')?.textContent).toContain("temporarily unavailable"),
    );
    expect(root?.querySelector<HTMLButtonElement>('[data-sug-action="approve"]')?.disabled).toBe(false);
    expect(applyChanges).not.toHaveBeenCalled();
  });

  it("approves without a password and blocks double submissions", async () => {
    let finish: (response: Response) => void = () => {};
    const { root, fetch, applyChanges } = await setupReview(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    );
    const button = root?.querySelector<HTMLButtonElement>('[data-sug-action="approve"]');
    button?.click();
    button?.click();
    expect(button?.disabled).toBe(true);
    finish(new Response(JSON.stringify({ ok: true })));
    await vi.waitFor(() => expect(applyChanges).toHaveBeenCalledTimes(1));
    const approvals = fetch.mock.calls.filter(([url]) => url.endsWith("/suggestions/approve"));
    expect(approvals).toHaveLength(1);
    expect(JSON.parse(String(approvals[0][1]?.body))).toEqual({ id: "review-test" });
    expect(applyChanges).toHaveBeenCalledWith(
      { "egg-moves": { SPECIES_ABRA: ["ICE_BEAM"] } },
      { baseline: { "egg-moves": { SPECIES_ABRA: ["TACKLE"] } } },
    );
    expect(root?.querySelector('[data-sug-action="approve"]')).toBeNull();
  });

  it("routes dismiss and markStagedApplied through er-editor-api /suggestions/review and clears Approved live", async () => {
    const { window, root, fetch, applyChanges } = await setupReview(
      async () => new Response(JSON.stringify({ ok: true })),
    );
    (window.document.getElementById("password") as HTMLInputElement).value = "team-secret";

    // Approve first -> stages in localStorage and calls applyChanges
    root?.querySelector<HTMLButtonElement>('[data-sug-action="approve"]')?.click();
    await vi.waitFor(() => expect(applyChanges).toHaveBeenCalledTimes(1));

    // Save succeeds -> markStagedApplied posts batch applied to er-editor-api (not er-save-api)
    const res = await window.communitySuggestions.markStagedApplied("team-secret");
    expect(res.ok).toBe(true);
    const reviewCalls = fetch.mock.calls.filter(([url]) => url.endsWith("/suggestions/review"));
    expect(reviewCalls).toHaveLength(1);
    expect(String(reviewCalls[0][0])).toContain("er-editor-api.heraklines.workers.dev/suggestions/review");
    expect(JSON.parse(String(reviewCalls[0][1]?.body))).toEqual({
      password: "team-secret",
      ids: ["review-test"],
      action: "applied",
    });
    // Local Approved count drops to 0 and Applied becomes 1 immediately without refresh
    const approvedTab = root?.querySelector('[data-sug-status="approved"] .sug-tab-n')?.textContent;
    const appliedTab = root?.querySelector('[data-sug-status="applied"] .sug-tab-n')?.textContent;
    expect(approvedTab).toBe("0");
    expect(appliedTab).toBe("1");
  });

  it("approving an explicit null deletion passes null even when legacy baseline was null", async () => {
    const dom = new JSDOM('<input id="password"><main id="root"></main>', {
      url: "https://er-editor.pages.dev/",
      runScripts: "outside-only",
    });
    const window = dom.window;
    windows.push(window);
    const root = window.document.getElementById("root");
    const applyChanges = vi.fn();
    window.fetch = vi.fn(async (url: string) =>
      url.endsWith("/staff/list")
        ? new Response(
            JSON.stringify({
              items: [
                {
                  id: "delete-move-test",
                  entityType: "move",
                  entityKey: "custom_move_7017",
                  entityLabel: "Custom Move 7017",
                  author: "Tester",
                  status: "open",
                  changes: { "custom-moves": { custom_move_7017: null } },
                  baseline: { "custom-moves": { custom_move_7017: null } },
                },
              ],
            }),
          )
        : new Response(JSON.stringify({ ok: true })),
    );
    window.AbortSignal.timeout = AbortSignal.timeout;
    window.erAppBridge = {
      activeTab: () => "suggestions",
      applyChanges,
      catalogs: () => ({}),
      currentValue: () => ({ id: 7017, name: "Esc Key", mode: "custom" }),
    };
    window.eval(source);
    window.communitySuggestions.render(root);
    await vi.waitFor(() => expect(root?.querySelector('[data-sug-action="approve"]')).not.toBeNull());
    root?.querySelector<HTMLButtonElement>('[data-sug-action="approve"]')?.click();
    await vi.waitFor(() => expect(applyChanges).toHaveBeenCalledTimes(1));
    expect(applyChanges).toHaveBeenCalledWith(
      { "custom-moves": { custom_move_7017: null } },
      expect.objectContaining({ baseline: { "custom-moves": { custom_move_7017: null } } }),
    );
  });

  it("routes password-authenticated dismiss through er-editor-api /suggestions/review", async () => {
    const { window, root, fetch } = await setupReview(async () => new Response(JSON.stringify({ ok: true })));
    (window.document.getElementById("password") as HTMLInputElement).value = "team-secret";
    root?.querySelector<HTMLButtonElement>('[data-sug-action="dismiss"]')?.click();
    await vi.waitFor(() =>
      expect(fetch.mock.calls.some(([url]) => String(url).endsWith("/suggestions/review"))).toBe(true),
    );
    const call = fetch.mock.calls.find(([url]) => String(url).endsWith("/suggestions/review"));
    expect(String(call?.[0])).toContain("er-editor-api.heraklines.workers.dev/suggestions/review");
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      password: "team-secret",
      id: "review-test",
      action: "dismiss",
    });
  });
});
