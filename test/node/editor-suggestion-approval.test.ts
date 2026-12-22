import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../workers/er-editor-api/src/index";

const env = {
  GITHUB_TOKEN: "test-github-token",
  GITHUB_REPO: "Heraklines/elite-redux",
  GITHUB_BRANCH: "feat/elite-redux-port",
  EDITOR_PASSWORD: "server-only-test-password",
  ALLOWED_ORIGIN: "*",
};

function request(path: string, body: unknown) {
  return new Request(`https://er-editor-api.test${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

afterEach(() => vi.unstubAllGlobals());

function database(changes = 1) {
  const run = vi.fn(async () => ({ meta: { changes } }));
  const bind = vi.fn((..._values: (string | number)[]) => ({ run }));
  const prepare = vi.fn((_query: string) => ({ bind }));
  return { prepare, bind, run };
}

describe("editor suggestion approval", () => {
  it("only approves the matching open suggestion without calling the save API or GitHub", async () => {
    const db = database();
    const external = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", external);
    const response = await worker.fetch(request("/suggestions/approve", { id: "review-test" }), {
      ...env,
      SUGGESTIONS_DB: db,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, id: "review-test", status: "approved" });
    expect(db.prepare).toHaveBeenCalledExactlyOnceWith(
      "UPDATE community_editor_suggestions SET status = 'approved', reviewer_note = '', reviewed_at = ?1, updated_at = ?1 WHERE id = ?2 AND status = 'open'",
    );
    expect(db.bind).toHaveBeenCalledExactlyOnceWith(expect.any(Number), "review-test");
    expect(db.run).toHaveBeenCalledTimes(1);
    expect(external).not.toHaveBeenCalled();
  });

  it.each([
    { id: "review-test", action: "applied" },
    { id: "review-test", action: "dismiss" },
    { id: "review-test", deploy: true },
    { id: "review-test", password: "anything" },
    { id: "../save" },
    { id: "x".repeat(2049) },
  ])("rejects extra authority or invalid input: %j", async body => {
    const db = database();
    const response = await worker.fetch(request("/suggestions/approve", body), {
      ...env,
      SUGGESTIONS_DB: db,
    });
    expect([400, 413]).toContain(response.status);
    expect(db.prepare).not.toHaveBeenCalled();
  });

  it("reports a stale suggestion without staging another approval", async () => {
    const response = await worker.fetch(request("/suggestions/approve", { id: "review-test" }), {
      ...env,
      SUGGESTIONS_DB: database(0),
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "Suggestion is no longer in a reviewable state." });
  });

  it("fails closed without a database binding", async () => {
    const response = await worker.fetch(request("/suggestions/approve", { id: "review-test" }), env);
    expect(response.status).toBe(503);
  });

  it("reports database failures without exposing internal details", async () => {
    const db = database();
    db.run.mockRejectedValueOnce(new Error("private database detail"));
    const response = await worker.fetch(request("/suggestions/approve", { id: "review-test" }), {
      ...env,
      SUGGESTIONS_DB: db,
    });
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("private database detail");
  });

  it.each(["/save", "/deploy"])("leaves %s password-protected", async path => {
    const external = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", external);
    const response = await worker.fetch(request(path, { file: "egg-moves", delta: {} }), env);
    expect(response.status).toBe(401);
    expect(external).not.toHaveBeenCalled();
  });
});

describe("editor suggestion staff review (/suggestions/review)", () => {
  it("requires the editor password before touching D1", async () => {
    const db = database();
    const resMissing = await worker.fetch(request("/suggestions/review", { id: "s1", action: "applied" }), {
      ...env,
      SUGGESTIONS_DB: db,
    });
    expect(resMissing.status).toBe(401);
    const resWrong = await worker.fetch(
      request("/suggestions/review", { password: "wrong", id: "s1", action: "dismiss" }),
      { ...env, SUGGESTIONS_DB: db },
    );
    expect(resWrong.status).toBe(401);
    expect(db.prepare).not.toHaveBeenCalled();
  });

  it("marks a batch of approved suggestions applied directly in D1 without calling er-save-api", async () => {
    const db = database(2);
    const external = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", external);
    const res = await worker.fetch(
      request("/suggestions/review", {
        password: env.EDITOR_PASSWORD,
        ids: ["sug-1", "sug-2", "sug-1"],
        action: "applied",
      }),
      { ...env, SUGGESTIONS_DB: db },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      status: "applied",
      ids: ["sug-1", "sug-2"],
      updated: 2,
    });
    expect(db.prepare).toHaveBeenCalledExactlyOnceWith(
      "UPDATE community_editor_suggestions SET status = 'applied', applied_at = COALESCE(applied_at, ?1), updated_at = ?1 WHERE status = 'approved' AND id IN (?2, ?3)",
    );
    expect(db.bind).toHaveBeenCalledExactlyOnceWith(expect.any(Number), "sug-1", "sug-2");
    expect(external).not.toHaveBeenCalled();
  });

  it("dismisses an open or approved suggestion with an optional note", async () => {
    const db = database(1);
    const res = await worker.fetch(
      request("/suggestions/review", {
        password: env.EDITOR_PASSWORD,
        id: "sug-9",
        action: "dismiss",
        note: "Duplicate submission",
      }),
      { ...env, SUGGESTIONS_DB: db },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, id: "sug-9", status: "dismissed" });
    expect(db.bind).toHaveBeenCalledExactlyOnceWith("Duplicate submission", expect.any(Number), "sug-9");
  });

  it.each([
    { password: env.EDITOR_PASSWORD, id: "s1", action: "approve" },
    { password: env.EDITOR_PASSWORD, ids: [], action: "applied" },
    { password: env.EDITOR_PASSWORD, id: "../bad", action: "dismiss" },
    { password: env.EDITOR_PASSWORD, id: "s1", action: "applied", extra: true },
  ])("rejects invalid review payloads: %j", async body => {
    const db = database();
    const res = await worker.fetch(request("/suggestions/review", body), { ...env, SUGGESTIONS_DB: db });
    expect(res.status).toBe(400);
    expect(db.prepare).not.toHaveBeenCalled();
  });

  it("fails closed when SUGGESTIONS_DB is missing and hides DB errors", async () => {
    const res503 = await worker.fetch(
      request("/suggestions/review", { password: env.EDITOR_PASSWORD, id: "s1", action: "applied" }),
      env,
    );
    expect(res503.status).toBe(503);

    const db = database();
    db.run.mockRejectedValueOnce(new Error("secret sqlite trace"));
    const res502 = await worker.fetch(
      request("/suggestions/review", { password: env.EDITOR_PASSWORD, id: "s1", action: "applied" }),
      { ...env, SUGGESTIONS_DB: db },
    );
    expect(res502.status).toBe(502);
    expect(await res502.text()).not.toContain("secret sqlite trace");
  });
});
