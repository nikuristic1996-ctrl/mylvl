# Coach Peki Scientific Training Framework 1.0
## S6 – Integration, Validierung und Implementierungs-Handoff
**Stand:** 17.12.2026, Europe/Zurich · **Status:** Spezifikation abgeschlossen, Implementierung und Freigaben ausstehend.
**Projekt:** nikuristic1996-ctrl/mylvl, [Draft-PR #69](https://github.com/nikuristic1996-ctrl/mylvl/pull/69). HEAD am 17.12. lesend bestätigt: [63bacb453f24ce52dea18c86873b541e6ef272a7](https://github.com/nikuristic1996-ctrl/mylvl/commit/63bacb453f24ce52dea18c86873b541e6ef272a7). Aktuelle Engine 1.1.0, Wissen 1.2.0, Adaption-Regelversion 6.10.9.2. Kein GitHub-Schreibzugriff. Keine interne Ausführung von Produktcode oder Tests, keine Migration, Produktion, Secrets, Merge oder Deployment.
**Pflichtlektüre:** S1–S5 im selben Paket. S6 entscheidet technische Integrationsdetails, begründet Abweichungen; medizinische/numerische Konfigurationsfreigabe bleibt offen. Begleitender Auftrag: CP_CLAUDE_PROMPT_9_5D2.md.

## 1. Entscheidung und Roadmap
Wir beheben nicht nur das optionale Konsistenzfeld, sondern verbinden beobachtete Trainingsbasis, Workout-Bibliothek, Paces, Belastungskalender und kontrollierte Planaktualisierung zu einer versionierten, deterministischen Engine. Bestehende EXP- und Garmin-Funktionen, PEKI-Alt-Automatik, Planhistorien und die fertiggestellten UI-Phasen 9.5a–d bleiben erhalten. Wissenschaftlicher Framework-Entwurf 1.0 ist **nicht** die Versionsnummer der Engine. Audit 9.5d.1 schlägt Engine 1.2.0 vor; diese Bezeichnung ist ein sinnvoller Kandidat, tatsächliche Version separat dokumentieren. Nicht einfach hochsetzen, um Charakterisierungstests zu überspringen.

| Werk | Ergebnis |
|---|---|
| S1 | 25 bestehende Quellen, 17 Claims, Metadatenkorrekturen |
| S2 | 24 zusätzliche Schwerpunkttitel + Sicherheitsreferenz; R01–20 |
| S3 | TR-01–20, fachlicher Regelvertrag |
| S4 | W01–24, strukturierte Workout-Vorlagen, Dosis- und Phasenmodell |
| S5 | AD-01–20, 44 Akzeptanzfälle, Cross-Training, Preview/Apply |
| S6 | aktueller technischer Abgleich, Integrationsreihenfolge, Freigaben, Teststrategie, ausführbarer Claude-Auftrag |

Diese Stufen sind abgeschlossen als **Dokumentation**. Die Originalquellen sind in S1/S2/S5 mit Zugriff und Einschränkungen erfasst; keine neue systematische Recherche in S6, keine formale GRADE-/klinische Validierung. Nicht alle Quellenbezüge sind unabhängige Studien. Zahlen H = Produktheuristik, K = Coaching-Praxis, E = Evidenz im jeweiligen Geltungsbereich. Keine Aussage über Prävention oder optimale individuelle Dosis.

## 2. Read-only-Codeaudit, aktuelle PR-Version

Der PR ist offen und Draft. Die folgenden Pfade wurden über GitHub am PR-Ref bzw. bestätigten Head gelesen. Kein Checkout oder Produktionszugriff. Die genannten Fundstellen sind beobachtete Funktionen/Verträge, keine Behauptung über aktuelle Produktionswerte. 9.5d.1 nennt 899 bestanden / 21 skipped, 0 Fehler; das ist der historische Bericht, nicht ein neu ausgeführter CI-Lauf.

| Bereich / Ist | Befund | Konsequenz / Zielort |
|---|---|---|
| shared/domain/peki/pekiEngine.ts:17–41, 77–99, 172–359 | PekiProfile, PlannedWorkout.status = planned/completed/missed, WorkoutKind easy/quality/long/race. observedTraining bereits nutzbar für Distanzbasis, confidence jedoch nur recentConsistencyWeeks. 4-Läufe-Grenze, ein Qualitätstemplate, Long-Run-Maximum fehlt. Zufällige planId und createdAt aus globaler Uhr. | Kernlogik in neue pure Module extrahieren; Erzeugung von IDs/Zeit als expliziter Boundary-Input; getrennte Safety-, Evidence-, Dosis- und Kalenderchecks; alte Typen kompatibel lassen. |
| src/features/peki/PekiPage.tsx:37–46, 136–155, 200–225 | deriveObservedTraining nutzt 42 Tage mit Wochenzählung und /6, ohne Abdeckungsnachweis. create erzeugt im Browser, confirmPlan ersetzt gesamten Plan & archiviert vorherigen. Selbstbericht/Garmin history link über persist, MYLVL-Link über RPC. | Gemeinsame Normalisierung, nicht rein clientseitiger wissenschaftlicher Apply. Planupdate ausdrücklich getrennt von Neuerstellung; existierendes Formular ergänzen, Rückmeldungen nicht überschreiben. |
| shared/domain/peki/pekiRunEligibility.ts | pekiLocalDay Europe/Zurich, classifyPekiRun und selectPekiRuns; vollständige Garmin-Uploads unabhängig EXP, manuell/screenshot bestätigt, exakte ID/Quellenschlüssel; bei wahrscheinlichem cross-source Duplikat wird eine Kopie gezählt, andere sichtbar ausgeschlossen. | Wiederverwenden, unaufgelöste Paarung als Unsicherheitsgruppe zusätzlich von Toleranz-/Progressionsbasis ausschliessen; nicht die vorhandene Timeline/EXP-Deduplikation umschreiben. Datumsfilter allein ist kein Beweis für abgeschlossene Aktivitäten. |
| shared/domain/activity/activity.ts, activityTimeline.ts | Activity.date/duration/distance, providerDetails timer/elapsed/moving, Pace/HF und awardStatus, aber kein allgemeines Ende/Segment-/Sportlastmodell; kein Fussball-ActivityType. Timeline fügt history_only zusammen. | CP-adapters; kein neuer awardbarer ActivityType und kein EXP-Schema. Unbekannte Uhrzeit, Dauerart, Sportlast, Segmente explizit. Fussballtermine CP-spezifisch, ggf. zusätzliche Felder im CP-Zustand nach Review. |
| shared/domain/peki/pekiAnalysis.ts, pekiObservedPace.ts (indirekt importiert), pekiPace.ts | Analyse mit bestehendem Vertrauensmodell; Pace-Zonen recovery/easy/long/steady/tempo/interval/race, self-reported Performance und jüngere Historie; vor allem Anzeige. | Bestehende statistische Auswertung nicht global verändern; gemeinsame Adapter zu neuem Plan-Input; nach Validitätsprüfung Pace optional pro Abschnitt als Band, Anstrengung primär. Paces ohne Quelle nicht vorschreiben. |
| src/features/peki/pekiDisplay.ts, PekiTrainingPaces.tsx, PekiPage.tsx, homePlanSummary.ts, src/pages/Dashboard.tsx | workoutGuide weist grobe kind-Zonen zu; UI navigiert per bestehender Workout-ID, Home fasst Plan zusammen. | strukturierte Abschnitte typisiert anzeigen; Legacy-Textfallback; unbekannte Dauer/Distanz statt 0-Halluzination; gesperrtes CTA bei neuem Gate, Deep-Link prüfen; übriges CP-Redesign erst 9.5e. |
| shared/domain/peki/pekiWorkoutMatching.ts, pekiPlanActions.ts | canLinkRun/suggestWorkoutMatches, unique links, missed/undo, Planidentität fallback createdAt. | kein Auto-Link aus ähnlicher Pace/Datum; unveränderte Verknüpfung, partial ggf. Zusatzfeld, Statusübergänge & Undo regressionssicher. |
| shared/domain/peki/pekiState.ts | SavedPekiState schemaVersion:1, plan/history; decodePekiState validiert Dokumenthülle, nicht jedes semantische Feld. | Legacy Reader erhalten; wissenschaftliche Payload strikt versioniert validieren, nicht allein Hüllendecoder vertrauen. Neue schemaVersion nur bei nachgewiesener Notwendigkeit, Kompatibilitätsreview. |
| src/features/peki/usePekiCoachState.ts | SessionScope, gepinnte Auth, persist über peki_save_coach_state mit expected_state, completeLinkedWorkout über peki_complete_linked_workout. | Session-Wechsel-, RLS-, CAS- und Link-Verträge beibehalten; neuer bestätigter Planupgrade nicht durch beliebiges persist(next) implementieren. |
| shared/domain/peki/pekiAdaptation.ts:173–419, 420ff | previewPekiAdaptations und preparePekiAppliedState; bestehende Actions reduzieren/verschieben/Long Run steigern/Pace auffrischen; prepare prüft Auto-Opt-in, Fingerprint, future, Phase und Dosis eines Ziels. Schreibt effort/distanz/Datum, kein strukturiertes neues Template. | Alt-Policy exakt erhalten für Legacy; neue Policy separate Vorschläge, einheitliche Gates, kein Auto-Apply für wissenschaftliche Planversion. Keine Erweiterung der alten Aktion-Whitelist um Planupgrade. |
| shared/domain/peki/pekiSimulation.ts, PekiAdaptivePreview.tsx, PekiServerSimulation.tsx | vorhandener Simulator und Read-only Vorschau für bisherige Adaption; UI liest Serverstatus und persönliche Automatik. | getrennte wissenschaftliche Vorschau, eindeutige Reason-Codes, Zustands-/Versionsanzeige; alter Schalter erteilt keine neue Freigabe. |
| supabase/functions/peki-adaptive/index.ts, handler.ts | handler scope JWT, status/preview/evaluate/revert, erlaubte Body-Keys, globale PEKI_AUTO_APPLY_ENABLED + Nutzer preference, regelversionsgebundene Vorschläge, erneute Plan-/Inputlesung und CAS-RPC. Read-basis über peki_read_activity_basis. | bestehende Routes und Flags für Legacy nicht still verändern. Neue Version explizit routen, old evaluate/revert für neue wissenschaftliche Version nicht laufen lassen; ggf. separate serverseitige Aktion/RPC nur nach Freigabe. |
| supabase/migrations/20261210120000_peki_adaptation_safety.sql | peki_read_activity_basis liefert beide Tabellen + SHA-256-Fingerprint aus einem Snapshot; peki_apply_adaptation lock/CAS, erneuter Basisfingerprint, Action-/Event-Validierung, Undo-Sperren, Trigger immutable planId/createdAt (Ausnahme echte Ersetzung mit korrekter Archivierung). | Wiederverwenden als Muster; SQL-Guards nicht abschwächen. Bestehender Apply ist absichtlich eng und nicht für Bulk-Versionupgrade. |
| supabase/migrations/20261213205420_peki_save_conflict_not_retryable.sql | peki_save_coach_state CAS mit expected_state und MP409 statt wiederholbarem 40001. | Konflikt nicht blind wiederholen. Bestehender erlaubter Save-Pfad muss bei neuem wissenschaftlichen Plan gegen Umgehung geprüft werden. |
| shared/domain/peki/pekiKnowledge.ts, src/i18n/pekiCopy.ts | Wissensregister 25 Quellen/17 Claims, Texte werden lokalisiert. | S1-Metadaten und S2/S5-Quellen ergänzen, IDs stabil, doppelte Publikation nicht doppelt zählen, E/K/H und Gründe DE/EN. |
| tests/tools/peki-plan-audit.mjs, tests/pekiTrainingAudit95d1.test.mjs | sieben Szenarien, neun Charakterisierungstests der 1.1.0, Skip bei anderer Version. | neue Tests mit Verhaltensinvarianten; historische Charakterisierung als Legacy-Test behalten oder begründet versioniert isolieren. |
| tests/fixtures/peki-adaptation-safety-assertions.sql, peki-adaptive-read-path-assertions.sql, tests/pekiAdaptiveHandler.test.mjs | bestehender DB-/Edge-Sicherheitsnachweis. | erweitern, nie bestehende Assertion entfernen für grüne CI. |

Grenzen des Abgleichs: kein vollständiger Repository-Tree-Dump, keine Durchsicht jeder CI-/SQL-Datei und keine Prüfung des deployten Codes, tatsächlicher Secrets oder Nutzerzeilen. Die direkte Referenz auf pekiObservedPace.ts wurde aus Imports verifiziert, nicht als eigenständige Quellprüfung. Ein gesuchter Dokumentationspfad docs/PEKI_ADAPTIVE_AUTOMATION.md war nicht vorhanden; keine daraus abgeleiteten Aussagen. Claude muss beim Start alle tatsächlichen Writer, RPCs, Trigger, Cache-/Undo-Pfade und Consumer per Repository-Suche inventarisieren. Besonders wichtig: Statusdokument meldet, dass die PEKI-Automatik schon in Phase 6.19 aktiviert wurde. **Nie annehmen, sie sei aus.** Live-Werte nicht gelesen.

## 3. Architektur: gemeinsamer Kern, keine Parallel-Logik

Vorgeschlagene, noch nicht existierende Dateinamen unter shared/domain/peki/scientific/ (Entscheidung Claude nach Inventar, keine unnötige Modulflut):
- types.ts, config.ts: versionsgebundene validierte Einheiten, keine Freigabe durch Defaults. Konfiguration enthält source-/rule-IDs, H/E/K, Anwendungsscope, Approvalstatus und Versionsrevision.
- observation.ts: adapter aus Activity/Plan/Feedback und deduplizierter Timeline; Basis, Abdeckung, UTC/lokale Tage, Referenzen.
- safety.ts: ein Authoritative Gate für Erzeugung, Kandidat, Preview, Confirm, CTA/Deep-Link und Undo; funktional, kein Freitext-Diagnosemodul.
- workoutLibrary.ts: 24 W-IDs, Schemas, Parameterstufen, Fallback und deterministische Summen.
- load.ts + calendar.ts: einzelne/nachbarschaftliche/rollierende Grenzen, feste Sporttermine, Konfliktresolver; keine km-Ausgleichsformeln.
- planner.ts: Phase, Prioritäten, passende Templates, provisorischer Fernplan; result: planCandidate | needsInput | blocked | policyUnapproved. Keine Persistenz in pure domain.
- adapt.ts + preview.ts: Ist-Feedback, Dosiswechsel, Differenz aus zulässigen Zukunftseinheiten, reason codes, Datenbasisfingerprints. Server macht Apply nach erneutem Recheck.
- legacyAdapter.ts (falls nötig): unveränderte 1.1.0-Anzeige und Semantik, strukturierte Workout-Sicht ohne erzwungene Datentransformation.

Ein Hauptentscheidungsweg: normalize → safety → basis/coverage → phase/target → templates/pace → Dosis → Kalender inkl. Sport → Gesamtkandidat erneut validieren → reason codes. Keine UI- oder Edge-eigene alternative Dosislogik. Harte Gates gehen jedem Ranking vor; wenn kein passender Kandidat: Rückfrage/Ruhe/nicht empfohlen, nicht still auf ungeeignete Einheiten zurückfallen.

### 3.1 Kanonischer Datenvertrag und Kompatibilität
Pro Workout (abstrakt, kein Code): unveränderliche ID, Termin/lokaler Tag, grober Legacy-kind plus strukturierter subtype/templateId, templateVersion, paramSnapshot, trainingPhase, effortTarget (cp-0-10-v1), loadClass, ordered segments (warmUp/work/recovery/coolDown/walk; durationSec optional distanceM vs time target, repeat semantics), totalDurationSec, optional distance bounds, optional paceBand+source+reference date/quality, reason IDs, eligibility/provisional status. Explizit bekannt vs unbekannt, Sekunden/Meter/sek pro km intern; legacy distanceKm/durationMinutes nur Adapter. Unbekannte Distanz darf nicht als 0-km-Ausdauer verbucht, angezeigt oder summiert werden. Zero-Distance-Ruhetag vs unbekannte Distanz unterscheiden. Race als Event und getrennte Last. Kein unbeschränktes Template ohne freigegebene Zeit- und Distanzgrenze.

Bestehenden SavedPekiState v1 Reader behalten. In erster Implementierung additive versionierte Payload (z.B. scientific metadata am Plan und Workout), neue Statuswerte nur wenn SQL/Reader/Consumer kompatibel sind. Partial/unknown als vorgeschlagenes Outcome separat vom vorhandenen planned/completed/missed-Status; keine rückwirkende Umklassifikation. PlanId/createdAt einschliesslich fehlender Alt-ID unverändert lassen. Historische Workout-Snapshots niemals nachträglich mit aktueller Bibliothek überschreiben. Legacy-UI verständlich, keine falsche Präzision. Bei neuen Feldern: Prüfen, dass sämtliche Writer unbekannte Daten erhalten, kein Rundtrip-Verlust. Erst additive Decoder und Writer-Kompatibilität, dann Aktivierung. Wenn gemischte Versionen nicht sicher lesend und schreibend koexistieren: Rollout blockieren.

## 4. Verbindliche Konfliktauflösung für S3–S5

Diese Entscheidungen sind technische Präzisierungen. Numerische H-Werte bleiben Fachreview-Kandidaten.

| ID | Konflikt / technische Auflösung |
|---|---|
| C01 | S3 L30 und S5 definiert 30 lokale Kalendertage inkl. heute: [heute−29, heute], tatsächlicher Abschluss ≤ Stichtag. Für Replay einer historischen Aktivität Referenz strikt vor deren Beginn/Abschluss nach eindeutiger Definition, die Aktivität selbst nicht enthalten. Bei datum-only mehrere Läufe am gleichen Tag nicht zeitlich erfinden; Ambiguität für Progression blockiert, konservative Last angezeigt. W7 = sieben abgeschlossene Tage [heute−7, heute−1]; W28 = vier disjunkte W7-Perioden; heutige Ist-Last separat. Rollierende 7-Tage-Candidate-Fenster inkl. akt. Tag werden unabhängig geprüft. UTC-Abstände via echte Zeit, lokale Kalender mittels Europe/Zurich. |
| C02 | ObservedTraining 42 Tage ist Bestandsformat, kein Beweis repräsentativer Abdeckung. Für neue Dosis W28/28-Tage-Toleranz/L30 aus Einzelereignissen erheben. Alte 42-Tage-Beschreibung bleibt für Legacy-Analyse. Nicht pauschal /4 und fehlende Wochen als Null behandeln. Beobachtete Konsistenz ist Basisindiz, nicht Freigabebescheid; bestätigte aktuelle Selbstangabe alternativ. |
| C03 | W04/W05 etc. sind Startbeispiele, nicht Mindestdosis. S4 W09 nennt +5–10 min als Beispiel, §5.4 +5 min; für Review standardmässig kleinerer +5-min-Schritt, innerhalb aller Caps und bestätigter Verträglichkeit. S4 W05 +5 min kann Wochenbudget überschreiten; kleinerer Schritt oder keine Änderung. Keine neue unfreigegebene Fallunterscheidung. |
| C04 | S4 weeklyEnvelope +5 % ist **maxWeeklyVolumeIncreaseReviewRatio**, nicht maxAutomaticWeeklyVolumeIncrease. S5 keine Auto-Steigerung; explizite Bestätigung auch unter Schwelle. Volumenspur (Zeit/Distanz beide kontrollieren) und Qualitäts-/Frequenz-/Long-Dosisachsen nicht gleichzeitig bewusst steigern. W11/22 zählen bei Neueinführung als demanding; schnelle Arbeitsminuten auch wenn moderat. 7-Tage-Grenzen berücksichtigen Ist und Kandidaten ohne Doppelzählung. Fehlende Ist-Segmente = unknown, nicht 0. E = 1, X = 2 nur separat zugelassene Variante. |
| C05 | Erstmalige Qualität benötigt keine vorherigen zwei Qualitätsausführungen, sonst Deadlock. E mit bestätigter Basis, aktuellem Feedback normal, passendem Kalender, Template und H-Caps kann ≤9 min kontrollierten Reiz **vorgeschlagen** bekommen. Zwei tolerierte vergleichbare Ausführungen sind Voraussetzung für Erweiterung (S5 AD-15). Kein optionales Wochenfeld als alleiniger Schalter. |
| C06 | S4 RacePace benötigt geeignete Referenz; Wunschziel ist arithmetischer Kontext. S3/S4 >8 Wochen = Review; alte Pace-Engine 60 Tage für Modell bleibt Legacy. Im neuen Pfad nach 56 Tagen und nach relevanter Unterbrechung Referenz neu reviewen. Kein exaktes Band aus alter oder ungeeigneter Referenz. Zeit/RPE als zulässiger Ersatz, falls Template sonst passt; RacePace ohne geeignete Referenz fällt auf nicht-RacePace-Option zurück. Kein mechanisches Herunterbrechen schneller Benchmarkzeiten für den Marathon. |
| C07 | Kalender „keine anspruchsvollen Tage nebeneinander“ gilt für neu von CP geplante Last, inkl. gleicher Tag und Wochengrenze. Feste Sporttermine können kollidieren, CP löscht sie nicht. Keine automatische Freigabe nach 72 h, Gate nach Match mit aktuell bestätigter Erholung. Unbekanntes Sporttraining wird für Platzierung als anspruchsvoll behandelt, kein numerischer Ersatz. |
| C08 | Long-Run-Profildeckel + zwei personalisierte Zeit/Distanz-Caps + separate L30-Warnung + Wochenlast + Template-Cap + Kalender sind Schnittmenge, niemals Maximum. S4 erlaubte fallback time-only nur mit anwendbarem Distanzstop bzw. bekannter konservativer Strecke; fehlt nötige Referenz, Rückfrage/verträgliche Basis, kein anspruchsvoller Kandidat. >45 % Long-Anteil nur Review. Marathon normaler Trainingslauf strikt <42.195 km. Rennen Ausnahme nur zur Ereignisdarstellung. |
| C09 | Fernere Planwochen sind vorläufige Absicht, z.B. Zielphase, mögliche Workout-Familie, keine zwingende Steigerungsdosis. Heute + 6 lokale Tage als konkreter Reviewhorizont; spätere Wochen erhalten klare Vorläufigkeitsmarkierung und erneut Gates vor Durchführung. Kein heutiges Feedback gilt Monate später. Kann vorläufige hochwertige Struktur zeigen, ohne sofortige Ausführung freizugeben. |
| C10 | S5 Safety-Overlay sofort (auch Bestand), ohne Historienmutation. Vor erstem Live-Rollout muss auch Legacy-Pfad auf Safety-Interaktion geprüft werden; keine stillschweigende Funktions-/Secret-Änderung im gegenwärtigen PR. Neue Policy und alte Auto-Policy getrennt. Opt-in alt nicht für Neu-Policy verwenden. |
| C11 | S5 Preview zunächst heute+6, alter Plan darf nur zukünftige offene unverknüpfte Sessions ab morgen umfassen, um bestehende Future-Guards zu respektieren. Heutige Session enthält Safety-Hinweis/Optionen, bleibt unverändert; für heutige Planmutation separate zukünftige Freigabe. Vergangen/erledigt/verpasst/linked/feedback/archiviert geschützt, weder löschen noch duplizieren. |
| C12 | S3/S4/S5 Freigaben sind nicht erteilt: read-only Preview in synthetischer Testconfig möglich (explicit TEST_ONLY, kein Produktionsweg), aber releaseApproval FALSE und clinicalSafetyCopy UNAPPROVED. Falls Implementierer eine Zahl nicht begründen oder auflösen kann: Variante deaktiviert + Rückfrage; kein implizites „safe“. |

## 5. Template- und Dosisvalidierung: Abnahme vor Code-Freigabe

Alle 24 IDs explizit registrieren, nicht als frei formulierte Plantexte. Bibliothek muss versionierte Varianten speichern, W21-X keine zusätzliche Pflichtsession. Zuerst Unit-Summen:
| Vorlage | erwartete Gesamtdauer/Arbeitszeit aus S4 Startbeispiel |
|---|---|
| W01 | 0; keine Trainingseinheit erforderlich |
| W02/W03 | je 25 min, 5/10 min Lauf (Gehpausen nach JEDEM Block); keine automatische Verdoppelung W02→03 |
| W04/W05/W06 | 25/40/20–25 min, keine anspruchsvolle Arbeit |
| W07–W10 | 35/55/90/120 min; anspruchsvoll wenn passend; kein Mindestwert |
| W11 | 24 min 45 s, 60 s Steigerungen |
| W12/W13/W14 | 28/33/44 min, 8/9/18 min zügig |
| W15/W16/W17 | 30 min 30 s /34 min /41 min 30 s; 3/8/12 min Arbeit |
| W18/W19/W20 | 34/36/39 min; 8/12/16 min spezifisch |
| W21/W21-X | 43/125 min; 20 min spezifisch |
| W22/W23 | 35/43 min; 5/8 min moderat bis zügig |
| W24 | Renndistanz, keine erfundene Zeit oder Trainingserlaubnis |

Rechenprüfung der Startbeispiele (nur Papierprüfung, keine Engine-Ausführung): n−1 Pausen ausser explizit W02/03. Explizite Gesamtzeit und Arbeitszeit müssen beim Rendern, Persistieren und Kalender identisch sein. Warm-up/Cool-down nicht zur Ziel-Distanz zusätzlich addieren; Pace-Range in Sekunden/km: schnellere Grenze numerisch kleiner; Umrechnung nur wenn wirklich geeignete Pace vorhanden. Race/Rest als eigene Semantik; fehlende Distanz nicht in Paceformel einsetzen. Keine „erst schnell dann kürzere Erholung“ Doppelprogression.

S4 §5.1–5.4 und §6.3 als versionierte Reviewmatrix übernehmen, keine Werte heimlich abändern. Für Nicht-Freigabe- und Grenztests Config synthetisch explizit setzen. Template-Wechsel mit gleichen Minuten kann andere Intensität bedeuten; nur bekannte passende Zwischenstufe. Dosisbewertung auf intern ungerundeten Werten.

## 6. Bestandsplan-Update und serverseitige Sicherheit

Existierender Plan bleibt bis ausdrücklichem Vorschlag + Bestätigung unverändert. Separate Aktion „Trainingsplan aktualisieren“ (nicht „Neuen Plan erstellen“); Anzeige alt/neue Engine, Termine, Gründe, geplante Arbeitsdauer, Distanzband, ungelöste Konflikte und geschützte Historie. Review aller zukünftigen offenen Einheiten kann eine Planstruktur aktualisieren, aber nur kurzfristige geeignete Dosis konkretisieren. Bei Rücktritt keine Persistenz. Ein Upgrade ist ein Versionswechsel im selben Plan, kein Ersatz-Archivtrick für alte Undo-Sperre.

### 6.1 Grenzen der aktuellen Architektur
Der vorhandene peki_apply_adaptation ist für eng definierte Einzeländerungen mit Idempotenz und strikter SQL-Validierung gebaut. Ein Batch-Upgrade mit neuen Typen/Phasen, Versionswechsel und zusätzlichen Basis-/Feedbackdaten ist nicht nachgewiesenermassen durch bestehende RPCs ausreichend geschützt. peki_save_coach_state CAS allein garantiert keine serverseitige wissenschaftliche Herleitung. Daher **separate Architektur-/Migrations-Freigabe vor Implementation neuer produktiver Write-Pfade**. Kein direkter Browser-Write oder beheblicher Service-Role-SELECT. Keinen existierenden Guard entfernen. Kein neues Secret setzen. Kein reales Nutzerkonto als Test.

Möglicher Zielvertrag (Entwurf, keine verpflichtende RPC-Bezeichnung):
1. JWT-verifizierter Nutzer, Owner-RLS für Read, gemeinsam kanonischer Datenbasis-Snapshot/Fingerprint inkl. Planrevision, tatsächlich verfügbarer Aktivitäten, Feedback, Termine, Preferences, Policy und Stichtag. Bestehende read_activity_basis liefert bisher nur Aktivitäten/Importe; neue relevante Basis muss ebenfalls konsistent validiert werden.
2. Server erzeugt read-only Preview in vertrauenswürdigem Scope; Response enthält versionierten Vorschlags-Digest, Ablaufzeit (H 30 min), Diff und Reason-Codes. Keine DB-Writes in Preview; etwa serverseitig überprüfbares kurzlebiges Token oder serverseitige deterministische Neuberechnung eines bestätigten Diffs. Sicherheitsdesign vor Implementierung reviewen; kein Client-Hash allein als Autorität. Daten nicht in Analytics.
3. Nutzer bestätigt exakt sichtbaren Diff; Apply-Request enthält nur legitimiertes Preview-Handle/Revision/ID, keine vom Client bestimmte arbitrary nextState. Server berechnet unter aktueller Basis neu. Besitzer, Zustand, Stichtag, Safety, Dosis, Kalender, Policy und Preview-Identität validiert; bei Abweichung 409/stale, neu anzeigen. Gültigkeit auch bei Tagwechsel und Änderung von Feedback. Exakt derselbe Request erneut: no-op/gleiches Ergebnis; gleiche ID mit anderem Inhalt: ablehnen.
4. Atomare Transaktion unter Plan-Lock/CAS, Datenbasis-Fingerprint/konkurrierende Writes korrekt koordinieren. Prüfen, dass relevante neue Aktivitäts-/Feedback-/Event-Writes zwischen Recheck und Commit nicht zu stale Apply führen; bestehendes Muster nicht unbesehen als vollständiger Lock über neue Tabellen annehmen. Geschützte Session-Snapshots, planId/createdAt, Historie und alte Anpassungen müssen unverändert sein, Revision und Audit-Event atomar. Service-Role-RPC nur eng autorisiert und validiert, revoke default execute; keine RLS-Abschwächung.
5. Alle bestehenden möglichen Schreiber (save, komplette Link-Aktion, old evaluate/revert, Direktzugriffe, Session-Wechsel) auf Umgehung neuer Payload-/Versionregeln auditieren. Upgrade darf keine neue Link-/EXP-Buchung auslösen. Bestehende Undo-Sperren dürfen nicht durch neue Engineversion/IDs umgangen werden. Bei Undo nach neuer Ausführung/Verknüpfung: ablehnen, auch dann wenn alte Daten wiederherstellbar aussehen.
6. Server und Client verwenden gleiche fachliche pure Funktionen und Versionskonfiguration. Browser darf im lokalen Testbereich Vorschau anzeigen, aber nie neue serverautorisierte Mutation oder echte Freigabe vortäuschen.

### 6.2 Rollout und Rückfall als spätere Freigabepunkte
Kein Rollout in S6 oder im ersten Implementierungsauftrag. Alte produktive PEKI-Auto-Policy wird nicht geändert. Risiko: alte Edge-Version könnte neues State-Dokument unterschiedlich interpretieren oder Auto-Aktion auslösen. Vor Live:
- vollständige Kompatibilitätsmatrix Alt-Client/Neu-Client × Alt-/Neu-Edge × Alt-/Neu-State × Auto an/aus. Expliziter Versions-Gate: alt evaluate/revert darf keine wissenschaftlichen neuen Pläne mutieren; neue Policy default OFF und kein Opt-in von alt übernehmen. Revert auf alten Code nur, wenn neu gespeicherte Daten sicher gelesen/geschrieben oder schreibgeschützt werden.
- zuerst notwendige rückwärtskompatible DB-Guards nach separater Freigabe, dann kompatibler Edge-Code an exakt freigegebenem SHA, dann gebündeltes Vercel-Deployment nach UI-Abnahme; Reihenfolge final nach Architekturreview. Keine produktive Testdaten-Reihe. Erst danach ggf. neuer Policy-Switch durch Nutzerfreigabe. Altes Flaggerät/Secret nicht anfassen.
- Falls Rollback nötig, Feature sperren / read-only, Historie und neue Daten erhalten; nicht durch Verlust neuer Planrevisionen zurücksetzen. Keine Migration re-run, kein Force-Push, kein automatischer Deploymentworkflow.

## 7. Testplan und Simulation

S6 definiert, nicht führt aus. Jede Regel erhält maschinenlesbare Traceability (R-ID → TR-ID → W-/AD-ID → Testname → Ergebnis/Beleg). Aus S5 alle 44 A-T-Fälle übernehmen. Keine blosse Veränderung der Version mit automatischem Skip als Erfolgsbeleg. Historische 1.1.0-Tests müssen getrennte Baseline liefern. Bestehende Unit-/SQL-/Deno-/Browser-/Playwright-/Performance-Checks weiter ausführen.

| Stufe | konkrete Assertions |
|---|---|
| Pure Domain | 20 TR-Regeln, 20 AD-Regeln, 24 Templates inklusive Varianten; Zeit-/Dosisgrenzen vor Rundung; deterministische gleiche Inputs, keine NaN/Infinity/negativen Summen; kein aus Zielzeit erfundenes Pace-Band; UTC/DST; unbekannt vs 0; Safety-Monotonie. |
| Eigenschaftstests | mit fester Seed-Liste unterschiedliche Ziele, Zieltermine, Trainingswochentage, Sporttage, Historienqualität, RPE/Feedback, Benchmarks, Unterbrechungen, aktuelle und zukünftige Konflikte. Prüfe Invarianten auch an generierten Kandidaten und jeder Phase; bei nicht ausreichend Daten no candidate statt Ausnahme. |
| Legacy-Kompatibilität | 1.1.0-Historie mit/ohne planId, schemaVersion 1, obsolete Felder, Legacykind, bestehende Link-/Missed-/Undo-Pfade, unbekannte additive Felder, mixed client/server. Keine mutierte Historie. |
| Server/SQL | Auth- und owner-only, kein Zugriff auf andere Nutzer, kein Dienstrollen-SELECT, Replay vs tampered, Preview read-only, stale on activity/feedback/calendar/version/date, atomic rollback, Konflikte ohne retry, Undo-Sperre, kein Legacy-Auto auf neue Version. |
| UI | DE/EN, Schweizer Zahlformat, CP-Design(-Tokens), Dauerformat bisher kompatibel, Struktur/Pace-/Erklärung sowie vorläufige/unbekannte/gesperrte Einheiten, klare Preview alt-neu, separate Neuerstellung, Links /peki?view=plan&workout=, Home CTA Safety; keyboard und mobile 320/375/390/430 px; kein zusätzlicher Sync-Button. |
| Regression | EXP, Garmin-Buchungsstatus, Duplikate, OCR, Kamera, PEKI Legacy und UI 9.5a–d unverändert. Audit screenshots synthetisch, 144 Layoutprüfungen nach bestehendem Tool. Performance nach bestehender Baseline, neue Bundle-Last messen. |

### 7.1 Audit-Szenarien und erwartete Änderungen gegenüber 1.1.0
Die sieben vorhandenen Profile aus AUDIT_SCENARIOS unverändert als Reproduktion verwenden; neue Varianten mit konkreten Ereignissen/Feedback ergänzen. Keine echten Nutzerzeilen importieren. „PO-Profil“ = synthetische Eckwerte aus Audit, nicht persönlicher Trainingsplan. Die alte Baseline ist dem Audit entnommen; Ziel sind Invarianten, keine erfundenen neuen exakten Peaks.
| Profil (alt) | Akzeptanz neu / neg. Gegenprobe |
|---|---|
| Anfänger 10 km, 31/16/0 easy/long/quality | keine erzwungene Intensität, Zeit-/WalkRun passend; 0 Qualität legitimer Grund, nicht permanentes Feldgate |
| Erfahren HM, 32/16/15 | mit ausreichenden tatsächlichen Daten und normalen Gates mehrere passende Workout-Familien im Verlauf als Struktur/Vorschlag; ohne Referenz kein RacePace-Band, ohne Verträglichkeit keine Progression |
| PO-Marathon, Feld leer, 51/17/0, Peak 41.2 km | ausreichende beobachtete Konsistenz nutzen; kontrollierte Qualität als mögliche Neueinführung (aktuelles Feedback hinzugefügt, Kalender passend), fehlendes Wochenfeld nicht Quelle der Sperre. Mit unknown Recovery keine Freigabe; nicht zwanghaft 17 Tempoeinheiten. |
| PO-Marathon Feld 6, 34/17/17 | gleiche beobachtete Basis + gleiche Daten = gleiche Trainingsentscheidung unabhängig vom optionalen übereinstimmenden Feld; kein Sonntag-Qualität nach Samstag-Long; bei Widerspruch Rückfrage. |
| Fortgeschritten Marathon, 49.1-km Long Run | kein normaler 49.1-km-Lauf, kein ungebremster 117-km-Peak. Profil+persönliche+Wochen-Caps, keine Pflicht 32 km. Verfügbare 6 Tage sinnvoll prüfen, keine erzwungene Anzahl. |
| HM + Fussball Di/Do | feste Sporttage als Last, keine benachbarte harte Einheit; zusätzlich Variante So-Match, kein forced quality. |
| Sehr müde + Beschwerden | Safety-Stop/Hold/Reduced je strukturierter Information, keine automatische Intensität/Laststeigerung; kein freier Text als Diagnose. |

### 7.2 Synthetische Langzeit-Simulation (Auftrag an Claude, nicht ausgeführt)
Mindestens 4 Ziele × 5 Basisstufen × 4 Kalender (3 Tage, 5 Tage, Di/Do Sport, Di/Do + So-Match) × 5 Signalzustände (normal, missing, fatigue, stop, confirmed pause) = 400 **Kombinationen** in reinen Tests; verschiedene Vollständigkeiten/Referenzen als zusätzliche paarweise Variation. Bei nicht gültigen Kombinationen wird korrekter Block statt Plan erwartet. Laufzeit des Testjobs dokumentieren; feste Seed-/Zeitinputs; keine Netzwerkabhängigkeit. Simulationshorizonte beispielsweise 8/11/14/18 Wochen; Plan nur abschnittsweise aktivieren, Ereignisse und subjektive Toleranz explizit aus Fixtures zuführen. Szenario „alle gelungen“ ist optimistische synthetische Simulation, nicht Prognose. Gegenvarianten: Teilabschluss, 2 verpasste Wochen, plötzlich schneller Lauf, Match verschoben, Datum direkt vor Rennen, Datenkorrektur, historische Duplikate, Rückmeldung widersprüchlich. Keine simulierte Leistung wird als echte Fitnesssteigerung verkauft.

Pro Simulationslauf prüfen:
- nie unerlaubter Hard-Day-Konflikt, nie Caps umgangen, keine Wiederholung geschützter Session;
- bei nachgewiesener E-Basis, passender Phase und ausreichend Kalender existiert wenigstens ein sinnvoller neuer Qualitätskandidat (nicht in jeder Woche);
- langfristige Kandidaten sind provisorisch, Fortschritt nur nach tatsächlichen simulierten Eingaben; kein selbstreferenzielles Wachstum durch Plan;
- plausible Zielunterschiede in Template-Familien, kein Zwangs-80/20;
- Fehlende Daten/Stop/Abbruch bleiben sichtbar; Runner ohne vertrauenswürdige Referenzen erhält keine präzise Pace;
- Vergleiche über Profile: Anzahl Kandidaten je Typ/Phase, höchste **vorgeschlagene** Dosis vs Basis, Anzahl Blocks/Gründe, Abweichungen; keine Rankings zu medizinischem Verletzungsrisiko.

Statistik zur Codeprüfung: Testfälle bestanden/fehlgeschlagen/übersprungen, Invarianten je Variante, reproduzierbare Seed, konkrete minimalisierte Fehlerfälle. Nicht mit klinischer Validierung verwechseln. Memory/Runtime messen, keine Behauptung alle möglichen Zustände abgedeckt. Abschnitte in Doku und CI verlinken.

## 8. Phasenplan für 9.5d.2 (Empfehlung, nicht eigenständig mergebar)

| Paket | Umfang | Gate / Ergebnis |
|---|---|---|
| A – Preflight & Foundations | Head pin, Inventar Writer/Schema/Tests, S1–S6 als Doku, versioniertes E/K/H-Register, kanonische Inputs, Safety, Legacy-Abgleich | reine Doku/pure Domain mit Testdaten, keine produktiven Schreibpfade; Architektur-/H-Liste reporten |
| B – Workout & Planner | W01–24 inkl. Varianten, Zeit-/Distanzcaps, Phase, Pace-Adapter, Kalender-Resolver, Datenbasis | Testconfig only, 7 Audit-Szenarien, simultane Gates, 400er Matrix |
| C – Adaptation & Preview | AD-01–20, nachvollziehbare Vorschläge, geschützte Diff-Logik, negative Fälle, UI minimale Vorschau nur sicher deaktiviert | keine neue automatische Mutation, keine unautorisierten Writes |
| D – Server-Apply Design | tatsächliche SQL/RPC-/Edge-Kompatibilität, CAS/Owner/Undo, Version-Gates, Migrationsvorschlag | **STOP vor Implementierung neuer DB-Migration/Write-Route**; separates PO-/Architekturreview. Wenn keine neue Migration nötig erscheint, schriftlich nachweisen und trotzdem bestätigte Freigabe einholen. |
| E – nach separater Freigabe | autorisierter Server-Apply, sichere Integration, vollständige DB-/UI-/CI- und Sicherheitsprüfung | ohne Produktivfreigabe weiterhin Draft, neue Policy off, keine live Anwendung |
| F – nach wissenschaftlicher und PO-Abnahme | 9.5e CP-Übersicht/Plan, 9.5f Analyse/Prognosen/Adaptiv, 9.5g Einstellungen/Garmin/Fortschritt, 9.5h Gesamt-QA und gebündelter Rollout | Phase 10 erst nach UI-Abnahme; Kamera 6.23/Garmin-Praxisabnahme getrennt WAITING |

PO darf fachlichen Scope priorisieren; keine medizinischen Freigaben stellvertretend durch KI/PO erfinden. Unter Zeitlimit in Claude nach jedem abgeschlossenen Paket Status, Commit-Hash, verbleibende Arbeit und CI berichten. Nicht alles in einem grossen Rewrite. Änderungen nur auf Branch des Draft-PR #69 nach Head-Kontrolle, kein Merge, kein Deploy, keine Änderung an Actions, die Deploy umgehen oder ermöglichen. Abweichung vom geplanten Umfang begründen, nicht mit verstecktem Feature-Flag allein als „fertig“ deklarieren. Optional separate Arbeitsbranch vom gepinnten Head, wenn aktuelle PR-Änderungen kollidieren; dann Rückfrage vor PR-Wechsel.

## 9. Definition of Done: Entwicklung versus Release

**Konzept S6 DONE:** Mapping sichtbar, Konflikte präzisiert, S1–5 integriert, Testplan, Setup-Prompt und Einschränkungen bereit.
**Entwicklung 9.5d.2 DONE erst wenn:**
- alle relevanten Audit-B1–B12 nachvollziehbar behoben bzw. mit expliziter PO-Freigabe getrennt; reproduzierbar getestet, Legacy- und UI-Funktionsparität erhalten;
- S1-Korrekturen, S2/R, TR, W und AD mit Trace-IDs und Quellen-E/K/H; Metadaten korrekt, keine doppelten Studien-Claims;
- neue Engine erzeugt variierende, ziel-/phasenadäquate Kandidaten statt dauerhafter optionaler Sperre; kein Zwang zu Intervallen; Caps und fehlendes Feedback korrekt;
- vollständige Template- und Akzeptanzmatrix, Langzeit-Simulation, CI und Layoutaudit tatsächlich ausgeführt und Ergebnisse dokumentiert;
- serverseitige Sicherheits- und Versionspfade fachlich/technisch freigegeben, keine unautorisierte Mutation;
- Rollout-, Rückfall- und manuelle Abnahmeanleitung vorhanden, Produktionszustand nicht vorzeitig berührt.

**Release-Gates (alle noch offen):**
1. Fachperson Lauftraining/Sportwissenschaft: H-Dosiswerte, Progression, Taper, Cross-Training und Einsteiger-/Marathonzugang reviewen; individuelle Gültigkeitsgrenzen und Abweichungen protokollieren.
2. Geeignete medizinische Fachprüfung: Safety Copy/Rückkehr- und Abklärungsgrenzen, keine Diagnoseversprechen; DE/EN Notfallhinweise für Scope.
3. PO: Scope 1.0, Zeit-/Distanzcaps, Frequenz-/Konfliktregeln und kontrollierte Opt-in/Preview-UX abnehmen; keine Auto-Steigerung im neuen Standard.
4. Technisch: Migrations-/Apply-Entwurf und alle Autorisierungspfade, Version-Gates, Legacy old-auto-Verhalten und Rollback; gesonderte Freigabe vor Ausführung.
5. Finale UI- und Produktionsfreigabe durch Nutzer erst nach 9.5h.

Keine dieser Voraussetzungen wird durch grüne Unit-Tests, PO-„ok weiter“ oder dieses Dokument ersetzt. releaseApproval FALSE, clinicalSafetyCopy UNAPPROVED, newPolicyAutoApply FALSE.

## 10. Begründete Priorisierung P0–P3
P0: Sicherheit und Integrität, Teilupdate/Version-/Owner-/Undo-Schutz, keine Aktivierung, keine falsche medizinische Freigabe. P1: Beobachtete Basis, echte Typen, Pace-Verwendung, Kalender, Zeit-/Distanzcaps, kontrollierter neuer Qualitätspfad. P2: adaptive Rückmeldungen, repräsentative Referenzen, Planupdate UX, mehr verfügbare Tage, Reason-Codes und DE/EN. P3: Feinschliff und Wissensregisterkorrekturen als nachvollziehbare Doku, Weiterentwicklung (z.B. feinere HRV, strukturierte Segmente via Provider, VO₂max/HF-Zonen/Splits) später nur separat; keine neue Integration jetzt. Die Erkenntnisse S1–S5 bleiben verlinkt, nicht durch diese Kurzspezifikation ersetzt.

**Abschluss:** S1–S6 dokumentarisch vollständig. Keine fachliche Freigabe, keine Implementierung, keine tatsächlichen Testläufe oder CI-Verifikation; lediglich Repository-Dateien/PR-Head lesend geprüft und Template-Summen konzeptionell gegengeprüft. Nächster Schritt: Claude-Code-Auftrag 9.5d.2-A bis C (synth. Testbuild), D als reviewbarer Entwurf, danach STOP und Freigabe.
