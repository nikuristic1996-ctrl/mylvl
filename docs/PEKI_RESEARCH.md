# PEKI research and evidence register

Version: research milestone 6.10.1, 2026-11-29  
Purpose: translate published evidence and documented coaching practice into cautious product rules. This is not medical advice.

## How evidence is classified

- **A — systematic review/meta-analysis or controlled evidence:** useful to guide broad choices; populations and protocols may not match an individual MYLVL user.
- **B — large observational association:** useful for context and risk signals, not proof of causality.
- **C — descriptive analysis of plans or athlete practice:** describes what people did or coaches prescribe; does not establish effectiveness.
- **D — established coaching practice:** useful as a design reference, not a clinical or causal result.
- **H — PEKI engineering heuristic:** a transparent product rule chosen where evidence does not define a safe universal cutoff. It must be versioned, evaluated, and explained as a heuristic.

PEKI must not turn a population average into an individual prescription. When evidence is missing, the product should say that data is insufficient.

## Research sources and implementation

### Training volume, frequency, long runs, and marathon performance

**Doherty et al., 2020. “An evaluation of the training determinants of marathon performance: A meta-analysis with meta-regression.”** Journal of Science and Medicine in Sport, 23(2), 182–188. DOI: 10.1016/j.jsams.2019.09.013. [PubMed](https://pubmed.ncbi.nlm.nih.gov/31704026/)

- **Design/population:** systematic review, meta-analysis, and meta-regression of 85 studies and 137 cohorts of elite and recreational marathon runners; the cohorts were about 25% female.
- **Finding:** across studies, higher average weekly distance, run frequency, maximum weekly distance, training pace, long-run distance, and running hours were statistically associated with faster marathon results.
- **Limitations:** most included evidence is observational; study-level associations do not prove that increasing one variable causes a given individual to run faster. The sample representation was imbalanced by sex and performance level. It does not establish a minimum weekly distance or mandatory 32 km long run.
- **PEKI use:** include recent volume, frequency, long-run history, and available training time as separate inputs. Preserve the runner’s established starting workload. Never impose a universal marathon volume or long-run distance.
- **Classification:** A for synthesis quality, but the performance dose relationships are observational associations (B) rather than causal training thresholds.

### Marathon intensity distribution across performance levels

**Muniz-Pumares et al., 2025. “The Training Intensity Distribution of Marathon Runners Across Performance Levels.”** Sports Medicine, 55(4), 1023–1035. DOI: 10.1007/s40279-024-02137-7. [PubMed](https://pubmed.ncbi.nlm.nih.gov/39616560/)

- **Design/population:** retrospective observational analysis of the 16 weeks before 151,813 marathon finishes by 119,452 runners. Training intensity zones were estimated from critical speed in a large Strava dataset.
- **Finding:** the fastest groups accumulated substantially more total running volume, with a larger share at low intensity; a pyramidal distribution was common in faster groups.
- **Limitations:** observational data cannot determine whether that distribution caused performance. The Strava cohort is selected, training and intensity zones are inferred, and elite/fast-runner patterns do not automatically transfer to a recreational runner.
- **PEKI use:** make conversational low-effort running available as a default; do not enforce a fixed 80/20 ratio or infer zones from average screenshot pace.
- **Classification:** B.

### Pyramidal versus polarized intensity distribution

**Rosenblat et al., 2025. “Which Training Intensity Distribution Intervention will Produce the Greatest Improvements in Maximal Oxygen Uptake and Time-Trial Performance in Endurance Athletes? A Systematic Review and Network Meta-analysis of Individual Participant Data.”** Sports Medicine, 55(3), 655–673. DOI: 10.1007/s40279-024-02149-3. [PubMed](https://pubmed.ncbi.nlm.nih.gov/39888556/)

- **Design/population:** systematic review and individual-participant network meta-analysis; 13 studies, 348 recreational and competitive endurance athletes.
- **Finding:** there was no statistically significant overall difference between polarized and pyramidal models for VO₂max or time-trial performance when using heart-rate-zone time. Subgroup findings differed by performance level.
- **Limitations:** relatively few participants and studies, varied protocols, and mixed sports/performance levels. Subgroup findings are not a universal plan recipe.
- **PEKI use:** support a flexible low-intensity-dominant plan and select quality-session amount from the runner’s availability, history, event, and recovery. Do not promise that one named distribution is best for everyone.
- **Classification:** A.

### Single-session distance changes and injury risk

**Frandsen et al., 2025. “How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study.”** British Journal of Sports Medicine, 59(17), 1203–1210. DOI: 10.1136/bjsports-2024-109380. [PubMed](https://pubmed.ncbi.nlm.nih.gov/40623829/)

- **Design/population:** 18-month cohort; 5,205 adults, 588,071 Garmin-recorded sessions and self-reported running-related overuse injuries.
- **Finding:** sessions more than 10% longer than the longest run in the preceding 30 days were associated with an increased injury rate; larger session spikes had larger observed risk.
- **Limitations:** observational association, self-reported injuries, device-user selection, and residual confounding. “10%” is not a validated individual injury threshold and being below it does not mean “safe.”
- **PEKI use:** compare a proposed or completed single run with the longest recent run over 30 days. Show a contextual “larger than recent long run” warning and explain the comparison. Do not diagnose injury, block all training at a fixed ratio, or call the 10% rule guaranteed prevention.
- **Classification:** B; the warning presentation and any further thresholds are H.

### Tapering

**Wang et al., 2023. “Effects of tapering on performance in endurance athletes: A systematic review and meta-analysis.”** (14 studies). [PubMed](https://pubmed.ncbi.nlm.nih.gov/37163550/)

- **Design/population:** systematic review/meta-analysis of endurance-athlete taper interventions.
- **Finding:** performance improved after tapering in the included studies; a progressive volume reduction around 41–60% over up to 21 days while maintaining some intensity and frequency was supported in subgroup analyses.
- **Limitations:** mixed endurance sports, protocols, and athlete levels; these results do not determine a single correct marathon taper for every recreational runner.
- **PEKI use:** taper as race proximity increases, reduce volume rather than cram missed work, retain only familiar controlled intensity when appropriate. Use event and athlete history to choose duration.
- **Classification:** A for broad taper benefit; exact PEKI duration and schedule remain H.

**Doherty et al., 2021. “Longer Disciplined Tapers Improve Marathon Performance for Recreational Runners.”** Frontiers in Sports and Active Living, 3:735220. DOI: 10.3389/fspor.2021.735220. [PubMed](https://pubmed.ncbi.nlm.nih.gov/34651125/)

- **Design/population:** observational analysis of training activities of more than 158,000 recreational marathon runners.
- **Finding:** longer and progressively reduced tapers, up to about three weeks, were associated with better finish times.
- **Limitations:** training app data and observational comparison cannot prove that taper form caused the time difference; the population is not every MYLVL user.
- **PEKI use:** consider a gradual taper for longer events when sufficient preparation exists. Never prescribe a rigid 3-week taper for every event, and never make up missed mileage during taper.
- **Classification:** B.

### What common marathon plans look like (not evidence of effectiveness)

**Knopp et al., 2024. “Quantitative Analysis of 92 12-Week Sub-elite Marathon Training Plans.”** Sports Medicine - Open, 10, 50. DOI: 10.1186/s40798-024-00717-5. [Article](https://link.springer.com/article/10.1186/s40798-024-00717-5) · [PubMed](https://pubmed.ncbi.nlm.nih.gov/38695978/)

- **Design/population:** descriptive quantitative analysis of the last 12 weeks in 92 publicly available sub-elite training plans.
- **Finding:** low-volume plans averaged about 43 km/week in that 12-week period; the longest run and intensity distribution varied by plan group.
- **Limitations:** the plans were not tested against one another and the study does not show that the average prescription is effective or appropriate for a specific recreational runner.
- **PEKI use:** use as a descriptive check on plan variety only. Do not copy an average plan, peak volume, or long run as a default.
- **Classification:** C.

### Race-time prediction and training-pace uncertainty

**Vickers and Vertosick, 2016. “An empirical study of race times in recreational endurance runners.”** [PubMed](https://pubmed.ncbi.nlm.nih.gov/27570626/)

- **Design/population:** survey cohort of 2,303 recreational endurance runners, divided into training and validation data.
- **Finding:** Riegel-type extrapolation was reasonably calibrated only up to half-marathon distances in this dataset and was too optimistic for marathon predictions for many runners.
- **Limitations:** self-reported survey cohort and model-specific validation; not a universal statement that every prediction formula fails.
- **PEKI use:** prefer a recent result at or near the target distance. If an extrapolation is shown, label it low-confidence, display a broad range, and do not guarantee a finish time. A desired race pace is never used as a substitute for current fitness.
- **Classification:** B.

**Vickers et al., 2019. “Prediction Equations for Marathon Performance: A Systematic Review.”** [PubMed](https://pubmed.ncbi.nlm.nih.gov/31575820/)

- **Finding:** the review identified 114 equations across 36 studies and found substantial heterogeneity; no single equation could be identified as accurate for every runner.
- **PEKI use:** no single formula is presented as authoritative. Pace output includes data provenance and confidence.

### Documented coaching practice (not causal evidence)

These sources are reference examples for workout vocabulary, progression, and communication. PEKI must not reproduce their proprietary tables or use elite volumes as recreational defaults.

- **Jack Daniels, Daniels’ Running Formula, 4th ed. (Human Kinetics, 2022).** The publisher describes performance-linked VDOT/pace categories and event-specific material. [Publisher](https://us.humankinetics.com/products/daniels-running-formula-4th-edition). Use only the general concept of relating training paces to demonstrated fitness; do not copy VDOT tables or proprietary schedules.
- **Hal Higdon, Novice 1 Marathon plan.** Official 18-week beginner plan using conversational long-run effort, rest, and cross-training. [Official plan](https://www.halhigdon.com/training-programs/marathon-training/novice-1-marathon/). Use as evidence that beginner schedules can emphasize easy running and recovery, not as a universal 18-week template.
- **Pete Pfitzinger and Scott Douglas, Advanced Marathoning, 4th ed. (Human Kinetics).** [Publisher](https://us.humankinetics.com/products/advanced-marathoning-4th-edition). Treat periodization and marathon-specific preparation as coaching practice; advanced prescriptions are not transferred to a recreational runner.
- **Matt Fitzgerald, 80/20 Running.** [Publisher](https://penguinrandomhousehighereducation.com/book/?isbn=9780451470881). A popularized low-intensity training framework. It is not a substitute for the mixed findings in controlled research and is not enforced as a literal ratio in PEKI.
- **Renato Canova, documented marathon-method lecture and transcript.** [Practitioner-method review/transcript](https://runningwritings.com/2023/07/renato-canova-marathon-training-lecture.html). This documents race-specific preparation ideas, mainly from elite contexts. It is not a recreational validation study; PEKI will not transfer its elite workload.
- **New York Road Runners, official conservative marathon training plan and coach resources.** [NYRR training resources](https://www.nyrr.org/train) · [conservative 18-week plan](https://webassets.nyrr.org/nyrrsitecoreblob/nyrr/pdf/training-guides/2024/nyrr-marathon-conservative-training-plan_rd5.pdf). Use as examples of practical schedule communication and rest-day presentation, not as a required calendar.

## Evidence-to-product rules

1. Keep mathematical facts separate from physiology. Target pace is target time divided by event distance; it does not establish sustainable current pace.
2. Prefer recent representative race results and structured sessions. A screenshot’s overall average pace alone does not establish threshold pace, VO₂max, heart-rate zones, or interval completion.
3. Low-intensity running is a practical default, but PEKI will not require a fixed 80/20 split.
4. No universal 10% weekly increase rule. A single-run comparison to the longest run in the prior 30 days is a contextual signal, not an injury prediction.
5. Long-run distance, weekly volume, hard sessions, and taper length are individually constrained by history, time, event, and recovery. No automatic 30/32 km long run.
6. Missing recovery feedback is unknown, not “fresh.” Pain is a stop-and-review signal, not a diagnosis.
7. Every non-research threshold in the engine is labeled H, versioned, tested, and explainable to the user.
