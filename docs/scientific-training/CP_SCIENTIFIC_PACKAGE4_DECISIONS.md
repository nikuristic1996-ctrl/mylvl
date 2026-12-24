# Coach Peki – Paket 4: Leistungsoptimierung und wettkampfspezifische Trainingssteuerung

Status: **vollständig integriert, gesperrt.** Paket 4 läuft über den Scientific-Planer, den autoritativen Server
(Vorschau → Bestätigung/Ablehnung, CAS, Idempotenz, Replay), die Revisionsvalidierung und eine Coach-Peki-Karte (DE/EN).
Produktiv ist nichts freigegeben (`PACKAGE4_DOCUMENTED_APPROVALS` ist leer, `PACKAGE4_DRAFT.status = "draft"`). Keine
Migration, kein Deployment, keine Pilotaktivierung. Scientific bleibt `off`. Alle Werte sind Vorschläge von Coach Peki,
**keine wissenschaftliche oder medizinische Freigabe**.

Basis: `main` d212df6 (Paket 3). Bausteine: `pace_from_reference`, `race_specific_quality`.

Artefakte: `shared/domain/peki/scientific/package4Core.ts` (Regeln), `package4.ts` (Prüfung, Vorschauen, Übersicht),
`src/features/peki/PekiPacingCard.tsx`, `tests/pekiPackage4.test.mjs`, `tests/pekiPackage4Sim.test.mjs`,
`docs/scientific-training/repro-package4/` (Simulation und Golden-Dateien).

Kennzeichnung: **[E]** Evidenz · **[K]** verbreitete Coaching-Methode · **[P]** Produktheuristik · **[O]** offene
Fachentscheidung.

## 1. Ausgangslage

- Ein Tempo gab es nur für lockere Läufe (beobachteter Bereich) und für Wettkampftempo-Einheiten mit einer Referenz über
  genau die Zieldistanz. Alle anderen Einheiten hatten nur RPE.
- W18–W21 (Wettkampftempo) waren in der Bibliothek vorhanden, wurden ohne Referenz über die Zieldistanz aber nie gewählt.
- Eine neue Leistung hatte keinen geregelten Weg in den bestätigten Plan.
- Paket 1 liefert die Zielzeitprüfung, Paket 2 Basis und Aufbau, Paket 3 die Belastungssteigerung.

## 2. Funktionale Lücken und Lösung

| Lücke | Lösung |
|---|---|
| Keine individuellen Tempi je Einheitstyp | Bereiche für sieben Einheitstypen aus **einer** bestätigten Leistung (§5) |
| Datenqualität ohne Rangfolge | Leistungsklassen und Ausschlussgründe (§4) |
| Keine leistungsabhängige Entwicklung | Sieben nachvollziehbare Schritte, immer mit Vorschau und Bestätigung (§7) |
| Keine wettkampfspezifische Steuerung | Austausch der einen Qualitätseinheit in der spezifischen Phase (§6) |
| Tempo und Umfang konnten gleichzeitig steigen | Gegenseitiger Abstand mit Paket 2 und 3 (§8) |

## 3. Wissenschaftliche Grundlagen

Vorhandene Quellen (Q11–Q18, Riegel) wurden zuerst genutzt; ergänzt wurde nur, was fehlte. Die neuen Quellen wurden auf
Ebene von Suchergebnis und Kurzfassung geprüft, nicht im Volltext. Das ist vor einer Freigabe nachzuholen.

