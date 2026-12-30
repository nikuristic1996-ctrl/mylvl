# Coach Peki – Entscheidungsvorlage: gemeinsames Belastungsmodell (Stufe 2 und 3)

Stand: 29.12.2026 · baut auf [Stufe 1](CP_SCIENTIFIC_PROGRESSION_STAGE1.md) auf. **Keine Fachfreigabe.**

**Nachtrag 29.12.2026:** Der Product Owner hat E1 bis E8 als Produktrichtung bestätigt, E6 bis E8 mit Ergänzungen. E1 bis E5 sind
umgesetzt ([Stufe 2](CP_SCIENTIFIC_LOAD_MODEL_STAGE2.md)), E6 bis E8 nur simuliert ([Regelvorschlag Stufe 3](CP_SCIENTIFIC_LOAD_MODEL_STAGE3_PROPOSAL.md)). Der Text
unten ist die ursprüngliche Vorlage; der aktuelle Stand der offenen Punkte steht am Ende von Abschnitt 10.

Die Vorlage beschreibt ein zusammenhängendes Modell, das als Ganzes beurteilt werden kann.

Kennzeichnung: **[G]** gemessen (Stufe 1, 119 Verläufe) · **[P]** gemessen mit einem Prototyp ausserhalb des Repositorys, auf dem Stand vor
Stufe 1 · **[S]** Schätzung, noch nicht simuliert.

## 1. Entscheid in Kürze

**Empfehlung:** Ein gemeinsamer Belastungsstand ersetzt die drei heutigen Buchführungen von Plan-Check, Basisprüfung (P2) und
Progression (P3). Stufe 2 und 3 werden als ein Modell beurteilt, aber in zwei Schritten umgesetzt:

1. **Stufe 2, Struktur:** ein Belastungsstand, ein Schrittzähler, genaue Umsetzung im Plan. Braucht den Entscheid des Product
   Owners und die sportwissenschaftliche Bestätigung der geänderten SW-Regeln.
2. **Stufe 3, Tempo des Aufbaus:** Rückkehrpfad, Umfang und langer Lauf gemeinsam, Aufbau für Anfänger. Braucht zusätzlich
   Fachentscheide, teils medizinische.

Stufe 2 allein löst den Marathonaufbau **nicht**. Der Prototyp erreichte bei `S-M-Ausreisser150` 203/90 statt 198/85 min [P]. Erst
grössere oder gemeinsame Schritte brächten rund 220–240/95–100 min [S]. Auch das kann für ein Marathonziel zu wenig sein. P1 muss
das weiterhin offen sagen.

## 2. Warum ein gemeinsamer Stand

| Heute | Folge |
|---|---|
| Plan-Check verlängert den langen Lauf **einmalig** und verbraucht dafür die Nachweise | Die Steigerung wird vertragen, geht aber verloren |
| P2 bildet den Median inklusive Entlastungs- und Startwochen | Basis sinkt bei 7 von 17 gut verlaufenden Vorbereitungen [G] |
| P3 führt eine eigene Dosis, die über der gesenkten Basis liegen kann | „Noch nicht übernommen“: Schritte bleiben wochenlang gesperrt |
| Rückkehr nach Pause verwirft den früheren Stand | Alle Läufer bleiben bis zum Rennen bei 55 bis 70 min pro Woche [G] |

## 3. Das Zielmodell

### 3.1 Ein Stand, vier Werte

| Wert | Bedeutung |
|---|---|
| Wochenumfang | in regulären Wochen wiederholt erreicht und vertragen |
| langer Lauf | wiederholt erreicht und vertragen |
| Häufigkeit | Läufe pro regulärer Woche, wiederholt erreicht |
| Qualität | vertragene Minuten in intensiven Abschnitten |

Dazu kommen das nachgewiesene Maximum (nur Deckel) und der **frühere Stand** vor einer Reduktion (nur Ziel des Wiederaufbaus).

- Der Stand wird aus gelaufenen Einheiten, Rückmeldungen und bestätigten Änderungen **berechnet**, nicht separat gespeichert. Gespeichert wird wie
  heute nur die bestätigte Änderung. Voraussichtlich ist keine Migration nötig; das ist vor der Umsetzung zu bestätigen.
- Nur eine Funktion berechnet ihn. Plan-Check, P2, P3, P1 und Validator lesen denselben Wert.

