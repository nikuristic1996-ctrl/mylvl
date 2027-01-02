# CP – Coach Peki: Funktionsparität (Phase 8.2, ergänzt in Phase 8.4a, 8.4b und 8.4c)

Stand: Phase 8.2, erstes vollständiges Redesign. Basis `main` @ `ce10721`. Diese Matrix belegt, dass jede vor
Phase 8.2 vorhandene Funktion nach dem Redesign erreichbar bleibt. Die produktive Fachlogik (EXP, OCR, Kamera,
Garmin, PEKI, Saisons, Session-Sicherheit) wurde nicht verändert; geändert wurden Darstellung, Navigation und
Seitenaufteilung. Phase 8.4a (Charakterintegration, Home & Aktivitäten) ergänzt die Matrix; Änderungen sind
mit **8.4a** markiert und in Abschnitt 14 zusammengefasst. Phase 8.4b (CP-Trainingscoach: Übersicht und vier
Bereiche) ersetzt die Zugriffswege der Abschnitte 8 und 9; die vollständige Zuordnung steht in Abschnitt 15.
Phase 8.4c (Navigation, Kamera, Nose Counter, Screenshot-Import) ersetzt die Darstellung der Abschnitte 1, 5 und 6;
Zuordnung in Abschnitt 16.

**Legende Status:** ✅ umgesetzt im CP-Stil · ♻️ unverändert übernommen, nur durch CP-Tokens umgefärbt ·
🧩 neue Teilansicht (fehlte in Stitch) · 💡 Konzept, sichtbar als „Konzept / noch nicht verfügbar“ markiert.

**Legende Prüfung:** `E2E:<Datei>` = Browser-Verhaltenstest mit Supabase-Testdouble (`tests/e2e/`),
`Unit:<Datei>` = Node-Test (`tests/`), `Manuell` = Sichtprüfung über die Screenshots (synthetische Testdaten).
`cp-redesign` steht für `tests/e2e/cp-redesign.e2e.mjs` (neu in Phase 8.2).

## 1. Navigation, Rahmen, Routen

> **8.4c:** Menü als Hamburger in der Kopfzeile, unten fünf Einträge, siehe Abschnitt 16.

| Bisher (Seite/Komponente) | Funktion | Stitch-Entsprechung | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| `AppShell` Sidebar | Hauptnavigation Desktop | Bottom-Nav aller Screens | Sidebar: Home, Aktivität, CP – Coach Peki, Feed, Ranking, Menü; darunter Avatar, Fortschritt, Import, FAQ & Wissen, Einstellungen | ✅ | E2E:auth-navigation, cp-redesign |
| `AppShell` mobile Nav (6 Punkte) | Mobile Navigation | Bottom-Nav mit erhöhtem CP-Button | Home · Aktivität · **CP** (Mitte, coral) · Feed · Ranking · Menü | ✅ | E2E:auth-navigation, cp-redesign (390 px) |
| `AppShell` Topbar | Seitentitel, Branding | Header „CP“ + Datum + Status | Header mit CP-Logo, Datum; Serie und Glocke nur als Konzept (deaktiviert, „–“) | ✅ 💡 | cp-redesign |
| `AppShell` Saisonkarte | Saison-Kurzinfo | – | Sidebar-Karte, Link auf `/progress` | ✅ | Manuell |
| `AppShell` PWA-Update-Hinweis | Neue Version laden | – | unverändert oben im Rahmen | ♻️ | E2E:garmin-pwa |
| Routen `/`, `/avatar`, `/activities`, `/progress`, `/import`, `/peki`, `/settings` | Deep Links | – | alle unverändert; neu `/menu`, `/faq`, `/feed`, `/ranking` | ✅ | E2E:lazy-loading, cp-redesign |
| `PageErrorBoundary`, `lazyRoute`, `importChunk` | Fehlergrenzen, Code-Splitting | – | unverändert; neue Seiten ebenfalls lazy | ♻️ | E2E:lazy-loading, app-resilience; Unit:codeSplitting |
| Sprache DE-CH/EN | Umschalten | Menü → Sprache | Menü → „Sprache“ → `/settings#language` | ✅ | E2E:auth-navigation, cp-redesign |

## 2. Home (`/`, vorher `Dashboard`)

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| Dashboard Begrüssung | Name, Level | Home Hero | **8.4a:** Hero-Bühne mit freigegebener Ganzkörperfigur (männlich/weiblich) neben Coach Peki; Name, „Lvl“, Gesamt-EXP gross daneben | ✅ | cp-redesign |
| `LevelCard` | Levelfortschritt | EXP-Balken | Fortschrittsbalken, „x / y EXP“ und „Noch n EXP bis Level z“, Link „Fortschritt ansehen“ | ✅ | cp-redesign |
| Wochenziel 5 aktive Tage | Wochenziel | Wochenpunkte | **8.4a:** kompakter Wochenstreifen: Punkte, Distanz, EXP der Woche, „x/5 aktive Tage“, Balken (unveränderte Regel) | ✅ | cp-redesign |
| Heute-Zeile | heutige EXP/Dauer/Anzahl | – | im Wochenstreifen („Heute: +EXP · Dauer · Anzahl“) | ✅ | Manuell |
| Letzte Aktivitäten | Liste | „Letzte Aktivität“ | **8.4a:** letzte 3 Aktivitäten als kompakte Zeilen (Hauptwert, Quelle, EXP), Link zur Übersicht | ✅ | E2E:cloud-load |
| Aktivität erfassen | Dialog | FAB / Button | Button „Aktivität erfassen“ | ✅ | E2E:activity-exp |
| – | Nächstes geplantes Training | „Nächstes Training“ | Karte aus gespeichertem PEKI-Plan (read-only), Zustände: abgemeldet, lädt, kein Plan, kein weiteres Training, Fehler | 🧩 | cp-redesign |
| – | Wochenstatistik | Stat-Kacheln | **8.4a:** im Wochenstreifen: km, Anzahl Aktivitäten, EXP der Kalenderwoche (echte Daten) | ✅ | cp-redesign |
| Fake-Diagramm, Zitat (alt) | Dekoration | – | entfernt (zeigten keine echten Daten) | – | – |
| – | Tages-Challenge, Streaks | Challenge-Karte | Tages-Challenge als „Konzept“ markiert; **8.4a:** Sammelzeile „Freunde-Ranking, Serien, Schrittziele“ entfernt (Feed/Ranking bleiben über die Navigation als Konzept erreichbar) | 💡 | cp-redesign |

## 3. Avatar (`/avatar`)

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| AvatarPage Formular | Name, Grösse, Gewicht, Geburtsdatum | Tab „Profil“ | Avatar-Editor → Profil | ✅ | E2E:cloud-load, cp-redesign |
| Farbwahl | Haare, Haut, Outfit | Tab „Aussehen“ | **8.4a:** gespeicherte Werte bleiben unverändert erhalten und werden angezeigt, aber nur lesend und als „Konzept“ markiert, weil die statische Figur sie noch nicht darstellt (Character Engine, Backlog) | 💡 | cp-redesign |
| Speichern + Cloud-Sync | Speichern | „Speichern“ | Button „Änderungen speichern“ (gleicher Handler) | ✅ | E2E:cloud-load |
| Saison-Belohnungen | kosmetische Belohnungen | Tab „Extras“ | Avatar-Editor → Extras (nur Anzeige, keine Münzen/Shop) | ✅ | cp-redesign |
| Fake „4 days streak“, „Trailblazer“ | Dekoration | – | entfernt | – | – |
| – | Figur | Charakter-Art | **8.4a:** freigegebene Ganzkörperfiguren (männlich/weiblich) als transparente WebP; Wahl im Tab „Aussehen“, gespeichert in `profiles.avatar_configuration.character` (bestehende jsonb-Spalte, keine Migration) | ✅ | cp-redesign |

## 4. Aktivitäten (`/activities`)

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| ActivitiesPage Liste | vollständiger Verlauf | Wochenansicht | **8.4a:** startet in der aktuellen Kalenderwoche; Wochennavigation (KW, vor/zurück), Zeitraum 7 T/30 T/„Alle“ = vollständiger Verlauf | ✅ | cp-redesign, session-switch |
| Filter | Typ, Quelle | Chips | Typ-Chips (alle 12 Regeln + Garmin-Typen), Quelle, Zeitraum (Woche/7 T/30 T/Alle) | ✅ | cp-redesign, E2E:cloud-load |
| ActivityList | Metriken, Quellen-Badges, Validierung | Karten | **8.4a:** kompakte Karten mit typgerechtem Hauptwert (Distanz, Wiederholungen, Haltezeit, Schritte, sonst Dauer); kcal nur wenn erfasst; EXP und Quelle sichtbar; Notizen/Validierung umbrechen statt abschneiden | ✅ | Unit:displayFormat, cp-redesign |
| Garmin-Details | Timer, Puls, Kadenz … | Detailansicht | aufklappbar + Detail-Dialog (nur erfasste Werte) | ✅ | Unit:displayFormat |
| – | Aktivitätsdetail | „Aktivitätsdetail“ | Dialog „Details: Typ“; keine erfundenen Zonen/Splits/Routen; **8.4a:** Wiederholungen/Haltezeit ergänzt, Dialog liegt vollständig über der unteren Navigation | 🧩 | cp-redesign |
| ActivityModal | manuelle Erfassung, EXP-Vorschau | „Aktivität erfassen“ | **8.4a:** kompakteres, einheitliches Kachelraster mit eigenem Symbol je Typ; gleiche Felder/Validierung | ✅ | E2E:activity-exp, cp-redesign |
| ActivityModal | Kamera | Kamerakacheln | 4 Kacheln (Liegestütze, Kniebeugen, Sit-ups, Plank) → `ExerciseCamera` mit Vorauswahl | ✅ | E2E:activity-exp |
| ActivityModal | Nasenzähler | – | Kachel „Liegestütze · Nasenzähler (ohne Kamera)“ | ✅ | E2E:activity-exp, lazy-loading |
| Ladezustand, Fehler, leer | Zustände | – | unverändert + „Alle Aktivitäten anzeigen“ bei leerer Woche | ✅ | E2E:app-resilience, cp-redesign |
| EXP-Regeln, Tageslimits, Duplikate | Server | – | unverändert (keine Änderung an `shared/domain`, Edge Functions) | ♻️ | Unit:exp*, E2E:activity-exp |

## 5. Screenshot-Import / OCR (`/import`)

> **8.4c:** neue Darstellung (Schritte, Vorschau, Korrektur, Ergebnis), siehe Abschnitt 16.

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| ImportPage | Upload, Vorschau, Formate/Limits | – (fehlt in Stitch) | Aktivität → „Screenshot-Import“, Menü → Import, `/import` | 🧩 ♻️ | E2E:activity-exp |
| ImportPage | OCR-Fortschritt, Abbrechen, Wiederholen | – | unverändert, CP-Karten/Buttons | ♻️ | E2E:activity-exp |
| ImportPage | erkannte Werte, Korrektur, Quelle | – | unverändert | ♻️ | E2E:activity-exp |
| ImportPage | Bestätigung, EXP-Vorschau, Validierung, Duplikat, Garmin-Abgleich | – | unverändert | ♻️ | E2E:activity-exp |
| ImportPage | OCR-Diagnose + Kopieren | – | unverändert | ♻️ | Unit:ocr* |

Parser und OCR-Logik: unverändert.

## 6. Kamera (Dialog)

