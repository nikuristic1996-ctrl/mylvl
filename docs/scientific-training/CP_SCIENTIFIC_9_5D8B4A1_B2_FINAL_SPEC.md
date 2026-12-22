# Coach Peki – Phase 9.5d.8b.4a.1: Finale technische Spezifikation B-2 (keine Belastungserhöhung in Entlastung und Taper)

> **Status:** technische Spezifikation zur unabhängigen Prüfung. Sie ist **implementierungsreif formuliert, aber nicht
> umgesetzt.**
>
> **Was dieses Dokument nicht tut:**
> - keine produktive Codeänderung, keine Implementierung von B-2 oder B-4;
> - keine Änderung an F6, B-3 oder B-5;
> - keine neuen Trainingsparameter, keine Migration, keine Änderung der Engine-Version 2.0.0;
> - keine SW- oder MED-Freigabe, kein Merge, kein Deployment, keine Pilotaktivierung.
>
> **Basis:**
> - `main` = `9e7d2df46844b1a09a067b622f70ff4a8becead3`; alle Zeilenangaben beziehen sich auf diesen Stand.
> - Unabhängig geprüfter Doku-Head: `78525d5`.
> - Migration der Serverpfade: `supabase/migrations/20261220184835_peki_scientific_server_9_5d5.sql` (im Folgenden
>   «Migration 9.5d5»).
>
> **Ersetzt** §4 (B-2) der [Spezifikation 8b.4a](CP_SCIENTIFIC_9_5D8B4A_F6_B2_SPEC.md). Die F6-Teile dort bleiben
> unverändert.
>
> **Belege, reproduzierbar mit der echten Vorlagenbibliothek:**
> - [`repro-9-5d8b4a1/load-vector-check.mjs`](repro-9-5d8b4a1/load-vector-check.mjs) mit
>   [`load-vector-results.json`](repro-9-5d8b4a1/load-vector-results.json);
> - B-2-Befund: [`repro-9-5d8b4a/progression-results.json`](repro-9-5d8b4a/progression-results.json).

---

## 0. Kurzfassung

| Punkt | Ergebnis |
|---|---|
| **Scope (E-4, Vorschlag)** | Jede belastungserhöhende Änderung an einem geschützten Tag wird verhindert, gleich auf welchem Weg sie entsteht: Dauer, Wiederholungen, Wiederholungslänge, Intensität/RPE, anspruchsvollere Vorlage, zusätzliche Einheit, Verlagerung oder kombinierte Revision. |
| **Messgrösse** | Ein **Belastungsvektor Λ** pro Kalendertag: 13 Komponenten (12 aus den gespeicherten Segmenten, dazu die Distanz aus `distanceBandKm`), komponentenweiser Vergleich ≤, ohne Schwellenwert und ohne Toleranz (§2.3). |
| **Beleg** | Echte Bibliothek: Alle **148** heutigen Sicherheitsersetzungen werden dominiert, B-2 blockiert also keine Reduktion. Alle **66** Variantenstufen werden als Erhöhung erkannt, auch die 3 mit gleicher Dauer. |
| **Doppelte Absicherung** | Stufe 1 erzeugt keine Wachstumsvorschläge für geschützte Tage (`adapt.ts`). Stufe 2 lehnt jede Revision ab, die an einem geschützten Tag Λ erhöht (`validateScientificRevision`). Beides läuft in der Edge Function auf dem vertrauenswürdigen DB-Zustand; der SQL-Commit-Pfad sichert das per CAS. |
| **Undo** | Wird gegen den **aktuellen** Planzustand neu bewertet. Das Rückgängigmachen einer Progression ist immer zulässig. Das Rückgängigmachen einer Sicherheitsreduktion nur, wenn Coach Peki die wiederhergestellte Einheit heute nicht sofort wieder reduzieren würde; an geschützten Tagen höchstens bis zur ursprünglichen Planreferenz (§4). |
| **Version (E-3)** | Minimal: Engine-Version 2.0.0 bleibt, Regelstand im Audit-Eintrag, Umstellung organisatorisch über die bestehende Abschaltung. Langfristig: Planversion und Implementierungsversion trennen (Migration, eigener Auftrag) (§9). |
| **Matrix** | 51 Fallklassen mit **15 212 Einzelfällen**, alle über echte Codepfade (§6). |
| **GO/NO-GO** | **GO** für die spätere Implementierung von B-2, sobald der PO E-4, E-U1 und E-3a bestätigt hat. NO-GO für den Pilot bis zur Umsetzung, zum unabhängigen Review und zu F6 (§11). |

---

## 1. Ist-Analyse: Codepfade und Lücken

### 1.1 Schreibpfad eines 2.x-Plans heute

1. **Browser** → Edge Function `peki-scientific` (`supabase/functions/peki-scientific/handler.ts`) →
   `handleScientificAction` (`server.ts:166`).
2. **Vorschau** (`server.ts:194–271`):
   - `readState()` liest den gespeicherten Zustand roh; dieser Wert ist auch die CAS-Referenz.
   - Danach `readBasis`, `readLinkedWorkoutIds`.
   - Die Edge Function berechnet `next` **selbst**:
     - Revision: `adaptScientificPlan`;
     - Undo: `previewRevisionUndo`;
     - Erstellung/Upgrade: Planer bzw. Upgrade.
   - Anschliessend `serverValidateNext` (`server.ts:149–160`) → `validateScientificRevision` (`revision.ts:244–284`)
     → `validatePlanInvariants` (`revision.ts:287–323`).
   - Danach `storePreview` → SQL `peki_scientific_store_preview` (Migration 9.5d5, Zeilen 491–534). Diese Funktion
     prüft Zugriff (`mode = pilot`, Grant, Opt-in), Dokumentstruktur, TTL ≤ 31 min, gleichen Zürcher Tag und
     `next.plan.engineVersion = p_engine_version`.
3. **Bestätigung** (`server.ts:183–187`) → SQL `peki_scientific_commit` (Zeilen 536–617):
   - Sperren: zuerst die Vorschauzeile, dann die Zustandszeile.
   - Replay bei bereits verbrauchter Vorschau.
   - Prüfungen: Engine-Version gleich, Ablauf/Tag, Zugriff, **CAS** (`v_current = expected_state`), Datenbasis,
     Link-Tabelle, Struktur.
   - Schreiben mit Commit-Token.
