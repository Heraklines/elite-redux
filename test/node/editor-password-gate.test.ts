import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../workers/er-editor-api/src/index";

afterEach(() => vi.unstubAllGlobals());

describe("editor API without an EDITOR_PASSWORD secret", () => {
  it.each(["/save", "/save-batch", "/deploy", "/auth-check", "/suggestions/review", "/media-jobs"])(
    "refuses %s and touches nothing",
    async path => {
      const prepare = vi.fn();
      const external = vi.fn<typeof fetch>();
      vi.stubGlobal("fetch", external);
      const response = await worker.fetch(
        new Request(`https://er-editor-api.test${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: "anything", file: "custom-moves", delta: { a: null }, files: {} }),
        }),
        { GITHUB_REPO: "o/r", GITHUB_BRANCH: "b", ALLOWED_ORIGIN: "*", SUGGESTIONS_DB: { prepare } } as never,
      );
      expect(response.status).toBe(401);
      expect(prepare).not.toHaveBeenCalled();
      expect(external).not.toHaveBeenCalled();
    },
  );
});
