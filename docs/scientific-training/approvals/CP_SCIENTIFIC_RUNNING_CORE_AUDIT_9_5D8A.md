# Coach Peki – Architektur- und Running-Core-Audit (Phase 9.5d.8a, vorbereitet)

Stand: 21.12.2026 · Grundlage: `main` `4355491`, Engine `2.0.0` · **Analyse, keine Umsetzung.** Keine Regel, kein Parameter und
kein Code ist geändert. Alle Profile sind synthetisch.

Anlass: PO-Entscheid **D18 «Running First»** vom 21.12.2026 ([PO-Entscheide](CP_SCIENTIFIC_PO_DECISIONS.md)). Coach Peki ist
primär eine Laufcoaching-App. Fussball darf keine Voraussetzung der Planerstellung sein und wird nicht standardmässig
berücksichtigt. Multisport-Planung kommt in ein späteres, optionales Modul.

Zugehörig: [Roadmap 9.5d.8](CP_SCIENTIFIC_9_5D8_CONCEPT.md) · [Sportwissenschaft](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md) ·
[Simulation 9.5d.7b](CP_SCIENTIFIC_SIMULATION_9_5D7B.md) · [Pilotaktivierung](CP_SCIENTIFIC_PILOT_ACTIVATION.md).

## 0. Implementierungsstand vor diesem Audit

Nach dem vorherigen Auftrag wurde **keine Implementierung begonnen**. Geprüft am 21.12.2026:

- Es gibt keinen Branch für 9.5d.8.
- Es gibt keine Codeänderung gegenüber `main` ausserhalb von `docs/scientific-training/approvals/`.
- Offen ist nur der Dokumentations-PR #74.

Es ist also nichts zu verwerfen oder weiterzuführen.

## 1. Architektur-Audit: Abhängigkeit von Fussball

### 1.1 Module mit direktem Fussballbezug

| Modul | Fussballbezug | Art | Bewertung |
|---|---|---|---|
| `shared/domain/peki/pekiEngine.ts` (Typ `PekiProfile`) | `footballDays: number[]` ist **Pflichtfeld**; `footballMatchDays` und `otherSportDays` sind optional | Datenmodell | **Kopplung:** Ein reines Laufprofil muss ein leeres Fussballfeld mitführen |
| `shared/domain/peki/scientific/server.ts` (`sanitizeProfile`) | `footballDays` steht in der Liste der Pflichtfelder | API | **Kopplung, belegt:** Ein Profil **ohne** `footballDays` wird mit `invalid_profile` abgelehnt; mit `footballDays: []` entsteht ein Plan |
| `shared/domain/peki/scientific/calendar.ts` | übersetzt Fussball und andere Sportarten in Termine mit Lastklasse (`externalEventsOn`): Spiel → `high`, Training → `unknown`, andere Sportart → `unknown`; dazu Nachbartag-Sperre und Erholungslauf-Erkennung | B + C vermischt | Die Lastklassen sind allgemein, die **Eingabe** ist sportartspezifisch |
| `shared/domain/peki/scientific/planner.ts` | nutzt nur die allgemeinen Funktionen aus `calendar.ts`:<br>– Sporttage werden aus den Lauftagen entfernt (`isSportDay`);<br>– `CONGESTED_CALENDAR`;<br>– Nachbartag-Sperre;<br>– Erholungsläufe W06 neben Fremdbelastung | B | Kein direkter Zugriff auf Fussballfelder, sauber über `calendar.ts` |
| `shared/domain/peki/scientific/adapt.ts` | Plan-Check prüft Fremdbelastung über `externalEventsOn` | B | wie `planner.ts` |
| `shared/domain/peki/scientific/revision.ts` | setzt für eine Prüfung die Fussballfelder ausdrücklich auf leer (nur Kollisionen mit behaltenen Einheiten) | B | korrekt |
| `planDocument.ts` und SQL `peki_scientific_document_errors` | prüfen `footballDays`, `footballMatchDays` und `otherSportDays` als optionale Tageslisten | Validierung | keine Pflicht, keine Logik |
| `src/features/peki/PekiPage.tsx` | Fussballtage-Auswahl ist im Planformular **immer sichtbar**; das leere Profil setzt `footballDays: []` | UI | Fussball wirkt wie ein Standardbestandteil der Planung |
| Engine 1.1.0 (`pekiEngine.ts`) | eigene Fussballlogik | Altbestand | nicht Gegenstand von 2.1 |

