# Phase 9.4c.1 – Analyse und Konzept der Garmin-EXP-Vergabe

Status: Analyse- und Konzeptphase. Es gibt keine Implementierung, keine Migration, kein Edge-Deployment,
keine Secret-Änderung und keine EXP-Buchung. Dieses Dokument enthält bewusst **keine Produktionsdaten**:
Die aggregierten Zahlen zur bestehenden Historie stehen nur im Phasenbericht an den Product Owner.

Grundlage: Phase 6.10.4.6 ([PHASE_6_10_4_6_GARMIN_ACTIVITY_EXP.md](PHASE_6_10_4_6_GARMIN_ACTIVITY_EXP.md)),
Migration `20261205021012_garmin_activity_exp_awards.sql` und Edge Function `garmin-personal`.

## 1. Ist-Zustand

### 1.1 Übersicht: implementiert, aktiviert, vorbereitet

| Funktion | Implementiert | Produktiv aktiv | Bemerkung |
|---|---|---|---|
| Manueller Garmin-Sync (Personal API, max. 365 Tage, max. 1000 Aktivitäten, Sync-Lease) | ja | **ja** | nur Owner (`GARMIN_OWNER_USER_ID`), kein zeitgesteuerter Sync (`automaticSync: false`) |
| Import nach `garmin_activity_imports` (Upsert pro `provider_activity_id`) | ja | **ja** | Standardstatus `history_only` |
| Typzuordnung | ja | **ja** | running/trailrunning/treadmillrunning → running; cycling/biking → cycling; swimming/lapswimming/poolswimming → swimming; walking/hiking → walking; strengthtraining → strength; yoga → yoga; sonst `other` und wird verworfen |
| Duplikat-Kandidaten beim Sync (`findPotentialDuplicateCandidates`) | ja | **ja** | `possible_duplicate_count`, ein eindeutiger Kandidat wird vorgeschlagen |
| Manuelle Verknüpfung Import ↔ MYLVL-Aktivität (`link_garmin_activity`) | ja | **ja** | ändert weder EXP noch Aktivität |
| Timeline-Merge (9.4b): verknüpfte Importe zeigen Herkunft «Garmin» an der MYLVL-Aktivität | ja | **ja** | unverknüpfte Importe: «Verlauf · keine EXP» |
| EXP-Vorschau (`preview_awards`, read-only) | ja | **ja** (unabhängig vom Flag) | rechnet mit der Spiel-Engine, bucht nichts |
| Award Ledger `garmin_activity_award_ledger` + `reserve_garmin_activity_award` + Trigger | ja | deployt, **nie benutzt** | Ledger ist leer |
| Owner-bestätigte Vergabe (`award_pending` + `confirmAward: true`) | ja | **gesperrt/ungenutzt** | Flag `GARMIN_EXP_AWARDS_ENABLED` (Secret, Wert nicht gelesen); keine Buchung erfolgt |
| Automatische Vergabe beim Sync | ja | **nicht aktiviert** | Flag `GARMIN_EXP_AUTO_AWARDS_ENABLED`; `automatic_exp_awards_activated_at` ist nicht gesetzt, obwohl nach dem Deployment synchronisiert wurde |
| Screenshot-Duplikatschutz gegen Garmin-Aktivitäten (`reserve_screenshot_activity_award`) | ja | **ja** | ±15 min, Dauer ±5 min, Distanz ±max(50 m, 2 %) |
| Zeitgesteuerter Sync, Webhooks, Löschungserkennung | nein | – | – |

Die deployte Edge Function `garmin-personal` ist inhaltlich identisch mit dem Repository-Stand (geprüft per
Datei-Vergleich; nur die Importpfade der gebündelten `_shared`-Module unterscheiden sich).

### 1.2 Ablauf der vorbereiteten Vergabe

1. **Vorschau** `preview_garmin_activity_awards` (service_role) bestimmt pro Import einen Grund:
   Ledger-Status → `duplicate_suppressed` (verknüpft) → `pre_registration` (Start vor Kontoerstellung) →
   `requires_review` (Zukunft) → `unsupported` (nicht running/cycling/swimming) → `awaiting_data`
   (unvollständig) → `requires_review` (unplausibel) → Duplikatabgleich → `eligible`.
