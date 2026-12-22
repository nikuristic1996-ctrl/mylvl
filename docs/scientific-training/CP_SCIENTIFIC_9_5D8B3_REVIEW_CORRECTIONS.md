# Coach Peki – Korrekturen nach unabhängigem Review (Phase 9.5d.8b.3)

Stand: 22.12.2026 · Basis: `main` `9e7d2df46844b1a09a067b622f70ff4a8becead3` · Engine `2.0.0` · geprüfter Head des
Reviews: `8d18b3104db915f4f5bd5d9107b565510a601b1e`.

> **NICHT FREIGEGEBEN.**
> - Alle Entscheidungen bleiben `not_approved`.
> - Dieses Dokument korrigiert den [Entscheidungsentwurf](CP_SCIENTIFIC_9_5D8B3_DECISION_DRAFT.md) und die
>   [Freigabevorlage Paket A](CP_SCIENTIFIC_9_5D8B3_PACKAGE_A.md) nach dem unabhängigen Review (NO-GO, 2 × P1, 4 × P2).
> - Keine Änderung an Engine, Verträgen, Datenbank oder Deployment. Der F6-Fix ist hier **nur spezifiziert**, nicht
>   umgesetzt.
> - Eine Produktfreigabe durch den PO ersetzt keine sportwissenschaftliche oder medizinische Freigabe.

## Inhalt

1. Übersicht der Befunde
2. P1 – Reproduzierbare Praxisprofile
3. P1 – F6 Taper-Kalender: Analyse und Korrekturspezifikation
4. P2 – A1: Definition einer beobachteten Woche
5. P2 – Einheitlicher Status «Nicht beurteilt» für 5 km und 10 km
6. P2 – Korrektur Q20 und gleichartige Formulierungen
7. P2 – Vollständiges Quellenverzeichnis (Q1–Q20)
8. A2/A4 – Erreichbarer Trainingsumfang
9. Zusätzliche technische Beobachtungen
10. Auswirkungen auf Paket A

---

## 1. Übersicht der Befunde

| Befund | Kurzbeschreibung | Status | Ort der Korrektur |
|---|---|---|---|
| **P1-1** | Leistungsstufen HM-2, HM-3, M-2, M-3 nicht reproduzierbar | korrigiert: Ursache dokumentiert, Eingaben vollständig offengelegt, alle 12 Profile neu gerechnet | §2, `repro-9-5d8b3/` |
| **P1-2** | F6: Marathon-Taper am Montag | korrigiert: als verbindlicher technischer Korrekturpunkt vor dem Marathon-Pilot eingestuft, für alle Distanzen analysiert, Korrekturspezifikation erstellt | §3 |
| **P2-1** | A1: Definition einer beobachteten Woche unklar | korrigiert: Begriffe, Varianten, bevorzugte Variante | §4 |
| **P2-2** | 5/10 km uneinheitlich («ausreichend» vs. «nicht beurteilbar») | korrigiert: einheitlich «Nicht beurteilt» | §5 |
| **P2-3** | Q20 falsch interpretiert und falsch eingeordnet | korrigiert, und weitere Stellen mit demselben Fehler | §6 |
| **P2-4** | Quellenprüfung nicht nachvollziehbar | korrigiert: Verzeichnis aller 20 Quellen mit Prüfstatus | §7 |
| Zusatz | A2/A4: «+5 min pro zwei Belastungswochen» | **widerlegt** durch Simulation; ersetzt | §8 |

---

## 2. P1 – Reproduzierbare Praxisprofile

### 2.1 Ursache

- **Die Eingaben enthielten zusätzliche Angaben, die das Dokument nicht genannt hat.**
  - Acht Profile (5K-2, 5K-3, 10K-2, 10K-3, HM-2, HM-3, M-2, M-3) hatten in der ursprünglichen Rechnung die
    Selbstauskunft `experience: "experienced"` und `recentConsistencyWeeks: 12`.
  - Die Engine vergibt X unter anderem, wenn die Erfahrung nicht «beginner» ist, die Konstanz-Selbstauskunft
    ≥ 12 Wochen beträgt und der längste Lauf der letzten 30 Tage ≥ 90 min dauert (`xBySelf`, `observation.ts`).
  - Ohne diese Selbstauskunft zählt die Engine seit RC-08 höchstens die 4 beobachteten Blöcke. Damit sind
    12 Wochen nicht erreichbar → Stufe E. Genau das hat Codex beobachtet.
- **Die Profiltabelle in Paket A §5.1 war unvollständig.** Weitere ungenannte Angaben:
  - die Pace der synthetischen Läufe;
  - die genauen Daten;
  - der Check-in «frisch» um 07:30Z;
  - bei Profilen mit «4 × … + Long Run» **8 Tage mit zwei Läufen am selben Tag** (der 4. Lauf und der Long Run fallen
    auf denselben Tag; Artefakt des Generators, nicht beabsichtigt).
- **Die Eingaben wurden nicht verändert.**
  - Sie sind jetzt vollständig dokumentiert und unverändert wie ursprünglich gerechnet.
  - Die Doppel-Lauftage bleiben erhalten, damit die Rechnung exakt reproduzierbar ist. Sie sind in der Beschreibung
    nun ausdrücklich genannt.
  - Zusätzlich zeigt eine **Sensitivitätsrechnung** jedes betroffene Profil ohne `recentConsistencyWeeks`.

### 2.2 Fixtures und Ausführungsweg

| Datei | Inhalt |
|---|---|
| [`repro-9-5d8b3/profiles.json`](repro-9-5d8b3/profiles.json) | Alle 12 Profile mit vollständigen Eingaben. Je Profil: Profilangaben inklusive Konstanz-Selbstauskunft und Erfahrung, Wettkampfdistanz und Eventdatum, Trainingstage, Fussball-/Match-/Andere-Sportart-Tage, Leistungsreferenzen, Zielzeit, Check-in und jede datierte Aktivität mit Dauer und Distanz. Gemeinsam: Stichtag `2026-06-10T08:00Z`, lokaler Tag `2026-06-10`, Zeitzone Europe/Zurich (fest in der Engine), Kontext `TEST_ONLY_CONTEXT`, planId/createdAt, keine bestehende Planhistorie, kein Qualitätsfeedback |
| [`repro-9-5d8b3/taper-calendar.json`](repro-9-5d8b3/taper-calendar.json) | Eingabe der F6-Analyse (4 Ziele × 7 Wettkampfwochentage) |
| [`repro-9-5d8b3/run-diagnostics.mjs`](repro-9-5d8b3/run-diagnostics.mjs) | Rein diagnostischer Runner: liest nur die Fixtures, importiert die Engine read-only, schreibt nur auf stdout. Kein Test, keine Build- oder Abhängigkeitsänderung |
| [`repro-9-5d8b3/results.json`](repro-9-5d8b3/results.json) | Vollständige Ausgabe des Runners auf dem Base-Commit (deterministisch; zwei Läufe byte-identisch) |

**Ausführung** (Node 22, im Repository-Root, Checkout auf `9e7d2df…` bzw. auf diesem Branch, dessen Engine-Dateien
identisch sind):

```bash
node --experimental-strip-types --no-warnings docs/scientific-training/repro-9-5d8b3/run-diagnostics.mjs > /tmp/out.json
```

```bash
cmp /tmp/out.json docs/scientific-training/repro-9-5d8b3/results.json
```

Nicht gesetzte Profilfelder sind in der Engine optional und werden nicht stillschweigend ersetzt:
- `goalTimeMinutes` (nur wo angegeben);
- `observedTraining`, `longRunDay`, `easyPace*`, `performanceDistanceKm/TimeMinutes/Date`, `limitationNote`,
  `recoveryBaseline`, `automaticAdaptationEnabled`.

