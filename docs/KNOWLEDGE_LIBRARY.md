# CP – Wissensbibliothek (Phase 8.5)

Die Seite «FAQ & Wissen» (`/faq`, Menü → FAQ & Wissensbibliothek) ersetzt die FAQ aus Phase 8.2. Sie ist statisch,
zweisprachig (DE-CH/EN) und wird nur mit dem lazy `FaqPage`-Chunk geladen: keine Datenbank, kein Backend-Aufruf,
keine externe KI, keine neue Abhängigkeit.

## Aufbau

| Datei | Inhalt |
|---|---|
| `src/features/knowledge/knowledgeContent.ts` | Inhalte: 7 Kategorien, 50 FAQ, 15 Artikel (DE/EN inline, typisiert) |
| `src/pages/FaqPage.tsx` | UI: Start, Suche, Kategorie, Artikel; EXP-Tabelle und Level-Stufen werden aus `gameEngine.ts` erzeugt |
| `src/features/knowledge/knowledge.css` | Stil (CP-Tokens), nur mit der Seite geladen |
| `tests/knowledgeLibrary.test.mjs` | Struktur, Zweisprachigkeit, Quellen-IDs, Abgleich der Zahlen mit dem Code |
| `tests/e2e/knowledge.e2e.mjs` | Browser: Start, Suche, Kategorien, Artikel, Deep Links, Sprache, Tastatur, Layout |

**Deep Links** (bleiben stabil, IDs sind Teil der URL):
`/faq` · `/faq?q=<Suche>` · `/faq?cat=<coach|training|forecast|exp|camera|import|privacy>` ·
`/faq?cat=<Kategorie>&faq=<FAQ-ID>` (Antwort geöffnet) · `/faq?article=<Artikel-ID>`.
Unbekannte IDs führen zur Startseite. Die Links «Wissenschaftliche Grundlagen & Methodik» im CP-Coach bleiben
unverändert; die Methodik verweist zusätzlich auf `/faq?cat=training`.

**Artikelstruktur** (progressive Offenlegung): Zusammenfassung immer sichtbar; danach aufklappbar «Was bedeutet
das?» (offen), «Warum ist das relevant?», «Wie berücksichtigt CP das?», «Beispiel», «Grenzen», «Quellen».
Jeder Artikel trägt eine Kennzeichnung: **Wissenschaft**, **CP-Regel** oder **Wissenschaft & CP-Regel**.

**Suche**: über Fragen, Antworten, Artikeltitel und den gesamten Artikeltext; mehrere Wörter müssen alle
vorkommen; Gross-/Kleinschreibung, Akzente (ü → u) und Bindestriche werden ignoriert.

## Inhalt

| Kategorie | FAQ | Artikel |
|---|---|---|
| CP – Coach Peki | 7 | Plan-Erstellung; automatische Anpassungen |
| Lauftraining & Wissenschaft | 8 | Bereiche/RPE/Sprechtest; Einheitentypen; langer Lauf; Umfang & Steigerung; Regeneration; Phasen & Taper; 5 km bis Marathon |
| Wettkampfprognosen | 7 | Berechnung & Modelle; 5-km-Zeitlauf |
| EXP & Levelsystem | 7 | Raten, Limiten, Validierung (Tabelle aus Code); Level & Saisons (Tabelle aus Code) |
| Kamera-Training | 8 | Kameraerkennung |
| Screenshot-Import & Garmin | 7 | Import, OCR, Duplikate, Garmin, Planverknüpfung |
| Datenschutz & Technik | 6 | – (kurze FAQ genügen) |

## Wissenschaftliche Quellen

Zitiert werden **ausschliesslich** die 25 Quellen aus dem bestehenden PEKI-Register
(`shared/domain/peki/pekiKnowledge.ts`, `PEKI_SOURCES`, Prüfstand 06./07.12.2026, Integrität durch
`validatePekiKnowledgeBase`). Alle 25 werden in mindestens einem Artikel verwendet; Links gehen auf die DOI
(Riegel 1981 ohne DOI: PubMed). Es wurden **keine neuen Studien** aufgenommen.

