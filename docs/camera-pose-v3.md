# MYLVL Phase 6.22b – Adaptive Kameraerkennung `mylvl-pose-v3`

Status: implementiert auf Branch `claude/phase-6-22b-camera-v3` (Draft-PR). Die Migration ist **nur
vorbereitet** und nicht produktiv angewendet. Kein Merge, kein Deployment. Modell und Bibliothek sind
unverändert: MediaPipe Tasks Vision 1.2.3, Pose Landmarker Lite float16, VIDEO-Modus. Neu: GPU mit
CPU-Fallback.

> Alle Zahlen hier stammen aus **synthetischen** 3D-Skeletten, die mit einer Lochkamera projiziert
> werden (`tests/fixtures/syntheticPose3d.mjs`). Sie belegen das Regelverhalten über Ansichten,
> Teilkörper und Geräte hinweg, aber **keine reale Genauigkeit**. Für den Praxisvergleich gibt es den
> Diagnose- und Replay-Modus (Abschnitt 7).

## 1. Architektur

```
MediaPipe (2D-Bildpunkte + 3D-Weltpunkte + Sichtbarkeit)
  → One-Euro-Glättung je Punkt (src/features/camera/poseFilter.ts; Reset nach >1 s Lücke oder Wiederauftauchen)
  → Perspektivschätzung 0 = frontal … 1 = seitlich (src/features/camera/poseGeometry.ts)
  → Übungsmerkmale („Cues“) relativ zur individuell kalibrierten Ruheposition
  → gewichtete Fusion (Konfidenz × Perspektivgewicht) zu EINEM Bewegungssignal
  → EIN Zähler (src/features/camera/repSignal.ts) → keine Doppelzählung über Perspektiven
```

- **Perspektive** (kontinuierlich): 3D-Gierwinkel der Schulter- und Hüftlinie (Gewicht = Sichtbarkeit),
  2D-Schulterbreite relativ zu 0.75 × Rumpflänge (Gewicht 0.6) und Links/Rechts-Sichtbarkeitsasymmetrie
  (Gewicht 0.3). EMA-Glättung τ = 600 ms; Anzeige-Label mit Hysterese (frontal ≤ 0.30, seitlich ≥ 0.70,
  Hysterese 0.08). Die Gewichte werden **während einer Wiederholung eingefroren**.
- **Signal**: 0 = Ruhe, 1 = typischer voller Bewegungsumfang. Start ≥ 0.30, Peak ≥ 0.50, Ende ≤ 0.20.
  Gültig nur, wenn die primären Merkmale ≥ 0.40 und jede Merkmalsgruppe ≥ 0.35 erreicht.
  Dauer 0.3–12 s (0.3 s = bisherige Server-Plausibilität). Evidenzlücke > 1.5 s bricht den Zyklus ab;
  es wird **nie** über eine Lücke hinweg „geraten“.
- **Kalibrierung**: Baselines werden in der Ruheposition gesetzt und laufen dort mit (schnell zu einer
  gestreckteren Ruhe, langsam sonst). Merkmale, die erst später sichtbar werden, erhalten ihre Baseline
  nur in Ruhe. Körpermassstab = max(Schulterbreite, 0.75 × Rumpf), in Ruhe nachgeführt.
- **Adaptive Bereiche**: nach jeder gezählten Wiederholung 0.85 × Median der letzten drei Ausschläge,
  **nur nach unten** und höchstens bis 0.8 × Standardwert.
- **Talpunkt-Neustart** (neu): Verschiebt sich die Ruheposition während eines Satzes (Handy angestossen,
  Körper auf der Matte verrutscht), fällt das Signal evtl. nie mehr unter 0.20. Ein klarer Talpunkt
  (≤ 0.45 und ≤ 30 % des Zyklus-Peaks, plausible Ruhehaltung) mit erneutem Anstieg um ≥ 0.30 beendet den
  Zyklus am Talpunkt; der Talpunkt wird die neue Baseline. Rauschen und Wackeln am Umkehrpunkt erfüllen
  das nicht (Test „counter re-arms …“).

