# Coach Peki – Abschliessende Gesamtvalidierung und Fehlerkorrekturen (Pakete 1–4)

**Basis:** `main` fb62f22 (Pakete 1–4 gemergt). **Charakter:** Validierung und Fehlerkorrektur, kein neues
Entwicklungspaket. **Status unverändert:** Scientific bleibt aus, alle Paket-2–4-Bausteine bleiben gesperrt
(`status: "draft"`). Keine SW-, MED- oder Foundation-Freigabe wurde erteilt, auch nicht implizit. Keine Migration, kein
Deployment, keine Pilotaktivierung, keine Änderung produktiver Daten. PR #74 bleibt unverändert.

> **Nachtrag 28.12.2026:** Profil 6 (kurze App-Historie) startet neu auf Stufe I mit 90 statt X mit 205 min pro Woche. Die Zeilen zu
> Profil 6 unten zeigen den früheren Stand, siehe [CP_SCIENTIFIC_BASIS_CORRECTION.md](CP_SCIENTIFIC_BASIS_CORRECTION.md).

> **Nachtrag 29.12.2026:** Stufe 1 der Progressionskorrektur (Engine 2.0.2) ändert einzelne Wochen der Profile 4 und 7,
> siehe [CP_SCIENTIFIC_PROGRESSION_STAGE1.md](CP_SCIENTIFIC_PROGRESSION_STAGE1.md).

Alle Daten in diesem Dokument sind synthetisch. Simulationen laufen über den echten Serverpfad
(`handleScientificAction`, Vorschau → Bestätigung, CAS, Idempotenz) in einem synthetischen Testkontext.

---

## 1. Konsolidierte Übersicht der offenen Punkte (vor der Validierung)

Gelesen: `docs/TECHNICAL_BACKLOG.md`, `CP_SCIENTIFIC_PACKAGE1_DECISIONS.md` … `CP_SCIENTIFIC_PACKAGE4_DECISIONS.md`.

| Punkt | Herkunft | Einordnung | Ergebnis dieser Validierung |
|---|---|---|---|
| Long-Run-Anteil bis 45 min (20+20+40 → 44) | Review PR #84 | sicherheitsrelevante Entscheidung (SW-P3-06) | begrenzte, einheitliche Regel + Tests (§3.1); SW-P3-06 bleibt offen |
| Unvollständige Übernahme einer Leistungsverbesserung (52:00 → 49:30) | Review PR #86 | technischer Fehler | korrigiert (§3.2) |
| Pace- vs. Umfangsprogression (abgelehnter Pace-Schritt blockiert) | Review PR #86 | technischer Fehler | korrigiert (§3.3) |
| Wiederaufbau bei sehr kleinen Umfängen (B-52-rebuild/partial) | Review PR #84 | akzeptable Produktgrenze + Grundsatzfrage | analysiert, teilweise durch Fehlerkorrekturen verbessert, Grundsatz gesperrt (§5) |
| Neuplanung verliert Qualität / kürzt lockere Läufe | Paket-4-Nachlauf | technischer Fehler | korrigiert (§3.4, BUG 3) |
| Verkürzte Taperwoche mit konzentrierter Qualität | Paket-4-Nachlauf | akzeptable Produktgrenze | unverändert, dokumentiert (§6) |
| P1 Long-Run-Ursprung ohne Marker | Review PR #81 | unnötige Optimierung (kein Produktfehler) | unverändert, kein neuer Befund (§6) |
| `nextDigest`-Maskierung in der Sicherheitsmatrix | Review PR #78 | unnötige Optimierung (Testqualität) | unverändert, kein neuer Befund (§6) |
| Rollierende 7-Tage-Summe am Planstart | B-5-Rest | sicherheitsrelevante Entscheidung (neuer Grenzwert) | unverändert, braucht fachliche Freigabe |
| P3/P4-Browserfluss im entsperrten Zustand, 320/390 px | Review PR #84/#86 | Prüfpflicht | geprüft, dabei BUG 4 gefunden und korrigiert (§3.5, §8) |
| 43 P3-Goldens / 16 P4-Profile unabhängig ausführen | Review PR #84/#86 | Prüfpflicht | lokal vollständig ausgeführt (§7) |

Bereits entschiedene Punkte (Distanzschutz, B-5-Wochendecke, kein direktes P3-Undo, R-Pfad, Selbstangaben-Ersatz durch
Beobachtung, Taper-Kalender F6) wurden nicht neu aufgerollt. Wo eine Korrektur sie berührt, ist der neue konkrete
Befund genannt.

## 2. Produktphilosophie als Prüfmassstab

Coach Peki soll sich wie ein guter menschlicher Trainer verhalten:

- normale Abweichungen (eine ausgelassene Einheit, ein etwas kürzerer Lauf) sind in Ordnung;
- Entwicklung soll spürbar sein;
- Sicherheit, Beschwerden und Erholung haben Vorrang;
- der Läufer entscheidet; Tempi sind Orientierung;
- keine mathematische Überoptimierung und keine pauschale Lockerung von Sicherheitsregeln.

