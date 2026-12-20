# Automatische, angemeldete Smoke-Tests gegen Produktion – Konzept (Phase 7.2d)

**Status:** Konzept, Vorlage und Probelauf fertig, nach zwei Codex-Reviews zu PR #64 überarbeitet (Read-only-Garantie,
feste Konto-ID, Cleanup, Environment-Schutz; danach CORS-Preflights, feste Produktions-Origins, vollständige
Prüfsumme, realistische Tokenrotation). **Nicht aktiv, Aktivierung gesperrt.** Es gibt noch kein Testkonto,
keine Secrets und keine aktive Workflow-Datei. Auth wurde nicht konfiguriert. Für die Aktivierung braucht es die
**verbindliche Aktivierungs-Checkliste** unten vollständig und eine ausdrückliche Freigabe.

## Ziel

Nach jedem Produktionsdeployment, oder bei Bedarf, soll ein angemeldeter Durchlauf zeigen: die echte App auf
`https://mylvl-chi.vercel.app` mit dem echten Supabase-Backend lädt alle Seiten angemeldet, ohne Fehler und ohne
irgendetwas zu schreiben.

## Anforderungen und Umsetzung

| Anforderung | Umsetzung |
|---|---|
| Echte Produktionsdomain und echtes Backend, Passwort nur an das echte Backend | Beide Ziele sind im Code fest: App `https://mylvl-chi.vercel.app`, Supabase `https://frkkkzzippiaklonpkuw.supabase.co` (`tests/prod-smoke/config.mjs`). Siehe Abschnitt „Feste Ziele“. Nur der Publishable Key kommt als Environment-Variable; er ist ohnehin im ausgelieferten Bundle öffentlich |
| Eigenes, fest gebundenes Testkonto | Zwei Prüfungen **vor dem Öffnen der App**, beide müssen stimmen (sonst Exit 3 und Logout): (1) die Supabase-Auth-User-ID der Anmeldung – sowohl in der Token-Antwort als auch in der Server-Antwort von `GET /auth/v1/user` – ist genau `PROD_SMOKE_EXPECTED_USER_ID`; (2) das eigene Profil trägt den Benutzernamen **„MYLVL Smoke Test“**. Die ID ist Pflicht, hat keinen Standardwert und wird vor jeder Netzwerkanfrage als UUID geprüft (fehlt oder ungültig → Exit 2, keine Anmeldung). Ein persönliches Konto, das zufällig oder falsch konfiguriert denselben Benutzernamen trägt, wird an der ID abgewiesen |
| Kein service_role-Key, auch nicht im Browser | Nur der Publishable Key. Das Skript lehnt `service_role` und `sb_secret_…` ab (Exit 2); kein Admin-Endpunkt, keine RLS-, Auth- oder JWT-Umgehung |
| Keine Zugangsdaten in Repo, Logs oder Artefakten | E-Mail und Passwort nur als Secrets des Environments. Token (auch erneuerte), Nutzer-ID und E-Mail werden in den GitHub-Logs mit `::add-mask::` maskiert. Ausgegeben werden nur feste Texte, Statuscodes, Methoden und Pfade – nie Seitentext, Antwortkörper, Query-Strings oder fremde Fehlermeldungen. Keine Traces, Screenshots, Videos oder Artefakte (das Repo ist öffentlich, Logs auch) |
| RLS, JWT und Auth nicht umgehen | Echte Anmeldung über Supabase Auth (Passwort-Grant des Testkontos). Alle Anfragen laufen mit dessen JWT unter RLS |
| Strikt lesend (keine EXP-Vergabe, kein Garmin-Sync, keine Trainingsanpassung, keine Saison-Archivierung) | Siehe Abschnitt „Read-only-Garantie“: Request-Wächter mit Standard-Sperre, lokale Antwort für die Saison-Archivierung, Daten-Prüfsumme vorher/nachher. Jeder blockierte Versuch lässt den Lauf fehlschlagen |
| Keine Auswirkung auf das persönliche Konto | anderes Konto, feste ID plus Markierung, RLS |
| Sichere Sitzung und Cleanup | Kurzlebige Sitzung nur für diesen Lauf, im frischen Browser-Kontext, Service Worker blockiert. Siehe Abschnitt „Sitzung und Cleanup“ |
| Keine laufenden Kosten | Öffentliches Repo: GitHub-gehostete Standard-Runner sind kostenlos. Nur manuell gestartet (`workflow_dispatch`), kein Zeitplan. Supabase: +1 aktiver Nutzer pro Monat im Free-Kontingent. Kein kostenpflichtiger Mail-, Monitoring- oder Staging-Dienst |

