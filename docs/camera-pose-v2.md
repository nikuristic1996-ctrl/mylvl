# MYLVL Phase 6.22a – Kameraerkennung `mylvl-pose-v2`

> Abgelöst durch `mylvl-pose-v3` (Phase 6.22b, [camera-pose-v3.md](camera-pose-v3.md)). v2 ist produktiv
> ausgerollt und bleibt bis zum Ablauf seines Übergangsfensters serverseitig gültig.

Status: implementiert auf Branch `claude/phase-6-22a-camera-v2`. Die Migration ist nur vorbereitet
und nicht produktiv angewendet. Es gab keinen Merge und kein Deployment. Pose-Modell und
Bibliothek sind unverändert: MediaPipe Tasks Vision 1.2.3, Pose Landmarker Lite float16, CPU,
VIDEO-Modus.

> Alle Zahlen in diesem Dokument stammen aus **synthetischen** Geometrie-Sequenzen
> (`tests/fixtures/syntheticPose.mjs`). Sie belegen, wie sich die Regeln verhalten, aber
> **keine reale Erkennungsgenauigkeit**. Dafür braucht es die unten beschriebenen Praxisaufnahmen.

## 1. Regeln je Übung

Gemeinsame Basis aus v1, unverändert: 3-Frame-Median, Sichtbarkeit ≥ 0.55, Landmarks im Bild,
Hysterese, Bewegungsumfang ≥ 50° ab dem tatsächlich gemessenen Startwinkel, 500 ms Mindest- und
12 s Höchstdauer pro Zyklus, Konfidenz ≥ 0.60, ≥ 12 nutzbare Frames, Anteil nutzbarer Frames
≥ 0.65 und eine Abweichung von höchstens 10 %.

### Kniebeugen (nur Seitenansicht)
- Die Frontansicht ist nicht mehr wählbar, weil das projizierte Kniegelenk dort fast gerade
  bleibt. Die UI erzwingt die Seitenansicht und zeigt einen Hinweis, wenn die Kamera
  frontal steht (Schulterabstand > 0.6 × Rumpflänge).
- Start und Ende verlangen eine aufrechte Haltung: Rumpfneigung ≤ 35° sowie die Schulter über
  der Hüfte und die Hüfte über dem Knie.
- Tiefe: Kniewinkel ≤ 100° **und** eine reale Hüftabsenkung ≥ 0.20 × Beinlänge.
- Zyklusfehler: Rumpfneigung > 70° (Oberkörper kippt statt Kniebeuge) und
  Fussverschiebung > 0.15 × Beinlänge.
- Wippen oder halbe Wiederholungen (Rückkehr nach oben, ohne die Tiefe erreicht zu haben)
  werden als Teilwiederholung markiert und nicht gezählt.

### Sit-ups (Seitenansicht)
- Ein fixer Hüftwinkel ist nicht mehr nötig: Normale Sit-ups mit angewinkelten Beinen
  (Oberschenkel 45–60°) werden gezählt.
- Liegende Startposition: Die Linie Hüfte→Fuss liegt ≤ 30° zur Horizontalen, die
  Rumpfelevation ist ≤ 25°, und Kopf und Füsse liegen auf verschiedenen Seiten der Hüfte.
  Vorbeugen im Stehen erfüllt das nicht und wird abgelehnt.
- Bewegungsumfang ab der gemessenen Startelevation: oben mindestens max(60°, Start + 45°),
  die Spanne mindestens 45°. Die Rückkehr gilt erst bei ≤ Start + 15°. Das verhindert
  Doppelzählungen.
- Hüfte (≤ 0.30 × Rumpf) und Füsse (≤ 0.35 × Rumpf) müssen am Boden bleiben.
- Fehlt die Schulter, wird ersatzweise das Ohr verwendet. Beide Blickrichtungen werden erkannt.

