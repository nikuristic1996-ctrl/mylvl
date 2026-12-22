# Coach Peki – Phase 9.5d.8b.4a.1: Finale technische Spezifikation B-2 (keine Belastungserhöhung in Entlastung und Taper)

> **Status:** Revision 3 (Running Only). Revision 2 entstand nach dem unabhängigen Review des Heads `c3c13f7`; Revision 3
> setzt nur den verbindlichen PO-Scope-Entscheid «Running Only» um ([Scope-Dokument](CP_SCIENTIFIC_RUNNING_ONLY_SCOPE.md)):
> §5 Kalender, R-3, K2(d), `B2Context.calendarHard`, E-K1 und die betroffenen Matrixfälle. Alle anderen akzeptierten
> B-2-Regeln bleiben unverändert. Implementierungsreif formuliert, **nicht umgesetzt**. Alle Tests in §8 sind
> **geplant**, keiner ist implementiert.
>
> **Was dieses Dokument nicht tut:**
> - keine produktive Codeänderung, keine Implementierung von B-2 oder B-4;
> - keine Änderung an F6, B-3, B-5 oder an der akzeptierten wissenschaftlichen Fachvorlage;
> - keine neuen Trainingsparameter, Gewichtungen, Intensitätshierarchien oder Schwellen;
> - keine Migration, keine Änderung der Engine-Version 2.0.0, keine Änderung des Rollout-Modus;
> - keine SW-, MED- oder PO-Freigabe, kein Merge, kein Deployment, keine Pilotaktivierung.
>
> **Basis:** `main` = `9e7d2df46844b1a09a067b622f70ff4a8becead3`; alle Zeilenangaben beziehen sich auf diesen Stand.
> Migration der Serverpfade: `supabase/migrations/20261220184835_peki_scientific_server_9_5d5.sql` («Migration 9.5d5»).
>
> **Ersetzt** §4 (B-2) der [Spezifikation 8b.4a](CP_SCIENTIFIC_9_5D8B4A_F6_B2_SPEC.md); deren F6-Teile bleiben gültig.

### Belege und ihre Art

| Kürzel | Bedeutung |
|---|---|
| **[R]** | **reproduzierter bestehender Fehler oder reproduziertes Verhalten**: echter Codepfad auf `main`, Skript zweimal byte-identisch ausgeführt |
| **[D]** | **tatsächlich ausgeführter Diagnosevergleich**: echte Engine-Ausgaben oder echte Bibliothek, verglichen mit einer Messgrösse |
| **[M]** | **analytisches Modell**: im Diagnoseskript nachgebaute, vorgeschlagene Regel; nicht produktiv |
| **[V]** | **vorgeschlagene zukünftige Regel** (dieses Dokument) |
| **[T]** | **noch nicht implementierter Test** (§8) |
| **[U]** | **nicht unabhängig überprüfte Behauptung** |

Skripte (lesen nur, schreiben nichts ausser stdout, verändern keine Engine-Datei):
- [`repro-9-5d8b4a1/review-corrections-check.mjs`](repro-9-5d8b4a1/review-corrections-check.mjs) →
  [`review-corrections-results.json`](repro-9-5d8b4a1/review-corrections-results.json) (neu; zweimal ausgeführt, identisch);
- [`repro-9-5d8b4a1/load-vector-check.mjs`](repro-9-5d8b4a1/load-vector-check.mjs) →
  [`load-vector-results.json`](repro-9-5d8b4a1/load-vector-results.json) (unverändert, erneut identisch reproduziert);
- B-2-Befund im Längsschnitt: [`repro-9-5d8b4a/progression-results.json`](repro-9-5d8b4a/progression-results.json).

---

## 0. Kurzfassung

| Punkt | Ergebnis |
|---|---|
| **Scope (E-4)** | Jede belastungserhöhende Änderung an einem geschützten Tag (Entlastung, Taper, Rennen) wird verhindert, auf jedem Weg: Dauer, Wiederholungen, Wiederholungslänge, Pausen, Intensität/Zone, Pace-Band, RPE, anspruchsvollere Vorlage, zusätzliche Einheit, Verlagerung, kombinierte Revision. |
| **Vergleichsregel (neu)** | **Konservative Übergangsregel** statt universellem Belastungsvektor: An geschützten Tagen sind nur sechs strukturell definierte Übergänge zulässig (unverändert, Entfernung, autoritative Sicherheitsersetzung, belegte Rückstufung in der Vorlage, kürzerer Long Run, Undo bis zur Planreferenz). Alles andere ist «Erhöhung» oder «nicht vergleichbar» und wird abgelehnt (§2.3). |
| **Distanz (P1-1)** | Keine eigene Lastkomponente mehr. Distanz- und Pace-Bänder müssen exakt dem deterministischen Aufbau aus Vorlage, Variante und unveränderlicher Plan-Pace entsprechen; fehlende Werte werden nie als 0 behandelt (§2.4). |
| **Beleg Sicherheitsersetzungen** | **[D]** 1 487 tatsächlich instanziierte Reduktionen (12 Profile, 4 Auslöser, 96 verschiedene Übergänge): die vorgeschlagene Regel lässt alle zu. Der frühere 13-Komponenten-Vektor mit «fehlend = 0» hätte **346** davon blockiert, **126** an geschützten Tagen (§2.5). |
| **Undo (P1-3)** | Vollständige Neubewertung jedes wiederhergestellten Tages gegen die aktuelle Sicherheitslogik (Probelauf der Reduktionspfade). Keine pauschale Freigabe; die frühere Regel «Progression rückgängig immer zulässig» ist gestrichen. **Keine Lockerung** bestehender Sperren, nur Verschärfungen (§4). |
| **Upgrade (P1-4)** | Vier Pfade getrennt. Metadaten-Invariante und Tagesvergleich gelten nur für bestehende 2.x-Pläne; das Upgrade hat eigene Invarianten und ist kein Umweg (§3.4). |
| **Kalender (P1-5, E-K1)** | **PO-Scope-Entscheid Running Only:** Externe Sportereignisse und andere Sportarten sind kein Planungsfaktor mehr (Backlog). B-2 verwendet nur serverseitig autoritative Kalenderdaten: Renntag (Profil, CAS) und geplante Läufe (Plan). `calendarHard(day)` = Renntag. Keine Behauptung von Konfliktfreiheit mit anderen Sportarten. P1-5 ist damit geschlossen (§5). |
| **B-4 (P1-6)** | Eigenes Arbeitspaket, nicht im B-2-PR, aber **zwingende Pilotvoraussetzung** (§9). |
| **Matrix (P2-1)** | 252 geplante Fälle in 8 Ebenen statt 15 212 abstrakter Vergleiche (§8). |
| **Version (P2-2)** | V-A übernommen: 2.0.0 bleibt, fester Regelstandsmarker, verbindliche Rollout- und Rollback-Gates (§10). |
| **GO/NO-GO** | **GO** für den späteren Implementierungsbeginn von B-2 nach Bestätigung von E-4, E-U1 und E-3a (E-K1 ist durch den PO entschieden) und **nach** dem Running-only-Bereinigungs-PR (Reihenfolge A, §5.4). **NO-GO** für Pilot, B-4-Umsetzung in diesem Schritt und V-B (§12). |

---

## 1. Ist-Analyse: Codepfade und Lücken

### 1.1 Schreibpfad eines 2.x-Plans heute

1. **Browser** → Edge Function `peki-scientific` (`supabase/functions/peki-scientific/handler.ts`) →
   `handleScientificAction` (`server.ts:166`). Erlaubte Felder je Aktion: `server.ts:168–172`; ein Feld `events`
   gibt es nicht.
2. **Vorschau** (`server.ts:194–271`):
   - `readState()` liest den gespeicherten Zustand roh; dieser Wert ist auch die CAS-Referenz.
   - `readBasis(since)` liefert Aktivitäten und Fingerprint, `readLinkedWorkoutIds()` die Link-Tabelle.
   - Die Edge Function berechnet `next` **selbst**: Erstellung (Planer, `server.ts:219–233`), Upgrade
     (`previewScientificUpgrade`, `server.ts:234–241`), Revision (`adaptScientificPlan`, `server.ts:242–247`, **ohne
     `events`**), Undo (`previewRevisionUndo`, `server.ts:248–254`).
   - `serverValidateNext` (`server.ts:149–160`): Erstellung mit eigenem Zweig, alle anderen Arten über
     `validateScientificRevision` (`revision.ts:244–284`) → `validatePlanInvariants` (`revision.ts:287–323`).
   - `storePreview` → SQL `peki_scientific_store_preview` (Migration 9.5d5, Zeilen 491–534): Zugriff, Struktur, TTL
     ≤ 31 min, gleicher Zürcher Tag, `next.plan.engineVersion = p_engine_version`.
