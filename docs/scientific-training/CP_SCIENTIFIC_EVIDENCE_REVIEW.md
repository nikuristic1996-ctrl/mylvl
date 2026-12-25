# Coach Peki 2.0 – Evidenzprüfung

Stand: 25.12.2026 · Code-Stand `main` `1dba971` · [Freigaberegister](CP_SCIENTIFIC_APPROVAL_REGISTER.md) · [Entscheidungsvorlage](CP_SCIENTIFIC_APPROVAL_DECISIONS.md)

> **Keine Freigabe.** Dieses Dokument bereitet Entscheide vor. Es erteilt keine wissenschaftliche, medizinische oder
> Foundation-Freigabe. Die Quellenbewertung stammt von einer KI und ersetzt keine Fachperson (Entscheid D13 A).
> Scientific bleibt ausgeschaltet.

## 1. Ergebnis in Kürze

- Bewertet wurden **65 Regeln** (darunter erkannte Lücken wie E11) und **86 Quellen** (ohne Doppelzählung). **15 Volltexte** wurden in dieser Phase gelesen.
- Gut gestützt sind die Grundsätze: überwiegend locker laufen, vor dem Rennen reduzieren, Einzelläufe nicht sprunghaft
  verlängern, nach Gefühl steuern, nach langer Pause neu aufbauen, Zeiten mit Unsicherheit schätzen.
- **Fast alle genauen Zahlen sind Heuristiken.** Das ist im Trainingsbereich normal und kein Mangel, muss aber so benannt werden.
- **6 Regeln oder Lücken sind problematisch** (Klasse E): A12, C6, C7, E10, E11, E12. Drei davon betreffen Gesundheit, drei
  Belastung oder Wortlaut. C6 und C7 sind bereits gesperrt.

| Klasse | Bedeutung | Anzahl | Regeln |
|---|---|---|---|
| A | direkt durch geeignete Evidenz gestützt | 3 | A8, A9, E2 |
| B | indirekt gestützt und plausibel | 7 | C4, C5, D2, D4, E3, E5, E7 |
| C | Heuristik, genauer Wert nicht geprüft | 45 | A1, A2, A4, A5, A6, A7, A10, A11, B1, B2, B3, B4, B5, B6, B7, B9, B10, C1, C2, C3, C8, C9, C10, C11, C12, C13, C15, C16, C18, D1, D3, D5, D6, D7, D8, D9, D10, D11, D12, E1, E4, E6, E8, E9, E13 |
| D | Produktentscheidung | 4 | A3, B8, C14, C17 |
| E | unzureichend belegt oder potenziell problematisch | 6 | A12, C6, C7, E10, E11, E12 |

Klasse A gilt für das **Verfahren**, nicht automatisch für jede Zahl darin. Ein allgemeiner Zusammenhang aus einer Studie
wurde nie als Nachweis für einen App-Schwellenwert gewertet.

## 2. Quellenregister

### 2.1 Prüftiefe

| Prüfstand | Anzahl |
|---|---|
| Volltext | 11 |
| Volltext fast vollständig | 3 |
| Volltext + Originalbeilage | 1 |
| Volltext teilweise | 5 |
| Abstract | 33 |
| Abstract; Volltext nicht zugänglich | 2 |
| Suchergebnis | 3 |
| Suchergebnis; Volltext nicht zugänglich | 3 |
| Volltext nur laut früherer Phase, hier nicht nachgeprüft | 15 |
| Volltext laut früherer Phase; hier nicht zugänglich | 1 |
| Nur bibliografische Angaben | 1 |
| Sekundärquelle (Trainingspraxis) | 8 |
| **Total** | **86** |

- **Volltext** heisst: Haupttext in dieser Phase gelesen, Beilagen nicht. Einzige geprüfte **Originalbeilage** ist jene von
  Vickers & Vertosick (L02); daraus stammen die Koeffizienten der Marathonschätzung.
- «Fast vollständig»: L07, L10 und L15; einzelne Passagen fehlen.
- **Nicht zugänglich** (Abruf versucht und gescheitert): L33 Fredette 2022, L34 Damsted 2018, L53 Buist 2008, L66 Riebe 2015, L68 Schwellnus 2022 (IOC), L78 Nielsen 2012.
- **L68 IOC, erneuter Abruf am 25.12.2026 (09:07 UTC):** Erster Versuch: bjsm.bmj.com und Europe PMC durch die Netzwerkregeln der Arbeitsumgebung gesperrt. Nach Freigabe des Hosts bjsm.bmj.com zweiter Versuch: Die Website liefert statt des PDFs eine Bot-Abwehrseite («Just a moment…», HTTP 403, 5 KB HTML). Der Volltext wurde **nicht** gelesen; es wird keine Volltextprüfung behauptet. E10, E11 und E12 bleiben offene medizinische Aktivierungsblocker; die ärztliche Fachperson muss das Original lesen.
- Vorhanden, aber nicht gelesen: Goulart 2022 (L62), Manresa-Rocamora 2021 (L43), Ribeiro 2021 (L40), INTERLIVE (L31). Sie betreffen keine aktive Trainingsregel.
- Bei «Abstract» stützt sich die Angabe teils auf frühere Projektdokumente (S1/S2) statt auf eine neue Einsicht.
- Titel sind teils gekürzt; massgebend ist der verlinkte Eintrag.
- Quelle der gelesenen Volltexte ist der offizielle Open-Access-Bestand von PubMed Central.

### 2.1a Ursprüngliche Quellenprüfung und unabhängige Review-Prüftiefe

| Prüfung | Wer | Was tatsächlich geprüft wurde |
|---|---|---|
| Ursprüngliche Quellenprüfung (dieses Dokument) | Claude | Originaltexte von **Fokkema 2020 (L03)** und **Vickers & Vertosick 2016 (L02)** gelesen; bei Vickers zusätzlich die **Originalbeilage** (Koeffizienten). Übrige Prüftiefen wie in 2.1. |
| Unabhängiges Review (PR 88) | Codex | Zählungen und IDs vollständig bestätigt. Die Originaltexte von Fokkema und Vickers & Vertosick (inkl. Beilage) konnte Codex in seiner Umgebung **nicht** unabhängig abrufen; deren Inhalt ist daher nur einfach geprüft. |

Die Prüftiefe in 2.1 beschreibt die ursprüngliche Prüfung, nicht eine unabhängige Bestätigung.

### 2.2 Studien, Reviews, Leitlinien

