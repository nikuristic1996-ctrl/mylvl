# MYLVL project status

Updated: 2026-11-29

## PEKI production checkpoint
- The owner approved and the additive migration `20261129120000_peki_coach_state.sql` was applied to the existing Supabase Free production project.
- Post-migration review found overly broad authenticated table grants on `peki_coach_state`, including DELETE/TRUNCATE/REFERENCES/TRIGGER/MAINTAIN. The original migration remains unchanged.
- A separate additive correction migration `20261129194000_peki_restrict_coach_state_grants.sql` is prepared on PR #18. It revokes all table rights from PUBLIC/anon/authenticated and grants authenticated only SELECT/INSERT/UPDATE on state and SELECT on activity links.
- Production baseline remains: 1 account, 1 profile, 6 activities, 1 progression row, 6 EXP transactions, 2,535 EXP in both progression and transaction totals. PEKI tables contain 0 rows.
- No accounts, profiles, activities, EXP, rewards, or seasons have been changed. No season is active.
- The disposable PostgreSQL 17 tests must pass the full table privilege allowlist (including inherited-grant regression), RPC EXECUTE allowlist, RLS and concurrency tests before correction apply and before merging PR #17 then PR #18.

## PEKI deployment
- PR #17 is the 6.10.1 research/architecture prerequisite; PR #18 contains the PEKI implementation and additive ACL correction.
- Both PRs remain unmerged until the production correction is verified.
- No paid services, new Supabase projects, or Phase 7 work.
