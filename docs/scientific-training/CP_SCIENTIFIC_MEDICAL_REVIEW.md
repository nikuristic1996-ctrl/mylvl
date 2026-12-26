# Coach Peki 2.0 – Medizinisches Prüfdossier

Stand: 25.12.2026 · Code-Stand `main` `8adcae2` · Grundlage: [Freigaberegister](CP_SCIENTIFIC_APPROVAL_REGISTER.md),
[Evidenzprüfung](CP_SCIENTIFIC_EVIDENCE_REVIEW.md), [Entscheidungsvorlage](CP_SCIENTIFIC_APPROVAL_DECISIONS.md),
[Pilot-Freigabematrix](CP_SCIENTIFIC_PILOT_MATRIX.md)

> **Für die ärztliche Fachperson.** Dieses Dossier bereitet Ihre Entscheide vor. Es enthält **keine** medizinische Freigabe
> und keine Selbstfreigabe. Die Quellenbewertung stammt von einer KI (Entscheid D13 A) und ersetzt Ihr Urteil nicht.
> Coach Peki ist heute ausgeschaltet; es wird nichts aktiviert, bevor Sie und die Sportwissenschaft entschieden haben.

## 0. Worum es geht

**Coach Peki** ist der Lauf-Trainingscoach der App MYLVL. Er erstellt einen Wochenplan für 5 km bis Marathon und passt ihn
an. Er soll sich wie ein guter menschlicher Trainer verhalten: normale Abweichungen sind in Ordnung, Fortschritt soll
spürbar sein, **Sicherheit und Erholung haben Vorrang**, die Person entscheidet selbst. Die App stellt **keine Diagnose**.

Geplant ist zuerst ein **persönlicher Pilot mit einem einzigen Konto** (dem Product Owner selbst), freiwillig, jederzeit
abschaltbar, schrittweise: Basis-Engine → Paket 1 → Paket 2 → Paket 3 → Paket 4 (Entscheid PE-5).

**Was wir von Ihnen brauchen:** zu jedem der 10 Themenblöcke eine Entscheidung, am einfachsten eine von drei Antworten:

- **vertretbar** (so wie beschrieben),
- **vertretbar mit Auflagen** (bitte die Auflage nennen, z. B. «Frage nach Fieber ergänzen»),
- **nicht vertretbar**.

Die Blöcke 1 bis 7 und 10 betreffen schon die erste Pilotstufe. Block 8 betrifft erst Paket 3 und 4, Block 9 Paket 1 und 2.

### Wie der tägliche Check-in heute funktioniert

Vor einer fordernden Einheit beantwortet die Person einen kurzen Check-in mit vier Angaben:

| Angabe | Antwortmöglichkeiten |
|---|---|
| Erholung / Befinden | frisch, normal, müde, sehr müde |
| Beschwerden (z. B. Schmerzen am Bewegungsapparat) | keine, leicht, beeinträchtigen das Laufen |
| Warnzeichen | ein gemeinsames Häkchen für «Brustschmerz, Atemnot, Schwindel oder Ohnmacht» |
| Ärztlich abgeraten | ja / nein |

Die App wertet die **strengste** Angabe:

| Angabe | Reaktion der App |
|---|---|
| Warnzeichen | **Notfall-Stopp**: kein Training, Hinweis auf ärztliche Hilfe |
| ärztlich abgeraten | **Ärztlicher Stopp**: kein Training |
| Beschwerden beeinträchtigen das Laufen, oder im Profil ist eine Einschränkung als Freitext eingetragen | **Pause** |
| leichte Beschwerden oder sehr müde | nur **lockere** Läufe, keine Steigerung |
| kein aktueller Check-in | keine neue fordernde Einheit (nur locker oder Hinweis auf Check-in) |
| sonst | Plan wie vorgesehen |

Ein unauffälliger Check-in gilt höchstens **24 Stunden** und nur, wenn er nach dem letzten Lauf abgegeben wurde. Ein auffälliger Check-in gilt, bis ein neuer abgegeben wird.
Uhren- und Gerätedaten können einen Stopp **nie** aufheben. Die App ändert den Plan nie ohne Bestätigung der Person.

### Prüftiefe der Quellen (ehrlich)