### 1.2 Standardwerte

- **Ohne angegebene Termine berücksichtigt die Engine keinen Fussball.** `externalEventsOn` liefert dann nur das Rennen.
  Die zehn Läuferprofile unten laufen alle ohne Fussball- oder Sportbezug.
- Es gibt **keinen** versteckten Standardwert, der Fussball ohne Angabe annimmt. Die einzige Kopplung ist das
  Pflichtfeld `footballDays` in Typ und API.
- Die Wochenhülle, die Long-Run-Deckel, die Taperwerte und die Phasen sind sportartunabhängig.

### 1.3 Regeln, die unabhängig von anderen Sportarten funktionieren

Diese Module enthalten keinen Bezug zu anderen Sportarten:

- Einstufung U/I/R/E/X und Datenqualität (`observation.ts`);
- Pace (`assessPace`);
- Vorlagen W01–W24 (`library.ts`);
- Phasenkalender, Entlastung und Taper;
- Long-Run-Deckel, Qualitätsauswahl und Dosisgrenzen;
- Sicherheit (`safety.ts`);
- Wachstumsregeln im Plan-Check.

### 1.4 Trennung Kernplanung ↔ Belastungsanpassung

- Die Trennung ist **weitgehend vorhanden**: `planner.ts` und `adapt.ts` kennen nur Lastklassen und Termine, keine
  Sportarten.
- Die Vermischung liegt an zwei Stellen:
  1. `calendar.ts` erzeugt die Termine direkt aus Fussballfeldern. Es fehlt eine neutrale Eingabe «bekannte zusätzliche
     Belastung».
  2. Das Datenmodell, die API und die UI behandeln Fussball als Pflicht- bzw. Standardbestandteil.

### 1.5 Zielarchitektur und Abbildung

| Ebene | Inhalt | Heutige Module | Änderung (später, 9.5d.8b/c) |
|---|---|---|---|
| **A Running Core** | Ziel, Historie, Niveau und Basis, Lauftage, Umfang, Einheitentypen, Intensitäten, Long Run, Progression, Periodisierung, Entlastung, Taper, Plan-Check | `observation.ts`, `library.ts`, `planner.ts` (ohne Kalenderteil), `adapt.ts` (Wachstum), `revision.ts`, `config.ts` | keine Fremdsportfelder; Kalenderprüfung nur über die Schnittstelle aus B |
| **B Sicherheit und Erholung** | Beschwerden und Ermüdung, Erholung zwischen fordernden Einheiten, **bekannte zusätzliche Belastungen (generisch)**, Datenqualität, Stoppregeln | `safety.ts`, Teile von `calendar.ts` (`hardDayConflict`, `followsHardDay`), Lastsignale in `adapt.ts` | neutrale Eingabe `additionalLoads: { day, load }[]`; `calendar.ts` liest nur noch diese Eingabe |
| **C Multisport (Backlog)** | Fussball, Kraft, Rad, Schwimmen usw. mit sportartspezifischer Belastungsbewertung | heute: Fussball-Felder plus `otherSportDays` | Adapter, der Sporttermine in B-Belastungen übersetzt; **zurückgestellt** |

### 1.6 Kompatibler Übergang für bestehende Fussballdaten

1. **Nichts wird gelöscht oder umgeschrieben.** Die Profilfelder `footballDays`, `footballMatchDays` und
   `otherSportDays` bleiben im gespeicherten Plan unverändert.
2. **Bekannte Belastungen werden nicht ignoriert.** Ein kleiner Übergangsadapter liest vorhandene Fussball- und
   Sportangaben und übergibt sie als **generische zusätzliche Belastung** an Ebene B:
   - Spiel → «hoch»;
   - Training und andere Sportart → «unbekannt, konservativ».

   Das entspricht der heutigen Sicherheitsbehandlung. Die Sicherheitswirkung bleibt also identisch.
