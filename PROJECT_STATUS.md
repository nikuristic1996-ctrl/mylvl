# MYLVL project status

Updated: 2026-11-30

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
