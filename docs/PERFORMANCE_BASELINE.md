# MYLVL – Performance-Baseline (Phase 7.2a, Vergleich 7.2c unten)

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

## Phase 7.2c – Code-Splitting, Sprachkataloge, Caching (vorher/nachher)

Reproduzierbar mit `node tests/tools/perf-compare.mjs [--root=<checkout>] [--runs=7] [--cache=immutable|revalidate]`.
Beide Stände wurden direkt nacheinander mit demselben Skript, derselben Maschine und denselben Bedingungen gemessen
(13.12.2026, Node v22, Chromium aus Playwright, 7 Läufe je Profil, **Median [min–max]**, Telefon-Viewport 390×844,
abgemeldet, gzip, alle fremden Hosts blockiert). „Vorher“ = `main` `51df17c` mit den damaligen Vercel-Cache-Regeln
(`--cache=revalidate`: Assets `max-age=0, must-revalidate` + ETag), „nachher“ = Branch `claude/phase-7-2c-performance`
mit den neuen Regeln (`--cache=immutable`). „langsam“ = 4× CPU, 150 ms RTT, 1.6 Mbit/s ↓, 750 kbit/s ↑.
JS-Heap = belegter Heap nach erzwungener Garbage Collection (CDP), daher nicht mit den 9.5 MB aus 7.2a (ohne GC) vergleichbar.

### Bundle

| Messgrösse | vorher | nachher | Δ |
|---|---|---|---|
| Start-JS roh / gzip (statische Hülle von `index.html` **plus** vorgeladener Sprachkatalog) | 1’225.2 / 356.4 KB | 691.6 / 205.3 KB | **−43.6 % / −42.4 %** |
| davon App-Code / React+Router / supabase-js / Katalog de-CH (gzip) | – (ein Bundle) | 20.3 / 81.1 / 59.0 / 44.8 KB | |
| Start-CSS roh / gzip | 79.6 / 17.3 KB | 80.4 / 17.5 KB | +0.8 / +0.2 KB (Ladebalken) |
| JS gesamt gzip (alle Chunks) | 358.7 KB | 367.6 KB | +8.9 KB (+2.5 %, Chunk-Grenzen/Wrapper) |
| JS-Chunks | 2 | 17 | |
| Service-Worker-Precache Einträge / gzip | 15 / 410.7 KB | 30 / 420.0 KB | +9.3 KB (+2.3 %) |

Bei Bedarf geladene Chunks (gzip): PEKI 62.5 KB, Import/OCR 29.9 KB, Katalog en 27.6 KB, Kamera 21.9 KB,
Einstellungen/Garmin 9.1 KB, Fortschritt 3.4 KB, Nasenzähler 2.1 KB, Avatar 1.4 KB, Aktivitäten 1.1 KB.

**Echt eingespart vs. nur verschoben:** Für den Start (kalter Besuch der Übersicht) werden 150 KB weniger übertragen
(378 → 228 KB, −40 %); davon sind ≈ 27 KB gzip der zweite Sprachkatalog und ≈ 4 KB gzip PEKI-Texte, die ein Nutzer nicht mehr
lädt, solange er die Sprache nicht wechselt bzw. PEKI nicht öffnet. Der Rest (Seiten, OCR, Kamera, Garmin, PEKI) ist
**verschoben**: er wird beim ersten Öffnen geladen bzw. vom Service Worker nach dem ersten Bildschirm in den Precache
geholt. Über einen Erstbesuch mit Service Worker gerechnet bleibt die Gesamtmenge daher praktisch gleich (+2.3 %);
der Gewinn ist, dass sie nicht mehr vor dem ersten Bild geladen werden muss.

Nachtrag nach der CI-Korrektur (`importChunk`, neuer Download beim erneuten Versuch, siehe ARCHITECTURE_BOUNDARIES):
Start-JS 692.3 / **205.6 KB** gzip (+0.3 KB). Die Ladezeiten wurden dafür nicht neu gemessen (0.3 KB entsprechen auf
dem langsamen Profil ≈ 1.5 ms, weit unter der Streuung).

### Laden im Browser

