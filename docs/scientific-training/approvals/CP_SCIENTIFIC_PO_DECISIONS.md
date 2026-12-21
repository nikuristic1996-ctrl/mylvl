# Coach Peki – Product-Owner-Entscheide Scientific Training Engine 2.0.0

Stand: 21.12.2026 (Phase 9.5d.7b) · Grundlage: `main` `4355491`.

Zugehörig: [Sportwissenschaftlicher Prüfkatalog](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md) ·
[Medizinischer Prüfkatalog](CP_SCIENTIFIC_MEDICAL_REVIEW.md) · [Simulation](CP_SCIENTIFIC_SIMULATION_9_5D7B.md) ·
[Pilotaktivierung](CP_SCIENTIFIC_PILOT_ACTIVATION.md).

> PO-Entscheide sind **Produktentscheide**. Sie ersetzen weder die sportwissenschaftliche noch die medizinische Prüfung
> und werden nirgends als Fachfreigabe ausgewiesen.

## 1. Bereits entschieden (keine erneute Abstimmung)

| Entscheid | Inhalt | Wann |
|---|---|---|
| V1 | Technischer Rollout mit ausgeschalteter Engine (Migration, `peki-scientific`, `peki-adaptive`), Pilot erst nach Freigaben | 9.5d.7a, umgesetzt (Modus `off`) |
| D3 | Pilot nur mit dem PO-Konto, 6 Wochen, wöchentliche Durchsicht | 9.5d.7a |
| D5 | Bestehende Pläne ändern sich nur über Vorschau und ausdrückliche Bestätigung; keine Massen- oder Auto-Aktualisierung | 9.5d.7a |
| D6 | Bisherige 1.x-Automatik bleibt unverändert (`PEKI_AUTO_APPLY_ENABLED` = `true`, vom PO im Dashboard bestätigt) | 9.5d.7a |
| D7 | Produktheuristiken unverändert (25-%-Hinweis, Vorschau-TTL 30 min, Prüfhorizont heute + 6 Tage, Check-in-Gültigkeit, 6 min/km, Garmin-Verknüpfung) | 9.5d.7a |
| UI-Abnahme 9.5 | Persönliche UI-Abnahme abgeschlossen | 9.5 |
| D1 A (aktualisiert durch D18) | Fussball zuerst – vorläufig für den persönlichen Pilotbetrieb. **Seit D18:** keine Fussballplanung in 2.1; vorhandene Fussballangaben werden nur als bekannte zusätzliche Belastung konservativ berücksichtigt (Ebene B). Lösungsvarianten K1–K6 siehe [Konzept 9.5d.8](CP_SCIENTIFIC_9_5D8_CONCEPT.md). | 21.12.2026 (9.5d.7b) |
| D2 C | Aufbauplan ohne falschen Wettkampfbereitschaftsanspruch bei unzureichender Trainingsbasis (Umsetzung: Konzept 9.5d.8, Z1/Z2; Schwellen durch SW-30). | 21.12.2026 (9.5d.7b) |
| D4 A | kurzer Opt-in-Text für den persönlichen Pilot. | 21.12.2026 (9.5d.7b) |
| D8 B | fachliche Mindestfreigaben gemäss Freigabematrix (Medizin vollständig, SW-(P)-Punkte «Pilot vertretbar»). | 21.12.2026 (9.5d.7b) |
| D9 A | Änderungen ausschliesslich in einer separaten, geprüften Umsetzungsphase (9.5d.8). | 21.12.2026 (9.5d.7b) |
| D10 A | zuerst Upgrade-Vorschau des bestehenden Plans. | 21.12.2026 (9.5d.7b) |
| D11 B | technische und subjektive Abbruchkriterien. | 21.12.2026 (9.5d.7b) |
| D12 B | fachliche Klärung der flachen Marathonplanung **vor** dem Pilotstart (SW-07, SW-21, SW-29, Befund F2). | 21.12.2026 (9.5d.7b) |
| D13 A | getrennte sportwissenschaftliche und medizinische Fachprüfung. | 21.12.2026 (9.5d.7b) |
| D18 | **Running First:** Coach Peki ist primär eine Laufcoaching-App. Die Scientific Engine 2.1 wird zuerst als eigenständige Lauftrainingsengine (5 km, 10 km, HM, M) entwickelt; Fussball ist keine Voraussetzung und wird nicht standardmässig berücksichtigt; Multisport-Modul im Backlog; D1 und D14 entsprechend aktualisiert | 21.12.2026 (9.5d.7b) |
| D15 A | Erklärungen je Woche und konkrete Alternativen in Plan und Vorschau; Übernahme nur über eine neue Vorschau, ohne neue Belastungsregel | 21.12.2026 (9.5d.8a) |
| D16 A | Sichtbarer Progressionskorridor «wächst nur nach Bestätigung, bis etwa X»; Werte und Formulierung erst nach SW-29 | 21.12.2026 (9.5d.8a) |
| D17 A | Engine 2.1.0 (Running Core, Teilphasen 8a–8d); ohne neue Vorlagen oder Deckel keine Migration; bestehende 2.0.0-Pläne bleiben, Umstieg nur über Vorschau | 21.12.2026 (9.5d.8a) |
| D19 C | Vorhandene Fussball- und Sportangaben bleiben gespeichert und wirken als bekannte zusätzliche Belastung (konservativ wie heute); `footballDays` optional; Formularbereich eingeklappt; **einmalige Rückfrage in der Vorschau**, ob die Angaben noch aktuell sind | 21.12.2026 (9.5d.8a) |
| D20 A | Zielzeit nur für Zielcheck und Anzeige; keine Dosis aus der Zielzeit | 21.12.2026 (9.5d.8a) |

