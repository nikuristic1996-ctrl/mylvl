# Coach Peki 2.0 – Freigaberegister

Stand: 25.12.2026 (PO-Entscheide PE-1 bis PE-7 nachgetragen) · Code-Stand `main` `1dba971` · [Evidenzprüfung](CP_SCIENTIFIC_EVIDENCE_REVIEW.md) · [Entscheidungsvorlage](CP_SCIENTIFIC_APPROVAL_DECISIONS.md)

> **Keine Freigabe.** Dieses Dokument bereitet Entscheide vor. Es erteilt keine wissenschaftliche, medizinische oder
> Foundation-Freigabe. Die Quellenbewertung stammt von einer KI und ersetzt keine Fachperson (Entscheid D13 A).
> Scientific bleibt ausgeschaltet.

> **Nachtrag 28.12.2026 (keine Freigabe):** Umgesetzt nach PO-Auftrag: SW-08/SW-34 – Stufen E und X nur mit dokumentierter
> Historie und wiederholt erreichtem langem Lauf; SW-P2-03 – „≥ 2 × erreicht“ gilt auch für den Planstart. Die fachliche Bestätigung
> steht weiter aus, siehe [CP_SCIENTIFIC_BASIS_CORRECTION.md](CP_SCIENTIFIC_BASIS_CORRECTION.md).

> **Nachtrag 29.12.2026 (keine Freigabe):** Neuer H-Kandidat `recentLoadReturn` (4 Wochen, 1,10, 75 min; nur Reduktionen) zu SW-P2-02 und
> der Rückkehr nach Pausen. Er braucht dieselbe fachliche Bestätigung wie die übrigen Werte, siehe
> [CP_SCIENTIFIC_PROGRESSION_STAGE1.md](CP_SCIENTIFIC_PROGRESSION_STAGE1.md). Alle Sperren bestehen weiter.

## 1. Überblick

| Kategorie | Total | davon aktiv offen | Bemerkung |
|---|---|---|---|
| Sportwissenschaft (SW) | 62 | 59 | 34 Basis, 11 Paket 2, 11 Paket 3, 6 Paket 4; SW-27 und SW-28 ruhen; SW-09 formell geschlossen (PE-7) |
| Medizin (MED) | 23 | 22 | 19 Basis, 3 Paket 3, 1 Paket 4; MED-18 ruht |
| Foundations | 13 | 13 | hängen vollständig an SW/MED-Freigaben und an leeren Parametern |
| Produktentscheide (PE) | 7 | 0 | alle sieben am 25.12.2026 vom Product Owner bestätigt (Abschnitt 8) |

- **Erteilt ist keine einzige** fachliche Freigabe. Die PO-Entscheide PE-1 bis PE-7 sind Produktentscheide und ersetzen keine Fachfreigabe. Im Code sind `DOCUMENTED_APPROVALS`, `ENABLED_FOUNDATIONS` und
  `PACKAGE2/3/4_DOCUMENTED_APPROVALS` leer.
