# PEKI – Wissenschaftliche Wissensbasis

Schema-Version 1.1.0 · Quellenprüfung 6. Dezember 2026 · Draft PR #37

## Zweck und Status
Dies ist ein versioniertes, quellengebundenes Register mit deterministischer Suche. Es ist weder KI noch medizinisches System. Es verändert keine Trainingspläne, schreibt keinen PEKI-Zustand, diagnostiziert nicht und vergibt keine EXP. Keine LLM-, RAG-, Vektor- oder externe API-Integration. Jüngste Wettkampfergebnisse werden nicht in individuelle Trainingstempi oder Wettkampfprognosen übersetzt.

Evidenzklasse unterscheidet Forschung, Expertenkonsens/Positionspapier, praktische Einordnung und Produktheuristik. Die Buchstaben A/B sind grobe Designklassen, keine Sicherheit für eine Person. Beobachtungszusammenhänge werden nicht kausal dargestellt; Elite-Ergebnisse nicht ungeprüft auf Freizeitsport übertragen.

## Ergebnis der Quellenprüfung
Vorher: 26 Einträge und 17 Claims. Nach Konsolidierung: 23 eindeutige Quellen und 17 Claims. Phase 6.10.8 ergänzt eine gezielte Pace-Evaluationsquelle: 24 Quellen und weiterhin 17 Claims. Die zwei redundanten 80/20-Aussagen wurden in einem Claim zusammengeführt; ein gesonderter Laktatschwellen-Claim ergänzt. Alle Quellenobjekte enthalten Titel, Autoren-Kurzform, Jahr, Journal, DOI/PMID, Population, Design, Ergebnis, Grenzen, Relevanz, URL und Prüfdatum. Vollständige Metadaten stehen im TypeScript-Register.

| Record | DOI | PMID | Type, population, contribution and limit |
|---|---|---:|---|
| Doherty et al. 2020, marathon determinants | 10.1016/j.jsams.2019.09.013 | 31704026 | Meta-analysis/meta-regression, 85 studies/137 cohorts. Training factors associated with outcomes; largely observational, not causal universal prescription. |
| Seiler & Kjerland 2006, intensity distribution | 10.1111/j.1600-0838.2004.00418.x | 16430681 | Observational, 12 junior XC skiers. Descriptive elite pattern only; not recreational 80/20 rule. |
| Rosenblat et al. 2025, TID IPD network meta-analysis | 10.1007/s40279-024-02149-3 | 39888556 | 13 studies/348 recreational and competitive endurance athletes. No overall POL vs PYR difference on primary outcomes; subgroup results vary by level. |
| Oliveira et al. 2024, POL comparison | 10.1007/s40279-024-02034-z | 38717713 | Systematic review/meta-analysis, 17 studies/437 athletes. Comparisons across multiple sports/outcomes; protocols and zones heterogeneous. |
| Campos et al. 2022, running TID | 10.1055/a-1559-3623 | 34749417 | Systematic review, 20 middle/long-distance studies. Zone allocation varies with HR, lactate, pace, speed and sRPE methods. |
| Molina-Garcia et al. 2022, INTERLIVE wearable VO2max | 10.1007/s40279-021-01639-y | 35072942 | Systematic review/meta-analysis and expert statement of consumer wearables; measurement error and device/population dependence. |
| Kaufmann et al. 2023, HRV thresholds | 10.1186/s40798-023-00607-2 | 37462761 | Systematic review/meta-analyses comparing HRV-derived with ventilatory/lactate thresholds; heterogeneity limits interchangeability. |
| Mølmen et al. 2019, block periodization | 10.2147/OAJSM.S180408 | 31802956 | Systematic review/meta-analysis of endurance training; limited heterogeneous studies, no universal best model. |
| Rosenblat et al. 2021, interval programming | 10.1007/s40279-021-01457-2 | 33826121 | Systematic review/meta-analysis in adult HIIT/SIT time-trial studies; no single optimal recipe across individuals. |
| Meeusen et al. 2013, overtraining consensus | 10.1249/MSS.0b013e318279a10a | 23247672 | ECSS/ACSM consensus; complex differential diagnosis, not app-diagnosable. |
| Fredette et al. 2022, running injuries | 10.4085/1062-6050-0195.21 | 34478518 | Systematic review, 36 prospective studies/23,047 runners; associations with individual parameters conflict. |
| Damsted et al. 2018, load-change injury review | 10.26603/ijspt20180931 | 30534459 | Separate systematic review of four eligible studies; imprecise/limited. Not Fredette. |
| Frandsen et al. 2025, high-risk sessions | 10.1136/bjsports-2024-109380 | 40623829 | Cohort of 5,205 runners/588,071 sessions; single-session spikes associated with overuse injury, weekly ratios differed; observational, not causation. |
| Wang et al. 2023, taper | 10.1371/journal.pone.0282838 | 37163550 | Systematic review/meta-analysis; context-dependent protocols, no guaranteed individual optimum. |
| Thomas, Erdman & Burke 2016, nutrition position stand | 10.1016/j.jand.2015.12.006 | 26920240 | AND/DC/ACSM position stand for athletes; general evidence guidance, not personalized medical nutrition advice. |
| Bennett et al. WMS 2019 update guideline (published 2020), hyponatremia | 10.1016/j.wem.2019.11.003 | 32044213 | Practice guideline for EAH; clinical context, not rigid personalized drinking advice. |
| Walsh et al. 2020/2021 consensus, athlete sleep | 10.1136/bjsports-2020-102025 | 33144349 | Narrative review and expert consensus; sleep needs vary and app data cannot diagnose. |
| Vickers & Vertosick 2016, recreational race times | 10.1186/s13102-016-0052-y | 27570626 | Observational Internet survey of 2,303 recreational runners; race equation error in this sample; self-selection and prediction limits. |
| Keogh et al. 2019, marathon prediction equations | 10.1123/ijspp.2019-0360 | 31575820 | Systematic review, 36 studies/114 equations; heterogeneity and no single best equation. |
| Ribeiro et al. 2021, combined training in soccer | 10.3390/healthcare9081075 | 34442212 | Review of eight eligible soccer studies; varied protocols and outcomes; does not quantify an individual's running load. |
| Malamud & Smukas 2025, concurrent training in team sports/soccer | 10.23736/S0022-4707.24.16357-8 | 39652049 | Review of team-sport/soccer programming; scheduling, volume and recovery matter; no personalized run-distance conversion. |
| Faude et al. 2009, lactate threshold concepts | 10.2165/00007256-200939060-00003 | 19453206 | Review of threshold concepts and endurance assessment; protocol definitions differ. |
| Manresa-Rocamora et al. 2021, HRV-guided training | 10.3390/ijerph181910299 | 34639599 | Methodological systematic review/meta-analysis across sedentary, active and trained populations; methods vary, not a single-reading rule. |
| Scudamore, Barry & Coons 2018, VDOT pace evaluation | 10.1519/JSC.0000000000001942 | 28426511 | Small study (11 NCAA Division I athletes, 9 recreational runners) evaluated time-trial VDOT estimates and interval/threshold paces; group results differed, so this cautions against claiming individual accuracy. |


