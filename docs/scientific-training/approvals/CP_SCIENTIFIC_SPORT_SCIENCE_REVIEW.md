# Coach Peki – Sportwissenschaftlicher Prüfkatalog Engine 2.0.0

Stand: 21.12.2026 (Phase 9.5d.7b) · Grundlage: `main` `4355491` · Engine `2.0.0`, Konfiguration
`s4-draft-1+s5-draft-1+s6-c01-c12`, Vorlagen `s4-draft-1`, RPE-Skala `cp-0-10-v1`.

> **Status: WAITING.** Dieser Katalog bereitet die Prüfung durch eine qualifizierte Fachperson (Lauf- oder
> Trainingswissenschaft, erfahrener Lauftrainer mit Ausbildung) vor. **Er ist keine Freigabe.** Weder Softwaretests noch
> ein KI-Review noch ein PO-Entscheid ersetzen diese Prüfung. Alle Zahlen stammen aus dem Code (`shared/domain/peki/scientific/`)
> und sind Kandidaten (`doseParameters: CANDIDATE`).

Kompakte, druckbare Fassung für externe Fachpersonen:
[external/CP_Sportwissenschaft_Pruefkatalog.docx](external/CP_Sportwissenschaft_Pruefkatalog.docx) ·
[PDF](external/CP_Sportwissenschaft_Pruefkatalog.pdf). Zugehörige Dokumente:
[medizinischer Katalog](CP_SCIENTIFIC_MEDICAL_REVIEW.md) · [PO-Entscheide](CP_SCIENTIFIC_PO_DECISIONS.md) ·
[Pilotaktivierung](CP_SCIENTIFIC_PILOT_ACTIVATION.md) · [Simulation](CP_SCIENTIFIC_SIMULATION_9_5D7B.md).

## 1. Kontext für die Fachperson

- **Produkt:** Lauf-App für erwachsene Freizeitläufer (5 km, 10 km, Halbmarathon, Marathon), häufig mit zusätzlichem
  Fussball. Kein Leistungssport, keine Rehabilitation, keine Kinder und Jugendlichen.
- **Was die Engine tut:** Sie erstellt aus der *beobachteten* Laufhistorie (Garmin, Screenshot, manuelle Einträge),
  freiwilligen Selbstangaben und einem kurzen Check-in einen Wochenplan aus 24 Vorlagen (W01–W24). Sie steuert über
  Dauer und CP-RPE (0–10); Pace erscheint nur als beschreibendes Band, wenn genug Daten vorliegen.
- **Was sie nicht tut:** keine Diagnose, keine Zielzeit-Garantie, keine automatische Planänderung (jede Änderung braucht
  Vorschau und Bestätigung), kein Nachholen verpasster Einheiten, keine Umrechnung anderer Sportarten in Laufkilometer,
  keine Herzfrequenz-, Hitze-, Höhen- oder HRV-Steuerung.
- **Planprinzip:** Jede Woche wird auf der bestätigten, repräsentativen Basis *flach* geplant; Entlastungs- und
  Taperwochen sind reduziert. Wachstum (Long Run +5 min, Qualität +1 Wiederholung/+1–2 min) entsteht **nur** über einen
  bestätigten «Plan-Check» nach zwei gut vertragenen Ausführungen. Konkret geprüft wird nur heute bis heute + 6 Tage;
  spätere Wochen sind vorläufig.
- **Evidenzklassen:** **E** = wissenschaftlich gestützt · **K** = Konsens/Coaching-Praxis · **H** = Produktheuristik
  (alle Zahlenwerte). Die Quellen sind im Framework S1–S6 geprüft
  ([S1 Quellenaudit](../CP_SCIENTIFIC_FRAMEWORK_S1.md), [S2](../CP_SCIENTIFIC_FRAMEWORK_S2.md),
  [S4 Bibliothek](../CP_SCIENTIFIC_FRAMEWORK_S4.md)); sie stützen Prinzipien, **nicht** die konkreten Schwellen.
- **Einsatz nach der Prüfung:** zuerst ein 6-wöchiger Opt-in-Pilot mit genau einem Konto (Product Owner,
  Marathonvorbereitung), danach frühestens eine allgemeine Freigabe.

## 2. Antwortformat

Bitte je Prüfpunkt ankreuzen und kurz begründen:

- **akzeptiert** – die Regel ist fachlich vertretbar;
- **Anpassung erforderlich** – bitte den konkreten Wert bzw. die Regel angeben;
- **abgelehnt** – die Regel ist nicht vertretbar.

Zusätzlich bitte angeben, ob ein Punkt **für den Ein-Personen-Pilot bereits vertretbar** ist (auch wenn er vor einer
allgemeinen Freigabe noch angepasst werden soll). Pilot-relevante Punkte sind mit **(P)** markiert.

Abkürzungen: Basisstufen **U** unbekannt · **I** Einstieg/Einführung · **R** Wiedereinstieg nach Unterbruch ·
**E** etabliert · **X** erfahren. **L30** = längster Lauf (km) der letzten 30 Tage, **D30** = längste Laufdauer der
letzten 30 Tage. «Fordernd» = Long Run, Progression, Steigerungen; «hoch» = Schwelle, Intervalle, Wettkampftempo, Spiel.

## 3. Freigabestand dieses Bereichs

| Punkt | Stand |
|---|---|
| Recherche S1–S6, Regelwerk, Testmatrix | abgeschlossen (Framework 1.0, Phase 9.5d.2) |
| Technische Umsetzung und Codex-Review | abgeschlossen, GO |
| Sportwissenschaftliche Prüfung | **nicht erteilt** – alle Punkte unten WAITING |
| Frühere Kurzfassung SW-01–SW-17 (9.5d.7a) | in diesem Katalog aufgegangen; IDs beibehalten, neue Punkte ab SW-18 |

## 4. Prüfkatalog

Jeder Punkt hat dasselbe Schema. Feld «Entscheid» bitte ausfüllen.

### A. Trainingshistorie, Datenqualität und Einstufung

#### SW-01 (P) – Beobachtungsfenster und Wochenbasis

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Die Basis wird aus vier abgeschlossenen 7-Tage-Blöcken vor heute geschätzt (W0–W3). Wochenbasis = Median der Laufminuten der abgedeckten Blöcke (mind. 2 Blöcke). Gelesen werden die Aktivitäten von heute − 60 Tagen bis heute. «Regelmässig» heisst: 3 von 4 Blöcken mit ≥ 2 Läufen (Hinweis, keine Sperre). L30/D30 = längster Lauf bzw. längste Dauer in [heute − 29, heute]. |
| Parameter | `observationWindowDays = 28` · `consistencyHint = 3 Blöcke × ≥ 2 Läufe` · `recentLongestRunDays = 30` |
| Quelle | S3 §10; L30 nach Frandsen et al. 2025 (`load-injury-2025`, BJSM, Beobachtungsstudie) |
| Klasse | H (Fenster), E-nah für L30 als Referenzidee |
| Einschränkungen, Risiken | 28 Tage sind nicht validiert. Ein Ferien- oder Sync-Loch senkt die Basis (Block «unbekannt» → `HISTORY_PARTIAL`). Saisonale Schwankungen werden nicht abgebildet. |
| Frage | Ist ein 28-Tage-Fenster mit Median geeignet, die aktuelle Belastbarkeit eines Freizeitläufers zu schätzen? Wäre ein längeres Fenster (z. B. 42 Tage) für Marathon sinnvoller? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-08 (P) – Basisstufen U/I/R/E/X und Einsteigerzugang