| Szenario | Messgrösse | vorher | nachher | Δ |
|---|---|---|---|---|
| Kalt `/`, langsam | FCP | 2’656 [2’576–2’832] ms | 1’876 [1’860–2’172] ms | **−29 %** |
| | LCP | 2’836 [2’720–3’060] ms | 1’976 [1’944–2’260] ms | **−30 %** |
| | DOMContentLoaded | 2’388 [2’360–2’472] ms | 1’557 [1’544–1’604] ms | −35 % |
| | Übersicht sichtbar („ready“) | 2’932 [2’801–3’157] ms | 2’075 [2’018–2’343] ms | −29 % |
| | Requests / übertragen | 4 / 378.2 KB | 7 / 228.4 KB | +3 / −40 % |
| Kalt `/`, schnell | FCP / LCP | 168 / 200 ms | 160 / 184 ms | im Rauschen (−5 / −8 %) |
| Warm `/` (HTTP-Cache, ohne SW), langsam | FCP / LCP | 704 / 876 ms | 508 / 604 ms | **−28 / −31 %** |
| | übertragen | 0.8 KB (4 × 304) | 0.2 KB (nur HTML) | Assets ohne Revalidierung |
| Warm `/`, schnell | FCP | 116 ms | 100 ms | −14 % |
| Deep Link `/import`, langsam | FCP / LCP / ready | 2’580 / 2’656 / 2’730 ms | 1’740 / 2’168 / 2’168 ms | −33 / −18 / −21 % |
| Deep Link `/peki`, langsam | FCP / LCP / ready | 2’548 / 2’648 / 2’716 ms | 1’732 / 2’160 / 2’636 ms | −32 / −18 / −3 % |
| Deep Link `/peki`, schnell | FCP / ready | 132 / 170 ms | 92 / 139 ms | −30 / −18 % |
| Erstbesuch mit Service Worker, langsam | FCP | 2’700 ms | 1’928 ms | −29 % |
| | Precache fertig (`serviceWorker.ready`) | 3’018 ms | 2’418 ms | −20 % |
| JS-Heap nach GC | | 4.1 MB | 3.9 MB | −5 % |

Ziele aus 7.2a/7.2c: initiales JS 150–220 KB gzip → **205 KB erreicht**; FCP langsam < 2 s → **1.88 s erreicht**
(Streuung bis 2.17 s im schlechtesten von 7 Läufen).

Der Deep Link `/peki` zeigt den Seiteninhalt langsam nur 3 % früher („ready“), weil der PEKI-Chunk (62.5 KB gzip,
grösster Fachchunk) nach dem Startpaket geladen und ausgewertet werden muss; `main.tsx` startet diesen Download
deshalb schon parallel zum Sprachkatalog (`preloadRouteChunk`). FCP und LCP sind trotzdem deutlich früher, weil die Shell sofort erscheint.

### Navigation zu Seiten, die bei Bedarf geladen werden (Tipp in der Mobilnavigation bis Überschrift sichtbar)

| Seite | ohne SW, langsam: vorher → nachher | mit aktivem SW (Normalfall nach dem Erstbesuch), langsam: vorher → nachher | schnell, ohne SW |
|---|---|---|---|
| Aktivitäten | 129 → 309 ms | 108 → 168 ms | 46 → 50 ms |
| PEKI | 108 → 585 ms | 109 → 126 ms | 47 → 58 ms |
| Import | 94 → 421 ms | 99 → 125 ms | 39 → 60 ms |
| Einstellungen | 94 → 315 ms | 132 → 120 ms | 44 → 59 ms |
| Fortschritt | 49 → 237 ms | 61 → 64 ms | 13 → 25 ms |

Mit installiertem Service Worker (jeder Besuch nach dem ersten, und im Erstbesuch ab ≈ 2.4 s auf dem langsamen
Profil) kommen die Chunks aus dem Precache: die Navigation bleibt im Bereich von 0–60 ms Mehraufwand und damit nicht spürbar.
Ohne Service Worker (Browser ohne SW-Unterstützung, privates Fenster mit blockiertem SW oder die ersten Sekunden eines
Erstbesuchs) kostet der erste Besuch einer Seite auf einem langsamen Netz einmalig den Chunk-Download (PEKI +0.5 s);
währenddessen bleibt die bisherige Seite sichtbar (React-Transition), es entsteht keine leere Seite. Zusätzliches
Prefetching wurde verworfen: es würde dieselben Dateien vor bzw. neben dem Service-Worker-Precache ein zweites Mal laden.

### Getrennte Wirkung der Cache-Regel

Ein zusätzlicher Lauf des alten Standes mit der neuen Cache-Regel (`--cache=immutable`, gleiche Bedingungen) ergab
für den warmen Besuch langsam FCP 584 ms statt 876 ms (revalidate) – die Cache-Regel allein spart dort ≈ 1/3, weil
keine 304-Rundreisen mehr nötig sind; für den kalten Besuch ändert sie nichts (FCP 2’684 ms in beiden Fällen).

## Phase 7.2d – Backend-Abfragen (vorher/nachher)

Gemessen mit `node --experimental-strip-types tests/tools/request-profile.mjs --json <datei>` gegen das
Supabase-Test-Double, im e2e-Produktionsbuild und angemeldet.

- **Synthetisches Konto:** 100 Aktivitäten mit Metadaten wie in Produktion, 300 EXP-Buchungen,
  200 Garmin-Importe, ein PEKI-Plan.
- **Ablauf:** Kaltstart `/`, dann der Reihe nach alle Seiten, danach zwei Cloud-Aktualisierungen (wie nach einer
  EXP-Vergabe) und ein Neuladen.
- **Gezählt:** Bytes = Antwortkörper (unkomprimiert).
- **Vorher:** `main` `8c6f353`. **Nachher:** Branch `claude/phase-7-2d-backend-polish`.

