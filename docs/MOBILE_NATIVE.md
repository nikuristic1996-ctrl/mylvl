# MYLVL – Native Apps für iOS und Android

Stand: Phase 2, Draft-PR #105, gestapelt auf #103. Nicht gemergt, nichts deployt, keine Migration angewendet. Die Web-App bleibt das Hauptprodukt und ändert sich nicht: Der
Vite-Build für Vercel enthält keinen nativen Code. Die Apps verpacken dieselbe React-App mit Capacitor 8.

## Aufbau

| Bereich | Ort |
|---|---|
| Plattformnaht (`#platform`): Web unverändert / nativ | `src/platform/web.ts` / `src/native/index.tsx` |
| Anmeldung, sicherer Speicher, Netzwerk, Links, Zurück-Taste | `src/native/` |
| Demo-Backend (nur im Demo-Build) | `native/demo/demoBackend.ts` |
| Universal Sync Engine (reine Regeln, ohne Netzwerk und Speicher) | `shared/domain/sync/` |
| Health-Vorschau: Adapter und Sitzung | `src/native/health/` |
| Android-Projekt, Health Connect | `android/`, `android/app/src/health/` |
| iOS-Projekt, HealthKit | `ios/`, `ios/App/App/HealthKitPlugin.swift` |
| Texterkennung und Bewegungsmodell im App-Paket | `native/media/` |
| Konto löschen (App / Server) | `src/native/accountDeletion.ts` / `supabase/functions/delete-account/` |
| Server-Entwürfe, nicht angewendet | `supabase/proposals/` |
| Prüf- und Testskripte | `native/tools/`, `native/smoke/`, `tests/native/` |

Capacitor 8 statt 9, weil Version 9 Node 24 verlangt und das Repository auf Node 22 festgelegt ist.

**Neue Module:** `src/native/` darf `src/services/` und `src/state/` nicht importieren. Der Supabase-Client wird aus der
Plattformnaht erzeugt; ein Rückimport verhindert den Start der App (abgesichert in `tests/nativeShell.test.mjs`).

## Vorläufige Kennungen (vor der ersten Store-Einreichung bestätigen)

| Kennung | Wert | Später änderbar? |
|---|---|---|
| Android `applicationId`, iOS Bundle ID | `ch.mylvl.app` | Nach der ersten Veröffentlichung nicht mehr |
| Rücksprungadresse der Anmeldung | `ch.mylvl.app://auth/callback`, Preview `ch.mylvl.app.preview://auth/callback` | Ja, zusammen mit Supabase |
| App-Name | MYLVL (Lauf-Coach darin: Coach Peki) | Ja |

Die Kennung steht in `capacitor.config.json`, `src/native/config.ts`, `android/app/build.gradle`,
`android/app/src/main/res/values/strings.xml`, beiden `Info*.plist` und `project.pbxproj`. Ein Test prüft die meisten davon.

## Build-Profile

`npm run build:native` braucht `VITE_NATIVE_PROFILE`; ohne oder mit falschem Profil bricht der Build ab.

| Profil | Backend | Schreiben | Verwendung |
|---|---|---|---|
| `demo` | erfunden, in der App, im Speicher | nur im Speicher, weg beim Schliessen | alle CI-Builds und Test-APKs |
| `readonly` (Personal Preview) | echtes Supabase-Projekt | auf dem Server gesperrt, siehe unten | in der CI nur kompiliert, nicht ausgeliefert |
| `live` | echtes Supabase-Projekt | normal | nur freigegebene Store-Builds |

`VITE_NATIVE_ACCOUNT_DELETION=1` zeigt «Konto löschen» (im Demo-Build immer sichtbar). `VITE_NATIVE_HEALTH=1` schaltet die Health-Vorschau ein,
`VITE_NATIVE_APPLE_SIGN_IN=1` den vorbereiteten Knopf «Mit Apple anmelden». Geheime Schlüssel im Bundle führen zum
Abbruch (`assertPublicKey`, `native/tools/check-bundle.mjs`).

## Cloud-Builds (GitHub Actions)

- `mobile-android.yml`: Demo-APK (`mylvl-android-demo-debug-apk`), Health-Vorschau-APK, Lint, unsigniertes
  Release-Bundle als Probe, Kompilierprobe der Personal Preview, Offline-Prüfung der Medien, Emulatortests.
