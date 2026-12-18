# Coach Peki – Wissenschaftliche Trainings-Engine 2.0.0 (Phase 9.5d.2, Framework S1–S6)

Status: **Draft-PR #69, nicht gemergt, nicht deployt, nicht produktiv aktiv.** Vorbereitet für das unabhängige
Codex-Review. Grundlage: `docs/scientific-training/` (S1–S6, `CP_CLAUDE_PROMPT_9_5D2.md`).

> **Keine klinische Validierung.** Bestandene Softwaretests zeigen nur, dass der Code die dokumentierten Regeln
> einhält. Sie belegen weder die Wirksamkeit noch die Sicherheit der Trainingsempfehlungen. Alle H-Werte sind
> Produktheuristiken (Kandidaten). Sicherheitstexte und Dosisparameter sind **nicht freigegeben**
> (`SCIENTIFIC_APPROVAL` in `shared/domain/peki/scientific/config.ts`).

Alle Zahlen stammen aus synthetischen Profilen mit fester Referenzzeit (2026-06-10, Europe/Zurich). Es wurden keine
Produktionsdaten gelesen oder verändert. Es wurden keine Migrationen angewendet und keine Secrets, EXP-, Garmin-, OCR- oder
Kamerapfade verändert.

## 1. Architekturentscheid

- **1.2.0 wird nicht weitergeführt, sondern durch einen eigenen Kern ersetzt.** Die Module `pekiPlanUpgrade.ts`,
  `pekiVdot.ts`, `pekiWorkoutLibrary.ts` und `pekiSegments.ts` sind entfernt. `pekiEngine.ts`, `pekiPace.ts` und
  `pekiAdaptation.ts` sind auf dem Stand 1.1.0 von `main`, ergänzt nur um additive Typen und den Versions-Gate
  `isLegacyAdaptablePlan`. Die Verbesserungen aus 1.2.0 sind im neuen Kern umgesetzt:
  - beobachtete Basis statt Pflichtfeld;
  - Workout-Bibliothek mit Segmenten;
  - Abstand zwischen harten Tagen;
  - Long-Run-Deckel;
  - Upgrade mit Vorschau.
- **Produktionsstandard bleibt 1.1.0** (`PEKI_ENGINE_VERSION = "1.1.0"`). Die Engine 2.0.0 läuft nur, wenn
  `scientificPolicyStatus(context).active` gilt. Dafür gibt es zwei Wege:
  - `TEST_ONLY` – in 9.5d.2 Build-Flag + Loopback-Supabase-URL + Geräte-Flag. **Seit 9.5d.5 entfernt:** kein
    Browserpfad kann die Engine mehr aktivieren; stattdessen Serverpilot `server_pilot` (Modus + Grant + Opt-in,
    siehe [PEKI_SCIENTIFIC_SERVER_INTEGRATION_9_5D5.md](PEKI_SCIENTIFIC_SERVER_INTEGRATION_9_5D5.md)). `TEST_ONLY` bleibt
    nur für Unit-Tests;
  - `releaseApproval = true`, nur nach Freigabe.

  Ein Produktionsbuild kann die Bedingung nicht erfüllen (keine Loopback-URL).
- Neuer Kern `shared/domain/peki/scientific/`:

  | Modul | Inhalt |
  |---|---|
  | `config.ts` | Versionen, Freigabe-Gates, alle H-Parameter mit Regeln und Quellen, Reason Codes |
  | `types.ts` | Typen |
  | `library.ts` | W01–W24 mit versionierten Varianten und Segmenten (S4 §4) |
  | `observation.ts` | Ereignismodell, Deduplizierung, lokale Tage, Abdeckung, Basisstufe U/I/R/E/X, Pace-Basis, Spike-Prüfung, sRPE-AU |
  | `safety.ts` | Zustandsautomat stopEmergency > stopMedical > hold > reduced > unknown > normal |
  | `calendar.ts` | Fussball, andere Sportarten, Wettkampf; Konflikt-Resolver |
  | `planner.ts` | Phasen, Taper, Platzierung, Dosis- und Long-Run-Deckel |
  | `revision.ts` | Upgrade-Vorschau, Diff, Staleness, gemeinsame Validierung |
  | `adapt.ts` | AD-06–16, Vorschläge, Undo |

