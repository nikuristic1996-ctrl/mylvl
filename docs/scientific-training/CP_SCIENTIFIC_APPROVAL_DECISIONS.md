# Coach Peki 2.0 – Entscheidungsvorlage

Stand: 25.12.2026 (PO-Entscheide nachgetragen) · Code-Stand `main` `1dba971` · [Freigaberegister](CP_SCIENTIFIC_APPROVAL_REGISTER.md) · [Evidenzprüfung](CP_SCIENTIFIC_EVIDENCE_REVIEW.md)

> **Keine Freigabe.** Dieses Dokument bereitet Entscheide vor. Es erteilt keine wissenschaftliche, medizinische oder
> Foundation-Freigabe. Die Quellenbewertung stammt von einer KI und ersetzt keine Fachperson (Entscheid D13 A).
> Scientific bleibt ausgeschaltet.

## 1. Das Wichtigste

Alle offenen Punkte sind auf **sieben Entscheidungsgruppen** gebündelt. Du musst nur wenige Dinge selbst entscheiden; die
übrigen Fragen gehen gebündelt an zwei Fachpersonen.

| Gruppe | Thema | Entscheidet | Empfehlung | Für den Pilot zwingend? |
|---|---|---|---|---|
| G1 | Sicherheit und Check-in | Ärztliche Fachperson | mit Ergänzungen freigeben | **ja** |
| G2 | Datenbasis und Prognosen | Sportwissenschaft | freigeben, Wort «ausreichend» ändern | teilweise |
| G3 | Anfänger und Wiederaufbau | Sportwissenschaft | freigeben, nichts beschleunigen | teilweise |
| G4 | Progression | Sportwissenschaft, drei Punkte auch Medizin | freigeben; MED-P3-1 ja, MED-P3-2 und MED-P3-3 nein | Basisregeln ja, Paket 2/3 nein |
| G5 | Intensität und Tempi | Sportwissenschaft, MED-P4-1 Medizin | freigeben als Heuristik | Basisregeln ja, Paket 4 nein |
| G6 | Entlastung, Taper, Aufbauplan | Sportwissenschaft, MED-19 Medizin | unverändert freigeben | teilweise |
| G7 | Pilot und Betrieb | Product Owner, MED-10 Medizin | klein starten | **ja** |

**Product-Owner-Entscheide (verbindlich, 25.12.2026):** Der Product Owner hat alle sieben Empfehlungen PE-1 bis PE-7
ausdrücklich bestätigt:

- PE-1: Mindestdauer von 20 Minuten beibehalten.
- PE-2: Kein zusätzliches rollierendes Limit.
- PE-3: Abgebrochene Vorschau nicht speichern.
- PE-4: Anzeigetexte nach fachlicher Prüfung gesammelt freigeben. Das bestätigt **das Vorgehen**, nicht die endgültigen Texte.
- PE-5: Schrittweise Pilotaktivierung **Basis-Engine → Paket 1 → Paket 2 → Paket 3 → Paket 4** (jede Stufe einzeln, siehe [Pilot-Freigabematrix](CP_SCIENTIFIC_PILOT_MATRIX.md)).
- PE-6: Bestehende Freigabesperren beibehalten.
- PE-7: SW-09 (Fussball) formell als gegenstandslos geschlossen. Das ist **keine** sportwissenschaftliche Freigabe, sondern die Schliessung einer nicht mehr wirksamen Regel.
- PE-8 (Nachtrag 25.12.2026): Mindestdauer je Pilotstufe 14 / 7 / 28 / 14 / 21 Tage, gesamt mindestens 84 Tage.

Keiner dieser Entscheide ersetzt eine SW-, MED- oder Foundation-Freigabe. Die fachlichen Fragen sind gebündelt im
[medizinischen Prüfdossier](CP_SCIENTIFIC_MEDICAL_REVIEW.md) und im [sportwissenschaftlichen Prüfdossier](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md).

