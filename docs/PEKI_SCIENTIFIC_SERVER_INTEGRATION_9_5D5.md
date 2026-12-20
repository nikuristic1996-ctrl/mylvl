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

### Abschluss offener technischer Punkte (19.12.2026, nach Codex «no major issues» auf f68054b)

Ausgangslage: Produktion läuft mit `peki-adaptive` v7. Diese Version kennt 2.x-Pläne nicht und würde sie wie 1.x-Pläne
auswerten (aus dem live gelesenen Code). Für den Zeitraum zwischen Migration und Neu-Deploy wurde deshalb geprüft:

| Punkt | Ergebnis | Beleg |
|---|---|---|
| Alter Apply-Pfad (`peki_apply_adaptation`) gegen 2.x | Gegenprobe ohne Guard: `applied` (also sonst anwendbar). Mit Guard: `22023`, Plan, `updated_at`, `adjustments` und `peki_adaptation_events` unverändert; ein Wiederholungsversuch scheitert erneut (das Event-Insert wird mit dem Aufruf zurückgerollt). Jede Hälfte der Änderung wird auf Speicherpfad und Tabellenschreibzugriff abgelehnt; `service_role` hat kein Schreibrecht auf die Tabelle | `tests/fixtures/peki-scientific-legacy-path-assertions.sql` (neu, in CI), PG16 + PG17 |
| Undo-Sicherheit (`peki_revert_adaptation`) | Ein Legacy-Event des früheren 1.x-Plans liefert nach dem Upgrade `stale`. Gefälschte Events, die den 2.x-Plan unter derselben Identität auf 1.x zurücksetzen (`a scientific plan is not downgraded`) oder strukturell ändern würden, werden abgelehnt; `reverted_at` bleibt leer. Zusätzlich antwortet der neue Handler bei 2.x-Plänen `not_applicable` und benutzt dafür keinen Service-Role-Client | dieselbe SQL-Datei; `tests/pekiAdaptiveHandler.test.mjs`; E2E |
| HTTP 409 (`apply_failed`) im Browser | Fail-closed-Meldung, keine Erfolgsmeldung, kein Retry-Loop, Plan unverändert | `tests/e2e/peki.e2e.mjs` (Double antwortet 409) |
| Statusanzeige der alten Automatik bei 2.x | Die Karte zeigt «Die automatischen Planänderungen der bisherigen Engine gelten nicht für diesen Plan» und den Verweis auf den Plan-Check. Es gibt keinen Schalter und keine Status-, Review-, Verlauf- oder Undo-Aufrufe an `peki-adaptive`. Antwortet der Server trotzdem `not_applicable`, erscheint dieselbe Meldung (früher «Es waren keine Planänderungen nötig»). Der Browser-Test schlägt ohne die Korrektur fehl | `PekiAdaptivePreview.tsx`, `tests/e2e/peki-scientific.e2e.mjs` |
| HTTP-Integrationstest gegen isolierten Stack | Für Merge und Migration nicht erforderlich, siehe Entscheid in §8 | – |
| Rollout-Reihenfolge | vereinheitlicht in §12 (vorher widersprachen sich §7 und §12) | §12 |

Konkret geschlossene Angriffswege (je mit Test, siehe §8):

- Direkter Aufruf von `peki_save_coach_state` oder PostgREST-UPDATE mit einem manipulierten 2.x-Plan
  (500 km, 500 min, 20 000 s Qualität, Datum fehlt/null/ungültig/ausserhalb, doppelte IDs, negative/NaN-Werte,
  falsche Arten, manipulierte Status/Links) → Guard-Trigger lehnt ab.
- Upgrade/Downgrade unter derselben `planId` über den Speicherpfad → abgelehnt.
- Browser-Flags/localStorage → aktivieren nichts mehr (Gate entfernt, Aktivierung nur Serverzustand).
- Selbstfreischaltung (`peki_scientific_set_opt_in` ohne Grant, `set_grant`/`set_mode` als authenticated) → abgelehnt.
- Fremde/abgelaufene/veraltete/doppelte Bestätigungen, Konto-übergreifende Request-IDs → abgelehnt.
- Alter `peki_upgrade_plan`-Entwurf (nahm einen Client-Plan entgegen) → ersatzlos entfernt.

