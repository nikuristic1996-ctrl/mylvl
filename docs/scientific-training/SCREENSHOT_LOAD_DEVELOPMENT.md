# Trainingsdaten jeder Herkunft im Entwicklungsplan

Stand 01.01.2027, Auftrag 83606, baut auf PR #107 auf. Löst die Nachweispolitik der Aufträge 83592 und 83600 ab. Betrifft nur Scientific-Pläne (Stufe 4 bleibt gesperrt, Kontext `test_only`).
EXP, OCR, Buchungen, der bestehende Plan und alle Freigabesperren sind unverändert.

## 1. Produktentscheidung

Eine Garmin-Uhr ist keine Voraussetzung für einen adaptiven Plan. Wer sein Training erfasst, ist für richtige Angaben selbst verantwortlich. Die Herkunft eines Laufs allein sperrt nichts mehr.
Coach Peki ist ein Laufcoach, keine medizinische App: keine Diagnose, kein Behandlungsplan.

## 2. Vier getrennte Fragen

| Frage | Antwort | Ort |
|---|---|---|
| **Herkunft** | Garmin, bestätigter Screenshot, eigener Eintrag | bleibt am Datensatz: `source`, `validationStatus`, `pekiObjective`; sichtbar im Laufprotokoll |
| **Vollständigkeit** | Distanz 0.2–100 km, Dauer bis 600 min, Tempo 2.5–20 min/km, kein Teildatensatz, keine ungeklärte Kopie | bestehende Regeln in `classifyPekiRun`, unverändert; fehlende Werte werden nie ergänzt |
| **Aussagekraft** | genug Wochen und wiederholte Läufe für Kategorie, Tempo und Umfang | bestehende Regeln in `assessBasis`, `assessAbility`, `trainingPacing`, unverändert |
| **Trainingsbereitschaft** | Rückmeldungen, Check-in, Pausen, Schmerz | bestehende Schutz- und Auswertungsregeln, unverändert |

Für den Plan zählt ein Lauf, wenn er vollständig ist (`selectPlanningRuns`). Ob er etwas **beweist**, ist eine andere Frage: `trainingOnly` gilt weiterhin für EXP, Tempoanalyse und die Anpassung des bisherigen Plans.
Kein Eintrag wird als verifiziert gekennzeichnet. Die Texte sagen darum «erfasst» statt «aufgezeichnet».

### Was sich im Code geändert hat

- Die Herkunftsfilter aus PR #107 in `shared/domain/peki/scientific/` sind entfernt: aktueller Umfang, Steigerung, langer Lauf, Qualitätsstufen, Kategorie, Tempo, Leistungsreferenzen und die Pakete 2–4. Die Dateien entsprechen dort wieder `main`.
- Die Hilfsregeln aus Auftrag 83600, die nur wegen der Herkunft nötig waren (`creditedRuns`, `growthBasis`, `upTo`, `restore`, `GROWTH_NOT_RECORDED`), sind ersatzlos entfernt.
- **Eigene Einträge** («Aktivität erfassen») speichert die App immer als `unverified`. Scientific-Pläne zählten sie bisher gar nicht. Jetzt zählen sie, lassen sich mit einer Einheit verknüpfen und erscheinen in der Wochenkontrolle.
  Sieht ein eigener Eintrag wie ein anderer Lauf desselben Tages aus (bestehende Toleranz 3 % / 5 %), zählt nur der andere.
- **Neuberechnung** (`previousCourse`): Ein neuer Plan macht dort weiter, wo die Wochenauswertung des laufenden Plans weitermachen würde, und behält beim gleichen Wettkampf dessen Beginn.

## 3. Erhaltene Korrekturen und Sicherheitsregeln

| Korrektur | Stand |
|---|---|
| A1 Wiederherstellung nach Pause, Untererfüllung, Müdigkeit, Schmerz | bestehende Rückkehrschritte (10 %, kleine Wochen 10 min, Wiederaufbau nach Pause) für jede Quelle |
| B1 keine unbegründet hohen neuen Pläne | Start beim gezeigten Umfang, nur bestehende Steigerungsschritte, Obergrenzen, Entlastungswochen und Taper |
| B2 keine Umgehung durch Neuberechnung | gilt jetzt für **jede** Quelle. Vorher verlor eine Neuberechnung die Entlastungswochen und die Reduktion nach Müdigkeit, auch bei Garmin |
| doppelte Einheiten-Namen | `dev<n>r<m>-…` bleibt |
| Neuling im Taper | bleibt |

