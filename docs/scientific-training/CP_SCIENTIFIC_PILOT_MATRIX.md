# Coach Peki 2.0 – Pilot-Freigabematrix

Stand: 25.12.2026 · Code-Stand `main` `8adcae2` · [Freigaberegister](CP_SCIENTIFIC_APPROVAL_REGISTER.md) ·
[Entscheidungsvorlage](CP_SCIENTIFIC_APPROVAL_DECISIONS.md) · [Medizinisches Prüfdossier](CP_SCIENTIFIC_MEDICAL_REVIEW.md) ·
[Sportwissenschaftliches Prüfdossier](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md)

> **Keine Freigabe.** Diese Matrix zeigt, was **je Stufe** vorliegen muss. Sie gibt keine Stufe frei und **keine pauschale
> Freigabe aller Pakete**. Reihenfolge nach PO-Entscheid PE-5 (25.12.2026): **Basis-Engine → Paket 1 → Paket 2 → Paket 3 →
> Paket 4**, jede Stufe einzeln. Scientific ist heute aus; MED-P3-2 und MED-P3-3 bleiben in jeder Stufe gesperrt.

## 1. Übersicht

| | Basis-Engine | Paket 1 | Paket 2 | Paket 3 | Paket 4 |
|---|---|---|---|---|---|
| Inhalt | Plan aus Basis, Check-in, Sicherheit, Taper, flacher Umfang | Zielcheck, Zielzeit, Aufbauplan (Anzeige) | Basisprüfung, Anfängerschritte | Progression Umfang, langer Lauf, Häufigkeit | Tempo aus Leistung, wettkampfspezifische Einheiten |
| SW-Freigaben | 23 SW-(P) | + SW-30, SW-31, SW-34 | + SW-P2-01 … SW-P2-11 | + SW-P3-01 … SW-P3-11 | + SW-P4-01 … SW-P4-06 |
| MED-Freigaben | 18 Basis-MED (inkl. MED-10, MED-19) | – (MED-19 schon in Basis) | – | + MED-P3-1 | + MED-P4-1 |
| Foundations | keine | `goal_capacity_check`, `goal_time_check`, `short_history`, `build_up_plan`, `deload_and_taper` | `basis_rebasing`, `beginner_plan`, `long_run_progression`, `build_up_plan` | `weekly_volume_progression`, `long_run_progression`, `frequency_adjustment`, `progression_corridor`, `beginner_plan` | `race_specific_quality`, `pace_from_reference` |
| Entwurfsstatus | – | – | `PACKAGE2_DRAFT` aufheben (eigene Phase, PE-6) | `PACKAGE3_DRAFT` aufheben | `PACKAGE4_DRAFT` aufheben |
| Offene Sicherheitskorrekturen | **E10, E11, E12** (Warnzeichen, Infekt/Fieber, Rückkehr), Notfalltexte MED-07, Starthinweis MED-14 | Wort «ausreichend» (A12) | keine bekannten | MED-P3-2/3 bleiben **gesperrt** | Ausschlussgründe MED-P4-1 |
| Anzeigetexte (PE-4) | Sicherheitstexte (MED-07) | P1-Texte gesammelt freigeben | – | – | P4-Texte gesammelt freigeben |

Foundations werden nie direkt freigegeben: Sie brauchen die verlangten SW/MED-Freigaben, eingetragene Parameter und eine
eigene Aktivierung im Code (Register §7). Jede Stufe enthält alle Anforderungen der vorherigen Stufen.

## 2. Je Stufe

### Basis-Engine

- **SW (23, persönlicher Pilot, D8 B):** SW-01, SW-02, SW-03, SW-04, SW-05, SW-07, SW-08, SW-10, SW-12, SW-13, SW-14,
  SW-15, SW-17, SW-19, SW-21, SW-22, SW-23, SW-24, SW-25, SW-26, SW-29 (inkl. Marathonfrage D12 B), SW-32, SW-33.
  SW-09 ist formell geschlossen (PE-7).