3. **Running First in der Eingabe:**
   - `footballDays` wird optional (Standard: keine zusätzlichen Belastungen).
   - Das Planformular zeigt die Laufangaben zuerst. «Weitere regelmässige Belastungen (optional)» ist eingeklappt und
     allgemein formuliert, ohne den Fussball hervorzuheben.
4. **Transparenz:** Beeinflusst eine zusätzliche Belastung den Plan, nennt die Vorschau das ausdrücklich. Beispiel:
   «Am Mittwoch kein Long Run, weil am Dienstag eine zusätzliche Belastung eingetragen ist.»
5. **Keine automatische Planumstellung:** Bestehende 2.0.0-Pläne bleiben, wie sie sind. Ein Umstieg auf 2.1.0 geschieht
   nur über Vorschau und Bestätigung.
6. **Migration:** Optionale Felder und neue Grundcodes brauchen nach heutigem Stand keine SQL-Migration (§2 im
   Roadmap-Dokument). Neue Vorlagen oder andere Deckel bräuchten eine.

## 2. Running Core: Soll-Ist-Befunde

«Soll» beschreibt die Erwartung aus S4/S5 und der Coaching-Praxis. Diese Erwartung muss die Fachperson bestätigen; sie
ist **keine Freigabe**.

| ID | Prüfpunkt | Ist (Code, Simulation) | Soll (zu bestätigen) | Priorität |
|---|---|---|---|---|
| RC-01 | Progression Wochenumfang und Long Run | Alle Pläne sind flach: Long Run erste Woche = Maximum, Wochenumfang erste Woche ≈ Spitze. Auch 26 Wochen Vorbereitung (R8-26W) ändern nichts. Wachstum entsteht nur über bestätigte Plan-Checks: Long Run +5 min, Qualität. Die Achsen Easy-Volumen und Frequenz aus S4 §5.4 fehlen, die Wochenbasis wird nie neu berechnet (`adapt.ts`, `revision.ts`) | sichtbare, kleine, bestätigungspflichtige Progression; längere Vorbereitung erlaubt einen höheren Zielkorridor | **hoch** |
| RC-02 | Zielzeit | `goalTimeMinutes` wird validiert, aber von der Scientific Engine **nicht verwendet**. «Marathon 4:00» und «ohne Zielzeit» ergeben identische Pläne (R9, R9-NOGOAL) | Zielzeit mindestens für den Zielcheck (realistisch / ambitioniert / unrealistisch) nutzen; Dosis nicht aus der Zielzeit ableiten | **hoch** |
| RC-03 | Wettkampftempo | Wettkampftempo nur mit einem Ergebnis **über dieselbe Distanz** aus den letzten 56 Tagen. HM- oder 10-km-Ergebnisse gelten für Marathon bzw. HM nicht. Alle HM/M-Profile: `PACE_REFERENCE_MISSING`, keine W20/W21 | Fachfrage: Darf ein aktuelles Ergebnis über eine andere Distanz (z. B. HM für M) mit Sicherheitsabschlag als Referenz dienen? Welches Alter ist zulässig? | **hoch** |
| RC-04 | Verteilung der Trainingsarten | 5 km/10 km: Intervalle 3, Schwelle bis 4, Wettkampftempo nur mit Referenz. Marathon: vor allem W22-Progression (5 min moderat) und Steigerungen, Schwelle 4 in 19 Wochen, keine Intervalle. Insgesamt 92–98 % locker; die fordernde Hauptarbeit beträgt nur 1–9 min pro Woche | zielspezifische Qualität (HM/M: Schwelle und Marathontempo in der spezifischen Phase), bei kleiner Dosis | hoch |
| RC-05 | Zielcheck und Warnungen | Ein Hinweis entsteht nur bei Zeitmangel (R8-10W, R5-8W). Ohne Hinweis bleiben ein erster Marathon mit 45-min-Long-Run (R7-LOW) und ein HM mit 55-min-Long-Run (R5) | Kapazitätsprüfung mit Ampel; bei «nicht ausreichend» ein Aufbauplan ohne Wettkampfanspruch (PO-D2 C) | **hoch** |
| RC-06 | Einsteiger | Ein 5-km-Einsteiger mit beobachteten 2 × 20–25 min erhält **1 × 25 min pro Woche** (R1). Ursache: Die Einführungseinheit (25 min) passt nur einmal in die Wochenhülle (1,05 × 45 min). Ein 10-km-«Einsteiger» mit 3 × 30–40 min wird Stufe E und erhält Intervalle (R3) | Häufigkeit erhalten (2–3 kurze Einheiten), Dauer statt Häufigkeit kürzen; Intervalle für Einsteiger erst nach einer Einführung | hoch |
| RC-07 | Verfügbare Lauftage | Mehr Lauftage bringen keinen zusätzlichen Umfang (R8-5T: 240 min wie mit 4 Tagen), sondern verteilen ihn nur. 3 Tage: 190 min, Long Run unverändert | so beabsichtigt (Budget); Frequenz als bestätigte Wachstumsachse ergänzen | mittel |
| RC-08 | Tatsächlich absolvierte Aktivitäten | Die Basis stammt aus beobachteten Läufen (Median 28 Tage, D30). Selbstangaben gelten nur als Zeitbudget (R8-SELF: `BASIS_SELF_REPORTED`). 3 Wochen Historie wirken wie 8 (R8-H3, nur `HISTORY_PARTIAL`) | kurze Historie vorsichtiger behandeln (z. B. kein Wettkampftempo, Hinweis) | mittel |
| RC-09 | Entlastung und Taper | jede 4. Belastungswoche −20 %; Taper je Ziel (5 km/10 km 7 Tage, HM 10 Tage, M 17 Tage) | fachlich zu bestätigen (SW-10, SW-12) | niedrig |
| RC-10 | Ermüdung, Beschwerden, verpasste Einheiten | sehr müde → 7 Tage nur 20-min-Läufe (R8-TIRED); Beschwerden → hold; verpasste Einheiten werden nicht nachgeholt (AD-Tests) | beibehalten; MED-Prüfung | niedrig |
| RC-11 | Fehlende und widersprüchliche Daten | keine Daten → `needsInput`; Widerspruch → die Beobachtung gilt, mit Hinweis (Simulation 9.5d.7b, P9/P10) | beibehalten | niedrig |
| RC-12 | Erklärbarkeit | Gründe auf Wochenebene sind in der UI nicht sichtbar; fehlende Einheiten bleiben unerklärt | Erklärkarte je Woche | hoch |

