# PEKI adaptation and safety rules

Version: draft 6.10.1. Every decision is deterministic and carries a reason code, supporting data, engine version, and affected workout IDs.

## Decision principles

- The plan is a guide, not a compliance score. Missed sessions are never “paid back” with extra mileage.
- One unexpectedly fast or slow activity does not automatically change a plan.
- Unknown effort, recovery, HR, or missing splits stay unknown.
- The goal pace is never used as a substitute for current fitness.
- Any numeric cutoff not directly supported by evidence is marked as an engineering heuristic in code and documentation.
- Completed sessions and prior plan versions remain unchanged. Adaptations create new future workout rows and an audit record.

## Activity association

1. Candidate matching is limited to the user’s own existing running activity records and upcoming/recent planned runs.
2. Compare local activity date, type, distance/duration range, and workout structure only when the source contains relevant metrics.
3. Show candidates and the matching reasons; the user confirms the link.
4. One activity can link to at most one PEKI workout. A workout cannot be completed by silently reusing an already-linked activity.
5. Multiple runs on a day remain separate; date alone is not enough to mark a workout complete.
6. Missing splits mean PEKI cannot claim an interval/tempo structure was completed; it can report only overall distance, duration and pace that are actually present.
7. Manual completion is labeled self-reported. It does not create a duplicate activity or EXP transaction.

## Post-run feedback and adaptation

Feedback is optional: RPE 1–10, perceived feel, recovery, pain category, optional short note. No answer means unknown, never “fresh.”

- **Completed as intended + normal recovery:** complete the workout and give factual feedback. Keep future training unchanged unless a repeated trend supplies enough evidence.
- **Easy run faster than target:** explain the easy effort purpose; check RPE/HR if supplied. Do not automatically speed up training paces.
- **Repeated representative improvement:** reassess paces only after multiple comparable recent performances with compatible effort/recovery. Create a small, explained proposal; do not rewrite the full plan from one run.
- **Unexpectedly hard/incomplete session:** review surrounding 30-day load, recent quality sessions, other sports, and user recovery. Offer a reduced or easier future session; do not claim a physiological cause.
- **One missed workout:** leave it missed or let the user reschedule. Do not move every later session or stack quality days.
- **Several missed days / interruption:** propose a lower return workload and re-evaluate available preparation time. Ask before materially changing the goal or weekly load.
- **Football/match/other demanding sport:** represent it as additional workload on its actual date. Do not convert it to running distance. Avoid adding a needless hard run close to it.
- **Taper:** reduce future training volume according to race proximity and prior training. Never compensate for missed workouts by increasing taper volume.
- **Pain affecting gait, worsening during the run, or persisting after exercise:** stop automatic progression and recommend rest and appropriate professional assessment; PEKI does not diagnose. For chest pain, fainting, or severe unusual breathlessness, tell the user to stop and seek urgent medical help.

## Change categories and user consent

- **Informational:** no training prescription changes; explain an observed pattern.
- **Small adjustment:** e.g., change one future easy run’s duration or move it to an available rest slot. May be auto-applied only when user enabled that option and no safety warning is present.
- **Significant adjustment:** weekly volume/intensity change, quality workout replacement, event/goal feasibility change, or plan regeneration. Show what/why/data/affected sessions and require explicit acceptance.
- A user may keep the existing plan where safe, reschedule, change availability/goal, or pause. The interface cannot hide safety warnings when overridden.

## Goal assessment

Use categories, not arbitrary readiness percentages:
- **Supported by current data:** recent representative results and training history are compatible with the target under the current evidence model.
- **Potentially achievable but uncertain:** some evidence is compatible but important data or event-specific preparation is missing.
- **Ambitious:** current evidence suggests a material gap, but the evidence is not sufficient to call it impossible.
- **Not assessable yet:** no recent representative performance data.
- **Currently unsupported:** available data clearly conflicts with the goal, or required preparation time/availability is insufficient.

The user sees the evidence and the limitations for the category. PEKI must not promise a result or event completion.

## Versioned decision record

Each proposal records:
- reason code(s);
- activity/workload inputs and date window;
- relevant missing data;
- previous and proposed workout values;
- whether the proposal needs confirmation;
- acceptance/rejection and timestamp;
- plan engine/adaptation version.

No PEKI decision changes activity XP, EXP rates, seasons, or RPG progression.


## Implemented-slice boundary

The first PEKI page records optional RPE/recovery/pain feedback and keeps a reason history. Pain affecting the workout yields stop-and-review advice; very high RPE or very tired recovery yields a conservative suggestion; a missed workout is not moved or stacked. This slice currently records the advice but does not yet present every change as an explicit proposal workflow. Do not claim repeated-performance adaptation or automatic future-plan changes are complete. Implement those as separately tested, user-controlled changes in a follow-up milestone.
