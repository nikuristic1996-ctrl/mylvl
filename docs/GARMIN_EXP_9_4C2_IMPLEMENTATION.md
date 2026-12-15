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
  Buchungsversuche, Saisonfortschritt, Level, Aktivitäten, EXP-Formeln, Tageslimits, Validierungsregeln,
  Vorschaufunktion, `finalize_activity_award`, Kamera- und Nose-Counter-Funktionen.
- 9.4c.6: offene Reservierungen erhalten bei geändertem Kalender einen neu berechneten Snapshot (Abschnitt 10/11); ein
  Trigger prüft jede Finalisierung; `reserve_screenshot_activity_award` beantwortet die Wiederholung der eigenen
  Reservierung mit deren aktuellem Snapshot (vorher Duplikat-Treffer ohne Snapshot → Berechnung mit 0).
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

## 6. Verbindliche Rollout-Reihenfolge (jeder Schritt separat freizugeben)

**Rollout-Gate (verbindlich, vor Schritt 1 und erneut unmittelbar vor Schritt 2).** Jede Bedingung muss nachweislich
erfüllt sein; ein unbekannter, fehlender oder widersprüchlicher Zustand **stoppt den Rollout**.

- **G1 – Garmin-Schalter.** Die `status`-Antwort der produktiven `garmin-personal` (Owner-Konto) meldet
  `expAwardsEnabled: false`, `automaticExpAwardsEnabled: false` **und** `automaticExpAwardsActivationPending: false`.
  Prüfung mit `node --experimental-strip-types tests/tools/garmin-rollout-gate.mjs < status.json` (Exit 0 nur bei
  `all_garmin_exp_switches_off`). Die drei Felder bilden den effektiven Zustand vollständig ab: Die Edge Function
  wertet nur exakt `"true"` als ein; der Automatik-Schalter ist genau dann ein, wenn `automaticExpAwardsEnabled`
  (Aktivierungszeit vorhanden) oder `automaticExpAwardsActivationPending` (Aktivierungszeit fehlt) `true` ist
  (`garminAwardSwitchStatus`, Unit-Test). Fehlende Felder, Nicht-Boolesche Werte, eine Fehlerantwort (z. B. 503) oder
  beide Automatik-Felder `true` blockieren. Zusätzlich darf die Secret-Liste nur nach Namen geprüft werden; Werte
  werden nie gelesen oder geändert.
- **G2 – Offene Reservierungen.** Read-only-Aggregat (nur im Chat, nie im Repository):
  `select a.source, count(*), min(aa.created_at) from activity_award_attempts aa join activities a on a.id = aa.activity_id where aa.status = 'pending' group by 1`.
  Ist die Zahl nicht ermittelbar, stoppt der Rollout. Offene Reservierungen sind zulässig (die Migration stellt sie
  sicher neu aus, Abschnitt 10), werden aber vor Schritt 2 dem PO gemeldet. Offene Kamera-/Nose-Counter-Reservierungen
  ausserhalb ihres Zeitfensters (15 min / 3 h) sind schon heute nicht wiederholbar (bestehende Grenze) und werden
  einzeln gemeldet; es erfolgt keine improvisierte Datenbereinigung.
- **G3 – Laufende Buchungsabläufe.** Kein manueller Garmin-Sync und keine Garmin-Buchung während der Migration
  (G1 stellt das serverseitig sicher). Für alle anderen Quellen ist kein Wartefenster nötig: Die Migration sperrt
  `profiles` und `activity_award_attempts`, laufende Buchungen werden vorher fertig, spätere warten; eine Finalisierung,
  die noch den alten Funktionscode ausführt, prüft der Trigger trotzdem (paralleler CI-Test). `lock_timeout` 15 s:
  Wird eine Sperre nicht erhalten, bricht die Migration ohne Änderungen ab und kann wiederholt werden.

**Reihenfolge**

1. Edge Function `award-activity` aus diesem PR deployen. Kompatibel mit der heutigen Datenbank: Das zusätzliche
   Metadatenfeld `daily_metric_before` wird von der bisherigen Finalisierung ignoriert (DB-Test U6). Damit bestätigt
   jede spätere Screenshot-, Kamera- und Nose-Counter-Finalisierung ihren Snapshot, und neu ausgestellte Reservierungen
   sind innerhalb ihres Zeitfensters sofort wiederholbar.
2. Migration: Vorschlag nach `supabase/migrations/` verschieben, einzeln anwenden, Version in
   `supabase/production-migrations.json` eintragen. Danach lehnt die Datenbank die alte `garmin-personal`
   fail-closed ab (Reservierung `22023`, Finalisierung alter Garmin-Reservierungen `MP412`, keine Schreibzugriffe).
