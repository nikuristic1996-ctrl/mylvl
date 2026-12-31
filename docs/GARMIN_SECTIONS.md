# Garmin-Dateien lesen und Qualitätsabschnitte erkennen

Stand: vorbereitet und getestet, **nicht deployt, nicht aktiviert**. Es wurde keine Anfrage an Garmin gestellt und
nichts in der Produktion verändert. Alle Testdateien sind synthetisch.

## Was es tut

`FIT-Datei (oder ZIP) → lesen → Einlaufen / schnelle Abschnitte / Erholungen / Auslaufen → kleines Dokument → Coach Peki`

| Baustein | Datei |
|---|---|
| Lesen mit festen Grenzen, ZIP | `supabase/functions/_shared/fitFile.ts` |
| Nötige Werte einer Aufzeichnung | `shared/domain/activitySections/recording.ts` |
| Erkennung und Zuverlässigkeit | `shared/domain/activitySections/detect.ts` |
| Speicherform, Übergabe an Coach Peki, Vergleich mit dem Plan | `shared/domain/activitySections/handover.ts` |
| Server-Funktion (vorbereitet) | `supabase/functions/garmin-sections/` |
| Tabelle (Vorschlag, nicht angewendet) | `supabase/proposals/garmin_activity_sections.sql` |
| Tests, 20 Szenarien | `tests/garminSections.test.mjs`; Tabelle: `node --experimental-strip-types tests/tools/fit-scenarios.mjs` |

## Garmin-Daten: möglich und tatsächlich verfügbar

| Daten | Im FIT-Format dokumentiert | Heute in MYLVL |
|---|---|---|
| Distanz, Dauer, Durchschnittspuls, Startzeit je Lauf | ja | **ja**, über die Aktivitätssuche |
| Runden mit Dauer, Distanz, Puls, Auslöser (Taste, Zeit, Distanz) | ja (`lap`) | nein |
| Schritte einer strukturierten Einheit, Belastung/Erholung | ja (`workout_step`, `lap.intensity`, `wkt_step_index`) | nein |
| Tempo im Verlauf, Pausen, Unterbrechungen | ja (`record`, `event`) | nein |