## 3. Simulation: zehn Läuferprofile und Varianten

**Methode:**
- Gerechnet wird mit dem echten Serverkern wie in der Simulation 9.5d.7b. Alle Profile sind synthetisch, **ohne Fussball
  und ohne andere Sportarten**. Stichtag ist 2027-01-11, der Check-in «normal».
- Die km-Werte sind geschätzt: Minuten geteilt durch die beobachtete lockere Pace. Qualitätseinheiten sind darin etwas
  unterschätzt.
- Zum Vergleich steht 1.1.0, die heutige Produktions-Engine, die km plant.

**Zielzeiten:** Sie sind im Profil hinterlegt, haben aber keinen Einfluss (RC-02). Leistungsangaben sind
Selbstangaben als `race_best`.

**Was die Plan-Erstellung nicht zeigt:** Wachstum über Plan-Checks, verpasste Einheiten und negative Rückmeldungen. Diese
decken die Langzeittests ab (`tests/pekiScientificMatrix.test.mjs`, «longitudinal»).

### 3.1 Überblick

| # | Profil | Stufe | Wochen | Läufe/Woche | Woche min (≈ km) erste → Spitze | Long Run min (≈ km) erste → max | Qualität im Plan | locker/moderat/intensiv % | Entlastung (Wo.) | Taper (Wo.) | Hinweise | 1.1.0: km Spitze · Long km · Qualität |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R1 | 5-km-Einsteiger | I | 11 | 1–1 | 25 (3) → 25 (3) | 0 → 0 (0) | – | 100 / 0 / 0 | 4, 8 | 10, 11 | keine WK-Pace | 6 · 2.2 · 0 |
| R2 | Ambitionierter 5-km-Läufer (5 km 22:00 vor 4 Wochen) | E | 11 | 3–4 | 145 (27) → 185 (35) | 60 → 60 (11.3) | Intervalle 3, WK-Tempo 2, Progression 2, Steigerungen 3 | 97.4 / 0.8 / 1.8 | 4, 8 | 10, 11 | – | 41 · 15 · 10 |
| R3 | 10-km-Einsteiger | E | 13 | 2–3 | 75 (11) → 100 (14) | 40 → 40 (5.7) | Schwelle 4, Intervalle 3, Progression 2, Steigerungen 3 | 94.1 / 1.2 / 4.7 | 4, 8 | 12, 13 | keine WK-Pace | 17 · 5.7 · 0 |
| R4 | Erfahrener 10-km-Läufer (10 km 45:00 vor 5 Wochen) | E | 13 | 4–5 | 205 (39) → 255 (49) | 70 → 70 (13.4) | Schwelle 4, Intervalle 3, Progression 2, Steigerungen 3 | 97.7 / 0.5 / 1.8 | 4, 8 | 12, 13 | – | 67 · 25.2 · 12 |
| R5 | Halbmarathon-Einsteiger | E | 17 | 2–3 | 90 (14) → 125 (19) | 55 → 55 (8.3) | Schwelle 9, Progression 4, Steigerungen 3 | 94.3 / 1.3 / 4.4 | 4, 8, 12 | 15, 16, 17 | keine WK-Pace | 25 · 8.5 · 0 |
| R6 | Halbmarathon unter 2 h (Ziel 1:55, 10 km 52:00) | E | 15 | 3–4 | 175 (29) → 210 (35) | 90 → 90 (15.1) | Schwelle 9, Progression 2, Steigerungen 3 | 96.5 / 0.5 / 3 | 4, 8, 12 | 13, 14, 15 | keine WK-Pace | 53 · 20.3 · 14 |
| R7 | Erster Marathon | E | 21 | 3–4 | 175 (28) → 210 (33) | 90 → 90 (14.2) | Schwelle 4, Progression 11, Steigerungen 5 | 97.5 / 1.6 / 0.9 | 4, 8, 12, 16 | 18, 19, 20, 21 | keine WK-Pace | 59 · 21.7 · 20 |
| R8 | Marathon Ziel 4:30 (HM 2:05) | E | 19 | 3–4 | 190 (30) → 240 (38) | 105 → 105 (16.8) | Schwelle 4, Progression 10, Steigerungen 4 | 97.7 / 1.4 / 0.9 | 4, 8, 12 | 16, 17, 18, 19 | keine WK-Pace | 66 · 25.3 · 18 |
| R9 | Marathon Ziel 4:00 (HM 1:52) | E | 19 | 3–4 | 205 (36) → 255 (44) | 120 → 120 (20.9) | Schwelle 4, Progression 10, Steigerungen 4 | 97.9 / 1.3 / 0.9 | 4, 8, 12 | 16, 17, 18, 19 | keine WK-Pace | 85 · 32.3 · 18 |
| R10 | Erfahrener Marathonläufer (HM 1:38) | X | 17 | 4–5 | 260 (49) → 310 (58) | 150 → 150 (28.1) | Schwelle 4, Progression 9, Steigerungen 3 | 98.2 / 1 / 0.8 | 4, 8, 12 | 14, 15, 16, 17 | keine WK-Pace | 135 · 48.3 · 16 |
| R8-3T | R8 mit 3 Lauftagen (Mo/Mi/Sa) | E | 19 | 2–3 | 140 (22) → 190 (30) | 105 → 105 (16.8) | Schwelle 4, Progression 10, Steigerungen 4 | 97.1 / 1.7 / 1.1 | 4, 8, 12 | 16, 17, 18, 19 | keine WK-Pace | 65 · 24.6 · 18 |
| R8-5T | R8 mit 5 Lauftagen (Mo/Di/Do/Fr/So) | E | 19 | 4–5 | 240 (38) → 240 (38) | 105 → 105 (16.8) | Schwelle 4, Progression 10, Steigerungen 4 | 97.7 / 1.4 / 0.9 | 4, 8, 12 | 16, 17, 18, 19 | keine WK-Pace | 67 · 25.5 · 18 |
| R8-10W | R8 mit 10 Wochen Vorbereitung | E | 11 | 3–4 | 190 (30) → 240 (38) | 105 → 105 (16.8) | Schwelle 5, Progression 5 | 96.9 / 1.2 / 1.9 | 4 | 8, 9, 10, 11 | RACE_PREPARATION_GAP, keine WK-Pace | 59 · 20.3 · 10 |
| R8-26W | R8 mit 26 Wochen Vorbereitung | E | 27 | 3–4 | 190 (30) → 240 (38) | 105 → 105 (16.8) | Schwelle 4, Progression 14, Steigerungen 8 | 98 / 1.4 / 0.6 | 4, 8, 12, 16, 20 | 24, 25, 26, 27 | keine WK-Pace | 67 · 25.5 · 26 |
| R8-H3 | R8 mit nur 3 Wochen Historie | E | 19 | 3–4 | 190 (30) → 240 (38) | 105 → 105 (16.8) | Schwelle 4, Progression 10, Steigerungen 4 | 97.7 / 1.4 / 0.9 | 4, 8, 12 | 16, 17, 18, 19 | HISTORY_PARTIAL, keine WK-Pace | 33 · 16.8 · 18 |
| R8-SELF | R8 ohne erfasste Läufe (nur Selbstangabe) | E | 19 | 3–4 | 190 (27) → 210 (30) | 105 → 105 (15) | Schwelle 4, Progression 10, Steigerungen 4 | 97.4 / 1.6 / 1 | 4, 8, 12 | 16, 17, 18, 19 | HISTORY_PARTIAL, BASIS_SELF_REPORTED, keine WK-Pace | 61 · 23 · 18 |
| R9-NOGOAL | R9 ohne Zielzeit | E | 19 | 3–4 | 205 (36) → 255 (44) | 120 → 120 (20.9) | Schwelle 4, Progression 10, Steigerungen 4 | 97.9 / 1.3 / 0.9 | 4, 8, 12 | 16, 17, 18, 19 | keine WK-Pace | 85 · 32.3 · 18 |
| R7-LOW | Erster Marathon mit kleiner Basis (2 × 30/45 min) | E | 21 | 2–2 | 75 (11) → 78 (12) | 40 → 45 (6.8) | Schwelle 4, Progression 11, Steigerungen 5 | 93.2 / 4.2 / 2.5 | 4, 8, 12, 16 | 18, 19, 20, 21 | keine WK-Pace | 11 · 5.5 · 0 |
| R5-8W | HM-Einsteiger mit 8 Wochen Vorbereitung | E | 9 | 2–3 | 88 (13) → 123 (19) | 55 → 55 (8.3) | Schwelle 8 | 91.7 / 0 / 8.3 | 4 | 7, 8, 9 | RACE_PREPARATION_GAP, keine WK-Pace | 22 · 8.3 · 0 |
| R8-TIRED | R8, Check-in sehr müde | E | 19 | 3–4 | 60 (10) → 240 (38) | 105 → 105 (16.8) | Schwelle 4, Progression 9, Steigerungen 4 | 97.7 / 1.3 / 1 | 4, 8, 12 | 16, 17, 18, 19 | RECOVERY_REDUCE, keine WK-Pace | 66 · 25.3 · 18 |

