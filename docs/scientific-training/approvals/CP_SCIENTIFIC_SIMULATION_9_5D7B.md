# Coach Peki – Simulation und Plausibilitätsprüfung Engine 2.0.0 (Phase 9.5d.7b)

Stand: 21.12.2026 · Grundlage: `main` `4355491` · **ausschliesslich synthetische Daten** · keine Produktionsdaten gelesen oder verändert.

> Diese Simulation ist eine technische Plausibilitätsprüfung. Sie ist **keine** sportwissenschaftliche oder medizinische
> Freigabe und belegt weder Wirksamkeit noch Sicherheit der Empfehlungen.

Zugehörige Dokumente: [Sportwissenschaftlicher Prüfkatalog](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md) ·
[Medizinischer Prüfkatalog](CP_SCIENTIFIC_MEDICAL_REVIEW.md) · [PO-Entscheide](CP_SCIENTIFIC_PO_DECISIONS.md) ·
[Pilotaktivierung](CP_SCIENTIFIC_PILOT_ACTIVATION.md).

## 1. Methode

- Engine 2.0.0 wird über den echten Serverkern berechnet (`handleScientificAction`: Vorschau → Bestätigung, Modus `pilot`,
  Grant und Opt-in nur in einer In-Memory-Testdatenbank), genau wie in `tests/tools/pekiScientificExamples.mjs`.
  Engine 1.1.0 wird mit `generatePekiPlan` (heutiger Produktionsstandard) aus denselben Profilen erzeugt.
- Stichtag Montag 2027-01-11, 08:00 Europe/Zurich. Synthetische Läufe: n Läufe pro Woche über k Wochen vor dem Stichtag,
  der letzte Lauf jeder Woche ist der lange Lauf (Parameter je Profil in Abschnitt 3).
- Wo nicht anders angegeben: aktueller Check-in «normal, keine Beschwerden» (sonst gilt `READINESS_UNKNOWN` und die
  Engine plant im Prüfhorizont keine neue fordernde Einheit).
- Für einen fairen Vergleich mit 1.1.0 tragen regelmässig trainierende Profile `recentConsistencyWeeks` (8, beim
  erfahrenen Marathonläufer 12). Ohne dieses Feld plant 1.1.0 keine Qualität (bekanntes 1.1.0-Verhalten, S1).
- Die bestehenden Prüfungen bleiben massgebend und werden hier nicht wiederholt: 400er-Matrix
  (`tests/pekiScientificMatrix.test.mjs`: 304 Pläne, 16 needsInput, 80 blockiert), Langzeitsimulationen (HM 10 Wochen
  positiv, 10 km negativ ab Woche 3, Marathon 20 Wochen), A-T01–A-T44, TR-01–TR-20, AD-01–AD-20 und die acht Beispielpläne
  in [PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md](../../PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md).
- Intensitätsverteilung = Anteil der geplanten Trainingszeit (ohne Wettkampf) in den Segmentzonen: locker (easy/walk),
  moderat (moderate, Steigerungen), intensiv (Schwelle, schnell aerob, Wettkampftempo).
- Long Runs: W07–W10 (und W21-X). Planminuten sind Laufzeit inklusive Ein- und Auslaufen. km-Angaben bei 2.0.0 sind die
  Obergrenze des angezeigten Distanzbands.
- Renntag: wo nicht «Rennen am Sonntag» steht, liegt der Renntag zu Beginn der Rennwoche; die Rennwoche enthält dann
  ausser dem Rennen keine Einheit (Spalte 0 min). Das Rennen selbst ist in den Wochenminuten nicht enthalten.

## 2. Überblick 1.1.0 vs. 2.0.0