- `native-server.yml`: Anmeldung, Schreibsperre mit allen Edge Functions und Kontolöschung gegen ein lokales Wegwerf-Supabase im CI-Rechner.
- `mobile-ios.yml`: Simulator-Build und -Tests, Build mit HealthKit, unsigniertes Geräte-Archiv als Probe. Der Webteil entsteht unter Linux: In
  `src/features/camera/` liegen `NoseCounter.tsx` und `noseCounter.ts`; macOS unterscheidet die Namen nicht.
- `mobile-release.yml`: **vorbereitet, nie ausgeführt.** Nur von Hand, lädt nichts in einen Store. Der Lauf bricht ab, bevor ein
  Release-Job startet, wenn eine dieser Bedingungen fehlt oder nicht lesbar ist (`native/tools/release-gate.mjs`):
  - gestartet auf `main`; `approved_commit` ist genau dieser Commit (40 Zeichen); `confirm_release` ist angekreuzt
  - die Umgebung `mobile-release` existiert, hat eine Pflicht-Freigabe und ist auf `main` beschränkt
  - kein Signierschlüssel liegt auf Repository-Ebene
  - für die Personal Preview: Die Datenbanksperre ist als angewendet eingetragen **und** das laufende Projekt bestätigt den
    Schutz selbst, vor dem Bauen und nochmals vor dem Ablegen der APK (`native/tools/preview-protection.mjs`)

  Alle vier Release-Jobs, auch `ios-web`, laufen in der Umgebung und prüfen zuerst, ob ihre Werte vorhanden sind.

**Von Hand in GitHub einzurichten** (Product Owner, Settings → Environments; nichts davon wurde geändert):

1. Umgebung `mobile-release` anlegen, **bevor** der Workflow je läuft.
2. «Required reviewers»: eigenes Konto eintragen. «Prevent self-review» bei nur einer Person ausgeschaltet lassen.
3. «Deployment branches and tags» → «Selected branches and tags»: nur `main`. «Allow administrators to bypass» ausschalten.
4. Umgebungsvariablen `MYLVL_SUPABASE_URL`, `MYLVL_SUPABASE_PUBLISHABLE_KEY`; für iOS zusätzlich `APPLE_TEAM_ID`.
   Für die Personal Preview reichen die ersten beiden. Zusätzlich in der Umgebung `production`: `MYLVL_SUPABASE_PUBLISHABLE_KEY`.
   Ohne diesen Wert brechen alle Function-Deployments ab.
5. Erst für Store-Builds, nur als Umgebungs-Secrets: `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`,
   `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD`, `APPLE_API_KEY_BASE64`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER_ID`

Das Repository ist öffentlich: Artefakte eines Laufs kann jedes angemeldete GitHub-Konto bis zu 7 Tage laden. Die Preview-APK enthält
nur die öffentliche Projektadresse und den öffentlichen Schlüssel, keine Konten oder Daten.

Jeder CI-Lauf signiert die Debug-APK mit einem neuen Wegwerfschlüssel. Vor einer neuen Version die alte App deinstallieren.

## Texterkennung und Bewegungserkennung im App-Paket

`native/media/fetch.mjs` lädt beim Bauen feste Versionen und prüft jede Datei gegen `media.lock.json` (SHA-256): Tesseract.js mit
Deutsch und Englisch, MediaPipe mit dem Modell `pose_landmarker_lite`. `vitePlugin.ts` tauscht nur im nativen Build die
CDN-Adressen aus. Die PWA lädt unverändert vom CDN und wird nicht grösser. Lizenzen: Apache-2.0 und MIT, Texte in
`media/licenses/`.

- Die Inhaltsrichtlinie (CSP) der Apps erlaubt nur App-Dateien und Supabase. Bilder verlassen das Gerät nicht.
- **Befund zur PWA:** MediaPipe meldet Nutzungsstatistik an `odml.pa.googleapis.com` (Google). In den Apps blockiert die CSP
  diese Meldung. In der bestehenden PWA geschieht sie weiterhin; Einwilligung und Datenschutzerklärung sind zu klären.
- Erkennungsregeln, EXP und Bestätigung vor dem Speichern sind unverändert.

## Anmeldung

- E-Mail und Passwort: wie im Web. Edge Functions werden über den nativen HTTP-Client ohne `Origin` aufgerufen, weil ihre
  CORS-Liste die WebView-Adressen absichtlich nicht enthält. Das Benutzer-JWT bleibt Pflicht; der Server ist unverändert.
- Google, Anmeldelink, Registrierung und Passwort-Reset kehren über `ch.mylvl.app://auth/callback` zurück. **Voraussetzung:**
  Diese Adresse muss in Supabase unter Authentication › URL Configuration › Redirect URLs eingetragen sein. Nicht geändert.
