import { Container, getContainer } from "@cloudflare/containers";
import { type AuthEnv, callerIdentity } from "./auth";

interface Env extends AuthEnv {
  ABILITY_AI: DurableObjectNamespace<AbilityAiContainer>;
  AUTH_ENCRYPTION_KEY: string;
  CODEX_AUTH_BOOTSTRAP?: string;
  CODEX_AUTH_BOOTSTRAP_VERSION: string;
  ABILITY_AI_RUNTIME_VERSION: string;
  NVIDIA_NIM_API_KEY?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL: string;
  OPENAI_REASONING_EFFORT: string;
  DAILY_GENERATION_LIMIT: string;
  PER_USER_MINUTE_LIMIT?: string;
  PER_USER_DAILY_LIMIT?: string;
  ALLOWED_ORIGINS: string;
  CODEX_MODEL: string;
  CODEX_EFFORT: string;
  NVIDIA_NIM_MODEL: string;
  NVIDIA_NIM_FALLBACK_MODEL: string;
}

interface StoredAuth {
  version: 1;
  iv: string;
  data: string;
  bootstrapVersion?: string;
}

interface RateWindow {
  start: number;
  count: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const publicPaths = new Set([
  "/generate",
  "/generate-item",
  "/generate-move",
  "/generate-encounter",
  "/generate-condition",
  "/generate-biome",
  "/generate-timeline",
  "/cancel",
]);
const maxGenerateBodyBytes = 8_388_608;

function base64(bytes: Uint8Array): string {
  let value = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    value += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(value);
}

function unbase64(value: string): Uint8Array {
  const decoded = atob(value);
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index++) {
    bytes[index] = decoded.charCodeAt(index);
  }
  return bytes;
}

async function encryptionKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encrypt(value: string, secret: string, bootstrapVersion: string): Promise<StoredAuth> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await encryptionKey(secret), encoder.encode(value));
  return { version: 1, iv: base64(iv), data: base64(new Uint8Array(data)), bootstrapVersion };
}

async function decrypt(value: StoredAuth, secret: string): Promise<string> {
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unbase64(value.iv) },
    await encryptionKey(secret),
    unbase64(value.data),
  );
  return decoder.decode(data);
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

async function drain(stream: ReadableStream<Uint8Array>): Promise<void> {
  const reader = stream.getReader();
  while (!(await reader.read()).done) {}
}

export class AbilityAiContainer extends Container<Env> {
  defaultPort = 8080;
  sleepAfter = "2m";
  enableInternet = true;
  envVars: Record<string, string>;
  private restoredInstance = "";
  private readonly runtimeEnv: Env;

  constructor(ctx: DurableObjectState<Record<string, never>>, runtimeEnv: Env) {
    super(ctx, runtimeEnv);
    this.runtimeEnv = runtimeEnv;
    this.envVars = {
      CODEX_MODEL: runtimeEnv.CODEX_MODEL,
      CODEX_EFFORT: runtimeEnv.CODEX_EFFORT,
      NVIDIA_NIM_API_KEY: runtimeEnv.NVIDIA_NIM_API_KEY ?? "",
      OPENAI_API_KEY: runtimeEnv.OPENAI_API_KEY ?? "",
      OPENAI_MODEL: runtimeEnv.OPENAI_MODEL,
      OPENAI_REASONING_EFFORT: runtimeEnv.OPENAI_REASONING_EFFORT,
      NVIDIA_NIM_MODEL: runtimeEnv.NVIDIA_NIM_MODEL,
      NVIDIA_NIM_FALLBACK_MODEL: runtimeEnv.NVIDIA_NIM_FALLBACK_MODEL,
    };
  }