| Feld | Inhalt |
|---|---|
| Implementierte Regel | **R**: bestätigter Unterbruch ≥ 14 Tage oder letzter Lauf ≥ 14 Tage zurück ohne beobachtete Wochenbasis. **E**: beobachtet regelmässig *und* Wochenbasis ≥ 75 min *und* D30 ≥ 35 min, oder Selbstangabe (nicht «Anfänger», Konstanz ≥ 4 Wochen, ≥ 75 min/Woche, längster Lauf × 6 min/km ≥ 35 min), sofern die erfassten Läufe nicht klar widersprechen. **X**: zusätzlich D30 ≥ 90 min und (Konstanz ≥ 12 Wochen oder zwei gut vertragene Qualitätseinheiten); Selbsteinschätzung allein genügt nie. **I**: irgendeine Lauf- oder Selbstangabe. **U**: nichts → nur mit Check-in «normal» ein Gehen-Laufen-Start (I), sonst `needsInput`. Einsteiger: höchstens 3 Einheiten pro Woche, möglichst nicht an Folgetagen. |
| Parameter | `establishedBase = 75 min/Woche, längster Lauf 35 min` · `experiencedBase = 12 Wochen, 90 min` · `easyMinutesRange I 15–30, E 20–50, X 25–60` |
| Quelle | S4 §3.4 (keine Zahlen in S4), S6 C02/C05 (Implementierungskandidaten) |
| Klasse | H |
| Einschränkungen, Risiken | Schwellen ohne Literaturwert. Simulation: Ein «Einsteiger» mit 3 Wochen × 2 Läufen (30/45 min) erreicht E und erhält für den Marathon Qualitätseinheiten (siehe SW-17, Befund F4). |
| Frage | Sind die Schwellen für E und X geeignet? Ab welcher Basis oder welchem Vorlauf sind Halbmarathon und Marathon vertretbar (Grundlage für PO-Entscheid D2)? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-18 – Datenqualität und Datenquellen

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Ein Lauf = ein Ereignis: Garmin-, Screenshot- und manuelle Doppelerfassungen zählen einmal (`DUPLICATE_UNRESOLVED`, wenn unklar). Zukünftige, abgelehnte und Demo-Aktivitäten zählen nie. Läufe ohne Distanz zählen mit ihrer Dauer. Selbst angegebene km werden nur als Zeitbudget mit 6 min/km umgerechnet (eher weniger Last), nie als Pace. Ein nicht verknüpfter tatsächlicher Lauf zählt als Belastung (`ACTUAL_NOT_LINKED`). Andere Sportarten werden nie in Laufkilometer umgerechnet; Belastungseinheiten (AU = min × RPE) nur, wenn RPE vorliegt. |
| Parameter | `selfReportMinutesPerKm = 6` |
| Quelle | S2 R10, S5 AD-01–03, AD-09/10; Malamud/Ribeiro (Fussball nicht in km) |
| Klasse | K (Prinzipien), H (6 min/km) |
| Einschränkungen, Risiken | Garmin-Daten ohne Herzfrequenz, Höhe, Hitze. GPS-Fehler werden nicht korrigiert. Langsame Läufer (> 6 min/km) erhalten aus Selbstangaben ein zu tiefes Budget (konservativ). |
| Frage | Ist der Umgang mit Quellen und Doppelerfassungen fachlich sinnvoll? Ist 6 min/km als konservative Umrechnung vertretbar? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-19 (P) – Fehlende Daten

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Keine Läufe, keine Angaben, kein Check-in → kein Plan (`needsInput`: Laufbasis und Check-in). Keine Läufe, aber Check-in «normal» → Stufe I mit Gehen-Laufen W02 (bis 3 × 25 min inkl. Gehpausen, Wochenbudget 75 min). Ohne Pace-Referenz: keine Pace, nur RPE (`PACE_REFERENCE_MISSING`). Fehlende Wochen gelten als «unbekannt», nicht als 0. Kein Check-in → `READINESS_UNKNOWN`: im Prüfhorizont keine neue fordernde Einheit. |
| Parameter | Default-Wochenbudget I ohne Basis: 75 min (inkl. Gehen) |
| Quelle | S4 §3.4, S6 §3 (needsInput statt Dosierung) |
| Klasse | H |
| Einschränkungen, Risiken | Simulation P9b: Ohne Daten entsteht ein Gehen-Laufen-Plan mit 75 min/Woche; ein Profil mit beobachteten 45 min/Woche erhält nur 25 min/Woche (SW-21, Befund F3). |
| Frage | Sind die Reaktionen auf fehlende Daten angemessen? Ist das 75-min-Wochenbudget (überwiegend Gehen) für einen Start ohne Daten vertretbar? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-20 – Widersprüchliche Daten

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Bei klarem Widerspruch (≥ 4 erfasste Läufe, nicht regelmässig, beobachtet < 75 min/Woche, aber Selbstangabe «etabliert») bleibt die vorsichtige Stufe. Beobachtete Werte haben Vorrang vor Selbstangaben. Sicherheitssignale: das strengste gewinnt; positive Angaben müssen frisch sein, negative verfallen nicht. Freitext wird nie ausgewertet, eine nicht leere Einschränkungsnotiz führt zu «hold». |
| Parameter | – |
| Quelle | S5 AD-05/06, S2 R10 |
| Klasse | H |
| Einschränkungen, Risiken | Simulation P10: Angabe 50 km/Woche, erfasst 2 × 20 min → Stufe I, 40 min/Woche für einen Halbmarathon, keine Qualität, `RACE_PREPARATION_GAP`. Sicher, aber für jemanden mit unvollständig synchronisierten Daten sehr defensiv. |
| Frage | Ist die Priorität «beobachtet vor selbst angegeben» bei Widersprüchen richtig? Braucht es eine Rückfrage statt einer stillen Herabstufung? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### B. Trainingsumfang und Belastungssteigerung

#### SW-21 (P) – Flacher Wochenumfang und Wochenhülle

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Jede Woche wird auf der Wochenbasis geplant (flach), Entlastung und Taper reduziert. Geplante Last ist nie Beleg für Wachstum. Lockere Läufe füllen das Budget, ohne erzwungene Häufigkeit. Die Woche darf die Basis höchstens um 5 % überschreiten (Prüfgrenze, kein Ziel; sonst wird gekürzt). Long-Run-Anteil > 45 % der Woche = Hinweis. |
| Parameter | `weeklyEnvelopeReviewRatio = 1,05` · `longRunShareReview = 0,45` |
| Quelle | S4 §5.3, C04/C09; `running-injury-2021` (Fredette) und `load-change-review-2018` (kein belegter Wochen-Steigerungswert) |
| Klasse | H |
| Einschränkungen, Risiken | Kein geplanter Umfangsaufbau über Wochen. Simulation P1 (Marathon, 4 Läufe/Woche): 245 min in jeder Belastungswoche; 1.1.0 steigt dagegen von 44 auf 76 km. Simulation P3: Beobachtet 2 × 20–25 min → geplant 1 × 25 min pro Woche (die zweite Einheit würde die 5-%-Hülle sprengen) – weniger Häufigkeit als heute. |
| Frage | Ist «flach planen, nur bestätigt steigern» für eine 16–20-wöchige Marathonvorbereitung fachlich ausreichend? Soll die Häufigkeit bei kleiner Basis erhalten bleiben (z. B. 2 × 20 statt 1 × 25 min)? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-02 (P) – Distanzsprung eines einzelnen Laufs

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Ein tatsächlicher Lauf > 1,10 × L30 (Referenz strikt vor dem Lauf) löst eine Prüfung aus: Der Plan-Check schlägt vor, die nächste fordernde Einheit durch einen lockeren Lauf zu ersetzen (nur mit Bestätigung). Ohne L30 kein Verhältnis (keine Division durch null). |
| Parameter | `singleRunSpikeReviewRatio = 1,10` (strikt grösser) |
| Quelle | Frandsen et al. 2025 (5’205 Läufer, Beobachtung, Assoziation) |
| Klasse | E-nah (Assoziation), Schwelle H |
| Einschränkungen, Risiken | Assoziation, keine Kausalität; Prüfung, keine sichere Grenze. |
| Frage | Ist der Auslöser angemessen konservativ und die Reaktion (nächste fordernde Einheit locker) sinnvoll? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-07 (P) – Progression

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Steigerung nur nach **2** vergleichbaren, abgeschlossenen und ohne negatives Feedback vertragenen Ausführungen innerhalb von 28 Tagen, mit aktuellem Check-in «normal», ohne Lastsignal, nur für E/X und **immer nur eine Achse**: Long Run +5 min **oder** Qualität nächste Variante (+1 Wiederholung oder +1–2 min, nicht beides). Erste Qualität: Einführung ≤ 9 min fordernde Hauptarbeit. Alles nur als Vorschlag mit Bestätigung. |
| Parameter | `progressAfterToleratedOccurrences = 2` · `toleranceWindowDays = 28` · `longRunStepMinutes = 5` · `qualityStepMinutes = 2` · `qualityIntroWorkMinutes = 9` |
| Quelle | S4 §5.4, S5 AD-15, C03/C05; S2 R10 (individuelle Lastentwicklung, keine gleichzeitige Steigerung mehrerer Achsen) |
| Klasse | H |
| Einschränkungen, Risiken | Planung zeigt keine Progression (Befund F2): Long Run im Marathon-Beispiel P1 bleibt bei 110 min (≈ 20,6 km), 1.1.0 plant bis 29 km. Wachstum hängt davon ab, dass die Person regelmässig «Plan prüfen» ausführt; theoretisch höchstens +5 min alle 2 Wochen bis zum Deckel (E: 150 min/26 km). |
| Frage | Ist die Progression konservativ genug und trotzdem wirksam? Ist «+5 min nach 2 vertragenen Long Runs» für den Marathon ausreichend, um spezifische Ausdauer aufzubauen? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-10 (P) – Entlastungswochen

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Jede 4. Belastungswoche (Basis/Aufbau/Spezifisch) ist eine Entlastungswoche mit 20 % weniger Laufzeit; zusätzliche Qualität entfällt, ausser sie ist vertraut. In der Simulation: Wochen 4, 8, 12, 16. |
| Parameter | `deloadEveryLoadingWeeks = 4` · `deloadReduction = 0,2` (Spanne S4: 15–25 %) |
| Quelle | S4 §6.2; S2 R12 («keine blind festgeschriebene 3:1-Entlastung») |
| Klasse | K (Prinzip), H (Rhythmus, Wert) |
| Einschränkungen, Risiken | Fester Rhythmus, nicht bedarfsorientiert; bei niedriger Last evtl. unnötig. |
| Frage | Ist ein fester 4-Wochen-Rhythmus mit −20 % angemessen, oder soll Entlastung nur bedarfsorientiert erfolgen? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### C. Trainingsarten

