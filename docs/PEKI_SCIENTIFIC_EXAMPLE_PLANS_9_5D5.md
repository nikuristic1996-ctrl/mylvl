# PEKI – synthetische Beispielpläne Legacy vs. 2.0.0 (Phase 9.5d.5, Stand Running Only)

> **Nur synthetische Daten.** Alle Profile und Aktivitäten sind erfunden; keine Produktionsdaten. Erzeugt mit
> `node --experimental-strip-types tests/tools/pekiScientificExamples.mjs` (fester Stichtag 2027-01-11, Europe/Zurich).
> 2.0.0 wird über den echten Serverkern (`handleScientificAction`, Vorschau → Bestätigung) berechnet und strukturell geprüft.
> Die Pläne sind **technische Beispiele**, keine fachlich/medizinisch freigegebenen Trainingsempfehlungen.
> Running Only (cp-ro-1): Fussball- und andere Sporttage sind historische Felder und beeinflussen keinen Plan mehr.

## 5 km, Einsteiger (`5k-beginner`)

Profil: Ziel 5 km am 2027-03-08, 8 km/Woche angegeben, längster Lauf 4 km, Erfahrung `beginner`, Lauftage [1,3,6], Fussball []. Synthetische Aktivitäten: 12 Einträge (letzte 38 Tage).

**Legacy (Produktionsstandard):** 9 Wochen, Engine 1.3.0.

| Woche | Einheiten | km (geplant) | Long Run (km) | Typen |
|---|---|---|---|---|
| 1 | 3 | 8.1 | 4.1 | easy, easy, long |
| 2 | 3 | 8.2 | 4.2 | easy, easy, long |
| 3 | 3 | 8.2 | 4.2 | easy, easy, long |
| 4 | 3 | 7.6 | 3.6 | easy, easy, long |
| 5 | 3 | 8.2 | 4 | easy, easy, long |
| 6 | 3 | 8.3 | 4.3 | easy, easy, long |

**2.0.0 (Serverpilot):** 9 Wochen, Policy `pilot`, strukturelle Prüfung: bestanden. Gründe: READINESS_UNKNOWN, BASIS_OBSERVED, PACE_REFERENCE_MISSING, RACE_PREPARATION_GAP.

| Woche | Einheiten | Minuten | Long Run (min) | Vorlagen (W-Katalog) |
|---|---|---|---|---|
| 1 | 2 | 50 | 0 | W04, W04 |
| 2 | 2 | 55 | 30 | W04, W07 |
| 3 | 2 | 55 | 30 | W04, W07 |
| 4 | 2 | 40 | 0 | W04, W04 |
| 5 | 2 | 55 | 30 | W04, W07 |
| 6 | 2 | 55 | 30 | W04, W07 |

Erste Einheiten (Struktur, CP-RPE, Pace-Band, Begründung):

- 2027-01-13 W04 25: 25 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 15′ RPE 2–3 · cooldown 5′ RPE 1–2; 6:41–7:15 min/km (observed_easy); Gründe –
- 2027-01-16 W04 25: 25 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 15′ RPE 2–3 · cooldown 5′ RPE 1–2; 6:41–7:15 min/km (observed_easy); Gründe –
- 2027-01-18 W04 25: 25 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 15′ RPE 2–3 · cooldown 5′ RPE 1–2; 6:41–7:15 min/km (observed_easy); Gründe PROVISIONAL
- 2027-01-23 W07 30: 30 min, Belastung demanding, Qualität 0 min; warmup 5′ RPE 1–2 · easy 20′ RPE 2–3 · cooldown 5′ RPE 1–2; 6:41–7:15 min/km (observed_easy); Gründe PROVISIONAL

## 10 km, Freizeitläufer (`10k-recreational`)

Profil: Ziel 10 km am 2027-03-22, 22 km/Woche angegeben, längster Lauf 10 km, Erfahrung `experienced`, Lauftage [1,3,5,6], Fussball []. Synthetische Aktivitäten: 18 Einträge (letzte 40 Tage).

**Legacy (Produktionsstandard):** 11 Wochen, Engine 1.3.0.

| Woche | Einheiten | km (geplant) | Long Run (km) | Typen |
|---|---|---|---|---|
| 1 | 4 | 24.7 | 10.6 | easy, easy, easy, long |
| 2 | 4 | 25.3 | 10.6 | easy, easy, easy, long |
| 3 | 4 | 25.9 | 10.6 | easy, easy, easy, long |
| 4 | 4 | 22 | 10.6 | easy, easy, easy, long |
| 5 | 4 | 26.8 | 10.6 | easy, easy, easy, long |
| 6 | 4 | 27.4 | 10.6 | easy, easy, easy, long |

