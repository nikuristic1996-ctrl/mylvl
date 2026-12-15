# PEKI automatic adaptation (Phase 6.10.9.1 draft)

## Activation gates

Automatic application requires both gates:

- The saved plan profile has `automaticAdaptationEnabled: true`. Older states without this key are treated as off.
- The Edge Function environment variable `PEKI_AUTO_APPLY_ENABLED` is exactly `true`. A missing value is off. The UI cannot change this server gate.

No production flag is set by this PR. *(Historical. Current production state, confirmed: `PEKI_AUTO_APPLY_ENABLED` is set and the personal automatic adaptation is enabled since Phase 6.19.)* The function requires Supabase JWT verification and calls `auth.getUser`; the authenticated user ID is the only owner ID used for queries and RPC calls. The browser submits only an action and trigger label, never an activity list, user ID, full plan, or decision proposal.

## Re-evaluation triggers

The existing app has no server scheduler. Re-evaluation can run:

- When PEKI opens (`app_open`).
- When the running app observes an activity list change (`activity_saved` or `sport_saved`).
- After a workout changes to missed or its feedback/status changes (`workout_missed` / `workout_feedback`).
- Every six hours while the PEKI screen remains open (`scheduled_review`).

The function re-reads the user-owned PEKI state and recent activity data, calculates analysis and proposals on the server, re-reads them before apply, and relies on a locked compare-and-swap in PostgreSQL. If the app is closed or suspended, no review runs then. A missed review is deferred until the app is opened or another foreground trigger occurs. There is no cron, push/background task or paid worker.

## Apply, audit and undo

Only one newly recomputed proposal is applied per trigger. The SQL RPC updates one future workout that remains planned and appends one adjustment history entry atomically. It rejects stale state, duplicate idempotency keys, completed/missed sessions, race/taper sessions, invalid workload bounds, and action-specific field changes. Weekly distance changes with the targeted workout. Time-only/run-walk workouts remain distance-free; permitted time progression is capped at five minutes. Completed and missed workouts, workout links, plan profile, other weeks and PEKI history are preserved.

The append-only-by-user audit table has owner-only read access through RLS. Writes and undo are service-role RPC-only. Audit entries include event time, action, target workout, before/after snapshots, reason, input-basis keys, heuristic keys, evidence claim IDs, and rule version. No external AI is used and PEKI does not write EXP, activities, Garmin data, or other profiles.

Undo is available only while the entire PEKI state is byte-for-byte equivalent in JSON form to the exact post-apply state and the target is still future/planned. Any intervening plan edit, workout completion/miss, or later adaptation blocks undo without changing data. The database row is locked before the audit event to keep the same lock order as apply.

## Review and operational limits

This remains a deterministic coaching heuristic, not medical advice. Pain feedback is prioritized; missing wearable or training values do not count as negative evidence. Performance-based pace/volume changes require the existing trusted-history rules. Cold-start safety actions and a small time-based long-run option can use saved feedback without a watch; no pace is invented.

This PR includes an additive migration but does not apply it. Before any production release, apply and verify the migration separately, deploy the Edge Function with the server flag absent/off, verify status and owner isolation, then obtain separate approval before enabling the server flag. User opt-in and global server activation should be reviewed independently. No Vercel Preview, merge, production migration, activation or deployment is part of this draft.