**Legende:**
- Qualität: Schwelle (W12–W14), Intervalle (W15–W17), Wettkampftempo (W18–W21), Progression (W22/W23),
  Steigerungen (W11).
- «keine WK-Pace» bedeutet `PACE_REFERENCE_MISSING`, also kein Wettkampftempo möglich.
- Die erste Woche ist teilweise angebrochen.

### 3.2 Wochenverläufe ausgewählter Profile

#### R2 – Ambitionierter 5-km-Läufer (5 km 22:00 vor 4 Wochen)

| Woche | Phase | min | ≈ km | Läufe | Long Run min | Qualität | Markierung |
|---|---|---|---|---|---|---|---|
| 1 | base | 145 | 27 | 3 | 60 | W22 |  |
| 2 | base | 185 | 35 | 4 | 60 | W22 |  |
| 3 | base | 185 | 35 | 4 | 60 | W11 |  |
| 4 | base | 145 | 27 | 4 | 45 | W11 | Entlastung |
| 5 | build | 181 | 34 | 4 | 60 | W15 |  |
| 6 | build | 181 | 34 | 4 | 60 | W15 |  |
| 7 | build | 184 | 35 | 4 | 60 | W16 |  |
| 8 | specific | 144 | 27 | 4 | 45 | W18 | Entlastung |
| 9 | specific | 184 | 35 | 4 | 60 | W18 |  |
| 10 | taper | 125 | 23 | 4 | 40 | W11 | Taper |
| 11 | race | 0 | 0 | 0 | – | – | Taper |