3. **Bestätigung** → SQL `peki_scientific_commit` (Zeilen 536–617): Sperren Vorschau → Zustand; Replay; Engine-Version,
   Ablauf/Tag, Zugriff, **CAS** (`v_current = expected_state`), Datenbasis, Link-Tabelle, Struktur; Commit-Token.
4. **Guard-Trigger** `peki_guard_scientific_state` (Zeilen 648–781): ausserhalb des Commits nur Status, Links,
   Feedback; Anpassungsprotokoll append-only.

### 1.2 Lücken für B-2

| ID | Lücke | Stelle | Art |
|---|---|---|---|
| **L-1** | Kein Phasen- oder Entlastungsfilter für `progress_quality`, `progress_long`, `intro_quality`; `intro_quality` prüft nur `phaseOf(today+1)` | `adapt.ts:120–171` (`141`) | [R] `progression-results.json` |
| **L-2** | Servervalidierung ohne Phasen- oder Belastungsprüfung | `revision.ts:244–323` | Code gelesen |
| **L-3** | `weeks`, `plan.scientific` (Phasen, Pace, Basis), `racePaceSecondsPerKm` sind vom Vergleich ausgenommen | `revision.ts:259–262` | Code gelesen |
| **L-4** | `peki_scientific_commit` prüft keine Belastung; vor dem Deploy gespeicherte Vorschauen würden ungeprüft bestätigt | Migration 9.5d5, Zeile 597 | Code gelesen |
| **L-5** | Undo prüft nur `allowsDemanding` (`state = normal`) für fordernde wiederhergestellte Einheiten. Es fehlen Lastsignal, Kalender, Ermüdungsvorsicht, geschützte Tage; unter `stop` ist ein Undo ohne fordernde Einheit möglich | `adapt.ts:204–232` (`220`) | [R] §4.1 |
| **L-6** | `store_preview` koppelt Plan- und Implementierungsversion | Migration 9.5d5, Zeile 514 | Code gelesen |
| **L-7** | Dieselben Nachweise rechtfertigen beliebig viele Progressionsschritte | `adapt.ts:126–128`, `157–160` | [R] `progression-results.json` (B-4) |
| **L-8** | `paceBand` wird nur auf Wertebereich geprüft, nicht gegen die Plan-Pace; ein schnelleres Band bei gleicher Vorlage besteht die Dokumentvalidierung | `planDocument.ts:127–128` | [R] Probe `faster_pace_band` |
| **L-9** | Segmentgleichheit mit der Vorlage wird nur für die aktuelle `templateVersion` geprüft; ein anderer Versionsstring umgeht sie | `planDocument.ts:109` | [R] Probe `legacy_template_version_zone_swap` |
| **L-10** | Kalender: Einzelereignisse erreichen den Server nicht; aufgezeichnete Fremdsportaktivitäten zählen nicht als Kalenderlast. **Rev. 3:** durch Running Only gegenstandslos; bleibt nur als Konsistenzbedingung (§5.4) | `server.ts:168–172`, `243`; `adapt.ts:58` | [R] §5 |

---

## 2. Scope und Vergleichsregel

### 2.1 Geschützter Tag (unverändert)

`protected(d)` gilt für einen Kalendertag `d` (Europe/Zurich, Datumsstrings über `pekiAddDays`), wenn mindestens
eine Quelle zutrifft. Alle Quellen stammen aus dem **vorherigen, vertrauenswürdigen** Zustand (§3.1).

| Quelle | Definition |
|---|---|
| **P-a** neu berechnet | `d ∈ [eventDate − H.taper[goal].days, eventDate]` aus dem unveränderlichen Profil und dem bestehenden Konfigurationswert (nur gelesen) |
| **P-b** gespeicherte Phasen | `plan.scientific.phases` ordnet `d` der Phase `taper` oder `race` zu |
| **P-c** Wochenmarke | Woche von `d` mit `scientific.deload = true`, `reasonCodes ∋ TAPER_PROTECT` oder `phase ∈ {taper, race}` |

Die Vereinigung ist konservativ; die Unverfälschbarkeit von P-b/P-c sichert **V-1** (§3.3).

### 2.2 Vier Urteile

Jede Veränderung eines geschützten Tages wird genau einem Urteil zugeordnet **[V]**:

| Urteil | Bedeutung | Folge |
|---|---|---|
| **unverändert** | Einheiten des Tages kanonisch gleich | zulässig |
| **nachgewiesene Reduktion** | jede Einheit des neuen Tages ist über einen Übergang K0–K5 (§2.3) einer eigenen Einheit des alten Tages zugeordnet; übrige alte Einheiten entfallen | zulässig |
| **nachgewiesene Erhöhung** | zusätzliche Einheit, höhere Variante derselben Vorlage, längerer Long Run aus der Familie, oder ein Übergang, bei dem eine Segmentgrösse sichtbar steigt | abgelehnt, `growth_in_protected_period` |
| **nicht vergleichbar** | jeder andere Übergang (Vorlagenwechsel, Zonenwechsel, verändertes Pace- oder Distanzband, abweichender Aufbau, unbekannte oder fehlende Werte, ältere Vorlagenversion) | abgelehnt, `protected_change_not_comparable` |

Unbekannte oder nicht vergleichbare Veränderungen gelten **nie** als Reduktion.

### 2.3 Zulässige Übergänge an geschützten Tagen (K-Tabelle)

Geprüft wird je Tag; jede neue Einheit `n` braucht eine eigene alte Einheit `p` desselben Tages. Gilt für die Arten
`revision` und `undo`.

| Übergang | Bedingung (alle Teile müssen erfüllt sein) | Entsteht durch |
|---|---|---|
| **K0** unverändert | `canonical(n) = canonical(p)` | – |
| **K1** Entfernung | `p` entfällt, keine Einheit tritt an ihre Stelle | `drop` bei `hold` |
| **K2** autoritative Sicherheitsersetzung | (a) `p` fordernd (`load ∈ {demanding, high}`, nicht `race`); (b) `n` ist byte-gleich mit der Ersetzung, die der Validator **selbst** aufbaut: Vorlage `W06` (Stufe E/X) bzw. `W04` (Stufe I), Variante `20`, ID `sci{rev}-{d}-w06`, gleiche Woche, Plan-Pace, Profil; (c) Reason-Codes exakt einer der Auslöserlisten aus `adapt.ts` (`RECOVERY_REDUCE` / `SAME_OR_ADJACENT_HARD_DAY`+`MATCH_RECOVERY_UNCONFIRMED` / `DISTANCE_SPIKE_REVIEW` / `WEEK_BUDGET_REVIEW`; die Kalenderliste bleibt aus Kompatibilitätsgründen unverändert); (d) der **serverseitig berechnete Kontext** (§3.3, `B2Context`) bestätigt genau diesen Auslöser für `p`: Sicherheitszustand `reduced`; oder Renntag an `d±1` (Running Only, §5); oder aktives Lastsignal und `p` ist die früheste offene fordernde Einheit ohne andere Ersetzung; (e) der vollständige resultierende Plan besteht `validatePlanInvariants` | `reduce` aus Sicherheit, Kalender, Lastsignal |
| **K3** belegte Rückstufung in der Vorlage | gleiche `templateId` und aktuelle `templateVersion`; Variantenindex von `n` kleiner als von `p`; `n` deterministisch aufgebaut (§2.4); das Paar steht in der geprüften Rückstufungstabelle (281 von 286 Paaren, §2.5) | Undo einer `progress_quality` |
| **K4** kürzerer Long Run | beide aus der Long-Run-Familie W07–W10, aktuelle `templateVersion`, `n` kürzer, deterministisch aufgebaut, Paar in der geprüften Tabelle (657 von 657 Paaren) | Undo eines `progress_long` |
| **K5** Wiederherstellung der Planreferenz | **nur bei `undo`**: `n` ist bis auf die ID gleich der Referenzeinheit `ref(d)` (§4.2) **und** die Undo-Neubewertung (§4.3) ist bestanden | Undo einer Reduktion |

**Ausgeschlossen bleiben** insbesondere: ein Reason-Code ohne bestätigten Auslöser, eine «Sicherheitsersetzung» mit
anderer Variante, anderem Band oder anderer ID, jeder Vorlagenwechsel ausserhalb K2/K4, `threshold` ↔ `fastAerobic`,
`racePace` ↔ andere Zonen, kürzere Pausen, veränderte Segmentreihenfolge, zusätzliche Einheiten, Verlagerungen auf
einen geschützten Tag und jede Verrechnung zwischen Tagen.

**Warum keine universelle Formel (Vergleich P1-2):**

