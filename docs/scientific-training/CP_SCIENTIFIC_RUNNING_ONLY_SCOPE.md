# Coach Peki – Verbindliche Scope-Reduktion: Running Only

> **Status:** PO-Entscheid (verbindlich), dokumentiert und lesend analysiert. **Nicht umgesetzt.** Alle Tests in §9
> sind **geplant**.
>
> **Was dieses Dokument nicht tut:**
> - keine produktive Code- oder UI-Änderung;
> - keine Migration, keine Datenlöschung, keine automatische Planänderung;
> - keine Änderung der Engine-Versionen (Legacy 1.1.0, Scientific 2.0.0, Adaption 6.10.9.2);
> - keine neuen Trainingsparameter, keine SW-/MED-Freigabe;
> - keine Aktivierung der 13 Bausteine, keine B-4-/F6-Umsetzung, kein Merge, kein Deployment.
>
> **Basis:** `main` = `9e7d2df46844b1a09a067b622f70ff4a8becead3`. Alle Zeilenangaben beziehen sich auf diesen Stand.
> Ergänzt die [B-2-Spezifikation](CP_SCIENTIFIC_9_5D8B4A1_B2_FINAL_SPEC.md); dort wird §5 (Kalender) durch E-K1 =
> Running Only ersetzt.

## 0. Kurzfassung

| Punkt | Ergebnis |
|---|---|
| **Scope** | Coach Peki Scientific ist ein reiner Laufcoach für 5 km, 10 km, Halbmarathon und Marathon. Multisport, also Fussball, andere Sportarten, externe Ereignisse und sportartübergreifende Planung, ist **Deferred / Out of Scope** (Backlog, Nice-to-have, §8). |
| **Codebefund** | Multisport ist an **genau drei Stellen** wirksam: (1) Profil-Wochentage (`footballDays`, `footballMatchDays`, `otherSportDays`), Scientific-Adapter `additionalLoad.ts`, Legacy direkt in `pekiEngine.ts`; (2) aufgezeichnete Fussballaktivität in der Legacy-Adaption (`pekiAdaptation.ts:235–278`); (3) Anzeige- und Zählpfade (Pace, Analyse, Texte). |
| **Lastsignale** | Alle Lastsignale der Scientific-Adaption sind **laufbasiert**: negatives Feedback, Einzellauf-Spike, Wochenbudget (`adapt.ts:97–109`, nur `observedRuns`). Sie bleiben vollständig erhalten. |
| **Wegfallende Schutzwirkungen** | Drei Schutzmechanismen beruhen auf Nicht-Lauf-Informationen und **entfallen ersatzlos**: (S-1) keine fordernde Einheit am oder neben einem Sporttag, (S-2) Legacy-Progressionsabschlag bis −18 %, (S-3) Legacy-Signal «Fussball in den letzten 48 h», das alle Progressionen sperrt. Die allgemeinen Sicherheitsmechanismen sind **kein gleichwertiger Ersatz** (§4.3). Das ist durch den PO-Entscheid gedeckt und wird nicht verschwiegen. |
| **Bleibt (allgemeine Sicherheit)** | Check-in (Schmerzen, Müdigkeit, Erholung), Zustände `normal`/`reduced`/`hold`/`stop`, Ermüdungsvorsicht, Frische des Check-ins über jede aufgezeichnete Aktivität (AD-07), laufbasierte Lastsignale, Renntagsschutz, Entlastung/Taper, Serverprüfung, sicheres Undo, Schutz abgeschlossener und verknüpfter Einheiten. |
| **Profile und Pläne** | Keine Löschung, keine Migration, keine Neuberechnung. Alte Felder bleiben lesbar und gültig, werden aber nicht mehr als Planungsfaktor verwendet. Gespeicherte Pläne mit fussballbedingten Anpassungen bleiben unverändert und nachvollziehbar (§6). |
| **B-2 / E-K1** | Das Kalenderproblem P1-5 ist **geschlossen**: Nach dem Scope bleiben nur serverseitig autoritative Kalenderdaten (Renntag im Profil, geplante Läufe im Plan). Keine Behauptung von Konfliktfreiheit mit anderen Sportarten (§7). |
| **Reihenfolge** | **Empfehlung A:** eigener Running-only-Bereinigungs-PR **vor** B-2. Grund: B-2-Kontext und Engine müssen dieselbe Kalenderquelle verwenden, sonst lehnt die Serverprüfung legitime Sicherheitsreduktionen ab (§10). |
| **GO/NO-GO** | GO für die Dokumentation und für den späteren Bereinigungs-PR nach Bestätigung E-RO1 bis E-RO4. NO-GO für Implementierung in diesem Schritt (§12). |

---

## 1. Verbindliche Abgrenzung

### 1.1 Zulässige Eingaben (Running Only)

- Laufhistorie, Häufigkeit, Distanz, Dauer, Pace, Leistung (Ergebnisse, Tests);
- Herzfrequenz, soweit bereits unterstützt;
- Laufbelastung, abgeschlossene Läufe, Feedback, RPE;
- allgemeine Müdigkeit, Schmerzen und Beschwerden, Erholung und Bereitschaft (Check-in);
- Ziel, Zielzeit, Renndatum, verfügbare Lauftage, Erfahrung und Konstanz.

### 1.2 Nicht mehr zulässig als Planungsfaktor

- Fussballtraining und -spiele, andere Mannschaftssportarten;
- Kraft, Rad, Schwimmen und andere Sportarten als Planungsfaktor;
- wiederkehrende und einzelne externe Sportereignisse;
- sportartübergreifende Kalender-, Belastungs- und Erholungsberechnung;
- automatische Anpassung, Verschiebung oder Konflikterkennung wegen anderer Sportarten;
- Vollständigkeitsprüfung externer Kalender;
- multisportspezifische Undo-Prüfungen.

### 1.3 Grenze zwischen Laufbelastung und allgemeiner Sicherheitsinformation

