# Phase 9.5a – UI/UX-Bestandsaufnahme vor Phase 10

Stand: `main` @ `f6178f2` (Produktion, 15.12.2026). Reine Bestandsaufnahme: keine Code-, Daten-, EXP-, Garmin-,
OCR-, PEKI- oder Secret-Änderungen. Phase 10 (Avatar & Character Engine), Challenges/Achievements,
Community/Feed/Leaderboard, Shop/Währung sowie native Apps und Health-Integrationen bleiben zurückgestellt und
werden hier nur als «bewusst zurückgestellt» geführt.

## 1. Grundlagen und Vorgehen

| Quelle | Inhalt |
|---|---|
| Stitch-Referenz `docs/design/coach-peki-stitch/` | Designsystem `cp_coach_peki_design_system.md`, 13 Screens, Übersichtsbild «A2.5 Mix kompakt spielerisch» |
| PO-Aufträge 8.2, 8.4a, 8.4b, 8.4c, 8.4d, 8.5, 9.4a, 9.4b | verbindliche UI-Anforderungen (unten mit **PO 8.x/9.x** gekennzeichnet) |
| Roadmap 9.4a (PROJECT_STATUS) | geplantes «9.4d CP-Redesign», das wegen der Garmin-Arbeiten nicht umgesetzt wurde |
| `docs/design/CP_FEATURE_PARITY.md` §§ 1–20 | umgesetzte Funktionen und dokumentierte offene Punkte |
| Produktionscode `src/` | Seiten, Komponenten, CSS, Übersetzungskataloge |
| Mobile Screenshots 390 px | `tests/tools/cp-screenshots.mjs` (Modi `all`, `cp`, `capture`) mit Supabase-Testdouble und synthetischen Daten; nicht im Repository |

**Kennzeichnung Herkunft:** **PO x.y** = Anforderung des Product Owners aus dem genannten Auftrag;
**DS** = Stitch-Designsystem/-Screen (vom PO in 8.2 als visuelle Referenz verbindlich gemacht);
**V** = eigener Verbesserungsvorschlag aus diesem Audit (nicht vom PO verlangt).

**Status:** ✅ vollständig · 🟡 teilweise · 🔴 offen · ⏸ bewusst zurückgestellt.
**Priorität:** P1 = vor Phase 10 umsetzen (sichtbarer Fehler oder offene PO-Anforderung) · P2 = deutlicher
UX-Gewinn · P3 = Feinschliff.

**Grenzen der Screenshots:** Das Testdouble bildet nicht jede Server-Funktion ab (z. B. Fortschrittsstatistik,
Garmin-Statusfrische); Befunde, die nur dadurch entstehen könnten, sind als «im Testdouble beobachtet» markiert
und vor der Umsetzung gegen Produktion (read-only) zu bestätigen.

