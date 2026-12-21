# MYLVL Master Plan – gemeinsame Source of Truth

**Dokumentstatus:** Entwurf in Draft-PR, noch nicht verbindlich auf main.  
**Stand der Erhebung:** 7. Dezember 2026  
**Geprüfter Produktions-Commit:** f59d5869825bf4d51b058d191f4cf741f4709d8d  
**Verbindlichkeit:** Tatsächliche Live-Daten, gemergte Implementierung und bestätigte Nutzeranforderungen werden getrennt von Vorschlägen und ungeprüften Annahmen dokumentiert. Dieses Dokument ändert weder Produktlogik noch Produktionsdaten.

Bis dieser Dokumentations-PR geprüft und gemergt ist, sind PROJECT_STATUS.md und die jeweilige freigegebene Nutzeranweisung die aktuell verfügbaren Referenzen. Nach dem Merge soll dieses Dokument die zentrale, ausführliche Projektquelle sein. PROJECT_STATUS.md bleibt eine kurze Momentaufnahme, README.md eine Einstiegshilfe und TECHNICAL_BACKLOG.md eine priorisierte Aufgabenliste.

## 1. Produktvision

MYLVL ist eine mobile Fitness-RPG-Anwendung. Bewegung und bestätigte Trainingsleistungen sollen nachvollziehbar in Aktivitätshistorie, EXP, permanente Charakterentwicklung und saisonalen Fortschritt einfliessen. Der Nutzer soll seine Aktivitäten selbst kontrollieren, fehlerhafte Erkennung korrigieren und grössere Änderungen ausdrücklich bestätigen können.

Langfristig soll PEKI ein wissenschaftlich fundierter, persönlicher und adaptiver Laufcoach werden. PEKI soll verfügbare Aktivitäts- und Erholungsdaten vorsichtig auswerten, Unsicherheit sichtbar machen, Quellen für Empfehlungen nennen und einen deterministischen sicheren Fallback behalten. Dieser Zielzustand ist noch nicht erreicht.

## 2. Verbindliche Nutzeranforderungen und Entscheidungen

### Bereits bestätigt

- Eine zentrale Phase-1-EXP-Engine ist wiederzuverwenden; keine zweite Berechnungslogik.
- EXP wird serverseitig berechnet und vergeben. Der Browser kann den EXP-Kontostand nicht direkt verändern.
- EXP-Transaktionen müssen idempotent und race-condition-sicher sein.
- Vorregistrierungsaktivitäten bleiben als Historie verfügbar, erhalten aber keine EXP. Die Grenze ist der tatsächliche Auth-Registrierungszeitpunkt.
- Permanente EXP werden bei Saisonwechseln nicht zurückgesetzt. Saisonfortschritt beginnt pro Season neu; freigeschaltete Belohnungen bleiben dauerhaft im Besitz.
- Keine EXP für Demoaktivitäten. Screenshot-Import muss vor einer Vergabe bestätigt werden.
- Garmin-Import bleibt owner-begrenzt und manuell ausgelöst. Es gibt keine Hintergrundsynchronisierung.
- Garmin Personal API Keys und Service-Credentials bleiben serverseitig.
- Kameraauswertung bleibt auf dem Gerät. Video-Frames werden nicht zu MYLVL hochgeladen.
- Der Nutzer bevorzugt cloudbasierte Arbeiten über GitHub, Supabase und Vercel, keine lokalen Installationen, keine zusätzlichen Projekte und keine kostenpflichtigen Dienste ohne Freigabe.
- Produktionseingriffe, Migrationen, Secret-Änderungen, EXP-Awards, Merge und Deployment benötigen die jeweils ausdrücklich erteilte Freigabe.
- Phasen dürfen nicht eigenständig umbenannt oder als abgeschlossen markiert werden. Eine neue Phase braucht separate Freigabe.
- Änderungen erfolgen in einem fokussierten Branch und Draft-PR; Merge erst nach Prüfung und ausdrücklicher Freigabe.

### Erweiterte Zielanforderungen, noch nicht abschliessend umgesetzt

- Garmin-Aktivitäten ab der Registrierungsgrenze sollen langfristig derselben serverseitigen Award-Logik folgen, ob sie historisch bereits importiert oder in einem späteren manuellen Sync gefunden wurden.
- Die aktuell getrennten manuellen/automatischen EXP-Modi und die zusätzliche automatische Aktivierungsgrenze sind technisch implementiert, stimmen aber nicht vollständig mit dieser vereinfachten Zielarchitektur überein. Das ist eine offene Produkt- und Sicherheitsanforderung; die bestehende Grenze darf nicht ohne separate Prüfung entfernt werden.
- Geplante KI-, RAG-, UI-Redesign- und RPG-Arbeiten sind nicht automatisch freigegeben, nur weil sie hier als Roadmap stehen.

## 3. Architektur

### Frontend und Hosting

- React 19, TypeScript, Vite 6, React Router 7, Tailwind CSS 4.
- Mobile-first React-PWA mit Workbox, Offline-App-Shell und Update-Benachrichtigung.
- GitHub ist Repository und CI-Plattform; Vercel hostet Preview- und Produktionsbuilds.
- Hauptnavigation: Dashboard, Avatar, Activities, Progress, Import, PEKI und Settings.

### Supabase und Backend

- Supabase Auth, PostgreSQL, RLS und Edge Functions.
- Live-Edge-Functions: award-activity v10 und garmin-personal v12; beide ACTIVE mit verify_jwt=true am Prüfdatum.
- EXP-Berechnung wird aus dem geteilten Game Engine Modul ausgeführt.
- Privilegierte Backend-Operationen nutzen eng begrenzte RPCs. Service-Role-Zugang gehört nie in Browsercode.
- Garmin Personal API ist auf den konfigurierten Owner begrenzt. Sie ist kein Mehrbenutzer-OAuth-Provider.
- PEKI-Zustand wird in einer benutzereigenen Plan-/History-Struktur gespeichert und über abgesicherte RPCs aktualisiert.

### Sicherheit und Datenhaltung

- Private Tabellen nutzen Row Level Security und owner-basierte Policies.
- Clientseitige EXP, User-IDs und Aktivitätswerte gelten nicht als vertrauenswürdiger Award-Nachweis.
- Garmin-Duplikate werden über Provider-ID und zusätzliche Matching-Prüfungen erkannt.
- Das permanente Award-Ledger bleibt als Idempotenzanker erhalten, auch bei Entfernen und erneutem Import eines Providerdatensatzes.
- Jede Migration muss effektive Tabellen- und Funktionsberechtigungen, RLS, Owner-Isolation, Transaktionsverhalten und Datenbestandsschutz prüfen.
- Produktionsmigrationen sind nicht blind anhand eines Dateinamens anzuwenden. Erst den Live-Schema- und Ledgerstand prüfen. Historische Zeitstempelabweichungen sind kein Anlass, alte Migrationen erneut auszuführen.

## 4. Funktionsinventar

