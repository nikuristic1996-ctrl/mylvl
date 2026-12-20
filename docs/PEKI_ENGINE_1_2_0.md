# PEKI Training Engine 1.2.0 (Phase 9.5d.2) – ÜBERHOLT

> **Überholt:** Engine 1.2.0 wurde durch die wissenschaftliche Engine 2.0.0 ersetzt, siehe
> [PEKI_SCIENTIFIC_IMPLEMENTATION_9_5D2.md](PEKI_SCIENTIFIC_IMPLEMENTATION_9_5D2.md). Die Module von 1.2.0 sind entfernt;
> dieses Dokument bleibt nur als Historie.

Status: Draft-PR #69, **nicht gemergt, nicht deployt**. Vor einem Merge ist ein unabhängiges Codex-Review nötig.
Grundlage: Analyse [PEKI_TRAINING_AUDIT_9_5D1.md](PEKI_TRAINING_AUDIT_9_5D1.md). Alle Zahlen stammen aus synthetischen
Profilen (`tests/tools/peki-plan-audit.mjs`); es wurden keine Produktionsdaten oder persönlichen Pläne gelesen oder verändert.

## Einordnung der Regeln

Jede Regel ist einer von drei Kategorien zugeordnet. Es werden nur Quellen genannt, die bereits im Register
([PEKI_SCIENTIFIC_VALIDATION.md](PEKI_SCIENTIFIC_VALIDATION.md), [PEKI_TRAINING_ENGINE.md](PEKI_TRAINING_ENGINE.md)) stehen.

| Kategorie | Bedeutung | Beispiele in 1.2.0 |
|---|---|---|
| **E – Evidenz** | Durch Reviews/Konsensus gestützt, aber nicht individuell exakt | Taper mit Volumenreduktion bei erhaltener Intensität (Wang 2023, taper-reduce-load A); keine universelle Intensitätsverteilung (Seiler 2006, Rosenblat 2021/2025; polarized-not-universal A); Belastung bei Schmerz/Übermüdung reduzieren (Meeusen 2013, recovery-overtraining A); Verletzung hat keinen einzelnen Schwellenwert (Fredette 2022, injury-not-single-factor A); Zonen sind methodenabhängig (zones-method-dependent A) |
| **C – Trainingspraxis** | Verbreitete Coaching-Praxis ohne harten Wirksamkeitsnachweis | Harte Tage nicht hintereinander; Phasenfolge Basis → Aufbau → spezifisch → Spitze → Taper; Entlastungswoche alle 3–4 Wochen; Einlaufen/Auslaufen; Strides ab früher Phase; Wettkampftempo erst spezifisch; RPE vor Pace |
| **H – Produktheuristik** | Versionierte PEKI-Koeffizienten, bewusst konservativ | Long-Run-Grenzen (km und Minuten), +10 %-Deckel für Long Run, Wochen-Wachstumsdeckel, Konfidenz-Wochen (6/12), Konfliktschwelle 40 %, Race-Puffer in Tagen, Easy-Run-Deckel, Entlastungsfaktor 0,84, Taperfaktoren |

Keine dieser Regeln ist eine Verletzungs- oder Leistungsgarantie.

## 1. Konfidenz (H, transparent)

`trainingConfidenceBasis(input, observed)` liefert `source` (`none`/`self_reported`/`observed`/`combined`), die
verwendeten Wochen und `conflict`:

- **Beobachtete Historie** (`deriveObservedTraining`, nur vertrauenswürdige, abgeschlossene Läufe): Wochen der letzten
  12 abgeschlossenen Kalenderwochen mit ≥ 2 Läufen. Die laufende Woche und Zukunftsdaten zählen nie.
- **Selbstangabe** «Regelmässige Trainingswochen» ist optional. Ein leeres Feld blockiert keine Qualität mehr, wenn
  beobachtete Historie vorhanden ist (Ursache des PO-Befunds aus 9.5d.1).