## 2. Merkmale und Sichtbarkeit je Übung

| Übung | Primär (mind. eines nötig) | Optional | Alternativen | Nicht nötig |
|---|---|---|---|---|
| Liegestütze | Schulter + Handgelenk derselben Seite | Ellbogen (2D/3D-Winkel), Rumpf für Haltungsprüfung | linke oder rechte Seite, 2D oder 3D | Füsse, Knöchel, Beine, Kopf |
| Kniebeugen | Hüfte + Knie (oder 3D-Kniewinkel) | Knöchel (Hüfte→Knöchel), Schultern (Rumpfneigung) | 2D-Oberschenkelprojektion, 2D-Kniewinkel (nur seitlich gewichtet) | Kopf, Arme, Füsse |
| Sit-ups/Crunches | Schultern oder Kopf (Ohren/Nase) + Hüfte, oder 3D-Rumpfelevation | Nase (Kopfhebung, Hilfsmerkmal), Knie (Stehen-Ausschluss) | 3D-Elevation, 2D-Elevation (nur ab ~35 % seitlich), Anstieg im Bild | Füsse, Unterschenkel |
| Plank | Rumpforientierung (3D oder 2D) + ein Arm (Schulter–Ellbogen) | Knie/Knöchel (Hüftlinie), Kopf | Unterarm- oder Streckstütz, linke oder rechte Seite | Füsse, Kopf |

Fehlen optionale Punkte, sinkt nur ihr Gewicht. Fehlen alle primären Punkte, ist der Frame
**unvollständig** (zählt als nicht nutzbar, Hinweis „Halte … im Kamerabild“) – das ist getrennt von
**fehlender Bewegung** (Frames nutzbar, aber kein Zyklus → „Keine vollständigen Wiederholungen …“).

### Merkmale (Cue-Spezifikation, `CUE_SPECS`)

| Übung | Merkmal | Modus | Standardbereich | Gewichtung |
|---|---|---|---:|---|
| Kniebeugen | Oberschenkel-Projektion (Knie.y − Hüfte.y) | Verhältnis ↓ | 38 % | Sichtbarkeit, Gruppe „vertikal“ |
| | Hüfte→Knöchel (vertikal) | Verhältnis ↓ | 27 % | 0.8 × Sichtbarkeit, Gruppe „vertikal“ |
| | Kniebeugung 3D | Winkel ↑ | 85° | 0.8 × Sichtbarkeit |
| | Kniebeugung 2D | Winkel ↑ | 85° | 0.8 × Sichtbarkeit × Seitlichkeit |
| | Hüftabsenkung / Körpermassstab | ↑ | 0.5 | Hilfsmerkmal 0.4 |
| Liegestütze | Schulter→Hand (vertikal) | Verhältnis ↓ | 27 % | Gruppe „Schulter“ |
| | Ellbogenbeugung 3D | Winkel ↑ | 70° | 0.9 × Sichtbarkeit |
| | Ellbogenbeugung 2D | Winkel ↑ | 70° | Sichtbarkeit × (0.3 + 0.7 × Seitlichkeit) |
| Sit-ups | Rumpfelevation 3D | Winkel ↑ | 40° | 0.9 × Sichtbarkeit |
| | Rumpfelevation 2D | Winkel ↑ | 40° | Sichtbarkeit × Seitlichkeits-Gate (0 unter 35 %) |
| | Oberkörper-/Kopfanstieg im Bild | ↑ | 0.5 Massstab | 0.8 × Sichtbarkeit |
| | Nasenanstieg | ↑ | 0.6 Massstab | Hilfsmerkmal 0.3 |

### Haltungs-Gates (gegen Ausweichbewegungen)

- **Liegestütze**: Start nur, wenn der Rumpf **nicht** aufrecht ist (Neigung > 45°). Ellbogen müssen sich um
  ≥ 15° bewegen (gesperrte Arme mit Schulterverschiebung zählen nicht). Kopfnicken bewegt weder Schulter
  noch Ellbogen und wird nicht gezählt.