| Schritt | vorher | nachher | Δ |
|---|---|---|---|
| Kaltstart: Anfragen / Bytes | 12 / 265.9 KB | 12 / 184.2 KB | **−31 %** |
| davon `activities` | 78.1 KB | 35.9 KB | −54 % (Spaltenliste, nur `metadata->demo`) |
| davon `experience_transactions` | 88.3 KB | 48.7 KB | −45 % (ohne `metadata`) |
| davon `garmin_activity_imports` (Timeline) | 99.4 KB | 99.4 KB | unverändert (Backlog B-4) |
| jede Cloud-Aktualisierung | 12 / 265.9 KB, Archiv-RPC vorgeschaltet | 11 / 184.2 KB, ohne vorgeschaltete Stufe | −1 Anfrage, −31 % |
| `/peki` (erstes Öffnen) | 5 / 14.4 KB | 5 / 14.4 KB | unverändert |
| `/settings` (Garmin-Status, Importliste) | 2 / 4.8 KB | 2 / 4.8 KB | unverändert |
| übrige Seiten | 0 | 0 | |
| ganze Sitzung | 43 / 817 KB | 41 / 571.7 KB | **−30 %** |

- **Keine doppelten Anfragen:** In keinem Schritt wurde gleichzeitig dieselbe Anfrage zweimal gestellt.
- **Typische Zeilengrössen in Produktion** (Durchschnitt, nur lesend ermittelt): Aktivität ≈ 1’080 B, davon
  `metadata` ≈ 283 B; Buchung ≈ 775 B, davon `metadata` ≈ 415 B.
- **Gleichwertigkeit:** Die Abbildung der schmalen Zeilen entspricht der des vollen Datensatzes; das sichert
  `tests/cloudDataLoad.test.mjs`.
- **Bewusst nicht geändert** (Backlog):
  - Garmin-Timeline (bis 1000 Zeilen pro Laden);
  - erneutes Lesen statischer Daten bei jeder Aktualisierung (4 kleine Anfragen);
  - PEKI-Planhistorie im Zustandsdokument.

### Frontend unverändert schnell (7.2c-Gewinne erhalten)

`node tests/tools/perf-compare.mjs --cache=immutable --runs=5`, direkt nacheinander auf derselben Maschine
(13.12.2026, Median [min–max]). Verglichen wurden der Produktionsstand `main` `8c6f353` (7.2c) und Branch 7.2d.
Seit 7.2d zählen beide Messwerkzeuge den vorgeladenen Sprachkatalog automatisch mit.

| Messgrösse | Produktion 7.2c | 7.2d | Δ |
|---|---|---|---|
| Start-JS gzip (inkl. Katalog de-CH) | 205.6 KB | 205.9 KB | +0.3 KB (`seasonArchive`, `cloudColumns`) |
| JS gesamt gzip / Precache gzip | 367.8 / 420.3 KB | 368.1 / 420.6 KB | +0.3 KB |
| Kalt `/`, langsam: FCP | 2’008 [1’924–2’128] ms | 1’920 [1’864–2’064] ms | im Rauschen |
| Kalt `/`, langsam: LCP / ready | 2’112 / 2’191 ms | 2’056 / 2’191 ms | im Rauschen |
| Warm `/`, langsam: FCP | 552 ms | 552 ms | gleich |
| Deep Link `/import`, langsam: ready | 2’349 ms | 2’298 ms | im Rauschen |
| Deep Link `/peki`, langsam: ready | 2’393 ms | 2’438 ms | im Rauschen |
| Kalt `/`, schnell: FCP | 168 ms | 184 ms | im Rauschen |

- **Absolutwerte:** In diesem Lauf lagen beide Stände etwa 5–7 % über der 7.2c-Messung (andere Maschinenlast). Die
  Messung vergleicht die Stände deshalb nur untereinander. Die Ziele aus 7.2c (Start-JS ≤ 220 KB gzip, FCP langsam
  ≈ 2 s) bleiben erreicht.
- **Backend-Teil:** Er ist in dieser Frontend-Messung nicht enthalten (abgemeldet). Er steht in der Tabelle
  „Backend-Abfragen“ oben.

## Phase 8.2 – CP – Coach Peki Redesign (Vergleich mit `main` @ `ce10721`)

Gemessen mit `node tests/tools/perf-compare.mjs --runs=5` auf derselben Maschine direkt nacheinander (Median,
Telefon-Viewport 390×844, abgemeldet, Caching wie `vercel.json`).

