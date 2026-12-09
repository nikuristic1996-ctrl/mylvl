# MYLVL – Technischer Backlog

**Stand:** 6. Dezember 2026. Prioritäten sind Vorschläge, sofern nicht ausdrücklich als bestätigte Anforderung markiert. Die vollständige Begründung, Roadmap und Produktionsquelle steht im [Master-Projektdokument](MYLVL_MASTER_PLAN.md).

## P0-Vorschlag – externe Blockade

### Garmin Personal API Token-Endpunkt

- Letzter erfolgreicher Sync: 3.12.2026 22:39 UTC.
- Letzter gespeicherter Fehler: garmin_token_unavailable; UI/Diagnose bezeichnete Phase token_request und HTTP 500.
- Garmin-Ursache nicht bestätigt. Keine Garmin-Aufrufe oder Wiederholungen ohne separate Freigabe.
- Abnahmekriterium nach offizieller Lösung: ein freigegebener Catch-up-Sync, fehlende Läufe gegen Garmin Connect validiert, keine Duplikate/Linkverluste, Lease freigegeben, EXP unverändert, sofern nicht separat freigegeben.

## P1 – Sicherheit und Datenqualität

### Garmin Status Freshness / PWA
Die angemeldete Settings-Seite zeigte nach Statusrefresh die vier EXP-Sicherheitswerte als deaktiviert/nicht aktiviert, meldete aber zugleich „server status is stale“ und sperrte den Sync. Ein Update-Hinweis war sichtbar; die aktuelle PWA-Version wurde nicht im Rahmen der Bestandsaufnahme aktualisiert. Status muss weiterhin fail-closed bleiben.

### Garmin EXP Zielabweichung
Aktuell gibt es getrennte manuelle/automatische Awardmodi und eine zusätzliche automatische Aktivierungsgrenze. Die gewünschte langfristige Vereinfachung ist: alle ab Registrierung berechtigten Aktivitätseinträge nutzen dieselbe idempotente Serverlogik. Vor jeder Änderung müssen Doppelzählung, dauerhafte Ledger-ID, historische Limits, Quellenreihenfolge und bestehender Schutz geprüft werden. Keine Flags aktivieren, keine historische Vergabe ohne gesonderte Freigabe.

Vorherige Preview (nicht neu berechnet): 8 berechtigte Garmin-Aktivitäten, 5’532 geschätzte EXP, 3 Duplikate und 2 History-only. Bereits importierte Zeilen können prinzipiell ohne neue Tokenabfrage anhand gespeicherter Daten beurteilt werden; dies genehmigt keine produktive Gutschrift.

### Unvollständiger Garmin-Import
Produktion enthält 12 vollständige und 1 unvollständigen Import. Die partielle Zeile hat Moving Duration, aber keine Timer-/Elapsed-Dauer. Werte nicht ableiten/erfinden; Aktualisierung nur bei erlaubtem späteren Sync.

### Android-Abnahme
Echte Android-Abnahme der aktuellen PWA, OCR-Sprachdaten, Kamerapositionierung, Push-up-Tempo und sichtbarer Bestätigung noch separat durchführen. CI simuliert Browser-/Mobile-Viewports, ersetzt kein reales Gerät.

## P2 – Produktumfang und Datenqualität

- Klimmzugerkennung: Engine-Regel existiert, aber keine unterstützte Kameraübung.
- Automatische tägliche Schritte: Apple Health oder Google Health Connect evaluieren; Lauf-Schritte müssen vor Walking-EXP abgezogen werden.
- Dynamische Streak-Berechnung: aktuelle UI zeigt feste Zahl „4“.
- Strava: Mitgliedschaft/API-Anforderungen und Bedingungen klären, bevor Implementation.
- Apple Health und Google Health Connect: keine bestehende Provider-Integration.
- Benachrichtigungen: sichtbarer UI-Platzhalter, kein abgeschlossener Notification-Flow.
- Mehrsprachigkeit: de-CH ist Standard und Englisch ist app-weit verfügbar; das PEKI-Wissenspanel nutzt den zentralen Katalog.
- Theme-Umschaltung: kein vollständiger Theme-Switch nachgewiesen.
- Saison 01: Name vorbereitet, aber disabled und ohne Startdatum. Aktivierung erfordert Nutzerbestätigung.
- PEKI 6.10.5: 23 eindeutige Quellen/17 Claims, Quellen-/Claim-Audit, Wort-/Phrasen-Retrieval und konservative Datenqualitätsbewertung umgesetzt. Nach Deployment bleibt die physische Geräteabnahme offen.

## P2 – Dokumentation und Wartbarkeit

- README und Projektstatus wurden mit dem tatsächlichen main-/Produktionsstand synchronisiert, aber müssen nach jedem freigegebenen Release aktualisiert werden.
- Historische Migrationsversionsabweichungen vollständig dokumentieren und bei jeder Migration gegen den Live-Ledger prüfen. Nie alte SQL-Dateien zum Reparieren der Historie blind erneut anwenden.
- PR #21 enthält eigenständige PEKI-Browser-Smoke-Tests, die nicht im aktuellen main nachgewiesen sind: prüfen, ob sie auf aktuellem Stand weitergeführt/portiert oder geschlossen werden.
- PR #22 enthält einen überholten Garmin-Vorbereitungsstand; Empfehlung: nicht mergen, nach Nutzwertvergleich schließen.
- PR #31 ist ein älterer Status-only Draft; Empfehlung: nützliche Fakten nur in die aktuellen Dokumente übernehmen, dann schließen.
- PR #37 bleibt Draft und ist nicht Bestandteil des Produktionsstands.

