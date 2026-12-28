# MYLVL – Technischer Backlog

**Stand:** 13. Dezember 2026 (konsolidiert in Phase 7.2d; ältere Abschnitte unten unverändert). Prioritäten sind Vorschläge, sofern nicht ausdrücklich als bestätigte Anforderung markiert. Die vollständige Begründung, Roadmap und Produktionsquelle steht im [Master-Projektdokument](MYLVL_MASTER_PLAN.md).

## Konsolidierter technischer Backlog nach Phase 7 (Stand 7.2d)

Bewertung: Priorität P1 (bald) bis P3 (bei Gelegenheit); Risiko = Risiko der Umsetzung; Nutzen = erwarteter
Gewinn. „Freigabe“ = braucht nach CLAUDE.md eine separate Nutzerfreigabe.

| Nr. | Thema | Prio | Risiko | Nutzen | Vorschlag Phase | Begründung / Hinweis |
|---|---|---|---|---|---|---|
| B-1 | RLS-Policies `(select auth.uid())` (Advisor `auth_rls_initplan`, 7 Policies) | P2 | gering | gering–mittel | 8.0, mit der nächsten Migration | Vorschlag geprüft und bereit: `supabase/proposals/rls_auth_uid_initplan.sql` – **Freigabe** (Migration) |
| B-2 | Aktivierung Produktions-Smoke-Test | P2 | gering | hoch (Rollout-Sicherheit) | 8.0 | Konzept, Vorlage und Probelauf bereit, Codex-Befunde behoben ([PRODUCTION_SMOKE_TESTS.md](PRODUCTION_SMOKE_TESTS.md)); verbindliche Aktivierungs-Checkliste (Testkonto, Environment mit Prüfern und Branch-Regel, erwartete Auth-ID, Secrets/Variablen) – **Freigabe** |
| B-3 | PEKI-Planhistorie in eigene Tabelle | P2 | mittel | mittel (kleinere Speichervorgänge, saubere Historie) | 8.x | bewusst nicht in 7.2d; braucht Migration und Datenübernahme – **Freigabe** |
| B-4 | Garmin-Timeline beim Cloud-Laden (bis 1000 Zeilen, synthetisch 99 KB bei 200 Importen, bei jeder Aktualisierung) | P2 | mittel | mittel bei wachsender Historie | 8.x | auf Zeitraum oder Bedarf (Aktivitätsseite/PEKI) begrenzen; berührt Timeline-Zusammenführung und PEKI-Datenbasis, deshalb nicht in 7.2d |
| B-5 | Statische Daten (Profil, Belohnungskatalog, Saisons) werden bei jeder Aktualisierung neu gelesen (4 kleine Anfragen) | P3 | gering–mittel | gering | 8.x | pro Sitzung zwischenspeichern; Nutzen heute klein, Frische-Garantien müssten neu getestet werden |
| B-6 | 14 Fremdschlüssel ohne Index (Advisor INFO) | P3 | gering | gering | bei Bedarf | Tabellen klein, Abfragen laufen über `user_id`-Indizes; erst bei Wachstum – **Freigabe** (Migration) |
| B-7 | Schutz vor geleakten Passwörtern (Advisor WARN) | P3 | gering | gering | nur bei Planwechsel | nur im Pro-Plan (kostenpflichtig); App nutzt E-Mail-Code. Persönliches Konto hat ein Passwort gesetzt – falls unbeabsichtigt, im Dashboard durch langes Zufallspasswort ersetzen (Nutzeraktion) |
| B-8 | Altlast-Tabelle `integrations` (0 Zeilen, ungenutzt, volles CRUD auf eigene Zeilen) | P3 | gering | gering (Aufräumen) | 8.x | entfernen oder Rechte entziehen – **Freigabe** (destruktiv/Rechte) |
| B-9 | Gesundheits-Check (Rollback-Rate, dauerhaft aktive PostgREST-Backends, „idle in transaction“) | P2 | gering | hoch (hätte den Vorfall 7.2d früher gezeigt) | 8.0 | als lesender Schritt im Rollout-Bericht; später ggf. im Smoke-Workflow (nur mit eigener lesender DB-Rolle, **Freigabe**) |
| B-10 | Vercel cacht 404 fehlender `/assets/*` als `immutable` | P3 | gering | gering | bei Gelegenheit | `vercel.json`-Header kennen keine Statusbedingung; Folgen nur bei Rollback auf eine alte Version (Browser hält das 404 der alten Hash-URL); offene Tabs nutzen ihren Precache. Lösung nur mit Middleware/Funktion – Kosten/Komplexität prüfen |
| B-11 | Alte Seite bleibt während des Nachladens einer Seite ohne Ladehinweis sichtbar | P3 | gering | gering–mittel (Rückmeldung bei langsamer Verbindung) | 8.x (mit Redesign) | gewolltes Transition-Verhalten (kein leerer Bildschirm, getestet); dezenter Ladehinweis gehört zum UI-Redesign, daher kein UI-Eingriff in 7.2d |
| B-12 | Sprachauswahl zeigt während des Katalog-Downloads die bisherige Sprache | P3 | gering | gering | 8.x (mit Redesign) | Verhalten getestet (ein Download, letzte Wahl gewinnt, nichts halb umgeschaltet); sichtbarer Zwischenzustand ist eine UI-Entscheidung |
| B-13 | Grenzen der Error Boundary: Shell, Overlays/Kamera, asynchrone Fehler ausserhalb des Renderns | P3 | mittel | mittel | 8.x | dokumentiert in [ARCHITECTURE_BOUNDARIES.md](ARCHITECTURE_BOUNDARIES.md); mit der neuen Shell (CP) eigene Grenzen für Overlays einplanen |
| B-14 | `supabase db push` gegen Produktion unbrauchbar (15 historische Versionsabweichungen) | P3 | hoch, falls „repariert“ | gering | – | bewusst so belassen: Historie nicht umschreiben; Migrationen nur einzeln mit Freigabe anwenden; Zuordnung in `supabase/production-migrations.json` |
| B-15 | Physische Abnahmen: Kamera 6.23 (WAITING), Android-PWA | P1 | – | hoch | laufend | Nutzeraktion auf echtem Gerät; nicht automatisierbar |
| B-16 | Zeitabhängiger CI-Fehler in `tests/fixtures/peki-scientific-garmin-link-assertions.sql` („same run as a MYLVL screenshot/manual run“) | P3 | gering | gering (verlässliche CI) | bei Gelegenheit | Einmal am 28.12.2026 um 23:56 Uhr Schweizer Zeit fehlgeschlagen, Wiederholung ohne Änderung grün. Wahrscheinliche Ursache, nicht abschliessend bestätigt: `gl-same-run` liegt 5 Minuten nach dem MYLVL-Lauf und fällt zwischen 23:55 und 24:00 Uhr auf den nächsten Kalendertag. Kein Hinweis auf einen Produktionsfehler |