### Liegestütze (Seitenansicht oder Frontansicht)
- Seitenansicht: Körperlinie ≥ 135° und **Körperorientierung** Schulter→Knöchel ≤ 40° zur
  Horizontalen. Armbewegungen im Stehen werden abgelehnt.
- Tiefe: Ellbogen ≤ 95° **und** ein Schulterweg ≥ 0.15 Armlängen, gemessen mit der Armlänge in
  der oberen Position. Ein springender Ellbogen-Landmark kann so keine Tiefe vortäuschen.
- Frontansicht: Die Schultermitte muss sich relativ zu den Händen um ≥ 0.12 Schulterbreiten
  absenken, die Arme müssen sich um ≥ 15° beugen, und ein Zyklus dauert mindestens 300 ms.
  Nicken (nur der Kopf bewegt sich) und Armbewegungen im Stehen (Hände bewegen sich mit)
  ändern den Abstand Schulter–Hand nicht und werden daher nicht gezählt.

### Plank (Seitenansicht)
- Haltungsschwellen unverändert: Neigung 25°, Körperlinie 155°, Knie 145°, Unterarm 45–140°.
- Neue Zeitgutschrift siehe Abschnitt 3.

### Übergreifend
- **Frames ohne erkannte Pose** zählen als nicht nutzbar. In v1 wurden sie für Wiederholungen
  ignoriert, was den Anteil nutzbarer Frames schönte.
- **Eingefrorene Frames:** Bit-identische Landmarks oder ein Kamerabild, das länger als 200 ms
  stillsteht, zählen als `frozenFrames` und sind nicht nutzbar. Das gilt für Wiederholungen
  und für Plank.
- Zeitstempel, die nicht monoton steigen, gelten als ungültig.
- Messbare Tracking-Qualität: Gesamtzahl der Frames, Frames ohne Pose, eingefrorene Frames,
  Median- und p95-Frameabstand, effektive FPS sowie Median- und p95-Inferenzzeit. Die Werte
  erscheinen im Ergebnis und werden mit der Sitzung übermittelt.
- Es gibt keine Live-Anzeige der Wiederholungen. Während der Aufnahme zeigt die UI nur Phase
  und Korrekturhinweise. Die Selbstangabe erfolgt weiterhin vor der Anzeige des Ergebnisses.

## 2. Vorher/Nachher (identische synthetische Daten)

Reproduzierbar mit `node --experimental-strip-types tests/tools/compare-pose-v1-v2.mjs`.
Die Werte sind in `tests/cameraPoseV2.test.mjs` als Gegenproben festgeschrieben.

| Szenario | Übung | Ansicht | v1 | v2 |
|---|---|---|---:|---:|
| Kniebeuge volle Tiefe | squats | side | 5 | 5 |
| Kniebeuge bis 97° | squats | side | 5 | 5 |
| Kniebeuge, langer Oberschenkel | squats | side | 5 | 5 |
| Kniebeuge, kleine Person, Blick nach links | squats | side | 5 | 5 |
| Kniebeuge schnell (~1 s) | squats | side | 5 | 5 |
| Kniebeuge langsam (6 s) | squats | side | 3 | 3 |
| Kniebeuge flach 120° (Wippen) | squats | side | 0 | 0 |
| Stillstehen mit Knie-Tracking-Glitch | squats | side | 5 | **0** |
| Kniebeuge mit rutschenden Füssen | squats | side | 5 | **0** |
| Rumpfbeuge statt Kniebeuge | squats | side | 5 | **0** |
| Sit-up, Oberschenkel 45° | situps | side | 0 | **5** |
| Sit-up, Oberschenkel 60° | situps | side | 0 | **5** |
| Sit-up, Oberschenkel 20° | situps | side | 5 | 5 |
| Sit-up, Schulter verdeckt (Ohr) | situps | side | 0 | **5** |
| Sit-up, Blick nach links | situps | side | 0 | **5** |
| Sit-up schnell (~1 s) | situps | side | 0 | **5** |
| Sit-up langsam (5 s) | situps | side | 0 | **3** |
| Crunch bis 35° | situps | side | 0 | 0 |
| Sit-up aus erhöhtem Start (Spanne 42°) | situps | side | 0 | 0 |
| Sit-up mit rutschenden Füssen | situps | side | 0 | 0 |
| Vorbeugen im Stehen | situps | side | 10 | **0** |
| Liegestütz seitlich | pushups | side | 5 | 5 |
| Liegestütz seitlich schnell | pushups | side | 5 | 5 |
| Liegestütz seitlich langsam (4 s) | pushups | side | 3 | 3 |
| Liegestütz halb (120°) | pushups | side | 0 | 0 |
| Liegestütz oben + Ellbogen-Glitch | pushups | side | 5 | **0** |
| Bizepscurls im Stehen | pushups | side | 10 | **0** |
| Liegestütz frontal | pushups | front | 5 | 5 |
| Liegestütz frontal schnell (0.6 s) | pushups | front | 5 | 5 |
| Nicken frontal | pushups | front | 10 | **0** |
| Armwippen im Stehen frontal | pushups | front | 10 | **0** |
| Schulterabsenkung ohne Armbeugung | pushups | front | 5 | **0** |
| Flaches Absenken frontal | pushups | front | 5 | **0** |