- **Kombination**: ohne Widerspruch zählt der höhere Wert; weichen gemeldeter und aufgezeichneter Wochenumfang um
  > 40 % ab, zählt der vorsichtigere Wert (beobachtet allein: höchstens 5 Wochen = «limited») und es erscheint ein Hinweis.
- Ohne jede Angabe bleibt die Konfidenz «limited» mit Hinweis. < 6 Wochen limited, 6–11 moderate, ≥ 12 strong.
- Widersprüchliche Leistungsreferenzen: Anker ist der vorsichtigste (niedrigste VDOT); Hinweis
  `performance-references-conflict` statt widersprüchlicher Warnungen.

## 2. Intensitätsstufen und Einheiten-Bibliothek

Intensitätsstufe: `none` (Kaltstart, Beschwerden, «sehr müde») · `light` («oft müde»: nur Strides/Progression) ·
`moderate` (Anfänger, limited, < 15 km/Woche: Fartlek, Progression, Tempo; keine Schwelle/Intervalle/Wettkampftempo) ·
`full` (ganze Bibliothek; zwei Qualitätstage nur für Pro oder strong mit ≥ 5 Tagen ohne andere harte Sportart).

Bibliothek (`pekiWorkoutLibrary.ts`): easy, recovery, long, strides, threshold, tempo_run, intervals, fartlek,
progression, race_pace, long_with_tempo. Jede Einheit hat Segmente (Einlaufen, Arbeit × Wiederholungen, Trabpause,
Auslaufen) mit Zone und RPE; die Segmentsumme entspricht der Distanz (± 0,05 km, getestet). Grobe Art (`kind`) bleibt
`easy`/`long`/`quality`, damit Server-RPCs und alte Pläne unverändert funktionieren; neue Felder `session`,
`intensity`, `segments` sind optional.

Phasen (C): Basis → Fartlek/Tempo; Aufbau → Schwelle/Intervalle; spezifisch → Wettkampftempo, Schwelle,
Long Run mit Tempoblock (HM/Marathon); Spitze → Wettkampftempo; Taper → kurzes Wettkampftempo bei erhaltener
Intensität (E). Erste Planwoche und Entlastungswochen: nur Strides. Progression über Stufen der Arbeitsdauer.

## 3. Sicherheit

- Keine harten Tage direkt hintereinander, auch **über Wochengrenzen** (Long Run, Qualität, Rennen, Fussball/andere
  harte Sportart). Finaler Sicherheitsdurchlauf entschärft Verstösse zu locker.
- Kein Qualitätstag am Tag nach dem Long Run (9.5d.1: 17 Fälle → 0).
- Race-Puffer (H): letzte Qualität ≥ 3 Tage (5/10 km), 4 (HM), 5 (M) vor dem Rennen; letzter Long Run ≥ 4/5/6/9 Tage.
- Beschwerden oder «sehr müde» → Schutzplan: keine Intensität, keine Strides, Umfang unter dem aktuellen Niveau,
  Long Run wächst nicht (bleibt ≤ erster Long Run), Hinweis zu qualifizierter Abklärung. «Oft müde» → nur
  Strides/Progression.
- Long-Run-Grenzen (H): 14/18/24/32 km bzw. 100/120/150/180 min (Anfänger × 0,85); + max. 10 % gegenüber dem
  letzten progressiven Long Run; Entlastung × 0,92; Taper 80/60/45 % des höchsten.
- Wochenumfang: Wachstum bezogen auf den tatsächlich geplanten Umfang; Entlastungswochen setzen die Basis nicht
  zurück; Easy-Runs gedeckelt (60/75/90 min). Reichen die Tage nicht, bleibt der Umfang tiefer, mit Hinweis.
- Nicht jeder verfügbare Tag wird gefüllt; keine starre 80/20-Quote (E).

## 4. Pace und Adaption

