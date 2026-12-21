# Coach Peki – Scientific Engine 2.1.0, Phase 9.5d.8b.2a: reproduzierbare Validierung und technische Vorbereitung

Stand: 21.12.2026 · Status: **Entwurf (Draft-PR #75), nicht aktiviert** · Engine-Version bleibt `2.0.0`

Keine neuen Trainingsparameter, keine Migration, keine Produktionsänderung, keine Pilotaktivierung.

## 1. Vergleichsmatrix (P2-Befund aus 9.5d.8b.1)

| Punkt | Umsetzung |
|---|---|
| Umfang | 4 Ziele × 7 Zusatzbelastungs-Varianten × 3 Trainingsbasen (mit gültigen Profilangaben, sodass die Stufen I, E und X erreicht werden; die starke Basis hat für 5/10 km bewusst keine Konstanzangabe) × 3 Check-ins = **252 Pläne**, **252 Anpassungen**, **216 Upgrade-Vorschauen** (36 Varianten lehnt die Legacy-Engine 1.x ab: weniger als zwei Lauftage ohne Fussball; diese Ablehnungen werden ebenfalls verglichen) |
| Eingaben | synthetisch und fest in `tests/support/runningCoreMatrix.mjs`; Kalender fest (`2026-06-10T08:00Z`); alle IDs, Zeitstempel und Request-IDs explizit |
| Anpassungen | vier rotierende Szenarien, damit der Anpassungspfad wirklich durchlaufen wird: gleicher Tag; 8 Tage später mit vertragenen Einheiten; 8 Tage später mit negativem Feedback; müder Check-in mit zusätzlichem Termin. Ergebnis: `noChange`, `proposals` (51) und `overlayOnly` (10) sind abgedeckt. Das frühere Skript erzeugte nur `noChange` |
| Vergleich | SHA-256 der **vollständigen** Engine-Ausgabe (`JSON.stringify`, keine Normalisierung) gegen die Base `435549157ad870156b0f7c3f198b4849ffbbbdc7`; Golden-Datei aus einem Checkout der Base erzeugt (`tests/fixtures/peki-running-core-matrix.golden.json`) |
| Abweichungen | nur über `tests/fixtures/peki-running-core-matrix.deviations.json` mit dokumentiertem Grund, Base-Hash und erwartetem neuem Hash; jede andere Abweichung lässt den Test fehlschlagen |
| Determinismus | zweiter Lauf unter anderer Prozess-Zeitzone (`Pacific/Auckland`) muss identisch sein |
| Integration | `tests/pekiRunningCoreMatrix.test.mjs` läuft mit `npm test` (CI «checks»); Werkzeug `tests/tools/peki-running-core-matrix.mjs` (`--write`, `--diff`, `--record-deviations`) |

**Ergebnis:** Vor der RC-08-Korrektur waren alle 756 Fälle byte-identisch zur Base. Danach: 720 verglichene Ausgaben (252 + 252 + 216), davon **593 byte-identisch** und **127 dokumentierte RC-08-Abweichungen** (§2), alle auf der starken Basis und alle Stufe X → E. Die 36 Ablehnungen der Legacy-Engine sind ebenfalls identisch. Keine weitere Abweichung, keine Ausnahme.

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
| Upgrade-Vorschauen (Legacy-Profil ohne Konstanzangabe) | 72 | Stufe X → E; weiterhin erfolgreich |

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
| Zielbewertung | gesperrt (`goalAssessment.status = "locked"`, SW-30, SW-31); keine Grenzen für «realistisch / ambitioniert / unrealistisch» |

Weiterhin gilt: Die Zielzeit verändert weder Einheiten noch Pace (Test: identische Pläne mit und ohne Zielzeit).

Die ausgerollte Edge Function `peki-scientific` v1 enthält die Upgrade-Korrektur erst nach einer separat freizugebenden
Neuverteilung. Bis dahin ist die falsche Bezeichnung in der Oberfläche bereits behoben.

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