Keine Schwelle ist neu oder geändert. Sicherheitsstopps, Erholungssperre, Müdigkeits- und Schmerzreaktion, Wochen- und Langlaufgrenzen, Pausenregeln und die Freigaben SW-/MED-/PO-S4 sind unverändert.

## 4. Vergleich

Ausgang 295 min pro Woche, langer Lauf 120 min, Marathonziel, vier Lauftage, echter Serverweg mit Auswertung und Plan-Check an jedem Montag. Geplante Minuten, Woche 1–15, `d` = Entlastungswoche, letzte Woche Taper. Vorher: `6a89621b`.

| Fall | Garmin vorher | nur Screenshots vorher | nur manuell vorher | nachher, jede Quelle |
|---|---|---|---|---|
| 1 Vollständig erfüllt | gleich | 290 290 231d 290 290 290 231d 290 290 290 231d 290 290 290 245 | 75 75 50d 75 20 20 20d 20 20 20 20d 20 20 20 20 | **292 310 246d 323 340 339 271d 356 367 365 290d 364 365 365 310** |
| 2 Drei Wochen Pause | gleich | 290 290 231d 290 290 102 102 111 125 135 109d 150 165 180 150 | 75 75 50d 75 20 20 20d 20 20 20 20d 20 20 20 20 | **292 310 246d 323 325 105 105 114 125 141 109d 156 170 185 155** |
| 3 Wiederholte Untererfüllung | gleich | 290 290 231d 290 290 190 102 111 125 135 109d 150 165 180 150 | 75 75 50d 75 20 20 20d 20 20 20 20d 20 20 20 20 | **292 310 246d 323 325 191 100 109 120 136 109d 151 165 180 150** |
| 4 Müdigkeit | gleich | 290 290 231d 290 255 265 186d 285 285 285 231d 285 285 285 230 | 75 75 50d 75 20 20 20d 20 20 20 20d 20 20 20 20 | **292 310 246d 323 265 290 206d 306 322 320 255d 335 355 355 300** |
| 5 Gemeldeter Schmerz | gleich | 290 290 231d 290 140 265 211d 285 285 285 231d 285 285 285 230 | 75 75 50d 75 20 20 20d 20 20 20 20d 20 20 20 20 | **292 310 246d 323 135 135 149 160 177 185 153d 204 225 245 200** ¹ |
| 6 Pause, dann Müdigkeit | gleich | 290 290 231d 290 290 102 111 125 85 80 71d 109 123 135 111 | 75 75 50d 75 20 20 20d 20 20 20 20d 20 20 20 20 | **292 310 246d 323 325 105 114 125 105 80 71d 110 125 139 114** |
| 7 30 % mehr als geplant | gleich | 290 280 231d 290 290 290 231d 290 290 290 231d 290 290 290 245 | 75 75 50d 75 20 20 20d 20 20 20 20d 20 20 20 20 | **292 285 271d 338 345 391 351d 401 397 445 410d 404 445 445 395** |
| 8 Neuberechnung alle 2 Wochen | 292 310 295 308 315 331 311 323 317 335 335 350 335 350 285 | 290 290 285 285 290 290 290 290 285 285 290 290 290 290 240 | 75 75 75 75 75 75 75 75 75 75 75 75 75 75 25 | **292 310 246d 323 340 356 286d 358 367 365 291d 366 365 365 310** |
| 9 dasselbe mit 30 % mehr | 292 285 365 355 400 396 396 398 392 445 445 445 445 445 375 | 290 280 285 285 290 290 290 290 285 285 290 290 290 290 240 | 75 75 75 75 75 75 75 75 75 75 75 75 75 75 25 | **292 285 271d 338 375 391 351d 398 392 445 351d 396 445 445 350** |
| 10 Neuberechnung nach Müdigkeit | 292 310 246d 323 300 300 296 313 327 330 260d 345 360 360 305 | 290 290 231d 290 285 290 290 290 290 290 231d 290 290 290 245 | 75 75 50d 75 75 84 75 75 75 75 20d 20 20 20 20 | **292 310 246d 323 290 290 206d 263 287 305 240d 319 335 335 280** |
| 11 Lückenhafte Historie | gleich | 195 215 171d 235 260 285 226d 290 290 290 231d 290 290 290 245 | 75 75 50d 75 20 20 20d 20 20 20 20d 20 20 20 20 | **192 215 171d 238 260 284 226d 301 312 330 265d 349 365 365 305** |
| 12 Ungeklärte Kopien | gleich | 290 290 231d 290 290 290 231d 290 290 290 231d 290 290 290 245 | 75 75 50d 75 20 20 20d 20 20 20 20d 20 20 20 20 | **292 310 246d 323 340 339 271d 356 367 365 290d 364 365 365 310** |
| 13 Stufe A ohne Wochenauswertung | gleich | 290 290 231d 290 290 290 231d 290 290 290 231d 290 290 290 245 | 75 84 50d 75 75 60 50d 60 70 80 60d 85 92 92 75 | **292 310 246d 323 340 339 271d 356 367 365 290d 364 365 365 305** |

