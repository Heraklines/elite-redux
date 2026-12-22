import { describe, expect, it, vi } from "vitest";

// Only the Workers runtime provides this package; the gate under test never reaches it.
const getContainer = vi.fn();
vi.mock("@cloudflare/containers", () => ({ Container: class {}, getContainer }));

describe("AI generation gate", () => {
  it("401s a random token without an Origin and never reaches the rate-limited container", async () => {
    const worker = (await import("../../workers/er-ability-ai/src/index")).default;
    const response = await worker.fetch(
      new Request("https://ai.test/generate", { method: "POST", headers: { Authorization: "random" } }),
      {
        ALLOWED_ORIGINS: "",
        OPENAI_API_KEY: "k",
        AUTH_API: { fetch: async () => new Response(null, { status: 401 }) },
      } as never,
    );
    expect(response.status).toBe(401);
    expect(getContainer).not.toHaveBeenCalled();
  });
});