3. Edge Function `garmin-personal` deployen (übergibt immer `p_award_mode` und bestätigt den Snapshot).
4. Frontend (Merge/Vercel). Vor der Migration ist das Frontend sicher (Statusspalten-Abfrage fehlertolerant).
5. Später und separat: `GARMIN_EXP_AWARDS_ENABLED` (historische Bestätigung), danach
   `GARMIN_EXP_AUTO_AWARDS_ENABLED` (Automatik ab dem ersten manuellen Sync).

**Kompatibilitätsmatrix der Zwischenzustände**

| Datenbank | `award-activity` | `garmin-personal` | Verhalten |
|---|---|---|---|
| alt | alt | alt | heutiger Produktionszustand |
| alt | neu | alt | wie heute; zusätzliches Metadatenfeld wird ignoriert (Schritt 1) |
| neu | neu | alt | Screenshot/Kamera/Nose Counter/manuell normal; neu ausgestellte Reservierungen werden mit aktuellem Snapshot gebucht; Garmin: Reservierung `22023`, Finalisierung alter Reservierungen `MP412`, Import bleibt erhalten, keine EXP |
| neu | alt | alt | (nur bei Abweichung von der Reihenfolge) neue und unveränderte Reservierungen normal; neu ausgestellte werden mit `MP412` abgelehnt und bleiben offen, bis `award-activity` neu deployt ist; nie falsche EXP (CI: `deployed-edge-compat.mjs` mit der produktiven Buchungslogik) |
| neu | neu | neu | Sollzustand |
| alt | beliebig | neu | tritt nicht auf; die 3-Argument-Reservierung fehlt, Garmin-Buchung scheitert ohne Schreibzugriff (Schalter aus) |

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
- Neu ausgestellte Reservierungen zählen jede andere offene oder vergebene Buchung desselben Zürcher Tages (Regel der
  Reservierungsfunktionen). Bei mehreren gleichzeitig offenen Reservierungen eines Tages kann das weniger EXP ergeben
  als eine streng sequenzielle Zuordnung, nie mehr.
- Kamera- und Nose-Counter-Reservierungen lassen sich nur innerhalb ihres Zeitfensters (15 min / 3 h) wiederholen
  (bestehende Grenze); eine ausserhalb davon offene, neu ausgestellte Reservierung bleibt ohne EXP offen (Gate G2).
- Abweichung von der Rollout-Reihenfolge (Migration vor `award-activity`) blockiert neu ausgestellte Reservierungen
  vorübergehend (`MP412`), bis die neue Edge deployt ist; falsche EXP sind ausgeschlossen.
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

## 10. Phase 9.4c.6 – Buchungslebenszyklus aller Quellen

Alle EXP-Buchungen laufen in zwei getrennten RPC-Transaktionen über die Edge Function (`service_role`):

1. **Reservierung** (`reserve_screenshot_activity_award` → `reserve_activity_award` für Screenshot und manuell,
   `reserve_camera_exercise_award`, `reserve_nose_counter_award`, `reserve_garmin_activity_award`): legt Aktivität und
   Buchungsversuch (`pending`) an, bestimmt den Zürcher Limit-Tag, sperrt per Advisory-Lock Tag und Typ und speichert
   den Snapshot `daily_metric_before` (Summe aller offenen und vergebenen limitrelevanten Versuche des Tages). Eine
   Wiederholung mit demselben Request-Key liefert den bestehenden Versuch samt gespeichertem Snapshot zurück. Manuelle
   Einträge sind sofort final (`ineligible`, kein Tageslimit).
2. **Berechnung** in der Edge Function (`prepareAward`): EXP aus Aktivität und Snapshot; Client-EXP werden ignoriert.
3. **Finalisierung** (`finalize_activity_award`): sperrt den Versuch; ist er nicht mehr `pending`, gibt sie das
   bestehende Ergebnis zurück (keine zweite Buchung); sonst EXP-Transaktion, Fortschritt per Trigger, Status.

Lücken zwischen den Schritten und ihre Absicherung:

| Lücke | Absicherung |
|---|---|
| Snapshot ändert sich nach der Reservierung (Zeitzonen-Migration) | Neuausstellung (Abschnitt 1c) + Trigger: Finalisierung nur mit bestätigtem aktuellem Snapshot (`MP412`) |
| Edge-Aufruf hält bereits den alten Snapshot | gleiche Prüfung; die alte Edge bestätigt nie, die neue bestätigt den alten Wert → abgelehnt |
| Finalisierung läuft während der Migration (wartet auf Sperre, alter Funktionscode) | Trigger wird pro Statement aufgelöst und greift auch hier (paralleler CI-Test) |
| Unterbrochene Buchung, spätere Wiederholung | Reservierung liefert den aktuellen Snapshot (Screenshot-Retry korrigiert, Abschnitt 8); Finalisierung bucht genau einmal |
| Bereits abgeschlossene Buchung erneut finalisiert | Duplikat-Zweig vor dem Trigger, keine zweite Transaktion |
| Garmin-Reservierung der alten Edge (ohne Modus) | Finalisierung `MP412`, bis `reserve_garmin_activity_award` sie nach aktuellen Regeln neu geprüft hat (Aktivierungsgrenze, Saison nach Aktivitätszeit) |
| Endlose Wiederholung | `MP412`/`22023` sind keine SQLSTATE-Klasse 40; PostgREST wiederholt nicht; der Garmin-Stapel bricht nach 3 Fehlern ab |

