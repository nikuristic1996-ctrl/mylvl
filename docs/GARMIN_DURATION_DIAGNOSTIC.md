# Garmin Activity Search duration diagnostic (temporary draft)

This Draft PR prepares a server-side diagnostic that remains disabled unless GARMIN_DURATION_DIAGNOSTICS_ENABLED is exactly true. No Garmin request, migration, or production deployment has occurred.

## Purpose and evidence

The importer currently reads selected duration fields only at the top level and accepts whole-number seconds. It does not inspect nested summary objects, and decimal seconds fail its integer validator. The Activity Search payload used during the earlier 13 imports was not retained, so the original response cannot be reconstructed from stored rows.

## Diagnostic request

After a later separate approval and a deliberate owner action, the diagnostic:

1. Requires the existing Supabase JWT and configured owner match; the function config continues to require verify_jwt=true.
2. Reads the owner’s already-imported provider_activity_id and started_at only.
3. Derives a three-calendar-day inclusive search window from that server-side timestamp (UTC date minus one day through plus one day), to cover Garmin/user timezone boundaries.
4. Requests one page from the same official Activity Search builder used by normal sync (start=0, limit=100, startDate, endDate). It does not call Activity Details, paginate, or retry.
5. Finds the exact imported Garmin ID server-side by passing search entries through the existing normalizer. It returns duration field names, coarse type/number shape, structural depth, and unit not inferred for only that entry.

Each accepted invocation makes exactly two outbound HTTP requests: one Garmin API-key-to-bearer token exchange (POST) and one Activity Search (GET). Invalid, unimported, disabled, or non-owner calls make zero Garmin HTTP requests. A search miss or duplicate match fails closed and returns no field summary. If the activity is not in the first 100 results, the diagnostic does not paginate or retry.

No activity ID, raw response, duration value, activity time, activity name, unrelated measurement, token, or secret is returned or logged. The database path is a single read-only lookup; no imports, links, activities, EXP, or PEKI records change. The regular Garmin sync path is not modified.

## Once-only limitation and manual safeguard

The enabled endpoint is intentionally repeatable. A server-side feature flag is not a global once-only lock; repeated or concurrent owner requests can each make the two HTTP requests. The diagnostic does not promise exactly-once behavior. No migration is included because the owner accepts a deliberately commissioned, technically repeatable request.

For any later approved run: deploy only after explicit approval; leave the flag unset until ready; have the authenticated owner initiate exactly one request for one imported ID; do not refresh or retry after submitting; immediately disable the flag after the response; then remove the route and redeploy after separate approval. Disabling the flag cannot cancel requests already in flight.

## Tests

Synthetic tests cover top-level/nested structures, integer/fraction values, missing fields, filtering one target from several same-window activities, missing/ambiguous matches, owner and imported-ID checks, disabled mode, confidentiality, read-only behavior, and preservation of the sync path. CI does not contact Garmin production.

## Removal

Remove the diagnose_duration branch, its helper import/file, temporary tests, and this document after diagnosis; retain the parser regression tests needed for the eventual fix. A separate approved Edge Function deployment is required to remove already deployed code.
