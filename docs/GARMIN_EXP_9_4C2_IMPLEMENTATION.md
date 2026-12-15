# Phase 9.4c.2 – Garmin-EXP-Umsetzung (PR #66, produktiv seit Rollout 9.4d am 15.12.2026)

Grundlage: [GARMIN_EXP_9_4C_CONCEPT.md](GARMIN_EXP_9_4C_CONCEPT.md) (9.4c.1), PO-Entscheide vom 15.12.2026
(Variante C). Alles in dieser Phase ist Repository-Code und isoliert getestet. Keine produktive Migration, kein
Edge-Deployment, keine Secret- oder Schalteränderung, keine historische Buchung.

## 1. Umgesetzte Funktionen

| Bereich | Umsetzung |
|---|---|
| Historische Buchung | Vorschau (schreibgeschützt) mit Einzelauswahl, «Alle berechtigten Aktivitäten auswählen», Anzahl und geschätzte EXP pro Aktivität und gesamt, Gründe für ausgeschlossene Aktivitäten (ausklappbar), Bestätigungsdialog (`role=alertdialog`), Ergebnisübersicht gebucht/übersprungen/fehlgeschlagen mit Gründen. Fehlgeschlagene bleiben auswählbar. |
| Server-Prüfung | `award_pending` nimmt nur `providerActivityIds` (max. 100 pro Anfrage, Format geprüft, dedupliziert). Der Server liest die Vorschau neu, prüft pro Aktivität Berechtigung, Registrierungszeit, Duplikate und Tageslimits und berechnet die EXP selbst. EXP-Werte oder andere Felder aus dem Client werden ignoriert. Ohne Auswahl: HTTP 400 `selection_required`. |
| Automatik | Nur bei manuellem Sync, nur bei `GARMIN_EXP_AUTO_AWARDS_ENABLED=true` (bleibt aus). Dauerhafte, einmalig schreibbare Aktivierungszeit in eigener Tabelle; massgebend ist der Aktivitätsstart, nicht der Importzeitpunkt. Ältere Aktivitäten nur über die Bestätigung. |
| Getrennte Ergebnisse | Import und EXP-Buchung sind getrennt: Ein Buchungsfehler macht den Import nicht ungültig (`award.status = failed`, `retry = next_sync`). Teilergebnisse werden gemeldet (`completed`/`partial`/`failed`). |
| Wiederholung | Offene Buchungen (`eligible`/`pending`) werden beim nächsten Sync erneut versucht; `awaiting_data` nur, wenn die Aktivität im aktuellen Sync neu geliefert wurde. Dauerhafte Konflikte (Duplikat, Prüfung nötig, nicht unterstützt, vor Registrierung) werden permanent im Ledger festgehalten und nie automatisch wiederholt. Nach 3 Fehlern in Folge bricht ein Stapel ab (`not_attempted`), keine Endlosschleife. |
| Statusanzeige | Aktivitätenliste und Detaildialog: Automatisch gebucht, Manuell bestätigt und gebucht, Keine EXP gebucht, Wartet auf Daten, Prüfung nötig, Über Screenshot vergütet, In Garmin geändert (DE/EN). Geschätzte EXP erscheinen nie als gebuchte EXP. Details ausklappbar. |
| Änderungen | Ändert Garmin Typ, Start (> 1 s), Dauer (> 1 s) oder Distanz (> 1 m) einer gebuchten oder geprüften Aktivität, wird das markiert (`provider_changed_at`, `provider_change_fields`). Die EXP bleiben, die Buchungsgrundlage (`award_basis`) bleibt unverändert. Kehrt Garmin zu den gebuchten Werten zurück, verschwindet die Markierung. |
| Löschungen | **Nicht umgesetzt (technische Grenze).** Die Garmin Personal API liefert zeitlich begrenzte, seitenweise Suchergebnisse ohne Löschereignisse. Fehlt eine Aktivität in einer Antwort, ist das kein Beweis für eine Löschung. «In Garmin gelöscht» wird deshalb nie angezeigt; es gibt keine spekulative Erkennung. |

## 2. Buchungs- und Duplikatmechanismen

Alle Buchungen laufen über die bestehende Infrastruktur: `reserve_garmin_activity_award` (Advisory-Locks pro
Provider-ID und pro `user:local_date:type`, Sync-Lease-Prüfung), dauerhaftes Ledger `garmin_activity_award_ledger`,
`activity_award_attempts` und das idempotente `finalize_activity_award`.