## 2. Soll-Ist-Matrix S1–S6

Legende: ✅ umgesetzt und getestet · 🟡 umgesetzt mit dokumentierter Grenze · ⏸ bewusst offen (Freigabe/Folgepaket).
Spalte «1.2.0» zeigt den Ausgangszustand auf `a83ce441`.

### S1 – Evidenz und Quellenregister

| Soll | 1.2.0 | 2.0.0 | Nachweis |
|---|---|---|---|
| Evidenzklassen E/K/H je Regel | teilweise im Doku-Text | ✅ jede H-Konstante mit `class`, `rules`, `sources`, `note` | `config.ts`, Test «configuration» |
| Bibliografie korrigieren, IDs stabil | – | ✅ Seiler/Kjerland (Glenn Øvrevik, 12 rekrutiert/11 ausgewertet), Kaufmann (Sebastian, Originaltitel), Fredette (Anny), Wang (Zhiqiang), PMCIDs Fredette/Wang/Ribeiro; `PEKI_RESEARCH.md`: Keogh statt Vickers, Smyth & Lawlor statt Doherty | `pekiKnowledge.ts`, `pekiKnowledge.test.mjs` |
| Keine erfundene Präzision, keine Diagnose | teilweise | ✅ Bereiche statt Punktwerte, Freitext wird nie ausgewertet | `scientificDisplay.ts`, TR-19 |
| Evidenzklassen Malamud/Faude/Scudamore/INTERLIVE neu einstufen | – | ⏸ fachliche Einstufung, nicht im Code entschieden | Freigabeliste |

### S2/S3 – Datenmodell, Belastung, Sicherheit

| Soll | 1.2.0 | 2.0.0 | Nachweis |
|---|---|---|---|
| AD-01/02: ein Lauf = ein Ereignis, Garmin/Screenshot-Dedupe, EXP getrennt | teilweise | ✅ | A-T02–A-T04, A-T42, TR-02, A-T05 |
| AD-03: Plan und Ist getrennt, nicht verknüpfter Lauf zählt als Last | ❌ | ✅ | A-T11, TR-12 |
| AD-04: lokale Tage (Zürich, Sommerzeit), keine Zukunftsdaten | 🟡 | ✅ | A-T08/A-T09, AD-04 |
| AD-05: drei Vertrauensachsen statt einer Konfidenz; Pflichtfeld sperrt nicht | 🟡 (Konfidenz) | ✅ `axes.volume/structure/pace` | A-T01, TR-04 |
| AD-06–08: Check-in (Erholung, Beschwerden, Warnzeichen, medizinischer Stopp), Aktualität, monotone Sicherheit | ❌ | ✅ | A-T14–A-T18, TR-01, AD-06 |
| TR-10: Einzellauf-Spike strikt > 1,10 × L30, keine Division durch null | 🟡 | ✅ | A-T25 |
| AD-09/10: Fremdsport mehrdimensional, keine km-Umrechnung, AU nur mit RPE | ❌ | ✅ | A-T22/A-T23, TR-15 |

### S4 – Workout-Bibliothek und Planung

| Soll | 1.2.0 | 2.0.0 | Nachweis |
|---|---|---|---|
| W01–W24 mit Segmenten, n−1 Pausen, Summen nach S6 §5 | 🟡 (eigene Typen) | ✅ | Tests «library» |
| Basisstufen U/I/R/E/X aus beobachteter Basis | ❌ | ✅ | A-T01, Matrix |
| Phasen, Taper 7/7/10/17 Tage, keine Kompression | 🟡 | ✅ | Test «phases», TR-13/TR-14 |
| Qualität: Einführung ≤ 9 min, ≤ 1 pro rollende 7 Tage, Dosisdeckel | 🟡 | ✅ | A-T27, TR-05, Matrix |
| Long Run: Zeit- und Distanzdeckel (absolut und persönlich), 49,1-km-Fall | ❌ (49,1 km) | ✅ | A-T26, TR-11, Audit |
| Harte Tage nie benachbart (auch über Wochengrenzen, Fussball) | ❌ | ✅ | A-T19/A-T20, TR-09 |
| Qualität bei Fussball möglich, nie erzwungen | ❌ (0 bzw. 16 mit Konflikten) | ✅ (8, 0 Konflikte) | Test «football question», Audit |
| Zweite Qualität für X | – | ⏸ `experiencedSecondQuality = REVIEW_REQUIRED` | C12 |
| Pace: Easy aus beobachteter Pace, Wettkampfpace nur aus Referenz derselben Distanz; keine VDOT-Schwellenpace | 🟡 (VDOT) | ✅ | A-T12, TR-07 |

