# MYLVL project status

Updated: 2026-11-29

## Current release
- Phase 6.6 camera stability and Phase 6.7 exactly-once camera EXP handling are merged into main and deployed. See the latest verified Vercel status on main.
- Season 01 remains inactive. Existing accounts, activities, EXP and rewards are preserved.
- Real Android/iOS camera acceptance remains pending; see the manual checklist below.
- The owner explicitly authorized Phase 6.10 before camera acceptance. Phase 7 and avatar work remain out of scope.

## Phase 6.10 – PEKI evidence-based adaptive running coach
- Status: Phase 6.10.1 research/architecture draft PR #17; initial 6.10.2 plan-generation UI and engine are in progress on codex/phase-6-10-2-peki-plan.
- PEKI will be a deterministic, explainable coach in v1; no paid LLM or external fitness API.
- Research and architecture are documented before the initial plan-generation implementation.
- The additive migration is prepared on the feature branch only; production schema and data have not been changed. It requires disposable CI verification and explicit owner approval before apply.
- Existing activities and EXP must be reused and preserved. Completing a PEKI workout must not award a second EXP transaction.
- No Strava, Garmin/Apple/Health Connect integrations, season activation, avatar work, or Phase 7 work.

## Automated and manual verification
- Phase 6.6 GitHub Actions run 45288067416 passed.
- Phase 6.7 GitHub Actions run 45289252326 passed.
- These Phase 6 checks do not constitute PEKI tests.
- PEKI unit/build and disposable PostgreSQL RLS/integration checks are defined in .github/workflows/peki-checks.yml; report only after the run completes.
- Production migration apply and Vercel production release require owner approval at the deployment gate.
- Actual device acceptance is separate from automated checks.

## Phase 6 manual camera acceptance still required
1. Test camera preview start/stop on Android Chrome/PWA and, if available, iOS Safari/PWA.
2. Try push-ups and squats; verify counter/status and finish flow.
3. Try plank; verify only continuous valid hold time is counted.
4. Test Nose Counter and its 2-second WAIT state.
5. Do not save a production test set if you want to keep the current EXP balance unchanged.
