# Automatische, angemeldete Smoke-Tests gegen Produktion – Konzept (Phase 7.2d)

**Status:** Konzept, Vorlage und Probelauf fertig. **Nicht aktiv.** Es gibt noch kein Testkonto, keine Secrets und
keine aktive Workflow-Datei. Auth wurde nicht konfiguriert. Für die Aktivierung braucht es die einmaligen
Nutzeraktionen unten und eine ausdrückliche Freigabe.

## Ziel

Nach jedem Produktionsdeployment, oder bei Bedarf, soll ein angemeldeter Durchlauf zeigen: die echte App auf
`https://mylvl-chi.vercel.app` mit dem echten Supabase-Backend lädt alle Seiten angemeldet, ohne Fehler und ohne
irgendetwas zu schreiben.

## Anforderungen und Umsetzung

| Anforderung | Umsetzung |
|---|---|
| Echte Produktionsdomain und echtes Backend | Die Basis-URL `https://mylvl-chi.vercel.app` (öffentlich, ohne Vercel-Schutz), Supabase-URL und Publishable Key kommen als GitHub-Environment-Variablen; der Key ist ohnehin im ausgelieferten Bundle öffentlich |
| Eigenes, klar gekennzeichnetes Testkonto | Das Skript bricht **vor dem Öffnen der App** ab (Exit 3), wenn das angemeldete Konto im eigenen Profil nicht den Benutzernamen **„MYLVL Smoke Test“** trägt. Das persönliche Konto kann also nie verwendet werden, selbst bei falsch gesetzten Secrets |
| Kein service_role-Key, auch nicht im Browser | Nur der Publishable Key. Das Skript lehnt `service_role` und `sb_secret_…` ab (Exit 2); ein Vertragstest prüft das |
| Keine Zugangsdaten in Repo, Logs oder Artefakten | E-Mail und Passwort nur als Secrets des Environments. Token, Nutzer-ID und E-Mail werden in den GitHub-Logs mit `::add-mask::` maskiert. Seitentext wird nie ausgegeben. Keine Traces, Screenshots, Videos oder Artefakte (das Repo ist öffentlich, Logs auch) |
| RLS, JWT und Auth nicht umgehen | Echte Anmeldung über Supabase Auth (Passwort-Grant des Testkontos). Alle Anfragen laufen mit dessen JWT unter RLS |
| Keine EXP-Vergabe, kein Garmin-Sync, keine Trainingsanpassung | Ein Request-Wächter bricht jeden Schreibzugriff ab und lässt den Lauf fehlschlagen. Erlaubt sind nur GET; die zwei RPCs des normalen Cloud-Ladens (`get_my_progression_stats` liest nur; `archive_my_ended_seasons` archiviert ausschliesslich abgelaufene Saisons des **Testkontos**); Token-Erneuerung; die Edge-Function-Aktionen `garmin-personal: status` und `peki-adaptive: status`. Gesperrt bleiben damit z. B. `award-activity`, Garmin `sync`/`connect`/`clear`, `peki_save_coach_state`, PEKI `evaluate`/`revert`, Profiländerungen |
| Keine Auswirkung auf das persönliche Konto | anderes Konto, Markierungsprüfung, RLS |
| Sichere Sitzung | Kurzlebige Sitzung nur für diesen Lauf. Sie wird wie bei supabase-js in den Browser-Speicher des Kontexts gelegt und am Ende per `/auth/v1/logout` widerrufen. Service Worker blockiert; jeder Lauf hat einen frischen Browser-Kontext |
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

## Bestandteile

- `tests/prod-smoke/production-smoke.mjs`:
  - Das Skript; ohne `PROD_SMOKE_ENABLED=1` tut es nichts.
  - Prüft 11 Punkte: Testkonto bestätigt; 7 Seiten angemeldet ohne Fehlerhinweis; Cloud-Profil aktiv; keine
    unbehandelten Fehler; kein Schreibversuch.
  - Gehört nicht zu `npm test`.
- `docs/templates/production-smoke.workflow.yml`:
  - **Deaktivierte** Workflow-Vorlage; sie liegt nicht unter `.github/workflows`.
  - Nur `workflow_dispatch`, `permissions: contents: read`, `environment: production-smoke`,
    `persist-credentials: false`, Timeout 10 Minuten, keine Artefakte.
- `tests/productionSmokeTemplate.test.mjs`:
  - Vertragstest. Er sichert, dass die Vorlage inaktiv bleibt und das Skript seine Schutzmechanismen behält.
- `tests/e2e/prod-smoke-dry-run.e2e.mjs`:
  - Probelauf gegen das lokale Supabase-Double.
  - Das markierte Konto besteht 11/11 Prüfungen, ohne Schreibzugriff im Backend. Die Sitzung wird widerrufen.
    Weder E-Mail noch Token stehen im Log.
  - Ein nicht markiertes Konto wird vor dem Laden der App abgewiesen.
  - Ein Secret-Key wird abgelehnt; ohne Freischaltung passiert nichts.

## Einmalige Nutzeraktionen für die Aktivierung (in dieser Reihenfolge)

1. **Testkonto anlegen** im Supabase-Dashboard → Authentication → Users → „Add user“:
   - eine eigene E-Mail-Adresse, z. B. ein Alias, nicht die persönliche;
   - ein langes Zufallspasswort;
   - „Auto Confirm User“ wählen.
2. **Konto markieren:**
   - Einmal mit diesem Konto in der App anmelden (per E-Mail-Code) und im Avatar den Namen auf
     **„MYLVL Smoke Test“** setzen.
   - Alternativ, nach Freigabe, per SQL nur für dieses Konto.
   - Kein Garmin verbinden, keinen PEKI-Plan anlegen, keine Aktivitäten erfassen.
3. **GitHub-Environment anlegen:**
   - Repo → Settings → Environments → **`production-smoke`**.
   - „Required reviewers“: den eigenen Account.
   - „Deployment branches“: nur `main`.
4. **Werte im Environment hinterlegen:**
   - Variablen: `PROD_SMOKE_SUPABASE_URL` (Projekt-URL) und `PROD_SMOKE_PUBLISHABLE_KEY` (Publishable Key).
   - Secrets: `PROD_SMOKE_EMAIL` und `PROD_SMOKE_PASSWORD`.
   - Diese Werte nie im Chat teilen.
5. **Aktivierung freigeben:** Claude kopiert die Vorlage in einem eigenen PR nach
   `.github/workflows/production-smoke.yml`, mit Review und Merge.
6. **Ersten Lauf starten:** Actions → „Production smoke (read-only, manual)“ → „Run workflow“, dann den Lauf im
   Environment bestätigen.

Optional später, mit eigener Freigabe: einen automatischen Start nach erfolgreichem Vercel-Deployment ergänzen
(`deployment_status`). Auch dann bleibt die Environment-Bestätigung pro Lauf.

## Grenzen

- Ein Smoke-Test, kein fachlicher Test: Die Logik prüfen die CI-Tests gegen das Double und gegen Wegwerf-
  Datenbanken.
- Seiten, die erst nach einer Schreibaktion Inhalte zeigen (PEKI-Plan, Garmin-Verbindung), prüft er nur im
  leeren Zustand.
- Der Passwort-Grant muss für E-Mail-Konten aktiviert bleiben. Das ist der Standard bei Supabase; die App selbst
  nutzt ihn nicht.