- PKCE: Ein Link enthält nur einen Einmalcode, der ohne den Prüfwert dieses Geräts wertlos ist. Sitzungstoken in Links werden
  abgelehnt. E-Mail-Links deshalb auf dem Gerät öffnen, auf dem sie angefordert wurden.
- Sitzung: Android Keystore bzw. iOS Keychain (nur dieses Gerät, keine Sicherung), nicht `localStorage`.
- Eine andere App könnte dasselbe Schema registrieren; wegen PKCE erhält sie keine Sitzung. App Links/Universal Links
  mit eigener Domain sind die spätere Verbesserung.

## Personal Preview: lesen ja, schreiben nein

Eigene App `ch.mylvl.app.preview` («MYLVL Preview») neben der Demo. Sie soll das echte Konto zeigen, ohne es ändern zu können.
Die Sperre liegt auf dem Server und gilt nur für die einzelne Anmeldung, nicht für das Konto:

1. Direkt nach der Anmeldung ruft die App `native_preview_lock()` auf. Ab dann laufen alle Datenbankzugriffe dieser Sitzung in
   einer READ-ONLY-Transaktion. PostgreSQL selbst lehnt jedes Schreiben ab, auch in `SECURITY DEFINER`-Funktionen. Es gibt kein
   Entsperren. Schreibende Anfragen erhalten schon vorher die klare Antwort 403 `preview_read_only`.
2. Die App öffnet das Konto erst, wenn der Server `readOnly: true` bestätigt. Ohne die Server-Änderung zeigt sie nichts an.
3. Edge Functions schreiben mit Service-Role und sehen diese Sperre nicht. Alle fünf Functions prüfen sie deshalb selbst am
   Eingang (`_shared/previewGuard.ts`, Regeln in `_shared/previewLock.ts`), bevor eigener Code läuft.

| Zugriff einer gesperrten Sitzung | Antwort |
|---|---|
| Lesen über die Data API, Funktionen mit `STABLE`/`IMMUTABLE` (z. B. `get_my_progression_stats`) | erlaubt |
| `POST`/`PATCH`/`PUT`/`DELETE` auf Tabellen, Funktionen, die schreiben dürfen (`VOLATILE`) | 403 `preview_read_only` |
| `garmin-personal`: `status`, `preview_awards` · `peki-adaptive`: `status`, `preview` · `peki-scientific`: `status`, `package2` | erlaubt |
| alle anderen und alle künftigen Aktionen, unlesbarer Inhalt, `award-activity` und `delete-account` ganz | 403 `preview_read_only` |
| Sperrabfrage ohne klare Antwort (Ausfall, Zeitüberschreitung nach 5 s, Sperre nicht installiert) | 503 `preview_lock_unavailable`, auch für normale Sitzungen; Leseaktionen antworten weiter |
| Token ohne lesbare Sitzung bei einer schreibenden Aktion | 401 `invalid_session` |

`peki-scientific` `preview` ist bewusst nicht dabei: Die Aktion speichert ein Vorschau-Ticket und unter Umständen einen
Gesundheitseintrag. Alle Ablehnungen tragen dieselben CORS-Header wie die Function. Die Sperre hängt an der `session_id` im
signierten Token. Erneuern, Neustart und Abmelden ändern sie nicht. Normale Sitzungen kostet die Prüfung eine Abfrage über den
Primärschlüssel je Datenbankzugriff und eine je schreibendem Function-Aufruf.

Bekannte Grenzen:

- Die Sperre schützt vor der Vorschau-App, nicht vor dem Kontoinhaber: Wer sich mit dem Passwort anderswo anmeldet, hat eine
  normale Sitzung. Zwischen Anmeldung und Sperre liegt ein kurzer Moment; die App sendet darin nur die Sperranfrage.
- Änderungen am Auth-Konto selbst (Passwort, E-Mail) laufen über den Auth-Server, nicht über die Data API. Sie sperrt nur die App.
- Eine Google-Anmeldung mit unbekanntem Konto würde auf dem Server ein neues Konto anlegen.

### Ist der Schutz wirklich aktiv?

Ein Eintrag in der Migrationsliste beweist nichts über das laufende Projekt. Deshalb gilt:

