# Coach Peki – Progression Stufe 1: Korrektur der Sicherheits- und Progressionsdefekte

Stand: 29.12.2026 · Basis `main` = `44ad08b` · Engine 2.0.2 · Scientific bleibt **off**. Diese Korrektur ist keine Freigabe und
keine Aktivierung. MED-P3-1, MED-P3-2, MED-P3-3, SW-P2-08 und SW-P2-11 bleiben gesperrt, auch in den Simulationen. Alle Daten sind
synthetisch. Die initiale Trainingsbasis aus [CP_SCIENTIFIC_BASIS_CORRECTION.md](CP_SCIENTIFIC_BASIS_CORRECTION.md) ist
unverändert.

## 1. Ergebnis

119 vollständige Verläufe (17 Läufer × 7 Verhaltensweisen) über den echten Serverpfad (Vorschau → Bestätigung):

| Prüfung | Vorher | Nachher |
|---|---|---|
| Vom Server abgelehnte eigene Vorschläge | 36 | **0** |
| Belastungssprünge: reguläre Woche mehr als 10 % über der höchsten der letzten vier gelaufenen Wochen (unter 75 min nicht gezählt) | 18 | **0** |
| Höchste geplante Woche | 340 min | 264 min |
| Phantom-Schritte (bestätigt, aber in den nächsten drei Belastungswochen nicht sichtbar) | 33 | **0** |
| Aufbauschritte, die im Plan ankommen | 110 | 136 |
| Zweite Häufigkeitsreduktion innert 28 Tagen | 8 | **0** |
| Erste Woche nach drei Wochen Pause: Qualitätseinheiten (17 Läufer) | 14 | **0** |
| Erste Woche nach drei Wochen Pause: längster langer Lauf / höchster Umfang | 150 / 185 min | 45 / 90 min |
| Leere Wochen vor dem Taper | 17 | 17 (offen, Abschnitt 5) |

Bei gut verträglichem Training liegt der mittlere Umfang bei 16 von 17 Läufern zwischen −1 und +1 % des bisherigen Werts. Die
Ausnahme ist `M-Erfahren` mit −4 % (Abschnitt 4).

**Einschränkung (unabhängiger Review, 29.12.2026):** Unter 75 min bleiben zwölf Sprünge von mehr als 10 %. Dieser Punkt und die übrigen
offenen Punkte stehen in Abschnitt 10 der [Entscheidungsvorlage](CP_SCIENTIFIC_LOAD_MODEL_DECISION.md). **NO-GO für die Pilotaktivierung.**

## 2. Was geändert wurde

| Defekt | Ursache | Korrektur | Ort |
|---|---|---|---|
| **D1** zu dichte Qualitätsreize | Der lange Lauf mit Renntempo-Blöcken (W21) zählte nicht als Qualität. Der Planer setzte die nächste Qualität zu früh, und der Validator lehnte den Vorschlag ab. | W21 im langen Lauf zählt für den Abstand von 7 Tagen. | `planner.ts` |
| **D2** inkonsistenter Zustand nach Basisanpassung | Bei Stufe E/X sank nur die Wochensumme der gespeicherten Dosis, die Teile blieben gleich. | Teile, Läufe und Wochensumme werden gemeinsam angepasst: zuerst lockere Läufe, dann Qualität, zuletzt der lange Lauf. | `package3Core.ts` `fitStoredState` |
| **D3** Sprung auf 340 min | Folge von D1: Die Basisprüfung wurde Woche für Woche abgelehnt. Später galt die ungeprüfte Selbstangabe (345 min) als Dosis. | durch D1 und D2 behoben | – |
| **D4** Mehrfachreduktion | Dieselben Wochen lösten nacheinander mehrere Reduktionen aus (z. B. 5 → 4 → 3 → 2 Läufe). | Eine Woche vor einer bestätigten Reduktion ist „beantwortet“ und begründet keine weitere. Paket 2 und Paket 3 lesen dieselbe Funktion. | `evidence.ts` `reductionAnsweredUntil` |
| **Phantom-Schritte** | Die Dosis stieg, aber Vorlagenraster und Obergrenzen liessen den Plan unverändert. Nachweise und Zeit waren verbraucht. | Vor dem Vorschlag wird der neue Plan gebaut. Steigt die Achse dort nicht, wird die nächste Achse geprüft (`STEP_NOT_IN_PLAN`). Der Server lehnt Phantom-Schritte zusätzlich ab. | `evidence.ts` `stepReachesPlan`, `package3.ts`, `revision.ts` |
| **Rückkehr nach Pause oder schlechten Wochen** | Basisprüfung und Progression wirken erst ab dem nächsten Montag. Die laufende Woche hatte noch die volle alte Belastung. | Der Plan-Check schlägt sofort eine Reduktion der laufenden Woche vor (Abschnitt 3). | `protection.ts` `returnReduction` |

