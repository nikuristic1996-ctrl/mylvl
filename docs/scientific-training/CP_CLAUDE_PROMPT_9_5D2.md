# Claude Code – Auftrag Phase 9.5d.2
## Coach Peki Scientific Training Engine – Foundation, Planner und Adaptive Preview

Du bist der ausführende Entwickler im Repository nikuristic1996-ctrl/mylvl. Arbeite auf Deutsch (de-CH) und implementiere die zuvor erarbeitete fachliche Spezifikation in kleinen überprüfbaren Schritten.

### Verbindliche Inputs
Lies ALLE sechs beigefügten Markdown-Dokumente vollständig:
- CP_SCIENTIFIC_FRAMEWORK_S1.md — Prüfung 25 vorhandener Quellen, 17 Claims, Metadaten.
- CP_SCIENTIFIC_FRAMEWORK_S2.md — vertiefte Recherche, R01–R20.
- CP_SCIENTIFIC_FRAMEWORK_S3.md — Training Rulebook TR-01–20.
- CP_SCIENTIFIC_FRAMEWORK_S4.md — Workout Library W01–24, Dosis, Phasen.
- CP_SCIENTIFIC_FRAMEWORK_S5.md — AD-01–20, Datenlogik, 44 Akzeptanzfälle.
- CP_SCIENTIFIC_FRAMEWORK_S6.md — aktueller Repository-Abgleich, entscheidende technische Präzisierungen C01–C12, Implementierung, Gates, Testkatalog.

Wenn Dateien fehlen, STOP und verlange genau diese Dateien. Die S6-Präzisierungen haben bei benannten Integrationskonflikten Vorrang; S1–S5 bleiben die fachliche Detailgrundlage. Ungeklärte/konfligierende fachliche Regeln nicht selbst als Produktionsdefault auslegen. Konzeptionell abgeschlossen bedeutet nicht medizinisch oder produktiv freigegeben.

### Verbindlicher Projektstand
- Draft-PR #69, beim S6-Audit Head 63bacb453f24ce52dea18c86873b541e6ef272a7.
- Engine 1.1.0, Wissensbasis 1.2.0, Adaption-Regelversion 6.10.9.2 am geprüften Stand.
- Lies AGENTS-/CLAUDE-Anweisungen, PROJECT_STATUS.md, docs/MYLVL_MASTER_PLAN.md, docs/PEKI_TRAINING_AUDIT_9_5D1.md, PEKI-Doku, UI/UX-Audit und Designsystem.
- Prüfe den tatsächlichen PR-Head, Draft-Status, Base, CI, Worktree und zulässigen Branch. Bei verändertem Head: Diff und Konflikte bewerten, Nachfrage wenn unklar. Niemals fremde Änderungen überschreiben.
- 9.5a–d ist im Draft-PR; 9.5d.1 ist die Analyse. 9.5e–h folgen nach der Engine-Korrektur. Phase 10, Kamera-Abnahme 6.23 und Garmin-Auto-EXP-Praxisabnahme bleiben WAITING.
- Bestehende PEKI-Automatik ist laut Projektstatus seit 6.19 produktiv aktiviert; tatsächliche Secrets nicht lesen/ändern. Neue wissenschaftliche Policy default OFF; altes Opt-in niemals übernehmen.

