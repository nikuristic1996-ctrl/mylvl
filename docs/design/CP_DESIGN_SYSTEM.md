# CP-Designsystem – verbindliche Grundlagen (Phase 9.5b)

Ergänzt das Stitch-Designsystem (`coach-peki-stitch/`). Wo dieses Dokument von Stitch abweicht, gilt dieses
Dokument (PO-Entscheide 9.5b). Quelle der Werte ist immer `src/styles/cp-tokens.css`; dieses Dokument
beschreibt nur ihre Bedeutung.

## 1. PO-Entscheide (9.5b)

| Thema | Entscheid |
|---|---|
| Zahlenformat | Schweizer Format über `de-CH`-Intl: `6.2 km`, `1'840 EXP`. Das Stitch-Beispiel `8,4 km` / `1.420 EXP` gilt nicht. |
| EXP-Farbe | Mint-Emerald (`--cp-primary`) in der ganzen App. Coral (`--cp-secondary`) bleibt Primäraktionen und aktiven Zuständen vorbehalten; `--cp-xp-gold` nur für Warn- und Quellenhinweise. |
| Header | Streak- und Glocken-Symbol ohne Funktion werden vorerst ausgeblendet (Umsetzung **9.5c**). |
| Hamburger-Menü | Garmin zeigt Verbindungsstatus und letzten erfolgreichen Sync, ohne zusätzlichen Sync-Knopf (Umsetzung **9.5c**). |

## 2. Typografie

Schriften und Farben (Midnight Navy) bleiben unverändert. Alle Schriftgrössen der CP-Stylesheets laufen über
diese Tokens; `tests/uiFoundation95b.test.mjs` lehnt rohe `font-size`- und `font-weight`-Werte in
`src/styles/cp.css` und `src/features/*/*.css` ab (einzige Ausnahme: der bildschirmfüllende Kamera-Countdown
`clamp(72px, 24vw, 140px)`).

| Token | Grösse | Verwendung (Stitch-Stil) |
|---|---|---|
| `--cp-text-display-lg` | 40 px | display-lg (Desktop-Hero, Kamera-Zähler) |
| `--cp-text-display` | 32 px | display-lg-mobile (Seitentitel mobil) |
| `--cp-text-metric` | 28 px | mono-metric (grosse Kennzahlen) |
| `--cp-text-headline-lg` | 24 px | headline-lg |
| `--cp-text-headline-md` | 20 px | headline-md |
| `--cp-text-title-lg` | 17 px | title-lg (Kartentitel) |
| `--cp-text-body-lg` | 16 px | Eingabefelder (verhindert iOS-Zoom) |
| `--cp-text-title-md` | 15 px | title-md |
| `--cp-text-body-md` | 14 px | body-md, label-lg |
| `--cp-text-mono-sm` | 13 px | mono-sm (kleine Kennzahlen) |
| `--cp-text-body-sm` | 12 px | body-sm, label-md |
| `--cp-text-label-sm` | 11 px | label-sm (Eyebrows, Chips) – kleinste Grösse |

Zeilenhöhen: `--cp-leading-tight` 1.2 (Titel, Zahlen), `--cp-leading-snug` 1.3, `--cp-leading-normal` 1.45
(Fliesstext). Gewichte: `--cp-weight-regular/medium/semibold/bold/heavy` = 400/500/600/700/800.

Die frühere Vielfalt (10, 10.5, 11.5, 12.5, 18, 19, 22, 26, 34 px) wurde auf die nächstliegende Stufe gelegt; die
Untergrenze für Text ist 11 px. `src/style.css` (Alt-Design) folgt in 9.5g/9.5h.

## 3. Buttons – `CpButton` / `CpButtonLink`

`src/components/cp/ui.tsx`. Neue Aktionen verwenden diese Komponenten; bestehende Alt-Buttons werden beim
Umbau der jeweiligen Seite (9.5c–9.5g) migriert, nicht pauschal.