| | A: Vektor erweitern | B: konservative Übergangsregel (empfohlen) |
|---|---|---|
| Pace, Zonenwechsel, Reihenfolge, Pausen | je eine neue Komponente nötig; `threshold`/`fastAerobic` bzw. `racePace` lassen sich ohne neue Intensitätshierarchie nicht ordnen | durch deterministischen Aufbau und K-Tabelle ausgeschlossen, ohne Hierarchie |
| Dichte | als Quotient irreführend: **[D]** würde 13 offensichtliche Rückstufungen (z. B. W13 «3x3» → «2x3») blockieren, weil weniger Wiederholungen den Arbeitsanteil erhöhen | nicht nötig |
| Distanz | fehlende Werte erzwingen eine Ersatzsemantik; mit «fehlend = 0» **[D]** 346 Fehlblockaden | keine eigene Komponente (§2.4) |
| Neue Fachentscheidungen | Gewichtungen/Hierarchien nötig, nicht freigegeben | keine |
| Testbarkeit | offene Fallmenge | geschlossene Tabelle, vollständig gegen die Bibliothek prüfbar |

### 2.4 Deterministischer Aufbau und Distanzsemantik (P1-1)

Für K2–K5 gilt: `n` muss **kanonisch gleich** `buildWorkout({ templateId, variant, date, week, status, reasons,
pace: plan.scientific.pace, profile: plan.profile })` sein (`planner.ts:210–231`). Damit sind `segments`,
`durationSeconds`, `qualityWorkSeconds`, `rpe`, `paceBand`, `distanceBandKm` und `distanceKm` Funktionen von Vorlage,
Variante und der unveränderlichen Plan-Pace (V-1). Diese Bedingung schliesst auch L-8 und L-9 für geschützte Tage.

| Distanz vorher | nachher | Behandlung |
|---|---|---|
| vorhanden | vorhanden | kein eigener Vergleich; beide Bänder müssen dem deterministischen Aufbau entsprechen; eine Banddifferenz ohne Vorlagen- oder Variantenwechsel ist «nicht vergleichbar» |
| **fehlend** | vorhanden | kein eigener Vergleich; nur über K2/K4/K5 zulässig (z. B. W22 «5» → W06 «20») |
| vorhanden | fehlend | kein eigener Vergleich; z. B. easy → Qualitätseinheit ist kein K-Übergang → abgelehnt |
| fehlend | fehlend | nur über die K-Tabelle |
| ungültig (nicht endlich, negativ, `min > max`, `distanceKm > max + 0,05`, `distanceKm ≠ 0` ohne Band) | – | bereits heute `workout_dose` in `validateScientificDocument` (`planDocument.ts:119–126`) bzw. `invalid_number` (`revision.ts:295`); läuft vor B-2 |

Ein fehlender Wert ist weder 0 noch unendlich; er ist nur über einen K-Übergang zulässig.

### 2.5 Nachweise und Abweichungen von den bisherigen Zahlen

**P1-1-Beispiel [R]** (`p1_1_example`): Profil 5K-2, Plan vom 10.06.2026, Check-in «leichte Beschwerden»
(`reduced`):

| | Vorlage | Sekunden | `distanceBandKm` | Last |
|---|---|---|---|---|
| vorher `sci-2026-06-12-w22` | W22 «5» | 2 100 | fehlt | demanding |
| nachher `sci1-2026-06-12-w06` | W06 «20» | 1 200 | 3,2–3,4 km | low |

Ergebnis: bisheriger Vektor Λ12 dominiert (zulässig). Λ13 mit «fehlend = 0» **blockiert** (0 → 3,4 km). Der Aufbau
ist deterministisch, und das Modell der K-Regel ordnet K2 zu **[M]**.

**Tatsächlich instanziierte Ersetzungen [D]** (`p1_1_instantiated`): 12 Profile, Prüftage alle 3 Tage bis vor den
Wettkampf, Auslöser `reduced`, `hold`, Lastsignal (negatives Feedback) und Kalender. Der Kalenderauslöser läuft über
`input.events` direkt; der Serverpfad übergibt keine Events (§5). Rev. 3: Die Kalenderübergänge sind strukturell
identisch mit denen am Renntag (gleiche Ersetzung W06/W04 «20»); die K-Regel und die Zahlen ändern sich dadurch nicht.

| Grösse | Wert |
|---|---|
| Vorkommen insgesamt / an geschützten Tagen | 1 487 / 512 |
| nach Auslöser (reduced / hold / Lastsignal / Kalender) | 453 / 453 / 285 / 296 |
| Distanzfälle (vorhanden→vorhanden / fehlend→vorhanden / vorhanden→entfernt / fehlend→entfernt) | 688 / 346 / 252 / 201 |
| verschiedene Übergänge | 96 (32 Drops, 64 Ersetzungen durch W06 «20» bzw. W04 «20») |
| Blockaden Λ12 | 0 |
| Blockaden Λ13 «fehlend = 0» (davon geschützt) | **346 (126)** |
| nicht deterministisch aufgebaute Ersetzungen | 0 |
| Modell K-Regel: Reduktion / abgelehnt | 1 487 / 0 |

Die Lastsignal-Codes `DISTANCE_SPIKE_REVIEW` und `WEEK_BUDGET_REVIEW` traten in diesem Lauf nicht auf. `WEEK_BUDGET_REVIEW`
ist in `repro-9-5d8b3/results.json` (M-1, W06 «20») belegt. Beide nutzen denselben Ersetzungsaufbau; Testfall 2.6 (§8)
instanziiert sie ausdrücklich **[T]**.

**Abweichungen von den bisherigen Angaben:**

| Bisher (c3c13f7) | Jetzt | Grund |
|---|---|---|
| 148/148 Sicherheitsersetzungen dominiert (abstrakte Vorlagenpaare, 12 Komponenten) | rechnerisch weiterhin richtig, aber **nicht ausreichend**: Mit der 13. Komponente hätten 346 tatsächliche Ersetzungen gescheitert | Diagnose prüfte nur 12 Komponenten und keine instanziierten Ausgaben |
| 66/66 Variantenstufen als Erhöhung erkannt | weiterhin richtig für Λ12, aber Λ12 beruht auf einer Stufenordnung (`threshold` = `fastAerobic`). Zonenweise ohne Hierarchie sind 281 von 286 Rückstufungen belegt; nicht belegt: W03 «5x2/1»→«5x1.5/1.5», W16 «4x2.5»→«5x2», W21 «X-2x10-in-long»→«2x10», W22 «7»→«5», W23 «10»→«8» | Diese Paare tauschen fordernde gegen lockere Sekunden; ohne Hierarchie nicht vergleichbar. Sie stehen nicht in K3 (Undo dort nur über K5) |
| 7 260 Vorlagenwechsel, davon 1 770 zulässig | Λ12 dominiert 1 770, davon **548 nur über die Stufenordnung**; zonenweise 1 222. In der K-Regel ist **kein** Vorlagenwechsel ausser K2/K4 zulässig | Hierarchie wäre eine nicht freigegebene Fachentscheidung |
| «Λ erkennt alle relevanten Erhöhungen» | **zurückgenommen** | Proben unten |

**Mutationsproben an echten Einheiten [R]/[M]** (`p1_2_probes`, Plan 10K-1):

| Probe | Λ12 | heutige Dokumentvalidierung | K-Regel [M] |
|---|---|---|---|
| Pace-Band 20 s/km schneller, gleiche Vorlage | gleich (nicht erkannt) | **besteht** (L-8) | nicht vergleichbar |
| Pace-Band entfernt | gleich | besteht | nicht vergleichbar |
| Distanzband an Qualitätseinheit ergänzt | gleich | besteht | nicht vergleichbar |
| `threshold` → `fastAerobic` | gleich | `workout_segments` | nicht vergleichbar |
| `threshold` → `racePace` | Erhöhung | `workout_segments` | Erhöhung |
| kürzere Pausen, Gesamtdauer gleich | gleich | `workout_segments` | nicht vergleichbar |
| Segmentreihenfolge vertauscht | gleich | `workout_segments` | nicht vergleichbar |
| anderer `templateVersion`-String + Zonenwechsel | gleich | **besteht** (L-9) | nicht vergleichbar |
| unbekannte Zone | als **Reduktion** gezählt | `workout_segments` | nicht vergleichbar |
| fehlende RPE | Erhöhung (nur zufällig über NaN) | `workout_segments` | Erhöhung |
| nächste Variante (`progress_quality`) | Erhöhung | besteht | Erhöhung |
| zweite Einheit am selben Tag | Erhöhung | besteht | Erhöhung |

Λ12 bleibt nur noch **Diagnose- und Testorakel** (Unterscheidung «Erhöhung» / «nicht vergleichbar» im
Verletzungscode). Er ist kein Zulassungskriterium.

---

## 3. Autoritative serverseitige Prüfung

### 3.1 Vertrauenswürdige Zustände

| Zustand | Quelle | Warum vertrauenswürdig |
|---|---|---|
| `prev` | `deps.readState()`, roh | nur über Commit oder Status-/Feedback-Pfade geschrieben (Guard-Trigger); beim Commit per CAS erneut verglichen |
| `next` | von der Edge Function berechnet | der Browser sendet nie einen Plan (`server.ts:266`) |
| `protected(d)`, `ref(d)` | nur aus `prev` und dem unveränderlichen Profil | `next` darf die Klassifizierung nicht beeinflussen |
| `B2Context` | serverseitig aus `prev`, `basis.activities`, `now`, bereinigtem Check-in | nie aus dem Request-Body ausser dem bereits bereinigten Check-in |

