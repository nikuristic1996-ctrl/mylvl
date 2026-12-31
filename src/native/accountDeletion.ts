import type { PlatformAuthClient } from "../platform/types.ts";

/** Same limit as the server (supabase/functions/delete-account/handler.ts), which decides. */
const RECENT_SIGN_IN_SECONDS = 10 * 60;

export type DeletionAccount = { userId: string; email: string; needsPassword: boolean; recent: boolean };
export type DeletionResult = "deleted" | "wrong_password" | "sign_in_again" | "changed" | "network" | "failed";

type Session = NonNullable<Awaited<ReturnType<PlatformAuthClient["auth"]["getSession"]>>["data"]["session"]>;

function signInAge(accessToken: string, nowMs: number): number {
  try {
    const { amr } = JSON.parse(atob(accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { amr?: Array<{ timestamp?: number }> };
    return nowMs / 1000 - Math.max(...(amr ?? []).map(({ timestamp }) => Number(timestamp) || 0), 0);
  } catch { return Infinity; }
}

const describe = (session: Session, now: number): DeletionAccount => {
  const providers = session.user.app_metadata?.providers ?? [session.user.app_metadata?.provider];
  return { userId: session.user.id, email: session.user.email ?? "", needsPassword: Array.isArray(providers) && providers.includes("email"), recent: signInAge(session.access_token, now) < RECENT_SIGN_IN_SECONDS };
};

/**
 * Deletes the signed-in account. The new sign-in happens on `fresh`, a client without storage: a wrong password or a
 * cancelled deletion therefore never touches the running session of the app.
 */
export function createAccountDeletion({ app, fresh, clearDevice, now = Date.now }: {
  app: PlatformAuthClient; fresh: () => PlatformAuthClient; clearDevice: (userId: string) => Promise<void>; now?: () => number;
}) {
  const current = async () => (await app.auth.getSession()).data.session;
  return {
    async account(): Promise<DeletionAccount | null> {
      const session = await current();
      return session && describe(session, now());
    },
    async remove(userId: string, password: string | null): Promise<DeletionResult> {
      const session = await current();
      // Another account since the page was opened: never delete that one.
      if (session?.user.id !== userId) return "changed";
      let client = app;
      if (password !== null) {
        client = fresh();
        const { data, error } = await client.auth.signInWithPassword({ email: session.user.email ?? "", password });
        if (error) return (error as { status?: number }).status === 400 ? "wrong_password" : "network";
        if (data.user?.id !== userId) return "changed";
      }
      const { error } = await client.functions.invoke("delete-account", { body: { action: "delete", confirmUserId: userId } });
      if (error) {
        const answer = (error as { context?: unknown }).context;
        const code = answer instanceof Response ? ((await answer.json().catch(() => null)) as { code?: string } | null)?.code : undefined;
        if (!(answer instanceof Response)) {
          // The answer got lost: the account may be gone. Ask the server instead of guessing or deleting twice.
          const check = await app.auth.getUser().catch(() => null);
          if (!check || !check.error || (check.error as { status?: number }).status !== 403) return "network";
        } else return code === "reauthentication_required" ? "sign_in_again" : "failed";
      }
      await clearDevice(userId).catch(() => undefined);
      await app.auth.signOut({ scope: "local" }).catch(() => undefined);
      return "deleted";
    },
  };
}
export type AccountDeletion = ReturnType<typeof createAccountDeletion>;
