# Phase 6.10.4.6 — Garmin activities and secure EXP

## Scope
This Draft PR implements Variant B: validated Garmin summaries can be made regular MYLVL activities and awarded EXP through an explicit owner-confirmed action. A normal Garmin sync remains read-only with respect to MYLVL activities and EXP. The additive schema migration has been applied to production as Supabase version `20261205021012` (`garmin_activity_exp_awards`); the SQL content is unchanged. PR #32 remains Draft and unmerged, and neither the frontend nor Edge Function has been deployed from it. No Garmin request or sync was made for the migration.

## Eligibility and history
- The server compares the activity's actual `started_at` instant to the account's `auth.users.created_at`. The exact registration instant is eligible; earlier activities are pre-registration history.
- Only supported, complete and plausible running, cycling, and swimming summaries are candidates. Unknown or missing sport labels are retained as `other`; unsupported, incomplete, future-dated, implausible, pre-registration, or possibly duplicated records stay visible as history/review-only and cannot award EXP.
- Owner time zone determines activity-local date and daily diminishing returns. Pending and awarded award attempts count toward the cap. Existing transaction-backed activity awards that predate the attempt ledger count too, without counting attempt-backed records twice.

## Idempotency and security
- `garmin_activity_award_ledger` is private, RLS-enabled, and has no client table grants. Unique owner/provider activity and request keys persist after clearing a provider summary.
- Server-only RPCs check the service role and pin an empty search path. The Edge Function first validates the incoming JWT user against the configured owner. Client-submitted user IDs, EXP, metric values, and activity IDs are not trusted.
- The reservation inserts one activity, award attempt, durable ledger record, and Garmin link. The existing `prepareAward`/shared game engine computes EXP; the existing transactional finalization RPC writes the EXP transaction/progression effects. A pending reservation can be retried idempotently if a later finalization call fails; no second EXP transaction is minted.
- A user-visible preview is read-only. The separate owner-confirmed award action remains gated by `GARMIN_EXP_AWARDS_ENABLED=true`.
- Automatic sync-time awards are a separate mode gated by `GARMIN_EXP_AUTO_AWARDS_ENABLED=true` (unset/false by default). On the first authorized manual sync while enabled, a service-only RPC records a one-way database activation timestamp with `coalesce(existing, transaction_timestamp())`. Only eligible provider IDs present in that exact sync response and whose activity start is at/after that timestamp are considered. Earlier imported history cannot be swept into the first automatic award pass.
- The sync first persists imports and releases its lease, then invokes the existing server reserve/prepare/finalize pipeline. It uses the same durable provider-activity ledger, award attempts, duplicate checks, daily limits, registration boundary, game engine and EXP transaction path. Repeated or concurrent actions cannot issue a second award. No client-supplied EXP or IDs control the award.
- The service-role RPC trusts its server caller; the Edge Function's JWT/owner check is the boundary that prevents a client from choosing another user. No service credential is sent to the browser.

## Duplicate and display behavior
- Garmin and confirmed screenshot/manual submissions serialize matching by owner, activity-local day, and canonical activity type. A narrow match compares type, timestamp, duration, and distance; ambiguous matches are held for review.
- Re-import restores the saved link/status from the durable ledger and does not create another activity or award. Existing MYLVL rows and EXP are not rewritten.
- Activities uses a unified chronological timeline with origin badges and Garmin detail metrics. A Garmin import linked to an existing screenshot/manual activity is merged into that row. History-only Garmin rows have zero EXP and are not part of the RPG progression/activity list.
- PEKI receives the combined timeline as historical training context. Synthetic Garmin projections cannot be saved as database links; ambiguous duplicate candidates are excluded from its run measurements.

## Rollout and verification
1. The additive migration is already applied and recorded as Supabase version `20261205021012`; verify this ledger entry and never replay it or earlier migrations.
2. After separate approval, merge the PR and verify the exact Vercel commit.
3. After separate approval, deploy only `garmin-personal`; verify its version and JWT enforcement.
4. Run non-destructive status and UI checks. Keep both award modes inactive; no production secret/flag state was changed in this rollout.
5. Keep `GARMIN_EXP_AUTO_AWARDS_ENABLED` unset/false for the first code deployment. If separately approved later, the first owner-authorized sync records the immutable activation boundary. No prior activity can receive automatic EXP.
6. The owner-confirmed award path remains a separate mode requiring a distinct flag and explicit UI confirmation.
7. Compare activity and transaction counts before and after later deployments. No backfill is automatic.

