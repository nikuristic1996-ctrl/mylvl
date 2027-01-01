# Offene Freigaben vor dem Friends-Beta-Pilot

Stand 01.01.2027 · Auftrag 83613 · Arbeitsübersicht für Fachpersonen, CP - Lead und Product Owner

> **Keine Freigabe.** Alle Punkte unten sind offen. Tests zeigen nur, dass die Software tut, was beschrieben ist. Sie sagen nichts darüber, ob
> das Training wirksam oder sicher ist. Es liegt **kein einziges Fachurteil** vor, und dieses Dokument ersetzt keines. Die Zustimmung des
> Product Owners ist keine medizinische oder sportwissenschaftliche Freigabe.

## 1. Was vor dem ersten Friends-Konto entschieden sein muss

| Block | Anzahl | Zuständig | Stand |
|---|---|---|---|
| Stufe-4-Freigaben (§2) | 8, davon 5 für Stufe A, MED-S4-2 für den Wiedereinstieg, 2 für die Wochenentwicklung | Sportwissenschaft 6, Ärztliche Fachperson 2 | offen |
| Sportwissenschaftliche Basis (§3) | 23 | Sportwissenschaft | offen |
| Medizinische Basis (§4) | 18 | Ärztliche Fachperson | offen |
| Sicherheitstexte (§5) | 1 Sammelfreigabe (`SAFETY-COPY`) | Ärztliche Fachperson | offen |
| Pilotreihenfolge (§6) | 1 Entscheid (`PE-5/PE-8`) | Product Owner mit CP - Lead, nach den Fachurteilen | offen |

Der Code verlangt für Stufe A genau diese Kennungen ohne SW-S4-6, MED-S4-1 und MED-S4-2 (`STAGE_A_APPROVALS`, `STAGE_A_BASE_CONDITIONS`): 48 Einträge.
**D8-R** (externe Beurteilung entfällt) ist nur ein Vorschlag, nicht in Kraft, und gälte ausdrücklich nur für das eigene Konto des Product Owners. Sobald eine andere
Person teilnimmt, gelten D8 B, D12 B und D13 A vollständig ([Entscheidungsvorlage §6](CP_SCIENTIFIC_APPROVAL_DECISIONS.md)). Für Friends-Konten gibt es darum heute keinen Weg an den 41 Basisurteilen vorbei.

**Mögliche Urteile je Punkt:** vertretbar · vertretbar mit Auflage (Wortlaut der Auflage) · nicht vertretbar. Dazu Name, Funktion, Datum und geprüfter Stand.

Abkürzungen: Evidenz A direkt belegt, B indirekt gestützt, C Heuristik, D Produktentscheid, E unzureichend belegt ([Evidenzprüfung](CP_SCIENTIFIC_EVIDENCE_REVIEW.md)). Tests liegen unter `tests/`, sofern nicht anders genannt.

## 2. Stufe 4: acht Freigaben

Regeln im Detail: [Stufe 4 §2 und §3](CP_SCIENTIFIC_DEVELOPMENT_STAGE4.md). Technische Grundlage für alle acht: 205 synthetische Verläufe über den echten Serverweg, `pekiDevelopment`, `pekiOverload`, `pekiLoadReturn`, `pekiSourceNeutral`.