- SW-31a gehört zu SW-31 und wird nicht separat gezählt.
- **(P)** = für den persönlichen Pilot verlangt (Entscheid D8 B): 23 SW-Punkte (ursprünglich 24; SW-09 ist durch PE-7 formell geschlossen) und alle 18 aktiven MED-Basispunkte.
- Die Basispunkte SW-01 bis SW-34 und MED-01 bis MED-19 stammen aus den Prüfkatalogen in [PR 74](https://github.com/nikuristic1996-ctrl/mylvl/pull/74). Dieser PR ist nicht
  gemergt und wurde nur gelesen (Stand `77f4aa9`).

### So liest du die Tabellen

- **Begründung:** Kürzel wie C5 verweisen auf die Regelbewertung in der [Evidenzprüfung](CP_SCIENTIFIC_EVIDENCE_REVIEW.md) (dort Begründung, Übertragbarkeit, Grenzen).
  Der Buchstabe in Klammern ist die Evidenzklasse A bis E.
- **Quellen:** L- und P-Nummern stehen im Quellenregister desselben Dokuments.
- **Quellenprüfung:** Anzahl Quellen je Prüftiefe. «Frühere Phase» heisst: frühere Dokumente nennen einen gelesenen
  Volltext, das wurde hier nicht nachgeprüft.
- **Gruppe:** Entscheidungsgruppe G1 bis G7 in der [Entscheidungsvorlage](CP_SCIENTIFIC_APPROVAL_DECISIONS.md).
- Drei Arten von Entscheiden bleiben getrennt: **SW** beurteilt eine sportwissenschaftliche Fachperson, **MED** eine
  ärztliche, **PE** entscheidet der Product Owner. Ein PO-Entscheid ersetzt nie eine Fachfreigabe.

## 2. Sportwissenschaft: Basis-Engine und Paket 1

| ID | Paket | Foundation | Implementierte Regel | Schwellenwerte | Begründung: Regel (Klasse) | Quellen | Quellenprüfung | Sicherheit | Abhängig von | Offene Entscheidung | Instanz | Gruppe |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| SW-01 **(P)** | Basis | `basis_rebasing`, `short_history` | Beobachtungsfenster der Historie | 28 Tage; ≥ 2 gedeckte Blöcke; konsistent 3 × ≥ 2 Läufe; L30/D30 30 Tage | A1 (C) | L01 | Volltext: 1 | mittel | SW-34, SW-P2-01 | Fenster bestätigen | Sportwissenschaft | G2 |
| SW-02 **(P)** | Basis | `long_run_progression` | Signal bei Distanzsprung eines Einzellaufs | > 1,10 × längster Lauf der letzten 30 Tage | C4 (B) | L01 | Volltext: 1 | hoch | SW-03, MED-P3-2, MED-P3-3 | Schwelle und Text bestätigen | Sportwissenschaft | G4 |
| SW-03 **(P)** | Basis | `long_run_progression` | Persönlicher Deckel für den langen Lauf | 1,10 × Distanz und 1,10 × Dauer | C5 (B) | L01 | Volltext: 1 | hoch | SW-02, SW-P3-04 | Doppelten Deckel bestätigen | Sportwissenschaft | G4 |
| SW-04 **(P)** | Basis | `goal_capacity_check` | Absolute Deckel für den langen Lauf je Ziel und Stufe | 5 km 45/75/90 min, 10 km 50/90/105, HM 60/120/145, M 60/150/180; km-Deckel 6–32 | C8 (C) | L03, L07, L21 | Volltext: 2; Abstract: 1 | mittel | SW-29, SW-30 | Grenze für langsame Marathonläufer beurteilen | Sportwissenschaft | G4 |
| SW-05 **(P)** | Basis | `race_specific_quality` | Dosis und Häufigkeit der Qualität | 1 Einheit/7 Tage; Einstieg ≤ 9 min; E 20/25, X 30/40 min | B3 (C), D5 (C) | L54, L49, L27 | frühere Phase: 1; Abstract: 2 | mittel | SW-08, SW-32 | Dosis bestätigen | Sportwissenschaft | G5 |
| SW-06 | Basis | – | Zweite Qualitätseinheit Stufe X, abgeschaltet | `REVIEW_REQUIRED` | D5 (C) | L27, L49, L54 | Abstract: 2; frühere Phase: 1 | mittel | SW-05 | Abgeschaltet lassen | Sportwissenschaft | G5 |
| SW-07 **(P)** | Basis | `long_run_progression` | Steigerung nach vertragenen Ausführungen | 2 in 28 Tagen; + 5 min lang oder eine Stufe Qualität | C9 (C), D6 (C) | L01, L10, L27 | Volltext: 2; Abstract: 1 | mittel | SW-29, SW-P3-02 | Bestätigen (D12 B) | Sportwissenschaft | G4 |
| SW-08 **(P)** | Basis | `beginner_plan` | Stufen und Anfängerzugang | E 75 min/Woche + 35 min; X 12 Wochen + 90 min | B2 (C), B3 (C) | L54, L49 | frühere Phase: 1; Abstract: 1 | mittel | SW-33, SW-34 | Schwellen bestätigen | Sportwissenschaft | G3 |
| SW-09 | Basis | – | Fussball als Planungsfaktor: **im aktuellen Code nicht mehr wirksam** | – | – | – | keine Trainingsregel; Produkt- bzw. Fachurteil | gering | Entscheid E-K1/E-RO3 (nur Laufen) | **Formell geschlossen (PE-7, 25.12.2026)**; keine sportwissenschaftliche Freigabe, Kenntnisnahme Sportwissenschaft | PO (formell) | G7 |
| SW-10 **(P)** | Basis, P1 | `deload_and_taper` | Entlastungswoche | jede 4. Belastungswoche, − 20 % | E1 (C) | L10, L14, L16 | Volltext: 2; teilweise: 1 | gering | SW-12, SW-P2-01 | Rhythmus bestätigen | Sportwissenschaft | G6 |
| SW-11 | Basis | – | Unterbrechung | 7 Tage Prüfung, 14 Tage Neuaufbau (Stufe R) | E5 (B) | L11, L55, L76 | Volltext: 1; frühere Phase: 1; Suchergebnis: 1 | mittel | SW-P2-06, MED-06 | Fristen bestätigen | Sportwissenschaft | G6 |
| SW-12 **(P)** | Basis, P1 | `deload_and_taper` | Taper | 7 T −30 %; 7 T −35 %; 10 T −40 %; 17 T −27,5/−50 % | E2 (A), E3 (B), E4 (C) | L05, L04, L57, L07 | Volltext: 3; Abstract: 1 | gering | SW-13 | Werte bestätigen | Sportwissenschaft | G6 |
| SW-13 **(P)** | Basis, P1 | `deload_and_taper` | Trainingsphasen | 5 km 2-3-2 bis M 5-6-5 Wochen | E6 (C) | L19, L75 | teilweise: 1; Abstract: 1 | gering | SW-12, SW-P2-10 | Phasen bestätigen | Sportwissenschaft | G6 |
| SW-14 **(P)** | Basis | `race_specific_quality` | Einheitenbibliothek W01–W24 mit Gefühlswerten | siehe Framework S4 | B1 (C), D5 (C), D6 (C), D8 (C) | L06, L13, L71, L27, L49, L54, L52, L75 | Volltext: 2; Abstract: 5; frühere Phase: 1 | mittel | SW-05, SW-24 | Vorlagen durchsehen | Sportwissenschaft | G5 |
| SW-15 **(P)** | Basis | `pace_from_reference` | Tempobereiche der Basis | locker ± 4 %, Wettkampf ± 2,5 %, 56 Tage | D2 (B), D7 (C), A6 (C) | L58, L59, L15, L02, L08, L11, L76 | Abstract: 2; Volltext: 4; Suchergebnis: 1 | mittel | SW-31, SW-P4-02 | Bänder bestätigen | Sportwissenschaft | G5 |
| SW-16 | Basis | – | Einstufung der Evidenz | Codes E/K/H, heute alle H | – | – | keine Trainingsregel; Produkt- bzw. Fachurteil | gering | alle SW | Quellenprüfung bestätigen | Sportwissenschaft | G7 |
| SW-17 **(P)** | Basis | – | Beispielpläne, Befunde F1–F8 | Simulationen | C8 (C), D4 (B), B6 (C) | L03, L07, L21, L12, L17, L26, L45 | Volltext: 3; Abstract: 2; teilweise: 1; Suchergebnis: 1 | mittel | SW-29, SW-33 | Pläne neu beurteilen (Stand nach Paket 1–4) | Sportwissenschaft | G7 |
| SW-18 | Basis | `short_history` | Datenqualität und Quellen | 6 min/km ohne Tempoangabe | A3 (D), A5 (C) | keine | keine Quelle vorhanden | gering | SW-34 | Bestätigen | Sportwissenschaft | G2 |
| SW-19 **(P)** | Basis | `beginner_plan`, `short_history` | Verhalten bei fehlenden Daten | 75 min/Woche Vorgabe, Gehen-Laufen | A5 (C), B1 (C) | L06, L13, L71 | Volltext: 2; Abstract: 1 | mittel | SW-33 | Vorgabe bestätigen | Sportwissenschaft | G2 |
| SW-20 | Basis | `short_history` | Verhalten bei Widersprüchen | beobachtet schlägt Selbstangabe | A3 (D), A4 (C) | keine | keine Quelle vorhanden | mittel | SW-34 | Bestätigen | Sportwissenschaft | G2 |
| SW-21 **(P)** | Basis | `weekly_volume_progression` | Gleichmässiger Umfang, Wochenrahmen | × 1,05; Hinweis langer Lauf 45 % | C1 (C), C10 (C) | L01, L53, L72, L10 | Volltext: 2; Abstract: 2 | mittel | SW-29, MED-P3-1 | Bestätigen (D12 B) | Sportwissenschaft | G4 |
| SW-22 **(P)** | Basis | – | Lockerer Lauf und Erholungslauf | I 15–30, E 20–50, X 25–60 min; Erholung 20–25 | D2 (B), D3 (C) | L58, L59, L15, L18 | Abstract: 2; Volltext: 1; teilweise: 1 | gering | SW-15 | Bestätigen | Sportwissenschaft | G5 |
| SW-23 **(P)** | Basis | – | Verteilung harter Tage | mindestens ein Tag dazwischen | D11 (C) | L29 | Abstract: 1 | mittel | SW-05 | Bestätigen | Sportwissenschaft | G5 |
| SW-24 **(P)** | Basis | – | Gefühlsskala und negative Rückmeldung | 0–10; ≥ 7 bei locker, ≥ 9 immer | E8 (C), D2 (B) | L15, L59, L58 | Volltext: 1; Abstract: 2 | hoch | MED-16 | Schwellen bestätigen | Sportwissenschaft | G5 |
| SW-25 **(P)** | Basis | `race_specific_quality` | Matrix Ziel × Stufe | Vorlagen je Ziel und Stufe | D5 (C), D8 (C) | L27, L49, L54, L52, L75 | Abstract: 4; frühere Phase: 1 | mittel | SW-08, SW-14 | Matrix bestätigen | Sportwissenschaft | G5 |
| SW-26 **(P)** | Basis | – | Reaktionen des Plan-Checks | heute + 6 Tage; Vorschau 30 min; Check-in 24 h | C15 (C), E7 (B), E8 (C) | L29, L15, L59 | Abstract: 2; Volltext: 1 | hoch | MED-04, MED-15 | Reaktionen bestätigen | Sportwissenschaft | G4 |
| SW-27 | Basis | – | Fussballintensität: **zurückgestellt (D18)** | – | – | – | keine Trainingsregel; Produkt- bzw. Fachurteil | – | D18 | Ruht | – | – |
| SW-28 | Basis | – | Langer Lauf neben Fussball: **zurückgestellt (D18)** | – | – | – | keine Trainingsregel; Produkt- bzw. Fachurteil | – | D18 | Ruht | – | – |
| SW-29 **(P)** | Basis (Rahmen P2/P3) | `long_run_progression`, `weekly_volume_progression`, `progression_corridor`, `basis_rebasing`, `frequency_adjustment` | Rahmen der Marathonprogression | lockeres Volumen, Neubewertung, Korridor | C1 (C), C3 (C), C8 (C), C9 (C) | L01, L53, L72, L10, L03, L07, L21 | Volltext: 4; Abstract: 3 | mittel | SW-07, SW-21, alle SW-P2/P3 | Zentrale Progressionsfrage (D12 B) | Sportwissenschaft | G4 |
| SW-30 | P1 | `goal_capacity_check`, `build_up_plan` | Zielcheck für HM und Marathon | HM 90/150 min, M 120/210 min | A11 (C), A12 (E), B8 (D) | L03, L07, L25 | Volltext: 2; Abstract: 1 | mittel | SW-04, MED-19 | Schwellen und Wort «ausreichend» | Sportwissenschaft | G2 |
| SW-31 | P1 (Rahmen P4) | `goal_time_check`, `pace_from_reference` | Zielzeitprognose und Umrechnung | Riegel 1,06; Marathon Vickers-Modell 1; ± 5 % | A8 (A), A9 (A), A10 (C), D7 (C) | L02, L38, L39, L08 | Volltext: 2; bibliografisch: 1; Abstract: 1 | gering | SW-P4-01, SW-P4-03 | Formeln bestätigen | Sportwissenschaft | G2 |
| SW-32 **(P)** | Basis (Rahmen P4) | `race_specific_quality` | Qualität je Zieldistanz | Schwelle und M-Tempo für HM/M, Intervalle für 5/10 km | D5 (C), D8 (C) | L27, L49, L54, L52, L75 | Abstract: 4; frühere Phase: 1 | mittel | SW-05, SW-P4-05 | Verteilung bestätigen | Sportwissenschaft | G5 |
| SW-33 **(P)** | Basis (Rahmen P2/P3) | `beginner_plan` | Häufigkeit und Intervalle bei Anfängern | 1 Lauf zu 25 min als alter Befund; Vorlaufwochen offen | B3 (C), B6 (C) | L54, L49 | frühere Phase: 1; Abstract: 1 | mittel | SW-08, SW-P3-01, SW-P3-05 | Vorlauf vor Intervallen festlegen | Sportwissenschaft | G3 |
| SW-34 | P1 | `short_history` | Kurze Historie und Datenklassen | ≥ 4 Wochen, davon ≥ 3 konsistent | A2 (C), A3 (D), A4 (C) | L06 | Volltext: 1 | mittel | SW-01, SW-20 | Bestätigen | Sportwissenschaft | G2 |

## 3. Sportwissenschaft: Paket 2 (Basis und Anfänger)

| ID | Paket | Foundation | Implementierte Regel | Schwellenwerte | Begründung: Regel (Klasse) | Quellen | Quellenprüfung | Sicherheit | Abhängig von | Offene Entscheidung | Instanz | Gruppe |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| SW-P2-01 | P2 | `basis_rebasing` | Prüfrhythmus der Basis | alle 4 vollen Wochen; nach Entlastung verschoben | C3 (C) | L10, L01 | Volltext: 2 | gering | SW-29, SW-10 | Bestätigen | Sportwissenschaft | G4 |
| SW-P2-02 | P2 | `basis_rebasing` | Anhebung der Basis | höchstens + 10 % je Prüfung | C3 (C) | L10, L01 | Volltext: 2 | mittel | SW-P2-01 | Bestätigen | Sportwissenschaft | G4 |
| SW-P2-03 | P2 | `basis_rebasing` | Referenz für den langen Lauf | ≥ 2 × vertragen | C9 (C) | L01, L10 | Volltext: 2 | mittel | SW-03 | Bestätigen | Sportwissenschaft | G4 |
| SW-P2-04 | P2 | `basis_rebasing` | Rückgang und Untergrenze | Median < 80 %; höchstens − 20 % je Prüfung | C12 (C) | keine | keine Quelle vorhanden | mittel | SW-P3-11 | Bestätigen (Doku nannte früher 90 %) | Sportwissenschaft | G4 |
| SW-P2-05 | P2 | `basis_rebasing` | Stufenabstieg | nur bei Rückgang oder über R | C17 (D) | keine | keine Quelle vorhanden | gering | SW-08 | Bestätigen | Sportwissenschaft | G4 |
| SW-P2-06 | P2 | `basis_rebasing` | Beschleunigter Wiederaufbau: **nicht implementiert** | normale Grenzen | B10 (C), E5 (B) | L11, L55, L76 | Volltext: 1; frühere Phase: 1; Suchergebnis: 1 | mittel | SW-11, MED-P3-1 | Nicht einführen | Sportwissenschaft | G3 |
| SW-P2-07 | P2 | `beginner_plan` | Anfängerschritte | eine Achse je 2 Wochen; 20/25/30 min | B4 (C) | L10, L53 | Volltext: 1; Abstract: 1 | mittel | SW-33, SW-P3-02 | Bestätigen | Sportwissenschaft | G3 |
| SW-P2-08 | P2 | `beginner_plan` | Ausnahme vom Wochenrahmen auf Stufe I, eigene Sperre | × 1,15 | B7 (C) | L72, L73 | Abstract: 2 | mittel | SW-21 | Gesperrt lassen | Sportwissenschaft | G3 |
| SW-P2-09 | P2 | `long_run_progression` | Feinere Schritte beim langen Lauf, eigene Sperre | 1-min-Raster | C17 (D) | keine | keine Quelle vorhanden | gering | SW-P3-04 | Freigabe empfohlen | Sportwissenschaft | G4 |
| SW-P2-10 | P2 | `build_up_plan` | Wechsel Aufbauplan → Rennplan | 4/5/7/9 Wochen vor dem Taper | B9 (C) | L75, L07 | Abstract: 1; Volltext: 1 | mittel | SW-13, MED-19 | Bestätigen | Sportwissenschaft | G6 |
| SW-P2-11 | P2 | `long_run_progression` | Anteil des langen Laufs auf Stufe I | > 45 % gesperrt | C10 (C) | keine | keine Quelle vorhanden | mittel | SW-P3-06 | Durch SW-P3-06 ablösen | Sportwissenschaft | G4 |

## 4. Sportwissenschaft: Paket 3 (Progression)

| ID | Paket | Foundation | Implementierte Regel | Schwellenwerte | Begründung: Regel (Klasse) | Quellen | Quellenprüfung | Sicherheit | Abhängig von | Offene Entscheidung | Instanz | Gruppe |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| SW-P3-01 | P3 | `beginner_plan` | Startdosis Stufe I | dokumentierte Last, bis 3 Einheiten | B6 (C) | keine | keine Quelle vorhanden | gering | SW-33 | Bestätigen | Sportwissenschaft | G3 |
| SW-P3-02 | P3 | `weekly_volume_progression`, `long_run_progression`, `frequency_adjustment` | Regelmässige Wochen je Schritt | 2 (nach Reduktion 4) | C9 (C), B4 (C) | L01, L10, L53 | Volltext: 2; Abstract: 1 | mittel | SW-P3-11 | Bestätigen | Sportwissenschaft | G4 |
| SW-P3-03 | P3 | `weekly_volume_progression` | Umfangsschritt | + 5 min oder 5 % | C1 (C), C2 (C) | L01, L53, L72, L10, L73 | Volltext: 2; Abstract: 3 | mittel | MED-P3-1 | Bestätigen | Sportwissenschaft | G4 |
| SW-P3-04 | P3 | `long_run_progression` | Schritt langer Lauf | min(5 min; 10 %) | C9 (C) | L01, L10 | Volltext: 2 | mittel | SW-03, SW-P2-09 | Bestätigen | Sportwissenschaft | G4 |
| SW-P3-05 | P3 | `frequency_adjustment` | Häufigkeit | ≥ 20 min; Rücknahme < 75 % über 3 Wochen; Zunahme nur mit voller Evidenz | B5 (C) | L33 | frühere Phase: 1 | mittel | SW-33 | Bestätigen | Sportwissenschaft | G3 |
| SW-P3-06 | P3 | `long_run_progression` | Anteil des langen Laufs | I 50 %, E/X 45 %; ≤ 45 min + 5 Punkte; 1,5 × locker | C10 (C) | keine | keine Quelle vorhanden | mittel | SW-P2-11 | Bestätigen | Sportwissenschaft | G4 |
| SW-P3-07 | P3 | `weekly_volume_progression`, `long_run_progression`, `frequency_adjustment` | Rücknahme bei schlechter Verträglichkeit | 2 negative von 3 Wochen | C13 (C) | L15, L10 | Volltext: 2 | hoch | SW-24, MED-04 | Bestätigen | Sportwissenschaft | G4 |
| SW-P3-08 | P3 | `long_run_progression`, `weekly_volume_progression`, `frequency_adjustment` | Achsenfolge | I Häufigkeit zuerst, E/X langer Lauf zuerst | C14 (D) | keine | keine Quelle vorhanden | gering | SW-P3-05 | Bestätigen | Sportwissenschaft | G4 |
| SW-P3-09 | P3 | `basis_rebasing` | Hinweis bei Stillstand | nach 3 Prüfungen | C14 (D) | keine | keine Quelle vorhanden | gering | SW-P2-01 | Bestätigen | Sportwissenschaft | G4 |
| SW-P3-10 | P3 | `weekly_volume_progression`, `long_run_progression` | Absoluter Mindestschritt, gesperrt | 5 min | C2 (C), C6 (E) | L72, L73, L53, L01 | Abstract: 3; Volltext: 1 | hoch | MED-P3-1, MED-P3-2 | Nur für den Wochenumfang freigeben | Sportwissenschaft | G4 |
| SW-P3-11 | P3 | `basis_rebasing` | Toleranz normaler Abweichungen | ≥ 80 %; ≤ 1 ausgelassen; + 10 % | C11 (C), C12 (C) | L15 | Volltext: 1 | mittel | MED-P3-3 | Bestätigen | Sportwissenschaft | G4 |

## 5. Sportwissenschaft: Paket 4 (Leistung und Wettkampf)

| ID | Paket | Foundation | Implementierte Regel | Schwellenwerte | Begründung: Regel (Klasse) | Quellen | Quellenprüfung | Sicherheit | Abhängig von | Offene Entscheidung | Instanz | Gruppe |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| SW-P4-01 | P4 | `pace_from_reference` | Rangfolge der Leistungsdaten | −1…+4 %; ± 3 %; Widerspruch 3/5 % in 21 Tagen | A7 (C), D12 (C) | keine | keine Quelle vorhanden | gering | SW-31 | Bestätigen | Sportwissenschaft | G5 |
| SW-P4-02 | P4 | `pace_from_reference` | Tempobereiche | Faktoren 0,97–1,45 | D1 (C) | L42, L22, L44, P01 | Abstract: 3; Praxis: 1 | mittel | SW-15 | Bestätigen | Sportwissenschaft | G5 |
| SW-P4-03 | P4 | `pace_from_reference` | Umrechnung und Abschläge | 2 %; HM → M 5 %; eine Distanzstufe | D7 (C) | L02, L08 | Volltext: 2 | mittel | SW-31 | Hinweis für langsame Marathonläufer | Sportwissenschaft | G5 |
| SW-P4-04 | P4 | `pace_from_reference` | Tagesform und Schrittgrösse | 1,5/3 %; 21 Tage; 14 Tage Pause | D9 (C), D10 (C) | L02 | Volltext: 1 | gering | SW-P4-01 | Bestätigen | Sportwissenschaft | G5 |
| SW-P4-05 | P4 | `race_specific_quality` | Wettkampfspezifische Einheiten | 4 × 2, 3 × 4, 2 × 8, 2 × 10 min; ≤ 15 % | D8 (C) | L52, L75 | Abstract: 2 | mittel | SW-32, MED-P4-1 | Bestätigen | Sportwissenschaft | G5 |
| SW-P4-06 | P4 | `race_specific_quality`, `pace_from_reference` | Abstand zu Belastungsschritten | 14 Tage | C16 (C) | L54 | frühere Phase: 1 | gering | SW-P3-02 | Bestätigen | Sportwissenschaft | G5 |

## 6. Medizin

| ID | Paket | Foundation | Implementierte Regel | Schwellenwerte | Begründung: Regel (Klasse) | Quellen | Quellenprüfung | Sicherheit | Abhängig von | Offene Entscheidung | Instanz | Gruppe |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| MED-01 | Basis | – | Rangfolge der Sicherheitszustände | strengste Angabe gewinnt | E8 (C), E9 (C) | L15, L59, L13 | Volltext: 2; Abstract: 1 | hoch | MED-02 bis MED-04 | Bestätigen | Ärztliche Fachperson | G1 |
| MED-02 | Basis | – | Auslöser Notfall-Stopp | eine gemeinsame Frage | E10 (E) | L65, L66, L67 | frühere Phase: 2; Suchergebnis: 1 | hoch | MED-05, MED-07 | Liste ergänzen (Herzrasen, unter Belastung) | Ärztliche Fachperson | G1 |
| MED-03 | Basis | – | Auslöser ärztlicher Stopp | Selbstangabe «ärztlich abgeraten» | E10 (E), E13 (C) | L65, L66, L67, L03, L09 | frühere Phase: 2; Suchergebnis: 1; Volltext: 2 | hoch | MED-14 | Weitere Auslöser? | Ärztliche Fachperson | G1 |
| MED-04 | Basis | – | Pause und Reduktion | beeinträchtigt → Pause; leicht/sehr müde → locker | E9 (C), E8 (C) | L13, L15, L59 | Volltext: 2; Abstract: 1 | hoch | MED-16 | Darf bei leichten Beschwerden gelaufen werden? | Ärztliche Fachperson | G1 |
| MED-05 | Basis | – | Fragen im Check-in | 4 Felder; ohne «unklar», «zunehmend», Infekt | E7 (B), E10 (E), E11 (E) | L15, L65, L66, L67, L68 | Volltext: 1; frühere Phase: 2; Suchergebnis: 2 | hoch | MED-02, MED-11 | Fragen festlegen | Ärztliche Fachperson | G1 |
| MED-06 | Basis | – | Wiederaufnahme nach Stopp | nächster Check-in ohne Warnzeichen; ≥ 14 Tage → R | E12 (E), E5 (B) | L65, L66, L11, L55, L76 | frühere Phase: 2; Suchergebnis: 2; Volltext: 1 | hoch | MED-02, SW-11 | Bedingung nach Warnzeichen | Ärztliche Fachperson | G1 |
| MED-07 | Basis | – | Sicherheits- und Notfalltexte | ohne Notrufnummer 144 | E10 (E) | L65, L66, L67 | frühere Phase: 2; Suchergebnis: 1 | hoch | MED-02 | Texte freigeben | Ärztliche Fachperson | G1 |
| MED-08 | Basis | – | Gerätedaten heben nie einen Stopp auf | – | E7 (B) | L15 | Volltext: 1 | mittel | – | Bestätigen | Ärztliche Fachperson | G1 |
| MED-09 | Basis | – | Keine Belohnung für Überlastung | – | – | – | keine Trainingsregel; Produkt- bzw. Fachurteil | mittel | – | Bestätigen | Ärztliche Fachperson | G1 |
| MED-10 | Basis | – | Persönlicher Pilot mit Zustimmung | 1 Konto; jederzeit Austritt | – | – | keine Trainingsregel; Produkt- bzw. Fachurteil | hoch | alle MED | Vertretbarkeit bestätigen | Ärztliche Fachperson | G7 |
| MED-11 | Basis | – | Infekt/Fieber: **nicht implementiert** | – | E11 (E) | L68 | Suchergebnis: 1 | hoch | MED-05 | Frage und Reaktion festlegen | Ärztliche Fachperson | G1 |
| MED-12 | Basis | – | Unbekannter Gesundheitszustand | keine neue fordernde Einheit | E7 (B) | L15 | Volltext: 1 | hoch | MED-13 | Bestätigen | Ärztliche Fachperson | G1 |
| MED-13 | Basis | – | Gültigkeit der Angaben | positiv 24 h; negativ unbegrenzt | E7 (B) | L15 | Volltext: 1 | hoch | SW-26 | Bestätigen | Ärztliche Fachperson | G1 |
| MED-14 | Basis | – | Grenzen gegenüber ärztlicher Beratung | kein allgemeiner Hinweis | E13 (C) | L03, L09, L65 | Volltext: 2; frühere Phase: 1 | hoch | MED-03 | Hinweis beim Start? | Ärztliche Fachperson | G1 |
| MED-15 | Basis | – | Keine Änderung ohne Bestätigung | `newPolicyAutoApply = false` | E8 (C) | L15, L59 | Volltext: 1; Abstract: 1 | hoch | SW-26 | Bestätigen | Ärztliche Fachperson | G1 |
| MED-16 | Basis | – | Schmerz in der Einheiten-Rückmeldung | nächste fordernde Einheit locker | E8 (C) | L15, L59 | Volltext: 1; Abstract: 1 | hoch | MED-04, SW-24 | Schmerz «beeinträchtigt» → Pause? | Ärztliche Fachperson | G1 |
| MED-17 | Basis | – | Wettkampftag | Sicherheitsprüfung gilt auch hier | E10 (E) | L65, L66, L67 | frühere Phase: 2; Suchergebnis: 1 | hoch | MED-11 | Hinweis vor dem Rennen? | Ärztliche Fachperson | G1 |
| MED-18 | Basis | – | Langer Lauf neben Fussball: **zurückgestellt (D18)** | – | – | – | keine Trainingsregel; Produkt- bzw. Fachurteil | – | D18 | Ruht | – | – |
| MED-19 | P1, P2 | `build_up_plan` | Wortlaut Aufbauplan | «ohne ausreichende Vorbereitung nicht empfohlen» | B8 (D) | L03 | Volltext: 1 | mittel | SW-30, SW-P2-10 | Formulierung freigeben | Ärztliche Fachperson | G6 |
| MED-P3-1 | P3 | `weekly_volume_progression` | Wochenobergrenze, gesperrt | max(× 1,05; + 5 min) | C2 (C) | L72, L73, L53 | Abstract: 3 | mittel | SW-P3-10, SW-P3-03 | Freigabe empfohlen | Ärztliche Fachperson und Sportwissenschaft | G4 |
| MED-P3-2 | P3 | `long_run_progression` | Langer Lauf ohne Distanzdeckel, gesperrt | max(× 1,1; + 5 min) | C6 (E) | L01 | Volltext: 1 | hoch | SW-02, SW-03, SW-P3-10 | Nicht freigeben | Ärztliche Fachperson und Sportwissenschaft | G4 |
| MED-P3-3 | P3 | `weekly_volume_progression`, `long_run_progression` | Toleranz gegen Budget- und Sprungsignal, gesperrt | geplante Läufe + 10 % | C7 (E) | L01 | Volltext: 1 | hoch | SW-P3-11, SW-02 | In dieser Form nicht freigeben | Ärztliche Fachperson und Sportwissenschaft | G4 |
| MED-P4-1 | P4 | `race_specific_quality`, `pace_from_reference` | Mehr Intensität | schnelleres Tempo, wettkampfspezifisch | D8 (C), D9 (C) | L52, L75 | Abstract: 2 | hoch | MED-02, SW-P4-05 | Ausschlussgründe festlegen | Ärztliche Fachperson | G5 |

MED-P3-1 bis MED-P3-3 sind im Kern Belastungsfragen. Empfohlen wird deshalb ein gemeinsames Urteil beider Fachrichtungen.

## 7. Foundations

Alle 13 Bausteine haben den Status `not_approved`. Jeder braucht drei Dinge: dokumentierte Freigaben, eingetragene
Parameter und eine eigene Aktivierung. Eine Foundation wird nie direkt freigegeben, sondern ergibt sich aus den SW/MED-Punkten.

| Foundation | Paket | Zweck | Verlangte Freigaben laut Code | Regeln | Leere Parameter | Gruppe |
|---|---|---|---|---|---|---|
| `goal_capacity_check` | P1 | Zielcheck Grundlage | SW-30 | A11, A12 | `minLongRunMinutes`, `minWeeklyMinutes`, `tightMarginShare` | G2 |
| `build_up_plan` | P1, P2 | Aufbauplan ohne Rennversprechen | SW-30, MED-19 | B8, B9 | – | G6 |
| `goal_time_check` | P1 | Zielzeit nur als Anzeige | SW-30, SW-31 | A8, A9, A10 | `plausibilityBand` | G2 |
| `long_run_progression` | P2, P3 | Wachstum des langen Laufs | SW-29 | C5, C8, C9 | `easyStepMinutes`, `toleratedWeeksBeforeStep` | G4 |
| `weekly_volume_progression` | P3 | Wachstum des Wochenumfangs | SW-29 | C1, C2 | `envelopeFactor` | G4 |
| `race_specific_quality` | P4 | Wettkampfspezifische Einheiten | SW-05, SW-32 | D5, D8 | `specificQualityPerLoadingWeek` | G5 |
| `pace_from_reference` | P4 | Tempo aus einer Leistung | SW-31 | D1, D7, D9, D10 | `safetyDiscount`, `maxReferenceAgeDays` | G5 |
| `beginner_plan` | P2, P3 | Anfängerentwicklung | SW-08, SW-33 | B1–B6 | `minSessionsPerWeek`, `introWeeksBeforeIntervals` | G3 |
| `short_history` | P1 | Kurze Historie | SW-34 | A1–A5 | `minObservedWeeks` | G2 |
| `deload_and_taper` | P1 | Entlastung und Taper | SW-10, SW-12 | E1–E3 | `deloadEveryLoadingWeeks`, `deloadReduction`, `taperDays` | G6 |
| `progression_corridor` | P3 (Anzeige) | Sichtbarer Korridor | SW-29 | C9 | `corridorHorizonWeeks` | G4 |
| `basis_rebasing` | P2 | Neubewertung der Basis | SW-29 | C3, C12 | `medianWindowDays` | G4 |
| `frequency_adjustment` | P3 | Zusätzlicher Lauf | SW-29 | B5 | `toleratedWeeksBeforeExtraDay` | G3 |

Die Paketfreigaben (SW-P2, SW-P3, SW-P4, MED-P3, MED-P4-1) prüft der Code zusätzlich zu den hier genannten Freigaben.

## 8. Produktentscheide (vom Product Owner am 25.12.2026 bestätigt)

Der Product Owner hat am 25.12.2026 alle sieben Empfehlungen ausdrücklich bestätigt. Die Entscheide sind verbindlich, aber
**Produktentscheide**: Sie ersetzen keine sportwissenschaftliche oder medizinische Freigabe.

| ID | Verbindlicher Entscheid (25.12.2026) | Geltung und Grenze |
|---|---|---|
| PE-1 | Mindestdauer einer Laufeinheit von **20 Minuten beibehalten**; keine Einheiten < 20 min im Pilot | Wiederaufbau bei sehr kleinem Umfang bleibt bei den normalen Grenzen |
| PE-2 | **Kein zusätzliches rollierendes 7-Tage-Limit** einführen | Wochenrahmen × 1,05 und Sprungsignal bleiben unverändert |
| PE-3 | Eine **abgebrochene Vorschau wird nicht gespeichert** | auch ein dabei eingegebenes Resultat nicht |
| PE-4 | Anzeigetexte von Paket 1 und 4 werden **nach der fachlichen Prüfung gesammelt freigegeben** | bestätigt **das Vorgehen**, nicht die endgültigen Texte; die Texte selbst sind weiterhin nicht freigegeben |
| PE-5 | **Schrittweise Pilotaktivierung: Basis-Engine → Paket 1 → Paket 2 → Paket 3 → Paket 4** | jede Stufe braucht eigene Fachfreigaben und eine eigene Pilotfreigabe ([Pilot-Freigabematrix](CP_SCIENTIFIC_PILOT_MATRIX.md)) |
| PE-6 | **Bestehende Freigabesperren beibehalten** (`draft`-Status P2–P4, leere Freigabelisten) | Änderung erst nach dokumentierten Fachfreigaben in eigener Umsetzungsphase |
| PE-7 | **SW-09 (Fussball) formell als gegenstandslos geschlossen** | formelle Schliessung einer nicht mehr wirksamen Regel, **keine** sportwissenschaftliche Freigabe |
| PE-8 | **Mindestdauer je Pilotstufe:** Basis-Engine 14, Paket 1 7, Paket 2 28, Paket 3 14, Paket 4 21 Tage; gesamt mindestens **84 Tage** | Untergrenze; Abbruch- und Stufenwechselkriterien bleiben verbindlich ([Matrix §3–4](CP_SCIENTIFIC_PILOT_MATRIX.md)) |

**Stand der Klasse-E-Punkte (25.12.2026):** MED-02, MED-05, MED-06, MED-07, MED-11 und MED-14 sind als Produktentscheide
**umgesetzt** (Draft, nicht deployt; [Matrix §6](CP_SCIENTIFIC_PILOT_MATRIX.md)). Die Tabelle in §6 beschreibt den Stand davor.
Alle bleiben **medizinisch nicht beurteilt**, die Sperren im Code sind unverändert.

Ursprüngliche Vorlage:

| ID | Thema | Heute | Empfehlung | Gruppe | Für den Pilot nötig? |
|---|---|---|---|---|---|
| PE-1 | Wiederaufbau bei sehr kleinem Umfang | normale Grenzen; kleinste Einheit 20 min | So lassen. Keine Einheiten < 20 min im Pilot. | G3 | nein |
| PE-2 | Rollierende 7-Tage-Summe am Planstart | bis 1,23 × Basis in der Simulation möglich | So lassen; kein neues Limit. | G4 | nein |
| PE-3 | Verhalten bei abgebrochener Vorschau | Ergebnis wird nicht gespeichert | So lassen. | G7 | nein |
| PE-4 | Anzeigetexte Paket 1 und 4 | vorhanden, nicht freigegeben | Nach G2/G5 einmal gesamthaft freigeben. | G7 | ja, für den Umfang des Piloten |
| PE-5 | Reihenfolge der Pilotstufen | zwei Vorschläge: Basis-Engine allein (PR 74) oder P2 → P3 → P4 | Zuerst Basis-Engine mit Paket 1, danach P2/P3, zuletzt P4. | G7 | ja |
| PE-6 | Freigabeschalter und Entwurfsstatus der Pakete | `draft` sperrt P2–P4 auch im Pilot | Erst nach dokumentierten Freigaben in eigener Umsetzungsphase ändern. | G7 | nur für P2–P4 |
| PE-7 | SW-09 formell schliessen | Regel seit «nur Laufen» gegenstandslos | Schliessen. | G7 | ja (formell) |

Bereits entschieden und **nicht** erneut offen: V1, D1 bis D13, D15 bis D20 sowie «nur Laufen» (E-K1/E-RO3). D14 ruht.

## 9. Quellen mit unvollständiger Prüfung

71 von 86 Quellen sind nicht als Volltext geprüft. Für die Entscheide wichtig sind:

| Quelle | Prüfstand | Betroffene Regeln | Bedeutung |
|---|---|---|---|
| L33 Fredette 2022 | Volltext laut früherer Phase; hier nicht zugänglich | B5 | widersprüchliche Lage; ändert die Einstufung C nicht |
| L53 Buist 2008 | Abstract; Volltext nicht zugänglich | B4, C1, C2 | stützt nur die Aussage, dass langsamer Aufbau kein Schutzbeweis ist |
| L54 Ramskov 2018 | Volltext nur laut früherer Phase, hier nicht nachgeprüft | B3, C16, D5 | Fachperson sollte Ergebnis und Abbrüche prüfen |
| L72 Nielsen 2014 (Progression) | Abstract | C2, B7 | knapp nicht signifikant |
| L73 Damsted 2019 | Abstract | C2, B7 | einzige Quelle zum HM-Aufbau |
| L57 Bosquet 2007 | Abstract | E2 | durch L05 (Volltext) bestätigt |
| L25 Doherty 2020 | Abstract | A12 | nur Zusammenhang, kein Schwellenwert |
| L26 Rosenblat 2025 | Abstract | D4 | durch L12 (Volltext) und L17 ergänzt |
| L38 Riegel 1981 | Nur bibliografische Angaben | A8 | Exponent über L02 geprüft |
| L65 ACSM/EIM 2019 | Volltext nur laut früherer Phase, hier nicht nachgeprüft | E10, E12, E13 | **für MED wichtig** |
| L66 Riebe 2015 | Suchergebnis; Volltext nicht zugänglich | E10, E12 | **für MED wichtig** |
| L68 Schwellnus 2022 (IOC), Br J Sports Med 2022;56(19):1066–1088, DOI 10.1136/bjsports-2022-105759, PDF <https://bjsm.bmj.com/content/bjsports/56/19/1066.full.pdf> | Suchergebnis; Volltext nicht zugänglich (erneuter Abruf 25.12.2026 gescheitert: Bot-Abwehrseite statt PDF, HTTP 403) | E11 | **für MED-11 zentral; ärztliche Fachperson muss das Original lesen** |

Vollständige Liste: [Evidenzprüfung](CP_SCIENTIFIC_EVIDENCE_REVIEW.md), Abschnitt 2.

## 10. Abweichungen zwischen Dokumenten und Code

**Nachtrag 29.12.2026 (Engine 2.1.0):** Stufe 2 des Belastungsmodells ändert Regeln, die fachlich noch zu bestätigen sind: lockere Läufe bis 60 min für Stufe E, minutengenaue lange Läufe auf allen
Stufen (Erweiterung SW-P2-09), der Stand aus zwei regulären Wochen (SW-P2-01 bis SW-P2-05, SW-P3-01, SW-P3-02), Achse nach Ziel, langer Lauf und Umfang als ein Schritt. Keine Freigabe wurde erteilt
oder geöffnet. Einordnung: [Stufe 2](CP_SCIENTIFIC_LOAD_MODEL_STAGE2.md), Abschnitt 3.

**Nachtrag 29.12.2026 (Stufe 3):** sechs neue IDs, **keine erteilt**. Der Code hält sie geschlossen (`STAGE3_DOCUMENTED_APPROVALS` ist leer, `STAGE3_DRAFT` ist `draft`).

| ID | Öffnet | Klasse | Zu beurteilen durch |
|---|---|---|---|
| SW-S3-1 | kleine Wochen: +10 min statt pauschal 75 min | D/E, Heuristik | Sportwissenschaft |
| SW-S3-2 und MED-S3-2 | Wiederaufbau nach gesunder Pause, höchstens +20 % pro Stufe | E, Heuristik; langer Lauf im Konflikt mit L01 | Sportwissenschaft **und** Medizin |
| SW-S3-3 | langer Lauf mindestens 3 min pro Schritt, eigenes Tempo im Distanzdeckel | Produktentscheid | Sportwissenschaft |
| SW-S3-4 und MED-S3-1 | 5-Minuten-Schritt bei kleinen Umfängen nach drei bis vier vertragenen Wochen | D/E, Heuristik | Sportwissenschaft **und** Medizin |

MED-P3-1 wird durch SW-S3-4/MED-S3-1 enger gefasst und muss dafür nicht geöffnet werden. MED-P3-3 bleibt «in dieser Form nicht freigeben».

| Thema | Befund |
|---|---|
| SW-09 Fussball | In PR 74 weiterhin als offener (P)-Punkt geführt. Seit dem Entscheid «nur Laufen» berücksichtigt der Code keinen Fussball mehr. |
| SW-P2-04 | Ältere Tabelle nennt 90 %, der Code verwendet 80 % der Wochenerfüllung. |
| Volltextangaben | `docs/PEKI_KNOWLEDGE_BASE.md` hält fest, dass kein vollständig geprüfter Volltext dokumentiert ist. S1/S2 bezeichnen einzelne Quellen als «V». Dieses Register zählt nur Volltexte, die in dieser Phase gelesen wurden. |
| `PEKI_AUTO_APPLY_ENABLED` | Widerspruch geklärt in der [Entscheidungsvorlage](CP_SCIENTIFIC_APPROVAL_DECISIONS.md), Abschnitt 4. |
| `peki-scientific`-Version | `PROJECT_STATUS.md` nennt v1 (Schnappschuss 21.12.2026); live bestätigt ist **v5** (lesende Abfrage 25.12.2026, 09:07 UTC). Siehe [Entscheidungsvorlage](CP_SCIENTIFIC_APPROVAL_DECISIONS.md), Abschnitt 3. |
| MED-P3-2 / MED-P3-3 (C6/C7) | L01 untersuchte Distanz, nicht Dauer; + 16,7 % (30 → 35 min) und 1,21 (theoretisches Szenario) sind Rechnungen, keine untersuchten Grenzwerte. Beide bleiben gesperrt. |