| Bereich | Stand am 06.12.2026 | Einschränkungen / Abnahme |
|---|---|---|
| Dashboard und Profil | Produktiv mit Cloud-Profil, permanentem Fortschritt, Aktivitäten und Statistiken | Angezeigter Streak „4“ ist im geprüften UI fest eingetragen, keine bestätigte dynamische Streak-Berechnung |
| Avatar | Name, Haar-/Haut-/Outfitfarben, optionale Körpergrösse; stilisierte CSS-Grafik | Kein 3D-Ganzkörper, keine levelabhängigen Animationen oder umfangreiche Garderobe |
| Aktivitäten | Chronologische gemeinsame Timeline aus MYLVL-Aktivitäten und Garmin-Historie; Herkunfts-Badges und Filter sind im Code | Verknüpfte Garmin-Importe sollen in einer Zeile bleiben; komplette frische Geräteabnahme nicht Teil dieser Prüfung |
| Progress | Permanente EXP, Statistik, Saisonstatus, Reward-Katalog und Inventar | Produktion hat keine aktive Saison und 0 verdiente Kosmetikobjekte |
| Manuelle Erfassung | UI zur Aktivitätserfassung vorhanden | Quelle manual ist nicht automatisch EXP-berechtigt |
| Screenshot-Import | Browser-OCR Englisch/Deutsch, editierbare Bestätigung, Diagnose und Fehlerzustände | Keine automatische EXP vor Nutzerbestätigung; OCR ist nicht in jedem mobilen Screenshot zuverlässig |
| Schritt-Schätzung | Gemessene Werte, Kadenz, Personalisierung und Pace-Heuristik mit Herkunftskennzeichnung | Lauf-Schätzschritte sind informativ und erzeugen keine Walking-EXP |
| Kamera-Workouts | Push-ups, Squats, Sit-ups und Plank, lokale MediaPipe-Pose-Erkennung | Schätzung, keine professionelle Formbewertung; Pull-ups nicht kameragestützt |
| Nose Counter | Push-ups per Nasentipp, 2-Sekunden-Sperre | Selbstbericht, ausdrücklich vertrauensbasiert |
| Garmin | Manuelle owner-only Personal-API-Synchronisierung, Datenhistorie, Vorschau und getrennte EXP-Sicherheitsmodi | Token-Endpunkt aktuell mit HTTP 500; ein Datensatz unvollständig; Award-Ledger leer |
| PEKI | Deterministischer Laufplaner, gespeicherte Pläne, Wochenkalender, Feedback, sichere Aktivitätsverknüpfung | Keine LLM-/RAG-Integration, keine individuellen Pace-Zonen aus kürzlichen Rennen |
| Achievements / Quests | Nicht implementiert | Mögliche RPG-Erweiterungen, nicht freigegeben |
| Apple Health / Health Connect / Strava | Nicht verbunden | Keine funktionale OAuth-/Sync-Implementierung |
| Notifications / Theme / Gesamt-Lokalisierung | Teilweise UI vorhanden, aber keine vollständige Funktionsabnahme | Backlog, kein abgeschlossener Funktionsumfang |

## 5. EXP-Regeln – gemeinsame Engine V1

Version der Regeln: 1.0.0. Tagesgrenzen bedeuten Schwelle für volle Rate; darüber wird mit dem jeweiligen Diminishing-Returns-Faktor weitergerechnet. Sie sind kein harter Gesamtdeckel.

| Aktivität | Basis | Tages-Schwelle | Rate nach Schwelle | Anforderungen |
|---|---:|---:|---:|---|
| Running | 100 EXP/km | 30 km | 0,50 | Plausible Distanz, Registrierungsgrenze, Duplikatprüfung, gültige Quelle |
| Walking | 50 EXP/1’000 Schritte | 20’000 Schritte | 0,25 | Tagessteps müssen mit Lauf-Schritten abgeglichen sein |
| Cycling | 20 EXP/km | 100 km | 0,50 | Plausible Provider-/bestätigte Aktivitätsdaten |
| Swimming | 50 EXP/100 m | 5’000 m | 0,50 | Plausible Distanz und Quelle |
| Strength | 30 EXP/10 Minuten | 120 Minuten | 0,25 | Multiplikator aus aktiven kcal/Minute; falls fehlend, Basisfaktor 1 mit Hinweis |
| Yoga | 20 EXP/10 Minuten | 120 Minuten | 0,25 | Quelle und Dauer validieren |
| Pilates | 20 EXP/10 Minuten | 120 Minuten | 0,25 | Quelle und Dauer validieren |
| Push-ups | 5 EXP/Wiederholung | 100 | 0,25 | Kamera-Validierung oder bestätigter Nose Counter |
| Squats | 3 EXP/Wiederholung | 150 | 0,25 | Kamera-Validierung |
| Sit-ups | 2 EXP/Wiederholung | 150 | 0,25 | Kamera-Validierung |
| Plank | 6 EXP/10 Sekunden | 600 Sekunden | 0,25 | Kamera-Validierung |
| Pull-ups | 8 EXP/Wiederholung | 50 | 0,25 | Regel existiert, aber Kameraoberfläche unterstützt diese Übung nicht |

Engine-Normalisierung lehnt unbekannte Aktivitätstypen ab. Demo-Aktivitäten erhalten keine EXP. Walking-EXP sind ohne Steps-Reconciliation blockiert, damit Lauf-Schritte nicht doppelt belohnt werden. Die Strength-Multiplikatoren sind <3 kcal/min: 0,75, <5: 1,0, <8: 1,2, ab 8: 1,4.

### Level und Season

Permanente Level-Schwelle: 500 × (Level−1) + 25 × (Level−1) × (Level−2). Damit liegen die Schwellen bei Level 2: 500, Level 3: 1’050, Level 4: 1’650, Level 5: 2’300 und Level 6: 3’000 EXP. Permanentes Level hat kein festes Maximallevel.

Saisonregeln: 84 Tage, Level 1–50, 500 EXP je Saisonlevel; Level 50 bei 24’500 EXP. Ränge: Bronze 0, Silver 5’000, Gold 10’000, Platinum 15’000, Diamond 20’000. Permanente EXP bleiben, saisonaler Fortschritt wird pro Season neu geführt. Saisonbelohnungen bleiben im Besitz.

## 6. Screenshot, Schritte und Kamera

### OCR

Tesseract.js 6.0.1 lädt Deutsch und Englisch im Browser. Der Parser arbeitet kontextbezogen mit Labels, Einheiten und Dezimalformaten. Der Nutzer kann Felder vor Bestätigung korrigieren. Wenn ein Jahr nicht erkannt wird, wird nach ausdrücklicher Nutzeranforderung das aktuelle Jahr angenommen; daher Jahresfeld prüfen, besonders bei historischen Screenshots. Das Bild wird lokal verarbeitet; OCR darf keinen EXP-Award vor Nutzerbestätigung auslösen.

### Schritt-Schätzung

Priorität: tatsächliche Schritte, Kadenz × Bewegungsdauer, persönliche Kalibrierung, anschließend pacebasierte Schätzung. Schätzwert und Methode müssen erkennbar bleiben. Die Pace-/Körpergrößenkurve ist eine Heuristik, keine universelle biomechanische Messung. Für Laufaktivitäten gilt: keine zusätzliche Walking-EXP für Lauf-Schritte.

### Kamera

