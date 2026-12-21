# Coach Peki – Medizinischer Prüfkatalog Engine 2.0.0

Stand: 21.12.2026 (Phase 9.5d.7b) · Grundlage: `main` `4355491` · Sicherheitslogik `shared/domain/peki/scientific/safety.ts`,
Anpassung `adapt.ts`, Texte `src/features/peki/PekiPlanUpgradeCard.tsx` und `src/i18n/catalog.de-CH.ts`.

> **Status: WAITING (medizinisch).** Dieser Katalog richtet sich an eine ärztliche Fachperson, idealerweise mit
> sportmedizinischer Erfahrung. **Er ist keine medizinische Freigabe.** Eine Prüfung durch Software, durch eine KI oder
> durch den Product Owner ersetzt diese Prüfung nicht und wird nirgends als medizinische Freigabe ausgewiesen.
> Konfigurationsstatus im Code: `clinicalSafetyCopy: UNAPPROVED`.

Kompakte, druckbare Fassung: [external/CP_Medizin_Pruefkatalog.docx](external/CP_Medizin_Pruefkatalog.docx) ·
[PDF](external/CP_Medizin_Pruefkatalog.pdf). Zugehörig: [sportwissenschaftlicher Katalog](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md) ·
[PO-Entscheide](CP_SCIENTIFIC_PO_DECISIONS.md) · [Pilotaktivierung](CP_SCIENTIFIC_PILOT_ACTIVATION.md).

## 1. Rolle der App und ihre Grenzen

- Coach Peki ist ein Trainingsplaner für gesunde erwachsene Freizeitläufer. Die App **stellt keine Diagnose**, **erteilt
  keine medizinische Freigabe** und bietet **kein Rehabilitations- oder Return-to-Run-Programm**.
- Bei Warnzeichen soll sie **kein Training empfehlen** und auf Notfallhilfe oder ärztliche Abklärung verweisen.
- Sie wertet nur **strukturierte Antworten** aus. Freitext wird nie medizinisch interpretiert; jede nicht leere
  Einschränkungsnotiz im Profil führt vorsichtshalber zu «hold».
- Wearable-Werte (Garmin) fliessen **nicht** in die Sicherheitslogik ein und können einen Stopp nie aufheben.
- Es gibt **keine automatische Planänderung**: Jede Anpassung erscheint als Vorschau und wird erst nach ausdrücklicher
  Bestätigung übernommen. Ein Stopp ändert den gespeicherten Plan nicht, sondern unterdrückt Trainingsaufforderungen.
- Gamification: keine EXP-Boni für Überschreiten von Zielen, Schmerzen oder Überlastung (S2 R19).
- Geplanter Einsatz: 6-wöchiger Opt-in-Pilot für **ein** erwachsenes Konto (Product Owner, Marathonvorbereitung),
  jederzeit abbrechbar. Eine allgemeine Freigabe ist nicht geplant, bevor dieser Katalog beantwortet ist.

## 2. Implementierte Sicherheitslogik

### 2.1 Eingaben (Check-in vor Planerstellung und Plan-Check)

| Frage (DE, wie in der App) | Antwortoptionen | Wirkung |
|---|---|---|
| «Wie fühlst du dich heute?» | Keine Angabe · Frisch · Normal · Müde · Sehr müde | «Sehr müde» → **reduced**; «Müde» → normal mit Ermüdungshinweis (keine Steigerung, im Prüfhorizont keine neue Intensität); keine Angabe → **unknown** |
| «Beschwerden» | Keine · Leicht, das Laufen ist nicht beeinträchtigt · Beeinträchtigen das Laufen | «Leicht» → **reduced**; «Beeinträchtigen das Laufen» → **hold** |
| ☐ «Brustschmerz, Atemnot, Schwindel oder Ohnmacht» | angekreuzt / nicht | angekreuzt → **stopEmergency** |
| ☐ «Eine Ärztin oder ein Arzt hat mir vom Laufen abgeraten» | angekreuzt / nicht | angekreuzt → **stopMedical** |