### Codex-Nachreview 3 auf a928ab5 (19.12.2026): 1× P1, 2× P2 – behoben in Phase 9.5d.6a

| Befund | Ursache | Lösung | Tests |
|---|---|---|---|
| **P1** SQL-Sicherheitsprüfung unvollständig (nur Teil-EXECUTE-Prüfungen, kein Owner/`SECURITY DEFINER`/`search_path`) | `peki-scientific-server-assertions.sql` prüfte einzelne Funktionen und Rollen | Neue vollständige Prüfung über alle 14 neuen Funktionen (exakte Signaturen, keine zusätzlichen Überladungen) und die geänderte `peki_guard_plan_identity()`: Owner `postgres`, `SECURITY DEFINER` genau für Einstiegspunkte, `access_of` und Guard, sonst `INVOKER`, `proconfig` exakt `{search_path=""}`, EXECUTE-Allowlist für PUBLIC/anon/authenticated/service_role wirksam (`has_function_privilege`, also inkl. PUBLIC und geerbter Rollen) **und** direkt (ACL: keine fremden Grantees, kein PUBLIC-Eintrag, keine Grant-Option), Guard-Trigger gebunden und aktiv. Keine Berechtigung erweitert | `tests/fixtures/peki-scientific-function-security-assertions.sql`: Basisprüfung + 25 Negativproben (direkte und geerbte Grants auf `access_of`/`commit`, PUBLIC-Grants, gekreuzte Rollen, fehlender Pflicht-Grant, Grant-Option, falscher Owner, DEFINER/INVOKER vertauscht, `search_path` öffentlich/fehlend/Zusatz-Config, fremde Überladung, deaktivierter Trigger, Identitäts-Guard als DEFINER oder mit Client-Grant); jede Probe wird erkannt und zurückgesetzt. PG16.15 + PG17.12, CI |
| **P2** Garmin-Historienimporte (`garmin-import:*`) liessen sich bei 2.x-Plänen nicht verknüpfen | Der Guard verlangte für jeden neuen Link eine `peki_activity_links`-Zeile; die hat nur echte `activities`-Zeilen (FK) | **Sichere serverseitige Verknüpfung im bestehenden Guard** (keine neue Tabelle, keine Aktivität, kein EXP): ein neuer Link `garmin-import:<id>` wird nur akzeptiert, wenn die eigene Importzeile (`user_id = new.user_id`) existiert und so geeignet ist, wie die Client-Auswahl es verlangt: Laufen, `complete`, plausibel (0,2–100 km, ≤ 600 min, 2,5–20 min/km), nicht in der Zukunft, nicht mit einer MYLVL-Aktivität zusammengeführt (dann wird jene über `peki_complete_linked_workout` verknüpft), keine Duplikatsignale (`possible_duplicate_count`, `duplicate_review`/`duplicate_suppressed`) und kein unverknüpfter MYLVL-Lauf desselben Zürcher Tages, der wie derselbe Lauf aussieht. Jeder Lauf höchstens einmal im Plan; ein später zusammengeführter Import kann nicht über die MYLVL-Aktivität doppelt zählen. Client bietet bei 2.x nur Importe an, die der Server akzeptiert (`scientificGarminLinkHeldBack`); lehnt der Server trotzdem ab (z. B. Duplikatsignal nach dem Laden), wird nichts gespeichert und das Feedback kann ohne Lauf gespeichert werden | `tests/fixtures/peki-scientific-garmin-link-assertions.sql` (geeigneter Import, Abschluss ohne Link, fremd/unbekannt/manipuliert, zusammengeführt, Duplikate, kein Lauf, partiell, unplausibel, Zukunft, doppelt, Link ändern/entfernen, spätere Zusammenführung, Garmin mit `activities`-Zeile über RPC, Import in Aktivitätsbasis, Legacy 1.1.0 unverändert); `tests/pekiWorkoutMatching.test.mjs` (Client = Guard-Spiegel); `tests/e2e/peki-scientific.e2e.mjs` |
| **P2** Upgrade von Legacy-Plänen ohne `planId` scheiterte (`plan_identity`) | 2.x verlangt eine UUID; die Identität alter Pläne ist `createdAt`; der produktive Identitäts-Trigger verbot jede Ergänzung | **Servergesteuerte erstmalige UUID:** `peki-scientific` vergibt bei der Upgrade-Vorschau eine UUID nur, wenn `planId` fehlt (`assignPlanId`); sie ist Teil der gespeicherten Vorschau, also identisch bei Bestätigung und Replay. TS (`isPlanIdAssignment`), SQL-Commit (gleiche Planidentität für die Link-Prüfung), Guard-Trigger (nur mit Commit-Token, Vorschau `kind = 'upgrade'`, `expected_state` = alter Zustand) und `peki_guard_plan_identity()` (enger Zusatzfall: `planId` fehlt → UUID, `createdAt` und Historie gleich, neues Dokument 2.x, nur während des Commit-Tokens) sind konsistent. Eine vorhandene `planId` wird nie ersetzt; jeder andere Weg bleibt abgelehnt | `tests/fixtures/peki-scientific-planid-upgrade-assertions.sql` (Vorschau → Bestätigung, Replay, zweite Vorschau stale, Speicherpfad/Tabellenschreibzugriff/gefälschtes Token/falsche Art/geändertes `createdAt` abgelehnt, `planId` danach unveränderlich, Undo-Sicherheit, vorhandene `planId` bleibt); Gegenprobe mit dem unveränderten Produktions-Trigger schlägt fehl; `tests/pekiScientificServer.test.mjs`; `tests/e2e/peki-scientific.e2e.mjs` |