| # | Profil | 1.1.0: Spitzenwoche km · längster Long Run km · Qualitätseinheiten | 2.0.0: Status · Basis · Spitzenwoche min · längster Long Run min (km) · Qualitätseinheiten · Verteilung locker/moderat/intensiv |
|---|---|---|---|
| P1 | Marathon, regelmässige Laufhistorie (ohne Fussball) | 76.2 · 29 · 18 | Plan · E · 245 · 110 (20.6) · 18 · 97.7 / 1.4 / 0.9 % |
| P1s | wie P1, Rennen am Sonntag | 78.5 · 29.8 · 17 | Plan · E · 245 · 110 (20.6) · 17 · 97.7 / 1.3 / 0.9 % |
| P2 | Marathon mit Fussball (Training Di/Do, Spiel Fr) | 62.5 · 23.7 · 0 | Plan · E · 75 · 0 (0) · 0 · 100 / 0 / 0 % |
| P2b | Marathon mit 1× Fussballtraining (Di), sonst wie P1 | 77.8 · 28.6 · 20 | Plan · E · 215 · 115 (21.6) · 0 · 100 / 0 / 0 % |
| P2c | wie P2b, Lauftage Mi/Do/Sa/So statt Mo/Mi/Fr/Sa | 77.8 · 28.6 · 20 | Plan · E · 225 · 115 (21.6) · 20 · 97.7 / 1.4 / 0.9 % |
| P2d | wie P2b, Lauftage Mo/Do/Sa (3 Tage) | 75.6 · 27.8 · 20 | Plan · E · 175 · 115 (21.6) · 20 · 97 / 1.9 / 1.1 % |
| P3 | Einsteiger 10 km, niedrige Belastungsbasis | 6.4 · 2.4 · 0 | Plan · I · 25 · 0 (0) · 0 · 100 / 0 / 0 % |
| P3b | Einsteiger Marathon, wenig Historie | 8.3 · 4.1 · 0 | Plan · E · 78 · 45 (7) · 16 · 92.6 / 4.2 / 3.2 % |
| P4 | Erfahrener Marathonläufer | 131.2 · 51.8 · 16 | Plan · X · 325 · 140 (29.2) · 16 · 98.3 / 1 / 0.7 % |
| P5 | Hohe Müdigkeit + leichte Beschwerden (HM) | 59 · 22.4 · 12 | Plan · E · 220 · 85 (16.1) · 11 · 96 / 0.2 / 3.8 % |
| P5b | Beschwerden beeinträchtigen das Laufen (HM) | 59 · 22.4 · 12 | **blocked** (`hold`) · Gründe RECOVERY_HOLD |
| P5c | Warnzeichen (Brustschmerz/Atemnot/Schwindel) (HM) | 59 · 22.4 · 12 | **blocked** (`stopEmergency`) · Gründe SAFETY_STOP |
| P5d | Ärztliches Laufverbot (HM) | 59 · 22.4 · 12 | **blocked** (`stopMedical`) · Gründe SAFETY_STOP |
| P6 | 5 km Einsteiger (Repo-Beispiel) | 8.5 · 4.3 · 0 | Plan · I · 55 · 30 (4.5) · 0 · 100 / 0 / 0 % |
| P7 | 10 km Freizeitläufer | 30.3 · 11.5 · 10 | Plan · E · 140 · 60 (11.1) · 10 · 94.8 / 0.8 / 4.4 % |
| P8 | Halbmarathon | 59 · 22.4 · 12 | Plan · E · 220 · 85 (16.1) · 12 · 95.9 / 0.4 / 3.6 % |
| P9 | Fehlende Daten (keine Läufe, keine Angaben) | 0 · 0 · 0 | **needsInput**, fehlt: runningBase, readiness · Gründe READINESS_UNKNOWN, HISTORY_PARTIAL, BASELINE_REQUIRED, PACE_REFERENCE_MISSING |
| P9b | Fehlende Daten mit normalem Check-in | 0 · 0 · 0 | Plan · I · 75 · 0 (0) · 0 · 100 / 0 / 0 % |
| P10 | Widerspruch: Selbstangabe 50 km/Woche, erfasst nur 2×20 min | 9.3 · 3.5 · 0 | Plan · I · 40 · 0 (0) · 0 · 100 / 0 / 0 % |

## 3. Repräsentative Beispielpläne (vollständiger Planverlauf)

### P1s – wie P1, Rennen am Sonntag

Profil (synthetisch): Ziel 42.195 km, Lauftage [1, 3, 5, 6] (0 = So, 1 = Mo …), Fussballtraining [], Angabe 40 km/Woche, längster Lauf 20 km, Erfahrung `experienced`, Konsistenz 8 Wochen, 32 synthetische Läufe, Check-in {"recovery": "normal", "complaints": "none"}.

2.0.0: Basisstufe **E** (Quelle combined), Gründe BASIS_OBSERVED, PACE_REFERENCE_MISSING. Verteilung locker/moderat/intensiv: 97.7 / 1.3 / 0.9 %.