#### SW-22 (P) – Lockerer Lauf und Erholungslauf

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Lockerer Lauf W04 (I, 20–30 min) und W05 (E/X, 30–50 min), CP-RPE 1–3 (Plaudertempo). Erholungslauf W06 (20–25 min, CP-RPE 1–2) am Tag nach einer fordernden Einheit oder einem Spiel; bei Müdigkeit optional. Pace-Band ±4 % um den Median vergleichbarer Läufe (≥ 3 Läufe ≥ 2 km in 28 Tagen). |
| Parameter | `easyMinutesRange I 15–30 / E 20–50 / X 25–60` · `observedEasyPaceBand = ±4 %` |
| Quelle | S4 §4.1; Seiler/Kjerland, Rosenblat 2025 (lockere Mehrheit, keine Pflichtquote) |
| Klasse | K (Prinzip), H (Dauern) |
| Einschränkungen, Risiken | Das Pace-Band beschreibt bisherige lockere Läufe, nicht die physiologische Zone. |
| Frage | Sind Dauern, RPE und Einsatz des Erholungslaufs fachlich passend? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-03 (P) – Persönlicher Long-Run-Deckel

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Long Run ≤ min(Profildeckel SW-04, 1,10 × bestätigte Referenz), getrennt für Distanz und Dauer; beide Grenzen gelten gleichzeitig. Mit Pace-Band muss auch die schnellste plausible Pace unter dem km-Deckel bleiben; ohne Pace-Band gilt der km-Deckel als Abbruchhinweis auf dem Gerät. |
| Parameter | `personalDistanceFactor = 1,10` · `personalDurationFactor = 1,10` |
| Quelle | S4 §5.2; Frandsen 2025 (nur Distanz) |
| Klasse | H (Dauerfaktor nicht durch Frandsen gestützt) |
| Einschränkungen, Risiken | Die Simulation plant Long Runs gleich der beobachteten Referenz (flach), der Faktor wirkt erst bei einer bestätigten Steigerung. |
| Frage | Ist der Faktor 1,10 auf Distanz und Dauer passend? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-04 (P) – Absolute Long-Run-Deckel

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Absolute Produktdeckel [min / km] je Ziel und Stufe (keine Mindestwerte). Ein normaler Marathon-Trainingslauf bleibt immer < 42,195 km. |
| Parameter | 5 km: I 45/6 · E 75/12 · X 90/15 — 10 km: I 50/7 · E 90/14 · X 105/17 — HM: I 60/8 · E 120/19 · X 145/24 — Marathon: I 60/8 · E 150/26 · X 180/32 |
| Quelle | S4 §5.1, C08; 9.5d.1-Befund (1.1.0 plante 49,1 km) |
| Klasse | H |
| Einschränkungen, Risiken | Langsame Marathonläufer erreichen 26 km in 150 min nicht. Für E-Marathon liegt der Deckel bei 26 km. |
| Frage | Sind die Deckel für Freizeitläufer angemessen, insbesondere für langsame Marathonläufer? Ist 150 min / 26 km für E-Marathon ausreichend? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-05 (P) – Schwellenlauf, Tempolauf, Intervalle: Dosis und Häufigkeit

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Höchstens **1** Qualitätseinheit pro rollende 7 Tage (E und X). Einführung ≤ 9 min fordernde Hauptarbeit, bis zwei vertragene Ausführungen vorliegen. Danach E 20 min pro Einheit / 25 min pro 7 Tage, X 30/40. Typendeckel pro Einheit: Schwelle E 20 / X 24 min, schnell aerob E 12 / X 16 min. Wettkampftempo nur mit Referenz derselben Distanz; W20/W21 nie als erste Qualität. Steigerungen (W11) und Progressionslauf (W22) zählen als Qualität. Keine Qualität in Einführungsprofilen (I/R) und nicht in der Rennwoche. |
| Parameter | `qualitySessionsPer7Days E 1 / X 1` · `qualityTimeCaps introE 9/9, establishedE 20/25, X 30/40` · `typeCaps` wie oben |
| Quelle | S4 §5.3; Rosenblat 2025, Oliveira 2024, Interval-Programming 2021 (Dosis abhängig vom Trainingsstand) |
| Klasse | K (Prinzip), H (Werte) |
| Einschränkungen, Risiken | Simulation: Fordernde Hauptarbeit 1–9 min pro Woche über den ganzen Plan (Befund F5), weil Steigerungen nur bestätigt erfolgen. |
| Frage | Sind Dosis, Typendeckel und Häufigkeit für Freizeitläufer geeignet? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-06 – Zweite Qualitätseinheit für erfahrene Läufer (X)

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Deaktiviert (`experiencedSecondQuality = REVIEW_REQUIRED`): X erhält höchstens 1 Qualität pro 7 Tage. |
| Parameter | – |
| Quelle | S4 §5.3, C12 |
| Klasse | H |
| Einschränkungen, Risiken | Für erfahrene Marathonläufer evtl. zu wenig spezifischer Reiz. |
| Frage | Darf X eine zweite Qualitätseinheit pro 7 Tage erhalten, und unter welchen Bedingungen (Abstand, Typ, Phase)? |
| Entscheid | ☐ akzeptiert (bleibt aus) ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-23 (P) – Platzierung harter Tage

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Eine neue fordernde/hohe Laufeinheit liegt nie am selben oder einem direkt benachbarten Tag (auch So→Mo über die Wochengrenze) wie eine andere fordernde, hohe oder unbekannte Last (Long Run, Qualität, Fussballtraining ohne bestätigte leichte Intensität, Spiel, andere Sportart, Wettkampf). Erste Qualität ≥ 7 Tage nach der letzten. Ein Reiz wird zwei Wochen wiederholt, danach mit einem zweiten abgewechselt. Externe Termine werden nie verschoben. |
| Parameter | Abstand ≥ 1 freier Tag zwischen harten Tagen |
| Quelle | S5 AD-11/12, TR-09; S1-Präzisierung: «kein universelles Verbot zweier harter Tage» – konservative H |
| Klasse | H |
| Einschränkungen, Risiken | Bei dichten Kalendern entfällt Qualität vollständig (Befund F1, SW-09). |
| Frage | Ist die Regel «nie benachbart» für Freizeitläufer angemessen, oder sind Ausnahmen (z. B. Long Run am Tag nach lockerem Fussballtraining) vertretbar? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### D. Trainingsvorlagen W01–W24