Grenzen der Lösungen:
- Garmin: Der Server ist in einem Punkt strenger als die bisherige Auswahl: Auch ein **unbestätigter** MYLVL-Lauf
  desselben Tages, der wie derselbe Lauf aussieht, hält den Import zurück (fail-closed). Solche Importe zählen
  weiterhin als Trainingshistorie für Planerstellung und Anpassung (`peki_read_activity_basis`), werden bei 2.x aber
  nicht zur Verknüpfung angeboten. Zusammengeführte Importe werden über die MYLVL-Aktivität verknüpft.
- planId: Nur ein **fehlender** `planId`-Schlüssel wird ergänzt. Ein vorhandener, aber ungültiger Wert (z. B. leer)
  wird nicht repariert; das Upgrade lehnt dann ab (Produktion 19.12.2026: 1/1 Plan hat eine gültige `planId`).
- Die Änderung an `peki_guard_plan_identity()` betrifft eine produktive Funktion; Rollback im Proposal-Kopf
  (ursprünglichen Block aus `20261210120000_peki_adaptation_safety.sql` erneut ausführen).
- Nebenbei korrigiert: Der Test-Spiegel des Guards (`tests/support/scientificDbFake.mjs`) bildet jetzt auch den
  produktiven Identitäts-Trigger ab. Ein bestehender Unit-Test erzeugte dabei einen Ersatzplan mit erledigten Einheiten,
  den die Produktion ebenso ablehnen würde; der Test verwendet jetzt einen frischen Ersatzplan wie produktiv verlangt.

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
| Least Privilege | Nutzer-JWT für Lesen; service_role nur für `store_preview`/`commit`; neue Tabellen ohne Rechte für anon/authenticated/public; alle Funktionen `owner postgres`, `search_path = ''`, EXECUTE explizit; vollständig geprüft inkl. Negativproben (9.5d.6a) |
| Links bei 2.x | MYLVL-Aktivität nur mit `peki_activity_links`-Zeile; Garmin-Historienimport nur bei eigener, geeigneter Importzeile (9.5d.6a); jeder Lauf höchstens einmal |
| Planidentität | `planId`/`createdAt` unveränderlich; einzige Ausnahme: erstmalige UUID für Pläne ohne `planId` im bestätigten Upgrade (9.5d.6a) |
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
   `peki_activity_links`, `peki_save_coach_state`, `peki_complete_linked_workout` (produktiv vorhanden, 19.12.2026 geprüft:
   24 Migrationen, keine wissenschaftlichen Objekte).
2. Edge Function `peki-scientific` (neu, `verify_jwt = true`, keine neuen Secrets: nutzt `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` wie `peki-adaptive`; CORS-Allowlist wie bestehend).
3. Redeploy `peki-adaptive` vom gemergten `main` (2.x → `not_applicable`, auch für Undo).
4. Frontend-Build mit `VITE_PEKI_SCIENTIFIC_PILOT=1` erst nach 1–3.