- **Datenbank:** `native_preview_status()` meldet `guarded: true` nur, wenn die Sperrprüfung in genau dieser Anfrage gelaufen ist.
- **Functions:** Jede nennt ihre Guard-Version im Header `x-mylvl-preview-guard`, in der Antwort auf OPTIONS aus dem laufenden Code.
- **Buchungsweg:** Ein Guard sagt nichts darüber, ob `award-activity` zum Buchungsweg der Datenbank passt. `native_preview_status()`
  meldet deshalb unter `booking`, was installiert ist: `1` bisheriger Weg, `2` Weg aus #107 (`book_screenshot_v2`, Buchung nur mit
  Sitzung), `null` unbekannt oder halb installiert. Die Function meldet `x-mylvl-award-booking`. Diese Zahl setzt niemand von Hand:
  `_shared/awardBooking.js` liest sie aus dem Code des laufenden Handlers, die Deploy-Prüfung aus dem Code des Commits. Beide müssen
  gleich sein, sonst kein Deployment von `award-activity` und keine Preview-App, auch bei geschlossener Preview. Ein Test bucht mit
  jeder Kombination wirklich und vergleicht das Ergebnis mit der Meldung.
- **Durchsetzung:** Solange eine Preview-Sitzung nutzbar ist, lehnt die Datenbank jedes Service-Role-Schreiben ohne passende
  Guard-Version ab (503 `preview_guard_missing`). Eine alte Function kann dann für **niemanden** schreiben, auch nicht für die Web-App.
  Das ist Absicht: Die Datenbank kann bei alten Functions nicht erkennen, wer fragt. `native_preview_close()` hebt das sofort auf.
  Dasselbe gilt für andere Werkzeuge mit Service-Role (z. B. `tests/tools/drain-open-reservations.mjs`).
- **Workflows:** `award-edge-deploy.yml` (neu), `garmin-edge-deploy.yml` und `peki-edge-deploy.yml` prüfen das laufende Projekt vor und
  nach dem Deployment. Deployments am Workflow vorbei (Dashboard, CLI, Wiederholung eines alten Laufs) fängt die Durchsetzung ab.
- **Startzustand:** Die Preview ist geschlossen. Erst `native_preview_open()` erlaubt Preview-Sitzungen.

Wird die Sperre unverträglich geändert, steigt die Version gemeinsam in `previewLock.ts`, der Migration `native_preview_readonly` und
`preview-protection.mjs`; ein Test vergleicht sie.

### Kontrollierte Reihenfolge (nichts davon ist ausgeführt, jeder Schritt braucht eine Freigabe)

1. **Datenbanksperre bereitstellen:** `supabase/migrations/20270101040000_native_preview_readonly.sql` mit `apply_migration` (Name
   `native_preview_readonly`, Datei unverändert) anwenden. Danach die Datei auf die vergebene Version umbenennen und in
   `supabase/production-migrations.json` von `pending` nach `migrations` verschieben. Die Preview bleibt geschlossen; für die Web-App ändert sich nichts.
2. **Normale PWA-Sitzungen prüfen:** anmelden, Aktivitäten, Fortschritt, Plan öffnen; Fehlerquote und Antwortzeiten der Data API
   vergleichen. Bei Fehlern sofort `native_preview_readonly_rollback.sql`; vor der ersten Preview wirkt es ohne Wartezeit.
3. **Alle vier Functions aus demselben freigegebenen Commit deployen**, nur über die drei Workflows. Bringt der Stand SQL aus
   #101/#106/#107 mit, gilt zuerst deren Reihenfolge.
4. **Öffnen:** `select public.native_preview_open();` im SQL-Editor, danach
   `MYLVL_SUPABASE_URL=… MYLVL_SUPABASE_PUBLISHABLE_KEY=… node native/tools/preview-protection.mjs release` → «The protection is active.»
5. **Schreibversuche mit einer isolierten Preview-Sitzung:** eigenes Testkonto, nie das persönliche. Je Function und Data API ein
   Schreibversuch → 403, ein Lesezugriff → 200, danach dieselbe Aktion in einer normalen Sitzung.
6. **Release-Umgebung verifizieren:** Einstellungen unter «Cloud-Builds», Rücksprungadresse `ch.mylvl.app.preview://auth/callback`.
7. **Artefakt erstellen:** `mobile-release.yml` mit `personal-preview-android`.
8. **Geräteabnahme:** Installation neben der Demo, Anmeldung, Daten vergleichen, ein Schreibversuch in der App wird abgelehnt.

### Rollback, nur in dieser Reihenfolge

