# MYLVL – Abhängigkeiten und reproduzierbare Builds (Phase 7.2a)

## Was sich geändert hat

| Thema | Vorher | Nachher |
|---|---|---|
| Lockfile | nicht versioniert; CI erzeugte je Lauf ein eigenes (`npm install --package-lock-only`), Vercel löste bei jedem Build neu auf | `package-lock.json` (v3) versioniert, einzige Quelle der installierten Versionen |
| Installation CI | `npm install --package-lock-only --ignore-scripts` + `npm ci`; Garmin-Smoke installierte Playwright ungepinnt (`--no-save`) | `npm ci` mit npm-Cache; Playwright als gepinnte devDependency `1.63.0` |
| Installation Vercel | Standard-Installation ohne Lockfile | `vercel.json`: `"installCommand": "npm ci"` |
| Node | CI 22, Vercel-Projekteinstellung **26.x** | überall 22: `.nvmrc` = `22`, `package.json` `engines.node` = `22.x` (Vercel richtet sich nach `engines` und überschreibt die Projekteinstellung) |
| npm | lokal/CI npm 10.9.x (mit Node 22 gebündelt) | unverändert npm 10 (Node-22-Bündel) |
| CI-Artefakt `phase6-generated-lockfile` | hochgeladen | entfällt (Lockfile liegt im Repository) |

Abgesichert durch `tests/reproducibleBuild.test.mjs` (Lockfile versioniert, v3, deckungsgleich mit `package.json`,
nur `registry.npmjs.org`; Node 22 in `.nvmrc`/`engines`; Vercel `npm ci`; keine Ad-hoc-Lockfile-Erzeugung in
Workflows; alle `setup-node`-Schritte lesen `.nvmrc`).

**Hinweis zum nächsten Produktionsdeployment:** Der erste Vercel-Build nach dem Merge läuft auf Node 22 statt 26
und installiert exakt den Lockfile-Stand. Der Build wurde lokal mit Node 22.23.5 und `npm ci` geprüft; die
Vercel-Build-Logs des ersten Deployments sollten trotzdem kontrolliert werden.

## Wie der Lockfile entstanden ist (keine unnötigen Upgrades)

Erzeugt mit `npm install --package-lock-only --ignore-scripts --before=2026-12-11T23:30:37Z`, also mit dem
Registry-Stand zum Zeitpunkt des letzten Produktionsbuilds (Phase 6.22b). Die heutige Auflösung ergibt denselben
Baum (0 Abweichungen, 454 Pakete). Danach wurde nur `playwright@1.63.0` exakt hinzugefügt (2 Pakete).

Abweichungen gegenüber dem älteren, nicht versionierten lokalen Lockfile vom 8.12.2026 (45 Einträge, alles
Build-/Dev-Werkzeuge, nur Patch-/Minor-Stände, keine Laufzeitabhängigkeit der App):

- `@babel/*` 7.29.17/18 → 7.29.19 (core, generator, helpers, parser, plugin-transform-classes, runtime)
- `rollup` und alle 29 Plattform-Binaries 4.70.1 → 4.70.2; `@rollup/plugin-node-resolve` 16.0.3 → 16.1.0;
  `@rollup/plugin-replace` 6.0.3 → 6.1.0; `@rollup/pluginutils` 5.6.0 → 5.6.1
- `postcss` 8.5.34 → 8.5.35, `acorn` 8.19.0 → 8.19.2, `@types/babel__generator` 7.27.0 → 7.27.1,
  `lru-cache` (unter path-scurry) 11.5.4 → 11.6.0
- Browserdaten: `electron-to-chromium` 1.5.503 → 1.5.506, `node-releases` 2.0.67 → 2.0.69,
  `baseline-browser-mapping` 2.11.43 → 2.11.44
- neu: `playwright`, `playwright-core` 1.63.0 (nur Tests)

Laufzeitabhängigkeiten unverändert: `react`/`react-dom` 19.3.1, `react-router-dom` 7.18.7,
`@supabase/supabase-js` 2.120.0, `lucide-react` 0.468.0.

## Sicherheitsprüfung (`npm audit`, 12.12.2026)

- **Produktionsabhängigkeiten (`--omit=dev`): 0 Schwachstellen.**
- Gesamt: 3 × moderate, ausschliesslich Build-Zeit über `vite-plugin-pwa` → `workbox-build` 7.4.1:
  - `glob` 11.1.0 (GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g)
  - `minimatch` 10.2.6 und 5.1.9 (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4)
  - Wirkung: nur beim Erzeugen des Service Workers mit projekteigenen Mustern; kein Code davon wird ausgeliefert,
    keine Fremdeingaben. Risiko gering.
- Nicht behoben: `npm audit fix` würde viele fachfremde Pakete mitziehen. Empfehlung Phase 7.2b: gezieltes Update
  von `vite-plugin-pwa`/`workbox-build` in einem eigenen PR mit Lockfile-Review und SW-Update-Test
  (`tests/e2e/garmin-pwa.e2e.mjs`).

## Regeln für künftige Änderungen

1. Abhängigkeiten nur gezielt ändern: `npm install <paket>@<version>` (bzw. `-D -E` für Werkzeuge).
2. Lockfile-Diff im PR prüfen; keine unbeabsichtigten Upgrades mitcommitten.
3. Lokal und in CI nur `npm ci` für saubere Installationen; Node 22 (`nvm use`).