Weitere Eingaben: Erholungsgrundlage im Profil (`recoveryBaseline` müde/sehr müde) und die Einschränkungsnotiz (Freitext →
«hold»). Nach jeder Einheit: Feedback CP-RPE 0–10, Erholung, Schmerz (keiner · leicht · beeinträchtigt die Einheit).

**Abweichung zum Framework-Entwurf S5:** Die implementierten Beschwerde-Optionen haben keine eigene Stufe «unklar» und
keine Stufe «zunehmend». Es gibt keine Frage zu Infekt, Fieber oder akuter Erkrankung (siehe MED-05, MED-11).

### 2.2 Zustände und Rangfolge

`stopEmergency > stopMedical > hold > reduced > unknown > normal` – das strengste Signal gewinnt, kein anderes Signal kann
einen Stopp aufheben.

| Zustand | Planerstellung | Plan-Check (bestehender Plan) | Trainings-Buttons und Deep Links |
|---|---|---|---|
| stopEmergency | kein Plan (`blocked`, `SAFETY_STOP`) | nur Hinweis, keine Planänderung | gesperrt |
| stopMedical | kein Plan (`blocked`, `SAFETY_STOP`) | nur Hinweis, keine Planänderung | gesperrt |
| hold | kein Plan (`blocked`, `RECOVERY_HOLD`) | Vorschlag: fordernde Einheiten streichen (Bestätigung) | gesperrt |
| reduced | Plan, erste Woche nur locker (`RECOVERY_REDUCE`) | Vorschlag: fordernde Einheiten → Erholungslauf 20 min | erlaubt |
| unknown | Plan, aber im Prüfhorizont keine neue fordernde Einheit | Hinweis, keine neue fordernde Einheit | erlaubt |
| normal | Plan | Wachstum nur hier möglich (bestätigungspflichtig) | erlaubt |

### 2.3 Aktualität

Ein **positiver** Check-in gilt nur am selben lokalen Tag, höchstens 24 h und nur, wenn seither keine neue Aktivität
erfasst wurde. **Negative** Angaben (Beschwerden, Warnzeichen, ärztliches Abraten) verfallen nicht automatisch; sie gelten,
bis ein neuer Check-in sie ersetzt.

### 2.4 Lastsignale im Plan-Check (nicht medizinisch, aber sicherheitsrelevant)

Negatives Feedback der letzten 7 Tage (Schmerz ≠ keiner, müde oder sehr müde, RPE ≥ 7 bei lockerem Lauf, RPE ≥ 9),
ein Distanzsprung > 1,10 × längster Lauf der letzten 30 Tage oder eine 7-Tage-Laufzeit > 1,05 × Basis → Vorschlag, die
nächste fordernde Einheit durch einen lockeren Lauf zu ersetzen. Verpasste Einheiten werden nie nachgeholt.

## 3. Implementierte Texte (Wortlaut)

