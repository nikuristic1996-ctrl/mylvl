# Coach Peki – Korrektur der Trainingsbasis und Analyse der Progressionsblockaden

Stand: 28.12.2026 · Basis `main` = `7b80921` · Scientific bleibt **off**. Diese Korrektur ist keine Freigabe und keine
Aktivierung. MED-P3-1, MED-P3-2, MED-P3-3, SW-P2-08 und SW-P2-11 bleiben gesperrt. Alle Daten sind synthetisch.

> **Nachtrag 29.12.2026:** Die Engine ist inzwischen 2.0.2. Die Blockaden aus Abschnitt 4 bestehen weiter und sind Teil der
> [Entscheidungsvorlage](CP_SCIENTIFIC_LOAD_MODEL_DECISION.md); die Korrekturen der Stufe 1 stehen in
> [CP_SCIENTIFIC_PROGRESSION_STAGE1.md](CP_SCIENTIFIC_PROGRESSION_STAGE1.md).

## 1. Was korrigiert wurde

**Ursache.** Die Basis kannte nur das Maximum der letzten 30 Tage. Derselbe Wert war Leistungsnachweis, Sicherheitsdeckel und
wöchentliche Vorgabe. Ein einmaliger 150-Minuten-Lauf wurde so zum langen Lauf jeder Woche.

| Grösse | Bedeutung | Verwendung |
|---|---|---|
| Maximum (`d30Minutes`, `l30Km`) | nachgewiesene Fähigkeit | bleibt gespeichert; Deckel und Distanzsprung-Prüfung wie bisher |
| wiederholt erreichter langer Lauf | tragfähige Belastung | Startvorgabe, Stufe E (≥ 35 min) und Stufe X (≥ 90 min) |

- „Wiederholt“ heisst: an mindestens zwei verschiedenen Tagen der letzten 30 Tage erreicht. Das ist der zweitgrösste
  Tageswert und dieselbe Regel wie in Paket 2 (SW-P2-03, jetzt ein gemeinsamer Parameter `H.longRunReferenceRepeats`).
- Fehlt ein wiederholter Wert (kein Lauf, ein einzelner Lauf, nur Selbstangaben), gilt die vorhandene Einsteigerlogik:
  Geh-/Laufeinheiten W02 (25 min) ohne langen Lauf. Das Maximum bleibt nur Deckel (siehe Abschnitt 6).
- Es gibt **keine neue Anteilsgrenze**. Regelmässige lange Läufe bleiben erhalten, auch über 45 % der Woche.
- Ausreisser werden nicht aus den Daten entfernt.
- Beim Neuplanen eines laufenden Plans kürzt die Startregel den bereits bestätigten langen Lauf nicht (`regularLongMinutes`).

**Selbstangaben.** Stufe E und X brauchen dokumentiertes regelmässiges Laufen: mindestens 3 der letzten 4 vollständigen
Kalenderwochen mit je 2 Läufen und 75 min pro Woche. Ohne diese Historie gilt höchstens Stufe I. X verlangt wie bisher
zusätzlich 12 konsistente Wochen (dafür zählt weiterhin auch die Selbstangabe) oder zwei vertragene Qualitätseinheiten.

- Es zählen bestätigte Screenshot-Importe, bestätigte manuelle Läufe und vollständige Datensätze jeder angebundenen
  Plattform (`source: "provider"`, `dataQuality: "complete"`). Unbestätigte oder unvollständige Daten zählen nicht.
- Massgebend ist das **Laufdatum**, nicht das Importdatum. Wer genügend Wochen importiert, wird sofort eingestuft.

## 2. Vorher und nachher

`Minuten/langer Lauf (Läufe)` der ersten Planwoche. Vollständige Wochenverläufe für Basis/P1, P2, P3 und P4 liefert
`repro-basis-correction/basis-correction.mjs`. P1 ist reine Anzeige und hat denselben Plan wie die Basis.

