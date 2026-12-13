# MYLVL – Architektur und Modulgrenzen (Stand Phase 7.2b inkl. Codex-Review)

Phase 7.2a hatte die Kopplung zwischen Browser-App und Edge Functions inventarisiert (Audit-Befund P1-6):
9 Kanten Edge Function → `src/`, 5 Kanten `src/` → `supabase/functions/_shared/`, ein Zyklus
`src/gameEngine.ts` ↔ `_shared/gameEngine.ts` und 12 Browser-Module (eines mit `localStorage`) im Deno-Bundle von
`peki-adaptive`. Phase 7.2b hat die gemeinsamen Fachregeln nach `shared/domain/` verschoben. **Alle Ausnahmelisten
sind leer**; `tests/architectureBoundaries.test.mjs` (Teil von `npm test`) erzwingt die Regeln unten.

## Struktur

```
shared/domain/               # Fachregeln, laufzeitneutral (Browser, Deno, Node-Tests)
  activity/                  # Activity-Typen, activityRow, activityTimeline, stepEstimation
  exp/                       # gameEngine (EXP-/Level-Regeln), awardService.prepareAward, level, progressionStats
  camera/                    # cameraValidation (Validierungsvertrag Client ↔ Server)
  peki/                      # pekiEngine, Analysis, Adaptation, Pace, State, RunEligibility, Knowledge, Simulation,
                             # PlanActions, ObservedPace, RaceForecast, VolumeCheck, WorkoutMatching
src/                         # React-App (Browser)
  App.tsx                    # Kompositionswurzel: Hooks → AppShell → Routen (160 Zeilen, vorher 2’619)
  main.tsx                   # Einstieg: Service Worker, Router, Sprache
  app/                       # AppShell (Rahmen, Sidebar, Topbar, mobile Navigation), navigation.ts (Menü-Konfiguration)
  pages/                     # Dashboard, AvatarPage, ActivitiesPage, ProgressPage, ImportPage, SettingsPage
  components/                # wiederverwendbar: AvatarFace, PageHeading, LevelCard, ActivityList, ActivityModal,
                             # PageErrorBoundary
  hooks/                     # useAuthSession, useCloudProfile (Cloud-Zustand + Sync), useActivityActions,
                             # usePwa (Installation/Update), useToast
  state/appData.ts           # lokaler Demo-Zustand + localStorage (nur Browser)
  state/sessionScope.ts      # Sitzungsbindung asynchroner Ergebnisse (Generation je Anmeldung)
  services/                  # supabase.ts (Client), supabaseData.ts (Laden/Speichern über Supabase)
  i18n/                      # Kataloge DE/EN, LanguageProvider
  features/
    activities/              # EXP-Vorschau, Formatierung von Aktivitäten
    camera/                  # Kamera V3, Nose Counter, Pose-Erkennung, Diagnosemodus
    garmin/                  # Garmin-Karte und Statusauswertung
    import/                  # Screenshot-OCR, Prüfdialog
    peki/                    # PekiPage, usePekiCoachState (Laden/Speichern/Verknüpfen), Panels, Anzeigehilfen
supabase/functions/          # Deno-Handler: award-activity, garmin-personal, peki-adaptive
  _shared/                   # nur Infrastruktur: cors.ts, garmin.ts, garminDiagnostics.ts
types/shared-runtime.d.ts    # minimale Laufzeit-Deklaration (crypto.randomUUID) für die neutrale Typprüfung
```

## Regeln (automatisch geprüft)

1. `supabase/functions/**` importiert nie `src/**` (Allowlist `functionsToSrc`: leer).
2. `src/**` importiert nie `supabase/functions/**` (Allowlist `srcToFunctions`: leer).
3. `shared/domain/**` importiert nur `shared/domain/**`, immer mit expliziter `.ts`-Endung (Deno-kompatibel);
   keine Bare-Imports (`react`, `@supabase/...`), keine `.tsx`.
4. `shared/domain/**` benutzt keine Host-Globals (`window`, `document`, `localStorage`, `sessionStorage`,
   `navigator`, `Deno`, `process`, `Buffer`). Zusätzlich typprüft `tsconfig.shared.json` den Ordner ohne DOM-Lib.
5. Edge-Bundles enthalten nur `supabase/functions/**` und `shared/domain/**`; die Liste der mitgebündelten
   `shared/domain`-Module ist in `sharedModulesInEdgeBundles` dokumentiert (14 Module). Ein neues Modul im Bundle
   lässt den Test scheitern, bis es bewusst eingetragen ist.
