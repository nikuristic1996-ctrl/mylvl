# Garmin Connect integration — Phase 6.10.4

Status: proposed implementation on an unmerged cloud-only pull request; no production deployment is authorized. No production database, Edge Function, secret, activity, EXP, or PEKI state has been changed.

## Decision and provider boundary

MYLVL currently uses Garmin Connect Personal API only for the owner account configured by the server. Garmin's Personal API is intended to access one individual's own data and is pull-only. It is not a multi-user credential or a substitute for Garmin Business OAuth. A future Business provider must use per-user OAuth consent and the same provider-neutral normalized records, import idempotency and EXP award service.

Garmin-specific code is kept behind a provider boundary. Current capabilities are explicitly limited to activity summary retrieval and owner-only pull. Health datasets, push delivery, Garmin Business OAuth, automatic scheduling, and Garmin-triggered EXP awards are not active in this phase.

## Official Personal API facts checked 2026-11-30

- Garmin says Personal API keys are created while signed in to Garmin Connect Web and shown only once. The documented expiration choices are 30, 90, 180 days, or one year. Garmin permits deletion from Garmin Connect Web.
- The documented token exchange is a POST to the Personal API token endpoint with `Authorization: ApiKey`. Garmin's own client reads the response as a plain-text bearer JWT (`Accept: */*`). The token lasts up to 24 hours or until the key expires; there are no refresh tokens, so this implementation requests a new token for each manual sync.
- The Personal API is pull-only. The official Swagger index lists activity details, paginated activity search, activity-file download, wellness activity summaries by date range, and selected health endpoints. Garmin's own maintained Python client confirms that training activities use `GET /activitylist-service/activities/search/activities` with `start`, `limit`, `startDate`, and `endDate`; MYLVL uses that search route, not the wellness-summary route, for workout imports.
- Garmin's public Swagger renderer lists `ActivitySummaryDTO` but did not expose every response field in the view available to this review. The parser uses a narrow allowlist of known activity-summary aliases, validates timestamps and metric ranges, preserves missing values as `null`, and skips unknown activity types/shapes. The exact Forerunner 165 payload and field-unit coverage still require a real authorized account test.
- The official public materials reviewed do not publish a Personal API request quota/rate limit or a price. They also do not settle MYLVL-specific retention or later AI-processing permissions. No automatic schedule or third-party AI processing is enabled pending authoritative clarification and review.
- A Garmin key and token were not supplied, and no live Garmin request was made. Forerunner 165 field availability cannot yet be asserted for this account.

Sources:
- Garmin Personal API FAQ: https://developer.garmin.com/gc-developer-program/personal/personal-faq/
- Garmin Personal API overview and token instructions: https://developer.garmin.com/gc-developer-program/personal/personal-api/
- Garmin Personal Swagger index: https://developer.garmin.com/gc-developer-program/personal/swagger-docs/
- Garmin-maintained Personal API client (request paths, query parameters, and token text handling): https://github.com/garmin/connect-personal-api-python
- Garmin Developer Program overview: https://developer.garmin.com/gc-developer-program/overview/

## Forerunner 165 data availability

| Category | What the official Personal API catalogue supports | What MYLVL can currently claim |
| --- | --- | --- |
| Activity summaries | Activity JSON and FIT are listed generally; the Swagger index includes activity summary/detail/search and FIT download routes | Summary fields are imported only when actually present in the response; account/device-specific fields remain unverified |
| Heart rate, distance, duration, calories, elevation, cadence | Plausible activity summary fields, but the public page available to this review does not expose a complete schema | Optional values; missing stays null; live Forerunner 165 payload not verified |
| Splits, heart-rate traces, power, training effect/load, recovery | Some may be exposed in details or FIT, but the personal Swagger index does not confirm field coverage for this device | Not imported by this summary-only implementation |
| Steps, HRV, sleep, body battery, stress | The Swagger index lists related health endpoints | Not imported in this phase; availability and completeness for this watch/account are unverified |
| VO2max, lactate threshold, race predictions, training readiness | No reliable Forerunner 165 Personal API field availability was verified from the public schema | Not available to PEKI through this implementation; do not infer them |
| Missing measurements | Garmin data may be absent for a particular activity/day | Stored as null, never zero or a fabricated estimate |

The watch's screen features are not evidence that the Personal API exposes those fields to MYLVL.

## Storage and privacy