| Messgrösse | `main` | Phase 8.2 | Δ / Ursache |
|---|---|---|---|
| Start-JS gzip | 205.9 KB | 214.2 KB | +8.3 KB (neue Shell, Home, CP-Primitiven, Navigation) |
| Start-CSS gzip | 17.5 KB | 22.7 KB | +5.2 KB (CP-Tokens und -Stile) |
| JS gesamt gzip / Chunks | 368.1 KB / 17 | 390.1 KB / 25 | neue Lazy-Seiten Menü, FAQ, Feed/Ranking, Home-Planzusammenfassung |
| Precache Einträge / gzip | 30 / 420.6 KB | 41 / 544.4 KB | +3 lokale Schriften (Latin-Subset, ≈ 98 KB woff2) und neue Chunks |
| Kalt `/`, Transfer / Requests | 228.9 KB / 7 | 304.2 KB / 9 | 2 Schriftdateien (`font-display: swap`, blockieren das Rendern nicht) |
| Kalt `/`, langsam: FCP / LCP / ready | 1’868 / 1’956 / 2’035 ms | 1’968 / 2’060 / 2’176 ms | +5 % (+8 KB JS, +5 KB CSS) |
| Kalt `/`, schnell: FCP | 124 ms | 116 ms | im Rauschen |
| Deep Link `/peki`, langsam: ready | 2’632 ms | 2’720 ms | +3 % |
| Deep Link `/import`, langsam: ready | 2’146 ms | 2’331 ms | +9 % (Schriften) |
| Navigation mit Service Worker, langsam | 56–119 ms | 59–173 ms | `/activities` +54 ms (Wochenansicht, Detaildialog) |
| JS-Heap | 3.9 MB | 4.1 MB | +0.2 MB |

- Keine Laufzeit-CDNs: Schriften liegen als lokale Assets im Build (`src/styles/cp-fonts.css`) und im Precache.
- Das Ziel aus 7.2c (Start-JS ≤ 220 KB gzip) bleibt erreicht; FCP langsam bleibt ≈ 2 s.
- Möglicher Folgeschritt: Fira Code (nur Ziffern/Code) erst bei Bedarf laden oder auf System-Monospace wechseln.

## Phase 8.4a – Charakterintegration (Vergleich mit Phase 8.2 @ `ff4459e`)

Gemessen mit `node tests/tools/perf-compare.mjs --runs=5` auf derselben Maschine direkt nacheinander (Median,
Telefon-Viewport 390×844, abgemeldet, Caching wie `vercel.json`). Der Stand 8.4a enthält bereits
`fetchPriority="high"` für die Hero-Figuren.

**Neue Bild-Assets** (`src/assets/characters/`, transparente WebP, q82, zwei Grössen für `srcset`):

| Datei | Pixel | Grösse |
|---|---|---|
| `avatar-male.webp` / `-sm` | 299×900 / 159×480 | 49.9 / 21.2 KB |
| `avatar-female.webp` / `-sm` | 294×900 / 157×480 | 56.2 / 23.0 KB |
| `coach-peki.webp` / `-sm` | 428×900 / 228×480 | 77.9 / 31.2 KB |
| **Summe** | | **≈ 259 KB** |

| Messgrösse | Phase 8.2 | Phase 8.4a | Δ / Ursache |
|---|---|---|---|
| Start-JS gzip | 214.2 KB | 214.6 KB | +0.4 KB (Figurenkomponente; SVG-Figur entfernt) |
| Start-CSS gzip | 22.7 KB | 23.5 KB | +0.8 KB (Hero, kompakte Zeilen) |
| JS gesamt gzip | 390.3 KB | 391.2 KB | +0.9 KB |
| Precache roh / gzip | 1’548 / 544.7 KB | 1’780 / 770.5 KB | Figuren (WebP, nicht weiter komprimierbar) im Precache für Offline-Home; Fira Code (≈ 27 KB) entfällt |
| Kalt `/`, Requests | 9 | 11 | 2 Figurenbilder (Avatar + Coach) |
| Kalt `/`, langsam: FCP / ready | 1’940 / 2’139 ms | 1’904 / 2’083 ms | unverändert (Rauschen) |
| Kalt `/`, langsam: LCP | 2’048 ms | 2’320 ms | +272 ms: LCP-Element ist jetzt das Figurenbild statt Text |
| Warm `/`, langsam: LCP | 588 ms | 620 ms | +32 ms |
| Kalt `/`, schnell: FCP / LCP | 144 / 152 ms | 128 / 156 ms | im Rauschen |

- Erster Inhalt (FCP) und Bedienbarkeit (ready) bleiben gleich; nur das grösste Element (die Figur) erscheint
  bei langsamer Verbindung rund 0.3 s später. Die Figuren laden ohne Layoutverschiebung (feste `width`/`height`).
- Mögliche Folgeschritte (nicht umgesetzt): kleinere Hero-Variante (≈ 640 px Höhe) für Telefone mit DPR 2,
  AVIF-Variante, oder nur die `-sm`-Bilder precachen.

## Phase 8.4b – CP-Trainingscoach (Vergleich mit Phase 8.4a @ `d854b62`)

Gemessen mit `node tests/tools/perf-compare.mjs` auf derselben Maschine, beide Stände direkt nacheinander
(Telefon-Viewport 390×844, abgemeldet, Caching wie `vercel.json`). Zwei vollständige Durchläufe (5 und 7 Läufe,
in umgekehrter Reihenfolge) und ein dritter Durchlauf nur mit dem langsamen Profil (9 Läufe). Die ersten beiden
Durchläufe zeigten beim kalten Home-Aufruf (langsam) einmal +430 ms und einmal +340 ms FCP bei nur +1.3 KB
Übertragung; der dritte Durchlauf mit mehr Läufen zeigte keinen Unterschied (Streuung bis 3.0 s). Die Tabelle
nennt für das langsame Profil den dritten Durchlauf, für das schnelle Profil den zweiten.