| Quelle | Inhalt | Prüftiefe |
|---|---|---|
| L15 Saw 2016 | subjektive Angaben reagieren empfindlicher auf Belastung als Messwerte | Volltext fast vollständig gelesen |
| L65 ACSM/EIM 2019 | Vorab-Screening: Symptome, bekannte Krankheit, Aktivitätsstand | **nur laut früherer Projektphase gelesen**, hier nicht nachgeprüft |
| L66 Riebe 2015 | Grundlage von L65, Symptomliste | **nur Suchergebnis**, Volltext nicht zugänglich |
| L67 AHA (Warnzeichen) | Warnzeichen Herzinfarkt/Schlaganfall | nur laut früherer Phase gelesen, hier nicht nachgeprüft |
| L68 Schwellnus 2022 (IOC-Konsens akute Atemwegsinfekte, Teil 1), Br J Sports Med 2022;56(19):1066–1088, DOI 10.1136/bjsports-2022-105759, PDF: <https://bjsm.bmj.com/content/bjsports/56/19/1066.full.pdf> | Rückkehr zum Sport nach Infekt | **nicht gelesen**: Abruf am 25.12.2026 zweimal gescheitert (Netzwerksperre, danach Bot-Abwehrseite der Website). Inhalt wird hier **nicht** wiedergegeben. **Bitte das Original selbst lesen.** |
| L13 Nielsen 2014 | Erholung nach Laufverletzungen (Median 71 Tage) | Volltext |
| L09 Nielsen 2013, L03 Fokkema 2020 | Risikohinweise (frühere Verletzung, Alter, BMI) | Volltext |
| L11 Barbieri 2024 | Leistungsverlust nach 12–15 Tagen Pause | Volltext |
| L01 Frandsen 2025 | Verletzungsrisiko bei Distanzsprüngen eines Einzellaufs | Volltext |
| L72 Nielsen 2014, L73 Damsted 2019, L53 Buist 2008 | Wochensteigerungen | nur Abstract |

Für **genau diese** Check-in-Fragen gibt es keine Validierungsstudie. Alle Schwellen der App sind Heuristiken.

---

## Block 1 – Infekt und Fieber

**Betroffene MED-IDs:** MED-11 (Infekt/Fieber, nicht implementiert), MED-05 (Fragen im Check-in), MED-17 (Wettkampftag)

| Punkt | Inhalt |
|---|---|
| Heute implementiert | Infekt oder Fieber wird **nicht abgefragt**. Wer Fieber hat, aber sonst «normal» und «keine Beschwerden» angibt, erhält weiterhin intensive Einheiten. Am Wettkampftag gilt dieselbe Prüfung wie sonst, ohne zusätzlichen Hinweis. |
| Sicherheitslücke | **Grösste Lücke** des Systems (Evidenzklasse E, Rang 1 der Probleme). Training mit Fieber oder systemischem Infekt kann gefährlich sein; die App würde nicht reagieren. |
| Quellen | L68 IOC-Konsens (nicht gelesen, siehe oben). Keine weitere Quelle. |
| Konservative Optionen | (a) Eine zusätzliche Frage «Infekt oder Fieber?» (ja/nein) → bei «ja» Pause, keine fordernde Einheit. (b) Unterscheidung «nur Schnupfen/Halsweh» (nur locker oder Pause) gegen «Fieber, Gliederschmerzen, Husten, Durchfall» (Pause). (c) Zusätzlich eine Mindestdauer nach Fieber (z. B. X fieberfreie Tage) vor der nächsten fordernden Einheit. (d) Am Renntag ein ausdrücklicher Hinweis. |
| Fragen an Sie | 1. Welche Frage(n) zu Infekt/Fieber sollen in den Check-in? 2. Welche Reaktion bei «ja»: Pause, nur locker oder nur Hinweis? 3. Braucht es eine Wartezeit nach Fieber, bevor wieder intensiv trainiert wird, und wie lange? 4. Wie soll der Wiedereinstieg nach einem Infekt aussehen (sofort normal, zuerst locker, schrittweise)? 5. Braucht der Wettkampftag einen eigenen Hinweis? |
| Erforderliche Entscheidung | Frage, Reaktion und Rückkehr festlegen; danach Umsetzung in einer eigenen Phase und erneute Kurzprüfung. |
| Pilotrelevanz | **Basis-Engine: zwingend vor dem Pilot.** Gilt für alle Stufen. |

