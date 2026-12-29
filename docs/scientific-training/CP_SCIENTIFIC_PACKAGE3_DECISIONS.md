# Coach Peki – Paket 3: Adaptive und kumulative Trainingsprogression

Status: **vollständig integriert, gesperrt.** Paket 3 läuft über den Scientific-Planer, den autoritativen Server
(Vorschau → Bestätigung/Ablehnung, CAS, Idempotenz), die Revisionsvalidierung und die Coach-Peki-Karte (DE/EN). Ohne die
SW-P3-Freigaben bleibt alles gesperrt; produktiv ist nichts freigegeben (`PACKAGE3_DOCUMENTED_APPROVALS` ist leer).
Keine Migration, kein Deployment, keine Pilotaktivierung. Scientific bleibt `off`. Alle Werte sind Vorschläge von Coach
Peki (Produkt- bzw. Coaching-Hypothesen), **keine wissenschaftliche oder medizinische Freigabe**. Integrationsstand: §0.

Basis: `main` 2b63250 (Paket 2B). Bausteine: `long_run_progression`, `weekly_volume_progression`, `frequency_adjustment`,
`progression_corridor`.

> **Nachtrag 29.12.2026:** Phantom-Schritte und Mehrfachreduktionen durch dieselben Wochen sind behoben (Engine 2.0.2), Dosiszahlen einzelner
> Beispiele unten zeigen den früheren Stand, siehe [CP_SCIENTIFIC_PROGRESSION_STAGE1.md](CP_SCIENTIFIC_PROGRESSION_STAGE1.md).

Artefakte:
- Prototyp: `shared/domain/peki/scientific/package3.ts`. Er ist gesperrt und wird von keinem produktiven Modul importiert.
- Simulation: `docs/scientific-training/repro-package3/package3-sim.mjs` mit den Golden-Dateien
  `package3-sim-output.txt` und `package3-sim-results.json`.
- Tests: `tests/pekiPackage3.test.mjs`.

> **Produktentscheidung vom 24.12.2026 (verbindlich, eingearbeitet):** Coach Peki ist ein praxisnaher Coach, kein
> Rechenwerk. Die Schutzregeln sollen Extreme verhindern, aber keine sinnvolle Entwicklung blockieren.
> - Bei kleinen Umfängen werden absolute Schritte (5 min) geprüft.
> - Die +5-%-Wochengrenze darf kontrolliert flexibilisiert werden.
> - Eine Planerfüllung von 100 % ist keine Voraussetzung. Kleine Abweichungen sind normal und lösen keine Revision aus.
> - Schutz bei Schmerz, negativer Verträglichkeit, Unterbrechung, Deload und Taper bleibt.
> - Keine komplexen Zusatzregeln.
>
> Der erste Paket-3-Entwurf, «strikt» (min(5 min, 10 %), 1-min-Raster, B-5 = 5 %, 100 % Erfüllung), bleibt als
> Vergleichsvariante `P3-strict` erhalten. Der Vorschlag ist das **praxisnahe Regelset `P3`**.

---

## 0. Integrationsstand (Paket 3 vollständig implementiert)

### 0.1 Endgültige Regeln (Produktentscheid, gesperrt hinter SW-P3-01…11)

| Regel | Umsetzung |
|---|---|
| Startdosis | dokumentierte und vertragene Dosis (SW-P3-01), keine Erhöhung beim Start |
| Regelmässige Woche | ≥ 80 % Erfüllung, ≤ 1 verpasste Einheit, keine negativen Signale (SW-P3-11; ohne: strikt) |
| Schrittfolge | zwei regelmässige Wochen vor jedem Schritt; nach einer Reduktion vier |
| Achse | genau eine je Schritt: Long Run, Wochenumfang oder Frequenz (Validator `p3_more_than_one_axis`) |
| Wochenbudget | B-5 (×1,05) ohne MED-P3-1; mit SW-P3-10 + MED-P3-1 max(×1,05; +5 min) |
| Schrittgrösse | 5 min absolut als bedingte Leitlinie (SW-P3-10); kleiner, wenn eine Grenze sonst überschritten würde |
| Long Run | Distanzschutz d30 × 1,1 **und** l30 × 1,1 km bei schnellster Easy-Pace. Die Variante ohne km-Deckel bleibt bis MED-P3-2 gesperrt. |
| Long-Run-Anteil | Produktheuristik; blockiert nie, solange der Long Run ≤ 45 min ist |
| Normale Abweichungen | Mehrbelastung zählt immer voll in der Belastung. Einzelne kleine Abweichungen lösen keine Revision aus; wiederholte zählen in der Basisprüfung. Schmerz, negatives Feedback und Spikes greifen unverändert. Spike-Toleranz nur mit SW-P3-11 + MED-P3-3 (offen). |
| Empfehlungen | Long Run verlängern / Umfang erhöhen / Frequenz ändern / halten / reduzieren; nie automatisch |

