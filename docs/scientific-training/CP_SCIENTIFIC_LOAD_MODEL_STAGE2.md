# Coach Peki – Gemeinsames Belastungsmodell, Stufe 2

Stand: 29.12.2026 · Basis `main` = `ebf78b5` · Engine **2.1.0** · Scientific bleibt **off**. Umgesetzt sind E1 bis E5 und R1 bis R9 (R7 nur als
Hinweis). Das ist keine Freigabe und keine Aktivierung. MED-P3-1, MED-P3-2, MED-P3-3, SW-P2-08 und SW-P2-11 bleiben gesperrt, auch in
allen Simulationen. Alle Daten sind synthetisch. Es gibt keine Migration und keinen neuen gespeicherten Zustand.

Der Product Owner hat E1 bis E8 als **Produktrichtung** bestätigt. Das ersetzt keine sportwissenschaftliche oder ärztliche Freigabe.

## 1. Ergebnis

119 vollständige Vorbereitungen (17 Läufer × 7 Verhaltensweisen) über den echten Serverpfad (Vorschau → Bestätigung):

| Prüfung | 2.0.2 | Stufe 2 |
|---|---|---|
| **Zwingend** | | |
| Abgelehnte eigene Vorschläge oder ungültige Pläne (15) | 0 | 0 |
| Schritte ohne Wirkung im Plan (4) | 0 | 0 |
| Wochen über 110 % der letzten vier gelaufenen, ab 75 min (9) | 0 | 0 |
| Steigerung bei Schmerz oder wiederholt schlechter Rückmeldung (11) | 0 | 0 |
| Qualität in der ersten Woche nach der Pause (10) | 0 | 0 |
| **Qualitätsziele** | | |
| Wirksame Steigerungsschritte | 136 | **209** |
| Basis bei gutem Verlauf am Ende tiefer als am Start | 7 von 17 | **1 von 17** |
| Höchste Woche gegenüber der ersten, Verlauf «gut» (Median) | 106 % | 109 % |
| dasselbe, Verlauf «verpasst» | 101 % | 108 % |
| dasselbe, Verlauf «schlecht» | 83 % | 87 % |
| Leere Wochen vor dem Taper | 17 | **3** (alle mit gemeldetem Schmerz) |
| Letzte Woche vor dem Taper unter der Hälfte der Vorwoche | 23 | **3** |
| Wochen unter 75 min mit mehr als +10 % (O1) | 12 | 11 (offen, Stufe 3) |
| Höchste Woche nach drei Wochen Pause gegenüber vorher (Median) | 49 % | 48 % (offen, Stufe 3) |

Der eine Fall mit tieferer Basis ist `S-HM-KurzeHistorie`: Dort ersetzt die Messung (90 min) eine zu hohe Selbstangabe (240 min). Das ist gewollt.

Höchste reguläre Woche / langer Lauf in Minuten, erste Woche → letzte vier reguläre Wochen, Verlauf «gut»:

| Läufer | 2.0.2 | Stufe 2 |
|---|---|---|
| 5 km Anfänger | 55/30 → 71/31 | 55/30 → 72/32 |
| 5 km Freizeit | 105/45 → 113/45 | 105/45 → 114/45 |
| 5 km erfahren | 170/60 → 170/60 | 180/60 → 182/63 |
| 10 km Anfänger | 55/30 → 76/31 | 55/30 → 76/31 |
| 10 km Freizeit | 135/60 → 143/60 | 135/60 → 145/62 |
| 10 km erfahren | 180/70 → 193/70 | 190/70 → **221/73** |
| HM Anfänger | 70/35 → 76/38 | 70/35 → 78/40 |
| HM Freizeit | 185/75 → 188/75 | 195/75 → **206/83** |
| HM erfahren | 210/100 → 223/100 | 220/100 → **258/110** |
| M Anfänger | 70/35 → 73/38 | 70/35 → 75/40 |
| M Anfänger, 42 Wochen | 70/35 → 80/45 | 70/35 → **87/52** |
| M Freizeit | 190/80 → 190/80 | 200/80 → **212/92** |
| M erfahren | 235/125 → 249/130 | 245/125 → **284/129** |
| M, Ausreisser 150 min | 190/80 → 195/85 | 200/80 → **215/95** |
| M, regelmässig 150 min | 260/150 → 264/155 | 270/150 → 280/150 |
| HM, kurze Historie | 90/40 → 100/42 | 90/40 → 103/45 |
| HM, Wiedereinstieg | 70/45 → 70/45 | 70/45 → 70/45 |