| Art | Definition | Beispiele | Behandlung |
|---|---|---|---|
| **Laufbelastungssignal** | wird aus Läufen berechnet | negatives Lauf-Feedback, Einzellauf-Spike, Wochenbudget aus Laufminuten, verpasste Läufe | bleibt, unverändert |
| **Allgemeine Sicherheitsinformation** | vom Nutzer berichteter oder zeitlicher Zustand, **unabhängig von der Ursache** | Schmerzen, Müdigkeit, Erholung, Warnzeichen, medizinischer Stopp, Frische des Check-ins | bleibt, unverändert |
| **Sportartspezifische Last** | Coach Peki leitet eine Belastung aus einer anderen Sportart ab | Sporttag im Profil → hart; aufgezeichnetes Fussballspiel → Erholung nötig | entfällt (Backlog) |

**Regel:** Ein Nutzer, der nach einem Fussballspiel müde ist, meldet das im Check-in. Das wirkt wie jede andere
Müdigkeit. Coach Peki berechnet aber nicht mehr selbst, welche Last das Fussballspiel verursacht.

**Grenzfall AD-07 (Klasse C, bleibt):** `lastRelevantActivityAt` (`safety.ts:19`) wertet **jede** aufgezeichnete
Aktivität aus, auch Nicht-Lauf-Aktivitäten. Es wird keine Last berechnet. Eine neuere Aktivität macht nur einen
älteren Check-in ungültig, damit der Zustand nicht auf veralteten Angaben beruht. Das ist eine allgemeine
Aktualitätsregel und keine Multisport-Funktion. Ein Entfernen würde den Check-in-Schutz schwächen; deshalb bleibt sie.

---

## 2. Inventar der Codepfade

**Klassen:**
- **A**: nur Multisport, entfernen oder deaktivieren;
- **B**: allgemeiner Lauf, bleibt;
- **C**: allgemeine Sicherheit, bleibt;
- **D**: historisch oder Kompatibilität, lesend erhalten.

### 2.1 Scientific-Engine (`shared/domain/peki/scientific/`)

| # | Datei / Stelle | Heutige Funktion | Spätere Änderung | Abhängigkeiten | Sicherheitsrelevanz | Kompatibilitätsrisiko | Kl. |
|---|---|---|---|---|---|---|---|
| E-1 | `additionalLoad.ts` (ganze Datei) | Ebene-B-Adapter: Profil-Wochentage → `football_match` (high), `football_training`/`other_sport` (unknown) | `additionalLoadsOnWeekday` liefert immer `[]` (bzw. Adapter entfernen); Felder werden nicht mehr gelesen | `calendar.ts`, `explain.ts`, `revision.ts:7`, `src/features/peki/extraLoads.ts`, `PekiPage.tsx:45`, `PekiPlanUpgradeCard.tsx:13` | **hoch**: einzige Quelle von S-1 | gering: reine Lesefunktion; Felder bleiben im Typ | A |
| E-2 | `calendar.ts:17–23` `externalEventsOn` | Zusatzlasten ∪ Renntag | nur Renntag (`eventDate`, `high`) | E-1 | Renntagsschutz muss bleiben | keines | A (Teil Zusatzlast) / B (Renntag) |
| E-3 | `calendar.ts:27` `isSportDay` | kein Lauf an Sporttagen | immer `false` bzw. entfernen | `planner.ts:303–304` | S-1 | mittel: neue Pläne können Läufe auf frühere Sporttage legen | A |
| E-4 | `calendar.ts:30–43` `hardDayConflict`, `followsHardDay`, `nextToExternalHardLoad` | Abstand fordernder Einheiten zu externer Last **und** zu geplanten fordernden Läufen | Zweig «external» nur noch für den Renntag; Zweig «planned» unverändert | `planner.ts:313`, `adapt.ts:143`, `revision.ts:195`, `302`, `explain.ts` | **hoch**: Abstand zwischen harten Läufen und zum Rennen bleibt (B/C) | keines | B/C (planned, race) + A (Zusatzlast) |
| E-5 | `planner.ts:303–304` | Lauftage ohne Sporttage; `CONGESTED_CALENDAR` | Sporttag-Filter entfällt; `CONGESTED_CALENDAR` nur noch, wenn er aus Laufgründen entsteht (heute: nur Sporttag) → entfällt faktisch | E-3 | S-1 | Golden-Matrix ändert sich für Fälle mit Sporttagen | A |
| E-6 | `planner.ts:313`, `358–359` | `hardOk` mit `hardDayConflict`; `SAME_OR_ADJACENT_HARD_DAY` als Wochengrund | bleibt; wirkt nur noch für geplante harte Läufe und Renntag | E-4 | Abstand harter Läufe | keines | B/C |
| E-7 | `adapt.ts:58`, Schritt 2 (`85–95`) | Kalenderkonflikt: fordernde Einheit an/neben externer harter Last → W06/W04 «20» | `extraHard` = nur Renntag (`input.events` entfällt, §2.4); Reason-Code `MATCH_RECOVERY_UNCONFIRMED` wird nicht mehr erzeugt | E-2; B-2 `B2Context.calendarHard` | Renntagsnachbarschaft bleibt; S-1 entfällt | historische Revisionen tragen weiter `MATCH_RECOVERY_UNCONFIRMED` (D) | A (Zusatzlast) / B (Renntag) |
| E-8 | `adapt.ts:97–109` Lastsignale | negatives Feedback, Spike, Wochenbudget (nur Läufe) | unverändert | – | **hoch** | – | C |
| E-9 | `adapt.ts:143` `intro_quality`-Slot | freier easy-Tag ohne Konflikt | unverändert (Konflikt nur noch planned/Renntag) | E-4 | Abstand | – | B |
| E-10 | `revision.ts:7`, `195` `withoutAdditionalLoads` im Upgrade | Konflikt «kept vs. new» nur gegen geplante Einheiten | Aufruf wird überflüssig (Profil ohne Zusatzlast) | E-1 | gering | keines | A |
| E-11 | `revision.ts:302` `validatePlanInvariants` → `hard_day_conflict` | lehnt fordernde Einheit neben externer Last oder geplanter fordernder Einheit ab | bleibt; externe Last nur noch Renntag. **Wichtig:** ein historischer Plan, der wegen Sporttagen anders gebaut wurde, besteht die Prüfung weiterhin (Prüfung wird nur lockerer, nie strenger) | E-4 | Abstand harter Läufe | keines (nur Lockerung der Fremdsport-Bedingung) | B/C |
| E-12 | `revision.ts:55–61` `basisFingerprint`, Feld `other` | Nicht-Lauf-Aktivitäten im Datenbasis-Fingerprint | **bleibt**: dient nur der Veraltungserkennung (`stale_basis`), nicht der Planung | SQL `expected_basis` | Nebenläufigkeit | Entfernen würde alle offenen Vorschauen als `stale_basis` abweisen | D/C |
| E-13 | `explain.ts:3–4`, `18`, `26`, `76`, `87`, `113–158` | D15-Erklärungen: `additional_load_day`, `next_to_additional_load`, `runDaysWithAdditionalLoad`, `calendar_conflict` | Zusatzlast-Regeln entfernen; `next_to_race` und `calendar_conflict` (nur noch planned/Renntag) bleiben | E-1, UI `PekiPlanExplanation.tsx` | Transparenz | keines | A / B |
| E-14 | `config.ts:107` Reason-Codes | `SAME_OR_ADJACENT_HARD_DAY`, `MATCH_RECOVERY_UNCONFIRMED` | beide bleiben im Katalog (historische Dokumente müssen validieren); `MATCH_RECOVERY_UNCONFIRMED` wird nur nicht mehr erzeugt | `planDocument.ts`, Anzeige | – | **hoch**, falls entfernt: alte Dokumente würden ungültig | D |
| E-15 | `planDocument.ts:146–147` | Profilprüfung der drei Tageslisten | bleibt (lesend, optional) | SQL `216` | – | Entfernen der Prüfung unkritisch; Entfernen der Felder würde alte Dokumente brechen | D |
| E-16 | `server.ts:90`, `101`, `119` `sanitizeProfile` | übernimmt `footballDays`, `footballMatchDays`, `otherSportDays`, `otherSportLabel` | **neue** Pläne: Felder werden bei `create` verworfen (leere Liste); bestehende Pläne: unverändert, Profil ist in Revisionen unveränderlich | Client-Payload, CAS | gering | ältere Frontends senden die Felder weiter → werden still verworfen, kein Fehler (§6.4) | A (Übernahme) / D (Lesen) |
| E-17 | `server.ts:168–172` erlaubte Felder | kein `events`-Feld; Anfrage damit → 400 | unverändert | – | verhindert Client-Kalender | – | C |
| E-18 | `safety.ts:19` `lastRelevantActivityAt` | jede Aktivität macht älteren Check-in ungültig (AD-07) | unverändert | – | allgemeine Sicherheit | – | C |
| E-19 | `safety.ts:31ff` `evaluateSafety` | Zustand aus Check-in | unverändert | – | **hoch** | – | C |
| E-20 | `runningFoundations.ts:17`, `188` | Kommentar Ebene B; A3-Invariante «Lauftag ohne Zusatzlast» | Kommentar anpassen; Invariante wird trivial erfüllt | – | – | – | A (Text) |

