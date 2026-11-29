# MYLVL project status

Updated: 2026-11-29

## PEKI production checkpoint
- The owner approved and the additive migration 20261129120000_peki_coach_state.sql was applied to the existing Supabase Free production project.
- The separate additive correction migration 20261129194000_peki_restrict_coach_state_grants.sql was applied. The effective table-privilege allowlist is enforced for authenticated; anon and PUBLIC have no effective table privileges.
- Production verification after correction: 1 account, 1 profile, 6 activities, 1 progression row, 6 EXP transactions, and 2,535 EXP in both progression and transaction totals. PEKI tables contained 0 rows at verification time.
- No accounts, profiles, activities, EXP, rewards, or seasons were changed by the PEKI migrations. No season is active.
- Disposable PostgreSQL 17 CI passed the full table-privilege allowlist (including inherited MAINTAIN regression), RPC EXECUTE allowlist, RLS/cross-user, payload, migration, concurrency, app tests, TypeScript and production build. GitHub Actions run 17 succeeded.
- PR #17 merged at 4d68056ce4027db4c17c4286ae6de0ea104a4800; PR #18 merged at 197dc158098c7299262727e4f0dd3a5b2ec627a1. Vercel production deployment for the PR #18 merge commit reported Ready.
- Latest project status documentation commit: 36403c7ccc9a69311a3ce2d186d10cb71441c03a.

## Phase 6.10.3 proposal
- Scope: premium/mobile-first PEKI redesign, step-based onboarding, individualized and explainable load progression, event-specific periodization, one-week-at-a-time calendar, explicit replacement-plan confirmation, German/English copy, and architecture documentation for future official Garmin access.
- Branch: codex/phase-6-10-3-peki-redesign. This proposal contains no SQL migration, Supabase data change, EXP modification, season activation, merge, or production deployment.
- Automated tests and Vercel Preview checks: pending the focused pull request. Results must be updated here only after the exact PR commit's checks complete.
- Manual responsive preview acceptance and coach review: pending.
- Garmin integration: not implemented; official API access and any required agreement remain prerequisites. Phase 7 has not started.


### PEKI pace prescription status

Recent race/test performance data is captured for context but is not converted into individualized workout pace prescriptions yet. Do not describe this as implemented.
