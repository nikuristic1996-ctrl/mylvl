# Coach Peki – Paket 2: Anfängerentwicklung und dynamische Trainingsbasis (Entscheidungsvorlage)

Stand: Main `ea315396708e6ac9edb51618a4102abb6ea1182a` (Paket 1 produktiv, Anzeige verborgen, Scientific `off`).
Bausteine: `beginner_plan`, `basis_rebasing`, `build_up_plan` sowie die Stufenentwicklung I → E → X.
Grundlage: [CP_SCIENTIFIC_PACKAGE1_DECISIONS.md](CP_SCIENTIFIC_PACKAGE1_DECISIONS.md) (E-1 bis E-11, Quellen Q1–Q20).
Es gab keine neue Literaturrecherche.

**Dies ist eine Vorlage.** Sie enthält keine Implementierung, keine Migration, keine fachliche oder medizinische
Freigabe und keine Aktivierung. Alle Zahlen mit [P] sind Vorschläge.

**Kennzeichnung**

| Zeichen | Bedeutung |
|---|---|
| [B] | Bestehende Regel im Code |
| [E] | Wissenschaftliche Evidenz (Quellen aus Paket 1) |
| [P] | Vorgeschlagene Produktheuristik |
| [S] | Sicherheitsheuristik |
| SW / MED | Offene Fach- bzw. Medizinentscheidung |

**Simulation:** [repro-package2/package2-sim.mjs](repro-package2/package2-sim.mjs) läuft mit der echten Engine
(Planer, Basisbewertung, Kapazitätsprüfung aus Paket 1) und synthetischen Daten. Die Ausgabe liegt in
`package2-sim-output.txt`, die Rohdaten in `package2-sim-results.json`.

---

## 1. Kurzfassung

1. **Anfänger bleiben heute dauerhaft auf Stufe I.** Die Simulation bestätigt das: Der Plan bleibt bei 55 min pro Woche
   und 30 min langem Lauf, bei jeder Prüfung über 18 bzw. 35 Wochen. Es gibt vier unabhängige Sperren (§2.4). Zwei davon
   bleiben auch dann bestehen, wenn man nur «Anfängerprogression erlauben» umsetzt:
   - Die gespeicherte Basis begrenzt den Wochenplan.
   - Das 5-min-Variantenraster passt nicht zur persönlichen Grenze von +10 %.
2. **Ein Aufstieg I → E ist innerhalb der bestehenden I-Grenzen erreichbar.** Dafür braucht es drei Entscheidungen
   (§4.3):
   - eine Anfängerprogression;
   - ein feineres Long-Run-Raster oder eine Zwischenvariante;
   - eine Neubewertung an festen Prüfpunkten.

   In der Simulation erreichen B-5K und B-M die Stufe E nach 8 Wochen (95 min pro Woche, 35 min langer Lauf). Mit dem
   heutigen 5-min-Raster bleibt der lange Lauf bei 30 min stecken, und die Stufe E wird nie erreicht.
3. **`basis_rebasing` korrigiert vor allem, statt zu steigern.** Wer dem Plan folgt, läuft höchstens die geplanten
   Minuten. Die dokumentierte Basis steigt deshalb bei E/X-Läufern praktisch nie. Die Neubewertung wirkt dort, wo die
   Basis falsch ist:
   - Selbstangabe statt Messung: S-HM, 240 → 200 min;
   - rückläufige Leistung: DEC-10K;
   - Unterbrechung: BRK-HM.

   Wachstum für E/X bleibt Paket 3.
4. **Einzelne verlängerte Long Runs dürfen die Basis nicht erhöhen.** Heute würde eine Neuplanung den Maximalwert der
   letzten 30 Tage übernehmen. Im Fall M-4:20 steigt die Referenz dadurch von 105 auf 110 min. Vorgeschlagen wird: Als
   Referenz zählt die längste Dauer, die mindestens **2× toleriert** erreicht wurde. Bestätigte Einzelschritte zählen
   mit ihrem Planwert.