MediaPipe Pose Landmarker Lite analysiert laufende Kameraframes auf dem Gerät, ohne Video-Upload. Unterstützte Übungen: Push-ups, Squats, Sit-ups, Plank. Die serverseitige Validierung setzt mindestens 60 % Konfidenz, 12 brauchbare Frames, 65 % brauchbaren Frame-Anteil, mindestens 2 Sekunden Analyse, höchstens 90 Sekunden Aufnahme und höchstens 10 % Abweichung. Ergebnis bleibt eine Schätzung und wird nur über autorisierte Serverlogik vergütet.

Nose Counter zählt ausschließlich Push-ups, ist selbstberichtet und begrenzt Taps auf mindestens 2 Sekunden Abstand.

## 7. Garmin – aktueller Stand und Zielabweichung

### Implementiert

- Garmin Personal API als owner-only Pull-Integration.
- Manueller Sync; keine Hintergrundsynchronisierung.
- Personal API Key serverseitig in Supabase.
- Provider-ID-Idempotenz, History-Import, Duplikatmatching und Linkwiederherstellung.
- Felder: Aktivitätstyp, Startzeit, Distanz, Timer-/Elapsed-/Moving-Dauer, Herzfrequenz, Kalorien, Höhenmeter, Kadenz, Datenqualität.
- Preview und getrennte manuelle/historische sowie automatische EXP-Mechanik.
- Doppelte oder verknüpfte Garmin-Datensätze sollen in der Aktivitätstimeline nicht doppelt erscheinen.
- PEKI kann Garmin-Aktivitätshistorie als Kontext laden; das ist keine Nutzung sämtlicher Wellness-/Physiologiedaten.

### Gewünschtes Endverhalten und offene Abweichung

Gewünschte Zielanforderung: alle gültigen Aktivitäten ab der tatsächlichen Registrierung können dieselbe sichere serverseitige Award-Logik verwenden. Aktivitäten davor bleiben Historie. Bereits vergebene, duplizierte oder quellenübergreifend gematchte Aktivitäten dürfen nicht erneut vergütet werden. Die shared Game Engine, Tageslimits, Validierung und permanente Idempotenz bleiben bestehen.

Der aktuelle Code hat zusätzlich getrennte manuelle/automatische EXP-Modi und für automatische Vergabe eine einmalige Aktivierungsgrenze. Das ist nicht vollständig identisch mit der gewünschten vereinfachten Registrierung-only-Regel. Dies muss vor einer Codeänderung separat entschieden und sicherheitsgeprüft werden. Keine stillschweigende Änderung oder Entfernung der Aktivierungsgrenze.

Bereits gespeicherte Garmin-Importe können technisch ohne erneute Garmin-Tokenanfrage anhand der vorhandenen Daten und Award-Preview verarbeitet werden. Eine produktive Vergabe ist damit nicht genehmigt. Garmin-Recovery und jede produktive EXP-Gutschrift benötigen separate Freigabe.

### Produktionsproblem

Letzter erfolgreicher Sync: 3. Dezember 2026, 22:39 UTC. Aktueller letzter Fehler: garmin_token_unavailable, token_request, HTTP 500 laut UI/Statusverlauf. Garmin-Grund nicht bestätigt. Keine neuen API-Aufrufe durchführen, bis die Störung offiziell behoben oder ein sicherer, separat freigegebener Diagnoseplan beschlossen ist.

Vorherige Garmin EXP-Preview: 8 berechtigte, 5’532 geschätzte EXP, 3 Duplikate, 2 History-only. Diese Zahlen sind ein früherer Snapshot, in diesem Dokumentationsauftrag nicht erneut berechnet.

## 8. PEKI

### Produktiver Planer

PEKI ist aktuell deterministisch. Eingaben umfassen Event und Datum, Distanz, Zielzeit, Wochenkilometer, jüngsten Long Run, Lauferfahrung, Trainingstage, Fußball/andere Sporttage, Erholung/Einschränkungen und teilweise Nutzerangaben zu jüngster Leistung. Planphasen umfassen Foundation/Base, Build, Race-specific, Peak, Taper und Race Week. Wochen werden Montag–Sonntag dargestellt; gespeicherte Workouts müssen an ihrem echten Datum bleiben. Planersetzung erfordert Bestätigung; historische Pläne und abgeschlossene Workouts bleiben erhalten.

Aktivitätsverknüpfung nutzt eine abgesicherte RPC und erzeugt weder neue MYLVL-Aktivität noch EXP. Nutzerfeedback kann RPE, Erholung, Schmerzstatus und Notizen enthalten. Keine Diagnose, keine garantierte Wettkampfzeit. Aktuelle Pace-Grenze: jüngste Rennleistung wird nicht zuverlässig in individuelle Trainingstempi oder Herzfrequenzzonen überführt.

### Phase 6.10.5 – Wissenschaftliche PEKI-Wissensbasis

Das versionierte Register enthält 23 eindeutige Quellen und 17 quellengebundene Aussagen mit Evidenzgrad, Evidenzklasse und Anwendungsgrenzen. Die Quelldokumentation nennt jeweils, dass Datensatz und Abstract geprüft wurden; eine vollständige Volltextprüfung wird nicht behauptet.

Enthalten sind deterministisches Wort-/Phrasen-Retrieval auf Deutsch und Englisch sowie eine konservative, deterministische Einstufung von Trainingsdaten (trusted, context_only, unusable) nach Quelle, Qualität, Plausibilität, Aktualität und Widersprüchen. Das einklappbare PEKI-Panel zeigt repräsentative Aussagen, Evidenz und Grenzen und ist zentral für de-CH/en lokalisiert.

Die Funktion ist beratend: keine RAG-/LLM-Integration, keine Änderung des Planers oder gespeicherter Pläne, keine EXP-, Garmin- oder Datenbankänderung. Individuelle Trainingstempi, Wettkampfprognosen und quantitative Fußball-Laufbelastung sind nicht implementiert. Die physische Android-/iOS-Abnahme bleibt nach dem Deployment offen.

### Kurskorrektur und Phase 6.10.7 – deterministische Trainingsanalyse

Die PEKI-Produktvision ist ein wissenschaftlich fundierter, deterministischer und adaptiver Laufcoach, kein Chatbot. Die Chat-Vorschau aus Phase 6.10.6 wird mit dem separaten Phase-6.10.7-Arbeitsstrang aus der sichtbaren Oberfläche entfernt. Die wiederverwendbare Wissensbasis, das Retrieval, Quellenregister und die Datenqualitätsbewertung bleiben bestehen. Es gibt keine externe LLM-API und keine Übertragung von Trainingsdaten an KI-Dienste.

Phase 6.10.7 ergänzt eine rein lesende Analyse der vorhandenen Aktivitätsgeschichte und des gespeicherten PEKI-Plans: abgeschlossene Wochenumfänge, robuste Medianvergleiche von ähnlichen Läufen, Laufhäufigkeit, längste aktuelle Läufe, vorhandene Herzfrequenzmessungen, Planstatus, gespeichertes RPE-/Schmerz-/Erholungsfeedback, geplante weitere Sporttage und erfasste andere Sporteinheiten. Unvollständige, unbestätigte, unplausible, doppelte oder nicht aktuelle Läufe werden nicht als vertrauenswürdige Messgrundlage verwendet. Nicht genug Vergleichsdaten werden ausdrücklich als unzureichend markiert. Weitere Sportarten werden nur als Einheiten gezählt, nicht in eine vermeintlich vergleichbare Laufbelastung umgerechnet.

