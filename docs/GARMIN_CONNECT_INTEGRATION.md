# Garmin Connect integration research and Phase 6.10.4 design

**Research date:** 2026-11-30  
**Status:** readiness/design only; no Garmin connection is implemented or enabled. No Supabase schema change or production data change is included.

## Summary

Garmin currently documents two distinct access paths:

1. **Garmin Connect Personal API**: pull access to the connected individual's own data, using a personally generated key to obtain short-lived OAuth 2.0 access tokens. Garmin says this is intended for individual personal applications and is not intended for commercial applications serving multiple end users. This is not the normal user-consent OAuth connection flow MYLVL needs for a multi-user product.
2. **Garmin Connect Developer Program (Business)**: apply for an application; the official program FAQ says the APIs use OAuth 2.0. Access, user capacity, delivery mode, history and commercial terms differ by tier. Public documentation is inconsistent about Activity API availability in Starter: the overview lists it, while the detailed Activity API page labels it Enterprise-only. The exact entitlement and cost must be confirmed in Garmin's developer portal or with Garmin before implementation.

**Recommendation:** build MYLVL's user-facing integration around the approved Business OAuth 2.0 program, if Garmin approves the use case and the access is available without an unapproved paid commitment. Do not use the Personal API key as a substitute for multi-user OAuth. Do not use undocumented Garmin Connect web endpoints, password scraping or reverse-engineered clients.

No live API request, Garmin account authorization, Garmin app registration or price quote was available during this review.

## Official access paths and constraints

| Path | Auth/access | Delivery and history | Fit for MYLVL |
|---|---|---|---|
| Personal API | Garmin Connect user generates a personal API key; backend exchanges it for an access token. Token lasts 24 hours or until key expiry; no refresh token. Key expiration choices shown by Garmin are 30/90/180/365 days. | Pull-only. Public Personal Swagger lists activity JSON and FIT download routes and health routes. | Suitable for a personal application for the key owner's data only. Garmin expressly says it is not intended for commercial applications with multiple end users. Requires manual key creation and safe backend-only handling; it is not a self-serve OAuth "Connect Garmin" flow. |
| Business Starter | Apply for Garmin Connect Developer Program; official FAQ says Business APIs use OAuth 2.0. | Overview says push-only, limited users, no historical data. | Could be a fit only if Garmin confirms that Activity API is included for MYLVL and the terms meet the no-unapproved-cost requirement. Push-only may not satisfy a user-triggered historical/manual sync requirement. |
| Business Enterprise | Approval and commercial terms tailored to business/technical needs. | Overview says push or ping/pull, 1 month+ history, unlimited users. Detailed Activity and Health pages mark their APIs Enterprise-only. | Likely the tier needed for the requested broad activity and health data, but cost and entitlement are unpublished publicly. Do not request or activate a paid contract without owner approval. |

The Starter discrepancy is material: Garmin's overview lists Activity, Health and Training APIs under Starter, but the detailed Activity and Health API pages both say “Supported with Enterprise Access only.” Treat specific API entitlements as **unverified until Garmin confirms them for MYLVL in writing**. The overview does not publish a price. Enterprise terms are described as tailored, so this review cannot confirm that either business tier is free.

Garmin's developer FAQ states that approved integrations typically take 1–4 weeks after approval. That estimate is from Garmin and is not a delivery guarantee.

## Forerunner 165 data availability matrix

The Forerunner 165 can record a broad set of running and wellness measures, but device capability does not guarantee that an API entitlement exposes each value or that a particular activity contains it. Activity profile, watch settings, sensor availability, valid GPS/HR, sleep history, firmware and user consent affect individual fields.

Legend: **Confirmed** = official Garmin page/manual describes the feature or API category; **Conditional** = depends on access tier, activity/device recording, or user history; **Unverified** = public documentation reviewed here does not establish exact API field availability.