### 0.2 Integration

- **Persistenz:** `plan.scientific.package3` (Dosis, Regeln, Schritt, vorherige Dosis, letzte Achse). Das gilt als
  dokumentiert und validiert, ohne Migration (Plan-JSON).
- **Planer:** Er beachtet die gespeicherte Dosis. Eine Frequenzänderung verteilt neu. Beim Übergang I → E bleiben drei
  Einheiten. Deload-Wochen liegen nie über der regulären Woche und behalten mindestens eine Einheit. Eine E-Deload-Woche
  besteht nie nur aus Qualität.
- **Server:** Vorschauarten `progression` und `progression_reject` laufen über den bestehenden Revisionspfad (CAS,
  Fingerabdruck, Idempotenz, Replay). Ohne injizierten Kontext ist alles gesperrt.
- **Ablehnung:** Sie wird als append-only-Eintrag gespeichert, sonst ändert sich nichts. In derselben Kalenderwoche folgt
  kein neuer Vorschlag.
- **Evidenz:** Sie wird einmalig verbraucht (Art `progression`). Ohne unverbrauchte Einheiten gibt es kein Wachstum.
- **P2-Koordination:**
  - Jede P2-Neuplanung übernimmt die P3-Dosis, angepasst an die neue wirksame Basis (nur gekürzt, zuerst über die
    Frequenz, nie eine reine Long-Run-Woche).
  - Bei E/X → I wird die Dosis verworfen.
  - Der P2-Anfängerschritt ist bei aktivem P3 gesperrt (`PACKAGE3_ACTIVE`).
  - Bei einer fälligen P2-Basisprüfung kommt diese zuerst.
- **Undo:** P3-Schritte sind keine einfach rückgängig zu machenden Revisionen. Die Rückführung läuft über «reduzieren».
- **UI:** Karte «Coach Peki» mit Empfehlung, aktueller/vorgeschlagener Dosis, Grenzen, Vorschau, Bestätigen, «Jetzt
  nicht» und Verlauf (DE/EN). Bei Sperre ist sie unsichtbar.

### 0.3 Simulation (43 Läufe, echter Serverpfad, Goldens in `repro-package3/`)

- In allen 43 Läufen:
  - 0 Regelverletzungen und 0 Server-Ablehnungen;
  - 0 doppelt genutzte Evidenz und 0 ungeplante Einheiten;
  - kein 200/80, keine kombinierte Erhöhung, kein Deload über der regulären Woche.
- Simulierte negative Ereignisse sind getrennt ausgewiesen (B-52-poor: 12). Reale Verletzungen sind nicht simulierbar.
- **Anfänger mit Distanzschutz (MED gesperrt):**
  - B-M, B-36 und B-52 erreichen E am 09.08.2027 (B-52: 78/38, Dosis 80/3x/LR40, 3 Einheiten).
  - B-52-variance erreicht E am 29.11.2027.
  - B-5K und B-24 enden bei I 73/33.
  - Der 2B-Stand bleibt bei I 70/30.
  - Die Schritte sind meist +1–3 min, begrenzt durch den Distanzschutz l30 × 1,1.
- **Vergleich mit MED-P3-1…3 (gesperrt):**
  - E ab 22.03.2027 (B-52: 96/45).
  - B-52-rebuild wächst auf 50 min / 2 Einheiten (Distanzschutz: 37/19, 1 Einheit).
- **Wiederholt schlechte Verträglichkeit:** keine Entwicklung (B-52-poor I 70/30).

---

### 0.4 Unabhängiges Review (Codex, Head f131934) und Abschluss

GO für den Merge der deaktivierten Implementierung. Keine P0- oder P1-Befunde.

**P2 – Long-Run-Anteil (Aktivierungsblocker für SW-P3-06, kein Merge-Blocker im deaktivierten Zustand)**
- Reproduziert: 20 + 20 + 40 min → 20 + 20 + 44 min. Der Long-Run-Anteil steigt dabei von 50 % auf 52,4 %.
- Wochenbudget und persönliche Distanzgrenze bleiben eingehalten.
- Die Ausnahme für Long Runs bis 45 min (`absoluteFloorMinutes`) ist fachlich offen. In diesem PR gibt es keine
  funktionale Änderung.
- Vor einer Freigabe von SW-P3-06 muss das Verhalten:
  - fachlich bewertet werden;
  - eindeutig spezifiziert werden;
  - durch einen gezielten Regressionstest abgesichert werden.

**P3 – Wiederaufbau (konservativer Produktengpass, vor dem Pilot transparent zu bewerten)**
- B-52-rebuild bleibt bei einer 30-min-Einheit, B-52-partial endet ebenfalls bei einer Einheit.
- Keine pauschale Lockerung bestehender Grenzen. Siehe §7.3 und den Backlog.