`currentWeeklyKm` und `recentLongestKm` sind ausdrücklich 0, also keine Selbstauskunft zum Umfang. Die
Engine-Kandidatenwerte (H) stammen aus `config.ts` am Base-Commit (`s4-draft-1+s5-draft-1+s6-c01-c12`).

### 2.3 Ergebnis der Neuberechnung (Engine 2.0.0, echter Planer)

Abkürzungen:
- «Woche» = geplante Minuten einer vollständigen Trainingswoche (Woche 2 bis vor der Rennwoche, min–max).
- «LR» = Long Run (min–max).
- «Sicherheit» = Sicherheitszustand der Engine.
- «Selbstausk.» = `recentConsistencyWeeks`.

| ID | Selbstausk. | Stufe | Stufe ohne Selbstausk. | Woche (min) | LR (min) | Läufe/Wo. max | Qualität im Plan | Hinweise (Engine) | Sicherheit | Renntempo-Band |
|---|---|---|---|---|---|---|---|---|---|---|
| 5K-1 | – | I | – | 25 | – | 1 | – | `PACE_REFERENCE_MISSING` | normal | – |
| 5K-2 | 12 | E | E | 109–150 | 35–55 | 4 | W22 3×, W11 2×, W15 2×, W16, W18 2× | – | normal | 5:10–5:26 /km (Referenz 26:30) |
| 5K-3 | 12 | E | E | 109 | – | 4 | W18 2×, W16 | `RACE_PREPARATION_GAP` | normal | 4:06–4:18 /km |
| 10K-1 | – | E | – | 64–105 | 30–40 | 4 | W13 4×, W15 2×, W16, W22 3×, W11 2× | `PACE_REFERENCE_MISSING` | normal | – |
| 10K-2 | 12 | I | I | 75–90 | 30–40 | 3 | – | `HISTORY_PARTIAL`, `PACE_REFERENCE_MISSING` | normal | – |
| 10K-3 | 12 | E | E | 149–180 | 45–70 | 4 | W13 4×, W15 2×, W16, W22 3×, W11 2× | – | normal | 4:53–5:08 /km (Referenz 50:00) |
| HM-1 | – | E | – | 55–110 | 30–50 | 4 | W12 4×, W13 5×, W22 3×, W11 3× | `PACE_REFERENCE_MISSING` | normal | – |
| HM-2 | 12 | **X** | **E** | 123–190 | 50–90 | 3 | W12 4×, W13 5×, W22, W11 3× | `PACE_REFERENCE_MISSING` | normal | – |
| HM-3 | 12 | **X** | **E** (LR max 95) | 183–260 | 65–110 | 4 | W12 2×, W13 3× | `PACE_REFERENCE_MISSING`, `RACE_PREPARATION_GAP` | normal | – |
| M-1 | – | E | – | 55–78 | 30–45 | 2 | W13 4×, W22 10×, W11 5× | `PACE_REFERENCE_MISSING` | normal | – |
| M-2 | 12 | **X** | **E** | 150–180 | 75–105 | 4 | – (Fussball Di, Spiel So) | `PACE_REFERENCE_MISSING` | normal | – |
| M-3 | 12 | **X** | **E** (LR max 125) | 230–285 | 105–150 | 4 | W13 4×, W22 8×, W11 3× | `PACE_REFERENCE_MISSING` | normal | – |

**Bestätigung:** `racePaceSecondsPerKm` im wissenschaftlichen Plan ist die Mitte des Renntempo-Bands aus der Referenz
(`planner.ts`), nicht die Zielzeit. Die frühere Angabe «Renntempo 5:01 min/km aus der 10-km-Referenz» bei 10K-3 ist
korrekt.

### 2.4 Vorher (PR #76, 8d18b31) und nachher

| ID | Bisher dokumentiert | Neu (reproduzierbar) | Abweichung |
|---|---|---|---|
| 5K-1 | I · 25 · – · 1 | I · 25 · – · 1 | keine |
| 5K-2 | E · 150 · 55 · 4 | E · 109–150 · 35–55 · 4 | Woche/LR jetzt als Spanne; Selbstauskunft 12 offengelegt |
| 5K-3 | E · 109 · – · 4 | E · 109 · – · 4 | Selbstauskunft und Doppel-Lauftage offengelegt |
| 10K-1 | E · 105 · 40 · 4 | E · 64–105 · 30–40 · 4 | Spanne |
| 10K-2 | I · 90 · 40 · 3 | I · 75–90 · 30–40 · 3 | Spanne; Selbstauskunft 12 offengelegt (ändert die Stufe nicht) |
| 10K-3 | E · 180 · 70 · 4 | E · 149–180 · 45–70 · 4 | Spanne; Selbstauskunft und Doppel-Lauftage offengelegt |
| HM-1 | E · 110 · 50 · 4; Ampel **knapp** (≈ 85/145) | E · 55–110 · 30–50 · 4; Ampel **nicht ausreichend** (50/110) | **Ampel geändert** (§8): der Long Run steigt unter heutigen Regeln nicht über 50 min |
| HM-2 | X · 190 · 90 · 3; ausreichend (≈ 120/220) | X nur mit Selbstauskunft 12 (sonst E) · 123–190 · 50–90; ausreichend (95/190) | Stufe hängt von der Selbstauskunft ab; erreichbare Werte niedriger |
| HM-3 | X · 260 · 110 · 4; ausreichend (≈ 120/270) | X nur mit Selbstauskunft (sonst E) · 183–260 · 65–110; ausreichend (110/260) | wie HM-2 |
| M-1 | E · 75–78 · 40–45 · 2; nicht ausreichend (≈ 85/118) | E · 55–78 · 30–45 · 2; nicht ausreichend (45/80) | erreichbare Werte niedriger, Ergebnis gleich |
| M-2 | X · 180 · 105 · 4; **ausreichend** (≈ 140/215) | X nur mit Selbstauskunft (sonst E) · 150–180 · 75–105; **knapp** (110/185) | **Ampel geändert** (§8) |
| M-3 | X · 285 · 150 · 4; ausreichend (≈ 180/315) | X nur mit Selbstauskunft (sonst E) · 230–285 · 105–150; ausreichend (155/290; als E 125/260) | erreichbare Werte niedriger, Ergebnis gleich |

Die Ampelklassen ändern sich zwischen X (mit Selbstauskunft) und E (ohne) bei keinem Profil. Das ist in
`results.json` → `sensitivity` belegt.

---

## 3. P1 – F6 Taper-Kalender

### 3.1 Einstufung (neue Vorgabe)

- **F6 ist ein verbindlicher technischer Korrekturpunkt vor jedem wissenschaftlichen Marathon-Pilot.**
- Der bisherige Taper wird **nicht** als vollständig korrekt bestätigt.
- Die **Taperparameter** (Tage, Reduktionen) bleiben bis zur fachlichen Freigabe (SW-12) unverändert.
- Die **Kalenderzuordnung** (welcher Tag welche Reduktion erhält) ist ein davon getrennter technischer Punkt. Er
  braucht keine neue wissenschaftliche Festlegung, wohl aber einen eigenen PR mit Review.

### 3.2 Ursache (`planner.ts`, unverändert)

Die Reduktion wird **pro Kalenderwoche** (Montag–Sonntag) vergeben:
- `taperWeek` ist wahr, sobald **ein** Tag der Woche in der Taperphase liegt.
- Die Wochen-Mindestminuten werden mit `factor = 1 − reduction` skaliert.
- Die letzte Marathon-Reduktion (−50 %) gilt nur für die **Rennwoche** (`lastWeek = weekPhase === "race"`).