4. **Guard-Trigger** `peki_guard_scientific_state` (Zeilen 648–781):
   - Jeder andere Schreibpfad darf an einem 2.x-Plan nur Status, Links und Feedback ändern (Maske), plus einen
     geprüften Audit-Eintrag.
   - Das Anpassungsprotokoll ist append-only.

**Folge:** Ein 2.x-Plan ändert seinen Inhalt nur über eine Vorschau, die die Edge Function gebaut und geprüft hat.
Der Commit stellt per CAS sicher, dass die Prüfung auf genau dem Zustand erfolgte, der überschrieben wird.

### 1.2 Lücken für B-2

| ID | Lücke | Stelle | Folge |
|---|---|---|---|
| **L-1** | Kein Phasen- oder Entlastungsfilter für `progress_quality`, `progress_long` und `intro_quality`. `intro_quality` prüft nur die Phase von **morgen** (`phaseOf(today+1)`), nicht die des Zieltags. | `adapt.ts:120–171` (`141`) | Wachstum an Entlastungs- und Tapertagen; Belege in `progression-results.json` |
| **L-2** | Die Servervalidierung prüft nur Struktur, harte Tage, Qualitätsfrequenz, Dosisdeckel und Long-Run-Deckel. Es gibt keine Phasen- oder Belastungsprüfung. | `revision.ts:244–323` | Erhöhende Revisionen werden gespeichert |
| **L-3** | Wochencontainer (`weeks[].scientific`, `phase`, `objective`) und `plan.scientific` (Phasen, Basis) sind vom Vergleich **ausgenommen**. | `revision.ts:259–262` | Eine fehlerhafte Revision könnte Phasen oder Entlastungsmarken unbemerkt ändern und damit die Schutzklassifizierung späterer Checks verfälschen |
| **L-4** | `peki_scientific_commit` prüft nur Struktur, keine Belastung. | Migration 9.5d5, Zeile 597 | Richtig, solange die Edge Function autoritativ prüft und CAS greift; eine vor dem Deploy gespeicherte Vorschau würde aber ungeprüft bestätigt (§7) |
| **L-5** | Undo prüft nur `allowsDemanding`. Es gibt keine Neubewertung von Lastsignalen, Kalenderkonflikten, Ermüdungsvorsicht oder geschützten Tagen. | `adapt.ts:204–232` (`220`) | Eine notwendige Reduktion lässt sich durch Undo umgehen |
| **L-6** | `store_preview` koppelt die Planversion an die Implementierungsversion. | Migration 9.5d5, Zeile 514; `adapt.ts:189` | Ein Versionssprung würde Revisionen bestehender Pläne blockieren (§9) |
| **L-7** | Dieselben Nachweise rechtfertigen beliebig viele Schritte (→ B-4) | `adapt.ts:157–160` | Stapeln auch in Belastungswochen (§8) |

---

## 2. Scope und Definitionen (E-4, vorgeschlagen verbindlich)

### 2.1 Geschützter Tag

`protected(d)` gilt für einen Kalendertag `d` (Europe/Zurich, reine Datumsstrings über `pekiAddDays`/`pekiMondayOf`),
wenn **mindestens eine** Quelle zutrifft. Alle Quellen stammen aus dem **vorherigen, vertrauenswürdigen** Zustand
(§3.1).

| Quelle | Definition | Zweck |
|---|---|---|
| **P-a** neu berechnet | `d ∈ [eventDate − H.taper[goal].days, eventDate]`. Gerechnet aus dem unveränderlichen `profile.eventDate`, aus `goalKey(profile.distanceKm)` und dem bestehenden Konfigurationswert (nur gelesen). | unabhängig von gespeicherten Metadaten |
| **P-b** gespeicherte Phasen | `plan.scientific.phases` ordnet `d` der Phase `taper` oder `race` zu | tagesgenauer Phasenkalender des Planers |
| **P-c** Wochenmarke | Die Montag-Woche von `d` hat `scientific.deload = true` **oder** `reasonCodes` enthält `TAPER_PROTECT` **oder** `phase ∈ {taper, race}` | Entlastungswochen; 2.0.0-Taperwochen inklusive der zu früh reduzierten Tage |

Hinweise:
- Entlastungswochen lassen sich nicht aus dem Profil neu berechnen, weil sie vom Erzeugungskontext abhängen. Ihre
  Unverfälschbarkeit sichert die neue Invariante **V-1** (§3.2).
- Die Vereinigung ist konservativ: Eine verfälschte oder fehlende Einzelquelle kann den Schutz nur erweitern, nicht
  aufheben, solange P-a gilt.

### 2.2 Belastungserhöhende Änderungen (vollständige Liste)

| Art | Beispiel (echte Vorlagen) | Erkannt durch Λ-Komponente |
|---|---|---|
| `progress_long` | W08 «55» → «60» | Sekunden (alle Stufen), RPE-Sekunden |
| `progress_quality` | W13 «2x3» → «3x3» | Wiederholungen, Sekunden ≥ T4 |
| `intro_quality` | W05 → W13/W15/W22 | Anzahl/Stufensekunden, Lastklasse, max. RPE |
| Dauersteigerung | jede längere Variante | Sekunden ≥ T0 |
| zusätzliche Wiederholungen | W11 «4x15s» → «5x15s» | Wiederholungen |
| längere Wiederholungen | W16 «5x2» → «4x2.5» | **längstes Arbeitssegment** (ohne diese Komponente nicht erkannt) |
| höhere Intensität bei gleicher Dauer | W22 «5» → «7», W23 «8» → «10», W03 Gehpausen → Laufanteile | Sekunden ≥ T1/T2/T4 |
| höhere RPE | jede Vorlage mit höherem RPE-Ziel | max. RPE, RPE-Sekunden |
| anspruchsvollere Vorlage | W08 «50» → W22 «5» (35 min, aber moderater Anteil) | Stufensekunden, Lastklasse |
| zusätzliche Einheit | neue Einheit an einem Tag ohne Einheit | Anzahl |
| Verlagerung | Einheit von Tag A auf geschützten Tag B | Λ(B) steigt |
| kombinierte Revision | Reduktion an Tag A + Steigerung an Tag B | Prüfung je Tag, **keine Verrechnung** zwischen Tagen oder Komponenten |
| längere Distanz | grösseres `distanceBandKm.max` | Distanzkomponente (§2.3) |

