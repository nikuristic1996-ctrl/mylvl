# MYLVL – Teststrategie (Stand Phase 7.2b)

Alle Tests verwenden ausschliesslich synthetische Daten. Keine Produktionsdaten, Screenshots, OCR-Rohdaten,
Kameraaufnahmen oder Secrets im Repository oder in CI-Logs.

## Testarten

| Art | Befehl / CI-Job | Backend | Zweck |
|---|---|---|---|
| Unit- und Regeltests | `npm test` (alle `tests/**/*.test.mjs`), CI `peki-checks.yml` u. a. | keines | Fachregeln (EXP, Kamera, OCR, PEKI, Garmin) als reine Funktionen |
| Quelltext-Vertragstests („Regex-Tests“) | Teil von `npm test` | keines | Prüfen Verdrahtung im Quelltext (z. B. `pwaUpdate`, `seasonLifecycle`, `i18n`) |
| **Simulierte Browser-Verhaltenstests** | `npm run test:e2e`, CI `browser-behaviour.yml` | In-Memory-Test-Double | Echter Produktionsbuild in Chromium, Bedienung wie ein Mensch |
| Formular-Browsertest | `tests/importReviewUi.test.mjs` (in `npm test` und `browser-behaviour.yml`) | keines (Harness) | OCR-Prüfbestätigung im echten Importformular |
| **Echte Backend-Integration** | `PHASE2_INTEGRATION=1`, CI `phase6-camera.yml` Job `integration` | lokaler Supabase-Stack + echter Deno-Handler | Idempotenz, Tageslimits, RLS, CORS, Kamera v1–v3 gegen echte SQL-Funktionen |
| Echte Browser-Integration Garmin | CI `garmin-ui-smoke.yml` | lokaler Supabase-Stack, temporäre Nutzer | Authentifizierter Desktop/Mobile-Smoke mit Wegwerfdaten |
| SQL-Fixtures | CI `peki-checks.yml`, `phase6-camera.yml` | Wegwerf-Postgres 17 | Migrationen, Policies, Concurrency |

**Simuliert vs. echt:** Die Tests in `tests/e2e/` laufen gegen `tests/e2e/support/supabaseDouble.mjs`. Das Double
bildet nur den HTTP-Vertrag nach (Auth, PostgREST, RPC, Edge Functions). EXP-Beträge werden dort **nicht neu
implementiert**: das Double ruft den echten, gemeinsamen Servercode (`prepareAward`, `normalizeActivityType`) auf.
SQL-Reservierung, RLS und der Deno-Handler selbst sind nur durch die echten Integrationstests abgedeckt.

## Simulierte Browser-Verhaltenstests (`tests/e2e/`)

`npm run test:e2e` baut die App mit einer lokalen Dummy-URL (`http://127.0.0.1:4799`) und einem nicht geheimen
Dummy-Key, startet einen Server (App + Double auf demselben Ursprung) und Chromium. Alle anderen Hosts sind
blockiert; Tesseract und MediaPipe werden durch lokale Fakes ersetzt; die Kamera ist Chromiums synthetisches
Testbild (`--use-fake-device-for-media-stream`). Laufzeit lokal ca. 1 Minute inkl. Build.