Die 10 Gesamtplan-Simulationen (§9) prüfen das mit deterministischen normalen Abweichungen: etwa 9 % ausgelassene
Einheiten, etwa 14 % um 20 % kürzer, etwa 20 % um 10 % länger. Genau dabei sind die Befunde BUG 1–5 aufgetreten.

## 3. Befunde und Korrekturen

### 3.1 P2 Long-Run-Anteil (SW-P3-06, Entwurf)

- **Befund:** 20 + 20 + 40 → 20 + 20 + 44 hebt den Anteil von 50 % auf 52,4 %. Die frühere Ausnahme «blockiert nie bis
  45 min» war unbegrenzt.
- **Korrektur:** eine einheitliche, begrenzte Regel `longShareAllowed` in `package3.ts`:
  - Der Anteil darf den Stufenwert (I 50 %, E/X 45 %) nicht überschreiten.
  - Ausnahme: ein Long Run bis 45 min darf ihn um höchstens 5 Prozentpunkte überschreiten.
  - Ein bereits bestehender Anteil wird nie zum Blocker (kein Rückbau durch die Regel).
- **Vorher/Nachher:**
  - 44/84 (52,4 %) bleibt erlaubt; 45/85 (52,9 %) ist erlaubt.
  - 45/75 (60 %) wird neu blockiert; 46/86 wird neu blockiert (über 45 min gilt der Stufenwert).
  - Wochenbudget (B-5) und Distanzschutz bleiben unabhängig davon wirksam.
- **Status:** SW-P3-06 bleibt Entwurf und ist nicht in `PACKAGE3_DOCUMENTED_APPROVALS`. Der Test prüft das ausdrücklich.

### 3.2 P2 Leistungsverbesserung 52:00 → 49:30 (Paket 4)

- **Befund:** Der Index ging nur von 314,5 auf 305,1 s/km (3-%-Schrittgrenze). Die neue Referenz ergibt 300,3. Danach
  blockierte `sameRef` jede weitere Annäherung an dieselbe, noch gültige Referenz.
- **Korrektur:** ein kontrollierter weiterer Annäherungsschritt (`APPROACHING_REFERENCE`) an dieselbe Referenz, unter
  den bestehenden Grenzen:
  - gleiche Schrittgrenze (3 % dokumentiert, 2 % selbst angegeben) und Mindestabstand 21 Tage (`FASTER_STEP_RECENT`);
  - alle Wachstumssperren gelten (Check-in, Belastungssignal, negatives Feedback, geschützte Woche, Basisprüfung zuerst,
    Abstand zum Umfangsschritt);
  - kein Schritt nach einer Unterbrechung oder bei widersprüchlichen Daten;
  - kein Schritt, wenn der Rest unter der halben Tagesform-Toleranz liegt (kein Mikro-Schritt);
  - nie über die Referenz hinaus.
- **Server-Validator:** `faster` ist zusätzlich für dieselbe Referenzklasse erlaubt, aber nie über das Ziel hinaus. Ein
  gefälschter Schritt (Index 290) wird abgelehnt.
- **Reproduktion über den Server:**
  - 25.01.: 314,5 → 305,1 (begrenzt);
  - 22.02.: → 300,3 (nach 21 Tagen und einem Umfangsschritt dazwischen, nie in derselben Woche).
- **Geprüfte Gegenfälle:**
  - Blockiert durch negatives Feedback (RPE 8 / very_tired / mild), 4 Wochen Pause und eine veraltete Referenz.
  - Zwei schlechtere Resultate führen trotzdem zu `slower`.
  - Ein neues, besseres Resultat öffnet die Prüfung neu.

### 3.3 P2 Pace vs. Umfang

- **Befund:** Eine abgelehnte Pace-Steigerung erschien in der Folgewoche wieder. Solange sie offen war, blockierte sie
  über `paceGrowthPending` die Umfangsentwicklung aus Paket 3.
- **Korrektur (bestehende Architektur, `package4.ts`):** Eine abgelehnte Steigerung (`faster` oder `race_specific`)
  bleibt abgelehnt (`DECLINED_BY_RUNNER`), bis eine neuere Leistung vorliegt. Gemeint ist ein neu eingegebenes oder
  aufgezeichnetes Resultat nach dem Ablehnungstag. Bis dahin:
  - gilt sie nicht als offenes Wachstum, Paket 3 darf den Umfang entwickeln;
  - wird sie nicht erneut angeboten (kein Drängen);
  - bleiben Reduktionen (`slower`, `suspend`) und alle Sicherheitsregeln unverändert vorrangig.
- **Unverändert:** Intensität und Umfang steigen nie in derselben Woche (14-Tage-Abstand SW-P4-06; die Sim-Prüfung
  `PACE_AND_LOAD_TOGETHER` meldet 0).
- **Reproduktion:** `race_specific` am 11.01. abgelehnt; Paket 3 bestätigt in derselben Woche `develop_volume`. Vier
  Wochen kein erneutes Angebot, kein `PACE_STEP_FIRST`.
