# MYLVL project status

Updated: 2026-12-03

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
- Draft PR [#23](https://github.com/nikuristic1996-ctrl/mylvl/pull/23) is open and unmerged. Use the PR's current head and check results as the authoritative revision. No production migration, Edge Function deployment, secret change, Garmin request, or live sync has occurred.
- Implementation is limited to the single owner configured server-side. The browser uses the authenticated session; Garmin key and short-lived access token are server-side only. The Personal API path uses the official Activity Search endpoint and remains manual, with automatic sync disabled.
- Imported summaries remain in private Garmin tables, do not create MYLVL activities, and award zero EXP. Confirmed duplicate linking points only to an existing same-owner activity and does not modify it or its EXP. PEKI has a read-only normalized history adapter; no external AI processing is enabled.
- Migration adds two Garmin-private tables and restricted server RPCs. It does not modify MYLVL activities, EXP, profiles, seasons, or PEKI state. Production was rechecked read-only after implementation: 1 account, 1 profile, 6 activities, 6 EXP transactions totaling 2,535 EXP, 1 PEKI state, 0 PEKI activity links, 0 seasons, and no Garmin tables/migration.
- GitHub Actions passed for the PR revision: Phase 6 checks (Node tests, TypeScript/build, Deno, PostgreSQL 17 migration/RLS/effective privilege allowlists, transaction/link/cleanup preservation, and concurrent sync lock), PEKI checks, and the disposable Supabase integration job. The PR's current status checks are authoritative for later documentation-only commits.
- Vercel Preview is generated for the PR; its current commit deployment status is available in the PR checks. No production deploy occurred.
- Initial CI exposed incorrect SQL dollar quoting and then an incomplete disposable service-role fixture; both were corrected and the final checks passed. No corresponding production change was needed.
- Not verified: a real Garmin Personal API key/token exchange, exact Forerunner 165 response fields/units, real account sync, Garmin request limits/pricing, retention/AI-processing terms, or physical-device UX. Public request quota and price remain undocumented in the sources reviewed.
- Owner action is required only after review/approval: create a Garmin Personal API key and add it to Supabase Edge Function secrets with the owner UUID. Never provide the key in chat, GitHub, Vercel variables, or browser code.
- Automatic EXP, scheduled sync, external AI, Garmin Business OAuth, and Phase 6.10.5+ remain disabled/out of scope.


## Phase 6.10.4 final review — in progress
- PR #23 remains open, draft, and unmerged. Production has not been changed: no migration, Edge Function deployment, secret update, Garmin request, data import, or EXP change.
- Final review found a stale-sync race: a boolean lease allowed a late worker to finalize a newer run. The prepared PR correction uses a unique lease-generation UUID for claim, import writes, and finish/release. PostgreSQL 17 fixtures now cover parallel claim, expiration/token rotation, stale write rejection, late finish rejection, and current success/error completion.
- Cross-source matching previously compared only UTC date strings. The prepared correction widens the owner-scoped activity query by one UTC day on each side and matches same type/distance with either a 15-minute timestamp window or the same configured owner-local date when the existing MYLVL row is a date-only midnight. Suggestions still require manual confirmation and never update the existing activity.
- The API route and query parameters are corroborated from Garmin's current Personal API material and Garmin-maintained client. No live Personal API key or Forerunner 165 payload is available; those remain explicitly unverified. A new isolated CI workflow is prepared for real local Deno-handler execution, authenticated temporary Supabase users, cross-user denial, CORS preflight, and desktop/mobile Settings rendering without a Garmin key.
- The full final CI/Vercel Preview results are pending for the new PR head. Do not treat the previous head's green checks as verification of these changes.
- Garmin imports still create no MYLVL activities and award zero EXP. Future Garmin EXP must use a durable idempotency key that survives deletion of private imported summaries; that future policy is documented but is not implemented in this PR.


## Phase 6.10.4.5 — Garmin duration parser fix (draft)
- Root cause confirmed from the owner-provided sanitized diagnostic: Activity Search returned root `duration`, `elapsedDuration`, and `movingDuration` as positive fractional numbers. The former whole-number-only parser rejected them.
- The draft normalizes each root field independently to positive integer seconds using nearest-second rounding; unverified nested duration lookalikes are ignored. The additive migration adds a nullable elapsed-duration column and updates the existing idempotent upsert without changing confirmed activity links. The repository migration filename is aligned in this PR to the already-applied production version, `20261203220429_garmin_duration_fields.sql` (ledger version `20261203220429`). No SQL body or production history is changed; do not replay this migration.
- Repeated imports continue to upsert by (user_id, provider_activity_id); the upsert does not write `linked_activity_id`. Disposable PostgreSQL assertions check one resulting summary, updated duration metrics, and retained link.
- The temporary duration diagnostic route, status capability fields, UI, feature-flag reference, tests, and documentation are removed. Normal manual sync remains unchanged, creates no MYLVL activities, and awards 0 EXP.
- No production Garmin request, sync, migration, deployment, secret change, merge, or existing-data change is part of this work. Draft PR/CI results are pending.
- Average pace can be derived as rounded timer-duration seconds divided by distance in kilometres, when both are present and valid. That gives an internally consistent timer-based pace; it does not assert equivalence to Garmin's distinct moving/elapsed pace display.
