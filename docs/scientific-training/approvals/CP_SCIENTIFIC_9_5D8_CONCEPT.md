# Coach Peki – Roadmap Phase 9.5d.8: Running Core der Engine 2.1.0

Stand: 21.12.2026 (vorbereitet in Phase 9.5d.7b, überarbeitet nach PO-Entscheid D18 «Running First») ·
Grundlage: `main` `4355491`, Engine `2.0.0`.

> **Konzept, keine Umsetzung.** Keine Regel, kein Parameter und kein Code ist geändert. Jede Änderung erfolgt in einer
> eigenen, geprüften Teilphase nach Fach- und PO-Freigabe (PO-D9 A). Die Engine bleibt ausgeschaltet.

Zugehörig: [Architektur- und Running-Core-Audit](CP_SCIENTIFIC_RUNNING_CORE_AUDIT_9_5D8A.md) ·
[Sportwissenschaft](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md) · [Medizin](CP_SCIENTIFIC_MEDICAL_REVIEW.md) ·
[PO-Entscheide](CP_SCIENTIFIC_PO_DECISIONS.md) · [Pilotaktivierung](CP_SCIENTIFIC_PILOT_ACTIVATION.md) ·
[Simulation 9.5d.7b](CP_SCIENTIFIC_SIMULATION_9_5D7B.md).

## 0. Neuausrichtung (PO-D18, 21.12.2026)

- Coach Peki ist **primär eine Laufcoaching-App.** Die Engine muss zuerst als eigenständige Lauftrainingsengine für
  5 km, 10 km, HM und Marathon fachlich überzeugen.
- Fussball ist **keine Voraussetzung** der Planerstellung und wird **nicht standardmässig** berücksichtigt.
- Fussballplanung und Multisport-Optimierung sind für 2.1 **zurückgestellt**. Sie kommen später in ein optionales
  CP-Multisport-Modul (siehe `docs/TECHNICAL_BACKLOG.md`).
- Bekannte zusätzliche Belastungen werden **nicht stillschweigend ignoriert**. Ebene B behandelt sie sportartneutral
  und konservativ, wie heute.
- Keine Profilinformation wird gelöscht oder verändert. Kein Plan wird automatisch umgestellt.

## 1. Teilphasen

| Teilphase | Inhalt | Ergebnis | Gate (Voraussetzung für die nächste Teilphase) |
|---|---|---|---|
| **9.5d.8a – Architektur und Running Core Audit** | Fussballabhängigkeiten, Zielarchitektur A/B/C, Soll-Ist für 10 Läuferprofile und Varianten | [Audit](CP_SCIENTIFIC_RUNNING_CORE_AUDIT_9_5D8A.md) (**vorbereitet in diesem PR**), ergänzte Prüfkataloge SW-31–SW-34 | Fachprüfung der (P)-Punkte inkl. SW-29–SW-34; PO D15–D17, D19, D20 ✔ (21.12.2026) |
| **9.5d.8b – Eigenständige Laufplanung** | **8b.1** (begonnen 21.12.2026, separater Draft-PR): technisch sichere Running-First-Grundlagen ohne neue Belastungsregeln – `footballDays` optional, Formular, Trennung A/B, Erklärungen D15, Rückfrage D19 C. **8b.2:** Bausteine R1–R7 (§2) nach Fachprüfung | Code, Tests, Matrix, Beispielpläne, Engine 2.1.0-Kandidat | alle 9.5d.8b-Akzeptanztests grün; keine Verletzung bestehender Invarianten |
| **9.5d.8c – Adaptive Anpassungen und Sicherheit** | Bausteine A1–A4 (§2): Wachstumsachsen im Plan-Check, Rebasing, generische Zusatzbelastung (Ebene B), Erklärungen bei Anpassungen | Code, Tests, Langzeitsimulationen | medizinische Punkte MED-01–MED-17, MED-19 beantwortet; Langzeitsimulationen grün |
| **9.5d.8d – Gesamtvalidierung 2.1.0** | 400er-Matrix, Langzeit, 10 Läuferprofile + Varianten, Vergleich 2.0.0/2.1.0, Fachdurchsicht der Beispielpläne, Codex-Review (wenn vom PO beauftragt) | Validierungsbericht; Migrationsbedarf geklärt | Fach-, Medizin- und PO-Abnahme der 2.1.0-Beispielpläne |
| **Pilot** | kontrollierter Ein-Personen-Pilot nach [Pilotaktivierung](CP_SCIENTIFIC_PILOT_ACTIVATION.md) | – | alle G0-Gates, separate Freigaben je Schritt |

Merge, Deployment, Migrationen und Aktivierung bleiben in jeder Teilphase separat freigabepflichtig (CLAUDE.md §5).

