# Supabase-Audit Phase 7.2d (nur lesend, 13.12.2026)

Projekt `frkkkzzippiaklonpkuw`.

**Werkzeuge:** Supabase-Advisors (Security und Performance), SQL-Abfragen über die Katalogtabellen (`pg_policies`,
`pg_proc`, `pg_class`, `has_*_privilege`, `pg_stat_*`), das Postgres-Log und die aktuelle offizielle Dokumentation
(RLS-Performance, Passwortsicherheit).

**Abgrenzung:** Die einzige Änderung in Produktion war der vom Nutzer freigegebene Hotfix
(siehe [INCIDENT_2026-12-13_PEKI_RETRY_LOOP.md](INCIDENT_2026-12-13_PEKI_RETRY_LOOP.md)). Sonst wurden keine
Schemas, Rechte, Auth-Einstellungen oder Daten geändert.

## Ergebnis auf einen Blick

| Nr. | Befund | Art | Bewertung | Massnahme |
|---|---|---|---|---|
| A-1 | `peki_save_coach_state` meldete einen Konflikt mit `40001`; PostgREST wiederholte das endlos | **Betriebs- und Verfügbarkeitsproblem (kritisch)** | behoben | Hotfix `20261213205420` (MP409), freigegeben und angewendet |
| A-2 | 7 Policies rufen `auth.uid()` ohne `(select …)` auf (`auth_rls_initplan`, WARN) | Performance | gering (wenige Zeilen pro Nutzer) | Vorschlag vorbereitet, **nicht angewendet**: `supabase/proposals/rls_auth_uid_initplan.sql` |
| A-3 | 14 Fremdschlüssel ohne Index (`unindexed_foreign_keys`, INFO) | Performance (theoretisch) | sehr gering: kleine Tabellen, die Abfragen laufen über `user_id`-Indizes | Backlog B-6 |
| A-4 | Schutz vor geleakten Passwörtern aus (WARN) | Auth-Härtung | gering: Die App meldet nur per E-Mail-Code an; laut Doku gibt es die Funktion **erst ab dem Pro-Plan (kostenpflichtig)** | nicht aktiviert (keine Kosten), Backlog B-7 |
| A-5 | `archive_my_ended_seasons`, `peki_complete_linked_workout`: SECURITY DEFINER, von `authenticated` aufrufbar (WARN) | Sicherheit, **beabsichtigt** | in Ordnung: beide prüfen `auth.uid()`, `search_path=''` | keine |
| A-6 | `camera_validation_versions`, `garmin_activity_award_ledger`, `season_schedule_config`: RLS an, keine Policy (INFO) | Sicherheit, **beabsichtigt** | in Ordnung: nur für den Server, keine Rechte für `anon` oder `authenticated` | keine |
| A-7 | `integrations` (Altlast, 0 Zeilen): volles CRUD für `authenticated` unter einer Policy „nur eigene Zeilen“ | veraltetes Objekt | gering: RLS begrenzt auf eigene Zeilen, die App nutzt die Tabelle nicht | nicht gelöscht; Backlog B-8 (Entfernen nur mit Freigabe) |

**Echte Sicherheitsprobleme:** keine offenen. A-1 war ein Verfügbarkeitsproblem und ist behoben.
**Performance:** A-2 und A-3 (Vorschlag bzw. Backlog). **Theoretisch oder beabsichtigt:** A-4 bis A-7.

## Details

### RLS und Tabellenrechte

- **RLS und Policies:**
  - RLS ist auf allen 25 Tabellen in `public` aktiv.
  - Es gibt 26 Policies, alle `to authenticated`.
  - Ausser den 7 Policies aus A-2 verwenden alle `(select auth.uid())`.
- **`anon`:** keine Tabellenrechte, keine ausführbare Funktion.
- **`authenticated`:**
  - SELECT auf den Nutzertabellen.
  - Schreibrechte nur:
    - spaltenweise UPDATE auf `profiles` (`avatar_configuration`, `timezone`, `username`);
    - INSERT und UPDATE auf `peki_coach_state` (Spalten);
    - INSERT auf `peki_race_forecast_snapshots` (Spalten);
    - Altlast `integrations` (A-7).
  - Kein DELETE ausserhalb von `integrations`.
- **EXP, Saisons, Garmin-Award-Ledger:** Schreiben nur über SECURITY-DEFINER-Funktionen, die `authenticated` nicht
  ausführen darf. Sie laufen über Edge Functions mit Service-Rolle, nach JWT-Prüfung.

### Funktionen

- **SECURITY DEFINER:** 30 Funktionen, alle mit `search_path=""` (`rls_auto_enable` mit `pg_catalog`). Davon darf
  `authenticated` nur `archive_my_ended_seasons` und `peki_complete_linked_workout` ausführen (A-5).