| Nr. | Quelle | Design | Population | Prüfstand | Kernaussage und Grenzen |
|---|---|---|---|---|---|
| L01 | **Frandsen 2025** – [How much running is too much? Br J Sports Med 59(17)](https://doi.org/10.1136/bjsports-2024-109380) | Prospektive Kohorte, 5205 Läufer, 588 071 Läufe, 18 Monate | Garmin-Nutzer, 78 % Männer, 45,8 J., im Median 9,5 Jahre Lauferfahrung (keine Anfänger) | Volltext | Einzellauf gegen längsten Lauf der letzten 30 Tage: >10–30 % HRR 1,64 (1,31–2,05); >30–100 % 1,52; >100 % 2,28. Woche-zu-Woche-Verhältnis ohne Zusammenhang. 1–10 %: +19 % (n. s.), also nicht als sicher belegt. Nur Distanz, keine Dauer. |
| L02 | **Vickers & Vertosick 2016** – [An empirical study of race times in recreational endurance runners. BMC Sports Sci Med Rehabil 8:26](https://doi.org/10.1186/s13102-016-0052-y) | Internetumfrage, 2303 Personen; Validierung Marathon n = 156 | Freizeitläufer, 39 % Frauen, Median 30 Meilen/Woche; schneller und jünger als Teilnehmer grosser Stadtmarathons | Volltext + Originalbeilage | Volltext und Originalbeilage (Koeffizienten) geprüft. Riegel bis HM gut kalibriert, im Marathon bei der Hälfte ≥ 10 min zu schnell. Modell 1: MSE 228 min² (√ ≈ 15 min); rund 25 % weiterhin ≥ 10 min zu schnell geschätzt. |
| L03 | **Fokkema 2020** – [Training for a (half-)marathon. Scand J Med Sci Sports 30(9)](https://doi.org/10.1111/sms.13725) | Prospektive Kohorte, 556 HM + 441 M | Freizeitläufer (HM im Mittel 2:00, M 4:18) | Volltext | Marathon: längster Lauf < 25 km +13,4 min, < 40 km/Woche +6,3 min, > 35 km ohne Zusatznutzen. HM: > 32 km/Woche −4,2 min; längster Lauf < 15 km ohne Unterschied. Kein nachgewiesener Zusammenhang mit Verletzungen; frühere Verletzung OR 2,1–2,6. Beobachtend, Talent als Störgrösse. |
| L04 | **Smyth & Lawlor 2021** – [Longer disciplined tapers improve marathon performance. Front Sports Act Living 3:735220](https://doi.org/10.3389/fspor.2021.735220) | Beobachtung (Strava), 158 117 Marathons | Freizeitläufer, ≈ 40 km/Woche | Volltext | Strikter 3-Wochen-Taper gegen lockeren 1-Wochen-Taper: Median 5:32 min (2,6 %). Strikt 2 gegen 3 Wochen: ≈ 0,5 min. Kein Kausalnachweis. |
| L05 | **Wang 2023** – [Effects of tapering on performance in endurance athletes. PLoS One 18(5)](https://doi.org/10.1371/journal.pone.0282838) | Metaanalyse, 14 Studien, 174 Personen | Trainierte (VO2max > 55), meist Männer, Lauf und Rad, bis 40 km | Volltext | Umfang −41–60 % SMD −0,77; −21–40 % −0,45 (p = 0,05); ≤ 20 % und ≥ 60 % n. s. Dauer ≤ 7 Tage −0,36; 8–14 Tage −1,47; 15–21 Tage −0,78. Intensität beibehalten. |
| L06 | **Videbæk 2015** – [Incidence of running-related injuries per 1000 h. Sports Med 45(7)](https://doi.org/10.1007/s40279-015-0333-8) | Metaanalyse, 13 Studien | Novizen bis Wettkampfläufer | Volltext | Novizen 17,8, Freizeitläufer 7,7 Verletzungen/1000 h. Definitionen uneinheitlich, kurze Studien überschätzen. |
| L07 | **Knopp 2024** – [Quantitative analysis of 92 12-week sub-elite marathon plans. Sports Med Open 10:50](https://doi.org/10.1186/s40798-024-00717-5) | Beschreibende Analyse von 92 veröffentlichten Plänen | Trainingspraxis, keine Wirksamkeitsprüfung | Volltext fast vollständig | Kleine Pläne (< 65 km Spitzenwoche): Mittel 43 km/Woche, 4,1 Läufe, längster Lauf 30,9 km, Steigerung 9 ± 4 %/Woche, 78–17–5 % Intensität. |
| L08 | **Smyth & Muniz-Pumares 2020** – [Calculation of critical speed from raw training data. Med Sci Sports Exerc 52(12)](https://doi.org/10.1249/MSS.0000000000002412) | Beobachtung (Strava), > 25 000 Läufer | Freizeit-Marathonläufer | Volltext | Marathon bei 84,8 % der Critical Speed; schnelle Läufer 93 %, sehr langsame 79 %. Prognosefehler 7,7 %. |
| L09 | **Nielsen 2013** – [Predictors of RRI among 930 novice runners. Orthop J Sports Med 1(1)](https://doi.org/10.1177/2325967113487316) | Prospektive Kohorte, 930 Personen, 1 Jahr | Novizen (< 10 km im Vorjahr) | Volltext | 27 % verletzt. Hinweise auf höheres Risiko bei BMI > 30, Alter 45–65, früherer Verletzung (alle knapp n. s.). |
| L10 | **Nuuttila 2022** – [Individualized endurance training based on recovery and training status. Med Sci Sports Exerc 54(10)](https://doi.org/10.1249/MSS.0000000000002968) | RCT, n = 30, 15 Wochen | Freizeitläufer, ≥ 4 ×/Woche | Volltext fast vollständig | 10 km: individuell −6,2 %, vorgegeben −2,9 %. Anpassung nach Erholung in 5-%-Schritten, Erholungsblock −25 %. Klein, keine Anfänger, HRV-gestützt. |
| L11 | **Barbieri 2024** – [Cardiorespiratory and metabolic consequences of detraining. Front Physiol 14:1334766](https://doi.org/10.3389/fphys.2023.1334766) | Review, 41 Studien | Trainierte Ausdauersportler | Volltext | 12–15 Tage Pause: VO2max rund −4 bis −7 %; 8 Wochen −13 bis −20 %. Kein optimales Rückkehrprotokoll bekannt. |
| L12 | **Festa 2020** – [Effects of different training intensity distribution in recreational runners. Front Sports Act Living 1:70](https://doi.org/10.3389/fspor.2019.00070) | RCT, n = 38, 8 Wochen | Freizeitläufer, 3–4 h/Woche | Volltext | Polarisiert (77/3/20) gegen schwellenbetont (40/50/10): gleiche Verbesserung, schwellenbetont mit 17 % weniger Zeit. |
| L13 | **Nielsen 2014 (Erholung)** – [Time to recovery in 254 injured novice runners. PLoS One 9(6)](https://doi.org/10.1371/journal.pone.0099877) | Prospektive Kohorte, 254 Verletzte | Novizen | Volltext | Median 71 Tage bis zur Erholung; die Hälfte der Verletzungen in den ersten 119 km. |
| L14 | **Bell 2023** – [Integrating deloading into strength and physique sports: Delphi. Sports Med Open 9:87](https://doi.org/10.1186/s40798-023-00633-0) | Delphi-Konsens, 34 → 21 Trainer | Kraft- und Physique-Sport, nicht Laufen | Volltext | Entlastung geplant oder nach Gefühl, üblich alle 4–6 Wochen. Autoren: Notwendigkeit unklar, Praxiswissen statt Studien. |
| L15 | **Saw 2016** – [Monitoring the athlete training response. Br J Sports Med 50(5)](https://doi.org/10.1136/bjsports-2015-094758) | Systematischer Review, 56 Studien | Sportler verschiedener Sportarten | Volltext fast vollständig | Subjektive Angaben reagieren empfindlicher und beständiger auf Belastung als Messwerte. Keine Schwellen für einzelne Fragen. |
| L16 | **Filipas 2022** – [16 weeks of pyramidal and polarized TID. Scand J Med Sci Sports 32(3)](https://doi.org/10.1111/sms.14101) | RCT, n = 60, 16 Wochen | Gut trainierte Männer (VO2peak 68) | Volltext teilweise | Mikrozyklen 3 + 1 mit Entlastung in allen Gruppen; daher kein Beleg für die Entlastung selbst. |
| L17 | **Oliveira 2024** – [Polarized versus other TID. Sports Med 54(8)](https://doi.org/10.1007/s40279-024-02034-z) | Metaanalyse, 17 Studien, n = 437 | Ausdauersportler | Volltext teilweise | Kleiner Vorteil bei VO2peak (SMD 0,24), keiner bei Zeitfahren. |
| L18 | **Haugen 2022** – [Training characteristics of world-class distance runners. Sports Med Open 8:46](https://doi.org/10.1186/s40798-022-00438-7) | Narrativer Review | Weltklasse | Volltext teilweise | ≥ 80 % locker. Dass lockere Läufe die Erholung beschleunigen, ist laut Autoren nicht belegt. Umfänge nicht übertragbar. |
| L19 | **Mølmen 2019** – [Block periodization of endurance training. Open Access J Sports Med 10](https://doi.org/10.2147/OAJSM.S180408) | Metaanalyse, 20 Berichte | Trainierte | Volltext teilweise | Kleine Vorteile, PEDro 3,7/10. |
| L20 | **Ramskov 2016 (Protokoll)** – [Design of the Run Clever trial. BMC Musculoskelet Disord 17:177](https://doi.org/10.1186/s12891-016-1020-0) | Studienprotokoll | Freizeitläufer, 1–3 Läufe/Woche | Volltext teilweise | Nur Protokoll, kein Ergebnis. |
| L21 | **Nuuttila 2024 (Durability)** – [Durability in recreational runners. Eur J Appl Physiol 125(3)](https://doi.org/10.1007/s00421-024-05631-y) | Laborstudie, n = 31 | Freizeitläufer | Abstract | Nach 90 min locker sinkt das Tempo an der ersten Laktatschwelle um 5–6 %. |
| L22 | **Nixon 2021** – [Steady-state VO2 above MLSS. Eur J Appl Physiol 121(11)](https://doi.org/10.1007/s00421-021-04780-8) | Laborstudie, n = 10 | Gut trainierte Männer | Abstract | Critical Speed und MLSS sind verschiedene Grössen (16,4 gegen 15,2 km/h). |
| L23 | **Casado 2023** – [Lactate-guided threshold interval training. Int J Environ Res Public Health 20(5)](https://doi.org/10.3390/ijerph20053782) | Narrativer Review | Weltklasse | Abstract | Nicht auf Freizeitläufer übertragbar. S2 gibt Volltext an; hier nur Abstract. |
| L24 | **Berryman 2021** – [Concurrent training cessation. Sports 9(1)](https://doi.org/10.3390/sports9010001) | Intervention, n = 8 | Mittelstreckler | Abstract | Randthema Krafttraining. |
| L25 | **Doherty 2020** – [Training determinants of marathon performance. J Sci Med Sport 23(2)](https://doi.org/10.1016/j.jsams.2019.09.013) | Metaregression, 85 Studien, 137 Kohorten | Elite bis Freizeit | Abstract | Umfang, Häufigkeit und längster Lauf hängen mit schnelleren Zeiten zusammen. Seite nicht abrufbar. |
| L26 | **Rosenblat 2025** – [Which TID intervention. Sports Med](https://doi.org/10.1007/s40279-024-02149-3) | Netzwerk-Metaanalyse, 13 Studien, n = 348 | Freizeit bis Leistung | Abstract | Kein Gesamtunterschied polarisiert/pyramidal; Freizeitsportler eher pyramidal. |
| L27 | **Rosenblat 2021** – [Programming interval training. Sports Med](https://doi.org/10.1007/s40279-021-01457-2) | Metaanalyse, 29 Studien | Erwachsene | Abstract | Mehr Dosis nicht zwingend besser. |
| L28 | **Campos 2022** – [TID in middle- and long-distance runners. Int J Sports Med](https://doi.org/10.1055/a-1559-3623) | Review, 20 Studien | Mittel-/Langstreckler | Abstract | Verteilung hängt von der Messmethode ab. |
| L29 | **Meeusen 2013** – [ECSS/ACSM consensus on overtraining. Med Sci Sports Exerc 45(1)](https://doi.org/10.1249/MSS.0b013e318279a10a) | Konsens | Sportler | Abstract | Belastung ohne Erholung kann schaden; Übertraining ist eine Ausschlussdiagnose. |
| L30 | **Seiler & Kjerland 2006** – [Quantifying training intensity distribution. Scand J Med Sci Sports](https://doi.org/10.1111/j.1600-0838.2004.00418.x) | Beobachtung, n = 12 | Junioren Skilanglauf | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Rund 75 % der Einheiten locker; kein Programmvergleich. |
| L31 | **Molina-Garcia 2022 (INTERLIVE)** – [Validity of wearable VO2max. Sports Med 52(7)](https://doi.org/10.1007/s40279-021-01639-y) | Metaanalyse, 14 Studien, n = 403 | Erwachsene | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Grosse individuelle Abweichungen. |
| L32 | **Kaufmann 2023** – [HRV-derived thresholds. Sports Med Open](https://doi.org/10.1186/s40798-023-00607-2) | Review, 27 Studien | Gemischt | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Für die implementierten Regeln nicht genutzt. |
| L33 | **Fredette 2022** – [Association between running injuries and training parameters. J Athl Train 57(7)](https://doi.org/10.4085/1062-6050-0195.21) | Review, 36 Studien, 23 047 Läufer | Novizen bis Wettkampf | Volltext laut früherer Phase; hier nicht zugänglich | Widersprüchliche Zusammenhänge; eine 10-%-Regel ist nicht belegt. Abruf gescheitert. |
| L34 | **Damsted 2018** – [Sudden changes in training load and RRI. Int J Sports Phys Ther 13(6)](https://doi.org/10.26603/ijspt20180931) | Review, 4 Studien | Läufer | Abstract; Volltext nicht zugänglich | Begrenzte Hinweise. Abruf gescheitert. |
| L35 | **Thomas 2016** – [Nutrition and athletic performance](https://doi.org/10.1016/j.jand.2015.12.006) | Positionspapier | Sportler | Abstract | Kein Bezug zu einer Trainingsregel. |
| L36 | **WMS 2020** – [Exercise-associated hyponatremia](https://doi.org/10.1016/j.wem.2019.11.003) | Leitlinie | Ausdauer | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Kein Bezug zu einer Trainingsregel. |
| L37 | **Walsh 2021** – [Sleep and the athlete. Br J Sports Med](https://doi.org/10.1136/bjsports-2020-102025) | Konsens | Sportler | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Schlaf ist kein Eingang der Engine. |
| L38 | **Riegel 1981** – [Athletic records and human endurance. Am Sci](https://pubmed.ncbi.nlm.nih.gov/7235349/) | Modell aus Rekorden | Vor allem Spitzenleistungen | Nur bibliografische Angaben | Original nicht lesbar; Exponent nur über L02 bestätigt. |
| L39 | **Keogh 2019** – [Prediction equations for marathon performance. Int J Sports Physiol Perform 14(9)](https://doi.org/10.1123/ijspp.2019-0360) | Review, 36 Studien, 114 Gleichungen | Gemischt | Abstract | Keine Gleichung ist allgemein die beste. |
| L40 | **Ribeiro 2021** – [Combined training in soccer. Healthcare 9(8)](https://doi.org/10.3390/healthcare9081075) | Review, 8 Studien | Fussballer | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Nur zurückgestellte Punkte. |
| L41 | **Malamud & Smukas 2024/25** – [Concurrent training in team sports](https://doi.org/10.23736/S0022-4707.24.16357-8) | Review | Teamsport | Abstract | Nur zurückgestellte Punkte. |
| L42 | **Faude 2009** – [Lactate threshold concepts. Sports Med 39(6)](https://doi.org/10.2165/00007256-200939060-00003) | Review, 25 Konzepte | Gemischt | Abstract | «Schwelle» ist kein einheitlicher Wert. |
| L43 | **Manresa-Rocamora 2021** – [HRV-guided training. Int J Environ Res Public Health 18(19)](https://doi.org/10.3390/ijerph181910299) | Metaanalyse | Untrainierte bis Trainierte | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Kein klarer Leistungsvorteil. |
| L44 | **Scudamore 2018** – [VDOT training paces. J Strength Cond Res](https://doi.org/10.1519/JSC.0000000000001942) | Studie, n = 20 | 11 Leistungs-, 9 Freizeitläufer | Abstract | Klein. |
| L45 | **Muniz-Pumares 2025** – [TID of marathon runners across performance levels. Sports Med 55(4)](https://doi.org/10.1007/s40279-024-02137-7) | Beobachtung, 119 452 Läufer | Freizeit-Marathonläufer | Suchergebnis | Schnellere laufen deutlich mehr, vor allem mehr locker. |
| L46 | **Gliemann 2015** – [10-20-30 training. Scand J Med Sci Sports](https://doi.org/10.1111/sms.12356) | Intervention | Freizeitläufer | Abstract | Kurze intensive Reize; andere Vorlage als in der App. |
| L47 | **Silva 2017** – [4-week HIIT and 5-km pacing. Braz J Med Biol Res](https://doi.org/10.1590/1414-431X20176335) | RCT | Freizeitläufer | Abstract | Kurzintervention 5 km. |
| L48 | **Denham 2015** – [Sprint interval training and 5 km. J Strength Cond Res](https://doi.org/10.1519/JSC.0000000000000862) | Intervention | Untrainierte/Freizeit | Abstract | Sprintintervalle; in der App nicht vorgesehen. |
| L49 | **García-Pinillos 2017** – [HIIT in recreational endurance runners. J Sport Health Sci](https://doi.org/10.1016/j.jshs.2016.08.010) | Review | Freizeitläufer | Abstract | Intervalle wirken; keine Dosisgrenze. |
| L50 | **Muñoz 2014** – [Polarized training in recreational runners. Int J Sports Physiol Perform](https://doi.org/10.1123/ijspp.2012-0350) | RCT | Freizeitläufer | Abstract | Keine feste Quote ableitbar. |
| L51 | **Esteve-Lanao 2007** – [Impact of TID on performance. J Strength Cond Res 21(3)](https://doi.org/10.1519/R-19725.1) | RCT | Trainierte Läufer | Abstract | Mehr locker statt Schwelle günstig. |
| L52 | **Esteve-Lanao 2026** – [Polarized vs pyramidal TID in recreational marathoners. Int J Sports Sci Coach](https://doi.org/10.1177/17479541261468168) | RCT | Freizeit-Marathonläufer | Abstract | Nur Verlagsabstract gemäss S2. |
| L53 | **Buist 2008** – [No effect of a graded training program (GRONORUN). Am J Sports Med 36(1)](https://doi.org/10.1177/0363546507307505) | RCT, n = 532 | Novizen | Abstract; Volltext nicht zugänglich | 13 Wochen nach 10-%-Regel gegen 8 Wochen Standard: 20,8 % gegen 20,3 % Verletzte. Abruf gescheitert. |
| L54 | **Ramskov 2018** – [Run Clever: volume vs intensity. BMJ Open Sport Exerc Med 4(1)](https://doi.org/10.1136/bmjsem-2017-000333) | RCT, 447 randomisiert | Freizeitläufer | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Kein signifikanter Unterschied Umfang/Intensität (Gleichwertigkeit nicht belegt). |
| L55 | **Zheng 2022** – [Effects of detraining on VO2max. Biomed Res Int](https://doi.org/10.1155/2022/2130993) | Metaanalyse | Sportler | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Stützt L11. |
| L56 | **George 2024** – [Return to running after tibial bone stress injury. Sports Med](https://doi.org/10.1007/s40279-024-02051-y) | Scoping Review | Verletzte | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Klinisch; keine App-Regel. |
| L57 | **Bosquet 2007** – [Effects of tapering on performance. Med Sci Sports Exerc 39(8)](https://doi.org/10.1249/mss.0b013e31806010e0) | Metaanalyse, 27 Studien | Trainierte | Abstract | 2 Wochen, Umfang −41–60 %, Intensität halten. |
| L58 | **Bok 2022** – [Talk test, feeling scale and RPE. Sports Med](https://doi.org/10.1007/s40279-022-01690-3) | Kritischer Review | Gemischt | Abstract | Gefühlssteuerung brauchbar, ungenau. |
| L59 | **Foster 2001** – [A new approach to monitoring exercise training. J Strength Cond Res 15(1)](https://pubmed.ncbi.nlm.nih.gov/11708692/) | Methodenvergleich | Sportler | Abstract | Session-RPE als Belastungsmass. |
| L60 | **Llanos-Lagos 2024** – [Strength training for distance runners. Sports Med](https://doi.org/10.1007/s40279-024-02018-z) | Metaanalyse | Läufer | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Krafttraining ist kein Teil der Engine. |
| L61 | **Silva 2018** – [Soccer match-related fatigue. Sports Med](https://pubmed.ncbi.nlm.nih.gov/29098658/) | Metaanalyse | Fussballer | Abstract | Nur zurückgestellte Punkte. |
| L62 | **Goulart 2022** – [Recovery after female soccer matches. Sports Med Open 8:72](https://doi.org/10.1186/s40798-022-00466-3) | Metaanalyse | Fussballerinnen | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Nur zurückgestellte Punkte. |
| L63 | **Randers 2024** – [Small-sided street football. Eur J Appl Physiol](https://doi.org/10.1007/s00421-023-05308-y) | Intervention | Junge Männer | Abstract | Nur zurückgestellte Punkte. |
| L64 | **Cross 2023** – [Concurrent training 48 vs 72 h after match play. Med Sci Sports Exerc](https://doi.org/10.1249/MSS.0000000000003044) | Wiederholte Messung | Spieler | Abstract | Nur zurückgestellte Punkte. |
| L65 | **ACSM/EIM 2019** – [Preparticipation screening guidelines](https://www.exerciseismedicine.org/assets/page_documents/EIM%20exercise%20preparticipation%20screening.pdf) | Leitlinie | Erwachsene | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Symptome, bekannte Krankheit, Aktivitätsstand und Zielintensität entscheiden über ärztliche Abklärung. |
| L66 | **Riebe 2015** – [Updating ACSM's recommendations for exercise preparticipation health screening. Med Sci Sports Exerc 47(11)](https://doi.org/10.1249/MSS.0000000000000664) | Konsens | Erwachsene | Suchergebnis; Volltext nicht zugänglich | Grundlage von L65. Symptomliste nicht gelesen. |
| L67 | **AHA** – [Heart attack and stroke symptoms](https://www.heart.org/en/about-us/heart-attack-and-stroke-symptoms) | Fachgesellschaft | Allgemeinheit | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Warnzeichen; keine Laufstudie. |
| L68 | **Schwellnus 2022 (IOC)** – Schwellnus M, Adami PE, Bougault V, Budgett R, Clemm HH, Derman W, et al. International Olympic Committee (IOC) consensus statement on acute respiratory illness in athletes part 1: acute respiratory infections. Br J Sports Med 2022;56(19):1066–1088. DOI [10.1136/bjsports-2022-105759](https://doi.org/10.1136/bjsports-2022-105759); öffentliches PDF: <https://bjsm.bmj.com/content/bjsports/56/19/1066.full.pdf> (Startseite 1066 aus der PDF-Adresse; Seitenende nicht am Original geprüft) | Konsens | Sportler | Suchergebnis; Volltext nicht zugänglich | Enthält Empfehlungen zur Rückkehr nach Infekt. Inhalt nicht gelesen; keine konkreten Fristen übernommen. |
| L69 | **Soligard 2016 (IOC)** – [How much is too much? Load and injury. Br J Sports Med 50(17)](https://bjsm.bmj.com/content/50/17/1030) | Konsens | Sportler | Volltext nur laut früherer Phase, hier nicht nachgeprüft | Verletzungen haben viele Ursachen; Belastung gesamthaft betrachten. |
| L70 | **Vesterinen 2016** – [Individual endurance training prescription with HRV. Med Sci Sports Exerc](https://pubmed.ncbi.nlm.nih.gov/26909534/) | RCT, n = 40 | Freizeitsportler | Abstract | Individuelle Steuerung nach Erholung. |
| L71 | **Hottenrott 2016** – [Run/walk strategy in marathon. J Sci Med Sport 19(1)](https://doi.org/10.1016/j.jsams.2014.11.010) | Studie | Nicht-Elite | Abstract | Gehpausen im Marathon; kein Beleg für Anfängerpläne. |
| L72 | **Nielsen 2014 (Progression)** – [Excessive progression in weekly running distance. J Orthop Sports Phys Ther 44(10)](https://doi.org/10.2519/jospt.2014.5164) | Prospektive Kohorte, 874 Personen | Novizen | Abstract | > 30 % gegen < 10 % in zwei Wochen: HR 1,59 (0,96–2,66), n. s. |
| L73 | **Damsted 2019** – [Changes in weekly running distance before a half marathon. J Orthop Sports Phys Ther 49(4)](https://doi.org/10.2519/jospt.2019.8541) | Prospektive Kohorte, n = 261 | Freizeitläufer | Abstract | Steigerung um 20–60 % gegen < 20 %: mehr Verletzungen bis Tag 21. |
| L74 | **Tanda 2011** – [Prediction of marathon performance from training indices. J Hum Sport Exerc 6(3)](https://doi.org/10.4100/jhse.2011.63.05) | Modell | Freizeitläufer | Abstract | Nicht implementiert. |
| L75 | **Casado 2022** – [Training periodization in highly trained runners. Int J Sports Physiol Perform 17(6)](https://doi.org/10.1123/ijspp.2021-0435) | Review | Leistungsläufer | Abstract | Traditionelle Phasen verbreitet. |
| L76 | **Houmard 1992** – [Short-term training cessation in distance runners. Int J Sports Med](https://pubmed.ncbi.nlm.nih.gov/1487339/) | Studie, n = 12 | Trainierte Läufer | Suchergebnis | 14 Tage Pause: VO2max ≈ −4 %, Zeit bis Erschöpfung ≈ −9 % (auch in L11 zitiert). |
| L77 | **Mujika & Padilla 2000** – [Detraining part I. Sports Med 30(2)](https://pubmed.ncbi.nlm.nih.gov/10966148/) | Review | Trainierte | Suchergebnis | Stützt L11. |
| L78 | **Nielsen 2012** – [Training errors and running related injuries. Int J Sports Phys Ther 7(1)](https://pubmed.ncbi.nlm.nih.gov/22389869/) | Review | Läufer | Suchergebnis; Volltext nicht zugänglich | Abruf gescheitert. |

### 2.3 Trainingspraxis (kein Wirksamkeitsnachweis)

| Nr. | Quelle | Design | Population | Prüfstand | Kernaussage und Grenzen |
|---|---|---|---|---|---|
| P01 | **Daniels** – [Daniels' Running Formula, 4. Aufl.](https://us.humankinetics.com/products/daniels-running-formula-4th-edition) | Lehrbuch | Trainingspraxis | Sekundärquelle (Trainingspraxis) | Tempi aus Leistung ableiten; keine Tabellen übernommen. |
| P02 | **Higdon** – [Novice 1 Marathon](https://www.halhigdon.com/training-programs/marathon-training/novice-1-marathon/) | Plan | Anfänger | Sekundärquelle (Trainingspraxis) | Praxisbeispiel. |
| P03 | **Pfitzinger & Douglas** – [Advanced Marathoning, 4. Aufl.](https://us.humankinetics.com/products/advanced-marathoning-4th-edition) | Lehrbuch | Ambitionierte | Sekundärquelle (Trainingspraxis) | Praxisbeispiel. |
| P04 | **Fitzgerald** – [80/20 Running](https://penguinrandomhousehighereducation.com/book/?isbn=9780451470881) | Buch | Freizeit | Sekundärquelle (Trainingspraxis) | Quote nicht erzwungen. |
| P05 | **Canova** – [Marathon-Vortrag (Transkript)](https://runningwritings.com/2023/07/renato-canova-marathon-training-lecture.html) | Vortrag | Elite | Sekundärquelle (Trainingspraxis) | Nicht übertragen. |
| P06 | **NYRR** – [Conservative marathon plan](https://www.nyrr.org/train) | Plan | Freizeit | Sekundärquelle (Trainingspraxis) | Praxisbeispiel. |
| P07 | **BAA** – [Boston Marathon training](https://www.baa.org/races/boston-marathon/info-for-athletes/boston-marathon-training/) | Plan | Freizeit | Sekundärquelle (Trainingspraxis) | Praxisbeispiel. |
| P08 | **V.O2** – [Training definitions](https://vdoto2.com/learn-more/training-definitions) | Webseite | Praxis | Sekundärquelle (Trainingspraxis) | Begriffe. |

## 3. Regelbewertung

Die Regeln der Pakete 2 bis 4 sind implementiert, aber gesperrt. Sie wirken heute in keinem Plan.

### A. Datenbasis und Leistungsbewertung

| Nr. | Regel | Klasse | Quellen | Übertragbarkeit | Bewertung |
|---|---|---|---|---|---|
| A1 | Beobachtungsfenster: vier volle Kalenderwochen, Median der Wochenminuten; längster Lauf der letzten 30 Tage (`observation.ts`) | **C** | L01 | Alle Distanzen. Die 30 Tage stammen aus L01 (erfahrene Läufer), die vier Wochen nicht. | Sinnvoll und robust gegen einzelne Ausreisser. Kein Beleg für genau vier Wochen. |
| A2 | Datenklasse «dokumentiert»: ≥ 4 beobachtete Wochen, davon ≥ 3 mit ≥ 2 Läufen (`package1.ts`) | **C** | L06 | Alle Niveaus; für Anfänger vorsichtig. | Keine Studie zur Mindesthistorie. Als Vorsichtsregel angemessen. |
| A3 | Selbstangaben zählen nie als dokumentierte Leistung; sie begründen höchstens eine Stufe, keine Steigerung und keine Zielzeit | **D** | – | Alle. | Produktgrundsatz zur Datenqualität. Plausibel, wissenschaftlich nicht zu «beweisen». |
| A4 | Widerspruch: Selbstangabe > 2 × beobachteter Wochenmedian | **C** | – | Alle. | Grobe Plausibilitätsprüfung. Wert frei gewählt. |
| A5 | Fehlende Daten: 6 min/km zur Umrechnung, 75 min/Woche als Vorgabe auf Stufe I | **C** | – | Für langsame Anfänger ergibt 6 min/km weniger Minuten, als sie wirklich laufen. | Wirkt vorsichtig. 75 min ohne jede Historie bleibt eine Annahme; Gehen-Laufen mildert sie. |
| A6 | Leistungen höchstens 56 Tage alt | **C** | L11, L76 | Trainierte; Anfänger ungeprüft. | Formverlust nach Wochen ist belegt, die Grenze von acht Wochen nicht. |
| A7 | Leistung gilt als dokumentiert, wenn ein Lauf desselben Tages passt (Distanz −1…+4 %, Zeit ± 3 %); Widerspruch ab 3 %/5 % innerhalb von 21 Tagen (Paket 4) | **C** | – | Alle. | Technische Toleranz für GPS-Fehler. Unkritisch. |
| A8 | Zeit für 5 km bis HM: Riegel mit Exponent 1,06, Referenz ≥ 5 km | **A** | L02, L38 | Freizeitläufer direkt. Anfänger kaum vertreten. | Verfahren gestützt; L02 nutzt 1,07. Unterschied 5 km → HM nur 1,5 %, 10 km → HM 0,7 %. |
| A9 | Marathonzeit: Vickers-Modell 1 mit HM und dokumentierten Wochenkilometern, auf 5 min gerundet, mit Unsicherheitshinweis | **A** | L02, L39, L08 | Freizeit-Marathonläufer direkt. Sehr langsame, ältere und wenig trainierende Läufer schwach vertreten. | Beste verfügbare Grundlage. Rund ein Viertel wird ≥ 10 min zu schnell geschätzt: Hinweis zwingend, nie eine Zusage. |
| A10 | Zielzeit «plausibel» bis 5 % schneller als die Schätzung, sonst «ambitioniert»; ohne Einfluss auf den Plan | **C** | L02 | 5 km bis M. | Grenze frei gewählt, aber in der Grössenordnung des Modellfehlers. Nur Anzeige. |
| A11 | Zielcheck HM: 90 min langer Lauf und 150 min/Woche | **C** | L03 | Freizeitläufer HM. Bei 6:30/km rund 14 km und 23 km/Woche. | Unter 15 km war der längste Lauf in L03 beim HM ohne Nachteil. Als Mindestbasis vertretbar. |
| A12 | Zielcheck Marathon: 120 min langer Lauf und 210 min/Woche gelten als «ausreichend» | **E** | L03, L07, L25 | Freizeitläufer M. Bei 6:30/km nur rund 18 km und 32 km/Woche. | **Bezeichnung zu optimistisch.** In L03 waren < 25 km und < 40 km/Woche mit deutlich langsameren Zeiten verbunden. Als Mindestbasis brauchbar, nicht als «ausreichend». |

### B. Trainingsbasis und Anfängerentwicklung

| Nr. | Regel | Klasse | Quellen | Übertragbarkeit | Bewertung |
|---|---|---|---|---|---|
| B1 | Einstieg ohne Basis mit Gehen-Laufen (W02/W03), danach lockere Läufe 20–30 min (W04), höchstens drei Läufe auf Stufe I | **C** | L06, L13, L71 | Für Anfänger sinnvoll, nicht als Protokoll geprüft. | Guter, vorsichtiger Einstieg. |
| B2 | Stufe E ab 75 min/Woche und 35 min längstem Lauf bei regelmässigem Laufen; Stufe X ab 12 Wochen und 90 min | **C** | – | Alle Distanzen. | Interne Einteilung ohne Literaturwert. Folgen hängen an den Grenzen dahinter, die vorsichtig sind. |
| B3 | Erste Qualität nur auf Stufe E/X, höchstens 9 min in 7 Tagen, frühestens nach positivem Check-in | **C** | L54, L49 | Freizeitläufer. Selbst erklärte Anfänger mit Stufe E ungeprüft. | Kleine Dosis. Für Anfänger mit gerade erreichter Stufe E ist die Vorlaufzeit offen (SW-33). |
| B4 | Anfänger: eine Achse je Schritt nach zwei vertragenen Wochen; lockere Läufe 20 → 25 → 30 min | **C** | L10, L53 | Anfänger indirekt. | Vernünftig. Ein langsamerer Aufbau hat in L53 die Verletzungsrate nicht gesenkt: Vorsicht ist kein Schutzversprechen. |
| B5 | Zusätzlicher Lauf nur nach zwei vollständigen, bewerteten und vertragenen Wochen; Einheiten ≥ 20 min; Umfang wird umverteilt (`frequencyEvidence`) | **C** | L33 | Anfänger und Freizeitläufer. | Studien zur Häufigkeit widersprüchlich. Die Regel verlangt echte Evidenz und passt zur Produktphilosophie. |
| B6 | Mindestens 1–2 kurze Einheiten bleiben vor Kürzung der Häufigkeit; Startdosis folgt der dokumentierten Last | **C** | – | Anfänger. | Behebt den früheren Befund «1 × 25 min». Fachlich plausibel. |
| B7 | Ausnahme Stufe I bis Basis × 1,15 (SW-P2-08), eigene Sperre | **C** | L72, L73 | Anfänger indirekt. | Durch Paket 3 kaum noch nötig. Nicht öffnen. |
| B8 | Aufbauplan statt Rennplan, wenn die Basis für HM/M fehlt; keine wettkampfspezifischen Einheiten | **D** | L03 | HM und M. | Ehrliche Produktentscheidung. Schwelle siehe A11/A12, Wortlaut MED-19. |
| B9 | Wechsel in den Rennplan nur mit genug Restzeit: 5 km 4, 10 km 5, HM 7, M 9 Wochen vor dem Taper | **C** | L75, L07 | Alle. | Praxisüblich kurz, aber vertretbar, weil vorher eine Basis nachgewiesen sein muss. |
| B10 | Wiederaufbau bei kleinem Umfang: gleiche Grenzen wie beim Aufbau, keine Beschleunigung, keine Einheiten < 20 min | **C** | L11 | Alle. | Vorsichtig und langsam. Schneller Wiederaufbau ist nicht belegt. |

### C. Adaptive Progression

| Nr. | Regel | Klasse | Quellen | Übertragbarkeit | Bewertung |
|---|---|---|---|---|---|
| C1 | Wochenobergrenze Basis × 1,05 (B-5) | **C** | L01, L53, L72, L10 | Freizeitläufer indirekt. | Sehr vorsichtig. L01 fand keinen Zusammenhang zwischen Wochenvergleich und Verletzung: kein Sicherheitsnachweis, aber auch kein Risiko. |
| C2 | Variante max(× 1,05; + 5 min) (MED-P3-1), gesperrt | **C** | L72, L73, L53 | Kleine Umfänge; 70 → 75 min = + 7 %. | Bleibt klar unter den Bereichen mit Risikohinweisen (≥ 20–30 %). Vertretbarer erster Lockerungsschritt. |
| C3 | Basisprüfung alle vier vollen Wochen; Anhebung höchstens + 10 %, nur auf dokumentierte Last | **C** | L10, L01 | Freizeitläufer. | Folgt der Praxis des Läufers. Sinnvoll. |
| C4 | Einzellauf > 1,10 × längster Lauf der letzten 30 Tage ist ein Warnsignal | **B** | L01 | Erfahrene Läufer direkt, Anfänger indirekt. | Bester Beleg im Progressionsteil. ≤ 10 % ist nicht als sicher belegt; Text darf das nicht behaupten. |
| C5 | Persönlicher Deckel langer Lauf: 1,10 × Distanz **und** 1,10 × Dauer | **B** | L01 | Distanz gestützt; Dauer ist ein Analogieschluss. | Beibehalten. Bei kleinen Umfängen bremst er stark. |
| C6 | Variante ohne Distanzdeckel: max(× 1,1; + 5 min) (MED-P3-2), gesperrt | **E** | L01 | Vor allem Anfänger mit langem Lauf < 50 min. | **Nicht durch die beste Quelle gedeckt:** (1) *Beobachtung:* L01 fand für **Distanzsprünge** eines Einzellaufs von > 10–30 % gegenüber dem längsten Lauf der letzten 30 Tage ein erhöhtes Verletzungsrisiko (HRR 1,64; erfahrene Läufer). (2) *Rechnung:* 30 → 35 min ist eine Steigerung der **Laufdauer** um 16,7 %. L01 hat keine Dauer untersucht; ein konkretes Hazard Ratio für diese zeitbasierte Steigerung lässt sich daraus **nicht** ableiten. Die Studie zeigt weder, dass sie gefährlich ist, noch dass sie sicher ist. (3) *Produktentscheid:* Wegen dieser Unsicherheit bleibt MED-P3-2 konservativ gesperrt. |
| C7 | Toleranz für geplante Läufe bis + 10 % gegen Budget- **und** Sprungsignal (MED-P3-3), gesperrt | **E** | L01 | Alle. | **Sprungteil problematisch:** *Theoretisches Szenario der implementierten Regeln:* geplanter Schritt + 10 % und tolerierte Ausführung nochmals + 10 % ergibt rechnerisch 1,10 × 1,10 = 1,21. Die 21 % sind **kein** separat untersuchter oder wissenschaftlich validierter Risikogrenzwert; sie zeigen nur, dass das Sprungsignal (C4, L01: Distanz > 10 %) in diesem Fall übergangen würde. Der Budgetteil allein wäre unkritisch. MED-P3-3 bleibt gesperrt. |
| C8 | Absolute Deckel langer Lauf, z. B. Marathon E 150 min/26 km, X 180 min/32 km; HM E 120 min/19 km | **C** | L03, L07, L21 | M: ab 6:00/km liegt Stufe E unter 25 km. | Schützt vor sehr langen Läufen. Langsame Marathonläufer erreichen die in L03 günstigen Distanzen nicht: Zielkonflikt offen ansprechen. |
| C9 | Langer Lauf + 5 min nach zwei vertragenen Läufen bzw. Wochen; ohne SW-P3-10 höchstens 10 % | **C** | L01, L10 | Alle. | Kleiner Schritt, immer unter C5. |
| C10 | Anteil langer Lauf: I 50 %, E/X 45 %; bis 45 min höchstens + 5 Prozentpunkte; zwei Läufe: lang ≤ 1,5 × locker | **C** | – | Alle. | Kein Beleg für eine Prozentgrenze. Als Schutz gegen «alles in einem Lauf» sinnvoll. |
| C11 | Normale Woche: ≥ 80 % der Minuten, höchstens eine Einheit ausgelassen, keine negativen Signale | **C** | L15 | Alle. | Setzt die Produktphilosophie um. Wert frei gewählt. |
| C12 | Senkung erst bei Median der Wochenerfüllung < 80 %, höchstens − 20 % je Prüfung; Plan folgt der kleineren aus Langzeit- und aktueller Last | **C** | – | Alle. | Verhindert die Abwärtsspirale. Sinnvoll. |
| C13 | Rücknahme des letzten Schritts nach zwei negativen Wochen von drei | **C** | L15, L10 | Alle. | Grundsatz «Reduktion nach Rückmeldung» indirekt gestützt, Zählregel nicht. |
| C14 | Achsenfolge: I Häufigkeit → lang → Umfang; E/X lang → Umfang → Häufigkeit; Hinweis bei Stillstand nach drei Prüfungen | **D** | – | Alle. | Produktlogik. |
| C15 | Ausgelassene Einheiten werden nicht nachgeholt | **C** | L29 | Alle. | Übliche Trainerpraxis, geringes Risiko. |
| C16 | 14 Tage Abstand zwischen Belastungsschritt und schnellerem Tempo; jede Evidenz zählt einmal | **C** | L54 | Alle. | Vorsichtige Trennung der Reize, kein Beleg für 14 Tage. |
| C17 | Stufenabstieg nur bei Rückgang oder nach Unterbrechung; langer Lauf in 1-min-Schritten | **D** | – | Alle. | Produkt- und Bedienlogik. |
| C18 | Rollierende 7-Tage-Summe am Planstart kann die Basis × 1,05 überschreiten (bis 1,23 in der Simulation) | **C** | L01 | Alle. | L01 fand keinen Zusammenhang für Wochenvergleiche. Kein Handlungsbedarf. |

### D. Intensität

| Nr. | Regel | Klasse | Quellen | Übertragbarkeit | Bewertung |
|---|---|---|---|---|---|
| D1 | Tempobereiche als Faktoren auf das 60-Minuten-Tempo: locker 1,12–1,32; lang 1,14–1,34; Erholung 1,25–1,45; Tempo 1,02–1,06; Schwelle 1,00–1,04; Intervall 0,97–1,01 × 5-km-Tempo | **C** | L42, L22, L44, P01 | Freizeitläufer indirekt; Anfänger ohne Leistung erhalten kein Tempo. | Breite Bereiche, praxisüblich. Keine Messung von Schwelle oder VO2max; so muss es im Text stehen. |
| D2 | Lockere Läufe nach Gefühl (RPE 2–3); beobachtetes Tempo ± 4 % engt den Bereich ein | **B** | L58, L59, L15 | Alle Niveaus. | Steuerung nach Gefühl ist gestützt, ± 4 % nicht. |
| D3 | Erholungslauf 20–25 min, sehr locker | **C** | L18 | Stufe E/X. | Unbedenklich. Nicht behaupten, er beschleunige die Erholung (laut L18 nicht belegt). |
| D4 | Überwiegend lockeres Training; Simulation 92–100 % locker | **B** | L12, L17, L26, L45, L07 | Freizeitläufer 5 km bis M gut. | Grundrichtung gestützt. Sehr lockere Verteilung ist vorsichtig; mehr Tempo wäre möglich, ist aber nicht nötig. |
| D5 | Höchstens eine Qualitätseinheit in 7 Tagen; Hauptarbeit E ≤ 20 min, X ≤ 30 min; zweite Einheit für X gesperrt | **C** | L27, L49, L54 | Freizeitläufer. | Nutzen von Intervallen gestützt, Grenzen nicht. Vorsichtig. |
| D6 | Schwelle und Intervalle (W12–W17) wachsen nach zwei vertragenen Ausführungen um eine Variante | **C** | L27 | E/X. | Kleine Schritte. Angemessen. |
| D7 | Wettkampftempo aus benachbarter Distanz mit Abschlag 2 %, HM → M 5 %; Band ± 2,5 % | **C** | L02, L08 | M: Bei 20 km/Woche rund 5–7 % schneller als die Zeitschätzung nach A9, bei 40 km/Woche 1–3 %. | Für wenig trainierende Marathonläufer eher zu schnell. Betrifft nur kurze Abschnitte; Hinweis aufnehmen. |
| D8 | Wettkampfspezifisch: W18 4 × 2, W19 3 × 4, W20 2 × 8, W21 2 × 10 min; höchstens 15 % der Woche; E/X mit ≥ 2 vertragenen Einheiten | **C** | L52, L75 | Freizeitläufer indirekt. | Kleine Dosis, gut abgesichert. |
| D9 | Schnelleres Tempo höchstens 3 % (dokumentiert) oder 2 % (Selbstangabe) je Schritt, Abstand ≥ 21 Tage | **C** | – | Alle. | Reine Vorsicht. Plausibel. |
| D10 | Tagesform: Unterschiede < 1,5 %/3 % ändern nichts; langsamer erst nach zwei schwächeren Leistungen | **C** | L02 | Alle. | Passt zur Produktphilosophie. |
| D11 | Harte Tage nie direkt nebeneinander | **C** | L29 | Alle. | Übliche Praxis, geringe Kosten. |
| D12 | Selbst angegebene Leistung: Tempo 1 % langsamer | **C** | – | Alle. | Symbolischer Abschlag ohne Beleg. Unkritisch. |

### E. Erholung und Wettkampfvorbereitung

| Nr. | Regel | Klasse | Quellen | Übertragbarkeit | Bewertung |
|---|---|---|---|---|---|
| E1 | Entlastungswoche nach jeder vierten Belastungswoche, − 20 % | **C** | L10, L14, L16 | Läufer: keine Vergleichsstudie gefunden. | Verbreitete Praxis. Bei wenigen Läufen pro Woche laut L10 vielleicht verzichtbar; schadet nicht. |
| E2 | Taper vor dem Rennen: Umfang senken, Intensität nicht erhöhen | **A** | L05, L04, L57 | Trainierte direkt; Freizeit-Marathon beobachtend; Anfänger offen. | Grundsatz gut gestützt. |
| E3 | Taper-Werte: 5 km 7 Tage −30 %, 10 km 7 Tage −35 %, HM 10 Tage −40 %, M 17 Tage −27,5 % dann −50 % | **B** | L05, L04, L07 | 5 km/10 km bis 40-km-Zeitfahren trainiert; HM/M nur beobachtend. | Innerhalb wirksamer Bereiche. Marathon zwischen zwei und drei Wochen: geschätzter Unterschied rund 0,5 min. Kein Änderungsbedarf. |
| E4 | Kurzer Taper kann bei Montagsrennen oder nur einem Lauf eine einzelne Qualitätseinheit enthalten (bis 24 % der Woche) | **C** | – | Selten. | Akzeptable Produktgrenze. |
| E5 | Unterbrechung: ab 7 Tagen Prüfung, ab 14 Tagen Neuaufbau ohne alte Qualität und ohne alte Tempi | **B** | L11, L55, L76 | Trainierte direkt; Anfänger offen. | Formverlust um 14 Tage belegt; kein Rückkehrprotokoll belegt. |
| E6 | Trainingsphasen Basis/Aufbau/spezifisch, z. B. M 5–6–5 Wochen | **C** | L19, L75 | Trainierte. | Übliche Struktur; keine Überlegenheit belegt. |
| E7 | Kurzer Check-in nach Gefühl; positiv höchstens 24 h gültig; negative Angaben verfallen nicht | **B** | L15 | Sportler; Laien indirekt. | Subjektive Angaben sind geeignet, die Fristen sind Vorsicht. |
| E8 | Negative Signale: RPE ≥ 7 bei locker, RPE ≥ 9, Müdigkeit oder Schmerz → keine Steigerung, nächste fordernde Einheit locker (Vorschlag) | **C** | L15, L59 | Alle. | Richtung gestützt, Schwellen nicht. Schmerz «beeinträchtigt» löst keine Pause aus (MED-16). |
| E9 | Beschwerden: «beeinträchtigt das Laufen» → Pause; «leicht» → nur locker | **C** | L13 | Alle. | Ob bei leichten Beschwerden gelaufen werden darf, ist eine medizinische Frage (MED-04). |
| E10 | Notfall-Stopp: eine gemeinsame Frage zu Brustschmerz, Atemnot, Schwindel, Ohnmacht | **E** | L65, L66, L67 | Alle, besonders inaktive und ältere Personen. | **Unvollständig:** Herzrasen fehlt, der Zusammenhang mit Belastung wird nicht erfragt, keine Notrufnummer. |
| E11 | Infekt oder Fieber wird nicht abgefragt | **E** | L68 | Alle. | **Lücke:** Wer Fieber hat, aber sonst «normal» antwortet, erhält weiterhin fordernde Einheiten. |
| E12 | Rückkehr nach Stopp: Der Zustand endet mit dem nächsten Check-in ohne Warnzeichen | **E** | L65, L66 | Alle. | **Zu einfach:** Nach Brustschmerz genügt ein Häkchen weniger. Es fehlt mindestens ein Hinweis auf ärztliche Abklärung. |
| E13 | Kein allgemeiner Gesundheitshinweis beim Start; frühere Verletzung, Alter und Vorerkrankung werden nicht berücksichtigt | **C** | L03, L09, L65 | Anfänger, Wiedereinsteiger, Marathon. | Frühere Verletzung ist in L03 der stärkste Risikohinweis. Kurzer Hinweis genügt voraussichtlich; Entscheid MED-14. |

## 4. Übertragbarkeit

| Gruppe | Wie gut passt die Evidenz? |
|---|---|
| Freizeitläufer | Am besten. L02, L03, L04, L08 und L12 untersuchen genau diese Gruppe, meist beobachtend. |
| Anfänger | Schwach bei Dosis und Tempo. Gut belegt ist nur das höhere Verletzungsrisiko pro Stunde (L06) und die lange Erholung nach Verletzungen (L13). |
| 5 km und 10 km | Kurze Interventionen zu Intervallen; Prognose gut. Schwellen für den langen Lauf ohne direkte Evidenz. |
| Halbmarathon | Eine gute Kohorte (L03). Taper nur aus anderen Distanzen übertragen. |
| Marathon | Viele Beobachtungsdaten, kaum kontrollierte Studien bei Freizeitläufern. |
| Langsame Marathonläufer (> 4:30 h) | Unsicher. Sie halten einen kleineren Anteil ihres Schwellentempos (L08); Zeitgrenzen ergeben kurze Distanzen (C8). |
| Frauen, Ältere, Vorerkrankte | In den Belastungs- und Taperstudien untervertreten. |

## 5. Fachlich relevante Probleme

| Rang | Regel | Problem | Wirkt heute in der Basis-Engine? | Vorschlag |
|---|---|---|---|---|
| 1 | E11 | Infekt und Fieber werden nicht erfragt | ja | vor dem Pilot durch ärztliche Fachperson klären |
| 2 | E10 | Warnzeichen unvollständig, keine Notrufnummer | ja | vor dem Pilot klären |
| 3 | E12 | Rückkehr nach Warnzeichen ohne Hinweis auf Abklärung | ja | vor dem Pilot klären |
| 4 | C6 | Langer Lauf darf bei kurzen Läufen um mehr als 10 % wachsen (30 → 35 min = + 16,7 % Dauer; L01 untersuchte nur Distanz, kein HR für Dauer ableitbar) | nein, gesperrt | konservativ gesperrt lassen |
| 5 | C7 | Sprungsignal würde im theoretischen Szenario der Regeln bis rund 1,21 × längster Lauf übergangen (bei kurzen Läufen mehr); kein validierter Grenzwert | nein, gesperrt | nicht in dieser Form freigeben |
| 6 | A12 | Marathonbasis von 120/210 min heisst «ausreichend» | nein, Paket 1 ist gesperrt | Wortlaut auf «Mindestbasis» ändern |

**Beobachten, aber nicht ändern:** langsamer Aufbau von Anfängern unter dem Distanzschutz (in der Simulation Stufe E erst
nach rund acht Monaten), Zeitdeckel für langsame Marathonläufer (C8), Abschlag HM → M bei wenig Training (D7), kein
Programm für die Rückkehr nach Verletzungen (E13). Kein Punkt davon rechtfertigt vor dem Pilot eine Regeländerung.

## 6. Was die Evidenz nicht hergibt

- Keine gefundene Studie prüft an Läufern, ob jede vierte Woche mit −20 % besser ist als ein anderer Rhythmus.
- Keine gefundene Studie vergleicht für Anfänger direkt zwei mit drei Läufen pro Woche bei gleichem Umfang.
- Keine Grenze (10 %, 5 min, 1,05) macht Training nachweislich verletzungsfrei. Coach Peki darf das nie behaupten.
- Kein Protokoll für die Rückkehr nach einer Trainingspause ist als bestes belegt.