## 2. Querschnitt – Designsystem und Konsistenz

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| Q1 | Einheitliche Schriftgrössen nach Skala display/headline/title/body/label (DS, PO 8.4d «uneinheitliche Schriftgrössen») | keine Typografie-Tokens; CSS nutzt rund 40 verschiedene `font-size`-Werte (px, rem, clamp; u. a. 10, 11, 11.5, 12, 12.5, 13 … 40 px) | 🔴 | Skala des Designsystems nicht als Token umgesetzt | Tokens `--cp-text-*` (display-lg 32/40, headline 24/20, title 17/15, body 14/12, label 14/12/11, metric 28) einführen und schrittweise ersetzen | P1 | `src/styles/cp-tokens.css`, `src/styles/cp.css`, `src/style.css`, `src/features/*/*.css` |
| Q2 | Komponenten nur über Tokens, keine Rohwerte (DS, Kommentar in `cp-tokens.css`) | `src/style.css` (3’395 Zeilen, Alt-Design) enthält ~400 Hex-Farben, nur 12 Token-Verweise; Radien teils roh (10/9/5/999 px) | 🟡 | Alt-Stile bestimmen noch Einstellungen, Fortschritt, Teile von PEKI | Alt-Stile der genannten Seiten auf CP-Komponenten umstellen, danach ungenutzte Regeln aus `style.css` entfernen | P2 | `src/style.css` |
| Q3 | Einheitliche Buttons (DS: Primär pill, Sekundär, Text) | kein `CpButton`; parallel `primary-button` (21×), `secondary-button` (35×), `cp-cta` (5×), `cp-mini-button`, `text-link` | 🟡 | drei Generationen Buttons mit unterschiedlicher Höhe/Radius | gemeinsame Komponente `CpButton` (primary/secondary/ghost/danger, Grösse sm/md/lg) | P1 | `src/components/cp/ui.tsx`, alle Seiten |
| Q4 | Farbbedeutung: Mint = Fortschritt/EXP, Coral = aktiv/CTA, xp-gold für EXP (DS) | EXP auf Home/Aktivitäten Mint, auf der Kamera-Ergebnisseite Coral («Geschätzte EXP»); `--cp-xp-gold` nur in der Wissensbibliothek | 🟡 | EXP-Farbe wechselt je Seite | EXP überall gleich (Mint oder bewusst xp-gold – PO-Entscheid) | P2 | `src/features/camera/camera.css`, `cp.css` |
| Q5 | Zahlenformat DE (DS: `8,4 km`, `1.420 EXP`); «Zahlen- und Datumsformate entsprechend der Sprache vereinheitlichen» (PO 8.4b) | `de-CH`-Intl: `6.2 km`, `1'840 EXP` – konsistent, aber Schweizer Konvention statt DS-Beispiel | 🟡 | DS-Beispiel (Komma) ≠ de-CH (Punkt) | **PO-Entscheid** de-CH beibehalten (empfohlen, korrekt für die Schweiz) und DS-Dokument anpassen | P3 | `src/i18n/i18n.ts` |
| Q6 | Einheitliche Zeitformate (PO 8.4b «34 min / 1 h 05 min») | Listen und Home `34 min`; Aktivitätsdetail `00:34:00` (`formatDurationClock`) | 🟡 | zwei Formate für dieselbe Dauer | Detail auf `34 min` bzw. `1 h 05 min` (Sekunden nur, wenn erfasst, `41:18`) | P2 | `src/components/ActivityDetailSheet.tsx`, `src/i18n/i18n.ts` |
| Q7 | Keine englischen Texte in DE (PO 8.4d) | englisch trotz DE: «Cloud profile for …» (fest codiert, nicht übersetzt), Garmin-Sperrgründe «server safety status is stale; refresh it» u. a. (ohne Katalogeintrag); doppelter Schlüssel «Preview eligible activities» im DE-Katalog | 🔴 | sichtbare Übersetzungslücken | Texte in Katalog aufnehmen, Duplikat entfernen, Test «kein ungeprüftes `tSafe` für feste Strings» | P1 | `src/pages/SettingsPage.tsx:152`, `src/features/garmin/garminStatus.ts:55–57`, `src/i18n/catalog.de-CH.ts:385/718` |
| Q8 | Einheitliche Benennung (V) | «PEKI», «Coach Peki», «CP» gemischt in Texten («PEKI braucht …», «Was PEKI … braucht»); «Erfahrungssystem» (Menü) vs. «EXP-System» (FAQ) | 🟡 | uneinheitliche Produktbegriffe | Glossar: «Coach Peki» (Figur), «CP» (Bereich), «EXP-System»; «PEKI» nur intern | P2 | `src/i18n/catalog.*.ts`, `src/i18n/pekiCopy.ts` |
| Q9 | Eyebrows/Kicker sparsam, keine Slogans (PO 8.4c entfernte Slogans; PO 8.4d «weniger Text») | Alt-Kopfzeilen mit Slogans auf Einstellungen («DEIN BEREICH · Die kleinen Details. Ein paar Dinge, die CP zu deinem machen.») und Fortschritt («Sieh, wie weit du gekommen bist. Kontinuität ist deine Superkraft.») | 🔴 | gleiche Art Texte wie in 8.4c entfernt, hier übersehen | durch `CpSubHeader` ohne Slogan ersetzen | P2 | `src/pages/SettingsPage.tsx`, `src/pages/ProgressPage.tsx` |
| Q10 | Keine Inline-Stile (V, Wartbarkeit) | 43 `style={{…}}` (Konzeptseiten 14, Avatar 7, Fortschritt 5, Menü 4 …) | 🟡 | Abstände/Schriften ausserhalb des Systems | in Klassen überführen | P3 | genannte Seiten |
| Q11 | Bewegung 120/240 ms, `prefers-reduced-motion` (DS) | Tokens vorhanden; kein Gesamtcheck | 🟡 | nicht systematisch geprüft | in 9.5h prüfen (E2E mit `reducedMotion: reduce`) | P3 | `src/styles/*.css` |
| Q12 | Screenshot-Werkzeug als Abnahmebasis (V) | `cp-screenshots.mjs all` bricht am Ende ab (Selektor wartet auf unsichtbares Element) | 🟡 | Werkzeug veraltet seit 9.4a/b | Selektoren aktualisieren, Modus `audit` für alle Ansichten | P2 | `tests/tools/cp-screenshots.mjs` |

## 3. Header, Hamburger-Menü und Bottom-Navigation

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| N1 | 5 Einträge unten, CP exakt Mitte, Safe Areas (PO 8.4c) | umgesetzt, E2E-geprüft | ✅ | – | – | – | `src/app/navigation.ts`, `AppShell.tsx` |
| N2 | Hamburger oben rechts neben der Glocke, aktiver Zustand (PO 8.4c) | umgesetzt (`cp-menu-button`, `aria-current`) | ✅ | – | – | – | `AppShell.tsx` |
| N3 | Header mit Branding, Datum, Statussymbolen; keine falschen Statuswerte (PO 8.2, DS) | Logo «CP»; Datum nur Desktop; Serie als «–» und Glocke deaktiviert (Konzept) | 🟡 | mobil kein Datum und kein Seitentitel; zwei funktionslose Symbole belegen den Platz | mobil Seitentitel bzw. Datum zeigen; Serie/Glocke bis zur Umsetzung ausblenden statt grau (**PO-Entscheid**) | P2 | `AppShell.tsx`, `cp.css` |
| N4 | Label «Start» vs. «Home» (V) | Bottom-Nav «Start», Desktop «Home», PO-Texte nennen beides | 🟡 | uneinheitlich | einheitlich «Start» (DE) / «Home» (EN) | P3 | `src/i18n/catalog.de-CH.ts` |
| N5 | Menü: Profil, App-Sync, FAQ, Einstellungen (DS «Menü & Einstellungen») | vorhanden; Garmin-Zeile ohne Status | 🟡 | DS zeigt «Letzter Sync: Heute, 07:45» und Sync-Knopf | letzte erfolgreiche Synchronisierung und Status (aus vorhandenem `garminStatus`) anzeigen; Sync-Knopf nur, wenn sicher ohne Logikänderung | P2 | `src/pages/MenuPage.tsx` |
| N6 | Eindeutige Icons (PO 8.4b «keine wichtigen Aktionen hinter unklaren Icons») | «Benachrichtigungen» und «Alle Einstellungen» beide mit Zahnrad; «Sprache» ohne «& Einheiten» (DS) | 🟡 | doppeltes Symbol | Glocke für Benachrichtigungen | P3 | `MenuPage.tsx` |
| N7 | Feed/Ranking (DS-Konzept) | Konzeptseiten mit Skeletten | ⏸ | Phase «Community» zurückgestellt | unverändert lassen | – | `src/pages/ConceptPages.tsx` |