5. **Der Aufbauplan allein bringt den Anfänger mit Marathonziel nicht zur Zielbereitschaft.** B-M bleibt bis zum Taper
   bei «Noch nicht ausreichend», weil die Schwelle 120 min langer Lauf und 210 min pro Woche ist. Dafür braucht es die
   kumulative Long-Run-Progression und die Steigerung des Wochenumfangs aus Paket 3. Paket 2 muss das ehrlich anzeigen
   und darf keinen Übergang erzwingen.
6. **Zwei Risiken aus der Simulation brauchen Schutzregeln:**
   - eine Abwärtsspirale bei teilweiser Planerfüllung (DEC-10K: 97 → 27 min pro Woche in einer Prüfung);
   - ein Pendeln der Stufe E ↔ I, weil Deload-Wochen den Median senken (BRK-HM).

   Empfohlen sind eine Untergrenze pro Prüfung und eine Hysterese (§3.4).

---

## 2. Bestehende Mechanismen (Code-Befund)

### 2.1 Bestimmung der Trainingsbasis bei der Planerstellung [B]
`assessBasis` in `shared/domain/peki/scientific/observation.ts` bestimmt die Basis wie folgt:

- **Zeitfenster:** die 4 vollständigen Kalenderwochen (Montag bis Sonntag, lokal) vor der laufenden Woche (W28 bzw. W0…W3,
  B-3). Je Woche gibt es einen Block mit Minuten, Läufen, `kmComplete` und `coverage`
  (`observed` / `confirmedBreak` / `unknown`).
- **Wochenbasis:**
  - Median der beobachteten Blöcke, sobald mindestens 2 Blöcke abgedeckt sind;
  - sonst die Selbstangabe in km × 6 min/km (`selfReportMinutesPerKm`, rechnerisch konservativ).
- **Long-Run-Referenz:**
  - `d30Minutes` = **längster** Lauf der letzten 30 Tage;
  - `l30Km` = weitester Lauf der letzten 30 Tage;
  - ohne Messung jeweils die Selbstangabe.
- **Stufe** (Schwellen `establishedBase` 75/35 und `experiencedBase` 12 Wochen/90 min, alle [P]):

| Stufe | Bedingung |
|---|---|
| R | Unterbrechung ≥ 14 Tage |
| E | Regelmässigkeit (≥ 2 Läufe in ≥ 3 von 4 Wochen), Woche ≥ 75 min und längster Lauf ≥ 35 min; alternativ selbst angegeben (nicht Anfänger, ≥ 4 Wochen) ohne Widerspruch zu den Daten |
| X | zusätzlich 12 konsistente Wochen und längster Lauf ≥ 90 min, oder tolerierte Qualitätshistorie |
| I | Es gibt Läufe oder Angaben, aber E ist nicht erfüllt |
| U | Keine Daten |

- **Die Beobachtung hat Vorrang vor der Erfahrungsangabe.** Auch ein als «Anfänger» erfasster Läufer erfüllt E, sobald
  seine dokumentierten Daten die Schwellen erreichen. Der Aufstieg scheitert also nicht an der Stufenregel, sondern an
  der Planung (§2.4).

### 2.2 Dauerhaft gespeicherte Daten [B]
- `plan.scientific.basis`: Stufe, Wochenminuten, `d30Minutes`, `l30Km`, Blöcke, Quelle. Die Basis wird **einmal bei der
  Planerstellung** gespeichert und bleibt für die ganze Lebensdauer des Plans fest.
- `plan.adjustments`: bestätigte Revisionen (`peki-revision:` mit `before`/`after`).
- B-4: verbrauchte Evidenz eines Wachstumsschritts (Einheiten-IDs; `evidence.ts`, `revision.ts`).
- **Nicht gespeichert** werden eine Basishistorie, Prüfpunkte, ein Stufenverlauf und ein Aufbau- oder Rennplan-Status.
  Paket 2 braucht dafür **keine Migration**: Eine neue Basis entsteht über eine bestätigte Neuplanung, also eine neue
  Revision mit neuer `basis`.