1. **Schliessen:** `select public.native_preview_close();` im SQL-Editor. Keine neuen Preview-Sitzungen, alle bestehenden sind
   abgemeldet. Ihre Token lassen sich nicht erneuern und werden von jeder Function abgelehnt, auch von einer alten. Die Data API
   nimmt sie bis zum Ablauf an, dort bleibt die Sperre wirksam. Normale Sitzungen laufen weiter.
2. **Functions zurücksetzen**, falls nötig, einzeln oder alle. Ohne Schritt 1 schreiben alte Versionen nichts.
3. **Datenbanksperre herausnehmen**, nur falls nötig: `native_preview_readonly_rollback.sql`. Die Datei bricht ab, solange die Preview
   offen ist, eine Preview-Sitzung besteht oder deren Token noch gelten können (normalerweise gut eine Stunde nach Schritt 1). Tabellen
   und Abfragen bleiben stehen, damit Functions mit Guard weiter schreiben können.

| Störung | Verhalten |
|---|---|
| Deployment nur teilweise gelungen, Preview offen | neue Functions arbeiten normal, alte schreiben für niemanden; Lesen geht |
| Alte Function-Version kehrt zurück, Preview offen | dasselbe; Abhilfe: schliessen oder Version mit Guard deployen |
| `award-activity` hat den Guard, aber den falschen Buchungsweg | Deployment und Preview-App abgelehnt |
| Datenbanksperre fehlt oder hat eine andere Version | kein Deployment, kein Release; Functions mit Guard schreiben nicht, falls die Abfrage fehlt |
| Data API prüft nicht mehr (Einstellung entfernt) | kein Release, kein Öffnen. Nur über Schritt 3 entfernen, nie von Hand |

Grenze: `authenticator` von Hand umzustellen oder die Tabellen zu löschen umgeht jede Sperre. Das kann nur, wer das Projekt verwaltet.

### Andere offene Pull Requests

| PR | vorläufige Version | Verhältnis zur Sperre |
|---|---|---|
| #101 | `20261231220000` | unabhängig |
| #106 | `20261231230000` | unabhängig |
| #107 | noch keine (Entwurf `supabase/proposals/exp_live_screenshot.sql`); frei ist alles ausser den anderen drei | Reihenfolge egal, aber siehe unten |
| #109 | `20270101040000` | – |

`apply_migration` vergibt die endgültige Version. In `production-migrations.json` bleiben beim Merge die Einträge beider Seiten unter
`pending`, nach Version sortiert.

**#107:** Dessen Datenbankteil bucht nur noch für eine `award-activity`, die ihre Sitzung mitschickt (`edge_session`), sobald die Sperre
installiert ist. Ältere Versionen erhalten dann Fehler, auch für die Web-App. Daraus folgt:

- Die Sperre nicht zwischen dem Datenbankteil und der Function von #107 anwenden. Entweder ist #107 vorher vollständig produktiv,
  oder die Sperre kommt zuerst und #107 danach innerhalb seiner Buchungspause.
- `award-activity` geht nach dem Datenbankteil von #107 nicht mehr auf eine Version davor zurück, auch nicht nach
  `native_preview_close()`. Der Deploy-Workflow lehnt das ab.
- Enthält `main` den Code von #107, die Datenbank aber noch nicht, lässt sich `award-activity` nicht deployen: zuerst die Datenbank.

`native-server.yml` prüft Sperre, Buchungsweg, Teildeployment und Rollback zusätzlich in einer Wegwerfkopie zusammen mit #107 (beide
Reihenfolgen der Datenbankteile), #107 + #106 und #107 + #101, mit festen Commits. Ist ein PR weiter, warnt der Lauf. **Wird #107 zu
einer Migration, den Commit dort nachführen und den Lauf wiederholen; das ist die abschliessende Integrationsprüfung.** Lokal:
`tests/native/joint-integration.sh`. #101 und #106 haben untereinander Konflikte; das lösen diese PRs.

## Konto löschen

In der Demo vollständig bedienbar. Produktiv aus: Die Funktion ist nicht deployt, verlangt `ACCOUNT_DELETION_ENABLED=true`, und der
Knopf fehlt ohne Build-Schalter.

- Ablauf: Umfang lesen, Passwort (oder Anmeldung innert 10 Minuten bei Google), Wort «LÖSCHEN», endgültig. Der Server prüft Token, frische
  Anmeldung und Konto-ID; gelöscht wird immer nur das Konto des Tokens.