### 2.2 Legacy-Engine und Legacy-Adaption (produktiv, Scientific-Modus ist `off`)

| # | Datei / Stelle | Heutige Funktion | Spätere Änderung | Abhängigkeiten | Sicherheitsrelevanz | Kompatibilitätsrisiko | Kl. |
|---|---|---|---|---|---|---|---|
| L-1 | `pekiEngine.ts:24–37` Typ `PekiProfile` | optionale Felder `footballDays`, `footballMatchDays`, `otherSportDays`, `otherSportLabel` | **bleiben im Typ** (Lesekompatibilität), als «historisch, nicht planungswirksam» kommentiert | alle Profile | – | Entfernen bricht gespeicherte Pläne und SQL | D |
| L-2 | `pekiEngine.ts:130–133` Progressionsabschlag | je Sporttag −5 %, max. −18 % auf den Progressionsfaktor | entfällt (S-2) | Golden-Matrix | **mittel**: konservativer Abschlag fällt weg | Pläne mit Sporttagen werden bei Neuerstellung umfangreicher | A |
| L-3 | `pekiEngine.ts:243`, `261–269` Validierung | gültige Sporttage; Label ≤ 80; «mindestens zwei Trainingstage frei von Fussball» | Prüfungen entfallen für neue Eingaben | Formular | – | **Formularfalle**: würde das Formular ein altes Profil mit verdeckten Sporttagen erneut senden, entstünde ein unsichtbarer Pflichtfehler → Felder bei neuer Erstellung leeren (§6.3) | A |
| L-4 | `pekiEngine.ts:283` Warnung | «Football and other demanding sports count as additional workload» | entfällt | `pekiDisplay.ts:107`, `pekiCopy.ts:78` | – | alte gespeicherte Warnungen weiter übersetzbar → Übersetzung behalten (D) | A / D |
| L-5 | `pekiEngine.ts:386–389` Übernahme ins Profil | speichert die Felder | neue Pläne: leere Listen | L-3 | – | – | A |
| L-6 | `pekiAdaptation.ts:235–242` `lastFootball`, `footballCloseToHard`, `recoverySignal` | aufgezeichnete Fussball/Soccer/Futsal-Aktivität ≤ 48 h vor nächster Qualität/Long Run → Erholungssignal; **sperrt alle Progressionen** (`285`, `318`, `355`, `387`, `412`) | entfällt (S-3) | `analysis`, Edge `peki-adaptive` | **hoch**: einziges Signal aus Nicht-Lauf-Aktivität; wird **nicht** durch ein Laufsignal ersetzt | Regelversion 6.10.9.2 → neue Regelversion nötig | A |
| L-7 | `pekiAdaptation.ts:271–278` Vorschlag `account_for_sport` | Easy statt hart nach Fussball | wird nicht mehr erzeugt | L-6 | wie L-6 | gespeicherte Vorschläge/angewendete Änderungen mit `account_for_sport` müssen anzeigbar bleiben (`planChanges.ts:18`) | A / D |
| L-8 | `pekiAdaptation.ts:42`, `469` Aktionstyp und Apply-Prüfung | `account_for_sport` als gültige Aktion | Typ und Apply-Prüfung bleiben für historische Einträge | Edge `peki-adaptive` | – | Entfernen bricht Anzeige/Undo historischer Einträge | D |
| L-9 | `pekiAdaptation.ts:226–242` Schmerz, wiederholt hohe RPE, `very_tired` | Erholungssignal | unverändert | – | **hoch** | – | C |
| L-10 | `pekiAnalysis.ts:130–137`, `263`, `271` | zählt Nicht-Lauf-Sessions; Hinweis «nicht in Laufbelastung umgerechnet» | Zählung aus der Coach-Peki-Analyse entfernen | Analyse-Ausgabe | keine (wird nicht geplant) | Feld `additionalSportSessionCount` in gespeicherten Analysen → optional lesen | A / D |
| L-11 | `pekiAnalysis.ts:195–207` Evidenz `football-load` | Evidenz-Eintrag bei Sporttagen | entfällt | `pekiKnowledge.ts` | – | – | A |
| L-12 | `pekiPace.ts:25`, `146–219` `otherSportSessions14d`, Warnung | zählt Fremdsport, Warnung «not converted» | Zählung und Warnung entfernen; Pace bleibt laufbasiert | `PekiTrainingPaces.tsx:32` | keine | Feld optional lesen | A |
| L-13 | `pekiKnowledge.ts:33` Thema `football`, Quellen `football-concurrent-*` | Suchwörter und Belege für Fussball + Lauf | aus Coach-Peki-Erklärungen entfernen; Quellen im Repository behalten (Backlog-Grundlage) | `knowledgeContent.ts`, `PekiMethodology.tsx` | – | – | A |
| L-14 | `pekiAnalysis`/`pekiAdaptation` Laufauswahl `selectPekiRuns` | nur Läufe zählen als Evidenz | unverändert | – | Nicht-Lauf zählt nie als Lauf | – | B |