### 3.2 Stufe 1 – keine unzulässigen Vorschläge (`adapt.ts`) [V]

- **G-1** Ist `protected(Zieltag)`, entsteht für `progress_quality`, `progress_long`, `intro_quality` kein Vorschlag,
  sondern `info` mit bestehendem Code (`TAPER_PROTECT` bzw. `DELOAD_WEEK`).
- **G-2** Kein Ausweichen auf die nächste Einheit.
- **G-3** `intro_quality` prüft die Phase des **Zieltags**.
- **G-4** Verletzt ein Vorschlag dennoch Stufe 2, wird er verworfen (`noChange` + `info`) wie heute (`adapt.ts:186–187`).
  Dafür bekommt der interne Aufruf von `validateScientificRevision` denselben `B2Context`.
- **G-5** Sicherheits-, Kalender- und Lastsignalpfade bleiben inhaltlich unverändert. Sie werden nur in eine reine
  Funktion `reductionPlan(state, ctx)` ausgelagert, damit Undo-Probelauf (§4.3) und Validator (K2d) dieselbe
  Berechnung nutzen. Das Ergebnis muss byte-gleich zu 2.0.0 sein (Regression 8.1).

### 3.3 Stufe 2 – keine unzulässigen Revisionen (`validateScientificRevision`) [V]

Neue Signatur: `validateScientificRevision(prev, next, today, linkedIds, ctx?: B2Context)`.

```text
B2Context = {
  safety: SafetyState, fatigueCaution: boolean,             // evaluateSafety mit bereinigtem Check-in
  loadSignal: ReasonCode | null,                             // dieselbe Berechnung wie adapt.ts:97–109
  calendarHard(day): boolean,                                // Rev. 3: nur Renntag (eventDate), §5
  rulesId: "cp-b2-1"                                         // Regelstand (§10)
}
```

| Regel | Gilt für | Inhalt | Verletzungscode |
|---|---|---|---|
| **V-1** Metadaten unveränderlich | `revision`, `undo` (nur wenn `prev.plan.scientific` existiert) | `plan.scientific` bis auf `revision` (genau +1) kanonisch gleich, eingeschlossen `phases`, `pace`, `basis`; `racePaceSecondsPerKm` gleich; jeder Wochencontainer bis auf `workouts` byte-identisch | `plan_metadata_changed` |
| **V-2** Tagesregel | `revision`, `undo` | für jeden offenen Tag `d > today` mit `protected(d)`: Urteil «unverändert» oder «nachgewiesene Reduktion» (§2.2–2.4) | `growth_in_protected_period` / `protected_change_not_comparable` |
| **V-3** Identität | alle | unverändert gegenüber heute (`revision.ts:262–282`) | bestehende Codes |
| **V-4** Keine Verrechnung | `revision`, `undo` | V-2 je Tag; eine Reduktion an Tag A erlaubt nichts an Tag B | – |
| **V-5** Fail-closed | `revision`, `undo` | fehlt `ctx`, ist K2 nicht verfügbar (Drops bleiben möglich); ist `ref(d)` nicht rekonstruierbar, ist K5 nicht verfügbar | wie V-2 |
| **V-6** Relativ | `revision`, `undo` | geprüft wird `prev → next`; frühere bestätigte Erhöhungen blockieren keine spätere Reduktion | – |
| **V-7** Upgrade | `upgrade` | §3.4 | `upgrade_growth_marker` |

`server.ts` ändert sich minimal: `serverValidateNext` berechnet `B2Context` für `revision`/`undo` und reicht ihn
durch. Der Client zeigt `422 plan_rejected` weiterhin generisch an (`src/features/peki/scientificProtocol.ts:72`).

### 3.4 Pfade und geltende Invarianten (P1-4)

| Pfad | `prev` | Wer baut `next` | B-2-Invarianten | Begründung |
|---|---|---|---|---|
| **1 Erstellung** | kein oder beliebiger Plan (wird Historie) | Planer, Server (`server.ts:219–233`) | keine Zusatzregel. Bestehend: Struktur, keine Anpassungen, alle Einheiten offen, Historie, `validatePlanInvariants` | Kein adaptives Wachstum möglich; Inhalt des Tapers ist F6-Gegenstand. Unter `hold`/`stop` blockiert der Planer (`planner.ts:252–253`) |
| **2 Upgrade Legacy → 2.x** | Legacy ohne `scientific` (`isUpgrade`, `revision.ts:256`) | `previewScientificUpgrade` → Planer ab morgen | **V-1 und V-2 gelten nicht** (es gibt keine 2.x-Metadaten und keine vergleichbaren Segmente). Stattdessen: **UP-a** nur aus Nicht-2.x-Plan (bestehend `current_version`); **UP-b** neue Einheiten nur vom Planer mit aktuellem Check-in (bestehend); **UP-c** die neuen Phasen werden Metadaten, danach gilt V-1; **UP-d** neu: keine Einheit mit `LONG_RUN_STEP_CANDIDATE` oder `QUALITY_PROGRESSION_CANDIDATE`; **UP-e** behaltene Einheiten byte-gleich (bestehend) | Upgrade ist eine bestätigte Neuplanung, keine adaptive Steigerung |
| **3 Revision** | 2.x | `adaptScientificPlan` | V-1 bis V-6 | – |
| **4 Undo** | 2.x | `previewRevisionUndo` | V-1 bis V-6 und §4 | – |

**Nachweis [R]** (`p1_4_upgrade`): HM-Legacy-Plan (Engine 1.1.0), Wettkampf am 19.06.2026, Upgrade am 10.06.2026:
- `fresh`: zulässig, `validateScientificRevision` besteht. Neue Phasen `taper 11.06.–18.06.` und `race 19.06.`; alle
  4 offenen Einheiten liegen an geschützten Tagen. Fordernd im Horizont: `13.06. W07 30` (Long Run, Planer). Keine
  Wachstums-Codes.
- `reduced`: zulässig, keine fordernde Einheit im Horizont.
- `hold`: `blocked`.
- Eine naive Anwendung von V-1 würde jedes Upgrade ablehnen (`naiveMetadataRuleWouldReject = true`); deshalb die
  Pfadtrennung.
- Ein erneutes Upgrade eines 2.x-Plans endet mit `current_version`. Ein Upgrade kann also nicht als Umweg dienen, um
  Metadaten eines bestehenden 2.x-Plans neu zu setzen.

**Restrisiko:** Ob der Planer im Taper mehr plant als der Legacy-Plan, ist kein adaptives Wachstum, sondern
F6/Planergegenstand (keine Änderung hier). Die Upgrade-Funktion selbst bleibt unverändert; nur UP-d kommt dazu.

### 3.5 Persistenz, Nebenläufigkeit, Datenbank

| Thema | Verhalten | Änderung |
|---|---|---|
| Persistierte Vorschau | enthält das in Stufe 2 geprüfte `next`; Bestätigung nennt nur `requestId` | nein |
| Veraltete Vorschau | `stale_state` (MP409), `stale_basis`, `expired` (MP410) | nein |
| Kalender-/Datenänderung zwischen Vorschau und Commit | Profil (mit Renntag) ist Teil von `expected_state` (CAS) und in Revisionen unveränderlich (`profile_changed`). Aufgezeichnete Aktivitäten, auch Nicht-Lauf-Aktivitäten, ändern den Fingerprint (**[R]** `fingerprintChangesWithRecordedFootball = true`) → `stale_basis`. Das bleibt unter Running Only als reine Veraltungserkennung erhalten; es ist keine Kalenderlast | nein |
| Konkurrierende Checks, Undo parallel | erste Bestätigung gewinnt, zweite scheitert am CAS | nein |
| Guard-Trigger | verhindert inhaltliche Änderungen ausserhalb des Commits; B-2 muss nicht in SQL nachgebaut werden | nein |
| Vor dem Deploy gespeicherte Vorschauen | werden beim Commit nicht erneut auf B-2 geprüft (L-4) → Gates §10.2 | organisatorisch |
| SQLSTATE | nie Klasse 40; neue Codes nur als 422 im TS-Pfad | – |

---

## 4. Sichere Undo-Regel (P1-3)

### 4.1 Reproduktion [R]

`p1_3_undo`, Profil 10K-1: Am 10.08.2026 wurde `progress_quality` W13 «3x3» → «4x3» bestätigt. Danach wurde ein
Undo angefragt (wiederhergestellt: W13 «3x3», `load = high`):

| aktueller Zustand | heutiger Code | frühere Regel U-1 (c3c13f7) |
|---|---|---|
| `hold` | abgelehnt `safety` | **zulässig** |
| `reduced` | abgelehnt `safety` | zulässig |
| `normal` | zulässig | zulässig |

