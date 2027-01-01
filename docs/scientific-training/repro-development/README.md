# Simulation des Entwicklungsplans (Stufe 4)

Nur synthetische Läufer. Der Weg ist der echte Serverweg: Plan erstellen, dann jeden Montag Wochenauswertung und Plan-Check, jeweils Vorschau und Bestätigung.

```bash
mkdir -p /tmp/dev && for i in 0 1 2 3; do node --experimental-strip-types docs/scientific-training/repro-development/development-sim.mjs --shard $i/4 --out /tmp/dev/$i.json --print > /tmp/dev/$i.txt & done; wait
```

205 Verläufe: die 152 Kombinationen der früheren Simulation (`repro-progression`), zehn Läufer ohne oder mit wenig Aufzeichnungen (`O-…`; `-Dok` ist derselbe Läufer mit Aufzeichnungen) und Verläufe ohne freiwillige Rückmeldung.

Ergebnis: kein Fehler, keine vom Server abgelehnte Änderung. Ein Hinweis der eigenen Regelprüfung bleibt: `S-HM-Wiedereinstieg/leistung` steigt in der Woche nach einem Wettkampf in einer Entlastungswoche um 15 %. Das ist die
Rückkehr zum schon gelaufenen Umfang und wurde als vertretbar beurteilt. Mit geschlossener Stufe 4 sind die 152 früheren Verläufe byte-identisch zu `main`.

Verlauf «gut»: umfangreichste Woche, längster Lauf, schnellere Minuten pro Woche (Beginn → Höchstwert) und ihr grösster Wochenanteil.

| Läufer | Kat. | Woche min / km | Langer Lauf min / km | Schnell min | Anteil | Läufe | Arten |
|---|---|---|---|---|---|---|---|
| 10k-Anfaenger | I | 124 / 13.3 | 50 / 5.4 | 0 → 15 | 14 % | 3 | 4 |
| 10k-Erfahren | E | 255 / 45.5 | 70 / 12.4 | 10 → 22.8 | 9 % | 5 | 6 |
| 10k-Freizeit | E | 197 / 29.3 | 80 / 11.7 | 10 → 22.3 | 11 % | 3 | 6 |
| 5k-Anfaenger | I | 117 / 12.7 | 46 / 5 | 0 → 15 | 14 % | 3 | 4 |
| 5k-Erfahren | E | 195 / 33.9 | 60 / 10.6 | 1 → 22.3 | 11 % | 4 | 6 |
| 5k-Freizeit | E | 162 / 23.2 | 65 / 9.3 | 1 → 22.3 | 14 % | 3 | 6 |
| HM-Anfaenger | E | 145 / 15.9 | 65 / 7.1 | 1 → 18 | 13 % | 3 | 5 |
| HM-Erfahren | X | 295 / 52.4 | 120 / 21.2 | 1 → 28.6 | 10 % | 5 | 8 |
| HM-Freizeit | E | 282 / 41.4 | 125 / 18.2 | 1 → 28.5 | 10 % | 4 | 8 |
| M-Anfaenger | E | 135 / 14.6 | 60 / 6.5 | 0 → 18 | 15 % | 3 | 5 |
| M-Anfaenger-42Wo | E | 290 / 33.4 | 150 / 17.2 | 0 → 24 | 13 % | 3 | 7 |
| M-Erfahren | X | 345 / 61.5 | 160 / 28.1 | 10 → 30 | 9 % | 5 | 8 |
| M-Freizeit | X | 285 / 39.6 | 130 / 17.8 | 10 → 30 | 11 % | 4 | 8 |
| O-10k-Freizeit | E | 196 / 29.6 | 80 / 11.9 | 8 → 22.5 | 12 % | 3 | 6 |
| O-5k-Erfahren-6 | X | 220 / 41.2 | 70 / 12.6 | 1 → 20.9 | 10 % | 6 | 6 |
| O-5k-Neustart | I | 91 / 11.3 | 36 / 4.5 | 0 → 3 | 4 % | 3 | 2 |
| O-HM-Erfahren | X | 290 / 49 | 130 / 21.5 | 1 → 25 | 9 % | 4 | 8 |
| O-M-6Wochen | X | 255 / 41 | 125 / 20.1 | 0 → 24 | 9 % | 4 | 3 |
| O-M-Anfaenger-Ehrgeiz | I | 125 / 16.1 | 60 / 7.9 | 0 → 15 | 12 % | 4 | 3 |
| O-M-Erfahren | X | 335 / 51.4 | 165 / 25.1 | 10 → 30 | 9 % | 4 | 8 |
| O-M-Erfahren-Dok | X | 360 / 58.1 | 175 / 28.1 | 10 → 30 | 8 % | 4 | 8 |
| O-M-OhneLeistung | X | 350 / 56.6 | 170 / 27.4 | 10 → 30 | 9 % | 4 | 8 |
| O-M-Widerspruch | I | 185 / 27.4 | 75 / 11.2 | 0 → 24 | 13 % | 5 | 3 |
| S-HM-KurzeHistorie | X | 295 / 48 | 130 / 20.7 | 1 → 26 | 9 % | 4 | 8 |
| S-HM-Wiedereinstieg | I | 205 / 30.8 | 70 / 10.5 | 0 → 24 | 14 % | 4 | 6 |
| S-M-Ausreisser150 | X | 285 / 39 | 130 / 17.6 | 10 → 30 | 11 % | 4 | 8 |
| S-M-Langlaeufer150 | X | 365 / 58.6 | 175 / 28.3 | 10 → 30 | 8 % | 4 | 8 |
| X-20km-Longruns | X | 315 / 51.5 | 130 / 21.2 | 1 → 30 | 10 % | 5 | 8 |
| X-Klein-20 | I | 90 / 9.1 | 45 / 4.5 | 0 → 8 | 10 % | 2 | 2 |
| X-Klein-40 | I | 90 / 9.1 | 45 / 4.5 | 0 → 8 | 10 % | 2 | 2 |
| X-Klein-60 | I | 106 / 11.3 | 45 / 4.8 | 0 → 15 | 14 % | 3 | 3 |
| X-Klein-75 | I | 124 / 13.3 | 50 / 5.4 | 0 → 15 | 14 % | 3 | 4 |

## Qualitätseinheiten

`quality-scenarios.mjs` spielt die Szenarien A–P für vier Distanzen über 21 Wochen durch. `ROOT=<Checkout> PLAIN=1` rechnet dieselben Läufe mit einem anderen Stand ohne die freiwillige Angabe.

```bash
node --experimental-strip-types docs/scientific-training/repro-development/quality-scenarios.mjs m > /tmp/quality-m.json
```