| Risiko | Schutz | Test |
|---|---|---|
| Re-Sync | Ledger-Eintrag pro Provider-ID ist dauerhaft; Reservierung gibt `awarded` zurück | DB-Fixture Abschnitt 5, Edge-Unit |
| Parallele Anfragen | Advisory-Lock pro Provider-ID; gleiche Request-Key; `finalize` idempotent | CI-Race automatisch ↔ bestätigt (genau 1 Buchung) |
| Garmin + Screenshot | Screenshot-Guard (±15 min, Dauer ±5, Distanz ±2 %) in beide Richtungen; `duplicate_suppressed` | DB-Fixture Abschnitt 7, bestehender Cross-Source-Race |
| Löschen + Re-Import | Ledger überlebt `clear_garmin_data`; Restore-Trigger setzt Status, Modus und Link | DB-Fixture Abschnitt 5, Smoke-Test |
| Tageslimit über Quellen | Gemeinsamer Zürcher Tag (`local_date`) und Tagesmetrik über alle Quellen | DB-Fixture Abschnitt 8 (25 km Screenshot + 10 km Garmin → 750 EXP) |
| Fremde Aktivitäten | Owner aus JWT; Reservierung nur für eigene Importe (P0002); Ledger/RPCs nur `service_role` | DB-Fixture Abschnitt 10, Smoke-Test |
| Doppelter Level-/Saisonfortschritt | Fortschritt nur per Trigger auf der einen `experience_transactions`-Zeile | DB-Fixture Abschnitt 3 (season_progress 1200) |
| Endlose Wiederholung | Permanente Ledger-Status; Abbruch nach 3 Fehlern; kein SQLSTATE-Klasse 40 | Unit `runAwardBatch`, `postgrestRetrySafety` |
| Abgebrochene/teilweise Stapel | Gleiche Request-Key setzt fort; gebuchte werden übersprungen | DB-Fixture Abschnitt 9, Unit |

## 3. Migration (Vorschlag) und Wirkung auf bestehende Daten

Datei: `supabase/proposals/garmin_exp_awards_9_4c2.sql` (nicht in `supabase/migrations`, nicht angewendet,
idempotent, zweimal anwendbar).

- `profiles.timezone`: Standard `Europe/Zurich`; alle Profile werden auf `Europe/Zurich` gesetzt und dort
  festgehalten (Trigger `profiles_pin_zurich_timezone`, Client-Recht `UPDATE(timezone)` entzogen). **Korrektur 9.4c.4:**
  Die frühere Aussage «Nutzer können die Zeitzone nicht ändern» war falsch – Phase 2 hatte `authenticated` das
  Spaltenrecht `UPDATE(timezone)` gegeben (kein App-Code nutzt es). Wirkung: alle Buchungen (Garmin, Screenshot,
  manuell, Kamera, Nose Counter) verwenden denselben Zürcher Kalendertag.
- Bestehende Buchungsversuche (`activity_award_attempts.local_date`) werden auf den Zürcher Tag ihrer Aktivität
  umdatiert; der ursprüngliche Wert bleibt in der neuen Spalte `local_date_recorded` erhalten (Abschnitt 8).
- Neue private Tabelle `garmin_exp_award_activation` (RLS, keine Rechte für Client-Rollen, einmalig schreibbar);
  eine bestehende Aktivierungszeit wird übernommen. `clear_garmin_data` und Re-Connect setzen sie nicht zurück.
- Additive Spalten: Ledger `award_mode`, `award_basis`; Importe `exp_award_mode`, `provider_changed_at`,
  `provider_change_fields`. `award_basis` wird für bestehende Ledger-Zeilen aus der eigenen Garmin-Aktivität ergänzt.
- `reserve_garmin_activity_award(uuid, text, text)` **ohne Standardwert** ersetzt die 2-Argument-Variante; die
  2-Argument-Signatur bleibt nur als Sperre bestehen, die jeden Aufruf mit `22023` ablehnt (Abschnitt 9). Saison nach Aktivitätsdatum; liegt die Aktivität
  ausserhalb einer laufenden Saison oder ist die Saison beendet, gibt es nur permanente EXP (keine rückwirkende
  Saisonzuordnung).
- Unverändert: bestehende EXP-Transaktionen (Beträge, Zeitpunkte, Schlüssel), EXP-Beträge und Status der
  Buchungsversuche, Saisonfortschritt, Level, Aktivitäten, EXP-Formeln, Tageslimits, Validierungsregeln,
  Vorschaufunktion, `finalize_activity_award`, Kamera- und Nose-Counter-Funktionen.
- 9.4c.8: Die Migration verändert keine offene Reservierung. Sie läuft nur im Wartungszustand `frozen` und nur, wenn
  keine offene Reservierung (Buchungsversuch `pending`, Garmin-Ledger `pending`) existiert; sonst bricht sie mit
  `MP412` ohne Änderung ab (Abschnitt 12). Die 9.4c.6-Neuausstellung und der Finalisierungs-Trigger sind entfernt.
- Aufrufer geprüft: `reserve_garmin_activity_award` nur in `garmin-personal`; `activate_garmin_auto_awards` nur im
  Sync; `clear_garmin_data` nur in `garmin-personal`; Statuswechsel von Buchungsversuchen nur in
  `finalize_activity_award` (Unit-Test).

## 4. PEKI

Eine Garmin-Buchung erzeugt eine `activities`-Zeile (`source = 'garmin'`), die mit dem Import verknüpft ist. Die
Timeline (Browser und `peki-adaptive`) materialisiert für eine Verknüpfung nie eine zweite Zeile; PEKI zählt die
Einheit einmal (Test `garminExp94c2Timeline`). Pläne, Anpassungsregeln und Prognosen sind unverändert.

**Korrektur (verbindlich):** Der Bericht zu 9.4c.1 hielt fälschlich fest, `PEKI_AUTO_APPLY_ENABLED` bleibe aus.
Letzter bestätigter Produktionszustand: serverseitige automatische Trainingsanpassung **aktiviert**, persönliche
automatische Anpassung **aktiviert**. Beide bleiben unverändert; diese Phase liest, setzt oder ändert keine Secrets.