#### SW-14 (P) – Vorlagen, Segmente und RPE

Alle Werte direkt aus `library.ts` (S4 §4, Vorlagenversion `s4-draft-1`). Wiederholungsblöcke haben n Arbeits- und
n − 1 Pausensegmente; nur W02/W03 haben auch nach dem letzten Block eine Gehpause. «Fordernde Hauptarbeit» =
Arbeitssegmente in Schwelle, schnell aerob, Wettkampftempo, moderat und Steigerungen. Last: `low` locker, `demanding`
fordernd, `high` hoch.

| ID | Name | Familie | ab Basis | Phasen | Ziele | Last | Varianten (Gesamt-min / fordernde Hauptarbeit-min) | Start | CP-RPE Hauptteil | Zusatzbedingung |
|---|---|---|---|---|---|---|---|---|---|---|
| W01 | Ruhetag | Ruhe | I | Basis, Aufbau, Spezifisch, Taper, Rennen | alle | none | rest: 0/0 | rest | 0–0 | – |
| W02 | Gehen-Laufen 1/2 | Gehen-Laufen | I | Basis | alle | low | 5x1/2: 25/0; 6x1/2: 28/0 | 5x1/2 | 2–3 | – |
| W03 | Gehen-Laufen 2/1 | Gehen-Laufen | I | Basis | alle | low | 5x1.5/1.5: 25/0; 5x2/1: 25/0 | 5x2/1 | 2–3 | – |
| W04 | Kurzer lockerer Lauf | locker | I | Basis, Aufbau, Spezifisch, Taper | alle | low | 20: 20/0; 25: 25/0; 30: 30/0 | 25 | 1–3 | – |
| W05 | Lockerer Lauf | locker | E | Basis, Aufbau, Spezifisch, Taper | alle | low | 30: 30/0; 35: 35/0; 40: 40/0; 45: 45/0; 50: 50/0 | 40 | 1–3 | – |
| W06 | Erholungslauf | Erholung | E | Aufbau, Spezifisch, Taper | alle | low | 20: 20/0; 25: 25/0 | 20 | 1–2 | – |
| W07 | Längerer lockerer Lauf | Long Run | I | Basis | alle | demanding | 30: 30/0; 35: 35/0; 40: 40/0; 45: 45/0 | 35 | 1–3 | – |
| W08 | Langer lockerer Lauf | Long Run | E | Basis, Aufbau, Taper | alle | demanding | 50–75 min in 5-min-Schritten, Hauptarbeit 0 | 55 | 1–3 | – |
| W09 | Langer Lauf | Long Run | E | Aufbau, Spezifisch, Taper | alle | demanding | 80–150 min in 5-min-Schritten, Hauptarbeit 0 | 90 | 1–3 | – |
| W10 | Langer Lauf (erfahren) | Long Run | X | Aufbau, Spezifisch, Taper | HM, M | demanding | 110–180 min in 5-min-Schritten, Hauptarbeit 0 | 120 | 1–3 | – |
| W11 | Lockerer Lauf mit Steigerungen | Steigerungen | E | Basis, Aufbau, Spezifisch, Taper | alle | demanding | 4x15s: 24.8/1; 5x15s: 26.3/1.3 | 4x15s | 5–6 | – |
| W12 | Kontinuierlicher Schwellenlauf | Schwelle | E | Aufbau, Spezifisch | alle | high | 8–20 min in 5-min-Schritten, Hauptarbeit 0 | 8 | 6–7 | – |
| W13 | Schwellenintervalle | Schwelle | E | Aufbau, Spezifisch | alle | high | 2x3: 28/6; 3x3: 33/9; 4x3: 38/12 | 3x3 | 6–7 | – |
| W14 | Lange Schwellenintervalle | Schwelle | X | Aufbau, Spezifisch | alle | high | 3x6: 44/18; 4x6: 52/24 | 3x6 | 6–7 | nur nach vertragener Qualität |
| W15 | Kurze aerobe Intervalle | aerobe Intervalle | E | Aufbau, Spezifisch | alle | high | 6x30s: 30.5/3; 7x30s: 32.5/3.5; 8x30s: 34.5/4 | 6x30s | 6–7 | – |
| W16 | Aerobe Intervalle | aerobe Intervalle | E | Aufbau, Spezifisch | alle | high | 4x2: 34/8; 5x2: 38/10; 4x2.5: 36/10 | 4x2 | 7–8 | – |
| W17 | Längere aerobe Intervalle | aerobe Intervalle | X | Aufbau, Spezifisch | alle | high | 4x3: 41.5/12; 5x3: 47/15 | 4x3 | 7–8 | nur nach vertragener Qualität |
| W18 | 5-km-Tempoabschnitte | Wettkampftempo | E | Spezifisch, Taper | 5 km | high | 4x2: 34/8; 5x2: 38/10 | 4x2 | 7–8 | Referenz gleiche Distanz nötig |
| W19 | 10-km-Tempoabschnitte | Wettkampftempo | E | Spezifisch, Taper | 10 km | high | 3x4: 36/12; 4x4: 42/16 | 3x4 | 6–7 | Referenz gleiche Distanz nötig |
| W20 | HM-Tempoabschnitte | Wettkampftempo | E | Spezifisch | HM | high | 2x8: 39/16; 2x9: 41/18 | 2x8 | 5–6 | nur nach vertragener Qualität; Referenz gleiche Distanz nötig |
| W21 | Marathon-Anstrengungsabschnitte | Wettkampftempo | E | Spezifisch | M | high | 2x10: 43/20; X-2x10-in-long: 125/20 | 2x10 | 4–5 | nur nach vertragener Qualität; Referenz gleiche Distanz nötig |
| W22 | Progressionslauf | Progression | E | Basis, Aufbau, Spezifisch | alle | demanding | 5: 35/5; 7: 35/7 | 5 | 4–5 | – |
| W23 | Zügiger Progressionslauf | Progression | X | Aufbau, Spezifisch | alle | high | 8: 43/8; 10: 43/10 | 8 | 5–7 | nur nach vertragener Qualität |
| W24 | Wettkampf | Wettkampf | I | Rennen | alle | high | race: 0/0 | race | 7–10 | – |

| Feld | Inhalt |
|---|---|
| Einschränkungen, Risiken | Start-Varianten sind S4-Beispiele, keine Mindestdosen. W12 startet mit 8 min Schwelle, W13 mit 3 × 3 min. W21 (Marathon-Anstrengung) und W20 (HM-Tempo) brauchen eine Referenz derselben Distanz und vertragene Qualität; ohne Referenz fallen sie weg. W24 (Wettkampf) liegt ausserhalb der Trainingsdeckel, aber innerhalb der Sicherheitsprüfung. |
| Frage | Sind Inhalte, Varianten, Reihenfolge, Phasen und die RPE-Zuordnung je Vorlage fachlich korrekt? Fehlt eine Vorlage, die für Freizeit-Marathonläufer wichtig ist (z. B. Long Run mit Endbeschleunigung, Hügel)? Bitte Abweichungen je W-Nummer notieren. |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich (W-Nummern): ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### E. RPE- und Pace-Bereiche