## Block 2 – Warnzeichen: Brustschmerz, Atemnot, Schwindel, Ohnmacht, Herzrasen

**Betroffene MED-IDs:** MED-02 (Auslöser Notfall-Stopp), MED-05 (Fragen im Check-in)

| Punkt | Inhalt |
|---|---|
| Heute implementiert | **Ein** gemeinsames Häkchen für «Brustschmerz, Atemnot, Schwindel oder Ohnmacht». Wird es gesetzt, stoppt die App jedes Training (Notfall-Stopp). |
| Sicherheitslücken | (1) **Herzrasen / Herzstolpern** fehlt. (2) Es wird nicht unterschieden, ob die Beschwerden **unter Belastung** oder in Ruhe auftraten. (3) «Atemnot» ist bei hartem Training normal; ohne Präzisierung («ungewöhnlich», «unverhältnismässig») kann die Frage über- oder unterreagieren. (4) Es wird nicht gefragt, ob die Beschwerde **neu**, **unklar** oder **zunehmend** ist. |
| Quellen | L65, L67 (nur laut früherer Phase gelesen), L66 (nur Suchergebnis). Sie stützen das Abfragen solcher Symptome, nicht genau diese Liste. |
| Konservative Optionen | (a) Liste um «Herzrasen oder unregelmässiger Herzschlag» ergänzen. (b) Präzisieren: «ungewöhnlich, neu oder unter Belastung». (c) Getrennte Häkchen statt einer Sammelfrage (mehr Aufwand, genauer). (d) Unverändert lassen (nicht empfohlen). |
| Fragen an Sie | 1. Ist die Liste für einen Freizeit-Laufcoach vollständig? Was fehlt (Herzrasen, Herzstolpern, Druck im Brustkorb, Schmerz in Arm/Kiefer, Kollaps)? 2. Soll unterschieden werden zwischen «unter Belastung» und «in Ruhe»? 3. Eine Sammelfrage oder getrennte Fragen? 4. Soll jedes dieser Zeichen sofort den Notfall-Stopp auslösen? |
| Erforderliche Entscheidung | Endgültige Liste und Wortlaut der Warnzeichen-Frage. |
| Pilotrelevanz | **Basis-Engine: zwingend.** |

## Block 3 – Medizinischer Stopp und Grenzen der App

**Betroffene MED-IDs:** MED-01 (Rangfolge der Zustände), MED-03 (ärztlicher Stopp), MED-14 (Grenzen gegenüber ärztlicher Beratung)

| Punkt | Inhalt |
|---|---|
| Heute implementiert | Die strengste Angabe gewinnt (Notfall-Stopp vor ärztlichem Stopp vor Pause vor locker). Ein ärztlicher Stopp entsteht nur, wenn die Person selbst «ärztlich abgeraten» angibt. Beim Start gibt es **keinen** allgemeinen Gesundheitshinweis; frühere Verletzungen, Alter und Vorerkrankungen werden nicht erfragt. |
| Sicherheitslücken | (1) Kein Hinweis beim Start, dass bei bekannter Herz-Kreislauf-, Lungen- oder Stoffwechselkrankheit, Schwangerschaft oder neuen Beschwerden vorher ärztlicher Rat sinnvoll ist. (2) Frühere Verletzung ist in L03 der stärkste Risikohinweis, wird aber nicht berücksichtigt. |
| Quellen | L65 (Screening, nur laut früherer Phase), L03 und L09 (Volltext: frühere Verletzung, Alter 45–65, BMI > 30 als Risikohinweise). |
| Konservative Optionen | (a) Kurzer, einmaliger Hinweis beim Start (ohne Fragebogen). (b) Wenige Screening-Fragen nach L65 beim Start, bei «ja» Empfehlung zur Abklärung. (c) Ausführlicher Gesundheitsfragebogen (nicht empfohlen: schreckt ab, für einen Ein-Personen-Pilot unnötig). |
| Fragen an Sie | 1. Ist die Rangfolge der Zustände richtig? 2. Genügt die Selbstangabe «ärztlich abgeraten», oder braucht es weitere Auslöser? 3. Welcher Hinweis gehört an den Start (Wortlaut)? 4. Sollen frühere Verletzungen, Alter oder Vorerkrankungen den Plan vorsichtiger machen oder nur einen Hinweis auslösen? |
| Erforderliche Entscheidung | Rangfolge bestätigen, Starthinweis festlegen. |
| Pilotrelevanz | **Basis-Engine: zwingend.** |