- **Grenze:** `pace_reject` trägt keine Leistung. Wer ein neues Resultat eingibt, bekommt die Vorschau `faster` und
  kann sie abbrechen. Das Resultat wird dann aber nicht gespeichert.

### 3.4 Neue Befunde aus den Gesamtplan-Simulationen

| Nr. | Befund | Ursache | Korrektur | Wirkung |
|---|---|---|---|---|
| BUG 1 | Abwärtsspirale bei normalen Abweichungen: 5 km-Anfänger 70 → 20 min, HM 190 → 50 min | SW-P2-04 `declineTrigger` 0,90; dokumentiert ist für normale Abweichungen «senken erst unter 80 %» (SW-P3-11) | 0,80 | alle 10 Profile stabil |
| BUG 2 | «höchstens 1 ausgelassene Einheit» (SW-P3-11) war in 2–4-Lauf-Wochen wirkungslos | die 80-%-Prüfung bezog die ausgelassene Einheit mit ein | in der praktischen Toleranz gilt die 80-%-Prüfung für die tatsächlich gelaufenen Einheiten (`completedPlannedMinutes`); höchstens 1 nicht gelaufene Einheit, mindestens 1 gelaufene | wie dokumentiert; strikte Toleranz unverändert |
| BUG 3 | Neuplanung verliert Einheiten/Qualität: HM 190 → 160 min (4 → 3 Läufe, Qualität fehlt) nach einem P3-Schritt | der Planer kannte die beibehaltenen harten Tage vor `effectiveFrom` nicht; die nachträglichen Filter (B-3-Abstand, Qualität ≥ 7 Tage) haben Einheiten ersatzlos gestrichen | `priorHardDays` / `priorQualityDay` im Planer: neue harte Einheiten werden um beibehaltene herum platziert; die Filter bleiben als Sicherheitsnetz | Wochen folgen der bestätigten Dosis, Qualität bleibt erhalten (Backlog-Punkt «Neuplanung verschiebt Einheiten» erledigt) |
| BUG 4 | P3/P4-Karten konnten im echten Browser nie eine Steigerung anbieten | die Karten schickten keinen Check-in mit; ohne frischen Check-in meldet der Server `SAFETY_unknown` bzw. `CHECK_IN_NEEDED` | gemeinsame Check-in-Komponente (`PekiCheckInFields`), in der P3- und P4-Karte bei Bedarf angezeigt und mit Übersicht und Vorschau gesendet; die Server-Logik ist unverändert | Steigerung nur mit aktuellem, unauffälligem Check-in (wie spezifiziert) |
| BUG 5 | Basisprüfung senkte bei einer einzigen ausgelassenen Einheit (Profil 10: Erfüllung 104/80/93/57 %, Median 87 %, trotzdem gesenkt) | Median der dokumentierten Minuten gegen Median der geplanten Minuten getrennt; jedes 4-Wochen-Fenster enthält eine Entlastungswoche, die nur den dokumentierten Median senkt | Senkung, wenn der Median der Wochenerfüllung (dokumentiert/geplant je Woche) unter 80 % liegt; die Höhe der Senkung bleibt unverändert (dokumentierter Median, −20-%-Boden) | Profil 10 stabil 243–245 min; echte Rückgänge (DEC-10K, rebuild) werden weiter erkannt |

Regressionstests (Stand Review-Head `6b84ea7`): `tests/pekiFinalValidation.test.mjs` (9 Tests) und `tests/e2e/peki-final-validation.e2e.mjs`
(5 Browsertests).

### 3.5 Sicherheitswirkung der Korrekturen

- Keine Sicherheitsregel wurde gelockert: B-2, B-3, B-5, Distanzschutz, Einzellauf-Spitze, Taper und R-Pfad bleiben
  unverändert.
- BUG 1 und BUG 5 verhindern unbegründete Senkungen. Echte Rückgänge senken weiter: DEC-10K, B-52-rebuild,
  B-52-decline.
- BUG 3 hält die bestätigte Dosis ein: höchstens `weekCeiling` und nie mehr als vor dem Schritt plus Dosisänderung.
- BUG 4 erzwingt den bereits spezifizierten Check-in auch in der UI. Ohne Check-in bietet der Server nichts an.

## 4. Before/After der Goldens (keine pauschale Normalisierung)