## 4. Home

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| H1 | Avatar eingebettet, dominant, Peki kleiner; EXP oben, Name/Level unten (PO 9.4a) | umgesetzt | ✅ | – | – | – | `src/pages/Dashboard.tsx` |
| H2 | Reihenfolge Avatar → letzter Lauf → nächstes Training → Woche (PO 9.4a) | umgesetzt, E2E | ✅ | – | – | – | `Dashboard.tsx` |
| H3 | Wochenziel nur «n/5» (PO 9.4a) | umgesetzt | ✅ | – | – | – | `Dashboard.tsx` |
| H4 | Kein erfundener Inhalt; Konzepte klar markiert (PO 8.2) | Tageschallenge als «Konzept»-Badge in der Wochenkarte | ✅ | – | ⏸ Challenges bleiben zurückgestellt | – | `Dashboard.tsx` |
| H5 | Fitness-RPG statt Statistik-Dashboard; wenig Text (PO 8.4a) | Wochenkarte enthält Punkte, 3 Kennzahlen, Balken, «Heute»-Zeile, «Noch 3 Tage bis zum Ziel», Challenge-Zeile | 🟡 | «Heute»-Zeile und Restzeile wiederholen Balken/Woche | «Heute»-Zeile in die Tagespunkte integrieren (heutiger Punkt mit EXP), Restzeile entfernen | P2 | `Dashboard.tsx`, `cp.css` |
| H6 | Nächstes Training übersichtlich (PO 8.4a) | CTA «Los geht's · 4.5 km» springt nur zu `/peki` | 🟡 | CTA führt nicht zur Einheit | direkt `/peki?view=plan` mit geöffneter Einheit | P2 | `Dashboard.tsx` |
| H7 | Level-Up-/Fortschrittsgefühl (V, RPG) | nur Balken | 🟡 | kein visueller Akzent bei Level-Nähe | dezente Markierung «fast Level 5» ohne neue Logik (Phase-10-neutral) | P3 | `Dashboard.tsx` |

## 5. Aktivitäten und Aktivitätsdetails

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| A1 | «Aktivität erfassen» + «Screenshot-Import» volle Breite (PO 9.4b) | umgesetzt | ✅ | – | – | – | `src/pages/ActivitiesPage.tsx` |
| A2 | Dropdown-Mehrfachfilter, Quelle, Zeitraum gleich breit (PO 9.4b) | umgesetzt | ✅ | Filter belegen mobil drei volle Zeilen über der Woche | Filter in eine Zeile «Filter (n)» einklappen, Woche zuerst (V) | P2 | `ActivityTypeFilter.tsx`, `ActivitiesPage.tsx` |
| A3 | Wochenstrahl, Tagesauswahl, Europe/Zurich (PO 9.4b) | umgesetzt, E2E | ✅ | – | – | – | `ActivityWeekStrip.tsx`, `activityDays.ts` |
| A4 | Icons je Aktivitätsart (PO 9.4b) | 14 Symbole | ✅ | – | – | – | `activityIcons.tsx` |
| A5 | Detail: Kacheln, Balken, nur echte Werte, Herkunft (PO 9.4b) | umgesetzt | ✅ | Dauer als `00:34:00` (siehe Q6); Hinweistext «Herzfrequenzzonen, Splits und Strecken sind nicht verfügbar» bei jeder Aktivität | Hinweis hinter Info-Symbol | P2 | `ActivityDetailSheet.tsx` |
| A6 | Pace-Verlauf, HF-Zonen, Splits (DS «Aktivitätsdetail») | bewusst nicht angezeigt (keine Daten) | ⏸ | Daten fehlen (Garmin-Summary, Health-Integration zurückgestellt) | unverändert, keine erfundenen Daten | – | – |
| A7 | Erfassen-Dialog: kompakte Kacheln, Icons (PO 8.4a) | Kacheln + zusätzlich Dropdown «Aktivitätstyp» mit demselben Inhalt; «Nose Counter» englisch; Datumsfeld nativ | 🟡 | doppelte Typwahl (Kachel + Select), Mischsprache | Select entfernen oder als Screenreader-Fallback verstecken; «Nasenzähler»; einheitliches Datumsfeld | P2 | `src/components/ActivityModal.tsx` |

## 6. CP – Übersicht, Trainingsplan, Analyse, Prognosen, Adaptiv

Die in der PO-Roadmap 9.4a als **«9.4d: CP-Redesign mit Tagesdetails in der Übersicht, kompaktem Wochenplan,
Pace-Kacheln, reduzierten Texten und adaptiven Einstellungen»** festgelegten Punkte sind nicht umgesetzt worden
(die Phasennummer 9.4d wurde für den Garmin-Rollout verwendet). Sie sind hier als **PO 9.4a-Roadmap** geführt.

