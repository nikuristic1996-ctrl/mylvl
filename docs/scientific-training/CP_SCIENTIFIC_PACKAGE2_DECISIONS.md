# Coach Peki – Paket 2: Anfängerentwicklung und dynamische Trainingsbasis (Entscheidungsvorlage, Implementierungsstand)

Stand: Paket 2B (PR #83, Basis Main `747ea512ff05670206ab2564b53cbdc4fbeaeb9f`; Paket 1 und 2A produktiv, Anzeige verborgen, Scientific `off`).
Bausteine: `beginner_plan`, `basis_rebasing`, `build_up_plan` sowie die Stufenentwicklung I → E → X.
Grundlage: [CP_SCIENTIFIC_PACKAGE1_DECISIONS.md](CP_SCIENTIFIC_PACKAGE1_DECISIONS.md) (E-1 bis E-11, Quellen Q1–Q20).
Es gab keine neue Literaturrecherche.

> **Nachtrag 28.12.2026:** Das Profil S-HM startet neu auf Stufe I (90/40 min) statt X (205/95). Seine Basis wird am 25.01. von 240 auf
> 192 statt 200 ersetzt, danach Stufe E. Die Tabellenwerte zu S-HM unten zeigen den früheren Stand, siehe [CP_SCIENTIFIC_BASIS_CORRECTION.md](CP_SCIENTIFIC_BASIS_CORRECTION.md).

**Implementiert ist eine isolierte, gesperrte Komponente** (`shared/domain/peki/scientific/package2.ts`). Es gibt:
- keine Migration;
- keine Änderung am Legacy-Planer;
- keine Anbindung an Server, Anpassung oder UI;
- keine fachliche oder medizinische Freigabe.

**Status Paket 2A:** Das unabhängige Review hat das Merge der isolierten, deaktivierten Grundlage freigegeben.

**Status Paket 2B (PR #83):** Technische Integration gesperrt und deaktiviert; das unabhängige Review hat das Merge
freigegeben (§8c). Scientific-Aktivierung und Pilot sind **nicht** freigegeben. Offene Produktanforderung und
Aktivierungsblocker: §8d.

Alle Zahlen mit [P] sind Entwürfe (`PACKAGE2_DRAFT.status = "draft"`). SW-P2-01 bis -11 und MED-19 sind formal offen.

**Kennzeichnung**

| Zeichen | Bedeutung |
|---|---|
| [B] | Bestehende Regel im Code |
| [E] | Wissenschaftliche Evidenz (Quellen aus Paket 1) |
| [P] | Vorgeschlagene Produktheuristik |
| [S] | Sicherheitsheuristik |
| SW / MED | Offene Fach- bzw. Medizinentscheidung |

**Simulation:** [repro-package2/package2-sim.mjs](repro-package2/package2-sim.mjs) verwendet die echte Engine **und** die echten
Paket-2-Funktionen: Prüfung, Vorschau, Bestätigung, Neuplanung mit gespeicherter Basis, Anfängerschritt, Aufbauentscheid und
Konsistenzprüfung. Grundlage sind synthetische Daten und ein synthetischer Testkontext. Die Ausgabe liegt in
`package2-sim-output.txt`, die Rohdaten in `package2-sim-results.json`.

---

## 1. Kurzfassung (korrigiert)

1. **Die Aussage «Stufe E nach 8 Wochen» war falsch.**
   - Die erste Simulation setzte die +10-%- und die −20-%-Grenze nicht in der Neuplanung durch.
   - Sie bewertete die Stufe aus den dokumentierten Läufen statt aus der gespeicherten Basis.
   - Sie liess Wochen über dem B-5-Budget zu.

   **Aktueller, massgebender Stand (Paket 2B, Main nach PR #83):** Keines der simulierten Anfängerprofile erreicht durch
   ausschliesslich planmässiges Training vor dem Rennen Stufe E – in keiner der vier Varianten. Das ist eine offene
   Produktanforderung für Paket 3 und ein Aktivierungsblocker (§8d).

   **a) Aktuelle Ergebnisse der Paket-2B-Integration** (echter Pfad Vorschau → `validateScientificRevision` → Bestätigung;
   reproduziert in `package2-sim-results.json`, Golden-Vergleich in `tests/pekiPackage2.test.mjs`):

| Variante | B-5K (5 km, Rennen 12.06.2027) | B-M (Marathon, Rennen 17.10.2027) |
|---|---|---|
| heute (ohne Paket 2) | I bis zum Rennen (Basis 70, d30 30) | I bis zum Rennen (Basis 70, d30 30) |
| Paket 2, B-5 wirksam, 5-min-Raster | **I bis zum Rennen** (Basis 70); ein Schritt easy 55 → 60, danach `LONG_RUN_CAP_5MIN_GRID`, `B5_WEEK_BUDGET` | **I bis zum Rennen** (Basis 70), wie B-5K |
| Paket 2, B-5 wirksam, 1-min-Raster (SW-P2-09) | **I bis zum Rennen** (Basis 70); Long-Run-Schritte gesperrt durch `LONG_SHARE_REVIEW_PENDING` (SW-P2-11) | **I bis zum Rennen** (Basis 70), wie B-5K |
| Diagnose mit allen gesperrten Optionen (SW-P2-08/09/11) | **I bis zum Rennen** (Basis 81, d30 30) | **I bis zum Rennen** (Basis 86, d30 30) |

   Separat getestet (`tests/pekiPackage2B.test.mjs`): Nur ein Anfänger, der dokumentiert **mehr** läuft als geplant und dies
   verträgt, erreicht E über bestätigte Basisprüfungen (frühestens nach zwei Prüfungen, nicht vor Woche 8). Das erfüllt die
   Produktanforderung in §8d **nicht**.

   **b) Historische Ergebnisse der Paket-2A-Simulation (überholt, nur zur Nachvollziehbarkeit):** Die 2A-Simulation setzte
   Anfängerschritte im Skript selbst in Einheiten um und kannte weder die Trennung der belegten Belastung noch die
   SW-P2-11-Sperre. Sie meldete für B-M mit 1-min-Raster «E ab 14.06.2027 (Woche 25: 75/45)» und mit der I-Ausnahme
   «E ab 17.05.2027» für B-5K und B-M. **Diese Werte gelten nicht mehr** und sind durch a) ersetzt.

   **c) Tatsächlich reproduzierte 32 Simulationsfälle** (8 Profile × 4 Varianten, Stand Paket 2B, 0 Konsistenzverletzungen):

