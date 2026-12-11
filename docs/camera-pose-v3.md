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
  → One-Euro-Glättung je Punkt (src/poseFilter.ts; Reset nach >1 s Lücke oder Wiederauftauchen)
  → Perspektivschätzung 0 = frontal … 1 = seitlich (src/poseGeometry.ts)
  → Übungsmerkmale („Cues“) relativ zur individuell kalibrierten Ruheposition
  → gewichtete Fusion (Konfidenz × Perspektivgewicht) zu EINEM Bewegungssignal
  → EIN Zähler (src/repSignal.ts) → keine Doppelzählung über Perspektiven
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

Zusätzlich Ellbogen ≥ 45° und Stütze ≥ 0.3 × Körpermassstab unter der Schulter. Fehlt Evidenz → Ausfall
(halbe Gutschrift an gültigen Rändern), Haltungsfehler → ungültig (keine Gutschrift). Gutschriftregeln
unverändert; das gerätadaptive Intervall reicht neu bis 600 ms (≈ 2 fps auf langsamen Handys).
Eingefrorene Bilder erhalten nie Zeit. Bekannte Grenze: frontal **ohne** 3D sind Durchhängen,
Hüfte-hoch und Knie am Boden geometrisch nicht unterscheidbar (aufrecht und flach liegen schon).

## 5. Kalibrierung, 3D und Laufzeit

- 3D-Weltpunkte von MediaPipe fliessen in Perspektive, Kniewinkel, Ellbogenwinkel, Rumpfelevation und
  Plank-Haltung ein. Fehlen sie (ältere Geräte/Fehler), laufen alle Übungen mit 2D-Fallback.
- GPU-Delegate mit Aufwärm-Inferenz; bei Fehler CPU-Fallback, der Ausfall wird lokal gemerkt
  (`mylvl.pose.gpuDisabled`). Erkennungs-, Präsenz- und Tracking-Konfidenz 0.5 (vorher 0.55).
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

Die 33 synthetischen 2D-Szenarien aus 6.22a stimmen mit V2 überein, ausser sechs bewusst toleranteren
Fällen (Abschnitt 3); kein Ablehnungsfall von V2 wird in V3 gezählt.

## 7. Diagnose- und Replay-Modus

- In der Kamera-Ansicht aktivierbar („Diagnose- und Replay-Modus (ohne EXP)“). Es wird **keine** Session
  gespeichert, **kein** EXP vergeben und nichts an den Server gesendet.
- Während der Aufnahme werden nur Körperpunkte im Arbeitsspeicher gehalten (max. 2400 Frames, gerundet,
  relative Zeitstempel; kein Bild, kein Video).
- Export nur nach ausdrücklicher Einwilligung (Checkbox) als lokale JSON-Datei. Optional kann die eigene
  Zählung für den Vergleich eingetragen werden.
- Replay: gespeicherte Datei lokal öffnen → die aktuelle Erkennung läuft wie live darüber.
- Auswertung am Rechner: `node --experimental-strip-types tests/tools/replay-pose-trace.mjs --compare datei.json`
  zeigt V3 und die eingefrorene V2 auf denselben Frames. Landmark-Dateien sind persönliche Daten: nicht ins
  Repository committen.

**Praxisvergleich (empfohlen vor dem Merge):** je Übung 3 Sätze (frontal, diagonal, seitlich) im
Diagnosemodus aufnehmen, eigene Zählung eintragen, exportieren und mit dem Replay-Skript auswerten.

## 8. Server und Versionen

- Edge Function (`_shared/cameraValidation.ts`): `CAMERA_VALIDATION_VERSION = "mylvl-pose-v3"`; v2 und v1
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
- Die Erkennung ist eine Plausibilitätsprüfung auf dem Gerät und **kein manipulationssicherer Nachweis**.