## Known boundaries
- Reservation and finalization are two server RPC transactions, not one transaction spanning network calls. The durable pending ledger and idempotent finalizer make recovery safe, but a transient failure may leave an activity visibly pending until retried.
- Matching is heuristic. Ambiguous candidates stay review-only; there is no automatic merge of uncertain activities.
- Award behavior remains disabled unless an authorized operator later sets the server flag. This PR does not configure secrets or flags.


## Reproducible CI dispatch for PR #32
- The PR branch was updated through the connected GitHub/Codex integration. The GitHub API showed no Actions workflow runs for the resulting head commits, although the workflows declare `pull_request` triggers and Vercel received the ref updates. The integration does not expose the repository's Actions approval/settings state or the credential class used for each ref update, so the precise trigger suppression cause is not proven.
- GitHub documents that events made with `GITHUB_TOKEN` normally do not start new workflow runs; PR workflows created/updated by automation may instead require a maintainer's approval. This is a plausible explanation, not a verified account-level diagnosis.
- `.github/workflows/phase-6-10-4-6-ci.yml` is a manual, exact-SHA runner. It validates the selected PR branch, the full expected SHA, the event checkout SHA, and the live open Draft head of PR #32 before calling the existing PEKI, Phase 6, Garmin UI smoke, and Garmin Edge verification workflows sequentially. It supplies no secrets to the reusable jobs. The Edge production job remains skipped because the caller is `workflow_call`; there is no deploy job in this dispatcher.
- The jobs retain their existing disposable PostgreSQL/Supabase fixtures and browser-created temporary test users. No production database, production credentials, Garmin API, sync, or EXP transaction is used by this runner.
- GitHub only exposes `workflow_dispatch` for a workflow file present on the default branch. Therefore this runner cannot be dispatched while it exists only in Draft PR #32. The no-PR-32-merge alternative is either: (1) if GitHub displays an approval-required workflow banner for PR #32, the owner approves those pending runs in the PR UI; or (2) review and separately approve a minimal CI-bootstrap PR that places only the dispatcher and its reusable-workflow declarations on `main`, then dispatch the workflow against the exact PR #32 branch SHA. No such bootstrap PR or main change is included here.
- Once the dispatcher is available on the default branch, open [the Phase 6.10.4.6 isolated CI workflow](https://github.com/nikuristic1996-ctrl/mylvl/actions/workflows/phase-6-10-4-6-ci.yml), choose branch `codex/phase-6-10-4-6-variant-b`, enter the current PR #32 head as `expected_pr_commit`, and set `confirm_isolated_ci=true`. The guard rejects a stale SHA, a different branch, a non-open/non-Draft PR, or any commit that is no longer PR #32's head.


## Rollout-Modus A und Betriebsmodus B
- **A (sicherer Einführungsmodus):** Standard bleibt deaktiviert. Ohne serverseitige Flags importiert ein manueller Garmin-Sync nur Verlauf, erstellt keine MYLVL-Aktivitäten und vergibt 0 EXP. `GARMIN_EXP_AWARDS_ENABLED` steuert weiterhin den separaten owner-bestätigten Award-Ablauf.
- **B (automatischer Modus, im Draft vorbereitet):** Ein autorisierter manueller Garmin-Sync kann bei explizit gesetztem `GARMIN_EXP_AUTO_AWARDS_ENABLED=true` berechtigten Einheiten ohne zweite Bestätigung EXP vergeben. Die Option ist im Code standardmässig aus; PR-Merge/Deployment aktiviert sie nicht.
- **Rückwirkungsgrenze:** Bei der ersten Sync-Anfrage mit automatischem Modus setzt eine server-only SECURITY DEFINER-RPC einmalig `garmin_sync_state.automatic_exp_awards_activated_at`; der Wert hat keinen Default und kann nicht rückdatiert oder durch Wiederholung verschoben werden. Nur eindeutige Aktivitäts-IDs aus genau dieser Garmin-Antwort mit Startzeit ab der gespeicherten Grenze werden betrachtet. Frühere Importe bleiben history-only.
- **Idempotenz und Bedingungen:** Die bestehende langlebige Ledger-ID, eindeutiger Provider-Key, Award-Attempts, Owner/Registrierungsprüfung, Duplikat- und Tageslimitprüfung, Plausibilitätsregeln und zentrale Game Engine bleiben verpflichtend. Der automatische Pfad verwendet dieselbe Finalisierungs-RPC; er führt keine separate XP-Berechnung ein.
- **Sicherheitsgrenze:** Das automatische Flag muss unset/false bleiben im ersten Produktionsrollout. Kein automatischer Sync-Job ist enthalten. Der Aktivierungscode ist vorbereitet, aber erst nach separater Produktionsfreigabe und Deployment nutzbar.