| Profil | heute | Paket 2 (5-min) | Paket 2 (1-min, SW-P2-09) | Diagnose (SW-P2-08/09/11) |
|---|---|---|---|---|
| B-5K | I · 70 | I · 70 | I · 70 | I · 81 |
| B-M | I · 70 | I · 70 | I · 70 | I · 86 |
| S-HM | X · 240 | X · 200 | X · 200 | X · 200 |
| R-10K | E · 135 | E · 135 | E · 135 | E · 135 |
| HM-2h | E · 205 | E · 205 | E · 205 | E · 205 |
| M-4:20 | E · 245 | E · 245 | E · 245 | E · 245 |
| BRK-HM | E · 205 | I · 70 (über R) | I · 70 (über R) | E · 75 (über R → I → E am 10.05.) |
| DEC-10K | E · 135 | I · 87, belegt 30 | I · 87, belegt 30 | I · 87, belegt 30 |

   Werte: Stufe · gespeicherte (langfristige) Wochenbasis in Minuten am Ende der Simulation. BRK-HM (kein Anfänger) kehrt
   nur in der Diagnosevariante nach E zurück.

2. **Mit wirksamem B-5-Budget wächst bei Anfängern fast nur der lange Lauf.**
   - Die lockere Einheit erreicht nach einem Schritt das I-Maximum von 30 min.
   - Eine dritte Einheit (20 min) passt nie in Basis × 1,05.
   - Übrig bleibt der lange Lauf: In der 2A-Simulation stieg sein Anteil bei B-5K von 55 % auf 58 % (42 von 72 min). Seit
     2B sind solche Schritte bis zum Entscheid SW-P2-11 gesperrt.
   - Die Wochenbasis steigt nur, wenn mehr dokumentiert ist als gespeichert. Bei einem Plan, der höchstens 5 % über der
     Basis liegt, sind das wenige Minuten pro Prüfung.

   **Folge:** Ohne Fachentscheid zu SW-P2-08 (Ausnahme vom I-Envelope) oder einer anderen I-Regel bleibt der Weg nach E
   langsam und einseitig.
3. **Die Neubewertung der Basis korrigiert vor allem, statt zu steigern.**

| Profil | Ergebnis |
|---|---|
| S-HM | Selbstangabe einmalig ersetzt, 240 → 200 |
| DEC-10K | Langfristige Basis gebremst (−20 % je Prüfung): 135 → 108 → 87; der Plan folgt der belegten Belastung (97, dann 30) |
| BRK-HM | Unterbrechung über den R-Pfad |
| R-10K, HM-2h, M-4:20 | Bleiben unverändert. Wachstum für E/X bleibt Paket 3. |

4. **Einzelne verlängerte Long Runs erhöhen die Basis nicht.** Bei M-4:20 ergibt die heutige Bewertung 110 min, die
   Paket-2-Referenz 105 min.
5. **Die Zielbereitschaft wird nie versprochen.**
   - B-M bleibt durchgehend «Noch nicht ausreichend» und damit im Aufbauplan.
   - HM-2h und M-4:20 bleiben «Künftig möglich». Sie behalten den Rennplan mit dem Hinweis `NOT_A_GUARANTEE`.

---

## 2. Bestehende Mechanismen (Code-Befund, unverändert gültig)

### 2.1 Basis bei der Planerstellung [B]
`assessBasis` in `observation.ts` bewertet die 4 vollständigen Kalenderwochen Montag bis Sonntag (Europe/Zurich) vor der
laufenden Woche.

| Grösse | Bestimmung |
|---|---|
| Wochenbasis | Median der beobachteten Blöcke (mindestens 2), sonst Selbstangabe km × 6 min/km |
| `d30Minutes` / `l30Km` | **Maximum** der letzten 30 Tage |

Stufen:

| Stufe | Bedingung |
|---|---|
| R | Unterbrechung ≥ 14 Tage |
| E | Regelmässigkeit, Woche ≥ 75 und längster Lauf ≥ 35 |
| X | 12 konsistente Wochen und längster Lauf ≥ 90 |
| I | sonst |
| U | keine Daten |

Die Beobachtung hat Vorrang vor der Erfahrungsangabe.

### 2.2 Speicherung [B]
- `plan.scientific.basis` wird einmal bei der Planerstellung gespeichert und bleibt danach fest.
- `plan.adjustments` enthält bestätigte Revisionen (`peki-revision:`, mit `before`/`after`, B-4-Evidenz).
- Es gibt keine Basishistorie und keinen Prüfpunkt-Status.

### 2.3 Kalenderwoche [B]
- B-3: Die Woche läuft von Montag bis Sonntag.
- B-5: Das Wochenbudget beträgt Basis × 1,05, einschliesslich der bereits gelaufenen Minuten der laufenden Woche.
- Taper-Wochen werden tagesgenau budgetiert (F6).

### 2.4 Vier Sperren für den Aufstieg I → E (B-5K: Basis 70, langer Lauf 30 min)