**P3 – Undo (Produktentscheid für diese Version)**
- Eine direkte Undo-Funktion für P3-Revisionen ist nicht vorgesehen.
- Die Rückführung erfolgt über eine neue autoritative Reduktion.
- Keine neue Undo-Implementierung.

**Testeinschränkungen des unabhängigen Reviews (nicht als bestanden darzustellen)**

| Prüfung | Stand |
|---|---|
| Lokaler 43-Fälle-Golden-Test | im Review mit Exit 130 abgebrochen |
| Anfänger-Simulationen | fünf separat ausgeführt und unabhängig geprüft |
| Aktivierter P3-Browserfluss | lokal nicht unabhängig geprüft |
| CI | alle sechs Workflows am exakten Review-Head erfolgreich; der Golden-Test läuft dort in `npm test` |

- Die vollständige unabhängige Golden-Reproduktion erfolgt bei der Gesamtvalidierung nach Paket 4.
- Der aktivierte P3-Browserfluss muss vor dem Pilot geprüft werden.

**Edge Functions:** Die geänderten gemeinsamen Module (`shared/domain/peki/scientific/*`) bindet nur `peki-scientific`
ein. `peki-adaptive`, `award-activity` und `garmin-personal` sind nicht betroffen. Für `peki-scientific` besteht ein
Deployment-Bedarf erst bei einer Aktivierung; produktiv läuft weiterhin v5 mit Scientific `off`.

---

## 1. Kurzfassung

| Frage | Ergebnis |
|---|---|
| Warum stagniert 2B? | Fixpunkt «Plan = Basis = Doku» (U1). Hinzu kommen der I-Planer unter der eigenen Evidenz (U2), die additive dritte Einheit (U3), die Long-Run-Deckel gegen das Raster (U4), Evidenzverbrauch (U5) und die E-Schwelle 75/35 (U6). Details in §2. |
| Lösung | Ein Korridor um die wirksame Basis. Ein bestätigter Schritt von **+5 min** auf genau einer Achse folgt nach **zwei regelmässigen Wochen** (≥ 80 % erfüllt). Die bestehende Basisprüfung übernimmt ihn. Erst dann kommt der nächste Schritt. |
| Anfänger I → E | Mit dem praxisnahen Regelset erreichen B-5K, B-M, B-24, B-36, B-52 und B-52-break bei planmässiger Ausführung E in **Woche 13**. Mit normalen Abweichungen (±10 %) gelingt es in Woche 21, mit teilweiser Erfüllung in Woche 29. Im 2B-Stand erreicht keines dieser Profile E. Der strikte Entwurf schafft es in Woche 25 und nur bei Zielen ≥ HM. |
| Sicherheit | B-2 (Schmerz, negatives Feedback, Sicherheitszustände), B-4 (Evidenz einmalig), Deload, Taper, Absolutgrenzen, Stufe R, die wirksame Basis gegen 200/80, Planidentität und vergangene Wochen sind unverändert. 0 Verletzungen, 0 doppelt genutzte Evidenz, 0 ungeplante Einheiten in allen 43 Läufen. |
| Was ändert sich fachlich? | Drei kontrollierte Flexibilisierungen, alle als SW-/MED-Entscheid offen (§6): (1) Wochenobergrenze max(×1.05, +5 min); (2) persönlicher Long-Run-Deckel max(d30 × 1.1, d30 + 5 min), zeitbasiert; (3) Toleranz für normale Abweichungen (80 %, +10 %). |
| Offen | SW-P3-01…11, MED-P3-1…3, die E-Übergangsregel im Planer (§7), der I-Deload-Defekt des Planers (§7) und die Integration (§10). |

---

## 2. Analyse: Warum der 2B-Stand nicht kumulativ wächst

Analysiert wurden die Wechselwirkungen von B-2, B-3, B-4, B-5 und F-6 mit der dynamischen Basis (Paket 2B).

**U1 – Universeller Fixpunkt.**
- Der Planer plant E/X-Wochen flach auf `weeklyBase × Faktor`, mit Faktor 1 in Belastungswochen, und den Long Run flach auf d30.
- B-5 (+5 %) ist ein Prüfwert und kein Ziel.
- Die Basis steigt nur, wenn mehr dokumentiert ist als gespeichert. Dokumentiert wird aber genau der Plan.
- Folge: Plan = Basis = Doku. R-10K, HM-2h und M-4:20 bleiben in 2B unverändert.

**U2 – Der I-Planer liegt unter der eigenen Evidenz.**
- Die einheitliche Einstiegsdosis 25 ergibt 25 + 25 + 30 = 80, das liegt über B-5 = 73,5.
- Der Trim streicht deshalb eine ganze Einheit: geplant sind 55 min in 2 Läufen, dokumentiert waren 70 min in 3 Läufen.