> **8.4c:** bildschirmfüllende Kameraansicht, Hilfe-Sheet und neue Ergebnisansicht, siehe Abschnitt 16.

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| ExerciseCamera | Übungswahl | Kamerakacheln | Kachel wählt Übung vor (`initialExercise`); Wechsel im Dialog bleibt möglich | ✅ | E2E:activity-exp |
| ExerciseCamera | Berechtigung, Start, Stopp, Abbrechen | „Fullscreen-Kamera“ | unverändert, CP-Farben | ♻️ | E2E:activity-exp |
| ExerciseCamera | Perspektive, Hinweise, Körpererkennung, Fehler | Hinweisleiste | unverändert | ♻️ | Unit:camera* |
| ExerciseCamera | Selbsteingabe, 10 %-Prüfung, EXP, Wiederholen | „Kamera-Ergebnis“ | unverändert; kein Live-Zähler ergänzt | ♻️ | Unit:camera*, E2E:activity-exp |
| ExerciseCamera | Diagnosemodus, JSON-Export | – | unverändert | ♻️ | E2E:activity-exp |
| NoseCounter | Nasenzähler | – | unverändert | ♻️ | E2E:activity-exp |

Kamera-Abnahme 6.23 bleibt **WAITING**. Algorithmus V3 und Schwellen unverändert.

## 7. Fortschritt & Saisons (`/progress`)

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| ProgressPage | permanentes Level, EXP, Fortschritt | – (fehlt) | Home → „Fortschritt ansehen“, Menü → Fortschritt & Saisons, Sidebar-Saisonkarte | 🧩 ♻️ | E2E:lazy-loading, cp-redesign |
| ProgressPage | aktuelle/kommende Saison, Rang, Countdown | – | unverändert | ♻️ | Unit:season* |
| ProgressPage | Saisonhistorie, höchster Rang, Inventar, Meilensteine | – | unverändert | ♻️ | Unit:season* |
| ProgressPage | Wochen-/Monatstrend, EXP nach Art, Transaktionen, Laufschritte | – | unverändert | ♻️ | Unit:progress* |

## 8. CP – Coach Peki (`/peki`)

> **8.4b:** Zugriffswege dieser Tabelle sind durch Abschnitt 15 ersetzt (Übersicht + Plan/Analyse/Prognosen/Adaptiv).

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| PekiPage Kopf | Wettkampf, Datum | „CP Trainingscoach“-Kopf | „Woche X von N · Wettkampf · Distanz · Datum“, Phase als Titel, Tage bis Wettkampf | ✅ | cp-redesign |
| – | Wochenzusammenfassung | Stat-Kacheln, Wochenpunkte | km erledigt/geplant, Einheiten, Wochenpunkte, Wochenziel | ✅ | cp-redesign |
| – | Coach-Peki-Erklärung | Sprechblase | letzte **echte** Planänderung aus `plan.adjustments`, sonst Bereitschaftstext | ✅ | cp-redesign |
| – | geplante Einheiten + nächstes Training | Liste + CTA | Liste der aktuellen Woche, CTA springt zur Wochenansicht | ✅ | cp-redesign |
| Planerstellung (3 Schritte) | alle Profil-/Planparameter | – | unverändert im Coach-Tab | ♻️ | E2E:peki |
| Plan-Vorschau, Warnungen, Bestätigung, Historie | – | – | unverändert | ♻️ | E2E:peki |
| Wochenwechsel, Trainingsdetails, RPE, Pace-Bänder | – | Wochenansicht | unverändert (`#peki-week-view`) | ♻️ | E2E:peki |
| Feedback, Schmerz, Erholung | – | – | unverändert | ♻️ | E2E:peki |
| Garmin-Verknüpfung, Laufauswahl | – | – | unverändert | ♻️ | E2E:peki |
| Verpasst markieren + Rückgängig | – | – | unverändert | ♻️ | E2E:peki |
| Persönlicher Automatik-Schalter, Serverstatus | – | – | unverändert, Coach-Tab | ♻️ | E2E:peki |
| Simulation, Anpassungsvorschau, Historie, Rückgängig | – | – | `PekiAdaptivePreview` bleibt genau einmal im Coach-Tab gemountet (gleiche Auslöser) | ♻️ | E2E:peki, cp-redesign |
| Sicherheits- und Sperrmechanismen | Versionsprüfung, Session-Scope | – | unverändert | ♻️ | E2E:peki, session-security |

Engine unverändert. Beide produktiven PEKI-Schalter unverändert. Keine künstlichen Anpassungsereignisse.

## 9. Trainingsanalyse & Prognose (`/peki?view=analysis`)

> **8.4b:** Analyse (`?view=analysis`) und Prognosen (`?view=forecast`) sind getrennte Bereiche, siehe Abschnitt 15.

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| PekiTrainingAnalysis | 8 abgeschlossene Wochen, aktive Wochen | „Trainingsanalyse & Prognose“ | Tab „Analyse & Prognose“ (Deep Link `?view=analysis`) | ✅ | cp-redesign |
| PekiTrainingAnalysis | genutzte/ausgeschlossene Läufe, Quellen, Datenqualität | – | unverändert | ♻️ | E2E:peki |
| PekiTrainingAnalysis | beobachtete Paces, Pace-Bänder, RPE | – | unverändert | ♻️ | Unit:peki* |
| PekiRaceForecastPanel | Prognosen 5/10/21,1/42,2 km inkl. vorläufig, fehlende Daten, Unsicherheit, Historie | Prognosekarten | unverändert | ♻️ | Unit:pekiForecast*, E2E:peki |

Kein VO₂max. Beide Tabs bleiben gemountet (`hidden`), damit Abrufe und Auslöser unverändert bleiben.

## 10. Feed und Ranking (`/feed`, `/ranking`)

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| – | Feed | „Feed-Konzept“ | Navigation „Feed“: Konzept-Badge, Platzhalter-Skelette, deaktivierte Aktionen | 💡 | cp-redesign |
| – | Ranking | „Leaderboard-Konzept“ | Navigation „Ranking“: Lauf-Ranking Global/Woche/Monat (Auftrag 83625, [RUN_RANKING](../RUN_RANKING.md)) | ✅ | run-ranking |

Feed: keine Profile und Aktivitäten Dritter; keine Datenbank, Likes, Benachrichtigungen oder Berechtigungen.

## 11. Menü und Einstellungen (`/menu`, `/settings`)

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| Settings Profil | Profil & Avatar | Profilkarte | Menü → Profilkarte → `/avatar` | ✅ | cp-redesign |
| ProgressPage | Fortschritt & Saisons | – | Menü → Fortschritt & Saisons | ✅ | cp-redesign |
| GarminSettingsCard | Verbindung, Sync, Import-Verwaltung | „App-Sync“ | Menü → App-Sync → `/settings#garmin` | ✅ ♻️ | E2E:garmin-pwa |
| Settings Cloud-Status | Sync-Status | – | Menü-Profilkarte + Einstellungen | ♻️ | E2E:cloud-load |
| Settings Sprache | DE-CH/EN | Sprache | Menü → Sprache → `/settings#language` | ✅ | E2E:auth-navigation |
| Settings EXP-System | Regeln | – | Menü → EXP-System → `/settings#experience` | ✅ | Manuell |
| Settings Konto/Daten | Konto, lokale Daten zurücksetzen | Konto & Daten | Menü → Konto → `/settings#account` | ✅ | E2E:auth-navigation |
| Settings Anmeldung/Abmeldung | Auth | Abmelden | Menü → Abmelden (gleicher Aufruf) bzw. Anmelden | ✅ | E2E:auth-navigation, session-security |
| PWA-Installation + Hilfe | Installieren | – | Menü → App installieren → `/settings#install` | ✅ | E2E:garmin-pwa |
| Bestätigungsdialoge | – | – | unverändert | ♻️ | E2E:garmin-pwa |
| – | Benachrichtigungen, Datenschutz-Einstellungen | Menüeinträge | als „noch nicht verfügbar“ markiert | 💡 | cp-redesign |

## 12. FAQ (`/faq`)

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| – | Suche, Kategorien, FAQ, Artikel mit Quellen | „FAQ & Wissensbibliothek“ | Menü → FAQ & Wissen; Deep Links `/faq?cat=…`, `?faq=…`, `?article=…`, `?q=…` | ✅ (8.5) | knowledge, cp-redesign, knowledgeLibrary.test |

Phase 8.2: neun dokumentierte Antworten. Seit Phase 8.5 vollständige Wissensbibliothek (§ 18,
[docs/KNOWLEDGE_LIBRARY.md](../KNOWLEDGE_LIBRARY.md)). Weiterhin keine erfundenen Boni, Challenges, ACWR oder
Prognosemethoden; alle neun früheren Antworten sind inhaltlich in den neuen FAQ enthalten.

## 13. Entfernte Texte und Dekorationen (geprüft)

Per Abgleich aller `t()`-Schlüssel zwischen `main` und Phase 8.2 entfallen nur Texte ohne Funktion: Dekor- und
Motivationstexte der alten Startseite (u. a. Aristoteles-Zitat, „Today at a glance“, „Your journey“), die fest
codierte Serie „4 day streak“ und „Trailblazer/EVERYDAY HERO“ (keine echten Daten), die funktionslosen Buttons
„Help“ und „More options“ sowie der alte Breadcrumb „My space“. Die zugehörigen Werte bleiben erhalten:
heutige EXP, Dauer und Anzahl (Home, Zeile „Heute“), Wochenziel inkl. „Noch n Tage bis zum Ziel“, Typfilter
„Alle“. Die Seitentexte von Import, Fortschritt, Einstellungen und PEKI („Your effort, imported.“ usw.) stehen
weiterhin im jeweiligen Seitenkopf.

## 14. Phase 8.4a – Charakterintegration, Home & Aktivitäten

- **Figuren:** Die drei freigegebenen Designs (männlicher Avatar, weiblicher Avatar, Coach Peki im schwarzen
  Trainingsanzug mit Mint-Streifen) sind unverändert übernommen, Hintergrund lokal freigestellt
  (`rembg`/isnet, Alpha-Matting) und als transparente WebP in zwei Grössen unter `src/assets/characters/`
  gespeichert. Sie ersetzen alle provisorischen SVG-Figuren (`AvatarFace`, SVG-Katze); keine Animation, keine
  Emotionen, keine 3D-Engine, keine Outfits oder Freischaltungen.
- **Verwendung:** Home-Hero (Avatar + Coach Peki), Avatar-Editor (Vorschau + Figurenwahl), runde Porträts in
  Sidebar, Menü, Ranking, CP-Coach-Nachrichten.
- **Gespeicherte Werte:** Name, Grösse, Gewicht, Geburtsdatum und Haar-/Haut-/Outfitfarbe bleiben unverändert
  gespeichert. Neu ist nur der optionale Wert `character` (`male`/`female`) in der bestehenden jsonb-Spalte
  `avatar_configuration`. Profile ohne Wahl zeigen die männliche Standardfigur (offene PO-Entscheidung).
- **Nicht als funktionsfähig dargestellt:** Farben, Kleidung und Accessoires (nur lesend, „Konzept“).
- **Aktivitäten:** Standard ist die aktuelle Kalenderwoche; Verlauf, Wochenwechsel und alle Filter bleiben.
- **Allgemein:** sichtbare Produktnamen „MYLVL/mylvl“ in den Übersetzungswerten (DE-CH/EN) durch „CP“ ersetzt;
  sichtbare „XP“ durch „EXP“. Übersetzungsschlüssel, interne Kennungen (`mylvl-v1`, Events, Tabellennamen) und
  Server-Meldungen der Edge Functions bleiben unverändert (kein Edge-Deploy). Fira Code ist durch den
  System-Monospace-Stack ersetzt (Paket entfernt). Dialoge liegen über der unteren Navigation (`z-index` 40).

