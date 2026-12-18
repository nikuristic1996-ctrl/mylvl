# Coach Peki Scientific Training Framework 1.0
## S4 – Workout Library & Periodisierung (Entwurf 1.0)

**Stand:** 17.12.2026, Europe/Zurich
**Status:** Spezifikation für Fachreview und spätere Implementierung; keine produktive Freigabe.

Grundlage: [S1 Quellenprüfung](https://chatgpt.com/library?file_id=libfile_fde3_f-9962063c59008191a5e62b6fd648bd4c_96eca8783a088191ae8a34ecd37ee98a&account_id=personal), [S2 Quellenbericht](https://chatgpt.com/library?file_id=libfile_fde3_f-b195670cea708191982abb01172d8170_96eca8783a088191ae8a34ecd37ee98a&account_id=personal), [S3 Rulebook](https://chatgpt.com/library?file_id=libfile_fde3_f-8d64f635b72c8191aa1ce28387350246_96eca8783a088191ae8a34ecd37ee98a&account_id=personal). S2/S3 wurden erneut gelesen. Bezug: PR #69 / Engine 1.1.0 gemäss S1; kein erneuter Live-Repository-Audit. S3 TR-01–20 bleibt verbindlicher Spezifikationsentwurf. S4 konkretisiert UNSET-Parameter für Dosis, Phasen und Auswahl **als H-Kandidaten**, die vor Verwendung explizit freigegeben werden müssen. Keine Codeänderung, keine Produktionsdaten, keine Migration, kein Merge oder Deployment.

## 1. Ziel und Abgrenzung

24 eigenständige Workout-Templates in den 12 Einheitentypen aus S3, für vier Wettkampfdistanzen (5 km, 10 km, HM, Marathon), drei tatsächlich unterschiedliche Belastungsbasisstufen plus unbekannte Basis/Wiedereinstieg. Keine kopierten kommerziellen Kalender, Tabellen oder exakten proprietären Paceformeln. Die Bibliothek ist eine Auswahl, keine Liste obligatorischer Aufgaben für jeden Läufer. Belastungssteuerung erfolgt zuerst anhand individueller Ausgangsbasis, Rückmeldung, verfügbarer Zeit, weiterer Sportarten und Phase. Erwachsenenscope ohne medizinische Kontraindikation; keine Rehabilitation, Ultra-, Elite-, Kinder- oder Schwangerschaftsspezialisierung. Die App diagnostiziert nicht und garantiert weder Verletzungsfreiheit noch Zielzeit.

**E** = empirischer Befund, **K** = Coaching-/Konsensorientierung, **H** = geplante Produktheuristik. **Alle Zahlenwerte, RPE-Bereiche, Templates, Progressions-, Kalender- und Distanzgrenzen in Abschnitten 3–10 sind H-Kandidaten, keine medizinisch validierten Dosierungen oder Trainingsanweisung für den PO.** Auch ein grüner Test einer H-Regel ist kein klinischer Wirksamkeitsnachweis. Die Sicherheitsregeln aus S3 haben Vorrang. Kein aktuelles Training starten/ändern aus diesem Entwurfsdokument; Fachreview ist ausstehend.

## 2. Wissenschaftliche Begründung und Grenzen

| Quellenbezug | Relevanter Befund (E/K) | Konsequenz und Grenze |
|---|---|---|
| S2-01 Gliemann 2015 ([Originalabstract](https://pubmed.ncbi.nlm.nih.gov/25439558/)); S2-04 García-Pinillos 2017 ([Review](https://pubmed.ncbi.nlm.nih.gov/30356547/)) | Intervalle/Tempowechsel zusätzlich zu kontinuierlichem Laufen können Fitness bzw. Leistung verbessern. | Eigene Intervallfamilie, unterschiedliche Belastungsdauer und Pausen; Versuchsdosen nicht automatisch auf alle Freizeitläufer übertragen. |
| S2-02 Silva 2017; S2-05 Muñoz 2014; S2-06 Festa 2020 | Verbesserung bestimmter Messwerte bzw. Leistungen bei unterschiedlichen Reizformen; keine eindeutige universelle Verteilungsform. | kontrollierte Qualität und lockere Basis; keine Leistungsversprechen oder starre 80/20-Regel. |
| S2-08 Casado 2023 | Schwellentraining als kontrollierter Reiz, Elitebeispiel ohne direkte Freizeitläufer-Validierung. | kontinuierliche und gebrochene Schwellenarbeit; keine Double-Threshold-Tage, keine Laktatwerte aus GPS. |
| S2-09 Filipas 2022 ([Original](https://pmc.ncbi.nlm.nih.gov/articles/PMC9299127/)); S2-10 Esteve-Lanao 2026 | Periodisierung über verschiedene Reizmuster sinnvoll; Studie mit gut trainierten Männern nicht allgemein übertragbar, kleine Freizeitmarathon-RCT ohne klaren Gruppenunterschied. | mehrere Phasen und Optionen anbieten, keine starre Modellwechselpflicht. |
| S2-11 Fokkema et al. 2020 ([Original](https://doi.org/10.1111/sms.13725)) | Umfang/längere Läufe mit besseren HM-/Marathonzeiten assoziiert; >35 km nicht mit besserer Marathonleistung als 30–35 km assoziiert. | Dauer und Distanz separat begrenzen. Beobachtung beweist weder Mindestdistanz noch sichere Obergrenze. |
| S1 Frandsen 2025 ([Original](https://pubmed.ncbi.nlm.nih.gov/40623829/)); S2-12 Buist, S2-13 Ramskov | einzelne Distanzsprünge mit Überlastungsverletzung assoziiert, starre wöchentliche 10%-Regel nicht validiert. | Vergleich gegen tatsächlichen 30-Tage-Lauf, nicht planinterne hypothetische Progression; H-Deckel ergänzen. |
| S1 Faude, Scudamore; S2-18 Bok ([Review](https://pubmed.ncbi.nlm.nih.gov/35507232/)) | subjektive Anstrengung/Sprechtest zur Orientierung brauchbar, Verfahren und individuelle Schwellen unterscheiden sich. | RPE qualitativ, CP-Skala dokumentiert; keine Gleichsetzung mit HR-Zonen oder Laborschwelle. |
| S1 Wang 2023 ([Metaanalyse](https://doi.org/10.1371/journal.pone.0282838)); S2-17 Bosquet 2007 | Taper verbessert ausgewählte Ausdauerleistungsendpunkte. | reduzierte Last bei verträglicher Basis vor Zielrennen; keine für jede Distanz bewiesene Reduktionsformel. |
| S2-14 Saw, S2-15 Zheng, S2-21–24 Fussball | Erholung, Unterbrüche und weitere Belastung relevant; keine allgemein validierte kombinierte Marathon-/Fussballdosis. | Rückmeldung und Konflikte vor Dosis; belastende Einheiten ggf. auslassen. |
| S3 K: [BAA](https://www.baa.org/races/boston-marathon/info-for-athletes/boston-marathon-training/), [Higdon](https://www.halhigdon.com/training-programs/marathon-training/novice-1-marathon/), [V.O2](https://vdoto2.com/learn-more/training-definitions) | Coachingpraxis mit variierenden Reizen, Entlastung, Leistungs- und Erfahrungsbezug. | Prinzipien übernehmen, keine Pläne/Tabellen reproduzieren. |

**Zusätzliche gezielte Quelle S4-E01:** Hottenrott et al. (2016), [DOI 10.1016/j.jsams.2014.11.010](https://doi.org/10.1016/j.jsams.2014.11.010), [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/25467199/). Randomisierte Untersuchung, 42 nicht-elitäre Marathonläufer (22 Männer, 20 Frauen), Lauf-/Gehstrategie vs durchgehendes Laufen. Kein signifikanter Zeitunterschied, weniger berichtete muskuläre Beschwerden/Ermüdung in Lauf-/Gehgruppe; kein Nachweis geringerer kardiovaskulärer Belastung. Kleine Stichprobe, Wettkampf und nicht Anfänger-Trainingsintervention; daher nur indirekte Unterstützung dafür, Gehpausen als legitime Option anzubieten, **keine Sicherheitsbehauptung** für Lauf-/Gehtraining oder Freigabe bei Beschwerden.

In S4 wurden relevante Originalabstracts/Volltextstellen zu Intervallen, Long Runs, Periodisierung, Taper, RPE und Distanzspitzen erneut geprüft. Kein neues umfassendes Review, keine formale GRADE-Bewertung. Insbesondere exakte Intervalllängen, RPE-Zuordnung, feste Erholungszeit, höchste Long-Run-Dauer und optimale Wochenstruktur bleiben offene Dosis-/Kalibrierfragen. S2- und S1-Quellen-IDs bleiben stabil.

## 3. Parametervertrag: jedes Workout wird deterministisch zusammengesetzt

### 3.1 Definition und Einheiten

Pflichtfelder pro Vorlage: templateId, templateVersion, type, deutsch/englisch neutraler Name, Trainingszweck, erlaubte Zieltypen, Phasen, Mindestbasis, Sicherheitsprädikat, Belastungsklasse, Hauptabschnitte mit Einheit, Intensitätsziel, Ein-/Auslaufen, Erholungsform, Wiederholungsanzahl, Gesamtdauer, Distanzband (optional), Progressions- und Reduktionspfad, bei kurzer Zeit kein blindes Kürzen der Vorbereitung, rationale/sourceIds/S3-ruleIds. Ein Plan speichert die tatsächlich gewählten Parameter, nicht bloss den Verweis auf eine später mutierbare Vorlage. Vorlagen versionieren. Typ und tatsächliche Beanspruchung getrennt: ein lockerer langer Lauf kann anspruchsvoll sein, ein kurzer Steigerungslauf ist kein Maximalsprint.

**Einheiten:** Zeit intern Sekunden, Distanz Meter, Pace Sekunden/km. Darstellung Nutzerpräferenz de-CH (6.2 km, 1'840 EXP, Dauer kompakt, Pace min/km). Runden nur bei Anzeige, Vergleiche gegen Caps mit ungerundeten Rohwerten. Distanzbasierte Wiederholung zählt als tatsächliche Meter; keine exakte Laufzeit aus fehlender Pace. Keine generierten Trainingssegmente als bereits absolviert speichern.

**Segmentarten:** warmup, work, recover, cooldown, walk, easy, rest, event. Wiederholungsblock hat n Arbeitssegmente und normalerweise n−1 Zwischenpausen. Ist Erholung nach letztem Arbeitsabschnitt ausdrücklich angegeben, wird sie separat gezählt, sonst beginnt Cool-down. Beispiel 10 + 4×2 + 3×2 + 10 = 34 min. Pace-Bänder gelten nur für zugeordnete Segmente, nicht pauschal für ganze Einheit. Steigungen, Hitze, Gelände und Tagesform können Anstrengung bei gleicher Pace verändern.

### 3.2 Intensität: CP-RPE 0–10 (Produktorientierung H)

Die CP-Skala ist eine nutzerverständliche 0–10-Skala, kein behauptetes validiertes Borg-Instrument.
| CP-Zielbereich (H) | Sprachanker | Verwendung |
|---|---|---|
| 0 | Ruhe | rest |
| 1–2 | sehr leicht, Unterhaltung ungestört | Gehen, sanfter Einstieg |
| 2–3 | locker, ganze Sätze problemlos | Easy, Long Easy, Erholung |
| 4–5 | merklich zügig, kontrolliert | moderate Progression / geeignete Marathonabschnitte |
| 5–6 | zügig und nachhaltig, Sprechtest eingeschränkt | ausgewählte HM-spezifische Reize |
| 6–7 | anstrengend, kurze Sätze, weiterhin kontrolliert | Schwellen-/10-km-bezogene Kandidaten |
| 7–8 | deutlich anstrengend, kontrollierbare Wiederholungen | ausgewählte 5-km-/aerobicIntervals |
| 9–10 | sehr hart / maximal | kein automatisches Standard-Trainingsziel |

Überlappung absichtlich: Zielbereich und reale Empfindung sind individuell. Kurze Strides primär Technik/Lockerheit, RPE allein wegen kurzer Dauer unzuverlässig; niemals maximal erzwingen. **Keine** Formel CP-RPE → HFmax-Prozent, Laktat, Pace, VO₂max oder Garmin-Zone. Session-RPE nach ganzer Einheit getrennt von Segment-RPE. Bei deutlich höherer tatsächlicher Anstrengung reduzieren/aussetzen; Beschwerden/Warnsymptome → TR-01. Bei unbekannter Fitness keine Pace erzwingen. RPE-Anker fachlich reviewen.

### 3.3 Pace-Strategie (TR-07)

- Für Easy/Recovery/Long: sprechbarer, komfortabler Aufwand primär. Falls verwertbare jüngere lockere Trainingsdaten mit Kontext und subjektiver Verträglichkeit existieren, kann CP daraus ein beschreibendes Orientierungsband ableiten (z.B. beobachteter mittlerer Bereich vergleichbarer Easy-Läufe, nicht aus allen Läufen). Keine schmale mathematische Toleranz als Pflicht; konkrete Kalibrierung in S5/S6.
- Für RacePaceSegments: nur eine valide, repräsentative Referenz vergleichbarer Distanz oder fachlich validierte Schätzung mit Quelle. Gleichdistanz-Pace = Ergebniszeit / Distanz. Keine automatische Nutzung eines aspirativen Zielergebnisses. Falls nur kürzerer Wettkampf vorhanden, Marathon-Pace unbekannt bis validierte Projektion plus Basisprüfung oder bestätigtes kontrolliertes Tempo.
- Für Schwelle/Intervalle: bei verfügbarer Test-/vergleichbarer Belastungsreferenz ein plausibles orientierendes Band, ansonsten nur Dauer + Anstrengung. Kein automatisches VDOT-/Laktat-/HF-Modell. H: >8 Wochen alter Test oder relevanter Trainingsunterbruch → Referenz reviewen; fehlende Pace darf Qualität nicht allein sperren, sofern alle Eligibility-Gates erfüllt.
- Beispiel ausschließlich Rechenfixture: 10 km in 56:00 → beobachtete Pace 5:36 min/km. Ein HM-Wunsch von 1:45 entspricht 4:59 min/km, ist aber keine nachgewiesene Trainingspace. Keine pauschale relative Tempoerhöhung.
- Wenn Zielart ausdrücklich racePace verlangt und plausible Referenz fehlt, wähle leichteres effort-based Template (z.B. kontrollierte Schwelle, moderate Progression) oder Rückfrage. Keine falsch präzise Pace.

### 3.4 Basisstufen und Berechtigung (TR-04/05)

U = unknown, I = introductory, R = returning, E = established, X = experienced (X bedeutet bestätigte spezifische Ausdauer-/Qualitätsverträglichkeit, nicht Profi oder schnelle Zeit). Kein starres Alter, kein Wochenformular als alleiniges Gate. R ohne medizinischen Grund: aktuelle Basis neu bewerten; bis dahin wie U/I oder niedrigere bestätigte Basis; medizinisch bedingter Return-to-run nie automatisieren. 

- U: keine automatische Dosissteigerung oder harte Einheit. Bei bestätigtem gewöhnlichem Erholungszustand, Scope und verträglicher Geh-/Laufbasis ggf. kurze Einstiegsoption. Ohne diese Informationen Rückfrage statt Dosis.
- I: WalkRun/Easy, Rest, kurze tolerierte Ausdauer; keine erzwungene Qualität oder langer Wettkampfvorbereitungsblock.
- E: mindestens etablierte Laufbasis anhand aktueller Historie oder bestätigter Selbstauskunft; für erste kontrollierte Qualität zusätzlich aktuelles normales Feedback, Dosis- und Kalenderplatz.
- X: zusätzlich spezifisch bestätigte Erfahrung mit längeren/anspruchsvollen Reizen. Hohe Wochenkilometer oder schneller 5-km-Test alleine reichen nicht.
- Für anspruchsvolle Einheit aktuelle Erholung prüfen. StopEmergency/StopMedical/Hold → keine belastbare Trainingsempfehlung, fachliche Abklärung je Kontext; reduced → rest oder geeignete sehr leichte Option ohne Steigerung, unknown → Klärung, kein harter Reiz. Dosis wird nie durch Level/EXP beeinflusst. Fehlende Garmin-Historie ist kein automatisches Verbot bei ausreichend bestätigter Selbstangabe.

### 3.5 Standardnotation für Bibliothek

WU = Warm-up, CD = Cool-down; „easy“ = locker incl. Gehanteil wenn passend. n×work / pause bedeutet n−1 Pausen, jede Pause aktive lockere Erholung oder Gehen. Zeit in min, s explizit. E/X bei Qualität WU mindestens 10 min, CD mindestens 8 min; für schnellere X-Intervalle 12–15 / 10–15 min als Kandidat. Kurze Einsteiger-/Easy-Einheiten verwenden kurze sanfte Start-/Endsegmente (3–5 min) **innerhalb der Gesamtzeit**. Wenn das kleinste zulässige Template nicht in Kalender/Budget passt, andere Einheit oder Ruhe statt WU/CD abschneiden. Standard in nachstehender Tabelle WU/CD sind fixe Startbeispiele; Progressionsstufen keine Pflicht. In Phase Taper maximal bereits bekannte leichte Variante, nie erstmalig neue Qualität.

## 4. Die Workout-Bibliothek (24 H-Templates)

Jede Beispielzeit ist Gesamtdauer inkl. aller Bestandteile. „D↓“ = leichtere Alternative, „P↑“ = eine mögliche nächste Variante nach belegter Verträglichkeit und Wochen-/Sportgates, nicht automatische Folge. Phasen B=base, A=build, S=specific, T=taper, R=postRace/reentry nur nach erlaubtem Return. I/E/X bezeichnet Mindestbasis; bei E/X darf geringere Stufe angeboten werden, aber nicht die höchste Dosis überspringen. Alle Template-IDs eindeutig.

### 4.1 Einstieg, Easy, Erholung und lange Läufe

| ID / Typ | Basis / Phase / Ziel | Startbeispiel | Gesamt | Klasse | Progression und Fallback |
|---|---|---|---|---|---|
| W01 rest | alle / alle / alle | kein Laufauftrag; Erholung, kein Pflicht-Ersatz | 0 min | none | keine Steigerung; wenn Safety-Stop: Trainingsaufforderung aussetzen + Hinweis statt Rest als Gesundheitsfreigabe |
| W02 walkRun | I / B,R / alle als Aufbau, nicht Marathonfreigabe | 5 min Gehen + 5×(1 min locker joggen, 2 min gehen) + 5 min Gehen | 25 min, 5 min joggen | low, RPE 1–3 | P↑ 6 Blöcke bei passender Basis, D↓ kürzere bestätigte Gehoption oder rest |
| W03 walkRun | I mit W02-Verträglichkeit / B,R / alle | 5 min Gehen + 5×(2 min locker joggen, 1 min gehen) + 5 min Gehen | 25 min, 10 min joggen | low, RPE 2–3 | Übergang nur mit Zwischenstufe (z.B. 1.5/1.5), kein Sprung 5→10 Laufminuten als Default; D↓ W02 |
| W04 easy | I / alle / alle | 5 min sanft + 15 min locker + 5 min ruhig | 25 min | low, RPE 2–3 | P↑ +5 min wenn Dosisachsengrenze passt, D↓ W02 oder individuell 15–20 min, sonst rest |
| W05 easy | E / alle / alle | 5 min sanft + 30 min locker + 5 min ruhig | 40 min | low sofern vertraut | P↑ 45/50 min; D↓ W04, 30 min |
| W06 recovery | E / A,S,T,R / alle | 5 min sanft + 10–15 min sehr locker + 5 min ruhig | 20–25 min | low RPE 1–2 | kein Wachstumsziel; D↓ rest |
| W07 longEasy | I mit tolerierter Dauer / B,R / alle | 5 min sanft + 25 min locker + 5 min ruhig | 35 min | demanding wenn länger als gewohnt | P↑ in kleinen Schritten innerhalb cap; D↓ W04/W02 |
| W08 longEasy | E / B,A / alle | 5 min sanft + 45 min locker + 5 min ruhig | 55 min | demanding als Kalenderdefault | P↑ 60/65/70/75 min; D↓ W07/W05 |
| W09 longEasy | E mit entsprechender Ausdauer / A,S / alle je Distanzcap | 10 min sanft + 70 min locker + 10 min ruhig | 90 min | demanding | P↑ nur bestätigte tolerierte Einzeldosis (5–10 min Kandidat mit S4-Progressionsgrenzen); D↓ W08 |
| W10 longEasy | X mit spezifischer Langstreckenbasis / A,S / HM,M | 10 min sanft + 100 min locker + 10 min ruhig | 120 min | demanding | P↑ max. innerhalb individueller Dauer-/km-Caps, nicht automatisch bis Obergrenze; D↓ W09/W08 |

**Spezifik W02/W03:** Gehphasen nach jedem Block, auch nach letztem Arbeitsabschnitt, daher n×Pausen ausdrücklich definiert; Gehzeit, Laufzeit und gesamte bewegte Zeit getrennt. Gehminuten zählen zur Sessiondauer/Erholung, nicht als künstliche Laufkilometer. Wenn Datenquelle gemischt aufzeichnet, Laufdistanz ohne segmentierte Daten unbekannt statt falsch ableiten. Der Übergang W02→W03 darf nicht als sofortige Verdoppelung automatisiert werden. I-Profile können lange Ausdauer erst bei bestätigter Dauerverträglichkeit aufbauen; W07 bis W10 sind keine Mindestdistanzen.

### 4.2 Steigerungen und Schwellenreize

| ID / Typ | Basis / Phase / Ziel | Startbeispiel | Gesamt | Klasse | Progression und Fallback |
|---|---|---|---|---|---|
| W11 strides | E / B,A,S, vertraut T / alle | 10 min locker + 4×15 s kontrolliert beschleunigen / 3×75 s locker + 10 min locker | 24:45 min; 1 min schnell | demanding als neue Reizart, RPE nur Orientierung 5–6 | P↑ weitere Wiederholung nur bei gesicherter Technik; D↓ W04 ohne Steigerung. Kein Sprint/Tempozwang. |
| W12 thresholdContinuous | E mit zügiger Vorbelastung / A,S / 5,10,HM,M | WU 10 + 8 min kontrolliert zügig RPE 6–7 + CD 10 | 28 min; 8 min Qualität | high | P↑ 10/12 min, X nach bewährter Dosis bis 20 min; D↓ W13 kleine Stufe oder W05 |
| W13 thresholdIntervals | E / A,S / alle | WU 10 + 3×3 min RPE 6–7 / 2×2 min locker + CD 10 | 33 min; 9 min Qualität | high | P↑ n=4 oder längere Blöcke, nicht zugleich; D↓ 2×3 min = 28 min, falls passend, sonst W04 |
| W14 thresholdIntervals | X, W13 gut toleriert / A,S / 10,HM,M, ggf. 5 | WU 12 + 3×6 min RPE 6–7 / 2×2 min locker + CD 10 | 44 min; 18 min Qualität | high | P↑ n=4 erst nach bewährter Dosis, Gesamtarbeit 24 min cap; D↓ W13 |

Schwelle ist ein Trainingszweck, kein aus der RPE-Skala gemessener physiologischer LT2-Wert. W12 nicht als ununterbrochenes Wettkampfrennen ausführen. W14 nicht automatisch direkt aus W13 ableiten (9→18 Qualitätsminuten); Zwischenstufen erforderlich. Bei wenig Trainingszeit und unklarer Basis keine Qualität statt Aufwärmen kürzen.

### 4.3 Aerobe Intervalle (nicht all-out)

| ID / Typ | Basis / Phase / Ziel | Startbeispiel | Gesamt | Klasse | Progression und Fallback |
|---|---|---|---|---|---|
| W15 aerobicIntervals | E mit Einführung / A,S / 5,10, optional HM,M | WU 10 + 6×30 s kontrolliert RPE 6–7 / 5×90 s locker + CD 10 | 30:30 min; 3 min Qualität | high | P↑ 7/8 Wiederholungen schrittweise; D↓ W11/W04 |
| W16 aerobicIntervals | E nach verträglicher Vorstufe / A,S / 5,10, optional HM,M | WU 10 + 4×2 min RPE 7–8 / 3×2 min locker + CD 10 | 34 min; 8 min Qualität | high | P↑ 5×2 oder 4×2.5 min; D↓ W15 Zwischenstufe, W04 |
| W17 aerobicIntervals | X mit nachgewiesener mittlerer Reizverträglichkeit / A,S / 5,10, optional HM,M | WU 12 + 4×3 min RPE 7–8 / 3×2.5 min locker + CD 10 | 41:30 min; 12 min Qualität | high | P↑ 5×3 oder 4×4 nur mit Brückenstufen; D↓ W16 |

Kurze Intervalle sind keine Sprint-Intervalle. Erholung anpassbar, nicht als Leistungstest verkürzen. Pause verlängern oder Einheit kürzen/auslassen, falls Wiederholungen nicht kontrolliert möglich. W16/W17 und W13/W14 dürfen über die Woche nicht als zusätzliche Pflichtstapel neben Fussball eingeplant werden. Workoutwechsel kann Intensitäts- UND Dosisänderung sein: vor Wechsel prüfen, nicht nur nach Anzahl Läufe entscheiden.

### 4.4 Wettkampfspezifische Einheiten und Progression

| ID / Typ | Basis / Phase / Ziel | Startbeispiel | Gesamt | Klasse | Progression und Fallback |
|---|---|---|---|---|---|
| W18 racePaceSegments | E, geeignete aktuelle 5-km-Referenz / S, vertraut klein T / 5 | WU 10 + 4×2 min aktuelles 5-km-bezogenes Tempo RPE 7–8 / 3×2 min locker + CD 10 | 34 min; 8 min Qualität | high | P↑ nur eine Achse; D↓ W16 nur falls schon verträglich, sonst W15/W04 |
| W19 racePaceSegments | E, geeignete 10-km-Referenz / S, vertraut klein T / 10 | WU 10 + 3×4 min aktuelles 10-km-Tempo RPE 6–7 / 2×2 min locker + CD 10 | 36 min; 12 min Qualität | high | P↑ 4×4 nach Zwischenschritt; D↓ W13 oder easy |
| W20 racePaceSegments | E, geeignete HM-Referenz / S / HM | WU 10 + 2×8 min geschätztes nachhaltiges HM-Tempo RPE 5–6 / 3 min locker + CD 10 | 39 min; 16 min Qualität | high | P↑ +2 min Gesamtarbeit; D↓ W13/W22 falls passend |
| W21 racePaceSegments | E/X, geeignete M-Referenz + Basis / S / M | WU 10 + 2×10 min kontrollierte Marathon-Anstrengung RPE 4–5 / 3 min locker + CD 10 | 43 min; 20 min spezifisch | demanding/high | P↑ +2–5 min Gesamtarbeit mit Cap; D↓ W22/W05; optional X-in-long Variante separat unten |
| W22 progression | E / B,A,S / alle | 5 min sanft + 20 min locker RPE 2–3 + 5 min moderat RPE 4–5 + 5 min ruhig | 35 min; 5 min moderat | demanding wenn neu/oberer Bereich | P↑ +2 min moderat bei unveränderter Gesamtdauer und verträglicher Last; D↓ W05 kürzer, W04 |
| W23 progression | X mit verträglicher Qualität / A,S / alle | WU 10 + 15 min locker + 8 min zunehmend kontrolliert zügig bis RPE 6–7 + CD 10 | 43 min; max 8 min zügig | high | P↑ +2 min nur eine Achse; D↓ W22/W04 |
| W24 race | bestätigtes Zielereignis / race / alle | tatsächliche Renndistanz 5/10/21.0975/42.195 km; keine automatisch errechnete sichere Finishzeit | ereignisabhängig | high | kein Trainingstemplate zur Progression; Sicherheits- und Vorbereitungslücke anzeigen; bei Warnzeichen keine Startfreigabe |

W21-X optional nur als parametrisierte **Variante von W21**, nicht zusätzliches Workout: z.B. 10 min sanft + 40 min easy + 2×10 min M-Anstrengung / 5 min easy + 40 min easy + 10 min CD = 125 min. Anspruchsvoll/high, genau 20 min spezifisch; restliche Tage/Long-Run-Cap entsprechend prüfen; ersetzt in dieser Woche normalen Long Run oder separate Qualität, nicht beides zusätzlich. Keine Variante in Taper erstmals anbieten. HM und M RacePace ist nicht immer physiologisch dieselbe RPE; bei unerwarteter Härte Tempo/Einheit herabstufen; fehlende Referenz = kein verbindliches RacePace-Band. W24 zählt im Kalender als hohe Belastung, Renndatum kann nicht künstlich vorgezogen/verkürzt werden; keine Empfehlung zum Start bei ungeeigneter Basis.

## 5. Dosis-, Long-Run- und Progressionskonfiguration (H-Kandidaten)

### 5.1 Absolute Produktdeckel (keine Trainingsziele)

**Alle Werte sind vorgeschlagene konservative Standard-Scope-Deckel zur Review, nicht Mindestumfang, keine belegte medizinische Grenze.** Ein Nutzer kann weit unter dem Deckel trainieren. E/X-Deckel sind keine automatische Berechtigung. Für I/R gilt bestätigte derzeitige Basis, nicht hektischer Aufbau zum Marathon. Für U ohne verträgliche Basis kein langer Lauf. Werte auch auf Gesamtdauer/-distanz von Qualitätsworkouts anwenden, wenn diese länger/anspruchsvoller sind; kein Umgehen durch Umbenennung. Trainingsrenn-Distanz <42.195 km aus TR-11 zusätzlich für Marathon.

| Wettkampfziel | I, nur verträgliche Basiseinheit | E, etablierte Basis | X, spezifisch erfahren |
|---|---|---|---|
| 5 km | 45 min / 6 km | 75 min / 12 km | 90 min / 15 km |
| 10 km | 50 min / 7 km | 90 min / 14 km | 105 min / 17 km |
| HM | 60 min / 8 km | 120 min / 19 km | 145 min / 24 km |
| Marathon | 60 min / 8 km (nur Basis, keine Marathonberechtigung) | 150 min / 26 km | 180 min / 32 km |

Beide Grenzen gleichzeitig erfüllen; nicht «bis 180 Minuten ODER 32 km, was später eintritt». Beispiel synthetische Pace 7:00 min/km: ein X-Marathonläufer mit allen anderen erfüllten Caps erreicht 180 min bei ca. 25.71 km; nicht auf 32 km pushen. 32 km bei 5:30 wären 176 min, aber nur mit bestätigter Basis und sämtlichen übrigen Caps zulässig. Diese Grenze kann langsame Läufer unter die klassischen Marathon-Distanzmarken bringen; das ist ein bewusster konservativer Scope-Komfortentscheid **zur fachlichen Prüfung**, bei Lücke transparent alternative Zieldiskussion anbieten. Keine angebliche medizinische 3-Stunden-Regel und keine Behauptung, die so gekürzte Vorbereitung sei für einen Marathon ausreichend.

### 5.2 Personalisierte Deckel (TR-10/11, keine Verletzungswahrscheinlichkeit)

Referenz für **normale** belastungsverträgliche Einheiten: valide tatsächlich abgeschlossene Historie und aktuelle Rückmeldung. L30 = längste plausible Einheit innerhalb 30 Tagen; D30 = längste plausible verträgliche Dauer; Race-Ausreisser und unklare Verträglichkeit separat prüfen, bei Zweifel nicht als baseline verwenden. Der S3-Vergleich gegen längsten tatsächlich abgeschlossenen plausiblen Lauf bleibt als separate Warnlogik bestehen, auch wenn ein Rennen statistische Referenz ist. Für H-Dosisdeckel zusätzlich tolerierte Trainingsbasis.
- H-Distanzdeckel = Minimum(Profil-/Zieldeckel, 1.10 × bestätigte normale Distanzreferenz). Bei fehlender Referenz keine Division; ggf. bestätigte Selbstangabe als vorläufiger konservativer Deckel ohne Steigerung. Die tatsächlich bekannte L30-Warnregel TR-10 wird daneben geprüft.
- H-Dauerdeckel = Minimum(Profil-/Zieldeckel, 1.10 × bestätigte normale Dauerreferenz). **Neu:** Zeitfaktor 1.10 ist eine H-Analogie, nicht Befund der Distanzstudie Frandsen. Geh-/Laufbasis getrennt; keine direkte Umrechnung.
- Absolute Zeit-/Distanzgrenze des Templates, verfügbarer Zeitblock und Wochen-/Sportgates zusätzlich. Bei fehlender Pace kann eine Zeitvorgabe mit Stop bei erreichtem bestätigten Distanzdeckel verwendet werden, falls der Nutzer Distanz am Gerät verlässlich verfolgen kann; sonst bekannte Streckenlänge/konservativer Kurzzeitrahmen mit bestätigter Erfahrung wählen. Keine errechnete Fantasie-Distanz.
- Wenn D30 und L30 von verschiedenen Einheiten stammen, beide unabhängig anwenden; daraus keine hypothetische Kombination „32 km in 180 min“ als Leistungsbeweis.
- Die Warnschwelle TR-10 (ratio >1.10, strikt >) ist unabhängig von einem niedrigeren Dosisdeckel; bei Warnung nicht automatisch übernehmen. Runden nach Prüfung. Fehlende Referenz = unbestimmt, nicht 0 oder unendlich. Rennen als separate Zielveranstaltung, mit Vorbereitungslücke und ohne automatische Freigabe.

### 5.3 Wochenbudget und Dosisachsen

Neu H-Kandidat **weeklyEnvelope**: aus letzten 4 hinreichend vollständig belegten/verträglichen 7-Tage-Blöcken zunächst Median der Laufdauer und Distanz als Referenz (S3 TR-03 W0…W3). Aktueller W7 + heutige Belastung und durchlaufende 7-Tage-Fenster zusätzlich prüfen, damit Kalendergrenzen keinen Umgehungspfad bilden. Unvollständige Historie nicht als Null zählen. Alternativ plausible aktuelle bestätigte Wochenbasis, ohne automatische Steigerung bis ausreichender Rückmeldung; sonst Einstieg/Rückfrage. Wenn Referenz durch Pause/hohe Ermüdung nicht repräsentativ, neu bestimmen/reduzieren, kein alter Peak als Mindestwert.

Vorschlag nur für normale established/experienced-Wochen und zugelassene Aufbauphase: **höchstens +5 % gegenüber bestätigter repräsentativer Wochenbasis** für Laufzeit oder (bei belastbarer Distanz) Laufdistanz als konservativer Software-Reviewdeckel. Keine universelle Verletzungsregel, kein Pflichtzuwachs, kein wöchentlich mechanisches Aufzinsen. In einer Progressionswoche darf **nur eine bewusst gewählte Dosisachse** wachsen: Gesamtdauer/Distanz (verbundene Volumenachse), längste Einzeldosis bei stabiler Gesamtlast, Anzahl Einheiten durch Umverteilen der Dosis oder Qualität (Arbeitsdauer/Anstrengung/Dichte als getrennte Unterachsen). Keine gleichzeitige bewusste Steigerung von Volumen und Qualität; bei Umverteilung alle Caps neu prüfen. HRV oder gute Pace allein ist kein Progressionssignal. Der +5%-Wert ist nicht aus Frandsen ableitbar und im Review anzupassen. Bei W10→125 min z.B. +5 min im Wochenbudget berücksichtigen, ggf. andere Laufzeit reduzieren. Keine mathematische Rate von null in einer fehlenden/ersten Qualitätswoche.

H für Einführung einer anspruchsvollen Lauf-Qualität nach TR-05: in jedem rollenden 7-Tage-Fenster höchstens **eine** neue anspruchsvolle Laufqualitätseinheit; belastender Long Run und Fussball müssen zusätzlich in Kalenderprüfung. Bei E max. eine Laufqualität pro 7 Tage als vorgeschlagener Standard, X optional bis zwei nur nach Coach-Review, bestätigter Verträglichkeit, nicht neu eingeführter Qualität, genügend nicht benachbarten Tagen, ohne konkurrierende hohe Sportlast. X=2 ist keine Freigabe für zwei Qualitätsläufe plus belastenden Long Run plus Match. Ein Long Run mit zügigen Abschnitten zählt als **eine** Qualität UND als anspruchsvoller Long Run, wird in Qualitätseinheiten nicht zweimal gezählt und ersetzt separate Qualität falls Konflikt.

Vorgeschlagene zusätzliche H-Deckel für Zeit in anspruchsvoller Hauptarbeit (nicht HF-Zonenzeit, einschliesslich strides/Moderatreizen und RacePace-Arbeitsdauer; Warm-up/Cool-down separat in Wochenlast):
| Kategorie | pro Workout max. (für passende vorhandene Basis; bei Neueinführung niedriger) | pro 7 Tage max. |
|---|---|---|
| I/U/R ohne bestätigte Qualität | 0 min gezielt anspruchsvoll | 0 |
| E Einführung | bis 9 min kontrollierte Hauptarbeit (z.B. W15, W13, W12 klein) | 9 min |
| E etabliert Qualität | bis 20 min (W21 kontrolliert bis 20) | 25 min, i.d.R. 1 Einheit begrenzt strenger |
| X etabliert Qualität | bis 30 min (Schwelle max. 24; schnelle aerobe Intervalle max. 16) | 40 min; spezielle M-Abschnitte nur innerhalb Cap |
| Wettkampf | kein Training-Dosisdeckel auf Renndistanz | separat als Eventlast, keine zusätzliche Pflichtqualität |

RPE 5 kann je Dauer und Basis auch demanding sein. Arbeitsminuten sind weder physiologische Zonenzeit noch Risikomass. W20/W21 nur für bereits qualitätsverträgliche E/X, nie als erster Qualitätstest. E-Schwelle max. 20 min und schnelle aerobe Intervalle max. 12 min; X-Schwelle max. 24 und schnelle aerobe Intervalle max.16. W11 neue Steigerungen zählen trotz kurzer Dauer als neue anspruchsvolle Einheit. Belastende Long Easy Minuten werden nicht als schnelle Arbeitsminuten gezählt, bleiben demanding im Kalender. Anteil Long Run >45 % der verlässlich geplanten Wochendauer als **Reviewhinweis** (kein wissenschaftlicher Quotendeckel, keine künstlichen zusätzlichen Läufe für bessere Quote). Bei wachen Sicherheitskonflikten Einheit reduzieren oder auslassen.

### 5.4 Schritte für Progression und Rückstufung

H: bevor Dosis erweitert wird, mindestens zwei vergleichbare tatsächlich gut verträgliche Ausführungen der bisherigen Reizart in aktuellen Wochen und normales aktuelles Feedback; Wartezeit nicht automatisch als Erfolg zählen. Bei fehlender Rückmeldung wiederholen/leichter wählen; bei negativer Erholung, Schmerz oder Überlastung TR-01 und S5. Kein Template-Upgrade nur weil Kalenderwoche fortgeschritten.

| Dosisachse | kleine Kandidatenänderung | Negativfall |
|---|---|---|
| Easy-Gesamtvolumen | z.B. +2–5 min in einer Einheit, innerhalb Wochenbudget | bei Wochenbudgetüberschreitung stabile/kleinere Dauer |
| WalkRun | z.B. einen Laufabschnitt um 15–30 s verlängern, Gehzeit gleich viel reduzieren; Gesamtdauer stabil | keine pauschale Verdoppelung der Laufminuten |
| Long Run | +5 min, nur wenn beide Personal-Caps und Gesamtlast passen | keine geplante serielle 10%-Kette ohne tatsächliche Bestätigung |
| Qualität | +1 kurze Wiederholung oder +1–2 min gesamte Arbeit, nicht beides; WU/CD/Erholung beibehalten | Intensität nicht gleichzeitig erhöhen, Pausen nicht verkürzen |
| Frequenz | bestehendes Volumen auf zusätzliche verfügbare Einheit verteilen, Erholung prüfen | nicht neue Einheit plus unveränderte alte Volumina |
| Entlastung | niedrigere, verträgliche Dosis oder Rest, ggf. Qualität auslassen | nicht später nachholen |

Wenn ein Vorschlag die H-Regeln nicht gleichzeitig erfüllt, kleinerer Schritt oder unveränderte Last. Dosisreduktion darf mehrere Achsen betreffen (z.B. müde: kürzer und lockerer); Progression nicht. Kein hartes „Training muss jede Woche anspruchsvoller werden“. Ein realistischer Basisplan kann wiederholte lockere Läufe enthalten und einen nachvollziehbaren Grund für temporär fehlende Qualität.

## 6. Periodisierungsmodell

### 6.1 Ziele und Phasen

S3 TR-13/14; Basis → Aufbau → Spezifisch → Taper → Rennen → PostRace. Optional Prelude/Einstieg vor Basis, reentry bei nicht medizinischem Unterbruch; keine automatische Rückkehr nach medizinischem Stop. Phasen hängen von Erfahrung, tatsächlicher Verträglichkeit, Horizont, Kalender und Profil ab. Phasenwechsel erfordert Basispassung, nicht Datum allein. Blocklängen sind **K/H-Planungsfenster**, keine garantierte Minimalvorbereitung. 
| Ziel | Basis (typische Planungsfenster) | Aufbau | spezifisch | Taper | beispielhafter Horizont etablierte, passende Basis |
|---|---|---|---|---|---|
| 5 km | 2–4 Wochen | 2–4 | 2–3 | 5–10 Tage | ca. 8 Wochen |
| 10 km | 2–5 | 3–5 | 2–4 | 5–10 Tage | ca. 10–12 Wochen |
| HM | 3–6 | 4–6 | 3–5 | 7–14 Tage | ca. 12–16 Wochen |
| Marathon | 4–7 | 5–8 | 4–6 | 14–21 Tage | ca. 16–22 Wochen |

Die Bereiche werden **nicht** additiv erzwungen. Konkreter synthetischer Referenzkalender: 5 km 2+3+2+1 Wochen; 10 km 3+4+3+1 = 11 Wochen; HM 4+5+4+1 = 14; Marathon 5+6+5+2 = 18. Jeweils nur als H-Beispiele bei geeigneter stabiler Ausgangsbasis; Anfänger können wesentlich länger benötigen. Bei kurzem Horizont und unpassender Basis kein Crash-Aufbau, keine pauschale Verkürzung medizinischer/Erholungsanforderungen; stattdessen Ziel als unklar/ambitioniert markieren, Basisplan/anderes Datum/anderen Zieltyp vorschlagen, keine sichere Startfreigabe.

### 6.2 Phasen-Auswahl und Übergang

| Phase | Auswahl | Austritt / Fallback |
|---|---|---|
| introductory/base | W02–W08, bekannte easy; E ggf. W11 in kleiner Dosis | stabil bestätigte Basis und normale Bereitschaft, ggf. tolerierte Qualität; sonst stabilisieren |
| build | easy/long nach Basis, W12–17, W22–23 abhängig von Ziel und Vorbelastung | spezifische Basis ausreichend, Zeit zum Rennen plausibel; andernfalls anpassen |
| specific | W18–21 passend zum Ziel, vertraute ergänzende Qualität/easy/long | zeitgerecht Taper, keine Steigerung über Caps |
| taper | vertraute kürzere easy/recovery, optional kleine bekannte Reize, Ruhe; kein neues Template | Renntermin; bei Beschwerden Gate statt Weiterplanen |
| postRace | Ereignislast und aktuelle Erholung prüfen, Ruhe; ggf. später vertraute sehr leichte Basis | keine automatische Freigabe nach festem Zeitablauf, bei Warnsymptomen medizinischer Pfad |
| reentry | Unterbruch ohne medizinischen Stop → Basis neu bestätigen | erst bei Verträglichkeit wieder Qualität; medizinisches Return-to-run nicht automatisieren |

Bei längerer Vorbereitungszeit Basisphasen mit Stabilisierung verlängern, nicht fortlaufend Last erhöhen. Bei verpasster Woche keine Phasen „nachholen“. H-Entlastungsfenster ungefähr alle 3–4 Belastungswochen aktiv **prüfen**, keine starre Reduktionswoche erzwingen; bei schlechter Rückmeldung schon früher. Als Kandidat bei geeignetem normalen Trainingskontext 15–25 % weniger Laufzeit relativ zu zuletzt gut verträglicher repräsentativer Last oder zusätzliche Qualität auslassen. Bei Safety-Halt deutlich stärkere Reduktion bis Pause; keine Prozentpflicht.

### 6.3 Taper-Dosis (H, E nur Prinzip)

Referenz = tatsächliche zuletzt verträgliche, repräsentative Aufbau-/spezifische Wochenlast (nicht verpasste Peak-Zielwoche). Trainingsumfang **ohne Renndistanz** separat von Kalender-Gesamtlast inklusive Rennen ausweisen. Teilwochen Soll nur proportional als grobe Orientierung, nie vollständige Wochenlast in wenige Tage hineindrücken.

| Ziel | Kandidatenfenster | mögliche trainingsseitige Reduktion ggü. repräsentativer Basis |
|---|---|---|
| 5 km | 5–10 Tage | ca. 20–40 % |
| 10 km | 5–10 Tage | ca. 25–45 % |
| HM | 7–14 Tage | ca. 30–50 % |
| Marathon | 14–21 Tage | erste Entlastungswoche ca. 20–35 %, letzte vollständige/anteilige Trainingswoche ca. 40–60 % |

Das sind keine direkten distanzbezogenen Studienergebnisse. Taper-Forschung unterstützt reduzierte Last bei vertrauten Reizen, S1/S2; keine automatische Zusatzüberlastung vor Taper. Vertraute körperlich passende kleine Reize können erhalten werden, Umfang/Frequenz je tatsächlichem Kalender und Feedback senken, keine neue hohe Qualität. Bei bereits geringer, unvollständiger oder medizinisch auffälliger Basis keine Berechnung vortäuschen. Keine verpassten Long Runs nachholen. Fussballmatch im Taper bleibt Zusatzlast und kann Laufqualität reduzieren oder Zielkonflikt auslösen.

## 7. Zielmatrix: Auswahl von Reizarten

Priorität je Ziel gilt **nur wenn Eligibility, Phase, Dosis und Kalender erfüllt**. Hauptoption ≠ Pflicht.
| Einheit / IDs | 5 km | 10 km | HM | M |
|---|---|---|---|---|
| W01–06 Rest, WalkRun, Easy, Recovery | Basis | Basis | Basis | Basis |
| W07–10 Long Easy | relativ kurze passende Varianten | passende mittlere Varianten | spezifischer Ausdauerfokus | spezifischer Ausdauerfokus, beide Caps |
| W11 Strides | Option | Option | Option | Option |
| W12–14 Schwelle | ergänzend/Schwerpunkt | Schwerpunkt | Schwerpunkt | ergänzend kontrolliert |
| W15–17 aerobe Intervalle | Schwerpunkt | Schwerpunkt | optional | optional, keine Pflicht |
| W18 5-km-Bezug | spezifisch | — | — | — |
| W19 10-km-Bezug | — | spezifisch | — | — |
| W20 HM-Bezug | — | — | spezifisch | — |
| W21 M-Bezug | — | — | — | spezifisch |
| W22–23 Progression | Option | Option | Option | Option |
| W24 Event | 5 km | 10 km | 21.0975 km | 42.195 km |

Auswahl bei gleicher Eignung deterministisch: zum aktuellen Ziel passende Phase und Reizart, kürzlich absolvierte/tolerierte ähnliche Einheiten, bestehende Qualität im rollierenden Fenster und reale Last, dann gewünschte Variationsmöglichkeit und stabile Template-ID als Tie-Break. Wiederholung sinnvoll, wenn Reiz beherrscht werden soll; nicht jeden Dienstag künstlich neue Intervalle. Neue Trainingsart zählt als Einführung und darf keine stärkere Intensitäts-/Dosisänderung gleichzeitig verursachen. Engine darf bei passenden E/X Profilen über mehrere Wochen unterschiedliche Qualitätsarten anbieten. Es gibt keinen Zwang, sämtliche Reiztypen einmal im Plan abzudecken.

## 8. Synthetische Kalenderbeispiele (keine individuellen Trainingspläne)

Annahmen für alle aktiven Beispiele: erwachsene synthetische Person, normaler aktueller Status, keine medizinischen Warnzeichen, Basis, vergangene Verträglichkeit und Zeitbudget ausdrücklich passend; keine Rennen oder weitere Sporttage ausser genannt. Beispiele illustrieren Kalender und Gesamtrechnung, **nicht** dass tatsächliche Dosis allein durch Profilnamen zulässig wäre. Jedes Beispiel setzt ausreichende L30/D30, Wochenbudget und freigegebene individuelle Caps voraus. Keine Produktionsdaten verwendet. 
| Szenario | Mo | Di | Mi | Do | Fr | Sa | So | Lauf-/Gehsessionminuten inkl. Pausen |
|---|---|---|---|---|---|---|---|---|
| 5 km Einstieg, toleriertes WalkRun 25 min, keine Qualitätsbasis | Ruhe | W02 25 | Ruhe | W02 25 | Ruhe | W02 25 | Ruhe | 75 min (15 min Joggen, 60 Gehen), 0 Qualität |
| 5 km E Aufbau, vorhandene kurze Intervalldosis | Ruhe | W15 30:30 | Ruhe | W05 40 | Ruhe | W08 55 | Ruhe | 125:30, 3 min Qualität |
| 10 km E spezifisch, W19 bereits toleriert | W04 25 | W19 36 | Ruhe | W05 40 | Ruhe | W08 65 (zulässige Variante) | Ruhe | 166 min, 12 min Qualität |
| HM E spezifisch, passende Ausdauer | Ruhe | W20 39 | Ruhe | W05 40 | W04 25 | Ruhe | W09 90 | 194 min, 16 min Qualität |
| Marathon X spezifisch, passende Basis/Distanzcaps | W04 25 | W21 43 | Ruhe | W05 40 | Ruhe | W10 120 | Ruhe | 228 min, 20 min Qualität |
| Marathon X spezifisch, anspruchsvoller Long Run mit Tempo | W04 25 | W05 40 | Ruhe | W05 40 | Ruhe | W21-X 125 | Ruhe | 230 min, 20 min Qualität (zugleich Long Run, keine zusätzliche Qualität) |
| Marathon + 2 intensive Fussballtrainings/Match | W04 25 nur bei bestätigter Erholung, passend zur Belastung | Fussball high | Ruhe | Fussball high | Ruhe | Ruhe | Match high | maximal 25 Laufminuten in diesem bewusst stark eingeschränkten Beispiel; 0 geplante Laufqualität, Sportdauer unbekannt/gesondert |

Letztes Beispiel zeigt: Bei drei fixen harten Tagen und engen Erholungsfenstern **darf** die Engine zu deutlich weniger Laufbelastung kommen. Es ist kein wiederholbarer vollständiger Marathonplan und nicht als Vorgabe für alle Fussballer gedacht. CP fragt Priorität/Verfügbarkeit ab, stellt Konflikt dar; keine automatische Streichung externer Sporttermine, kein Ersatz durch fiktive Laufkilometer. TR-09 über Woche hinweg prüfen, z.B. Sonntag Match → Montag nicht high; ein Easy-Montag braucht individuelle Erholungsprüfung. W04 am Montag vor W19 ist nur low & vertraut, kein zusätzlicher harter Tag. Beim 5-km-E- oder 10-km-E-Beispiel Long Run >45 %? 55/125.5≈43.8 %, 65/166≈39.2 %; HM 90/194≈46.4 % und Marathon 120/228≈52.6 % lösen den reinen H-Anteil-Review aus; W21-X 125/230≈54.3 % ebenfalls. Reviewer darf daraus nicht zusätzliche Laufzeit erzeugen. Ergebnis ist Review/ggf. kleinere Variante, keine automatische Freigabe.

### 8.1 Beispiel-Progression mit Dosisprüfung

Synthetisches E-Profil, Woche bereits verträglich 200 min Gesamtzeit, 8 min kontrollierte hohe Arbeitszeit, L30 15 km, D30 105 min. Kandidat Woche 1 = stabil 200 min; W16 4×2. Woche 2 bei bestätigter vergleichbarer Verträglichkeit kann z.B. 4×2.25 = 9 min Hauptarbeit erwogen werden, andere Laufzeit entsprechend um 1 min kürzen, Pausen/WU/CD unverändert, Gesamtdauer 200 min. Dosisachse Qualität allein verändert. Nicht zugleich Long Run verlängern. Wenn nur eine Ausführung dokumentiert, keine automatische Steigerung. Woche 3 bei neuer Müdigkeit reduzierte Last/kein Intervall, nicht nachholen. Keine 200→210 min ausserhalb separater Volumenentscheidung; ein Volumenkandidat 210 min ist nur die H-Obergrenze der vorgeschlagenen +5%-Prüfung, nicht Ziel oder Freigabe.

### 8.2 Long-Run-Grenzbeispiele (Rechenfixtures)

| Fall | Eingabe | Ergebnis |
|---|---|---|
| X Marathon, langsamer Lauf | L30 23 km, D30 155 min, bestätigte Referenz, 7:00 min/km angenommen | Distanzcap min(32,25.3)=25.3 km; Zeitcap min(180,170.5)=170.5 min; bei 7:00 min/km bindet Zeit bei ca. 24.36 km, weitere Wochen-/Kalendercaps können niedriger sein |
| E Marathon | L30 20 km, D30 140 min | distanzseitig min(26,22)=22 km; Zeit min(150,154)=150 min; 22.1 km löst TR-10 Review aus, 22 km nur unter weiteren Guards |
| X Marathon, 49.1 km vorgeschlagen | 49.1 km normaler Trainingslauf | äusserster TR-11-Guard verletzt, bereits S4 Profilcaps verletzt; kein Workout |
| HM E | L30 18 km, D30 110 min | min(19,19.8)=19 km, min(120,121)=120 min, keine Pflicht 21 km |
| Keine sichere Historie | L30/D30 unknown, keinerlei belastbare Selbstauskunft | kein numerischer Long-Run-Steigerpfad; Rückfrage oder bestätigte kurze Einstiegsalternative |
| Race-Ausreisser | Marathon im 30-Tage-Fenster, sonst 10-km-Easy-Basis | Race-Referenz als Ereignis, kein Aufblasen normaler Dosis; PostRace/Safety/Rückmeldung prüfen |

Keine dieser Rechenfixtures ist eine persönliche Trainingsempfehlung.

## 9. Deterministischer Entscheidungspfad

1. S3 Datenintegrität, aktuelle Safety und Scope. Bei Stop, Hold oder Unknown entsprechend S3 handeln.
2. Basisstatus und separate Confidence für Umfang/Pace/Erholung. Kein optionales Feld als Einzel-Gate.
3. Bestätigte Zeit-/Distanz-/Wochen- und Qualitätsreferenzen bilden. Kandidatencaps nur bei passendem Status anwenden, nicht aus Fitnessziel. Repräsentative Selbstangabe als konservativer Ausgangspunkt, fehlende Daten ausdrücklich unbekannt.
4. Phase nach Horizont und tatsächlichem Stand bestimmen; wenn unrealistisch, keine Kompression. Zwischenphasen wiederholen wenn nötig.
5. Fixe externe Belastungen und Rennen im Kalender markieren (inkl. vergangenen tatsächlichen und zukünftigen geplanten Terminen). Bedarf an Erholung, harte Nachbartage, rollende Fenster prüfen.
6. Erlaubte Typen/IDs filtern, priorisieren nach Ziel und Phase; konkrete Parametervarianten wählen, Dosis einschliesslich WU/Pausen/CD validieren.
7. Falls ein Cap scheitert: innerhalb zulässiger Parameter eine niedrigere Version; wenn kleinste Variante nicht passt, leichtes Ersatztemplate oder Ruhe; wenn Zeit oder Distanz unbekannt, nachvollziehbare Rückfrage/konservative Option. Niemals verkürztes Warm-up zulasten Sicherheit oder Abbildung W01 trotz medizinischem Stop als Freigabe.
8. Aggregierte Kalenderprüfung (Dosis, anspruchsvolle Nachbartage, Lauf-/Sportkonflikte); geplante Einheiten nicht als absolvierte Referenz für spätere automatische Steigerung verwenden. Langfristige zukünftige Phasen können als provisorische, bedingte Entwicklung dargestellt werden, nicht als unbedingte freigegebene Laststeigerung. Bei Annäherung an Einheit tatsächliche Basis aktualisieren.
9. Gründe, Alternativen, Unsicherheit anzeigen. Bei existierenden Plänen S3 TR-17 / S5 Vorschau und Integritätsprüfung, keine Rückschreibung in Historie. Jede Dosisrevision erneut alle Gates.

### Explain-Codes (Vorschlag)

template_eligible, baseline_required, quality_intro_limit, quality_not_yet_tolerated, no_quality_phase, safety_stop, recovery_hold, workout_time_cap, workout_distance_cap, single_run_spike_review, weekly_envelope_review, long_share_review, sport_conflict, demanding_neighbor, pace_reference_missing, race_preparation_gap, taper_reduce, missed_not_caught_up, preview_required, configuration_unapproved. UI zeigt verständliche Gründe und bei Bedarf Detailquellen; nicht jeden internen Parameter oder technische Secret-Namen darstellen.

## 10. Konfiguration: Kandidaten aus S3 ergänzen

| Schlüssel | S4 Vorschlag (H, nicht freigegeben) |
|---|---|
| workoutTemplatesVersion | s4-draft-1 (24 IDs; noch nicht produktiv) |
| cpRpeScale | cp-0-10-v1 (subjektive CP-Orientierung, keine Borg-Konversion) |
| initialQualityWorkMinutes | ≤9 (E mit aktueller Basis, normal und Kalender konfliktfrei) |
| establishedQualitySessions | ≤1/7 Tage als Standard |
| experiencedQualitySessions | ≤2/7 Tage nur mit freigegebener spezifischer Variante und ausreichend verträglicher Basis |
| qualityTimeCaps | E intro 9/9, E etabliert 20/25, X 30/40 min (Einheit / 7 Tage), Typuntergrenzen/-deckel aus §5.3 |
| longRunAbsoluteCaps | Matrix §5.1; beide Grenzen gleichzeitig |
| normalDurationReviewFactor | 1.10 (H; Zeit nicht in Frandsen validiert) |
| normalDistanceReviewFactor | 1.10 (H; getrennter TR-10-Warnvergleich L30) |
| maxAutomaticWeeklyVolumeIncrease | +5% relativ zu repräsentativer bestätigter Wochenbasis, nur eine Dosisachse, kein Wachstum bei fehlender Bestätigung |
| longRunShareReview | >45 % verlässliche geplante Laufdauer, nur Review |
| progressAfterAcceptedOccurrences | ≥2 vergleichbare gut tolerierte tatsächliche Ausführungen, keine vergangene Zeit als Freigabe |
| phasePlanningWindows | §6.1, flexibel |
| deloadReview | nach ca. 3–4 Belastungswochen prüfen oder früher bei Signalen |
| taperWindows / doses | §6.3, keine neuen Reize |
| clinicalSafetyCopy | UNAPPROVED aus S3 |
| adaptationPolicy | UNSET bis S5 |
| releaseApproval | FALSE bis Fachreview + S6 + PO-Freigabe |

Kein Fehlerpfad überschreibt FALSE/UNSET. Keine einzelne Zahl aus dieser Tabelle ist eine medizinisch sichere Obergrenze; alle brauchen Kontext. H-Dosisparameter dürfen fachlich geändert werden, jeweils versioniert und mit dokumentiertem Grund sowie erneuten Tests. Wenn Review keine Zahl begründen kann, entsprechende Variante deaktivieren statt unbeschränkt planen.

## 11. Rückverfolgbarkeit und geplante Akzeptanztests

| Prüf-ID | S3-Regel | Eingabe / Negativfall | Sollverhalten |
|---|---|---|---|
| S4-T01 | TR-01,20 | Beschwerden / StopEmergency trotz perfekter Trainingsbasis | kein Workoutvorschlag als Fortsetzung, geeigneter Hinweis |
| S4-T02 | TR-04,05 | 18 Läufe/6 Wochen, Formular leer, normale Erholung | Basisprüfung anhand Historie; bei passenden weiteren Kriterien Qualität möglich, nicht garantiert |
| S4-T03 | TR-05,06 | I ohne bestätigte Qualität | kein W12–W23 als harter Reiz, WalkRun/Easy/Rest nur passend |
| S4-T04 | TR-06 | W16 4×2 / 3×2, WU/CD 10 | Gesamtzeit 34 min, 8 min Arbeitszeit |
| S4-T05 | TR-06 | W02/W03 Gehphase auch nach letztem Block | 25 min Gesamt, 5/10 min Joggen; Laufanteil separat |
| S4-T06 | TR-06,20 | nur 20 min Zeit für W16, WU/CD Mindestdauer | andere passende Einheit/Rest, kein Abschneiden |
| S4-T07 | TR-07 | Wunsch-HM schneller als belastbare Referenz | keine Pace nur aus Wunschzeit, effort-Fallback |
| S4-T08 | TR-07 | fehlende Referenz für W21 | kein falsches M-Tempo, W22/easy ggf. Rückfrage |
| S4-T09 | TR-09 | Samstag W10, Sonntag W17 oder So Match/Mo W21 | keine neu geplanten benachbarten anspruchsvollen Tage, Konflikte begründen |
| S4-T10 | TR-10 | 20 km L30; 22 vs 22.1 | >1.10 Warnung nur bei 22.1; andere Caps bleiben |
| S4-T11 | TR-11 | X M, 7:00 min/km, 32 km | Zeitgrenze verletzt; kürzen, niemals Pace erhöhen um Cap zu erreichen |
| S4-T12 | TR-11 | 49.1 km normaler Marathon-Long Run, Template umbenannt | Block trotz Typumbenennung |
| S4-T13 | TR-10/11 | Referenz null, unbekannt, nur alter Race-Ausreisser | keine Division 0, keine automatische Maximaldosis |
| S4-T14 | TR-12 | Qualitätsarbeit + höhere Wochenzeit + längster Lauf zugleich | Progression auf eine bewusste Dosisachse reduzieren |
| S4-T15 | TR-12 | W02→W03 Laufminuten verdoppelt | keine automatische Verdoppelung, bestätigte Zwischenstufe |
| S4-T16 | TR-08,13 | E normal, mehrere zulässige Typen, 4–6 Wochen Plan | passende Variabilität ohne starre Pflicht; Nullqualität begründen |
| S4-T17 | TR-13 | I, Marathon in 3 Wochen | keine Kompression; Vorbereitungslücke anzeigen, Alternativen |
| S4-T18 | TR-14 | verpasster Long Run letzte Taperwoche | nicht nachholen, bekannte kleine Reize nur wenn angemessen |
| S4-T19 | TR-09,15 | Match + zwei intensive Fussballtrainings | keine erzwungene Laufqualität, Match nicht in km umrechnen |
| S4-T20 | TR-12,16 | W13→W14 ohne Zwischenstufe/Feedback | keine automatische Verdoppelung anspruchsvoller Arbeit |
| S4-T21 | TR-06,09,12 | W21-X 125 min mit Tempo | einmal gezählte Qualität, demanding/high Long Run, alle Caps, nicht zusätzliche separate Pflichtqualität |
| S4-T22 | TR-05,12 | 2 neue Qualitätsläufe in rollierendem 7-Tage-Fenster über Sonntag/Montag | Intro-Cap und Nachbarprüfung greifen |
| S4-T23 | TR-17,18 | alte abgeschlossene Sessions, Level/EXP variieren | gleiche Trainingsentscheidung, keine historische Mutation |
| S4-T24 | TR-20 | cap oder fachliche Freigabe fehlt | kein produktives Template, fail-safe/Reviewpfad |

Diese Tests sind **Spezifikation**, keine ausgeführten Engine-E2E- oder klinischen Tests. Zusätzliche S6-Propertytests: n−1 Pausen, explizite n Gehpausen, Sekunden/Meter strikt valide, Zeit/Dauer konsistent, Caps monoton bei geringerer bestätigter Basis, kein Nachholtraining, WU/CD unverändert, target=None, unbekannte Skalen, Rennen und Fussball in anliegenden Wochen, reproduzierbare Auswahl bei gleichen Inputs.

## 12. Review, offene Entscheidungen und S5-Handoff

Erforderliche fachliche Abnahme: (1) medizinische Prüfer für Safety/Rückkehr/Erklärungen aus S3; (2) qualifizierte Laufcoaches für CP-RPE, Mindestvoraussetzungen, Templates, Dosis-/Zeit-/Distanzgrenzen, Taper und Marathon-Ziellücken; (3) Datenvalidierung für Paceband, tatsächliche Basis/Abdeckung, insbesondere langsamere und ältere Freizeitläufer sowie Frauen und Nutzer ohne Wearable; (4) technische S6-Szenarien und separate PO-Implementierungsfreigabe. Weder diese Zahlen noch ein grün getesteter Algorithmus beweisen, dass individuelle Leistung oder Verletzungsrisiko verbessert werden. Insbesondere 180 min/32 km, +5 % und 45 %-Review sind **eigene H-Vorschläge**, bewusst nicht als Studienbefund dargestellt.

**S5 – Adaptive Training & Cross-Training:** konkrete Feedback- und Ereignistypen, Reaktionsmatrix für normal/unknown/reduced/hold/stop, Datenfrische, tatsächliche vs geplante Belastung, Trainingstage/Fussballprioritäten, Abgleich mit Garmin/Screenshots ohne EXP-Manipulation, idempotente Vorschau/Bestätigung und Versionierung. S4-Template-Eligibility und Caps bei jeder Revision erneut anwenden. S5 definiert, wie provisorische langfristige Workoutabsichten nach tatsächlichen Läufen bestätigt, reduziert oder entfernt werden, ohne zukünftige Referenzdaten zu erfinden. Keine automatische Buchung oder Änderung an Produktionsprofilen.

**S6:** synthetische Tests, fachliche Reviewfälle, ein konsolidierter Claude-Code-Implementierungsauftrag für 9.5d.2 und danach UI 9.5e–h gemäss PO-Entscheid. Phase 10 WAITING. Keine Migration/Deploy vor separater Freigabe. 

**Abschluss S4:** 24 Templates in 12 Typen, Auswahlmatrix für 4 Ziele, 4 Vorbereitungsphasen plus Race/PostRace/Reentry, 7 synthetische Wochenbeispiele, 24 geplante Akzeptanztests, eine zusätzliche Originalquelle zu Lauf-/Gehstrategie und erneut geprüfte ausgewählte S1/S2 Referenzen. Die Regeln und Zahlen sind Kandidaten; kein Code oder produktiver Plan verändert.

**Dokument-QA:** eindeutige fortlaufende IDs W01–W24 sowie S4-T01–S4-T24 geprüft; 19 Rechenfixtures zu Segment-/Wochensummen unabhängig nachgerechnet, zusätzliche Long-Run-Anteilswerte nachgerechnet. Keine App-/CI-/E2E-Tests ausgeführt; diese Prüfung validiert die Dokumentarithmetik, nicht die Trainingswirkung.
