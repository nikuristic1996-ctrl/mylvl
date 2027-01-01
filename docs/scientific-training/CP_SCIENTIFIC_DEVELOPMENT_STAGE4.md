# Coach Peki – Entwicklungsplan (Stufe 4)

Stand: 30.12.2026 · Engine 2.1.0, Kennung `cp-dev-1`, Bibliothek `s4-draft-1+dev-1`. **Entwurf ohne sportwissenschaftliche oder medizinische Freigabe. In Produktion und im
Pilot geschlossen.** Ersetzt keine frühere Entscheidung; persönliche Ergebnisse gehören nicht ins Repository.

## 1. Problem und Lösung

Bisher wiederholte ein Plan die heutige Belastung in jeder Woche und wuchs nur durch einzelne, spätere Schritte. Darum blieben Umfang, langer Lauf und Qualität monatelang fast gleich.
Stufe 4 gibt dem **bestehenden** Planner einen Wochenpfad von der heutigen Belastung bis zum Wettkampf. Es gibt keine zweite Engine: Planaufbau, Bibliothek, Schutzregeln, Prüfung auf dem Server,
Vorschau und Bestätigung bleiben dieselben. Alle künftigen Wochen sind vorläufig. Jeden Montag wird der Pfad an die wirklich gelaufenen Wochen angeschlossen.

| Datei (`shared/domain/peki/scientific/`) | Aufgabe |
|---|---|
| `development.ts` | Zahlen, Freigaben, Einschätzung des Läufers, Wochenpfad, Ziel, gemeinsame Zählregel |
| `developmentLibrary.ts` | Vorlagen W25–W34; die Einheit steht vollständig im Schlüssel, z. B. `w12_5x400m124F.400m240_c10` |
| `developmentPlan.ts` | Einheiten einer Woche, Reihenfolge der Qualität je Distanz |
| `developmentReview.ts` | Wochenauswertung und Vorschau |
| `trainingPace.ts` | Tempobereiche; Zeit und Kilometer jeder Einheit |

Geändert: `planner.ts`, `revision.ts` (Prüfung `dev_*`), `protection.ts`, `adapt.ts`, `server.ts` (Vorschauart `development`), `simulation.ts`, `planDocument.ts`, `library.ts`, `types.ts`.

## 2. Freigaben

`developmentOpen` verlangt alle acht Freigaben **und** einen freigegebenen Status; bis dahin öffnet nur der synthetische Kontext `test_only` (Tests und Simulation).

| Freigabe | Inhalt |
|---|---|
| SW-S4-1 | Wochenumfang: +10 % zurück zu einem wiederholt gelaufenen Umfang, darüber +5 % (unter 180 min +8 %, unter 80 min +10 min), höchstens zwei Wachstumswochen je Block, Entlastung −20 % |
| SW-S4-2 | Langer Lauf: höchstens +10 % und +15 min (über den wiederholt gelaufenen längsten Lauf hinaus +10 min), höchstens zwei Schritte je Block, höchstens 40–50 % der Woche je nach Distanz |
| SW-S4-3 | Qualität: Abfolge je Distanz und Phase, höchstens 14,5 % der Woche und 30 min, eine Einheit in sieben Tagen |
| SW-S4-4 | Planungskategorie aus Aufzeichnungen, längerer Historie oder stimmigen Angaben |
| SW-S4-5 | Abgestufte Gültigkeit von Leistungen; Schätzung von Tempo, Zeit und Distanz |
| SW-S4-6, MED-S4-1 | Wochenentscheid: einzelne Ausfälle neutral, wiederholte reduzieren, drei Wochen fast ohne Laufen gelten als Pause |
| MED-S4-2 | Wiederaufbau: ohne gesundheitlichen Grund bis +20 % je Woche, sonst +10 % und tieferer Beginn |

Keine dieser Freigaben ist erteilt. Bestehende SW-/MED-Sperren sind unverändert.

Den Plan ohne Wochenentwicklung nutzen ist eine eigene, ebenfalls gesperrte Stufe: [Stufe A](CP_SCIENTIFIC_STAGE_A.md). `developmentOpen` verlangt dafür zusätzlich deren Basisbedingungen.

## 3. Regeln

- **Sechs getrennte Fragen:** Trainingserfahrung, belegte Ausdauer, belegte Geschwindigkeit, aktuelle Leistung, aktuelle Belastung, gesundheitliche Einschränkung. Die Kategorie (I Einstieg,
  E regelmässig, X erfahren) steht getrennt von der Datenqualität (`recorded`, `history`, `self_reported`, `none`).