## 15. Phase 8.4b – CP-Trainingscoach: Übersicht und vier Bereiche

Basis: PR-Head `d854b62` (Phase 8.4a). Inventar aller CP/PEKI-Funktionen aus `PekiPage`, `PekiTrainingAnalysis`,
`PekiTrainingPaces`, `PekiRaceForecastPanel`, `PekiBenchmarkForm`, `PekiAdaptivePreview`, `PekiServerSimulation`,
`PekiMethodology` und `usePekiCoachState`, abgeglichen mit den Abschnitten 8 und 9. **Keine Funktion entfällt.**
Trainingsalgorithmen, Prognosemodelle, EXP, Garmin, OCR, Kamera, Datenbank, Edge Functions und beide
produktiven PEKI-Automatik-Schalter sind unverändert.

**Navigation:** `CpTabs` mit fünf Einträgen (Symbol + Text, WAI-ARIA-Tabs): Übersicht (`/peki`), Plan
(`?view=plan`), Analyse (`?view=analysis`, bisheriger Deep Link bleibt gültig), Prognosen (`?view=forecast`),
Adaptiv (`?view=adaptive`). Unbekannte Werte fallen auf die Übersicht zurück. **Alle Bereiche bleiben gemountet**
und werden nur mit `hidden` ausgeblendet: `PekiAdaptivePreview` (Statusabfrage, automatische Prüfung,
Simulation) und der Prognose-Snapshot von `PekiRaceForecastPanel` existieren genau einmal; ein Bereichswechsel
löst keine Abfrage, keine Prüfung und kein Speichern aus. Neu: Der adaptive Coach bleibt auch beim Bearbeiten
des Plans gemountet (vorher wurde er dabei ab- und wieder angehängt).

| Bisher (8.2/8.4a) | Funktion | Neuer Ort (8.4b) | Status | Prüfung |
|---|---|---|---|---|
| Kopf | Woche X von N · Wettkampf · Distanz · Datum, Phase, Tage | Kopf unverändert; Tage-Pill ausserhalb der Übersicht (dort Countdown) | ✅ | cp-redesign |
| – | Wettkampfziel, Datum, Countdown | Übersicht · Karte „Wettkampfziel“ (`cp-race-card`, `cp-race-countdown`) | 🧩 | E2E:cp-areas |
| peki-hero | Zielzeit, Zielpace | Übersicht · nur wenn gespeichert (keine erfundenen Werte); Zielpace auch im Plan | ✅ | E2E:cp-areas |
| peki-hero | Phase, Planwoche | Übersicht · Phase, „Planwoche X/N“, Fortschrittsbalken über die Planwochen | ✅ | E2E:cp-areas |
| Coach-Tab | Wochenfortschritt, Wochenpunkte, km, Einheiten | Übersicht · Karte „Diese Woche“ (Punkte, Einheiten, km, Wochenziel, Liste) | ✅ | cp-redesign, E2E:cp-areas |
| peki-next / CTA | nächste Einheit | Übersicht · `cp-next-session` (Tag, Datum, Typ, Umfang, RPE, Zweck); CTA öffnet die Woche im Plan | ✅ | E2E:cp-areas |
| Coach-Nachricht | letzte echte Anpassung, sonst Bereitschaft | Übersicht · unverändert, bei Anpassung zusätzlich Bereitschaftskategorie | ✅ | E2E:peki, cp-redesign |
| – | Hinweise mit Handlungsbedarf | Übersicht · „Braucht deine Aufmerksamkeit“: Läufe zum Verknüpfen, mehr gelaufen als geplant, Sicherheitshinweise; springt zum Abschnitt im Plan | 🧩 | E2E:cp-areas |
| peki-hero | Spitzenumfang, Planwochen | Plan · Planübersicht | ✅ | Manuell |
| Sicherheits- und weitere Planhinweise | – | Plan | ♻️ | Manuell |
| Volumenprüfung (`peki-volume-check`) | – | Plan | ♻️ | Unit:pekiPlanFinalization |
| Lauf-Vorschläge (`peki-match-suggestions`) | – | Plan | ♻️ | E2E:cp-areas |
| Wochenansicht | Wechsel, aktuelle Woche, alle Tage inkl. Ruhetage, Typ, Distanz/Dauer, RPE, Pace, Details | Plan (`#peki-week-view`); Ruhetage auf dem Handy einzeilig | ♻️ | E2E:peki |
| – | Rückmeldung zu abgeschlossenen Einheiten | Plan · in den Details: Anstrengung, Schmerz, Erholung (`peki-workout-feedback`) | 🧩 | E2E:cp-areas |
| Reflexion, Laufverknüpfung (Garmin/CP), Auswahl- und Bestätigungsdialog | – | Plan; Dialog liegt ausserhalb der Bereiche | ♻️ | E2E:peki |
| Verpasst markieren + Rückgängig | – | Plan | ♻️ | E2E:peki, session-switch |
| Event ändern / Ersatz vorschauen, Planerstellung, Vorschau, Bestätigung, Historie | – | ohne Plan: Übersicht; mit Plan: Plan | ♻️ | E2E:peki, cp-areas |
| Renntag-Hinweis | – | Plan | ♻️ | Manuell |
| Analyse | 8 abgeschlossene Wochen grafisch, laufende Woche getrennt | Analyse (zuerst) | ♻️ | E2E:cp-areas |
| Analyse | genutzte/ausgeschlossene Läufe mit Grund, Volumen, aktive Wochen, beobachtete Pace | Analyse | ♻️ | Unit:peki* |
| Analyse | individuelle Paces und Voraussetzungen, RPE, Schmerz, Müdigkeit, Erholung, Trends | Analyse | ♻️ | Unit:pekiDisplay |
| Methodik | wissenschaftliche Grundlagen | Analyse (Schalter); Link auch aus Prognosen | ♻️ | E2E:cp-areas |
| Prognose-Tabelle | 5 km, 10 km, Halbmarathon, Marathon | Prognosen · je eine Karte; aktuelle Schätzung und Rennprognose getrennt, Wettkampfdistanz markiert | ✅ | E2E:cp-areas |
| Prognose | fehlende Voraussetzungen, vorläufige Marathon-Hochrechnung | Prognosen · in der Karte | ♻️ | Unit:pekiPlanFinalization |
| Prognose | Modelle, Volumenbasis, Unsicherheit, Ergebnisdefinition | Prognosen · aufklappbar „Modelle, Daten und Grenzen“ | ✅ | E2E:cp-areas |
| Prognose | optionaler 5-km-Zeitlauf, Ergebnis erfassen, Prognoseverlauf | Prognosen | ♻️ | E2E:cp-areas, session-security |
| Adaptiver Coach | Serverschalter, persönliche Einstellung, letzte Statusabfrage, automatische Anpassungen, Simulation, Vorschau, Gründe, Historie, Rückgängig, Sperren, Fehler-/Lade-/Aus-Zustände | Adaptiv (genau einmal gemountet) | ♻️ | E2E:peki, session-security, cp-areas |

**Weitere 8.4a-Korrekturen in 8.4b:** Sprechblase von Coach Peki steht über seinem Kopf und verdeckt kein Gesicht;
Coach Peki ist kleiner als der Avatar; „Aktivität erfassen“ liegt im Home-Hero (vorher unter der Liste);
„EXP total“ → „EXP gesamt“; Zeitangaben in Wochensummen und Fortschritt einheitlich als „34 min“/„1 h 05 min“;
aktive Navigation: Balken oben und fetter Text (mobil), fetter Text und Seitenbalken (Desktop), CP-Taste nur
aktiv farbig.

**Offen:** Charakter-Engine, Animationen und Outfits (Backlog); Kamera/OCR-Redesign (8.4c); Wissensbibliothek (8.5).

## 16. Phase 8.4c – Navigation, Kamera-Training, Nose Counter und Screenshot-Import

Basis: PR-Head `d8f63f3` (Phase 8.4b). Inventar aus `AppShell`, `navigation.ts`, `MenuPage`, `ExerciseCamera`,
`NoseCounter`, `ActivityModal`, `ImportPage` und `GarminSettingsCard`, abgeglichen mit den Abschnitten 1, 4, 5, 6
und 11. **Keine Funktion entfällt.** Unverändert: Pose-Erkennung, Kameramodell, Wiederholungs- und
Plank-Algorithmen, Schwellenwerte, 10-%-Validierung, EXP-Regeln, OCR-Parser, Tesseract, Importalgorithmus,
Duplikatprüfung, Garmin, Datenbank, Edge Functions und beide PEKI-Automatik-Schalter. Kein Live-Wiederholungszähler.
Neue Stile liegen in `src/features/camera/camera.css` und `src/features/import/import.css` und werden nur mit den
lazy geladenen Kamera- bzw. Import-Chunks geladen.

### Navigation (verbindlicher Designentscheid 8.4c)

| Bisher (8.2–8.4b) | Funktion | Neu (8.4c) | Status | Prüfung |
|---|---|---|---|---|
| Bottom-Nav 6 Punkte inkl. „Menü“ | Hauptnavigation mobil | 5 gleich breite Punkte: Start · Aktivität · **CP** (exakt Mitte) · Feed · Ranking; Safe Areas links/rechts/unten | ✅ | Unit:navigation, E2E:auth-navigation, cp-redesign |
| Bottom-Nav „Menü“ | Menü, Einstellungen, FAQ, Avatar, Fortschritt | Hamburger-Knopf oben rechts direkt neben der Glocke (`cp-menu-button`, `aria-label` „Menü“, `aria-current` und Akzentfarbe auf allen Menüseiten) | ✅ | E2E:auth-navigation, cp-redesign |
| aktiver Zustand | genau ein aktiver Eintrag | genau ein aktiver Eintrag über Bottom-Nav **und** Hamburger; `/import` bleibt bei „Aktivität“ | ✅ | Unit:navigation, cp-redesign |
| Desktop-Seitenleiste | Hauptpunkte + Unterseiten | 5 Hauptpunkte wie mobil, darunter „Mehr“: Menü, Avatar, Fortschritt, Import, FAQ, Einstellungen; Hamburger auch in der Desktop-Kopfzeile | ✅ | cp-redesign |
| MenuPage | alle Menüfunktionen | unverändert, erreichbar über Hamburger, Seitenleiste und `/menu` | ♻️ | cp-redesign |

### Kamera-Training (`ExerciseCamera`)