| Golden | Geänderte Fälle | Kategorie | Ursache | Wirkung |
|---|---|---|---|---|
| Paket 2 (32 Fälle) | S-HM (3 Basiszeilen je Variante), DEC-10K (Planwerte) | Neuplanung behält Einheiten | BUG 3 | S-HM: Plan 178 → 198 min, Doku-Median 167 → 197; DEC-10K: Plan 82 → 90, Fenster vollständig; Entscheidungen unverändert |
| Paket 3 (43 Fälle, 41 Zusammenfassungszeilen) | S-HM, DEC-10K | Neuplanung | BUG 3 | S-HM: Ende 192 → 201 min; DEC-10K: wirksam 30/1x → 40/2x |
| | B-52-partial | Toleranz + Wochenerfüllung | BUG 2, BUG 5 | 2B: 45 → 56; P3: I 32/25 → E 77/38 (E erstmals 04.10.2027). Jede 3. Woche fällt ein lockerer Lauf aus, sonst voll erfüllt: keine Senkung mehr |
| | B-52-stagnant (2B) | Senkungsschwelle | BUG 1 | 60/20 → 70/30: gekürzte, aber regelmässige Läufe senken nicht mehr unter 80 % |
| | B-52-rebuild | Rückgang erkannt, Aufbau wirksam | BUG 1, 2, 5 | 2B-Referenz: 55/30 → 36/18 (drei 60-%-Wochen, einmalige statt zweistufige Senkung; 2B hat keinen P3-Aufbau). P3 integriert: 37/19 30/1x → 45/19 45/2x |
| | alle übrigen | – | – | unverändert; alle Zeilen 0 Regelverletzungen, 0 Server-Ablehnungen, 0 doppelte Evidenz, 0 ungeplante Einheiten |
| Paket 4 (16 Profile) | 10K-improved | Annäherung an die Referenz | §3.2 | 08.03. zusätzlicher Schritt `APPROACHING_REFERENCE` (5:05 → 5:00); der spätere Schritt nach 48:30 wird durch `FASTER_STEP_RECENT` und dann den Taper gehalten |
| | 12 Profile | Neuplanung | BUG 3 | mehr geplante Minuten (z. B. HM-sub2 1331 → 1453 im Vorschaufenster), eine Qualitätseinheit mehr je Plan; höchster Wochenanteil fordernd ≤ 11 % (unverändert 24 % nur im Taper von 10K-improved, Bestand) |

## 5. Wiederaufbau-Analyse (B-52-rebuild / B-52-partial)

- **Ursache des Engpasses:**
  - Die kleinste Einheit der Bibliothek ist W04 mit 20 min (SW-P3-05 `minEasyMinutes`).
  - Bei kleinen Umfängen lässt die B-5-Wochendecke (Basis × 1,05) daher keine zweite Einheit zu: Nach einem Rückgang auf
    30 min bleibt es bei 1 × 30.
- **Was die Korrekturen ändern:**
  - B-52-rebuild erreicht integriert jetzt 45/2x (vorher 30/1x).
  - B-52-partial wird nicht mehr fälschlich gesenkt und erreicht E.
  - Ursache ist die korrekt umgesetzte Toleranz (BUG 2) und die Wochenerfüllung (BUG 5), nicht eine gelockerte Grenze.
- **Nicht geändert (Grundsatzentscheid, gesperrt):**
  - eine Aufteilung in kürzere Einheiten unter 20 min (Bibliotheksänderung);
  - eine höhere Wochendecke beim Wiederaufbau (MED-P3-1, +5 min);
  - ein beschleunigter Wiederaufbau (SW-P2-06).
  - Das sind fachliche Entscheide; sie bleiben gesperrt und sind unten als offene Freigaben gelistet.
- **Produktgrenze Profil 7 (Unterbrechung):**
  - Nach 3 Wochen Pause folgt der R-Pfad E → I.
  - Danach bleibt der Plan 70 min (3 × 20/30), bis Stufe I über Paket 3 wieder wächst.
  - Das ist konservativ und gewollt (AD-13), für einen erfahrenen Läufer aber langsam.

## 6. Integration aller vier Pakete und Backlog-Punkte

| Punkt | Prüfung | Ergebnis |
|---|---|---|
| P1 Long-Run-Ursprung ohne Marker | Code und Tests gelesen; Fall tritt im heutigen Anpassungsweg nicht auf (Revisionseintrag immer vorhanden) | kein neuer Befund, bleibt Backlog (nicht blockierend) |
| `nextDigest`-Maskierung | Testqualität, kein Produktfehler | bleibt Backlog |
| Neuplanung verliert Qualität / kürzt lockere Läufe | in HM-sub2, M-4:20 und short-history reproduziert | **behoben** (BUG 3) |
| Verkürzte Taperwoche mit konzentrierter Qualität | Bestand vor Paket 4, F6-Taper-Kalender entschieden | bleibt Produktgrenze (Backlog) |
| P2 ↔ P3 | Basisprüfung vor Progression; P3-Dosis wird in jede Neuplanung übernommen | 0 Konflikte in allen Simulationen |
| P3 ↔ P4 | 14-Tage-Abstand, keine Doppelsteigerung, Ablehnung blockiert nicht mehr | 0 `PACE_AND_LOAD_TOGETHER` |
| P1 ↔ P4 | Taper und Rennwoche schützen; keine wettkampfspezifische Einheit im Taper ohne bestehende Qualität | unverändert |
| Legacy-Pläne (1.x) | Upgrade-Pfad unverändert, nur Check-in-Felder in eigene Komponente verschoben | 36 bestehende PEKI-Browsertests grün |

## 7. Validierung (Tests und Simulationen)

Alle Läufe lokal auf dem finalen Stand; CI-Ergebnisse siehe PR.