2. **Reservierung** `reserve_garmin_activity_award`: Sperrt den Sync-State (bricht mit `55P03` ab, wenn ein Sync läuft),
   setzt einen Advisory Lock pro Provider-Aktivität und einen pro `user:lokales Datum:Typ` (identisch mit dem
   Screenshot-Pfad), prüft alles serverseitig erneut, legt Aktivität (`source = 'garmin'`), Award-Attempt,
   Ledger-Zeile (`pending`) und `linked_activity_id` an.
3. **Finalisierung**: Edge Function rechnet mit `prepareAward` → `calculateActivityXp` (Regelversion 1.0.0) neu
   und ruft die bestehende transaktionale RPC `finalize_activity_award` auf. Der Trigger spiegelt den Status in
   Ledger und Import.

### 1.3 Regeln (unverändert zu übernehmen)

- Laufen 100 EXP/km (Tageslimit 30 km, danach ×0,5), Velo 20 EXP/km (100 km, ×0,5), Schwimmen 50 EXP/100 m
  (5000 m, ×0,5). Gehen braucht Schritt-Abgleich und ist für Garmin nicht berechtigt; Kraft/Yoga aus Garmin sind
  nicht berechtigt.
- Tageslimit zählt `pending` + `awarded` Attempts **und** ältere vergütete Aktivitäten ohne Attempt (Screenshot-Altbestand),
  pro lokalem Datum in der Profil-Zeitzone.
- Plausibilität: Dauer ≤ 48 h, Distanz-Obergrenzen, Pace-Grenzen je Typ, Puls 20–260, Kalorien ≤ 30 000,
  Höhenmeter 0–30 000, Kadenz 0–300 → sonst `requires_review`.
- Nur Aktivitäten ab Kontoerstellung.

### 1.4 Fehlerbehandlung und Wiederholung

- Garmin-Fehler werden auf sichere Codes abgebildet (`garmin_auth_failed`, `garmin_rate_limited`, `garmin_timeout` …),
  Diagnosen ohne Rohdaten.
- Sync-Lease verhindert parallele Syncs (`sync_in_progress`, 409).
- Abbruch zwischen Reservierung und Finalisierung: Der nächste Aufruf erhält die bestehende `pending`-Reservierung
  und finalisiert sie idempotent (gleicher `request_key`).
- Löschen und Neuimport (`clear`) stellt Status und Verknüpfung über den Ledger wieder her
  (`garmin_import_restore_award_link`); es entsteht keine zweite Vergabe.

### 1.5 Festgestellte Lücken

| # | Lücke | Wirkung |
|---|---|---|
| L1 | Automatik greift nur bei manuell ausgelöstem Sync. | «Automatisch» heisst: beim nächsten Sync, nicht sofort. |
| L2 | Fehler in der Award-Schleife nach bereits abgeschlossenem Sync liefern eine Sync-Fehlermeldung (502). | Missverständliche Anzeige; Daten sind gespeichert, Wiederholung nur, wenn die IDs erneut geliefert werden oder über die manuelle Vergabe. |
| L3 | `award_pending` vergibt alle berechtigten Importe auf einmal. | Keine Auswahl einzelner historischer Aktivitäten. |
| L4 | Nachträgliche Garmin-Änderungen überschreiben den Import; die vergütete Aktivität und EXP bleiben unverändert und werden nicht markiert. | Abweichung bleibt unsichtbar. |
| L5 | In Garmin gelöschte Aktivitäten werden nicht erkannt (nur Upsert). | Import und EXP bleiben bestehen. |
| L6 | Saisonzuordnung der Reservierung nach `now()`, nicht nach Aktivitätsdatum. | Rückwirkende Buchungen würden der laufenden Saison gutgeschrieben. |
| L7 | Zeitzone: Sync-Abgleich nutzt `GARMIN_OWNER_TIME_ZONE`, Vergabe nutzt `profiles.timezone`. | Bei abweichender Konfiguration Grenzfälle um Mitternacht. |
| L8 | Nur ein Owner (Personal API). | Mehrbenutzerbetrieb braucht später eine Provider-Abstraktion. |

## 2. Konzept automatische EXP-Vergabe

- **Formeln/Regeln**: ausschliesslich `calculateActivityXp` und die bestehenden SQL-Prüfungen; keine neue Formel.
- **Serverseitig**: Nur die Edge Function mit service_role reserviert und finalisiert; der Client sieht nur Status.
- **Idempotenz**: Eindeutigkeit `(user_id, provider, provider_activity_id)` und `(user_id, request_key)` im Ledger,
  ein Attempt pro Aktivität, `finalize_activity_award` liefert bei Wiederholung `duplicate: true`.