Erledigt in 7.2d (aus den offenen P2/P3-Befunden): robuste Quelltextprüfung der Request-Bindung (alle
Aufrufarten, mit Selbsttest), keine unbehandelten Ablehnungen beim Sitzungswechsel (in allen 20
Sitzungs-Browsertests geprüft), Sprachkatalog automatisch in der Performance-Messung, schnelle Sprachwechsel
(Browsertest), PostgREST-Endlosschleife (Hotfix), schlankerer Cloud-Load.

## P0-Vorschlag – externe Blockade

### Garmin Personal API Token-Endpunkt

- Letzter erfolgreicher Sync: 3.12.2026 22:39 UTC.
- Letzter gespeicherter Fehler: garmin_token_unavailable; UI/Diagnose bezeichnete Phase token_request und HTTP 500.
- Garmin-Ursache nicht bestätigt. Keine Garmin-Aufrufe oder Wiederholungen ohne separate Freigabe.
- Abnahmekriterium nach offizieller Lösung: ein freigegebener Catch-up-Sync, fehlende Läufe gegen Garmin Connect validiert, keine Duplikate/Linkverluste, Lease freigegeben, EXP unverändert, sofern nicht separat freigegeben.

## P1 – Sicherheit und Datenqualität

### Garmin Status Freshness / PWA
Die angemeldete Settings-Seite zeigte nach Statusrefresh die vier EXP-Sicherheitswerte als deaktiviert/nicht aktiviert, meldete aber zugleich „server status is stale“ und sperrte den Sync. Ein Update-Hinweis war sichtbar; die aktuelle PWA-Version wurde nicht im Rahmen der Bestandsaufnahme aktualisiert. Status muss weiterhin fail-closed bleiben.

### Garmin EXP Zielabweichung
Aktuell gibt es getrennte manuelle/automatische Awardmodi und eine zusätzliche automatische Aktivierungsgrenze. Die gewünschte langfristige Vereinfachung ist: alle ab Registrierung berechtigten Aktivitätseinträge nutzen dieselbe idempotente Serverlogik. Vor jeder Änderung müssen Doppelzählung, dauerhafte Ledger-ID, historische Limits, Quellenreihenfolge und bestehender Schutz geprüft werden. Keine Flags aktivieren, keine historische Vergabe ohne gesonderte Freigabe.

Vorherige Preview (nicht neu berechnet): 8 berechtigte Garmin-Aktivitäten, 5’532 geschätzte EXP, 3 Duplikate und 2 History-only. Bereits importierte Zeilen können prinzipiell ohne neue Tokenabfrage anhand gespeicherter Daten beurteilt werden; dies genehmigt keine produktive Gutschrift.

### Unvollständiger Garmin-Import
Produktion enthält 12 vollständige und 1 unvollständigen Import. Die partielle Zeile hat Moving Duration, aber keine Timer-/Elapsed-Dauer. Werte nicht ableiten/erfinden; Aktualisierung nur bei erlaubtem späteren Sync.

### Android-Abnahme
Echte Android-Abnahme der aktuellen PWA, OCR-Sprachdaten, Kamerapositionierung, Push-up-Tempo und sichtbarer Bestätigung noch separat durchführen. CI simuliert Browser-/Mobile-Viewports, ersetzt kein reales Gerät.

## P2 – Produktumfang und Datenqualität