| Requested MYLVL data | Forerunner 165 / Garmin Connect | Personal API | Business API |
|---|---|---|---|
| Activity ID, type, start date/time | Recorded activity details in Connect. | Activity list/detail endpoints exist; exact output still depends on the current Personal schema. | Activity feed/JSON is described, but entitlement is unclear for Starter. |
| Distance, elapsed duration, moving time, pace/speed | Activity summary; varies by activity. | Activity JSON/FIT; fields depend on recorded data. | Activity API documents summaries and FIT files; detailed page says Enterprise-only. |
| Splits/laps and pace/speed series | Available when recorded as part of activity. | FIT download and activity details exist; exact available records are conditional. | Full FIT described by Activity API page; Enterprise-only there. |
| Average/max HR and HR series | HR can be recorded on compatible activities when sensor data is present. | Activity data/FIT can expose recorded data; exact route/field availability must be checked in the Personal schema. | Activity data; tier and consent dependent. |
| Elevation gain, cadence, stride length, running power, calories | Conditional on activity profile, sensors and watch recording. Do not assume all values are present. | May be in activity JSON/FIT if captured; no universal field guarantee. | May be available through activity detail/FIT, but exact tier/data-feed fields require portal confirmation. |
| Steps | The manual describes daily and activity steps. | Personal Swagger lists daily steps endpoints. | Health API includes steps; detailed Health page says Enterprise-only. |
| HRV and overnight HRV status | HRV Status is supported after sufficient sleep history; the manual states three weeks of consistent sleep data are needed. | Personal Swagger lists daily HRV routes. Exact raw/status fields must be verified. | Health data category is listed; detailed Health page says Enterprise-only. |
| Sleep duration, sleep score/stages | Garmin Connect sleep reporting is supported by the watch. | Personal Swagger lists sleep endpoints. | Health API describes sleep; detailed Health page says Enterprise-only. |
| Stress, Body Battery, daily heart rate | Available in Connect where measured by device/features. | Personal Swagger lists daily stress, Body Battery and heart-rate/summary routes. | Health API describes all-day health metrics; detailed page says Enterprise-only. |
| VO₂max and predicted race times | Garmin describes running VO₂max and predicted race times for compatible use; qualifying outdoor GPS/HR activity requirements apply. | The current public Personal Swagger summary reviewed does not establish a supported VO₂max or race-prediction endpoint. **Unverified.** | Training/Health access and exact fields require portal confirmation. |
| Lactate threshold pace/HR, training status/load/focus, training effect, recovery time, training readiness | Some performance/recovery features are described for the Forerunner 165, but not all listed metrics are necessarily supported by this model. Training readiness is not assumed. | Exact endpoints/fields were not established by the public Personal schema reviewed. **Unverified.** | Training API is shown in the Business overview; exact access tier/metrics require written confirmation. |
| FIT activity files | Activity file recording is a Garmin-supported format in general; what was recorded varies by activity. | Personal API includes activity file download. | Activity API describes FIT, but detailed page marks Enterprise-only. |

### Specific Forerunner 165 notes

- Garmin's official VO₂max requirements list the Forerunner 165 series for Run, Walk, Trail Run and Ultra Run VO₂max estimates; the qualifying activity and HR/GPS requirements still apply.
- Garmin's Forerunner 165 manual says HRV Status needs three weeks of consistent sleep data and explains that an absent status means insufficient data.
- Garmin documents recovery time and activity performance estimates, but PEKI must ingest only fields actually provided by the approved API and must show missing data as unknown.
- The watch having a metric does not prove the public Personal or approved Business API exposes it. Treat exact API field presence as a runtime capability, not a product promise.
- Before displaying a metric in PEKI, retain source, unit, measurement time, device/API provenance and data-quality state.

## Proposed MYLVL architecture (subject to Garmin approval)

### Connection and authorization

1. Authenticated user chooses **Connect Garmin** in MYLVL.
2. A Supabase Edge Function begins the Garmin-approved OAuth 2.0 authorization flow with anti-CSRF state and the exact callback/redirect mechanism supplied in the approved Garmin portal.
3. The user authorizes data scopes at Garmin. The browser never receives Garmin client secrets, long-lived tokens or a Supabase service-role key.
4. The Edge Function validates callback state and exchanges/refreshes credentials using only the official documented flow. The exact grant types, token rotation, revocation and webhook signatures are **not assumed** before access to the portal documentation.
5. Store only the minimum connection metadata needed. If tokens must be persisted, encrypt them server-side using a server-held key, restrict database grants/RLS, never log them, and document key rotation and revocation before the migration is proposed.

### Sync and activity ingestion

- Prefer Garmin's approved push delivery when available. Verify Garmin's documented webhook authenticity mechanism before accepting any event; reject invalid requests before parsing user data.
- Treat delivery as at-least-once: use a stable Garmin activity identifier as an idempotency key and rely on database uniqueness/transactional award behavior.
- Normalize only verified Garmin fields into the existing MYLVL activity model. Keep units explicit; do not infer missing HR, cadence, splits, GPS or recovery values.
- Route eligible activity awards through the existing server-side `award-activity` flow. Never accept client-computed EXP, and never create a second EXP calculator.
- Reconcile Garmin runs against existing screenshot/manual records using user ownership, time, type and distance. If the match is ambiguous, ask the user to review/link; do not silently create duplicates or overwrite an existing activity.
- A historical import must be an explicit user-selected range. It must not retroactively award EXP by default. Any historical EXP policy requires a separate explicit owner approval.
- Manual sync and history import may not be available under push-only Starter access; do not display these controls until the approved entitlement supports them.
- On disconnect, stop future sync and revoke/delete Garmin credentials. Data deletion behavior for already-imported activities must be disclosed and implemented consistently with Garmin terms and MYLVL's permanent EXP ledger. Never subtract previously awarded EXP. Define and test an idempotency tombstone strategy before deleting linked provider records, so a reconnect cannot duplicate awards.

