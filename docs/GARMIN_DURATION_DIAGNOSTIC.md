# Garmin duration diagnostic (temporary draft)

This Draft PR prepares a one-shot, read-only diagnostic for the missing Garmin elapsed duration. It has **not** been deployed and no Garmin request has been made.

## Why it is needed

The imported summaries contain no persisted elapsed duration, but the import table does not retain Garmin's source JSON. The existing parser accepts whole-number seconds only and does not inspect the documented activity-detail summaryDTO shape. That proves a parser limitation, but not which representation Garmin returned for the owner's imported runs.

Garmin's official Personal API Swagger documents GET /activity-service/activity/{activityId}. The authenticated token exchange is required before that one activity-detail GET. No Activity Search is repeated.

## When separately approved and deployed

A caller must explicitly send action: diagnose_duration and one numeric providerActivityId.

The function will:

1. Validate the existing authenticated session and configured owner using the current owner gate.
2. Read-check that the exact provider ID is already present in garmin_activity_imports for that owner.
3. Exchange the existing server-side Personal API key for a bearer token.
4. Make exactly one GET to the documented activity-detail endpoint, with no retry.
5. Return only allowlisted duration-field paths from the top level and summaryDTO, field presence, primitive type, numeric/string integer-vs-fraction shape, and an explicit unit: not inferred.

The response does not include the activity ID, activity name, duration values, other measurements, tokens, or raw JSON. No Garmin response is logged or persisted. The database dependency exposes only a read-only existence lookup; it cannot change imports, links, activities, EXP, or PEKI data. Other users fail before the existence lookup and Garmin request. JWT verification remains enabled.

The token exchange plus one activity-detail GET are the only outbound requests. A later approved invocation is a deliberate manual action; this PR creates no UI trigger, schedule, retry, migration, new secret, or paid resource.

## Isolated tests

The PR adds synthetic tests for fractional and nested duration shapes, omission of values and identifiers, owner rejection, invalid/unimported IDs, a single detail-fetch callback, absence of write capabilities, current fractional-duration rejection, detail failure classification, the owner gate, and verify_jwt = true. These tests do not contact Garmin or Supabase production.

## Removal after diagnosis

After a separately approved diagnostic deployment and one approved manual diagnostic call, remove:

- the diagnose_duration action block from supabase/functions/garmin-personal/index.ts;
- supabase/functions/_shared/garminDurationDiagnostics.ts;
- tests/garminDurationDiagnostics.test.mjs;
- this temporary document.

Keep or replace the fractional-duration parser regression test with the confirmed normalization fix. Removing the action from source does not remove it from an already deployed function; a separately approved Edge Function deployment is required for cleanup.