Deployment-Wege (geprüft 19.12.2026): Der einzige geschützte Produktions-Workflow (`garmin-edge-deploy.yml`) deployt nur
`garmin-personal`. Migrationen und die Edge Functions `peki-adaptive`/`peki-scientific` werden manuell über Supabase
MCP/CLI eingespielt; kein Workflow erzwingt eine Reihenfolge. Massgebend ist daher die Reihenfolge in §12. Vercel
deployt nur `main` (`vercel.json`).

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

| Alter Automatikpfad gegen 2.x: Apply (Gegenprobe ohne Guard, mit Guard abgelehnt, nichts geschrieben, Retry), Teiländerungen auf allen Schreibpfaden, Undo (Legacy-Event stale, gefälschter Downgrade/Strukturwechsel abgelehnt) | `tests/fixtures/peki-scientific-legacy-path-assertions.sql` | ✅ lokal PG16.15 + PG17.12; CI |
| `peki-adaptive` Undo bei 2.x: `not_applicable` ohne RPC und ohne Service-Role-Client; Lesefehler fail-closed (503) | `tests/pekiAdaptiveHandler.test.mjs` | ✅ |
| E2E: 409 `apply_failed` fail-closed; alte Automatikkarte bei 2.x (Hinweis, kein Schalter, keine Legacy-Aufrufe, gefälschtes Undo `not_applicable`) | `tests/e2e/peki.e2e.mjs`, `tests/e2e/peki-scientific.e2e.mjs` | ✅ |

| 9.5d.6a P1: vollständige Funktionssicherheit (14 Funktionen + Identitäts-Guard: Owner, DEFINER/INVOKER, `search_path`, EXECUTE wirksam und direkt) mit 25 Negativproben | `tests/fixtures/peki-scientific-function-security-assertions.sql` | ✅ lokal PG16.15 + PG17.12; CI |
| 9.5d.6a P2 Garmin: Abschluss mit Garmin-Historienimport bei 2.x, Abschluss ohne Link, fremde/manipulierte IDs, Duplikate, Doppelnutzung, spätere Zusammenführung, Garmin mit `activities`-Zeile, Aktivitätsbasis, Legacy 1.1.0 | `tests/fixtures/peki-scientific-garmin-link-assertions.sql`, `tests/pekiWorkoutMatching.test.mjs`, E2E | ✅ |
| 9.5d.6a P2 planId: Upgrade ohne `planId` (Vorschau/Bestätigung/CAS/Replay, Ablehnung aller anderen Wege, Undo, vorhandene `planId`) | `tests/fixtures/peki-scientific-planid-upgrade-assertions.sql`, `tests/pekiScientificServer.test.mjs`, E2E | ✅ |

**Entscheid HTTP-Integrationstest (19.12.2026):** Ein Workflow, der `peki-scientific` per HTTP gegen echtes
PostgREST/GoTrue im isolierten Stack aufruft (Muster: `award-activity` in `phase6-camera.yml`), ist **für Merge und
Migration nicht erforderlich**. Begründung:
- Was ein solcher Test zusätzlich zeigen würde, ist anderweitig belegt:
  - RPC-Namen und Parameter von Handler und SQL stimmen überein (statisch geprüft: `peki_scientific_status`,
    `peki_read_activity_basis`, `peki_scientific_store_preview`, `peki_scientific_commit`).
  - Die Rollenprüfung über `request.jwt.claim.role` oder `request.jwt.claims` ist identisch mit
    `peki_apply_adaptation`, und diese Funktion läuft produktiv über PostgREST.
  - Eigene SQLSTATE-Codes (MPxxx) werden über PostgREST und supabase-js produktiv schon ausgewertet (`MP409`, Phase 7.2a).
  - Die Datenbankseite selbst ist durch die SQL-Prüfungen auf echtem PostgreSQL abgedeckt.