### Tatsächlich eingesehene Publikationsteile

Für 24 Einträge wurden PubMed-Datensatz und Abstract eingesehen. Beim neu ergänzten Riegel-Originaleintrag wurde der PubMed-Datensatz bibliografisch geprüft; dort ist kein Abstract verfügbar. Eine vollständige Volltextprüfung wird ausdrücklich **nicht** behauptet. Für die unten markierten Quellen existiert ein PMC-Volltextlink, der hier nicht als vollständig gelesen oder bewertet gewertet wurde. Bibliografisch geprüfter Eintrag ohne Abstract: PMID 7235349. Abstracts ersetzen keine vollständige Prüfung von Methoden und Supplementen.

| PMID | eingesehener Datensatz | verifizierbarer Link | Volltextstatus |
|---:|---|---|---|
| 31704026 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/31704026/ | kein vollständig geprüfter Volltext dokumentiert |
| 16430681 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/16430681/ | kein vollständig geprüfter Volltext dokumentiert |
| 39888556 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/39888556/ | kein vollständig geprüfter Volltext dokumentiert |
| 38717713 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/38717713/ | PMC-Volltextlink vorhanden; nicht als vollständig geprüft gewertet |
| 34749417 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/34749417/ | kein vollständig geprüfter Volltext dokumentiert |
| 35072942 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/35072942/ | kein vollständig geprüfter Volltext dokumentiert |
| 37462761 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/37462761/ | PMC-Volltextlink vorhanden; nicht als vollständig geprüft gewertet |
| 31802956 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/31802956/ | kein vollständig geprüfter Volltext dokumentiert |
| 33826121 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/33826121/ | kein vollständig geprüfter Volltext dokumentiert |
| 23247672 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/23247672/ | kein vollständig geprüfter Volltext dokumentiert |
| 34478518 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/34478518/ | kein vollständig geprüfter Volltext dokumentiert |
| 30534459 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/30534459/ | PMC-Volltextlink vorhanden; nicht als vollständig geprüft gewertet |
| 40623829 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/40623829/ | PMC-Volltextlink vorhanden; nicht als vollständig geprüft gewertet |
| 37163550 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/37163550/ | kein vollständig geprüfter Volltext dokumentiert |
| 26920240 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/26920240/ | kein vollständig geprüfter Volltext dokumentiert |
| 32044213 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/32044213/ | kein vollständig geprüfter Volltext dokumentiert |
| 33144349 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/33144349/ | kein vollständig geprüfter Volltext dokumentiert |
| 27570626 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/27570626/ | PMC-Volltextlink vorhanden; nicht als vollständig geprüft gewertet |
| 31575820 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/31575820/ | kein vollständig geprüfter Volltext dokumentiert |
| 34442212 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/34442212/ | kein vollständig geprüfter Volltext dokumentiert |
| 39652049 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/39652049/ | kein vollständig geprüfter Volltext dokumentiert |
| 19453206 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/19453206/ | kein vollständig geprüfter Volltext dokumentiert |
| 34639599 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/34639599/ | PMC-Volltextlink vorhanden; nicht als vollständig geprüft gewertet |
| 28426511 | PubMed-Datensatz + Abstract | https://pubmed.ncbi.nlm.nih.gov/28426511/ | kein vollständig geprüfter Volltext dokumentiert |
| 7235349 | PubMed-Datensatz (bibliografisch; kein Abstract vorhanden) | https://pubmed.ncbi.nlm.nih.gov/7235349/ | kein Abstract; kein vollständig geprüfter Volltext dokumentiert |