| Synthetischer Läufer | Vorher | Nachher | Bewertung |
|---|---|---|---|
| Marathon, sonst 80 min, einmal 150 | E 210/150 (3) | E 190/80 (4) | Ausreisser bestimmt die Woche nicht mehr |
| Marathon, zweimal 150 | E 250/150 (4) | E 250/150 (4) | unverändert |
| Marathon, jede Woche 150 | E 260/150 (4) | E 260/150 (4) | unverändert |
| Halbmarathon, sonst 60 min, einmal 110 | E 135/100 (2) | E 120/60 (3) | ein zusätzlicher Lauf statt eines dominanten langen |
| Halbmarathon, jede Woche 100 (3 Läufe, 56 %) | E 180/100 (4) | E 180/100 (4) | unverändert |
| 10 km, sonst 45 min, einmal 85 | E 110/75 (2) | E 105/45 (3) | Ausreisser korrigiert |
| 5 km, sonst 40 min, einmal 75 | E 90/55 (2) | E 75/40 (2) | Ausreisser korrigiert |
| Halbmarathon, eine Woche erfasst + Selbstangaben | X 205/95 (4) | I 95/45 (3) | Selbstangabe-Regel |
| derselbe Läufer mit vier importierten Wochen | X 190/95 (4) | X 190/95 (4) | keine Wartezeit |
| Marathon, nur Selbstangabe 60 km | X 260/150 (4) | I 75/0 (3), Geh-/Laufeinheiten | Selbstangabe-Regel |

In allen 40 Nachher-Simulationen (10 Läufer × Basis/P1, P2, P3, P4) gab es 0 Regelverletzungen.

## 3. Geänderte Referenzpläne

Von 101 Referenzläufen änderten sich 8, bei drei Läuferprofilen. Alle drei haben zu wenig dokumentierte Historie:

| Datei | Geändert | Verlauf | Grund |
|---|---|---|---|
| Paket 2 (32) | `S-HM` in 4 Varianten | X 205/95 → I 90/40; mit P2 am 25.01. E | eine erfasste Woche (45/50/95 min) + Selbstangabe |
| Paket 3 (43) | `S-HM` 2B und P3 | wie oben; P3-Dosis 99,7 min | gleich |
| Paket 4 (16) | `HM-short-history` | X → I, danach E; keine rennspezifische Phase mehr | gleich |
| Gesamtvalidierung (10) | `6-short-history` | X 205 → I 90, danach E | gleich |

In der Prüfung von `S-HM` fällt die Langfristbasis neu auf 192 statt 200 min (240 × 0,8, bestehende −20-%-Grenze), weil nun
90 statt 205 min gelaufen wurden. Vier Erwartungen in `tests/pekiPackage2.test.mjs` wurden deshalb angepasst.

**Nicht übernommen, sondern behoben:** Zuerst änderte sich auch `B-52-break` (Anfänger, drei Wochen Pause). Nach der Pause
enthielt das 30-Tage-Fenster keinen zweiten langen Lauf, und die Neuplanung strich den bestätigten langen Lauf. Das war ein
Nebeneffekt. Seit `regularLongMinutes` ist dieser Referenzplan wieder identisch mit `main`.

## 4. Warum der lange Lauf nur von 80 auf 85 Minuten steigt

Analyse ohne Änderung der Progressionslogik. Läufer `M-Ausreisser`, Plan 28.12.2026 bis 18.04.2027, alle Einheiten
absolviert und gut vertragen, alle Vorschläge bestätigt, P1–P3 im Testkontext.
Aufruf: `basis-correction.mjs --trace M-Ausreisser`.

| Prüfung am | Ergebnis | Regel, die eine Steigerung verhindert | Einordnung |
|---|---|---|---|
| 04.01. | halten | erst 1 von 2 vertragenen Wochen | Sicherheit |
| 11.01. | halten; Plan-Check: einmalig 85 min | nächste Woche ist Entlastung | Sicherheit |
| 18.01. | **Umfang +5 min** statt langer Lauf | Der Einmalschritt vom 11.01. hat die Nachweise der langen Läufe verbraucht | **Blockade 1** |
| 25.01. | halten | Zähler nach dem Schritt bei 0/2. Zugleich senkt die Basisprüfung die Woche 215 → 185 | Zähler: Sicherheit; Absenkung: **Blockade 2** |
| 01.02. | halten | 1 von 2 Wochen | Sicherheit |
| 08.02. | halten | nächste Woche ist Entlastung | Sicherheit |
| 15.02. | **blockiert** | Dosis 194 liegt über der gesenkten Basis 185 („noch nicht übernommen“); die nächste Basisprüfung ist erst am 22.02. | **Blockade 2** |
| 22.02. | **langer Lauf 80 → 85** | – | – |
| 01.03. | halten | Zähler 0/2 | Sicherheit |
| 08.03. | halten | nächste Woche ist Entlastung | Sicherheit |
| 15.03. | **blockiert** | Dosis 199 über Basis 190, Basisprüfung erst am 22.03. | **Blockade 2** |
| 22.03. | halten | nächste Woche beginnt das Tapering | Sicherheit |
| ab 29.03. | halten | Tapering | Sicherheit |

