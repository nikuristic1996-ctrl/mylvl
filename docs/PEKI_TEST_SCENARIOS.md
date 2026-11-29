# PEKI test scenarios

Version: 6.10.1 test design. These scenarios are a test plan, not a claim that PEKI tests have run.

## Pure engine unit tests

### Events, goals, and pace
- 5 km, 10 km, half marathon, marathon, and custom distance.
- Target pace is target finish seconds divided by distance; 4:20 for 42.195 km is about 6:09.7/km.
- Invalid dates/distances/finish times; race date passed; short preparation period.
- Goal pace is never substituted for demonstrated current pace.
- No benchmark data produces “not enough data,” not a fabricated prediction.
- Same-distance, recent benchmark has stronger confidence than a distant short-race extrapolation.
- Extrapolated marathon estimates disclose uncertainty and never guarantee outcomes.

### Plan generation
- Flexible preparation durations and all 2–6 run-frequency choices.
- Beginner with low/no history; experienced runner with representative history.
- Sparse/missing activity data and incorrect imported values that the user corrects.
- Calendar/timezone boundaries, unavailable days, holidays, event-date changes.
- Current weekly volume 20–30 km, longest run 22 km, four runs per week, football workload.
- Initial plan does not jump beyond established training history; no universal 10% build or compulsory 30/32 km long run.
- 5 km and 10 km plans do not force marathon structure; short preparation explains what cannot safely be accomplished.
- Warm-up, intervals, recovery, cool-down sum exactly to the displayed session duration/distance.
- Rest days remain rest days unless a user explicitly reschedules.

### Training load and adaptation
- Longest run in the rolling prior 30 days vs. planned individual session; >10% displays only a contextual observational risk signal.
- No recent long run leaves the signal unavailable, not zero risk.
- Single fast run, incomplete run, absent RPE/HR, and absent recovery do not cause unjustified pace updates.
- Repeated comparable results can suggest a small pace reassessment.
- High effort/tiredness, missed workout, multiple missed days, and football workloads produce separate explainable recommendations.
- Pain affecting gait or urgent symptoms stop progression and show safety messaging; no diagnosis.
- Taper reduces volume, does not add missed sessions, and avoids unfamiliar workouts.
- Completed sessions and previous plan versions remain immutable; future revisions preserve a reason and confirmation state.

### Workout association and reporting
- Same-day multiple runs; activity imported on a different day; incomplete run; unplanned run.
- Duplicate screenshot import and already-linked activity cannot complete a second workout.
- Average distance/pace cannot falsely confirm interval segments without splits.
- Manual completion remains labeled self-reported.
- Weekly report only claims measurable planned-vs-actual, consistency, intensity and feedback data.

## Database/security integration tests (disposable CI stack only)
- Apply additive migration over current baseline; assert existing profiles, six current activity fixtures, and EXP fixtures survive unchanged.
- RLS: anonymous access denied; user A cannot select/insert/update/delete user B’s coaching records.
- User cannot link another user’s activity; activity and workout link uniqueness prevents duplication.
- Plan versions and adjustment decisions cannot be edited/deleted after creation.
- Concurrent inserts for same activity/workout link yield exactly one successful association.
- Session completion and feedback do not call award-activity, create EXP transactions, or alter total_exp.
- Timezone and local-date lookup around daylight-saving transitions.
- Migration rollback plan is a forward corrective migration; no table/data reset.
- Production migration is not applied by CI; requires separate owner approval.

## Existing app regression tests
- Screenshot OCR review/confirmation and duplicate import remain unchanged.
- Activities still use the existing award-activity flow and existing EXP logic.
- Camera workouts and Nose Counter remain available.
- Profiles timezone, RLS, avatar, progress, seasons (none active), and existing accounts remain intact.
- App build, TypeScript checks, unit tests, Edge Function checks and mobile UI tests run through GitHub Actions.

## Belgrade reference acceptance scenario
Input: Belgrade Marathon, 2027-04-18, 42.195 km, goal 4:20, about 20 weeks, four available runs (Tue/Thu/Fri/Sun), recent 20–30 km/week, recent longest run about 22 km, plus football.

Expected checks:
- Exact goal pace is approximately 6:09.7/km.
- Because no recent race benchmark is included in this reference, goal feasibility remains uncertain/not assessable; do not call 4:20 supported from volume alone.
- Start close to the stated recent workload; football is additional stress, not converted mileage.
- Build is individualized, contains recovery and taper logic, and does not copy a fixed Runna plan.
- No compulsory 30/32 km long run; around 26 km may be evaluated only as a scenario-specific possibility, subject to actual completion/recovery.
- Sessions do not stack hard efforts on consecutive days.
- Simulated successful and missed sessions yield proportionate, explainable adaptations.
- Race prediction, if shown, is a broad low-confidence range until representative results exist.

## Execution reporting
Each PR must link its CI run. Report tests as passed only when the actual GitHub Action completed successfully. Manual phone acceptance remains separate from automated/browser tests.


## Initial cloud test workflow

`.github/workflows/peki-checks.yml` runs the existing Node test suite and production TypeScript/Vite build, then applies the additive PEKI migration to a disposable GitHub Actions PostgreSQL service. Its SQL fixture tests owner-only RLS visibility/update, authenticated RPC validation, transactionally consistent activity linking, and rejection of a cross-user activity association. This test service is ephemeral and is not the production Supabase database. Results remain unverified until the workflow actually completes.
