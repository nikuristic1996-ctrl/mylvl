# Erweiterte Laufdaten

Auftrag 83623. Code: `shared/domain/activity/runDetails.ts`. **Die Speicherung ist ausgeschaltet** (`RUN_DETAILS_ENABLED = false`);
die Tabelle existiert nur als Vorschlag [`supabase/proposals/activity_run_details.sql`](../supabase/proposals/activity_run_details.sql).

## Was es gibt

| Angabe | Garmin | Screenshot (Apple Fitness, Strava usw.) | manuell |
|---|---|---|---|
| mittlere, maximale Herzfrequenz | vorhanden (`garmin_activity_imports`) | gelesen, bisher nur Notiztext; jetzt strukturiert | im Import korrigierbar; kein Feld im manuellen Formular |
| Herzfrequenzzonen | nicht importiert | gelesen (Zeit oder Anteil) | – |
| Kilometersplits | nicht importiert | gelesen, mit Herzfrequenz, falls gezeigt | – |
| Höhenmeter | vorhanden | gelesen | im Import korrigierbar |
| Verlauf von Herzfrequenz, Pace, Höhe | nicht importiert | **nie**: eine gezeichnete Kurve ist keine Messreihe | – |
| RPE, Erholung, Beschwerden | über die Planeinheit | über die Planeinheit | über die Planeinheit |
| RPE ohne Planeinheit | im Vertrag vorgesehen, Eingabe fehlt noch | ebenso | ebenso |

Kein Wert ist Pflicht. Wer ohne Pulsmessung läuft, importiert, plant und wertet aus wie bisher.

## Datenvertrag

- **Herkunft je Zeile:** `recorded` (vom Gerät), `screenshot` (gelesen und bestätigt), `entered` (selbst eingegeben oder korrigiert).
  Zeilen verschiedener Herkunft stehen nebeneinander und überschreiben sich nicht.
- **Art des Werts:** Messreihe, Werte je Abschnitt oder ein Wert für den ganzen Lauf. Eine Messreihe gibt es nur mit `recorded`.
- Lücken bleiben `null`. Lange Aufzeichnungen werden ausgedünnt (jede n-te echte Messung, höchstens 2000), nie gemittelt.
- Verworfen wird, was nicht eindeutig ist: Runden ohne Distanz, doppelte Nummern, Mittelwert über Maximum, Tempo ohne Einheit. Die
  Länge des letzten angebrochenen Kilometers bleibt unbekannt.
- Die Anstrengungsbewertung einer anderen App (`appEffortScore`) ist kein RPE.
- Keine Position, keine Uhrzeit, kein Gerät, kein Bild, kein erkannter Text.

## Lesen für Diagramme

`runCharts(lauf, zeilen)` liefert je Diagramm genau eine Form: `series`, `splits`, `average`/`total` oder `missing`, immer mit
Herkunft. Eine Messreihe geht vor Abschnitten, diese vor dem Durchschnitt. `complete: false` heisst: Ein Teil des Laufs ist unbekannt.

Die erste Ansicht in den Laufdetails (`src/components/RunCharts.tsx`) zeigt Herzfrequenz und Pace als Linie, Zonen als Balken und
Splits als Tabelle. Linien entstehen nur aus Messreihen. Solange die Speicherung aus ist, bleibt die Ansicht wie bisher.

## Speicherung und Datenschutz (Vorschlag)

- Eine Zeile je Lauf und Herkunft; eigene Zeilen lesen, ändern, löschen. Ein Browser kann keine Aufzeichnung vortäuschen und
  nichts an fremde Aktivitäten hängen.
- Gelöscht wird mit der Aktivität, mit dem Garmin-Import und mit dem Konto.
- App und Datenbank prüfen denselben Vertrag mit denselben Fällen (`tests/fixtures/run-details-cases.mjs`).
- EXP, Duplikatschutz, `award-activity` und die Aktivitätsbasis von Coach Peki bleiben unverändert.

Vor dem Einschalten nötig: Freigabe der Migration, Datenschutztext für Gesundheitsdaten, Eintrag in
`supabase/production-migrations.json` und `tests/native/account-seed.sql`, danach `RUN_DETAILS_ENABLED = true` und der Leser
`readRunDetails` in `supabase/functions/peki-scientific/handler.ts`.

**Messreihen brauchen zusätzlich** einen Garmin-Import der FIT-Datei oder Apple Health/Health Connect. PR #102 liest FIT-Dateien für
Abschnitte und schliesst Herzfrequenz heute ausdrücklich aus.