## 5. Tests

- DB (PostgreSQL 17, CI-Job `verify`): `garmin-exp-9-4c2-assertions.sql` (Zürich-Standard, Aktivierung,
  Historie/Automatik, Saison inkl. Grenze und beendeter Saison, Statusarten, Idempotenz, `partial` → vollständig,
  Re-Sync/Re-Import, Änderungsmarkierung, Screenshot vor/nach Garmin, Tageslimit, Mitternacht/DST, Abbruch und
  Teilstapel, fremde IDs, Rechte), paralleler Race automatisch ↔ bestätigt, alle bestehenden Garmin-Award-Fixtures
  auf frischer Datenbank mit Vorschlag.
- Unit: `garminExpAwards94c2`, `garminExp94c2Timeline`, angepasst `garminActivityAwards`.
- Browser (Playwright, Supabase-Double): `garmin-exp-awards.e2e.mjs` (Auswahl, Schätzung, Gründe, Abbrechen,
  Bestätigen, nur IDs gesendet, Ergebnis, > 100 Aktivitäten in Paketen, DE/EN, deaktivierte Vergabe, Sync-Meldung,
  Statusanzeigen), angepasst `session-security` 4b.
- Authentifizierter Smoke (`garmin-ui-smoke.yml`): Vorschlag nach der Garmin-Kette angewendet; Auswahl → Bestätigung
  → 500 EXP, gefälschte EXP-Werte und fremde IDs werden ignoriert, Anfrage ohne Auswahl 400.

## 6. Verbindliche Rollout-Reihenfolge (9.4c.8, jeder Schritt separat freizugeben)

Grundlage ist die kontrollierte Wartungsphase aus Abschnitt 12 (`supabase/proposals/exp_award_maintenance_9_4c8.sql`).
Jede Gate-Bedingung muss nachweislich erfüllt sein; ein unbekannter, fehlender, widersprüchlicher oder nicht
prüfbarer Zustand **stoppt den Rollout**. Es gibt keine automatische Freigabe: Jeder Zustandswechsel erfolgt
ausschliesslich durch den Owner mit `set_exp_award_maintenance(<zustand>, <grund>)`.

**Gates**

- **G1 – Garmin-Schalter.** `status` der produktiven `garmin-personal` (Owner-Konto) meldet `expAwardsEnabled`,
  `automaticExpAwardsEnabled` und `automaticExpAwardsActivationPending` jeweils `false`
  (`tests/tools/garmin-rollout-gate.mjs`, fail-closed; Abschnitt 11). Secrets nur nach Namen prüfen, nie lesen.
- **G2 – Keine ungelösten offenen Reservierungen.** `select public.exp_award_maintenance_status()` (Owner, read-only)
  meldet `open_reservations = 0` und `open_garmin_ledger_reservations = 0`. Nur die Anzahl genügt nicht: die
  Aufschlüsselung `open_reservations_by_source` muss leer sein. Bleibt in `frozen` eine Reservierung offen, **stoppt der
  Rollout**: Sie wird gemeldet, nicht gelöscht, storniert oder auf unklarer Grundlage finalisiert (9.4c.12). Zusätzlich
  prüft die Migration selbst unter ihren Sperren genau null offene Reservierungen.
- **G3 – Alle EXP-Wege im sicheren Wartungszustand.** `state = 'frozen'`,
  `other_sessions_writing_booking_tables = 0`, `safe_for_timezone_migration = true`. Die Sperre liegt in Triggern auf
  den Buchungstabellen und greift für jede Edge- und Funktionsversion (alte und neue).
- **G4 – Migration und Edge-Kompatibilität.** Migration erfolgreich (Version eingetragen), danach
  `timezone_migration_applied = true`, alle Profile Europe/Zurich, EXP-Summe, Level, Saison und Transaktionszahl
  unverändert gegenüber der Messung vor der Migration (Aggregat nur im Chat); neue Edge Functions deployt.
- **G5 – Freigabe.** Erst wenn G1–G4 dokumentiert erfüllt sind: `set_exp_award_maintenance('open', …)`.

**Reihenfolge**

1. G1 prüfen.
2. Wartungs-Proposal als Migration anwenden (Zustand `open`, ohne Wirkung auf Buchungen; ersetzt Screenshot-,
   Kamera- und Nose-Counter-Reservierung um je einen reinen Lese-Zweig für Wiederholungen).
3. Edge Function `award-activity` deployen (lässt Kamera-/Nose-Counter-Wiederholungen ausserhalb des Zeitfensters
   zur Datenbank durch; mit der alten Datenbank identisches Verhalten, weil diese ausserhalb des Fensters ablehnt).
4. `draining`: keine neuen Reservierungen mehr. Offene Reservierungen werden über die App wiederholt
   (gleicher Request-Key) und mit ihrem Reservierungs-Snapshot gebucht; Status G2 prüfen. Gehaltene Fälle → PO.
5. `frozen`: keine Finalisierung, keine EXP-Transaktion mehr. G2 und G3 prüfen.
6. Zeitzonen-Migration (`garmin_exp_awards_9_4c2.sql`) einzeln anwenden; sie prüft Zustand und offene Reservierungen
   selbst unter Sperren und bricht sonst ohne Änderung ab.