Jede Analyse bleibt beschreibend, deterministisch und quellengebunden; Wochen werden nach Europe/Zurich berechnet. Sie ändert weder gespeicherte Trainingspläne noch Aktivitäten oder EXP. Individuelle Trainingstempi, Zonen, Ermüdungs-/Verletzungsbeurteilungen, Wettkampfprognosen und automatische Plananpassungen sind ausdrücklich nicht Teil dieser Phase.

## 9. Verbindliche PEKI-Roadmap

Nummerierung dient gemeinsamer Planung und benennt keine früheren Phasen rückwirkend um. Jede Phase braucht vor Implementierung eine gesonderte Freigabe.

| Phase | Ziel | Status |
|---|---|---|
| 6.10.4.6 | Garmin-EXP-Integration | Technisch integriert, aber produktive Vergabe nicht live abgenommen; gewünschte Vereinfachung gegenüber Aktivierungsgrenze offen |
| 6.10.4.7 | Garmin Sync Recovery | BLOCKED durch Token-HTTP-500; beide fehlenden Läufe noch nicht live verifiziert importiert |
| 6.10.5 | Wissenschaftliche PEKI-Wissensdatenbank | Implementiert: 23 eindeutige Quellen/17 Claims, DE/EN-Retrieval, Datenqualität und lokalisiertes Panel; Geräteabnahme nach Deployment offen |
| 6.10.6 | PEKI-Chat-Vorschau / KI-Integration | Chat-Vorschau in Phase 6.10.7 entfernt; keine echte KI-API oder externe Datenübertragung |
| 6.10.7 | Deterministische Trainingsdatenanalyse | Read-only Analyse in separatem PR vorbereitet; individuelle Pace-Berechnung und adaptive Planänderungen bleiben offen |
| 6.10.8 | Adaptive Trainingspläne | Geplant, nicht implementiert; Änderungen am gespeicherten Plan müssen kontrolliert und bestätigt werden |
| 6.10.9 | Wettkampfprognosen | Geplant, nicht implementiert; Unsicherheit klar ausweisen, keine Erfolgsversprechen |
| 6.10.10 | PEKI-Coach-Chat | Durch die korrigierte Produktvision nicht vorgesehen; PEKI arbeitet als Hintergrundanalyse und Coach |
| 6.10.11 | Wissenschaftliche Validierung | In separatem Draft-PR auf PR #47-Basis; CI und Abnahme ausstehend |
| 6.11 | App-weites UI/UX-Redesign | Geplant, nicht implementiert |
| 7 | Avatar- und RPG-Ausbau | Geplant, nicht begonnen |

Langfristiges PEKI-Ziel: wissenschaftlich begründete, nachvollziehbare Empfehlungen; Analyse absolvierter Trainings; individuelle Trainingstempi/Zonen nur mit geeigneten Daten; Erholung/Belastung; Fußball und andere Sportarten; kontrollierte adaptive Planung; vorsichtige Wettkampfeinschätzung; Quellenangaben und deterministischer sicherer Fallback. Ein interaktiver Chatbot ist nicht erforderlich. Keine erfundenen Gesundheitsdaten, keine Diagnosen, keine Ableitung nicht verfügbarer Messwerte.

## 10. Vollständige Roadmap-Historie