- **Kniebeugen**: Ruhe = aufrecht (Neigung ≤ 40°, Kniebeugung ≤ 35°). Abgelehnt wird nur ein gefalteter Rumpf
  (> 75° oder Schulter unter Hüfte); starke Vorlage ist erlaubt.
- **Sit-ups**: Ruhe = liegend (3D-Elevation ≤ 35°, 2D ≤ 30° seitlich), Stehen (Knie deutlich unter der Hüfte)
  ist ausgeschlossen. Vorbeugen im Stehen wird mit Hinweis abgelehnt. Der Start bezieht sich auf die
  individuelle Ausgangslage, nicht auf einen festen Winkel.

## 3. Neue Toleranzen (synthetisch geprüft)

| Fall | V2 | V3 |
|---|---|---|
| Kniebeugen bis 105° Kniewinkel | nur seitlich ≤ 100° | alle Ansichten |
| Kniebeugen bis 110° / 115° / 120° | nein | 110° überall; 115° überall ausser frontal ohne 3D; 120° nur seitlich |
| Kniebeugen bis 125°/130°/145°/155° (Wippen) | nein | nein |
| Crunch bis 35°/30°/22° Elevation | nein | ja |
| Mini-Crunch 12° | nein | nein |
| Sit-up aus erhöhter Startlage (20°→62°) | nein | ja |
| Liegestütz bis 120° Ellbogen (seitlich) | nein | ja |
| Liegestütz bis 130°/150° | nein | nein |
| Füsse rutschen (Kniebeugen/Sit-ups) | abgelehnt | toleriert |
| Frontale Kniebeugen, frontale Sit-ups | nicht wählbar | ja |
| Streckstütz-Plank | nein | ja |
| Plank frontal/diagonal | nicht wählbar | ja |

Unverändert abgelehnt (alle Ansichten, 2D und 3D): Bizeps-Curls im Stehen als Liegestütze, Vorbeugen im
Stehen als Sit-ups, Kopfnicken, Schulterverschiebung mit gestreckten Armen, Wippen bis 155°, Kniebeugen
ohne sichtbare Beine, Knie-Tracking-Glitch ohne Hüftbewegung, Rumpf-Falten statt Kniebeuge.

### Verdeckte Schlüsselgelenke (Codex-Befund P2)

Ein einzelnes geometrisches Signal zählt nie allein. Vor jeder Zählung bestätigt ein **unabhängiges**
Signal die Bewegung (`cycleCheck`):

| Übung | Bestätigung (eine genügt) | Falls keine messbar |
|---|---|---|
| Kniebeugen | Kniebeugung (2D/3D) erreicht ≥ 35 % des Bereichs **oder** die Hüfte sinkt (zu Knie oder Knöchel) relativ um mehr als 2 × die Änderung der stabilsten Körperlänge + 8 Prozentpunkte. Körperlängen: Schulterbreite, Hüftbreite, Rumpflänge und – mit 3D-Punkten – die um die Vorlage korrigierte Rumpflänge; geglättet gegen Landmark-Rauschen | Knie sichtbar: „Beuge die Knie; Bewegungen zur Kamera hin/weg zählen nicht.“ – Knie verdeckt: „Halte ein Knie im Kamerabild – oder die Füsse zusammen mit beiden Hüften oder den Schultern …“ |
| Liegestütze | Ellbogen bewegen sich ≥ 15°. Ein in 3D (oder klar seitlich, Seitlichkeit ≥ 0.75) gemessener **gestreckter** Ellbogen lehnt ab, egal was die Schulter tut. Sonst (Ellbogen verdeckt oder nur 2D frontal/diagonal) alle drei Armbedingungen gegenüber der Ruhelage (3D, oder 2D seitlich): Schulter bleibt über der Hand (horizontale Verschiebung ≤ 0.15 Armlängen), Schulter→Hand-Abstand **verkürzt** sich um ≥ 12 % (gestreckter Arm = 0 %) und die Hand bleibt liegen (Bildverschiebung ≤ 0.15 Schulter-Hand-Abstände) | „Halte einen Ellbogen im Kamerabild …“ bzw. „Beuge die Ellbogen …“ |

