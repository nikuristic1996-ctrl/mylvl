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
- Vorschauen und Simulationen zeigen nie «Erledigt» oder «Gelaufen».

## Überschneidungen

- PR 101 ändert ebenfalls `PekiPage.tsx`; PR 100 und 101 ändern die Sprachkataloge. Die neuen Texte liegen deshalb in einer eigenen Datei, die Kataloge sind unverändert. Eine Probe-Zusammenführung mit PR 100, 101 und 102 ergab keine Konflikte.
- CP - Mobile: keine Änderung an Capacitor, nativen Projekten oder Paketen. Die Ansicht braucht weder Hover noch Plattformfunktionen; geprüft ab 320 px Breite.
- Die früheren Katalogtexte `Segment …`, `{count} × {block}` und `{gap} between` werden nicht mehr verwendet. Sie bleiben vorerst stehen, um Konflikte in den Katalogen zu vermeiden.