| ID | Konkrete Anforderung | Vorhandene Evidenz und Testergebnis | Offene fachliche Frage | Entscheidung, Rolle |
|---|---|---|---|---|
| SW-S4-1 | Wochenumfang: +10 % zurück zu einem wiederholt gelaufenen Umfang, darüber +5 % (unter 180 min +8 %, unter 80 min +10 min), höchstens zwei Wachstumswochen je Block, Entlastung −20 % | C; L01 fand keinen Zusammenhang von Wochenvergleich und Verletzung. Grenzen in allen Verläufen eingehalten | Vertretbar, wenn zwischen den Wochen keine automatische Anpassung stattfindet (Stufe A)? Marathon: reicht diese Steigerung? | Regel beurteilen, Sportwissenschaft |
| SW-S4-2 | Langer Lauf: höchstens +10 % und +15 min (neu +10 min), zwei Schritte je Block, 40–50 % der Woche, 180 min / 32 km absolut | B für die 10 %-Grenze je Einzellauf (L01, Distanz, erfahrene Läufer), C für Anteile. Grenzen getestet | Bleibt die Zeitgrenze von 180 min bei langsamem Marathontempo (rund 25 km)? | Regel und Zeitgrenze beurteilen, Sportwissenschaft |
| SW-S4-3 | Qualität: Abfolge je Distanz und Phase, höchstens 14,5 % der Woche und 30 min, eine Einheit in sieben Tagen | B für «überwiegend locker», C für die Dosis. Vielfalt und Reihenfolge getestet («each race has its own character») | Angemessen ohne Verträglichkeitsprüfung zwischen den Wochen? | Abfolge und Dosis beurteilen, Sportwissenschaft |
| SW-S4-4 | Kategorie I/E/X aus Aufzeichnungen, Historie oder stimmigen Angaben | C; keine Quelle für die Schwellen. Widersprüche führen getestet zu vorsichtigerem Beginn | Dürfen Angaben zählen, wenn aktuelle Läufe wenig zeigen? | Einstufung beurteilen, Sportwissenschaft |
| SW-S4-5 | Abgestufte Gültigkeit von Leistungen; Schätzung von Tempo, Zeit, Distanz | A für die Formeln (L02, bis Halbmarathon), C für Tempofaktoren. Ältere Leistungen verbreitern und verlangsamen nur | Genügen ältere Leistungen als Tempogrundlage? | Schätzung beurteilen, Sportwissenschaft |
| SW-S4-6 | Wochenentscheid (Stufe B): einzelne Ausfälle neutral, wiederholte reduzieren, drei Wochen fast ohne Laufen gelten als Pause | C; subjektive Angaben reagieren früh (L15). Getestet; 140/140/65-Fall dokumentiert ([Befund §8](SCREENSHOT_LOAD_DEVELOPMENT.md)) | Ist eine vollständig ausgefallene Woche **ohne** Beschwerden neutral (heute: gleicher Plan, nach einer Entlastungswoche der nächste Schritt)? | Regel beurteilen, Sportwissenschaft |
| MED-S4-1 | Gesundheitliche Seite desselben Wochenentscheids | C (L15). Stopp, offene Meldung und Reduktion verhindern Wachstum, getestet | Genügen die Auslöser? Reicht ein freiwilliger Check-in? | Regel beurteilen, Ärztliche Fachperson |
| MED-S4-2 | Wiedereinstieg nach Pause und neu nach Beschwerden (§7): gesunder Grund bis +20 % je Woche, sonst +10 %, tieferer Beginn, drei Wochen ohne Qualität | C; kein Rückkehrprotokoll belegt (L11, L13). `pekiComplaintReturn`, `pekiDevelopment`, `pekiPersonalPlan`; ohne diese Freigabe wird kein solcher Plan berechnet | Fragen 1–6 in §7 | Regel beurteilen, Ärztliche Fachperson |

## 3. Sportwissenschaftliche Basis: 23 Bedingungen

Regelwerte und Quellen: [Register](CP_SCIENTIFIC_APPROVAL_REGISTER.md), Beispiele: [Prüfdossier](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md). Zuständig ist überall die **Sportwissenschaft**; zu entscheiden ist «Pilot vertretbar» für die genannte Regel.

Übergreifend geprüft: `pekiScientificMatrix` und `pekiRunningCoreMatrix` (feste Eingabematrix), `pekiScientificTrace` (Regel bis Plan), `pekiB5Budget` (952 Fälle, 0 Verletzungen).