¹ Seit Auftrag 83613: Die Meldung wird in der Datenbank gehalten und nach Woche 5 bestätigt beendet; danach gilt der vorsichtige Wiedereinstieg. Vorher 306 min direkt nach 135 min ([Begründung](CP_SCIENTIFIC_RELEASE_REQUIREMENTS.md)).

«Jede Quelle»: Garmin, nur Screenshots, nur manuell, zwei gemischte Historien, Wechsel bei Planbeginn, Wechsel in Woche 5, wöchentlicher Wechsel. Verglichen sind alle Wochen, Entscheidungen, Gründe und jede einzelne Einheit: **keine Abweichung**.

| Fall | langer Lauf, Woche 1–15 | Qualitätsminuten |
|---|---|---|
| 1 Vollständig erfüllt | 130 140 110 150 160 160 125 170 175 175 140 175 175 175 125 | 8 10 1 10 15 18 1 15 20 24 0 24 30 30 0 |
| 2 Drei Wochen Pause | 130 140 110 150 150 45 45 49 50 55 44 60 65 70 50 | 8 10 1 10 15 0 0 0 0 15 0 15 15 20 0 |
| 4 Müdigkeit | 130 140 110 150 135 0 95 135 145 155 120 165 175 175 125 | 8 10 1 10 0 0 1 15 20 20 0 24 24 30 0 |
| 13 Stufe A ohne Wochenauswertung | 130 140 110 150 160 160 125 170 175 175 140 175 175 175 125 | 8 10 1 10 15 18 1 15 20 24 0 24 30 30 0 |

Die 205 Referenzverläufe aus `repro-development` sind unverändert, und dieselben 205 Verläufe ergeben mit ausschliesslich manuellen und mit ausschliesslich Screenshot-Läufen byte-identische Ergebnisse.

### Beabsichtigte Abweichungen zum vorherigen Stand

1. Pläne aus Screenshots, eigenen Einträgen und gemischten Historien entwickeln sich wie mit Garmin.
2. Neuberechnungen (Fälle 8–10) unterscheiden sich auch für Garmin: Entlastungswochen bleiben, die Reduktion nach Müdigkeit bleibt (290 statt 300 min in Woche 5), Mehrleistung wird in denselben Schritten übernommen (338 statt 365 min als erster Schritt).

### Verbleibende Unterschiede zwischen den Quellen

| Unterschied | Begründung |
|---|---|
| Garmin-Teildatensätze und unbestätigte Screenshots zählen nicht | Vollständigkeit und offene Bestätigung, nicht Herkunft |
| Ein eigener Eintrag weicht bei einer möglichen Kopie dem anderen Datensatz | derselbe Lauf soll nur einmal zählen; der Eintrag ist der ungenauere |
| Eigene Einträge tragen 12:00 Uhr als Zeit und zählen am selben Tag in einzelnen Prüfungen erst ab Mittag | die Erfassung fragt keine Uhrzeit ab; ab dem Nachmittag und für jede Wochenauswertung ohne Wirkung |
| Der bisherige Plan, die Tempoanalyse und die Zeitprognose verwenden weiterhin ihre eigenen Regeln | ausdrücklich nicht Teil des Auftrags |

## 5. Minimaler Datenvertrag für zusätzliche Angaben

Heute verfügbar und verwendet:

| Angabe | Feld | Garmin | Screenshot | manuell | Verwendung im Plan |
|---|---|---|---|---|---|
| Distanz, Dauer | `distance` (km), `duration` (min) | ja | ja | ja | Pflicht; ohne beide zählt der Lauf nicht |
| Tempo | aus Distanz und Dauer berechnet | ja | ja | ja | Trainingsbereiche, Leistungsreferenz; ein separat gelesenes Tempo wird nicht verwendet |
| Rückmeldung | `feedback`: `rpe`, `recovery`, `pain` je Einheit | ja | ja | ja | Auswertung und Schutzregeln; fehlt sie, gilt sie als unbekannt |
| mittlere Herzfrequenz | `providerDetails.averageHeartRateBpm` | ja | nur als Text im Nachweis | nein | nur Anzeige, keine Planentscheidung |
| Herzfrequenzzonen, Kilometer-Splits | – | nein | mit 83607 nur als Text in den Notizen | nein | keine; Notizen werden nie ausgewertet (gekürzt, frei bearbeitbar) |

