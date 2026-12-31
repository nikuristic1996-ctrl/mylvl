# Stufe A: Vergleich der Trainingsberechnung

Prüft, ob Stufe A die Berechnung verändert. Verglichen wird das vollständige Ergebnis des Planers (Wochen, Einheiten, Abschnitte, Tempo) Zeichen für Zeichen.
Die 240 Eingaben sind synthetisch und stehen im Skript: fünf Ziele, drei Trainingshäufigkeiten, vier Umfänge, zwei Niveaus, je als Grundplan und als Entwicklungsplan.

```bash
mkdir -p /tmp/mylvl-base && git archive origin/main shared package.json | tar -x -C /tmp/mylvl-base
node --experimental-strip-types --no-warnings docs/scientific-training/repro-stage-a/engine-compare.mjs /tmp/mylvl-base .
```

| Stand | Ergebnis |
|---|---|
| Node 22, Basis `main` 745c15c | 240 Fälle, 240 Pläne, 240 identisch, 0 abweichend, Prüfsumme `1738bda8938694b7` |

**Eigene, private Daten:** Ein drittes Argument nimmt eine lokale Datei `{ profile, activities, now }`. Sie wird nur gelesen; ausgegeben wird nur, ob die Ergebnisse
gleich sind. Eine solche Datei gehört nicht ins Repository.