6. Browser-Persistenz und UI bleiben in `src/` (z. B. `src/state/appData.ts`); Fachlogik wird nie dupliziert.

Neue Fachregel, die Browser und Server brauchen → nach `shared/domain/<domäne>/`. Eine Ausnahme in die Allowlist
einzutragen, nur damit ein Build durchläuft, ist nicht vorgesehen.

## Edge Functions und Deployment

Die Handler importieren gemeinsame Regeln relativ, z. B. `../../../shared/domain/exp/awardService.ts`. Das
Deployment lädt – wie schon vor 7.2b für die `src/`-Importe von `peki-adaptive` – ab dem Repository-Wurzelordner
hoch (`supabase functions deploy … --use-api` aus dem Repo-Root, vgl. `garmin-edge-deploy.yml`). Der Workflow
`garmin-edge-deploy.yml` reagiert jetzt auch auf Änderungen unter `shared/domain/**`; `phase6-camera.yml` prüft die
neuen Pfade mit `deno check`.

**Paketierungsprüfung mit der echten Supabase CLI (Codex-Review P2):** `tests/tools/edge-packaging-check.mjs`
führt `supabase functions deploy <name> --use-api --project-ref …` für alle drei Functions aus – dieselbe CLI-Version
(3.5.0) und derselbe Befehl wie das Produktionsdeployment –, aber gegen einen lokalen Capture-Server (CLI-Profil mit
`api_url` auf 127.0.0.1, Dummy-Token, nicht existierende Projekt-Ref; der Server antwortet 400). Geprüft wird der
tatsächliche Multipart-Upload: genau Einstiegspunkt + lokaler Importgraph inklusive `shared/domain/**`, Pfade relativ
zum Repository-Root, Inhalt byte-identisch, nichts aus `src/`, `entrypoint_path` und `verify_jwt = true`; zusätzlich
typprüft `deno check` die hochgeladenen Dateien allein in einem leeren Verzeichnis. Ergebnis (CLI 3.5.0 und 2.58.5):
award-activity 5 Dateien (3 aus `shared/domain`), garmin-personal 7 (3), peki-adaptive 14 (11). Gegenprobe: Der Stand
vor 7.2b (Importe aus `src/`) fällt durch. Läuft in CI (`phase6-camera.yml`). **Grenze:** Die serverseitige
Bündelung durch Supabase nach dem Upload wird nicht ausgeführt (das ginge nur mit einem echten Deployment); geprüft
ist, dass die CLI alle benötigten Dateien mit korrekten Pfaden hochlädt und diese für sich vollständig und typkorrekt
sind. Es findet kein Deployment und kein Kontakt zur Supabase-API statt.

Prüfung lokal: `deno check supabase/functions/<name>/index.ts` sowie
`DENO=<pfad> node tests/tools/edge-bundle-report.mjs [--json]` (Module je Bereich, Bundle-Grösse roh/gzip).
Ergebnis 7.2b: alle drei Functions typprüfen auch in einer isolierten Kopie aus nur `supabase/` + `shared/`;
Bundle-Grössen unverändert (Zahlen in `docs/PERFORMANCE_BASELINE.md`).

## Fehlerbehandlung im Browser

`PageErrorBoundary` umschliesst die gerouteten Seiten. Ein Renderfehler einer Seite zeigt einen lokalisierten
Hinweis („Diese Seite konnte nicht angezeigt werden.“) mit „Erneut versuchen“ und „Zurück zur Übersicht“; Shell,
Navigation, Toast und Dialoge bleiben bedienbar, ein Seitenwechsel setzt die Boundary zurück. Fehlermeldung,
Stack und Seitendaten werden weder angezeigt noch geloggt (eine generische Konsolenzeile; `onCaughtError` in
`main.tsx` unterdrückt Reacts Standardausgabe gefangener Fehler). Die bestehenden Fehler- und Sicherheitspfade
(Cloud-Sync-Meldung, PEKI fail-closed, Garmin fail-closed, Versionsprüfung beim Speichern) sind unverändert.

### Bekannte Grenzen der Error Boundary (Codex-Review P2)

- **App-Shell:** Renderfehler in `AppShell` (Sidebar, Topbar, mobile Navigation, PWA-Hinweis) liegen ausserhalb der
  Boundary und machen die App unbrauchbar (React entfernt den Baum). Die Shell rendert nur einfache Profilwerte.