### 3.2 Regeln

| Nr. | Regel | Ersetzt |
|---|---|---|
| R1 | **Tragfähig** ist, was in mindestens zwei regulären Wochen erreicht und vertragen wurde. Entlastung, Taper, Wettkampfwochen und angebrochene Wochen zählen weder positiv noch negativ. | P2-Median, Blockade 2 |
| R2 | **Eine bestätigte und vertragene Steigerung gehört zum Stand.** Sie bleibt, bis ein neuer Grund zur Reduktion vorliegt. | Einmalschritte des Plan-Checks, Blockade 1 |
| R3 | **Ein Schrittzähler.** Frühestens nach zwei vertragenen Wochen folgt der nächste Schritt. Jeder Nachweis zählt einmal, bei Steigerung und bei Reduktion. | drei Nachweisregister |
| R4 | **Achse nach Zielbedarf**, statt fester Wechsel. Halbmarathon und Marathon: zuerst der lange Lauf, solange sein Anteil passt, sonst der Umfang, der ihn trägt. 5 und 10 km: Umfang und Häufigkeit vor dem langen Lauf. | Achsenwechsel |
| R5 | **Jeder Schritt kommt minutengenau im Plan an** oder wird mit Grund nicht angeboten (Kern in Stufe 1 vorhanden). | Phantom-Schritte, 5-Minuten-Raster |
| R6 | **Reduktion einmal, in einer festen Reihenfolge:** Qualität, Umfang, langer Lauf, Häufigkeit. Der frühere Stand bleibt als Ziel erhalten. | D4, P3-Reduktionskette |
| R7 | **Rückkehr in Stufen** nach Dauer und Grund der Unterbrechung, nur bei guten Rückmeldungen (Abschnitt 5). | heutiger R-Pfad ohne Rückweg |
| R8 | **Qualität bleibt erhalten**, wenn Umfang oder langer Lauf steigen. Sie entfällt nur aus Sicherheitsgründen, in Taper oder Entlastung oder wenn sie noch nicht vertragen wird. | Verdrängung durch Umfang |
| R9 | **Sicherheit steht darüber.** Medizinische Sperren, Schmerz, Belastungssignale, absolute Deckel und Bestätigung bleiben unverändert. | – |

### 3.3 Trainingsbibliothek und Zeitraster

- **Lange Läufe minutengenau** auf allen Stufen. Heute gibt es das feine Raster nur bis 45 min. Darüber gelten 5-Minuten-Schritte, und jeder
  Deckel dazwischen sperrt den ganzen Schritt.
- **Lockere Läufe bis 60 min** für E und X. Der Rahmen `easyMinutesRange` erlaubt X bereits 60 min, die Bibliothek endet bei 50 min. Für E
  ist eine Anhebung von 50 auf 60 min ein eigener Entscheid (E3). Ohne längere lockere Läufe stösst jeder Umfang bei gegebener
  Anzahl Trainingstage an eine feste Grenze.
- **Qualität über Wiederholungen**, nicht über das Raster. Ein- und Auslaufen dürfen um bis zu 5 min angepasst werden.
- Die App zeigt gerundete Werte. Gerechnet und geprüft wird mit exakten Minuten.

## 4. Entwicklung der einzelnen Grössen

| Grösse | Regel | Grenze |
|---|---|---|
| Langer Lauf | +5 min pro Schritt, darunter der genaue zulässige Rest | persönlicher Deckel 1,10 (MED-P3-2 bleibt gesperrt), Anteil 45 %, absolute Deckel |
| Umfang | +5 % pro Schritt (heutiger B-5-Rahmen) | MED-P3-1 nur mit Freigabe |
| Häufigkeit | ein Lauf mehr mit mindestens 20 min, nur an freien Trainingstagen und mit Ruhetag | gewählte Trainingstage |
| Qualität | bestehende Dosisgrenzen; Umfang nie auf Kosten vertragener Qualität | eine Einheit pro 7 Tage |

**Umfang und langer Lauf gemeinsam (E5).** Heute steigt pro Schritt nur eine Achse. Ein um 5 min längerer langer Lauf erhöht die Woche
ohnehin um 5 min. Vorschlag: Das gilt als **ein** Schritt, solange die Woche im B-5-Rahmen bleibt. Damit entfällt die häufigste
Sperre ohne neue Obergrenze.