| # | Sperre | Ort |
|---|---|---|
| 1 | Keine Progression auf I (`canGrow` nur für E/X) | `adapt.ts:80` |
| 2 | Plan ≤ Basis × 1,05 = 73,5; die dritte Einheit fällt weg | `planner.ts` (B-5) |
| 3 | Persönliche Grenze 33 min, nächste W07-Variante 35 min | `longRunCaps`, W07 |
| 4 | Die Basis ist fixiert | `plan.scientific.basis` |

### 2.5 Wiederverwendet [B]
`assessBasis`, `weekBlocks`, Toleranzdefinition, B-2 (`b2Context`), B-4 (`consumedEvidence`), Deload/Taper, Vorschau-TTL
30 min, `digestOf`/`basisFingerprint`, `validatePlanInvariants`, Paket 1 `goalCapacity`, Rückführung von Revisionen.

---

## 3. `basis_rebasing` – umgesetzt als gesperrter Entwurf

| Regel | Umsetzung (`package2.ts`) | Art |
|---|---|---|
| Rhythmus | `reviewBasis` ist fällig nach 4, 8, 12 … vollständigen Wochen seit Planstart bzw. seit der letzten bestätigten Änderung. Für unveränderte Prüfungen wird nichts gespeichert. | [P] SW-P2-01 |
| Schutzphasen | Im Taper und am Renntag gibt es keine Prüfung (`protected_phase`). | [B] |
| Datenbasis | Dokumentierte Läufe der 4 Kalenderwochen über `assessBasis`. Bestätigte Einzelschritte werden auf den Planwert gekappt (`lastingActivities`, Rückführung über die Revisionen). | [B]/[S] |
| Vollständig | Nur wenn alle 4 Blöcke beobachtet und `kmComplete` sind. Sonst gibt es keine Erhöhung und keinen Stufenaufstieg. | [S] |
| Erhöhung | Median, höchstens +10 % je Prüfung. Nur bei vollständigem, regelmässigem Fenster ohne B-2-Signal und ohne negatives Feedback. Geplante Einheiten zählen nie. | [P] SW-P2-02 |
| Long-Run-Referenz | Zweitlängster tolerierter, dokumentierter langer Lauf im Fenster (≥ 2×). Erhöht wird nur mit noch nicht verbrauchter Evidenz, höchstens auf persönlichen Faktor × 1,10. Die verwendeten Einheiten werden als B-4-Evidenz im Revisionseintrag vermerkt. | [S]/[P] SW-P2-03 |
| Rückgang | Liegt vor bei einem Median unter 90 % der **geplanten** Minuten derselben Wochen. Senkung höchstens −20 % je Prüfung, ausser bei Lastsignal (B-2/Sicherheit). | [P]/[S] SW-P2-04 |
| Hysterese | Ein Abstieg E/X → I erfolgt nur bei Rückgang oder über R. X wird durch Paket 2 nie vergeben. | [P] SW-P2-05 |
| Selbstangabe | Wird einmal ersetzt, sobald ein vollständiges, regelmässiges Fenster vorliegt. Danach ist die Quelle `observed`. | [B] E-1 |
| Unterbrechung | Nur der bestehende konservative R-Pfad, an jedem Montag: Stufe R ohne übernommene Wochenbasis (Planer-Default I). **Kein beschleunigter Wiedereinstieg.** | [B] AD-13; SW-P2-06 bleibt offen |
| Stufe | Wird nur aus den Werten bestimmt, die gespeichert werden (Woche ≥ 75, Referenz ≥ 35, regelmässig, vollständig). | [B]-Schwellen |
| Vorschau | `previewBasisChange`: Neuplanung mit der echten Engine und `basisOverride` **ab dem nächsten Montag**. Vergangenheit und laufende Woche bleiben byte-identisch. Kollisionen mit harten Tagen und Qualitätseinheiten werden wie beim Upgrade entfernt (nur Reduktion). | [B]-Muster |
| Entscheid | `decideBasisPreview`: **confirm** (TTL, Tag, Digest, Datenfingerabdruck, Invarianten der neuen Wochen), **reject** (Zustand unverändert), **wiederholt** (`already_applied`), **veraltet** (`stale`). | [B] AD-18 |

Planer: Neu ist nur der optionale Parameter `basisOverride`. Kein bestehender Aufrufer übergibt ihn; ein Test prüft das
für Server, Anpassung und Revision. Ohne den Parameter rechnet der Planer unverändert, und alle bestehenden Matrizen sind
grün.

## 4. `beginner_plan` – umgesetzt als gesperrter Entwurf

`proposeBeginnerStep` arbeitet so:
- Pro bestätigtem Schritt ändert sich **eine** Achse. Voraussetzung sind 2 tolerierte Ladewochen [P] SW-P2-07.
- Die Achsen wechseln reihum:

| Achse | Schritt | Grenze |
|---|---|---|
| Locker | W04 20 → 25 → 30 | I-Bereich 15–30 [B] |
| Häufigkeit | dritte Einheit mit 20 min | `MAX_RUNS` I = 3, nur mit freiem, nicht benachbartem Trainingstag [B] |
| Langer Lauf | 5-min-Variante | persönliche, km- und absolute Grenze [B] |

- Mit SW-P2-09 ist der Schritt beim langen Lauf `+min(5 min, 10 %)`, mindestens 1 min. Er wird auf das B-5-Budget begrenzt.
- **B-5 bleibt wirksam.** Ein Schritt, der Basis × 1,05 überschreitet, wird mit `B5_WEEK_BUDGET` abgelehnt.
- Die **Ausnahme für Stufe I** (bis Basis × 1,15) wird berechnet und ausgewiesen (`exceptionLimit`). Sie ist nur mit SW-P2-08
  und nur im Testkontext wirksam.
