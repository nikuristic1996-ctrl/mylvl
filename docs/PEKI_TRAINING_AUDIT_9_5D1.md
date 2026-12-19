# PEKI – Fachliche und technische Prüfung der Trainingsplanung (Phase 9.5d.1)

**Art:** reine Analyse. Es gibt keine funktionalen Codeänderungen und keine Änderungen an Produktionsdaten, Plänen, PEKI-Automatik, Migrationen oder Secrets.
**Prüfstand:** Engine `PEKI_ENGINE_VERSION = "1.1.0"`, Wissensbasis `PEKI_KNOWLEDGE_VERSION = "1.2.0"`, Ausgangs-Head `e3eaa82` (Draft-PR #69).
**Reproduktion:**
- `node --experimental-strip-types --no-warnings tests/tools/peki-plan-audit.mjs` gibt die sechs Szenarien aus (mit `--json` maschinenlesbar).
- `tests/pekiTrainingAudit95d1.test.mjs` enthält 9 Charakterisierungstests. Diese überspringen sich automatisch, sobald sich die Engine-Version ändert.
- Alle Eingaben sind synthetisch. Das PO-Profil verwendet nur die im Auftrag genannten Eckwerte und keine Produktionszeilen.

## 1. Bestätigte Ursache

Der Marathonplan des PO (Engine 1.1.0) enthält 50 lockere Läufe, 17 lange Läufe, 1 Rennen und 0 intensive Einheiten. Dieses Muster ist deterministisch reproduzierbar. Das synthetische PO-Profil ergibt 51 lockere, 17 lange und 0 Qualitätseinheiten. Der berechnete Peak liegt wie in Produktion bei 41,2 km, die Zuverlässigkeit ist `limited`.

**Primärursache (P1): Zuverlässigkeitssperre.**
- Die Sperre steht in `shared/domain/peki/pekiEngine.ts:268`:
  ```ts
  const canQuality = !coldStart && scheduledDays.length >= 3 && experience !== "beginner" && baseKm >= 15 && count >= 8 && load.confidence !== "limited";
  ```
- `load.confidence` wird in `estimatePeakWeeklyKm` (`pekiEngine.ts:97`) **ausschliesslich** aus dem optionalen Formularfeld `recentConsistencyWeeks` abgeleitet:
  - Feld leer oder unter 6 → `limited`;
  - 6 bis 11 → `moderate`;
  - 12 oder mehr → `strong`.
- Das Feld heisst „Regelmässige Trainingswochen (optional)“ (`PekiPage.tsx:291`). Leer ergibt `undefined`, also `limited`, also `canQuality = false`. Damit fehlen Qualitätseinheiten im **gesamten** Plan, über alle Phasen.
- Die Gegenprobe belegt den Schalter: dasselbe Profil mit eingetragenen 6 Wochen ergibt `moderate`, 17 Qualitätseinheiten und einen Peak von 44,3 km (Test „unlocks one quality session per week“).
- Ein erneutes Erstellen des Plans hilft deshalb nicht, solange das Feld leer bleibt. Die Warnung „Recent week-to-week consistency is unknown …“ (`pekiEngine.ts:242`) erklärt nicht, dass dadurch alle intensiven Einheiten entfallen.
- Die tatsächlich beobachteten Trainingsdaten (18 vertrauenswürdige Läufe in 6 Wochen) fliessen **nicht** in die Zuverlässigkeit ein (Test „observed trusted weeks do not influence confidence“).

**Sekundärursachen**, die auch bei geöffneter Sperre keinen fachlich vollständigen Marathonplan ergeben:

| # | Befund | Beleg |
|---|---|---|
| S1 | Die Engine kennt nur `WorkoutKind = easy \| quality \| long \| race`. Es gibt keine Typen für Schwelle, Tempo, Intervall, Marathon- oder HM-Tempo, Steigerungen oder Progressionslauf. | `pekiEngine.ts` Typ `WorkoutKind`; `pekiDisplay.ts:26` bildet `quality` auf die Zone `tempo` ab |
| S2 | Es gibt genau eine Qualitätsvorlage („3 × 5 min controlled, RPE 6–7“): identisch in allen Phasen, ohne Progression, höchstens 1× pro Woche, 20 % des Wochenumfangs. | `pekiEngine.ts:306–322`; Test „only one fixed quality template“ |
| S3 | Das Pace-Modell berechnet Zonen für Steady/Marathon, Tempo und Intervall, der Plan verwendet sie nicht. Für das PO-Profil (5 km in 28:00, 37 Tage alt) ergeben sich steady 6:05–6:40, tempo 5:52–6:09 und interval 5:18–5:31 min/km. | `pekiPace.ts:193–195`; Skript in Abschnitt 5 |
| S4 | Benchmarks und Zielzeit beeinflussen die Planstruktur nicht, nur Warnungen und die Profilanzeige. Die Zielzeit gilt ausdrücklich als „arithmetic only“. | `pekiEngine.ts:240`; Test „benchmarks and goal time do not change workout structure“ |
| S5 | Der lange Lauf ist auf 52 % des Wochenumfangs und +10 % pro Woche gedeckelt. Beim PO-Profil liegt das Maximum bei 21,4 km, unter dem bereits gelaufenen 23,0-km-Lauf. Woche 1 beginnt mit 12,9 km. | `pekiEngine.ts:294–305` |

## 2. Antworten auf die Prüffragen

| Frage | Ergebnis |
|---|---|
| Welche Trainingsarten unterstützt die Engine? | Lockerer Lauf, langer lockerer Lauf, eine generische „Controlled quality session“ und das Rennen. Für Kaltstarts gibt es Run-Walk. Es gibt keine Schwelle, keine Intervalle, kein Marathon- oder HM-Tempo und keine Steigerungen. |
| Wann entstehen Tempo-, Intervall-, Schwellen- oder Marathon-Pace-Einheiten? | Nie als eigene Art. Die generische Qualitätseinheit entsteht nur, wenn alle Bedingungen von `canQuality` erfüllt sind: kein Kaltstart, mindestens 3 Lauftage, nicht Anfänger, Basis ≥ 15 km, mindestens 8 Wochen, Zuverlässigkeit nicht `limited`. Zusätzlich muss es einen Tag geben, der nicht der Long-Run-Tag ist und nicht direkt vor einem Sporttag liegt. Die Adaption fügt nie Qualität hinzu. Sie kann eine bestehende Qualitätseinheit nur mit einer Pace versehen (`refresh_pace`, `pekiAdaptation.ts:380–395`). |
| Was verhindert sie im PO-Plan? | Nur `load.confidence === "limited"`, weil `recentConsistencyWeeks` leer ist. Alle übrigen Bedingungen sind erfüllt: erfahren, 4 Tage, Basis 24,9 km, 18 Wochen. |
| Werden Leistungsreferenzen korrekt übergeben? | Ja. `PekiPage.create()` übergibt `performanceResults` und die jüngste Referenz als `performanceDistanceKm/Time/Date` (`PekiPage.tsx:142–148`). Die Engine nutzt sie aber nur für Warnungen und das Profil. Das Pace-Modell nutzt nur Referenzen, die höchstens 60 Tage alt sind (`pekiPace.ts:32`), und wird erst in der Anzeige oder Adaption angewendet. |
| Werden beobachtete Trainingsdaten korrekt verwendet? | Teilweise. Läufe der letzten 42 Tage (vertrauenswürdig, dedupliziert) setzen `effectiveWeeklyKm` und `effectiveLongestKm` (`pekiEngine.ts:186–195`); das ist korrekt. `distinctWeeks` und `runCount` dienen aber nur als Eingangsprüfung und nicht als Konsistenznachweis. Das Fenster von 42 Tagen kann höchstens etwa 6 Wochen belegen. Eine reine Übernahme in die bestehende Schwellenlogik ergäbe also höchstens `moderate`. |
| Wirkung von `confidence: limited` | Sie wirkt dreifach: (a) keine einzige Qualitätseinheit im ganzen Plan; (b) Konsistenzfaktor 0,25 statt `w/12`, also ein kleinerer Peak (41,2 statt 44,3 km bei 6 Wochen); (c) Warntext. Die harte Sperre über den ganzen Plan ist unverhältnismässig: Sie wirkt auch in Woche 12–15, obwohl dann Monate an beobachteten Daten vorlägen. Der Plan wird später nicht neu bewertet. |
| Widersprüchliche, veraltete oder zu restriktive Regeln? | Ja: siehe Abschnitt 4 (B1–B10). Besonders: Pace-Modell und Plan widersprechen sich (Zonen existieren, werden im Plan nicht genutzt). Die Engine-Doku (`PEKI_TRAINING_ENGINE.md:52`) verspricht Qualität, „wenn die verfügbare Laufhistorie sie stützt“; der Code prüft aber nicht die Historie, sondern das Formularfeld. Umgekehrt ist die Engine zu **wenig** restriktiv bei Beschwerden und Erholung (B5) sowie beim absoluten Long-Run-Maximum (B6). |
| Sind Planung, Pace-Berechnung und Adaption konsistent? | Nein. Die Planung kennt 3 Belastungsarten. Das Pace-Modell kennt 7 Zonen, davon steady/MP nur für Marathon. Die Adaption reduziert, verschiebt, steigert den Long Run (≤ 3 % / ≤ 0,5 km) und aktualisiert Paces, fügt aber keine Intensität hinzu. Die Adaption nimmt für Qualität in der Phase `specific` die Zone `interval`, in allen anderen `tempo` (`pekiAdaptation.ts:383`). Die Planvorlage sagt dagegen immer „3 × 5 min controlled“. |

## 3. Szenarien (reproduzierbar, synthetisch)

Referenztag ist 2026-12-15 (Dienstag). Die Wochenzahl zählt ab der Montag-Woche dieses Tages. „Qual.-Anteil“ ist der Anteil der Qualitätskilometer am Trainingsumfang ohne Rennen.

| Szenario | Konf. | Peak km | locker / lang / Qual. | Qual.-Anteil | Langer Lauf (erster → max.) | Bewertung |
|---|---|---|---|---|---|---|
| Anfänger, 10 km, ohne Referenz (10 km/Woche, 3 Tage) | limited | 11,9 | 31 / 16 / 0 | 0 % | 5,2 → 6,0 km | Fachlich vertretbar (nur locker). Nach Grundlage wären Steigerungen in der zweiten Planhälfte üblich. |
| Erfahren, HM, 10 km in 52:00, Konsistenz 12 Wochen | strong | 53,9 | 32 / 16 / 15 | 19,2 % | 16,0 → 19,5 km | Grundsätzlich plausibel, aber nur eine Art Qualität ohne HM-spezifische Arbeit |
| **PO-Profil** (Marathon, 4:15 h, Konsistenzfeld leer) | **limited** | **41,2** | **51 / 17 / 0** | **0 %** | **12,9 → 21,4 km** | **Bestätigter Fehler**: keine Intensität, Long-Run-Maximum unter der bisherigen Bestleistung |
| PO-Profil mit 6 eingetragenen Wochen | moderate | 44,3 | 34 / 17 / 17 | 20 % | 12,9 → 23,0 km | Intensität vorhanden, aber **alle 17** Qualitätseinheiten liegen am Sonntag direkt nach dem langen Lauf am Samstag (B4) |
| Fortgeschritten, Marathon, pro, 60 km/Woche, 6 Tage, Konsistenz 20 | strong | 117,1 | 33 / 17 / 17 | 20,1 % | 30,0 → **49,1 km** | **Fehlerhaft**: Long Run über Marathondistanz (B6); nur 4 von 6 Tagen genutzt (B7); Peak fast doppelt so hoch wie die Basis |
| Erfahren, HM, Fussball Di/Do, Konsistenz 10 | moderate | 43,9 | 31 / 16 / 16 | 20,1 % | 14,0 → 16,7 km | Qualität liegt nicht vor Fussballtagen (korrekt), aber jede Qualitätseinheit liegt am Tag nach dem langen Lauf (B4) |
| Erfahren, Marathon, `very_tired`, Achillessehne gereizt, Konsistenz 12 | strong | 62,0 | 34 / 17 / 16 | 19,3 % | 18,2 → 23,6 km | **Zu wenig vorsichtig**: Beschwerden und schlechte Erholung verhindern Intensität nicht; Peak +77 % über der Basis (B5) |

Wochenumfänge (km) des PO-Profils in Engine 1.1.0:

24,9 · 26,2 · 27,1 · 23,8 · 29,5 · 30,6 · 31,8 · 27,9 · 34,1 · 35,4 · 36,4 · 31,8 · 38,9 · 40,1 · 41,2 · 32,0 · 25,6 · Rennwoche 42,2

Die Phasen verteilen sich auf 4 base, 5 build, 4 specific, 2 peak, 2 taper und 1 race. Alle Trainingseinheiten haben „Easy, conversational effort, RPE 3–4“.

**Einordnung des PO-Ziels (nur Kontext, keine Prognose):**
- Die Zielzeit 4:15 h entspricht 6:03 min/km.
- Die Riegel-Extrapolation (Exponent 1,06) ergibt aus 10 km/59:00 etwa 4:31 h und aus HM/2:18 etwa 4:48 h.
- Das Ziel ist damit ambitioniert gegenüber den gemeldeten Referenzen. Die Marathonextrapolation ist ausserdem besonders unsicher (Claim `race-preparation-cautious`).
- Eine bessere Planung soll das Ziel deshalb als Kontext nutzen, nicht als Trainingspace erzwingen.

## 4. Befundliste mit Priorität

| ID | Prio | Befund | Ort |
|---|---|---|---|
| B1 | **P1** | Die Zuverlässigkeit stammt nur aus dem optionalen Formularfeld. Beobachtete vertrauenswürdige Wochen bleiben unberücksichtigt. `limited` sperrt Qualität im ganzen Plan. | `pekiEngine.ts:84, 97, 268` |
| B2 | **P1** | Es fehlen Trainingsarten: Schwelle/Tempo, Intervalle (VO₂max), distanzspezifisches Renntempo (MP/HM/10k), Steigerungen, Progressionslauf. Es gibt keine phasenabhängige Progression. | `WorkoutKind`, `pekiEngine.ts:306–322` |
| B3 | **P1** | Das Pace-Modell und der Plan sind getrennt: Die Zonen steady, tempo und interval sind vorhanden, aber im Plan nicht vorgesehen. Die Zielpace bleibt unberücksichtigt, auch als Kontext. | `pekiPace.ts:193–195`, `pekiDisplay.ts:26` |
| B4 | **P1** | Die Platzierung prüft keine harten Tage hintereinander. Die Wochentage werden numerisch sortiert (Sonntag = 0 zuerst), der lange Lauf liegt auf dem letzten Tag (Samstag) und die Qualität auf dem „ersten“ Tag (Sonntag). Ergebnis: Qualität folgt direkt auf den langen Lauf. Geprüft wird nur „nicht vor Fussball“. | `pekiEngine.ts:288–293` |
| B5 | **P1** | `limitationNote` (Beschwerden) erzeugt nur eine Warnung, `very_tired` nur −0,18 im Progressionsfaktor. Beides verhindert keine Intensität und dämpft den Peak kaum. Die Planerstellung ist damit weniger vorsichtig als die Adaption, die bei Schmerz sofort reduziert. | `pekiEngine.ts:87, 246, 268` |
| B6 | **P1** | Es gibt kein absolutes oder distanzbezogenes Long-Run-Maximum: Beim Pro-Profil sind es 49,1 km, also mehr als die Marathondistanz. Der Anteil von 42 % am Wochenumfang skaliert ungebremst. Für 4-Tage-Pläne wirkt der Deckel von 52 % gleichzeitig zu restriktiv (PO: 21,4 km < 23 km bisher). | `pekiEngine.ts:294–305` |
| B7 | P2 | Höchstens 4 Läufe pro Woche (`runCount`), auch wenn 6 Tage verfügbar sind. Hohe Umfänge werden dadurch auf sehr lange lockere Einheiten konzentriert (pro: 19,9 km „easy“). | `pekiEngine.ts:265` |
| B8 | P2 | Hohe Peak-Faktoren für Fortgeschrittene: 60 → 117 km (+95 %) in 15 Wochen. Das ist eine Produktheuristik ohne Bezug zu einer belegten Steigerungsgrenze (Claim `progressive-load-individual`: es gibt keine sichere Prozentregel; daraus folgt aber auch keine Erlaubnis für +95 %). | `pekiEngine.ts:77–100` |
| B9 | P2 | Die Warnung „No recent performance result was supplied“ prüft nur das Altfeld `performanceDistanceKm`, nicht `performanceResults`. Die App übergibt beides, Direktaufrufer erhalten aber widersprüchliche Warnungen. | `pekiEngine.ts:243` |
| B10 | P2 | Bestehende Pläne werden nicht neu bewertet: Die Zuverlässigkeit wird einmal bei der Erstellung festgelegt, und es gibt keinen kontrollierten Pfad „Plan aktualisieren, Verlauf behalten“. | `PekiPage.create()`, `peki_coach_state` |
| B11 | P3 | Die Engine-Doku (`PEKI_TRAINING_ENGINE.md:52`) und `PEKI_TEST_SCENARIOS.md:19` beschreiben die Sperre, aber nicht, dass ein leeres optionales Feld alle Intensität entfernt. Die UI sagt das ebenfalls nicht. | Doku/UI |
| B12 | P3 | Für Anfänger gibt es auch nach erfolgreicher Grundlagenphase keine sanften Reize (z. B. Steigerungen). Das ist eher eine Coaching-Lücke als ein Fehler. | `canQuality` (`experience !== "beginner"`) |

## 5. Wissenschaftliche Prüfung

**Quellenlage.**
- Die Wissensbasis `pekiKnowledge.ts` enthält 25 Quellen (DOI/PMID) und 17 Claims. Die Inhalte wurden in Phase 6.10.11/8.5 anhand von PubMed-Datensätzen mit Abstract geprüft (`PEKI_SCIENTIFIC_VALIDATION.md`).
- **In dieser Phase wurden keine Volltexte erneut gelesen.** Die Zuordnung unten stützt sich auf die im Repository dokumentierten Claims und Metadaten. Aussagen, die über diese Claims hinausgehen, sind als Coaching-Praxis oder Produktheuristik gekennzeichnet.
- Neue Studien werden nicht eingeführt.

Kategorien: **E** = durch einen dokumentierten Claim gestützte Evidenz. **C** = gängige Coaching-Empfehlung (in den Quellen des Repos nicht als Wirksamkeitsnachweis belegt). **H** = PEKI-Produktheuristik.

| Prinzip | Kategorie | Repo-Claim / Quelle | Umsetzung in 1.1.0 | Bewertung |
|---|---|---|---|---|
| Periodisierung (Grundlage → Aufbau → spezifisch → Taper) | E (Grad A, ohne universelles Modell) | `periodization-context`; Mølmen 2019, Doherty 2020 | Phasen vorhanden, aber inhaltlich gleich: nur der Umfang ändert sich | **Lücke**: Phasen ohne unterschiedlichen Trainingsschwerpunkt |
| Intensitätsverteilung (polarisiert/pyramidal, 80/20 deskriptiv) | E (A/B) | `polarized-not-universal`, `80-20-descriptive`; Rosenblat 2025, Oliveira 2024, Seiler 2006 | PO: 100 % locker; sonst etwa 80 % locker / 20 % „controlled“ | Kein Pflichtverhältnis nötig. **100 % locker über 18 Wochen** bei erfahrener Person widerspricht aber den beschriebenen Verteilungen, die alle einen Anteil höherer Intensität enthalten |
| Schwellentraining | E (A) zur Methodenabhängigkeit; C für konkrete Formate | `lactate-threshold-context`, `zones-method-dependent`; Faude 2009 | Nur generisch „controlled, RPE 6–7“ | Formate wie 3–4 × 8–10 min oder 20–30 min Tempo sind Coaching-Praxis (C). RPE-Steuerung ist mit der Evidenz vereinbar |
| Intervalle | E (A): keine Universalformel | `intervals-individual`; interval-programming-2021 (Metaanalyse) | Nicht vorhanden | Kein „bestes Rezept“, aber Intervalle sind ein belegter Reiz. Ihr Fehlen ist eine Lücke |
| Wettkampfspezifische Einheiten (MP/HM/10k-Tempo) | C; E (B) nur zur Vorsicht bei Prognosen | `race-preparation-cautious`, `long-run-context` | Nicht vorhanden; Phase `specific` nur dem Namen nach | Lücke. Zielpace nur als Kontext und begrenzt durch die aktuelle Leistung (wie im Pace-Modell schon umgesetzt) |
| Lange Läufe | E (B): assoziiert, keine Pflichtdistanz | `long-run-context`; Doherty 2020 | 34–42 % Anteil, Deckel 52 %, +10 %/Woche | Kein absolutes Maximum (49 km!) und keine Distanzlogik. Der Deckel ignoriert den bereits gelaufenen längsten Lauf als Untergrenze |
| Regeneration und Belastungswochen | E (A) Konsensus Überlastung; Rhythmus H | `recovery-overtraining`; Meeusen 2013 | Jede 4. Woche ×0,84 | Plausibel als Heuristik. Harte Tage hintereinander (B4) widersprechen dem Erholungsprinzip |
| Belastungssteigerung | E (B): individuell, keine sichere %-Regel | `progressive-load-individual`, `injury-not-single-factor`; Frandsen 2025, Damsted 2018 | Faktormodell 0,12–0,95 × Ereignislast | Für die PO-Basis konservativ. Für hohe Basis aggressiv (+95 %). Beschwerden bremsen nicht (B5) |
| Taper | E (A) | `taper-reduce-load`; Wang 2023 | 1–3 Wochen, Faktoren 0,78/0,62/0,5 | Plausibel. In der Taper-Literatur wird meist die Intensität erhalten (C/E). Da in 1.1.0 ohnehin keine Intensität existiert, ist dieser Aspekt nicht umsetzbar |
| Individuelle Pace/RPE | E (A) Methodenabhängigkeit; Pace-Bänder H | `zones-method-dependent`, `pace-no-prescription` (H); Scudamore 2018 | RPE-Steuerung, Pace nur in der Anzeige, wenn das Datengate erfüllt ist | Gute Grundlage. Mit RPE-Primärsteuerung und Pace als Zusatz anwenden statt verwerfen |
| Zusatzbelastung Fussball | E (B) | `football-load`; Ribeiro 2021, 2024 | Kein harter Lauf am Tag vor dem Sport, Peak −5 %/Tag | Teilweise korrekt. Der Tag **nach** dem Fussball (Erholung) und der lange Lauf werden nicht geprüft |

**Fazit:** Die Engine ist nicht „zu wissenschaftlich vorsichtig“, sondern **uneinheitlich vorsichtig**. Wo Daten vorhanden sind, sperrt sie Intensität wegen eines leeren Feldes. Wo Beschwerden gemeldet sind, plant sie trotzdem Intensität. Die dokumentierten Claims verlangen individuelle, signalbasierte Steuerung, nicht den Verzicht auf intensive Reize.

## 6. Umsetzungsvorschlag Phase 9.5d.2 (Engine 1.2.0)

**Grundsatz:** Die Regeln gelten für alle Nutzer und Distanzen (5k, 10k, HM, Marathon), nicht als Sonderfall für den PO. Belastungsart und -menge richten sich nach der individuellen Toleranz. Intensität wird nie gegen Schmerz- oder Erholungssignale erzwungen.

### 6.1 Zuverlässigkeit aus Daten (B1, B10)

- `consistencyEvidence` = Maximum aus Formularfeld und beobachteten vertrauenswürdigen Wochen mit mindestens 2 Läufen (Fenster ggf. auf 12 Wochen erweitern; `selectPekiRuns` existiert bereits).
- Zuverlässigkeit **pro Planabschnitt** statt einmal pro Plan. Ohne Daten liegt sie bei Planstart bei `limited`. Ab dem Zeitpunkt, an dem genügend Wochen belegbar sind, schaltet ein Wochen-Checkpoint die Intensitätsstufe frei. Das geschieht über den bestehenden Adaptionsvorschlag mit Nutzerbestätigung, nicht automatisch.
- `limited` reduziert Intensität statt sie zu sperren: Zuerst kommen Steigerungen und kurze Schwellenblöcke, danach volle Formate.

### 6.2 Trainingsbibliothek mit Stufen (B2, B12)

| Art | Ziel | Beispiel-Progression (C/H) | Freigabe |
|---|---|---|---|
| `strides` | Lauftechnik/Neuromuskulär | 4–8 × 15–20 s nach lockerem Lauf | auch Anfänger ab Woche 4 ohne Schmerz |
| `threshold` | Schwelle | 3 × 6 → 4 × 8 → 3 × 12 min, RPE 6–7 | nicht Anfänger, Basis ≥ 15 km, kein Schmerz |
| `intervals` | VO₂max-Reiz | 5 × 3 → 6 × 3 → 5 × 4 min, RPE 8 | moderate+, nicht `tired`/`very_tired`, nicht in Wochen mit 2 Sporttagen |
| `race_pace` | Wettkampfspezifisch | MP: 2 × 15 → 2 × 25 min / im Long Run 30–60 min; HM: 3 × 10 → 3 × 15 min; 10k: 5 × 1 km | Phasen `specific`/`peak` |
| `progression` | Ermüdungsresistenz | letzte 15–20 % eines lockeren Laufs bei steady | build+ |
| `easy` / `long` / `recovery` | Grundlage | wie bisher | immer |

Phasenschwerpunkte:
- **base:** easy plus strides, optional kurze Schwelle;
- **build:** Schwelle plus Intervalle im Wechsel;
- **specific:** Renntempo plus Schwelle;
- **peak:** Renntempo im Long Run;
- **taper:** Umfang −, kurze Renntempo-Reize bleiben;
- **Erholungswoche:** nur strides.

Pro Woche gilt:
- bei 3–4 Lauftagen höchstens 1 harte Einheit plus Long Run; bei 5 oder mehr Lauftagen und Zuverlässigkeit `strong` höchstens 2;
- Qualitätsanteil 10–20 % des Umfangs (deskriptiv, H);
- keine zwei harten Tage hintereinander (Long Run, Qualität, Fussball);
- 48 h Abstand zwischen hart und hart, als Heuristik gekennzeichnet.

### 6.3 Gates und Sicherheit (B5)

- Eine `limitationNote` oder ein aktueller Schmerz in der Analyse ergibt keine Intervalle und kein Renntempo. Erlaubt sind höchstens strides und ein Peak-Faktor ≤ dem für `normal`. Die UI fordert klar auf, die Beschwerden abklären zu lassen.
- `very_tired` ergibt nur easy, strides und Long Run, bis eine Rückmeldung „normal“ vorliegt. `tired` hebt die Intervallstufe auf.
- Pro zusätzlichem Sporttag sinkt die maximale Zahl harter Läufe. Der Tag nach Fussball zählt als Erholungstag.

### 6.4 Pace und Ziel (B3)

- Steuerung primär über RPE und Beschreibung. Pace-Bänder aus `recommendPekiPaces` werden angezeigt, wenn das bestehende Datengate erfüllt ist. Dabei erhält jede neue Art ihre Zone:
  - `threshold` → tempo;
  - `intervals` → interval;
  - `race_pace` → steady/race.
- Die Zielpace dient nur als Kontext. Ist sie schneller als die modellierte aktuelle Leistung, zeigt die App die konservativere Zone und erklärt die Differenz (das Pace-Modell setzt das bereits so um).

### 6.5 Langer Lauf (B6, B7)

- Distanzbezogene Obergrenzen (H, klar gekennzeichnet), jeweils zusätzlich begrenzt auf ≤ 45–50 % des Wochenumfangs:

  | Distanz | Obergrenze langer Lauf |
  |---|---|
  | 5k | ≈ 12 km |
  | 10k | ≈ 16 km |
  | HM | ≈ 22 km |
  | Marathon | ≈ 32–35 km oder ≈ 3 h |

- Der zuletzt bestätigte längste Lauf ist **Startkontext und Untergrenze**, solange Erholung und Schmerzfreiheit vorliegen. Der Plan fällt nicht unter bereits Geleistetes zurück; der Anstieg bleibt gedeckelt.
- `runCount` folgt den verfügbaren Tagen (bis 6). Damit wird hoher Umfang verteilt statt in sehr lange lockere Läufe gepresst.
- Peak-Faktor für hohe Basis nach oben begrenzen (z. B. ≤ +50 % gegenüber der Basis, H).

### 6.6 Kontrollierte Aktualisierung bestehender Pläne (B10)

1. Die Funktion `previewPlanUpgrade(state, newInput)` (rein, ohne Mutation) erzeugt einen neuen Plan mit Engine 1.2.0 und gleichem Event.
2. **Unverändert bleiben:**
   - alle Workouts mit Datum < heute;
   - alle Workouts mit Status `completed`/`missed`/`skipped`, mit `feedback` oder mit `linkedActivityId`;
   - `adjustments`, `history` und die Adaptionsereignisse.
3. Ersetzt werden nur zukünftige `planned` Workouts ohne Feedback und ohne Verknüpfung. Neue IDs erhalten ein Versionspräfix; bestehende IDs werden nie wiederverwendet. Dadurch bleiben `peki_activity_links` (unique `workout_id`) eindeutig.
4. Die Vorschau zeigt den Diff pro Woche (alt → neu, Arten, km). Übernommen wird erst nach ausdrücklicher Bestätigung. Ein Historieneintrag hält `engineVersion alt → neu`, den Grund und den Zeitpunkt fest; der vorherige Plan wird als Snapshot in `history` aufbewahrt.
5. Server: Der bestehende Grundsatz „Do not trust a browser-supplied replacement plan“ bleibt bestehen. Die Übernahme braucht eine RPC, die serverseitig prüft, dass vergangene und verknüpfte Workouts identisch bleiben. **Dafür ist eine Migration nötig, die eine separate Freigabe erfordert.** Alternativ läuft die Aktualisierung über den bestehenden expliziten Ersetzen-Pfad, falls dieser die Erhaltungsregeln serverseitig schon prüft. Das ist in 9.5d.2 zuerst zu verifizieren.
6. Keine automatische Regeneration. `PEKI_AUTO_APPLY_ENABLED` bleibt unberührt.

### 6.7 Tests 9.5d.2

- Die Charakterisierungstests dieser Phase entfallen mit der Versionsänderung automatisch.
- Neue Invarianten für alle 6 Szenarien:
  - kein Long Run über der Distanzgrenze;
  - keine harten Tage hintereinander;
  - kein Intervall oder Renntempo bei Schmerz oder `very_tired`;
  - Anteil der Qualität 0–20 %;
  - Marathon und HM mit Renntempo in `specific`;
  - der PO-ähnliche Fall erhält Intensität ohne Formularfeld.
- Bestehende Suiten erweitern: Longitudinal-Simulation (12 Profile × 24 Wochen) und Adaption (Zonenzuordnung der neuen Arten).
- Ein Upgrade-Test belegt, dass completed, missed, Feedback, `linkedActivityId` und History byte-gleich bleiben.
- Anzeige: DE/EN-Texte für alle neuen Arten, `pekiDisplay`-Zonenzuordnung.

### 6.8 Reihenfolge

1. P1 (B1, B4, B5, B6): Sperre lösen, Platzierung korrigieren, Sicherheit und Long Run regeln.
2. P1 (B2, B3): Bibliothek und Pace-Zuordnung.
3. P2 (B7, B8, B9, B10): Lauftage, Peak-Deckel, Warnung, Upgrade-Pfad (Migration nur nach Freigabe).
4. P3: Doku und UI-Erklärung.

## 7. Abgrenzung

- Es gibt keine Änderungen an `shared/` oder `src/` und keine Änderungen an Produktionsdaten, Plänen, Automatikeinstellungen, Migrationen oder Secrets. Es fand kein Merge, kein Deployment und kein Force-Push statt.
- Neu sind nur das Analyseskript `tests/tools/peki-plan-audit.mjs` (wird nicht von `npm test` ausgeführt), Charakterisierungstests und Dokumentation.
- Phase 9.5e und Phase 10 sind nicht begonnen. Die WAITING-Punkte 6.23, Garmin-Auto-EXP-Praxisabnahme und Phase 10 bleiben unverändert.

## Nachtrag Phase 9.5d.2

Die Befunde werden mit der wissenschaftlichen Engine 2.0.0 adressiert: [PEKI_SCIENTIFIC_IMPLEMENTATION_9_5D2.md](PEKI_SCIENTIFIC_IMPLEMENTATION_9_5D2.md)
(Engine 1.2.0 ist überholt). Die Charakterisierung von 1.1.0 bleibt in `tests/pekiTrainingAudit95d1.test.mjs`; Vorher/Nachher
prüft `tests/pekiScientificMatrix.test.mjs`.