**U3 – Die dritte Einheit ist in 2B additiv (+20 → 80) statt umverteilt.**

**U4 – Long-Run-Sperren.**
- Der persönliche Deckel d30 × 1,1 = 33 trifft auf das 5-min-Raster, dessen nächste Stufe 35 ist.
- Der km-Deckel l30 × 1,1 wird beim schnellsten Easy-Tempo in Minuten umgerechnet. Das ergibt effektiv nur +5,5 %
  (Paket 1 §2.5).
- Der Anteil 45 % (SW-P2-11) ist bei zwei Einheiten strukturell unerfüllbar: 30/60 = 50 %.

**U5 – Evidenzverbrauch.**
- Der Anfängerschritt verbraucht seine Einheiten (B-4).
- d30 wächst nur durch frische, längere Läufe, und die gibt es nicht, solange Schritte gesperrt sind.

**U6 – E-Schwelle.** E verlangt eine wirksame Woche ≥ 75 und einen Long Run ≥ 35, beides konsistent und vollständig.

**Zielkonflikt Anteil (§7 des Auftrags).**
- Die minimale E-Woche 20 + 20 + 35 = 75 hat einen Long-Run-Anteil von 46,7 % und liegt damit über dem 45-%-Hinweis.
- Unter einer 45-%-Regel kann ein Anfänger mit drei Einheiten und Mindestdosen E nie erreichen. In der Sensitivitätsprüfung
  des ersten Entwurfs stagnierte er bei 72/32.
- Vorschlag: Auf Stufe I gilt bei ≥ 3 Einheiten **50 %**, bei E/X bleibt **45 %** (SW-P3-06).
- Bei zwei Einheiten wird kein Prozentwert verwendet. Stattdessen gilt: Long ≤ 1,5 × Easy-Einheit.
- Der dokumentierte Anfängeranteil bis 58 % (2B-Simulation) entsteht in **Zwei-Einheiten-Wochen**. Er ist eine Folge von U2
  und kein Zielwert.
- Quellenlage: Für einen festen Prozentsatz gibt es keine belastbare Evidenz (Q6 betrifft Einzellauf gegen den 30-Tage-Längsten,
  nicht den Wochenanteil). **Kein Prozentwert ist wissenschaftlich belegt.** Es handelt sich um eine Coaching-Heuristik.

**B-5 versus Bibliotheksraster.** Auf Stufe I ist der Spielraum von 5 % (≈ 3,5 min) kleiner als das 5-min-Raster von W04.
Strikt wächst I daher nur über das 1-min-Raster des Long Runs.

---

## 3. Modell: drei Zustände und Korridor

| Zustand | Bedeutung | Wirkung |
|---|---|---|
| **einmalig** | Eine einzelne Einheit wird geändert (bestehende Revision `progress_long`, z. B. M-4:20 105 → 110) | Die Regeldosis bleibt. Die Einheit zählt bei der nächsten Basisprüfung höchstens wie die Regeldosis (2B). |
| **bestätigt** | Ein bestätigter P3-Schritt ändert die Regeldosis | Er wird ausgeführt und vertragen, die Basis ist aber noch nicht angehoben (*Übernahme ausstehend*). Bis dahin folgt kein weiterer Schritt auf derselben Basis. |
| **übernommen** | Die bestehende Basisprüfung (`reviewBasis`: +10 %-Deckel, nur frische Evidenz) hebt die Basis auf die ausgeführte Dosis | Der Korridor wandert mit, und der nächste Schritt ist möglich. |

**Korridor der nächsten Woche** (immer aus der *wirksamen* Basis min(Langzeit, aktuell), damit 200/80 nicht zurückkehrt):

| Grösse | strikt | **praxisnah (Vorschlag)** |
|---|---|---|
| Untergrenze | wirksam × 0,9 | wirksam × 0,9 (unverändert, SW-P2-04) |
| Obergrenze Woche | wirksam × 1,05 (B-5) | **max(wirksam × 1,05, wirksam + 5 min)** |
| Long Run persönlich | min(d30 × 1,1; l30 × 1,1 km beim schnellsten Easy-Tempo) | **max(d30 × 1,1; d30 + 5 min)**, zeitbasiert. Die Distanz begrenzen die absolute km-Grenze und die Spike-Prüfung B-2. |
| Long Run absolut | Zielgrenzen (5k I 45 / 10k I 50 / HM I 60 …) | unverändert |

Ab rund 100 min Wochenumfang und rund 50 min Long Run sind die relativen Werte grösser. Dort ändert sich nichts gegenüber
heute: B-5 und d30 × 1,1 gelten unverändert.

**Koordination:** Schritt → zwei regelmässige Wochen → Übernahme durch die 4-Wochen-Basisprüfung → frische Evidenz →
nächster Schritt.
- Alle bestätigten, noch nicht übernommenen Schritte teilen sich denselben Spielraum.
- Basisprüfung und P3-Schritt können daher nie gleichzeitig Last addieren.
- Vorschauen bleiben bestätigungspflichtig. Es gibt keine automatische Anwendung.