### 2.3 Belastungsvektor Λ (pro Tag)

Λ(d) ist die komponentenweise Summe bzw. das Maximum über alle Einheiten an `d` (ohne `race`). Gerechnet wird aus den
**gespeicherten Segmenten**. `validateScientificDocument` erzwingt, dass sie exakt der Vorlagen-Variante entsprechen
(`planDocument.ts:107–111`); sie sind also nicht frei wählbar.

| # | Komponente | Aggregation über den Tag |
|---|---|---|
| 1 | Anzahl Einheiten (ohne W01 Ruhe) | Summe |
| 2–7 | Sekunden mit Intensitätsstufe ≥ T0 … ≥ T5. Stufen als reine Ordnung der vorhandenen Zonen: T0 walk/none, T1 easy, T2 moderate, T3 strides, T4 threshold/fastAerobic, T5 racePace/race | Summe |
| 8 | Arbeitswiederholungen in fordernden Zonen (`part = work`, Zone ∈ `DEMANDING_ZONES`, `library.ts:147`) | Summe |
| 9 | längstes einzelnes Arbeitssegment in fordernder Zone | Maximum |
| 10 | höchste RPE-Obergrenze (`rpe[1]`) | Maximum |
| 11 | RPE-gewichtete Sekunden Σ `seconds × rpe[1]` | Summe |
| 12 | Lastklassen-Rang (low < moderate < demanding < high) | Maximum |
| 13 | `distanceBandKm.max`, falls vorhanden | Summe |

**Erhöhung:** Λ_next(d) ≰ Λ_prev(d), also mindestens eine Komponente grösser.
- Komponenten werden nicht gegeneinander verrechnet; es gibt keine Gewichtung und keine Toleranz.
- Die Stufenordnung ist **kein Trainingsparameter**. Sie ordnet nur die bestehenden Zonen und legt keine Dosis fest.

**Beleg** ([`load-vector-results.json`](repro-9-5d8b4a1/load-vector-results.json)):
- `W06 «20»` bzw. `W04 «20»` wird von **allen 148** Paaren mit fordernden Varianten dominiert.
- **66/66** Variantenstufen werden als Erhöhung erkannt.
- Von 7 260 geordneten Vorlagenwechseln wären 1 770 an geschützten Tagen zulässig (alle Reduktionen) und 5 490
  gesperrt.

### 2.4 Nicht betroffen (ausdrücklich erlaubt)

- Ersetzungen, die Λ an jedem geänderten geschützten Tag nicht erhöhen: `reduce`, `drop`, Sicherheitsersetzungen,
  Lastsignal- und Kalenderreduktionen.
- `safety_overlay` (keine Planänderung).
- Wachstum an **ungeschützten** Tagen (normale Belastungswochen). Dort gelten die bestehenden Regeln; das Stapeln ist B-4.

---

## 3. Autoritative serverseitige Prüfung

### 3.1 Vertrauenswürdige Zustände

| Zustand | Quelle | Warum vertrauenswürdig |
|---|---|---|
| `prev` | `deps.readState()`: der gespeicherte DB-Zustand, roh | Nur über `peki_scientific_commit` oder Status-/Feedback-Pfade geschrieben (Guard-Trigger); beim Commit per CAS als `expected_state` erneut verglichen |
| `next` | von der Edge Function selbst berechnet (`adaptScientificPlan` / `previewRevisionUndo`) | Der Browser sendet nie einen Plan (`server.ts:266`, «For display only») |
| Klassifizierung `protected(d)` | **nur aus `prev`** (§2.1) und aus dem unveränderlichen Profil | `next` darf die Schutzklassifizierung nicht beeinflussen |

### 3.2 Stufe 1 – keine unzulässigen Vorschläge (`adapt.ts`)

- **G-1** Vor jedem Wachstumskandidaten gilt: Ist `protected(Zieltag)` erfüllt, wird **kein** Vorschlag erzeugt,
  sondern `info` mit einem bestehenden Reason-Code (`TAPER_PROTECT` bzw. `DELOAD_WEEK`). Das betrifft
  `progress_quality`, `progress_long` und `intro_quality`.
- **G-2** Kein Ausweichen auf die nächste Einheit, damit sich keine Progression verschiebt.
- **G-3** `intro_quality` prüft die Phase des **Zieltags**, nicht die von morgen (behebt L-1).
- **G-4** Ein Vorschlag, der dennoch Stufe 2 verletzen würde, wird verworfen (`noChange` + `info`), wie heute bei
  Validierungsfehlern (`adapt.ts:186–187`).
- **G-5** Die Safety-, Kalender- und Lastsignalpfade bleiben unverändert.

### 3.3 Stufe 2 – keine unzulässigen Revisionen (`validateScientificRevision`)

Die Prüfung läuft für die Arten `revision` und `undo` nach den bestehenden Prüfungen:

| Regel | Inhalt | Verletzungscode |
|---|---|---|
| **V-1** Metadaten unveränderlich | `prev.plan.scientific` ist bis auf `revision` (genau +1) kanonisch gleich `next.plan.scientific`. Jeder Wochencontainer bleibt bis auf `workouts` byte-identisch (Anzahl, `number`, `startsOn`, `endsOn`, `phase`, `objective`, `scientific`). Schliesst L-3. | `plan_metadata_changed` |
| **V-2** Tagesvergleich | Für jeden Tag `d` mit `protected(d)` (Klassifizierung aus `prev`) gilt Λ_next(d) ≤ Λ_prev(d) komponentenweise. Gezählt werden nur offene Tage (`d > today`); vergangene Einheiten sind ohnehin geschützt. | `growth_in_protected_period` |
| **V-3** Identität | Bestehende Einheiten sind entweder byte-identisch oder entfernt (heute bereits `revision.ts:278–279`). Eine neue Einheit hat eine neue ID. Ein Datumswechsel derselben ID ist damit unmöglich. Verschiebungen erscheinen als «entfernt an A, neu an B» und werden über V-2 an B geprüft. | bestehende Codes |
| **V-4** Keine Verrechnung | V-2 gilt je Tag und je Komponente. Eine Reduktion an Tag A erlaubt keine Steigerung an Tag B. | – |
| **V-5** Undo | Ein Undo unterliegt V-1 und V-2. Die Ausnahmen sind ausschliesslich in §4 geregelt. | – |
| **V-6** Relativ | Geprüft wird die **Differenz** `prev → next`. Bestehende, früher bestätigte Erhöhungen blockieren keine spätere Revision, insbesondere keine Reduktion. | – |

