# Stufe A: persönlicher Entwicklungsplan

**Status (01.01.2027): technisch vorbereitet, vollständig gesperrt.** Keine Freigabe ist erteilt, die Migration ist nicht angewendet, kein Konto ist
freigeschaltet. Die Trainingsberechnung ([Stufe 4](CP_SCIENTIFIC_DEVELOPMENT_STAGE4.md)) ist unverändert. Dieses Dokument ist keine Fachfreigabe.

## 1. Drei getrennte Stufen

| Stufe | Inhalt | Sperre im Code |
|---|---|---|
| **A** | Plan berechnen, ansehen, bestätigen, nutzen, neu berechnen, zurückkehren | `personalPlanOpen` (Freigaben, §2) **und** persönliche Freischaltung des Kontos in der Datenbank |
| **B** | Wochenentwicklung, Wiedereinstieg, Mehrleistung | `developmentOpen`: alle acht Stufe-4-Freigaben, zusätzlich alles, was A verlangt |
| **C** | automatische Erkennung der Garmin-Abschnitte | nicht Teil dieser Änderung (Draft-PR 102); `stages.sections` meldet immer «zu» |

A öffnet nichts von B. Der Status der Regeln ist `draft`: Ausserhalb der synthetischen Tests bleibt auch mit vollständiger Freigabeliste alles zu.
Eine spätere Öffnung ist eine eigene, geprüfte Codeänderung.

## 2. Nötige Freigaben für Stufe A

| Freigaben | Anzahl | Stand | Unterlage |
|---|---|---|---|
| SW-S4-1 bis SW-S4-5 (Umfang, langer Lauf, Qualität, Kategorie, Leistungsschätzung) | 5 | offen | [Stufe 4 §2](CP_SCIENTIFIC_DEVELOPMENT_STAGE4.md) |
| Basis sportwissenschaftlich, SW-(P) | 23 | offen | [Prüfunterlage Sport](CP_SCIENTIFIC_SPORT_SCIENCE_REVIEW.md) |
| Basis medizinisch, inkl. MED-10 und MED-19 | 18 | offen | [Prüfunterlage Medizin](CP_SCIENTIFIC_MEDICAL_REVIEW.md) |
| `SAFETY-COPY`: Sicherheitstexte (MED-07) | 1 | offen | [Pilotmatrix §1](CP_SCIENTIFIC_PILOT_MATRIX.md) |
| `PE-5/PE-8`: Einordnung von Stufe A in Pilotreihenfolge und Fristen | 1 | offen | §6 |

Alle Bedingungen einzeln, mit Evidenz und offener Frage: [Offene Freigaben](CP_SCIENTIFIC_RELEASE_REQUIREMENTS.md). Die genauen Kennungen stehen in `STAGE_A_APPROVALS` und `STAGE_A_BASE_CONDITIONS` (`development.ts`). **MED-S4-2** kommt dazu, sobald eine Pause von
mindestens 14 Tagen vorliegt, die noch andauert oder vor weniger als 28 Tagen endete. Dasselbe gilt nach bestätigten Beschwerden, Krankheit oder Stopp, wenn seit der Woche davor keine Woche
wie geplant gelaufen wurde, und nach drei Wochen fast ohne Laufen. Ohne sie wird dann kein Plan berechnet.

## 3. Verhalten

- **Wechsel:** Vorschau → Bestätigung. Neue Plan-ID, erste Einheit frühestens am Tag nach der Berechnung, der bisherige Plan liegt unverändert im Archiv.
  Verknüpfte Läufe bleiben beim alten Plan und werden nie ein zweites Mal zugeordnet. Änderte sich inzwischen Plan oder Laufbasis, wird nichts gespeichert.
- **Planaktualisierung gesperrt:** Der alte Weg mischt vergangene alte mit neuen Wochen in einem Plan. Er antwortet `PLAN_SWITCH_ONLY`.
- **Planprüfung:** Der Plan steigt auf der Annahme, dass die Wochen davor gelaufen wurden. Ohne Stufe B passt ihn nichts an. Darum sperrt die App die
  nächsten Einheiten, wenn der bestehende Wochenrückblick nicht «weiter» sagt, wenn der lange Lauf fehlte, die letzte Woche unter der bestehenden
  Mindestquote (`D.review.counts`) blieb oder eine Pause vorliegt. Neue Grenzwerte gibt es nicht. Die Prüfung ändert nichts; nur eine bestätigte Neuberechnung
  hebt die Sperre auf, oder ein nachgetragener Lauf.