Hinweis zu D6: Solange der eigene Plan ein 1.1.0-Plan ist, kann die 1.x-Automatik ihn weiterhin anpassen. Sobald er
über ein bestätigtes Upgrade 2.0.0 ist, meldet `peki-adaptive` `not_applicable`, und der Guard-Trigger lehnt
Legacy-Schreibversuche ab. Daraus folgt kein neuer Entscheid.

## 2. Entscheide aus 9.5d.7b – Grundlagen

Die folgenden Abschnitte dokumentieren Frage, Optionen und Auswirkungen. Alle sind am 21.12.2026 vom PO entschieden;
der Entscheid steht jeweils direkt unter der Überschrift.

### D1 – Priorität Fussball gegenüber Lauftraining

**Entschieden (PO, 21.12.2026): A** – Fussball zuerst – vorläufig für den persönlichen Pilotbetrieb. **Aktualisiert durch D18 (21.12.2026):** Fussballplanung ist für 2.1 zurückgestellt; vorhandene Angaben gelten nur noch als bekannte zusätzliche Belastung (Ebene B, konservativ wie heute). Die Optionen B–D gehören zum späteren Multisport-Modul. Lösungsvarianten K1–K6 siehe [Konzept 9.5d.8](CP_SCIENTIFIC_9_5D8_CONCEPT.md).

- **Frage:** Soll Fussball (Spiel = hohe Last, Training ohne Angabe = unbekannte Last) immer Vorrang haben, sodass am
  Tag davor und danach weder Qualität noch Long Run geplant werden?
- **Belege:** Simulation F1 und F7. Marathon mit Fussball Di/Do und Spiel Fr: 16 Wochen nur 3 × 25 min, kein Long Run.
  Mit 1 × Fussball Di und Lauftagen Mo/Mi/Fr/Sa: 0 Qualität in 21 Wochen. Mit Lauftagen Mi/Do/Sa/So oder Mo/Do/Sa:
  20 Qualitätseinheiten und regulärer Long Run.

| Option | Auswirkung |
|---|---|
| A: Fussball zuerst (heutige Regel) | keine Codeänderung; der Plan hängt stark von der Wahl der Lauftage ab |
| B: zielabhängig: bei HM/Marathon ab Aufbauphase ein Long Run pro Woche garantiert, benachbartes Training gilt als «leicht» | Regel- und Parameteränderung, braucht SW-09 und eine eigene Umsetzungsphase |
| C: Nutzer wählt die Priorität je Plan (Fussball / Lauf / ausgewogen) | neue UI und Regeln; «Lauf zuerst» fachlich zu prüfen |
| D: Long Run am Tag nach dem Spiel nur nach Check-in «frisch» | abhängig von Selbstauskunft, medizinisch zu prüfen |

- **Empfehlung:** Für den Pilot **A**. Lauftage so wählen, dass sie nicht direkt neben Fussball liegen (wie P2c/P2d);
  die Vorschau zeigt vor der Bestätigung, ob Long Run und Qualität geplant sind. **B** erst nach SW-09 und in einer
  eigenen Phase.