| Bisher | Funktion | Neu (8.4c) | Status | Prüfung |
|---|---|---|---|---|
| Dialog mit Fliesstext | Rahmen | bildschirmfüllend auf dem Handy (Safe Areas), zentriertes Panel auf dem Desktop; Kopf: Schliessen · Titel + Übung · Hilfe | ✅ | E2E:capture-import |
| Textknöpfe | Übungswahl (4) | 4 Kacheln mit Icons, `aria-pressed`; Vorauswahl aus der Erfassen-Kachel | ✅ | E2E:capture-import, activity-exp |
| Vorschau 4:3 | Kameravorschau, Führungsrahmen | Vorschau füllt den freien Platz; Status-Chips (Aufnahme mit Zeit, Countdown, erkannte Perspektive) und kompakte Körper-Statuszeile über dem Bild | ✅ | E2E:capture-import, Manuell |
| Hinweisblöcke | Aufstellung, Abstand, Licht, Datenschutz, Grenzen, Pose-Engine | Hilfe-Symbol öffnet „Aufnahmehinweise“ (Bottom-Sheet) mit allen bisherigen Texten | ✅ | E2E:activity-exp, capture-import |
| Kontrollkästchen | Diagnose- & Replay-Modus | im Hilfe-Sheet; aktiver Modus als Badge „Diagnose · keine EXP“ im Kopf | ✅ | E2E:activity-exp |
| Knöpfe | Kamera wählen, aktivieren, neu laden, Start mit Countdown, Countdown abbrechen | Kamerawahl kompakt, grosser Startknopf, grosse Countdown-Zahl | ✅ | E2E:activity-exp |
| Knöpfe | Satz beenden, Sitzung abbrechen | runder Stopp-Knopf in der Mitte, Abbrechen links | ✅ | E2E:activity-exp |
| Live-Hinweis | Bewegungsstatus, Plank-Status, „Gerät zu langsam“ | kompakte Statuskarte während der Aufnahme; **keine Zahl** (geprüft) | ✅ | E2E:activity-exp |
| Fehlermeldungen | Berechtigung, Kamera belegt, Hintergrund, Engine-Fehler | weiterhin sofort sichtbar (`role="alert"`), Wiederholen-Knopf | ✅ | E2E:capture-import |
| Selbsteingabe | Schätzung vor dem Ergebnis, Grenzen 1–500 bzw. 0,1–90 s | „Satz beendet“ mit grossem Zahlenfeld; erkannter Wert bleibt bis zum Vergleich verborgen | ✅ | E2E:activity-exp |
| Ergebnis | erkannt vs. Angabe, 10-%-Prüfung, Warnungen, EXP-Vorschau, Bestätigen, Wiederholen | Status-Kopf (bestätigt/nicht bestätigt), zwei Zahlenkarten, EXP-Banner, Bestätigen; Konfidenz, Tracking-Qualität und Plank-Hinweise unter „Erkennungsdetails“ | ✅ | E2E:activity-exp |
| Diagnose | Ergebnis ohne EXP, Perspektive, 3D-Anteil, Export mit Zustimmung, Replay | unverändert vorhanden, CP-Karten | ♻️ | E2E:activity-exp, Manuell |

### Nose Counter

| Funktion | Neu (8.4c) | Status | Prüfung |
|---|---|---|---|
| Start, Nasentipp mit Sperrzeit, Rückgängig, Zurücksetzen, Beenden, Prüfen, Weiterzählen, Speichern, EXP-Regeln | CP-Karten, Icon-Kopf, Zeit unter der Zahl, bildschirmfüllend auf dem Handy | ✅ | E2E:capture-import, activity-exp |

### Screenshot-Import / OCR

| Bisher | Funktion | Neu (8.4c) | Status | Prüfung |
|---|---|---|---|---|
| – | Ablauf | Schrittanzeige Screenshot · Erkennen · Prüfen & bestätigen (`aria-current="step"`) | 🧩 | E2E:capture-import |
| Upload-Feld | Auswahl, Ziehen, Formate, 15 MB | grösseres Upload-Feld; nach dem Speichern sofort wieder verfügbar | ✅ | E2E:capture-import, Unit:importReviewUi |
| Dateikarte | Vorschau, Name, Grösse, Entfernen | unverändert, CP-Karte | ♻️ | Unit:importReviewUi |
| Analyseknopf + Balken | Fortschritt, Abbrechen | Fortschrittsbalken mit Phase und Prozent, Abbrechen | ✅ | E2E:capture-import |
| Formular | erkannte Werte | neue Vorschau „Erkannte Werte“: Typ, Datum, Quelle, OCR-Konfidenz, Distanz, Dauer, Pace, Puls als Zahlen; unsichere Werte markiert | 🧩 | E2E:capture-import |
| Formular | Korrektur aller Felder, Schrittquelle | unverändert; unsichere Felder gelb hervorgehoben | ✅ | E2E:capture-import, Unit:importReviewUi |
| Bestätigung | Prüfbestätigung, Duplikatsperre, Zukunftsdatum, Pflichtfelder | unverändert | ♻️ | Unit:importReviewUi, screenshotDuplicateGuard, E2E:activity-exp |
| – | Import abbrechen | Knopf „Import abbrechen“ neben „Aktivität bestätigen“ | 🧩 | E2E:capture-import |
| Statuszeile | Ergebnis | Ergebniskarte „Aktivität importiert“ + Link zu den Aktivitäten; EXP wie bisher als Server-Toast | ✅ | E2E:capture-import |
| Fehlerbox | OCR-Fehler, erneut versuchen, manuelle Eingabe | Fehlerkarte mit Icon; „OCR erneut versuchen“; „Angaben manuell eingeben“ | ✅ | E2E:capture-import, Unit:importReviewUi |
| Diagnose | OCR-Diagnose + Kopieren | unverändert (aufklappbar) | ♻️ | Unit:ocr* |
| Seitenleiste „Verbundene Apps“ | Garmin Connect als „Health API · geplant / BALD“ (**irreführend**) | Garmin Connect „Verfügbar“ als persönliche Verbindung, Link `/settings#garmin`; Apple Health und Strava weiter „geplant“ | ✅ | E2E:capture-import |

**Entfernte Texte (geprüft, ohne Funktion):** Import-Eyebrows und Slogans („BRING IT ALL TOGETHER“, „Your effort,
imported.“, „From screenshot to XP.“, „Your fitness toolkit“), der Satz „Direct connections are on the roadmap“
(falsch für Garmin) und der Kamera-Eyebrow „ON-DEVICE EXERCISE RECOGNITION“.

**Offen:** In der Einrichtungsphase der Kamera wird die Pose noch nicht ausgewertet (die Analyse-Schleife startet
erst mit der Aufnahme, Code seit Phase 6.1). Die Statuszeile zeigt vor dem Start deshalb nur den Ausgangstext,
und die Perspektiven-Anzeige erscheint nicht. Behebung betrifft die Kameraschleife und wurde gemäss Auftrag nicht
vorgenommen. OCR-Phasennamen im Diagnosebereich bleiben englisch (Parser-Ausgabe). Kamera-Abnahme 6.23 bleibt
**WAITING**.

## 17. Phase 8.4d – Design-Feinschliff und Textreduktion

Basis: PR-Head `d6e1dc8` (Phase 8.4c). Reiner UI/UX-Feinschliff. **Keine Funktion entfällt.** Unverändert:
EXP- und Levelsystem, Plangenerierung und Trainingsalgorithmen, adaptive Änderungen samt Sicherheitsmechanismen,
Prognosemodelle und Voraussetzungen (alle Schwellen unverändert, nur kürzer formuliert), Garmin, Kamera- und
OCR-Logik, Nutzer- und Trainingsdaten, Sitzungs- und Kontosicherheit, beide PEKI-Automatik-Schalter. Keine
Migrationen, Edge-Deployments oder neuen Abhängigkeiten.

### Messung Text und Seitenhöhe (Marathonplan, 390 px, DE)

Synthetischer 20-Wochen-Plan „Zürich Marathon“ (Woche 7, 100 Tage bis zum Rennen, Läufe mit Rückmeldung),
gemessen mit `tests/tools/cp-screenshots.mjs … polish` (sichtbarer Text und `scrollHeight` des aktiven Bereichs;
aufgeklappte Info-Texte zählen nicht).

| Bereich | Zeichen vorher → nachher | Wörter | Höhe (px) |
|---|---|---|---|
| Übersicht | 946 → 792 (−16 %) | 170 → 145 | 1’643 → 1’422 (−13 %) |
| Plan (Woche 7) | 996 → 757 (−24 %) | 169 → 121 | 2’632 → 1’636 (−38 %) |
| Analyse | 1’492 → 1’026 (−31 %) | 228 → 174 | 2’384 → 1’986 (−17 %) |
| Prognosen ohne Ergebnis | 1’324 → 1’166 (−12 %) | 170 → 175 | 1’818 → 1’647 (−9 %) |
| Prognosen mit Ergebnissen | 887 → 752 (−15 %) | 109 → 91 | 1’480 → 1’333 (−10 %) |
| Adaptiv, Automatik aus | 594 → 459 (−23 %) | 69 → 52 | 1’021 → 912 (−11 %) |
| Adaptiv, Automatik ein | 658 → 438 (−33 %) | 73 → 46 | 1’074 → 912 (−15 %) |
| **Summe 5 Bereiche** | **5’352 → 4’200 (−22 %)** | 806 → 667 | **9’498 → 7’603 (−20 %)** |

### Gemeinsame Bausteine (`src/components/cp/ui.tsx`)

| Baustein | Funktion | Prüfung |
|---|---|---|
| `CpTabs` | Pfeiltasten links/rechts (mit Umlauf), Pos1/Ende, „roving tabindex“ (nur der aktive Reiter ist in der Tab-Reihenfolge) | E2E:cp-areas (8.4d) |
| `CpInfo` | Info-Symbol (`details`/`summary`, beschriftet) für Methodik- und Erklärtexte | E2E:cp-areas |
| `CpSwitch` | zugänglicher Schalter (`input type=checkbox role=switch`) mit Beschriftung; ersetzt die Checkbox im adaptiven Coach | E2E:cp-areas, peki |

### CP-Coach (Marathonplan)

| Bereich | Vorher (8.4c) | Neu (8.4d) | Status | Prüfung |
|---|---|---|---|---|
| Übersicht | Rennkarte mit Ziel, Countdown, 4 Kennzahlen; nächste Einheit mit Zwecksatz; Wochenkarte „Woche x von y“ + Datumszeilen; Coach-Text ungekürzt | Rennkarte: Zielzeit/Zielpace nur wenn gesetzt, Phase + Planwoche in einer Zeile, Fortschritt; nächste Einheit mit Tag/Datum, Last und RPE; Woche mit Datumsbereich, Punkten, Einheiten- und km-Summe, kompakter Liste; Coach Peki: höchstens 2 Sätze sichtbar, Rest unter „Mehr“ | ✅ | E2E:cp-areas |
| Plan | Tageskarten mit Phase, Beschreibung, Knöpfen untereinander; Ruhetage gleich gross; Zusammenfassung als Fliesstext | Plankennzahlen als Chips; Wochenkopf „Woche N“ + „Jetzt“, Pfeilknöpfe und „Aktuelle Woche“; Wochenfokus hinter Info; Tageskarten einzeilig (Punkt, Titel, Distanz, RPE/Pace, Status ✓/✕); Ruhetage einzeilig; Beschreibung eingeklappt („Details“); Rückmeldung, Garmin-Verknüpfung, „Verpasst“ und Rückgängig unverändert | ✅ | E2E:cp-areas, peki |
| Analyse | Erklärtext vor den Zahlen | Kennzahlen (Läufe, ausgeschlossen, aktive Wochen, längster Lauf) und Wochenbalken zuerst; Trends als Pfeile; Zählregeln hinter Info; Pace-Voraussetzungen als Checkliste mit Zähler | ✅ | E2E:cp-areas, Unit:pekiDisplay |
| Prognosen | lange Voraussetzungstexte pro Karte | 4 Karten mit grosser Zeit; je Karte kurzer Status „{Grund} · {n} offen“; eine gemeinsame Checkliste (✓/✗, Fortschritt, „Hinzufügen“ öffnet das Ergebnisformular); Legende Aktuelle Schätzung / Rennprognose / Zielzeit getrennt | ✅ | E2E:cp-areas (8.4d), Unit:pekiPlanFinalization |
| Adaptiv | Fliesstext + Checkbox | Statuszeilen Serverfreigabe und persönliche Einstellung getrennt (Punkt + Ein/Aus); CP-Schalter; Erklärung hinter Info; Simulation, Verlauf, Gründe und Rückgängig unverändert | ✅ | E2E:cp-areas, peki |

### Kamera und Import