## 2. Bausteine je Teilphase

Legende Freigaben: **SW** sportwissenschaftlich · **MED** medizinisch · **PO** Produktentscheid.

### 9.5d.8b – Eigenständige Laufplanung (Ebene A)

| ID | Baustein | Befund | Betroffene Module | Freigaben | Migration |
|---|---|---|---|---|---|
| R1 | **Zielcheck mit Ampel** (ausreichend / knapp / nicht ausreichend): erreichbarer Long Run und Wochenumfang bis Taper (nach bestehenden Schrittregeln, ohne Kompression) gegen zielbezogenen Mindestkorridor; zusätzlich **Zielzeit-Plausibilität**, wenn eine Zielzeit angegeben ist (nur Prüfung, keine Dosis) | RC-02, RC-05, F4 | `planner.ts`, `config.ts` (neue H-Werte), `scientificDisplay.ts`, Texte | SW-30, SW-31, PO D2 C ✔, D20 | nein |
| R2 | **Aufbauplan ohne Wettkampfanspruch** bei «nicht ausreichend»: keine Wettkampftempo-Einheiten (W18–W21), Renntag als Zielveranstaltung mit ehrlichem Hinweis, Alternativen (Datum, Distanz) | RC-05, PO-D2 C | `planner.ts`, UI, Texte | SW-30, MED-19 | nein |
| R3 | **Sichtbarer Progressionskorridor** in vorläufigen Wochen («wächst nur nach Bestätigung, bis etwa …»), abhängig von Vorbereitungsdauer | RC-01, F2 | `planner.ts` (`PlanScience`), UI | SW-29, PO D16 | nein |
| R4 | **Wettkampftempo-Referenz** aus anderer Distanz (z. B. HM → M) mit Sicherheitsabschlag und Altersgrenze; ohne Referenz weiter RPE-basiert | RC-03 | `observation.ts` (`assessPace`), `config.ts` | SW-31 | nein |
| R5 | **Zielspezifische Qualitätsverteilung**: HM/M in der spezifischen Phase Schwelle bzw. Marathontempo statt fast nur W22; 5/10 km Intervalle und Wettkampftempo; Dosisgrenzen unverändert | RC-04 | `planner.ts` (`chooseQuality`), ggf. `library.ts` | SW-05, SW-32 | nur bei neuen Vorlagen |
| R6 | **Einsteiger**: Häufigkeit erhalten (2–3 kurze Einheiten; Dauer statt Häufigkeit kürzen); Intervalle für selbsterklärte Einsteiger erst nach Einführung | RC-06 | `planner.ts` (Intro-Logik, Hülle), `observation.ts` | SW-08, SW-33 | nein |
| R7 | **Kurze Historie** (< 4 beobachtete Wochen): Hinweis, kein Wettkampftempo bis Bestätigung | RC-08 | `observation.ts`, `planner.ts` | SW-34 | nein |
| R8 | **Erklärkarte und Platzierung**: Gründe je Woche sichtbar; sportartneutrale Platzierungssuche (ehem. K3) und Tagesvorschläge (ehem. K4) | RC-12 | `planner.ts`, `PekiPage.tsx`, `scientificDisplay.ts`, Texte | PO D15 | nein |

### 9.5d.8c – Adaptive Anpassungen und Sicherheit (Ebenen A und B)

| ID | Baustein | Befund | Betroffene Module | Freigaben | Migration |
|---|---|---|---|---|---|
| A1 | **Wachstumsachse Easy-Volumen** (+2–5 min, S4 §5.4), eine Achse pro Plan-Check | RC-01 | `adapt.ts` | SW-29 | nein |
| A2 | **Rebasing der Wochenbasis** beim Plan-Check aus dem 28-Tage-Median (Hülle 1,05 der neuen Basis; nach unten sofort, nach oben nur ohne Lastsignal) | RC-01 | `adapt.ts`, `revision.ts`, `observation.ts` | SW-29 | nein |
| A3 | **Wachstumsachse Frequenz** (bestehendes Volumen auf zusätzlichen verfügbaren Tag) | RC-07 | `adapt.ts` | SW-29 | nein |
| A4 | **Generische Zusatzbelastung (Ebene B)** und kompatibler Übergang: `footballDays` optional; Adapter liest vorhandene Fussball-/Sportfelder als «bekannte zusätzliche Belastung» (Spiel hoch, sonst unbekannt-konservativ); Formular «Weitere regelmässige Belastungen (optional)», eingeklappt; Vorschau nennt den Einfluss | Audit §1 | `pekiEngine.ts` (Typ), `server.ts` (Pflichtfeld), `calendar.ts`, `PekiPage.tsx`, Texte | PO D19 | nein (optionale Felder) |
| A5 | Sicherheit unverändert (Stopp, hold, reduced, unknown); keine Wachstumsachse bei Lastsignal | RC-10 | – | MED-01–MED-17 | – |

