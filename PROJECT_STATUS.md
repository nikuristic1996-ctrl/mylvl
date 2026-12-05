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

## Phase 6.10.4.6 — Garmin activities and secure EXP (Draft PR)
- Variant B is prepared on a separate branch. PR #31 remains unchanged.
- In the currently active production Garmin Edge Function v11, Garmin sync remains history-only and awards 0 EXP; the PR #32 award handlers are not deployed. No production secret or flag was changed. The PR's manual-preview and automatic award paths remain off until separately approved and deployed.
- Award eligibility uses Garmin's actual `started_at` instant compared with the authenticated account's `auth.users.created_at`; equality is eligible. The owner's configured time zone determines activity-local dates and daily limits. Unknown/missing sport labels are retained as `other`; incomplete, unsupported, pre-registration, future-dated, implausible, or ambiguous duplicate data remain history/review-only.
- A private durable ledger keyed by owner/provider activity ID survives removal and re-import of Garmin summaries. Secure server RPCs reserve the activity and award attempt; the existing shared game engine calculates EXP and the existing finalization RPC performs the award transaction. No second EXP formula is introduced.
- Manual/screenshot and Garmin arrival paths share the existing owner/day/activity-type serialization guard and a narrow duplicate matcher. A linked import is represented once in the Activities timeline. Garmin history-only projections are excluded from permanent/seasonal progression, EXP, and ordinary activity counts. PEKI receives the combined timeline but excludes ambiguous duplicate candidates and cannot link a read-only projection as an activity record.
- Daily diminishing-return totals include pending/awarded attempts and transaction-backed legacy activity awards without an attempt row; attempt-backed rows are counted once.
- The additive schema migration from PR #32 was applied on 2026-12-05 and recorded by Supabase as version `20261205021012` (`garmin_activity_exp_awards`). Its SQL is unchanged; the Draft PR file and isolated workflow references are aligned to `20261205021012_garmin_activity_exp_awards.sql`. Post-migration read-only checks confirmed 13 imports/IDs, 3 links, 6 MYLVL activities, 6 EXP transactions/2,535 EXP, 1 PEKI plan, an empty award ledger, null activation boundary, and no active season or sync. The migration did not award EXP or alter existing rows.
- Proposed rollout: additive migration; merge/Vercel; Garmin Edge Function deploy; read-only status smoke; separately approved award preview/backfill action. No backfill is automatic.


### PR #32 follow-up — CI fixture, browser smoke, and automatic award mode (in progress)
- The owner-triggered isolated dispatcher run `47244457833` confirmed the PostgreSQL fixture error: `tests/fixtures/phase6-baseline.sql` modeled `auth.users` without the Supabase `created_at` column, while award eligibility correctly reads that field. The disposable fixture now includes `created_at timestamptz not null default now()`; no production schema was changed.
- The earlier Garmin browser smoke failed waiting for the rendered award preview summary. That run did not record the actual HTTP response, so the endpoint cause was not proven. The test now separately awaits and validates the preview response JSON and the rendered summary, with a safe status/code assertion when the endpoint fails. The exact preview smoke has not yet been rerun on the current PR head.
- The requested automatic Garmin-award mode is prepared behind a new dedicated server flag, `GARMIN_EXP_AUTO_AWARDS_ENABLED`, which is absent/false by default. A service-only SECURITY DEFINER RPC sets a nullable, immutable first-activation timestamp in `garmin_sync_state`; only activities from the exact current sync response at/after that boundary are candidates. The path releases its sync lease before using the existing reserve/prepare/finalize award pipeline, preserving the durable ledger, game engine, daily caps, duplicate matching, and registration checks.
- SQL tests cover the null-by-default boundary, server-only RPC privileges, and repeated activation preserving the timestamp. Unit tests cover disabled/invalid configuration, cutoff boundaries, current-sync ID scoping, incomplete-row revalidation, and prior-history exclusion.
- The automatic mode remains unactivated. The schema-only migration is the sole production change for this phase; no Garmin API call, sync, EXP award, secret/flag change, merge, Vercel production deploy, or Edge Function deployment occurred. Verify all CI and Preview results on the final PR head before any merge.