### Proposed server components (not yet implemented)

- OAuth start/callback Edge Functions with authenticated user binding, strict origin validation, state verification and rate limits.
- Garmin push receiver only after the official payload/signature/retry contract is obtained.
- A private connection/consent record, with explicit owner-only RLS and effective privilege allowlists.
- Minimal sync cursor/status and provider external IDs; avoid retaining raw health payloads unless necessary and approved.
- Per-user disconnect/revoke path and auditable data deletion behavior.
- Integration using existing activity source/source_key and EXP award RPCs after migration tests prove uniqueness and concurrency properties.
- UI states: not connected, connecting, connected, last sync, syncing, error/retry, disconnect; every field's source and missing-data state visible.

No database schema or UI has been changed in this research-only PR because Garmin access, data-feed contract, token behavior, data deletion requirements and exact API entitlements remain unverified.

## Cost and privacy review

- Garmin's public pages reviewed do **not** state a price for Business Starter or Enterprise. Enterprise commercial terms are tailored. Cost is therefore **unknown**, not assumed to be zero.
- The Personal API page lists self-service key generation, but does not state an API fee. This is not enough evidence to promise zero cost or to use it for a multi-user product.
- Do not accept any Garmin business contract, paid access, or other paid service until the owner approves exact costs and terms.
- Garmin's official developer program uses OAuth 2.0. Only request scopes necessary for running coaching. Consent and revocation must be explicit.
- Do not send Garmin health/activity data to an AI provider until its retention, training use, location handling and data-processing terms have been reviewed and the owner explicitly approves that processing.
- Garmin's official API brand guidance requires attribution for Garmin device-sourced data. User-facing activity/dashboard displays must identify the source accurately (for example, Garmin device attribution) once Garmin approves exact brand requirements.
- On account disconnect or deletion, credentials must be revoked/removed, sync stopped, and the user's Garmin data handled according to Garmin's applicable agreement and the user's choice. Preserve already-awarded lifetime EXP. The exact record/tombstone policy requires a migration-level design review and tests first.

## Decisions and approvals needed

Before implementing the live connection, the owner must:

1. Decide whether MYLVL is strictly a private single-user application or will serve other registered users. The proposed multi-user OAuth architecture assumes the latter.
2. Request Garmin Connect Developer Program access for MYLVL, without accepting a paid plan, and obtain written confirmation of:
   - Starter and Enterprise price/commitment, if any;
   - whether Activity API, Health API and Training API are enabled for this exact app and tier;
   - available data fields for Forerunner 165, push/pull and history windows;
   - OAuth client registration, callback URLs, scopes, token refresh/revocation and webhook validation/retry contract;
   - Garmin consent, data retention, deletion, attribution and AI processing rules.
3. Approve the final storage/deletion design and any additive migration before it is applied to production.
4. Provide Garmin client credentials only through a secure server-side secret setup after code review; never paste them into chat, GitHub, screenshots or browser code.

Until items 1–3 are settled, Phase 6.10.4 live integration remains **blocked**, and this PR must not be merged as a deployed feature.

## Official sources reviewed

- [Garmin Connect Developer Program overview](https://developer.garmin.com/gc-developer-program/overview/) — personal/business tiers, delivery/history/user capacity.
- [Garmin Connect Developer Program FAQ](https://developer.garmin.com/gc-developer-program/enterprise/program-faq/) — approval process and OAuth 2.0.
- [Garmin Activity API](https://developer.garmin.com/gc-developer-program/enterprise/activity-api/) — JSON/FIT detail and detailed page's Enterprise-only note.
- [Garmin Health API](https://developer.garmin.com/gc-developer-program/enterprise/health-api/) — health fields and Enterprise-only note.
- [Garmin Connect Personal API FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) — intended personal use, key/token lifecycle and restrictions.
- [Garmin Connect Personal API Swagger documentation](https://developer.garmin.com/gc-developer-program/personal/swagger-docs) — public activity, FIT download and health route list.
- [Garmin VO₂max requirements](https://support.garmin.com/en-US/?faq=lWqSVlq3w76z5WoihLy5f8) — Forerunner 165 activity profiles and qualifying conditions.
- [Forerunner 165 Series owner's manual](https://www8.garmin.com/manuals/webhelp/GUID-607F08F6-33FC-40BF-9727-84E54043D82D/EN-US/Forerunner_165_Series_OM_EN-US.pdf) — HRV status, sleep, steps, recovery and performance features.
- [Garmin FIT activity files](https://developer.garmin.com/fit/file-types/activity) — fields that an FIT activity may contain; actual data varies by device/activity/sensor.
- [Garmin API brand guidelines](https://developer.garmin.com/downloads/brand/Garmin-Developer-API-Brand-Guidelines.pdf) — source attribution requirements.