| Woche | Phase | 2.0.0 min | Einheiten | Long Run min (km) | Qualität (Vorlage/Variante, Hauptarbeit min) | Vorlagen | Markierung | 1.1.0 km · Long km · Qualität |
|---|---|---|---|---|---|---|---|---|
| 1 | base | 195 | 3 | 110 (20.6) | W22/5 (5) | W22,W05,W09 | – | 44.1 · 19.7 · 1 |
| 2 | base | 245 | 4 | 110 (20.6) | W22/5 (5) | W05,W22,W05,W09 | – | 46.4 · 19.7 · 1 |
| 3 | base | 235 | 4 | 110 (20.6) | W11/4x15s (1) | W05,W11,W05,W09 | – | 48.9 · 19.7 · 1 |
| 4 | base | 195 | 4 | 85 (15.9) | W11/4x15s (1) | W05,W11,W05,W09 | Entlastung | 43.1 · 19.7 · 1 |
| 5 | base | 245 | 4 | 110 (20.6) | W22/5 (5) | W05,W22,W05,W09 | – | 53.9 · 20.5 · 1 |
| 6 | build | 245 | 4 | 110 (20.6) | W22/5 (5) | W05,W22,W05,W09 | – | 56.3 · 21.4 · 1 |
| 7 | build | 245 | 4 | 110 (20.6) | W22/5 (5) | W05,W22,W05,W09 | – | 58.7 · 22.3 · 1 |
| 8 | build | 193 | 4 | 85 (15.9) | W13/3x3 (9) | W05,W13,W05,W09 | Entlastung | 51.4 · 19.7 · 1 |
| 9 | build | 243 | 4 | 110 (20.6) | W13/3x3 (9) | W05,W13,W05,W09 | – | 63.8 · 21.7 · 1 |
| 10 | build | 245 | 4 | 110 (20.6) | W22/5 (5) | W05,W22,W05,W09 | – | 66.1 · 23.9 · 1 |
| 11 | build | 245 | 4 | 110 (20.6) | W22/5 (5) | W05,W22,W05,W09 | – | 68.6 · 26.1 · 1 |
| 12 | specific | 195 | 4 | 85 (15.9) | W22/5 (5) | W05,W22,W05,W09 | Entlastung | 59.8 · 22.7 · 1 |
| 13 | specific | 245 | 4 | 110 (20.6) | W22/5 (5) | W05,W22,W05,W09 | – | 73.5 · 25 · 1 |
| 14 | specific | 243 | 4 | 110 (20.6) | W13/3x3 (9) | W05,W13,W05,W09 | – | 76.1 · 27.5 · 1 |
| 15 | specific | 243 | 4 | 110 (20.6) | W13/3x3 (9) | W05,W13,W05,W09 | – | 78.5 · 29.8 · 1 |
| 16 | specific | 175 | 4 | 75 (14.1) | W22/5 (5) | W05,W22,W05,W08 | Taper | 61.3 · 23.3 · 1 |
| 17 | taper | 175 | 4 | 75 (14.1) | W11/4x15s (1) | W05,W11,W05,W08 | Taper | 48.6 · 19.7 · 1 |
| 18 | race | 120 | 4 | 0 (0) | – (0) | W05,W05,W05,W05 | Rennwoche | 0 · 0 · 0 |

### P2b – Marathon mit 1× Fussballtraining (Di), sonst wie P1

Profil (synthetisch): Ziel 42.195 km, Lauftage [1, 3, 5, 6] (0 = So, 1 = Mo …), Fussballtraining [2], Angabe 35 km/Woche, längster Lauf 21 km, Erfahrung `experienced`, Konsistenz 8 Wochen, 32 synthetische Läufe, Check-in {"recovery": "normal", "complaints": "none"}.

2.0.0: Basisstufe **E** (Quelle combined), Gründe BASIS_OBSERVED, PACE_REFERENCE_MISSING. Verteilung locker/moderat/intensiv: 100 / 0 / 0 %.

| Woche | Phase | 2.0.0 min | Einheiten | Long Run min (km) | Qualität (Vorlage/Variante, Hauptarbeit min) | Vorlagen | Markierung | 1.1.0 km · Long km · Qualität |
|---|---|---|---|---|---|---|---|---|
| 1 | base | 190 | 3 | 115 (21.6) | – (0) | W06,W05,W09 | – | 44.8 · 20.6 · 1 |
| 2 | base | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 46.8 · 20.6 · 1 |
| 3 | base | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 48.8 · 20.6 · 1 |
| 4 | base | 190 | 4 | 90 (16.9) | – (0) | W06,W06,W05,W09 | Entlastung | 42.5 · 20.6 · 1 |
| 5 | base | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 52.7 · 20.6 · 1 |
| 6 | base | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 54.6 · 20.7 · 1 |
| 7 | base | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 56.6 · 21.5 · 1 |
| 8 | build | 190 | 4 | 90 (16.9) | – (0) | W06,W06,W05,W09 | Entlastung | 49 · 20.6 · 1 |
| 9 | build | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 60.4 · 22.7 · 1 |
| 10 | build | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 62.4 · 23.7 · 1 |
| 11 | build | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 64.3 · 24.4 · 1 |
| 12 | build | 190 | 4 | 90 (16.9) | – (0) | W06,W06,W05,W09 | Entlastung | 55.6 · 21.1 · 1 |
| 13 | build | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 68.2 · 23.2 · 1 |
| 14 | specific | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 70.1 · 25.5 · 1 |
| 15 | specific | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 72 · 27.4 · 1 |
| 16 | specific | 190 | 4 | 90 (16.9) | – (0) | W06,W06,W05,W09 | Entlastung | 62.2 · 23.6 · 1 |
| 17 | specific | 215 | 4 | 115 (21.6) | – (0) | W06,W06,W05,W09 | – | 75.8 · 26 · 1 |
| 18 | specific | 180 | 4 | 80 (15) | – (0) | W06,W06,W05,W09 | Taper | 77.8 · 28.6 · 1 |
| 19 | taper | 180 | 4 | 80 (15) | – (0) | W06,W06,W05,W09 | Taper | 60.6 · 23.1 · 1 |
| 20 | taper | 180 | 4 | 80 (15) | – (0) | W06,W06,W05,W09 | Taper | 48.2 · 20.6 · 1 |
| 21 | race | 0 | 0 | 0 (0) | – (0) | – | Rennwoche | 0 · 0 · 0 |

