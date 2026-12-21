# Coach Peki – Konzept Phase 9.5d.8: Zielkonflikte, Progression und Transparenz

Stand: 21.12.2026 (vorbereitet in Phase 9.5d.7b) · Grundlage: `main` `4355491`, Engine `2.0.0` ·
**Konzept, keine Umsetzung.** Keine Regel und kein Parameter ist geändert. Jede Variante braucht vor der Umsetzung die
genannten Fach- und PO-Freigaben (PO-Entscheid D9 A: Änderungen nur in einer separaten, geprüften Umsetzungsphase).

Zugehörig: [Simulation](CP_SCIENTIFIC_SIMULATION_9_5D7B.md) (Befunde F1–F8) ·
[Sportwissenschaft](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md) (neu: SW-27–SW-30) ·
[Medizin](CP_SCIENTIFIC_MEDICAL_REVIEW.md) (neu: MED-18–MED-19) · [PO-Entscheide](CP_SCIENTIFIC_PO_DECISIONS.md) ·
[Pilotaktivierung](CP_SCIENTIFIC_PILOT_ACTIVATION.md).

## 0. Ziel und Leitplanken

Die Engine soll **sinnvolle Pläne** erstellen, **individuelle Belastungsgrenzen respektieren** und **Zielkonflikte
verständlich erklären**. Ausdrücklich **nicht** Ziel ist es, Long Runs, Umfang oder Intensität zu erzwingen.
Unverändert gelten:

- Sicherheitsrangfolge (stop > hold > reduced > unknown > normal);
- keine Umrechnung von Fussball in Laufkilometer;
- kein Nachholen;
- Wachstum nur nach bestätigter Verträglichkeit;
- Vorschau und Bestätigung für jede Planänderung.

Grundlage sind die vorhandenen Quellen. S1–S6 werden nicht wiederholt:

| Quelle | Aussage, die hier genutzt wird |
|---|---|
| S5 AD-11 Schritt 5 | Unter konfliktfreien Tagen zuerst «Planphase, **Nutzerpriorität**, bestätigte Dosis und Erholungsfenster» erfüllen. Die Nutzerpriorität ist heute nicht umgesetzt. |
| S5 AD-11 Schritt 6 | Wenn Long Run und Qualität nicht beide passen, je nach Ziel priorisieren (Marathon: häufig Long Run); bevorzugt eine Einheit reduzieren oder auslassen. |
| S5 AD-12 | Ausdrücklich vorgesehen: Fussballtraining «**bestätigt leicht**». Heute gibt es dafür kein Eingabefeld. |
| S4 §5.4 | Dosisachsen sind Easy-Gesamtvolumen (+2–5 min), Walk-Run, Long Run (+5 min), Qualität und **Frequenz**. Umgesetzt sind nur Long Run und Qualität. |
| S4 §6.1 | Ein Phasenwechsel braucht eine passende Basis, nicht nur ein Datum. Bei Vorbereitungslücke gibt es eine Warnung, keine Kompression. |
| `football-concurrent-2021` / `-2024` | Fussball als eigene Belastung nach Art, Dauer und Anstrengung erfassen. Es gibt kein allgemein gültiges Erholungsintervall. |
| `load-injury-2025` | Distanzsprünge einzelner Läufe relativ zum längsten Lauf der letzten 30 Tage; Grundlage des persönlichen Long-Run-Deckels. |
| `doherty-marathon-2020` | Long Run ist für die Marathonvorbereitung direkt relevant (S1 `long-run-context`). |

## 1. Ursachenanalyse (aus Code und vorhandenen Simulationen)

Die «Was-wäre-wenn»-Werte unten stammen aus derselben Simulationsumgebung wie
[CP_SCIENTIFIC_SIMULATION_9_5D7B.md](CP_SCIENTIFIC_SIMULATION_9_5D7B.md). Es sind nur Profilvarianten, keine Codeänderung.

### U1 – Warum Fussball und Lauftage alle Qualitätseinheiten verhindern (F1)