- Eine erneute Online-Prüfung (PubMed, DOI, Crossref) war in der Arbeitsumgebung von Phase 8.5 nicht möglich
  (Netzwerkfreigabe fehlt). Die Aussagen wurden deshalb nur gegen die im Register hinterlegten Befunde, Grenzen
  und `PEKI_CLAIMS` formuliert, nicht stärker.
- **Ohne Quelle markiert:** der Sprechtest (Praxishilfe). Für die Borg-/RPE-Skala und den Sprechtest liegt keine
  geprüfte Quelle im Register; sie werden nur als Steuerhilfe beschrieben.
- `docs/PEKI_TRAINING_ENGINE.md` nennt zusätzlich einen Boston-Marathon-Artikel (PMID 40913707), der nicht im
  Register steht – er wird in der Bibliothek nicht verwendet.

## Trennung Wissenschaft / CP-Regel

CP-Produktregeln werden ausdrücklich als solche bezeichnet und nie als Forschungsgrenzwert dargestellt, u. a.:
Erholungswoche jede 4. Woche (×0.84), Taper 1–3 Wochen (Faktoren 0.78/0.62/0.5), langer Lauf ≤ +10 %/Woche und
34–42 % (max. 52 %) des Wochenumfangs, Ergebnis-Frische 180 Tage, Modellspanne 18 %, Marathon-Voraussetzungen
(8 Läufe, 6 Wochen, 25 km), Tempo-Ergebnis 60 Tage, Kamera-10-%-Regel und Sicherheit 60 %.

## Abgleich App-Aussagen ↔ Code (geprüft durch `tests/knowledgeLibrary.test.mjs`)

| Aussage | Code |
|---|---|
| EXP-Raten, Tagesmengen, Satz darüber 50 %/25 %, Version 1.0.0 | `shared/domain/exp/gameEngine.ts` `ACTIVITY_RULES_V1` (Tabelle wird daraus gerendert) |
| Level 2 ab 500 EXP, +50 EXP je Level | `permanentXpThreshold` |
| Saison 84 Tage, 500 EXP/Saisonlevel, max. 50 | `SEASON_RULES_V1` |
| Kraft-Multiplikator 0.75–1.4, ohne Kalorien 1 | `STRENGTH_INTENSITY_RULES` |
| Gehen/Klimmzüge derzeit ohne EXP-Erfassungsweg | `awardService.ts` (`dailyStepsReconciled: false`), Kamera kennt keine Klimmzüge |
| Kamera ≤ 90 s, Sicherheit ≥ 60 %, Abweichung ≤ 10 % | `shared/domain/camera/cameraValidation.ts` |
| Wiederholung 0.3–12 s, Lücke > 1.5 s, Perspektive eingefroren | `docs/camera-pose-v3.md`, `repSignal.ts`, `poseGeometry.ts` |
| Ergebnis ≤ 180 Tage, Spanne ≤ 18 %, Distanzen 5/10/21.1/42.2 km | `pekiRaceForecast.ts` |
| Marathon 8 Läufe/6 Wochen/25 km; sonst 4 Läufe/3 Wochen | `pekiRaceForecast.ts` (Voraussetzungen) |
| Tempobereiche: Ergebnis ≤ 60 Tage, Verlauf 42 Tage | `pekiPace.ts` |
| Prüfung alle 6 Stunden bei offener App | `PekiAdaptivePreview.tsx` |
| Verpasst markieren/rückgängig: ohne Verknüpfung und Rückmeldung | `pekiPlanActions.ts` |
| Ein Lauf ↔ höchstens eine Einheit | `pekiWorkoutMatching.ts` (`linkedActivityIds`) |
| OCR lokal, 15 MB, PNG/JPG/WEBP, Garmin/Strava/Runna | `src/features/import/screenshotOcr.ts`, `ImportPage.tsx` |
| Garmin-Duplikate unterdrückt/zur Prüfung, Verknüpfung möglich | `supabase/functions/garmin-personal` |

## Pflege

Neue Inhalte nur in `knowledgeContent.ts` (beide Sprachen). Wissenschaftliche Aussagen nur mit einer Quelle aus
`PEKI_SOURCES`; neue Quellen erst nach Prüfung (Autor, Titel, Jahr, DOI/PMID) im Register ergänzen. Ändert sich
eine Regel im Code, schlägt `tests/knowledgeLibrary.test.mjs` fehl, bis der Text angepasst ist.
