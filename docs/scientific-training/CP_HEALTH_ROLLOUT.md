# Gesundheitsstopp: Bereitstellung und Verhalten bei Fehlern

Stand 28.12.2026: **Schritt 1 und 2 sind ausgeführt** (Freigabe des Product Owners vom 28.12.2026). Merge, Frontend und Edge
Functions sind offen; jeder weitere Schritt braucht die separate Freigabe nach `CLAUDE.md`. Scientific bleibt `off`,
`PEKI_AUTO_APPLY_ENABLED` und persönliche Einstellungen bleiben unverändert.

## Reihenfolge

1. **Vorbedingungen – erledigt am 28.12.2026:** Review und CI grün; letzte Produktionsversion war `20261220184835`; Scientific
   `off`; `VITE_PEKI_SCIENTIFIC_PILOT` in Vercel Production nicht gesetzt; vom Product Owner im Dashboard bestätigt:
   «Deploy to production» der Supabase-GitHub-Integration ist aus, `PEKI_AUTO_APPLY_ENABLED` ist `true`. Sicherung: CSV-Export
   der 19 Tabellen mit Nutzerdaten, privat beim Product Owner (Grenzen unten).
2. **Migration – ausgeführt am 28.12.2026, 16:19 UTC**, Version **`20261228161929`**: `supabase/migrations/20261228161929_peki_health_events.sql`,
   einmalig mit `apply_migration`. Nachkontrolle siehe unten. Datei und Manifest tragen die vergebene Version.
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

## Nachkontrolle der Produktionsmigration (28.12.2026, nur lesend)

| Bereich | Ergebnis |
|---|---|
| Historie | genau ein neuer, letzter Eintrag `20261228161929 peki_health_events`, insgesamt 26 |
| Angewendetes SQL | 12 278 Bytes, Prüfsumme in der Historie gleich der Datei (SHA-256 `08d1f8a99cf281bf3d90fcd19f44b75f9187e9ce65671910628e1bf7be4aba1a`) |
| Objekte | 1 Tabelle (leer), 3 Indizes, 6 Funktionen, 2 aktive Trigger; Prüfsummen des Schemas `public` gleich einer Nachbildung aus dem Repository |
| Eigentümer und Rechte | alles `postgres`; Tabelle mit RLS und ohne Zugriff für `anon`, `authenticated`, `service_role`; `peki_health_status` nur für `authenticated`, `peki_health_record` und `peki_health_confirm` nur für `service_role` |
| Bestandsdaten | Anzahl und Prüfsummen von Aktivitäten, EXP, Level, Plan, Planhistorie, Anpassungen, Verknüpfungen, Garmin-Daten und Coach-Einstellungen vor und nach der Migration identisch |
| Scientific und Legacy | Modus `off`, keine Freigaben und Vorschauen; persönliche Automatik-Einstellung unverändert |

Produktiv nicht geprüft: das Speichern eines Plans mit den neuen Triggern (wäre eine Datenänderung).

**Grenzen der Sicherung:** Der CSV-Export enthält weder Anmeldekonto noch Schema, Rechte, Secrets oder Functions. Er eignet sich für
beschädigte App-Daten im bestehenden Projekt, nicht für den Verlust des Projekts. Das Format wurde mit synthetischen Daten lokal
wiederhergestellt. Automatische Backups gibt es im Free-Plan nicht.

## Migrationsweg: Begründung und Nachweis

| Weg | Beurteilung |
|---|---|
| Supabase MCP `apply_migration` | **gewählt**: offiziell, ohne Installation und ohne neue Zugangsdaten; schreibt SQL und Historie selbst. Die 25 früheren Produktionseinträge tragen dessen Merkmale (lesend geprüft: `created_by` gesetzt, SQL als eine Anweisung). Die Version wird automatisch vergeben |
| Supabase CLI (`db push`, `migration up`) | offiziell und mit fester Version, aber nicht gewählt: 14 alte Dateien tragen andere Versionen als die Historie und gälten als offen; dazu bräuchte es einen neuen produktiven Workflow mit Datenbankzugriff |
| eigener Historieneintrag per SQL | verworfen: von Supabase nicht als Migrationsweg vorgesehen |

Die CI prüft den Weg bei jedem Lauf auf einem echten, wegwerfbaren Supabase-Stack
(`tests/fixtures/supabase-migration-mechanism.mjs`). Nur offizielle Werkzeuge schreiben die Historie:

1. Die CLI wendet die 25 Produktionsmigrationen unter ihren Produktionsversionen an.
2. `apply_migration` des Supabase-MCP-Servers im Stack wendet diese Migration an. Ein absichtlich fehlerhafter Versuch hinterlässt nichts.
3. Die CLI erkennt die neue Version. Nach dem Umbenennen der Datei stimmen Repository und Historie überein, nichts ist offen.
4. Je eine Folgemigration über `apply_migration` und über die CLI ist anwendbar.

**Nicht geprüft:** Der gehostete MCP-Server ruft die Management API von Supabase auf. Dieser Teil lässt sich ohne gehostetes
Projekt nicht in der CI ausführen; am 28.12.2026 hat er in Produktion wie erwartet funktioniert. Die einfachste offizielle Alternative wäre ein kostenpflichtiger Supabase-Branch oder ein eigenes
Testprojekt. Im Stack läuft der MCP-Server unter der Administratorrolle, produktiv gehören die Objekte `postgres` (nachkontrolliert).

## Keine automatische Migration

- Kein Workflow und kein Build wendet Migrationen auf Produktion an (geprüft von `tests/productionMigrationMapping.test.mjs`).
  Die CI verwendet Wegwerf-Datenbanken.
- Der offene PR löst nichts aus: Das Projekt hat keine Supabase-Branches, Vercel deployt nur `main`.
- Die Supabase-GitHub-App ist im Repository installiert. Bisher hat sie keine Checks erzeugt. Ihre Einstellung «Deploy to
  production» ist aus (vom Product Owner im Dashboard bestätigt, 28.12.2026). Die Migration ist angewendet und die Datei trägt
  dieselbe Version wie die Historie.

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