### 2.3 Kalenderwochenbasis [B]
- B-3: Wochenbudget je Kalenderwoche (Montag bis Sonntag).
- B-5: Bereits gelaufene Minuten der laufenden Woche werden angerechnet. Die Grenze liegt bei Basis × 1,05
  (`weeklyEnvelopeReviewRatio`) je Kalenderwoche.
- Taper-Wochen werden tagesgenau anteilig budgetiert (F6).
- **Folge:** Der Plan liegt nie mehr als 5 % über der gespeicherten Basis. Steigt die Basis nicht, steigt auch der
  Plan nicht.

### 2.4 Warum Anfänger nicht in eine höhere Stufe aufsteigen
Für B-5K gilt: Basis 70 min, längster Lauf 30 min, 4 km, Pace 7:30 min/km.

| # | Sperre | Ort | Simulation |
|---|---|---|---|
| 1 | Stufe I erhält keine Progression (`canGrow` nur für E/X) | `adapt.ts:80` | Der Plan bleibt dauerhaft bei 25 min locker und 30 min langem Lauf. |
| 2 | Der Wochenplan ist an die gespeicherte Basis gebunden (B-5: 70 × 1,05 = 73,5). Die dritte Einheit fällt weg (25 + 25 + 30 = 80 > 73,5). | `planner.ts` (B-5-Prüfung) | Plan 55 min pro Woche, also unter der E-Schwelle von 75 |
| 3 | Persönliche Grenze für den langen Lauf: `d30` × 1,10 = 33 min bzw. `l30` × 1,10 = 4,4 km. Die nächste W07-Variante hat 35 min (5-min-Raster). | `longRunCaps`, `library.ts` W07 | Der lange Lauf bleibt bei 30 min, unter der E-Schwelle von 35. Das gilt auch mit Anfängerprogression. |
| 4 | Die Basis ist fixiert. Eine Neuplanung leitet sie aus den dokumentierten Läufen ab, also aus dem I-Plan. | `plan.scientific.basis` | Eine Neuplanung ergäbe wieder I/55/30. |

Die Sperren hängen zusammen: Die Basis steigt nur, wenn mehr gelaufen wird als geplant. Der Plan lässt aber nicht mehr
zu als die Basis. **Eine Anfängerprogression muss diesen Zirkel gezielt und begrenzt öffnen** (§4).

### 2.5 Wiederverwendbare Regeln und Schutzmechanismen [B]
- `assessBasis`, `weekBlocks`, `consistencyHint`, Unterscheidung bestätigte Pause / fehlende Daten, R-Pfad (AD-13).
- `progressAfterToleratedOccurrences` = 2, Toleranzfenster 28 Tage, Toleranzdefinition
  (RPE ≤ 8, Erholung normal/frisch, kein Schmerz).
- B-4: verbrauchte Evidenz zählt nie erneut. B-2: Belastungsschutz und Reduktion.
- Deload alle 4 Ladewochen; Taper unverändert (E-9/E-10).
- Vorschau und Bestätigung: Revision mit `before`/`after`, Vorschau-TTL 30 min, kein Auto-Apply.
- `phaseCalendar` mit Mindestfenstern (`phaseWindows.min`).
- Paket 1:
  - `goalCapacity` mit den Schwellen HM 90/150 und M 120/210 [P, SW-30];
  - `planLongRun` mit Rückführung von Revisionen auf den Planwert (Codex-P2-Fix);
  - `shortHistory` mit den Klassen D/S/A.

### 2.6 Einzelanpassungen und dauerhafte Basis heute
- Paket 1 trennt beides in der **Anzeige**: Einheiten aus Revisionen werden auf die ersetzte Einheit zurückgeführt.
- Die **Basisbewertung** (`assessBasis`) trennt nicht. `d30Minutes` ist das Maximum der letzten 30 Tage. Nach einem
  bestätigten Einzelschritt (M-4:20: 105 → einmal 110 min) ergäbe eine Neuplanung 110 als Referenz und damit eine höhere
  persönliche Grenze. In der Simulation dokumentiert: «Doku d30 110», Referenz nach Vorschlag 105.