### Korrekturen, Entfernung und Ergänzungen
- PMID 31575820 ist Keogh et al. 2019, Prediction Equations for Marathon Performance, nicht Vickers. Vickers & Vertosick ist PMID 27570626 (2016). Die zwei alten Referenzen wurden in die zwei richtigen eigenständigen Quellen aufgeteilt.
- PMID 34478518 ist Fredette et al. (Verletzungsparameter; Publikation 2022), nicht Damsted. Damsted et al. ist eine getrennte Review, PMID 30534459 (2018), mit nur vier eingeschlossenen Studien.
- PMC10354346 / PMID 37462761 ist Kaufmanns Review zu HRV-abgeleiteten Schwellen, nicht die allgemeine HRV-guided-Training-Intervention. Letztere ist separat Manresa-Rocamora et al., PMID 34639599.
- Die Schlaf-Konsensquelle ist PMID 33144349; die zuvor verwendete 33504459 gehört zu einem anderen Fachgebiet.
- Die WMS-Hyponatriämie-Leitlinie ist PMID 32044213; 33587580 ist ein Kommentar, nicht die Leitlinie.
- Quellen-Duplikate zu Doherty (31704026), Frandsen (40623829), taper (37163550), HRV-Schwellen (37462761) und den alten Vickers/Keogh-Zuordnungen wurden bereinigt. Fehlattributierte Referenzen zu Fredette/Damsted wurden getrennt.
- Neu hinzugefügt: Laktatschwellen-Review Faude et al. 2009, PMID 19453206, und korrekte HRV-guided-Interventions-Review Manresa-Rocamora et al. 2021, PMID 34639599.
- Metadaten-Korrekturen: Campos-Review ist 2022 (online 2021); Ernährungspapier führt Thomas/Erdman/Burke und den vollständigen Positionspapier-Titel; die WMS-Quelle ist als Praxisleitlinie klassifiziert (Update 2019, publiziert 2020); Fußball- und POL/PYR-Titel wurden auf Originalangaben korrigiert.
- Stabile Code-IDs bleiben, wo möglich, auch wenn ein alter ID-Suffix ein vorheriges Jahr/Schreibweise enthielt; Titel, DOI, PMID und Jahr sind maßgeblich und korrigiert.

