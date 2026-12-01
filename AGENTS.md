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
- PEKI linked workout completion must use authenticated `peki_complete_linked_workout`; never directly award EXP or insert activity data from the PEKI page.
- Link only an authenticated user's eligible existing running activity; uniqueness constraints prevent reusing it.

## Mandatory database migration security tests
- Every migration test must verify effective privileges, not only RLS policies or raw ACL entries.
- For every exposed table, enumerate every table privilege supported by the production PostgreSQL major version and compare against an explicit allowlist for `PUBLIC`, `anon`, `authenticated`, and any relevant inherited roles. Current production is PostgreSQL 17, including `MAINTAIN`: test `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER`, and `MAINTAIN`.
- Use `has_table_privilege` (or equivalent effective privilege checks) so PUBLIC grants and inherited role memberships are included; separately inspect direct PUBLIC ACL entries. Include a regression test proving an inherited prohibited grant is detected.
- For RPCs and helper functions, allowlist effective `EXECUTE` for PUBLIC/anon/authenticated and relevant inherited roles; verify SECURITY DEFINER, pinned search_path, and ownership checks where applicable.
- Assert the expected RLS policy allowlist and cross-user isolation in a disposable database seeded with production-like default privileges.
- Keep the privilege list synchronized with the production PostgreSQL version; review PostgreSQL release changes before upgrading the test server.
- Do not apply production migrations until the disposable privilege, RLS, function, and data-preservation checks pass.

## Verification and documentation
- Report only checks that actually ran. Distinguish automated CI from real Android/iOS device acceptance.
- Keep PROJECT_STATUS.md current with merged commits, verified deployment state, automated checks, outstanding manual acceptance, and known limitations.

## PEKI calendar compatibility
- Stored plan weeks can use legacy Sunday-to-Saturday or arbitrary date buckets. Build the display calendar by grouping immutable workouts on their actual ISO dates into Monday-to-Sunday weeks.
- Never use a stored workout week number to place a workout on the visible calendar or to calculate a displayed week summary.
- Preserve workout IDs, dates, distances, status, feedback, links, plan history, and saved plan JSON. Calendar normalization is presentation-only.
- Regression tests must cover legacy and current plans, exact-once visibility, date boundaries, summaries, navigation, partial first weeks, race weeks, and year transitions.

## Browser and UI testing requirements
- Functional UI tests must use a dedicated authenticated test account and isolated test data in a disposable local Supabase stack or equivalent isolated environment. Never use production accounts, production test records, or the production database as a test sandbox.
- Do not add production authentication bypasses, public test access, hard-coded credentials, or service-role keys to frontend code. Any local service-role credential must remain in CI-only setup code and never be passed to the browser.
- Test interaction, persistence after reload, loading/empty/error states, and user-visible feedback; merely opening the login page is not a functional test.
- Cover desktop and mobile layouts. Simulate hardware, camera, OCR, and unavailable external services where appropriate, and label these checks as simulated; document real-device acceptance separately.
- If a check cannot run, state the exact limitation. Do not weaken RLS, authentication, or application authorization to make UI automation easier.
- Keep browser-test dependencies and workflows in a separate, focused PR when requested; do not merge that PR without explicit approval.

## Garmin and fitness provider integration
- Garmin Connect Personal API may be used only for the single owner account explicitly allowlisted server-side. Never expose or accept Personal API keys or generated tokens in browser code, GitHub, chat, logs, or localStorage.
- Keep Garmin Personal API pull-only and owner-only. Never use it for multiple users. A future Garmin Business provider must use official OAuth 2.0 consent per user and remain separate behind the shared FitnessProvider interface.
- Provider adapters must declare capabilities. Preserve absent provider measurements as null; reject unknown activity/response shapes instead of guessing. Do not infer a watch metric from device marketing or populate missing data with zero.
- Garmin imports must be idempotent by owner and provider activity ID. Cross-source duplicate matches are review suggestions only; link only after explicit user confirmation and never overwrite an existing activity.
- Imported Garmin summaries must not create MYLVL activities or award EXP until the owner approves an explicit server-controlled award policy and cutoff. When enabled, reuse the authenticated award-activity / gameEngine path; no second EXP calculator.
- Personal API auto-sync must stay disabled unless Garmin's applicable request limits and the existing free scheduler quota are verified. Manual pull with bounded backoff is the safe fallback.
- Before any Garmin migration or secret setup, read current Supabase docs and test on the disposable CI PostgreSQL/Supabase environment. Check effective table privileges, PUBLIC/anon/authenticated RPC EXECUTE allowlists, RLS cross-user isolation, SECURITY DEFINER settings, and concurrent sync behavior.
- Garmin sync claims must return a unique generation token. Import writes and finish/release callbacks must verify the still-current unexpired token transactionally; stale workers may neither write late pages nor alter a newer sync's state. Test active competition, expiration/rotation, stale completion, stale writes, and error completion.
- Cross-source Garmin duplicate detection must compare normalized type and distance plus a documented timestamp/local-date policy, account for UTC/local midnight boundaries, query a widened date range, and remain suggestion-only until explicit user confirmation.
- Before future Garmin EXP awards, require a durable provider-ID idempotency record that survives deletion of Garmin-private summaries. Current Garmin imports award no EXP; do not describe future duplicate awards as prevented until that durable design is implemented and tested.
- Split Garmin claims in documentation into shipped code, documented-but-not-built capabilities, account/device-unconfirmed data, and future PEKI inputs. Do not infer Forerunner metrics from device specifications.
- Do not send Garmin records to an external AI service until retention terms and AI processing permissions have been reviewed and explicitly approved.


## Garmin Personal API safety
- The Garmin Personal API is limited to one configured MYLVL owner. Never enable it for other accounts; use Garmin Business OAuth only after separate approval.
- Use the official Personal API Activity Search route for workout records; do not substitute Wellness Activity summaries for recorded workouts. Garmin's vendor-maintained client is an acceptable implementation reference, but live payload compatibility remains unverified until tested with the owner's authorized key.
- Keep token responses as plain text and all Garmin credentials server-side. Never persist bearer tokens or echo request bodies/credentials to logs.
- Garmin sync remains manual until official request limits and an existing free scheduler quota are verified.
- Garmin summaries must remain separate from MYLVL activities and EXP until an explicit approved server award policy exists. User-confirmed cross-source linking must not award duplicate EXP.
- Deleting Garmin imports must use an owner-authorized, transactional server-side cleanup limited to Garmin-private tables. It must not delete MYLVL activities, EXP or PEKI history. Before any future Garmin EXP awards, define replay/tombstone behavior for deleted imports.