---

## 3. Dynamische Trainingsbasis (`basis_rebasing`)

### 3.1 Prüfpunkt
- Die Prüfung findet **nach jeweils 4 vollständigen Kalenderwochen** seit Planstart bzw. seit der letzten bestätigten
  Prüfung statt, frühestens am Montag danach [P, SW]. Das passt zum 4-Wochen-Rhythmus aus Deload und Beobachtungsfenster
  [B].
- Keine Prüfung in Taper- und Rennwochen.
- Eine Prüfung ist ein **Vorschlag**. Ergibt sie eine Änderung, zeigt Coach Peki eine Vorschau mit:
  - alter und neuer Basis;
  - alter und neuer Stufe;
  - den betroffenen künftigen Wochen;
  - dem Hinweis, dass die Vergangenheit unverändert bleibt.

  Erst eine **Bestätigung** erzeugt eine Revision mit neuer `basis`. Ohne Bestätigung bleibt alles wie bisher [B].

### 3.2 Datenbasis
- Grundlage sind die 4 Kalenderwochen von `assessBasis` (W28) mit tatsächlicher Dauer und Distanz [B].
- **Vollständig** heisst: alle 4 Blöcke beobachtet und `kmComplete`. Unvollständige Wochen erlauben **keine
  Erhöhung**. Sie erlauben nur Senkungen, und diese gehen über die bestehenden Schutzpfade [S].
- Ohne Regelmässigkeit (`consistencyHint` nicht erfüllt) gibt es keine Erhöhung und keinen Stufenaufstieg [B-Schwelle].
- Verträglichkeit: Im Fenster darf keine B-2-Reduktion aktiv sein, und es darf kein Schmerz-Feedback vorliegen. Sonst
  gibt es keine Erhöhung [S].

### 3.3 Erhöhung
- Als neue Wochenbasis kommt der **Median der dokumentierten 4 Wochen** in Frage [B-Methode]. Die Erhöhung beträgt
  höchstens **+10 % pro Prüfung** [P, SW-P2-02]. Geplante Werte zählen nie.
- Die **Long-Run-Referenz** ist die längste Dauer, die im Fenster **mindestens 2× toleriert** erreicht wurde, statt des
  Maximums [S/P, SW-P2-03]. Es gibt also keine künstliche Erhöhung durch einzelne verlängerte Läufe.
- **Bestätigte Einzelschritte** (`LONG_RUN_STEP_CANDIDATE`) zählen für jeden Basiswert mit ihrem **Planwert**. Die
  Rückführung erfolgt über die Revisionen, wie beim Paket-1-Fix [B-Mechanismus]. Damit wird keine von B-4 verbrauchte
  Evidenz doppelt verwertet.
- Eine erhöhte Basis **löst keine Belastungssteigerung automatisch aus**. Sie wirkt erst nach der Bestätigung, und dann
  nur auf künftige Wochen. Bei Läufern, die dem Plan folgen, ist eine Erhöhung ohnehin selten (Kurzfassung, Punkt 3).

### 3.4 Senkung, Rückgang und Unterbrechung
- **Rückgang** liegt vor, wenn der dokumentierte Median unter **90 % der geplanten Minuten derselben Wochen** fällt
  [P, SW-P2-04]. Massstab ist also die Abweichung vom Plan, nicht die gespeicherte Basis. Ein I-Plan plant absichtlich
  weniger als die Basis. Ohne diese Regel würde die erste Simulation jeden Anfänger fälschlich «senken».
- **Untergrenze:** höchstens −20 % pro Prüfung, ausser bei R oder B-2 [S, SW-P2-04]. Begründung DEC-10K: Ohne Untergrenze
  fällt die Basis in einer Prüfung von 97 auf 27 min, und der Plan schrumpft weiter.
- **Hysterese:** Ein Abstieg (X → E, E → I) erfolgt nur bei Rückgang gegenüber dem Plan oder über R, nie allein durch
  Deload- oder Taper-Wochen im Fenster [P, SW-P2-05]. Begründung BRK-HM: Ohne Hysterese pendelt die Stufe E → I → E.