- Restrisiko: Fehler würden sich als 4xx/5xx zeigen, nicht als Datenschaden. Der Guard und der Default `off` bleiben wirksam.
- Ersatz ist ein **Pflicht-Smoke nach dem Deploy bei Modus `off`** (§12, Schritt 5: `status` liefert `active: false`,
  `preview` liefert 403) und der erste Pilotlauf mit Kill-Switch.

Ein echter Stack-Test bleibt eine sinnvolle Ergänzung vor einer **allgemeinen** Freigabe (`releaseApproval`).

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
| Kein HTTP-Integrationstest gegen echten Stack | gering bis mittel | Entscheid §8; Pflicht-Smoke bei Modus off (§12 Schritt 5); Stack-Test vor `releaseApproval` |
| `peki-adaptive` v7 (live) kennt 2.x nicht | mittel ohne Neu-Deploy | Neu-Deploy vor der Migration (§12 Schritt 3); Guard lehnt v7-Apply und -Undo auf 2.x ab (SQL-Test) |
| Server-Schalter `PEKI_AUTO_APPLY_ENABLED` in Produktion nicht frisch bestätigt (Doku: `true`) | unabhängig von 9.5d.5 | vor dem Rollout klären (Dashboard); bis dahin persönliche Automatik nicht einschalten |
| Garmin-Verknüpfung bei 2.x strenger als die bisherige Auswahl (auch unbestätigte Doppelerfassungen halten zurück) | gering | Import zählt weiter als Historie; Abschluss mit Feedback ohne Lauf möglich; Client bietet nur Akzeptiertes an |
| Proposal ändert die produktive Funktion `peki_guard_plan_identity()` (enger Zusatzfall) | gering | nur mit Commit-Token + Upgrade-Vorschau; SQL-Gegenproben; Rollback-Block im Proposal-Kopf |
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
| 15 | Unabhängiges Codex-Review 9.5d.5 | ✅ «no major issues» auf f68054b; auf a928ab5 1× P1 + 2× P2, in 9.5d.6a behoben | – | Nachreview für den finalen Head nötig (vom PO separat beauftragt) |
| 16 | Klärung Server-Schalter `PEKI_AUTO_APPLY_ENABLED` (Produktion) | – | **WAITING** | n/a |

## 12. Aktivierungs- und Rollback-Ablauf (verbindliche Reihenfolge, Stand 19.12.2026)

Jeder Schritt braucht eine eigene, ausdrückliche Freigabe. Ein Schritt beginnt erst, wenn der vorherige geprüft ist.

| # | Schritt | Freigabe | Prüfung danach | Rückweg |
|---|---|---|---|---|
| 0 | Fachliche Freigaben für einen Opt-in-Pilot (Matrix 1–3, 5–8, 10), PO-Entscheide (9, 13), Klärung 16 | Fach/Medizin, PO | Matrix aktualisiert | – |
| 1 | Codex-Nachreview auf dem finalen Head: keine relevanten Befunde | – | PR-Kommentar | – |
| 2 | **Merge** (Squash) → Vercel baut `main`. Vorher prüfen: `VITE_PEKI_SCIENTIFIC_PILOT` ist in Vercel Production **nicht** gesetzt | Merge | Vercel READY; 1.x-Plan, Automatikkarte und Plan-Ansicht unverändert | Vercel-Rollback (separate Freigabe) |
| 3 | **Neu-Deploy `peki-adaptive`** vom gemergten `main`-Commit. Funktioniert ohne Migration und schliesst die v7-Lücke, bevor 2.x-Pläne möglich sind | Deployment | Version > 7, `status` antwortet wie bisher | vorherige Version erneut deployen |
| 4 | **Migration** `peki_scientific_server_9_5d5.sql` einzeln anwenden (nie `db push`), danach `production-migrations.json` per Folge-PR nachführen. Modus bleibt `off` | Migration | 0 Fehler; 4 Tabellen, Trigger aktiv, Modus `off`, 0 Grants; 1.x-Speichern funktioniert | Rollback-Skript im Proposal-Kopf (Trigger zuerst; `peki_guard_plan_identity()` aus der Migration 20261210120000 wiederherstellen); zum Stoppen nicht nötig |
| 5 | **Deploy `peki-scientific`** (`verify_jwt = true`) vom selben `main`-Commit, dann Pflicht-Smoke: `status` → `active: false`, `preview` → 403 | Deployment | Smoke grün, keine Laufzeitfehler | Funktion löschen oder Modus `off` |
| 6 | Frontend-Build mit `VITE_PEKI_SCIENTIFIC_PILOT=1` (Vercel-Umgebungsvariable, danach Redeploy von `main`) | Konfiguration | Pilotkarte nur mit Grant sichtbar | Variable entfernen, Redeploy |
| 7 | **Pilot-Aktivierung:** als service_role `peki_scientific_set_mode('pilot', …)` und `peki_scientific_set_grant('<PO-Konto>', true, …)`; PO tritt in der App selbst bei | Pilot | Access-Log `mode_pilot`, `grant`, `opt_in` | `set_mode('off')` (sofort, global) oder Revoke |
| 8 | Beobachten (Access-Log, Previews, Fehlercodes, Laufzeitfehler) | – | – | wie 7 |

