# Garmin: Intervalle automatisch auswerten – Machbarkeit

Stand: 30.12.2026. Nur Analyse: keine neue Abfrage, keine neue Speicherung, keine Auswertung. Es wurde keine Anfrage an Garmin gestellt.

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

## Einfachste Alternative: freiwillige Angabe

Nach dem Verknüpfen einer Intervalleinheit eine überspringbare Frage: «Wiederholungen geschafft?», vorausgefüllt mit dem Plan (z. B. 3), mit − und +. Optional «Tempo: langsamer / wie geplant / schneller».
Keine Antwort bedeutet «unbekannt» und ändert nichts.

## Minimaler Folgeaufwand (nicht beauftragt)

1. **Freiwillige Angabe:** ein optionales Feld in der Rückmeldung samt Prüfung in App und Server, die Frage in der Oberfläche und `bestWork` in `developmentReview.ts` aus der Angabe. Ohne Garmin-Änderung;
   vorher prüfen, ob das gespeicherte Plan-Dokument ein neues Feld ohne Migration zulässt.
2. **Machbarkeit am echten Konto:** eine einzelne FIT-Datei einer Intervalleinheit prüfen. Braucht eine eigene Freigabe, weil Gesundheitsdaten gelesen werden.
3. **Automatik, nur wenn 2 gelingt:** Download und FIT-Lesen in `garmin-personal`, eine private Tabelle nur für Rundenwerte (Migration, RLS), Zuordnung zu den geplanten Abschnitten. Die Rohdatei wird nicht gespeichert.
4. **Fachentscheid:** wie zusätzliche Wiederholungen die Abfolge der Qualität verändern dürfen (SW-S4-3).

Empfehlung: Schritt 1 zuerst. Er hilft allen, auch ohne Garmin und ohne strukturiertes Training.
