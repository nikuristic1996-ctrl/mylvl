# Coach Peki Scientific Training Framework 1.0
## S5 – Adaptive Training, Cross-Training und Datenlogik (Entwurf 1.0)

**Stand:** 17.12.2026, Europe/Zurich  
**Status:** Fachlicher und technischer Spezifikationsentwurf; keine Freigabe zur produktiven Verwendung.  
**Voraussetzungen:** S1 (Audit der 25 Quellen), S2 (vertiefte Recherche), S3 (Rulebook TR-01–20), S4 (Workout Library W01–24 und Periodisierung).  
**Scope:** Erwachsene Freizeitläufer, 5 km, 10 km, Halbmarathon, Marathon; Training zusätzlich zu Fussball und weiteren Sportarten. Kein medizinisches Entscheidungsinstrument, keine automatische Rehabilitation. Keine neuen Integrationen erforderlich.  
**Projektbezug:** Draft-PR #69, Audit 9.5d.1 am Commit 63bacb453f24ce52dea18c86873b541e6ef272a7 wurde für S5 erneut lesend abgerufen. Keine Prüfung aktueller Produktionszustände; kein Schreibzugriff, keine Implementierung.

## 1. Leitentscheidung

Coach Peki soll nicht bloss einen 18-Wochen-Kalender ausfüllen. Der Plan definiert die langfristige Absicht. Die tatsächliche Ausführung, Trainingsbasis, Erholung, Kalenderkonflikte und Datenqualität bestimmen, ob ein geplanter Reiz noch angemessen ist. Eine einzelne schnelle Aktivität ist weder Beweis für eine höhere Schwelle noch Anlass, eine zusätzliche harte Einheit zu verschreiben. Eine verpasste Einheit ist keine Trainingsschuld.

Der geplante Kreislauf lautet: **Plan → tatsächliche Aktivität → Rückmeldung → Regelprüfung → begründeter Vorschlag → zulässige Übernahme → erneute Prüfung vor Ausführung.** Die Engine arbeitet deterministisch, nicht durch unkontrollierte KI-Textgenerierung. KI-gestützte Texte könnten später erklären, aber nicht das Ergebnis der Regeln ändern.

Drei getrennte Dinge:
- Belastung: Was hat der Nutzer tatsächlich gemacht?
- Bereitschaft und Verträglichkeit: Was ist heute bekannt, was ungeklärt?
- Plan: Was wäre als nächster Schritt passend, und darf die App es empfehlen bzw. speichern?

E = empirischer Befund oder publizierte wissenschaftliche Leitlinie, K = Coaching-Praxis / fachliche Empfehlung, H = überprüfbare Produktheuristik. Diese Kennzeichnung gilt auch für alle folgenden Tabellen. Aus E folgt nicht automatisch eine bestimmte Dosis, Grenze oder UI. Sämtliche H-Konfigurationen bleiben bis Fachreview und Freigabe inaktiv; S5 konkretisiert S3/S4, ersetzt deren Sicherheitsgates nicht.

## 2. Forschungsbezug: warum adaptieren und was lässt sich nicht ableiten?

Gezielte ergänzende Verifikation am 17.12.2026; keine neue systematische Vollrecherche, keine Doppelzählung der schon in S1/S2 enthaltenen Literatur. Originalabstracts bzw. zugängliche Volltexte wurden gezielt herangezogen; die vollständige allgemeine Evidenzmatrix verbleibt in S1–S2.