| Variante | Bedeutung | Darstellung |
|---|---|---|
| `primary` | eine Hauptaktion je Ansicht | Coral, Pill, Schatten |
| `secondary` | Nebenaktion | tonale Fläche mit Kontur |
| `ghost` | Text-Aktion («Mehr», «Alle anzeigen») | transparent, Mint |
| `danger` | destruktive Aktion (Bestätigung bleibt Pflicht) | Error-Container |

Grössen `sm` 36 px, `md` 44 px, `lg` 54 px Mindesthöhe; `block` = volle Breite. Verhalten: Standard
`type="button"` (nie versehentlich Formular senden), `loading` zeigt Spinner, setzt `aria-busy` und sperrt
Wiederholungsklicks, `disabled` mit 55 % Deckkraft, sichtbarer Mint-Fokusring bei Tastaturbedienung,
`prefers-reduced-motion` stoppt den Spinner. `CpButtonLink` ist ein echter Link (Deep-Links, Mittelklick).

## 4. Farben

- **Mint** (`--cp-primary`, `--cp-primary-container`): EXP, Fortschritt, Erfolg.
- **Coral** (`--cp-secondary`, Schatten `--cp-secondary-strong`): Primäraktionen, aktive Navigation.
- **Gold** (`--cp-xp-gold`): Warnungen, unbelegte Hinweise – nie EXP.
- **Error** (`--cp-error`, `--cp-error-container`, `--cp-error-container-high`): Fehler, destruktive Aktionen.

## 5. Zahlen und Dauer

Zentrale Funktionen in `src/i18n/i18n.ts` – keine eigenen Formatierer in Seiten:

| Funktion | Ausgabe | Verwendung |
|---|---|---|
| `formatLocaleNumber` | `1'840`, `6.2` | alle Zahlen (Schweizer Format) |
| `formatShortDuration` | `34 min`, `1 h 05 min` | Listen, Home, Wochen- und Planzusammenfassungen |
| `formatDurationClock` | `00:43:38` | Aktivitätsdetail, wo sekundengenaue Werte vorliegen |

Messwerte werden nie gerundet gespeichert oder mit erfundener Genauigkeit angezeigt; die Formate ändern nur
die Darstellung.

## 6. Begriffe

| Begriff | Bedeutung |
|---|---|
| **Coach Peki** | die Coach-Figur in Sätzen («Coach Peki passt deinen Plan an») |
| **CP** | der App-Bereich und Fachbegriffe («CP-Wettkampfprognose», «CP-Automatik») |
| **EXP-System** | Erfahrungspunkte (Menü, Einstellungen, FAQ) |
| PEKI | nur intern (Code, Engine, Datenbank) – nie sichtbar; geprüft in `tests/uiFoundation95b.test.mjs` |

Texte der PEKI-Engine (`shared/domain/peki`) bleiben unverändert; die Anzeige ersetzt sie in
`src/i18n/pekiCopy.ts`.

## 7. Muster (Phase 9.5d)

- **Einklappbare Filter:** eine Zeile `.cp-filter-toggle` (Button mit `aria-expanded`/`aria-controls`) zeigt
  «Filter», die Anzahl aktiver Filter (Mint-Badge) und eine Kurzfassung; aufgeklappt folgen die Felder. Aktive Filter
  bleiben im eingeklappten Zustand erkennbar.
- **Auswahlkacheln:** eine Einfachauswahl aus Kacheln ist eine native Radiogruppe (`fieldset`/`legend`, Radio
  unsichtbar über der Kachel, Fokusrahmen Mint, gewählte Kachel Coral). Keine zusätzliche Select-Liste mit demselben
  Inhalt.
- **Wiederkehrende Hinweise:** gleiche Erklärung bei jedem Eintrag hinter `details` mit Info-Symbol
  (`.cp-detail-more`), nicht als dauerhaft sichtbarer Fliesstext.
- **Datumsfelder:** natives `type="date"` (Validierung unverändert) mit `.cp-date-field`: 44 px, dunkles Farbschema.

## 8. Muster (Phase 9.5e)

- **Wählbare Wochentage** – `CpWeekDots` mit `selected`, `onSelect`, `controls`: jeder Tag ein Umschaltknopf
  (`aria-pressed`); Zustände erledigt (Mint + Haken), verpasst (Kreuz), offen (Ring), frei (kleiner gedimmter Punkt);
  heute zusätzlich Coral-Ring. Ohne `onSelect` bleibt die Reihe reine Anzeige (Home).