### P2c – wie P2b, Lauftage Mi/Do/Sa/So statt Mo/Mi/Fr/Sa

Profil (synthetisch): Ziel 42.195 km, Lauftage [3, 4, 6, 0] (0 = So, 1 = Mo …), Fussballtraining [2], Angabe 35 km/Woche, längster Lauf 21 km, Erfahrung `experienced`, Konsistenz 8 Wochen, 32 synthetische Läufe, Check-in {"recovery": "normal", "complaints": "none"}.

2.0.0: Basisstufe **E** (Quelle combined), Gründe BASIS_OBSERVED, PACE_REFERENCE_MISSING. Verteilung locker/moderat/intensiv: 97.7 / 1.4 / 0.9 %.

| Woche | Phase | 2.0.0 min | Einheiten | Long Run min (km) | Qualität (Vorlage/Variante, Hauptarbeit min) | Vorlagen | Markierung | 1.1.0 km · Long km · Qualität |
|---|---|---|---|---|---|---|---|---|
| 1 | base | 225 | 4 | 115 (21.6) | W22/5 (5) | W06,W22,W05,W09 | – | 44.8 · 20.6 · 1 |
| 2 | base | 225 | 4 | 115 (21.6) | W22/5 (5) | W06,W22,W05,W09 | – | 46.8 · 20.6 · 1 |
| 3 | base | 215 | 4 | 115 (21.6) | W11/4x15s (1) | W06,W11,W05,W09 | – | 48.8 · 20.6 · 1 |
| 4 | base | 190 | 4 | 90 (16.9) | W11/4x15s (1) | W06,W11,W05,W09 | Entlastung | 42.5 · 20.6 · 1 |
| 5 | base | 225 | 4 | 115 (21.6) | W22/5 (5) | W06,W22,W05,W09 | – | 52.7 · 20.6 · 1 |
| 6 | base | 225 | 4 | 115 (21.6) | W22/5 (5) | W06,W22,W05,W09 | – | 54.6 · 20.7 · 1 |
| 7 | base | 215 | 4 | 115 (21.6) | W11/4x15s (1) | W06,W11,W05,W09 | – | 56.6 · 21.5 · 1 |
| 8 | build | 200 | 4 | 90 (16.9) | W22/5 (5) | W06,W22,W05,W09 | Entlastung | 49 · 20.6 · 1 |
| 9 | build | 225 | 4 | 115 (21.6) | W22/5 (5) | W06,W22,W05,W09 | – | 60.4 · 22.7 · 1 |
| 10 | build | 223 | 4 | 115 (21.6) | W13/3x3 (9) | W06,W13,W05,W09 | – | 62.4 · 23.7 · 1 |
| 11 | build | 223 | 4 | 115 (21.6) | W13/3x3 (9) | W06,W13,W05,W09 | – | 64.3 · 24.4 · 1 |
| 12 | build | 200 | 4 | 90 (16.9) | W22/5 (5) | W06,W22,W05,W09 | Entlastung | 55.6 · 21.1 · 1 |
| 13 | build | 225 | 4 | 115 (21.6) | W22/5 (5) | W06,W22,W05,W09 | – | 68.2 · 23.2 · 1 |
| 14 | specific | 225 | 4 | 115 (21.6) | W22/5 (5) | W06,W22,W05,W09 | – | 70.1 · 25.5 · 1 |
| 15 | specific | 225 | 4 | 115 (21.6) | W22/5 (5) | W06,W22,W05,W09 | – | 72 · 27.4 · 1 |
| 16 | specific | 198 | 4 | 90 (16.9) | W13/3x3 (9) | W06,W13,W05,W09 | Entlastung | 62.2 · 23.6 · 1 |
| 17 | specific | 223 | 4 | 115 (21.6) | W13/3x3 (9) | W06,W13,W05,W09 | – | 75.8 · 26 · 1 |
| 18 | specific | 180 | 4 | 80 (15) | W22/5 (5) | W06,W22,W05,W09 | Taper | 77.8 · 28.6 · 1 |
| 19 | taper | 180 | 4 | 80 (15) | W11/4x15s (1) | W06,W11,W05,W09 | Taper | 60.6 · 23.1 · 1 |
| 20 | taper | 155 | 4 | 80 (15) | W11/4x15s (1) | W06,W11,W09,W06 | Taper | 48.2 · 20.6 · 1 |
| 21 | race | 0 | 0 | 0 (0) | – (0) | – | Rennwoche | 0 · 0 · 0 |

### P2 – Marathon mit Fussball (Training Di/Do, Spiel Fr)

