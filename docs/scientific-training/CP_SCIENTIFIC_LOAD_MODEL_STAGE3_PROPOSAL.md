# Coach Peki – Belastungsmodell Stufe 3: Pausen, Wiederaufbau, kleine Umfänge

Stand: 29.12.2026 · baut auf [Stufe 2](CP_SCIENTIFIC_LOAD_MODEL_STAGE2.md) auf. **Umgesetzt, aber gesperrt.** Die Regeln S3-1 bis S3-4 stehen in
`shared/domain/peki/scientific/stage3.ts` hinter sechs Freigaben. Keine davon ist erteilt. Produktion und Pilot erhalten immer Stufe 2; nur ein
synthetischer Testkontext wertet die Regeln aus. MED-P3-1, MED-P3-2, MED-P3-3, SW-P2-08 und SW-P2-11 bleiben gesperrt.

## 1. Was sofort gilt und was gesperrt ist

| Teil | Zustand |
|---|---|
| Frage nach dem Grund der Pause, Hinweis mit Knopf zum Plan-Check, Prüfung vor dem Trainingsstart | **umgesetzt**, sichtbar nur bei aktivem Scientific-Zugang (heute für niemanden) |
| Wiederaufbau nach gesunder Pause (S3-2) | gesperrt: `SW-S3-2` und `MED-S3-2` |
| Kleine Wochen (S3-1) | gesperrt: `SW-S3-1` |
| Schritte des langen Laufs ab 3 min (S3-3) | gesperrt: `SW-S3-3` |
| 5-Minuten-Schritte bei kleinen Umfängen (S3-4) | gesperrt: `SW-S3-4` und `MED-S3-1` |

Auch mit eingetragenen Freigaben bleibt alles zu, solange `STAGE3_DRAFT.status` auf `draft` steht.

## 2. Wiedereinstieg in der App

1. **Hinweis** ab 14 Tagen ohne Lauf auf Home, in der CP-Übersicht und in der Planansicht, mit direktem Knopf zum Plan-Check. Er bleibt nach dem
   ersten Lauf bis zu 28 Tage, solange die geplante Woche zu gross ist.
2. **Vor dem Trainingsstart** steht «Zuerst den Plan prüfen» als Hauptknopf. «Trotzdem zur Einheit» bleibt möglich. Fordernde Einheiten bleiben
   wie bisher gesperrt.
3. **Grund:** Ferien, Alltag oder Zeitmangel · Krankheit · Verletzung oder Schmerzen · Sonstiges · Keine Angabe (Voreinstellung).
4. **Nichts ändert sich ohne Bestätigung.** Ein anderer Grund verwirft die Vorschau.

Nur der erste Grund gilt als gesunde Pause, und nur ohne Beschwerden, Krankheit, Warnzeichen oder offenen Gesundheitseintrag. Alle anderen Antworten führen
auf den vorsichtigen Weg. Gespeichert wird im bestätigten Planeintrag nur, ob die Pause gesund war, nicht der Grund.
Medizinische Stopps, Warnzeichen und die Rückkehrphase nach Krankheit sind unverändert und gehen immer vor.

**Bindung der Antwort (P2-Befund, 29.12.2026).** Der Grund gilt nur für dieselbe Anmeldung, denselben Plan und dieselbe Pause (`breakAnswer.ts`). Nach
Konto- oder Planwechsel und nach neuer Anmeldung steht er wieder auf «keine Angabe», also auf der vorsichtigen Rückkehr. Eine offene Vorschau verfällt dabei.
Pausen und Wiederaufbau rechnen mit derselben bereinigten Laufbasis wie die Beobachtung.

## 3. Bevorzugtes Regelmodell

| Regel | Zahlen |
|---|---|
| **S3-1** kleine Wochen | Bis 75 min höchstens +10 min über der höchsten der letzten vier gelaufenen Wochen, darüber +10 %. Ersetzt die pauschalen 75 min. Obergrenze, kein Ziel |
| **S3-2** gesunde Pause, 14 bis 35 Tage | Start: 50 % der früheren Woche (über 21 Tage: 35 %), höchstens 90 min; langer Lauf höchstens 45 min. Je Stufe: Woche höchstens +20 % (kleine Wochen +10 min), langer Lauf höchstens +20 % und +10 min |
| Auslöser der nächsten Stufe | **drei erfolgreiche Einheiten** seit der letzten Stufe (mindestens 80 % der Minuten, keine negative Rückmeldung) |
| Qualität | ab der zweiten Stufe |
| Ende | früherer vertragener Stand erreicht, oder die zweite Woche mit negativer Rückmeldung (danach bestehende Regeln). Keine Frist |
| **S3-3** langer Lauf | mindestens 3 min pro Schritt; der Distanzdeckel rechnet mit dem eigenen Tempo |
| **S3-4** kleine Umfänge | ein Lauf +5 min, wenn +5 % der Woche weniger als 5 min sind. Vorher drei vertragene Wochen (Schritt bis +10 % der Woche) oder vier (darüber). Lockere Läufe bis 35 min. Unter drei Läufen pro Woche zuerst der dritte lockere Lauf, dann Qualität |
| Einzelne Ausfälle | zwei nicht aufeinanderfolgende Wochen mit je einer verpassten Einheit senken den Stand nicht |