| Prüfung | Ergebnis |
|---|---|
| Unit-Suite (`npm test`) inkl. 756-Fall-Matrix, 952-Fall-B-5-Simulation, P1-Tests, Server-/Revisions-/Manipulationstests, Legacy-Regressionen, Golden-Vergleiche P2/P3/P4 | siehe PR-Bericht (alle grün) |
| `tests/pekiFinalValidation.test.mjs` | 9/9 (Stand Review-Head `6b84ea7`; aktuell 13, siehe §14) |
| tsc (app, shared, node) | ohne Fehler |
| Vite-Build | erfolgreich |
| Deno-Check der Edge Functions | in CI (`peki-checks.yml`); lokal kein Deno installiert |
| Supabase-Integrationstests | in CI (unverändert, keine SQL-Änderung) |
| P2-Simulation (32 Fälle) | 0 Regelverletzungen |
| P3-Simulation (43 Fälle) | 0 Regelverletzungen, 0 Server-Ablehnungen, 0 doppelte Evidenz, 0 ungeplante Einheiten |
| P4-Simulation (16 Profile, je mit Kontrolllauf ohne P4) | 0 Regelverletzungen, keine zwei Qualitätseinheiten pro Woche |
| 10 Gesamtplan-Simulationen | 0 Regelverletzungen (Dokument- und Planinvarianten jede Woche geprüft) |
| Browser: `peki-final-validation.e2e.mjs` | 5/5 |
| Browser: bestehende PEKI-Specs (scientific, peki, package1, running-first) | 36/36 |

## 8. Browser- und UI-Validierung (synthetisch entsperrter Kontext)

- **Testumgebung:** Der Planstand wird über den echten Serverpfad nachgespielt (`tests/e2e/support/scientificReplay.mjs`)
  und in den Supabase-Testdouble geladen. Server- und Seitenuhr stehen auf dem nachgespielten Montag.
- **Gesperrter Zustand:** ohne Freigaben keine P2-, P3- oder P4-Karte, auch nicht auf einem nachgespielten
  wissenschaftlichen Plan.
- **P3 (DE, 320/360/390 px):**
  - Ohne Check-in erscheint ein Hinweis und keine Vorschau.
  - Nach dem Check-in folgt «Wochenumfang etwas erhöhen».
  - Die Vorschau speichert nichts; die Bestätigung speichert `develop_volume` (135 → 140 min).
- **P3 Ablehnung (EN, 390 px):** Keine Einheit ändert sich; die Ablehnung wird dokumentiert.
- **P4 (DE, 360 px):** Datenbasis und Tempobereiche sind sichtbar; die wettkampfspezifische Vorschau lässt sich
  bestätigen.
- **P4 Ablehnung (EN, 320 px):**
  - Die Ablehnung wird dokumentiert, es gibt keine wettkampfspezifischen Einheiten.
  - Der Ablehnungsgrund wird angezeigt.
  - Danach bietet die P3-Karte den Umfangsschritt an (§3.3 im Browser).
- **Überlauf:** kein horizontaler Überlauf bei 320, 360 und 390 px, auch mit geöffnetem Check-in und geöffneter
  Vorschau.
- **Kein Redesign:** Nur die bestehende Check-in-Komponente wurde wiederverwendet und zwei Hinweistexte (DE/EN)
  ergänzt.

## 9. 10 praktische Gesamtplan-Simulationen

- **Quelle:** `docs/scientific-training/repro-final/final-plans.mjs`; Ausgabe in `final-plans-output.txt` und
  `final-plans-results.json`.
- **Ablauf:** Jede Woche laufen über den Server Basisprüfung, Pace-Prüfung (oder Ablehnung) und Progression (oder
  Ablehnung).
- **Abweichungen:** normale Abweichungen deterministisch (siehe §2).
- **Keine Garantie:** weder für Verbesserung noch für Verletzungsfreiheit.