**Leitlinie für alle Gruppen:** Coach Peki ist ein Coach und kein Kontrollsystem. Normale Abweichungen gehören dazu, eine
verpasste Einheit löst keine Abwärtsspirale aus, Sicherheit geht vor. Coach Peki garantiert weder bessere Zeiten noch
Verletzungsfreiheit. Regeln werden nur bei fachlich relevanten Problemen geändert.

## 2. Entscheidungsgruppen

### G1 – Sicherheit und Check-in

**Enthält:** MED-01, MED-02, MED-03, MED-04, MED-05, MED-06, MED-07, MED-08, MED-09, MED-11, MED-12, MED-13, MED-14, MED-15, MED-16, MED-17

1. **Heute:** Ein kurzer Check-in fragt Befinden, Beschwerden, Warnzeichen und ärztliches Abraten ab. Die strengste Antwort
   gewinnt. Warnzeichen und ärztliches Abraten stoppen das Training, beeinträchtigende Beschwerden pausieren es, leichte
   Beschwerden oder starke Müdigkeit erlauben nur lockere Läufe. Ohne aktuellen Check-in gibt es keine neue fordernde Einheit.
2. **Warum so:** möglichst wenige Fragen, im Zweifel vorsichtig, keine Diagnose durch die App.
3. **Evidenz:** Subjektive Angaben reagieren gut auf Belastung (L15). Leitlinien stützen die Abfrage von Symptomen und
   Vorerkrankungen (L65 bis L67). Für genau diese Fragen gibt es keine Validierung.
4. **Unsicherheiten:** Welche Fragen fehlen, ob bei leichten Beschwerden gelaufen werden darf, wie die Rückkehr aussieht.
   Das Infekt-Konsenspapier (L68) war nicht zugänglich.
5. **Risiken:** Jemand mit Fieber kann fordernde Einheiten erhalten (E11). Herzrasen fehlt in der Liste, eine Notrufnummer
   auch (E10). Nach Brustschmerz endet der Stopp beim nächsten Check-in ohne Häkchen (E12).
6. **Alternativen:** (a) unverändert lassen; (b) wenige Ergänzungen; (c) ausführlicher Gesundheitsfragebogen.
7. **Empfehlung: (b).** Der Ärztin oder dem Arzt vorschlagen: Frage nach Infekt/Fieber, Herzrasen ergänzen, Notrufnummer
   144 nennen, nach Warnzeichen ein Hinweis auf ärztliche Abklärung, ein kurzer allgemeiner Hinweis beim Start. Schliesst die
   grössten Lücken, ohne den Check-in aufzublähen. (c) schreckt ab und ist für einen Ein-Personen-Pilot unnötig.
8. **Instanz:** ärztliche Fachperson.
9. **Pilot zwingend:** ja, vollständig (Entscheid D8 B). Verlangt die Fachperson Ergänzungen, braucht es vorher eine
   eigene Umsetzungsphase.

### G2 – Datenbasis und Prognosen

**Enthält:** SW-01, SW-18, SW-19, SW-20, SW-30, SW-31, SW-34 · Foundations: `goal_capacity_check`, `goal_time_check`, `short_history`

1. **Heute:** Coach Peki nimmt die letzten vier vollen Wochen als Basis. Selbstangaben helfen bei der Einstufung, gelten
   aber nie als dokumentiert. Paket 1 (gesperrt) zeigt zusätzlich einen Zielcheck und eine geschätzte Zielzeit an.
2. **Warum so:** Der Plan soll dem folgen, was wirklich gelaufen wurde. Die Zielzeit ändert nie die Belastung (D20 A).
3. **Evidenz:** Die Zeitschätzung ist der am besten gestützte Teil (L02, Volltext und Originalbeilage). Vier Wochen
   Mindesthistorie sind eine Heuristik.
4. **Unsicherheiten:** Im Marathon liegt der typische Fehler bei rund 15 Minuten; etwa ein Viertel wird mindestens 10
   Minuten zu schnell geschätzt. Langsame und ältere Läufer sind wenig vertreten.
