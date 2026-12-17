# Coach Peki Scientific Training Framework 1.0
## Phase S2 – Vertiefte wissenschaftliche Recherche und Konsequenzen für die Trainingsengine

**Stand:** 16.12.2026 (Europe/Zurich) · **Status:** Forschungsbericht, keine Implementierungs- oder Deploymentfreigabe.

**Grundlage:** S1-Quellenaudit des Draft-PR [#69](https://github.com/nikuristic1996-ctrl/mylvl/pull/69), Stand 63bacb453f24ce52dea18c86873b541e6ef272a7, Engine 1.1.0 / Wissensbasis 1.2.0. S1 identifizierte 25 Bestandsquellen und drei weitere Dokumentationsquellen. S2 ist eine Ergänzung, keine zweite unabhängige Metaanalyse. Der S1-Bericht wurde als Arbeitsgrundlage gelesen; der Repository-Stand wurde in S2 nicht erneut live verifiziert. Keine Änderungen am Repository, an Produktivdaten, Datenbank, Secrets, Plänen, Merge oder Deployment.

## 1. Management Summary

Die bisherige Coach-Peki-Planung hat nicht nur ein Intensitätsproblem. Sie vermischt fehlende Daten mit fehlender Trainingsfähigkeit und steuert die Einheiten ohne ausreichende Berücksichtigung des Trainingsreizes, der zeitlichen Verteilung, der tatsächlich absolvierten Belastung und der Erholung. Das Ziel der neuen Engine ist daher nicht, einfach mehr intensive Läufe einzubauen, sondern passende Reize sicherheitsorientiert auszuwählen.

1. **Laufen und intensive Reize:** Die Interventionen bei Freizeitläufern und Übersichten unterstützen die Kombination aus kontinuierlichem und intervallartigem Training, insbesondere für Leistungsziele. Kleine Studien liefern aber nicht immer Verbesserungen der Wettkampfzeit. Es gibt keine Pflicht für Intervalle bei jedem Nutzer oder in jeder Woche.
2. **Intensitätsverteilung:** Lockeres Training dominiert in vielen erfolgreichen Modellen. Pyramidal und polarisiert sind beide plausibel. Eine 2026 veröffentlichte kleine Marathon-RCT mit Freizeitläufern zeigt keinen signifikanten Unterschied im Wettkampfergebnis zwischen beiden Modellen. Keine starre 80/20-Quote oder erzwungene Zahl harter Tage.
3. **Schwellentraining:** Kontrollierte Intensität, passende Wiederholungen und individuelle Reaktion sind sinnvoll. Laktatgesteuerte Eliteprogramme sind keine Vorlage für ungetestete Freizeitläufer. Schwellenbereiche bleiben Schätzungen, wenn die physiologischen Messungen fehlen.
4. **Long Runs:** Distanz, Dauer, Wochenbelastung, Erholung und Ziel gemeinsam betrachten. Mehr Trainingsumfang und längere Läufe sind bei HM/Marathon mit schnellerer Leistung assoziiert, aber nicht als Mindestdosis oder sicherer Grenzwert bewiesen. Kein 49-km-Trainingslauf im normalen Marathonmodus, kein Zwang zur Wiederholung einer alten Bestdistanz.
5. **Belastungssteigerung:** Die klassische 10%-Regel pro Woche wird durch eine RCT nicht als Verletzungsprävention bestätigt; die grosse Garmin-Kohorte aus S1 weist auf einzelne Distanzsprünge gegenüber dem längsten Lauf der letzten 30 Tage hin. Das sind verschiedene Expositionen. Keine sichere Prozentformel.
6. **Fussball:** Match, intensives Training und andere mechanische/neuromuskuläre Last sind Bestandteil derselben Erholungsplanung, jedoch keine Laufkilometer. Keine belastbare Studie gefunden, die eine spezifische Marathon-plus-Fussball-Wochenstruktur kausal optimiert.
7. **Regeneration:** Subjektive Rückmeldung ist ein relevanter eigener Kanal, nicht durch Garmin-Metriken zu überschreiben. Schmerz, erhebliche Müdigkeit und Warnsymptome haben Vorrang vor Zielzeit, Planfortschritt, EXP und Spielmotivation.
8. **Planaktualisierung:** Neue Erkenntnisse in zukünftige offene Einheiten übernehmen, aber nur nach Vorschau/Bestätigung; kein Überschreiben der Historie. Details sind Produktanforderungen aus S1, nicht Studienergebnisse.

## 2. Methode und Bewertung

Gezielte, narrative Evidenzrecherche über Websuche in PubMed/PMC, Originaljournalen (Wiley, Springer, SAGE, BMJ, Frontiers u.a.) anhand von Kombinationen aus recreational runners, 5 km, 10 km, half marathon, marathon, HIIT, threshold, intensity distribution, periodization, taper, long run, load progression, injury, detraining, recovery, soccer/football und session RPE. Zusätzlich wurden relevante S1-Nachweise zur Einordnung herangezogen. Keine formale systematische Suche aller Datenbanken, keine PRISMA-Studie, kein unabhängiges doppeltes Screening und kein eigenes GRADE-Verfahren. Nicht alle Treffer sind frei vollständig zugänglich. Die nachstehenden 24 Publikationen plus eine klinische Sicherheitsreferenz wurden als zusätzliche Schwerpunkttitel ausgewählt, nicht als 25 unabhängige Datensätze. Einzelstudien können in Reviews aus S1/S2 enthalten sein; Mehrfachpublikationen desselben Projekts (Run Clever) nicht als unabhängige Evidenz zählen. Alle quantitativen Angaben sind aus dem jeweiligen Original/Originalabstract paraphrasiert, keine Volltextkopien.

**Zugriff:** A = Originalabstract / Verlagsabstract; V = zugängliche relevante Volltextabschnitte (nicht zwingend gesamter Artikel oder Supplement); G = offizielle Leitlinie/Screeningdokument. Wo Volltextabruf technisch scheiterte, wird nur A angegeben. 
**Typen:** E = empirische Evidenz (RCT, kontrollierte Studie, Beobachtung oder systematische Synthese, jeweils als solche bezeichnet); K = Coaching-Praxis/Expertenkonsens oder plausible Anwendung; H = vorgeschlagene Produktheuristik/Guardrail, separat zu validieren. K und H sind nicht gleichbedeutend mit einem belegten Trainingseffekt.
**Übertragbarkeit:** direkt = erwachsene Freizeit-/Hobbyläufer mit relevantem Outcome; teilweise = verwandte Population/Surrogat oder andere Distanz; indirekt = Elite, andere Sportarten, klinische Spezialpopulation. Qualitative Vertrauenbewertung (moderat, begrenzt), keine formale Evidenzgraduierung. Nichtsignifikanz bedeutet keine bewiesene Gleichwertigkeit. Leistungs- und Verletzungsendpunkte werden getrennt bewertet.

## 3. Quellenregister S2 (24 Publikationen + 1 Sicherheitsreferenz)

### A. Intervalle, Schwelle und 5-/10-km-Leistung

#### S2-01 – Gliemann et al. (2015)
*10-20-30 training increases performance and lowers blood pressure and VEGF in runners.* Scandinavian Journal of Medicine & Science in Sports. [DOI 10.1111/sms.12356](https://doi.org/10.1111/sms.12356) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/25439558/). **A · kontrollierte Intervention · direkte Übertragbarkeit.**
- Population/Design: 160 Freizeitläufer; 132 Interventions- und 28 Kontrollteilnehmende. Acht Wochen, zwei der drei Wochenläufe durch das Intervallformat ersetzt.
- Ergebnis: 5-km-Zeit der Interventionsgruppe im Mittel um 38 Sekunden verbessert; VO₂max im kleinen Labor-Subsample verbessert. Kontrollgruppe ohne entsprechende Änderung.
- Grenzen: ungleiche Gruppen, kurze Dauer, Labor-Subgruppe nur 18; keine Prüfung einer sicheren oder optimalen Dosis für Anfänger, Marathon oder Fussballer. 
- E: Wiederholte Tempowechsel können 5-km-Leistung verbessern. K: abwechslungsreiche, kontrollierte Intervalle. H: Templates für kurze Intervalle anbieten, aber nicht die Versuchsdosis oder Maximalsprints automatisch anwenden.

#### S2-02 – Silva et al. (2017)
*Effects of a 4-week high-intensity interval training on pacing during 5-km running trial.* Brazilian Journal of Medical and Biological Research. [DOI 10.1590/1414-431X20176335](https://doi.org/10.1590/1414-431X20176335) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/29069224/). **A · RCT · direkt.**
- 16 männliche Freizeit-Langstreckenläufer, je acht; vier Wochen mit zwei HIIT-Einheiten pro Woche vs bisherigem Training.
- Laufökonomie und maximale Laufbandgeschwindigkeit verbesserten sich in der HIIT-Gruppe (ca. 7 % bzw. 5 %); keine nachgewiesene Verbesserung der 5-km-Gesamtzeit, Pacingstrategie oder Anstrengung gegenüber Kontrolle.
- Grenzen: sehr kleine Stichprobe, nur Männer, kurzer Zeitraum; Surrogat ist nicht Wettkampfleistung.
- E: physiologische Adaptation möglich, Wettkampfgewinn nicht garantiert. H: keine versprochene Zeitverbesserung pro Einheit oder Trainingsblock; Leistung und subjektive Reaktion getrennt messen.

#### S2-03 – Denham, Feros & O'Brien (2015)
*Four Weeks of Sprint Interval Training Improves 5-km Run Performance.* Journal of Strength and Conditioning Research. [DOI 10.1519/JSC.0000000000000862](https://doi.org/10.1519/JSC.0000000000000862) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/25647646/). **A · kontrollierte Zuteilung · teilweise.**
- 30 gesunde untrainierte junge Männer (18–25 Jahre); 20 Intervention, 10 Kontrolle; vier Wochen Sprintintervalltraining.
- 5-km-Zeit verbesserte sich gegenüber Kontrolle um 4.5 %, relative VO₂max ebenfalls um etwa 4.5 %.
- Grenzen: kleine, enge Population; kein Nachweis langfristiger Verträglichkeit oder Verletzungsfreiheit, keine Marathon- oder Fussballstudie.
- E: kurze intensive Reize haben Potenzial. H: kein All-out-Sprint als Standard oder Einstieg allein auf Basis dieses Versuchs.

#### S2-04 – García-Pinillos et al. (2017; online 2016)
*How does high-intensity intermittent training affect recreational endurance runners? Acute and chronic adaptations: A systematic review.* Journal of Sport and Health Science. [DOI 10.1016/j.jshs.2016.08.010](https://doi.org/10.1016/j.jshs.2016.08.010) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/30356547/). **A · systematischer Review · direkt.**
- 23 Studien: 15 akute/Querschnittsuntersuchungen, acht Interventionen über vier bis zehn Wochen, meist kombiniert mit kontinuierlichem Training; Interventionen mit zwei bis vier HIIT-Einheiten pro Woche.
- Befunde: Verbesserung von Ausdauerleistungsmarkern, Laufökonomie und muskulären/metabolischen Anpassungen in mehreren Interventionen.
- Grenzen: kurze, heterogene Studien, ältere Suchperiode, keine verlässliche individuelle Dosis-Wirkungs-Kurve und kein direkter Sicherheitsnachweis einer Frequenz.
- E: Kombination kontinuierlich + Intervalle ist begründet. H: anfänglich niedrig dosierte Qualität bei geeigneten Personen; Studienfrequenz nicht als Standardvorgabe übernehmen. Überlappung mit Intervall-Metaanalyse S1 prüfen.

#### S2-05 – Muñoz et al. (2014)
*Does polarized training improve performance in recreational runners?* International Journal of Sports Physiology and Performance. [DOI 10.1123/ijspp.2012-0350](https://doi.org/10.1123/ijspp.2012-0350) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/23752040/). **A · RCT · direkt.**
- 30 Ausdauerläufer; zehn Wochen, POL vs zwischen physiologischen Schwellen fokussierter Verteilung, Herzfrequenzzonen nach Belastungstest. Ausgangszeiten um 39 Minuten für 10 km.
- Beide Gruppen schneller (5.0 % vs 3.6 %); zwischen den randomisierten Gruppen kein signifikanter Vorteil. Eine Auswertung nach tatsächlich realisierter Verteilung begünstigte POL, ist aber nachgeordnet.
- Grenzen: sportliche Freizeitläufer, kleine Stichprobe, Subgruppenanalyse, keine Aussage zur optimalen Quote bei langsameren Läufern.
- E: unterschiedliche Verteilungen können wirken. K: lockere Mehrheit bevorzugen und moderates Training gezielt nutzen. H: kein harter Mindestanteil an Zone 3.

#### S2-06 – Festa et al. (2020; Band 2019)
*Effects of Different Training Intensity Distribution in Recreational Runners.* Frontiers in Sports and Active Living. [DOI 10.3389/fspor.2019.00070](https://doi.org/10.3389/fspor.2019.00070) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/33344993/). **A · randomisierte Intervention · direkt für Freizeit, teilweise für Wettkampfdistanzen.**
- 38 Freizeitläufer, acht Wochen; POL 77/3/20 und fokussiert 40/50/10 (Drei-Zonen-System); vergleichbare TRIMP-Zielbelastung.
- Beide verbesserten physiologische Werte und 2-km-Testgeschwindigkeit (3.5 % bzw. 3.0 %); keine signifikanten Gruppenunterschiede ausser Trainingszeit: fokussiert ca. 17 % kürzer.
- Grenzen: 2-km-Test statt 5 km bis Marathon; TRIMP bildet mechanischen Stress nicht vollständig ab; kurze Studie, keine Äquivalenzstudie.
- E: Zeitbudget kann bei Auswahl von Verteilung relevant sein. H: wenig verfügbare Zeit rechtfertigt keine Überladung; Qualität reduzieren, wenn Last oder Erholung dies verlangen.

#### S2-07 – Esteve-Lanao et al. (2007)
*Impact of training intensity distribution on performance in endurance athletes.* Journal of Strength and Conditioning Research. [DOI 10.1519/R-19725.1](https://doi.org/10.1519/R-19725.1) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/17685689/). **A · RCT · teilweise.**
- Zwölf männliche Subelite-Läufer; fünf Monate; ähnliche Zeit in hoher Zone, mehr lockere vs mehr mittlere Intensität.
- Verbesserung im simulierten 10.4-km-Crosslauf grösser bei locker betonter Gruppe (157 s vs 121.5 s; p=0.03).
- Grenzen: n=12, Subelite, Crosslauf; kein Nachweis, dass Schwelle generell schädlich ist oder ein Verhältnis universell optimal.
- E: mehr mittlere Härte ist nicht automatisch besser. K: lockere Läufe bewusst locker lassen, Schwellenreize klar abgrenzen.

#### S2-08 – Casado, Foster, Bakken & Tjelta (2023)
*Does Lactate-Guided Threshold Interval Training within a High-Volume Low-Intensity Approach Represent the “Next Step” in the Evolution of Distance Running Training?* IJERPH. [DOI 10.3390/ijerph20053782](https://doi.org/10.3390/ijerph20053782) · [Originalvolltext](https://www.mdpi.com/1660-4601/20/5/3782). **V · narrativer Review/Elitemodell · indirekt.**
- Beschreibt laktatgesteuerte Schwellenintervalle bei Weltklasse-Mittel-/Langstreckenläufern, hohe Wochenumfänge und mögliche physiologische Mechanismen. Keine eigene kontrollierte Intervention.
- Die Autoren weisen selbst auf fehlende kontrollierte Prüfung des Modells und unklare Übertragbarkeit auf Marathon hin.
- E: kein direkter Beweis für Überlegenheit dieses Systems bei Freizeitläufern. K: kontrollierte innere statt starrer äusserer Belastung ist ein interessantes Prinzip.
- H: keine Double-Threshold-Tage im Standardmodus; kein fester Laktatwert ohne Labordaten; ein geführtes, kontrolliertes Schwellentemplate ist etwas anderes als Kopieren des Eliteprogramms.

### B. Periodisierung und Distanzspezifik

#### S2-09 – Filipas et al. (2022)
*Effects of 16 weeks of pyramidal and polarized training intensity distributions in well-trained endurance runners.* Scandinavian Journal of Medicine & Science in Sports. [DOI 10.1111/sms.14101](https://doi.org/10.1111/sms.14101) · [Originalvolltext](https://onlinelibrary.wiley.com/doi/full/10.1111/sms.14101). **V · vierarmige Intervention · teilweise.**
- 60 gut trainierte Männer, VO₂peak im Mittel 67 ml/kg/min, >5 Einheiten/Woche; vier 16-Wochen-Modelle (PYR, POL, PYR→POL, POL→PYR) bei vergleichbarer erfasster Last.
- Alle verbesserten Leistungsmarker; grösste 5-km-Testverbesserung (~1.5 %) bei Wechsel von PYR zu POL.
- Grenzen: fittere Population als CP-Zielgruppe, Männer, 5-km-Ergebnis; HR/TRIMP methodisch begrenzt. Übertragung auf HM/Marathon oder drei Trainingstage ungeprüft.
- E: Veränderung des Intensitätsmix über Zeit kann sinnvoll sein. H: flexible Phasen mit spezifischer Ausrichtung, aber keine feste 8+8-Wochen-Periodisierung als Zwang.

#### S2-10 – Esteve-Lanao et al. (2026)
*Polarized vs pyramidal training intensity distribution in recreational marathoners: A randomized controlled study.* International Journal of Sports Science & Coaching, online 31.07.2026. [DOI 10.1177/17479541261468168](https://doi.org/10.1177/17479541261468168) · [Verlagsabstract](https://journals.sagepub.com/doi/10.1177/17479541261468168). **A · RCT · direkt.**
- 20 Freizeitläufer, 16 Wochen, vergleichbare Wochenlast; POL 82/8/10 und PYR 75/22/3 (Drei-Zonen-Intensitätsverteilung). HM im Verlauf und offizieller Marathon als Endpunkt.
- Kein signifikanter Gruppenunterschied bei Marathonleistung (p=0.23) oder Verbesserungen im HM. Pyramidal grössere Verbesserung der Laufökonomie, polarisiert geringerer Tempoverlust in der zweiten Marathonhälfte.
- Grenzen: n=20, Abstractzugriff, keine vollständige Prüfung von Attrition, Störfaktoren und statistischem Modell; zusätzliche Replikation notwendig. Kein Äquivalenznachweis. Auffällige Streuungsnotation der Wettkampfzeiten im Abstract nicht übernommen.
- E: Gegenbeispiel zur Behauptung „Polarisiert ist immer besser“. K/H: für Marathon unterschiedliche kontrollierte Reiztypen und flexible Verteilung, an individueller Reaktion ausrichten.

#### S2-11 – Fokkema et al. (2020)
*Training for a (half-)marathon: Training volume and longest endurance run related to performance and running injuries.* Scandinavian Journal of Medicine & Science in Sports. [DOI 10.1111/sms.13725](https://doi.org/10.1111/sms.13725) · [Originalvolltext](https://onlinelibrary.wiley.com/doi/full/10.1111/sms.13725). **V · Beobachtungsanalyse · direkt.**
- 556 HM- und 441 Marathonläufer in den ausgewerteten Gruppen (teilweise Überschneidung); Fragebögen zur Vorbereitung, Zieleinlaufzeit und Verletzungen.
- HM: >32 km/Woche und >21 km längster Lauf jeweils mit schnellerer Zielzeit assoziiert (Regressionsschätzer −4.19 und −3.87 min). Marathon: <40 km/Woche mit langsamerer, >65 km/Woche mit schnellerer Zielzeit assoziiert; <25 km längster Lauf mit langsamerer Zeit. Keine klaren Zusammenhänge mit Verletzungen innerhalb dieser Analyse.
- Grenzen: Selbstbericht, mögliche umgekehrte Kausalität und Selektion, 82 HM-Teilnehmende liefen auch den Marathon, Ausschlüsse betrafen u.a. weniger erfahrene Läufer; Trainingslast-Progression nicht als zeitabhängige Exposition modelliert.
- E: Distanzspezifische Ausdauer und Wochenumfang zählen, aber Kategorien sind keine Dosierungsgrenzen. K: Long Runs schrittweise in passende Gesamtwoche integrieren. H: kein Mindest-Long-Run von 25 km erzwingen, keine Pflicht zu 65 km/Woche oder Überschreiten der HM-Distanz.

### C. Belastungssteigerung, Erholung und Rückkehr

#### S2-12 – Buist et al. (2008)
*No effect of a graded training program on the number of running-related injuries in novice runners: a randomized controlled trial.* American Journal of Sports Medicine. [DOI 10.1177/0363546507307505](https://doi.org/10.1177/0363546507307505) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/17940147/). **A · RCT · direkt für Anfänger.**
- 532 Laufanfänger in Vorbereitung auf 6.7-km-Event; 13-Wochen-Programm nach 10%-Regel vs acht Wochen herkömmliches Training.
- Verletzungsinzidenz 20.8 % vs 20.3 % (p=0.90).
- Grenzen: unterschiedliche Programmdauer, definierter Verletzungsendpunkt (Laufeinschränkung ≥1 Woche), keine Übertragung auf einzelne Long-Run-Sprünge oder Marathon.
- E: Wochen-10%-Regel nicht als bewiesene Prävention. H: konservative Erhöhung und Warnschwellen können trotzdem als transparent gekennzeichnete Sicherheitsheuristiken verwendet werden.

#### S2-13 – Ramskov et al. (2018)
*Run Clever – No difference in risk of injury when comparing progression in running volume and running intensity in recreational runners.* BMJ Open Sport & Exercise Medicine. [DOI 10.1136/bmjsem-2017-000333](https://doi.org/10.1136/bmjsem-2017-000333) · [Original-PDF](https://bmjopensem.bmj.com/content/bmjosem/4/1/e000333.full.pdf). **A (Original-PDF, Abstract geprüft) · RCT · direkt.**
- 839 in achtwöchiger Vorbereitungsphase; 447 gelangten in 16 Wochen spezifischer Progression (intensiver Laufumfang vs Gesamtumfang).
- 80 Verletzungen (36 vs 44); kein signifikanter Unterschied. Risikodifferenz nach 16 Wochen −14.0 Prozentpunkte, breites 95%-KI −36.9 bis +8.9.
- Grenzen: erheblicher Ausfall vor Fokusphase, breite Unsicherheit, keine Gruppe mit unverändertem Training. Die weitere Publikation zum gleichen Projekt (DOI 10.2519/jospt.2018.8062) nicht als neuer Versuch zählen.
- E: einfache Intensität-vs-Volumen-Dichotomie reicht nicht. H: getrennte Dosisachsen und Erhöhungen kontrollieren, nicht aus einer einzelnen Kennzahl Verletzungsrisiken berechnen.

#### S2-14 – Saw, Main & Gastin (2016)
*Monitoring the athlete training response: subjective self-reported measures trump commonly used objective measures: a systematic review.* BJSM. [DOI 10.1136/bjsports-2015-094758](https://doi.org/10.1136/bjsports-2015-094758) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/26423706/). **A · systematischer Review · teilweise.**
- 56 Originalstudien über parallel erfasste subjektive und objektive Wohlbefindensparameter bei Sportlern.
- Subjektive Angaben reagierten häufig sensibler und konsistenter auf Veränderungen der Last; Korrelation mit objektiven Daten oft schwach.
- Grenzen: verschiedene Sportarten, Skalen und Studienmethoden; Wohlbefindensreaktion ist keine klinische Diagnose und beweist keine Verletzungsprävention.
- E: Feedback unabhängig von HR/HRV erfassen. H: sehr müde/beschwert → keine automatische Steigerung; fehlendes Feedback nicht als „gut“ interpretieren.

#### S2-15 – Zheng et al. (2022)
*Effects of Short- and Long-Term Detraining on Maximal Oxygen Uptake in Athletes: A Systematic Review and Meta-Analysis.* BioMed Research International. [DOI 10.1155/2022/2130993](https://doi.org/10.1155/2022/2130993) · [Originalvolltext](https://onlinelibrary.wiley.com/doi/10.1155/2022/2130993). **V · systematischer Review/Metaanalyse · teilweise.**
- 21 Studien bei trainierten Personen, Unterbrechungen 10–730 Tage, verschiedene Detraining-Kategorien.
- Abnahme der maximalen Sauerstoffaufnahme bei kurzer und längerer Unterbrechung; langfristige Unterbrechung zeigte einen grösseren gepoolten Effekt, bei hoher Heterogenität.
- Grenzen: unterschiedliche Sportarten, Unterbrechungsarten und Ausgangsniveaus; VO₂max ist keine direkte Messung der Sehnen-/Knochentoleranz oder ein individueller Prozentverlust.
- E: vergangene Bestzeiten und alte Trainingsbasis können an Aussagekraft verlieren. H: nach Unterbrechung Datenfrische neu bewerten und aktuelle Trainingsbasis bestätigen; keine automatische Nachholung verpasster Einheiten.

#### S2-16 – George et al. (2024)
*Criteria and Guidelines for Returning to Running Following a Tibial Bone Stress Injury: A Scoping Review.* Sports Medicine. [DOI 10.1007/s40279-024-02051-y](https://doi.org/10.1007/s40279-024-02051-y) · [Originalvolltext](https://link.springer.com/article/10.1007/s40279-024-02051-y). **V · Scoping Review · indirekt, klinische Spezialpopulation.**
- 50 Studien/Beiträge, davon 39 Reviews/klinische Kommentare, nur zwei RCT; Empfehlungen überwiegend Evidenzlevel IV.
- Rückkehr nach tibialer Knochenstressverletzung erfordert individuelle klinische Beurteilung, funktionelle Voraussetzungen und Berücksichtigung beitragender Faktoren.
- Grenzen: spezifische Verletzung; keine pauschale Rehabilitation für Achillessehne, Knie, andere Beschwerden und keine automatische Sportfreigabe.
- K: Abklärung und Rückkehrentscheidung bei medizinischem Bedarf gemeinsam mit Fachpersonal. H: kein automatisches Reha-Programm, keine Rückkehrfreigabe aus Garmin oder abgelaufener Zeit.

#### S2-17 – Bosquet et al. (2007)
*Effects of tapering on performance: a meta-analysis.* Medicine & Science in Sports & Exercise. [DOI 10.1249/mss.0b013e31806010e0](https://doi.org/10.1249/mss.0b013e31806010e0) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/17762369/). **A · Metaanalyse · teilweise.**
- 27 Studien mit Wettkampfsportlern verschiedener Disziplinen; vor/nach Taper Leistungsendpunkte.
- Gruppenmuster: etwa zwei Wochen mit 41–60 % Volumenreduktion und beibehaltener Intensität/Frequenz waren mit günstigen Leistungseffekten verbunden.
- Grenzen: heterogene Disziplinen und Ausgangslasten, keine optimale Formel für jede Wettkampfdistanz, keine Aussage, dass alle Läufer intensive Arbeit erhalten müssen. Überlappt potenziell mit Wang 2023 (S1).
- E: Entlastung vor Wettkampf unterstützt Leistung. K: kleine vertraute Reize möglich, keine neuen harten Reize. H: adaptive Taperfenster statt exakt 14 Tage/50 % für alle.

### D. Intensitätssteuerung und ergänzende Belastungen

#### S2-18 – Bok, Rakovac & Foster (2022)
*An Examination and Critique of Subjective Methods to Determine Exercise Intensity: The Talk Test, Feeling Scale, and Rating of Perceived Exertion.* Sports Medicine. [DOI 10.1007/s40279-022-01690-3](https://doi.org/10.1007/s40279-022-01690-3) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/35507232/). **A · kritischer/narrativer Review · teilweise.**
- Untersucht Validität und Zuverlässigkeit subjektiver Verfahren zur Abgrenzung physiologischer Intensitätsbereiche; keine einzelne Interventionspopulation.
- Talk-Test und RPE können Übergänge zwischen Belastungsbereichen näherungsweise abbilden; Feeling Scale für obere Schwelle weniger geeignet.
- Grenzen: variable individuelle Schwellen, Protokolle und Skalen; Borg 6–20 nicht als CR10 (0–10) interpretieren.
- E/K: Talk-Test und Anstrengung als praktikable Orientierung. H: CP nutzt klar definierte Skala, keine mathematische Gleichsetzung mit Laktat, HF-Zonen oder Pace.

#### S2-19 – Foster et al. (2001)
*A new approach to monitoring exercise training.* Journal of Strength and Conditioning Research. [Originalabstract, PMID 11708692](https://pubmed.ncbi.nlm.nih.gov/11708692/). **A · Validierungsstudie · teilweise.**
- Zweiteilige Untersuchung verschiedener Belastungsformen (Rad-Dauer/Intervalle, Basketball); Vergleich session-RPE und HF-basierter Belastung.
- Konsistente Beziehungen zwischen Verfahren, aber unterschiedliche absolute Werte.
- Grenzen: keine Marathon-plus-Fussball-Validierung, keine mechanische Belastungsmessung, keine Risikoschwelle; Teilnehmerzahlen im geprüften Abstract nicht genannt.
- E: Session-RPE eignet sich als eigener Vergleichskanal. H: Dauer in Minuten × nachträgliche Session-RPE (0–10) als dimensionslose interne Last in AU speichern; nicht mit km addieren oder in kg/Gewebebelastung umrechnen.

#### S2-20 – Llanos-Lagos et al. (2024)
*The Effect of Strength Training Methods on Middle-Distance and Long-Distance Runners’ Athletic Performance: A Systematic Review with Meta-analysis.* Sports Medicine. [DOI 10.1007/s40279-024-02018-z](https://doi.org/10.1007/s40279-024-02018-z) · [Originalvolltext](https://link.springer.com/article/10.1007/s40279-024-02018-z). **V · systematischer Review/Metaanalyse · teilweise.**
- 38 Studien, 894 mittel- bis hochtrainierte Mittel-/Langstreckenläufer (651 Männer, 243 Frauen), Alter 17–40; 6–40 Wochen Krafttraining.
- Schweres oder kombiniertes Krafttraining verbesserte gepoolte Laufleistung; kein klarer Gewinn bei VO₂max u.a. physiologischen Markern. Evidenzsicherheit laut Review sehr niedrig bis moderat.
- Grenzen: Interventionen und Endpunkte heterogen, nicht nur Freizeitläufer, keine sichere Lastvorgabe für zusätzliche Fussballwochen.
- E: ergänzendes Krafttraining kann Leistung unterstützen. K: Beinlast bei Laufplanung berücksichtigen. H: optionales späteres Modul; keine automatische schwere Kraftdosis aus diesem Review.

### E. Fussball als eigenständige Last

#### S2-21 – Silva et al. (2018)
*Acute and Residual Soccer Match-Related Fatigue: A Systematic Review and Meta-analysis.* Sports Medicine. [Originalabstract, PMID 29098658](https://pubmed.ncbi.nlm.nih.gov/29098658/). **A · systematischer Review/Metaanalyse · teilweise.**
- 77 Untersuchungen, 1'105 Fussballspieler; akute und verzögerte Reaktion auf Matches/Simulation.
- Mehrere Kraft-, Leistungs-, Muskelbeschwerde- und Wohlbefindensparameter noch nach 72 Stunden beeinträchtigt; andere erholen sich früher. Reale Spiele können stärkere Reaktionen als Simulation auslösen.
- Grenzen: verschiedene Leistungsniveaus, Endpunkte und Belastungsformen; keine Prüfung einer konkreten Laufplan-Wocheneinteilung.
- E: Matchlast reicht über Spieltag hinaus. K: harte Reize nach Match nicht blind setzen. H: Reaktionsfenster und Bereitschaft prüfen; keine wissenschaftlich behauptete universelle 72-Stunden-Sperre.

#### S2-22 – Goulart et al. (2022)
*Fatigue and Recovery Time Course After Female Soccer Matches: A Systematic Review And Meta-analysis.* Sports Medicine - Open. [DOI 10.1186/s40798-022-00466-3](https://doi.org/10.1186/s40798-022-00466-3) · [Originalvolltext](https://pmc.ncbi.nlm.nih.gov/articles/PMC9166924/). **V · systematischer Review/Metaanalyse · teilweise.**
- 26 Studien, 465 Fussballspielerinnen in Metaanalyse, offizielle Spiele; Untersuchungen unmittelbar bis 72 Stunden nach Spiel.
- Sprintleistung noch nach 48 Stunden beeinträchtigt; Leistungsparameter im Mittel bis 72 Stunden erholt, während einige Muskelschadensmarker weiter verändert waren.
- Grenzen: kleine Anzahl Studien pro Einzelparameter, heterogene Niveaus und Messzeitpunkte. Keine feste biologische Erholungsfrist für jedes Geschlecht.
- E: Erholung ist mehrdimensional. H: individuell statt geschlechtsspezifisch fest kodierter Zwangspausen. Relevante Frauenpopulation nicht durch Männerbefunde ersetzen.

#### S2-23 – Randers et al. (2024; online 2023)
*Health and performance effects of 12 weeks of small-sided street football training compared to grass football training in habitually active young men.* European Journal of Applied Physiology. [DOI 10.1007/s00421-023-05308-y](https://doi.org/10.1007/s00421-023-05308-y) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/37714931/). **A · RCT · teilweise.**
- 39 regelmässig aktive Männer, 12 Wochen Strassen-/Rasenfussball in kleinen Teams oder inaktive Kontrolle.
- Rasenfussball erhöhte VO₂max im Mittel um 3.6 ml/kg/min (95%-KI 1.8–5.4); beide Fussballgruppen verbesserten submaximale Herzfrequenzreaktion.
- Grenzen: keine Marathonläufer, unterschiedliche Spielformen, kein Langstrecken-Wettkampfendpunkt, keine Umrechnung in Lauftempo oder km.
- E: Fussball kann kardiorespiratorischen Reiz liefern. H: intensive Fussballlast reduziert zusätzliche geplante Qualität je nach Kontext, ersetzt aber keinen spezifischen Dauerlauf automatisch.

#### S2-24 – Cross et al. (2023)
*Scheduling Concurrent Training 48 versus 72 h after Simulated Match Play: Effects on Neuromuscular Function and Fatigue.* Medicine & Science in Sports & Exercise. [DOI 10.1249/MSS.0000000000003044](https://doi.org/10.1249/MSS.0000000000003044) · [Originalabstract](https://pubmed.ncbi.nlm.nih.gov/36635860/). **A · Wiederholungsmessung bei Teamsportlern · teilweise.**
- Zehn männliche Freizeitteamsportler, zwei fünftägige Mikrozyklen; simuliertes Spiel, Sprint- und Krafttraining 48 bzw. 72 Stunden danach.
- Unterschiedliche Marker erholten sich innerhalb 24–48 Stunden; frühere Zusatzbelastung zeigte in dieser kurzen Mikrozyklussituation günstigere Ermüdung am Ende.
- Grenzen: n=10, Simulation, Sprint/Kraft statt Marathonlauf; keine allgemeine Überlegenheit von 48 Stunden oder 72 Stunden beweisbar.
- E: Zeitpunkt und kommende Belastungen beeinflussen Erholung; spätere Belastung ist nicht automatisch besser, wenn ein weiteres Spiel ansteht. H: Wochenplanung über mehrere Tage, nicht isolierten Abstand jedes einzelnen Tages maximieren.

#### S2-25 – ACSM / Exercise is Medicine (2019 Screeningdokument)
*ACSM Exercise Preparticipation Screening Guidelines / Health Screening Questionnaire.* [Original-Screening-Leitlinie](https://www.exerciseismedicine.org/assets/page_documents/ACSM%20Preparticipation%20Screening%20Guidelines.pdf) · [Fragebogen](https://www.exerciseismedicine.org/assets/page_documents/EIM%20exercise%20preparticipation%20screening.pdf). **G · klinische Sicherheitsreferenz · keine Leistungsevidenz.**
- Zielpopulation: Personen vor Aufnahme/Wiederaufnahme körperlicher Aktivität, Screening nach Aktivität, Erkrankungen und Warnsymptomen.
- Relevante Warnsymptome umfassen z.B. Belastungs-Brustbeschwerden, Ohnmacht oder ungewöhnliche Atemnot; bei entsprechenden Symptomen medizinische Abklärung/Freigabe statt automatischer Trainingsfortsetzung.
- Grenzen: kein validierter CP-Screeningalgorithmus, kein Ersatz für medizinische Beratung oder Notfalltriage.
- K/H: sicherheitsorientierte Stop-/Hinweislogik, bei akut schweren Symptomen angemessene Notfallhilfe; keine Diagnose oder Freigabe durch die App. Vor Implementierung Wortlaut und Prozesse fachmedizinisch prüfen lassen.

## 4. Verbindung zu S1 – Widersprüche auflösen

| Thema | S1 + S2 | Schluss für CP |
|---|---|---|
| POL/PYR | Rosenblat 2025 / Oliveira 2024 / Campos 2022 (S1); S2-05–10 | 80/20 ist eine Beschreibung bestimmter Modelle, keine verbindliche Norm. Trainingszeit und Einheitentyp nicht vermengen. |
| Intervallwirkung | Rosenblat 2021 (S1), S2-01–04 | Qualität kann Leistung verbessern, ist aber kein Versprechen. Null harte Einheiten können zeitweise sinnvoll sein. |
| Long Run | Doherty 2020, Smyth & Lawlor 2021, Knopp 2024, Muniz-Pumares 2025 (S1), S2-11 | Ausdauer aufbauen; Korrelation nicht als Mindestkilometer umsetzen. |
| Progression | Fredette, Damsted, Frandsen (S1), S2-12/13 | Einzelrun-Sprung ≠ Wochensteigerung; beobachtete Last wichtiger als hypothetischer alter Plan. |
| Erholung | Walsh, Meeusen, HRV-Review (S1), S2-14–16 | Feedback und Datenkontext ergänzen sich; keine OTS-/Verletzungsdiagnose über Score. |
| Taper | Wang 2023 (S1), S2-17 | Entlastung robustes Prinzip; konkrete Zahlen H. |
| Fussball | Ribeiro/Malamud (S1), S2-21–24 | Aerober Reiz UND mechanisch-neuromuskuläre Beanspruchung; keine Laufkilometer-Äquivalenz. |
| Pace | Faude, Scudamore, Riegel/Vickers (S1), S2-18/19 | Training basierend auf heutiger Fähigkeit, nicht Wunschzeit; RPE und Pace sind unterschiedliche Kanäle. |

### 4.1 Einzelrun-Spikes: besonders relevante Bestandsquelle

Frandsen et al. 2025 [BJSM DOI 10.1136/bjsports-2024-109380](https://doi.org/10.1136/bjsports-2024-109380), bereits S1, erneut für die Abgrenzung geprüft. 5'205 Garmin-Nutzer, 588'071 Einheiten, 18 Monate; 1'820 Verletzungen aller Arten, davon 1'311 Überlastungsverletzungen. Gegenüber der Referenz (bis 10 % mehr als längster Lauf in letzten 30 Tagen) waren die relativen Verletzungsraten bei >10–30 %: HRR 1.64 (95%-KI 1.31–2.05), >30–100 %: 1.52 (1.16–2.00), >100 %: 2.28 (1.50–3.48). Wöchentliche Veränderung ohne entsprechende Assoziation; ACWR invers. Keine streng monotone Staffelung der ersten beiden Kategorien.

**Konsequenz:** Ein geplantes Einzeltraining darf gegen einen verlässlichen tatsächlichen 30-Tage-Referenzlauf geprüft werden. Bei deutlich grösserem Sprung verringern, aufteilen in zukünftige angemessen verteilte Einheiten oder Plan überprüfen. Ein Grenzwert von 10 % als Warntrigger ist H mit beobachtungsbasierter Motivation, kein garantiert sicherer Bereich, keine individuelle Risikoprozent-Angabe. Bei unbekannter oder null Referenz kein Verhältnis bilden; keine synthetischen Garmin-Läufe erzeugen. Wettkampf separat als Zielereignis modellieren und Lücke zur Vorbereitung klar benennen.

## 5. Ableitung nach Wettkampfdistanz (K/H, keine validierten Rezepte)

| Ziel | Typischer Trainingsfokus bei geeigneter Basis | Repertoire | Was nicht erzwungen wird |
|---|---|---|---|
| 5 km | aerobe Grundlage, Laufökonomie, Geschwindigkeit und toleriertes intensives Arbeiten | locker, kürzere Long Runs relativ zur Basis, kontrollierte Steigerungen, kurze/mittlere Intervalle, Schwellenreize | Maximalsprints, zwei harte Tage/Woche, exakte Intervalldosis |
| 10 km | aerobe Ausdauer, nachhaltiges zügiges Tempo, unterschiedliche Qualitätsreize | locker, langer Lauf, Schwellenblöcke, Intervalle, später dosiertes aktuelles 10-km-Tempo | starre POL-Quote, Zielpace statt aktueller Fähigkeit |
| HM | Ausdauer, kontrollierte Schwelle, spezifische nachhaltige Belastung | locker, längere Dauerläufe, Schwelle, dosierte Abschnitte im geschätzten HM-Bereich | HM-Distanz im Training zwingend überschreiten |
| Marathon | Belastungsverträglichkeit über Zeit, Long-Run-Basis, spezifische nachhaltige Reize, Taper | locker, individuell lange Läufe, dosiertes Marathontempo, kontrollierte Schwelle, ggf. Intervalle abhängig von Basis/Erholung | 25/30/32/35 km als Muss, 42.2+ km Trainingslauf, vorgegebenes Zieltempo oder harte Einheit nach langem Lauf |

**Phasen (K/H):** Einstieg/Basis → Aufbau → wettkampfspezifisch → Entlastung (Taper) → Erholung nach Rennen. Phase hängt von Startbasis, Ziel, Kalender, verfügbarer Zeit und Feedback ab. Ein kurzer Plan bei unzureichender Basis wird nicht durch Kompression „gerettet“: Ziel als ambitioniert/unklar markieren, alternatives Ziel oder spätere Planung anbieten. Vor einem Wettkampf keine verlorenen Einheiten stapeln.

## 6. Anforderungen an die Engine – priorisierte Spezifikation für die nächste Phase

Die nachfolgenden Anforderungen sind Vorschläge zur Freigabe, keine bereits realisierte Logik. Evidenz motiviert die fachliche Richtung; die konkreten Guards, Kategorien und Zustandsautomaten sind H. Sie sollen in S3 operationalisiert, fachlich geprüft und danach mit synthetischen Szenarien getestet werden.

### P0 – Sicherheits- und Erholungsgates
- **CP-S2-R01:** Erhebliche Beschwerden, neue/worsening Schmerzen, sehr starke Erschöpfung oder medizinische Warnzeichen vor Qualität/Long Run prüfen. Bei Warnsymptomen keine Trainingsfortsetzung empfehlen, geeigneten Hinweis zur Abklärung bzw. Notfallhilfe zeigen. Bei erheblicher Müdigkeit keine automatische Steigerung und keine intensive Einheit; bei nicht eindeutigen Beschwerden Belastung nicht erhöhen und Rückfrage statt falscher Freigabe. Medizinische Details fachlich abnehmen lassen (S2-14/16/25; S1 Meeusen).
- **R02:** Safety gilt sowohl beim erstmaligen Generieren als auch bei jeder adaptiven Änderung und erneuten Anzeige/Ausführung einer empfohlenen Einheit. Keine Überschreibung durch hohe Datenkonfidenz, nahen Wettkampf oder EXP. Reine Datenvalidierung ist kein Safety Gate.
- **R03:** Harte Laufreize, belastende Long Runs, intensive Fussball-/Krafteinheiten und Rennen als unterschiedliche wichtige Lasttypen in gemeinsamer Kalenderprüfung markieren. Keine zwei harten Tage direkt hintereinander als konservativer CP-Default (H, kein universelles physiologisches Gesetz). Nach schwerem Spiel eine erneute Erholungsprüfung; 24/48/72 Stunden sind Planungs- und Beobachtungsfenster, keine automatische Freigabe. Wenn Terminlage nicht passt, Qualität entfernen statt Ballung.
- **R04:** Distanz einer regulären Marathon-Long-Run-Einheit darf im Standardmodus nicht die Renndistanz erreichen oder überschreiten; zusätzlich individualisierter, niedrigerer Dauer-/Distanzdeckel. H als Produktscope/Fehlerbarriere, keine medizinisch validierte Maximalgrenze. Wettkampf ist eigener Typ. Ultra-Distanzen nicht Bestandteil 1.0.

### P1 – Profil, Daten und Intensität
- **R05:** Datenvertrauen aus Aktualität, Menge, Abdeckung, Zuverlässigkeit und Konsistenz der Historie ableiten. Getrennte Werte für Belastungsbasis, Pace-Schätzung und Erholungsdaten. Optionales Feld „regelmässige Trainingswochen“ ergänzend verwerten; keine automatische Einstufung als ungeeignet allein bei leerem Feld. Positive Historie bedeutet nicht automatisch Beschwerdefreiheit.
- **R06:** Trainingsbibliothek mit klaren Typen: easy, recovery, longEasy, strides (kontrolliert, optional), thresholdContinuous, thresholdIntervals, aerobicIntervals, racePaceSegments, progression, race. Jedes Template trägt primäres Ziel, Ein-/Auslaufen, Dauer oder Distanz, Wiederholungen, Erholung, Anstrengungsorientierung, optional Pace-Band+Quelle, mechanische/innere Lastklasse, Voraussetzungen und mögliche leichtere Alternative. Kein universelles 3×5-Minuten-Rezept. Keine Maximalsprints/Double Threshold im Standard. Exakte Dosis und Progression erst S3 (H).
- **R07:** Steuerung: aktuelles valides Wettkampfergebnis bzw. Test, kontextualisierte Trainingsdaten, RPE/Talk-Test, optional HF-Zonen mit Quelle. Wunschzeit nur als Ziel, nicht als Fähigkeit. Wetter, Untergrund, Steigung, Tagesform und Messqualität beachten; bei wenig Daten keine künstlich engen Pace-Bänder. Talk-Test bei lockeren Läufen als verständliches Feedback; subjektive Intensität, Session-RPE und Borg-6–20 nicht als eine Skala verarbeiten.
- **R08:** Pyramidal/polarisiert als flexible Muster, kein Quoten-Zwang. Zeit in Intensitätsbereichen und Zahl der Einheiten getrennt berechnen. Bei fehlenden Splits keine gemessene Zonenzeit aus Durchschnittspace erfinden. Wenn nur wenige Trainingstage verfügbar, Prioritäten setzen und harte Zusatzreize reduzieren/streichen.
- **R09:** Für geeignete etablierte Freizeitläufer mit Leistungsziel darf Qualität bereits sinnvoll bei niedriger Datenkonfidenz gewählt werden, aber nach expliziter Trainingsbasis- und Sicherheitsprüfung, kontrolliertem Einstieg und Selbstfeedback. Kein blindes „mindestens ein Intervall“. Anfänger, Rückkehrer, symptomatische oder überlastete Profile können begründet null Qualität erhalten.
- **R10:** Individuelle Lastentwicklung: tatsächlich absolvierter Wochenumfang (rollierende 7 Tage), Referenz (z.B. 28 Tage), jüngster längster tatsächlich absolvierter Lauf (30 Tage), Trainingsunterbrechungen, Qualitätsminuten, Dauer und Frequenz getrennt. Keine frei gewählte aggressive Gleichzeitigkeit der Steigerung mehrerer Achsen. 30-Tage-Einzelrun-Vergleich gemäss Frandsen als H-Warnung. Fehlende Historie explizit unbekannt; keine Prozentsteigerung von null.
- **R11:** Long Run als Dauer UND Distanz planen (abhängig von tatsächlicher Basis und verfügbarer Zeit). Zeitverteilung relativ zum Wochenumfang als Coaching-Kontext, nicht harter Prozentsatz. Kein Zielzwang aus Peak-Umfängen anderer Läufer. Long Run mit schnellen Abschnitten wird höher belastend eingestuft. Wenn alter 23-km-Lauf nachweisbar ist, aktuelle Eignung prüfen; nächster Lauf darf kürzer sein.
- **R12:** Phasen mit variabler Schwerpunktsetzung und Erholung. Keine blind festgeschriebene 3:1-Entlastungswoche, wenn Last bereits gering/Feedback gut bzw. wenn frühere Entlastung nötig ist. Vor Wettkampf geplante Dosis senken und vertraute Reize passend belassen; keine „Nachholwoche“. Konkrete Phasenfenster und Referenzen gehören in S3.

### P1 – Fussball und Cross-Training
- **R13:** Separate Einträge für Fussballmatch, Training, optional leichtes Techniktraining und schwere Bein-Kraftarbeit; geplante sowie tatsächliche Dauer und Intensität/Session-RPE erfassen. Wenn Matchdauer unbekannt, konservativen Status und Nachfrage statt erfundene Dauer. Sportkategorien getrennt von Lauf-Distanz.
- **R14:** Intensiv gespieltes Match ist ein harter Belastungstag, kein automatisch identisches Intervallworkout. Ein Lauf kann entsprechend niedriger dosiert, ersetzt oder verschoben werden. Zwei Trainings + Match pro Woche können bedeuten, dass in dieser Woche kein zusätzlicher intensiver Lauf sinnvoll ist. Spezifische Long-Run-Ausdauer bleibt soweit verträglich eigenständig.
- **R15:** Terminprioritäten (Wettkampf, Fussballspiel, wichtiger Long Run) transparent darstellen. Bei konfliktbeladenem Kalender Alternativen zeigen, z.B. Trainingsumfang senken oder Ziel anpassen. Keine willkürliche Umrechnung Sitzung→Laufkilometer oder 1:1-Ersetzung aufgrund gleicher interner Last.

### P2 – Anpassung, Transparenz, Erhebung
- **R16:** Optionales Kurzfeedback nach Training und vor harter Einheit: erreichte/geplante Dauer, subjektive Belastung, Erholung, Schmerzen/Beschwerden, wichtige Abweichungen; fehlend ≠ null ≠ positiv. Missed session wird nicht automatisch nachgeholt. Bei widersprüchlichen Daten Rückfrage.
- **R17:** Jede Anpassung erzeugt Gründe (z.B. Trainingsbasis beobachtet, aktuelles Spiel, hohe Müdigkeit, naher Einzelrun-Sprung), Evidenzlinks und expliziten Heuristikstatus. Keine scheinpräzisen Sicherheitswahrscheinlichkeiten.
- **R18:** Neue Engine-Version nur für neue Pläne bzw. nach bewusst bestätigter Vorschau für bestehende Pläne. Nur zukünftige offene Einheiten, unveränderte Historie, erledigte/verpasste Einheiten, Rückmeldungen/Links und Undo-Eigenschaften erhalten. Versionspriorisierung, Servervalidierung und kontrollierte Aktualisierung separat genehmigen.
- **R19:** Gamification getrennt von medizinischer und Trainingsentscheidung: keine EXP-Boni für Überschreiten von Distanz-/Pace-Zielen, Schmerzen oder Überlastung; keine Bestrafung eines empfohlenen Ruhetags. Kein „verpasste EXP nachholen“-Anreiz. Das ist eine Sicherheits-/Produktentscheidung, keine aus RCT quantifizierte Wirkung.
- **R20:** Wissensbasis aktualisieren: Quellen-ID S2, Population, Design, Endpunkt, Zugriff, Einschränkung, Gültigkeitsdatum, direkte/indirekte Anwendbarkeit, Verknüpfung zu Claims und R-IDs, Dublettenhinweis. Quellenmetadaten aus S1 separat berichtigen. Kein medizinischer Claim oder wissenschaftliches Qualitätssiegel ohne passende Evidenz.

## 7. Datenmodell, Erklärbarkeit und Entscheidungsreihenfolge (konzeptionell)

Keine Code- oder Schemaänderung in S2. Vorschlag:
- **Input:** Zieltyp und Datum, optional Zielzeit; verfügbare Tage, aktive Sporttermine und Priorität, aktuelle Trainingshistorie mit Einheitenherkunft/Datum (Zürcher Kalendertag), Referenzleistung und Datum, Rückmeldung, Unterbrechung, freiwillige Erholungsinformation, medizinische Hinweise nur soweit erforderlich und datenschutzkonform.
- **Merkmale:** Laufumfang in km und min, Häufigkeit, längster verlässlicher Lauf in 30 Tagen, Qualitätseinheiten und geplante/erfasste Qualitätsminuten, getrennte Datenfrische, sRPE-AU nach Sport (optional), Last-/Erholungsklasse. Kein künstlicher HRV-/VO₂max-Wert. Keine BMI-/Geschlechts-Pauschalen als Eignungsschwelle.
- **Schritt 1:** Datenqualität beurteilen; fehlende Werte als unbekannt.
- **Schritt 2:** Safety und aktuelle Bereitschaft prüfen; bei Stop kein Leistungsziel überschreibend.
- **Schritt 3:** Ziel und realistische Zeitplanung bewerten, Priorität klären.
- **Schritt 4:** aus verfügbarer, verträglicher Basis eine Woche und Phase erzeugen.
- **Schritt 5:** geeignete Einheitentypen wählen, Pacingquelle und alternative Anstrengungsangabe ergänzen.
- **Schritt 6:** Konflikte, Long-Run-Distanz/Dauer, Einzel- und Gesamtlast, Cross-Training prüfen. Falls nicht erfüllbar: weniger Belastung und nachvollziehbare Warnung statt unsicherer Konstruktion.
- **Schritt 7:** Erklärung im UI, Planvorschau, explizite Bestätigung bei Austausch, Historie unverändert. 
- **Schritt 8:** tatsächliche Aktivität und Feedback verarbeiten, Plan nur nachvollziehbar und innerhalb derselben Guards adaptieren.

**Beispiel für Nutzererklärung (K/H):** „Dein Fussballspiel zählt als intensive Belastung. Coach Peki reduziert deshalb den zusätzlichen Temporeiz. Der lange Lauf bleibt nur bestehen, wenn dein Feedback und deine aktuelle Belastungsbasis dafür sprechen.“ Nicht: „Fussball entspricht 8 km und du bist zu 93 % regeneriert.“

## 8. Testmatrix vor Implementierungsfreigabe (S3/S6)

Keine realen Nutzerdaten erforderlich; synthetische Profile und deterministischer Kalender Europe/Zurich. Testfälle belegen Regelverhalten, keine klinische Wirksamkeit. 
| Szenario | Erwartete Invariante |
|---|---|
| Anfänger ohne Trainingshistorie, 5 km | niedrige Einstiegslast, ggf. Geh-/Lauf-Option, keine erzwungene Qualität; keine Prozentrechnung von 0 |
| 5-km-Freizeitläufer mit konsistenter Basis | bei gutem Feedback kontrollierte Intervalle aus Bibliothek möglich; Variation über Zeit |
| 10-km-Läufer mit valider Referenz | lockere Mehrheit, Schwellen-/Intervalleinheit passend zur Phase; Pace hat Herkunft und Range |
| HM-Ziel mit wenigen Lauftagen | spezifischer Ausdauerreiz, harte Tage verteilt, kein Pflichtlauf >21 km |
| Marathon mit leerem optionalen Wochenfeld, 18 Läufen / 6 Wochen | Historie zählt, fehlendes Feld allein sperrt nicht; wenn sicher und passend Qualität möglich |
| Marathon mit hoher Basis / bisheriger 49-km-Fehlplanung | normaler Long Run unter Renndistanz und individualisiertem Deckel, keine künstlichen Peak-Sprünge |
| Marathon mit jüngstem 23-km-Lauf | aktueller langer Referenzlauf wird berücksichtigt, keine Mindestgrenze bei 23 km |
| Sehr müde + Beschwerden | keine automatische Laststeigerung oder intensive Einheit; ggf. Trainingsstop/Abklärung |
| Brustbeschwerden/Ohnmacht als Warnsignal | keine Empfehlung fortzusetzen; angemessener Sicherheitshinweis, keine Diagnose |
| Zwei Fussballtrainings und Match | hohe Last berücksichtigt; kein zusätzlich erzwungenes Intervall, keine km-Äquivalenz |
| Match kurzfristig verschoben | Konfliktprüfung neu, Änderungen nur in zukünftigen Einheiten, keine nachträgliche Historienmutation |
| Fussballtermin zwischen langem Lauf und Qualität | kein blindes Stapeln, ggf. Qualität entfällt, Gründe sichtbar |
| Wenig/kein Feedback oder kein Garmin | keine erfundene Erholung; fehlende Daten separat, sichere Wahl/ Rückfrage |
| 30-Tage-Referenz und deutlich längerer geplanter Lauf | Warn-/Reviewpfad; Grenzwert H, keine behauptete Verletzungsprognose |
| Normaler Urlaub / lange Unterbrechung | neue Basisprüfung, keine catch-up-Einheiten, veraltete Pace nicht als aktuell behandeln |
| Unrealistische Zielzeit oder kurzer Vorbereitungshorizont | fehlende Realisierbarkeit transparent; keine aggressivere Pace erzwingen |
| Wettkampf-Taper mit verpasstem Long Run | kein Nachholen in Entlastungsphase |
| Gleiche tatsächliche Belastung, unterschiedliche EXP | identische Trainingsentscheidung, Gamification ohne Einfluss auf Belastungsgate |
| Bestehender Plan mit erledigten/verpassten Einheiten | Vorschau, explizite Bestätigung, Historie/IDs/Links unverändert |
| Nicht valide Daten (doppelt, negative Dauer, unbekannte Skala) | kein unplausibler Reiz, keine Division durch 0, falsche Belastungswerte verwerfen/markieren |

Zusätzliche QA: alle Wochen/Distanzen inklusive jeder Zwischenanpassung prüfen; Property-Tests für Lastspitzen, Kalendertage, fehlende Daten, Phasenwechsel, Spezifikationsinvarianten. Regressionen von 9.5d.1 gezielt abdecken. Neue Engine gegenüber v1.1.0 auf synthetischen Profilen vergleichen; nicht bloss auf Zahl der Tempoeinheiten optimieren.

## 9. Forschungslücken und nächste Rechercheschritte

| Priorität | Offene Frage | Was S2 klärt / nicht klärt | Nächster Validierungsschritt |
|---|---|---|---|
| P0 | Wie sicher auf Beschwerden, Erschöpfung und Warnsymptome reagieren? | allgemeines Sicherheitsprinzip und begrenzte klinische Spezialliteratur, kein validiertes App-Protokoll | Sportmedizin/Physiotherapie prüft Safety-Copy und Gates; separat dokumentierte Red-Flag- und Return-to-Run-Prozesse |
| P1 | Wie viele Qualitätsminuten für Freizeitläufer je Distanz und Trainingsalter? | Evidenz für Wirkung, keine präzise universelle Dosis | weitere RCT mit absoluten Dosen, Wochenfrequenzen, RPE, Abbruch/Verletzungsraten priorisieren; Template-Bibliothek konservativ validieren |
| P1 | Welche Long-Run-Maximaldauer/-distanz für langsame Marathonläufer? | Leistungsassoziationen, kein gesicherter allgemeiner 3-Stunden-, 32-km- oder Wochenanteilsdeckel | gezielt Dauer statt nur km / Tempo-Subgruppen und Abbruch-/Verletzungsendpunkte recherchieren; übergangsweise H, kein Muss |
| P1 | Welche Kombinationswoche bei zwei Fussballtrainings + Match und HM/Marathon? | Fussball-Recovery und aerober Reiz; direkter kausaler Nachweis fehlt in dieser Suche | gezielte Studienregistries/SPORTDiscus und weitere Feldstudien; Fachcoach-Review der Kalenderbeispiele; Pilotdaten freiwillig und minimiert |
| P1 | Ist ein 30-Tage-Einzelrun-Sprung als Warnung in CP tatsächlich nützlich? | grosse Kohortenassoziation, kein Interventionsnachweis | transparente A/B-/Beobachtungsauswertung nur mit Zustimmung und ethischer Prüfung; keine randomisierte riskante Steigerung |
| P1 | Umgang mit Datenlücken und beobachteter Konsistenz | historische Daten sind relevant, Schwellenwerte zur Confidence fehlen | getrennte Kalibrierung Datenqualität/Trainingsbasis, synthetische Edge Cases und unabhängige Coach-Bewertung |
| P2 | Schwelle/Pace aus Alltagsdaten ohne Labor | RPE/Talk-Test nützlich, Schätzung bleibt fehlerbehaftet | Validierungsstudien nach Leistungsniveau, Laufband/Outdoor, Herzfrequenzmessung und Pace-Streuung; keine Laborsimulation |
| P2 | Periodisierungsform über 4–24 Wochen | unterschiedliche Modelle plausibel; wenig distanz- und niveau-spezifische RCT | 2026-Marathon-RCT Volltext, Replikationen und HM-/5-km-Subgruppen prüfen |
| P2 | Schlaf/HRV, Fussball-RPE und mechanische Belastung zusammen | keine validierte universelle Skala | getrennte Messgrössen; Coach-Review, nicht in imaginäre Einheitslast zusammenführen |
| P2 | Unterrepräsentierte Gruppen | Frauen, ältere, Einsteiger und langsame Läufer oft unzureichend untersucht | nach Geschlecht/Alter/Leistungsniveau berichten, keine geschlechtsbezogenen Zwangsvorgaben ohne Evidenz |
| P2 | Rückkehr nach normaler Pause vs. Verletzung | Detraining und klinische Reha sind verschiedene Fragen | getrennte Pfade, Reha nicht automatisieren; spezifische medizinische Fachfreigabe |
| P3 | Krafttraining und Gamification | Leistungsevidenz für Kraft; keine CP-Gamification-Sicherheitsstudie | späteres isoliertes Modul und Anreiz-Review, kein Zwang zur zusätzlichen Last |

## 10. Empfohlenes Vorgehen (noch keine Implementierung)

- **S3 – Training Rulebook:** R01–R20 als prüfbare Anforderungen mit Quellen-IDs, Designentscheidung K/H, Konfigurationsgrenzen, Fallbacks und Freigabepunkten. Expert Review P0/P1, keine festen numbers aus Coaching-Mythen als E darstellen.
- **S4 – Workout Library & Periodisierung:** distanz- und niveauspezifische Einheiten mit definierten Voraussetzungen, RPE, Erholungsstruktur, Ein-/Auslaufen, Zeit-/Distanzparametern, kleinsten sinnvollen Reizen und leichteren Ersatzoptionen. Exakte Dosierung/Kalenderbeispiele separat abnehmen.
- **S5 – Adaptation & Cross-Training:** Feedback, tatsächliche Aktivitäten, Vertrauensmodell, Fussball/Sportkonflikte, Warnhinweise, Planvorschau und historienerhaltende Änderung.
- **S6 – Validierung:** synthetische Szenarien, formale Invarianten, Coach-/Sportmedizin-Review, datenschutzkonforme spätere Praxisabnahme mit Freigabe. Kein medizinischer Wirksamkeitsclaim durch grüne Tests.
- Erst nach freigegebener Spezifikation entscheidet PO über Implementierung in 9.5d.2, anschliessend UI-Phase 9.5e–h. Phase 10 bleibt WAITING. Benennung S3–S6 ist hier ein Arbeitsvorschlag, keine bereits bestätigte Roadmap.

## 11. Abnahmestatus S2

- 24 zusätzliche wissenschaftliche Schwerpunkttitel und eine offizielle Sicherheitsreferenz dokumentiert, jeweils mit Originalverweis, Population bzw. Literaturbasis, Design, Endpunkt, Grenzen und Konsequenz. 7 V, 17 A, 1 G; V bedeutet relevante Volltextabschnitte. Mehrere Bestandsquellen aus S1 integriert, Frandsen 2025 eigens erneut abgeglichen; keine Neuzählung als S2-Neuquelle.
- Ausgewählte Originalstudien sind möglicherweise Bestandteil ausgewählter S1-/S2-Reviews; keine Summierung der Teilnehmerzahlen.
- Eine direkte Studie zur optimalen gemeinsamen Marathon-/Fussballplanung und eine universelle Long-Run-Obergrenze wurden in dieser Suche nicht gefunden. Das beweist nicht deren Nichtexistenz.
- Keine formale systematische Vollrecherche, kein eigenes GRADE und keine klinische Validierung. Fachliche Abnahme insbesondere für Safety-Regeln, exakte Dosis und Return-to-Run erforderlich. Kein individueller Trainingsplan für den PO.
- Kein Code, keine Produktionsdaten, kein GitHub-Schreibzugriff, kein Merge, kein Deployment. S2 ist ein eigenständiger Markdown-Bericht für Review und spätere Übergabe an Claude Code/Codex.
