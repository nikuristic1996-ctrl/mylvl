# Coach Peki – funktionale Trainingsansicht

Reine Darstellung. Plandaten, Trainingsberechnung, Progressionsregeln und Freigaben sind unverändert; `shared/` und `supabase/` sind nicht angefasst.

## Vorher und nachher

| Bereich | Vorher vorhanden | Vorher nicht sichtbar | Jetzt |
|---|---|---|---|
| Einheit | Textliste der Abschnitte, Zeit/Distanz in der Zeile | Pausen nur als Halbsatz, keine Grafik, Vorgabe und Schätzung nicht getrennt, keine Zusammensetzung | Grafik, Abschnitte mit Wiederholungen und Pausen, Gesamtwerte mit «Vorgabe» oder «Schätzung», Zusammensetzung |
| Frühere Pläne | Fester Text | Aufbau der Tempoeinheit nur als Satz | Grafik aus genau diesem Text; unbekannte Texte werden nicht gedeutet |
| Anweisung | Zweck und Belastung | Wie man die Einheit läuft | Kurze Anweisung je Einheitsart, Deutsch und Englisch |
| Woche | Anzahl, Minuten, Kilometer in einer Zeile | «Erledigt» zeigte Planwerte; echte Läufe, Regenerationswoche, Tapering und Renntag fehlten in der Übersicht | Geplant, Geschätzt, Erledigt, Gelaufen getrennt; langer Lauf, schnelle Einheiten, Art der Woche |
| Anpassung | Art, Grund, Distanz/Zeit | Welche Einheit, Tag, Anstrengung, Pace vorher/nachher | Betroffene Einheiten mit gespeicherten Werten vorher und nachher |

## Aufbau

- `workoutStructure.ts`: Ansichtsmodell einer Einheit (rein lesend). Quelle sind die gespeicherten Abschnitte. Schätzung und Tempobereiche kommen aus `trainingPace.ts`.
- `PekiWorkoutStructure.tsx`: Grafik (`WorkoutStructureChart`, wiederverwendbar), Abschnitte, Gesamtwerte, Anweisung.
- `weekOverview.ts`, `PekiWeekOverview.tsx`: Wochenwerte. «Gelaufen» zählt nur Läufe, die mit einer Einheit verknüpft sind.
- `planChangeDetails.ts`, `PekiChangeDetails.tsx`: Einheiten einer Planänderung.
- `src/i18n/pekiTrainingCopy.ts`: Texte in beiden Sprachen, nur im Peki-Teil geladen.

## Regeln der Darstellung

- Breite = Zeit; bei reinen Distanzangaben Breite = Distanz. Abschnitte sind mindestens 2 px breit. Höhe = Mitte der gespeicherten Anstrengung (RPE).
- Bei Distanz-Wiederholungen ist die Distanz die Vorgabe, Zeiten tragen «≈».
- Ohne verlässliche Pace steht nur die Anstrengung. Fehlt eine Grundlage, steht das dort statt eines Werts.
- Wurde eine Tempoeinheit eines früheren Plans auf lockere Anstrengung angepasst, zeigt die Grafik keine Belastungsabschnitte mehr; der ursprüngliche Text bleibt als solcher bezeichnet.
- Für Wochenzeile, nächste Einheit, Tagesansicht, Detail, Grafik, Anweisung und Planänderung gilt eine gemeinsame Vorgabe (`currentTarget.ts`, nächster Abschnitt).
- Vorschauen und Simulationen zeigen nie «Erledigt» oder «Gelaufen».

## Aktuell gültige Vorgabe nach einer Anpassung

**Ursache des P1-Befunds:** Die frühere Engine lockert eine Tempoeinheit, indem sie nur Anstrengung, Distanz und Zeit ersetzt. Einheitsart, Titel und eine gespeicherte Tempo-Pace bleiben im Plan (`pekiAdaptation.ts`). `workoutGuide` las diese Pace als aktuelle Vorgabe. Ohne gespeicherte Pace nahm es nach der ursprünglichen Einheitsart den Tempobereich des Modells, was denselben Fehler ergab.

**Warum nur die Darstellung geändert ist:** Die Datenbankfunktion lehnt jede Pace-Änderung ab, die nicht von `refresh_pace` stammt (`20261210120000_peki_adaptation_safety.sql`). Eine Engine-Änderung würde das Speichern von Anpassungen verhindern. Die Korrektur in der Darstellung wirkt auch für bereits gespeicherte Pläne.

**Regeln**
- Gelockert ist eine Tempoeinheit der früheren Engine, deren Anstrengung keine RPE ab 5 mehr nennt.
- Eine gelockerte Einheit zeigt eine Pace nur, wenn genau die Lockerung sie neu gesetzt hat (gespeicherte Werte vorher und nachher). Sonst steht die aktuelle Anstrengung. Auch der Modellbereich für lockere Läufe wird nicht eingesetzt.
- Die alte Pace steht nur in der Planänderung unter «Bisher»; unter «Neu» steht dann «—».
- Fehlende, unvollständige oder unmögliche Pace-Werte (ausserhalb 2:00–30:00 min/km) gelten als unbekannt.
- Eine Scientific-Einheit zeigt nur ihren eigenen gespeicherten Bereich, nie den des früheren Modells. Ein schneller Bereich ohne schnellen Abschnitt gilt nicht.
- Titel und Zweck sind gespeicherte Texte und bleiben unverändert.

## Reproduzierbare Planmatrix

`docs/scientific-training/repro-training-view/plan-matrix.mjs` berechnet die 108 synthetischen Pläne (36 Eingaben × frühere Engine, Scientific, Entwicklungsplan) und vergleicht sie mit `plan-matrix.json` (Eingaben und Prüfsumme je Fall). Gesamtprüfsumme `6708c9c554eaa4bb2f6a2f12b9014ac3ac1ff6ec100eced0c81664f5d3b983fb`, aufgezeichnet mit der Base `7848b87`.

```bash
git worktree add --detach /tmp/base 7848b87804a4e73c1edb01e773d2997dbb63c478
node --experimental-strip-types --no-warnings docs/scientific-training/repro-training-view/plan-matrix.mjs /tmp/base
node --experimental-strip-types --no-warnings docs/scientific-training/repro-training-view/plan-matrix.mjs
```

Einzige Normalisierung: `createdAt` (Zeitpunkt des Aufrufs) und `planId` werden vor der Prüfsumme entfernt.

## Überschneidungen

- PR 101 ändert ebenfalls `PekiPage.tsx`; PR 100 und 101 ändern die Sprachkataloge. Die neuen Texte liegen deshalb in einer eigenen Datei, die Kataloge sind unverändert. Eine Probe-Zusammenführung mit PR 100, 101 und 102 ergab keine Konflikte.
- CP - Mobile: keine Änderung an Capacitor, nativen Projekten oder Paketen. Die Ansicht braucht weder Hover noch Plattformfunktionen; geprüft ab 320 px Breite.
- Die früheren Katalogtexte `Segment …`, `{count} × {block}` und `{gap} between` werden nicht mehr verwendet. Sie bleiben vorerst stehen, um Konflikte in den Katalogen zu vermeiden.