| Vorher | Neu (8.4d) | Status | Prüfung |
|---|---|---|---|
| „Nicht bestätigt · review“ | „Nicht bestätigt“ | ✅ | E2E:activity-exp |
| „Voraussichtliche Belohnung“ | „Geschätzte EXP“ | ✅ | – |
| „Satz beenden und analysieren“ | „Satz beenden“ (Nose Counter einheitlich „Satz starten/beenden“) | ✅ | E2E:activity-exp |
| langer Hinweis während der Aufnahme | „Dein Ergebnis bleibt verborgen, bis du deine Schätzung eingibst.“ | ✅ | – |
| 6 lange Aufnahmetipps + Grenzen + Diagnose | 5 Kurztipps; Details, Grenzen, Datenschutz, Diagnosemodus und Engine-Status unter „Details, Grenzen und Datenschutz“ | ✅ | E2E:activity-exp |
| „No reliable pose was detected“ vor Beginn der Auswertung | „Bring dich in Position. Die Prüfung startet mit dem Countdown.“ (nur Anzeige; Kameraschleife unverändert) | ✅ | E2E:activity-exp |
| nativer Dateiknopf „Choose File“ (Replay) / per Tastatur nicht erreichbares Upload-Feld (Import) | lokalisierter Knopf „Datei auswählen“ + Dateiname; Eingabefeld visuell versteckt, aber fokussierbar und beschriftet; Fokusrahmen | ✅ | E2E:capture-import |
| englische OCR-Phasen („Starting OCR worker“, „worker ready“) | übersetzte Phasen („Texterkennung wird gestartet“, „Text wird gelesen · Durchgang 1 von 3“, „Texterkennung bereit“) – nur Anzeige | ✅ | – |
| „Pose-Engine“ | „Bewegungserkennung“ | ✅ | – |

### Allgemein

- Sichtbare MYLVL-Namen im PEKI-Reflexionsdialog durch CP ersetzt; englische Wochenziele (z. B. „Development“) übersetzt.
- Alte Stilregeln aus `style.css` (Wochenkopf, Zusammenfassung) überschrieben; einheitliche Überschriften- und
  Aufklapp-Schrift im CP-Coach; kein horizontales Scrollen (E2E prüft beide Sprachen).
- Navigation (5 Einträge unten, Menü neben der Glocke) unverändert.

**Offen:** Kamera-Abnahme 6.23 bleibt **WAITING**. Die Pose wird in der Einrichtungsphase weiterhin nicht
ausgewertet (Kameraschleife unverändert); die irreführende Meldung ist entfernt.

## 18. Phase 8.5 – FAQ und wissenschaftliche Wissensbibliothek

| Funktion | Umsetzung | Status | Prüfung |
|---|---|---|---|
| Zugang | Menü → „FAQ & Wissensbibliothek“, Seitenleiste „FAQ & Wissen“; Methodik im CP-Coach verlinkt zusätzlich auf `/faq?cat=training` | ✅ | knowledge, cp-areas |
| Startseite | Suche, 7 Kategorie-Karten mit Symbol und Anzahl, 4 empfohlene Artikel, Hinweis Wissenschaft/CP-Regel; keine Antworttexte | ✅ | knowledge |
| Suche | Fragen, Antworten, Titel, Artikeltext; mehrere Wörter; akzent- und bindestrichunabhängig; Löschen-Knopf; als `?q=` teilbar | ✅ | knowledge |
| Kategorien | Artikel + kompakte FAQ (aufklappbar), einzelne Antwort per `?faq=` geöffnet | ✅ | knowledge |
| Artikel | Zusammenfassung, aufklappbare Abschnitte (erster offen), Quellen mit DOI/PMID, passende Fragen, Kennzeichnung Wissenschaft/CP-Regel | ✅ | knowledge |
| EXP-Tabelle, Level-Stufen | aus `gameEngine.ts` erzeugt (12 Aktivitäten, Version 1.0.0) | ✅ | knowledge, knowledgeLibrary.test |
| DE/EN | alle Inhalte zweisprachig; Sprachwechsel wirkt sofort | ✅ | knowledge, knowledgeLibrary.test |
| Tastatur | Suche, Links und Aufklapper (Enter/Leertaste) ohne Maus bedienbar; sichtbarer Fokus | ✅ | knowledge |
| Layout | mobil einspaltig, ab 720 px zwei Spalten; kein horizontales Scrollen | ✅ | knowledge |
| Ladeverhalten | Inhalte und CSS nur im lazy `FaqPage`-Chunk; kein Backend-Aufruf | ✅ | knowledge, lazy-loading |

Umfang: 7 Kategorien, 50 FAQ (7/8/7/7/8/7/6), 15 Artikel (10 Wissenschaft & CP-Regel, 5 reine CP-Regel),
25 zitierte Quellen (alle aus dem geprüften PEKI-Register, keine neuen). Der Sprechtest ist als Praxishilfe ohne
geprüfte Quelle markiert. Unverändert: EXP, Level, Trainings- und Prognosemodelle, adaptiver Coach,
Kameraerkennung, OCR, Garmin, Nutzerdaten, Sicherheitsmechanismen.


## 19. Phase 9.4a – Responsive Layout und Home

| Funktion vorher (Home) | Nach 9.4a | Status |
|---|---|---|
| Avatar-Karte mit EXP, Level, Figur, Coach Peki, Avatar bearbeiten | eingebetteter Avatarbereich ohne Karte; EXP und Balken oben, Name und Level unten; Link «Avatar bearbeiten» und «Fortschritt ansehen» bleiben | ✅ |
| Button «Aktivität erfassen» | entfernt; Erfassen über «Aktivitäten» (Navigation unten) → «Aktivität erfassen» | ✅ erreichbar |
| Liste «Letzte Aktivität» | ersetzt durch kompakte Karte «Letzter Lauf» (nur echte Läufe, sonst keine Karte); alle Aktivitäten unter «Alle ansehen» → `/activities` | ✅ erreichbar |
| Nächstes Training (alle Zustände) | unverändert, Reihenfolge nach dem letzten Lauf | ♻️ |
| Diese Woche (Tage, Wochenziel, heute) | Woche nach Europe/Zurich wie die Aktivitätenseite; Wochenziel nur «n/5» (Screenreader-Text mit Einheit) | ✅ |
| Tagesaufgabe (Konzept) | unverändert am Ende | ♻️ |

Global: mobiler Seitenrand 12 px (vorher wirksam 32 px), Kartenpolster 12 px, Safe Areas berücksichtigt, Desktop
weiterhin max. 1120 px. Keine Fachlogik geändert.

## 20. Phase 9.4b – Aktivitäten-Redesign

Ersetzt die Zugriffswege aus Abschnitt 4; alle Funktionen bleiben erreichbar.

| Funktion vorher (`/activities`) | Nach 9.4b | Status | Prüfung |
|---|---|---|---|
| Button «Erfassen» + Link «Screenshot-Import» nebeneinander | «Aktivität erfassen», darunter «Screenshot-Import», volle Sektionsbreite (ab 620 px nebeneinander); gleicher Dialog bzw. `/import` | ✅ | E2E:activities, activity-exp, lazy-loading |
| Typ-Chips (Einfachauswahl, horizontal) | Dropdown mit Checkboxen: mehrere Typen, «Alle Aktivitäten», «Filter zurücksetzen»; Symbol + Name je Typ | ✅ | E2E:activities, Unit:activityDays |
| Quelle, Zeitraum | unverändert, in derselben Filtersektion, gleiche Breite | ♻️ | E2E:activities, cp-redesign, session-switch |
| Wochennavigation im Seitenkopf | über der Wochenstatistik, gleiche Breite wie Statistik und Tagesleiste | ✅ | E2E:activities, cp-redesign |
| Liste aller Aktivitäten der Woche | Tagesleiste Mo–So (Wochentag, Datum, Markierung, Auswahl); Liste nur des gewählten Tags, Leerzustand bei leerem Tag | ✅ | E2E:activities, cp-redesign, home |
| Zeiträume 7 T / 30 T / Alle | unverändert als Listenansicht des ganzen Zeitraums | ♻️ | E2E:activities, app-resilience, session-switch |
| Aufklappbare Garmin-Details in der Zeile | im Detaildialog als Kacheln und Balken (Timer/in Bewegung/verstrichen, Ø/max. Puls, Höhenmeter, Kadenz, Datenqualität) | ✅ | E2E:activities, Unit:displayFormat |
| Detaildialog (Kennzahlen als Liste) | Kacheln, Balken, Herkunft, Verknüpfung/Duplikat, EXP-Block; nur erfasste Werte | ✅ | E2E:activities, cp-redesign |
| EXP-Anzeige «+0 EXP» / «Historie · keine EXP» | nur gebuchte EXP: «+n EXP»; sonst «Keine EXP», bei Garmin «Historie · keine EXP» bzw. «Garmin · keine EXP»; Status in Klartext | ✅ | E2E:activities, Unit:activityDays |
| EXP-Buchung, Garmin-Abgleich, Duplikatlogik | unverändert (nur gelesen) | ♻️ | Unit:exp*, garminActivityAwards |

## 21. Phase 9.5b – Einheitliches UI/UX-Fundament

Nur Darstellung; Funktionen, EXP-Berechnung, Garmin-Sync, OCR, Kamera und PEKI-Logik unverändert. Spezifikation:
[`CP_DESIGN_SYSTEM.md`](CP_DESIGN_SYSTEM.md).

| Funktion vorher | Nach 9.5b | Status | Prüfung |
|---|---|---|---|
| ~40 rohe Schriftgrössen in den CP-Stylesheets | 12 Typografie-Tokens, Zeilenhöhen- und Gewichts-Tokens | ♻️ | Unit:uiFoundation95b, E2E:home/cp-redesign (Clipping) |
| `button.cp-cta` (CP-Übersicht «Nächste Einheit», «Plan erstellen», Home «Zur Einheit») | `CpButton` / `CpButtonLink` (primary, lg); gleiche Ziele und Handler | ♻️ | E2E:peki, cp-areas, home, cp-redesign |
| Kamera-Ergebnis «Geschätzte EXP» in Coral, FAQ-Kategorie EXP in Gold | Mint | ✅ | Unit:uiFoundation95b |
| Dauerformat in Listen, Plan, Fortschritt je Seite eigen | zentral `formatShortDuration` (`34 min`, `1 h 05 min`); Detail weiterhin `formatDurationClock` (HH:MM:SS) | ♻️ | Unit:uiFoundation95b, E2E:activities |
| Garmin-Sperrgründe und EXP-Modus englisch in DE | übersetzt (DE/EN), Modus über `GARMIN_SYNC_EXP_MODE_LABELS` | ✅ | Unit:uiFoundation95b, E2E:garmin-pwa |
| «Cloud profile for …» fest codiert | `tFormat`, übersetzt | ✅ | Unit:uiFoundation95b |
| doppelte Katalogschlüssel (DE 153, EN 136 Zeilen) | entfernt, Laufzeitwerte identisch | ♻️ | Unit:uiFoundation95b, i18n |
| «PEKI» sichtbar, «Erfahrungssystem» | «Coach Peki» / «CP», «EXP-System» | ✅ | Unit:uiFoundation95b, E2E:cp-areas, peki, session-security, cp-redesign |
| Screenshot-Werkzeug `all` brach ab | Selektor korrigiert, neuer Modus `audit` (18 Ansichten DE/EN @390 px + Layoutprüfung 320/375/430/1440) | ✅ | `tests/tools/cp-screenshots.mjs audit` |
| CP-Bereichsreiter bei 320 px: «Prognosen» 2 px abgeschnitten; Einstellungen 320 px: Garmin-EXP-Sicherheitsstatus 6 px horizontaler Überlauf (beides schon vor 9.5b, vom neuen Audit-Modus gefunden) | Reiterabstand/Laufweite unter 340 px, Kopfzeile des Sicherheitsstatus umbrechend | ✅ | `cp-screenshots.mjs audit` (0 Befunde) |