Für spätere Erweiterungen (Auftrag 83607 und danach) genügt ein einziges optionales Feld an der Aktivität. Es ist **nicht** implementiert, und nichts hängt davon ab:

```ts
type RunDetails = {
  averageHeartRateBpm?: number;                       // 30–240
  maximumHeartRateBpm?: number;                       // >= Mittelwert
  heartRateZones?: { zone: 1 | 2 | 3 | 4 | 5; seconds: number }[];
  splits?: { seconds: number; meters: number; heartRateBpm?: number }[];  // in Laufreihenfolge
};
```

Regeln:

1. Jedes Feld ist optional. Fehlt es, plant Coach Peki genau wie heute.
2. Nur gelesene und vom Nutzer bestätigte Werte. Nichts schätzen, nichts aus Diagrammen ableiten, Lücken nicht füllen.
3. Zonen ohne die Grenzen der Uhr sind nur Anzeige: Jede App teilt anders ein.
4. Splits gelten nur, wenn ihre Summe zu Distanz und Dauer des Laufs passt. Die Form entspricht `RecordedSection` aus PR #101 (`seconds`, `meters`), die Qualitätsauswertung kann sie ohne Umbau lesen. Ganze Kilometer zeigen dort keine kürzeren Intervalle.
5. Die Werte ändern weder EXP noch `validationStatus`. Herzfrequenz in Planentscheidungen braucht eine eigene Fachfreigabe.

## 6. Wiederholen

```bash
node --experimental-strip-types --no-warnings docs/scientific-training/repro-screenshot-load/development-matrix.mjs
```

`SHARD=0/2` und `SHARD=1/2` teilen die Rechnung, `ROOT=<Checkout>` rechnet einen anderen Stand (dort muss `tests/support/pekiSourceCourse.mjs` liegen). `source-matrix.mjs` zeigt zusätzlich die Entscheidungen jeder Woche.
Regression: `tests/pekiSourceNeutral.test.mjs`, `tests/pekiLoadReturn.test.mjs`, `tests/pekiScreenshotContinuity.test.mjs`, `tests/pekiScreenshotLoad.test.mjs`.

## 7. Integration mit #106 und #101

Geprüft in einer lokalen Integration von #110, #106, #101 und #109 auf dem echten Serverweg. Alle Quellen ergeben auch dort identische Pläne, auch mit den Freigaben der Stufe A und MED-S4-2 (synthetisch).

Beim Zusammenführen nötig:

1. `pekiWorkoutMatching.ts` (#106): `usedActivityIds` aus #106 übernehmen, für die Auswahl der Läufe `selectRunsOf(plan)` aus #110 verwenden.
2. `server.ts` (#106): `idPrefix` aus #106 und `...previousCourse(…)` aus #110 gelten gemeinsam.
3. `personalPlan.ts` (#106), `returnToPreviousPlan`: `ranToday` muss `selectPekiRuns(activities, { from: today, to: today }).used` verwenden statt `canonicalRuns`. Der Rückweg stellt den bisherigen Plan her, und dessen Regeln prüft auch die Datenbank.
   Ohne diese Zeile lehnt sie den Rückweg mit `return_mismatch` ab, wenn heute nur ein eigener Eintrag erfasst wurde. **Git meldet hier keinen Konflikt**; `tests/fixtures/peki-personal-plan-db.mjs` schlägt an.
4. Texte und Migrationseinträge: beide Ergänzungen übernehmen.

Mit #101 wiederholt der Plan nach einer anstrengenden schnellen Einheit diese Stufe. Die Fälle 4 und 5 weichen darum dort um höchstens 4 min pro Woche ab, für jede Quelle gleich.

## 8. Separater Befund, nicht geändert: 140, 140 und 65 Minuten

Wer bei üblichen 295 min drei Wochen lang 140, 140 und 65 min läuft, erhält danach 102 min. Ursache ist die bestehende Pausenregel: Drei Wochen unter der Hälfte des üblichen Umfangs (`review.partial` 0.5, `partialWeeks` 3)
gelten als Pause, und der Wiederaufbau beginnt mit dem Anteil für eine Pause von 21 Tagen. Das gilt für jede Quelle. Eine Änderung braucht eine wissenschaftliche Begründung und eine ausdrückliche Freigabe.
