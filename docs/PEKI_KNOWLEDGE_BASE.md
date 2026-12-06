# PEKI scientific knowledge base

Schema version: 1.0.0 · Review date: 2026-12-06

## Purpose and safety

This is a versioned, source-linked knowledge registry and deterministic retrieval layer. It is not an AI model or a medical system. It does not generate or replace plans, write PEKI state, infer health conditions, or award EXP. Existing PEKI plan generation, state, history, authentication, RLS, and migrations are unchanged. Recent race results are **not yet** converted into individualized training-pace prescriptions.

Each claim has a topic, evidence grade, limits/boundary, source IDs, and PEKI rule IDs. Evidence grades follow the existing project convention: A systematic review/meta-analysis/consensus or controlled evidence; B observational associations; C descriptive practice; D coaching practice; H explicit engineering heuristic. Grades describe broad study design, not certainty for an individual. The registry validator checks stable IDs, HTTPS source links, and source references.

## Architecture

- **Structured source and claim registry:** typed TypeScript records in `src/pekiKnowledge.ts`; source review date and schema version are explicit.
- **Deterministic retrieval:** topic keywords select a bounded list of reviewed claims; it performs no network or model call.
- **Data quality contract:** every optional measurement can carry its origin and measured/estimated/missing quality. Missing values stay missing.
- **Evidence panel:** a concise, optional panel in PEKI shows the guardrails and source links. It never changes stored plan state.
- **Later RAG:** only after separate approval, records can be indexed from this schema. Retrieval must retain citations/boundaries and use only the signed-in user's authorized data. No external AI/API is introduced here.
- **Versioning:** schema version is SemVer; each source records review date, claims have stable IDs; rule IDs point to current deterministic engine rules. Future edits require tests and a new review date.
- **Fallback:** the existing deterministic PEKI plan remains authoritative. Unknown/missing evidence means no recommendation; no generic model answer is substituted.

### Architecture comparison

| Option | Quality | Scale | Safety | Cost |
|---|---|---|---|---|
| Typed in-repo registry + deterministic retrieval (implemented) | Auditable, citations travel with claims; manual curation | Suitable for current library | No user-data transmission, no DB writes | No new service |
| Supabase tables + pgvector | Search can grow; embedding quality needs validation | Better for a large corpus | Requires RLS, migrations and data lifecycle | Within existing project may fit, but storage/compute and migration burden |
| Hosted RAG/LLM | Flexible natural-language answers | Easy to expand | Sends user context to a provider; output needs strict validation | Potential recurring cost; not enabled |

## Topic coverage and evidence interpretation

- Periodization: useful planning structure; no single calendar model is universal.
- Aerobic/anaerobic zones and HR: boundaries depend on measurement method; use tested personal thresholds where available.
- VO2max and HRV: wearable values are estimates and should be interpreted as trends/context; neither is a diagnosis.
- Polarized, pyramidal and 80/20: useful descriptions, not a mandatory ratio; comparative evidence is mixed and definitions differ.
- Load progression, long runs, intervals, tempo: account for training history and recovery; no universal weekly increase or one best interval recipe.
- Half-marathon/marathon and race prediction: observational predictors are not promises; no individualized pace prescription is implemented.
- Recovery and overtraining: avoid diagnosis; persistent performance decline/fatigue merits rest and professional evaluation.
- Injury prevention: risk is multifactorial; no mileage formula guarantees prevention.
- Taper: generally reduce volume while maintaining some intensity, with individual context.
- Nutrition/hydration: general sports guidance only; avoid forced fluids, supplements/medical advice.
- Adaptation: use multiple quality-checked signals; explicit user confirmation for material plan replacement.
- Football: include as schedule/recovery context, not as an invented running distance.

### Current documented sources

- Doherty et al. 2020 marathon training determinants, meta-analysis: https://pubmed.ncbi.nlm.nih.gov/31704026/
- Seiler & Kjerland intensity distribution: https://doi.org/10.1080/02640410500457191
- Rosenblat et al. 2025 polarized vs pyramidal network meta-analysis: https://pubmed.ncbi.nlm.nih.gov/39888556/
- Oliveira et al. 2024 polarized training meta-analysis: https://pubmed.ncbi.nlm.nih.gov/38717713/
- Running intensity-zone definition review: https://pubmed.ncbi.nlm.nih.gov/34749417/
- INTERLIVE wearable VO2max consensus: https://pubmed.ncbi.nlm.nih.gov/35072942/
- HRV-guided training review: https://pmc.ncbi.nlm.nih.gov/articles/PMC10354346/
- Overtraining consensus: https://pubmed.ncbi.nlm.nih.gov/23247672/
- Running injury review: https://pubmed.ncbi.nlm.nih.gov/34478518/
- Load/injury cohort: https://pubmed.ncbi.nlm.nih.gov/40623829/
- Endurance taper review: https://pubmed.ncbi.nlm.nih.gov/37163550/
- Nutrition position stand: https://pubmed.ncbi.nlm.nih.gov/26920240/
- Exercise-associated hyponatremia guideline: https://doi.org/10.1016/j.wem.2019.11.003
- Athlete sleep consensus: https://bjsm.bmj.com/content/55/7/356
- Soccer concurrent-training review: https://pubmed.ncbi.nlm.nih.gov/34442212/
- Short-race prediction study: https://pubmed.ncbi.nlm.nih.gov/31575820/

## Staged delivery

1. **6.10.5.1** evidence schema and source registry.
2. **6.10.5.2** evidence grades, claim boundaries, review dates, and rule mapping.
3. **6.10.5.3** deterministic topic retrieval with bounded results.
4. **6.10.5.4** typed measured/estimated/missing data quality contract.
5. **6.10.5.5** PEKI evidence panel, source links, no plan writes.
6. **6.10.5.6** regression coverage for claims, retrieval, boundaries and no-write behavior.
7. **6.10.5.7** CI and Vercel Preview validation.
8. **6.10.5.8** future RAG integration point documented only; no model or paid service.

## Known limits

The library is a curated first version, not exhaustive; source coverage and claim extraction should receive a domain-expert review before coaching recommendations depend on it. Some topics rely on indirect or observational evidence. No individual prescription is generated. Browser-level authenticated mobile acceptance remains separate from unit/build CI.
