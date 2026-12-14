// Phase 7.2d (second Codex review of PR #64): fixed targets of the production smoke test, as pure functions so
// every rule is unit-tested (tests/productionSmokeConfig.test.mjs) before any network access happens.

/** Production targets (project frkkkzzippiaklonpkuw). Not secret: both are in the public app bundle. */
export const PRODUCTION_SUPABASE_ORIGIN = "https://frkkkzzippiaklonpkuw.supabase.co";
export const PRODUCTION_APP_ORIGIN = "https://mylvl-chi.vercel.app";
export const LOCAL_FLAG = "--local-test-double";
const LOOPBACK_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost):[1-9][0-9]{1,4}$/;
/**
 * Resolves the two origins without any network access. Production: fixed constants; a configured value must be
 * exactly the same string (optionally with one trailing slash) – no parsing that could accept a user-info part,
 * another port, a subdomain, a path or a lookalike host. Local test-double mode: loopback origins only.
 */
export function resolveOrigins(argv, values) {
  const local = argv.includes(LOCAL_FLAG);
  const pick = (name, fixed) => {
    const raw = values[name];
    if (local) return LOOPBACK_ORIGIN.test(raw ?? "") ? raw : { error: `${name} must be a loopback origin like http://127.0.0.1:4799 in local mode` };
    if (raw === undefined || raw === "") return fixed;
    return raw === fixed || raw === fixed + "/" ? fixed : { error: `${name} must be exactly ${fixed}` };
  };
  const supabaseOrigin = pick("PROD_SMOKE_SUPABASE_URL", PRODUCTION_SUPABASE_ORIGIN);
  const appOrigin = pick("PROD_SMOKE_BASE_URL", PRODUCTION_APP_ORIGIN);
  for (const value of [supabaseOrigin, appOrigin]) if (typeof value !== "string") return value;
  if (supabaseOrigin === appOrigin) return { error: "app and Supabase must be different origins" };
  return { supabaseOrigin, appOrigin, local };
}

/** JSON with sorted object keys at every level, so equal data always gives the same text. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}