- **Overlays:** Aktivitätsdialog und Toast werden über den `overlays`-Slot neben den Seiten gerendert, also ebenfalls
  ohne Boundary.
- **Kamera:** `ExerciseCamera`/Nose Counter laufen im Aktivitätsdialog; ein Renderfehler dort ist nicht eingegrenzt.
  Fehler beim Kamerastart, bei MediaPipe oder im Erkennungsloop sind dagegen asynchron und werden von der Kamera
  selbst behandelt (bestehende Meldungen, Diagnosemodus) – nicht von einer Boundary.
- **Asynchrone Fehler:** Error Boundaries fangen nur Fehler beim Rendern. Fehler in Event-Handlern, Promises, Timern
  und Netzwerkaufrufen (Cloud-Sync, Speichern, Garmin, PEKI, OCR) behandeln die jeweiligen Pfade selbst (Meldung,
  fail-closed). Unbehandelte Promise-Ablehnungen landen weiterhin nur in der Konsole des Browsers.
- **Fehler in `main.tsx`/Provider** (Router, Sprache) vor der ersten Seite sind nicht abgedeckt.

Eine Ausweitung (eigene Boundary für Dialog/Kamera, globales Fehlerkonzept) ist bewusst nicht Teil von 7.2b.

## Sitzungsbindung asynchroner Ergebnisse und Requests (Codex-Review P1/P2, zwei Runden)

`src/state/sessionScope.ts` vergibt je Identität (Benutzer-ID + Supabase-`session_id`) eine Generation; Anmelden,
Abmelden, Kontowechsel und eine neue Sitzung desselben Kontos erhöhen sie, ein Token-Refresh nicht. Der
Auth-Listener (`useAuthSession`) schaltet sie synchron weiter, bevor React neu rendert.

**Requests:** Jeder authentifizierte Supabase-Aufruf des Frontends trägt ausdrücklich den Token seiner Sitzung
(`requestForScope`/`invokeForScope`, intern `pinnedAuthorization(scope)`), nie den Token, den supabase-js beim
Senden gerade hält:

- `pinnedAuthorization` liest die Sitzung unmittelbar vor dem Senden über supabase-js (ein ablaufender Token
  derselben Sitzung wird dabei erneuert) und gibt ihn nur zurück, wenn **der Token selbst** (`sub`- und
  `session_id`-Claim) zum Scope gehört und der Scope danach noch aktiv ist. Ein Token eines anderen Kontos oder einer
  späteren Anmeldung desselben Kontos wird für einen älteren Scope nie zurückgegeben – auch nicht im Fenster, in dem
  ein anderer Tab die gespeicherte Sitzung schon gewechselt hat, das Auth-Event dieses Tabs aber noch aussteht.
- Ist der Scope vor dem Senden nicht mehr aktiv, wird **nichts gesendet** (`SessionChangedError`, kein Nebeneffekt).
- Ein bereits gesendeter Request bleibt beim ursprünglichen Konto; seine Antwort, sein Fehler und sein `finally`
  ändern nach einem Wechsel keinen Zustand der neuen Sitzung (`requestForScope` wirft nach der Antwort ebenfalls
  `SessionChangedError`, Aufrufer prüfen zusätzlich `isCurrentSessionScope`).
- Der Token wird nur als Header-Wert an genau diesen Supabase-Request übergeben, nie gespeichert, geloggt oder
  weitergegeben; `sessionScope.ts` ist das einzige Modul, das `access_token` liest (Quelltest).
- Der Quelltest „every authenticated Supabase request … carries the pinned token“ (`tests/pwaUpdate.test.mjs`)
  schlägt fehl, sobald ein `.from("…")`, `.rpc("…")` oder `.functions.invoke(` ohne gepinnten Header hinzukommt.

