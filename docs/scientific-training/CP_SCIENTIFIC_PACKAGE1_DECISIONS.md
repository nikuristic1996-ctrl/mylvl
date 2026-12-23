# Coach Peki – Entscheidungsvorlage Paket 1 «Realistische Trainingsplanung»

Stand: 23.12.2026, Revision 2 (Produktanforderungen E-1 bis E-11 eingearbeitet) · Produktion `main` = `fad2f8c`: Running Only, B-2, B-3, B-4, B-5 und F6 sind live · Scientific-Modus **off**
Status: **Entscheidungsvorlage, keine Freigabe.**

- keine Implementierung;
- keine Planänderung;
- keine Aktivierung von Foundations;
- PR #74 unverändert.

Grundlagen:

- `CP_SCIENTIFIC_9_5D8B3_DECISION_DRAFT.md`;
- `CP_SCIENTIFIC_9_5D8B3_PACKAGE_A.md` (A1–A7);
- `CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md` §7 (Quellen Q1–Q20);
- SW-/MED-Kataloge aus PR #74.

Reproduzierbar: `node --experimental-strip-types --no-warnings tests/tools/peki-package1-analysis.mjs`. Das Skript arbeitet read-only mit der echten Engine und ausschliesslich mit synthetischen Daten.

Kennzeichnung:

- **[E]** Evidenz;
- **[K]** Fachkonsens;
- **[S]** Sicherheitsheuristik;
- **[P]** Produktheuristik;
- **[MED]** medizinische Frage.

---

## 0. Pakete und Abhängigkeiten

| Paket | Bausteine | Abhängigkeit |
|---|---|---|
| **P1 Realistische Trainingsplanung** | goal_capacity_check, build_up_plan, goal_time_check, short_history, progression_corridor, deload_and_taper | Bewertet und zeigt an. Es entsteht **keine** neue Belastungslogik. |
| P2 Individuelle Trainingsbasis | beginner_plan, basis_rebasing | Liefert die **dynamische Neubewertung der Leistungsstufe** (E-3) und den Wechsel vom Aufbau- zum Rennplan (E-4). |
| P3 Adaptive Progression | long_run_progression, weekly_volume_progression, frequency_adjustment | Liefert die **kumulative Long-Run-Progression** und eine mögliche Steigerung des Wochenumfangs (E-7/E-8). |
| P4 Leistungsoptimierung | pace_from_reference, race_specific_quality | Nutzt goal_time_check (E-5). |

**Grundsatz:** Alle Schwellen beziehen sich auf die **individuelle Basis**: 4 beobachtete Kalenderwochen (B-3) oder ein ausdrücklich gekennzeichneter Ersatz aus Selbstangaben. Für alle Läufer gilt nur ein pauschaler Wert: die bestehende Sicherheitsobergrenze.

**Wichtigste Erkenntnis dieser Revision:** Die Engine kann den langen Lauf heute **nicht kumulativ** steigern (§2.5). Jede Prognose in P1 muss deshalb zwei Werte getrennt ausweisen:

- den heute technisch erreichbaren Wert;
- das Potenzial nach P2/P3.

---

## 1. Quellen

**Zugriff eingeschränkt:** PubMed, PMC, Springer, BMC und Europe PMC sind vom Container aus gesperrt. Alle Angaben sind auf **Abstract-Niveau** über die Websuche geprüft; Volltexte konnten nicht gelesen werden.

