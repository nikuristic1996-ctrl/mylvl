# MYLVL – Fitness RPG

MYLVL ist eine mobile-first Fitness-PWA, in der bestätigte Aktivitäten in sichere EXP-Progression und langfristig in eine personalisierte Laufcoach-Erfahrung einfliessen.

## Aktueller Funktionsumfang

- Supabase-Anmeldung und benutzerspezifische Cloud-Daten mit RLS.
- Permanenter EXP-/Level-Fortschritt und vorbereitetes Season-/Reward-System.
- Gemeinsame Aktivitätshistorie mit Screenshot-, Kamera-, manuellen und Garmin-Herkünften.
- Browser-Screenshot-OCR mit Deutsch/Englisch, editierbarer Prüfung und ausdrücklicher Bestätigung.
- Lokale Kamera-Schätzung für Push-ups, Squats, Sit-ups und Plank sowie Push-up-Nose-Counter.
- Owner-only manuelle Garmin Personal API-Integration; der Tokenabruf ist derzeit blockiert.
- Deterministischer PEKI-Laufplaner mit gespeicherten Plänen und Workout-Verknüpfungen.

Die vollständige, versionierte Projektquelle mit Produktionsstatus, tatsächlichen Regeln, Roadmap und offenen Abnahmekriterien ist [docs/MYLVL_MASTER_PLAN.md](docs/MYLVL_MASTER_PLAN.md). Der kompakte Live-Checkpoint steht in [PROJECT_STATUS.md](PROJECT_STATUS.md); Aufgaben stehen in [docs/TECHNICAL_BACKLOG.md](docs/TECHNICAL_BACKLOG.md).

## Entwicklungsnotizen

Frontend: React, TypeScript und Vite. Hosting: Vercel. Datenbank/Auth/Edge Functions: Supabase. Das lokale Entwickler-Setup ist optional; die Projektleitung bevorzugt cloudbasierte GitHub-, Supabase- und Vercel-Abläufe.

Es gibt derzeit keine aktive Strava-, Apple-Health- oder Health-Connect-Integration, kein generatives KI-Modell und keine aktive Season 01. Garmin Sync kann wegen des Token-Endpunktfehlers aktuell fehlschlagen. Näheres und aktuelle Nachweise stehen im Masterdokument.

Niemals Service-Role-Keys, Garmin-Keys oder andere privilegierte Secrets in Browsercode, README, Issues oder Chat veröffentlichen. Produktionsmigrationen, EXP-Vergabe, Secret-Änderungen und Deployments erfordern die jeweilige Freigabe.