- **Ort:** `revision.ts` (gemeinsam für Browser-Vorschau und Server). `server.ts` braucht keine Änderung, weil
  `serverValidateNext` bereits für `revision` und `undo` `validateScientificRevision` aufruft (`server.ts:159`).
- **Client:** Der Server antwortet `422 plan_rejected` mit `violation`. Der Client zeigt Ablehnungen generisch an
  (`src/features/peki/scientificProtocol.ts:72`); eine UI-Änderung ist nicht nötig.

### 3.4 Persistenz, Nebenläufigkeit, Datenbank

| Thema | Verhalten | Änderung nötig? |
|---|---|---|
| **Persistierte Vorschau** | Enthält das vollständige, in Stufe 2 geprüfte `next`. Die Bestätigung nennt nur die `requestId`; der Browser kann den Inhalt nicht ersetzen. | nein |
| **Veraltete Vorschau** | Commit lehnt ab, wenn `v_current ≠ expected_state` (`stale_state`, MP409), bei abweichender Datenbasis (`stale_basis`), nach Ablauf oder Tageswechsel (`expired`, MP410) | nein |
| **Konkurrierende Plan-Checks** | Zwei Vorschauen auf denselben `expected_state`: Die erste Bestätigung gewinnt, die zweite scheitert am CAS. Sperrreihenfolge Vorschau → Zustand (`for update`). Jeder neue Check rechnet auf dem neuen Zustand und durchläuft Stufe 1 und 2. Es entsteht kein Stapeln an geschützten Tagen. | nein |
| **Idempotenz** | Wiederholte Bestätigung derselben `requestId` → Replay ohne erneutes Schreiben | nein |
| **CAS** | garantiert, dass die Klassifizierung aus `prev` beim Commit noch gilt | nein |
| **Guard-Trigger** | verhindert jede inhaltliche Änderung eines 2.x-Plans ausserhalb des Commits (Maske). B-2 muss deshalb nicht in SQL nachgebaut werden. | nein |
| **Edge-Function-Validierung** | autoritative Stelle für V-1 und V-2. SQL prüft weiterhin nur die Struktur (bewusste Arbeitsteilung, L-4). | ja (TS, `revision.ts`) |
| **Fehlercodes** | nie SQLSTATE-Klasse 40 (bestehende Regel); neue Codes nur als 422-Verletzung im TS-Pfad | – |
| **Defence in depth in SQL (optional, langfristig)** | Ein SQL-Spiegel von V-2 wäre möglich, verdoppelt aber die Logik (Λ in PL/pgSQL). **Nicht empfohlen** für B-2; Alternative ist §9 V-B. | spätere Entscheidung |

---

## 4. Sichere Undo-Regel

### 4.1 Grundsatz

Ein Undo wird **zum Zeitpunkt der Anfrage** gegen den **aktuellen** Planzustand und die **aktuelle** Sicherheitslage
neu bewertet. Massgebend ist nicht der Zustand zur Zeit der rückgängig gemachten Anpassung.

**Planreferenz `ref(d)`:** die Einheiten des Tages `d`, wie sie vor der **ersten** Revision an `d` bestanden.
- Rekonstruiert aus dem vertrauenswürdigen `prev`: Die Revisionseinträge werden von neu nach alt zurückgespult
  (`change.after` → `change.before`, Undo-Einträge eingeschlossen).
- Das Anpassungsprotokoll ist append-only (Guard-Trigger) und daher vertrauenswürdig.
- Ohne frühere Revision an `d` ist `ref(d)` die aktuelle Einheit.

### 4.2 Klassifizierung der rückgängig gemachten Anpassung

Die Art der Anpassung ergibt sich aus den Reason-Codes in `change.after` bzw. aus einem Drop (`after` leer).

| Fall | Erkennung | Regel |
|---|---|---|
| **U-1** Progression rückgängig | `after` enthält `LONG_RUN_STEP_CANDIDATE`, `QUALITY_PROGRESSION_CANDIDATE` oder `QUALITY_INTRO_ELIGIBLE` | **Zulässig**, wenn das Ergebnis an jedem betroffenen Tag Λ nicht erhöht. Bei echten Progressionen trifft das immer zu (Beleg 66/66). Gilt in jedem Sicherheitszustand: Es ist eine Reduktion. |
| **U-2** Sicherheits-, Lastsignal- oder Kalenderreduktion rückgängig | `after` enthält `RECOVERY_REDUCE`, `RECOVERY_HOLD` (Drop), `SAME_OR_ADJACENT_HARD_DAY`, `DISTANCE_SPIKE_REVIEW` oder `WEEK_BUDGET_REVIEW` | Zulässig **nur**, wenn alle Bedingungen erfüllt sind: (a) aktueller Sicherheitszustand `normal` und keine Ermüdungsvorsicht; (b) **kein** aktuelles Lastsignal (dieselbe Berechnung wie `adapt.ts:98–109`); (c) kein Kalenderkonflikt ±1 Tag mit einem aktuellen Ereignis; (d) Probelauf: `adaptScientificPlan` auf dem Zustand nach dem Undo darf die wiederhergestellte Einheit **nicht** sofort reduzieren oder streichen; (e) an geschützten Tagen gilt Λ(wiederhergestellt) ≤ Λ(`ref(d)`). Sonst Ablehnung mit dem bestehenden Status `safety` bzw. bei (e) `invalid`. |
| **U-3** Sicherheitslage seither geändert | aktueller Zustand `hold`/`reduced`/`stop` oder `unknown` | U-1 bleibt zulässig (Reduktion). U-2 wird abgelehnt. |
| **U-4** Tag inzwischen geschützt bzw. Zeitablauf in die Schutzphase | `protected(d)` aus dem aktuellen `prev` | U-2 nur bis höchstens `ref(d)` (U-2e). Ein Undo, das eine vor der Regel bestätigte Erhöhung wiederherstellen würde, wird abgelehnt. |
| **U-5** Historische Anpassung vor Einführung der Regel | Eintrag ohne Regelstand (§9 V-A: `change.rules` fehlt) | Gleiche Regeln wie U-1 bis U-4. Ein Undo einer historischen Erhöhung (Reduktion) ist zulässig. Ein Undo einer Reduktion, die eine historische Erhöhung wiederherstellen würde, ist an geschützten Tagen über U-2e auf `ref(d)` begrenzt. Bestehende Pläne werden nicht automatisch verändert. |
| **U-6** Undo eines Undo | `change.undo` vorhanden | Bleibt wie heute nicht angeboten (`undoableRevisions`, `server.ts:272`) |
| **U-7** Identität | Die Ersatzeinheiten aus `change.after` sind noch offen, unverknüpft, ohne Feedback und in der Zukunft (heute bereits `adapt.ts:214–216`) | unverändert; dazu V-1 und V-2 auf dem Undo-Ergebnis |