### 6.1 CP-Übersicht

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| C1 | Wettkampf, Countdown, Zielzeit/-pace, Phase, Woche, Fortschritt (PO 8.4b/8.4d) | Rennkarte vorhanden | ✅ | – | – | – | `src/features/peki/PekiPage.tsx` |
| C2 | **Tagesdetails in der Übersicht** (PO 9.4a-Roadmap) | Wochenpunkte nur Anzeige, nicht antippbar; Liste darunter ohne Details | 🔴 | keine Tagesdetails | Tagespunkte als Tabs (wie Aktivitäten-Wochenstrahl), darunter die Einheit des Tages (Typ, Distanz, Pace/RPE, Status) | P1 | `PekiPage.tsx`, `ui.tsx` (`CpWeekDots`) |
| C3 | Nächste Einheit prominent, CTA (PO 8.4b) | vorhanden; CTA springt in die Woche | 🟡 | CTA öffnet nicht die Einheit | CTA öffnet Details der Einheit im Plan | P2 | `PekiPage.tsx` |
| C4 | Wochen-km/Einheiten als Kacheln, Kilometer pro Woche als Balken (DS «A2.5», «CP Trainingscoach») | «0/4 Einheiten», «0 km / 23.5 km» + Balken; kein Planverlauf | 🟡 | DS-Balkendiagramm «Kilometer pro Woche» über den Plan fehlt | Planumfang je Woche (geplant vs. erledigt, aktuelle Woche Coral) aus vorhandenen Plandaten | P2 | `PekiPage.tsx`, `peki.css` |
| C5 | Coach-Nachricht 1–2 Sätze; Anpassung vorher/nachher mit Rückgängig (DS) | Nachricht gekürzt; Vorher/Nachher nur im Adaptiv-Bereich | ✅ 9.5f | DS zeigt letzte Anpassung mit Undo direkt in der Übersicht | Kompaktkarte der letzten echten Anpassung mit Link auf Undo (Logik unverändert) | P3 | `PekiPage.tsx`, `PekiAdaptivePreview.tsx` |
| C6 | VO₂max-Kachel (DS) | nicht vorhanden | ⏸ | bewusst ausgeschlossen (kein validiertes Modell, Phase 8.2) | unverändert | – | – |

### 6.2 CP-Trainingsplan

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| P1 | Kompakte Tage, Distanz/Art/Pace/RPE/Status auf einen Blick (PO 8.4d) | einzeilige Titelzeile; darunter je Tag Knöpfe «Rückmeldung», «Details», «Als ausgefallen markieren» | 🟡 | jede geplante Einheit 3 Zeilen hoch, Knöpfe auch für zukünftige Tage | **kompakter Wochenplan (PO 9.4a-Roadmap):** Aktionen in ein Tages-Sheet verschieben, Zeile = Tag · Typ · Distanz · Pace/RPE · Status | P1 | `PekiPage.tsx`, `peki.css` |
| P2 | **Pace-Kacheln** (PO 9.4a-Roadmap) | Pace nur als Text («RPE 3–4») bzw. in der Analyse | 🔴 | keine Kacheln | Kachelreihe der vorhandenen Trainingsbereiche (locker/Schwelle/…) mit Pace oder RPE; ohne Paces klar «RPE-gesteuert» | P1 | `PekiTrainingPaces.tsx`, `PekiPage.tsx` |
| P3 | Plankennzahlen kompakt (PO 8.4d) | Karte Zielpace «Nicht festgelegt», Spitzenumfang, Planwochen | 🟡 | «Nicht festgelegt» als Kennzahl wirkt wie Fehler | leere Werte ausblenden, Kennzahlen als Chips | P3 | `PekiPage.tsx` |
| P4 | Ruhetage platzsparend (PO 8.4d) | einzeilig, gestrichelt | ✅ | – | – | – | `peki.css` |
| P5 | Texte und Pluralformen (PO 8.4d, V) | «0 frühere Planversion(en) gespeichert»; Renntag-Hinweis immer sichtbar; Plan-Formular teils mit Inline-Übersetzungen (`locale === "de" ? …`) | 🟡 | Klammerplural, Textlast | echte Pluralformen; Renntag-Hinweis nur in Rennwoche; Inline-Texte in Katalog | P3 | `PekiPage.tsx`, `pekiCopy.ts` |

### 6.3 CP-Analyse

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| AN1 | Kennzahlen und Diagramme vor Text (PO 8.4d) | 4 Kacheln + 8 Wochenbalken + Trendkacheln + 5 Rückmeldekacheln | ✅ 9.5f | ohne Daten 8 leere Balkenzeilen «– · 0×» und viele «0»-Kacheln | kompakter Leerzustand «Noch keine nutzbaren Läufe» + Checkliste, Balken erst ab 1 Lauf | P2 | `PekiTrainingAnalysis.tsx`, `peki.css` |
| AN2 | Trainingsbereiche übersichtlich (PO 8.4d) | «Individuelle Trainingspaces» Textkarte mit Checkliste | ✅ 9.5f | identisch mit P2 als Kacheln lösen | gemeinsame Pace-Kachelkomponente (siehe P2) | P2 | `PekiTrainingPaces.tsx` |
| AN3 | Fehlende Daten kompakt, Methodik aufklappbar (PO 8.4d) | erfüllt (Info-Symbole, Methodik-Link) | ✅ | Kachel «Längster Lauf · 6 Wochen» bricht zweizeilig | Label kürzen | P3 | `PekiTrainingAnalysis.tsx` |

### 6.4 CP-Prognosen

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| F1 | 4 Karten, Zeit prominent, Schätzung/Rennprognose/Ziel getrennt (PO 8.4b/8.4d) | umgesetzt | ✅ | – | – | – | `PekiRaceForecastPanel.tsx` |
| F2 | Fehlende Voraussetzungen nicht wiederholen (PO 8.4d) | gemeinsame Checkliste vorhanden, aber jede Karte zusätzlich «Ergebnis nötig · 2 offen» plus Einleitungs- und Legendentext | ✅ 9.5f | ohne Ergebnis 4× gleicher Status + 2 Erklärtexte | ohne Prognose: eine Statuszeile + Checkliste, Karten nur mit «–»; Legende hinter Info | P2 | `PekiRaceForecastPanel.tsx` |
| F3 | Grossbuchstaben-Labels (V) | «AKTUELLE SCHÄTZUNG», «RENNPROGNOSE» in Versalien | ✅ 9.5f | DS label-sm normal | Label-Stil des DS | P3 | `peki.css` |