- **Kompakte Einheitenzeile** – `details.peki-workout-details` mit `summary.peki-workout-row`: Art-Farbe, Titel, Pace-Bereich
  (nur vorhandene Werte), Distanz/Dauer rechts, Statussymbol. Zweck, Struktur, Rückmeldung und Aktionen liegen im
  aufgeklappten Teil; keine interaktiven Elemente in `summary`.
- **Wochenumfang-Balken** – `.cp-volume-bars`: ein Knopf je Planwoche, geplant als Umriss, erledigt Mint, aktuelle Woche
  Coral-Rahmen; Name «Woche n: x von y». Ohne Distanzen Minuten, ohne beides kein Diagramm.
- **Pace-Kacheln** – `.peki-pace-tiles`: Bezeichnung, Bereich `m:ss–m:ss min/km`, Grundlage; Zone ohne Bereich zeigt «RPE».
- **Art-Farben** – locker Mint, lang Himmelblau, Qualität Violett, Rennen Gold; immer zusammen mit dem Titel.

## 9. Muster (Phase 9.5f)

- **Statusbanner** – `.peki-auto-banner.is-on|is-off|is-alert` (`role=status`, Fehler zusätzlich Alarmfarbe): Icon, Chip
  mit dem Modus, ein Satz. Ersetzt mehrere Textzeilen für denselben Zustand.
- **Statusleiste** – `dl.peki-auto-strip` (2 bzw. `.is-three` 3 Spalten): kurze Bezeichnung (`dt`) und Wert (`dd`), z. B.
  Serverfreigabe / Plan-Engine; keine Icons in `dt`, damit Bezeichnungen bei 320 px nicht umbrechen.
- **Planänderung** – `PekiPlanChange`: Verlaufs-Icon, «Letzte Anpassung · Datum Zeit», Art fett · vorher → nachher, Grund
  gedämpft, darunter Textlink «Rückgängig machen…» (nur bei bestehender Undo-Berechtigung) oder Chip «Rückgängig gemacht».
- **Wochendiagramm** – `.peki-week-chart`: ein Balken je Woche (laufende Woche Coral), Wert über, Anzahl unter dem Balken;
  Wochen ohne Daten ohne Balken mit «–» und `aria-label` «keine Läufe» – fehlende Daten nie als 0.
- **Kennzahlen kompakt** – `dl.peki-analysis-kpis` 2×2, Wert links, Bezeichnung rechts; nur vorhandene Werte.
- **Prognosezeilen** – Zieldistanz als Karte `.is-target`, übrige als Zeilen `.is-row` (Distanz | Einschränkung | Wert);
  gemeinsame Statuszeile `.peki-forecast-status`; Einschränkungen je Distanz bleiben sichtbar, der gemeinsame Grund
  steht nur einmal.
- **Labels** – `.peki-label`: `--cp-text-body-sm`, gedämpft, normale Schreibung (keine Versalien).
- **Info neben Überschrift** – `.peki-area-head > .cp-info`: geöffnet umbricht der Inhalt auf volle Breite, die Überschrift
  bleibt lesbar (kein horizontaler Überlauf).

## 10. Muster (Phase 9.5g)

- **Einstellungsgruppe** – `section.cp-card.settings-group` mit `.settings-card-head` (Icon-Kachel `.settings-icon.is-mint|blue|coral`,
  Titel `h3`, optional Status-Chip). Kopf darf umbrechen: der Chip rutscht bei 320 px unter den Titel statt abgeschnitten zu werden.
- **Einstellungszeile** – `.settings-list-card > .settings-row` (Icon, Titel + eine Zeile Erklärung, Steuerelement rechts;
  bricht schmal um). Links-Zeilen (`.is-link`) mit Chevron und sichtbarem Fokus. Keine Zeile ohne Funktion.
