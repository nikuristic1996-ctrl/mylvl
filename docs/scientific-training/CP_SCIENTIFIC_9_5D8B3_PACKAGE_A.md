# Coach Peki – Freigabevorlage Paket A (Phase 9.5d.8b.3)

Stand: 22.12.2026 · Basis: `main` `9e7d2df46844b1a09a067b622f70ff4a8becead3` · Engine `2.0.0`.
Grundlage: [Entscheidungsentwurf 9.5d.8b.3](CP_SCIENTIFIC_9_5D8B3_DECISION_DRAFT.md).

> **NICHT FREIGEGEBEN.**
> - Alle Entscheidungen in diesem Dokument haben den Status **`not_approved`**.
> - Das Dokument ist eine **Vorlage** für die sportwissenschaftliche und die medizinische Fachperson sowie für den
>   Product Owner.
> - Es aktiviert keinen Baustein, setzt keinen Parameter und ändert weder die Engine-Version noch einen Vertrag.
> - **Eine Produktfreigabe durch den PO ersetzt keine erforderliche sportwissenschaftliche oder medizinische
>   Freigabe** (PO D8 B, D13 A).
> - Kein Trainingsumfang, keine Ampel und kein Hinweis in diesem Dokument garantiert eine sichere
>   Wettkampfteilnahme.
>
> **Korrigiert nach unabhängigem Review (22.12.2026):** siehe
> [Korrekturdokument](CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md).
> - Profile sind mit vollständigen Fixtures reproduzierbar (`repro-9-5d8b3/`).
> - «Erreichbar» ist jetzt ein dokumentiertes Szenario unter den heutigen Plan-Check-Regeln (keine garantierte
>   Engine-Obergrenze).
> - 5/10 km haben einheitlich den Status «Nicht beurteilt».
> - F6 betrifft alle vier Distanzen und ist ein verbindlicher technischer Korrekturpunkt vor **jedem** Scientific-Pilot
>   (Nachreview). Technische Spezifikation: [CP_SCIENTIFIC_9_5D8B4A_F6_B2_SPEC.md](CP_SCIENTIFIC_9_5D8B4A_F6_B2_SPEC.md).
> - Das Quellenverzeichnis ist vervollständigt; nicht signifikante Ergebnisse werden nicht mehr als Gleichwertigkeit
>   formuliert.

**Kennzeichnung jedes Werts:**

| Kürzel | Bedeutung |
|---|---|
| **[E]** | Prinzip oder Wert durch Studien gestützt; die Quelle ist angegeben |
| **[E-nah]** | aus einer Studie grob abgeleitet; die Kalibrierung ist offen |
| **[K]** | Expertenkonsens oder Coaching-Praxis |
| **[S]** | sicherheitsorientierte Annahme |
| **[P]** | konservative **Produktheuristik** ohne direkte Evidenz |
| **[offen]** | keine belastbare Empfehlung möglich; Begründung steht beim Wert |
| **[MED]** | braucht medizinische Beurteilung |

## Inhalt

1. Überblick Paket A
2. Entscheidungsvorlagen A1–A6 und Zielzeit-Plausibilität (A7, gesondert)
3. Vergleichstabellen je Wettkampfdistanz
4. Widersprüche und Vertragslücken
5. Praxisbeispiele (12 synthetische Profile, hypothetisch)
6. Freigabematrix
7. Quellen

---

## 1. Überblick Paket A

| ID | Entscheidung | Bausteine | Freigabe | Δ geplante Belastung |
|---|---|---|---|---|
| **A1** | Kurze Trainingshistorie | `short_history` | SW-34 | ≤ 0 (bremst nur) |
| **A2** | Wettkampfbereitschaft und Mindestkorridor | `goal_capacity_check` | SW-30 + SW-04 | 0 (Anzeige) |
| **A3** | Aufbauplan und Teilnahmehinweis | `build_up_plan` | SW-30 + **MED-19** | ≤ 0 (W18–W21 entfallen) |
| **A4** | Entwicklungskorridor und Pilotvoraussetzungen | `progression_corridor` | SW-29 (c, e) | 0 (Anzeige) |
| **A5** | Entlastungswochen | `deload_and_taper` | SW-10 | 0 bei Bestätigung |
| **A6** | Taper (Parameter unverändert und nicht freigegeben; F6-Kalenderfix technisch, vor jedem Scientific-Pilot) | `deload_and_taper` | SW-12; F6: technischer Review | F6-Fix ≤ 0 gegenüber 2.0.0 (konservative Übergangsvariante, kann den Taper verlängern/verstärken); Parameteränderung ≤ 0 |
| **A7** | Zielzeit-Plausibilität (gesondert, teilweise blockiert) | `goal_time_check` | SW-30, SW-31 | 0 (Anzeige) |

Kein Punkt des Pakets erhöht Umfang, Intensität oder Häufigkeit eines Plans.

---

## 2. Entscheidungsvorlagen

### A1 – Kurze Trainingshistorie (SW-34, `short_history`)