- **SECURITY INVOKER, für `authenticated` ausführbar:** `get_my_progression_stats`, `peki_read_activity_basis`
  (nimmt `p_user_id`, unterliegt aber RLS) und `peki_save_coach_state`.
- **Neue Regel (aus A-1):** Keine Funktion darf einen Fehlercode der Klasse 40 auslösen. Das prüft
  `tests/postgrestRetrySafety.test.mjs`.

### Edge Functions

- `award-activity`, `garmin-personal` und `peki-adaptive` laufen mit `verify_jwt = true` (Produktion und
  `supabase/config.toml`).
- Intern prüft jede Function zusätzlich den Aufrufer: mit dem Nutzer-JWT über `auth.getUser` bzw. mit einem
  Nutzer-Client. Mit der Service-Rolle schreiben sie nur nach dieser Prüfung.
- Seit 7.2c unverändert: `award-activity` v13, `garmin-personal` v13, `peki-adaptive` v5. In 7.2d nicht
  deployt.

### Indizes

Die Hauptabfragen der App sind abgedeckt:

- `activities_user_date_idx`
- `experience_user_created_idx`
- `garmin_activity_imports_user_started_idx`
- `season_history_user_time_idx`
- `peki_coach_state` (Primärschlüssel `user_id`)

A-3 betrifft Fremdschlüssel, über die die App nicht filtert.

### Auth

- **Anmeldung:** nur per E-Mail-Code bzw. Magic Link (`signInWithOtp`); die App hat keine Passwortmaske.
- **Konten:** 1 Konto. Es hat ein Passwort gesetzt, was nur für eine direkte API-Anmeldung zählt.
  0 MFA-Faktoren, 0 anonyme Konten. Erhoben wurden nur Zählwerte, keine personenbezogenen Daten.
- **Empfehlung:** Ist das Passwort des persönlichen Kontos nicht bewusst gesetzt, sollte der Nutzer es im
  Dashboard durch ein langes Zufallspasswort ersetzen. Das ist kostenlos und eine Nutzeraktion.
- **Schutz vor geleakten Passwörtern:** nur im Pro-Plan, deshalb nicht aktiviert.

### Veraltete Objekte

- `integrations`: Tabelle aus der Frühphase, 0 Zeilen, von der App nicht verwendet (A-7).
- **Realtime:** Die Publication enthält keine Tabellen, es gibt 0 Abonnements.
- **pg_cron:** keine Jobs.
- Nichts wurde gelöscht.

### Gesundheitswerte

Nach dem Hotfix gibt es keine Rollbacks mehr, keine Verbindungen „idle in transaction“ und keine dauerhaft
aktiven PostgREST-Verbindungen (Messreihe im Vorfallbericht).

## Produktive Migrationshistorie und Zuordnung zu den Repo-Dateien

- **Quelle:** `supabase_migrations.schema_migrations`, lesend abgefragt am 13.12.2026; Nr. 23–26 ergänzt und am 28.12.2026 abgeglichen, Nr. 27 am 31.12.2026 (Version und SHA-256).
- **Maschinenlesbar:** [`supabase/production-migrations.json`](../supabase/production-migrations.json), geprüft von
  `tests/productionMigrationMapping.test.mjs`.
- **Basisschema:** `supabase/schema.sql`.
- **Abweichende Versionen:** Wurde eine Migration über Supabase MCP angewendet, trägt sie in Produktion den
  Zeitpunkt der Anwendung als Version.
- **Die Historie wird nicht umgeschrieben.**