### Gerechtfertigte Sicherheitsgrenzen

- zwei vertragene Wochen pro Schritt, jede vierte Woche Entlastung, Tapering;
- höchstens 5 min pro Schritt und nur eine Achse zugleich;
- persönlicher Deckel 1,10 × belegte Dauer (88, später 93,5 min; MED-P3-2) und Wochendecke (MED-P3-1).

Diese Regeln lassen zusammen nur **einen Schritt pro Vierwochenblock** zu. Bis zum Tapering gibt es damit drei Gelegenheiten
(18.01., 15./22.02., 15.03.). Selbst wenn alle drei dem langen Lauf dienen, endet er bei **95 min**.

### Unbeabsichtigte gegenseitige Blockaden

1. **Plan-Check gegen Paket 3.** Der einmalige 85-Minuten-Lauf verbraucht die Nachweise, die Paket 3 eine Woche später für die
   dauerhafte Steigerung bräuchte. Danach fällt der Plan auf 80 min zurück. Der Läufer hat 85 min gut vertragen, gewinnt aber
   nichts.
2. **Basisprüfung gegen Paket 3.** Der Median der vier letzten Wochen enthält Entlastungswoche und Aufbauschritte, und der
   Startplan (190) liegt unter der Basis (215). Darum sinkt die wirksame Basis trotz vollständiger Erfüllung auf 185. Die
   bestätigte Dosis gilt danach als „nicht übernommen“ und wird bis zur nächsten Prüfung gesperrt.
3. **45-%-Regel, 5-Minuten-Raster und Wochendecke.** Ohne Einmalschritte sind am 01.03. und 15.03. knapp 90 min erlaubt (45 % der Woche),
   die nächste Vorlage hat aber genau 90 min (`LONG_GRID_NOT_IN_LIBRARY`). 45 % ist eine bestehende Paket-3-Regel (SW-P3-06).

### Gegenprobe

Die vermuteten Blockaden wurden in Kopien ausserhalb des Repositorys einzeln und gemeinsam gelöst (Nachweisverbrauch der
Basisprüfung; Median ohne Entlastungswochen; Anteil 50 statt 45 %), jeweils mit und ohne Einmalschritte und Selbstangaben:

| Variante | Höchster regelmässiger langer Lauf |
|---|---|
| heutiger Stand | 85 min |
| ohne Einmalschritte des Plan-Checks | 85 min |
| ohne Einmalschritte und ohne Selbstangaben (die Basisprüfung senkt dann nicht) | 90 min |
| ohne Einmalschritte, Anteil 50 % | 90 min |
| Median ohne Entlastungswochen, mit Einmalschritten | 80 min (der Schritt geht dann in den Umfang) |
| alle drei Lockerungen gemeinsam | 80–90 min |

**Schluss:** Die Blockaden sind echt, erklären aber nur 5 bis 10 min. Der Hauptgrund ist die Kombination aus einem Schritt pro
Block, 5 min pro Schritt, wechselnden Achsen und nur 16 Wochen. Eine einzelne Regel zu lockern löst das Problem nicht.
Der Aufbau zu marathonüblichen langen Läufen braucht einen fachlichen Entscheid über das Progressionsmodell.

## 5. Verbleibende Probleme

- **Marathonaufbau.** 80–95 min bis April reichen für einen Marathon nicht. P1 meldet das korrekt als „noch nicht ausreichend“.
- **Vorsichtiger Start ohne Historie.** Erfahrene mit nur einer erfassten Woche starten bei rund 95 statt 205 min. Abhilfe: vor
  dem Planstart mindestens drei, besser vier passende Wochen importieren.
- **Nur Selbstangaben oder ein einziger Lauf** führen auch bei Erfahrenen zu Geh-/Laufeinheiten ohne langen Lauf. Im
  simulierten 16-Wochen-Plan kommt auch mit P2–P4 kein langer Lauf hinzu, weil diese nur einen vorhandenen langen Lauf
  steigern. Das galt bisher schon für Einsteiger ohne Angaben. Abhilfe: Läufe von mindestens zwei Tagen vor dem Planstart
  importieren.
- **Nach dem Aufstieg I → E** sinken einzelne Wochen kurzer Historien von 95 auf 73–80 min bei zwei Läufen.
- **Nur die letzten vier Kalenderwochen** zählen für die Einstufung. Ältere Historie allein genügt nicht.
- **Zwei Ausreisser in 30 Tagen** gelten als wiederholt.
- **P1-Hinweis der Datenklasse S** („Auf Basis deiner Angaben …“) passt nicht mehr genau zur Stufe I. Der Wortlaut gehört zu
  MED-19 und wurde nicht geändert.