### 6.5 CP-Adaptiveinstellungen

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| AD1 | Serverfreigabe/persönlich getrennt, Toggle (PO 8.4d) | umgesetzt (`CpSwitch`) | ✅ | – | – | – | `PekiAdaptivePreview.tsx` |
| AD2 | **Adaptive Einstellungen** verständlich (PO 9.4a-Roadmap) | Toggle bei Serverfreigabe «Aus» deaktiviert; drei Textzeilen erklären denselben Zustand | ✅ 9.5f | Redundanz («…sobald die Serverfreigabe aktiv ist», «…serverseitig ausgeschaltet») | ein Statusbanner mit Icon; Erklärung hinter Info | P2 | `PekiAdaptivePreview.tsx` |
| AD3 | Simulation, Historie, Undo (PO 8.4b) | vorhanden | ✅ | – | PEKI-Schalter bleiben unverändert | – | – |

## 7. Kamera und Aktivitätserfassung

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| K1 | Vollbild, 4 Übungskacheln, Hilfe-Sheet, Start/Stopp (PO 8.4c) | umgesetzt | ✅ | – | – | – | `src/features/camera/ExerciseCamera.tsx` |
| K2 | Ergebnis mit Zahlenkarten, EXP, Bestätigen (PO 8.4c/8.4d) | umgesetzt | ✅ | EXP Coral (Q4); Servertext unter dem EXP-Banner | Farbe vereinheitlichen; Text hinter Info | P3 | `ExerciseCamera.tsx`, `camera.css` |
| K3 | Pose in der Einrichtungsphase auswerten (PO 8.4c offen) | Analyse startet erst mit Aufnahme | ⏸ | betrifft Kameraschleife | bleibt bis Abnahme 6.23 zurückgestellt | – | – |
| K4 | Praxisabnahme 6.23 | **WAITING** | ⏸ | – | – | – | – |

## 8. Screenshot-Import

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| I1 | Schritte, Fortschritt, Vorschau, Korrektur, Ergebnis, Fehler (PO 8.4c) | umgesetzt | ✅ | – | – | – | `src/pages/ImportPage.tsx` |
| I2 | Garmin nicht als Zukunft darstellen (PO 8.4c) | «Verfügbar» + Link | ✅ | – | – | – | `ImportPage.tsx` |
| I3 | Wenig Text (PO 8.4d) | Karte «Verbundene Apps» mit Apple Health/Strava «Demnächst» und Erklärtext unter dem Upload | 🟡 | zurückgestellte Integrationen belegen Platz | auf eine Zeile «Weitere Apps: geplant» reduzieren | P3 | `ImportPage.tsx` |

## 9. Einstellungen und Garmin (inkl. Fortschritt)

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| S1 | CP-Design auf allen Seiten (PO 8.2, PO 8.4d «uneinheitliche Karten») | Einstellungen und Fortschritt nutzen noch Alt-Karten (`panel settings-card`), Alt-Kopf mit Slogan und grossem Installieren-Knopf | 🔴 | sichtbar anderer Stil als übrige App | Seiten auf `CpSubHeader`, `CpCard`, `CpStat`, Listenzeilen umstellen | P1 | `src/pages/SettingsPage.tsx`, `src/pages/ProgressPage.tsx` |
| S2 | Garmin übersichtlich, wenig Text (PO 8.4c/8.4d) | Garmin-Karte ~1’500 px hoch: 4 Einzelkarten, EXP-Sicherheitsstatus, Zeitraum, Sync, Vorschau, Lösch-Anleitung mit Secret-Namen, Historie | 🟡 | Textlast; technische Begriffe (Personal API, Supabase-Secrets) im Hauptfluss | Statuszeile (Verbindung · letzter Sync · EXP an/aus) + Sync-Knopf oben; Wartung/Löschen/Technik in aufklappbaren Bereich | P1 | `src/features/garmin/GarminSettingsCard.tsx`, `GarminHistoryAwards.tsx` |
| S3 | Garmin-Sperrgründe übersetzt (PO 8.4d) | englisch (Q7) | 🔴 | – | siehe Q7 | P1 | `garminStatus.ts` |
| S4 | Zeitzone nicht anzeigen (PO 9.4e) | nicht angezeigt | ✅ | – | – | – | – |
| S5 | Konto-Abschnitt ohne E-Mail im Fliesstext (V) | «Cloud profile for <E-Mail>.» englisch | 🔴 | Übersetzung fehlt | übersetzen, E-Mail als eigene Zeile | P1 | `SettingsPage.tsx:152` |
| S6 | Fortschritt: verständliche Texte (V) | «Supabase-Aktivitäten», «letzte 7 UTC-Tage», mehrere Leerzustände untereinander; im Testdouble «Diese Woche +0 EXP» trotz Wochen-EXP auf Home | 🟡 | technische Begriffe; Wochenwerte weichen von Home ab (im Testdouble beobachtet, Produktion read-only prüfen) | Begriffe ersetzen, Wochenbezug angleichen (nur Anzeige) oder klar benennen | P2 | `ProgressPage.tsx` |

## 10. FAQ und Wissensbibliothek

| # | Anforderung (Herkunft) | Aktuelle Umsetzung | Status | Abweichung | Empfehlung | Prio | Dateien |
|---|---|---|---|---|---|---|---|
| W1 | Suche, Kategorien mit Icon/Anzahl, Artikel mit Quellen, DE/EN (PO 8.5) | umgesetzt | ✅ | – | – | – | `src/pages/FaqPage.tsx`, `src/features/knowledge/` |
| W2 | Einheitliche Labels (V) | Abschnitts-Labels in Versalien («KATEGORIEN») | 🟡 | wie F3 | DS-Label-Stil | P3 | `knowledge.css` |
| W3 | Kategorie ohne Artikel (V) | «Datenschutz & Technik · 0 Artikel» | 🟡 | «0 Artikel» wirkt leer | Anzahl nur > 0 zeigen | P3 | `FaqPage.tsx` |

## 11. Bewusst zurückgestellt (nicht Teil von 9.5)