- Λ12 der wiederhergestellten Einheit liegt unter der aktuellen (eine relative Reduktion).
- Ein Plan-Check unter `hold` auf dem Undo-Ergebnis schlägt sofort `drop:RECOVERY_HOLD` für genau diese Einheit vor.
  Die frühere Regel hätte also einen Zustand erzeugt, den die Sicherheitslogik sofort wieder entfernt.
- Codex-Paar W13 «3x3» → «2x3»: alle W13-Varianten haben `load = high`; derselbe Mechanismus.

**Folge:** Die Aussage «Progression rückgängig ist immer zulässig» und die Verhaltensänderung E-U1 (alt) sind
gestrichen. Eine relative Reduktion genügt nicht.

**Kombinierter Eintrag [R]** (`combined`), 5K-2, 11.06.2026, `reduced`: zwei Ersetzungen (12.06. W22 «5» → W06 «20»,
17.06. W08 «55» → W06 «20»). Undo heute: `hold` abgelehnt, `reduced` abgelehnt, `normal` zulässig. **`normal` mit
Ermüdungsvorsicht** («tired»): heute **zulässig**. Die Planer-Regel würde in diesem Zustand keine Qualitätseinheit im
Horizont platzieren (`planner.ts:342`). Das ist eine Lücke, die §4.3 R-3 schliesst.

### 4.2 Planreferenz `ref(d)`

- `ref(d)`: die Einheiten des Tages `d` vor der **ersten** Revision an `d`, rekonstruiert aus dem vertrauenswürdigen
  `prev` durch Zurückspulen der Revisions- und Undo-Einträge (`change.after` → `change.before`) bis zum Plananfang
  bzw. bis zum Upgrade-Eintrag.
- Das Protokoll ist append-only (Guard-Trigger).
- Ist ein Eintrag nicht lesbar oder fehlt eine Zuordnung, ist `ref(d)` **nicht verfügbar** (fail-closed, V-5).

### 4.3 Finale Regel [V]

Ein Undo wird zum Zeitpunkt der Anfrage gegen den **aktuellen** Zustand neu bewertet, **je Einheit und Tag**. Der
Eintrag bleibt atomar: Scheitert eine Einheit, wird das ganze Undo abgelehnt. Ein teilweises Undo wird nicht angeboten.

| Schritt | Regel | Ablehnung |
|---|---|---|
| **R-0** Identität | Ersatzeinheiten noch offen, unverknüpft, ohne Feedback, in der Zukunft (bestehend, `adapt.ts:214–216`) | `linked_or_reviewed` |
| **R-1** Stopp | Zustand `stopEmergency`/`stopMedical`: **jedes** Undo abgelehnt (wie `adapt.ts`: keine Planänderung unter Stopp) | `safety` (neu verschärft) |
| **R-2** nicht fordernde Einheit | `r` nicht fordernd: in jedem Zustand ausser Stopp zulässig, weiter mit R-5 | – |
| **R-3** fordernde Einheit | zulässig nur, wenn **alle** gelten: Zustand `normal`; bei `qualityWorkSeconds > 0` und `d ≤ horizonEnd` keine Ermüdungsvorsicht; kein aktives Lastsignal; kein Renntag an `d±1` (§5) und kein anderer geplanter fordernder Lauf an `d±1` (`validatePlanInvariants`) | `safety` |
| **R-4** Probelauf | `reductionPlan(undoErgebnis, ctx)` (= Schritte 1–3 aus `adapt.ts`) darf **keine** wiederhergestellte Einheit reduzieren oder streichen. Diese Prüfung ist massgebend, R-3 erläutert sie. | `safety` |
| **R-5** geschützter Tag | Übergang aktuell → wiederhergestellt ist K0–K5 (§2.3). Über K5 höchstens bis `ref(d)`; eine historische Erhöhung über `ref(d)` wird nicht wiederhergestellt | `invalid` |
| **R-6** Gesamtplan | `validateScientificRevision` mit V-1 bis V-6 und `validatePlanInvariants` | `invalid` |

**Fälle:**

| Fall | Ergebnis |
|---|---|
| Undo einer Progression, Zustand `normal` | zulässig, wenn R-3 bis R-6 bestehen (wiederhergestellte Einheit ist meist fordernd) |
| Undo einer Progression, `hold`/`reduced`/`unknown` | abgelehnt, sobald die wiederhergestellte Einheit fordernd ist (wie heute). Undo einer `intro_quality` (wiederhergestellt: easy) bleibt zulässig |
| Undo einer Progression, `stop` | abgelehnt (R-1) |
| Undo einer Sicherheitsreduktion | nur bei bestandenen R-3/R-4; an geschützten Tagen höchstens bis `ref(d)` (K5) |
| Sicherheitslage seither geändert | massgebend ist der aktuelle Zustand (R-1 bis R-4) |
| Tag inzwischen geschützt | R-5 gilt; der Tag ist aus dem aktuellen `prev` geschützt |
| historische Anpassung vor der Regel (ohne `change.rules`) | gleiche Regeln; `ref(d)` aus der vollständigen Kette; eine vor der Regel bestätigte Erhöhung wird an geschützten Tagen nicht wiederhergestellt |
| kombinierter Eintrag | Bewertung je Einheit und Tag, Ergebnis atomar |
| verknüpfte oder abgeschlossene Einheit | R-0 |
| Undo eines Undo | wie heute nicht angeboten (`undoableRevisions`, `server.ts:272`) |

**Ist K5 eine Ausnahme von der Schutzregel?** Ja. K5 kann an einem geschützten Tag mehr Belastung erzeugen als der
aktuelle Zustand. Sie ist deshalb eng begrenzt:
- nur `undo`;
- nur exakt `ref(d)`, also die vom Planer erzeugte Einheit;
- nur bei bestandenem R-3 und R-4;
- nur bei rekonstruierbarer Referenz;
- nie über `ref(d)` hinaus.

**Gelockert wird nichts.** Gegenüber heute kommen nur Sperren dazu: R-1 für nicht fordernde Undos unter Stopp, R-3
für Ermüdungsvorsicht, Lastsignal und Renntag, R-4, R-5. Eine multisportspezifische Undo-Konfliktprüfung gibt es nicht
(Running Only); ein Undo einer früher fussballbedingten Reduktion wird nur nach R-0 bis R-6 neu bewertet.

---

## 5. Kalender unter Running Only (P1-5, E-K1)

### 5.1 Befund [R] (unverändert aus Rev. 2)

| Frage | Antwort | Beleg |
|---|---|---|
| Welche Kalenderereignisse kennt der Server? | Wöchentliche Zusatzlasten aus dem gespeicherten Profil (`footballDays`, `footballMatchDays`, `otherSportDays`) und den Renntag (`calendar.ts:17–23`, `additionalLoad.ts`) | Code |
| Einzelereignisse nur im Client? | Im Scientific-Pfad gibt es keine Eingabe für Einzelereignisse. `adaptScientificPlan` akzeptiert `events`, der Server übergibt sie nicht (`server.ts:243`) und lehnt ein Feld `events` ab | [R] `serverRequestWithEvents = 400 invalid_request` |
| Wirkt eine aufgezeichnete Fremdsportaktivität als Kalenderlast? | nein | [R] `recordedFootballTodayDemandingTomorrow = []` |
| Änderung zwischen Vorschau und Commit erkannt? | Profiländerung → `stale_state`; neue Aktivität → `stale_basis` | [R] |

### 5.2 PO-Scope-Entscheid E-K1: Running Only

Coach Peki Scientific ist ein reiner Laufcoach. Andere Sportarten, externe Sportereignisse und sportartübergreifende
Kalender-, Belastungs- und Erholungsberechnung sind kein Planungsfaktor mehr und liegen im Backlog
([Scope-Dokument §8](CP_SCIENTIFIC_RUNNING_ONLY_SCOPE.md), [TECHNICAL_BACKLOG.md](../TECHNICAL_BACKLOG.md)). Das ist
eine **ausdrückliche PO-Scope-Entscheidung**, keine technische Lösung eines Fremdkalenders.

**Entfernt** gegenüber Rev. 2:
- Option A (Einzelereignisse im Serverpfad);
- der Fremdsportteil von Option B (Profil-Wochentagslast, aufgezeichnete Nicht-Lauf-Aktivität als Kalenderlast);
- jede Vollständigkeitsanforderung an externe Kalender und jede autoritative externe Kalenderquelle;
- CLEAR/CONFLICT/UNKNOWN für externe Ereignisse;
- multisportspezifische Undo-Konfliktprüfungen.

**Bleibt:**
- interner Laufkalender (geplante Läufe, Abstand zwischen fordernden Einheiten, `validatePlanInvariants`);
- Renndatum und Renntagsschutz (Renntag ±1);
- geschützte Phasen (Entlastung, Taper, Rennen) und K0–K5;
- allgemeine Sicherheit (Check-in, Zustände, Ermüdungsvorsicht, AD-07);
- Laufbelastungssignale (`adapt.ts:97–109`, nur Läufe);
- vollständige Undo-Neubewertung (§4.3) und Wachstumsschutz.