## 5. Wiederaufbau nach Reduktionen und Pausen (Stufe 3)

Startpunkt ist die Rückkehrwoche aus Stufe 1. Vorschlag für den Weg danach, alles **zu bestätigen durch eine Fachperson**:

| Unterbrechung | Erste Woche | Weg zurück |
|---|---|---|
| 1 Woche, gesund | rund 80 % des früheren Stands, keine neue Steigerung | Folgewoche früherer Stand |
| 2 bis 3 Wochen, gesund | Stufe 1: ohne Qualität, langer Lauf ≤ 45 min | in 3 bis 5 vertragenen Wochen bis 80–90 % des früheren Stands; Qualität erst nach zwei vertragenen Wochen |
| 4 Wochen und mehr | Stufe 1 | früherer Stand nur noch Orientierung, Aufbau ab gemessenem Stand |
| Krankheit, Warnzeichen, Schmerz | bestehende medizinische Regeln | **kein** beschleunigter Weg |
| schlechte Wochen ohne Pause | höchstens 110 % der gelaufenen Wochen | sobald die Rückmeldungen gut sind, wie „1 Woche“ |

Auf dem Weg zurück gilt eine höhere Steigerung als B-5, weil der Körper die Belastung bereits kannte. Das ist plausibel, aber für
Hobbyläufer **nicht mit einer festen Zahl belegt**. Es öffnet faktisch SW-P2-06 und braucht eine Fachperson. Ohne diesen
Entscheid bleibt `M-Erfahren` nach drei Wochen Pause bei höchstens 65 min pro Woche [G].

## 6. Anfänger mit langer Vorbereitung

`M-Anfaenger-42Wo` erreicht heute 80 min pro Woche und 45 min im langen Lauf [G]. Gründe sind die 5-%-Grenze bei kleinen Umfängen
(+5 % von 70 min sind 3,5 min), der Deckel der Stufe I und nur zwei bis drei Läufe.

Vorschlag in dieser Reihenfolge, jeweils mit Bestätigung und zwei vertragenen Wochen:

1. drei Läufe pro Woche;
2. lange Läufe minutengenau bis zum bestehenden Deckel;
3. Umfang in 5-Minuten-Schritten statt 5 % (**MED-P3-1**, bleibt bis zur Freigabe gesperrt);
4. Stufe E erst mit dokumentierter Basis, wie heute.

42 Wochen sind **keine Garantie** für Marathonfähigkeit. Zwischenziele (10 km, Halbmarathon) sollen angeboten werden, wenn P1 den
Aufbau als nicht ausreichend einstuft. Der Plan erzwingt nie Zielwerte.

## 7. Entscheide

| Nr. | Frage | Empfehlung | Wer | Stufe |
|---|---|---|---|---|
| E1 | Ein gemeinsamer, berechneter Belastungsstand (R1–R3)? | Ja | PO + SW (SW-P2-01…05, SW-P3-01/02) | 2 |
| E2 | Vertragene Steigerungen dauerhaft übernehmen, Einmalschritte des Plan-Checks abschaffen? | Ja | PO + SW | 2 |
| E3 | Lange Läufe minutengenau, lockere Läufe bis 60 min auch für E? | Ja | SW (SW-P2-09 erweitern) | 2 |
| E4 | Achse nach Zielbedarf (R4)? | Ja | SW | 2 |
| E5 | Längerer langer Lauf und zugehöriger Umfang als ein Schritt? | Ja, nur im B-5-Rahmen | SW | 2 |
| E6 | Mindestdosis bei Anfängern nach schlechten Wochen statt leerer Wochen? | Ja, z. B. 2 × 20 min, wenn kein medizinischer Grund vorliegt | SW + MED | 3 |
| E7 | Rückkehrpfad mit schnellerem Wiederaufbau (Abschnitt 5)? | Ja, aber nur mit fachlich bestätigten Zahlen | SW + MED (SW-P2-06) | 3 |
| E8 | 5-Minuten-Schritte bei kleinen Umfängen? | Erst fachlich prüfen lassen | MED-P3-1 | 3 |

**Nicht vorgeschlagen:** MED-P3-2, MED-P3-3, SW-P2-08 und SW-P2-11 zu öffnen, eine zweite Qualitätseinheit pro Woche oder feste Zielwerte
pro Distanz.

## 8. Prüfung der 16 Abnahmekriterien