### 2.3 Datenmodell, Server, Datenbank

| # | Stelle | Heutige Funktion | Spätere Änderung | Risiko | Kl. |
|---|---|---|---|---|---|
| S-a | `supabase/migrations/20261220184835_…sql:216` | prüft die vier Tageslisten auf gültige Wochentage | **keine Migration**; Prüfung bleibt (optionale Felder) | – | D |
| S-b | Edge `peki-scientific` | nutzt `sanitizeProfile` (E-16) | Neuverteilung erst mit dem Bereinigungs-PR (separate Freigabe) | Deployment-Gate | A/D |
| S-c | Edge `peki-adaptive` | nutzt `previewPekiAdaptations` (L-6) | Neuverteilung erst mit dem Bereinigungs-PR (separate Freigabe) | Deployment-Gate | A |
| S-d | Aktivitäten, EXP, Garmin, Strava, Health, Import | erfassen alle Sportarten | **unverändert** | – | nicht betroffen |

### 2.4 Direkte API-Pfade

- `adaptScientificPlan(input.events)`: Der Server übergibt heute keine Events und lehnt ein Feld `events` ab (E-17).
  Der Parameter wird im Bereinigungs-PR entfernt oder ignoriert. Tests, die ihn direkt aufrufen, werden umgestellt.
- Ein Client-Kalender wird nicht eingeführt.

---

## 3. UI-Oberflächen (nur Analyse, keine Umsetzung)

| # | Oberfläche | Datei / Stelle | Heute | Später | Folgeprüfung |
|---|---|---|---|---|---|
| U-1 | Onboarding / Planformular, Abschnitt «Weitere Belastungen» | `PekiExtraLoads.tsx:24–41` (`PekiExtraLoadFields`), eingebunden `PekiPage.tsx:454` | eingeklappter optionaler Abschnitt: Fussballtrainingstage, Fussballspiele (nur Scientific), andere Sportart + Name + Tage | Abschnitt vollständig entfernen, **kein** deaktiviertes Feld, kein «Coming soon» | Schritt 2 enthält danach nur Lauftage, langer-Lauf-Tag, Erholung, Einschränkung: kein leerer Block, Schrittanzahl unverändert |
| U-2 | Rückfrage D19-C «Stimmen deine weiteren Belastungen noch?» | `PekiExtraLoads.tsx:54–67` (`PekiExtraLoadCheck`), `PekiPage.tsx:202`, `402`, `471–472` | Pflichtbestätigung vor dem Speichern, wenn das Profil Zusatzlasten hat | entfernen; `extraAck`-Gate entfällt | **Speicher-Gate prüfen**: ohne Entfernen des Gates blockiert ein historisches Profil das Speichern |
| U-3 | Upgrade-Vorschau | `PekiPlanUpgradeCard.tsx:13–14`, `58–60`, `112`, `155–156`, `PekiPage.tsx:607–608` | dieselbe Rückfrage vor dem Upgrade | entfernen; `needsExtraAnswer` entfällt | Upgrade-Bestätigung darf nicht mehr auf eine unsichtbare Antwort warten |
| U-4 | Planerklärung | `PekiPlanExplanation.tsx:20`, `51`, `63`, `82–87` | «Kalender- und Sicherheitsregeln dieser Woche», blockierte Tage mit Quelle, «Lauftage mit Zusatzlast erhalten keinen Lauf», Zusatzlast-Zusammenfassung | Zusatzlast-Zeilen entfernen; Renntagsregel und Abstand zwischen harten Läufen bleiben | Abschnitt nur rendern, wenn noch Regeln vorhanden sind (kein leerer Titel) |
| U-5 | Methodik | `PekiMethodology.tsx:25` | Thema «Football and running» | entfernen | Navigationsliste ohne Lücke |
| U-6 | Anpassungsverlauf / Änderungen | `planChanges.ts:18` | «Account for recent football» | Label **für historische Einträge behalten** (D), keine neuen Einträge | – |
| U-7 | Reason-Anzeige | `scientificDisplay.ts:60`, `66` | «Reason adjacent hard day», «Reason match recovery» | `adjacent hard day` bleibt (Lauf/Renntag); `match recovery` nur für historische Revisionen (D) | Text «adjacent hard day» auf Lauf/Rennen umformulieren |
| U-8 | Trainingspaces | `PekiTrainingPaces.tsx:32` | Warnung «Other sport load is not converted to running load» | entfernen | – |
| U-9 | Legacy-Warnungen | `pekiDisplay.ts:107`, `pekiCopy.ts:76`, `78` | «Dein langer Lauf liegt neben einem Fussball- oder anderen Sporttag», «Fussball und andere intensive Sportarten …» | nicht mehr erzeugen; Übersetzung für gespeicherte Pläne behalten (D) | – |
| U-10 | Formulartexte | `pekiCopy.ts:10`, `28` (`scheduleIntro`, `sports`) | «Andere Sportarten zählen als Belastung …», «Fussball / intensive andere Sporttage» | `scheduleIntro` laufbezogen neu formulieren; `sports` entfernen | DE/EN gleich |
| U-11 | Legacy-Adaptionstexte | `pekiCopy.ts:122`; Katalog EN `1013`, `1062`, `1068`, `1085` | Fussball-Begründung und -Datenbasis | für historische Vorschläge behalten (D) | – |
| U-12 | Hilfe / Wissensbibliothek | `knowledgeContent.ts:54–55`, `67`, `91–97`, `113`, `469–470` | Fussball als Eingabe, Peak-Faktor, Begründungsreihenfolge, eigener Absatz, FAQ | Coach-Peki-Abschnitte laufbezogen; Fussball-Absatz und FAQ-Nennung entfernen | Quellenliste konsistent; `tests/i18n.test.mjs` |
| U-13 | Übersetzungskataloge | `catalog.en.ts` / `catalog.de-CH.ts` (je 19 Treffer, u. a. `789`, `822–823`, `872`, `902`, `939`, `973`, `983`, `1847`, `2002–2008`) | Feldlabels, Hinweise, Analysezeilen | aktive Schlüssel entfernen; historische Anzeige-Schlüssel (U-6, U-7, U-9, U-11) behalten | Katalog-Vollständigkeitstest |
| U-14 | Dashboard, Planübersicht, Kalender | `PekiPage.tsx`, CP-Übersicht | **keine** separaten Fussball-Einträge oder Icons im Plan (Zusatzlasten werden nur erklärt, nicht als Kalendereintrag dargestellt) | – (nur Erklärung U-4) | E2E: kein Fussball-Text sichtbar |
| U-15 | Fehlermeldungen | Legacy-Validierung L-3 | «Keep at least two training days clear of football …» | nicht mehr erreichbar; Übersetzung kann entfallen | – |
| U-16 | Undo-Dialog | `PekiPlanUpgradeCard.tsx` (Undo-Zweig) | keine Fussball-Prüfung im Undo | – | – |