### Harte Grenzen
- Kein Merge, kein Ready-for-review, kein Deployment (Vercel, Supabase Edge, DB), keine Secrets, keine Produktionsabfragen/Produktionsdaten, kein Force-Push, kein Umschreiben von Commit-Autoren, keine neuen kostenpflichtigen Dienste.
- Keine Änderung an EXP, Level, Garmin-Sync/Import/Buchungen, OCR, Kamera, Duplikat-Buchungslogik, Leaderboards, Challenges, Admin Panel, Arcade.
- Keine neue Datenbankmigration und keine neue serverseitige produktive Apply-/Write-Route ohne separate Freigabe. Auch falls bestehende RPCs ausreichen könnten, erst Sicherheitsnachweis und ausdrückliche Freigabe für neue Writes.
- Keine neuen klinischen Empfehlungen oder automatisierte Reha; clinicalSafetyCopy UNAPPROVED, releaseApproval FALSE, newPolicyAutoApply FALSE. Alle numerischen H-Defaults als Kandidaten versionieren. Tests dürfen explizite TEST_ONLY-Konfiguration aktivieren, die im Produktionspfad nicht nutzbar ist.
- Vorhandene PEKI-Policy und Legacy-Daten/Reader möglichst unverändert. Sicherheitslücken dokumentieren; neue wissenschaftliche Planversion darf niemals mit Legacy-Auto interpretiert oder still aktualisiert werden. Wenn ein Mischversions-Problem nicht isolierbar ist, neue Nutzung vollständig deaktivieren und STOP.
- Keine Abnahme-/Testbehauptung ohne reproduzierbaren Beleg. Keine Abschwächung bestehender Tests, keine Skips als Lösung, keine willkürliche Engine-Versionserhöhung nur um Charakterisierungstests zu deaktivieren.

### Paket A — Preflight, Quellen und gemeinsame Grundlagen
1. Inventar aller Reader/Writer, persistierten Status-/Workout-Typen, DB-Guards/RLS, SessionScope, Undo, peki-adaptive Handler, Trigger, ActivityTimeline, Garmin eligibility, Planverknüpfungen, bestehende Tests. Vergleiche S6 §2 mit dem tatsächlichen Code. Prüfe explizit alle Pfade, die Planidentität oder Historie verändern. Erstelle docs/PEKI_SCIENTIFIC_IMPLEMENTATION_9_5D2.md inkl. Mapping S1–S6 und offene Freigaben.
2. Lege die sechs wissenschaftlichen Dokumente in einem sinnvollen konsistenten Repo-Dokuordner ab (z.B. docs/scientific-training/), sofern sie verfügbar sind; keine Produktions-/personenbezogenen Daten. Quelle- und Claim-IDs stabil halten. Korrigiere S1-Metadaten nach dort dokumentierten Nachweisen, füge E/K/H und neue Quellenbezüge ohne doppelte Evidenzzählung hinzu.
3. Implementiere pure gemeinsame Daten-/Konfig-/Safety-Funktionen in shared/domain/peki, additive versionierte Typen, Legacy-Kompatibilität. Datenbasis getrennt nach Volume/Pace/Readiness; beobachtete Läufe und bestätigte Selbstangabe, keine dauerhafte Sperre durch optionales Wochenfeld; W7/W28/L30 exakt nach S6 C01; aktuelle verträgliche Historie, Duplikate, unknown vs 0, Europe/Zurich und DST.
4. Safety nach TR-01 und AD-06–08: strengstes Signal gewinnt, keine automatische medizinische Freigabe, keine Wearable-Übersteuerung. Nur in Test-/deaktiviertem Wissenschaftspfad bis Fachreview. Keine produktive Änderung alter Automatik.

### Paket B — Workout Library, Kalender, Planer
1. 24 Templates W01–24 aus S4 mit versionierten Parametern, vollständiger Segmentstruktur inkl. WU/CD/Pausen, Dauer/Distanz/Arbeitszeit, RPE, Lastklasse, Phasen, Ziel, Progression/Fallback, wissenschaftliche Herkunft und H-Kennung. W21-X als Variante. Validierung der Rechenbeispiele S6 §5; keine Produktionsdefaults.
2. Unterstütze easy/recovery/walk-run/long easy/strides/threshold/interval/race-pace/progression/rest/race. Legacy-Kind und Stringfelder für kompatible Reader erhalten oder Migration explizit vorschlagen (nicht ausführen). Kein Rennen als Trainingsmaximum. Unbekannte Distanz nicht als 0 summieren.
3. Nutze Pace-Engine sinnvoll, RPE/Anstrengung primär. Kein Wunschziel als Trainingspace, keine erfundenen präzisen Werte bei fehlendem Benchmark. Zielarten 5/10/HM/M und flexible Phasen mit Taper. Fernplan ausdrücklich provisorisch; konkrete nahe Empfehlungen erneut gates. Keine Optimierung auf Anzahl harter Workouts.
4. S4-Caps und S6 C01–C12 strikt gemeinsam anwenden: Zeit UND Distanz, L30-Warnung separat, Wochenbudget tatsächliche plus geplante Last ohne Doppeltzählung, keine automatische Dosissteigerung, keine gleichzeitige Mehrfachprogression, kein Aufzinsungsplan aus prognostizierter Verträglichkeit. Neueinführung bei etablierter Basis kontrolliert möglich; 2 tatsächliche verträgliche Ausführungen für Erweiterung. Bei 49.1-km-Auditfall darf eine solche Trainingseinheit niemals auftreten.
5. Kalenderregeln Fussball/Kraft/andere Sportarten: gleich-/benachbarte harte Tage inkl. Sonntag/Montag, feste Termine nicht überschreiben, keine Sport-km-Konversion, keine Nachholeinheiten. Unlösbare Konflikte erklären und reduzieren/auslassen, bei medizinischem Gate keine Trainingsaufforderung.

