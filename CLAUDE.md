# MYLVL – Arbeitsanweisung für Claude

Ergänzt [AGENTS.md](AGENTS.md); dessen Daten-, Sicherheits-, PEKI- und Garmin-Regeln gelten unverändert.
Ausdrückliche Einschränkungen einer einzelnen Aufgabe haben Vorrang vor dieser Datei.

## Dauerhafte Merge- und Deployment-Freigabe (seit 10. Dezember 2026)

Für das MYLVL-Projekt besteht eine dauerhafte Freigabe für selbstständige Merges nach `main` und
Produktionsdeployments. Eine separate Merge- oder Deployment-Freigabe ist nicht mehr nötig.
Diese Anweisung ersetzt frühere generelle Merge- und Deployment-Sperren.

### Standardablauf

1. Anforderungen analysieren.
2. Änderungen implementieren.
3. Relevante Tests ausführen.
4. PR erstellen und CI abwarten.
5. Änderungen selbstständig überprüfen.
6. Bei grüner CI und ohne relevante offene Fehler per Squash-Merge nach `main` mergen.
7. Das automatische Vercel-Produktionsdeployment von `main` abwarten und überprüfen.
8. Einen kompakten Abschlussbericht liefern.

Notwendige Updates bestehender Edge Functions sind genehmigt, sofern sie Bestandteil der beauftragten
Änderungen sind, keine zusätzlichen Kosten verursachen und keine Berechtigungen erweitern.

### Voraussetzungen für Merge und Deployment

- Alle relevanten CI-Checks sind grün.
- Keine offenen kritischen oder schwerwiegenden Fehler, keine Merge-Konflikte.
- Bestehende Nutzerdaten bleiben geschützt; keine unbeabsichtigten Regressionen.
- Pro Aufgabenpaket möglichst nur ein gebündeltes Produktionsdeployment.
- Wird ausdrücklich ein unabhängiges Codex-Review verlangt: dessen Ergebnis abwarten und notwendige
  Befunde vor dem Merge beheben.

### Weiterhin separate Freigabe erforderlich

- Destruktive Datenbankänderungen oder Datenlöschungen.
- Neue oder erweiterte Berechtigungen und sicherheitskritische Konfigurationsänderungen.
- Änderungen an Secrets.
- Kostenpflichtige Aktionen.
- Aktivierung der automatischen PEKI-Trainingsanpassung (`PEKI_AUTO_APPLY_ENABLED`).
- Force-Pushes und produktive Rollbacks.
- Kritische Probleme, die nicht sicher selbstständig gelöst werden können.

### Kommunikation

Unnötige Rückfragen, wiederholte Freigabeprozesse und redundante Prüfungen vermeiden. Ziel ist eine
möglichst autonome, sichere und effiziente Weiterentwicklung von MYLVL.

## Technische Hinweise

- Vercel: `vercel.json` erlaubt Git-Deployments nur für `main`; alle anderen Branches bleiben gesperrt.
- Tests: `npm test` (Node `--experimental-strip-types`), Build `npm run build`. Tests verwenden nur
  synthetische Daten; keine Produktionsdaten, Screenshots oder OCR-Rohdaten ins Repository.
- `src/__exp_ocr.ts` und `package-lock.json` nicht committen.