| Messgrösse | Phase 8.4a | Phase 8.4b | Δ / Ursache |
|---|---|---|---|
| Start-JS gzip | 214.6 KB | 214.9 KB | +0.3 KB (Tab-Symbole, Bereichsnavigation) |
| Start-CSS roh / gzip | 116.8 / 23.5 KB | 123.2 / 24.5 KB | +1.0 KB gzip (Übersicht, Prognosekarten, Navigation) |
| JS gesamt gzip | 391.2 KB | 392.9 KB | +1.7 KB (v. a. `PekiPage`-Chunk) |
| `PekiPage`-Chunk roh / gzip (lazy) | 167.2 / 53.9 KB | 172.7 / 55.3 KB | +1.4 KB gzip (Übersicht, Bereiche, Prognosekarten) |
| Precache roh / gzip | 1’780 / 770.5 KB | 1’793 / 773.2 KB | +2.7 KB |
| Kalt `/`, langsam: FCP / LCP / ready | 2’236 / 2’572 / 2’583 ms | 2’208 / 2’604 / 2’579 ms | im Rauschen |
| Deep Link `/peki`, langsam: FCP / LCP / ready | 2’016 / 2’388 / 2’456 ms | 2’008 / 2’428 / 2’550 ms | +94 ms ready (grössere Seite; Streuung ±150 ms) |
| Navigation zu `/peki`, langsam | 726 ms | 730 ms | unverändert |
| Deep Link `/peki`, schnell: FCP / LCP / ready | 124 / 156 / 174 ms | 124 / 152 / 169 ms | unverändert |
| Requests kalt `/` | 11 | 11 | unverändert |

- Keine neuen Abhängigkeiten, Bilder oder Schriften. Alle fünf CP-Bereiche liegen im bestehenden
  `PekiPage`-Chunk; ein Bereichswechsel lädt nichts nach und sendet keine Anfrage (E2E `cp-areas`).

## Phase 8.4c – Navigation, Kamera, Nose Counter, Screenshot-Import (Vergleich mit Phase 8.4b @ `d8f63f3`)

Gemessen mit `node tests/tools/perf-compare.mjs` auf derselben Maschine, beide Stände direkt nacheinander
(Telefon-Viewport 390×844, abgemeldet, Caching wie `vercel.json`): ein vollständiger Durchlauf mit 7 Läufen
(schnell + langsam) und ein zweiter Durchlauf nur mit dem langsamen Profil (9 Läufe, umgekehrte Reihenfolge).
Langsame Werte: erster / zweiter Durchlauf.

| Messgrösse | Phase 8.4b | Phase 8.4c | Δ / Ursache |
|---|---|---|---|
| Start-JS gzip | 214.9 KB | 215.1 KB | +0.2 KB (Menü-Knopf im Header, Navigation) |
| Start-CSS roh / gzip | 123.2 / 24.5 KB | 123.9 / 24.6 KB | +0.1 KB (Menü-Knopf, Safe Areas, 5er-Navigation) |
| JS gesamt gzip | 392.9 KB | 397.1 KB | +4.2 KB (Kamera, Import, Nose Counter, Symbole) |
| `ExerciseCamera`-Chunk gzip (lazy) | 22.0 KB | 23.6 KB | +1.6 KB (Vollbild-Aufbau, Hilfe, Ergebnisansicht) |
| `NoseCounter`-Chunk gzip (lazy) | 2.2 KB | 2.5 KB | +0.3 KB |
| `ImportPage`-Chunk gzip (lazy) | 29.7 KB | 31.1 KB | +1.4 KB (Schritte, Vorschau, Abschlusskarte) |
| Neue CSS-Chunks gzip (lazy) | – | 2.6 KB `camera` + 1.7 KB `ImportPage` | nur beim Öffnen von Kamera/Nose Counter bzw. Import |
| Precache Einträge / gzip | 46 / 773.2 KB | 50 / 781.7 KB | +4 Dateien (2 CSS, 2 Symbol-Chunks), +8.5 KB |
| Kalt `/`, langsam: FCP / LCP / ready | 2’004 / 2’516 / 2’230 · 1’984 / 2’512 / 2’266 ms | 1’996 / 2’488 / 2’238 · 2’028 / 2’524 / 2’269 ms | im Rauschen |
| Deep Link `/peki`, langsam: ready | 2’511 · 2’786 ms | 2’751 · 2’383 ms | Rauschen (Richtung wechselt; `PekiPage` unverändert) |
| Deep Link `/import`, langsam: FCP / ready | 1’916 / 2’390 · 1’876 / 2’302 ms | 1’864 / 2’463 · 1’876 / 2’513 ms | +73 / +211 ms ready: 4 zusätzliche Anfragen |
| Navigation zu `/import`, langsam | 425 · 418 ms | 456 · 470 ms | +31 / +52 ms (6 statt 2 Anfragen, +5.2 KB) |
| Navigation zu `/import` mit Service Worker, langsam | 132 · 68 ms | 113 · 110 ms | aus dem Precache, keine Übertragung |
| Deep Link `/import`, schnell: FCP / ready | 136 / 189 ms | 108 / 152 ms | im Rauschen |
| Requests kalt `/` | 11 | 11 | unverändert |