- **MED (18):** MED-01 bis MED-17 ohne MED-18, dazu MED-19; darin MED-10 «Pilot vertretbar».
- **Foundations:** keine.
- **Technisch:**
  1. von der Medizin verlangte Anpassungen (voraussichtlich Infekt-Frage, Warnzeichen-Liste, Rückkehrbedingung, Notrufnummer,
     Starthinweis) in einer eigenen Umsetzungsphase umgesetzt und erneut vorgelegt;
  2. Freigaben im Code dokumentiert (heute `clinicalSafetyCopy = "UNAPPROVED"`, Freigabelisten leer);
  3. Edge Function `peki-scientific` neu deployen: live ist **v5** (lesend geprüft am 25.12.2026, 09:07 UTC) und enthält die
     Korrekturen aus PR 87 nicht (eigener Auftrag);
  4. aktuelles Supabase-Backup bestätigt; Live-Wert von `PEKI_AUTO_APPLY_ENABLED` im Dashboard abgelesen;
  5. Ausgangswerte festgehalten, Abschalten (Modus `off`, Grant entziehen) geprüft;
  6. Modus `pilot`, Grant für genau ein Konto, Opt-in im Plan: jeweils **separate** Freigabe;
  7. ausdrückliche Pilotfreigabe durch den Product Owner.
- **Offene Sicherheitskorrekturen:** E10, E11, E12 (Klasse E), MED-07, MED-14. **Ohne sie kein Start.**

### Paket 1

- **SW:** SW-30 (Zielcheck), SW-31 (Zielzeit), SW-34 (kurze Historie).
- **MED:** keine zusätzlichen (MED-19 ist schon Basis-Voraussetzung).
- **Foundations:** `goal_capacity_check`, `goal_time_check`, `short_history`, `build_up_plan`, `deload_and_taper`.
- **Technisch:** Parameter der Foundations eintragen (z. B. `minLongRunMinutes`, `plausibilityBand`, `minObservedWeeks`,
  `taperDays`); P1-Anzeigetexte nach PE-4 gesammelt freigeben.
- **Offene Sicherheitskorrektur:** A12 – «ausreichend» durch eine ehrlichere Formulierung ersetzen (z. B. «Mindestbasis vorhanden»).

### Paket 2

- **SW:** SW-P2-01 bis SW-P2-11 (SW-P2-06 «nicht einführen», SW-P2-08 «gesperrt lassen», SW-P2-09 1-Minuten-Raster).
- **MED:** keine zusätzlichen.
- **Foundations:** `basis_rebasing`, `beginner_plan`, `long_run_progression`, `build_up_plan`.
- **Technisch:** `PACKAGE2_DRAFT.status` und `PACKAGE2_DOCUMENTED_APPROVALS` in eigener Umsetzungsphase (PE-6);
  `peki-scientific` mit diesem Stand deployt.
- **Offene Sicherheitskorrekturen:** keine bekannten.

### Paket 3

- **SW:** SW-P3-01 bis SW-P3-11 (SW-P3-10 nur für den Wochenumfang).
- **MED:** MED-P3-1 (gemeinsam mit der Sportwissenschaft). **MED-P3-2 und MED-P3-3 bleiben gesperrt.**
- **Foundations:** `weekly_volume_progression`, `long_run_progression`, `frequency_adjustment`, `progression_corridor`,
  `beginner_plan`.
- **Technisch:** `PACKAGE3_DRAFT` aufheben (PE-6); Teilfreigabe SW-P3-10 nur wirksam, solange MED-P3-2 geschlossen bleibt.
- **Offene Sicherheitskorrekturen:** keine neuen; die Sperren MED-P3-2/3 sind Teil der Voraussetzung.

### Paket 4

- **SW:** SW-P4-01 bis SW-P4-06.
- **MED:** MED-P4-1 mit festgelegten Ausschlussgründen für höhere Intensität.
- **Foundations:** `race_specific_quality`, `pace_from_reference`.
- **Technisch:** `PACKAGE4_DRAFT` aufheben (PE-6); P4-Anzeigetexte nach PE-4 freigeben.
- **Offene Sicherheitskorrekturen:** Ausschlussgründe MED-P4-1 umsetzen.

