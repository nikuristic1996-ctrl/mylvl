# MYLVL – Architektur und Modulgrenzen (Stand Phase 7.2b)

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
  App.tsx                    # Kompositionswurzel: Hooks → AppShell → Routen (156 Zeilen, vorher 2’619)
  main.tsx                   # Einstieg: Service Worker, Router, Sprache
  app/                       # AppShell (Rahmen, Sidebar, Topbar, mobile Navigation), navigation.ts (Menü-Konfiguration)
  pages/                     # Dashboard, AvatarPage, ActivitiesPage, ProgressPage, ImportPage, SettingsPage
  components/                # wiederverwendbar: AvatarFace, PageHeading, LevelCard, ActivityList, ActivityModal,
                             # PageErrorBoundary
  hooks/                     # useAuthSession, useCloudProfile (Cloud-Zustand + Sync), useActivityActions,
                             # usePwa (Installation/Update), useToast
  state/appData.ts           # lokaler Demo-Zustand + localStorage (nur Browser)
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

Nicht von der Seiten-Boundary abgedeckt: Fehler in `AppShell` selbst und im Aktivitätsdialog (inkl. Kamera), der als
Overlay ausserhalb der Seiten gerendert wird.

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