Liegestütz-Nachtrag (Codex-Gegenprobe „vertikale Schulter-Hand-Bewegung bei gestrecktem Arm“, d946ce9
reproduziert): Hände anheben, Körper zur Kamera hin/weg schieben und eine Schulterdrift auf die Hände
zählten dort 5 – teils sogar bei sichtbaren, gestreckten Ellbogen, weil die Armbedingung nur die
horizontale Verschiebung prüfte und die Ellbogenprüfung überstimmte. Jetzt: 0 in allen Ansichten (2D/3D,
vier Körperproportionen, 0/3 px Rauschen). Die 12 % liegen unter dem, was der Zähler ohnehin verlangt
(Schulter-Hand-Abstand −13.5 %), und über einem Schulterzucken (~5–10 %). Echte Liegestütze zählen
unverändert wie in d946ce9 (sichtbar, ein oder beide Ellbogen verdeckt).

Hintergrund: Vor- und Zurücktreten verändert die Bildgrösse aller Körperlängen gleichzeitig und erzeugt
eine scheinbare Hüftabsenkung (bei erhöhter Kamera durch die Perspektive bis etwa doppelt so stark, daher
Faktor 2) (Codex-Fund bestätigt: vorher 4 Fehlzählungen, mit und ohne sichtbare Knie);
ein Schulterkippen mit gestreckten Armen verschiebt die Schulter nach vorn (vorher 5 Fehlzählungen bei
verdeckten Ellbogen). Beides wird jetzt in allen Ansichten abgelehnt. Teilweise sichtbare Personen werden
weiter erkannt: Kniebeugen mit verdeckten Knien oder verdecktem Oberkörper und Liegestütze mit einem oder
beiden verdeckten Ellbogen zählen in allen Ansichten, auch mit 15 cm Vor-/Rückdrift und 2–4 px
Landmark-Rauschen. Ausnahmen (Hinweis statt Zählung, kein unabhängiges Signal): Liegestütze **frontal
ohne 3D-Punkte bei verdeckten Ellbogen**; Kniebeugen **diagonal (~60°) ohne 3D-Punkte bei verdeckten
Knien** (beide Breiten zu klein, Rumpf verkürzt sich beim Vorlehnen). Vor-/Zurücktreten um 0.3–1.2 m
zählt in keiner Ansicht (2D/3D, Knie sichtbar oder verdeckt, mit/ohne Rauschen).
Der Einrichtungshinweis entspricht diesen Bedingungen: Kniebeugen starten mit Hüfte + Knie oder Hüfte +
Füsse + messbarer Körperlänge; fehlt das Knie bzw. der Ellbogen, zeigt die Einrichtung einen
Zusatzhinweis, blockiert aber nicht (`confirmationHint`). Werte: `tests/tools/compare-pose-v2-v3.mjs`,
Abschnitt 6.

## 4. Plank

Klassifikation je Frame mit Hysterese [Eintritt, Verbleib]:

| Prüfung | Eintritt | Verbleib |
|---|---:|---:|
| Rumpfneigung 3D (min.) | 50° | 42° |
| Oberarm zur Vertikalen (max.) | 50° | 60° |
| Kniewinkel (min.) | 125° | 115° |
| 2D-Rumpfkippung seitlich (max.) | 35° | 42° |
| Hüfte durchhängend (max., Anteil) | 0.06 | 0.08 |
| Hüfte zu hoch (max., Anteil) | 0.20 | 0.24 |

Zusätzlich Ellbogen ≥ 45° und Stütze ≥ 0.3 × Körpermassstab unter der Schulter. Ein Frame gilt nur als
gültig, wenn auch das **ungeglättete** Bild die (toleranten) Verbleib-Schwellen erfüllt – die Glättung kann
einen beobachteten Fehler also nicht verdecken.