- RPE ist primär, Pace-Bänder ergänzen nur bei datiertem Anker (≤ 60 Tage). Jeder Einheitentyp hat eine Zone
  (`workoutPaceZone`): Arbeitszone für Schwelle/Tempo → tempo, Intervalle → interval, Wettkampftempo → race, Fartlek
  und Progression nur RPE; alte Pläne: easy/long/quality → easy/long/tempo; adaptierte Einheiten → easy.
- Zielzeit ist keine Fitness: schnelleres Ziel → Hinweis und Modell-Äquivalent; langsameres Ziel → Ziel als Referenz.
- Wettkampftempo-Zone aus dem Modell-Äquivalent; bei > 2 × Ankerdistanz breiteres Band plus Hinweis.
- Adaption (Regelversion `9.5d2.1`): `progress_long_run` nur für reine Long Runs; `refresh_pace` nur mit Zone und nicht
  für Fartlek/Progression/adaptierte Einheiten; `preparePekiAppliedState` lehnt das auch serverseitig ab.
  **Keine neuen Befugnisse**, keine Änderung an Automatik-Einstellungen oder `PEKI_AUTO_APPLY_ENABLED`.

## 5. Bestehende Pläne: kontrolliertes Update

- Alte Pläne (1.0/1.1) bleiben ohne Änderung lesbar und nutzbar (Test). Es gibt **keine automatische Neuerstellung**.
- Karte «Plan auf Engine 1.2.0 aktualisieren»: Vorschau → behaltene/ersetzte Einheiten, Warnung zum Verlust der
  Rückgängig-Möglichkeit, Wochenvergleich vorher/nachher → explizite Bestätigung oder Abbruch.
- Ersetzt werden nur zukünftige, offene, nicht verknüpfte, nicht adaptierte Einheiten ohne Feedback. Vergangene,
  erledigte, verpasste, verknüpfte und adaptierte Einheiten, Feedback, Historie, Anpassungen, Plan-ID, `createdAt` und
  Profil bleiben byte-gleich. Die Zeitachse läuft ab dem ursprünglichen Planstart weiter (kein Rückfall auf den
  Anfangsumfang). Genau ein Anpassungseintrag `peki-upgrade:<alt>><neu>:<Zeit>` dokumentiert das Update.
- Speichern über den bestehenden CAS-Pfad (`peki_save_coach_state`, Konflikt `MP409`), Identitäts-Trigger und
  Statusübergänge bleiben aktiv; der Client prüft zusätzlich `validatePekiPlanUpgrade`. Ein laufendes Undo einer
  Adaption wird danach durch den bestehenden Undo-Lock (`state == applied_state`) blockiert – darauf weist die Vorschau hin.
- *(Überholt: in 9.5d.5 entfernt und durch `supabase/proposals/peki_scientific_server_9_5d5.sql` ersetzt.)*
  **Draft-RPC** `peki_plan_upgrade_9_5d2.sql` (`peki_upgrade_plan`, security invoker, Row-Lock,
  CAS, gleiche Schutzregeln serverseitig inkl. Link-Tabelle). PG-Assertions in
  `tests/fixtures/peki-plan-upgrade-proposal-assertions.sql` laufen nur gegen die Wegwerf-CI-Datenbank.
  **Nicht angewendet; Anwendung braucht separate Freigabe.** Die App funktioniert ohne diese RPC.

## 6. Vorher/Nachher (synthetische Audit-Szenarien)

