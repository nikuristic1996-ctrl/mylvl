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


## Garmin and future PEKI services
- Use only Garmin's official authorized APIs. Never use reverse-engineered Connect endpoints, password scraping, or unofficial libraries that automate Garmin web login.
- Do not treat Garmin Connect Personal API as a multi-user MYLVL integration; Garmin documents it for an individual's own data. Use the approved Developer Program and user-consented OAuth 2.0 for a multi-user feature.
- Do not assume API tier, fields, historical sync, webhook signatures, token refresh, pricing, or device metrics. Verify each against the app's approved Garmin Developer Portal entitlements before implementation.
- Keep OAuth client secrets and provider tokens server-side; no provider secrets in browser bundles, logs, GitHub or chat. Enforce authenticated account binding, origin validation, state/CSRF protection, revocation and least-data retention.
- Provider imports must have stable idempotency keys and route any EXP through the existing server-side award pathway. Historical imports do not award retroactive EXP unless explicitly approved. Reconcile provider records against screenshots/manual activities; ask the user when duplicate matching is ambiguous.
- Disconnect stops sync and revokes credentials. Apply Garmin's retention/deletion terms and preserve already-awarded permanent EXP; define an auditable deduplication/tombstone policy before deleting imported activity rows.
- Never send Garmin or other health data to an AI provider until vendor data handling is reviewed and the owner explicitly approves it. PEKI's deterministic engine remains the safe fallback and validates any future model output.
- Every scientific coaching claim must link to a checked source and separate peer-reviewed evidence, observational association, coaching practice and versioned product heuristics. Do not claim individualized pace prescriptions or race predictions until implemented and validated; do not diagnose or promise injury-free training.
