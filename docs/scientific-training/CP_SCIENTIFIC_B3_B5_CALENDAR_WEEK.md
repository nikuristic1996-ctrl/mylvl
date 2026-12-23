# Coach Peki – B-3 Kalenderwochenbudget und B-5 erste Planwoche (Umsetzung)

Basis: `main` 022ad5a (nach PR #78). Engine-Version 2.0.0 und Marker (`scope: cp-ro-1`, `rules: cp-b2-1`) unverändert.
Keine neuen Grenzwerte oder Mindestabstände; es gelten nur bestehende Regeln (H.weeklyEnvelopeReviewRatio 1,05,
Harttage nicht am selben oder angrenzenden Tag, H.qualitySessionsPer7Days = 1, Einzellauf-Spitze TR-10, Sicherheit).

## 1. Zwei getrennte Mechanismen

| Mechanismus | Fenster | Wirkung |
|---|---|---|
| **Wochenbudget** (B-3) | Kalenderwoche Mo–So, Europe/Zurich, nur abgeschlossene Läufe bis jetzt | Signal `WEEK_BUDGET_REVIEW`, wenn Minuten > Basis × 1,05; Reduktion nur innerhalb dieser Kalenderwoche, sonst Info |
| **Wochenbasis** | vier vollständige Kalenderwochen vor der laufenden Woche (Median) | gleiche Einheit wie das Budget; die laufende Woche fliesst nie ein |
| **Kurzfristige Prüfung** | rollierend, über Wochengrenzen | Einzellauf-Spitze (unverändert); Abstand zu tatsächlich gelaufenen fordernden Einheiten am realen Tag (verknüpfte Aktivität, auch verschobene Einheiten) |

Vorher (022ad5a) zählte das Budget `[heute−7, heute]` (8 Tage) gegen eine rollierende Basis: Planbefolgende erhielten
an 12–64 Tagen pro Plan falsche Signale, jedes davon als Reduktionsvorschlag. Jetzt: 0 (B3-3, 16 Profile, jeder Tag).

## 2. Kurzfristiger Abstand (bestehende Regeln auf gelaufene Einheiten)

- Planprüfung (Schritt 2b, `reductionPlan`): Eine offene fordernde Einheit am Tag neben einer gelaufenen fordernden
  Einheit wird zur leichten Ersatzeinheit (`SAME_OR_ADJACENT_HARD_DAY`). Eine Qualitätseinheit < 7 Tage nach einer
  gelaufenen Qualitätseinheit ebenso (`QUALITY_SPACING`, neuer Begründungscode für die bestehende Regel).
- Einführung einer Qualitätseinheit (`intro_quality`) berücksichtigt dieselben gelaufenen Tage.
- Server (Stufe 2): Eine Revision darf keine fordernde Einheit neben einer gelaufenen hinzufügen (`hard_day_conflict`
  bzw. `quality_frequency`); Reduktionen bleiben erlaubt. Ein Upgrade legt keine neue fordernde Einheit neben einen
  gelaufenen Harttag.
- Nicht verknüpfte Aktivitäten haben keine bekannte Intensität und werden nicht klassifiziert (zählen aber im Budget
  und in der Spitzenprüfung). Long Runs sind fordernd und fallen unter die Harttag-Regel; ein eigener
  Long-Run-Mindestabstand wurde nicht erfunden.
- Sicherheitsmechanismen (Stopp, Pause, Ermüdung, Spitze) laufen unverändert vor den Abstandsregeln.

## 3. B-5 erste Planwoche

Befund nach Umstellung: Läufe der laufenden Kalenderwoche vor Planstart wurden nicht vom Budget der ersten Planwoche
abgezogen (z. B. Di 40 min + Plan 185 min = 225 > 205). Kleinster Fix im Planer: In der Woche, die heute enthält
(nicht Taper), werden die bereits gelaufenen Minuten von Ziel und Obergrenze abgezogen (Untergrenze 0).

Simulation (252 Pläne: 7 Starttage × 4 Distanzen × 3 Niveaus × 3 Trainingstag-Sets):

| Kennzahl | 022ad5a | jetzt |
|---|---|---|
| Kalenderwoche 1 (Vorläufe + Plan) > Basis × 1,05 | 42 (max. 1,205) | **0** (max. 1,00) |
| Woche 1 mehr Einheiten / längere Einheit als spätere Wochen | 0 | 0 |
| harte Einheiten an Folgetagen (auch über Wochengrenzen) | 0 | 0 |
| rollierende 7 Tage inkl. Historie > Basis × 1,05 | 69 (max. 1,28) | 48 (max. 1,23) |

Kein Nachholen verpasster Tage (B5-2). Rest: Backlog P3 (rollierendes Fenster), keine Regelverletzung.

## 4. Matrix

Sicherheitsmatrix-Stufe `B-3` gegen 022ad5a: 596 von 756 Fällen, nur erlaubte Klassen: `calendar-blocks` 360
(nur Basisblöcke, alle abgeleiteten Basiswerte identisch), `week-1-budget` 214 (nur die Woche mit heute verliert
Minuten, keine Einheit hinzu), `budget-signal` 22 (falsches `WEEK_BUDGET_REVIEW` entfällt). Legacy unverändert.