  private async restoreAuth(): Promise<Response | undefined> {
    const instanceResponse = await this.containerFetch("http://localhost/internal/instance");
    if (!instanceResponse.ok) {
      return json({ error: "The ability builder container did not start" }, 503);
    }
    const instance = await instanceResponse.text();
    if (instance === this.restoredInstance) {
      return;
    }
    const stored = await this.ctx.storage.get<StoredAuth>("codex-auth");
    let auth = this.runtimeEnv.CODEX_AUTH_BOOTSTRAP ?? "";
    if (stored?.bootstrapVersion === this.runtimeEnv.CODEX_AUTH_BOOTSTRAP_VERSION) {
      try {
        auth = await decrypt(stored, this.runtimeEnv.AUTH_ENCRYPTION_KEY);
      } catch {
        return json({ error: "The saved Codex login could not be decrypted" }, 500);
      }
    }
    if (!auth) {
      return json({ error: "The ability builder credentials are not configured" }, 503);
    }
    if (stored?.bootstrapVersion !== this.runtimeEnv.CODEX_AUTH_BOOTSTRAP_VERSION) {
      await this.ctx.storage.put(
        "codex-auth",
        await encrypt(auth, this.runtimeEnv.AUTH_ENCRYPTION_KEY, this.runtimeEnv.CODEX_AUTH_BOOTSTRAP_VERSION),
      );
    }
    const response = await this.containerFetch("http://localhost/internal/auth/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: auth,
    });
    if (!response.ok) {
      return json({ error: "The saved Codex login could not be restored" }, 500);
    }
    this.restoredInstance = instance;
    return;
  }

  private async persistAuth(): Promise<void> {
    const response = await this.containerFetch("http://localhost/internal/auth/export");
    if (response.status === 204) {
      await this.ctx.storage.delete("codex-auth");
      return;
    }
    if (!response.ok) {
      return;
    }
    const auth = await response.text();
    if (auth.length > 0) {
      await this.ctx.storage.put(
        "codex-auth",
        await encrypt(auth, this.runtimeEnv.AUTH_ENCRYPTION_KEY, this.runtimeEnv.CODEX_AUTH_BOOTSTRAP_VERSION),
      );
    }
  }

  private async takeRateSlot(userKey: string | null): Promise<{ ok: boolean; reason?: string }> {
    const now = Date.now();
    const day = new Date(now).toISOString().slice(0, 10);
    // Per-user minute + daily caps (applied for every caller so no single user can exhaust the pool).
    if (userKey) {
      const userMinLimit = Number(this.runtimeEnv.PER_USER_MINUTE_LIMIT) || 12;
      const userDayLimit = Number(this.runtimeEnv.PER_USER_DAILY_LIMIT) || 40;
      const uMinKey = `u-min:${userKey}`;
      const uDayKey = `u-day:${userKey}`;
      const uCur = (await this.ctx.storage.get<RateWindow>(uMinKey)) ?? { start: now, count: 0 };
      const uWin = now - uCur.start >= 60_000 ? { start: now, count: 0 } : uCur;
      if (uWin.count >= userMinLimit) {
        return { ok: false, reason: `Rate limit reached (${userMinLimit} requests/min per user). Please wait a moment.` };
      }
      const uDaily = (await this.ctx.storage.get<{ day: string; count: number }>(uDayKey)) ?? { day, count: 0 };
      const uToday = uDaily.day === day ? uDaily : { day, count: 0 };
      if (uToday.count >= userDayLimit) {
        return { ok: false, reason: `Daily per-user AI limit reached (${userDayLimit}/day). Try again tomorrow!` };
      }
      // Global ceiling so the editor cannot run up the OpenAI bill.
      const current = (await this.ctx.storage.get<RateWindow>("rate-window")) ?? { start: now, count: 0 };
      const window = now - current.start >= 60_000 ? { start: now, count: 0 } : current;
      if (window.count >= 12) {
        return { ok: false, reason: "The AI builder is busy (limit: 12 requests/min). Please try again in a moment." };
      }
      const daily = (await this.ctx.storage.get<{ day: string; count: number }>("daily-window")) ?? { day, count: 0 };
      const today = daily.day === day ? daily : { day, count: 0 };
      if (today.count >= (Number(this.runtimeEnv.DAILY_GENERATION_LIMIT) || 300)) {
        return { ok: false, reason: "Daily AI builder capacity reached. Please try again tomorrow!" };
      }
      uWin.count++;
      uToday.count++;
      window.count++;
      today.count++;
      await this.ctx.storage.put(uMinKey, uWin);
      await this.ctx.storage.put(uDayKey, uToday);
      await this.ctx.storage.put("rate-window", window);
      await this.ctx.storage.put("daily-window", today);
      return { ok: true };
    }
    const current = (await this.ctx.storage.get<RateWindow>("rate-window")) ?? { start: now, count: 0 };
    const window = now - current.start >= 60_000 ? { start: now, count: 0 } : current;
    if (window.count >= 12) {
      return { ok: false, reason: "The AI builder is busy (limit: 12 requests/min). Please try again in a moment." };
    }
    const daily = (await this.ctx.storage.get<{ day: string; count: number }>("daily-window")) ?? { day, count: 0 };
    const today = daily.day === day ? daily : { day, count: 0 };
    if (today.count >= (Number(this.runtimeEnv.DAILY_GENERATION_LIMIT) || 300)) {
      return { ok: false, reason: "Daily AI builder capacity reached. Please try again tomorrow!" };
    }
    today.count++;
    window.count++;
    await this.ctx.storage.put("rate-window", window);
    await this.ctx.storage.put("daily-window", today);
    return { ok: true };
  }

  override async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (!publicPaths.has(path)) {
      return json({ error: "Not found" }, 404);
    }
    const rate = await this.takeRateSlot(request.headers.get("X-Editor-User-Key"));
    if (!rate.ok) {
      return json({ error: rate.reason ?? "Rate limit exceeded. Please try again later." }, 429);
    }
    // The OpenAI path needs no Codex login; only restore it for the legacy Codex path.
    const usesOpenAi = Boolean(this.runtimeEnv.OPENAI_API_KEY);
    const restoreError = usesOpenAi ? undefined : await this.restoreAuth();
    if (restoreError) {
      return restoreError;
    }
    const response = await this.containerFetch(request);
    if (usesOpenAi) {
      return response;
    }
    if (!response.body) {
      this.ctx.waitUntil(this.persistAuth());
      return response;
    }
    const [clientBody, observedBody] = response.body.tee();
    this.ctx.waitUntil(drain(observedBody).then(() => this.persistAuth()));
    return new Response(clientBody, response);
  }

  override async onActivityExpired(): Promise<void> {
    if (!this.runtimeEnv.OPENAI_API_KEY) {
      await this.persistAuth();
    }
    await this.stop();
  }
}

