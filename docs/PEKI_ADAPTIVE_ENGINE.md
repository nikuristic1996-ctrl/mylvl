# PEKI adaptive engine – Phase 6.10.9 draft

Status: implementation preview in a Draft PR; not enabled for plan writes.

## Decision model

The engine in `shared/domain/peki/pekiAdaptation.ts` consumes the existing PEKI analysis, pace model, plan and MYLVL activity records. It returns a deterministic preview with an explicit no-change or insufficient-data result. It only targets future workouts still marked planned. Completed workouts and persisted plan state are never mutated.

The initial rule ordering is safety first:

1. Recent pain feedback takes precedence and may suggest holding intensity or rest. It is not a diagnosis.
2. Repeated high RPE / very-tired feedback may suggest reducing one future demanding session.
3. A football activity within 48 hours of a demanding session may suggest conversational effort. Sport minutes are unknown and are never translated to running kilometres.
4. A recent missed session can move an existing easy workout only when current planned sessions are crowded, a configured training day is available, and the move preserves spacing. Missed distance is never added or caught up.
5. Two linked, confirmed, well-tolerated long runs in different weeks may support a small proposed long-run increase in base/build only, outside taper and close-to-race windows.
6. A trusted faster trend across comparable-distance runs may show estimated pace guidance from the existing dated-benchmark pace model. It does not infer a measured threshold.

If the history is incomplete, duplicated, contradictory, low quality, or the phase/recovery checks fail, no adaptation is proposed. Missing heart rate, sleep, HRV, recovery-time or VO2max is neutral. The input profile's event date, week phase, existing scheduled sessions and training-day availability constrain suggestions.

## Evidence and product heuristics

The engine points to existing PEKI claim IDs, including progressive-load, long-run, recovery, pain, football and pace-limit claims. Evidence is not presented as proof that each product coefficient is universally safe. The small long-run cap, high-effort threshold, recent-football window and spacing checks are explicit product heuristics. They are versioned as `6.10.9.1` and are not medical advice or universal training prescriptions.

## Idempotency and future application boundary

Each proposal has a stable key derived from rule version, target session and an input fingerprint. The preview includes a draft compatible with the current `PekiPlan.adjustments` history. Repeating an unchanged preview produces the same key, and an already recorded key is not proposed again.

This is preparation only. No application function or write is enabled. A future server-side apply must re-read the owner-bound current state, compare the base plan version, revalidate target status/date and eligibility, enforce a unique idempotency record transactionally, preserve history and completed sessions, and reject stale previews. The preview hash is not a security token and cannot itself guarantee exactly-once writes. No migration is required for this read-only preview; durable concurrency-safe application may require a narrowly scoped RPC and persistent unique event ledger, which needs separate review and approval.

## Vercel development deployment policy

The branch configuration uses the supported free `git.deploymentEnabled` rule to set all branches to disabled and `main` to enabled. Thus interim feature-branch pushes should not create Vercel deployments while GitHub CI continues. Vercel documents this branch-glob setting in [Git configuration](https://vercel.com/docs/project-configuration/git-configuration). It is preferable to an ignored build step because Vercel says canceled ignored builds still count against deployment quota in [Project Settings](https://vercel.com/docs/project-configuration/project-settings).

After implementation and required GitHub CI are green, and after the current Hobby deployment limit has lifted, make one final reviewed commit enabling only `codex/phase-6-10-9-adaptive-engine` in `git.deploymentEnabled`. That commit triggers the final Preview. Keep `main` enabled for production; production deployment remains subject to separate merge/production approval. Do not retry Preview while the quota is active. No paid plan or manual dashboard change is required by this repository configuration; verify Vercel actually honors it before final Preview.