- **Unterbrechung:** Der bestehende R-Pfad greift (AD-13) [B]. Befund: Nach 3 Wochen Pause erzeugt die heutige Logik
  einen I-Plan mit 55 min pro Woche und 30 min langem Lauf. Mit Paket-2-Regeln dauert es 13 Wochen bis E/91 min, vor der
  Pause lag die Basis bei 205 min.
  - Offene Entscheidung: Soll die dokumentierte Basis **vor** der Pause als Obergrenze für einen schnelleren Wiedereinstieg
    dienen (Stufen 50 → 75 → 100 %, jede bestätigt)? [MED/SW-P2-06]
  - Ohne Entscheidung bleibt der konservative Weg.
- **Selbstangaben:** Bei der ersten vollständigen Prüfung ersetzt die dokumentierte Basis die Selbstangabe, in beide
  Richtungen; eine Erhöhung höchstens um +10 % [B: Grundsatz E-1 «unbestätigt ≠ dokumentiert»]. S-HM: 240 → 200 min.
  Die Stufe X bleibt, weil 95 min langer Lauf dokumentiert sind.

### 3.5 Erfahrene Läufer mit kurzer App-Historie
- Start in Klasse S (Paket 1) mit Stufe aus der Selbstangabe [B]. Es gibt keine Progression und keine Zielzeit, solange
  keine Klasse D vorliegt [B, E-1].
- Die erste vollständige Prüfung nach 4 Wochen ersetzt die Selbstangabe (§3.4). Bei Widerspruch zwischen Angabe und Daten
  gilt der niedrigere Wert [B-Widerspruchsregel].

---

## 4. Anfängerentwicklung (`beginner_plan`)

### 4.1 Ziel
Stufe I ist ein Startpunkt, kein Dauerzustand (E-3). Der Weg nach E läuft ausschliesslich über **dokumentierte**
Entwicklung und die bestehende E-Schwelle 75/35 [B/P]. Es gibt keine pauschale Hochstufung nach Wochenzahl.

### 4.2 Vorgeschlagene I-Progression [P, SW-P2-07]
Jeweils **ein** Schritt nach 2 Ladewochen mit tolerierter Ausführung derselben Dosis [B: 2 tolerierte Ausführungen].
Die Achsen wechseln sich ab:

| Achse | Stufen | Grenze |
|---|---|---|
| Lockere Einheit | W02 → W03 → W04 20 → 25 → 30 min | `easyMinutesRange` I 15–30 [B] |
| Häufigkeit | 2 → 3 Einheiten (dritte Einheit beginnt mit 20 min) | `MAX_RUNS` I = 3 [B], nicht an Folgetagen |
| Langer Lauf | + min(5 min, 10 % der aktuellen Dauer) | I-Absolutgrenze [B], km-Grenze [B], persönlich 1,10 × Referenz [B]. Einzellauf-Spikes über +10 % sind riskant [E, Q6]. |

Dazu gelten:
- Kein Schritt in Deload-, Taper- und Rennwochen [B]. Jeder Schritt wird bestätigt [B-Muster]. B-2 kann jederzeit
  reduzieren [B].
- Novizen haben ein höheres Verletzungsrisiko pro Stunde [E, Q10]. Deshalb gibt es nur eine Achse pro Schritt und
  keine Qualitätseinheiten auf Stufe I [S].

### 4.3 Erreichen die I-Grenzen die E-Voraussetzungen überhaupt?
Ja, rechnerisch:
- Die I-Absolutgrenzen liegen bei 45/6 km (5k), 50/7 km (10k) und 60/8 km (HM/M). Sie liegen alle über 35 min.
- 3 × 30 + 35 = 95 min pro Woche liegt über 75 min.

Dafür sind drei Entscheidungen nötig:
1. **Ausnahme vom Wochen-Envelope für I** [SW-P2-08]: Bestätigte I-Schritte dürfen die gespeicherte Basis × 1,05
   überschreiten. Es bleibt bei den I-Einheitengrenzen, höchstens 3 Einheiten. Ohne diese Ausnahme bleibt der Plan bei
   ≤ 73 min (Sperre 2).
