# Phase 9.5d.5 – Scientific Engine 2.0.0: Serverintegration und Sicherheitshärtung

Stand: 18.12.2026 · Branch `claude/phase-9-5a-ui-audit` · Draft-PR #69 · **nicht gemergt, nicht deployt, nicht aktiviert**

Verbindlich bleibt das Framework `docs/scientific-training/CP_SCIENTIFIC_FRAMEWORK_S1–S6`. Diese Phase führt **keine
neuen wissenschaftlichen Regeln** ein und ändert **keine H-Parameter**. Sie verlagert die Autorität über
wissenschaftliche Pläne vollständig auf den Server und schliesst die Umgehungswege.

Drei Zustände werden strikt getrennt:

| Zustand | Bedeutung | Stand 9.5d.5 |
|---|---|---|
| **Technisch integrationsbereit** | Code, Proposal, Edge Function und Tests sind vorbereitet und in CI geprüft | ✅ (vorbehaltlich Codex-Review) |
| **Fachlich freigegeben** | sportwissenschaftliche/medizinische Freigabe der Regeln und Texte | ❌ **WAITING** (keine externe Freigabe erfolgt) |
| **Produktiv aktiviert** | Migration angewendet, Edge deployt, Pilotmodus an, Konto freigeschaltet | ❌ **nein** |

## 1. Codex-Befunde (Review auf c7469d4: NO-GO)

| Befund | Prio | Status | Umsetzung |
|---|---|---|---|
| Serverseitige Validierung wissenschaftlicher Pläne fehlt | P1 | ✅ behoben | Edge Function `peki-scientific` berechnet und prüft jeden 2.x-Plan selbst; DB-Guard-Trigger lässt 2.x-Schreibzugriffe nur über `peki_scientific_commit` zu und prüft die Struktur zusätzlich in SQL |
| Kontrollierte Aktivierung und Fachfreigaben fehlen | P2 | ✅ technisch umgesetzt / ⏸ Freigaben WAITING | Global-Modus + Kontofreigabe (nur service_role) + Opt-in; Kill-Switch; Freigabematrix (§11) |
| P0 / P3 | – | keine | – |

### Codex-Nachreview auf 7915815 (18.12.2026)