## Erreichbarkeit aus GitHub Actions und Auth-Methode

- **Erreichbarkeit:** Domain und Supabase-API sind öffentlich über HTTPS erreichbar, ohne Vercel-Schutz für die
  Produktionsdomain. GitHub-gehostete Runner erreichen beide. Aus dieser Sandbox sind beide Hosts gesperrt; deshalb
  wurde der Weg mit einem lokalen Probelauf gegen das Test-Double geprüft (siehe Abschnitt „Prüfung“).
- **Gewählte Auth-Methode: E-Mail mit Passwort für das Testkonto.**
  - Die App selbst meldet nur per E-Mail-Code an. Für eine automatisierte Anmeldung wäre ein Postfach-Zugriff nötig,
    also ein Mail-Dienst (Kosten, zusätzliche Zugangsdaten).
  - Ein Passwort-Login über die Auth-API ist ein regulärer Weg von Supabase: echtes JWT, unter RLS, ohne
    Admin-Rechte.
  - Das Passwort existiert nur für das Testkonto: lang, zufällig, nur als Environment-Secret.
- **Verworfen:**
  - E-Mail-Code mit Mail-API (Kosten, weiterer Dienst).
  - Mit dem service_role-Key erzeugte Magic Links (verlangt den Admin-Key in CI).
  - Langlebige, kopierte Refresh-Tokens (laufen ab und rotieren; riskant bei einem Leck).

## Feste Ziele: das Passwort geht nur an die Produktions-Supabase

- **Vor jeder Netzwerkanfrage** bestimmt `resolveOrigins` (`tests/prod-smoke/config.mjs`, unit-getestet) beide
  Ursprünge. Im Produktionsbetrieb sind es feste Konstanten. Ein gesetztes `PROD_SMOKE_SUPABASE_URL` oder
  `PROD_SMOKE_BASE_URL` muss **zeichengenau** dem festen Wert entsprechen (höchstens ein abschliessender `/`). Es
  gibt kein URL-Parsing, das einen Benutzerinfo-Teil, einen anderen Port, eine Subdomain, einen Pfad, eine Query oder
  einen ähnlich aussehenden Host akzeptieren könnte. Jede Abweichung: Exit 2, keine Anfrage, also auch kein
  Passwort-Grant. Die Workflow-Vorlage setzt diese Variablen gar nicht.
- **Keine Weiterleitungen:** Die Anfragen des Skripts laufen mit `redirect: "error"`. Eine 3xx-Antwort, auch auf den
  Passwort-Grant, bricht ab, statt Passwort oder Token an ein anderes Ziel zu senden. Browser-Anfragen schickt der
  Wächter mit `route.fetch({ maxRedirects: 0 })`; eine Weiterleitung wird als Verstoss gezählt und nicht verfolgt.
  Ohne diese Massnahme hätte ein Weiterleitungsziel den Wächter umgangen: Playwright ruft den Route-Handler nur für
  die erste URL einer Weiterleitungskette auf. Nach jedem Seitenaufruf muss die Seite auf dem App-Ursprung liegen.
- **Lokaler Probelaufmodus** nur für das Test-Double:
  - nur mit dem Kommandozeilen-Argument `--local-test-double`. Eine Environment-Variable oder -Einstellung kann ihn
    nicht einschalten; die Workflow-Vorlage startet das Skript ohne Argument (Vertragstest);
  - dann nur Loopback-Ursprünge der Form `http://127.0.0.1:<port>` oder `http://localhost:<port>`, und zwei
    verschiedene. Selbst wenn jemand den Modus in einem Workflow einschalten würde, verliesse das Passwort den
    Runner nicht.