5. **Risiken:** «Ausreichend» für 120 min langen Lauf und 210 min pro Woche kann falsche Sicherheit geben (A12).
6. **Alternativen:** (a) Schwellen erhöhen; (b) Schwellen behalten und ehrlicher benennen; (c) Zielcheck weglassen.
7. **Empfehlung: (b)**, zum Beispiel «Mindestbasis vorhanden». Höhere Schwellen wären ebenso wenig exakt belegt und würden viele
   Freizeitläufer entmutigen. Der Unsicherheitshinweis bleibt Pflicht.
8. **Instanz:** Sportwissenschaft.
9. **Pilot zwingend:** SW-01 und SW-19 ja. SW-30, SW-31 und SW-34 nur, wenn Paket 1 im Pilot angezeigt wird.

### G3 – Anfänger und Wiederaufbau

**Enthält:** SW-08, SW-33, SW-P2-06, SW-P2-07, SW-P2-08, SW-P3-01, SW-P3-05 · Foundations: `beginner_plan`, `frequency_adjustment` · Produkt: PE-1

> **Stand 25.12.2026:** PE-1 bestätigt (Mindestdauer 20 min bleibt).

1. **Heute:** Anfänger starten mit Gehen-Laufen oder kurzen lockeren Läufen. Mit Paket 2/3 (gesperrt) wächst jeweils nur
   eine Sache: zuerst Häufigkeit, dann langer Lauf, dann Umfang. Ein zusätzlicher Lauf kommt erst nach wirklich
   absolvierten und gut vertragenen Wochen.
2. **Warum so:** Anfänger verletzen sich pro Laufstunde deutlich häufiger. Regelmässigkeit kommt vor Länge.
3. **Evidenz:** Höheres Risiko gut belegt (L06), lange Erholung nach Verletzungen ebenso (L13). Ein langsamerer Aufbau hat in
   einer grossen Studie (L53, nur Abstract) die Verletzungsrate nicht gesenkt.
4. **Unsicherheiten:** optimale Häufigkeit, Tempo des Aufbaus, Vorlauf vor den ersten Intervallen.
5. **Risiken:** eher zu langsam als zu schnell. In der Simulation dauert der Sprung auf Stufe E rund acht Monate; das kann
   demotivieren. Es gibt kein Programm für die Rückkehr nach einer Verletzung.
6. **Alternativen:** (a) so freigeben; (b) Ausnahme × 1,15 oder schnelleren Wiederaufbau öffnen; (c) Läufe unter 20 min.
7. **Empfehlung: (a).** SW-P2-08 gesperrt lassen, SW-P2-06 nicht einführen, keine kürzeren Einheiten. Etwas mehr Tempo bringt
   MED-P3-1 in G4. Offen für die Fachperson: wie viele regelmässige Wochen vor den ersten Intervallen (SW-33).
8. **Instanz:** Sportwissenschaft; Wiederaufbau-Grundsatz (PE-1) zusätzlich Product Owner.
9. **Pilot zwingend:** SW-08 und SW-33 ja. Paket-2- und Paket-3-Punkte nein.

### G4 – Progression

**Enthält:** SW-02, SW-03, SW-04, SW-07, SW-21, SW-26, SW-29, SW-P2-01, SW-P2-02, SW-P2-03, SW-P2-04, SW-P2-05, SW-P2-09, SW-P2-11, SW-P3-02, SW-P3-03, SW-P3-04, SW-P3-06, SW-P3-07, SW-P3-08, SW-P3-09, SW-P3-10, SW-P3-11, MED-P3-1, MED-P3-2, MED-P3-3 · Foundations: `long_run_progression`, `weekly_volume_progression`, `progression_corridor`, `basis_rebasing` · Produkt: PE-2

> **Stand 25.12.2026:** PE-2 bestätigt (kein zusätzliches rollierendes Limit).

1. **Heute:** Die Basis-Engine plant den Umfang flach, höchstens 5 % über der Basis, und verlängert den langen Lauf nach zwei
   vertragenen Ausführungen. Ein Lauf über 110 % des längsten Laufs der letzten 30 Tage löst ein Signal aus. Paket 2/3
   (gesperrt) prüfen die Basis alle vier Wochen und erlauben kleine Schritte. Bis 80 % Erfüllung gilt eine Woche als normal.
