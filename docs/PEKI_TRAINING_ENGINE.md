# PEKI training engine and data architecture

> **Engine 1.2.0 (Phase 9.5d.2, Draft-PR #69):** confidence from observed history, workout library with structured
> segments, cross-week hard-day rule, long-run caps, protective mode and a controlled plan update are documented in
> [PEKI_ENGINE_1_2_0.md](PEKI_ENGINE_1_2_0.md). Sections below describe the 1.1.0 baseline where not superseded.

Version: Phase 6.10.3 proposal, branch only. No production database changes are included.

## Product boundary

PEKI is a deterministic, explainable running coach, not generative AI or medical advice. It uses MYLVL's existing authenticated running activity history and the existing private PEKI state. It does not change activities, EXP, seasonal progression, or the award pathway. Plans are estimates; the user remains in control.

## Evidence and product heuristics

PEKI separates research findings from implementation choices:

- A systematic review of 36 studies found conflicting evidence for specific training parameters and running-related injury onset. This does not support presenting one weekly mileage progression rule as a safety guarantee. [R1]
- A systematic review and meta-analysis found performance improvements in endurance athletes after tapering; its findings support progressive reduction in volume during the final weeks, while the exact schedule remains individual. PEKI's taper fractions are product heuristics and are not a prescription for every runner. [R2]
- Observational marathon studies report associations between training volume/frequency and performance. These associations are not causal guarantees and are not used as a target-volume template. [R3]

References:
- [R1] Damsted et al., The Association Between Running Injuries and Training Parameters: A Systematic Review, PubMed 34478518 (2021), https://pubmed.ncbi.nlm.nih.gov/34478518/
- [R2] Wang et al., Effects of tapering on performance in endurance athletes: A systematic review and meta-analysis, PubMed 37163550 (2023), https://pubmed.ncbi.nlm.nih.gov/37163550/
- [R3] Training Volume and Training Frequency Changes Associated with Boston Marathon Race Performance, PubMed 40913707 (2025), https://pubmed.ncbi.nlm.nih.gov/40913707/

## Data and units

- Activity distance is kilometres at the PEKI boundary. Activity data is not duplicated or rewritten.
- Event and workout dates are calendar dates; audit timestamps remain UTC.
- Goal pace is target time divided by event distance. It is labeled as arithmetic and never substituted for observed fitness.
- Optional recent race/test distance and time are stored as an evidence snapshot. The benchmark pace is shown only as explanatory context; recent results are not yet converted into individualized workout-pace prescriptions. That capability is not implemented. PEKI does not invent a training pace or heart-rate zone.

## Phase 6.10.3 deterministic workload model

Engine version 1.1.0 extends saved profiles additively. Legacy new and returning experience values are normalized to the new Beginner category; already stored plan documents remain readable.

Peak weekly volume is computed from:
- current reported weekly kilometres (or a conservative minimal baseline when the user reports zero);
- weeks until event and taper duration;
- consistent training weeks (unknown history uses a cautious default);
- user-selected experience;
- available running days;
- recovery status;
- distinct football/other-sport days;
- event distance.

For auditability, the engine applies a weighted progression factor:
0.25 + 0.5 × consistency (0–1) + experience adjustment + frequency adjustment + recovery adjustment − additional sport adjustment.
It clamps that factor to 0.12–0.95, multiplies it by preparation-time allowance and event-demand weighting, then adds the result to the baseline. The specific coefficients are versioned PEKI product heuristics, not clinical cutoffs or validated injury thresholds. They are shown with a limited/moderate/strong data-confidence label. The model has no user-entered maximum-weekly-distance field and no universal 35% ceiling.

The marathon scenario (25 km/week, 22 km recent longest run, 4 available run days, 20 weeks, one additional sport day, Experienced, no consistency history or recent race result) returns a cautious estimate below 45 km/week because material history is missing. It does not promise or prescribe 45–50 km/week. With stronger consistency and recovery evidence, that range may be calculated as a possibility for review, but the user must assess feasibility and actual week-to-week response. The long run is not forced to 30 or 32 km.

Other model behaviors:
- foundation, build, race-specific, peak, taper, and race-week phases;
- a periodic recovery week, explicitly labeled as a heuristic;
- at most one controlled quality session only when the available running history supports it;
- easy and long runs use effort/talk-test cues; goal pace is never used as fitness;
- football and other sports count as workload, not running distance;
- the race itself is represented in race week;
- all seven calendar days are shown, deriving a rest day where no workout is planned;
- a preferred long-run day is respected when available;
- missed workouts are not stacked onto following days.

## User control and compatibility

- Initial onboarding is short and step based: event, running history/performance, and weekly schedule/recovery.
- Experience choices shown are Beginner, Experienced, and Pro.
- An existing plan remains active while a replacement is previewed. Replacing it requires explicit confirmation; previous plan versions remain in history.
- Activity linking still uses authenticated peki_complete_linked_workout. A linked run is an existing MYLVL running activity; no new activity or EXP is created.
- The page continues to use the existing schema-version-1 private state document. New PekiProfile fields and loadAssessment are optional JSON properties. No migration is part of this proposal.
- Completed workouts, existing activity links, and prior versions are preserved.

## Current production storage and security boundary

Production uses public.peki_coach_state and public.peki_activity_links. The production privilege correction is additive and already tracked in PROJECT_STATUS.md. Keep the established allowlist, RLS, ownership constraints, and RPC checks intact. This phase does not edit tables, SQL migrations, database privileges, or RPCs.

Every future database proposal must be tested in disposable PostgreSQL CI with effective table/function privilege allowlists, inherited grants, RLS, cross-user isolation, and data-preservation fixtures. Do not use production as the test sandbox.

## Future Garmin architecture (documentation only)

No Garmin integration is implemented here. A future official connection should use Garmin's authorized API / partner workflow only, server-side OAuth token storage, signed webhook validation, source-scoped idempotency, and explicit unlink behavior. Imported activity privacy/deletion policy and the permanence of previously awarded EXP must be decided before implementation. Do not scrape Garmin Connect, ask for account passwords, upload raw health files to an unapproved provider, or claim API access is available without a confirmed agreement.

## Verification boundary

The focused PR must run the existing unit suite, TypeScript check, production build, and current PostgreSQL security workflow in GitHub Actions. Vercel must create a Preview deployment from the PR. Neither a successful build nor a Preview deployment is a real mobile-device usability test.