**Haltezeit = stichprobenbasierte Schätzung (Codex-Befund P1).** Die Kamera sieht nur einzelne Frames;
was zwischen zwei Frames geschieht, ist unbeobachtet. Die frühere Begründung („eine Plank lässt sich nicht
innerhalb von 600 ms verlassen und wieder einnehmen“) war unbelegt und ist entfernt. Neue Regel, ohne
Annahme über die Bewegungsgeschwindigkeit:

- Jeder geprüfte gültige Frame steht für höchstens **±150 ms** (`PLANK_SAMPLE_HALF_WINDOW_MS`).
  Gültig→gültig: min(Abstand, 300 ms); gültig↔Ausfall: min(Abstand/2, 150 ms); alles mit einem
  Haltungsfehler oder eingefrorenen Bild: 0. Abstände über dem adaptiven Limit (1.5 × Median, 200–600 ms): 0.
- Begründung der 150 ms: halber Frameabstand bei 3.3 fps. Ab ≥ 3.3 fps ist die Gutschrift identisch mit
  „Abstand zwischen gültigen Frames“; darunter wird sie gedeckelt (2 fps → höchstens 60 %).
- Folgen: Gesamtgutschrift ≤ gültige Frames × 300 ms; eine unbeobachtete Pause innerhalb eines Abstands
  kann höchstens 300 ms beitragen; ein **beobachteter** Fehler wird nie überbrückt (Fehlerzeit wird nur
  innerhalb der ±150 ms der benachbarten gültigen Frames gutgeschrieben).
- Wird gedeckelt (> 10 % der gutgeschriebenen Abstände), meldet das Ergebnis `sampling.reduced` und den
  Hinweis „Die Kamera hat wenige Bilder pro Sekunde ausgewertet … Die gültige Haltezeit kann kürzer sein
  als deine tatsächliche.“ Unter ≈ 1.7 fps gilt das Gerät als zu langsam (0 s, eigener Hinweis).
- Oberfläche: „Geschätzte gültige Haltezeit“ plus Erklärung, dass jeder geprüfte Frame höchstens 0.15 s
  je Seite zählt.

Gemessen (seitlich, 30 s sauber gehalten): 66–200 ms → 30 s; 250 ms → 29.0 s; 300 ms → 28.8 s;
333 ms → 25.8 s; 400 ms → 21.3 s; 500 ms → 16.8 s; 600 ms → 13.8 s; 700 ms → 0 s (zu langsam).
Ausfälle 10 %/40 % → 26.7/17.8 s (wie V2). Eingefrorene Bilder erhalten nie Zeit. Bekannte Grenze: frontal **ohne** 3D sind Durchhängen,
Hüfte-hoch und Knie am Boden geometrisch nicht unterscheidbar (aufrecht und flach liegen schon).

## 5. Kalibrierung, 3D und Laufzeit

- 3D-Weltpunkte von MediaPipe fliessen in Perspektive, Kniewinkel, Ellbogenwinkel, Rumpfelevation und
  Plank-Haltung ein. Fehlen sie (ältere Geräte/Fehler), laufen alle Übungen mit 2D-Fallback.
- GPU-Delegate mit Aufwärm-Inferenz; bei Fehler CPU-Fallback, der Ausfall wird lokal gemerkt
  (`mylvl.pose.gpuDisabled`). Erkennungs-, Präsenz- und Tracking-Konfidenz 0.5 (vorher 0.55).
- **GPU-Ausfall während der Aufnahme (Codex-Befund P2)** – `FallbackPoseDetector`:
  1. Der defekte GPU-Landmarker wird sofort geschlossen (WebGL-Kontext/Puffer frei), der Ausfall gemerkt.
  2. Der CPU-Landmarker wird asynchron erzeugt; Kamera und Aufnahme-Uhr laufen weiter.
  3. Während der Umstellung gilt jeder Frame als **unüberwacht**: keine Plank-Gutschrift (die
     Stichprobenkette wird getrennt, auch die Ränder werden nicht interpoliert), eine laufende
     Wiederholung wird verworfen (`engineInterruption`), es wird kein Bild doppelt ausgewertet.
  4. Zeitstempel an MediaPipe steigen über beide Instanzen streng monoton.
  5. Schlägt der CPU-Start fehl, dauert er länger als 8 s oder fällt die CPU aus, endet die Aufnahme mit
     „Die Posenerkennung ist ausgefallen und konnte nicht neu gestartet werden. Diese Aufnahme wurde ohne
     EXP verworfen.“ (kein Teilergebnis).
  Fault-Injection-Tests decken Ausfall in jeder Phase einer Wiederholung, verschiedene Umstellungsdauern,
  Plank, CPU-Init-Fehler, Zeitüberschreitung und Schliessen während der Umstellung ab.