- Klimmzugerkennung: Engine-Regel existiert, aber keine unterstützte Kameraübung.
- Automatische tägliche Schritte: Apple Health oder Google Health Connect evaluieren; Lauf-Schritte müssen vor Walking-EXP abgezogen werden.
- Dynamische Streak-Berechnung: aktuelle UI zeigt feste Zahl „4“.
- Strava: Mitgliedschaft/API-Anforderungen und Bedingungen klären, bevor Implementation.
- Apple Health und Google Health Connect: keine bestehende Provider-Integration.
- Benachrichtigungen: sichtbarer UI-Platzhalter, kein abgeschlossener Notification-Flow.
- Mehrsprachigkeit: de-CH ist Standard und Englisch ist app-weit verfügbar; das PEKI-Wissenspanel nutzt den zentralen Katalog.
- Theme-Umschaltung: kein vollständiger Theme-Switch nachgewiesen.
- Saison 01: Name vorbereitet, aber disabled und ohne Startdatum. Aktivierung erfordert Nutzerbestätigung.
- PEKI 6.10.5: 23 eindeutige Quellen/17 Claims, Quellen-/Claim-Audit, Wort-/Phrasen-Retrieval und konservative Datenqualitätsbewertung umgesetzt. Nach Deployment bleibt die physische Geräteabnahme offen.

### Mobile UI: horizontaler Überlauf im Scientific-Planassistenten (DE, 360 px) – behoben

- **Reproduziert:** Mit aktivem Pilot, auf Deutsch und bei 360 px lief der Lauftage-Schritt um 116 px über, bei 320 px
  zusätzlich die Karten selbst.
- **Ursache:**
  - `<select>`-Elemente übernehmen die Breite ihrer längsten Option (Check-in «Leicht, das Laufen ist nicht
    beeinträchtigt …», Belastbarkeit).
  - Fieldsets haben standardmässig `min-width: min-content`.
  - Die Grid-Elemente von `.cp-area` (Builder- und Pilotkarte) haben `min-width: auto`.
- **Korrektur:** nur CSS in `src/style.css`:
  - Builder- und Pilotkarte, Fieldsets: `min-width: 0`;
  - Selects im Builder: `width: 100%` mit `max-width: 100%`.
  - Die Optionen bleiben in der nativen Auswahl vollständig lesbar.
- **Regressionstest:** `tests/e2e/peki-running-first.e2e.mjs`
  - Pilot aktiv, DE und EN, 320/360/390 px, alle Builder-Schritte und die Vorschau;
  - geprüft wird «kein horizontaler Überlauf», und jedes Element bleibt innerhalb der Karte.

## P2 – Dokumentation und Wartbarkeit

- README und Projektstatus wurden mit dem tatsächlichen main-/Produktionsstand synchronisiert, aber müssen nach jedem freigegebenen Release aktualisiert werden.
- Historische Migrationsversionsabweichungen vollständig dokumentieren und bei jeder Migration gegen den Live-Ledger prüfen. Nie alte SQL-Dateien zum Reparieren der Historie blind erneut anwenden.
- PR #21 enthält eigenständige PEKI-Browser-Smoke-Tests, die nicht im aktuellen main nachgewiesen sind: prüfen, ob sie auf aktuellem Stand weitergeführt/portiert oder geschlossen werden.
- PR #22 enthält einen überholten Garmin-Vorbereitungsstand; Empfehlung: nicht mergen, nach Nutzwertvergleich schließen.
- PR #31 ist ein älterer Status-only Draft; Empfehlung: nützliche Fakten nur in die aktuellen Dokumente übernehmen, dann schließen.
- PR #37 bleibt Draft und ist nicht Bestandteil des Produktionsstands.

## P3 – spätere Produktphasen

- Phase 6.10.6: echte KI/RAG, nur nach separater Freigabe, Kosten-/Datenschutzprüfung und Quellenbindung.
- Phase 6.10.7–6.10.11: Datenanalyse, individuelle Tempi, adaptive Pläne, Wettkampfprognosen, Coach-Chat und wissenschaftliche Validierung.
- Phase 6.11: app-weites Mobile-first-Redesign, nicht nur PEKI.
- Phase 7: Avatar/RPG-Ausbau; Ganzkörper-Avatar, permanente und saisonale Entwicklung, Kosmetik. Achievements/Quests bleiben unverbindliche Ideen bis Freigabe.

### Coach Peki Paket 3: Anfängerentwicklung I → E ohne Zusatztraining (Produktanforderung, Aktivierungsblocker)

- **Anforderung:** Ein Anfänger muss sich bei ausreichender Vorbereitungszeit, regelmässiger Planerfüllung und
  dokumentierter Verträglichkeit grundsätzlich von Stufe I nach E entwickeln können, ohne eigenständig mehr trainieren zu
  müssen als im Plan vorgesehen.
- **Befund Paket 2B:** nicht erfüllt. In den 32 reproduzierten Simulationsfällen erreicht kein Anfängerprofil (B-5K, B-M)
  durch planmässiges Training vor dem Rennen Stufe E, auch nicht mit allen gesperrten Optionen (SW-P2-08/09/11).
- **Randbedingungen:** kein garantierter Aufstieg in fester Wochenzahl; keine Garantie vor dem Rennen; keine automatische
  Lockerung der Sicherheitsgrenzen; keine Progression allein durch vergangene Zeit; keine unzulässige Konzentration auf den
  Long Run (SW-P2-11); keine eigenständige wissenschaftliche oder medizinische Freigabe.
