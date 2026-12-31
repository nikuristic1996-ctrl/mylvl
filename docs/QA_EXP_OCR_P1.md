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
the updated award-activity Edge Function and web application. Production
application requires separate approval. No deployment is performed by this PR.
Existing pending requests and cross-source identity links should be checked in
the isolated upgrade tests before rollout.

The existing matching tolerances can still require human review for very
similar sessions. A narrower matching policy would require a product decision.