#### R6 – Halbmarathon unter 2 h (Ziel 1:55, 10 km 52:00)

| Woche | Phase | min | ≈ km | Läufe | Long Run min | Qualität | Markierung |
|---|---|---|---|---|---|---|---|
| 1 | base | 175 | 29 | 3 | 90 | W22 |  |
| 2 | base | 210 | 35 | 4 | 90 | W22 |  |
| 3 | base | 210 | 35 | 4 | 90 | W11 |  |
| 4 | base | 165 | 28 | 4 | 70 | W11 | Entlastung |
| 5 | build | 208 | 35 | 4 | 90 | W13 |  |
| 6 | build | 208 | 35 | 4 | 90 | W13 |  |
| 7 | build | 208 | 35 | 4 | 90 | W12 |  |
| 8 | build | 168 | 28 | 4 | 70 | W12 | Entlastung |
| 9 | build | 208 | 35 | 4 | 90 | W13 |  |
| 10 | specific | 208 | 35 | 4 | 90 | W13 |  |
| 11 | specific | 208 | 35 | 4 | 90 | W13 |  |
| 12 | specific | 168 | 28 | 4 | 70 | W12 | Entlastung |
| 13 | specific | 123 | 21 | 4 | 50 | W12 | Taper |
| 14 | taper | 125 | 21 | 4 | 50 | W11 | Taper |
| 15 | race | 0 | 0 | 0 | – | – | Taper |