Nicht Teil dieses Ablaufs: `releaseApproval` (allgemeine Freigabe) und jede Änderung an `PEKI_AUTO_APPLY_ENABLED`.
2.x-Pläne bleiben nach einem Stopp unverändert lesbar, und Nutzer können jederzeit einen neuen 1.1.0-Plan erstellen.

## 13. Konsolidierte Freigabe-Checkliste (Stand 19.12.2026)

Technisch ist nichts mehr offen. Es fehlen nur noch die folgenden Freigaben, und keine davon ist erteilt.

**Sportwissenschaft (Fachperson):**
- [ ] H-Parameter: Dosis, Progression, Spike-Ratio (`doseParameters: CANDIDATE`)
- [ ] Evidenzklassen der Quellen (Malamud, Faude, Scudamore, INTERLIVE)
- [ ] Vorlagen W01–W24 und RPE-Bänder
- [ ] Lastprogression und Deload
- [ ] Long-Run-Deckel je Ziel
- [ ] Taper und Renndatum
- [ ] Zugang für Einsteiger und Marathon; zweite Qualitätseinheit (`REVIEW_REQUIRED`)

**Medizin (ärztliche Fachperson):**
- [ ] Regeln für Beschwerden, Stopp und Rückkehr
- [ ] Sicherheits- und Notfalltexte (`clinicalSafetyCopy: UNAPPROVED`)
- [ ] Einschätzung, ob ein Opt-in-Pilot mit Hinweis «nicht klinisch validiert» vertretbar ist

**Product Owner:**
- [ ] Fussball-Priorität: Im Beispiel Marathon plus Fussball gibt es in den ersten 6 Wochen keinen Long Run. Ist das gewollt?
- [ ] Ob ein Einsteiger-Marathon mit wenig Historie einen Plan erhalten darf
- [ ] Pilotumfang: Konten, Dauer, Opt-in-Text, Abbruchkriterien
- [ ] Produktheuristiken: 25 %-Hinweis, Vorschau-TTL 30 min, 62-Tage-Fenster
- [ ] Klärung Server-Schalter `PEKI_AUTO_APPLY_ENABLED` in Produktion (unabhängig von 9.5d.5)

**Technisch, je Schritt in §12:**
- [ ] Codex-Nachreview auf dem finalen Head (nach 9.5d.6a, vom PO separat beauftragt)
- [ ] Migration enthält die Änderung an `peki_guard_plan_identity()` (9.5d.6a): mit der Migrationsfreigabe ausdrücklich mitfreigeben
- [ ] Merge
- [ ] Neu-Deploy `peki-adaptive`
- [ ] Migration
- [ ] Deploy `peki-scientific` und Smoke-Test
- [ ] Pilot-Flag im Frontend
- [ ] Pilot-Aktivierung (Modus und Grant)
- [ ] Später: `releaseApproval`, davor ein Stack-Integrationstest

## 14. Grenzen dieser Phase

Kein Merge, kein Deployment, keine produktive Migration, keine Produktionsdaten, keine Secrets, keine Aktivierung der
Engine oder der Trainingsautomatik, keine Änderungen an EXP, Garmin-Sync, OCR oder Kamera, kein Force-Push, weder
Phase 9.5e noch Phase 10 begonnen. Kamera-Abnahme 6.23 und die übrigen WAITING-Punkte bleiben unverändert.
