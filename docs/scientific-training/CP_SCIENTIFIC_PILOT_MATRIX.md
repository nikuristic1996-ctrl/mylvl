# Coach Peki 2.0 – Pilot-Freigabematrix

Stand: 25.12.2026 · Code-Stand `main` `8adcae2` · [Freigaberegister](CP_SCIENTIFIC_APPROVAL_REGISTER.md) ·
[Entscheidungsvorlage](CP_SCIENTIFIC_APPROVAL_DECISIONS.md) · [Medizinisches Prüfdossier](CP_SCIENTIFIC_MEDICAL_REVIEW.md) ·
[Sportwissenschaftliches Prüfdossier](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md)

> **Keine Freigabe.** Diese Matrix zeigt, was **je Stufe** vorliegen muss. Sie gibt keine Stufe frei und **keine pauschale
> Freigabe aller Pakete**. Reihenfolge nach PO-Entscheid PE-5 (25.12.2026): **Basis-Engine → Paket 1 → Paket 2 → Paket 3 →
> Paket 4**, jede Stufe einzeln. Scientific ist heute aus; MED-P3-2 und MED-P3-3 bleiben in jeder Stufe gesperrt.

> **Nachtrag 25.12.2026:** Mindestdauer je Stufe entschieden (PE-8, §4). Die Sicherheitskorrekturen E10, E11, E12, MED-07 und
> MED-14 sind **umgesetzt, aber weder gemergt noch deployt noch fachlich beurteilt** (§6). Der Vorschlag, D8, D12 und D13 zu
> revidieren, steht in der [Entscheidungsvorlage §6](CP_SCIENTIFIC_APPROVAL_DECISIONS.md); bis zur Bestätigung gelten die Entscheide unverändert.

## 1. Übersicht

| | Basis-Engine | Paket 1 | Paket 2 | Paket 3 | Paket 4 |
|---|---|---|---|---|---|
| Inhalt | Plan aus Basis, Check-in, Sicherheit, Taper, flacher Umfang | Zielcheck, Zielzeit, Aufbauplan (Anzeige) | Basisprüfung, Anfängerschritte | Progression Umfang, langer Lauf, Häufigkeit | Tempo aus Leistung, wettkampfspezifische Einheiten |
| SW-Freigaben | 23 SW-(P) | + SW-30, SW-31, SW-34 | + SW-P2-01 … -05, -07, -10; **gesperrt:** -06, -08, -11; -09 separat | + SW-P3-01 … SW-P3-11 | + SW-P4-01 … SW-P4-06 |
| MED-Freigaben | 18 Basis-MED (inkl. MED-10, MED-19) | – (MED-19 schon in Basis) | – | MED-P3-1 nur für die Variante + 5 min/Woche | + MED-P4-1 |
| Foundations | keine | `goal_capacity_check`, `goal_time_check`, `short_history`, `build_up_plan`, `deload_and_taper` | `basis_rebasing`, `beginner_plan`, `long_run_progression`, `build_up_plan` | `weekly_volume_progression`, `long_run_progression`, `frequency_adjustment`, `progression_corridor`, `beginner_plan` | `race_specific_quality`, `pace_from_reference` |
| Entwurfsstatus | – | – | `PACKAGE2_DRAFT` aufheben (eigene Phase, PE-6) | `PACKAGE3_DRAFT` aufheben | `PACKAGE4_DRAFT` aufheben |
| Offene Sicherheitskorrekturen | E10, E11, E12, MED-07, MED-14: umgesetzt im Draft-PR (§6), Migration angewendet, Merge und Deployment offen | Wort «ausreichend» (A12) | keine bekannten | MED-P3-2/3 bleiben **gesperrt** | Ausschlussgründe MED-P4-1 |
| Anzeigetexte (PE-4) | Sicherheitstexte (MED-07) | P1-Texte gesammelt freigeben | – | – | P4-Texte gesammelt freigeben |

