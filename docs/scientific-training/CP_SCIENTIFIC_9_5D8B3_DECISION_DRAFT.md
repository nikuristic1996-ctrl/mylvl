# Coach Peki – Wissenschaftlicher Entscheidungsentwurf für die 13 Running-First-Bausteine (Phase 9.5d.8b.3)

Stand: 22.12.2026 · Basis: `main` `9e7d2df46844b1a09a067b622f70ff4a8becead3` · Engine `2.0.0` · alle 13 Bausteine
`not_approved`, alle Parameter `null`.

> **NICHT FREIGEGEBEN – alle Vorschläge haben den Status `not_approved`.** Kein Wert in diesem Dokument ist
> freigegeben, aktiviert oder in der Engine umgesetzt. Eine Produktfreigabe durch den PO ersetzt keine erforderliche
> sportwissenschaftliche oder medizinische Freigabe. Freigabevorlage für die ersten Entscheidungen:
> [Paket A](CP_SCIENTIFIC_9_5D8B3_PACKAGE_A.md) (dort zusätzlich die Vertragslücken F-10 bis F-12).
>
> **Korrigiert nach unabhängigem Review (22.12.2026):** [Korrekturdokument](CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md)
> mit reproduzierbaren Profilen, F6-Analyse und Korrekturspezifikation, Wochendefinition A1, vollständigem
> Quellenverzeichnis Q1–Q20 (Prüfstatus) und Simulation des erreichbaren Umfangs. Wo dieser Entwurf und das
> Korrekturdokument abweichen, gilt das Korrekturdokument. Nachreview-Korrekturen und die technische Spezifikation
> [8b.4a (F6/B-2)](CP_SCIENTIFIC_9_5D8B4A_F6_B2_SPEC.md) sind dort verlinkt.
>
> **Status: Entwurf zur Prüfung.** Dieses Dokument ist **keine Freigabe** und ersetzt weder die sportwissenschaftliche
> Prüfung (SW-…) noch die medizinische Prüfung (MED-…) noch einen PO-Entscheid. Es ändert keinen Code, keinen Parameter
> und keine Engine-Version. Alle Zahlen in §3 sind **Vorschläge**. Jeder Vorschlag ist gekennzeichnet:
> **[E]** aus Evidenz ableitbar, **[K]** Expertenkonsens/Coaching-Praxis, **[S]** sicherheitsorientierte Annahme,
> **[P]** Produktentscheid ohne direkte Evidenz, **[MED]** braucht medizinische Beurteilung.

---

## 0. Kurzfassung

- **Keiner der 13 Bausteine lässt sich mit konkreten Schwellen rein aus der Literatur ableiten.** Gut belegt sind nur
  Prinzipien:
  - Taper wirkt (Bosquet 2007, Wang 2023);
  - Umfang, Häufigkeit und lange Läufe hängen mit der Marathonleistung zusammen (Doherty 2020, Fokkema 2020);
  - einzelne Distanzsprünge sind mit Überlastungsverletzungen assoziiert (Frandsen 2025);
  - Laufanfänger verletzen sich pro Laufstunde häufiger (Videbæk 2015);
  - Riegel-artige Umrechnungen sind bis zum HM brauchbar, für den Marathon bei Freizeitläufern zu optimistisch
    (Vickers & Vertosick 2016).
- **Am besten vorbereitet** sind die Bausteine, die nur anzeigen oder ausschliesslich bremsen:
  - `short_history`, `progression_corridor`, `goal_capacity_check` / `build_up_plan` und `goal_time_check`;
  - dazu die Bestätigung der heutigen Entlastungswerte (`deload_and_taper`). Der Taper wird **nicht** pauschal
    bestätigt: Befund F6 (Kalenderzuordnung) betrifft alle vier Distanzen und ist ein verbindlicher technischer
    Korrekturpunkt vor **jedem** Scientific-Pilot.
- **Am wenigsten vorbereitet** sind die Bausteine, die Intensität oder Tempo verändern: `pace_from_reference` und
  `race_specific_quality`. Ihre Kalibrierung für Freizeitläufer ist offen.
- **Lücken in den Verträgen** (Details §1.3):
  - Für `pace_from_reference` fehlen Parameter für die zulässigen Distanzpaare und die Umrechnungsformel.
  - Für `beginner_plan` fehlt eine Mindestdauer pro Einheit.
  - Der Mindestkorridor von `goal_capacity_check` kollidiert mit den bestehenden Long-Run-Deckeln (SW-04).
- **Empfohlene erste Freigabevorlage** (§5.3): **Paket A**, bestehend aus SW-34, SW-30 mit MED-19, SW-29(c) für die
  Korridoranzeige, SW-10 als Bestätigung und SW-12 mit unveränderten Parametern plus technischem F6-Fix vor jedem
  Scientific-Pilot. Diese Punkte erhöhen keine Trainingsbelastung, klären
  aber den Kern von PO-D12 B («flache Marathonplanung vor dem Pilot klären») und PO-D2 C.

---

## 1. Analyse der bestehenden Unterlagen

### 1.1 Geprüfte Unterlagen

| Unterlage | Ort | Genutzt für |
|---|---|---|
| Konzept 9.5d.8, Bausteine R1–R8, A1–A5, Akzeptanztests AT8-01–AT8-21 | PR #74, `approvals/CP_SCIENTIFIC_9_5D8_CONCEPT.md` | Ziele, Abhängigkeiten, Akzeptanzkriterien |
| Sportwissenschaftlicher Prüfkatalog SW-01–SW-34 | PR #74, `approvals/CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md` | heutige Regeln, Parameter, offene Fragen |
| Medizinischer Prüfkatalog MED-01–MED-19 | PR #74, `approvals/CP_SCIENTIFIC_MEDICAL_REVIEW.md` | MED-19 (Aufbauplan), Sicherheitslogik |
| PO-Entscheide D1–D20 | PR #74, `approvals/CP_SCIENTIFIC_PO_DECISIONS.md` | entschiedene Rahmenbedingungen (D2 C, D12 B, D15–D17, D19 C, D20 A) |
| Running-Core-Audit (RC-01–RC-12, Profile R1–R10) | PR #74, `approvals/CP_SCIENTIFIC_RUNNING_CORE_AUDIT_9_5D8A.md` | Ist-Verhalten, Simulationswerte |
| Framework S1–S6 (Quellenaudit, Regelwerk, Bibliothek, Adaption) | `docs/scientific-training/` | Evidenzbasis, Kandidatenwerte (S4 §5–6) |
| Validierung 9.5d.8b.2a, Abschnitt 5 | PR #75, `CP_SCIENTIFIC_9_5D8B2A_VALIDATION.md` | Zuordnung Baustein → Fachentscheid → AT8 |
| Bausteinverträge | `shared/domain/peki/scientific/runningFoundations.ts` | Parameter-Slots, Invarianten |

### 1.2 Bereits ausreichend vorbereitet

- **PO-Entscheide:**
  - Alle für die Bausteine nötigen PO-Entscheide sind gefallen: D2 C, D12 B, D15 A, D16 A, D17 A, D19 C, D20 A.
  - Offene PO-Entscheide gibt es nicht; neue entstehen erst aus Fachantworten.
- **Invarianten:**
  - Jede Invariante ist je Baustein formuliert, z. B. «eine Wachstumsachse pro Plan-Check», «Zielzeit nie Dosis»,
    «Korridor nur Anzeige».
  - Die Freigabelogik ist technisch erzwungen (`foundationStatus`). Ein Baustein lässt sich einzeln aktivieren.
- **Testbarkeit:**
  - Für jeden Baustein existieren synthetische Akzeptanztests (AT8).
  - Die deterministische Vergleichsmatrix (252/252/216 Fälle) macht jede Abweichung gegenüber 2.0.0 nachweisbar.
- **Kandidatenwerte:** Für 6 der 13 Bausteine liegen sie im Framework bereits vor:
  - S4 §5.4: Easy +2–5 min, Long Run +5 min, Frequenz durch Umverteilung;
  - S4 §5.3: Hülle +5 %;
  - S4 §6.2: Entlastung alle 3–4 Wochen, −15–25 %;
  - S4 §6.3: Taperfenster je Ziel;
  - S3 §10: Beobachtungsfenster 28 Tage, Referenzalter 56 Tage.

### 1.3 Was tatsächlich fehlt