| Pfad | Requests | Zustand |
|---|---|---|
| `useCloudProfile` → `loadCloudData` (Saison-Archiv-RPC, Profil, EXP/Level, Seasons, Statistik, Rewards, Aktivitäten, Garmin-Timeline) | alle 13 Aufrufe gepinnt; vor jeder weiteren Stufe Scope-Prüfung, danach wird nichts mehr gesendet | ganze Ansicht gehört einer Generation; neutrale Ansicht im selben Render; Antworten/Fehler/Meldungen alter Generationen verworfen; je Generation ersetzt nur eine neuere Ladung die Ansicht |
| `useActivityActions` (Aktivität, Avatar) | gepinnt | Ergebnis, Neuladen, Meldung nur für die aktive Sitzung |
| `usePekiCoachState` (Plan laden, speichern, Lauf verknüpfen) | gepinnt (Laden neu in dieser Runde) | Fehlertext/Busy nur für die aktive Sitzung |
| `PekiAdaptivePreview` (Status, automatisches `evaluate`, Verlauf, `revert`) | gepinnt; ein für A vorbereitetes `evaluate`/`revert` wird nach einem Wechsel nicht gesendet | Lauf-Buchhaltung (laufende Reviews, Ergebnisse, Sequenzen) je Generation; Anzeige wird beim Wechsel im Render zurückgesetzt; Server-Plan wird nur für Sitzung, Plan und neueste Antwort übernommen |
| `PekiServerSimulation` (`preview`) | gepinnt | Ergebnis/Fehler/Lade-Zustand je Generation |
| `PekiRaceForecastPanel` (Snapshot speichern, Verlauf lesen) | gepinnt | Verlauf/Status/Warnung je Generation, schon im ersten Render nach dem Wechsel |
| `GarminSettingsCard` (Status, Importe, Duplikat-Kandidaten, Verknüpfen, Vorschau, Vergabe, Löschen, Sync inkl. Status-Nachprüfung) | gepinnt; eine nach dem Wechsel bestätigte bzw. fortgesetzte Aktion wird nicht gesendet | Status, Importzeilen, Vorschau, Meldungen, Busy werden beim Generationswechsel im Render zurückgesetzt (kein nachträglicher `useEffect`-Reset), auch bei gleicher Benutzer-ID mit neuer Sitzung; laufende Syncs zählen je Generation |
| Seiten insgesamt | – | Seitenbereich ist zusätzlich nach der Generation geschlüsselt und startet je Sitzung neu |
| Aktivitätsdialog, Toast | – | werden bei jedem Sitzungswechsel geschlossen |

Nicht gepinnt (kein Kontobezug des Requests): Anmelden/Abmelden (`signInWithOtp`, `signInWithOAuth`, `signOut`) und
die Auth-Lesezugriffe von `useAuthSession`. `garminPekiData.loadGarminTrainingHistory` hat derzeit keinen Aufrufer und
verlangt jetzt ebenfalls einen gepinnten Header.

Serverseitige Eigentümer-, Versions-, Idempotenz- und Undo-Prüfungen, EXP-, Garmin- und PEKI-Regeln sowie die beiden
Automatik-Schalter sind unverändert. Getestet in `tests/e2e/session-switch.e2e.mjs` (8 Fälle) und
`tests/e2e/session-security.e2e.mjs` (12 Fälle, davon 6 Negativtests, die auf `d3768a1` fehlschlagen).

## Erweiterungspunkte für CP – Coach Peki (Phase 8.x, nicht umgesetzt)

Die Designreferenz liegt unter `docs/design/coach-peki-stitch/` (siehe README dort). 7.2b implementiert davon
nichts; die Struktur ist aber so geschnitten, dass die geplanten Bereiche ohne erneutes Aufbrechen von `App.tsx`
anschliessen können:

| Künftiger Bereich | Ansatzpunkt |
|---|---|
| Neue Navigation | `src/app/navigation.ts` (eine Konfiguration für Desktop und Mobil) und `src/app/AppShell.tsx` |
| Animierter Avatar / Editor, Maskottchen-Emotionen | `src/components/AvatarFace.tsx`, `src/pages/AvatarPage.tsx`; Zustand über `useCloudProfile`/`useActivityActions` |
| Tagesbegrüssung, Coach-Hinweise | Dashboard-Seite + PEKI-Zustand aus `usePekiCoachState`; Regeln gehören nach `shared/domain/peki` |
| Benachrichtigungen, Challenges | eigener Hook unter `src/hooks/`, Overlays über den `overlays`-Slot der `AppShell` |
| Feed, Leaderboard, Freunde | neue Seiten unter `src/pages/` bzw. `src/features/<bereich>/`, Datenzugriff in `src/services/` |
| FAQ / Wissensbibliothek | neue Seite; PEKI-Wissen liegt bereits laufzeitneutral in `shared/domain/peki/pekiKnowledge.ts` |

Jede neue Seite ist automatisch durch `PageErrorBoundary` eingegrenzt, sobald sie als Route in `App.tsx` steht.