**2.0.0 (Serverpilot):** 11 Wochen, Policy `pilot`, strukturelle Prüfung: bestanden. Gründe: READINESS_UNKNOWN, BASIS_OBSERVED, PACE_REFERENCE_MISSING.

| Woche | Einheiten | Minuten | Long Run (min) | Vorlagen (W-Katalog) |
|---|---|---|---|---|
| 1 | 3 | 140 | 0 | W05, W05, W05 |
| 2 | 4 | 140 | 60 | W22, W04, W04, W08 |
| 3 | 4 | 138 | 60 | W13, W04, W04, W08 |
| 4 | 3 | 108 | 45 | W13, W05, W07 |
| 5 | 4 | 136 | 60 | W15, W04, W04, W08 |
| 6 | 4 | 136 | 60 | W15, W04, W04, W08 |

Erste Einheiten (Struktur, CP-RPE, Pace-Band, Begründung):

- 2027-01-13 W05 45: 45 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 35′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:24–5:52 min/km (observed_easy); Gründe –
- 2027-01-15 W05 45: 45 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 35′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:24–5:52 min/km (observed_easy); Gründe –
- 2027-01-16 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:24–5:52 min/km (observed_easy); Gründe –
- 2027-01-18 W22 5: 35 min, Belastung demanding, Qualität 5 min; warmup 5′ RPE 1–2 · easy 20′ RPE 2–3 · work 5′ RPE 4–5 · cooldown 5′ RPE 1–2; kein Pace-Band (RPE-gesteuert); Gründe QUALITY_INTRO_ELIGIBLE, PROVISIONAL

## Halbmarathon (`hm`)

Profil: Ziel 21.0975 km am 2027-04-05, 32 km/Woche angegeben, längster Lauf 15 km, Erfahrung `experienced`, Lauftage [1,3,5,6], Fussball []. Synthetische Aktivitäten: 24 Einträge (letzte 42 Tage).

**Legacy (Produktionsstandard):** 13 Wochen, Engine 1.3.0.

| Woche | Einheiten | km (geplant) | Long Run (km) | Typen |
|---|---|---|---|---|
| 1 | 4 | 40.1 | 15.5 | easy, easy, easy, long |
| 2 | 4 | 41.6 | 15.8 | easy, easy, easy, long |
| 3 | 4 | 43 | 16.3 | easy, easy, easy, long |
| 4 | 4 | 37.1 | 15.5 | easy, easy, easy, long |
| 5 | 4 | 45.6 | 17.1 | easy, easy, easy, long |
| 6 | 4 | 47 | 17.9 | easy, easy, easy, long |

**2.0.0 (Serverpilot):** 13 Wochen, Policy `pilot`, strukturelle Prüfung: bestanden. Gründe: READINESS_UNKNOWN, BASIS_OBSERVED, PACE_REFERENCE_MISSING.

| Woche | Einheiten | Minuten | Long Run (min) | Vorlagen (W-Katalog) |
|---|---|---|---|---|
| 1 | 3 | 150 | 0 | W05, W05, W05 |
| 2 | 4 | 220 | 85 | W22, W05, W05, W09 |
| 3 | 4 | 218 | 85 | W13, W05, W05, W09 |
| 4 | 4 | 173 | 65 | W13, W05, W05, W08 |
| 5 | 4 | 213 | 85 | W12, W05, W05, W09 |
| 6 | 4 | 213 | 85 | W12, W05, W05, W09 |

Erste Einheiten (Struktur, CP-RPE, Pace-Band, Begründung):

- 2027-01-13 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:16–5:42 min/km (observed_easy); Gründe –
- 2027-01-15 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:16–5:42 min/km (observed_easy); Gründe –
- 2027-01-16 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:16–5:42 min/km (observed_easy); Gründe –
- 2027-01-18 W22 5: 35 min, Belastung demanding, Qualität 5 min; warmup 5′ RPE 1–2 · easy 20′ RPE 2–3 · work 5′ RPE 4–5 · cooldown 5′ RPE 1–2; kein Pace-Band (RPE-gesteuert); Gründe QUALITY_INTRO_ELIGIBLE, PROVISIONAL

## Marathon mit wenig Trainingshistorie (`marathon-low-history`)

