# Automatische, angemeldete Smoke-Tests gegen Produktion – Konzept (Phase 7.2d)

**Status:** Konzept, Vorlage und Probelauf fertig, nach dem Codex-Review zu PR #64 überarbeitet (Read-only-Garantie,
feste Konto-ID, Cleanup, Environment-Schutz). **Nicht aktiv, Aktivierung gesperrt.** Es gibt noch kein Testkonto,
keine Secrets und keine aktive Workflow-Datei. Auth wurde nicht konfiguriert. Für die Aktivierung braucht es die
**verbindliche Aktivierungs-Checkliste** unten vollständig und eine ausdrückliche Freigabe.

## Ziel

Nach jedem Produktionsdeployment, oder bei Bedarf, soll ein angemeldeter Durchlauf zeigen: die echte App auf
`https://mylvl-chi.vercel.app` mit dem echten Supabase-Backend lädt alle Seiten angemeldet, ohne Fehler und ohne
irgendetwas zu schreiben.

## Anforderungen und Umsetzung

| Anforderung | Umsetzung |
|---|---|
| Echte Produktionsdomain und echtes Backend | Die Basis-URL `https://mylvl-chi.vercel.app` (öffentlich, ohne Vercel-Schutz), Supabase-URL und Publishable Key kommen als GitHub-Environment-Variablen; der Key ist ohnehin im ausgelieferten Bundle öffentlich |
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

## Read-only-Garantie und ihre Grenzen

**Problem (Codex P1):** Die App ruft beim ersten Cloud-Laden einer Anmeldung `archive_my_ended_seasons` auf. Die
Funktion ist `SECURITY DEFINER` und kann in `season_history` schreiben. Bricht man den Aufruf ab, wirft
`loadCloudData` einen Fehler und die App lädt nicht.

**Lösung, ohne App-, Backend- oder Datenbankänderung:** Alles geschieht im Test-Runner (Playwright) ausserhalb der App:

1. **Request-Wächter** (`tests/prod-smoke/guard.mjs`, reine Funktion, einzeln unit-getestet). Er gilt für jede
   Anfrage jedes Ursprungs. Standard ist **blockieren**. Durch kommen nur:
   - App-Ursprung: `GET`/`HEAD` (Seiten und Assets).
   - Supabase-REST: `GET`/`HEAD` auf Tabellen (unter RLS lesend).
   - RPC: nur `POST /rest/v1/rpc/get_my_progression_stats` (`language sql stable security invoker`, liest nur).
   - Auth: nur `GET /auth/v1/user` und `POST /auth/v1/token?grant_type=refresh_token` (Token-Erneuerung durch
     supabase-js).
   - Edge Functions: nur `POST` mit genau dem Körper `{"action":"status"}` an `garmin-personal` und `peki-adaptive`.
     Im Quelltext geprüft: beide Status-Aktionen lesen nur (Garmin: lesende Abfragen, für fremde Konten 403 vor
     jeder Aktion; PEKI: liest den gespeicherten Zustand mit dem Nutzer-JWT). Zusätzliche Felder werden blockiert.
   - Alles andere wird abgebrochen und als Verstoss gezählt, unter anderem: jede andere RPC
     (`peki_save_coach_state`, `peki_complete_linked_workout`, unbekannte), jeder `POST`/`PATCH`/`PUT`/`DELETE`/
     `OPTIONS` auf Tabellen, `award-activity`, alle anderen Garmin-Aktionen (`sync`, `connect`, `clear`,
     `award_pending`, `preview_awards` …), PEKI `evaluate`/`revert`/`preview`, Logout/Signup/Passwort-Grant aus dem
     Browser, Storage, Realtime, WebSockets (`routeWebSocket`), fremde Hosts.
2. **Saison-Archivierung lokal beantwortet:** Der Wächter beantwortet `POST /rest/v1/rpc/archive_my_ended_seasons` im
   Browser mit `0` („nichts archiviert“). Die Anfrage verlässt den Browser nie; die App lädt normal weiter. Das Log
   zählt diese lokalen Antworten.