- **Parallelität**: Sync-Lease, Advisory Lock pro Provider-Aktivität, Advisory Lock pro `user:Datum:Typ` – derselbe
  Lock wie im Screenshot-Pfad, dadurch sind Garmin- und Screenshot-Vergaben am gleichen Tag serialisiert.
- **Erneuter Sync**: Ledger-Status ≠ `awaiting_data` → keine neue Reservierung.
- **Screenshot vor Garmin**: Der Abgleich findet die vergütete Screenshot-Aktivität → `duplicate_suppressed` und
  Verknüpfung ohne EXP. Bei mehreren Treffern `duplicate_review`.
- **Screenshot nach Garmin**: `reserve_screenshot_activity_award` erkennt die `garmin`-Aktivität → `duplicate`, keine EXP.
- **Bearbeitet in Garmin** (L4): keine automatische EXP-Korrektur. Neu: Beim Upsert eine Abweichung über der
  Toleranz als `exp_award_reason = 'provider_changed_after_award'` markieren und in der UI als «In Garmin geändert»
  anzeigen. Eine Korrektur erfolgt nur nach Prüfung durch den Product Owner.
- **Gelöscht in Garmin** (L5): EXP bleiben, solange kein Missbrauchsfall vorliegt. Optional: Aktivitäten aus dem
  synchronisierten Zeitraum, die Garmin nicht mehr liefert, als `provider_missing` markieren (nur Anzeige).
- **Tageslimiten**: unverändert, quellenübergreifend unter Lock.
- **Fehlende oder unplausible Daten**: `awaiting_data` wird beim nächsten Sync erneut geprüft; `requires_review` bleibt
  ohne EXP, bis es geprüft ist.
- **Level und Saison**: Die Buchung über `finalize_activity_award` aktualisiert die permanente Gesamt-EXP bzw. das Level.
  Die Saison wird nach dem Aktivitätsdatum zugeordnet (L6). Historische Buchungen ausserhalb einer Saison
  erhalten keine Saison.
- **Transparenz**: Die Statuslabels aus 9.4b (Detailansicht, Liste) werden ergänzt um «Automatisch gebucht»,
  «Wartet auf Daten», «Prüfung nötig», «Duplikat – über Screenshot vergütet» und «In Garmin geändert».
  Die Sync-Antwort meldet getrennt `processed` und `expAwarded` sowie einen Teilfehler (L2).

## 3. Historie – Optionen

| | A: nur Zukunft | B: einmalig rückwirkend | C: Historie bestätigen + Zukunft automatisch |
|---|---|---|---|
| Aufwand | minimal (Flag + Aktivierungsgrenze existieren) | klein (`award_pending` existiert) | klein–mittel (Auswahl pro Aktivität) |
| Fairness | berechtigte Läufe seit Registrierung bleiben ohne EXP | vollständig | vollständig, bewusst bestätigt |
| Risiko | gering | grösster sprunghafter Level-Anstieg ohne Einzelprüfung | gering; Vorschau + Einzelbestätigung |
| Nachvollziehbarkeit | hoch | mittel | hoch |

**Empfehlung: C.** Die Automatik für zukünftige Aktivitäten läuft über die bestehende, unveränderliche
Aktivierungsgrenze. Historische Aktivitäten werden in der Vorschau einzeln angezeigt und nur nach ausdrücklicher
Bestätigung des Owners gebucht, mit identischem Ledger, Locks und identischen Regeln. B ist C ohne Einzelprüfung;
A verwirft legitimerweise verdiente EXP.

## 4. Implementierungsplan (Phase 9.4c.2, nach Freigabe)

### 4.1 Dateien

- `supabase/functions/garmin-personal/index.ts`: `award_pending` mit optionaler Liste `providerActivityIds` (max. 100,
  nur `eligible`), Teilfehler-Antwort für die Automatik (L2), Zähler pro Status.
- `shared/domain/exp/awardService.ts`: Auswahlfunktion für bestätigte IDs (rein, testbar).
- `src/features/garmin/GarminSettingsCard.tsx`: Vorschau mit Einzelauswahl, Bestätigungsdialog, Ergebnis.
- `src/components/ActivityDetailSheet.tsx`, `src/components/ActivityList.tsx`, `src/features/activities/activityDays.ts`:
  zusätzliche Statuslabels.
- i18n DE/EN, `PROJECT_STATUS.md`, dieses Dokument.

### 4.2 Datenbank (additive Migration, separate Freigabe)