## Read-only-Garantie und ihre Grenzen

**Problem (Codex P1):** Die App ruft beim ersten Cloud-Laden einer Anmeldung `archive_my_ended_seasons` auf. Die
Funktion ist `SECURITY DEFINER` und kann in `season_history` schreiben. Bricht man den Aufruf ab, wirft
`loadCloudData` einen Fehler und die App lädt nicht.

**Lösung, ohne App-, Backend- oder Datenbankänderung:** Alles geschieht im Test-Runner (Playwright) ausserhalb der App:

1. **Request-Wächter** (`tests/prod-smoke/guard.mjs`, reine Funktion, einzeln unit-getestet). Er gilt für jede
   Anfrage jedes Ursprungs. Standard ist **blockieren**. Durch kommen nur:
   - App-Ursprung: `GET`/`HEAD` (Seiten und Assets).
   - Supabase-REST: `GET`/`HEAD` nur auf einfache Tabellenpfade `/rest/v1/<tabelle>` (unter RLS lesend).
   - RPC: nur `POST /rest/v1/rpc/get_my_progression_stats` (`language sql stable security invoker`, liest nur).
   - Auth: nur `GET /auth/v1/user` und `POST /auth/v1/token?grant_type=refresh_token` (Token-Erneuerung durch
     supabase-js).
   - Edge Functions: nur `POST` mit genau dem Körper `{"action":"status"}` an `garmin-personal`, `peki-adaptive` und (seit 9.5d.5, nachweislich nur lesend) `peki-scientific`.
     Im Quelltext geprüft: beide Status-Aktionen lesen nur (Garmin: lesende Abfragen, für fremde Konten 403 vor
     jeder Aktion; PEKI: liest den gespeicherten Zustand mit dem Nutzer-JWT). Zusätzliche Felder werden blockiert.
   - Alles andere wird abgebrochen und als Verstoss gezählt, unter anderem: jede andere RPC
     (`peki_save_coach_state`, `peki_complete_linked_workout`, unbekannte), jeder `POST`/`PATCH`/`PUT`/`DELETE`/
     `OPTIONS` auf Tabellen, `award-activity`, alle anderen Garmin-Aktionen (`sync`, `connect`, `clear`,
     `award_pending`, `preview_awards` …), PEKI `evaluate`/`revert`/`preview`, Logout/Signup/Passwort-Grant aus dem
     Browser, Storage, Realtime, WebSockets (`routeWebSocket`), fremde Hosts, URLs mit Zugangsdaten,
     Weiterleitungen. App und Supabase müssen verschiedene Ursprünge sein, sonst blockiert der Wächter alles.
   - **CORS-Preflights:** Siehe Abschnitt „CORS-Preflights“.
2. **Saison-Archivierung lokal beantwortet:** Der Wächter beantwortet `POST /rest/v1/rpc/archive_my_ended_seasons` im
   Browser mit `0` („nichts archiviert“). Die Anfrage verlässt den Browser nie; die App lädt normal weiter. Das Log
   zählt diese lokalen Antworten.
