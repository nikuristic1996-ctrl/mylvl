# Coach Peki – Persönliche Simulation im Vorschauzugang

Stand: 30.12.2026 · Engine 2.1.0, unverändert · ergänzt [Pilot-Matrix §7](CP_SCIENTIFIC_PILOT_MATRIX.md). **Keine fachliche Freigabe, kein Trainingspilot.**

Zweck: Wer den Vorschauzugang hat, sieht neben dem Grundplan, wie die vollständige Engine (P1 bis P4, Belastungsmodell Stufe 2 und 3) den Plan über die
ganze Vorbereitung weiterführen würde. Persönliche Ergebnisse gehören nicht ins Repository.

## 1. Ablauf

`preview` / `create` mit `simulation: "optimal" | "realistic" | "break"`, nur für Konten mit `peki_scientific_preview_only`. Der Server liest dieselben Daten wie
für den Testplan, prüft Gesundheitssperren und Grundplan und ruft dann `simulateTraining` (`simulation.ts`) auf. Woche für Woche laufen dort **derselbe Serverkern und
dieselbe Prüfung** wie im echten Betrieb: Basisprüfung, Tempo, Progression, Plan-Check, jeweils Vorschau und Bestätigung.

| Szenario | Annahme (fest, daher wiederholbar) |
|---|---|
| Optimal | jede Einheit wie geplant, gut vertragen, jeder Vorschlag bestätigt |
| Realistisch | von elf Einheiten fällt eine aus, eine wird auf 80 % verkürzt, die übrigen schwanken um höchstens 7 %. Elf ist zu 2 bis 6 Einheiten pro Woche teilerfremd: Ausfälle treffen alle Wochentage |
| Trainingspause | fünf Wochen Training (die laufende mitgezählt), drei ganze Wochen Pause («Ferien, Alltag»), keine Prüfung in den Ferien, die erste am Montag der Rückkehr |

Simulierte Läufe haben das eigene mediane lockere Tempo. Neue Resultate werden nicht erfunden; Tempi enden, wenn die echte Referenz veraltet. Kilometer sind geschätzt.

## 2. Trennung vom echten Training

- `simulateTraining` bekommt nur Werte: Profil, Läufe, Gesundheitsstatus, Zeitpunkt, Szenario. Keinen Datenbankclient und keine echten Serverfunktionen. Der «Speicher»
  sind Variablen einer einzigen Anfrage.
- Die synthetischen Freigaben (`test_only`) sind in dieser Datei privat und hängen nur an diesem Speicher. Im Browser-Bundle fehlen sie; die App importiert nur Typen.
- MED-P3-1 bis -3, SW-P2-08 und SW-P2-11 bleiben auch in der Simulation zu. Im Repository ist keine Freigabe eingetragen.
- Die Antwort hat weder Plan-ID noch Vorschauticket, Anpassungseinträge, Verknüpfungen oder Rückmeldungen. `confirm` bleibt `403 preview_only`.
- Pilotkonten erhalten mit `simulation` `400`, alle übrigen `403`. Ein gespeicherter Stopp blockiert die Simulation wie den Testplan.

## 3. Rechenzeit

Eine Simulation brauchte lokal 2 bis 3,4 s Rechenzeit; Edge Functions haben rund 2 s. Fast alles entfiel auf `pekiLocalDay`, das für jeden Aufruf einen Datumsformatierer neu
anlegte. Er wird jetzt wiederverwendet: rund 0,5 bis 0,9 s. Die Ergebnisse sind gleich (Vergleich über zwei Jahre samt Zeitumstellungen, 152 frühere Verläufe in Stufe 2
und 3 byte-identisch). Pro Anfrage wird ein Szenario gerechnet. Auf der Edge Function selbst ist die Zeit noch nicht gemessen.

## 4. Für später vorgemerkt, nicht geändert

- Deutsche und englische Trainingsbezeichnungen gemischt; Minuten teils mit Dezimalstellen.
- Der Plan-Check senkt die laufende Rückkehrwoche nach einer Pause nur teilweise; die neue Basis gilt ab dem folgenden Montag. Die erste Woche kann dadurch grösser sein als die zweite.
- Wochenschritte brauchen das 5-Minuten-Raster: Liegt die Grenze (+5 %) knapp darunter, entfällt der Schritt ganz.
- Nur bei zusätzlich geöffneten, weiterhin gesperrten MED-P3-Regeln: Der Server lehnt manche eigenen Progressionsvorschläge ab (`p3_protected_week_growth`). Vor einer Freigabe dieser Regeln klären.