- `auth.users` löscht über bestehende Fremdschlüssel alle Tabellen mit Benutzerbezug: Aktivitäten, EXP, Pläne, Avatar,
  Garmin-Verknüpfung und Importe. `tests/native/account-deletion-assertions.sql` belegt es für jede Tabelle.
- Ausnahme: `peki_scientific_access_log` hat keinen Fremdschlüssel. `supabase/proposals/native_account_deletion.sql` behält den
  Eintrag als Nachweis, aber ohne Person. Vor der Aktivierung nötig.
- Offen: Garmin-Zugang auch bei Garmin widerrufen, Apple-Token widerrufen, Fristen für Backups und Protokolle, rechtliche
  Aufbewahrung, Webseite für Löschanträge.

## Universal Sync

```
Quelle ─► Adapter (readChanges: Seiten + Position) ─► normalizeExternalActivity ─► Sink (idempotent) ─► Position speichern
```

- Kennung: `source:externalId`. Zeiten sind UTC mit separatem Zeitversatz; fehlende Messwerte bleiben `null`.
- Die Position rückt erst vor, wenn die Daten dauerhaft gespeichert sind. Ein Abbruch wiederholt höchstens eine Seite.
- Parallele Starts teilen sich einen Lauf. Drei Versuche je Seite, danach automatische Wartezeit (5 Minuten bis 6 Stunden);
  der Knopf umgeht sie. Eine abgelaufene Position führt einmal zum Neueinlesen des Fensters.
- Meldet sich jemand ab oder wechselt das Konto, wird nichts mehr übernommen.
- Mögliche Doppel über Quellen (Start innert 15 Minuten, Distanz oder Dauer ähnlich) sind **nur Vorschläge**, wie es
  `AGENTS.md` verlangt.

**Adapter:** Health Connect, HealthKit, Garmin-Importe und gespeicherte Aktivitäten (Screenshot und manuell) liefern dasselbe
Modell. Garmin und gespeicherte Aktivitäten lesen über eine übergebene Lesefunktion und sind an keine echte Datenquelle
angeschlossen. Für Strava ist nur der Name reserviert.

**Abhängigkeit von PR #100:** Dessen EXP-Deduplizierung ist die massgebende serverseitige Regel und wird hier nicht
nachgebaut. Der produktive Anschluss braucht nach dem Merge von #100: eine Tabelle für importierte Aktivitäten mit
eindeutigem Schlüssel `(user_id, source, external_id)`, einen serverseitigen Sink und die Prüfung dieses PRs vor jeder
Gutschrift. Migration und Server-Änderung brauchen eine eigene Freigabe.

## Health-Vorschau (standardmässig aus)

Die normale App enthält weder Health-Code noch -Berechtigungen. Die Vorschau liest nach ausdrücklicher Zustimmung Trainings
der letzten 30 Tage in den Arbeitsspeicher und zeigt sie in den Einstellungen. Sie speichert und sendet keine Messwerte,
vergibt keine EXP und ändert keinen Plan.

| Daten | Health Connect | HealthKit |
|---|---|---|
| Trainings (Laufen, Rad, Schwimmen, Kraft, weitere) mit Dauer, Distanz, aktiven Kalorien, Herzfrequenz | umgesetzt, Berechtigung in der Vorschau | umgesetzt, Berechtigung in der Vorschau |
| Schritte, Schlaf, Ruhepuls, HRV, Gewicht | Lesecode vorhanden, Berechtigung **nicht** beantragt | Lesecode vorhanden, Berechtigung **nicht** beantragt |
| Änderungen und Löschungen | Changes-Token, läuft nach 30 Tagen ohne Nutzung ab | Query Anchor |
| Hintergrund (aus) | WorkManager: nur mit Netz und genug Akku, ein Auftrag, höchstens drei Versuche mit wachsender Pause; Berechtigung nicht beantragt | HealthKit-Beobachtung und `BGAppRefreshTask` hinter `MYLVL_HEALTH_BACKGROUND`; nur kompiliert |

- Teilweise erlaubt: Android zeigt Trainings ohne die fehlenden Werte und einen Hinweis.
- iOS verrät nicht, ob Lesen abgelehnt wurde. Die App zeigt dann «Keine Trainings gefunden» mit Hinweis.
- HRV: Apple liefert SDNN, Health Connect RMSSD. Beide Werte bleiben getrennt und dürfen nicht verglichen werden.
- Synchronisiert wird beim Öffnen der Einstellungen, bei der Rückkehr in die App und per Knopf. Im Hintergrund entscheidet das
  Betriebssystem; eine feste Taktung ist nicht möglich.

