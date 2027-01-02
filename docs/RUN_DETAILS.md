# Erweiterte Laufdaten

Aufträge 83623 und 83624. Code: `shared/domain/activity/runDetails.ts`. Der Datenfluss ist im Entwicklungsstand vollständig.
**Produktiv gespeichert wird nichts:** Die Tabelle existiert nur als Vorschlag [`supabase/proposals/activity_run_details.sql`](../supabase/proposals/activity_run_details.sql).

## Was es gibt

| Angabe | Garmin | Screenshot (Apple Fitness, Strava usw.) | manuell |
|---|---|---|---|
| mittlere, maximale Herzfrequenz | vorhanden (`garmin_activity_imports`) | gelesen und strukturiert gespeichert | «Aktivität erfassen»; im Import korrigierbar |
| Herzfrequenzzonen | nicht importiert | gelesen (Zeit oder Anteil) | – |
| Kilometersplits | nicht importiert | gelesen, mit Herzfrequenz, falls gezeigt | – |
| Höhenmeter | vorhanden | gelesen | im Import korrigierbar |
| Verlauf von Herzfrequenz, Pace, Höhe | nicht importiert | **nie**: eine gezeichnete Kurve ist keine Messreihe | – |
| RPE, Erholung, Beschwerden | über die Planeinheit | über die Planeinheit | über die Planeinheit |
| RPE ohne Planeinheit | – | freiwillig beim Bestätigen | freiwillig im Formular |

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
Splits als Tabelle, dazu Durchschnitts- und Maximalpuls, Höhenmeter und RPE als Kacheln. Linien entstehen nur aus Messreihen. Ohne
gespeicherte Werte bleibt die Ansicht wie bisher.

## Vom Screenshot bis zur Auswertung

1. `importRunDetails` übernimmt nur, was die laufende Person bestätigt hat; `manualRunDetails` prüft die eigene Eingabe.
2. `saveRunDetails` speichert nach der Aktivität. Ein erneuter Import ergänzt Fehlendes, ersetzt nichts und bucht keine EXP.
3. `readRunDetails` in `supabase/functions/peki-scientific/handler.ts` liest mit den Rechten der angemeldeten Person nur eigene Zeilen.
4. `performanceTrend.ts` wertet sie aus. Gleiche Werte ergeben unabhängig von der Herkunft dieselbe Entscheidung
   (`tests/pekiScreenshotFlow.test.mjs`).

Fehlt die Tabelle, gilt «keine Werte»: Import, Plan und Ansicht laufen wie bisher, und die App sagt, dass selbst eingegebene Werte nicht
gespeichert wurden. Jeder andere Lesefehler bricht die Auswertung ab, statt vorhandene Werte als fehlend zu behandeln.

Nicht jeder Screenshot zeigt alles: Apple Fitness und Strava zeigen in den nachgebauten Ansichten keinen Maximalpuls. Die echte
Texterkennung liest dort Durchschnittspuls und alle Splits; von den Strava-Zonen blieben in der Nachbildung zwei von fünf ungelesen.
Unvollständige Zonen gelten als unbekannt, nicht als locker.

## Speicherung und Datenschutz (Vorschlag)

- Eine Zeile je Lauf und Herkunft; eigene Zeilen lesen, ändern, löschen. Ein Browser kann keine Aufzeichnung vortäuschen und
  nichts an fremde Aktivitäten hängen.
- Gelöscht wird mit der Aktivität, mit dem Garmin-Import und mit dem Konto.
- App und Datenbank prüfen denselben Vertrag mit denselben Fällen (`tests/fixtures/run-details-cases.mjs`).
- EXP, Duplikatschutz, `award-activity` und die Aktivitätsbasis von Coach Peki bleiben unverändert.

Vor der produktiven Nutzung nötig: Freigabe der Migration und des Datenschutztexts (Entwurf in `knowledgeContent.ts`), Eintrag in
`supabase/production-migrations.json` und `tests/native/account-seed.sql`. Reihenfolge: zuerst Datenschutztext und Migration, dann Edge
Function und App. Einen weiteren Schalter gibt es nicht.

**Messreihen brauchen zusätzlich** einen Garmin-Import der FIT-Datei oder Apple Health/Health Connect. PR #102 liest FIT-Dateien für
Abschnitte und schliesst Herzfrequenz heute ausdrücklich aus.
