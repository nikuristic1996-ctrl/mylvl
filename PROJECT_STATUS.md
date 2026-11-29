# MYLVL project status

Updated: 2026-11-29

## PEKI production checkpoint
- The owner approved and the original additive migration `20261129120000_peki_coach_state.sql` was applied to the existing Supabase Free production project.
- A post-migration ACL review found the specific issue on `peki_coach_state`: authenticated had effective TRUNCATE, REFERENCES, and TRIGGER rights in addition to the intended row operations. This is being fixed with a separate additive correction migration; the original migration remains unchanged.
- Baseline verified before and after the original migration: 1 account, 1 profile, 6 activities, 1 progression row, 6 EXP transactions, and 2,535 EXP in both progression and transaction totals. PEKI tables remain empty.
- No EXP, activities, profiles, accounts, rewards, or seasons were changed. No season is active.
- Correction migration must pass the disposable PostgreSQL ACL/RLS/RPC/concurrency suite before production apply. PR #17 and PR #18 remain unmerged until the correction and production checks pass.

## Verification policy
- For all future migrations, verify effective table and function privileges as well as RLS. Include PUBLIC, anon, authenticated, and inherited role grants; explicitly reject unintended DELETE, TRUNCATE, REFERENCES, and TRIGGER privileges.
- Report only checks actually run. No Phase 7 or unrelated feature work.
