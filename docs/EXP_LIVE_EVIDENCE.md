# EXP-LIVE-001 and EXP-LIVE-002

Draft only. No production migration history changes. The proposed SQL depends on the PR 100 schema. Apply once under the booking pause before the updated award handler and clients. Reload PostgREST, verify permissions and authenticated tests, then reopen bookings. Keep bookings paused on rollback. Do not restore unrestricted screenshot writes.

## Trust boundary

Browser OCR cannot attest a screenshot. The file stays local. SHA-256 of the exact bytes identifies a claim, independent of filename and form edits. It is client-supplied, not an authentication factor. Re-encoding, scaling, cropping or deliberate substitution can change it. A different digest can request review, never grant itself EXP. Old canonical keys do not identify image bytes and cannot be retroactively matched. Compare against historical entries before approval.

No automated trusted OCR or public approval endpoint is included. **Rollout blocked until independent verification is operational.** A trusted reviewer needs the original via an approved private channel, recomputes its digest, checks ownership, source, prior claims (including transformed copies), original local time and timezone, every submitted metric, derived values and optional manual ID. Reject unsupported corrections or ambiguous duplicates. No screenshot, raw text, credential or real test identifiers in GitHub. Do not approve based on client origin labels.

A protected operator must pin the owner, digest and exact reviewed JSON in a single compare-and-set against an unapproved, unbooked row. Set approved to that pinned JSON only if submitted still equals it. Never approve the current row blindly. API roles have no table privileges. Define review access, quotas and retention for sensitive pending claims before rollout. Retain spent identities across retries and activity removal. Retry with the same file and fields after approval. Conflicting fields after approval require separate review. The stable server booking key handles interrupted finalization. Each approval concerns one specific workout. Distinct verified workouts with similar metrics are possible outside the existing ambiguity window.

## Acceptance

The disposable HTTP fixture uses synthetic measurements and simulates independent approval with database owner privileges. It does not run OCR on an actual private image. Parser fixtures use text. Rerun private image regressions and native device checks separately before release. Do not change scientific gates or personal preview policies. No historical automatic repair.