Profil: Ziel 42.195 km am 2027-05-03, 12 km/Woche angegeben, längster Lauf 7 km, Erfahrung `beginner`, Lauftage [1,3,6], Fussball []. Synthetische Aktivitäten: 6 Einträge (letzte 17 Tage).

**Legacy (Produktionsstandard):** 17 Wochen, Engine 1.3.0.

| Woche | Einheiten | km (geplant) | Long Run (km) | Typen |
|---|---|---|---|---|
| 1 | 3 | 7 | 3 | easy, easy, long |
| 2 | 3 | 7.1 | 3.1 | easy, easy, long |
| 3 | 3 | 7.2 | 3.2 | easy, easy, long |
| 4 | 3 | 6.7 | 2.7 | easy, easy, long |
| 5 | 3 | 7 | 3 | easy, easy, long |
| 6 | 3 | 7.3 | 3.3 | easy, easy, long |

**2.0.0 (Serverpilot):** 17 Wochen, Policy `pilot`, strukturelle Prüfung: bestanden. Gründe: READINESS_UNKNOWN, HISTORY_PARTIAL, BASIS_OBSERVED, PACE_REFERENCE_MISSING.

| Woche | Einheiten | Minuten | Long Run (min) | Vorlagen (W-Katalog) |
|---|---|---|---|---|
| 1 | 2 | 75 | 0 | W05, W05 |
| 2 | 2 | 75 | 40 | W22, W07 |
| 3 | 2 | 70 | 45 | W11, W07 |
| 4 | 2 | 70 | 35 | W22, W07 |
| 5 | 2 | 75 | 40 | W22, W07 |
| 6 | 2 | 78 | 45 | W13, W07 |

Erste Einheiten (Struktur, CP-RPE, Pace-Band, Begründung):

- 2027-01-13 W05 35: 35 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 25′ RPE 2–3 · cooldown 5′ RPE 1–2; 6:23–6:55 min/km (observed_easy); Gründe –
- 2027-01-16 W05 40: 40 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 30′ RPE 2–3 · cooldown 5′ RPE 1–2; 6:23–6:55 min/km (observed_easy); Gründe –
- 2027-01-18 W22 5: 35 min, Belastung demanding, Qualität 5 min; warmup 5′ RPE 1–2 · easy 20′ RPE 2–3 · work 5′ RPE 4–5 · cooldown 5′ RPE 1–2; kein Pace-Band (RPE-gesteuert); Gründe QUALITY_INTRO_ELIGIBLE, PROVISIONAL
- 2027-01-23 W07 40: 40 min, Belastung demanding, Qualität 0 min; warmup 5′ RPE 1–2 · easy 30′ RPE 2–3 · cooldown 5′ RPE 1–2; 6:23–6:55 min/km (observed_easy); Gründe LONG_RUN_CAP, WEEK_BUDGET_REVIEW, PROVISIONAL

## Erfahrener Marathonläufer (`marathon-experienced`)

Profil: Ziel 42.195 km am 2027-05-03, 60 km/Woche angegeben, längster Lauf 28 km, Erfahrung `pro`, Lauftage [1,2,4,5,6], Fussball []. Synthetische Aktivitäten: 30 Einträge (letzte 44 Tage).

**Legacy (Produktionsstandard):** 17 Wochen, Engine 1.3.0.

| Woche | Einheiten | km (geplant) | Long Run (km) | Typen |
|---|---|---|---|---|
| 1 | 4 | 67.3 | 28.3 | easy, easy, easy, long |
| 2 | 4 | 70.8 | 29.7 | easy, easy, easy, long |
| 3 | 4 | 74 | 31.1 | easy, easy, easy, long |
| 4 | 4 | 65.2 | 28 | easy, easy, easy, long |
| 5 | 4 | 80.9 | 30.8 | easy, easy, easy, long |
| 6 | 4 | 84.3 | 33.9 | easy, easy, easy, long |

**2.0.0 (Serverpilot):** 17 Wochen, Policy `pilot`, strukturelle Prüfung: bestanden. Gründe: READINESS_UNKNOWN, BASIS_OBSERVED, PACE_REFERENCE_MISSING.

| Woche | Einheiten | Minuten | Long Run (min) | Vorlagen (W-Katalog) |
|---|---|---|---|---|
| 1 | 4 | 200 | 0 | W05, W05, W05, W05 |
| 2 | 5 | 280 | 120 | W22, W06, W05, W05, W09 |
| 3 | 5 | 270 | 120 | W11, W06, W05, W05, W09 |
| 4 | 5 | 255 | 95 | W22, W06, W05, W05, W09 |
| 5 | 5 | 280 | 120 | W22, W06, W05, W05, W09 |
| 6 | 5 | 278 | 120 | W13, W06, W05, W05, W09 |