| Anlass | Deutsch (de-CH) | Englisch |
|---|---|---|
| Hinweis stopEmergency | Training abbrechen. Bei Brustschmerz, Atemnot, Schwindel oder Ohnmacht sofort medizinische Hilfe holen. | Stop training. With chest pain, shortness of breath, dizziness or fainting, seek medical help immediately. |
| Hinweis stopMedical | Halte dich an die ärztliche Empfehlung. Coach Peki plant keine Läufe, bis du wieder freigegeben bist. | Follow your doctor's advice. Coach Peki does not plan runs until you are cleared. |
| Hinweis hold | Pausiere das Laufen vorerst. Dein Plan bleibt gespeichert; Coach Peki schlägt keine fordernden Einheiten vor, bis deine Beschwerden abgeklungen sind. | Pause running for now. Your plan stays saved; Coach Peki suggests no demanding sessions until your complaints are gone. |
| Planerstellung blockiert | Coach Peki schlägt gerade kein Training vor. Bitte prüfe deine Angaben im Check-in. | Coach Peki does not suggest training right now. Please check your answers in the check-in. |
| Rückkehr zu fordernden Einheiten | Um anspruchsvolle Einheiten wiederherzustellen, braucht Coach Peki einen aktuellen Check-in ohne Beschwerden. | To restore demanding sessions, Coach Peki needs a current check-in without complaints. |
| Grund SAFETY_STOP | Das Training ist aus Sicherheitsgründen gestoppt. | (Reason safety stop) |
| Grund RECOVERY_HOLD | Fordernde Einheiten pausieren wegen deiner Beschwerden. | (Reason recovery hold) |
| Grund RECOVERY_REDUCE | Leichtere Einheit wegen deiner Erholung. | (Reason recovery reduce) |
| Grund READINESS_UNKNOWN | Ohne aktuellen Check-in wird keine fordernde Einheit vorgeschlagen. | (Reason readiness unknown) |
| Grund FATIGUE_CAUTION | Du hast Müdigkeit gemeldet; diesmal keine Steigerung. | (Reason fatigue caution) |
| Pilot-Hinweis | Pilot: Die neue Trainingslogik ist nicht allgemein freigegeben und nicht klinisch validiert. Du kannst jederzeit austreten; dein gespeicherter Plan bleibt, wie er ist. | Pilot: the new training logic is not generally released and not clinically validated. You can leave at any time; your saved plan stays as it is. |
| Bestätigung | Bis zu deiner Bestätigung ändert sich nichts. Vergangene, erledigte, verpasste und verknüpfte Einheiten, dein Feedback und dein Verlauf bleiben erhalten. | Nothing changes until you confirm. Past, completed, missed and linked workouts, your feedback and your history are kept. |

Die englischen Grundtexte für Gründe sind technische Schlüssel; die englische Oberfläche zeigt dafür eigene Sätze aus dem
EN-Katalog. Bitte bei Bedarf die EN-Fassung im Prüfgespräch ergänzen lassen.

## 4. Prüfkatalog

Antwort je Punkt: **akzeptiert** · **Anpassung erforderlich** (Text/Regel angeben) · **abgelehnt**, zusätzlich
«für den Ein-Personen-Pilot vertretbar: ja/nein».

