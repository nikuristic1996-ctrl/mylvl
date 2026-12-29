# Coach Peki – Regelvorschlag Stufe 3: kleine Umfänge, Pausen, Steigerungsgrössen

Stand: 29.12.2026 · baut auf [Stufe 2](CP_SCIENTIFIC_LOAD_MODEL_STAGE2.md) auf. **Nur simuliert, nicht freigegeben und nicht produktiv.** Die Regeln stehen
ausschliesslich in einer isolierten Kopie, die `repro-stage3/stage3-overlay.mjs` erzeugt. Ein Test prüft, dass der produktive Code sie nicht enthält.
MED-P3-1, MED-P3-2, MED-P3-3, SW-P2-08 und SW-P2-11 bleiben auch in der Simulation gesperrt.

## 1. Empfehlung in Kürze

1. **Wiederaufbau nach gesunder Pause (E7): zur Fachprüfung empfohlen.** Er bringt Läufer mit etwa 100 min pro Woche oder mehr wieder in die Nähe des
   früheren Stands, statt sie bis zum Rennen bei 60 bis 75 min zu halten.
2. **Kleine Umfänge (E6): +15 min statt sofort 75 min.** Das entschärft grosse Sprünge. Es löst den Aufbau kleiner Umfänge aber nicht.
3. **Schritte ab 3 min (E8).** Kleinere Schritte entfallen, der lange Lauf wächst trotzdem.
4. **Nicht empfohlen:** 5-Minuten-Schritte beim langen Lauf unter 50 min. Sie überschreiten die am besten belegte Grenze.

## 2. Bevorzugte Regelvariante

| Nr. | Regel | Zahlen |
|---|---|---|
| **S3-1** kleine Wochen | Eine Woche liegt höchstens 10 % über der höchsten der letzten vier gelaufenen. Bis 75 min sind auch +15 min erlaubt. Kleine Wochen werden mit passenden Läufen gefüllt, statt ganze Läufe zu streichen. | mindestens 40 min (2 × 20, bei Bedarf Lauf-Geh) statt heute 75 min auf einmal |
| **S3-2** gesunde Pause, 14 bis 35 Tage | Der frühere Stand bleibt bekannt. Nach der vorsichtigen Rückkehrwoche steigt die Stufe **nur nach einer erfolgreichen Woche**. Eine misslungene Woche wiederholt die Stufe, eine Entlastungswoche zählt nicht. | 35 → 50 → 70 → 85 % der früheren Woche. Langer Lauf zuerst höchstens 45 min, dann höchstens +10 min über dem längsten vertragenen Lauf seit der Rückkehr |
| **S3-3** Qualität | erst nach zwei erfolgreichen Wochen; über 85 % gilt die normale Progression | – |
| **S3-4** kein schneller Weg | bei Krankheit, Verletzung, Beschwerden, Warnzeichen, unbekanntem Grund oder mehr als 35 Tagen | bestehende Regeln |
| **S3-5** sinnvolle Schritte | Der lange Lauf steigt um mindestens 3 min, runde 5-Minuten-Werte zuerst, höchstens 5 min. Der Distanzdeckel rechnet mit dem eigenen Tempo der langen Läufe. | +10 % in Zeit und Distanz bleiben die Grenze |

**Erfolgreiche Woche:** mindestens drei vertragene Läufe (oder alle geplanten, wenn es weniger sind), mindestens 80 % der Minuten, keine negative
Rückmeldung, kein Schmerz.

**Einzelne Ausfälle und wiederholt schlechte Wochen** sind bereits mit Stufe 2 abgedeckt: Eine einzelne Abweichung senkt nichts. Wiederholte Ausfälle senken
einmal, und danach geht es ab dem tatsächlich gelaufenen Stand weiter. Medizinische Warnzeichen sind davon ausgenommen.

### Zur Hypothese «drei bis fünf gut vertragene Läufe»

Die Variante verlangt drei vertragene Läufe **pro Stufe**, nicht drei bis fünf Läufe bis zum alten Stand. Drei bis fünf Läufe sind rund eine Woche. Dafür, dass danach die
volle frühere Belastung vertretbar ist, gibt es in der vorhandenen Aufarbeitung keinen Beleg («Kein Protokoll für die Rückkehr nach einer Trainingspause ist als bestes belegt»). Als
Auslöser für die nächste Stufe ist die Zahl plausibel, als Freigabe des alten Stands nicht.

## 3. Ergebnis der Simulation

119 Vorbereitungen:

| Prüfung | 2.0.2 | Stufe 2 | Stufe 3 |
|---|---|---|---|
| Abgelehnte Vorschläge, Schritte ohne Wirkung, Steigerung bei Schmerz | 0 | 0 | 0 |
| Wochen über 110 %, ab 75 min, ohne Wiederaufbau | 0 | 0 | 0 |
| dasselbe im Wiederaufbau nach gesunder Pause | 0 | 0 | **20** |
| Wochen unter 75 min mit mehr als +10 % | 12 | 11 | 20 (11 ohne Pausenverläufe) |
| davon mehr als +15 min | 7 | 7 | **1** |
| Leere Wochen vor dem Taper | 17 | 3 | 3 |
| Nach drei Wochen Pause: höchste Woche gegenüber vorher (Median) | 49 % | 48 % | **76 %** |
| Schritte des langen Laufs unter 3 min | 60 von 69 | 105 von 166 | **0 von 153** |

**20-km-Läufer** (HM-Plan, lange Läufe um 120 min, 5 Läufe pro Woche), drei Wochen gesunde Pause in den Wochen 6 bis 8. Woche / langer Lauf in Minuten:

| Woche | 5 | 9 | 10 | 11 | 12 (E) | 13 | 15 | 17 | 19 | 21 |
|---|---|---|---|---|---|---|---|---|---|---|
| 2.0.2 | 255/120 | 90/45 | 70/45 | 70/45 | 55/30 | 70/45 | 70/45 | 70/45 | 70/45 | 70/45 |
| Stufe 2 | 265/120 | 90/45 | 70/45 | 70/45 | 55/30 | 70/45 | 70/45 | 70/45 | 70/45 | 70/45 |
| **Stufe 3** | 265/120 | 85/45 | 110/45 | 165/55 | 125/40 | 210/65 | 218/75 | 233/85 | 243/95 | 248/100 |
| Stufe 3, krank | 265/120 | 65/– | 70/45 | 45/– | 55/30 | 70/45 | 60/30 | 70/30 | 70/30 | 73/33 |

Alle Wochen, auch für kleine Umfänge, einzelne und wiederholte Ausfälle und den 42-Wochen-Aufbau:
[compare-119-output.txt](repro-stage3/compare-119-output.txt), [compare-extra-output.txt](repro-stage3/compare-extra-output.txt).

**Höchste der letzten drei regulären Wochen nach der Pause** (Minuten, Stufe 2 → Stufe 3):

| Gruppe | Beispiele |
|---|---|
| klar besser | HM erfahren 65 → 208, M erfahren 65 → 205, 10 km erfahren 60 → 198, M Freizeit 70 → 175, HM Freizeit 70 → 168, 10 km Freizeit 65 → 113 |
| ähnlich | 10 km Anfänger 55 → 55, M Anfänger 42 Wochen 62 → 74, HM kurze Historie 65 → 78 |
| **tiefer** | 5 km Anfänger 60 → 40, 5 km Freizeit 60 → 50, HM Wiedereinstieg 70 → 50, HM und M Anfänger 60 → 55 |

Für kleine Umfänge ist Stufe 3 nach einer Pause also vorsichtiger, nicht besser. In kurzen Vorbereitungen fehlt danach die Zeit bis zum Taper.

## 4. Steigerungsgrössen (E8): klein und oft oder gebündelt?

`M-Anfaenger-42Wo`, Verlauf «gut», langer Lauf in Minuten:

| Variante | Entwicklung | Schritte | Urteil |
|---|---|---|---|
| kleine Schritte (Stufe 2) | 35 · 36 · 38 · 40 · 42 · 44 · 46 · 48 · 50 · 52 | 9 | sicher, aber praktisch kaum spürbar |
| **ab 3 min (S3-5)** | 35 · 38 · 41 · 45 · 49 · 53 · 57 · 60 · 64 · 68 | 9 | **bevorzugt**: spürbar und innerhalb von +10 % |
| gebündelt: warten, dann +5 min | 35 → 40 wären +14 %. Bei einer Grenze von 10 % ist der Schritt erst ab 50 min erlaubt. | 0 | bleibt bei 35 min stehen oder überschreitet die Grenze |

Längeres Warten schafft keine Erlaubnis: Die Grenze bezieht sich auf den längsten Lauf der letzten 30 Tage und nicht auf die Zahl der ruhigen Wochen. Angesparte Schritte
wären genau die Ansammlung, die der Auftrag ausschliesst. Der Unterschied zwischen den ersten zwei Zeilen kommt vor allem vom Tempo: Bisher
rechnet der Distanzdeckel mit dem schnellsten lockeren Tempo und schneidet deshalb Minuten ab, obwohl die Distanz unter +10 % bliebe.