1. `reserve_garmin_activity_award`: Saison nach `started_at` statt `now()` (L6).
2. `upsert_garmin_activity_imports`: Markierung `provider_changed_after_award`, wenn der Ledger-Status `awarded` ist
   und sich Distanz/Dauer über die Duplikattoleranz hinaus ändern (nur Grund, keine EXP-Änderung).
3. Optional: Grund `provider_missing`.
4. Keine Änderung an Formeln, Ledger-Schlüsseln oder Berechtigungen. Fehlercodes nicht aus SQLSTATE-Klasse 40.

### 4.3 Sicherheit

service_role-only RPCs (unverändert), Owner-Prüfung, `confirmAward: true`, serverseitige Neuprüfung aller Bedingungen
bei der Reservierung, Flags fail-closed, unveränderliche Aktivierungsgrenze, keine Client-EXP-Werte.

### 4.4 Tests

- Unit: Auswahl bestätigter IDs, Statuslabels, Teilfehler-Antwort.
- SQL-Fixture (Supabase-Integration-CI, synthetische Daten):
  - parallele Reservierung derselben ID (zwei Sessions) → ein Ledger-Eintrag, eine Buchung;
  - Garmin und Screenshot desselben Laufs parallel → genau eine Buchung;
  - Screenshot vor bzw. nach Garmin → keine Doppelvergabe;
  - erneuter Sync, `clear` + Neuimport → keine neue Buchung;
  - Tageslimit über Quellen hinweg (30-km-Grenze);
  - geänderte Metriken nach der Vergabe → Markierung ohne EXP-Änderung;
  - Saisonzuordnung nach Aktivitätsdatum;
  - Sync-Lease blockiert Reservierung.
- E2E (Supabase-Double): Vorschau, Einzelbestätigung, Statusanzeige, Automatik-Ergebnis.
- PEKI: verknüpfte Garmin-Aktivität mit Buchung wird genau einmal gezählt.

### 4.5 Auswirkungen

- **Bestehende Daten**: keine Umschreibung; Importe bleiben `history_only`, bis sie bestätigt oder automatisch erfasst werden.
- **PEKI**: Eine Buchung erzeugt eine `activities`-Zeile (`source = 'garmin'`), die mit dem Import verknüpft ist; die Timeline führt beide zusammen.
  PEKI wertet vollständige Garmin-Daten bereits heute als `trusted`. Es entsteht keine Änderung an der PEKI-Logik oder an
  `PEKI_AUTO_APPLY_ENABLED`; der Test oben sichert das Nicht-Doppelzählen ab. Korrektur: Die serverseitige und die
  persönliche automatische Trainingsanpassung sind produktiv **aktiviert** und bleiben unverändert (siehe
  [GARMIN_EXP_9_4C2_IMPLEMENTATION.md](GARMIN_EXP_9_4C2_IMPLEMENTATION.md)).
- **Performance/Kosten**: Die Vorschau nutzt korrelierte Unterabfragen pro Import. Für hunderte Importe ist das unkritisch;
  ab mehreren tausend wäre eine Begrenzung auf den Sync-Zeitraum sinnvoll. Pro Buchung fallen zwei RPCs an.
  Kein zusätzlicher Dienst, keine Zusatzkosten. Ein zeitgesteuerter Sync würde zusätzliche Edge-Aufrufe und
  Garmin-Rate-Limits betreffen und ist eine separate PO-Entscheidung.

### 4.6 Vorbereitung Apple Health / Health Connect (nicht implementieren)

- Ledger hat bereits eine Spalte `provider` (Check aktuell nur `garmin-personal`): später um `apple-health` und `health-connect` erweitern.
- Provider-neutrales Domänenobjekt (Typ, Start, Dauer, Distanz, Datenqualität, Provider-ID) wie `GarminPersonalProvider.normalizeActivities`;
  die Prüfkette Vorschau → Reservierung → Finalisierung bleibt quellenunabhängig.
- Quellenübergreifender Duplikatabgleich: Bei mehreren Wearables zählt der erste vergütete Eintrag, weitere werden verknüpft.
- Mehrbenutzerbetrieb: Owner-Konstante durch Verbindungstabelle pro Benutzer ersetzen (L8).

## 5. Grenzen dieser Phase

Keine Implementierung, keine Produktionsdatenänderung, keine EXP-Buchung, keine Migration, kein Edge-Deployment, keine
Secrets, kein Merge/Deployment. PEKI-Automatik unverändert. Kamera-Abnahme 6.23 bleibt WAITING.