Foundations werden nie direkt freigegeben: Sie brauchen die verlangten SW/MED-Freigaben, eingetragene Parameter und eine
eigene Aktivierung im Code (Register §7). Jede Stufe enthält alle Anforderungen der vorherigen Stufen.

**Beurteilt ist nicht freigegeben.** Eine Freigabe-ID kommt nur dann in die Freigabeliste im Code, wenn die Fachperson die
Regel **öffnen** will. Lautet das Urteil «gesperrt lassen» oder «nicht einführen», ist die Voraussetzung mit diesem Urteil
erfüllt, und die ID bleibt **ausserhalb** der Liste. Sonst würde der Code die Variante öffnen.

| ID | Was ein Eintrag in die Freigabeliste bewirkt | Für die Stufe nötig? |
|---|---|---|
| SW-P2-06 | nichts; schneller Wiederaufbau ist nicht implementiert | nein |
| SW-P2-08 | öffnet die Ausnahme × 1,15 | nein, bleibt gesperrt |
| SW-P2-09 | öffnet das 1-Minuten-Raster in Paket 2 | nein, eigener Entscheid |
| SW-P2-11 | erlaubt Anfängern einen Anteil des langen Laufs über 45 % | nein, bleibt gesperrt |
| MED-P3-1 | mit SW-P3-10: Wochenobergrenze max(× 1,05; + 5 min) | nein; ohne sie gilt × 1,05 |
| MED-P3-2 | mit SW-P3-10: langer Lauf ohne Distanzdeckel | nein, bleibt gesperrt |
| MED-P3-3 | mit SW-P3-11: Toleranz gegen Budget- und Sprungsignal | nein, bleibt gesperrt |

SW-P2-08, SW-P2-09 und SW-P2-11 wertet der Code zurzeit nur im Testmodus aus, also auch mit Eintrag nicht im Pilot.

## 2. Je Stufe

### Basis-Engine

- **SW (23, persönlicher Pilot, D8 B):** SW-01, SW-02, SW-03, SW-04, SW-05, SW-07, SW-08, SW-10, SW-12, SW-13, SW-14,
  SW-15, SW-17, SW-19, SW-21, SW-22, SW-23, SW-24, SW-25, SW-26, SW-29 (inkl. Marathonfrage D12 B), SW-32, SW-33.
  SW-09 ist formell geschlossen (PE-7).
- **MED (18):** MED-01 bis MED-17 ohne MED-18, dazu MED-19; darin MED-10 «Pilot vertretbar».
- **Foundations:** keine.
- **Technisch:**
  1. Sicherheitskorrekturen (Infekt-Frage, Warnzeichen-Liste, Rückkehrbedingung, Notrufnummer, Starthinweis): umgesetzt (§6);
     die Migration `peki_health_events` ist angewendet; offen sind Merge (Frontend) → Edge Functions (`CP_HEALTH_ROLLOUT.md`);
  2. Freigaben im Code dokumentiert (heute `clinicalSafetyCopy = "UNAPPROVED"`, Freigabelisten leer);
  3. Edge Function `peki-scientific` neu deployen: live ist **v5** (lesend geprüft am 25.12.2026, 09:07 UTC) und enthält die
     Korrekturen aus PR 87 nicht (eigener Auftrag);
  4. aktuelles Supabase-Backup bestätigt; Live-Wert von `PEKI_AUTO_APPLY_ENABLED` im Dashboard abgelesen;
  5. Ausgangswerte festgehalten, Abschalten (Modus `off`, Grant entziehen) geprüft;
  6. Modus `pilot`, Grant für genau ein Konto, Opt-in im Plan: jeweils **separate** Freigabe;
  7. ausdrückliche Pilotfreigabe durch den Product Owner.
- **Sicherheitskorrekturen:** E10, E11, E12 (Klasse E), MED-07, MED-14 sind umgesetzt (§6). **Ohne ihre produktive Bereitstellung kein Start.**

