# MYLVL – Projektstatus

**Zuletzt read-only abgeglichen:** 6. Dezember 2026  
**Geprüfter main-Commit:** f59d5869825bf4d51b058d191f4cf741f4709d8d  
**Vollständige Source of Truth:** [docs/MYLVL_MASTER_PLAN.md](docs/MYLVL_MASTER_PLAN.md)  
**Backlog:** [docs/TECHNICAL_BACKLOG.md](docs/TECHNICAL_BACKLOG.md)

## Produktionscheckpoint

- GitHub main: f59d5869825bf4d51b058d191f4cf741f4709d8d, Merge PR #36.
- GitHub meldet für den Commit das Vercel-Production-Deployment als erfolgreich (6.12.2026, 03:38 UTC).
- Supabase Projekt mylvl: ACTIVE_HEALTHY, PostgreSQL 17.11, Region eu-west-1.
- Edge Functions: award-activity v10 ACTIVE, garmin-personal v12 ACTIVE; verify_jwt=true für beide.
- Datenbestand read-only: 1 Konto, 1 Profil, 6 MYLVL-Aktivitäten, 6 EXP-Transaktionen, 2’535 Lifetime-EXP, 13 Garmin-Importe/13 eindeutige Provider-IDs, 3 Garmin-Links, 0 Garmin-Award-Ledger-Einträge, 1 PEKI-Plan, 0 PEKI-Workout-Links.
- Garmin-Importqualität: 12 complete, 1 partial. Die partielle Zeile hat Moving Duration, aber keine Timer- oder Elapsed-Dauer.
- Seasonen: 0 angelegt/aktiv. Season-01-Konfiguration hat den Namen „Season 01 – Find Your Rhythm“, ist deaktiviert und hat kein Startdatum.
- Garmin Sync: keine aktive Lease; letzter Erfolg 3.12.2026 22:39 UTC; letzte gespeicherte Fehlermeldung garmin_token_unavailable.
- Automatische Award-Aktivierungsgrenze: null. Die angemeldete Statusoberfläche zeigte am 6.12. manuelle EXP aus, automatische EXP aus, Aktivierung ausstehend nein, aktiviert seit nicht aktiviert. Secret-Werte wurden nicht gelesen. Sync blieb wegen „server status is stale“ gesperrt.
- Die Settings-PWA meldete ein App-Update; das Update wurde bei der Prüfung nicht ausgelöst. Die sichtbare Seite wurde deshalb nicht als aktuelle vollständige Geräteabnahme gewertet.
- Keine Daten, Secrets, Flags, EXP, Migrationen, Syncs oder Deployments wurden im Rahmen der Bestandsaufnahme geändert oder ausgelöst.

## Offene Abnahmen

1. Garmin Token-HTTP-500 ist nicht als gelöst bestätigt; Phase 6.10.4.7 bleibt BLOCKED.
2. Ein Datensatz ist unvollständig; keine Werte erfinden oder Award-Vergabe ausführen.
3. Historische und automatische Garmin-EXP-Modi sind implementiert, aber Produktions-Awards wurden nicht ausgeführt. Die gewünschte Vereinfachung auf Registrierung-only-Grenze ist als offene Anforderung dokumentiert.
4. PEKI-Phase 6.10.5 liegt in Draft-PR #37, nicht in main oder Produktion.
5. Authentifizierte Android-Abnahme von OCR/Kamera/PWA und aktueller UI fehlt für diesen Checkpoint.
6. Season 01 ist nicht aktiviert.

## Pull Requests

- PR #37: offen, Draft, Phase 6.10.5; Head 9c78aa379dd1564bdfae5ffdafdd5e2cad2bcfeb. Tatsächlicher Registry-Bestand: 26 Quellen und 17 Claims. PEKI-, Phase-6-, isolierte Supabase/Deno-/Browser-Checks und Vercel Preview waren auf diesem Branchhead erfolgreich; das ist keine Produktions- oder physische Geräteabnahme.
- PR #21: eigenständige PEKI-Browser-Smoke-Tests; Empfehlung im Masterplan: gegen aktuelle main-Architektur prüfen/portieren.
- PR #22: alter Garmin-Vorbereitungsstand; bereits durch spätere Garmin-PRs überholt. Keine eigenständige Zusammenführung ohne Vergleich.
- PR #31: älterer PROJECT_STATUS-only Draft; Inhalte durch aktuellen Status/Masterplan ersetzen, nicht mergen.

Keine PRs wurden geschlossen oder gemergt. Keine neuen Produktfunktionen wurden implementiert.


## Separater Zweisprachigkeits-PR (in Arbeit)

- Eigenständiger Branch `codex/app-i18n-de-en` auf Basis von main `6e4e9cfb87d4eff81acd44461e87c6d1e1339879`; keine Änderungen an PR #37.
- Zentrale typisierte Sprachkataloge für Deutsch (Schweiz) und Englisch, Gerätespeicherung unter `mylvl.locale`, Standard de-CH ohne Browser-Spracherkennung und Umschaltung ohne Reload.
- Localeformatierung betrifft nur Anzeige; ISO-Werte, fachliche IDs, EXP und Zeitzone Europe/Zurich bleiben unverändert.
- CI/Preview-Abnahme ist noch ausstehend. PEKI Evidence-Komponente aus dem offenen PR #37 wird separat nach dessen Integration lokalisiert.

## App-wide i18n final QA (PR #39)

The de-CH/en implementation is being audited for remaining visible strings, dynamic activity/status labels, locale-aware dates and mobile layouts on the existing PR #39 branch. This is draft-only until the PR checks and Preview pass; no production deployment or data changes are part of this work. PR #37 remains separate and draft. Its scientific PEKI Evidence component still requires a later localization pass after integration.