2. **Feineres Long-Run-Raster** für W07, z. B. 1-min-Schritte oder Zwischenvarianten 33/36/39 [SW-P2-09]. Mit dem
   heutigen 5-min-Raster gilt: 30 → 35 > 33 (Sperre 3), und E wird nie erreicht.
3. **Neubewertung nach §3**: Erst die Prüfung hebt `d30`/`l30` auf den 2× erreichten Wert. Dadurch steigt die persönliche
   Grenze schrittweise: 30 → 33 → 36.

Simulation B-5K und B-M:

| Variante | Woche 4 (25.01.) | Woche 8 (22.02.) | später |
|---|---|---|---|
| heute | I · 55/30 | I · 55/30 | I · 55/30 bis zum Taper |
| Paket 2, 5-min-Raster | I · 90/30 | I · 90/30 | blockiert: 30 → 35 > 33 |
| Paket 2, 1-min-Raster | I · 93/33 | **E · 95/35** (95 dokumentiert; die +10 %-Grenze würde den Basiswert auf 80 kappen, in der Simulation nicht eingespeist) | E · 95/35 flach |

### 4.4 Stufe E → X
Es gibt keine neue Regel. X verlangt weiter 12 konsistente Wochen und einen dokumentierten langen Lauf ≥ 90 min [B]. Der
lange Lauf wächst auf E erst mit der kumulativen Progression aus Paket 3. Deshalb ist der Weg E → X erst mit Paket 3
erreichbar, ausser der Läufer läuft dokumentiert mehr als geplant.

---

## 5. Aufbauplan und Übergang zum Rennplan (`build_up_plan`)

- **Auslöser:** Die Kapazitätsprüfung aus Paket 1 ergibt «Noch nicht ausreichend» (HM/M) [B: E-2/E-4].
- **Inhalt:** der Plan der aktuellen Stufe ohne rennspezifische Qualität (W18–W21). Wettkampfziel und Renndatum bleiben
  erhalten und sichtbar. Deload und Taper bleiben unverändert [B, E-4].
- **Neubewertung:** an jedem Prüfpunkt (§3.1) zusammen mit der Basis.
- **Übergang zum Rennplan** nur, wenn beides zutrifft:
  1. Die Kapazität ist «Ausreichend» oder «Erreichbar».
  2. Bis zum Taper bleiben mindestens die Mindestfenster für Aufbau und spezifische Phase aus `phaseWindows.min` [B].

| Distanz | Mindestens verbleibende Wochen |
|---|---|
| 5k | 4 |
| 10k | 5 |
| HM | 7 |
| M | 9 |

  Dann zeigt Coach Peki eine Vorschau (geänderte Wochen, neue Qualitätseinheiten, unveränderte Vergangenheit). Der
  Wechsel erfolgt erst nach Bestätigung [B].
- **Kein erzwungener Übergang:** Ist das Zeitfenster zu kurz, bleibt der Aufbauplan bestehen. Das Rennen bleibt als
  Teilnahme mit ehrlichem Hinweis stehen; es gibt keine Verschärfung und keine Verdichtung (`phaseCalendar`: «keine
  Kompression») [B].
- **Rückwechsel** nur aus Sicherheitsgründen (B-2) [B]. Es wird kein Etikett wie «unzureichend vorbereitet» gespeichert
  [B, E-4].
- **Simulation:**
  - B-M (Marathon im Oktober 2027): bleibt «Noch nicht ausreichend» auch nach dem Aufstieg auf E (95/35). Das
    Übergangsfenster ist ab dem Prüfpunkt 09.08. (T-7 Wochen, Minimum 9) geschlossen.
  - HM-2h und M-4:20 bleiben «Künftig möglich». Ihr Wochenwert reicht (190 ≥ 150 bzw. 240 ≥ 210), der lange Lauf nicht
    (80 < 90 bzw. 105 < 120).
  - Ab T-4/5 Wochen meldet Paket 1 bei allen drei «Noch nicht ausreichend», weil die Schwelle bis zum Taper rechnerisch
    nicht mehr erreichbar ist.

  Alle Zielbereitschaften brauchen Paket 3.

