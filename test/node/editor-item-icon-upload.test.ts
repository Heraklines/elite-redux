/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../workers/er-editor-api/src/index";

const SAMPLE_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function makeEnv() {
  return {
    GITHUB_TOKEN: "ghp_test_token",
    GITHUB_REPO: "Heraklines/elite-redux",
    GITHUB_BRANCH: "feat/elite-redux-port",
    ASSETS_REPO: "Heraklines/er-assets",
    ASSETS_BRANCH: "main",
    EDITOR_PASSWORD: "secret",
    ALLOWED_ORIGIN: "*",
  } as unknown as Parameters<typeof worker.fetch>[1];
}

describe("ER Editor Worker â€” Custom Item Icon upload & auto-offload to er-assets", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uploads a PNG icon via POST /upload-item-icon and commits both image + manifest.json to er-assets", async () => {
    const blobs: { content: string; encoding: string }[] = [];
    let createdTree: Array<{ path: string }> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("/contents/images/items/custom/manifest.json")) {
        return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
      }
      if (url.endsWith("/git/ref/heads/main")) {
        return new Response(JSON.stringify({ object: { sha: "base_head_sha" } }), { status: 200 });
      }
      if (url.endsWith("/git/commits/base_head_sha")) {
        return new Response(JSON.stringify({ tree: { sha: "base_tree_sha" } }), { status: 200 });
      }
      if (url.endsWith("/git/blobs") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        blobs.push(body);
        return new Response(JSON.stringify({ sha: `blob_${blobs.length}` }), { status: 201 });
      }
      if (url.endsWith("/git/trees") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        createdTree = body.tree;
        return new Response(JSON.stringify({ sha: "new_tree_sha" }), { status: 201 });
      }
      if (url.endsWith("/git/commits") && init?.method === "POST") {
        return new Response(JSON.stringify({ sha: "new_commit_sha" }), { status: 201 });
      }
      if (url.endsWith("/git/refs/heads/main") && init?.method === "PATCH") {
        return new Response(JSON.stringify({ ref: "refs/heads/main" }), { status: 200 });
      }
      return new Response("unexpected: " + url, { status: 500 });
    });

    const badAuth = await worker.fetch(
      new Request("https://editor.test/upload-item-icon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "wrong", key: "ward_gem", label: "Ward Gem", pngBase64: SAMPLE_PNG_B64 }),
      }),
      makeEnv(),
    );
    expect(badAuth.status).toBe(401);

    const badPng = await worker.fetch(
      new Request("https://editor.test/upload-item-icon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: "secret",
          key: "ward_gem",
          label: "Ward Gem",
          pngBase64: "not-a-png-at-all!!",
        }),
      }),
      makeEnv(),
    );
    expect(badPng.status).toBe(400);

    const okRes = await worker.fetch(
      new Request("https://editor.test/upload-item-icon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: "secret",
          key: "ward_gem",
          label: "Ward Gem",
          pngBase64: `data:image/png;base64,${SAMPLE_PNG_B64}`,
          tags: ["held", "ward"],
          rightsConfirmed: true,
        }),
      }),
      makeEnv(),
    );
    expect(okRes.status).toBe(200);
    const data = (await okRes.json()) as {
      ok: boolean;
      key: string;
      path: string;
      assetsCommit: string;
      manifest: { icons: Record<string, { file: string }> };
    };
    expect(data.ok).toBe(true);
    expect(data.key).toBe("er_custom_ward_gem");
    expect(data.path).toBe("images/items/custom/er_custom_ward_gem.png");
    expect(data.assetsCommit).toBe("new_commit_sha");
    expect(data.manifest.icons.er_custom_ward_gem.file).toBe("images/items/custom/er_custom_ward_gem.png");
    expect(createdTree.map(t => t.path).sort()).toEqual([
      "images/items/custom/er_custom_ward_gem.png",
      "images/items/custom/manifest.json",
    ]);
  });

  it("auto-offloads inline customIconDataUrl to er-assets on custom-items save and keeps er-custom-items.json lean", async () => {
    let savedJson: Record<string, Record<string, unknown>> | null = null;
    let uploadedPaths: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("er-assets/contents/images/items/custom/manifest.json")) {
        return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
      }
      if (url.includes("er-assets/git/ref/heads/main")) {
        return new Response(JSON.stringify({ object: { sha: "a_head" } }), { status: 200 });
      }
      if (url.includes("er-assets/git/commits/a_head")) {
        return new Response(JSON.stringify({ tree: { sha: "a_tree" } }), { status: 200 });
      }
      if (url.includes("er-assets/git/blobs")) {
        return new Response(JSON.stringify({ sha: "a_blob" }), { status: 201 });
      }
      if (url.includes("er-assets/git/trees")) {
        const body = JSON.parse(String(init?.body));
        uploadedPaths = body.tree.map((t: { path: string }) => t.path);
        return new Response(JSON.stringify({ sha: "a_new_tree" }), { status: 201 });
      }
      if (url.includes("er-assets/git/commits")) {
        return new Response(JSON.stringify({ sha: "a_commit_sha" }), { status: 201 });
      }
      if (url.includes("er-assets/git/refs/heads/main")) {
        return new Response(JSON.stringify({ ref: "refs/heads/main" }), { status: 200 });
      }
      if (url.includes("er-custom-items.json") && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
      }
      if (url.includes("er-custom-items.json") && init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        savedJson = JSON.parse(Buffer.from(body.content, "base64").toString("utf8"));
        return new Response(JSON.stringify({ commit: { sha: "repo_commit_sha" } }), { status: 200 });
      }
      return new Response("unexpected: " + url, { status: 500 });
    });

    const res = await worker.fetch(
      new Request("https://editor.test/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: "secret",
          file: "custom-items",
          delta: {
            "storm-ward": {
              version: 1,
              id: "storm-ward",
              name: "Storm Ward",
              description: "Blocks CC using charges.",
              kind: "held",
              tier: "ROGUE",
              weight: 8,
              maxStack: 1,
              icon: "absolite",
              customIconDataUrl: `data:image/png;base64,${SAMPLE_PNG_B64}`,
              charges: { maxCharges: 2, startCharges: 2, rechargeWaves: 10 },
              composition: [],
            },
          },
        }),
      }),
      makeEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; assetsCommit?: string };
    expect(body.ok).toBe(true);
    expect(body.assetsCommit).toBe("a_commit_sha");
    expect(uploadedPaths.sort()).toEqual([
      "images/items/custom/er_custom_storm_ward.png",
      "images/items/custom/manifest.json",
    ]);
    expect(savedJson?.["storm-ward"]?.customIconUrl).toBe("images/items/custom/er_custom_storm_ward.png");
    expect(savedJson?.["storm-ward"]?.customIconDataUrl).toBe("");
    expect(savedJson?.["storm-ward"]?.icon).toBe("er_custom_storm_ward");
  });
});