Es gibt **keinen neuen gespeicherten Belastungszustand**. Alle neuen Prüfungen leiten ihre Werte aus gelaufenen Einheiten und dem
bestehenden Änderungsprotokoll ab. Genau diese Funktionen kann das spätere gemeinsame Modell übernehmen.

## 3. Rückkehr: Regel im Detail

Der Weg ist der vorhandene Plan-Check: Vorschau, Bestätigung, Serverprüfung. Ohne Bestätigung ändert sich nichts. Medizinische
Stopps haben Vorrang, und die Regel kann nur reduzieren.

- **Nach mindestens 14 Tagen ohne Lauf** (bestehender Wert `interruptionReviewDays.noOldQuality`): keine Qualität, höchstens drei
  Läufe, lockere Läufe bis 30 min. Der lange Lauf entspricht der Wiedereinstiegsdosis, die der bestehende Rückkehrpfad ab der
  Folgewoche plant (Stufe I, höchstens 45 min, nie mehr als bisher).
- **Nach schwachen Wochen:** Die offene Woche bleibt innerhalb von 110 % der höchsten der letzten vier gelaufenen Wochen, mindestens
  aber 75 min. Gekürzt wird nur so weit wie nötig: zuerst Qualität, dann der lange Lauf, dann lockere Läufe.
- **Plan-Check-Steigerungen** dürfen diese Grenze nicht überschreiten. In der Woche nach einer Pause werden keine angeboten.
- Die Regel gilt erst, wenn der Plan vier vollständige Wochen abdeckt. Der Planstart bleibt unberührt.
- **Seit 2.1.1 (Auftrag 83623):** Lässt eine aktuelle Pause in der laufenden Woche nichts mehr zu ändern übrig, gilt dieselbe Regel
  für die ganze Folgewoche ([Entscheid](CP_SCIENTIFIC_RETURN_WEEKEND.md)).

`H.recentLoadReturn` (4 Wochen, 1,10, 75 min) ist ein **neuer H-Kandidat ohne fachliche Freigabe**. Der Faktor 1,10 entspricht der
bestehenden Obergrenze der Basisprüfung (SW-P2-02), 75 min der bestehenden Woche der Stufe I.

**Grenze:** Eine Einheit am Tag der Prüfung selbst kann der Plan-Check nicht ändern (bestehende Regel „ab morgen“). Nach einer Pause
nennt er eine fordernde Einheit von heute als Hinweis.

## 4. Bewusste Abweichungen vom bisherigen Verlauf

- **`M-Erfahren` und `S-M-Langlaeufer150`:** Die Basisprüfung ersetzt die Selbstangabe neu schon am 25.01. statt am 22.02., weil der
  Server sie nicht mehr ablehnt. Bei `M-Erfahren` sinkt der mittlere Umfang dadurch von 258 auf 248 min (−4 %), beim Langläufer von
  260 auf 259. Die Regel dahinter (Median inklusive Entlastungswoche) ist die bekannte Blockade 2 und betrifft auch andere Läufer
  schon heute. Eine Korrektur wäre eine Belastungserhöhung und gehört in Stufe 2.
- **Verlauf „leistung“:** −7 % (`M-Erfahren`) und −3 % (Langläufer), weil die 340-Minuten-Wochen entfallen.
- **Verläufe „pause“ und „schlecht“:** 0 bis −14 % im Mittel. Das ist die beabsichtigte Reduktion der Rückkehrwoche. Umfang und
  langer Lauf am Ende sind bei „pause“ gleich wie vorher (Ausnahme: `HM-Anfaenger` 60/35 statt 62/37).
- **Simulationsregel:** Der Plan-Check wird in beiden Ständen jeden Montag ausgeführt, ausser direkt nach einem bestätigten
  Aufbauschritt. In der früheren Analyse entfiel er nach jeder Paket-3-Änderung. Ausserdem zählt W21 jetzt als langer Lauf. Darum
  weichen einzelne Vorher-Zahlen leicht von jener Analyse ab.

**Referenzpläne:** Paket 2 ist unverändert. In Paket 3 ändern sich `S-HM`, `HM-2h` und `BRK-HM` (weniger Phantom-Schritte, eine statt zwei
Reduktionen), in Paket 4 und in der Gesamtvalidierung einzelne Wochen aus denselben Gründen. In `7-interruption` läuft nach der Pause eine
Einheit mehr. Das verschiebt das feste Muster der ausgelassenen Einheiten, daher die tieferen Wochen im April und Mai (59 statt 70 min).

