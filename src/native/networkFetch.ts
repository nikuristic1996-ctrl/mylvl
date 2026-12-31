/** Subset of CapacitorHttp used here. */
export type NativeHttp = {
  request(options: { url: string; method: string; headers: Record<string, string>; data?: unknown; responseType: "text"; disableRedirects: boolean; connectTimeout: number; readTimeout: number }):
    Promise<{ status: number; headers: Record<string, string>; data: unknown }>;
};

const segments = (url: string) => new URL(url).pathname.split("/").filter(Boolean);

function json(status: number, body: unknown): Response {
  return new Response(body === null ? "null" : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const withoutBody = (status: number) => status === 204 || status === 205 || status === 304;

/**
 * Edge Functions answer browsers only from the MYLVL web origins (supabase/functions/_shared/cors.ts); the
 * WebView origins (https://localhost, capacitor://localhost) are deliberately not on that list, because any
 * local web page could claim them. Native apps use the path the functions already provide for non-browser
 * clients: a request without Origin that must carry a valid user JWT. REST and Auth keep the normal fetch.
 * Nothing is retried here: a lost answer of a write must be resolved by its idempotency key, not by resending.
 */
export function createNativeFetch(http: NativeHttp, webFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    if (segments(request.url)[0] !== "functions") return webFetch(input, init);
    if (request.signal.aborted) throw new DOMException("Aborted", "AbortError");
    const headers: Record<string, string> = {};
    request.headers.forEach((value, name) => { headers[name] = value; });
    const text = await request.text();
    let data: unknown;
    if (text) {
      // iOS accepts JSON only as an object, not as a prepared string.
      try { data = JSON.parse(text); } catch { data = text; }
      headers["content-type"] ??= "application/json";
    }
    const aborted = new Promise<never>((_, reject) =>
      request.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true }));
    let answer;
    try {
      answer = await Promise.race([http.request({ url: request.url, method: request.method, headers, data, responseType: "text",
        disableRedirects: true, connectTimeout: 15_000, readTimeout: 60_000 }), aborted]);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new TypeError("Network request failed"); // same shape as fetch; no native details
    }
    if (withoutBody(answer.status)) return new Response(null, { status: answer.status });
    const body = typeof answer.data === "string" ? answer.data : JSON.stringify(answer.data ?? null);
    const type = Object.entries(answer.headers ?? {}).find(([name]) => name.toLowerCase() === "content-type")?.[1] ?? "application/json";
    return new Response(body, { status: answer.status, headers: { "content-type": type } });
  };
}

const READ_RPCS = new Set(["get_my_progression_stats", "peki_health_status"]);
const READ_ACTIONS = new Set(["garmin-personal:status", "garmin-personal:preview_awards", "peki-adaptive:status", "peki-adaptive:preview", "peki-scientific:status", "peki-scientific:package2"]);

/** "allow", "refuse", or "skip" (a housekeeping write the page load must not fail on: answered without sending it). */
export function readOnlyDecision(method: string, url: string, body: string): "allow" | "refuse" | "skip" {
  const [area, , ...rest] = segments(url);
  const reading = method === "GET" || method === "HEAD";
  if (area === "auth") {
    if (reading) return "allow";
    if (method !== "POST") return "refuse";
    // Signing in, refreshing and signing out are the account holder's own session; no accounts or emails.
    return rest[0] === "token" || rest[0] === "logout" ? "allow" : "refuse";
  }
  if (area === "rest") {
    if (rest[0] === "rpc") {
      if (rest[1] === "archive_my_ended_seasons") return "skip";
      return READ_RPCS.has(rest[1]) ? "allow" : "refuse";
    }
    return reading ? "allow" : "refuse";
  }
  if (area === "functions") {
    let action: unknown;
    try { action = (JSON.parse(body) as { action?: unknown }).action; } catch { return "refuse"; }
    return READ_ACTIONS.has(`${rest[0]}:${String(action)}`) ? "allow" : "refuse";
  }
  return "refuse";
}

export const READ_ONLY_MESSAGE = "This test app is read-only. Nothing was saved.";

/** Test builds against the real project: writes never leave the device (default: refuse). */
export function createReadOnlyFetch(next: typeof fetch): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const decision = readOnlyDecision(request.method, request.url, await request.clone().text());
    if (decision === "skip") return json(200, null);
    if (decision === "refuse") return json(403, { message: READ_ONLY_MESSAGE, error: READ_ONLY_MESSAGE, code: "read_only_build" });
    return next(input, init);
  };
}