| Datei | Geschützte Funktion |
|---|---|
| `auth-navigation.e2e.mjs` | Magic-Link-Anfrage, Callback mit Token im Hash, Profil-/Fortschrittsladen nur für den eigenen Nutzer, Session-Wiederherstellung, Abmelden; mobile Navigation (390×844) ohne horizontalen Überlauf, mit übersetztem Text und zugänglichem Namen je Link (EN/DE); Desktop-Deep-Links; DE/EN-Umschaltung inkl. `lang` und Persistenz |
| `activity-exp.e2e.mjs` | Manuelle Aktivität ohne EXP; Nose-Counter-Satz mit serverseitig berechneter EXP, Doppelklick → ein Request, Retry → Duplikat ohne zweite Vergabe; Tageslimit; Screenshot-Import mit Pflicht-Prüfbestätigung; Kamera-Diagnosemodus ohne Award-Request |
| `peki.e2e.mjs` | Plan-Builder → Vorschau → Speichern mit Versionsprüfung; Verknüpfung über `peki_complete_linked_workout` ohne EXP; „Verpasst“ und Rückgängig; Adaptiv-Coach fail-closed (Serverschalter aus / Status nicht verfügbar); beide Schalter an (nur im Double) → Anpassung angezeigt; Rückgängig einer Anpassung inkl. `stale`; Nebenläufigkeit: Neuladen der Aktivitäten, späte/ältere Antworten, `evaluate`-Fehler, Abmelden während der Prüfung |
| `garmin-pwa.e2e.mjs` | Garmin-Status gültig/frisch, Fehler, unvollständig, nach 60 s veraltet → Sync gesperrt; beim Öffnen nur `status`-Requests; echter Service-Worker-Update-Hinweis und Anwendung |
| `app-resilience.e2e.mjs` (7.2b) | Seitenfehler bleibt eingegrenzt (`PageErrorBoundary`: Hinweis, Navigation und andere Seiten funktionieren, keine Fehlerdetails/Seitendaten in Oberfläche oder Konsole); lokaler Demo-Modus speichert und übersteht Neuladen ohne Cloud-Schreibzugriff; fehlgeschlagenes Cloud-Laden → Sync-Meldung, App bleibt bedienbar; `mylvl:refresh-cloud-data` lädt Aktivitäten neu; Fortschritts-Leerzustand; PEKI-Speichern gegen einen anderswo geänderten Plan wird abgelehnt (409) und überschreibt ihn nicht |

### Behobene Defekte mit Regressionstests (Phase 7.2a, Fehlerkorrektur)

Die beiden in Phase 7.2a gefundenen Defekte sind behoben; die früheren `todo`-Tests laufen als normale Tests.

1. **Mobile Navigation** (`auth-navigation.e2e.mjs`, „every mobile navigation link has a visible, translated label
   and accessible name“): Die Schlüssel „Home“/„Profile“ fehlten in den Katalogen; ein Typ-Cast in `App.tsx` verdeckte
   das. Die Navigationslabels sind jetzt als `TranslationKey` typisiert, ein fehlender Schlüssel bricht `tsc`. Der Test
   prüft Text und zugänglichen Namen aller sechs Links auf Englisch und Deutsch („Start“, „Profil“).
2. **PEKI-Adaptiv-Anzeige** (`peki.e2e.mjs`): Das `evaluate`-Ergebnis ging verloren, wenn die Aktivitätsliste während
   der Prüfung durch eine gleiche Liste ersetzt wurde. Regressionstests (Antwortverzögerungen im Double):
   - gleiche Liste wird während der Prüfung neu geladen → Meldung und angepasster Plan sichtbar, kein Ladezustand,
     genau ein `evaluate`, nächstes lokales Speichern baut auf dem Serverdokument auf;
   - neue Aktivität während der Prüfung → Ergebnis der ersten Prüfung wird übernommen, genau eine weitere Prüfung
     (`app_open`, `activity_saved`), keine Wiederholungen;
   - späte, ältere Antwort nach einer neueren → neuerer Plan bleibt stehen;
   - `evaluate`-Fehler während eines Neuladens → fail-closed-Meldung, kein Ladezustand, keine Wiederholungsschleife,
     Serverdaten unverändert;
   - Abmelden in einem anderen Tab während der Prüfung → späte Antwort ändert nichts auf der Seite, kein Speichern.

   Drei dieser Tests schlagen gegen den alten Code fehl; die zwei übrigen sichern die neue Übernahmelogik gegen
   Fehlbenutzung ab (der alte Code verwarf diese Antworten pauschal). Das Double kann dafür `evaluate`-Fehler
   (`pekiEvaluateError`) und je Aufruf unterschiedliche Antworten und Verzögerungen (Arrays) liefern. Jeder PEKI-Test
   schliesst seine Browser-Kontexte, damit keine Seite eines früheren Tests weitere Anfragen sendet.

