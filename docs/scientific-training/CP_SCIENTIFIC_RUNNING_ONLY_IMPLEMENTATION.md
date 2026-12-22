# Coach Peki – Running Only: Implementierung (cp-ro-1)

> Stand 22.12.2026. Grundlage: `CP_SCIENTIFIC_RUNNING_ONLY_SCOPE.md`, `CP_SCIENTIFIC_9_5D8B4A1_B2_FINAL_SPEC.md` und
> `TECHNICAL_BACKLOG.md` auf dem Stand von Draft-PR #76 (`bc85b85`). **Abhängigkeit:** Dieser PR setzt die
> Scope-Entscheidung aus PR #76 um. PR #76 bleibt unverändert und sollte vor oder zusammen mit diesem PR gemergt werden.
> PO-Freigaben: E-RO1 (S-1/S-2/S-3 entfallen, Restrisiko akzeptiert), E-RO2 (einmaliger neutraler Hinweis), E-RO3
> (neue Legacy-Versionen, Scientific bleibt 2.0.0 mit Marker `cp-ro-1`), E-RO4 (eigener PR vor B-2), E-K1 (externe
> Kalender entfernt). **Nur Implementierung und Draft-PR: keine Merge-, Deployment- oder Pilotfreigabe.**
> Nur synthetische Daten.

## 1. Umfang

| Bereich | Änderung |
|---|---|
| Scientific-Kalender (S-1) | `calendar.ts`: einziges externes Ereignis ist der Renntag. `additionalLoad.ts` entfernt. Planer, Anpassung (Schritt 2), Upgrade-Konfliktprüfung und Erklärung ohne Sporttage. `CONGESTED_CALENDAR` und `MATCH_RECOVERY_UNCONFIRMED` werden nicht mehr erzeugt (bleiben im Katalog für historische Dokumente). |
| Scientific-Server | `events` im Request weiterhin 400. Gesendete historische Listen (`footballDays`, `footballMatchDays`, `otherSportDays`) werden als `[]` gespeichert, `otherSportLabel` entfällt. Statusantwort meldet `scope: "cp-ro-1"`. |
| Legacy-Engine (S-2) | `1.1.0 → 1.3.0`: kein Progressionsabschlag, kein Sporttag-Ausschluss, keine Sortierung nach Sporttagen, keine Fussballwarnung, keine Validierung «zwei Lauftage ohne Fussball». Neue Pläne speichern `footballDays: []`, `otherSportDays: []`. |
| Legacy-Anpassung (S-3) | `6.10.9.2 → 6.11.0`: kein 48-h-Fussballsignal, kein neuer `account_for_sport`-Vorschlag. Schmerz, wiederholt hohe RPE und `very_tired` unverändert. Aktionstyp bleibt für historische Einträge. |
| Analyse, Pace, Wissen | keine Zählung anderer Sportarten, keine Multisport-Pace-Warnung, kein aktiver Fussball-Claim in Methodik und Wissensbibliothek (Claim und Quellen bleiben registriert, `PEKI_KNOWLEDGE_VERSION 1.2.1`). |
| UI | `PekiExtraLoads`/`extraLoads.ts` entfernt, keine Rückfrage, keine verdeckte Sperre beim Speichern oder Upgrade, neutraler Text im Lauftage-Schritt, neutraler Hinweis einmal je Planansicht. DE/EN-Katalog: 26 aktive Multisport-Schlüssel entfernt, historische Anzeigeschlüssel behalten. |

**Unverändert:** Renntagschutz (±1), Abstand harter Läufe, Lauftage, Deload/Taper, Laufbelastungssignale,
Schmerz/Müdigkeit/Check-in, Zustände normal/reduced/hold/stop, Schutz erledigter und verknüpfter Einheiten,
Undo-Sperren, AD-07 (neuer Check-in nach jeder neuen Aktivität, auch Nicht-Lauf), Fingerabdruck mit Nicht-Lauf-Aktivitäten
(`stale_basis`). Nicht betroffen: Aktivitäten, EXP, Level, Avatar, Garmin, Strava, Health, Screenshot-Import,
Fitnessstatistik, andere Sportarten als Aktivitäten.