- In Schutzwochen (Deload, Taper), auf Stufe R und ohne tolerierte Wochen gibt es keinen Schritt.
- **Ein Schritt ändert nie die Stufe.** Die Stufe ändert sich nur über eine bestätigte Basisprüfung. Es gibt keine Hochstufung
  durch Zeitablauf.
- **Feineres Raster:** Einheiten mit 1-min-Raster (z. B. W07 «33») sind Entwurfseinheiten. Die bestehende
  Dokumentvalidierung lehnt sie ab (getestet). Sie können also nicht gespeichert werden, bevor die Bibliothek versioniert
  erweitert ist (Blocker §8).

## 5. `build_up_plan` – Entscheid umgesetzt, Planmodus nicht

`buildUpDecision` liefert:
- **«Noch nicht ausreichend»** → `build_up` / `capacity_missing`. Rennen und Datum bleiben (`RACE_GOAL_AND_DATE_KEPT`), dazu
  kommt `NOT_A_GUARANTEE`.
- **«Künftig möglich»** → Der Rennplan bleibt, mit `NOT_A_GUARANTEE` (E-4: Aufbau nur bei «Noch nicht ausreichend»).
- **Aufbau → Rennplan:**

| Bedingung | Ergebnis |
|---|---|
| Kapazität «Ausreichend» oder «Erreichbar» **und** verbleibende Wochen ≥ Mindestfenster Aufbau + spezifisch (5k 4, 10k 5, HM 7, M 9) | `preview_possible` (`CONFIRMATION_REQUIRED`) |
| Zeitfenster zu kurz | `window_too_short` (`NO_COMPRESSION`) |

- `guaranteed` ist immer `false`. `raceSpecificUnits` erkennt W18–W21 für die Invariante «kein Rennplan-Inhalt im Aufbau».

## 6. Simulationsergebnisse (korrigiert)

Annahmen: Jede Einheit wird ausgeführt und vertragen, jede Vorschau bestätigt. Prüfungen erfolgen jeden Montag, fällig alle
4 Wochen. Werte im Format «Woche/langer Lauf» in Minuten. Hauptvariante: **Paket 2 mit wirksamem B-5-Budget**.

| Profil | Start | Neubewertungen (Paket 2) | Voraussetzung Stufenwechsel | Ablehnungsgründe | Wirkung | Erst mit Paket 3 |
|---|---|---|---|---|---|---|
| **B-5K** | I · 70/30 · Plan 55/30 | immer unverändert (5-min- und 1-min-Raster). **Kein E vor dem Rennen.** | dokumentiert Woche ≥ 75 und Referenz ≥ 35, vollständig, regelmässig | `LONG_RUN_CAP_5MIN_GRID`, `B5_WEEK_BUDGET`, `EASY_AT_I_MAXIMUM`; 1-min-Raster: `LONG_SHARE_REVIEW_PENDING` (SW-P2-11) | ein bestätigter Schritt (easy 55 → 60), danach keiner | Wachstum, Qualität |
| **B-M** | I · 70/30 | wie B-5K: **kein E** (2B: echter Revisionspfad, SW-P2-11 gesperrt) | wie B-5K | wie B-5K | Aufbauplan durchgehend (`capacity_missing`); das Übergangsfenster schliesst ab 09.08. (Rest < 9 Wochen) | kumulativer langer Lauf, Wochenumfang |
| **S-HM** | X · 240 (Selbstangabe) · 95 | 25.01. **einmal ersetzt 240 → 200**, danach unverändert | – (X bleibt) | – | künftige Wochen kleiner (205 → 158) | – |
| **R-10K** | E · 135/60 | immer unverändert | – | dokumentiert = geplant | keine | Wachstum |
| **HM-2h** | E · 205/80 | unverändert | X: 12 Wochen und 90 min | langer Lauf 80 < 90 | keine; «Künftig möglich», Rennplan bleibt | 80 → 90 (Paket 3) |
| **M-4:20** | E · 245/105 | unverändert; Einzelschritt 110 als 105 gewertet | – | Einzellauf ist keine Basis | keine | 105 → 120 (Paket 3) |
| **BRK-HM** | E · 205/80 | 15.02. **R** (ohne Wochenbasis) → 15.03. I · 70, danach unverändert | Wiederaufbau über I, E erst ab dokumentiert 75 | B-5, unvollständige Fenster | Plan nach der Pause I-Niveau statt 190/80 | schnellerer Wiedereinstieg: SW-P2-06 |
| **DEC-10K** | E · 135/60 | 25.01. langfristig **108**, belegt **97** → 22.02. I · langfristig 87/48, belegt **30/30**, danach unverändert | – | `DECLINE_AGAINST_PLAN`, `DOWNWARD_FLOOR`, `CURRENT_LOAD_LIMIT` | Plan folgt der **belegten** Belastung (Woche 25–30), die Langzeitbasis bleibt gebremst (2B, Codex P2) | – |

Zur Einordnung:
- **Heute ohne Paket 2:** Alle Pläne bleiben auf der Startbasis, auch bei DEC (Plan 135 bei dokumentierten 57–60) und bei
  BRK (190/80 nach der Pause; AD-13/B-2 sind tagesgenau nicht simuliert).
- **Diagnose mit allen drei gesperrten Optionen (SW-P2-08/09/11):** B-5K hebt die Basis auf 81, B-M auf 86; auch hier kein E
  vor dem Rennen (d30 bleibt 30). Die früheren 2A-Werte (E am 17.05./14.06.2027) sind überholt (§1 b). Seit 2B laufen alle Schritte über Vorschau → `validateScientificRevision` → Bestätigung.

Alle Paket-2-Varianten haben **0 Konsistenzverletzungen** zwischen Stufe, gespeicherter Basis und Plan; jede Vorschau einer
Änderung wurde von der Engine angenommen.