### S5 – Adaptation, Vorschau, Freigabe

| Soll | 1.2.0 | 2.0.0 | Nachweis |
|---|---|---|---|
| AD-14: Reaktionsmatrix (Stopp → nur Overlay; Hold → harte Einheiten streichen; reduced → locker) | 🟡 | ✅ | A-T14, A-T18, A-T30, A-T41 |
| AD-14: kein Nachholen verpasster Einheiten | ✅ | ✅ | A-T13/A-T33 |
| AD-15: Progression nur aus belegter Verträglichkeit (abgeschlossen + Feedback ohne Schmerz), immer nur eine Achse | ❌ | ✅ | A-T28, A-T29, Langzeit |
| AD-16: Änderungsbereich morgen bis heute+6, spätere Einheiten provisorisch | ❌ | ✅ | Matrix (C11) |
| AD-17: keine Automatik (`newPolicyAutoApply = false`), explizite Bestätigung | ✅ | ✅ | Policy-Test |
| AD-18: Preview/Apply mit TTL 30 min, Digest, Basis-Fingerprint, lokalem Tag | 🟡 | ✅ | A-T21/A-T44, A-T05 |
| AD-19: Undo nur solange Ersatz offen und unverknüpft, mit erneuter Sicherheitsprüfung | ❌ | ✅ | A-T37/A-T38 |
| AD-20: Erklärbarkeit (Reason Codes, DE/EN), keine sensiblen Daten in der Historie | 🟡 | ✅ | TR-19, i18n-Test |
| Legacy-Pläne: alte Adaption nur für 1.x, neue Pläne nie durch 6.10.9 | – | ✅ `isLegacyAdaptablePlan` | Test «legacy» |

### S6 – Implementierung, Server, Freigabe

| Soll | 1.2.0 | 2.0.0 | Nachweis |
|---|---|---|---|
| §3 Ergebnisarten planCandidate/needsInput/blocked/policyUnapproved | ❌ | ✅ | Matrix, TR-20 |
| §5 Einheitensummen | – | ✅ | Tests «library» |
| §6.1 CAS, Idempotenz, Schutz der Historie | 🟡 (v1) | ✅ 9.5d.5: `peki_scientific_commit` (Request-ID, Idempotenz, `MP409`), Guard-Trigger auf allen Schreibpfaden | `supabase/proposals/peki_scientific_server_9_5d5.sql`, PG-Assertions |
| §6.1 serverseitige Neuberechnung der wissenschaftlichen Invarianten | ❌ | ✅ 9.5d.5: Edge `peki-scientific` (vorbereitet, nicht deployt) + SQL-Strukturprüfung | `PEKI_SCIENTIFIC_SERVER_INTEGRATION_9_5D5.md` |
| §6.2 Versions-Gate der Automatik | – | ✅ im Code; ⏸ Edge-Redeploy nötig | `pekiAdaptation.ts` |
| §7 Matrix 4 Ziele × 5 Basen × 4 Kalender × 5 Signale = 400 | – | ✅ 400 Kombinationen, alle Invarianten | `pekiScientificMatrix.test.mjs` |
| §9 Freigabe-Gates | – | ✅ alle geschlossen | Policy-Test |
| §10 A-T01–A-T44 | – | ✅ 44/44 zugeordnet (Server-Fälle zusätzlich in PG und E2E) | Abschnitt 4 |

## 3. Vorher/Nachher (synthetische Audit-Szenarien)

Quelle: `node --experimental-strip-types tests/tools/peki-plan-audit.mjs --scientific`.

Für 2.0.0 erzeugt das Audit vier Wochen synthetischer Historie aus den Profilangaben, mit Long Runs von höchstens 60 % der
Woche bei 6 min/km. Diese Annäherung ist bewusst grob. Die Basisstufe ergibt sich aus der beobachteten Basis, nicht aus der
Selbstangabe (S4 §3.4). Ein als «Anfänger» erfasstes Profil mit belegtem Umfang kann deshalb Stufe E erreichen. Der erste
Qualitätsreiz ist dann immer eine Einführung von höchstens 9 min. Den Zugang für Einsteiger und für den Marathon prüft
laut S6 §8 eine Fachperson.

