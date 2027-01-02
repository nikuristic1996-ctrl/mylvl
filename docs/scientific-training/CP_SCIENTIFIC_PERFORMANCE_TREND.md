# Leistungsentwicklung über mehrere Läufe

Auftrag 83623. Code: `shared/domain/peki/scientific/performanceTrend.ts`. **Entwurf, gesperrt, ohne sportwissenschaftliche oder
medizinische Freigabe.** In Produktion und Pilot geschlossen; offen nur in synthetischen Tests. Keine Diagnose, kein Behandlungsplan.

## 1. Bestandsaufnahme

| Anforderung | Stand vor 83623 | Jetzt |
|---|---|---|
| Jedes Training auswerten | erfüllt | unverändert |
| Wöchentliche Zwischenbewertung | erfüllt (Stufe 4, gesperrt) | unverändert |
| Einzelne Tage nicht überbewerten | erfüllt: erst zwei negative Rückmeldungen reduzieren, eine hält | auch für die Herzfrequenz |
| Vergleichbare Läufe statt Tagesleistung | offen | umgesetzt, gesperrt |
| Herzfrequenz in der Bewertung | offen: nur Anzeige | umgesetzt, gesperrt |
| Mehrleistung nicht allein aus Umfang | **nicht erfüllt**: zweimal ≥ 115 % der Woche hob den Plan an | erfüllt, sobald die Trendregel offen ist |
| Verpasste Einheit: kein Nachholen, kein Umbau | erfüllt (`NO_CATCHUP`; eine unvollständige Woche hält) | unverändert |
| Verpasste Einheit automatisch markieren | nein, Nutzende markieren selbst; die Wochenprüfung zählt nur gelaufene Einheiten | als Anzeige umgesetzt (83624), der gespeicherte Plan bleibt gleich |
| Alltagspause und gesundheitliche Einschränkung trennen | erfüllt (`HEALTHY_BREAK`, `CAREFUL_RETURN`) | unverändert |
| Änderungen bestätigen | erfüllt | unverändert |

## 2. Was die Regel tut

Äussere Belastung (Distanz, Dauer, Pace) und innere (Herzfrequenz, sonst RPE) werden getrennt betrachtet. Verglichen wird nur eine
Person mit sich selbst:

1. **Vergleichbar** sind Läufe gleicher Art (keine Qualität) mit ähnlicher Dauer (Faktor 1,35), Pace (8 %) und Steigung (10 m/km),
   nie über eine Pause von 14 Tagen hinweg.
2. **Kennzahl** sind Meter pro Herzschlag. Ein Trend gilt, wenn die spätere Hälfte im exakten Rangtest (5 %) und um mindestens 2 %
   abweicht. Ein einzelner Ausreisser ist nur ein Rang und entscheidet nie.
3. **Widerspruch** zwischen Herzfrequenz und RPE oder zwei Quellen mit mehr als 5 Schlägen Unterschied ergibt «unklar» oder «keine
   Herzfrequenz», nie eine Anpassung.
4. **Lockere Läufe zu hart:** an zwei Tagen in 14 Tagen RPE ≥ 7 (bestehende Grenze) oder Herzfrequenz ab der eigenen Zone 4 bzw.
   85 % des eigenen Maximums. Das eigene Maximum ist angegeben oder der zweithöchste Wert aus harten Einheiten. Ohne eigene Referenz
   gibt es keine Aussage. Absolute Pulswerte teilen niemanden ein.

Ergebnis für die Wochenprüfung (`internalLoad`), erst **nach** allen Stopps, Reduktionen und dem Wiedereinstieg:

| Befund | Wirkung auf den Vorschlag |
|---|---|
| innere Belastung steigt oder lockere Läufe wiederholt zu hart | geplante Steigerung wartet eine Woche (`INTERNAL_LOAD_HIGH`); nichts wird weggenommen |
| verbessert, und zweimal mehr als geplant gelaufen | der bestehende Mehrleistungsschritt ist möglich |
| mehr gelaufen ohne bestätigte Verbesserung | geplante Progression läuft weiter, kein Zusatz (`MORE_NOT_CONFIRMED`) |
| kein klarer Trend, zu wenige Läufe, keine Daten | wie ohne Herzfrequenz |

Eine Verbesserung allein löst keinen zusätzlichen Schritt aus. Dafür fehlt eine belegte Dosis.

## 3. Empfehlung für das Beobachtungsfenster

**Die letzten 6 bis 10 vergleichbaren Läufe innerhalb von 8 Wochen.** Fünf Läufe reichen nicht: Selbst die eindeutigste Reihenfolge
entsteht in einem von zehn Fällen zufällig.

Simulation, 3000 Verläufe je Feld, lockerer Lauf alle 5,5 Tage, Pulsstreuung von Tag zu Tag 3 %, Pacestreuung 1,5 %:

| Läufe | falsch «verbessert» ohne Veränderung | erkannt bei +8 % in 8 Wochen | zum Vergleich: nur letzter Lauf, falsch «verbessert» |
|---|---|---|---|
| 5 | 0 % (nie ein Ergebnis) | 0 % | 21 % |
| 6 | 4 % | 17 % | 29 % |
| 8 | 3 % | 20 % | 28 % |
| 10 | 4 % | 47 % | 28 % |

