import type { AccountAccess, PlatformAuthClient } from "../platform/types.ts";

/** Same limit as the server (supabase/functions/delete-account/handler.ts), which decides. */
const RECENT_SIGN_IN_SECONDS = 10 * 60;

export type DeletionAccount = { userId: string; email: string; needsPassword: boolean; recent: boolean };
export type DeletionResult = "deleted" | "wrong_password" | "sign_in_again" | "changed" | "network" | "failed";

/** Account and time of the last real sign-in from an Authorization header; the server verifies the token itself. */
function describe(authorization: string, nowMs: number): DeletionAccount | null {
  try {
    const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(authorization.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0)))) as
      { sub?: string; email?: string; amr?: Array<{ timestamp?: number }>; app_metadata?: { provider?: string; providers?: string[] } };
    if (!claims.sub) return null;
    const signedInAt = Math.max(0, ...(claims.amr ?? []).map(({ timestamp }) => Number(timestamp) || 0));
    return { userId: claims.sub, email: claims.email ?? "", needsPassword: (claims.app_metadata?.providers ?? [claims.app_metadata?.provider]).includes("email"), recent: nowMs / 1000 - signedInAt < RECENT_SIGN_IN_SECONDS };
  } catch { return null; }
}

/**
 * Deletes the signed-in account. Every request carries the token of the sign-in the page belongs to (`AccountAccess`,
 * src/state/sessionScope.ts). The password is checked on `fresh`, a client without storage: a wrong password or a cancelled
 * deletion therefore never touches the running session of the app.
 */
export function createAccountDeletion({ app, fresh, clearDevice, now = Date.now }: {
  app: PlatformAuthClient; fresh: () => PlatformAuthClient; clearDevice: (userId: string) => Promise<void>; now?: () => number;
}) {
  const read = async (access: AccountAccess) => {
    const authorization = await access.authorization();
    const account = authorization ? describe(authorization, now()) : null;
    return authorization && account ? { authorization, account } : null;
  };
  return {
    account: async (access: AccountAccess): Promise<DeletionAccount | null> => (await read(access))?.account ?? null,
    async remove(access: AccountAccess, userId: string, password: string | null): Promise<DeletionResult> {
      const current = await read(access);
      // Another account since the page was opened: never delete that one.
      if (current?.account.userId !== userId) return "changed";
      let { authorization } = current;
      if (password !== null) {
        const { data, error } = await fresh().auth.signInWithPassword({ email: current.account.email, password });
        if (error) return (error as { status?: number }).status === 400 ? "wrong_password" : "network";
        if (data.user?.id !== userId || !data.session) return "changed";
        authorization = access.bearer(data.session);
      }
      const { error } = await app.functions.invoke("delete-account", { headers: { Authorization: authorization }, body: { action: "delete", confirmUserId: userId } });
      if (error) {
        const answer = (error as { context?: unknown }).context;
        if (answer instanceof Response) {
          const code = ((await answer.json().catch(() => null)) as { code?: string } | null)?.code;
          return code === "reauthentication_required" ? "sign_in_again" : "failed";
        }
        // The answer got lost: the account may be gone. Ask the server instead of guessing or deleting twice.
        const check = await app.auth.getUser(authorization.replace(/^Bearer /, "")).catch(() => null);
        if ((check?.error as { status?: number } | null)?.status !== 403) return "network";
      }
      await clearDevice(userId).catch(() => undefined);
      // Only this account's session; another one that signed in meanwhile stays.
      if ((await read(access))?.account.userId === userId) await app.auth.signOut({ scope: "local" }).catch(() => undefined);
      return "deleted";
    },
  };
}
export type AccountDeletion = ReturnType<typeof createAccountDeletion>;