- **Rückkehr:** Nur noch offene Einheiten des bisherigen Plans kommen als eigener Plan zurück, unverändert. Der persönliche Plan geht mit allen Läufen
  ins Archiv. Das geht auch bei abgeschaltetem Pilot, aber nicht bei einer offenen Gesundheitsmeldung.
  **Die Datenbank berechnet die erlaubte Rückkehr selbst** aus dem gespeicherten Archiv (`peki_guard_plan_return`) und lehnt jede Abweichung mit
  `return_mismatch` ab, auf jedem Schreibweg. Solange eine Rückkehr möglich ist, folgt auf einen Scientific-Plan kein anderer Plan der bisherigen
  Trainingslogik. Ein neuer Plan ist danach wie gewohnt möglich, ebenso direkt, wenn es nichts zurückzuholen gibt (Wettkampf vorbei, nichts offen).
  Nach der Rückkehr gelten wieder die Regeln jedes Plans der bisherigen Trainingslogik: Die App der Person selbst berechnet und speichert ihn.
- **Datenlage:** Vor der Bestätigung stehen aufgezeichnete Werte neben den eigenen Angaben, dazu als «Andere» erfasste Aktivitäten mit Distanz. Nichts wird
  umklassifiziert. Ohne einen einzigen vertrauenswürdigen Lauf wird kein Plan berechnet, unabhängig von MED-S4-2 und von den Angaben im Profil.

## 4. Technische Nachweise

| Behauptung | Nachweis |
|---|---|
| jede einzelne fehlende Freigabe sperrt; A ohne B; andere Konten; Wechsel, Prüfung, Pause, Rückkehr | `tests/pekiPersonalPlan.test.mjs` |
| dieselben Abläufe über echtes PostgreSQL und die echte Datenzugriffsschicht; gleichzeitige Bestätigung; direkter Zugriff | `tests/fixtures/peki-personal-plan-db.mjs` |
| bestehende Datenbankzusagen gelten auch mit der Migration | CI-Schritt «Test the prepared stage A migration» |
| Trainingsberechnung identisch mit `main` | [Vergleich mit synthetischen Eingaben](repro-stage-a/README.md) |
| Oberfläche | `tests/e2e/peki-personal-plan.e2e.mjs` |

Alle Daten sind synthetisch. Die Nachweise zeigen, dass die Software tut, was beschrieben ist, nicht dass das Training wirksam oder sicher ist.

## 5. Fragen an die Fachpersonen

**Sportwissenschaft**

1. SW-S4-1/2: Ist die geplante Steigerung vertretbar, wenn zwischen den Wochen **keine** automatische Anpassung stattfindet, sondern nur die Sperre aus §3?
2. Genügen die Kriterien des Wochenrückblicks als Auslöser dieser Sperre? Er wertet einzelne ausgefallene Einheiten als neutral.
3. SW-S4-3: Sind höchstens 14,5 % der Woche und 30 min Qualität auch ohne Verträglichkeitsprüfung zwischen den Wochen angemessen?
4. SW-S4-4/5: Dürfen Kategorie und Tempo aus Angaben und älteren Leistungen kommen, wenn die aktuellen Läufe wenig zeigen?
5. Darf nach einer unvollständigen Woche sofort neu berechnet werden, oder braucht es vorher eine ruhige Woche?
6. Zeitgrenze langer Lauf (180 min): Bleibt sie auch für einen Marathon in langsamem Tempo?

**Medizin**

1. Reicht für Stufe A die bestehende Gesundheitssperre mit freiwilligem Check-in, wenn kein Wochenrückblick stattfindet?
2. MED-S4-2: Ab wann und wie darf nach 14 oder mehr Tagen Pause oder nach Beschwerden wieder ein Plan berechnet werden? ([Einzelfragen §7](CP_SCIENTIFIC_RELEASE_REQUIREMENTS.md))
3. Ist die Rückkehr zu einem alten Plan nach einer Pause vertretbar? Er kennt das Training seit dem Wechsel nicht; die App weist darauf hin.
4. Genügen die Sicherheitstexte (MED-07) für einen Plan mit steigender Belastung?

## 6. Pilotbedingungen und offene Entscheide

Es gilt unverändert: Reihenfolge Basis → P1 → P2 → P3 → P4 (PE-5), Mindestdauer 14 + 7 + 28 + 14 + 21 = 84 Tage (PE-8), Abbruchkriterien der
[Pilotmatrix §3](CP_SCIENTIFIC_PILOT_MATRIX.md). Stufe A kommt darin nicht vor.

| Entscheid | Wer |
|---|---|
| Wo steht Stufe A in der Pilotreihenfolge, und welche Mindestdauer gilt? Bis dahin fehlt `PE-5/PE-8`. | Product Owner und CP - Lead, nach dem Urteil der Fachpersonen |
| Persönliche Ausnahme von einzelnen Basisfreigaben (D8-R): **nicht** umgesetzt | Product Owner und CP - Lead |
| Zeitgrenze von 180 min | Fachpersonen |

## 7. Migration und PR 101

`supabase/migrations/20270102100000_peki_personal_plan.sql` ist vorbereitet, nicht angewendet; die Version ist vorläufig. Sie liegt
nach der letzten produktiven Migration `20270101162622`, die nicht erneut ausgeführt wird. Die Produktion vergibt die Version beim Anwenden selbst; danach
werden Datei und Manifest wie bei #114 umbenannt.

