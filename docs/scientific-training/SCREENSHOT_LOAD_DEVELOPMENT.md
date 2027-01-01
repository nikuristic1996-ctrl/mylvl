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
| (d) zusätzliche Steigerung | nur objektive Läufe | `proven`, `grow`, `growLong`, `MORE_THAN_PLANNED`, erster Schritt des langen Laufs |

- Innerhalb des Plans zählt ein Screenshot-Lauf höchstens wie geplant. Mehrleistung aus Screenshots öffnet darum keine höhere Grenze.
- Eine vollständige Woche ohne genügend objektive Läufe wird **gehalten**. Neue Begründung `GROWTH_NOT_RECORDED` statt `WEEK_INCOMPLETE` oder `LONG_RUN_MISSED`.
- Keine neue Steigerungsregel, keine geänderte Grenze. Ungeklärte Kopien bleiben überall ausgeschlossen.

## 3. Vergleich vorher / nachher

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

## 5. Fachlich offen

- Nach einer echten Pause oder einer Entlastung wegen Müdigkeit steigt der Plan nur mit objektiven Läufen wieder. Mit Screenshots allein bleibt er auf dem reduzierten Umfang. Das ist die Regel aus PR #107;
  ob die Rückkehr zum **früher schon gelaufenen** Umfang auch mit Screenshots erlaubt sein soll, ist eine fachliche Entscheidung.
- Die Vorschau eines neuen Plans zeigt spätere Steigerungen wie bei einer eigenen Angabe. Jede Wochenauswertung hält sie ohne objektive Läufe an. Wird der Plan ohne Wochenauswertung benutzt, wirkt diese Bremse nicht.
