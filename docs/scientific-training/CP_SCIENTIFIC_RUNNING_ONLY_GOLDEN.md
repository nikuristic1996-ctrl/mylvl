# Coach Peki – Running Only: Golden-Vergleich gegen die unveränderte Basis

> Generiert mit `node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --running-only <Basis-Checkout>`.
> Nicht von Hand bearbeiten. Nur synthetische Daten. Basis: `9e7d2df46844b1a09a067b622f70ff4a8becead3` (main vor der Umsetzung, unverändert).

## Methode

- Matrix: 4 Distanzen × 7 Varianten × 3 Trainingsbasen × 3 Check-in-Zustände = 252 Profile; je Profil Plan, Anpassung
  und Legacy-Upgrade (756 Fälle). Das Golden wurde aus einem unveränderten Checkout der Basis erzeugt.
- Jede Abweichung wird gegen eine **Gegenprobe** geprüft: dieselbe Basis, aber **ohne** die Sportfelder und Ereignisse des
  Falls. Erklärt ist eine Abweichung nur, wenn der neue Stand exakt dieser Gegenprobe entspricht (nach den Masken unten)
  oder sich nur in Versionsmetadaten unterscheidet. Alles andere bricht ab («unexplained»): **0 Fälle**.
- Masken (auf beide Seiten, sonst keine Normalisierung):
  - legacy engineVersion 1.1.0 | 1.3.0 → LEGACY (also inside change strings)
  - audit marker "scope":"cp-ro-1" in change strings removed
  - legacy load explanation: ", N hard-sport day(s)" removed
  - historical profile fields footballDays/footballMatchDays/otherSportDays/otherSportLabel removed (only for the strip comparison)
  - derived digests (keys ending in "Digest") replaced: they hash state and plan content that is itself compared

## Ergebnis

| Klasse | Fälle |
|---|---|
| S-1 | 291 |
| S-2 | 144 |
| input-cleanup | 36 |
| unchanged | 203 |
| version | 82 |

Klassen: S-1 = Scientific-Kalender ohne Sporttage/Ereignisse, S-2 = Legacy-Plan ohne Abschlag und ohne
Sporttag-Ausschluss, input-cleanup = früher abgelehnte Legacy-Eingabe (L-3), version = nur Versionsmetadaten.
Entfernte Anzeigeinformationen (Hinweise, Erklärungen) sind UI-Text und nicht Teil der Engine-Ausgabe; sie sind in den
UI-Tests belegt. «Sonstiges»: keine.

### Nach Klasse und Pfad

| Klasse · Pfad | Fälle |
|---|---|
| S-1 · adapt | 75 |
| S-1 · plan | 216 |
| S-2 · upgrade | 144 |
| input-cleanup · upgrade | 36 |
| version · adapt | 10 |
| version · upgrade | 72 |

### Nach Klasse und Variante

| Klasse · Variante | Fälle |
|---|---|
| S-1 · fb-on-all-run-days | 58 |
| S-1 · fb-tue-thu | 46 |
| S-1 · fb-tue-thu-match-sun | 48 |
| S-1 · match-sat-runs-mon-tue-thu-fri | 47 |
| S-1 · other-wed | 46 |
| S-1 · runs-mon-wed-sat-fb-tue | 46 |
| S-2 · fb-tue-thu | 36 |
| S-2 · fb-tue-thu-match-sun | 36 |
| S-2 · other-wed | 36 |
| S-2 · runs-mon-wed-sat-fb-tue | 36 |
| input-cleanup · fb-on-all-run-days | 36 |
| version · match-sat-runs-mon-tue-thu-fri | 36 |
| version · none | 46 |

Profile **ohne** Multisport (Variante `none`): Pläne unverändert; Anpassungen nur mit Versionsmarker oder im Szenario mit
früherem Ereignis `other_sport` (S-1); Upgrades nur Version.

## Last- und Sicherheitsvergleich (Basis → neu, nur abweichende Fälle)

Scientific (Plan, Anpassungsvorschau, Upgrade-Vorschau), Spannweite der Differenzen:

| Grösse | Spannweite |
|---|---|
| Gesamtdauer (s) | 0 … 288045 |
| Spitzenwoche (s) | -900 … 16200 |
| längster Long Run (s) | 0 … 7200 |
| Qualitätseinheiten | 0 … 19 |
| Qualitätsarbeit (s) | 0 … 5700 |
| max. RPE | 0 … 8 |
| fordernde/hohe Einheiten | 0 … 39 |
| Pace-Basis gleich | in allen Fällen |
| Sicherheitszustand gleich | in allen Fällen |

Legacy-Pläne (S-2), Differenzen neu − Basis:

| Grösse | Spannweite |
|---|---|
| Summe Wochen-km | 0 … 56.9 |
| Spitzenwoche km | 0 … 5.2 |
| längster Long Run km | 0 … 2 |
| Qualitätseinheiten | -1 … 0 |
| berechnete Spitze km | 0 … 5.3 |

Versionsfälle ohne jede Laständerung: ja.

Höhere Werte sind die erwartete Folge des Wegfalls der sportartspezifischen Schutzmechanismen S-1/S-2 (PO-Entscheid
E-RO1, Restrisiko akzeptiert). Deload, Taper, Renntagschutz, Abstand harter Läufe, Sicherheitszustände und Check-in-Regeln
sind in der Gegenprobe enthalten: der neue Stand entspricht exakt der unveränderten Basis ohne Sportfelder.

### Anpassungsvorschläge (Basis → neu)

| Vorschläge | Fälle |
|---|---|
| info → info,reduce | 7 |
| info → info,reduce,reduce | 1 |
| info → info,safety_overlay | 2 |
| info,info → info,reduce | 4 |
| info,info → info,safety_overlay,reduce | 2 |
| info,reduce → info,reduce | 34 |
| info,reduce → info,reduce,reduce | 1 |
| info,reduce,reduce → info,reduce | 2 |
| info,reduce,reduce → info,reduce,reduce | 4 |
| info,safety_overlay,reduce → info,safety_overlay,reduce | 10 |
| n/a | 468 |
| – → info | 4 |
| – → info,info | 6 |
| – → info,reduce | 4 |
| – → info,safety_overlay | 2 |
| – → info,safety_overlay,reduce | 2 |

## S-3 (Legacy-Anpassung, Regelversion 6.10.9.2 → 6.11.0)

| Distanz | Aktivität | Basis | neu | neu = Basis ohne Aktivität |
|---|---|---|---|---|
| 5k | football | account_for_sport | no_change | ja |
| 5k | soccer | account_for_sport | no_change | ja |
| 5k | futsal | account_for_sport | no_change | ja |
| 10k | football | account_for_sport | no_change | ja |
| 10k | soccer | account_for_sport | no_change | ja |
| 10k | futsal | account_for_sport | no_change | ja |
| hm | football | account_for_sport | no_change | ja |
| hm | soccer | account_for_sport | no_change | ja |
| hm | futsal | account_for_sport | no_change | ja |
| m | football | account_for_sport | no_change | ja |
| m | soccer | account_for_sport | no_change | ja |
| m | futsal | account_for_sport | no_change | ja |

Masken für S-3: Regelversion, Eingabe-Fingerabdruck und daraus abgeleiteter Idempotenzschlüssel (enthalten die Aktivität).

## Historie

The 91 RC-08 deviations of Phase 9.5d.8b.2a (base 435549157ad870156b0f7c3f198b4849ffbbbdc7) are part of the new base 9e7d2df and therefore no longer deviations.
