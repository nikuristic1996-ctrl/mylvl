# Bestätigte Screenshot-Läufe im Entwicklungsplan (QA107-F04)

Stand 01.01.2027, baut auf PR #107 auf. Betrifft nur die gesperrte Stufe 4 der Scientific-Engine (Kontext `test_only`). EXP, OCR, Buchung, der bestehende Plan und alle Freigabesperren sind unverändert.

## 1. Ursache

PR #107 kennzeichnet bestätigte Screenshot-Läufe als `trainingOnly`: absolvierte Belastung, aber kein objektiver Leistungsnachweis. Die Entwicklungsplanung verwendete für vier verschiedene Fragen dieselbe
gefilterte Liste ohne diese Läufe:

| Stelle | Frage | Folge ohne Screenshot-Läufe |
|---|---|---|
| `assessAbility` | aktuelle Belastung, langer Lauf, Kontinuität, Kategorie | 0 min Woche, 0 min langer Lauf, Kategorie «Einstieg», Start mit Geh-Lauf-Wochen |
| `developmentReference` | was zuletzt gelaufen wurde (Obergrenze der nächsten Woche, Plan-Check, Serverprüfung) | 0 min; die nächste Woche fällt auf den Mindestwert, der Plan-Check meldet `RECENT_LOAD_LIMIT` |
| `assessBasis` in der Wochenauswertung | Wochenumfang, 30-Tage-Werte | leer oder eigene Angabe |
| `reviewDevelopment` | Begründung | eine vollständig gelaufene Woche heisst «unvollständig»; die selbst verursachten kleinen Wochen gelten später als Pause (`CAREFUL_RETURN`) |

Die Verkleinerung verstärkt sich selbst: kleiner Plan → kleine gelaufene Wochen → angebliche Pause → Wiederaufbau.

## 2. Trennung

| Frage | Zählt | Umsetzung |
|---|---|---|
| (a) absolvierte Belastung, langer Lauf | alle bestätigten Läufe | `ability.load`, `ability.endurance`, `developmentReference` |
| (b) Kontinuität, Pausen, Erholung | alle bestätigten Läufe | Kategorie bis «regelmässig», Pausen- und Ausfallregeln |
| (c) Leistungsnachweis | nur objektive Läufe | Tempo, bestätigte Leistungen, Qualitätsabfolge, Kategorie «erfahren» (ausser eine stimmige Angabe trägt sie schon) |
| (d) Steigerung über das frühere Niveau | nur objektive Läufe | `proven`, `growthBasis().free`, `MORE_THAN_PLANNED`, erster Schritt des langen Laufs |
| (e) Rückkehr zum früher vertragenen Umfang | alle bestätigten Läufe, Screenshots höchstens wie geplant | `restore`, `EARLIER_LOAD` (Abschnitt 5) |

- Innerhalb des Plans zählt ein Screenshot-Lauf höchstens wie geplant. Mehrleistung aus Screenshots öffnet darum keine höhere Grenze.
- Eine vollständige Woche ohne genügend objektive Läufe wird **gehalten**. Neue Begründung `GROWTH_NOT_RECORDED` statt `WEEK_INCOMPLETE` oder `LONG_RUN_MISSED`.
- Keine neue Steigerungsregel, keine geänderte Grenze. Ungeklärte Kopien bleiben überall ausgeschlossen.

## 3. Vergleich vorher / nachher (erster Schritt, Auftrag 83592)

`nachher` ist der Stand vor Auftrag 83600. Rückkehr nach Reduktionen, neue Pläne und Neuberechnung: Abschnitt 5 mit den heutigen Werten.

Sechs Wochen mit 60, 55, 60 und 120 min (295 min), Marathonziel, vier Lauftage, echter Serverweg mit Auswertung und Plan-Check an jedem Montag. Geplante Minuten je Woche, `d` = Entlastungswoche.
`vorher` ist PR #107 (`992b6c3f`). «Wechsel» = Garmin-Historie, Plan ab Woche 1 nur noch mit Screenshots.