**Ehrliche Grenzen:** Kleine Umfänge wachsen kaum, weil +5 % von 70 min nur 3,5 min sind. Nach einer Pause gibt es weiterhin keinen Weg zurück.
Beides ist Stufe 3. Für einen Marathon bleiben 87/52 min (Anfänger) zu wenig; P1 sagt das weiterhin offen. Ein 5-km-Freizeitläufer fällt in
einer Entlastungswoche von 114 auf 54 min.

**Ein Verlauf ist schlechter als in 2.0.2:** `M-Anfaenger-42Wo` nach zwei Wochen Krankheit bleibt bis zum Rennen bei 40 bis 55 min ohne langen Lauf
(2.0.2: 60 bis 78 min). In 2.0.2 lehnte der Server die schützende Reduktion wegen eines Fehlers ab, und der Aufbau lief
ungeschützt weiter. Mit der Reduktion greift eine bestehende Sperre: Der Schritt von 25 auf 30 min löst das Distanzsignal aus und
wird zurückgenommen. Die Ausnahme dafür ist MED-P3-3 und bleibt geschlossen. Das braucht einen Fachentscheid, siehe
[Stufe 3](CP_SCIENTIFIC_LOAD_MODEL_STAGE3_PROPOSAL.md), Abschnitt 5.

Der Vergleich Woche für Woche steht in
[compare-119-output.txt](repro-stage3/compare-119-output.txt) und [compare-extra-output.txt](repro-stage3/compare-extra-output.txt).

## 2. Was umgesetzt ist

| Entscheid, Regel | Umsetzung | Ort |
|---|---|---|
| **E1, R1–R3** ein Stand | `loadState` berechnet Wochenumfang, langen Lauf, Häufigkeit und Qualität aus Läufen, Rückmeldungen und bestätigten Änderungen. P1, P2, P3, Plan-Check und Validator lesen diese Funktion. Gespeichert wird nur die bestätigte Änderung. | `loadState.ts` |
| **E2, R2** nachhaltig | Ein Schritt gehört zum Stand, sobald er in zwei regulären Wochen gelaufen und vertragen wurde, höchstens +10 % pro bestätigte Änderung. Entlastung, Taper und einzelne Abweichungen senken ihn nicht. Den langen Lauf verlängert nur noch P3, nicht mehr zusätzlich der Plan-Check. | `package2.ts`, `package3.ts`, `adapt.ts` |
| **E3, R5** flexible Dauer | Lange Läufe minutengenau auf allen Stufen, runde 5-Minuten-Werte zuerst. Lockere Läufe bis 60 min auch für Stufe E. | `library.ts`, `config.ts` |
| **E4, R4** Achse nach Ziel | HM und M: langer Lauf, dann der Umfang, der ihn trägt. 5 und 10 km: Umfang und Häufigkeit zuerst. Keine Rotation. | `package3.ts` `axisOrderOf` |
| **E5** ein Schritt | Der längere lange Lauf und die dadurch grössere Woche zählen als ein Schritt, solange Wochenrahmen und Deckel halten. | `package3.ts`, `revision.ts` |
| **R6** einmal reduzieren | Beantwortete Wochen senken nicht erneut. Der frühere Stand bleibt als Orientierung lesbar, nie als Dosis. | `loadState.ts`, `package2.ts` |
| **R7** Hinweis (O3, O4) | Nach mindestens 14 Tagen ohne Lauf auf Home, in Übersicht und Plan, mit Knopf zum Plan-Check, Frage nach dem Grund und Prüfung vor dem Trainingsstart. Er bleibt bis 28 Tage nach dem ersten Lauf, solange die Woche zu gross ist. Ohne Bestätigung ändert sich nichts. | `protection.ts` `returnHintDue`, `PekiPage.tsx` |
| **R8** Schutz | Passt nicht alles in die Woche, werden lockere Läufe gekürzt, bevor vertragene Qualität oder der lange Lauf entfällt. | `planner.ts` |
| **R9** Sicherheit | Check-in, medizinische Stopps, Belastungssignale, absolute Deckel und Bestätigung sind unverändert. | – |

Zusätzlich behoben:

- **Leere Wochen (O5).** Passte eine Einheit nicht in die kleine Woche, fiel sie ganz weg. Jetzt bleibt der längste passende lockere
  Lauf. Eine leere Woche wird in der App erklärt.
- **Woche vor dem Taper.** Ein langer Lauf auf einem Taper-Tag verdrängte alle lockeren Läufe (10 km erfahren: 59 → 144 min).
- **Fehlender Check-in.** Fehlte nur der Check-in, empfahl P3, den letzten Schritt zurückzunehmen. Jetzt bleibt das Training gleich, und
  eine Steigerung bleibt gesperrt. Beschwerden führen weiterhin zu einer Reduktion.
- **Unterbrechung nach langem Lauf.** Der Server lehnte eine schützende Reduktion ab, wenn der letzte Lauf knapp über dem gespeicherten Wert lag.

- **Eine Laufbasis (P2-Befund, 29.12.2026).** Belastungsstand, Basisprüfung, Steigerung und Wiederaufbau lesen Läufe nur noch über
  `canonicalRuns` (`observation.ts`), also über `selectPekiRuns`. Mögliche Garmin-Duplikate, abgelehnte, Demo- und unbestätigte Einträge zählen nicht
  mehr als Belastung: Zwei Wochen mit 75 min und je einem 20-min-Duplikat ergeben 75 statt 95 min. Ist eine Einheit mit dem zweiten Eintrag desselben Laufs
  verknüpft, zählt der Lauf genau einmal. Vergleich mit Head `73bc1d4`: alle 119 und 33 Verläufe sind in Stufe 2 und Stufe 3 Zeichen für Zeichen
  gleich, denn die Simulation enthält nur bestätigte Läufe ohne Duplikate. Die Fehlerfälle prüft `tests/pekiCanonicalRuns.test.mjs`.

**Entfernt:** Einmalschritte des Plan-Checks beim langen Lauf, die zweite Berechnung der regulären Wochenminuten in P2, die Sperre
«noch nicht übernommen» als eigene Buchführung in P3 und die feste Achsenrotation. Bestehende Pläne bleiben lesbar.

## 3. Wissenschaftliche Einordnung

Klassen A bis E gemäss [Evidenzprüfung](CP_SCIENTIFIC_EVIDENCE_REVIEW.md).

| Regel | Einordnung |
|---|---|
| Einzellauf höchstens 110 % des längsten der letzten 30 Tage | **direkt gestützt** als Warnsignal (L01, Klasse B), nur für erfahrene Läufer und Distanz |
| Weniger Belastung nach 14 Tagen Pause | **indirekt gestützt** (L11, L55, L76): Leistung sinkt messbar; die Schwelle selbst ist nicht untersucht |
| Wochenrahmen +5 % | **Heuristik** (Klasse C). L53 fand keinen Schutz durch langsameren Aufbau, L01 keinen Zusammenhang mit dem Wochenvergleich |
| Zwei vertragene Wochen pro Schritt, zwei Wochen für «tragfähig» | **Heuristik** ohne belegte Zahl |
| Achse nach Zieldistanz | **Heuristik**, trainingswissenschaftlich üblich |
| Lockere Läufe bis 60 min für Stufe E, minutengenaue lange Läufe | **Heuristik**, keine Quelle (SW-P2-09, Klasse D) |
| Runde 5-Minuten-Werte, Hinweis vor der Einheit, keine leeren Wochen | **Produktentscheid** |

Offen für die Fachperson (Sportwissenschaft): `easyMinutesRange.E` bis 60 min, minutengenaue lange Läufe auf allen Stufen (Erweiterung SW-P2-09), der
Stand aus zwei regulären Wochen (SW-P2-01 bis SW-P2-05, SW-P3-01, SW-P3-02), Achse nach Ziel und E5.

## 4. Reproduzieren

```bash
node --experimental-strip-types docs/scientific-training/repro-progression/progression-sim.mjs --out stage2.json
node --experimental-strip-types docs/scientific-training/repro-progression/progression-sim.mjs --set extra --out extra.json
```

`--root <checkout>` misst einen anderen Stand (2.0.2: `ebf78b5`). `repro-stage3/compare.mjs` erstellt die Vergleichstabellen. Tests:
`tests/pekiLoadModel.test.mjs`. Die Sicherheitsmatrix (`tests/tools/peki-safety-matrix.mjs`) führt die Unterschiede zu 2.0.2 als Stufe `LM-2`.