function allowedOrigins(env: Env): Set<string> {
  return new Set(
    env.ALLOWED_ORIGINS.split(",")
      .map(origin => origin.trim())
      .filter(Boolean),
  );
}

function withCors(response: Response, origin: string | null, env: Env): Response {
  const headers = new Headers(response.headers);
  if (origin && allowedOrigins(env).has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Editor-Auth");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    if (origin && !allowedOrigins(env).has(origin)) {
      return json({ error: "Origin not allowed" }, 403);
    }
    if (request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }), origin, env);
    }
    const path = new URL(request.url).pathname;
    if (path === "/health" && request.method === "GET") {
      return withCors(json({ ok: true }), origin, env);
    }
    if (request.method !== "POST" || !publicPaths.has(path)) {
      return withCors(json({ error: "Not found" }, 404), origin, env);
    }
    if (!env.OPENAI_API_KEY && !env.AUTH_ENCRYPTION_KEY) {
      return withCors(json({ error: "Ability builder secrets are not configured" }, 503), origin, env);
    }
    const contentLength = Number(request.headers.get("Content-Length") ?? 0);
    if (contentLength > maxGenerateBodyBytes) {
      return withCors(json({ error: "Ability builder request is too large" }, 413), origin, env);
    }
    // Refused before the container is touched, so a stranger never counts against a rate limit.
    const identity = await callerIdentity(request, env);
    if (identity === null) {
      return withCors(
        json({ error: "Enter the editor password or sign in to use the AI builder" }, 401),
        origin,
        env,
      );
    }
    const headers = new Headers(request.headers);
    for (const name of ["Cookie", "Authorization", "X-Editor-Auth"]) {
      headers.delete(name);
    }
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(identity));
    const userKey = Array.from(new Uint8Array(digest).slice(0, 12), b => b.toString(16).padStart(2, "0")).join("");
    headers.set("X-Editor-User-Key", userKey);
    const internalRequest = new Request(request, { headers });
    const response = await getContainer(env.ABILITY_AI, `editor-primary-${env.ABILITY_AI_RUNTIME_VERSION}`).fetch(
      internalRequest,
    );
    return withCors(response, origin, env);
  },
} satisfies ExportedHandler<Env>;
