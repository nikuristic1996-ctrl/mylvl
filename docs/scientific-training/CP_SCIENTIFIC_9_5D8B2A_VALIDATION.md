# Coach Peki – Scientific Engine 2.1.0, Phase 9.5d.8b.2a: reproduzierbare Validierung und technische Vorbereitung

Stand: 21.12.2026 · Status: **Entwurf (Draft-PR #75), nicht aktiviert** · Engine-Version bleibt `2.0.0`

Keine neuen Trainingsparameter, keine Migration, keine Produktionsänderung, keine Pilotaktivierung.

## 1. Vergleichsmatrix (P2-Befund aus 9.5d.8b.1, korrigiert nach Codex-Review)

| Punkt | Umsetzung |
|---|---|
| Umfang | 4 Ziele × 7 Zusatzbelastungs-Varianten × 3 Trainingsbasen × 3 Check-ins = 252 Kombinationen. Je Kombination: ein Plan, eine Anpassung und ein Legacy-Upgrade. Das Upgrade ist entweder eine Vorschau oder eine erfasste Ablehnung der Legacy-Engine |
| Trainingsbasen | gültige Profilangaben, damit die Stufen I, E und X vorkommen; die starke Basis hat für 5 und 10 km bewusst keine Konstanzangabe (RC-08-Pfad) |
| Legacy-Pläne (korrigiert) | Der Legacy-Plan hat jetzt **dieselbe Distanz** wie das Matrixziel (5 km, 10 km, HM, Marathon). Das Eventdatum ist dasselbe wie im Scientific-Profil (10/12/16/20 Wochen). Lauftage, Fussball-, Match- und andere Sporttage kommen aus der Variante, Erfahrung und Konstanzangabe aus der Basis. Wochenumfang und längster Lauf stammen aus der letzten Woche der Basis. Vorher entstand für alle Ziele derselbe Halbmarathonplan |
| Eingaben | synthetisch und fest in `tests/support/runningCoreMatrix.mjs`; Kalender fest (`2026-06-10T08:00Z`); alle IDs, Zeitstempel und Request-IDs explizit |
| Anpassungen | vier rotierende Szenarien: gleicher Tag; 8 Tage später mit vertragenen Einheiten; 8 Tage später mit negativem Feedback; müder Check-in mit zusätzlichem Termin. Abgedeckt sind `noChange`, `proposals` und `overlayOnly` |
| Vergleich | SHA-256 der **vollständigen** Ausgabe (`JSON.stringify`, keine Normalisierung) gegen die Base `435549157ad870156b0f7c3f198b4849ffbbbdc7`. Beim Upgrade gehören der erzeugte Legacy-Plan **und** die Vorschau zur verglichenen Ausgabe |
| Golden-Datei | `--write` arbeitet nur mit einem Checkout, dessen HEAD die Base ist und der keine lokalen Änderungen hat; sonst bricht das Werkzeug ab (geprüft). Die Datei hält das fest (`generatedFrom`) und ist reproduzierbar: ein zweites Erzeugen unter anderer Zeitzone ergibt dieselben Bytes |
| Eindeutigkeit | Je Fall wird ein Hash der Matrix-Eingabe gespeichert. Der Test verlangt eindeutige Eingaben je Fallart und dieselben Eingaben wie bei der Erzeugung der Golden-Datei. Er prüft, dass die Fall-ID zur Eingabe passt, und je Ziel die Legacy-Distanz im Plan und in der Vorschau |
| Abweichungen | nur über `tests/fixtures/peki-running-core-matrix.deviations.json`. Jede Abweichung ist **durch eine Gegenprobe zugeordnet**: Sie wird nur erfasst, wenn die Ausgabe des Heads byte-identisch mit der Ausgabe von «Base + nur diese Korrektur» ist. Andernfalls bricht das Werkzeug ab, ohne etwas zu schreiben |
| Belastung | Für jeden Fall werden Gesamtumfang, Spitzenwoche, längster Long Run, Qualitätseinheiten und -minuten, maximale RPE, Belastungsklassen, Pace-Basis und Sicherheitszustand erfasst. Bei Abweichungen darf keine Zahl steigen und keine neue Belastungsklasse dazukommen; Pace-Basis und Sicherheitszustand müssen gleich bleiben (Test) |
| Determinismus | identischer Datensatz unter `Pacific/Auckland` und `America/Los_Angeles` |
| Integration | `tests/pekiRunningCoreMatrix.test.mjs` (6 Tests) läuft mit `npm test` (CI «checks»); Werkzeug `tests/tools/peki-running-core-matrix.mjs` (`--write`, `--diff`, `--record-deviations`) |

**Fallzahlen:**

| Ziel | Pläne | Anpassungen | Upgrade-Vorschauen | Legacy-Ablehnungen |
|---|---|---|---|---|
| 5 km | 63 | 63 | 54 | 9 |
| 10 km | 63 | 63 | 54 | 9 |
| Halbmarathon | 63 | 63 | 54 | 9 |
| Marathon | 63 | 63 | 54 | 9 |
| **Summe** | **252** | **252** | **216** | **36** |

Die Legacy-Engine lehnt nur die Variante «Fussball an allen Lauftagen» ab («Keep at least two training days clear of
football or other hard sport.»): je Ziel 3 Basen × 3 Check-ins = 9 Fälle. Alle 216 Vorschauen sind erfolgreich. Dass
die Zahlen gleich bleiben wie vorher, ist Zufall: Die Fälle selbst sind jetzt andere.

**Ergebnis gegen die Base:**
- 756 Fälle, davon **665 byte-identisch** und **91 dokumentierte Abweichungen**.
- Head gegen «Base + nur RC-08»: 0 Unterschiede in allen 756 Fällen. Alle Abweichungen kommen also ausschliesslich von RC-08; die übrigen Änderungen seit der Base (8b.1, D20, Anzeige) verändern keine Ausgabe der Matrix.
- «Base + nur D20» gegen Base: 0 Unterschiede. Die Matrix-Legacy-Pläne haben keine Zielzeit und damit kein Legacy-Zieltempo; D20 ist durch eigene Unit-Tests abgedeckt.

| Abweichungen (alle starke Basis, Stufe X → E) | 5 km | 10 km | HM | Marathon | Summe |
|---|---|---|---|---|---|
| Pläne | 21 | 21 | 0 | 0 | 42 |
| Anpassungen mit Revisionsvorschau | 6 | 7 | 0 | 0 | 13 |
| Upgrade-Vorschauen | 18 | 18 | 0 | 0 | 36 |
| **Summe** | 45 | 46 | 0 | 0 | **91** |

**Begründung:** Nur die starke Basis erreicht Stufe X, und nur dort fehlt für 5 und 10 km die Konstanzangabe. Bei HM
und Marathon gibt diese Basis 12 Wochen an und bleibt bei X (Test). Anpassungen ohne Vorschau enthalten keinen Plan und
bleiben identisch. Die früheren 72 Upgrade-Abweichungen entstanden, weil der feste Legacy-HM-Plan für alle Ziele keine
Konstanzangabe hatte. Jetzt übernimmt der Legacy-Plan die Angaben der Basis. Deshalb weichen nur noch die 36 Upgrades
für 5 und 10 km ab.

**Trainingsbelastung Base → Head** (Summe über die abweichenden Fälle; keine einzelne Kennzahl steigt in irgendeinem Fall):

| Kennzahl | Pläne (42) | Anpassungen (13) | Upgrades (36) |
|---|---|---|---|
| Gesamtumfang (s) | 3 228 300 → 3 051 900 (22 tiefer, 20 gleich) | 1 279 230 → 1 199 130 (10 tiefer, 3 gleich) | 3 269 520 → 3 091 020 (24 tiefer, 12 gleich) |
| Spitzenwoche (s) | 311 400 → 291 300 | 125 700 → 116 400 | 315 600 → 294 900 |
| Längster Long Run (s) | 118 800 → 95 700 | 54 000 → 43 500 | 129 600 → 104 400 |
| Qualitätseinheiten / -sekunden | gleich (310 / 96 600) | gleich (129 / 40 560) | gleich (372 / 115 920) |
| Maximale RPE | gleich | gleich | gleich |
| Belastungsklassen «demanding» + «high» | gleich, keine neue Klasse | gleich | gleich |
| Pace-Basis, Sicherheitszustand | unverändert | unverändert | unverändert |

RC-08 erhöht die Trainingsbelastung also in keinem Fall. Kürzer werden Long-Run-Dauer und Umfang (Stufe E statt X);
Intensität und Sicherheitslogik bleiben gleich.

## 2. RC-08 – Trainingshistorie und Datenqualität

**Nachgewiesener Datenfehler:** `assessBasis` setzte eine **fehlende** Selbstangabe zur Konstanz mit 12 Wochen gleich
(`(selfConsistency ?? 12) >= 12`). Drei oder vier beobachtete Wochen mit einem Long Run ≥ 90 min reichten damit für
Stufe X («erfahren»), während dieselbe Person mit der Angabe «8 Wochen» Stufe E erhielt.

**Korrektur:** Ohne Selbstangabe zählen nur die tatsächlich beobachteten konstanten Wochen im W28-Fenster (höchstens 4).
Die bestehende 12-Wochen-Anforderung bleibt unverändert, ebenso alle Schwellen. Wirkung: Stufe X → E, also konservativer.
In der Matrix betrifft das nur die starke Basis ohne Konstanzangabe:

| Art | Fälle | Wirkung |
|---|---|---|
| Pläne 5/10 km | 42 | Stufe X → E; Status unverändert (Long Run und Vorlagen gemäss Stufe E) |
| Anpassungen dieser Pläne mit Revisionsvorschau | 13 | Stufe der Vorschau X → E; Status unverändert. Anpassungen ohne Vorschau enthalten keinen Plan und bleiben identisch |
| Upgrade-Vorschauen 5/10 km (Legacy-Plan ohne Konstanzangabe) | 36 | Stufe X → E; weiterhin erfolgreich |

HM- und Marathonpläne derselben Basis mit der Angabe «12 Wochen» bleiben bei X (Test): Die Selbstangabe wird weiter
berücksichtigt.

**Beispielpläne:** `docs/PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md` wurde neu erzeugt. Drei Beispielprofile ohne
Konstanzangabe gehen von X auf E (`marathon-experienced`, `marathon-football`, `po-marathon-synthetic`; geprüft gegen
einen Checkout der Base). Sichtbar ist das in zwei Beispielen: Vorlage W10 → W09 in den Belastungswochen und beim
erfahrenen Marathonprofil ein kürzerer Long Run (140 → 120 min, Entlastungswoche 110 → 95 min). Das PO-Profil
ändert sich in den gezeigten Wochen nicht.

**Anzeige (neu, `dataQuality.ts`, «Datengrundlage dieses Plans»):** Die vier Wochen werden getrennt ausgewiesen:

| Zustand | Bedeutung |
|---|---|
| beobachtet | Woche mit erfassten Läufen (Anzahl, Minuten) |
| ohne erfasste Läufe | Lücke innerhalb der vorhandenen Aufzeichnung |
| vor Beginn der Aufzeichnung | fehlende historische Daten |
| bestätigte Pause | vom Nutzer bestätigte Pause, keine Datenlücke |

Erfahrung, Konstanzwochen, Wochenumfang und längster Lauf aus dem Profil erscheinen separat als «Deine Angaben (nicht
beobachtet)». Drei beobachtete Wochen werden als «3 von 4 Wochen mit erfassten Läufen» angezeigt, nie als acht.

## 3. D20 – Zielzeit und Leistungsstand

| Befund | Korrektur |
|---|---|
| Ein Scientific-Plan zeigte `racePaceSecondsPerKm` als **«Zieltempo»**, obwohl der Wert aus einer Leistungsreferenz stammt | Bei Scientific-Plänen heisst die Angabe nun «Renntempo aus deinem Ergebnis» und erscheint nur, wenn eine Referenz verwendet wurde. Das «Zieltempo» gibt es nur noch bei Legacy-Plänen (dort tatsächlich aus der Zielzeit) |
| Beim Upgrade blieb das aus der Zielzeit berechnete Legacy-Tempo im 2.x-Plan stehen | `previewScientificUpgrade` übernimmt nur ein Renntempo der Scientific Engine; sonst wird das Feld entfernt. Die Zielzeit selbst bleibt im Profil |
| Zielzeit und Leistungsstand waren nicht getrennt dargestellt | «Ziel und aktueller Leistungsstand»: Die Zielzeit erscheint als Wunsch («gilt nicht als aktueller Leistungsstand»). Referenzen werden mit Distanz, Zeit, Datum, Alter, Quelle «selbst angegeben» und Art angezeigt, dazu der Hinweis, welche das Renntempo bestimmt. Ohne Referenz: «es wird kein Renntempo erfunden» |
| **Codex P2:** Die Oberfläche speichert dieselbe Leistung zweimal (Liste `performanceResults` und Legacy-Felder). Die Anzeige führte beide auf, markierte beide als Renntempo-Grundlage und erzeugte doppelte React-Keys | `storedPerformanceReferences` fasst identische Leistungen zusammen. Identität: kanonische Distanz (wie die Engine, Toleranz 0,01 km), Datum und exakte Zeit. Der Eintrag aus `performanceResults` hat Vorrang (Art und Metadaten bleiben, Herkunft `both`). Unter mehreren modernen Einträgen gewinnt eine konkrete Art gegen «unspecified», sonst der erste. Unterschiedliche Zeiten, Daten oder Distanzen bleiben getrennt. Jede Referenz hat eine stabile, eindeutige `id` (auch React-Key); «verwendet» wird über diese Identität bestimmt, also genau einmal. Nur Anzeige: Pace und Plan unverändert (Test), keine Datenänderung, keine Migration |
| Zielbewertung | gesperrt (`goalAssessment.status = "locked"`, SW-30, SW-31); keine Grenzen für «realistisch / ambitioniert / unrealistisch» |

Weiterhin gilt: Die Zielzeit verändert weder Einheiten noch Pace (Test: identische Pläne mit und ohne Zielzeit).

Regressionstests zur Deduplizierung (`tests/pekiDataQuality.test.mjs`):
- identische moderne und Legacy-Referenz;
- mehrere identische moderne Referenzen;
- nur Legacy;
- gleiche Distanz und gleiches Datum mit anderer Zeit;
- gleiche Distanz und Zeit mit anderem Datum;
- andere Distanzen;
- genau eine verwendete Referenz;
- Erhalt der Art;
- eindeutige IDs.

Dazu ein E2E-Test über den echten Weg: Ein bestehender Legacy-Plan mit Leistungsresultat wird über die Oberfläche durch
einen Scientific-Plan ersetzt, wobei beide Darstellungen gespeichert werden. Geprüft werden Vorschau und gespeicherter
Plan in EN und DE (eine Referenz, ein «verwendet»), und es darf keine React-Key-Warnung auftreten. Mit dem alten Code
schlagen 3 Unit-Tests und der E2E-Test fehl (2 statt 1 Referenz).

Die ausgerollte Edge Function `peki-scientific` v1 enthält die Upgrade-Korrektur erst nach einer separat freizugebenden
Neuverteilung. Die Anzeige-Korrekturen greifen mit dem nächsten Frontend-Deployment.

## 4. Bausteinverträge (`runningFoundations.ts`)

Jeder Baustein enthält:
- betroffene Regel, aktuelles Verhalten und Vorschlag;
- dokumentierte Grundlage;
- Freigaben, PO-Entscheide und Parameter-Slots (alle `null`);
- Invarianten, Akzeptanztests und eine Implementierungsversion (`null`).

Aktiv wird ein Baustein nur, wenn **alle** seine Freigaben dokumentiert und **alle** Parameter gesetzt sind **und** er in
`ENABLED_FOUNDATIONS` mit Version eingetragen ist. Ein Baustein schaltet nie einen anderen frei (Test). Planer,
Anpassung, Revision und Server importieren das Modul nicht.

## 5. Benötigte Fachentscheidungen

| # | Baustein | Betroffene Regel | Aktuell | Vorgeschlagene Verbesserung | Dokumentierte Grundlage | Benötigte Fachentscheidung | Akzeptanztest |
|---|---|---|---|---|---|---|---|
| 1 | `goal_capacity_check` (R1) | Wettkampfbereitschaft (`planner.ts`) | nur Zeitmangel-Hinweis `RACE_PREPARATION_GAP` | Ampel ausreichend / knapp / nicht ausreichend aus erreichbarem Long Run und Wochenumfang vor dem Taper | S4 §6.1, S6 C02, RC-05; PO D2 C | **SW-30:** Mindest-Long-Run und Mindest-Wochenminuten je Ziel, Knapp-Marge | AT8-01, AT8-02 |
| 2 | `build_up_plan` (R2) | Qualitätswahl, Renntag-Text | normaler Wettkampfplan auch bei unzureichender Vorbereitung | Aufbauplan ohne Wettkampftempo, ehrlicher Hinweis, Alternativen | PO D2 C, S6 C02 | **SW-30** Kriterium «nicht ausreichend»; **MED-19** Formulierung des Teilnahmehinweises | AT8-01 |
| 3 | `goal_time_check` (R1/D20) | Zielbewertung (nur Anzeige) | Zielzeit nur angezeigt, Bewertung gesperrt | plausibel / ambitioniert / nicht beurteilbar gegen aktuelle Referenz | PO D20 A, RC-02, S4 §3.3 | **SW-30/SW-31:** Plausibilitätsband | AT8-03, AT8-04 |
| 4 | `long_run_progression` (A1/P1) | Wachstumsachsen (`adapt.ts`) | Long Run +5 min oder Qualität +1 nach Bestätigung; keine Easy-Achse | Easy-Volumen-Achse nach vertragenen Wochen | S4 §5.4, S5 AD-15, RC-01; PO D12 B | **SW-29:** Schritt in Minuten, vertragene Wochen vor einem Schritt | AT8-12, AT8-14 |
| 5 | `weekly_volume_progression` (A1/P2) | Wochenhülle 1,05 | Hülle auf Basis bei Planerstellung | Hülle relativ zur neu berechneten Basis | S4 §5.3, S3 §10, C04; PO D12 B | **SW-29:** Hüllenfaktor der neuen Basis | AT8-13, AT8-14, AT8-19 |
| 6 | `race_specific_quality` (R5) | Qualitätsverteilung (`chooseQuality`) | HM/M vor allem W22 und Steigerungen | zielspezifische Qualität in der spezifischen Phase, Dosisgrenzen unverändert | S4 §5.3, W18–W22, RC-04 | **SW-05/SW-32:** spezifische Einheiten pro Belastungswoche je Ziel | AT8-07 |
| 7 | `pace_from_reference` (R4) | Renntempo-Band (`assessPace`) | nur Referenz gleicher Distanz ≤ 56 Tage | Referenz anderer Distanz mit Abschlag | S4 §3.3, C06, RC-03 | **SW-31:** Sicherheitsabschlag, maximales Referenzalter | AT8-06 |
| 8 | `beginner_plan` (R6) | Einführung, Wochenhülle | sehr leichte Basis: 1 × 25 min pro Woche; Einsteiger mit Stufe E erhalten Intervalle | 2–3 kurze Einheiten, Dauer vor Häufigkeit kürzen; Intervalle erst nach Einführung | S2, S4 W01–W06, RC-06 | **SW-08/SW-33:** Mindesteinheiten pro Woche, Einführungswochen | AT8-08, AT8-09 |
| 9 | `short_history` (R7) | Historienabdeckung | `HISTORY_PARTIAL`; neu Wochenaufschlüsselung, fehlende Angabe ≠ 12 Wochen | Hinweis «kurze Historie», kein Wettkampftempo bis Bestätigung | S2, S6 C02, RC-08 | **SW-34:** Mindestzahl beobachteter Wochen | AT8-10 |
| 10 | `deload_and_taper` (RC-09) | Entlastung, Taper (`config.ts`) | jede 4. Belastungswoche −20 %; Taper 7/7/10/17 Tage | Bestätigung oder freigegebene Werte | S4 §6.2, §6.3 | **SW-10:** Rhythmus, Reduktion; **SW-12:** Taper-Tage je Ziel | AT8-19 |
| 11 | `progression_corridor` (R3/P4) | Korridor-Anzeige | nur «vorläufig» | «wächst nur nach Bestätigung, bis etwa X» | S4 §5.4; PO D16 A | **SW-29:** Horizont, Formulierung | AT8-05 |
| 12 | `basis_rebasing` (A2/P2) | Plan-Check (`adapt.ts`, `revision.ts`) | Basis bleibt fix | Basis aus aktuellem 28-Tage-Median, offene Wochen per Vorschau | S3 §10, C04, RC-01; PO D12 B | **SW-29:** Median-Fenster | AT8-13, AT8-14 |
| 13 | `frequency_adjustment` (A3/P3) | Wachstumsachse Frequenz | mehr Tage verteilen nur das Budget | bestehendes Volumen auf zusätzlichen Tag | S4 §5.4, RC-07 | **SW-29:** vertragene Wochen vor zusätzlichem Tag | AT8-12 |

Die Prüfkataloge (SW-…, MED-…) und Akzeptanztests (AT8-…) stehen im Freigabe-PR #74
(`docs/scientific-training/approvals/`). Ruhend: SW-27, SW-28, MED-18 (Multisport-Modul, Backlog).

## 6. Weiterhin blockiert

Alle 13 Bausteine bleiben `not_approved`, bis die Freigaben aus §5 dokumentiert sind. Danach wird jeder Baustein einzeln
umgesetzt, getestet (Akzeptanztests, Vergleichsmatrix mit dokumentierten Abweichungen) und versioniert (Engine 2.1.x).