Folgen:
1. **Marathon am Montag:** Die Rennwoche enthält nur den Renntag, also keine Läufe. Die −50-%-Stufe wirkt nie, und die
   letzten 7 Tage vor dem Rennen erhalten nur −27,5 %.
2. **Allgemein:** Die reduzierte Phase beginnt am Montag der Woche, in der der Taper beginnt. Sie wird dadurch je nach
   Wochentag 0–6 Tage länger als spezifiziert. Gleichzeitig wird die Rennwoche nur anteilig gekürzt, und Long Runs
   können in den letzten 7 Tagen liegen.

### 3.3 Messung: 4 Ziele × 7 Wettkampftage (echter Planer, `results.json` → `taper`)

Referenz:
- Median einer Belastungswoche des Plans (Profil: 3 × 40 + 75 min, Stufe E, 4 Lauftage Mo/Mi/Fr/Sa).
- «Reduktion letzte 7 Tage» = 1 − (geplante Minuten in [Rennen − 7, Rennen − 1]) / Referenz.

| Ziel (Spezifikation) | Wettkampftag | reduziert ab (Soll → Ist) | reduzierte Tage vor dem Rennen | Reduktion letzte 7 Tage | Reduktion Tage 8–14 | Entlastungswoche direkt vor Taper |
|---|---|---|---|---|---|---|
| **5 km** (7 Tage, −30 %) | Mo | 08-17 → 08-17 | 7 | 26 % | 0 % | nein |
| | Di / Mi | → 08-17 | 8 / 9 | **9 %** | 12 % | nein |
| | Do / Fr | → 08-17 | 10 / 11 | **6 %** | 24 % | nein |
| | Sa | → 08-17 | 12 | **5 %** | 24 % | nein |
| | So | → 08-17 | 13 | 20 % | 24 % | nein |
| **10 km** (7 Tage, −35 %) | Mo | = | 7 | 31 % | 14 % | ja |
| | Di / Mi | 1–2 Tage früher | 8 / 9 | **11 %** | 20 % | ja |
| | Do / Fr | 3–4 Tage früher | 10 / 11 | **8 %** | 29 % | ja |
| | Sa / So | 5–6 Tage früher | 12 / 13 | 13 % / 28 % | 28 % | ja |
| **HM** (10 Tage, −40 %) | Mo | 4 Tage früher | 14 | 40 % | 41 % | nein |
| | Di / Mi | 5–6 Tage früher | 15 / 16 | 27 % | 43 % | nein |
| | Do / Fr | 0–1 Tag früher | 10 / 11 | **12 % / 15 %** | 26–27 % | ja |
| | Sa / So | 2–3 Tage früher | 12 / 13 | 17 % / 40 % | 34 % / 41 % | ja |
| **Marathon** (17 Tage, −27,5 % / −50 %) | **Mo** | 4 Tage früher | 21 | **28 %** (−50 % wirkt nie) | 28 % | nein |
| | Di / Mi | 5–6 Tage früher | 22 / 23 | **15 %** | 28 % | nein |
| | Do / Fr | 0–1 Tag früher | 17 / 18 | **8 %** | 28–31 % | nein |
| | Sa | 2 Tage früher | 19 | 26 % | 28 % | nein |
| | So | 3 Tage früher | 20 | 51 % | 28 % | nein |

**Befund:**
- Das Problem ist **nicht auf Marathons am Montag beschränkt.**
- Bei allen vier Distanzen ist die Reduktion in den letzten 7 Tagen vor dem Rennen für die meisten Wochentage
  deutlich kleiner als spezifiziert. Am stärksten betroffen:
  - 5 km am Donnerstag bis Samstag: 5–6 % statt 30 %;
  - Marathon am Donnerstag/Freitag: 8 % statt 50 %, weil der letzte Long Run der Vorwoche in die letzten 7 Tage
    fällt.
- Gleichzeitig beginnt die reduzierte Phase bis zu 6 Tage zu früh. Das ist sicherheitsneutral, entspricht aber nicht
  der Spezifikation.
- Bei 10 km (alle Tage) und HM (Do–So) liegt zusätzlich eine Entlastungswoche direkt vor dem Taper.

### 3.4 Technische Korrekturspezifikation (für einen späteren, separaten PR)

**Ziel:** Die freigegebenen bzw. heutigen Taperparameter werden **tagesgenau** relativ zum Renntag angewendet. Die
Parameter selbst bleiben unverändert.

**K-1 Tagesbezogene Reduktionsfenster:**
- **Letztes Fenster** = [Rennen − 7, Rennen − 1]: es gilt die letzte Reduktion (Marathon −50 %; 5 km/10 km/HM: ihre
  einzige Reduktion).
- **Marathon, erstes Fenster** = [Rennen − 17, Rennen − 8]: −27,5 %.
- **5 km/10 km:** Taper = genau das letzte Fenster (7 Tage).
- **HM:** [Rennen − 10, Rennen − 1] mit −40 %.

**K-2 Wochenbudget aus Tagesfaktoren:**
- Das Wochenbudget ist die Basis × Σ(Tagesfaktor der 7 Tage) / 7. Tage ausserhalb des Plans (vor Planstart,
  Renntag, danach) zählen nicht.
- Damit sind angebrochene Wochen (Planbeginn mitten in der Woche, Rennwoche, Fenstergrenzen mitten in der Woche)
  ohne Sonderfall abgedeckt.

**K-3 Keine Erhöhung gegenüber 2.0.0 (konservative Variante, empfohlen):**
- Tagesfaktor = **min(Faktor 2.0.0, Faktor nach K-1)**.
- Tage, die heute schon reduziert sind (zu früher Taperbeginn), bleiben reduziert. Die fehlende Reduktion in den
  letzten 7 Tagen kommt hinzu.
- **Variante strikt** (nur K-1): würde zu früh reduzierte Tage wieder auf volle Last setzen und damit die Belastung
  gegenüber 2.0.0 erhöhen. Das ist nur nach fachlicher Freigabe (SW-12) zulässig.

**K-4 Long Run im letzten Fenster:**
- Höchstens (1 − letzte Reduktion) × Referenz-Long-Run und nie länger als in 2.0.0.
- Liegt der reguläre Long-Run-Tag im letzten Fenster, wird er gekürzt, **nicht** verschoben.

**K-5 Keine Kompression:** Weggefallene Minuten werden weder auf frühere Tage noch auf andere Einheiten verteilt.

**K-6 Keine zusätzlichen Einheiten:**
- Die Anzahl der Läufe pro Woche ist ≤ 2.0.0.
- Keine neuen Vorlagen und keine neue Qualität im Taper (wie heute: nur vertraute Reize in kleinster Variante).

**K-7 Entlastung direkt vor dem Taper:**
- Eine Entlastungswoche, die in die 7 Tage vor Taperbeginn fällt, bleibt eine Entlastungswoche. Sie wird nicht
  gestrichen, weil das die Last erhöhen würde.
- Ob sie in einer späteren Version entfällt oder vorverlegt wird, ist eine Fachfrage (SW-10/SW-12) und **nicht** Teil
  des F6-Fixes.

**K-8 Sicherheitsreduktionen:**
- Check-in-Zustände (stop/hold/reduced), Lastsignale und Plan-Check-Reduktionen wirken zusätzlich.
- Es gilt immer die stärkere Reduktion (Minimum der Faktoren). Kein Taperfaktor hebt eine Sicherheitsreduktion auf.

