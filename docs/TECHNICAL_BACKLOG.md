# Technical backlog — migration history reconciliation

## Supabase migration timestamp drift

The production migration ledger has historically recorded Garmin migrations under timestamps that differ from their repository filenames. This is a bookkeeping divergence; it does not authorize replaying or rewriting production history.

| Migration | Repository filename/version | Production ledger version |
| --- | --- | --- |
| Garmin Personal API | `20261130100000_garmin_personal_provider.sql` | `20261201210519` |
| Garmin sync diagnostics | `20261201215051_garmin_sync_diagnostics.sql` | `20261201223527` |
| Garmin activity matching RPC | `20261202193000_garmin_activity_match_rpc.sql` | `20261202204958` |
| Garmin duration fields | `20261203220429_garmin_duration_fields.sql` | `20261203220429` (aligned by this PR to the already-applied production version) |
| Garmin activity awards | `20261205021012_garmin_activity_exp_awards.sql` | `20261205021012` (applied under `garmin_activity_exp_awards`; SQL unchanged) |

Future work should reconcile repository migration identity against the live ledger before applying anything. Never rerun historical SQL to repair timestamp bookkeeping. Any broader history normalization requires its own review and must preserve production ledger records.


## Garmin activity award integration (Phase 6.10.4.6)
- Keep provider imports history-only during sync. EXP may be granted only through the separately feature-gated, authenticated, owner-confirmed flow and the existing shared game engine.
- Keep the durable owner/provider activity ledger when private import summaries are cleared, so delete/re-import cannot erase the award idempotency key or create another MYLVL activity/EXP transaction.
- Daily caps use activity-local dates and include pending/current attempt metrics plus prior activity awards that have a positive `activity` EXP transaction but predate the attempt ledger; do not count attempt-backed rows twice.
- History-only Garmin projections may appear in the combined timeline and PEKI context, but must not affect EXP, levels, seasons, streaks or progression statistics. Never show a linked workout twice; preserve manual/screenshot activity data and EXP.
- Before production rollout, verify the repository migration against the actual Supabase migration history, then deploy schema, frontend, and the Garmin Edge Function in the approved order. Do not run a Garmin sync or award action without separate approval.