## 7. Offene Fach- und Medizinentscheidungen (alle formal offen)

| ID | Frage | Entwurf in `PACKAGE2_DRAFT` |
|---|---|---|
| SW-P2-01 | Prüfrhythmus | alle 4 vollständigen Wochen, nicht im Taper |
| SW-P2-02 | Erhöhung je Prüfung | höchstens +10 % |
| SW-P2-03 | Long-Run-Referenz | ≥ 2× toleriert erreicht; Einzelschritte mit Planwert |
| SW-P2-04 | Rückgang und Untergrenze | < 90 % des Plans; höchstens −20 % je Prüfung, ausser bei Lastsignal |
| SW-P2-05 | Hysterese | Abstieg nur bei Rückgang oder über R |
| SW-P2-06 | Wiedereinstieg nach Pause | **nicht implementiert**; nur der R-Pfad |
| SW-P2-07 | Anfängerprogression | eine Achse je 2 tolerierte Ladewochen |
| SW-P2-08 | I-Ausnahme vom B-5-Budget | bis Basis × 1,15, separat gesperrt |
| SW-P2-09 | Long-Run-Raster | 1 min, separat gesperrt, versionierte Bibliothek nötig |
| SW-P2-10 | Übergang Aufbau → Rennplan | `phaseWindows.min` Aufbau + spezifisch |
| SW-P2-11 | Long-Run-Anteil auf Stufe I (neu, 2B) | Schritte, die den Anteil über `H.longRunShareReview` (0,45) heben, bleiben gesperrt; ohne Grenze bis 58 % der Woche |
| SW-P2-01 (Erg.) | Prüfung nach Deload (neu, 2B) | fällt ein Prüfzeitpunkt in eine Deload-Woche, verschiebt er sich um eine Woche; die Kette läuft von dort weiter |
| SW-P2-04 (Erg.) | aktuelle Planbelastung (neu, 2B) | Plan folgt min(Langzeitbasis, belegter Median); Rückkehr höchstens +10 % je Prüfung (wie SW-P2-02) |
| MED-19 | Wortlaut | alle erklärenden Texte; die 2B-Karte zeigt nur neutrale Statuswerte |

**Fachfrage aus der Simulation (jetzt SW-P2-11):** Soll auf Stufe I der Anteil des langen Laufs an der Woche begrenzt werden?
Mit B-5 wächst fast nur der lange Lauf (bis 58 %). Bis zum Entscheid sperrt 2B solche Schritte (`LONG_SHARE_REVIEW_PENDING`).

Sicherheitsgrenzen werden **nicht** gelockert:
- I-Absolutgrenzen, km-Grenze, persönlicher Faktor 1,10;
- B-2, B-4, Deload und Taper;
- B-5, ausser mit SW-P2-08 im Testkontext.

## 8. Implementierungsstand

**Umgesetzt** (isoliert, getestet, gesperrt):
- Freigabesperre aus vier Teilen, alle nötig: Scientific-Policy aktiv, Baustein freigegeben und aktiviert, SW-P2-Freigaben
  dokumentiert, Parameter nicht mehr im Entwurfsstatus. Produktions- und Pilotkontext sind deshalb immer gesperrt.
- SW-P2-08 und SW-P2-09 haben eine eigene Sperre.
- Vierwochenprüfung, Vorschau, Bestätigen/Ablehnen/Wiederholen/Veraltet.
- Trennung von Einzelanpassung und Basis; B-4-Vermerk.
- Anfängerschritt mit wirksamem B-5-Budget.
- Aufbauentscheid; Konsistenzprüfung.
- Optionaler `basisOverride` im Scientific-Planer.

**Technische Blocker nach Paket 2A (historisch; die Punkte 1–6 sind mit Paket 2B umgesetzt, siehe §8c):**
1. **Persistenz und Server:** Der Commit einer Basisprüfung über die bestehende Revisions-/RPC-Strecke ist nicht angebunden.
   `validateScientificRevision` kennt den Eintrag `p2-basis` nicht. Nötig ist eine Erweiterung des serverseitigen Validators.
   Eine Migration ist **nicht** nötig, eine Server-Freigabe schon.
2. **Anfängerschritt als Planrevision:** `proposeBeginnerStep` liefert eine Dosis. Die Umsetzung in Einheiten (Revision mit
   `before`/`after`, B-4-Evidenz) und die Platzierung der dritten Einheit im Planer fehlen; die Simulation erledigt das selbst.
   Ohne sie verwirft eine Neuplanung bestätigte Schritte. Die Simulation übernimmt sie nur, wenn sie in die neue Basis passen.
3. **Feines Raster:** Es braucht neue W07-Varianten mit neuer `SCIENTIFIC_TEMPLATES_VERSION`. Sonst würden bestehende Pläne
   anders gewählt (`chooseLong`) und Matrizen kippen. Heute lehnt die Dokumentvalidierung Entwurfseinheiten ab.
4. **Aufbauplan-Modus:** Der Planer kennt keinen Modus ohne W18–W21. Implementiert ist nur der Entscheid; die Vorschau des
   Übergangs fehlt.
5. **UI und Texte:** Es gibt keine Anzeige; die Texte warten auf MED-19.
6. **Deload als Prüfanlass:** Geprüft wird nur im 4-Wochen-Takt, nicht zusätzlich nach jedem Deload.

## 8a. Unabhängiges Review (Codex) – Status Paket 2A

**Entscheid:** GO für das Merge der isolierten, deaktivierten Paket-2-Grundlage (Head `d021506`).
**NO-GO** für Integration, Pilot und Aktivierung, bis alle Blocker unten gelöst und freigegeben sind.