1. **Fussballtraining gilt immer als harte Last.** `calendar.ts` `externalEventsOn` stuft jedes Fussballtraining als
   `unknown` ein. `isHardLoad(unknown) = true`. Eine Angabe «leicht» kann nicht erfasst werden, obwohl S5 AD-12 sie
   vorsieht.
2. **Symmetrische Nachbartag-Sperre.** `hardDayConflict` sperrt für jede neue fordernde Einheit (Long Run **und**
   Qualität) denselben Tag sowie den Tag davor und danach.
3. **Long Run zuerst.** Für den Marathon gilt `preferLong`. Der Long Run wird zuerst gesetzt, am liebsten auf den
   spätesten Wochenendtag. Danach muss die Qualitätseinheit mehr als einen Tag Abstand zum Long Run haben.
4. **Ergebnis bei P2b** (Fussball Di, Lauftage Mo/Mi/Fr/Sa):
   - Mo und Mi sind wegen Di gesperrt.
   - Der Long Run liegt auf Sa.
   - Fr liegt direkt neben Sa.
   - Damit gibt es **keinen zulässigen Qualitätstag**, und zwar in jeder Woche.

   Das ist kein Platzierungsfehler. Unter den heutigen Regeln existiert in diesem Kalender schlicht kein zulässiger Tag.
5. **Keine Erklärung für den Nutzer.** Der Grund `SAME_OR_ADJACENT_HARD_DAY` wird nur auf **Wochenebene** gespeichert.
   Die UI zeigt aber nur Gründe auf Einheiten- und Planebene (`PekiPage.tsx`, `PekiPlanUpgradeCard.tsx`). Eine fehlende
   Einheit hat keine Karte, an der ein Grund erscheinen könnte.

| Variante (synthetisch) | Qualität | Long Run |
|---|---|---|
| P2b Fussball Di, Lauftage Mo/Mi/Fr/Sa | **0** | 115 min |
| P2b, Fussball als «leicht» (rechnerisch: ohne Fussballtermin) | 20 | 115 min |
| P2c Lauftage Mi/Do/Sa/So | 20 | 115 min |
| P2d Lauftage Mo/Do/Sa | 20 | 115 min |

### U2 – Warum bei 2 × Fussballtraining + Spiel keine Long Runs entstehen (F7)

1. Bei P2 (Training Di/Do, Spiel Fr, Lauftage Mo/Mi/Sa) liegen **alle drei Lauftage** direkt neben einem
   Fussballtermin. Damit ist kein Tag für eine fordernde Einheit zulässig.
2. **Der Long Run ist als «fordernd» eingestuft.** Die Vorlagen W07–W10 haben `load: demanding`. Für sie gilt deshalb
   dieselbe Nachbartag-Regel wie für Intervalle. S5 AD-11 Schritt 6 erlaubt eine zielabhängige Gewichtung, die
   Umsetzung unterscheidet aber nicht.
3. **Volumenkollaps.** Lockere Läufe neben Fussball werden zu Erholungsläufen (W06). W06 hat nur die Varianten 20 und
   25 min. Deshalb hat jede Woche 3 × 25 = 75 min, obwohl die beobachtete Wochenbasis deutlich höher ist. Das restliche
   Budget bleibt ohne Hinweis ungenutzt.
4. Der Plan enthält keinen Hinweis, welche Lauftage einen Long Run ermöglichen würden.

