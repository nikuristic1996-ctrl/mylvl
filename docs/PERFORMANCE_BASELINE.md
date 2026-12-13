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
- Ziele für Phase 7.2c (Code-Splitting/i18n-Auslagerung): initiales JS gzip < 200 KB, FCP langsam < 1.8 s.

## Phase 7.2b – Vergleich vor/nach dem Architektur-Refactoring

Gleiches Skript, gleiche Umgebung, Median aus 5 Läufen, 13.12.2026. „Vorher“ = `main` 2c57d26, „nachher“ = Branch
`claude/phase-7-2b-architecture`. Kein Code-Splitting (bewusst Phase 7.2c).

| Messgrösse | vorher | nachher | Δ |
|---|---|---|---|
| JS lokal roh / gzip | 976.6 / 290.1 KB | 979.7 / 291.6 KB | +3.1 / +1.5 KB |
| JS produktionsnah roh / gzip | 1’217.3 / 353.0 KB | 1’220.2 / 354.5 KB | +2.9 / +1.5 KB |
| CSS roh / gzip | 79.5 / 17.2 KB | 79.5 / 17.3 KB | ±0 / +0.1 KB |
| JS-Chunks / Precache-Einträge | 2 / 15 | 2 / 15 | – |
| FCP schnell / langsam | 228 / 2’688 ms | 180 / 2’660 ms | im Messrauschen |
| DOMContentLoaded langsam | 2’358 ms | 2’362 ms | im Messrauschen |
| JS-Heap | 9.5 MB | 9.5 MB | – |

**Nach den Korrekturen aus dem Codex-Review** (Sitzungsbindung, gleiche Messung, Basis weiterhin Phase 7.2a / `2c57d26`):

| Messgrösse | 7.2a (vorher) | 7.2b nach Review | Δ |
|---|---|---|---|
| JS lokal roh / gzip | 976.6 / 290.1 KB | 981.3 / 292.0 KB | +4.7 / +1.9 KB |
| JS produktionsnah roh / gzip | 1’217.3 / 353.0 KB | 1’223.1 / 355.6 KB | +5.8 / +2.6 KB |
| CSS gzip | 17.2 KB | 17.3 KB | +0.1 KB |
| FCP schnell / langsam | 228 / 2’688 ms | 164 / 2’704 ms | im Messrauschen |
| DOMContentLoaded schnell / langsam | 111 / 2’358 ms | 88 / 2’407 ms | langsam +2 % (Download von +2.6 KB ≈ 13 ms, Rest Streuung) |
| Requests initial / JS-Heap | 4 / 9.5 MB | 4 / 9.5 MB | – |

**Nach dem zweiten Codex-Review** (Request-Pinning für alle direkten Supabase-Aufrufe; zwei Messläufe):

| Messgrösse | 7.2a (vorher) | 7.2b nach Review 2 | Δ |
|---|---|---|---|
| JS lokal roh / gzip | 976.6 / 290.1 KB | 982.8 / 292.6 KB | +6.2 / +2.5 KB |
| JS produktionsnah roh / gzip | 1’217.3 / 353.0 KB | 1’225.2 / 356.4 KB | +7.9 / +3.4 KB (gegenüber Review 1: +0.8 KB gzip) |
| FCP schnell / langsam | 228 / 2’688 ms | 208 / 2’808 ms; 200 / 2’668 ms | im Messrauschen (Streuung zwischen zwei Läufen 140 ms) |
| DOMContentLoaded langsam | 2’358 ms | 2’406 / 2’395 ms | +1.5–2 %, im Messrauschen |
| Requests initial / JS-Heap | 4 / 9.5 MB | 4 / 9.5 MB | – |

Der Zuwachs von ≈ 3 KB roh stammt aus der Error Boundary samt DE/EN-Texten und den Hook-Grenzen (zusätzliche
Funktions-/Modulhüllen); die Fachlogik ist nicht dupliziert. Die Ladezeiten liegen innerhalb der Lauf-zu-Lauf-Streuung.

### Edge-Function-Bundles (`DENO=… node tests/tools/edge-bundle-report.mjs`, Deno 2.9.9)

| Function | lokale Module vorher → nachher | Bundle roh / gzip vorher | nachher |
|---|---|---|---|
| `award-activity` | 7 → 7 (`shared/domain/{camera,exp}` statt `_shared`) | 32.5 / 8.1 KB | 32.5 / 8.1 KB |
| `garmin-personal` | 9 → 9 | 60.6 / 14.8 KB | 60.5 / 14.8 KB |
| `peki-adaptive` | 18 → 16 (keine `src/`-Module mehr, u. a. ohne `domain.ts` mit `localStorage`) | 109.5 / 29.1 KB | 109.6 / 29.1 KB |

Alle drei Functions bestehen `deno check` im Repository und in einer isolierten Kopie, die nur `supabase/` und
`shared/` enthält (entspricht dem Upload-Umfang beim Deployment).