| Aussage | Einordnung | Quelle |
|---|---|---|
| Leistungen über verschiedene Distanzen folgen näherungsweise einem Potenzgesetz; der Fehler wächst mit dem Distanzverhältnis | [E], Modell | Riegel 1981 (Q11/Q12) |
| Marathonleistung von Freizeitläufern wird aus kurzen Distanzen überschätzt | [E], Beobachtung | Vickers & Vertosick (Paket 1) |
| Marathontempo im Mittel bei 84,8 % der Critical Speed (SD 13,6 %-Punkte), grosse Streuung | [E], Beobachtung | Smyth & Muniz-Pumares 2020, PMC7664951 |
| Überwiegend niedrige Intensität ist bei Marathonläufern die häufigste Verteilung; daraus folgt keine feste Quote je Woche | [E], Beobachtung | Muniz-Pumares et al. 2024, https://uhra.herts.ac.uk/id/eprint/11487/ |
| 14 Tage ohne Training können Leistungsmerkmale verändern | [E], kleine Studien | https://pubmed.ncbi.nlm.nih.gov/1487339/, https://pubmed.ncbi.nlm.nih.gov/10966148/ |
| «Schwellentempo ≈ Tempo über rund eine Stunde» | [K] | keine Messung der Schwelle |
| Alle Zonenfaktoren, Abschläge, Schrittgrössen und Abstände | [P] | kein Nachweis für genau diese Zahlen |

Coach Peki leitet daraus **keine** VO2max, keine Laktatschwelle und keine Herzfrequenzzonen ab.

## 4. Datenhierarchie (SW-P4-01)

| Rang | Klasse | Bedingung |
|---|---|---|
| 1 | Dokumentierte Wettkampfleistung | Eintrag «Wettkampf» **und** aufgezeichneter Lauf am selben Tag (Distanz −1 bis +4 %, Zeit ±3 %) |
| 2 | Dokumentierter Leistungstest | Eintrag «Test» und passender aufgezeichneter Lauf |
| 3 | Selbst eingetragene Wettkampfleistung | nur der Eintrag; Tempi 1 % langsamer, kleinere Schritte |
| – | Normale Trainingsaktivität | nie eine Referenz, auch wenn sie schnell war |
| – | Test ohne Aufzeichnung, Eintrag ohne Art | nicht nutzbar |
| – | Älter als 56 Tage | nicht mehr nutzbar |
| – | Vor einer Pause ab 14 Tagen | nicht mehr nutzbar |

- «Dokumentiert» heisst: Ein aufgezeichneter Lauf passt zum Eintrag. Es heisst nicht «verifiziert» (Paket-1-Entscheid).
- Es zählt die beste Klasse der letzten drei Wochen, darin die neueste Leistung.
- **Widerspruch:** weicht eine Leistung innerhalb von 21 Tagen um mehr als 3 % (gleiche Distanz) oder 5 % (andere
  Distanz) ab, zählt die besser belegte, bei gleicher Klasse die langsamere. Ein nur eingetragener, widersprochener Wert
  bleibt auch dann ausgeschlossen, wenn die bessere Leistung später veraltet.
- **Keine Referenz:** keine Tempozahlen aus Leistungen. Der beobachtete lockere Bereich und RPE steuern weiter. Es gibt
  keinen Testzwang.

## 5. Pace-Berechnung (SW-P4-02, SW-P4-03)

Eine einzige Kennzahl: das Tempo, das der Läufer rund 60 Minuten halten könnte (**Basis**), per Riegel (1,06) aus einer
Leistung. Alle Bereiche sind Vielfache dieser Basis, nach aussen auf 5 s gerundet.

| Einheit | Faktor zur Basis | Bibliothek | Beispiel 10 km 52:00 |
|---|---|---|---|
| Regenerationslauf | 1,25–1,45 | W06 | 6:30–7:40 |
| Lockerer Dauerlauf | 1,12–1,32 | W04, W05 | 6:00–6:30 |
| Langer Lauf | 1,14–1,34 | W07–W10 | 6:00–6:40 |
| Zügiger Dauerlauf (Steady) | 1,07–1,14 | W22 | 5:35–6:00 |
| Tempodauerlauf | 1,02–1,06 | W12 | 5:20–5:35 |
| Schwelle | 1,00–1,04 | W13, W14, W23 | 5:10–5:30 |
| Intervalle | 0,97–1,01 × abgeleitetes 5-km-Tempo | W15–W17 | 4:50–5:05 |
| Wettkampftempo | abgeleitet, ±2,5 % | W18–W21 | 5:04–5:20 |