3. **Daten-Prüfsumme (zweite, unabhängige Prüfung):** Vor dem Start des Browsers und nach dem Schliessen liest das
   Skript alle 16 Tabellen, die das Testkonto unter RLS lesen darf (`profiles`, `activities`,
   `experience_transactions`, `user_progress`, `season_history`, `season_progress`, `user_cosmetic_rewards`,
   `activity_award_attempts`, `daily_step_settlements`, `permanent_level_history`, `garmin_activity_imports`,
   `garmin_sync_state`, `peki_coach_state`, `peki_adaptation_events`, `peki_activity_links`,
   `peki_race_forecast_snapshots`) und vergleicht SHA-256-Summen.
   - **Vollständig:** jede Tabelle sortiert nach ihrem Primärschlüssel (in Produktion gelesen, nur Schema), Seite für
     Seite (`limit` 500, `offset`) mit `Prefer: count=exact`. Der `Content-Range` jeder Seite muss zu den gelieferten
     Zeilen passen, und am Ende muss die Zeilenzahl der gemeldeten Gesamtzahl entsprechen. Eine kleinere
     Serverbegrenzung (`max-rows`) führt nur zu mehr Seiten, nie zu stillschweigend fehlenden Zeilen.
   - **Fehler:** fehlgeschlagene, unvollständige oder widersprüchliche Leseabfragen, eine leere Seite vor dem Ende
     und mehr als 20 000 Zeilen pro Tabelle brechen den Lauf ab (rot).
   - **Deterministisch:** jede Zeile als kanonisches JSON (Schlüssel sortiert), Zeilen sortiert, je Tabelle SHA-256,
     danach über alle Tabellen in fester Reihenfolge.
   - **Aufwand:** vier Tabellen parallel. Für das fast leere Testkonto sind es 16 Anfragen pro Durchgang (32 pro Lauf)
     mit wenigen Kilobyte; im Probelauf dauert ein Durchgang wenige Millisekunden, gegen Produktion erwartet etwa vier
     Netzwerk-Umläufe (deutlich unter einer Sekunde). Das Log nennt Anfragen, Zeilen und Dauer (nur Zahlen).
   - **Was sie nicht ist:** **kein atomarer Datenbank-Snapshot** (die Tabellen werden nacheinander ausserhalb einer
     Transaktion gelesen) und **kein Beweis, dass sich keine Produktionsdaten geändert haben**: Sie sieht nur die
     RLS-lesbaren Zeilen des Testkontos. Der Request-Wächter bleibt die **primäre** Sicherheitsschicht.
4. **Kein Testmodus in der App:** Es gibt keinen URL-, Browser- oder App-Parameter, der Schreibzugriffe abschaltet
   oder Prüfungen umgeht. Die App ist unverändert; über die öffentliche URL lässt sich nichts missbrauchen.

**Ergebnisregel:** Der Lauf ist nur grün, wenn kein Verstoss gezählt wurde, die Prüfsumme gleich ist, alle Seiten
angemeldet laden und der Logout nachweislich wirkte. Ein ausgeführter oder versuchter fachlicher Schreibzugriff kann
nie zu einem Erfolg führen.

**Verbleibende Grenzen (bewusst, dokumentiert):**

- **Auth-Schreibvorgänge sind unvermeidbar:** Anmeldung, Token-Erneuerung und Logout ändern Supabase-Auth-Tabellen
  (Sitzung, Refresh-Tokens, `last_sign_in_at`, Audit-Log) des Testkontos. Das sind keine Fachdaten.
- **Die App versucht die Archivierung weiterhin:** Sie wird nur abgefangen. Abgelaufene Saisons des Testkontos werden
  durch den Smoke-Test also nie archiviert; die Seiten zeigen den Zustand ohne Archivierung.
- **Die Prüfsumme sieht nur RLS-lesbare Tabellen des Testkontos.** Server-interne Tabellen (z. B. Garmin-Tokens,
  Rate-Limits) sieht sie nicht; dort schützt allein der Wächter, der die schreibenden Aufrufe gar nicht durchlässt.
- **CORS-Preflights:** siehe eigener Abschnitt; Restrisiko dort.
- **Plattform-Logs:** Edge Functions und PostgREST schreiben eigene Logs; das ist keine Datenänderung.

## CORS-Preflights

In Produktion liegen App und Supabase auf verschiedenen Ursprüngen. Für Anfragen mit `Authorization`, `apikey` oder
JSON-Körper schickt der Browser zuerst eine `OPTIONS`-Anfrage (Preflight). Der erste Entwurf hätte sie blockiert und die
App damit lahmgelegt.

- **Was Playwright tut (im Quelltext von Playwright 1.63 geprüft, `isInterceptedOptionsPreflight` in
  `playwright-core/lib/coreBundle.js`):** Ist Routing aktiv, beantwortet Playwright Preflights, die Chromium selbst
  erzeugt, **im Browser-Prozess** mit 204, noch bevor ein Route-Handler aufgerufen wird. Diese Preflights erreichen
  weder den Wächter noch das Netz. Sie erlauben dabei pauschal, was der Browser anfragt.