#### SW-24 (P) – CP-RPE-Skala und Zuordnung

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Eigene Skala CP-RPE 0–10 (`cp-0-10-v1`). Zuordnung: Gehen 1–2 · locker 1–3 · Erholung 1–2 · moderat (Progression) 4–5 · Marathon-Anstrengung 4–5 · HM-Tempo 5–6 · Steigerungen 5–6 · Schwelle 6–7 · kurze aerobe Intervalle 6–7 · 10-km-Tempo 6–7 · aerobe Intervalle und 5-km-Tempo 7–8 · Wettkampf 7–10. Belastungseinheit sRPE-AU = Minuten × RPE, nur wenn RPE angegeben. Feedback: RPE ≥ 7 bei lockerem Lauf oder ≥ 9 bei jeder Einheit gilt als negativ. |
| Parameter | siehe Vorlagentabelle |
| Quelle | S4 §3.3; Zone-Methods-Review 2021 (Messmethode bestimmt Verteilung) |
| Klasse | K/H |
| Einschränkungen, Risiken | Die Skala ist nicht gegen Borg CR-10 validiert; Nutzer verwechseln RPE und Pace. |
| Frage | Ist die RPE-Zuordnung je Trainingsart plausibel und für Laien verständlich? Sind die Schwellen für «negatives Feedback» sinnvoll? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-15 (P) – Pace-Bereiche

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Lockerer Lauf: ±4 % um den Median vergleichbarer beobachteter Läufe. Wettkampftempo: ±2,5 % um eine Referenz *derselben* Distanz. Referenz älter als 56 Tage → keine exakte Pace (`PACE_REFERENCE_MISSING`). Keine VDOT-Schwellenpace, keine Pace aus Wunschzeit; ohne Referenz steuert nur RPE. |
| Parameter | `observedEasyPaceBand = 0,04` · `racePaceBand = 0,025` · `referenceReviewDays = 56` |
| Quelle | S4 §3.3, C06; Scudamore 2018 (VDOT-Paces weichen ab), Faude 2009 |
| Klasse | H |
| Einschränkungen, Risiken | In allen Simulationsprofilen fehlte eine passende Wettkampfreferenz → Qualität RPE-gesteuert. |
| Frage | Sind die Bänder sinnvoll? Ist der Verzicht auf berechnete Schwellen- und Intervallpaces richtig? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### F. Periodisierung, Entlastung und Taper

#### SW-13 (P) – Phasenkalender

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Phasen werden rückwärts vom Renndatum geplant: Basis → Aufbau → Spezifisch → Taper → Rennwoche. Bei kurzem Vorlauf schrumpft zuerst die Basis, dann Aufbau/Spezifisch bis zu ihrem Minimum, nie darunter; ist auch das zu kurz → `RACE_PREPARATION_GAP` (keine Kompression). Einführungsprofile bleiben in der Basisphase. |
| Parameter | Wochen Basis/Aufbau/Spezifisch – Referenz: 5 km 2/3/2 · 10 km 3/4/3 · HM 4/5/4 · M 5/6/5; Minimum: 5 km 2/2/2 · 10 km 2/3/2 · HM 3/4/3 · M 4/5/4 |
| Quelle | S4 §6.1; Block-Periodization 2019 (geringe Studienqualität) |
| Klasse | K (Prinzip), H (Wochen) |
| Einschränkungen, Risiken | Phasenwechsel ändert in der Simulation vor allem die erlaubten Vorlagen, nicht den Umfang. |
| Frage | Sind Phasenlängen und das Verhalten bei zu kurzem Vorlauf angemessen? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-12 (P) – Taper

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Taperdauer und Reduktion gegenüber der repräsentativen Basis: 5 km 7 Tage −30 % · 10 km 7 Tage −35 % · HM 10 Tage −40 % · Marathon 17 Tage, erste Taperwoche −27,5 %, letzte Woche −50 %. Nur vertraute Reize in der kleinsten Variante, keine neue Vorlage. |
| Parameter | `taper` (Fenster S4: 5–10 / 5–10 / 7–14 / 14–21 Tage, jeweils Mitte gewählt) |
| Quelle | `taper-2023` (Wang, Metaanalyse), S2-17 Bosquet 2007, Smyth & Lawlor 2021 (Freizeitmarathon, Beobachtung) |
| Klasse | E (Prinzip), H (Werte) |
| Einschränkungen, Risiken | Simulation (Befund F6): Bei Rennen am **Sonntag** hat die Rennwoche −51 % (4 × 30 min locker vor dem Rennen). Bei Rennen am **Montag** wirkt die −50-%-Stufe nur in der Rennwoche (nur das Rennen); die Woche davor bleibt bei −27,5 %. |
| Frage | Sind die Werte innerhalb der Literaturfenster sinnvoll? Ist ein lockerer Lauf am Vortag des Marathons gewollt? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-11 – Unterbruch und Wiedereinstieg (nicht medizinisch)

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Ab 7 Tagen Unterbruch wird die Basis neu geprüft; ab 14 Tagen Stufe R (wie Einführung, keine alte Qualitätsdosis). Ein bestätigter Unterbruch unterscheidet sich von fehlender Synchronisation. Medizinischer Wiedereinstieg: siehe medizinischer Katalog (MED-06). |
| Parameter | `interruptionReviewDays review 7 / noOldQuality 14` |
| Quelle | S5 AD-13 |
| Klasse | H |
| Einschränkungen, Risiken | Keine Unterscheidung nach Ursache (Ferien, Krankheit, Verletzung). |
| Frage | Sind die Grenzen 7/14 Tage geeignet? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### G. Wettkampfziele und Leistungsniveaus

#### SW-25 (P) – Matrix Ziel × Stufe

| Ziel | Stufe I (Einführung) | Stufe E (etabliert) | Stufe X (erfahren) | Wettkampftempo-Vorlage | Taper |
|---|---|---|---|---|---|
| 5 km | W02–W04, W07; Long Run ≤ 45 min / 6 km; keine Qualität | W04–W09, W11–W13, W15–W16, W22; Long Run ≤ 75 min / 12 km | zusätzlich W14, W17, W23 (nach vertragener Qualität); ≤ 90 min / 15 km | W18 (mit 5-km-Referenz) | 7 Tage, −30 % |
| 10 km | wie 5 km; Long Run ≤ 50 min / 7 km | Long Run ≤ 90 min / 14 km | ≤ 105 min / 17 km | W19 | 7 Tage, −35 % |
| Halbmarathon | Long Run ≤ 60 min / 8 km | Long Run ≤ 120 min / 19 km | W10 möglich; ≤ 145 min / 24 km | W20 (nur nach vertragener Qualität) | 10 Tage, −40 % |
| Marathon | Long Run ≤ 60 min / 8 km | Long Run ≤ 150 min / 26 km | W10 möglich; ≤ 180 min / 32 km; W21-X im Long Run | W21 (nur nach vertragener Qualität) | 17 Tage, −27,5 % / −50 % |

Der Planer wählt Qualität deterministisch nach Ziel, Phase, Eignung und Dosis (in der Simulation: W22, W11, W13, W12).
Eine Einführung über den Plan-Check nimmt in der Basisphase W22, sonst 5 km W15, Marathon W22, übrige Ziele W13.

| Feld | Inhalt |
|---|---|
| Frage | Ist die Matrix für jede Kombination plausibel? Insbesondere: Ist ein Marathon- oder HM-Plan für Stufe I überhaupt sinnvoll (Long Run ≤ 60 min)? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### H. Fussball und Lauftraining

#### SW-09 (P) – Kombination Fussball und Laufen

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Spiel = hohe Last; Fussballtraining ohne bestätigte leichte Intensität = unbekannte Last (wie hoch behandelt); andere Sportarten = unbekannt. Am Tag davor und danach keine Qualität und kein Long Run (SW-23). Lauftage neben Fussball erhalten lockere bzw. Erholungsläufe (W06). Fussball wird nie in km umgerechnet und nie verschoben. |
| Parameter | – |
| Quelle | `football-concurrent-2021`, `football-concurrent-2024` (Reviews, keine Studie zu Marathon + Fussball), Malamud/Ribeiro |
| Klasse | K (Prinzip), H (Abstand) |
| Einschränkungen, Risiken | Simulation: **P2b** Marathon, 1 × Fussballtraining Dienstag, Lauftage Mo/Mi/Fr/Sa → **0 Qualitätseinheiten in 21 Wochen** (Long Run vorhanden). Mit Lauftagen Mi/Do/Sa/So (P2c) oder Mo/Do/Sa (P2d) entstehen **20** Qualitätseinheiten. **P2** Fussball Di/Do + Spiel Fr → nur W06 25 min, 75 min/Woche, **kein Long Run** über 16 Wochen. 1.1.0 plant in P2b 20 Qualitätseinheiten, aber ohne Rücksicht auf benachbarte harte Tage. |
| Frage | Ist der Abstand fachlich angemessen? Ist die Option «Long-Run-Garantie für Marathon/HM ab Aufbauphase, benachbartes Fussballtraining gilt dann als leicht» (PO-D1 Option B) vertretbar? Darf ein Fussballtraining als «leicht» gelten, wenn die Person das bestätigt? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### I. Adaptive Trainingsanpassungen