| Phase | Umfang und Status | Relevante PRs |
|---|---|---|
| 1 | Zentrale EXP-Engine; abgeschlossen | Historisch vor der derzeitigen PR-Serie dokumentiert |
| 2 | Supabase-Progression, RLS, sichere Awards; produktiv | Produktionsmigrationen ab Phase-2-Schema |
| 3 | Screenshot-OCR und manueller Review; produktiv, mobile OCR bleibt geräteabhängig | Im aktuellen PR-Archiv nicht mit eigenem einzelnen PR abgebildet |
| 4–5 | Geplante Provider-/Strava-Arbeit; Strava nicht verbunden, API/Mitgliedschaft offen | Keine produktive Provider-PR |
| 6.1–6.3 | Kamera/Pose-Erkennung und Nutzerführung | PR #1–12 |
| 6.4 | Keine eigenständige, gesondert verifizierte Produktfreigabe in aktuellem Stand | Nummerierung nicht rückwirkend zuordnen |
| 6.5 | Home-Workout-Kamera | PR #14 |
| 6.6 | Stabilisierung der Kamera-Workouts | PR #15 |
| 6.7 | Exactly-once Kamera-EXP | PR #16 |
| 6.8–6.9 | Keine eigenständige, aktuelle Abnahme in main gefunden | Als Nummern nicht rückwirkend umbenennen |
| 6.10.1 | PEKI-Research und Architektur | PR #17 |
| 6.10.2 | PEKI-Plan und sichere Workout-Verknüpfung | PR #18 |
| 6.10.3 | PEKI Coaching UX und Trainingsprogression | PR #19 |
| 6.10.3.1 | Legacy Kalenderkompatibilität | PR #20 |
| 6.10.4.1–6.10.4.5 | Garmin Personal API, Diagnose/Host, Berechtigungen, Dauerparser | PR #23–30 |
| 6.10.4.6 | Garmin Aktivitäten und sichere EXP | PR #32, #34, #36 |
| 6.10.4.7 | Garmin Recovery | PR #35 dokumentiert Recovery; Status BLOCKED |
| 6.10.5+ | PEKI-Wissensbasis und folgende Zukunftsphasen | 6.10.5 im PR #37 integriert; individuelle Pace-Vorgaben, RAG/LLM und Folgephasen nicht implementiert |
| 6.11 | App-weites Redesign | Geplant, nicht implementiert |
| 7 | Avatar/RPG-Ausbau | Geplant, nicht begonnen |
| 8.2–9.1a | CP-Redesign, Charaktere, CP-Trainingscoach, Wissensbibliothek, Codex-Korrekturen; produktiv seit `bb7600b` | PR #65 |
| 9.4a | Responsive Layout und Home-Redesign (eingebetteter Avatar, letzter Lauf, Zürcher Woche) | Gemeinsamer Draft-PR Phase 9.4 (#66) |
| 9.4b | Aktivitäten-Redesign: Wochenleiste, Tagesauswahl, Mehrfachfilter, Aktivitätssymbole, grafische Trainingsdetails; Garmin-EXP nur transparent dargestellt | Gemeinsamer Draft-PR Phase 9.4 (#66) |
| 9.4c | Garmin-EXP-Vergabe: separate Analyse und Umsetzung mit Duplikatschutz; keine rückwirkende Vergabe ohne PO-Freigabe | 9.4c.1 Konzept erledigt; 9.4c.2 Umsetzung, 9.4c.4 (Tageslimit-Umdatierung, fail-closed Modus) und 9.4c.6 (Rollout-Gate G1) und 9.4c.8 (kontrollierte EXP-Wartungsphase, faire Buchung offener Reservierungen, Gates G1–G5) 9.4c.10 und 9.4c.12 (Vereinfachung: Migration nur ohne offene Reservierungen) im Draft-PR #66 ([Umsetzung](GARMIN_EXP_9_4C2_IMPLEMENTATION.md)), Migration/Deployment/Aktivierung offen |
| 9.4d | CP-Redesign: Tagesdetails in der Übersicht, kompakter Wochenplan, Pace-Kacheln, reduzierte Texte, adaptive Einstellungen | Geplant |
| 9.4e | Unabhängiges Codex-Review und gemeinsamer Produktions-Rollout | Geplant |
| 9.5b–9.5h | UI/UX-Überarbeitung nach Audit 9.5a (Fundament, Rahmen, Home/Aktivitäten, CP, Einstellungen/Garmin/Fortschritt, Abschluss mit Alt-CSS-Bereinigung und PO-Galerie); Soll-Ist-Matrix `docs/UI_UX_FINAL_MATRIX_9_5H.md` | 9.5a–9.5d.6a PR #69 (produktiv, main `b49a3ba`), 9.5e–9.5h gemeinsamer Draft-PR #72 (nicht gemergt) |
| 9.6 | Garmin Automatic Sync (Issue #73) | Geplant, nur Planung |
| 10 | Individualisierbarer Hauptavatar und Coach Peki, Character Engine, Outfits, Animationen. Verbindlich: Peki wird ebenso individualisierbar wie der Hauptavatar, inkl. eigener Outfits und Accessoires | Geplant |
| – | Native iOS-/Android-Apps, Health-Integrationen | Zurückgestellt |

## 11. Produktionscheckpoint – 06.12.2026

Read-only-Erhebung am 6. Dezember 2026:
- GitHub main: f59d5869825bf4d51b058d191f4cf741f4709d8d.
- Vercel meldet für diesen Commit Deployment erfolgreich.
- Supabase Region eu-west-1, PostgreSQL 17.11, Projekt ACTIVE_HEALTHY.
- Edge Functions: award-activity v10 ACTIVE, garmin-personal v12 ACTIVE, beide verify_jwt=true.
- Daten: 1 Konto, 1 Profil, 6 MYLVL-Aktivitäten, 6 EXP-Transaktionen, Lifetime-EXP 2’535, 13 Garmin-Importe mit 13 eindeutigen Provider-IDs, 3 Links, 0 Award-Ledger, 1 PEKI-Plan, 0 PEKI-Workout-Links.
- Garmin-Qualität: 12 complete, 1 partial. Die 12 vollständigen haben alle drei Dauerwerte; die partielle Zeile hat Moving Duration, aber keine Timer-/Elapsed-Dauer.
- Season: 0 aktive/angelegte Saisons. Konfiguration hat den Namen Season 01 – Find Your Rhythm, ist nicht enabled, Startdatum null.
- Sync lease: keine aktive Lease. Letzter Erfolg 2026-12-03 22:39 UTC; gespeicherter Fehler garmin_token_unavailable.
- EXP-Sicherheitsstatus, den die angemeldete Oberfläche nach Statusabfrage zeigte: manuell disabled, automatisch disabled, pending no, aktiviert seit not activated. Secret-Werte wurden nicht ausgelesen. Die UI meldete zugleich den Serverstatus als veraltet und sperrte deshalb den Sync; ein PWA-Update war verfügbar. Kein Sync gestartet.
- Historische Preview mit 8 berechtigten/5’532 geschätzten EXP, 3 Duplikaten und 2 History-only ist ein früherer Snapshot, nicht am 06.12. neu berechnet.

## 12. Migrationen und Drift

Die Produktionshistorie hat 16 Versionen bis 20261205021012_garmin_activity_exp_awards. Bekannte Repository-/Production-Version-Abweichungen betreffen unter anderem Screenshot Duplicate Guard, Season Lifecycle, Nose Counter, Phase 6.5 Camera, PEKI und frühe Garmin-Migrationen. Garmin Duration Fields wurde auf die bereits angewandte Version 20261203220429 angeglichen. Garmin Award Migration ist als 20261205021012 verbucht.

Vor jeder künftigen Migration: Live-Migrationsledger und Live-Schema read-only prüfen, SQL-Inhalt vergleichen, keine alten Migrationen blind ausführen, additive Änderungen bevorzugen, effektive Tabellen-/RPC-Berechtigungen und RLS im isolierten PostgreSQL/Supabase-Test bestätigen. Keine Produktionsmigration ohne konkrete Freigabe.

## 13. PR-Status und Empfehlungen

- PR #37 liefert Phase 6.10.5: 23 Quellen/17 Claims, bilingualer Abruf und Datenvertrauensbewertung. Finalen CI-/Vercel-Stand und Merge-Commit zeigt GitHub; physische Geräteabnahme bleibt manuell.
- PR #21: offen/Draft, enthält ein separates authentifiziertes PEKI-Browser-Smoke-Setup. Aktuelle main enthält stattdessen Garmin-spezifische Smoke-Tests; die PEKI-Szenarien sind daher potenziell eigenständig. Empfehlung: nicht blind mergen; Tests gegen aktuelle main-Architektur rebasen/portieren oder nach bewusster Entscheidung schliessen.
- PR #22: offen/Draft, überholter Garmin-Vorbereitungsstand und Änderungen an AGENTS/PROJECT_STATUS, die der inzwischen implementierten Garmin-Integration vorausgingen. Empfehlung: durch aktuelle Dokumentation ersetzen und nach Prüfung schliessen; nicht mergen.
- PR #31: offen/Draft, ändert ausschließlich PROJECT_STATUS.md aus einem älteren main-Basisstand. Empfehlung: die nützlichen Fakten in dieses Master-/Statusdokument übernehmen und den alten PR anschließend schliessen; nicht mergen.
- Keine dieser PRs wird durch diesen Auftrag verändert, geschlossen oder gemergt.

## 14. Offene Entscheidungen und Backlog

Priorität ist Vorschlag, außer eine Entscheidung ist als verbindlich gekennzeichnet.

| Vorschlagspriorität | Aufgabe | Status / Abnahmekriterium |
|---|---|---|
| P0-Vorschlag | Garmin Token-Endpunkt HTTP 500 | Offizielle Lösung oder belastbarer sicherer Support-Nachweis; dann ein separat freigegebener Catch-up-Sync, beide fehlenden Läufe validiert, Lease freigegeben, EXP=0 |
| P1-Vorschlag | PWA Update und EXP-Status-Freshness | Aktueller Produktionsbundle lädt; erfolgreiche Statusantwort wird innerhalb 60 Sekunden akzeptiert; bei fehlend/veraltet weiter Fail-closed |
| P1-Vorschlag | Unvollständiger Garmin-Datensatz | Nach sicherer, freigegebener Aktualisierung Werte validieren; nichts erfinden und keine Links/Awards verlieren |
| P1-Anforderung | Garmin-EXP-Historie / Auto-Modus | Gewünschte Registrierung-only-Grenze mit bestehendem Ledger, Tageslimits, Dedupe und shared Engine abgleichen; nichts aktivieren ohne Freigabe |
| P1-Anforderung | Android-Abnahme | OCR, Kamera, PWA-Update, manuelle Korrektur und Award-Bestätigung auf echtem Android-Gerät testen; CI allein reicht nicht |
| P2-Vorschlag | Dynamische Streaks | Feste Anzeige „4“ durch datenbasierte, getestete lokale Tagesfolge ersetzen |
| P2-Vorschlag | Tägliche Schritte | Apple Health oder Health Connect nur nach Providerentscheidung; Lauf-Schritte abziehen, bevor Walking-EXP berechnet wird |
| P2-Vorschlag | Pull-up-Erkennung | Erst mit eigener Abnahme; aktuelle Engine-Regel ist kein implementierter Kameraweg |
| P2-Vorschlag | Strava | API-/Mitgliedschafts-/Nutzungsbedingungen und Datenlöschungsregeln zuerst klären |
| P2-Vorschlag | Mehrsprachigkeit, Benachrichtigungen, Theme | Umfang und Produktverhalten abstimmen; Platzhalter nicht als funktional bezeichnen |
| P2-Vorschlag | Migrationstimestamp-Drift | Vollständige Historie dokumentieren; niemals zwecks Ordnung production history umschreiben |
| P2-Vorschlag | Dokumentationsdrift | README und PROJECT_STATUS mit Live-Stand synchron halten; Masterplan ist ausführlich, Statusdatei kurz |
| P2-Anforderung | Season 01 | Startdatum/Zeitzone und Aktivierung separat bestätigen |
| P3-Vorschlag | Avatar/Quests/Achievements/UI-Redesign | Erst separate Gestaltung und Abnahme; keine Vorwegnahme von Phase 7 oder 6.11 |
| Phase 9.6 (PO 20.12.2026, Issue #73) | Garmin Automatic Sync | Nur Planung: zuerst Garmin-Push-/Webhook-API prüfen, Alternative Supabase Cron; Import bei geschlossener App; bestehende EXP-, Ledger-, Duplikat- und Sicherheitslogik wiederverwenden; API-Limits, Kosten und Berechtigungen vor der Umsetzung klären; Opt-in, Kill-Switch, Pilot nur PO-Konto. Details: `docs/TECHNICAL_BACKLOG.md`. Keine Umsetzung vor Freigabe |
| Phase 14 (PO 9.5c) | CP Admin Panel | Betrieb ohne Code/Deployment verwalten: Outfits/Accessoires (Avatar und Coach Peki), Daily/Weekly/Monthly-Challenges, Events, Belohnungen und Korrekturbuchungen, Leaderboards/Saisons, Ticketing/Support, Benutzerverwaltung/Moderation, Analytics/Systemstatus, Ankündigungen, CMS für FAQ und Inhalte, Termine/Vorlagen/Duplizieren, Feature-Verwaltung, Admin-Protokoll. Vorschlag: separates Admin-Frontend, eigener Login (optional Subdomain), gemeinsame DB, serverseitige Rollen, 2FA, Audit-Log – Entscheid erst in Phase 14. Datenstrukturen der Phasen 10–13 für dynamische Inhalte auslegen. Details: `docs/TECHNICAL_BACKLOG.md`. Keine Vorarbeiten |
| Langfristig (PO 9.5c) | CP Arcade | Endless-Runner-Minigame (Spielprinzip wie Subway Surfers, eigene Welt und Grafiken) mit dem personalisierten CP-Avatar und freigeschalteten Outfits; Coins, Highscores, Gaming-Leaderboards, saisonale Welten und Events. Fitness-EXP und Gaming-Belohnungen strikt getrennt; Avatar-Technik in Phase 10 wiederverwendbar halten; 2D/3D offen. Nicht Teil der Web-App 1.0, keine Implementierung |

## 15. Entwicklungsworkflow

1. Vor jeder Phase dieses Masterdokument und aktuellen Produktionscheckpoint lesen.
2. Tatsächliche Implementierung gegen Anforderungen prüfen und Nichtwissen markieren.
3. Änderungen fokussiert auf separatem codex/-Branch durchführen.
4. Draft-PR erstellen, der nur die freigegebene Phase enthält.
5. CI und Preview am exakten PR-Commit prüfen; reale Geräteschritte getrennt kennzeichnen.
6. Abschlussbericht mit PR-Link, Commit-SHA, Tests, Grenzen und Daten-/Sicherheitsauswirkungen liefern.
7. Unabhängige Nutzerprüfung abwarten.
8. Merge erst nach ausdrücklicher Nutzerfreigabe.
9. Migration, Edge-Function-Deployment, Vercel-Production und Secrets jeweils separat kontrollieren.
10. Nach erfolgreicher Abnahme PROJECT_STATUS und dieses Masterdokument aktualisieren. Nicht freigegebene oder ungetestete Arbeit bleibt offen.

## 16. Kosten und externe Abhängigkeiten

Keine aktuellen Rechnungen oder Tarife wurden eingesehen. Bestehender Supabase-Free-Plan ist die Nutzeranforderung; zusätzliche Projekte, Upgrades und bezahlte APIs sind ohne ausdrückliche Freigabe ausgeschlossen. Garmin Personal API ist externe Abhängigkeit. Künftige Hosted LLM/RAG-Anbieter könnten wiederkehrende Kosten und Datentransfer verursachen; kein solcher Dienst ist aktiviert.

## 17. Wichtige Referenzen

- Hauptcode: App, zentrale Game Engine, shared Garmin/award modules, PEKI-Engine.
- Projektstatus: PROJECT_STATUS.md.
- Migrationen: supabase/migrations und tatsächliches Supabase-Migrationsledger.
- Garmin: docs/GARMIN_CONNECT_INTEGRATION.md und docs/PHASE_6_10_4_6_GARMIN_ACTIVITY_EXP.md.
- PEKI: docs/PEKI_TRAINING_ENGINE.md, docs/PEKI_ADAPTATION_RULES.md, docs/PEKI_RESEARCH.md, docs/PEKI_KNOWLEDGE_BASE.md auf PR #37.
- Backlog: docs/TECHNICAL_BACKLOG.md.
- Aktuelle Wissensdatenbankänderung: PR #37.


## Zweisprachigkeit – separater Arbeitsstrang

Die App-weite Internationalisierung wird in einem eigenen Branch/PR auf Basis des aktuellen main umgesetzt. Deutsch (Schweiz, `de-CH`) ist Standard; Englisch (`en`) ist jederzeit in Einstellungen umschaltbar. Ohne gespeicherte Auswahl wird nicht anhand der Browser-Sprache gewechselt. Die Auswahl wird lokal unter `mylvl.locale` gespeichert, damit sie Reloads, Anmeldung und PWA-Updates übersteht. Eine spätere Profil-Synchronisierung ist optional und erfordert keine Änderung der bestehenden Aktivitäts- oder EXP-Daten.

Ein typisiertes gemeinsames Übersetzungssystem hält UI-Katalog und PEKI-Planungsbegriffe zusammen. Lokalisierung verändert nur die Darstellung: interne Aktivitätstypen, Enums, API-Codes, IDs, ISO-Daten, Zeitzone Europe/Zurich, gespeicherte Pläne und EXP-Berechnungen bleiben stabil. OCR behält Deutsch und Englisch unabhängig von der ausgewählten Oberflächensprache.

PR #39 hat die App-weite de-CH/en-Infrastruktur eingeführt. Das Evidence-Panel aus PR #37 verwendet den zentralen Katalog. Phase 6.11 bleibt ein separates UI/UX-Redesign.

## App-wide i18n final QA (PR #39)

PR #39 established the app-wide de-CH/en implementation. PR #37 integrates the localized scientific PEKI Evidence panel; its authenticated physical-device acceptance remains a post-deployment check.


## Phase 6.10.8 – Individuelle Trainingspaces (Draft, nicht produktiv)

Die geplante Pace-Empfehlung ist eine getrennte, deterministische und rein lesende Funktion. Sie verändert weder generierte noch gespeicherte Trainingspläne. Bei belastbarem Input verwendet sie eine datierte selbst gemeldete Wettkampf-/Testleistung (1,5–21,1 km, plausible Zeit, höchstens 60 Tage alt) und verlangt zusätzlich mindestens vier bestätigte aktuelle Läufe über mindestens drei Kalenderwochen in den letzten sechs Wochen, darunter einen Lauf in den letzten 21 Tagen. Widersprüchlicher Profilumfang, jüngste Schmerz-/starke Ermüdungsrückmeldungen oder unzureichende Daten führen zurück zu Sprechtest/RPE ohne min/km-Zahlen. Der Profilumfang-Konflikt wird vorsichtshalber bei mehr als 60 % Abweichung zwischen Profilwert und bestätigtem Vierwochen-Mittel angenommen. Diese Schwelle ist eine Produktheuristik, kein validierter Sicherheitsgrenzwert. Schmerz oder sehr müde Rückmeldung in den letzten 14 Tagen sowie mindestens zwei RPE-Rückmeldungen mit Median ≥8/10 unterdrücken ebenfalls Zahlen; auch dies ist eine konservative Produktregel. Fehlende HRV-, Schlaf-, Ruhepuls- oder VO₂max-Werte sind neutral.

Die Pace-Schätzung löst die Daniels/Gilbert VDOT-Leistungsformel numerisch nach Geschwindigkeit auf. VDOT ist dabei ein leistungsbasierter Modellwert und ausdrücklich keine gemessene VO₂max. Die Bereiche verwenden zunächst dokumentierte Produktannahmen (Easy/Long etwa 59–74 %, Marathon-Referenz 75–84 %, Tempo 83–88 %, Intervalle 95–100 % des Modellwerts); sie sind keine universell validierten individuellen Trainingszonen. Regeneration erhält kein numerisches Pace-Ziel. Eine Wettkampfpace wird nur als gleich lange Zielreferenz ausgewiesen, wenn das Ziel nicht schneller ist als die vorhandene Leistungsreferenz; ein ambitionierteres Ziel wird nicht als aktuelle Fähigkeit ausgegeben.

Als methodische Grenze ist die kleine VDOT-Evaluation von Scudamore, Barry und Coons (2018; 11 NCAA-Division-I-Läufer und 9 Freizeitläufer) aufgenommen: Die Ergebnisse begründen Vorsicht, nicht eine Garantie individueller Pace-Genauigkeit. Die Quelle ist in PubMed bibliografisch und anhand des Abstracts geprüft; das ist keine Volltextprüfung. Die Quelle ergänzt das Register (24 Quellen, 17 Claims) und ist mit dem Claim zu methodenabhängigen Zonen verknüpft.

Stand dieser Erweiterung: separater Draft-Branch ab main `702519f5fd3d0024358ee79828aa593f9b45e022`; noch keine Produktionsfunktion oder Geräteabnahme. Die spätere adaptive Plan-Engine erhält nur eine klar getrennte Empfehlungsschnittstelle; automatische Planänderungen sind nicht Teil dieser Phase.


## Phase 6.10.9 – Adaptive PEKI training preview (Draft)

Phase 6.10.9 adds a deterministic, read-only review that consumes the existing trusted activity analysis, individualized pace model, saved PEKI plan, workout feedback, and recorded additional sport. It presents proposed changes only for future workouts still marked planned. Completed sessions and saved plans are never edited. The UI also explains why the plan remains unchanged or why data quality is insufficient.

Safety priorities are pain feedback first, then repeated high effort/very-tired feedback, recent football context, safe redistribution after a missed session, long-run progression, and estimated pace guidance. A missed session is never caught up: the engine can only move an existing easy session if remaining sessions are crowded and a configured training day safely fits. Additional sport is not converted to running kilometres. A long-run increase requires two linked, trusted and well-tolerated runs in distinct weeks, a base/build phase, and distance from taper/race; its small cap is a product heuristic, not a universal safety rule. Pace guidance reuses the existing benchmark model and remains estimated. Missing HRV, sleep, VO2max and other wearables are neutral; contradictory, incomplete or untrusted data suppresses adjustments.

Each proposal carries a stable versioned preview key and a draft compatible with the existing adjustment history. No application path or database write is enabled. A future automatic apply must revalidate user ownership, current plan version and workout status in a server transaction and persist unique idempotency and audit history atomically. No migration is required for this preview. Any durable apply design needs separate review and approval.

**Development deployment policy:** Vercel automatic deployments are disabled for development branches with free `git.deploymentEnabled` branch matching, while `main` stays enabled. GitHub CI continues. Do not attempt branch previews during the current Vercel quota. After implementation and CI are complete and the quota is released, enable only this feature branch for one final Preview; production remains on `main` and requires the applicable separate release approval. No paid upgrade or manual Vercel setting is currently required by the repository configuration.


## Phase 6.10.9 – Cold-start profile and PEKI onboarding (Draft)

A separate follow-up branch based on PR #43 extends the existing profile and three-step PEKI configurator. Height, weight and birth date are optional profile context; they are not used to estimate performance or injury risk. Optional dated self-reported best times/tests at 5 km, 10 km, half marathon and marathon are distinct from ordinary easy pace. Current weekly distance, longest recent run, consistent weeks, training days, football/other sports and limitations can be skipped when unknown.

With no recent trusted activity and no reported running base, a beginner receives two or three conservative time-based run-walk sessions per week; no weekly kilometre load, race fitness or pace zones are fabricated. A dated benchmark and goal time remain distinct: goal time is arithmetic only. Existing confirmed activities can replace self-reported load only after a minimum quality gate (four valid confirmed/provider-verified runs across at least three weeks, recent and plausible). Older saved PEKI JSON remains compatible. This feature does not rewrite an existing plan until the user reviews and confirms a replacement. Profile/plan data reuse existing JSON columns, so no migration or RLS change is expected.

The separate PR remains Draft. CI must be verified on its exact head. Vercel Preview remains intentionally deferred until the Hobby deployment limit is released; PR #42 and PR #43 remain unchanged.


## Phase 6.10.9.1 – Automatic adaptive plan application (Draft)

A separate draft PR based on the PR #44 cold-start branch adds a deterministic, server-recomputed adaptation apply path. The existing read-only rules remain the source of decisions. Both the per-plan `automaticAdaptationEnabled` preference (missing/old value means off) and server environment flag `PEKI_AUTO_APPLY_ENABLED === "true"` are required. The server flag is absent/off by default and is not activated by this change. *(Historical note. Current production state, confirmed: server-side automatic adaptation and the personal automatic adaptation are both **enabled** since Phase 6.19; see PROJECT_STATUS.md, Phase 9.4c.2.)*

The authenticated Edge Function validates the Supabase JWT, derives the owner only from the verified user, reads recent MYLVL and Garmin-history rows for that user, runs the existing analysis/pace/preview code on the server, re-reads plan and activity inputs, and sends one current proposal to a narrowly validating RPC. PostgreSQL locks the user plan row, compares exact prior state and updated timestamp, validates one future planned workout and one appended event, and updates atomically. A durable unique per-user idempotency key serializes duplicate and concurrent attempts. Completed/missed workouts, PEKI history, other plan fields, EXP, MYLVL activities and Garmin data are outside the mutation.

Distance plans update the selected workout and that week's planned distance together. Time-based run-walk plans stay distance-free; conservative duration-only progression is capped at five minutes and leaves intervals unchanged. Missing wearables or missing run history do not count against a user; performance-based progression still requires the existing trusted history. Pain feedback remains a priority, and taper/race sessions are ineligible. No medical diagnosis or goal-date change is produced.

The new owner-readable/service-writable audit table stores timestamp, target, before/after snapshots, reason, basis keys, heuristic keys, evidence claims and rule version. Undo is allowed only when the exact post-apply JSONB state is still current and the target remains future/planned; an intervening edit or completion makes undo fail without mutation. Ordinary PEKI writes now use an authenticated compare-and-swap RPC to prevent overwriting an automatic change from another device.

Rechecks occur on PEKI open, observed activity/sport changes, workout feedback/missed status, and every six hours while the PEKI screen remains open. There is no server scheduler; a closed/suspended app performs no background review and resumes only on a later foreground trigger. This is a deterministic heuristic, not medical advice. See `docs/PEKI_ADAPTIVE_AUTO_APPLY.md`.

This branch includes an additive migration and JWT-protected Edge Function, but no production migration, deploy, Vercel Preview, merge, activation or production data changes. The separate draft PR targets the PR #44 branch; PRs #42–#44 remain open and unchanged.


## Phase 6.10.10 – Dynamische Wettkampfprognosen (Draft)

PEKI erhält eine deterministische, erklärbare Prognoseanzeige auf Basis datierter, selbst gemeldeter Wettkampfbestzeiten oder ausdrücklich gemeldeter Zeitläufe. Normale Trainingsläufe und Wearable-Werte sind keine Leistungsanker. Zielzeit und modellierte aktuelle Leistungsfähigkeit bleiben getrennt. Die Anzeige nennt Modellspanne, Datenqualität, Quelle und Einschränkungen; sie verspricht keine Wettkampfleistung und verändert weder Trainingspläne noch EXP.

Für 5 km, 10 km und Halbmarathon werden unterstützte Riegel-Äquivalente und die vorhandene Daniels-Gilbert-VDOT-Gleichung verglichen. Eine Marathonprognose aus kürzeren Resultaten benötigt zusätzlich eine konservative Mindestabdeckung an aktuellen Trainingsdaten; die Schwellen dafür sind Produkt-Sicherheitsheuristiken, keine universellen wissenschaftlichen Grenzwerte. Die Trainingswochen fliessen als Medianvolumen in die Marathonmodelle ein, statt eine zukünftige Leistungssteigerung aus normalen Trainingsläufen abzuleiten. Die OCR-Verbesserung bleibt separat im [Issue #46](https://github.com/nikuristic1996-ctrl/mylvl/issues/46) für Phase 6.12 vorgemerkt.


## Phase 6.10.11 – Wissenschaftliche Gesamtvalidierung (Draft)

Die Validierung prüft den Bestand aus Wissensregister, Planer, Pace-, Adaptions- und Prognose-Engine gegen Quellenbehauptungen und explizite Grenzen. Das Register enthält am PR-#47-Stand 24 eindeutige Quellen und 17 Claims; Abstract-Prüfung und bibliografische Prüfung sind von vollständiger Volltextprüfung getrennt. Es werden keine neuen Quellen erfunden und keine Claims aus einem Studientyp allein aufgewertet.

Ein 24-Wochen-Test mit 12 synthetischen Nutzerprofilen umfasst 288 Wochen-Checkpoints. Er prüft Cold Start/Run-Walk, unterschiedliche Trainingshäufigkeit, Fussball, verpasste Einheiten, Schmerz, Unterbruch, mangelhafte/importierte Daten, Pace-Fallback, Prognose-Gates und unveränderte Planvorschau. Diese Softwaretests sind keine klinische, prospektive oder Outcome-Validierung.

Die Prüfung fand einen P1-Planungsrandfall: bei hoher gemeldeter Wochenkilometerzahl und sehr kurzem gemeldetem jüngstem Long Run konnte die ursprüngliche Long-Run-Zielanteilsheuristik einen starken ersten Sprung erzeugen. Der Draft ergänzt einen begrenzenden, ausdrücklich produktheuristischen Long-Run-Anstiegscap; weder die 10%-Grenze noch das Modell insgesamt werden als Verletzungsschutz oder Sicherheitsgarantie dargestellt. Eine Regression deckt den Randfall ab. Alle bestehenden Produktionsregeln, gespeicherten Pläne und Daten bleiben unangetastet.

Der separate Draft basiert auf PR #47 und lässt PR #42–#47 unverändert. Es gibt in Phase 6.10.11 keine Migration, Produktionseinwirkung, Garmin-Anfrage, EXP-Ausgabe, Merge oder Deployment. Siehe docs/PEKI_SCIENTIFIC_VALIDATION.md für Regel-/Quellenzuordnung, Simulationsszenarien, Risiken und die Rollout-Reihenfolge der migrationshaltigen Abhängigkeiten.


## Phase 6.12.1 – App-spezifische Screenshot-OCR

Die separate Draft-Umsetzung auf Basis von PR #48 erweitert den bestehenden lokalen Tesseract.js-OCR-Pfad für Garmin Connect, Strava, Runna und Apple Fitness/Health. Layoutsignale ergänzen die App-Erkennung; bei unklarer Quelle bleibt eine manuelle Auswahl möglich. Unterschiedliche Zeit-, Dauer-, Pace-, Kalorien-, Kadenz-, Leistung- und Höhenfelder werden mit ihrer sichtbaren Semantik erhalten. Eine erkannte Pace bleibt der Screenshotwert und wird bei deutlicher Abweichung lediglich zur Prüfung markiert. Fehlende Werte werden nicht ergänzt. Bestehende Aktivitäts-Deduplizierung und Award-Regeln bleiben unverändert.

Die synthetischen OCR-Textfixtures prüfen Parser- und Feldzuordnung, nicht die tatsächliche Erkennung der bereitgestellten Bildpixel. Screenshots werden nicht committet oder an externe OCR-Dienste übertragen. Produktions- und Geräteabnahme, Migration und Deployment sind nicht Teil dieses Drafts.