## 11. Phase 9.4c.6 – Korrekturen (Codex P1, P2, P2, P3)

**P1 – Veralteter Tageslimit-Snapshot.** Reproduktion (CI, ohne Korrektur, zurückgerollt): UTC-Profil, 25 km am
14.01.2025 23:30 UTC vergütet, 10 km am 15.01.2025 00:30 UTC reserviert (Snapshot 0); nach dem Wechsel auf
Europe/Zurich bucht die bisherige Finalisierung 1'000 statt 750 EXP. Korrektur:
- Abschnitt 1c: Für Nutzer, deren Kalender sich ändert, wird der Snapshot jeder offenen limitrelevanten Reservierung
  neu berechnet; Original in `daily_metric_before_recorded`, Zeitpunkt in `basis_reissued_at`. Abgeschlossene
  Buchungen werden nie verändert.
- Abschnitt 7: Trigger `activity_award_attempts_finalize_guard` auf dem Statuswechsel `pending` → final. Bestätigt der
  Aufruf einen Snapshot (`result_metadata.daily_metric_before`), muss er dem gespeicherten entsprechen; eine neu
  ausgestellte Reservierung verlangt diese Bestätigung. Sonst `MP412`, nichts wird geschrieben, die Reservierung
  bleibt offen.
- `prepareAward` bestätigt den verwendeten Snapshot immer (beide Edge Functions).
- Eine berechtigte Wiederholung erhält den aktuellen Snapshot und bucht genau 750 EXP (DB-Tests, paralleler Test).

**P2 – Finalisierung während des Rollouts.** Der Schutz liegt in der Datenbank, nicht in Wartezeiten oder Secrets:
Trigger statt neuer Funktionsversion (greift auch für laufenden alten Code), `EXCLUSIVE`-Sperre auf den Versuchen,
Garmin-Altreservierungen ohne Modus nur nach Neuprüfung. Nicht-Garmin-Wege: neue und unveränderte Reservierungen
funktionieren mit jeder Edge-Version; nur neu ausgestellte verlangen die Bestätigung. Rollout-Gate G2/G3 und
Reihenfolge: Abschnitt 6.

**P2 – Garmin-Schalter im Gate.** Alle drei Statusfelder, fail-closed Auswertung (`evaluateGarminRolloutGate`,
`tests/tools/garmin-rollout-gate.mjs`), Status aus einer gemeinsamen Funktion (`garminAwardSwitchStatus`). Unit-Tests:
Automatik ein ohne/mit Aktivierungszeit, beide aus (auch nicht exakt `"true"`), fehlende/widersprüchliche Angaben.

**P3 – Tests.**
- `tests/fixtures/garmin-exp-9-4c6-pre-migration.sql`: Ausgangslage über die echten RPCs (Screenshot, Garmin mit alter
  2-Argument-Reservierung, Kamera, Nose Counter, manuell) und Reproduktion ohne Korrektur.
- `garmin-exp-9-4c6-assertions.sql` (nach zweimaliger Migration):
  - abgeschlossene EXP, Gesamt-EXP, Level und Saison unverändert;
  - Originale erhalten;
  - zweiter Lauf stellt nichts neu aus;
  - veraltete Finalisierungen (alte und neue Edge, fehlerhafte Bestätigung) werden abgelehnt;
  - Wiederholung führt zu genau 750 EXP;
  - erneute Finalisierung bucht nichts doppelt;
  - Garmin-Neuprüfung (automatisch ohne Aktivierung übersprungen, bestätigt gebucht);
  - echter Kamera- und Nose-Counter-Pfad;
  - manuell;
  - unveränderter Snapshot mit alter Edge;
  - Rechte.
- `garmin-exp-9-4c6-race-*.sql` (CI, frische Datenbank): Migration läuft, während eine Buchung offen ist, eine alte
  Edge veraltet finalisiert und eine neue Reservierung eintrifft; Zeitstempel belegen das Warten auf die Migration.
- `tests/tools/deployed-edge-compat.mjs`: Buchungslogik des produktiven `main` gegen die korrigierte Datenbank.