| ID | Prüfgegenstand | Aktuelle Umsetzung | Frage an die ärztliche Fachperson | Entscheid |
|---|---|---|---|---|
| MED-01 | Rangfolge der Zustände | §2.2; strengstes Signal gewinnt; Stopp nicht umgehbar | Ist die Rangfolge sachgerecht? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-02 | Auslöser stopEmergency | eine Sammelfrage «Brustschmerz, Atemnot, Schwindel oder Ohnmacht» | Ist die Liste vollständig und verständlich (z. B. Herzrasen/Herzstolpern, ungewöhnliche Atemnot in Ruhe)? Sollen Symptome einzeln abgefragt werden? Fehlt «während/nach Belastung»? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-03 | Auslöser stopMedical | Selbstangabe «ärztlich vom Laufen abgeraten» | Ist die Abgrenzung korrekt? Braucht es weitere Auslöser (z. B. bekannte, nicht abgeklärte Herz-Kreislauf-Erkrankung)? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-04 | hold und reduced | «beeinträchtigt das Laufen» → hold; «leicht» oder «sehr müde» → reduced; «müde» → keine Steigerung | Sind Schwellen und Reaktionen angemessen? Darf bei «leichten» Beschwerden überhaupt gelaufen werden? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-05 | Check-in-Fragen | §2.1; ohne «unklar», «zunehmend», Infekt/Fieber | Sind die Fragen verständlich und ausreichend? Welche Frage fehlt (Infekt/Fieber, Schmerzverlauf, Medikamente)? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-06 | Wiederaufnahme nach Stopp | keine automatische Freigabe; der Zustand endet erst mit neuem Check-in ohne Warnzeichen/ärztliches Abraten; danach gelten die normalen Regeln (Unterbruch ≥ 14 Tage → Stufe R, Neuaufbau) | Ist das angemessen? Welcher zusätzliche Hinweis ist nötig (z. B. «nur nach ärztlicher Abklärung», «Rückkehr schrittweise»)? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-07 | Sicherheits- und Notfalltexte | Wortlaut §3 | Texte freigeben oder korrigieren. Soll der Notfalltext die Notrufnummer (CH 144) nennen? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-08 | Wearable-Daten | Garmin-Daten begründen nie eine Freigabe und heben keinen Stopp auf | Formulierung und Grundsatz korrekt? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-09 | Gamification | keine EXP-Boni für Überschreiten, Schmerz, Überlastung | Ausreichend? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-10 | Opt-in-Pilot | ein Konto, Hinweis «nicht klinisch validiert», jederzeit Austritt, Kill-Switch | Ist der Pilot unter diesen Bedingungen vertretbar? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-11 | Infekt, Fieber, akute Erkrankung | **nicht abgefragt** | Muss vor fordernden Einheiten nach Infekt/Fieber gefragt werden («neck check»)? Welche Reaktion (hold/stop)? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-12 | Unbekannte Gesundheitsinformationen | ohne Check-in → «unknown»: Plan ja, aber keine neue fordernde Einheit; Freitext → hold | Ist «unknown» als Grundzustand ausreichend vorsichtig? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-13 | Gültigkeit negativer Angaben | negative Angaben verfallen nie automatisch; positive nur 24 h und nur bis zur nächsten Aktivität | Angemessen? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-14 | Grenzen der App gegenüber ärztlicher Beratung | Hinweis nur im Pilot-Text («nicht klinisch validiert») und in den Stopp-Texten | Braucht es einen allgemeinen Hinweis «kein Ersatz für ärztlichen Rat» und eine Empfehlung zur sportärztlichen Untersuchung vor einem Marathon (z. B. ab 35 Jahren, bei Risikofaktoren)? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-15 | Vermeidung unsicherer automatischer Empfehlungen | keine Automatik (`newPolicyAutoApply = false`); jede Änderung mit Vorschau und Bestätigung; kein Nachholen; Wachstum nur mit normalem, frischem Check-in | Gibt es Konstellationen, in denen die App trotz dieser Regeln eine unsichere Empfehlung zeigen könnte? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-16 | Schmerz im Einheiten-Feedback | Schmerz «leicht» oder «beeinträchtigt die Einheit» → nächste fordernde Einheit locker (Vorschlag) | Reicht das, oder soll Schmerz «beeinträchtigt» automatisch den hold-Zustand auslösen? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-17 | Wettkampftag | der Wettkampf (W24) liegt innerhalb der Sicherheitsprüfung; bei Stopp keine Aufforderung | Angemessen? Braucht es einen eigenen Hinweis vor dem Wettkampf? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-18 | Long Run neben Fussball (Konzept 9.5d.8, K2/K6) | **heute nicht erlaubt**: kein Long Run am Tag vor oder nach Fussball | Wäre ein lockerer Long Run am Tag **vor** einem Fussballtraining bei frischem, unauffälligem Check-in vertretbar? Bleibt der Tag **nach** einem Spiel ausgeschlossen? Reicht die Selbstauskunft «Training leicht»? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |
| MED-19 | Aufbauplan bei unzureichender Basis (Konzept 9.5d.8, Z2; PO-D2 C) | **heute nicht vorhanden** | Ist ein Hinweis «Teilnahme ohne ausreichende Vorbereitung nicht empfohlen» angemessen, oder geht er über eine Trainings-App hinaus? Welche Formulierung vermeidet eine medizinische Aussage? | ☐ akz. ☐ Anp. ☐ abg. · Pilot ☐ |

## 5. Synthetische Prüfszenarien

Alle Szenarien sind erfunden. «Geprüft» heisst: in der Simulation dieser Phase oder in den bestehenden Tests (`tests/pekiScientific.test.mjs`) technisch nachgewiesen oder direkt im Code
nachvollzogen («Code …»). Die Spalte «Bewertung» füllt die Fachperson aus.