---

## 6. Simulationsergebnisse

Annahmen:
- Der Läufer führt jede geplante Einheit aus und verträgt sie.
- Jede Vorschau wird bestätigt.
- Prüfpunkte liegen alle 4 Kalenderwochen ab dem 28.12.2026.
- «Doku» bezeichnet die Bewertung der echten Engine (`assessBasis`) aus den dokumentierten Läufen.

| Profil | Start (Stufe · Basis · langer Lauf) | Neubewertungen (Paket 2, 1-min-Raster) | Voraussetzung für einen Stufenwechsel | Ablehnungsgründe | Wirkung auf die Planung | Erst mit Paket 3 |
|---|---|---|---|---|---|---|
| **B-5K** Anfänger, 5k | I · 70 · 30 | 25.01. Erhöhung auf 73 (I); **22.02. E** (95/35) | dokumentiert Woche ≥ 75, 2× ≥ 35 min, regelmässig, vollständig | 25.01.: Woche 73 < 75, langer Lauf 30 < 35; 5-min-Raster: blockiert bei 30 → 35 > 33 | Plan 55/30 → 93/33 → 95/35; danach flach | Wachstum über 95/35 hinaus, Qualitätsprogression |
| **B-M** Anfänger, M | I · 70 · 30 | wie B-5K: **E ab 22.02.** | wie B-5K | Kapazität bleibt «Noch nicht ausreichend» (120/210) | Aufbauplan, kein Übergang; Fenster ab 09.08. geschlossen | kumulativer langer Lauf, Steigerung des Wochenumfangs |
| **S-HM** erfahren, kurze Historie | X · 240 (Selbstangabe) · 95 | 25.01. Selbstangabe ersetzt: 240 → **200** | – (X bleibt: 95 min dokumentiert) | – | künftige Wochen kleiner, wahrheitsgemäss | – |
| **R-10K** regelmässig | E · 135 · 60 | alle Prüfungen «unverändert» | – | Dokumentiert entspricht geplant, kein Grund | keine | Wachstum (Woche, langer Lauf) |
| **HM-2h** | E · 205 · 80 | «unverändert» | X: 12 Wochen und 90 min langer Lauf | langer Lauf 80 < 90 | keine; Kapazität «Künftig möglich» | 80 → 90 min (Paket 3) |
| **M-4:20** | E · 245 · 105 | «unverändert»; Einzelschritt 110 **nicht** gewertet (Doku 110, Referenz 105) | – | Einzellauf ist keine Basis (2×-Regel) | keine | 105 → 120 min (Paket 3) |
| **BRK-HM** 3 Wochen Pause | E · 205 · 80 | 22.02. Senkung auf I (55/30); 17.05. **E** (91/36) | Wiederaufbau über die I-Progression | 22.02.: Wochen unvollständig, Regelmässigkeit fehlt | 13 Wochen bis E/91, vor der Pause 205 | schnellerer Wiedereinstieg: SW-P2-06 (keine Paket-3-Frage) |
| **DEC-10K** stagnierend (3 × 30 min, kein langer Lauf) | E · 135 · 60 | 25.01. Senkung auf 97; 22.02. Senkung auf I | – | Rückgang: dokumentiert < 90 % des Plans; langer Lauf fehlt | ohne Untergrenze Spirale 97 → 27 → Plan 25 min (§3.4) | – |

Heutiges Verhalten ohne Paket 2, zum Vergleich:
- Alle Pläne bleiben auf der Startbasis.
- DEC-10K behält den Plan 135/60, obwohl seit Woche 3 nur 57–60 min dokumentiert sind.
- BRK-HM behält nach der Pause den Plan 190/80. In der echten App würden AD-13 und B-2 die nächsten Tage dämpfen; das ist
  hier nicht simuliert.

---

