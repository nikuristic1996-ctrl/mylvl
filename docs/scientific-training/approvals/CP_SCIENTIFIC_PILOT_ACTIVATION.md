# Coach Peki – Verbindliche Checkliste Pilotaktivierung Engine 2.0.0

Stand: 21.12.2026 (Phase 9.5d.7b) · Grundlage: `main` `4355491` · Produktionsstand: Migration
`20261220184835_peki_scientific_server_9_5d5` angewendet, `peki-scientific` v1 und `peki-adaptive` v8 deployt,
**Modus `off`, 0 Grants**.

Zugehörig: [PO-Entscheide](CP_SCIENTIFIC_PO_DECISIONS.md) · [Sportwissenschaft](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md) ·
[Medizin](CP_SCIENTIFIC_MEDICAL_REVIEW.md) · [Simulation](CP_SCIENTIFIC_SIMULATION_9_5D7B.md) · technischer Ablauf
[PEKI_SCIENTIFIC_SERVER_INTEGRATION_9_5D5.md §12–§13](../../PEKI_SCIENTIFIC_SERVER_INTEGRATION_9_5D5.md).

> **Dieses Dokument beschreibt nur die Reihenfolge. Kein Schritt ist ausgeführt.** Jeder mit «Freigabe» markierte
> Schritt braucht eine eigene, ausdrückliche Freigabe des PO im Chat. Schritte mit produktiver Daten- oder
> Konfigurationsänderung fallen unter CLAUDE.md §5 und sind durch keinen früheren Auftrag abgedeckt.

## 1. Pilotrahmen (PO-entschieden: D3, D5, D6, D7; ergänzt am 21.12.2026: D1 A, D4 A, D8 B, D10 A, D11 B, D12 B)

- Genau **ein Konto**: das PO-Konto. Keine weiteren Konten, keine Einladungen.
- Dauer **6 Wochen** ab Opt-in, wöchentliche Durchsicht.
- Planänderungen **nur** über Vorschau und ausdrückliche Bestätigung; keine Massen- oder Auto-Aktualisierung
  (`newPolicyAutoApply: false` bleibt).
- **Running First (D18, 21.12.2026):** Der Pilot läuft mit Engine 2.1.0 als eigenständiger Lauftrainingsengine. Fussball ist keine Voraussetzung und wird nicht geplant; vorhandene Fussballangaben bleiben gespeichert und wirken nur als bekannte zusätzliche Belastung konservativ (D1 A, Übergang D19). Wer Fussball eingetragen hat, wählt Lauftage nicht direkt daneben; die Vorschau nennt jeden Einfluss.
- Der Pilot beginnt erst nach Abschluss von 9.5d.8d ([Roadmap](CP_SCIENTIFIC_9_5D8_CONCEPT.md)).
- `releaseApproval` bleibt `false`; `PEKI_AUTO_APPLY_ENABLED` wird nicht verändert.

## 2. Voraussetzungen (Gate G0 – alle Häkchen nötig)