- **Status-Chip** – `.settings-chip.is-on|is-alert|is-muted`: Zustand in 1–3 Wörtern (Verbunden, Einrichtung nötig,
  Status nicht verfügbar). Einzeilig, kein Silbenumbruch.
- **Faktenliste** – `dl.settings-facts` (Bezeichnung links, Wert rechts, Trennlinie), `.is-grid` zweispaltig in Details.
  Gleiches Muster auf der Fortschrittsseite als `dl.progress-facts`.
- **Garmin kompakt** – Normalzustand: Verbindung (Chip), letzter erfolgreicher Sync, automatische EXP-Vergabe, Sync-Wirkung
  bzw. Sperrgrund (Alarm), letzter Fehler als lesbarer Satz, Zeitraum + «Garmin jetzt synchronisieren», historische
  Aktivitäten (Vorschau → Auswahl → Bestätigung). Alles Technische (Importe, Schlüsselablauf, EXP-Schalter, Statusprüfung,
  technischer Fehlercode, Trennen/Löschen mit Secret-Anleitung) liegt in `details.garmin-advanced` «Details & Verwaltung».
  Fehlercodes erscheinen nur dort; Bestätigungen und Sperren unverändert.
- **Fortschritt-Hero** – `LevelCard` (`.progress-hero`): Level und Gesamt-EXP als grösste Werte, Mint-Balken zum nächsten
  Level, «Noch n EXP bis Level x», EXP der letzten 7 Tage. Saison-EXP immer in eigener Karte mit Chip «Saison-EXP» und
  dem Satz, dass permanente EXP nie zurückgesetzt werden.
- **Abschnittskarte mit Leerzustand** – `.progress-section-card`: Titel, dann Inhalt oder genau ein Leerzustand
  (`.progress-empty`); keine Nullkacheln, keine erfundenen Werte.
- **Abschnittstitel FAQ** – `.kb-heading` in normaler Schreibung (`--cp-text-title-lg`), keine Versalien; Zähler nur > 0.
- **Info statt Fliesstext** – Server- und Plattformhinweise (Kamera-EXP, Import «Warum vorerst nur Garmin?») hinter `CpInfo`.

## 11. Abschluss (Phase 9.5h)

- **Zwei Balkenarten** – Permanentes Level: `CpProgress` gestreift (Hero). Saisonrang: `CpProgress striped={false}` in
  `.progress-rank` (flach, 6 px, Karte `--cp-card-high`) mit Rang, «n EXP bis Silber» bzw. «Höchster Saisonrang» und
  «aktuelle / benötigte Saison-EXP». Beide Mint, unterscheidbar durch Streifen, Höhe und Fläche.
- **Geplante Integrationen** – eine gemeinsame Zeile `.cp-providers-soon` (Gruppe «Weitere Apps») mit Namen und
  `.soon-pill` «Demnächst»; keine Knöpfe, Links oder Verbindungszustände.
- **Buttons** – Neue Knöpfe immer `CpButton`/`CpButtonLink`. Die Alt-Klassen `.primary-button`/`.secondary-button` bleiben
  nur in Kamera, Nasenzähler und OCR-Import; sie folgen denselben Farben (Hauptaktion Coral) und Fokusringen.
- **Keine statischen Inline-Stile** – `style={{…}}` nur für Laufzeitwerte (Balkenbreite/-höhe, Farbmuster,
  Figurengeometrie). Hilfsklassen in `cp.css`: `.cp-mt-0`, `.cp-mt-md`, `.cp-flex-1`, `.cp-block`, Skelett-Breiten
  `.cp-skeleton.is-w25…w70`, `.is-thin`.
- **Reduced Motion** – globales Sicherheitsnetz in `cp.css` (Übergänge 0.01 ms, kein weiches Scrollen); programmatisches
  Scrollen nur über `scrollBehavior()` (`src/components/cp/motion.ts`). Ladeindikatoren drehen verlangsamt weiter.
- **Alt-Stylesheet** – `src/style.css` enthält nur noch genutzte Regeln (9.5h: −1’482 Zeilen). Neue Regeln gehören in die
  CP-Stylesheets mit Tokens; Rest-Tokenisierung des Alt-Stylesheets ist Backlog.
