# Phase 6.10.4.6 — Garmin activities and secure EXP

## Scope
This Draft PR implements Variant B: validated Garmin summaries can be made regular MYLVL activities and awarded EXP through an explicit owner-confirmed action. A normal Garmin sync remains read-only with respect to MYLVL activities and EXP. No production migration, deployment, Garmin request, or sync is included.

## Eligibility and history
- The server compares the activity's actual `started_at` instant to the account's `auth.users.created_at`. The exact registration instant is eligible; earlier activities are pre-registration history.
- Only supported, complete and plausible running, cycling, and swimming summaries are candidates. Unknown or missing sport labels are retained as `other`; unsupported, incomplete, future-dated, implausible, pre-registration, or possibly duplicated records stay visible as history/review-only and cannot award EXP.
- Owner time zone determines activity-local date and daily diminishing returns. Pending and awarded award attempts count toward the cap. Existing transaction-backed activity awards that predate the attempt ledger count too, without counting attempt-backed records twice.

## Idempotency and security
- `garmin_activity_award_ledger` is private, RLS-enabled, and has no client table grants. Unique owner/provider activity and request keys persist after clearing a provider summary.
- Server-only RPCs check the service role and pin an empty search path. The Edge Function first validates the incoming JWT user against the configured owner. Client-submitted user IDs, EXP, metric values, and activity IDs are not trusted.
- The reservation inserts one activity, award attempt, durable ledger record, and Garmin link. The existing `prepareAward`/shared game engine computes EXP; the existing transactional finalization RPC writes the EXP transaction/progression effects. A pending reservation can be retried idempotently if a later finalization call fails; no second EXP transaction is minted.
- A user-visible preview is read-only. The award action requires both a server-side `GARMIN_EXP_AWARDS_ENABLED=true` flag and explicit confirmation in the authenticated owner UI. Missing flag means disabled. Sync never invokes award processing.
- The service-role RPC trusts its server caller; the Edge Function's JWT/owner check is the boundary that prevents a client from choosing another user. No service credential is sent to the browser.

## Duplicate and display behavior
- Garmin and confirmed screenshot/manual submissions serialize matching by owner, activity-local day, and canonical activity type. A narrow match compares type, timestamp, duration, and distance; ambiguous matches are held for review.
- Re-import restores the saved link/status from the durable ledger and does not create another activity or award. Existing MYLVL rows and EXP are not rewritten.
- Activities uses a unified chronological timeline with origin badges and Garmin detail metrics. A Garmin import linked to an existing screenshot/manual activity is merged into that row. History-only Garmin rows have zero EXP and are not part of the RPG progression/activity list.
- PEKI receives the combined timeline as historical training context. Synthetic Garmin projections cannot be saved as database links; ambiguous duplicate candidates are excluded from its run measurements.

## Rollout and verification
1. Review the additive migration against current production schema and migration history. Do not replay historical migrations.
2. After approval, apply only the new migration.
3. Merge the PR and verify the exact Vercel commit.
4. Deploy only `garmin-personal`; verify its version and JWT enforcement.
5. Run non-destructive status and UI checks.
6. Only after separate approval, inspect the read-only eligibility preview and separately approve an award action. The action creates eligible activity records/EXP; sync itself remains zero-EXP.
7. Compare resulting activity/transaction counts before and after. No backfill is automatic.

## Known boundaries
- Reservation and finalization are two server RPC transactions, not one transaction spanning network calls. The durable pending ledger and idempotent finalizer make recovery safe, but a transient failure may leave an activity visibly pending until retried.
- Matching is heuristic. Ambiguous candidates stay review-only; there is no automatic merge of uncertain activities.
- Award behavior remains disabled unless an authorized operator later sets the server flag. This PR does not configure secrets or flags.