## 5. Weiterhin bestehende Probleme (Stufe 2 oder 3)

| Problem | Messwert nach Stufe 1 | Stufe |
|---|---|---|
| Basis sinkt trotz guter Verträglichkeit | 7 von 17 Läufern bei „gut“, z. B. 215 → 185, 295 → 217 | 2 |
| Kaum Aufbau über 14 bis 16 Wochen | 0 bis 2 wirksame Schritte; `M-Freizeit` bleibt bei 190/80, `S-M-Ausreisser150` erreicht 195/85 | 2 und 3 |
| Einmalige Verlängerung des langen Laufs geht wieder verloren | `M-Erfahren` 130 → 125 | 2 |
| Raster und Obergrenzen lassen keinen Schritt zu | 38 Prüfungen bei „gut“ mit `NO_AXIS_AVAILABLE` | 2 |
| Nach drei Wochen Pause kein Weg zurück | `M-Erfahren` höchstens 65 statt 260 min bis zum Rennen, alle Läufer 55 bis 70 min | 3 |
| Nach drei schlechten Wochen dauerhaft tief | `M-Freizeit` 62/37 statt 190/80 | 3 |
| **Leere Wochen bei Anfängern** nach drei schlechten Wochen | HM-/M-Anfänger 4 bis 5 Wochen ohne Einheit, danach 75 min | 3 |
| Marathon-Vorbereitung für Anfänger | 42 Wochen: 80/45 min; P1 meldet korrekt „noch nicht ausreichend“ | 3 |
| Langer Lauf nach schwachen Wochen teils mehr als 10 % über dem längsten der letzten vier Wochen | 7 Fälle, 30 bis 45 min (vorher 12, bis 125 min) | 2 |

**Zu den leeren Wochen:** Die Basisprüfung senkt auf 18 min, die kürzeste Einheit dauert 20 min. Ein Mindestwert von 20 min wurde
getestet und verworfen: Der Läufer blieb danach bis zum Rennen bei 20 min pro Woche, weil Steigerungen von 5 min in diesem Bereich
MED-P3-1 brauchen. Nötig ist ein fachlicher Entscheid über die Mindestdosis (Entscheid E6 der
[Entscheidungsvorlage](CP_SCIENTIFIC_LOAD_MODEL_DECISION.md)).

## 6. Version, Kompatibilität, Tests

- Engine **2.0.2**, weil sich Planungsregeln ändern: Vorschauen älterer Versionen werden beim Bestätigen abgelehnt. Bestätigte Pläne
  bleiben lesbar und änderbar. Keine Migration. App und Edge Function `peki-scientific` müssen bei einem späteren Deployment gemeinsam
  aktualisiert werden.
- Neuer Begründungscode `RECENT_LOAD_LIMIT` mit Text in Deutsch und Englisch.
- Neue Tests: `tests/pekiProgressionStage1.test.mjs`. Die Testhistorie eines bestehenden Rückgängig-Tests (B-2, 4.4) enthält neu Läufe bis zum
  Prüftag, sonst greift dort zu Recht die Rückkehrregel.
- Ein Browser-Test erwartete am 11.01. den Umfangsschritt 190 → 195 min (`HM-sub2`). Der Vergleich mit `main` zeigt: Dieser Schritt änderte
  keine Belastungswoche und senkte drei Entlastungswochen um 5 bis 10 min. Der Test prüft neu, dass kein Schritt angeboten und der Grund genannt wird.

## 7. Reproduzieren

Vier Teile parallel, je einmal für den alten und den neuen Stand (`--root` zeigt auf einen Checkout von `44ad08b`):

```bash
for i in 0 1 2 3; do node --experimental-strip-types docs/scientific-training/repro-progression/progression-sim.mjs --root /pfad/zu/main --shard $i/4 --out /tmp/vorher$i.json & done; wait
```

```bash
for i in 0 1 2 3; do node --experimental-strip-types docs/scientific-training/repro-progression/progression-sim.mjs --shard $i/4 --out /tmp/nachher$i.json & done; wait
```

```bash
node docs/scientific-training/repro-progression/compare.mjs /tmp/vorher /tmp/nachher docs/scientific-training/repro-progression/vorher-nachher.txt
```

Alle Verläufe Woche für Woche: [vorher-nachher.txt](repro-progression/vorher-nachher.txt).