| Fall | Quelle | vorher, Wochen 1–8 | nachher, Wochen 1–8 |
|---|---|---|---|
| vollständig | Garmin | 292 310 246d 323 340 339 271d 356 | unverändert |
| vollständig | Screenshots | 75 75 50d 102 102 102 78d 102 | 290 290 231d 290 290 290 231d 290 |
| vollständig | gemischt | 195 195 181d 132 112 112 102 102 | 290 290 231d 293 295 291 231d 293 |
| vollständig | Wechsel | 292 295 231d 293 20 20 20d 100 | 292 295 231d 293 295 291 231d 293 |
| Pause in Woche 4–6 | Garmin | 292 310 246d 323 325 105 105 114 | unverändert |
| Pause in Woche 4–6 | Screenshots | 75 75 50d 102 102 102 102 102 | 290 290 231d 290 290 102 102 102 |
| Pause in Woche 4–6 | gemischt | 195 195 181d 132 112 102 102 102 | 290 290 231d 293 295 102 102 102 |
| Pause in Woche 4–6 | Wechsel | 292 295 231d 293 20 100 100 100 | 292 295 231d 293 295 100 100 100 |
| Hälfte fehlt in Woche 4–6 | Garmin | 292 310 246d 323 325 191 100 109 | unverändert |
| Hälfte fehlt in Woche 4–6 | Screenshots | 75 75 50d 102 102 60 30d 40 | 290 290 231d 290 290 190 102 102 |
| Hälfte fehlt in Woche 4–6 | gemischt | 195 195 181d 132 112 112 102 102 | 290 290 231d 293 295 181 102 102 |
| Hälfte fehlt in Woche 4–6 | Wechsel | 292 295 231d 293 20 20 100 100 | 292 295 231d 293 295 176 100 100 |
| Müdigkeit in Woche 4–5 | Garmin | 292 310 246d 323 265 290 206d 306 | unverändert |
| Müdigkeit in Woche 4–5 | Screenshots | 75 75 50d 102 75 90 65d 84 | 290 290 231d 290 255 265 186d 265 |
| Müdigkeit in Woche 4–5 | gemischt | 195 195 181d 132 80 110 102 102 | 290 290 231d 293 240 265 186d 263 |
| Müdigkeit in Woche 4–5 | Wechsel | 292 295 231d 293 20 20 20d 100 | 292 295 231d 293 240 265 186d 263 |
| Schmerz in Woche 4 | Garmin | 292 310 246d 323 135 306 241d 321 | unverändert |
| Schmerz in Woche 4 | Screenshots | 75 75 50d 102 65 103 80d 103 | 290 290 231d 290 140 275 221d 275 |
| Schmerz in Woche 4 | gemischt | 195 195 181d 132 40 110 102 102 | 290 290 231d 293 135 276 221d 278 |
| Schmerz in Woche 4 | Wechsel | 292 295 231d 293 20 20 20d 100 | 292 295 231d 293 125 276 221d 278 |
| ungeklärte Kopien | Garmin | 292 310 246d 323 340 339 271d 356 | unverändert |
| ungeklärte Kopien | Screenshots | 75 75 50d 102 102 102 78d 102 | 290 290 231d 290 290 290 231d 290 |
| ungeklärte Kopien | gemischt | 195 195 181d 132 112 112 102 102 | 290 290 231d 293 295 291 231d 293 |
| ungeklärte Kopien | Wechsel | 292 295 231d 293 20 20 20d 100 | 292 295 231d 293 295 291 231d 293 |
| 30 % mehr als geplant | Garmin | 292 285 271d 338 345 391 351d 401 | unverändert |
| 30 % mehr als geplant | Screenshots | 75 75 50d 102 102 102 78d 102 | 290 280 231d 290 290 290 231d 290 |
| 30 % mehr als geplant | gemischt | 195 210 196d 158 156 156 125d 66 | 290 280 231d 293 295 291 231d 293 |
| 30 % mehr als geplant | Wechsel | 292 270 231d 293 20 20 20d 130 | 292 270 231d 293 295 291 231d 293 |
| Pause von 4 Wochen vor dem Plan | Garmin | 83 91 99 107 121 131 105d 143 | unverändert |
| Pause von 4 Wochen vor dem Plan | Screenshots | 75 83 83 83 83 83 65d 83 | 83 83 83 83 83 83 65d 83 |
| Pause von 4 Wochen vor dem Plan | gemischt | 40 40 40 40 40 40 30d 40 | 83 81 89 99 96 100 80d 110 |
| Pause von 4 Wochen vor dem Plan | Wechsel | 83 83 83 83 83 83 65d 83 | unverändert |
| Historie jede zweite Woche unvollständig | Garmin | 192 215 171d 238 260 284 226d 301 | unverändert |
| Historie jede zweite Woche unvollständig | Screenshots | 75 75 50d 102 102 102 78d 102 | 175 175 141d 175 175 175 141d 175 |
| Historie jede zweite Woche unvollständig | gemischt | 175 175 141d 130 90 102 102 102 | 175 175 141d 175 175 176 141d 178 |
| Historie jede zweite Woche unvollständig | Wechsel | 192 195 151d 193 20 20 20d 63 | 192 195 151d 193 195 196 151d 193 |

