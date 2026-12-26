# Gesundheitsstopp: Bereitstellung und Verhalten bei Fehlern

Stand 26.12.2026. **Nichts davon ist produktiv ausgeführt.** Jeder Schritt braucht die separate Freigabe nach `CLAUDE.md`.
Scientific bleibt dabei `off`, `PEKI_AUTO_APPLY_ENABLED` und persönliche Einstellungen bleiben unverändert.

## Reihenfolge

Der Merge nach `main` veröffentlicht das Frontend automatisch über Vercel. Darum müssen Datenbank und Functions **vor** dem
Merge live sein; die Functions werden aus dem freigegebenen Stand des PR-Branches bereitgestellt.

1. **Vorbedingungen:** aktuelles Backup bestätigt; Migration `20261220184835` ist angewendet; CI des PR ist grün; es laufen
   gerade keine Trainings- oder Planänderungen im Pilotkonto.
2. **Migration:** `supabase/proposals/peki_health_events.sql` als einzelne Migration `peki_health_events` anwenden (nie
   `supabase db push`). Danach im selben PR: Datei mit der von Supabase vergebenen Version nach
   `supabase/migrations/<version>_peki_health_events.sql` übernehmen (nur der Kopfkommentar ändert sich), die Version in
   `supabase/production-migrations.json` eintragen und den Test «SQL proposal: not a migration» anpassen. CI erneut abwarten.
   Kontrolle: 1 Tabelle mit RLS und ohne Rechte, 6 Funktionen, 2 Trigger; `peki_health_status()` antwortet für ein
   angemeldetes Konto mit `{"open": [], "closed": {}}`.
3. **Edge Function `peki-adaptive`:** bereitstellen. Kontrolle: `status` antwortet wie vorher.
4. **Edge Function `peki-scientific`:** bereitstellen. Kontrolle: `status` antwortet mit `active: false`.
5. **Merge:** Vercel veröffentlicht das Frontend. Kontrolle: Coach Peki und Startseite laden, der bestehende Plan ist lesbar.

## Zwischenstände

| Stand | Alte Clients | Alte Automatik (`peki-adaptive`) | Neue Engine (`peki-scientific`, `off`) |
|---|---|---|---|
| nach 2 | unverändert; ohne Eintrag lassen die Trigger alles zu | unverändert; mit Eintrag verweigert die Datenbank (`apply_failed`) | die bisherige Version legt keine Einträge an |
| nach 3 | unverändert; `health_stop` erscheint als «keine Änderung nötig» | prüft den Status, Datenbank entscheidet zuletzt | wie oben |
| nach 4 | unverändert; normale Check-ins werden weiter angenommen | wie oben | speichert Meldungen, sobald der Pilot aktiv ist |
| nach 5 | offene alte Tabs bleiben durch die Datenbank geschützt | wie oben | vollständig |

Einträge entstehen nur über die neue `peki-scientific`. Bis dahin ist die Migration wirkungslos.

## Wenn ein Schritt fehlschlägt

| Schritt | Verhalten | Vorgehen |
|---|---|---|
| Migration bricht ab | als eine Transaktion anwenden: nichts bleibt zurück | Ursache klären, nicht weitergehen |
| `peki-adaptive` nicht bereitgestellt | alte Version läuft weiter und wird bei einem Stopp von der Datenbank gestoppt | Schritt wiederholen; 4 und 5 warten |
| `peki-scientific` nicht bereitgestellt | alte Version läuft weiter, keine Meldungen möglich | **nicht mergen** und Pilot nicht aktivieren |
| Frontend-Build schlägt fehl | bisheriges Frontend bleibt live | beheben; Datenbank und Functions sind damit verträglich |
| Falsche Reihenfolge: Function vor Migration | `peki-adaptive` arbeitet wie bisher (Funktion fehlt: `PGRST202`); `peki-scientific` berechnet keine Vorschau | Migration nachholen |
| Falsche Reihenfolge: Frontend vor `peki-scientific` | eine Meldung bleibt auf dem Gerät als «noch nicht gespeichert» sichtbar und gesperrt | Function nachholen; die Meldung wird erneut gesendet |

Rückbau: zuerst das Frontend, dann die Functions, zuletzt die Trigger (Befehle im Kopf der SQL-Datei). Das Löschen der Tabelle
entfernt gespeicherte Stopps und braucht eine eigene Freigabe.

## Ablauf einer Meldung

1. **Ankreuzen:** Der Browser sperrt sofort die Trainingsaktionen, verwirft offene Vorschauen (auch in anderen Tabs desselben
   Browsers) und sendet die Meldung ohne Wartezeit. Angezeigt wird: auf diesem Gerät gesperrt, für das Konto noch nicht bestätigt.
2. **Eingang auf dem Server:** Ab dem Commit der Meldung verweigert die Datenbank kontenweit Vorschauen, Bestätigungen und
   Trainingsänderungen alter Pläne. Eine parallele Bestätigung sieht die Meldung oder war vor ihr abgeschlossen.
3. **Ende:** nur durch die ausdrückliche Angabe. Abwählen, ein normaler Check-in oder eine Wiederholung ändern nichts.

Scheitert die Übermittlung oder dauert sie länger als 15 Sekunden, bleibt die Meldung im Speicher dieses Browsers: zwei
Ja/Nein-Werte, die lokale Zeit und eine Zufallskennung, abgelegt unter der Konto-ID; nach der Bestätigung wird sie gelöscht.
Sie wird beim Öffnen von Startseite oder Coach Peki, bei wiederkehrender Verbindung und über «Jetzt nochmals senden» erneut
gesendet. Dieselbe Kennung wird vom Server nur einmal verarbeitet.

**Grenzen:** Ohne Internet oder bei geschlossenem Browser wird nichts zugestellt; andere Geräte sind bis zum Eingang nicht
gesperrt. Gelöschte Browserdaten, ein privates Fenster oder ein anderer Browser verlieren eine nicht bestätigte Meldung.