**Nicht enthalten:** B-2, B-3, B-4, B-5, F6, neue Trainingsparameter, SW/MED-Freigaben, Aktivierung der 13 Bausteine,
Migration, Datenänderung.

## 2. Korrektur P3 (S-2)

Der Legacy-Abschlag zählte die **verschiedenen Wochentage von `footballDays ∪ otherSportDays`** (je Tag −5 %, höchstens
−18 % auf den Progressionsfaktor). `footballMatchDays` allein hatte **keine** Wirkung. Belegt durch den Golden-Vergleich:
Die Variante `match-sat-runs-mon-tue-thu-fri` (nur Spieltag) zeigt bei allen 36 Legacy-Upgrades nur die Versionsänderung,
keine S-2-Abweichung.

## 3. Versionen und Marker

| Grösse | alt | neu | Bedeutung |
|---|---|---|---|
| `PEKI_ENGINE_VERSION` (Legacy) | 1.1.0 | **1.3.0** | 1.2.0 ist durch den verworfenen Entwurf belegt (`docs/PEKI_ENGINE_1_2_0.md`) und wird übersprungen. |
| `PEKI_ADAPTATION_RULE_VERSION` | 6.10.9.2 | **6.11.0** | alte Vorschläge (6.10.9.2) lehnt `preparePekiAppliedState` ab → technische Versionssperre für Legacy-Anwendungen. |
| `PEKI_KNOWLEDGE_VERSION` | 1.2.0 | 1.2.1 | Fussball-Lexikon leer. |
| `SCIENTIFIC_ENGINE_VERSION` | 2.0.0 | **2.0.0** | unverändert (E-RO3); Client-Server-Vertrag `clientEngine` bleibt gültig. |
| `SCIENTIFIC_SCOPE_MARKER` | – | **`cp-ro-1`** | Audit-Kennzeichnung, **kein Sicherheitsmechanismus**. |

**Semantik von `cp-ro-1`:** Ein Eintrag mit `scope: "cp-ro-1"` wurde nach den Running-Only-Regeln berechnet (keine
Sporttage, keine externen Ereignisse ausser dem Rennen). Ein fehlender Marker heisst «vor Running Only oder unbekannt»,
nie «Running Only».

**Ablage:** Schlüssel `scope` im JSON `change` jedes neuen Eintrags `peki-revision:` (Revision und Undo:
`{undo, scope, before, after}`) und `peki-upgrade:`; zusätzlich `scope` in der Statusantwort von `peki-scientific`. Die
Planerstellung hat keinen Audit-Eintrag (bestehendes Verhalten). **B-2** schreibt später seinen eigenen Schlüssel
`rules` (z. B. `cp-b2-1`) **neben** `scope`; `cp-b2-1` darf `scope` nicht überschreiben (Spezifikation B-2 entsprechend
umsetzen). Bestehende Einträge werden nie nachträglich markiert.

## 4. Historische Daten und Kompatibilität

Keine Migration, keine Löschung, keine automatische Neuberechnung, keine Einheitenänderung. Historische Typen
(`PekiProfile`-Felder), Reason-Codes (`MATCH_RECOVERY_UNCONFIRMED`, `CONGESTED_CALENDAR`) und Aktionen
(`account_for_sport`) bleiben lesbar, validierbar und übersetzt.

