# CP – Coach Peki: Designreferenz (Google Stitch)

**Status:** Phase 8.2 setzt das erste vollständige CP-Redesign auf Basis dieser Referenz um (Tokens in
`src/styles/cp-tokens.css`, Stile in `src/styles/cp.css`, Komponenten in `src/components/cp/`). Der Ordner selbst
wird weiterhin weder gebaut noch ausgeliefert noch vom Service Worker gecacht. Funktionsparität und Abweichungen:
[`docs/design/CP_FEATURE_PARITY.md`](../CP_FEATURE_PARITY.md).

## Inhalt

`stitch_coach_peki_fitness_rpg.zip` – unverändertes Original des Stitch-Exports (abgelegt in Phase 7.2b,
13.12.2026), SHA-256 `28fe097304677255978586bc3f454a65716e3f2b0789607d0137ad4f0188be53`, 7.7 MB gepackt /
10.4 MB entpackt.

| Ordner im Archiv | Screen |
|---|---|
| `cp_coach_peki_design_system.md` | Designsystem (Farben, Typografie, Komponenten) |
| `home_avatar_coach_peki/` | Start mit Avatar und Coach Peki |
| `avatar_editor/` | Avatar-Editor |
| `aktivit_ts_bersicht/`, `aktivit_tsdetail/`, `aktivit_t_erfassen/` | Aktivitäten: Übersicht, Detail, Erfassen |
| `fullscreen_kamera/`, `kamera_ergebnis/` | Kamera: Vollbild, Ergebnis |
| `cp_trainingscoach/`, `trainingsanalyse_prognose/` | Trainingscoach, Analyse/Prognose |
| `feed_konzept/`, `leaderboard_konzept/` | Konzepte Feed, Leaderboard |
| `men_einstellungen/` | Menü/Einstellungen |
| `faq_wissensbibliothek/` | FAQ/Wissensbibliothek |
| `a2_5_mix_kompakt_spielerisch_2x_3f8ab7.png/screen.png` | Gesamtübersicht (Bild) |

Jeder Screen ist eine eigenständige `code.html` (Stitch-Prototyp mit eingebetteten Bildern). Sie laden beim
Öffnen externe Ressourcen (Google Fonts, Tailwind-CDN, Bilder von `lh3.googleusercontent.com`); zum Ansehen lokal
entpacken und im Browser öffnen. Das Archiv enthält keine Secrets und keine Nutzerdaten (geprüft in Phase 7.2b).

## Verwendung in Phase 8.x

Nur als visuelle und konzeptionelle Vorlage. Code aus den Prototypen (Tailwind-CDN, externe Fonts/Bilder) nicht
unverändert übernehmen: die App ist eine PWA ohne externe Laufzeitabhängigkeiten. Architektur-Ansatzpunkte für die
geplanten Bereiche stehen in `docs/ARCHITECTURE_BOUNDARIES.md`, Abschnitt „Erweiterungspunkte für CP – Coach Peki“.