### 9.5d.8d – Gesamtvalidierung

- Alle bestehenden Suiten (A-T, TR, AD, 400er-Matrix, Langzeit, SQL PG16/PG17, Playwright) und die neuen Tests aus §3.
- Wiederholung der zehn Läuferprofile und Varianten aus dem Audit mit 2.1.0, Gegenüberstellung 2.0.0/2.1.0.
- Fachdurchsicht der neuen Beispielpläne; Freigabematrix aktualisieren.
- Migrationsbedarf abschliessend bestätigen (erwartet: keiner, sofern keine neuen Vorlagen/Deckel).

### Zurückgestellt: CP-Multisport-Modul (Backlog)

K1 Fussballintensität, K2 Long Run neben Fussball, K5 lockere Läufe neben Fussball, K6 Nutzerpriorität Fussball/Lauf,
weitere Sportarten mit sportartspezifischer Belastungsbewertung. Fachpunkte SW-27, SW-28 und MED-18 ruhen. Eintrag:
`docs/TECHNICAL_BACKLOG.md`, Abschnitt «CP-Multisport-Modul».

## 3. Synthetische Akzeptanztests (Entwurf)

Alle Tests ausschliesslich mit synthetischen Laufprofilen ohne Fussball, sofern nicht anders angegeben. «Bleibt» = das
heutige Verhalten muss erhalten bleiben.

| ID | Teilphase | Gegeben | Erwartet |
|---|---|---|---|
| AT8-01 | 8b | R7-LOW (erster Marathon, Long Run 45 min, 20 Wochen) | Zielcheck «nicht ausreichend»; Aufbauplan; keine W18–W21; Alternativen sichtbar |
| AT8-02 | 8b | R5 (HM-Einsteiger, Long Run 55 min, 16 Wochen) | Zielcheck gemäss Fachwerten («knapp» oder «nicht ausreichend»), nie stillschweigend «bereit» |
| AT8-03 | 8b | R8 mit Zielzeit 4:30 vs. R9 mit 4:00 vs. ohne Zielzeit | Zielzeit beeinflusst nur den Zielcheck und die Anzeige, nicht die Dosis |
| AT8-04 | 8b | Marathon, Zielzeit klar unter dem aus aktuellem HM-Ergebnis abgeleiteten Niveau | Zielcheck «ambitioniert/unrealistisch» mit Begründung; keine höhere Intensität |
| AT8-05 | 8b | R8 18 Wochen vs. R8-26W | Korridor bei 26 Wochen höher oder gleich; geplante Minuten weiterhin flach bis zur Bestätigung |
| AT8-06 | 8b | R9 mit HM 1:52 (30 Tage alt) | mit R4: Marathontempo-Band aus HM-Referenz mit Abschlag; ohne Freigabe von SW-31: weiterhin `PACE_REFERENCE_MISSING` |
| AT8-07 | 8b | R6/R8 in der spezifischen Phase | mindestens eine zielspezifische Qualität pro Belastungswoche gemäss SW-32; Dosisgrenzen unverändert |
| AT8-08 | 8b | R1 (5-km-Einsteiger, beobachtet 2 × 20–25 min) | 2 Einheiten pro Woche bleiben erhalten; Wochenhülle eingehalten |
| AT8-09 | 8b | R3 (selbsterklärter Einsteiger, Stufe E) | keine Intervalle vor abgeschlossener Einführung gemäss SW-33 |
| AT8-10 | 8b | R8-H3 (3 Wochen Historie) | Hinweis «kurze Historie»; kein Wettkampftempo |
| AT8-11 | 8b | jede Woche ohne Long Run oder Qualität | Erklärkarte nennt den Grund und, wenn möglich, einen Tagesvorschlag |
| AT8-12 | 8c | R8, 2 vertragene Wochen, frischer Check-in | genau ein Wachstumsvorschlag (Long Run **oder** Easy **oder** Qualität **oder** Frequenz) |
| AT8-13 | 8c | Median 28 Tage steigt von 230 auf 260 min | Rebasing-Vorschlag, Hülle ≤ 1,05 × neue Basis, nur offene Wochen |
| AT8-14 | 8c | Lastsignal (Schmerz leicht, sehr müde, Spike) | keine Wachstumsachse; Rebasing nur nach unten |
| AT8-15 | 8c | Profil **ohne** `footballDays` | Plan wird erstellt (heute: `invalid_profile`) |
| AT8-16 | 8c | Bestandsprofil mit `footballDays: [2]` | Feld bleibt gespeichert; Behandlung als zusätzliche Belastung identisch zu heute; Vorschau nennt den Einfluss |
| AT8-17 | 8c | Check-in hold/stop/reduced | bleibt (TR-01, A-T14–A-T18) |
| AT8-18 | 8c | verpasste Einheit | kein Nachholen; bleibt |
| AT8-19 | 8d | 400er-Matrix + Langzeit + 10 Profile | alle Invarianten (TR-01, TR-05, TR-10/11, AD-08, AD-11, C08, C11) halten; keine Woche über Hülle |
| AT8-20 | 8d | Upgrade 2.0.0 → 2.1.0 | nur per Vorschau/Bestätigung; Historie, absolvierte Einheiten, Links, `planId`, `createdAt` unverändert |
| AT8-21 | 8d | Texte | DE/EN vollständig; «PEKI» nie sichtbar; keine Garantie- oder Diagnoseformulierung |