2. **Warum so:** Wachstum nur auf nachgewiesener, vertragener Belastung; normale Abweichungen bleiben folgenlos.
3. **Evidenz:** Der Einzellauf-Sprung ist die am besten gestützte Grenze (L01, über 5000 Läufer). Für Wochenprozente fand
   dieselbe Studie keinen Zusammenhang mit Verletzungen; andere Studien geben nur bei deutlich grösseren Sprüngen (über
   20 bis 30 %) Hinweise.
4. **Unsicherheiten:** L01 untersuchte erfahrene Läufer und Distanz, nicht Dauer. Auch unter 10 % ist Sicherheit nicht belegt.
5. **Risiken:** MED-P3-2 lässt aus 30 min gleich 35 min werden: rechnerisch + 16,7 % **Dauer**. L01 fand ein erhöhtes Risiko
   bei **Distanzsprüngen** über 10 %, hat aber keine Dauer untersucht; ein konkretes Hazard Ratio für diese Steigerung ist
   nicht ableitbar, weder Gefahr noch Sicherheit ist belegt. MED-P3-2 bleibt deshalb als konservativer Produktentscheid
   gesperrt. MED-P3-3 würde im **theoretischen Szenario** der implementierten Regeln (1,10 × 1,10 = 1,21) das Sprungsignal
   bis rund 21 % übergehen; 21 % ist kein untersuchter oder validierter Risikogrenzwert. MED-P3-3 bleibt gesperrt.
   Umgekehrt erreichen langsame Marathonläufer mit 150 min keine 25 km (C8).
6. **Alternativen für die drei Sperren:** (a) alle drei öffnen, Anfänger wären rund vier bis fünf Monate schneller auf
   Stufe E; (b) nur MED-P3-1 öffnen; (c) alle geschlossen halten.
7. **Empfehlung: (b).** Fünf Minuten mehr pro Woche sind klein und widersprechen keiner Quelle. MED-P3-2 und MED-P3-3
   sind durch die beste vorhandene Quelle nicht gedeckt (sie übergehen das dort gestützte 10-%-Sprungsignal). SW-P3-10 daher nur für den Wochenumfang freigeben, dazu das feinere
   1-Minuten-Raster (SW-P2-09). Übrige Regeln unverändert. **Wichtig:** Im Code hängt SW-P3-10 an beiden Teilen; eine
   Teilfreigabe funktioniert, solange MED-P3-2 geschlossen bleibt.
8. **Instanz:** Sportwissenschaft; MED-P3-1 bis MED-P3-3 zusammen mit der ärztlichen Fachperson.
9. **Pilot zwingend:** SW-02, SW-03, SW-04, SW-07, SW-21, SW-26 und SW-29 ja, inklusive der Marathonfrage aus D12 B.
   Paket-2- und Paket-3-Punkte erst für die spätere Pilotstufe.

### G5 – Intensität und Tempi

**Enthält:** SW-05, SW-06, SW-14, SW-15, SW-22, SW-23, SW-24, SW-25, SW-32, SW-P4-01, SW-P4-02, SW-P4-03, SW-P4-04, SW-P4-05, SW-P4-06, MED-P4-1 · Foundations: `race_specific_quality`, `pace_from_reference`

1. **Heute:** Höchstens eine fordernde Einheit in sieben Tagen, nie zwei harte Tage nacheinander, der Rest locker nach Gefühl.
   Paket 4 (gesperrt) leitet Tempobereiche aus einer aktuellen Leistung ab und ergänzt kurze wettkampfspezifische Einheiten.
2. **Warum so:** viel locker, wenig hart; schneller nur nach dokumentierter Leistung und in kleinen Schritten.
3. **Evidenz:** Die Grundrichtung ist gut gestützt (L07, L12, L17, L26). Kein Modell der Intensitätsverteilung ist klar
   überlegen. Die genauen Tempofaktoren stammen aus der Trainingspraxis.
