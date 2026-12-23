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

### 3.1 B-5 Schlussprüfung (Codex-Review von d76da1a)

Zwei Lücken: Die Wochen-Hüllkurve (Schritt 4) brach ab, sobald nur noch eine Qualitätseinheit übrig war, und das
Taper-Budget zog Läufe der laufenden Kalenderwoche nicht ab.

- **Fall A** (5 × 30 min Mo–Fr, Planstart Sa, Basis 165, Grenze 173,25): W22 35 min am Sa → 185. Jetzt wird die
  Qualitätseinheit weggelassen (Reduktion, keine Ersatzlast, keine Verschiebung in spätere Wochen); der Rest von
  23,25 min reicht für keine bestehende Einheit → 150 ≤ 173,25.
- **Fall B** (10 km am 17.6., 60 min am 10.6.): 60 + 105 = 165 > 126,75. Jetzt zählt das Taper-Budget alle Tage
  der Woche vor dem Rennen inkl. Gelaufenem; Rest-Taper-Phase = Phasenbudget − Gelaufenes − bereits Geplantes →
  60 + 65 = 125 ≤ 126,75 (Tag-Sets Mo/Mi/Do/Fr/Sa und Mo/Mi/Fr; alle Tage: 115). Das Rennen bleibt unverändert (wird nie gekürzt oder entfernt).

Regeln: gelaufene Aktivitäten werden nie verändert; ist das Budget schon überschritten, wird keine vermeidbare
Zusatzlast geplant; nur bestehende Mechanismen (Reduktion, `WEEK_BUDGET_REVIEW`, F6-Kappung); keine neuen Grenzwerte.
Gekürzte Bibliotheksvarianten wären möglich, greifen in keinem simulierten Fall und werden daher nicht verwendet.

Reproduzierbare Simulation: `node --experimental-strip-types tests/tools/peki-b5-simulation.mjs` (Fixture
`tests/fixtures/peki-b5-simulation.json`, Prüfung in `tests/pekiB5Budget.test.mjs`, Referenzwoche ab Mo 8.6.2026).

| Set (Fälle) | 022ad5a | d76da1a | jetzt |
|---|---|---|---|
| `rolling` (252: 7 Starttage × 4 Distanzen × 3 Niveaus × 3 Tag-Sets) | 42 Budgetverletzungen (max. 1,21) | 0 | 0 (max. 1,00) |
| `week-filled` (252: täglich 30 min ab Mo) | 162 + 12 Last nach Überschreitung (max. 1,67) | 36 + 9 (max. 1,30) | 0 (max. 1,03) |
| `taper` (448: 4 Distanzen × Rennen in 3/6/9/13 Tagen × 2 Tag-Sets × 0/60 min heute) | 76 Woche, 80 Taperwoche, 82 Taperphase, 26 Last nach Überschreitung (max. 2,26) | gleich | 0 (max. 1,05) |

Verletzung = Gelaufenes + Geplantes > Grenze bei geplanter Last > 0. Fälle, in denen schon das Gelaufene allein
über der Grenze liegt (72 bzw. 12), planen keine weitere Last in diesem Zeitraum. Matrix unverändert (byte-identisch).

## 4. Matrix

Sicherheitsmatrix-Stufe `B-3` gegen 022ad5a: 596 von 756 Fällen, nur erlaubte Klassen: `calendar-blocks` 360
(nur Basisblöcke, alle abgeleiteten Basiswerte identisch), `week-1-budget` 214 (nur die Woche mit heute verliert
Minuten, keine Einheit hinzu), `budget-signal` 22 (falsches `WEEK_BUDGET_REVIEW` entfällt). Legacy unverändert.