| # | Produktionsversion | Produktionsname | Repo-Datei | gleich? |
|---|---|---|---|---|
| 1 | 20261113011810 | phase_2_secure_progression | `20261113011810_phase_2_secure_progression.sql` | ja |
| 2 | 20261113021253 | phase2_browser_smoke_cleanup | `20261113021253_phase2_browser_smoke_cleanup.sql` | ja |
| 3 | 20261113143730 | remove_phase2_smoke_cleanup_rpc | `20261113143730_remove_phase2_smoke_cleanup_rpc.sql` | ja |
| 4 | 20261113144616 | screenshot_duplicate_guard | `20261113150000_screenshot_duplicate_guard.sql` | nein |
| 5 | 20261114213143 | season_lifecycle_rewards_dashboard | `20261114090000_season_lifecycle_rewards_dashboard.sql` | nein |
| 6 | 20261119230337 | phase_6_camera_exercise | `20261119230337_phase_6_camera_exercise.sql` | ja |
| 7 | 20261120012504 | camera_rep_tolerance | `20261120012504_camera_rep_tolerance.sql` | ja |
| 8 | 20261123191213 | nose_counter_pushup_self_report | `20261123190000_nose_counter_pushup_self_report.sql` | nein |
| 9 | 20261123204534 | phase_6_5_camera_workouts | `20261123210000_phase_6_5_camera_workouts.sql` | nein |
| 10 | 20261129193950 | 20261129120000_peki_coach_state | `20261129120000_peki_coach_state.sql` | nein |
| 11 | 20261129200731 | 20261129194000_peki_restrict_coach_state_grants | `20261129194000_peki_restrict_coach_state_grants.sql` | nein |
| 12 | 20261201210519 | garmin_personal_provider | `20261130100000_garmin_personal_provider.sql` | nein |
| 13 | 20261201223527 | garmin_sync_diagnostics | `20261201215051_garmin_sync_diagnostics.sql` | nein |
| 14 | 20261202204958 | 20261202193000_garmin_activity_match_rpc | `20261202193000_garmin_activity_match_rpc.sql` | nein |
| 15 | 20261203220429 | garmin_duration_fields | `20261203220429_garmin_duration_fields.sql` | ja |
| 16 | 20261205021012 | garmin_activity_exp_awards | `20261205021012_garmin_activity_exp_awards.sql` | ja |
| 17 | 20261209095043 | 20261207120000_peki_automatic_adaptation | `20261207120000_peki_automatic_adaptation.sql` | nein |
| 18 | 20261209095622 | 20261207153450_peki_race_forecast_snapshots | `20261207153450_peki_race_forecast_snapshots.sql` | nein |
| 19 | 20261211165035 | 20261210120000_peki_adaptation_safety | `20261210120000_peki_adaptation_safety.sql` | nein |
| 20 | 20261211203317 | 20261212120000_camera_pose_v2_validation | `20261212120000_camera_pose_v2_validation.sql` | nein |
| 21 | 20261211232557 | 20261213120000_camera_pose_v3_validation | `20261213120000_camera_pose_v3_validation.sql` | nein |
| 22 | 20261213205420 | peki_save_conflict_not_retryable | `20261213205420_peki_save_conflict_not_retryable.sql` | **ja** (Repo-Datei an die Produktionsversion angepasst) |
| 23 | 20261215205010 | exp_award_maintenance_9_4c8 | `20261215205010_exp_award_maintenance_9_4c8.sql` | ja |
| 24 | 20261215205804 | garmin_exp_awards_9_4c2 | `20261215205804_garmin_exp_awards_9_4c2.sql` | ja |
| 25 | 20261220184835 | peki_scientific_server_9_5d5 | `20261220184835_peki_scientific_server_9_5d5.sql` | ja |
| 26 | 20261228161929 | peki_health_events | `20261228161929_peki_health_events.sql` | ja |
| 27 | 20261231160715 | qa_exp_ocr_p1 | `20261231160715_qa_exp_ocr_p1.sql` | ja |
| 28 | 20270101162622 | exp_live_screenshot | `20270101162622_exp_live_screenshot.sql` | ja |

Vorbereitet, **nicht angewendet**: `20270102100000_peki_personal_plan.sql` ([Stufe A](scientific-training/CP_SCIENTIFIC_STAGE_A.md) §7, vorläufige Version).
Ebenso vorbereitet und **nicht angewendet**: `20270102110000_peki_quality_feedback.sql` ([Stufe 4](scientific-training/CP_SCIENTIFIC_DEVELOPMENT_STAGE4.md)), vorgesehen danach.

**Regeln für künftige Migrationen:**

- Nur nach ausdrücklicher Freigabe anwenden.
- Danach die tatsächliche Produktionsversion in `production-migrations.json` eintragen.
- Neue Dateien möglichst gleich unter dieser Version benennen, wie bei Nr. 22.
- Kein `supabase db push` gegen Produktion: Wegen der 15 Altabweichungen hielte die CLI bereits angewendete
  Dateien für offen.
- Alte Dateien nie zur „Reparatur“ erneut ausführen.

## Vorbereiteter Migrationsvorschlag (nicht angewendet)

`supabase/proposals/rls_auth_uid_initplan.sql` enthält 7 `alter policy`-Anweisungen. Sie umschliessen `auth.uid()`
mit `(select auth.uid())`, nach der offiziellen Empfehlung
<https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select>.

- **Unverändert:** Rollen, Befehle und Vergleiche. Keine Daten, Rechte oder Funktionen betroffen.
- **Geprüft:** lokal auf einem Wegwerf-Postgres 16 mit den Produktions-Policies als Stub.
  - `pg_policies` zeigt danach `(( SELECT auth.uid() AS uid) = user_id)`.
  - Ein Nutzer sieht und ändert nur seine eigene Zeile.
  - INSERT für eine fremde `user_id` wird weiterhin abgelehnt.
- **Unit-Test:** `tests/productionMigrationMapping.test.mjs` sichert, dass die Datei nicht unter `migrations/`
  liegt und nur diese 7 Policies betrifft.
- **Freigabe nötig:** Anwendung in Produktion, danach Eintrag in der Zuordnung.
- **Empfohlener Zeitpunkt:** zusammen mit der nächsten fachlichen Migration in Phase 8, oder separat. Dringend ist
  es nicht.