Keines wird unverändert als pauschale Hürde empfohlen, wenn es kurze Historien, Pausen oder unrealistische Ziele falsch behandelt.
„Heute“ ist der Stand nach Stufe 1.

| Nr. | Kriterium (Entwurf) | Eignung | Empfohlene Fassung | Heute |
|---|---|---|---|---|
| 1 | Erste Wochen ≥ 90 % der dokumentierten Basis | **ungeeignet als Pflicht**: bestraft vorsichtigen Start bei kurzer Historie, Selbstangabe und Pause | Nur bei vier dokumentierten, regelmässigen Wochen ohne Pause: 80–105 %, mit Grund bei Abweichung | 73–100 % |
| 2 | Basis sinkt nie bei guter Verträglichkeit | geeignet, Begriff klären | Der **gemessene** Stand sinkt nicht. Eine Selbstangabe darf durch Messwerte ersetzt werden | verfehlt (7 von 17, inklusive Ersatz von Selbstangaben) |
| 3 | ≥ 3 wirksame Schritte in 16 Wochen oder P1-Grund | **anpassen**: eine feste Zahl erzwingt Steigerung | Jede Gelegenheit wird genutzt oder begründet. Drei Schritte sind Messgrösse, nicht Pflicht | 0–2 (42 Wochen: 6) |
| 4 | Keine Phantom-Schritte | geeignet | unverändert | erfüllt |
| 5 | Vertragene Schritte bleiben im Stand | geeignet | gilt bis zum nächsten Reduktionsgrund | verfehlt |
| 6 | Regelmässige lange Läufe schrumpfen nicht | geeignet mit Ausnahme | ausser Entlastung, Taper, Reduktionsgrund oder Deckel | teils (Rückfall nach Einmalschritt) |
| 7 | Qualitätswochen höchstens −20 % | geeignet nur bei gutem Verlauf | Verläufe „gut“ und „schwankung“; bei Pause oder Schmerz ist weniger Qualität richtig | erfüllt |
| 8 | Langer Lauf ≤ +10 % gegenüber dem längsten in 30 Tagen | **anpassen**: bei 30 min wären nur 3 min erlaubt; nach Pausen fehlt der Bezug | ab 45 min als Regel; darunter gilt der 5-Minuten-Entscheid (MED-P3-2); nach einer Pause gilt der Rückkehrpfad | 7 Fälle, alle ≤ 45 min |
| 9 | Keine Woche > 15 % über den letzten vier gelaufenen | geeignet | 10 % wie in Stufe 1; unter 75 min eigene Regel nach Fachentscheid (O1, O2); Rückkehrpfad nach E7 ausgenommen | ab 75 min erfüllt, darunter 12 Fälle |
| 10 | Erste Woche nach ≥ 3 Wochen Pause ohne Intensität und alten langen Lauf | geeignet, zu eng | bereits ab 14 Tagen, wie in Stufe 1 | erfüllt |
| 11 | Keine Steigerung bei Schmerz oder wiederholt schlechter Rückmeldung | geeignet, zwingend | unverändert, nicht abwägbar | erfüllt |
| 12 | Dieselben Wochen reduzieren einmal | geeignet | unverändert; medizinische Stopps ausgenommen | erfüllt |
| 13 | Nach einer Reduktion geht es wieder aufwärts | **anpassen**: kein Automatismus nach Krankheit oder langer Pause | nur bei guten Rückmeldungen und genügend Zeit bis zum Taper; Ziel ist der frühere Stand, nicht das Wettkampfziel | verfehlt |
| 14 | Ausgelassene Einheiten: höchstens 15 % weniger Umfang | geeignet als Messgrösse | gilt bis etwa 15 % ausgelassener Einheiten; darüber folgt der Plan der Realität | nicht als Hürde geprüft |
| 15 | Null Ablehnungen eigener Vorschläge | geeignet, zwingend | unverändert | erfüllt |
| 16 | Jede Sperre hat einen Grund | geeignet | Grund muss für Laien verständlich sein und sagen, was hilft | Codes vorhanden, Texte teils technisch |

**Zusätzlich empfohlen:**

- **17 Ehrliches Ziel:** Reichen Historie oder Zeit nicht, meldet P1 das, und der Plan steigert **nicht** schneller.
- **18 Keine leeren Wochen** ohne medizinischen Grund, Pause oder Wettkampf (heute 17).
- **19 Kurze Historie:** Kriterien 1, 3, 5 und 13 gelten erst nach vier gemessenen Wochen.