#### R8 – Marathon Ziel 4:30 (HM 2:05)

| Woche | Phase | min | ≈ km | Läufe | Long Run min | Qualität | Markierung |
|---|---|---|---|---|---|---|---|
| 1 | base | 190 | 30 | 3 | 105 | W22 |  |
| 2 | base | 240 | 38 | 4 | 105 | W22 |  |
| 3 | base | 230 | 37 | 4 | 105 | W11 |  |
| 4 | base | 190 | 30 | 4 | 80 | W11 | Entlastung |
| 5 | base | 240 | 38 | 4 | 105 | W22 |  |
| 6 | build | 240 | 38 | 4 | 105 | W22 |  |
| 7 | build | 240 | 38 | 4 | 105 | W22 |  |
| 8 | build | 188 | 30 | 4 | 80 | W13 | Entlastung |
| 9 | build | 238 | 38 | 4 | 105 | W13 |  |
| 10 | build | 240 | 38 | 4 | 105 | W22 |  |
| 11 | build | 240 | 38 | 4 | 105 | W22 |  |
| 12 | specific | 190 | 30 | 4 | 80 | W22 | Entlastung |
| 13 | specific | 240 | 38 | 4 | 105 | W22 |  |
| 14 | specific | 238 | 38 | 4 | 105 | W13 |  |
| 15 | specific | 238 | 38 | 4 | 105 | W13 |  |
| 16 | specific | 170 | 27 | 4 | 75 | W22 | Taper |
| 17 | taper | 170 | 27 | 4 | 75 | W11 | Taper |
| 18 | taper | 170 | 27 | 4 | 75 | W11 | Taper |
| 19 | race | 0 | 0 | 0 | – | – | Taper |