- Start-Bundle und Startseite bleiben praktisch unverändert; Kamera- und Import-Styles liegen in eigenen
  CSS-Dateien, die nur mit den bereits verzögert geladenen Chunks kommen.
- Einzige messbare Verschlechterung: Der Import lädt seit 8.4c sein eigenes CSS und vier sehr kleine
  Symbol-Chunks (`triangle-alert`, `rotate-ccw`, `shield`, `watch`, je ≈ 0.3 KB), die Vite abtrennt, weil
  Kamera und Import sie gemeinsam nutzen. Das kostet im langsamen Profil 4 Roundtrips (+0.1–0.2 s bis
  bedienbar), mit Service Worker nichts Spürbares. Möglicher Folgeschritt (nicht umgesetzt, betrifft die
  gesamte Chunk-Aufteilung): `build.rollupOptions.output.experimentalMinChunkSize` oder die Symbole im
  Start-Bundle belassen.
- Keine neuen Abhängigkeiten, Bilder oder Schriften.

## Phase 8.4d – Design-Feinschliff und Textreduktion (Vergleich mit Phase 8.4c @ `d6e1dc8`)

Gemessen mit `node tests/tools/perf-compare.mjs` auf derselben Maschine (Telefon-Viewport 390×844, abgemeldet,
Caching wie `vercel.json`): je ein Durchlauf mit 7 Läufen (schnell + langsam) und ein zweiter Durchlauf nur mit dem
langsamen Profil (9 Läufe). Langsame Werte: erster · zweiter Durchlauf.

| Messgrösse | Phase 8.4c | Phase 8.4d | Δ / Ursache |
|---|---|---|---|
| Start-JS gzip | 215.1 KB | 216.6 KB | +1.5 KB (neue Übersetzungen im DE-Katalog, `CpInfo`/`CpSwitch`, Pfeiltasten in `CpTabs`) |
| Start-CSS roh / gzip | 123.9 / 24.6 KB | 123.9 / 24.6 KB | unverändert: neue Regeln liegen in lazy CSS |
| JS gesamt gzip / Chunks | 397.1 KB / 27 | 401.1 KB / 27 | +4.0 KB (`PekiPage` +1.2, Kataloge +1.8) |
| CSS gesamt gzip | 28.8 KB | 32.1 KB | neues `PekiPage.css` (nur mit dem CP-Coach) |
| Precache Einträge / gzip | 50 / 781.7 KB | 51 / 788.9 KB | +1 Datei (`PekiPage.css`) |
| Kalt `/`, langsam: FCP / LCP / ready | 1’964 / 2’488 / 2’149 · 1’856 / 2’288 / 2’017 ms | 1’860 / 2’296 / 1’987 · 1’876 / 2’296 / 2’017 ms | im Rauschen |
| Deep Link `/peki`, langsam: LCP / ready | 2’372 / 2’779 · 2’400 / 2’679 ms | 2’520 / 2’559 · 2’524 / 2’567 ms | LCP +125–150 ms (zusätzliche CSS-Anfrage, 12 statt 11 Anfragen); bedienbar 110–220 ms früher |
| Navigation zu `/peki`, langsam / mit Service Worker | 627 / 133 ms | 634 / 100 ms | +1 Anfrage (CSS), im Rauschen |
| Deep Link `/import`, langsam: ready | 2’432 · 2’367 ms | 2’383 · 2’378 ms | unverändert (Import-CSS war bereits eigene Datei) |
| Deep Link `/peki`, schnell: FCP / ready | 112 / 150 ms | 88 / 127 ms | im Rauschen |
| Requests kalt `/` | 11 | 11 | unverändert |

- Die 8.4d-Regeln für den CP-Coach liegen in `src/features/peki/peki.css` (wird mit dem lazy `PekiPage`-Chunk
  geladen), Dateiauswahl und Kamera-Hinweise in `import.css` bzw. `camera.css`. Eine erste Fassung im globalen
  `cp.css` hätte das Start-CSS um +15.7 KB roh / +2.3 KB gzip vergrössert und wurde deshalb verschoben.
- Das Symbol „ChevronLeft“ hätte einen eigenen 0.3-KB-Chunk erzeugt (auch in `ActivitiesPage` genutzt); der
  Wochen-Zurück-Knopf nutzt deshalb das bereits geladene „ChevronRight“ gespiegelt.
- Einzige messbare Verschlechterung: Deep Link `/peki` im langsamen Profil, LCP +0.1–0.15 s durch die eigene
  CSS-Datei; mit Service Worker aus dem Precache. Keine neuen Abhängigkeiten, Bilder oder Schriften.

## Phase 8.5 – Wissensbibliothek (Vergleich mit Phase 8.4d @ `77c2eb9`)

