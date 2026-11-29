# PEKI training engine and data architecture

Version: proposal 6.10.1. No production database changes are included in this document.

## Product boundary

PEKI v1 is deterministic, explainable coaching logic, not conversational AI. It uses MYLVL’s existing activity history and separate PEKI coaching records. It does not change activity EXP, award PEKI EXP, upload video, or call a paid AI service.

The engine is a pure TypeScript module set. Inputs and outputs are typed; the presentation layer, Supabase storage, and rules do not call one another directly.

Proposed modules:
- event/goal validation and required race pace;
- fitness evidence and pace ranges;
- plan generation and periodization;
- training-load summary;
- activity-to-workout candidate matching;
- post-run adaptation;
- race-readiness explanation;
- feedback and weekly review.

The engine version and a compact input snapshot are recorded with every generated plan version so results can be reproduced and explained.

## Canonical units and dates

- Store activity distance in kilometres only at the PEKI boundary; convert to metres only for calculations requiring metres.
- Store pace as integer seconds per kilometre. Store durations and workout segments in seconds; format only in the UI.
- Store event and workout calendar dates as local dates and retain the user’s IANA timezone. Reuse profiles.timezone instead of duplicating it.
- Define training weeks in that timezone. Store audit timestamps as UTC.
- Goal race pace is exact arithmetic: target finish seconds / event distance km. Round display to the nearest second/km and label it “goal pace.”

## Fitness and training paces

Fitness evidence has source, date, distance, duration, effort context, and data quality. Evidence is prioritized:
1. recent race result or explicitly confirmed benchmark;
2. recent structured session with sufficient splits and effort context;
3. recent representative running activities;
4. user-entered easy pace or effort guidance;
5. unknown.

The system must not infer a tempo/interval pace from one average screenshot pace. It must not use the goal pace as current fitness. Heart-rate guidance is available only when the user supplies reliable measured zones/thresholds; no age-only 220-minus-age formula.

A same-distance result is strongest for race-feasibility discussion. Extrapolation from shorter distances uses a broad uncertainty label; marathon extrapolation is especially cautious. When data is inadequate, show “not enough recent performance data,” a conservative effort-based plan, and an optional non-maximal benchmark.

## Plan generation

Inputs:
- current date, timezone, event date/name/distance and optional course details;
- goal type and optional target time;
- recent 30-day longest run, last 4 full local training weeks, run frequency, duration, effort and pace evidence;
- preferred running days, long-run day, time limits, unavailable dates;
- other sports, strength days, recent interruption, fatigue/recovery and pain report.

Outputs:
- versioned weeks with phase, objective, scheduled runs, optional other sports, rest days, planned distance/duration and effort;
- structured workout segments (warm-up, work, recovery, cool-down);
- weekly distance/duration totals computed from segments;
- fitness/data-quality and goal-feasibility explanation;
- any warnings and evidence references.

The plan starts from a representative recent workload; it does not “catch up” to a template. If history is sparse or preparation is short, PEKI explains the limitation and reduces ambition rather than compressing workload. Schedule no unnecessary quality sessions on consecutive days and account for football as stress, not running distance. The spacing rule is a documented engineering heuristic, not a proven universal injury threshold.

Phases are assigned according to event, available preparation, and baseline: foundation, development, event-specific, peak, taper, race, and post-race recovery. Some short events or short preparation periods may omit a phase; the engine must not fabricate a full build cycle.

A generated plan is not regenerated after every activity. Completed workout records remain historical. A new plan version affects only future workouts; significant changes require user confirmation.

## Training-load model

Summarize, when available:
- per-week running distance, duration, count and effort;
- longest run in rolling 30 days;
- easy/moderate/hard time only when effort, heart-rate, or workout-segment evidence supports classification;
- demanding football, cycling, strength, and other sessions separately;
- recovery answers and interruptions.

Do not convert football into kilometres. Unknown intensity is not silently counted as easy. Use the 30-day longest-run comparison as a caution signal, not a “safe/unsafe” label. The 10% reference comes from observational evidence and must be described as such.