Personalisierbarer Avatar und Coach Peki, Character Engine, Outfits, Animationen (Phase 10); Tageschallenges,
Serien/Streaks, Achievements; Feed, Ranking, Freunde; Shop und Währung; Benachrichtigungen; native Apps,
Apple Health, Health Connect, Strava; VO₂max; HF-Zonen, Splits, Pace-Verlauf; Pose-Auswertung vor dem Start
(Kamera-Abnahme 6.23 WAITING).

## 12. Konsolidierte Liste offener UI-Anforderungen

| ID | Thema | Herkunft | Prio | Phase |
|---|---|---|---|---|
| Q7, S3, S5 | Englische/unübersetzte Texte, doppelter Katalogschlüssel | PO 8.4d | P1 | 9.5b |
| Q1 | Typografie-Tokens und Skala | DS, PO 8.4d | P1 | 9.5b |
| Q3 | Gemeinsame Button-Komponente | DS | P1 | 9.5b |
| Q12 | Screenshot-Werkzeug reparieren, Audit-Modus | V | P2 | 9.5b |
| Q4, Q6 | EXP-Farbe, Dauerformat | DS, PO 8.4b | P2 | 9.5b |
| Q5 | Zahlenformat de-CH bestätigen | DS vs. de-CH | P3 | PO-Entscheid |
| N3–N6 | Header mobil, Menü-Garmin-Status, Icons, «Start» | PO 8.2, DS, V | P2/P3 | 9.5c |
| H5–H7 | Home-Wochenkarte entschlacken, CTA, Level-Akzent | PO 8.4a, V | P2/P3 | 9.5d |
| A2, A5, A7 | Filter einklappen, Detailhinweis, Erfassen-Dialog | V, PO 8.4a | P2 | 9.5d |
| C2, P1, P2 | Tagesdetails Übersicht, kompakter Wochenplan, Pace-Kacheln | **PO 9.4a-Roadmap** | P1 | 9.5e |
| C3–C5, P3, P5 | CTA, km-Balken, letzte Anpassung, Plankennzahlen, Texte | DS, PO 8.4b, V | P2/P3 | 9.5e |
| AN1–AN3, F2, F3, AD2 | Analyse-Leerzustand, Prognose-Redundanz, Adaptiv-Status | PO 8.4d, **PO 9.4a-Roadmap** | P2 | 9.5f |
| S1, S2, S6, Q9 | Einstellungen/Fortschritt im CP-Design, Garmin kompakt | PO 8.2/8.4d | P1 | 9.5g |
| K2, I3, W2, W3, Q8, Q10, Q2 | Feinschliff Kamera, Import, FAQ, Begriffe, Inline-Stile, Alt-CSS | V | P3 | 9.5g/9.5h |
| Q11 | Reduced Motion, Gesamt-QA | DS | P3 | 9.5h |

## 13. Umsetzungsplan 9.5b–9.5h

Jede Teilphase: reine UI-Arbeit, keine Änderungen an EXP, Garmin-Sync, OCR, Kamera-Algorithmen, PEKI-Logik,
Datenbank oder Secrets; Funktionsparität in `CP_FEATURE_PARITY.md` fortschreiben; E2E 320/375/390/430/Desktop in
DE/EN; Screenshots nur synthetisch. Empfohlen: ein gemeinsamer Draft-PR für 9.5b–9.5g, ein Review und ein
gebündeltes Produktionsdeployment in 9.5h.

| Phase | Inhalt | Wichtigste Dateien | Abnahmekriterium |
|---|---|---|---|
| **9.5b** Fundament | Typografie-Tokens (Q1), `CpButton` (Q3), EXP-Farbe (Q4), Dauerformat (Q6), alle Übersetzungslücken + Test gegen unübersetzte feste Strings (Q7/S3/S5), Screenshot-Werkzeug-Modus `audit` (Q12) | `cp-tokens.css`, `ui.tsx`, `i18n/*`, `garminStatus.ts`, `SettingsPage.tsx`, `tests/tools/cp-screenshots.mjs` | keine englischen Texte in DE (Test), `audit`-Lauf erzeugt alle Ansichten |
| **9.5c** Rahmen | Header mobil (Titel/Datum, Konzept-Symbole nach PO-Entscheid), Menü mit Garmin-Status und eindeutigen Icons, Begriff «Start» | `AppShell.tsx`, `MenuPage.tsx`, `cp.css` | Navigation-E2E unverändert grün |
| **9.5d** Home & Aktivitäten | Wochenkarte entschlacken, CTA zur Einheit, Filter einklappbar, Detail-Hinweis hinter Info, Erfassen-Dialog ohne doppelte Typwahl, «Nasenzähler» | `Dashboard.tsx`, `ActivitiesPage.tsx`, `ActivityTypeFilter.tsx`, `ActivityDetailSheet.tsx`, `ActivityModal.tsx` | Höhe Home/Aktivitäten 390 px messbar kleiner, alle bisherigen E2E grün |
| **9.5e** CP Übersicht & Plan | **PO-Roadmap:** antippbare Tagesdetails, kompakter Wochenplan mit Tages-Sheet, Pace-Kacheln; km-Balken je Planwoche, CTA öffnet Einheit, Pluralformen | `PekiPage.tsx`, `PekiTrainingPaces.tsx`, `ui.tsx`, `peki.css` | Marathonplan Woche 7 ≥ 25 % weniger Höhe als 8.4d-Messung; Rückmeldung/Verknüpfung/Verpasst/Undo erhalten |
| **9.5f** Analyse, Prognosen, Adaptiv | Leerzustände, gemeinsame Pace-Kacheln, eine Statuszeile statt 4× «offen», Adaptiv-Statusbanner | `PekiTrainingAnalysis.tsx`, `PekiRaceForecastPanel.tsx`, `PekiAdaptivePreview.tsx` | keine Doppelabfragen (bestehende cp-areas-Tests), PEKI-Schalter unverändert |
| **9.5g** Einstellungen, Garmin, Fortschritt, Import, Kamera, FAQ | Seiten auf CP-Komponenten, Slogans entfernen, Garmin-Karte mit Statuszeile und aufklappbarer Verwaltung, Fortschritt-Begriffe, Import-App-Liste kürzen, Labels | `SettingsPage.tsx`, `GarminSettingsCard.tsx`, `ProgressPage.tsx`, `ImportPage.tsx`, `camera.css`, `knowledge.css` | Garmin-E2E (garmin-pwa) und Sync-Bestätigungen unverändert; Seitenhöhe Einstellungen ≥ 40 % kleiner |
| **9.5h** Abschluss | Alt-CSS entfernen (Q2), Inline-Stile (Q10), Reduced Motion (Q11), Gesamt-Screenshots, Performancevergleich, unabhängiges Review, ein Produktionsdeployment nach Freigabe | `style.css`, alle Seiten | alle CI-Checks grün, Paritätsmatrix vollständig, PO-Abnahme |