### 5.3 Regel [V]

```text
calendarHard(day) := day ∈ { profile.eventDate }          // Renntag, Last "high"
```

- Verwendet in K2(d) (Kalenderauslöser nur, wenn `d±1` der Renntag ist) und in R-3/R-4.
- Den Abstand zu geplanten fordernden Läufen prüft weiterhin `validatePlanInvariants` (`revision.ts:302`, Zweig
  `planned`). Er ist nicht Teil von `calendarHard`.
- Aufgezeichnete Nicht-Lauf-Aktivitäten bleiben im Fingerprint (§3.5), wirken aber nie als Kalenderlast.
- Historische Profilfelder (`footballDays`, `footballMatchDays`, `otherSportDays`) werden von B-2 **nicht** gelesen.
- Die UI darf weder eine Kalenderprüfung noch Konfliktfreiheit mit anderen Sportarten behaupten.

### 5.4 Konsistenzbedingung und Reihenfolge

`adapt.ts` Schritt 2 erzeugt heute Kalenderreduktionen auch für Profil-Sporttage (`adapt.ts:58`, `externalEventsOn`).
Würde B-2 mit `calendarHard` = Renntag **vor** der Running-only-Bereinigung umgesetzt, wäre die Lage für historische
Profile mit Sporttagen so:
- `adapt.ts` schlägt weiter eine Kalenderreduktion vor;
- K2(d) bestätigt den Auslöser nicht → der Server lehnt eine **Sicherheitsreduktion** ab.

Das wäre fail-closed in die falsche Richtung. Deshalb gilt:
- **Vorbedingung für B-2:** Der Running-only-Bereinigungs-PR ist umgesetzt, sodass Engine und `B2Context` dieselbe
  Kalenderquelle verwenden ([Scope-Dokument §10](CP_SCIENTIFIC_RUNNING_ONLY_SCOPE.md), Reihenfolge A).
- **Test 2.6:** Für jeden Kalenderauslöser, den `adapt.ts` erzeugt, bestätigt `B2Context` denselben Auslöser.
  Bei Abweichung schlägt der Test fehl.

### 5.5 Ist P1-5 geschlossen?

**Ja.** Alle verbleibenden Kalenderquellen sind serverseitig autoritativ: der Renntag im Profil (CAS, in Revisionen
unveränderlich) und die geplanten Läufe im Plan. Ein Client-Kalender existiert nicht.

**Verbleibende allgemeine Sicherheitspunkte:**
- die Konsistenzbedingung §5.4. Sie ist kein offener Befund, sondern eine Reihenfolge-Vorbedingung;
- das benannte Restrisiko des Scopes: Belastung aus anderen Sportarten erkennt Coach Peki nur über den Check-in
  ([Scope-Dokument §4.3](CP_SCIENTIFIC_RUNNING_ONLY_SCOPE.md)). Durch E-K1 akzeptiert.

Weitere P1-Blocker sind nicht bekannt.

---

## 6. Betroffene Dateien und Codepfade (spätere Implementierung)

| Datei | Änderung |
|---|---|
| `shared/domain/peki/scientific/adapt.ts` | G-1 bis G-4; Auslagerung `reductionPlan` (G-5, verhaltensgleich); Undo R-0 bis R-6 in `previewRevisionUndo` |
| `shared/domain/peki/scientific/revision.ts` | `protectedDays`, `planReference`, `classifyProtectedDay` (K-Tabelle), deterministischer Aufbau; V-1 bis V-7; neue Verletzungscodes `plan_metadata_changed`, `growth_in_protected_period`, `protected_change_not_comparable`, `upgrade_growth_marker`; Feld `rules` in Revisions- und Undo-Einträgen |
| `shared/domain/peki/scientific/server.ts` | **minimal**: `B2Context` berechnen und an `serverValidateNext` übergeben; `status` meldet den Regelstand (§10.1) |
| `shared/domain/peki/scientific/library.ts`, `planner.ts`, `config.ts` | nur gelesen (`buildWorkout`, `longVariants`, `H.taper`); keine neuen Werte; Version unverändert |
| `shared/domain/peki/scientific/planDocument.ts` | keine Änderung (L-8/L-9 werden für geschützte Tage über den deterministischen Aufbau abgedeckt; eine allgemeine Verschärfung wäre ein eigener Befund) |
| `supabase/functions/peki-scientific/*` | keine Codeänderung; Deploy nur mit Freigabe und Gates §10.2 |
| `supabase/migrations/*` | **keine** |
| `src/features/peki/*` | keine (generische Fehlermeldung, bestehende Undo-Status) |
| Tests | §8 |

---

## 7. Bestehende Pläne und Vorschauen

| Gegenstand | Behandlung |
|---|---|
| Gespeicherte 2.0.0-Pläne | keine automatische Änderung, keine Migration, keine Neustempelung; frühere Erhöhungen bleiben (V-6) und können per Undo nach §4 zurückgenommen werden |
| Historische Anpassungen | ohne `change.rules`; gelten als «vor B-2»; vollständig lesbar und auditierbar |
| Neue Vorschauen nach Deploy | Stufe 1 und 2 |
| Vor dem Deploy gespeicherte Vorschauen | nicht erneut geprüft (L-4) → Rollout-Gates §10.2 |
| Produktiv heute | `mode = off`; die Gates bleiben Teil jeder späteren Freigabe |

---

## 8. Risikoorientierte Testmatrix (P2-1) – **geplant, nicht implementiert [T]**

Jeder Fall nennt **Eingabe**, **Codepfad**, **erwartete Entscheidung** und **Invariante**. Profile stammen aus
`repro-9-5d8b3/profiles.json` (synthetisch), sofern nicht anders angegeben. Fälle mit `×` sind parametrisiert;
die Zahl in der letzten Spalte ist die Anzahl Einzelfälle.

### Ebene 1 – Vergleichsregel (Unit, reine Funktionen in `revision.ts`)

| ID | Eingabe | Erwartung | Invariante | n |
|---|---|---|---|---|
| 1.1 | `protectedDays`: P-a je Distanz (4), nur P-b, nur Deload, nur `TAPER_PROTECT`, keine Quelle | Tage exakt wie §2.1 | Vereinigung | 8 |
| 1.2 | K0 identischer Tag | unverändert | – | 1 |
| 1.3 | K1 Drop; Drop einer von zwei Einheiten | Reduktion | K1 | 2 |
| 1.4 | K2: 5K-2 W22 «5» → W06 «20» (Distanz fehlend → vorhanden, ctx `reduced`); Stufe I W07 «30» → W04 «20» | Reduktion | K2, Distanzsemantik | 2 |
| 1.5 | K2-Umgehungen: Reason-Code ohne Auslöser im ctx; Variante «25»; Pace-Band verändert; `p` nicht fordernd; falsche ID; ctx fehlt | nicht vergleichbar | K2 nur autoritativ, V-5 | 6 |
| 1.6 | K3: W13 «4x3»→«3x3» (belegt); W22 «7»→«5» und W16 «4x2.5»→«5x2» (nicht belegt) | Reduktion / nicht vergleichbar / nicht vergleichbar | Rückstufungstabelle | 3 |
| 1.7 | K4: W08 «60»→«55» (E); W10 «150»→«110» (X) | Reduktion | K4 | 2 |
| 1.8 | Erhöhungen: W13 «3x3»→«4x3»; Long Run +5 min; zusätzliche Einheit; W05 → W22 «5» | Erhöhung | V-2 | 4 |
| 1.9 | nicht vergleichbar: W13 → W15 (Zonenwechsel), `racePace`-Wechsel, schnelleres Pace-Band, anderer `templateVersion`-String, unbekannte Zone, vertauschte Segmente | nicht vergleichbar (die letzten beiden scheitern bereits an der Dokumentvalidierung) | keine Hierarchie | 6 |
| 1.10 | Distanz: vorhanden/vorhanden, fehlend→vorhanden, vorhanden→fehlend, beidseitig fehlend, NaN, negativ, `min > max` | §2.4 | fehlend ≠ 0 | 7 |
| 1.11 | Mehrfacheinheiten: zwei Einheiten, eine K2 + eine unverändert; zwei Einheiten, eine erhöht; Verlagerung A→B | Reduktion / Erhöhung / Erhöhung an B | Zuordnung je Tag | 3 |
| 1.12 | Reduktion an A + Erhöhung an B (beide geschützt) | abgelehnt | V-4 | 1 |
| 1.13 | 1.1 erneut unter `TZ=UTC` | identisch | Datumsstrings | 8 |
| | | | **Summe** | **53** |

### Ebene 2 – Echte Engine-Adaptionspfade (`adaptScientificPlan`)

