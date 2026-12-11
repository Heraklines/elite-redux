interface Env {
  BUCKET: R2Bucket;
  SYNC_SECRET: string;
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.byteLength !== bb.byteLength) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < ab.byteLength; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function isAuthorized(req: Request, env: Env): boolean {
  if (!env.SYNC_SECRET) {
    return false;
  }
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) {
    return false;
  }
  return timingSafeEqual(auth.slice(7).trim(), env.SYNC_SECRET);
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function sanitizeKey(raw: string): string | null {
  const decoded = decodeURIComponent(raw).replace(/^\/+/, "");
  if (!decoded || decoded.includes("..") || decoded.startsWith(".git/")) {
    return null;
  }
  return decoded;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!isAuthorized(request, env)) {
      return json({ ok: false, error: "unauthorized" }, 401);
    }
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === "GET" && pathname === "/_health") {
      return json({ ok: true, bucket: "er-assets" });
    }

    if (request.method === "GET" && pathname === "/_list") {
      const cursor = url.searchParams.get("cursor") || undefined;
      const prefix = url.searchParams.get("prefix") || undefined;
      const limit = Math.min(1000, Math.max(1, Number(url.searchParams.get("limit")) || 1000));
      const res = await env.BUCKET.list({ cursor, prefix, limit });
      return json({
        ok: true,
        truncated: res.truncated,
        cursor: res.truncated ? res.cursor : null,
        objects: res.objects.map(o => ({ key: o.key, size: o.size, etag: o.etag })),
      });
    }

    if (pathname.startsWith("/obj/")) {
      const key = sanitizeKey(pathname.slice(5));
      if (!key) {
        return json({ ok: false, error: "invalid key" }, 400);
      }
      if (request.method === "PUT") {
        const contentType =
          request.headers.get("x-r2-content-type") || request.headers.get("content-type") || "application/octet-stream";
        const cacheControl = request.headers.get("x-r2-cache-control") || "public, max-age=31536000, immutable";
        const obj = await env.BUCKET.put(key, request.body, {
          httpMetadata: { contentType, cacheControl },
        });
        return json({ ok: true, key, size: obj?.size ?? 0, etag: obj?.etag ?? "" });
      }
      if (request.method === "DELETE") {
        await env.BUCKET.delete(key);
        return json({ ok: true, deleted: key });
      }
      if (request.method === "HEAD") {
        const head = await env.BUCKET.head(key);
        if (!head) {
          return new Response(null, { status: 404 });
        }
        return new Response(null, {
          status: 200,
          headers: {
            "content-length": String(head.size),
            etag: head.etag,
          },
        });
      }
    }

    return json({ ok: false, error: "not found" }, 404);
  },
};