### P1 – Autoritative Serverintegration (Aktivierungsblocker)
`package2.ts` ist eine reine Rechenkomponente. Vor jeder produktiven Nutzung sind nötig:

| Anforderung | Inhalt |
|---|---|
| Basis serverseitig berechnen | Der Server bestimmt die Trainingsbasis aus den gespeicherten Aktivitäten und dem gespeicherten Plan. |
| Vorschau und Revision serverseitig validieren | Neuberechnung und Vergleich auf dem Server; der Validator muss `p2-basis`-Einträge kennen. |
| CAS, Idempotenz, Doppelbestätigung | Bestätigung nur gegen den erwarteten Planstand (Compare-and-Swap), idempotent über die Request-ID, eine zweite Bestätigung ohne Wirkung. Konflikte nie mit SQLSTATE-Klasse 40. |
| Keine Client-Werte übernehmen | `review` und `basisOverride` vom Client sind nie vertrauenswürdig. `basisOverride` bleibt ein interner Parameter der Server-Neuberechnung. |

### P2 – Rückgang der Trainingsbelastbarkeit (Integrationsblocker)
Reproduzierter Fall:

| Grösse | Wert |
|---|---|
| Gespeicherte Basis | 200 min |
| Dokumentierter Median | 80 min |
| Neue Basis wegen −20-%-Untergrenze | 160 min (`ceil(200 × 0,8)`) |

Die −20-%-Untergrenze bremst die **gespeicherte** Basis bewusst. Der Planer verwendet diese Basis aber direkt als
Planbelastung (B-5: Basis × 1,05). Nach einem starken Rückgang würden so bis zu 168 min geplant, bei zuletzt dokumentierten
80 min.

**Die gespeicherte Basis darf nicht unkritisch als aktuell verträgliche Trainingsdosis verwendet werden.**

Vor der Integration muss ein konservatives Konzept vorliegen, das trennt zwischen:
- der langfristigen Trainingsbasis (Historie, Hysterese, Untergrenze);
- der aktuell vertretbaren Planbelastung (orientiert an der zuletzt dokumentierten Belastung und an B-2/AD-13).

Das Konzept braucht eine Fachentscheidung. In diesem Paket werden keine neuen medizinischen oder wissenschaftlichen Grenzwerte
festgelegt. Ein Lastsignal (B-2/Sicherheit) hebt die Untergrenze schon heute auf; ohne Signal greift sie.

### P2 – Simulationsgrenzen
- Die Simulation ist **keine vollständige Reproduktion** des späteren produktiven Server- und Revisionspfads. Es fehlen
  RPC, Validator, CAS, Persistenz und die tagesgenaue Anpassung. Anfängerschritte setzt das Skript selbst in Einheiten um.
- Die Ergebnisse mit dem feinen Long-Run-Raster (SW-P2-09) und der I-Ausnahme (SW-P2-08) sind **diagnostisch**. Sie
  belegen keine speicherbaren Produktionspläne: Die Dokumentvalidierung lehnt Entwurfseinheiten ab.
- Der Reproduzierbarkeitstest vergleicht die neu erzeugten Ergebnisse byte-genau mit den eingecheckten Golden-Dateien
  (`package2-sim-results.json`, `package2-sim-output.txt`). Eine veraltete Datei lässt den Test fehlschlagen.

## 8b. Paket 2B – Aufgabenübersicht für den Integrations-PR (umgesetzt, siehe 8c)

| # | Aufgabe | Ergebnis / Abnahme | Abhängigkeit |
|---|---|---|---|
| 1 | P2-Rückgangsproblem lösen | Trennung von Langzeitbasis und aktuell vertretbarer Planbelastung; der Fall 200/80 plant nicht über der dokumentierten Belastung plus fachlich freigegebener Marge | Fachentscheid (SW-P2-04 erweitert) |
| 2 | Autoritative Server-/RPC-Integration | Basis serverseitig berechnet; Vorschau und Commit serverseitig validiert; CAS, Idempotenz, Doppelbestätigung; kein Client-`review`/`basisOverride` | Server-Freigabe; Migration nur falls nötig und separat freigegeben |
| 3 | Basisprüfungen und Anfängerschritte als echte Planrevisionen | `p2-basis` und Anfängerschritt als Revision mit `before`/`after` und B-4-Evidenz; Neuplanung verwirft keine bestätigten Schritte; Undo-Verhalten definiert | 2 |
| 4 | Versionierte Trainingsbibliothek mit feinerem Raster | neue W07-Varianten unter neuer `SCIENTIFIC_TEMPLATES_VERSION`; bestehende Pläne und Matrizen unverändert | SW-P2-09 |
| 5 | Echter Aufbauplan-Modus | Planer ohne W18–W21 im Aufbau; Übergang nur per bestätigter Vorschau und ausreichendem Fenster; keine Kompression | SW-P2-10, MED-19 |
| 6 | UI | Vorschau, Bestätigung, Ablehnung, nachvollziehbare Basisentwicklung; Name «Coach Peki»; Texte nach MED-19 | 2, 3, MED-19 |
| 7 | Tests | Integrations-, Sicherheits- (RLS, CAS, Replay, fremde Pläne) und E2E-Tests; Sicherheitsmatrizen unverändert | 1–6 |
| 8 | Prüfanlässe und offene Fachentscheide | Prüfung nach Deload; Speicherung unveränderter Prüfungen; SW-P2-01…10, MED-19 | Fachentscheide |
| 9 | Hoher Long-Run-Anteil bei Anfängern | Bewertung des Anteils (bis 58 % der Woche unter B-5) und ggf. Grenze | Fachentscheid |

Paket 2B verlangt eigene Freigaben (Scientific, Bausteine, SW-P2, MED-19). `PEKI_AUTO_APPLY_ENABLED` bleibt davon unberührt.