| Variante (synthetisch) | Spitzenwoche | Long Run | Qualität |
|---|---|---|---|
| P2 Lauftage Mo/Mi/Sa | 75 min | **0** | 0 |
| P2 mit Lauftagen Mo/Mi/**So** | 160 min | 110 min jede Woche | 0 |
| P2 mit Lauftagen Mo/Mi/Sa/So | 185 min | 110 min | 0 |
| P2 mit Training als «leicht» (rechnerisch: ohne Training, Spiel Fr bleibt) | 170 min | 110 min | 15 |

### U3 – Warum der Marathonplan über Wochen ohne Progression bleibt (F2)

1. **Der Long Run startet flach.** In `planner.ts` `chooseLong` gilt Ziel = min(Deckel, D30). Der Plan beginnt also bei
   der zuletzt tatsächlich gelaufenen Dauer, nicht beim persönlichen Deckel D30 × 1,10. So ist es gewollt: S4 §5.4
   verlangt «keine geplante serielle Kette ohne tatsächliche Bestätigung».
2. **Die Wochenbasis ist eingefroren.** `weeklyBase` wird bei der Planerstellung aus dem 28-Tage-Median berechnet und
   gilt für alle Wochen. Die Wochenhülle (× 1,05) kürzt nur, sie steigert nie.
3. **Es fehlen zwei Dosisachsen.** Der Plan-Check (`adapt.ts`) kennt nur `progress_quality`, `intro_quality` und
   `progress_long` (+5 min). Die in S4 §5.4 genannten Achsen **Easy-Volumen** und **Frequenz** sind nicht umgesetzt.
   Revisionen ersetzen einzelne Einheiten, berechnen die Wochenbasis aber nicht neu. Ein neues Upgrade ist für 2.x-Pläne
   nicht möglich (`current_version`).
4. **Kein Ausblick.** Alle späteren Wochen zeigen denselben Wert. Für den Nutzer wirkt der Plan deshalb wie «keine
   Progression», auch wenn über bestätigte Plan-Checks Wachstum möglich ist.
5. **Rechnerische Obergrenze für P1** (nur bestätigte Schritte, alle vertragen):
   - 12 Belastungswochen mit Long Run;
   - +5 min frühestens nach 2 vertragenen Ausführungen, also höchstens etwa 6 Schritte;
   - Long Run 110 → etwa **140 min**, bei P1-Pace ≈ 26 km; Deckel E Marathon 150 min / 26 km;
   - Woche 245 → etwa 275 min.

   Zum Vergleich plante 1.1.0 einen Long Run bis 29 km. Ob dieser Korridor für einen Marathon genügt, ist eine Fachfrage
   (SW-29, PO D12 B).

### U4 – Warum bei kleiner Basis teils kein Hinweis auf unzureichende Vorbereitung erscheint (F4)

1. In `planner.ts` `phaseCalendar` entsteht `RACE_PREPARATION_GAP` auf zwei Wegen:
   - bei Stufe I/R/U immer für HM und Marathon;
   - bei Stufe E/X **nur aus der verfügbaren Zeit** (Wochen bis zum Taper gegenüber den Phasenfenstern).
2. **Es gibt keine Kapazitätsprüfung.** Ob der erreichbare Long Run und Wochenumfang bis zum Renntag zum Ziel passt,
   wird nicht geprüft. In `config.ts` existiert dafür auch kein Zielwert, nur Obergrenzen.
3. **Beispiel P3b:** 3 Wochen mit je 2 Läufen (30 und 45 min) ergeben 75 min pro Woche und D30 45 min. Damit ist die
   Stufe E erreicht («beobachtet regelmässig», die Konsistenz ist nur ein Hinweis). Der Marathonplan beginnt mit einem
   Long Run von 40 min, höchstens 45 min (7 km), und hat 16 Qualitätseinheiten. Ein Hinweis erscheint nicht.
4. Die Selbsteinschätzung «Anfänger» wird überstimmt, weil die Beobachtung Vorrang hat. Das ist so beabsichtigt (S2).

### U5 – Was heute für Prioritäten, Trainingstage und Erholung fehlt

| Thema | Heute | Lücke |
|---|---|---|
| Nutzerpriorität | – | S5 AD-11 Schritt 5 nennt sie, umgesetzt ist sie nicht |
| Fussballintensität | Training immer `unknown`, Spiel immer `high` | keine Angabe «leicht», «normal» oder «intensiv» je Termin |
| Verfügbare Tage | feste Lauftage; optionaler `longRunDay` | keine «möglichen Zusatztage», keine Mindestanzahl, kein Hinweis auf bessere Tage |
| Erholungszeiten | ±1 Kalendertag, symmetrisch | keine Uhrzeit, keine Unterscheidung vor/nach Spiel, keine Unterscheidung Long Run/Intervall |
| Zielvereinbarkeit | nur Zeitlücke | keine Kapazitätsprüfung, keine Alternativen |

## 2. Lösungsvarianten

Legende Freigaben: **SW** sportwissenschaftlich · **MED** medizinisch · **PO** Produktentscheid. Migrationsbedarf:
Neue optionale Profilfelder und Grundcodes passen in die heutige SQL-Dokumentprüfung, die nur Tageslisten und
Länge/Typ der Grundcodes prüft. **Neue Vorlagen (W25+), andere Deckel oder neue Pflichtfelder brauchen eine Migration**
der Prüffunktion `peki_scientific_document_errors`.

### K – Kalender und Fussball (F1, F7; Fragen 1, 4, 5)

| ID | Variante | Betroffene Regeln / Module | Freigaben | Risiko | Empfehlung |
|---|---|---|---|---|---|
| K1 | **Fussballintensität je Termin** («leicht», «normal», «intensiv», «unbekannt»; Standard «unbekannt»). «Leicht» gilt als `low` und sperrt keine Nachbartage. | S5 AD-09/AD-12, C07 · `pekiEngine.ts` (Profiltyp), `calendar.ts`, Profilformular, `planDocument.ts`, Texte | SW-27, PO D14 | Selbstauskunft unterschätzt die Last. Abhilfe: konservativer Standard und eine Erklärung | **umsetzen** |
| K2 | **Zielabhängige Nachbartag-Regel:** Long Run (W07–W10) und Intervalle unterscheiden. Ein **lockerer** Long Run darf am Tag **vor** einem Fussballtraining liegen (nicht vor einem Spiel), wenn der Check-in «frisch/normal» ist. Nach einem Spiel bleibt der Folgetag gesperrt. | S5 AD-11 Schritt 4/6, S6 C07 · `calendar.ts` `hardDayConflict`, `planner.ts` Platzierung | SW-28, MED-18 | Kumulierte Last. Abhilfe: nur «lockerer» Long Run, nur mit frischem Check-in, Wochenhülle bleibt | prüfen lassen; **nach** K1 |
| K3 | **Platzierungsalternativen prüfen:** Wenn Long Run und Qualität nicht beide passen, jede zulässige Kombination prüfen und erst dann ganz verzichten (Marathon: Long Run vor Qualität). | S5 AD-11 Schritt 6 · `planner.ts` `placeLong`/`placeQuality` | SW-23 (bestehend) | gering, keine neue Last | **umsetzen** (reine Suchverbesserung) |
| K4 | **Tagesvorschlag statt stiller Lücke:** Gibt es keinen zulässigen Tag für Long Run oder Qualität, berechnet die Engine, welche **andere Wahl der Lauftage** das ermöglichen würde (z. B. «Sa → So»), und zeigt den Vorschlag in der Vorschau an. Ohne Bestätigung ändert sich nichts. | S5 AD-11 Schritt 5 · neues Modul `calendarAdvice.ts`, Vorschau-UI, Texte | PO D15 | keines für die Belastung (nur ein Hinweis) | **umsetzen** |
| K5 | **Erholungsläufe neben Fussball nicht auf 25 min deckeln:** Neben Fussballtraining (nicht Spiel) normale lockere Läufe W04/W05 im Rahmen des Wochenbudgets zulassen. Alternativ längere W06-Varianten (neue Varianten → Migration). | S4 W06, S5 AD-09 · `planner.ts` `easyChoice`, ggf. `library.ts` | SW-28 | etwas mehr Volumen neben Fussball. Abhilfe: Budget und Hülle bleiben | prüfen lassen |
| K6 | **Nutzerpriorität je Plan:** «Fussball zuerst» (heute), «ausgewogen», «Laufziel zuerst». Bei «Laufziel zuerst» wird ein Fussballtraining neben dem Long Run als «optional, locker» markiert. Externe Termine werden nie gelöscht oder verschoben. | S5 AD-11 Schritt 5 · Profil, `calendar.ts`, Texte | SW-27, MED-18, PO D1 (später B/C) | Nutzer überschätzt die Erholung | nach dem Pilot; Grundlage für D1 B/C |

### P – Progression und Ausblick (F2; Frage 2)

| ID | Variante | Betroffene Regeln / Module | Freigaben | Risiko | Empfehlung |
|---|---|---|---|---|---|
| P1 | **Fehlende Achse Easy-Volumen** (S4 §5.4): Der Plan-Check schlägt +2–5 min in einer lockeren Einheit vor, nach 2 vertragenen Wochen ohne Lastsignal. Nur eine Achse pro Plan-Check. | S4 §5.4, S5 AD-15, C05 · `adapt.ts` (neue Aktion `progress_easy`), Texte | SW-29 | gering, kleine bestätigte Schritte | **umsetzen** |
| P2 | **Rebasing der Wochenbasis:** Beim Plan-Check wird die Wochenbasis aus dem aktuellen 28-Tage-Median neu berechnet. Die Hülle bleibt 1,05 der neuen Basis, und künftige offene Wochen werden per Vorschau angepasst. | S3 §10, C04 · `revision.ts`, `adapt.ts`, `observation.ts` | SW-29 | gering, folgt nur dem tatsächlich Gelaufenen | **umsetzen** |
| P3 | **Fehlende Achse Frequenz** (S4 §5.4): zusätzliche verfügbare Einheit mit bestehendem Volumen | `adapt.ts` | SW-29 | gering | nach P1/P2 |
| P4 | **Sichtbarer Progressionskorridor:** Spätere Wochen zeigen «vorläufig, wächst nur nach bestätigter Verträglichkeit: bis etwa X min Long Run bis Woche Y». Das ist eine reine Anzeige, keine geplante Last. | S4 §5.4 · `planner.ts` (berechneter Korridor in `PlanScience`), UI | SW-29, PO D16 | Erwartungsdruck. Abhilfe: Korridor als Obergrenze formulieren, nicht als Ziel | **umsetzen** |
| P5 | **Vorgeplante bedingte Schritte:** Spätere Wochen enthalten den nächsten Long-Run-Schritt bereits als «vorläufig». Er wird nur aktiv, wenn der Plan-Check vorher bestätigt. | S4 §5.4 («keine serielle Kette ohne Bestätigung») | SW-29 | widerspricht teilweise S4 | nur, wenn SW das ausdrücklich befürwortet |
| P6 | **Grössere Long-Run-Schritte** (z. B. +10 min) | `config.ts` `longRunStepMinutes` | SW-29 | Distanzsprünge (`load-injury-2025`) | **nicht empfohlen** ohne Fachempfehlung |

### Z – Zielvereinbarkeit und Transparenz (F4, F7; Fragen 3, 6)

| ID | Variante | Betroffene Regeln / Module | Freigaben | Risiko | Empfehlung |
|---|---|---|---|---|---|
| Z1 | **Kapazitätsprüfung «Zielcheck»:** Den rechnerisch **erreichbaren** Long Run und Wochenumfang bis zum Taper (nach den bestehenden Schrittregeln, ohne Kompression) mit einem **zielbezogenen Mindestkorridor** vergleichen. Die Werte des Mindestkorridors legt die Fachperson fest. Neue Grundcodes `GOAL_CAPACITY_GAP` und `GOAL_CAPACITY_TIGHT`. | S4 §6.1, S6 C02 · `planner.ts`, `config.ts` (neue H-Werte), `scientificDisplay.ts`, Texte | **SW-30**, PO D2 C | falsche Sicherheit bei unpräzisen Werten. Abhilfe: Ampel statt Prognose | **umsetzen**, Werte durch SW |
| Z2 | **Aufbauplan ohne Wettkampfanspruch** (D2 C): Bei `GOAL_CAPACITY_GAP` heisst der Plan «Aufbauplan». Er enthält keine Wettkampftempo-Qualität (W18–W21), und der Renntag erscheint als «Zielveranstaltung, Teilnahme nicht empfohlen ohne ausreichende Vorbereitung». Alternativen werden angeboten. | D2 C · `planner.ts` (Qualitätswahl), UI, Texte | SW-30, MED-19, PO D2 C ✔ | Akzeptanz. Abhilfe: Alternativen klar und wertfrei zeigen | **umsetzen** |
| Z3 | **Erklärkarte «Warum sieht mein Plan so aus?»:** Wochen- und Plangründe sichtbar machen, z. B. «Kein Long Run diese Woche: alle Lauftage liegen neben Fussball» oder «Keine Qualität: …», jeweils mit Lösungsvorschlag aus K4. | S6 Transparenz · `PekiPage.tsx`, `scientificDisplay.ts`, Texte | PO D15 | keines | **umsetzen** |
| Z4 | **Alternativen anbieten:** späteres Datum, kürzere Distanz, mehr Lauftage, andere Tage oder Fussball als «leicht» markieren. Jede Alternative öffnet nur eine neue Vorschau. | – | PO D15 | keines | **umsetzen** |
| Z5 | **Konsistenz-Hinweis für E bei kurzer Historie:** Stufe E aus weniger als 4 beobachteten Wochen → Hinweis «kurze Historie», und für HM/M keine Wettkampftempo-Qualität bis zur Bestätigung. | S2, S6 C02 · `observation.ts`, `planner.ts` | SW-08, SW-30 | gering | prüfen lassen |

### Empfohlener Umfang für 9.5d.8

1. **Stufe 1 (ohne neue Belastungsregel, nur Suche und Erklärung):** K3, K4, Z3, Z4.
   Dafür reichen bestehende Fachpunkte und PO D15.
2. **Stufe 2 (neue Regeln mit kleinen, bestätigten Schritten):** K1, P1, P2, P4, Z1, Z2. Sie brauchen SW-27, SW-29,
   SW-30, MED-19 und PO D14/D16.
3. **Stufe 3 (nach dem Pilot):** K2, K5, K6, P3, Z5. P5 nur bei ausdrücklicher Fachempfehlung; P6 nicht.

Bezug zum Pilot: Nach **D12 B** wird die flache Marathonplanung (F2, SW-29) vor dem Pilotstart fachlich geklärt. Verlangt
die Fachperson P1/P2/P4 für den Pilot, wird Stufe 2 vor dem Pilot umgesetzt (D9 A).

## 3. Synthetische Akzeptanztests (Entwurf für 9.5d.8)

Alle Tests verwenden ausschliesslich synthetische Profile. «Bleibt» bedeutet: Das bestehende Verhalten ist durch einen
Test abgesichert und darf sich nicht ändern.

| ID | Gegeben | Erwartet | Variante |
|---|---|---|---|
| AT8-01 | P2b (Fussball Di, Lauftage Mo/Mi/Fr/Sa), Training «unbekannt» | weiterhin 0 Qualität; Vorschau enthält den Tagesvorschlag (z. B. Lauftage Mi/Do/Sa/So) und den Grund «alle möglichen Tage liegen neben Fussball oder Long Run» | K4, Z3 |
| AT8-02 | P2b, Training «leicht» | Qualität wie ohne Fussball (≥ 1 pro Belastungswoche, Abstand ≥ 7 Tage); Fussballtermin bleibt unverändert sichtbar | K1 |
| AT8-03 | P2b, Training «intensiv» | wie «unbekannt»; kein fordernder Lauf am Tag davor/danach | K1 |
| AT8-04 | P2 (Di/Do Training, Fr Spiel, Lauftage Mo/Mi/Sa) | kein Long Run, kein Volumen über Budget; **Erklärung** in jeder betroffenen Woche; Vorschlag «Sa → So» (Long Run möglich) | K4, Z3 |
| AT8-05 | P2 mit Lauftagen Mo/Mi/So | Long Run jede Belastungswoche auf So; nie am Tag nach dem Spiel (Sa) | bleibt |
| AT8-06 | Spiel Sa, Long Run-Kandidat So, Check-in «frisch» | **kein** Long Run am So (Tag nach Spiel); auch nicht mit K2 | K2 (Grenze) |
| AT8-07 | Training Do «normal», Long Run-Kandidat Mi, Check-in «frisch» | mit K2: lockerer Long Run am Mi zulässig; ohne frischen Check-in nicht | K2 |
| AT8-08 | jede Variante, Check-in hold/stop | keine fordernde Einheit, kein Vorschlag neuer Lauftage für fordernde Einheiten | bleibt (TR-01) |
| AT8-09 | P1 (Marathon E), 2 vertragene Wochen, Plan-Check «frisch» | genau **ein** Vorschlag pro Plan-Check: Long Run +5 min **oder** Easy +2–5 min **oder** Qualität, nie zwei Achsen | P1 |
| AT8-10 | P1, beobachteter 28-Tage-Median steigt von 230 auf 260 min | Plan-Check schlägt neue Wochenbasis vor; Hülle ≤ 1,05 × neue Basis; nur offene Wochen ändern sich | P2 |
| AT8-11 | P1, Lastsignal (Feedback Schmerz leicht) | keine Steigerung einer Achse; Rebasing nur nach unten | P1/P2 (bleibt AD-09) |
| AT8-12 | P1 neu erstellt | Ausblick zeigt Korridor «Long Run bis etwa 140 min, nur nach Bestätigung»; geplante Minuten der späteren Wochen unverändert flach | P4 |
| AT8-13 | P3b (Einsteiger-Marathon, D30 45 min, 16 Wochen) | `GOAL_CAPACITY_GAP`; Plan heisst «Aufbauplan»; keine Wettkampftempo-Qualität; Alternativen HM/10 km/späteres Datum sichtbar | Z1, Z2 |
| AT8-14 | P1 (Marathon E, D30 110 min, 18 Wochen) | kein `GOAL_CAPACITY_GAP` oder `GOAL_CAPACITY_TIGHT` gemäss Fachwerten; Text nennt die Annahme «nur bei bestätigter Verträglichkeit» | Z1 |
| AT8-15 | P10 (Widerspruch 50 km vs. 2 × 20 min) | weiterhin Beobachtung massgebend; `RACE_PREPARATION_GAP` **und** `GOAL_CAPACITY_GAP` | Z1 (bleibt AD-10) |
| AT8-16 | P4 (X, Marathon) | kein Kapazitätshinweis; Long-Run-Deckel unverändert ≤ 180 min / 32 km | bleibt |
| AT8-17 | 400er-Matrix mit allen neuen Varianten | alle bestehenden Invarianten (TR-01, TR-05, TR-10/11, AD-08, AD-11, C08, C11) halten; keine Woche über Hülle | alle |
| AT8-18 | Grundcodes und Texte | alle neuen Codes haben DE/EN-Texte; «PEKI» nirgends sichtbar; keine Diagnose- oder Garantieformulierung | Z1–Z4 |
| AT8-19 | Upgrade eines 2.0.0-Plans auf 2.1.0 | Historie, absolvierte Einheiten, Links, `planId`, `createdAt` unverändert; nur über Vorschau und Bestätigung | Versionierung |
| AT8-20 | SQL-Dokumentprüfung (PG16/PG17) | neue optionale Felder/Codes werden angenommen; ohne neue Vorlagen keine Migration nötig | Migration-Check |

## 4. Benötigte Freigaben (Übersicht)

| Variante | SW | MED | PO |
|---|---|---|---|
| K1 Fussballintensität | SW-27 | – | D14 |
| K2 Nachbartag-Regel Long Run | SW-28 | MED-18 | – |
| K3 Platzierungssuche | SW-23 | – | – |
| K4 / Z3 / Z4 Vorschläge und Erklärungen | – | – | D15 |
| K5 Lockere Läufe neben Fussball | SW-28 | – | – |
| K6 Nutzerpriorität | SW-27 | MED-18 | D1 (B/C später) |
| P1 / P2 / P3 Progression | SW-29 | – | – |
| P4 Korridor | SW-29 | – | D16 |
| Z1 / Z2 Zielcheck, Aufbauplan | SW-30 | MED-19 | D2 C ✔ |
| Z5 Kurze Historie | SW-08, SW-30 | – | – |
| Versionierung 2.1.0, Migrationsbedarf | – | – | D17 |

## 5. Was dieses Konzept nicht tut

- keine neue Trainingsregel, keinen geänderten Parameter, keine neue Vorlage;
- keine Aktivierung, Migration, Deployment oder Produktionsänderung;
- keine Erhöhung von Intensität oder Umfang ohne bestätigte Verträglichkeit;
- keine Fachfreigabe: Die Varianten sind Vorschläge zur Prüfung.