Ein Trend meldet sich also selten falsch, erkennt aber auch echte Fortschritte oft erst mit zehn Läufen. Das ist gewollt: Bis dahin
trägt die geplante Progression. Die Zahlen gelten für die angenommene Streuung, nicht für jede Person.

**Wechselwirkung mit der Wochenentwicklung:** Die Woche entscheidet weiterhin jeden Montag über Halten, Reduzieren und
Wiedereinstieg. Das Fenster bestimmt nur, ob Mehrleistung zählt und ob eine Steigerung wartet. Reduktionen warten nie darauf.

## 4. Evidenz und Unsicherheit

Ausgewertet wurden Zusammenfassungen und Suchtreffer, nicht alle Volltexte. Vor einer Freigabe ist eine Fachprüfung nötig.

- Bei gleicher Pace schwankt die Herzfrequenz selbst im Labor von Tag zu Tag um etwa 4 bis 7 Schläge (Lamberts et al. 2004;
  Achten und Jeukendrup 2003). Darum zählt kein Einzelwert.
- Veränderungen sind an Messfehler und kleinster relevanter Änderung zu messen ([Buchheit 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC3936188)).
- Optische Handgelenkmessung ist bei gleichmässigem Laufen brauchbar ([Studie](https://pmc.ncbi.nlm.nih.gov/articles/PMC11735015)), im
  Gelände deutlich schlechter ([Studie](https://pmc.ncbi.nlm.nih.gov/articles/PMC7458324)).
- Hitze erhöht die Herzfrequenz bei gleicher Leistung ([Studie](https://www.pubmed.gov/22410803/)). MYLVL kennt das Wetter nicht: Eine Hitzeperiode
  kann eine Steigerung unnötig aufschieben, aber nie auslösen.
- Medikamente, Krankheit, Koffein und Schlaf verändern die Herzfrequenz ohne Formänderung (MED-HR-1).

Setzungen ohne direkten Beleg: 8 Wochen, 2 %, Vergleichbarkeitsgrenzen, 85 %, zwei Tage in 14, 5 Schläge.

## 5. Offene Entscheide

| Kennung | Frage | Empfehlung |
|---|---|---|
| SW-HR-1 | Welche Läufe sind vergleichbar? | wie in Abschnitt 2 |
| SW-HR-2 | Fenster und kleinste zählende Änderung | 6–10 Läufe, 8 Wochen, 5 %, 2 % |
| SW-HR-3 | eigene Referenz und «locker zu hart» | eigene Zone 4 oder 85 % des eigenen Maximums; ist beides unbekannt: mindestens die Hälfte der Laufzeit in den eigenen Zonen 4 und 5 |
| MED-HR-1 | Darf die Herzfrequenz Vorschläge beeinflussen, und für wen nicht? | nur bremsend oder als Bedingung; Ausschluss bei ärztlicher Auflage oder pulswirksamen Medikamenten klären |
| CP - Lead | Mehrleistung nur mit bestätigter Verbesserung (gilt erst mit offener Trendregel) | ja |
| CP - Lead | vergangene offene Einheiten automatisch als nicht durchgeführt markieren | umgesetzt als reine Anzeige (`notDoneWorkouts`, Auftrag 83624): der gespeicherte Plan bleibt gleich, späte Importe lassen sich weiter zuordnen |

Zum Öffnen braucht es alle vier Kennungen, `TREND_DRAFT.status = "approved"`, freigegebene Sicherheitstexte und die offene Stufe 4. Stufe 4
verlangt ausserhalb von Tests zusätzlich **alle Basisbedingungen der Stufe A** (`STAGE_A_BASE_CONDITIONS`: 23 SW- und 18 MED-Punkte,
Sicherheitstexte, PE-5/PE-8). Davon ist heute keine dokumentiert.

## 6. Gleiche Werte, gleiche Entscheidung (Auftrag 83624)

Uhr, Screenshot und eigene Eingabe werden gleich gelesen ([RUN_DETAILS.md](../RUN_DETAILS.md)):

- Das eigene Maximum zählt unabhängig von der Herkunft; weiterhin das zweithöchste aus harten Einheiten an zwei Tagen.
- Zeigt ein Screenshot keinen Durchschnittspuls, gilt das zeitgewichtete Mittel der Splits, aber nur bei lückenlosen Splits über den ganzen Lauf.
- Der Zonenanteil zählt nur, wenn weder Zonengrenze noch Maximum bekannt sind. Die Zonen stammen aus der App der laufenden Person und sind
  je App verschieden festgelegt; die Schwelle 50 % ist eine Setzung ohne direkten Beleg und gehört zu SW-HR-3.
- Die gespeicherten Zusatzwerte sind nicht Teil des Fingerabdrucks der Aktivitätsbasis: Ein später ergänzter Puls wirkt bei der nächsten
  Auswertung und macht eine offene Vorschau nicht ungültig.