#### SW-26 (P) – Reaktionsmatrix des Plan-Checks

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Bereich: offene, unverknüpfte Einheiten von morgen bis heute + 6; heute nur Hinweis. Reihenfolge: (1) Sicherheit – Stopp: nur Hinweis, keine Planänderung; «hold»: fordernde Einheiten streichen; «reduced»: fordernde Einheiten → Erholungslauf 20 min; kein Check-in: keine neue fordernde Einheit. (2) Neuer Termin neben fordernder Einheit → lockerer Lauf. (3) Lastsignal – negatives Feedback der letzten 7 Tage (Schmerz ≠ keiner, müde/sehr müde, RPE ≥ 7 locker, RPE ≥ 9) oder Distanzsprung (SW-02) oder 7-Tage-Laufzeit > 1,05 × Basis → nächste fordernde Einheit locker. (4) Wachstum nur ohne (1)–(3), mit frischem Check-in «normal», E/X: nächste Variante nach 2 Vertragenen **oder** Einführung ≤ 9 min (≥ 7 Tage nach letzter Qualität) **oder** Long Run +5 min nach 2 vertragenen Long Runs, innerhalb der Deckel. Nie: Nachholen verpasster Einheiten, zwei Achsen gleichzeitig, Wachstum aus geplanter Last. Jede Änderung: Vorschau (30 min gültig) → Bestätigung; Rücknahme solange die Ersatzeinheit offen und unverknüpft ist. |
| Parameter | `reviewHorizonDays = 6` · `previewTtlMinutes = 30` · `readinessFreshnessHours = 24` |
| Quelle | S5 AD-06–AD-19 |
| Klasse | K (Sicherheitsvorrang), H (Werte) |
| Einschränkungen, Risiken | Ohne regelmässige Plan-Checks bleibt der Plan statisch. Ein müder Check-in verhindert Wachstum, ändert den Plan aber nur auf Bestätigung. |
| Frage | Sind Reihenfolge, Auslöser und Reaktionen fachlich angemessen? Fehlt ein Auslöser (z. B. mehrere verpasste Einheiten)? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### J. Evidenzeinstufung

#### SW-16 – Einstufung ausgewählter Quellen

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Vorschlag S1: Malamud/Smukas und Faude als Review (nicht systematisch), Scudamore als Validierungsvergleich, INTERLIVE als Review/Metaanalyse + Expertenstatement. Bibliografische Korrekturen sind umgesetzt (Kjerland, Kaufmann, Fredette, Wang). |
| Quelle | S1 «Metadatenkorrekturen» |
| Frage | Teilen Sie diese Einstufungen? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### K. Beispielpläne und Simulationsbefunde

#### SW-17 (P) – Plausibilität der Beispielpläne

Grundlage: [CP_SCIENTIFIC_SIMULATION_9_5D7B.md](CP_SCIENTIFIC_SIMULATION_9_5D7B.md) (21 synthetische Profile, vollständige
Planverläufe, Vergleich 1.1.0/2.0.0) und [PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md](../../PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md).
Bitte insbesondere die folgenden Befunde beurteilen. Keiner davon ist ein Softwarefehler; alle folgen aus den Regeln oben.

| Befund | Beobachtung (synthetisch) | Betroffene Regel | Frage |
|---|---|---|---|
| F1 | Marathon + 1 × Fussball (Di), Lauftage Mo/Mi/Fr/Sa: 0 Qualität in 21 Wochen; andere Lauftage: 20 | SW-09, SW-23 | Akzeptabel, wenn die App erklärt, welche Lauftage Qualität ermöglichen? |
| F2 | Marathon E: Long Run flach 110 min (≈ 20,6 km), Woche flach 245 min; 1.1.0: 44 → 76 km, Long Run bis 29 km | SW-07, SW-21 | Reicht bestätigtes Wachstum (+5 min) für die Marathonvorbereitung? |
| F3 | Einsteiger 10 km mit beobachteten 2 × 20–25 min/Woche: Plan 1 × 25 min/Woche | SW-21, SW-19 | Soll die bestehende Häufigkeit erhalten bleiben? |
| F4 | «Einsteiger»-Marathon (3 Wochen × 2 Läufe): Stufe E, Long Run höchstens 45 min / 7 km, 16 Qualitätseinheiten, **kein** Hinweis `RACE_PREPARATION_GAP` | SW-08, SW-13, SW-25 | Ist ein Marathonplan mit 7 km längstem Lauf ohne Warnung vertretbar? (PO-D2) |
| F5 | Verteilung locker/moderat/intensiv 92,6–100 % / 0–4,2 % / 0–4,4 %; fordernde Hauptarbeit 1–9 min/Woche | SW-05, SW-07 | Ist die sehr lockere Verteilung angemessen? |
| F6 | Marathon am Montag: letzte −50-%-Stufe nur in der Rennwoche | SW-12 | Taperlogik anpassen? |
| F7 | Marathon + Fussball Di/Do + Spiel Fr: 16 Wochen nur 3 × 25 min Erholungslauf, kein Long Run | SW-09, PO-D1 | Soll ein Marathonplan in diesem Fall überhaupt erstellt werden? |
| F8 | Müdigkeit + leichte Beschwerden: Woche 1 reduziert (3 × W04), ab Woche 2 vorläufig normal; vor jeder fordernden Einheit neuer Check-in nötig | SW-26, MED-04 | Angemessen? |

| Feld | Inhalt |
|---|---|
| Frage | Sind die Wochenstrukturen der Beispielpläne für die jeweiligen Profile plausibel? Welche Befunde F1–F8 müssen vor dem Pilot, welche vor einer allgemeinen Freigabe geändert werden? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich (Befunde): ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### L. Zielkonflikte und Lösungsvarianten (Konzept Phase 9.5d.8)

Hintergrund: Simulationsbefunde F1, F2, F4 und F7. Ursachen, Varianten und Teilphasen stehen in der [Roadmap 9.5d.8](CP_SCIENTIFIC_9_5D8_CONCEPT.md). Gefragt ist hier, welche Varianten fachlich vertretbar sind und mit welchen Werten. Keine davon ist umgesetzt.

#### SW-27 – Fussballintensität und Nutzerpriorität (F1, F7)

> **Zurückgestellt (PO-D18 «Running First», 21.12.2026):** Fussballplanung gehört zum späteren optionalen CP-Multisport-Modul (`docs/TECHNICAL_BACKLOG.md`). Für Engine 2.1.0 keine Beurteilung nötig; die heutige konservative Regel (SW-09) bleibt für vorhandene Fussballangaben unverändert.

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Fussballtraining ohne Angabe gilt immer als «unbekannt» und damit wie eine harte Belastung; das Spiel gilt als «hoch». Am Tag davor und danach wird kein Long Run und keine Qualität geplant. Eine Nutzerpriorität (Fussball / ausgewogen / Laufziel) gibt es nicht. |
| Parameter | Nachbartag-Sperre ±1 Kalendertag, symmetrisch; Einstufung Training `unknown`, Spiel `high` |
| Quelle | S5 AD-11 Schritt 5 (Nutzerpriorität), AD-12 (Training «bestätigt leicht»); `football-concurrent-2021`, `football-concurrent-2024` |
| Klasse | H (Regel), Evidenz nur indirekt (Fussball-Lauf-Kombination ist eine Forschungslücke, S1) |
| Einschränkungen, Risiken | Simulation: Fussball Di + Lauftage Mo/Mi/Fr/Sa → 0 Qualität in 21 Wochen; mit «leicht» 20. Selbstauskunft «leicht» kann die Last unterschätzen. |
| Frage | Darf ein vom Nutzer als «leicht» bestätigtes Fussballtraining wie ein lockerer Lauf behandelt werden (keine Sperre der Nachbartage)? Welche Abstufung ist sinnvoll (leicht / normal / intensiv)? Ist eine Nutzerpriorität «Laufziel zuerst» fachlich vertretbar und unter welchen Bedingungen? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-28 – Long Run neben Fussball und lockere Läufe neben Fussball (F7)

