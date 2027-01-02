# Lauf-Ranking (Auftrag 83625)

Seite `/ranking`: **Global Run** (Rang, Name, Level, Gesamt-EXP, Distanz), **Woche Run** und **Monat Run** (ohne EXP).

## Was zählt

- Läufe aus Garmin (gebucht oder nur importiert), bestätigte Screenshots, eigene Einträge, ältere Einträge.
- Nicht: andere Sportarten, abgelehnte, strittige oder Demo-Einträge, unvollständige Garmin-Daten, Einträge mit Datum in der Zukunft und Werte
  ausserhalb der bestehenden Grenzen (`activityPlausibility.ts`: höchstens 250 km und 48 Stunden, mindestens 1:30 min/km).
- Kalender Europe/Zurich, Woche Montag bis Sonntag. Nichts wird gespeichert, gelöscht oder zurückgesetzt: jede Ansicht rechnet neu.

## Doppelte Läufe

- Eine bestätigte Verknüpfung zählt einmal. Ohne Verknüpfung gilt die Regel der Trainingsplanung (`pekiRunEligibility.ts`): gleicher Tag, Distanz
  bis 3 % (mindestens 0.15 km) und Dauer bis 5 % (mindestens 2 min) Unterschied. Dann zählt die Uhr vor dem Screenshot, beide vor dem eigenen Eintrag.
- Ein Uhr-Lauf ersetzt höchstens einen Screenshot; zwei echte Läufe desselben Tages bleiben zwei.
- Grenze: zwei fast gleiche **eigene Einträge** am selben Tag zählen einmal.

## Rang

Sortiert nach Distanz auf 10 m. Gleiche Distanz, gleicher Rang (1, 1, 3); darunter nach Name. Höchstens 100 Plätze plus die eigene Zeile.
Level und EXP kommen aus `user_progress`.

## Zugriff

- `run_ranking(p_period)` ist nur für angemeldete Personen ausführbar und liefert Rang, Name, Level, Distanz, «eigene Zeile» und global die EXP. Keine
  Konto-Kennung, keine E-Mail, keine einzelne Aktivität. Ist der Name eine E-Mail-Adresse, erscheint nur der Teil vor dem @.
- Gelistet wird nur, wer `profiles.ranking_visible` selbst einschaltet (Standard: aus). Ausschalten wirkt sofort. Die Regeln für Profile und Aktivitäten
  sind unverändert; die Rechnung selbst (`run_ranking_at`) kann keine API-Rolle aufrufen.

## Einführung (je nach ausdrücklicher Freigabe)

1. Migration `supabase/migrations/20270103040000_run_ranking.sql` mit `apply_migration` anwenden, Datei und Manifest auf die vergebene Version umstellen.
2. Danach mergen und deployen. Andersherum zeigt die Seite bis zur Migration «noch nicht verfügbar».
3. Teilnehmende schalten «Mich im Ranking anzeigen» auf der Seite selbst ein.

Rückweg: `drop function public.run_ranking(text), public.run_ranking_at(uuid, text, timestamptz);`. Die Spalte kann bleiben.

## Prüfungen

`tests/fixtures/run-ranking-assertions.sql` (PostgreSQL 17), `tests/runRanking.test.mjs`, `tests/e2e/run-ranking.e2e.mjs`.