## 8c. Paket 2B – Umsetzung (gesperrt, nicht aktiviert)

**Keine Migration.** Die bestehende Struktur reicht: Paket-2-Vorschauen werden als DB-Vorschau `revision` gespeichert
(Variante 1–40 Zeichen, beliebige `templateVersion`, Einträge `peki-revision:<uuid-artiger Rest>` passen in die bestehende
Commit-Prüfung). Commit, CAS (`expected_state`), Fingerprint der Aktivitäten, Link-Tabelle, Ablauf, Engine-Version und
Idempotenz pro Request-ID bleiben unverändert.

| # | Umsetzung | Ort |
|---|---|---|
| 1 | **Langzeitbasis vs. aktuelle Planbelastung.** `plan.scientific.package2 = { longTerm, current?, mode, beginnerDose? }`. `scientific.basis` ist die **wirksame** Basis `min(longTerm, current)`. Bei Rückgang: Langzeitbasis −20 % (Untergrenze), Planbelastung = dokumentierter Median (`CURRENT_LOAD_LIMIT`). Rückkehr nur über dokumentierte, vertragene Fenster, +10 % je Prüfung, nie über die Langzeitbasis. Fall 200/80: Plan ≤ 80 × 1,05 statt 168. Alte Pläne haben kein `package2` → unverändert. | `package2.ts`, `package2Core.ts` |
| 2 | **Server autoritativ.** Neue Aktion `package2` (Übersicht) und Vorschau-Arten `basis_review`, `beginner_step`, `plan_mode`. Erlaubt sind nur `action`, `kind`, `requestId`, `clientEngine`, `readiness`; `review`, `basisOverride`, Basis, Stufe, Plan oder Zielmodus → 400. Ohne injizierten Testkontext ist alles gesperrt (Produktion). `validateScientificRevision` prüft Paket-2-Einträge: Eintragsart, `effectiveFrom` = nächster Montag, vergangene Wochen kanonisch gleich, feste Metadaten, Revision +1, Basis vor/nach = gespeicherte/neu berechnete Basis, Planbasis = wirksame Basis, Modus- und Dosisregeln, kein Wachstum bei Lastsignal (B-2) oder Sicherheitszustand, keine Wachstumsmarker, Feinraster nur mit bestätigter Dosis, Aufbau ohne W18–W21, B-4-Evidenz unverbraucht, Konsistenz, geschützte Wochen, Abstände. Paket-2-Einträge sind nicht per Undo rückgängig zu machen (Rücknahme = neue Prüfung). | `server.ts`, `revision.ts` |
| 3 | **Anfängerentwicklung als Revision.** `previewBeginnerStep` → eine Achse je bestätigtem Schritt, B-4-Evidenz `beginner`, Dosis im Plan gespeichert; eine Neuplanung übernimmt sie, solange sie in die neue Basis passt. Keine Progression in Deload-, Taper- oder Wettkampfwochen. SW-P2-08, SW-P2-09, SW-P2-11 separat gesperrt. | `package2.ts`, `planner.ts` |
| 4 | **Versionierte Bibliothek.** `SCIENTIFIC_TEMPLATES_VERSION_P2 = "s4-draft-1+p2-fine-1"` mit W07 31–34, 36–39, 41–44 min (5 min ein/aus, Rest easy). Alte Version unverändert; die Dokumentvalidierung prüft Varianten und Segmente pro Version. Der reguläre Planer verwendet nie die neue Version. | `config.ts`, `library.ts`, `planDocument.ts` |
| 5 | **Aufbauplan-Modus.** Planer-Option `buildUp` ohne W18–W21 (`BUILD_UP_NO_RACE_SPECIFIC`); Wettkampfziel und -datum bleiben. Wechsel nur per bestätigter Vorschau; zurück zum Rennplan nur mit ausreichender Kapazität und Fenster (`window_too_short`, `capacity_missing`, `NOT_A_GUARANTEE`). Deload-Rhythmus wird über `deloadMondays` erhalten; Taper unverändert. | `planner.ts`, `package2.ts` |
| 6 | **UI «Coach Peki».** Karte `PekiPackage2Card` (DE/EN, mobil): Stufe, Langzeitbasis, belegte Belastung, Datenqualität, dokumentierte Entwicklung, Prüfzeitpunkt, Planmodus, Sperrgründe, Vorschau, Bestätigen/Ablehnen, Verlauf. Nur sichtbar, wenn der Server mindestens einen Baustein entsperrt → in Produktion unsichtbar; für Legacy-Pläne nie. MED-19-Erklärtexte bleiben ausgeblendet. | `src/features/peki/` |
| 7 | **Prüfzeitpunkte.** Alle 4 vollständigen Kalenderwochen ab Planstart bzw. letzter bestätigter Basisprüfung; nach Deload verschoben; nach Bestätigung ist der Prüfzeitpunkt verbraucht (keine Doppelprüfung). Unveränderte Prüfungen werden nicht gespeichert, sondern deterministisch neu berechnet (Übersicht zeigt dieselbe Entscheidung). | `package2.ts` |

**Golden-Änderungen (Simulation)**, nur `repro-package2/`: echter Revisionspfad statt Skript-Mutation; Trennung der
belegten Belastung (DEC, BRK); erhaltener Deload-Rhythmus; SW-P2-11-Sperre. Alle bestehenden Sicherheitsmatrizen,
Golden-Pläne und Paket-1-Tests sind unverändert.