4. **Unsicherheiten:** Tempofaktoren und der Marathonabschlag von 5 % sind nicht geprüft, besonders bei langsamen Läufern.
5. **Risiken:** gering. Wer wenig trainiert, erhält ein eher zu schnelles Marathontempo, allerdings nur für kurze Abschnitte.
6. **Alternativen:** (a) als Heuristik freigeben; (b) nur nach Gefühl, ohne Tempo; (c) Abschlag nach Wochenumfang staffeln.
7. **Empfehlung: (a)** mit dem Hinweis «Gefühl geht vor Tempo». (c) wäre eine kleine theoretische Verbesserung und lohnt vor dem
   Pilot nicht. Die zweite Qualitätseinheit (SW-06) bleibt abgeschaltet.
8. **Instanz:** Sportwissenschaft; MED-P4-1 ärztliche Fachperson (wer darf keine höhere Intensität erhalten?).
9. **Pilot zwingend:** SW-05, SW-14, SW-15, SW-22 bis SW-25 und SW-32 ja. Paket 4 nein.

### G6 – Entlastung, Taper, Pausen, Aufbauplan

**Enthält:** SW-10, SW-11, SW-12, SW-13, SW-P2-10, MED-19 · Foundations: `build_up_plan`, `deload_and_taper`

1. **Heute:** Jede vierte Belastungswoche folgt eine leichtere Woche (−20 %). Vor dem Rennen sinkt der Umfang 7 bis 17 Tage lang. Nach 14
   Tagen Pause beginnt ein Neuaufbau. Fehlt für HM oder Marathon die Basis, sieht Paket 1/2 (gesperrt) einen Aufbauplan
   statt eines Rennplans vor.
2. **Warum so:** verbreitete Trainerpraxis und Taperstudien; ehrliche Kommunikation statt falscher Rennversprechen (D2 C).
3. **Evidenz:** Taper gut gestützt (L04, L05). Formverlust nach zwei Wochen Pause belegt (L11). Für den
   Vierwochenrhythmus wurde keine Vergleichsstudie an Läufern gefunden.
4. **Unsicherheiten:** genaue Taperlänge für Freizeitläufer. Bei wenigen Läufen pro Woche ist die Entlastung vielleicht verzichtbar.
5. **Risiken:** gering. Der geschätzte Unterschied zwischen zwei und drei Wochen Marathon-Taper beträgt rund eine halbe Minute.
6. **Alternativen:** (a) unverändert; (b) längerer Taper (HM 14, M 21 Tage); (c) Entlastung nach Gefühl statt nach Kalender.
7. **Empfehlung: (a).** Weder (b) noch (c) bringt einen belegten, relevanten Vorteil. Für MED-19 einen sachlichen Text prüfen lassen,
   zum Beispiel: «Deine aktuelle Basis reicht für diese Distanz noch nicht. Coach Peki baut sie zuerst auf.»
8. **Instanz:** Sportwissenschaft; MED-19 ärztliche Fachperson.
9. **Pilot zwingend:** SW-10, SW-12, SW-13 und nach D8 B auch MED-19. Die übrigen Punkte nein.

### G7 – Pilot und Betrieb

**Enthält:** SW-09, SW-16, SW-17, MED-10 · Produkt: PE-3, PE-4, PE-5, PE-6, PE-7

> **Stand 25.12.2026:** PE-3 bis PE-7 sind vom Product Owner bestätigt (siehe Abschnitt 1); SW-09 ist formell geschlossen.
> Offen bleiben MED-10 (ärztliche Fachperson), SW-16 und SW-17 (Sportwissenschaft).

1. **Heute:** Alles ist ausgeschaltet. Der Pilot ist auf ein Konto und sechs Wochen begrenzt (D3), jede Änderung braucht
   Vorschau und Bestätigung (D5).
2. **Warum so:** Ein Fehler betrifft höchstens eine Person und lässt sich durch Ausschalten stoppen.
3. **Evidenz:** keine; das sind Produkt- und Betriebsentscheide. Ein Ein-Personen-Pilot liefert auch **keinen** Wirksamkeits- oder
   Sicherheitsnachweis.
