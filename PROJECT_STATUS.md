# MYLVL – Projektstatus

**Projektstatus aktualisiert:** 21. Dezember 2026 (Phase 9.5h: UI-Abschluss mit Codex-P3-Korrekturen, Alt-CSS-Bereinigung,
Soll-Ist-Matrix und PO-Galerie; auf Draft-PR #72 zusammen mit 9.5e–9.5g, nicht gemergt, nicht deployt; Scientific Engine
2.0.0 weiterhin deaktiviert)\
**Produktiver main-Stand:** b49a3bac79f87955d1a98df92097140a59e357bc (PR #71, Vercel
`dpl_Geesr1LcRaUUq2MmE7bUD3VvFHC8` READY; `garmin-personal` v17, `award-activity` v15, `peki-adaptive` v8, `peki-scientific` v1).
Korrigiert in 9.5e: der frühere Eintrag nannte noch PR #70 (`7df9cac…`, `dpl_EyoKVWJa1XLc1fpi46GYeGbnEBrU`).\
**Vollständige Source of Truth:** [docs/MYLVL_MASTER_PLAN.md](docs/MYLVL_MASTER_PLAN.md)  
**Backlog:** [docs/TECHNICAL_BACKLOG.md](docs/TECHNICAL_BACKLOG.md) (konsolidiert nach Phase 7)

## Native Apps iOS/Android – Phase 3: sichere Personal Preview (Draft-PR #109 auf main, nicht gemergt, nicht deployt)

- Schreibsperre auf dem Server für einzelne Anmeldungen, vorbereitet: Datenbank (alle Data-API-Zugriffe) und Eingang aller Edge Functions,
  Ablehnung mit 403 `preview_read_only`, bei Ausfall der Abfrage geschlossen. Release-Workflow mit Freigabetor. Nichts angewendet, nichts ausgelöst.
- Die Sperre liegt als vorgemerkte Migration `20270101040000_native_preview_readonly.sql` bereit (`pending`, nicht angewendet).
- Deployment und Release prüfen den Schutz und den Buchungsweg von `award-activity` am laufenden Projekt. Alte Functions können bei offener Preview nichts schreiben.
- **Reihenfolge zwingend:** Datenbanksperre vor jedem Deployment der vier Functions aus diesem Stand, auch für #101, #106 und #107.
  Rollback beginnt immer mit `native_preview_close()`.
- [Regeln, Reihenfolge, GitHub-Einstellungen](docs/MOBILE_NATIVE.md).

## Native Apps iOS/Android – Phase 2 (Draft-PR #105, gestapelt auf #103, nicht gemergt, nicht deployt)

- Texterkennung und Bewegungsmodell im App-Paket (offline), Anmeldung gegen lokales Supabase geprüft, Adapter für Garmin und gespeicherte
  Aktivitäten, Teilberechtigungen, Hintergrundprüfung (aus). Personal Preview und Kontolöschung mit Server-Entwürfen vorbereitet: keine
  Migration angewendet, keine Funktion deployt, keine EXP aus neuen Quellen. Web-App unverändert.
- [Aufbau, Server-Entwürfe, Store-Anforderungen, Prüfungen](docs/MOBILE_NATIVE.md).

## Native Apps iOS/Android – Grundlage (Draft-PR #103, nicht gemergt, nicht deployt)

- Basis `main` 7848b87. Capacitor-Apps mit derselben React-App, Demo-Profil mit erfundenen Daten, Cloud-Builds für Android und iOS, Universal Sync Engine,
  Health Connect und HealthKit als ausgeschaltete Vorschau ohne EXP und ohne Planänderung. Web-App unverändert, keine Migration.
- [Aufbau, Grenzen, offene Punkte vor einem Store-Release, Testanleitung](docs/MOBILE_NATIVE.md).

## Coach Peki – Entwicklungsplan Stufe 4 (Draft-PR, nicht gemergt, nicht deployt)

- Basis `main` 7d39d3c. Wochenpfad bis zum Wettkampf statt gleichbleibender Wochen: wachsender Umfang und langer Lauf, abwechslungsreiche und aufbauende Qualität je Distanz,
  Planung auch ohne Aufzeichnungen, abgestufte Tempogrundlage, wöchentliche Auswertung. Zeit und geschätzte Kilometer je Einheit, Woche und Plan.
- Hinter acht nicht erteilten Freigaben (SW-S4-1 bis -6, MED-S4-1/-2) geschlossen; sichtbar nur in der hypothetischen Simulation des Vorschauzugangs. Keine Migration, Scientific `off`, Pilot NO-GO.
- [Aufbau, Regeln, Grenzen](docs/scientific-training/CP_SCIENTIFIC_DEVELOPMENT_STAGE4.md), [Simulation](docs/scientific-training/repro-development/README.md).

## Coach Peki – Persönliche Simulation im Vorschauzugang (PR 95, gemergt und deployt)

- Basis `main` ed88344, Engine 2.1.0 unverändert. Der Vorschauzugang zeigt zusätzlich drei hypothetische Verläufe der vollständigen Engine (optimal, realistisch,
  Trainingspause). Alles wird nur im Speicher einer Anfrage gerechnet: keine Migration, keine Freigabe, Scientific `off`, Pilot weiterhin NO-GO.
- [Aufbau, Annahmen und Trennung](docs/scientific-training/CP_SCIENTIFIC_PREVIEW_SIMULATION.md).

## Coach Peki – Gemeinsames Belastungsmodell Stufe 2 und 3 (PR 94, gemergt und deployt am 30.12.2026)

- Basis `main` ebf78b5, Engine 2.1.0. Ein berechneter Belastungsstand für P1, P2, P3, Plan-Check und Validator, nachhaltige Schritte, minutengenaue lange
  Läufe, Achsenwahl nach Ziel, Schutz vertragener Qualität und langer Läufe, Wiedereinstiegshinweis. Keine Migration, Scientific `off`, alle
  SW-/MED-Sperren bestehen.
- Stufe 3 (Wiederaufbau nach gesunder Pause, kleine Umfänge, Steigerungsgrössen) ist umgesetzt, aber hinter sechs nicht erteilten Freigaben gesperrt.
  Ungesperrt, nur bei aktivem Scientific-Zugang sichtbar: Grund der Pause, Hinweis mit Plan-Check, Prüfung vor dem Trainingsstart, Wochenliste in der
  Vorschau. O7 geklärt (Fehler im Test). Pilot weiterhin NO-GO.
- Review auf `73bc1d4`: keine P0/P1/P3, drei P2, alle behoben: eine bereinigte Laufbasis für jede Belastungsberechnung; Pausengrund an Anmeldung, Plan
  und Pause gebunden; persönlicher Vorschauzugang nur zum Ansehen (Server und Datenbank lehnen jede Bestätigung ab, keine Migration, Modus bleibt
  `off`). Ablauf und Entzug: Pilot-Matrix §7. Merge-Commit ed88344, `peki-scientific` v9; der Vorschauzugang ist für ein Konto offen.
- [Stufe 2](docs/scientific-training/CP_SCIENTIFIC_LOAD_MODEL_STAGE2.md), [Stufe 3](docs/scientific-training/CP_SCIENTIFIC_LOAD_MODEL_STAGE3_PROPOSAL.md).

## Coach Peki – Progression Stufe 1 (PR 93, abgeschlossen; Pilot NO-GO)

- Basis `main` 44ad08b, Engine 2.0.2. Behoben: zu dichte Qualitätsreize, inkonsistente Dosis nach Basisanpassungen, 340-Minuten-Wochen,
  Mehrfachreduktionen, Phantom-Schritte und die Rückkehr zur alten Belastung nach Pausen oder schwachen Wochen.
- Unabhängiger Review auf `3b2ab6e`: keine P0/P1, zwei P2 (Pilotblocker), ein P3. Merge und Deployment bei Scientific `off` am 29.12.2026
  vom Product Owner freigegeben. Keine Migration, keine Pilotaktivierung; alle SW-/MED-Sperren bestehen.
- Verbindliche offene Punkte O1 bis O7: Abschnitt 10 der Entscheidungsvorlage. Stufe 2 und 3: Abschnitt oben.
- Änderungen, 119 Vorher-Nachher-Verläufe und offene Probleme:
  [CP_SCIENTIFIC_PROGRESSION_STAGE1.md](docs/scientific-training/CP_SCIENTIFIC_PROGRESSION_STAGE1.md); Zielmodell für Stufe 2 und 3:
  [CP_SCIENTIFIC_LOAD_MODEL_DECISION.md](docs/scientific-training/CP_SCIENTIFIC_LOAD_MODEL_DECISION.md).

## Coach Peki – Sicherheitskorrekturen E10–E12 (Draft-PR, nicht gemergt, nicht deployt)

- Basis `main` 0813280. Warnzeichen und Infekt/Fieber im Check-in, dauerhafter medizinischer Stopp mit serverseitiger
  Rückkehrbedingung, nur lockere Läufe nach der Rückkehr, Notruf 144/112, Starthinweis (DE/EN).
- Migration am 28.12.2026 **produktiv angewendet** (nach Freigabe, Version `20261228161929`): `supabase/migrations/20261228161929_peki_health_events.sql`,
  Bestandsdaten unverändert. Offen, je nach separater Freigabe: Merge (veröffentlicht das Frontend) → `peki-adaptive` → `peki-scientific`, siehe
  [Bereitstellung](docs/scientific-training/CP_HEALTH_ROLLOUT.md). Scientific bleibt `off`, alle Sperren bestehen.
- Nach unabhängigem Review: Warnzeichen werden ohne Wartezeit gemeldet, ein Stopp gilt auch für die alte Engine
  (Automatik, Rückgängig, Planerstellung; Datenbanksperre), unbekannter Gesundheitsstatus sperrt die Planerstellung,
  nicht bestätigte Meldungen bleiben sichtbar gesperrt und werden wiederholt.
- Pilotdauer (PE-8, mindestens 84 Tage) und vorgeschlagene Revision von D8/D12/D13:
  [Pilot-Matrix](docs/scientific-training/CP_SCIENTIFIC_PILOT_MATRIX.md),
  [Entscheidungsvorlage §6](docs/scientific-training/CP_SCIENTIFIC_APPROVAL_DECISIONS.md).

## Coach Peki Paket 4 – Leistungsoptimierung und Wettkampfspezifik (Draft-PR, nicht gemergt, nicht deployt)

- Basis `main` d212df6. Individuelle Tempobereiche aus der aktuellen Leistung, Entwicklung über bestätigte Schritte und
  wettkampfspezifische Qualität; integriert in Planer, Server, Validator und UI (DE/EN), vollständig gesperrt.
- Keine Migration, kein Deployment, keine Pilotaktivierung; Scientific bleibt `off`, alle SW-/MED-Freigaben offen.
- Regeln, Simulation und offene Freigaben:
  [CP_SCIENTIFIC_PACKAGE4_DECISIONS.md](docs/scientific-training/CP_SCIENTIFIC_PACKAGE4_DECISIONS.md).

## Phase 9.5h – UI-Abschluss (Draft-PR #72, nicht gemergt, nicht deployt)

- Reine UI-Arbeit; keine Änderung an Engines, Parametern, PEKI-Automatik, EXP-/Level-/Saisonberechnung, Garmin-Sync und
  -Buchung, OCR/Kamera-Algorithmen, Datenbank, Migrationen, Secrets oder Produktionskonfiguration. Scientific Engine aus.
- Codex-P3: Import zeigt Apple Health und Strava kompakt in einer Zeile «Weitere Apps» mit «Demnächst» (ohne Aktion und
  Verbindungsstatus); Fortschritt hat wieder einen Saisonrang-Balken (Rang, Saison-EXP / benötigte EXP, verbleibende EXP,
  höchster Rang, keine Saison), flach in Mint, klar vom gestreiften Level-Balken unterschieden.
- Designsystem: `CpButton` in allen übrigen Standardknöpfen ausser Kamera/Nasenzähler/OCR-Import (diese jetzt Coral),
  statische Inline-Stile entfernt, app-weites Reduced-Motion-Sicherheitsnetz, ungenutzte Alt-CSS-Regeln entfernt
  (`style.css` −1’482 Zeilen, Start-CSS gzip 27,7 → 22,6 KB gegenüber main `b49a3ba`).
- Abschluss-Soll-Ist-Matrix aller 9.5a-Anforderungen und PO-Entscheide: [docs/UI_UX_FINAL_MATRIX_9_5H.md](docs/UI_UX_FINAL_MATRIX_9_5H.md);
  Galerie-Modus `cp-screenshots.mjs <out> gallery95h` (14 Bereiche × DE/EN × 5 Breiten + 22 Zustände, synthetisch).
- Performance kumuliert 9.5e–9.5h gegenüber main: Kaltstart und Deep Links im Messrauschen; Details
  [docs/design/CP_FEATURE_PARITY.md](docs/design/CP_FEATURE_PARITY.md) §27.