Fussballspezifische Tests (früher AT8-02/03/06/07) liegen beim Multisport-Modul im Backlog.

## 4. Benötigte Freigaben (Übersicht)

| Baustein | SW | MED | PO |
|---|---|---|---|
| R1 Zielcheck | SW-30, SW-31 | – | D2 C ✔, D20 A ✔ |
| R2 Aufbauplan | SW-30 | MED-19 | D2 C ✔ |
| R3 Korridor | SW-29 | – | D16 A ✔ |
| R4 WK-Tempo-Referenz | SW-31 | – | – |
| R5 Qualitätsverteilung | SW-05, SW-32 | – | – |
| R6 Einsteiger | SW-08, SW-33 | – | – |
| R7 Kurze Historie | SW-34 | – | – |
| R8 Erklärkarte | – | – | D15 A ✔ |
| A1–A3 Wachstumsachsen | SW-29 | – | – |
| A4 Zusatzbelastung/Übergang | – | – | D19 C ✔ |
| Versionierung 2.1.0 | – | – | D17 A ✔ |

## Anhang A – Ursachenanalyse F1, F2, F4, F7 (aus 9.5d.7b)

> U1, U2 und U5 betreffen Fussball und sind seit PO-D18 **Multisport-Backlog**. U3 und U4 gelten unverändert für den
> Running Core und sind durch das [Running-Core-Audit](CP_SCIENTIFIC_RUNNING_CORE_AUDIT_9_5D8A.md) (RC-01, RC-05) für alle
> Distanzen bestätigt.

Die «Was-wäre-wenn»-Werte unten stammen aus derselben Simulationsumgebung wie
[CP_SCIENTIFIC_SIMULATION_9_5D7B.md](CP_SCIENTIFIC_SIMULATION_9_5D7B.md). Es sind nur Profilvarianten, keine Codeänderung.

#### U1 – Warum Fussball und Lauftage alle Qualitätseinheiten verhindern (F1)

1. **Fussballtraining gilt immer als harte Last.** `calendar.ts` `externalEventsOn` stuft jedes Fussballtraining als
   `unknown` ein. `isHardLoad(unknown) = true`. Eine Angabe «leicht» kann nicht erfasst werden, obwohl S5 AD-12 sie
   vorsieht.
2. **Symmetrische Nachbartag-Sperre.** `hardDayConflict` sperrt für jede neue fordernde Einheit (Long Run **und**
   Qualität) denselben Tag sowie den Tag davor und danach.
3. **Long Run zuerst.** Für den Marathon gilt `preferLong`. Der Long Run wird zuerst gesetzt, am liebsten auf den
   spätesten Wochenendtag. Danach muss die Qualitätseinheit mehr als einen Tag Abstand zum Long Run haben.
4. **Ergebnis bei P2b** (Fussball Di, Lauftage Mo/Mi/Fr/Sa):
   - Mo und Mi sind wegen Di gesperrt.
   - Der Long Run liegt auf Sa.
   - Fr liegt direkt neben Sa.
   - Damit gibt es **keinen zulässigen Qualitätstag**, und zwar in jeder Woche.

   Das ist kein Platzierungsfehler. Unter den heutigen Regeln existiert in diesem Kalender schlicht kein zulässiger Tag.
5. **Keine Erklärung für den Nutzer.** Der Grund `SAME_OR_ADJACENT_HARD_DAY` wird nur auf **Wochenebene** gespeichert.
   Die UI zeigt aber nur Gründe auf Einheiten- und Planebene (`PekiPage.tsx`, `PekiPlanUpgradeCard.tsx`). Eine fehlende
   Einheit hat keine Karte, an der ein Grund erscheinen könnte.