## Geprüfte Claims und Grenzen
| Claim | Basis | Evidence boundary |
|---|---|---|
| Periodization | Review/meta-analysis plus marathon cohorts | Organizes focus; no calendar model universal. |
| Training zones and HR | Running TID review plus lactate concepts | Boundaries depend on protocol; no age-only zone estimates. |
| Lactate threshold | Threshold-concept review | Concepts are not interchangeable; not derived from ordinary activity data. |
| VO2max | INTERLIVE consensus | Wearable estimate is uncertain context, not a direct test/diagnosis. |
| Polarized/pyramidal | Comparative meta-analyses | No universal winner; population and method matter. |
| 80/20 | Descriptive elite cohort and running review | Not a mandatory ratio; time vs session counting and zone method change result. |
| Load progression | Injury reviews and cohort | No universally safe weekly percentage; observed associations are not causal guarantees. |
| Easy/long runs | Marathon meta-regression and intensity cohorts | Volume/long-run measures are associated; no universal distance/easy pace. |
| Tempo/intervals | Interval-programming review | No single recipe is best for every runner. |
| Half/marathon preparation | Prediction studies/review | Forecasts uncertain; conditions and endurance training matter. |
| Recovery/overtraining | ECSS/ACSM consensus and sleep review | No app diagnosis; persistent symptoms may need professional review. |
| Injury prevention | Systematic review and cohort | Multifactorial, mixed evidence; no mileage formula prevents injury. |
| Taper | Meta-analysis | Training volume reduction studied; individual duration/size varies. |
| Nutrition/hydration | Position stand and clinical guideline | General only; no forced fluids or medical plan. |
| Adaptive planning | HRV reviews and sleep consensus | Use multiple quality signals, not one reading; user confirms material change. |
| Football | Soccer combined/concurrent-training reviews | Context-specific; no individual running-load conversion. |
| Training pace | Product limitation | Individual prescriptions and race projections are not implemented. |


### Evidenzgrade

Die Grade bewerten die **konkrete, begrenzte Claim-Aussage**, nicht pauschal die Qualität des Studientyps. Berücksichtigt werden Direktheit, Konsistenz, Populationstransfer, Heterogenität und Bias. **A** bedeutet hier: mehrere passende Quellen oder ein einschlägiger Konsens stützen die vorsichtige Aussage; es bedeutet weder individuelle Gewissheit noch eine Trainingsvorschrift. **B** bedeutet: begrenzte, indirekte, beobachtende oder heterogene Evidenz; der Claim ist deshalb nur Kontext. **H** ist eine Produktgrenze und kein Wissenschaftsgrad.

| Claim-ID | Grad | Begründung der Einstufung |
|---|---:|---|
| periodization-context | A | Mehrere Synthesen/Kohorten tragen die enge Aussage, dass Periodisierung strukturieren kann, ohne ein universelles Modell zu belegen. |
| zones-method-dependent | A | Review der Lauf-Intensitätsverteilung und Schwellenliteratur stützen direkt die Methodensensitivität; keine individuelle Zonengrenze wird behauptet. |
| lactate-threshold-context | A | Die Review untersucht direkt unterschiedliche Schwellenkonzepte; die Claim-Grenze verhindert Austauschbarkeit. |
| vo2-device-uncertainty | A | Expertenstatement und Validierungsliteratur stützen ausdrücklich die Vorsicht bei Wearable-Schätzungen. |
| polarized-not-universal | A | Vergleichende Synthesen beantworten den engen Nicht-Universalitäts-Claim; Populations- und Outcome-Heterogenität begrenzt Stärke. |
| 80-20-descriptive | B | Die bekannte Primärbeobachtung umfasst nur 12 Junior-Eliteläufer; Übertragbarkeit und Zonenmethoden sind begrenzt. |
| progressive-load-individual | B | Verletzungsdaten sind überwiegend beobachtend und widersprüchlich; sie stützen Vorsicht, keine sichere Prozentregel. |
| long-run-context | B | Leistungsassoziationen und Elite-Intensitätsdaten sind indirekt und keine Kausal- oder Freizeitläufer-Prescription. |
| intervals-individual | A | Eine systematische Review/Metaanalyse untersucht Programmierungsmerkmale; die Claim-Aussage bleibt auf fehlende Einheitslösung beschränkt. |
| race-preparation-cautious | B | Prognosegleichungen zeigen heterogene Stichproben und Fehler; sie stützen Unsicherheit statt individuelle Garantie. |
| recovery-overtraining | A | Konsensus und Schlafempfehlungen stützen allgemeine Vorsicht, aber keine App-Diagnose. |
| injury-not-single-factor | A | Mehrere Reviews dokumentieren multifaktorielle, gemischte Zusammenhänge; der Claim behauptet keine Präventionswirkung. |
| taper-reduce-load | A | Die Metaanalyse untersucht Taper-Interventionen; die Aussage bleibt auf den untersuchten Lastabbau und Kontextgrenzen beschränkt. |
| nutrition-individual | A | Positionspapier und klinische Leitlinie stützen allgemeine Sicherheitsgrundsätze, nicht individuelle Verordnungen. |
| adaptive-signal-quality | B | HRV- und Schlafliteratur ist methodisch heterogen; sie stützt ein Unsicherheits-/Mehrsignal-Prinzip, keine konkrete Anpassungsformel. |
| football-load | B | Die Fussballreviews sind sportartspezifisch und heterogen; sie stützen nur die Einordnung als zusätzlicher Kontext. |
| pace-no-prescription | H | Produktgrenze/Heuristik: VDOT-Bereiche sind modellbasierte Schätzungen, keine individuell validierten Zonen oder gemessene Schwellen. Die kleine VDOT-Evaluation (Scudamore et al., n=20) begründet Vorsicht, keine Genauigkeitsgarantie. |

