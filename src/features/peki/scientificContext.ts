import { PRODUCTION_CONTEXT, scientificPolicyStatus, type ScientificContext } from "../../../shared/domain/peki/scientific/config.ts";

/**
 * Phase 9.5d.2: the scientific engine (2.0.0) stays inactive in production until the release approval
 * (SCIENTIFIC_APPROVAL.releaseApproval). The authorised test context needs all three conditions at once:
 *   1. a build flag `VITE_PEKI_SCIENTIFIC_TEST_CONTEXT=1` (only the E2E/local build sets it),
 *   2. a loopback Supabase URL (127.0.0.1/localhost: the Supabase test double, never production),
 *   3. the device flag `localStorage["mylvl.pekiScientificTest"] === "1"`.
 * A production build has none of them, so the gate cannot be opened there (A-T44: TEST_ONLY is not usable in production).
 */
export const SCIENTIFIC_TEST_STORAGE_KEY = "mylvl.pekiScientificTest";

type GateInput = { buildFlag?: string; supabaseUrl?: string; storageFlag?: string | null };

export function isLoopbackUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const host = new URL(url).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "[::1]";
  } catch { return false; }
}

/** Pure gate (unit-tested): returns the test context only when every condition holds. */
export function resolveScientificContext({ buildFlag, supabaseUrl, storageFlag }: GateInput): ScientificContext {
  if (buildFlag === "1" && isLoopbackUrl(supabaseUrl) && storageFlag === "1") return { mode: "test_only", reason: "local test context (Supabase test double)" };
  return PRODUCTION_CONTEXT;
}

function readStorageFlag(): string | null {
  try { return typeof localStorage === "undefined" ? null : localStorage.getItem(SCIENTIFIC_TEST_STORAGE_KEY); } catch { return null; }
}

export function currentScientificContext(): ScientificContext {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  return resolveScientificContext({ buildFlag: env.VITE_PEKI_SCIENTIFIC_TEST_CONTEXT, supabaseUrl: env.VITE_SUPABASE_URL, storageFlag: readStorageFlag() });
}

/** True when new plans and plan updates use the scientific engine (approval, or the authorised test context). */
export const scientificEngineActive = (context: ScientificContext = currentScientificContext()) => scientificPolicyStatus(context).active;
