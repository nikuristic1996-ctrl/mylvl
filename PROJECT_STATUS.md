# MYLVL – Projektstatus

**Zuletzt read-only abgeglichen:** 6. Dezember 2026  
**Geprüfter main-Commit:** 6e4e9cfb87d4eff81acd44461e87c6d1e1339879  
**Vollständige Source of Truth:** [docs/MYLVL_MASTER_PLAN.md](docs/MYLVL_MASTER_PLAN.md)  
**Backlog:** [docs/TECHNICAL_BACKLOG.md](docs/TECHNICAL_BACKLOG.md)

## Produktionscheckpoint

- GitHub main: 6e4e9cfb87d4eff81acd44461e87c6d1e1339879, Merge PR #38 (Master-Source-of-Truth-Dokumentation).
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

- PR #37: offen und Draft; Basis main 6e4e9cfb87d4eff81acd44461e87c6d1e1339879, aktueller Head 76184bbc507c1ea813ab942c746519c5be8dec4a. 23 eindeutige Quellen/17 Claims. GitHub-Checks und Vercel Preview sind auf diesem Head erfolgreich; die authentifizierte Abnahme auf einem physischen Android-/iOS-Gerät bleibt offen.

- PR #21: eigenständige PEKI-Browser-Smoke-Tests; Empfehlung im Masterplan: gegen aktuelle main-Architektur prüfen/portieren.
- PR #22: alter Garmin-Vorbereitungsstand; bereits durch spätere Garmin-PRs überholt. Keine eigenständige Zusammenführung ohne Vergleich.
- PR #31: älterer PROJECT_STATUS-only Draft; Inhalte durch aktuellen Status/Masterplan ersetzen, nicht mergen.

Keine PRs wurden geschlossen oder gemergt. Änderungen aus PR #37 sind ausschliesslich im Draft-Branch und nicht in main oder Produktion.

## Phase 6.10.5 – PEKI-Wissensbasis (PR #37, Draft)
- Der Registerentwurf reduziert 26 Quellen auf 23 verifizierte, deduplizierte Einträge und behält nach Zusammenlegung doppelter Claims plus Ergänzung Laktatschwelle 17 Claims.
- Bibliografische Korrekturen, Claim-Grenzen, thematische Lücken und technische Qualitätsprüfung sind in docs/PEKI_KNOWLEDGE_BASE.md dokumentiert.
- Implementierung: deutsch/englisches deterministisches Retrieval; Herkunft, Mess-/Schätz-/Fehlstatus, Plausibilität, Alter und Konflikte bei Trainingswerten; fehlende Daten bleiben explizit missing; kompaktes, aufklappbares „Wissenschaftliche Grundlagen von PEKI“-Panel.
- Keine Planberechnung, gespeicherten Pläne, RAG/LLM, Garmin, EXP oder Datenbankmigration verändert. Individuelle Trainingstempi/Wettkampfprognosen bleiben nicht implementiert.
- Status: automatisierte GitHub-Prüfungen und Vercel Preview auf Head 76184bbc507c1ea813ab942c746519c5be8dec4a erfolgreich (PEKI #47680068260, Phase-6 #47680068287, Garmin/Deno/Browser #47680068248; Vercel Preview H1cnzf3VqZY2vvt8HN1ZcNcTDSh2). Authentifizierte Abnahme auf einem physischen Android-/iOS-Gerät bleibt offen; keine Produktionsabnahme behauptet.