- Es wurde **kein** neuer Einheitstyp ergänzt. Gehpausen-, Strides-Einheiten und der Wettkampf erhalten kein Tempo.
- Der beobachtete lockere Bereich verengt den lockeren Bereich. Zu schnelle lockere Läufe werden nicht übernommen;
  Coach Peki weist darauf hin. Langsamere werden respektiert.
- Wettkampftempo höchstens **eine** Distanzstufe weit umrechnen: gleiche Distanz ohne Abschlag, eine Stufe 2 %, Halb-
  marathon → Marathon 5 %. Aus 5 km entsteht nie ein Halbmarathon- oder Marathontempo.
- Ein Tempo gilt nur bis 56 Tage nach der Leistung. Spätere Einheiten zeigen RPE, bis eine neue Leistung bestätigt ist.
- **Die Zielzeit geht nirgends in die Berechnung ein** (Test: vier Zielzeiten, identische Tempi).

## 6. Wettkampfspezifische Steuerung (SW-P4-05, MED-P4-1)

In regulären Wochen der spezifischen Phase wird die **eine** vorhandene Qualitätseinheit zielspezifisch:

| Ziel | Einheit | Arbeit | Charakter |
|---|---|---|---|
| 5 km | W18, 4×2 min | 8 min | kurz, RPE 7–8 |
| 10 km | W19, 3×4 min | 12 min | kontrolliert, RPE 6–7 |
| Halbmarathon | W20, 2×8 min | 16 min | nachhaltig, RPE 5–6 |
| Marathon | W21, 2×10 min | 20 min | kontrolliert, RPE 4–5 |

Voraussetzungen, alle nötig: Stufe E oder X, kein Aufbaumodus, keine zu kurze Vorbereitung, regelmässige Historie,
mindestens zwei vertragene Qualitätseinheiten, gültiges Wettkampftempo, beim Marathon ausreichende Ausdauerbasis nach
Paket 1. Sonst bleibt der Plan, wie er ist: Aufbau hat Vorrang.

Regeln: gleicher Tag, keine zusätzliche Einheit, keine längere Woche (eine längere Einheit wird durch einen kürzeren
lockeren Lauf ausgeglichen), Arbeit höchstens 15 % der Wochenminuten [P]. Deload-, Taper- und Wettkampfwochen sowie lange
Läufe bleiben unverändert.

**Intensitätsverteilung:** Coach Peki erzwingt keine 80/20-Quote. Die Karte trennt Gesamtdauer und tatsächlich fordernde
Arbeit (ohne Ein-/Auslaufen und Pausen). Unter vier Läufen pro Woche wird kein Anteil berechnet.

## 7. Leistungsabhängige Anpassung (SW-P4-04)

| Schritt | Auslöser | Wirkung |
|---|---|---|
| `start` | erste geeignete Leistung | Tempobereiche für offene Einheiten |
| `refresh` | neue Leistung im Bereich der Tagesform (1,5 % gleiche, 3 % andere Distanz) | Tempi gleich, neue Gültigkeit |
| `faster` | deutlich bessere Leistung | höchstens 3 % (dokumentiert) bzw. 2 % (eigene Angabe) je Schritt, mindestens 21 Tage Abstand |
| `record` | eine einzelne schwächere Leistung oder eine Verbesserung bei aktiver Sperre | nur gespeichert, Plan unverändert |
| `slower` | zwei schwächere Leistungen, oder eine, wenn die alte nicht mehr nutzbar ist | ohne Schrittgrenze |
| `suspend` | Unterbrechung ab 14 Tagen oder Stufe R | keine Tempovorgabe, RPE |
| `race_specific` | §6 erfüllt | §6 |
| `maintain` | sonst | nichts |