---

## 4. Regeln (Entscheidungsvorschläge)

| Regel | Inhalt (praxisnah) | Freigabe |
|---|---|---|
| **P3-R0 Startdosis** | Auf Stufe I wird die dokumentierte Last (bis zur wirksamen Basis) mit bis zu drei Einheiten der grössten passenden W04-Dosis geplant. Beispiel: geplant [25] + 30 → [20, 20] + 30 = 70 min in 3 Läufen. Behebt U2. | SW-P3-01 |
| **P3-R1 Regelmässige Woche** | ≥ 80 % der geplanten Minuten, höchstens eine verpasste Einheit, kein negatives Feedback. Ein Schritt braucht **zwei** solche Belastungswochen seit dem letzten Schritt. Geschützte Wochen zählen nicht und unterbrechen die Serie nicht. | SW-P3-02, SW-P3-11 |
| **P3-R2 Schrittgrösse** | **+5 min** auf genau einer Achse: Long Run +5 min (5-min-Raster W07/W08) oder eine Easy-Einheit +5 min. Bei grossen Wochen höchstens 5 % des Wochenumfangs, wenn das mehr ist. 5 min sind ein Vorschlag und keine garantierte Mindeststeigerung: Liegt eine Grenze tiefer, gibt es keinen Schritt. | SW-P3-03, SW-P3-04, SW-P3-10 |
| **P3-R3 Wochenobergrenze** | max(wirksam × 1,05; wirksam + 5 min), gerechnet aus der wirksamen Basis. | SW-P3-10, **MED-P3-1** |
| **P3-R4 Long-Run-Deckel** | max(d30 × 1,1; d30 + 5 min), zeitbasiert. Die absoluten Grenzen bleiben. | SW-P3-10, **MED-P3-2** |
| **P3-R5 Häufigkeit** | +1 Einheit nur bei einem freien, nicht benachbarten Tag und Umverteilung: Die Woche wächst höchstens bis zur wirksamen Basis, Einheiten ≥ 20 min, Stufe I höchstens 3. −1 Einheit (umverteilt), wenn in drei Belastungswochen < 75 % der Einheiten erledigt sind. Eine Zusatzeinheit erhöht den Umfang also nie unkontrolliert. | SW-P3-05 |
| **P3-R6 Long-Run-Anteil** | Bei ≥ 3 Einheiten: I 50 %, E/X 45 %, sonst kein Schritt, der den Anteil erhöht. Bei zwei Einheiten: Long ≤ 1,5 × Easy. Heuristik, nicht belegt. | SW-P3-06 |
| **P3-R7 Reduktion** | Bei ≥ 2 negativen Wochen in den letzten 3 wird der letzte nicht übernommene Schritt zurückgenommen. B-2-Signale führen zum bestehenden Reduktionspfad. | SW-P3-07 |
| **P3-R8 Achsenfolge** | I: Häufigkeit → Long → Umfang. E/X: Long → Umfang → Häufigkeit. Rotation nach jedem Schritt. | SW-P3-08 |
| **P3-R9 Stagnationshinweis** | Nach 3 Basisprüfungen ohne Übernahme erscheint ein Hinweis. Es ändert sich nichts automatisch. | SW-P3-09 |
| **P3-R10 Normale Abweichung** | Läufe bis +10 % über Plan (Distanz im P3-Deckel) lösen weder die Wochenbudget-Prüfung (B-3) noch die Spike-Prüfung aus. Eine Basis-Revision «senken» braucht eine 4-Wochen-Quote unter 80 %; einzelne Abweichungen lösen keine Revision aus. Schmerz, negatives Feedback, Sicherheitszustände und Unterbrechung bleiben unverändert. | SW-P3-11, **MED-P3-3** |

### Entscheidungslogik (Reihenfolge, eine Achse je bestätigtem Schritt)

| # | Bedingung | Entscheidung |
|---|---|---|
| 1 | B-2-Signal (Schmerz, negatives Feedback, Sicherheitszustand, nicht tolerierter Spike/Budget) | **reduzieren** (bestehender B-2-Pfad) |
| 2 | Stufe R | **blockieren** (nur der R-Pfad) |
| 3 | ≥ 2 negative Wochen in den letzten 3 | **reduzieren** (letzten Schritt zurücknehmen) |
| 4 | < 75 % erledigte Einheiten in 3 Wochen, > 2 Läufe | **Häufigkeit senken** (umverteilt) |
| 5 | Nächste Woche ist Deload, Taper oder Rennen | **halten** |
| 6 | Letzte Woche negativ | **blockieren** |
| 7 | < 2 regelmässige Wochen seit dem letzten Schritt | **halten** |
| 8 | Stufe I unter der Korridor-Untergrenze | **Korridor-Rückkehr** (bis zur wirksamen Basis) |
| 9 | Achsen in Reihenfolge, die erste zulässige | **Long / Umfang / Häufigkeit entwickeln** |
| 10 | Keine Achse zulässig | **halten** (nur Übernahme ausstehend) oder **blockieren** (mit Sperrgründen) |

