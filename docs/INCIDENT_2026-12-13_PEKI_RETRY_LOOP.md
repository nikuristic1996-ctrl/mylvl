# Vorfall 13.12.2026 – Endlosschleife von PostgREST beim veralteten PEKI-Speichern

**Status:** behoben am 13.12.2026 durch einen vom Nutzer freigegebenen Hotfix in Produktion. Danach wurde der Zustand
nur lesend geprüft. Keine Nutzerdaten wurden verändert oder verloren.

## Entdeckung

Gefunden beim lesenden Supabase-Audit in Phase 7.2d (`pg_stat_activity`, `pg_stat_database`,
`pg_stat_statements`, Postgres-Log):

- Zwei PostgREST-Verbindungen (pid 3677509, gestartet am 9.12. um 23:29, und pid 3876104, gestartet am 11.12. um
  18:17 UTC) waren seit Tagen ununterbrochen `active`. Jede Messung zeigte eine neue `xact_start`-Zeit.
- Etwa 340 bis 350 zurückgerollte Transaktionen pro Sekunde. `xact_rollback` lag bei rund 94,8 Millionen, die
  Präambel in `pg_stat_statements` bei rund 94,1 Millionen Aufrufen, und `idx_scan` von `peki_coach_state`
  passte dazu.
- Im Postgres-Log stand genau einmal pro Sekunde (das Log ist gedrosselt) „PEKI state changed on another device;
  reload before saving“.
- In den Gateway-Logs gab es keine passenden HTTP-Anfragen. Die Wiederholungen liefen also vollständig innerhalb
  von PostgREST.

## Ursache

`public.peki_save_coach_state` speichert den PEKI-Zustand per Compare-and-Swap. Passt der erwartete Zustand nicht
mehr (Speichern von einem veralteten Gerät), meldete die Funktion den Konflikt mit **SQLSTATE `40001`
(serialization_failure)**. PostgREST führt Anfragen über `hasql-transaction` aus. Diese Bibliothek wiederholt eine
Transaktion, die mit `40001` fehlschlägt, automatisch und ohne Obergrenze. Ein veralteter Zustand ist aber kein
vorübergehender Konflikt: Der erwartete Wert stimmt auch beim nächsten Versuch nicht. Deshalb wiederholte PostgREST
die Anfrage endlos.

Folgen bis zum Hotfix:

- Der Client bekam nie eine Antwort.
- Je ausgelöstem Konflikt blieb eine Verbindung des PostgREST-Pools dauerhaft belegt. Jeder weitere echte
  Konflikt hätte eine weitere belegt, bis der Pool erschöpft und die API für alle unbenutzbar gewesen wäre.
- Dauerlast auf der Datenbank, ein aufgeblähtes Log und aufgeblähte Statistiken.

Keine Datenänderung, weil jeder Versuch vollständig zurückgerollt wurde.

## Hotfix

- **Migration:** `supabase/migrations/20261213205420_peki_save_conflict_not_retryable.sql`. In PR #64 vorbereitet
  als `20261214120000_…`. Die Datei trägt jetzt die Produktionsversion.
- **Inhalt:**
  - Derselbe Funktionskörper; nur der Fehlercode ist neu: **`MP409`**. Er ist projektspezifisch, gehört nicht
    zur Klasse 40 und wird deshalb weder von Postgres noch von PostgREST wiederholt.
  - PostgREST antwortet jetzt mit HTTP 400 und `code: "MP409"` und unveränderter Meldung. Die App wertet den
    Fehlercode nicht aus, zeigt die Meldung an und behält den gespeicherten Plan (Browsertest
    `app-resilience.e2e.mjs`, Fall „PEKI save against a plan changed elsewhere“).
  - Rechte (`authenticated` darf ausführen), `security invoker`, leerer `search_path` und RLS unverändert.
- **Anwendung:** am 13.12.2026 mit ausdrücklicher Freigabe des Nutzers über Supabase MCP. Produktionsversion
  `20261213205420`, Name `peki_save_conflict_not_retryable`. Damit gibt es 22 Produktionsmigrationen.
- **Wirkung:** Beide hängenden Verbindungen endeten nach der Migration von selbst. Sie mussten nicht manuell
  beendet werden, und PostgREST musste nicht neu gestartet werden.

## Prüfung nach dem Hotfix (nur lesend)

| Zeitpunkt (UTC) | `xact_rollback` | `xact_commit` | aktive PostgREST-Verbindungen | „idle in transaction“ |
|---|---|---|---|---|
| 20:47:37 (vorher) | 94’837’704 | – | 2 (pids 3677509, 3876104) | – |
| 20:55:22 | 94’975’822 | 2’304’364 | 0 | – |
| 20:56:30 | 94’975’822 | 2’304’431 | 0 | 0 |
| 21:08:51 | 94’975’822 | 2’304’895 | 0 | 0 |

Ergebnisse:

- **Keine Rollbacks mehr seit dem Hotfix.** Normale Transaktionen laufen weiter (+531 Commits in 13,5 Minuten).
- Letzte Konfliktmeldung im Postgres-Log um 20:54:20 UTC. Danach keine mehr; vorher 300 pro 5 Minuten.
- Die Produktionsfunktion enthält `MP409` und nicht mehr `40001`. Ihr Körper ist byte-gleich mit der Repo-Datei
  (md5 `0a2ee02a5429686638c9a772df58e84d`). Die Berechtigung ist `{postgres=X, authenticated=X}`.
- Die Prüfsumme des PEKI-Plans (`peki_coach_state`) ist vor und nach dem Hotfix identisch:
  `30a3ff24419d2f76db28ba8cfa484e64`.

Den Stand der letzten Kontrollmessung enthält der Abschlussbericht von PR #64.

## Absicherung gegen Wiederholung

- `tests/postgrestRetrySafety.test.mjs` lässt durchfallen, wenn die jeweils neueste Definition einer SQL-Funktion
  im Repository einen Fehlercode der Klasse 40 auslöst (`40001`, `40P01`, `serialization_failure`, …). Der Test
  prüft ausserdem, dass sich `peki_save_coach_state` gegenüber dem Original nur im Fehlercode unterscheidet.
- **Regel für neue Funktionen:** Dauerhafte Konflikte bekommen einen eigenen, nicht wiederholbaren Code
  (`MP409`), niemals einen der Klasse 40. Steht auch in `CLAUDE.md`.
- Das Test-Double, die SQL-Fixtures, der Concurrency-Test und die CI-Kette (`peki-checks.yml`) erwarten `MP409`.
- **Doppelte Anwendung ausgeschlossen:**
  - Die Datei trägt die Produktionsversion `20261213205420`. Damit gilt sie für `supabase migration list` als
    angewendet.
  - `supabase/production-migrations.json` verzeichnet alle 22 Produktionsmigrationen, und
    `tests/productionMigrationMapping.test.mjs` prüft die Liste.
  - Die Kopfzeile der Datei vermerkt die Anwendung.
  - Selbst eine erneute Ausführung wäre wirkungslos: `create or replace` plus dieselben Rechte.

## Lehren

- PostgREST-RPCs dürfen fachliche Konflikte nie als `40001` oder `40P01` melden.
- Beim Audit lohnen `pg_stat_activity` (Alter von `backend_start` bzw. `xact_start`) und `xact_rollback` als
  Gesundheitswerte. Für Phase 8 ist ein regelmässiger lesender Gesundheitscheck im Backlog (B-9).