| Szenario | 1.1.0 | 1.2.0 |
|---|---|---|
| PO-Profil (Marathon, Konsistenzfeld leer, beobachtete Historie) | limited, Spitze 41,2 km, längster Long Run 21,4 km, 0 Qualität | moderate (observed), Spitze 44,3 km, Long Run 13,7 → 23 km, 13 Qualitätseinheiten, 0 nach Long Run |
| PO mit 6 Konsistenzwochen | 17 Qualität, alle am Tag nach dem Long Run | 13 Qualität, 0 nach Long Run, 0 harte Folgetage |
| Pro-Marathon (60 km/Woche) | Spitze 117 km, Long Run 49,1 km | Spitze 90,1 km, Long Run max. 32 km |
| Beschwerden + schlechte Erholung | Spitze 62 km, 16 Qualität | Schutzplan, 0 Qualität, ~31,5 km/Woche, Long Run 11,9 km konstant |
| Fussball Di/Do, HM | 16 Qualität | 0 Qualität (Fussball = harte Tage), Hinweis |
| Erfahren HM, 12 Wochen | Spitze 53,9 km, 15 Qualität (nur Tempo) | Spitze 53,9 km, 12 Qualität (Fartlek, Tempo, Schwelle, Intervalle, Wettkampftempo, Long Run mit Tempo) |
| Anfänger 10 km ohne Referenz | Spitze 11,9 km, 0 Qualität | Spitze 12 km, 0 Qualität, Strides ab Woche 3 |
| Erfahren 5 km / 10 km (nur beobachtet) | – | 35,5 / 42,8 km, 9 / 12 Qualität |
| Anfänger HM (3 Tage) / Marathon (4 Tage) | – | 21,2 / 42,7 km, 6 / 13 Qualität (nur moderate Stufe) |
| Fehlende Daten | – | Kaltstart: zeitbasiertes Lauf-Geh-Training, keine Pace, keine Qualität |

Alle Szenarien: 0 harte Tage hintereinander, 0 Qualität am Tag nach dem Long Run. Die Testmatrix
(4 Distanzen × 3 Niveaus × 4 Datenlagen × 3 Erholungsstufen) prüft dieselben Invarianten.

## 7. Beispielplan synthetisches PO-Profil

Marathon 18.04.2027, 4 Lauftage, Ziel 4:15 (nur arithmetisch), Konsistenzfeld leer, beobachtete Historie.
Konfidenz moderate (observed), Stufe full. E = locker, E+S = locker mit Strides, L = Long Run.

| Woche | Beginn | Phase | km | Einheiten (Typ km) | Long Run | Intensität |
|---|---|---|---|---|---|---|
| Woche | Beginn | Phase | km | Einheiten (Typ km) | Long Run | Intensität |
|---|---|---|---|---|---|---|
| 1 | 2026-12-14 | base | 24.8 | E 3.7, E+S 3.7, E 3.7, L 13.7 | 13.7 km | nur locker/Strides |
| 2 | 2026-12-21 | base | 26.3 | E+S 5.3, Fartlek 6.5, L 14.5 | 14.5 km | Fartlek |
| 3 | 2026-12-28 | base | 27.7 | E+S 6, Tempo 6.5, L 15.2 | 15.2 km | Tempo |
| 4 | 2027-01-04 | base (Entlastung) | 23.2 | E 5.2, E+S 5.2, L 12.8 | 12.8 km | nur locker/Strides |
| 5 | 2027-01-11 | build | 30.4 | E+S 4.7, Schwelle 6.9, E 4.7, L 14.1 | 14.1 km | Schwelle |
| 6 | 2027-01-18 | build | 31.8 | E+S 4.2, Intervalle 7.9, E 4.2, L 15.5 | 15.5 km | Intervalle |
| 7 | 2027-01-25 | build | 33.2 | E+S 4.6, Schwelle 6.9, E 4.6, L 17.1 | 17.1 km | Schwelle |
| 8 | 2027-02-01 | build (Entlastung) | 27.9 | E 4.2, E+S 4.2, E 4.2, L 15.3 | 15.3 km | nur locker/Strides |
| 9 | 2027-02-08 | build | 36 | E+S 5.2, Schwelle 8.8, E 5.2, L 16.8 | 16.8 km | Schwelle |
| 10 | 2027-02-15 | specific | 37.4 | E+S 5.7, Wettkampftempo 7.5, E 5.7, L 18.5 | 18.5 km | Wettkampftempo |
| 11 | 2027-02-22 | specific | 38.8 | E+S 4.8, Schwelle 8.8, E 4.8, L+Tempo 20.4 | 20.4 km | Schwelle, L+Tempo |
| 12 | 2027-03-01 | specific (Entlastung) | 32.6 | E 4.9, E+S 4.9, E 4.9, L 17.9 | 17.9 km | nur locker/Strides |
| 13 | 2027-03-08 | specific | 41.6 | E+S 5.8, Schwelle 10.3, E 5.8, L+Tempo 19.7 | 19.7 km | Schwelle, L+Tempo |
| 14 | 2027-03-15 | peak | 43 | E+S 6.9, Wettkampftempo 7.5, E 6.9, L 21.7 | 21.7 km | Wettkampftempo |
| 15 | 2027-03-22 | peak | 44.3 | E+S 6.9, Wettkampftempo 7.5, E 6.9, L+Tempo 23 | 23 km | Wettkampftempo, L+Tempo |
| 16 | 2027-03-29 | taper | 34.5 | E+S 4.3, Wettkampftempo 7.5, E 4.3, L 18.4 | 18.4 km | Wettkampftempo |
| 17 | 2027-04-05 | taper | 21.7 | E+S 6.2, Wettkampftempo 7.5, E 8 | – | Wettkampftempo |
| 18 | 2027-04-12 | race | 50.7 | E+S 5.3, E 3.2, Wettkampf 42.195 | – | nur locker/Strides |