## 22. Phase 9.5c – Header, Menü und Navigation

Nur Darstellung; Navigation, Routen, Garmin-Sync, EXP und PEKI unverändert.

| Funktion vorher | Nach 9.5c | Status | Prüfung |
|---|---|---|---|
| Header mobil: Logo «CP», Serie «–» (Konzept), Glocke deaktiviert, Menü; kein Seitentitel, Datum nur ab 391 px | Logo «CP», Seitentitel über dem Datum (alle Breiten), Menü oben rechts; Serie und Glocke vollständig ausgeblendet (PO-Entscheid); oberer Safe-Area-Abstand; unter 340 px nur das Logo als Marke | ✅ | E2E:header-menu (320/375/390/430, DE/EN), cp-redesign, Unit:navigation95c |
| Header Desktop: Datum, Titel, Serie, Glocke, Menü | Titel über Datum, Menü | ♻️ | E2E:cp-redesign, lazy-loading (Breadcrumb) |
| Menü-Zeile Garmin: «Verbindung, Synchronisierung und Importverwaltung» | Verbindungsstatus (Verbunden / Nicht verbunden / Letzter Sync fehlgeschlagen / Status nicht verfügbar) und letzter erfolgreicher Sync; Link wie bisher zu `/settings#garmin`, kein Sync-Knopf. Daten: eigene `garmin_sync_state`-Zeile im bestehenden Profil-Ladevorgang (RLS, optional), keine Edge-Function-Abfrage | ✅ | E2E:header-menu (kein `garmin-personal`-Aufruf), Unit:navigation95c |
| Menü-Icons: «Benachrichtigungen» und «Alle Einstellungen» beide Zahnrad, «Anmelden» mit Abmelde-Symbol | Glocke für Benachrichtigungen, Anmelde-Symbol für «Anmelden»; jedes Symbol einmal | ✅ | E2E:header-menu, Unit:navigation95c |
| Bottom-Navigation: 5 Einträge, CP Mitte, «Start» | unverändert; aktiver Eintrag (Coral, Markierung) jetzt per Test abgesichert, «Start»/«Home» | ♻️ | E2E:header-menu, cp-redesign, auth-navigation |
| Uhrzeitabhängige E2E (Aktivitätsdetail, Garmin-Buchungsstatus; Datums-Tests 23–24 Uhr UTC) | feste Testzeit 12:00 Europe/Zurich (`zurichNoonAnchor`, `pinClock`), `localDay()` rechnet im Zürich-Kalendertag; keine Assertion abgeschwächt, kein Test übersprungen | ✅ | E2E:activities, garmin-exp-awards, Unit:navigation95c |

## 23. Phase 9.5d – Home und Aktivitäten

Nur Darstellung und Navigation; EXP-Berechnung, Garmin-Sync, Buchungsstatus, Duplikatbehandlung, OCR, Kamera und
PEKI-Logik unverändert. Avatarbereich (EXP-Balken oben, Name/Level unten) und Reihenfolge der Home-Bereiche bleiben.

| Funktion vorher | Nach 9.5d | Status | Prüfung |
|---|---|---|---|
| Home-Wochenkarte: Punkte, 3 Kennzahlen, Wochenziel-Balken, Zeile «Heute: +EXP · Dauer · n Aktivitäten», Zeile «Noch n Tage bis zum Ziel», Tageschallenge (Konzept) | Punkte, 3 Kennzahlen (Wochenziel weiterhin `n/5`, bei erreichtem Ziel in Mint), heutige EXP als «+n» unter dem heutigen Punkt (Tooltip/Screenreader mit Datum und EXP), Tageschallenge (Konzept); Heute-, Restziel-Zeile und zweiter Balken entfernt | ♻️ | E2E:home-activities-95d, home, cp-redesign; Unit:homeActivities95d |
| Home-CTA «Los geht's · Last» → `/peki` (CP-Übersicht) | → `/peki?view=plan&workout=<id>`: CP öffnet den Plan in der Woche der Einheit, hebt sie hervor (Coral-Rahmen), klappt ihre Details auf und scrollt hin; der Parameter wird danach entfernt. «CP öffnen» führt weiter zur Übersicht. Planlogik unverändert | ✅ | E2E:home-activities-95d, cp-redesign |
| H7 «fast Level 5»-Markierung (Audit-Vorschlag P3) | nicht umgesetzt: Level-Up-Effekte bleiben laut PO Phase 10 vorbehalten | ⏸ | – |
| Aktivitäten: drei Filterfelder (Typ, Quelle, Zeitraum) immer sichtbar über der Woche | Woche zuerst; darunter eine einklappbare Zeile «Filter» mit Anzahl aktiver Filter und Kurzfassung (z. B. «2 Aktivitätsarten · Kamera · 30 Tage»); aufgeklappt dieselben Felder, Mehrfachauswahl, Kombination, «Filter zurücksetzen» und Zeitraum-Verhalten unverändert; Tastatur (`aria-expanded`/`aria-controls`) | ♻️ | E2E:home-activities-95d, activities, cp-redesign, session-switch, app-resilience |
| Aktivitätsdetail: Hinweis «Nur erfasste Werte … Herzfrequenzzonen, Splits und Strecken sind nicht verfügbar» bei jeder Aktivität offen | hinter Info-Element «Zu den angezeigten Werten» (aufklappbar, Tastatur); Kacheln, Balken, Herkunft, Garmin-Buchungsstatus und Dauer `HH:MM:SS` unverändert | ♻️ | E2E:home-activities-95d, activities, cp-redesign |
| Erfassen-Dialog: Kacheln **und** Dropdown «Aktivitätstyp» mit demselben Inhalt | nur Kacheln mit eindeutigen Icons als native Radiogruppe (eine Tab-Position, Pfeiltasten, Name «Ausdauer & Kraft · Aktivitätstyp»); Dropdown entfernt; Speichern, Validierung, Kamera und Nasenzähler unverändert | ✅ | E2E:home-activities-95d, cp-redesign, activity-exp, session-switch |
| «Nose Counter» in der deutschen Oberfläche | «Nasenzähler» (Erfassen-Dialog, Ergebnis, Wissensbibliothek) | ✅ | Unit:homeActivities95d |
| Datumsfeld im Erfassen-Dialog: nativ, hell gerendertes Kalendersymbol | natives Feld (gleiches Eingabeverhalten, `required`) im CP-Stil: 44 px, dunkles Farbschema, Ziffern tabellarisch | ♻️ | E2E:home-activities-95d |

## 24. Phase 9.5e – CP-Übersicht und Trainingsplan

Reine UI-/UX-Arbeit. Unverändert: Trainingsengine 1.1.0 und 2.0.0 samt wissenschaftlichen Parametern, Plangenerierung,
Pace-Modell und Beobachtung (keine neue Berechnung, keine erfundenen Werte), Datenbank, EXP, Garmin-Sync, OCR, Kamera,
Secrets, Sicherungen. Scientific Engine deaktiviert; 2.x-Darstellung nur mit isolierten Testdaten geprüft.

| Funktion vorher | Nach 9.5e | Status | Prüfung |
|---|---|---|---|
| Übersicht: Wochenpunkte nur Anzeige; darunter Liste aller Einheiten der Woche | Punkte sind Umschaltknöpfe (`aria-pressed`, Tastatur); darunter Tagesdetails des gewählten Tages (Standard: heute) mit Einheiten, Distanz/Dauer, Pace oder RPE, Status | ✅ | E2E `cp-plan-95e` |
| Tagesstatus: «heute» überdeckte erledigt/verpasst/geplant | erledigt (Mint, Haken), verpasst (Kreuz), offen (Ring), frei (kleiner gedimmter Punkt); heute separat mit Coral-Ring | ✅ | dto. |
| Nächste Einheit: Karte mit Eyebrow-Zeile, Titelzeile, grossem CTA → Wochenansicht | eine Zeile (Art, Titel, Last, Pace/RPE), CTA öffnet genau diese Einheit (Woche, Hervorhebung, Details offen, gescrollt) | ✅ | dto., `cp-areas`, `home-activities-95d` |
| Plan-Kopf: Zielpace («Nicht festgelegt» ohne Wert), Spitzenumfang, Planwochen | Renndatum, Zielpace nur wenn vorhanden, Spitzenwoche; km-Balken je Planwoche (geplant/erledigt, aktuelle Woche Coral) als Wochennavigation; Planhinweise und Pace-Bereiche einklappbar in derselben Karte | ✅ | dto. |
| Plantage: Karte je Einheit mit RPE, Pace-Zone, Quelle, «Details», Rückmeldung/Verpasst immer sichtbar | eine Zeile je Einheit (Art-Farbe + Titel, Pace-Bereich, Distanz/Dauer, Status); Tippen öffnet RPE, Pace mit Quelle, Zweck, Belastung, Struktur/Segmente, Rückmeldung, Verknüpfung, Aktionen | ♻️ | `peki`, `peki-scientific`, `app-resilience`, `cp-areas` (Aktionen nach Aufklappen) |
| Ruhetage als hohe Karte | eine schmale Zeile | ✅ | Screenshots |
| Wochennavigation Text-Knopf «Aktuelle Woche» | Symbolknopf mit gleichem Namen; zusätzlich Balken antippen | ✅ | `peki` (Name unverändert) |
| Renntag-Hinweis in jeder Woche | nur in der Woche des Rennens | ✅ | E2E `cp-plan-95e` |
| «0 frühere Planversion(en) gespeichert» | nur ab einer Version, Einzahl/Mehrzahl | ✅ | dto. |
| Pace-Bereiche als Tabelle (Analyse) | einheitliche Kacheln (Plan und Analyse) aus den vorhandenen Bereichen; Zone ohne Bereich zeigt «RPE» und die fehlende Grundlage | ✅ | dto., Unit `pekiDisplay` |
| Rückmeldung, Verknüpfung (RPC / Garmin-Historie), Verpasst, Undo, Sicherheitswarnungen, Trainingssperre der nächsten Einheit, Plan-Update-Karte (2.x), Adaptive Anpassungen, Vorschau/Bestätigung | unverändert vorhanden | ✅ | bestehende E2E |

### Messung Seiten- und Inhaltshöhe (Marathonplan Woche 6/21, synthetisch)

Gemessen mit `tests/tools/cp-screenshots.mjs <out> plan95e` (gleiche Daten wie 8.4d: 20-Wochen-Plan «Zürich Marathon»,
100 Tage bis zum Rennen, Läufe mit Rückmeldung, eine verpasste Einheit). Seite = `scrollHeight` (inkl. Kopf, Reiter,
Platz für die Navigation); Inhalt = Höhe des aktiven CP-Bereichs. Vorher = main `b49a3ba`.