### D2 – Einsteiger und Marathon-/HM-Zugang

**Entschieden (PO, 21.12.2026): C** – Aufbauplan ohne falschen Wettkampfbereitschaftsanspruch bei unzureichender Trainingsbasis (Umsetzung: Konzept 9.5d.8, Z1/Z2; Schwellen durch SW-30).

- **Frage:** Dürfen Personen mit kleiner Basis einen Marathon- oder HM-Plan erhalten?
- **Belege:** Simulation F4 (Einsteiger-Marathon: Stufe E, Long Run höchstens 45 min / 7 km, 16 Qualitätseinheiten,
  **kein** Hinweis `RACE_PREPARATION_GAP`) und P10 (Widerspruch: Hinweis erscheint).

| Option | Auswirkung |
|---|---|
| A: wie heute, mit Hinweis wo erkannt | niemand ausgeschlossen; Plan kann als ausreichend missverstanden werden (F4) |
| B: HM/Marathon erst ab Basis E oder Mindestvorlauf (Werte durch Fachperson, SW-08) | ehrlich und sicher; Regeländerung |
| C: «Aufbauplan ohne Rennanspruch» für kleine Basis | ehrlich ohne Ausschluss; neue Texte und UI |

- **Empfehlung:** **B oder C vor einer allgemeinen Freigabe**, Schwellen durch die Fachperson. **Für den Pilot nicht
  blockierend**, weil nur das PO-Konto mit vorhandener Laufhistorie teilnimmt. F4 wird der Fachperson vorgelegt.

### D4 – Opt-in-Text und Benutzerinformation

**Entschieden (PO, 21.12.2026): A** – kurzer Opt-in-Text für den persönlichen Pilot.

- **Frage:** Reicht für den Pilot der heutige kurze Hinweis («Pilot: nicht allgemein freigegeben, nicht klinisch
  validiert»)?

| Option | Auswirkung |
|---|---|
| A: kurzer Hinweis wie heute | keine Änderung; ausreichend, wenn nur der PO selbst teilnimmt und diese Unterlagen kennt |
| B: erweiterter Text (was sich ändert, welche Daten, Austritt, kein Ersatz für ärztlichen Rat, Verhalten bei Beschwerden) | kleine Text-/UI-Änderung in eigener Phase; medizinische Teile durch MED-07/MED-14 |

- **Empfehlung:** **A** für den Ein-Personen-Pilot; **B** zwingend vor jeder Erweiterung auf weitere Konten.

### D8 – Mindestfreigaben vor dem Pilot (neu)

**Entschieden (PO, 21.12.2026): B** – fachliche Mindestfreigaben gemäss Freigabematrix (Medizin vollständig, SW-(P)-Punkte «Pilot vertretbar»).

- **Frage:** Welche Fachprüfungen müssen vor der Pilotaktivierung vorliegen?

| Option | Auswirkung |
|---|---|
| A: beide Kataloge vollständig «akzeptiert» | höchste Sicherheit; Pilotstart hängt vom vollständigen Review ab |
| B: medizinischer Katalog vollständig beantwortet und alle MED-Punkte «Pilot vertretbar» + alle (P)-Punkte des SW-Katalogs «Pilot vertretbar» | Pilot früher möglich; nicht-(P)-Punkte und Anpassungen folgen vor der allgemeinen Freigabe |
| C: Pilot ohne externe Prüfung auf eigenes Risiko | **nicht empfohlen**; widerspricht §12 Schritt 0 und darf nicht als Freigabe dokumentiert werden |

- **Empfehlung:** **B.** Ein Punkt mit «abgelehnt» oder «Pilot nicht vertretbar» blockiert den Pilot, bis er
  umgesetzt (D9) und erneut beurteilt ist.

### D9 – Umgang mit «Anpassung erforderlich» (neu)

**Entschieden (PO, 21.12.2026): A** – Änderungen ausschliesslich in einer separaten, geprüften Umsetzungsphase (9.5d.8).

- **Frage:** Was passiert, wenn eine Fachperson einen Wert oder eine Regel ändern will?