#### R7-LOW – Erster Marathon mit kleiner Basis (2 × 30/45 min)

| Woche | Phase | min | ≈ km | Läufe | Long Run min | Qualität | Markierung |
|---|---|---|---|---|---|---|---|
| 1 | base | 75 | 11 | 2 | 40 | W22 |  |
| 2 | base | 75 | 11 | 2 | 40 | W22 |  |
| 3 | base | 70 | 10 | 2 | 45 | W11 |  |
| 4 | base | 60 | 9 | 2 | 35 | W11 | Entlastung |
| 5 | base | 75 | 11 | 2 | 40 | W22 |  |
| 6 | base | 75 | 11 | 2 | 40 | W22 |  |
| 7 | base | 70 | 10 | 2 | 45 | W11 |  |
| 8 | build | 70 | 11 | 2 | 35 | W22 | Entlastung |
| 9 | build | 75 | 11 | 2 | 40 | W22 |  |
| 10 | build | 78 | 12 | 2 | 45 | W13 |  |
| 11 | build | 78 | 12 | 2 | 45 | W13 |  |
| 12 | build | 70 | 11 | 2 | 35 | W22 | Entlastung |
| 13 | build | 75 | 11 | 2 | 40 | W22 |  |
| 14 | specific | 75 | 11 | 2 | 40 | W22 |  |
| 15 | specific | 75 | 11 | 2 | 40 | W22 |  |
| 16 | specific | 68 | 10 | 2 | 35 | W13 | Entlastung |
| 17 | specific | 78 | 12 | 2 | 45 | W13 |  |
| 18 | specific | 65 | 10 | 2 | 30 | W22 | Taper |
| 19 | taper | 55 | 8 | 2 | 30 | W11 | Taper |
| 20 | taper | 55 | 8 | 2 | 30 | W11 | Taper |
| 21 | race | 0 | 0 | 0 | – | – | Taper |

### 3.3 Kernaussagen

1. **Running Core funktioniert ohne Fussball** technisch vollständig. Jeder Plan hat Entlastung, Taper,
   Sicherheitsgrenzen und konservative Long Runs.
2. **Flache Planung** bei allen Distanzen. Wochenumfang und Long Run steigen im Plan nie. Eine längere Vorbereitung
   bringt keinen höheren Korridor (R8 18 Wochen und R8-26W 26 Wochen: beide 240 min/Woche, Long Run 105 min).
3. **1.1.0 im Vergleich:**
   - 1.1.0 steigert stark, beim erfahrenen Marathonläufer bis 135 km/Woche und 48 km Long Run. Das war bereits in S1
     als unsicher bewertet.
   - 2.0.0 steigert gar nicht.
   - Das Soll liegt dazwischen: eine kontrollierte, bestätigte Progression.
4. **Zielzeit ohne Wirkung,** und **Wettkampftempo für HM und Marathon praktisch nie,** weil dafür ein Ergebnis über
   dieselbe Distanz aus den letzten 56 Tagen nötig ist.
5. **Fehlende Warnungen:**
   - R5: HM mit 55-min-Long-Run;
   - R7-LOW: Marathon mit 45-min-Long-Run.

   Gewarnt wird nur bei Zeitmangel (R8-10W, R5-8W).
6. **Einsteiger:** Beim 5-km-Einsteiger halbiert sich die Häufigkeit (1 statt 2 Läufe). Ein selbsterklärter
   10-km-Einsteiger mit regelmässiger Historie erhält Intervalle.
7. **Marathon-Qualität:** fast nur 5-min-Progressionsläufe und Steigerungen; Schwelle nur 4 Mal in 19 Wochen.