Insgesamt: 10 Szenarien mit Fehlzählungen fallen von 70 auf 0 gezählte Wiederholungen. In 6
Sit-up-Szenarien steigt die Zählung von 0 auf 28 korrekte Wiederholungen. Alle Szenarien, die
in v1 korrekt gezählt wurden, zählen in v2 gleich.

## 3. Plank-Zeitgutschrift – Herleitung und Grenzen

Jeder Frame wird klassifiziert als `valid` (korrekte Haltung), `invalid` (Pose erkannt, aber
falsche Haltung), `dropout` (frisches Kamerabild ohne Pose) oder `frozen` (kein neues
Bild oder bit-identische Landmarks).

Gutschrift je Intervall zwischen zwei aufeinanderfolgenden Proben mit Abstand `dt`:

| vorher → nachher | Gutschrift |
|---|---|
| valid → valid | `dt` |
| valid → dropout, dropout → valid | `dt / 2` |
| alle anderen Paare (mit invalid, frozen, dropout→dropout) | 0 |
| `dt ≤ 0` oder `dt > Limit` | 0 |

`Limit = clamp(1.5 × Median der letzten 15 Abstände, 200 ms, 400 ms)`. Solange weniger als 5
Abstände vorliegen, beträgt das Limit 200 ms (wie in v1).

Eigenschaften:

1. **Obergrenze:** Jedes Intervall wird höchstens einmal und höchstens mit seiner Länge
   gutgeschrieben. Die Summe ist deshalb ≤ der verstrichenen Zeit. Ein Property-Test mit 25
   Zufallsfolgen prüft das.
2. **Ohne Ausfälle identisch zu v1**, solange der Median ≤ 133 ms ist (Limit = 200 ms). Bei
   langsameren Geräten werden Abstände bis 400 ms angerechnet, die v1 komplett verwarf.
3. **Isolierter Ausfall** (V, D, V): Gutschrift `dt₁/2 + dt₂/2`. Der Ausfall kostet ein Intervall
   statt zwei. Eine Serie von Ausfällen (V, D…D, V) erhält höchstens `dt_erster/2 + dt_letzter/2
   ≤ Limit ≤ 400 ms`, die mittleren Intervalle erhalten nichts.
4. **Maximale Übergutschrift** pro Ausfallserie: ≤ Limit/2 an jedem Ende, also ≤ 400 ms, und nur,
   wenn auf beiden Seiten eine gültige Haltung beobachtet wurde. Abwechselnde Folgen V, D, V, D
   erhalten nur die Hälfte der Zeit (Untergutschrift, sicher).
