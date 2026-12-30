# Coach Peki – Persönliche Simulation im Vorschauzugang

Stand: 30.12.2026 · Engine 2.1.0, unverändert · ergänzt [Pilot-Matrix §7](CP_SCIENTIFIC_PILOT_MATRIX.md). **Keine fachliche Freigabe, kein Trainingspilot.**

Zweck: Wer den Vorschauzugang hat, sieht neben dem Grundplan, wie der [Entwicklungsplan (Stufe 4)](CP_SCIENTIFIC_DEVELOPMENT_STAGE4.md) über die ganze
Vorbereitung verlaufen würde. Der Grundplan selbst folgt weiterhin den heutigen Regeln. Persönliche Ergebnisse gehören nicht ins Repository.

## 1. Ablauf

`preview` / `create` mit `simulation: "optimal" | "realistic" | "break"`, nur für Konten mit `peki_scientific_preview_only`. Der Server liest dieselben Daten wie
für den Testplan, prüft Gesundheitssperren und Grundplan und ruft dann `simulateTraining` (`simulation.ts`) auf. Woche für Woche laufen dort **derselbe Serverkern und
dieselbe Prüfung** wie im echten Betrieb: Wochenauswertung und Plan-Check, jeweils Vorschau und Bestätigung.

| Szenario | Annahme (fest, daher wiederholbar) |
|---|---|
| Optimal | jede Einheit wie geplant, gut vertragen, jeder Vorschlag bestätigt |
| Realistisch | von elf Einheiten fällt eine aus, eine wird auf 80 % verkürzt, die übrigen schwanken um höchstens 7 %. Elf ist zu 2 bis 6 Einheiten pro Woche teilerfremd: Ausfälle treffen alle Wochentage |
| Trainingspause | fünf Wochen Training (die laufende mitgezählt), drei ganze Wochen Pause («Ferien, Alltag»), keine Prüfung in den Ferien, die erste am Montag der Rückkehr |

Bei kurzem Horizont beginnt die Pause früher, damit nach ihr vier Kalenderwochen bis und mit Rennwoche bleiben: ab 12 Wochen nach fünf Trainingswochen, bei 11 nach vier,
bei 8 nach einer. Unter 8 Wochen gibt es dieses Szenario nicht (`simulation_too_short`). Die App nennt die Daten der Pause. Die Engine ist davon nicht betroffen.

Die Zusammenfassung bestimmt den ersten Wochenumfang und den ersten langen Lauf getrennt: massgebend ist der erste geplante lange Lauf ausserhalb von Entlastung und Taper, auch wenn
die erste Trainingswoche keinen enthält. Gibt es keinen, steht dort «Kein langer Lauf geplant».

Die Wochen der angenommenen Pause werden gezeigt, zählen aber in keiner Summe, Spitzenwoche und keinem längsten Lauf. Daneben steht, was in der Simulation wirklich gelaufen wurde.

Simulierte Läufe haben die geplante Zeit und die dafür geschätzte Distanz. Neue Resultate werden nicht erfunden; eine ältere Leistung gilt mit breiteren Bereichen weiter.

## 2. Trennung vom echten Training

- `simulateTraining` bekommt nur Werte: Profil, Läufe, Gesundheitsstatus, Zeitpunkt, Szenario. Keinen Datenbankclient und keine echten Serverfunktionen. Der «Speicher»
  sind Variablen einer einzigen Anfrage.
- Die synthetischen Freigaben (`test_only`) sind in dieser Datei privat und hängen nur an diesem Speicher. Im Browser-Bundle fehlen sie; die App importiert nur Typen.
- Geöffnet ist nur der Entwurf der Stufe 4. Alle Freigaben der Pakete 2 bis 4 und der Stufe 3 bleiben auch in der Simulation zu. Im Repository ist keine Freigabe eingetragen.
- Die Antwort hat weder Plan-ID noch Vorschauticket, Anpassungseinträge, Verknüpfungen oder Rückmeldungen. `confirm` bleibt `403 preview_only`.
- Pilotkonten erhalten mit `simulation` `400`, alle übrigen `403`. Ein gespeicherter Stopp blockiert die Simulation wie den Testplan.

## 3. Rechenzeit und Begrenzung

**Höchstens 20 Kalenderwochen** (laufende Woche bis Rennwoche). Längere Simulationen lehnt der Server mit `422 simulation_too_long` ab, bevor die erste Woche gerechnet wird, und die App
erklärt es. Nichts wird gekürzt. Die Grenze steht nur in `simulation.ts`; Grundplan und reguläre Engine haben keine. Ein gespeicherter Stopp geht vor.

Pro Anfrage wird ein Szenario gerechnet. Die Karte startet keine zweite Anfrage, solange eine läuft (auch nicht nach einem Wechsel der Auswahl) oder das Ergebnis schon offen ist.

Ursache der früheren Laufzeit: Über die Hälfte entfiel auf `pekiLocalDay`, `pekiAddDays` und `pekiMondayOf`, die für dieselben Tage sehr oft aufgerufen werden. Sie merken sich
ihre Ergebnisse jetzt (höchstens 5000 Einträge je Funktion, reine Funktionen, gleiche Ergebnisse). Trainingsregeln sind nicht betroffen.

Die folgende Messung stammt aus der ersten Fassung (Pakete 2 bis 4). Mit Stufe 4 brauchen 16 bis 20 Wochen, fünf Trainingstage und 48 Wochen Historie lokal unter Node 0,3 bis 0,45 s CPU.

Messung lokal unter Deno 2.9.10, je Szenario ein neuer Prozess (Kaltstart), Millisekunden ohne Laden der Module. CPU umfasst alle Threads und liegt darum über der Wandzeit.

| Synthetischer Verlauf, Median aus 5 | Wand vorher → nachher | CPU vorher → nachher |
|---|---|---|
| 17 Wochen, optimal | 1232 → 452 | 1423 → 637 |
| 17 Wochen, realistisch | 1179 → 433 | 1353 → 576 |
| 17 Wochen, Pause | 1000 → 525 | 1146 → 655 |
| 20 Wochen, optimal | 1568 → 542 | 1785 → 749 |
| 20 Wochen, realistisch | 1724 → 571 | 1950 → 781 |
| 20 Wochen, Pause | 1330 → 645 | 1516 → 809 |

Ungünstigster gemessener Fall (20 Wochen, sechs Trainingstage, 48 Läufe, je eine Messung): bis 750 ms Wandzeit, 1,0 s CPU.

Edge Functions haben rund 2 s CPU pro Anfrage. Die lokale CPU ist kein Nachweis für die Produktion; dort ist die Zeit noch nicht gemessen. Vor der Korrektur lagen 20 Wochen bei
bis zu 2,0 s, ohne Reserve.

## 4. Für später vorgemerkt, nicht geändert

Betrifft nur die bisherigen Regeln, nicht den Entwicklungsplan:

- Der Plan-Check senkt die laufende Rückkehrwoche nach einer Pause nur teilweise; die neue Basis gilt ab dem folgenden Montag. Die erste Woche kann dadurch grösser sein als die zweite.
- Wochenschritte brauchen das 5-Minuten-Raster: Liegt die Grenze (+5 %) knapp darunter, entfällt der Schritt ganz.
- Nur bei zusätzlich geöffneten, weiterhin gesperrten MED-P3-Regeln: Der Server lehnt manche eigenen Progressionsvorschläge ab (`p3_protected_week_growth`). Vor einer Freigabe dieser Regeln klären.
