import { describe, expect, it } from "vitest";
import { callerIdentity } from "../../workers/er-ability-ai/src/auth";

const env = {
  EDITOR_API: {
    fetch: async (_url: string, init?: RequestInit) =>
      new Response(null, { status: JSON.parse(String(init?.body)).password === "pw" ? 200 : 401 }),
  },
  AUTH_API: {
    fetch: async (_url: string, init?: RequestInit) =>
      new Headers(init?.headers).get("Authorization") === "session"
        ? Response.json({ accountId: "er-account:5" })
        : new Response(null, { status: 401 }),
  },
};

const identity = (headers: Record<string, string>) =>
  callerIdentity(new Request("https://ai.test/generate", { method: "POST", headers }), env);

describe("AI builder sign-in", () => {
  it("refuses no credential, a random token and a wrong password", async () => {
    expect(await identity({})).toBeNull();
    expect(await identity({ Authorization: "random" })).toBeNull();
    expect(await identity({ "X-Editor-Auth": "nope" })).toBeNull();
  });

  it("identifies staff by address and players by account", async () => {
    expect(await identity({ "X-Editor-Auth": "pw", "CF-Connecting-IP": "1.2.3.4" })).toBe("staff:1.2.3.4");
    expect(await identity({ Authorization: "session" })).toBe("er-account:5");
  });
});