- **Historie:** Aufzeichnungen der letzten 365 Tage. Ein einzelner Ausreisser bestimmt den Plan nicht; gezählt wird der zweitgrösste Wert.
  Für die Steigerung gilt zusätzlich Abschnitt 3.1.
  Die Datenbankfunktion `peki_read_activity_basis` gibt höchstens 120 Tage frei. Die Edge Function fragt deshalb zurzeit höchstens 118 Tage an; ältere Läufe fliessen erst nach einer eigenen, separat
  freizugebenden Migration ein.
- **Ohne Aufzeichnungen:** Stimmige Angaben ergeben einen vollwertigen Plan, der bei 90 % des angegebenen Umfangs beginnt. Bei Widersprüchen sind es 70 %, eine vorsichtigere Kategorie und ein Hinweis.
  Angaben erscheinen nie als belegt. Zwei freiwillige Fragen sind neu: Laufjahre und längster bisheriger Wettkampf. Ohne Leistung plant Peki nach Gefühl und bietet einen freiwilligen Test an.
- **Obergrenzen** (Orientierung, keine Pflichtziele): Woche 35/45/50/60 km, langer Lauf 14/18/22/32 km für 5 km/10 km/Halbmarathon/Marathon. Wer schon mehr läuft, wird nicht darunter gedrückt.
- **Qualität:** Steigerungen, Fahrtspiel, Distanz- und Zeitintervalle, Schwelle, Tempo, Steigerungslauf, Renntempo, langer Lauf mit schnelleren Abschnitten. Von Stufe zu Stufe wächst eine Grösse;
  mehr als 6 min zusätzliche Arbeit auf einmal gibt es nicht. Eine Stufe zählt nur, wenn an dem Tag gelaufen wurde.
- **Tempo:** Zielzeit, realistische Schätzung und Trainingstempo sind getrennt. Das Renntempo im Training ist höchstens 2 % schneller als die Schätzung. Ältere Leistungen gelten weiter, mit breiteren Bereichen.
- **Zählregel** (Entscheid, Plan-Check und Prüfung gemeinsam): Eine Woche zählt ab 70 % als geplant gelaufen, ein langer Lauf ab 90 %. Alles andere zählt mit den wirklich gelaufenen Minuten.
- **Gesundheit:** Stopp blockiert. Krankheit oder Beschwerden frieren das Wachstum ein. Ist die Meldung bestätigt beendet und seit der Woche davor keine Woche wie geplant gelaufen, gilt der vorsichtige Wiedereinstieg ([Befund und offene Fragen](CP_SCIENTIFIC_RELEASE_REQUIREMENTS.md)). Eine fehlende freiwillige Rückmeldung ist neutral.

### 3.1 Mehr gelaufen als geplant

**Erbrachte Leistung** (`endurance`, z. B. längster Lauf) und **belegte Belastbarkeit** (`proven`) sind zwei Werte. Nur `proven` trägt eine Steigerung.

| Rückmeldung | Wiederholt | Einmalig |
|---|---|---|
| Positiv (beantwortet, nicht negativ) | zählt | langer Lauf, weniger als 30 Tage alt: höchstens 1,10 × wiederholter Wert |
| Keine | zählt als objektive Aufzeichnung, gilt aber nicht als bestätigt | zählt nicht und reduziert nichts |
| Negativ (`feedback.ts`) | zählt nicht als Grundlage | zählt nicht als Grundlage |

- Das 30-Tage-Fenster ist **exklusiv**: Ein 29 Tage alter Lauf liegt innerhalb, ein genau 30 Tage alter ausserhalb.
- Eine Rückmeldung gehört zu genau einem Lauf: zum verknüpften (auch über ein bekanntes Duplikat) oder ohne Verknüpfung zum einzigen Lauf des Tages. Eine Verknüpfung, die ins Leere führt, wird nie auf einen
  anderen Lauf desselben Tages übertragen. Ohne klare Zuordnung bestätigt eine Rückmeldung nichts. Eine negative zählt weiter für die Woche, und unbewertete Läufe dieses Tages tragen keine Steigerung.
- Schlecht vertragene Wochen und Läufe bleiben in allen Summen, in der 30-Tage-Grenze der Sprungprüfung und im Plan-Check. Für die Obergrenze des nächsten Schrittes zählen sie höchstens wie geplant.
- «Wiederholt» ist unverändert der zweitgrösste Wert: Wochen aus 26 Wochen, lange Läufe von zwei verschiedenen Tagen aus 365 Tagen.
- Die Auswertung nennt Mehrleistung als Grund (`REPEATED_EXTRA_WEEK`, `EXTRA_LONG_RUN`), wenn der Plan ohne sie sichtbar tiefer läge. Dafür wird derselbe Pfad mit den geplanten Minuten gerechnet. Die 115-%-Regel ist unverändert.
- Keine Steigerungsgrenze wurde geändert. Nachweis: `tests/pekiOverload.test.mjs`. Garmin-Runden: [Machbarkeit](../GARMIN_INTERVAL_FEASIBILITY.md).