## Themenabdeckung und offene Lücken
Abgedeckt sind Periodisierung, progressive Last, aerobe Belastung und Zonen, Herzfrequenz, VO2max, Laktatschwelle, POL/PYR und beschreibendes 80/20, Easy-/Long-Run-Kontext, Tempo/Intervalle, Halb-/Marathon, Erholung und Schlaf, Taper, Verletzungsgrenzen, Kohlenhydrat-/Sporternährung und Hydratation, Fußball sowie adaptive Signale.

Offen bleiben direkte belastbare Freizeitläufer-Experimente zu idealer Easy-Run-Pace, eine allgemein gültige Methode persönlicher Schwellenmessung, quantitatives Fußball-zu-Laufbelastungs-Mapping und eine universelle Regenerationswoche. Die Phase-6.10.8-Pace-Engine verwendet deshalb klar gekennzeichnete Produkt-Modellannahmen mit konservativem Daten-Gate und Sprechtest/RPE-Fallback; sie behauptet keine individuelle Validierung und füllt fehlende Messwerte nicht auf.

## Suche und Datenqualität
Die Suche ist lokal und deterministisch. Sie normalisiert Wörter, prüft ganze Wortfolgen und begrenzte Flexions-/Kompositaregeln; beliebige Teilstrings erzeugen keine Treffer. Ein gepflegtes Aliaslexikon ordnet deutsche und englische Begriffe konkreten Themen und Claim-IDs zu. Mehrere erkannte Themen bleiben getrennt auffindbar; Unbekanntes liefert keine Treffer. Es gibt keine externe KI-API.

Datenqualität trennt Herkunft (user/activity/garmin/unknown), gemeldetem Status (measured/estimated/missing), Vorhandensein, Plausibilität, Aktualität und Widerspruch. Zusätzlich weist jeder Wert deterministisch eine Empfehlungsnutzung zu: trusted, context_only oder unusable. Nur plausible, frische, als measured markierte Garmin-/Aktivitätswerte mit bekannter Herkunft und Zeitstempel können trusted sein. Fehlende/inkonsistente Qualität, undefinierte oder ungültige Werte und Konflikte sind unusable; unbekannte Herkunft, Selbstangabe, Schätzwerte, fehlende Zeitstempel und veraltete Werte bleiben höchstens context_only. Dies ist informativ und ändert keine Pläne. Fehlend/null bleibt fehlend; negative Werte, NaN/Infinity, unrealistische Zahlen, Zukunftsdatum, veraltete Werte und Konflikte werden markiert. Messbereiche sind technische Plausibilitätsfilter, keine medizinischen Grenzwerte. Unterstützte Kennzahlen umfassen Distanz, Dauer, Pace, Herzfrequenz, Kadenz, Kalorien, Wettkampfzeit, VO2max, HRV und Schlaf. Keine nicht verfügbaren Garmin-/Gesundheitswerte werden ergänzt.

## Architektur und Rollout
Typed registry und bounded retrieval bleiben im Repository; Claims führen stabile Source-IDs und Regel-IDs. Versionierung und Metadaten können später als RAG-Input dienen, aber Embeddings, Vektordatenbank, LLM, externe Verarbeitung und automatische Planänderung sind nicht Teil dieser Phase. Der bestehende deterministische Planer bleibt autoritativ; bei fehlender/ungültiger Evidenz entsteht keine Ersatzempfehlung.

## Abnahme
Automatisierte Tests prüfen Eindeutigkeit von IDs und DOI/PMID, Quellenverknüpfungen und Metadaten, Claim-Grenzen, Deutsch/Englisch-Retrieval, falsche Teilstrings, unbekannte Suche, Vertrauensstufen und inkonsistente Datenqualität sowie unveränderte Planobjekte. Den jeweils aktuellen CI- und Preview-Stand zeigt PR #37. Authentifizierte physische Mobilgeräte-Abnahme bleibt separat; Browser-Viewport-Tests ersetzen kein echtes Android-/iOS-Gerät.