3. **Daten-Prüfsumme:** Vor dem Start des Browsers und nach dem Schliessen liest das Skript alle 16 Tabellen, die das
   Testkonto unter RLS lesen darf (`profiles`, `activities`, `experience_transactions`, `user_progress`,
   `season_history`, `season_progress`, `user_cosmetic_rewards`, `activity_award_attempts`, `daily_step_settlements`,
   `permanent_level_history`, `garmin_activity_imports`, `garmin_sync_state`, `peki_coach_state`,
   `peki_adaptation_events`, `peki_activity_links`, `peki_race_forecast_snapshots`) und vergleicht SHA-256-Summen.
   Jede Abweichung oder nicht lesbare Tabelle lässt den Lauf fehlschlagen. Damit fällt auch ein Schreibzugriff auf,
   den der Wächter nicht gesehen hätte.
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
- **CORS-Preflights:** In Produktion liegen App und Supabase auf verschiedenen Ursprüngen. Preflight-Anfragen
  (`OPTIONS`) ändern keine Daten. Sollte eine solche Anfrage den Wächter erreichen, wird sie blockiert und der Lauf
  wird rot (sicherer Fehlalarm). Das lässt sich erst beim ersten freigegebenen Lauf beobachten.
- **Plattform-Logs:** Edge Functions und PostgREST schreiben eigene Logs; das ist keine Datenänderung.

## Sitzung und Cleanup

- Ablauf: Konfiguration prüfen (ohne Netzwerk) → Anmeldung → Identität (ID und Markierung) → Prüfsumme →
  Browser → Seiten → neueste Tokens aus dem Browser-Speicher lesen → Browser schliessen → Prüfsumme → Logout.
- Das Skript beendet den Prozess nie selbst (`process.exit` gibt es nicht mehr). `main()` setzt nur
  `process.exitCode`. Der Logout läuft **nach** dem eigentlichen Lauf, ganz gleich, ob dieser erfolgreich war, eine
  falsche Identität gemeldet oder einen Fehler geworfen hat (Browser-Start, Netzwerk, Seitenfehler).
- **Globales Zeitlimit** `PROD_SMOKE_TIMEOUT_MS` (Standard 180 s, erlaubt 1–600 s): bricht alle Anfragen ab und
  schliesst den Browser; danach läuft der Logout mit eigenem Zeitlimit (15 s). Ein abgebrochener Workflow
  (`SIGINT`/`SIGTERM`) wird gleich behandelt.
- **Logout mit Nachweis:** `POST /auth/v1/logout?scope=local` mit dem neuesten Access-Token (falls supabase-js
  erneuert hat), sonst mit dem ursprünglichen. Danach muss eine Erneuerung mit **jedem** bekannten Refresh-Token
  scheitern. Gelingt sie doch, wird auch die dabei entstandene Sitzung abgemeldet und der Lauf ist rot. Scheitert
  der Logout, ist der Lauf rot.
- Exit-Codes: 0 bestanden; 1 Prüfung, Fehler, Zeitlimit oder Logout fehlgeschlagen; 2 Konfiguration ungültig
  (keine Anfrage gesendet); 3 falsches Konto (nach Logout).

## Bestandteile

- `tests/prod-smoke/production-smoke.mjs`: das Skript; ohne `PROD_SMOKE_ENABLED=1` tut es nichts. Prüft 14 Punkte:
  Auth-ID, Markierung, 7 Seiten angemeldet, Cloud-Profil aktiv, keine unbehandelten Fehler, kein Schreibversuch,
  Prüfsumme gleich, Logout nachgewiesen. Gehört nicht zu `npm test`.
- `tests/prod-smoke/guard.mjs`: der Request-Wächter (reine Funktion).
- `docs/templates/production-smoke.workflow.yml`: **deaktivierte** Workflow-Vorlage; sie liegt nicht unter
  `.github/workflows`. Nur `workflow_dispatch`, `permissions: contents: read`, `environment: production-smoke`,
  zusätzlich `if: github.ref == 'refs/heads/main'`, `persist-credentials: false`, Timeout 10 Minuten, keine Artefakte.
- `tests/productionSmokeTemplate.test.mjs`: Vertragstest (Vorlage inaktiv, Schutzmechanismen vorhanden, kein
  `process.exit`, Logout nach dem Lauf, erwartete ID verdrahtet).
- `tests/productionSmokeGuard.test.mjs`: Unit-Tests aller Wächter-Regeln.
- `tests/e2e/prod-smoke-dry-run.e2e.mjs`: Probelauf gegen das lokale Supabase-Double (synthetische Konten, kein
  Netzwerk). Abgedeckt: Erfolg (14/14, keine Schreibanfrage, Archivierung nie gesendet, Logout nachgewiesen, keine
  E-Mail/ID/Token im Log); fehlende oder ungültige ID (keine Anfrage); fremde ID mit korrekter Markierung; richtige ID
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
   - Variablen: `PROD_SMOKE_SUPABASE_URL`, `PROD_SMOKE_PUBLISHABLE_KEY` (öffentlicher Publishable Key, nie ein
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