| ID | Eingabe | Erwartung | Invariante | n |
|---|---|---|---|---|
| 2.1 | `progress_long` mit Zieltag in Entlastung bzw. Taper × 4 Distanzen (Längsschnitt wie `progression-diagnostics`) | kein Vorschlag, `info` | G-1 | 8 |
| 2.2 | `progress_quality` (10K-1, W13) mit Zieltag in Entlastung bzw. Taper | kein Vorschlag | G-1 | 2 |
| 2.3 | `intro_quality`: morgen Belastungsphase, Zieltag Entlastung bzw. Taper | kein Vorschlag | G-3 | 2 |
| 2.4 | dieselben drei Pfade in Belastungswochen | byte-gleich zu Base | keine Regression | 3 |
| 2.5 | nächster Long Run geschützt, übernächster nicht | kein Vorschlag | G-2 | 1 |
| 2.6 | an geschützten Tagen: `reduced`, `hold`, Lastsignal (negatives Feedback, Spike, Wochenbudget), Kalender über Renntag ±1 (Rev. 3) × 4 Distanzen; Stufe I einmal; zusätzlich: `B2Context` bestätigt jeden von `adapt.ts` erzeugten Kalenderauslöser (§5.4) | Vorschau entsteht und besteht Stufe 2 | K1/K2 | 21 |
| 2.7 | `stop` | nur Overlay | unverändert | 1 |
| 2.8 | alle 96 verschiedenen instanziierten Reduktionsübergänge aus `review-corrections-results.json` | Stufe 2 akzeptiert | keine Fehlblockade | 96 |
| | | | **Summe** | **134** |

### Ebene 3 – Vollständige Planrevisionen (`validateScientificRevision`, manipuliertes `next`)

| ID | Eingabe | Erwartung | Invariante | n |
|---|---|---|---|---|
| 3.1 | `next` ändert Deload-Marke, `phases`, `pace`, `racePaceSecondsPerKm`, Wochenphase, `revision` +2 | `plan_metadata_changed` | V-1 | 6 |
| 3.2 | Reduktion an A (geschützt) + Steigerung an B (ungeschützt); dasselbe mit B geschützt | akzeptiert / abgelehnt | Grenze zu B-4, V-4 | 2 |
| 3.3 | historische Erhöhung an geschütztem Tag besteht; neue Reduktion anderswo | akzeptiert | V-6 | 1 |
| 3.4 | Verlagerung von ungeschütztem auf geschützten Tag | abgelehnt | V-2 | 1 |
| 3.5 | geschützt: W22 «5»→«7» (gleiche Dauer); W11 «4x15s»→«5x15s»; W08 «50»→W22 «5» | abgelehnt | V-2 | 3 |
| | | | **Summe** | **13** |

### Ebene 4 – Undo (`previewRevisionUndo`, echter Pfad)

| ID | Eingabe | Erwartung | Invariante | n |
|---|---|---|---|---|
| 4.1 | Progression W13 (Reproduktion 10K-1 bzw. «3x3»→«2x3»): `hold`, `reduced`, `normal`, `stop` | `safety`, `safety`, zulässig, `safety` | R-1, R-3 | 4 |
| 4.2 | Undo `intro_quality` (easy zurück): `hold`; `stop` | zulässig; `safety` | R-2, R-1 | 2 |
| 4.3 | Undo Sicherheitsreduktion: `normal`; weiter `reduced`; `normal` + Lastsignal; `normal` + Ermüdungsvorsicht mit Qualitätseinheit im Horizont; dasselbe mit Long Run; `normal` + Renntag an `d+1` (Rev. 3; ersetzt den Fall «Fussball heute aufgezeichnet») | zulässig, `safety`, `safety`, `safety`, zulässig, `safety` | R-3, R-4 | 6 |
| 4.4 | geschützter Tag: Wiederherstellung = `ref(d)`; historische Erhöhung über `ref(d)`; K3-Rückstufung | zulässig, `invalid`, zulässig | R-5, K5 | 3 |
| 4.5 | kombinierter Eintrag (Reproduktion 5K-2): eine Einheit scheitert; beide bestehen | ganz abgelehnt; zulässig | atomar je Einheit | 2 |
| 4.6 | Ersatzeinheit verknüpft bzw. abgeschlossen | `linked_or_reviewed` | R-0 | 1 |
| 4.7 | historischer Eintrag unlesbar, geschützter Tag | `invalid` | V-5 | 1 |
| | | | **Summe** | **19** |

### Ebene 5 – Legacy-Upgrade (`previewScientificUpgrade` + `serverValidateNext`)

| ID | Eingabe | Erwartung | Invariante | n |
|---|---|---|---|---|
| 5.1 | Legacy-Plan, Wettkampf in 9 Tagen, `fresh` × 4 Distanzen | zulässig, V-1/V-2 nicht angewendet, keine Wachstums-Codes | UP-a bis UP-e | 4 |
| 5.2 | dasselbe `reduced` | keine fordernde Einheit im Horizont | UP-b | 1 |
| 5.3 | dasselbe `hold` | `blocked` | UP-b | 1 |
| 5.4 | Upgrade eines 2.x-Plans | `current_version` | UP-a | 1 |
| 5.5 | erste Revision nach Upgrade im Taper mit Wachstumskandidat | kein Vorschlag; manipuliert abgelehnt | V-1, V-2 nach Upgrade | 1 |
| 5.6 | manipuliertes Upgrade-`next` mit `LONG_RUN_STEP_CANDIDATE` | `upgrade_growth_marker` | UP-d | 1 |
| | | | **Summe** | **9** |

### Ebene 6 – Server-Integration (`handleScientificAction` + `tests/support/scientificDbFake.mjs`)

| ID | Eingabe | Erwartung | Invariante | n |
|---|---|---|---|---|
| 6.1 | Request mit Feld `events` | 400 `invalid_request` | kein Client-Kalender (bleibt unter Running Only) | 1 |
| 6.2 | Revision an geschütztem Tag: Wachstum nicht vorgeschlagen; Reduktion gespeichert und bestätigt | kein Vorschlag / 200 | Stufe 1+2 im Server | 2 |
| 6.3 | eingeschleuste erhöhende Vorschau (Double) bei `mode = off` bestätigen | 403 `not_enabled` | Gate §10.2 | 1 |
| 6.4 | zwei Checks parallel | 200, dann 409 `stale_state` | CAS | 1 |
| 6.5 | neue Nicht-Lauf-Aktivität zwischen Vorschau und Commit | 409 `stale_basis` | Fingerprint (Veraltung, keine Kalenderlast) | 1 |
| 6.6 | Status-/Feedback-Änderung zwischen Vorschau und Commit | 409 `stale_state` | CAS | 1 |
| 6.7 | TTL bzw. Zürcher Tageswechsel | 410 `expired` | unverändert | 1 |
| 6.8 | Replay derselben `requestId` | 200 `replayed` | idempotent | 1 |
| 6.9 | `status` meldet Regelstand `cp-b2-1` | – | Gate 6 | 1 |
| 6.10 | Undo und Plan-Check parallel | einer 200, anderer 409 | CAS | 1 |
| | | | **Summe** | **11** |

### Ebene 7 – Datenbank und Commit (bestehender Integrations-Workflow, `tests/fixtures/peki-scientific-server-assertions.sql`)

| ID | Eingabe | Erwartung | n |
|---|---|---|---|
| 7.1–7.5 | CAS `stale_state`; `expired`; `mode = off` blockiert ausstehende Bestätigung; Guard-Trigger blockiert Inhaltsänderung ausserhalb des Commits; Protokoll append-only | wie heute | 5 |
| 7.6 | Eintrag mit `change.rules` besteht `document_errors` und Guard | akzeptiert | 1 |
| | | **Summe** | **6** |

### Ebene 8 – Regression gegen die Base

Rev. 3: Bei Reihenfolge A ist die Base der Stand **nach** dem Running-only-Bereinigungs-PR, nicht mehr `9e7d2df`. Die
Golden-Matrix wird dort einmal neu erzeugt (Scope-Dokument §9.1); B-2 vergleicht danach dagegen.


| ID | Eingabe | Erwartung | n |
|---|---|---|---|
| 8.1 | Golden-Matrix 252/252/216 und `reductionPlan`-Auslagerung | byte-gleich in Belastungswochen | 1 |
| 8.2 | bestehende Scientific-Testsuiten | grün | 1 |
| 8.3 | historischer Plan mit Einträgen ohne `rules`: öffnen; Revision ausserhalb des Schutzes | unverändert lesbar; akzeptiert | 2 |
| 8.4 | von Base-Code gespeicherte Vorschau, Commit mit neuem Code bei `mode = pilot` | wird **ohne** B-2-Prüfung bestätigt (dokumentierte Grenze; deshalb Gate 4/5) | 1 |
| 8.5 | Rollback: Base-Code liest Einträge mit `rules` (Undo-Parsing, Dokumentvalidierung) | lesbar, kein Fehler | 2 |
| | | **Summe** | **7** |

