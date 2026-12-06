# MYLVL project status

Updated: 2026-12-05

## Production checkpoint
- PR #19 (Phase 6.10.3) was merged and deployed to production at commit `8318177178a2dd7cf53bd567bd5377411c22f823`.
- PR #20 (Phase 6.10.3.1 calendar compatibility hotfix) was merged as `8a547cef53ac543c6e572443f86628b535c8b615`. The Vercel production status for this exact commit is **success**.
- The hotfix was verified in the authenticated production browser after using the PWA update prompt. The first view had stale cached app code; refreshing to the offered version showed the corrected calendar.
- Production calendar verification: week **23–29 Nov 2026** displays the 6 km Sunday workout dated Nov 29 and totals **6 km**. Week **30 Nov–6 Dec 2026** displays workouts on Nov 30 (6 km), Dec 1 (6 km), Dec 3 (12 km), and Dec 6 (6 km), and totals **30 km**. Dates remain attached to their original workouts; no duplicate or missing workout appeared in these two weeks.
- Read-only production data counts before and after deployment match: 1 account, 1 profile, 6 activities, 6 EXP transactions totaling 2,535 EXP, lifetime EXP 2,535, 1 PEKI plan, 0 PEKI activity links, 0 seasons, and 0 active seasons. The PEKI state checksum was `adcfe1d3f4afcc7d3df87ac4d69642fb` at both checks. No production database rows or schema were changed by the deployment or verification.
- The production deployment had no database migration or other database action.
- CI on the approved PR head passed before merge: PEKI checks reported 161 tests (146 passed, 15 skipped, 0 failed), TypeScript/Vite production build passed, and disposable PostgreSQL migration/RLS/function/privilege/concurrency assertions passed. Phase 6 camera checks also passed, including the existing npm, Deno, disposable database, and concurrency checks.
- Remaining manual acceptance: the owner still needs to perform authenticated device testing of PEKI on their phone. No phone/device acceptance is claimed here.
- No active season is configured.

