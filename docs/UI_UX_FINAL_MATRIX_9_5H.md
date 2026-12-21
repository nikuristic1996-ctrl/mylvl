# MYLVL – Abschliessende Soll-Ist-Matrix UI/UX (Phase 9.5h)

Stand: 21. Dezember 2026, Draft-PR #72 (9.5e–9.5h), nicht gemergt, nicht deployt. Grundlage: alle Anforderungen aus
[UI_UX_AUDIT_9_5A.md](UI_UX_AUDIT_9_5A.md) (Abschnitte 1–10) sowie die dokumentierten PO-Entscheide (9.5b und Auftrag 9.5h).
Nachweise sind Tests im Repository; Screenshots nur mit synthetischen Daten (`tests/tools/cp-screenshots.mjs <out> gallery95h`).

Legende: **✅ vollständig umgesetzt** · **🟡 teilweise umgesetzt** · **⏸ bewusst zurückgestellt** · **🔴 noch offen**

## 1. Querschnitt (Q)

| ID | Anforderung | Status | Umsetzung / Rest | Phase | Nachweis |
|---|---|---|---|---|---|
| Q1 | Einheitliche Typografie-Skala | 🟡 | Alle CP-Stylesheets (cp, camera, import, knowledge, peki, settings, progress) nur mit Tokens. Rest: das Alt-Stylesheet `src/style.css` enthält in noch genutzten Regeln 117 feste Schriftgrössen (vorher 222); die meisten werden durch `cp.css` überschrieben. Vollständige Tokenisierung wäre eine riskante Gesamtüberarbeitung und ist deshalb zurückgestellt. | 9.5b/9.5h | `tests/uiFoundation95b.test.mjs` |
| Q2 | Nur Tokens, keine Rohwerte; Alt-CSS bereinigen | 🟡 | 9.5h: alle nachweislich ungenutzten Regeln entfernt (`style.css` 3’395 → 1’913 Zeilen, −1’482; `cp.css` −25 Regeln, `peki.css` −30, `camera.css` −2). Verbleibende Alt-Regeln werden noch genutzt (Formularfelder, Dialoge, Kamera-/Import-Grundgerüst) und behalten teils feste Farben. | 9.5h | Galerie, Audit 0 Probleme |
| Q3 | Einheitliche Buttons (`CpButton`) | 🟡 | 9.5h: Fehlerseiten, CP-Planerstellung, Rückmeldung, Bestwert-Formular, Simulation, Installationshilfe, Erfassen-Dialog auf `CpButton`. Bewusst belassen: Kamera, Nasenzähler und OCR-Import (Kameraabnahme 6.23 offen, eigene Layouts); sie haben jetzt dieselbe Coral-Farbe, Fokusring und Grösse ≥ 44 px. | 9.5b–9.5h | `tests/uiFinish95h.test.mjs` |
| Q4 | Mint = EXP/Fortschritt, Coral = Hauptaktion | ✅ | PO-Entscheid Mint; 9.5h: letzte Mint-Hauptknöpfe (Kamera, Nasenzähler, Import) auf Coral. | 9.5b/9.5h | Galerie |
| Q5 | Zahlenformat | ✅ | PO-Entscheid de-CH (`6.2 km`, `1'840 EXP`). | 9.5b | `uiFoundation95b` |
| Q6 | Zeitformate | ✅ | Detail `HH:MM:SS`, Zusammenfassung `34 min` / `1 h 05 min`. | 9.5b | dto. |
| Q7 | Keine englischen Texte in DE | ✅ | Katalogtest; 9.5h entfernt drei ungenutzte Schlüssel. | 9.5b | dto. |
| Q8 | Einheitliche Begriffe (Coach Peki, CP, EXP-System) | ✅ | «PEKI» nirgends sichtbar. | 9.5b | dto. |
| Q9 | Keine Slogans/unnötigen Eyebrows | ✅ | | 9.5g | `settings-95g` |
| Q10 | Keine Inline-Stile | ✅ | 9.5h: statische Inline-Stile (Konzeptseiten, Avatar, Menü, CP-Kopf, Erfassen-Dialog) in Klassen; übrig nur Laufzeitwerte (Balkenbreiten/-höhen, Farbmuster, Figurengeometrie). | 9.5h | `uiFinish95h` |
| Q11 | Bewegung, `prefers-reduced-motion` | ✅ | 9.5h: app-weites Sicherheitsnetz (keine Übergänge, kein weiches Scrollen), programmatisches Scrollen über `scrollBehavior()`; Ladeindikatoren bleiben verlangsamt. | 9.5h | `uiFinish95h` |
| Q12 | Screenshot-Werkzeug | ✅ | Modi `audit` (36 Aufnahmen, 144 Layoutprüfungen) und neu `gallery95h`. | 9.5b/9.5h | `cp-screenshots.mjs` |

## 2. Navigation und Rahmen (N), Home (H), Aktivitäten (A)

| ID | Anforderung | Status | Bemerkung |
|---|---|---|---|
| N1 | 5 Einträge unten, CP Mitte, Safe Areas | ✅ | |
| N2 | Hamburger oben rechts | ✅ | |
| N3 | Header mobil, keine Serie/Glocke | ✅ | PO-Entscheid 9.5b |
| N4 | «Start» / «Home» | ✅ | |
| N5 | Menü mit Garmin-Status, ohne Sync-Knopf | ✅ | PO-Entscheid 9.5b |
| N6 | Eindeutige Icons | ✅ | |
| N7 | Feed/Ranking | ⏸ | Konzeptseiten, klar markiert; Funktion später |
| H1–H4 | Avatar, Reihenfolge, `n/5`, keine erfundenen Inhalte | ✅ | |
| H5 | Wochenkarte entschlackt | ✅ | 9.5d |
| H6 | «Los geht's» öffnet die Einheit | ✅ | 9.5d |
| H7 | Level-Up-Effekte | ⏸ | Phase 10 (PO) |
| A1–A5, A7 | Aktivitäten, Filter, Woche, Icons, Detail, Erfassen-Dialog | ✅ | 9.4b/9.5d |
| A6 | Pace-Verlauf, HF-Zonen, Splits | ⏸ | Daten fehlen; Backlog |