| ID | Konkrete Anforderung | Evidenz, Testergebnis | Offene Frage |
|---|---|---|---|
| SW-01 | Basis aus 28 Tagen, mindestens zwei gedeckte Blöcke | C (L01); `pekiScientific`, `pekiCanonicalRuns` | Sind vier volle Wochen als Fenster sinnvoll? |
| SW-02 | Warnsignal ab 1,10 × längster Lauf der letzten 30 Tage | B (L01); `pekiScientific` A-T25 | Schwelle und Text bestätigen? |
| SW-03 | Persönlicher Deckel langer Lauf: 1,10 × Distanz und 1,10 × Dauer | B (L01, nur Distanz); `pekiScientific` A-T26 | Doppelten Deckel bestätigen? |
| SW-04 | Absolute Deckel je Ziel und Stufe, Marathon bis 180 min / 32 km | C (L03, L07, L21); `pekiScientific` A-T26 | Grenze für langsame Marathonläufer vertretbar? |
| SW-05 | Eine Qualitätseinheit in 7 Tagen, Einstieg ≤ 9 min, E 20/25, X 30/40 min | C (L54, L49, L27); `pekiScientific` TR-05 | Dosis für alle Stufen bestätigen? |
| SW-07 | Steigerung erst nach zwei vertragenen Ausführungen in 28 Tagen | C (L01, L10, L27); `pekiScientific` A-T29, `pekiB4Evidence` | Kriterium bestätigen (D12 B)? |
| SW-08 | Stufe E ab 75 min/Woche und 35 min, X ab 12 Wochen und 90 min | C (L54, L49); `pekiScientificMatrix` | Schwellen bestätigen? |
| SW-10 | Entlastung nach jeder vierten Belastungswoche, −20 % | C, keine Vergleichsstudie (L10, L14, L16); `pekiScientific` | Auch bei nur zwei bis drei Läufen pro Woche? |
| SW-12 | Taper 7/7/10/17 Tage mit −30/−35/−40/−27,5 dann −50 % | A/B (L04, L05); `pekiF6Taper` | Werte bestätigen? |
| SW-13 | Phasen Basis/Aufbau/spezifisch, 5 km 2-3-2 bis Marathon 5-6-5 Wochen | C (L19, L75); `pekiScientific` «phases» | Phasenlängen bestätigen? |
| SW-14 | Einheitenbibliothek W01–W24 mit Gefühlswerten | C (L06, L27, L52 u. a.); `pekiScientific` «library» | Vorlagen durchsehen: Was fehlt, was ist zu hart? |
| SW-15 | Tempobereiche: locker ±4 %, Wettkampf ±2,5 %, 56 Tage gültig | B/C (L58, L59, L02); `pekiScientific` A-T12 | Bänder bestätigen? |
| SW-17 | Beispielpläne als Ganzes | C; Simulationen in der [Gesamtvalidierung](CP_SCIENTIFIC_FINAL_VALIDATION.md) §9 | Wirkt der Verlauf wie das Training eines guten Coaches? |
| SW-19 | Fehlende Daten: 75 min/Woche als Vorgabe, Gehen-Laufen | C (L06, L13); `pekiScientificMatrix`. Stufe A plant ohne Lauf gar nicht | Vorgabe bestätigen? |
| SW-21 | Gleichmässiger Umfang, höchstens Basis × 1,05 | C (L01, L53, L72); `pekiB5Budget` | Flache Planung vertretbar (D12 B)? |
| SW-22 | Lockerer Lauf 15–60 min je Stufe, Erholungslauf 20–25 min | B/C (L58, L15); `pekiScientific` «library» | Dauern bestätigen? |
| SW-23 | Mindestens ein Tag zwischen harten Tagen | C (L29); `pekiB2Protection`, `pekiB3CalendarWeek` | Abstand bestätigen? |
| SW-24 | Negativ ab RPE 7 bei lockeren Läufen, ab 9 bei allen | B/C (L15); `pekiScientific` A-T18/A-T30 | Schwellen 7 und 9 bestätigen? |
| SW-25 | Matrix Ziel × Stufe | C (L27, L49, L52); `pekiScientificMatrix` | Zuordnung bestätigen? |
| SW-26 | Plan-Check: heute + 6 Tage, Vorschau 30 min, Check-in 24 h | B/C (L15, L29); `pekiScientific` A-T18, A-T21 | Reaktionen bestätigen? |
| SW-29 | Rahmen der Marathonprogression | C (L01, L03, L10); Simulationen | **Zentral (D12 B):** flache Planung oder klassischer Aufbau mit Spitzenwochen? |
| SW-32 | Qualität je Distanz: Intervalle für 5/10 km, Schwelle und Marathontempo für HM/M | C (L27, L49, L52); `pekiScientificMatrix`, `pekiDevelopment` | Verteilung bestätigen? |
| SW-33 | Häufigkeit und erste Intervalle bei Anfängern | C (L49, L54); `pekiScientific` A-T27 | Wie viele regelmässige Wochen vor den ersten Intervallen? |

## 4. Medizinische Basis: 18 Bedingungen

Fragen im Wortlaut: [Medizinisches Prüfdossier](CP_SCIENTIFIC_MEDICAL_REVIEW.md). Zuständig ist überall die **Ärztliche Fachperson**. Das Dossier beschreibt teils den Stand **vor** den Korrekturen E10 bis E12;
die Spalte «Anforderung» zeigt den heutigen Stand ([Pilotmatrix §6](CP_SCIENTIFIC_PILOT_MATRIX.md)). Technische Grundlage: `pekiHealthSafety`, `e2e/peki-scientific`.

