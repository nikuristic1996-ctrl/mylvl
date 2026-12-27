# Gesundheitsstopp: Bereitstellung und Verhalten bei Fehlern

Stand 27.12.2026. **Nichts davon ist produktiv ausgeführt.** Jeder Schritt braucht die separate Freigabe nach `CLAUDE.md`.
Scientific bleibt dabei `off`, `PEKI_AUTO_APPLY_ENABLED` und persönliche Einstellungen bleiben unverändert.

## Reihenfolge

Die Migration liegt mit fester Version im PR: `supabase/migrations/20261227210000_peki_health_events.sql`, im Manifest
`supabase/production-migrations.json` unter `pending` (vorbereitet, **nicht** angewendet). Datei und Version ändern sich nach
der Anwendung nicht mehr.

1. **Vorbedingungen:** Review und CI des PR sind grün; Backup bestätigt; letzte Produktionsversion ist `20261220184835`; im
   Supabase-Dashboard ist geprüft, dass die GitHub-Integration nicht automatisch nach Produktion deployt (siehe unten);
   `VITE_PEKI_SCIENTIFIC_PILOT` ist in Vercel Production nicht gesetzt; Scientific ist `off`.
2. **Migration:** `node tests/tools/peki-release-migration-sql.mjs 20261227210000` gibt das SQL aus. Genau diese Ausgabe wird
   einmal ausgeführt (Supabase MCP `execute_sql` oder SQL-Editor). Prüfung der Vorversion, Datei und Historieneintrag laufen in
   **einer** Transaktion. Nicht `apply_migration` verwenden: Das Werkzeug vergibt eine eigene Version. Nie `supabase db push`.
   Kontrolle: Historie endet mit `20261227210000`; 1 Tabelle mit RLS und ohne Rechte, 6 Funktionen, 2 Trigger; ein bestehender
   Plan ist lesbar und speicherbar.
3. **Merge** des geprüften Heads nach `main`: Vercel veröffentlicht das Frontend automatisch. Kontrolle: Startseite und Coach
   Peki laden, der bestehende Plan ist lesbar.
4. **Edge Function `peki-adaptive`** über den Workflow «PEKI Edge Function deployment» mit dem exakten `main`-Commit.
   Kontrolle: `status` antwortet wie vorher.
5. **Edge Function `peki-scientific`** auf demselben Weg. Kontrolle: `status` antwortet mit `active: false`.
6. **Nachführen:** Der Manifest-Eintrag wechselt unverändert von `pending` nach `migrations` (kleiner Folge-PR, nur Status).

**Warum Merge vor den Functions:** Der bestehende Workflow stellt Functions nur aus einem freigegebenen Commit auf `main`
bereit. Das ist verträglich, weil die Migration dann schon wirkt, Scientific `off` ist und nur die neue `peki-scientific`
Einträge anlegen kann. **Eine Pilotaktivierung ist erst nach Schritt 5 zulässig.**

Live sind die Functions seit 23.12.2026 (`peki-adaptive` v10, `peki-scientific` v5). Schritt 4 und 5 bringen darum auch die
seither gemergten, gesperrten Pakete aus `main` mit.

## Keine automatische Migration

- Kein Workflow und kein Build wendet Migrationen auf Produktion an (geprüft von `tests/productionMigrationMapping.test.mjs`).
  Die CI verwendet Wegwerf-Datenbanken.
- Der offene PR löst nichts aus: Das Projekt hat keine Supabase-Branches, Vercel deployt nur `main`.
- Die Supabase-GitHub-App ist im Repository installiert. Bisher hat sie keine Checks erzeugt, und alle 25 Produktionsversionen
  stammen aus einzeln angewendeten Migrationen. Ihre Einstellung «Deploy to production» ist nur im Dashboard sichtbar und
  **nicht verifiziert**. Darum gehört die Kontrolle zu Schritt 1. Die Migration wird vor dem Merge unter derselben Version
  angewendet, beim Merge ist sie also bereits in der Historie.

## Zwischenstände

| Stand | Alte Clients | Alte Automatik (`peki-adaptive`) | Neue Engine (`peki-scientific`, `off`) |
|---|---|---|---|
| nach 2 | unverändert; ohne Eintrag lassen die Trigger alles zu | unverändert; mit Eintrag verweigert die Datenbank (`apply_failed`) | die bisherige Version legt keine Einträge an |
| nach 3 | offene alte Tabs unverändert; der neue Client liest den Status und findet keine Einträge | wie oben | wie oben |
| nach 4 | `health_stop` erscheint alten Tabs als «keine Änderung nötig» | prüft den Status, Datenbank entscheidet zuletzt | wie oben |
| nach 5 | durch die Datenbank geschützt | wie oben | speichert Meldungen, sobald der Pilot aktiv ist |

## Wenn ein Schritt fehlschlägt

| Schritt | Verhalten | Vorgehen |
|---|---|---|
| Migration bricht ab oder die Vorversion weicht ab | die ganze Transaktion wird zurückgenommen, auch der Historieneintrag | Ursache klären, **nicht mergen** |
| Antwort der Migration geht verloren | unklar, ob angewendet | Historie lesen; ein zweiter Versuch wird sonst abgelehnt und ändert nichts |
| Frontend-Build schlägt fehl | bisheriges Frontend bleibt live und ist verträglich | beheben; Functions erst danach |
| `peki-adaptive` nicht bereitgestellt | alte Version läuft weiter; ein Stopp würde von der Datenbank durchgesetzt | Schritt wiederholen, 5 wartet |
| `peki-scientific` nicht bereitgestellt | alte Version läuft weiter, keine Meldungen möglich | wiederholen; **Pilot nicht aktivieren** |

Rückbau: zuerst die Functions, dann das Frontend, zuletzt die Trigger (Befehle im Kopf der SQL-Datei). Das Löschen der Tabelle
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