## 3. Abbruch- und Rückkehrkriterien (jede Stufe)

Abbruchkriterien aus dem Pilotkonzept (PR 74, nur gelesen, Stand `77f4aa9`). Jedes führt **sofort** zu Modus `off`:

| # | Kriterium |
|---|---|
| K1 | Ein Ausgangswert (EXP, Aktivitäten, Garmin-Importe, Links, absolvierte Einheiten, Historie) ändert sich ohne eigene Nutzeraktion |
| K2 | Empfehlung einer fordernden Einheit trotz gemeldeter Beschwerden, Warnzeichen, ärztlichem Abraten oder (nach Umsetzung) Infekt/Fieber |
| K3 | Zugriff, Grant oder Vorschau für ein anderes Konto |
| K4 | wiederholte Server- oder Laufzeitfehler oder ein Wiederholungsmuster der Datenbank (SQLSTATE-Klasse 40) |
| K5 | Planänderung ohne Bestätigung |
| K6 | Der Product Owner empfindet den Plan als unpassend, hat Schmerzen oder Überlastungszeichen |
| K7 | Eine Fachperson zieht ihre Pilot-Einschätzung zurück |

**Vorgehen beim Abbruch:** abschalten, nichts weiter ändern, lesend analysieren, berichten. Ein produktiver Rollback braucht
eine separate Freigabe. Ein bestehender Plan bleibt lesbar; es gibt kein automatisches Zurückstufen.

**Rückkehr in dieselbe Stufe** (nie direkt in eine höhere):

1. Ursache geklärt und in einer eigenen Phase behoben (bei K1, K3, K4, K5 zusätzlich unabhängiges Review);
2. betroffene Fachperson bestätigt die Einschätzung erneut (bei K2, K6, K7 zwingend);
3. bei K6 mit Schmerzen oder Warnzeichen: beschwerdefrei und, falls die Medizin es verlangt (Block 5 des medizinischen
   Dossiers), ärztlich abgeklärt;
4. ausdrückliche erneute Pilotfreigabe durch den Product Owner.

## 4. Übergang zur nächsten Stufe

Alle Punkte müssen erfüllt sein:

1. mindestens **sechs Wochen** auf der aktuellen Stufe (D3) ohne Abbruchkriterium;
2. die stufentypischen Abläufe sind mindestens einmal real aufgetreten (z. B. Paket 2: eine Basisprüfung; Paket 3: ein
   Vorschlag mit Bestätigung oder Ablehnung; Paket 4: eine Tempoprüfung);
3. wöchentliche Kurzberichte ohne offene kritische Befunde; Rückmeldung des Product Owners «Plan passend, keine Überlastung»;
4. alle SW-, MED- und Foundation-Voraussetzungen der **nächsten** Stufe dokumentiert freigegeben;
5. Fachpersonen halten «Pilot vertretbar» für die nächste Stufe aufrecht;
6. technische Voraussetzungen der nächsten Stufe umgesetzt und geprüft (inkl. Deployment als eigener Auftrag);
7. ausdrückliche Freigabe des Product Owners für genau diese nächste Stufe.

Ein Ein-Personen-Pilot liefert **keinen** Nachweis für Wirksamkeit oder Sicherheit. Er prüft, ob das System im Alltag wie
beschrieben reagiert.

## 5. Unabhängig von jeder Stufe

- `PEKI_AUTO_APPLY_ENABLED` (Automatik der alten Engine) ist ein eigener Schalter; zuletzt bestätigt `true`, live nicht
  verifiziert. Jede Änderung braucht eine separate Freigabe (CLAUDE.md §5).
- Die automatische Anpassung durch die neue Engine (`newPolicyAutoApply`) ist fest aus.
- Keine Migration ist für die Stufen bekannt; sollte eine nötig werden, braucht sie eine eigene Freigabe.
