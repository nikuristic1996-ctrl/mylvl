# Coach Peki – Entscheidungsvorlage Paket 1 «Realistische Trainingsplanung»

Stand: 23.12.2026 · Produktion `main` = `fad2f8c` (Running Only, B-2, B-3, B-4, B-5, F6 live) · Scientific-Modus **off**
Status: **Entscheidungsvorlage, keine Freigabe.** Es gibt keine Implementierung und keine Planänderung, und keine Foundation wird aktiviert. PR #74 bleibt unverändert.
Grundlagen: `CP_SCIENTIFIC_9_5D8B3_DECISION_DRAFT.md` (alle 13 Bausteine), `CP_SCIENTIFIC_9_5D8B3_PACKAGE_A.md` (A1–A7), `CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md` §7 (Q1–Q20), SW-/MED-Kataloge aus PR #74.
Kennzeichnung: **[E]** Evidenz · **[K]** Fachkonsens · **[S]** Sicherheitsheuristik · **[P]** Produktheuristik · **[MED]** medizinische Frage.

---

## 0. Pakete im Überblick

| Paket | Bausteine | Reihenfolge |
|---|---|---|
| **P1 Realistische Trainingsplanung** | goal_capacity_check, build_up_plan, goal_time_check, short_history, progression_corridor, deload_and_taper | **jetzt entscheiden** |
| P2 Individuelle Trainingsbasis | beginner_plan, basis_rebasing | nach P1 (nutzt short_history) |
| P3 Adaptive Progression | long_run_progression, weekly_volume_progression, frequency_adjustment | nach P1 (nutzt progression_corridor; B-4 ist bereits live) |
| P4 Leistungsoptimierung | pace_from_reference, race_specific_quality | zuletzt (nutzt goal_time_check) |

**Grundsatz für P1:** Alle Schwellen beziehen sich auf die **individuelle beobachtete Basis** (4 Kalenderwochen, B-3). Die Zielmindestwerte (HM/M) sind **Bereitschaftsschwellen für ein Rennen**. Sie sind **keine** Wochenlimits für alle Läufer. Paket 1 erhöht keine Belastung: Es bewertet, zeigt an und warnt. Eine Steigerung gibt es weiterhin nur über die bestehende bestätigte Progression (B-4, +5 min).

---

## 1. Quellenprüfung (23.12.2026)

**Zugriff eingeschränkt:** PubMed, PMC und Frontiers sind vom Container aus gesperrt. Volltexte konnten deshalb **nicht** gelesen werden. Geprüft wurde über Websuche gegen Abstracts und Repositorien. Die Angaben unten sind daher auf **Abstract-Niveau** belegt.