| Profil | Start | Verlauf Wochenminuten (d = Entlastung, t = Taper) | Entwicklung | Tempi Ende | Zielbewertung |
|---|---|---|---|---|---|
| 1 Anfänger 5 km | I, 55 min, 2 Läufe, LR 30 | 55 70 40d 70 … 71 … 50 25t | Frequenz 2 → 3; LR 30 → 31 (Distanzschutz); 2 × Reduktion nach B-2-Signal (Einzellauf > l30 × 1,1) | locker 8:20–8:55 | keine Zielzeit |
| 2 Anfänger Marathon (langfristig) | I, 55 min | 55 70 … 72 … 73 | stabil 70–73 min, LR bis 33; bleibt I | locker 8:20–8:55, Wettkampf nach Gefühl | nicht beurteilbar |
| 3 Erfahren 10 km (lehnt `race_specific` ab) | E, 135 min, 3 Läufe, LR 60 | 135 135 105d 140 … 136 34 75t | Ablehnung bleibt bestehen; Umfang +5 in derselben Woche | Basis 5:15, Wettkampf 5:04–5:20 | plausibel, Schätzung 0:52 |
| 4 HM unter 2 h (P3-Ablehnung in Woche 3 vorgesehen; an diesem Montag lag kein Schritt vor, die Ablehnung wurde serverseitig abgewiesen) | E, 190 min, 4 Läufe, LR 80 | 190 180 160d 190 … 194 70 105t | 3 × Umfang, 1 × `race_specific`, 1 × `faster`; Qualität jede Woche | Basis 5:26, Wettkampf 5:37–5:54 | plausibel, 1:59 |
| 5 Marathon 4:20 | E, 240 min, LR 105 | 240 230 195d 245 … 238 148 168t 105t | LR 105 → 110; 1 × Reduktion nach B-2-Signal; `faster` nach 2:01-HM | Basis 5:31 | nicht beurteilbar (Marathon) |
| 6 kurze App-Historie | X, 205 min (selbst angegeben 240) | 205 195 175d 205 205 165 … 163 113 80 | Selbstangabe durch Beobachtung ersetzt: aktuell 162 (2B-Entscheid) | Basis 5:06 | nicht beurteilbar |
| 7 Unterbrechung + Wiederaufbau | E, 190 min | 190 … 140 95d 70 70 70 55d … | 3 Wochen Pause → R → I, danach 70 min | Basis 5:43 | nicht beurteilbar |
| 8 schlechte Verträglichkeit | E, 135 min | 135 … 140 138 133 103d 131 … | negative Wochen halten Pace und Umfang; Reduktion nach B-2 | Basis 5:15 | plausibel, 0:52 |
| 9 deutliche Verbesserung | E, 135 min | 135 … 138 … 136 34 75t | Tempi 5:15 → 5:00 in begrenzten Schritten | Basis 5:00, Wettkampf 4:50–5:04 | plausibel, 0:49 |
| 10 ehrgeiziges Ziel (3:45 bei HM 2:02) | E, 240 min | 240 230 195d 245 … 243 198 168t 105t | LR 105 → 110; keine Senkung mehr (BUG 5) | Basis 5:37 | nicht beurteilbar (Marathon) |

Beispielwochen, Bestätigungen, Ablehnungen und Haltegründe je Profil stehen in `final-plans-output.txt`.

## 10. Grenzen (akzeptierte Produktgrenzen, keine Fehler)

1. **Anfänger wachsen langsam.**
   - Grund: Distanzschutz (MED-P3-2 offen) und Einzellauf-Spitze l30 × 1,1 (MED-P3-3 offen).
   - Folge: Profile 1/2 bleiben bei rund 70 min und LR 30–33; ein +10-%-Long-Run löst eine B-2-Reduktion aus.
   - Mit MED-Freigaben wäre mehr Entwicklung möglich (P3-MED-Variante der P3-Simulation).
2. **Selbstangabe gegen Beobachtung (Profil 6):** Die dokumentierte App-Historie ersetzt eine höhere Selbstangabe
   (entschieden in 2B).
3. **Wiederaufbau nach Unterbrechung:** konservativ (R-Pfad, B-5, W04 ≥ 20 min); siehe §5.
4. **Taperwoche mit nur einem Lauf** kann eine Qualitätseinheit sein (Bestand).
5. **Marathon:** Ohne geeignete Referenz gibt es keine wettkampfspezifische Steuerung, die Zielbewertung bleibt «nicht
   beurteilbar».
6. **Abgebrochene Resultat-Vorschau:** Wer eine `faster`-Vorschau zu einem neu eingegebenen Resultat abbricht, speichert
   das Resultat nicht.
7. **Höhenmeter, Hitze, Untergrund** fliessen nicht in die Bewertung einer Leistung ein.
8. **Simulation:** Die Sim führt die Reduktionen des adaptiven Pfads (`REDUCE_VIA_ADAPTATION`) nicht selbst aus;
   P3/P4 halten korrekt.

## 11. Offene Freigaben (keine Selbstfreigabe)

| Bereich | Offen |
|---|---|
| SW Paket 2 | SW-P2-01 … SW-P2-11 (inkl. SW-P2-04: neuer Wert 0,80 und neue Messgrösse Wochenerfüllung; SW-P2-06 beschleunigter Wiederaufbau) |
| SW Paket 3 | SW-P3-01 … SW-P3-11 (inkl. SW-P3-06 Long-Run-Regel §3.1, SW-P3-11 Toleranz §3.4) |
| SW Paket 4 | SW-P4-01 … SW-P4-06 (inkl. Annäherungsschritt §3.2 unter SW-P4-04, Ablehnungsregel §3.3 unter SW-P4-06) |
| MED | MED-P3-1 (+5 min Wochendecke), MED-P3-2 (Long Run ohne km-Deckel), MED-P3-3 (Toleranz gegen B-2), MED-P4-1 (mehr Intensität) |
| Foundation | `basis_rebasing`, `beginner_plan`, `pace_from_reference`, `race_specific_quality`, `goal_time_check` und ihre Voraussetzungen |
| Volltextprüfung | Paket 1: Q1–Q19 nur Abstract (PubMed/PMC/Springer damals nicht lesbar); Paket 4: neue Quellen nur Suchergebnis/Kurzfassung. **In dieser Validierung wurde keine Quelle im Volltext gelesen und keine neue Literatur recherchiert.** |
| Produkt | Wiederaufbau-Grundsatz (§5), rollierende 7-Tage-Grenze, Bibliothek < 20 min, Verhalten bei abgebrochener Resultat-Vorschau |
| Technisch | Edge Function `peki-scientific` vor einer Aktivierung neu deployen (importiert alle geänderten Module); gemeinsamer Übersichtsabruf der Karten (Nachlauf) |