Eigene Angabe 45 km pro Woche, längster Lauf 18 km, nur Screenshots: vorher 290 120 231d 120 20 20 102 102, nachher 290 290 231d 290 290 290 231d 290.

Neu erstellter Plan (Woche 1–4, Minuten/langer Lauf): Garmin vorher 295/130 310/140 247/110d 325/150, nachher 295/130 310/140 247/110d 325/150; Screenshots vorher 90/0 90/0 60/0d 90/0, nachher 295/120 310/130 247/100d 325/140; gemischt vorher 295/65 310/70 247/55d 325/75, nachher 295/120 310/130 247/100d 325/140.

## 4. Wiederholen

```bash
node --experimental-strip-types --no-warnings docs/scientific-training/repro-screenshot-load/source-matrix.mjs
```

`ROOT=<Checkout>` rechnet einen anderen Stand; dort muss `tests/support/pekiSourceCourse.mjs` liegen. Regression: `tests/pekiScreenshotContinuity.test.mjs`. Verläufe nur mit objektiven Läufen sind unverändert:
205 von 205 Verläufen aus `repro-development` byte-identisch zu PR #107. Dieselben 205 Verläufe mit Screenshots im Plan: kein Fehler, keine vom Server abgelehnte Änderung (vorher 10 Verläufe mit Ablehnung oder Hinweis).
Dafür erhält ein Neuling, der beim Taper noch bei Geh-Lauf-Einheiten ist, in der leichteren Woche weniger davon; vorher lehnte der Server die Auswertung ab.

## 5. Halten, wiederherstellen, steigern (Auftrag 83600)

Produktentscheidung: Coach Peki ist ein Laufcoach, keine medizinische App. Massgebend ist das absolvierte Training. Peki stellt keine Diagnose und erstellt keinen Behandlungsplan.

| Entscheidung | Voraussetzung | Grenze |
|---|---|---|
| **halten** | Woche absolviert, kein objektiver Nachweis, früherer Umfang erreicht | aktueller Umfang (`upTo`) |
| **wiederherstellen** | Woche absolviert (bestehende 70 %), Umfang unter dem früheren, keine negative Häufung, kein Sicherheitsstopp | früher vertragener Umfang (`restore`), nie darüber |
| **steigern** | objektive Läufe tragen die Woche, bei einem neuen Plan die letzten vier Wochen (bestehende 70 %) | bisherige Regeln, unverändert |

- **A1.** `anchor.restore` merkt sich Umfang und langen Lauf vor einer Reduktion, egal ob Pause, Untererfüllung, Müdigkeit oder Schmerz. Schrittweite: die bestehenden Rückkehrschritte (10 %, kleine Wochen 10 min; nach Pause
  `rebuild`). Eine unvollständige oder schlecht vertragene Woche hält oder reduziert wie bisher. Begründung für den Läufer: `EARLIER_LOAD`.