## Block 4 – Notfallhinweise und Notrufnummern

**Betroffene MED-IDs:** MED-07 (Sicherheits- und Notfalltexte)

| Punkt | Inhalt |
|---|---|
| Heute implementiert | Beim Notfall-Stopp erscheint ein allgemeiner Hinweis auf ärztliche Hilfe, **ohne Notrufnummer**. Die Texte sind im Code als «nicht freigegeben» markiert (`clinicalSafetyCopy = "UNAPPROVED"`). |
| Sicherheitslücke | Im Ernstfall fehlt eine konkrete Handlungsanweisung. |
| Quellen | L65, L66, L67 (siehe Prüftiefe oben). |
| Konservative Optionen | (a) Notrufnummer **144** (Sanität Schweiz) nennen. (b) Zusätzlich **112** (europäischer Notruf, auch im Ausland). (c) Kurze Handlungsanweisung: «Training sofort beenden. Bei anhaltenden oder starken Beschwerden 144 anrufen.» |
| Fragen an Sie | 1. Welche Nummer(n) sollen genannt werden? 2. Bitte den genauen Wortlaut für Notfall-Stopp, ärztlichen Stopp und Pause freigeben oder ändern (Deutsch; die englische Fassung wird danach übersetzt und erneut vorgelegt). |
| Erforderliche Entscheidung | Wortlaut aller Sicherheits- und Notfalltexte freigeben. |
| Pilotrelevanz | **Basis-Engine: zwingend.** |

## Block 5 – Wiederaufnahme nach Warnzeichen oder Stopp

**Betroffene MED-IDs:** MED-06 (Wiederaufnahme), MED-13 (Gültigkeit der Angaben), MED-08 (Gerätedaten heben keinen Stopp auf)

| Punkt | Inhalt |
|---|---|
| Heute implementiert | Ein Stopp endet mit dem **nächsten Check-in ohne Warnzeichen**. Liegt das letzte Training 14 Tage oder länger zurück, beginnt ein Neuaufbau (Stufe R, ohne frühere intensive Einheiten und Tempi). Unauffällige Angaben gelten 24 h, auffällige bis zum nächsten Check-in. Uhrendaten heben nie einen Stopp auf. |
| Sicherheitslücke | **Zu einfach** (Evidenzklasse E): Nach Brustschmerz genügt am nächsten Tag ein Häkchen weniger, und der Plan läuft weiter. Es fehlt mindestens ein Hinweis auf ärztliche Abklärung und eine Bestätigung. |
| Quellen | L65, L66 (siehe oben); L11, L55, L76 zum Formverlust nach Pausen (nicht zur medizinischen Rückkehr). |
| Konservative Optionen | (a) Nach Notfall-Stopp: Rückkehr erst nach ausdrücklicher Bestätigung «ärztlich abgeklärt» oder «Beschwerden waren harmlos und sind weg» (Selbstangabe), mit Hinweis auf Abklärung. (b) Zusätzlich eine Mindestwartezeit und danach zuerst nur lockere Läufe. (c) Nach Notfall-Stopp keine Rückkehr über die App ohne ärztliche Abklärung. |
| Fragen an Sie | 1. Was muss nach einem Notfall-Stopp gegeben sein, bevor die App wieder Training vorschlägt? 2. Gilt für den ärztlichen Stopp dasselbe? 3. Sollen danach zunächst nur lockere Läufe kommen, und wie lange? 4. Sind 24 h Gültigkeit für einen unauffälligen Check-in angemessen? |
| Erforderliche Entscheidung | Rückkehrbedingung nach Warnzeichen und nach ärztlichem Stopp festlegen. |
| Pilotrelevanz | **Basis-Engine: zwingend.** |

## Block 6 – Beschwerden, Schmerz und Müdigkeit im Alltag

**Betroffene MED-IDs:** MED-04 (Pause und Reduktion), MED-16 (Schmerz in der Rückmeldung nach der Einheit), MED-12 (unbekannter Zustand), MED-15 (keine Änderung ohne Bestätigung), MED-09 (keine Belohnung für Überlastung)