| # | Fehlende Information | Betrifft | Art |
|---|---|---|---|
| F-1 | **Mindestkorridor je Ziel** (erreichbarer Long Run, Wochenminuten) für die Ampel; heute gibt es nur Obergrenzen | `goal_capacity_check`, `build_up_plan` | SW-30, Produktentscheid |
| F-2 | **Konflikt Mindestkorridor ↔ Long-Run-Deckel:** Der Beobachtungsbefund «längster Lauf < 25 km ↔ langsamer» (Fokkema 2020) liegt bei 6:00–6:30 min/km bei 150–163 min und damit am oder über dem E-Marathon-Deckel (150 min / 26 km). «Ausreichend» darf nie mehr verlangen, als die Deckel erlauben. | SW-30 × SW-04 | Fachentscheid, Reihenfolge |
| F-3 | **Umrechnungsregel** (zulässige Distanzpaare, Formel/Exponent). Der Vertrag hat nur `safetyDiscount` und `maxReferenceAgeDays` | `pace_from_reference`, `goal_time_check` | Vertragslücke, SW-31 |
| F-4 | **Mindestdauer einer Einsteigereinheit** (SW-33 c) und Umgang mit Gehpausen; kein Slot im Vertrag | `beginner_plan` | Vertragslücke, SW-33 |
| F-5 | Ob **Marathontempo-Abschnitte RPE-gesteuert ohne Pace-Referenz** zulässig sind (SW-32 d); kein Slot | `race_specific_quality` | Vertragslücke, SW-32 |
| F-6 | Formulierung des Teilnahmehinweises ohne medizinische Aussage | `build_up_plan` | MED-19 |
| F-7 | Ob der feste Entlastungsrhythmus (4. Woche) bestehen bleibt oder bedarfsorientiert wird | `deload_and_taper` | SW-10 |
| F-8 | Der Schlüssel `long_run_progression` beschreibt inhaltlich die **Easy-Volumen-Achse** (A1/P1). Der Long-Run-Schritt (+5 min) existiert bereits in 2.0.0. Empfehlung: Umbenennung bei der Umsetzung prüfen (nur Dokumentation, keine Wirkung). | Benennung | Dokumentation |
| F-9 | Gilt `short_history` für alle Ziele oder nur für HM/M (SW-34 c)? | `short_history` | SW-34 |

---

## 2. Wissenschaftliche Prüfung

### 2.1 Methode

- **Quellen und Auswahl:**
  - Berücksichtigt wurden die bereits geprüften Quellen aus S1/S2 plus gezielt nachrecherchierte Primärquellen.
  - Bevorzugt wurden systematische Reviews, Metaanalysen und grosse prospektive Kohorten.
  - Jede neue Quelle wurde über PubMed, den Verlag oder ein institutionelles Repositorium bibliografisch bestätigt.
- **Grenzen der Prüfung:**
  - Es wurde keine formale GRADE-Bewertung durchgeführt.
  - Volltexte wurden nicht durchgehend gelesen. Zahlen, die nur aus dem Abstract stammen, sind entsprechend markiert.
  - **Keine Quelle liefert eine sichere Belastungsgrenze.** Beobachtungsbefunde sind Assoziationen, keine
    Kausalität.

### 2.2 Quellen und Kernaussagen

