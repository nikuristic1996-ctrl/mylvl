# QA EXP/OCR P1

## Scope

QA-EXP-003 uses server-side review for inconsistent measurements. The existing Garmin
award limits supply the maximum distance and minimum seconds per unit. These
limits detect extreme data and are not performance targets. There is no minimum
speed. The 1 m unit tolerance accommodates the stored kilometre precision of
0.001 km. Distances and durations beyond these existing Garmin limits require
review. The existing screenshot duration limit remains 24 hours.

QA-EXP-002 serializes reservations by user and canonical activity type across
calendar boundaries. The lock is transaction-scoped and does not block other
users. Matching retains the existing time and measurement tolerances. Ambiguous
matches require review.

QA-EXP-001 upgrades only an unverified, unawarded manual activity using the
confirmed evidence snapshot. The activity ID and foreign keys remain stable.
The attempt is reused and the evidence source and original source are recorded.
There is no bulk backfill or change to historical EXP.

QA-OCR-001 and QA-OCR-002 preserve confirmed swimming metres and separate
active and total calories. An unspecified calorie value is not treated as active.
Missing active calories retain the existing base-rate fallback. Contradictory
calorie values require review.

QA-TEST-002 adds tests covering OCR parsing, confirmation, API payload and
award calculation, plus isolated database reservation and concurrency tests.

## Separate findings

QA-EXP-004, QA-TEST-001 and QA-TEST-003 remain outside this package. The
assignment supplies their identifiers only. Their detailed reproduction and
remediation remain with QA and project leadership.

## Rollout

The new migration changes reservation functions only. It does not rewrite
existing activities, transactions or progression. Deploy the migration before
the updated award-activity and garmin-personal Edge Functions and web application. Production
application requires separate approval. No deployment is performed by this PR.
Existing pending requests and cross-source identity links should be checked in
the isolated upgrade tests before rollout.

The existing matching tolerances can still require human review for very
similar sessions. A narrower matching policy would require a product decision.

## Review corrections N1–N5

The pending migration also serializes finalization with reservation by user and
activity type. Manual upgrades require a unique match under the existing wider
Garmin window, with no other pending or awarded match. Ambiguity prevents an
upgrade. Preview promotes only eligible unawarded manual matches; the existing
server-side Garmin checks still run on reservation. Ledger synchronization uses
the reservation request key as well as the activity and owner.

### Deployment dependencies

Both `award-activity` and `garmin-personal` must be redeployed with the shared
code after the migration. Their RPC signatures remain unchanged. The migration
installs the replacements atomically. The previous Edge versions can call the
same signatures after the migration; the previous SQL remains vulnerable until
the migration is applied. Do not deploy a new Edge version that depends on new
SQL before the migration.

For a controlled rollout, pause incoming award requests and automatic Garmin
booking, drain pending reservations, verify the maintenance state and absence of
open attempts, then freeze. Apply the approved migration, deploy both Edge
Functions, check the preview and reservation paths with authorized isolated
tests, and reopen bookings before restoring traffic. The existing maintenance
state transitions and owner approval remain required. No production action is
performed by this PR. No historical EXP is recalculated.

### Mixed-version HTTP behavior

Old Edge versions retain the existing RPC signatures but do not necessarily map
maintenance refusals (MP503) to HTTP 503. During the mixed-version interval,
a paused booking may therefore surface as HTTP 500. Keep award traffic and
automatic Garmin booking paused through both Edge deployments. Verify both
functions before reopening traffic. Retry interrupted requests with their
original request keys after maintenance. The migration must precede both
function deployments. Roll back traffic to maintenance if verification fails.
