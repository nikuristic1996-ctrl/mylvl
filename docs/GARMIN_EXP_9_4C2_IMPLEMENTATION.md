# Phase 9.4c.2 – Garmin-EXP-Umsetzung (Draft-PR #66, nicht gemergt, nicht deployt)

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
  Buchungsversuche, Saisonfortschritt, Level, Aktivitäten, EXP-Formeln,
  Tageslimits, Validierungsregeln, Vorschaufunktion, Screenshot-, Kamera- und Nose-Counter-Funktionen.
- Aufrufer geprüft: `reserve_garmin_activity_award` nur in `garmin-personal`; `activate_garmin_auto_awards` nur im
  Sync; `clear_garmin_data` nur in `garmin-personal`; die Trigger nur auf Garmin-Tabellen.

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

## 6. Verbindliche Rollout-Reihenfolge (jeder Schritt separat freizugeben)

0. **Rollout-Gate (verbindlich):** Vor der produktiven Migration müssen `GARMIN_EXP_AWARDS_ENABLED` und
   `GARMIN_EXP_AUTO_AWARDS_ENABLED` nachweislich deaktiviert sein (nicht gesetzt oder ungleich `true`). Nachweis über
   die Secret-Liste des Projekts (nur Namen/Existenz, keine Werte lesen) **und** das Verhalten der laufenden Edge
   Function: `preview_awards` meldet `expAwardsEnabled: false`, `status` meldet `automaticExpAwardsEnabled: false`.
   **Kann der Zustand nicht zuverlässig verifiziert werden, stoppt der Rollout.** Die Schalter werden in dieser Phase
   weder gelesen noch geändert.
1. Migration: Vorschlag nach `supabase/migrations/` verschieben, einzeln anwenden, Version in
   `supabase/production-migrations.json` eintragen. Danach lehnt die Datenbank die alte Edge Function
   (2 Argumente) fail-closed ab (`22023`, keine Schreibzugriffe) – auch falls das Gate verletzt worden wäre.
2. Edge Function `garmin-personal` deployen (übergibt immer `p_award_mode`).
3. Frontend (Merge/Vercel). Vor der Migration ist das Frontend sicher (Statusspalten-Abfrage fehlertolerant).
4. Später und separat: `GARMIN_EXP_AWARDS_ENABLED` (historische Bestätigung), danach
   `GARMIN_EXP_AUTO_AWARDS_ENABLED` (Automatik ab dem ersten manuellen Sync).

Zwischenzustände: alte Edge + alte DB = heutiger Produktionszustand; alte Edge + neue DB = Garmin-Buchungen werden
abgelehnt (Import bleibt erhalten, keine EXP, keine Teilbuchungen); neue Edge + neue DB = Sollzustand. Neue Edge
gegen alte DB tritt bei dieser Reihenfolge nicht auf (würde ebenfalls ohne Buchung scheitern).

## 7. Offene Risiken und Grenzen

- Löschungen in Garmin werden nicht erkannt (siehe oben).
- Änderungen werden nur erkannt, wenn Garmin die Aktivität in einem späteren Sync erneut liefert.
- Die Vorschau rechnet pro Import mit korrelierten Unterabfragen; bei mehreren tausend Importen wäre eine
  Begrenzung nötig. Pro Buchung zwei RPCs; 100 Aktivitäten pro Anfrage.
- Die Zeitzonen-Vereinheitlichung ändert den Tagesbezug von Profilen mit `UTC` (Tageswechsel um Mitternacht Zürich
  statt UTC). Produktion (nur Aggregat, im Chat gemeldet): genau ein Profil mit `UTC`. Bestehende Versuche werden
  umdatiert (Abschnitt 8); EXP, Level und Saison bleiben unverändert.
- Nutzer können die Zeitzone nach der Migration nicht mehr ändern (bewusste Rechte-Einengung; vorher von keinem
  App-Code genutzt).
- `daily_step_settlements.local_date` (Schritte, kein Aktivitäts-Tageslimit) wird nicht umdatiert.
- Die Zusammenfassungszeile der Vorschau zeigt den Stand der Vorschau; nach einer Buchung zeigt die Liste die
  gebuchten Aktivitäten als «Bereits gebucht».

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