---

## 5. Ergebnisse (Simulation, synthetisch, deterministisch, Start 23.12.2026)

Echter Code wird verwendet für:
- Planer (B-5, Deckel, Deload, F-6-Taper), Basisbewertung und B-2-Kontext;
- B-4-Evidenz sowie den 2B-Pfad Basisprüfung → Vorschau → `validateScientificRevision` → Bestätigung;
- den 2B-Anfängerschritt;
- den **einmaligen Long-Run-Schritt M-4:20 über `adaptScientificPlan` → `serverValidateNext`** (die Simulationsgrenze
  aus 2B ist behoben: 105 → 110, keine Verletzung);
- `package2Consistency`, `validatePlanInvariants` und `validateScientificDocument`.

Prototyp sind die P3-Entscheidung und die Dosisanwendung mit echten Bibliothekseinheiten.

### 5.1 Endstand je Profil (gespeichert · erstmals E)

| Profil | 2B | P3 praxisnah | P3 strikt (Vergleich) |
|---|---|---|---|
| B-5K (Rennen 12.06.) | I 70/30 | **E 75/40 · W13** | I 74/34 |
| B-M | I 70/30 | **E 79/45 · W13** | E 75/38 · W25 |
| B-12 | I 70/30 | I 75/33 (12 Wochen reichen nicht) | I 71/31 |
| B-24 | I 70/30 | **E 75/40 · W13** | I 74/34 |
| B-36 | I 70/30 | **E 76/45 · W13** | E 75/37 · W25 |
| B-52 | I 70/30 | **E 78/49,5 · W13** | E 75/42 · W25 |
| B-52 normale Abweichungen ±10 % | I 70/32 | **E 77/48 · W21** | E 75/42 · W25 |
| B-52 teilweise Erfüllung | I 56/30 (wirksam 40) | **E 76/45 · W29** | – |
| B-52 wiederholt schlecht vertragen | I 70/30 | I 70/30 (korrekt keine Entwicklung) | – |
| B-52 Unterbrechung 3 Wochen | I 70/30 | **E 75/44 · W13** | – |
| B-52 stagnierend (läuft nur 30/20) | I 36/24 (wirksam 20) | I 70/30 (keine Absenkung bei Toleranz) | – |
| B-52 Rückgang und Wiederaufbau | I 30/30 | I 60/21 (langsamer Wiederaufbau, §7) | – |
| S-HM | X 200/95 | X 200/95 | – |
| R-10K | E 135/60 | E 137/60 | – |
| HM-2h | E 205/80 | E 205/85 | – |
| M-4:20 | E 245/105 | E 245/110 | – |
| BRK-HM | I 70/80 | E 75/85 | – |
| DEC-10K | I 87/48 (wirksam 30) | I 87/38 (wirksam 38/30) | – |

In allen 43 Läufen gibt es **0 Verletzungen, 0 doppelt genutzte Evidenz und 0 ungeplante Einheiten**. Die vollständige
Matrix je Woche (Stufe, Langzeitbasis, belegte und wirksame Basis, Plan, gelaufen, Long Run, Anteil, Einheiten, Prüfung,
Entscheidung, Sperren, verbrauchte Evidenz, Deload/Taper) steht in `repro-package3/package3-sim-output.txt`.

### 5.2 Anfängerpfad B-52 (praxisnah)

| Woche | Wirksam | Plan | Ereignis |
|---|---|---|---|
| 1 | I 70/30 | 20 + 20 + 30 = 70 | Startdosis (R0) statt 55 min in 2 Läufen |
| 3 | 70/30 | Deload 50 | Schritt Long +5 (zwei regelmässige Wochen) |
| 4–8 | 70/30 | 75 (LR 35) | bestätigt, Übernahme ausstehend. B-2-Spike → normale Abweichung (R10) |
| 9 | 75/33 | 75 | Basisprüfung übernimmt (Basisprüfung: +10 % auf d30) |
| 13 | **E 75/35** | 75 | E erreicht: Woche ≥ 75 und d30 ≥ 35, keine künstliche Hochstufung |
| 13–49 | E 75 → 78 / 35 → 49,5 | 65–83 | Long +5 je Übernahme (40, 45, 50). E-Planerwochen mit 2 Einheiten (§7) |