The additive migration introduces private Garmin summary and sync-state tables. It does not alter the existing activities, experience transactions, profiles, seasons, or PEKI plan tables. Imported provider IDs are unique per owner; repeated syncs update the same provider row. Imported records are not raw Garmin payloads and store only the summary fields currently used by MYLVL.

Only the configured owner may call the Edge Function. The personal key and generated bearer token remain server-side secrets and are never returned to the UI, written to the database, or logged. Authenticated users receive SELECT-only access to their own Garmin rows under RLS; anon and PUBLIC have no table or RPC access. The service-role RPCs implement a short sync lease to serialize simultaneous requests.

A user-initiated link can associate a unique or explicitly selected possible match with an already-existing MYLVL activity without changing that activity or awarding EXP. The original EXP transaction and activity remain canonical. Disconnect requires revoking the Personal API key in Garmin Connect Web and removing the Edge Function secret in Supabase. After both steps, the owner can request deletion of the imported private summaries; a restricted service-only `clear_garmin_data` RPC deletes the import and sync-state rows in one transaction. It cannot delete MYLVL activities or EXP. Garmin Personal API data has not awarded EXP in this phase; before any future Garmin EXP is enabled, replay protection/tombstone retention after data deletion requires a separately reviewed policy.

No Garmin summary is sent to an external AI service. The read-only adapter in src/garminPekiData.ts exposes normalized private history for a later PEKI caller. The current PEKI engine does not consume these rows yet.

## Import, duplicates, and EXP

- Sync is manual and owner-authenticated. The requested range is limited to 365 days by MYLVL; this is an application safety bound, not a claim about Garmin's historical retention.
- A unique (user_id, provider_activity_id) key makes repeated imports idempotent.
- A possible screenshot/manual duplicate can be presented for owner confirmation and linked to the existing activity. The import never overwrites that activity.
- This build keeps imported summaries out of public MYLVL activity history and awards zero EXP. Production EXP awarding is intentionally disabled pending explicit owner approval of the cutoff, linking behavior, and award activation.
- When approved later, eligible new activities must pass the existing authenticated server award path, using the original game engine and daily caps. Historical imports remain ineligible. No second EXP calculator is permitted.
- Automatic 30–60 minute scheduling is not enabled. Garmin's public Personal API rate limit was not published in reviewed materials, and no free recurring schedule quota was verified for the existing project. Manual sync is the safe fallback until both are confirmed.
- Retry is user-driven; HTTP 429 is returned as a safe rate-limited error and no automatic retry loop is used.

## Key setup (after PR review and production deployment approval)

Do not send the key in ChatGPT or GitHub. In Garmin Connect Web, open the Personal API Key page, create a key, and select its expiration. Garmin displays the value once. Store it only in Supabase Dashboard → Edge Functions → Secrets as GARMIN_PERSONAL_API_KEY. Add GARMIN_OWNER_USER_ID with the MYLVL account UUID and optionally GARMIN_PERSONAL_KEY_EXPIRES_AT in ISO date format. Do not put these values in Vercel or browser environment variables.

After adding secrets, the owner may invoke a manual sync from Settings. If the personal key expires or is deleted, replace it in Supabase secrets; the function requests a fresh short-lived access token for each sync.

## Migration to Garmin Business OAuth

When MYLVL becomes multi-user:
1. Obtain Garmin Business program approval and review the actual price/terms before accepting.
2. Add a separate Garmin Business OAuth provider with per-user consent and encrypted per-user token storage.
3. Keep provider identifiers namespaced. Garmin has not publicly confirmed that Personal and Business APIs share stable IDs, so a future migration must compare confirmed IDs or require explicit user linking; never assume ID continuity.
4. Preserve imported summaries and activity links. New provider events must pass the same duplicate guard and existing award function; historical records must not retroactively award EXP.
5. Retire the single-owner Personal API after users migrate, in accordance with Garmin terms and retention requirements.

## Tests and limitations

Automated unit tests cover the Activity Search request URL, plain-text token handling, normalization, missing/out-of-range measurements, unknown activity rejection, and response-shape rejection. Disposable CI PostgreSQL tests verify the additive migration, full effective table privilege allowlists (including service_role and PostgreSQL 17 MAINTAIN), owner-only RLS, service-only RPC execution, pinned SECURITY DEFINER functions, sync-lock exclusivity, and transactional cleanup RPC permissions. CI does not connect to Garmin.

No live Garmin key, Forerunner 165 payload, mobile-device sync, exact Personal API quota/price, automatic schedule, external AI processing, or Business OAuth has been tested or enabled.