- **B1.** Ohne objektive Läufe endet der Plan schon bei der Erstellung beim gezeigten Umfang (`anchor.upTo`): Wochen, langer Lauf und Qualitätsstufen. Entlastungswochen und Taper bleiben an ihrer Stelle und rechnen vom gehaltenen Umfang.
- **B2.** `creditedRuns`: In Wochen mit Plan zählt ein Screenshot-Lauf für die Planbasis höchstens wie geplant, über alle ersetzten Pläne hinweg, auch beim bisherigen Plan ohne Minuten (Kilometer × eigenes Tempo der Woche).
  Erfassung, Wochensummen, Pausen- und Sicherheitsregeln verwenden weiterhin den vollen Lauf. Objektive Läufe zählen immer voll.
- Keine neue Zahl: 70 % (`review.counts`), 98 % (Rückkehr gilt als erreicht), 10 %, 28 Tage und die Rundung auf 5 min bestehen schon.

### Vergleichsmatrix

Ausgang 295 min pro Woche, langer Lauf 120 min, Marathonziel, echter Serverweg, 15 Wochen. `d` = Entlastungswoche, letzte Woche meist schon Taper. «Plan-Spitze» = umfangreichste Woche des neu erstellten Plans.

| Fall | Ausgang | Plan-Spitze | tatsächlich geplant, Woche 1–15 (Fall 9: 1–27) | tiefste Woche | Wiederherstellungsziel | Progressionsgrenze | Entscheidungsgründe |
|---|---|---|---|---|---|---|---|
| 1 Garmin-only | 295 | 368 | 292 310 246d 323 340 339 271d 356 367 365 290d 364 365 365 310 | 292 | – | frei | continue 15× |
| 2 Screenshot-only | 295 | 295 | 290 290 231d 290 290 290 231d 290 290 290 231d 290 290 290 245 | 290 | – | 295 | continue 15×, GROWTH_NOT_RECORDED 15× |
| 3 Gemischte Historie | 295 | 295 | 290 290 231d 293 295 291 231d 293 292 295 235d 291 295 295 245 | 290 | – | 295 | continue 14×, GROWTH_NOT_RECORDED 15× |
| 4a Wechsel wöchentlich | 295 | 295 | 292 310 246d 308 310 326 256d 323 322 340 270d 339 340 355 300 | 292 | – | frei, 295, 310, 326 | continue 12×, GROWTH_NOT_RECORDED 11× |
| 4b Garmin, ab Woche 5 Screenshots | 295 | 368 | 292 310 246d 323 340 341 271d 341 337 340 270d 341 340 340 285 | 292 | – | frei, 340 | continue 13×, GROWTH_NOT_RECORDED 11× |
| 5 Drei Wochen Pause | 295 | 295 | 290 290 231d 290 290 102 102 111 125 135 109d 150 165 180 150 | 102 | 295 | 295 | continue 12×, GROWTH_NOT_RECORDED 3×, hold 1×, WEEK_INCOMPLETE 1×, CAREFUL_RETURN 2×, EARLIER_LOAD 9× |
| 6 Wiederholte Untererfüllung | 295 | 295 | 290 290 231d 290 290 190 102 111 125 135 109d 150 165 180 150 | 102 | 295 | 295 | continue 12×, GROWTH_NOT_RECORDED 3×, hold 1×, WEEK_INCOMPLETE 1×, REPEATED_INCOMPLETE 1×, CAREFUL_RETURN 1×, EARLIER_LOAD 9× |
| 7 Müdigkeit | 295 | 295 | 290 290 231d 290 255 265 186d 285 285 285 231d 285 285 285 230 | 255 | 295 | 295 | continue 6×, GROWTH_NOT_RECORDED 11×, NEGATIVE_FEEDBACK 2×, SAFETY_FIRST 1×, EARLIER_LOAD 1× |
| 8 Gemeldeter Schmerz | 295 | 295 | 290 290 231d 290 140 265 211d 285 285 285 231d 285 285 285 230 | 140 | 295 | 295 | continue 7×, GROWTH_NOT_RECORDED 11×, blocked 1×, RECOVERY_HOLD 1×, NEGATIVE_FEEDBACK 1×, EARLIER_LOAD 2× |
| 9 Volle Erfüllung nach Pause, 27 Wochen | 295 | 295 | 290 290 290 290 231d 102 102 111 125 135 150 165 131d 180 200 220 176d 235 250 270 226d 280 280 280 231d 280 280 | 102 | 295 | 295, 290 | continue 17×, GROWTH_NOT_RECORDED 9×, hold 1×, WEEK_INCOMPLETE 1×, CAREFUL_RETURN 2×, EARLIER_LOAD 15× |
| 10 30 % mehr, Screenshots | 295 | 295 | 290 280 231d 290 290 290 231d 290 290 290 231d 290 290 290 245 | 280 | – | 295 | hold 15×, GROWTH_NOT_RECORDED 15× |
| 11 30 % mehr, Garmin | 295 | 368 | 292 285 271d 338 345 391 351d 401 397 445 410d 404 445 445 395 | 285 | 371, 380, 439, 508 | frei | continue 1×, MORE_THAN_PLANNED 14×, EXTRA_LONG_RUN 3×, more 7× |
| 12a Neuberechnung alle 2 Wochen | 295 | 295 | 290 290 285 285 290 290 290 290 285 285 290 290 290 290 240 | 285 | 295 | 295 | continue 8×, GROWTH_NOT_RECORDED 7×, RECALCULATED 7× |
| 12b dasselbe mit 30 % mehr | 295 | 295 | 290 280 285 285 290 290 290 290 285 285 290 290 290 290 240 | 280 | 295 | 295 | hold 7×, GROWTH_NOT_RECORDED 7×, RECALCULATED 7×, continue 1× |
| 12c 30 % mehr, Garmin | 295 | 368 | 292 285 365 355 400 396 396 398 392 445 445 445 445 445 375 | 285 | 371, 380, 462, 475, 515, 579 | frei | continue 5×, RECALCULATED 7×, REPEATED_EXTRA_WEEK 3× |
| 13a Stufe A, Garmin | 295 | 368 | 292 310 246d 323 340 339 271d 356 367 365 290d 364 365 365 305 | 292 | – | frei | – 15× |
| 13b Stufe A, Screenshots | 295 | 295 | 290 290 231d 290 290 290 231d 290 290 290 231d 290 290 290 245 | 290 | – | 295 | – 15× |
| 13c Stufe A, gemischt | 295 | 295 | 290 290 231d 290 290 290 231d 290 290 290 231d 290 290 290 245 | 290 | – | 295 | – 15× |