- **iOS/Safari-Risiken:** WebGL-Kontextverluste treten dort u. a. bei Speicherdruck, Hintergrundwechsel
  oder Bildschirmsperre auf. Hintergrund/Sperre beenden die Aufnahme ohnehin (bestehende Regel). Der
  CPU-Pfad (WASM) ist auf älteren iPhones deutlich langsamer; sinkt die Bildrate stark, greifen die
  bestehenden Regeln (Plank-Deckelung/„Gerät zu langsam“, Evidenzlücke 1.5 s bei Wiederholungen). Ob
  Safari nach einem Kontextverlust zuverlässig eine CPU-Instanz im selben Tab erzeugen kann, ist nur
  synthetisch (Fault-Injection) und nicht auf echten Geräten geprüft.
- Kein Modellwechsel (Lite bleibt Referenz), keine laufenden Kosten.

## 6. Vorher-Nachher (synthetisch, identische Daten)

Erzeugt mit `node --experimental-strip-types tests/tools/compare-pose-v2-v3.mjs`.

**Gute V2-Pfade** (5 Wiederholungen; V2 frontal bzw. seitlich manuell, V3 automatisch):

| Variante | Liegestütze frontal V2 | V3 | Kniebeugen seitlich V2 | V3 |
|---|---:|---:|---:|---:|
| Basis | 5 | 5 | 5 | 5 |
| schnell (9 Samples/Wdh.) | 5 | 5 | 0 | 5 |
| langsam | 5 | 5 | 5 | 5 |
| Rauschen 2/4 px | 5 | 5 | 5 | 5 |
| 5 % Ausfälle | 5 | 5 | 5 | 5 |
| 10 fps / 4 fps | 5 / 5 | 5 / 5 | 5 / 0 | 5 / 5 |
| Kamera ±12° geneigt | 5 | 5 | 0 | 5 |
| nah 1.6 m / fern 3.5 m | 5 / 5 | 5 / 5 | 0 / 5 | 5 / 5 |

**Problemfälle aus der Praxis (Sit-ups, Plank) und neue Ansichten:**

| Fall | V2 | V3 |
|---|---:|---:|
| Sit-ups frontal (2D/3D) | 0 | 5 |
| Crunch bis 30°/22° (diagonal) | 0 | 5 |
| Plank Unterarm frontal | 0 s | 30 s |
| Plank Streckstütz (frontal/diagonal/seitlich) | 0 s | 30 s |
| Kniebeugen frontal/diagonal | 0 | 5 |
| Liegestütze seitlich 60–90° (projizierte 3D-Synthetik) | 0 | 5 |

Hinweis: Dass V2 die seitlichen Liegestütze der projizierten 3D-Synthetik nicht zählt (die 2D-Synthetik aus
6.22a dagegen schon), zeigt vor allem die Grenzen synthetischer Daten; real wurde nur die frontale
Ansicht als gut bestätigt.

**Die 33 synthetischen 2D-Szenarien aus 6.22a (identische Daten, Abschnitt 4 des Tools):**

