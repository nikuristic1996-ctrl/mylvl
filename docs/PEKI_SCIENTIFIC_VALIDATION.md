# PEKI – Wissenschaftliche Gesamtvalidierung (Phase 6.10.11)

**Prüfstand:** separater Draft-PR auf Basis von PR #47.  
**Zweck:** technische und wissenschaftliche Plausibilitätsprüfung der vorhandenen PEKI-Wissensbasis und deterministischen Engines. Diese Prüfung ist keine klinische Validierung und ersetzt weder Coaching- noch medizinische Beurteilung.

## Befundübersicht

- Das Register am Ausgangsstand enthält **24 Quellen und 17 Claims**. Der 24. Eintrag wurde mit der Pace-Engine ergänzt; es werden keine Quellen künstlich vervielfacht. Die bestehende Quelleninventur dokumentiert 23 geprüfte PubMed-Datensätze mit Abstract und einen bibliografisch geprüften Riegel-Eintrag ohne Abstract. Kein Eintrag wird als vollständig gelesener Volltext ausgegeben.
- Quellenkategorien reichen von Reviews/Metaanalysen und Konsensus bis zu Beobachtungsstudien und kleinen Evaluationen. Evidenzgrade beziehen sich auf den engen jeweiligen Claim und seine Direktheit/Übertragbarkeit; A bedeutet keine individuelle Gewissheit.
- Die Engines bleiben deterministisch. Trainingsplan- und Intensitätsgrenzen sind Produktheuristiken. Ein Simulationstest kann Logikregressionen aufdecken, aber keine Verletzungsrisiken oder Leistungsprognosen validieren.

## Regel → Evidenz → Produktregel → Grenze

| Produktregel / Codepfad | Relevante Claims und Quellen | Was die Quelle tatsächlich stützt | Produktheuristik und Begrenzung |
|---|---|---|---|
| Planphasen, Wochenumfang und verfügbare Tage (generatePekiPlan, estimatePeakWeeklyKm) | periodization-context (A), progressive-load-individual (B); Mølmen 2019, Doherty 2020, Fredette 2022, Damsted 2018 | Periodisierung strukturiert Trainingsschwerpunkte; Last-Verletzungsdaten sind uneinheitlich. Es gibt keine für alle sichere Kalenderformel. | Phasen, Konsistenz-/Häufigkeitsfaktoren, Event-Demand und Peak-Schätzung sind Produktmodell. Keine 10%-Garantie und kein Verletzungsrisikoscore. |
| Long-run-Ziel und Wochenprogression | long-run-context (B), progressive-load-individual (B); Doherty 2020, Fredette 2022, Frandsen 2025 | Long-run-/Volumenmerkmale sind mit Marathonleistung assoziiert; prospektive Verletzungsbefunde sind komplex. Frandsen et al. beobachteten in einer Kohorte einen Zusammenhang bei einzelnen Laufdistanz-Spikes relativ zur längsten Einheit der vorherigen 30 Tage. | Der Planer verwendet Zielanteile und einen zusätzlichen, ausdrücklich heuristischen Long-run-Anstiegscap von höchstens 10% pro Aufbauwoche gegenüber dem vorherigen geplanten/berichteten Long Run; in Erholungs- und Taperwochen keine Erhöhung. Dies ist kein sicherer Grenzwert, keine Verletzungsprävention und keine 10%-Regel. Selbstbericht kann falsch/alt sein. |
| Intensität, Intervalle und keine Pflicht zu 80/20 | polarized-not-universal (A), 80-20-descriptive (B), intervals-individual (A); Seiler 2006, Rosenblat 2021/2025, Oliveira 2024, Campos 2022 | Verteilungen hängen von Zone/Protokoll und Population ab; Reviews begründen keinen universellen Gewinner und keine Pflichtquote. | PEKI erzwingt keine 80/20-Aufteilung. Qualitätseinheiten sind an Trainingsbasis/-dauer gekoppelt und werden als kontrollierte RPE-Anweisung formuliert. Die Schwellen sind nicht individuell physiologisch gemessen. |
| Individuelle Pace-Bänder | zones-method-dependent (A), Pace-Produktgrenze (H); Scudamore et al. 2018, Campos 2022, Faude 2009 | Zonen und Schwellen hängen vom Messprotokoll ab; kleine VDOT-Evaluation ist kein Nachweis individueller Genauigkeit für alle Nutzer. | VDOT/Daniels-Gilbert-Fraktionen bleiben markierte Schätzungen, nur bei datiertem Leistungsanker und ausreichend aktueller, bestätigter Historie; sonst Sprechtest/RPE ohne Pace-Zahl. Keine ausgedachte Laktatschwelle oder VO2max. |
| Race time model | race-preparation-cautious (B); Riegel 1981; Vickers & Vertosick 2016; Keogh 2019 | Riegel ist eine empirische Distanz-Zeit-Potenzbeziehung. In 2’303 selbstselektierten Freizeitläufern war Riegel bis Halbmarathon besser kalibriert als für Marathon; Marathonzeiten wurden teils deutlich zu optimistisch geschätzt. Vickers-Modelle nutzen frühere Rennen plus Wochenumfang; Keogh dokumentiert heterogene Methoden. | 1.06/1.07 Riegel-Projektionen und Vickers-Vertosick-Marathonmodelle werden getrennt benannt. Die Modellspanne ist Kandidatenstreuung, kein Konfidenzintervall. Marathon braucht zusätzliche Trainingsabdeckung. Das Ergebnis ist keine individuelle Genauigkeits- oder Wettkampfgarantie. |
| Adaptive Regeln: Schmerz, Ermüdung, Fussball, verpasste Einheiten | recovery-overtraining (A), adaptive-signal-quality (B), football-load (B); Meeusen 2013, Walsh 2021, HRV-Reviews, Ribeiro 2021, Malamud 2025 | Konsensus empfiehlt Belastung/Erholung zu berücksichtigen, diagnostiziert aber nicht; Fussballreviews liefern keine personenspezifische Laufkilometer-Umrechnung. | Schmerzmeldungen blockieren positive Progression bzw. schlagen konservative Schritte vor; wiederholte hohe RPE/Ermüdung und nahe Fussballbelastung begrenzen Änderungen. Verpasste Läufe werden nicht nachgeholt. Produktregeln sind keine medizinische Diagnose und können Schmerzursachen nicht bewerten. |
| Optionale Wearables | vo2-device-uncertainty (A), adaptive-signal-quality (B); INTERLIVE 2022, Kaufmann 2023, Manresa-Rocamora 2021 | Wearable-VO2max und HRV-basierte Schwellen haben Geräte-/Methodenfehler und Heterogenität. | Fehlende Schlaf-/HRV-/VO2max-Werte sind neutral; vorhandene Messungen zählen nur gemäss Herkunft, Qualität, Zeitstempel, Plausibilität und Konfliktstatus. |
| Erholung/Taper | taper-reduce-load (A), recovery-overtraining (A); Wang 2023, Meeusen 2013 | Taper-Protokolle wurden in heterogenen Gruppen untersucht; kein individueller Optimumsbeweis. | Ein bis drei Taperwochen und Volumenfaktoren sind versionierte Produktheuristik; keine Leistungsverbesserung wird versprochen. |
| Verletzungsaussagen / Steigerung | injury-not-single-factor (A), progressive-load-individual (B); Fredette 2022, Damsted 2018, Frandsen 2025 | Fredette fand widersprüchliche Zuordnungen in 36 prospektiven Studien; Damsted untersuchte nur vier passende Studien. Frandsen ist eine Beobachtung, kein Kausaltest. | Kein Claim, dass ein Prozent-Cap Verletzungen verhindert. Plausibilitäts- und Verlaufs-Gates begrenzen Softwareverhalten, nicht biologische Risiken. Anhaltende/zunehmende Beschwerden gehören fachlich beurteilt. |
| Wettkampfernährung und Hydration | nutrition-individual (A); Thomas/Erdman/Burke 2016, Bennett et al. WMS 2019 update | Allgemeine Athletenhinweise und Hyponatriämie-Leitlinie; keine individuellen Ernährungs-/Trinkpläne. | PEKI gibt keine personalisierten klinischen Ernährungs- oder Trinkvorgaben. |