4. **Unsicherheiten:** Zwei Dokumente schlagen verschiedene Startstufen vor (nur Basis-Engine oder direkt Paket 2).
5. **Risiken:** Werden mehrere Pakete gleichzeitig eingeschaltet, ist bei Problemen die Ursache schwer zu finden.
6. **Alternativen:** (a) Basis-Engine, dann Paket 1; später P2/P3, zuletzt P4; (b) direkt mit P2/P3; (c) alles auf einmal.
7. **Empfehlung: (a).** Sie braucht am wenigsten Freigaben und keine Aufhebung des Entwurfsstatus. SW-09 schliessen, weil Fussball
   seit «nur Laufen» nicht mehr geplant wird.
8. **Instanz:** Product Owner; MED-10 ärztliche Fachperson; SW-16 und SW-17 Sportwissenschaft.
9. **Pilot zwingend:** ja, ausser SW-16 und PE-3; PE-6 erst für Paket 2 bis 4.

## 3. Voraussetzungen für den persönlichen Pilot

| Nr. | Voraussetzung | Zuständig | Stand |
|---|---|---|---|
| 1 | Alle 18 aktiven MED-Basispunkte mit «Pilot vertretbar» | ärztliche Fachperson | offen |
| 2 | Alle 23 SW-(P)-Punkte mit «Pilot vertretbar» (SW-09 durch PE-7 formell geschlossen) | Sportwissenschaft | offen |
| 3 | Flache Marathonplanung fachlich geklärt (D12 B: SW-07, SW-21, SW-29) | Sportwissenschaft | offen |
| 4 | Verlangte Anpassungen umgesetzt und erneut beurteilt, voraussichtlich G1 | Umsetzungsauftrag | umgesetzt im Draft (E10–E12, MED-07, MED-14); Beurteilung, Merge, Migration und Deployment offen |
| 5 | Freigaben im Code dokumentiert (heute z. B. `clinicalSafetyCopy = "UNAPPROVED"`) | Umsetzungsauftrag | offen |
| 6 | Pilotreihenfolge entschieden (PE-5) | Product Owner | **erledigt** (25.12.2026: Basis-Engine → P1 → P2 → P3 → P4) |
| 7 | Aktuelle Version der Funktion `peki-scientific` bereitgestellt; produktiv läuft **v5** (live bestätigt, siehe unten) | separater Auftrag | offen |
| 8 | Aktuelles Supabase-Backup bestätigt | Product Owner | offen |
| 9 | Live-Wert von `PEKI_AUTO_APPLY_ENABLED` im Dashboard abgelesen | Product Owner | offen |
| 10 | Ausgangswerte festgehalten, Abbruchkriterien K1 bis K7 und Ausschalten geprüft | Product Owner | offen |
| 11 | Ausdrückliche Pilotfreigabe | Product Owner | offen |

Soll Paket 1 mitlaufen, kommen SW-30, SW-31 und SW-34 dazu. Paket 2 bis 4 brauchen ihre eigenen SW-P- und MED-P-Punkte,
die Foundations und die Aufhebung des Entwurfsstatus.

**Vorgeschlagene Reihenfolge:** (1) PO bestätigt G7 → (2) ärztliches Gespräch zu G1, dazu MED-10 und MED-19 → (3)
sportwissenschaftliches Gespräch zu G2 bis G6 → (4) nötige Anpassungen → (5) Pilotfreigabe.