### 3.2 Qualitätseinheiten: was wirklich gelaufen wurde

`qualityEvidence.ts` beurteilt jede Qualitätseinheit einzeln. **Gesamtdauer und Durchschnittstempo beweisen keine schnellen Abschnitte**; sie können nur eine unpassende Angabe widerlegen.

| Quelle | Woher | Wirkung |
|---|---|---|
| aufgezeichnet | Abschnitte der Uhr. Heute liefert sie niemand ([Garmin](../GARMIN_INTERVAL_FEASIBILITY.md)) | zählt; unklare oder automatische Runden zählen als «unbekannt» |
| angegeben | freiwillige Frage nach der Einheit: wie geplant / anders / keine schnellen Teile | zählt; Mehrleistung nur, wenn sie samt Einlaufen und Pausen in den verknüpften Lauf passt |
| angenommen | keine Angabe | wie bisher: gilt als geplant gelaufen, nie als Mehrleistung |

- **Mehr** heisst: keine Wiederholung und keine Länge kleiner als geplant, eine davon grösser, nicht langsamer, ohne deutlich längere Pausen.
- **Einmal mehr** wird genannt und ändert nichts. **Ab dem zweiten Tag** derselben Art (schnell, Schwelle/Tempo, Renntempo, moderat) rückt die Stufenfolge je weiterem Mal um eine Stufe vor.
  Alle Grenzen bleiben: höchstens 6 min mehr als bisher gezeigt, 14,5 % der Woche, 25 oder 30 min je Kategorie, eine Qualitätseinheit in sieben Tagen. Stufen, die weniger verlangen als bei derselben Intensität
  schon zweimal gezeigt, entfallen.
- **Unter 90 % oder langsamer:** Die Stufe kommt noch einmal, nach zwei bekannten Fehlversuchen in Folge geht es eine Stufe zurück.
- **Negative Rückmeldung oder Schmerz:** Die Einheit trägt nichts, die Stufe kommt noch einmal. Bei Reduktion, Wiederaufbau, Schmerz oder überlasteten Wochen wirkt keine Mehrleistung.
- **Schneller als geplant:** Wird genannt, ändert aber weder Tempo noch Stufe. Tempobereiche ändern sich nur durch Wettkampf oder Testlauf.
- **Entlastung, Taper, Wiederaufbau:** Zusätzliche Arbeit trägt nichts. Steigerungen (Strides) sind Technik und tragen keine Steigerung.
- **Widerspruch** zwischen Uhr und Angabe bei Anzahl, Länge oder Tempo: Der kleinere Wert zählt, und nichts über dem Plan. Das gilt auch, wenn beide über dem Plan liegen. Eine nicht genannte
  Pace widerspricht nichts; eine genannte wird nie übergangen. Kein Widerspruch sind Längen innerhalb von 15 % und eine Pace am Rand des Bereichs (bis 2,5 % schneller, 5 % langsamer). Pausen
  erfragt MYLVL nicht; deutlich längere aufgezeichnete Pausen tragen wie bisher keine Mehrleistung.
- **Leitern, Fahrtspiele und Einheiten mit ungleichen Abschnitten** gelten höchstens als wie geplant. Nicht als zusätzlicher Nachweis zählen: mehr oder längere Abschnitte einer Leiter, andere Kombinationen
  (z. B. zehn kurze statt fünf lange), Steigerungen und Aufzeichnungen mit abgeschnittenen oder automatischen Runden. Weniger als 90 % oder langsamer hält die Stufe auch hier.
- Ein Lauf belegt höchstens eine Einheit; Duplikate zählen einmal.
- Der Wochenumfang steigt durch mehr Qualität nicht; dafür gilt weiter §3.1. Läuft jemand durch Zusatzarbeit deutlich weiter als sonst, ersetzt die bestehende Sprungprüfung die nächste harte Einheit.

