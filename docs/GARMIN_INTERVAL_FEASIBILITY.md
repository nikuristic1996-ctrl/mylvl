# Garmin: Intervalle automatisch auswerten – Machbarkeit

Stand: 31.12.2026. Die Garmin-Anbindung ist unverändert: keine neue Abfrage, keine neue Speicherung. Es wurde keine Anfrage an Garmin gestellt.

## Datenverfügbarkeit in vier Gruppen

| Gruppe | Angaben | Beleg |
|---|---|---|
| **1. Bereits verfügbar** | Dauer, Distanz, Ø-Tempo, Ø- und Max-Puls des ganzen Laufs; freiwillige Angabe der Person (nur Entwicklungsplan, gesperrt) | `_shared/garmin.ts`, `qualityEvidence.ts` |
| **2. Technisch verfügbar, nicht importiert** | Originaldatei der Aktivität (`/download-service/files/activity/{id}`), zugehöriges Training (`/activity-service/activity/{id}/workouts`). In der FIT-Datei: Runden mit Dauer, Distanz, Tempo, Puls, `intensity` (active, rest, warmup, cooldown, recovery, interval), `lap_trigger` (manual, time, distance, …) und `wkt_step_index` | Garmins [Client der Personal API](https://github.com/garmin/connect-personal-api-python), Garmins [FIT-Profil](https://github.com/garmin/fit-javascript-sdk/blob/main/src/profile.js) |
| **3. Nicht bestätigt** | Inhalt der Dateien des eigenen Kontos und der eigenen Uhr; ob das zugehörige Training auch die ausgeführten Schritte enthält; eine eigene Schnittstelle für Runden (Garmins Client kennt keine) | kein Test ohne Freigabe |
| **4. Nicht zuverlässig ableitbar** | Wiederholungen aus Gesamtdauer, Gesamtdistanz oder Durchschnittstempo; Intervalle aus automatischen Kilometer-Runden; ob ein längerer Lauf mehr Intervalle oder mehr Auslaufen enthielt | fachlich |

## Ergebnis

Mit den heute gespeicherten Daten ist es **nicht möglich**. Technisch ist es über die FIT-Originaldatei **wahrscheinlich möglich**, verlässlich aber nur, wenn die Einheit als strukturiertes Training auf der Uhr
gelaufen oder jede Wiederholung mit der Rundentaste markiert wurde.

| Angabe | Heute gespeichert | Mit vorhandenem Zugang wahrscheinlich abrufbar | Bedingung |
|---|---|---|---|
| Dauer, Distanz, Ø- und Max-Puls, Kadenz, Höhenmeter des ganzen Laufs | ja | ja | – |
| Runden | nein | ja, FIT-Datei | Automatische Kilometer-Runden sind keine Intervalle |
| Dauer, Distanz, Pace je Abschnitt | nein | ja, aus den Runden | GPS-Fehler bei kurzen Abschnitten |
| Intensiv, Erholung, Ein- und Auslaufen | nein | ja, Rundenfeld `intensity` | nur bei strukturiertem Training |
| Anzahl Wiederholungen | nein | ableitbar | nur mit Trainingsschritten oder manuellen Runden |
| Puls- und Tempoverlauf | nein | ja, FIT-Datei | grosse Datenmenge, Gesundheitsdaten |
| Eigene Schnittstelle für Runden | nein | **nein**, laut Drittprojekten 404 | – |

## Quellenlage

- **Eigener Code:** `garmin-personal` ruft nur die Aktivitätssuche ab und speichert eine feste Feldliste (`_shared/garmin.ts`).
- **Offiziell, am 30.11.2026 geprüft** (`GARMIN_CONNECT_INTEGRATION.md`): Aktivitätsdetails und Datei-Download sind Teil der Personal API.
- **Offiziell, am 31.12.2026 geprüft:** Garmins Client für die Personal API lädt die Originaldatei als ZIP und ruft das Training einer Aktivität ab; Garmins FIT-Profil beschreibt die Rundenfelder.
- **Nur Drittquellen:** Runden fehlen in der Schnittstelle, sind aber in der FIT-Datei enthalten
  ([garmin-connect-personal-api](https://packagist.org/packages/mglaman/garmin-connect-personal-api), [ai-coach PR 1742](https://github.com/Lukas-Beike/ai-coach/pull/1742)).
- **Nicht geprüft:** das eigene Konto und die Forerunner 165. Die Garmin-Entwicklerseiten waren aus der Entwicklungsumgebung nicht erreichbar.

## Was zuverlässig wäre

| Frage | Strukturiertes Training | Manuelle Runden | Nur Kilometer-Runden oder keine |
|---|---|---|---|
| Zusätzliche Wiederholungen | ja | meist | nein |
| Schnellere Intervalle | ja | meist | nein |
| Längere intensive Abschnitte | ja | meist | nein |

Nachträglich angehängte Wiederholungen liegen oft ausserhalb der Trainingsschritte. Bei Unklarheit muss das Ergebnis «unbekannt» lauten, nie eine Schätzung.

## Einfachste Alternative: freiwillige Angabe (umgesetzt, gesperrt)

Nach dem Verknüpfen einer Intervalleinheit eine überspringbare Frage: «Wiederholungen geschafft?», vorausgefüllt mit dem Plan (z. B. 3), mit − und +. Optional «Tempo: langsamer / wie geplant / schneller».
Keine Antwort bedeutet «unbekannt» und ändert nichts.

## Folgeaufwand

1. **Freiwillige Angabe:** umgesetzt für den gesperrten Entwicklungsplan (Stufe 4, §3.2). Die Datenbank lässt das neue Feld heute nicht zu; die nötige Migration steht in Stufe 4, §6.
2. **Machbarkeit am echten Konto:** eine einzelne FIT-Datei einer Intervalleinheit prüfen. Braucht eine eigene Freigabe, weil Gesundheitsdaten gelesen werden.
3. **Automatik, nur wenn 2 gelingt:** Die Auswertung von Abschnitten (`readSections`) ist vorbereitet und mit künstlichen Runden getestet; niemand übergibt ihr heute Daten. Es fehlen: Download und FIT-Lesen in `garmin-personal`, eine private Tabelle nur für Rundenwerte (Migration, RLS), Zuordnung zu den geplanten Abschnitten. Die Rohdatei wird nicht gespeichert.
4. **Fachentscheid:** wie zusätzliche Wiederholungen die Abfolge der Qualität verändern dürfen (SW-S4-3).

Empfehlung: Als Nächstes Schritt 2 mit einer einzelnen Datei. Bis dahin genügt die freiwillige Angabe; sie hilft auch ohne Garmin.