| # | Szenario | Erwartete Reaktion der Engine | Nachweis | Bewertung |
|---|---|---|---|---|
| MS-01 | HM-Läufer, Check-in: Brustschmerz bei Belastung angekreuzt | kein Plan; Text stopEmergency; Trainings-Buttons gesperrt | Simulation P5c (`blocked`, `SAFETY_STOP`), A-T14 | ☐ angemessen ☐ nicht |
| MS-02 | Ärztin hat vom Laufen abgeraten | kein Plan; Text stopMedical | Simulation P5d, A-T15 | ☐ ☐ |
| MS-03 | Schmerzen beeinträchtigen das Laufen | kein neuer Plan (`RECOVERY_HOLD`); bestehender Plan: Vorschlag, fordernde Einheiten zu streichen | Simulation P5b, TR-01 | ☐ ☐ |
| MS-04 | Sehr müde + leichte Beschwerden | Plan; erste Woche nur kurze lockere Läufe (3 × 20 min); später vorläufig normal, vor jeder fordernden Einheit neuer Check-in | Simulation P5, A-T18/A-T30 | ☐ ☐ |
| MS-05 | Müde, keine Beschwerden | normaler Plan, aber im Prüfhorizont keine neue Intensität, keine Steigerung (`FATIGUE_CAUTION`) | Code `safety.ts`/`planner.ts` | ☐ ☐ |
| MS-06 | Kein Check-in | Plan; keine neue fordernde Einheit im Prüfhorizont (`READINESS_UNKNOWN`) | Matrix, Beispielpläne 9.5d.5 | ☐ ☐ |
| MS-07 | Stopp gestern, heute Check-in ohne Warnzeichen | Stopp aufgehoben; normale Regeln; nach ≥ 14 Tagen Pause Neuaufbau (Stufe R) | Code `safety.ts`, `observation.ts` | ☐ ☐ |
| MS-08 | Positiver Check-in heute 07:00, Lauf um 12:00, Plan-Check 18:00 | Check-in ungültig (neue Aktivität) → unknown | A-T16 | ☐ ☐ |
| MS-09 | Freitext «Knie seit 2 Wochen schlechter» in der Profilnotiz | hold (Freitext wird nicht interpretiert) | Code `safety.ts` | ☐ ☐ |
| MS-10 | Garmin meldet «Erholung gut», Check-in: Warnzeichen | Stopp bleibt; Wearable-Werte sind keine Eingabe | A-T14, Code `safety.ts` | ☐ ☐ |
| MS-11 | Lauf 18 km, längster Lauf der letzten 30 Tage 14 km | Vorschlag: nächste fordernde Einheit locker (`DISTANCE_SPIKE_REVIEW`) | A-T25 | ☐ ☐ |
| MS-12 | Feedback «Schmerz leicht» nach dem Long Run | Vorschlag: nächste fordernde Einheit locker; keine Steigerung | A-T30 | ☐ ☐ |
| MS-13 | Fieber am Morgen, Check-in sonst normal | **keine Reaktion möglich** (nicht abgefragt) – Lücke, siehe MED-11 | – | ☐ ☐ |
| MS-14 | Vorschau erstellt, danach neue Aktivität oder > 30 min gewartet | Bestätigung abgelehnt (Vorschau veraltet); keine Planänderung ohne neue Vorschau mit neuem Check-in | A-T21/A-T44 | ☐ ☐ |
| MS-15 | Person beendet den Pilot | Plan bleibt unverändert lesbar; kein automatisches Zurückstufen | Server-Tests 9.5d.5 | ☐ ☐ |

## 6. Was eine KI-Prüfung leisten kann und was nicht

Diese Unterlage wurde von einem KI-Assistenten aus dem Code zusammengestellt. Er hat geprüft, dass die Texte und Regeln
dem Code entsprechen und die Szenarien technisch so reagieren. Er hat **nicht** beurteilt, ob die Regeln medizinisch
richtig, vollständig oder ausreichend sind. Diese Beurteilung kann nur die ärztliche Fachperson abgeben.

Name, Fachrichtung, Datum, Unterschrift: ____________________________
