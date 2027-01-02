# Wiedereinstieg nach einer Laufpause am Wochenende

Aufträge 83621 und 83623. **Der Product Owner hat Option B gewählt; sie ist seit Engine 2.1.1 umgesetzt.** Nichts ist aktiviert.

## Umsetzung von Option B

- Ist von der laufenden Woche ab morgen nichts mehr offen und besteht eine Pause von mindestens 14 Tagen (oder endete sie in
  dieser Woche), prüft der Plan-Check die **ganze Folgewoche** mit denselben Regeln und Werten. Hinweis und Vorschlag gibt es
  dadurch an allen sieben Wochentagen, und die Montagseinheit lässt sich noch rechtzeitig ersetzen.
- Spätere Wochen bleiben unverändert. Nach der Bestätigung verlangt der Montag keine weitere Änderung.
- 13 Tage am Samstag bleiben 13 Tage: Es wird nicht auf Montag hochgerechnet.
- Ohne aktuelle Pause ändert sich nichts. Die Grenze aus den letzten Wochen wartet wie bisher auf den Montag, weil der Lauf von
  heute noch kommen kann.
- **Sechstägiger Prüfzeitraum** (`reviewHorizonDays`): bleibt für alle übrigen Prüfungen. Für den Wiedereinstieg reicht er nicht,
  weil er am Samstag am Freitag endet. «Höchstens drei Läufe» und eine Wochengrenze gelten aber nur für eine ganze Woche.
- Entwicklungspläne sind ausgenommen: Ihre Wochenprüfung plant ohnehin jeden Tag ab morgen neu.

Die folgenden Abschnitte beschreiben den Stand vor der Umsetzung.

## Befund

Der Plan-Check nach mindestens 14 Tagen ohne Lauf ändert nur offene Einheiten **ab morgen und bis Sonntag** der laufenden
Kalenderwoche ([Regel, Abschnitt 3](CP_SCIENTIFIC_PROGRESSION_STAGE1.md)). Darum hängt das Ergebnis vom Wochentag ab. Beispiel:
Halbmarathonplan, Lauftage Mo, Mi, Fr, Sa, letzter Lauf vor 21 Tagen.

| Tag | Hinweis und Startsperre | Plan-Check |
|---|---|---|
| Montag bis Freitag | ja | schlägt eine leichtere Restwoche vor |
| Samstag | ja, der lange Lauf von heute ist gesperrt | keine Änderung möglich: heute ist nicht änderbar, am Sonntag ist nichts geplant |
| Sonntag | **nein** | keine Änderung, auch nicht für den Montag |
| Folgemontag | ja, eine intensive Einheit ist gesperrt | schlägt eine leichtere Restwoche vor; die Montagseinheit selbst bleibt unverändert |

Die Kalenderberechnung ist korrekt: gleiches Ergebnis von 00:00:01 bis 23:59:59 Uhr Zürcher Zeit, über Jahreswechsel, beide
Zeitumstellungen und den Schalttag, unabhängig von der Zeitzone des Rechners (`tests/pekiReturnWeekday.test.mjs`).

## Behoben

- Der Browsertest erwartete an jedem Tag eine Änderung und rechnete mit dem echten Datum. Er läuft jetzt mit fester Uhr für alle
  sieben Wochentage. Für Samstag und Sonntag prüft er zusätzlich den Wechsel zum Montag.
- Ist nur die heutige Einheit zu früh, meldete der Plan-Check «Dein Plan passt bereits», obwohl die App dieselbe Einheit sperrt.
  Er sagt jetzt, dass sie zu früh ist und dass er erst ab morgen ändern kann.

## Entscheidungsvorlage (entschieden: B)

Am Sonntag sieht jemand nach drei Wochen Pause die intensive Einheit vom Montag ohne Hinweis und mit normalem Startknopf. Erst am
Montag greift die Sperre. Dann lässt sich diese Einheit aber nicht mehr durch eine lockere ersetzen.

| Option | Wirkung | Fachlich |
|---|---|---|
| A. Beibehalten | Schutz ab Montag durch Hinweis und Sperre, die Montagseinheit fällt faktisch aus | keine Änderung |
| **B. Folgewoche einbeziehen (Empfehlung)** | Ist von der laufenden Woche ab morgen nichts mehr offen, gilt dieselbe Regel mit denselben Werten für die Folgewoche. Hinweis und Plan-Check wirken dann auch am Wochenende. | Geltungsbereich der Regel ändert sich, keine neuen Schwellenwerte. Braucht Freigabe; der Prüfhorizont «heute + 6 Tage» deckt am Samstag nur bis Freitag ab und ist mitzuentscheiden. |
| C. Nur Hinweis am Sonntag | Der Hinweis erscheint auch am Sonntag, der Plan-Check ändert weiterhin nichts | nur Anzeige, aber neuer Text nötig, weil der heutige einen Vorschlag verspricht |

Die Scientific Engine ist in der Produktion gesperrt, Nutzende sind nicht betroffen.