**Offene PO-Entscheide vor 9.5b:** (1) de-CH-Zahlenformat (`6.2 km`, `1'840`) bestätigen; (2) EXP-Farbe Mint oder
xp-gold; (3) Konzept-Symbole Serie/Glocke im Header ausblenden oder als «Konzept» belassen; (4) Garmin-Sync-Knopf
zusätzlich im Menü.

## 14. Umsetzungsstand

| Phase | Punkte | Stand | Nachweis |
|---|---|---|---|
| 9.5b | Q1 Typografie-Tokens | ✅ CP-Stylesheets vollständig; `src/style.css` (Alt) folgt mit Q2 in 9.5g/9.5h | `tests/uiFoundation95b.test.mjs` |
| 9.5b | Q3 `CpButton` | ✅ Komponente; Coral-CTAs migriert, übrige Alt-Buttons beim Seitenumbau 9.5c–9.5g | dto., E2E peki/home |
| 9.5b | Q4 EXP-Farbe | ✅ PO-Entscheid Mint; Kamera-Ergebnis und FAQ-Kategorie umgestellt | dto. |
| 9.5b | Q5 Zahlenformat | ✅ PO-Entscheid de-CH (`6.2 km`, `1'840`), Designsystem-Dokument angepasst | `docs/design/CP_DESIGN_SYSTEM.md` |
| 9.5b | Q6 Dauerformat | ✅ PO-Entscheid: Detail HH:MM:SS (sekundengenau), Zusammenfassungen `34 min` / `1 h 05 min`; eine zentrale Funktion | `tests/uiFoundation95b.test.mjs` |
| 9.5b | Q7, S3, S5 Übersetzungen | ✅ Garmin-Sperrgründe und Modus, Cloud-Profil, doppelte Schlüssel | dto., E2E garmin-pwa |
| 9.5b | Q8 Begriffe | ✅ Coach Peki / CP / EXP-System; «PEKI» nicht mehr sichtbar | dto. |
| 9.5b | Q12 Screenshot-Werkzeug | ✅ `all` repariert, Modus `audit` (36 Aufnahmen, 144 Layoutprüfungen); zwei vorbestehende 320-px-Befunde (CP-Reiter, Garmin-Sicherheitsstatus) behoben | `tests/tools/cp-screenshots.mjs` |
| 9.5c | N3 Header: Seitentitel und Datum mobil, Serie/Glocke ausgeblendet (PO-Entscheid), Safe Area | ✅ | `tests/e2e/header-menu.e2e.mjs`, `tests/navigation95c.test.mjs` |
| 9.5c | N4 «Start» (DE) / «Home» (EN) in Bottom-Navigation, Sidebar und Seitentitel | ✅ | dto. |
| 9.5c | N5 Menü: Garmin-Verbindungsstatus und letzter erfolgreicher Sync aus vorhandenen Profildaten, kein Sync-Knopf, keine Edge-Function-Abfrage | ✅ | dto. |
| 9.5c | N6 eindeutige Menü-Icons (Glocke für Benachrichtigungen, Anmelden-Symbol) | ✅ | dto. |
| 9.5c | Uhrzeitabhängige E2E (aus 9.5b) deterministisch | ✅ | `tests/e2e/activities.e2e.mjs`, `garmin-exp-awards.e2e.mjs` |
| 9.5d | H5 Home-Wochenkarte: Heute- und Restziel-Zeile entfernt, heutige EXP unter dem heutigen Punkt, Ziel `n/5` | ✅ | `tests/e2e/home-activities-95d.e2e.mjs`, `tests/homeActivities95d.test.mjs` |
| 9.5d | H6 «Los geht's» öffnet die Einheit im CP-Plan (`/peki?view=plan&workout=<id>`) | ✅ | dto. |
| 9.5d | H7 Level-Akzent | ⏸ Phase 10 (PO: keine neuen Level-Up-Effekte vor Phase 10) | – |
| 9.5d | A2 Filter einklappbar, Woche zuerst, aktive Filter mit Anzahl und Kurzfassung | ✅ | dto. |
| 9.5d | A5 Detail-Hinweis hinter Info-Element (Dauer bleibt `HH:MM:SS`) | ✅ | dto. |
| 9.5d | A7 Erfassen-Dialog: nur Kacheln (Radiogruppe), «Nasenzähler», Datumsfeld im CP-Stil | ✅ | dto. |
| 9.5e | C2 Tagesdetails: Wochenpunkte antippbar, Einheiten und Status des Tages | ✅ | `tests/e2e/cp-plan-95e.e2e.mjs` |
| 9.5e | C3 CTA und Einheiten der Übersicht öffnen die Einheit im Plan | ✅ | dto., `cp-areas` |
| 9.5e | C4 km-Balken je Planwoche (geplant/erledigt, aktuelle Woche Coral), zugleich Wochennavigation | ✅ | dto. |
| 9.5e | P1 kompakter Wochenplan, Aktionen in aufklappbaren Zeilen; Ziel ≥ 25 % weniger Höhe erreicht (390 px: Inhalt −34 %, Seite −27 %) | ✅ | `docs/design/CP_FEATURE_PARITY.md` §24 |
| 9.5e | P2 Pace-Kacheln aus vorhandenen Bereichen (Plan und Analyse), keine neuen Werte | ✅ | dto. |
| 9.5e | P3 «Nicht festgelegt» ausgeblendet, Kennzahlen kompakt | ✅ | dto. |
| 9.5e | P5 Einzahl/Mehrzahl Planversionen, Renntag-Hinweis nur in der Rennwoche | ✅ | dto. |
| 9.5e | C5 letzte Anpassung mit Undo-Link in der Übersicht | ✅ in 9.5f umgesetzt (siehe unten) | – |
| 9.5f | P3 (Codex-Befund 9.5e) eingeklappte Planzeile: Pace-Bereich, sonst gespeicherte RPE; keine neuen Werte | ✅ | `tests/e2e/cp-95f.e2e.mjs` (DE/EN), `tests/cp95f.test.mjs` |
| 9.5f | C5 letzte Planänderung (Zeit, Art, Grund) in der Übersicht; Undo-Link nur bei bestehender Undo-Berechtigung, öffnet die vorhandene Undo-Stelle; keine Platzhalterkarte | ✅ | dto. |
| 9.5f | AN1 Analyse: Kennzahlen 2×2, Wochen-km-Diagramm, ein Leerzustand ohne Balken/Nullkacheln; fehlende Wochen nie als 0 km | ✅ | dto. |
| 9.5f | AN2 Pace-Kacheln aus 9.5e in der Analyse, Erklärung hinter Info | ✅ | dto. |
| 9.5f | AN3 Trends einzeilig, Methodik/Erklärungen aufklappbar | ✅ | dto. |
| 9.5f | F2 Prognosen: eine gemeinsame Statuszeile, je Distanz nur eigene Einschränkung, Legende hinter Info, Zieldistanz zuerst | ✅ | dto., `cp-areas` |
| 9.5f | F3 Labels ohne Versalien (`.peki-label`) | ✅ | Screenshots |
| 9.5f | AD2 Adaptiv: ein Statusbanner; Serverfreigabe, persönliche Einstellung und Engine (1.1.0 kompatibel / 2.0.0 Planprüfung) getrennt; Fehler als Alarm | ✅ | dto., `peki`, `peki-scientific`, `session-security` |
| 9.5g | S1, Q9 Einstellungen und Fortschritt im CP-Design: `CpSubHeader` ohne Eyebrow/Slogan, Gruppen (Konto · App · Garmin · Daten), Listenzeilen, Status-Chips, `CpButton`; keine neuen Einstellungen, Zeitzone weiterhin nicht angezeigt | ✅ | `tests/e2e/settings-95g.e2e.mjs`, `docs/design/CP_FEATURE_PARITY.md` §26 |
| 9.5g | S2 Garmin-Karte kompakt (Status, letzter Sync, Fehler, Sync-Knopf, automatische EXP, historische Buchung); Technik/Verwaltung in «Details & Verwaltung»; Fehlercodes und Secret-Namen nur dort; 390 px DE −66 % Kartenhöhe | ✅ | dto., `garmin-pwa`, `garmin-exp-awards`, `session-security` |
| 9.5g | S6 Fortschritt: Level und Gesamt-EXP oben, Saison-EXP getrennt, Gruppen statt Einzelkarten, keine «Supabase»/«UTC»-Begriffe; Wochenwert als «Letzte 7 Tage» benannt (Datengrundlage Server-Journal) statt Kalenderwoche | ✅ | dto. |
| 9.5g | K2 Kamera: Serverhinweis hinter Info neben «Geschätzte EXP» (EXP bereits Mint seit 9.5b) | ✅ | Screenshots |
| 9.5g | I3 Import: Erklärtext hinter Info «Warum vorerst nur Garmin?»; Apple Health/Strava bleiben als Zeilen «Demnächst» (bestehender E2E-Vertrag) – Abweichung von der Ein-Zeilen-Empfehlung | ✅ in 9.5h (siehe unten) | `capture-import` |
| 9.5g | W2, W3 FAQ: Abschnittstitel ohne Versalien, «0 Artikel» ausgeblendet | ✅ | `knowledge`, `settings-95g` |
| 9.5h | I3 (Codex-P3) Apple Health und Strava in einer gemeinsamen Zeile «Weitere Apps» mit «Demnächst», ohne Aktion und ohne Verbindungsstatus | ✅ | `capture-import`, `tests/uiFinish95h.test.mjs` |
| 9.5h | S6 (Codex-P3) Saisonrang-Balken: aktueller Rang, Saison-EXP / benötigte EXP, verbleibende EXP; flacher Mint-Balken (Level-Balken gestreift); höchster Rang und keine Saison abgedeckt; bestehende Rangberechnung | ✅ | `settings-95g` |
| 9.5h | Q2 Alt-CSS: nachweislich ungenutzte Regeln entfernt (`style.css` −1’482 Zeilen) | 🟡 Rest-Tokenisierung zurückgestellt | Audit 0 Probleme, Galerie |
| 9.5h | Q3 weitere `CpButton`-Migrationen; Q4 letzte Mint-Hauptknöpfe Coral | ✅ / 🟡 Kamera/Import behalten Alt-Klassen | `uiFinish95h` |
| 9.5h | Q10 statische Inline-Stile entfernt; Q11 Reduced-Motion-Sicherheitsnetz | ✅ | dto. |
| 9.5h | Abschluss-Matrix | ✅ | [UI_UX_FINAL_MATRIX_9_5H.md](UI_UX_FINAL_MATRIX_9_5H.md) |