**K-9 Plan-Check im Taper:** Auch der Long-Run-Schritt (+5 min) im Taper muss unterbleiben (siehe §9, B-2). Das
gehört entweder in denselben PR oder in einen direkt folgenden.

**K-10 Determinismus und Version:** Engine-Patch (z. B. 2.0.1), Konfigurationsversion unverändert, Abweichungen
dokumentiert.

**Akzeptanzkriterien:**

| # | Kriterium |
|---|---|
| T-1 | Für alle 4 Ziele × 7 Wettkampftage × 3 Basen gilt: Reduktion in [Rennen − 7, Rennen − 1] ≥ spezifizierte letzte Reduktion − 5 Prozentpunkte. Die Toleranz deckt Rundung auf Vorlagen-Varianten ab und ist selbst zu bestätigen. |
| T-2 | Marathon: Reduktion in [Rennen − 17, Rennen − 8] ≥ 27,5 % − 5 Prozentpunkte. |
| T-3 | Keine Woche und kein Tag hat mehr geplante Minuten als in 2.0.0 (deterministische Vergleichsmatrix 252/252/216 plus Taper-Matrix 4 × 7). |
| T-4 | Anzahl Einheiten pro Woche ≤ 2.0.0; keine neue Vorlage im Taper. |
| T-5 | Sicherheitszustände und Plan-Check-Reduktionen unverändert stärker oder gleich. |
| T-6 | Rennwoche am Montag: letzte 7 Tage −50 % (Marathon) bzw. die Distanz-Reduktion. |
| T-7 | Bestehende Pläne werden nicht stillschweigend geändert; nur neue Pläne bzw. eine Vorschau mit Bestätigung. |

**Abgrenzung:** keine Änderung von `config.ts`-Werten, keine Verträge, keine Migration. Der Fix ist unabhängig von
Paket A freigebbar (technischer Fehler).

---

## 4. P2 – A1: Definition einer beobachteten Woche

### 4.1 Heutige Engine-Definitionen (unverändert)

| Begriff | Engine heute | Quelle |
|---|---|---|
| Wochenblock | **gleitender** 7-Tage-Block, Block 0 = [heute − 7, heute − 1]; genau 4 Blöcke (28 Tage) | `weekBlocks`, C01 |
| Beobachteter Block | ≥ 1 gültiger Lauf (`coverage: "observed"`) | `weekBlocks` |
| Konsistenter Block | ≥ 2 Läufe (`consistencyHint.runsPerBlock = 2`); Konsistenzhinweis bei ≥ 3 solchen Blöcken | `config.ts` |
| Block ohne Lauf | `coverage: "unknown"` → `HISTORY_PARTIAL` | `assessBasis` |
| Bestätigte Pause | `readiness.confirmedBreakSince` ≤ Blockbeginn → `confirmedBreak` | `weekBlocks` |
| Gültiger Lauf | Lauf mit gültiger Dauer, nicht doppelt, nicht unbrauchbar, Tag ≤ heute | `observedRuns` |
| Angebrochene Woche | entfällt: Blöcke sind gleitend und immer vollständig | – |

### 4.2 Zu unterscheidende Fälle

| Fall | Erkennbar? | Vorschlag für die Zählung |
|---|---|---|
| Beobachtete Woche (≥ 1 gültiger Lauf) | ja | zählt als beobachtet |
| Konsistente Trainingswoche (≥ 2 Läufe) | ja | zählt als beobachtet und konsistent |
| Woche ohne aufgezeichnete Läufe | ja (`unknown`) | zählt **nicht** |
| Bestätigte Trainingspause | ja (`confirmedBreak`) | zählt nicht als beobachtet. Bei Pause ≥ 14 Tagen gilt bereits heute Stufe R (Wiedereinstieg) |
| Fehlende/unvollständige Synchronisation | **nicht unterscheidbar** von «keine Läufe» | zählt nicht. Der Hinweis nennt beide Möglichkeiten, ohne eine zu unterstellen |
| Zeitraum vor Beginn der Aufzeichnungen | nicht unterscheidbar | zählt nicht; keine Annahme «hat trainiert» |

### 4.3 Varianten der Wochenzählung (`minObservedWeeks` = 4)

| Variante | Regel | Vorteile | Nachteile |
|---|---|---|---|
| **V1** | 4 von 4 Blöcken mit ≥ 1 Lauf | einfach; nutzt vorhandene Felder | ein einzelner kurzer Lauf pro Woche gilt als ausreichend |
| **V2 (bevorzugt)** | 4 von 4 Blöcken mit ≥ 1 Lauf **und** ≥ 3 davon mit ≥ 2 Läufen (= heutiger Konsistenzhinweis) | verbindet Abdeckung und Regelmässigkeit; ohne neue Schwelle (nutzt `consistencyHint`) | Einsteiger mit 1 Lauf/Woche gelten dauerhaft als «kurze Historie»; das ist für die Renntempo-Sperre gewollt |
| V3 | 4 von 4 Blöcken mit ≥ 2 Läufen | streng | blockiert regelmässige 1-2-Läufer; doppelt so streng wie der Konsistenzhinweis |
| V4 | ≥ 3 von 4 Blöcken mit ≥ 1 Lauf | tolerant gegenüber einer Sync-Lücke | eine echte Lücke von 7 Tagen bleibt unentdeckt |

**Bevorzugt: V2** – **[S/P], nicht freigegeben.**
- Begründung: Die Sperre des Wettkampftempos soll an Regelmässigkeit gebunden sein, nicht an einzelne Läufe.
- V2 verwendet ausschliesslich schon bestehende Engine-Schwellen und führt keine neue Zahl ein.
- Hinweis: Mehr als 4 Wochen (z. B. 6 für den Marathon) wären erst mit einem grösseren Beobachtungsfenster möglich,
  also mit einer Engine-Änderung.

### 4.4 Behandlung von Sonderfällen (Vorschlag)

- **Angebrochene Wochen:** Es gibt keine. Blöcke sind gleitend und vollständig; der heutige Tag zählt nicht.
- **Fehlende Daten:** Ein Block ohne Lauf zählt nicht. Der Hinweistext lautet «Für einige Wochen liegen keine Läufe
  vor (Pause oder nicht synchronisiert)».
- **Bestätigte Pause:**
  - Sie zählt nicht als Trainingswoche, wird aber getrennt angezeigt («Pause bestätigt») und nicht als
    Datenlücke bezeichnet.
  - Nach einer Pause gilt die bestehende R-Logik vorrangig.
- **Bestätigung für die spätere Freigabe von Wettkampftempo (Vorschlag [S/P]):** Alle drei Bedingungen gelten
  gleichzeitig:
  1. V2 ist erfüllt.
  2. Mindestens **eine** vertragene Qualitätseinheit liegt vor: abgeschlossen, mit Feedback RPE ≤ 8, Erholung
     normal/frisch, keine Beschwerden, innerhalb von 28 Tagen. Das ist die heutige Definition `toleratedQuality`.
  3. Es gibt kein Lastsignal und keinen Check-in stop/hold/reduced.
- **Alternative:** zwei vertragene Qualitätseinheiten (wie `progressAfterToleratedOccurrences`). Strenger, verzögert
  das Wettkampftempo aber um mindestens eine Woche.

Keine Änderung der Engine-Definitionen; nur Vorschlag zur Prüfung unter SW-34.

---

## 5. P2 – Einheitlicher Status «Nicht beurteilt» für 5 km und 10 km