## 12. Aktivierungsvoraussetzungen

1. Alle Freigaben aus §11 (SW, MED, Foundation, Volltext).
2. `PACKAGE2_DRAFT` / `PACKAGE3_DRAFT` / `PACKAGE4_DRAFT.status` und die Scientific-Policy per gesondertem Entscheid
   umstellen. Heute sind alle gesperrt.
3. Edge Function `peki-scientific` deployen (heute v5, Stand vor dieser Validierung). `peki-adaptive` ist nicht
   betroffen.
4. Keine Migration nötig; es sind keine SQL- oder Schemaänderungen enthalten.

## 13. Deployment- und Pilotreihenfolge (Vorschlag, nichts davon ausgeführt)

1. Review (Codex) dieses PR, Befunde beheben, Merge nach Freigabe.
2. Vercel-Produktionsdeployment abwarten. Scientific bleibt aus, sichtbar ändert sich für Nutzer nichts.
3. Fachliche Freigaben (§11) einholen und dokumentieren.
4. `peki-scientific` deployen (eigener Schritt), Versionen prüfen.
5. Pilot nur für einzeln freigeschaltete Testkonten: Modus `pilot`, Grant, Opt-in. Erst Paket 2, nach zwei Wochen
   Paket 3, danach Paket 4. Je Stufe Simulationen und Rückmeldungen prüfen.
6. `PEKI_AUTO_APPLY_ENABLED` bleibt aus (separate Freigabe nach CLAUDE.md §5).

## 14. Nachtrag: P1-Korrekturen nach dem unabhängigen Gesamtreview

Review-Head `6b84ea793a5d7f8a69a35ae4dc967512aecb2162`: keine P0, zwei P1, ein P3 (Dokumentation). GO für den deaktivierten
Merge, NO-GO für Pilot und Aktivierung. Alles bleibt gesperrt; keine Freigabe wurde erteilt.

### 14.1 P1 – Evidenz für eine Frequenzsteigerung

- **Reproduktion (Server):** zwei Wochen mit je zwei geplanten 20-min-Läufen und je einem absolvierten Lauf ergaben eine
  bestätigungsfähige Steigerung auf 3 × 20 min. Der Fehler bestand auf drei Wegen:
  - Frequenzachse der Progressionsentscheidung;
  - Rückführung in den Korridor (`CORRIDOR_RETURN`);
  - Startdosis (`START_DOSE_DOCUMENTED_FREQUENCY`), solange noch keine Paket-3-Dosis bestätigt ist.
- **Ursache:** Die praktische Toleranz (SW-P3-11, höchstens eine ausgelassene Einheit) galt auch als Frequenzevidenz.
- **Korrektur:** Die Frequenzevidenz wird getrennt beurteilt (`frequencyEvidence` in `evidence.ts`).
  - Nötig sind die letzten 2 regulären Wochen seit dem letzten Schritt (nach einer Reduktion 4, unverändert). In jeder
    ist jede geplante Einheit absolviert, bewertet und verträglich, und es sind mindestens so viele Einheiten wie in der
    aktuellen Dosis.
  - Die Startdosis braucht weiterhin keine Evidenzwochen. Sie fügt aber keinen Lauf hinzu, wenn unter den letzten zwei
    regulären Planwochen eine unvollständig oder unverträglich war.
  - Andere Achsen behalten die praktische Toleranz. B-5, Distanzschutz und Evidenzverbrauch sind unverändert.
- **Server-Validierung (`p3_frequency_evidence`):** Der Validator berechnet die Bedingung aus dem vorherigen Plan neu und
  verlässt sich nicht auf die Angaben im Eintrag. Die benannte Evidenz muss genau den unverbrauchten Einheiten dieser
  Wochen entsprechen. Die Prüfung gilt für jeden zusätzlichen Lauf, unabhängig vom Entscheidungsnamen.
- **Folge im reproduzierten Fall:** Statt des dritten Laufs kann die Korridor-Rückführung weiterhin die Dauer anheben
  (2 × 20 → 2 × 30 min, höchstens die dokumentierte Basis). Das ist die bestehende Toleranz der Umfangsachse.

### 14.2 P1 – Veraltete Vorschau nach einer Check-in-Änderung

- **Reproduktion (Browser):** Vorschau mit positivem Check-in, danach Beschwerden oder medizinischer Stopp. Die alte
  Vorschau blieb sichtbar und bestätigbar (Legacy-Upgrade, Planprüfung und Rücknahme).
- **Korrektur (`PekiPlanUpgradeCard`):**
  - Jede Check-in-Änderung verwirft Vorschau, Request-ID, Vorschläge und Meldung.
  - Die verspätete Antwort einer früheren Anfrage wird verworfen (`usePreviewTicket`), auch wenn inzwischen eine neuere
    Anfrage läuft.
  - Während einer laufenden Bestätigung ist der Check-in gesperrt. Diese Anfrage lässt sich nicht mehr zurückziehen;
    angezeigt wird das gespeicherte Ergebnis.