- **Warum das sicher ist:** Ein Preflight ist nur die Erlaubnis des Browsers, die eigentliche Anfrage zu senden. Die
  eigentliche Anfrage läuft danach **immer** durch den Wächter und wird dort für sich allein geprüft. Ein erlaubter
  Preflight lässt also nie etwas ungeprüft durch. Belegt im Probelauf: Die von der App automatisch gestartete
  PEKI-Prüfung (`POST`, Cross-Origin, mit Preflight) wird blockiert, und der Lauf wird rot.
- **Enge eigene Regel als zweite Linie:** Erreicht ein Preflight doch den Wächter (z. B. bei anderem
  Playwright-Verhalten), wird er nur dann lokal beantwortet (204, nie gesendet), wenn:
  - er an den festen Supabase-Ursprung geht und `Origin` genau der App-Ursprung ist;
  - der angefragte Pfad und die Methode genau einer erlaubten Anfrage entsprechen (`GET`/`HEAD` auf Tabellen, `POST`
    auf die lesende RPC und die lokal beantwortete Archivierung, `GET /auth/v1/user`, `POST` Token-Erneuerung,
    `POST` an die zwei Edge Functions mit Statusaktion);
  - nur bekannte supabase-js-Header angefragt werden (`accept`, `accept-profile`, `apikey`, `authorization`,
    `content-profile`, `content-type`, `prefer`, `range`, `x-client-info`, `x-retry-count`, `x-supabase-api-version`).
  - Die Antwort erlaubt genau diesen Ursprung, genau diese Methode und genau diese Header, keine Credentials. Alles
    andere (Schreibmethoden, unbekannte Pfade, fremde Ursprünge, unerwartete Header) wird blockiert und zählt als
    Verstoss.
- **Echter Cross-Origin-Probelauf:** Die App läuft auf `http://localhost:<port>`, das Supabase-Double auf
  `http://127.0.0.1:<port>`: zwei Ursprünge wie in Produktion. Der Probelauf belegt:
  - Anfragen tragen `Origin: http://localhost:<port>`;
  - das Double sendet CORS-Header;
  - kein einziges `OPTIONS` erreicht das Double;
  - die Anzahl der vom Wächter beantworteten Preflights steht im Log.
- **Restrisiko:** Das Verhalten echter Supabase-CORS-Antworten auf die Hauptanfragen lässt sich lokal nur nachbilden.
  Der erste freigegebene Lauf zeigt es; ein Fehler dort macht den Lauf rot, nie unsicher.

## Sitzung und Cleanup

- Ablauf: Konfiguration und feste Ziele prüfen (ohne Netzwerk) → Anmeldung → Identität (ID und Markierung) →
  Prüfsumme → Browser → Seiten → Browser schliessen → Prüfsumme (mit dem neuesten Access-Token) → Logout.
- **Tokenrotation:** Supabase gibt bei jeder Erneuerung ein neues Refresh-Token aus und entwertet das alte. Der
  Wächter liest jede Erneuerung von supabase-js direkt aus der Antwort mit; die neuesten Tokens werden maskiert und
  für Prüfsumme und Logout verwendet. **Jede fehlgeschlagene Erneuerung macht den Lauf rot.** Eine Sitzung, die
  anderswo beendet wird, führt so ebenfalls zu einem roten Lauf.
- Das Skript beendet den Prozess nie selbst (`process.exit` gibt es nicht mehr). `main()` setzt nur
  `process.exitCode`. Der Logout läuft **nach** dem eigentlichen Lauf, ganz gleich, ob dieser erfolgreich war, eine
  falsche Identität gemeldet oder einen Fehler geworfen hat (Browser-Start, Netzwerk, Seitenfehler).
- **Globales Zeitlimit** `PROD_SMOKE_TIMEOUT_MS` (Standard 180 s, erlaubt 1–600 s): bricht alle Anfragen ab und
  schliesst den Browser; danach läuft der Logout mit eigenem Zeitlimit (15 s). Ein abgebrochener Workflow
  (`SIGINT`/`SIGTERM`) wird gleich behandelt.
