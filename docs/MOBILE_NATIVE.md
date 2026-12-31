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

**Android und Google-Play-Dienste:** AndroidX lädt sonst beim Start eine Emoji-Schrift über die Play-Dienste. Starten diese neu (zum
Beispiel bei ihrem Update), beendet Android jede verbundene App. Der Start-Eintrag ist deshalb im Manifest entfernt. Die
Phase-1-APK aus #103 enthält ihn noch.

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
- `native-server.yml`: Anmeldung, Schreibsperre und Kontolöschung gegen ein lokales Wegwerf-Supabase im CI-Rechner.
- `mobile-ios.yml`: Simulator-Build und -Tests, Build mit HealthKit, unsigniertes Geräte-Archiv als Probe. Der Webteil entsteht unter Linux: In
  `src/features/camera/` liegen `NoseCounter.tsx` und `noseCounter.ts`; macOS unterscheidet die Namen nicht.
- `mobile-release.yml`: **vorbereitet, nie ausgeführt.** Nur von Hand, nur auf `main`, lädt nichts in einen Store.
  Braucht die GitHub-Umgebung `mobile-release` mit Pflicht-Freigabe und:
  - Variablen `MYLVL_SUPABASE_URL`, `MYLVL_SUPABASE_PUBLISHABLE_KEY`, `APPLE_TEAM_ID`
  - Secrets `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`,
    `ANDROID_UPLOAD_KEY_PASSWORD`, `APPLE_API_KEY_BASE64`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER_ID`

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
   Entsperren.
2. Die App öffnet das Konto erst, wenn der Server `readOnly: true` bestätigt. Ohne die Server-Änderung zeigt sie nichts an.
3. Edge Functions schreiben mit Service-Role und sehen diese Sperre nicht. `_shared/previewLock.ts` lässt für gesperrte
   Sitzungen nur aufgelistete Leseaktionen zu. **Der Einbau in `award-activity`, `garmin-personal`, `peki-adaptive` und
   `peki-scientific` ist nicht erfolgt** (Überschneidung mit PR #100, eigene Freigabe nötig). Bis dahin sperrt dort nur die App.

Vor einer Auslieferung nötig, je mit Freigabe: `supabase/proposals/native_preview_readonly.sql` als Migration (setzt
`pgrst.db_pre_request` für alle Anfragen; Lasttest und Rückbau im Entwurf), Einbau und Deployment der vier Edge Functions,
Rücksprungadresse der Preview in Supabase, Lauf von `mobile-release.yml` mit `personal-preview-android`.

Bekannte Grenzen: Zwischen Anmeldung und Sperre liegt ein kurzer Moment. Änderungen am Auth-Konto selbst (Passwort, E-Mail) sperrt
nur die App. Eine Google-Anmeldung mit unbekanntem Konto würde auf dem Server ein neues Konto anlegen.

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
| Abbruch, Wiederholung, Parallelität, Änderungen, Löschungen, Doppel, Position | `tests/universalSync.test.mjs` |
| HealthKit und iOS-Hintergrundprüfung | **nur kompiliert** |
| Google-Anmeldung bis zum Ende, Personal Preview gegen das echte Projekt, Wiederholungserkennung mit echter Person, Kamera auf iOS, echte Geräte | **nicht geprüft** |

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