**Edge-Function-Stand (lesend geprüft):** `peki-scientific` **v5**, Status ACTIVE, zuletzt aktualisiert 23.12.2026 14:26 UTC.
Geprüft am 25.12.2026 um 09:07 UTC über die Supabase-Verwaltungsschnittstelle (Edge-Functions-Liste, nur lesend). Zum Vergleich:
`peki-adaptive` v10, `garmin-personal` v17, `award-activity` v15. Die Angabe «v1» in `PROJECT_STATUS.md` (Kopfzeile, Stand
21.12.2026, PR #71) ist ein veralteter Schnappschuss und kein Widerspruch zum Live-Stand. v5 enthält die Korrekturen aus
PR 87 nicht; vor einem Pilot ist ein Redeploy nötig (eigener Auftrag). Nichts wurde deployt.

## 4. Produktionskonfiguration: `PEKI_AUTO_APPLY_ENABLED`

**Ergebnis:** Der zuletzt bestätigte Wert ist `true`. Der heutige Live-Wert ist **nicht verifiziert**, weil Geheimwerte nicht
auslesbar sind. Es wurde nichts verändert.

| Quelle | Aussage |
|---|---|
| `docs/PEKI_ADAPTIVE_AUTO_APPLY.md`, `PROJECT_STATUS.md` | seit Phase 6.19 gesetzt, Automatik aktiv |
| `docs/PEKI_SCIENTIFIC_SERVER_INTEGRATION_9_5D5.md` | Doku `true`, nicht frisch bestätigt |
| Entscheid D6 in [PR 74](https://github.com/nikuristic1996-ctrl/mylvl/pull/74) | `true`, vom PO im Dashboard bestätigt (Phase 9.5d.7a) |
| `CP_SCIENTIFIC_FINAL_VALIDATION.md` §13.6 | «bleibt aus» – **unbelegt und im Widerspruch zu D6**; dieses Dokument ersetzt die Aussage |

Fünf Schalter werden leicht verwechselt:

| Schalter | Was er steuert | Stand | Nachweis |
|---|---|---|---|
| Legacy-Auto-Apply (`PEKI_AUTO_APPLY_ENABLED`) | Server darf Pläne der alten Engine 1.x automatisch anpassen | zuletzt `true` | **nicht verifiziert** |
| Persönliche automatische Anpassung (`automaticAdaptationEnabled`) | Zustimmung im eigenen Plan; ohne sie passiert auch mit Serverschalter nichts | an, beim einzigen gespeicherten Plan | Datenbank gelesen, 25.12.2026 |
| Scientific-Policy | globaler Modus der neuen Engine | aus | Datenbank gelesen, 25.12.2026 |
| Scientific-Auto-Apply (`newPolicyAutoApply`) | automatische Änderungen durch die neue Engine | aus, fest im Code (`false`) | Code gelesen |
| Scientific-Pilotzugang | Zugang für ein einzelnes Konto; braucht zusätzlich Modus und Zustimmung | keiner vergeben | Datenbank gelesen, 25.12.2026 |

**Was das bedeutet:** Die alte Automatik darf den heutigen 1.1.0-Plan weiterhin anpassen; bisher ist keine solche Anpassung protokolliert.
Pläne der neuen Engine fasst sie nicht an: Die Funktion antwortet mit «nicht anwendbar», und ein Schutz in der Datenbank blockiert
Schreibzugriffe. Beide Systeme sind damit getrennt. Vor dem Pilot genügt es, den Wert im Dashboard abzulesen.

## 5. Was dieses Dokument nicht tut

Keine Fachfreigabe, keine Foundation-Freigabe, keine Regeländerung, keine Aktivierung. Die Empfehlungen sind Vorschläge für die
genannten Instanzen.

## 6. Vorgeschlagene Revision von D8, D12 und D13 (vorbereitet, nicht in Kraft)

> **Status: Vorschlag.** Der Product Owner möchte auf externe medizinische und sportwissenschaftliche Prüfungen verzichten und
> Coach Peki als **persönlichen, nicht medizinisch validierten Laufcoach** testen. Diese Revision tritt erst in Kraft, wenn der
> Product Owner sie nach Prüfung ausdrücklich bestätigt. Bis dahin gelten D8 B, D12 B und D13 A. Alle Sperren im Code bleiben
> geschlossen, die Freigabelisten leer und `clinicalSafetyCopy` auf `"UNAPPROVED"`.

### 6.1 Was ändert sich

| Entscheid | Heute | Vorgeschlagen (D8-R, D12-R, D13-R) |
|---|---|---|
| **D8 B** | Alle 23 SW-(P)- und 18 MED-Punkte müssen vor dem Pilot von Fachpersonen mit «Pilot vertretbar» beurteilt sein | **D8-R:** Für den persönlichen Pilot des Product Owners (genau ein Konto) entfällt die externe Beurteilung als Startbedingung. Jeder Punkt erhält stattdessen eine der vier Kennzeichnungen aus §6.2. Kein Punkt gilt dadurch als fachlich freigegeben. |
| **D12 B** | Die flache Marathonplanung muss vor dem Pilot fachlich geklärt sein | **D12-R:** Die Frage bleibt **fachlich offen**. Der Product Owner übernimmt die heutige Planung als Heuristik. Im Pilot wird kein Marathonplan als marathonspezifisch ausreichend bezeichnet. |
| **D13 A** | Eine KI-Bewertung ersetzt keine Fachperson | **D13-R:** Der Satz **bleibt gültig**. Neu ist nur: Die fehlende Fachperson verhindert den persönlichen Pilot nicht mehr, sie wird offen ausgewiesen. |

### 6.2 Vier Kennzeichnungen

| Kennzeichnung | Bedeutung | Beispiele |
|---|---|---|
| **Wissenschaftliche Evidenz** | Quelle im Register vorhanden, Klasse A oder B; Prüftiefe (Volltext, Abstract, Suchergebnis) wird mitgenannt | subjektive Angaben im Check-in (E7), Rückkehr nach Unterbruch (E5) |
| **Trainingsheuristik** | Klasse C oder D; plausibel, aber die genaue Zahl ist nicht belegt | × 1,05 pro Woche, + 5 min langer Lauf, 45 % Anteil, Tempoverhältnisse |
| **Produktentscheidung** | vom Product Owner festgelegt, ohne Anspruch auf Beleg | PE-1 bis PE-8, Fragen und Texte im Check-in, zwei gut vertragene Läufe vor fordernden Einheiten |
| **Fehlende externe Fachvalidierung** | gilt **zusätzlich** für alle SW- und MED-Punkte; besonders relevant bei Klasse E | E10, E11, E12, alle Sicherheitstexte, MED-10, MED-19, Marathonfrage |

### 6.3 Was die Revision nicht erlaubt

- keine Aussage «medizinisch geprüft», «sportwissenschaftlich freigegeben» oder ähnlich in App, Code oder Dokumenten;
- kein Eintrag einer Produktentscheidung unter einer SW- oder MED-Freigabe-ID, als wäre sie eine Fachfreigabe;
- keine Öffnung von **MED-P3-2 und MED-P3-3** (bleiben gesperrt), ebenso SW-P2-08 und SW-P2-11;
- keine weiteren Konten. Sobald eine andere Person teilnimmt, gelten D8 B, D12 B und D13 A wieder vollständig;
- keine Lockerung der Abbruchkriterien K1 bis K7. Wo sie eine Fachperson verlangen (K2, K6, K7), gilt für den persönlichen Pilot:
  bei Schmerzen oder Warnzeichen ärztliche Abklärung der eigenen Beschwerden vor der Rückkehr; das ist keine Prüfung der App.

### 6.4 Restrisiko, das der Product Owner damit übernimmt

Regeln und Sicherheitstexte können unvollständig oder für die eigene Person falsch sein. Die App erkennt keine Krankheit, prüft
keine Angaben und ist nur so gut wie der ehrliche Check-in. Ein Test mit einer Person belegt weder Wirksamkeit noch Sicherheit.

### 6.5 Folgen für den Code (eigener Auftrag, hier nicht umgesetzt)

Der Code kennt heute nur «fachlich freigegeben» oder «gesperrt». Damit keine Fachfreigabe vorgetäuscht wird, braucht es vor dem
Start eine **getrennte** Kennzeichnung, zum Beispiel «vom Product Owner für den persönlichen Pilot übernommen, extern nicht
validiert», beschränkt auf ein Konto und die jeweilige Stufe. Die bestehenden Freigabelisten bleiben dafür leer.

### 6.6 Zu bestätigender Wortlaut

> «Ich bestätige D8-R, D12-R und D13-R für meinen persönlichen Pilot mit genau einem Konto. Mir ist bekannt, dass Coach Peki
> weder medizinisch noch sportwissenschaftlich extern geprüft ist. MED-P3-2 und MED-P3-3 bleiben gesperrt. Diese Bestätigung
> aktiviert nichts.»