5. **Ungültige Haltung wird nie überbrückt:** Jedes Paar mit `invalid` ergibt 0. Bei 2, 5 und 10 %
   Durchhänge-Frames sind v1 und v2 exakt gleich.
6. **Eingefrorene Bilder** ergeben nie Zeit und setzen die Kontinuität zurück.
7. **Zu langsames Gerät:** Liegt der Median über 400 ms, oder überschreiten nach ≥ 10
   Intervallen mehr als 20 % der Intervalle das Limit, gilt `deviceTooSlow`. Die UI zeigt dann
   einen klaren Hinweis. Intervalle über dem Limit werden nie gutgeschrieben.

Geprüfte Alternative – „proportionale Zeitzuteilung“: Die Zeit eines Fensters wird mit dem
Anteil gültiger Frames darin multipliziert. **Nicht übernommen**, weil sie
(a) bei 90 % gültigen Frames auch 90 % eines 2-s-Einfrierens gutschreibt,
(b) kurze falsche Haltungen anteilig mitbezahlt und
(c) ohne Abstandslimit Bildlücken beliebiger Länge überbrückt.
Die übernommene Mittelpunktregel ist die lokale, beschränkte Form dieser Idee: Sie teilt nur
Intervalle direkt neben einer gültigen Probe und hält das harte Limit ein.

Ergebnisse (30 s Plank, synthetisch):

| Probenabstand | v1 | v2 | zu langsam |
|---|---:|---:|---|
| 66–200 ms | 30.0 s | 30.0 s | nein |
| 250 ms | 0.0 s | 29.0 s | nein |
| 300 ms | 0.0 s | 28.8 s | nein |
| 333 ms | 0.0 s | 28.6 s | nein |
| 400 ms | 0.0 s | 28.4 s | nein |
| 420 / 500 ms | 0.0 s | 0.0 s | ja |

| Störung bei 66 ms | v1 | v2 |
|---|---:|---:|
| 2 % Ausfälle | 28.78 s | 29.37 s |
| 5 % Ausfälle | 28.12 s | 29.04 s |
| 10 % Ausfälle | 25.28 s | 27.59 s |
| 2 / 5 / 10 % Durchhänge-Frames | 28.78 / 28.12 / 25.28 s | identisch |

Die rund 1 s Verlust bei 250–400 ms entsteht durch das konservative Startlimit von 200 ms,
bis 5 Abstände gemessen sind.

## 4. Was der Server prüfen kann – und was nicht

**Serverseitig prüfbar** (Edge Function `parseCameraExerciseSubmission`, erneut beim Finalize
in `prepareAward`, zusätzlich die DB-RPC `reserve_camera_exercise_award`):
- bekannte und noch akzeptierte Validierungsversion (Tabelle `camera_validation_versions`,
  v1 mit Ablaufdatum) sowie die Modellversion;
- Konfidenz ≥ 0.60, ≥ 12 nutzbare Frames, Anteil nutzbarer Frames ≥ 0.65, Dauer 2–90 s,
  Wiederholungen 1–500, Plank 0–90 s und eine Abweichung ≤ 10 % (alles unverändert);
- v2: ganzzahlige und in sich konsistente Framezahlen (gesamt ≥ nutzbar,
  ohne Pose + eingefroren ≤ nicht nutzbar), Anteil = nutzbar/gesamt (±0.001), plausibler
  Frameabstand (0–2000 ms) und plausible Inferenzzeit (0–10 000 ms);
- physikalische Plausibilität: Plank-Haltezeit ≤ Aufnahmedauer + 0.05 s, Wiederholungen
  ≤ ⌊Dauer / 0.3 s⌋ + 1;
- Idempotenz, Sitzungs- und Request-Key-Bindung, Nutzerbindung, EXP-Regeln und Tageslimits
  (unverändert).