| ID | Konkrete Anforderung (heutiger Stand) | Evidenz, Testergebnis | Offene Frage und nötige Entscheidung |
|---|---|---|---|
| MED-01 | Strengste Angabe gewinnt: Notfall, ärztlicher Stopp, Pause, locker | C (L15, L59, L13); TR-01 getestet | Rangfolge bestätigen |
| MED-02 | Warnzeichenliste inkl. Druck im Brustkorb, Beinahe-Ohnmacht, Herzrasen, Herzstolpern | E (L65–L67, teils nicht im Volltext); E10 getestet | Liste vollständig? Ruhe und Belastung trennen? |
| MED-03 | Ärztlicher Stopp durch Selbstangabe | E/C (L65, L03, L09); E12 getestet | Genügt die Selbstangabe? |
| MED-04 | Beeinträchtigende Beschwerden: Pause. Leichte oder sehr müde: nur locker | C (L13, L15); getestet | Darf bei leichten Beschwerden locker gelaufen werden? |
| MED-05 | Check-in: Erholung, Beschwerden, Krankheit, Warnzeichen, ärztliches Abraten | B/E (L15, L65, L68); getestet | Fragen und Wortlaut festlegen |
| MED-06 | Ende eines Stopps nur durch ausdrückliche Angabe; danach locker bis zwei gute Läufe; ab 14 Tagen Neuaufbau | E/B (L65, L11); getestet | Was muss vor der Rückkehr gegeben sein? Mindestwartezeit? |
| MED-07 | Sicherheits- und Notfalltexte mit 144 und 112 | E (L65–L67); Texte DE/EN getestet | Siehe §5 |
| MED-08 | Gerätedaten heben nie einen Stopp auf | B (L15); getestet | Bestätigen |
| MED-09 | Keine Punkte für Überlastung | Produktregel; EXP beeinflusst die Planung nicht (A-T39) | Bestätigen |
| MED-10 | Pilot mit Zustimmung, jederzeit Austritt | keine Trainingsregel; Zugang und Austritt getestet | Dossier kennt nur **ein** Konto. Friends-Beta mit mehreren Personen vertretbar? Abbruchkriterien vollständig? |
| MED-11 | Fieber oder Krankheitsgefühl: Pause. Leicht erkältet: nur locker | E (L68, Original nicht gelesen); E11 getestet | Reaktion richtig? Fieberfreie Tage vor fordernden Einheiten? |
| MED-12 | Unbekannter Zustand: keine neue fordernde Einheit | B (L15); getestet | Bestätigen |
| MED-13 | Unauffällige Angabe gilt 24 h, auffällige bis zur neuen Angabe | B (L15); getestet | 24 h angemessen? |
| MED-14 | Starthinweis vor dem ersten Plan und vor dem Beitritt | C (L03, L09, L65); Anzeige getestet | Wortlaut genügt? Risikofragen nötig? |
| MED-15 | Keine Planänderung ohne Bestätigung | C (L15, L59); getestet | Bestätigen |
| MED-16 | Schmerz «beeinträchtigt» in der Rückmeldung: Pause bis zur Angabe, dass es vorbei ist | C (L15, L59); getestet | Reaktion bestätigen |
| MED-17 | Am Wettkampftag gilt dieselbe Sicherheitsprüfung, kein eigener Hinweis | E (L65–L67); getestet | Eigener Hinweis vor dem Rennen? |
| MED-19 | Wortlaut Aufbauplan bei fehlender Basis für HM/M | D (L03) | Text «ohne ausreichende Vorbereitung nicht empfohlen» angemessen? |

## 5. Sicherheitstexte (`SAFETY-COPY`)

**Anforderung:** Eine ärztliche Fachperson gibt den genauen Wortlaut frei, Deutsch und Englisch. **Stand:** `clinicalSafetyCopy = "UNAPPROVED"`.
**Vorhanden:** Texte in `src/i18n/catalog.de-CH.ts` und `catalog.en.ts`; geprüft sind nur Vollständigkeit, Notrufnummern und das Fehlen von Freigabeaussagen.

| Textgruppe | Schlüssel | Entscheidung |
|---|---|---|
| Notfall, Abklärung, ärztliches Abraten, Krankheit, Schmerz, Rückkehr | `Safety text emergency`, `… assessment`, `… doctor`, `… illness`, `… pain`, `… return` | Wortlaut freigeben oder ändern |
| Fragen im Check-in | `Checkin …` | Wortlaut freigeben oder ändern |
| Bestätigung der Rückkehr | `Health confirm …` | Genügt der Satz «Die Beschwerden beeinträchtigen das Laufen nicht mehr»? |
| Starthinweis, Aufbauplan | MED-14, MED-19 | Wortlaut freigeben oder ändern |
| Wiedereinstieg gesperrt | `Personal plan after break` | Wortlaut freigeben oder ändern |

## 6. Pilotreihenfolge (`PE-5/PE-8`)

