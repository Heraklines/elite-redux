import { describe, expect, it } from "vitest";
import worker from "../../../workers/er-save-api/src/index";

describe("account registration", () => {
  it.each(["Ash@d{999}", "Ash$Ketchum"])("rejects the message codes in %s", async username => {
    const request = new Request("https://save.test/account/register", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username, password: "longenough" }),
    });
    const res = await worker.fetch(request, {} as Parameters<typeof worker.fetch>[1]);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("@ or $");
  });
});