Vorher (`7bb8de76`), gleiche Fälle:

| Fall | Plan-Spitze | tatsächlich geplant | Auswertung nach Neuberechnung vom Server abgelehnt |
|---|---|---|---|
| 1 Garmin-only | 368 | 292 310 246d 323 340 339 271d 356 367 365 290d 364 365 365 310 | nein |
| 2 Screenshot-only | 415 | 290 290 231d 290 290 290 231d 290 290 290 231d 290 290 290 245 | nein |
| 3 Gemischte Historie | 368 | 290 290 231d 293 295 291 231d 293 292 295 235d 291 295 295 245 | nein |
| 4a Wechsel wöchentlich | 368 | 292 310 246d 308 310 326 256d 323 322 340 270d 339 340 355 300 | nein |
| 4b Garmin, ab Woche 5 Screenshots | 368 | 292 310 246d 323 340 341 271d 341 337 340 270d 341 340 340 285 | nein |
| 5 Drei Wochen Pause | 415 | 290 290 231d 290 290 102 102 102 102 102 78d 102 102 102 85 | nein |
| 6 Wiederholte Untererfüllung | 415 | 290 290 231d 290 290 190 102 102 102 102 78d 102 102 102 85 | nein |
| 7 Müdigkeit | 415 | 290 290 231d 290 255 265 186d 265 265 265 211d 265 265 265 220 | nein |
| 8 Gemeldeter Schmerz | 415 | 290 290 231d 290 140 275 221d 275 275 275 221d 275 275 275 230 | nein |
| 9 Volle Erfüllung nach Pause, 27 Wochen | 430 | 290 290 290 290 231d 102 102 102 102 102 102 102 78d 102 102 102 78d 102 102 102 78d 102 102 102 78d 102 102 | nein |
| 10 30 % mehr, Screenshots | 415 | 290 280 231d 290 290 290 231d 290 290 290 231d 290 290 290 245 | nein |
| 11 30 % mehr, Garmin | 368 | 292 285 271d 338 345 391 351d 401 397 445 410d 404 445 445 395 | nein |
| 12a Neuberechnung alle 2 Wochen | 415 | 290 290 285 302 285 302 290 307 295 307 300 312 300 317 255 | ja |
| 12b dasselbe mit 30 % mehr | 415 | 290 280 320 315 330 337 330 337 330 337 330 337 330 337 320 | ja |
| 12c 30 % mehr, Garmin | 368 | 292 285 365 345 400 396 396 398 392 445 445 445 445 445 375 | ja |
| 13a Stufe A, Garmin | 368 | 292 310 246d 323 340 339 271d 356 367 365 290d 364 365 365 305 | nein |
| 13b Stufe A, Screenshots | 415 | 290 307 246d 320 335 334 271d 340 342 365 300d 349 375 375 330 | nein |
| 13c Stufe A, gemischt | 368 | 290 307 246d 318 330 329 271d 336 332 355 290d 339 355 355 305 | nein |