Erste Einheiten (Struktur, CP-RPE, Pace-Band, Begründung):

- 2027-01-12 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 4:48–5:12 min/km (observed_easy); Gründe –
- 2027-01-14 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 4:48–5:12 min/km (observed_easy); Gründe –
- 2027-01-15 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 4:48–5:12 min/km (observed_easy); Gründe –
- 2027-01-16 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 4:48–5:12 min/km (observed_easy); Gründe –

## Marathon mit historischen Fussballfeldern (Running Only: nicht planungswirksam) (`marathon-football`)

Profil: Ziel 42.195 km am 2027-05-03, 38 km/Woche angegeben, längster Lauf 20 km, Erfahrung `experienced`, Lauftage [1,3,6], Fussball [2,4], Matchtag [5]. Synthetische Aktivitäten: 18 Einträge (letzte 40 Tage).

**Legacy (Produktionsstandard):** 17 Wochen, Engine 1.3.0.

| Woche | Einheiten | km (geplant) | Long Run (km) | Typen |
|---|---|---|---|---|
| 1 | 3 | 38.3 | 19.9 | easy, easy, long |
| 2 | 3 | 39.8 | 20 | easy, easy, long |
| 3 | 3 | 41.2 | 20 | easy, easy, long |
| 4 | 3 | 35.9 | 18.7 | easy, easy, long |
| 5 | 3 | 44.4 | 20 | easy, easy, long |
| 6 | 3 | 46 | 20 | easy, easy, long |

**2.0.0 (Serverpilot):** 17 Wochen, Policy `pilot`, strukturelle Prüfung: bestanden. Gründe: READINESS_UNKNOWN, BASIS_OBSERVED, PACE_REFERENCE_MISSING.

| Woche | Einheiten | Minuten | Long Run (min) | Vorlagen (W-Katalog) |
|---|---|---|---|---|
| 1 | 2 | 100 | 0 | W05, W05 |
| 2 | 3 | 195 | 110 | W22, W05, W09 |
| 3 | 3 | 185 | 110 | W11, W05, W09 |
| 4 | 3 | 165 | 85 | W22, W05, W09 |
| 5 | 3 | 195 | 110 | W22, W05, W09 |
| 6 | 3 | 193 | 110 | W13, W05, W09 |

Erste Einheiten (Struktur, CP-RPE, Pace-Band, Begründung):

- 2027-01-13 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:17–5:43 min/km (observed_easy); Gründe –
- 2027-01-16 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:17–5:43 min/km (observed_easy); Gründe –
- 2027-01-18 W22 5: 35 min, Belastung demanding, Qualität 5 min; warmup 5′ RPE 1–2 · easy 20′ RPE 2–3 · work 5′ RPE 4–5 · cooldown 5′ RPE 1–2; kein Pace-Band (RPE-gesteuert); Gründe QUALITY_INTRO_ELIGIBLE, PROVISIONAL
- 2027-01-20 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:17–5:43 min/km (observed_easy); Gründe PROVISIONAL

## Hohe Müdigkeit / Beschwerden (Halbmarathon) (`fatigue-complaints`)

Profil: Ziel 21.0975 km am 2027-04-05, 32 km/Woche angegeben, längster Lauf 15 km, Erfahrung `experienced`, Lauftage [1,3,5,6], Fussball [], Check-in {"recovery":"very_tired","complaints":"mild"}. Synthetische Aktivitäten: 24 Einträge (letzte 42 Tage).

**Legacy (Produktionsstandard):** 13 Wochen, Engine 1.3.0.

| Woche | Einheiten | km (geplant) | Long Run (km) | Typen |
|---|---|---|---|---|
| 1 | 4 | 40.1 | 15.5 | easy, easy, easy, long |
| 2 | 4 | 41.6 | 15.8 | easy, easy, easy, long |
| 3 | 4 | 43 | 16.3 | easy, easy, easy, long |
| 4 | 4 | 37.1 | 15.5 | easy, easy, easy, long |
| 5 | 4 | 45.6 | 17.1 | easy, easy, easy, long |
| 6 | 4 | 47 | 17.9 | easy, easy, easy, long |

**2.0.0 (Serverpilot):** 13 Wochen, Policy `pilot`, strukturelle Prüfung: bestanden. Gründe: RECOVERY_REDUCE, BASIS_OBSERVED, PACE_REFERENCE_MISSING.