**Leere Bereiche und Validierungen:**
- Nach U-1 und U-2 bleibt Schritt 2 sinnvoll gefüllt.
- Ohne U-2 und U-3 bliebe ein unsichtbares Pflicht-Gate bestehen. Beide müssen deshalb **im selben PR** fallen.
- L-3 darf für neue Eingaben nicht mehr greifen. Sonst kann ein historisches Profil mit Sporttagen auf allen Lauftagen
  einen Fehler auslösen, den der Nutzer nicht beheben kann.

---

## 4. Sicherheitsmechanismen

### 4.1 Bleiben vollständig (§6 des Auftrags)

| Mechanismus | Stelle | Klasse |
|---|---|---|
| Schmerzen/Beschwerden, Warnzeichen, medizinischer Stopp | `safety.ts:31ff`, `pekiAdaptation.ts:231–233` | C |
| Müdigkeit, Erholung, Bereitschaft, Ermüdungsvorsicht | `safety.ts`, `planner.ts:342` | C |
| Zustände `normal`/`reduced`/`hold`/`stop` | `safety.ts`, `adapt.ts:71–84`, `planner.ts:252–253` | C |
| Frische des Check-ins über jede Aktivität (AD-07) | `safety.ts:19` | C |
| Laufbelastungssignale (Feedback, Spike, Wochenbudget) | `adapt.ts:97–109` | C |
| Erholung zwischen harten Läufen (geplante fordernde Einheiten ±1 Tag) | `calendar.ts:30–37` Zweig `planned`, `revision.ts:302` | B/C |
| Entlastung, Taper, Renndatum, Renntagsschutz (Renntag ±1) | `calendar.ts:17–23` Renntag, `planner.ts:313` | B/C |
| Schutz vor Belastungserhöhung (B-2), Serverprüfung, sicheres Undo | B-2-Spezifikation | C |
| Schutz abgeschlossener/verknüpfter Einheiten | `revision.ts:262–282`, R-0 | C |
| Nicht-Lauf zählt nie als Lauf oder Evidenz | `selectPekiRuns`, `observedRuns` | B |

### 4.2 Lastsignale aus Nicht-Lauf-Aktivitäten

| Signal | Stelle | Wirkung heute | Nach Running Only |
|---|---|---|---|
| Scientific-Lastsignale | `adapt.ts:97–109` | – | keine Nicht-Lauf-Komponente vorhanden |
| Legacy «Fussball ≤ 48 h» (S-3) | `pekiAdaptation.ts:235–242` | Erholungssignal, sperrt Progressionen, Vorschlag Easy | **entfällt, nicht ersetzt** |
| Scientific Kalender «Sporttag ±1» (S-1) | `calendar.ts`, `adapt.ts` Schritt 2, `planner.ts` | keine fordernde Einheit neben Sporttag | **entfällt, nicht ersetzt** |
| Legacy Progressionsabschlag (S-2) | `pekiEngine.ts:130–133` | bis −18 % Progression | **entfällt, nicht ersetzt** |

### 4.3 Ehrliche Einordnung

- S-1 bis S-3 sind **sportartspezifische Schutzmechanismen**. Ihr Wegfall ist eine bewusste Scope-Entscheidung des PO
  und **keine** gleichwertige Lösung.
- Was bleibt, ist der **allgemeine** Schutz: Wer nach anderer Belastung müde ist oder Beschwerden hat, meldet das im
  Check-in → `reduced`/`hold`/Ermüdungsvorsicht. AD-07 erzwingt nach jeder neuen Aktivität einen aktuellen Check-in.
- **Restrisiko (benannt):** Ein Nutzer mit regelmässigem Fussball, der sich frisch meldet, kann eine fordernde
  Laufeinheit am Tag nach einem Spiel erhalten. Coach Peki erkennt das nicht mehr. Die UI darf deshalb weder
  Kalenderprüfung noch Konfliktfreiheit mit anderen Sportarten behaupten.