Ausschliesslich Stufe A (Integration mit PR #106, nur deren Freigaben, Wochenauswertung gesperrt): dieselben Werte wie in den Fällen 12 und 13.

### Beabsichtigte Abweichungen

1. Neue Pläne ohne objektive Grundlage steigen nicht mehr: Spitze 295 statt 415 min (nur Screenshots) oder 368 min (gemischt). Qualitätseinheiten bleiben auf der ersten Stufe; die Wochenauswertung zählte sie ohne objektiven Nachweis schon bisher nicht weiter.
2. Nach einer Reduktion steigt der Umfang wieder, im Beispiel von 102 auf 280 min. Die letzten 2 % bis 295 min entfallen durch die bestehende 98-%-Schwelle und die Rundung der Einheiten.
3. Nach einer Neuberechnung heissen die Einheiten der Wochenauswertung `dev<n>r<m>-…` statt `dev<m>-…`. Bisher kollidierten die Namen mit dem ersetzten Plan, der Wettkampf fiel heraus und der Server lehnte die Auswertung ab (`race_invalid`), auch bei Garmin-Läufern.
4. Im wöchentlichen Wechsel (4a) steigt der Plan weiterhin in den Wochen, die objektiv belegt sind.

Unverändert: 205 von 205 objektiven Verläufen aus `repro-development` und 240 von 240 Plänen aus `repro-stage-a` (Prüfsumme `1738bda8938694b7`, identisch zu `main`). Mit Screenshots im Plan keine abgelehnte Änderung und kein Verlauf mit höherer Spitze als mit objektiven Läufen.

Ein Plan ganz ohne aufgezeichnete Läufe (nur eigene Angaben) rechnet wie bisher. Stufe A erstellt für diesen Fall keinen Plan (`NO_RUNS_RECORDED`).

```bash
node --experimental-strip-types --no-warnings docs/scientific-training/repro-screenshot-load/development-matrix.mjs
```

Regression: `tests/pekiLoadReturn.test.mjs`.

## 6. Separater Befund, nicht geändert: 140, 140 und 65 Minuten

Wer bei üblichen 295 min drei Wochen lang 140, 140 und 65 min läuft, erhält danach 102 min. Ursache ist die bestehende Pausenregel: Drei Wochen unter der Hälfte des üblichen Umfangs (`review.partial` 0.5, `partialWeeks` 3; 140 von 295 sind 47 %)
gelten als Pause, und der Wiederaufbau beginnt mit dem Anteil für eine Pause von 21 Tagen. Der neue Umfang liegt damit unter dem zuletzt Gelaufenen von 140 min.
Das gilt unabhängig von der Quelle (Garmin: 130, 130, 55 → 100 min) und stammt nicht aus PR #110. Eine Änderung braucht eine wissenschaftliche Begründung und eine ausdrückliche Freigabe.
Seit Auftrag 83600 führt der Weg von dort wieder zurück.