| Szenario | 1.1.0 (heute produktiv) | 2.0.0 |
|---|---|---|
| Fortgeschrittener Marathon (60 km/Woche) | Long Run bis **49,1 km**, 17 Qualität | Stufe X, Long Run 180 min (Deckel), 17 Qualität, 0 benachbarte harte Tage |
| PO-Marathon, Konsistenz 6 | 17 harte Tage direkt nach Long Run | 0 benachbarte harte Tage |
| PO-Marathon (Konsistenzfeld leer) | **0 Qualität** | Stufe E, 17 Qualität, Long Run 90 min |
| Fussball Di/Do, Halbmarathon | 16 Qualität, **16 benachbarte harte Tage** | 8 Qualität (alternierend), 0 Konflikte, Erholungsläufe W06 nach Fussball |
| Schlechte Erholung + Beschwerden | 16 Qualität | **blockiert** (`RECOVERY_HOLD`), kein Plan |
| Erfahren, 10 km, nur beobachtete Historie | 0 Qualität | Stufe E, 16 Qualität |
| Einsteiger 10 km | – | Stufe I, 0 Qualität, W04/W07 |
| Einsteiger Halbmarathon | 0 Qualität, Long Run 8 km | Stufe E (belegter Umfang), Long Run 45 min |
| Fehlende Daten | 0 km Spitze | Stufe I, nur W02 (Gehen/Laufen), keine Qualität |

**Antwort auf die Fussballfrage (1.2.0 = 0 Qualität):** In 1.2.0 blieben bei Fussball am Dienstag und Donnerstag nur
Samstag und Sonntag frei. Diese Tage sind benachbart, und der Long Run belegte einen davon, deshalb war keine Qualität
möglich. 2.0.0 wechselt beim Halbmarathon wochenweise zwischen Long Run und Qualität, ohne harten Nachbartag. Fällt beim
Marathon zusätzlich ein Spiel auf den Sonntag, plant 2.0.0 keine anspruchsvolle Laufeinheit. Das ist korrekt nach
TR-09, braucht aber einen **PO-Entscheid**: Fussball priorisieren oder auf ein Spiel verzichten.

**Long Runs sind über den Plan flach.** Die Engine plant keine vorweggenommene Progression. Wachstum entsteht nur durch
bestätigte Plan-Checks mit Verträglichkeitsnachweis (+5 min pro Schritt, AD-15, C03). Das ist so gewollt, wirkt aber im
Plan statisch und wird in der UI so erklärt.

## 4. Testergebnisse

### Lokal bestanden (Stand dieses Commits)

| Suite | Ergebnis |
|---|---|
| `npx tsc -b` | ✅ ohne Fehler |
| `npm test` (alle Unit-, Regel-, Architektur- und i18n-Tests) | ✅ 965 bestanden, 0 fehlgeschlagen, 21 übersprungen. Die übersprungenen sind die bestehenden Supabase-Integrationstests; sie brauchen eine lokale Supabase-Instanz und laufen in CI |
| davon `pekiScientific.test.mjs` | ✅ 42 Tests: A-T01–A-T44 ohne A-T05/A-T28, TR-01/03/05/10/11, Bibliothek, Policy |
| davon `pekiScientificTrace.test.mjs` | ✅ 19 Tests: A-T05, A-T28, TR-02/04/06–09/12–20, AD-02/03/04/06/12/13/19 |
| davon `pekiScientificMatrix.test.mjs` | ✅ 400 Kombinationen in ca. 0,7 s (304 Plan, 16 needsInput, 80 blockiert), Audit vorher/nachher, Langzeit HM 10 Wochen positiv, 10 km negativ ab Woche 3, Marathon 20 Wochen |
| Legacy-Kompatibilität (`pekiEngine`, `pekiAdaptation`, `pekiAdaptiveHandler`, `pekiTrainingAudit95d1`, `plannedDistanceDisplay`) | ✅ unverändert gegenüber `main` |
| `npm run build` | ✅ |
| PG-Vorschlag v2 + Assertions (lokal PG 16, Wegwerf-DB) | ✅ «peki plan upgrade proposal assertions passed» |
| E2E volle Suite (159 Tests, inkl. `peki-scientific.e2e.mjs` mit 5 Tests) | ✅ 157 im Gesamtlauf; die 2 datumsabhängigen Fälle in `peki.e2e.mjs` nach der Korrektur des Test-Helfers ✅ (PEKI-Dateien erneut: 17/17) |

