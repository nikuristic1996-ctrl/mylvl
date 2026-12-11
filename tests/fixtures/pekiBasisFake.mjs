// Test helper (not a test file): emulates the database function peki_read_activity_basis
// for fake Supabase clients. Rows come from the fake `activities` / `garmin_activity_imports`
// table entries (an entry may be a function for sequential reads); the fingerprint is a hash
// of exactly the rows returned, as in the database.
import { createHash } from "node:crypto";

export const fakeBasisFingerprint = (activities, imports) =>
  "v2:" + createHash("sha256").update(JSON.stringify(activities) + "#" + JSON.stringify(imports)).digest("hex");

export function fakeReadActivityBasis(tables, args) {
  const pick = (table) => { const entry = tables[table]; return (typeof entry === "function" ? entry() : entry) ?? { data: [], error: null }; };
  const activities = pick("activities");
  const imports = pick("garmin_activity_imports");
  if (activities.error || imports.error) return { data: null, error: activities.error ?? imports.error };
  const a = activities.data ?? [], g = imports.data ?? [];
  return { data: { since: args?.p_since, fingerprint: fakeBasisFingerprint(a, g), activities: a, imports: g }, error: null };
}