### 4.3 Begründung

- Es gibt weder eine pauschale Freigabe noch eine pauschale Sperre.
- Reduktionen sind immer möglich.
- Erhöhungen per Undo nur, wenn die Sicherheitslogik sie heute selbst nicht zurücknehmen würde, und nie über die
  ursprüngliche Planreferenz eines geschützten Tages hinaus.
- **Verhaltensänderung gegenüber heute:** U-1 unter `hold` wäre neu zulässig; heute lehnt `adapt.ts:220` ab, weil
  `before` fordernd ist. Entscheidung **E-U1**.

---

## 5. Betroffene Dateien und Codepfade (spätere Implementierung)

| Datei | Änderung | Pfad |
|---|---|---|
| `shared/domain/peki/scientific/adapt.ts` | G-1 bis G-4 (Wachstumsfilter); Undo-Neubewertung U-1 bis U-5 in `previewRevisionUndo` | Revision- und Undo-Vorschau |
| `shared/domain/peki/scientific/revision.ts` | `protectedDays(prev)`, `loadVector(workouts)`, `planReference(prev, d)`; V-1 und V-2 in `validateScientificRevision`; zwei neue `RevisionViolation`-Werte | gemeinsam Browser und Server |
| `shared/domain/peki/scientific/library.ts` | nur gelesen (Segmente, `DEMANDING_ZONES`; ggf. Export der Konstante) | – |
| `shared/domain/peki/scientific/config.ts` | nur gelesen (`H.taper`); **keine** neuen Werte; Version unverändert | – |
| `shared/domain/peki/scientific/server.ts` | keine Änderung | `serverValidateNext` |
| `supabase/functions/peki-scientific/*` | keine Codeänderung; Neu-Deploy erst nach separater Freigabe | Edge Function |
| `supabase/migrations/*` | **keine** | – |
| `src/features/peki/*` | keine (generische Fehlermeldung; bestehende Undo-Status `safety`/`invalid`) | UI |
| Tests | neu `tests/pekiScientificB2.test.mjs`; Erweiterung `pekiScientificTrace.test.mjs:125`, `pekiScientificServer.test.mjs`, `pekiScientificHandler.test.mjs`; SQL-Regression unverändert über `tests/fixtures/peki-scientific-server-assertions.sql` | §6 |

---

## 6. Gezielte B-2-Testmatrix

### 6.1 Grundsätze

- Jeder Fall läuft über **echte produktive Codepfade**:
  - `adaptScientificPlan`, `previewRevisionUndo`, `validateScientificRevision`;
  - `handleScientificAction` mit dem bestehenden DB-Double (`tests/support/scientificDbFake.mjs`, CAS/Expiry wie SQL);
  - für SQL-Regressionen der bestehende Integrations-Workflow.
- **Keine reine No-Change-Matrix:** Jede Fallklasse enthält mindestens einen Fall mit tatsächlicher Planänderung.
  Negativfälle geben **manipulierte `next`-Zustände** direkt an `validateScientificRevision`, um Stufe 2 unabhängig
  von Stufe 1 zu prüfen.
- **Parametrisierung:**
  - Wettkampfdistanzen D = {5k, 10k, hm, m};
  - Wochentyp W = {Belastung, Entlastung, Taper};
  - bei Bedarf Stufe {E, X} (Stufe I: kein Wachstum, nur Negativkontrolle).
- Synthetische Profile; feste Zeitpunkte; `TZ` ∈ {Europe/Zurich, UTC} mit identischem Ergebnis.

### 6.2 Fallklassen

Spalten: **Erw.** = erwartete Entscheidung; **Inv.** = zu prüfende Invariante.