## Datenschutz: Voraussetzungen vor einer Freigabe

Technische Einschätzung, keine Rechtsberatung. Gesundheitsdaten sind besonders schützenswert (DSG Art. 5, DSGVO Art. 9).

1. Ausdrückliche, getrennte Einwilligung je Zweck (Anzeige, EXP, Coach Peki), Widerruf mit Löschung, Datenschutzerklärung,
   Datenschutz-Folgenabschätzung, Auftragsbearbeitung und Speicherort bei Supabase.
2. EXP aus Gesundheitsdaten: Nur Trainings (Art, Dauer, Distanz) kommen dafür in Frage. Schlaf, Ruhepuls, HRV, Gewicht und
   Herzfrequenz sollen **nie** EXP geben. Ob Google die Spielmechanik als zulässigen Zweck anerkennt, ist vor der
   Einreichung zu klären.
3. Coach Peki: Eine Nutzung von Gesundheitsdaten braucht die bestehenden SW-/MED-Freigaben. Diese Arbeit ändert keine Sperre.
4. Health-Daten nicht für Werbung oder Datenhandel, nicht in iCloud, nicht in Logs.

## Was geprüft ist (nur erfundene Daten)

| Prüfung | Womit |
|---|---|
| Texterkennung ohne Netz: 8 erfundene Screenshots gleich gelesen wie in der PWA; Bewegungsmodell auf öffentlichem Testfoto; keine fremden Adressen | Chromium, `native/smoke/media.mjs` |
| Start, Anmeldelinks, Demo-Anmeldung, Neustart, Seiten, Import ohne Netz, Kamera verweigert/erlaubt/gewechselt, App-Wechsel während der Aufnahme, Speicher, Bewegungsmodell, Kontolöschung, Abmelden | Android-Emulator (API 34), `native/smoke/android.mjs` |
| Health Connect: Änderungen, Löschung, fehlende, teilweise und entzogene Berechtigung, Hintergrundprüfung bleibt aus | Android-Emulator |
| Start, Anmeldelinks, Neustart, Abmelden, Kontolöschung, Import und Bewegungsmodell aus dem App-Paket | iOS-Simulator, `ios/App/AppUITests` |
| Registrierung, Bestätigung, Passwort vergessen, Erneuern, abgebrochene und gefälschte Rückkehr von Google, Schreibsperre, Kontolöschung über alle Tabellen | lokales Supabase im CI-Rechner, `tests/native/` |
| Schreibsperre: jede Tabelle, jede schreibende Datenbankfunktion, alle Edge Functions; Erneuern, Abmelden, abgelaufene und gefälschte Token, fremde Konten, parallele Anfragen, Ausfall der Abfrage, CORS, normale Sitzung mit EXP und Coach Peki | lokales Supabase, `tests/native/previewLock.check.mjs` |
| Live-Prüfung, Buchungsweg, Teildeployment mit den echten alten Functions, Rollback, parallel gesperrte Sitzungen | lokales Supabase, `tests/native/previewRollback.check.mjs` |
| Abbruch, Wiederholung, Parallelität, Änderungen, Löschungen, Doppel, Position | `tests/universalSync.test.mjs` |
| HealthKit und iOS-Hintergrundprüfung | **nur kompiliert** |
| Google-Anmeldung bis zum Ende, Personal Preview gegen das echte Projekt, Wiederholungserkennung mit echter Person, Kamera auf iOS, echte Geräte | **nicht geprüft** |

**Bekannter Fehler ausserhalb dieses Auftrags (nicht korrigiert):** Wissenssuche, `tests/e2e/knowledge.e2e.mjs`, Tastaturtest «keyboard
alone can search». Bei hoher Rechnerlast erscheint nach schnellem Tippen von «taper» der Artikel nicht (Zeitüberschreitung). Auf
dem Stand vor #103 (`b953f37`) nachgestellt: 1 von 10 Läufen unter Last, ohne Last keiner. Vermutete Ursache: Das Suchfeld hängt am Wert
in der Adresse und verliert dabei Zeichen; nicht nachgewiesen.

Die Emulatortests laufen ohne Google-Play-Dienste. Im Emulator ist jeder Prozess mit deren Schriften-Dienst verbunden; starten die
Dienste nach dem Booten neu, beendet Android alle verbundenen Apps (`exit-info`: DEPENDENCY DIED). MYLVL braucht die Dienste nicht.

