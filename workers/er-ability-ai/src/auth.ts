// Who may spend paid AI generations. Verification is delegated to the workers that own each
// credential (service bindings), so this worker holds no copy of either secret.

interface Service {
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

export interface AuthEnv {
  /** er-editor-api: verifies the staff editor password (/auth-check). */
  EDITOR_API?: Service;
  /** er-save-api: verifies a player session token (/account/info). */
  AUTH_API?: Service;
}

/** The identity to rate-limit, or null when the request carries no credential that verifies. */
export async function callerIdentity(request: Request, env: AuthEnv): Promise<string | null> {
  try {
    const password = request.headers.get("X-Editor-Auth");
    if (password && env.EDITOR_API) {
      const response = await env.EDITOR_API.fetch("https://editor.internal/auth-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (response.ok) {
        // The password is shared by the team, so staff are told apart by address.
        return `staff:${request.headers.get("CF-Connecting-IP") ?? ""}`;
      }
    }
    const token = request.headers.get("Authorization");
    if (token && env.AUTH_API) {
      const response = await env.AUTH_API.fetch("https://auth.internal/account/info", {
        headers: { Authorization: token },
      });
      if (response.ok) {
        const { accountId } = (await response.json()) as { accountId?: unknown };
        if (typeof accountId === "string" && accountId) {
          return accountId;
        }
      }
    }
  } catch {
    // A verifier that cannot be reached verifies nothing.
  }
  return null;
}