| Kategorie | Anzahl | Szenarien |
|---|---:|---|
| Unverändert gezählt | 18 | alle gültigen Kniebeugen, Sit-ups und Liegestütze (inkl. langsam 3/3) |
| Unverändert korrekt abgelehnt (fehlerhafte Bewegung) | 9 | Knie-Glitch ohne Hüftbewegung, Rumpf-Falten, Vorbeugen im Stehen, Ellbogen-Glitch in der Stützposition, Arm-Curls im Stehen, frontales Nicken, frontales Arm-Wippen im Stehen, Schulterabsenkung mit gesperrten Ellbogen, frontaler Mini-Dip |
| Bewusst neu unterstützte plausible Bewegungen | 6 | halbe Kniebeuge 120° (seitlich), Kniebeuge mit rutschenden Füssen, Crunch bis 35°, Sit-up aus erhöhter Startlage, Sit-up mit rutschenden Füssen, seitlicher Liegestütz bis 120° |
| Regressionen (V3 zählt weniger oder anders als beabsichtigt) | 0 | – |

Die sechs neu unterstützten Fälle sind **keine** fehlerhaften Bewegungen, die V3 jetzt durchlässt,
sondern ausgeführte Wiederholungen, die V2 wegen strengerer Grenzen verpasst hat. Jede fehlerhafte
Bewegung, die V2 abgelehnt hat, lehnt auch V3 ab. Der Test „legacy comparison summary“ erzwingt diese
Einteilung (6 / 9 / 18 / 0).

Zusätzlich auf identischen 3D-Daten (Abschnitt 2 des Tools): Arm-Curls im Stehen zählte V2 in der
(dort nicht angebotenen) Diagonalansicht als 5 Liegestütze, V3 lehnt sie ab. Die Kniebeuge bis 120° und
der Liegestütz bis 130° in der Diagonalansicht zählen weder V2 noch V3 (bewusste Grenze).

**Plank (Abschnitt 5 des Tools):** V3 gibt bei ≤ 200 ms gleich viel wie V2, bei 333 ms weniger (25.8 statt
28.6 s, Deckelung), bei 500–600 ms eine reduzierte Schätzung statt 0 s. Ein 2-s-Durchhängen seitlich hat
V2 nicht erkannt (21.0 s), V3 schon (18.9 s). Dass V3 bei 333 ms weniger gutschreibt als V2, ist eine
bewusste Verschärfung zugunsten der Fairness, keine Regression der Erkennung.

## 7. Diagnose- und Replay-Modus

- In der Kamera-Ansicht aktivierbar („Diagnose- und Replay-Modus (ohne EXP)“). Es wird **keine** Session
  gespeichert, **kein** EXP vergeben und nichts an den Server gesendet.
- Während der Aufnahme werden nur Körperpunkte im Arbeitsspeicher gehalten (max. 2400 Frames, gerundet,
  relative Zeitstempel; kein Bild, kein Video).
- Export nur nach ausdrücklicher Einwilligung (Checkbox) als lokale JSON-Datei. Optional kann die eigene
  Zählung für den Vergleich eingetragen werden.
- Replay: gespeicherte Datei lokal öffnen → die aktuelle Erkennung läuft wie live darüber.
- Import-Härtung (Codex-Befund P3): ≤ 12 MiB (UTF-8-Bytes, Dateigrösse wird vor dem Lesen geprüft),
  1–2400 Frames, Zeitstempel endlich, 0–10 min und **streng** monoton, Bildgrösse 16–8192 px, Bildpunkte
  x/y in [−1, 2], Sichtbarkeit in [0, 1], Weltpunkte ±10 m, gleiche Punktanzahl Bild/Welt (29–33),
  Inferenzzeit 0–10 s, Vergleichswert 0–10 000. Fehlermeldungen sind feste, übersetzte Texte ohne
  Dateiinhalt. Kein Netzwerkzugriff, kein EXP-Pfad. Der Recorder schreibt nur importierbare Dateien
  (Werte werden geklemmt, unbrauchbare Bilder als „fehlend“ gespeichert).
- Auswertung am Rechner: `node --experimental-strip-types tests/tools/replay-pose-trace.mjs --compare datei.json`
  zeigt V3 und die eingefrorene V2 auf denselben Frames. Landmark-Dateien sind persönliche Daten: nicht ins
  Repository committen.

