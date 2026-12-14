# CP – Coach Peki: Funktionsparität (Phase 8.2)

Stand: Phase 8.2, erstes vollständiges Redesign. Basis `main` @ `ce10721`. Diese Matrix belegt, dass jede vor
Phase 8.2 vorhandene Funktion nach dem Redesign erreichbar bleibt. Die produktive Fachlogik (EXP, OCR, Kamera,
Garmin, PEKI, Saisons, Session-Sicherheit) wurde nicht verändert; geändert wurden Darstellung, Navigation und
Seitenaufteilung.

**Legende Status:** ✅ umgesetzt im CP-Stil · ♻️ unverändert übernommen, nur durch CP-Tokens umgefärbt ·
🧩 neue Teilansicht (fehlte in Stitch) · 💡 Konzept, sichtbar als „Konzept / noch nicht verfügbar“ markiert.

**Legende Prüfung:** `E2E:<Datei>` = Browser-Verhaltenstest mit Supabase-Testdouble (`tests/e2e/`),
`Unit:<Datei>` = Node-Test (`tests/`), `Manuell` = Sichtprüfung über die Screenshots (synthetische Testdaten).
`cp-redesign` steht für `tests/e2e/cp-redesign.e2e.mjs` (neu in Phase 8.2).

## 1. Navigation, Rahmen, Routen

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
| Dashboard Begrüssung | Name, Level | Home Hero | Hero: Avatar + Coach Peki, Name, „Lvl“, Gesamt-EXP | ✅ | cp-redesign |
| `LevelCard` | Levelfortschritt | EXP-Balken | Fortschrittsbalken mit verbleibenden EXP, Link „Fortschritt ansehen“ | ✅ | cp-redesign |
| Wochenziel 5 aktive Tage | Wochenziel | Wochenpunkte | Wochenpunkte + „x/5 aktive Tage“ (unveränderte Regel) | ✅ | cp-redesign |
| Heute-Zeile | heutige EXP/Dauer/Anzahl | – | unverändert | ✅ | Manuell |
| Letzte Aktivitäten | Liste | „Letzte Aktivität“ | letzte 3 Aktivitäten, Link zur Übersicht | ✅ | E2E:cloud-load |
| Aktivität erfassen | Dialog | FAB / Button | Button „Aktivität erfassen“ | ✅ | E2E:activity-exp |
| – | Nächstes geplantes Training | „Nächstes Training“ | Karte aus gespeichertem PEKI-Plan (read-only), Zustände: abgemeldet, lädt, kein Plan, kein weiteres Training, Fehler | 🧩 | cp-redesign |
| – | Wochenstatistik | Stat-Kacheln | km, Einheiten, EXP der Kalenderwoche (echte Daten) | ✅ | cp-redesign |
| Fake-Diagramm, Zitat (alt) | Dekoration | – | entfernt (zeigten keine echten Daten) | – | – |
| – | Tages-Challenge, Streaks | Challenge-Karte | nur als „Konzept“ markiert | 💡 | cp-redesign |

## 3. Avatar (`/avatar`)

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| AvatarPage Formular | Name, Grösse, Gewicht, Geburtsdatum | Tab „Profil“ | Avatar-Editor → Profil | ✅ | E2E:cloud-load, cp-redesign |
| Farbwahl | Haare, Haut, Outfit | Tab „Aussehen“ | Avatar-Editor → Aussehen (gleiche Labels, `aria-pressed`) | ✅ | cp-redesign |
| Speichern + Cloud-Sync | Speichern | „Speichern“ | Button „Änderungen speichern“ (gleicher Handler) | ✅ | E2E:cloud-load |
| Saison-Belohnungen | kosmetische Belohnungen | Tab „Extras“ | Avatar-Editor → Extras (nur Anzeige, keine Münzen/Shop) | ✅ | cp-redesign |
| Fake „4 days streak“, „Trailblazer“ | Dekoration | – | entfernt | – | – |
| – | Figur | Charakter-Art | vorläufige lokale SVG-Figur, als vorläufig gekennzeichnet | 🧩 | Manuell |

