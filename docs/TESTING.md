# MYLVL – Teststrategie (Stand Phase 7.2d)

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
| `session-switch.e2e.mjs` (7.2b, Codex-Review P1) | Kontowechsel und verspätete Antworten (zweiter Tab meldet ab/an, das Double hält Antworten zurück): Profil-Laden A → Abmelden → B; Aktivität von A → B (Speicherung landet bei A, B unverändert, kein Dialog/Toast); PEKI-Speichern A → B (B's Plan auf Seite und Server unverändert); Cloud-/Garmin-Refresh A → B inkl. sofort geleerter Ansicht während B lädt; Abmelden während laufender Requests (nichts von A sichtbar oder im lokalen Speicher); neue Sitzung desselben Kontos (über Abmelden und direkt per neuer `session_id`); zwei Ladungen desselben Kontos in umgekehrter Reihenfolge; späte Fehler und `finally`-Pfade von A (kein Fehler-Toast, Ladezustand von B bleibt, PEKI-Seite von B nicht busy). 6 der 8 Tests schlagen gegen den Stand vor der Korrektur (`592cd2e`) fehl; 1 und 5 sichern bereits vorher korrekte Pfade ab. |
| `session-security.e2e.mjs` (7.2b, zweites Codex-Review) | Jeder Request bleibt bei seiner Anmeldung. „Gehaltener Wechsel“: der erste Tab hält die Auth-Nachricht von supabase-js kurz zurück, sodass B schon im Speicher steht, während der Tab noch A zeigt (reales, sonst sehr kurzes Fenster). Fälle: 1 für A vorbereitetes PEKI-`evaluate` → B (kein Request mit B-Token, B's und A's Plan unverändert); 2 automatische Anpassung von A, Antwort nach B's Anmeldung (Änderung nur bei A, nichts auf B's Seite; beide Schalter an); 3a/3b PEKI-Undo vorbereitet bzw. gesendet; 4a Garmin-Sync während der Status-Nachprüfung, 4b Garmin-Vergabe vorbereitet bzw. gesendet; 5 Garmin-Status/Importzeilen (MutationObserver: nie Zeilen von A zusammen mit B im DOM); 6 Prognose-Verlauf nach Snapshot-Speicherung; 7 Abmelden + neue Anmeldung derselben Benutzer-ID (neue `session_id`); 8 Token-Refresh (gleiche `session_id`, laufende Antwort wird angezeigt, kein Neuladen); 9 späte Fehler und `finally` von A (Garmin-Vorschau, PEKI-Simulation); 10 vor dem Wechsel gesendeter Sync (läuft mit A's Token). Geprüft werden die Identität (Benutzer und `session_id`) des Authorization-Headers jedes Requests, die simulierten Server-Schreibvorgänge und die sichtbare UI. 6 der 12 Tests (1, 3a, 4a, 4b, 6, 7) schlagen gegen `d3768a1` fehl und reproduzieren damit die Befunde. |
| `app-resilience.e2e.mjs` (7.2b) | Seitenfehler bleibt eingegrenzt (`PageErrorBoundary`: Hinweis, Navigation und andere Seiten funktionieren, keine Fehlerdetails/Seitendaten in Oberfläche oder Konsole); lokaler Demo-Modus speichert und übersteht Neuladen ohne Cloud-Schreibzugriff; fehlgeschlagenes Cloud-Laden → Sync-Meldung, App bleibt bedienbar; `mylvl:refresh-cloud-data` lädt Aktivitäten neu; Fortschritts-Leerzustand; PEKI-Speichern gegen einen anderswo geänderten Plan wird abgelehnt (seit 7.2d wie in Produktion HTTP 400 mit `MP409`) und überschreibt ihn nicht |
| `lazy-loading.e2e.mjs` (7.2c) | Code-Splitting: die Übersicht lädt keinen Seiten-, Kamera- oder Zweitsprachen-Chunk; jeder Deep Link (6 Seiten, mobil) öffnet direkt und lädt nur seinen Seiten-Chunk; Platzhalter beim Deep Link; Navigation während ein Chunk lädt (aktuelle Seite bleibt, letzter Klick gewinnt); Deutsch lädt nur den deutschen Katalog, Umschalten lädt Englisch einmal, nach Neuladen nur Englisch; Katalog nicht ladbar → Sprache bleibt, Hinweis, erneuter Versuch klappt; Seiten-Chunk nicht ladbar → eingegrenzter Hinweis, andere Seiten gehen, „Erneut versuchen“ lädt; veralteter Chunk nach Deployment (404, nie HTML) → „MYLVL neu laden“; Nasenzähler-Chunk erst beim Öffnen, Ladefehler bleibt im Dialog; offline nach dem ersten Besuch alle Seiten und die andere Sprache aus dem Precache, auch ein neuer Tab; offener Tab öffnet bei wartender neuer Version weiter Seiten aus seinem Precache; Kontowechsel während eine Seite lädt → nur das neue Konto sichtbar, kein Request für A; (7.2d) schnelle Sprachwechsel: wiederholte Wahl während des Downloads und Verlassen der Seite → ein Download, Sprache überall angewendet, danach fünf Wechsel ohne Warten → letzte Wahl gilt, `lang`/Speicher konsistent, kein Hinweis |
| `cloud-load.e2e.mjs` (7.2d) | Cloud-Laden mit expliziten Spalten (Aktivitäten ohne `metadata`/`user_id`, nur `metadata->demo`; Buchungen ohne `metadata`), Demo-Kennzeichen kommt an; Saison-Archivierung nur beim ersten Laden je Anmeldung und nicht bei Aktualisierungen, nach Neuladen wieder; an der Saisongrenze archiviert die Aktualisierung vor dem Lesen von `season_history`; zweites Konto archiviert für sich |
| `prod-smoke-dry-run.e2e.mjs` (7.2d) | Probelauf des deaktivierten Produktions-Smoke-Tests gegen das Double (21 Tests, Cross-Origin: App `localhost`, Supabase `127.0.0.1`): falsche Supabase-/App-URLs ohne Anfrage abgewiesen; Redirects nicht verfolgt bzw. blockiert; Tokenrotation, fehlgeschlagene Erneuerung und anderswo beendete Sitzung; paginierte und widersprüchliche Prüfsummen-Lesevorgänge; Testkonto 15/15 ohne Schreibzugriff, kein `OPTIONS` beim Double, Saison-Archivierung nur lokal beantwortet, Logout nachgewiesen, keine E-Mail/ID/Tokens im Log; fehlende/ungültige ID ohne Anfrage abgewiesen; fremde ID mit Markierung und richtige ID ohne Markierung abgewiesen (mit Logout); PEKI-Prüfung blockiert; serverseitige Änderung per Prüfsumme erkannt; Netzwerkfehler, Browser-Startfehler, Zeitlimit, SIGTERM und fehlgeschlagener Logout machen den Lauf rot (mit Logout); Secret-Key abgelehnt; ohne Freischaltung nichts |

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

## Uhrzeit in Browser-Tests (Phase 9.5c)

- Die App rechnet «heute» im Kalendertag Europe/Zurich. `localDay(offset)` in `tests/e2e/support/harness.mjs`
  liefert deshalb den Zürich-Tag, nicht das UTC-Datum (vorher schlugen Datums-Tests zwischen 23 und 24 Uhr UTC fehl).
- Tests, deren Daten relativ zu «jetzt» liegen (z. B. «vor 3 Minuten», laufende Woche), fixieren die Browseruhr mit
  `pinClock(context, zurichNoonAnchor())`: 12:00 Uhr Zürich des zuletzt vergangenen Mittags (sommerzeitkorrekt).
  Testdaten werden relativ zu demselben Anker erzeugt; so liegt kein Zeitstempel über einer Mitternachtsgrenze, egal
  wann CI läuft. Timer laufen weiter (`clock.setFixedTime`).

## Test-Double: verzögerte Antworten und Sitzungen

`supabaseDouble.mjs` kann Antworten verzögern, bevor (`delays`) oder nachdem (`responseDelays`, Antwort wird bei
Ankunft berechnet und spät gesendet) die Daten gelesen werden – als Zahl, als Liste je Aufruf oder als Funktion der
Benutzer-ID. `restErrors` liefert 500 für eine Tabelle, wahlweise nur für einen Benutzer. Tokens tragen wie bei
Supabase einen `session_id`-Claim (neu je Anmeldung, beim Refresh gleich); jeder aufgezeichnete Request enthält
`userId` und `sessionId` des tatsächlich gesendeten Authorization-Headers. `functionErrors` lässt einzelne
Edge-Function-Aktionen (wahlweise nur für einen Benutzer) mit 500 antworten. Mit `garminConfigured` unterstützt das
Double die Garmin-Inhaberaktionen (Vorschau, Vergabe, Sync, Verknüpfen, Löschen) und protokolliert simulierte
Schreibvorgänge mit dem Benutzer des Tokens in `garminWrites`; Garmin selbst wird nie angesprochen. Der Harness legt
die Anmeldung einmal je Browser-Kontext an, damit ein zweiter Tab Ab-/Anmeldungen des ersten sieht.

## Edge-Paketierung (nicht deployend)

`node tests/tools/edge-packaging-check.mjs --cli <supabase> [--deno <deno>]` (CI: `phase6-camera.yml`) – siehe
`docs/ARCHITECTURE_BOUNDARIES.md`, Abschnitt „Edge Functions und Deployment“.

## Phase 7.2b: Refactoring-Schutz

Beim Aufteilen von `App.tsx` lesen die Quelltext-Vertragstests, die früher `src/App.tsx` lasen
(`displayFormat`, `pwaUpdate`, `screenshotDuplicateGuard`, `seasonLifecycle`), den gesamten App-Quelltext über
`tests/support/appSource.mjs`; `pekiPlanFinalization`/`pekiWorkoutMatching` lesen `PekiPage.tsx` zusammen mit
`usePekiCoachState.ts`; `i18n.test.mjs` findet alle `.tsx` unter `src/` rekursiv. Die Prüfungen selbst sind
unverändert. Für die neu geschnittenen Hooks (lokaler Zustand, Cloud-Profil, PEKI-Speichern) und die Error
Boundary gibt es zusätzlich Verhaltenstests in `app-resilience.e2e.mjs`. Die Architekturgrenzen prüft
`tests/architectureBoundaries.test.mjs` (siehe `docs/ARCHITECTURE_BOUNDARIES.md`).

## Phase 7.2c: Code-Splitting und Caching

- `tests/codeSplitting.test.mjs` prüft die statische Importhülle von `src/main.tsx` (keine Seiten ausser der
  Übersicht, kein PEKI, keine Kamera, kein OCR, kein Garmin, keine Sprachkataloge), die `lazyRoute`-Einbindung, dass
  Kataloge nur über `loadCatalog()` geladen werden, den Katalog-Preload in `index.html`, die Cache-Regeln in
  `vercel.json` (nur `/assets/*` langlebig, fehlende Assets kein HTML) und die spätere Service-Worker-Registrierung.
- Unit-Tests, die beide Sprachen synchron brauchen, rufen `installAllCatalogs()` aus `src/i18n/catalogs.ts` auf.
  Die Aufteilung der Kataloge wurde einmalig gegen den alten Stand verglichen: alle 1’399 Keys mit identischem
  deutschem und englischem Text, `pekiCopy` identisch; neu sind 5 Keys (Ladehinweis, Chunk-Fehler, Sprachfehler).
- Der e2e-Server liefert wie Vercel für fehlende `/assets/*` ein 404.
- Messwerkzeug: `node tests/tools/perf-compare.mjs [--root=<checkout>] [--runs=7] [--cache=immutable|revalidate]`
  (Ergebnisse in `docs/PERFORMANCE_BASELINE.md`); `tests/tools/bundle-composition.mjs` zeigt die Modulgrössen je Chunk.

## Phase 7.2d: Backend-Feinschliff und Abschluss

- **Neue Unit-/Vertragstests:**
  - `cloudDataLoad.test.mjs`: Die ausgewählten Spalten existieren im Schema. Die Ansicht deckt alle Felder ab, die
    `activityFromDatabaseRow` liest; die Abbildung ist gleichwertig mit dem vollen Datensatz. Regeln der
    Saison-Archivierung.
  - `postgrestRetrySafety.test.mjs`: Keine SQL-Funktion löst einen Fehlercode der Klasse 40 aus (Vorfall
    13.12.2026). `peki_save_coach_state` unterscheidet sich vom Original nur im Code `MP409`.
  - `productionMigrationMapping.test.mjs`: Alle 22 Produktionsmigrationen sind zugeordnet; der Hotfix trägt seine
    Produktionsversion. Der RLS-Vorschlag ist keine Migration und betrifft nur die 7 Advisor-Policies.
  - `productionSmokeTemplate.test.mjs`: Die Smoke-Vorlage bleibt inaktiv, und das Skript behält seine
    Schutzmechanismen (erwartete Auth-ID, kein `process.exit`, Logout nach jedem Lauf).
  - `productionSmokeGuard.test.mjs`: alle Regeln des Smoke-Request-Wächters (Standard-Sperre; EXP-, Garmin-, PEKI-,
    Tabellen- und Auth-Schreibzugriffe blockiert; Archivierung lokal beantwortet; enge CORS-Preflight-Regel positiv und
    negativ; zwei verschiedene Ursprünge Pflicht; nur Methode und Pfad im Log).
  - `productionSmokeConfig.test.mjs`: Das Smoke-Passwort geht nur an `https://frkkkzzippiaklonpkuw.supabase.co`
    (falsche Domain, Subdomain, Port, Benutzerinfo, Pfad, Lookalikes → abgewiesen); lokaler Modus nur per Argument und
    Loopback.
  - `supabaseDoubleAuth.test.mjs`: Refresh-Token-Rotation des Doubles wie GoTrue (gleichzeitige Erneuerung,
    Wiederverwendung widerruft die Sitzung, Logout, fremd beendete Sitzung).
  - `codeSplitting.test.mjs`: Beide Messwerkzeuge zählen den vorgeladenen Sprachkatalog automatisch mit.
- **Bindung von Anfragen an die Sitzung, robuster geprüft** (`pwaUpdate.test.mjs` plus
  `findUnpinnedSupabaseCalls` in `tests/support/appSource.mjs`):
  - Erkannt werden `.from`, `.rpc`, `.schema` und `functions.invoke`, mit beliebiger Anführung, Variablen oder
    Typargument.
  - Die Aufrufkette wird mit Klammer- und String-Erkennung bis zum Ende des Ausdrucks gelesen; vorher endete sie am
    ersten Semikolon.
  - Direkte `/rest/v1`- und `/functions/v1`-URLs werden gemeldet. `requestForScope` allein gilt nicht als
    gebunden.
  - Ein Selbsttest mit 10 ungebundenen und 5 gebundenen Beispielen prüft den Checker.
- **Sitzungswechsel ohne unbehandelte Ablehnungen:**
  - `session-switch.e2e.mjs` und `session-security.e2e.mjs` sammeln `pageerror` in allen Tabs und verlangen nach
    jedem Test eine leere Liste. Unbehandelte Promise-Ablehnungen (z. B. `SessionChangedError`) fallen so auf.
  - Der Harness legt Anmeldedaten nur noch auf dem App-Ursprung ab; auf neuen `about:blank`-Tabs warf er vorher
    selbst Fehler.
- **Test-Double:**
  - `peki_save_coach_state`-Konflikt wie in Produktion (HTTP 400, `MP409`).
  - PostgREST-Projektion (`select` mit Alias und `->`-Pfad liefert nur die gewählten Spalten).
  - Passwort-Grant für synthetische Konten, Logout mit Widerruf der Sitzung, simulierte Verbindungsabbrüche
    (`networkErrors`) und 5 weitere eigene Tabellen für die Smoke-Prüfsumme (nur für den Smoke-Probelauf).
  - Refresh-Token-Rotation wie GoTrue (Wiederverwendungsfenster, Widerruf bei Wiederverwendung), CORS-Header,
    `limit`/`offset`, `Prefer: count=exact` mit `Content-Range`, `max-rows`, mehrspaltige Sortierung, simulierte
    Redirects.
- **Werkzeug:** `node --experimental-strip-types tests/tools/request-profile.mjs [--json out.json]` misst Anfragen
  und Bytes je Schritt gegen das Double (nach `npm run test:e2e`-Build). Ergebnisse in `PERFORMANCE_BASELINE.md`.
- Der Produktions-Smoke-Test selbst (`tests/prod-smoke/production-smoke.mjs`) gehört nicht zu `npm test`; Konzept in
  [PRODUCTION_SMOKE_TESTS.md](PRODUCTION_SMOKE_TESTS.md).

## Verhältnis zu den Regex-Tests

Keine Regex-Tests wurden entfernt oder abgeschwächt. Für folgende Bereiche existiert jetzt mindestens gleichwertiger
Verhaltensschutz; die Regex-Tests bleiben bis zu einer bewussten Ablösung in Phase 7.2b bestehen:

| Regex-/Quelltexttest | Neuer Verhaltenstest |
|---|---|
| `pwaUpdate.test.mjs` (15 Muster) | `garmin-pwa.e2e.mjs` – echter SW-Update-Zyklus |
| `i18n.test.mjs` (Verdrahtung) | `auth-navigation.e2e.mjs` – Umschaltung, `lang`, Persistenz |
| `pekiPlanFinalization.test.mjs` (UI-Teil) | `peki.e2e.mjs` – Verpasst/Rückgängig über die Oberfläche |
| `pekiWorkoutMatching.test.mjs` (UI-Teil) | `peki.e2e.mjs` – Reflexion, Pflichtauswahl, Verknüpfung |
| `pekiPlanFinalization.test.mjs` (Versionsprüfung `p_expected_state`) | `app-resilience.e2e.mjs` – Konflikt (`MP409`) lässt den fremden Plan unverändert |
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
- Kein automatischer angemeldeter Test gegen Produktion (Konzept und Vorlage fertig, Aktivierung braucht Nutzeraktionen; Backlog B-2).