| Befund | Prio | Status | Umsetzung |
|---|---|---|---|
| Sicherheitscheck der vier Scientific-Tabellen prüft nur 5 Privilegien | P1 | ✅ behoben | `peki-scientific-server-assertions.sql`: alle Tabellenprivilegien der Produktionsversion (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER`, ab PG 17 `MAINTAIN`) für `PUBLIC`, `anon`, `authenticated`, `service_role` per `has_table_privilege`; separate Prüfung direkter PUBLIC-ACL-Einträge; Regressionstests für ein geerbtes `REFERENCES`/`TRIGGER`-Grant und direkte PUBLIC-Grants (`TRIGGER`, `MAINTAIN`); `EXECUTE` aller Scientific-Funktionen für `PUBLIC` geprüft |
| Erstellung mit Warnzeichen/ärztlichem Stopp zeigt nur den allgemeinen Pause-Text | P1 | ✅ behoben | Server liefert `safety` als String; `blockedSafetyState` (`scientificProtocol.ts`) übernimmt ihn validiert, unbekannte Werte → `hold`; Unit- und Browser-Test (Notfalltext sichtbar, nichts gespeichert) |
| Upgrade gespeicherter Legacy-Pläne mit Sonntag–Samstag-Wochen scheitert (`workout_outside_plan_window`) | P2 | ✅ behoben | `mergeWeeks` (`revision.ts`) baut die Wochencontainer Montag–Sonntag nach dem tatsächlichen Workout-Datum neu; Workout-Objekte (IDs, Daten, Status, Feedback, Links) bleiben exakt erhalten; Diff vergleicht nach Kalenderwoche. Repro-Test mit Sonntags-Buckets (Vorschau gültig, geschützte Workouts unverändert, jedes Workout genau einmal, jedes Workout in seiner Woche) |

### Codex-Nachreview 2 auf 18e5232 (18.12.2026)

| Befund | Prio | Status | Umsetzung |
|---|---|---|---|
| Sicherheitsstatus des Plan-Checks (Warnzeichen, ärztlicher Stopp, Beschwerden) blieb in der Karte; «Los geht's» blieb aktiv | P1 | ✅ behoben | `PekiPlanUpgradeCard` meldet den vom Server gelieferten Status (`onSafetyCheck`); `PekiPage` nimmt für die Trainings-CTAs den strengeren Zustand aus gespeichertem Profil und dem heutigen Check-in dieses Plans (`effectiveSafetyState`, `safetyBlocksTraining`). Ein frischer Check-in hebt einen gespeicherten Stopp nie auf. Unit-Test und Browser-Test (schlägt ohne Fix fehl) |
| Reguläre Aktionen «Verpasst», Rücknahme und selbstberichteter Abschluss scheiterten bei 2.x-Plänen, weil sie einen Audit-Eintrag an `plan.adjustments` anhängen | P2 | ✅ behoben | Guard-Trigger (SQL) und Test-Double: das Adjustment-Log ist append-only; zusammen mit einer Statusänderung darf genau ein geprüfter Audit-Eintrag angehängt werden (Schlüssel `id`/`createdAt`/`reason`/`change`, UUID-ID – kann nie wie ein reservierter `peki-adapt:`/`peki-revision:`/`peki-upgrade:`-Eintrag aussehen –, ISO-Zeitstempel, Gründe `missed`, `missed_undone`, `keep_plan`, `reduce_upcoming`, `stop_and_review`, Text ≤ 2000). Gemeinsame Regel `savePathAdjustmentViolation` (`planDocument.ts`); Node-Test mit den echten `markWorkoutMissed`/`undoWorkoutMissed` und acht Manipulationen; SQL-Fixtures (erlaubt: Verpasst + Rücknahme; abgelehnt: reservierte ID, zwei Einträge, ohne Statusänderung, Zusatzfeld, unbekannter Grund, Nicht-ISO-Zeit, umgeschrieben, entfernt) auf PostgreSQL 16 und 17 |

Zusätzlich gefunden und behoben (beide vorbestehend, nur datumsabhängig): Der SQL-Fall «workout removed» entfernte
`weeks[0].workouts[0]`, das bei Planstart am Wochenende leer ist (Testfall war dann wirkungslos), und der Browser-Test
des Upgrades erwartete Scientific-Segmente in der aktuellen Woche, die samstags nur noch Ruhetage enthält.

Konkret geschlossene Angriffswege (je mit Test, siehe §8):

- Direkter Aufruf von `peki_save_coach_state` oder PostgREST-UPDATE mit einem manipulierten 2.x-Plan
  (500 km, 500 min, 20 000 s Qualität, Datum fehlt/null/ungültig/ausserhalb, doppelte IDs, negative/NaN-Werte,
  falsche Arten, manipulierte Status/Links) → Guard-Trigger lehnt ab.
- Upgrade/Downgrade unter derselben `planId` über den Speicherpfad → abgelehnt.
- Browser-Flags/localStorage → aktivieren nichts mehr (Gate entfernt, Aktivierung nur Serverzustand).
- Selbstfreischaltung (`peki_scientific_set_opt_in` ohne Grant, `set_grant`/`set_mode` als authenticated) → abgelehnt.
- Fremde/abgelaufene/veraltete/doppelte Bestätigungen, Konto-übergreifende Request-IDs → abgelehnt.
- Alter `peki_upgrade_plan`-Entwurf (nahm einen Client-Plan entgegen) → ersatzlos entfernt.

## 2. Serverarchitektur

```
Browser (PekiPage / PekiPlanUpgradeCard)
  │  status | preview{kind, requestId, clientEngine, profile*, readiness} | confirm{requestId, clientEngine}
  ▼
Edge Function peki-scientific (verify_jwt; VORBEREITET, NICHT DEPLOYT)
  │  Lesen mit Nutzer-JWT (RLS):  peki_scientific_status · peki_coach_state · peki_read_activity_basis · peki_activity_links
  │  Rechnen:   shared/domain/peki/scientific/*  (dieselben Module wie Client/Tests, Kontext server_pilot)
  │  Prüfen:    serverValidateNext → validateScientificDocument + validateScientificRevision + Invarianten
  │  Schreiben (service_role, SECURITY DEFINER): peki_scientific_store_preview · peki_scientific_commit
  ▼
PostgreSQL (Proposal supabase/proposals/peki_scientific_server_9_5d5.sql, NICHT ANGEWENDET)
  peki_scientific_settings · _access · _access_log · _previews   (RLS an, keine Rechte für anon/authenticated)
  Trigger peki_coach_state_guard_scientific (BEFORE INSERT OR UPDATE, alle Schreibpfade)
```

`*` `profile` nur bei `kind = create`, strikt gewhitelistet. Der Browser sendet **nie** ein Plandokument; die
Vorschau liefert eine Anzeige-Kopie, bestätigt wird die beim Server gespeicherte Kopie (Request-ID).

- **Ein Kern für alle:** `shared/domain/peki/scientific/server.ts` (`handleScientificAction`) läuft identisch in der
  Edge Function (Deno), in Node-Tests und im E2E-Supabase-Double. `planDocument.ts` ist der strukturelle Validator;
  `peki_scientific_document_errors(jsonb, date)` ist sein SQL-Spiegel (Paritätstest über 32 Mutationen, §8).
- **Protokoll-/Versionsvertrag:** `clientEngine` muss `SCIENTIFIC_ENGINE_VERSION` (2.0.0) sein, sonst 409
  `engine_version_mismatch`; der Commit prüft die Engine-Version der Vorschau erneut (MP409 `engine_version`).
  Status liefert `engineVersion`, `configVersion`, `protocol`. Der Client zeigt 2.0.0 nur bei exakter Übereinstimmung.
- **peki-adaptive:** wertet 2.x-Pläne nicht aus (`not_applicable`/`scientific_plan`); die Legacy-Automatik kann
  2.x-Pläne nicht mehr verändern (zusätzlich blockiert der Guard-Trigger `peki-adapt:`-Änderungen an 2.x).
  Wissenschaftliche Anpassungen laufen nur über `kind = revision|undo` mit Vorschau/Bestätigung/CAS. Keine neuen
  Automatik-Befugnisse; `PEKI_AUTO_APPLY_ENABLED` unverändert. Edge-Änderung vorbereitet, **nicht deployt**.

## 3. Aktivitätsdatenfluss

| Quelle | Wie gelesen | Zählt als Belastung | Deduplizierung |
|---|---|---|---|
| Garmin (Server-Sync) | `activities` + `garmin_activity_imports` über `peki_read_activity_basis` | nur vollständige Summary (`dataQuality = complete`), sonst Kontext | `buildActivityTimeline` + `classifyPekiRun`/`probableSameRun`: gleicher Tag, ±3 % Distanz, ±5 % Dauer → einmal gezählt, Grund `DUPLICATE_UNRESOLVED` |
| Screenshot | `activities` | nur `user_confirmed` | wie oben |
| Manuell | `activities` | nur `user_confirmed` | wie oben |

- Zeitfenster: heute (Europe/Zurich) − 62 Tage (`scientificBasisSince`). Server liest selbst; `observedTraining` aus dem
  Client wird verworfen und serverseitig abgeleitet.
- **Fehlende Daten ≠ fehlendes Training:** unvollständige/unbestätigte Einträge sind Kontext, nicht Null-Belastung;
  fehlende Historie führt zu `HISTORY_PARTIAL`/`BASIS_SELF_REPORTED` (vorsichtigere Stufe), nie zu einem «Nachholen».
  Bestätigte Pausen (`confirmedBreakSince`) werden von fehlenden Daten unterschieden (AD-13).
- Fingerprint der Basis wird mit der Vorschau gespeichert; der Commit berechnet ihn neu (MP409 `stale_basis`).
- Keine Änderung an Garmin-Sync, EXP, OCR oder Kamera.

## 4. Validierung

**Eingaben (Edge):** Body-Whitelist je Aktion; Payload ≤ 32 KiB (413); Request-ID `^[A-Za-z0-9_-]{8,80}$`; Profil-
Whitelist mit Typ-/Bereichsregeln (Datum ISO und in der Zukunft ≤ 80 Wochen, Distanz ∈ {5, 10, 21.0975, 42.195},
Tage 0–6 ohne Duplikate, Zahlen endlich und begrenzt); Check-in ohne Client-Zeitstempel (`reportedAt` = Serveruhr).

**Ergebnis (Edge + SQL):** `validateScientificDocument` / `peki_scientific_document_errors`:
Form, Engine-Version 2.x, `planId` (UUID) und `createdAt`, Policy `pilot|approved` (SQL lehnt `test_only` ab),
Wochen fortlaufend, Workout-IDs eindeutig, Datum gültig und im Planfenster, Art gültig, Status/Feedback/Link-Form,
Segmente vollständig mit Summe = Dauer, RPE-Bereiche, Obergrenzen je Ziel (aus `H.longRunAbsoluteCaps`/`H.qualityTimeCaps`,
unverändert): 5 km 90 min/15 km · 10 km 105 min/17 km · HM 145 min/24 km · Marathon 180 min/32 km · Qualität 30 min.
Danach Revision-Invarianten (Historie, Links, Feedback, Anpassungslog, Identität unverändert; nur zukünftige, offene,
ungeschützte Einheiten ändern sich) und die S3–S5-Planinvarianten (Progression, Long Run, Qualitätsvolumen, harte
Tage, Fussball, Beschwerden/Müdigkeit, Deload, Taper/Renndatum, Pace-Plausibilität, Einsteigergrenzen, kein Nachholen).

**Zeit:** Tagesgrenzen Europe/Zurich (`pekiLocalDay`); eine Vorschau gilt nur am selben Zürcher Tag und ≤ 30 min
(`H.previewTtlMinutes`). SQL-NULL: alle Prüfungen sind `coalesce`/`is distinct from`-sicher (Regressionstest 9b).

## 5. Sicherheitsmodell

| Kontrolle | Umsetzung |
|---|---|
| Least Privilege | Nutzer-JWT für Lesen; service_role nur für `store_preview`/`commit`; neue Tabellen ohne Rechte für anon/authenticated/public; alle Funktionen `owner postgres`, `search_path = ''`, EXECUTE explizit |
| Keine Umgehung | Guard-Trigger auf **jedem** Schreibpfad von `peki_coach_state`: 2.x nur mit Commit-Token (zufällige UUID je Vorschau, GUC `mylvl.peki_scientific_commit`); sonst nur Status/Link (mit Link-Zeile)/Feedback; kein Downgrade gleicher `planId` |
| CAS / Atomik | Commit sperrt Zeile, vergleicht Erwartungszustand, Basis-Fingerprint, Links; ein Statement, kein Teilschreiben; Fehler → Rollback |
| Idempotenz | Request-ID je Nutzer eindeutig; zweiter Commit → `replayed: true` ohne Änderung; andere Nutzung derselben ID → 409 |
| Fehlercodes | MP404/MP409/MP410/MP403/MP422 (Meldung = Code); **nie** SQLSTATE-Klasse 40 (PostgREST-Retry) |
| Cross-User | Vorschau-PK `(user_id, request_id)`; Commit über `auth.getUser`-ID; RLS owner-only |
| Housekeeping | `store_preview` löscht Vorschauen des Nutzers, die seit über einem Tag abgelaufen sind |

## 6. Aktivierung (Pilot) und Kill-Switch

- Standard: Engine **1.1.0**, `peki_scientific_settings.mode = 'off'`, `SCIENTIFIC_APPROVAL.releaseApproval = false`.
- Aktiv nur wenn **alle drei**: `mode = 'pilot'` (service_role) **und** Grant für das Konto (service_role,
  `peki_scientific_set_grant`) **und** Opt-in des Nutzers (`peki_scientific_set_opt_in`, nur mit Grant).
- Keine Aktivierung über Build-/Browser-Flags/localStorage. `VITE_PEKI_SCIENTIFIC_PILOT=1` erlaubt einem Build nur,
  den Status abzufragen (verhindert Aufrufe einer nicht deployten Funktion), und gewährt nichts.
- Nachvollziehbar: `peki_scientific_access_log` (mode_off/mode_pilot/grant/revoke/opt_in/opt_out mit Akteur, Zeit).
- **Kill-Switch:** `set_mode('off')` (global, sofort; auch zwischen Vorschau und Bestätigung → MP403) oder
  `set_grant(user, false)` (löscht Opt-in). Bestehende 2.x-Pläne bleiben lesbar und unverändert; **kein Auto-Downgrade**.
- UI: Pilotkarte (Beitreten/Verlassen) nur bei Modus `pilot` + Grant; Hinweis «Pilot: nicht allgemein freigegeben,
  nicht klinisch validiert». Verlassen ändert keinen Plan.

### PO-Pilot (vorbereitet, nicht aktiviert)

Keine Konto-IDs im Repository. Ablauf nach Freigaben (§12): Migration anwenden → `peki-scientific` deployen →
`peki-adaptive` redeployen → als service_role `peki_scientific_set_mode('pilot', '<Akteur>')` und
`peki_scientific_set_grant('<PO-User-UUID aus Supabase-Dashboard>', true, '<Akteur>')` → PO tritt in der App bei.

## 7. Migrations- und Edge-Voraussetzungen

1. Proposal `supabase/proposals/peki_scientific_server_9_5d5.sql` (ersetzt den 9.5d.2-Entwurf `peki_plan_upgrade_9_5d2.sql`)
   – braucht separate Freigabe; nur einzeln anwenden, nie `db push`. Voraussetzung: `peki_read_activity_basis`,
   `peki_activity_links`, `peki_save_coach_state`, `peki_complete_linked_workout` (produktiv vorhanden).
2. Edge Function `peki-scientific` (neu, `verify_jwt = true`, keine neuen Secrets: nutzt `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` wie `peki-adaptive`; CORS-Allowlist wie bestehend).
3. Redeploy `peki-adaptive` (2.x → `not_applicable`).
4. Frontend-Build mit `VITE_PEKI_SCIENTIFIC_PILOT=1` erst nach 1–3.

Reihenfolge ist sicher: Ohne Migration antwortet die Edge Function mit `access_read_failed` (503) und der Client zeigt
nichts; ohne Pilotmodus bleibt alles 1.1.0.

## 8. Tests

| Bereich | Datei | Ergebnis lokal |
|---|---|---|
| Strikte Dokumentvalidierung, alle Codex-P1-Fälle (500 km, 500 min, 20 000 s, Datum fehlt/null/ungültig/ausserhalb, IDs, negative/NaN, Arten, Status/Links) | `tests/pekiScientificDocument.test.mjs` | ✅ |
| Serverkern: Whitelists, Version, Request-ID, Aktivierung, Kill-Switch, Cross-User, Stale State/Basis/Links, Ablauf, Zürcher Tag, Replay, Undo, Parität Client/Server | `tests/pekiScientificServer.test.mjs` | ✅ 16/16 |
| Edge-Handler (CORS, 413, JWT, Fehlercodes, peki-adaptive `not_applicable` für 2.x) | `tests/pekiScientificHandler.test.mjs` | ✅ 7/7 |
| Client-Protokoll (kein Browser-Gate, Status nur vom Server, Payload ohne `observedTraining`/Zeitstempel) | `tests/pekiScientificClient.test.mjs` | ✅ 5/5 |
| Beispielpläne (8 synthetische Profile, deterministisch, Dokument aktuell) | `tests/pekiScientificExamples.test.mjs` | ✅ 3/3 |
| PostgreSQL: Grants, Default off, Selbstfreischaltung, gefälschte Claims, Pilot für ein Konto, direkte Inserts/Saves/gefälschtes Token, Vorschauvalidierung, Commit Cross-User/User-Rolle/Erfolg/Replay, Stale/Ablauf/anderer Tag, Kill-Switch/Revoke, Nebenläufigkeit, Guard auf allen Schreibpfaden für alle Mutationen, Downgrade/Profil/Links, Legacy-Kompatibilität, RLS, Parität TS↔SQL, Access-Log | `tests/fixtures/peki-scientific-server-assertions.sql` (+ Generator `peki-scientific-sql-fixtures.mjs`) | ✅ lokal PG16; CI PG17 |
| Legacy-PEKI-Pfade mit vorher angewendetem Proposal (zweite Wegwerf-DB) | `.github/workflows/peki-checks.yml` | ✅ lokal PG16; CI |
| E2E (Double mit echtem Serverkern): Default off trotz manipulierter Flags, Opt-in, Create/Upgrade/Plan-Check/Undo über Vorschau → Bestätigung, Stale 409, Kill-Switch zwischen Vorschau und Bestätigung, Stopp-Overlay, Replay, direkter 2.x-Save und Commit-RPC abgewiesen | `tests/e2e/peki-scientific.e2e.mjs` | ✅ 7/7 |
| Wiederholt: TR-01–20, W01–24, AD-01–20, 44 A-T, 400er-Matrix, Langzeitsimulationen, Legacy | `tests/pekiScientific*.test.mjs`, `pekiTraining*` | ✅ (in `npm test`) |
| Gesamt | `npm test` · `tsc -b` · `npm run build` · E2E · Deno check (CI) | siehe PR-Bericht |

Kein Test wurde entfernt, übersprungen oder abgeschwächt. Ersetzt wurden nur Tests des entfernten Browser-Gates
(A-T44 alt) durch strengere Server-Gate-Tests und die E2E-Fälle des entfernten `peki_upgrade_plan`.

**Offen (dokumentiert, nicht vorgetäuscht):** Ein Supabase-Stack-Workflow, der den Deno-Handler per HTTP gegen echtes
PostgREST/GoTrue angreift, ist nicht gebaut. Abgedeckt ist dasselbe durch (a) Handler-Tests mit Client-Fakes, (b) die
SQL-Assertions gegen echtes PostgreSQL inkl. Rollen/Claims/Grants und (c) `deno check` in CI.

## 9. Beispielpläne

Siehe [PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md](PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md) (8 synthetische Profile,
Wochenvolumen, Vorlagen, RPE, Pace-Bänder, Long Runs, Gründe; 1.1.0 vs. 2.0.0). Fachlich auffällig und **zur Prüfung**
(keine Regeländerung in dieser Phase):

- *Marathon mit Fussball* (Fussball Di/Do, Match Fr, Lauftage Mo/Mi/Sa): in den ersten 6 Wochen nur kurze lockere
  Läufe (W06, 25 min) und **kein Long Run** – Folge der Fussball-Priorisierung/Abstandsregeln; PO-Entscheid nötig.
- *Marathon mit wenig Historie* (Einsteiger, 12 km/Woche): Plan wird erstellt (Long Run 35–45 min, Einführungsreiz W22);
  Einsteiger-/Marathonzugang ist eine offene Fachfreigabe.
- *Hohe Müdigkeit/leichte Beschwerden*: erste Woche reduziert (`RECOVERY_REDUCE`), ab Woche 2 provisorisch normal –
  erfordert erneuten Check-in vor demanding Einheiten (C09-Horizont).
- *PO-Profil (synthetisch)* mit manuellen Doppelerfassungen von Garmin-Läufen: `DUPLICATE_UNRESOLVED`, einmal gezählt.

## 10. Risiken

| Risiko | Einschätzung | Gegenmassnahme |
|---|---|---|
| Fachliche Regeln/Schwellen nicht validiert | hoch (fachlich) | nur Pilot mit Opt-in, Hinweistext, Freigabematrix WAITING |
| SQL-Validator weicht vom TS-Validator ab | mittel | Paritätstest über 32 Mutationen; Edge prüft zuerst in TS |
| Service-Role-Schlüssel in Edge | bestehend | nur für zwei Definer-RPCs, User-ID aus `auth.getUser` |
| Vorschau-Tabelle wächst | gering | Housekeeping bei jedem Store (abgelaufen > 1 Tag), TTL 30 min |
| Kein HTTP-Integrationstest gegen echten Stack | mittel | SQL- und Handler-Tests; vor Aktivierung Smoke-Test im Pilot |
| Bestehende 2.x-Testpläne aus 9.5d.2 | gering | gab es nur im lokalen Testkontext; Guard lässt `test_only`-Policy in DB nicht zu |

## 11. Freigabematrix

Legende: **Technik** = durch Tests belegt · **PO** = Produktentscheid · **Fach** = sportwissenschaftliche/medizinische
Freigabe. Keine externe Fach- oder Medizinfreigabe hat stattgefunden.

| # | Gegenstand | Technik | PO | Fach/Medizin |
|---|---|---|---|---|
| 1 | H-Parameter (Dosis, Progression, Spike-Ratio) – `doseParameters: CANDIDATE` | ✅ konsistent, Matrix | WAITING | **WAITING** |
| 2 | Evidenzklassen (Malamud, Faude, Scudamore, INTERLIVE) | – | – | **WAITING** |
| 3 | Coaching-Empfehlungen (Vorlagen W01–W24, RPE-Bänder) | ✅ Segmentsummen, Grenzen | WAITING | **WAITING** |
| 4 | Produktheuristiken (25 %-Hinweis, Vorschau-TTL 30 min, 62-Tage-Fenster) | ✅ | WAITING | n/a |
| 5 | Lastprogression / Deload | ✅ Invarianten | WAITING | **WAITING** |
| 6 | Long-Run-Deckel je Ziel | ✅ Server + SQL | WAITING | **WAITING** |
| 7 | Taper / Renndatum | ✅ | WAITING | **WAITING** |
| 8 | Einsteiger- und Marathonzugang; zweite Qualität für X (`REVIEW_REQUIRED`) | ✅ | WAITING | **WAITING** |
| 9 | Fussball-Priorität (siehe Beispiel Marathon+Fussball) | ✅ | **WAITING** | WAITING |
| 10 | Beschwerden / Stopp / Rückkehr, Sicherheitstexte (`clinicalSafetyCopy: UNAPPROVED`) | ✅ Overlay, kein Plan unter Stopp | WAITING | **WAITING (medizinisch)** |
| 11 | Migration `peki_scientific_server_9_5d5.sql` | ✅ PG16/PG17-CI | WAITING | n/a |
| 12 | Deploy `peki-scientific`, Redeploy `peki-adaptive` | ✅ deno check, Handler-Tests | WAITING | n/a |
| 13 | PO-Pilot (Grant + Opt-in) | ✅ | **WAITING** | WAITING |
| 14 | `releaseApproval` (allgemeine Freigabe) | – | **WAITING** | **WAITING** |
| 15 | Unabhängiges Codex-Review 9.5d.5 | – | – | **WAITING** |

## 12. Aktivierungs- und Rollback-Ablauf

1. Codex-Review GO; Freigaben 11–13 (und für Pilotumfang die fachliche Einschätzung, dass ein Opt-in-Pilot vertretbar ist).
2. Merge (separat freizugeben) → Frontend-Build ohne Pilot-Flag (kein sichtbarer Unterschied).
3. Migration einzeln anwenden; `supabase/production-migrations.json` nachführen. Modus bleibt `off`.
4. `peki-scientific` deployen, `peki-adaptive` redeployen. Status-Aufruf prüfen (`active: false`).
5. Build mit `VITE_PEKI_SCIENTIFIC_PILOT=1`; dann `set_mode('pilot')` + Grant für das PO-Konto; PO tritt bei.
6. Beobachten (Access-Log, Previews, Fehlercodes). **Rollback:** `set_mode('off')` (sofort, global) oder Revoke;
   2.x-Pläne bleiben unverändert lesbar; Nutzer können jederzeit einen neuen 1.1.0-Plan erstellen. Ein Rückbau der
   Migration ist nicht nötig, um zu stoppen (Modus off + Trigger schützt weiterhin vor unkontrollierten 2.x-Writes).

## 13. Grenzen dieser Phase

Kein Merge, kein Deployment, keine produktive Migration, keine Produktionsdaten, keine Secrets, keine Aktivierung der
Engine oder der Trainingsautomatik, keine Änderungen an EXP, Garmin-Sync, OCR oder Kamera, kein Force-Push, weder
Phase 9.5e noch Phase 10 begonnen. Kamera-Abnahme 6.23 und die übrigen WAITING-Punkte bleiben unverändert.
