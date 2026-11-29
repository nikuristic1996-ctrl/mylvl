# PEKI adaptation and safety rules

Version: 6.10.3. Decisions remain deterministic and user controlled.

## Principles

- The plan is guidance, not a compliance score.
- Do not catch up missed sessions by stacking distance or intensity.
- One unexpectedly fast/slow activity does not rewrite the plan.
- Unknown effort, recovery, HR, and missing splits stay unknown.
- Goal pace is never a substitute for current fitness.
- Do not present any workload number or progression as a universal injury-prevention threshold.
- Product coefficients, caps, and taper fractions are versioned heuristics.
- Completed workouts and prior plan versions remain unchanged. Significant regeneration requires a review and explicit confirmation.

## Activity association

1. Candidate matching is limited to the authenticated user's existing running activity records and eligible planned workouts.
2. Compare date, activity type and available distance/duration; date alone does not complete a workout.
3. The user confirms the link.
4. One activity can link to at most one workout.
5. Missing splits cannot confirm intervals.
6. Manual completion is labeled self-reported and creates no new activity or EXP.

## Feedback and adaptations

Feedback is optional: RPE 1–10, recovery, pain category, and optional user note. Missing feedback remains unknown.

- Expected effort and normal recovery: record factually; do not adjust future training from one session.
- Faster-than-planned easy run: retain easy effort's purpose; don't automatically accelerate workouts.
- Repeated comparable performance: can support a small review proposal, with data and uncertainty visible.
- Unusually hard/incomplete session: review recent running, other sports, and recovery; don't infer a cause.
- Missed session: leave missed or let the user reschedule; never stack.
- Interruption: show reduced return options and require confirmation for a significant plan change.
- Football/other sport: record as separate workload, never convert to running kilometres.
- Taper: reduce training; do not compensate for missed sessions.
- Pain affecting the workout: stop automatic progression and recommend appropriate professional assessment. PEKI does not diagnose. Urgent symptoms require stopping exercise and seeking urgent care.

## Plan confidence and goal discussion

Use categories with evidence, not arbitrary readiness percentages:
- supported by current data;
- potentially achievable but uncertain;
- ambitious;
- not assessable yet;
- currently unsupported.

Show what information supports the category and what is missing. Do not promise a time or event completion. In 6.10.3 the app remains conservative: a user-entered recent performance is recorded and labeled, but absent split/effort evidence does not become a training zone.

## 6.10.3 workload review

The versioned peak-load heuristic combines baseline weekly distance, consistency history, experience, available run frequency, recovery status, other-sport days, event demand, and preparation time. It removes the previous fixed 35% maximum increase. The returned value remains a planning estimate, not a safe maximum. When consistency or performance history is missing, PEKI makes that uncertainty visible and uses effort cues.

The marathon reference scenario (25 km/week, recent longest run 22 km, four run days, football, about 20 weeks) does not automatically assign 45–50 km/week. PEKI reports its calculated estimate and input confidence. Stronger history may support a higher figure for discussion, but no volume is required or guaranteed.

Recovery weeks use an explicit product rule and may not suit every runner. Evidence about exact weekly mileage progressions and injury risk is mixed; PEKI must not label a specific percentage as medically safe. Taper volume is reduced across the final weeks as a coaching heuristic; users follow their own event and clinician guidance where relevant.


## Pace prescription limitation

Recent race or benchmark results are currently retained as evidence context only. PEKI does not yet convert those results into individualized pace prescriptions for workouts; this feature is not implemented. Goal pace also remains separate from demonstrated fitness.