### Paket C — Adaptive Preview, Historie, UI
1. S5 AD-01–20: tatsächliche vs geplante Aktivität, Coverage/Revision, Bereitschaft, Rückmeldung, Toleranz und Reaktionsmatrix. Bestehenden Timeline-/Linkmechanismus respektieren, keine neue EXP-Buchung; keine erzwungene Verknüpfung aufgrund von Durchschnittspace. Partial/unknown mit kompatiblem Zusatzvertrag. Technischen Event-/Datenvertrag dokumentieren, fehlende Daten nicht erfinden.
2. Pure Planupgrade- und Diff-Funktionen, explizit zukünftige offene unverknüpfte Einheiten (ab morgen; heute nur Safety-Overlay). Unveränderte IDs, planId, createdAt, completed/missed/linked/feedback/archive/history/adjustments und alte Undo-Sperren. Tests beweisen Gleichheit. Keine produktive Mutation.
3. Minimaler kompatibler UI-/Test-Prototyp für „Trainingsplan aktualisieren“, Diff, Reason-Codes und strukturierte Workouts; nur deaktiviert/Testbereich, kein falsch aktiver Button/Apply. Kein komplettes CP-Redesign in 9.5d.2. DE/EN, Schweizer Formate, Mint EXP, Coral CTA, bestehende CP-Komponenten, Header ohne Streak/Glocke, Garmin im Menü ohne Sync-Button. Home-CTA/Deep-Link bleibt kompatibel; Safety-Gates und unknown/provisional korrekt in neuer Ansicht. Keine individuelle medizinische Texte als live freigegeben ausgeben.
4. Bestehende PEKI-Automatik unverändert, neuer Vorschlagsmodus getrennt. Neue Automatik deaktiviert. Kein alter Opt-in als Zustimmung zu neuen Templates oder Versionupgrade.

### Paket D — Server-Apply Architekturreview (DOKUMENTATION, STOP)
- Entwirf den sicheren autorisierten, atomaren Preview/Apply-Pfad nach S6 §6. Beurteile konkret peki_save_coach_state, peki_read_activity_basis, peki_apply_adaptation, peki_complete_linked_workout und peki_revert_adaptation; immutable planId/createdAt, Owner-RLS, CAS, Fingerprints, Idempotenz, Replay/Manipulation, Zeit-/Policy-/Input-Revision, konkurrierende Aktivitäten und Updates.
- Kläre, wo zusätzliche Schema-/SQL-Guards, RPC-/Edge-Änderungen und Kompatibilität benötigt werden. Lege ein Migrations-/API-Konzept als Markdown vor, nicht eine auszuführende SQL-Migration. Zeige Alt-/Neu-Client × Edge × State × Auto an/aus und sicheren Rollback. Keine neuen produktiven Schreibpfade im aktuellen Auftrag.
- Explizite Entscheidungsliste: welche H-Werte/medizinische Texte fachlich bestätigt werden müssen, welche technischen Entscheidungen auf PO-/Security-/Migrationsfreigabe warten. STOP mit konkretem nächsten Freigabeauftrag. Kein Merge/Deployment. Die Pakete E/F in S6 sind nicht freigegeben.

