# MYLVL – Performance-Baseline (Phase 7.2a)

Reproduzierbar mit `node tests/tools/perf-baseline.mjs [--runs=5] [--skip-tests] [--json=datei.json]`
(läuft auch informativ in CI `browser-behaviour.yml`). Das Skript baut lokal, misst in Chromium, liest und schreibt
keine Produktionssysteme und verwendet keine echten Zugangsdaten (Dummy-URL/-Key, alle fremden Hosts blockiert).

**Messung:** 12.12.2026, Node v22.23.5, Cloud-Container (Linux), Chromium aus Playwright 1.63.0, Median aus 5 Läufen,
Telefon-Viewport 390×844, abgemeldeter Startbildschirm, Service Worker blockiert (Erstbesuch), Assets gzip-komprimiert
ausgeliefert (Vercel liefert Brotli – real etwas kleiner).

## Bundle (initial geladen = alles; es gibt nur 1 JS- und 1 CSS-Datei)

| Konfiguration | JS roh | JS gzip | CSS roh | CSS gzip | JS-Chunks | Precache-Einträge | `vite build` |
|---|---|---|---|---|---|---|---|
| lokal (ohne Supabase-Env, Demo-Modus) | 976.3 KB | 290.0 KB | 79.5 KB | 17.2 KB | 2 | 15 | 4.3 s |
| produktionsnah (Dummy-Supabase-URL/-Key) | 1’216.2 KB | 352.6 KB | 79.5 KB | 17.2 KB | 2 | 15 | 4.7 s |

Zum Vergleich der ausgelieferte Produktionsbuild laut Audit 7.1: 1’245 KB / 360 KB gzip (Vercel-Build mit
Commit-Kennung und älterem, nicht versioniertem Abhängigkeitsstand). Der zweite JS-Chunk ist `workbox-window`.

## Laden im Browser (produktionsnaher Build)

| Profil | FCP | LCP | DOMContentLoaded | load | Requests initial | JS-Heap |
|---|---|---|---|---|---|---|
| schnell (keine Drosselung) | 184 ms | 184 ms | 98 ms | 98 ms | 4 | 9.5 MB |
| langsames Telefon (4× CPU, 150 ms RTT, 1.6 Mbit/s ↓, 750 kbit/s ↑) | 2’644 ms | 2’644 ms | 2’361 ms | 2’361 ms | 4 | 9.5 MB |

Die 4 initialen Requests: HTML, JS, CSS, Manifest. FCP = LCP, weil die App erst nach dem vollständigen
JS-Bundle rendert; auf dem langsamen Profil dominiert der Download des 353-KB-Bundles (≈ 1.8 s).
Ohne Kompression (z. B. `vite preview`) liegt FCP langsam bei ≈ 7.4 s – Messungen daher nur komprimiert vergleichen.

## Build- und Testdauer

| Schritt | Dauer |
|---|---|
| `npm ci` (Cache warm) | 5.5 s |
| `npm run build` (`tsc -b` + `vite build`) | 10.0 s |
| `npm test` (793 Tests, 21 übersprungen) | 19–21 s |
| `npm run test:e2e` (Build + 28 Browsertests) | ≈ 75 s |

## Hinweise zur Reproduzierbarkeit

- Absolute Zeiten schwanken je Maschine; für Vergleiche immer dasselbe Skript auf derselben Umgebung und den
  Median verwenden. Grössen (KB) sind deterministisch für denselben Lockfile-Stand.
- Ziele für Phase 7.2b (Code-Splitting/i18n-Auslagerung): initiales JS gzip < 200 KB, FCP langsam < 1.8 s.