| Fall | Verhalten | Beleg |
|---|---|---|
| Legacy-Plan 1.1.0 mit Sporttagen | lesbar, unverändert; `isRevisionViaSavePath` verhindert Restamp der Version | RO-C1, RO-C2 |
| Legacy-Plan neu erstellen / bearbeiten | ohne Rückfrage; neuer Plan 1.3.0 mit leeren Listen; Vorplan in der Historie unverändert | E2E RO-U3 |
| Upgrade Legacy → 2.x | ohne Rückfrage; Profil byte-identisch übernommen (Identitätsvertrag), historische Felder planungsunwirksam; Marker im Upgrade-Eintrag | E2E RO-U3, Matrix |
| 2.x-Plan mit historischen Feldern: Revision | ohne Fehler, ohne Sporttag-Reduktion; Profil unverändert | RO-S2 |
| Undo | nach **aktuellen** Regeln, nur auf ausdrückliche Bestätigung (kein automatisches Undo) | RO-S2 |
| Historische Revision mit `MATCH_RECOVERY_UNCONFIRMED` | validiert und anzeigbar («Die Erholung nach dem Spiel ist noch nicht bestätigt.» bleibt als historischer Text) | RO-C3 |
| Historischer `account_for_sport` | anzeigbar («Account for recent football»); SQL `peki_apply_adaptation` erlaubt die Aktion weiter (keine Migration) | RO-C3 |
| Offener alter `account_for_sport`-Vorschlag (6.10.9.2) | nicht mehr anwendbar (Versionssperre); `peki-adaptive` berechnet ohnehin serverseitig neu | `preparePekiAppliedState` |
| Alte API-Payloads mit Multisport-Listen | 200, gespeichert als `[]` | RO-S1 |
| `events` im Request | 400 | RO-S3 |

**Folge von S-1 bei Undo (akzeptiert):** Das Undo einer früheren Fussball-Kalenderreduktion kann jetzt im Zustand
`normal` bestehen, weil der Renntag die einzige externe harte Last ist. Die Undo-Sicherheitsprüfung (AD-19,
Check-in, Zustand) bleibt.

## 5. Alte Frontend-Sitzungen und Mischzustände (§9)

**PWA:** `vite.config.ts` registriert den Service Worker mit `registerType: "prompt"`. Ein offener Tab oder eine
installierte PWA behält das alte Bundle, bis der Nutzer die Aktualisierung bestätigt oder neu lädt. **Es gibt keine
technische Versionssperre für Legacy-Speicherungen:** `peki_save_coach_state` prüft die Engine-Version nicht. Ein bloss
angenommener Browser-Refresh ist kein Nachweis.

| Kombination | Verhalten | Bewertung |
|---|---|---|
| altes Frontend + neues `peki-adaptive` | Vorschläge werden serverseitig mit 6.11.0 berechnet und angewendet; das alte Frontend kann lokal noch einen `account_for_sport`-Vorschlag **anzeigen**, er wird nicht angewendet (Server rechnet neu, Versionssperre). | sicher, Anzeige kann kurz abweichen |
| altes Frontend, Legacy-Plan speichern | alter Code erzeugt 1.1.0 mit S-2 und speichert ihn; zulässig | konservativer (mehr Abschlag); kein Sicherheitsrisiko |
| altes Frontend + neues `peki-scientific` | alte Listen → `[]`; alte UI-Rückfrage ist nur clientseitig; Statusfeld `scope` wird ignoriert | sicher |
| neues Frontend + altes `peki-scientific` (v1) | Client sendet `footballDays: []` (v1 verlangt das Feld), keine anderen Listen → neue Pläne ohne Sporttage; Revisionen historischer 2.x-Pläne rechnen auf dem alten Server noch mit Sporttagen | konservativ; nur im Pilot (Modus `off`) |
| neues Frontend + altes `peki-adaptive` | Server rechnet noch 6.10.9.2 inkl. S-3 | konservativ, bis zum Edge-Update |
| offene Vorschau (`peki_scientific_previews`) vor dem Edge-Update | Bestätigung nach Update: gleicher `clientEngine` 2.0.0; Fingerabdruck und Digest werden geprüft (`stale_state`/`stale_basis`/`expired`, TTL 30 min) | sicher |

**Rollout-Reihenfolge (später, mit separater Freigabe):** 1. Vercel-Frontend (main). 2. `peki-adaptive`.
3. `peki-scientific`. Alle Zwischenstände sind oben bewertet und konservativ. Gespeicherte 1.3.0-Pläne und
`cp-ro-1`-Einträge bleiben auch nach einem Rollback gültig, weil die alte Software leere Listen und unbekannte
JSON-Schlüssel akzeptiert. Kein Rollback ohne separate Freigabe (CLAUDE.md §5).

### 5.1 Ausführbarer Rollback (Codex-P2-Korrektur)