| Nr. | Quelle | Geprüfte Kernaussage | Status |
|---|---|---|---|
| Q1 | Bosquet et al. 2007, *MSSE* 39(8):1358–65, [PMID 17762369](https://pubmed.ncbi.nlm.nih.gov/17762369/) | Bester Effekt bei einem Taper von etwa 2 Wochen mit exponentiell −41–60 % Umfang, ohne Änderung von Intensität und Frequenz (ES 0,72). Eingeschlossen waren 27 Studien, **nur Wettkampfathleten**. | ✔ Abstract |
| Q2 | Wang et al. 2023, *PLoS One*, [PMID 37163550](https://pubmed.ncbi.nlm.nih.gov/37163550/) | Ein Taper von ≤21 Tagen mit progressiv −41–60 % Umfang ist wirksam, bei unveränderter Intensität und Frequenz. 14 Studien, Ausdauerathleten. | ✔ Abstract |
| Q3 | Smyth & Lawlor 2021, *Front Sports Act Living*, [PMC8506252](https://pmc.ncbi.nlm.nih.gov/articles/PMC8506252) | >158 000 Freizeit-Marathonläufer. Ein strikter 3-Wochen-Taper bringt median −5:32 min (2,6 %) gegenüber einem minimalen Taper. Ein 1-Wochen-Taper schneidet schlechter ab als alle anderen Taper-Formen ausser «kein Taper»; dieser Punkt ist nur über eine Sekundärquelle belegt. | ✔ Abstract / ◐ Sekundär |
| Q4 | Doherty et al. 2020, *JSAMS* 23(2):182–8, [PMID 31704026](https://pubmed.ncbi.nlm.nih.gov/31704026/) | 85 Studien mit 137 Kohorten. Jede Trainingsvariable (Wochenumfang, längster Lauf, Läufe/Woche …) ist mit schnellerer Marathonzeit assoziiert (R² 0,38–0,81), allerdings **univariat**. Die Studie liefert keine Schwellenwerte. | ✔ Abstract |
| Q5 | Fokkema et al. 2020, *Scand J Med Sci Sports* 30:1692–1704, [PMC7496388](https://pmc.ncbi.nlm.nih.gov/articles/PMC7496388) | HM: >32 km/Woche gilt als schneller (β −4,19), längster Lauf >21 km als schneller (β −3,87). M: <40 km/Woche gilt als langsamer (β +6,33), >65 km/Woche als schneller (β −14,09). Es gab **keinen** Zusammenhang mit Verletzungen. Der Koeffizient für «längster Lauf <25 km» (β 13,44) ist im Snippet **nicht eindeutig HM oder M zugeordnet**. | ✔ Abstract / ✖ Teilwert |
| Q6 | Frandsen et al. 2025, *BJSM* 59(17):1203–10, [PMC12421110](https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110) | Etwa 5200 Läufer, Garmin-Daten. Ein Einzellauf >10 % über dem längsten Lauf der letzten 30 Tage geht mit höherem Überlastungsrisiko einher (HRR 1,64 / 1,52 / 2,28). Die Wochenänderung zeigte **keine** Assoziation. Beobachtungsstudie, Selbstauskunft. | ✔ Abstract |
| Q7 | Nielsen et al. 2014, *JOSPT* 44(10):739–47 | Novizen mit >30 %/2 Wochen: HR 1,59 (95 %-KI 0,96–2,66; p = 0,07), **nicht signifikant**. | ✔ Abstract |
| Q8 | Damsted et al. 2019, *JOSPT* 49(4):230–8 | HM-Vorbereitung. Eine Steigerung um 20–60 % gegenüber <20 % führte zu mehr Verletzungen (RD 22,6 %), **nur an Tag 21** und nicht an späteren Zeitpunkten. | ✔ Abstract |
| Q9 | Buist et al. 2008, *AJSM* 36(1):33–9 | 532 Novizen. Die «10 %-Regel» (13 Wochen) ergab 20,8 % Verletzungen gegenüber 20,3 % beim Standardplan (p = 0,90): **kein Schutzeffekt**. | ✔ Abstract |
| Q10 | Videbæk et al. 2015, *Sports Med*, [PMID 25951917](https://pubmed.ncbi.nlm.nih.gov/25951917/) | Novizen 17,8 (16,7–19,1) gegenüber Freizeitläufern 7,7 (6,9–8,7) Verletzungen pro 1000 h. | ✔ Abstract |
| Q11 | Vickers & Vertosick 2016, *BMC Sports Sci Med Rehabil* 8:26, [PMC5000509](https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509) | N = 2303. Riegel ist **bis HM gut kalibriert**, unterschätzt aber die Marathonzeit deutlich: für die Hälfte der Läufer um **≥10 min zu schnell**. Die besten Prädiktoren sind Wochenumfang und frühere Rennzeiten. | ✔ Abstract |
| Q19 | Bell et al. 2023 (Deload, Delphi) | Konsensdefinition aus dem **Kraftsport**; für Laufen gilt sie nur als Analogie. Diese Runde nicht neu geprüft; Status aus REVIEW_CORRECTIONS §7. | ◐ übernommen |

**Fehlende Evidenz:** Für die folgenden konkreten App-Zahlen gibt es **keine** direkte Studienbasis:

- 4 Wochen Mindesthistorie;
- HM 90/150 min und M 120/210 min als Bereitschaftsschwellen;
- +5 min pro Long-Run-Schritt;
- Deload alle 4 Wochen mit −20 %;
- `tightMarginShare` 0,8;
- Plausibilitätsband ±5 %.

Alle diese Werte sind **[P]/[S]** und brauchen eine fachliche Freigabe.

---

## 2. Entscheidungsvorlagen Paket 1

### 2.1 short_history – Umgang mit kurzer Trainingshistorie

| | |
|---|---|
| **Heute (Prod)** | Die Basis kommt aus 4 Kalenderwochen (B-3). Bei <4 beobachteten Wochen setzt das System `HISTORY_PARTIAL` und plant trotzdem normal mit Qualitätseinheiten und Phasen. Eine Planprüfung gibt es nicht. |
| **Empfehlung** | Bei <4 beobachteten Kalenderwochen oder <3 konsistenten Wochen gilt der Status «**vorläufiger Plan**»: nur lockere Einheiten (keine W18–W21, keine Intervalle), keine Progression und keine Zielbewertung. Nach 4 Wochen wird der Plan automatisch neu geprüft; der Nutzer bestätigt das Ergebnis. |
| **Parameter** | `minObservedWeeks = 4` [S/P] · `minConsistentWeeks = 3` [P] · gilt für alle Distanzen. Zirkelschutz (A1-Z-2): Wochen, die selbst nach einem vorläufigen Plan gelaufen wurden, zählen voll. |
| **Wissenschaft** | [E] Novizen haben pro Stunde ein etwa 2,3-fach höheres Verletzungsrisiko (Q10). [E] Es gibt keine Studie zu einer «Mindesthistorie für Planbarkeit». |
| **Heuristik** | 4 Wochen = Beobachtungsfenster B-3 [P]. 3 von 4 Wochen konsistent [P]. |
| **Wirkung nach Läufertyp** | Einsteiger: häufig betroffen, erhalten einen ruhigen Startplan. Regelmässige Läufer: selten betroffen, meist nur nach einer Pause oder einem App-Neustart. Erfahrene: kaum betroffen. Bei importierter Historie (Garmin) gibt es keine Wartezeit. |
| **Distanzen** | Für alle gleich. Bei M/HM mit kurzer Historie wird zusätzlich keine Zielbewertung gezeigt (siehe 2.2). |
| **Offen** | SW-34 (Schwellen), MED-19 (Wortlaut «vorläufig»), Zirkelvariante Z-2 bestätigen. |
| **Meine Empfehlung** | **Annehmen** wie oben. Das ist die wichtigste Voraussetzung für 2.2 bis 2.5. |

### 2.2 goal_capacity_check – Reicht die Basis für das Ziel?

| | |
|---|---|
| **Heute (Prod)** | Es gibt keine Bewertung. Bei knapper Zeit erscheint nur `RACE_PREPARATION_GAP`. Der Plan wird auch dann erstellt, wenn Long Run und Umfang weit unter den Anforderungen des Ziels liegen. |
| **Empfehlung** | Eine Ampel mit drei Zuständen, berechnet aus **aktueller Basis und erreichbarem Stand bis Taperbeginn**:<br>**Ausreichend:** Beide Schwellen sind heute erfüllt.<br>**Erreichbar mit Aufbau:** Die Schwellen sind mit bestätigten +5-min-Schritten vor dem Taper erreichbar.<br>**Nicht ausreichend:** Die Schwellen sind bis zum Taper nicht erreichbar; weiter mit 2.3. |
| **Parameter** | HM: `minLongRunMinutes 90`, `minWeeklyMinutes 150`. M: `120` und `210` [P]. **5k/10k: «nicht beurteilt»** (kein sinnvoller Mindest-Long-Run). Erreichbarer Long Run = min(Level-Cap, D30-Long-Run + 5 min × Ladewochen vor dem Taper ohne Deload). Erreichbarer Umfang = Basis × 1,05 je bestätigter Woche, gedeckelt durch B-5. `tightMarginShare 0,8` [P]: Liegt der erreichbare Wert unter Schwelle/0,8 (also weniger als 25 % Reserve), lautet der Zustand «Erreichbar – knapp». |
| **Wissenschaft** | [E] Höherer Umfang und längere Läufe sind mit schnelleren Zeiten assoziiert (Q4, Q5). Für M gilt <40 km/Woche als langsamer (Q5). [E] Verletzungen zeigen in Q5 keinen Zusammenhang mit dem Umfang. [E] Einzellauf-Spikes über +10 % des längsten Laufs der letzten 30 Tage sind riskant (Q6); daraus folgen die kleinen Schritte. |
| **Heuristik** | 90/150 und 120/210 sind **Produktschwellen**, abgeleitet aus Fokkema-Kategorien und Planpraxis, aber nicht direkt belegt [P]. Die Umrechnung von km in min hängt von der Pace ab. |
| **Wirkung nach Läufertyp** | Einsteiger mit HM/M-Ziel: meist «nicht ausreichend». Regelmässige Läufer: meist «erreichbar mit Aufbau». Erfahrene: meist «ausreichend». Es gibt **keine** Wochengrenze für alle: Die Ampel bewertet die Lücke zwischen individueller Basis und Ziel. |
| **Distanzen** | 5k/10k: nicht beurteilt, nur short_history greift. HM/M: Ampel. |
| **Konflikt** | Der Level-I-Cap liegt bei HM/M bei 60 min und damit unter 90/120. **Level-I-Läufer erreichen HM/M rechnerisch nie.** Ergebnis ist dann immer «nicht ausreichend» → Aufbauplan (2.3). Das ist fachlich vertretbar, muss aber bewusst entschieden werden (SW-04). |
| **Offen** | SW-30 (Schwellen), SW-04 (Level-I-Cap bei HM/M), Umrechnung min↔km (Pace-Annahme). |
| **Meine Empfehlung** | **Annehmen** mit den Werten oben als [P]-Startwerte. Level I bei HM/M erhält immer den Aufbauplan; den Cap **nicht** anheben. |

### 2.3 build_up_plan – Verhalten bei «nicht ausreichend»

| | |
|---|---|
| **Heute (Prod)** | Es wird ein normaler Rennplan mit Qualität und Taper erstellt, obwohl die Basis nicht reicht. |
| **Empfehlung** | Der Plan heisst «**Aufbauplan**»: nur lockere Einheiten plus Long Run, keine W18–W21, weiterhin bestätigte +5-min-Schritte. Das Rennen bleibt im Kalender sichtbar, Taper und Deload bleiben bestehen. Neutraler Text, z. B.: «Deine aktuelle Basis reicht für dieses Ziel bis zum Renntag voraussichtlich nicht. Coach Peki baut deine Grundlage auf. Du kannst Ziel oder Datum jederzeit anpassen.» Keine medizinische Aussage, kein «unrealistisch». |
| **Parameter** | Keine neuen Zahlen. Auslöser ist 2.2 «nicht ausreichend». Optional: Vorschlag eines späteren Rennens, sobald der erreichbare Long Run die Schwelle erreicht. |
| **Wissenschaft** | [E] Ein höheres Verletzungsrisiko für Novizen (Q10) spricht gegen intensive Rennvorbereitung ohne Basis. [E] Die 10 %-Regel bietet keinen Schutz (Q9), deshalb gibt es keine pauschale Steigerungsregel. |
| **Heuristik** | Qualitätsverzicht im Aufbau [S]. Wortlaut [P/MED]. |
| **Wirkung nach Läufertyp** | Einsteiger: häufig, ein schonender Plan. Regelmässige Läufer: selten (nur HM/M bei sehr knapper Zeit). Erfahrene: praktisch nie. |
| **Distanzen** | Nur HM/M, weil 5k/10k nicht beurteilt werden. |
| **Offen** | MED-19 (Wortlaut), D-Entscheid: Das Rennen wird nicht entfernt, sondern als Ziel behalten. |
| **Meine Empfehlung** | **Annehmen.** Kein Abbruch und keine Sperre. Der Nutzer behält die Entscheidung. |

### 2.4 goal_time_check – Ist die Zielzeit plausibel?

| | |
|---|---|
| **Heute (Prod)** | Es gibt keine Bewertung. Die Zielzeit wird übernommen, Paces kommen aus dem Pace-Modell. |
| **Empfehlung** | Drei Kategorien: «**plausibel**» (Ziel innerhalb von ±5 % der Prognose), «**ambitioniert**» (mehr als 5 % schneller), «**nicht beurteilbar**» (keine geeignete Referenz). Keine Kategorie «unrealistisch». **Nur Anzeige**: Die Bewertung verändert weder Paces noch Plan. |
| **Parameter** | Referenz ≤56 Tage alt (`referenceReviewDays`) [P]. Band ±5 % [P]. **Abweichung von A7 empfohlen:** Distanzübergreifende Prognose mit Riegel (Exponent 1,06) **zulassen für Ziele bis HM**, sofern die Referenz ≥5 km ist. Für **Marathon** gilt: nur mit Marathon-Referenz bewerten, sonst «nicht beurteilbar», oder alternativ mit Riegel +10 min und dem Hinweis «Prognose unsicher». |
| **Wissenschaft** | [E] Riegel ist bis HM gut kalibriert, unterschätzt aber den Marathon für die Hälfte der Läufer um ≥10 min (Q11). [E] Frühere Rennzeit und Wochenumfang sind die besten Prädiktoren (Q11). [E] Es gibt kein universell bestes Marathonmodell (Q12). |
| **Heuristik** | ±5 % und 56 Tage [P]. |
| **Wirkung nach Läufertyp** | Einsteiger: meist «nicht beurteilbar» (keine Referenz). Regelmässige und erfahrene Läufer: meist bewertbar. |
| **Distanzen** | 5k/10k/HM: Riegel ist zulässig. M: eingeschränkt (siehe oben). |
| **Offen** | SW-31a (Cross-Distance; Q11 stützt die Freigabe bis HM), F-3, Entscheid zur M-Variante. |
| **Meine Empfehlung** | **Annehmen mit Cross-Distance bis HM.** Für M **«nicht beurteilbar» ohne Marathon-Referenz**. Die +10-min-Korrektur ist ein Mittelwertbefund und nicht individuell genug. |

### 2.5 progression_corridor – Was ist bis zum Taper möglich?

| | |
|---|---|
| **Heute (Prod)** | B-4: Ein Long-Run-Schritt von +5 min gibt es nur nach Bestätigung, ohne Wiederholung. B-2: keine Steigerung in Deload- oder Taperwochen. Eine Vorschau, wohin das führt, gibt es nicht. Ohne Bestätigung bleibt der Long Run über den ganzen Plan konstant (siehe Profile). |
| **Empfehlung** | Nur Anzeige: «Dein langer Lauf kann bis zum Taper in kleinen Schritten von 5 Minuten auf **bis zu X min** verlängert werden. Jeder Schritt braucht deine Bestätigung.» X = erreichbarer Long Run aus 2.2. Der Korridor plant nichts automatisch ein. |
| **Parameter** | Schritt 5 min (`longRunStepMinutes`, unverändert) [P]. Horizont bis Taperbeginn (F6-datumsgenau). Ausgeschlossen sind Deload- und Taperwochen. Obergrenze ist der Level-Cap. Zusätzlich gilt: Einzellauf ≤ längster Lauf der letzten 30 Tage × 1,10 (`singleRunSpikeReviewRatio`, bereits im Code). |
| **Wissenschaft** | [E] Ein Einzellauf über +10 % des längsten Laufs der letzten 30 Tage ist riskant (Q6). Ein Schritt von +5 min liegt bei Long Runs ≥50 min unter 10 %. [E] Wochenprozent-Regeln sind schwach belegt (Q7 n.s., Q8 nur Tag 21, Q9 kein Effekt). |
| **Heuristik** | 5-min-Schritt [P]. Bestätigungspflicht [S]. |
| **Wirkung nach Läufertyp** | Einsteiger: 30 → 35 min sind +17 %. **Achtung: Bei kurzen Long Runs liegt +5 min über +10 %** (Konflikt mit Q6). Regelmässige und erfahrene Läufer: +5 min entsprechen 4–8 %. |
| **Distanzen** | Der Korridor ist bei HM/M entscheidend. Bei 5k/10k reicht der Long Run meist bereits. |
| **Offen** | SW-Entscheid: Für Long Runs <50 min den Schritt auf min(5 min, 10 %) begrenzen [S]. Zahl erst ab Welle 3 oder schon in P1 anzeigen? |
| **Meine Empfehlung** | **Annehmen, mit Zahl X in P1** (sonst ist 2.2 nicht erklärbar). Schritt = min(5 min, 10 % des aktuellen Long Runs). |

### 2.6 deload_and_taper – Entlastung und Rennvorbereitung

| | |
|---|---|
| **Heute (Prod)** | Deload alle 4 Ladewochen mit −20 %. Taper: 5k 7 d −30 %, 10k 7 d −35 %, HM 10 d −40 %, M 17 d −27,5/−50 %. F6 rechnet seit PR #78 ab dem Renndatum, B-5 deckelt das Budget (PR #78, korrigiert in PR #79). **Beobachtung (Profil R-10K):** Beginnt der Taper an einem Sonntag, fällt die ganze Kalenderwoche davor unter das Taperbudget. Die 6 Tage vor dem Taper haben dann nur **34 min (25 % der Basis)**; vor PR #78 (Stand 959d12e) waren es 69 min mit 2 Einheiten. Bei 3 Trainingstagen liegt die Woche vor dem Taper allgemein bei 67–80 % der Basis, bei 5 Trainingstagen bei 80–110 %. |
| **Empfehlung** | **Deload** bestätigen: 4 Ladewochen mit −20 % [K/P]. **Taper** für P1 unverändert lassen, mit zwei gezielten Prüfungen vor der Implementierung: (a) Das Taperbudget gilt nur ab Taperbeginn und nicht für die Vortage derselben Kalenderwoche. (b) Für M den 21-Tage-Taper als Welle-2-Option vormerken. |
| **Parameter** | Deload `deloadEveryLoadingWeeks 4`, `deloadReduction 0,2`. Taper-Werte wie heute. Option Welle 2: HM 14 d, M 21 d mit erster Woche −30–35 %. |
| **Wissenschaft** | [E] Ein Taper von etwa 2 Wochen mit −41–60 % ist optimal, gemessen an Wettkampfathleten (Q1). ≤21 d mit −41–60 % (Q2). [E] Für Freizeit-Marathonläufer ist ein strikter 3-Wochen-Taper am besten; 1 Woche ist schlechter (Q3). → Die heutigen 7 Tage bei 5k/10k und −30–35 % liegen **unter** dem Evidenzbereich, sind aber sicherheitskonservativ. |
| **Heuristik** | Der Deload-Rhythmus ist Konsens bzw. aus dem Kraftsport analog übernommen (Q19), nicht laufspezifisch belegt [K/P]. Die kürzeren 5k/10k-Taper sind [P]. |
| **Wirkung nach Läufertyp** | Einsteiger: Deload ist bei 2 Einheiten pro Woche kaum spürbar (−5 min). Regelmässige und erfahrene Läufer: Deload 20 %, Taper gemäss Distanz. |
| **Distanzen** | 5k/10k: 7 Tage. HM: 10 Tage (Evidenz: eher 14). M: 17 Tage (Evidenz: eher 21). |
| **Offen** | SW-10 (Deload), SW-12/SW-13 (Taperlänge und -tiefe), technischer Befund (a) aus B-5. |
| **Meine Empfehlung** | **Deload annehmen, Taper unverändert in P1.** Befund (a) als **eigene kleine Korrektur vor P1** prüfen lassen. Das ist eine Codefrage und keine fachliche Freigabe. |

---

## 3. Vier synthetische Profile

Die Profile wurden mit dem **echten Planer** auf Stand `fad2f8c` berechnet. Stichtag ist der 23.12.2026 (Mittwoch), es sind nur synthetische Daten. Skript: `/tmp/claude-0/s/448884947683/scratchpad/pkg1.mjs` (nicht versioniert). Die Spalten «heute» geben die Produktion wieder. Die Spalten «mit P1» zeigen die vorgeschlagenen Regeln **rechnerisch angewendet**; sie sind nicht implementiert.

| | **B-5K** Einsteiger | **R-10K** regelmässig | **HM-2h** | **M-4:20** |
|---|---|---|---|---|
| Historie | 3 Wochen, 3 Läufe à 20/20/30 min | 4 Wochen, 35/40/60 min | 4 Wochen, 40/45/40/80 min | 4 Wochen, 45/50/45/105 min |
| Basis / Level | 70 min/Woche · I · `HISTORY_PARTIAL` | 135 min · E | 205 min (≈34 km) · E | 245 min (≈40 km) · E |
| Längster Lauf (30 d) | 30 min (4 km) | 60 min (9,6 km) | 80 min (13,3 km) | 105 min (17 km) |
| Rennen / Vorbereitung | 06.03.2027 · **10,4 Wochen** | 21.03.2027 · **12,6 Wochen** | 04.04.2027 · **14,6 Wochen** | 25.04.2027 · **17,6 Wochen** |
| Referenz | keine | 5 km 26:00 (Dez.) | 10 km 54:30 (Nov.) | HM 2:02:00 (Nov.) |
| **Heute: Woche (Lade-/Deload-/Taperwoche)** | 55 / 50 / 25 min (nur 2 Einheiten) | 133–135 / 105 / **34** / 75 min | 155–185 / 135–143 / 123 / 105 min | 230–240 / 193–195 / 200 / 170 / 105 min |
| **Heute: Long Run** | 30 min konstant | 60 min konstant | 80 min konstant | 105 min konstant |
| Heute: Qualität | keine | W11/W13/W15/W22 | W11/W12/W13/W22 | W11/W13/W22 |
| **P1 short_history** | **vorläufiger Plan** (3/4 Wochen) | erfüllt | erfüllt | erfüllt |
| **P1 Kapazität** | nicht beurteilt (5k) | nicht beurteilt (10k) | Long Run 80 < 90, Umfang 205 ≥ 150 → **erreichbar mit Aufbau**, 2 Schritte nötig | Long Run 105 < 120, Umfang 245 ≥ 210 → **erreichbar mit Aufbau**, 3 Schritte nötig |
| Ladewochen vor Taper | 7 | 9 | 9 | 11 |
| **P1 Korridor** (erreichbar) | – (vorläufig, keine Progression) | bis 90 min möglich (Cap E-10k), für 10k nicht nötig | bis **120 min** (Cap E-HM; 80 + 9 × 5 = 125); Reserve 33 % → nicht knapp | bis **150 min** (Cap E-M; 105 + 11 × 5 = 160); Reserve 25 % → genau an der Knapp-Grenze |
| **P1 Zielzeit** | nicht beurteilbar (keine Referenz) | Riegel 54:13 gegen Ziel 55:00 → **plausibel** | Riegel 2:00:16 gegen Ziel 1:59 (−1 %) → **plausibel** (nur mit Cross-Distance bis HM; nach A7 strikt «nicht beurteilbar») | Riegel 4:14 gegen Ziel 4:20; Q11: Riegel ist für M zu optimistisch (+≥10 min für die Hälfte) → **nicht beurteilbar** (Empfehlung 2.4) |
| P1 Qualität | **entfällt** (vorläufig) | unverändert | unverändert | unverändert |
| Mögliche Warnungen | «Vorläufiger Plan – nach 4 Wochen prüft Coach Peki deine Basis neu.» | Taperbudget-Befund (Woche 08.–14.03.: 34 min) | «Für einen HM empfiehlt Coach Peki einen langen Lauf von etwa 90 min. Du kannst ihn mit 2 bestätigten Schritten erreichen.» | wie HM mit 120 min / 3 Schritten. Hinweis: ~40 km/Woche liegt an der Fokkema-Grenze (<40 km gilt als langsamer) |

**Aus den Profilen ableitbare Punkte:**

1. **Kein Profil erhält ein pauschales Wochenlimit.** Alle Werte folgen der eigenen Basis; die Schwellen bewerten nur die HM/M-Bereitschaft.
2. **Ohne Bestätigungen bleibt der Long Run über den ganzen Plan konstant.** P1 macht sichtbar, dass HM-2h und M-4:20 die Bereitschaftsschwelle nur über bestätigte Schritte erreichen. Ohne Korridoranzeige (2.5) ist das für Nutzer nicht erkennbar.
3. **Einsteiger:** Der Planer plant heute 2 statt 3 Einheiten (55 statt 70 min Basis). Das gehört zu P2 (beginner_plan) und wird hier nur notiert.
4. **Taperbudget-Befund (R-10K)** siehe 2.6 (a).

---

## 4. Entscheidungen für die Implementierung von Paket 1

| Nr. | Entscheidung | Empfehlung | Typ | Katalog |
|---|---|---|---|---|
| E-1 | Mindesthistorie 4 Wochen beobachtet, davon 3 konsistent; sonst «vorläufiger Plan» ohne Qualität | annehmen | [S/P] | SW-34, MED-19 |
| E-2 | HM-Schwellen 90 min Long Run / 150 min pro Woche, M 120 / 210; 5k/10k nicht beurteilt | annehmen als Startwerte | [P] | SW-30 |
| E-3 | Level I bei HM/M: Cap 60 min bleibt → immer Aufbauplan | annehmen | [S] | SW-04 |
| E-4 | Aufbauplan statt Rennplan bei «nicht ausreichend»; Rennen bleibt sichtbar; neutraler Text | annehmen | [S/P/MED] | MED-19 |
| E-5 | Zielzeit-Check: Cross-Distance mit Riegel bis HM zulassen; M nur mit M-Referenz | annehmen (Abweichung von A7) | [E/P] | SW-31a, F-3 |
| E-6 | Band ±5 %, Referenz ≤56 Tage, keine Kategorie «unrealistisch», nur Anzeige | annehmen | [P] | – |
| E-7 | Korridoranzeige mit Zahl X bereits in P1 | annehmen | [P] | – |
| E-8 | Long-Run-Schritt = min(5 min, 10 % des aktuellen Long Runs) | annehmen | [E/S] | SW (neu) |
| E-9 | Deload 4 Wochen / −20 % bestätigen | annehmen | [K/P] | SW-10 |
| E-10 | Taper in P1 unverändert; HM 14 d / M 21 d als Welle 2 vormerken | annehmen | [E/P] | SW-12, SW-13 |
| E-11 | Technischer Befund: Taperbudget nicht auf die Vortage der Taperwoche anwenden | separat prüfen, vor P1 | Code | – |

Diese Entscheidungen erfordern eine **fachliche (SW) und medizinische (MED) Freigabe durch die zuständigen Personen**. Die Vorlage selbst ist keine Freigabe.