| Punkt | Inhalt |
|---|---|
| Heute implementiert | Beschwerden, die das Laufen beeinträchtigen → Pause. Leichte Beschwerden oder sehr müde → nur lockere Läufe, keine Steigerung. Meldet jemand nach einer Einheit Schmerz, wird die nächste fordernde Einheit locker vorgeschlagen. Ohne aktuellen Check-in keine neue fordernde Einheit. Der Plan ändert sich nie ohne Bestätigung. Die App vergibt keine Punkte oder Belohnungen für Überlastung. |
| Sicherheitslücken | Keine grobe Lücke. Offen ist, ob bei **leichten Beschwerden** überhaupt gelaufen werden soll, und ob Schmerz in der Rückmeldung bei «beeinträchtigt» ebenfalls zur Pause führen soll (heute nur «locker»). |
| Quellen | L15 (Volltext), L59, L13 (Abstract bzw. Volltext). |
| Konservative Optionen | (a) Unverändert. (b) Schmerz «beeinträchtigt» in der Rückmeldung → Pause statt locker. (c) Bei leichten Beschwerden Hinweis «abbrechen, wenn es schlechter wird». |
| Fragen an Sie | 1. Darf bei leichten Beschwerden locker gelaufen werden? 2. Soll Schmerz, der das Laufen beeinträchtigt, nach einer Einheit eine Pause auslösen? 3. Sind die Reaktionen auf «müde» und «sehr müde» angemessen? 4. Bestätigen Sie MED-08, MED-09, MED-12 und MED-15 (Schutzregeln ohne Ermessen)? |
| Erforderliche Entscheidung | Reaktionen bestätigen oder anpassen. |
| Pilotrelevanz | **Basis-Engine: zwingend.** |

## Block 7 – Trainingsunterbrechungen

**Betroffene MED-IDs:** MED-06 (Teil «≥ 14 Tage → Neuaufbau»); sportwissenschaftlich SW-11 (zur Kenntnis)

| Punkt | Inhalt |
|---|---|
| Heute implementiert | Ab 7 Tagen ohne Training prüft die App den Plan; ab 14 Tagen beginnt ein Neuaufbau mit kleinerem Umfang, ohne frühere intensive Einheiten und ohne frühere Tempi. Einheiten sind mindestens 20 Minuten lang (PE-1). Es gibt **kein** eigenes Programm für die Rückkehr nach einer **Verletzung** oder **Krankheit**. |
| Sicherheitslücke | Die App kennt den **Grund** der Pause nicht. Nach Krankheit oder Verletzung behandelt sie die Rückkehr wie nach Ferien. |
| Quellen | L11 (Volltext), L55, L76 (Formverlust); L13 (Erholung nach Verletzung, Volltext). Kein Rückkehrprotokoll ist als bestes belegt. |
| Konservative Optionen | (a) Unverändert, mit Hinweis bei Pause nach Krankheit/Verletzung, ärztlich abklären zu lassen. (b) Bei der Rückkehr einmal nach dem Grund fragen; bei Krankheit/Verletzung zusätzlich vorsichtiger (z. B. nur locker für eine bestimmte Zeit). |
| Fragen an Sie | 1. Genügt der Neuaufbau ab 14 Tagen aus medizinischer Sicht? 2. Soll die App nach dem Grund der Pause fragen? 3. Braucht die Rückkehr nach Krankheit einen anderen Ablauf als nach Ferien? |
| Erforderliche Entscheidung | Bestätigung oder Auflage für die Rückkehr nach Pausen. |
| Pilotrelevanz | **Basis-Engine:** relevant (Teil von MED-06). |

## Block 8 – Belastungssteigerungen (MED-P3-1, MED-P3-2, MED-P3-3, MED-P4-1)

**Betroffene MED-IDs:** MED-P3-1, MED-P3-2, MED-P3-3 (gemeinsam mit der Sportwissenschaft), MED-P4-1

Heute in der Basis-Engine: Der Wochenumfang bleibt flach, höchstens 5 % über der eigenen Basis. Ein einzelner Lauf, der mehr als
10 % länger ist als der längste Lauf der letzten 30 Tage, löst ein Warnsignal aus. Paket 3 (gesperrt) erlaubt kleine
Steigerungen nach regelmässig vertragenen Wochen. Vier Punkte sind **gesperrt** und brauchen Ihr Urteil:

| ID | Was es täte | Beispiel | Evidenz | Empfehlung der Vorlage |
|---|---|---|---|---|
| MED-P3-1 | Wochenobergrenze mindestens + 5 min statt nur + 5 % | 70 → 75 min/Woche (+7 %) statt 70 → 73 | C2, Klasse C. L72/L73 (nur Abstract) zeigen Hinweise erst bei deutlich grösseren Sprüngen (über 20–30 %). | **vertretbar** (kleiner absoluter Schritt) |
| MED-P3-2 | Langer Lauf ohne Distanzdeckel: max(× 1,1; + 5 min) | 30 → 35 min | C6, Klasse E. L01 fand ein erhöhtes Risiko bei **Distanzsprüngen** > 10–30 % (Hazard Ratio 1,64, erfahrene Läufer). 30 → 35 min ist rechnerisch + 16,7 % **Dauer**. L01 hat keine Dauer untersucht; daraus folgt weder, dass dieser Schritt gefährlich ist, noch dass er sicher ist. | **gesperrt lassen** (konservativer Produktentscheid) |
| MED-P3-3 | Toleranz: geplante Läufe bis + 10 % gelten nicht als Warnsignal | geplanter Schritt + 10 %, ausgeführt nochmals + 10 % | C7, Klasse E. 1,10 × 1,10 = 1,21 ist ein **theoretisches Szenario** der Regeln, kein untersuchter Grenzwert; das Sprungsignal würde übergangen. | **gesperrt lassen** |
| MED-P4-1 | Mehr Intensität: schnellere Tempi und wettkampfspezifische Einheiten nach einer dokumentierten Leistung | 10-km-Läuferin erhält 3 × 4 min im Wettkampftempo | D8, D9, Klasse C; L52, L75 nur Abstract | Ausschlussgründe festlegen |

**Fragen an Sie:**

1. MED-P3-1: Ist ein Mindestschritt von 5 Minuten pro Woche bei kleinen Umfängen vertretbar?
2. MED-P3-2 und MED-P3-3: Teilen Sie die Empfehlung, beide gesperrt zu lassen? (Bitte gemeinsam mit der Sportwissenschaft.)
3. MED-P4-1: Wer soll **keine** höhere Intensität erhalten (z. B. nach Warnzeichen in den letzten X Wochen, bei bekannter
   Herzkrankheit, nach Infekt, ab einem bestimmten Alter ohne Abklärung)?

**Erforderliche Entscheidung:** je Punkt vertretbar / mit Auflagen / nicht vertretbar.
**Pilotrelevanz:** MED-P3-1 bis MED-P3-3 erst für **Paket 3**; MED-P4-1 erst für **Paket 4**. Für Basis-Engine, Paket 1 und Paket 2 nicht nötig.
**Status:** MED-P3-2 und MED-P3-3 bleiben gesperrt, unabhängig von diesem Dossier.

## Block 9 – Wortlaut beim Aufbauplan (MED-19)

**Betroffene MED-IDs:** MED-19

| Punkt | Inhalt |
|---|---|
| Heute implementiert (gesperrt, Paket 1/2) | Fehlt die Basis für Halbmarathon oder Marathon, erstellt Coach Peki einen **Aufbauplan** statt eines Rennplans und zeigt: «ohne ausreichende Vorbereitung nicht empfohlen». |
| Risiko | Gering. Der Text soll weder verängstigen noch falsche Sicherheit geben; das Wort «ausreichend» kann missverstanden werden. |
| Quellen | L03 (Volltext): weniger Vorbereitung hängt mit langsameren Zeiten zusammen, ein Zusammenhang mit Verletzungen wurde **nicht** nachgewiesen. |
| Konservative Option | Sachlicher Text, zum Beispiel: «Deine aktuelle Basis reicht für diese Distanz noch nicht. Coach Peki baut sie zuerst auf.» |
| Fragen an Sie | 1. Ist der vorgeschlagene Text medizinisch angemessen? 2. Braucht es zusätzlich einen Gesundheitshinweis für Marathon-Erstteilnehmende? |
| Erforderliche Entscheidung | Wortlaut freigeben. |
| Pilotrelevanz | **Paket 1** (Anzeige) und **Paket 2**. Nach Entscheid D8 B gehört MED-19 aber bereits zu den 18 Basis-Punkten des persönlichen Piloten. |