**Zwingend** (null Verstösse): 4, 9, 10, 11, 12, 15, 17. **Qualitätsziele** mit Begründungspflicht: die übrigen.

## 9. Umsetzung und Risiken

1. Berechneten Stand einführen und **nur anzeigen**, parallel zu heute, mit Vergleich über die 119 Verläufe.
2. P2, P3 und Plan-Check nacheinander auf den Stand umstellen; danach alte Register und Einmalschritte entfernen.
3. Bibliothek erweitern, Achsenwahl umstellen.
4. Stufe 3 hinter eigenen, gesperrten Freigaben ergänzen.

| Risiko, im Prototyp beobachtet [P] | Gegenmassnahme |
|---|---|
| Qualitätswochen rund halbiert | R8 vor R4 umsetzen, Kriterium 7 als Messgrösse |
| Langläufer: langer Lauf 150 → 126 min | regelmässig vertragenen langen Lauf schützen (Kriterium 6), Anteil 45 % nur für Steigerungen |
| Einsteiger mit ausgelassenen Einheiten fallen auf 33 min ohne langen Lauf | R1: einzelne Ausfälle senken den Stand nicht |
| Spitzen bis 345 min bei Erfahrenen | Wochendeckel aus gelaufenen Wochen (Stufe 1) gilt für jede Steigerung |

Bestätigte Pläne bleiben lesbar. Die Umstellung wirkt nur auf neue, bestätigte Änderungen.

## 10. Verbindliche offene Punkte aus dem unabhängigen Review (29.12.2026)

Codex hat Stufe 1 auf `3b2ab6e` geprüft: P0 0, P1 0, P2 2 (**beide Pilotblocker**), P3 1. GO für Merge und Deployment bei Scientific off,
**NO-GO für die Pilotaktivierung**. Der Product Owner hat die folgenden Punkte verbindlich für Stufe 2 und 3 übernommen. Stufe 1 wird
dafür nicht mehr geändert. Jeder Punkt braucht einen Entscheid oder Nachweis, bevor eine Pilotaktivierung beurteilt wird.

| Nr. | Offener Punkt | Gehört zu | Erledigt, wenn |
|---|---|---|---|
| O1 | **Zwölf Belastungssprünge unter 75 min** bleiben. Das Testkriterium „18 → 0“ zählt sie nicht (Liste unten). | R1, R7, E6, E8, Kriterien 8 und 9 | Die Regel für kleine Umfänge ist fachlich entschieden, und das Kriterium misst auch unter 75 min |
| O2 | **110 % / mindestens 75 min** (`H.recentLoadReturn`) ist fachlich nicht freigegeben. Ein technisches GO ersetzt die Freigabe nicht. | E6, E7 | Eine Fachperson hat die Werte bestätigt oder ersetzt |
| O3 | **Der Rückkehrschutz greift erst nach geöffnetem und bestätigtem Plan-Check.** Bis dahin bleibt die geplante Woche unverändert sichtbar. | R7, R9 | Entschieden ist, wie Laufende ohne Plan-Check geschützt werden, ohne die Bestätigungspflicht zu umgehen |
| O4 | **Kein ausdrücklicher Wiedereinstiegshinweis** im regulären Trainingsablauf nach einer Pause | R7, Kriterium 16 | Der Hinweis erscheint dort, wo die nächste Einheit gezeigt wird |
| O5 | **17 leere Trainingswochen ohne ausreichende Erklärung** | E6, Kriterium 18 | Keine unbegründete leere Woche; sonst nennt die App Grund und nächsten Schritt. Keine Mindestdosis ohne Fachentscheid |
| O6 | **Kein nachhaltiger Wiederaufbau** nach Reduktionen und Pausen | R6, R7, E7, Kriterium 13 | Der Rückkehrpfad ist fachlich bestätigt und in den 119 Verläufen nachgewiesen |
| O7 | **Ursache des Datenbank-Paralleltestfehlers unbestätigt.** Der Test `peki-adaptation-safety-concurrency.mjs` (Runde 2) meldete einmal `22023` statt `MP409`; die Manipulation wurde abgelehnt. Vermutet ist die Startreihenfolge der zwei Prozesse. | technische Abklärung | Die Ursache ist durch Wiederholungen belegt. Ein erneutes Auftreten wird untersucht und nicht nur neu gestartet |