| # | Voraussetzung | Nachweis | Stand |
|---|---|---|---|
| G0.1 | Medizinischer Katalog beantwortet; alle MED-Punkte «Pilot vertretbar», keiner «abgelehnt» | unterschriebener Katalog, im Repo als Statusvermerk (ohne Personendaten der Fachperson ausser Rolle/Datum, wenn gewünscht) | ☐ |
| G0.2 | Sportwissenschaftlicher Katalog: alle (P)-Punkte «Pilot vertretbar», keiner «abgelehnt» | beantworteter Katalog | ☐ |
| G0.3 | Erforderliche Anpassungen, die nicht «Pilot vertretbar» sind, in Phase 9.5d.8 umgesetzt, getestet, deployt und erneut beurteilt (D9) | PR, Tests, Fachbestätigung | ☐ / n. a. |
| G0.4 | PO-Entscheide D1, D2, D4, D8–D13 beantwortet | [PO-Entscheide §1](CP_SCIENTIFIC_PO_DECISIONS.md#1-bereits-entschieden-keine-erneute-abstimmung) | ☑ 21.12.2026 |
| G0.7 | **D12 B:** flache Marathonplanung (F2) fachlich geklärt – SW-07, SW-21, SW-29 beantwortet. Verlangt die Fachperson Progression vor dem Pilot, zuerst Stufe 2 aus dem [Konzept 9.5d.8](CP_SCIENTIFIC_9_5D8_CONCEPT.md) umsetzen (D9 A) | beantworteter Katalog; ggf. PR 9.5d.8 | ☐ |
| G0.5 | Freigabestatus in Konfiguration und Doku nachgeführt (z. B. `clinicalSafetyCopy`, Matrix §11) – nur soweit Fachpersonen zugestimmt haben; Codeänderung in eigener Phase | PR | ☐ |
| G0.6 | Aktuelles Supabase-Backup vom PO im Dashboard bestätigt; optional privater Export der eigenen Planzeile ausserhalb des Repos | PO-Bestätigung | ☐ |
| G0.8 | **Engine 2.1.0 (Running Core)** in 9.5d.8d gesamtvalidiert (AT8-01..AT8-21 grün, Läufer-Simulation ohne falsche Wettkampfbereitschaftsversprechen), fachlich abgenommen (SW-31..SW-34, betroffene MED-Punkte), PO-Entscheide D15–D17, D19 C, D20 ✔ (21.12.2026) und separat deployt; Scientific-Modus bis dahin `off` | [Roadmap 9.5d.8](CP_SCIENTIFIC_9_5D8_CONCEPT.md), [Running-Core-Audit](CP_SCIENTIFIC_RUNNING_CORE_AUDIT_9_5D8A.md) | ☐ |

Ohne G0 vollständig: **kein** Schritt ab A1.

## 3. Aktivierungsreihenfolge

| # | Schritt | Wer | Freigabe | Prüfung danach | Rückweg |
|---|---|---|---|---|---|
| A0 | **Baseline lesend erheben**: Anzahl und Prüfsummen von Planzeile (`md5(state)`), absolvierten Einheiten, Historie, `peki_activity_links`, `activities`, `garmin_activity_imports`, EXP-Summe und -Buchungen, Access-Log, Previews, Modus, Grants; Edge-Versionen; Migrationen. Nur Zahlen/Hashes, nicht im Repo | Claude | lesend, keine | Werte im Bericht | – |
| A1 | Vercel-Variable `VITE_PEKI_SCIENTIFIC_PILOT=1` (Production) setzen und `main` neu deployen (oder mit dem nächsten regulären `main`-Deploy bündeln) | PO oder Claude | **ja** (Konfiguration) | Deploy READY; App unverändert, weil Modus `off`; `status` → `active: false` | Variable entfernen, Redeploy |
| A2 | `peki_scientific_set_mode('pilot', '<actor>')` als service_role | Claude | **ja** (produktive Datenänderung) | Access-Log `mode_pilot`; ohne Grant weiterhin `active: false` für jedes Konto | `set_mode('off', …)` |
| A3 | `peki_scientific_set_grant('<PO-Konto-UUID>', true, '<actor>')` – **nur** dieses Konto | Claude | **ja** (produktive Datenänderung) | Access-Log `grant`; genau 1 Grant; Pilotkarte für den PO sichtbar | `set_grant(…, false, …)` oder Modus `off` |
| A4 | PO tritt in der App selbst bei (Opt-in), liest den Pilot-Hinweis | PO | Handlung des PO | Access-Log `opt_in`; `status` → `active: true` nur für dieses Konto | Austritt in der App (`opt_out`) |
| A5 | **Vorschau** der Aktualisierung des bestehenden Plans (D10 A) mit frischem Check-in | PO | – | Nur offene, unverknüpfte Einheiten geändert; absolvierte Einheiten, Historie, Links, `planId`, `createdAt` identisch; Long Run und Qualität plausibel (D1-Lauftage) | Verwerfen = keine Änderung |
| A6 | **Manuelle Bestätigung** – oder Verwerfen | PO | Handlung des PO | Plan Engine 2.0.0; `planId`/`createdAt` unverändert; EXP, Aktivitäten, Garmin-Importe und Links = Baseline A0 | siehe §7 |
| A7 | Ab jetzt nur noch «Plan prüfen» → Vorschau → Bestätigung, mindestens wöchentlich mit frischem Check-in (D12) | PO | – | Ereignis sichtbar, Undo möglich solange die Ersatz-Einheit offen ist | Undo; Modus `off` |

Verboten während des gesamten Pilots: weitere Grants, Massen-Updates, SQL-Schreibzugriffe auf Planzeilen,
Änderungen an `PEKI_AUTO_APPLY_ENABLED`, `releaseApproval = true`, Parameteränderungen ausserhalb einer Phase.

## 4. Schutz der Historie (gilt bei jeder Bestätigung)

- Absolvierte Einheiten, Rückmeldungen, Aktivitätslinks, Historie, `planId` und `createdAt` bleiben unverändert
  (Guard-Trigger `peki_guard_scientific_state` / `peki_guard_plan_identity`).
- Planaktionen erzeugen **keine** EXP und keine Aktivitäten.
- Kein Nachholen verpasster Einheiten.
- Abweichung von der Baseline ohne eigene Nutzeraktion = Abbruchkriterium K1.

## 5. Monitoring (wöchentlich, lesend)

| Prüfgrösse | Quelle | Erwartung |
|---|---|---|
| Access-Log | `peki_scientific_access_log` | nur `mode_pilot`, `grant`, `opt_in` (ggf. `opt_out`) für das PO-Konto |
| Grants | `peki_scientific_access` | genau 1, nicht widerrufen |
| Previews | `peki_scientific_previews` | nur PO-Konto; keine verwaisten Bestätigungen |
| Fehlercodes | Edge-Logs `peki-scientific` | MP403/MP404/MP409/MP410/MP422 nur erklärbar (z. B. veraltete Vorschau); keine 5xx-Häufung |
| Laufzeitfehler | Vercel, Supabase Edge | keine neuen |
| Baseline-Prüfsummen | wie A0 | Änderungen nur durch eigene Aktionen erklärbar |
| Sicherheitsverhalten | Plan nach Check-ins mit Beschwerden/Müdigkeit | keine fordernde Empfehlung trotz hold/stop |
| PO-Eindruck | kurze Rückmeldung | Plan passend, keine Überlastung |

Ergebnis: kurzer Wochenbericht im Chat (keine Produktionsdaten im Repo).

## 6. Abbruchkriterien (sofort Modus `off`)

| # | Kriterium |
|---|---|
| K1 | Baseline-Wert (EXP, Aktivitäten, Garmin-Importe, Links, absolvierte Einheiten, Historie) ändert sich ohne eigene Nutzeraktion |
| K2 | Empfehlung einer fordernden Einheit trotz gemeldeter Beschwerden, Warnzeichen oder ärztlichem Abraten |
| K3 | Zugriff, Grant oder Vorschau für ein anderes Konto |
| K4 | wiederholte 5xx-/Laufzeitfehler oder ein PostgREST-Retry-Muster (SQLSTATE-Klasse 40) |
| K5 | Planänderung ohne Bestätigung |
| K6 | PO empfindet den Plan als unpassend, hat Schmerzen oder Überlastungszeichen (D11 B) |
| K7 | Fachperson zieht eine Pilot-Einschätzung zurück |

Vorgehen: stoppen (Kill-Switch), nichts weiter ändern, lesend analysieren, berichten. Ein produktiver Rollback braucht
eine separate Freigabe.

## 7. Kill-Switch, Rollback und bestehende 2.x-Pläne

- **Kill-Switch:** `peki_scientific_set_mode('off', …)` (global, sofort) oder `set_grant(…, false, …)`. Wirkt ohne
  Planänderung; neue Vorschauen und offene Bestätigungen werden abgelehnt.
- **Bestehender 2.x-Plan nach Stopp:** bleibt lesbar und unverändert. **Kein automatisches Downgrade.** Die
  1.x-Automatik meldet für 2.x-Pläne `not_applicable`; der Guard-Trigger verhindert Legacy-Schreibzugriffe.
- **Zurück zu 1.1.0:** nur durch bewusstes Erstellen eines neuen 1.1.0-Plans durch den PO (keine Rückkonvertierung).
- **Sobald ein 2.x-Plan existiert:** Guard-Trigger, `peki_guard_plan_identity()` und `peki-adaptive` v8 werden **nicht**
  zurückgerollt. Einziger Stopp ist Modus `off`.
- **Frontend:** Variable `VITE_PEKI_SCIENTIFIC_PILOT` entfernen und neu deployen, oder Vercel-Rollback (separate
  Freigabe). Unabhängig vom Server-Modus.

## 8. Abschluss des Pilots (nach 6 Wochen)

1. Abschlussbericht: Monitoring-Ergebnisse, Abbrüche, PO-Erfahrung, offene Fachpunkte.
2. PO entscheidet: Pilot verlängern, beenden (Modus `off`, Plan bleibt lesbar) oder Vorbereitung der allgemeinen
   Freigabe (`releaseApproval`, eigene Phase mit vollständigen Fachfreigaben und D2/D4 B).
3. Aufräumen der In-DB-Sicherungen aus 9.5d.7a nur nach separater Freigabe.

## 9. Kurzfassung der Reihenfolge

G0 (Fach + Medizin + PO) → A0 Baseline → A1 Frontend-Flag → A2 Modus `pilot` → A3 Grant PO-Konto → A4 Opt-in →
A5 Vorschau → A6 Bestätigung → A7 wöchentlich Plan-Check + Monitoring → nach 6 Wochen Abschluss.