| ID | Quelle | Typ | Kernaussage für die Bausteine | Grenze |
|---|---|---|---|---|
| Q1 | Bosquet et al. 2007, *Med Sci Sports Exerc* 39:1358 ([PubMed 17762369](https://pubmed.ncbi.nlm.nih.gov/17762369/)) | Metaanalyse, 27 Studien | Grösster Effekt: ca. 2 Wochen Taper, Volumen −41–60 %, Intensität und Häufigkeit unverändert | verschiedene Ausdauersportarten, eher trainierte Athleten |
| Q2 | Wang et al. 2023, *PLoS One* ([PubMed 37163550](https://pubmed.ncbi.nlm.nih.gov/37163550/)) – S1 `taper-2023` | Metaanalyse | Taper ≤ 21 Tage, Volumen schrittweise −41–60 %, Intensität und Frequenz unverändert, wirksam für Zeitfahrleistung | überwiegend Männer, heterogene Sportarten |
| Q3 | Smyth & Lawlor 2021, *Front Sports Act Living* (S1, separate Quelle) | Beobachtung, > 158 000 Freizeitmarathons | konsequentere und bis 3 Wochen lange Taper mit besseren Zeiten assoziiert | Beobachtung, Selbstselektion |
| Q4 | Doherty et al. 2020, *J Sci Med Sport* ([PubMed 31704026](https://pubmed.ncbi.nlm.nih.gov/31704026/)) – S1 `doherty-marathon-2020` | Metaanalyse/Metaregression, 85 Studien | Wochendistanz, Anzahl Läufe pro Woche und grösste Wochendistanz mit schnellerer Marathonzeit assoziiert | überwiegend Beobachtungsdaten, keine Dosisgrenze |
| Q5 | Fokkema et al. 2020, *Scand J Med Sci Sports* ([PMC7496388](https://pmc.ncbi.nlm.nih.gov/articles/PMC7496388)) – S2-11 | prospektive Kohorte, 556 HM / 441 M | HM: > 32 km/Woche und längster Lauf > 21 km mit schnellerer Zeit assoziiert; M: < 40 km/Woche mit langsamerer Zeit (Wert «längster Lauf < 25 km» nicht erneut verifiziert); kein statistisch nachgewiesener Zusammenhang mit Verletzungen | Leistung, nicht Bereitschaft oder Sicherheit; eine Population |
| Q6 | Frandsen et al. 2025, *Br J Sports Med* ([PubMed 40623829](https://pubmed.ncbi.nlm.nih.gov/40623829/)) – S1 `load-injury-2025` | prospektive Kohorte, 5 205 Läufer | Distanzsprünge einzelner Läufe gegenüber dem längsten Lauf der letzten 30 Tage mit Überlastungsverletzungen assoziiert; Wochenvergleich nicht signifikant | Assoziation, Selbstbericht, überwiegend Männer |
| Q7 | Nielsen et al. 2014, *J Orthop Sports Phys Ther* ([AAU](https://vbn.aau.dk/da/publications/excessive-progression-in-weekly-running-distance-and-risk-of-runn)) | prospektive Kohorte, 874 Laufanfänger | > 30 % Wochensteigerung über 2 Wochen: Tendenz zu mehr distanzbezogenen Verletzungen (HR 1,59; 95 %-KI 0,96–2,66); Gesamtrate nicht verschieden | nicht signifikant, Anfänger |
| Q8 | Damsted et al. 2019, *J Orthop Sports Phys Ther* ([LIH](https://researchportal.lih.lu/en/publications/the-association-between-changes-in-weekly-running-distance-and-ru/)) | prospektive Kohorte, 261 HM-Vorbereitung | Steigerung der Wochendistanz um 20–60 % vs. < 20 %: höheres Verletzungsrisiko nach 21 Tagen | Beobachtung, kleines Kollektiv |
| Q9 | Buist et al. 2008, *Am J Sports Med* 36:33 ([RUG](https://research.rug.nl/en/publications/no-effect-of-a-graded-training-program-on-the-number-of-running-r/)) | RCT, 532 Anfänger | ein nach der 10-%-Regel abgestuftes 13-Wochen-Programm zeigte keinen statistisch signifikanten Unterschied der Verletzungsrate (20,8 % vs. 20,3 %); eine Schutzwirkung ist nicht nachgewiesen, Gleichwertigkeit aber auch nicht belegt | kurze Zieldistanz (6,7 km) |
| Q10 | Videbæk et al. 2015, *Sports Med* 45:1017 ([PubMed 25951917](https://pubmed.ncbi.nlm.nih.gov/25951917/)) | Metaanalyse | Verletzungen pro 1000 h: Anfänger 17,8 vs. Freizeitläufer 7,7 | heterogene Studien und Verletzungsdefinitionen |
| Q11 | Vickers & Vertosick 2016, *BMC Sports Sci Med Rehabil* 8:26 ([PMC5000509](https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509)) – S1 `race-prediction-2019` | Beobachtung, 2 303 Freizeitläufer | Riegel bis HM gut kalibriert; Marathon bei der Hälfte mindestens 10 min zu schnell geschätzt; Wochenumfang und Vorleistungen verbessern die Vorhersage | Online-Befragung, Selbstselektion |
| Q12 | Keogh et al. 2019, *Int J Sports Physiol Perform* – S1 `marathon-equations-review-2019` | systematischer Review, 114 Gleichungen | kein universell bestes Modell; distanzspezifisch kalibrieren | heterogene Gütemasse |
| Q13 | Tanda 2011, *J Hum Sport Exerc* 6:511 ([DOI](https://doi.org/10.4100/jhse.2011.63.05)) | Beobachtung | Marathontempo aus Wochenumfang und Trainingstempo der letzten 8 Wochen schätzbar | kleine Stichproben, schnellere Läufer |
| Q14 | Casado et al. 2022, *Int J Sports Physiol Perform* 17:820 ([PubMed 35418513](https://pubmed.ncbi.nlm.nih.gov/35418513/)) | systematischer Review | hochtrainierte und Eliteläufer überwiegend pyramidal; Marathonläufer eher pyramidal | Eliteniveau, nicht Freizeit |
| Q15 | Rosenblat et al. 2025, *Sports Med* – S1 `rosenblat-polarized-2025` | IPD-Netzwerk-Metaanalyse | kein statistisch signifikanter Unterschied polarisiert vs. pyramidal (Subgruppe: Freizeitathleten eher pyramidal) | kleine Gesamtstichprobe |
| Q16 | Esteve-Lanao et al. 2007, *J Strength Cond Res* 21:943 | RCT, 12 subelitäre Läufer | mehr Zeit locker (≈ 80 %) bei gleichem Hochintensitätsanteil → grössere Verbesserung | sehr klein, keine Freizeitläufer |
| Q17 | Ramskov et al. 2018, *BMJ Open Sport Exerc Med* 4:e000333 ([AAU](https://vbn.aau.dk/da/publications/progression-in-running-intensity-or-running-volume-and-the-develo)) | RCT, Freizeitläufer | Progression der Intensität vs. des Umfangs: kein statistisch signifikanter Unterschied im Verletzungsrisiko (kein Äquivalenznachweis) | eine Studie, spezifische Programme |
| Q18 | Knopp et al. 2024, *Sports Med Open* 10:50 ([PMC11065819](https://pmc.ncbi.nlm.nih.gov/articles/PMC11065819/)) | Analyse von 92 veröffentlichten Plänen | Praxispläne pyramidal, mit klar zielspezifischen Anteilen | **keine** Wirksamkeitsstudie |
| Q19 | Bell et al. 2023, *Sports Med Open* 9:87 ([PMC10511399](https://pmc.ncbi.nlm.nih.gov/articles/PMC10511399/)) | Delphi-Konsens (Kraftsport) | Definition des Deloads; die optimale Integration ist unbekannt | Kraft- und Physiquesport, nicht Laufen |
| Q20 | Hottenrott et al. 2016, *J Sci Med Sport* 19(1):64–68 ([PubMed 25467199](https://pubmed.ncbi.nlm.nih.gov/25467199/)) – S4-E01 | **einzelne** randomisierte Studie, 42 nicht-elitäre Marathonläufer | Lauf-Geh-Strategie im Wettkampf: **kein statistisch signifikanter Zeitunterschied** (4:14:25 vs. 4:07:40 h; p = 0,377; kein Äquivalenznachweis); weniger Muskelschmerz/Ermüdung (p = 0,006); kardiale Biomarker ähnlich | klein; Wettkampf, nicht Anfängertraining; Strategie vom Protokoll vorgegeben |

### 2.3 Evidenzlage nach Kategorien

| Kategorie | Aussage | Quellen | Leistungsniveau/Distanz |
|---|---|---|---|
| **Gut belegte Trainingsprinzipien** | Taper mit deutlicher Volumenreduktion bei erhaltener Intensität und Frequenz verbessert die Leistung | Q1, Q2 (Q3 stützend für Freizeitmarathon) | alle Distanzen; am besten belegt für trainierte Athleten |
| | Umfang, Häufigkeit und lange Läufe hängen mit der HM-/M-Leistung zusammen | Q4, Q5 | Freizeitläufer HM/M; Assoziation |
| | Eine überwiegend lockere Intensitätsverteilung ist bei Ausdauerläufern verbreitet und wirksam, ohne dass eine starre Quote überlegen wäre | Q14, Q15, Q16, S1 `zone-methods-2021` | Elite bis subelitär; Übertragung auf Freizeit plausibel |
| **Plausible, begrenzt belegte Heuristiken** | Kleine, bestätigte Steigerungsschritte; Vergleich mit tatsächlich gelaufener Last statt Planlast | Q6, Q7, Q8 (keine validierte Prozentgrenze; Q9: Schutzwirkung der 10-%-Regel nicht nachgewiesen) | alle; Anfänger stärker gefährdet (Q10) |
| | Renntempo aus kürzerer Distanz mit Abschlag | Q11, Q12, Q13 | bis HM brauchbar; Marathon systematisch zu optimistisch |
| | Zielspezifische Qualität in der spezifischen Phase | Q14, Q18, S4 §5.3/§7 | eher Praxis als Wirksamkeitsnachweis |
| | Gehpausen als legitime Option (indirekt) | Q20 (einzelne RCT im Marathonwettkampf, nicht Anfängertraining) | indirekte Übertragung |
| **Expertenkonsens** | Phasenmodell, Entlastungswochen, Lauf-Geh-Einstieg, «eine Achse pro Steigerung» | S4 §5.4/§6, Q19 (Kraftsport-Analogie), S2 R10/R12 | allgemein |
| **Sicherheitsorientierte Annahmen** | kurze Historie vorsichtig behandeln; Zielzeit nie als Dosis; Korridor nur als Obergrenze; Abwärtsanpassung sofort | S2, S6 C02, PO D20 A/D16 A | alle |
| **Medizinische Beurteilung nötig** | Teilnahmehinweis beim Aufbauplan (MED-19); generell keine Diagnose- oder Startfreigabe-Aussagen | MED-Katalog | alle |

**Was ausdrücklich nicht belegt ist:**
- ein Mindest-Long-Run oder Mindestumfang als Voraussetzung für einen sicheren Marathonstart;
- eine sichere wöchentliche Steigerungsrate;
- eine optimale Entlastungsfrequenz im Laufen;
- eine validierte Umrechnung kürzerer Ergebnisse auf den Marathon für Freizeitläufer mit geringem Umfang.

---

## 3. Entscheidungsentwürfe für die 13 Bausteine

Für jeden Baustein gelten weiter die Invarianten aus `runningFoundations.ts` und die Sicherheitsrangfolge
(stop > hold > reduced > unknown > normal). «Δ Belastung» beschreibt die maximale Wirkung auf die geplante Last.

### 3.1 `short_history` (R7) – Kurze Historie

1. **Aktuell:**
   - Es gibt nur `HISTORY_PARTIAL`.
   - Seit 8b.2a wird die Historie wochenweise ausgewiesen, und eine fehlende Konstanzangabe zählt nicht mehr als
     12 Wochen.
   - 3 beobachtete Wochen ergeben trotzdem denselben Plan wie 8 Wochen (R8-H3).
2. **Verbesserung:** Bei weniger beobachteten Wochen als freigegeben erscheint ein Hinweis «kurze Historie». Bis zur
   Bestätigung im Plan-Check gibt es kein Wettkampftempo (W18–W21).
3. **IDs:** SW-34 (Bezüge: SW-01, SW-18).
4. **Quellen:** Q10 (Anfänger stärker gefährdet), Q6 (Referenz aus tatsächlich gelaufener Last), S3 §10, S6 C02.
5. **Parameter:**
   - `minObservedWeeks = 4` **[S/P]**. Begründung: Das Beobachtungsfenster des Planers ist 28 Tage bzw. 4 Blöcke;
     weniger Wochen füllen es nicht.
   - Zur offenen Frage F-9, wahlweise:
     - für alle Ziele **[P]**, empfohlen, weil die Wirkung nur ein Hinweis plus Verzicht auf Renntempo ist;
     - oder nur für HM/M.
6. **Evidenz:** keine direkte; sicherheitsorientierte Annahme. Unsicherheit gering, weil der Baustein nur bremst.
7. **Risiken:** Ein zu häufiger Hinweis kann Misstrauen auslösen. Grenze: Der Plan wird dadurch nie anspruchsvoller,
   und das Wettkampftempo entfällt nur vorübergehend.
8. **Distanzen:** 5/10 km: W18/W19 entfallen bis zur Bestätigung; HM/M: W20/W21 sind heute ohnehin selten.
   Δ Belastung ≤ 0.
9. **Akzeptanz:** AT8-10. Zusätzlich: Ein R8-Profil mit 8 Wochen ändert sich nicht (Vergleichsmatrix ohne
   Abweichung).
10. **Reihenfolge:** **Welle 1.** Unabhängig, sehr gut testbar, nur bremsend.

### 3.2 `goal_capacity_check` (R1) – Zielcheck mit Ampel

1. **Aktuell:**
   - Es gibt nur `RACE_PREPARATION_GAP` aus der verfügbaren Zeit.
   - R7-LOW (erster Marathon, Long Run 45 min) und R5 (HM, 55 min) laufen ohne Hinweis.
2. **Verbesserung:** Eine Ampel bewertet den **erreichbaren** Long Run und Wochenumfang gegenüber einem zielbezogenen
   Mindestkorridor. «Erreichbar» = hypothetisches Szenario unter den heutigen Plan-Check-Regeln und dokumentierten
   Annahmen (wöchentlicher Check, volle Verträglichkeit; Korrekturdokument §8). In diesem Szenario blieb der Long Run
   höchstens 5 min über dem Planmaximum. Mehrere bestätigte Schritte in unterschiedlichen Plan-Checks sind möglich; eine
   allgemeine Obergrenze für alle Engine-Pfade ist nicht bewiesen.
3. **IDs:** SW-30 (abhängig von SW-04 und SW-29 für die Schrittregeln); PO D2 C ✔.
4. **Quellen:** Q5 (Leistungsassoziationen HM/M), Q4, S4 §6.1 (Warnung statt Kompression).
5. **Parameter.** Alle Werte sind **[P]**: Sie orientieren sich an Q5, sind aber nicht daraus abgeleitet. Sie sind in
   Minuten angegeben, weil die Engine dauerbasiert plant. Schwellen nur für HM/M; für 5/10 km lautet der Status
   einheitlich **«Nicht beurteilt»** (nie «ausreichend»).

   | Ziel | `minLongRunMinutes` (ausreichend) | `minWeeklyMinutes` (ausreichend) | Bezug |
   |---|---|---|---|
   | HM | 90 | 150 | Q5: längster Lauf > 21 km bzw. > 32 km/Woche mit besserer Zeit; 90 min ist bei 6:00–7:00 min/km ein Lauf von ca. 13–15 km, also eine bewusst tiefere Mindest-, keine Leistungsmarke |
   | Marathon | 120 | 210 | muss unter dem E-Deckel von 150 min liegen (F-2); Q5: < 40 km/Woche mit langsamerer Zeit assoziiert (Long-Run-Wert < 25 km nicht erneut verifiziert) |

   - `tightMarginShare = 0,8` **[P]**: Ab 80 % des Mindestwerts gilt «knapp», darunter «nicht ausreichend».
   - Beide Bedingungen müssen erfüllt sein; der schwächere Wert bestimmt die Ampel.
6. **Evidenz:**
   - Gering. Die Literatur belegt Zusammenhänge mit Leistung, **nicht** mit Bereitschaft oder Sicherheit.
   - Die konkreten Werte sind Produktentscheid und Fachurteil.
   - Unsicherheit hoch, mit asymmetrischem Risiko: Eine falsch-«grüne» Ampel ist schlimmer als eine falsch-«gelbe».
7. **Risiken:**
   - Falsche Sicherheit. Grenze: Die Ampel ist keine Prognose und keine Startfreigabe und verändert nie die Dosis.
   - «Ausreichend» darf nie mehr verlangen, als die Deckel nach SW-04 erlauben.
8. **Distanzen:** 5/10 km «Nicht beurteilt», ohne Wirkung; HM/M: neue Hinweise bei kleiner Basis. Δ Belastung 0.
9. **Akzeptanz:**
   - AT8-01 (R7-LOW → «nicht ausreichend»);
   - AT8-02 (R5 nie stillschweigend «ausreichend»);
   - zusätzlich: R9 und R10 «ausreichend»; identische Dosis mit und ohne Ampel.
10. **Reihenfolge:** **Welle 1.** Voraussetzung für `build_up_plan`. Die Fachantwort auf SW-04 sollte gleichzeitig
    vorliegen (F-2).

### 3.3 `build_up_plan` (R2) – Aufbauplan ohne Wettkampfanspruch

1. **Aktuell:** Auch bei unzureichender Vorbereitung bleibt der normale Wettkampfplan.
2. **Verbesserung:** Bei «nicht ausreichend» gilt:
   - der Plan heisst «Aufbauplan»;
   - keine W18–W21;
   - der Renntag bleibt sichtbar, mit einem ehrlichen Hinweis;
   - Alternativen (späteres Datum, kürzere Distanz) öffnen nur eine neue Vorschau.
3. **IDs:** SW-30, **MED-19**; PO D2 C ✔.
4. **Quellen:** S4 §6.1 («kein Crash-Aufbau … Ziel als unklar/ambitioniert markieren … keine sichere Startfreigabe»),
   S6 C02.
5. **Parameter:** keine eigenen (Kriterium aus `goal_capacity_check`). Formulierungsentwurf zur Prüfung **[MED]**:
   - DE: «Mit der bis zum Renntag erreichbaren Vorbereitung ist dieser Plan ein Aufbauplan. Für einen Wettkampf über
     diese Distanz reicht sie voraussichtlich nicht aus. Du kannst ein späteres Datum oder eine kürzere Distanz
     prüfen.»
   - Bewusst vermieden werden «gefährlich», «nicht empfohlen» und «gesundheitlich», damit es keine medizinische
     Aussage ist.
6. **Evidenz:** Expertenkonsens und Sicherheitsannahme. Die Formulierung braucht eine medizinische Beurteilung.
7. **Risiken:** Akzeptanz und Demotivation. Grenze: Alternativen werden wertfrei gezeigt; es gibt keinen
   Teilnahmezwang und kein Verbot.
8. **Distanzen:** praktisch nur HM/M. Δ Belastung ≤ 0 (W18–W21 entfallen).
9. **Akzeptanz:** AT8-01, AT8-21 (keine Diagnose- oder Garantieformulierung).
10. **Reihenfolge:** **Welle 1**, direkt nach `goal_capacity_check`, sobald MED-19 beantwortet ist.

### 3.4 `progression_corridor` (R3/P4) – Sichtbarer Korridor

1. **Aktuell:** Spätere Wochen sind nur als «vorläufig» markiert. Der Plan wirkt flach (RC-01, F2).
2. **Verbesserung:** Anzeige «wächst nur nach bestätigter Verträglichkeit, bis etwa X min Long Run bis Woche Y».
   X und Y ergeben sich rechnerisch aus den bestehenden Schrittregeln und Deckeln.
3. **IDs:** SW-29 (c); PO D16 A ✔.
4. **Quellen:** S4 §5.4 (keine serielle Kette ohne Bestätigung); Kommunikationsfrage, keine Trainingsevidenz nötig.
5. **Parameter:**
   - `corridorHorizonWeeks`: bis zum Taperbeginn, gedeckelt durch den Long-Run-Deckel **[P]**.
   - Die Berechnung muss dieselben Regeln verwenden wie der Plan-Check. **Korrektur (Nachreview):** Diese erzeugen Schritte
     je Plan-Check; die Summe hängt von der Check-Häufigkeit ab, und eine allgemeine Obergrenze ist nicht bewiesen. Bis
     zur Freigabe einer geregelten Progression (Welle 3) zeigt die Anzeige deshalb keine Zahl, nur den Hinweis auf
     bestätigungspflichtige 5-min-Schritte; X/Y ist erst danach begründbar.
6. **Evidenz:** nicht erforderlich (reine Anzeige). Unsicherheit liegt in der Wahrnehmung.
7. **Risiken:**
   - Erwartungsdruck. Grenze: Formulierung als Obergrenze («bis etwa»), nie als Ziel.
   - Die geplanten Minuten bleiben flach.
8. **Distanzen:** am wichtigsten für HM/M (F2). Δ Belastung 0.
9. **Akzeptanz:** AT8-05 (Korridor bei 26 Wochen ≥ Korridor bei 18 Wochen; geplante Minuten unverändert).
10. **Reihenfolge:** **Welle 1.** Der Wert X folgt den heute gültigen Schritten. Wird `long_run_progression` später
    freigegeben, wird der Korridor mitversioniert.

### 3.5 `goal_time_check` (R1/D20) – Zielzeit-Plausibilität

1. **Aktuell:** Die Zielzeit wird nur angezeigt; die Bewertung ist gesperrt (D20 A umgesetzt in 8b.2a).
2. **Verbesserung:** Bewertung «plausibel / ambitioniert / nicht beurteilbar» gegen eine aktuelle Referenz, nur als
   Anzeige.
3. **IDs:** SW-30, SW-31; PO D20 A ✔.
4. **Quellen:** Q11 (Riegel bis HM brauchbar, Marathon zu optimistisch), Q12, Q13.
5. **Parameter:**
   - Referenz:
     - Ergebnis gleicher Distanz;
     - sonst nur eine kürzere Distanz innerhalb der Paare aus `pace_from_reference`;
     - sonst «nicht beurteilbar» **[S]**.
   - `plausibilityBand = 0,05` **[P]**: Eine Zielzeit, die mehr als 5 % schneller ist als die konservativ umgerechnete
     Referenzzeit, gilt als «ambitioniert».
   - Für den Marathon wird die Umrechnung **zuerst** um den Abschlag aus 3.6 verlangsamt. Grund: Q11 zeigt eine
     systematische Überschätzung.
   - Keine Kategorie «unrealistisch» im ersten Schritt **[P]**. Sie würde eine Genauigkeit vortäuschen, die die
     Modelle nicht haben.
6. **Evidenz:** mittel für die Richtung des Fehlers (Q11), gering für die Bandbreite (Produktentscheid).
7. **Risiken:** Demotivation oder falsche Bestätigung. Grenze: Die Zielzeit verändert nie Dauer, Tempo oder Qualität
   (D20 A, technisch bereits getrennt).
8. **Distanzen:** 5/10 km/HM: Umrechnungen besser kalibriert; Marathon: grösste Unsicherheit. Δ Belastung 0.
9. **Akzeptanz:** AT8-03 (Dosis identisch mit 4:30, 4:00 und ohne Zielzeit), AT8-04.
10. **Reihenfolge:** **Welle 1b.** Kann vor `pace_from_reference` aktiviert werden, solange nur Referenzen gleicher
    Distanz genutzt werden. Distanzübergreifend erst zusammen mit 3.6.

### 3.6 `pace_from_reference` (R4) – Renntempo aus anderer Distanz

1. **Aktuell:**
   - Renntempo gibt es nur aus einem Ergebnis gleicher Distanz, das höchstens 56 Tage alt ist (±2,5 %).
   - Sonst `PACE_REFERENCE_MISSING` und Steuerung über RPE.
   - Alle HM/M-Profile laufen ohne Wettkampftempo.
2. **Verbesserung:** Ein Renntempo-Band aus einem kürzeren Ergebnis, mit Sicherheitsabschlag und Altersgrenze.
3. **IDs:** SW-31.
4. **Quellen:** Q11, Q12, Q13, S1 `riegel-endurance-1981`, `scudamore-vdot-2018` (Pace-Bänder sind Schätzungen).
5. **Parameter.** Ergänzung des Vertrags nötig (F-3):
   - **Zulässige Paare** **[S/P]**: 5 km → 10 km, 10 km → HM, HM → M. Kein Sprung über mehr als eine Stufe, also z. B.
     kein 5 km → M. Grund: Der Fehler wächst mit dem Distanzverhältnis (Q11, Q12).
   - **Umrechnung** **[K]**: Potenzmodell nach Riegel, Exponent 1,06, nur als Ausgangsschätzung.
   - **`safetyDiscount`:**
     - → 10 km und → HM: **0,02** (2 % langsamere Pace) **[P]**;
     - → M: **0,05** **[E-nah/P]**. Q11 zeigt bei mindestens der Hälfte der Freizeitläufer eine Marathonüberschätzung
       um ≥ 10 min; bei 3:30–4:30 h entspricht das ca. 4–5 %.
   - **Gilt nur zusätzlich, wenn** `goal_capacity_check` «ausreichend» meldet **[S]**. Q11 und Q13 zeigen: Ohne
     ausreichenden Wochenumfang ist die Umrechnung besonders unzuverlässig.
   - **`maxReferenceAgeDays = 56`** **[P]**: unverändert gegenüber dem heutigen `referenceReviewDays`.
6. **Evidenz:**
   - Mittel für «bis HM brauchbar, Marathon zu schnell».
   - Gering für die genauen Abschläge.
   - **Weitere Validierung nötig:** Kalibrierung an Freizeitläuferdaten, idealerweise mit Wochenumfang (Q11, Q13).
7. **Risiken:**
   - Ein zu schnelles Renntempo führt zu Überforderung in W18–W21.
   - Grenzen:
     - nie aus der Zielzeit;
     - nur bei Stufe E/X;
     - nicht bei kurzer Historie (3.1);
     - W20/W21 nie als erste Qualität;
     - Dosisdeckel unverändert.
8. **Distanzen:** HM und M gewinnen Wettkampftempo-Einheiten; 5/10 km praktisch unverändert. Δ Belastung: Die
   Intensität einzelner Einheiten steigt; Dauer und Häufigkeit bleiben innerhalb der Deckel.
9. **Akzeptanz:**
   - AT8-06;
   - zusätzlich: 5 km → M bleibt `PACE_REFERENCE_MISSING`;
   - zusätzlich: Referenz 57 Tage alt → keine Umrechnung;
   - zusätzlich: mit `short_history` aktiv → kein Wettkampftempo.
10. **Reihenfolge:** **Welle 4.** Hängt von 3.1 und 3.2 ab; Voraussetzung für den Marathontempo-Teil von 3.7.

### 3.7 `race_specific_quality` (R5) – Zielspezifische Qualität

1. **Aktuell:**
   - HM/M: überwiegend W22-Progression und Steigerungen, Schwelle selten, kein Marathontempo.
   - Locker-Anteil 92–98 %; fordernde Hauptarbeit 1–9 min pro Woche.
2. **Verbesserung:** In der spezifischen Phase vorrangig zielspezifische Qualität:
   - HM: Schwelle W12–W14;
   - M: Marathontempo-Abschnitte (W21) bzw. Schwelle;
   - 5/10 km: Intervalle W15–W17 und Wettkampftempo W18/W19.

   Dabei gilt:
   - **innerhalb** der unveränderten Dosisgrenzen;
   - als **Ersatz**, nicht zusätzlich;
   - höchstens 1 Qualität pro 7 Tage (SW-05).
3. **IDs:** SW-05, SW-32 (Vertragslücke F-5: RPE-gesteuertes Marathontempo, SW-32 d).
4. **Quellen:** Q14, Q15, Q16 (lockere Basis, ausreichende Hochintensität), Q17 (Intensitäts- vs. Umfangsprogression: kein
   statistisch signifikanter Unterschied im Verletzungsrisiko; kein Äquivalenznachweis), Q18 (Praxis), S4 §7.
5. **Parameter:**
   - `specificQualityPerLoadingWeek = 1` für alle Ziele, nur in Belastungswochen der spezifischen Phase **[K/P]**.
     Das ist **keine** zusätzliche Einheit, sondern die Typwahl der ohnehin erlaubten Qualität.
   - Marathontempo ohne Pace-Referenz: zulässig mit RPE 4–5 «kontrolliert, gesprächsfähig in kurzen Sätzen»
     **[K]**, nur wenn SW-32 (d) zustimmt.
   - Einen Mindestanteil «locker» als Quote gibt es nicht. Die Literatur stützt keine Pflichtquote (Q15).
6. **Evidenz:**
   - Spezifitätsprinzip: Konsens.
   - Wirksamkeit für Freizeitläufer: begrenzt.
   - Die Verteilung ist bei Eliten gut beschrieben (Q14), nicht als optimal für Freizeitläufer belegt.
7. **Risiken:**
   - Mehr Intensität in der spezifischen Phase. Grenzen:
     - Dosisdeckel und Häufigkeit unverändert;
     - keine neue Vorlage ohne Migrationsprüfung;
     - keine Qualität bei Lastsignal oder Check-in «reduced».
8. **Distanzen:** 5/10 km kaum Änderung (heute bereits Intervalle und Schwelle); HM: mehr Schwelle; M: Marathontempo
   statt W22. Δ Belastung: Die Intensitätsverteilung verschiebt sich leicht; die Gesamtdauer bleibt gleich.
9. **Akzeptanz:**
   - AT8-07;
   - zusätzlich: Matrix zeigt keine Woche über den Qualitätsdeckeln;
   - zusätzlich: Anzahl Qualitätseinheiten ≤ heutige Anzahl pro Plan.
10. **Reihenfolge:** **Welle 4**, nach 3.6. Der Schwellenteil für HM ist ohne 3.6 möglich; der Marathontempo-Teil
    braucht 3.6 oder die Zustimmung zu SW-32 (d).

### 3.8 `beginner_plan` (R6) – Einsteiger

1. **Aktuell:**
   - R1 mit beobachteten 2 × 20–25 min bekommt **1 × 25 min pro Woche**.
   - Selbsterklärte Einsteiger mit Stufe E bekommen Intervalle (R3).
2. **Verbesserung:**
   - Die Häufigkeit bleibt erhalten (2–3 Einheiten); zuerst wird die Dauer gekürzt.
   - Intervalle gibt es für selbsterklärte Einsteiger erst nach einer Einführung.
3. **IDs:** SW-08, SW-33 (Vertragslücke F-4: Mindestdauer).
4. **Quellen:**
   - Q10 (Anfänger höheres Risiko pro Stunde);
   - Q9 (Schutzwirkung einer langsameren Steigerung nicht nachgewiesen);
   - Q7 (grosse Wochensprünge vermeiden);
   - Q20 (einzelne RCT im Marathonwettkampf: Gehpausen ohne statistisch signifikanten Zeitunterschied; indirekt);
   - S4 W01–W06.
5. **Parameter:**
   - `minSessionsPerWeek = 2` **[K/P]**, höchstens die beobachtete Häufigkeit, maximal 3, möglichst nicht an
     Folgetagen.
   - **Neu: `minSessionMinutes = 15`** **[K/P]**, Gehpausen erlaubt.
     - Beispiel R1: Hülle 1,05 × 45 = 47 min → 2 × 23 min passt, statt 1 × 25 min.
     - Wenn 2 × 15 min nicht in die Hülle passen, bleibt es bei 1 Einheit und einem Hinweis.
   - `introWeeksBeforeIntervals = 4` **[K/P]**: zuerst Steigerungen oder Fahrtspiel (W11, W22), dann Intervalle.
6. **Evidenz:** Konsens und Sicherheitsannahme. Kein direkter Beleg für «Häufigkeit vor Dauer», aber vereinbar mit
   Q7–Q10 und S4.
7. **Risiken:**
   - Mehr Lauftage bei sehr kleiner Basis. Grenzen:
     - Wochenhülle unverändert;
     - keine zusätzlichen Minuten;
     - keine Folgetage für Stufe I.
8. **Distanzen:** vor allem 5/10 km-Einsteiger; HM/M-Einsteiger zusätzlich über 3.2/3.3. Δ Belastung: Die Minuten
   pro Woche bleiben gleich, die Häufigkeit steigt; bei selbsterklärten Einsteigern sinkt die Intensität.
9. **Akzeptanz:**
   - AT8-08, AT8-09;
   - zusätzlich: Wochenhülle in allen Einsteigerfällen eingehalten;
   - zusätzlich: Stufe I ohne Folgetage.
10. **Reihenfolge:** **Welle 2.** Belastungsneutral, hoher Nutzen für Anfänger.

### 3.9 `deload_and_taper` (RC-09) – Entlastung und Taper

1. **Aktuell:**
   - Entlastung: jede 4. Belastungswoche −20 %.
   - Taper:
     - 5 km: 7 Tage, −30 %;
     - 10 km: 7 Tage, −35 %;
     - HM: 10 Tage, −40 %;
     - M: 17 Tage, erste Woche −27,5 %, letzte Woche −50 %.
2. **Verbesserung:**
   - **Befund F6 (Review-Korrektur):** Die Reduktion wird pro Kalenderwoche statt tagesgenau vergeben. Bei allen vier
     Distanzen ist die Reduktion in den letzten 7 Tagen für die meisten Wettkampfwochentage deutlich kleiner als
     spezifiziert (Marathon am Montag: −50 % wirkt nie). F6 ist ein **verbindlicher technischer Korrekturpunkt vor jedem
     Scientific-Pilot** (Spezifikation: [8b.4a](CP_SCIENTIFIC_9_5D8B4A_F6_B2_SPEC.md)). Eine konservative
     Minimum-Faktor-Regel wäre nur eine befristete Übergangsregel; sie kann den Taper verlängern oder verstärken. Der heutige Taper wird **nicht**
     pauschal bestätigt.
   - Die Parameter bleiben unverändert und nicht freigegeben bis SW-12; die Kalenderzuordnung ist davon getrennt.
3. **IDs:** SW-10 (Entlastung), SW-12 (Taper).
4. **Quellen:** Q1, Q2, Q3 (Taper); Q19, S2 R12, S4 §6.2 (Entlastung: kein starrer 3:1-Rhythmus belegt).
5. **Parameter:**
   - **Taper** **[E für das Prinzip, P für den Wert]**:
     - Die heutigen Werte liegen in den S4-Fenstern.
     - Die mittlere Reduktion liegt jedoch unter dem in Q1 und Q2 wirksamsten Bereich von 41–60 %. Diese Befunde
       stammen überwiegend von trainierten Athleten.
     - Vorschlag zur Fachprüfung:
       - 5/10 km: unverändert;
       - HM: Option 10–14 Tage;
       - Marathon: erste Taperwoche −30–35 % statt −27,5 %, letzte −50 % unverändert.
     - Intensität und Häufigkeit erhalten, nur vertraute Reize; das entspricht Q1/Q2 und der heutigen Logik.
   - **Entlastung** **[K/P]**:
     - `deloadEveryLoadingWeeks = 4` und `deloadReduction = 0,20` für den Pilot bestätigen; beide liegen innerhalb
       S4 §6.2.
     - Für die allgemeine Freigabe prüfen: zusätzliche bedarfsorientierte Entlastung bei Lastsignal. Das ist heute
       über den Plan-Check bereits teilweise abgedeckt.
6. **Evidenz:** Taper: gut belegtes Prinzip, Werte heuristisch. Entlastung: kein laufspezifischer Beleg für Rhythmus
   oder Höhe.
7. **Risiken:**
   - Zu wenig Taper: Ermüdung am Renntag.
   - Zu viel Taper: Q2 fand bei ≤ 21 Tagen keine signifikante Verschlechterung von VO2max und Laufökonomie;
     Formverlust ist damit nicht ausgeschlossen.
   - Grenze: kein Nachholen, keine neue Vorlage im Taper.
8. **Distanzen:** HM und M betroffen, wenn eine Anpassung gewählt wird. Δ Belastung ≤ 0 (nur zusätzliche Reduktion).
9. **Akzeptanz:**
   - AT8-19;
   - zusätzlich: F6-Matrix 4 Ziele × 7 Wettkampftage (T-1–T-7, Korrekturdokument §3.4);
   - zusätzlich: keine Qualität neu im Taper.
10. **Reihenfolge:**
    - Entlastung: **Welle 1 als Bestätigung** (kein Code nötig, wenn akzeptiert);
    - Taper: **F6-Fix als separater technischer PR vor jedem Scientific-Pilot**, Parameter unverändert;
    - **Welle 2**, falls Werte geändert werden.

### 3.10 `basis_rebasing` (A2/P2) – Neuberechnung der Wochenbasis

1. **Aktuell:** Die Wochenbasis der Planerstellung bleibt für den ganzen Plan fix.
2. **Verbesserung:**
   - Im Plan-Check wird die Basis aus dem aktuellen 28-Tage-Median neu berechnet.
   - Nach unten wirkt das sofort, nach oben nur ohne Lastsignal.
   - Künftige offene Wochen werden per Vorschau angepasst.
3. **IDs:** SW-29 (b); PO D12 B ✔.
4. **Quellen:** Q6 (Referenz aus tatsächlich gelaufener Last), S3 §10, S6 C04.
5. **Parameter:**
   - `medianWindowDays = 28` **[K/P]**: konsistent mit dem bestehenden Beobachtungsfenster und nahe am 30-Tage-Bezug
     von Q6.
   - Eine Erhöhung pro Plan-Check ist durch `weekly_volume_progression` begrenzt (3.11).
6. **Evidenz:** Das Prinzip «tatsächliche statt geplante Last» ist gut begründet; das Fenster ist eine Heuristik.
7. **Risiken:**
   - Eine einzelne starke Woche hebt die Basis. Grenzen:
     - Median statt Mittelwert;
     - nur vollständige Blöcke;
     - Erhöhung nur ohne Lastsignal;
     - nur offene Wochen.
8. **Distanzen:** vor allem HM/M bei langen Vorbereitungen (F2). Δ Belastung: Nach oben ist die Basis begrenzt durch
   3.11, nach unten Entlastung.
9. **Akzeptanz:** AT8-13, AT8-14.
10. **Reihenfolge:** **Welle 2.** Zuerst nur die Abwärtsanpassung freigeben **[S]**, die Aufwärtsanpassung zusammen
    mit 3.11.

### 3.11 `weekly_volume_progression` (A1/P2) – Wochenhülle relativ zur neuen Basis

1. **Aktuell:** Die Hülle ist 1,05 × die Basis der Planerstellung.
2. **Verbesserung:** Die Hülle bezieht sich auf die neu berechnete Basis nach bestätigter Verträglichkeit.
3. **IDs:** SW-29 (b).
4. **Quellen:**
   - Q7, Q8 (Steigerungen > 20–30 % mit Verletzungen assoziiert);
   - Q9 (Schutzwirkung der 10-%-Regel nicht nachgewiesen);
   - S1 `load-change-review-2018`, `running-injury-2021` (kein validierter Prozentwert).
5. **Parameter:** `envelopeFactor = 1,05` **[K/P]**: unverändert. Liegt deutlich unter den in Q7/Q8 auffälligen
   Bereichen, ohne dass ein Schutz behauptet wird.
6. **Evidenz:** keine validierte Grenze. Der Wert ist eine konservative Produktheuristik.
7. **Risiken:** Ein wiederholtes Rebasing führt zu einem Zinseszins-Effekt. Grenzen:
   - nur bei Plan-Check mit Bestätigung;
   - eine Achse pro Check;
   - die bestehende Hülle wird nie gelockert.
8. **Distanzen:** HM/M vorwiegend. Δ Belastung: Die Woche wächst höchstens um 5 % pro bestätigtem Check.
9. **Akzeptanz:** AT8-13, AT8-14, AT8-19.
10. **Reihenfolge:** **Welle 3**, zusammen mit der Aufwärtsanpassung von 3.10.

### 3.12 `long_run_progression` (A1/P1) – Easy-Volumen-Achse

1. **Aktuell:** Wachstum gibt es nur über Long Run +5 min oder Qualität +1, jeweils nach 2 vertragenen Ausführungen.
   Eine Easy-Achse fehlt.
2. **Verbesserung:** Zusätzliche Achse «+n min in einer lockeren Einheit» nach vertragenen Wochen. Pro Plan-Check gilt
   weiterhin genau eine Achse.
3. **IDs:** SW-29 (b, d), SW-07; PO D12 B ✔.
4. **Quellen:** S4 §5.4 (+2–5 min), Q6, Q7, Q8, Q9; Q17 (Art der Progression ohne statistisch
   signifikanten Unterschied im Verletzungsrisiko).
5. **Parameter:**
   - `easyStepMinutes = 5` **[K]**: oberes Ende des S4-Kandidatenbereichs.
     - Bei einer Woche von 200 min sind das ca. 2,5 %.
     - Bei einem lockeren Lauf von 40 min sind es 12,5 % für diese Einheit, aber unter dem Distanzsprung-Kriterium
       1,10 × L30, solange der lockere Lauf kürzer ist als der Long Run.
   - `toleratedWeeksBeforeStep = 2` **[K/P]**: konsistent mit `progressAfterToleratedOccurrences = 2`.
6. **Evidenz:** heuristisch, vereinbar mit Q6–Q9. Keine Quelle belegt den optimalen Schritt.
7. **Risiken:** Kumulation mehrerer Achsen. Grenzen:
   - eine Achse pro Check;
   - nicht bei Lastsignal;
   - Wochenhülle gilt.
8. **Distanzen:** vor allem HM/M; bei 5/10 km kleiner Nutzen. Δ Belastung: +5 min pro bestätigtem Check.
9. **Akzeptanz:** AT8-12 (genau ein Vorschlag), AT8-14.
10. **Reihenfolge:** **Welle 3.** Zuerst unter den Wachstumsachsen, weil sie am kleinsten ist.

### 3.13 `frequency_adjustment` (A3/P3) – Frequenzachse

1. **Aktuell:** Mehr verfügbare Tage verteilen nur das bestehende Budget (RC-07).
2. **Verbesserung:** Nach bestätigter Verträglichkeit wird bestehendes Volumen auf einen zusätzlichen verfügbaren Tag
   verschoben.
3. **IDs:** SW-29.
4. **Quellen:** Q4 (Anzahl Läufe pro Woche mit Marathonleistung assoziiert), S4 §5.4.
5. **Parameter:** `toleratedWeeksBeforeExtraDay = 2` **[K/P]**.
6. **Evidenz:** Die Assoziation ist plausibel, aber es fehlt ein Interventionsbeleg; der Wert ist heuristisch.
7. **Risiken:** Weniger Ruhetage. Grenzen:
   - verschiebt nur, fügt nichts hinzu;
   - nur auf einem verfügbaren Lauftag ohne Zusatzbelastung;
   - Stufe I nicht an Folgetagen;
   - eine Achse pro Check.
8. **Distanzen:** alle; grösster Nutzen bei 3-Tage-Plänen für HM/M. Δ Belastung: Die Minuten pro Woche bleiben
   gleich, die Einzeleinheiten werden kürzer.
9. **Akzeptanz:** AT8-12; zusätzlich: Summe der Wochenminuten vor und nach der Änderung identisch.
10. **Reihenfolge:** **Welle 3**, nach 3.12.

---

## 4. Priorisierung

### 4.1 Kriterien und Bewertung

Skala: ++ sehr günstig · + günstig · 0 neutral · − ungünstig.

| Baustein | Sicherheit/Steuerung | Nutzen Anfänger | Nutzen Erfahrene | Abhängigkeiten | Testbarkeit | Rückwärtskompatibilität | Risiko unbeabsichtigter Last |
|---|---|---|---|---|---|---|---|
| `short_history` | ++ | + | 0 | keine | ++ | ++ | keines (bremst nur) |
| `goal_capacity_check` | ++ | ++ | + | SW-04 (F-2) | ++ | ++ (Anzeige) | keines |
| `build_up_plan` | ++ | ++ | 0 | capacity, MED-19 | + | + (Plantext ändert sich) | keines (weniger Intensität) |
| `progression_corridor` | + | + | ++ | Schrittregeln | ++ | ++ (Anzeige) | keines |
| `goal_time_check` | + | + | + | Referenzlogik | ++ | ++ (Anzeige) | keines |
| `deload_and_taper` (Entlastung bestätigt; Taper: F6-Fix, Parameter unverändert) | + | + | + | keine | ++ | ++ | keines |
| `beginner_plan` | + | ++ | 0 | keine | + | + | gering (gleiche Minuten) |
| `basis_rebasing` (nur abwärts) | ++ | + | + | keine | + | + (nur offene Wochen per Vorschau) | keines |
| `basis_rebasing` (aufwärts) + `weekly_volume_progression` | 0 | + | ++ | Rebasing | + | + | gering, begrenzt (+5 %/Check) |
| `long_run_progression` (Easy-Achse) | 0 | + | ++ | eine Achse | + | + | gering (+5 min/Check) |
| `frequency_adjustment` | 0 | + | + | Easy-Achse | + | + | gering (Umverteilung) |
| `pace_from_reference` | − | 0 | ++ | history, capacity | + | + | mittel (Intensität) |
| `race_specific_quality` | − | 0 | ++ | pace_from_reference | + | − (andere Typenwahl) | mittel (Intensitätsverteilung) |

### 4.2 Empfohlene Reihenfolge

Jede Welle besteht aus einzeln freigebbaren Teilphasen: ein Baustein pro PR, ein Engine-Patch 2.1.x und dokumentierte
Matrixabweichungen.

| Welle | Bausteine | Charakter | Freigaben |
|---|---|---|---|
| **1** | `short_history` → `goal_capacity_check` → `build_up_plan` → `progression_corridor`; `deload_and_taper`: Entlastung als Bestätigung, Taper-Parameter unverändert; **F6-Fix + B-2 technisch vor jedem Scientific-Pilot** | nur Anzeige oder Bremse; Δ Belastung ≤ 0 | SW-34, SW-30 (+ SW-04), MED-19, SW-29 (c), SW-10/SW-12 |
| **1b** | `goal_time_check` (nur gleiche Distanz) | Anzeige | SW-31 (b, c) |
| **2** | `beginner_plan`; `basis_rebasing` nur abwärts; ggf. geänderte Taperwerte | belastungsneutral bzw. reduzierend | SW-33, SW-08, SW-29 (b), SW-12 |
| **3** | `long_run_progression` (Easy) → `basis_rebasing` aufwärts + `weekly_volume_progression` → `frequency_adjustment` | kleine, bestätigungspflichtige Wachstumsachsen | SW-29 (a, b, d), SW-07 |
| **4** | `pace_from_reference` → `race_specific_quality`; `goal_time_check` distanzübergreifend | Intensität und Tempo | SW-31 (a), SW-32, SW-05; **Validierung** der Umrechnung |

**Begründung der Reihenfolge:**
- Zuerst kommen die Bausteine, die falsche Sicherheit verhindern: Zielcheck, Aufbauplan, kurze Historie.
- Danach folgen die belastungsneutralen Strukturänderungen und zuletzt die Bausteine, die Intensität verändern.
- So kann jede Welle für sich nur gleich viel oder weniger Last erzeugen als die vorherige Engine. Einzige Ausnahme
  sind die bestätigungspflichtigen Achsen in Welle 3.
- **Pilotbezug (PO D8 B, D12 B):** Für die Pilotfähigkeit sind Welle 1 und die Fachantwort auf SW-29 (a–e)
  entscheidend. SW-29 (e) beantwortet ausdrücklich, ob vor dem Pilot etwas umgesetzt sein muss.

---

## 5. Ergebnis

### 5.1 Entscheidungsübersicht

| # | Baustein | Hauptkategorie | Vorgeschlagene Parameter (Art) | Freigaben | Welle |
|---|---|---|---|---|---|
| 1 | `short_history` | **Fachliche Entscheidung** (Sicherheitsannahme) | `minObservedWeeks = 4` [S/P] | SW-34 | 1 |
| 2 | `goal_capacity_check` | **Fachliche Entscheidung** + **Validierung** | HM 90/150, M 120/210 min; `tightMarginShare 0,8` [P] | SW-30 (+ SW-04) | 1 |
| 3 | `build_up_plan` | **Medizinische Freigabe** + fachliche Entscheidung | Formulierungsentwurf [MED] | SW-30, MED-19 | 1 |
| 4 | `progression_corridor` | **Fachliche Entscheidung** (Kommunikation) | bis Welle 3 keine Korridorzahl; X/Y-Horizont erst mit geregelter Progression [P] | SW-29 (c) | 1 |
| 5 | `goal_time_check` | **Fachliche Entscheidung**; Richtung wissenschaftlich gestützt | `plausibilityBand 0,05` [P]; M zuerst mit Abschlag [E-nah] | SW-30, SW-31 | 1b / 4 |
| 6 | `deload_and_taper` | **Wissenschaftlich gestützt** (Taper-Prinzip); Entlastung fachlich | Taper-Parameter unverändert bis zur Freigabe, F6 technisch korrigieren; danach ggf. M-Woche 1 −30–35 % [E/P]; Entlastung 4/−20 % [K/P] | SW-10, SW-12 | F6 vor jedem Scientific-Pilot / 1 (Entlastung) / 2 |
| 7 | `beginner_plan` | **Fachliche Entscheidung** (Konsens) | 2 Einheiten, 15 min Minimum (neu), 4 Einführungswochen [K/P] | SW-08, SW-33 | 2 |
| 8 | `basis_rebasing` | **Wissenschaftlich gestütztes Prinzip**, Fenster fachlich | `medianWindowDays = 28` [K/P] | SW-29 (b) | 2 / 3 |
| 9 | `weekly_volume_progression` | **Fachliche Entscheidung** (keine validierte Grenze) | `envelopeFactor = 1,05` [K/P] | SW-29 (b) | 3 |
| 10 | `long_run_progression` (Easy) | **Fachliche Entscheidung** (Heuristik) | +5 min nach 2 Wochen [K/P] | SW-29, SW-07 | 3 |
| 11 | `frequency_adjustment` | **Fachliche Entscheidung** (Heuristik) | 2 vertragene Wochen [K/P] | SW-29 | 3 |
| 12 | `pace_from_reference` | **Weitere Forschung/Validierung nötig** | Paare eine Stufe, Riegel 1,06, Abschlag 2 % / 5 % (M), 56 Tage [K/E-nah/P] | SW-31 | 4 |
| 13 | `race_specific_quality` | **Fachliche Entscheidung** + **Validierung** | 1 spezifische Qualität pro Belastungswoche als Ersatz [K/P] | SW-05, SW-32 | 4 |

### 5.2 Klare Trennung

- **Wissenschaftlich ausreichend gestützt (Prinzip, nicht Wert):**
  - Taper (#6);
  - Ausrichtung der Basis an tatsächlich gelaufener Last (#8);
  - die Fehlerrichtung von Marathonprognosen (#5, #12).
- **Fachliche Entscheidung erforderlich:**
  - alle konkreten Zahlenwerte (#1–#13);
  - insbesondere der Mindestkorridor (#2), die Wachstumsschritte (#9–#11) und die Einsteigerregeln (#7).
- **Medizinische Freigabe erforderlich:**
  - #3 (MED-19, Teilnahmehinweis);
  - optional empfohlen: eine medizinische Durchsicht der Einsteigertexte zu #7, weil es um Laufanfänger geht. Das ist
    heute keine Vertragsbedingung.
- **Weitere Forschung oder Validierung notwendig:**
  - #12 (Kalibrierung der Umrechnung für Freizeitläufer, möglichst mit Wochenumfang);
  - #2 (Ampelschwellen an den 10 Läuferprofilen und, später, an Pilotdaten prüfen);
  - #13 (Wirkung zielspezifischer Qualität bei Freizeitläufern).

### 5.3 Zuerst zur Freigabe vorlegen

**Paket A** (erhöht die Belastung nicht; deckt PO D2 C und D12 B ab):

1. **SW-34:** kurze Historie, `minObservedWeeks = 4`, gültig für alle Ziele.
2. **SW-30 zusammen mit SW-04:**
   - Mindestkorridor HM/M und Knapp-Marge;
   - Bestätigung, dass «ausreichend» die Long-Run-Deckel nicht übersteigt;
   - Aufbauplan ohne W18–W21.
3. **MED-19:** Formulierung des Aufbauplan-Hinweises (Entwurf in 3.3).
4. **SW-29 (c) und (e):** Korridoranzeige als Obergrenze; Klärung, was vor dem Pilot umgesetzt sein muss.
5. **SW-10 und SW-12:** Bestätigung der heutigen Entlastungswerte. Taper: **keine pauschale Bestätigung**; Parameter
   unverändert bis zur Freigabe; **F6 ist ein verbindlicher technischer Fix vor jedem Scientific-Pilot** (separater PR; alle vier
   Distanzen betroffen).
   Die optionale Taperanpassung für den Marathon bewertet die Fachperson.

**Paket B** (danach):
- SW-29 (a, b, d) für Easy-Achse, Rebasing und Hülle;
- SW-33 und SW-08 für die Einsteigerregeln, inklusive der neuen Mindestdauer (F-4).

**Paket C** (zuletzt, nach Validierung):
- SW-31 (a) für die distanzübergreifende Umrechnung, inklusive der Vertragsergänzung F-3;
- SW-32 und SW-05 für die zielspezifische Qualität, inklusive F-5.

### 5.4 Vertragsergänzungen für eine spätere Umsetzung (nur Vorschlag)

- `pace_from_reference`: Slots für die zulässigen Distanzpaare und den Umrechnungsexponenten (F-3).
- `beginner_plan`: Slot `minSessionMinutes` (F-4).
- `race_specific_quality`: Slot oder Schalter für RPE-gesteuertes Marathontempo (F-5).
- `long_run_progression`: Bezeichnung prüfen (F-8).

Jede Ergänzung braucht eine eigene, geprüfte Teilphase. Es gilt PO D9 A.

---

## 6. Grenzen dieses Entwurfs

- Keine Freigabe von SW- oder MED-Punkten. Kein Baustein aktiviert, kein Parameter gesetzt, Engine bleibt `2.0.0`.
- Alle Zahlen sind Vorschläge. **[P]**-Werte sind ausdrücklich Produktentscheide und nicht wissenschaftlich
  abgeleitet.
- Die Literaturprüfung ist gezielt, aber nicht vollständig systematisch (keine GRADE-Bewertung). Einzelne
  Studiendetails stammen aus Abstracts.
- Keine Code-, Branch-, PR-, Datenbank- oder Deployment-Änderung.