- **Entscheidungspunkt E-RO2 (§11):** Soll die UI einen neutralen, nicht sportartspezifischen Hinweis zeigen,
  z. B. «Coach Peki plant nur deine Läufe. Andere Belastungen berücksichtigt Coach Peki nur über deinen Check-in.»?
  Das wäre Text, keine Funktion, und kein deaktiviertes Feld. Empfehlung: ja, einmalig in der Planerklärung.

---

## 5. Engine-, Server- und Datenpfade (Zusammenfassung)

| Pfad | Multisport heute | Nach Running Only |
|---|---|---|
| Erstellung (Legacy) | Validierung, Abschlag, Warnung, Speicherung | nur Laufeingaben; Felder leer |
| Erstellung (Scientific) | Sporttage ohne Lauf, Abstand, Erklärung | nur Laufeingaben; Abstand nur zwischen harten Läufen und zum Rennen |
| Revision (Scientific) | Kalenderreduktion wegen Sporttag | nur wegen Renntag |
| Upgrade | `withoutAdditionalLoads` für Konflikt kept/new; D19-C-Rückfrage | ohne beides |
| Undo | keine Multisport-Prüfung | unverändert (B-2 R-3 ohne Fremdkalender, §7) |
| Server | übernimmt Felder in `sanitizeProfile` | verwirft sie bei `create`; Lesen bleibt |
| Datenbasis / Fingerprint | `other` im Fingerprint | bleibt (nur Veraltung) |
| Aktivitätsfilter | Nicht-Lauf zählt nicht als Lauf | unverändert |
| Datenmodell / SQL | optionale Felder geprüft | unverändert, keine Migration |
| Legacy-Adaption | Fussball-Signal | entfällt; neue Regelversion |

---

## 6. Bestehende Profile und Pläne

### 6.1 Grundsätze

- Keine Löschung, keine destruktive Migration, keine automatische Neuberechnung, keine automatische Änderung von
  Einheiten.
- Profile bleiben lesbar. Die Felder bleiben im Typ, in `planDocument.ts` und in der SQL-Prüfung optional gültig.
- Historische Felder sind **nicht mehr planungswirksam** und erzeugen **keinen** Validierungsfehler.

### 6.2 Pläne mit fussballbedingten Anpassungen

| Fall | Behandlung |
|---|---|
| Gespeicherter Plan, Lauftage an Sporttagen ausgelassen | bleibt unverändert. Der Plan ist gültig, weil die Running-only-Prüfung nur lockerer wird (E-11) |
| Gespeicherte Revision mit `SAME_OR_ADJACENT_HARD_DAY` + `MATCH_RECOVERY_UNCONFIRMED` | bleibt; Reason-Codes bleiben im Katalog (E-14); Anzeige über U-7 |
| Angewendete Legacy-Anpassung `account_for_sport` | bleibt im Verlauf; Label U-6; Undo nach den bestehenden Regeln, ohne neue Fussballprüfung |
| Undo einer fussballbedingten Reduktion | **neu bewertet nach B-2 R-0 bis R-6**: Zustand, Ermüdungsvorsicht, Lastsignal, Renntag, Probelauf, geschützter Tag. Der Fussball-Grund wird nicht neu geprüft. Das Undo ist also nur zulässig, wenn die allgemeine Sicherheitslage es erlaubt. Es gibt keine automatische Rücknahme |
| Explizite Neuerstellung | Formular ohne Multisport; die alten Werte werden **nicht** in den neuen Plan übernommen (leere Listen). Der alte Plan bleibt im Verlauf |
| Upgrade Legacy → 2.x | Profil wird ohne Zusatzlasten übernommen. Die Upgrade-Vorschau zeigt Unterschiede wie heute; der Nutzer bestätigt. Keine D19-C-Rückfrage mehr |
| Revision eines bestehenden 2.x-Plans | Profil unveränderlich (`profile_changed`); alte Felder stehen weiter im Profil, werden aber nicht mehr gelesen. Folge: Eine neue Revision schlägt keine Kalenderreduktion wegen eines Sporttags mehr vor |

### 6.3 Formular und historische Profile

- Das Formular wird aus dem gespeicherten Profil vorbefüllt. Beim Absenden einer **neuen** Erstellung müssen die drei
  Listen und `otherSportLabel` leer bzw. weggelassen werden. Sonst greifen L-3, das Speicher-Gate U-2 und der
  Server-Pfad E-16 mit verdeckten Werten.
- Die gespeicherten Werte im alten Plan bleiben unverändert.

### 6.4 Ältere Frontends und API-Payloads

| Payload | Verhalten nach dem Bereinigungs-PR |
|---|---|
| Alter Client sendet `footballDays` usw. bei `create` | Server verwirft sie still (E-16); kein 400, keine Wirkung |
| Alter Client sendet `events` | wie heute 400 `invalid_request` |
| Alter Client erwartet D19-C-Rückfrage | betrifft nur die Anzeige; Server verlangt keine Bestätigung |
| Legacy-Adaption (alter Client) zeigt `account_for_sport` | historische Vorschläge werden weiter angezeigt; neue entstehen nicht |
| `otherSportSessions14d` / `additionalSportSessionCount` fehlt in neuer Antwort | Client muss das Feld optional behandeln (heute nirgends angezeigt, grep-geprüft) |

### 6.5 Nicht betroffen

Aktivitätserfassung, EXP, Level, Avatar, Aktivitätsverlauf, Garmin, Strava, Health, Screenshot-Import, andere
Sportarten als Aktivität, Fitnessstatistiken. Keine Änderung an EXP-Regeln, keine Löschung historischer Aktivitäten.

---

## 7. B-2 und E-K1

Die [B-2-Spezifikation](CP_SCIENTIFIC_9_5D8B4A1_B2_FINAL_SPEC.md) ist in Revision 3 angepasst (§5 dort). Kurz:

| Element | Vorher (Rev. 2) | Jetzt (Rev. 3, Running Only) |
|---|---|---|
| `B2Context.calendarHard(day)` | Profil-Wochentagslast ∪ Renntag ∪ aufgezeichnete Nicht-Lauf-Aktivität | **nur Renntag** (`eventDate`). Geplante harte Läufe prüft weiterhin `validatePlanInvariants` |
| K2(d) Kalenderauslöser | serverbekannter Kalenderkonflikt an `d±1` | nur Renntag an `d±1` |
| R-3 | «kein serverbekannter Kalenderkonflikt an d±1» | «kein Renntag an d±1 und kein geplanter fordernder Lauf an d±1» |
| Option A (externe Ereignisse) | eigenes Paket vor Pilot, falls gewünscht | **entfällt** → Backlog |
| CLEAR/CONFLICT/UNKNOWN für externe Ereignisse, Vollständigkeit, autoritative Fremdquelle, Multisport-Undo-Konflikt | gefordert bzw. diskutiert | entfernt |
| Unverändert | – | interner Laufkalender, Renndatum, geschützte Phasen, Renntagsschutz, allgemeine Sicherheit, Laufbelastungssignale, vollständige Undo-Neubewertung, K0–K5, Wachstumsschutz |

**E-K1 ist eine ausdrückliche PO-Scope-Entscheidung** (Running Only), keine technische Lösung des Fremdkalenders.

**Ist P1-5 vollständig geschlossen?** Ja, unter dem neuen Scope:
- Alle verbleibenden Kalenderquellen sind serverseitig autoritativ: Renntag im Profil (CAS, unveränderlich in
  Revisionen) und geplante Läufe im Plan.
- Ein Client-Kalender existiert nicht (E-17).

**Verbleibende allgemeine Sicherheitsprobleme:**
1. **Konsistenzbedingung:** `adapt.ts` Schritt 2 und `B2Context.calendarHard` müssen dieselbe Quelle verwenden.
   Würde B-2 vor der Bereinigung umgesetzt, erzeugte `adapt.ts` für historische Profile mit Sporttagen weiter
   Kalenderreduktionen. K2(d) ohne Sporttag würde sie dann ablehnen. Eine **Sicherheitsreduktion** würde also vom
   Server verworfen, und das ist fail-closed in die falsche Richtung. → Reihenfolge A (§10).
2. Das benannte Restrisiko aus §4.3 (keine Erkennung fremder Belastung ohne Check-in): durch den Scope akzeptiert,
   kein technischer Blocker.
3. Keine weiteren P1-Blocker gefunden.

---

## 8. Backlog

Eintrag in [TECHNICAL_BACKLOG.md](../TECHNICAL_BACKLOG.md): **«Multisport-aware Coach Peki & External Calendar
Integration»** (Nice-to-have, nach dem Scientific-Release, Status Deferred / Out of Scope, keine Aktivierung). Er ist
mit SW-27, SW-28 und MED-18 verknüpft, die bisher als «ruhend, Multisport-Modul» geführt sind
([8b.1 §4](CP_SCIENTIFIC_9_5D8B1_FOUNDATIONS.md), [8b.2a](CP_SCIENTIFIC_9_5D8B2A_VALIDATION.md)).

---

## 9. Testmatrix (geplant, nicht implementiert)

### 9.1 Zu entfernen oder umzustellen (nur vollständig multisportabhängig)

| Datei | Treffer | Behandlung |
|---|---|---|
| `tests/pekiRunningFirst.test.mjs` | 32 | Zusatzlast-Adapter, D15-Zusatzlastregeln, D19-C: entfernen; «missing = empty»-Fälle → Kompatibilitätstests (RO-C1/C2) |
| `tests/e2e/peki-running-first.e2e.mjs` | 11 | Formularabschnitt/Rückfrage: entfernen; durch RO-U1–U3 ersetzen |
| `tests/support/runningCoreMatrix.mjs` + `tests/fixtures/peki-running-core-matrix.golden.json` | 10 / 36 | Varianten `fb-*`, `other-wed`, `match-*` werden Gleichheitsfälle: Plan mit Feldern = Plan ohne Felder (RO-E1); Golden-Datei neu erzeugen und Abweichungen einzeln begründen |
| `tests/pekiLongitudinal.test.mjs` | 15 | Fussball-Szenarien → Gleichheitsfälle |
| `tests/pekiScientific.test.mjs`, `…Matrix`, `…Trace` | 9 / 6 / 6 | A-T19/A-T21 (Kalenderkonflikt Sporttag): auf Renntag umstellen |
| `tests/pekiAdaptation.test.mjs` | 5 | `account_for_sport` erzeugen: entfernen; Anzeige historischer Einträge: behalten |
| `tests/pekiEngine.test.mjs` | 7 | Validierung «zwei freie Tage», Abschlag: entfernen; Lesen alter Profile: behalten |
| `tests/pekiPace.test.mjs`, `pekiAnalysis.test.mjs` | 3 / 2 | Fremdsportzählung: entfernen |
| `tests/fixtures/peki-scientific-sql-fixtures.mjs` | 8 | **behalten**: SQL prüft weiterhin die optionalen Felder (D) |
| übrige (je 1–3 Treffer, meist Fixture-Profile mit leeren Listen) | – | unverändert, solange sie nur leere Listen setzen |

### 9.2 Neue Running-only-Abnahmekriterien