> **Zurückgestellt (PO-D18 «Running First», 21.12.2026):** Fussballplanung gehört zum späteren optionalen CP-Multisport-Modul (`docs/TECHNICAL_BACKLOG.md`). Für Engine 2.1.0 keine Beurteilung nötig; die heutige konservative Regel (SW-09) bleibt für vorhandene Fussballangaben unverändert.

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Long Runs (W07–W10) gelten als «fordernd» und unterliegen derselben Nachbartag-Sperre wie Intervalle. Lockere Läufe neben Fussball werden Erholungsläufe W06 mit höchstens 25 min. |
| Parameter | W06-Varianten 20/25 min; Wochenhülle 1,05 × Basis |
| Quelle | S5 AD-11 Schritt 4/6, S6 C07, S4 W06 |
| Klasse | H |
| Einschränkungen, Risiken | Simulation: Training Di/Do + Spiel Fr, Lauftage Mo/Mi/Sa → 16 Wochen je 3 × 25 min, kein Long Run. Mit Lauftag So statt Sa: Long Run 110 min jede Woche. |
| Frage | (a) Darf ein **lockerer** Long Run am Tag **vor** einem Fussballtraining (nicht vor einem Spiel) liegen, wenn der Check-in frisch und unauffällig ist? (b) Bleibt der Tag nach einem Spiel für Long Runs immer gesperrt? (c) Dürfen lockere Läufe neben einem Fussballtraining normale Dauer (bis Wochenbudget) haben statt höchstens 25 min? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-29 (P) – Progression im Marathonplan: Easy-Volumen, Rebasing, Korridor (F2, PO-D12 B)

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Der Plan ist flach: Long Run = zuletzt gelaufene Dauer (D30, gedeckelt), Wochenbasis aus dem 28-Tage-Median zum Erstellungszeitpunkt. Wachstum nur über bestätigte Plan-Checks: Long Run +5 min nach zwei vertragenen Ausführungen, Qualität +1 Wiederholung/+1–2 min. Die in S4 §5.4 genannten Achsen Easy-Volumen und Frequenz sowie eine Neuberechnung der Wochenbasis sind **nicht** umgesetzt. |
| Parameter | `longRunStepMinutes = 5` · `progressAfterToleratedOccurrences = 2` · `weeklyEnvelopeReviewRatio = 1,05` |
| Quelle | S4 §5.4, S5 AD-15, S6 C03–C05; `load-injury-2025`; `doherty-marathon-2020` |
| Klasse | H |
| Einschränkungen, Risiken | Simulation P1: Woche flach 245 min, Long Run flach 110 min (≈ 20,6 km). Rechnerische Obergrenze bei lauter bestätigten Schritten: Long Run ≈ 140 min (≈ 26 km), Woche ≈ 275 min. 1.1.0 plante bis 29 km Long Run. |
| Frage | (a) Reicht dieser Korridor für die Marathonvorbereitung eines etablierten Freizeitläufers? (b) Sollen die Achsen Easy-Volumen (+2–5 min) und eine Neuberechnung der Wochenbasis beim Plan-Check ergänzt werden? (c) Ist es vertretbar, den möglichen Korridor als «vorläufig, nur nach Bestätigung» anzuzeigen? (d) Ist ein Schritt von +5 min angemessen, oder soll er von der Long-Run-Dauer abhängen? (e) Muss etwas davon **vor** dem Ein-Personen-Pilot umgesetzt sein? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-30 – Zielcheck: Mindestkorridor je Ziel und Aufbauplan (F4, PO-D2 C)

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Ein Hinweis «Vorbereitungslücke» entsteht für Stufe E/X nur aus der verfügbaren Zeit, für I/R bei HM/Marathon immer. Ob der erreichbare Long Run und Wochenumfang zum Ziel passt, wird nicht geprüft; es gibt dafür keine Zielwerte, nur Obergrenzen. |
| Parameter | – (neue Werte nötig) |
| Quelle | S4 §6.1 (Warnung statt Kompression), S6 C02; PO-D2 C (Aufbauplan ohne falschen Wettkampfbereitschaftsanspruch) |
| Klasse | H |
| Einschränkungen, Risiken | Simulation P3b: Einsteiger mit 3 Wochen × 2 Läufen erreicht Stufe E und erhält einen Marathonplan mit höchstens 45 min / 7 km Long Run und 16 Qualitätseinheiten, ohne Hinweis. |
| Frage | (a) Welcher bis zum Taper **erreichbare** Long Run (min/km) und welcher Wochenumfang sind je Ziel (HM, Marathon) mindestens nötig, damit der Plan nicht als «Aufbauplan» gilt? Bitte als Ampel: ausreichend / knapp / nicht ausreichend. (b) Soll ein Aufbauplan Wettkampftempo-Einheiten (W18–W21) ausschliessen? (c) Soll eine Stufe E aus weniger als 4 beobachteten Wochen für HM/Marathon vorsichtiger behandelt werden? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

### M. Running Core der Engine 2.1.0 (Phase 9.5d.8a, «Running First»)

Hintergrund: PO-Entscheid D18 und das [Running-Core-Audit 9.5d.8a](CP_SCIENTIFIC_RUNNING_CORE_AUDIT_9_5D8A.md) mit
10 synthetischen Läuferprofilen (R1–R10) und Varianten. Keine der Varianten ist umgesetzt; ohne Antwort bleiben die
heutigen Werte.

#### SW-31 – Zielzeit-Plausibilität und Wettkampftempo-Referenz aus anderer Distanz (RC-02, RC-03)

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Die Zielzeit wird gespeichert und validiert, aber nicht verwendet. Ein Wettkampftempo wird nur aus einem Ergebnis über **dieselbe** Distanz aus den letzten 56 Tagen abgeleitet; sonst `PACE_REFERENCE_MISSING` und Steuerung über RPE. |
| Parameter | `referenceReviewDays = 56`; keine Umrechnung zwischen Distanzen |
| Quelle | S3 §10, C06 (`referenceReviewDays`), S4 §4 (Pace-Bereiche); PO-D20 (Empfehlung: Zielzeit nur für Zielcheck und Anzeige) |
| Klasse | H |
| Einschränkungen, Risiken | Simulation: alle HM/M-Profile ohne Wettkampftempo, auch mit HM-Ergebnis 1:52 für Marathon 4:00 (R9). «Marathon 4:00» und «ohne Zielzeit» ergeben identische Pläne. Eine Umrechnung (z. B. Riegel-Formel) überschätzt die Marathonleistung bei geringem Umfang. |
| Frage | (a) Darf aus einem Ergebnis über eine **kürzere** Distanz ein Wettkampftempo-Band für die Zieldistanz abgeleitet werden? Wenn ja: welche Umrechnung, welcher Sicherheitsabschlag (z. B. +2–5 % auf die Pace) und welches Höchstalter des Ergebnisses? (b) Ab welcher Abweichung zwischen Zielzeit und umgerechneter Leistung gilt ein Ziel als «ambitioniert» bzw. «unrealistisch»? (c) Ist es richtig, dass die Zielzeit **nie** die Dosis erhöht (nur Zielcheck und Anzeige)? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-32 (P) – Zielspezifische Qualitätsverteilung (RC-04)

