# MYLVL project status

Updated: 2026-11-30

## Production checkpoint
- PR #19 (Phase 6.10.3) was merged and deployed to production at commit `8318177178a2dd7cf53bd567bd5377411c22f823`.
- The production Supabase database was checked read-only for the calendar investigation. It still contains 1 account, 1 profile, 6 activities, 2,535 EXP, 1 PEKI plan, 0 PEKI activity links, and no active season. No production database records were modified.
- Authenticated device acceptance for the PEKI redesign remains pending.

## Phase 6.10.3.1 calendar compatibility hotfix
- Production issue reproduced: the saved plan uses legacy Sunday-to-Saturday buckets. Week 1 is stored as 2026-11-29 through 2026-12-05 and contains workouts on Nov 29, Nov 30, Dec 1, and Dec 3. The Monday-to-Sunday renderer anchored the grid at Monday Nov 23 but kept workouts scoped to the legacy bucket. Its heading showed Nov 29–Dec 5 while the displayed days showed Nov 23–29; workouts on Nov 30, Dec 1, and Dec 3 were consequently omitted from the selected calendar view.
- Root cause: the renderer treated the new Monday-start calendar as if every stored plan had already been generated with that week structure. UTC ISO-date handling was deterministic; the mismatch came from using legacy startsOn/endsOn buckets and workout.week to drive a calendar that needs to be grouped by actual workout date.
- Hotfix: normalize the stored plan only for presentation by grouping existing workouts by actual ISO date into Monday–Sunday weeks. The normalization preserves workout identity, dates, distances, status, feedback and activity links; plan records and history are not rewritten. Weekly totals and completion summaries use the dates shown in the calendar. Existing plans are not regenerated.
- Regression coverage: tests/pekiCalendarCompatibility.test.mjs covers the production dates, legacy weekday buckets, new plans, boundary-crossing workouts, exact-once visibility, summaries, navigation, year transitions, partial starts, midweek races, linked/completed workouts, and state/history immutability.
- PR #20 is open as a draft against main and remains unmerged. Tested implementation revision: 3c94a82227e5b340351a5dd480f8234e3616efe3.
- GitHub PEKI checks passed: 161 tests total (146 passed, 15 skipped, 0 failed); TypeScript and Vite production build passed; disposable PostgreSQL migration, RLS, function-security, privilege, and concurrency assertions passed.
- GitHub Phase 6 checks passed, including npm test/build, Deno/Edge Function checks, disposable Supabase/PostgreSQL integration, migration assertions, and concurrent reservation checks.
- Vercel Preview for the PR revision reported Ready: https://mylvl-git-codex-phase-6-10-273561-nikuristic1996-5844s-projects.vercel.app . The preview page loaded, but its separate host did not share the authenticated production browser session; authenticated plan rendering/navigation were not browser-verified.
- Read-only production count check after testing: 1 account, 1 profile, 6 activities, 6 EXP transactions totaling 2,535 EXP, 1 PEKI plan, 0 activity links, 0 seasons. No production rows or schema were changed.
- Mobile/authenticated device acceptance is still pending and must not be described as completed.
- No database migration, production database update, EXP change, season activation, or production deployment is part of this hotfix.

## PEKI coaching limitation
- Recent race-performance results are not yet converted into individualized pace prescriptions.