| Nr. | Quelle | Kernaussage (geprüft) | Status |
|---|---|---|---|
| Q1 | Bosquet et al. 2007, *MSSE* 39(8):1358–65, [PMID 17762369](https://pubmed.ncbi.nlm.nih.gov/17762369/) | Taper von etwa 2 Wochen mit exponentiell −41–60 % Umfang, ohne Änderung von Intensität und Frequenz. Nur Wettkampfathleten. | ✔ Abstract |
| Q2 | Wang et al. 2023, [PMID 37163550](https://pubmed.ncbi.nlm.nih.gov/37163550/) | Taper ≤21 Tage mit −41–60 %. 14 Studien, Ausdauerathleten. | ✔ Abstract |
| Q3 | Smyth & Lawlor 2021, [PMC8506252](https://pmc.ncbi.nlm.nih.gov/articles/PMC8506252) | >158 000 Freizeit-Marathonläufer. Ein strikter 3-Wochen-Taper bringt median −5:32 min (2,6 %) gegenüber einem minimalen Taper. Ein 1-Wochen-Taper schneidet schlechter ab; dieser Punkt ist nur über eine Sekundärquelle belegt. | ✔ / ◐ |
| Q4 | Doherty et al. 2020, [PMID 31704026](https://pubmed.ncbi.nlm.nih.gov/31704026/) | Alle Trainingsvariablen sind univariat mit schnellerer Marathonzeit assoziiert (R² 0,38–0,81). Die Studie liefert keine Schwellenwerte. | ✔ Abstract |
| Q5 | Fokkema et al. 2020, [PMC7496388](https://pmc.ncbi.nlm.nih.gov/articles/PMC7496388) | HM: >32 km/Woche (β −4,19) und längster Lauf >21 km (β −3,87) gehen mit schnelleren Zeiten einher. M: <40 km/Woche ist langsamer (β +6,33). Kein Zusammenhang mit Verletzungen. Der Wert «längster Lauf <25 km» ist nicht eindeutig HM oder M zugeordnet. | ✔ / ✖ Teilwert |
| Q6 | Frandsen et al. 2025, *BJSM* 59(17):1203–10, [PMC12421110](https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110) | Ein Einzellauf >10 % über dem längsten Lauf der letzten 30 Tage ist mit einem höheren Überlastungsrisiko verbunden (HRR 1,52–2,28). Die Wochenänderung zeigte keine Assoziation. Beobachtungsstudie. | ✔ Abstract |
| Q7 | Nielsen et al. 2014, *JOSPT* 44(10) | Novizen mit >30 % Steigerung in 2 Wochen: HR 1,59 (0,96–2,66), **nicht signifikant**. | ✔ Abstract |
| Q8 | Damsted et al. 2019, *JOSPT* 49(4) | 20–60 % Steigerung gegenüber <20 %: mehr Verletzungen, **nur an Tag 21**. | ✔ Abstract |
| Q9 | Buist et al. 2008, *AJSM* 36(1) | 10-%-Regel gegenüber Standardplan: 20,8 % gegenüber 20,3 % Verletzungen, kein Effekt. | ✔ Abstract |
| Q10 | Videbæk et al. 2015, [PMID 25951917](https://pubmed.ncbi.nlm.nih.gov/25951917/) | Verletzungen pro 1000 h: Novizen 17,8, Freizeitläufer 7,7. | ✔ Abstract |
| Q11 | Vickers & Vertosick 2016, *BMC Sports Sci Med Rehabil* 8:26, [PMC5000509](https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509) | N = 2303. Riegel ist bis HM gut kalibriert, beim Marathon aber für die Hälfte der Läufer ≥10 min zu schnell. Die besten Prädiktoren sind Wochenumfang und frühere Rennzeit. **Modell 1** kombiniert eine Vorrennzeit mit dem Wochenumfang. | ✔ Abstract; **Koeffizienten nur aus Sekundärquelle** ([Rechner-Website](https://gradescale.fit/tools/race-predictor), [Übersicht](https://www.motera.app/marathon-race-time-predictor)), nicht gegen die Originalpublikation geprüft |
| Q12 | Keogh et al. 2019 (Review, 114 Gleichungen) | Es gibt kein universell bestes Marathonmodell. | aus REVIEW_CORRECTIONS §7 |
| Q13 | Tanda 2011, *JHSE* 6(3) ([Redalyc](https://www.redalyc.org/pdf/3010/301023457005.pdf)); Validierung Tanda 2022 | Marathonpace aus Wochenkilometern und Trainingspace der letzten 8 Wochen. Die Stichprobe ist klein und schnell; validiert ist das Modell nur für etwa 2:47–3:36 h (RMSE 5,4 min). | ✔ Formel; Gültigkeitsbereich ✔ |
| Q19 | Bell et al. 2023 (Deload, Delphi) | Nur Kraftsport, für Laufen eine Analogie. | aus §7 |

**Ohne direkte Evidenz** (alle [P]/[S], freigabepflichtig):

- 4 Wochen Mindesthistorie;
- HM 90/150 min und M 120/210 min;
- Schritt min(5 min, 10 %);
- 2 tolerierte Ausführungen;
- Deload alle 4 Wochen mit −20 %;
- Band ±5 %;
- Referenzalter 56 Tage.

---

## 2. Entscheidungsvorlagen Paket 1

### 2.1 E-1 short_history – Anfänger oder kurze App-Historie

**Heute (Code, `observation.ts`):**

- Die Basis kommt aus 4 Kalenderblöcken. Fehlende Blöcke führen zu `HISTORY_PARTIAL`.
- Eine importierte Historie (Garmin `provider`, bestätigte Screenshots) zählt als **beobachtet**; das Fenster reicht 60 Tage zurück.
- Selbstangaben (Erfahrung, Wochen-km, längster Lauf, Konsistenzwochen) können Stufe E ergeben (`selfEstablished`), aber nicht, wenn erfasste Läufe klar widersprechen. Sie zählen **nie** als beobachtete Wochen (RC-08).
- Selbst angegebene Leistungen (`performanceResults`) tragen immer `source: "self_reported"`. Ein Datentyp für eine **dokumentierte** Rennleistung existiert nicht.

**Empfehlung:** Vier beobachtete Wochen bleiben die vorläufige Produktheuristik [P]. Der Status hängt von der **Datenklasse** ab:

| Datenklasse | Kriterium | Plan in P1 |
|---|---|---|
| **D – dokumentiert** | ≥4 beobachtete Kalenderwochen, davon ≥3 konsistent. Import zählt sofort. | regulär |
| **S – erfahren, kurze App-Historie** | <4 beobachtete Wochen, Erfahrung ≠ Anfänger, plausible Selbstangaben, kein Widerspruch zu erfassten Läufen | regulär auf Stufe der Selbstangaben, gekennzeichnet «auf Basis deiner Angaben». **Keine Progression**, bis 2 tolerierte, dokumentierte Ausführungen vorliegen (Regel heute schon wirksam). **Keine Zielzeitbewertung** aus selbst angegebenen Leistungen; Ausnahme siehe 2.4. Neubewertung nach 4 Wochen. |
| **A – Laufanfänger** | Erfahrung = Anfänger, oder <4 Wochen ohne plausible Selbstangaben, oder Widerspruch | «vorläufiger Plan»: nur locker, keine Qualität, keine Zielbewertung. Neubewertung nach 4 Wochen. |

Grundregel: **Unbestätigte Angaben sind nie gleichwertig mit dokumentierten Leistungen.** Sie dürfen eine Stufe begründen (wie heute), aber keine Progression und keine Zielzeit.

- **Wissenschaft:** [E] Novizen haben pro Stunde ein etwa 2,3-fach höheres Verletzungsrisiko (Q10). [E] Für eine Mindesthistorie gibt es keine Studie.
- **Heuristik:** 4/3 Wochen [P]; Klasse S [P]; Widerspruchsregel [S] (heute schon im Code).
- **Wirkung:**
  - Anfänger: Klasse A, ruhiger Start.
  - Erfahrene Neukunden ohne Import: Klasse S. Sie werden **nicht** wie Anfänger behandelt.
  - Mit Garmin-Import: sofort Klasse D.
- **Distanzen:** Die Regeln gelten für alle gleich.
- **Offen:** SW-34, MED-19 (Wortlaut), Plausibilitätsregeln für Klasse S, späterer Datentyp «dokumentierte Leistung» (Import eines Rennergebnisses).

### 2.2 E-2/E-3 goal_capacity_check und Leistungsstufe

**Heute:**

- Es gibt keine Bewertung.
- Die Stufe (I/E/X) wird **bei der Planerstellung** festgelegt und bleibt im Plan fixiert.
- **Code-Befund:**
  1. Stufe I erhält **gar keine** Progression: `adapt.ts` prüft `canGrow … level === "E" || "X"`.
  2. Der I-Plan liegt mit 55 min/Woche und 30 min Long Run unter der Schwelle für Stufe E (75 min/Woche, 35 min längster Lauf). Selbst bei einer Neuplanung bliebe der Läufer auf Stufe I.
  3. Der I-Cap liegt bei HM/M bei 60 min und damit unter den Schwellen 90/120.
- Ergebnis: **Ein Anfänger bleibt heute dauerhaft auf Stufe I.**

**Empfehlung:**

- Die HM-/M-Schwellen bleiben **vorläufige Produktempfehlungen** [P]: HM 90 min Long Run und 150 min pro Woche, M 120 und 210. 5k/10k werden nicht beurteilt.
- Die Ampel unterscheidet vier Zustände:

| Zustand | Bedingung |
|---|---|
| **Ausreichend** | Beide Schwellen sind heute erfüllt. |
| **Erreichbar** | Die Schwellen sind bis zum Taper mit den **heute verfügbaren** Mechanismen erreichbar (§2.5). |
| **Erreichbar nach Ausbau** | Die Schwellen sind nur mit P2/P3 erreichbar. Es gibt nur einen Hinweis und **keinen** Aufbauplan; der reguläre Plan bleibt. |
| **Noch nicht ausreichend** | Die Schwellen sind auch mit dem P2/P3-Potenzial bis zum Taper nicht erreichbar. Weiter mit 2.3. |

- Für den Wochenumfang zählt **nur die aktuelle Basis**. Es gibt keine hypothetische Steigerung um +5 % pro Woche (siehe E-8).
- **Die Stufe ist kein Dauerzustand (E-3):** Die Ampel bewertet immer neu und speichert kein Etikett. Der Aufstieg von I nach E läuft ausschliesslich über die bestehenden Stufenregeln, angewendet auf **dokumentierte** Fortschritte. Sicherheitsgrenzen werden **nicht** umgangen: I-Caps, persönliche Grenzen und Bestätigungspflicht bleiben.
- **Abhängigkeit zur dynamischen Stufenbewertung (P2):** P1 darf einen Aufstieg erst anzeigen, wenn P2 drei Dinge liefert:
  - (a) eine I-Progression innerhalb der I-Grenzen (beginner_plan);
  - (b) eine Neubewertung der Stufe an festen Prüfpunkten, nach jedem Deload bzw. alle 4 Wochen, mit Vorschau und Bestätigung (basis_rebasing);
  - (c) eine I-Planlogik, die die Stufe-E-Schwelle überhaupt erreichen kann.
- Bis dahin zeigt P1 bei Stufe I und HM/M-Ziel den Zustand «Erreichbar nach Ausbau» bzw. «Noch nicht ausreichend» ehrlich an, ohne einen Aufstieg zu versprechen.
- **Wissenschaft:** [E] Höherer Umfang und längere Läufe gehen mit schnelleren Zeiten einher (Q4, Q5). [E] Einzellauf-Spikes über +10 % sind riskant (Q6).
- **Heuristik:** Schwellen [P]; Stufenschwellen 75/35 und 12 Wochen [P] (bestehend).
- **Wirkung:**
  - Anfänger mit HM-Ziel und ≥6 Monaten Zeit: heute «Noch nicht ausreichend» bzw. «Erreichbar nach Ausbau», nach P2 erreichbar.
  - Regelmässige Läufer: meist «Erreichbar nach Ausbau», solange P3 fehlt.
  - Erfahrene: meist «Ausreichend».
- **Offen:** SW-30 (Schwellen), SW-04 (I-Cap bleibt), Prüfpunkt-Rhythmus der Neubewertung (P2).

### 2.3 E-4 build_up_plan – Aufbauplan

**Heute:** Es wird immer ein Rennplan erstellt.

**Empfehlung:**

- Den Aufbauplan **übernehmen**, aber nur beim Zustand «Noch nicht ausreichend» (nicht bei «Erreichbar nach Ausbau»).
- Inhalt: locker und Long Run, keine W18–W21. Das Rennen bleibt sichtbar, Deload und Taper bleiben bestehen.
- **Wechsel in den Rennplan:**
  - Bei jedem Prüfpunkt (P2) wird 2.2 neu berechnet.
  - Ergibt sich «Erreichbar» oder «Ausreichend», zeigt Coach Peki eine **Vorschau**: welche Wochen sich ändern, welche Qualitätseinheiten neu dazukommen, unveränderte Vergangenheit. Der Wechsel erfolgt erst nach **Bestätigung**, technisch über den bestehenden Vorschau- und Bestätigungsmechanismus.
  - Ein automatischer Wechsel findet nicht statt.
  - Ein Rückwechsel erfolgt nur aus Sicherheitsgründen über die bestehenden Schutzpfade (B-2).
- **Keine dauerhafte Einstufung:** Es wird kein Status «unzureichend vorbereitet» gespeichert. Die Anzeige lautet «aktueller Stand» mit Datum der nächsten Prüfung.
- Textentwurf: «Deine aktuelle Basis reicht für dieses Ziel bis zum Renntag voraussichtlich noch nicht. Coach Peki baut deine Grundlage auf und prüft am [Datum] erneut.»
- **Wissenschaft:** [E] Q10 (Risiko bei Novizen). [E] Q9: Pauschale Steigerungsregeln schützen nicht.
- **Heuristik:** Qualitätsverzicht [S]; Wortlaut [P/MED].
- **Abhängigkeit:** Ohne P2-Prüfpunkte gibt es keinen Wechsel. Deshalb soll der Aufbauplan **erst zusammen mit P2** aktiv werden. P1 zeigt bis dahin nur den Zustand an.
- **Offen:** MED-19, Zeitpunkt der Aktivierung (mit P2).

### 2.4 E-5/E-6 goal_time_check – Zielzeit

**Heute:** Es gibt keine Bewertung.

**Empfehlung:** Die Bewertung ist **rein informativ**: keine Änderung von Trainingspaces, keine Kategorie «unrealistisch». Kategorien: «plausibel» (Ziel höchstens 5 % schneller als die zentrale Einschätzung oder langsamer), «ambitioniert» (mehr als 5 % schneller), «nicht beurteilbar».

| Ziel | Modell | Voraussetzungen | Anzeige |
|---|---|---|---|
| 5k/10k/HM | Riegel (k = 1,06), Referenz ≥5 km | Referenz ≤56 Tage, Datenklasse D oder S mit Rennergebnis | Kategorie, Zeit auf 1 min gerundet |
| **M, auch Erstmarathon** | **Vickers & Vertosick, Modell 1:** HM-Referenz (Riegel k = 1,07) plus **dokumentierter Wochenumfang** als Mass der Ausdauerbasis | HM-Referenz ≤56 Tage; 4 dokumentierte Wochen (Klasse D); Kapazität nicht «Noch nicht ausreichend» | Kategorie und gerundete Einschätzung: Modellwert auf 5 min gerundet ± 5 min (z. B. «etwa 4:25–4:35 h»), keine Sekunden. Die Spanne ist eine Darstellungsregel [P], **kein** Konfidenzintervall. |
| M ohne HM-Referenz oder ohne dokumentierten Umfang | – | – | nicht beurteilbar |

- **Warum Modell 1 [E]:** Q11 zeigt, dass Riegel den Marathon unterschätzt und Wochenumfang plus Vorrennzeit die besten Prädiktoren sind. Modell 1 bildet genau diese beiden Grössen ab. Es gibt **keine pauschale +10-min-Korrektur**: Der Abstand zu Riegel ergibt sich individuell aus dem Umfang (bei 39,7 km/Woche +16 min, bei mehr Umfang weniger).
- **Nicht gewählt:** Tanda 2011 (Q13) ist nur für 2:47–3:36 h validiert; Freizeit-Erstmarathons liegen meist ausserhalb. Riegel allein ist für M ungeeignet (Q11).
- **Grenzen:**
  - Die Koeffizienten von Modell 1 stammen bisher **nur aus einer Sekundärquelle** und sind vor der Implementierung zwingend gegen die Originalpublikation zu prüfen. Ohne diese Prüfung ist M «nicht beurteilbar».
  - Die Prognosestreuung konnte nicht verifiziert werden. Deshalb gibt es nur eine Spanne und eine Kategorie, keine Punktprognose.
  - Der lange Lauf ist **kein** Modellinput. Bei Kapazität «Erreichbar nach Ausbau» erscheint zusätzlich der Hinweis «setzt voraus, dass dein langer Lauf bis zum Taper wächst».
- **Heuristik:** ±5 %, 56 Tage, 5-min-Rundung [P].
- **Offen:** SW-31a (Cross-Distance bis HM; Q11 stützt das), F-3, Verifikation der Koeffizienten, Wortlaut der Spanne.

### 2.5 E-7/E-8 progression_corridor – Progressionsspielraum

**Heute (Code und Simulation, Skript §[2]):**

- Ein Long-Run-Schritt (+5 min) ist nur möglich, wenn mehrere Bedingungen zusammentreffen:
  - Stufe E/X;
  - 2 tolerierte, **unverbrauchte** Ausführungen mit mindestens der aktuellen Dauer (B-4);
  - keine Deload-, Taper- oder Renntage (B-2);
  - keine gleichzeitige Qualitätssteigerung (nur eine Achse pro Woche);
  - Bestätigung durch den Nutzer;
  - Einhaltung **aller** Grenzen: absolut, D30 × 1,10 sowie **L30 × 1,10 km bei der schnellsten lockeren Pace**.
- **Der Schritt ändert nur die nächste einzelne Einheit.** Die folgenden langen Läufe bleiben auf dem Planwert, eine Fortschreibung gibt es nicht.
- Die persönliche km-Grenze wirkt effektiv als **etwa +5,5 %** auf den aktuellen längsten Lauf. Ein Schritt von 5 min ist deshalb erst ab etwa 90 min Long Run zulässig.

| Profil | Long Run heute | Ergebnis Simulation bis Taper | Grund |
|---|---|---|---|
| B-5K | 30 | **30** | Stufe I: keine Progression |
| R-10K | 60 | **60** | km-Grenze 63,4 min < 65 |
| HM-2h | 80 | **80** | km-Grenze 84,6 min < 85 |
| M-4:20 | 105 | **einzelne Läufe à 110, nie mehr** (5 Schritte, jeweils 105 → 110) | keine Fortschreibung; jeder Schritt verbraucht seine Evidenz |

**Empfehlung:**

- Die Korridoranzeige wird **übernommen**, zeigt aber **zwei getrennte Werte**:
  1. **«Heute möglich»**: exakt das, was die bestehenden Mechanismen zulassen (Tabelle oben; berechnet mit derselben Logik, keine eigene Formel).
  2. **«Potenzial nach Ausbau (P2/P3)»**, gekennzeichnet als «noch nicht verfügbar». Es gelten die vorgeschlagenen Regeln:
     - Schritt nach 2 tolerierten Ausführungen der aktuellen Dauer;
     - verbrauchte Evidenz zählt nie erneut;
     - nur Ladewochen, keine Deload-, Taper- oder Renntage;
     - Schritt ≤ **min(5 min, 10 % des aktuellen Long Runs)** [E/S, Q6];
     - persönliche und absolute Grenzen unverändert;
     - keine automatische Steigerung, jeder Schritt bestätigt;
     - **kein** hypothetischer Zuwachs der Wochenbasis.
- **Folge für P3:** Bei unveränderter km-Grenze sind Schritte unter etwa 90 min Long Run nur mit einem **feineren Variantenraster** möglich (heute 5 min). Für P3 ist zu entscheiden: feineres Raster oder Anpassung der Grenzlogik. Beides ist eine SW-Entscheidung.

| Profil | Potenzial 5-min-Raster | Potenzial 1-min-Raster | ohne km-Grenze (nur zur Einordnung) |
|---|---|---|---|
| B-5K (I) | 30 | 33 (nur mit P2: I-Progression) | 30 |
| R-10K | 60 | 72 | 80 |
| HM-2h | 80 | **98** (Schwelle 90 nach 3 Schritten) | 100 |
| M-4:20 | **130** (Schwelle 120 nach 3 Schritten) | 130 | 130 |

- **Offen:** Raster bzw. Grenzlogik (P3), SW-Freigabe für min(5 min, 10 %), Anzeigeform «Potenzial».

### 2.6 E-9/E-10 deload_and_taper

**Empfehlung:** Die bestehenden Parameter **beibehalten**:

- Deload alle 4 Ladewochen mit −20 % [K/P];
- Taper: 5k 7 d −30 %, 10k 7 d −35 %, HM 10 d −40 %, M 17 d −27,5/−50 % [P].

Wissenschaftliche Alternativen bleiben dokumentiert, **ohne Implementierung**:

- HM 14 d und M 21 d (Q1–Q3; Q3: strikter 3-Wochen-Taper bei Freizeit-Marathonläufern);
- Tiefe −41–60 % (Q1, Q2).

Die heutigen Taper für 5k/10k sind kürzer und flacher als der Evidenzbereich. Das ist sicherheitskonservativ, aber kein Schaden.

**Offen:** SW-10, SW-12, SW-13 (unverändert).

### 2.7 E-11 Taperübergang – Rückgang auf 34 min

**Reproduktion** (Skript §[5]): Basis 135 min/Woche, Long Run 60 min, 10k, Taper 7 Tage.

| Fall | Trainingstage, Renntag | Taperbeginn | Kalenderwoche des Taperbeginns | 7 Tage vor Taper | Taper (7 d, Budget 88) |
|---|---|---|---|---|---|
| A | Di/Do/So, Rennen So | So 14.03. | **34 min** (Do W16) | 94 | 75 |
| B | Di/Do/Sa, Rennen So | So 14.03. | 94 (Do W16, Sa Long 60) | 94 | 75 |
| C | Di/Do/So, Rennen Sa | Sa 13.03. | **34** | 94 | 60 |
| D | Di/Mi/Do/So, Rennen So | So 14.03. | **34** | 94 | 75 |
| E | Mo/Mi/Fr, Rennen So | So 14.03. | 94 (Mi Long 60, Fr W16) | 94 | 75 |

**Gegenproben** mit einer lokalen Ein-Zeilen-Änderung, die nicht committet ist:

- Ohne die K-Z-Einheitenbegrenzung kommen in allen Fällen 30–50 min lockerer Lauf am Dienstag bzw. Montag hinzu. Die Kalenderwoche erreicht dann 84–149 min, also ≤ Wochenbudget.
- Ohne die F6-Tagesgrenze bleibt in A/C/D der Long Run (35 min) am Taperstarttag erhalten, aber der Taper überschreitet dann sein Budget (110 statt ≤88 min).

**Ursachen:**

| Ursache | Befund | Einordnung |
|---|---|---|
| Budgetfehler (B-5) | Das Wochenbudget der Übergangswoche beträgt etwa 128 min und wird nicht ausgeschöpft. B-5 begrenzt hier nicht. | **kein Fehler** |
| Gewählte Trainingstage | Entscheidend für den grossen Unterschied. Fällt der Long-Run-Tag (So) auf den Taperstarttag (A/C/D), erhält dieser Tag nur sein Tagesbudget (135/7 × 0,65 ≈ 12,5 min). Kein Long Run passt hinein, er entfällt. Liegt er davor (B/E), bleibt er voll erhalten. | Folge der Tageswahl |
| Bestehende Abstandsregeln | Nicht ursächlich: Dienstag bzw. Montag sind konfliktfrei (Gegenprobe K-Z). | **kein Einfluss** |
| Gewollter F6-Schutz | Die datumsgenaue Tagesgrenze am Taperstarttag verhindert, dass der Taper sein Budget überschreitet (Gegenprobe: 110 > 88). | **gewollt, korrekt** |
| K-Z-Einheitenbegrenzung (Altregel 2.0.0, in F6 bewusst beibehalten) | Sie wendet den Taperfaktor der Woche (0,65) auf die Zahl der lockeren Einheiten der **ganzen** Übergangswoche an, also auch auf die 6 Tage vor dem Taper. Deshalb fehlt in allen Fällen der lockere Lauf am Wochenanfang. | gewollte Nicht-Regressionsregel, aber **überkonservativ**; kein Rechenfehler |

**Einordnung:**

- Die «34 min» sind ein **Kalenderwochen-Artefakt**. Über die tatsächlichen 7 Tage vor dem Taper liegen alle Fälle bei 94 min (70 % der Basis), weil der Long Run vom Sonntag davor mitzählt.
- Der Taper beginnt dadurch faktisch weich einige Tage früher. Das ist sicherheitlich unproblematisch und liegt innerhalb der Taper-Evidenz (Q1: etwa 2 Wochen).

**Empfehlung:**

- **Keine dringende Korrektur.** F6 bleibt unverändert.
- Optional später (mit P3 oder E-10): Die K-Z-Begrenzung nur auf Tapertage anwenden. Das erhöht die Belastung in der Woche vor dem Taper gegenüber heute (+30–50 min, innerhalb der Basis) und braucht deshalb eine SW-Entscheidung.
- Die frühere Einstufung als «Befund/Korrektur vor P1» in Revision 1 wird hiermit **zurückgenommen**.

---

## 3. Praxisprofile (korrigiert)

Echte Engine auf Stand `fad2f8c`, Stichtag 23.12.2026, synthetische Daten (Skript §[1]–[4]). Die Werte «mit P1» sind die vorgeschlagenen Regeln **rechnerisch angewendet**; sie sind nicht implementiert.

| | **B-5K** Einsteiger | **R-10K** regelmässig | **HM-2h** | **M-4:20** Erstmarathon |
|---|---|---|---|---|
| Historie (dokumentiert) | 3 Wochen, 20/20/30 min | 4 Wochen, 35/40/60 min | 4 Wochen, 40/45/40/80 min | 4 Wochen, 45/50/45/105 min |
| Basis / Stufe | 70 min (≈9 km) · I · `HISTORY_PARTIAL` | 135 min (21,6 km) · E | 205 min (34,2 km) · E | 245 min (39,7 km) · E |
| Längster Lauf (30 d) | 30 min | 60 min | 80 min | 105 min |
| Vorbereitung bis Rennen | 10,4 Wochen (06.03.) | 12,6 Wochen (21.03.) | 14,6 Wochen (04.04.) | 17,6 Wochen (25.04.) |
| Referenz | keine | 5 km 26:00 | 10 km 54:30 | HM 2:02:00 |
| Plan heute: Woche (Laden / Deload / Taper) | 55 / 50 / 25 min, nur 2 Einheiten | 133–135 / 105 / 34 (Kalenderwoche) / 75 | 155–185 / 135–143 / 123 / 105 | 230–240 / 193–195 / 200 / 170 / 105 |
| **E-1 Datenklasse** | **A** → vorläufiger Plan, keine Qualität | D | D | D |
| **E-2 Kapazität** | nicht beurteilt (5k) | nicht beurteilt (10k) | Umfang 205 ≥ 150 ✔; Long Run 80 < 90; heute 80 → **Erreichbar nach Ausbau** (P3: 98) | Umfang 245 ≥ 210 ✔; Long Run 105 < 120; heute einzeln 110 → **Erreichbar nach Ausbau** (P3: 130) |
| **E-4 Aufbauplan** | nein | nein | nein (regulärer Plan bleibt) | nein |
| **E-7 Korridor heute / Potenzial** | 30 / 33 (erst mit P2) | 60 / 72 | 80 / 98 | einzeln 110 / 130 |
| **E-5 Zielzeit** | nicht beurteilbar | Riegel 54:12 gegen 55:00 → **plausibel** | Riegel 2:00:15 gegen 1:59 (−1 %) → **plausibel** | Vickers M1: 4:30:30 → Anzeige **«etwa 4:25–4:35 h»**; Ziel 4:20 = −3,9 % → **plausibel**, Hinweis «setzt Long-Run-Ausbau voraus». Vorbehalt: Koeffizienten noch nicht verifiziert, sonst «nicht beurteilbar» |
| Hinweise / Warnungen | «Vorläufiger Plan – Coach Peki prüft deine Basis nach 4 Wochen neu.» | keine. Übergangswoche 34 min ist ein Kalenderartefakt (E-11) | «Für einen HM empfiehlt Coach Peki etwa 90 min langen Lauf. Die schrittweise Steigerung folgt in einer späteren Version.» | wie HM mit 120 min. Umfang ≈40 km/Woche liegt an der Fokkema-Grenze (Q5) |
| Stufenentwicklung | bleibt heute I (Code-Befund 2.2); Aufstieg erst mit P2 | – | – | – |

**Korrekturen gegenüber Revision 1:**

- HM-2h war fälschlich «erreichbar mit 2 Schritten» und ist jetzt «Erreichbar nach Ausbau»: heute technisch 80 min.
- M-4:20 war «150 min erreichbar»; heute sind nur einzelne Läufe à 110 min möglich, das Potenzial liegt bei 130.
- R-10K: Der Korridor sinkt von 90 auf 60 (heute) bzw. 72 (Potenzial).
- Der Taperbefund ist kein Fehler (E-11).
- Die M-Zielzeit ist jetzt mit Modell 1 bewertbar statt «nicht beurteilbar», unter Vorbehalt der Verifikation.

---

## 4. Entscheidungstabelle E-1 bis E-11

| Nr. | Noch zu entscheiden | Empfehlung | Typ | Katalog |
|---|---|---|---|---|
| E-1 | Datenklassen D/S/A. 4 beobachtete Wochen (davon 3 konsistent) als vorläufige Heuristik. Selbstangaben begründen höchstens eine Stufe, keine Progression und keine Zielzeit. | annehmen | [S/P] | SW-34, MED-19 |
| E-2 | HM 90/150 und M 120/210 als vorläufige Schwellen. Vier Ampelzustände inklusive «Erreichbar nach Ausbau». Umfang nur aus aktueller Basis. | annehmen | [P] | SW-30 |
| E-3 | Stufe ist kein Dauerzustand. Aufstieg nur über dokumentierte Fortschritte und bestehende Stufenregeln. I-Caps bleiben. Aufstieg setzt P2 voraus (I-Progression, Prüfpunkte, erreichbare E-Schwelle). | annehmen; P2-Abhängigkeit festschreiben | [S/P] | SW-04 |
| E-4 | Aufbauplan nur bei «Noch nicht ausreichend». Wechsel in den Rennplan per Vorschau und Bestätigung an P2-Prüfpunkten. Kein gespeichertes Etikett. Aktivierung erst mit P2. | annehmen | [S/P/MED] | MED-19 |
| E-5 | 5k–HM über Riegel; M (auch Erstmarathon) über Vickers-Modell 1 mit HM-Referenz und dokumentiertem Wochenumfang, Anzeige als Spanne. **Vorbedingung:** Koeffizienten gegen die Originalpublikation verifizieren. | annehmen unter Vorbedingung | [E/P] | SW-31a, F-3 |
| E-6 | Rein informativ, ±5 %, Referenz ≤56 Tage, keine Kategorie «unrealistisch», keine Pace-Änderung | annehmen | [P] | – |
| E-7 | Korridor mit getrennter Anzeige «heute möglich» (aus den bestehenden Mechanismen berechnet) und «Potenzial nach Ausbau» | annehmen | [P] | – |
| E-8 | Regeln für das Potenzial: 2 tolerierte Ausführungen, keine verbrauchte Evidenz, keine Steigerung in Deload/Taper, bestehende Grenzen, Schritt ≤ min(5 min, 10 %), keine Automatik, kein +5 %-Umfang. Für P3: feineres Raster oder Grenzlogik entscheiden. | annehmen; Raster-/Grenzfrage an P3 | [E/S/P] | SW (neu) |
| E-9 | Deload 4 Wochen / −20 % beibehalten | annehmen | [K/P] | SW-10 |
| E-10 | Taper-Parameter beibehalten; Alternativen (HM 14 d, M 21 d, −41–60 %) nur dokumentiert | annehmen | [E/P] | SW-12, SW-13 |
| E-11 | Kein Fehler. F6 korrekt, Hauptursache ist die Tageswahl. Die K-Z-Begrenzung ist überkonservativ; eine optionale spätere Lockerung nur auf Tapertage braucht eine SW-Entscheidung. | keine Korrektur vor P1 | Code/SW | – |

**Reihenfolge für die Umsetzung:**

1. P1-Anzeige: E-1, E-2, E-5, E-6 und E-7.
2. P2: E-3 und E-4, Aktivierung des Aufbauplans.
3. P3: Potenzial in E-7/E-8 wird zu «heute möglich».

Die Freigaben (SW/MED) treffen die zuständigen Personen. Diese Vorlage ist keine Freigabe.