### Fallzahl

| Ebene | n |
|---|---|
| 1 Vergleichsregel | 53 |
| 2 Engine-Pfade | 134 (davon 96 datengetrieben aus den instanziierten Übergängen) |
| 3 Planrevisionen | 13 |
| 4 Undo | 19 |
| 5 Legacy-Upgrade | 9 |
| 6 Server-Integration | 11 |
| 7 Datenbank/Commit | 6 |
| 8 Regression | 7 |
| **Summe** | **252** |

Die Running-only-Abnahmekriterien (RO-E1 bis RO-C4, 20 Fälle) gehören zum Bereinigungs-PR und sind im
[Scope-Dokument §9.2](CP_SCIENTIFIC_RUNNING_ONLY_SCOPE.md) geführt. Sie sind nicht in den 252 Fällen enthalten. Kein
B-2-Fall hängt vollständig von Multisport ab; 2.6 und 4.3 wurden auf den Renntag umgestellt, 6.5 bleibt als
Veraltungstest.

Die frühere Kreuzung aller 7 260 Vorlagenwechsel (K-1, 14 520 Fälle) entfällt. In der K-Regel ist kein Vorlagenwechsel
ausser K2/K4 zulässig; das prüfen 1.5, 1.7 und 1.9 gezielt. **Akzeptanz:** alle Fälle exakt wie erwartet, keine
Toleranz.

---

## 9. B-4 als zwingende Pilotvoraussetzung (P1-6)

- B-4 ist ein **eigenständiges technisches Arbeitspaket** und muss **nicht** im selben PR wie B-2 umgesetzt werden.
- B-4 ist **vor jedem Scientific-Pilot** technisch zu korrigieren und unabhängig zu prüfen.
- Die reproduzierte Wiederverwendung derselben Progressionsnachweise ist ein **technischer Befund** **[R]**
  (`adapt.ts:126–128`, `157–160`; `progression-results.json`: Stapeln auch in Belastungswochen).
- Künftige Progressionsraten und weitergehende Regeln bleiben Gegenstand von **SW-29**.
- Die Optionen aus der Vorversion bleiben gültig und werden hier nicht erweitert:
  - Nachweisidentitäten N-1 (geplante Einheit), N-2 (`linkedActivityId`), N-3 (beides);
  - Verbrauchsmarker M-1 (`change.evidence`, ohne Migration), M-2 (abgeleitet), M-3 (Tabelle);
  - neue Aktivitäten dürfen einen verbrauchten Zeitraum nicht erneut öffnen.
- B-2 schützt Entlastung und Taper; B-4 verhindert Wiederverwendung auch in Belastungswochen. Testfall 3.2 markiert
  die Grenze.

---

## 10. Versionsstrategie und Rollout (P2-2)

### 10.1 V-A (übernommen)

- `SCIENTIFIC_ENGINE_VERSION` bleibt **2.0.0**. Keine Neustempelung bestehender Pläne. Keine Migration.
- Jeder neue Revisions- und Undo-Eintrag erhält in `change` den festen, unveränderlichen Bezeichner
  **`"rules": "cp-b2-1"`**. Ein fehlendes Feld bedeutet «vor B-2».
- `status` meldet den Regelstand (`rules: "cp-b2-1"`), damit die tatsächlich aktive Edge-Version ohne Codezugriff
  prüfbar ist.
- Der Marker ist ein **Auditmerkmal, kein Schutzmechanismus**. Der Schutz liegt allein in Stufe 1, Stufe 2, CAS und
  den Gates.
- Die langfristige Trennung von Plan- und Implementierungsversion (V-B: Spalte `implementation_version`, Protokoll 2,
  Migration) bleibt ein **separater Architekturauftrag**. V-C und V-D bleiben verworfen.

### 10.2 Verbindliche Rollout- und Rollback-Gates

Vor jedem Deployment **und** jeder Rücknahme einer sicherheitsrelevanten Version von `peki-scientific`:

| Gate | Inhalt | Prüfung |
|---|---|---|
| 1 | Scientific-Modus deaktivieren bzw. den deaktivierten Zustand verifizieren | Read-only-Abfrage des Zugriffsmodus = `off` |
| 2 | Neue Vorschauen und Bestätigungen gesperrt | folgt aus `off`: `store_preview` und `commit` prüfen den Zugriff (Migration 9.5d5, Zeilen 491–617) |
| 3 | Laufende Requests berücksichtigen | Wartezeit nach Gate 1, mindestens bis kein Request der alten Version mehr läuft (Funktionslogs) |
| 4 | Alte Vorschauen vollständig auslaufen lassen | ≥ 31 min nach Gate 1 bzw. Zürcher Tageswechsel |
| 5 | Offene, unverbrauchte Vorschauen read-only kontrollieren | Anzahl nicht verbrauchter, nicht abgelaufener Vorschauen = 0 |
| 6 | Tatsächlich aktive Edge-Version verifizieren | Funktionsversion in Supabase und `status.rules` (`cp-b2-1` bzw. fehlend nach Rollback) |
| 7 | Scientific nicht ohne separate Freigabe wieder aktivieren | `mode = pilot` nur nach eigener Freigabe |

- Ein Rollback auf eine Version ohne B-2-Schutz führt **nie** automatisch zur Wiederaktivierung eines Pilots; Gate 7
  gilt auch dann.
- Einträge mit `rules` bleiben nach einem Rollback erhalten und lesbar (Test 8.5). Der alte Code ignoriert das Feld.
- Pro Paket möglichst ein gebündeltes Deployment. Jede Aktion an Produktion braucht die Freigaben nach CLAUDE.md.

---

## 11. Entscheidungsmatrix

| ID | Entscheidung | Empfehlung | Zuständig |
|---|---|---|---|
| **E-4** | Scope §2 mit konservativer Übergangsregel (K0–K5), Entlastung und Taper; kein Belastungsvektor als Zulassungskriterium | annehmen | PO |
| **E-U1** (neu gefasst) | Undo-Regel §4.3: keine Lockerung; neue Sperren R-1 (Stopp), R-3 (Ermüdungsvorsicht, Lastsignal, Renntag), R-4 (Probelauf), R-5 (bis `ref(d)`) | annehmen | PO |
| **E-U2** | Ablehnungen mit bestehenden Status `safety`/`invalid`/`linked_or_reviewed` | bestehende Status (keine UI-Änderung) | PO |
| **E-K1** | **Entschieden (PO-Scope, Rev. 3):** Running Only. Kalender = Renntag und interner Laufkalender; externe Ereignisse und andere Sportarten → Backlog «Multisport-aware Coach Peki & External Calendar Integration» | – | PO (entschieden) |
| **E-RO4** | Reihenfolge: Running-only-Bereinigungs-PR vor B-2 (§5.4) | A | PO |
| **E-3a** | Versionsstrategie V-A mit Marker `cp-b2-1` und Gates §10.2 | annehmen (Review: GO) | PO |
| **E-3b** | Zeitpunkt V-B | eigener Architekturauftrag vor der ersten Regeländerung bei aktivem Pilot | PO |
| **E-S1** | SQL-Spiegel von V-2 | nicht für B-2 (Logikdopplung) | PO |
| **E-5** | B-4: eigenes Paket, zwingend vor jedem Pilot; Raten und Regeln über SW-29 | so festhalten | SW, dann PO |

---

## 12. GO / NO-GO

| Gegenstand | Entscheid | Bedingungen |
|---|---|---|
| **Späterer Implementierungsbeginn B-2** (eigener Draft-PR) | **GO**, sobald E-4, E-U1 und E-3a bestätigt sind und der Running-only-Bereinigungs-PR umgesetzt ist (§5.4) | rein einschränkend; keine neuen Parameter; keine Migration; Engine 2.0.0; Matrix §8 grün; unabhängiges Review vor dem Merge; Deploy nur mit Freigabe und Gates §10.2 |
| B-4 | **NO-GO** in diesem Schritt; **Pflicht vor jedem Pilot** | eigenes Paket, unabhängiges Review |
| Option A Kalender / Multisport | **NO-GO** (Running Only) | Backlog, Deferred |
| V-B | NO-GO in diesem Schritt | eigener Auftrag mit Migration |
| Scientific-Pilot | **NO-GO** | erst nach umgesetztem und geprüftem B-2, B-4 und F6 sowie den offenen SW-/MED-Entscheidungen |

**Nicht unabhängig überprüft [U]:** die Fallzahlen in §8 (rechnerisch aus den Tabellen). Die Annahme, dass
`buildWorkout` deterministisch ist, ist **[D]** belegt: 465 Planer-Einheiten der 12 Profile und 1 487 instanziierte
Ersetzungen, 0 Abweichungen (`determinism`). Nicht belegt ist sie für jede denkbare Plan-Pace; die Implementierung
prüft sie deshalb je Einheit, statt sie vorauszusetzen.