Es gibt keine automatische Anwendung. «Nicht jetzt» speichert nur die Ablehnung; in derselben Kalenderwoche folgt kein
neuer Vorschlag, ausser der Nutzer trägt selbst eine neue Leistung ein.

**Mehr Intensität (`faster`, `race_specific`) ist gesperrt bei:** nicht unauffälligem oder müdem Check-in,
Belastungssignal, negativem Feedback der letzten 14 Tage, geschützter nächster Woche, fälliger Basisänderung, Paket-3-
Schritt innerhalb von 14 Tagen, fehlendem MED-P4-1.

**Zielzeit:** Die Karte zeigt Zielzeit, aktuelle Schätzung (unveränderte Paket-1-Logik mit der heutigen Historie) und
Tempi getrennt. Ein ehrgeiziges Ziel bleibt stehen, trainiert wird auf aktuellem Niveau. Keine Garantie.

## 8. Technische Integration und Zusammenspiel mit Paket 1–3

- **Persistenz:** `plan.scientific.package4` im Plan-JSON. Keine Migration, keine neue Tabelle, kein neuer Endpunkt.
- **Server:** Vorschauarten `pace_update` (optional mit einer neuen Leistung, Whitelist und Plausibilität 2:30–15:00
  min/km) und `pace_reject` über den bestehenden Revisionspfad. Der Server bewertet und berechnet, der Browser zeigt an.
- **Tempo-Schritte** ändern nur Tempobereiche offener Einheiten ab dem nächsten Montag. Einheiten, Tage, Dauer und
  Qualitätsminuten bleiben gleich. **`race_specific`** tauscht gezielt aus, ohne Neuplanung des Plans.
- **Validator** (`validatePackage4Revision`): leitet Zonen, Wettkampftempo und Basis selbst nach und lehnt abweichende
  Tempi, Dosen, Referenzen, Zustände und vergangene Änderungen ab. Andere Einträge dürfen den Paket-4-Zustand nicht ändern.
- **Paket 1:** Zielzeit- und Kapazitätsprüfung werden wiederverwendet, kein zweites Modell.
- **Paket 2:** Eine fällige Basisänderung geht vor. Neuplanungen übernehmen die Tempi; bei Stufe R entfallen sie, unter
  Stufe E entfällt die Wettkampfspezifik.
- **Paket 3:** Steigt die Intensität oder wartet ein solcher Schritt auf den Entscheid, schlägt Paket 3 14 Tage keine
  Steigerung vor (`PACE_STEP_RECENT`, `PACE_STEP_FIRST`). Reduktionen bleiben immer möglich. Nach «Nicht jetzt» ist
  Paket 3 wieder frei.
- Ohne Paket-4-Zustand sind Planer und alle bestehenden Golden-Dateien unverändert.

## 9. Simulationsergebnisse

16 synthetische Profile, jedes zusätzlich ohne Paket 4, alles über Server-Vorschau und Bestätigung. **0 Regelverletzungen.**
Vollständig: `repro-package4/package4-sim-output.txt`.