| Ansicht | 320 px | 375 px | 390 px | 430 px | 1440 px |
|---|---|---|---|---|---|
| Plan – Inhalt | 1’256 → 807 (−36 %) | 1’166 → 747 (−36 %) | **1’103 → 725 (−34 %)** | 1’037 → 725 (−30 %) | 878 → 711 (−19 %) |
| Plan – Seite | 1’598 → 1’149 (−28 %) | 1’476 → 1’057 (−28 %) | **1’413 → 1’035 (−27 %)** | 1’347 → 1’035 (−23 %) | 1’160 → 993 (−14 %) |
| Übersicht – Inhalt | 1’074 → 843 (−22 %) | 1’015 → 806 (−21 %) | 1’015 → 806 (−21 %) | 1’015 → 806 (−21 %) | 671 → 499 (−26 %) |
| Übersicht – Seite | 1’382 → 1’151 (−17 %) | 1’325 → 1’116 (−16 %) | 1’325 → 1’116 (−16 %) | 1’325 → 1’116 (−16 %) | 953 → 900 (−6 %) |

Ziel «mindestens 25 % weniger Höhe als die bisherige Marathonplan-Ansicht» (Referenz 390 px) erreicht: Inhalt −34 %,
Seite −27 %. Auf Desktop ist die Ersparnis kleiner, weil die alte Ansicht dort weniger umbrach.

Weitere Prüfungen: Layout-Audit `cp-screenshots.mjs audit` (36 Aufnahmen, 144 Prüfungen bei 320/375/430/1440 px, 0 Befunde);
Performance `perf-compare.mjs` (3 Läufe, main gegen Branch): Start-JS gzip 222,0 → 222,2 KB, Start-CSS 27,7 → 27,9 KB,
CP-Chunk 60,2 → 61,1 KB; Ladezeiten im Rauschbereich (langsames Profil FCP/LCP ±1–2 %).

## 25. Phase 9.5f – Analyse, Prognosen und Adaptiv

Reine UI-/UX-Arbeit. Unverändert: Trainingsengine 1.1.0 und 2.0.0 samt wissenschaftlichen Parametern, Analyse
(`analyzePekiTraining`), Pace-Modell, Prognosemodell, Adaptionsregeln, Vorschau/Bestätigung/Undo (Anfragen und Rechte),
Datenbank, EXP, Garmin-Sync, OCR, Kamera, Secrets, Sicherungen. Scientific Engine deaktiviert; 2.x-Darstellung nur mit
isolierten Testdaten (lokal im Testkontext erzeugt).

| Funktion vorher | Nach 9.5f | Status | Prüfung |
|---|---|---|---|
| Planzeile (eingeklappt) ohne Pace-Bereich: leer (Codex-P3 zu 9.5e) | Pace-Bereich, sonst die gespeicherte RPE der Einheit; nichts geschätzt | ✅ | E2E `cp-95f` DE/EN |
| Letzte Anpassung nur im Adaptiv-Bereich | Übersicht: kompakte Zeile «Letzte Anpassung · Datum Zeit», Art, vorher → nachher bzw. Anzahl Einheiten, Grund; ohne Änderung keine Karte | ✅ | dto. |
| Undo der letzten Anpassung | nur wo bereits erlaubt: automatische Anpassung nicht zurückgenommen und Plan 1.1.0 (öffnet den Verlauf an dieser Stelle, Undo-Knopf dort wie bisher, eine `revert`-Anfrage) bzw. neueste rückgängig machbare Planprüfung bei aktiver Planprüfung (springt zur Planprüfungs-Karte); Plan-Update ohne Undo; zurückgenommene Anpassung mit Hinweis «Rückgängig gemacht» | ✅ | dto. |
| Coach-Nachricht zitierte auch strukturierte Änderungsdatensätze (JSON) | nur Coach-Notizen; Änderungsdatensätze erscheinen in der C5-Zeile | ✅ | dto. |
| Analyse: 4 Kacheln, 8 Balkenzeilen (auch leer «– · 0×»), Trendkacheln, 5 Rückmeldekacheln | Kennzahlen 2×2 (nutzbare Läufe, aktive Wochen, Läufe je aktive Woche, längster Lauf), Wochen-km als Balkendiagramm (8 Wochen + laufende), Wochen ohne Läufe «keine Läufe» (nie 0 km), Trends einzeilig, Rückmeldungen in einer Zeile | ✅ | dto. |
| Analyse ohne Läufe: leere Balken und Nullkacheln | ein Leerzustand «Noch keine nutzbaren Läufe…» | ✅ | dto., `cp-areas` |
| Pace-Bereiche Analyse | Kacheln aus 9.5e, «Grundlage» als Notiz, Erklärung hinter Info | ✅ | dto. |
| Prognosen: Einleitung, Legende, 4× gleicher Status «Ergebnis nötig · n offen» | eine Statuszeile (bereit / teilweise / fehlt, Anzahl offener Voraussetzungen); Zieldistanz zuerst mit Renntag-Referenz und Zielzeit; übrige Distanzen als Zeilen; je Distanz nur «n fehlen» bzw. eigene Einschränkung; Legende hinter Info; leere Werte «–» (keine erfundene Prognose) | ✅ | dto., `cp-areas` |
| Adaptiv 1.1.0: drei Textzeilen für denselben Zustand, Schalter, Fussnote | ein Statusbanner (an / nur Vorschau / Alarm bei Fehler); Statusleiste Serverfreigabe und Plan-Engine «1.1.0 · kompatibel»; Schalter «Deine Einstellung»; letzte Anpassung; «Vorgeschlagene Änderungen · n» vorher → nachher; Erklärungen hinter Info; Verlauf aufklappbar mit Undo-Knopf | ✅ | `peki`, `session-security`, `cp-95f` |
| Adaptiv 2.0.0 | Banner «Für diesen Plan nicht verwendet»; Statusleiste automatische Prüfung (1.1.0) nicht verwendet / Planprüfung verfügbar oder nicht freigegeben / Plan-Engine 2.0.0; Knopf «Planprüfung öffnen» nur wenn verfügbar; keine 1.1.0-Anfragen | ✅ | `peki-scientific`, `cp-95f` |
| Sicherheitswarnungen, Vorschau, Bestätigung, Undo, Simulation | unverändert vorhanden | ✅ | bestehende E2E |

### Messung Inhaltshöhe (aktiver CP-Bereich, synthetisch)

`tests/tools/cp-screenshots.mjs <out> cp95f`; Vorher = PR-Head 9.5e `22918e5`. Daten: synthetischer Marathonplan mit
Läufen, Rückmeldungen und einer automatischen Anpassung (Serverfreigabe an); Leerzustände mit neuem 10-km-Plan ohne Läufe.

| Ansicht | 320 px | 375 px | 390 px | 430 px | 1440 px |
|---|---|---|---|---|---|
| Analyse | 1’798 → 1’421 (−21 %) | 1’623 → 1’239 (−24 %) | **1’594 → 1’211 (−24 %)** | 1’348 → 1’159 (−14 %) | 1’009 → 838 (−17 %) |
| Prognosen | 1’086 → 907 (−16 %) | 934 → 844 (−10 %) | **934 → 824 (−12 %)** | 925 → 820 (−11 %) | 685 → 618 (−10 %) |
| Adaptiv (mit Daten) | 611 → 639 (+5 %) | 484 → 568 (+17 %) | **484 → 568 (+17 %)** | 444 → 568 (+28 %) | 400 → 535 (+34 %) |

| Ansicht (390 px) | Vorher → Nachher |
|---|---|
| Analyse ohne Läufe | 1’219 → 593 (−51 %) |
| Prognosen ohne Ergebnis (Marathon) | 1’210 → 1’065 (−12 %) |
| Prognosen leer (neuer Plan) | 1’118 → 993 (−11 %) |
| Adaptiv Server aus / ohne Verlauf | 424 → 368 (−13 %) |
| Adaptiv 2.0.0 (isoliert) | 252 → 316 (+25 %, Statusleiste neu) |
| Übersicht mit Anpassung | 806 → 942 (+17 %, C5-Zeile neu) |
| EN: Analyse / Prognosen / Adaptiv | 1’507 → 1’150 / 892 → 840 / 425 → 549 |

Adaptiv mit Daten und die Übersicht werden höher, weil die geforderte letzte Anpassung (C5) und die getrennte Anzeige
von Serverfreigabe und Engine-Kompatibilität dazukommen; Textwiederholungen wurden dort entfernt.

Weitere Prüfungen: Layout-Audit `cp-screenshots.mjs audit` (36 Aufnahmen, 144 Prüfungen, 0 Befunde) und neue
Überlaufprüfung bei 320/375/430 px auch mit geöffneten Info-Elementen; Performance `perf-compare.mjs` (5 Läufe, 9.5e
gegen 9.5f): Start-JS gzip 222,2 → 222,7 KB, CSS gesamt gzip 38,5 → 40,1 KB, CP-Chunk 61,1 → 63,6 KB; Deep-Link `/peki`
eine Anfrage mehr (gemeinsames Lucide-Icon-Chunk `triangle-alert`, < 1 KB); Ladezeiten im Rauschbereich (langsames Profil
`/peki` LCP 2’648 → 2’664 ms, Start FCP 1’888 → 1’884 ms). Doppelte Serveranfragen: Verlauf der Anpassungen wird einmal
geladen und mit der Übersicht geteilt (E2E prüft eine GET-Anfrage, keine 1.1.0-Anfragen bei 2.x-Plänen).

## 26. Phase 9.5g – Einstellungen, Garmin, Fortschritt, Kamera, Import, FAQ

Nur Darstellung: keine Änderung an Garmin-Sync- und Buchungslogik, EXP-/Level-/Saisonberechnung, OCR, Kamera-Algorithmen,
Datenbank, Secrets oder Engines (1.1.0/2.0.0); Scientific Engine bleibt aus. Anfragen, Bestätigungen, Sperren und
Duplikatschutz der Garmin-Karte sind unverändert (gleiche Funktionen, nur neues Rendering).

| Vorher | Nachher | Status | Nachweis |
|---|---|---|---|
| Einstellungen: Alt-Kopf mit Eyebrow und Slogan, Alt-Karten, grosser Installieren-Knopf, Fussnote | `CpSubHeader` ohne Slogan; Gruppen Konto (Chip Cloud-Status, Abmelden/Anmelden) · App (Sprache, Installieren, EXP-System) · Garmin · Daten; Zeilen mit Icon, Titel, einer Erklärung; `CpButton`; Zeitzone weiterhin nicht angezeigt; keine neuen Einstellungen | ✅ | `settings-95g`, `auth-navigation`, `cp-redesign` |
| Garmin: 4 Faktenkarten, EXP-Sicherheitsstatus als eigene Karte, Erklärtexte, Lösch-Anleitung mit Secret-Namen im Hauptfluss | kompakt: Chip Verbindung, letzter erfolgreicher Sync, automatische EXP-Vergabe (aktiv seit / startet mit nächstem Sync / aus), Sync-Wirkung bzw. Sperrgrund (Alarm), letzter Fehler als Satz, Zeitraum + «Garmin jetzt synchronisieren», historische Aktivitäten (Vorschau → Auswahl → Bestätigung); «Details & Verwaltung» (einklappbar, Tastatur): Importe, Schlüsselablauf, manuelle/automatische EXP, Aktivierung, Statusprüfung, technischer Fehlercode, Trennen/Löschen | ✅ | `settings-95g`, `garmin-pwa`, `garmin-exp-awards`, `session-security` |
| Garmin: Hinweis auf Duplikatprüfung nur in der Liste | Link «n Importe brauchen eine Duplikatprüfung» öffnet die Details | ✅ | dto. |
| Hamburger-Menü Garmin-Eintrag | unverändert (Status, letzter Sync, kein Sync-Knopf) | ✅ | `header-menu` |
| Fortschritt: Slogan-Kopf, Level-Karte mit Inline-Stilen, «Diese Woche … letzte 7 UTC-Tage», «Supabase-Aktivitäten», Einzelkarten je Kennzahl, Abschnittsköpfe mit Slogans | Level und Gesamt-EXP als Hero mit Balken zum nächsten Level und «Letzte 7 Tage +n EXP» (gleiche Daten, korrekt benannt); Saison-Karte mit Chip «Saison-EXP» und Hinweis permanent ↔ saisonal; Statistik (2×2 + Wochen-/Monatstrend) in einer Karte; EXP nach Typ, letzte Aktivitäten, EXP-Journal, Meilensteine, Kosmetik, Saisonverlauf als Listenkarten; je Abschnitt genau ein Leerzustand | ✅ | `settings-95g`, `app-resilience`, `activity-exp`, `lazy-loading` |
| Fortschritt ohne aktive Saison: Hinweis «Season 01 … vorbereitet …» | «Zurzeit ist keine Saison aktiv. Deine permanenten EXP zählen weiter.» | ✅ | dto. |
| Kamera-Ergebnis: Serverhinweis als Fliesstext unter dem EXP-Banner | Hinweis hinter Info «So werden EXP berechnet» im Banner | ✅ | Screenshots, `activity-exp` |
| Import: Erklärtext unter «Verbundene Apps» | hinter Info «Warum vorerst nur Garmin?»; Apple Health/Strava bleiben als «Demnächst»-Zeilen (E2E-Vertrag) | 🟡 | `capture-import` |
| FAQ: Abschnittslabels in Versalien, «0 Artikel» | normale Schreibung; Artikelanzahl nur > 0 | ✅ | `knowledge`, `settings-95g` |