Abdeckung TR/AD: TR-01–TR-20 und AD-01–AD-20 sind namentlich einem Test zugeordnet. Server-Fälle (A-T35, A-T36, A-T43)
sind zusätzlich durch die PG-Assertions und das E2E-Double abgedeckt.

### CI (GitHub Actions auf `f919bdc`)

Alle Workflows sind grün:
- PEKI checks, inklusive RPC-Vorschlag v2 und Assertions auf PostgreSQL 17;
- Browser-Verhaltenstests und Performance-Basis;
- Supabase-Integration (Wegwerf-Stack);
- Deno-Edge-Prüfungen und authentifizierter Browser-Smoke-Test;
- Kamera-Checks;
- Garmin-Verify. Der Deploy-Job wurde übersprungen, nichts wurde deployt.

Nicht getestet sind die klinische und sportwissenschaftliche Gültigkeit sowie das Verhalten mit realen Nutzerverläufen.

### Während der Umsetzung gefundene und behobene Fehler

- I-Stufe: fest verdrahtetes W07/35 überschritt den 5-km-Distanzdeckel. Jetzt `chooseLong` mit Deckel.
- Ermüdungshinweis erlaubte neue Qualität im Prüfhorizont. Jetzt ausgeschlossen.
- E-Basis ohne Long Run bei D30 < 50 min. Jetzt ist W07 in den E-Long-Varianten.
- Unbekannter Workout-Typ wurde von `validatePlanInvariants` nicht abgewiesen. Jetzt `unknown_template` (TR-06).
- E2E-Helfer `expectShown` in `peki.e2e.mjs` war datumsabhängig. Auf `origin/main` (1.1.0) schlugen zwei Tests am
  18.12.2026 (Freitag) ebenfalls fehl: Die angepasste Einheit lag in der nächsten Woche, während die heutige Einheit
  die «nächste Einheit» war. Der Helfer prüft jetzt auch die nächste Planwoche. Keine Änderung am App-Code.

## 5. Integration im Testkontext

- **Upgrade-Button** (`PekiPlanUpgradeCard`), nur im aktiven Kontext sichtbar:
  - Check-in → Vorschau mit Wochen-Diff, Gründen und Anzahl erhaltener Einheiten → Bestätigung (9.5d.2: RPC
    `peki_upgrade_plan`; **seit 9.5d.5:** Edge `peki-scientific`, Bestätigung nur per Request-ID);
  - `MP409` erzeugt die Meldung «Plan hat sich geändert»;
  - Wiederholung mit derselben Request-ID ist idempotent (`replayed: true`).
- **Plan-Check** für wissenschaftliche Pläne: Vorschläge mit Bestätigung, Sicherheits-Overlay; unter Stopp/Hold ist der
  CTA durch einen Hinweis ersetzt.
- **Kein Umweg über den Save-Pfad:**
  - Client: `isRevisionViaSavePath` blockiert eine Versionsänderung oder neue `peki-upgrade:`/`peki-revision:`-Einträge
    über `save_coach_state`, ebenso `peki-adapt:` auf wissenschaftlichen Plänen.
  - Server (Vorschlag): Trigger `peki_guard_scientific_revision`, der nur Änderungen zulässt, die die RPC per
    `set_config` markiert.
- Bestehende produktive Automatik (`peki-adaptive`, `PEKI_AUTO_APPLY_ENABLED`) ist unverändert. Wissenschaftliche Pläne
  werden durch den Versions-Gate nicht angefasst, sobald die Edge-Funktion neu deployt ist.

## 6. Grenzen

1. Alle H-Werte sind unvalidierte Kandidaten: Deckel, Taperlängen, Faktoren, Spike-Ratio 1,10, TTL, Frische-Fenster.
2. Sicherheitstexte (Warnzeichen, medizinischer Stopp) sind **klinisch nicht freigegeben**.
3. Keine serverseitige Neuberechnung (S6 §6.1). Der SQL-Vorschlag prüft Identität, Historie, CAS, Idempotenz und
   Präfixe, aber keine Dosis- oder Kalenderinvarianten. Diese prüft heute nur der Client mit dem gemeinsamen Validator.
