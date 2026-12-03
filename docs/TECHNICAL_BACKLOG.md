# Technical backlog — migration history reconciliation

## Supabase migration timestamp drift

The production migration ledger has historically recorded Garmin migrations under timestamps that differ from their repository filenames. This is a bookkeeping divergence; it does not authorize replaying or rewriting production history.

| Migration | Repository filename/version | Production ledger version |
| --- | --- | --- |
| Garmin Personal API | `20261130100000_garmin_personal_provider.sql` | `20261201210519` |
| Garmin sync diagnostics | `20261201215051_garmin_sync_diagnostics.sql` | `20261201223527` |
| Garmin activity matching RPC | `20261202193000_garmin_activity_match_rpc.sql` | `20261202204958` |
| Garmin duration fields | `20261203220429_garmin_duration_fields.sql` | `20261203220429` (aligned by this PR to the already-applied production version) |

Future work should reconcile repository migration identity against the live ledger before applying anything. Never rerun historical SQL to repair timestamp bookkeeping. Any broader history normalization requires its own review and must preserve production ledger records.