**Tests:** `tests/pekiPackage2B.test.mjs` (200/80, Teilerfüllung, Pause/Rückkehr, fehlende Daten, manipulierte Eingaben,
Produktion gesperrt, fremde Nutzer/Pläne, Doppelbestätigung/Replay/Request-ID, veraltete Vorschau/CAS, manipulierte
Revisionen, Anfängerschritt über den Server, Anfänger bis E über bestätigte Prüfungen, blockierter Aufstieg, alte/neue
Bibliothek, Aufbau und Übergang, Prüfzeitpunkte, Legacy/Undo, Planer ohne Optionen unverändert, Client-Parser) und
`tests/e2e/peki-scientific.e2e.mjs` (Karte in Produktion verborgen; im Testkontext sichtbar, 360 px).

**Weiter offen:** SW-P2-01…11 und MED-19 (keine Selbstfreigabe), Server-Freigabe für den Pilot, Scientific bleibt `off`.

## 8d. Offene Produktanforderung für Paket 3: Anfängerentwicklung I → E (Aktivierungsblocker)

**Anforderung (verbindlich):** Ein Anfänger muss sich bei ausreichender Vorbereitungszeit, regelmässiger Planerfüllung und
dokumentierter Verträglichkeit grundsätzlich von Stufe I nach E entwickeln können, **ohne eigenständig mehr trainieren zu
müssen als im Plan vorgesehen**.

**Befund Paket 2B:** Nicht erfüllt. Kein simuliertes Anfängerprofil (B-5K, B-M) erreicht E durch planmässiges Training
(§1 a, c). Ursache: Die Basis steigt nur, wenn mehr dokumentiert ist als gespeichert; der Plan liegt höchstens 5 % über der
Basis (B-5), die lockere Einheit erreicht schnell das I-Maximum, und weiteres Wachstum des langen Laufs ist durch den
Long-Run-Deckel bzw. SW-P2-11 gesperrt.

**Randbedingungen:**
- kein garantierter Aufstieg innerhalb einer festen Wochenanzahl;
- keine Garantie eines Aufstiegs vor dem gewünschten Rennen;
- keine automatische Lockerung der Sicherheitsgrenzen (I-Absolutgrenzen, persönlicher Faktor, B-2, B-4, B-5, Deload,
  Taper);
- keine Progression allein aufgrund vergangener Zeit;
- keine unzulässige Konzentration des Wochenumfangs auf den Long Run (SW-P2-11);
- keine eigenständige wissenschaftliche oder medizinische Freigabe.

**Abnahme in Paket 3:** Reproduzierbare End-to-End-Szenarien über den echten Server- und Revisionspfad (Vorschau →
Validierung → Bestätigung), mindestens B-5K und B-M mit genau planmässiger, vertragener Ausführung. Ergebnis und Grenzen
werden im Golden-Vergleich festgehalten.

**Status:** Kann Paket 3 das Problem innerhalb fachlich vertretbarer Grenzen nicht lösen, bleibt es ein **Aktivierungsblocker**
für die Bausteine `beginner_plan` und `basis_rebasing`.

### Aufgabenübersicht Paket 3 (noch nicht begonnen)

| # | Aufgabe | Abnahme |
|---|---|---|
| 1 | **Anfängerentwicklung I → E ohne Zusatztraining** (§8d) | E2E-Szenarien B-5K/B-M mit planmässiger Ausführung; Randbedingungen §8d eingehalten; sonst Aktivierungsblocker |
| 2 | Kumulative Long-Run-Progression | Fachentscheid; B-4-Evidenz und Long-Run-Anteil (SW-P2-11) eingehalten |
| 3 | Geplante Steigerung des Wochenumfangs für E/X | Fachentscheid; B-5, Deload und Taper unverändert |
| 4 | Vollständige Integrationssimulation | Einzelschritt M-4:20 über den produktiven Revisionspfad statt direkt im Simulator (§10) |


## 9. Abgrenzung

| Thema | Paket |
|---|---|
| Kumulative Long-Run-Progression | 3 |
| Automatische oder geplante Steigerung des Wochenumfangs für E/X | 3 |
| Neue Häufigkeitsregeln, ausser der dritten I-Einheit | 3 |
| Neue Pace-Modelle | 4 |
| Wettkampfspezifische Qualitätsprogression | 4 |

## 10. Grenzen der Simulation und Reproduktion

- Idealisierte Läufer: immer verträglich, jede Vorschau bestätigt. Die tagesgenaue Anpassung (`adapt`, B-2, AD-13) wird
  nicht durchgespielt; B-2-Signale fliessen nur über `b2Context` in die Prüfung ein.
- Anfängerschritte laufen seit 2B über den echten Vorschau-/Validierungspfad. RPC und tagesgenaue Anpassung sind weiterhin
  nicht Teil der Simulation (siehe Tests).
- **Verbleibender Unterschied (P3, offen):** Beim Profil M-4:20 wird der einmalige Long-Run-Schritt im Simulator direkt mit
  `buildWorkout` eingesetzt und als Revisionseintrag (B-4) modelliert, statt den vollständigen produktiven Revisionspfad
  (`adapt.ts` → Vorschau → `validateScientificRevision` → Commit) zu durchlaufen. Die B-4-, Undo-, Evidenz- und
  Konkurrenztests in `tests/` sind davon nicht betroffen; sie prüfen den produktiven Pfad direkt. Offene Verbesserung für
  die vollständige Integrationssimulation (Paket 3, Aufgabe 4); keine funktionale Korrektur in Paket 2B.
- Bei Stufe R übernimmt Paket 2 `d30`/`l30` aus den letzten 30 Tagen. Wirksam bleibt die I-Absolutgrenze.
- Lauf mit `node --experimental-strip-types --no-warnings docs/scientific-training/repro-package2/package2-sim.mjs`
  (deterministisch, Start 23.12.2026, rund 13 s). Die Tests stehen in `tests/pekiPackage2.test.mjs` und `tests/pekiPackage2B.test.mjs`.
