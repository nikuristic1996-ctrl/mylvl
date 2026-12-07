# PEKI race forecasts – Phase 6.10.10 draft

## What a forecast means

PEKI uses only dated profile entries explicitly marked as a self-reported race best or time trial as a performance anchor. Ordinary easy runs, workout pace, wearable estimates, body measurements, and missing values do not create a race-time estimate. The stored goal time is shown separately and never treated as evidence of current ability.

The current-ability range is the envelope of supported model outputs. It is a model-spread range, not a statistical confidence interval. Inputs remain self-reported and are not independently verified. The app does not claim course, weather, pacing, or race-day certainty.

## Methods

- For 5 km, 10 km, and half-marathon equivalents, the module compares Riegel power-law projections (1.06 and the 1.07 cohort reference used by Vickers & Vertosick) with the existing Daniels-Gilbert VDOT equation where its duration domain supports the target. With at least two dated distances, it also considers a fitted personal exponent only when the recorded times are monotonic and the exponent is within a broad validity guardrail.
- Marathon projections from shorter results do not use Riegel alone. They use the published Vickers-Vertosick mileage models, and only when the last eight completed training weeks have adequate recorded coverage, at least eight trusted runs, and a trusted longest run of at least 25 km. These are explicit product gates, not universal marathon-readiness definitions. Weekly volume is represented by the median of weeks with trusted runs; it is a product proxy for the study's self-reported typical mileage.
- A direct dated marathon result can be shown as a current-form benchmark. It does not bypass the preparation gate for a separate race-day reference.
- A model spread greater than 18% is withheld as conflicting rather than averaged into a reassuring number. This is a product guardrail, not a validated statistical threshold.
- The benchmark freshness window is 180 days. This is a configurable product heuristic, not a research-derived biological cutoff.

## Current form and race day

"Current ability" is a model equivalent based on the available benchmark. A separate race-day reference appears only with a future event date and sufficient recent training coverage. It carries current form forward without adding an assumed training gain. PEKI does not promise improvement. A later real benchmark or changed training history can produce a new, separately stored forecast snapshot.

Pain or very-tired feedback suppresses the race-day reference. This is a conservative product rule, not a medical diagnosis. Other sports and training history inform coverage/readiness context; they are not converted into running performance.

## Snapshot history and privacy

Snapshots are appended only when a numeric forecast is actually computed, and only when its input/model fingerprint differs from a prior snapshot for that user. They are never backfilled from older activity records or invented forecast values. The separate table stores only user ID, target, derived ranges, data-quality label, model keys, capture time, and the fingerprint; it does not store raw activity rows, benchmark times, health metrics, or Garmin data.

RLS restricts reads and inserts to the authenticated owner. The authenticated role receives only SELECT and INSERT; PUBLIC, anon and other roles receive no table privileges. Rows cannot be edited or deleted through the app. Existing plans, activities and EXP are not changed.

## Evidence and limits

- Riegel, P. S. (1981), *Athletic Records and Human Endurance*, American Scientist 69(3):285–290. [PubMed PMID 7235349](https://pubmed.ncbi.nlm.nih.gov/7235349/). The equation is an empirical distance/time model and is not an individualized guarantee.
- Vickers, A. J. & Vertosick, E. A. (2016), *An empirical study of race times in recreational endurance runners*, BMC Sports Science, Medicine and Rehabilitation 8:26. [Full article](https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509/). Their self-selected cohort contained 2,303 recreational runners; their analysis found Riegel reasonably calibrated through half-marathon distance but poorly calibrated for marathon estimates, and developed mileage-aware marathon equations. Population-level calibration does not validate an individual estimate.
- Keogh et al. (2019), *Prediction Equations for Marathon Performance: A Systematic Review*, International Journal of Sports Physiology and Performance 14(9):1159–1169. [PubMed PMID 31575820](https://pubmed.ncbi.nlm.nih.gov/31575820/). The review found substantial heterogeneity and no single equation accurate for every runner.

This is guidance for planning discussion, not medical advice, an individual confidence interval, a guarantee, or an automatic plan change. No saved workout, race goal, Garmin data, EXP, or training plan is modified.