Profil (synthetisch): Ziel 42.195 km, Lauftage [1, 3, 6] (0 = So, 1 = Mo …), Fussballtraining [2, 4], Spiel [5], Angabe 38 km/Woche, längster Lauf 20 km, Erfahrung `experienced`, Konsistenz 8 Wochen, 18 synthetische Läufe, Check-in {"recovery": "normal", "complaints": "none"}.

2.0.0: Basisstufe **E** (Quelle combined), Gründe BASIS_OBSERVED, PACE_REFERENCE_MISSING. Verteilung locker/moderat/intensiv: 100 / 0 / 0 %.

| Woche | Phase | 2.0.0 min | Einheiten | Long Run min (km) | Qualität (Vorlage/Variante, Hauptarbeit min) | Vorlagen | Markierung | 1.1.0 km · Long km · Qualität |
|---|---|---|---|---|---|---|---|---|
| 1 | base | 50 | 2 | 0 (0) | – (0) | W06,W06 | – | 38.3 · 19.9 · 0 |
| 2 | base | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | – | 40 · 20 · 0 |
| 3 | base | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | – | 42 · 20 · 0 |
| 4 | build | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | Entlastung | 36.7 · 19.1 · 0 |
| 5 | build | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | – | 45.6 · 20 · 0 |
| 6 | build | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | – | 47.6 · 20 · 0 |
| 7 | build | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | – | 49.4 · 20 · 0 |
| 8 | build | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | Entlastung | 43 · 20 · 0 |
| 9 | build | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | – | 53 · 20.2 · 0 |
| 10 | specific | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | – | 54.9 · 20.9 · 0 |
| 11 | specific | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | – | 56.8 · 21.6 · 0 |
| 12 | specific | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | Entlastung | 49.2 · 20 · 0 |
| 13 | specific | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | – | 60.6 · 22 · 0 |
| 14 | specific | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | Taper | 62.5 · 23.7 · 0 |
| 15 | taper | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | Taper | 48.6 · 20 · 0 |
| 16 | taper | 75 | 3 | 0 (0) | – (0) | W06,W06,W06 | Taper | 38.6 · 20 · 0 |
| 17 | race | 0 | 0 | 0 (0) | – (0) | – | Rennwoche | 0 · 0 · 0 |

### P3 – Einsteiger 10 km, niedrige Belastungsbasis

Profil (synthetisch): Ziel 10 km, Lauftage [1, 3, 6] (0 = So, 1 = Mo …), Fussballtraining [], Angabe 6 km/Woche, längster Lauf 3 km, Erfahrung `beginner`, 8 synthetische Läufe, Check-in {"recovery": "normal", "complaints": "none"}.

2.0.0: Basisstufe **I** (Quelle combined), Gründe BASIS_OBSERVED, PACE_REFERENCE_MISSING. Verteilung locker/moderat/intensiv: 100 / 0 / 0 %.

| Woche | Phase | 2.0.0 min | Einheiten | Long Run min (km) | Qualität (Vorlage/Variante, Hauptarbeit min) | Vorlagen | Markierung | 1.1.0 km · Long km · Qualität |
|---|---|---|---|---|---|---|---|---|
| 1 | base | 25 | 1 | 0 (0) | – (0) | W04 | – | 6.1 · 2.1 · 0 |
| 2 | base | 25 | 1 | 0 (0) | – (0) | W04 | – | 6.1 · 2.1 · 0 |
| 3 | base | 25 | 1 | 0 (0) | – (0) | W04 | – | 6.1 · 2.1 · 0 |
| 4 | base | 25 | 1 | 0 (0) | – (0) | W04 | Entlastung | 5.8 · 1.8 · 0 |
| 5 | base | 25 | 1 | 0 (0) | – (0) | W04 | – | 6 · 2 · 0 |
| 6 | base | 25 | 1 | 0 (0) | – (0) | W04 | – | 6.2 · 2.2 · 0 |
| 7 | base | 25 | 1 | 0 (0) | – (0) | W04 | – | 6.3 · 2.3 · 0 |
| 8 | base | 25 | 1 | 0 (0) | – (0) | W04 | Entlastung | 5.9 · 1.9 · 0 |
| 9 | base | 25 | 1 | 0 (0) | – (0) | W04 | – | 6.1 · 2.1 · 0 |
| 10 | base | 25 | 1 | 0 (0) | – (0) | W04 | – | 6.3 · 2.3 · 0 |
| 11 | base | 25 | 1 | 0 (0) | – (0) | W04 | – | 6.4 · 2.4 · 0 |
| 12 | taper | 25 | 1 | 0 (0) | – (0) | W04 | Taper | 5.6 · 1.6 · 0 |
| 13 | race | 0 | 0 | 0 (0) | – (0) | – | Rennwoche | 0 · 0 · 0 |

### P3b – Einsteiger Marathon, wenig Historie

Profil (synthetisch): Ziel 42.195 km, Lauftage [1, 3, 6] (0 = So, 1 = Mo …), Fussballtraining [], Angabe 12 km/Woche, längster Lauf 7 km, Erfahrung `beginner`, 6 synthetische Läufe, Check-in {"recovery": "normal", "complaints": "none"}.