**Welche Regel bewirkt was:**
- **R0** behebt U2: 70 statt 55 min, 3 statt 2 Läufe.
- **R2/R4** beheben U4: +5 min passt ins bestehende Raster, ein 1-min-Raster ist nicht nötig.
- **R3** behebt «B-5 < Raster» (U1/U4).
- **R1/R10** machen den Pfad robust gegen normale Abweichungen (variance W21, partial W29).
- **Übernahme durch `reviewBasis`** sorgt für B-4 und den +10 %-Deckel der Basis.
- **Korridor aus der wirksamen Basis** verhindert, dass 200/80 zurückkehrt.

**Einschränkungen:**
- Basisprüfungen im 4-Wochen-Takt mit +10 %-Deckel auf d30 bestimmen das Tempo: ein Long-Run-Schritt etwa alle 8 Wochen.
- Deload und Taper bleiben geschützt.

---

## 6. Wissenschaftliche Einordnung und offene Entscheidungen

| Aussage | Einordnung |
|---|---|
| Einzellauf > 10 % über dem längsten Lauf der letzten 30 Tage erhöht das Verletzungsrisiko (Frandsen 2025, BJSM, Q6) | **Evidenz** (beobachtend, Distanz). Spricht gegen R4 bei sehr kurzen Long Runs: 30 → 35 min ≈ +17 %. Deshalb MED-P3-2. |
| Wochenänderung ohne klaren Zusammenhang (Q6); > 30 %/2 Wochen bei Novizen nicht signifikant (Nielsen 2014, Q7); 10-%-Regel ohne Effekt (Buist 2008, Q9) | **Evidenz / indirekte Evidenz**: Eine starre 5-%- oder 10-%-Wochengrenze ist nicht belegt. Das stützt R3 als kontrollierte Flexibilisierung. |
| Novizen 17,8 Verletzungen/1000 h (Videbæk 2015, Q10) | **Evidenz** (Kontext: hohe Grundrate, daher Schutzregeln behalten) |
| Zwei vertragene Wochen je Schritt, 80 %-Toleranz, +5 min, Deload −20 %, Achsenfolge | **Coaching-Praxis / Produkthypothese** |
| Long-Run-Anteil 45 %/50 % | **Produkthypothese**, kein belegter Grenzwert |
| Zeitbasierter Long-Run-Deckel statt km beim schnellsten Easy-Tempo | **Produkthypothese**, MED-P3-2 |

Hinweis: PubMed, PMC und Springer sind aus der Container-Umgebung nicht lesbar. Es wurden nur die bereits in Paket 1
dokumentierten Quellen (Q1–Q19, Abstract-Ebene) verwendet.

### Offene SW-Entscheidungen (keine Selbstfreigabe)

| ID | Gegenstand |
|---|---|
| SW-P3-01 | Startdosis Stufe I (R0) |
| SW-P3-02 | Zwei regelmässige Wochen je Schritt |
| SW-P3-03 | Umfangsschritt (+5 min oder 5 %, der grössere Wert) |
| SW-P3-04 | Long-Run-Schritt (+5 min, Raster 5 min) |
| SW-P3-05 | Häufigkeit (Umverteilung, Mindestdauer 20 min, Senkung unter 75 %) |
| SW-P3-06 | Long-Run-Anteil (I 50 %, E/X 45 %, zwei Einheiten 1,5 × Easy) |
| SW-P3-07 | Reduktion bei wiederholt negativem Feedback |
| SW-P3-08 | Achsenfolge |
| SW-P3-09 | Stagnationshinweis |
| SW-P3-10 | Absolute 5-min-Untergrenze für Wochen- und Long-Run-Deckel (praxisnah) |
| SW-P3-11 | Toleranz: 80 %-Woche, +10 % normale Abweichung, «senken» erst unter 80 % in 4 Wochen |

### Offene MED-Entscheidungen

| ID | Gegenstand |
|---|---|
| MED-P3-1 | Wochenobergrenze max(×1,05; +5 min) bei kleinen Umfängen statt B-5 |
| MED-P3-2 | Long-Run-Deckel max(d30 × 1,1; d30 + 5 min) und Verzicht auf den km-Deckel beim schnellsten Easy-Tempo. Konflikt mit Q6 bei Long Runs < 50 min. Alternative ohne Konflikt: strikte Variante (E in W25, nur ≥ HM). |
| MED-P3-3 | Toleranz gegenüber B-3-Budget und Spike-Prüfung für geplante Einheiten bis +10 % |

Weiterhin offen aus Paket 2 sind SW-P2-01…11 und MED-19.

---

## 7. Zielkonflikte und Defekte (Stand nach Integration)

1. **E-Übergang:** behoben. Eine gespeicherte P3-Dosis behält beim Übergang I → E drei Einheiten.
2. **I-Deload-Defekt:** behoben (Planer Schritt 4b). Deload ≤ (1 − deloadReduction) × reguläre Woche in Bibliotheksschritten,
   nie über der regulären Woche, nie 0 Einheiten. E-Deload-Wochen mit P3-Dosis bestehen nie nur aus Qualität.