| Profil | Vorher | Nachher |
|---|---|---|
| Anfänger 5 km (36:00) | nur RPE | locker 8:20–8:55; keine Qualität; 1591 min mit und ohne Paket 4 |
| Anfänger Marathon (5 km 36:00) | nur RPE | gleiche lockere Bereiche; **kein** Marathontempo; Plan unverändert |
| Erfahren 5 km (23:00) | W18×2 bereits im Plan | Tempi dazu, kein zusätzlicher Austausch |
| Erfahren 10 km (52:00) | W19×0 | W19×2; 2049 → 2031 min; fordernd 80 → 81 min |
| Halbmarathon < 2 h (10 km 54:30) | W20×0 | Wettkampftempo 5:44–6:01, nach 54:00 5:37–5:54; W20×1; fordernd 81 → 97 min |
| Marathon 4:20 (HM 2:02) | nur RPE | Wettkampftempo 6:14–6:33; keine Wettkampfspezifik (Ausdauerbasis fehlt) |
| Marathon erfahren (HM 1:45) | W21×0 | W21×2; fordernd 92 → 117 min, höchster Wochenanteil 8 % |
| Erfahren, 1 Woche App-Historie | nur RPE | Tempi aus eigener Angabe, 1 % vorsichtiger |
| Keine Referenz / veraltet | nur RPE | nichts ändert sich |
| Ziel 3:45 bei HM 2:02 | – | exakt dieselben Tempi wie bei Ziel 4:20 |
| Verbesserung 52:00 → 49:30 → 48:30 | Basis 5:15 | 5:05, sechs Wochen später 4:56 (je höchstens 3 %) |
| Verschlechterung 55:00, 55:30 | Basis 5:15 | erst gespeichert, dann 5:35 |
| 3 Wochen Pause | Basis 5:32 | ausgesetzt, nach neuem 10-km-Lauf (57:00) 5:43 |
| Schneller Trainingslauf / widersprüchliche Eigenangabe | Basis 5:15 | bleibt 5:15 |

Lesehilfe:
- Unterschiede der Gesamtminuten zum Lauf ohne Paket 4 entstehen, weil Paket 3 einen Schritt später steigert. Paket-4-
  Schritte selbst verlängern keine Woche.
- Der Wochenanteil von 24 % (10K-improved) betrifft eine verkürzte Taperwoche mit einem einzigen Lauf (8 von 33–34 min,
  W16). Diese Woche enthält schon der ursprüngliche Plan; sie ist kein Paket-4-Effekt.
- Die Läufer der Simulation bestätigen alles und vertragen alles. Die Simulation belegt Regelverhalten, **keine**
  Verletzungsfreiheit und keine Leistungssteigerung.

## 10. Offene SW-/MED-Freigaben

| ID | Gegenstand |
|---|---|
| SW-P4-01 | Hierarchie, Belegtoleranz, Umgang mit Widersprüchen |
| SW-P4-02 | Zonenfaktoren und Rundung |
| SW-P4-03 | Umrechnung und Abschläge des Wettkampftempos |
| SW-P4-04 | Tagesform, Schrittgrössen, Abstände, Pausenregel |
| SW-P4-05 | Wettkampfspezifische Einheiten, Voraussetzungen, 15-%-Grenze |
| SW-P4-06 | Koordination mit Paket 2 und 3 (14 Tage) |
| MED-P4-1 | Mehr Intensität (`faster`, `race_specific`): Ausschlussgründe und Hinweise |

Zusätzlich nötig: Foundation-Freigaben von `pace_from_reference` und `race_specific_quality` sowie deren Voraussetzungen.

## 11. Verbleibende Aktivierungsblocker

1. Die Freigaben aus §10 und die offenen Freigaben der Pakete 1–3.
2. Volltextprüfung der neuen Quellen (§3) durch die fachlich zuständige Person.
3. `PACKAGE4_DRAFT.status` und die Scientific-Policy bleiben bis zum gesonderten Entscheid gesperrt.

4. Die beiden P2-Befunde des unabhängigen Reviews (§11a): reproduzieren, bewerten und gegebenenfalls korrigieren.
5. Mobile Prüfung der Tempo-Karte bei 320 und 390 px in DE/EN (§11a).

Es ist kein technischer Blocker bekannt, der eine Migration erfordert.

## 11a. Unabhängiges Code-Review (Head c73f5fc) und Abschluss

- **Ergebnis:** GO für den Merge der deaktivierten Implementierung. NO-GO für Pilot und Aktivierung.
- Keine P0- oder P1-Blocker. Alle sechs CI-Workflows waren am Review-Head erfolgreich.
- In diesem PR gibt es keine funktionale Änderung mehr. Die Befunde sind Aktivierungsblocker.