2.0.0: Basisstufe **E** (Quelle combined), Gründe HISTORY_PARTIAL, BASIS_OBSERVED, PACE_REFERENCE_MISSING. Verteilung locker/moderat/intensiv: 92.6 / 4.2 / 3.2 %.

| Woche | Phase | 2.0.0 min | Einheiten | Long Run min (km) | Qualität (Vorlage/Variante, Hauptarbeit min) | Vorlagen | Markierung | 1.1.0 km · Long km · Qualität |
|---|---|---|---|---|---|---|---|---|
| 1 | base | 75 | 2 | 40 (6.3) | W22/5 (5) | W22,W07 | – | 7 · 3 · 0 |
| 2 | base | 75 | 2 | 40 (6.3) | W22/5 (5) | W22,W07 | – | 7.1 · 3.1 · 0 |
| 3 | base | 70 | 2 | 45 (7) | W11/4x15s (1) | W11,W07 | – | 7.2 · 3.2 · 0 |
| 4 | build | 70 | 2 | 35 (5.5) | W22/5 (5) | W22,W07 | Entlastung | 6.7 · 2.7 · 0 |
| 5 | build | 75 | 2 | 40 (6.3) | W22/5 (5) | W22,W07 | – | 7 · 3 · 0 |
| 6 | build | 78 | 2 | 45 (7) | W13/3x3 (9) | W13,W07 | – | 7.3 · 3.3 · 0 |
| 7 | build | 78 | 2 | 45 (7) | W13/3x3 (9) | W13,W07 | – | 7.6 · 3.6 · 0 |
| 8 | build | 70 | 2 | 35 (5.5) | W22/5 (5) | W22,W07 | Entlastung | 7.1 · 3.1 · 0 |
| 9 | build | 75 | 2 | 40 (6.3) | W22/5 (5) | W22,W07 | – | 7.4 · 3.4 · 0 |
| 10 | specific | 75 | 2 | 40 (6.3) | W22/5 (5) | W22,W07 | – | 7.7 · 3.7 · 0 |
| 11 | specific | 75 | 2 | 40 (6.3) | W22/5 (5) | W22,W07 | – | 8 · 4 · 0 |
| 12 | specific | 68 | 2 | 35 (5.5) | W13/3x3 (9) | W13,W07 | Entlastung | 7.4 · 3.4 · 0 |
| 13 | specific | 78 | 2 | 45 (7) | W13/3x3 (9) | W13,W07 | – | 8.1 · 3.7 · 0 |
| 14 | specific | 65 | 2 | 30 (4.7) | W22/5 (5) | W22,W07 | Taper | 8.3 · 4.1 · 0 |
| 15 | taper | 55 | 2 | 30 (4.7) | W11/4x15s (1) | W11,W07 | Taper | 7.3 · 3.3 · 0 |
| 16 | taper | 55 | 2 | 30 (4.7) | W11/4x15s (1) | W11,W07 | Taper | 6.6 · 2.6 · 0 |
| 17 | race | 0 | 0 | 0 (0) | – (0) | – | Rennwoche | 0 · 0 · 0 |

### P4 – Erfahrener Marathonläufer

Profil (synthetisch): Ziel 42.195 km, Lauftage [1, 2, 4, 5, 6] (0 = So, 1 = Mo …), Fussballtraining [], Angabe 60 km/Woche, längster Lauf 28 km, Erfahrung `pro`, Konsistenz 12 Wochen, 30 synthetische Läufe, Check-in {"recovery": "normal", "complaints": "none"}.

2.0.0: Basisstufe **X** (Quelle combined), Gründe BASIS_OBSERVED, PACE_REFERENCE_MISSING. Verteilung locker/moderat/intensiv: 98.3 / 1 / 0.7 %.