| Option | Auswirkung |
|---|---|
| A: jede Änderung in einer eigenen Phase 9.5d.8 (Code, Tests, Matrix, Codex-Review, Deployment nach Freigabe) | sauber nachvollziehbar; Zeitbedarf |
| B: Parameteränderungen direkt im Pilot | **nicht empfohlen**; ungetestete Werte in Produktion |

- **Empfehlung:** **A.** Ist eine Anpassung erforderlich, der Punkt aber «Pilot vertretbar», darf der Pilot mit dem
  heutigen Wert starten; die Anpassung folgt in 9.5d.8.

### D10 – Pilotstart: Upgrade des bestehenden Plans oder neuer Plan (neu)

**Entschieden (PO, 21.12.2026): A** – zuerst Upgrade-Vorschau des bestehenden Plans.

| Option | Auswirkung |
|---|---|
| A: Upgrade-Vorschau des bestehenden 1.1.0-Plans | `planId`, `createdAt`, absolvierte Einheiten, Historie und Links bleiben; nur offene Einheiten ändern sich; Verwerfen ändert nichts |
| B: neuer 2.0.0-Plan (Vorschau → Bestätigung) | sauberer Neustart; bisheriger Plan wird ersetzt (Historie bleibt in den Aktivitäten) |

- **Empfehlung:** **A** zuerst als Vorschau ansehen. Überzeugt die Vorschau nicht: verwerfen, nichts ändert sich;
  danach optional B als Vorschau.

### D11 – Abbruchkriterien und wöchentliche Durchsicht (neu)

**Entschieden (PO, 21.12.2026): B** – technische und subjektive Abbruchkriterien.

| Option | Auswirkung |
|---|---|
| A: technische Abbruchkriterien (Baseline-Abweichung, Fehlerbilder, Empfehlung trotz Beschwerden, Änderung an Historie/EXP) mit wöchentlichem lesenden Bericht | objektiv prüfbar |
| B: A + subjektive Kriterien des PO (Plan wirkt unpassend, Schmerzen, Überlastungsgefühl) → sofortiger Stopp | zusätzliche Sicherheit |

- **Empfehlung:** **B.** Details: [Pilotaktivierung §6–§7](CP_SCIENTIFIC_PILOT_ACTIVATION.md).

### D12 – Flache Planung und Plan-Check-Routine im Pilot (neu)

**Entschieden (PO, 21.12.2026): B** – fachliche Klärung der flachen Marathonplanung **vor** dem Pilotstart (SW-07, SW-21, SW-29, Befund F2).

- **Frage:** Ist für die eigene Marathonvorbereitung akzeptabel, dass Wochenumfang und Long Run zunächst flach geplant
  sind (Simulation F2: 245 min/Woche, Long Run 110 min) und nur über bestätigte Plan-Checks wachsen (+5 min Long Run
  nach zwei gut vertragenen Ausführungen)?

| Option | Auswirkung |
|---|---|
| A: akzeptieren; mindestens wöchentlich «Plan prüfen» mit frischem Check-in | Wachstum nur mit positiver Rückmeldung; Long Run wächst höchstens langsam |
| B: Pilotstart erst, wenn die Fachperson SW-07/SW-21/F2 beurteilt hat | Klarheit über die Marathon-Tauglichkeit vor dem Start |

- **Empfehlung:** **A**, wobei SW-07, SW-21 und F2 in der Fachprüfung priorisiert werden. Zeigt die Fachprüfung, dass
  das Wachstum für das Renndatum nicht reicht, entscheidet der PO über Abbruch oder Umstieg auf einen 1.1.0-Plan.

### D13 – Auswahl der Fachpersonen (neu)

**Entschieden (PO, 21.12.2026): A** – getrennte sportwissenschaftliche und medizinische Fachprüfung.

- **Frage:** Wer prüft die Kataloge?
- **Optionen:** A: je eine sportwissenschaftliche und eine ärztliche Fachperson (sportmedizinisch erfahren);
  B: eine Person mit beiden Qualifikationen (selten).
- **Empfehlung:** **A.** Ein allfälliges Honorar ist eine kostenpflichtige Aktion und wird vom PO selbst entschieden.
  Eine KI-Prüfung zählt nicht als Fachprüfung.

## 3. Entscheide für Phase 9.5d.8 (Running First)