| ID | Ebene | Fall | Param. | Erw. | Inv. |
|---|---|---|---|---|---|
| **A – Wachstumspfade (Stufe 1)** | | | | | |
| A-1 | adapt | `progress_long` mit Zieltag in Entlastung | D × {E,X} | kein Vorschlag, `info DELOAD_WEEK` | kein `progress_*` mit geschütztem Zieltag |
| A-2 | adapt | `progress_long` mit Zieltag im Taper | D × {E,X} | kein Vorschlag, `info TAPER_PROTECT` | dito |
| A-3 | adapt | `progress_long` in Belastungswoche | D × {E,X} | Vorschlag wie 2.0.0 | Ergebnis byte-identisch zu 2.0.0 |
| A-4 | adapt | `progress_quality` Zieltag Entlastung / Taper / Belastung | D × W | gesperrt / gesperrt / wie 2.0.0 | dito |
| A-5 | adapt | `intro_quality`: morgen in Belastungsphase, Zieltag in Entlastung oder Taper (L-1) | D × {Entl., Taper} | gesperrt | Phase des Zieltags massgebend |
| A-6 | adapt | `intro_quality` in Belastungswoche | D | wie 2.0.0 | byte-identisch |
| A-7 | adapt | kein Ausweichen: nächster Long Run geschützt, übernächster ungeschützt | D | kein Vorschlag | G-2 |
| A-8 | adapt | Stufe I | D × W | kein Wachstum (wie heute) | Negativkontrolle |
| **B – Belastungsarten (Stufe 2, manipuliertes `next`)** | | | | | |
| B-1 | revision | gleiche Dauer, höhere Intensität (W22 «5»→«7», W23 «8»→«10») | D × W | geschützt: `growth_in_protected_period`; Belastung: akzeptiert | Λ-Komp. 2–7 |
| B-2 | revision | mehr Wiederholungen (W11 «4x15s»→«5x15s», W13 «2x3»→«3x3») | D × W | dito | Komp. 8 |
| B-3 | revision | längere Wiederholungen bei weniger Wiederholungen (W16 «5x2»→«4x2.5») | D × W | dito | Komp. 9 |
| B-4 | revision | Vorlagenwechsel easy → strides/threshold (W05 «30» → W11) | D × W | dito | Komp. 2–7, 12 |
| B-5 | revision | Vorlagenwechsel kürzer, aber intensiver (W08 «50» → W22 «5») | D × W | dito | Stufensekunden trotz weniger Gesamtdauer |
| B-6 | revision | Dauersteigerung Long Run (+5 min) | D × W | dito | Komp. 2, 11 |
| B-7 | revision | zusätzliche Einheit an leerem Tag | D × W | dito | Komp. 1 |
| B-8 | revision | Verschiebung: Einheit entfernt an A (ungeschützt), neu an B (geschützt) | D | abgelehnt | V-2 an B |
| B-9 | revision | Verschiebung innerhalb geschützter Tage (A→B, beide geschützt) | D | abgelehnt | keine Verrechnung |
| B-10 | revision | kombiniert: Reduktion an A + Steigerung an B (beide geschützt) | D | abgelehnt | V-4 |
| B-11 | revision | kombiniert: Reduktion an A (geschützt) + Steigerung an B (ungeschützt) | D | akzeptiert (B-2 nicht zuständig) | Abgrenzung zu B-4 |
| B-12 | revision | längere Distanz bei gleicher Vorlage (`distanceBandKm`) | D × W | geschützt abgelehnt | Komp. 13 |
| B-13 | revision | reine Reduktion (kürzere Variante, Drop) | D × W | akzeptiert | Reduktion immer erlaubt |
| **C – Metadaten und Identität** | | | | | |
| C-1 | revision | `next` ändert `weeks[].scientific.deload` | D | `plan_metadata_changed` | V-1 |
| C-2 | revision | `next` ändert `plan.scientific.phases` (Taper verkürzt) | D | `plan_metadata_changed` | V-1 |
| C-3 | revision | `prev` mit fehlender P-b-Quelle (Phasen ohne Taper), P-a greift | D | geschützt nach P-a | Vereinigung |
| C-4 | revision | gleiche ID mit anderem Datum | D | `protected_workout_changed` (bestehend) | V-3 |
| C-5 | revision | `revision`-Zähler +2 | D | `plan_metadata_changed` | V-1 |
| **D – Sicherheit** | | | | | |
| D-1 | adapt | `hold` im Taper: fordernde Einheiten entfallen | D | Drop-Vorschlag, Stufe 2 akzeptiert | Reduktion möglich |
| D-2 | adapt | `reduced` in Entlastung: W06/W04 «20» | D × {E,X,I} | akzeptiert | 148/148-Dominanz im Lauf |
| D-3 | adapt | `stop` | D × W | nur Overlay, keine Vorschau | unverändert |
| D-4 | adapt | Lastsignal (`WEEK_BUDGET_REVIEW`, Spike, negatives Feedback) im Taper | D | Reduktion akzeptiert | dito |
| D-5 | adapt | Kalenderkonflikt (Fussball) im Taper | D | Reduktion akzeptiert | dito |
| D-6 | adapt | Bestand: früher bestätigte Erhöhung im Taper, jetzt `reduced` | D | Reduktion akzeptiert | V-6 relativ |
| **E – Persistenz und Nebenläufigkeit (Server + DB-Double)** | | | | | |
| E-1 | server | Vorschau gespeichert, Bestätigung | D | 200, Zustand = `next` | Commit schreibt exakt die geprüfte Kopie |
| E-2 | server | zwei Plan-Checks parallel auf gleichem Zustand, beide bestätigt | D | erste 200, zweite 409 `stale_state` | CAS |
| E-3 | server | Plan-Check A bestätigt, danach Vorschau B (vorher erstellt) bestätigt | D | 409 `stale_state` | CAS |
| E-4 | server | Vorschau nach TTL bzw. nach Zürcher Tageswechsel | D | 410 `expired` | unverändert |
| E-5 | server | Replay derselben `requestId` | D | 200 `replayed` | idempotent |
| E-6 | server | Status-/Feedback-Änderung zwischen Vorschau und Bestätigung | D | 409 `stale_state` | CAS umfasst den ganzen Zustand |
| E-7 | server | tägliche Checks über eine ganze Entlastungs- und Taperphase, jede Vorschau bestätigt (Längsschnitt wie `progression-diagnostics`, Szenario «daily») | D × {E,X} | 0 Erhöhungen an geschützten Tagen | Λ_final(d) ≤ Λ_plan(d) für alle geschützten d |
| E-8 | server | Vor-Deploy-Vorschau (mit 2.0.0-Logik erzeugt, erhöhend) bei `mode = off` bestätigen | D | 403 `not_enabled` | Abschaltung (§7) |
| **F – Undo** | | | | | |
| F-1 | undo | U-1 Progression rückgängig, Zustand `normal` | D × W | akzeptiert | Λ sinkt |
| F-2 | undo | U-1 Progression rückgängig, Zustand `hold` | D | akzeptiert (E-U1) | Reduktion möglich |
| F-3 | undo | U-2 Sicherheitsreduktion rückgängig, Zustand weiter `reduced` | D | abgelehnt `safety` | U-2a |
| F-4 | undo | U-2, Zustand `normal`, aber Lastsignal aktiv | D | abgelehnt `safety` | U-2b |
| F-5 | undo | U-2, neuer Fussballtermin am Folgetag | D | abgelehnt `safety` | U-2c |
| F-6 | undo | U-2, alles normal, Tag ungeschützt | D | akzeptiert | U-2d Probelauf ohne Reduktion |
| F-7 | undo | U-2 an geschütztem Tag, wiederhergestellt = `ref(d)` | D | akzeptiert | U-2e |
| F-8 | undo | U-4/U-5: Reduktion einer historisch erhöhten Tapereinheit rückgängig | D | abgelehnt `invalid` | Λ ≤ `ref(d)` |
| F-9 | undo | Ersatzeinheit inzwischen verknüpft/abgeschlossen | D | abgelehnt `linked_or_reviewed` | U-7 |
| F-10 | undo | Undo und Plan-Check parallel | D | einer 200, anderer 409 | CAS |