7. Edge Function `garmin-personal` deployen.
8. Frontend (Merge/Vercel).
9. G4 prüfen, dann G5: `open`.
10. Später und separat: `GARMIN_EXP_AWARDS_ENABLED`, danach `GARMIN_EXP_AUTO_AWARDS_ENABLED`.

**Fehler, Zeitüberschreitung, unterbrochener Rollout**

- Migration bricht ab (Vorbedingung `MP412`, `lock_timeout` 15 s, sonstiger Fehler): Transaktion vollständig
  zurückgerollt, Zustand bleibt `frozen`, Buchungen bleiben gesperrt. Ursache beheben (z. B. `draining`, offene
  Reservierung behandeln, wieder `frozen`) und erneut ausführen; die Migration ist wiederholbar (CI: Abbruch und
  zweifacher Lauf). Kein automatisches `open`.
- Rollout soll ganz abgebrochen werden (Migration nicht angewendet): Owner setzt bewusst `open`; die Datenbank
  verhält sich wie vor der Wartung (alte Zeitzonenregeln), alle Edge-Versionen bleiben kompatibel.
- Edge- oder Frontend-Deployment scheitert nach erfolgreicher Migration: Zustand bleibt `frozen`; erst nach
  erfolgreichem Deployment und G4 freigeben. Die alte `garmin-personal` bleibt nach der Migration fail-closed
  (`22023`/`MP412`), die alte `award-activity` bucht korrekt (CI `deployed-edge-compat.mjs`).
- Ein fehlender Wartungsdatensatz gilt als `frozen` (fail-closed).

**Kompatibilitätsmatrix**

| Datenbank | Wartung | `award-activity` | `garmin-personal` | Verhalten |
|---|---|---|---|---|
| alt | – | alt | alt | heutiger Produktionszustand (`award-activity` ist gegenüber `main` unverändert) |
| + Wartung | open | alt | alt | wie heute (Screenshot-Wiederholung liefert den eigenen Snapshot) |
| + Wartung | draining | alt/neu | alt | neue Reservierungen aller Quellen `MP503`; laufende/offene werden mit ihrem Reservierungs-Snapshot fertig gebucht |
| + Wartung | frozen | alt/neu | alt | jede Finalisierung und EXP-Transaktion `MP503`; nichts geschrieben |
| + Migration | frozen | alt/neu | alt/neu | weiterhin `MP503` |
| + Migration | open | alt/neu | neu | Sollzustand; alte `award-activity` bucht identisch (CI), alte `garmin-personal` fail-closed |

## 7. Offene Risiken und Grenzen

- Löschungen in Garmin werden nicht erkannt; Änderungen nur, wenn Garmin die Aktivität erneut liefert.
- Die Vorschau rechnet pro Import mit korrelierten Unterabfragen; bei mehreren tausend Importen wäre eine
  Begrenzung nötig. Pro Buchung zwei RPCs; 100 Aktivitäten pro Anfrage.
- Die Zeitzonen-Vereinheitlichung ändert den Tagesbezug von Profilen mit `UTC`. Produktion (nur Aggregat, im Chat
  gemeldet): genau ein Profil mit `UTC`. Abgeschlossene Versuche werden umdatiert (Abschnitt 8); EXP, Level und
  Saison bleiben unverändert.
- Nutzer können die Zeitzone nach der Migration nicht mehr ändern (bewusste Rechte-Einengung).
- `daily_step_settlements.local_date` wird nicht umdatiert (keine Schreibfunktion vorhanden).
- Während `draining`/`frozen` sind EXP-Buchungen für alle Nutzer pausiert (`MP503`, «try again later»); die App zeigt
  die bestehende Fehlermeldung. Bei einem Nutzer ist die Wartung kurz planbar.
- Die Kalenderprüfung (Abschnitt 13) folgt den Datenquellen der heutigen Tageslimitberechnung; ändert sich diese
  später, muss die Prüfung mitgeführt werden (Unit-Test vergleicht die Kriterien).
- Offene Reservierungen beim Einfrieren (z. B. Kamera/Nose Counter ausserhalb ihres Zeitfensters, Garmin bei
  ausgeschalteten Schaltern) blockieren die Migration; sie werden gemeldet und brauchen einen PO-Entscheid.
  Produktion (lesend, 15.12.2026): keine offene Reservierung.
- Reservierungen, die während `draining` fertig gebucht werden, verwenden ihren Snapshot nach altem Kalender (keine
  rückwirkende Korrektur, PO-Entscheid 9.4c.12).
- Die Zusammenfassungszeile der Vorschau zeigt den Stand der Vorschau.

## 8. Phase 9.4c.4 – Tageslimit beim Zeitzonenwechsel (Codex P1)

**Problem:** Bestehende Versuche wurden mit dem UTC-Tag in `local_date` gespeichert. Nach dem Wechsel auf
Europe/Zurich hätte die Limitsumme z. B. einen Versuch vom 14.01.2025 23:30 UTC (Zürich: 15.01.) nicht dem 15.01.
zugerechnet → Limit zu hoch, EXP zu viel.

**Lösung:** In derselben Transaktion wie der Zeitzonenwechsel wird jeder Versuch, dessen `local_date` vom Zürcher Tag
seiner Aktivität abweicht, umdatiert: `local_date_recorded := coalesce(local_date_recorded, local_date)`,
`local_date := (activities.activity_date at time zone 'Europe/Zurich')::date`.