## 4. Aktivitäten (`/activities`)

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| ActivitiesPage Liste | vollständiger Verlauf | Wochenansicht | Wochennavigation (KW, vor/zurück) + Zeitraum „Alle“ | ✅ | cp-redesign |
| Filter | Typ, Quelle | Chips | Typ-Chips (alle 12 Regeln + Garmin-Typen), Quelle, Zeitraum (Woche/7 T/30 T/Alle) | ✅ | cp-redesign, E2E:cloud-load |
| ActivityList | Metriken, Quellen-Badges, Validierung | Karten | unverändert; neu Detail-Dialog | ✅ | Unit:displayFormat, cp-redesign |
| Garmin-Details | Timer, Puls, Kadenz … | Detailansicht | aufklappbar + Detail-Dialog (nur erfasste Werte) | ✅ | Unit:displayFormat |
| – | Aktivitätsdetail | „Aktivitätsdetail“ | Dialog „Details: Typ“; keine erfundenen Zonen/Splits/Routen | 🧩 | cp-redesign |
| ActivityModal | manuelle Erfassung, EXP-Vorschau | „Aktivität erfassen“ | Kachelraster + gleiche Felder/Validierung | ✅ | E2E:activity-exp |
| ActivityModal | Kamera | Kamerakacheln | 4 Kacheln (Liegestütze, Kniebeugen, Sit-ups, Plank) → `ExerciseCamera` mit Vorauswahl | ✅ | E2E:activity-exp |
| ActivityModal | Nasenzähler | – | Kachel „Liegestütze · Nasenzähler (ohne Kamera)“ | ✅ | E2E:activity-exp, lazy-loading |
| Ladezustand, Fehler, leer | Zustände | – | unverändert + „Alle Aktivitäten anzeigen“ bei leerer Woche | ✅ | E2E:app-resilience, cp-redesign |
| EXP-Regeln, Tageslimits, Duplikate | Server | – | unverändert (keine Änderung an `shared/domain`, Edge Functions) | ♻️ | Unit:exp*, E2E:activity-exp |

## 5. Screenshot-Import / OCR (`/import`)

| Bisher | Funktion | Stitch | Neuer Zugriffsweg | Status | Prüfung |
|---|---|---|---|---|---|
| ImportPage | Upload, Vorschau, Formate/Limits | – (fehlt in Stitch) | Aktivität → „Screenshot-Import“, Menü → Import, `/import` | 🧩 ♻️ | E2E:activity-exp |
| ImportPage | OCR-Fortschritt, Abbrechen, Wiederholen | – | unverändert, CP-Karten/Buttons | ♻️ | E2E:activity-exp |
| ImportPage | erkannte Werte, Korrektur, Quelle | – | unverändert | ♻️ | E2E:activity-exp |
| ImportPage | Bestätigung, EXP-Vorschau, Validierung, Duplikat, Garmin-Abgleich | – | unverändert | ♻️ | E2E:activity-exp |
| ImportPage | OCR-Diagnose + Kopieren | – | unverändert | ♻️ | Unit:ocr* |

Parser und OCR-Logik: unverändert.

## 6. Kamera (Dialog)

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
| – | Ranking | „Leaderboard-Konzept“ | Navigation „Ranking“: Konzept-Badge, nur eigenes Level/EXP, Rang „–“ | 💡 | cp-redesign |

Keine Profile, Ränge, Aktivitäten Dritter; keine Datenbank, Likes, Benachrichtigungen oder Berechtigungen.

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
| – | Suche, Themen, Antworten | „FAQ & Wissensbibliothek“ | Menü → FAQ & Wissen | 🧩 | cp-redesign |

Nur dokumentierte Regeln (EXP-Berechnung und Tageslimits, manuelle Einträge ohne EXP, Saisons, Kamera,
Selbsteingabe 10 %, Coach-Anpassung, Prognose, Screenshots lokal, Garmin-Historie ohne EXP). Keine erfundenen
Boni, Challenges, ACWR oder Prognosemethoden. Die wissenschaftliche Bibliothek ist als „folgt später“ markiert.

## 13. Entfernte Texte und Dekorationen (geprüft)

Per Abgleich aller `t()`-Schlüssel zwischen `main` und Phase 8.2 entfallen nur Texte ohne Funktion: Dekor- und
Motivationstexte der alten Startseite (u. a. Aristoteles-Zitat, „Today at a glance“, „Your journey“), die fest
codierte Serie „4 day streak“ und „Trailblazer/EVERYDAY HERO“ (keine echten Daten), die funktionslosen Buttons
„Help“ und „More options“ sowie der alte Breadcrumb „My space“. Die zugehörigen Werte bleiben erhalten:
heutige EXP, Dauer und Anzahl (Home, Zeile „Heute“), Wochenziel inkl. „Noch n Tage bis zum Ziel“, Typfilter
„Alle“. Die Seitentexte von Import, Fortschritt, Einstellungen und PEKI („Your effort, imported.“ usw.) stehen
weiterhin im jeweiligen Seitenkopf.