### Paket 1

- **SW:** SW-30 (Zielcheck), SW-31 (Zielzeit), SW-34 (kurze Historie).
- **MED:** keine zusätzlichen (MED-19 ist schon Basis-Voraussetzung).
- **Foundations:** `goal_capacity_check`, `goal_time_check`, `short_history`, `build_up_plan`, `deload_and_taper`.
- **Technisch:** Parameter der Foundations eintragen (z. B. `minLongRunMinutes`, `plausibilityBand`, `minObservedWeeks`,
  `taperDays`); P1-Anzeigetexte nach PE-4 gesammelt freigeben.
- **Offene Sicherheitskorrektur:** A12 – «ausreichend» durch eine ehrlichere Formulierung ersetzen (z. B. «Mindestbasis vorhanden»).

### Paket 2

- **SW, technisch verlangt:** SW-P2-01 bis SW-P2-05 (Basisprüfung), SW-P2-07 (Anfängerschritte), SW-P2-10 (Aufbauplan).
- **SW, nur zu beurteilen, keine Freigabe nötig:** SW-P2-06 («nicht einführen»), SW-P2-08 und SW-P2-11 («gesperrt lassen»),
  SW-P2-09 (1-Minuten-Raster, eigener Entscheid).
- **MED:** keine zusätzlichen.
- **Foundations:** `basis_rebasing`, `beginner_plan`, `build_up_plan` (vom Code geprüft); `long_run_progression` nur laut Register.
- **Technisch:** `PACKAGE2_DRAFT.status` und `PACKAGE2_DOCUMENTED_APPROVALS` in eigener Umsetzungsphase (PE-6);
  `peki-scientific` mit diesem Stand deployt.
- **Offene Sicherheitskorrekturen:** keine bekannten.

### Paket 3

- **SW, technisch verlangt:** SW-P3-02 bis SW-P3-09; SW-P3-01 zusätzlich für die Startdosis auf Stufe I.
- **SW, nur für Varianten:** SW-P3-10 (Mindestschritt 5 min), SW-P3-11 (Toleranz). Ohne sie gelten die strengeren Regeln.
- **MED:** MED-P3-1 nur für die Variante + 5 min/Woche (gemeinsam mit der Sportwissenschaft). **MED-P3-2 und MED-P3-3
  bleiben gesperrt** und sind keine Voraussetzung.
- **Foundations:** `weekly_volume_progression`, `long_run_progression`, `frequency_adjustment`, `progression_corridor`,
  `beginner_plan` – laut Register. Der Code von Paket 3 prüft sie **nicht**, er prüft nur die SW-P3-Freigaben; sie sind
  deshalb von Hand sicherzustellen.
- **Technisch:** `PACKAGE3_DRAFT` aufheben (PE-6). SW-P3-10 wirkt im Code auf Wochenumfang **und** langen Lauf; solange
  MED-P3-2 gesperrt ist, bleibt der lange Lauf durch den Deckel von 10 % begrenzt.
- **Offene Sicherheitskorrekturen:** keine neuen; die Sperren MED-P3-2/3 sind Teil der Voraussetzung.

### Paket 4

- **SW:** SW-P4-01 bis SW-P4-06.
- **MED:** MED-P4-1 mit festgelegten Ausschlussgründen für höhere Intensität; der Code verlangt sie nur für schnelleres Tempo
  und wettkampfspezifische Einheiten.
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

1. Mindestdauer der aktuellen Stufe ohne Abbruchkriterium erreicht (Tabelle unten);
2. die stufentypischen Abläufe sind mindestens einmal real aufgetreten (z. B. Paket 2: eine Basisprüfung; Paket 3: ein
   Vorschlag mit Bestätigung oder Ablehnung; Paket 4: eine Tempoprüfung);