| Woche | Einheiten | Minuten | Long Run (min) | Vorlagen (W-Katalog) |
|---|---|---|---|---|
| 1 | 3 | 60 | 0 | W04, W04, W04 |
| 2 | 4 | 220 | 85 | W22, W05, W05, W09 |
| 3 | 4 | 218 | 85 | W13, W05, W05, W09 |
| 4 | 4 | 173 | 65 | W13, W05, W05, W08 |
| 5 | 4 | 213 | 85 | W12, W05, W05, W09 |
| 6 | 4 | 213 | 85 | W12, W05, W05, W09 |

Erste Einheiten (Struktur, CP-RPE, Pace-Band, Begründung):

- 2027-01-13 W04 20: 20 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 10′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:16–5:42 min/km (observed_easy); Gründe RECOVERY_REDUCE
- 2027-01-15 W04 20: 20 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 10′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:16–5:42 min/km (observed_easy); Gründe RECOVERY_REDUCE
- 2027-01-16 W04 20: 20 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 10′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:16–5:42 min/km (observed_easy); Gründe RECOVERY_REDUCE
- 2027-01-18 W22 5: 35 min, Belastung demanding, Qualität 5 min; warmup 5′ RPE 1–2 · easy 20′ RPE 2–3 · work 5′ RPE 4–5 · cooldown 5′ RPE 1–2; kein Pace-Band (RPE-gesteuert); Gründe QUALITY_INTRO_ELIGIBLE, PROVISIONAL

## Synthetisches PO-Marathonprofil (keine echten Daten) (`po-marathon-synthetic`)

Profil: Ziel 42.195 km am 2027-05-31, 35 km/Woche angegeben, längster Lauf 21 km, Erfahrung `experienced`, Lauftage [1,3,5,6], Fussball [2]. Synthetische Aktivitäten: 30 Einträge (davon 6 manuelle Doppelerfassungen von Garmin-Läufen, die nur einmal zählen dürfen) (letzte 42 Tage).

**Legacy (Produktionsstandard):** 21 Wochen, Engine 1.3.0.

| Woche | Einheiten | km (geplant) | Long Run (km) | Typen |
|---|---|---|---|---|
| 1 | 4 | 44.9 | 20.6 | easy, easy, easy, long |
| 2 | 4 | 46.4 | 20.6 | easy, easy, easy, long |
| 3 | 4 | 47.9 | 20.6 | easy, easy, easy, long |
| 4 | 4 | 41.6 | 20.6 | easy, easy, easy, long |
| 5 | 4 | 50.9 | 20.6 | easy, easy, easy, long |
| 6 | 4 | 52.4 | 20.6 | easy, easy, easy, long |

**2.0.0 (Serverpilot):** 21 Wochen, Policy `pilot`, strukturelle Prüfung: bestanden. Gründe: READINESS_UNKNOWN, DUPLICATE_UNRESOLVED, BASIS_OBSERVED, PACE_REFERENCE_MISSING.

| Woche | Einheiten | Minuten | Long Run (min) | Vorlagen (W-Katalog) |
|---|---|---|---|---|
| 1 | 3 | 150 | 0 | W05, W05, W05 |
| 2 | 4 | 250 | 115 | W22, W05, W05, W09 |
| 3 | 4 | 240 | 115 | W11, W05, W05, W09 |
| 4 | 4 | 200 | 90 | W11, W05, W05, W09 |
| 5 | 4 | 250 | 115 | W22, W05, W05, W09 |
| 6 | 4 | 250 | 115 | W22, W05, W05, W09 |

Erste Einheiten (Struktur, CP-RPE, Pace-Band, Begründung):

- 2027-01-13 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:20–5:46 min/km (observed_easy); Gründe –
- 2027-01-15 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:20–5:46 min/km (observed_easy); Gründe –
- 2027-01-16 W05 50: 50 min, Belastung low, Qualität 0 min; warmup 5′ RPE 1–2 · easy 40′ RPE 2–3 · cooldown 5′ RPE 1–2; 5:20–5:46 min/km (observed_easy); Gründe –
- 2027-01-18 W22 5: 35 min, Belastung demanding, Qualität 5 min; warmup 5′ RPE 1–2 · easy 20′ RPE 2–3 · work 5′ RPE 4–5 · cooldown 5′ RPE 1–2; kein Pace-Band (RPE-gesteuert); Gründe QUALITY_INTRO_ELIGIBLE, PROVISIONAL