- **Logout mit Nachweis:** `POST /auth/v1/logout?scope=local` mit dem neuesten Access-Token, sonst mit dem
  ursprünglichen. Der Logout beendet die Sitzung, also alle ihre Refresh-Tokens. Danach muss eine Erneuerung mit dem
  neuesten **und** dem ursprünglichen Refresh-Token mit 400/401 abgelehnt werden. Ein Serverfehler (5xx) gilt nicht
  als Nachweis. Gelingt eine Erneuerung doch, wird auch die dabei entstandene Sitzung abgemeldet und der Lauf ist rot.
  Scheitert der Logout, ist der Lauf rot.
- Exit-Codes: 0 bestanden; 1 Prüfung, Fehler, Zeitlimit oder Logout fehlgeschlagen; 2 Konfiguration ungültig
  (keine Anfrage gesendet); 3 falsches Konto (nach Logout).

## Bestandteile

- `tests/prod-smoke/production-smoke.mjs`: das Skript; ohne `PROD_SMOKE_ENABLED=1` tut es nichts. Prüft 15 Punkte:
  Auth-ID, Markierung, 7 Seiten angemeldet, Cloud-Profil aktiv, keine unbehandelten Fehler, kein Schreibversuch oder
  Redirect, alle Token-Erneuerungen erfolgreich, Prüfsumme gleich, Logout nachgewiesen. Gehört nicht zu `npm test`.
- `tests/prod-smoke/config.mjs`: feste Ziele und Origin-Prüfung (reine Funktionen).
- `tests/prod-smoke/guard.mjs`: der Request-Wächter, inklusive Preflight-Regel (reine Funktion).
- `docs/templates/production-smoke.workflow.yml`: **deaktivierte** Workflow-Vorlage; sie liegt nicht unter
  `.github/workflows`. Nur `workflow_dispatch`, `permissions: contents: read`, `environment: production-smoke`,
  zusätzlich `if: github.ref == 'refs/heads/main'`, `persist-credentials: false`, Timeout 10 Minuten, keine Artefakte.
- `tests/productionSmokeTemplate.test.mjs`: Vertragstest (Vorlage inaktiv, Schutzmechanismen vorhanden, kein
  `process.exit`, Logout nach dem Lauf, erwartete ID verdrahtet).
- `tests/productionSmokeGuard.test.mjs`: Unit-Tests aller Wächter-Regeln, inklusive positiver und negativer
  Preflights.
- `tests/productionSmokeConfig.test.mjs`: falsche Domain, Subdomain, Suffix-Trick, Port, Benutzerinfo, Pfad, Query,
  Fragment, HTTP, Gross-/Kleinschreibung, Lookalikes; lokaler Modus nur mit Argument und Loopback.
- `tests/supabaseDoubleAuth.test.mjs`: Tokenmodell des Doubles (Rotation, gleichzeitige Erneuerung,
  Wiederverwendung widerruft die Sitzung, Logout, fremd beendete Sitzung, Serverfehler).
- `tests/e2e/prod-smoke-dry-run.e2e.mjs`: Probelauf gegen das lokale Supabase-Double (synthetische Konten, kein
  Netzwerk), **Cross-Origin** (App `localhost`, Supabase `127.0.0.1`). Abgedeckt: Erfolg (15/15, keine
  Schreibanfrage, Archivierung nie gesendet, kein `OPTIONS` beim Double, Logout nachgewiesen, keine E-Mail/ID/Token im
  Log); falsche Supabase-/App-URLs ohne jede Anfrage abgewiesen; Redirect beim Passwort-Grant nicht verfolgt;
  Redirect beim Laden blockiert; Tokenrotation im Browser; fehlgeschlagene Erneuerung; anderswo beendete Sitzung;
  paginierte Prüfsumme (Server liefert höchstens 2 Zeilen); widersprüchliche Zeilenzahl; fehlende oder ungültige ID (keine Anfrage); fremde ID mit korrekter Markierung; richtige ID
  mit falscher Markierung; blockierte PEKI-Prüfung; serverseitige Datenänderung (Prüfsumme); Netzwerkfehler im
  Skript und im Browser; Browser startet nicht; Zeitlimit; Abbruch per `SIGTERM`; fehlgeschlagener Logout; Secret-Key;
  deaktiviert. Ausser bei Exit 2 und „deaktiviert“ wird in jedem Fall der Logout geprüft.