| Variante (synthetisch) | Qualität | Long Run |
|---|---|---|
| P2b Fussball Di, Lauftage Mo/Mi/Fr/Sa | **0** | 115 min |
| P2b, Fussball als «leicht» (rechnerisch: ohne Fussballtermin) | 20 | 115 min |
| P2c Lauftage Mi/Do/Sa/So | 20 | 115 min |
| P2d Lauftage Mo/Do/Sa | 20 | 115 min |

#### U2 – Warum bei 2 × Fussballtraining + Spiel keine Long Runs entstehen (F7)

1. Bei P2 (Training Di/Do, Spiel Fr, Lauftage Mo/Mi/Sa) liegen **alle drei Lauftage** direkt neben einem
   Fussballtermin. Damit ist kein Tag für eine fordernde Einheit zulässig.
2. **Der Long Run ist als «fordernd» eingestuft.** Die Vorlagen W07–W10 haben `load: demanding`. Für sie gilt deshalb
   dieselbe Nachbartag-Regel wie für Intervalle. S5 AD-11 Schritt 6 erlaubt eine zielabhängige Gewichtung, die
   Umsetzung unterscheidet aber nicht.
3. **Volumenkollaps.** Lockere Läufe neben Fussball werden zu Erholungsläufen (W06). W06 hat nur die Varianten 20 und
   25 min. Deshalb hat jede Woche 3 × 25 = 75 min, obwohl die beobachtete Wochenbasis deutlich höher ist. Das restliche
   Budget bleibt ohne Hinweis ungenutzt.
4. Der Plan enthält keinen Hinweis, welche Lauftage einen Long Run ermöglichen würden.