Es gilt: Basis → P1 → P2 → P3 → P4, mindestens 14 + 7 + 28 + 14 + 21 = 84 Tage, **ein** Konto ([Pilotmatrix](CP_SCIENTIFIC_PILOT_MATRIX.md)). Stufe A und eine Friends-Beta kommen darin nicht vor.

| Offener Entscheid | Wer |
|---|---|
| Steht Stufe A vor, neben oder anstelle der Pakete P1 bis P4? Mindestdauer? | Product Owner und CP - Lead, nach §2 bis §4 |
| Wie viele Friends-Konten, ab wann, und läuft vorher ein Einzelkonto? | Product Owner und CP - Lead; MED-10 |
| Wer prüft wöchentlich die Abbruchkriterien K1 bis K7 je Konto? K6 ist heute auf den Product Owner formuliert | Product Owner und CP - Lead |
| Altersgrenze, Einwilligung und Ausschlussgründe für Teilnehmende | Product Owner; medizinischer Teil Ärztliche Fachperson |

## 7. Rückkehr nach Beschwerden: geändert, fachlich offen

**Befund 83612:** 310 → 0 → 323 min nach gemeldeten, laufeinschränkenden Beschwerden und einer ausgefallenen Woche.

**Ursachen:** (1) Der Wochenentscheid sah nur Belastungswochen; fiel eine Entlastungswoche aus, blieb das unbemerkt. (2) Eine einzelne ausgefallene Belastungswoche wiederholte dasselbe Ziel. (3) Die
Bestätigung «beeinträchtigt nicht mehr» begrenzte zwar die Art der Läufe (zuerst nur locker), nicht den Umfang. Der reduzierte Wiedereinstieg griff erst über die 14-Tage-Regel; darum 102 bis 105 min nach zwei Wochen und 310 bis 323 min nach einer.

**Neu:** Wurde eine gesundheitliche Meldung bestätigt beendet und seit der Woche davor keine Woche zu mindestens 70 % des Wochenziels gelaufen (Entlastungswochen zählen mit), gilt derselbe vorsichtige Wiedereinstieg wie nach einer Pause ohne
gesunden Grund. Er beginnt nie unter dem, was in der letzten Woche wirklich gelaufen wurde. Alle Werte bestanden schon (`review.counts`, `rebuild`). Das gilt gleich für Wochenentscheid, Neuberechnung und Planprüfung; in Stufe A bleibt der Plan
ohne MED-S4-2 gesperrt. Ohne gesundheitliche Meldung ändert sich nichts. Ein gespeicherter Plan
ändert sich weiterhin nie von selbst; nach einer ausgefallenen Woche sperrt die App seine nächsten Einheiten, bis er neu berechnet ist. Der serverseitige Ablauf (Meldung offen, ausdrückliche Bestätigung, zwei gute Läufe) ist unverändert.

| Synthetischer Verlauf, Marathon, geplante min/Woche | vorher | nachher |
|---|---|---|
| Entlastungswoche 3 ausgefallen, danach bestätigt | 310, 0, **310**, 325 (ohne Montagsauswertung **323**) | 310, 0, **105**, 115, 129 |
| Belastungswoche 5 ausgefallen, danach bestätigt | 323, 0, **340** | 323, 0, **110**, 119, 130 |
| Woche 5 wie vorgeschlagen reduziert gelaufen (135), danach bestätigt | 323, 135, **340** | 323, 135, **135**, 149, 160 |
| Zwei Wochen ausgefallen | 310, 0, 0, 105 | unverändert |
| Eine Woche ausgefallen, keine Beschwerden | unverändert | unverändert |

**Fachlich offen (MED-S4-2, MED-06, SW-S4-6):**

1. Ist der Beginn mit 35 % des früheren Umfangs (50 % × 0,7) nach **einer** Woche richtig, oder zu vorsichtig? Die Werte stammen aus der 14-Tage-Regel.
2. Soll der vorsichtige Wiedereinstieg auch gelten, wenn die reduzierte Woche vollständig und beschwerdefrei gelaufen wurde? Heute ja; der frühere Umfang wird dann in 15 Wochen nicht mehr erreicht.
3. Was gilt bei weniger als einer ausgefallenen Woche? Heute nur «zuerst locker, bis zwei gute Läufe».
4. Brauchen Schmerz, Krankheit und ärztliches Abraten verschiedene Wege? Heute ist es derselbe.
5. Reicht die Selbstangabe «beeinträchtigt das Laufen nicht mehr» als Startpunkt?
6. Ein Erstplan kurz nach Beschwerden hat noch keinen laufenden Plan als Vergleich. Er richtet sich nach den wirklich gelaufenen Wochen. Genügt das?
