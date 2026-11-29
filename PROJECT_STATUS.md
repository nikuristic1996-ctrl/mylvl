# MYLVL project status

Updated: 2026-11-29

## PEKI production checkpoint
- The owner approved and the additive migration `20261129120000_peki_coach_state.sql` was applied to the existing Supabase Free production project.
- Post-migration review found overly broad authenticated table grants on `peki_coach_state`, including DELETE/TRUNCATE/REFERENCES/TRIGGER/MAINTAIN. The original migration remains unchanged.
- The separate additive correction migration `20261129194000_peki_restrict_coach_state_grants.sql` was applied without editing the original migration. Production now grants authenticated only SELECT/INSERT/UPDATE on state and SELECT on activity links; anon and PUBLIC have no effective table privileges.
- Production verification after correction: 1 account, 1 profile, 6 activities, 1 progression row, 6 EXP transactions, and 2,535 EXP in both progression and transaction totals. PEKI tables contain 0 rows. Recorded migration history entries: `20261129193950` (`20261129120000_peki_coach_state`) and `20261129200731` (`20261129194000_peki_restrict_coach_state_grants`).
- No accounts, profiles, activities, EXP, rewards, or seasons have been changed. No season is active.
- Disposable PostgreSQL 17 CI passed the full table privilege allowlist (including inherited MAINTAIN regression), RPC EXECUTE allowlist, RLS/cross-user, payload, migration, concurrency, app tests, TypeScript and production build. GitHub Actions run 17 succeeded.
- PR #17 merged at `4d68056ce4027db4c17c4286ae6de0ea104a4800`; PR #18 merged at `197dc158098c7299262727e4f0dd3a5b2ec627a1`. Vercel production deployment for the PR #18 merge commit reported Ready.

## PEKI deployment
- PR #17 is the 6.10.1 research/architecture prerequisite; PR #18 contains the PEKI implementation and additive ACL correction.
- PEKI is deployed to the existing Vercel production app. The verified feature merge commit is `197dc158098c7299262727e4f0dd3a5b2ec627a1`.
- No paid services, new Supabase projects, or Phase 7 work.