- Garmins eigener Client für die persönliche Schnittstelle
  (<https://github.com/garmin/connect-personal-api-python>) nennt `GET /download-service/files/activity/{id}`
  (ZIP mit der Originaldatei) und `GET /activity-service/activity/{id}/workouts`. **Mit dem MYLVL-Zugang nicht erprobt.** Das wäre
  eine neue Nutzung des Zugangs und braucht eine eigene Freigabe.
- Ohne neuen Zugriff möglich: Die Person exportiert die Originaldatei in Garmin Connect und lädt sie selbst hoch
  (`?action=file`). Dafür fehlen noch Deployment und ein Knopf in der App.

## Wie erkannt wird

| Weg | Voraussetzung | Zuverlässigkeit |
|---|---|---|
| `workout` | Schritte einer strukturierten Einheit | hoch; mittel bei zusätzlichen Tasten-Wiederholungen, lockeren Teilen mit Belastungsschritt oder fehlender Distanz |
| `lap_key` | Rundentaste, zwei klar getrennte Tempogruppen (≥ 12 %), beginnt locker, abwechselnd | mittel |
| `speed` | keine Markierung, nur lange Blöcke ab 5 min | niedrig = **Verdacht**, zählt nie als Nachweis |

Vorsicht im Zweifel:

- Automatische Runden gelten nie als Intervalle. Kurze Tempowechsel ohne Markierung ergeben „unklar“, keine geschätzte Zahl.
- Niedrig stufen ein: beschädigte Datei, Unterbrechung in einer Belastung, Aufzeichnungslücke in einer Belastung.
- Eine abgebrochene Wiederholung (unter 90 % des Ziels) zählt nicht als Wiederholung, ihre Zeit und Distanz aber schon.
- `none` heisst: keine langen schnellen Blöcke erkennbar. Strides ohne Markierung können fehlen.
- Die Erkennung nennt die Form (Distanz-, Zeitintervalle, durchgehend, Strides, gemischt), nie die Intensität. Ob ein Block Schwelle oder
  Marathon-Renntempo war, ergibt sich nur aus dem Plan.

Alle Zahlen in `SECTION_RULES` sind technische Erkennungsgrenzen, keine Trainingsregeln. An echten Uhren-Dateien sind sie noch nicht geprüft.

## Grenzen und Schutz

4 MB je Datei (auch entpackt), 10 ZIP-Einträge, 200 000 Nachrichten, 5 s Lesezeit, 20 s je Garmin-Anfrage inklusive Inhalt. Zur Einordnung:
fünf Stunden Laufen im Sekundentakt sind rund 0,4 MB und waren im lokalen Test in etwa 0,1 s gelesen.
Fehler enthalten nur feste Codes, nie Dateiinhalt, Token oder Garmin-Antworten. Zugang nur für den eingetragenen Garmin-Besitzer.
Eine Datei wird nur einer Aktivität zugeordnet, wenn Start (2 min), Dauer und Distanz (je 5 %) passen.

## Speicherung

Dauerhaft nötig ist nur ein Dokument je Lauf: Art, Sekunden, Meter, Auslöser, Schritt, Zuverlässigkeit. **Nicht** gespeichert werden: FIT-Datei,
Position, Puls, Uhrzeiten, Gerätedaten. Die Vorlage legt eine eigene Tabelle an (Schlüssel `user_id` + `provider_activity_id`, RLS „nur eigene
Zeilen“, Schreiben nur über eine Funktion der Dienstrolle, gleiche Daten ändern nichts, ältere Erkennungsversion überschreibt keine neuere). Löschen der
Garmin-Daten löscht sie mit. Bestehende Aktivitäten, Importe und EXP bleiben unberührt.

## Integrationspunkte mit der Auswertung der Qualitätseinheiten (PR 101)

- `toPekiSections` liefert die Form von `RecordedSection`; `sectionsByActivity` liefert die Karte für `DevelopmentInput.sections`
  (Schlüssel: MYLVL-Aktivität und `garmin-import:<id>`). Hier ist nichts aus PR 101 übernommen.
- Nach dem Merge von PR 101 fehlt: Zeilen der neuen Tabelle mit dem JWT lesen und in `handler.ts` von `peki-scientific` übergeben, plus gemeinsamer Test.
- **Widerspruch zwischen Angabe und Uhr (Review P2, vor der Garmin-Anbindung zwingend):** PR 101 bemerkt einen Unterschied nicht, wenn beide Werte über dem Plan
  liegen (geplant 3 × 180 s, angegeben 5, aufgezeichnet 8 → heute gelten 8). `compareWithPlan` meldet jeden Unterschied und gibt in `proof` den kleineren
  Wert und `above: false` zurück. Die Korrektur für `qualityEvidence.ts` samt Regressionstest liegt fertig unter
  `docs/patches/peki-quality-conflict.patch` (nach dem Merge von PR 101: `git apply docs/patches/peki-quality-conflict.patch`).
- Pausen werden inklusive Stillstand übergeben. Wer die Uhr in Erholungen lange stoppt, überschreitet dort die Summenprüfung; das Ergebnis ist „unbekannt“.
- **Leitern und gemischte Abschnitte (Review P3), bewusst vorsichtig:** Die Erkennung zeigt jeden Abschnitt mit Dauer und Distanz, bildet aber keine
  mittlere Wiederholungslänge. Sie beweisen keine Steigerung. PR 101 wertet sie nur, wenn der Plan selbst ungleiche Abschnitte hat und die Anzahl
  stimmt; sonst bleibt das Ergebnis „unklar“ und die Einheit zählt wie ohne Uhr. Mehr Arbeit in einer Leiter wird also nicht angerechnet.

## Rückmeldung zur Qualitätseinheit in der Datenbank (Review P1)

`feedback.quality` aus PR 101 wird heute an zwei Stellen abgelehnt: beim Abschliessen einer Einheit (`peki_complete_linked_workout`) und bei der Prüfung
wissenschaftlicher Pläne (`peki_scientific_document_errors`). Die erste Funktion würde das Feld ausserdem nicht mitspeichern.
`supabase/proposals/peki_quality_feedback.sql` behebt beides mit denselben Grenzen wie `qualityAnswerOk`. Die Vorlage ist **nicht angewendet**; angewendete
Migrationen bleiben unverändert. Sie ersetzt nur die genannten Zeilen der aktuell gültigen Funktionen und bricht ab, wenn diese anders aussehen als erwartet.

## Garmin-FIT-SDK und Lizenz

Verwendet wird das offizielle `@garmin/fitsdk` 21.225.0, fest eingetragen: als Entwicklungsabhängigkeit für Tests und als `npm:`-Import der
Server-Funktion. Die FIT Protocol License erlaubt die kostenlose Nutzung in eigener Software, **verbietet aber die Weitergabe**. Deshalb liegt kein SDK-Code
im Repository, und das SDK darf nicht in die Browser-App gebündelt werden. Garmin kann die Lizenz mit 30 Tagen Frist kündigen. Das ist eine technische Lesart, keine Rechtsberatung.

## Freigaben vor einer Nutzung

Zwingend, je einzeln: (1) PR 101 gemergt und die Konfliktkorrektur eingebaut; (2) SDK-Lizenz akzeptiert; (3) beide Migrationen
(`peki_quality_feedback.sql` schon vor der ersten Nutzung der Rückfrage aus PR 101, `garmin_activity_sections.sql` erst für die Speicherung); (4) Deployment von `garmin-sections` und `peki-scientific`;
(5) `GARMIN_SECTIONS_STORAGE_ENABLED=true`; (6) entweder ein Upload-Knopf oder die Freigabe des Garmin-Abrufs mit `GARMIN_FIT_DOWNLOAD_ENABLED=true`;
(7) Prüfung an einigen echten Läufen durch die Person selbst, ohne Dateien im Repository.
Optional: Abruf direkt beim Sync, Hinweis in der App, wenn Abschnitte unklar sind, Feinabstimmung der Grenzen.