- **P3- und P4-Karte:** Die sofortige Invalidierung funktionierte. Eine verspätete Antwort stellte die alte Vorschau aber
  auch dort wieder her (im Browsertest reproduziert). Beide Karten nutzen jetzt denselben Schutz.
- **Server-Architektur geprüft:** Keine zusätzliche Invalidierung alter Request-IDs.
  - Eine verworfene Request-ID wird vom Browser nie mehr gesendet, wie bei «Abbrechen».
  - Sie ist an das Konto gebunden, läuft nach 30 min oder am Tagesende ab und wird nach jeder Planänderung abgelehnt (CAS).
  - Eine serverseitige Rücknahme wäre eine neue Funktion mit Migration.

### 14.3 Simulationen und Goldens

| Simulation | Ergebnis |
|---|---|
| Paket 2 (32), Paket 4 (16) | byte-identisch, 0 Regelverletzungen |
| Paket 3 (43) | nur DEC-10K/P3 geändert; 0 Regelverletzungen, 0 Server-Ablehnungen, 0 doppelte Evidenz |
| B-52, -variance, -rebuild, -partial (und -poor, -break, -stagnant) | unverändert |
| 10 Gesamtpläne | alle Pläne und Schritte unverändert; nur in einem Profil (7) wechselt 3 × der Haltegrund von `FREQUENCY_UNITS_BELOW_MINIMUM` zu `FREQUENCY_NOT_COMPLETED` |

DEC-10K/P3 (lässt jede Woche den Long Run aus):

- Am 22.02.2027 folgt auf die gesenkte Basis kein zweiter Lauf mehr, weil die Wochen davor unvollständig waren. Die Dosis
  ist 30/1x statt 40/2x.
- Nach zwei vollständigen Wochen folgt am 22.03.2027 die Steigerung auf 40/2x.
- In der Rennwoche führt das bestehende Belastungssignal auf die vorherige Dosis zurück (Ende 30/1x statt 40/2x, 4 statt 2
  bestätigte Schritte). Die gespeicherte Basis am Ende ist gleich (I 87/48, wirksam 40/30).

### 14.4 Tests

- `tests/pekiFinalValidation.test.mjs`: 9 Tests am Review-Head, 4 neue Frequenztests, jetzt **13**.
- `tests/e2e/peki-scientific.e2e.mjs`: 9 neue Browsertests (4 zu §14.2, 5 zu §14.5; jetzt 24).
- `tests/e2e/peki-final-validation.e2e.mjs`: 3 neue Browsertests (1 zu §14.2, 2 zu §14.6; jetzt 8).
- Gegenprobe: Die 9 Tests zu §14.1 und §14.2 schlagen mit dem Code des Review-Heads fehl, die 5 Tests zu §14.5 mit
  `5d08a9c`, die 2 Tests zu §14.6 mit `6c8dabe`.

### 14.5 Plan-Assistent (Neuerstellung)

- **Reproduktion (Browser, `5d08a9c`):** Neben der fertigen Vorschau blieb der Check-in bearbeitbar. Nach Beschwerden,
  medizinischem Stopp oder Erschöpfung war die alte Vorschau weiter bestätigbar; auch eine verspätete Antwort zeigte sie an.
- **Ursache:** `PekiPage` verwarf `pendingPlan`/`pendingRequestId` bei einer Check-in-Änderung nicht und ordnete Antworten
  keiner Anfrage zu.
- **Korrektur:** derselbe Mechanismus wie in den Karten (`usePreviewTicket`).
  - Check-in, übliche Erholung und Einschränkung verwerfen die Vorschau; alle drei wertet die Sicherheitsprüfung des
    Servers aus.
  - Eine neue Anfrage, Abbrechen, erneutes Bearbeiten und Speichern machen ältere Antworten wirkungslos.
  - Während einer laufenden Bestätigung sind diese Felder und «Vorschau» gesperrt.
- **Unverändert:** Legacy-Assistent (Engine 1.1.0), Server, Regeln und Freigaben.

### 14.6 Nachreview: Check-in-Sperre in der P3- und P4-Karte (P2, erledigt)

- **Befund (unabhängiges Codex-Nachreview, Head `6c8dabe`):** keine P0/P1, ein P2. In der P3- und P4-Karte blieb der
  Check-in während einer laufenden Bestätigung bearbeitbar. GO für den deaktivierten Merge, NO-GO für Pilot und Aktivierung.
- **Korrektur:** `disabled={saving}` an `PekiCheckInFields` in beiden Karten, wie in `PekiPlanUpgradeCard`.
- **Browsertest je Karte:** verzögerte Bestätigung, Felder gesperrt, genau eine Bestätigungsanfrage, danach wieder
  bearbeitbar.
- **Unverändert:** Trainingsregeln, Serverlogik, Simulationen, Goldens und Freigaben.
