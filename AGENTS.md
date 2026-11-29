# MYLVL contributor instructions

## Working workflow
- The project owner prefers cloud-only work through connected GitHub, Supabase, and Vercel integrations. Do not ask them to install local development tools or run commands.
- Keep changes focused on the requested phase. Do not begin a later phase without explicit approval.
- Use pull requests and verify CI before merging. For stacked PRs, merge in dependency order and retarget the next PR to main.
- Do not create staging projects, paid services, or additional Supabase projects unless the owner explicitly changes this policy.

## Data and security
- Preserve existing user accounts, activities, EXP, rewards, and season history.
- Never reset or delete production data, and do not change EXP rates without explicit approval.
- Never expose Supabase service-role credentials in browser code. Keep EXP calculation and awards server-side through the authenticated award-activity Edge Function.
- Keep RLS and authentication enforced. Camera estimates must pass server validation and idempotency checks before any EXP award.
- Do not upload workout video frames; camera inference remains on-device.

## Home workout scope
- Camera workout types: push-ups, squats, sit-ups, and plank. Pull-ups remain ordinary activity entries.
- Preserve the separate Nose Counter option for self-reported push-ups.
- Reuse the shared game engine and award pathway; do not add a second EXP calculator.
- Recognition results are estimates. Preserve user confirmation and do not award EXP until the authorized server flow accepts the activity.

## PEKI scope and safety
- PEKI begins with research and a documented deterministic training engine; it is not presented as generative AI.
- Do not promise race results, diagnose injuries, or infer VO2max, threshold, or heart-rate zones from insufficient data.
- Separate peer-reviewed evidence, observational association, coaching practice, and versioned PEKI heuristics.
- Preserve user control over significant plan changes and keep completed workouts/history immutable.
- Use existing activities and award flow; PEKI completion must not award duplicate EXP.
- Production schema changes require the owner’s explicit approval before migration apply.

## Verification and documentation
- Report only checks that actually ran. Distinguish automated CI from real Android/iOS device acceptance.
- Keep PROJECT_STATUS.md current with merged commits, verified deployment state, automated checks, outstanding manual acceptance, and known limitations.

- PEKI linked workout completion must use the authenticated `peki_complete_linked_workout` RPC; never directly award EXP or insert activity data from the PEKI page.
- A PEKI run may be linked only to an existing authenticated user's eligible running activity; the database unique constraint prevents reusing it for another workout.


## Database privilege verification
- For every Supabase migration, verify effective table privileges for PUBLIC, anon, authenticated, and relevant inherited roles; RLS policies alone are insufficient.
- Test SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER with PostgreSQL privilege functions on a disposable database using production-like Supabase default privileges.
- Verify function EXECUTE privileges for PUBLIC, anon, authenticated, and service roles with effective privilege checks; inspect SECURITY DEFINER and search_path settings.
- Include regression assertions for both positive and prohibited table/function privileges in CI.