Gemessen mit `node tests/tools/perf-compare.mjs --runs=7 --profiles=fast,slow` auf derselben Maschine
(Telefon-Viewport 390×844, abgemeldet, Caching wie `vercel.json`).

| Messgrösse | Phase 8.4d | Phase 8.5 | Δ / Ursache |
|---|---|---|---|
| Start-JS gzip | 216.6 KB | 217.5 KB | +0.9 KB (neue Übersetzungen im DE-Katalog, Menütext) |
| Start-CSS roh / gzip | 123.9 / 24.6 KB | 123.9 / 24.6 KB | unverändert: Bibliotheks-CSS ist lazy |
| JS gesamt gzip / Chunks | 401.1 KB / 27 | 426.4 KB / 28 | `FaqPage` 1.3 → 24.7 KB (Inhalte DE/EN); `pekiKnowledge` (9.7 KB) als eigener Chunk, `PekiPage` −9.5 KB |
| CSS gesamt gzip | 32.1 KB | 33.6 KB | neues `FaqPage.css` (1.5 KB, nur mit der Bibliothek) |
| Precache Einträge / gzip | 51 / 788.9 KB | 53 / 815.8 KB | +2 Dateien (`FaqPage.css`, `pekiKnowledge`) |
| Kalt `/`, langsam: FCP / LCP / ready | 1’968 / 2’428 / 2’148 ms | 1’948 / 2’480 / 2’102 ms | im Rauschen; Requests 11 → 11 |
| Deep Link `/peki`, langsam: LCP / ready | 2’548 / 2’628 ms | 2’596 / 2’665 ms | +1 parallele Anfrage (13 statt 12), gleiche Bytes; im Rauschen |
| Navigation zu `/peki`, langsam / mit Service Worker | 662 / 134 ms | 654 / 136 ms | 4 statt 3 Anfragen, unverändert |
| Deep Link `/import`, langsam: ready | 2’463 ms | 2’445 ms | unverändert, 15 Anfragen |

- Die Quellen der Bibliothek kommen aus dem bestehenden Register `pekiKnowledge.ts` (keine Kopie). Weil CP-Coach und
  Bibliothek es nun beide nutzen, liegt es in einem eigenen Chunk; der CP-Coach lädt dieselben Bytes in einer
  zusätzlichen, parallel vorgeladenen Datei.
- Eine erste Fassung nutzte Kategoriesymbole, die auch andere lazy Seiten verwenden (Trophy, ScanText, Camera,
  Timer); das erzeugte 4 Mini-Chunks und eine zusätzliche Anfrage für `/import`. Die Bibliothek nutzt deshalb
  eigene Symbole.
- Startseite und Start-CSS bleiben praktisch unverändert; keine neuen Abhängigkeiten, Bilder oder Schriften.

## Phase 9.4a – Responsive Layout und Home (Vergleich mit Produktion @ `bb7600b`)

`node tests/tools/perf-compare.mjs --runs=7 --profiles=fast,slow`, Median, gleiche Maschine, gleiche Sitzung.

| Messgrösse | `bb7600b` | 9.4a |
|---|---|---|
| Initiales JS (gzip) | 218,3 KB | 218,5 KB |
| Initiales CSS (gzip) | 24,6 KB | 24,7 KB |
| Gesamt-JS (gzip) / Chunks | 427,3 KB / 28 | 427,5 KB / 28 |
| Precache (Einträge / gzip) | 53 / 816,6 KB | 53 / 816,9 KB |
| fast Kaltstart Home FCP / LCP / bereit | 160 / 188 / 212 ms | 148 / 184 / 203 ms |
| fast Warmstart Home FCP / LCP / bereit | 124 / 136 / 153 ms | 136 / 136 / 141 ms |
| slow Kaltstart Home FCP / LCP / bereit | 2028 / 2528 / 2225 ms | 1980 / 2400 / 2181 ms |
| slow Warmstart Home FCP / LCP / bereit | 592 / 680 / 781 ms | 620 / 716 / 848 ms |
| slow Deep Link CP FCP / LCP | 1844 / 2644 ms | 1832 / 2612 ms |
| Anfragen Home kalt | 11 | 11 |

Bewertung: neutral. Bundle +0,2 KB gzip (Komponente «Letzter Lauf», Zürcher Wochenhilfe), gleiche Anzahl
Chunks und Anfragen. Abweichungen der Zeiten liegen im Messrauschen (Warmstart slow +68 ms bereit, Kaltstart
slow −44 ms). Die Figur bleibt `eager` mit `srcSet`; grösser dargestellt wird dieselbe Datei.

## Phase 9.4b – Aktivitäten-Redesign (Vergleich mit Phase 9.4a @ `9e481da`)

`node tests/tools/perf-compare.mjs --runs=7 --profiles=fast,slow`, Median, gleiche Maschine, gleiche Sitzung.