## Vor einer Store-Veröffentlichung

**Technisch**

| Punkt | Stand |
|---|---|
| Android Ziel-API 36 (Pflicht seit 31.08.2026) | erfüllt |
| iOS mit Xcode 26 / iOS-26-SDK (Pflicht seit 28.04.2026) | erfüllt (CI baut mit Xcode 26.6) |
| Keine nachgeladene Programmlogik (Apple 2.5.2) | OCR und Bewegungsmodell liegen in der App |
| Konto in der App löschen (Apple 5.1.1(v), Google) | gebaut und getestet, produktiv aus |
| Webseite für Löschanträge (Google) | fehlt |
| Mit Apple anmelden (Apple 4.8, wegen Google-Login) | Knopf vorbereitet und ausgeblendet; Apple-Konto und Supabase-Einrichtung fehlen |
| `PrivacyInfo.xcprivacy` | für `live` ausgefüllt; HealthKit-Daten verlassen das Gerät nicht. Vor der Einreichung prüfen |
| Berechtigungen | Kamera und Internet; Health nur in der Vorschau |
| Icons, Startbild | vorhanden |
| Version | `0.2.0`; Build-Nummer kommt aus `mobile-release.yml` |
| Signierung, AAB, TestFlight | Ablauf vorbereitet, Konten und Schlüssel fehlen |
| Test auf echten Geräten | offen |

**Rechtlich und mit den Plattformen zu klären**

- Google nennt für Health Connect «fitness and wellness, rewards, fitness coaching, …, games» als zulässige Zwecke. «Rewards» ist
  dort mit **finanziellen** Anreizen beschrieben, «games» verlangt laut Hilfe Spielen als Hauptzweck. Ob MYLVL (Fitness mit EXP) unter
  Fitness, Games oder beides fällt, ist in der «Health apps declaration» zu begründen. Eine Zusage liegt nicht vor. Eine
  Vorschauseite derselben Richtlinie nennt Rewards und Games nicht; vor der Einreichung den dann gültigen Text lesen.
- Apple verlangt für HealthKit Gesundheits- und Fitnesszwecke sowie die Nennung in der App-Beschreibung (2.5.1), verbietet Werbung mit
  diesen Daten, falsche Einträge und Ablage in iCloud (5.1.3). Eine Regel zu EXP oder virtuellen Belohnungen haben wir nicht gefunden.
- Medizinische Aussagen werden strenger geprüft (Apple 1.4.1): Coach Peki nicht als medizinisch beschreiben.
- Einwilligung, Aufbewahrung, Datenschutzerklärung, Mindestalter und Google Data Safety.

Quellen (31.12.2026): [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/),
[Kontolöschung](https://developer.apple.com/support/offering-account-deletion-in-your-app/),
[kommende Anforderungen](https://developer.apple.com/news/upcoming-requirements/), Google Play Hilfe
[16558241](https://support.google.com/googleplay/android-developer/answer/16558241),
[12991134](https://support.google.com/googleplay/android-developer/answer/12991134),
[13327111](https://support.google.com/googleplay/android-developer/answer/13327111),
[11926878](https://support.google.com/googleplay/android-developer/answer/11926878). Die Google-Seiten waren in dieser Umgebung nur
als Suchauszüge lesbar, nicht im Volltext.

## Erster Test auf einem Android-Handy

1. Im Browser des Handys bei GitHub anmelden, Draft-PR #105 öffnen, Checks › «Mobile Android build» › Artifacts ›
   `mylvl-android-demo-debug-apk` laden.
2. ZIP in «Dateien» öffnen, APK antippen, Installation aus dieser Quelle einmalig erlauben.
3. «Demo starten» antippen. Es ist kein MYLVL-Konto nötig; keine echten Zugangsdaten eingeben.
4. Die App ist rund 23 MB gross, weil Texterkennung und Bewegungsmodell enthalten sind.
5. Prüfen: Start, Aktivitäten, Avatar, Coach Peki, Einstellungen; Zurück-Taste; Tastatur; Flugmodus ein und aus; App schliessen
   und öffnen (Anmeldung bleibt, Demo-Daten beginnen neu); Screenshot-Import mit einem unkritischen Bild; Übungskamera erst
   ablehnen, dann erlauben, danach alles auch im Flugmodus; zuletzt «Konto löschen» (Passwort `demo-mylvl`).
6. Rückmeldung: Gerät, Android-Version und die Angabe unter Einstellungen › Version.