## P3 – spätere Produktphasen

- Phase 6.10.6: echte KI/RAG, nur nach separater Freigabe, Kosten-/Datenschutzprüfung und Quellenbindung.
- Phase 6.10.7–6.10.11: Datenanalyse, individuelle Tempi, adaptive Pläne, Wettkampfprognosen, Coach-Chat und wissenschaftliche Validierung.
- Phase 6.11: app-weites Mobile-first-Redesign, nicht nur PEKI.
- Phase 7: Avatar/RPG-Ausbau; Ganzkörper-Avatar, permanente und saisonale Entwicklung, Kosmetik. Achievements/Quests bleiben unverbindliche Ideen bis Freigabe.

## Bekannte Migrationshistorie-Abweichungen

Die Produktions-Migrationsledger-Zeitstempel können von Repository-Dateinamen abweichen. Die folgenden bestätigten Garmin-Abweichungen sind dokumentiert; die tatsächliche Liste der früheren Season-, Screenshot-, Kamera- und PEKI-Abweichungen steht im Masterdokument und muss vor weiterer Normalisierung neu gegen den Live-Ledger geprüft werden.

| Migration | Repository-Version | Produktionsversion |
|---|---|---|
| Garmin Personal API | 20261130100000 | 20261201210519 |
| Garmin Sync Diagnostics | 20261201215051 | 20261201223527 |
| Garmin Activity Matching RPC | 20261202193000 | 20261202204958 |
| Garmin Duration Fields | 20261203220429 | 20261203220429 |
| Garmin Activity EXP Awards | 20261205021012 | 20261205021012 |

Keine Historie umschreiben und keine Migration wiederholen, um Timestamp-Abweichungen zu „beheben“.  


## Zweisprachigkeit – Implementierung in separatem PR

- App-weite DE-CH/EN-Lokalisierung läuft in `codex/app-i18n-de-en`, getrennt von PR #37 und ohne Produktionsänderung.
- Abnahme umfasst Katalog-Parität, persistente Sprachwahl, localeabhängige Anzeige, Desktop-/Mobile-Smokes und den vollständigen CI-/Vercel-Preview-Lauf.
- Nachgelagert: lokalisieren der PEKI Evidence-Komponente aus PR #37, sobald diese separat integriert ist.
- Phase 6.11 bleibt das spätere vollständige UI/UX-Redesign.

## App-wide i18n follow-up

PR #39 final QA is scoped to the existing app surfaces and remains separate from PR #37. The scientific PEKI Evidence component in PR #37 must be localized after that component is integrated; do not treat it as covered by PR #39. No production data, migrations, Garmin settings, EXP or training plans are changed by this work.


## Phase 6.10.8 – Individuelle Trainingspaces (Draft-Abnahme offen)

- Getrennte deterministische Pace-Engine und zweisprachige read-only Anzeige auf Basis datierter Test-/Wettkampfleistung sowie bestätigter aktueller Laufhistorie.
- Bei unzureichenden oder widersprüchlichen Daten ausschließlich Sprechtest/RPE; keine erfundenen Pace-Zahlen.
- Modellbänder sind Produktheuristiken aus VDOT-Modellannahmen; keine Laborschwellen, gemessene VO₂max oder individuelle Genauigkeitsgarantie. HR/HRV/Schlaf sind nicht erforderlich.
- Keine Änderungen gespeicherter Pläne, Datenbank, EXP oder Garmin.
- Offen bis CI/Preview und spätere Nutzerabnahme bestätigt sind: Ergebnisqualität bei realistischen Daten prüfen; VDOT-Formeln und Prozentbereiche nicht als medizinisch oder universell wissenschaftlich validiert darstellen.


## Phase 6.12 – App-spezifische Screenshot-OCR

- Phase 6.12.1 wird separat auf Basis von PR #48 vorbereitet: app-spezifische Parserprofile für Garmin Connect, Strava, Runna und Apple Fitness/Health, Erhalt der Einheiten-/Dauersemantik sowie sichere Unknown-Fallbacks.
- GitHub Actions Run #305 bestand auf Head 76a9025f6caddabf723bd3b9be1ce47056c0ffe5 (301 Tests, 286 bestanden, 0 fehlgeschlagen, 15 übersprungen; Deno, Build und isolierte DB-/Security-Checks erfolgreich).
- Echte Pixel-OCR ist offen: die Originalbilder liegen nur als Inline-Vorschau bzw. lokale Windows-Pfade vor und sind dem Cloud-Runner nicht als Dateien zugänglich. Keine Bildtests oder Genauigkeitswerte erfinden.
- Issue #46 bleibt bis zur Geräteabnahme offen.