- Sie prüft den Fingerabdruck jeder Funktion, die sie ersetzt. Weicht eine ab, bricht sie ohne Änderung ab. Eine Wiederholung ändert nichts.
- PR 101 ersetzt andere Funktionen (Dokumentprüfung und Vergleich); diese Migration ruft die Dokumentprüfung nur auf. **Beide Reihenfolgen sind geprüft und ergeben
  denselben Endstand. Keine ist zwingend.** Ändert PR 101 später eine der hier ersetzten Funktionen, muss die Prüfung wiederholt werden.
- **Vorgesehen ist PR 106 vor PR 101.** Der Test in `tests/fixtures/peki-personal-plan-db.mjs` gehört dauerhaft zu PR 106. Er findet die Migration über den Eintrag `peki_quality_feedback` in
  `supabase/production-migrations.json`, unabhängig vom Dateinamen. Ohne PR 101 meldet er, dass der Fall nicht dazugehört. Sobald ein Eintrag oder eine Datei von PR 101 da ist, ist die Migration Pflicht:
  Fehlt der Eintrag oder die Datei, schlägt der Test fehl.
- PR 101 übernimmt danach `main` und löst dabei drei erwartete Textkonflikte. Die Auflösung gehört dauerhaft zu PR 101:

  | Datei | Auflösung |
  |---|---|
  | `.github/workflows/peki-checks.yml` | Beides bleibt. `create database peki_stage_a` steht **vor** der Migration aus PR 101, sonst enthält die Vorlage sie schon; der Test erkennt das und schlägt fehl. |
  | `supabase/production-migrations.json` | Beide Einträge unter `pending`, geordnet nach Version: `20270102100000_peki_personal_plan`, dann `20270102110000_peki_quality_feedback`. |
  | `tests/productionMigrationMapping.test.mjs` | Der Test der Migration aus PR 101 bleibt; erwartet werden genau diese zwei vorbereiteten Einträge. |
- **Zwingend:** Migration vor der Edge Function, Edge Function vor der App. Ältere Stände bleiben dazwischen sicher gesperrt.

## 8. Weg bis zur persönlichen Nutzung

Jeder Schritt braucht eine eigene Freigabe. Keiner ist Teil dieser Änderung.

1. Fachurteile zu §2 und §5 dokumentieren, Entscheid zu §6 treffen.
2. Freigaben und Status im Code eintragen (eigener PR mit Review).
3. PR mergen, Datensicherung, Migration anwenden und nachkontrollieren, Edge Function, dann App.
4. Eigene Daten prüfen: Garmin synchronisieren, als «Andere» erfasste Läufe klären, Profil aktualisieren.
5. Konto freischalten (unten).
6. Vorschau ansehen, bestätigen, wöchentlich prüfen.

### Freischaltung je Konto

Vorher müssen alle Freigaben aus §2 im Code stehen; sonst bleibt auch ein freigeschaltetes Konto gesperrt. Jede Ausführung ist eine eigene, ausdrücklich freizugebende Datenänderung, nur mit `service_role`.

| Schritt | Aufruf | Wirkung |
|---|---|---|
| einmalig | `select public.peki_scientific_set_mode('pilot', '<wer>');` | öffnet den Pilot allgemein; Konten ohne Grant merken nichts |
| **Freischaltung 1**: Pilot | `select public.peki_scientific_set_grant('<Konto-UUID>', true, '<wer>');` | Die Person sieht die Einladung und tritt in der App **selbst** bei. Niemand sonst kann beitreten lassen |
| **Freischaltung 2**: persönlicher Plan | `select public.peki_scientific_set_personal_plan('<Konto-UUID>', true, '<wer>');` | Ohne sie entsteht nur ein Grundplan. Setzt Freischaltung 1 voraus (`not_granted`) |
| bei Bedarf | Vorschaumarkierung entfernen ([Pilotmatrix §7](CP_SCIENTIFIC_PILOT_MATRIX.md)) | Mit Markierung bleibt das Konto «nur ansehen», auch mit beiden Freischaltungen |

Kontrolle: `select public.peki_scientific_access_of('<Konto-UUID>');`. Entzug: dieselben Aufrufe mit `false`. Entzug von 1 beendet auch den Beitritt; eine neue Freischaltung braucht ihn erneut.

**Neue Personen:** Mit genügend Läufen erstellt der normale Planassistent direkt den persönlichen Plan. Ohne einen einzigen gültigen Lauf erklärt die App, dass Läufe fehlen und wie man sie erfasst; es wird nichts gespeichert.

**Abschalten:** Modus `off` sperrt neue Pläne sofort, die Rückkehr bleibt möglich. Die persönliche Freischaltung lässt sich einzeln entziehen.