| Variante (synthetisch) | Spitzenwoche | Long Run | Qualität |
|---|---|---|---|
| P2 Lauftage Mo/Mi/Sa | 75 min | **0** | 0 |
| P2 mit Lauftagen Mo/Mi/**So** | 160 min | 110 min jede Woche | 0 |
| P2 mit Lauftagen Mo/Mi/Sa/So | 185 min | 110 min | 0 |
| P2 mit Training als «leicht» (rechnerisch: ohne Training, Spiel Fr bleibt) | 170 min | 110 min | 15 |

#### U3 – Warum der Marathonplan über Wochen ohne Progression bleibt (F2)

1. **Der Long Run startet flach.** In `planner.ts` `chooseLong` gilt Ziel = min(Deckel, D30). Der Plan beginnt also bei
   der zuletzt tatsächlich gelaufenen Dauer, nicht beim persönlichen Deckel D30 × 1,10. So ist es gewollt: S4 §5.4
   verlangt «keine geplante serielle Kette ohne tatsächliche Bestätigung».
2. **Die Wochenbasis ist eingefroren.** `weeklyBase` wird bei der Planerstellung aus dem 28-Tage-Median berechnet und
   gilt für alle Wochen. Die Wochenhülle (× 1,05) kürzt nur, sie steigert nie.
3. **Es fehlen zwei Dosisachsen.** Der Plan-Check (`adapt.ts`) kennt nur `progress_quality`, `intro_quality` und
   `progress_long` (+5 min). Die in S4 §5.4 genannten Achsen **Easy-Volumen** und **Frequenz** sind nicht umgesetzt.
   Revisionen ersetzen einzelne Einheiten, berechnen die Wochenbasis aber nicht neu. Ein neues Upgrade ist für 2.x-Pläne
   nicht möglich (`current_version`).
4. **Kein Ausblick.** Alle späteren Wochen zeigen denselben Wert. Für den Nutzer wirkt der Plan deshalb wie «keine
   Progression», auch wenn über bestätigte Plan-Checks Wachstum möglich ist.
5. **Rechnerische Obergrenze für P1** (nur bestätigte Schritte, alle vertragen):
   - 12 Belastungswochen mit Long Run;
   - +5 min frühestens nach 2 vertragenen Ausführungen, also höchstens etwa 6 Schritte;
   - Long Run 110 → etwa **140 min**, bei P1-Pace ≈ 26 km; Deckel E Marathon 150 min / 26 km;
   - Woche 245 → etwa 275 min.

   Zum Vergleich plante 1.1.0 einen Long Run bis 29 km. Ob dieser Korridor für einen Marathon genügt, ist eine Fachfrage
   (SW-29, PO D12 B).

#### U4 – Warum bei kleiner Basis teils kein Hinweis auf unzureichende Vorbereitung erscheint (F4)

1. In `planner.ts` `phaseCalendar` entsteht `RACE_PREPARATION_GAP` auf zwei Wegen:
   - bei Stufe I/R/U immer für HM und Marathon;
   - bei Stufe E/X **nur aus der verfügbaren Zeit** (Wochen bis zum Taper gegenüber den Phasenfenstern).
2. **Es gibt keine Kapazitätsprüfung.** Ob der erreichbare Long Run und Wochenumfang bis zum Renntag zum Ziel passt,
   wird nicht geprüft. In `config.ts` existiert dafür auch kein Zielwert, nur Obergrenzen.
3. **Beispiel P3b:** 3 Wochen mit je 2 Läufen (30 und 45 min) ergeben 75 min pro Woche und D30 45 min. Damit ist die
   Stufe E erreicht («beobachtet regelmässig», die Konsistenz ist nur ein Hinweis). Der Marathonplan beginnt mit einem
   Long Run von 40 min, höchstens 45 min (7 km), und hat 16 Qualitätseinheiten. Ein Hinweis erscheint nicht.
4. Die Selbsteinschätzung «Anfänger» wird überstimmt, weil die Beobachtung Vorrang hat. Das ist so beabsichtigt (S2).

#### U5 – Was heute für Prioritäten, Trainingstage und Erholung fehlt

| Thema | Heute | Lücke |
|---|---|---|
| Nutzerpriorität | – | S5 AD-11 Schritt 5 nennt sie, umgesetzt ist sie nicht |
| Fussballintensität | Training immer `unknown`, Spiel immer `high` | keine Angabe «leicht», «normal» oder «intensiv» je Termin |
| Verfügbare Tage | feste Lauftage; optionaler `longRunDay` | keine «möglichen Zusatztage», keine Mindestanzahl, kein Hinweis auf bessere Tage |
| Erholungszeiten | ±1 Kalendertag, symmetrisch | keine Uhrzeit, keine Unterscheidung vor/nach Spiel, keine Unterscheidung Long Run/Intervall |
| Zielvereinbarkeit | nur Zeitlücke | keine Kapazitätsprüfung, keine Alternativen |

## Anhang B – Variantentabellen (Stand 9.5d.7b, mit Status nach PO-D18)

Legende Freigaben: **SW** sportwissenschaftlich · **MED** medizinisch · **PO** Produktentscheid. Migrationsbedarf:
Neue optionale Profilfelder und Grundcodes passen in die heutige SQL-Dokumentprüfung, die nur Tageslisten und
Länge/Typ der Grundcodes prüft. **Neue Vorlagen (W25+), andere Deckel oder neue Pflichtfelder brauchen eine Migration**
der Prüffunktion `peki_scientific_document_errors`.

#### K – Kalender und Fussball (F1, F7) – **K1, K2, K5, K6 zurückgestellt (Multisport-Backlog); K3 und K4 werden sportartneutral in 9.5d.8b übernommen**

| ID | Variante | Betroffene Regeln / Module | Freigaben | Risiko | Empfehlung |
|---|---|---|---|---|---|
| K1 | **Fussballintensität je Termin** («leicht», «normal», «intensiv», «unbekannt»; Standard «unbekannt»). «Leicht» gilt als `low` und sperrt keine Nachbartage. | S5 AD-09/AD-12, C07 · `pekiEngine.ts` (Profiltyp), `calendar.ts`, Profilformular, `planDocument.ts`, Texte | SW-27, PO D14 | Selbstauskunft unterschätzt die Last. Abhilfe: konservativer Standard und eine Erklärung | **umsetzen** |
| K2 | **Zielabhängige Nachbartag-Regel:** Long Run (W07–W10) und Intervalle unterscheiden. Ein **lockerer** Long Run darf am Tag **vor** einem Fussballtraining liegen (nicht vor einem Spiel), wenn der Check-in «frisch/normal» ist. Nach einem Spiel bleibt der Folgetag gesperrt. | S5 AD-11 Schritt 4/6, S6 C07 · `calendar.ts` `hardDayConflict`, `planner.ts` Platzierung | SW-28, MED-18 | Kumulierte Last. Abhilfe: nur «lockerer» Long Run, nur mit frischem Check-in, Wochenhülle bleibt | prüfen lassen; **nach** K1 |
| K3 | **Platzierungsalternativen prüfen:** Wenn Long Run und Qualität nicht beide passen, jede zulässige Kombination prüfen und erst dann ganz verzichten (Marathon: Long Run vor Qualität). | S5 AD-11 Schritt 6 · `planner.ts` `placeLong`/`placeQuality` | SW-23 (bestehend) | gering, keine neue Last | **umsetzen** (reine Suchverbesserung) |
| K4 | **Tagesvorschlag statt stiller Lücke:** Gibt es keinen zulässigen Tag für Long Run oder Qualität, berechnet die Engine, welche **andere Wahl der Lauftage** das ermöglichen würde (z. B. «Sa → So»), und zeigt den Vorschlag in der Vorschau an. Ohne Bestätigung ändert sich nichts. | S5 AD-11 Schritt 5 · neues Modul `calendarAdvice.ts`, Vorschau-UI, Texte | PO D15 | keines für die Belastung (nur ein Hinweis) | **umsetzen** |
| K5 | **Erholungsläufe neben Fussball nicht auf 25 min deckeln:** Neben Fussballtraining (nicht Spiel) normale lockere Läufe W04/W05 im Rahmen des Wochenbudgets zulassen. Alternativ längere W06-Varianten (neue Varianten → Migration). | S4 W06, S5 AD-09 · `planner.ts` `easyChoice`, ggf. `library.ts` | SW-28 | etwas mehr Volumen neben Fussball. Abhilfe: Budget und Hülle bleiben | prüfen lassen |
| K6 | **Nutzerpriorität je Plan:** «Fussball zuerst» (heute), «ausgewogen», «Laufziel zuerst». Bei «Laufziel zuerst» wird ein Fussballtraining neben dem Long Run als «optional, locker» markiert. Externe Termine werden nie gelöscht oder verschoben. | S5 AD-11 Schritt 5 · Profil, `calendar.ts`, Texte | SW-27, MED-18, PO D1 (später B/C) | Nutzer überschätzt die Erholung | nach dem Pilot; Grundlage für D1 B/C |

#### P – Progression und Ausblick (F2; Frage 2)

| ID | Variante | Betroffene Regeln / Module | Freigaben | Risiko | Empfehlung |
|---|---|---|---|---|---|
| P1 | **Fehlende Achse Easy-Volumen** (S4 §5.4): Der Plan-Check schlägt +2–5 min in einer lockeren Einheit vor, nach 2 vertragenen Wochen ohne Lastsignal. Nur eine Achse pro Plan-Check. | S4 §5.4, S5 AD-15, C05 · `adapt.ts` (neue Aktion `progress_easy`), Texte | SW-29 | gering, kleine bestätigte Schritte | **umsetzen** |
| P2 | **Rebasing der Wochenbasis:** Beim Plan-Check wird die Wochenbasis aus dem aktuellen 28-Tage-Median neu berechnet. Die Hülle bleibt 1,05 der neuen Basis, und künftige offene Wochen werden per Vorschau angepasst. | S3 §10, C04 · `revision.ts`, `adapt.ts`, `observation.ts` | SW-29 | gering, folgt nur dem tatsächlich Gelaufenen | **umsetzen** |
| P3 | **Fehlende Achse Frequenz** (S4 §5.4): zusätzliche verfügbare Einheit mit bestehendem Volumen | `adapt.ts` | SW-29 | gering | nach P1/P2 |
| P4 | **Sichtbarer Progressionskorridor:** Spätere Wochen zeigen «vorläufig, wächst nur nach bestätigter Verträglichkeit: bis etwa X min Long Run bis Woche Y». Das ist eine reine Anzeige, keine geplante Last. | S4 §5.4 · `planner.ts` (berechneter Korridor in `PlanScience`), UI | SW-29, PO D16 | Erwartungsdruck. Abhilfe: Korridor als Obergrenze formulieren, nicht als Ziel | **umsetzen** |
| P5 | **Vorgeplante bedingte Schritte:** Spätere Wochen enthalten den nächsten Long-Run-Schritt bereits als «vorläufig». Er wird nur aktiv, wenn der Plan-Check vorher bestätigt. | S4 §5.4 («keine serielle Kette ohne Bestätigung») | SW-29 | widerspricht teilweise S4 | nur, wenn SW das ausdrücklich befürwortet |
| P6 | **Grössere Long-Run-Schritte** (z. B. +10 min) | `config.ts` `longRunStepMinutes` | SW-29 | Distanzsprünge (`load-injury-2025`) | **nicht empfohlen** ohne Fachempfehlung |

#### Z – Zielvereinbarkeit und Transparenz (F4, F7; Fragen 3, 6)

| ID | Variante | Betroffene Regeln / Module | Freigaben | Risiko | Empfehlung |
|---|---|---|---|---|---|
| Z1 | **Kapazitätsprüfung «Zielcheck»:** Den rechnerisch **erreichbaren** Long Run und Wochenumfang bis zum Taper (nach den bestehenden Schrittregeln, ohne Kompression) mit einem **zielbezogenen Mindestkorridor** vergleichen. Die Werte des Mindestkorridors legt die Fachperson fest. Neue Grundcodes `GOAL_CAPACITY_GAP` und `GOAL_CAPACITY_TIGHT`. | S4 §6.1, S6 C02 · `planner.ts`, `config.ts` (neue H-Werte), `scientificDisplay.ts`, Texte | **SW-30**, PO D2 C | falsche Sicherheit bei unpräzisen Werten. Abhilfe: Ampel statt Prognose | **umsetzen**, Werte durch SW |
| Z2 | **Aufbauplan ohne Wettkampfanspruch** (D2 C): Bei `GOAL_CAPACITY_GAP` heisst der Plan «Aufbauplan». Er enthält keine Wettkampftempo-Qualität (W18–W21), und der Renntag erscheint als «Zielveranstaltung, Teilnahme nicht empfohlen ohne ausreichende Vorbereitung». Alternativen werden angeboten. | D2 C · `planner.ts` (Qualitätswahl), UI, Texte | SW-30, MED-19, PO D2 C ✔ | Akzeptanz. Abhilfe: Alternativen klar und wertfrei zeigen | **umsetzen** |
| Z3 | **Erklärkarte «Warum sieht mein Plan so aus?»:** Wochen- und Plangründe sichtbar machen, z. B. «Kein Long Run diese Woche: alle Lauftage liegen neben Fussball» oder «Keine Qualität: …», jeweils mit Lösungsvorschlag aus K4. | S6 Transparenz · `PekiPage.tsx`, `scientificDisplay.ts`, Texte | PO D15 | keines | **umsetzen** |
| Z4 | **Alternativen anbieten:** späteres Datum, kürzere Distanz, mehr Lauftage, andere Tage oder Fussball als «leicht» markieren. Jede Alternative öffnet nur eine neue Vorschau. | – | PO D15 | keines | **umsetzen** |
| Z5 | **Konsistenz-Hinweis für E bei kurzer Historie:** Stufe E aus weniger als 4 beobachteten Wochen → Hinweis «kurze Historie», und für HM/M keine Wettkampftempo-Qualität bis zur Bestätigung. | S2, S6 C02 · `observation.ts`, `planner.ts` | SW-08, SW-30 | gering | prüfen lassen |

## Anhang C – Leitplanken und Quellen (unverändert gültig)

Die Engine soll **sinnvolle Pläne** erstellen, **individuelle Belastungsgrenzen respektieren** und **Zielkonflikte
verständlich erklären**. Ausdrücklich **nicht** Ziel ist es, Long Runs, Umfang oder Intensität zu erzwingen.
Unverändert gelten:

- Sicherheitsrangfolge (stop > hold > reduced > unknown > normal);
- keine Umrechnung von Fussball in Laufkilometer;
- kein Nachholen;
- Wachstum nur nach bestätigter Verträglichkeit;
- Vorschau und Bestätigung für jede Planänderung.

Grundlage sind die vorhandenen Quellen. S1–S6 werden nicht wiederholt:

| Quelle | Aussage, die hier genutzt wird |
|---|---|
| S5 AD-11 Schritt 5 | Unter konfliktfreien Tagen zuerst «Planphase, **Nutzerpriorität**, bestätigte Dosis und Erholungsfenster» erfüllen. Die Nutzerpriorität ist heute nicht umgesetzt. |
| S5 AD-11 Schritt 6 | Wenn Long Run und Qualität nicht beide passen, je nach Ziel priorisieren (Marathon: häufig Long Run); bevorzugt eine Einheit reduzieren oder auslassen. |
| S5 AD-12 | Ausdrücklich vorgesehen: Fussballtraining «**bestätigt leicht**». Heute gibt es dafür kein Eingabefeld. |
| S4 §5.4 | Dosisachsen sind Easy-Gesamtvolumen (+2–5 min), Walk-Run, Long Run (+5 min), Qualität und **Frequenz**. Umgesetzt sind nur Long Run und Qualität. |
| S4 §6.1 | Ein Phasenwechsel braucht eine passende Basis, nicht nur ein Datum. Bei Vorbereitungslücke gibt es eine Warnung, keine Kompression. |
| `football-concurrent-2021` / `-2024` | Fussball als eigene Belastung nach Art, Dauer und Anstrengung erfassen. Es gibt kein allgemein gültiges Erholungsintervall. |
| `load-injury-2025` | Distanzsprünge einzelner Läufe relativ zum längsten Lauf der letzten 30 Tage; Grundlage des persönlichen Long-Run-Deckels. |
| `doherty-marathon-2020` | Long Run ist für die Marathonvorbereitung direkt relevant (S1 `long-run-context`). |


## Was dieses Konzept nicht tut

- keine neue Trainingsregel, keinen geänderten Parameter, keine neue Vorlage;
- keine Aktivierung, Migration, Deployment oder Produktionsänderung;
- keine Erhöhung von Intensität oder Umfang ohne bestätigte Verträglichkeit;
- keine Fachfreigabe: Die Bausteine sind Vorschläge zur Prüfung.
