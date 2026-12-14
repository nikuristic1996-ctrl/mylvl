# MYLVL – Arbeitsanweisung für Claude

Ergänzt [AGENTS.md](AGENTS.md); dessen Daten-, Sicherheits-, PEKI- und Garmin-Regeln gelten unverändert.

## Abschluss beauftragter Änderungen (Merge und Deployment)

Ziel: Der normale Entwicklungsworkflow soll ohne wiederholte Rückfragen ablaufen. Diese Datei erteilt
aber **keine pauschale Freigabe** für beliebige zukünftige Aufgaben.

1. **Jeder Auftrag legt seine eigenen Berechtigungen und Grenzen fest.** Massgebend ist, was der
   jeweilige Auftrag ausdrücklich erlaubt oder verbietet. Ausdrückliche Merge- oder Deployment-Sperren
   eines Auftrags gelten immer.
2. Erlaubt ein Auftrag den Abschluss, schliesst Claude **ausdrücklich beauftragte, risikoarme
   Änderungen** selbstständig ab, ohne erneut nachzufragen:
   Anforderungen analysieren → implementieren → relevante Tests → PR → CI abwarten → selbst prüfen →
   Squash-Merge nach `main` → automatisches Vercel-Produktionsdeployment abwarten und prüfen →
   kompakter Abschlussbericht. Ein im Auftrag enthaltenes Update einer bestehenden Edge Function gehört
   dazu, wenn es keine Kosten verursacht und keine Berechtigungen erweitert.
3. Voraussetzungen: alle relevanten CI-Checks grün, keine offenen kritischen oder schwerwiegenden
   Fehler, keine Merge-Konflikte, Nutzerdaten geschützt, keine unbeabsichtigten Regressionen, pro
   Aufgabenpaket möglichst ein gebündeltes Produktionsdeployment.
4. Ist ein **unabhängiges Review** (z. B. Codex) angeordnet, werden zuerst dessen relevante Befunde
   behoben; erst danach wird gemergt.
5. **Immer separate Freigabe** nötig, unabhängig vom Auftrag:
   - Secrets ändern;
   - neue oder erweiterte Berechtigungen, sicherheitskritische Konfiguration;
   - produktive Datenänderungen, destruktive Datenbankänderungen oder Datenlöschungen, Migrationen
     ohne ausdrückliche Freigabe;
   - kostenpflichtige Aktionen;
   - produktive Rollbacks und Force-Pushes;
   - Aktivierung der automatischen PEKI-Trainingsanpassung (`PEKI_AUTO_APPLY_ENABLED`).
6. Bei sicherheitskritischen Problemen, unerwarteten produktiven Datenänderungen oder Problemen, die
   nicht sicher selbstständig lösbar sind: stoppen und berichten.

## Technische Hinweise

- Vercel: `vercel.json` erlaubt Git-Deployments nur für `main`; alle anderen Branches bleiben gesperrt.
- Tests: `npm test` (Node `--experimental-strip-types`), Build `npm run build`. Tests verwenden nur
  synthetische Daten; keine Produktionsdaten, Screenshots oder OCR-Rohdaten ins Repository.
- `src/__exp_ocr.ts` nicht committen.
- `package-lock.json` ist seit Phase 7.2a versioniert (ausdrücklich freigegeben) und die einzige Quelle für
  installierte Versionen: CI und Vercel installieren mit `npm ci`, Node 22 (`.nvmrc`, `engines`).
  Abhängigkeiten nur mit `npm install <paket>@<version>` gezielt ändern, die Lockfile-Änderung im PR prüfen
  und keine unbeabsichtigten Upgrades mitcommitten.
- Supabase-Migrationen: nur einzeln nach Freigabe anwenden, nie `supabase db push` gegen Produktion (historische
  Versionsabweichungen). Danach die Produktionsversion in `supabase/production-migrations.json` eintragen; nicht
  angewendete Vorschläge liegen unter `supabase/proposals/`. Zuordnung: `docs/SUPABASE_AUDIT_7_2D.md`.
- SQL-Funktionen dürfen dauerhafte Konflikte nie mit SQLSTATE-Klasse 40 (`40001`, `40P01`) melden: PostgREST
  wiederholt diese endlos (Vorfall 13.12.2026). Eigener Code wie `MP409`; geprüft von `tests/postgrestRetrySafety.test.mjs`.
- Produktions-Smoke-Test (`tests/prod-smoke/`, Vorlage `docs/templates/`) bleibt inaktiv bis zur Freigabe
  (Konzept: `docs/PRODUCTION_SMOKE_TESTS.md`).