3. wöchentliche Kurzberichte ohne offene kritische Befunde; Rückmeldung des Product Owners «Plan passend, keine Überlastung»;
4. alle SW-, MED- und Foundation-Voraussetzungen der **nächsten** Stufe dokumentiert freigegeben;
5. Fachpersonen halten «Pilot vertretbar» für die nächste Stufe aufrecht;
6. technische Voraussetzungen der nächsten Stufe umgesetzt und geprüft (inkl. Deployment als eigener Auftrag);
7. ausdrückliche Freigabe des Product Owners für genau diese nächste Stufe.

**Mindestdauer je Stufe – Entscheid des Product Owners PE-8 (25.12.2026):**

| Stufe | Mindestdauer |
|---|---|
| Basis-Engine | 14 Tage |
| Paket 1 | 7 Tage |
| Paket 2 | 28 Tage |
| Paket 3 | 14 Tage |
| Paket 4 | 21 Tage |
| **Gesamt** | **mindestens 84 Tage** |

Die Dauer ist eine **Produktentscheidung**, keine wissenschaftlich belegte Frist. Sie ersetzt den früheren Vorschlag von sechs
Wochen je Stufe und die sechs Wochen aus D3. Sie ist eine Untergrenze: Die Abbruch- und Rückkehrkriterien (§3) und die übrigen
Punkte dieser Liste gelten unverändert. Tage in einer Trainingspause nach Warnzeichen, Krankheit oder Schmerzen sind keine
Bestätigung, dass die Stufe funktioniert; ist ein stufentypischer Ablauf (Punkt 2) deshalb nicht aufgetreten, dauert die Stufe länger.

Ein Ein-Personen-Pilot liefert **keinen** Nachweis für Wirksamkeit oder Sicherheit. Er prüft, ob das System im Alltag wie
beschrieben reagiert.

## 5. Unabhängig von jeder Stufe

- `PEKI_AUTO_APPLY_ENABLED` (Automatik der alten Engine) ist ein eigener Schalter; am 28.12.2026 `true` (vom
  Product Owner im Dashboard abgelesen). Jede Änderung braucht eine separate Freigabe (CLAUDE.md §5).
- Die automatische Anpassung durch die neue Engine (`newPolicyAutoApply`) ist fest aus.
- Die Migration `supabase/migrations/20261228161929_peki_health_events.sql` (dauerhafter medizinischer Stopp) ist seit dem 28.12.2026
  produktiv angewendet und nachkontrolliert. Weitere Schritte und Verhalten bei Fehlern: `CP_HEALTH_ROLLOUT.md`.

## 6. Umgesetzte Sicherheitskorrekturen (25./26.12.2026)

Umgesetzt im Draft, nicht gemergt, nicht deployt. **Keine** medizinische Freigabe: Fragen, Texte und Reaktionen sind
Produktentscheide auf Basis von E10 bis E12 (alle Klasse E) und wurden von keiner Fachperson beurteilt.