**Nur clientseitig – nicht serverseitig beweisbar:**
- dass die Bewegung tatsächlich stattgefunden hat, dass die Landmarks aus einem echten
  Kamerabild stammen und dass die Zählregeln aus Abschnitt 1 angewendet wurden;
- die Tracking-Werte selbst: Der Server prüft nur ihre Konsistenz, nicht ihre Wahrheit;
- die Reihenfolge Selbstangabe vor Ergebnisanzeige.

Ein modifizierter Client kann konsistente, aber erfundene Werte senden. Das war in v1 genauso
und lässt sich ohne Videoübertragung nicht verhindern. v2 erschwert das unbeabsichtigte
Mitzählen falscher Bewegungen. Gegen gezielte Manipulation hilft weiterhin nur die serverseitige
Begrenzung (EXP-Regeln, Tageslimits, Plausibilitätsgrenzen).

## 5. Rollout und Abschaltung von v1

**Harte Vorbedingung für den Merge:** Die produktive RPC (Stand 6.5) akzeptiert nur
`mylvl-pose-v1`. Weil Vercel nach einem Merge auf `main` automatisch ausliefert, darf der PR erst
gemergt werden, **nachdem** die Migration ausdrücklich freigegeben und angewendet wurde.
Sonst lehnt der Server jede neue Kamera-Vergabe ab.

Reihenfolge, jeder Schritt mit eigener Freigabe:
1. Migration `20261212120000_camera_pose_v2_validation.sql` anwenden. Die DB akzeptiert danach
   v2 sofort und v1 noch 14 Tage. Danach prüfen: Tabelle, RLS, Grants und eine Test-Reservierung
   in einem Wegwerf-Branch oder lokal.
2. Edge Function `award-activity` aktualisieren. Sie akzeptiert v1 und v2 beim Parsen; v2
   mit Konsistenzprüfung.
3. PR mergen. Vercel liefert das Frontend aus und sendet v2.
4. Während der 14 Tage senden alte, gecachte PWA-Clients weiterhin v1. Das wird mit den
   bisherigen v1-Regeln akzeptiert.
5. **Abschaltung von v1:** automatisch mit Ablauf von `accepted_until`. Danach lehnt die DB
   jede neue v1-Reservierung ab. Es gibt keine dauerhafte Umgehung über v1. Die Edge Function
   parst v1 weiterhin, damit bereits reservierte v1-Sitzungen noch finalisiert werden
   können. Sie kann in einem späteren Aufräum-PR entfernt werden, sobald keine offenen
   v1-Reservierungen mehr existieren (read-only prüfen).
6. Verlängern oder vorzeitig beenden nur per geprüfter Migration (`update … set accepted_until`),
   nie ad hoc.

Rückweg: Wird v2 zurückgezogen, setzt eine Migration v1 auf `accepted_until = null` und
v2 auf `now()`. Das Frontend wird per Revert-PR zurückgesetzt. Die EXP-Daten bleiben
unberührt, weil Reservierungen keine EXP vergeben.

## 6. Tests

- `tests/cameraPoseV2.test.mjs`: 94 Tests. Dazu gehören 33 Vorher/Nachher-Szenarien mit
  v1-Gegenprobe, fehlende und eingefrorene Frames, 2/5/10 % Ausfälle, Zeitstempelfehler,
  Tracking-Statistik, Kamerahinweis, Plank-Regeln (Einheitstests, Intervall-Sweep, Ausfälle,
  ungültige Haltung, Unterbrechung, Einfrieren, Property-Test, langsames Gerät),
  Server-Akzeptanz und jede Ablehnung, v1-Kompatibilität, Finalize mit gespeicherten
  v2-Metadaten sowie Client→Server-Konsistenz (Wiederholungen und Plank).
- Mutationsprüfung lokal: Jede neue Schwelle (Neigung, Schulterweg, Armwinkelspanne, Tiefe,
  Rumpfneigung, Hüftabsenkung, Fussverschiebung, Bodenlinie, Sit-up-Spanne, Hüftverschiebung,
  Einfrieren, Plank-Gutschrift, Limit, Anteil langsamer Intervalle, Server-Konsistenz) wurde
  einzeln entschärft. Mindestens ein Test schlägt jeweils fehl.
