# MYLVL project status

Updated: 2026-11-29

## Current release
- Phase 6.6 camera stability and Phase 6.7 exactly-once camera EXP handling are merged into `main`.
- Phase 6.6 PR #15 merged at `2d1648a2c4b62147179db77a5eb778949a22c2fe`.
- Phase 6.7 PR #16 merged at `150ea3200c52cfa1b1ee33a463ded08ce9cd2214`.
- A follow-up documentation commit adds this status and root contributor instructions; its production deployment must be checked after the commit.
- No production Supabase migration or Edge Function deployment was needed for these PRs. The existing database schema supports the changes; `award-activity` remains ACTIVE with JWT verification enabled.
- Season 01 remains inactive. Existing accounts, activities, EXP and rewards were not altered.

## Included behavior
- Camera workout recognition supports push-ups, squats, sit-ups, and plank. Pull-ups remain regular activity entries.
- Plank time is credited only across fresh, reliable, near-horizontal pose samples; missing or stalled frames break continuity.
- Camera startup is serialized and late camera/model resources are disposed after cancellation.
- Camera award retries reuse the session/request ID; a new recording gets a new ID.
- A replay of an already-awarded camera session returns the original award and refreshes displayed cloud progression without awarding EXP again.
- Camera HTTP-to-Postgres tests cover parallel duplicate requests, a dropped response followed by replay, independent session IDs, mismatched IDs, transaction linkage, and permanent/seasonal progression.
- Nose Counter remains a separate self-reported push-up option.

## Automated checks
- PR #15 GitHub Actions run 45288067416: passed. The run included the normal suite, build, Deno checks, disposable Supabase integration, and duplicate reservation checks.
- PR #16 GitHub Actions run 45289252326: passed. It included the expanded camera HTTP/database integration suite, build, Deno checks, and disposable Supabase integration.
- The PR #16 Vercel preview build was intentionally disabled for its feature branch; the `vercel.json` setting targets only `codex/phase-6-7-camera-idempotency`. Production deployment continues to be controlled by `main`.
- Production Vercel status for code commit `8076bff06d67e2c2591e676bae759b95f79a952f`: passed (deployment `2goLBRLynF7aH8YL7zmdEWwTX9j8`). This project-status edit triggers the normal production build; verify its new commit status before release reporting.

## Manual device acceptance still required
Automated CI does not replace real phone testing. Test the production app on Android Chrome/PWA and, if available, iOS Safari/PWA:

1. Open the installed app and verify that the camera preview starts and can be stopped.
2. Try push-ups and squats with the full body visible; confirm the live counter/status reacts and the finish button ends the set.
3. Try plank and confirm only continuous, valid hold time is counted.
4. Confirm and save one accepted workout, then reload/retry the same request if possible; it must not award EXP twice.
5. Start a new recording and verify it is treated as a distinct session.
6. Try Nose Counter separately; ensure its 2-second WAIT state prevents rapid repeated taps.
7. Confirm ordinary activities and the progress display still load.

Until those real-device checks are completed, Phase 6 is deployed/automated-verified but not fully acceptance-verified. Do not start Phase 7 yet.

## Out of scope / not activated
- No season is active.
- Strava integration remains a later TODO pending the required membership/API access.
- No new external fitness integrations, camera uploads, or avatar work are included in this phase.