## Phase 6.10.3.1 calendar compatibility hotfix
- Root cause: the stored plan uses legacy Sunday-to-Saturday week buckets. The prior renderer anchored a Monday-to-Sunday display grid but scoped workouts using the legacy week bucket, so workouts dated Nov 30, Dec 1, and Dec 3, 2026 were omitted from the visible week.
- Fix: presentation-only normalization groups saved workouts by their actual ISO date into Monday-to-Sunday calendar weeks. Existing plan data and history are not rewritten or regenerated. Workout IDs, dates, distances, statuses, feedback, and activity links are preserved.
- Regression coverage is in `tests/pekiCalendarCompatibility.test.mjs`, including the production dates, legacy and new plan formats, exact-once visibility, weekly totals, navigation, boundary and year transitions, partial starts, race weeks, completed/linked workouts, and plan/history immutability.
- The separate authenticated browser UI smoke-test harness is proposed in draft PR [#21](https://github.com/nikuristic1996-ctrl/mylvl/pull/21), based on head `ab9dee8990ef15a0f849d7b437383f9ca3c938d3`. The latest reported Actions runs on that head passed: PEKI checks, Phase 6 camera checks, and Authenticated browser UI checks. The browser harness uses disposable local Supabase/Auth data and exercises sign-in, dashboard/progression/import entry, PEKI plan creation, navigation, detail, replacement, history, reload persistence, and mobile viewport overflow. It does not create activities or EXP. PR #21 remains draft, open, and unmerged. Camera/OCR hardware, OAuth providers, production account state, and physical-device PWA acceptance remain unverified.

## PEKI coaching limitation
- Recent race-performance results are not yet converted into individualized pace prescriptions.


## Phase 6.10.4 — Garmin Connect Personal API
- Garmin Personal API is deployed to the existing production project. The owner-reported successful Edge Function deployment is version 11 from main commit `1ec5b89f7052a7f2e0b7ed210e2cbced577866cf`, with `verify_jwt=true`.
- The owner performed a manual 30-day sync after the Duration Parser rollout. The UI reported 12 processed summaries and 0 EXP awarded. No scheduled/automatic sync or Garmin-based EXP is enabled by sync.
- Garmin credentials remain server-side in Supabase. MYLVL still requires manual synchronization; no external AI processing is enabled.
- A read-only reconciliation of import counts and existing application data after that sync was requested but not completed in the current verified record. Do not infer current production counts from earlier baselines.
- No production secret values are recorded in project documentation.

## Phase 6.10.4.5 — Garmin duration parser fix (production)
- The additive migration `20261203220429_garmin_duration_fields` was applied and PR #30 was merged. The Vercel production frontend and Garmin Edge Function version 11 were reported deployed.
- The owner subsequently performed one manual sync. MYLVL reported 12 summaries processed, zero EXP awarded, and displayed separate timer, elapsed, and moving durations. The owner compared the 12.01 km reference run with Garmin Connect: 4,872-second timer duration and 6:46/km timer-derived pace matched.
- The temporary duration diagnostics were removed. No automatic sync, Garmin EXP, or production API calls were performed as part of this implementation task.
- A later read-only production data reconciliation was requested but is not claimed as completed here.

## Phase 6.10.4.6 — Garmin activities and secure EXP (merged; operational acceptance pending)
- PR #36 was merged as `f59d5869825bf4d51b058d191f4cf741f4709d8d`; GitHub reports the Vercel status for that commit as successful.
- The additive award schema is recorded in production as migration `20261205021012_garmin_activity_exp_awards`. Read-only production inspection confirms 13 Garmin import rows, 3 links, 6 MYLVL activities, 6 EXP transactions totaling 2,535 lifetime EXP, an empty durable award ledger, one PEKI plan, and no active sync lease at inspection.
- The merged implementation contains the durable/idempotent award path, registration-time eligibility boundary, shared-engine EXP calculation, duplicate handling, daily caps, history-only behavior, and the separate automatic-award activation boundary.
- Code/schema delivery is complete. Production activation of either award mode, historical awards, and live Garmin validation are separate operations and are not claimed complete. Garmin live acceptance remains blocked by the external token endpoint failure tracked under Phase 6.10.4.7. The verified production state did not include any new Garmin awards.
- No background sync was introduced. The exact current secret-flag values are not asserted here; verify the authenticated server status and controlled flags before any later production sync or award operation.

## Phase 6.10.4.7 — Garmin Personal API token recovery (BLOCKED)

**Status as of 2026-12-06 UTC:** production Garmin sync remains blocked at token issuance. No code fix, production request, retry, key rotation, secret change, migration, merge, or deployment was performed for this investigation. EXP modes are reported disabled; the owner must continue to verify them in the production Garmin safety status before any later sync.

### Evidence and uncertainty
- Production database state: last successful sync `2026-12-03 22:39:16.456319+00`; last error `garmin_token_unavailable`; `sync_lock_until` is null and no lease is active. The latest state update is `2026-12-06 01:40:58.595326+00`.
- Active production function: `garmin-personal` v12, ACTIVE, `verify_jwt=true`. Read-only function logs show one outer HTTP 502 response under v11 in the 2026-12-05 01:00 UTC hour and two under v12 in the 2026-12-06 01:00 UTC hour. Other v12 200/204 calls in the same window are not evidence of successful Garmin syncs. No matching log events were retained in the queried 2026-12-03 22:30–2026-12-04 22:30 UTC interval, so the first failed attempt is not established from logs.
- The owner reports two runs present in Garmin Connect but not yet imported after the last successful sync. Their exact Garmin values have not been read or independently checked by MYLVL in this investigation.
- The app reported upstream `HTTP 500` at `token_request`. Safe production logs do not retain the upstream response body or Garmin/Cloudflare request ID; the exact earliest failure and Garmin-side cause remain unverified.
- v11 and v12 use the same documented POST URL, `Authorization: ApiKey …`, `Accept: */*`, empty body, 20-second timeout, and plain-text JWT response handling. This matches Garmin's vendor-maintained Python client's token request. v12 adds a pre-token award-boundary call only when its separate auto-award flag is true; that does not explain an error classified at `token_request`. No request-code regression was found.
- The reported key expiry shown earlier in MYLVL was 2027-12-01, after the outage began. This is not a fresh check that the key is still active or unrevoked. Never store the key or token in this document.
- A Garmin Developer Forum report posted for the same date describes HTTP 500 for valid Personal API keys from AWS eu-west-1 and other hosting networks, with the same endpoint and headers; it reports 200 from residential access and a 401 control for an invalid key. The forum item is marked “Acknowledged,” but no Garmin technical explanation or confirmed resolution was found. This is strong matching community evidence, not proof of a Garmin restriction or confirmed incident. See [Garmin Developer Forum report](https://forums.garmin.com/developer/connect-iq/i/bug-reports/personal-api-token-endpoint-returns-500-for-valid-keys-from-aws-eu-west-1-since-2026-12-04) and [corroborating Connect forum report](https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-web/449440/personal-api-token-endpoint-returns-http-500-empty-body-for-my-account-since-dec-4-00-55-utc-1).
- Garmin's [Personal API FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) documents the key-authenticated token exchange and states that bearer tokens are valid for 24 hours or until key expiry, whichever is earlier. The [official Python client](https://github.com/garmin/connect-personal-api-python/blob/main/src/garmin_personal_api/auth.py) caches bearer tokens locally; MYLVL currently requests a new token on each sync invocation.

### Import integrity and token-cache assessment
- Production `garmin_activity_imports` has primary key `(user_id, provider_activity_id)`. Its import RPC requires the current unexpired sync lease and uses `ON CONFLICT` on that key. Existing activity links are not part of the conflict update; the durable award ledger restore trigger restores eligible prior award/link state on reinsert. Therefore a catch-up response containing multiple newly recorded provider IDs can be ingested without duplicate provider rows, and existing imports are updated by provider ID. This schema review did not execute an import or alter data.
- Secure server-side caching of a successful bearer token could reduce repeated token-endpoint requests and could bridge an outage only while the cached token remains valid (at most 24 hours, and potentially less if the key expires). It would not fix a persistent token-issuance outage after the cache expires. A process-memory cache is not reliable across serverless isolates; durable caching would store a sensitive bearer token and needs a separately reviewed encrypted store, strict service-only access, expiry/key binding, concurrency handling, and explicit approval. No caching change is implemented or approved.

### Support case and information to request
- Support ticket is **prepared but not submitted**. Ask Garmin to confirm whether the Personal API token endpoint has a current incident or an intended hosting/datacenter-egress restriction, whether Supabase/AWS eu-west-1 is a supported source, and what request correlation data is needed to investigate valid-key HTTP 500 responses.
- Include only the endpoint path, method, redacted header shape, no-body detail, UTC last-success time, outage window (first failure unknown), MYLVL function versions 11/12, Supabase project region, sanitized upstream status, and the fact that the same implementation was used before/after. Ask the owner to verify key active/expiry in Garmin Connect Web. Never send the API key, bearer token, raw response, personal activity data, or another forum poster's IP/request IDs. MYLVL's logs currently do not retain our own Garmin correlation ID.
- Do not send repeated tests, rotate the key, use unofficial endpoints, or route through a proxy to evade a possible access restriction. Wait for Garmin's written response or official resolution before requesting a narrowly scoped diagnostic attempt.
- On reply, capture only: Garmin's incident/reference and affected time window; whether a service regression or source-network restriction is confirmed; whether Supabase/AWS eu-west-1 is supported; the server-side reason/correlation for the observed 500s and any safely shareable request ID Garmin can locate from UTC times; official retry/rate-limit guidance; and the exact condition Garmin considers the key active. Do not provide the key itself.

### Controlled recovery sequence
1. Confirm Garmin's response/resolution and have the owner read-only confirm the existing key is active and unexpired in Garmin Connect Web. Separately confirm both EXP modes remain disabled and no sync lease is active.
2. Obtain separate owner approval for one manual catch-up sync. Use an inclusive date window beginning **2026-12-03** (overlap the last successful date to avoid a same-day gap) through the current recovery date, bounded to the API's allowed range. Do not run a second attempt automatically.
3. Validate the result before any EXP action: successful token request and Activity Search; both missing runs present; distances, start times, durations, and derived pace match Garmin Connect; no duplicate provider IDs; prior imports and three existing links remain intact; sync status succeeds and lease is released; zero EXP awarded and both EXP modes remain disabled.
4. Only after the owner reviews that validation may any separate, explicitly approved EXP preview/award process be considered. Do not activate either EXP mode or retroactively award EXP as part of sync recovery.

### Phase completion criteria
Phase 6.10.4.7 remains **BLOCKED** until all are true: (a) Garmin confirms resolution or supplies a supported remedy; (b) one separately approved, end-to-end manual catch-up sync succeeds from the production function; (c) both missing runs are imported and validated against Garmin Connect; (d) provider-ID idempotency, pre-existing imports and links are preserved; (e) sync state records success and releases its lease; (f) the recovery sync awards zero EXP and both EXP modes remain disabled. Report any later repeat-sync/idempotency check separately; do not claim it ran unless authorized and executed.

## Phase 6.10.5 — Scientific PEKI knowledge base (Draft PR #37)
- Draft PR #37 adds a typed, versioned, source-linked claim registry, evidence grades/boundaries, deterministic bounded retrieval, a measured/estimated/missing data-quality contract, and a read-only PEKI evidence panel.
- The existing deterministic training-plan engine and saved PEKI state are unchanged. No migration, external AI, RAG service, production data write, Garmin request, or EXP award is included.
- Individualized training-pace prescriptions from recent race results remain unimplemented. Authenticated device acceptance is still pending.