- Backlog: Phase 9.6 Garmin Automatic Sync (Issue #73) nur als Planung in Backlog und Masterplan aufgenommen.
- Weiterhin offen (nicht erledigt): Kamera-Praxisabnahme 6.23, Android-PWA-Geräteabnahme, Praxisnachweis automatische
  Garmin-EXP beim nächsten berechtigten Lauf, sportwissenschaftliche/medizinische Freigabe und Pilot der Scientific Engine.

## Phase 9.5g – Einstellungen, Garmin, Fortschritt, Kamera, Import, FAQ (Draft-PR #72, nicht gemergt, nicht deployt)

- Reine UI-/UX-Arbeit: keine Änderung an Garmin-Sync- und Buchungslogik, EXP-, Level- oder Saisonberechnung, OCR,
  Kamera-Algorithmen, Datenbank, Migrationen, Secrets, Produktionskonfiguration oder Engines (1.1.0/2.0.0); Scientific
  Engine bleibt aus; keine neuen Einstellungen; Zeitzone weiterhin nicht angezeigt; Hamburger-Menü unverändert.
- Einstellungen im CP-Design ohne Slogan: Gruppen Konto · App (Sprache, Installieren, EXP-System) · Garmin · Daten.
- Garmin-Karte kompakt: Verbindung, letzter Sync, automatische EXP, Sperrgrund/Sync-Wirkung, letzter Fehler als Satz,
  «Garmin jetzt synchronisieren», historische Aktivitäten (Vorschau → Auswahl → Bestätigung unverändert); Technik und
  Verwaltung (Fehlercodes, Schlüsselablauf, Secret-Anleitung, Löschen) in «Details & Verwaltung». **390 px: DE 1’651 →
  560 px (−66 %), EN 1’507 → 539 px (−64 %); Ziel ≥ 40 % erreicht.** Einstellungen gesamt 390 px DE −53 %.
- Fortschritt: Level und Gesamt-EXP oben mit Balken zum nächsten Level, Saison-EXP getrennt, Statistiken gruppiert,
  ehrliche Leerzustände, keine «Supabase»/«UTC»-Begriffe (390 px DE 3’625 → 2’686 px, −26 %; leer −41 %).
- Feinschliff: Kamera-Serverhinweis und Import-Plattformhinweis hinter Info, FAQ-Titel ohne Versalien, «0 Artikel» weg.
- Tests: neue E2E `tests/e2e/settings-95g.e2e.mjs` (Garmin-Zustände, nur Statusabfragen beim Öffnen, genau eine
  Buchungs- bzw. Sync-Anfrage, Tastatur, Breiten, Fortschritt mit/ohne Saison und Aktivitäten, FAQ). Details:
  [docs/design/CP_FEATURE_PARITY.md](docs/design/CP_FEATURE_PARITY.md) §26.

## Phase 9.5f – Analyse, Prognosen und Adaptiv (Draft-PR #72, nicht gemergt, nicht deployt)

- Reine UI-/UX-Arbeit: keine Änderung an Trainingsengine (1.1.0/2.0.0), wissenschaftlichen Parametern, Analyse- oder
  Prognoseberechnung, Datenbank, EXP, Garmin, OCR, Kamera oder Secrets; keine neuen Automatik- oder Undo-Rechte;
  Scientific Engine bleibt aus, 2.x nur mit isolierten Testdaten geprüft.
- P3 (aus 9.5e): eingeklappte Planzeile zeigt ohne Pace-Bereich die gespeicherte RPE.
- C5: letzte echte Planänderung (Zeit, Art, Grund) kompakt in der Übersicht; «Rückgängig machen…» nur, wo die bestehenden
  Regeln es erlauben (öffnet die vorhandene Undo-Stelle); ohne Änderung keine Karte. Strukturierte Änderungsdatensätze
  erscheinen nicht mehr als Rohtext in der Coach-Nachricht.
- Analyse: Kennzahlen 2×2, Wochen-km als Balkendiagramm (fehlende Wochen «keine Läufe», nie 0 km), ein Leerzustand
  statt 8 leerer Balken und Nullkacheln; Prognosen: eine gemeinsame Statuszeile, Zieldistanz zuerst, je Distanz nur die
  eigene Einschränkung, Legende hinter Info; Adaptiv: ein Statusbanner, getrennt Serverfreigabe / persönliche Einstellung
  / Engine-Kompatibilität, letzte Anpassung, Vorschläge vorher → nachher.
- Messung 390 px (Inhalt): Analyse 1’594 → 1’211 (−24 %), Analyse leer 1’219 → 593 (−51 %), Prognosen 934 → 824 (−12 %),
  Adaptiv mit Daten 484 → 568 (+17 %, neue C5-Zeile und Statusleiste). Details:
  [docs/design/CP_FEATURE_PARITY.md](docs/design/CP_FEATURE_PARITY.md) §25.

## Phase 9.5e – CP-Übersicht und Trainingsplan (Draft-PR #72, nicht gemergt, nicht deployt)

- Reine UI-/UX-Arbeit: keine Änderung an Trainingsengine (1.1.0/2.0.0) oder Parametern, Datenbank, EXP, Garmin, OCR,
  Kamera oder Secrets; Scientific Engine bleibt aus; Sicherungen unverändert.
- Übersicht: Wochentage antippbar (Umschaltknöpfe), Tagesdetails mit geplanten Einheiten und Status
  (erledigt/offen/verpasst/frei), kompakte nächste Einheit; Einheit und «Los geht's» öffnen genau diese Einheit im Plan.
- Trainingsplan: kompakte Tageszeilen (Art, Distanz/Dauer, Pace), Details und Aktionen (Rückmeldung, Verknüpfung,
  Verpasst, Undo) aufklappbar; Kopf mit Renndatum, Zielpace (nur wenn gesetzt), Spitzenwoche; km-Balken je Planwoche
  (geplant/erledigt, aktuelle Woche Coral) als Wochennavigation; Renntag-Hinweis nur in der Rennwoche; Pace-Kacheln aus
  den vorhandenen Bereichen (keine neue Berechnung) auch in der Analyse.
- Messung (synthetischer Marathonplan, 390 px): Plan-Inhalt 1’103 → 725 px (−34 %), Seite 1’413 → 1’035 px (−27 %).
  Details: [docs/design/CP_FEATURE_PARITY.md](docs/design/CP_FEATURE_PARITY.md) §24.

## Phase 9.5d.7a – Freigaben und technischer Rollout V1 (Engine aus)

- PO-Entscheide: V1 (technischer Rollout mit ausgeschalteter Engine), D3 Pilot nur PO-Konto, D5 Plan-Update nur nach
  Vorschau und Bestätigung, D6/D7 Automatik und Heuristiken unverändert.
- Sicherung vor dem Rollout (Free Plan, keine PITR): private In-DB-Snapshots plus Off-site-Kopie beim PO; Wiederherstellung
  isoliert getestet. Keine Produktionsdaten oder Sicherungen im Repository.
- Rollout: Merge PR #69 → Deploy-Workflow `peki-edge-deploy.yml` (PR #70, manuell, exakter SHA, bestehendes Token) →
  `peki-adaptive` v8 → Migration `20261220184835_peki_scientific_server_9_5d5` (exakte Kopie des Proposals, inkl.
  `peki_guard_plan_identity()`) → `peki-scientific` v1. Smoke-Test bei Modus `off` bestanden; alle bestehenden Daten
  unverändert (Abgleich gegen Sicherung).
- Nicht aktiviert: Modus `off`, keine Konto-Freischaltung, `VITE_PEKI_SCIENTIFIC_PILOT` nicht gesetzt,
  `PEKI_AUTO_APPLY_ENABLED` unverändert. Pilot (R11+) erst nach sportwissenschaftlicher, medizinischer und PO-Freigabe
  (D1, D2, D4). Phase 10 nicht begonnen.

## Phase 9.5d.5 – Scientific Engine 2.0.0: Serverintegration und Sicherheitshärtung (Draft-PR #69, nicht gemergt, nicht aktiviert)

- Doku: [docs/PEKI_SCIENTIFIC_SERVER_INTEGRATION_9_5D5.md](docs/PEKI_SCIENTIFIC_SERVER_INTEGRATION_9_5D5.md) (Codex-Befunde,
  Architektur, Datenfluss, Validierung, Sicherheit, Aktivierung, Tests, Risiken, Freigabematrix, Aktivierung/Rollback);
  Beispielpläne: [docs/PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md](docs/PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md) (synthetisch).
- Codex P1 behoben: neue Edge Function `peki-scientific` (vorbereitet, **nicht deployt**) berechnet und prüft jeden
  2.x-Plan selbst (gemeinsamer Kern `shared/domain/peki/scientific/server.ts`, strikter Validator `planDocument.ts`);
  der Browser sendet nie einen Plan, Bestätigung nur per Request-ID (CAS, Idempotenz, Stale-/Ablaufprüfung).
- Proposal `supabase/proposals/peki_scientific_server_9_5d5.sql` ersetzt `peki_plan_upgrade_9_5d2.sql`: Pilot-Zugriff
  (Modus, Grant, Opt-in, Log), Vorschauen, atomarer Commit, Guard-Trigger auf allen Schreibpfaden, SQL-Strukturprüfung.
  **Nicht angewendet, Freigabe nötig.**
- Codex P2 technisch umgesetzt: 1.1.0 bleibt Standard; Aktivierung nur per Serverzustand (kein Browser-Flag), Kill-Switch,
  kein Auto-Downgrade; `peki-adaptive` lässt 2.x-Pläne unberührt (Redeploy nötig). PO-Pilot vorbereitet, nicht aktiviert.
- Codex-Nachreview auf 7915815: 2× P1 (vollständige Tabellenprivilegien inkl. geerbter/PUBLIC-Grants; spezifischer
  Notfall-/Stopp-Text beim Erstellen) und 1× P2 (Upgrade von Legacy-Plänen mit Sonntag–Samstag-Wochen) behoben, mit Tests.
- Codex-Nachreview 2 auf 18e5232: 1× P1 (Stopp aus dem Plan-Check sperrt jetzt auch die Trainings-CTAs) und 1× P2
  («Verpasst»/Rücknahme/Abschluss speichern bei 2.x-Plänen ihren geprüften Audit-Eintrag; Log append-only) behoben, mit Tests.
- Codex-Review auf f68054b: «no major issues». Danach am 19.12.2026 die letzten technischen Punkte geschlossen:
  - Permanenter SQL-Regressionstest: alter Apply- und Undo-Pfad gegen 2.x-Pläne
    (`tests/fixtures/peki-scientific-legacy-path-assertions.sql`, CI, PG16 und PG17).
  - `peki-adaptive` antwortet auch beim Undo eines 2.x-Plans `not_applicable`.
  - Browser-Test für HTTP 409 (`apply_failed`).
  - Die alte Automatikkarte zeigt bei 2.x-Plänen einen eigenen Hinweis und sendet keine Legacy-Aufrufe.
  - Entscheid zum HTTP-Integrationstest: für Merge und Migration nicht nötig, Pflicht-Smoke bei Modus `off`.
  - Verbindliche Rollout-Reihenfolge (Doku §12): Merge → Neu-Deploy `peki-adaptive` → Migration →
    `peki-scientific` und Smoke → Pilot-Flag → Pilot.
- Codex-Nachreview 3 auf a928ab5: 1× P1 und 2× P2, in **Phase 9.5d.6a** behoben (Details und Grenzen: Doku,
  Abschnitt «Codex-Nachreview 3»):
  - P1: vollständige SQL-Sicherheitsprüfung aller 14 Funktionen und des geänderten Identitäts-Guards (Owner,
    DEFINER/INVOKER, `search_path`, EXECUTE wirksam und direkt) mit 25 Negativproben
    (`tests/fixtures/peki-scientific-function-security-assertions.sql`). Keine Berechtigung erweitert.
  - P2 Garmin: Garmin-Historienimporte lassen sich bei 2.x-Plänen sicher serverseitig verknüpfen (Guard prüft die
    eigene, geeignete Importzeile; keine Aktivität, kein EXP, jeder Lauf einmal). Importe zählen weiter als Historie.
  - P2 planId: Legacy-Pläne ohne `planId` erhalten beim bestätigten Upgrade einmalig eine servergenerierte UUID
    (TS, SQL-Commit, Guard und Identitäts-Trigger konsistent); vorhandene `planId` wird nie ersetzt.
- **Technisch ist nichts mehr offen.** Offen sind nur Freigaben; die konsolidierte Checkliste steht in Doku §13.
  Keine fachliche, medizinische oder PO-Freigabe ist erteilt. Vor Merge: Codex-Nachreview auf dem finalen Head
  (vom PO separat beauftragt). Die Migration ändert neu auch `peki_guard_plan_identity()` (mitfreizugeben).
- Produktion, nur lesend geprüft am 19.12.2026:
  - keine wissenschaftlichen Tabellen, Funktionen oder Trigger; `peki-scientific` nicht deployt;
  - `peki-adaptive` v7 aktiv; dieser Code kennt 2.x noch nicht, daher Neu-Deploy vor der Migration;
  - 1 Plan (1.1.0), persönliche Automatik 0/1, 0 Anpassungsereignisse.
- Server-Schalter `PEKI_AUTO_APPLY_ENABLED`: nicht frisch bestätigt, letzter dokumentierter Stand `true`. Vor dem
  Rollout klären; bis dahin die persönliche Automatik nicht einschalten.
- Keine Produktionsdaten, Migrationen, Secrets, EXP, Garmin-Sync, OCR oder Kamera verändert; 9.5e/Phase 10 nicht
  begonnen; 6.23 und weitere WAITING-Punkte unverändert.

## Phase 9.5d.2 – Wissenschaftliche Coach-Peki-Engine 2.0.0 nach Framework S1–S6 (Draft-PR #69, nicht gemergt, inaktiv)

- Doku: [docs/PEKI_SCIENTIFIC_IMPLEMENTATION_9_5D2.md](docs/PEKI_SCIENTIFIC_IMPLEMENTATION_9_5D2.md) (Soll-Ist S1–S6,
  Vorher/Nachher, Tests, Grenzen, Rollout, Freigaben). Ersetzt Engine 1.2.0 ([PEKI_ENGINE_1_2_0.md](docs/PEKI_ENGINE_1_2_0.md), überholt).
- Neuer Kern `shared/domain/peki/scientific/` (W01–W24, Basisstufen U/I/R/E/X aus beobachteter Basis, Sicherheitszustände,
  Kalender-Resolver Fussball/Fremdsport, Phasen/Taper, Dosis- und Long-Run-Deckel, Revision mit Vorschau/CAS/Undo, AD-06–16).
- Produktionsstandard bleibt 1.1.0. 2.0.0 ursprünglich nur im Testkontext (Build-Flag + Loopback-Supabase + Geräte-Flag;
  in 9.5d.5 durch den Serverpilot ersetzt) oder nach `releaseApproval`. Alle Freigabe-Gates geschlossen; keine automatische Anwendung.
- Tests: 44/44 A-T, TR-01–20, AD-01–20 zugeordnet; 400er-Matrix; Langzeitsimulationen; E2E Upgrade/Plan-Check über RPC.
  **Keine klinische Validierung.**
- RPC-Vorschlag v2 `peki_plan_upgrade_9_5d2.sql` in 9.5d.5 durch `peki_scientific_server_9_5d5.sql` ersetzt
  (serverseitige Neuberechnung über Edge `peki-scientific`); Redeploy `peki-adaptive` vor Aktivierung.
- **Vor Merge: unabhängiges Codex-Review.** Keine Produktionsdaten, Migrationen, Secrets, EXP, Garmin, OCR oder Kamera
  verändert. 9.5e und Phase 10 nicht begonnen. 6.23, Garmin-Auto-EXP-Praxisabnahme und Phase 10 bleiben **WAITING**.

## Phase 9.5d.2 (überholt) – PEKI Training Engine 1.2.0 (ersetzt durch 2.0.0, nicht gemergt)

- Doku: [docs/PEKI_ENGINE_1_2_0.md](docs/PEKI_ENGINE_1_2_0.md) (Regeln mit Einordnung Evidenz/Trainingspraxis/Heuristik,
  Sicherheit, Vorher/Nachher, PO-Beispielplan, Grenzen).
- Konfidenz aus vertrauenswürdiger beobachteter Historie und Selbstangabe (nachvollziehbar, Widerspruch → vorsichtig);
  leeres Konsistenzfeld blockiert keine Qualität mehr. Bibliothek mit 11 Einheitentypen und strukturierten Segmenten,
  phasenabhängig, Entlastungswochen, Taper. Keine harten Tage hintereinander (auch über Wochen), Race-Puffer,
  Long-Run-Grenzen nach Distanz und Dauer, Schutzplan bei Beschwerden/sehr müde, RPE vor Pace, Zielzeit ≠ Fitness.
- Adaption kompatibel (Regelversion 9.5d2.1), keine erweiterten Befugnisse, Automatik-Einstellungen unverändert.
- Kontrolliertes Plan-Update mit Vorschau und Bestätigung; nur zukünftige offene, unverknüpfte Einheiten werden ersetzt.
  Keine automatische Neuerstellung. Draft-RPC `peki_plan_upgrade_9_5d2.sql` (in 9.5d.5 entfernt und durch
  `peki_scientific_server_9_5d5.sql` ersetzt).
- Nach Merge: Edge Function `peki-adaptive` neu deployen. **Vor Merge: unabhängiges Codex-Review.**
- Keine Produktionsdaten, Pläne, Migrationen, Secrets, EXP, Garmin-Sync, OCR oder Kamera verändert. 9.5e und Phase 10
  nicht begonnen. 6.23, Garmin-Auto-EXP-Praxisabnahme und Phase 10 bleiben **WAITING**.

## Phase 9.5d.1 – Prüfung der PEKI-Trainingsplanung (nur Analyse, Draft-PR #69)

- Bericht: [docs/PEKI_TRAINING_AUDIT_9_5D1.md](docs/PEKI_TRAINING_AUDIT_9_5D1.md). Reproduktion mit synthetischen
  Profilen: `tests/tools/peki-plan-audit.mjs` und `tests/pekiTrainingAudit95d1.test.mjs` (Charakterisierung Engine 1.1.0; in 9.5d.2 durch aktive Regressionstests ersetzt).
- Bestätigte Ursache für Pläne ohne intensive Einheiten: `canQuality` verlangt `load.confidence !== "limited"`, und die
  Zuverlässigkeit stammt allein aus dem optionalen Feld «Regelmässige Trainingswochen». Beobachtete Garmin-Wochen
  zählen nicht. Zusätzlich fehlen Schwellen-, Intervall- und Renntempo-Einheiten, Benchmarks und Ziel beeinflussen die
  Struktur nicht, und Qualität kann direkt nach dem langen Lauf liegen. Beschwerden oder `very_tired` bremsen Intensität
  nicht, und es gibt kein absolutes Long-Run-Maximum.
- Umsetzungsvorschlag für Phase 9.5d.2 (Engine 1.2.0, kontrolliertes Plan-Update mit Erhalt der Historie) im Bericht.
  Noch nicht begonnen. Eine Migration für das serverseitig geprüfte Plan-Update bräuchte eine separate Freigabe.
- Keine Änderungen an Engine, App, Produktionsdaten, Plänen, PEKI-Automatik, Migrationen oder Secrets. Phase 9.5e und
  Phase 10 sind nicht begonnen. 6.23, Garmin-Auto-EXP-Praxisabnahme und Phase 10 bleiben **WAITING**.

## Phase 9.5d – Home und Aktivitäten (Draft-PR #69, nicht gemergt)

- Home: Wochenkarte kompakter (keine separate «Heute»- und «Noch n Tage»-Zeile, kein zweiter Balken; heutige EXP
  unter dem heutigen Punkt; Wochenziel `n/5`). «Los geht's» öffnet die nächste Einheit direkt im CP-Plan
  (`/peki?view=plan&workout=<id>`: Woche gewählt, Einheit hervorgehoben, Details offen). Avatarbereich und Reihenfolge
  unverändert; Level-Akzent (H7) bleibt Phase 10.
- Aktivitäten: Woche zuerst, Filter (Typ, Quelle, Zeitraum) in einer einklappbaren Zeile mit Anzahl und Kurzfassung
  der aktiven Filter; Filterverhalten unverändert. Detail-Hinweis zu Zonen/Splits/Strecken hinter einem Info-Element.
- Erfassen-Dialog: doppelte Typwahl entfernt (Kacheln als Radiogruppe mit Tastaturbedienung), «Nasenzähler»,
  Datumsfeld im CP-Stil (gleiches Eingabeverhalten).
- Keine Änderungen an EXP, Garmin-Sync, Buchungsstatus, Duplikaten, OCR, Kamera, PEKI, Datenbank oder Secrets.
  Phase 10, Kamera-Abnahme 6.23 und Praxisabnahme der automatischen Garmin-EXP bleiben **WAITING**.

## Phase 9.5c – Header, Menü und Navigation (Draft-PR #69, nicht gemergt)

- Header: CP-Logo, Seitentitel über dem Datum auf allen Breiten, Menü oben rechts; Serie- und Glockensymbol
  ausgeblendet (PO-Entscheid), obere Safe Area berücksichtigt.
- Menü: Garmin-Verbindungsstatus und letzter erfolgreicher Sync aus der eigenen `garmin_sync_state`-Zeile, die im
  bestehenden Profil-Ladevorgang mitgelesen wird (kein Edge-Function-Aufruf, kein Sync-Knopf); eindeutige Icons.
- Bottom-Navigation unverändert (5 Einträge, CP Mitte, «Start»/«Home»), aktiver Eintrag per Test abgesichert.
- Uhrzeitabhängige E2E-Tests deterministisch (feste Testzeit 12:00 Europe/Zurich, `localDay()` im Zürich-Kalendertag).
- Backlog dokumentiert: **CP Admin Panel** (Phase 14) und **CP Arcade** (langfristig, nicht Web-App 1.0) –
  [docs/MYLVL_MASTER_PLAN.md](docs/MYLVL_MASTER_PLAN.md) §14, [docs/TECHNICAL_BACKLOG.md](docs/TECHNICAL_BACKLOG.md).
- Keine Änderungen an EXP, Garmin-Sync, OCR, Kamera, PEKI, Datenbank oder Secrets. Phase 10 bleibt **WAITING** bis zur
  finalen UI-Abnahme; Kamera-Abnahme 6.23 und Praxisabnahme der automatischen Garmin-EXP bleiben **WAITING**.

## Phase 9.5b – Einheitliches UI/UX-Fundament (Draft-PR #69, nicht gemergt)

- PO-Entscheide: Schweizer Zahlenformat (`6.2 km`, `1'840 EXP`), EXP in Mint, Header-Streak/Glocke ausblenden und
  Garmin-Status im Menü (beides in 9.5c). Spezifikation: [docs/design/CP_DESIGN_SYSTEM.md](docs/design/CP_DESIGN_SYSTEM.md).
- Typografie-Tokens (Q1), `CpButton`/`CpButtonLink` (Q3), EXP überall Mint (Q4), zentrale Dauerformate (Q6),
  Übersetzungslücken, doppelte Katalogschlüssel und Produktbegriffe Coach Peki/CP/EXP-System (Q7, Q8, S3, S5),
  Screenshot-Werkzeug mit Modus `audit` (Q12). Regressionstests: `tests/uiFoundation95b.test.mjs`.
- Keine Änderungen an EXP-Berechnung, Garmin-Sync, OCR, Kamera, PEKI-Logik, Datenbank oder Secrets; kein Deployment.
- Kamera-Abnahme 6.23 und praktische Abnahme der automatischen Garmin-EXP bleiben **WAITING**; Phase 10 zurückgestellt.

## Phase 9.5a – UI/UX-Bestandsaufnahme (nur Dokumentation)

Vollständiges Audit aller bestehenden Ansichten gegen Stitch-Designsystem, PO-Aufträge 8.2–9.4b und Code:
[docs/UI_UX_AUDIT_9_5A.md](docs/UI_UX_AUDIT_9_5A.md) – Tabellen pro Ansicht, PO-Anforderungen und eigene Vorschläge
getrennt, konsolidierte offene Liste und Umsetzungsplan 9.5b–9.5h. Offen aus der PO-Roadmap 9.4a: Tagesdetails in
der CP-Übersicht, kompakter Wochenplan, Pace-Kacheln, adaptive Einstellungen. Keine Code-, Daten- oder
Deployment-Änderungen. Kamera-Abnahme 6.23 bleibt **WAITING**; automatische Garmin-EXP beim nächsten echten Lauf
noch praktisch zu bestätigen.

## Phase 9.4e – Garmin-EXP-Aktivierung vorbereitet (keine Schalter aktiviert)

- Manuelle Abnahme von Rollout 9.4d **bestanden** (PO, 15.12.2026). Europe/Zurich wird in den Einstellungen nicht
  angezeigt; eine Anzeige ist laut PO nicht erforderlich.
- Produktionsmigrationen 20261215205010 und 20261215205804 im Repository erfasst (PR #67, keine erneute Anwendung).
- Aktivierungsanleitung (Secrets, Reihenfolge, Verhalten beim manuellen Sync):
  [GARMIN_EXP_9_4C2_IMPLEMENTATION.md](docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md) Abschnitt 15. Die Aktivierung selbst
  ist ein separater PO-Schritt; `GARMIN_EXP_AWARDS_ENABLED` und `GARMIN_EXP_AUTO_AWARDS_ENABLED` sind nicht gesetzt.
- Kamera-Abnahme 6.23 bleibt WAITING.

## Phase 9.4d – Kontrollierter Produktionsrollout (abgeschlossen)

- Squash-Merge PR #66 als `a82c47a8` (Tree identisch mit dem freigegebenen Head `b8da8a6`).
- Migrationen in Produktion: `20261215205010` (EXP-Wartung) und `20261215205804` (Garmin-EXP/Europe/Zurich), Gates
  G1–G5 erfüllt; Wartungszustand wieder `open`.
- `garmin-personal` v13 → v14 (Workflow `garmin-edge-deploy.yml`), `award-activity` v13 und `peki-adaptive` v5
  unverändert; ein Vercel-Deployment READY.
- Bestehende Aktivitäten, EXP, Level, Saison und Garmin-Importe unverändert (Prüfsummenvergleich im Rollout-Bericht).
- Manuelle Abnahme bestanden (siehe 9.4e).

## Phase 9.4c.12 – Vereinfachung der Garmin-EXP-Migration (Draft-PR #66, nicht gemergt, nicht deployt)

- PO-Entscheid: keine perfekte rückwirkende EXP-Berechnung. Produktion (lesend): 1 Benutzer (UTC), keine offene
  Reservierung, Garmin hat nie EXP vergeben.
- Entfernt: Kalenderprüfung/Halten (9.4c.8/9.4c.10) und Kamera-/Nose-Counter-Wiederherstellung; `award-activity` wieder
  wie `main`. Erhalten: Wartungssperre, Migration nur ohne offene Reservierungen, Europe/Zurich fest, Duplikatschutz.
- Details: [GARMIN_EXP_9_4C2_IMPLEMENTATION.md](docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md) Abschnitt 14.

## Phase 9.4c.10 – Historische EXP-Aktivitäten in der Kalenderprüfung (in 9.4c.12 entfernt)

- **P1:** `exp_award_attempt_calendar_shifted` berücksichtigt jetzt auch historische Aktivitäten ohne Buchungsversuch mit
  positiver Aktivitäts-EXP-Transaktion, mit denselben Kriterien wie die Garmin-Tageslimitberechnung. Eine offene
  Reservierung mit geänderter Tagesgrundlage wird in `draining` als `calendar_shift_review` gehalten (`MP412`); die
  Migration bleibt bis zu einer autorisierten Behandlung blockiert.
- Tests: `tests/fixtures/garmin-exp-9-4c10-*.sql` (echtes PostgreSQL), Unit-Test der Kriterien.
- Details: [GARMIN_EXP_9_4C2_IMPLEMENTATION.md](docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md) Abschnitt 13. Wartungsarchitektur
  und Gates G1–G5 unverändert; keine Produktionsänderung.

## Phase 9.4c.8 – Sichere EXP-Migration mit kontrollierter Wartungsphase (Draft-PR #66, nicht gemergt, nicht deployt)

- **Wartungsphase:** Owner-only Zustand `open` → `draining` → `frozen` → `open`
  (`supabase/proposals/exp_award_maintenance_9_4c8.sql`). Trigger auf Reservierung, Finalisierung und
  EXP-Transaktion gelten für alle Quellen und alle Edge-Versionen; keine automatische Freigabe.
- **P1 fairer EXP:** Offene Reservierungen werden vor der Migration mit ihrem Reservierungs-Snapshot gebucht
  (20 km + 2 × 10 km → genau 1'500); die Migration verlangt null offene Reservierungen und `frozen` und prüft das
  selbst unter Sperren (`MP412` sonst). 9.4c.6-Neuausstellung, Snapshot-Echo und Finalisierungs-Trigger entfernt.
- **P1 Race:** Sperren vor der Prüfung; alter Finalizer mit gehaltener Zeilensperre wird abgewiesen (`MP503`) oder
  endet vorher; Buchungen hinter der Migrationssperre bleiben gesperrt (paralleler CI-Test).
- **P2 Kamera/Nose Counter:** exakte Wiederholung der eigenen Reservierung auch ausserhalb des Zeitfensters,
  sonst `MP422` bzw. unveränderter Fensterfehler; keine Lockerung für neue Aktivitäten.
- Gates G1–G5, Rollout-Reihenfolge und Fehlerverhalten:
  [GARMIN_EXP_9_4C2_IMPLEMENTATION.md](docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md) Abschnitte 6, 7, 12.
  Keine produktive Wartung, Migration oder Deployment, keine Secret- oder Schalteränderung; PEKI-Automatik
  unverändert aktiviert; Kamera-Abnahme 6.23 weiterhin WAITING.

## Phase 9.4c.6 – Absicherung offener EXP-Buchungen und Rollout-Gates (in 9.4c.8 teilweise ersetzt)

- **P1 veralteter Snapshot:** Die Migration stellt offene Reservierungen von Nutzern mit geändertem Kalender mit neu
  berechnetem `daily_metric_before` neu aus (Original erhalten). Ein Trigger auf dem Finalisierungs-Statuswechsel
  verlangt die Bestätigung des aktuellen Snapshots (`MP412` sonst, nichts geschrieben). Die Edge Functions bestätigen
  ihn immer. Reproduktion 1'000 statt 750 EXP in CI, nach Korrektur genau 750.
- **P2 Rollout:** Der Schutz greift auch für Finalisierungen, die während der Migration noch mit altem Funktionscode
  laufen (paralleler CI-Test). Alte Garmin-Reservierungen werden nur nach Neuprüfung finalisiert. Die
  Screenshot-Wiederholung liefert den eigenen Snapshot. Gate G1–G3 und Reihenfolge: `award-activity` → Migration →
  `garmin-personal` → Frontend.
- **P2 Gate:** Alle drei Garmin-Statusfelder werden fail-closed ausgewertet (`tests/tools/garmin-rollout-gate.mjs`).
- **P3:** echte PostgreSQL-Tests über die RPC-Pfade, paralleler Migrations-Test und Kompatibilitätstest mit der
  produktiven Buchungslogik.
- Details: [GARMIN_EXP_9_4C2_IMPLEMENTATION.md](docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md) Abschnitte 6, 7, 10, 11.
  Keine produktive Migration, kein Deployment, keine Secret- oder Schalteränderung; PEKI-Automatik unverändert
  aktiviert; Kamera-Abnahme 6.23 weiterhin WAITING.

## Phase 9.4c.4 – Korrektur der Codex-Review-Befunde (Draft-PR #66, nicht gemergt, nicht deployt)

- **P1 Tageslimit beim Zeitzonenwechsel:** Der Vorschlag datiert bestehende `activity_award_attempts.local_date` in
  derselben Transaktion auf den Zürcher Tag ihrer Aktivität um; der Originalwert bleibt in `local_date_recorded`.
  Zeitzone fest auf Europe/Zurich (Trigger, Client-Recht `UPDATE(timezone)` entzogen – korrigiert die frühere
  falsche Aussage, Nutzer könnten die Zeitzone nicht ändern). Keine Änderung an EXP-Beträgen, EXP-Transaktionen,
  Aktivitäten, Level oder Saison. Tests: `garmin-exp-9-4c4-*.sql` (CI-Job `verify`).
- **P2 Zwischenzustand:** `reserve_garmin_activity_award` ohne Standardmodus; alte 2-Argument-Aufrufe werden mit
  `22023` ohne Schreibzugriff abgelehnt (fail-closed). Verbindliches Rollout-Gate: beide Garmin-EXP-Schalter vor der
  Migration nachweislich aus, sonst Stopp.
- **P3:** Whitespace bereinigt, `git diff --check` sauber.
- Details: [GARMIN_EXP_9_4C2_IMPLEMENTATION.md](docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md) Abschnitte 6, 8, 9.
  Keine produktive Migration, kein Deployment, keine Secret- oder Schalteränderung; PEKI-Automatik unverändert
  aktiviert; Kamera-Abnahme 6.23 weiterhin WAITING.

## Phase 9.4c.2 – Garmin-EXP-Umsetzung (Draft-PR #66, nicht gemergt, nicht deployt)

Details: [docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md](docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md). Variante C: historische
Aktivitäten nur nach Auswahl und Bestätigung, künftige automatisch beim manuellen Sync ab einer dauerhaften
Aktivierungszeit (Schalter bleiben aus). Server prüft und berechnet jede Buchung neu, Client sendet nur IDs.
Migration nur als Vorschlag `supabase/proposals/garmin_exp_awards_9_4c2.sql` (Zürich-Kalender für alle EXP-Quellen,
Saison nach Aktivitätsdatum, Änderungsmarkierung ohne EXP-Änderung). Löschungen in Garmin sind nicht zuverlässig
erkennbar und werden nicht angezeigt. Statusanzeigen in Aktivitätenliste und Detaildialog (DE/EN).
Reihenfolge nach Freigabe: Migration → Edge Function `garmin-personal` → Frontend → spätere Aktivierung.

**PEKI-Korrektur (verbindlich):** Der Bericht zu 9.4c.1 nannte `PEKI_AUTO_APPLY_ENABLED` fälschlich ausgeschaltet.
Letzter bestätigter Produktionszustand: serverseitige automatische Trainingsanpassung **aktiviert**, persönliche
automatische Anpassung **aktiviert**; beide unverändert. Aussagen «bleibt ungesetzt» in den Abschnitten zu
Phase 6.16/6.17 beschreiben den damaligen Stand vor Phase 6.19.

## Phase 9.4b – Aktivitäten-Redesign (Draft-PR #66, nicht gemergt, nicht deployt)

Im selben Branch wie 9.4a. Reine UI/UX-Arbeit: keine Änderungen an EXP-Buchung und bestehenden EXP, Garmin-Sync,
OCR, Kamera, PEKI/Prognosen, Datenbank, Migrationen, RLS, Auth oder Edge Functions; keine neuen Abhängigkeiten.

- **Erfassen:** «Aktivität erfassen» (statt «Erfassen») und darunter «Screenshot-Import», beide über die volle
  Sektionsbreite (ab 620 px nebeneinander). Dialoge und Importablauf unverändert.
- **Symbole:** eigenes Symbol je Aktivitätsart (14 Typen inkl. der 12 EXP-Aktivitäten). Laufen, Schwimmen, Yoga,
  Pilates, Liegestütze, Kniebeugen, Rumpfbeugen, Plank und Klimmzüge sind kleine eigene SVG-Figuren im
  lucide-Raster (`src/features/activities/activityIcons.tsx`); Gehen, Rad, Kraft, Körpergewicht, Sonstiges aus
  lucide. Der Name steht immer daneben.
- **Filter:** Aktivitätsart als Dropdown mit Checkboxen (Mehrfachauswahl, «Alle Aktivitäten», «Filter
  zurücksetzen», Escape/Antippen ausserhalb schliesst); Quelle und Zeitraum in derselben Sektion, alle Felder
  gleich breit. Nur vorhandene Typen werden angeboten.
- **Wochenstrahl:** Kalenderwochen-Navigation, Wochenstatistik und Tagesleiste (Mo–So mit Wochentag und Datum)
  teilen dieselbe Breite. Tage mit (gefilterten) Aktivitäten tragen einen Punkt bzw. die Anzahl; heute ist
  vorausgewählt, eine vergangene Woche öffnet auf dem letzten Tag mit Aktivität. Gelistet werden nur die
  Aktivitäten des gewählten Tags (alle, neueste zuerst), sonst ein kurzer Leerzustand. Pfeiltasten, Pos1/Ende.
  Europe/Zurich inkl. Sommer-/Winterzeit und ISO-Wochen (`activityDays.ts`). Die Zeiträume 7 Tage, 30 Tage und
  «Beliebig» bleiben als Listenansicht; ein Tag im Strahl führt zurück zur Wochenansicht.
- **Detaildialog:** Kennzahl-Kacheln (Distanz, Dauer, Pace, Ø/max. Herzfrequenz, Kalorien, Höhenmeter, Kadenz,
  Schritte, Wiederholungen, Haltezeit – nur vorhandene Werte), Balken für tatsächlich vorhandene Zeiten (Timer,
  in Bewegung, verstrichen), Ø- und max. Herzfrequenz als Einzelwerte (ausdrücklich kein Verlauf) und die
  Kameraprüfung (angegeben/gezählt, verwertbare Bilder). Keine Splits, Zonen, Strecken oder Zeitreihen.
  Herkunft (Garmin, Screenshot, Kamera, manuell), Bestätigung, Garmin-Datenqualität, bestätigte Verknüpfung und
  mögliche Duplikate sind gekennzeichnet. Fokusfang, Escape und Fokus-Rückgabe unverändert.
- **Garmin und EXP (nur Darstellung):** Angezeigt werden ausschliesslich gebuchte EXP. Eine durch die bestehende
  Garmin-Vergabe erzeugte MYLVL-Aktivität zeigt ihre Buchung wie bisher. Reine Garmin-Importe ohne MYLVL-Aktivität
  zeigen «Keine EXP gebucht» mit dem gespeicherten Status in Klartext (z. B. «Garmin-Historie: keine EXP
  gebucht»); eine mit einer Screenshot-Aktivität verknüpfte Garmin-Aktivität zeigt die EXP der Screenshot-Buchung
  einmal («Verknüpft»). Platzhalternotizen der Timeline («Garmin history · no EXP», «Unverified») erscheinen nicht
  mehr roh. Die automatische Garmin-EXP-Vergabe und rückwirkende Gutschriften bleiben Phase 9.4c.
- **Tests:** `tests/activityDays.test.mjs` (Tageszuordnung in 5 Zeitzonen: Mitternacht, beide Zeitumstellungen,
  Jahreswechsel, Tag mit mehreren Aktivitäten; Vorauswahl; Filterkombinationen; EXP-Zustand; Symbole) und
  `tests/e2e/activities.e2e.mjs` (Layout 320/375/390/430/1280 px DE/EN, Wochenstrahl, Tastatur, Leerzustände,
  Listenzeiträume, Mehrfachfilter mit Screenreader-Zuständen, Detaildialog vollständig/lückenhaft, Garmin ohne
  EXP, verknüpfte Aktivität mit EXP). Angepasst: Zürich-Wochentest (Montag wird gewählt), Home-Abgleich mit der
  Aktivitätenseite, Lazy-Loading-Test (Dialog per Tastatur öffnen), Format-Quelltextprüfung (Timer jetzt als Balken).
  Messwerkzeug: `tests/tools/activities-layout.mjs`.

## Phase 9.4a – Responsive Layout und Home-Redesign (Draft-PR #66, nicht gemergt, nicht deployt)

Branch `claude/phase-9-4-responsive-home`, Basis `bb7600b`. Reine UI/UX-Arbeit: keine Migrationen,
Edge-Deployments, Secrets, neuen Abhängigkeiten oder Änderungen an EXP, Garmin-Sync, OCR, Kamera, PEKI und
Prognosen. PEKI-Automatik unverändert; Kamera-Abnahme 6.23 bleibt **WAITING**.

- **Layout:** Der mobile Seitenrand lag wegen einer CSS-Kaskade (Mobile-Regel vor der Basisregel) bei 32 px
  plus 16 px Kartenpolster. Jetzt 12 px Rand (mit `env(safe-area-inset-*)`), 12 px Kartenpolster, Kennzahlen
  in Karten ohne zweiten Rahmen. Desktop bleibt auf `--cp-content-max` (1120 px) begrenzt. Kein horizontales
  Scrollen bei 320/375/390/430/1280/1440 px in DE/EN (behebt nebenbei 6 px Überlauf auf `/faq` bei 320 px).
- **Home-Avatarbereich:** ohne Karte, Rahmen und Hintergrund in die Seite eingebettet, volle Breite. EXP-Summe
  und Fortschrittsbalken über, Name und Level unter der Figur; Hauptavatar grösser (390 px: 273 → 343 px),
  Coach Peki etwas kleiner (211 → 203 px). Grafiken und EXP-/Level-Berechnung unverändert.
- **Home-Reihenfolge:** Avatar → letzter Lauf (nur wenn ein echter Lauf existiert: Typ Laufen, Distanz > 0,
  keine Demo/abgelehnt; Garmin-Läufe über die bestehende Timeline ohne Duplikate) → nächstes Training →
  diese Woche → Tagesaufgabe. Entfernt: Button «Aktivität erfassen» (Erfassen bleibt auf «Aktivitäten») und
  die allgemeine Liste «Letzte Aktivität».
- **Wochenziel:** sichtbar nur «1/5» (Screenreader: «1 von 5 aktiven Tagen»); Berechnung unverändert.
- **Home-Woche nach Europe/Zurich** (`src/features/activities/homeSummary.ts`), identisch mit der
  Aktivitätenseite; die Gerätezeit-Hilfen `weekStart`/`activitiesInWeek` sind entfernt.
- **Tests:** `tests/homeSummary.test.mjs` (5 Zeitzonen, Mitternacht, Zeitumstellungen, Jahreswechsel,
  Lauffilter, Pace), `tests/e2e/home.e2e.mjs` (Reihenfolge, eingebetteter Avatar, letzter Lauf inkl. Garmin,
  Wochenziel DE/EN, Zürcher Woche in 4 Browser-Zeitzonen, kein Überlauf auf 5 Seiten × 5 Breiten × 2 Sprachen).
  Messwerkzeug: `tests/tools/home-layout.mjs`.

### Roadmap Phase 9.4 und danach (PO-Vorgabe 9.4a)

| Phase | Inhalt | Status |
|---|---|---|
| 9.4a | Responsive Layout, Home-Redesign | im gemeinsamen Draft-PR #66 |
| 9.4b | Aktivitäten-Redesign: Wochenleiste, Tagesauswahl, Mehrfachfilter, Aktivitätssymbole, grafische Trainingsdetails, transparente Garmin-EXP-Darstellung | im gemeinsamen Draft-PR #66 |
| 9.4c | Separate Analyse und Umsetzung der Garmin-EXP-Vergabe mit Duplikatschutz; keine rückwirkende Vergabe ohne PO-Freigabe | 9.4c.1 Analyse/Konzept erledigt ([GARMIN_EXP_9_4C_CONCEPT.md](docs/GARMIN_EXP_9_4C_CONCEPT.md)); 9.4c.2 Umsetzung, 9.4c.4, 9.4c.6 und 9.4c.8 Codex-Korrekturen im Draft-PR #66 ([GARMIN_EXP_9_4C2_IMPLEMENTATION.md](docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md)), Migration/Deployment/Aktivierung offen |
| 9.4d | CP-Redesign: Tagesdetails in der Übersicht, kompakter Wochenplan, Pace-Kacheln, reduzierte Texte, adaptive Einstellungen | geplant |
| 9.4e | Unabhängiges Codex-Review und gemeinsamer Produktions-Rollout der Phase 9.4 | geplant |
| 10 | Individualisierbarer Hauptavatar **und Coach Peki** (verbindlich: Peki ebenso individualisierbar wie der Hauptavatar, inkl. eigener Outfits und Accessoires), Character Engine, Outfits, Animationen | geplant |
| – | Native iOS-/Android-Apps und Health-Integrationen | zurückgestellt |

## Phase 9.1a – Korrekturen nach finalem Codex-Review (Draft-PR #65)

Codex-Review auf `64fb08e`: **mergefähig**, keine P0/P1. Die vier P2-Befunde sind behoben; sonst nichts geändert.

| # | Befund (P2) | Korrektur | Status |
|---|---|---|---|
| 1 | `Character.tsx`: `srcSet` nannte 480w/900w (Höhen statt Breiten), Retina erhielt kaum die grosse Datei | echte Breiten (Mann 159/299, Frau 157/294, Peki 228/428 px); auch Rundporträts mit `srcSet`; `tests/characterArt.test.mjs` liest die Dateiköpfe | ✅ behoben |
| 2 | `ActivityList.tsx`: Dialog mit `aria-modal` ohne Fokusfang | `src/hooks/useModalFocus.ts`: Tab/Shift+Tab bleiben im Dialog, Hintergrund `inert`, Escape/Schliessen, Fokus zurück zum Auslöser; E2E in `cp-redesign` | ✅ behoben |
| 3 | `AppShell.tsx`: Update-Hinweis mit Schlüssel „A new MYLVL version is available.“ | „Eine neue Version von CP – Coach Peki ist verfügbar.“ / „A new version of CP – Coach Peki is available.“ (Schlüssel = EN-Fallback); keine weiteren sichtbaren Altbezeichnungen | ✅ behoben |
| 4 | `activityWeek.ts`/`ActivitiesPage.tsx`: Kalenderwoche nach Gerätezeitzone | Woche Mo–So nach Europe/Zurich (Intl, CET/CEST), ISO-Woche aus dem Zürcher Kalendertag; Tests in 5 Zeitzonen inkl. Mitternacht, Zeitumstellungen, Jahreswechsel; E2E mit 4 Browser-Zeitzonen | ✅ behoben |

Interne Kennungen mit „mylvl“ (Speicherschlüssel, Cache-Namen, Ereignisse, Konsolenmeldungen, Repository) bleiben
bewusst unverändert. Home verwendete damals noch die Wochenhilfen in Gerätezeit; seit 9.4a ebenfalls Europe/Zurich.

## Phase 8.2–8.5 – CP-Redesign und Wissensbibliothek (Draft-PR #65, nicht gemergt, nicht deployt)

Branch `claude/phase-8-2-cp-redesign`. 8.2 Designsystem und Seiten, 8.4a Charaktere, 8.4b CP-Trainingscoach,
8.4c Navigation/Kamera/Import, **8.4d Design-Feinschliff und Textreduktion** (kompakter Marathonplan,
Info-Symbole statt Erklärtexten, Prognose-Checkliste, CP-Schalter, Pfeiltasten in den CP-Reitern, Kamera- und
Importtexte, lokalisierte Dateiauswahl). Reine UI/UX-Arbeit: keine Migrationen, Edge-Deployments, neuen
Abhängigkeiten oder Änderungen an EXP, Plan-, Prognose-, Kamera- und OCR-Logik. Funktionsparität:
[docs/design/CP_FEATURE_PARITY.md](docs/design/CP_FEATURE_PARITY.md) (§ 13–17); Performance:
[docs/PERFORMANCE_BASELINE.md](docs/PERFORMANCE_BASELINE.md). Kamera-Abnahme 6.23 bleibt **WAITING**.

**8.5 FAQ und wissenschaftliche Wissensbibliothek:** `/faq` ist jetzt eine statische, zweisprachige Bibliothek
(7 Kategorien, 50 FAQ, 15 Artikel, 25 Quellen aus dem bestehenden PEKI-Register) mit Suche, Deep Links und
Kennzeichnung Wissenschaft/CP-Regel; EXP-Tabelle und Level-Stufen kommen direkt aus dem Code. Keine
Migrationen, Edge-Deployments, neuen Abhängigkeiten oder Logikänderungen. Details:
[docs/KNOWLEDGE_LIBRARY.md](docs/KNOWLEDGE_LIBRARY.md), Parität § 18. Character Engine und Standardfigur bleiben
separat offen.

## Phase 7.2d – Backend-Feinschliff und technischer Abschluss (Draft-PR #64, nicht gemergt, nicht deployt)

- **Vorfall gefunden und behoben** ([Bericht](docs/INCIDENT_2026-12-13_PEKI_RETRY_LOOP.md)):
  - `peki_save_coach_state` meldete einen veralteten Speicherversuch mit SQLSTATE `40001`. PostgREST wiederholte
    das seit dem 9.12. endlos: 2 Verbindungen, etwa 350 zurückgerollte Transaktionen pro Sekunde, rund 95 Millionen
    insgesamt, keine Datenänderung.
  - Hotfix `20261213205420_peki_save_conflict_not_retryable.sql` (nur Code `MP409`), vom Nutzer freigegeben und am
    13.12. angewendet. Danach 0 Rollbacks, die hängenden Verbindungen sind weg, der PEKI-Plan ist unverändert.
  - Ein Regeltest verhindert künftig Fehlercodes der Klasse 40.
- **Cloud-Laden schlanker:**
  - Explizite Spalten; nur `metadata->demo` statt der ganzen `metadata`.
  - Saison-Archivierung nur bei Bedarf statt vor jeder Aktualisierung.
  - Synthetisch gemessen:
    - Start 265.9 → 184.2 KB (−31 %);
    - jede Aktualisierung 12 → 11 Anfragen, eine sequenzielle Stufe weniger, −31 % Bytes;
    - Sitzung 817 → 572 KB.
  - Sitzungsbindung, Datenfrische, EXP und PEKI unverändert.
- **Supabase-Audit, nur lesend** ([Bericht](docs/SUPABASE_AUDIT_7_2D.md)):
  - Kein offenes Sicherheitsproblem.
  - RLS auf allen 25 Tabellen; `anon` ohne Rechte; alle SECURITY-DEFINER-Funktionen mit leerem `search_path`; alle
    Edge Functions mit `verify_jwt`.
  - Performance: 7 Policies ohne `(select auth.uid())`. Vorschlag geprüft, **nicht angewendet**.
  - Schutz vor geleakten Passwörtern nur im Pro-Plan, nicht aktiviert.
  - Die Zuordnung aller 22 Produktionsmigrationen ist dokumentiert und getestet; die Hotfix-Datei trägt die
    Produktionsversion.
- **Angemeldete Produktions-Smoke-Tests** ([Konzept](docs/PRODUCTION_SMOKE_TESTS.md)):
  - Deaktivierte Workflow-Vorlage und Skript. Kein service_role, keine Artefakte.
  - Nach dem Codex-Review zu PR #64 überarbeitet: Request-Wächter mit Standard-Sperre, Saison-Archivierung nur lokal
    beantwortet, Daten-Prüfsumme vorher/nachher; feste Auth-User-ID plus Markierung vor dem Öffnen der App; Logout
    mit Nachweis nach jedem Lauf (auch bei Fehler, Zeitlimit, Abbruch); verbindliche Aktivierungs-Checkliste.
  - Zweites Codex-Review: enge CORS-Preflight-Regel (Playwright beantwortet Preflights zusätzlich selbst im Browser),
    Passwort nur an die fest eingetragene Produktions-Supabase (zeichengenauer Vergleich vor jeder Anfrage, keine
    Redirects), vollständig paginierte Prüfsumme, Tokenrotation im Double.
  - Probelauf Cross-Origin gegen das Double: 15/15, dazu 20 Fehler- und Grenzfälle (21 Tests).
  - **Aktivierung gesperrt**, bis die Checkliste erfüllt und freigegeben ist.
- **Offene P2/P3-Befunde bearbeitet:**
  - Robuste Quelltextprüfung der Request-Bindung (mit Selbsttest).
  - Keine unbehandelten Ablehnungen beim Sitzungswechsel (20 Browsertests prüfen `pageerror`).
  - Sprachkatalog automatisch in der Perf-Messung.
  - Browsertest für schnelle Sprachwechsel.
  - Rest mit Begründung im Backlog: Ladehinweis, 404-Caching, Error-Boundary-Grenzen.
- Fachlich unverändert (EXP, Garmin, OCR, Kamera v3, PEKI); beide PEKI-Schalter an; kein Edge-Deployment; keine
  neue Abhängigkeit; Kamera-Abnahme 6.23 **WAITING**.

### Ausgangslage für Phase 8

- **Technik:**
  - Startpaket 205 KB gzip.
  - Seiten, Kamera, OCR und Sprachkataloge laden bei Bedarf.
  - Sitzungsgebundene Requests, Error Boundaries und schlankes Cloud-Laden.
  - 70+ Browsertests gegen das Double und CI mit Wegwerf-Datenbanken.
  - Migrationshistorie dokumentiert.
- **Design:** Die Referenz CP – Coach Peki (Stitch-Export) liegt unverändert unter
  [docs/design/coach-peki-stitch/](docs/design/coach-peki-stitch/README.md). Die Ansatzpunkte stehen in
  [ARCHITECTURE_BOUNDARIES.md](docs/ARCHITECTURE_BOUNDARIES.md#erweiterungspunkte-für-cp--coach-peki-phase-8x-nicht-umgesetzt).
  Nichts davon ist umgesetzt, und es gab keine Umbenennung.
- **Empfohlener Einstieg (Backlog):**
  - B-2: Smoke-Test aktivieren.
  - B-9: Gesundheitscheck im Rollout.
  - B-1: RLS-Vorschlag mit der nächsten Migration.
  - B-3: PEKI-Planhistorie in eigene Tabelle.
  - B-4: Garmin-Timeline bei Bedarf laden.
  - B-11/B-13: Ladehinweis und Error-Boundary-Grenzen zusammen mit der neuen Shell.

## Phase 7.2c – Performance-Optimierung (gemergt als PR #63, produktiv seit 13.12.2026)

- **Code-Splitting:** Startpaket = Shell + Übersicht + React/Router + supabase-js; Aktivitäten, Avatar, Import/OCR,
  PEKI (inkl. Analyse, Prognose, Wissen), Fortschritt, Einstellungen/Garmin sowie Kamera- und Nasenzähler laden bei
  Bedarf (`lazyRoute`). Navigation hält die aktuelle Seite bis die nächste bereit ist; Deep Links laden ihren Chunk
  parallel zum Start. Ladefehler/veraltete Chunks → eingegrenzter Hinweis mit „Erneut versuchen“/„MYLVL neu laden“.
- **i18n:** de-CH- und en-Katalog als eigene Chunks, nur die gespeicherte Sprache wird geladen (per `modulepreload`
  parallel zum Bundle); Umschalten lädt zuerst und behält bei Fehler die bisherige Sprache. Alle 1’399 Texte identisch.
- **Caching/PWA:** `/assets/*` 1 Jahr `immutable`, fehlende Assets 404 statt HTML; HTML/SW/Manifest weiter `no-cache`.
  Service Worker precacht weiter alles (offline alle Seiten und Sprachen) und wird nach dem ersten Bildschirm registriert.
- **Messung (gleiche Bedingungen, Median aus 7):** Start-JS 356 → 205 KB gzip (−42 %); FCP langsam 2’656 → 1’876 ms
  (−29 %), LCP −30 %; warmer Besuch FCP −28 %; Navigation mit Service Worker unverändert, ohne SW einmalig
  Chunk-Download. Details: [docs/PERFORMANCE_BASELINE.md](docs/PERFORMANCE_BASELINE.md).
- **Tests:** 12 neue Browsertests (`lazy-loading.e2e.mjs`), Quelltextverträge (`codeSplitting.test.mjs`); alle
  bestehenden Tests inkl. Sitzungssicherheit unverändert grün. Coach-Peki-Ladepunkte dokumentiert
  ([docs/ARCHITECTURE_BOUNDARIES.md](docs/ARCHITECTURE_BOUNDARIES.md)), nichts davon umgesetzt.
- Fachlich unverändert (EXP, Garmin, OCR, Kamera, PEKI); keine Migration, keine neue Abhängigkeit, keine
  Edge-Function-Änderung; beide PEKI-Schalter an; Kamera-Abnahme 6.23 WAITING.

## Phase 7.2b – Architektur-Refactoring (gemergt als PR #62, produktiv)

- **Gemeinsame Domäne (P1-6 erledigt):** Fachregeln nach `shared/domain/{activity,exp,camera,peki}` (laufzeitneutral,
  eigene Typprüfung `tsconfig.shared.json` ohne DOM). Edge Functions importieren nicht mehr aus `src/`, `src/` nicht
  mehr aus `supabase/functions/`; Zyklus `gameEngine` aufgelöst; Browser-Persistenz nach `src/state/appData.ts`.
  Architektur-Allowlist leer, Tests erweitert. Struktur und Regeln: [docs/ARCHITECTURE_BOUNDARIES.md](docs/ARCHITECTURE_BOUNDARIES.md).
- **App.tsx zerlegt (P1-3 erledigt):** 2’619 → 160 Zeilen; `src/app` (Shell, Navigation), `src/pages`,
  `src/components`, `src/hooks` (Auth, Cloud-Profil/Sync, Aktivitäten, PWA, Toast), `src/features/*`
  (Kamera, PEKI inkl. `usePekiCoachState`, Import, Garmin, Aktivitäten). Keine neuen Abhängigkeiten.
- **Error Boundaries:** `PageErrorBoundary` um alle Seiten, DE/EN-Hinweis, keine Fehlerdetails in UI oder Konsole.
  Bekannte Grenzen (Shell, Overlays/Kamera, asynchrone Fehler) dokumentiert.
- **Codex-Review P1 behoben – Sitzungsbindung:** `src/state/sessionScope.ts` bindet alle asynchronen Ergebnisse
  (Cloud-Profil, Aktivitäten/Avatar, PEKI) an die aktive Anmeldung; Schreibrequests tragen das Token ihrer eigenen
  Sitzung; Seiten starten je Anmeldung neu. 8 A→B-Browsertests (`session-switch.e2e.mjs`).
- **Zweites Codex-Review (P1 PEKI-Automatik, P2 Garmin, P2 Prognose) behoben:** alle authentifizierten
  Supabase-Aufrufe des Frontends (auch PEKI-Adaptiv inkl. automatischem `evaluate`, Undo, Simulation,
  Prognose-Snapshots, sämtliche Garmin-Aktionen und das Cloud-Laden) tragen den geprüften Token ihrer Sitzung
  (`requestForScope`/`invokeForScope`); ein für A vorbereiteter Request wird nach einem Wechsel nicht gesendet, nie mit
  B's Token. Garmin- und PEKI-Anzeigen gehören schon im ersten Render nach einem Wechsel zur aktiven Sitzung. Quelltest
  gegen ungepinnte Aufrufe; 12 weitere Browsertests (`session-security.e2e.mjs`, 6 Negativtests gegen `d3768a1`).
- **Codex-Review P2 – Edge-Paketierung:** echte Supabase CLI 3.5.0 (`--use-api`) gegen lokalen Capture-Server, in CI,
  nichts wird deployt; alle drei Functions laden `shared/domain` korrekt hoch. Serverseitige Bündelung nach dem Upload
  ist ohne echtes Deployment nicht prüfbar.
- **Tests:** 796 Unit-/Vertragstests (775 bestanden, 21 übersprungen, 0 Fehler), 41 Browser-Verhaltenstests. Keine
  Tests entfernt oder abgeschwächt.
- **Performance/Edge:** Bundle +2.6 KB gzip gegenüber 7.2a, Ladezeiten im Messrauschen; Edge-Bundles gleich gross,
  `peki-adaptive` ohne Browser-Module ([docs/PERFORMANCE_BASELINE.md](docs/PERFORMANCE_BASELINE.md)).
- **Fachlich unverändert:** EXP, Level, Tageslimits, Idempotenz, Garmin, OCR, Kamera V3/Diagnose, PEKI inkl.
  Anpassung/Undo, Auth, PWA, DE/EN, Navigation. Beide PEKI-Schalter unverändert an. Keine Migration, keine
  Produktionsdaten-, Secret- oder Berechtigungsänderung.
- **Designreferenz CP – Coach Peki (Stitch-Export) dauerhaft abgelegt:**
  [docs/design/coach-peki-stitch/](docs/design/coach-peki-stitch/README.md) – Referenz für Phase 8.x, nicht umgesetzt.
  Architektur-Ansatzpunkte für Avatar/Editor, Maskottchen, Begrüssung, Navigation, Benachrichtigungen/Challenges,
  Feed/Leaderboard/Freunde und FAQ: [docs/ARCHITECTURE_BOUNDARIES.md](docs/ARCHITECTURE_BOUNDARIES.md#erweiterungspunkte-für-cp--coach-peki-phase-8x-nicht-umgesetzt).

## Aktueller Produktionsstand (13.12.2026, read-only geprüft)

- **Vercel:** Produktionsdeployment `dpl_7nvqyH8kYtCsZo2gvQrFTQJoapAu` (main `8c6f353`, Phase 7.2c) READY.
- **Supabase:**
  - 22 Migrationen; die letzte ist `20261213205420` (PEKI-Hotfix MP409, 13.12.2026).
  - Rollback-Rate nach dem Hotfix 0.
  - Edge Functions unverändert: award-activity v13, garmin-personal v13, peki-adaptive v5.
- Kamera-Praxisabnahme 6.23: WAITING. Beide PEKI-Schalter an.

## Produktionsstand 12.12.2026 nach Rollout 7.2a (historisch)

- Vercel: Produktionsdeployment `dpl_4zt4wHbUzitwjX4Ca455TaTDfz1p` (main 2c57d26, Node 22, `npm ci`) READY.
- Supabase `mylvl`: ACTIVE_HEALTHY, PostgreSQL 17.11; 21 Migrationen, letzte `20261211232557` (Kamera-v3-Validierung).
- Edge Functions (alle `verify_jwt=true`, ACTIVE): **award-activity v13**, **garmin-personal v13**, **peki-adaptive v5**.
- **Kamera mylvl-pose-v3 ist produktiv** (Migration, Edge Function v13, Frontend). **Praxisabnahme der Kamera: WAITING**
  (reale Diagnoseaufnahmen aller vier Übungen auf dem Gerät stehen aus; synthetische Tests belegen keine Genauigkeit).
- PEKI-Automatik: Serverschalter `PEKI_AUTO_APPLY_ENABLED` seit Phase 6.19 gesetzt; persönliche Automatik in 1/1
  Plänen eingeschaltet; 0 Anpassungsereignisse. Beide Schalter in Phase 7.2a unverändert.
- **Technisches Gesamtaudit Phase 7.1: abgeschlossen** (keine P0; P1-1 bis P1-6, siehe Roadmap).

## Phase 7.2a – Technische Absicherung vor dem Refactoring (gemergt als PR #61, produktiv)

- Reproduzierbare Builds (P1-1): `package-lock.json` versioniert, `npm ci` in CI und Vercel, Node 22 überall
  (`.nvmrc`, `engines`; Vercel-Projekt stand auf 26.x). Details und Abhängigkeits-Diff: [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md).
- Verhaltenstests (P1-5): 28 Playwright-Tests (alle grün, keine `todo`) gegen den echten Produktionsbuild mit In-Memory-Supabase-Double
  (`npm run test:e2e`, CI `browser-behaviour.yml`); Regex-Tests unverändert. Teststrategie, Abdeckung, Lücken:
  [docs/TESTING.md](docs/TESTING.md).
- Architekturgrenzen (Vorbereitung P1-6): vollständiges Inventar (9 Kanten Functions→src, 5 src→`_shared`,
  12 src-Module im `peki-adaptive`-Bundle), CI-Prüfung gegen neue Kanten, Zielstruktur `shared/domain`:
  [docs/ARCHITECTURE_BOUNDARIES.md](docs/ARCHITECTURE_BOUNDARIES.md). Keine Module verschoben.
- Performance-Baseline: [docs/PERFORMANCE_BASELINE.md](docs/PERFORMANCE_BASELINE.md) (initiales JS 352.6 KB gzip,
  FCP 184 ms schnell / 2.64 s langsames Telefon, 4 initiale Requests).
- Abschliessende Fehlerkorrekturen (beide in 7.2a gefundenen Defekte behoben, frühere `todo`-Tests aktiv):
  1. Mobile Navigation: Schlüssel „Home“/„Profile“ in DE („Start“/„Profil“) und EN ergänzt; Navigationslabels als
     `TranslationKey` typisiert (fehlende Übersetzung bricht `tsc`). Kein visuelles Redesign.
  2. PEKI-Adaptiv-Anzeige: Prüfung hängt nicht mehr an Objektidentitäten (aktuelle Props in Refs, neue Prüfung nur bei
     inhaltlicher Änderung); Ergebnis einer laufenden Prüfung wird auch nach einem Neuladen der Aktivitäten angezeigt
     und übernommen; Übernahme nur für denselben Nutzer, dieselbe Planidentität und keine neuere Serverantwort;
     Lade-/Busy-Zustand endet immer (auch bei Fehlern); gleicher Inhalt löst kein zweites `evaluate` aus.
     Serverlogik, Trainingsalgorithmen, Undo, Idempotenz und Planidentität unverändert. 5 Regressionstests.

## Priorisierte Aufräum-Roadmap

1. ~~7.4 – Gemeinsame Domäne (P1-6)~~ und ~~7.5 – App.tsx zerlegen (P1-3)~~: in 7.2b erledigt (Draft-PR).
2. **7.2c – Bundle (P1-2):** routenbasiertes Code-Splitting (PEKI, Import/OCR, Kamera, Progress), i18n-Kataloge je
   Sprache nachladen; Ziel initial < 200 KB gzip.
3. Regex-Tests mit gleichwertigem Verhaltensschutz schrittweise ablösen; `vite-plugin-pwa`/`workbox-build`
   gezielt aktualisieren (3 moderate Build-Zeit-Befunde).
4. Fehlergrenze für Aktivitätsdialog/Kamera-Overlay ergänzen (liegt ausserhalb der Seiten-Boundary).
5. ~~Direkte Supabase-Aufrufe in Komponenten mit Sitzungs-Token versehen~~: im zweiten Codex-Review von 7.2b erledigt.
5. **7.6 – Design-Tokens (P1-4):** Farben/Schriftgrössen als CSS-Variablen; kein Redesign.

## Zukünftige Produktentscheidung (noch nicht umgesetzt)

- Geplante Umbenennung **MYLVL → „CP – Coach Peki“**.
- Redesign und neue Markenidentität erfolgen in einer separaten Phase.
- Bis dahin **keine Umbenennung** in funktionalem Code, URLs, Datenbankobjekten oder App-Konfiguration
  (Manifest, Vercel-/Supabase-Projekte, Storage-Schlüssel bleiben „mylvl“).

## Bekannte Grenzen und offene Abnahmen

- Kamera v3: Praxisabnahme WAITING; v1-Validierung serverseitig bis 25.12.2026, v2 Übergang 14 Tage.
- Browser-Verhaltenstests laufen gegen ein Test-Double; echte Backend-Integration nur in `phase2.integration`
  (EXP/Kamera) und `garmin-ui-smoke` (Garmin). Kein Browser-e2e gegen echte PEKI-SQL-Funktionen.
- Garmin Token-HTTP-500 nicht als gelöst bestätigt (Phase 6.10.4.7 BLOCKED); Garmin-Produktions-Awards nicht ausgeführt.
- Season 01 nicht aktiviert.
- Authentifizierte Android-Abnahme von OCR/Kamera/PWA der aktuellen UI offen.
- Vercel-Build nach Merge von 7.2a lief auf Node 22 mit `npm ci` (geprüft, READY).
- Nach einem Merge von 7.2b: Edge Functions importieren `shared/domain` über `../../../`; ein Function-Deployment
  muss wie bisher aus dem Repository-Wurzelordner erfolgen (in 7.2b kein Function-Deployment).

## Historie

### Produktionscheckpoint 7.12.2026 (historisch)


- GitHub main vor PR #37: 8a1375d053228722ed7aec44fbb25391858739e4, PR #39 (App-weite DE-CH/EN-Lokalisierung) gemergt.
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
4. PEKI Phase 6.10.5 liefert eine quellengebundene Wissensbasis mit 23 eindeutigen Quellen und 17 Claims; die physische Geräteabnahme bleibt nach dem Deployment offen.
5. Authentifizierte Android-Abnahme von OCR/Kamera/PWA und aktueller UI fehlt für diesen Checkpoint.
6. Season 01 ist nicht aktiviert.

## Pull Requests

- PR #37 – Phase 6.10.5: 23 eindeutige Quellen, 17 wissenschaftliche Claims, evidenzbasierte Grenzen, DE/EN-Retrieval und konservative Datenqualitätseinstufung. Das Panel ist an das zentrale Übersetzungssystem angebunden. Planlogik bleibt unverändert; die physische Geräteabnahme ist separat.
- PR #21: eigenständige PEKI-Browser-Smoke-Tests; Empfehlung im Masterplan: gegen aktuelle main-Architektur prüfen/portieren.
- PR #22: alter Garmin-Vorbereitungsstand; bereits durch spätere Garmin-PRs überholt. Keine eigenständige Zusammenführung ohne Vergleich.
- PR #31: älterer PROJECT_STATUS-only Draft; Inhalte durch aktuellen Status/Masterplan ersetzen, nicht mergen.

Weitere Pull-Request-Zustände werden über GitHub nachverfolgt. Die Wissensbasis bleibt beratend und verändert weder Trainingspläne noch EXP.


## Phase 6.22b – Adaptive Kameraerkennung mylvl-pose-v3 (Draft, Branch `claude/phase-6-22b-camera-v3`)

- Automatische Perspektive (frontal/diagonal/seitlich, 2D + MediaPipe-3D, Hysterese) für alle vier Übungen, ein gemeinsamer Zähler; teilweise sichtbare Körper; tolerantere Bewegungsumfänge; Sit-ups/Crunches und Plank (Unterarm/Streckstütz) neu aufgebaut; One-Euro-Glättung; GPU mit CPU-Fallback; privater Diagnose- und Replay-Modus ohne EXP mit lokalem Export nur nach Einwilligung.
- EXP-Regeln, Tageslimits, Idempotenz, 10-%-Grenze und Modell unverändert. Details: [docs/camera-pose-v3.md](docs/camera-pose-v3.md).
- Migration `20261213120000_camera_pose_v3_validation.sql` ist **nur vorbereitet** (v3 neu, v2 erhält 14 Tage Übergang, v1 unverändert bis 25.12.2026). Reihenfolge nach Freigabe: Migration → Edge Function `award-activity` → Merge.
- Codex-Review-Korrekturen (6.22b): Plank-Zeit als stichprobenbasierte Schätzung (±150 ms je geprüftem Frame, Deckelung und Hinweis bei < 3.3 fps); unabhängige Bestätigung bei verdeckten Knien/Ellbogen und gegen Vor-/Zurücktreten; kontrollierter GPU→CPU-Wechsel während der Aufnahme (unüberwachte Zeit ohne Gutschrift, sonst Abbruch ohne EXP); V2/V3-Vergleich nach neu unterstützt / korrekt abgelehnt / Regression getrennt (6 / 9 / 0); gehärteter Replay-Import.
- Offen: Praxisvergleich mit Diagnoseaufnahmen; synthetische Tests belegen keine reale Genauigkeit.

## Phase 6.22a – Kameraerkennung mylvl-pose-v2 (produktiv ausgerollt)

- P0/P1-Korrekturen aus dem Audit 6.21 (Details: [docs/camera-pose-v2.md](docs/camera-pose-v2.md)).
- Ausgerollt: Migration `20261212120000_camera_pose_v2_validation.sql` angewendet, Edge Function aktualisiert, Squash-Merge `bd7bf9f` auf main. Serverseitig gilt v1 bis 25.12.2026 20:33 UTC, v2 unbefristet (bis zur v3-Migration).
- Praxis-Rückmeldung: Liegestütze frontal und Kniebeugen seitlich sehr gut; Sit-ups unzuverlässig, Plank nicht erkannt → Phase 6.22b.

## Phase 6.19 – Kontrollierte Serverfreigabe der PEKI-Automatik (2026-12-11)

- Abnahme Phase 6.18: produktiv abgenommen. Simulation mit angemeldetem Konto ohne Fehlermeldung (20 nutzbare
  Läufe, 7/8 aktive Wochen, Serverfreigabe aus, persönliche Einstellung aus, keine Datenbankänderung angewendet).
- Vorprüfung vor der Aktivierung (alle bestanden):
  - Produktion entspricht Merge `c17c839e` (Vercel `dpl_4GDjnuygKBVzz1FdDfP3rFTLPi4S`, READY).
  - `peki-adaptive` v4 ACTIVE, `verify_jwt=true`.
  - 19 Migrationen (letzte 20261211165035); Funktionsquellen, Owner, Grants und Trigger wie in Phase 6.18 abgenommen;
    Policies, Tabellen- und Funktionsrechte mit unveränderten Prüfsummen.
  - Persönliche Automatik in 0/1 Plänen aktiv; 0 Anpassungsereignisse.
- Serverfreigabe: Secret `PEKI_AUTO_APPLY_ENABLED` gesetzt (Wert `true`, im Supabase-Dashboard eingegeben, nicht
  gelesen). Kein Code-, Migrations- oder Edge-Deployment.
- Nachprüfung: Prüfsummen aller PEKI-, Aktivitäts-, Garmin- und EXP-Tabellen unverändert; 0 Anpassungsereignisse;
  keine Fehler in Supabase-Logs oder Vercel-Laufzeitfehlern.
- Wirkung: Solange `automaticAdaptationEnabled` im Plan aus ist, antwortet `evaluate` mit `user_disabled`, bevor
  Daten gelesen oder geschrieben werden. Persönliche Automatik bleibt aus.
- Nächste Schritte (Nutzer):
  1. In der App den PEKI-Automatikstatus öffnen: Serverfreigabe muss «an» zeigen (bestätigt, dass der Wert greift).
  2. Persönliche Automatik bewusst selbst einschalten; erst dann kann PEKI höchstens eine Anpassung pro Auslösung
     anwenden, jeweils mit Begründung und Rückgängig-Funktion.
  3. Nach der ersten Anpassung prüfen: Ereignis im Verlauf, Plan nachvollziehbar, Rückgängig funktioniert.
- Rückfallebene: Secret `PEKI_AUTO_APPLY_ENABLED` auf einen anderen Wert als `true` setzen oder entfernen
  (ohne Code-Deployment; `evaluate` antwortet dann `disabled`), alternativ persönliche Automatik ausschalten.

## Phase 6.18 – Datenbanksicherheit der adaptiven Automatik (PR #57, produktiv ausgerollt und abgenommen 2026-12-11)

- Migration `20261210120000_peki_adaptation_safety.sql` (in Produktion angewendet, Version 20261211165035):
  - `peki_apply_adaptation` verweigert eine rückgängig gemachte Anpassung (gleiche Einheit, Aktion, Plan) unter jedem
    Schlüssel (`reverted_by_user`). Planidentität: neue, unveränderliche `plan.planId`; ältere Pläne behalten `createdAt`.
  - `peki_read_activity_basis` (SECURITY INVOKER, nur `authenticated`, RLS): liefert Aktivitäten, Garmin-Importe und
    den Fingerabdruck genau dieser Zeilen in einer Abfrage. Die Edge Function analysiert diese Zeilen; das Apply
    berechnet den Fingerabdruck nach der Plansperre neu (`stale` bei Abweichung, auch bei A→B→A).
  - Identische Datenbasis für Analyse und Prüfung; höchstens 1001 Zeilen je Tabelle erreichen die JSON-Aggregation
    (Limit vor der Aggregation, deterministische Reihenfolge); mehr als 1000 Zeilen ist ein Fehler, kein Abschneiden.
  - Trigger `peki_coach_state_guard_plan_identity` (Funktion ohne EXECUTE-Rechte): `planId`/`createdAt` sind auf jedem
    Schreibpfad unveränderlich (Speicher-RPC, direktes UPDATE/Upsert, Abschluss-RPC, Apply/Revert). Änderung nur bei
    ausdrücklicher Neuerstellung: alter Plan unverändert ans Ende der Historie, neue Identität, frischer Plan
    (keine Anpassungen, alle Einheiten geplant ohne Rückmeldung/Verknüpfung). Ältere Pläne ohne `planId` bleiben
    kompatibel; die heute ausgelieferte App (Neuerstellung ohne `planId`) ebenfalls.
- Codex-Review von PR #57 (P1 ABA, P2 Planidentität, P3 Owner, P4 Datenbasis) und Nachreview (P2 Identität
  serverseitig, P3 Limit vor Aggregation) adressiert. Tests: `peki-adaptation-safety-assertions.sql`,
  `peki-adaptation-safety-concurrency.mjs` (parallele Speicherungen/Neuerstellungen), `peki-activity-basis-limit.mjs`
  (auto_explain: Aggregationseingang ≤ 1001 Zeilen bei 5000 Zeilen).
- Rollout-Reihenfolge: Migration → Edge Function (`peki-adaptive` v4, JWT-Prüfung aktiv) → Merge/Vercel;
  `PEKI_AUTO_APPLY_ENABLED` bleibt ungesetzt, persönliche Automatik aus (damaliger Stand; seit Phase 6.19 beide
  aktiviert, siehe Phase 9.4c.2).
- Fachliche Entscheidung (Produktverantwortung, Freigabe des Rollouts): Eine strukturell gültige Plan-Neuerstellung
  mit unverändert archiviertem Vorgänger beginnt eine neue Planidentität und übernimmt die Undo-Sperren des alten
  Plans bewusst nicht. Innerhalb desselben Plans bleiben die Undo-Sperren verbindlich; Identitätsänderungen ausserhalb
  einer solchen Neuerstellung lehnt die Datenbank ab.

## Phase 6.17 – Funktionale Finalisierung von PEKI

- `src/pekiPlanActions.ts`: «Verpasst» nur bis zum heutigen Tag (Europe/Zurich), mit Rückgängig-Funktion;
  verknüpfte oder bewertete Einheiten bleiben unverändert. Jede Planspeicherung prüft die Statusübergänge
  (keine neue zukünftige «Verpasst»-Markierung, keine Beschädigung abgeschlossener Einheiten).
- `src/pekiVolumeCheck.ts`: Hinweis bei deutlich mehr Laufumfang als geplant (bestehende 25-%-Produktheuristik),
  laufende und abgeschlossene Woche getrennt, Rückfrage nach Ermüdung/Beschwerden, keine automatische Planänderung.
- Prognose-Panel: Status unterscheidet «Schätzungen vorhanden» von «keine Prognose»; Legende trennt aktuelle
  Schätzung, Wettkampfprognose und Zielzeit. Modelle unverändert.
- Technische Abnahme der Automatik mit synthetischen Daten: `tests/fixtures/peki-automation-acceptance.sql` (CI)
  und `tests/pekiAutomationAcceptance.test.mjs`. Offene, freigabepflichtige DB-Punkte: erneute Anwendung einer
  rückgängig gemachten Anpassung unter neuem Schlüssel, Aktivitäts-Fingerprint im Apply-RPC, DB-Eindeutigkeit
  für Garmin-Verknüpfungen. `PEKI_AUTO_APPLY_ENABLED` bleibt ungesetzt (damaliger Stand; seit Phase 6.19 aktiviert).

## Phase 6.16 – Intelligente Trainingszuordnung

- Neuer, rein lesender Vorschlag `src/pekiWorkoutMatching.ts`: bestätigte Läufe der letzten 14 Tage (gemeinsame
  Laufauswahl, also ohne ungeklärte oder mögliche Duplikate, inkl. Garmin-Historie ohne EXP) werden geplanten,
  offenen Einheiten im Abstand von ±1 Tag zugeordnet; Distanz/Dauer nur zur Reihenfolge. Mehrere Kandidaten → Auswahl.
- Bestätigung im bestehenden Reflexionsdialog. MYLVL-Aktivitäten weiter über `peki_complete_linked_workout`;
  Garmin-Historie (keine Aktivitätszeile) über den versionsgeprüften Plan-Speicherpfad, nie EXP.
- Rückmeldung: RPE 1–10, Beschwerden, Erholung als Auswahlknöpfe ohne Vorbelegung; Speichern erst nach Wahl aller drei.
- Bestehende adaptive Logik unverändert; verknüpfte Garmin-Läufe mit Rückmeldung werden von ihr berücksichtigt.

## Phase 6.15 – PEKI-Pace bei Trainingseinheiten (Darstellung)

- Tempo steht bei der Einheit in einer eigenen Zeile unter RPE, mit Herkunft: individuell aus Wettkampf-/Testergebnis
  berechnet (Schätzung), von PEKI angepasst, oder beobachtet in verknüpften lockeren bzw. langen Läufen (keine Vorgabe).
- Das neutrale allgemeine Lauftempo erscheint weiterhin nur in der Tempo-Übersicht, nie bei einer Einheit.
- Keine Änderung an Modellen, Schwellen, Plan, Garmin, EXP, OCR, Migrationen oder Secrets.

## Phase 6.14 – PEKI-Datenintegration und adaptive Validierung (Draft, Branch `claude/phase-6-14-peki-data`)

- Basis: main 8e1ca81 (Phase 6.13, produktiv). Kein Merge, kein Vercel- und kein Edge-Function-Deployment, keine Migration.
- A: Gemeinsame Laufklassifizierung `src/pekiRunEligibility.ts` für Analyse, Paces, Adaptionsvorschau, PekiPage und die Edge Function `peki-adaptive`. Vollständige Garmin-Läufe zählen unabhängig von EXP; bestätigte Screenshot↔Garmin-Links gelten als aufgelöste Duplikate (`linkConfirmed`); unaufgelöste Duplikate bleiben ausgeschlossen. Die Edge Function nutzt dieselbe Zeilenabbildung (`activityRow.ts`, `buildActivityTimeline`) und Spaltenliste (inkl. `possible_duplicate_count`, `exp_award_status`) und liest ab Fensterbeginn (Montag − 56 Tage, Europe/Zurich, 2 Tage Puffer). EXP-Validierung und gespeicherte Validierungsstatus unverändert.
- B: Kompakte Trainingshistorie (nutzbar/ausgeschlossen, aktive Wochen, Wochen-km und Laufanzahl, laufende Woche separat, aufklappbare Ausschlussgründe).
- C: Drei Pace-Stufen: RPE → beobachtete Bereiche (IQR, 42 Tage, „keine Vorgabe“; siehe Korrekturen) → bestehendes VDOT-Modell.
- D: Fehlende Prognose-Voraussetzungen je Distanz, Definition Wettkampf-/Testresultat, optionales 5-km-Testprotokoll (nie automatisch im Plan), vorläufige Marathon-Hochrechnung getrennt von der regulären Prognose (nicht gespeichert).
- E: Read-only Aktion `preview` in `peki-adaptive` (`src/pekiSimulation.ts`): gleiche Datenbasis und Entscheidungslogik wie `evaluate`, ohne Service-Role-Client, RPC oder Schreibzugriff; funktioniert bei ausgeschalteter Automatik.
- Automatisierte Checks: npm test, Build, OCR-Browser-Test lokal; synthetische Daten. Physische Geräteabnahme offen.

Korrekturen nach Codex-Review (PR #53):
- CLAUDE.md: keine pauschale Dauerfreigabe mehr; jeder Auftrag legt Berechtigungen fest, Sperren und Review-Befunde gehen vor.
- Beobachtete Pace: Locker-Bereich nur aus mit lockeren Plan-Einheiten verknüpften Läufen ohne harte Rückmeldung; übrige Läufe neutral als „allgemeine Laufpace“ (nie Vorgabe).
- Simulation: Im-Speicher-Simulation, lokale Apply-Guard-Prüfung, Serverfreigabe/Einstellung und Datenbank (`applied: false`) getrennt beschriftet.
- Duplikate: gleiche Quelle oder bereits bestätigte Verknüpfung wird nie zusammengeführt; ungeklärtes ähnliches Screenshot↔Garmin-Paar einmal gezählt und als `possible_same_run` mit Gegenstück im Laufprotokoll ausgewiesen.
- Vorläufige Marathon-Hochrechnung: Umfang = Mittel über alle 8 abgeschlossenen Kalenderwochen, Pausenwochen als 0 km; Datenbasis und Unsicherheit sichtbar. Reguläre Prognose unverändert.

## Phase 6.10.5 – PEKI-Wissensbasis

Das Register enthält 23 eindeutige Quellen und 17 Aussagen mit Evidenzklassen, Evidenzgraden, Grenzen und Quellenverknüpfungen. Die Retrieval-Funktion unterstützt Deutsch und Englisch; Datenpunkte werden deterministisch als trusted, context_only oder unusable bewertet. Das wissenschaftliche Panel verwendet den zentralen de-CH/en-Katalog.

Die Wissensbasis ist informativ: Sie verändert keine gespeicherten Trainingspläne, EXP, Aktivitäten oder Garmin-Daten. Keine LLM-/RAG-Integration und keine individuellen Pace-Vorgaben. Die manuelle Android-/iOS-Geräteabnahme erfolgt nach dem Deployment.


## Phase 6.10.6–6.10.7 – PEKI-Kurskorrektur (Draft)

Die Produktvision wurde korrigiert: PEKI ist ein wissenschaftlich fundierter, deterministischer und adaptiver Laufcoach, kein interaktiver KI-Chatbot. Die sichtbare Chat-Vorschau und chatbot-spezifischer, nicht produktiv genutzter Funktionscode werden in einem separaten Draft-PR entfernt. Die wiederverwendbare Wissensbasis, das Quellenregister, Retrieval und die Datenqualitätsbewertung bleiben erhalten. Es werden keine externen KI-Dienste oder Trainingsdatenübertragungen eingeführt.

Phase 6.10.7 ergänzt eine read-only, reproduzierbare Trainingsübersicht auf Basis der vorhandenen Aktivitäten und des gespeicherten PEKI-Plans. Sie vergleicht nur ausreichend bestätigte Läufe; bei wenigen Vergleichsdaten, unvollständigen oder unplausiblen Werten wird die Aussage eingeschränkt oder ausgelassen. Berücksichtigt werden abgeschlossene Wochen, Umfang, ähnliche Läufe, Long Runs, verfügbare Herzfrequenz, Planstatus, gespeichertes RPE-/Schmerz-/Erholungsfeedback sowie geplante und erfasste weitere Sporteinheiten. Weitere Sportarten werden nicht in Laufkilometer oder eine vermeintlich vergleichbare Belastung umgerechnet.

Die Analyse verweist auf bestehende wissenschaftliche Claims und Quellen. Sie diagnostiziert nichts, schätzt keine VO₂max, Ermüdung, Verletzung oder Wettkampfleistung, gibt keine individuellen Trainingstempi vor und verändert keine gespeicherten Trainingspläne, Aktivitäten oder EXP. Die acht abgeschlossenen Analysewochen verwenden Europe/Zurich. Dieser Arbeitsstand ist noch nicht produktiv; CI, Preview und Merge-/Deploymentstatus folgen nach dem Draft-PR.


## Phase 6.10.8 – Individuelle Trainingspaces (Draft)

Auf separatem Branch ab main `702519f5fd3d0024358ee79828aa593f9b45e022` wird eine deterministische, read-only Pace-Empfehlung vorbereitet. Der Benchmark muss selbst eingetragen, datiert, plausibel und höchstens 60 Tage alt sein; zusätzlich braucht es mindestens vier bestätigte Läufe über drei Wochen im Sechswochenfenster und einen Lauf innerhalb der letzten 21 Tage. Widersprüche beim aktuellen Wochenumfang oder jüngste Schmerz-/starke Ermüdungsrückmeldungen schalten auf Sprechtest/RPE ohne Pace-Zahlen zurück.

Die angezeigten Bereiche sind Modellschätzungen, keine gemessenen Schwellen oder VO₂max-Zonen. Fehlende Wearable-Daten sind neutral. Zielpace ersetzt keine aktuelle Leistungsfähigkeit. Es gibt keine automatische Anpassung gespeicherter Pläne. Der neue Evidenzeintrag ergänzt den Katalog auf 24 Quellen bei weiterhin 17 Claims. CI, Preview und Produktionsstatus sind vor Abschluss noch zu verifizieren; dies ist nicht produktiv.


## Phase 6.10.9 – Adaptive training preview (Draft, not production)

A separate branch based on PR #42 head `38f5921cd0fd102ba4abfd9da043a4323db0ada0` adds a deterministic, bilingual preview using the existing trusted run analysis, pace model, saved plan, feedback and sport context. It can suggest future-session changes or explain no change / insufficient data; it never writes a saved plan and never targets completed sessions. Pain and repeated high effort take priority. Missed load is not caught up. Missing optional wearables remain neutral. Versioned preview keys and an adjustment-history draft prepare a future reviewed apply flow, but do not provide durable exactly-once application.

No migration, production data change, EXP, Garmin, Auth, plan persistence, or external service is introduced. The Vercel config disables automatic deployments on development branches and keeps main enabled; do not try previews while the Hobby deployment limit remains active. After implementation and GitHub CI complete, the exact branch can be enabled for one final Preview after the limit releases. A merge and production deployment are not included in this draft work.


## Phase 6.10.9 – PEKI cold start / profile onboarding (Draft)

A separate draft branch based on PR #43 extends the existing profile JSON with optional weight and birth date (height remains optional) and expands the current three-step PEKI builder with optional dated 5 km, 10 km, half-marathon and marathon results, current weekly load, longest recent run, easy pace, other sports and limitations. Self-reported race bests and training tests are kept distinct. No body measurement is used to predict pace, performance or injury risk.

New beginners with no reliable running history receive short time-based run-walk sessions, no invented weekly kilometres or pace zones. Confirmed, current MYLVL runs replace questionnaire load only after at least four valid runs across three distinct weeks; stale, duplicate, unconfirmed or incomplete activity rows are excluded. Older JSON profiles remain readable. No database migration is expected; no plan is automatically changed. GitHub CI is pending; Vercel Preview is intentionally not triggered during development while the Hobby deployment limit applies.


## Phase 6.10.9.1 – PEKI automatic adaptation (Draft)

A separate Draft branch based on PR #44 adds a default-off adaptive apply path. It reuses the existing deterministic preview rules and recomputes decisions server-side behind JWT/owner checks. Plan preference and server flag are separate gates. Writes are atomic, scoped to one future planned workout, compare-and-swap protected, idempotent and auditable. A user can undo only if the complete state is unchanged and the workout is still planned/future.

Reviews run on PEKI open, observed activity/sport or workout-feedback changes, and every six hours while the PEKI screen remains open. No background scheduler exists; closed-app reviews wait until a later foreground trigger. Time-based run-walk plans remain distance-free. Missing watch/health data is neutral. The migration and function are only in the Draft branch; production remains unchanged and the server flag stays off. PRs #42–#44 remain open and unchanged.



- Blocker B1 (Dezember 2026) behoben: `peki-adaptive` las `activities` und `peki_coach_state` mit der Service-Rolle, die dort produktiv kein SELECT hat; Lesefehler wurden als „kein Plan“/„nicht aktiviert“ verschluckt. Jetzt liest die Funktion ausschliesslich mit dem verifizierten JWT des Aufrufers (bestehende Owner-RLS und `authenticated`-Grants); die Service-Rolle ruft nur noch `peki_apply_adaptation`/`peki_revert_adaptation` auf. Keine neue Migration, keine neuen Rechte. Lesefehler liefern 503. Logik in `supabase/functions/peki-adaptive/handler.ts`; Tests: `tests/pekiAdaptiveHandler.test.mjs`, `tests/fixtures/peki-adaptive-read-path-assertions.sql` (produktionsgleiche Rechte, eigener CI-Schritt).
- Garmin, lesend eingeordnet am 9.12.2026: letzter erfolgreicher Sync 8.12.2026 18:58 UTC, kein gespeicherter Fehlercode, 22 Importe. Der frühere Eintrag `garmin_token_unavailable` ist damit überholt.

## Phase 6.10.11 – Wissenschaftliche Gesamtvalidierung (Draft)

- Separater Branch basiert auf dem unveränderten PR #47-Head d28de9dd62671e0fe59e6e0edd8372d2b697ea0b; PR #42–#47 bleiben unverändert.
- Quellcode-Review deckt Wissensbasis, Planer, Pace-, Analyse-, Adaptions- und Race-Forecast-Engine ab. Die bestehende Wissensbasis zählt 24 Quellen und 17 Claims; Volltextprüfung wird nicht behauptet.
- Ein nachgewiesener P1-Randfall im Long-Run-Planer wurde eingegrenzt; gezielte Regression und 12×24-Wochen-Szenariotest sind hinzugefügt. GitHub Actions Run #300 (Commit `ea754e85db80ba9292036c51a366f190d10bb1a0`) bestand: 293 Tests, 278 bestanden, 0 fehlgeschlagen, 15 übersprungen; Deno-Check, Build, isolierte Migration/RLS/Security-Assertions sowie Parallelitäts- und Idempotenztests erfolgreich.
- Kein Merge, Preview/Produktionsdeployment, Migration, Edge-Deploy, Garmin-Aufruf, EXP-/Produktionsdatenänderung oder Phase 6.11.
- Physische authentifizierte Geräteabnahme bleibt nach einer späteren genehmigten Bereitstellung offen.
- Vollständige Evidenz- und Risikoübersicht: docs/PEKI_SCIENTIFIC_VALIDATION.md.


## Phase 6.12.1 – App-spezifische Screenshot-OCR (Draft)

- Separate Umsetzung auf Branch `codex/phase-6-12-1-screenshot-ocr`, basierend auf PR #48; PRs #42–#48 bleiben unverändert.
- Verfeinerung des vorhandenen lokalen Tesseract-OCR-Parsers für Garmin Connect, Strava, Runna und Apple Fitness/Health; unbekannte Layouts bleiben manuell prüfbar.
- Dauerart und exakte erkannte Sekunden, Aktivitätszeit, aktive/gesamte Kalorien, Höhenmeter, Leistung, Kadenz und Runna-Workouttyp werden getrennt gehalten. Fehlende Messwerte bleiben leer; sichtbare Pace wird nicht überschrieben. Ergänzende Werte werden im vorhandenen editierbaren Notizfeld mit Herkunftshinweisen bewahrt; die bestehende gespeicherte Dauer-/EXP-Logik wird nicht verändert.
- Tests verwenden synthetische OCR-Text-/Layout-Fixtures, keine echten Bilddateien. Pixelgenaue OCR der gelieferten Screenshots sowie die Geräteabnahme stehen aus.
- Keine Screenshots ins Repository, kein externer OCR-Dienst, keine Migration, keine Produktionseinwirkung und kein Deployment.

## Unabhängige OCR-Überarbeitung (Draft, Branch `claude/ocr-independent-review`)

- Separate Alternative zu `codex/phase-6-12-1-screenshot-ocr`, basierend auf Commit `dccb5a6`; der Codex-Branch bleibt unverändert. Vercel-Deployments für diesen Branch sind in `vercel.json` deaktiviert.
- Weiterhin lokales Tesseract.js im Browser (keine Cloud, keine Kosten), jetzt mit Wort-/Zeichenboxen (in v6 waren `data.words` ohne `blocks:true` leer, die räumliche Zuordnung lief daher nie), kleineren `4.0.0_best_int`-Sprachdaten (~4,3 statt ~18 MB) und zwei Lesedurchgängen (Farbe/Kontrastkarte).
- Neues geometrisches Layoutmodul `src/screenshotOcrLayout.ts`: Labelvokabular DE/EN, Wertzellen aus Zeichenboxen, eindeutige Label-Wert-Zuordnung (oben/unten/rechts), Fusion mehrerer Lesungen, rechnerischer Abgleich Distanz × Pace = Dauer. Unsichere oder widersprüchliche EXP-relevante Werte werden markiert oder leer gelassen.
- Automatisiert geprüft (Sandbox, Desktop-Chromium, echte OCR): 5 private Original-Screenshots 76/76, 0 unerwartete Felder, 0 technische Fehler; Varianten 720/1290/1440 px und Hell-Invertierung 76/76, JPEG-Qualität 35 74/76, oben beschnitten 75/76 (fehlend, nie falsch). Synthetische Suite (`tests/ocr-real/`) mit 24 Szenarien 264/264 und unbekanntem Seed (32 Szenarien) 350/352, 0 falsche Werte, alle Widersprüche markiert. `npm test` 345 Tests, 330 bestanden, 0 fehlgeschlagen, 15 übersprungen (lokale Supabase-Integration); Build erfolgreich.
- Simuliert, keine Geräteabnahme: Laufzeit auf echten Android-/iOS-Geräten, Netzwerkdownload der Sprachdaten auf Mobilgeräten und weitere App-Layouts stehen aus.
- Kein Merge, kein Deployment, keine Migration, keine Produktionsdaten, keine EXP-Gutschrift, kein Garmin-Aufruf; keine Screenshots oder OCR-Rohdaten im Repository.

## Phase 6.12 – OCR-Konsolidierung (Draft, Branch `claude/ocr-consolidation`)

- Ein einziger OCR-Kandidat: baut auf dem aktuellen Codex-Stand `0949462` (PR #49) auf und übernimmt die Architektur aus `claude/ocr-independent-review` (PR #50). Die Codex-Branches und PR #49/#50 bleiben unverändert; Vercel-Deployments sind für alle drei OCR-Branches in `vercel.json` deaktiviert.
- Von den 10 späteren Codex-Commits übernommen: die Regeln zur Kalorienbasis (keine Basis, wenn beide Kalorienlabels sichtbar sind; kein „unspecified“, wenn irgendein explizites Label sichtbar ist; Labels über Zeilenumbrüche). Sie gelten jetzt im Textparser und in der Layout-Fusion. Die Begrenzung zu breiter Labelboxen ist durch die geometrische Engine abgedeckt; ihr Test wurde portiert.
- Kopfzeile: Datum, Start-/Endzeit, Aktivitätstyp, Trainingskategorie und Quell-App werden über beide OCR-Durchläufe konservativ zusammengeführt. Übereinstimmende Werte werden übernommen. Widersprüche werden als unsicher markiert und mit einer Warnung angezeigt. Ein explizites Jahr gewinnt nur bei gleichem Tag und Monat.
- Neue Pflichtbestätigung im Import: Sind EXP-relevante Felder unsicher (Typ, Datum, Zeit, Dauer, Distanz, Schritte, Kalorien), lässt sich erst speichern, nachdem bestätigt wurde, dass sie mit dem Screenshot verglichen wurden. Manuelle Eingabe ist davon ausgenommen. Die serverseitige EXP-Logik ist unverändert.
- Höhenmeter ohne lesbare Einheit werden nicht mehr als Meter angenommen, sondern leer gelassen und markiert. ft wird in m umgerechnet; teilweise lesbare Einheiten bleiben markiert.
- Mobil:
  - Die OCR-Durchläufe laufen strikt nacheinander. Es existiert jeweils nur ein Canvas; Bild, Canvas und Worker (mit WASM) werden auch bei Fehler oder Abbruch freigegeben.
  - Bilder über 40 MP werden vor jeder Canvas-Allokation abgelehnt.
  - Es gibt einen Knopf „Erkennung abbrechen“.
- CDN/offline:
  - Zeitlimits für Bibliothek, Engine und Durchlauf.
  - Ein fehlgeschlagener Bibliotheksimport wird nicht gemerkt; der nächste Versuch nutzt eine frische URL.
  - Klare Fehlermeldungen mit dem Hinweis auf manuelle Eingabe.
  - Der PWA-Service-Worker cacht die versionierten jsDelivr-Dateien (CacheFirst, max. 12 Einträge).
  - Self-Hosting wurde bewertet und vorerst nicht umgesetzt (ca. 15 MB zusätzliche Assets pro Deployment).
- Tests:
  - Neu sind `tests/screenshotOcrConsolidation.test.mjs` (Kopfzeilenkonflikte, Einheiten, Kalorienbasis) und `tests/screenshotOcrRuntime.test.mjs` (CDN-Ausfall, Timeout, Retry, Abbruch, Speicherfreigabe).
  - Echte Browser-OCR auf den 5 privaten Originalen: 76/76, 0 unerwartete Felder, 0 technische Fehler.
- Simuliert, keine Geräteabnahme: Speicherverhalten und Offline-Cache auf echten iOS-/Android-Geräten stehen aus.
- Korrekturen nach Codex-Review (P1/P2): Die Pflichtbestätigung ist an einen Fingerabdruck der geprüften Werte und an den OCR-Lauf gebunden (`src/importReview.ts`). Jede Änderung an Typ, Datum, Zeit, Dauer, Distanz, Kalorien, Schritten oder Schrittquelle hebt sie auf; neues Bild oder neuer OCR-Lauf ebenso. Der Browser-Test `tests/importReviewUi.test.mjs` bedient die echte Importmaske (übersprungen ohne Playwright). `setParameters` hat ein Zeitlimit, `terminate` blockiert die Oberfläche nicht. Übergrosse Bilder werden schon anhand des Dateikopfs (PNG/JPEG/WebP) abgelehnt, bevor sie dekodiert werden.
- Korrektur nach Smartphone-Abnahme: Bei langen deutschen Apple-Fitness-Titeln verdeckt der Zurück-Button den ersten Buchstaben („Laufen outdoor“ wird als „…aufen outdoor“ gelesen). Ein fehlender oder falsch gelesener erster Buchstabe wird jetzt nur direkt vor „outdoor/indoor/im Freien/drinnen“ akzeptiert (Laufen, Gehen, Radfahren). Der so erkannte Typ gilt nur als sicher, wenn Pace und Kadenz dazu passen; sonst bleibt die Pflichtbestätigung aktiv. Distanz oder Pace allein ergeben nie „Laufen“. Tests: `tests/screenshotOcrActivityType.test.mjs`.
- Kein Merge, kein Deployment, keine Migration, keine Produktionsdaten, keine EXP-Gutschrift; keine Screenshots oder OCR-Rohdaten im Repository.