**Verbindliche Formulierung in beiden Dokumenten:**
- Für 5 km und 10 km definiert Paket A **keine** Mindestkorridore für die Wettkampfbereitschaft.
- Der Status lautet einheitlich **«Nicht beurteilt»**, nie automatisch «ausreichend».
- Bestehende Zeit-, Belastungs- und Sicherheitsprüfungen (`RACE_PREPARATION_GAP`, Deckel, Hülle, Check-in) bleiben
  unberührt.

**Geprüfte und korrigierte Stellen:**

| Dokument | Stelle |
|---|---|
| Entscheidungsentwurf | §3.2 Parameter und Akzeptanz; §3.3 Distanzen |
| Paket A | A2 «5 km / 10 km»; §3.1/§3.2 Tabellen; §4.2 F-11; §5 Praxisbeispiele; §6 Freigabematrix |
| Runner | `hypothetical.capacity` = «nicht beurteilt» |

---

## 6. P2 – Korrektur Q20 und gleichartige Formulierungen

### 6.1 Q20

- **Bisher:** «Hottenrott et al. 2016, *J Sci Med Sport* – S4-E01 · RCT, 42 Marathonläufer · Lauf-Geh-Strategie:
  gleiche Zeit, weniger Beschwerden», und als Beleg in der Kategorie «Expertenkonsens» geführt.