**Warum `local_date` selbst (und nicht nur eine Zusatzspalte):** `local_date` dient ausschliesslich der
Limit-Gruppierung und dem Advisory-Lock-Schlüssel aller sechs Reservierungs-/Vorschaufunktionen
(`reserve_activity_award`, `reserve_screenshot_activity_award`, `reserve_camera_exercise_award`,
`reserve_nose_counter_award`, `reserve_garmin_activity_award`, `preview_garmin_activity_awards`). Eine separate
Limit-Spalte hätte alle sechs produktiven SECURITY-DEFINER-Funktionen neu definieren müssen (grösseres Risiko). Die
Originaldaten bleiben vollständig erhalten (`local_date_recorded`); die Umdatierung ist damit nachvollziehbar und
umkehrbar.

**Eigenschaften:**
- Alle Quellen erfasst (Screenshot, manuell, Garmin, Kamera, Nose Counter), auch offene Reservierungen (`pending`)
  und nicht limitrelevante Versuche – keine Zeile geht verloren oder wird doppelt gezählt (Zeilenzahl unverändert).
- Keine Änderung an `exp_amount`, `status`, `metric_amount`, EXP-Transaktionen, Aktivitäten, Level- oder
  Saisonfortschritt (Snapshot-Vergleich im Test).
- Fehlende Zeitstempel: `activities.activity_date` ist `NOT NULL`, zusätzlich Guard `is not null`.
- Wiederholbar: zweiter Lauf ändert nichts (`is distinct from`), `coalesce` überschreibt den Originalwert nie.
- Race: `lock table profiles in access exclusive mode` zu Beginn. Jede Reservierung liest zuerst `profiles`; laufende
  Reservierungen werden vor der Umdatierung fertig, spätere warten und lesen dann Zürich.
- Performance: Ein einmaliges Update über einen Join auf den Primärschlüssel; alle Limitabfragen nutzen weiterhin
  `activity_award_daily_lock_idx (user_id, local_date, activity_type, status)`. Die Garmin-Vorschau rechnet
  Legacy-Aktivitäten ohne Versuch bereits mit dem Zürcher Tag.

**Nachweis:** `tests/fixtures/garmin-exp-9-4c4-pre-migration.sql` legt Versuche mit dem alten Code und UTC an,
`garmin-exp-9-4c4-assertions.sql` prüft nach zweimaliger Migration: vor/nach Zürcher Mitternacht, Winter- und
Sommerzeit (inkl. Umstellungswochenenden), Jahreswechsel, Garmin + Screenshot am selben Zürcher Tag, Kamera, Nose
Counter, manuell, offene Reservierung, erschöpftes Limit mit halbem Satz, unveränderte EXP-Historie; paralleler Race
zweier Garmin-Buchungen auf einem umdatierten Tag. Gegenprobe ohne Umdatierung: Garmin am 15.01. sieht 0 statt 25 km.

## 9. Phase 9.4c.4 – Sicherer Zwischenzustand (Codex P2)

**Problem:** Die alte Edge Function ruft `reserve_garmin_activity_award` ohne `p_award_mode` auf; mit dem früheren
Standardwert `'confirmed'` hätte ein automatischer Sync die Aktivierungsgrenze umgangen.

**Lösung (fail-closed, unabhängig von der Deployment-Reihenfolge):** Der Modus hat keinen Standardwert; die
2-Argument-Signatur ist eine reine Sperrfunktion (`22023`, keine Schreibzugriffe, nur `service_role`). Fehlender,
`null` oder ungültiger Modus → `22023`. Die Edge Function übergibt immer einen expliziten Modus.

**Tests:** DB-Fixture (alte Aufrufform benannt und positionsbezogen, `null`, `'CONFIRMED'` → abgelehnt ohne
Schreibzugriff; Historie im Automatikpfad → übersprungen; reguläre Automatik nach Aktivierung → gebucht; explizite
Bestätigung → gebucht), Smoke-Test gegen PostgREST (alte Aufrufform und ungültige Modi ohne Ledger-Änderung), Unit
(Edge übergibt immer den Modus; deaktivierte Schalter stoppen vor jeder Reservierung).

## 10. Phase 9.4c.6 – ersetzt durch 9.4c.8