| ID | Ebene | Kriterium | Status |
|---|---|---|---|
| RO-E1 | Engine | gleicher Plan (Scientific und Legacy) mit und ohne historische `footballDays`/`footballMatchDays`/`otherSportDays`, 4 Distanzen | geplant |
| RO-E2 | Engine | `adaptScientificPlan` mit externen Events oder Sporttagen liefert dieselben Vorschläge wie ohne | geplant |
| RO-E3 | Engine | Nicht-Lauf-Aktivitäten zählen nicht als Lauf, nicht als Evidenz, nicht als Lastsignal | geplant |
| RO-E4 | Engine | Legacy-Adaption: aufgezeichnetes Fussballspiel ≤ 48 h erzeugt kein `account_for_sport` und kein Erholungssignal; Schmerz/RPE/`very_tired` weiterhin | geplant |
| RO-E5 | Engine | Müdigkeit und Schmerzen wirken unverändert (`reduced`, `hold`, `stop`, Ermüdungsvorsicht) | geplant |
| RO-E6 | Engine | Renntag ±1 weiterhin ohne fordernde Einheit; Abstand zwischen geplanten harten Läufen weiterhin | geplant |
| RO-E7 | Engine | keine Progression in Entlastung und Taper (B-2-Matrix bleibt) | geplant |
| RO-E8 | Engine | AD-07: neue Nicht-Lauf-Aktivität macht älteren Check-in ungültig (bleibt) | geplant |
| RO-S1 | Server | `create` mit Multisport-Feldern → 200, gespeichertes Profil mit leeren Listen | geplant |
| RO-S2 | Server | Revision/Undo eines 2.x-Plans mit historischen Feldern → kein Fehler, keine Kalenderreduktion wegen Sporttag | geplant |
| RO-S3 | Server | `events` weiterhin 400 | geplant |
| RO-S4 | Server | neue Nicht-Lauf-Aktivität zwischen Vorschau und Commit weiterhin `stale_basis` | geplant |
| RO-U1 | UI | keine Fussball-/Multisport-Fragen oder -Einstellungen, kein deaktiviertes Feld, kein «Coming soon» (DE/EN) | geplant |
| RO-U2 | UI | keine externen Ereignisse oder Multisport-Hinweise in Plan, Erklärung, Upgrade, Undo, Pace, Methodik | geplant |
| RO-U3 | UI | Speichern und Upgrade mit historischem Profil ohne Rückfrage möglich; keine leeren Abschnitte; keine kaputte Pflichtvalidierung | geplant |
| RO-U4 | UI | DE/EN-Katalog konsistent; historische Anzeige-Schlüssel vorhanden | geplant |
| RO-C1 | Kompatibilität | historische Profile und Pläne mit Multisport-Feldern lesbar, Dokumentvalidierung besteht | geplant |
| RO-C2 | Kompatibilität | keine automatische Planänderung beim Laden; keine Datenlöschung | geplant |
| RO-C3 | Kompatibilität | historische Revisionen mit `MATCH_RECOVERY_UNCONFIRMED` und Legacy-`account_for_sport` anzeigbar | geplant |
| RO-C4 | Kompatibilität | EXP, Aktivitäten, Garmin, Import unverändert (bestehende Suiten grün) | geplant |

---

## 10. Reihenfolge

| | A: eigener Running-only-PR vor B-2 | B: Arbeitspaket im B-2-PR |
|---|---|---|
| Sicherheit | `adapt.ts` und B-2 sehen von Anfang an dieselbe Kalenderquelle; keine Ablehnung legitimer Reduktionen (§7 Punkt 1) | Konsistenz nur, wenn beide Teile gleichzeitig korrekt sind; ein Teil-Revert öffnet die Lücke |
| Review | zwei kleinere, getrennt prüfbare Diffs; B-2 bleibt «rein einschränkend» | ein grosser Diff, der Lockerungen (Wegfall S-1 bis S-3) und Verschärfungen (B-2) mischt |
| Rollback | getrennt möglich | nur gemeinsam |
| Golden-Matrix | Änderung einmal, begründet; B-2 vergleicht danach gegen eine Running-only-Base | zwei Ursachen für Abweichungen in derselben Matrix |
| Deployment | zwei Edge-Neuverteilungen (`peki-scientific`, `peki-adaptive`) | eine |
| Aufwand | etwas höher | etwas niedriger |

**Empfehlung: A.** Der Bereinigungs-PR enthält bewusste Lockerungen sportartspezifischer Schutzmechanismen. Diese
sollen nicht im B-2-PR versteckt werden, dessen Prüfversprechen «nur Verschärfungen» ist.

---

## 11. Entscheidungen

| ID | Frage | Empfehlung | Wer |
|---|---|---|---|
| **E-RO1** | Wegfall von S-1 bis S-3 ohne gleichwertigen Ersatz bestätigen (Restrisiko §4.3) | bestätigen (durch Scope-Entscheid gedeckt, hier nur ausdrücklich) | PO |
| **E-RO2** | neutraler Hinweis «nur Läufe; andere Belastung über Check-in» in der Planerklärung | ja, einmalig | PO |
| **E-RO3** | Versionsmarker: Legacy-Engine 1.1.0 und Adaption 6.10.9.2 erhalten im Bereinigungs-PR neue Versionen; Scientific 2.0.0 bleibt (Modus `off`, kein produktiver Plan), Regelstandsmarker `cp-ro-1` | so | PO |
| **E-RO4** | Reihenfolge A | A | PO |
| E-K1 (ersetzt) | Kalender: Running Only, nur Renntag und interner Laufkalender | PO-Scope-Entscheid | PO (entschieden) |

---

## 12. Minimaler Umsetzungsumfang (später, eigener PR) und GO/NO-GO

**Minimaler Umfang des Bereinigungs-PRs:**
1. `additionalLoad.ts` liefert keine Zusatzlast mehr. Folgen in `calendar.ts`, `planner.ts`, `adapt.ts` (inkl.
   `input.events`), `explain.ts` und `revision.ts:195`.
2. Legacy: `pekiEngine.ts` (Abschlag, Validierung, Warnung, Speicherung), `pekiAdaptation.ts` (S-3, neue
   Regelversion), `pekiAnalysis.ts`/`pekiPace.ts` (Zählung, Warnung, Evidenz).
3. `server.ts` `sanitizeProfile`: Felder bei `create` verwerfen.
4. UI: U-1 bis U-5, U-8, U-10, U-12, U-13 entfernen bzw. umformulieren; historische Anzeige-Schlüssel behalten.
5. Tests nach §9.1 und §9.2; Golden-Matrix neu erzeugen und Abweichungen begründen.
6. Keine Migration, keine Datenänderung, keine Typ-Entfernung, keine Reason-Code-Entfernung.

**GO/NO-GO:**

| Gegenstand | Entscheid |
|---|---|
| Scope-Entscheid Running Only dokumentiert | **GO** |
| B-2-Spezifikation Rev. 3 | **GO** (Implementierungsbeginn nach E-4, E-U1, E-3a und nach dem Bereinigungs-PR) |
| Bereinigungs-PR (Running Only) | **GO** für den späteren Implementierungsbeginn nach E-RO1 bis E-RO4 |
| Implementierung in diesem Schritt, Merge, Deployment, Pilot | **NO-GO** |
| Multisport-Modul | **NO-GO** (Backlog, Deferred) |