| Messgrösse | 9.4a `9e481da` | 9.4b |
|---|---|---|
| Initiales JS (gzip) | 218,5 KB | 220,7 KB |
| Initiales CSS (gzip) | 24,7 KB | 26,0 KB |
| Gesamt-JS (gzip) / Chunks | 427,5 KB / 28 | 431,6 KB / 28 |
| Precache (Einträge / gzip) | 53 / 816,9 KB | 53 / 822,3 KB |
| fast Kaltstart Home FCP / LCP / bereit | 148 / 172 / 190 ms | 144 / 168 / 184 ms |
| slow Kaltstart Home FCP / LCP / bereit | 1952 / 2364 / 2158 ms | 1952 / 2336 / 2165 ms |
| slow Warmstart Home FCP / LCP / bereit | 580 / 660 / 760 ms | 580 / 640 / 733 ms |
| slow Deep Link CP FCP / LCP / bereit | 1876 / 2704 / 2805 ms | 1876 / 2656 / 2723 ms |
| slow Deep Link Import FCP / LCP / bereit | 1868 / 2280 / 2534 ms | 1824 / 2232 / 2461 ms |
| Anfragen Home kalt / CP / Import | 11 / 13 / 15 | 11 / 14 / 14 |

Bewertung: Ladezeiten neutral (Abweichungen im Messrauschen). Initiales JS +2,2 KB gzip: die eigenen SVG-Symbole
und die Hilfen der Aktivitätenseite liegen im Startpaket, weil auch der Erfassungsdialog (Startpaket) die Symbole
zeigt. CSS +1,3 KB gzip für Filter, Tagesleiste und Detaildialog. Die Aktivitätenseite selbst bleibt ein eigener
Lazy-Chunk; ein gemeinsamer Hilfs-Chunk ist zwischen CP- und Import-Route verschoben (CP +1, Import −1 Anfrage).

## Phase 9.4c.2 – Garmin-EXP-Umsetzung (Vergleich mit Phase 9.4c.1 @ `c77bfaa`)

`node tests/tools/perf-compare.mjs --runs=7 --profiles=fast,slow`, Median, vorher/nachher, lokal (Chromium, synthetische Daten).

| Messgrösse | c77bfaa | 9.4c.2 |
|---|---|---|
| Initiales JS (gzip) | 220.7 KB | 223.0 KB |
| Initiales CSS (gzip) | 26.0 KB | 26.4 KB |
| Gesamt-JS (gzip) | 431.6 KB | 436.6 KB |
| JS-Chunks / Precache-Einträge | 28 / 53 | 28 / 53 |
| fast coldHome FCP / LCP / bereit | 164 / 192 / 206 ms | 172 / 204 / 221 ms |
| fast warmHome bereit | 147 ms | 165 ms |
| slow coldHome FCP / LCP / bereit | 1988 / 2400 / 2253 ms | 2024 / 2400 / 2226 ms |
| slow deepLinkPeki bereit | 2761 ms | 2778 ms |
| slow deepLinkImport bereit | 2578 ms | 2579 ms |
| Anfragen coldHome | 11 | 11 |

Zuwachs durch Statusanzeigen in der Aktivitätenliste und die neuen Texte; die Garmin-Auswahl liegt im Einstellungs-Chunk.
Die Aktivitätenseite lädt eine zusätzliche, schmale Abfrage (4 Spalten der Garmin-Importe) parallel zu den bestehenden
Abfragen. Abweichungen im schnellen Profil liegen im Bereich der Messstreuung; im langsamen Profil keine Änderung.

## Phase 9.5b – UI-Fundament (Vergleich mit Produktion @ `f6178f2`)

`node tests/tools/perf-compare.mjs --root=<f6178f2-Checkout> --runs=5 --profiles=fast,slow` gegen den 9.5b-Stand, gleiche
Maschine, direkt nacheinander (Median).

| Messgrösse | Vorher (`f6178f2`) | 9.5b |
|---|---|---|
| Initiales JS (gzip) | 223.0 KB | 218.1 KB |
| Initiales CSS (gzip) | 26.5 KB | 27.2 KB |
| Gesamt-JS / Gesamt-CSS (gzip) | 436.6 / 35.4 KB | 436.7 / 36.4 KB |
| JS-Chunks / Precache-Einträge | 28 / 53 | 30 / 55 |
| fast coldHome FCP / LCP / bereit | 132 / 160 / 170 ms | 136 / 164 / 174 ms |
| slow coldHome FCP / LCP / bereit | 1912 / 2344 / 2065 ms | 1908 / 2328 / 2067 ms |
| slow deepLinkPeki bereit | 2691 ms | 2647 ms |
| slow deepLinkImport bereit | 2468 ms | 2431 ms |
| Anfragen coldHome | 11 | 11 |

Initiales JS kleiner (doppelte Katalogschlüssel entfernt); CSS +0.7 KB gzip durch Token-Verweise und die
`CpButton`-Stile. Zwei neue Mini-Chunks (Icons `triangle-alert`, `link-2`, je 0.3 KB) entstehen durch die geänderte
Modulaufteilung der Aktivitätenliste. Das schnelle Profil für `/peki` ist bimodal (≈150 bzw. ≈420 ms in beiden
Ständen; Wiederholung mit 7 Läufen: Vorher 419 ms, 9.5b 418 ms) – keine Regression.