| Punkt | Vorher | Nachher |
|---|---|---|
| E10 Warnzeichen | «Brustschmerz, Atemnot, Schwindel oder Ohnmacht» | ergänzt: Druck im Brustkorb, unverhältnismässige Atemnot, Beinahe-Ohnmacht, Herzrasen, Herzstolpern; Abgrenzung zur normalen Anstrengung |
| E11 Infekt/Fieber | nicht gefragt | eine Frage. Fieber oder deutliches Krankheitsgefühl → Trainingspause; leicht erkältet → nur locker, keine Steigerung |
| E12 Stopp | galt nur für die eine Anfrage; nächster Check-in ohne Häkchen oder Neuladen hob ihn auf | in der Datenbank gespeichert; endet **nur** durch die ausdrückliche Angabe, dass die Abklärung stattgefunden hat und man wieder laufen darf |
| Vorschau und Bestätigung | Vorschau von vor einem Stopp war bestätigbar | Datenbank verweigert Speichern und Bestätigen unter einem Stopp und jede Vorschau, die älter ist als eine Meldung oder Angabe |
| Meldung eines Warnzeichens | nur mit einer Vorschau übermittelt | sofort beim Ankreuzen, ohne Wartezeit und ohne Rücknahme durch Abwählen; bis zur Bestätigung des Servers gesperrt auf diesem Gerät |
| Alte Engine 1.x | Automatik, Rückgängig und Planerstellung kannten keinen Stopp | bei jedem offenen Eintrag verweigert die Datenbank neue oder geänderte Trainings auf allen Speicherwegen; ohne Eintrag unverändert |
| Startseite | bot die nächste Einheit trotz Stopp an | «Training pausiert», kein Startknopf |
| Schmerzen | Pause nur beim aktuellen Check-in | auch wenn die Rückmeldung zum letzten Lauf «beeinträchtigt» lautet; Pause bis zur Angabe, dass es vorbei ist |
| Rückkehr | fordernde Einheiten sofort wieder möglich | nur locker, bis zwei Läufe mit guter Rückmeldung eingetragen sind (bestehender Wert `progressAfterToleratedOccurrences`, keine neue Frist) |
| Notruf | keine Nummer | 144 (Schweiz) und 112 (Europa) |
| Starthinweis | keiner | kurzer Hinweis vor dem ersten Plan und vor dem Beitritt zum Pilot |

**Normale Unterbrechung:** erzeugt keinen Eintrag und folgt unverändert der bestehenden Rückkehrregel (Stufe R ab 14 Tagen).

**Datensparsamkeit:** Gespeichert werden nur Art (Warnzeichen, ärztliches Abraten, Krankheit, Schmerzen), Zeitpunkte und eine
Zufallskennung der Meldung, keine Symptome, keine Diagnose, kein Freitext. Schreiben darf nur die Edge Function, lesen nur die Person selbst.

**Grenzen (bewusst):**

- Die App prüft die Angabe zur ärztlichen Abklärung nicht. Sie dokumentiert sie nur.
- Regeln, Schalter und Einstellungen der alten Automatik sind unverändert; sie ruht nur, solange ein Eintrag offen ist. Die
  Phase «zuerst nur locker» nach einem Stopp wirkt bei alten Plänen in der Anzeige, nicht in deren Automatik.
- Ein versehentlich gesetztes Warnzeichen lässt sich nicht zurücknehmen. Es braucht die ausdrückliche Angabe.
- Ohne Verbindung gilt ein Stopp nur auf dem Gerät, auf dem er angekreuzt wurde (`CP_HEALTH_ROLLOUT.md`).
- Wer nach einer Pause ohne Rückmeldungen läuft, bleibt bei lockeren Läufen, bis zwei Rückmeldungen vorliegen.

**Kein Sicherheitsfehler, sondern spätere Verbesserung:** das Wort «ausreichend» in Paket 1 (A12), Ausschlussgründe für
MED-P4-1 (vor Paket 4 nötig), eigene Hinweise für den Wettkampftag (MED-17).

## 7. Persönlicher Vorschauzugang, nur ansehen (29.12.2026)

Ziel: Der Product Owner sieht einen Scientific-Grundplan aus den eigenen Laufdaten mit allen Wochen und Einheiten. Der Legacy-Plan bleibt unverändert.
**Das ist kein Trainingspilot.** Dafür gelten §2 bis §4 weiterhin vollständig.

**So ist die Sperre gebaut**

