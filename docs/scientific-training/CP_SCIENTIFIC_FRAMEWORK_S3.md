# Coach Peki Scientific Training Framework 1.0
## S3 – Scientific Training Rulebook (Entwurf 1.0)

**Datum:** 17.12.2026, Europe/Zurich
**Status:** Konzept vollständig zur fachlichen Prüfung; keine Implementierungsfreigabe.

Grundlagen: [S1 Quellenprüfung](https://chatgpt.com/library?file_id=libfile_fde3_f-9962063c59008191a5e62b6fd648bd4c_96eca8783a088191ae8a34ecd37ee98a&account_id=personal) und [S2 vertiefter Quellenbericht](https://chatgpt.com/library?file_id=libfile_fde3_f-b195670cea708191982abb01172d8170_96eca8783a088191ae8a34ecd37ee98a&account_id=personal). Beide Berichte wurden erneut gelesen. Bezug: Draft PR #69, S1-Stand 63bacb453f24ce52dea18c86873b541e6ef272a7, Engine 1.1.0; kein neuer Live-Repository-Audit. Das Rulebook folgt der am Ende von S2 vorgeschlagenen Phaseneinteilung (S3 integriert Coaching-Praxis und Entscheidungsregeln, S4 Workoutbibliothek, S5 Adaptation, S6 Validierung). S1 hatte diese Themen noch auf sieben Phasen verteilt; die Änderung ist eine Arbeitsorganisation, kein geänderter Produktumfang.

## 1. Leitentscheidung

Coach Peki ist ein regelbasierter, erklärbarer Trainingsplaner für erwachsene Freizeitläufer mit 5-km-, 10-km-, Halbmarathon- oder Marathonziel. Kein medizinisches Diagnose-, Rehabilitations- oder Freigabesystem; keine Jugend-/Ultraspezialisierung in Framework 1.0. Kein Leistungsversprechen. Ein guter Plan ist durchführbar, abwechslungsreich, am tatsächlichen Trainingszustand orientiert und adaptierbar. Nicht jeder Plan muss intensive Einheiten enthalten. Die App soll allerdings nicht mehr wegen einer fehlenden optionalen Antwort dauerhaft alle angemessenen Qualitätsreize sperren.

**Prioritäten in strikter Reihenfolge:** Sicherheit → Datenintegrität → Belastungsverträglichkeit → Kalender/Erholung → Ziel und Spezifik → Verteilung/Dosis → Variation → Nutzerpräferenz. Gamification beeinflusst diese Reihenfolge nicht.

**Kennzeichnung:** E = empirischer Befund; K = fachlicher Konsens/Coaching-Praxis; H = Produktheuristik oder technischer/integritätsbezogener Guard. Rxx referenziert die Anforderungen aus S2. TR-xx = prüfbare S3-Regel. Alle konkreten Zeitfenster, Zahlen, Kategorien und Grenzwerte dieses Dokuments sind H, sofern nicht ausdrücklich als beobachtete E bezeichnet. H bedeutet nicht „nachgewiesene sichere Trainingsdosis“. H-Konfigurationen werden versioniert, nicht aus Zielzeit, Level oder KI-Text dynamisch erfunden. Fachliche Freigabe für Sicherheitscopy und Dosisparameter erforderlich.

## 2. Coaching-Praxis: ergänzender Vergleich, keine Übernahme proprietärer Pläne

| Quelle | Geprüfter Praxisansatz | Nutzbare Idee für CP (K/H) | Nicht übernommen |
|---|---|---|---|
| [Hal Higdon, Novice 1 Marathon](https://www.halhigdon.com/training-programs/marathon-training/novice-1-marathon/) | öffentliches Anfängerprogramm mit langsam aufgebauten langen Läufen, Entlastungswochen und Taper | unkomplizierter Basisplan, flexible Regeneration; Anfänger dürfen ohne harte Intervalle trainieren | fixer 18-Wochen-Kalender, 20-Meilen-Pflicht, starre dritte Woche |
| [Boston Athletic Association, Marathon Training](https://www.baa.org/races/boston-marathon/info-for-athletes/boston-marathon-training/) | mehrere Leistungs-/Erfahrungsstufen; unterschiedliche Reizarten und Tempoorientierung | Workouttypen abhängig von Basis und Ziel auswählen | Tabellen oder ganze Trainingspläne, Zielzeit als ungeprüfte Leistungsfähigkeit |
| [V.O2, Training Definitions](https://vdoto2.com/learn-more/training-definitions) | unterschiedliche Trainingsintensitäten und Zweck; lockere Pace an Fitness und Bedingungen anpassen | ein eigener Belastungszweck pro Workout und flexible Pace-Orientierung | proprietäre Pace-/VDOT-Tabellen, exakte Rechenformeln ohne Validierung |
| S1 – Pfitzinger/Douglas, Fitzgerald, Canova, NYRR | als Praxisreferenzen inventarisiert | Marathon-Spezifik, locker dominierende Verteilung und Variation als zu prüfende Ideen | keine Aussage, dass vollständige Bücher/Programme geprüft oder Methoden wissenschaftlich überlegen seien |

Die drei öffentlichen Coachingseiten wurden in S3 gezielt nachgeschlagen. Die übrigen Praxisreferenzen aus S1 wurden nicht als neue Quellen vertieft. Kein vollständiges Coachingliteratur-Review. Evidenzbasis bleibt S1/S2; kein Kopieren bestehender kommerzieller Trainingsprogramme.

## 3. Eingaben und Datenvertrag

| Feldgruppe | Muss / optional | Semantik und Fallback |
|---|---|---|
| Ziel | Distanz, Zieltag, mindestens ein verfügbarer Tag | optional Zielzeit, als Wunsch getrennt; vergangene/ungültige Termine ablehnen |
| Profil/Sichtbarkeit | Nutzungsscope Erwachsene, Trainingsbasis bestätigen | keine geschlechts- oder BMI-basierten Automatiksperren; sensible Daten minimieren |
| Historie | tatsächliche Aktivitäten, sofern vorhanden | eindeutige ID, Quelle, Startzeit, lokale Datumsschlüssel, Sport, Dauer, Distanz; geplante Einheiten separat |
| Selbstbericht | optional übliche Laufhäufigkeit, Wochenumfang, längster Lauf, Kontinuität und Unterbruch | fehlend = unbekannt; Datum/Frische und Konflikt mit Beobachtung dokumentieren |
| Leistung | optional valide Wettkampf-/Testreferenz mit Datum, Distanz, Zeit, Kontext | alte/unklare Referenz als veraltet/unsicher; keine Marathon-Pace nur aus Zielzeit |
| Tagesform | strukturierte freiwillige Rückmeldung: fit/normal/müde/sehr müde/unbekannt, Beschwerden und Warnsymptome | vor empfohlenem Qualitätsreiz aktuelle Rückmeldung verlangen, wenn Risiken/fehlender Kontext; unbekannt nicht positiv |
| Sportkalender | tatsächliche und geplante Fussball-/Krafttermine mit Belastungsklasse | bei Match standardmässig hohe Last; bei unklarer Trainingsintensität konservativ und nachfragen |
| Wearable | optional HR, HRV, VO₂max, Splits mit Herkunft und Qualität | nur Kontext, keine Freigabe; fehlende Splits ≠ keine Intensität |
| Planintegrität | planId, engineVersion, configVersion, sessionId, Zustand und Verknüpfungen | historisch unveränderlich, Vorschau vor Migration; keine Produktionsänderung in S3 |

### Drei getrennte Zustandsachsen

- **Basisstatus:** unknown, introductory, returning, established. Zusätzlich experienced nur bei bestätigter längerfristiger spezifischer Ausdauerbasis; keine automatische Einstufung aus einem schnellen Lauf. Nicht mit „Anfänger/Profi“ als Personenlabel verwechseln.
- **Datenvertrauen:** für Umfang, Pace, Erholung separat (unknown/limited/supported); Quellen und Begründung speichern. Hohe Umfangskonfidenz bedeutet nicht verlässliche Pace oder Gesundheit.
- **Belastungsbereitschaft:** stopEmergency, stopMedical, hold, reduced, normal, unknown. Durch explizites Feedback und Sicherheitskontext bestimmt, nicht durch GPS-Pace oder EXP.

Ein erfahrener Nutzer ohne Garmin kann mit plausibler, aktueller Selbstauskunft einen geeigneten Plan erhalten. Ein Nutzer mit vielen Garmin-Läufen und Beschwerden kann trotz guter Datenkonfidenz gesperrt sein.

## 4. Sicherheitszustandsautomat

### TR-01 – Safety Gate (P0, S2 R01–02, R16)

**Referenzen:** S1 Meeusen/Overtraining Consensus ([DOI](https://doi.org/10.1249/MSS.0b013e318279a10a)), S2-14 Saw, S2-16 George, S2-25 ACSM. ACSM [Original-Screening](https://www.exerciseismedicine.org/assets/page_documents/EIM%20exercise%20preparticipation%20screening.pdf) und [AHA Warnzeichen](https://www.heart.org/en/about-us/heart-attack-and-stroke-symptoms) erneut nachgeschlagen. K: Warnzeichen und medizinischer Abklärungsbedarf; konkrete App-States H. Keine medizinische Triage nach freiem Text oder Wearable.

| Status | Beispiel / strukturierte Eingabe | Verhalten |
|---|---|---|
| stopEmergency | akute Brustbeschwerden mit möglichem Notfall, schwere Atemnot, Ohnmacht/akute neurologische Warnzeichen | kein Training empfehlen, bestehende Trainingsaufforderung deaktivieren, lokale Notfallhilfe empfehlen; keine Diagnose |
| stopMedical | belastungsabhängige Warnsymptome, medizinisch nicht abgeklärte relevante Beschwerden oder ärztliches Trainingsverbot | keine Trainingsempfehlung fortsetzen; geeignete Abklärung vor Rückkehr empfehlen; nie automatische Freigabe nach Zeitablauf |
| hold | Schmerz beeinflusst Bewegung, neue starke oder zunehmende Schmerzen, unklarer Beschwerdezustand | kein anspruchsvoller oder gesteigerter Reiz; bei Bewegungseinschränkung Training aussetzen, Abklärung empfehlen; keine automatische Reha |
| reduced | sehr müde/ungewöhnlich erschöpft ohne Warnzeichen, deutlich schlechtere Erholung | keine intensive oder verlängerte Einheit; Erholung oder Aussetzen, erneute aktuelle Rückmeldung |
| unknown | aktuelle Einschätzung fehlt oder Angaben widersprüchlich | Rückfrage; keine automatische Steigerung oder Freigabe anspruchsvoller Einheit aus fehlendem Feedback. Bei fehlenden Wearables alleine nicht sperren. |
| normal | keine gemeldeten Warnzeichen/erheblichen Beschwerden, passende Belastungsbasis und aktueller Kontext | normale Planungsprüfung, keine medizinische Freigabebehauptung |

**Priorität:** stopEmergency > stopMedical > hold > reduced > unknown > normal. Bei mehreren Signalen strengsten Zustand verwenden. Persönliche Schmerzzahl ist keine medizinische Diagnose. Wiederholte oder zunehmende Beschwerden: kein ständiges Herabstufen mit fortgesetzter Laufaufforderung. Medizinische Texte und international lokalisierte Notfallinformationen müssen fachlich geprüft werden, bevor nutzerseitige Veröffentlichung erlaubt ist.

**Geltung:** initiale Planerstellung, Vorschau, Übernahme, automatisches Adaptieren und Aufruf einer Einheit; bestehende historische Buchungen bleiben unangetastet. Kein Bot-Chat, Level oder „trotzdem weiter“ darf medizinisch begründetes Gate überschreiben. Nutzer können tatsächliche Aktivitäten unabhängig protokollieren; das ist keine Trainingsempfehlung.
**Test:** Warnsymptom + perfekter Garmin-Wert → Stop; Müdigkeit + Wettkampf morgen → kein intensiver Nachholreiz; fehlendes HRV + sonst gewöhnliches Feedback → keine Sperre allein deshalb.

## 5. Datenqualität, Athletenbasis und Intensitätsberechtigung

### TR-02 – Historie deduplizieren und normalisieren (R05, R10)

Nur tatsächliche, plausible und eindeutige Aktivitäten verwenden. Quelle Garmin, Screenshot oder manuell ist unabhängig vom EXP-Buchungsstatus; ein bereits per Screenshot erfasster Garmin-Lauf darf nicht zweimal als Training zählen. Exact-match/gesicherte Verknüpfung vor Berechnung. Unscharfe Dubletten kennzeichnen, bei Unsicherheit nicht automatisch addieren. Keine künstlichen Nullwochen bei fehlender Abdeckung. Zeitzone des Nutzers im Scope 1.0 Europe/Zurich wie aktuelle App; lokale Kalendertage, genaue Zeitstempel für Abstände, Sommerzeit beachten. Test: gleicher Lauf zwei Quellen → einmal; negativer Wert → invalid, nicht 0.

### TR-03 – Umfangsmerkmale (R05, R10)

Am Planstichtag nur vorher tatsächlich abgeschlossene Läufe verwenden. Rollierende 7-/28-/30-Tage-Zeiträume mit dokumentierten lokalen Tagesgrenzen, kein zukünftiges Leck. Unterbrechung als Abstand zum letzten verlässlichen Lauf; unbekannter Importumfang ≠ Pause. 

- W7: tatsächliche km, Laufminuten und Anzahl in den letzten 7 abgeschlossenen Kalendertagen; heutige bereits abgeschlossene Läufe separat in der Kalenderprüfung.
- Vier 7-Tage-Blöcke: W0…W3, gültige Abdeckung pro Block; Mittel/Median nur mit vollständiger Abdeckung oder ausdrücklich als beobachteter, unvollständiger Wert markiert.
- L30: längster tatsächlich abgeschlossener, plausibler Lauf in letzten 30 Tagen inkl. heute vor Planstichtag; identische Datumsgrenzen bei Vergleich; als Distanz plus Dauer anzeigen. Wettkampfausreisser, Fehler und fehlende Trainingstoleranz ausdrücklich markieren, nicht stillschweigend als normale Long-Run-Freigabe verwenden.
- Qualitätsminuten: nur geplante strukturierte Abschnitte bzw. tatsächlich nachgewiesene Dauer/Intensität, sonst unknown. Easy/Quality-Kategorien sind keine exakt gemessene Zonenzeit.
- Fussball/Kraft separat in Minuten, Session-RPE und Kalenderstärke; keine Addition der km zwischen Sportarten.
- Abdeckung: beobachtete aktive Wochen != Anzahl lückenlos erfasster Wochen. Die Engine darf nicht aus einer leeren Woche ableiten, dass sicher kein Sport betrieben wurde.

### TR-04 – Vertrauen und Trainingsbasis (R05, R09)

H-Kandidat für S4/S5: vier Wochen Beobachtungsfenster; mindestens drei davon mit jeweils ≥2 plausiblen Läufen als Hinweis auf regelmässiges Lauftraining, sofern die Historie repräsentativ ist und keine widersprüchliche Angabe/Pause vorliegt. Das ist ein **Hinweis**, keine zwingende Schwelle für Freigabe oder Eignung. Selbstbericht über aktuelle stabile Basis darf alternativ berücksichtigt werden; widersprüchliche Beobachtungen → Rückfrage/konservativer Plan. Für Qualitätsreiz zusätzlich aktuelle Verträglichkeit, Ziel, angemessene Dauer, verfügbare Tage und Sicherheit erforderlich. Kein Mindesttempo, keine Pflicht zu 15 km/Woche oder 6/12 Erfahrungswochen aus alter Engine übernehmen. Ein guter 5-km-Test allein beweist keine Marathonbasis. 
**Konkrete Beispiele:** 18 verlässliche Läufe über sechs Wochen und leeres Wochenfeld → beobachtete Konsistenz auswerten, mögliche established-Einstufung, erneute Fitness-/Bereitschaftsprüfung; zwei sporadische schnelle Läufe → keine automatische Qualitätsfreigabe; keine Historie aber aktuelle konsistente Selbstauskunft → supported/limited je nach Bezug, nicht dauerhaft blockieren.

### TR-05 – Eligibility Entscheidung (R06, R09)

| Profil | Geeignete Ausgangsoption | Qualität |
|---|---|---|
| unknown / Widerspruch | Baseline erfragen; vorsichtiger Einstieg ohne steigende Last | bis Klärung zurückstellen |
| introductory | Geh-/Laufoption, lockere Dauer, Erholung | keine Pflicht; erst nach bestätigter Verträglichkeit ggf. kontrollierte Einführung |
| returning ohne Verletzung | aktuelle Basis neu erheben, bekannte niedrigere Last | keine automatische Wiedereinsetzung früherer Qualität |
| returning nach Verletzung/ärztlichem Stop | separate fachliche Rückkehrentscheidung | keine automatisierte Rehabilitation oder Freigabe |
| established / experienced, normal, Kalender passend | spezifische lockere und längere Einheiten, passende Qualität | kann aus Bibliothek gewählt werden, nicht starr jede Woche |
| jedes Profil + Safety-/Kalenderkonflikt | geringere Belastung, ggf. aussetzen | Gate geht vor |

H als Kandidat für Standardmodus: maximal eine neue anspruchsvolle Laufqualitätseinheit pro Siebentagesfenster beim erstmaligen Einführen; weitere Qualitätsdosis nur bei fachlich freigegebenem S4-Template und stabiler Basis, nie durch automatisches Auffüllen. Keine Pflicht zu einem Intervall in jeder Woche. Wenn Trainingsfenster oder Basis fehlt, begründen.

## 6. Trainingszwecke, Pace und Messung

### TR-06 – Einheitentypen und Vertragsfelder (R06, R07)

| Typ | Primärzweck | Einstufung |
|---|---|---|
| easy | aerobe Grundlagenausdauer | locker |
| recovery | niedriger zusätzlicher Reiz, wenn sinnvoll | locker, kein Ersatz für notwendigen Ruhetag |
| longEasy | distanzspezifische Ausdauer, Dauerverträglichkeit | anspruchsvoll abhängig von Dauer, Basis und Kontext |
| strides | kontrollierte kurze Beschleunigungen, Koordination | dosierte Zusatzlast; kein Maximalsprint |
| thresholdContinuous | nachhaltiger kontrollierter zügiger Reiz | Qualität |
| thresholdIntervals | Schwellenarbeit mit definierten Pausen | Qualität |
| aerobicIntervals | längere/kürzere kontrollierte schnelle Abschnitte mit Erholung | Qualität |
| racePaceSegments | spezifisches Tempo anhand aktueller Fähigkeit | je nach Dauer/Intensität Anspruch; kein Wunschtempo erzwingen |
| progression | kontrolliertes allmähliches Steigern innerhalb Einheit | je nach Schlussabschnitt Qualität |
| race | Wettkampf, als Ereignis | hohe Last; nicht Training |
| rest | Erholung ohne Laufauftrag | kein Aktivitäts-/EXP-Zwang |
| walkRun | alternative Einstiegseinheit | individuell, nicht für medizinische Reha |

Workoutvertrag: eindeutige ID, Typ, Begründung, Phase, Belastungsklasse (low/demanding/high/unknown), Zielanstrengung mit definierter Skala, optional Pace-Band und Herkunft, Warm-up, Hauptarbeit, Pausen (aktive Erholung oder Ruhe), Cool-down und optionale leichtere Alternative. Gesamtzeit und Gesamtdistanz inklusive Ein-/Auslaufen (keine Doppelzählung) berechnen oder als Range explizit kennzeichnen. Bei Pace unbekannt Zeit/RPE nutzen und daraus keine angeblich exakte Distanz ableiten. Kein Maximalsprint, Double Threshold oder Eliteblock als Standard. Detaillierte Dosen und Ausführungsvoraussetzungen in S4.

### TR-07 – Pace- und Intensitätsorientierung (R07, R08)

**E:** S1 Faude/Scudamore, S2-18 Bok. Drei-Zonen-Zeit, Garmin-Zonen und subjektive CR10-Skala sind unterschiedliche Messmodelle. Kein fixes Mapping aus Durchschnittspace zu physiologischen Schwellen.

Priorität für Pace: geeignete aktuelle Wettkampf-/Testreferenz mit Distanz und Kontext → verlässlich beobachtete, vergleichbare Läufe mit Leistungs-/Belastungsangabe → vorsichtige, vom Nutzer bestätigte Orientierung → keine Pace-Vorgabe. Wunschziel ausschliesslich Kontext. Jüngeres Datum alleine genügt bei Hitze, Steigung, ungewöhnlicher Belastung oder fragwürdiger Distanzmessung nicht. H-Kandidat: Referenz älter als 8 Wochen als „erneut prüfen“ markieren (kein automatisches Verfallsdatum physiologischer Fähigkeit); nach relevanter Pause unabhängig vom Alter revalidieren. Keine falschen numerischen Konfidenzintervalle. Pace-Band nie enger darstellen als dessen Datenbasis trägt.

Produkt-Skala 0–10 mit klaren sprachlichen Ankern, z.B. 0 Ruhe, 10 maximal; orientierende lockere Sprechtest-Anweisung (Unterhaltung möglich), kontrolliertes zügiges Tempo und höhere, aber nicht maximal erzwungene Anstrengung. Exakte Workout-RPE-Spannen als K/H in S4 festlegen, nicht aus Borg 6–20 direkt umrechnen. Session-RPE = Rückblick auf ganze Einheit, nicht momentane Ziel-RPE. Bei unerwartet hoher Anstrengung Belastung reduzieren/aussetzen, nicht Pace durchziehen; Warnzeichen → TR-01. Kein Herzfrequenz-Zonenmodell generieren aus fehlender HFmax oder pauschaler Altersformel als präzise individuelle Schwelle.

### TR-08 – Intensitätsmix und Variation (R08, R09)

Lockere Läufe dominieren als Default (K/E aus S1/S2; kein harter 80/20-Prozenttest). Vergleiche geplante Zeit in Belastungsklassen und Anzahl anspruchsvoller Einheiten separat. Variante PYR/POL ist kein Nutzerzwang. Wenn mehrere zugelassene Qualitätstypen zum Ziel und zur Phase passen, wähle variationserhaltend nach bereits absolviertem Reiz und Erholung, nicht zufällig und nicht starr identisches 3×5-min-Template. Progression einer geeigneten Einheit darf Wiederholung eines Templates einschliessen – Variation nicht erzwingen, wenn Wiederholung sinnvoll ist. Jede Woche und jeder Plan mit null Qualität erhält bei Leistungsziel einen maschinenlesbaren Grund (z.B. basis_pending, safety_hold, congested_calendar, recovery_phase) und überprüfbaren Neubewertungszeitpunkt; kein silent form gate.

## 7. Kalender, Long Run und Lastprogression

### TR-09 – Belastungskalender (R03, R13–15)

Demanding/high: anspruchsvolle Laufqualität, belastender Long Run (auch wenn Pace locker), intensive Fussball-/Kraftaktivität, Wettkampf. Unknown relevante Last konservativ einstufen oder Rückfrage. Keine benachbarten harten Kalendertage für neu durch CP geplante anspruchsvolle Einheiten (H). Gilt auch Sonntag/Montag und geplante Einheiten vor fixen späteren Spielen. Ein Match und ein zweiter fixierter Sporttermin können bereits kollidieren: CP ändert externe Termine nicht still, zeigt Konflikt und plant keine zusätzliche anspruchsvolle Laufeinheit in direkter Nachbarschaft. Nutzerprioritäten abfragen. Mehrere fixe harte Tage sind keine Lizenz zum Stapeln weiterer Laufreize. Nach Match erneute aktuelle Erholungsprüfung; kein automatischer Grünstatus nach 24/48/72 Stunden.

S2 Silva/Goulart/Cross/Randers zeigen heterogene Erholungs- und Leistungsreaktionen. H-Kandidat: bei gedrängtem Kalender lieber eine Qualitätseinheit entfallen lassen als direkt vor/nach schwerem Long Run oder Spiel einplanen; kein universeller maximaler Wochenwert wissenschaftlich bekannt. S5 definiert Konfliktauflösung und Priorität im Detail.

### TR-10 – Einzeldistanzsprung (R10)

E: [Frandsen 2025](https://doi.org/10.1136/bjsports-2024-109380), erneut Originalabstract geprüft. Beobachtete Assoziation für Einzeldistanz >10 % gegenüber längstem Lauf der vorherigen 30 Tage. Nicht dasselbe wie 10%-Wochenregel. H-Vorschlag: Warn-/Revisionsgrenze exakt >10 %, keine Sicherheitszusage.

Berechnung: wenn L30 > 0 und repräsentativ, und Kandidatendistanz einschliesslich Warm-up/Cool-down bekannt, dann ratio = Kandidat / L30; ratio > 1.10 → review_required. Beispiel 20 km Referenz, 22 km → kein Trigger dieser Regel allein; 22.1 km → Trigger (rechnen intern ungerundet); keine Aussage „22 km sicher“. Bei fehlendem/0 L30 oder distanzunbekannter Einheit → unknown/reference_needed, Dauer und aktuelle Basis prüfen. Wettkampf ist Ausnahme nur für Darstellung als Ziel: Distanz nicht verkürzen, aber Vorbereitungslücke anzeigen, keine Startfreigabe versprechen.
Automatische Trainingssteigerung oberhalb Warnschwelle im Standardmodus nicht übernehmen; Alternative innerhalb aktuellem Last-/Dauerkontext oder manuelle fachliche Prüfung. Nicht künstlich eine lange Einheit in zwei harte Läufe am selben Tag teilen. Historische einmalige Ausreisser nicht als Freifahrtschein.

### TR-11 – Long-Run-Guard (R04, R11)

H-Hard-Guard für normale Marathon-Trainingsläufe: Gesamtdistanz <42.195 km; Renntag eigener Eventtyp. Das ist nur eine äusserste Softwarefehler-Barriere und ausdrücklich kein erlaubtes Trainingsmaximum. Zusätzlich muss **vor Freigabe** ein individuell niedrigerer Distanz- UND Dauerdeckel aus S4-Konfigurationsprofil, tatsächlicher Basis und Kalender geprüft werden. Wenn die individualisierte Konfiguration nicht vorliegt, nicht mit der äussersten Grenze planen: nur vorhandene bestätigte Basis oder vorsichtige Zeitoption, sonst Rückfrage. Normale Long Runs nicht anhand einer Mindestquote der Zieldistanz definieren; bei 5-/10-km/HM-Zielen kann ein langer Lauf die Renndistanz überschreiten, sofern Basis und Dosis passen. Für Marathon gilt explizit kein automatisches Überschreiten der Renndistanz. Kein universeller 3-Stunden-/32-km-Deckel aus S2 ableitbar. S4 legt überprüfbare Kandidatenobergrenzen nach Niveau/Dauer und deren Fallback fest. Historischer 23-km-Lauf erlaubt nicht automatisch 23 km und verpflichtet auch nicht dazu. Bei geplanten schnellen Abschnitten Long Run als Qualität/hohe Last behandeln.

### TR-12 – Wochenprogression (R10–12)

E: S1 Fredette/Damsted, S2 Buist/Ramskov – keine universelle präventive Wochensteigerungsformel. H: nicht gleichzeitig mehrere Dosisachsen (Gesamtdauer, Distanz, Qualität, Frequenz, längster Lauf) bewusst erhöhen, ausser S4-freigegebene begründete Progression und tolerierte Basis. Unklare oder schlechte Rückmeldung/fehlende Abdeckung → keine automatische Steigerung; geplantes „Peak“ ist kein Ist-Wert. Keine Prozentrechnung von null. Keine Lastvervielfachung, um Zielumfang in verbleibende Zeit zu pressen; stabilisieren, ggf. reduzieren, Zielalternativen nennen. Absolute Belastungswerte immer zusammen mit Prozentänderung beurteilen. Neue Trainingsart zuerst als eigenständige Änderung behandeln, nicht zusätzlich zum ohnehin gesteigerten Wochenumfang einfügen.

## 8. Ziel- und Phasensteuerung

### TR-13 – Wettkampfspezifik (R06, R07, R12)

| Ziel | Basis | Aufbau | Spezifisch | Qualitätsauswahl (keine Pflicht) |
|---|---|---|---|---|
| 5 km | easy, dosierte Dauer | aerobe Kapazität und kontrollierte Beschleunigung | toleriertes 5-km-bezogenes Tempo | aerobicIntervals, threshold, strides |
| 10 km | easy + langer Lauf entsprechend Basis | aerobe und Schwellenarbeit | nachhaltiges aktuelles 10-km-Tempo | threshold, aerobicIntervals, racePaceSegments |
| HM | Ausdauerbasis | längere tolerierte Einheiten, Schwelle | nachhaltige HM-Abschnitte | threshold, progressions, racePaceSegments |
| Marathon | Dauerverträglichkeit | individuell lange Läufe, kontrollierte Qualität | spezifische nachhaltige Abschnitte | racePaceSegments, threshold, ggf. aerobicIntervals |

Zeitliche Phasen: base → build → specific → taper → postRace; ggf. introductory/reentry vor base. Saison-/Trainingsphase wird nach Basis, Renndatum, verträglicher Last, verfügbarer Zeit gewählt. Keine Mindestdauer zur automatischen Ausschaltung von Qualität wie alte 8-Wochen-Schwelle. Wenn kein plausibler Aufbau möglich ist, nicht in spezifisches Training springen; Ziel/Datum überdenken. Genaue Phasen- und Dosisfenster S4, keine medizinisch validierten Wochenzahlen.

### TR-14 – Entlastung, Taper und Rückkehr (R01, R12)

K: Entlastung bei Bedarf und vor Wettkampf; E S1 Wang, S2 Bosquet. Nicht blind 3:1-Zyklus oder exakt zwei Wochen mit fixer Volumenreduktion. H-Kandidat für S4-Taperfenster: 5/10 km ungefähr letzte 5–10 Tage, HM 7–14 Tage, Marathon 14–21 Tage; nur als zu überprüfender Planungsparameter, nicht als Pflicht oder validierte distanzspezifische Regel. Ziel ist Reduktion gegenüber verträglicher bisheriger Last, keine neuen intensiven Reize, vertraute kleine Reize nur wenn passend. Bei unzureichender Basis nicht künstlich vorher aufbauen. Nach Wettkampf Erholung und Feedback abwarten, keine automatisch harte Einheit aus Kalenderdatum. Nach Pause normale Rückkehr vs medizinisch bedingte Rückkehr trennen.

## 9. Adaptation, Fussball und Integrität

### TR-15 – Sportbelastung separat (R13–15)

match = hohe Last, training = aus dokumentierter Intensität oder conservative unknown, techniqueLight = niedrig nur bei bestätigter leichter tatsächlicher Belastung, lowerBodyStrength = abhängig von Art/Intensität; Eingaben und Änderungen nachvollziehen. Min × session-RPE (AU) als optionaler interner Lastkanal (S2 Foster), niemals km-Äquivalent, keine mechanische Gewebelast, keine Verletzungsrisikoprognose. Daten unbekannt → kein numerischer Ersatz. Bei Konflikt Match + zwei intensive Trainings + Long Run: Prioritäten anzeigen; ggf. zusätzliche Qualität auslassen, Laufumfang entsprechend Basis begrenzen oder Ziel anpassen. Eine lange lockere Einheit ist nicht automatisch unbelastend. Kein Fussballtermin wird durch CP gelöscht.

### TR-16 – Adaptive Entscheidung (R16–17)

Auslöser: tatsächliche Aktivität, aktualisiertes Feedback, Unterbruch, neuer/verschobener Sporttermin, explizites Zielupdate. Neu berechnen mit denselben Safety-, Daten-, Kalender- und Lastgates. Reihenfolge: stop/hold → reduzieren oder aussetzen → stabilisieren → nur bei bestätigter Eignung normal weiterplanen. Keine Auto-Intensivierung allein aufgrund positiver Garmin-VO₂max/HRV, niedriger HF oder schnellerer Einzelpace. Unerwartet schneller Lauf kann Mehrbelastung sein. Verpasst = nicht nachholen; erledigt bleibt erledigt; teilweise erfüllt nicht als vollständig definieren. Unplausible Daten abweisen, idempotent bei wiederholtem Sync, veraltete Vorschau nicht übernehmen. S5 definiert Serververtrag, Version/Undo, race conditions. Automatische Anpassung nicht heimlich erweitern.

### TR-17 – Planintegrität (R18)

Neue Version für neu erstellte Pläne; existierende Version unverändert bis ausdrücklicher Vorschau/Bestätigung einer Aktualisierung. Preview umfasst zukünftige offene Einheiten, alte/neue Dauer/Typ/Paceband, Begründungen, Laständerungen und Konflikte; offene Sicherheitsgates blockieren belastendere Empfehlung. Vergangene, erledigte, verpasste, gelöschte/archivierte Einheiten, Rückmeldungen, EXP, Garmin-Verknüpfungen und Undo-Sperren unverändert. Bestehende planId/createdAt-Regeln respektieren, keine Umgehung der DB-Guards. Akzeptanz atomar oder keine Teiländerung; erneute Prüfung des aktuellen Zustands bei Bestätigung. Separate Freigabe für Migration/RPC/Edge-Deploy; diese sind hier nicht ausgeführt.

### TR-18 – Gamification-Firewall (R19)

Identische Trainingsinputs → identischer trainingsfachlicher Plan trotz unterschiedlicher EXP, Level, Season, Rangliste oder Challenge. Ruhetag ist eine sinnvolle geplante Option; keine Aufforderung wegen Streaks mehr zu trainieren. Keine zusätzliche Belohnung wegen Missachtung eines Safety-Gates oder Überschreiten des Plans. Bestehende EXP-Buchungslogik in dieser Phase nicht ändern; spätere Produktentscheidung für Challenges/Admin Panel separat. Keine Aufforderung, Training zur EXP-Kompensation nachzuholen.

### TR-19 – Erklärbarkeit und Quellenregister (R17, R20)

Jede Plan-/Adaptionsentscheidung speichert ruleId, engineVersion, configVersion, sourceClaimIds, Klassifikation E/K/H, Grundcode, Bezugseinheit/Zeitraum, Datenvertrauen, Grenzwertstatus. Nur notwendige personenbezogene Daten speichern; keine Gesundheitsdetails in Debug-Logs, Analytics oder Repo-Fixtures. Nutzertext knapp und erklärend: „Dein Match beansprucht dich zusätzlich. Diese Woche lassen wir den schnellen Lauf weg.“ „Dein letzter langer Lauf ist länger her. Bestätige deine aktuelle Basis.“ Kein falscher Prozentscore oder „wissenschaftlich garantiert“. S1-Metadatenkorrekturen separat in Wissensregister übernehmen, alte IDs stabil halten. Originalquellen und ggf. überlappende Studien nicht doppelt zählen.

### TR-20 – Fail-safe bei fehlender Konfiguration (alle R)

Kein generiertes Workout ausserhalb freigegebener Bibliotheks-/Dosis-/Scope-Konfiguration. Keine Fehlermeldung durch ungeschützten Zugriff, keine NaN/Infinity, keine negativen Zeiten, keine unerlaubte Einheit mit Defaults auffüllen. Wenn unlösbar: explain + ask/offer lower-load option only where appropriate + preserve history. Nicht „Erfolg“ melden, wenn kein verantwortbarer Plan generiert werden kann. Vorschau muss die fehlende Freigabe erkennen; Freigaben und Policy-Änderungen versionieren.

## 10. Konfigurationstabelle und Freigabegrenzen

Alle Zahlen hier sind H-Kandidaten ausser der berichteten Beobachtung in Frandsen (E). Keine Produktionsdefaults freigegeben.

| Schlüssel | Vorschlag | Grenze / Review |
|---|---|---|
| observationWindowDays | 28 | Datenabdeckungsfenster, kein Fitness-Gate |
| observedConsistencyHint | ≥2 Läufe in ≥3 von 4 Wochen | alternative Selbstauskunft, keine Pflicht; keine Diagnose |
| recentLongestRunDays | 30 | aus Frandsen-Exposition; Ausreisser prüfen |
| singleRunSpikeReviewRatio | >1.10 | nur Warn-/Revisionspfad; sichere Grenze nicht bewiesen |
| qualityIntroductionLimit | max. 1 neue anspruchsvolle Laufqualität / 7 Tage | Einstiegskandidat, keine Mindestanzahl; weitere Dosen S4 |
| adjacentDemandingDays | keine neu geplanten anspruchsvollen Nachbartage | konservativer CP-Guard, erfasst feste Sporttermine und Wochengrenze |
| referenceAgeReview | >8 Wochen | nur Kennzeichnung/Review, nach Unterbruch unabhängig davon |
| marathonTrainingOuterDistance | strikt <42.195 km | äusserste Scope-Grenze; individueller niedrigerer Deckel zwingend |
| taperReviewWindows | 5/10 km 5–10 d, HM 7–14 d, M 14–21 d | S4 fachlich prüfen; nicht erzwingen |
| individualLoadCaps | UNSET | S4 Dosis/Dauer/Distanz nach Basis, Ziel, Kalender; kein automatisches Erfinden |
| workoutTemplateParameters | UNSET | S4 RPE, Volumen, Ausführung, Progression, Pausen, leichtere Alternativen |
| adaptationPolicy | UNSET | S5 Vorschau, Kontrollmodus, Nutzer-/Serverfreigaben |
| clinicalSafetyCopy | UNAPPROVED | fachmedizinische Freigabe vor nutzerseitiger Veröffentlichung |

**Nicht zulässig:** ein Entwickler interpretiert UNSET als unbeschränkt; ein heuristischer Zahlenwert wird als Studienresultat bezeichnet; hohe Gamificationwerte hebeln eine Grenze aus. Solange P0 und Dosisparameter nicht abgenommen sind, kein produktiver Rollout.

## 11. Entscheidungsablauf und Konfliktbeispiele

1. Snapshot, eindeutige IDs und aktuelle Daten prüfen.
2. Safety beurteilen; Stop bedeutet keine Trainingsempfehlung.
3. Trainingsbasis, Datenvertrauen je Achse und aktuelle Bereitschaft getrennt ableiten.
4. Realisierbarkeit von Ziel/Datum und Kalender-Last prüfen.
5. Phase und geeignete Templates aus freigegebener Bibliothek wählen.
6. Kandidaten quantifizieren, gegen reale Historie und individuelle Caps prüfen, anspruchsvolle Tage über alle Kalendergrenzen hinweg prüfen.
7. Falls Konflikt: erst weniger aggressive Variante; dann verschieben nur falls keine neuen Konflikte; dann weglassen und Gründe nennen. Kein Ersatz durch gleiche/mehr Last am selben Tag. Bei nicht plausibler Basis keine Dose erfinden.
8. Resultat erklären, ggf. Preview und Bestätigung, Historie erhalten; vor tatsächlicher Empfehlung erneut Sicherheitskontext erheben.
9. Rückmeldung und neue tatsächliche Aktivität idempotent verarbeiten.

Beispiel A – etabliertes Profil 18 Läufe/6 Wochen, Wochenfeld leer, normale Erholung, Leistungsziel: TR-04 erlaubt Basisprüfung aus Beobachtung. TR-05/08 erlauben kontrollierte Qualität **wenn** S4-Template und Kalender passen. Fehlendes Formularfeld kein Sperrgrund.
Beispiel B – Dienstag intensives Fussballtraining, Donnerstag intensives Training, Sonntag Match: keine zusätzliche harte Einheit am Montag/Mittwoch/Freitag/Samstag durch CP. Keine Lücken automatisch mit lockeren Läufen füllen; Erholung und aktuelle Basis prüfen; wenn spezifischer Long Run nicht passt, Ziel-/Kalenderkonflikt erklären. Kalenderbeispiel, kein persönlicher Trainingsplan.
Beispiel C – L30 20 km, Kandidat 23 km: relative Steigerung 15 % → review_required; nicht automatisch übernehmen, prüfen und passende niedrigere Option oder Rückfrage. 20 km als historische Zahl nicht als individuelle Sicherheitsgrenze behandeln.
Beispiel D – vorhandene Beschwerdemeldung + neues schnelleres Rennen: TR-01 priorisiert Stop/Hold über Pace-Aktualisierung, ohne EXP rückgängig zu machen.
Beispiel E – alter Marathonplan mit erledigten Einheiten: Vorschau nur replanbare Zukunft; keine Veränderung verpasster/absolvierter Sessions und kein Force-Push, keine Migration im Bericht.

## 12. Nachweis- und Akzeptanzmatrix

Dies sind **geplante** Tests, nicht bereits ausgeführte Testfälle. S6 implementiert synthetische/Property-Tests und fachliche Review-Szenarien. Jede Regel hat mindestens einen Negativfall.

| Regel | Positiver / negativer Test | Pflichtresultat |
|---|---|---|
| TR-01 | fit vs akute Warnzeichen + Top-Fitness; very_tired + Zielzeit; unbekannte Rückmeldung | Stop/Hold niemals durch andere Signale umgehen; normal ist keine medizinische Freigabe |
| TR-02 | Garmin + Screenshot desselben Laufs, Sommerzeit, invalid distance | Deduplikation, lokale Tage, ungültige Werte nicht addiert |
| TR-03 | volle vs lückenhafte Historie; heutige Einheit; Race-Ausreisser | getrennte Abdeckung, heutige Last berücksichtigt, keine zukünftigen Daten |
| TR-04 | 18 Läufe/6 Wochen, Feld leer; sporadisches schnelles Rennen; no Garmin + bestätigte Basis | fehlendes Optionalfeld sperrt nicht, Datenvertrauen getrennt; kein falscher Startstatus |
| TR-05 | established mit Platz vs returning/pain/Einsteiger | Qualität möglich, nicht verpflichtend; keine Einführung ohne Voraussetzungen |
| TR-06 | Intervall mit Warm-up und Pausen; fehlende Pace; unbekannter Typ | Gesamtzeit richtig, Range/unknown, unbekannter Typ blockiert |
| TR-07 | Wunschmarathonzeit unrealistisch; alte Referenz; GPS-/Hitze-Konflikt | heutige Fähigkeit/Unsicherheit steuern, keine erfundene Schwellenpace |
| TR-08 | mehrere passende Templates vs nur Basis; kein Splitdata | Variation möglich; keine erzwungene Quote/Qualität; Gründe für null |
| TR-09 | Samstag Long Run, Sonntag Qualität; Sonntag Match/Montag Intervall; Spielverschiebung | keine neu geplante benachbarte harte Last, Konfliktbegründung |
| TR-10 | 22 vs 22.1 bei L30=20; L30=0/null; Distanz unbekannt | korrekte ungerundete Warnlogik, keine Division durch null |
| TR-11 | 49.1 km normaler Marathon-Long-Run; 23-km Historie; missing caps | äusserste und individuelle Deckel, kein Mindestlauf erzwungen, fehlender Cap sperrt |
| TR-12 | Wochenlastverdopplung; verpasste Einheiten; Steigerung mehrerer Dimensionen | kein Nachholen, Ist- statt Planlast nutzen, H-Prüfung |
| TR-13 | alle vier Ziele, unterschiedliche Basis, nur kurze Zeit vor Rennen | spezifische Auswahl wenn verträglich, keine Kompression |
| TR-14 | verpasster Long Run in Taper; nach Rennen weiterplanen | Entlastung, keine neue harte Last erzwungen |
| TR-15 | Match und zwei Trainings, RPE unbekannt, lange Einheit | keine km-Konvertierung, kein erfundener AU-Wert, Konflikte sichtbar |
| TR-16 | Doppelevent, bessere Uhrenschätzung + schlechtere Erholung, stale preview | idempotent, kein Hochstufen, aktuelle Prüfung |
| TR-17 | Plan mit erledigt/verpasst/Verknüpfungen, Preview abgebrochen | unveränderte Historie und keine Mutation ohne Zustimmung |
| TR-18 | identische Sportdaten, unterschiedliche EXP/Level | gleicher Trainingsentscheid |
| TR-19 | alle Anpassungen, sensible Meldung, Quelle nur H | Begründung verständlich, H gekennzeichnet, keine sensitiven Logs |
| TR-20 | fehlende Konfiguration, unmöglicher Kalender, negative/NaN Eingaben | fail-safe, keine aggressiven Defaults/Teilmutation |

Zusätzliche harte Regressionen aus Phase 9.5d.1: kein 49-km-Marathontrainingslauf; kein vollständiger Ausschluss von Qualität allein wegen fehlendem optionalen Wochenfeld; keine intensive Einheit am Tag nach belastendem Long Run; keine intensive Einheit trotz erheblicher Ermüdung/Beschwerden; Pace nicht nur berechnen sondern als optionale kontextualisierte Zielorientierung nutzen. Testet alle unterstützten Zieldistanzen und Wochen inklusive benachbarter Wochen und Anpassungszeitpunkte. Mit realen Personen erst nach separater Genehmigung, freiwillig und datenschutzkonform; synthetische Tests beweisen Verhalten, nicht medizinische Wirkung.

## 13. Rückverfolgbarkeit S2 → S3

| S2 | S3 | Kern |
|---|---|---|
| R01, R02 | TR-01, 14, 16, 20 | Safety, erneute Bewertung |
| R03 | TR-09, 15 | harte Tage, Sportkonflikte |
| R04 | TR-11, 20 | Long-Run-Guard |
| R05 | TR-02–05 | Datenvertrauen, Basis |
| R06 | TR-05–08, 13 | Bibliothek |
| R07 | TR-06–07, 13 | Pace |
| R08 | TR-07–08 | Intensitätsverteilung |
| R09 | TR-04–05, 08 | Qualität |
| R10 | TR-02–03, 10–12 | Last |
| R11 | TR-11 | Long Run |
| R12 | TR-12–14 | Phasen/Taper |
| R13–15 | TR-09, 15–16 | Fussball/Cross-Training |
| R16 | TR-01, 16 | Feedback |
| R17 | TR-16, 19 | Gründe |
| R18 | TR-17 | Planintegrität |
| R19 | TR-18 | Gamification-Trennung |
| R20 | TR-19 | Wissensregister |

## 14. Fachliche Freigabepunkte und Handoff

**P0 vor jeder Produktionsfreigabe:** medizinische Fachprüfung von Stop-/Hold-/Notfalltext und Return-to-run-Grenzen, keine Diagnostik; technische Guards bei jeder Planentscheidung; individuelle Dosisgrenzen in S4 mit Coaching-Review; Historien- und Garmin-/EXP-Invarianten. Keine Tests überspringen.

**S4 – nächster Arbeitsauftrag:** Workout-Bibliothek für 5 km, 10 km, HM, Marathon; je Basisstatus und Phase. Für jedes Template Dosis-Kandidat (Zeit/Distanz, Wiederholungen, Pause, RPE-Skala, Warm-up, Cool-down), Erweiterung und Reduktion, harte/leichte Klassifizierung, individuelle Long-Run-Dauer/Distanz-Caps, Taperfenster und mögliche Progressionsvarianten. Jede numerische Regel H, konkrete Beispiele synthetisch, Quellenzuordnung und Negativtests. Keine Codeänderung.

**S5:** Adaptation, Cross-Training und Datenlogik (konkrete Konflikttabelle, RPE-Input, Datenfrische, Preview, serverseitige Konsistenz).
**S6:** Test- und Abnahmespezifikation inkl. fachlicher Freigabe; reproduzierbare synthetische Szenarien, Regression gegenüber 1.1.0; danach separater Claude-Code-Implementierungsauftrag für 9.5d.2. Phase 9.5e–h erst nach abgestimmter Engine-Korrektur; Phase 10 bleibt WAITING.

## 15. Quellen und Grenzen

Quellen-IDs beziehen sich auf S1 und S2; keine neue Metaanalyse. In S3 wurden zusätzlich die drei offiziellen Coachingseiten aus Abschnitt 2 sowie ACSM/AHA-Sicherheitsreferenzen und Originalabstract Frandsen gezielt verifiziert. Keine vollständige neue Prüfung aller Originalpublikationen, kein medizinisches Gutachten. Exakte Dosierungen sind bewusst nicht als validiert ausgegeben. Die Zahlenvorschläge in Abschnitt 10 sind von CP zu prüfende Heuristiken, für die weder eine optimale Dosis noch klinische Sicherheitswirkung bewiesen wurde. Kein individueller Trainingsplan. Kein Live-Check des PR, kein Code, kein GitHub-Schreibzugriff, keine Migration, keine Produktionsdaten, keine EXP-/Garmin-Änderung, kein Merge oder Deployment.

**Ergebnis:** Rulebook zur Prüfung erstellt; 20 S2-Anforderungen auf 20 S3-Regeln abgebildet, 20 zugehörige Prüfzeilen, zwölf Einheitentypen einschliesslich Ruhetag und Geh-/Lauf-Einstieg. S3 als Konzept abgeschlossen, fachliche Freigaben, S4–S6 und Implementierung offen.