**Speicherung:** Die am 01.01.2027 produktiv angewendete Migration `20270101212848_peki_quality_feedback.sql` lässt `feedback.quality` in `peki_complete_linked_workout` und in der Dokumentprüfung zu, nur für
Qualitätseinheiten eines Entwicklungsplans. Reihenfolge: 1. Migration, 2. Edge Function `peki-scientific`, 3. Frontend. Ohne die Migration wird eine solche Rückmeldung abgelehnt; bestehende Rückmeldungen
sind nie betroffen. Rückweg umgekehrt; gespeicherte Angaben müssen vor dem Entfernen der Migration aus den Plänen. **Schutz der Migration:** Sie vergleicht die vollständigen Definitionen der drei Funktionen (SHA-256 von `pg_get_functiondef`) und kennt nur zwei Zustände: vollständig ursprünglich (migrieren, Ergebnis prüfen) und vollständig migriert (nichts tun). Alles andere, auch ein Teilstand oder Zieltext in einem Kommentar, bricht mit `55000` ab, ohne etwas zu ändern (`tests/fixtures/peki-quality-migration-guard.mjs`). **Weiter gesperrt:** Die Dokumentprüfung nimmt die Vorlagen W25–W34 nicht an, ein
Entwicklungsplan kann also nicht gespeichert werden. Das zu ändern gehört zur Freigabe von Stufe 4. Eine Garmin-Datei ist für nichts davon nötig.

Nachweis: `tests/pekiQuality.test.mjs` (Szenarien A–P), `repro-development/quality-scenarios.mjs`. Von den 205 Referenzverläufen sind 192 unverändert, darunter alle ohne schlechte Rückmeldung; in den anderen 13 wird eine schlecht
vertragene Stufe wiederholt.

Unverändert verbindlich sind: absolute Grenzen des langen Laufs (180 min / 32 km beim Marathon), höchstens +10 % über den längsten Lauf der letzten 30 Tage, eine Qualitätseinheit in sieben Tagen, Taper und Renntagsschutz.

## 4. Anzeige

Jede Einheit zeigt Dauer und geschätzte Kilometer; das massgebende Mass steht vorne. Jeder Abschnitt hat einen Tempobereich, sofern eine Tempogrundlage besteht. Jede Woche zeigt Einheiten, Zeit, Kilometer,
langen Lauf und intensiven Anteil, der Plan Summen, umfangreichste Woche, längsten Lauf und Entwicklung. Schätzungen tragen «≈». Aktivitäten und Garmin-Daten sind nicht betroffen.

## 5. Nachweis

[Simulation über den echten Serverweg](repro-development/README.md) mit 205 synthetischen Verläufen, `tests/pekiDevelopment.test.mjs`, `tests/pekiPreviewSimulation.test.mjs`, Browser-Tests.
Die 152 Verläufe der früheren Regeln sind mit geschlossener Stufe 4 byte-identisch zu `main` 7d39d3c.

## 6. Grenzen und offene Entscheide

- **Zeitgrenze langer Lauf:** 32 km dauern bei 7:00 min/km 3 h 44 min. Die verbindliche Grenze von 180 min verhindert das; bei diesem Tempo sind rund 25 km möglich.
- **Kurze Vorbereitung:** Von 60 min langem Lauf ist in 16 Wochen kein voll vorbereiteter Marathon möglich. Der Plan sagt das, statt schneller zu steigern.
- **Eine Qualitätseinheit pro Woche** ist eine bestehende Schutzregel; darum liegt der intensive Anteil meist bei 8 bis 14 %.
- Tempo und Kilometer sind Schätzungen, das Wachstum der Leistung ist eine Annahme.
- **Reihenfolge einer späteren Veröffentlichung:** Edge Function `peki-scientific` vor der App, weil ältere Serverversionen die beiden neuen Profilfelder ablehnen. Sie werden nur gesendet, wenn sie ausgefüllt sind.
- **Fachlich offen (Mehrleistung):** Trägt wiederholte Belastung ohne jede Rückmeldung eine Steigerung auf Dauer? Genügt «normal, RPE 4» als positive Rückmeldung für die Ausnahme eines einzelnen langen Laufs?
- **Fachlich offen (Qualität, SW-S4-3):** Darf eine zweimal gezeigte Mehrleistung die Abfolge um eine Stufe vorziehen, auch zwischen Fahrtspiel und Intervallen? Reichen 90 % als «geschafft»? Ist die Wiederholung einer
  schlecht vertragenen Stufe richtig? Soll wiederholt schnelleres Tempo je ohne Testlauf die Bereiche ändern (heute nein)?
- **Migration vor einer Öffnung (nicht erstellt, braucht Freigabe):** `peki_scientific_document_errors` und die RPC `peki_complete_linked_workout` lassen in der Rückmeldung nur `rpe`, `recovery`, `pain` (und Notiz) zu.
  Das optionale Feld `quality` muss dort mit denselben Grenzen wie `qualityAnswerOk` erlaubt werden, zusammen mit den Vorlagen W25–W34, die heute ebenfalls abgelehnt werden.
- Vor einer Öffnung nötig: Fachprüfung der acht Freigaben und eine Entscheidung zur Zeitgrenze von 180 min.