## Phase 7.2b: Refactoring-Schutz

Beim Aufteilen von `App.tsx` lesen die Quelltext-Vertragstests, die früher `src/App.tsx` lasen
(`displayFormat`, `pwaUpdate`, `screenshotDuplicateGuard`, `seasonLifecycle`), den gesamten App-Quelltext über
`tests/support/appSource.mjs`; `pekiPlanFinalization`/`pekiWorkoutMatching` lesen `PekiPage.tsx` zusammen mit
`usePekiCoachState.ts`; `i18n.test.mjs` findet alle `.tsx` unter `src/` rekursiv. Die Prüfungen selbst sind
unverändert. Für die neu geschnittenen Hooks (lokaler Zustand, Cloud-Profil, PEKI-Speichern) und die Error
Boundary gibt es zusätzlich Verhaltenstests in `app-resilience.e2e.mjs`. Die Architekturgrenzen prüft
`tests/architectureBoundaries.test.mjs` (siehe `docs/ARCHITECTURE_BOUNDARIES.md`).

## Verhältnis zu den Regex-Tests

Keine Regex-Tests wurden entfernt oder abgeschwächt. Für folgende Bereiche existiert jetzt mindestens gleichwertiger
Verhaltensschutz; die Regex-Tests bleiben bis zu einer bewussten Ablösung in Phase 7.2b bestehen:

| Regex-/Quelltexttest | Neuer Verhaltenstest |
|---|---|
| `pwaUpdate.test.mjs` (15 Muster) | `garmin-pwa.e2e.mjs` – echter SW-Update-Zyklus |
| `i18n.test.mjs` (Verdrahtung) | `auth-navigation.e2e.mjs` – Umschaltung, `lang`, Persistenz |
| `pekiPlanFinalization.test.mjs` (UI-Teil) | `peki.e2e.mjs` – Verpasst/Rückgängig über die Oberfläche |
| `pekiWorkoutMatching.test.mjs` (UI-Teil) | `peki.e2e.mjs` – Reflexion, Pflichtauswahl, Verknüpfung |
| `pekiPlanFinalization.test.mjs` (Versionsprüfung `p_expected_state`) | `app-resilience.e2e.mjs` – Konflikt 409 lässt den fremden Plan unverändert |
| `seasonLifecycle.test.mjs` (Leerzustand Fortschritt) | `app-resilience.e2e.mjs` – „No activities yet …“ |

Nicht ersetzt (weiterhin nur Quelltextprüfung): `seasonLifecycle.test.mjs` (Season-UI), `screenshotDuplicateGuard`
(UI-Teil), `pekiDisplay`, `pekiSimulation` (UI-Teil).

## Verbleibende Lücken

- Kein Browsertest gegen den echten Supabase-Stack für EXP/PEKI (nur Garmin-Smoke); EXP-Serverlogik ist über
  `phase2.integration` abgedeckt, die Kombination Browser + echte SQL-Funktionen nicht.
- Kamera: nur Diagnose-Pfad mit synthetischem Bild und Fake-Pose-Engine; die echte Zählgenauigkeit bleibt eine
  **Praxisabnahme (WAITING)**. Kamera-EXP-Vergabe aus dem Browser ist nicht e2e-getestet (Server-Seite: `phase2.integration`).
- Google-OAuth, Garmin-Sync/Award-Aktionen, Avatar-Speichern in der Cloud, Season-Ansichten, Offline-Betrieb, Safari/Firefox,
  echte Mobilgeräte.
- Keine Coverage-Messung (Zeilen/Branches) für `src/`.
- Fehler im Aktivitätsdialog (inkl. Kamera) oder in der Shell selbst liegen ausserhalb der Seiten-Error-Boundary.