## Deterministische Simulationsabdeckung

tests/pekiLongitudinal.test.mjs führt zwölf synthetische Läuferprofile über je 24 Kalenderwochen und 24 wöchentliche Analyse-Checkpoints aus (**288 Checkpoints**). Getestet werden:

1. Cold start ohne Uhr/Historie
2. Anfänger mit zeitbasiertem Run-Walk
3. Freizeitläufer mit drei Einheiten/Woche
4. Fortgeschrittene Person mit fünf Einheiten und datiertem Resultat
5. Ambitioniertes HM-Ziel getrennt von aktueller Leistung
6. Marathonvorbereitung plus Fussball
7. Unregelmässigkeit/niedrige Konsistenz
8. Verpasste Einheiten ohne Nachholen
9. wiederholte Schmerzrückmeldung
10. Rückkehr nach Trainingsunterbruch
11. partielle, doppelte und ungültige Imports
12. gleichzeitig günstiger Leistungstrend und Schmerzsignal

Die Simulation prüft Plan-Wochen/-Daten, endliche nichtnegative Distanzen/Dauern, eindeutige Workout-IDs, Taper-/Race-Phasen, Sporttage, Cold-Start-Paces, Analysequalität, fehlende Pace-Ausgabe, schmerzbedingte Race-Day-Sperre, Vorschau ohne Mutation und 288 erfolgreiche Checkpoints. Ein separater Regressionstest deckt den gefundenen Long-run-Sprung bei stark widersprüchlichem Wochenumfang und bekanntem kurzem Long Run ab.

**Wichtige Aussagegrenze:** Das sind deterministische Software-Stresstests mit synthetisch erzeugten Trainingsabläufen, keine echten Läuferdaten, keine prospektive Validierung und keine medizinische Sicherheitsprüfung.

## Integrations- und Sicherheitsprüfungen