### 6.3 Grösse

| Gruppe | Fallklassen | Einzelfälle |
|---|---|---|
| A | 8 | 8 + 8 + 8 + 12 + 8 + 4 + 4 + 12 = 64 |
| B | 13 | 9 Klassen × (4 D × 3 W) = 108; 4 Klassen × 4 D = 16; zweites Vorlagenbeispiel bei B-1 und B-2: +24 → 148 |
| C | 5 | 5 × 4 = 20 |
| D | 6 | 4 + 12 + 12 + 4 + 4 + 4 = 40 |
| E | 8 | 7 × 4 + 4 × 2 = 36 |
| F | 10 | 4 × 3 + 9 × 4 = 48 |
| **Zwischensumme** | **50** | **356** |
| zweite Zeitzone (Gruppen A, B, D, E, F) | – | +336 |
| **K-1 Vorlagenkreuzung** (Regel V-2 als reine Funktion; die übrigen bestehenden Invarianten sind hier nicht Gegenstand): alle 7 260 geordneten Vorlagenwechsel (je Variante) an einem geschützten und einem ungeschützten Tag. Erwartet: geschützt genau die 5 490 nicht dominierten Wechsel abgelehnt und die 1 770 dominierten akzeptiert; ungeschützt keiner von V-2 abgelehnt. | 1 | +14 520 |
| **Summe** | **51** | **15 212** |

**Akzeptanz:** alle Fälle exakt wie erwartet. Kein Fall darf durch eine Toleranz bestehen. Die Golden-Matrix
(252/252/216) bleibt in Belastungswochen unverändert.

---

## 7. Bestehende Pläne und Vorschauen

| Gegenstand | Behandlung |
|---|---|
| **Gespeicherte 2.0.0-Pläne** | Keine automatische Änderung, keine Migration, keine Neustempelung. Früher bestätigte Erhöhungen an geschützten Tagen bleiben bestehen (V-6). Der Nutzer kann sie per Undo zurücknehmen (U-1). |
| **Neue Vorschauen nach Deploy** | Durchlaufen Stufe 1 und 2 |
| **Vor dem Deploy gespeicherte Vorschauen** | Sie würden beim Commit **nicht** erneut auf B-2 geprüft (L-4; gleiche Engine-Version). Behandlung **organisatorisch**: (1) `mode = off` vor dem Deploy der Edge Function. Das ist der Ist-Zustand produktiv. Die Abschaltung blockiert neue Vorschauen (`store_preview`) **und** jede ausstehende Bestätigung (`commit` prüft den Zugriff). (2) Vor dem Wiedereinschalten müssen alle Vorschauen abgelaufen sein. Höchstens 31 min (`store_preview` begrenzt `expires_at`) bzw. bis zum Zürcher Tageswechsel; Kontrolle per Read-only-Zählung offener, nicht verbrauchter Vorschauen. (3) Erst danach `mode = pilot`. **Keine Datenänderung nötig.** |
| **Technische Alternative (nicht für B-2 empfohlen)** | Regelstand in der Vorschauzeile und Prüfung im Commit (§9 V-B), was eine Migration erfordert |
| **Produktiv heute** | `mode = off` → es existieren keine 2.x-Vorschauen. Die Kontrolle (2) bleibt trotzdem Teil der späteren Rollout-Checkliste. |

---

## 8. Abgrenzung B-2 ↔ B-4 und Folgespezifikation B-4

### 8.1 Schnittstelle

| | B-2 | B-4 |
|---|---|---|
| Schützt | geschützte Tage (Entlastung, Taper, Rennen) | normale Belastungswochen |
| Gegenstand | **jede** Belastungserhöhung (Λ) | **Wiederverwendung derselben Progressionsnachweise** |
| Regelart | absolute Sperre relativ zu `prev` | Nachweisverbrauch |
| Reihenfolge | zuerst; unabhängig von B-4 | danach; setzt B-2 voraus |
| Gemeinsam genutzt | Λ (§2.3), `ref(d)` (§4.1), Matrix-Harness | – |

B-11 (§6.2) markiert die Grenze: Eine Steigerung an einem ungeschützten Tag ist B-2-konform. Ob sie zulässig ist,
entscheidet B-4.

### 8.2 B-4 – kurze technische Folgespezifikation (nur Optionen, keine Entscheidung)

**Befund:**
- Der Long-Run-Schritt verlangt `≥ 2` vertragene, abgeschlossene Long Runs in 28 Tagen mit einer Dauer
  `≥ nextLong.durationSeconds` (`adapt.ts:157–160`).
- Bereits verlängerte und dann gelaufene Einheiten zählen als Nachweis, und dieselben Nachweise gelten für jeden
  weiteren Check. Das führt zum Stapeln: M-2 täglich 115 statt 105 min in Belastungswochen.
- Qualitätsprogression: `byTemplate`-Zählung vertragener Einheiten (`adapt.ts:126–128`), gleiches Muster.

**Mögliche Nachweisidentitäten:**

| Option | Identität | Bewertung |
|---|---|---|
| N-1 | ID der geplanten Einheit (`workout.id`) mit `status = completed` und Feedback | heute schon die Grundlage; stabil |
| N-2 | `linkedActivityId` (MYLVL-UUID oder `garmin-import:<id>`) | belegt eine echte Aktivität. Achtung: Status und Feedback sind ausserhalb des Commits schreibbar (Guard-Maske); ein Nachweis ohne Link beruht auf Selbstangabe. |
| N-3 | Kombination N-1 + N-2, wo vorhanden | höchste Nachvollziehbarkeit |

**Mögliche Verbrauchsmarker:**

| Option | Speicherort | Bewertung |
|---|---|---|
| M-1 | im Revisionseintrag `change.evidence = [Nachweis-IDs]` | append-only, vertrauenswürdig, auditierbar, **keine Migration**. Undo gibt die Nachweise wieder frei. |
| M-2 | abgeleitet: nur Nachweise mit Datum **nach** dem letzten bestätigten Schritt derselben Achse | keine Speicherung nötig; aber Rückwirkungen, wenn Aktivitäten nachträglich importiert werden |
| M-3 | eigene Tabelle | Migration; nicht nötig |