Der Workflow `.github/workflows/peki-edge-deploy.yml` deployt nur, wenn **alle** Bedingungen des Jobs
`deploy-production` erfüllt sind: `workflow_dispatch` auf `refs/heads/main`, `confirm_production_deployment == true` und
`expected_main_commit == github.sha`, also dem **aktuellen vollständigen** `main`-SHA zum Zeitpunkt des Starts; danach
prüft ein Schritt nochmals `git rev-parse HEAD == expected_main_commit` (40 Hex-Zeichen) und erlaubt nur
`peki-adaptive` oder `peki-scientific`. Ein älterer Commit (z. B. `9e7d2df`) kann damit **nicht** direkt deployt
werden, sobald `main` weitergegangen ist. Der Rollback läuft deshalb über einen Revert auf `main`:

1. **Revert-PR:** Neuer Branch von aktuellem `main`; `git revert <Squash-Commit von PR #77>` (nur dieser eine Commit).
   Zwischenzeitliche, unabhängige Commits auf `main` bleiben dadurch erhalten. Bei Konflikten nicht pauschal auflösen,
   sondern stoppen und einzeln prüfen. PR #76 (nur Doku) wird nicht zurückgenommen.
2. **CI und Wiederherstellung prüfen:** volle CI auf dem Revert-PR grün; zusätzlich `git diff <Squash-Parent von PR #77>
   <Revert-Head> -- src shared supabase` enthält nur die zwischenzeitlichen unabhängigen Änderungen (keine Running-only-
   Reste), Legacy-Engine wieder 1.1.0, Regeln 6.10.9.2.
3. **Merge** des Revert-PR (Squash). **Frontend:** Vercel deployt `main` automatisch (`vercel.json` erlaubt nur `main`);
   auf READY mit dem neuen `main`-SHA prüfen. Damit bleiben Repository und Frontend konsistent; ein Vercel-„Instant
   Rollback“ auf ein älteres Deployment wird nicht verwendet, weil Produktion sonst von `main` abweicht.
4. **Neuen vollständigen `main`-SHA ermitteln** (`gh api repos/<repo>/commits/main --jq .sha`) und sicherstellen, dass
   seit dem Merge kein weiterer Commit auf `main` liegt.
5. **Edge Functions** über den bestehenden Workflow mit genau diesem SHA neu deployen, je ein Lauf:
   `peki-scientific`, dann `peki-adaptive` (`edge_function`, `expected_main_commit=<SHA>`,
   `confirm_production_deployment=true`, Ref `main`). Andere Edge Functions nicht redeployen.
6. **Prüfen:** beide Functions ACTIVE mit neuer Version; Vercel READY; Scientific-Modus weiterhin `off`.

Zwischenzustand nach Schritt 3 (altes Frontend + neue Edge Functions) ist in der Tabelle oben als sicher bewertet.

## 6. Deployment-Gate (read-only, vor einem späteren Deployment)

Vor einem Deployment read-only bestätigen (keine Datenänderung):

1. `peki_scientific_settings`: Modus `off`.
2. `peki_coach_state`: keine produktiven Pläne mit `engineVersion` 2.x.
3. `peki_scientific_previews`: keine offenen (nicht abgelaufenen, nicht bestätigten) Vorschauen.

**Kann einer dieser Punkte nicht verifiziert werden, ist das ein Deployment-Blocker.**

**Read-only-Preflight, Stand 2026-12-22 22:16 UTC** (nur Aggregate, keine Nutzerdaten, keine Änderung; muss unmittelbar
vor einem Deployment erneut bestätigt werden):