| Woche | Phase | 2.0.0 min | Einheiten | Long Run min (km) | Qualität (Vorlage/Variante, Hauptarbeit min) | Vorlagen | Markierung | 1.1.0 km · Long km · Qualität |
|---|---|---|---|---|---|---|---|---|
| 1 | base | 275 | 4 | 140 (29.2) | W22/5 (5) | W22,W05,W05,W10 | – | 67.4 · 28.3 · 1 |
| 2 | base | 325 | 5 | 140 (29.2) | W22/5 (5) | W05,W22,W05,W05,W10 | – | 72.3 · 30.3 · 1 |
| 3 | base | 315 | 5 | 140 (29.2) | W11/4x15s (1) | W05,W11,W05,W05,W10 | – | 77.2 · 32.4 · 1 |
| 4 | build | 285 | 5 | 110 (22.9) | W22/5 (5) | W05,W22,W05,W05,W10 | Entlastung | 68.9 · 28.9 · 1 |
| 5 | build | 325 | 5 | 140 (29.2) | W22/5 (5) | W05,W22,W05,W05,W10 | – | 87 · 31.8 · 1 |
| 6 | build | 323 | 5 | 140 (29.2) | W13/3x3 (9) | W05,W13,W05,W05,W10 | – | 91.8 · 35 · 1 |
| 7 | build | 323 | 5 | 140 (29.2) | W13/3x3 (9) | W05,W13,W05,W05,W10 | – | 96.7 · 38.5 · 1 |
| 8 | build | 285 | 5 | 110 (22.9) | W22/5 (5) | W05,W22,W05,W05,W10 | Entlastung | 85.4 · 35.9 · 1 |
| 9 | build | 325 | 5 | 140 (29.2) | W22/5 (5) | W05,W22,W05,W05,W10 | – | 106.6 · 39.5 · 1 |
| 10 | specific | 325 | 5 | 140 (29.2) | W22/5 (5) | W05,W22,W05,W05,W10 | – | 111.6 · 43.5 · 1 |
| 11 | specific | 325 | 5 | 140 (29.2) | W22/5 (5) | W05,W22,W05,W05,W10 | – | 116.4 · 47.9 · 1 |
| 12 | specific | 288 | 5 | 110 (22.9) | W13/3x3 (9) | W05,W13,W05,W05,W10 | Entlastung | 102 · 42.8 · 1 |
| 13 | specific | 323 | 5 | 140 (29.2) | W13/3x3 (9) | W05,W13,W05,W05,W10 | – | 126.2 · 47.1 · 1 |
| 14 | specific | 260 | 5 | 100 (20.8) | W22/5 (5) | W05,W22,W05,W05,W09 | Taper | 131.2 · 51.8 · 1 |
| 15 | taper | 260 | 5 | 100 (20.8) | W11/4x15s (1) | W05,W11,W05,W05,W09 | Taper | 102.3 · 43 · 1 |
| 16 | taper | 260 | 5 | 100 (20.8) | W11/4x15s (1) | W05,W11,W05,W05,W09 | Taper | 81.3 · 34.2 · 1 |
| 17 | race | 0 | 0 | 0 (0) | – (0) | – | Rennwoche | 0 · 0 · 0 |

### P5 – Hohe Müdigkeit + leichte Beschwerden (HM)

Profil (synthetisch): Ziel 21.0975 km, Lauftage [1, 3, 5, 6] (0 = So, 1 = Mo …), Fussballtraining [], Angabe 32 km/Woche, längster Lauf 15 km, Erfahrung `experienced`, Konsistenz 8 Wochen, 24 synthetische Läufe, Check-in {"recovery": "very_tired", "complaints": "mild"}.

2.0.0: Basisstufe **E** (Quelle combined), Gründe RECOVERY_REDUCE, BASIS_OBSERVED, PACE_REFERENCE_MISSING. Verteilung locker/moderat/intensiv: 96 / 0.2 / 3.8 %.

| Woche | Phase | 2.0.0 min | Einheiten | Long Run min (km) | Qualität (Vorlage/Variante, Hauptarbeit min) | Vorlagen | Markierung | 1.1.0 km · Long km · Qualität |
|---|---|---|---|---|---|---|---|---|
| 1 | base | 60 | 3 | 0 (0) | – (0) | W04,W04,W04 | – | 40.1 · 15.5 · 1 |
| 2 | base | 220 | 4 | 85 (16.1) | W22/5 (5) | W22,W05,W05,W09 | – | 42 · 16 · 1 |
| 3 | build | 218 | 4 | 85 (16.1) | W13/3x3 (9) | W13,W05,W05,W09 | – | 43.9 · 16.7 · 1 |
| 4 | build | 173 | 4 | 65 (12.3) | W13/3x3 (9) | W13,W05,W05,W08 | Entlastung | 38.4 · 15.5 · 1 |
| 5 | build | 213 | 4 | 85 (16.1) | W12/8 (8) | W12,W05,W05,W09 | – | 47.6 · 17.1 · 1 |
| 6 | build | 213 | 4 | 85 (16.1) | W12/8 (8) | W12,W05,W05,W09 | – | 49.5 · 18.8 · 1 |
| 7 | build | 218 | 4 | 85 (16.1) | W13/3x3 (9) | W13,W05,W05,W09 | – | 51.4 · 19.5 · 1 |
| 8 | specific | 173 | 4 | 65 (12.3) | W13/3x3 (9) | W13,W05,W05,W08 | Entlastung | 44.7 · 17 · 1 |
| 9 | specific | 218 | 4 | 85 (16.1) | W13/3x3 (9) | W13,W05,W05,W09 | – | 55.1 · 18.7 · 1 |
| 10 | specific | 213 | 4 | 85 (16.1) | W12/8 (8) | W12,W05,W05,W09 | – | 57 · 20.6 · 1 |
| 11 | specific | 128 | 4 | 50 (9.5) | W12/8 (8) | W12,W04,W04,W08 | Taper | 59 · 22.4 · 1 |
| 12 | taper | 128 | 4 | 50 (9.5) | W13/2x3 (6) | W13,W04,W04,W08 | Taper | 40.1 · 15.5 · 1 |
| 13 | race | 0 | 0 | 0 (0) | – (0) | – | Rennwoche | 0 · 0 · 0 |

