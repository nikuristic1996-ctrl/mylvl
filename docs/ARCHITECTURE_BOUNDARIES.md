# MYLVL – Architekturgrenzen `src/` ↔ `supabase/functions/` (Stand Phase 7.2a)

Vorbereitung für Audit-Befund P1-6 (bidirektionale Kopplung). In Phase 7.2a wird **nichts verschoben**; die
Abhängigkeiten sind inventarisiert und durch `tests/architectureBoundaries.test.mjs` (Teil von `npm test`)
eingefroren. Erlaubte Kanten stehen in `tests/architectureBoundaries.allowlist.json`; jede neue oder entfernte
Kante lässt den Test scheitern, bis Allowlist und dieses Dokument bewusst angepasst sind.

## Ist-Zustand

### Edge Functions → `src/` (9 Kanten, alle aus `peki-adaptive/handler.ts`)

| Ziel in `src/` | Zweck |
|---|---|
| `pekiAnalysis.ts`, `pekiAdaptation.ts`, `pekiPace.ts`, `pekiSimulation.ts` | PEKI-Analyse, Anpassungsvorschläge, Paces, Simulation – identische Logik wie im Browser |
| `pekiState.ts` | Decoder/Validierung des gespeicherten Plan-Dokuments |
| `pekiRunEligibility.ts` | gemeinsame Laufauswahl (Phase 6.14) |
| `activityRow.ts`, `activityTimeline.ts` | gemeinsame Zeilenabbildung und Garmin-Timeline |
| `domain.ts` | gemeinsame Typen (`Activity` …) |

Transitiv landen **12 `src`-Module** im Deno-Bundle von `peki-adaptive` (zusätzlich `gameEngine.ts`,
`pekiEngine.ts`, `pekiKnowledge.ts`). Sie müssen laufzeitneutral bleiben: keine `.tsx`, keine Bare-Imports, kein
Browser-Supabase-Client. Einzige dokumentierte Ausnahme: `src/domain.ts` enthält `loadData/saveData` mit
`localStorage` (lokaler Demo-Modus) – wird vom Edge-Code nicht aufgerufen, ist aber mitgebündelt.

### `src/` → `supabase/functions/_shared/` (5 Kanten)

| Quelle | Ziel | Zweck |
|---|---|---|
| `src/gameEngine.ts` | `_shared/gameEngine.ts` | Re-Export der EXP-Regeln (eine Quelle für Vorschau und Server) |
| `src/ExerciseCamera.tsx`, `poseRecognition.ts`, `plankRecognition.ts`, `poseTrace.ts` | `_shared/cameraValidation.ts` | Kamera-Validierungsvertrag (Client erzeugt, Server prüft) |

`src/` importiert nie einen Function-Einstiegspunkt, nur `_shared/` (ebenfalls per Test erzwungen).

### Bewertung

Beide Richtungen sind fachlich begründet: Die Regeln existieren bewusst nur einmal. Das Problem ist der Ort:
Fachlogik liegt teils im Browser-Ordner, teils im Function-Ordner, und `src/gameEngine.ts` ↔
`_shared/gameEngine.ts` bildet einen Zyklus über die Ordnergrenze. Duplizieren wäre schlechter als die Kopplung.

## Zielstruktur (Vorschlag für Phase 7.2b ff.)

```
shared/domain/            # reines TypeScript, nur relative Imports, keine DOM-/React-/Deno-APIs
  activity/               # Activity-Typen, activityRow, activityTimeline
  exp/                    # gameEngine (Regeln), awardService.prepareAward
  camera/                 # cameraValidation, Trace-Format
  peki/                   # pekiEngine, Analysis, Adaptation, Pace, State, RunEligibility, Knowledge, Simulation
src/                      # React-App; importiert shared/domain, nie supabase/functions
supabase/functions/       # Deno-Handler; importieren shared/domain, nie src
```

Regeln für die Zielstruktur (später als Erweiterung dieses Tests):

1. `shared/domain/**` importiert nur `shared/domain/**`.
2. `src/**` → erlaubt: `shared/domain/**`; verboten: `supabase/functions/**`.
3. `supabase/functions/**` → erlaubt: `shared/domain/**`, `_shared/**` (Infrastruktur wie CORS); verboten: `src/**`.
4. Browser-Persistenz (`loadData/saveData`) wandert aus `domain.ts` nach `src/`.

Migrationspfad: Module einzeln verschieben (ein PR je Domäne), jeweils mit Re-Export am alten Ort für eine
Übergangszeit, Allowlist schrumpfen lassen, Edge-Functions-Bundles per Deno-Check und die bestehenden
Integrationstests prüfen. Keine Fachlogik-Änderung bei Verschiebungen.