Recovery weeks are created when the runner’s history, fatigue, recent load, or upcoming event suggests reduced stress; no fixed recovery-week cadence is treated as scientific fact. Do not increase both weekly volume and intensity aggressively in one adaptation.

## Proposed additive Supabase model (requires owner approval before production migration)

Reuse:
- public.profiles for owner identity and timezone;
- public.activities and its existing fields for recorded activity;
- the existing activity award Edge Function and EXP transaction chain. PEKI must never award EXP separately.

Proposed PEKI records:
- peki_profiles: one row per user for experience level, training availability, preferred days, sport workload, plan preferences and optional coaching settings.
- peki_plans: race/event, distance, goal, status, current version and data-quality assessment.
- peki_plan_versions: immutable generation/adaptation snapshots, engine version, reason and inputs.
- peki_workouts: versioned planned session instances, local scheduled date, structured segments, status, completion provenance and optional link to an activity.
- peki_workout_feedback: RPE, perceived difficulty, recovery, pain category, and optional user note.
- peki_activity_links: explicit user-confirmed activity/workout association. Unique activity association prevents one import from completing multiple workouts.
- peki_adjustments: immutable proposal/decision history with reason, supporting signals, affected future workouts, and accepted/rejected/auto-applied state.

The final schema should avoid duplicating activity metrics. A completed workout links to one existing activity when imported; unplanned runs remain ordinary activities. Manual workout completion is explicitly tagged self-reported and does not create or award an activity.

## Privacy and access-control requirements

- RLS enabled on every PEKI table.
- Every private row has user_id; policies enforce user_id = auth.uid() for read/write.
- Foreign-key and RLS checks prevent linking another user’s activity.
- Plan versions and adjustment history are append-only. Completed workouts are never deleted or rewritten when future plans change.
- No service-role credential in the client. No PEKI function can change EXP.
- Collect only selected training inputs. Store no inferred diagnosis, VO₂max, lactate threshold, or hidden health profile.
- Pain feedback is limited to user-entered categories and an optional note; urgent safety guidance is informational, not diagnosis.
- Use no background job or paid AI service. Weekly summaries are calculated when the user opens PEKI.

## Migration and rollout

All changes are additive. The migration must be inspected and tested in a disposable GitHub Actions Supabase stack before owner approval. Do not apply the migration to production without explicit approval. A later release may ship the UI after the schema is applied; until then, PEKI must present a clear configuration state and must not silently fall back to local mock coaching.


## Phase 6.10.2 implementation snapshot

The initial app integration is intentionally additive and does not award EXP.

- A deterministic TypeScript generator creates date-keyed 5 km, 10 km, half-marathon, and marathon plans from event date, recent weekly distance, longest run in the preceding 30 days, experience, available weekdays, optional target time, and football days.
- Goal pace is calculated only as target seconds divided by event kilometres; it is never presented as current fitness or used for the workout effort prescription. Without a representative current result, workouts use the talk test and RPE cues.
- The initial engine uses transparent heuristics for a capped gradual volume build, periodic lighter weeks, at most one controlled quality session when the history supports it, long-run caps, and a taper. These are product heuristics, not validated injury-prevention thresholds. The app displays data limitations and warnings.
- The UI includes private event onboarding, a multiweek schedule, next workout, weekly completion summary, optional self-report reflection, manual linking to an already saved run, and race-day reminders. It does not create a new activity or transaction.
- Storage is an additive RLS-protected `peki_coach_state` JSON document with prior generated plan snapshots retained in the document. `peki_activity_links` adds database uniqueness for one activity per user and one activity link per workout. A guarded security-definer RPC verifies auth ownership and writes the link and new state in a single transaction.
- This is the first implementation slice, not a claim that every 6.10 milestone is complete. Repeated-performance fitness reassessment, user-confirmed adjustment proposals, interval matching from splits, race-readiness goal feasibility, comprehensive timezone preference, and full 6.10.5 reports remain to be completed or evaluated before release.

The production migration has not been applied. Do not merge/deploy the client integration until the owner explicitly approves applying the migration and CI checks pass.
