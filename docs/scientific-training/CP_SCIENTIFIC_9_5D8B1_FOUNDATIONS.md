# Coach Peki – Scientific Engine 2.1.0, Phase 9.5d.8b.1: Running-First-Grundlagen

Stand: 21.12.2026 · Status: **Entwurf (Draft-PR), nicht aktiviert** · Engine-Version bleibt `2.0.0`

Grundlage: PO-Entscheide D15 A, D16 A, D17 A, D18, D19 C, D20 A (dokumentiert im Freigabe-PR zu 9.5d.7b/8a,
`docs/scientific-training/approvals/`). Keine neue wissenschaftliche Recherche, keine neuen Schwellen oder
Belastungsregeln, keine sportartspezifischen Regeln.

## 1. Umgesetzt

| # | Grundlage | Umsetzung | Planausgabe |
|---|---|---|---|
| G1 | **Laufplanung ohne Fussball** | `PekiProfile.footballDays` optional; `sanitizeProfile` verlangt es nicht mehr; Legacy-Engine nutzt bereits `?? []`; SQL-Dokumentprüfung behandelt die Sportfelder schon als optional | unverändert |
| G2 | **Ebene B: bekannte Zusatzbelastung** | Neuer Adapter `additionalLoad.ts` liest Fussballtraining (unbekannt), Spiel (hoch) und andere Sportarten (unbekannt) – identisch zu 2.0.0. `calendar.ts` und `revision.ts` lesen keine Sportfelder mehr direkt | unverändert (byte-identisch geprüft) |
| G3 | **Formular Running First** | Hauptablauf: Distanz, Datum, optionale Zielzeit, Name → Erfahrung, Umfang, Historie → Lauftage, Long-Run-Tag, «Deine Belastbarkeit» (Erholung, Einschränkung, Sicherheits-Check-in). Danach «Weitere regelmässige Belastungen (optional)», **eingeklappt**, mit Anzahl vorhandener Tage | – |
| G4 | **D19 C: einmalige Rückfrage** | Sind Sportangaben gespeichert, fragt die Vorschau (neuer Plan, Ersatzplan, Plan-Update) einmal «Noch aktuell?». Speichern ist bis zur Antwort gesperrt; «Angaben ändern» öffnet das Formular mit offenem Bereich. Angaben werden nie gelöscht | – |
| G5 | **D15: Erklärungen** | `explain.ts` (rein, sprachneutral) + UI «Warum sieht diese Woche so aus?»: geplante Einheiten mit Grund, fehlender Long Run/Qualität mit Ursachen (Kalender, Budget, Taper, Entlastung, Stufe, Phase, Bereitschaft), gesperrte Tage mit Regel und Quelle, fehlende Daten, Alternativen (zusätzlicher Lauftag, der alle Regeln erfüllt; Daten ergänzen). Übernahme **nur** über «Angaben anpassen und Vorschau» | – |
| G6 | **Bausteine 8b.2** | `runningFoundations.ts`: Verträge und Parameter-Slots (alle `null`) für die neun Bausteine, je mit benötigter Freigabe; nicht im Planer verdrahtet; `foundationStatus` liefert überall `not_approved` | – |

Sicherheits- und Erholungsschicht unverändert: Sporttage bleiben ohne Lauf, Nachbartage ohne fordernde Einheit,
unbekannte Last bleibt konservativ, Wochenhülle und Sicherheitsstopps unverändert.

## 2. Kompatibilität

| Prüfpunkt | Ergebnis |
|---|---|
| Serverprüfung (`sanitizeProfile`) | `footballDays` nicht mehr Pflicht; ungültige Werte (`[9]`, Texte) weiterhin abgelehnt; `trainingDays` bleibt Pflicht und nicht leer |
| SQL-Dokumentprüfung (`peki_scientific_document_errors`) | Sportfelder schon optional (`null` übersprungen) → **keine Migration**. Neue SQL-Paritätsfälle: `profile_running_only`, `profile_football_null` (angenommen), `profile_football_invalid`, `profile_other_sport_text` (abgelehnt) |
| Versionsschutz | Engine `2.0.0` unverändert, `clientEngine`-Prüfung unverändert; keine Planversion geändert |
| Serverseitige Planberechnung | unverändert; Äquivalenz alt/neu byte-identisch für 252 Plankandidaten, 252 Anpassungen, 216 Upgrade-Vorschauen (4 Ziele × 7 Sportvarianten × 3 Basen × 3 Bereitschaften) |
| Ausgerollte Edge Function `peki-scientific` v1 | verlangt `footballDays` noch. Der Client sendet deshalb bei fehlender Angabe weiterhin `footballDays: []`. Nach einer späteren, separat freizugebenden Neuverteilung kann das entfallen |
| Bestehende Pläne | nicht verändert; gespeicherte Sportangaben bleiben erhalten (Profil, Ersatzplan, Plan-Update) |
| EXP / Garmin | keine automatischen Aktionen; neue Module importieren weder EXP- noch Garmin- noch RPC-Code |