40 → 42 min entfällt damit; an seine Stelle tritt 41 → 45 min. Ab etwa 50 min sind volle 5-Minuten-Schritte möglich. Beim Wochenumfang bleibt es bei +5 % (MED-P3-1 gesperrt).

**Distanz** dient nur als Prüfung und Umrechnung: +10 % gegenüber dem längsten Lauf der letzten 30 Tage, umgerechnet mit dem eigenen Tempo. Geplant und gesteigert wird
weiterhin in Minuten. Es gibt kein zweites Progressionssystem.

## 5. Wissenschaftliche Einordnung

Klassen und Quellen gemäss [Evidenzprüfung](CP_SCIENTIFIC_EVIDENCE_REVIEW.md). Es kam keine neue Literatur dazu.

| Grenze | Einordnung |
|---|---|
| Langer Lauf +10 % (S3-5) | **direkt gestützt** (L01, Klasse B) für erfahrene Läufer und Distanz; bei Anfängern übertragen |
| Nach 14 Tagen Pause nicht zur alten Belastung zurück | **indirekt gestützt** (L11: VO2max −4 bis −7 % nach 12 bis 15 Tagen; L76: Zeit bis zur Erschöpfung −9 % nach 14 Tagen) |
| Früherer Stand geht nach kurzer Pause nicht ganz verloren | **indirekt gestützt** (dieselben Quellen: Verlust von einigen Prozent, nicht auf Anfängerniveau). Sie messen Ausdauer, **nicht** die Belastbarkeit von Sehnen und Knochen |
| Stufen 35/50/70/85 %, Wechsel nach einer erfolgreichen Woche | **Heuristik**, keine Quelle |
| Langer Lauf +10 min im Wiederaufbau | **Heuristik und Konflikt mit L01**: 45 → 55 min sind +22 % gegenüber dem längsten Lauf der letzten 30 Tage |
| Obergrenze 35 Tage, 45 min, Qualität nach zwei Wochen | **Heuristik** |
| +15 min, mindestens 40 min bei kleinen Wochen | **Produktentscheid** mit indirekter Stütze: L53 fand bei Anfängern keinen Unterschied zwischen 10-%-Regel und schnellerem Aufbau (20,8 gegen 20,3 %) |
| Mindestens 3 min pro Schritt | **Produktentscheid** |

**Grösstes Risiko:** Im Wiederaufbau steigt die Woche gegenüber den letzten vier gelaufenen im Median um 46 %, im höchsten Fall um 88 % (60 → 113 min, 10 km Freizeit). Die Begründung ist, dass die
Belastung vor der Pause bereits vertragen wurde. Beurteilen muss das eine Fachperson. Will sie es enger, sind mehr Stufen der einfachste Hebel; der Weg dauert dann
entsprechend länger.

## 6. Was damit nicht gelöst ist

- **Aufbau bei kleinen Umfängen.** Läufer mit 20 bis 60 min pro Woche bleiben auch bei gutem Verlauf stehen (40 min bleiben 40 min). +5 % sind dort 2 bis 3 min, und der kürzeste Lauf hat 20 min. Das löst nur
  **MED-P3-1** (+5 min pro Woche statt +5 %). Das Freigaberegister empfiehlt diese Freigabe bereits.
- **Schritt von 25 auf 30 min.** Er löst das Distanzsignal aus und wird zurückgenommen. Nach Krankheit bleibt ein Anfänger dadurch bei rund 50 min (Stufe 2) oder 40 bis 45 min (Stufe 3) hängen. Betroffen ist **MED-P3-3**.
- **Grund der Pause.** Stufe 3 braucht eine Frage beim Wiedereinstieg: «gesund pausiert», «krank», «verletzt oder Beschwerden». Ohne Antwort gilt der vorsichtige Weg. In der Simulation ist der Grund vorgegeben.

## 7. Reproduzieren

```bash
node docs/scientific-training/repro-stage3/stage3-overlay.mjs /tmp/peki-stage3
```

```bash
node --experimental-strip-types docs/scientific-training/repro-progression/progression-sim.mjs --root /tmp/peki-stage3 --out stage3.json
```

```bash
node docs/scientific-training/repro-stage3/compare.mjs prod=prod.json stage2=stage2.json stage3=stage3.json --weeks "HM-Erfahren:gut HM-Erfahren:pause"
```