| Feld | Inhalt |
|---|---|
| **Aktuelles Verhalten** | Die Basis stammt aus dem Median der letzten 28 Tage (4 Wochenblöcke) und dem längsten Lauf der letzten 30 Tage. Bei Lücken erscheint `HISTORY_PARTIAL`. Seit 8b.2a ersetzt eine fehlende Konstanzangabe keine 12 Wochen mehr, und die Historie wird wochenweise ausgewiesen. Ausser einer möglichen tieferen Stufe hat eine kurze Historie keine Wirkung auf Wettkampftempo oder Hinweise. |
| **Konkretes Problem** | Drei beobachtete Wochen erzeugen denselben Plan wie acht (Audit R8-H3). Eine Wettkampftempo-Einheit kann auf einer Basis entstehen, die erst kurz besteht. |
| **Wochendefinition** | Siehe [Korrekturdokument §4](CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md#4-p2--a1-definition-einer-beobachteten-woche). «Woche» = gleitender 7-Tage-Block der Engine (keine angebrochenen Wochen). Es wird unterschieden zwischen beobachtetem Block (≥ 1 gültiger Lauf), konsistentem Block (≥ 2 Läufe), Block ohne Lauf, bestätigter Pause, fehlender Synchronisation und dem Zeitraum vor Beginn der Aufzeichnungen; die letzten drei sind für die Engine nicht unterscheidbar. **Bevorzugt (V2, [S/P], nicht freigegeben):** 4 von 4 Blöcken beobachtet **und** ≥ 3 davon konsistent (= heutiger Konsistenzhinweis). Blöcke ohne Lauf und bestätigte Pausen zählen nicht. |
| **Bestätigung für Wettkampftempo** | Vorschlag [S/P]: V2 erfüllt, ≥ 1 vertragene Qualitätseinheit in 28 Tagen (heutige `toleratedQuality`-Definition), kein Lastsignal, kein Check-in stop/hold/reduced. Alternative: 2 vertragene Einheiten. **Möglicher Zirkelschluss:** Ist keine zulässige Qualitätseinheit verfügbar (Kalender, Stufe I, Ermüdungsvorsicht), entsteht eine Dauersperre. Drei fachlich zu prüfende Varianten (Z-1 dokumentierte vertragene Qualität, Z-2 kontrollierte Einführungseinheit ohne Wettkampftempo, Z-3 konsistente verträgliche Grundlagenläufe) stehen im [Korrekturdokument §4.5](CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md#45-möglicher-zirkelschluss-bei-der-bestätigung-nachreview); keine ist freigegeben. Fehlende Aufzeichnungen gelten nie automatisch als bestätigte Pause. |
| **Empfohlene Lösung** | Bei weniger als `minObservedWeeks` beobachteten Wochen mit Läufen: Hinweis «Trainingshistorie noch kurz – der Plan wird nach den nächsten Wochen überprüft» und **kein Wettkampftempo (W18–W21)**, bis ein Plan-Check eine vertragene Ausführung bestätigt. Gilt für alle Ziele. |
| **Parameter** | `minObservedWeeks = 4` Wochen **[S/P]**. Begründung: Das Beobachtungsfenster der Engine umfasst genau 4 Wochenblöcke; weniger Wochen füllen es nicht. Geltungsbereich: alle Ziele **[P]**. |
| **Alternativen** | (a) 4 Wochen, nur für HM/M. (b) 6 Wochen für den Marathon, 4 Wochen sonst **[P]**. (c) Zusätzlich Stufe begrenzen (höchstens I) **[S]**. |
| **Vor- und Nachteile** | Empfohlen: einfach, konsistent mit dem Fenster, für 5/10 km nur ein kleiner Verzicht. (a) weniger Hinweise für Kurzdistanzen, aber uneinheitlich. (b) braucht ein längeres Beobachtungsfenster, also eine Engine-Änderung. (c) stärker bremsend; Überschneidung mit der bestehenden Stufenlogik, die kurze Historien teils schon als I einstuft (Beispiel 10K-2). |
| **Quellen** | Videbæk 2015 (Anfänger: höhere Verletzungsrate pro Laufstunde); Frandsen 2025 (Vergleich mit tatsächlich gelaufener Last der letzten 30 Tage); S3 §10, S6 C02. |
| **Evidenzqualität** | Keine direkte Evidenz für eine Mindesthistorie. Sicherheitsannahme. |
| **Unsicherheiten** | Ob 4 Wochen genügen, ist nicht untersucht. Zu häufige Hinweise können Vertrauen kosten. |
| **Sicherheitsgrenzen** | Der Plan wird nie anspruchsvoller; der Verzicht auf Wettkampftempo ist vorübergehend; Check-in-Zustände (stop/hold/reduced) gehen vor. |
| **Betroffene Bausteine** | `short_history`; Abhängigkeit für `pace_from_reference` und `race_specific_quality` (die Sperre gilt dort mit) |
| **Akzeptanztests** | AT8-10; Vergleichsmatrix: Profile mit ≥ 4 Wochen ohne Abweichung |
| **Freigabe** | SW-34 (sportwissenschaftlich) |

### A2 – Wettkampfbereitschaft und Mindestkorridor (SW-30 + SW-04, `goal_capacity_check`)

| Feld | Inhalt |
|---|---|
| **Aktuelles Verhalten** | `RACE_PREPARATION_GAP` entsteht nur aus der verfügbaren Zeit (bei I/R für HM/M immer). Es gibt keine Prüfung, ob der erreichbare Long Run und Wochenumfang zur Zieldistanz passen; die Engine kennt nur Obergrenzen (SW-04). |
| **Konkretes Problem** | Ein erster Marathon mit 45-min-Long-Run (Audit R7-LOW; Beispiel M-1) oder ein HM mit 50–55-min-Long-Run (R5; Beispiel HM-1) erhält einen normalen Wettkampfplan ohne Hinweis. |
| **Empfohlene Lösung** | Eine Ampel «ausreichend / knapp / nicht ausreichend» aus dem bis zum Taperbeginn **erreichbaren** Long Run und Wochenumfang. «Erreichbar» heisst: höchster Long Run bzw. höchste Wochenminuten in Belastungswochen in einem **dokumentierten Szenario** der heutigen Plan-Check-Regeln: wöchentlicher Check, volle Verträglichkeit, jede Vorschau bestätigt (deterministische Simulation, [Korrekturdokument §8](CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md#8-a2a4--erreichbarer-trainingsumfang)). In diesem Szenario lag der Long Run höchstens 5 min über dem ursprünglichen Planmaximum. Mehrere bestätigte Schritte in unterschiedlichen Plan-Checks sind jedoch möglich; bei täglichen Checks lagen die Werte höher. Eine allgemeine Obergrenze für alle Engine-Pfade ist nicht bewiesen. Der Wert ist ein **hypothetisches Szenario unter dokumentierten Annahmen**, keine garantierte Engine-Obergrenze und keine Prognose; geplante, tatsächlich absolvierte, theoretisch maximale (Deckel), bedingt erreichbare und bestätigte Belastung werden getrennt ausgewiesen. Massgebend ist der schwächere der beiden Werte. Nur für HM und Marathon; 5/10 km: **«Nicht beurteilt»**. Die Ampel ist **keine** Prognose, keine Startfreigabe und ändert keine Dosis. |
| **Parameter (HM)** | `minLongRunMinutes = 90` min **[P]** · `minWeeklyMinutes = 150` min/Woche **[P]** |
| **Parameter (Marathon)** | `minLongRunMinutes = 120` min **[P]** · `minWeeklyMinutes = 210` min/Woche **[P]** |
| **Knapp-Grenze** | `tightMarginShare = 0,8` (Anteil am Mindestwert) **[P]**: ≥ 100 % ausreichend, 80–99 % knapp, < 80 % nicht ausreichend |
| **5 km / 10 km** | **[offen]** Keine Mindestwerte; Status einheitlich **«Nicht beurteilt»** (nie «ausreichend»). Begründung: Für Kurzdistanzen gibt es weder eine belastbare Mindestbasis noch eine Gefährdung durch fehlenden Long Run, die einen Wettkampf-Hinweis rechtfertigen würde. Die bestehende Zeitprüfung (`RACE_PREPARATION_GAP`) bleibt. |
| **Begründung der Werte** | Orientierung, **keine Ableitung**: Fokkema 2020 fand Leistungsassoziationen (HM: längster Lauf > 21 km, > 32 km/Woche schneller; M: < 40 km/Woche langsamer; der M-Wert «längster Lauf < 25 km» ist in der Quellenprüfung **nicht erneut verifiziert**, siehe Korrekturdokument §7). Die vorgeschlagenen Werte liegen bewusst **darunter**, weil sie eine Mindest- und keine Leistungsmarke sind und unter den Deckeln SW-04 liegen müssen (§4.1). 120 min entspricht bei 6:00–7:00 min/km ca. 17–20 km, 90 min ca. 13–15 km. |
| **Alternativen** | (a) Distanzbasiert statt dauerbasiert (HM 14 km, M 21 km) **[P]**: näher an der Literatur, aber die Engine plant dauerbasiert, und langsame Läufer würden benachteiligt. (b) Höhere Werte: M 150 min / 240 min (entspricht dem E-Deckel) **[P]**: strenger, aber «ausreichend» wäre für Stufe E nur am Deckel erreichbar. (c) Werte je Stufe **[P]**: genauer, aber mehr Parameter ohne Evidenz. (d) Nur der Long Run, ohne Wochenumfang **[P]**: einfacher, übersieht aber Läufer mit einem langen und sonst wenigen Läufen. |
| **Vor- und Nachteile** | Empfohlen: konservativ, unter den Deckeln, einfach erklärbar. Nachteil: Die Werte sind nicht evidenzbasiert und müssen an Profilen und Pilotdaten validiert werden. **Konsequenz**: Stufe I kann für HM/M nie «ausreichend» erreichen (Deckel 60 min < 90/120 min); siehe §4.1, Entscheidung durch SW-04/SW-25. |
| **Quellen** | Fokkema 2020; Doherty 2020; S4 §6.1 («keine Kompression … Ziel als unklar/ambitioniert markieren … keine sichere Startfreigabe»); S6 C02. |
| **Evidenzqualität** | Gering für die Werte (Beobachtungsstudien zu Leistung, nicht zu Bereitschaft oder Sicherheit). |
| **Unsicherheiten** | Hoch. Die Ampel kann Läufer mit langer Lauferfahrung, aber kurzer aktueller Basis zu streng einstufen, und Läufer mit Spitzenwerten bei geringer Konstanz zu milde. Das asymmetrische Risiko spricht für eher strenge Werte. |
| **Sicherheitsgrenzen** | Nie mehr verlangen, als die Deckel erlauben; Ampel nie als «sicher» oder «bereit» formulieren; keine Dosis aus der Ampel; Check-in- und Safety-Zustände gehen vor. |
| **Betroffene Bausteine** | `goal_capacity_check`; Voraussetzung für `build_up_plan`; Bedingung für eine spätere Marathon-Umrechnung (`pace_from_reference`) |
| **Akzeptanztests** | AT8-01, AT8-02; zusätzlich: identische Dosis mit und ohne Ampel |
| **Freigabe** | SW-30 und SW-04 (sportwissenschaftlich), gemeinsam zu beantworten |

### A3 – Aufbauplan und Teilnahmehinweis (SW-30 + MED-19, `build_up_plan`)

| Feld | Inhalt |
|---|---|
| **Aktuelles Verhalten** | Bei unzureichender Vorbereitung bleibt der normale Wettkampfplan, mit W18–W21, sofern eine Referenz vorliegt. |
| **Konkretes Problem** | Der Plan erweckt den Eindruck einer Wettkampfvorbereitung, obwohl der erreichbare Umfang deutlich unter dem Mindestkorridor liegt (PO D2 C). |
| **Empfohlene Lösung** | Bei Ampel «nicht ausreichend»: Planbezeichnung «Aufbauplan»; **keine W18–W21**; der Renntag bleibt sichtbar; ein sachlicher Hinweis; Alternativen (späteres Datum, kürzere Distanz) öffnen nur eine neue Vorschau. Lockere Läufe, Long Run, Entlastung und Taper bleiben wie heute. «Knapp» erzeugt nur einen Hinweis, keinen Aufbauplan. |
| **Parameter** | Keine eigenen; Kriterium aus A2. |
| **Formulierungsentwurf** **[MED]** | **DE:** «Mit der bis zum Renntag erreichbaren Vorbereitung ist dieser Plan ein Aufbauplan. Für einen Wettkampf über diese Distanz reicht sie voraussichtlich nicht aus. Du kannst ein späteres Datum oder eine kürzere Distanz prüfen.» **EN:** «With the preparation you can reach by race day, this plan is a build-up plan. It is likely not enough for a race over this distance. You can check a later date or a shorter distance.» |
| **Vermiedene Formulierungen** | «gefährlich», «nicht empfohlen», «gesundheitlich», «Startverbot», «sicher» – sie wären medizinische Aussagen oder Garantien. |
| **Alternativen** | (a) Nur Hinweis, Plan unverändert (keine Entfernung von W18–W21): geringste Änderung, aber gegen D2 C. (b) Zusätzlich keine Schwellen- und Intervalleinheiten: stärker bremsend, ohne Evidenz, dass das nötig ist. (c) Medizinisch stärkere Formulierung «Teilnahme ohne ausreichende Vorbereitung nicht empfohlen»: nur, wenn MED-19 das ausdrücklich befürwortet. |
| **Vor- und Nachteile** | Empfohlen: ehrlich, ohne Verbot; entfernt nur die zielspezifischsten Intensitäten. Nachteil: mögliche Demotivation; daher wertfreie Alternativen. |
| **Quellen** | S4 §6.1, S6 C02; PO D2 C. Keine Studie untersucht Aufbaupläne in Apps. |
| **Evidenzqualität** | Expertenkonsens und Sicherheitsannahme. |
| **Unsicherheiten** | Akzeptanz durch die Nutzer; die Wirkung des Hinweises ist unbekannt. |
| **Sicherheitsgrenzen** | Keine Diagnose, keine Startfreigabe, kein Verbot; Safety-Texte (stop/hold) haben Vorrang. |
| **Betroffene Bausteine** | `build_up_plan` (abhängig von `goal_capacity_check`) |
| **Akzeptanztests** | AT8-01, AT8-21 |
| **Freigabe** | SW-30 (sportwissenschaftlich) **und MED-19 (medizinisch)** |

### A4 – Entwicklungskorridor und Pilotvoraussetzungen (SW-29 c, e; `progression_corridor`)

| Feld | Inhalt |
|---|---|
| **Aktuelles Verhalten** | Die Planung ist flach: Long Run = zuletzt gelaufene Dauer, Wochenbasis fix. Spätere Wochen sind nur als «vorläufig» markiert. Wachstum entsteht nur über bestätigte Plan-Checks. |
| **Konkretes Problem** | Der Plan wirkt, als gäbe es keine Progression (Befund F2). Die Person sieht nicht, wohin der Plan bei guter Verträglichkeit führen kann. |
| **Empfohlene Lösung (c)** | Anzeige in vorläufigen Wochen: «Wächst nur nach bestätigter Verträglichkeit – bis etwa X min Long Run bis Woche Y.» X und Y werden mit **denselben Regeln** wie der Plan-Check berechnet. **Korrektur (Nachreview):** Die Plan-Struktur ist flach; Schritte entstehen nur je Plan-Check. Wie viele bestätigte Schritte zusammenkommen, hängt von der Häufigkeit der Checks ab (wöchentlich im Szenario ≤ +5 min über dem Planmaximum, täglich höher; [Korrekturdokument §8.2](CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md#82-prüfung-der-bisherigen-rechnung)). Eine allgemeine Obergrenze ist nicht bewiesen. Bis zur Freigabe einer geregelten Progression (SW-29 a/b/d, Welle 3) zeigt A4 deshalb **keine Zahl**, nur: «Der Long Run kann nach gut vertragenen Läufen in kleinen Schritten von 5 Minuten verlängert werden; jeder Schritt braucht deine Bestätigung.» Die Form «bis etwa X min bis Woche Y» wird erst mit Welle 3 relevant. **Nur Anzeige**: Die geplanten Minuten bleiben flach. Keine Anzeige bei Check-in stop/hold/reduced oder offenem Lastsignal. |
| **Parameter** | `corridorHorizonWeeks`: **[offen]** als Konstante. Empfehlung: kein fester Wert, sondern «bis Taperbeginn» **[P]**. Ein fester Horizont hat keine fachliche Grundlage, und der Taperbeginn ist ohnehin der Endpunkt jeder Steigerung. |
| **Formulierung** | Immer als Obergrenze («bis etwa», «höchstens»), nie als Ziel oder Erwartung. |
| **Empfehlung zu (e) – Pilotvoraussetzungen** | Vor dem Ein-Personen-Pilot (Marathonvorbereitung des PO) sollten umgesetzt sein: **A1, A2, A3, A4-Anzeige** sowie **verbindlich der technische F6-Fix** (tagesgenauer Taper) und kein Long-Run-Schritt in Entlastungs-/Taperwochen, serverseitig (B-2); beides Voraussetzung vor **jedem** Scientific-Pilot, nicht nur vor dem Marathon-Pilot ([Spezifikation 8b.4a](CP_SCIENTIFIC_9_5D8B4A_F6_B2_SPEC.md)). Begründung: Sie verhindern falsche Sicherheit und machen die flache Planung verständlich, ohne Last zu erhöhen. **Nicht** vor dem Pilot nötig sind die Wachstumsachsen (Easy-Volumen, Rebasing, Frequenz), weil im Pilot wöchentliche Plan-Checks (D12 B, D11 B) die Progression steuern. Bedingung: Die Fachperson bestätigt unter SW-29 (a), dass der heutige Korridor für den Pilot vertretbar ist. |
| **Alternativen** | (a) Fester Horizont von 12 Wochen **[P]**. (b) Keine Anzeige, nur Erklärtext **[P]**: kein Erwartungsdruck, aber F2 bleibt. (c) Vorgeplante bedingte Schritte (P5): **nicht empfohlen**, widerspricht S4 §5.4 («keine geplante serielle Kette ohne Bestätigung»). Für (e): Pilot erst nach Welle 3 (Wachstumsachsen): späterer Pilotstart. |
| **Vor- und Nachteile** | Empfohlen: transparent, keine Last. Nachteil: Erwartungsdruck; darum die Obergrenzen-Formulierung und keine Anzeige bei Lastsignal. |
| **Quellen** | S4 §5.4; Frandsen 2025 (persönlicher Deckel relativ zum längsten Lauf der letzten 30 Tage). Die Anzeige selbst braucht keine Trainingsevidenz. |
| **Evidenzqualität** | Nicht anwendbar (Kommunikation); die zugrunde liegenden Schrittregeln sind Heuristiken (SW-07). |
| **Unsicherheiten** | Wahrnehmung durch die Nutzer; der Wert X ändert sich, falls SW-29 (d) einen anderen Schritt festlegt. |
| **Sicherheitsgrenzen** | Nie als geplante Last; nie bei Lastsignal; nie über Deckel. |
| **Betroffene Bausteine** | `progression_corridor`; später versioniert mit `long_run_progression` |
| **Akzeptanztests** | AT8-05 |
| **Freigabe** | SW-29 (c, e) (sportwissenschaftlich); PO D16 A bereits entschieden |

### A5 – Entlastungswochen (SW-10, `deload_and_taper`)

| Feld | Inhalt |
|---|---|
| **Aktuelles Verhalten** | Jede 4. Belastungswoche (Basis/Aufbau/spezifisch) hat 20 % weniger Laufzeit; zusätzliche Qualität entfällt, ausser sie ist vertraut. |
| **Konkretes Problem** | Der Rhythmus ist fest, nicht bedarfsorientiert. Bei sehr kleiner Last ist eine Entlastung eventuell unnötig, bei hoher Ermüdung früher nötig. |
| **Empfohlene Lösung** | **Bestätigung für den Pilot** ohne Codeänderung: `deloadEveryLoadingWeeks = 4`, `deloadReduction = 0,20`. Bedarfsorientierte Reduktion erfolgt schon heute über Check-in und Plan-Check (reduced/hold, Lastsignale). |
| **Parameter** | `deloadEveryLoadingWeeks = 4` Belastungswochen **[K/P]** · `deloadReduction = 0,20` Anteil Laufzeit **[K/P]** (innerhalb der S4-Spanne 15–25 %) |
| **Alternativen** | (a) Alle 3 Wochen, −20 % **[K]**: häufiger, weniger Gesamtlast. (b) −15 % oder −25 % **[K/P]**. (c) Nur bedarfsorientiert, ohne festen Rhythmus **[P]**: S2 R12 nennt «keine blind festgeschriebene 3:1-Entlastung», braucht aber verlässliche Rückmeldungen. |
| **Vor- und Nachteile** | Empfohlen: unverändert, getestet, nachvollziehbar. Nachteil: starr. (c) ist fachlich eleganter, für den Pilot aber riskanter (fehlende Rückmeldungen = keine Entlastung). |
| **Quellen** | S4 §6.2; S2 R12; Bell 2023 (Konsens-Definition des Deloads, Kraftsport; optimale Integration unbekannt). |
| **Evidenzqualität** | Keine laufspezifische Evidenz für Rhythmus oder Höhe; Konsens. |
| **Unsicherheiten** | Ob ein fester Rhythmus für Freizeitläufer Vorteile bringt, ist nicht untersucht. |
| **Sicherheitsgrenzen** | Entlastung fügt nie Qualität hinzu; kein Nachholen; Safety-Reduktionen bleiben stärker als jede Entlastung. |
| **Betroffene Bausteine** | `deload_and_taper` |
| **Akzeptanztests** | AT8-19 |
| **Freigabe** | SW-10 (sportwissenschaftlich) |

### A6 – Taper (SW-12, `deload_and_taper`)

| Feld | Inhalt |
|---|---|
| **Aktuelles Verhalten** | 5 km 7 Tage −30 % · 10 km 7 Tage −35 % · HM 10 Tage −40 % · Marathon 17 Tage, erste Taperwoche −27,5 %, letzte Woche −50 % (jeweils gegenüber der repräsentativen Basis); nur vertraute Reize in kleinster Variante. |
| **Konkretes Problem** | Die Werte liegen in den S4-Fenstern. Die mittlere Reduktion (vor allem beim Marathon, im Mittel ca. 39 %) liegt jedoch unter dem in Metaanalysen wirksamsten Bereich von 41–60 %. **Befund F6 (Review-Korrektur):** Die Reduktion wird pro Kalenderwoche vergeben. Bei einem Marathon am Montag wirkt die −50-%-Stufe nie; bei allen vier Distanzen ist die Reduktion in den letzten 7 Tagen für die meisten Wettkampfwochentage deutlich kleiner als spezifiziert (z. B. 5 km Do–Sa 5–6 % statt 30 %, Marathon Do/Fr 8 % statt 50 %), und der Taper beginnt bis zu 6 Tage zu früh ([Korrekturdokument §3](CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md#3-p1--f6-taper-kalender)). |
| **Empfohlene Lösung** | **Keine pauschale Bestätigung des heutigen Tapers.** (1) **F6 betrifft alle vier Distanzen und ist ein verbindlicher technischer Korrekturpunkt vor jedem Scientific-Pilot** (eigener PR; technische Spezifikation [8b.4a](CP_SCIENTIFIC_9_5D8B4A_F6_B2_SPEC.md)). Die konservative Minimum-Faktor-Regel (kein Tag über 2.0.0) ist nur eine **mögliche befristete Übergangsregel**: Sie kann zu einem längeren oder stärkeren Taper führen und ist keine endgültige sportwissenschaftliche Lösung. Die vorgeschlagene Toleranz von 5 Prozentpunkten bleibt **offen** und ist kein freigegebener Akzeptanzwert. (2) Die **Parameter** (Tage, Reduktionen) bleiben unverändert und **nicht freigegeben** bis SW-12; die Kalenderzuordnung ist davon getrennt. (3) Zur allgemeinen Freigabe (Welle 2) fachlich prüfen: Marathon, erste Taperwoche −30–35 % statt −27,5 %; letzte −50 % unverändert. |
| **Parameter** | `taperDays` je Ziel: 5 km **7** · 10 km **7** · HM **10** · M **17** Tage **[E für das Prinzip / P für den Wert]**. Reduktion: siehe §3; der Vertrag hat dafür noch keinen Slot (§4.2, F-10). |
| **Alternativen** | (a) HM 14 Tage **[E-nah]** (Bosquet 2007: ca. 2 Wochen am wirksamsten). (b) Marathon 21 Tage **[E-nah]** (Wang 2023: ≤ 21 Tage; Smyth & Lawlor 2021: längere, konsequente Taper bei Freizeitmarathonläufern mit besseren Zeiten assoziiert). (c) Reduktion für alle Distanzen auf 41–60 % im Mittel **[E-nah]**: am nächsten an den Metaanalysen, aber diese stammen überwiegend von trainierten Athleten und anderen Sportarten. |
| **Vor- und Nachteile** | Empfohlen: getestet, keine Umstellung vor dem Pilot. Die Alternativen sind näher an der Evidenz, ändern aber Phasenlängen (SW-13) und alle Taperwochen der Matrix. |
| **Quellen** | Bosquet 2007 (Metaanalyse, 27 Studien: ca. 2 Wochen, Volumen −41–60 %, Intensität und Frequenz unverändert); Wang 2023 (Metaanalyse Ausdauer: ≤ 21 Tage, −41–60 %); Smyth & Lawlor 2021 (Beobachtung, > 158 000 Freizeitmarathons); S4 §6.3. |
| **Evidenzqualität** | **Prinzip gut belegt [E]**; konkrete Tage und Prozentwerte je Distanz sind Heuristik. |
| **Unsicherheiten** | Übertragbarkeit auf Freizeitläufer mit geringer Basis; das Zusammenspiel mit dem Entlastungsrhythmus vor dem Taper. |
| **Sicherheitsgrenzen** | Keine neue Vorlage und keine zusätzliche Qualität im Taper; kein Nachholen; das Rennen wird separat als Ereignislast geführt. |
| **Betroffene Bausteine** | `deload_and_taper` |
| **Akzeptanztests** | AT8-19; zusätzlich F6-Matrix 4 Ziele × 7 Wettkampftage (T-1–T-7); keine neue Qualität im Taper; kein Long-Run-Schritt im Taper |
| **Freigabe** | SW-12 (sportwissenschaftlich); Änderungen der Tage zusätzlich mit SW-13 (Phasenkalender) abstimmen |

### A7 – Zielzeit-Plausibilität (gesondert; SW-30, SW-31; `goal_time_check`)

| Feld | Inhalt |
|---|---|
| **Aktuelles Verhalten** | Die Zielzeit wird validiert und als Wunsch angezeigt; die Bewertung ist gesperrt. Seit 8b.2a ist technisch garantiert, dass die Zielzeit keine Dosis und kein Renntempo beeinflusst (D20 A). |
| **Konkretes Problem** | Ein unrealistisches Ziel (Beispiele 10K-3, M-3) bleibt unkommentiert. |
| **Empfohlene Lösung (freigebbar)** | **Nur mit einem Ergebnis über die gleiche Distanz** (≤ 56 Tage): «plausibel», wenn die Zielzeit höchstens 5 % schneller ist als das Ergebnis, sonst «ambitioniert»; ohne passende Referenz «nicht beurteilbar». Nur Anzeige. |
| **Parameter** | `plausibilityBand = 0,05` (relative Abweichung) **[P]**; Referenzalter 56 Tage **[P]** (wie `referenceReviewDays`) |
| **Weiterhin blockiert** | (1) **Distanzübergreifende Bewertung** (z. B. HM-Ergebnis → Marathon-Zielzeit): braucht SW-31 (a) und die Vertragsergänzung F-3 (Distanzpaare, Formel). (2) **Marathon-Umrechnung**: zusätzlich an «ausreichend» aus A2 gebunden **[S]**, also abhängig von SW-30, weil Umrechnungen bei geringem Umfang besonders unzuverlässig sind (Vickers & Vertosick 2016). (3) **Kategorie «unrealistisch»**: nicht empfohlen, weil die Modelle diese Genauigkeit nicht haben. (4) Höhe des Bands: SW-31 (b). |
| **Alternativen** | Band 3 % oder 8 % **[P]**; Bewertung erst nach Freigabe der Umrechnung (Welle 4). |
| **Vor- und Nachteile** | Gleiche Distanz: robust, keine Modellannahme; deckt aber nur wenige Fälle ab (die meisten HM/M-Läufer haben kein aktuelles Ergebnis über die Zieldistanz). |
| **Quellen** | Vickers & Vertosick 2016 (Riegel bis HM gut kalibriert, Marathon zu optimistisch); Keogh 2019 (kein universell bestes Modell); Riegel 1981. |
| **Evidenzqualität** | Mittel für die Fehlerrichtung; gering für die Bandbreite. |
| **Sicherheitsgrenzen** | Die Zielzeit ändert nie Dauer, Tempo oder Qualität (D20 A). |
| **Akzeptanztests** | AT8-03, AT8-04 |
| **Freigabe** | SW-31 (b, c) für die Gleiche-Distanz-Variante; SW-31 (a) und SW-30 für alles Weitere |

---

## 3. Vergleichstabellen je Wettkampfdistanz

> **Lesehilfe:**
> - «Heute» = Engine 2.0.0 (`config.ts`, SW-Katalog). «Vorschlag» = Paket A, **nicht freigegeben**.
> - Alle Mindestwerte sind **Mindest-, keine Zielwerte**. Ihr Erreichen garantiert **keine** sichere
>   Wettkampfteilnahme.
> - Ampelwerte beziehen sich auf den **erreichbaren** Wert: hypothetisches Szenario unter den heutigen
>   Plan-Check-Regeln und dokumentierten Annahmen (Simulation, Korrekturdokument §8), keine garantierte
>   Engine-Obergrenze.
> - 5 km / 10 km: Status einheitlich **«Nicht beurteilt»**.
> - Stufen: **I** Einstieg · **E** etabliert · **X** erfahren. Eingangsschwelle für E heute: beobachtet
>   ≥ 75 min/Woche und D30 ≥ 35 min; für X zusätzlich D30 ≥ 90 min und Konstanz ≥ 12 Wochen oder zwei vertragene
>   Qualitätseinheiten.

### 3.1 5 km

| Merkmal | Heute (2.0.0) | Vorschlag Paket A |
|---|---|---|
| Long-Run-Deckel I / E / X | 45 / 75 / 90 min (6 / 12 / 15 km) | unverändert |
| Mindest-Long-Run (Ampel) | – | **[offen]** keine Ampel für 5 km |
| Mindest-Wochenumfang | – | **[offen]**, Begründung in A2 |
| Ausreichend / knapp / nicht ausreichend | – | **Nicht beurteilt**; nur die bestehende Zeitprüfung |
| Mindesthistorie | `HISTORY_PARTIAL` bei Lücken | 4 Wochen; darunter Hinweis und kein Wettkampftempo (W18) bis zur Bestätigung [S/P] |
| Entlastung | jede 4. Belastungswoche −20 % | bestätigen [K/P] |
| Taper | 7 Tage, −30 % | Parameter unverändert bis SW-12; F6 (letzte 7 Tage heute nur 5–26 %) technisch korrigieren |
| Typischer Planungshorizont (S4) | ca. 8 Wochen (Referenzphasen 2/3/2) | unverändert |

### 3.2 10 km

| Merkmal | Heute (2.0.0) | Vorschlag Paket A |
|---|---|---|
| Long-Run-Deckel I / E / X | 50 / 90 / 105 min (7 / 14 / 17 km) | unverändert |
| Mindest-Long-Run (Ampel) | – | **[offen]** keine Ampel für 10 km |
| Mindest-Wochenumfang | – | **[offen]** |
| Ausreichend / knapp / nicht ausreichend | – | **Nicht beurteilt**; nur die bestehende Zeitprüfung |
| Mindesthistorie | `HISTORY_PARTIAL` | 4 Wochen; kein Wettkampftempo (W19) bis zur Bestätigung [S/P] |
| Entlastung | jede 4. Belastungswoche −20 % | bestätigen [K/P] |
| Taper | 7 Tage, −35 % | Parameter unverändert bis SW-12; F6 (letzte 7 Tage heute nur 8–31 %) technisch korrigieren |
| Typischer Planungshorizont (S4) | ca. 10–12 Wochen (3/4/3) | unverändert |

### 3.3 Halbmarathon

| Merkmal | Heute (2.0.0) | Vorschlag Paket A |
|---|---|---|
| Long-Run-Deckel I / E / X | 60 / 120 / 145 min (8 / 19 / 24 km) | unverändert (Folge für I: siehe Zeile «Ampel nach Stufe») |
| **Mindest-Long-Run** | – | **ausreichend ≥ 90 min · knapp 72–89 min · nicht ausreichend < 72 min** [P] |
| **Mindest-Wochenumfang** | – | **ausreichend ≥ 150 min · knapp 120–149 min · nicht ausreichend < 120 min** [P] |
| Ampel nach Stufe | – | I: höchstens «nicht ausreichend» (Deckel 60 min < 72 min) → Aufbauplan; E/X: erreichbar |
| Bei «nicht ausreichend» | normaler Plan | Aufbauplan ohne W20, Hinweis, Alternativen (A3) |
| Mindesthistorie | `HISTORY_PARTIAL` | 4 Wochen; kein W20 bis zur Bestätigung [S/P] |
| Entlastung | jede 4. Belastungswoche −20 % | bestätigen [K/P] |
| Taper | 10 Tage, −40 % | Parameter unverändert bis SW-12; F6 (letzte 7 Tage heute 12–40 %) technisch korrigieren; Alternative 14 Tage [E-nah] |
| Typischer Planungshorizont (S4) | ca. 12–16 Wochen (4/5/4) | unverändert |

### 3.4 Marathon

| Merkmal | Heute (2.0.0) | Vorschlag Paket A |
|---|---|---|
| Long-Run-Deckel I / E / X | 60 / 150 / 180 min (8 / 26 / 32 km) | unverändert |
| **Mindest-Long-Run** | – | **ausreichend ≥ 120 min · knapp 96–119 min · nicht ausreichend < 96 min** [P] |
| **Mindest-Wochenumfang** | – | **ausreichend ≥ 210 min · knapp 168–209 min · nicht ausreichend < 168 min** [P] |
| Ampel nach Stufe | – | I: immer «nicht ausreichend» (Deckel 60 min) → Aufbauplan; E: «ausreichend» ab 120 min möglich (Deckel 150 min); X: erreichbar |
| Bei «nicht ausreichend» | normaler Plan | Aufbauplan ohne W21, Hinweis, Alternativen (A3) |
| Mindesthistorie | `HISTORY_PARTIAL` | 4 Wochen (Alternative: 6 Wochen) [S/P] |
| Entlastung | jede 4. Belastungswoche −20 % | bestätigen [K/P] |
| Taper | 17 Tage: erste Woche −27,5 %, letzte −50 % | **F6 vor dem Pilot technisch korrigieren** (letzte 7 Tage heute 8–51 %, Montag nie −50 %); Parameter unverändert bis SW-12; danach prüfen: erste Woche −30–35 % [E-nah/P]; Alternative 21 Tage [E-nah] |
| Typischer Planungshorizont (S4) | ca. 16–22 Wochen (5/6/5 + 2) | unverändert |

---

## 4. Widersprüche und Vertragslücken

Hier werden nur Lösungen vorgeschlagen; Verträge und Engine-Dateien sind **nicht** geändert.

### 4.1 Mindest-Long-Run gegen bestehende Long-Run-Deckel

| Befund | Wirkung | Lösungsvorschlag |
|---|---|---|
| Der Beobachtungsbefund «längster Lauf < 25 km ↔ langsamere Marathonzeit» (Fokkema 2020) entspricht bei 6:00–6:30 min/km 150–163 min, also dem E-Deckel von 150 min / 26 km oder mehr. | Ein Mindestwert in dieser Höhe wäre für Stufe E nie oder nur am Deckel erreichbar. | Mindestwert deutlich unter dem Deckel (Vorschlag 120 min); **SW-30 und SW-04 gemeinsam entscheiden**. Regel: `minLongRunMinutes ≤ 0,8 × Deckel E` des Ziels. |
| Stufe-I-Deckel HM/M = 60 min < 72/96 min (Knapp-Grenze). | Stufe I erhält für HM/M **immer** einen Aufbauplan. | Gewollt oder nicht? Entscheidung in SW-25/SW-08 (Frage «Ist ein HM/M-Plan für Stufe I sinnvoll?»). Empfehlung [S]: ja, gewollt, und klar erklärt. |
| Persönlicher Deckel 1,10 × D30 pro Schritt | Begrenzt das «Erreichbare» zusätzlich; die Ampel wird konservativer. | In der Berechnung des Erreichbaren immer beide Deckel anwenden. |

### 4.2 Fehlende Parameter in den Bausteinverträgen

| # | Vertrag | Lücke | Lösungsvorschlag |
|---|---|---|---|
| F-3 | `pace_from_reference` | keine Slots für Distanzpaare und Umrechnungsformel | Slots `allowedPairs` (z. B. 5→10, 10→HM, HM→M) und `conversionExponent` (z. B. 1,06) |
| F-4 | `beginner_plan` | keine Mindestdauer je Einheit | Slot `minSessionMinutes` (Vorschlag 15 min, Gehpausen erlaubt) |
| F-5 | `race_specific_quality` | kein Schalter für RPE-gesteuertes Marathontempo | Slot `rpeMarathonPaceAllowed` (0/1) |
| F-9 | `short_history` | kein Geltungsbereich (alle Ziele vs. HM/M) | Slot `appliesToAllGoals` (0/1) |
| **F-10** (neu) | `deload_and_taper` | nur `taperDays`, **keine Slots für die Taper-Reduktion** und für die zweistufige Marathon-Reduktion | Slots `taperReduction` (je Ziel) und `marathonTaperFirstWeekReduction` / `marathonTaperLastWeekReduction` |
| **F-11** (neu) | `goal_capacity_check` | Mindestwerte nur je Ziel, nicht je Stufe; kein Slot für Ziele ohne Ampel | Je Ziel genügt (Empfehlung); 5/10 km ausdrücklich als «nicht beurteilt» im Vertrag dokumentieren |
| **F-12** (neu) | `progression_corridor` | `corridorHorizonWeeks` als feste Zahl, obwohl fachlich «bis Taperbeginn» empfohlen wird | Slot durch Regel ersetzen oder als Obergrenze verstehen |

### 4.3 Missverständliche Bezeichnung `long_run_progression`

Der Baustein beschreibt die **Easy-Volumen-Achse** (A1/P1, Parameter `easyStepMinutes`). Der Long-Run-Schritt
(+5 min) existiert bereits in 2.0.0 (`longRunStepMinutes`). Vorschlag: bei der Umsetzung in `easy_volume_progression`
umbenennen. Die Umbenennung betrifft nur Bezeichner und Dokumentation; das Verhalten ändert sich nicht.

### 4.4 Fehlende Distanzpaare und Umrechnungsformeln

- Heute gibt es keine Umrechnung zwischen Distanzen.
- Vorschlag (Paket C, nicht Paket A):
  - nur eine Stufe nach oben (5 → 10, 10 → HM, HM → M);
  - Potenzmodell nach Riegel mit Exponent 1,06 als Ausgangsschätzung **[K]**;
  - Abschlag 2 % (→ 10 km, → HM) und 5 % (→ M) **[E-nah/P]**;
  - für den Marathon nur bei Ampel «ausreichend» **[S]**.
- Begründung: Vickers & Vertosick 2016 zeigen eine gute Kalibrierung bis HM und eine systematische
  Marathonüberschätzung um ≥ 10 min bei der Hälfte der Freizeitläufer, also ca. 4–5 % bei 3:30–4:30 h.
- **Validierung nötig.**

### 4.5 Abhängigkeiten zwischen SW-Entscheidungen

| Entscheidung | hängt ab von | Grund |
|---|---|---|
| SW-30 (Mindestkorridor) | SW-04 (Deckel), SW-29 (d) (Schrittgrösse), SW-25/SW-08 (Stufe I bei HM/M) | Das Erreichbare wird mit Deckeln und Schritten berechnet. |
| MED-19 | SW-30 | Der Aufbauplan entsteht erst aus «nicht ausreichend». |
| SW-29 (c) Korridor | SW-29 (d), SW-07 | X hängt vom Schritt und den Toleranzregeln ab. |
| SW-29 (e) Pilot | SW-29 (a), PO D12 B | Ob der heutige Korridor für den Pilot reicht. |
| SW-31 (a) Umrechnung | SW-30, SW-34 | Marathonumrechnung nur bei «ausreichend» und nicht bei kurzer Historie. |
| SW-12 Taper | SW-13 | Längere Taper verkürzen andere Phasen. |
| SW-10 Entlastung | SW-29 | Eine Entlastungswoche unterbricht die Zählung «2 vertragene Ausführungen». |

### 4.6 Mögliche Konflikte mit bestehenden Sicherheitsregeln

| Regel | Möglicher Konflikt | Auflösung |
|---|---|---|
| Sicherheitsrangfolge stop > hold > reduced > unknown > normal | Ampel oder Aufbauplan könnten neben einem Safety-Text erscheinen. | Safety-Zustände haben immer Vorrang; bei stop/hold keine Ampel und keinen Korridor anzeigen. |
| `RACE_PREPARATION_GAP` (Zeitprüfung) | Doppelte Hinweise (Zeit **und** Kapazität). | Beide Gründe getrennt erklären; die Ampel ersetzt die Zeitprüfung nicht (Beispiel HM-3). |
| Taper schützt die Rennwoche (`TAPER_PROTECT`) | Ein Aufbauplan könnte den Taper entfernen. | Der Taper bleibt, auch im Aufbauplan (Renntag bleibt Zielveranstaltung). |
| Kein Nachholen | Ein Korridor könnte als «Rückstand» gelesen werden. | Formulierung «bis etwa», nie als Soll. |
| Keine Diagnose (MED) | Der Teilnahmehinweis könnte medizinisch wirken. | MED-19-Prüfung und vermiedene Formulierungen (A3). |
| RC-08 (keine Konstanz aus fehlender Angabe) | Überschneidung mit A1. | A1 ergänzt RC-08 (Hinweis und Renntempo-Sperre); keine doppelte Stufenabsenkung. |

---

## 5. Praxisbeispiele (12 synthetische Profile)

> **HYPOTHETISCHE AUSWERTUNG – NICHT IMPLEMENTIERTES ENGINE-VERHALTEN.**
> - **Reproduzierbar (Review-Korrektur):** Alle Eingaben liegen vollständig in
>   [`repro-9-5d8b3/profiles.json`](repro-9-5d8b3/profiles.json). Die Ausgabe des Runners
>   [`run-diagnostics.mjs`](repro-9-5d8b3/run-diagnostics.mjs) steht in [`results.json`](repro-9-5d8b3/results.json).
>   Ausführungsweg und Abweichungen: [Korrekturdokument §2](CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md#2-p1--reproduzierbare-praxisprofile).
> - Die Spalte «Heute» wurde mit dem echten Planer von Engine 2.0.0 gerechnet (`generateScientificPlan`, `main` `9e7d2df`):
>   Testkontext, Stichtag 2026-06-10 08:00Z, Europe/Zurich, Check-in «frisch» um 07:30Z.
> - Die Spalte «Vorschlag» wendet die Paket-A-Regeln per Skript an. Diese Regeln sind **nicht** in der Engine umgesetzt.
> - «Erreichbar» = höchster Long Run und höchste Wochenminuten in Belastungswochen nach einer **idealisierten
>   Simulation** der heutigen Plan-Checks: jede Einheit wie geplant, gut vertragen, jede Vorschau bestätigt. Plan-Check
>   wöchentlich. Das ist ein **hypothetisches Szenario unter dokumentierten Annahmen**, keine garantierte
>   Engine-Obergrenze und keine Prognose (Korrekturdokument §8; bei täglichen Checks liegen die Werte teils höher).
> - Alle Profile sind erfunden.

### 5.1 Profile

Sp. «Selbstausk.» = Profilangaben `experience` / `recentConsistencyWeeks`. Diese Angaben waren in der Erstfassung
**nicht dokumentiert** und sind die Ursache des P1-Befunds: Ohne sie sind HM-2, HM-3, M-2 und M-3 Stufe E statt X.

| ID | Profil | Basis (beobachtet, synthetisch) | Selbstausk. | Ziel / Vorlauf | Zusatzbelastung |
|---|---|---|---|---|---|
| 5K-1 | Einsteigerin | 2 × 20–25 min/Woche, 4 Wochen | beginner / – | 5 km, 10 Wochen | – |
| 5K-2 | Regelmässiger Freizeitläufer | 3 × 35 + 55 min, 6 Wochen; 5 km 26:30 vor 30 Tagen | experienced / 12 | 5 km, Ziel 25:00, 10 Wochen | – |
| 5K-3 | Erfahrene Läuferin, kurze Vorbereitung | 4 × 45 + 75 min, 8 Wochen (**der 4. Lauf fällt auf den Long-Run-Tag**: effektiv 5 Läufe, 2 am selben Tag); 5 km 21:00 | experienced / 12 | 5 km, **3 Wochen** | Fussball Di/Do |
| 10K-1 | Selbsterklärter Einsteiger | 3 × 30–40 min, 5 Wochen | beginner / – | 10 km, 12 Wochen | – |
| 10K-2 | Regelmässige Läuferin, **kurze Historie** | 3 × 40 + 65 min, **2 Wochen** | experienced / 12 | 10 km, 12 Wochen | – |
| 10K-3 | Erfahrener Läufer, **unrealistisches Ziel** | 4 × 45 + 80 min, 8 Wochen (Doppel-Lauftag wie 5K-3); 10 km 50:00 vor 3 Wochen | experienced / 12 | 10 km, Ziel **40:00** | – |
| HM-1 | Einsteigerin | 2 × 30 + 50 min, 5 Wochen | beginner / – | HM, 16 Wochen | – |
| HM-2 | Freizeitläufer | 3 × 40 + 90 min, 8 Wochen; 10 km 52:00 vor 4 Wochen | experienced / 12 | HM, Ziel 1:55, 14 Wochen | andere Sportart Mi |
| HM-3 | Erfahrene Läuferin, **zu kurze Vorbereitung** | 4 × 50 + 110 min, 8 Wochen (Doppel-Lauftag) | experienced / 12 | HM, **6 Wochen** | – |
| M-1 | Erster Marathon, kleine Basis | 2 × 30/45 min, 4 Wochen | beginner / – | M, 20 Wochen | – |
| M-2 | Freizeitläufer | 3 × 45 + 105 min, 8 Wochen; HM 2:05 vor 40 Tagen | experienced / 12 | M, Ziel 4:30, 18 Wochen | Fussball Di + Spiel So |
| M-3 | Erfahrener Marathonläufer, **unrealistisches Ziel** | 4 × 55 + 150 min, 8 Wochen (Doppel-Lauftag); HM 1:38 vor 30 Tagen | experienced / 12 | M, Ziel **3:00**, 16 Wochen | – |

Die exakten Daten, Dauern, Distanzen und Trainingstage stehen in `profiles.json`. Die Angaben `experience` und
`recentConsistencyWeeks` entsprechen den Feldnamen dort.

### 5.2 Heute (Engine 2.0.0, gerechnet) gegenüber Vorschlag (hypothetisch)

Woche und Long Run als Spanne über die vollständigen Trainingswochen (ohne Rennwoche); «erreichbar» = Long Run /
Wochenminuten aus der Simulation.

| ID | Heute: Stufe (ohne Selbstausk.) · Woche (min) · Long Run (min) · Läufe/Wo. | Heute: Qualität im Plan | Heute: Hinweise | Vorschlag: Historie (A1) | Vorschlag: Ampel (A2) | Vorschlag: Plan (A3) | Vorschlag: Zielzeit (A7) |
|---|---|---|---|---|---|---|---|
| 5K-1 | I · 25 · – · 1 | keine | keine WK-Pace | 4 Blöcke ✔ | **Nicht beurteilt** | unverändert (Einsteigerhäufigkeit erst mit `beginner_plan`, Paket B) | – |
| 5K-2 | E (E) · 109–150 · 35–55 · 4 | W22 3×, W11 2×, W15 2×, W16, W18 2× | – (Band 5:10–5:26 /km) | 4 Blöcke ✔ | **Nicht beurteilt** | unverändert | Ziel 25:00 vs. 26:30 = 5,7 % schneller → **ambitioniert** |
| 5K-3 | E (E) · 109 · – · 4 | W18 2×, W16 | `RACE_PREPARATION_GAP` | 4 Blöcke ✔ | **Nicht beurteilt** | unverändert; Zeithinweis bleibt | – (keine Zielzeit) |
| 10K-1 | E · 64–105 · 30–40 · 4 | W13 4×, W15 2×, W16, W22 3×, W11 2× | keine WK-Pace | 4 Blöcke ✔ | **Nicht beurteilt** | unverändert (Intervalle für Einsteiger erst mit `beginner_plan`, Paket B) | – |
| 10K-2 | I (I) · 75–90 · 30–40 · 3 | keine | `HISTORY_PARTIAL`, keine WK-Pace | **2 Blöcke → Hinweis «kurze Historie»**, kein W18–W21 bis zur Bestätigung | **Nicht beurteilt** | sonst unverändert | – |
| 10K-3 | E (E) · 149–180 · 45–70 · 4 | W13 4×, W15 2×, W16, W22 3×, W11 2× | – (Band 4:53–5:08 /km, Mitte 5:01 aus der 10-km-Referenz) | 4 Blöcke ✔ | **Nicht beurteilt** | unverändert (Renntempo aus der Referenz, nie aus dem Ziel) | 40:00 vs. 50:00 = 20 % schneller → **ambitioniert** |
| HM-1 | E · 55–110 · 30–50 · 4 | W12 4×, W13 5×, W22 3×, W11 3× | keine WK-Pace | 4 Blöcke ✔ | erreichbar 50 / 110 min → **nicht ausreichend** (bisher «knapp») | **Aufbauplan**, Hinweis, Alternativen | – |
| HM-2 | **X (E)** · 123–190 · 50–90 · 3 | W12 4×, W13 5×, W22, W11 3× | keine WK-Pace | 4 Blöcke ✔ | 95 / 190 min → **ausreichend** | unverändert | gleiche Distanz fehlt → **nicht beurteilbar** (10 km → HM blockiert bis SW-31 a) |
| HM-3 | **X (E)** · 183–260 · 65–110 · 4 | W12 2×, W13 3× | `RACE_PREPARATION_GAP` | 4 Blöcke ✔ | 110 / 260 min (als E: 95 / 245) → **ausreichend** | Zeithinweis bleibt; die Kapazität ist ausreichend, die **Zeit** nicht | – |
| M-1 | E · 55–78 · 30–45 · 2 | W13 4×, W22 10×, W11 5× | keine WK-Pace (**kein** Hinweis auf geringe Basis) | 4 Blöcke ✔ | 45 / 80 min → **nicht ausreichend** | **Aufbauplan**, Hinweis und Alternativen | – |
| M-2 | **X (E)** · 150–180 · 75–105 · 4 | **keine** (Fussball Di und Spiel So blockieren alle Tage für Qualität) | keine WK-Pace | 4 Blöcke ✔ | 110 / 185 min → **knapp** (bisher «ausreichend») | Hinweis «knapp», kein Aufbauplan; Erklärkarte (8b.1, D15) nennt den Grund für fehlende Qualität | HM → M blockiert bis SW-31 a → **nicht beurteilbar** |
| M-3 | **X (E)** · 230–285 · 105–150 · 4 | W13 4×, W22 8×, W11 3× | keine WK-Pace | 4 Blöcke ✔ | 155 / 290 min (als E: 125 / 260) → **ausreichend** | unverändert | heute nicht beurteilbar (HM → M blockiert). **Nach** SW-31 a hypothetisch: HM 1:38 → Riegel 3:24 → +5 % ≈ 3:34; Ziel 3:00 ≈ 16 % schneller → **ambitioniert** |

Alle Sicherheitszustände: normal. Ohne die Selbstauskunft ändert sich bei keinem Profil die Ampelklasse
(`results.json` → `sensitivity`).

**Beobachtungen:**
1. **M-1 und HM-1 erhalten einen Aufbauplan, M-2 ist «knapp».** Die Erstfassung hatte das Erreichbare mit einer nicht
   regelkonformen Rechnung überschätzt (Korrekturdokument §8). Paket A trifft weiterhin die Audit-Fälle (RC-05). Die
   strengere Einstufung von HM-1 und M-2 gilt für das dokumentierte Szenario (wöchentlicher Check). Mit häufigeren
   Checks können sich die Werte ändern; nach der B-2-Korrektur ist neu zu rechnen.
2. **HM-3 und 5K-3:** Zeitmangel und Kapazität sind verschiedene Fragen. Die Ampel ersetzt `RACE_PREPARATION_GAP`
   nicht.
3. **10K-2:** Die Engine stuft eine 2-Wochen-Historie heute schon als I ein. A1 ergänzt Hinweis und Renntempo-Sperre;
   eine zusätzliche Stufenbegrenzung (Alternative c) wäre hier ohne Wirkung.
4. **M-2:** Fehlende Qualität bei Fussball ist ein Kalender-, kein Kapazitätsproblem (Multisport-Backlog). Paket A
   ändert daran nichts.
5. **A7:** Ohne distanzübergreifende Umrechnung (SW-31 a) bleibt die Zielzeit bei den meisten HM-/M-Läufern
   «nicht beurteilbar». Das ist ehrlich, aber in der Wirkung begrenzt.
6. **5K-1, 10K-1:** Die Einsteigerprobleme (1 Lauf pro Woche bzw. Intervalle) löst Paket A **nicht**; das gehört zu
   Paket B (SW-33/SW-08).
7. **Stufe X hängt bei vier Profilen allein von der Selbstauskunft ab.** Das ist heutiges Engine-Verhalten
   (`xBySelf`), kein Teil von Paket A.

---

## 6. Freigabematrix

Alle Entscheidungen: **Status `not_approved`.** Eine Produktfreigabe ersetzt keine SW- oder MED-Freigabe.

| ID | Empfohlener Wert | Alternativwerte | Evidenzqualität | Offene Fragen | Benötigte Freigabe | Abhängigkeiten | Reihenfolge |
|---|---|---|---|---|---|---|---|
| A1 SW-34 | `minObservedWeeks = 4`, alle Ziele; Wochendefinition V2 (4 beobachtete Blöcke, ≥ 3 mit ≥ 2 Läufen); Hinweis und kein Wettkampftempo bis zur Bestätigung (≥ 1 vertragene Qualitätseinheit) | V1 (≥ 1 Lauf), V3 (alle ≥ 2), V4 (3 von 4); 2 vertragene Einheiten; nur HM/M; M 6 Wochen; zusätzlich Stufe ≤ I | keine direkte; Sicherheitsannahme [S/P] | Geltungsbereich; V2 vs. V1; Umgang mit Sync-Lücken | SW | keine | **1** |
| A2 SW-30 + SW-04 | HM 90 / 150 min, M 120 / 210 min, knapp ≥ 80 %; «erreichbar» = Simulation unter heutigen Regeln; 5/10 km «Nicht beurteilt» | distanzbasiert (HM 14 km, M 21 km); M 150 / 240 min; je Stufe | gering (Beobachtung zu Leistung) [P] | Stufe I bei HM/M immer Aufbauplan? Werte unter den Deckeln? | SW (beide Punkte gemeinsam) | SW-04, SW-29 d, SW-25/SW-08 | **2** |
| A3 SW-30 + MED-19 | Aufbauplan ohne W18–W21, Formulierung aus A3 | nur Hinweis; zusätzlich ohne Schwelle/Intervalle; stärkere Formulierung | Konsens [K/S]; Formulierung [MED] | Formulierung; Ton; Alternativen | SW **und MED** | A2 | **3** |
| A4 SW-29 c | bis Welle 3 keine Korridorzahl, nur Hinweis auf bestätigungspflichtige 5-min-Schritte; Korridor X/Y erst mit geregelter Progression | fester Horizont 12 Wochen; nur Erklärtext | n. a. (Kommunikation) | Formulierung; Verhalten bei Lastsignal | SW | SW-29 d, SW-07 | **4** |
| A4 SW-29 e | vor **jedem** Scientific-Pilot: A1–A4 umgesetzt **und F6-Fix + B-2 (technisch, verbindlich)**; Wachstumsachsen nach dem Pilot | Pilot erst nach Welle 3 | n. a. | Reicht der heutige Korridor für den Pilot (SW-29 a)? | SW; danach PO | SW-29 a, D12 B | mit 4 |
| A5 SW-10 | 4 Belastungswochen, −20 % (bestätigen) | 3 Wochen; −15 % / −25 %; nur bedarfsorientiert | keine laufspezifische; Konsens [K/P] | fester vs. bedarfsorientierter Rhythmus | SW | SW-29 | **1** (Bestätigung, kein Code) |
| A6 SW-12 | Parameter 7 / 7 / 10 / 17 Tage, Reduktion wie heute **unverändert bis zur Freigabe, keine pauschale Bestätigung**; F6 (Kalenderzuordnung) als **technischer Pflicht-Fix vor jedem Scientific-Pilot**; Minimum-Faktor-Regel nur befristete Übergangsregel; 5-Prozentpunkte-Toleranz offen; danach fachlich M Woche 1 −30–35 % prüfen | HM 14 Tage; M 21 Tage; im Mittel −41–60 %; F6 ohne Minimum-Regel (Variante A der Spezifikation 8b.4a) | Prinzip gut belegt [E]; Werte [P] | Übertragbarkeit auf Freizeitläufer; Entlastung direkt vor Taper (K-7) | SW (+ SW-13 bei Tagen); F6-Fix: technischer Review | SW-13; F-10 (Vertrag) | F6-Fix **vor jedem Scientific-Pilot**; Parameter Welle 2 |
| A7 SW-31 b, c | gleiche Distanz, Band 5 %, «plausibel / ambitioniert / nicht beurteilbar» | 3 % / 8 %; erst nach Freigabe der Umrechnung | mittel (Richtung), gering (Band) [E-nah/P] | Band; ob «unrealistisch» je sinnvoll ist | SW | keine (gleiche Distanz) | **5** (optional, Welle 1b) |
| A7-blockiert SW-31 a + SW-30 | distanzübergreifend: 1 Stufe, Riegel 1,06, Abschlag 2 % / 5 %, M nur bei «ausreichend» | anderer Exponent; Modelle mit Wochenumfang | gering bis mittel; **Validierung nötig** | Kalibrierung für Freizeitläufer | SW | A2, A1, F-3 | Paket C (Welle 4) |

**Empfohlene Umsetzungsreihenfolge nach Freigabe** (je Baustein eine eigene Teilphase mit PR, Tests,
Vergleichsmatrix und Engine 2.1.x):

1. A5 als reine Bestätigung (Dokumentation, kein Code); **F6-Fix + B-2 als separater technischer PR** (A6-Parameter unverändert);
2. A1;
3. A2;
4. A3;
5. A4;
6. optional A7 (gleiche Distanz).

---

## 7. Quellen

| Kurz | Quelle | Nachweis |
|---|---|---|
| Fokkema 2020 | Fokkema T et al. Training for a (half-)marathon: Training volume and longest endurance run related to performance and running injuries. *Scand J Med Sci Sports* 2020;30(9):1692–1704 | DOI [10.1111/sms.13725](https://doi.org/10.1111/sms.13725) · [PMC7496388](https://pmc.ncbi.nlm.nih.gov/articles/PMC7496388) |
| Doherty 2020 | Doherty C et al. An evaluation of the training determinants of marathon performance: a meta-analysis with meta-regression. *J Sci Med Sport* 2020 | [PMID 31704026](https://pubmed.ncbi.nlm.nih.gov/31704026/) · DOI [10.1016/j.jsams.2019.09.013](https://doi.org/10.1016/j.jsams.2019.09.013) |
| Frandsen 2025 | Frandsen JSB et al. How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study. *Br J Sports Med* 2025;59(17):1203–1210 | [PMID 40623829](https://pubmed.ncbi.nlm.nih.gov/40623829/) · DOI [10.1136/bjsports-2024-109380](https://doi.org/10.1136/bjsports-2024-109380) |
| Videbæk 2015 | Videbæk S et al. Incidence of running-related injuries per 1000 h of running in different types of runners. *Sports Med* 2015;45:1017–26 | [PMID 25951917](https://pubmed.ncbi.nlm.nih.gov/25951917/) · [PMC4473093](https://pmc.ncbi.nlm.nih.gov/articles/PMC4473093/) |
| Bosquet 2007 | Bosquet L et al. Effects of tapering on performance: a meta-analysis. *Med Sci Sports Exerc* 2007;39:1358–65 | [PMID 17762369](https://pubmed.ncbi.nlm.nih.gov/17762369/) |
| Wang 2023 | Wang Z et al. Effects of tapering on performance in endurance athletes: a systematic review and meta-analysis. *PLoS One* 2023 | [PMID 37163550](https://pubmed.ncbi.nlm.nih.gov/37163550/) · DOI [10.1371/journal.pone.0282838](https://doi.org/10.1371/journal.pone.0282838) |
| Smyth & Lawlor 2021 | Smyth B, Lawlor A. Longer disciplined tapers improve marathon performance for recreational runners. *Front Sports Act Living* 2021 | DOI [10.3389/fspor.2021.735220](https://doi.org/10.3389/fspor.2021.735220) |
| Bell 2023 | Bell L et al. Integrating deloading into strength and physique sports training programmes: an international Delphi consensus approach. *Sports Med Open* 2023;9:87 | [PMC10511399](https://pmc.ncbi.nlm.nih.gov/articles/PMC10511399/) |
| Vickers & Vertosick 2016 | Vickers AJ, Vertosick EA. An empirical study of race times in recreational endurance runners. *BMC Sports Sci Med Rehabil* 2016;8:26 | DOI [10.1186/s13102-016-0052-y](https://doi.org/10.1186/s13102-016-0052-y) · [PMC5000509](https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509) |
| Keogh 2019 | Keogh A et al. Prediction equations for marathon performance: a systematic review. *Int J Sports Physiol Perform* 2019 | [PMID 31575820](https://pubmed.ncbi.nlm.nih.gov/31575820/) · DOI [10.1123/ijspp.2019-0360](https://doi.org/10.1123/ijspp.2019-0360) |
| Riegel 1981 | Riegel PS. Athletic records and human endurance. *Am Sci* 1981 | [PMID 7235349](https://pubmed.ncbi.nlm.nih.gov/7235349/) |
| Nielsen 2014 | Nielsen RO et al. Excessive progression in weekly running distance and risk of running-related injuries. *J Orthop Sports Phys Ther* 2014 | [Repositorium Aalborg University](https://vbn.aau.dk/da/publications/excessive-progression-in-weekly-running-distance-and-risk-of-runn) |
| Damsted 2019 | Damsted C et al. The association between changes in weekly running distance and running-related injury: preparing for a half marathon. *J Orthop Sports Phys Ther* 2019 | [Repositorium LIH](https://researchportal.lih.lu/en/publications/the-association-between-changes-in-weekly-running-distance-and-ru/) |
| Buist 2008 | Buist I et al. No effect of a graded training program on the number of running-related injuries in novice runners: a randomized controlled trial. *Am J Sports Med* 2008;36:33–39 | [Repositorium RUG](https://research.rug.nl/en/publications/no-effect-of-a-graded-training-program-on-the-number-of-running-r/) |
| Fredette 2021 | Fredette A et al. Training-related risk factors for running injuries: systematic review. *J Athl Train* 2021 | [PMID 34478518](https://pubmed.ncbi.nlm.nih.gov/34478518/) |
| Damsted 2018 | Damsted C et al. Is there evidence for an association between changes in training load and running-related injuries? A systematic review. *Int J Sports Phys Ther* 2018 | [PMID 30534459](https://pubmed.ncbi.nlm.nih.gov/30534459/) |
| Framework | S1 Quellenaudit, S3 §10, S4 §5–§6, S6 C02 | `docs/scientific-training/CP_SCIENTIFIC_FRAMEWORK_S*.md` |

Das **vollständige Quellenverzeichnis** mit Referenz, DOI/PMID, Studientyp, Population, Aussage,
Einschränkungen und Prüfstatus steht im [Korrekturdokument §7](CP_SCIENTIFIC_9_5D8B3_REVIEW_CORRECTIONS.md#7-p2--vollständiges-quellenverzeichnis-q1q20).
Für **keine** Quelle wurde der Volltext gelesen (keine vollständige Volltextprüfung); die Angaben stammen aus
Abstracts und Repositorien. Die externe unabhängige Quellenprüfung durch Codex war teilweise durch HTTP 403 blockiert;
Q20-Stichprobengrösse und p-Wert sind nicht unabhängig bestätigt. Das Register ist keine sportwissenschaftliche oder
medizinische Freigabe. Nicht bestätigt
sind: PMID von Rosenblat 2025, PMID und DOI von Buist 2008, PMID von Nielsen 2014, Damsted 2019, Esteve-Lanao 2007, der
Marathon-Wert «längster Lauf < 25 km» bei Fokkema 2020. Nicht signifikante Ergebnisse werden als «kein statistisch
signifikanter Unterschied» berichtet, nie als Gleichwertigkeit. Keine formale GRADE-Bewertung.