### Messung (synthetische Daten, `cp-screenshots.mjs <out> cp95g`; Vorher = PR-Head 9.5f `0b83d89`)

Garmin-Karte (Normalzustand «verbunden»), Höhe in px – **Ziel ≥ 40 % kürzer bei 390 px erreicht (DE −66 %, EN −64 %)**:

| Breite | DE | EN |
|---|---|---|
| 320 px | 1’887 → 599 (−68 %) | 1’675 → 565 (−66 %) |
| 375 px | 1’718 → 578 (−66 %) | 1’551 → 539 (−65 %) |
| **390 px** | **1’651 → 560 (−66 %)** | **1’507 → 539 (−64 %)** |
| 430 px | 1’590 → 487 (−69 %) | 1’424 → 470 (−67 %) |
| 1440 px | 1’324 → 390 (−71 %) | 1’278 → 390 (−69 %) |

| Garmin-Zustand (390 px, DE / EN) | Vorher → Nachher |
|---|---|
| nicht verbunden | 1’651 → 544 (−67 %) / 1’507 → 539 (−64 %) |
| Sync-Fehler | 1’721 → 605 (−65 %) / 1’553 → 584 (−62 %) |
| Status nicht verfügbar | 1’702 → 608 (−64 %) / 1’515 → 568 (−63 %) |
| automatische EXP aktiv | 1’651 → 581 (−65 %) / 1’531 → 560 (−63 %) |
| historische Vorschau mit Auswahl | 2’171 → 1’077 (−50 %) / 2’027 → 1’056 (−48 %) |

| Seite (Gesamthöhe px) | 320 | 375 | 390 | 430 | 1440 |
|---|---|---|---|---|---|
| Einstellungen DE | 3’361 → 1’458 (−57 %) | 3’074 → 1’437 (−53 %) | 2’989 → 1’401 (−53 %) | 2’906 → 1’260 (−57 %) | 2’133 → 1’015 (−52 %) |
| Einstellungen EN | 3’054 → 1’423 (−53 %) | 2’890 → 1’360 (−53 %) | 2’823 → 1’312 (−54 %) | 2’718 → 1’207 (−56 %) | 2’086 → 1’015 (−51 %) |
| Fortschritt DE (mit Saison) | 3’858 → 2’927 (−24 %) | 3’625 → 2’722 (−25 %) | 3’625 → 2’686 (−26 %) | 3’531 → 2’647 (−25 %) | 2’652 → 2’164 (−18 %) |
| Fortschritt EN (mit Saison) | 3’711 → 2’708 (−27 %) | 3’547 → 2’683 (−24 %) | 3’529 → 2’647 (−25 %) | 3’508 → 2’647 (−25 %) | 2’647 → 2’164 (−18 %) |

| Ansicht (390 px, DE / EN) | Vorher → Nachher |
|---|---|
| Fortschritt ohne Saison | 3’379 → 2’476 (−27 %) / 3’336 → 2’438 (−27 %) |
| Fortschritt leer (keine Aktivitäten) | 2’284 → 1’348 (−41 %) / 2’218 → 1’289 (−42 %) |
| Import | 1’011 → 945 (−7 %) / 980 → 914 (−7 %) |
| FAQ Start / Kategorie / Artikel | 1’773 → 1’785 / 1’232 → 1’244 / 1’874 → 1’880 (+1 %, grössere Abschnittstitel) |

Textmenge Einstellungen −59 % (DE 2’169 → 888 Zeichen), Fortschritt −23 %. Die Aufnahme «Sync läuft» zeigt im
Screenshot-Modus den Sperrzustand (gepinnte Uhr → Sicherheitsstatus veraltet); der laufende Sync (Knopf «Garmin wird
synchronisiert …», gesperrt, genau eine Anfrage) ist in `settings-95g` geprüft.

Weitere Prüfungen: Layout-Audit `cp-screenshots.mjs audit` (36 Aufnahmen, 144 Prüfungen, 0 Befunde); Performance
`perf-compare.mjs` (5 Läufe, 9.5f `0b83d89` gegen 9.5g): Start-JS gzip 222,7 → 223,2 KB, Start-CSS gzip 27,9 → 28,0 KB,
CSS gesamt gzip 40,1 → 43,4 KB (neue Seiten-Stylesheets Einstellungen 1,9 KB und Fortschritt 1,5 KB); Kaltstart
unverändert (langsames Profil FCP 1’888 → 1’880 ms, LCP 2’320 → 2’316 ms). Erste Navigation zu Einstellungen und
Fortschritt je zwei Anfragen mehr (Seiten-Stylesheet und gemeinsames Lucide-Icon-Chunk, je < 2 KB), langsames Profil
Einstellungen 299 → 335 ms, Fortschritt 237 → 262 ms. Garmin: beim Öffnen nur Statusabfragen (E2E prüft), keine
zusätzlichen Garmin-Anfragen, kein automatischer Sync.

## 27. Phase 9.5h – Abschluss: Codex-P3, Alt-CSS, Buttons, Inline-Stile, Reduced Motion

Nur Darstellung: keine Änderung an Trainingsengines (1.1.0/2.0.0), wissenschaftlichen Parametern, PEKI-Automatik, EXP-,
Level- und Saisonberechnung, Garmin-Sync und -Buchung, OCR- und Kamera-Algorithmen, Datenbank, Migrationen, Secrets
oder Produktionskonfiguration. Scientific Engine 2.0.0 bleibt aus. Abschlussmatrix:
[UI_UX_FINAL_MATRIX_9_5H.md](../UI_UX_FINAL_MATRIX_9_5H.md).

| Vorher | Nachher | Status | Nachweis |
|---|---|---|---|
| Import: Apple Health und Strava als zwei Zeilen «DEMNÄCHST» mit Untertiteln | eine Zeile «Weitere Apps»: Apple Health · Demnächst, Strava · Demnächst; keine Aktion, kein Verbindungsstatus | ✅ | `capture-import`, `uiFinish95h` |
| Fortschritt 9.5g: Saisonrang nur als Faktzeile | Rangblock mit aktuellem Rang, «n EXP bis Silber», flachem Mint-Balken (`seasonRankProgress`, unverändert) und «1'840 / 5'000 Saison-EXP»; höchster Rang «Höchster Saisonrang», ohne Saison kein Block | ✅ | `settings-95g` (DE/EN, 3 Fälle) |
| Alte Knöpfe (`primary-button`/`secondary-button`) in Fehlerseiten, Planerstellung, Rückmeldung, Bestwert, Simulation, Installationshilfe, Erfassen-Dialog | `CpButton`/`CpButtonLink` (gleiche Handler, Typen und Sperren; Ladezustand mit `aria-busy`) | ✅ | E2E `peki`, `app-resilience`, `activities`, `settings-95g` |
| Kamera, Nasenzähler, OCR-Import: Hauptknöpfe Mint | Coral wie alle Hauptaktionen, sichtbarer Fokusring; Struktur und Klassen unverändert (Kamera-Abnahme 6.23 offen) | ✅ | Galerie |
| Statische Inline-Stile (Konzeptseiten, Avatar, Menü, CP-Kopf, Erfassen-Dialog) | CSS-Klassen; Inline nur für Laufzeitwerte | ✅ | `uiFinish95h` |
| Reduced Motion nur für einzelne Komponenten, weiches Scrollen immer | app-weites Sicherheitsnetz; `scrollBehavior()` für programmatisches Scrollen | ✅ | `uiFinish95h` |
| `src/style.css` 3’395 Zeilen inkl. Regeln für entfernte Komponenten | 1’913 Zeilen; nur Regeln mit nachweislich nie gesetzten Klassen entfernt (statische Analyse über `src`, `shared`, `tests`, dynamische Präfixe `is-`, `cp-tone-`, `cp-button--` … ausgenommen); `cp.css` −25, `peki.css` −30, `camera.css` −2 Regeln | ✅ | Audit 0 Befunde, E2E 192/192, Galerie |
| Ungenutzte Katalogschlüssel «COMING SOON», «iOS native bridge · planned», «Activity sync · planned» | entfernt | ✅ | `tsc`, Katalogtest |

### Performance (perf-compare, 5 Läufe, Telefon 390 px; Vorher = main `b49a3ba` vor 9.5e, Nachher = PR #72 mit 9.5h)

Kumulierte Wirkung von 9.5e–9.5h:

| Kennzahl | main `b49a3ba` | PR #72 (9.5h) |
|---|---|---|
| Start-JS (gzip) | 222,0 KB | 223,1 KB (+1,1) |
| Start-CSS (gzip) | 27,7 KB | **22,6 KB (−5,1)** |
| JS gesamt / CSS gesamt (gzip) | 459,3 / 36,9 KB | 465,5 / 37,7 KB |
| Precache (Einträge / gzip) | 55 / 852 KB | 59 / 859 KB |
| Kaltstart Home, langsames Profil: FCP / LCP / bereit | 1’868 / 2’304 / 1’989 ms | 1’848 / 2’308 / 1’991 ms |
| Kaltstart Home, Übertragung | 276,8 KB | 272,7 KB |
| Deep Link `/peki` langsam: LCP / bereit, Anfragen | 2’640 / 2’690 ms, 14 | 2’668 / 2’714 ms (+1 %), 15 |
| Deep Link `/import` langsam: LCP / bereit | 2’164 / 2’431 ms | 2’144 / 2’428 ms |
| Navigation `/settings` langsam: Zeit, Anfragen | 289 ms, 2 | 324 ms, 4 (Seiten-CSS + Icon-Chunk) |
| Navigation `/progress` langsam: Zeit, Anfragen | 225 ms, 1 | 240 ms, 3 |
| Navigation `/peki` langsam: Zeit, Übertragung | 738 ms, 88 KB | 754 ms, 94 KB |

Kaltstart und Deep Links bleiben im Messrauschen (≤ ±1–2 %); Start-CSS ist durch die Alt-CSS-Bereinigung 18 % kleiner.
Die Seiten Einstellungen und Fortschritt laden seit 9.5g je ein eigenes kleines Stylesheet und ein Icon-Chunk (+2 Anfragen,
+15–35 ms im langsamen Profil, im Service-Worker-Fall ≤ 11 ms).
