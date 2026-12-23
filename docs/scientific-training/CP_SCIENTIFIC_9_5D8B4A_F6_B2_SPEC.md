# Coach Peki – Phase 9.5d.8b.4a: Technische Spezifikation F6 (Taper-Kalender) und B-2 (keine Steigerung in Entlastung und Taper)

> **Status:** reine Spezifikation zur Prüfung (Codex-reviewbar).
> - Keine Implementierung, keine produktive Codeänderung, kein Implementierungs-PR.
> - Keine neuen Trainingsparameter, keine Änderung der Engine-Version 2.0.0.
> - Keine Freigabe von SW- oder MED-Entscheidungen, keine Aktivierung von Bausteinen, keine Migration, kein Pilot.
> - Basis: unveränderter `main` = `9e7d2df46844b1a09a067b622f70ff4a8becead3`. Alle Zeilenangaben beziehen sich auf
>   diesen Stand.
> - Reproduzierbare Belege:
>   - [`repro-9-5d8b3/`](repro-9-5d8b3/) (echte Engine, F6-Kalender);
>   - [`repro-9-5d8b4a/progression-diagnostics.mjs`](repro-9-5d8b4a/progression-diagnostics.mjs) (echte Engine,
>     wiederholte Plan-Checks);
>   - [`repro-9-5d8b4a/taper-variant-model.mjs`](repro-9-5d8b4a/taper-variant-model.mjs) (analytisches
>     Faktormodell, **kein** Engine-Ergebnis).
>
> Diese Spezifikation ersetzt §3.4 des
> [Korrekturdokuments](CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md#34-technische-korrekturspezifikation-für-einen-späteren-separaten-pr)
> als technische Vorlage.

---

## 0. Kurzfassung

| Thema | Ergebnis |
|---|---|
| **F6 – Ursache** | Es gibt **zwei** Ursachen, nicht nur die Datumszuordnung. (1) **Datumszuordnung:** Der Taperfaktor gilt für ganze Montag–Sonntag-Wochen. Dadurch beginnt die Reduktion bis zu 6 Tage zu früh, und beim Marathon fehlt die letzte Reduktion in den letzten 7 Tagen. (2) **Budgetverdichtung:** Das Wochenbudget `weeklyBase × Faktor` wird nicht auf die Tage einer angebrochenen Rennwoche umgerechnet. Die Rennwoche erhält das volle reduzierte Wochenbudget, verteilt auf wenige Tage. |
| **F6 – Empfehlung** | **Variante C**: tagesgenaue Zuordnung der bestehenden Faktoren, Wochenbudget anteilig nach Tagen, plus harte Obergrenze für die Summe der Taperphase. Das ist **nicht freigegeben**; nötig sind die Entscheidungen E-1 und E-2. |
| **B-2 – Befund** | Plan-Checks schlagen in Entlastungs- und Taperwochen Long-Run-Schritte **und** Qualitätsprogressionen vor. Bei täglichen Checks stapeln sich die Schritte bis zur vollständigen Aufhebung der Reduktion (HM-3: 115 min in einer Entlastungswoche bei Planmaximum 110). |
| **B-2 – Empfehlung** | Doppelte serverseitige Sperre: ein Wachstumsfilter in `adapt.ts` **und** eine relative Prüfung in `validateScientificRevision`. Reduktionen, Sicherheitsanpassungen und Undo bleiben möglich. Bestehende bestätigte Anpassungen werden nicht geändert. |
| **Matrix** | 760 deterministische Fälle in 6 Gruppen; exakte Kriterien ohne Prozenttoleranz (§5). |
| **B-3** | Getrennte Untersuchung (§7). Nicht Teil dieses Fixes. |
| **GO/NO-GO** | **GO** für einen separaten Implementierungs-PR (B-2 zuerst, dann F6), **sobald** der PO E-1 bis E-4 entschieden hat. **NO-GO** für jeden Scientific-Pilot bis zur Umsetzung und zum unabhängigen Review (§10). |

---

## 1. Ist-Analyse F6 (Code, `main` 9e7d2df)

### 1.1 Beteiligte Stellen

| Stelle | Datei:Zeile | Verhalten heute |
|---|---|---|
| Taperparameter | `config.ts:87–89` | `5k {7, [0.3]}`, `10k {7, [0.35]}`, `hm {10, [0.4]}`, `m {17, [0.275, 0.5]}` – **bleiben unverändert und nicht freigegeben** (SW-12) |
| Phasenkalender | `planner.ts:55–85` (`phaseCalendar`) | `taperFrom = Rennen − taperDays`; die Phase `taper` ist **tagesgenau** gespeichert (`plan.scientific.phases`) |
| Wochenschleife | `planner.ts:284–292` | Montag–Sonntag-Wochen von `pekiMondayOf(firstDay)` bis zur Rennwoche; `days` = Tage der Woche im Intervall [firstDay, Rennen] |
| Taperwoche | `planner.ts:290` | `taperWeek = days.some(phase = taper) \|\| weekPhase = race` → **ein** Tapertag macht die ganze Woche zur Taperwoche |
| Taperfaktor | `planner.ts:296–301` | `factor = 1 − (letzte Woche ? reductions[last] : reductions[0])`; letzte Woche = Rennwoche oder `Montag + 7 > Rennen` |
| Entlastung | `planner.ts:291–294` | nur in Belastungswochen; jede 4. Belastungswoche, Faktor 0,8; Taperwochen zählen nicht als Belastungswoche |
| Long Run | `planner.ts:144–149`, `317–319` | `target = min(Deckel, D30) × factor` (flach); Faktor nur in Taper- oder Entlastungswochen |
| Wochenbudget | `planner.ts:372` | `target = weeklyBase × factor`, **unabhängig von der Zahl der Tage** in der Woche |
| Wochenhülle | `planner.ts:407–425` | kürzt Wochen über `weeklyBase × 1,05` (ebenfalls nicht anteilig) |
| Plan-Check | `adapt.ts:120–171` | kein Phasen- oder Entlastungsfilter für Wachstum (→ B-2) |
| Servervalidierung | `revision.ts:244–284`, `287–323` | strukturell + Invarianten (harte Tage, Qualitätsfrequenz, Dosis, Long-Run-Deckel); **keine** Phasenprüfung |

### 1.2 Drei Ebenen getrennt betrachtet

| Ebene | Frage | Heute (Beleg) |
|---|---|---|
| **Datumszuordnung** | Welchem Kalendertag wird welcher Faktor zugeordnet? | Wochenweise. Reduktion beginnt bis zu 6 Tage vor `taperFrom`. Marathon: letzte Reduktion nur in der Rennwoche (Rennen am Montag: nie). Faktormodell: `taper-variant-model-results.json`, Spalte `f200`. |
| **Tatsächliche Belastung** | Welche Minuten fallen in die letzten 7 bzw. 8–14 Tage? | Durch die Budgetverdichtung deutlich weniger Reduktion als spezifiziert. Echte Engine (`repro-9-5d8b3/results.json` → `taper`): 5–51 % statt 30/35/40/50 % (Tabelle 1.3). |
| **Wissenschaftliche Angemessenheit** | Sind 7/7/10/17 Tage und die Reduktionen richtig? | **Nicht Gegenstand dieser Spezifikation.** Offen unter SW-12; Parameter bleiben unverändert. |

### 1.3 Tatsächliche Reduktion in den letzten 7 Tagen (echte Engine 2.0.0, aus `results.json`)

| Ziel (spezifiziert) | Mo | Di | Mi | Do | Fr | Sa | So |
|---|---|---|---|---|---|---|---|
| 5 km (30 %) | 26 | 9 | 9 | 6 | 6 | 5 | 20 |
| 10 km (35 %) | 31 | 11 | 11 | 8 | 8 | 13 | 28 |
| HM (40 %) | 40 | 27 | 27 | 12 | 15 | 17 | 40 |
| M (50 %) | 28 | 15 | 15 | 8 | 8 | 26 | 51 |

Die **reine Datumszuordnung** von 2.0.0 ergäbe für 5 km, 10 km und HM bereits die spezifizierte Reduktion in den
letzten 7 Tagen (Faktormodell, Spalte `f200`: 30/35/40 % an allen Wochentagen). Die Lücke zur echten Engine entsteht
durch die **Budgetverdichtung** in der angebrochenen Rennwoche. Beispiel 5 km, Rennen am Samstag:
- Die Rennwoche Mo–Fr erhält `weeklyBase × 0,7`, verteilt auf 5 Tage.
- Pro Tag sind das 98 % der Basis statt 70 %.

Folgerung: Ein Fix nur der Datumszuordnung würde F6 bei 5 km, 10 km und HM **nicht** beheben. Das Wochenbudget muss
anteilig nach Tagen berechnet werden.

### 1.4 Weitere Wechselwirkungen

- **Entlastung direkt vor dem Taper:** 10 km (alle Wochentage) und HM (Do–So) laut `results.json`. Ursache: Die
  Zählung `loadingWeeks % 4` läuft unabhängig vom Taperbeginn. Ob das gewollt ist, ist eine Fachfrage (K-7/SW-10). Der
  Fix ändert die Zählung **nicht** (§2.3, Regel F-5).
- **Sicherheitsreduktionen** (`reduced` → W04 20 min, `hold`/`stop`) wirken pro Tag nach der Budgetberechnung und
  bleiben unberührt.
- **Plan-Checks / bestätigte Anpassungen:** Sie arbeiten auf gespeicherten Einheiten. Ein Planer-Fix wirkt nur auf
  **neu erzeugte** Pläne (Erstellung, Upgrade, Neuerstellung) und ändert gespeicherte Pläne nicht (§8).
- **Angebrochene erste Planwoche (Beobachtung B-5, ausserhalb des Umfangs):** Auch die erste Woche erhält das volle
  Wochenbudget auf weniger Tage. Beispiel M-1: 75 min an 4 Tagen, gleich viel wie eine volle Woche. Die verfügbaren
  Trainingstage begrenzen den Effekt. B-5 wird **nicht** mit F6 geändert; Ergebnisse ausserhalb von Taper- und
  Übergangswochen bleiben unverändert (Kriterium K-U, §5.3).

---

## 2. F6 – Varianten

### 2.1 Definitionen (nur bestehende Parameter)

Sei `k` = Tage bis zum Rennen (Rennen − 1 → k = 1), `T` = `taper.days`, `r` = `taper.reductions`.

- **Tagesfaktor (spezifiziert):**
  - für k ≤ T: `f(k) = 1 − r[letzte]`, wenn `r` nur einen Wert hat oder k ≤ 7;
  - sonst `f(k) = 1 − r[0]` (nur Marathon: k = 8 … 17);
  - für k > T: `f(k) = 1`, sofern die Woche keine Entlastungswoche ist.
- **Anteiliges Tagesbudget:** `weeklyBase / 7 × f(k)` je Kalendertag vor dem Rennen. Das Wochenbudget einer Woche ist
  die Summe über ihre Tage.

| Variante | Regel |
|---|---|
| **A** | tagesgenaue Zuordnung von `f(k)` und anteiliges Wochenbudget; Long-Run-Faktor = `f(k)` des Long-Run-Tags |
| **B** | A, aber je Tag höchstens der 2.0.0-Wert: `min(2.0.0, A)` (Minimum-Faktor-Regel; nur befristete Übergangsregel) |
| **C** | A, plus harte Obergrenze: Die geplanten Minuten der Taperphase [Rennen − T, Rennen − 1] überschreiten nie die Summe der anteiligen Tagesbudgets. Rundung auf Vorlagen-Varianten nur nach unten. Die Obergrenze gilt auch für Plan-Check-Vorschauen (über B-2). |

### 2.2 Vergleich

Die Faktorwerte stammen aus dem analytischen Modell (`taper-variant-model-results.json`, Lastwerte in Prozent einer
Basiswoche). Sie zeigen die **Datumszuordnung**. Die tatsächlichen Minuten muss der Implementierungs-PR mit der echten
Engine messen (§5).

| Kriterium | A | B | C |
|---|---|---|---|
| **Belastung gegenüber 2.0.0** | Tage, die 2.0.0 zu früh reduziert, kehren auf Basisniveau zurück: im Fenster [−28, −1] bis +25,7 % (5 km So), +30 % (10 km So), +34,3 % (HM Mi), +8,6 % (M So) einer Basiswoche. Pro Tag bis +30/+35/+40/+27,5 % eines Basistags. Dafür fällt die Verdichtung in der Rennwoche weg, die Last in den letzten Tagen sinkt deutlich. Netto nur mit der Engine messbar. | nie über 2.0.0 (pro Tag) | wie A in der Datumszuordnung; zusätzlich ist die Summe der Taperphase hart begrenzt, auch bei Rundung und Anpassungen |
| **Dauer der Reduktion** | exakt T Tage (7/7/10/17) | länger: bis 13 (5 km), 13 (10 km), 16 (HM), 23 (M) Tage | exakt T Tage |
| **Überreduktion** (Tage unter dem spezifizierten Faktor) | 0 | bis 6 Tage | 0 |
| **Einzeleinheiten** | Long Run am Tag k erhält `f(k)`; in der Übergangswoche kann der Long Run vor dem Taper auf Basisdauer liegen | Long Run nie länger als 2.0.0 | wie A; Rundung nach unten |
| **Wochenbudget** | anteilig nach Tagen (behebt die Verdichtung) | anteilig, zusätzlich je Tag ≤ 2.0.0 | anteilig + Phasensumme hart begrenzt |
| **Rückwärtskompatibilität** | gespeicherte Pläne unverändert; neue Pläne weichen in Taper- und Übergangswochen von 2.0.0 ab | dito; geringste Abweichung nach oben | dito |
| **Benötigte Entscheidungen** | E-1, E-2 | E-1; zusätzlich SW: Ist ein längerer/stärkerer Taper als spezifiziert vertretbar? | E-1, E-2 |

### 2.3 Gemeinsame Regeln (für jede Variante)

- **F-1:** Keine neuen Parameter. Gelesen werden nur `H.taper`, `H.deloadReduction`, `H.deloadEveryLoadingWeeks` und
  `H.weeklyEnvelopeReviewRatio`.
- **F-2:** Der Tagesfaktor wird aus `plan.scientific.phases` (Taperbeginn tagesgenau) und dem Eventdatum berechnet.
  Für Datumsarithmetik ausschliesslich `pekiAddDays`/`pekiMondayOf` verwenden: Kalendertage in Europe/Zurich, keine
  168-h-Fenster. Das ist DST-sicher, weil reine Datumsstrings verwendet werden.
- **F-3:** Die Wochenhülle (`× 1,05`) wird auf das **anteilige** Budget der Woche angewendet, nur in Taper- und
  Übergangswochen.
- **F-4:** Am Renntag und danach gibt es keine Trainingseinheit (unverändert).
- **F-5:** Die Zählung der Belastungs- und Entlastungswochen bleibt **identisch** zu 2.0.0. Die Woche gilt weiter als
  Taperwoche für die Zählung, damit sich Entlastungswochen im übrigen Plan nicht verschieben (Kriterium K-U).
- **F-6:** Tage der Übergangswoche (vor `taperFrom`) erhalten den Faktor 1. Bei Variante B gilt der
  2.0.0-Faktor. Ob diese Tage stattdessen reduziert bleiben sollen, ist Entscheidung E-2.
- **F-7:** Ein Long Run in einer Taperwoche bleibt Long Run (`W21` ausgenommen); seine Dauer folgt `f(k)` seines
  Tages. Die Long-Run-Deckel gelten unverändert.
- **F-8:** Qualität im Taper bleibt `TAPER_PROTECT` (Startvariante, `planner.ts:126–132`).

### 2.4 Empfehlung (nicht freigegeben)

**Variante C.**

Begründung:
- C wendet die bestehenden Parameter korrekt relativ zum Wettkampftag an: Datumszuordnung **und** Budget.
- C vermeidet die Überreduktion von B.
- C begrenzt die Taperphase explizit. Damit können weder Rundung noch Plan-Checks die spezifizierte Taperlast
  überschreiten.

Risiken von C:
- An den Tagen, die 2.0.0 zu früh reduziert hat, kann die Last gegenüber 2.0.0 **steigen** (Rückkehr auf
  Basisniveau). Das ist keine Progression über die Basis hinaus. Es ist trotzdem eine Laständerung gegenüber dem
  heutigen Verhalten und braucht E-1.
- Gilt E-1 als «kein Tag über 2.0.0», ist **B** als **befristete Übergangsregel** zu wählen. Die Folgen sind dann
  ausdrücklich zu akzeptieren: längerer und stärkerer Taper, bis 6 Tage Überreduktion.

---

## 3. Betroffene Dateien (späterer Implementierungs-PR)

| Datei | Änderung (geplant) |
|---|---|
| `shared/domain/peki/scientific/planner.ts` | Tagesfaktor-Funktion (exportiert, rein); anteiliges Wochenbudget in Taper- und Übergangswochen; Long-Run-Faktor je Tag; Phasensumme (C) |
| `shared/domain/peki/scientific/adapt.ts` | B-2-Wachstumsfilter (§4.2) |
| `shared/domain/peki/scientific/revision.ts` | B-2-Prüfung in `validateScientificRevision` (§4.3); neuer Verletzungscode `growth_in_protected_period` (der Client zeigt Verletzungen generisch an: `src/features/peki/scientificProtocol.ts:72`, keine UI-Änderung nötig) |
| `shared/domain/peki/scientific/server.ts` | **keine Änderung**: `serverValidateNext` ruft `validateScientificRevision` bereits für Revision und Undo auf (`server.ts:149–160`, `256`) |
| `shared/domain/peki/scientific/config.ts` | **nur lesen**; keine neuen Werte; Engine-Version unverändert, solange E-3 nicht anders entscheidet |
| `supabase/…` | **keine Migration**; `peki_scientific_commit` (CAS, Ablauf, gleicher Tag) bleibt unverändert |
| `tests/pekiScientificTrace.test.mjs:125` | TR-14/AD-13 erweitern: gilt heute nur für die Planerzeugung, künftig auch für Plan-Checks |
| `tests/pekiScientificMatrix.test.mjs`, `tests/pekiScientificServer.test.mjs`, `tests/pekiScientificHandler.test.mjs` | Matrix §5 und Serverfälle |
| `tests/fixtures/peki-running-core-matrix.golden.json` + `deviations.json`, `tests/support/runningCoreMatrix.mjs` | Abweichungen nur in Taper- und Übergangswochen, einzeln dokumentiert |
| Edge Functions `peki-scientific`, `peki-adaptive` | erst nach Merge und separater Freigabe neu deployen (nicht Teil von 8b.4a) |

---

## 4. B-2 – Keine Steigerung in Entlastungs- und Taperwochen (serverseitig)

> **Ersetzt** durch die finale Spezifikation [8b.4a.1](CP_SCIENTIFIC_9_5D8B4A1_B2_FINAL_SPEC.md). Der folgende Text bleibt zur
> Nachvollziehbarkeit stehen.

### 4.1 Befund (echte Engine, `progression-results.json`)

| Szenario | Profil | Plan: Entlastung / Taper (max. Long Run) | Nach bestätigten Schritten | Weitere Steigerungen |
|---|---|---|---|---|
| wöchentlich | 5K-2 … M-3 (alle E/X mit Long Run) | z. B. HM-2 70 / 50 | HM-2 75 / 55 | Schritte in Entlastung/Taper: 2–6 je Profil |
| täglich | HM-2 | 70 / 50 | **95 / 80** | 27 Schritte in Entlastung/Taper, bis 6 auf derselben Einheit |
| täglich | HM-3 | 85 / 65 | **115** (> Planmaximum 110) / 95 | 2 × `progress_quality` im Taper |
| täglich | M-2 | 80 / 75 | **110 / 105** | 36 Schritte in Entlastung/Taper |
| täglich | M-3 | 120 / 105 | **150 / 135** | `progress_quality` je 1 × in Entlastung und Taper |

Alle diese Vorschauen haben `validateScientificRevision` bestanden. Die serverseitige Prüfung verhindert B-2 heute
also **nicht**.

### 4.2 Sperre im Vorschlag (`adapt.ts`)

- **Geschützter Tag** `protectedDay(d)` gilt, wenn mindestens eines davon zutrifft (gespeicherte Planmetadaten, also
  auch für bestehende 2.0.0-Pläne verwendbar):
  - `d` liegt in einer Woche mit `scientific.deload = true`;
  - die Woche trägt `TAPER_PROTECT`;
  - `plan.scientific.phases` ordnet `d` der Phase `taper` oder `race` zu.
  Die Vereinigung ist bewusst konservativ: Bei 2.0.0-Plänen schützt sie auch die zu früh reduzierten Tage.
- **Wirkung:**
  - `progress_long`, `progress_quality` und `intro_quality` werden **nicht vorgeschlagen**, wenn der Zieltag
    geschützt ist.
  - Es wird **nicht** auf eine spätere Einheit ausgewichen; das vermeidet eine verschobene Progression.
  - Ausgegeben wird ein `info`-Vorschlag mit dem **bestehenden** Reason-Code `TAPER_PROTECT` bzw. `DELOAD_WEEK`.
    Das bedeutet keine Vertragsänderung der Reason-Codes, weil beide bereits existieren.
- **Unverändert:** `safety_overlay`, `drop`, `reduce` (Lastsignale, Kalenderkonflikte, stop/hold/reduced).
  Reduktionen bleiben in geschützten Tagen ausdrücklich erlaubt.

### 4.3 Sperre in der Servervalidierung (`revision.ts`, `validateScientificRevision`)

Die Prüfung greift zusätzlich zur Sperre in `adapt.ts` (Defence in depth) und bewertet **nur die in dieser Revision
geänderten Einheiten**.

- Für jedes Datum `d` mit neuen Einheiten (`after \ before`) und `protectedDay(d)` muss gelten:
  1. Summe der neuen `durationSeconds` an `d` ≤ Summe der entfernten `durationSeconds` an `d`;
  2. Summe der neuen `qualityWorkSeconds` an `d` ≤ Summe der entfernten an `d`;
  3. keine neue `demanding`/`high`-Einheit, wo vorher keine war;
  4. keine Einheit an einem geschützten Tag, an dem vorher keine war.
- Bei einem Verstoss lautet der Verletzungscode `growth_in_protected_period`; der Server antwortet mit
  `422 plan_rejected`.
- **Ausnahme Undo:** Die Wiederherstellung ist erlaubt, wenn die neuen Einheiten (ohne `id`) kanonisch identisch mit
  `change.before` der referenzierten Anpassung sind (`previewRevisionUndo`, `adapt.ts:204–232`). Ein Undo stellt damit
  höchstens einen früher bestätigten Zustand wieder her. Beispiel: Ein Schritt wird bestätigt, danach eine Reduktion
  bestätigt, danach die Reduktion rückgängig gemacht.
- **Relativ, nicht absolut:** Bestehende bestätigte Schritte in Entlastung oder Taper blockieren **keine** späteren
  Revisionen. Sonst würden auch Sicherheitsreduktionen bestehender Pläne abgelehnt.

### 4.4 Persistenz, Vorschauen und Versionen

| Fall | Verhalten |
|---|---|
| Unbestätigte Vorschau vor dem Fix | Läuft nach 30 min oder am Tageswechsel ab (`H.previewTtlMinutes`, gleicher Zürcher Tag; `peki_scientific_commit`). Der Scientific-Modus ist produktiv `off`, also gibt es keine produktiven 2.x-Vorschauen. Vor einer späteren Aktivierung: Vorbedingung «keine offene Vorschau» per Read-only-Abfrage prüfen (Teil der Rollout-Checkliste, nicht von 8b.4a). |
| Veraltete Vorschau (Plan inzwischen geändert) | wird bereits heute per CAS `v_current = expected_state` abgelehnt (unverändert) |
| Wiederholte Checks | Jede neue Vorschau durchläuft §4.2 und §4.3 → kein Stapeln in geschützten Tagen |
| Phasenwechsel | `protectedDay` wird je Zieltag ausgewertet, nicht je Check-Tag. Ein Check in einer Belastungswoche mit Zieltag im Taper wird also gesperrt. |
| Bereits bestätigte Anpassungen | bleiben unverändert (keine automatische Planänderung); Nutzer kann sie per Undo zurücknehmen |
| Engine-Version | bleibt 2.0.0 (E-3). **Wichtig:** `peki_scientific_store_preview` verlangt `next_state.plan.engineVersion = p_engine_version` (Migration `20261220184835`, Zeile 514), und Revisionen behalten `plan.engineVersion` (`adapt.ts:189`). Ein Patch-Sprung auf 2.0.1 würde ohne Zusatzregel **jede Revision bestehender 2.0.0-Pläne blockieren**. Deshalb wird kein Versionssprung empfohlen. |

### 4.5 Abgrenzung B-4 (Stapeln in Belastungswochen)

- Befund: Im täglichen Szenario liegen die Werte in Belastungswochen bis +10 min über dem Planmaximum (M-2: 115 statt
  105).
- Das ist **keine** Steigerung in Entlastung oder Taper und deshalb **nicht** Teil von B-2.
- Ob und wie Schritte pro Zeitraum zu begrenzen sind, ist eine Fachfrage (SW-29 d) mit eigener technischer
  Umsetzung.

---

## 5. Gemeinsame deterministische Matrix

### 5.1 Grundsätze

- Echte Codepfade: `generateScientificPlan`, `adaptScientificPlan`, `previewRevisionUndo`, `handleScientificAction`
  mit E2E-Double. Nicht nur Fälle ohne Änderung.
- Fester Testkontext (`TEST_ONLY_CONTEXT`), synthetische Profile, feste `now`-Zeitpunkte.
- Jede Gruppe läuft unter `TZ` ∈ {Europe/Zurich, UTC, America/New_York, Asia/Tokyo}. Die Ergebnisse müssen
  byte-identisch sein.
- **Keine Prozenttoleranz als Nachweis.** Alle Kriterien sind exakte Vergleiche. Die einzige Rechengrenze ist die
  bestehende Wochenhülle `H.weeklyEnvelopeReviewRatio` (C04), ein vorhandener Konfigurationswert.

### 5.2 Gruppen und Grösse

| Gruppe | Dimensionen | Fälle |
|---|---|---|
| **G1 Planerzeugung** | 4 Distanzen × 7 Rennwochentage × 3 Stufen (I/E/X) × 3 Trainingstag-Muster ({1,3,5,6}, {2,4,6}, {0,2,3,5,6}) × 2 Planstarts (angebrochene / volle erste Woche; Länge so gewählt, dass in einem Teil der Fälle eine Entlastung direkt vor dem Taper liegt) | 504 |
| **G2 Sicherheit** | 4 × 7 × {hold, reduced, stop} × Stufe E | 84 |
| **G3 Plan-Check längs** | 4 × 7 × {E, X} × {wöchentlich, täglich}; jede Vorschau bestätigt; Long-Run- und Qualitätspfade aktiv | 112 |
| **G4 Server/Persistenz** | 4 Distanzen × {unbestätigte Vorschau, veraltete Vorschau (CAS), Undo eines Schritts, Undo einer Reduktion im Taper, Reduktion im Taper bei bestehendem bestätigtem Schritt} | 20 |
| **G5 Zeit/DST** | 4 Distanzen × Rennen an den DST-Wechseln (2026-10-25, 2027-03-28) × ±1 Tag (3 Daten je Wechsel) − Duplikate → 4 × 6 | 24 |
| **G6 Deckel/Zusatzsport** | 4 × {persönlicher Deckel bindend, absoluter Deckel bindend} × {Fussball (Training + Spiel), anderer Sport} | 16 |
| **Summe** | | **760** |

Zusätzlich muss die bestehende Golden-Matrix (252/252/216, Base `4355491`) laufen. Abweichungen sind nur in Taper- und
Übergangswochen erlaubt, jede einzeln in `deviations.json`.

### 5.3 Akzeptanzkriterien (getrennt, exakt)

| ID | Kriterium | Prüfung |
|---|---|---|
| **K-D Datumszuordnung** | Für jeden Tag gilt angewendeter Faktor = `f(k)` nach §2.1 (bei B: `min(2.0.0, f(k))`). Keine Reduktion vor `taperFrom` (A/C). | exportierte reine Tagesfaktor-Funktion gegen eine unabhängige Referenzimplementierung im Test, alle Tage aller G1-Fälle |
| **K-F Anwendung der Faktoren** | geplante Minuten je Taper- und Übergangswoche ≤ anteiliges Budget × `H.weeklyEnvelopeReviewRatio`; Long-Run-Dauer ≤ `min(Deckel, D30) × f(k)`, auf die nächstkleinere Vorlagen-Variante gerundet; C: Summe der Taperphase ≤ Summe der anteiligen Budgets | G1, G5, G6 |
| **K-P Keine unzulässige Progression** | In keinem geschützten Tag enthält eine angenommene Vorschau mehr Dauer, mehr Qualitätsarbeit oder eine neue fordernde Einheit als die ersetzten Einheiten (§4.3). Weder `progress_long` noch `progress_quality` noch `intro_quality` haben einen geschützten Zieltag. | G3, G4; zusätzlich ein Negativtest, der eine manipulierte Vorschau direkt an `validateScientificRevision` gibt → `growth_in_protected_period` |
| **K-Z Keine Zusatzeinheiten** | Zahl der Einheiten je Woche ≤ 2.0.0 bei gleichen Eingaben; keine Einheit an Nicht-Trainingstagen, am Renntag oder danach | G1, G6 |
| **K-V Keine Verdichtung** | In der Rennwoche sind die Minuten je verfügbarem Vor-Renntag ≤ `weeklyBase / 7 × f(k)` × Hüllenfaktor, summiert über die Woche; keine zwei Läufe am selben Tag ausser den bestehenden Regeln | G1 |
| **K-S Sicherheitsmechanismen erhalten** | stop → nur Overlay; hold → fordernde Einheiten entfallen; reduced → W04; Lastsignale reduzieren weiter; Reduktionen und Undo im Taper bleiben möglich. Ergebnis identisch zu 2.0.0 bis auf die neuen `info`-Hinweise. | G2, G4 |
| **K-U Unverändert ausserhalb des Fixes** | Alle Wochen ohne Tapertag und vor der Übergangswoche sind **byte-identisch** zu 2.0.0 (Einheiten, IDs, Wochenmetadaten); Entlastungswochen liegen auf denselben Daten; Plan-Check-Ergebnisse in Belastungswochen identisch | G1, G3, Golden-Matrix |

---

## 6. Risiken und offene Entscheidungen

| ID | Entscheidung | Optionen | Empfehlung | Zuständig |
|---|---|---|---|---|
| **E-1** | F6-Variante | A / B / C | C; B nur als befristete Übergangsregel, falls «kein Tag über 2.0.0» verlangt wird | PO (technisch), SW-12 (fachlich) |
| **E-2** | Tage vor `taperFrom` in der Übergangswoche | Faktor 1 / 2.0.0-Reduktion beibehalten | Faktor 1 (Parameter korrekt angewendet) | PO; fachlich SW-12 |
| **E-3** | Engine-Version | 2.0.0 beibehalten / Patch 2.0.1 mit Neustempelung bei Revisionen | 2.0.0 beibehalten (§4.4); eine Versionsänderung braucht einen eigenen Auftrag | PO |
| **E-4** | B-2-Umfang | nur Long Run / Long Run + Qualität + Einführung; nur Taper / Taper + Entlastung | alles (Belege §4.1) | PO |
| **E-5** | B-4 Stapeln in Belastungswochen | eigener Fach- und Technik-Schritt | getrennt (SW-29 d) | SW, dann PO |
| **E-6** | Entlastung direkt vor dem Taper (K-7) | unverändert / Fachentscheid | unverändert bis SW-10/SW-12 | SW |
| **E-7** | B-5 erste angebrochene Woche | unverändert / eigener Fix | getrennt untersuchen | PO |

**Risiken:**
- **R-1:** Variante A/C erhöht an früher reduzierten Tagen die Last gegenüber 2.0.0 (E-1).
- **R-2:** Die Golden-Matrix ändert sich in Taper- und Übergangswochen. Jede Abweichung muss begründet sein; sonst
  besteht die Gefahr unbemerkter Änderungen ausserhalb (K-U).
- **R-3:** Die B-2-Prüfung darf Sicherheitsreduktionen nie blockieren (relative Regel, K-S).
- **R-4:** Ein Versionssprung blockiert Revisionen (§4.4).
- **R-5:** Das Faktormodell ist kein Engine-Ergebnis. Die Lastwirkung belegt erst der Implementierungs-PR mit der
  echten Engine.

---

## 7. B-3 – Untersuchungsspezifikation (getrennt, nicht Teil des Fixes)

- **Befund:** `w7 = observedRuns(today − 7, today)` (`adapt.ts:107`) umfasst 8 lokale Kalendertage inklusive heute.
  Verglichen wird mit `basis.weeklyMinutes` (Median von 7-Tage-Blöcken) × 1,05.
- **Untersuchungsfragen:**
  1. inklusives 8-Tage-Fenster vs. korrektes 7-Tage-Fenster: [today − 6, today] **oder** [today − 7, today − 1];
  2. lokale Kalendertage (Europe/Zurich) vs. rollierende 168 h;
  3. isolierter Vergleich mit identischen Eingaben (Profile aus `repro-9-5d8b3`, beide Fensterdefinitionen, sonst
     unveränderter Code);
  4. Wirkung auf die 5 × `WEEK_BUDGET_REVIEW` bei M-1;
  5. Wirkung auf Sicherheitsreduktionen (`reduce` durch `loadSignal`) und auf Progression (`canGrow` hängt an
     `!loadSignal`).
- **Warnhinweis:** Eine Korrektur kann Warnungen entfernen und damit **mehr Belastung** zulassen, weil Wachstum nicht
  mehr blockiert wird. Sie braucht deshalb ein **unabhängiges Review** und einen eigenen PR, nicht zusammen mit F6
  oder B-2.
- Liefergegenstand: Vergleichstabelle je Profil und Check-Tag (Signal ja/nein unter beiden Definitionen), ohne
  Codeänderung am produktiven Pfad.

---

## 8. Auswirkungen auf bestehende Pläne

- **Gespeicherte 2.0.0-Pläne werden nicht verändert.** Es gibt keine Migration und keine automatische Neuberechnung.
- **F6** wirkt nur auf neu erzeugte Pläne (Erstellung, Upgrade, Neuerstellung nach dem Merge). Bestehende Pläne
  behalten den 2.0.0-Taper, bis der Nutzer den Plan neu erstellt. Ob eine aktive Neuerstellung angeboten wird, ist eine
  spätere Produktentscheidung.
- **B-2** wirkt ab dem Deploy für jede **neue** Vorschau, auch bei bestehenden Plänen. Bereits bestätigte Schritte
  bleiben; Undo bleibt möglich.
- Der Scientific-Modus ist produktiv `off`. Produktiv gibt es keine laufenden 2.x-Vorschauen.

### 8.1 Beobachtete Auswirkung der Implementierung (PR #78, Variante C mit E-2 = Faktor 1)

Die Berechnungsmethode E-1/E-2 ist technisch freigegeben. Die sportwissenschaftliche Bewertung der daraus entstehenden
Belastungsverteilung steht aus und ist Voraussetzung für den späteren Scientific-Pilot.

**Konkreter Fall (unabhängig reproduziert, echte Engine):**
- Profil: 10 km, erfahren, vier Trainingstage (Mo, Mi, Fr, Sa), Rennen am Samstag, 05.09.2026, Wochenbasis 195 min.
- Taperbeginn: 29.08.2026 (7 Tage).

| Woche | 2.0.0 (959d12e) | Mit F6 (PR #78) | Differenz |
|---|---|---|---|
| Übergangswoche 24.–30.08. | 124 min | 164 min | **+40 min** |
| davon Long Run (Mi 26.08., vor dem Taperbeginn) | 45 min | 75 min | +30 min |
| Rennwoche 31.08.–04.09. | 125 min | 90 min | −35 min |
| Taperphase 29.08.–04.09. | 150 min | 115 min | −35 min |

Ursache: E-2 gibt den Tagen vor dem Taperbeginn den Faktor 1. Der Long Run am 26.08. liegt vor dem Taperbeginn und hat
deshalb wieder die Basisdauer (wie in der Vorwoche: 75 min). 2.0.0 hatte ihn mit dem Wochenfaktor auf 45 min gekürzt.
Gleichzeitig verschwindet die Verdichtung der Rennwoche. Der Wochenhinweis `LONG_SHARE_REVIEW` erscheint in diesem Fall.

Einordnung:
- **Vergleich zweier neu erzeugter Pläne, keine adaptive Erhöhung.** Die Differenz ergibt sich nur, wenn derselbe
  Plan einmal mit 2.0.0 und einmal mit F6 neu erzeugt wird. Ein bestehender Plan wird durch F6 nicht verändert (keine
  Migration, keine Neuberechnung). Adaptive Steigerungen bleiben durch B-2 und B-4 begrenzt.
- Die bestehenden technischen Belastungsgrenzen (Long-Run-Deckel, Wochenhülle, Harte-Tage-Regel, Taper-Obergrenze)
  werden laut unabhängigem Review eingehalten. Die Taperphase selbst erhält in keinem gemessenen Fall mehr Minuten als 2.0.0.
- Die früher genannte Obergrenze von +35 min für Übergangstage war eine Stichprobe (7 Trainingstage) und ist durch
  diesen Fall überholt. Es gibt bewusst **keine** künstliche Minutengrenze für diese Differenz.

---

## 9. Implementierungsreihenfolge (späterer, separater PR)

1. **Matrix zuerst:** Harness G1–G6 auf unverändertem `main`. Die 2.0.0-Werte als Basis festhalten; die bekannten
   F6/B-2-Verstösse als erwartete Fehlschläge markieren.
2. **B-2:** `adapt.ts`-Filter und `validateScientificRevision`-Regel. Klein, rein einschränkend, keine neuen
   Parameter. Kriterien K-P, K-S, K-U.
3. **F6:** Tagesfaktor, anteiliges Budget, Variante gemäss E-1. Kriterien K-D, K-F, K-Z, K-V, K-U.
4. Golden-Matrix und `deviations.json` aktualisieren; jede Abweichung begründen.
5. Unabhängiges Review (Codex) **vor** einem Merge.
6. Merge und Deploy der Edge Functions nur mit separater Freigabe. Danach bleibt der Scientific-Modus `off`, bis die
   Pilotfreigabe erteilt ist.

---

## 10. GO / NO-GO

| Gegenstand | Entscheid | Bedingung |
|---|---|---|
| Start eines separaten Implementierungs-PRs (Draft) für B-2 | **GO**, sobald E-4 entschieden ist | rein einschränkend; kein Deploy ohne Freigabe |
| Start eines separaten Implementierungs-PRs für F6 | **GO**, sobald E-1, E-2 und E-3 entschieden sind | Variante gemäss E-1; Parameter unverändert |
| B-3-Fix | **NO-GO** | erst nach der Untersuchung §7 und einem unabhängigen Review |
| Scientific-Pilot (jede Distanz) | **NO-GO** | erst nach umgesetztem und unabhängig geprüftem F6 + B-2 sowie den offenen SW-/MED-Entscheidungen |
| Freigabe der Taperparameter | **nicht Gegenstand** | SW-12 |