| Prüfpunkt | Ergebnis |
|---|---|
| Produktiver `main` | `9e7d2df` (PR #75) |
| Scientific-Rollout-Modus | `off` (zuletzt geändert 2026-12-20) |
| Produktive Pläne mit `engineVersion` 2.x | 0 (alle gespeicherten Pläne: 1.1.0) |
| Scientific-Vorschauen (gesamt / offen / unbestätigt) | 0 / 0 / 0 |
| `peki-adaptive` (Edge, produktiv) | Version 8, ACTIVE |
| `peki-scientific` (Edge, produktiv) | Version 2, ACTIVE |
| Vercel-Produktion | READY, Commit `9e7d2df` |
| Rollback-Pfad | Revert des Running-only-Squash-Commits auf `main` (Abschnitt 5.1): Vercel deployt den neuen `main` automatisch, danach Edge-Workflow mit dem **neuen aktuellen** `main`-SHA (ein direkter Deploy von `9e7d2df` ist nach weiteren `main`-Commits nicht möglich) |

Rollback des Frontends und der Edge Functions bleibt eine separat freizugebende Produktionsaktion (CLAUDE.md §5).

## 7. Golden-Vergleich

Siehe `CP_SCIENTIFIC_RUNNING_ONLY_GOLDEN.md` (generiert). Basis `9e7d2df` unverändert, 756 Fälle: 203 unverändert,
82 nur Version, 291 S-1, 144 S-2, 36 Eingabe-Bereinigung, **0 ungeklärt**. Jede Abweichung entspricht exakt der
unveränderten Basis ohne Sportfelder; Profile ohne Multisport bleiben bis auf Versionsmetadaten unverändert.
S-3: 12 Fälle (4 Distanzen × football/soccer/futsal) gegen die Basis-Regeln gegengeprüft.

## 8. E-K1 und Restrisiko

E-K1 ist durch die Scope-Entscheidung geschlossen: externe Kalender (A4) werden nicht umgesetzt. **Coach Peki
garantiert keine Konfliktfreiheit mit externen Kalendern oder anderen Sportarten.** Restrisiko (akzeptiert, E-RO1): Wer
regelmässig Fussball spielt und sich frisch meldet, kann am Tag nach einem Spiel eine fordernde Laufeinheit erhalten.
Andere Belastungen wirken nur über den Check-in (Müdigkeit, Beschwerden, Erholung), worauf der neutrale Hinweis
hinweist.

## 9. Bekannter, unabhängiger Befund

Bei aktivem Scientific-Pilot, deutscher Sprache und 360 px Breite läuft der Planassistent im Lauftage-Schritt um
etwa 116 px horizontal über (Check-in-Select und Belastbarkeits-Fieldset mit langen deutschen Optionstexten). Markup und
CSS sind gegenüber `9e7d2df` unverändert. Das ist nicht Teil von Running Only und ist als separate Backlog-Aufgabe erfasst
(`docs/TECHNICAL_BACKLOG.md`, Abschnitt «Mobile UI: horizontaler Überlauf …»); die unabhängige Verifikation gegen die
Base steht noch aus.

## 10. Abnahmenachweise – Abgrenzung (Codex-Nachreview, P2)

| Kriterium | Tatsächlich erbrachter Nachweis | Nicht abgedeckt |
|---|---|---|
| RO-E4 / RO-E4b | Dynamisch: Legacy-Adaption (`previewPekiAdaptations`, Regeln 6.11.0) mit drei abgeschlossenen Feedback-Einträgen `very_tired` bei RPE 5 ergibt `reduce_effort` für die nächste Qualitäts-/Long-Einheit; identisches Ergebnis mit Fussball-/Soccer-/Futsal-Aktivität ≤ 48 h und mit historischen Multisport-Profilfeldern. Kontrollfall ohne `very_tired` ergibt kein `reduce_effort`. Mutationsprobe: Entfernen des `very_tired`-Zweigs in `highEffortRepeated` lässt den Test fehlschlagen (nicht committet). | – |
| RO-E7 | Nur der **Basisplan** (Scientific 2.0.0, 4 Distanzen, mit historischen Sportfeldern): Deload-Wochen liegen unter der Vorwoche, Taper- und Rennwochen unter dem Aufbau-Peak. Running Only verändert die bestehenden Entlastungs- und Taperregeln des Basisplans nicht. | Schutz vor **adaptiven** Belastungssteigerungen (Revision/AD-Regeln) in Deload-, Taper- und Rennphasen: Gegenstand von **B-2, weiterhin offen**. Taper-Kalender (F6) unverändert und offen. |