Grundlage: [Roadmap 9.5d.8](CP_SCIENTIFIC_9_5D8_CONCEPT.md) und [Running-Core-Audit](CP_SCIENTIFIC_RUNNING_CORE_AUDIT_9_5D8A.md). Diese Entscheide sind **nicht** pilotblockierend, ausser
die Fachprüfung zu D12 B verlangt Stufe 2 vor dem Pilot.

### D14 – Fussballintensität je Termin erfassen (K1)

**Zurückgestellt (PO-D18, 21.12.2026).** Detaillierte Fussballintensität bleibt eine spätere Produktanforderung des
optionalen CP-Multisport-Modules (`docs/TECHNICAL_BACKLOG.md`). Keine Abstimmung nötig.

### D15 – Erklärungen und Tagesvorschläge (K4, Z3, Z4)

**Entschieden (PO, 21.12.2026): A.**

| Option | Auswirkung |
|---|---|
| A: Vorschau und Plan zeigen Gründe je Woche und konkrete Alternativen (andere Lauftage, Datum, Distanz); Übernahme nur über neue Vorschau | transparent, keine Zusatzlast |
| B: nur Hinweis «Kalender eng» | wenig Aufwand, wenig Nutzen |

Empfehlung: **A** (Stufe 1, ohne neue Belastungsregel).

### D16 – Sichtbarer Progressionskorridor (P4)

**Entschieden (PO, 21.12.2026): A.**

| Option | Auswirkung |
|---|---|
| A: spätere Wochen zeigen «wächst nur nach Bestätigung, bis etwa X» | Erwartung klar; kein Lastdruck, wenn als Obergrenze formuliert |
| B: kein Korridor | Plan wirkt weiterhin flach |

Empfehlung: **A**, Formulierung durch SW-29 geprüft.

### D17 – Versionierung und Migrationsbedarf 9.5d.8

**Entschieden (PO, 21.12.2026): A.**

| Option | Auswirkung |
|---|---|
| A: Engine 2.1.0 (Running Core, Teilphasen 8a–8d); ohne neue Vorlagen/Deckel keine Migration; bestehende 2.0.0-Pläne bleiben, Umstieg nur über Vorschau | geringes Risiko |
| B: zusätzlich neue Vorlagen (z. B. längere Erholungsläufe) | Migration der SQL-Dokumentprüfung nötig (separate Freigabe) |

Empfehlung: **A**; B nur, wenn die Fachprüfung es verlangt.

### D19 – Übergang für vorhandene Fussball- und Sportangaben (Baustein A4)

**Entschieden (PO, 21.12.2026): C.**

| Option | Auswirkung |
|---|---|
| A: Felder bleiben gespeichert; ein Adapter übergibt sie als **bekannte zusätzliche Belastung** an die Sicherheitsebene (Spiel hoch, sonst unbekannt-konservativ, wie heute); `footballDays` wird optional; Formular zeigt «Weitere regelmässige Belastungen (optional)» eingeklappt; Vorschau nennt jeden Einfluss | keine Sicherheitslücke, Running First in der Eingabe |
| B: vorhandene Angaben ignorieren | **nicht zulässig** (bekannte Belastung würde stillschweigend übergangen) |
| C: wie A, zusätzlich einmalige Rückfrage in der Vorschau, ob die Angaben noch aktuell sind | etwas mehr UI |

Empfehlung: **A**, optional C.

### D20 – Verwendung der Zielzeit (Baustein R1)

**Entschieden (PO, 21.12.2026): A.**

Heute wird die Zielzeit von der Scientific Engine nicht verwendet (Audit RC-02).

| Option | Auswirkung |
|---|---|
| A: Zielzeit nur für Zielcheck und Anzeige (realistisch / ambitioniert / unrealistisch, begründet aus aktuellen Leistungsdaten); **keine** Dosis aus der Zielzeit | ehrlich, keine Zusatzlast |
| B: Zielzeit bestimmt Wettkampftempo-Einheiten | Risiko zu hoher Intensität bei unrealistischem Ziel; nur nach SW-31 |
| C: Zielzeit weiter ignorieren | Nutzer erhält keine Rückmeldung |

Empfehlung: **A**.

## 4. Offene Entscheide

Derzeit keine offenen PO-Entscheide. D15–D17 waren grundsätzlich schon früher bestätigt; D19 C und D20 A sind seit
21.12.2026 entschieden. Neue Entscheide entstehen erst aus den Antworten der Fachpersonen (SW-29..SW-34, MED-Punkte).