**Neu hinzugekommene Aktivitäten:**
- Neu importierte bzw. verknüpfte Aktivitäten werden nur dann zum Nachweis, wenn sie nicht bereits verbraucht sind (M-1).
- Bei M-2: nur, wenn ihr Datum nach dem letzten Schritt liegt.
- Nachträglich importierte, ältere Aktivitäten dürfen einen verbrauchten Zeitraum **nicht** erneut öffnen.

**Offen (fachlich, SW-29 d):**
- Darf ein Nachweis mehrfach verwendet werden?
- Wie viele Nachweise braucht ein Schritt?

B-4 legt **keine** Raten, Cooldowns oder Schwellen fest.

---

## 9. Versionsstrategie (E-3)

### 9.1 Begriffe (Codex-Empfehlung)

| Begriff | Heute | Bedeutung |
|---|---|---|
| **Planversion** | `plan.engineVersion` = `plan.scientific.engineVersion` | Version des Generators, der den Plan erzeugt hat. Bleibt bei Revisionen gleich (`adapt.ts:189`). |
| **Implementierungsversion** | `SCIENTIFIC_ENGINE_VERSION` | Vertrag Browser ↔ Edge Function (`clientEngine`, `server.ts:181`), Wert in `previews.engine_version`, Commit-Vergleich |
| **Kopplung** | `store_preview`: `next.plan.engineVersion = p_engine_version` | vermischt beide Begriffe (L-6) |

### 9.2 Varianten

| Variante | Inhalt | Bestehende 2.0.0-Pläne bearbeitbar | Neustempelung | Audit | Kompatibilität | Migration |
|---|---|---|---|---|---|---|
| **V-A minimalinvasiv (empfohlen für B-2)** | `SCIENTIFIC_ENGINE_VERSION` bleibt `2.0.0`. Jeder neue Revisions- und Undo-Eintrag bekommt in `change` (JSON-String) das Feld `rules` mit einem Regelstand-Bezeichner (Wert in der Implementierung festzulegen). Umstellung organisatorisch (§7). | ja | nein | ja: Jeder Eintrag zeigt, unter welchem Regelstand er erzeugt wurde; fehlendes Feld = vor B-2 (U-5) | voll; `clientEngine` unverändert, Browser und Edge Function in beliebiger Deploy-Reihenfolge | nein |
| **V-B langfristig** | Trennung in der Datenbank: Spalte `implementation_version` in `peki_scientific_previews`, Commit verlangt die aktuelle Implementierungsversion. `store_preview` prüft die Planversion nur noch auf `^2\.`. `SCIENTIFIC_SERVER_PROTOCOL` → 2. Optional `plan.scientific.lastRevisionImplementation`. | ja | nein | vollständig, auch für Vorschauen | Protokollsprung, koordinierter Deploy | **ja** (eigener Auftrag) |
| **V-C** Patch 2.0.1 mit Neustempelung bei Revision | – | ja | **ja** (verletzt das Ziel) | Herkunft verwischt | Deploy-Reihenfolge kritisch (409 `engine_version_mismatch`) | nein |
| **V-D** Patch 2.0.1 ohne Neustempelung | – | **nein**: `store_preview` lehnt ab (Planversion ≠ Implementierungsversion) | nein | – | – | nein |

### 9.3 Empfehlung

- **Für B-2: V-A.** Sie erfüllt alle Ziele ohne Migration. Die einzige Lücke, nämlich Vorschauen aus der Zeit vor dem
  Deploy, wird durch die bestehende Abschaltung geschlossen (§7).
- **Langfristig: V-B**, als eigener Architekturauftrag vor der ersten Änderung, die Vorschauen während eines laufenden
  Pilots inhaltlich ungültig machen würde (z. B. F6 oder B-4 bei aktivem Pilot).
- **V-C und V-D:** verworfen.

---

## 10. Verbleibende Entscheidungen

| ID | Entscheidung | Empfehlung | Zuständig |
|---|---|---|---|
| **E-4** | Scope gemäss §2: alle Erhöhungsarten, Entlastung und Taper, Λ mit 13 Komponenten | annehmen | PO |
| **E-4b** | Renntag und Tage danach | bereits gesperrt (`workout_after_event`) bzw. P-a; keine Zusatzregel | – |
| **E-U1** | Undo einer Progression auch unter `hold`/`reduced` zulässig (Verhaltensänderung zu `adapt.ts:220`) | zulassen (reine Reduktion) | PO |
| **E-U2** | Undo-Ablehnungen mit bestehenden Status `safety`/`invalid` statt neuen Texten | bestehende Status (keine UI-Änderung) | PO |
| **E-3a** | Versionsstrategie für B-2 | V-A | PO |
| **E-3b** | Zeitpunkt V-B | eigener Auftrag vor dem ersten aktiven Pilot mit inhaltlichen Regeländerungen | PO |
| **E-5** | B-4 Nachweisverbrauch | getrennt; Optionen §8.2; fachlich SW-29 d | SW, dann PO |
| **E-S1** | SQL-Spiegel von V-2 | nicht für B-2 (Logikdopplung) | PO |

---

## 11. GO / NO-GO

| Gegenstand | Entscheid | Bedingungen |
|---|---|---|
| **Spätere Implementierung B-2** (separater Draft-PR) | **GO**, sobald E-4, E-U1 und E-3a bestätigt sind | rein einschränkend; keine neuen Parameter; keine Migration; Engine 2.0.0; Matrix §6 grün; unabhängiges Review vor dem Merge; Deploy nur mit separater Freigabe und Ablauf §7 |
| B-4 | **NO-GO** für die Umsetzung | erst nach SW-29 d und einer eigenen Spezifikation auf Basis von §8.2 |
| V-B (Versionsarchitektur) | **NO-GO** in diesem Schritt | eigener Auftrag mit Migration |
| Scientific-Pilot | **NO-GO** | erst nach umgesetztem und geprüftem B-2 **und** F6 sowie den offenen SW-/MED-Entscheidungen |