**Keine Mindestbelastung.** Die früher vorgeschlagenen 40 min Mindestwoche und +15 min sind verworfen. Wer 20 min läuft, bleibt bei 20 min, bis genug
vertragene Wochen vorliegen, und kommt dann auf 25 min.

### Einheiten oder Kalenderwochen?

Erfolgreiche Einheiten sind die bessere Grundlage. Eine verpasste Einheit verzögert die nächste Stufe, statt sie auszulösen oder den Aufbau
zurückzuwerfen. Der Weg wird dadurch bei weniger Läufen von selbst langsamer. Neue Stufen treten weiterhin nur nach Vorschau und Bestätigung ab dem
nächsten Montag in Kraft; praktisch ist es also höchstens eine Stufe pro Woche. Dass genau **drei** Einheiten genügen, ist nicht belegt.

## 4. Ergebnisse

119 vollständige Verläufe über den echten Serverpfad:

| Prüfung | 2.0.2 | Stufe 2 | Stufe 3 |
|---|---|---|---|
| Abgelehnte eigene Vorschläge, Phantom-Schritte, Steigerung bei Schmerz | 0 | 0 | 0 |
| Wochen über 110 % ab 75 min, ohne Wiederaufbau | 0 | 0 | 0 |
| dasselbe im Wiederaufbau nach gesunder Pause | 0 | 0 | **15**, höchstens +20 % (erster Entwurf: +88 %) |
| Wochen unter 75 min mit mehr als +10 % | 12 | 11 | **26** |
| davon mehr als +15 min | 7 | 7 | **0** (grösster Schritt +10 min statt +39 min) |
| Leere Wochen vor dem Taper | 17 | 3 | **0** |
| Letzte Woche vor dem Taper unter der Hälfte der Vorwoche | 23 | 3 | **8** |
| Schritte des langen Laufs unter 3 min | 60 von 69 | 105 von 166 | **0 von 109** |
| Höchste Woche gegenüber der ersten, Verlauf «gut» (Median) | 106 % | 109 % | **115 %** |
| Nach drei Wochen Pause: höchste Woche gegenüber vorher (Median) | 49 % | 48 % | **59 %** |

In den 33 Zusatzverläufen: 0 abgelehnte Vorschläge, 0 leere Wochen, grösster Sprung nach gesunder Pause +19 %, nach Krankheit oder unbekanntem Grund +7 %.

**20-km-Läufer** (lange Läufe um 120 min), drei Wochen Pause in den Wochen 6 bis 8. Woche/langer Lauf in Minuten, E = Entlastung:

| Woche | 5 | 9 | 10 | 11 | 12 E | 13 | 14 | 15 | 16 E | 17 | 18 | 19 | 21 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Stufe 2 | 265/120 | 90/45 | 70/45 | 70/45 | 55/30 | 70/45 | 70/45 | 70/45 | 55/30 | 70/45 | 70/45 | 70/45 | 70/45 |
| **Stufe 3, gesund** | 265/120 | 90/45 | 90/45 | 105/50 | 85/50 | 125/60 | 148/70 | 165/80 | 143/70 | 195/85 | 228/95 | 253/105 | 248/105 |
| gesund, eine schlechte Woche | 265/120 | 90/45 | 90/45 | 105/50 | 40/– | 100/50 | 105/50 | 115/60 | 103/40 | 135/65 | 158/75 | 180/85 | 215/90 |
| Grund unbekannt | 265/120 | 90/45 | 70/45 | 70/45 | 55/30 | 70/45 | 75/45 | 75/45 | 60/30 | 75/45 | 78/45 | 80/45 | 83/48 |
| Krankheit | 265/120 | 65/– | 70/45 | 45/– | 55/30 | 70/45 | 60/30 | 60/30 | 45/– | 70/30 | 70/30 | 70/30 | 75/35 |

Der Läufer erreicht elf Wochen nach der Rückkehr 95 % seiner früheren Woche und 105 von 120 min beim langen Lauf. Den Rest erzwingt das Modell nicht.

**Marathon-Anfänger, 42 Wochen**, Woche/langer Lauf, erste Woche → höchste Woche vor dem Taper:

| Verlauf | Stufe 2 | Stufe 3 |
|---|---|---|
| gut | 70/35 → 87/52 | 70/35 → **109/49** |
| einzelne Ausfälle | 70/35 → 87/52 | 70/35 → **97/52** |
| gesunde Pause | 70/35 → 62/37 | 70/35 → **105/45** (Woche 34: 110/45) |
| Krankheit | 70/35 → 50–60 ohne langen Lauf | 70/35 → **89/49** |
| wiederholte Ausfälle | 70/35 → 30 | 70/35 → **65/35** |

**Sehr kleine Umfänge, «gut»:** 20 → 25, 40 → 45, 60 → 75, 75er-Profil 70–76 → 78 min.