- Berechtigt ist nur ein Konto mit der Markierung `peki_scientific_preview_only: true` in den `app_metadata` von Supabase Auth. Nutzende können
  `app_metadata` nicht ändern ([Supabase-Doku](https://supabase.com/docs/guides/auth/managing-user-data)).
- Die Edge Function liest die Markierung bei **jeder** Anfrage neu vom Auth-Server, nie aus dem Token.
- Der globale Modus bleibt `off`; das Konto bekommt **keinen** Grant. Die Datenbank lehnt damit Vorschauablage, Bestätigung und Beitritt selbst ab.
- Der Testplan wird berechnet, geprüft, angezeigt und vergessen: kein Vorschauticket, also nichts zu bestätigen. `confirm`, alle anderen
  Vorschauarten und `package2` enden mit `403 preview_only`, auch mit einem früher gültigen Ticket und auch bei einem vollen Pilot-Grant.
- Die App zeigt keinen Bestätigungsbutton. Eine gespeicherte Gesundheitssperre blockiert auch diesen Testplan.
- Keine Migration nötig: Eine eigene Spalte wäre ein zusätzlicher Produktionsschritt ohne mehr Schutz.

**Ablauf**

| Schritt | Wer oder was | Freigabe |
|---|---|---|
| 1. `VITE_PEKI_SCIENTIFIC_PILOT=1` in Vercel (Production) setzen, **vor** dem Merge | damit genügt ein Build; der Schalter lässt die App nur beim Server nachfragen | Konfiguration |
| 2. PR mergen; Vercel deployt das Frontend | Squash-Merge nach `main` | Merge und Deployment |
| 3. `peki-scientific` vom gleichen Commit deployen | App und Server brauchen dieselbe Engine; live ist noch 2.0.2 | Edge-Function-Deployment |
| 4. Lesend prüfen: Modus `off`, 0 Grants, 0 Markierungen | Ausgangslage | keine |
| 5. Markierung für genau ein Konto setzen (SQL unten) | öffnet nur das Ansehen | **ausdrücklich** |
| 6. App neu laden: CP → Plan → «Testplan (nur ansehen)» → «Testplan ansehen» | Product Owner | – |
| 7. Markierung entfernen (SQL unten) | nächste Anfrage wird abgelehnt, die Karte verschwindet | zusammen mit 5 erteilen |

Zwischen 2 und 3 meldet der alte Server eine andere Engine; die App bleibt dann beim Legacy-Plan.

Zugang öffnen (muss genau eine Zeile melden):

```sql
update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"peki_scientific_preview_only": true}'::jsonb where id = '<Konto-UUID>' returning id;
```

Zugang entziehen, mit derselben Konto-UUID wie beim Öffnen. Entfernt wird nur dieser eine Schlüssel, andere Metadaten und Konten bleiben unberührt.
Ist nicht genau eine Zeile betroffen, bricht der Befehl ab und ändert nichts:

```sql
do $$
declare betroffen integer;
begin
  update auth.users set raw_app_meta_data = raw_app_meta_data - 'peki_scientific_preview_only'
   where id = '<Konto-UUID>' and raw_app_meta_data ? 'peki_scientific_preview_only';
  get diagnostics betroffen = row_count;
  if betroffen <> 1 then raise exception 'Entzug abgebrochen: % statt 1 Konto betroffen', betroffen; end if;
end $$;
```

**Grenzen**

- Zu sehen ist der **Grundplan** der Engine 2.1.0 für das Ziel des gespeicherten Plans. Pakete 2 bis 4 und Stufe 3 bleiben gesperrt.
  Eine [hypothetische Simulation](CP_SCIENTIFIC_PREVIEW_SIMULATION.md) der vollständigen Engine ist vorbereitet (Draft-PR); sie öffnet keine Freigabe.
- Nach dem Testplan zu trainieren braucht die Freigaben aus §2 (Basis-Engine).
- Ein bereits angezeigter Testplan bleibt nach dem Entzug auf dem offenen Bildschirm, bis die Seite neu geladen wird. Speichern lässt er sich nicht.
- Stand Produktion am 29.12.2026, nur gelesen: Modus `off`, 0 Grants, 0 Opt-ins, 0 Vorschauen, 0 Markierungen, `peki-scientific` v8, Schalter in Vercel nicht gesetzt.