| Feld | Inhalt |
|---|---|
| Implementierte Regel | 5 km/10 km: aerobe Intervalle (W15–W17), Schwelle (W12–W14), Wettkampftempo (W18/W19) nur mit Referenz. HM/Marathon: überwiegend W22-Progression (5 min moderat) und Steigerungen (W11), Schwelle selten, kein Marathontempo ohne Referenz. Intensitätsverteilung in allen Profilen 92–98 % locker. |
| Parameter | Dosisgrenzen je Vorlage (SW-05, SW-14) unverändert; Häufigkeit max. 1 Qualität/Woche (X: 2) |
| Quelle | S4 §4.1, §5; Seiler/Kjerland (`seiler-intensity-2007`), Rosenblat 2025 (lockere Mehrheit, keine Pflichtquote) |
| Klasse | H |
| Einschränkungen, Risiken | Simulation R8 (Marathon 4:30): 10 × Progression, 4 × Steigerungen, 4 × Schwelle in 19 Wochen; 97,7 % locker. Ein HM-Sub-2h-Plan (R6) enthält kein HM-spezifisches Tempo. |
| Frage | (a) Welche Qualitätsarten sollen je Ziel in der spezifischen Phase vorherrschen (HM: Schwelle? Marathon: Marathontempo-Abschnitte im Long Run?)? (b) Ist eine Mindestanzahl zielspezifischer Einheiten pro Belastungswoche sinnvoll? (c) Ist der Anteil von 92–98 % locker für Freizeitläufer angemessen oder zu konservativ? (d) Dürfen Marathontempo-Abschnitte RPE-gesteuert (ohne Pace-Referenz) geplant werden? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-33 (P) – Einsteiger: Häufigkeit gegen Wochenhülle, Intervalle für selbsterklärte Einsteiger (RC-06)

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Stufe I plant Einführungseinheiten von 25 min. Die Wochenhülle (1,05 × beobachtete Basis) kürzt die **Anzahl** der Einheiten, nicht ihre Dauer. Eine selbsterklärte Einsteigerin mit Stufe E (genug beobachtete Läufe) erhält Intervalle und Schwelle wie Erfahrene. |
| Parameter | Einführung 25 min; `weeklyEnvelopeReviewRatio = 1,05`; W06 20/25 min |
| Quelle | S4 §3.4, §5.3 (Wochenhülle, C04); SW-08, SW-21 |
| Klasse | H |
| Einschränkungen, Risiken | Simulation R1: beobachtet 2 × 20–25 min → Plan **1 × 25 min pro Woche** über 11 Wochen (Rückschritt in der Häufigkeit). R3 (10 km, selbsterklärt Einsteiger, Stufe E): 3 Intervall- und 4 Schwelleneinheiten. |
| Frage | (a) Soll bei Einsteigern die Häufigkeit (2–3 Einheiten) erhalten und stattdessen die Dauer gekürzt werden (z. B. 2 × 20 min statt 1 × 25 min)? (b) Sollen Intervalle für selbsterklärte Einsteiger erst nach einer Einführungsphase (z. B. 4 Wochen Steigerungen/Fahrtspiel) zulässig sein? (c) Welche Mindestdauer einer Einsteigereinheit ist sinnvoll (15/20 min, Gehpausen)? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

#### SW-34 – Kurze Historie unter 4 Wochen (RC-08)

| Feld | Inhalt |
|---|---|
| Implementierte Regel | Die Basis stammt aus dem Median der letzten 28 Tage und dem längsten Lauf der letzten 30 Tage. Drei beobachtete Wochen wirken wie acht; es gibt nur den Hinweis `HISTORY_PARTIAL`, ohne Wirkung auf Dosis oder Stufe. |
| Parameter | Beobachtungsfenster 28/30 Tage (SW-01) |
| Quelle | S3 §10 (Beobachtungsfenster); SW-01, SW-18 |
| Klasse | H |
| Einschränkungen, Risiken | Simulation R8-H3: identischer Plan wie R8 mit 8 Wochen Historie. R7-LOW: Einsteigerin mit kurzer Historie erhält Marathonplan (Long Run 40–45 min, 20 Qualitätseinheiten) ohne Hinweis. |
| Frage | (a) Soll eine Historie unter 4 Wochen die Stufe begrenzen (z. B. höchstens R) oder Wettkampftempo und Intervalle bis zur Bestätigung ausschliessen? (b) Reicht ein sichtbarer Hinweis «Basis noch kurz – Plan wird nach 4 Wochen überprüft»? (c) Gilt das für alle Ziele oder nur für HM/Marathon? |
| Entscheid | ☐ akzeptiert ☐ Anpassung erforderlich: ______ ☐ abgelehnt · Pilot vertretbar: ☐ ja ☐ nein |

## 5. Antwortbogen (Übersicht)

| ID | Thema | (P) | akzeptiert | Anpassung | abgelehnt | Pilot vertretbar |
|---|---|---|---|---|---|---|
| SW-01 | Beobachtungsfenster | P | ☐ | ☐ | ☐ | ☐ |
| SW-02 | Distanzsprung | P | ☐ | ☐ | ☐ | ☐ |
| SW-03 | Persönlicher Long-Run-Deckel | P | ☐ | ☐ | ☐ | ☐ |
| SW-04 | Absolute Long-Run-Deckel | P | ☐ | ☐ | ☐ | ☐ |
| SW-05 | Qualität: Dosis, Häufigkeit | P | ☐ | ☐ | ☐ | ☐ |
| SW-06 | Zweite Qualität X | – | ☐ | ☐ | ☐ | ☐ |
| SW-07 | Progression | P | ☐ | ☐ | ☐ | ☐ |
| SW-08 | Basisstufen, Einsteiger | P | ☐ | ☐ | ☐ | ☐ |
| SW-09 | Fussball | P | ☐ | ☐ | ☐ | ☐ |
| SW-10 | Entlastung | P | ☐ | ☐ | ☐ | ☐ |
| SW-11 | Unterbruch | – | ☐ | ☐ | ☐ | ☐ |
| SW-12 | Taper | P | ☐ | ☐ | ☐ | ☐ |
| SW-13 | Phasen | P | ☐ | ☐ | ☐ | ☐ |
| SW-14 | Vorlagen W01–W24 | P | ☐ | ☐ | ☐ | ☐ |
| SW-15 | Pace-Bereiche | P | ☐ | ☐ | ☐ | ☐ |
| SW-16 | Evidenzeinstufung | – | ☐ | ☐ | ☐ | ☐ |
| SW-17 | Beispielpläne, Befunde F1–F8 | P | ☐ | ☐ | ☐ | ☐ |
| SW-18 | Datenqualität | – | ☐ | ☐ | ☐ | ☐ |
| SW-19 | Fehlende Daten | P | ☐ | ☐ | ☐ | ☐ |
| SW-20 | Widersprüche | – | ☐ | ☐ | ☐ | ☐ |
| SW-21 | Flacher Umfang, Wochenhülle | P | ☐ | ☐ | ☐ | ☐ |
| SW-22 | Lockerer Lauf, Erholungslauf | P | ☐ | ☐ | ☐ | ☐ |
| SW-23 | Platzierung harter Tage | P | ☐ | ☐ | ☐ | ☐ |
| SW-24 | CP-RPE | P | ☐ | ☐ | ☐ | ☐ |
| SW-25 | Matrix Ziel × Stufe | P | ☐ | ☐ | ☐ | ☐ |
| SW-26 | Adaptive Anpassungen | P | ☐ | ☐ | ☐ | ☐ |
| SW-27 | Fussballintensität, Priorität – **zurückgestellt (D18)** | – | – | – | – | – |
| SW-28 | Long Run neben Fussball – **zurückgestellt (D18)** | – | – | – | – | – |
| SW-29 | Progression Marathon (D12 B) | P | ☐ | ☐ | ☐ | ☐ |
| SW-30 | Zielcheck, Aufbauplan | – | ☐ | ☐ | ☐ | ☐ |
| SW-31 | Zielzeit, WK-Tempo aus anderer Distanz | – | ☐ | ☐ | ☐ | ☐ |
| SW-32 | Zielspezifische Qualitätsverteilung | P | ☐ | ☐ | ☐ | ☐ |
| SW-33 | Einsteiger: Häufigkeit, Intervalle | P | ☐ | ☐ | ☐ | ☐ |
| SW-34 | Kurze Historie < 4 Wochen | – | ☐ | ☐ | ☐ | ☐ |

Name, Qualifikation, Datum, Unterschrift der Fachperson: ____________________________

**Folge einer Antwort «Anpassung erforderlich»:** Jede Parameter- oder Regeländerung ist eine Codeänderung mit Tests und
Review in einer eigenen Phase (vorgesehen: 9.5d.8). Ohne diese Phase bleiben die Werte unverändert; siehe PO-Entscheid D9.
