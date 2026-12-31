import { AUTH_CALLBACK_URL } from "./config.ts";

export type DeepLink =
  | { kind: "auth-code"; code: string }
  | { kind: "auth-error"; reason: "cancelled" | "expired" | "failed" }
  | { kind: "rejected" };

/**
 * Reads a URL the operating system opened the app with. Any app or web page can open our scheme, so the link
 * is untrusted input: only the exact callback address is accepted and only a one-time PKCE code is taken from
 * it. Session tokens in a link are refused (that would allow signing the user in to a foreign account), and the
 * code is useless without the verifier this installation keeps in its secure storage. The provider's own error
 * text is never shown.
 */
export function parseDeepLink(raw: string, callback: string = AUTH_CALLBACK_URL): DeepLink {
  if (typeof raw !== "string" || raw.length > 4096) return { kind: "rejected" };
  let url: URL;
  try { url = new URL(raw); } catch { return { kind: "rejected" }; }
  // Compared as text: `host` and `origin` of custom schemes differ between WebView versions.
  if (raw.split(/[?#]/)[0].replace(/\/$/, "") !== callback) return { kind: "rejected" };
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ""));
  const has = (name: string) => url.searchParams.has(name) || fragment.has(name);
  // Supabase reports errors in the query and/or the fragment.
  if (has("error") || has("error_code") || has("error_description")) {
    const code = url.searchParams.get("error_code") ?? fragment.get("error_code") ?? "";
    const error = url.searchParams.get("error") ?? fragment.get("error") ?? "";
    if (code === "otp_expired" || code === "flow_state_expired") return { kind: "auth-error", reason: "expired" };
    return { kind: "auth-error", reason: error === "access_denied" ? "cancelled" : "failed" };
  }
  if ([...fragment.keys()].length > 0) return { kind: "rejected" };
  const codes = url.searchParams.getAll("code");
  if (codes.length !== 1 || !/^[A-Za-z0-9._~-]{8,512}$/.test(codes[0])) return { kind: "rejected" };
  return { kind: "auth-code", code: codes[0] };
}

export type AuthLinkResult = "signed-in" | "cancelled" | "expired" | "failed" | "ignored";

/** Exchanges each code at most once; a repeated delivery of the same link (warm start + launch URL) is ignored. */
export function createAuthLinkHandler(exchange: (code: string) => Promise<{ error: unknown }>, callback: string = AUTH_CALLBACK_URL) {
  const used = new Set<string>();
  return async (raw: string): Promise<AuthLinkResult> => {
    const link = parseDeepLink(raw, callback);
    if (link.kind === "rejected") return "ignored";
    if (link.kind === "auth-error") return link.reason;
    if (used.has(link.code)) return "ignored";
    used.add(link.code);
    try {
      const { error } = await exchange(link.code);
      return error ? "failed" : "signed-in";
    } catch { return "failed"; }
  };
}