4. Long Runs sind flach geplant; Wachstum nur durch bestätigte Checks.
5. Das Audit nutzt synthetische Historie (Näherung); keine realen Verläufe.
6. Bei Fussball mit Sonntagsspiel und Marathonziel gibt es keine anspruchsvolle Einheit (PO-Entscheid).
7. X erhält höchstens eine Qualität pro 7 Tage, bis die zweite Einheit fachlich freigegeben ist.
8. Wärme, Höhe, GPS-Qualität und Herzfrequenz fliessen nicht in die Dosis ein. Nur Bereiche und Hinweise.

## 7. Aktivierungs- und Rolloutkonzept

1. **Review:** unabhängiges Codex-Review des Draft-PR, Befunde beheben.
2. **Fachliche Freigaben** (Abschnitt 8): H-Parameter, Sicherheitstexte, Einsteiger- und Marathonzugang, Fussball-Entscheid.
3. **Server, Paket D:**
   - SQL-Vorschlag v2 inklusive Guard-Trigger als Migration freigeben und einzeln anwenden;
   - Eintrag in `production-migrations.json`.
4. **Server, Paket E:** Edge-Funktion zur serverseitigen Neuberechnung der Invarianten (S6 §6.1) bauen, testen und
   freigeben. Die RPC ruft danach nur noch mit geprüftem Ergebnis.
5. **Edge-Redeploy `peki-adaptive`** mit Versions-Gate, *vor* dem ersten wissenschaftlichen Plan in Produktion.
6. **Merge** mit `releaseApproval = false`: Code liegt in Produktion, bleibt aber inaktiv. Neue Pläne entstehen weiter
   mit 1.1.0.
7. **Interne Erprobung:** Aktivierung nur für ausgewählte Konten. Das braucht einen separat freizugebenden Mechanismus;
   der heutige Testkontext ist Loopback-only.
8. **Freigabe** (`releaseApproval = true`): Bestehende Pläne bleiben 1.1.0, bis Nutzende das Upgrade bestätigen. Es gibt
   keine Massenmigration und keine automatische Anpassung (`newPolicyAutoApply` bleibt `false`).
9. **Rollback:** `releaseApproval = false` stoppt neue 2.x-Pläne. Bestehende 2.x-Pläne bleiben lesbar. Eine Rückstufung
   auf 1.1.0 geschieht nur durch ein neues Plan-Setup durch die Nutzenden, nie automatisch.

## 8. Erforderliche Freigaben

| # | Freigabe | Art | Status |
|---|---|---|---|
| 1 | Sportwissenschaftliches Review der H-Parameter (Dosis, Progression, Taper, Long-Run-Deckel, Spike-Ratio) | fachlich | offen |
| 2 | Klinische Prüfung der Sicherheitstexte und Stopp-Logik (`clinicalSafetyCopy`) | fachlich/medizinisch | offen |
| 3 | Einsteiger- und Marathonzugang, zweite Qualität für X (`experiencedSecondQuality`) | fachlich | offen |
| 4 | Fussball-Priorisierung (Sonntagsspiel und Marathon) | Produkt (PO) | offen |
| 5 | Evidenzklassen Malamud/Faude/Scudamore/INTERLIVE | fachlich | offen |
| 6 | Migration: `peki_scientific_server_9_5d5.sql` (ersetzt `peki_upgrade_plan` v2) | technisch, Datenbank | offen, **nicht angewendet** |
| 7 | Paket D/E: Edge-Funktion `peki-scientific` für serverseitige Neuberechnung | technisch | 9.5d.5 gebaut, **nicht deployt** |
| 8 | Redeploy `peki-adaptive` (Versions-Gate) | technisch | offen |
| 9 | Mechanismus für kontoweise Erprobung | technisch, Berechtigung | 9.5d.5 gebaut (Modus/Grant/Opt-in), nicht aktiviert |
| 10 | `releaseApproval` | Produkt | offen |
| 11 | Unabhängiges Codex-Review | Prozess | offen |