## 3. Coach Peki (C, P, AN, F, AD)

| ID | Anforderung | Status | Bemerkung |
|---|---|---|---|
| C1 | Wettkampf, Countdown, Zielpace, Phase | ✅ | |
| C2 | Tagesdetails in der Übersicht | ✅ | 9.5e |
| C3 | CTA öffnet Einheit | ✅ | 9.5e |
| C4 | km-Balken je Planwoche | ✅ | 9.5e |
| C5 | letzte Anpassung mit Undo-Link | ✅ | 9.5f |
| C6 | VO₂max-Kachel | ⏸ | keine Datengrundlage |
| P1–P5 | kompakter Plan, Pace-Kacheln, Kennzahlen, Ruhetage, Pluralformen | ✅ | 9.5e/9.5f |
| AN1–AN3 | Analyse: Kennzahlen, Pace-Bereiche, Methodik aufklappbar | ✅ | 9.5f |
| F1–F3 | Prognosen: Karten, eine Statuszeile, Labels | ✅ | 9.5f |
| AD1–AD3 | Adaptiv: Freigaben getrennt, Statusbanner, Simulation/Historie/Undo | ✅ | 9.5f; Engine-Schalter unverändert, 2.0.0 aus |

## 4. Kamera (K), Import (I), Einstellungen/Fortschritt (S), FAQ (W)

| ID | Anforderung | Status | Bemerkung |
|---|---|---|---|
| K1, K2 | Vollbild, Übungen, Ergebnis mit EXP | ✅ | 9.5g Serverhinweis hinter Info |
| K3 | Pose-Auswertung vor dem Start | ⏸ | Kamera-Algorithmen unverändert (Grenze) |
| K4 | Praxisabnahme 6.23 (physische Kamera) | 🔴 | manuelle Geräteabnahme offen – nicht erledigt |
| I1, I2 | Import-Ablauf, Garmin nicht als Zukunft | ✅ | |
| I3 | wenig Text; Apple Health/Strava kompakt | ✅ | 9.5h: eine gemeinsame Zeile «Weitere Apps» mit «Demnächst», ohne Aktion/Verbindungsstatus (Codex-P3) |
| S1, S2 | Einstellungen/Garmin im CP-Design, kompakt | ✅ | 9.5g (Garmin 390 px −66 %) |
| S3, S5 | Übersetzungen, Konto ohne E-Mail im Fliesstext | ✅ | 9.5b |
| S4 | Zeitzone nicht anzeigen | ✅ | PO 9.4e, 9.5g unverändert |
| S6 | Fortschritt verständlich | ✅ | 9.5g; 9.5h Saisonrang-Balken zurück (Codex-P3) |
| W1–W3 | FAQ-Suche, Labels, «0 Artikel» | ✅ | 9.5g |

## 5. PO-Entscheide (verbindlich)

| Entscheid | Status | Nachweis |
|---|---|---|
| Midnight Navy als Grundfläche | ✅ | `cp-tokens.css`, Galerie |
| Mint-Emerald für EXP und Fortschritt (Level-Balken gestreift, Saisonrang-Balken flach) | ✅ | `settings-95g` (9.5h-Test) |
| Coral für Hauptaktionen | ✅ | 9.5h inkl. Kamera/Import |
| Schweizer Zahlenformat (`6.2 km`, `1'840 EXP`) | ✅ | `uiFoundation95b` |
| DE-CH und EN vollständig | ✅ | Katalogtest, Galerie DE/EN |
| Begriffe Coach Peki, CP, EXP-System | ✅ | dto. |
| Keine Serie-/Glocken-Platzhalter im Header | ✅ | `header-menu` |
| Kein zusätzlicher Garmin-Sync-Knopf im Menü | ✅ | `navigation95c` |
| Europe/Zurich nicht in den Einstellungen | ✅ | `settings-95g` |
| Keine Slogans, redundanten Texte, funktionslosen Bedienelemente | ✅ | Import «Demnächst» ohne Aktion; Konzeptseiten-Knöpfe deaktiviert und markiert |
| Avatar-Grafik/Personalisierung unverändert, Character Engine in Phase 10 | ✅ (unverändert) | |

## 6. Bewusst ausserhalb von 9.5 (Backlog)

Phase 9.6 Garmin Automatic Sync (Issue #73, nur Planung), Phase 10 Character Engine/personalisierbarer Avatar und Coach Peki,
CP Admin Panel (Phase 14), CP Arcade, 3D-Avatar, Apple Health/Health Connect/Strava, Feed/Ranking, Benachrichtigungen,
Streaks, VO₂max, HF-Zonen/Splits, vollständige Tokenisierung von `src/style.css` (Rest aus Q1/Q2). Nicht als erledigt
markiert: Kamera-Praxisabnahme 6.23, Android-PWA-Geräteabnahme, Praxisnachweis automatische Garmin-EXP beim nächsten
berechtigten Lauf, sportwissenschaftliche und medizinische Freigabe der Scientific Engine, Aktivierung des Scientific-Piloten.