- Bestehende PEKI-CI prüft Analyse-/Pace-/Forecast-/Adaptionsregressionen sowie Datenbankmigrationen, RLS, RPC-Rechte, Owner-Bindung und parallele Schreibvorgänge mit isoliertem PostgreSQL.
- Neue Szenarien nutzen nur feste synthetische Datensätze und die read-only Analyse/Preview-Aufrufe. Sie schreiben weder Aktivitäten noch EXP und rufen Garmin nicht auf.
- Keine Änderungen an Migrationen, RLS, Auth, Garmin, EXP, Profilfeldern oder gespeicherten Plänen; kein externes LLM.
- Der finale CI-Lauf muss auf dem finalen PR-Head erfolgen. GitHub Actions Status wird berichtet; lokale Tests werden nicht als ausgeführt behauptet.

## Priorisierte Grenzen und Risiken

| Priorität | Risiko / Einschränkung | Massnahme / Status |
|---|---|---|
| P0 | Kein in dieser Prüfung nachgewiesener kritischer Autorisierungs-/Datenintegritätsfehler. | Bestehende serverseitige Gates und isolierte DB-Assertions bleiben Teil der CI; finaler CI-Nachweis folgt. |
| P1 | Frühere Planheuristik konnte bei z. B. 40 km gemeldetem Wochenumfang und 3 km kürzestem jüngstem Long Run in Woche 1 einen deutlich längeren Long Run als den berichteten Kontext erzeugen. | Code begrenzt nun den ersten geplanten Long Run am berichteten Wert und spätere Steigerungen; Änderungen bleiben Vorschläge/Planergebnis, keine Sicherheitsgarantie. Regressionstest hinzugefügt. |
| P1 | Auto-Apply schreibt nur nach serverseitiger Revalidierung, aber Entscheidungen sind heuristisch und ein subjektives Schmerzsignal kann unvollständig sein. | Default-off bleibt; Produktionsmigration/Flag-Rollout benötigt separate Freigabe. |
| P2 | Riegel/VDOT/Vickers sind populationsbasierte Modelle und können individuell deutlich abweichen; Marathonextrapolation besonders unsicher. | Quellen, Grenzen, Modellnamen und fehlende Accuracy-Garantie werden angezeigt; Marathon zusätzlich gated. |
| P2 | Die Pace-Fraktionen, Trainingsplan-Progressionsfaktoren, Long-run-Cap und Readiness-Schwellen sind Produktheuristiken. | Versioniert und klar von Quellenbefunden getrennt; keine Umdeutung als validierte physiologische Zone. |
| P2 | 24-Wochen-Simulationen zeigen Codeverhalten, nicht reale Outcomes. | Noch keine externe/klinische/prospektive Validierung oder anonymisierte Feldkalibrierung. |
| P2 | Kein authentifizierter physischer Android/iOS-Abnahmetest in diesem Prüfauftrag. | Nach genehmigtem späterem Deployment anhand des finalen Builds manuell prüfen. |
| P3 | PEKI-Review-Trigger hängen von foreground app/session ab; keine Hintergrundausführung, wenn die App geschlossen ist. | Bereits dokumentierte Systemgrenze; keine Scheduler-/kostenpflichtige Infrastruktur hinzugefügt. |

## Rollout- und Abnahmecheckliste (keine Aktionen in diesem PR)

1. Diese Validierungsänderung separat gegen PR #47 prüfen; #42–#47 bleiben unverändert und Draft.
2. In der Abhängigkeitskette zuerst #42 → #43 → #44 → #45 → #47 in der jeweils geprüften Reihenfolge integrieren. Nach jedem Basiswechsel die genauen Heads, CI und Diff prüfen.
3. Bei Datenbankrollout #45s additive automatische-Adaptionsmigration vor der davon abhängigen #47-Forecast-Snapshot-Migration anwenden. Vor jeder Ausführung Live-Migrationsledger/Schemastand prüfen; nie historische Dateien blind wiederholen. Nur freigegebene Migrationen, keine destruktiven Änderungen.
4. Vor Änderungen an produktiven PEKI-Automatiken: Feature-Flags default-off, JWT/owner/RLS, RPC-Rechte, concurrency, idempotency, rollback und bestehende Plan-/History-Snapshots erneut prüfen.
5. Vercel-Preview und automatisierte CI auf dem tatsächlichen finalen Stand; authentifizierte Desktop- und mobile Geräteabnahme erst nach explizit genehmigtem Deployment.
6. Produktionsmigration, Merge, Edge-Deployment, Flag-Aktivierung und Plan-Autoplay bleiben separate Freigabeentscheidungen. Dieser PR führt nichts davon aus.
7. Die automatische Anpassung erst für Nutzer aktivieren, wenn Live-Status und kontrollierter Nutzer-Test explizit bestätigt sind; keine bestehenden Pläne automatisch regenerieren.

## Ausdrücklich nicht Teil dieser Phase

- OCR Issue #46 bleibt unverändert.
- Kein PEKI-UI-Redesign/Phase 6.11.
- Keine Datenbankmigration, Produktionsänderung, Garmin-Aufruf/-Sync, EXP-Ausgabe, Merge, Preview- oder Produktionsdeployment.
- Keine automatische Anpassung oder Forecast-Aktivierung.