- Die Blockaden 1–3 sind nur dokumentiert, nicht behoben.

## 6. Korrekturen nach dem unabhängigen Review (Codex, Stand `eed3ed5`)

**P2 – fehlender Wiederholungswert.** `sustainedLong` fiel ohne zweiten Lauftag auf das Maximum zurück; ein einzelner Lauf von 60
oder 150 min ergab sofort einen langen Lauf von 45 min. Neu gibt es dann keine nachhaltige Dosis, und der Planer nutzt
denselben Weg wie ohne bekannten langen Lauf. Es gibt keinen neuen Schwellenwert.

| Historie (Halbmarathon, ohne Selbstangaben) | Vorher, reguläre Woche | Nachher |
|---|---|---|
| keine Läufe | 3 × W02 25 min | unverändert |
| ein Lauf 30 min | W04 25 + langer Lauf 30 | 3 × W02 25 min |
| ein Lauf 60 oder 150 min | W04 25 + langer Lauf 45 | 3 × W02 25 min |
| 60 + 60 min an zwei Tagen | W04 25 + langer Lauf 45 | unverändert |
| 150 + 30 min an zwei Tagen | W04 25 + langer Lauf 30 | unverändert |

Eine Neuplanung nach einer Pause behält den bestätigten langen Lauf auch ohne einen einzigen aktuellen Lauf, höchstens bis
zur bestätigten Basis.

**P3 – alte Vorschauen.** Die Datenbank bestätigt eine Vorschau nur mit derselben Engine-Version (`engine_version`, MP409). Die Version
war trotz neuer Planungslogik gleich geblieben. Sie ist neu **2.0.1**; Vorschauen von 2.0.0 werden abgelehnt. Bestätigte Pläne
von 2.0.0 bleiben unverändert lesbar und änderbar. Erst eine bestätigte Änderung trägt die neue Version in den Plan ein.
Neuplanungen aus
Paket 2 und 3 behalten dafür die Version des bestehenden Plans, bis der Server die geprüfte Vorschau speichert.
Eine Migration ist nicht nötig. Bei einem späteren Deployment müssen App und Edge Function `peki-scientific` gemeinsam
aktualisiert werden, sonst meldet der Server `engine_version_mismatch`.

**Referenzpläne.** Alle 101 Referenzläufe sind identisch mit dem Review-Stand. Auch die Vergleichsmatrix des Laufkerns
(`pekiRunningCoreMatrix`) ist bis auf die Versionsnummer byteidentisch; ihr Test rechnet denselben Code mit der Nummer 2.0.0 nach.
Geändert hat sich nur der Vergleichsläufer `M-nur-Selbstangabe` in Abschnitt 2 (95/45 → 75/0), weil Selbstangaben kein
wiederholt erreichter Lauf sind.

## 7. Rollout vom 29.12.2026 (Schweizer Zeit)

| Punkt | Wert |
|---|---|
| Freigegebener Head | `41bfeb66785f402b85910e22b690caf7bf5c2756` |
| Merge-Commit (Squash, PR 91), inhaltsgleich mit dem Head | `44ad08bf269a81062210568f18d8a333a54076fa` |
| Vercel Produktion | `dpl_6NWqm2PeoS48cjoLPiM6YzL1RBjX` (vorher `dpl_8uLWivi2Kn7aBhWU8xntqw6XitA8`) |
| Edge Function `peki-scientific` | Version 6 → 7, Workflow-Lauf 52411118676 |
| Nicht deployt | `peki-adaptive` 11 (Bundle nur in zwei Beschreibungseinträgen anders), `award-activity` 15, `garmin-personal` 17 (Bundles identisch) |
| Engine-Version in Frontend und Edge Function | 2.0.1 |
| Scientific-Modus | `off`, keine Freischaltungen, keine Vorschauen |
| Migrationen, Secrets, Einstellungen | unverändert |

Prüfsummen vor und nach dem Rollout identisch: Trainingsplan (Engine 1.1.0) samt Historie, Aktivitäten, EXP-Buchungen, Level,
Garmin-Importe, Plan-Verknüpfungen. Keine Fehler in den Logs nach dem Deployment. Abläufe mit angemeldetem Konto wurden in
Produktion nicht ausgeführt; sie sind durch die CI mit synthetischen Daten geprüft.