- **Korrigiert:**
  - **Referenz:** Hottenrott K, et al. Does a run/walk strategy decrease cardiac
    stress during a marathon in non-elite runners? *J Sci Med Sport* 2016;19(1):64–68.
    DOI [10.1016/j.jsams.2014.11.010](https://doi.org/10.1016/j.jsams.2014.11.010) ·
    [PMID 25467199](https://pubmed.ncbi.nlm.nih.gov/25467199/).
  - **Design:** randomisierte Studie mit Messwiederholung. **Population:** 42 nicht-elitäre Marathonläufer (22 m,
    20 w), Lauf-Geh-Strategie vs. durchgehendes Laufen **im Wettkampf**.
  - **Endpunkte:**
    - kardiale Biomarker (BNP, CK-MB, Myoglobin, cTnI);
    - Zielzeit;
    - selbstberichtete Muskelschmerzen und Ermüdung.
  - **Ergebnisse:**
    - Zielzeit: **kein statistisch signifikanter Zeitunterschied** (4:14:25 ± 0:19:51 vs. 4:07:40 ± 0:27:15 h;
      p = 0,377). Das ist **kein** Nachweis gleicher Leistung oder Gleichwertigkeit; die Studie war nicht als
      Äquivalenzstudie angelegt.
    - Biomarker: in beiden Gruppen ähnlich erhöht.
    - Muskelschmerzen und Ermüdung: in der Lauf-Geh-Gruppe geringer (p = 0,006).
  - **Einschränkungen:**
    - eine kleine Studie;
    - Wettkampf-, nicht Trainingssetting;
    - die Strategie war vom Protokoll vorgegeben;
    - Übertragung auf Einsteigertraining nur indirekt.
  - **Einordnung:** eine **einzelne RCT** und nur indirekte Evidenz. **Nicht** Expertenkonsens.
  - **Gelesen:** Abstract und Sekundärzusammenfassungen, Volltext nicht.

### 6.2 Weitere Stellen mit demselben Interpretationsfehler (korrigiert)

| Quelle | Bisherige Formulierung | Korrigiert |
|---|---|---|
| Q9 Buist 2008 | «10-%-Regel ohne Schutzwirkung» | «kein statistisch signifikanter Unterschied der Verletzungsrate (20,8 % vs. 20,3 %); eine Schutzwirkung ist nicht nachgewiesen» |
| Q17 Ramskov 2018 | «kein Unterschied im Verletzungsrisiko» bzw. «nicht gefährlicher» | «kein statistisch signifikanter Unterschied im Verletzungsrisiko; Gleichwertigkeit ist damit nicht belegt» |
| Q5 Fokkema 2020 | «**kein** Zusammenhang mit Verletzungen» | «kein statistisch nachgewiesener Zusammenhang mit Verletzungen» |
| Q15 Rosenblat 2025 | «keine generelle Überlegenheit» | «kein statistisch signifikanter Unterschied zwischen polarisiert und pyramidal (Subgruppe: Freizeitathleten eher pyramidal)» |
| Q2 Wang 2023 | «Formverlust bei ≤ 21 Tagen in Q2 nicht beobachtet» | «die Metaanalyse fand bei Tapern ≤ 21 Tagen keine signifikante Verschlechterung von VO2max und Laufökonomie; Formverlust ist damit nicht ausgeschlossen» |
| Q10 Videbæk 2015 | «die Anfängerstudie mit dem Höchstwert stammt aus einem Spezialkollektiv» | entfernt (nicht überprüft) |

---

## 7. P2 – Vollständiges Quellenverzeichnis (Q1–Q20)

**Prüfmethode:**
- Bibliografische Angaben über Websuche geprüft: PubMed, PMC, Verlag, DOAJ, institutionelle Repositorien.
- **Für keine der 20 Quellen wurde der Volltext gelesen.** Grundlage sind Abstracts sowie Zusammenfassungen in
  Suchergebnissen und Repositorien.
- Ein funktionierender DOI bestätigt nur die Existenz der Publikation, nicht die Interpretation. Keine formale
  GRADE-Bewertung.

Legende:
- «✔» = in dieser Prüfung bestätigt.
- «nicht bestätigt» = in den Prüfquellen nicht gefunden; der Wert wird bis zur Prüfung nicht verwendet.

| ID | Vollständige Referenz | DOI / PMID | Link | Studientyp | Population | Relevante Aussage | Einschränkungen | Gelesen | Unabhängig prüfbar | Nicht verifiziert |
|---|---|---|---|---|---|---|---|---|---|---|
| Q1 | Bosquet L, et al. Effects of tapering on performance: a meta-analysis. *Med Sci Sports Exerc* 2007;39(8):1358–1365 | PMID 17762369 ✔; DOI nicht bestätigt | [PubMed](https://pubmed.ncbi.nlm.nih.gov/17762369/) | Metaanalyse (27 Studien) | trainierte Ausdauerathleten verschiedener Sportarten | ≈ 2 Wochen, Volumen −41–60 %, Intensität und Frequenz erhalten → grösster Effekt | Sportarten heterogen; wenig Freizeitläufer | Abstract | Kernaussage im Abstract | Effektgrössen je Subgruppe |
| Q2 | Wang Z, et al. Effects of tapering on performance in endurance athletes: a systematic review and meta-analysis. *PLoS One* 2023;18(5):e0282838 | DOI [10.1371/journal.pone.0282838](https://doi.org/10.1371/journal.pone.0282838) ✔; PMID 37163550 ✔ | [PMC10171681](https://pmc.ncbi.nlm.nih.gov/articles/PMC10171681/) | Metaanalyse (14 Studien) | Ausdauerathleten | Zeitfahrleistung verbessert (SMD −0,45); Taper ≤ 21 Tage, −41–60 %, Intensität und Frequenz erhalten; VO2max/Ökonomie ohne signifikante Änderung | wenige Studien, überwiegend Männer | Abstract | Kernaussage | vollständige Autorenliste |
| Q3 | Smyth B, Lawlor A. Longer disciplined tapers improve marathon performance for recreational runners. *Front Sports Act Living* 2021;3:735220 | DOI [10.3389/fspor.2021.735220](https://doi.org/10.3389/fspor.2021.735220) ✔ | [PMC8506252](https://pmc.ncbi.nlm.nih.gov/articles/PMC8506252) | Beobachtung (Trainingsdaten) | 158 117 Freizeit-Marathonläufer | strikte 3-Wochen-Taper mit besseren Zielzeiten assoziiert | Beobachtung, Selbstselektion, keine Kausalität | Abstract | Kernaussage | Effektgrösse in Minuten |
| Q4 | Doherty C, Keogh A, Davenport J, Lawlor A, Smyth B, Caulfield B. An evaluation of the training determinants of marathon performance: a meta-analysis with meta-regression. *J Sci Med Sport* 2020;23(2):182–188 | DOI [10.1016/j.jsams.2019.09.013](https://doi.org/10.1016/j.jsams.2019.09.013) ✔; PMID 31704026 ✔ | [PubMed](https://pubmed.ncbi.nlm.nih.gov/31704026/) | Metaanalyse/Metaregression (85 Studien, 137 Kohorten) | Marathonläufer, 25 % Frauen | Wochendistanz, Läufe/Woche, Spitzenwoche mit schnellerer Zeit assoziiert | überwiegend Beobachtungsdaten; keine Dosisgrenze | Abstract | Kernaussage | Koeffizienten |
| Q5 | Fokkema T, van Damme A, Fornerod M, de Vos RJ, Bierma-Zeinstra S, van Middelkoop M. Training for a (half-)marathon: Training volume and longest endurance run related to performance and running injuries. *Scand J Med Sci Sports* 2020;30(9):1692–1704 | DOI [10.1111/sms.13725](https://doi.org/10.1111/sms.13725) ✔ | [PMC7496388](https://pmc.ncbi.nlm.nih.gov/articles/PMC7496388) | prospektive Kohorte (INSPIRE) | 556 HM-, 441 M-Teilnehmende | HM: > 32 km/Woche, längster Lauf > 21 km → schneller; M: < 40 km/Woche → langsamer, > 65 km → schneller; kein statistisch nachgewiesener Zusammenhang mit Verletzungen | Beobachtung, Selbstbericht | Abstract | HM-Werte, M-Wochenwerte | **M «längster Lauf < 25 km → langsamer»**: in dieser Prüfung nicht erneut im Abstract gefunden; vor Verwendung im Volltext prüfen |
| Q6 | Frandsen JSB, et al. How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study. *Br J Sports Med* 2025;59(17):1203–1210 | DOI [10.1136/bjsports-2024-109380](https://doi.org/10.1136/bjsports-2024-109380) ✔; PMID 40623829 ✔ | [PMC12421110](https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110) | prospektive Kohorte | ≈ 5 200 Läufer | Einzellauf > 10 % über dem längsten Lauf der letzten 30 Tage mit mehr Überlastungsverletzungen assoziiert (HRR 1,64 bei > 10–30 %); Wochenvergleich nicht signifikant | Beobachtung, Selbstbericht, explorativ | Abstract und Sekundärzusammenfassung | HRR-Werte | vollständige Autorenliste |
| Q7 | Nielsen RO, et al. Excessive progression in weekly running distance and risk of running-related injuries: an association which varies according to type of injury. *J Orthop Sports Phys Ther* 2014;44(10):739–747 | DOI [10.2519/jospt.2014.5164](https://doi.org/10.2519/jospt.2014.5164) ✔; PMID nicht bestätigt | [AAU](https://vbn.aau.dk/da/publications/excessive-progression-in-weekly-running-distance-and-risk-of-runn) | prospektive Kohorte, 1 Jahr | 874 Laufanfänger | > 30 % Steigerung über 2 Wochen: Tendenz zu mehr distanzbezogenen Verletzungen (HR 1,59; 95 %-KI 0,96–2,66; p = 0,07) | nicht signifikant; explorativ | Abstract | HR und KI | – |
| Q8 | Damsted C, Parner ET, Sørensen H, Malisoux L, Hulme A, Nielsen RO. The association between changes in weekly running distance and running-related injury: preparing for a half marathon. *J Orthop Sports Phys Ther* 2019;49(4):230–238 | DOI [10.2519/jospt.2019.8541](https://doi.org/10.2519/jospt.2019.8541) ✔; PMID nicht bestätigt | [LIH](https://researchportal.lih.lu/en/publications/the-association-between-changes-in-weekly-running-distance-and-ru/) | prospektive Kohorte, 14 Wochen, GPS | 261 HM-Vorbereitende (Zahl aus früherer Prüfung) | 20–60 % Steigerung vs. < 20 %: höheres Risiko nach 21 Tagen (RD 22,6 %), nicht nach 56/91 Tagen | Beobachtung, nur ein Zeitpunkt signifikant | Abstract | RD 22,6 % | Stichprobengrösse in dieser Prüfung nicht erneut bestätigt |
| Q9 | Buist I, Bredeweg SW, van Mechelen W, Lemmink KA, Pepping GJ, Diercks RL. No effect of a graded training program on the number of running-related injuries in novice runners: a randomized controlled trial. *Am J Sports Med* 2008;36(1):33–39 | PMID 17940147 (aus Referenzliste, nicht direkt bestätigt); DOI nicht bestätigt | [RUG](https://research.rug.nl/en/publications/no-effect-of-a-graded-training-program-on-the-number-of-running-r/) | RCT (GRONORUN) | 532 Laufanfänger | 13-Wochen-Programm nach 10-%-Regel vs. 8-Wochen-Standard: 20,8 % vs. 20,3 %, kein statistisch signifikanter Unterschied | kurze Zieldistanz; kein Äquivalenznachweis | Abstract | Raten | PMID/DOI |
| Q10 | Videbæk S, Bueno AM, Nielsen RO, Rasmussen S. Incidence of running-related injuries per 1000 h of running in different types of runners: a systematic review and meta-analysis. *Sports Med* 2015;45(7):1017–1026 | DOI [10.1007/s40279-015-0333-8](https://doi.org/10.1007/s40279-015-0333-8) ✔; PMID 25951917 ✔ | [PMC4473093](https://pmc.ncbi.nlm.nih.gov/articles/PMC4473093/) | systematischer Review und Metaanalyse | prospektive Kohorten und RCTs, verschiedene Läufertypen | Anfänger 17,8 (16,7–19,1) vs. Freizeitläufer 7,7 (6,9–8,7) Verletzungen/1000 h | heterogene Definitionen | Abstract | Raten und KI | – |
| Q11 | Vickers AJ, Vertosick EA. An empirical study of race times in recreational endurance runners. *BMC Sports Sci Med Rehabil* 2016;8:26 | DOI [10.1186/s13102-016-0052-y](https://doi.org/10.1186/s13102-016-0052-y) ✔; PMID 27570626 ✔ | [PMC5000509](https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509) | Beobachtung (Online-Befragung), Modellbildung | 2 303 Freizeitläufer | Riegel bis HM gut kalibriert; Marathon ≥ 10 min zu schnell bei der Hälfte; Modelle mit Vorleistungen besser (MSE 381 vs. 228/208) | Selbstselektion, Selbstbericht | Abstract | Kernaussage | – |
| Q12 | Keogh A, et al. Prediction equations for marathon performance: a systematic review. *Int J Sports Physiol Perform* 2019;14(9):1159–1169 | DOI [10.1123/ijspp.2019-0360](https://doi.org/10.1123/ijspp.2019-0360) ✔; PMID 31575820 ✔ | [PubMed](https://pubmed.ncbi.nlm.nih.gov/31575820/) | systematischer Review | 36 Studien, 114 Gleichungen | kein universell bestes Modell; Gütemasse uneinheitlich (r² 0,10–0,99) | Heterogenität | Abstract | Kernaussage | vollständige Autorenliste |
| Q13 | Tanda G. Prediction of marathon performance time on the basis of training indices. *J Hum Sport Exerc* 2011;6(3):511–520 | DOI [10.4100/jhse.2011.63.05](https://doi.org/10.4100/jhse.2011.63.05) ✔ | [RUA](https://rua.ua.es/dspace/handle/10045/18930) | Beobachtung | 22 Läufer, 46 Marathons (167–216 min) | Marathontempo aus Wochenumfang und Trainingstempo der letzten 8 Wochen (SEE ≈ 4 min) | klein, schnellere Läufer | Abstract | Kernaussage | – |
| Q14 | Casado A, González-Mohíno F, González-Ravé JM, Foster C. Training periodization, methods, intensity distribution, and volume in highly trained and elite distance runners: a systematic review. *Int J Sports Physiol Perform* 2022;17(6):820–833 | DOI [10.1123/ijspp.2021-0435](https://doi.org/10.1123/ijspp.2021-0435) ✔; PMID 35418513 ✔ | [PubMed](https://pubmed.ncbi.nlm.nih.gov/35418513/) | systematischer Review (10 Artikel) | hochtrainierte und Elite-Distanzläufer | überwiegend pyramidal; Marathonläufer eher pyramidal | Elite, nicht Freizeit | Abstract | Kernaussage | – |
| Q15 | Rosenblat MA, et al. Which training intensity distribution intervention will produce the greatest improvements in maximal oxygen uptake and time-trial performance in endurance athletes? A systematic review and network meta-analysis of individual participant data. *Sports Med* 2025;55(3):655–673 | DOI [10.1007/s40279-024-02149-3](https://doi.org/10.1007/s40279-024-02149-3) ✔; PMID 39888556 **nicht bestätigt** | [Springer](https://link.springer.com/article/10.1007/s40279-024-02149-3) | IPD-Netzwerk-Metaanalyse (13 Studien, 348 Athleten) | Ausdauerathleten | polarisiert vs. pyramidal: kein statistisch signifikanter Unterschied (VO2max, Zeitfahren); Subgruppe: Freizeitathleten eher pyramidal | kleine Gesamtstichprobe | Abstract | Kernaussage | PMID; vollständige Autorenliste |
| Q16 | Esteve-Lanao J, Foster C, Seiler S, Lucia A. Impact of training intensity distribution on performance in endurance athletes. *J Strength Cond Res* 2007;21(3):943–949 | DOI [10.1519/R-19725.1](https://doi.org/10.1519/R-19725.1) ✔; PMID nicht bestätigt | [UCM](https://produccioncientifica.ucm.es/documentos/6038dab085382a6b3d7bb473) | RCT, ≈ 5 Monate | 12 subelitäre Läufer | 80,5 % vs. 66,8 % Zone 1 bei ≈ 8 % hoher Intensität → grössere Verbesserung (−157 s vs. −121,5 s) | sehr klein; keine Freizeitläufer | Abstract | Werte | – |
| Q17 | Ramskov D, Rasmussen S, Sørensen H, Parner ET, Lind M, Nielsen RO. Run Clever – no difference in risk of injury when comparing progression in running volume and running intensity in recreational runners: a randomised trial. *BMJ Open Sport Exerc Med* 2018;4(1):e000333 | DOI [10.1136/bmjsem-2017-000333](https://doi.org/10.1136/bmjsem-2017-000333) ✔; PMID 29527322 (laut Index, nicht direkt bestätigt) | [BMJ](https://bmjopensem.bmj.com/content/4/1/e000333.abstract) | RCT | Freizeitläufer | Progression der Intensität vs. des Umfangs: kein statistisch signifikanter Unterschied im Verletzungsrisiko | kein Äquivalenznachweis; Begleitpublikation JOSPT 2018;48(10):740–748 (DOI 10.2519/jospt.2018.8062) | Abstract | Kernaussage | Stichprobengrösse, PMID |
| Q18 | Knopp M, Appelhans D, Schönfelder M, Seiler S, Wackerhage H. Quantitative analysis of 92 12-week sub-elite marathon training plans. *Sports Med Open* 2024;10:50 | DOI [10.1186/s40798-024-00717-5](https://doi.org/10.1186/s40798-024-00717-5) ✔ | [PMC11065819](https://pmc.ncbi.nlm.nih.gov/articles/PMC11065819/) | Dokumentenanalyse | 92 veröffentlichte Pläne | pyramidal; Wochenumfang ≈ 108 / 59 / 43 km nach Gruppe | **keine** Wirksamkeitsstudie; nicht begutachtete Quellen; Interessenbindung (Autorin bei einem Sportartikelhersteller) | Abstract | Kernaussage | – |
| Q19 | Bell L, Strafford BW, Coleman M, Androulakis Korakakis P, Nolan D. Integrating deloading into strength and physique sports training programmes: an international Delphi consensus approach. *Sports Med Open* 2023;9:87 | DOI [10.1186/s40798-023-00633-0](https://doi.org/10.1186/s40798-023-00633-0) ✔ | [PMC10511399](https://pmc.ncbi.nlm.nih.gov/articles/PMC10511399/) | Delphi-Konsens | Trainer im Kraft-/Physiquesport | Konsensdefinition Deload; optimale Integration unbekannt | **nicht Laufen**; nur Analogie | Abstract | Definition | – |
| Q20 | Hottenrott K, et al. Does a run/walk strategy decrease cardiac stress during a marathon in non-elite runners? *J Sci Med Sport* 2016;19(1):64–68 | DOI [10.1016/j.jsams.2014.11.010](https://doi.org/10.1016/j.jsams.2014.11.010) ✔; PMID 25467199 ✔ | [PubMed](https://pubmed.ncbi.nlm.nih.gov/25467199/) | randomisierte Studie (Messwiederholung) | 42 nicht-elitäre Marathonläufer | siehe §6.1: kein statistisch signifikanter Zeitunterschied; weniger Muskelschmerz/Ermüdung | Wettkampfsetting; klein; Strategie vorgegeben | Abstract | Werte | vollständige Autorenliste |

**Konsequenzen für die Dokumente:**
- Der Marathon-Bezug «längster Lauf < 25 km» (Q5) wird bis zur Volltextprüfung als **nicht verifiziert**
  gekennzeichnet. Er begründet keinen Parameter. Die A2-Werte sind ohnehin Produktheuristik.
- Der Konflikt mit den Long-Run-Deckeln (F-2) bleibt als Vorsichtsprinzip bestehen.

---

## 8. A2/A4 – Erreichbarer Trainingsumfang

### 8.1 Begriffe

| Begriff | Definition | Quelle in der Engine |
|---|---|---|
| Aktuell geplante Belastung | Minuten und Long Run des generierten Plans; flach auf Basisniveau | `generateScientificPlan` |
| Tatsächlich absolvierte Belastung | beobachtete Läufe der letzten 28/30 Tage | `assessBasis` |
| Theoretische Obergrenze | Deckel: absoluter Long-Run-Deckel je Ziel und Stufe, persönlicher Faktor 1,10 auf D30/L30, Wochenhülle 1,05 × Basis | `longRunCaps`, `config.ts` |
| Bedingt erreichbare Entwicklung | was die heutigen Plan-Check-Regeln bei voller Verträglichkeit maximal vorschlagen | `adaptScientificPlan` |
| Bestätigte Progression | tatsächlich bestätigte Vorschauen | Planhistorie |

### 8.2 Prüfung der bisherigen Rechnung

- **Bisher (Paket A §5):** «+5 min Long Run pro 2 Belastungswochen bis zum Deckel». Diese Rechnung entspricht
  **nicht** den Plan-Check-Regeln.
- **Tatsächliche Regel** (`adapt.ts`):
  - Ein Long-Run-Schritt setzt **die nächste offene** Long-Run-Einheit auf ihre **geplante** Dauer + 5 min, sofern:
    - zwei vertragene, abgeschlossene Long Runs mit mindestens dieser Dauer in 28 Tagen vorliegen;
    - der Check-in frisch ist und weder Lastsignal noch Ermüdungsvorsicht besteht;
    - die Stufe E/X ist und keine Qualitätsprogression im selben Check ansteht;
    - die Zieldauer als Variante existiert und unter dem Deckel liegt.
  - Alle späteren Long Runs bleiben auf der Plandauer. Der nächste Check rechnet wieder ab der Plandauer.
  - **Die Schritte summieren sich nicht.**

### 8.3 Simulation (echter Planer + Plan-Check, `results.json` → `longitudinal`)

**Annahmen (idealisiert, ausdrücklich):**
- Plan-Check jeden Montag;
- jede Einheit exakt wie geplant gelaufen;
- Feedback RPE 3/6, Erholung normal, keine Beschwerden;
- Check-in «frisch»;
- **jede Vorschau bestätigt**;
- keine Zusatzlast über die Profilangaben hinaus.

Die Ergebnisse sind damit eine **Obergrenze unter den heutigen Regeln**, keine Prognose.

| Profil | Plan-Long-Run (max) | höchster Long Run nach allen bestätigten Schritten (Belastungswochen) | höchste Wochenminuten (Belastungswochen) |
|---|---|---|---|
| 5K-2 | 55 | 55 | 150 |
| 10K-1 | 40 | 40 | 108 |
| 10K-3 | 70 | 70 | 183 |
| HM-1 | 50 | **50** (Deckel → `LONG_RUN_CAP`) | 110 |
| HM-2 | 90 | **95** | 190 |
| HM-3 | 110 | 110 | 260 |
| M-1 | 45 | **45** (Deckel) | 80 |
| M-2 | 105 | **110** | 185 |
| M-3 | 150 | **155** | 290 |

Stufe-I-Profile (5K-1, 10K-2) erhalten keine Wachstumsvorschläge (`canGrow` nur für E/X).

### 8.4 Berücksichtigte Einflüsse

| Einfluss | Wirkung heute |
|---|---|
| Zwei bestätigte verträgliche Ausführungen | nötig; Feedback fehlt → kein Schritt |
| Entlastung | Plan-Long-Run −20 %. Ein Schritt wird **trotzdem** vorgeschlagen (§9 B-2) |
| Taperbeginn | ein Schritt wird **trotzdem** vorgeschlagen (§9 B-2) |
| Persönliche und absolute Deckel | begrenzen (HM-1, M-1: `LONG_RUN_CAP`) |
| Wochenhülle | Lastsignal `WEEK_BUDGET_REVIEW` blockiert Wachstum (M-1: 5 Signale, §9 B-3) |
| Fehlende Rückmeldungen | kein Schritt |
| Angebrochene Wochen | Plan-Check mit gleitenden Fenstern; erste Planwoche angebrochen |
| Zusatzsport | über Kalenderkonflikte; begrenzt Qualität, nicht den Long-Run-Schritt |
| stop/hold/reduced | kein Wachstum (`allowsDemanding`) |

### 8.5 Konsequenz für A2 und A4

- **A2:**
  - Die Ampel verwendet als «erreichbar» künftig das Ergebnis dieser Simulation (bzw. dieselbe Logik
    deterministisch nachgebildet) und nicht mehr die vereinfachte Rechnung.
  - Unter heutigen Regeln ist das praktisch der **aktuelle Plan-Long-Run + höchstens 5 min**.
  - Die Ampel ist damit eine Momentaufnahme der aktuellen Basis, solange keine kumulative Progression freigegeben ist
    (Bausteine `long_run_progression`, `basis_rebasing`, `weekly_volume_progression`, Welle 3).
  - Ergebnis: HM-1 und M-2 werden strenger eingestuft (§2.4).
- **A4:**
  - Ein Korridor «bis etwa X min bis Woche Y» ist unter heutigen Regeln **nicht** begründbar, weil die Engine keine
    kumulative Steigerung vorschlägt.
  - **Neue Empfehlung:** Bis zur Freigabe einer kumulativen Progression zeigt A4 nur «Der Long Run kann nach zwei gut
    vertragenen Läufen einmalig um 5 Minuten verlängert werden; weitere Steigerungen sind in dieser Version nicht
    vorgesehen.»
  - Die Formulierung mit X/Y wird erst mit Welle 3 relevant.
- **Darstellung:** Jede Zahl zu «erreichbar» wird als **«hypothetische Obergrenze unter heutigen Regeln, bei voller
  Verträglichkeit»** bezeichnet, nie als Engine-Prognose.

---

## 9. Zusätzliche technische Beobachtungen (nicht im Review genannt; zur Prüfung, nicht umgesetzt)

| ID | Beobachtung | Belege | Risiko | Vorschlag |
|---|---|---|---|---|
| **B-1** | Long-Run-Schritte summieren sich nicht (§8.2) | `adapt.ts`; Simulation | kein Sicherheitsrisiko; aber «Progression» ist faktisch auf +5 min begrenzt (Befund F2/RC-01 bleibt bestehen) | Fachentscheid SW-29 (Welle 3), kein Fix |
| **B-2** | Long-Run-Schritt +5 min auch in **Entlastungs- und Taperwochen** | Simulation (`results.json` → `longitudinal.stepsInDeloadOrTaper`): bei 9 von 12 Profilen (alle E/X-Profile mit Long Run) werden +5-min-Schritte für Entlastungs- oder Taperwochen vorgeschlagen, z. B. HM-2 an 5, M-1/M-2/M-3 an je 6 Plan-Check-Daten | widerspricht «keine Steigerung im Taper»; geringe Lasterhöhung | technische Korrektur zusammen mit F6 (K-9): kein Schritt in Entlastungs-/Taperwoche |
| **B-3** | Das 7-Tage-Lastsignal zählt [heute − 7, heute] = **8 Kalendertage** | `adapt.ts` (`w7`); M-1: 5 × `WEEK_BUDGET_REVIEW` bei planmässigem Laufen | falsch-positive Lastsignale → Wachstum blockiert und Einheiten reduziert (konservativ) | technische Prüfung; Fenster auf 7 Tage abstimmen (eigener PR, Vergleichsmatrix) |

---

## 10. Auswirkungen auf Paket A (Zusammenfassung)

| Entscheidung | Änderung |
|---|---|
| A1 SW-34 | Wochendefinition präzisiert, bevorzugt V2 (§4) |
| A2 SW-30/SW-04 | «erreichbar» = Simulation unter heutigen Regeln (§8); 5/10 km «Nicht beurteilt»; Q5-Marathonwert nicht verifiziert |
| A3 MED-19 | unverändert; betrifft jetzt im Beispielsatz M-1 und HM-1 |
| A4 SW-29 c/e | Korridor-Anzeige auf «einmalig +5 min» reduziert; X/Y erst mit Welle 3. **F6-Fix und B-2 werden Pilotvoraussetzung** |
| A5 SW-10 | unverändert (Bestätigung); K-7: Entlastung vor Taper bleibt Fachfrage |
| A6 SW-12 | **keine pauschale Bestätigung**; Parameter unverändert bis zur Freigabe; F6 als technischer Pflichtpunkt vor dem Marathon-Pilot |
| A7 SW-31 | unverändert |