### Tests (verbindlich vor Abschluss A–C)
- Bestehende 1.1.0-Audit- und Regressionstests nicht unterdrücken; die sieben Szenarien neu kontrastieren (S6 §7.1). S1–S5 Traceability und 44 A-T-Fälle plus 20 TR/20 AD und alle Templates/Varianten. Für noch nicht implementierte serverseitige Apply-Fälle explizit „WAITING – Paket D/E“, niemals als bestanden ausgeben. Pure Sicherheitsdiff, stale-/CAS-Design und Legacy-Isolation bereits testen, soweit ohne neue produktive Writes möglich.
- Mindestens die 400 synthetischen Kombinationen aus S6 §7.2 als reproduzierbare pure Testmatrix, klare Seed-/Clock-Injektion, valide und ungültige Profile, near/future stages. Langzeit-Fälle mit neuen tatsächlichen synthetischen Aktivitäten/Feedback (kein Plan als Ist). Keine wissenschaftliche Wirksamkeit behaupten aus Simulationen.
- Neue Regressionen: Feld leer + belegte E-Basis + normales Feedback ermöglicht passenden ersten Qualitätskandidaten, aber nicht automatisch; fatigue/pain/unknown behindert Freigabe, Hard-Day-Fussball, 49.1-km-Auditfall, keine Nachhol- oder Mehrfachsteigerung; bestehende Pläne bleiben exakt geschützt. Positive/negative boundary cases.
- Tests: Typecheck, Unit, Build, vorhandene Supabase-Integration (CI synthetisch), Deno/Edge, Browser-/Playwright, Performance, Screenshot-Audit DE/EN. Testzeiten deterministisch Europe/Zurich. Prüfe konkrete Befunde, keine vorschnelle „Flake“-Markierung. Nur lokal/CI-Synthetik, keine Produktionsdaten.
- CI vollständig dokumentieren auf dem tatsächlichen Head; wenn Limit/Toolfehler: teilweise fertig, mit konkretem Rest. Screenshot-Vergleich für neue Vorschau nur synthetisch. Kein Aufruf eines Production-Deploy-Workflows.

### Arbeitsweise und Ergebnisbericht
Nach jedem Paket kurzer Zwischenstand: Dateien, Tests, verbleibende Risiken; separate nachvollziehbare Commits, gleiche Draft-PR #69 nach Head-Prüfung. Keine Force-Pushes. Falls Kontext/Kapazität endet: speichere nachvollziehbaren Status und setze beim nächsten Mal fort, niemals Gate überspringen.

Abschlussbericht auf Deutsch:
1. aktuelle PR/Head, Baseline/Versionen, Scope und was nicht geändert wurde;
2. Übersicht Audit B1–B12, S1–S6/R/TR/W/AD-Traceability und Abweichungen;
3. Plan-/Template-Beispiele für 5/10/HM/M, inklusive PO-synthetischem Profil und Fussball; Vorher/Nachher und konkrete Reasons, keine individuellen Sicherheits- oder Erfolgsgarantien;
4. alle tatsächlichen Testcounts, Simulationsergebnisse, fehlende und übersprungene Tests, CI/Performance/Layout;
5. Bestandplan-/Safety-/Server-Write-/Migrations-Review, genaue nächste Freigabeentscheidung, noch nicht freigegebene H- und medizinische Parameter;
6. ausdrücklich: neue Policy bleibt OFF, kein Merge/Deployment/Produktionsänderung, Phase 9.5e–h noch ausstehend, Phase 10 WAITING.

Beginne mit Paket A, arbeite A–C ab, erstelle Paket D als Entwurf und STOP vor neuem Write-Pfad. Phase 9.5d.2 ist erst nach späterer separater Sicherheits- und PO-Freigabe vollständig implementiert. Kennzeichne aktuell als Teilabschnitt, nicht als produktiv fertig.