**Zu O1:** höchste der letzten vier gelaufenen Wochen → geplante reguläre Woche, in Minuten:

| Verlauf | Fälle |
|---|---|
| nach drei schlechten Wochen (8) | M-Anfänger 29 → 68, M-Anfänger 42 Wochen 29 → 60, 5-km- und 10-km-Anfänger je 40 → 70, HM-Anfänger 40 → 63, HM-Wiedereinstieg 45 → 70, HM kurze Historie 56 → 75, 5 km Freizeit 60 → 75 |
| mit ausgelassenen Einheiten (4) | 5-km- und 10-km-Anfänger je 55 → 70, M-Anfänger 42 Wochen zweimal 64 → 73 |

Auf der Basis `44ad08b` waren es zehn. Die zwei zusätzlichen (HM kurze Historie, 5 km Freizeit) lagen vorher über 75 min und werden neu bei
75 min gekappt.

### Stand nach Stufe 2 und 3 (29.12.2026)

Stufe 3 ist umgesetzt, aber gesperrt: [Stufe 3](CP_SCIENTIFIC_LOAD_MODEL_STAGE3_PROPOSAL.md).

| Nr. | Stand | Was fehlt |
|---|---|---|
| O1 | **Technisch gelöst, gesperrt.** Stufe 2: 11 Fälle, bis +39 min. Stufe 3: 26 Fälle, aber keiner über +10 min. Die Messung zählt auch unter 75 min | Fachentscheid `SW-S3-1`, `SW-S3-4`, `MED-S3-1` |
| O2 | **offen.** 75 min gelten in Stufe 2 unverändert; S3-1 ersetzt sie durch die eigenen Wochen (+10 min) | Fachentscheid `SW-S3-1`. Der Wert 110 % bleibt ein Warnsignal, keine belegte sichere Grenze |
| O3 | **erledigt als Hinweis.** Vor dem Start steht die Prüfung als Hauptknopf; der Plan ändert sich nur nach Bestätigung | Product Owner bestätigt, dass «Trotzdem zur Einheit» für lockere Einheiten bleiben darf |
| O4 | **erledigt.** Hinweis mit Knopf auf Home, in Übersicht und Plan, mit Browsertest | – |
| O5 | **erledigt.** 17 → 3 (Stufe 2, alle mit gemeldetem Schmerz) → 0 (Stufe 3) | – |
| O6 | **Technisch gelöst, gesperrt.** Gesunde Pause: Wiederaufbau über erfolgreiche Einheiten, höchstens +20 % pro Stufe | Fachentscheid `SW-S3-2`, `MED-S3-2` |
| O7 | **erledigt, Ursache reproduziert** (unten) | – |

**Zu O7:** Der Test startete zwei Prozesse und verliess sich auf feste Wartezeiten. Unter normaler Last liefen 40 von 40 Wiederholungen richtig. Startet der
erste Prozess künstlich 0,25 s oder mehr später, scheitert der Test jedes Mal, mit genau dem Bild aus der CI (`22023` statt `MP409`, in anderen Runden umgekehrt).
Bei 0,15 s nicht. Es war also ein Fehler im Test: Beide Ablehnungen sind richtig, und die Plan-Identität blieb in jedem Lauf unverändert. Der Test
wartet jetzt auf den tatsächlichen Sperrzustand der Datenbank. Danach bestanden 105 von 105 Wiederholungen mit je vier Runden, 45 davon mit
künstlicher Verzögerung. **Restunsicherheit:** Für den damaligen CI-Lauf selbst ist die Verzögerung nicht aufgezeichnet; sie ist aus dem identischen Fehlerbild geschlossen.

## 11. Was jetzt entschieden werden kann

- **Product Owner:** E1 und E2 als Richtung, die überarbeiteten Kriterien aus Abschnitt 8 und die Reihenfolge aus Abschnitt 9.
- **Sportwissenschaftliche Fachperson:** E3 bis E5, danach E6 und E7 mit konkreten Zahlen.
- **Ärztliche Fachperson:** E6 bis E8.

Ohne die Fachentscheide lässt sich Stufe 2 im Testkontext bauen und prüfen, aber nicht aktivieren.