**P2 – Unvollständige Übernahme einer Leistungsverbesserung**
- Beispiel: Eine Verbesserung von 10 km in 52:00 auf 49:30.
  - Der 60-Minuten-Pace-Index wird zunächst von 314,5 auf 305,1 s/km angepasst.
  - Die neue Referenz ergibt aber 300,3 s/km.
- Durch die `sameRef`-Prüfung kann die weitere Annäherung an die neue Leistungsreferenz ausbleiben.
- Vor der Aktivierung: gezielt reproduzieren, bewerten und gegebenenfalls korrigieren, mit Regressionstest.

**P2 – Konflikt zwischen Pace- und Umfangsprogression**
- Eine abgelehnte Pace-Empfehlung kann in der folgenden Kalenderwoche erneut erscheinen. Dadurch kann sie die
  Umfangsprogression aus Paket 3 wiederholt blockieren.
- Vor der Aktivierung: eine praxisnahe Prioritätsregel festlegen und durch einen Regressionstest absichern.
- Grundsatz: Der Läufer wird nicht zu einer Pace-Steigerung gedrängt, wenn er stattdessen seinen Umfang entwickeln
  möchte.

**P3 – Mobile Darstellung**
- Die neue Tempo-Karte zusätzlich bei 320 und 390 px in DE und EN prüfen.

**Fachlicher Freigabepunkt**
- Die Volltextprüfung der neu ergänzten wissenschaftlichen Quellen (§3) steht weiterhin aus.

**Einschränkungen des unabhängigen Reviews (nicht als bestanden darzustellen)**
- Die 16 Simulationsprofile wurden anhand der Implementierung und der erfolgreichen GitHub-CI-Logs geprüft, jedoch nicht
  unabhängig lokal ausgeführt.
- Die beiden P2-Befunde wurden anhand der Codepfade und Berechnungen identifiziert, jedoch noch nicht durch neue
  End-to-End-Tests reproduziert.
- Beide Prüfungen werden bei der abschliessenden Gesamtvalidierung nachgeholt.

**Edge Functions (Stand Merge)**
- `peki-scientific` bindet die geänderten Scientific-Module und `pekiEngine.ts` ein. Vor einer Aktivierung muss diese
  Funktion neu deployt werden; produktiv läuft weiterhin v5 mit Scientific `off`.
- `peki-adaptive` bindet `pekiEngine.ts` und `scientific/types.ts` ein. Dort ändern sich nur Typen (Union `paceBand.source`,
  `Package4PlanState`), ohne Laufzeitwirkung. Ein Redeploy ist nicht nötig, kann aber bei der nächsten regulären
  Aktualisierung mitlaufen.
- `award-activity` und `garmin-personal` sind nicht betroffen.

## 12. Nicht blockierender Backlog

Siehe `docs/TECHNICAL_BACKLOG.md`, Abschnitt «Coach Peki Paket 4: Nachlauf».

## 13. Nachtrag Gesamtvalidierung

Die beiden P2-Befunde aus §11a sind behoben, die mobile Prüfung (320/360/390 px, DE/EN) ist erledigt.

- **Annäherungsschritt:** `APPROACHING_REFERENCE` an dieselbe Referenz unter den bestehenden Grenzen (SW-P4-04,
  Entwurf).
- **Abgelehnte Steigerung:** bleibt bis zu einer neueren Leistung bestehen (`DECLINED_BY_RUNNER`) und blockiert Paket 3
  nicht (SW-P4-06, Entwurf).
- **Golden-Änderungen:**
  - 10K-improved: zusätzlicher Annäherungsschritt am 08.03.;
  - 12 Profile: mehr geplante Minuten, weil Neuplanungen ihre Einheiten behalten (BUG 3).
- **Check-in:** Die Karte sendet jetzt einen Check-in mit; ohne ihn bietet der Server keine Steigerung an.
- **Offen:** Volltextprüfung und alle Freigaben aus §10.
- Details: [CP_SCIENTIFIC_FINAL_VALIDATION.md](CP_SCIENTIFIC_FINAL_VALIDATION.md).