- **Abnahme:** reproduzierbare End-to-End-Szenarien über den echten Server- und Revisionspfad (mindestens B-5K, B-M).
- **Status:** muss in Paket 3 ausdrücklich berücksichtigt werden. Ohne fachlich vertretbare Lösung bleibt es ein
  Aktivierungsblocker für `beginner_plan` und `basis_rebasing`.
  Details: [CP_SCIENTIFIC_PACKAGE2_DECISIONS.md §8d](scientific-training/CP_SCIENTIFIC_PACKAGE2_DECISIONS.md).
- **Paket 3 (vollständig integriert, gesperrt; PR #84):**
  - Über den echten Serverpfad, mit Distanzschutz und ohne MED-Freigaben, erreichen B-M, B-36 und B-52 E ohne
    Zusatztraining (09.08.2027). B-52-variance erreicht E am 29.11.2027.
  - B-5K und B-24 wachsen auf I 73/33.
  - Offen: SW-P3-01…11 und MED-P3-1…3. Bis dahin bleibt es Aktivierungsblocker.
  - Details: [CP_SCIENTIFIC_PACKAGE3_DECISIONS.md §0](scientific-training/CP_SCIENTIFIC_PACKAGE3_DECISIONS.md).

### Coach Peki Paket 3: Long-Run-Anteil bis 45 min (P2 aus Codex-Review PR #84, Aktivierungsblocker SW-P3-06)

- **Gesamtvalidierung:** technisch erledigt. Eine begrenzte Regel gilt: bis 45 min höchstens 5 Prozentpunkte über dem
  Stufenwert, darüber nie; ein bestehender Anteil blockiert nie. Mit Regressionstest. **SW-P3-06 bleibt offen**
  (fachliche Freigabe). Details: [CP_SCIENTIFIC_FINAL_VALIDATION.md §3.1](scientific-training/CP_SCIENTIFIC_FINAL_VALIDATION.md).

- Reproduziert: 20 + 20 + 40 → 20 + 20 + 44 min. Der Long-Run-Anteil steigt von 50 % auf 52,4 %.
- Wochenbudget und Distanzgrenze bleiben eingehalten.
- Die Ausnahme «Anteil blockiert nie bis 45 min» ist fachlich offen.
- Vor der Freigabe von SW-P3-06: fachlich bewerten, eindeutig spezifizieren, gezielten Regressionstest ergänzen.
- Im deaktivierten Zustand kein Merge-Blocker.

### Coach Peki Paket 3: Vor dem Pilot (aus Codex-Review PR #84)

- ~~Den aktivierten P3-Browserfluss prüfen.~~ **Erledigt (Gesamtvalidierung):** 5 Browsertests auf nachgespielten
  Serverständen. Dabei gefunden und behoben: Die Karten schickten keinen Check-in, deshalb wurde nie eine Steigerung
  angeboten.
- ~~Vollständige Reproduktion der 43 Golden-Fälle.~~ **Erledigt (Gesamtvalidierung):** lokal vollständig ausgeführt;
  Änderungen nach Kategorie dokumentiert.
- Undo: Für P3-Revisionen gibt es bewusst kein direktes Undo. Die Rückführung erfolgt über eine autoritative Reduktion
  (Produktentscheid für diese Version).

### Coach Peki Paket 3: Nachlauf (nicht blockierend, Review nach Paket 4)

- **Wiederaufbau bei sehr kleinen Umfängen (P3 aus Codex-Review, konservativer Produktengpass):** analysiert in der
  Gesamtvalidierung (§5). Nach den Fehlerkorrekturen erreicht B-52-rebuild 45/2x und B-52-partial E. Der Grundsatz
  (Einheiten < 20 min, höhere Decke beim Wiederaufbau, SW-P2-06) bleibt offen und gesperrt.
  - Mit Distanzschutz und B-5 bleibt die Dosis nach einem starken Rückgang bei einer Einheit (B-52-rebuild 30/1x,
    B-52-partial 25/1x).
  - Vor dem Pilot transparent bewerten, ohne pauschale Lockerung bestehender Grenzen.
- **Gemeinsamer Übersichtsabruf:** Die P2- und P3-Karten rufen die Server-Übersicht getrennt ab. Zusammenlegen.
- **Kosmetik:** Texte und Verlaufsdarstellung der Coach-Peki-Fortschrittskarte; Spaltenbreiten der Sim-Ausgabe.

### Coach Peki Paket 4: Aktivierungsblocker aus dem unabhängigen Review (PR #86)

- **P2 – Unvollständige Übernahme einer Leistungsverbesserung:** **behoben (Gesamtvalidierung §3.2):** begrenzter
  Annäherungsschritt an dieselbe Referenz (314,5 → 305,1 → 300,3), mit Regressionstests.
  - Bei 10 km 52:00 → 49:30 wird der 60-min-Pace-Index von 314,5 nur auf 305,1 s/km angepasst. Die neue Referenz ergibt
    300,3 s/km.
  - Die `sameRef`-Prüfung kann die weitere Annäherung verhindern.
  - Vor der Aktivierung reproduzieren, bewerten und gegebenenfalls korrigieren.
- **P2 – Pace- vs. Umfangsprogression:** **behoben (Gesamtvalidierung §3.3):** Eine Ablehnung bleibt bis zu einer
  neueren Leistung bestehen und blockiert Paket 3 nicht mehr, mit Server- und Browsertest.
  - Eine abgelehnte Pace-Empfehlung kann in der Folgewoche erneut erscheinen und die Umfangsprogression aus Paket 3
    wiederholt blockieren.
  - Vor der Aktivierung eine praxisnahe Prioritätsregel festlegen und mit einem Regressionstest absichern.
  - Kein Drängen zur Pace-Steigerung, wenn der Läufer den Umfang entwickeln möchte.
- ~~**P3 – Mobile Darstellung:** Tempo-Karte bei 320 und 390 px in DE/EN prüfen.~~ **Erledigt** (Browsertests 320/360/390, DE/EN).
- **Fachlicher Freigabepunkt:** Die Volltextprüfung der neu ergänzten wissenschaftlichen Quellen steht aus.
- **Nachzuholen in der Gesamtvalidierung:** **erledigt** (16 Profile lokal ausgeführt, beide P2-Befunde End-to-End).
  - die 16 Simulationsprofile unabhängig lokal ausführen (im Review nur anhand der CI-Logs geprüft);
  - die beiden P2-Befunde mit End-to-End-Tests reproduzieren.
- **Edge Function:** `peki-scientific` muss vor einer Aktivierung neu deployt werden.
- ~~**Plan-Assistent: veraltete Vorschau nach Check-in-Änderung.**~~ **Behoben**, mit fünf Browsertests
  ([§14.5](scientific-training/CP_SCIENTIFIC_FINAL_VALIDATION.md)).
- ~~**P2 – Check-in in der P3-/P4-Karte während einer Bestätigung bearbeitbar.**~~ **Behoben**, mit zwei Browsertests
  ([§14.6](scientific-training/CP_SCIENTIFIC_FINAL_VALIDATION.md)).
- Details: [CP_SCIENTIFIC_PACKAGE4_DECISIONS.md §11a](scientific-training/CP_SCIENTIFIC_PACKAGE4_DECISIONS.md).

### Coach Peki Paket 4: Nachlauf (nicht blockierend)

- ~~**Neuplanung (Paket 2/3) verschiebt Einheiten:**~~ **Behoben (Gesamtvalidierung, BUG 3):** Der Planer kennt die
  beibehaltenen harten Tage (`priorHardDays`/`priorQualityDay`). Ursprünglicher Befund: Beim Neuplanen kann die Qualitätseinheit auf einen früheren Tag rücken.
  Dann entfällt sie in der ersten neuen Woche (7-Tage-Abstand), und lockere Läufe können kürzer werden (Beispiel HM-2h:
  190 → 165 min). Bestand vor Paket 4; Paket 4 umgeht es durch gezielten Austausch.
- **Verkürzte Taperwoche mit nur einem Lauf:** Er kann eine Qualitätseinheit sein (24 % der Woche). Bestand vor Paket 4.
- **Marathon ohne geeignete Referenz:** wettkampfspezifische Einheiten nur über RPE (früher SW-32 d) sind nicht umgesetzt.
- Grössere Varianten von W18–W21 (5×2, 4×4, 2×9, W21-X im langen Lauf) werden nicht als eigene Steigerung vorgeschlagen.
- Höhenmeter, Hitze und Untergrund gehen nicht in die Bewertung einer Leistung ein.

### Coach Peki: Gesamtvalidierung – offene Punkte (Stand nach der Gesamtvalidierung)

- Alle SW-/MED-/Foundation-Freigaben der Pakete 2–4 und die Volltextprüfung der Quellen sind offen. In der
  Gesamtvalidierung wurde keine Quelle im Volltext gelesen.
- Neue Werte und Messgrössen brauchen eine fachliche Bestätigung:
  - SW-P2-04 0,80 und Median der Wochenerfüllung;
  - SW-P3-11 Toleranz auf gelaufene Einheiten;
  - SW-P4-04 Annäherungsschritt;
  - SW-P4-06 Ablehnungsregel.
- Produktgrenzen:
  - langsame Anfängerentwicklung (MED-P3-2/3);
  - Selbstangabe gegen Beobachtung;
  - Wiederaufbau nach Unterbrechung;
  - eine abgebrochene Resultat-Vorschau speichert das Resultat nicht.
- `peki-scientific` vor einer Aktivierung deployen.
- Details: [CP_SCIENTIFIC_FINAL_VALIDATION.md](scientific-training/CP_SCIENTIFIC_FINAL_VALIDATION.md).

### Coach Peki Paket-2-Simulation: Einzelschritt M-4:20 über den produktiven Revisionspfad (P3, aus Codex-Review PR #83, nicht blockierend)

- Der einmalige Long-Run-Schritt von M-4:20 wird in `docs/scientific-training/repro-package2/package2-sim.mjs` direkt mit
  `buildWorkout` eingesetzt und als Revisionseintrag modelliert, statt den vollständigen produktiven Revisionspfad zu
  durchlaufen.
- B-4-, Undo-, Evidenz- und Konkurrenztests sind davon nicht betroffen (sie prüfen den produktiven Pfad direkt).
- Offene Verbesserung für die vollständige Integrationssimulation; keine funktionale Korrektur in PR #83.
- **Paket 3:** in `repro-package3/package3-sim.mjs` behoben (über `adaptScientificPlan` → `serverValidateNext`).

### Sicherheitsmatrix: `nextDigest` gezielter maskieren (P3, aus Codex-Review PR #78, nicht blockierend)

- `tests/support/safetyStages.mjs` (`maskMarker`) ersetzt bei den Stufen B-2/B-4 jedes Feld `nextDigest` pauschal durch
  einen Platzhalter, weil der Digest den geänderten Änderungseintrag mit abdeckt.
- Folge: Die Klasse `marker` belegt die Gleichheit des Folgezustands nur über die übrigen Felder (inklusive `next`), nicht
  über den Digest selbst. Das schwächt die Beweisqualität leicht, ist aber kein Produktfehler.
- Verbesserung: den Digest des maskierten Vorher-Zustands neu berechnen und vergleichen, statt ihn zu ersetzen.
  Matrixgenerator und Fixture bleiben bis dahin unverändert.

### Coach Peki: rollierende 7-Tage-Summe am Planstart (B-5-Rest, P3, nicht blockierend)

- Seit B-3 gilt das Wochenbudget je Kalenderwoche (Mo–So); bereits gelaufene Minuten der laufenden Kalenderwoche werden
  vom Budget der ersten Planwoche abgezogen (B-5-Fix). Kalenderwoche 1 überschreitet Basis × 1,05 damit in keinem der
  252 simulierten Fälle mehr (vorher 42, max. 1,205).
- Verbleibend: Ein rollierendes 7-Tage-Fenster über den Wochenwechsel (Historie der Vorwoche + erste Planeinheiten) kann
  bis 1,23 × Basis erreichen (48/252 Fälle, vorher 69/252, max. 1,28). Keine Regel wird verletzt: keine harten Einheiten
  an Folgetagen, ≤ 1 Qualität pro 7 Tage, Einzellauf-Spitze unverändert aktiv.
- Eine rollierende Minutengrenze wäre ein neuer wissenschaftlicher Grenzwert und braucht eine fachliche Freigabe.
  Details: [CP_SCIENTIFIC_B3_B5_CALENDAR_WEEK.md](scientific-training/CP_SCIENTIFIC_B3_B5_CALENDAR_WEEK.md).

### Coach Peki Paket 1: einmalige Long-Run-Einheit ohne Ursprung und ohne Growth-Marker (P3, aus Codex-Review PR #81, nicht blockierend)

- Seit dem P2-Fix in PR #81 führt `planLongRun` in `shared/domain/peki/scientific/package1.ts` Einheiten aus bestätigten
  Revisionen über die Revisionseinträge (`plan.adjustments`, Präfix `peki-revision:`, `before`/`after`) auf die ersetzte
  Einheit zurück. Eine Wachstumseinheit mit `LONG_RUN_STEP_CANDIDATE` ohne nachvollziehbaren Ursprung zählt nicht.
- Verbleibend: Fehlen **gleichzeitig** der Revisionseintrag (Ursprung) und der Growth-Marker, kann eine einmalig erhöhte
  Einheit nicht von einer regulären unterschieden werden und würde als Planwert gezählt. Der heutige Anpassungsweg
  (`adapt.ts`, `progress_long`) setzt Marker und Revisionseintrag immer gemeinsam; der Fall entsteht nur bei
  beschädigten oder ausserhalb dieses Wegs veränderten Plänen.
- Wirkung heute: keine. Die Paket-1-Anzeige ist ohne SW-Freigaben, MED-19 und aktiven Scientific-Modus verborgen und
  ändert keine Pläne.
- Mögliche spätere Lösung (vor einer Aktivierung von `goal_capacity_check` / `progression_corridor` prüfen): regulären
  Long-Run-Wert aus der Planerzeugung selbst ableiten (z. B. Basisvariante je Woche) statt aus den gespeicherten Einheiten.
  Keine funktionale Korrektur in PR #81.

### Character Engine (geplant, nach Phase 8.4a)

Seit Phase 8.4a zeigt CP die freigegebenen Figuren als **statische** WebP-Grafiken (`src/components/cp/Character.tsx`).
Eine spätere Character Engine soll – nur nach separater Freigabe von Umfang, Kosten und Performance-Budget – folgende
Punkte abdecken:

- Darstellung der bereits gespeicherten Haar-, Haut- und Outfitfarben auf der Figur (heute nur lesend, „Konzept“).
- Kleidung, Accessoires und kosmetische Saison-Belohnungen als Ebenen statt fester Bilder.
- Zustände/Emotionen von Coach Peki (z. B. Plan angepasst, Ziel erreicht) und dezente Animationen mit
  `prefers-reduced-motion`-Unterstützung.
- Optional 2.5D/3D-Darstellung; nur lazy geladen, nie im Startpaket.
- Offene Entscheidung: Standardfigur für Profile ohne Wahl (heute männlich) bzw. Auswahl beim Onboarding.
- **Verbindliche Anforderung für Phase 10 (PO, Phase 9.4a):** Coach Peki soll zukünftig ebenso individualisierbar
  sein wie der Hauptavatar, inklusive eigener Outfits und Accessoires. In 9.4a nur dokumentiert, nicht umgesetzt;
  die Charaktergrafiken bleiben bis dahin unverändert.

### Phase 9.6 – Garmin Automatic Sync (GitHub-Issue #73, nur Planung)

PO-Anforderung vom 20.12.2026; **keine Implementierungs- oder Produktionsfreigabe**. Vorgesehen nach der finalen
UI-Abnahme 9.5h und vor Phase 10 (Reihenfolge bei der Planung bestätigen); unabhängig von der Scientific Engine 2.0.0.

- Ziel: Nach dem Upload eines Laufs zu Garmin Connect erscheint die Aktivität automatisch in Coach Peki, auch wenn die
  PWA geschlossen ist; berechtigte neue Läufe erhalten EXP über die bestehende geprüfte Buchungslogik, sofern die heute
  nötigen Freigaben/Schalter aktiv sind.
- Architektur zuerst prüfen: (1) bevorzugt offizielle Garmin-Push-/Webhook-API (Zugang, Developer-Program-Bedingungen,
  Absenderprüfung, Replay-Schutz); (2) Alternative Supabase Cron (Vorschlag 5 Minuten). Vor jeder Festlegung API-Limits,
  Token-Lebensdauer, Free-Plan-Kontingente, Kosten und Berechtigungen klären; keine Echtzeit-Zusage.
- Wiederverwendung: bestehender `garmin-personal`-Import und Award-Pfad, EXP-Aktivierungszeitpunkt, Ledger, Tageslimits,
  Duplikatschutz, Sicherheitsstatus, Lease gegen parallele manuelle Syncs; keine automatische historische Nachbuchung.
- Opt-in pro Konto (standardmässig aus), manueller Sync bleibt; Kill-Switch; Status und letzter erfolgreicher Sync in
  der kompakten Garmin-Karte (DE/EN).
- Abnahme: isolierte synthetische Tests (neuer Lauf, Wiederholung, paralleler Sync, abgelaufener Token, Rate-Limit,
  Provider-Ausfall, Duplikat zu Screenshot, historische Aktivität, Kontoisolation), danach separat freigegebener Pilot
  nur für das PO-Konto. Keine Code-, DB-, Secret-, Cron- oder Produktionsänderung vor Freigabe.

### Multisport-aware Coach Peki & External Calendar Integration (Nice-to-have, Deferred / Out of Scope)

- **Status:** Deferred / Out of Scope (PO-Scope-Entscheid «Running Only», 22.12.2026). **Keine Aktivierung**, keine
  Vorarbeiten im Code.
- **Priorität:** Nice-to-have. **Zeitpunkt:** frühestens nach dem Release von Coach Peki Scientific.
- **Herkunft:** [CP_SCIENTIFIC_RUNNING_ONLY_SCOPE.md](scientific-training/CP_SCIENTIFIC_RUNNING_ONLY_SCOPE.md); B-2 §5
  ([CP_SCIENTIFIC_9_5D8B4A1_B2_FINAL_SPEC.md](scientific-training/CP_SCIENTIFIC_9_5D8B4A1_B2_FINAL_SPEC.md)).
- **Verknüpfte ruhende Fachfreigaben:** SW-27, SW-28, MED-18 (sportartspezifische Belastung; bisher «ruhend,
  Multisport-Modul», [8b.1 §4](scientific-training/CP_SCIENTIFIC_9_5D8B1_FOUNDATIONS.md)).
- **Inhalt bei einer späteren Wiederaufnahme:**
  - Fussballtraining und -spiele, andere Mannschaftssportarten;
  - andere Sportarten (Kraft, Rad, Schwimmen) als Planungsfaktor;
  - sportartübergreifende Belastung und Erholung;
  - wiederkehrende und einzelne externe Ereignisse;
  - autoritative serverseitige Kalenderquelle;
  - Vollständigkeits- und Aktualitätsprüfung (CLEAR/CONFLICT/UNKNOWN);
  - automatische Anpassung und Verschiebung;
  - sportartübergreifende Undo-Konfliktprüfung;
  - Wiedereinführung in die UI (Onboarding, Einstellungen, Plan, Erklärung, Upgrade, DE/EN);
  - eigene sportwissenschaftliche Validierung (SW-27, SW-28, MED-18);
  - eigenes technisches Sicherheitsreview.
- **Ausgangslage im Code (Stand `9e7d2df`, unverändert):** Die Profilfelder `footballDays`, `footballMatchDays`,
  `otherSportDays` und `otherSportLabel` bleiben aus Kompatibilitätsgründen lesbar. Der Adapter `additionalLoad.ts`
  ist die einzige Engine-Stelle, die sie liest. Die Running-only-Bereinigung macht diese Felder nicht mehr
  planungswirksam (Scope-Dokument §2).

### Spätere Produktbereiche (PO, Phase 9.5c)

- **CP Admin Panel (geplant für Phase 14, PO 9.5c – nur dokumentiert):** Der Product Owner verwaltet den laufenden
  Betrieb ohne Claude, Codex, Codeänderungen oder neue Deployments. Geplanter Umfang:
  - Outfits und Accessoires für Avatar und Coach Peki erstellen und verwalten;
  - Daily-, Weekly- und Monthly-Challenges, zeitlich begrenzte Events;
  - Belohnungen und nachvollziehbare Korrekturbuchungen;
  - Leaderboards und Saisons;
  - Ticketing und Support, Benutzerverwaltung und Moderation;
  - Analytics und Systemstatus, Ankündigungen und Benachrichtigungen;
  - CMS für FAQ und weitere Inhalte;
  - Veröffentlichungstermine, wiederkehrende Vorlagen, Duplizieren von Inhalten;
  - Feature-Verwaltung und Admin-Aktivitätsprotokoll.

  Architekturvorschlag (nicht entschieden): separates Admin-Frontend mit eigenem Login, optional eigene Subdomain,
  gemeinsame Datenbank, serverseitige Rollen, 2FA und Audit-Log; die Entscheidung fällt erst in Phase 14. Die
  Datenstrukturen der Phasen 10–13 sollen eine spätere dynamische Inhaltsverwaltung ermöglichen (Inhalte als Daten
  statt fest im Code). Keine Implementierung und keine technischen Vorarbeiten vor Phase 14.
- **CP Arcade (langfristiger Produktbacklog, PO 9.5c – nur dokumentiert):** eigenes Endless-Runner-Minigame nach dem
  Spielprinzip von Subway Surfers, mit eigener Spielwelt, Grafiken und Animationen. Spielbar mit dem personalisierten
  CP-Avatar und seinen freigeschalteten Outfits; Hindernisse, Coins, Highscores, Gaming-Leaderboards, saisonale
  Spielwelten und Gaming-Events. Fitness-EXP und Gaming-Belohnungen bleiben strikt getrennt. Phase 10 berücksichtigt
  die spätere Wiederverwendbarkeit der Avatar-Technologie in Minigames; keine Festlegung auf 2D oder 3D. Keine
  Implementierung und nicht Teil des Pflichtumfangs der Web-App 1.0.

## Bekannte Migrationshistorie-Abweichungen

Die vollständige, am 13.12.2026 gegen den Live-Ledger geprüfte Zuordnung aller 22 Produktionsmigrationen steht in
[SUPABASE_AUDIT_7_2D.md](SUPABASE_AUDIT_7_2D.md) und maschinenlesbar in `supabase/production-migrations.json`
(Test: `tests/productionMigrationMapping.test.mjs`). Auszug der Garmin-Abweichungen:

| Migration | Repository-Version | Produktionsversion |
|---|---|---|
| Garmin Personal API | 20261130100000 | 20261201210519 |
| Garmin Sync Diagnostics | 20261201215051 | 20261201223527 |
| Garmin Activity Matching RPC | 20261202193000 | 20261202204958 |
| Garmin Duration Fields | 20261203220429 | 20261203220429 |
| Garmin Activity EXP Awards | 20261205021012 | 20261205021012 |

Keine Historie umschreiben und keine Migration wiederholen, um Timestamp-Abweichungen zu „beheben“.  


## Zweisprachigkeit – Implementierung in separatem PR

- App-weite DE-CH/EN-Lokalisierung läuft in `codex/app-i18n-de-en`, getrennt von PR #37 und ohne Produktionsänderung.
- Abnahme umfasst Katalog-Parität, persistente Sprachwahl, localeabhängige Anzeige, Desktop-/Mobile-Smokes und den vollständigen CI-/Vercel-Preview-Lauf.
- Nachgelagert: lokalisieren der PEKI Evidence-Komponente aus PR #37, sobald diese separat integriert ist.
- Phase 6.11 bleibt das spätere vollständige UI/UX-Redesign.

## App-wide i18n follow-up

PR #39 final QA is scoped to the existing app surfaces and remains separate from PR #37. The scientific PEKI Evidence component in PR #37 must be localized after that component is integrated; do not treat it as covered by PR #39. No production data, migrations, Garmin settings, EXP or training plans are changed by this work.


## Phase 6.10.8 – Individuelle Trainingspaces (Draft-Abnahme offen)

- Getrennte deterministische Pace-Engine und zweisprachige read-only Anzeige auf Basis datierter Test-/Wettkampfleistung sowie bestätigter aktueller Laufhistorie.
- Bei unzureichenden oder widersprüchlichen Daten ausschließlich Sprechtest/RPE; keine erfundenen Pace-Zahlen.
- Modellbänder sind Produktheuristiken aus VDOT-Modellannahmen; keine Laborschwellen, gemessene VO₂max oder individuelle Genauigkeitsgarantie. HR/HRV/Schlaf sind nicht erforderlich.
- Keine Änderungen gespeicherter Pläne, Datenbank, EXP oder Garmin.
- Offen bis CI/Preview und spätere Nutzerabnahme bestätigt sind: Ergebnisqualität bei realistischen Daten prüfen; VDOT-Formeln und Prozentbereiche nicht als medizinisch oder universell wissenschaftlich validiert darstellen.


## Phase 6.12 – App-spezifische Screenshot-OCR

- Phase 6.12.1 wird separat auf Basis von PR #48 vorbereitet: app-spezifische Parserprofile für Garmin Connect, Strava, Runna und Apple Fitness/Health, Erhalt der Einheiten-/Dauersemantik sowie sichere Unknown-Fallbacks.
- GitHub Actions Run #305 bestand auf Head 76a9025f6caddabf723bd3b9be1ce47056c0ffe5 (301 Tests, 286 bestanden, 0 fehlgeschlagen, 15 übersprungen; Deno, Build und isolierte DB-/Security-Checks erfolgreich).
- Echte Pixel-OCR ist offen: die Originalbilder liegen nur als Inline-Vorschau bzw. lokale Windows-Pfade vor und sind dem Cloud-Runner nicht als Dateien zugänglich. Keine Bildtests oder Genauigkeitswerte erfinden.
- Issue #46 bleibt bis zur Geräteabnahme offen.
