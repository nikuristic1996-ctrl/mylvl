# Gesundheitsstopp: Bereitstellung und Verhalten bei Fehlern

Stand 27.12.2026. **Nichts davon ist produktiv ausgeführt.** Jeder Schritt braucht die separate Freigabe nach `CLAUDE.md`.
Scientific bleibt dabei `off`, `PEKI_AUTO_APPLY_ENABLED` und persönliche Einstellungen bleiben unverändert.

## Reihenfolge

Die Migration liegt im PR: `supabase/migrations/20261227210000_peki_health_events.sql`, im Manifest
`supabase/production-migrations.json` unter `pending` (vorbereitet, **nicht** angewendet). Die Version im Dateinamen ist
vorläufig; die endgültige vergibt Supabase bei der Anwendung.

1. **Vorbedingungen:** Review und CI des PR sind grün; Backup bestätigt; letzte Produktionsversion ist `20261220184835`; im
   Supabase-Dashboard ist geprüft, dass die GitHub-Integration nicht automatisch nach Produktion deployt (siehe unten);
   `VITE_PEKI_SCIENTIFIC_PILOT` ist in Vercel Production nicht gesetzt; Scientific ist `off`.
2. **Migration** mit dem offiziellen Supabase-MCP-Werkzeug `apply_migration`: Name `peki_health_events`, Inhalt die unveränderte
   Datei. Danach mit `list_migrations` die vergebene Version lesen. Kontrolle: genau ein neuer Eintrag am Ende der Historie;
   1 Tabelle mit RLS und ohne Rechte, 6 Funktionen, 2 Trigger, Eigentümer `postgres`; ein bestehender Plan ist lesbar und
   speicherbar.
   **Vor dem Merge im selben PR:** Datei auf die vergebene Version umbenennen (Inhalt unverändert), den Manifest-Eintrag von
   `pending` nach `migrations` verschieben, Pfade in Tests, Workflow und Kommentaren anpassen, CI abwarten.
3. **Merge** des geprüften Heads nach `main`: Vercel veröffentlicht das Frontend automatisch. Kontrolle: Startseite und Coach
   Peki laden, der bestehende Plan ist lesbar.
4. **Edge Function `peki-adaptive`** über den Workflow «PEKI Edge Function deployment» mit dem exakten `main`-Commit.
   Kontrolle: `status` antwortet wie vorher.
5. **Edge Function `peki-scientific`** auf demselben Weg. Kontrolle: `status` antwortet mit `active: false`.

**Warum Merge vor den Functions:** Der bestehende Workflow stellt Functions nur aus einem freigegebenen Commit auf `main`
bereit. Das ist verträglich, weil die Migration dann schon wirkt, Scientific `off` ist und nur die neue `peki-scientific`
Einträge anlegen kann. **Eine Pilotaktivierung ist erst nach Schritt 5 zulässig.**

Live sind die Functions seit 23.12.2026 (`peki-adaptive` v10, `peki-scientific` v5). Schritt 4 und 5 bringen darum auch die
seither gemergten, gesperrten Pakete aus `main` mit.

## Migrationsweg: Begründung und Nachweis

| Weg | Beurteilung |
|---|---|
| Supabase MCP `apply_migration` | **gewählt**: offiziell, ohne Installation und ohne neue Zugangsdaten; schreibt SQL und Historie selbst. Alle 25 Produktionseinträge tragen dessen Merkmale (lesend geprüft: `created_by` gesetzt, SQL als eine Anweisung). Die Version wird automatisch vergeben |
| Supabase CLI (`db push`, `migration up`) | offiziell und mit fester Version, aber nicht gewählt: 14 alte Dateien tragen andere Versionen als die Historie und gälten als offen; dazu bräuchte es einen neuen produktiven Workflow mit Datenbankzugriff |
| eigener Historieneintrag per SQL | verworfen: von Supabase nicht als Migrationsweg vorgesehen |

Die CI prüft den Weg bei jedem Lauf auf einem echten, wegwerfbaren Supabase-Stack
(`tests/fixtures/supabase-migration-mechanism.mjs`). Nur offizielle Werkzeuge schreiben die Historie:

1. Die CLI wendet die 25 Produktionsmigrationen unter ihren Produktionsversionen an.
2. `apply_migration` des Supabase-MCP-Servers im Stack wendet diese Migration an. Ein absichtlich fehlerhafter Versuch hinterlässt nichts.
3. Die CLI erkennt die neue Version. Nach dem Umbenennen der Datei stimmen Repository und Historie überein, nichts ist offen.
4. Je eine Folgemigration über `apply_migration` und über die CLI ist anwendbar.

**Nicht geprüft:** Der gehostete MCP-Server ruft die Management API von Supabase auf. Dieser Teil lässt sich ohne gehostetes
Projekt nicht ausführen. Die einfachste offizielle Alternative wäre ein kostenpflichtiger Supabase-Branch oder ein eigenes
Testprojekt. Im Stack läuft der MCP-Server unter der Administratorrolle, produktiv gehören die Objekte `postgres`; darum prüft
Schritt 2 den Eigentümer. Dass der gehostete Weg Historie und Folgemigrationen richtig führt, zeigen die 25 bestehenden Produktionseinträge.

## Keine automatische Migration

- Kein Workflow und kein Build wendet Migrationen auf Produktion an (geprüft von `tests/productionMigrationMapping.test.mjs`).
  Die CI verwendet Wegwerf-Datenbanken.
- Der offene PR löst nichts aus: Das Projekt hat keine Supabase-Branches, Vercel deployt nur `main`.
- Die Supabase-GitHub-App ist im Repository installiert. Bisher hat sie keine Checks erzeugt, und alle 25 Produktionsversionen
  stammen aus einzeln angewendeten Migrationen. Ihre Einstellung «Deploy to production» ist nur im Dashboard sichtbar und
  **nicht verifiziert**. Darum gehört die Kontrolle zu Schritt 1. Die Migration ist vor dem Merge angewendet und die
  Datei trägt dann dieselbe Version wie die Historie, beim Merge ist sie also nicht mehr offen.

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
| `apply_migration` meldet einen Fehler oder die Antwort geht verloren | im Test wird alles zurückgenommen | `list_migrations` und Objekte lesen. Kein Eintrag: Ursache klären, dann erneut (die Datei ist wiederholbar). Eintrag vorhanden: **nicht** erneut anwenden. **Nicht mergen**, bis es geklärt ist |
| Migration angewendet, Datei noch nicht umbenannt | Produktion ist verträglich, das Repository zeigt sie noch als offen | umbenennen und Manifest nachführen, **erst dann mergen** |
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
gesendet. Dieselbe Kennung wird vom Server nur einmal verarbeitet. Lehnt der Server ab, weil der Pilotzugriff inzwischen entzogen
ist (`not_enabled`), gilt dasselbe: Meldung und Sperre bleiben auf dem Gerät, bis sie gespeichert ist.

**Grenzen:** Ohne Internet oder bei geschlossenem Browser wird nichts zugestellt; andere Geräte sind bis zum Eingang nicht
gesperrt. Gelöschte Browserdaten, ein privates Fenster oder ein anderer Browser verlieren eine nicht bestätigte Meldung.