## Verbindliche Aktivierungs-Checkliste

Die YAML-Datei allein garantiert **keinen** Environment-Schutz: `environment: production-smoke` benennt das
Environment nur. Prüfer, Branch-Regeln und die Trennung von Secrets und Variablen bestehen nur, wenn sie in den
Repository-Einstellungen eingerichtet sind. Diese Punkte lassen sich aus dem Repository nicht programmatisch
erzwingen; sie sind **manuelle Voraussetzungen**. Alle müssen erfüllt und vom Nutzer bestätigt sein, bevor die
Vorlage aktiviert wird. Fehlt einer, bleibt die Aktivierung gesperrt.

1. [ ] **Testkonto** im Supabase-Dashboard angelegt (Authentication → Users → „Add user“): eigene E-Mail (z. B. Alias,
   nicht die persönliche), langes Zufallspasswort, „Auto Confirm User“. Kein Garmin, kein PEKI-Plan, keine
   Aktivitäten.
2. [ ] **Markierung:** Benutzername des Testkontos ist **„MYLVL Smoke Test“** (einmal mit dem Konto in der App
   anmelden und im Avatar setzen; alternativ nach eigener Freigabe per SQL nur für dieses Konto).
3. [ ] **Environment `production-smoke` existiert** (Repo → Settings → Environments).
4. [ ] **Required reviewers aktiviert** (mindestens der eigene Account) und „Prevent self-review“ bewusst
   entschieden. Ein Lauf darf nur nach Bestätigung im Environment starten.
5. [ ] **Deployment branches eingeschränkt** auf „Selected branches“ = nur `main` (keine Tags, keine anderen Branches).
6. [ ] **Erwartete Auth-User-ID hinterlegt:** die UID des Testkontos (Dashboard → Authentication → Users) als
   Environment-Variable `PROD_SMOKE_EXPECTED_USER_ID`, exakt, ohne Leerzeichen. Nicht die ID des persönlichen Kontos.
7. [ ] **Secrets und Variablen richtig getrennt, nur im Environment** (nicht auf Repository-Ebene):
   - Secrets: `PROD_SMOKE_EMAIL`, `PROD_SMOKE_PASSWORD`.
   - Variablen: `PROD_SMOKE_PUBLISHABLE_KEY` (öffentlicher Publishable Key, nie ein
     `sb_secret_…`/service_role-Key), `PROD_SMOKE_EXPECTED_USER_ID`.
   - Werte nie im Chat teilen.
8. [ ] **Kein automatischer Start:** die aktivierte Workflow-Datei hat nur `workflow_dispatch` (kein `schedule`,
   `push`, `pull_request`, `deployment_status`). Ein automatischer Start nach Deployments wäre eine eigene, spätere
   Freigabe und braucht weiterhin die Environment-Bestätigung pro Lauf.
9. [ ] **Ausdrückliche Freigabe** der Aktivierung. Dann kopiert Claude die Vorlage in einem eigenen PR nach
   `.github/workflows/production-smoke.yml` (Review, Merge).
10. [ ] **Erster Lauf** manuell: Actions → „Production smoke (read-only, manual)“ → „Run workflow“, im Environment
    bestätigen, Log auf „blocked:“-Zeilen und die Anzahl lokal beantworteter Archivierungen prüfen.

Was Claude ohne Freigabe nicht tut: Testkonto anlegen, Secrets oder Environment-Einstellungen ändern, die Vorlage
aktivieren, echte Läufe starten.

## Grenzen

- Ein Smoke-Test, kein fachlicher Test: Die Logik prüfen die CI-Tests gegen das Double und gegen Wegwerf-
  Datenbanken.
- Seiten, die erst nach einer Schreibaktion Inhalte zeigen (PEKI-Plan, Garmin-Verbindung), prüft er nur im
  leeren Zustand.
- Der Passwort-Grant muss für E-Mail-Konten aktiviert bleiben. Das ist der Standard bei Supabase; die App selbst
  nutzt ihn nicht.
- Die Read-only-Grenzen sind im Abschnitt „Read-only-Garantie und ihre Grenzen“ beschrieben.