## 3. Vorbereitete Bausteine (ohne Schwellen)

> Aktualisiert in 9.5d.8b.2a: 13 Bausteine (zusätzlich wettkampfspezifische Trainingsarten sowie Entlastung/Taper), mit aktuellem Verhalten, Akzeptanztests und einzelner Aktivierung – siehe [CP_SCIENTIFIC_9_5D8B2A_VALIDATION.md](CP_SCIENTIFIC_9_5D8B2A_VALIDATION.md).

| Baustein | Roadmap | Parameter-Slots (`null`) | Invarianten | Freigabe |
|---|---|---|---|---|
| Long-Run-Progression | A1/P1 | Schritt Minuten, vertragene Wochen vor Schritt | eine Achse je Plan-Check; nur nach Vorschau | SW-29 |
| Wochenumfang-Progression | A1/P2 | Hüllenfaktor | nach unten sofort, nach oben nur ohne Lastsignal | SW-29 |
| Wettkampfbereitschaft (Zielcheck) | R1 | Mindest-Long-Run, Mindest-Wochenminuten (je Ziel), Knapp-Marge | Ampel, keine Prognose, keine Kompression | SW-30 |
| Aufbauplan | R2 | – | kein Wettkampftempo bei «nicht ausreichend»; Alternativen nur per Vorschau | SW-30, MED-19 |
| Zielzeit-Einschätzung | R1/D20 A | Plausibilitätsband | Zielzeit ändert nie Dosis | SW-30, SW-31 |
| Renntempo aus Referenz | R4 | Sicherheitsabschlag, max. Alter | ohne Freigabe RPE-basiert | SW-31 |
| Einsteigerplanung | R6 | Mindesteinheiten, Einführungswochen | Dauer vor Häufigkeit kürzen | SW-08, SW-33 |
| Kurze Historie | R7 | Mindestwochen | kein Wettkampftempo vor Bestätigung | SW-34 |
| Progressionskorridor | R3/D16 A | Horizont Wochen | nur Anzeige, als Obergrenze formuliert | SW-29 |
| Neuberechnung Trainingsbasis | A2 | Median-Fenster | folgt nur Gelaufenem; nur per Vorschau | SW-29 |
| Anpassung Trainingshäufigkeit | A3 | – | nur freier Lauftag ohne Zusatzbelastung; kein Zusatzvolumen | SW-29 |

## 4. Freigabematrix (noch fehlend)

> Die vollständige Liste der benötigten Fachentscheidungen steht seit 9.5d.8b.2a in [CP_SCIENTIFIC_9_5D8B2A_VALIDATION.md §5](CP_SCIENTIFIC_9_5D8B2A_VALIDATION.md).

| Freigabe | Gegenstand (Entscheidung der Fachperson) | blockiert |
|---|---|---|
| **SW-29** | Progressionsschritte Easy/Long Run, Hüllenfaktor nach Rebasing, Median-Fenster, Korridor-Horizont, Frequenzachse | A1–A3, R3 (Korridor D16) |
| **SW-30** | Zielbezogener Mindestkorridor (Long Run, Wochenminuten je Ziel), Knapp-Marge, Kriterien Aufbauplan | R1, R2, Zielzeit-Check |
| **SW-31** | Umrechnung Referenzzeit → Renntempo, Sicherheitsabschlag, maximales Referenzalter, Plausibilitätsband Zielzeit | R4, Zielzeit-Check |
| **SW-32** | Zielspezifische Qualitätsverteilung (Schwelle/MT für HM/M, Intervalle/WK-Tempo für 5/10 km) | R5 |
| **SW-33** | Mindesthäufigkeit und Einführung vor Intervallen für Einsteiger | R6 |
| **SW-34** | Mindestanzahl beobachteter Wochen, Verhalten bei kurzer Historie | R7 |
| SW-05, SW-08 | bestehende Prüfpunkte zu Qualitätsvorlagen und Stufen (Bezug R5, R6) | R5, R6 |
| **MED-19** | medizinische Sicht auf Aufbauplan / Teilnahmehinweis bei unzureichender Vorbereitung | R2 |
| ruhend | SW-27, SW-28, MED-18 (sportartspezifische Belastung) | Multisport-Modul (Backlog) |

PO-Entscheide: keine offen (D15 A, D16 A, D17 A, D19 C, D20 A entschieden).

## 5. Nicht Teil von 8b.1

Engine-Aktivierung, Versionssprung 2.1.0, Migration, Neuverteilung der Edge Function, Produktionsänderungen,
neue Trainingsvorlagen oder Deckel, sportartspezifische Regeln, Codex-Review.