Taper: Wochen 16–17 senken den Umfang (34,5 → 21,7 km), der letzte Long Run (18,4 km) liegt 14 Tage vor dem Rennen, kurzes
Wettkampftempo bleibt erhalten. Beispiel Schwelle: 2 km Einlaufen (RPE 3–4), 2 × 1,5 km Schwelle (RPE 6–7) mit 0,4 km
Trabpause (RPE 2–3), 1,5 km Auslaufen.

## 8. Tests

- `tests/pekiTrainingRegression95d2.test.mjs` ersetzt die 9.5d.1-Charakterisierung: Invarianten (harte Tage auch über
  Wochen, Long-Run-Grenzen, Wochenwachstum, Race-Puffer, Segmentsumme, RPE), Matrix, PO-Fälle, Konfidenz, Phasen,
  Taper, Schutzplan, Fussball, Pace-Zonen, Struktur.
- `tests/pekiPlanUpgrade.test.mjs`: alte Pläne lesbar, Update schützt Historie/Links/Feedback/Adaptionen, Manipulationen
  werden abgewiesen, keine Wiederholung, Adaption ohne neue Befugnisse, DE/EN-Labels, Segmentdarstellung.
- `tests/fixtures/peki-plan-upgrade-proposal-assertions.sql` (CI-PG17; lokal auf PG16 bestanden; in 9.5d.5 durch
  `tests/fixtures/peki-scientific-server-assertions.sql` ersetzt).
- Bestehende Longitudinal-/Adaptionstests laufen unverändert mit; `plannedDistanceDisplay` Golden-Snapshot auf 1.2.0
  aktualisiert (begründet).

## 9. Grenzen

- Alle Koeffizienten sind Produktheuristiken; keine individuelle physiologische Messung (Laktat, VO2max).
- Anfänger mit sehr geringem Anfangsumfang erreichen konservative Long Runs (z. B. HM 3 Tage: max. 9,8 km); bewusst
  vorsichtig, kein Ersatz für längere Vorbereitung.
- Bei tiefem Umfang ist der Long-Run-Anteil am Wochenumfang hoch (PO: bis ~52 %); Hinweis bleibt sichtbar.
- Schutzplan hält bestehende Long Runs auf aktuellem Niveau statt sie zu streichen; Abklärung bleibt Sache der Person.
- Nach dem Merge muss die Edge Function `peki-adaptive` neu deployt werden (gebündelte Shared-Module, neue Regelversion).
- Die Draft-RPC ist optional; ohne sie prüft der bestehende CAS-Speicherpfad plus Client-Validierung.