**Praxisvergleich (empfohlen vor dem Merge):** je Übung 3 Sätze (frontal, diagonal, seitlich) im
Diagnosemodus aufnehmen, eigene Zählung eintragen, exportieren und mit dem Replay-Skript auswerten.

## 8. Server und Versionen

- Edge Function (`shared/domain/camera/cameraValidation.ts`): `CAMERA_VALIDATION_VERSION = "mylvl-pose-v3"`; v2 und v1
  werden weiter geparst. v3 nutzt dieselben Konsistenzprüfungen wie v2 (Frame-Zählungen, Anteil,
  Intervall, Inferenzzeit, ≥ 0.3 s je Wiederholung, Halten ≤ Aufnahmedauer). Optionale, validierte
  Diagnosefelder `detectedPerspective` (front/diagonal/side/mixed/unknown) und `poseDelegate` (GPU/CPU).
- EXP-Werte, Tageslimits, Idempotenz, 10-%-Grenze, Konfidenz- und Frame-Minima: **unverändert**.
- Migration `20261213120000_camera_pose_v3_validation.sql` (vorbereitet, CI + lokal PG16 geprüft):
  - fügt `mylvl-pose-v3` (unbefristet) hinzu;
  - setzt für `mylvl-pose-v2` ein Übergangsfenster von 14 Tagen ab Anwendung (nur falls noch unbefristet);
  - lässt `mylvl-pose-v1` **unverändert** (Ablauf 25.12.2026 aus 6.22a, nicht verlängert);
  - ersetzt `reserve_camera_exercise_award` nur um den Konsistenzzweig für v2 **und** v3.

### Rollout-Reihenfolge (nach ausdrücklicher Freigabe)

1. Migration anwenden (v3 akzeptiert, v2 läuft 14 Tage weiter, v1 bis 25.12.).
2. Edge Function `award-activity` deployen (parst v3).
3. PR mergen → Vercel liefert die App mit v3 aus.
4. Nach Ablauf der Fenster werden v2/v1 automatisch abgelehnt; Verlängern/Beenden ist eine separate,
   freigabepflichtige Datenänderung.

Rückfall: Frontend-Revert genügt (v2 bleibt während seines Fensters gültig); die RPC akzeptiert v2 weiter.

## 9. Grenzen

- Synthetische Tests belegen keine reale Genauigkeit; der Praxisvergleich steht aus.
- Plank frontal ohne 3D: Durchhängen/Hüfte hoch/Knie am Boden nicht erkennbar.
- Halbe Kniebeugen (~120°) zählen nur seitlich; frontal ohne 3D-Punkte ist die Grenze ~110°.
- Bei verdeckten Ellbogen ist ein Schulter→Hand-Abstand, der sich bei liegender Hand und Schulter über der
  Hand um ≥ 12 % verkürzt, geometrisch eine Armbeugung; eine Landmark-Drift genau dieser Form wäre nicht
  unterscheidbar (bei sichtbarem 3D-/Seiten-Ellbogen wird sie abgelehnt; diagonal ohne 3D ist auch ein
  sichtbarer 2D-Ellbogenwinkel nicht beweiskräftig, weil eine Beugung in die Tiefe gestreckt aussehen kann).
- Liegestütze frontal ohne 3D-Punkte mit verdeckten Ellbogen werden nicht gezählt (Hinweis); Kniebeugen
  nur mit Hüfte + Füssen (Oberkörper und Knie verdeckt) in reiner Seitenansicht ebenso.
- Wer sich während einer Kniebeuge deutlich zur Kamera hin oder weg bewegt und die Knie dabei kaum
  sichtbar beugt, wird nicht gezählt; diagonal (~60°) ohne 3D-Punkte mit verdeckten Knien ebenso.
- Die Plank-Zeit ist eine Schätzung aus Stichproben; bei < 3.3 fps wird sie bewusst gekürzt.
- GPU→CPU-Umstellung nur per Fault-Injection geprüft, nicht auf echten iOS/Android-Geräten.
- Die Erkennung ist eine Plausibilitätsprüfung auf dem Gerät und **kein manipulationssicherer Nachweis**.
