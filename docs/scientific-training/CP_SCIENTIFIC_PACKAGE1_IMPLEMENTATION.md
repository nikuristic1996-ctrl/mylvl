# Coach Peki – Paket 1: Umsetzung der informativen Prüfungen

Stand: 23.12.2026. Grundlage: `CP_SCIENTIFIC_PACKAGE1_DECISIONS.md` (Revision 3, §5.1). Code: `shared/domain/peki/scientific/package1.ts`, UI: `src/features/peki/PekiPackage1Panel.tsx`. Tests: `tests/pekiPackage1.test.mjs`, `tests/pekiPackage1Ui.test.mjs`, `tests/e2e/peki-package1.e2e.mjs`.

**Diese Umsetzung ist keine wissenschaftliche oder medizinische Freigabe.** Alle Werte sind Coach-Peki-Empfehlungen ([P]/[S]) aus der Vorlage.

## Umfang

| Funktion | Baustein | Ergebnis (sprachneutral) | Aktivierung fehlt |
|---|---|---|---|
| E-1 Datenklasse D/S/A | `short_history` | `dataClass`, `provisional`, `basedOnSelfReport`, Grund | **SW-34**; Wortlaut MED-19 |
| E-2 Kapazitätsampel HM/M | `goal_capacity_check` | `sufficient` / `future_possible` / `not_yet_sufficient` / `not_assessed`, ohne Potenzialzahlen | **SW-30**; Wortlaut MED-19 |
| E-5/E-6 Zielzeit | `goal_time_check` | Riegel (5k–HM, 1 min gerundet), Vickers-Modell 1 (M, 5 min gerundet, keine Spanne); Unsicherheitshinweis immer; Referenz immer als eigene, nicht überprüfte Angabe | **SW-30, SW-31** (Katalog SW-31a); Wortlaut des Unsicherheitshinweises MED-19 |
| E-7 Langer Lauf | `progression_corridor` | Nur der aktuelle Planwert und der Hinweis, dass Anpassungen in der Planprüfung geprüft werden und erst nach Bestätigung gelten | **SW-29**; Wortlaut MED-19 |

## Freigabesperre der Anzeige

Eine Anzeige ist nur sichtbar, wenn alle drei Bedingungen erfüllt sind (`package1DisplayGate`):

1. Der Scientific-Modus ist für das Konto aktiv (Serverstatus, wie bisher).
2. Der Baustein ist freigegeben und aktiviert: alle SW-Freigaben dokumentiert, Parameter gesetzt, Baustein aktiviert.
3. Der Wortlaut ist freigegeben: MED-19 ist dokumentiert.

Fehlt etwas, bleibt die jeweilige Anzeige verborgen. Heute ist im Code keine Freigabe dokumentiert, deshalb rendert das Panel in der App nichts. Die Texte liegen als Entwürfe im DE/EN-Katalog (`extraPackage1…`).

Jede Prüfung ist **deaktiviert**, solange ihr Baustein in `runningFoundations.ts` nicht freigegeben und aktiviert ist. Heute ist keine Freigabe dokumentiert und nichts aktiviert. Jede Funktion liefert deshalb `{ status: "disabled", missingApprovals }`. Ein freigegebener Baustein aktiviert keinen anderen.

## Korrekturen nach Review von e4f1b8c

**Progressionsspielraum.** Ob ein Long-Run-Schritt möglich ist, entscheidet allein die Planprüfung in `adapt.ts`. Sie berücksichtigt:

- frische, unverbrauchte tolerierte Ausführungen (B-4);
- geschützte Tage (B-2);
- die tatsächlich nächste lange Einheit;
- den Sicherheitsstatus, Belastungssignale und den Check-in;
- nur eine Achse pro Prüfung;
- die persönlichen Grenzen aus der aktuellen Basis.

Diese Entscheidung braucht Aktivitäten und Check-in und ist ohne Änderung des Mechanismus nicht wiederverwendbar. Die Anzeige zeigt deshalb nur den aktuellen Planwert und den Hinweis, dass Anpassungen geprüft werden und erst nach Bestätigung gelten. Sie zeigt keinen Schritt und keine theoretische Grenze. Bei Stufe I sagt sie, dass der lange Lauf beim Planwert bleibt; das ist die heutige Regel.

**Zielzeitreferenzen.** Das Datenmodell speichert jede Leistung als eigene Angabe (`source: "self_reported"`); einen Nachweis für eine dokumentierte Rennleistung gibt es nicht. Ohne Migration gilt:

- Nur Einträge der Art «Rennresultat» (`race_best`) zählen. Trainingstests und Einträge ohne Art (auch die Altfelder) ergeben «nicht beurteilbar».
- Die Referenz zählt nur zusammen mit einer dokumentierten Trainingshistorie (Klasse D) als unabhängigem Anker. Bei kurzer Historie (S/A) ergibt sich «nicht beurteilbar».
- Die Referenz wird immer als «deine eigene Angabe, Coach Peki kann sie nicht überprüfen» angezeigt (`referenceVerified: false`).
- Der Unsicherheitshinweis erscheint bei allen Distanzen.

Eine dokumentierte Rennleistung braucht später einen eigenen Datentyp (Vorlage §2.1).

## Korrektur nach Codex-Review von a421a5b (P2)

Ein bestätigter Long-Run-Schritt (`progress_long`) ersetzt nur die nächste Einheit. Bisher zählte diese einmalige Einheit als Planwert. Fall: HM, Basis 225 min/Woche, langer Lauf 85 → einmalig 90 min. Ergebnis war `sufficient` und angezeigt wurden 90 min.

Jetzt gilt als Planwert nur der vom Planer gesetzte reguläre Wert:

- Einheiten aus einer bestätigten Revision werden über die bestehenden Revisionseinträge (`plan.adjustments`, `before`/`after`) auf die ersetzte Einheit zurückgeführt.
- Eine Wachstumseinheit (`LONG_RUN_STEP_CANDIDATE`, B-4) ohne nachvollziehbaren Ursprung zählt nicht.

Ergebnis im gleichen Fall: 85 min, `future_possible`, auch nach mehreren einzelnen Schritten. Gespeicherte Daten, Pläne und Progressionsregeln bleiben unverändert.

## Grenzen (geprüft durch Tests)

- Rein lesend: Pläne, Dosis, Paces, Deload und Taper bleiben unverändert. Planner, Anpassung, Revision und Server importieren das Modul nicht.
- Einzelne erhöhte Long Runs zählen nie als Basis: Kapazität und Anzeige arbeiten mit dem Planwert.
- Kein Aufbauplan, kein Stufenaufstieg, keine kumulative Progression, keine Anzeige künftiger Potenzialwerte (§5.2). Der Zustand `future_possible` trägt keine Zahlen. Der Zustand «Erreichbar» entsteht mit den heutigen Mechanismen nicht, weil sie den Planwert nie dauerhaft erhöhen.
- Marathon: Vickers & Vertosick 2016, Modell 1.
  - Originalkoeffizienten aus «Additional file 1»; Strecke als «durchschnittlich» angenommen.
  - Voraussetzungen: dokumentierter Wochenumfang (alle 4 Kalenderwochen mit Distanz) und ein HM-Rennresultat ≤ 56 Tage.
  - Ohne HM-Resultat, ohne dokumentierten Umfang oder bei «Noch nicht ausreichend» ist die Zielzeit «nicht beurteilbar».
  - Keine pauschale Korrektur, keine persönliche Prognosegarantie.
  - Anzeige in ganzen Minuten (z. B. «etwa 4 h 30 min»).
- Klasse S: Die Widerspruchsregel (Selbstangabe mehr als doppelt so hoch wie die erfassten Wochen-km) ist ein konservativer Platzhalter, bis SW-34 die Plausibilitätsregeln festlegt.

## Synthetische Testfälle

- **Fachlogik** (`tests/pekiPackage1.test.mjs`): wie unten.
- **UI** (`tests/pekiPackage1Ui.test.mjs`):
  - serverseitig gerendert in DE und EN;
  - verborgen ohne Freigaben, ohne MED-19 oder ohne Scientific-Modus;
  - einzelne Bausteine einzeln sichtbar;
  - Pflichthinweise vorhanden;
  - keine Schritt- oder Potenzialzahlen;
  - keine Formulierungen wie «wissenschaftlich belegt» oder Garantien.
- **E2E** (`tests/e2e/peki-package1.e2e.mjs`):
  - in der echten App mit aktivem Scientific-Modus und Scientific-Plan bleibt das Panel verborgen;
  - Layout mit synthetischen Freigaben auf 360 px und Desktop, DE/EN, ohne horizontales Überlaufen.

Profile und Sonderfälle:

Die vier Profile der Vorlage (B-5K, R-10K, HM-2h, M-4:20) und zusätzlich:

- erfahrene Neukunden mit kurzer App-Historie (Klasse S);
- eine widersprüchliche Selbstangabe (A);
- kurze Historie ohne Selbstangabe (A);
- Anfänger mit Marathonziel («Noch nicht ausreichend»);
- eine ausreichende HM-Basis;
- 5k mit 5-km-Referenz;
- ein ambitioniertes HM-Ziel;
- Marathon ohne HM-Referenz;
- Marathon ohne dokumentierten Umfang;
- eine veraltete Referenz;
- keine Zielzeit.