## Block 10 – Vertretbarkeit des persönlichen Piloten (MED-10)

**Betroffene MED-IDs:** MED-10 (setzt die Blöcke 1–7 und 9 voraus)

| Punkt | Inhalt |
|---|---|
| Rahmen | Ein Konto (der Product Owner selbst), ausdrückliche Zustimmung, jederzeit Austritt, mindestens 84 Tage: Basis-Engine 14, Paket 1 7, Paket 2 28, Paket 3 14, Paket 4 21 (PE-8, ersetzt die sechs Wochen aus D3), jede Planänderung nur mit Vorschau und Bestätigung (D5). Abschaltbar ohne Planänderung. |
| Abbruchkriterien | u. a. Empfehlung einer fordernden Einheit trotz Beschwerden oder Warnzeichen (K2), Schmerzen oder Überlastungszeichen (K6), Rückzug Ihrer Einschätzung (K7); vollständige Liste in der [Pilot-Freigabematrix](CP_SCIENTIFIC_PILOT_MATRIX.md). |
| Grenze | Ein Ein-Personen-Pilot liefert **keinen** Nachweis für Wirksamkeit oder Sicherheit; er prüft nur, ob das System im Alltag wie beschrieben reagiert. |
| Fragen an Sie | 1. Ist der persönliche Pilot unter diesen Bedingungen vertretbar, sobald Ihre Auflagen aus den Blöcken 1–7 umgesetzt sind? 2. Wollen Sie die Umsetzung Ihrer Auflagen vor dem Start noch einmal sehen? 3. Fehlen Abbruchkriterien? |
| Erforderliche Entscheidung | «Pilot vertretbar» je Pilotstufe (Basis-Engine zuerst). |
| Pilotrelevanz | **Jede Stufe**; zuerst Basis-Engine. |

---

## Übersicht: alle 22 aktiven MED-Punkte

| Block | MED-IDs | Basis-Engine | P1 | P2 | P3 | P4 |
|---|---|---|---|---|---|---|
| 1 Infekt und Fieber | MED-05, MED-11, MED-17 | ✔ | ✔ | ✔ | ✔ | ✔ |
| 2 Warnzeichen | MED-02, MED-05 | ✔ | ✔ | ✔ | ✔ | ✔ |
| 3 Medizinischer Stopp | MED-01, MED-03, MED-14 | ✔ | ✔ | ✔ | ✔ | ✔ |
| 4 Notfalltexte | MED-07 | ✔ | ✔ | ✔ | ✔ | ✔ |
| 5 Wiederaufnahme | MED-06, MED-08, MED-13 | ✔ | ✔ | ✔ | ✔ | ✔ |
| 6 Alltag | MED-04, MED-09, MED-12, MED-15, MED-16 | ✔ | ✔ | ✔ | ✔ | ✔ |
| 7 Unterbrechungen | MED-06 | ✔ | ✔ | ✔ | ✔ | ✔ |
| 8 Steigerungen | MED-P3-1, MED-P3-2, MED-P3-3, MED-P4-1 | – | – | – | P3-Punkte | MED-P4-1 |
| 9 Aufbauplan | MED-19 | ✔ (D8 B) | ✔ | ✔ | ✔ | ✔ |
| 10 Pilot | MED-10 | ✔ | ✔ | ✔ | ✔ | ✔ |

MED-18 (langer Lauf neben Fussball) ruht seit Entscheid D18 und braucht keine Entscheidung. Zusammen: 18 Basis-Punkte
(MED-01 bis MED-17 ohne MED-18, plus MED-19), 3 Punkte Paket 3, 1 Punkt Paket 4 = **22 aktive Punkte**.

## Was dieses Dossier nicht tut

Keine medizinische Freigabe, keine Regeländerung, keine Aktivierung. Die Optionen sind Vorschläge. Was Sie verlangen, wird
in einer eigenen Umsetzungsphase eingebaut und Ihnen vor dem Pilot erneut vorgelegt.