| ID | Quelle, Population und Zugang | Befund (E) und Einschränkung | Konsequenz CP (K/H) |
|---|---|---|---|
| A01 | Saw, Main & Gastin (2016), systematischer Review, Athleten aus unterschiedlichen Sportarten; [PubMed](https://pubmed.ncbi.nlm.nih.gov/26423706/), [Volltext](https://pmc.ncbi.nlm.nih.gov/articles/PMC4789708/) | Subjektive Wohlbefindensmasse reagierten in vielen Studien konsistenter auf Trainingsbelastung als verbreitete objektive Masse. Heterogene Instrumente und Populationen; keine validierte Fitness-App-Ampel. | Müdigkeit und Beschwerden ausdrücklich abfragen. Gute Uhrwerte überschreiben keine negativen Rückmeldungen. Fehlendes Feedback bleibt unbekannt. |
| A02 | Foster et al. (2001), Methodenvergleich bei unterschiedlichen Belastungsformen; [Abstract](https://pubmed.ncbi.nlm.nih.gov/11708692/) | Session-RPE als Ansatz zur Quantifizierung interner Belastung auch bei nicht gleichförmiger Aktivität. Kein direkter mechanischer Gewebelast-Messwert. | Dauer × Session-RPE als optionaler, subjektiver Lastkanal. Die CP-Skala ist eine eigene 0–10-Orientierung (H), keine ungeprüfte Reproduktion eines validierten Instruments. |
| A03 | Vesterinen et al. (2016), 40 Freizeit-Ausdauerläufer, HRV-geführtes Training vs vorgegebenes Programm; [Abstract](https://pubmed.ncbi.nlm.nih.gov/26909534/) | Nach Vorbereitungszeit und achtwöchiger Intervention weniger moderate/intensive Einheiten in der HRV-Gruppe; 3000-m-Leistung verbesserte sich dort innerhalb der Gruppe, VO₂max in beiden Gruppen. Kleiner Versuch, keine universelle Überlegenheit oder einzelne Wearable-Schwelle. | Individualisierung des Zeitpunkts plausibel; keine Freigabe von Qualität allein anhand einer App-HRV-Ampel. |
| A04 | Manresa-Rocamora et al. (2021), systematischer Review/Metaanalyse, gesunde Untrainierte bis Ausdauertrainierte; [Volltext](https://pmc.ncbi.nlm.nih.gov/articles/PMC8507742/) | Vorteile für bestimmte vagale HRV-Masse, aber keine statistisch eindeutige Überlegenheit für Ausdauerleistung/VO₂max; kleine Effekte, unterschiedliche HRV-Methoden. | HRV optional im späteren Scope; kein notwendiges Feld, kein einzelner Grenzwert, keine automatische Steigerung auf dieser Grundlage. |
| A05 | Silva et al. (2018), Review/Metaanalyse von Fussballmatch und Simulation; [Abstract](https://pubmed.ncbi.nlm.nih.gov/29098658/) | Mehrere körperliche und subjektive Erholungsmarker waren noch 72 h nach dem Spiel verändert. Erholung hängt von Marker und Individuum ab. Kein allgemeiner exakter Zeitabstand für Freizeitläufer. | Match als hohe Zusatzlast; nach Match aktuelle Erholung prüfen. Nach 72 h nicht automatisch freigeben. |
| A06 | Goulart et al. (2022), Review/Metaanalyse Frauenfussball; [Abstract](https://pubmed.ncbi.nlm.nih.gov/35657571/) | Unterschiedliche zeitliche Verläufe der Erholung; Leistungsmasse konnten sich vor einzelnen Muskelschadensmarkern normalisieren. Begrenzte Studienzahl. | Nicht alle Spielerinnen und Spieler über identische numerische Erholungskurven steuern. Keine spezifische Dosis aus diesem Befund ableiten. |
| A07 | Frandsen et al. (2025), 5’205 erwachsene Garmin-Läufer, 588’071 Läufe, prospektive Kohorte; [Originalpublikation](https://doi.org/10.1136/bjsports-2024-109380), [Abstract](https://pubmed.ncbi.nlm.nih.gov/40623829/) | Einzeldistanz >10 % über längstem Lauf der vorherigen 30 Tage mit höherer Rate von Überlastungsverletzungen assoziiert; keine entsprechende Wochen-zu-Wochen-Assoziation. Beobachtung, Selbstbericht, überwiegend Männer; keine Kausalitäts- oder Sicherheitsgarantie. | S3 TR-10 beibehalten. Distanzsprung löst Revisionshinweis aus, nie eine Wahrscheinlichkeit oder Erlaubnis unterhalb einer Grenze. |
| A08 | Soligard et al. (2016), IOC-Konsensus zur Belastung im Sport; [Volltext](https://bjsm.bmj.com/content/50/17/1030) | Sportliche und aussersportliche Belastung umfasst verschiedene innere und äussere Stressoren; Verletzungen sind multifaktoriell. Viel Evidenz aus Leistungssport; Konsensus ist kein randomisierter App-Test. | Fussball, Kraft, Arbeitsstress und Erholung berücksichtigen, aber keine universelle einzelne Lastzahl berechnen. |
| A09 | ACSM/EIM [Preparticipation Screening](https://www.exerciseismedicine.org/assets/page_documents/EIM%20exercise%20preparticipation%20screening.pdf), AHA [Warning Signs](https://www.heart.org/en/about-us/heart-attack-and-stroke-symptoms), bereits in S3 geprüft | Fachleitlinien zur Abklärung und zu Warnzeichen, keine individuelle Diagnose und kein validierter CP-Fragebogen. | TR-01 strikt; medizinische Warntexte fachlich prüfen, keine automatische Freigabe nach Warnzeichen. |

Quellenschluss: adaptive Steuerung ist begründet, eine bestimmte CP-Implementierung aber nicht klinisch validiert. Auch das IOC-Papier rechtfertigt keine ACWR-Ampel mit angeblich sicherem Fenster. A03/A04 unterstützen keine Behauptung, HRV-Steuerung sei generell besser. S5 nutzt diese Evidenz, um Daten respektvoll zu interpretieren und negative Signale zu priorisieren, nicht um Sicherheit zu versprechen.

## 3. AD-01–05: Beobachtungen, Verknüpfung und Vertrauen

### AD-01 – Normalisiertes Ereignismodell (TR-02/03)
Vertrag (fachliche Felder, keine konkrete DB-Migration):
- activityObserved: stabile Aktivitäts-ID, Nutzer-ID, Quelle und Quellen-ID, Revision, Sportart, UTC-Start/Ende falls bekannt, Genauigkeit der Zeitangabe, lokaler Kalendertag, Distanz in Metern, Dauer in Sekunden samt Definition (elapsed/moving/unknown), optional Segmente, Messherkunft, Datenqualität.
- activityCorrected / activityDeleted: dieselbe logische ID, neue Revision/Tombstone, Ursprungsbezug. Nicht erneut als Lauf addieren.
- sessionLinked / outcomeReported: geplante Session-ID, tatsächliche Aktivitäts-ID(s), explizite Zuordnung, Status/Rückmeldung.
- readinessReported / sessionFeedbackReported / weeklyFeedbackReported: Zeitpunkt der Erhebung und Bezugszeitraum, strukturierte Angaben und Korrekturen.
- sportEventChanged: Kalender-ID, Sportart, geplant/abgeschlossen/abgesagt, Start/Ende oder Datum, Lastklasse, Aktualisierungszeit.
- availabilityChanged / targetChanged / requestedReview: keine automatische Änderung von Zieldatum oder Plan-ID.
- syncFinished: Datenstand inkl. bekannte Lücken; Sync-Erfolg allein kein Workout und kein Adapterschub.

Validierung: keine NaN/Infinity, negativen Distanzen/Zeiten, unmöglichen Zeitfolgen; fehlende Werte als unknown bewahren. Minuten und Kilometer für Anzeige erst nach Berechnung runden. Stichtag serverseitig fixieren; zukünftige Aktivitäten nie als absolviert zählen.

### AD-02 – Ein Lauf, ein Belastungsereignis; EXP bleibt getrennt
Garmin history_only, bereits bestätigte Garmin-Buchung, Screenshot oder manuelle Quelle können tatsächliche Belastung darstellen; keine Abhängigkeit von EXP. Exakte stabile Quellen-ID oder gesicherte Zusammenführung verwenden. Dublettenverdacht (zeitliche Überlappung, ähnliche Distanz/Dauer) ist kein Beweis. Kandidaten nicht beide addieren, unsichere Gruppe für Steigerung nicht als sichere Referenz verwenden, Rückfrage/konservative Kalenderlast. Keine neue EXP-Buchung, Ledger- oder Duplikatregel ändern. Korrekturen führen zu neuer Berechnung, nicht zu stillen Änderungen an alten EXP oder historischen Planstatus. Mehrere Läufe am gleichen Tag sind bei gesicherter Verschiedenheit mehrere Aktivitäten und gemeinsam zu berücksichtigen.

### AD-03 – Plan und Ist getrennt halten
Status einer Session: futureOpen, todayOpen, started (falls explizit), completed, partial, missed, skipped, archived bzw. unknown. Bestehende Statuswerte erst im Implementierungsaudit exakt zuordnen, nicht zwangsläufig neue DB-Enums einführen. Eine geplante Einheit ist nie ein tatsächlicher Lauf. Automatische Vorschläge für Verknüpfung dürfen einen eindeutigen expliziten Planbezug verwenden; rein kalenderbasierte Näherung erfordert Bestätigung. Keine automatische Abschlussmarkierung aus ähnlicher Tagesdistanz. Tatsächliche Extra-Einheit zählt zur Last auch ohne Planlink. Eine nur teilweise absolvierte Einheit erzeugt keine Nachholpflicht. Abgelaufene offene Termine nicht ohne Kenntnis zu „verpasst“ oder „erledigt“ umdeuten; vorhandene bestehende Semantik respektieren.

Leistungsbeurteilung von Intervallen erfordert gültige Segmentdaten oder explizite Nutzerangabe zu absolvieren Hauptabschnitten; ein Screenshot mit Durchschnittspace beweist keine Wiederholungen, Pausen oder Zeit in physiologischen Zonen. Selbstbericht ist als solcher zu kennzeichnen, nicht als Sensorbestätigung. Normale Ausführung und Verträglichkeit sind verschiedene Aussagen. Geplantes Tempo darf nie aus einer tatsächlich schnelleren Durchschnittspace rückwirkend überschrieben werden.

### AD-04 – Kalender, Zeitfenster und Datenabdeckung
- Europe/Zurich im vorgesehenen Scope 1.0; Tag aus Zeitzone ableiten, nicht UTC-Kalendertag; Sommer-/Winterzeit über IANA-Zeitzone. UTC für echte Abstände. Bei nur lokalem Datum keine erfundene Uhrzeit, bei Konflikten konservativ.
- W7 gemäß S3: sieben abgeschlossene lokale Tage vor heute; heutige tatsächlich abgeschlossene Aktivitäten separat. W0…W3: vier solche aufeinanderfolgende Siebentagesblöcke, pro Block Abdeckung und Verträglichkeit. L30: die 30 lokalen Tage inklusive heute bis Stichtag, also heutiger Tag + vorherige 29 Kalendertage. Nur tatsächlich vor Stichtag abgeschlossene valide Läufe. Dauer- und Distanzreferenz getrennt. Genau 30-Tage-Definition hier als H-Präzisierung, in S6 gegen S3/S4 abstimmen.
- Geplante und tatsächliche Last im Konfliktcheck: pro lokalem rollendem 7-Tage-Fenster tatsächlich absolvierte Belastung plus noch nicht absolvierte Kandidaten. Ein mit Ist-Aktivität verknüpfter abgeschlossener Planposten wird nicht nochmals addiert. Überschreitet Ist bereits ein Budget, wird Ist nicht gekürzt; neue Mehrbelastung wird blockiert bzw. Alternativen vorgeschlagen. Vergangene geplante Einheiten unbekannter Ausführung sind nicht Ist-Null. Race ist separate Eventlast.
- Abdeckung je Sportart/Quelle/Block: confirmedRepresentative (repräsentativ bestätigt), observedPartial (nur beobachteter Ausschnitt), unknown (keine Aussage). Leerer Garmin-Import belegt nicht, dass niemand gelaufen ist. Fehlende Quellen nicht als Null setzen, keine Schätzung der täglichen Trainingsstunden aus unvollständiger Woche. Eine bestätigte Pause ist dagegen explizite Information.

### AD-05 – Drei Vertrauensachsen, keine universelle Konfidenz
Volumenbasis, Pacebasis und Erholungsstatus unabhängig auswerten; je Achse unknown/limited/supported (H), Gründe und Zeitbezug. S3 unterscheidet Trainingsbasis U/I/R/E/X gemäß S4:
- Volumen: deduplizierte, repräsentative Beobachtung oder plausible, bestätigte aktuelle Selbstangabe. 4 Wochen, ≥3 aktive Wochen mit ≥2 Läufen als H-Indiz, nicht ausschliesslicher Gate-Schalter. Ein optionales leeres Formularfeld darf die Beobachtung nicht entwerten.
- Pace: nutzbare, aktuelle, aussagekräftige Leistungsreferenz gemäß S3 TR-07. Mehrere leichte Läufe beweisen keine Schwellenpace. Fehlende Pace kann bei geeigneter Basis Zeit/RPE-Training erlauben.
- Erholung: aktuelle subjektive Rückmeldung, mögliche Konflikte, relevante Warnzustände; ein Wearable kann keine medizinische Freigabe begründen.
- Vergangene scheinbar fitte Woche, aktueller Zustand unknown: nicht automatisch steigern. Erfahrene Selbstauskunft ohne bestätigte Daten: kein dauerhaftes Qualitätsverbot allein deswegen; zunächst repräsentative Basis und Verträglichkeit bestätigen. S4-Gates bleiben massgeblich.

## 4. AD-06–08: Rückmeldungen und Sicherheitszustand

### AD-06 – Minimale Eingaben, in drei Zeitlagen

| Zeitpunkt | Pflicht zur Entscheidung / freiwilliger Kontext | Bedeutung |
|---|---|---|
| vor anspruchsvoller Empfehlung | aktuelle Einschätzung Erholung: normal, müde, sehr müde, unklar; Beschwerden: nein, ja/unklar, verändert Bewegung, zunehmend; strukturierte medizinische Warnzeichen getrennt; Möglichkeit „weiss nicht“ | Sicherheitsprüfung, keine Diagnose. Nicht beantwortet = unknown. |
| nach jeder tatsächlichen Aktivität | Session-RPE 0–10 eigene CP-Skala; vollständig/teilweise/anders absolviert; ungewöhnliche Anstrengung, Beschwerden, bei strukturiertem Workout ggf. Hauptarbeit | Unmittelbare subjektive Last; freiwillig erfassbar, nicht automatisch Normalwert. |
| am nächsten Tag / Wochenreview | Erholung seit der Aktivität; neue/anhaltende Beschwerden, repräsentative Woche, ausgefallene/geänderte Sporttermine, verfügbare Tage | Verträglichkeit und neue Basis. Kein Punktescore, keine moralische Bewertung. |

K: kurz, verständlich, neutral. H: Vorschlag eines Post-Workout-Dialogs, etwa 15–60 Minuten nach Abschluss bzw. auch rückblickend möglich. UI-Prompt-Zeitfenster nicht als empirisch optimale Messmethode ausgeben. Retrospektive Angabe mit Zeitstempel kennzeichnen. Session-RPE ist Gesamtanstrengung, nicht höchste Intensität eines Intervalls. Skala und Anker in DE/EN konsistent, keine direkte Borg-Konversion. Keine Freitext-Krankheitsanalyse oder Gesundheitsdetails in Analytics. Kein Pflichtfeld HRV, Schlaftracking, Herzfrequenz.

### AD-07 – Aktualität (H-Kandidaten)
- Für „normal“ bei anspruchsvoller Empfehlung: aktuelle bestätigte Rückmeldung am selben lokalen Tag, maximal 24 Stunden alt und nach der letzten relevanten abgeschlossenen demanding/high/unknown Aktivität. Neue relevante Aktivität invalidiert vorherige Erholungseinschätzung.
- Negative Rückmeldungen nicht nach 24 Stunden löschen. Bis neue geeignete Rückmeldung/Abklärung vorliegt strengere Regel beibehalten. Widerspruch priorisiert das auffälligere Signal; bei Korrektur muss Herkunft erhalten bleiben.
- Wochenreview wird für nächste Belastungsentscheidung mit neuer Ist-Historie ausgewertet; vergangene positive Woche ist kein Freischalter für die heutige Einheit. Ohne ausreichende aktuelle Daten keine Steigerung, selbst wenn der Nutzer Sync erfolgreich ausführt.
- Unbekannte Uhrzeit verhindert eine behauptete Reihenfolge; neue Rückfrage nach relevanter Aktivität. Zeitgrenze ist UX-Heuristik, keine physiologische Dauer.

### AD-08 – Zustandsautomat und monotone Sicherheitsregel
Strengster Zustand gewinnt: stopEmergency > stopMedical > hold > reduced > unknown > normal (S3 TR-01). 
| Zustand | Folge in Planansicht / CTA | Folgeschritt |
|---|---|---|
| stopEmergency | Trainingsaufforderung unterdrücken; Hinweis auf sofortige lokale Notfallhilfe | keine Trainingsalternative, keine automatische Freigabe |
| stopMedical | keine Trainingsaufforderung; ärztliche Abklärung vor Rückkehr | dokumentierte geeignete Klärung nötig; kein Zeitablauf/positives HRV als Override |
| hold | anspruchsvolle Einheiten aussetzen; bei relevanten Bewegungsschmerzen/unklarem Befund keine Laufaufforderung, Abklärung wenn angezeigt | neue strukturierte Einschätzung, ggf. medizinische Abklärung; keine App-Rehabilitation |
| reduced | Erholungsoption oder aussetzen; keine anstrengendere, längere Einheit | erneutes Feedback |
| unknown | Klärung; keine automatische anspruchsvollere Einheit / Steigerung | Rückfrage, ggf. bereits verträgliche lockere Option ausschliesslich wenn sonst zulässig |
| normal | reguläre S3/S4-Prüfung, keine Aussage „medizinisch sicher“ | aktuelle Frequenz, Belastung, Kalender, Template |

Sicherheitsstatus beeinflusst Anzeige **sofort**, ohne automatisch Planhistorie zu ändern. Veraltete Vorschläge und das Start-CTA dürfen ein neues Gate nicht umgehen (auch Deep-Link, Offline-UI, Benachrichtigungen). Historische Aufzeichnung bleibt möglich; Sicherheitstexte müssen fachlich geprüft und lokalisiert sein, bevor veröffentlicht. Keine wiederholte „locker laufen“-Empfehlung trotz zunehmender Beschwerden; kein automatischer Rückkehrplan nach Verletzung.

## 5. AD-09–13: zusätzliche Sportbelastung und Kalender-Resolver

### AD-09 – Mehrdimensionale Last statt fiktiver Kilometer
| Sport / Aktivität | Standard-Klasse bei fehlender Intensitätsinformation (H) | Konsequenz |
|---|---|---|
| Fussballmatch inkl. Turnier | high; Nichtteilnahme nur bei Bestätigung | keine neue demanding/high Laufplanung am gleichen oder benachbarten Tag; aktuelle Erholung nach Spiel |
| Fussballtraining | unknown, für Platzierung vorsichtig wie demanding/high | Intensität/Teilnahme erfragen; nicht automatisch „locker“, auch bei niedriger Durchschnitts-HF |
| bestätigte leichte Fussballtechnik | low nur bei bestätigter tatsächlicher leichter Belastung; geplanter Termin bleibt vorläufig | nicht aus ruhigem Kalendernamen ableiten |
| Krafttraining Unterkörper, Sprünge | demanding/high oder unknown je Inhalt | mechanische/neuromuskuläre Last separat, Nachbarschaftsgate |
| Kraft Oberkörper, leichtes Radfahren, Schwimmen, Yoga, Spaziergang | abhängig von Dauer, RPE, Inhalt; unknown nicht als Null | getrennte Sportminuten; keine automatische Freigabe weiterer Laufqualität |
| Lauf easy, belastender Long Run, Qualität, Wettkampf | S4-Klassifikation, tatsächliche unerwartete Härte kann erhöhen | kein künstliches Umbenennen zur Umgehung von Caps |

Cross-Training kann aerobe Belastung beitragen (K), ersetzt aber nicht automatisch laufartspezifische Anpassung. Sport mit vielen Richtungswechseln und Sprints hat andere mechanische Anforderungen als ein gleichmässiger Lauf. Fussball nicht als Schwellen-/Intervall-Template abhaken, auch nicht falls die Dauer ähnlich ist. Kein pauschales „Fussballtag −5 % km“, kein Umrechnungskurs Sportminuten → Laufkilometer.

### AD-10 – Lastkanäle
1. Laufspezifisch: tatsächliche Zeit, km, Anzahl, Einzeldistanz, nachgewiesene bzw. selbstberichtete qualitätsbezogene Arbeitszeit mit Datenherkunft.
2. Sportartspezifisch: Zeit, Lastklasse, Kalendertermine pro Sport; keine Summierung der Distanzen verschiedener Sportarten.
3. Optional interne Belastung in arbitrary units = tatsächliche Dauer in Minuten × explizit gemeldete CP-Session-RPE; z.B. synthetisch 60 × 7 = 420 AU. AU nur summieren, wenn die Werte sinnvoll vergleichbar sind; Abdeckung anzeigen. Ohne RPE oder geeignete Dauer = unknown (nicht 0). Weder Laufkilometeräquivalent noch Risikoscore. Moving und elapsed nicht unbemerkt mischen, Dauerdefinition speichern.
4. Berichte: Ermüdung, Beschwerden, Abdeckung, eventuelle nicht-sportliche Belastung (optional), getrennt von AU.

Positive AU-Trends, geringere HF oder bessere Pace erlauben keine automatische Steigerung. Fehlende Daten bleiben transparent. Kein ACWR-Grenzwert als Verletzungsprognose.

### AD-11 – Konfliktalgorithmus (H, TR-09)
1. Kalender für Kandidatenwoche plus mindestens unmittelbar angrenzende lokale Tage einlesen; zusätzlich rollierende Dosisfenster prüfen. Fixe Sporttermine, Rennen, bereits absolvierte Einheiten und offene/unklare Einheiten berücksichtigen. Bei datum-only und unklarer Belastung konservativ.
2. Fixe externe Ereignisse niemals löschen oder verschieben. Bereits bestehende Konflikte zwischen externen Terminen markieren; CP kann deren Sicherheit nicht garantieren.
3. Bestehende geplante feste Einheiten mit neuem Konflikt als nicht empfehlbar kennzeichnen (safety overlay), Änderung nur über zulässigen Apply.
4. Neu geplante demanding/high Einheiten dürfen weder auf denselben noch direkt benachbarte lokale Tage mit demanding/high/unknown relevanter Belastung fallen. Dies gilt für tatsächliche Mehrbelastung heute, Samstag→Sonntag und Sonntag→Montag; auch zukünftige fixierte Spiele. Erholung nach Match explizit prüfen, keine absolute Freigabe nach Ablauf des Mindestabstands.
5. Unter den konfliktfreien und verfügbaren Tagen zuerst Planphase, Nutzerpriorität, bestätigte Dosis und Erholungsfenster erfüllen, dann geringste Änderung zum bestehenden Plan; bei verbleibendem Gleichstand chronologischer Tag und stabile Workout-ID. Keine Wahl über EXP.
6. Wenn Long Run und zusätzliche Laufqualität nicht beide passen: je nach Phase Ziel priorisieren (Marathon häufig Long Run, 5 km ggf. passende Laufqualität; niemals pauschal medizinische Priorität). Bevorzugt eine Einheit reduzieren/auslassen, nicht beide auf freie Tage quetschen. Fehlt jeder zulässige anspruchsvolle Tag, keine anspruchsvolle Laufeinheit. Kein stilles Verschieben in die nächste Woche.
7. Fixes Rennen liegt ausserhalb der Trainings-Dosisdeckel als Zielveranstaltung, nicht ausserhalb der Safety-Gates. Warnung bei Vorbereitungslücke, keine Startfreigabe.

### AD-12 – Synthetische Konfliktbeispiele
| Kalender | Erwartung des Resolvers |
|---|---|
| Di intensives Training, Do intensives Training, So Match | Mo (vor Di), Mi (zwischen), Fr (nach Do), Sa (vor So) nicht für neue demanding/high Einheit. Externe Termine beibehalten; ggf. nur verträgliche lockere Einheiten oder Erholung, Long Run/Qualität entfällt. Keine Verpflichtung, einen freien Tag auszunutzen. |
| Di Training bestätigt leicht, So Match | Ein zusätzlicher Long Run oder Qualität nur auf konfliktfreiem Tag, bei aktueller Erholung, passender Basis und Gesamtbudget. Mehr Termine möglich, nicht automatisch erforderlich. |
| Samstag geplanter Long Run, Sonntag Spiel wird neu eingetragen | Long Run-Konflikt unmittelbar erklären. Früheren geeigneten Tag nur nach vollständigem Recheck anbieten, sonst kürzen/auslassen. |
| Sonntag tatsächliches Match, Montag geplantes Intervall | Keine neue anspruchsvolle Laufempfehlung für Montag. Dienstag nicht allein wegen Zeit automatisch freigeben. |
| Turnier am gleichen Tag, zusätzlich unbekannter Krafttermin | Mehrere fixe Belastungen markieren, keine neue Laufqualität. Nutzer kann Ist dennoch protokollieren. |
| Sonntag Match abgesagt | Slot wird prüfbar, aber nicht automatisch mit hoher Intensität aufgefüllt. |

### AD-13 – Laufunterbrechungen und Taper (TR-14)
Bestätigte Pause ≠ unvollständige Historie. Bei bestätigter längerer Unterbrechung repräsentative Basis neu bewerten (H für Review: ≥7 lokale Tage ohne Lauf, wenn dies eine Abweichung vom bisherigen Rhythmus ist; bei ≥14 Tagen ohne Lauf keine automatische Rückkehr zur vorherigen Qualität; individuell, keine Reha-/Fitnessverlustformel). Auch kürzere Unterbrechung kann bei Beschwerden relevant sein. Zahlen dienen ausschliesslich einem Reviewtrigger, nicht der Freigabe. Rückkehr nach medizinisch bedingtem Stop nicht automatisieren. Fehlende Zeit bis zum Rennen führt zu Ziel-/Vorbereitungsdiskussion, nicht komprimierten harten Wochen. Taper und Entlastungsphasen beibehalten oder reduzieren; keine neue Reizart nur wegen fehlender Qualität in der vorherigen Woche. Kein Nachholen.

## 6. AD-14–16: Adaptation der Workout Library

### AD-14 – Konkrete Reaktionsmatrix
| Beobachtung | Entscheidung (K/H, immer unter TR-01) | Was CP nicht tut |
|---|---|---|
| normal absolvierter Easy Run, passende Erholung | beibehalten; Laufbasis und Abdeckung aktualisieren | sofort schnelleres Tempo fordern |
| plötzlich schneller/weiter als geplant | prüfen: Messqualität, subjektive Last, L30, Folgetermine; stabilisieren oder reduzieren | als automatisches Fitness-Upgrade werten |
| Easy Run ungewöhnlich anstrengend | aktuelle Erholung abfragen und nächste belastende Einheit ggf. zurückstufen | Pace als Pflicht halten |
| geplante Intervalle teilweise beendet | tatsächliche Hauptarbeit soweit belegt erfassen; Verträglichkeit prüfen | fehlende Wiederholungen nachholen |
| Qualität zweimal vergleichbar gut vertragen | möglicher kleiner S4-Progressionskandidat, nur nach bestandenem Gate und Bestätigung | automatisch mehr Wiederholungen UND höhere Pace gleichzeitig |
| Langlauf unerwartet verlängert | tatsächliche Last und aktuellen 7-Tage-Budgetverbrauch berücksichtigen; mögliche nächste Qualität entfernen | kommende lange Läufe mechanisch auf neue Bestweite aufbauen |
| Workout verpasst (z.B. Zeitmangel) | ursprünglichen Status erhalten, nächste Einheit regulär prüfen; ggf. verfügbare Tage anpassen | kumulierte Nachholkilometer |
| Trainingswoche durch Krankheit/Beschwerden ausgefallen | Gate, fachliche Abklärung falls angezeigt, später Basis neu bewerten | pauschalen Rückkehrprozess oder Freigabe nach Tagen |
| zusätzliche Rad-/Fussballaktivität | Kalenderlast und Verträglichkeit prüfen | Kilometer oder Intervalle daraus erfinden |
| neuer aussagekräftiger Leistungsreferenzlauf | Pace-Vorschlag nur mit passender Validität, aktueller Erholung und separater Bestätigung | abgeleitete Marathonprognose als Trainingspflicht verwenden |
| Plan monatelang nur easy/lang trotz etablierter Basis | neue Qualität als *Vorschlag* aus W01–24 prüfen, wenn S3/S4, Phase, Erholung und Kalender sie zulassen | jede Woche zwanghaft Intervalle hinzufügen |
| Garmin-Sync enthält nur Duplikate | keine Änderung der Trainingslast und kein zweiter Adaptionsvorschlag | erneut zählen |
| fehlende Daten oder nur allgemeine positive Uhrwerte | bekannte Basis erhalten; unknown anzeigen und nachfragen | künstliche Sicherheit oder automatisches Tempo-Upgrade |

### AD-15 – Progression aus belegter Verträglichkeit (TR-05/10–12)
S4-Bedingung: mindestens zwei vergleichbare, tatsächlich absolvierte und gut verträgliche aktuelle Ausführungen derselben Reizart/Dosis; explizit passende Rückmeldung auch zur nachfolgenden Erholung, keine offenen negativen Signale. Historisch erledigt ohne Rückmeldung ist kein Toleranznachweis. H-Kandidat: aktuelle Vorkommen in den letzten 28 lokalen Tagen, nach der letzten relevanten Unterbrechung/negativen Episode; Verfügbarkeit und aktuelle Basis müssen weiterhin stimmen. Die Grenze ist nicht empirisch validiert und schliesst nicht nachweislich seltene Trainingsmuster von grundsätzlich sinnvoller Planung aus: in dem Fall neu bestätigen oder Dosis halten. Vergleichbarkeit von Hauptarbeit, Dauer, RPE, Bedingungen und Workout-Familie prüfen; bei fehlenden Belegen keine Progression. Zwei Easy Runs belegen keine zwei Intervallsessions.

Separater Einstiegspfad für etablierte Basis ohne Qualitätshistorie: S4 erlaubt **erstmalige** kontrollierte Neueinführung (nicht Progression einer bereits vorhandenen Qualität) nur mit bestätigter allgemeiner Basis, aktueller Erholung, passendem Trainingstyp und Kalender, ≤9 min anspruchsvolle Hauptarbeit im rollierenden 7-Tage-Fenster. Neue Dosisachse Qualität ⇒ keine gleichzeitige bewusste Volumensteigerung; ersetzt einen Teil vorhandener Last. Zwei akzeptierte Qualitätssessions sind erst für Erweiterung erforderlich, nicht als unmögliche Voraussetzung für allererste geeignete Einführung. Keine Zeit-/Wochenfeldsperre über gesamten Plan. 
Alle S4-Deckel gleichzeitig: E ≤1 anspruchsvolle Laufqualität/7 Tage, X ≤2 nur freigegebene Variante; zusätzlich Typ-/Arbeitszeitcaps. Profile und Ziel begrenzen Long Run nach Zeit UND Distanz, plus personalisierte 1.10-Faktoren; TR-10-L30-Warncheck gesondert. WeeklyEnvelope +5 % H-Kandidat nur bei hinreichend repräsentativer Basis, nicht als Ziel, nie automatisch aus fehlenden Daten; S5-Apply verlangt explizite Zustimmung zu Steigerung. Long-Anteil >45 % Review, niemals weitere Läufe zur Quotenkosmetik. Belastender Long Run im Kalendermodell auch bei easy Pace. Bei fehlender Konfigurationsfreigabe keine neue anspruchsvolle Schablone. 

### AD-16 – Planungshorizont und Änderungsbereich
H-Vorschlag: nach relevanter Änderung zunächst heutige bis folgende sechs lokale Tage auf Konflikte prüfen, im Preview weitere zukünftige offene Einheiten nur bei Anlass (Phasenänderung/Planupdate) einbeziehen. Alle angrenzenden Fenster prüfen. Fernere Wochen sind Planabsicht; keine vorausberechnete Verträglichkeit aus noch nicht absolvierten Belastungen und keine rekursive Progression auf Grundlage geplanter Peakwochen. Heute bereits gestartete/erledigte Daten nicht ändern; Empfehlungen bei Safety-Konflikt sofort sperren. Keine offene Einheit nachträglich umklassifizieren, wenn eine tatsächliche Aktivität bereits verknüpft ist. Zieländerungen separate Nutzerentscheidung.

## 7. AD-17–19: Vorschau, Automatik, Version und Transaktionssicherheit

### AD-17 – Genehmigungsmodell
| Operation | S5-Vorschlag (H, zunächst nicht freigegeben) |
|---|---|
| aktuelle Erholungs-/Safety-Anzeige | regelbasiert sofort, keine Planmutation |
| Vorschlag für Weglassen, Verschieben, Reduzieren oder Stabilisieren | stets möglich als Vorschau, sofern passend |
| neue Trainingsart, Belastung/Tempo/Frequenz erhöhen, Ziel oder Zieldatum ändern | ausdrücklich bestätigen; Ziel separat |
| erstmals alten Plan auf neue wissenschaftliche Engine aktualisieren | explizite Preview und Bestätigung; niemals implizit durch Deployment oder Garmin-Sync |
| automatische Übernahme mit vorhandener CP-Automatik | ursprünglichen Funktionsumfang nicht still erweitern; neue S5-Policy erst nach separater Freigabe und eigenem transparenten Opt-in |
| spätere eng begrenzte Auto-Reduktion / Verschiebung | nur nach expliziter Scope-Freigabe, keine Safety-Umgehung, keine neue Intensität, keine Erhöhung, keine Verschiebung in ungeeignete Nachbar-/Taperfenster; bei Konflikt Preview oder no-op |

Vorgeschlagener 1.0-Standard: neue wissenschaftliche Änderungen nur als Vorschau mit Bestätigung. Bestehende produktive Einstellungen bleiben unangetastet; die technische Analyse in S6 klärt genaue aktuelle Auto-Scope-Regeln. Auto-Funktion des neuen Entwurfs nicht aktivieren. Automatisierung darf Änderungen vorschlagen, aber nicht ohne entsprechende Berechtigung übernehmen. Nutzer kann Änderung verwerfen, ohne Aufforderung, ein Safety-Gate zu missachten.

### AD-18 – Preview/Apply-Vertrag
Preview rein lesend, deterministisch, mit serverseitigem Stichtag, Nutzer-/Plan-ID, Basisrevision, Engine-/Konfig-/Sicherheits-Policy-Version, Revisionsreferenz auf normalisierte Beobachtungen und relevante Einstellungen, Gültigkeitsende. Inhalt: vorher/nachher Datum, Typ, Dauer, Distanzbereich, Pace/RPE, Lastklasse, Gründe/Regel-IDs, Auswirkungen auf Wochenbudget, mögliche ungelöste Konflikte, unveränderte Historie. Keine Vorschau mit angeblich erfolgreichem Ergebnis bei nicht freigegebenen Parametern. Vorschau enthält kein verstecktes Update, kein EXP.

Apply als autorisierte atomare Operation: Eigentümerzugriff und Berechtigung prüfen, Planrevision/Policy/Inputs unter konsistentem Snapshot erneut prüfen; Safety, Kalender, Dosis und aktuelle Zeit nochmals berechnen, nicht manipulierte Clientwerte vertrauen. Neue Aktivitäts-/Feedback-/Terminrevision, Zeitfensterwechsel, geänderter Plan oder abgelaufene Preview ⇒ stale; bei effektiver Änderung neu vorschauen, nicht teilweise schreiben. H-Kandidat Preview-TTL 30 min, zusätzlich jederzeit Invalidierung bei relevantem Ereignis. Wiederholung derselben Request-ID führt nicht zu erneuter Mutation; bei identischer ID aber anderer Payload Konflikt. Konkurrierende Syncs, Geräte und Apply-Requests serialisieren oder per Compare-and-Swap abweisen. Kein erfolgreicher Teilzustand. Entscheidungen anhand serverseitiger Regeln, nicht per beliebigem Chat-Befehl. Offline: keine gültige Freigabe behaupten ohne aktuellen Serverstand; Ist lokal erfassen nur im vorhandenen zulässigen Ablauf.

### AD-19 – Historie und Undo
- Bei Planaktualisierung bleiben planId, createdAt und bisherige Plan-/Versionshistorie erhalten; nur zukünftige offene, unverknüpfte Einheiten Gegenstand des Diffs. Version als Revisionskonzept abbilden, nicht heimlich neue Identität erstellen. Echte Neuerstellung bleibt separate vorhandene Aktion und archiviert den alten Plan nach bestehendem Vertrag.
- Vergangene, erledigte, verpasste, übersprungene, archivierte und verknüpfte Einheiten, Nutzerfeedback, Anpassungsverlauf, Garmin-Verknüpfungen, EXP und Ledger bleiben byte-/semantikgleich (Historieninvarianten). Bestehende Session-IDs für unveränderte Inhalte; keine ID für bereits verbuchte Historie wiederverwenden. Neue Vorschlagseinheiten nur wenn zulässig und stabil identifiziert.
- Vorhandene Undo-Sperren, Versionen und DB-Guards nicht umgehen. Undo darf keine inzwischen absolvierte/verknüpfte Einheit zurücksetzen. Eine Wiederherstellung alter Empfehlungen ist nur bei erneut bestandenem Gate zulässig; ältere unpassende Einheiten bleiben in Historie sichtbar, aber nicht als aktuelle Aufforderung. Änderungen auditierbar, keine klinischen Angaben in Debuglogs. Keine pauschale globale Rücksetzung alter Pläne.
- S6 muss aktuelle Engine/Schemas und bestehende serverseitige Adaption anhand richtiger PR-Version vollständig prüfen. Neue RPC/Migration/Edge-Deployment separat freigeben lassen. S5 implementiert nichts.

## 8. AD-20 – Erklärbarkeit, Datenminimierung und Isolation

Reason-Codes (H-Entwurf, stable ID): SAFETY_STOP, READINESS_UNKNOWN, RECOVERY_REDUCE, HISTORY_PARTIAL, DUPLICATE_UNRESOLVED, ACTUAL_NOT_LINKED, QUALITY_EVIDENCE_MISSING, QUALITY_INTRO_ELIGIBLE, SAME_OR_ADJACENT_HARD_DAY, MATCH_RECOVERY_UNCONFIRMED, LONG_RUN_CAP, DISTANCE_SPIKE_REVIEW, WEEK_BUDGET_REVIEW, NO_CATCHUP, TAPER_PROTECT, STALE_PREVIEW, CONFIRMATION_REQUIRED, POLICY_NOT_APPROVED. Jede Entscheidung: relevante Rule-ID, Quellen-ID, E/K/H-Klassifikation, Datum/Version, betroffene Einheit, Datenabdeckung und maschinenlesbarer Grund. Keine „Fitness = 87 %“ oder „Verletzungsrisiko 12 %“. Kurze DE/EN-Texte:
- „Dein Fussballspiel ist eine zusätzliche Belastung. Deshalb schlägt Coach Peki diese Woche keinen schnellen Lauf vor.“
- „Deine Aktivität wurde gespeichert. Die Informationen zu den Intervallen fehlen noch.“
- „Deine letzten Läufe belegen eine regelmässige Basis. Wenn die Erholung und der Kalender passen, kann eine erste kontrollierte Tempoeinheit vorgeschlagen werden.“
- „Die Vorschau ist nicht mehr aktuell. Seit ihrer Erstellung wurde eine neue Aktivität erfasst.“
- „Ruhetage gehören zum Trainingsplan.“

Zugriff nach Nutzer-ID und existierenden Sicherheitsregeln, Datenminimierung (strukturierte statt freier medizinischer Details, keine Export-/Analytics-Leaks, keine Rohproduktionsdaten in Tests). S6 klärt Speicher-/Löschregeln und Datenschutzprüfung. EXP, Level, Season, Shop, Challenges, Leaderboard, zukünftiges Admin Panel und Arcade sind unabhängig von Trainingsempfehlungen (TR-18); synthetisch identische Trainingsdaten erzeugen gleiche Empfehlung unabhängig von Level. Keine Belohnungsvorschläge für Nachholen/Überschreitung. Bestehende EXP-Engine unverändert.

## 9. Konfiguration und offene Freigaben

| Parameter | Kandidat, H, nicht produktiv |
|---|---|
| adaptationPolicyVersion | s5-draft-1 |
| readinessFreshness | gleicher lokaler Tag, ≤24 h und nach letzter relevanter Belastung |
| feedbackPromptAfterActivity | optional etwa 15–60 min, rückblickend zulässig |
| coverageWindows | 7/28/30 lokale Tage wie AD-04, Referenzdefinition explizit |
| recentToleratedOccurrences | ≥2 vergleichbare Ausführungen der Reizart, Vorschlagsfenster 28 Tage, nach Unterbrechung neu bewerten |
| interruptionReview | ≥7 bestätigte Tage bei Abweichung vom Rhythmus, ab ≥14 keine automatische alte Qualität; auch bei kürzerer Pause Safety prüfen |
| hardDayProximity | gleicher oder benachbarter lokaler Kalendertag |
| matchRecovery | aktuelle Rückmeldung erforderlich, kein fester Zeitablauf als Freigabe |
| reviewHorizon | heute + 6 lokale Tage, Nachbar-/rollierende Fenster zusätzlich |
| previewTtl | 30 min, bei relevantem Ereignis sofort invalidieren |
| newPolicyAutoApply | FALSE; separater Scope und Opt-in für spätere begrenzte Reduktion |
| firstScientificUpgrade | explicitPreviewAndConfirm |
| clinicalSafetyCopy | UNAPPROVED |
| releaseApproval | FALSE |

Alle Dosis-, Pace-, Template- und Progressionsregeln aus S3/S4 bleiben Kandidaten. Fehlende Werte/config dürfen kein unbeschränktes Training ermöglichen. Der S4-Schlüssel maxAutomaticWeeklyVolumeIncrease wird fachlich als Reviewdeckel interpretiert; keine S5-Auto-Steigerung, auch nicht darunter. S6 muss das Namensmissverständnis auflösen. Bei ungeklärter Freigabe nur geeignete nachweislich bereits freigegebene Funktionalität bzw. kein neuer Empfehlungspfad.

## 10. Akzeptanzkatalog für S6 (keine Tests ausgeführt)

Alle Fixtures synthetisch; Referenzzeit fix, keine Produktionsdaten. Jeder Fall muss serverseitig und, falls UI betroffen, im Nutzerfluss getestet werden; bestehende Tests nicht abschwächen.

| ID | Fixture | Erwartung |
|---|---|---|
| A-T01 | 18 Läufe/6 Wochen, optionales Konsistenzfeld leer, passende Basis | Beobachtung zählt; keine dauerhafte Sperre; Qualität nur mit weiteren Gates |
| A-T02 | Garmin + identischer Screenshot | eine tatsächliche Last, unveränderte EXP-Logik |
| A-T03 | Dublettenverdacht ohne sicheren Link | keine Doppelzählung/Progression, Kennzeichnung |
| A-T04 | gleicher Sync erneut | no-op für Last/Plan |
| A-T05 | korrigierte Aktivität | Neuberechnung einmal; Historie geschützt |
| A-T06 | zwei echte unterschiedliche Läufe am selben Tag | beide Lasten zählen |
| A-T07 | negative/NaN-Dauer oder zukünftiger Lauf | keine als gültig zählbare Last |
| A-T08 | Lauf um Zürcher Mitternacht, UTC noch Vortag | richtiger lokaler Tag |
| A-T09 | Sommerzeitwechsel mit Zeitumstellung | lokale Tage korrekt, Abstände über UTC |
| A-T10 | fehlende Woche wegen Imports | unknown, keine Nullbasis |
| A-T11 | nicht verknüpfter Lauf am Plandatum | Belastung ja, nicht automatisch Plan erfüllt |
| A-T12 | Screenshot mit guter Durchschnittspace | keine erfundenen Intervalle |
| A-T13 | teilabsolvierte Einheit | kein Nachholen |
| A-T14 | neue Warnzeichen plus optimale HRV | Stop, CTA und Deep-Link gesperrt |
| A-T15 | medizinischer Stop vor 72 h | kein automatischer Normalzustand |
| A-T16 | vorher gutes Feedback, anschliessend Match | Feedback nicht mehr ausreichend |
| A-T17 | keine Wearables, aktuelle passende Rückmeldung | kein Sperrgrund allein wegen Wearable |
| A-T18 | sehr müde, normale 4-Wochen-Basis | keine neue Intensität/Steigerung |
| A-T19 | Sonntag Match, Montag Intervall | Konflikt über Wochengrenze |
| A-T20 | Di/Do harte Trainings, So Match | keine erzwungene zusätzliche harte Laufeinheit |
| A-T21 | Match nach Preview auf Long-Run-Tag verschoben | stale Preview, Konflikt erneut berechnen |
| A-T22 | Fussball ohne RPE | AU unknown, keine km-Konversion |
| A-T23 | Sport-RPE 7, 60 min | 420 AU, nicht 420 km oder Risikowert |
| A-T24 | 7 Tage echte Unterbrechung vs fehlender Sync | getrennte Zustände |
| A-T25 | L30=20 km, Kandidat 22.0/22.1 km | nur 22.1 triggert spezifische Distanzwarnung; weitere Caps immer gelten |
| A-T26 | langsames Tempo erreicht Zeitcap vor Distanzcap | Zeitdeckel nicht überschreiten |
| A-T27 | zwei verträgliche Easy, erste Qualität | Einführung nur gemäß S4, keine Steigerung anderer Achse |
| A-T28 | zwei gut verträgliche Intervalle und normaler Zustand | kleiner Kandidat innerhalb Caps; explizite Zustimmung |
| A-T29 | zwei erledigte Qualitätseinheiten ohne Feedback | keine automatische Progression |
| A-T30 | nächste Woche bereits geplante Steigerung, aktuelles negatives Feedback | stabilisieren/reduzieren, geplante Belastung kein Toleranznachweis |
| A-T31 | längster Lauf plus zügige Abschnitte | zählt als Qualität und demanding; keine doppelte Qualitätseinheit |
| A-T32 | heute tatsächlicher Zusatzlauf, bereits Wochenbudget ausgeschöpft | keine neue Mehrbelastung, Ist nicht rückwirkend ändern |
| A-T33 | Taper, verpasstes Intervall | keine Nachholintensität |
| A-T34 | Versionupgrade Bestandsplan | ausdrückliche Vorschau; geschützte Einheiten und planId/createdAt bleiben |
| A-T35 | zwei parallele Apply-Requests | höchstens eine Mutation, zweiter stale/no-op |
| A-T36 | Client manipuliert Dose/Plan-ID | serverseitig abweisen |
| A-T37 | Undo nach neuer Verknüpfung | bestehende Sperre bleibt |
| A-T38 | Undo stellt potenziell unangemessene Empfehlung wieder her | Safety erneut prüfen |
| A-T39 | andere EXP/Level, gleicher Trainingsinput | identische fachliche Entscheidung |
| A-T40 | fehlende H-Freigabe | keine neue anspruchsvolle Empfehlung; keine stillen Defaults |
| A-T41 | aktuelles Planobjekt und UI offline/stale bei Warnmeldung | keine Umgehung über altes CTA / neue geschützte Apply-Operation |
| A-T42 | historische Garmin-Buchungen inklusive history_only | Last unabhängig vom EXP-Status, keine Buchung auslösen |
| A-T43 | Abbruch im Apply | weder Teilupdate noch neue Historienmutation |
| A-T44 | Preview abgelaufen, keine Datenänderung | neue Vorschau nach aktuellem Zeit-/Safety-Check |

## 11. Bezug zu Audit 9.5d.1 und nächste Phase

Lesender Abruf: [Audit am dokumentierten Draft-Commit](https://github.com/nikuristic1996-ctrl/mylvl/blob/63bacb453f24ce52dea18c86873b541e6ef272a7/docs/PEKI_TRAINING_AUDIT_9_5D1.md). Der dort geprüfte Engine-Stand 1.1.0:
- B1: Qualität hängt an optionalem Konsistenzfeld → AD-05, AD-15 (beobachtete Basis, erneute Eignungsprüfung).
- B2/B3: fehlende Typen, ungenutzte Pace-Zonen → S4 W01–24 und AD-03/14/15; tatsächliche Ausführung getrennt von Zielvorgabe.
- B4: harte Tage direkt nach Long Run → AD-09/11; Prüfung über Wochen hinweg.
- B5: Beschwerden und sehr müde bremsen unzureichend → AD-06–08.
- B6/B8: zu lange Long Runs und ungebremste Spitzenlast → AD-04/15, S4-Dosisdeckel.
- B7: nicht alle Tage genutzt → zulässige Tage im Kalender prüfen, keine Pflichtfrequenz.
- B9: widersprüchliche Warnung → unabhängige Pace-Datenqualität und Erklärung.
- B10: vorhandene Adaption reduziert, verschiebt, aktualisiert Pace, aber fügt keine neue Qualität hinzu → AD-14–19, kontrollierter Einführungspfad, expliziter Planupgrade.
- B11/B12: Dokumentation und Einstiegssignale → AD-20 und S4-Bibliothek. Anfänger nicht automatisch intensivieren.

**S6 – Integration, Validierung und Implementierungs-Handoff:** zusammenhängende Anforderungen S1–S5, technische Prüfung der tatsächlichen PR-Head-Version, exakte Mapping-Tabelle je Datei (Engine/Adaptation/Pace/State/UI/RPC), Scope und Kompatibilität, Konfliktauflösung W7/28/30, Konfigurationsreview, Tests inklusive der sieben Audit-Szenarien, synthetische Langzeitsimulation (Erfahrung × Ziel × Kalender × Feedback), Definition of Done für Phase 9.5d.2 und Claude-Code-Prompt erst nach Review. Medizinische Texte / fachliche Dosisfreigabe und PO-Entscheide bleiben als Freigabepunkte. Keine vorzeitige Produktion.

Forschungslücken: kontrollierte Vergleiche spezifisch für Freizeit-Marathonläufer mit parallelem Amateurfussball; valide individuelle Erholungsmodelle und Quellendeckung; sinnvolle Dosis für langsamere Läufer unter Zeit-/Distanzcaps; realer Nutzen von CP-Rückmeldedialogen und bestätigten vs automatischen Vorschlägen; Vergleich der Engine-Entscheidungen mit unabhängiger fachlicher Bewertung, auch für Nutzerinnen und unterrepräsentierte Gruppen. Die H-Werte sind nicht als medizinisch sichere Schwellen belegt.

**Abgrenzung:** Kein Code, keine Datenbank, keine Secrets, keine Garmin-/EXP-Änderung, kein Merge/Deployment; keine Änderungen an GitHub. Keine Tests ausgeführt, keine neuen medizinischen Diagnosen, keine individuelle Trainingsplanung. Wissenschaftlicher Entwurf vollständig, Implementierung und fachliche Freigabe offen. 
