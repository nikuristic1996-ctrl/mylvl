# Garmin duration diagnostic (temporary draft)

This Draft PR prepares a diagnostic that is disabled by default. It has not been deployed and no Garmin request has been made.

## What code review established

The importer parses selected top-level duration fields and accepts whole-number seconds only. It does not inspect nested summaryDTO duration fields. This proves a parser limitation, but not which shape Garmin returned in the original Activity Search payload; that payload was not retained.

Garmin public Personal API Swagger and the official Python client document Activity Search and the separate Activity Details GET endpoint. They do not guarantee that both responses contain identical fields or JSON structure. The details response can establish its own structure only. It cannot prove what the earlier Activity Search response contained.

## Disabled-by-default access

The route requires all existing protections: a valid Supabase JWT, exact match to the configured MYLVL owner, and an ID already present in that owner’s imported Garmin summaries. Additionally, the server-side environment variable GARMIN_DURATION_DIAGNOSTICS_ENABLED must be exactly true; absent or any other value fails closed before reading the Garmin key or contacting Garmin. No UI, schedule, or automatic invocation is added.

If later separately approved and enabled, the request performs a read-only imported-ID check, one Garmin token exchange, and one Activity Details GET with no retry. The response contains only allowlisted duration-field paths, presence, JSON type, coarse integer/fraction/negative/zero shape, and unit marked not_inferred. It omits values, IDs, raw response, unrelated metrics, tokens, and activity names. No database writes, imports, links, activities, EXP, or PEKI state are changed.

## Important one-time limitation

A server-side feature flag is not a one-time lock. Multiple invocations—including concurrent invocations reaching separate Edge Function instances—can all pass the flag and each make the detail request. This PR does not claim exactly-once execution.

A reliable once-only guarantee requires durable atomic state, such as a narrowly scoped diagnostic-claim record with a unique key and an atomic claim operation; it would require an additional database change and explicit approval. Without that, the safe operational alternative is to keep the flag off. Manually turning the flag off after a request reduces exposure but cannot prevent requests already in flight.

## Tests

Synthetic tests cover field redaction, owner and imported-ID checks, disabled-by-default gating, repeated and parallel execution limits, existing JWT verification, read-only contract, nested/fractional shapes, and parser behavior. Tests make no Garmin call.

## Removal

After any later approved diagnostic and deployment, remove the route, temporary helper, tests, and this document, then separately approve/deploy the Edge Function cleanup. Keep or replace the parser regression coverage with the confirmed fix. Source removal alone does not remove an already deployed route.