3. **Wiederaufbau nach Rückgang** (B-52-rebuild, B-52-partial):
   - Mit Distanzschutz und B-5 bleibt die Dosis bei 25–30 min in einer Einheit. Der Grund: Zwei W04-Einheiten (≥ 2 × 20)
     liegen über dem B-5-Korridor kleiner Umfänge.
   - Mit MED-P3-1 wächst die Dosis.
   - Das ist konservativ und gewollt. Backlog: Startregel für Wiederaufbau.
4. **B-12.** Zwölf Wochen reichen für I → E nicht. Es gibt keine garantierte Dauer.
5. **DEC-10K.** Die wirksame Basis bleibt bei dauerhaft fehlenden Long Runs niedrig. Das ist korrekt.

---

## 8. Sicherheitswirkung

| Mechanismus | Wirkung durch P3 |
|---|---|
| B-2 (Schmerz, negatives Feedback, Sicherheitszustände, Unterbrechung) | unverändert, hat Vorrang (Reihenfolge 1–6) |
| B-2 Spike / B-3 Wochenbudget | praxisnah: geplante Einheiten bis +10 % gelten als normale Abweichung (MED-P3-3). Darüber unverändert. |
| B-4 Evidenz | unverändert. P3 verbraucht Wochen einmalig, Long-Run-Schritte nur auf nicht verbrauchten Long Runs (Simulation: 0 doppelte Nutzungen) |
| B-5 | strikt unverändert. Praxisnah gilt max(×1,05; +5 min) nur für bestätigte P3-Schritte (MED-P3-1). Ab rund 100 min/Woche identisch. |
| F-6 Taper, Deload | unverändert geschützt. In Deload-Wochen wird nur reduziert. |
| Absolute Long-Run-Grenzen, I-Easy-Maximum, I höchstens 3 Läufe | unverändert |
| 200/80 | ausgeschlossen: Korridor aus der wirksamen Basis |
| CAS, Idempotenz, Serverautorität, Planidentität, vergangene Wochen, Legacy-Pläne, Scientific-Sperren | unverändert. Der Prototyp schreibt nichts. Die Simulation prüft Plan-ID und vergangene Wochen bei jedem Schritt. |

---

## 9. Grenzen der Simulation

- Idealisierte Läufer je Szenario. Jede Vorschau wird bestätigt; die Ablehnung ist durch Tests abgedeckt.
- Alle Schritte laufen über `handleScientificAction`: Vorschau → Bestätigung → Replay-Prüfung, mit Fake-DB und
  synthetischen Freigaben.
- Reale Verletzungen sind nicht simulierbar. Ausgewiesen werden nur Regelverletzungen, Server-Ablehnungen und simulierte
  negative Ereignisse.
- Lauf: `node --experimental-strip-types --no-warnings "$PWD/docs/scientific-training/repro-package3/package3-sim.mjs"`
  (absoluter Pfad, rund 2¼ min).

---

## 10. Offene Freigaben (keine Selbstfreigabe)

- SW-P3-01…11 (Regelset und Integration), MED-P3-1 (Wochenbudget +5 min), MED-P3-2 (Long Run ohne km-Deckel) und
  MED-P3-3 (Spike-Toleranz).
- Offene P2-Freigaben und Fundament-Freigaben.
- Für eine Aktivierung: Edge-Deploy von `peki-scientific`, Pilotfreigabe. Eine Migration ist nicht nötig.

## 11. Nachtrag Gesamtvalidierung (nach Paket 4)

Die Goldens dieses Pakets wurden in der Gesamtvalidierung neu erzeugt.

- **Geändert:** S-HM, DEC-10K, B-52-partial, B-52-stagnant (2B) und B-52-rebuild.
- **Ursachen:**
  - Neuplanung behält Einheiten (BUG 3);
  - Toleranz auf gelaufene Einheiten (BUG 2, SW-P3-11);
  - Senkungsschwelle 0,80 und Wochenerfüllung (BUG 1/5, SW-P2-04).
- **Regel für Long-Run-Anteile:** begrenzt nach SW-P3-06 (Entwurf).
- **Unverändert:** alle Zeilen weiterhin mit 0 Regelverletzungen und 0 Server-Ablehnungen; keine Freigabe erteilt.
- Details und Vorher/Nachher: [CP_SCIENTIFIC_FINAL_VALIDATION.md](CP_SCIENTIFIC_FINAL_VALIDATION.md) §3–§5.

**Nachtrag P1-Korrektur:** Ein zusätzlicher Lauf pro Woche braucht vollständig absolvierte, bewertete und verträgliche
Wochen; die Toleranz aus SW-P3-11 gilt dafür nicht. Geändert ist nur DEC-10K/P3. Details:
[§14](CP_SCIENTIFIC_FINAL_VALIDATION.md).