- `tests/poseRecognition.test.mjs` fixiert das alte v1-Verhalten (`tests/legacy/`).
- SQL: `tests/fixtures/camera-pose-v2-migration-assertions.sql` (CI-Job `verify`, PostgreSQL 17)
  prüft RLS, Grants, das v1-Fenster, eine gültige v2-Reservierung, 16 ungültige v2-Fälle, die
  abgelaufene v1-Version und dass EXP unverändert bleibt. Gegenproben: Ohne Migration und mit der
  alten 6.5-Funktion schlagen die Assertions fehl.
- Integration (Supabase-Stack): Kamera-Payloads laufen über v2. Dazu kommen ein v1-Kompatibilitätsfall
  und drei Ablehnungsfälle (unbekannte Version, inkonsistente Framezahl, unmögliches Tempo).

## 7. Konzept: privates Aufnahme- und Wiedergabewerkzeug (nicht implementiert)

Ziel: echte Bewegungsdaten für die Kalibrierung, ohne Video und ohne EXP.

- **Nur lokal im Browser**, hinter einem Entwickler-Schalter (z. B. `?poseLab=1`). Es gibt keine
  Netzwerkanfrage ausser dem Laden des Modells. Keine Vergabe, kein Aufruf von `award-activity`.
- **Einwilligung vor jeder Aufnahme:** Ein Dialog erklärt, welche Daten erfasst werden. Ohne
  aktive Bestätigung wird nichts gespeichert. Die Einwilligung gilt nur für die einzelne Aufnahme.
- **Format (JSON Lines):** Kopfzeile mit `schema: "mylvl-pose-trace-v1"`, Modell- und
  Recognizer-Version, Übung, Perspektive, Gerätekategorie (grob, z. B. „Android mittel“), ohne
  User-Agent-String. Danach je Frame:
  `t` (ms relativ zum Start), `inferenceMs`, `landmarks` (33 × x, y, visibility, auf 4
  Nachkommastellen gerundet) oder `null`, ein `stalled`-Flag und eine optionale Markierung
  („Wiederholung“, „falsch“) per Tastendruck oder Sprachbefehl.
- **Anonymisierung:** Es gibt keine Bilddaten, keine Gesichtslandmarks über die Nase hinaus
  (Indizes 1–10 werden verworfen), Koordinaten werden auf die Hüftmitte normiert und mit der
  Rumpflänge skaliert. Es gibt keine absoluten Zeitstempel, keine Konto-ID und keine Ortsdaten.
- **Speicherung:** nur auf Wunsch als Datei-Download (lokal). Kein IndexedDB-Dauerspeicher,
  kein Upload, **nichts ins Repository**. Für Regressionstests werden nur ausdrücklich
  freigegebene, anonymisierte Spuren verwendet, und auch die nur ausserhalb des Repositorys.
- **Wiedergabe:** Ein Node-Skript liest die Spur und speist `ExerciseRepRecognizer` oder
  `PlankHoldRecognizer` mit den originalen Zeitabständen. Es gibt Zählung, Warnungen und
  Tracking-Qualität aus und vergleicht mit den Markierungen. Das erlaubt einen v1/v2-Vergleich
  auf echten Daten und die Kalibrierung der Schwellen.
- **Benötigte Aufnahmen**, je Übung mindestens 3 Personen, unterschiedliche Grössen, 2 Geräte
  (schnell und langsam): korrekte Wiederholungen langsam und schnell, typische Teilwiederholungen,
  die Fehlbewegungen aus dem Audit (Vorbeugen, Curls, Nicken, Wippen), schlechtes Licht,
  teilweise verdeckter Körper und eine Plank mit kurzen Wacklern.
