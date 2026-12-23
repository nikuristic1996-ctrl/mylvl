# Coach Peki – Paket 1: Umsetzung der informativen Prüfungen

Stand: 23.12.2026. Grundlage: `CP_SCIENTIFIC_PACKAGE1_DECISIONS.md` (Revision 3, §5.1). Code: `shared/domain/peki/scientific/package1.ts`, Tests: `tests/pekiPackage1.test.mjs`.

**Diese Umsetzung ist keine wissenschaftliche oder medizinische Freigabe.** Alle Werte sind Coach-Peki-Empfehlungen ([P]/[S]) aus der Vorlage.

## Umfang

| Funktion | Baustein | Ergebnis (sprachneutral) | Aktivierung fehlt |
|---|---|---|---|
| E-1 Datenklasse D/S/A | `short_history` | `dataClass`, `provisional`, `basedOnSelfReport`, Grund | **SW-34**; Wortlaut MED-19 |
| E-2 Kapazitätsampel HM/M | `goal_capacity_check` | `sufficient` / `future_possible` / `not_yet_sufficient` / `not_assessed`, ohne Potenzialzahlen | **SW-30**; Wortlaut MED-19 |
| E-5/E-6 Zielzeit | `goal_time_check` | Riegel (5k–HM, 1 min gerundet), Vickers-Modell 1 (M, 5 min gerundet, keine Spanne, `uncertaintyNoteRequired`) | **SW-30, SW-31** (Katalog SW-31a); Wortlaut des Unsicherheitshinweises MED-19 |
| E-7 Korridor «heute möglich» | `progression_corridor` | Planwert und «einzelne Läufe bis X min» aus der bestehenden Schrittregel | **SW-29**; Wortlaut MED-19 |

Jede Prüfung ist **deaktiviert**, solange ihr Baustein in `runningFoundations.ts` nicht freigegeben und aktiviert ist. Heute ist keine Freigabe dokumentiert und nichts aktiviert. Jede Funktion liefert deshalb `{ status: "disabled", missingApprovals }`. Ein freigegebener Baustein aktiviert keinen anderen.

## Grenzen (geprüft durch Tests)

- Rein lesend: Pläne, Dosis, Paces, Deload und Taper bleiben unverändert. Planner, Anpassung, Revision und Server importieren das Modul nicht.
- Keine Texte im Code. UI-Anbindung und Texte folgen erst mit der Aktivierung und der MED-19-Freigabe; die Textentwürfe stehen in der Vorlage.
- Einzelne erhöhte Long Runs zählen nie als Basis: Kapazität und Korridor arbeiten mit dem Planwert.
- Kein Aufbauplan, kein Stufenaufstieg, keine kumulative Progression, keine Anzeige künftiger Potenzialwerte (§5.2). Der Zustand `future_possible` trägt keine Zahlen. Der Zustand «Erreichbar» entsteht mit den heutigen Mechanismen nicht, weil sie den Planwert nie dauerhaft erhöhen.
- Marathon: Originalkoeffizienten aus «Additional file 1» (Vickers & Vertosick 2016), Strecke als «durchschnittlich», dokumentierter Wochenumfang (alle 4 Kalenderwochen mit Distanz), HM-Referenz ≤ 56 Tage. Ohne HM-Referenz, ohne dokumentierten Umfang oder bei «Noch nicht ausreichend» ist die Zielzeit «nicht beurteilbar». Keine pauschale Korrektur und keine persönliche Prognosegarantie.
- Klasse S: Die Widerspruchsregel (Selbstangabe mehr als doppelt so hoch wie die erfassten Wochen-km) ist ein konservativer Platzhalter, bis SW-34 die Plausibilitätsregeln festlegt.

## Synthetische Testfälle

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