Blockierte Profile (P5b, P5c, P5d) und fehlende Daten (P9) erzeugen keinen Plan; siehe Überblick.


## 4. Befunde für die Fachprüfung

Die Befunde sind Beobachtungen, keine Bewertungen. Sie werden im
[sportwissenschaftlichen Katalog, Abschnitt K](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md) als F1–F8 zur Prüfung vorgelegt.

| ID | Beobachtung (Profil) | 1.1.0 zum Vergleich | Bezug |
|---|---|---|---|
| F1 | Marathon + 1 × Fussball Di, Lauftage Mo/Mi/Fr/Sa: 0 Qualitätseinheiten in 21 Wochen (P2b). Mit Lauftagen Mi/Do/Sa/So (P2c) oder Mo/Do/Sa (P2d): je 20 | 20 Qualitätseinheiten in allen Varianten | SW-09, SW-23, PO-D1 |
| F2 | Marathon, regelmässige Historie (P1/P1s): Woche flach 245 min, Long Run flach 110 min (≈ 20,6 km); Wachstum nur über bestätigte Plan-Checks | 44 → 76 km/Woche, Long Run bis 29 km | SW-07, SW-21, PO-D12 |
| F3 | Einsteiger 10 km mit beobachteten 2 × 20–25 min/Woche (P3): Plan 1 × 25 min/Woche | ≈ 6 km/Woche in 3 Einheiten | SW-19, SW-21 |
| F4 | «Einsteiger»-Marathon mit 3 Wochen × 2 Läufen (P3b): Stufe E, Long Run höchstens 45 min / 7 km, 16 Qualitätseinheiten, kein Hinweis `RACE_PREPARATION_GAP` | 8 km/Woche, 0 Qualität | SW-08, SW-13, SW-25, PO-D2 |
| F5 | Verteilung über alle Pläne 92,6–100 % locker; fordernde Hauptarbeit 1–9 min pro Woche | 1 Qualitätseinheit pro Woche (km-basiert) | SW-05, SW-07 |
| F6 | Marathon mit Renntag Montag: die letzte −50-%-Stufe greift nur in der Rennwoche | – | SW-12 |
| F7 | Marathon + Fussball Di/Do + Spiel Fr (P2): 16 Wochen nur 3 × 25 min Erholungslauf, kein Long Run, keine Qualität | 38 → 62 km/Woche, Long Run ≈ 20–24 km, 0 Qualität | SW-09, PO-D1 |
| F8 | Sehr müde + leichte Beschwerden (P5): Woche 1 nur 3 × 20 min (W04), ab Woche 2 vorläufig normal; vor jeder fordernden Einheit ist ein neuer Check-in nötig | keine Reaktion auf den Check-in | SW-26, MED-04 |

Ursachen und Lösungsvarianten zu F1, F2, F4 und F7: [Konzept Phase 9.5d.8](CP_SCIENTIFIC_9_5D8_CONCEPT.md).

Weitere Beobachtungen ohne eigenen Befund:

- Erfahrener Marathonläufer (P4): Stufe X, flach 325 min/Woche, Long Run 140 min (≈ 29 km). 1.1.0 plante bis 131 km/Woche
  und 51,8 km Long Run (bekannter 1.1.0-Mangel aus S1).
- Fehlende Daten (P9) → `needsInput`; mit normalem Check-in (P9b) → Stufe I mit Geh-Lauf-Wechsel W02 (75 min/Woche).
- Widersprüchliche Angaben (P10: Selbstangabe 50 km, beobachtet 2 × 20 min) → die Beobachtung gilt (Stufe I,
  40 min/Woche) und `RACE_PREPARATION_GAP` wird gemeldet.
- Beschwerden mit Laufbeeinträchtigung, Warnzeichen und ärztliches Laufverbot (P5b–P5d) erzeugen keinen Plan.

## 5. Grenzen der Simulation

- Nur synthetische, gleichförmige Historien; reale Daten sind unregelmässiger (Pausen, GPS-Fehler, Mischsport).
- Ein Plan zeigt nur die Erstplanung. Wachstum, Rückstufungen und Ausfälle entstehen erst über Plan-Checks und sind
  in den bestehenden Langzeitsimulationen (Tests «longitudinal» in `tests/pekiScientificMatrix.test.mjs`) abgebildet, nicht hier.
- Die Simulation prüft, ob die Engine ihre eigenen Regeln einhält. Ob die Regeln richtig sind, entscheiden die
  Fachprüfungen.
- Die Werkzeuge der Simulation sind nicht Teil des Repositorys; sie verwenden ausschliesslich
  `tests/tools/pekiScientificExamples.mjs` und `generatePekiPlan` und können jederzeit neu erzeugt werden.