Die 9.4c.6-Lösung (Neuausstellung offener Snapshots in der Migration, Finalisierungs-Trigger mit Snapshot-Echo,
`daily_metric_before_recorded`/`basis_reissued_at`) ist entfernt. Codex wies nach, dass die konservative
Gegenseitig-Zählung offener Reservierungen dauerhaft zu wenig EXP vergab (20 km vergeben, zwei offene 10-km-Läufe:
2 × 500 statt 1'000 + 500). Der Buchungslebenszyklus (Reservierung → `prepareAward` → `finalize_activity_award`)
ist unverändert wie auf `main`.

## 11. Phase 9.4c.6 – weiterhin gültig

- Garmin-Schalter im Gate: drei Statusfelder, fail-closed (`evaluateGarminRolloutGate`,
  `tests/tools/garmin-rollout-gate.mjs`, `garminAwardSwitchStatus`).
- Garmin-Altreservierungen der 2-Argument-Signatur werden nur nach Neuprüfung finalisiert (`MP412`).

## 12. Phase 9.4c.8 – Kontrollierte Wartungsphase und faire EXP-Vergabe

**Architektur.** Einzeiliger Zustand `exp_award_maintenance` (`open` → `draining` → `frozen` → `open`), nur für den
Owner änderbar (allen API-Rollen inkl. `service_role` entzogen). Drei Trigger, die pro Statement aufgelöst werden
und daher für jede alte und neue Funktions- und Edge-Version gelten:

| Trigger | `open` | `draining` | `frozen` |
|---|---|---|---|
| neue Reservierung (INSERT `activity_award_attempts`; alle Quellen inkl. manuell) | erlaubt | `MP503` | `MP503` |
| Finalisierung (`pending` → final) | erlaubt | erlaubt (9.4c.12; vorher kalenderabhängig `MP412`) | `MP503` |
| EXP-Transaktion (INSERT `experience_transactions`) | erlaubt | nur zu einer offenen Reservierung | `MP503` |

`finalize_activity_award` ist der einzige Schreiber von EXP-Transaktionen und Versuchsstatus, `daily_step_settlements`
hat keinen Schreiber (Unit-Test); damit sind alle EXP-Wege erfasst.

**Fairer EXP (P1).** Offene Reservierungen werden vor der Migration in `draining` mit ihrem gespeicherten
Reservierungs-Snapshot gebucht. Snapshots entstehen sequenziell (Advisory-Lock pro Tag und Typ), daher ist die Summe
exakt: 20 km vergeben + 10 km (Snapshot 20 → 1'000) + 10 km (Snapshot 30 → 500) = 1'500. Die Migration verlangt null
offene Reservierungen, Neuausstellung und Snapshot-Echo entfallen. Eine Reservierung, deren Snapshot sich durch den
Kalenderwechsel ändern würde (`exp_award_attempt_calendar_shifted`), wird nicht gebucht (`MP412`, bleibt offen) und
im Status als `calendar_shift_review` gemeldet → Rollout blockiert, PO entscheidet (Wartung abbrechen und nach altem
Kalender buchen lassen oder separat freigegebene Korrektur). Nach der Migration: 25 km vergeben + 10 km am selben
Zürcher Tag → genau 750.

**Race-sichere Migration (P1).** Die Migration nimmt zuerst `SHARE` auf den Wartungszustand und `ACCESS EXCLUSIVE`
bzw. `EXCLUSIVE` auf `profiles`, Versuche, Transaktionen, Ledger und Importe (`lock_timeout` 15 s), prüft danach in
derselben Transaktion Zustand `frozen` und null offene Reservierungen und bricht sonst mit `MP412` ab. Zwischen
Prüfung und Änderung kann keine Reservierung entstehen. Ein alter Finalizer, der seine Zeilensperre schon vor der
Migration hält, wird beim Statuswechsel vom Trigger abgewiesen (`MP503`) oder – wenn er vor `frozen` endet – vor der
Migration fertig; die Migration wartet auf seine Sperren. Ein Finalizer hinter der Migrationssperre sieht nach ihr
eine abgeschlossene Buchung (Duplikat) oder `MP503`.

**Kamera und Nose Counter (P2).** Ausserhalb des Zeitfensters (15 min / 3 h) beantwortet die Reservierung nur noch
eine Wiederholung desselben Nutzers mit demselben Request-Key und exakt derselben gespeicherten Aktivität
(Kamera: Quelle, Session, Datum, Typ, `exercise_validation`; Nose Counter: Quelle, Schlüssel, Datum, Typ,
Wiederholungen, Dauer, Metrik) mit dem bestehenden Versuch und Snapshot – ohne Schreibzugriff. Abweichung → `MP422`;
fremder Nutzer oder neuer Schlüssel → unverändert Zeitfensterfehler. Keine erneute Vergabe (Finalisierung ist
idempotent), keine Umgehung der Validierung, keine Lockerung für neue Aktivitäten. Screenshot/manuell: eigene
Wiederholung liefert den bestehenden Versuch (statt Duplikat ohne Snapshot).

**Statusfunktion.** `exp_award_maintenance_status()` (Owner): Zustand, offene Reservierungen nach Quelle und
Behandlung, offene Ledger-Reservierungen, andere schreibende Sitzungen auf den Buchungstabellen, Migrationsstand,
`safe_for_timezone_migration`.

**Tests (echtes PostgreSQL, CI-Job `verify`).**
- `garmin-exp-9-4c8-pre-maintenance.sql`: Ausgangslage über echte RPCs, Codex-Reproduktion (9.4c.6-Regel 1'000,
  Reservierungs-Snapshots 1'500).
- `garmin-exp-9-4c8-draining.sql`: neue Buchungen aller Quellen `MP503`, A1/A2 → genau +1'500, kalenderabhängige
  Reservierung `MP412` (zurückgerollt), Recovery-Fälle (fremder Nutzer, abweichende Daten, neuer Schlüssel, exakte
  Wiederholung), Status blockiert.
- `garmin-exp-9-4c8-frozen.sql`, `-pre-migration.sql`, `-assertions.sql`, `-post-release.sql`: Finalisierung gesperrt,
  Migration bricht in `draining` und mit offener Reservierung ab und läuft danach zweimal; Historie, Level, Saison
  unverändert; nach Freigabe 25 km + 10 km → genau 750.
- `garmin-exp-9-4c8-race-*.sql` (frische Datenbank): alter Finalizer hält seine Zeilensperre vor der Migration,
  Reservierung zwischen Gate und Migration, Finalizer und Buchungen aller Quellen hinter der Migrationssperre;
  danach `tests/tools/deployed-edge-compat.mjs` mit der Buchungslogik von `main` und dieses PR.
- `tests/tools/drain-open-reservations.mjs`: bucht offene Reservierungen in `draining` über die echte Buchungslogik.

## 13. Phase 9.4c.10 – Kalenderprüfung mit historischen EXP-Aktivitäten (in 9.4c.12 entfernt)

**Befund.** `exp_award_attempt_calendar_shifted` verglich nur andere Buchungsversuche. Die Garmin-Reservierung
(`reserve_garmin_activity_award`, deployt und im Vorschlag) zählt für das Tageslimit zusätzlich historische Aktivitäten
ohne Buchungsversuch mit positiver Aktivitäts-EXP-Transaktion. Reproduktion: 25 km am 14.01. 23:30 UTC vergütet ohne
Versuch, Garmin 10 km am 15.01. 00:30 UTC offen (Snapshot 0). Unter UTC verschiedene, unter Europe/Zurich gleiche Tage.
Die alte Prüfung erkannte das nicht; in `draining` wäre die Reservierung mit 1'000 statt 750 EXP gebucht worden
(lokal gegen die alte Funktion nachgewiesen).

**Korrektur** (nur `supabase/proposals/exp_award_maintenance_9_4c8.sql`). Die Prüfung verwendet genau die Datenquellen
der Tageslimitberechnung, die den Snapshot erzeugt hat:

| Quelle der offenen Reservierung | Tageslimitberechnung (Snapshot) | Kalenderprüfung |
|---|---|---|
| alle | andere Versuche: gleicher Nutzer, Tag (`local_date`), Typ, Metrik, `counts_toward_cap`, Status `pending`/`awarded` | dieselben Kriterien, Metrik > 0 |
| Garmin | zusätzlich historische Aktivitäten ohne Versuch: gleicher Nutzer, `canonical_activity_type`, positive `activity`-EXP-Transaktion, Aktivitätstag in der Profil-Zeitzone (ungültig → UTC), Distanz nach Typ (Schwimmen in Metern) | dieselben Kriterien, Beitrag > 0; Aktivitäten mit Versuch nur über die erste Zeile (keine Doppelzählung) |
| Screenshot, manuell, Kamera, Nose Counter | keine historischen Aktivitäten ohne Versuch | nicht relevant (können deren Snapshot nicht ändern) |

Verschoben ist eine Reservierung, wenn eine relevante Buchung im Reservierungskalender auf ihrem Tag liegt, im Zürcher
Kalender aber nicht, oder umgekehrt (beide Richtungen). Lässt sich der Reservierungskalender nicht reproduzieren (Zeitzone
nach der Reservierung geändert), gilt sie als verschoben (fail-closed). `calendar_shift_review` wird in der Statusfunktion
vor `garmin_requires_exp_switch` gemeldet. Wartungsarchitektur, Trigger, Gates G1–G5, EXP-Formeln und historische
EXP-Buchungen bleiben unverändert. Gegenüber 9.4c.8 zählt die Prüfung Versuche mit Status `ineligible`,
`requires_review` oder `expired` nicht mehr mit (die Tageslimitberechnung zählt sie auch nicht).

**Tests (echtes PostgreSQL, CI-Job `verify`).**
- `tests/fixtures/garmin-exp-9-4c10-calendar.sql`: Codex-Reproduktion H über die deployten RPCs (bleibt offen); Matrix
  (vollständig zurückgerollt): Historie mit Versuch, gemischt (Snapshot 17 = 8 + 5 + 4), keine Doppelzählung
  (Snapshot 8), ohne positive Aktivitäts-EXP, andere Nutzer und Typen, Radfahren, Schwimmen, Screenshot mit Historie,
  Sommerzeit mit/ohne Verschiebung, Winterzeit ohne Verschiebung, Jahreswechsel, Historie verlässt den Tag,
  Zeitumstellungstage März/Oktober, keine Verschiebung (in `draining` buchbar, 500 EXP), unvergüteter manueller Eintrag,
  geänderte Zeitzone (fail-closed). Jede verschobene Reservierung: Finalisierung `MP412`, nichts geschrieben
  (Versuch, Ledger, Transaktionen, Fortschritt unverändert); Status zählt sie exakt als `calendar_shift_review`.
- CI-Schritt: Drain hält H (`--expect-held=1`), die Migration bricht in `frozen` mit «Open EXP reservations exist (1)»
  ab, Zustand bleibt `frozen`.
- `tests/fixtures/garmin-exp-9-4c10-resolve.sql`: dokumentierte PO-Behandlung explizit (Wartung abbrechen, H nach
  Reservierungskalender buchen, historische 2'500 EXP unverändert, Wartung neu starten); danach Migration ×2 und alle
  bisherigen Prüfungen (1'500, 750, Races, Wiederherstellung) unverändert grün.

## 14. Phase 9.4c.12 – Vereinfachung (PO-Entscheid)

**Entscheid.** Ein produktiver Benutzer; eine perfekte rückwirkende EXP-Berechnung ist nicht nötig. Priorität: korrekte
EXP für zukünftige Aktivitäten und neue Benutzer, keine Doppelbuchung, Erhalt bestehender Daten.

**Produktion (nur lesend, 15.12.2026, Aggregate):** 1 Benutzer, 1 Profil mit `UTC`; 0 offene Reservierungen (alle
Quellen); Garmin-Ledger leer (0 offen); keine schreibende Sitzung auf den Buchungstabellen; 24 Garmin-Importe, alle
`history_only`, keine Garmin-Aktivität, Automatik nicht aktiviert (Garmin hat nie EXP vergeben). Wartungs- und
Zeitzonen-Vorschlag nicht angewendet. Die Werte der Garmin-Schalter (Secrets) sind nicht lesbar; G1 bleibt der
`status`-Check beim Rollout.

**Entfernt (nur für die einmalige Migration mit offenen Reservierungen nötig):**
- Kalenderprüfung `exp_award_attempt_calendar_shifted` und Halten mit `MP412` in `draining` (9.4c.8/9.4c.10) samt
  Statusaufschlüsselung nach Behandlung (jetzt `open_reservations_by_source`);
- Kamera-/Nose-Counter-Wiederherstellung nach dem Zeitfenster (`MP422`) und die zugehörige Änderung an
  `award-activity` (wieder identisch mit `main`);
- Fixtures `garmin-exp-9-4c10-*.sql`, Halte-Logik im Drain-Werkzeug.

**Unverändert erhalten:** Wartungszustand `open → draining → frozen → open` mit Triggern auf Reservierung,
Finalisierung und EXP-Transaktion (Sperre aller Quellen, auch alter Edge-Versionen); Migration nur in `frozen` mit null
offenen Reservierungen unter Sperren (sonst Abbruch ohne Änderung); Zeitzone Europe/Zurich als Standard, für bestehende
und neue Profile per Trigger fest, Client-Recht entzogen; Umdatierung der Tageslimit-Tage bestehender Versuche
(Originalwert erhalten); Screenshot-Wiederholung mit eigenem Snapshot; Garmin-Gate G1; Duplikatschutz.

## 15. Rollout 9.4d und Aktivierung (Phase 9.4e)

**Stand nach Rollout 9.4d (15.12.2026):** Beide Migrationen angewendet (`20261215205010`, `20261215205804`),
`garmin-personal` v14, Wartung `open`, manuelle Abnahme bestanden. Die Garmin-EXP-Schalter sind **nicht gesetzt**:
`expAwardsEnabled`, `automaticExpAwardsEnabled` und `automaticExpAwardsActivationPending` sind `false`.

**Schalter (Supabase → Edge Functions → Secrets).** Nur der exakte Wert `true` aktiviert (`=== "true"`); jeder andere
Wert oder ein fehlendes Secret bedeutet aus. Secrets wirken ohne erneutes Deployment beim nächsten Aufruf.

| Secret | Wert | Wirkung |
|---|---|---|
| `GARMIN_EXP_AWARDS_ENABLED` | `true` | Bestätigte Buchung ausgewählter Aktivitäten aus der Vorschau (`award_pending`). Ohne Bestätigung wird nichts gebucht. |
| `GARMIN_EXP_AUTO_AWARDS_ENABLED` | `true` | Beim **nächsten manuellen Sync** wird die Aktivierungszeit einmalig und unveränderlich auf diesen Zeitpunkt gesetzt (`activate_garmin_auto_awards`). Ab dann bucht jeder manuelle Sync berechtigte Aktivitäten, deren **Start** nach der Aktivierungszeit liegt. Frühere Aktivitäten nur über die Bestätigung. Es gibt keinen geplanten Sync. |

**Empfohlene Reihenfolge**
1. `GARMIN_EXP_AWARDS_ENABLED = true` setzen. Einstellungen → Garmin: «Manuelle EXP: Aktiviert».
2. «Berechtigte Aktivitäten vorschauen», Auswahl prüfen, «Ausgewählte Aktivitäten buchen» und bestätigen. Der Server
   prüft Berechtigung, Registrierungszeit, Duplikate und Tageslimits neu und berechnet die EXP selbst (max. 100 pro
   Anfrage). Ergebnis prüfen; fehlgeschlagene bleiben auswählbar.
3. `GARMIN_EXP_AUTO_AWARDS_ENABLED = true` setzen. Status: «Aktivierung ausstehend: Ja».
4. «Garmin jetzt synchronisieren». Status: «Automatische EXP: Aktiviert», «Aktiviert seit» = Zeitpunkt dieses Syncs.
5. Nächste echte Garmin-Aktivität: nach dem manuellen Sync automatisch gebucht.

Aktivitäten, die zwischen Schritt 2 und 4 starten, liegen vor der Aktivierungszeit und bleiben in der Vorschau
bestätigbar, solange `GARMIN_EXP_AWARDS_ENABLED` gesetzt ist. Die automatische Buchung prüft nur
`GARMIN_EXP_AUTO_AWARDS_ENABLED`; empfohlen ist, beide Schalter gemeinsam gesetzt zu lassen.

**Deaktivieren:** Secret löschen oder auf `false` setzen. Gebuchte EXP bleiben bestehen; die Aktivierungszeit bleibt
gespeichert (write-once) und gilt bei erneuter Aktivierung weiter.