Alle Wochen: [compare-119-output.txt](repro-stage3/compare-119-output.txt), [compare-extra-output.txt](repro-stage3/compare-extra-output.txt).

**Ehrliche Schwächen**

- **Mehr Wochen über +10 % unter 75 min (26 statt 11).** Der einzelne Schritt ist viel kleiner, relativ aber bis +25 % (20 → 25 min).
- **Kurze Vorbereitungen:** Ein erfahrener HM-Läufer erreicht nach der Pause bis zum Taper nur 148/70 statt 248/105. Die Zeit fehlt.
- **Letzte Woche vor dem Taper:** In acht Verläufen fällt sie unter die Hälfte (vor allem nach Pausen und bei kleinen Umfängen).
- **Langer Lauf des Marathon-Anfängers:** 49 min sind für einen Marathon klar zu wenig. P1 sagt das weiterhin. Der Umfang wächst besser als der lange Lauf.
- **Ohne Plan-Check** bleibt die alte Woche gespeichert (im Beispiel 205/120 statt 90/45). Die Sperre vor dem Start weist darauf hin, erzwingt aber nichts.

## 5. MED-P3-1 und MED-P3-3

| | Befund | Vorschlag |
|---|---|---|
| **MED-P3-1** (+5 min statt +5 % pro Woche, Klasse C) | Löst die Stagnation, erlaubt aber bei 20 min +25 % **ohne** längere Stabilisierung. L53: Bei Anfängern kein Unterschied zwischen 10-%-Regel und schnellerem Aufbau (20,8 gegen 20,3 % Verletzte). Das belegt weder die Sicherheit von +25 % noch den Nutzen von +5 %. | nicht allgemein öffnen; **S3-4 ist die engere Fassung** mit drei bis vier vertragenen Wochen vor dem Schritt |
| **MED-P3-3** (Toleranz gegen Budget- und Sprungsignal, Klasse E) | Multipliziert 1,10 × 1,10 = 1,21 und hebt die Schutzsignale für alle auf. | **geschlossen lassen.** S3-4 nimmt nur den einen bestätigten 5-Minuten-Schritt aus (25 → 30 min), sonst bleibt das Signal aktiv |

## 6. Wissenschaftliche Einordnung

Quellen und Klassen gemäss [Evidenzprüfung](CP_SCIENTIFIC_EVIDENCE_REVIEW.md); keine neue Literatur.

| Regel | Einordnung |
|---|---|
| Langer Lauf +10 % ausserhalb des Wiederaufbaus | **Warnsignal, keine sichere Grenze.** L01 (Frandsen, Klasse B) fand bei erfahrenen Läufern mehr Überlastungsverletzungen, wenn ein Lauf mehr als 10 % über dem längsten der letzten 30 Tage lag. Das ist eine Beobachtung in **Distanz**. Sie beweist nicht, dass bis 10 % allgemein sicher ist, und gilt nicht direkt für Anfänger oder Minuten |
| Nach 14 Tagen Pause vorsichtiger beginnen | **indirekt gestützt** (L11, L76: messbar tiefere Ausdauer nach rund zwei Wochen) |
| Früherer Stand als Orientierung | **indirekt gestützt**; die Quellen messen Ausdauer, **nicht** die Belastbarkeit von Sehnen und Knochen |
| 50/35 %, +20 %, +10 min, drei Einheiten, 35 Tage, Qualität ab Stufe 2 | **Heuristik**, keine Quelle |
| Langer Lauf im Wiederaufbau | **Konflikt mit L01**: 50 → 60 min sind +20 % gegenüber dem längsten Lauf der letzten 30 Tage. L01 fand bei +10 bis 30 % ein höheres Risiko (HR 1,64) |
| +10 min, 5-Minuten-Schritt, drei bis vier Wochen, 3 min Mindestschritt | **Produktentscheid / Heuristik** |

**Distanz** dient nur der Prüfung. Geplant wird in Minuten; es gibt keine zweite Engine.

**Grösste Unsicherheit:** ob +20 % pro Stufe und +10 min beim langen Lauf nach einer gesunden Pause vertretbar sind. Das muss eine sportwissenschaftliche und eine
ärztliche Fachperson beurteilen. Der einfachste engere Hebel ist `stepRatio` (zum Beispiel 1,1); der Weg dauert dann länger.

## 7. Reproduzieren

```bash
node --experimental-strip-types docs/scientific-training/repro-progression/progression-sim.mjs --stage3 --out stage3.json
```

```bash
node --experimental-strip-types docs/scientific-training/repro-progression/progression-sim.mjs --stage3 --set extra --out stage3-extra.json
```

```bash
node docs/scientific-training/repro-stage3/compare.mjs prod=prod.json stage2=stage2.json stage3=stage3.json --weeks "HM-Erfahren:gut HM-Erfahren:pause"
```

`--stage3` öffnet die Freigaben nur im Testkontext der Simulation. Tests: `tests/pekiStage3.test.mjs`.