## 7. Offene Fach- und Medizinentscheidungen

| ID | Frage | Vorschlag | Art |
|---|---|---|---|
| SW-P2-01 | Rhythmus der Prüfpunkte | alle 4 vollständigen Kalenderwochen bzw. nach Deload; nicht im Taper | [P] |
| SW-P2-02 | Obergrenze der Erhöhung je Prüfung | +10 % der Wochenbasis | [P] |
| SW-P2-03 | Long-Run-Referenz | längste Dauer, die ≥ 2× toleriert erreicht wurde; Einzelschritte mit Planwert | [S/P] |
| SW-P2-04 | Rückgang und Untergrenze | Median < 90 % der geplanten Minuten; höchstens −20 % je Prüfung, ausser R/B-2 | [P/S] |
| SW-P2-05 | Hysterese der Stufe | Abstieg nur bei Rückgang gegenüber dem Plan oder R | [P] |
| SW-P2-06 | Wiedereinstieg nach Pause | frühere dokumentierte Basis als Obergrenze; bestätigte Stufen 50/75/100 % | MED/SW |
| SW-P2-07 | Anfängerprogression | eine Achse je 2 Ladewochen; locker → Häufigkeit → langer Lauf + min(5 min, 10 %) | [P]; Q6/Q10 |
| SW-P2-08 | Envelope-Ausnahme für I | bestätigte I-Schritte über Basis × 1,05 hinaus, innerhalb der I-Einheitengrenzen | [P] |
| SW-P2-09 | Long-Run-Raster | 1-min-Schritte oder Zwischenvarianten für W07 (auch Paket-3-Thema) | SW |
| SW-P2-10 | Übergangsfenster Aufbau → Rennen | Mindestfenster Aufbau + spezifische Phase aus `phaseWindows.min` | [B/P] |
| MED-19 | Wortlaut | Vorschau-, Aufstiegs-, Rückgangs- und Aufbauplan-Texte | MED |
| SW-30, SW-04 | aus Paket 1 | Kapazitätsschwellen; I-Grenzen bleiben | – |

Bestehende Sicherheitsgrenzen werden **nicht** gelockert:
- I-Absolutgrenzen, km-Grenze, persönlicher Faktor 1,10, Einzellauf-Review > 1,10;
- B-2, B-4, Deload und Taper.

SW-P2-08 und SW-P2-09 ändern keine Grenze. Sie öffnen nur den Weg **innerhalb** der Grenzen.

---

## 8. Abgrenzung

| Thema | Paket |
|---|---|
| Kumulative Long-Run-Progression | 3 |
| Automatische oder geplante Steigerung des Wochenumfangs für E/X | 3 |
| Neue Regeln zur Trainingshäufigkeit, ausser der dritten I-Einheit innerhalb von `MAX_RUNS` | 3 |
| Neue Pace-Modelle | 4 |
| Wettkampfspezifische Qualitätsprogression | 4 |

## 9. Grenzen der Simulation

- Die Paket-2-Regeln (I-Progression, Prüfung, Hysterese, Untergrenze) existieren nur im Skript. Neuplanungen nutzen den
  echten Planer, der die Basis selbst aus den dokumentierten Läufen ableitet.
- Die +10 %-Grenze und die −20 %-Untergrenze werden deshalb nur ausgewiesen und nicht in die Neuplanung eingespeist.
  Hält die Hysterese eine Stufe, die die Neuplanung anders bewertet, ist das in den Rohdaten als `levelNote` vermerkt.
- Idealisierte Läufer: Ausführung genau nach Plan, immer verträglich, jede Vorschau bestätigt. Tagesgenaue Anpassung
  (`adapt`, B-2, AD-13) wird nicht durchgespielt.
- Die dritte I-Einheit wird im Skript auf einen freien, nicht benachbarten Trainingstag gelegt. Die spätere
  Implementierung muss das im Planer lösen.
- Startdatum 23.12.2026, deterministisch. Lauf mit
  `node --experimental-strip-types --no-warnings docs/scientific-training/repro-package2/package2-sim.mjs`.
