# MYLVL – Native Apps für iOS und Android (Grundlage)

Stand: Draft-PR #103, nicht gemergt, nichts deployt. Die Web-App bleibt das Hauptprodukt und ändert sich nicht: Der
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
| Prüf- und Testskripte | `native/tools/`, `native/smoke/` |

Capacitor 8 statt 9, weil Version 9 Node 24 verlangt und das Repository auf Node 22 festgelegt ist.

**Neue Module:** `src/native/` darf `src/services/` und `src/state/` nicht importieren. Der Supabase-Client wird aus der
Plattformnaht erzeugt; ein Rückimport verhindert den Start der App (abgesichert in `tests/nativeShell.test.mjs`).

## Vorläufige Kennungen (vor der ersten Store-Einreichung bestätigen)

| Kennung | Wert | Später änderbar? |
|---|---|---|
| Android `applicationId`, iOS Bundle ID | `ch.mylvl.app` | Nach der ersten Veröffentlichung nicht mehr |
| Rücksprungadresse der Anmeldung | `ch.mylvl.app://auth/callback` | Ja, zusammen mit Supabase |
| App-Name | CP – Coach Peki | Ja |

Die Kennung steht in `capacitor.config.json`, `src/native/config.ts`, `android/app/build.gradle`,
`android/app/src/main/res/values/strings.xml`, beiden `Info*.plist` und `project.pbxproj`. Ein Test prüft die meisten davon.

## Build-Profile

`npm run build:native` braucht `VITE_NATIVE_PROFILE`; ohne oder mit falschem Profil bricht der Build ab.

| Profil | Backend | Schreiben | Verwendung |
|---|---|---|---|
| `demo` | erfunden, in der App, im Speicher | nur im Speicher, weg beim Schliessen | alle CI-Builds und Test-APKs |
| `readonly` | echtes Supabase-Projekt | in der App gesperrt ausser Anmelden, Erneuern, Abmelden | vorbereitet, nicht gebaut |
| `live` | echtes Supabase-Projekt | normal | nur freigegebene Store-Builds |

`readonly` ist eine Sperre in der App, kein Schutz auf dem Server. `VITE_NATIVE_HEALTH=1` schaltet die Health-Vorschau ein,
`VITE_NATIVE_APPLE_SIGN_IN=1` den vorbereiteten Knopf «Mit Apple anmelden». Geheime Schlüssel im Bundle führen zum
Abbruch (`assertPublicKey`, `native/tools/check-bundle.mjs`).

## Cloud-Builds (GitHub Actions)

- `mobile-android.yml`: Demo-APK (`mylvl-android-demo-debug-apk`), Health-Vorschau-APK, Lint, unsigniertes
  Release-Bundle als Probe, Emulatortests.
- `mobile-ios.yml`: Simulator-Build und -Tests, Build mit HealthKit. Der Webteil entsteht unter Linux: In
  `src/features/camera/` liegen `NoseCounter.tsx` und `noseCounter.ts`; macOS unterscheidet die Namen nicht.
- `mobile-release.yml`: **vorbereitet, nie ausgeführt.** Nur von Hand, nur auf `main`, lädt nichts in einen Store.
  Braucht die GitHub-Umgebung `mobile-release` mit Pflicht-Freigabe und:
  - Variablen `MYLVL_SUPABASE_URL`, `MYLVL_SUPABASE_PUBLISHABLE_KEY`, `APPLE_TEAM_ID`
  - Secrets `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`,
    `ANDROID_UPLOAD_KEY_PASSWORD`, `APPLE_API_KEY_BASE64`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER_ID`

Jeder CI-Lauf signiert die Debug-APK mit einem neuen Wegwerfschlüssel. Vor einer neuen Version die alte App deinstallieren.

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

## Universal Sync

```
Quelle ─► Adapter (readChanges: Seiten + Position) ─► normalizeExternalActivity ─► Sink (idempotent) ─► Position speichern
```

- Kennung: `source:externalId`. Zeiten sind UTC mit separatem Zeitversatz; fehlende Messwerte bleiben `null`.
- Die Position rückt erst vor, wenn die Daten dauerhaft gespeichert sind. Ein Abbruch wiederholt höchstens eine Seite.
- Parallele Starts teilen sich einen Lauf. Drei Versuche je Seite, danach automatische Wartezeit (5 Minuten bis 6 Stunden);
  der Knopf umgeht sie. Eine abgelaufene Position führt einmal zum Neueinlesen des Fensters.
- Meldet sich jemand ab oder wechselt das Konto, wird nichts mehr übernommen.
- Mögliche Doppel über Quellen (Start innert 15 Minuten, Distanz oder Dauer innert 10 %) sind **nur Vorschläge**, wie es
  `AGENTS.md` verlangt.

**Noch nicht angeschlossen** sind Garmin, Screenshot, manuelle Einträge und Strava: Die Namen sind reserviert, Adapter gibt es
nur für Health Connect und Apple Health.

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
| Hintergrund | WorkManager-Prüfung vorbereitet, Berechtigung nicht beantragt | Beobachtung nur bei laufender App |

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

## Was geprüft ist (nur Demo-Profil, erfundene Daten)

| Prüfung | Womit |
|---|---|
| Start, sicherer Bereich, gefälschte und abgebrochene Anmeldelinks, Demo-Anmeldung, Neustart, Hintergrund, sieben Seiten, Zurück-Taste, Offline-Hinweis, Kamera abgelehnt und erlaubt, Dateiauswahl, Screenshot-Import mit echter Texterkennung, Abmelden | Android-Emulator (API 34), `native/smoke/android.mjs` |
| Health Connect: Seiten, Nachzügler, Änderungen, Löschung, fehlende Berechtigung; Vorschau ablehnen, erlauben, entziehen, keine EXP | Android-Emulator mit erfundenen Trainings |
| Start, Anmeldelinks, Demo-Anmeldung, Neustart, Hintergrund, Abmelden | iOS-Simulator, `ios/App/AppUITests` |
| HealthKit | **nur kompiliert**, keine Abfrage ausgeführt |
| Google-Login, E-Mail-Links, `readonly` und `live`, Wiederholungserkennung mit echter Person, Kamera und Import auf iOS, Hintergrundprüfung, echte Geräte | **nicht geprüft** |

## Offen vor einer Store-Veröffentlichung

| Punkt | Grund |
|---|---|
| Konto in der App löschen | Pflicht bei Apple (5.1.1) und Google; fehlt in MYLVL insgesamt |
| Mit Apple anmelden | Apple 4.8, weil Google-Login angeboten wird; Knopf vorbereitet, Einrichtung fehlt |
| Texterkennung und Bewegungserkennung in die App packen | Beide laden Programmcode von jsDelivr; heikel bei Apple 2.5.2 und offline nicht nutzbar |
| Google «Health apps declaration», Data Safety, Apple-Datenschutzangaben | Pflichtangaben; `PrivacyInfo.xcprivacy` ist vor `live` zu ergänzen |
| Test auf echten Geräten | Emulator und Simulator ersetzen ihn nicht |

Quellen (abgerufen am 31.12.2026): Apple App Review Guidelines; Google Play Hilfe 16558241 und 14738291; Android-Dokumentation
zu Health Connect (get-started, read-data, sync-data, declare-access).

## Erster Test auf einem Android-Handy

1. Im Browser des Handys bei GitHub anmelden, Draft-PR #103 öffnen, Checks › «Mobile Android build» › Artifacts ›
   `mylvl-android-demo-debug-apk` laden.
2. ZIP in «Dateien» öffnen, APK antippen, Installation aus dieser Quelle einmalig erlauben.
3. «Demo starten» antippen. Es ist kein MYLVL-Konto nötig; keine echten Zugangsdaten eingeben.
4. Prüfen: Start, Aktivitäten, Avatar, Coach Peki, Einstellungen; Zurück-Taste; Tastatur; Flugmodus ein und aus; App schliessen
   und öffnen (Anmeldung bleibt, Demo-Daten beginnen neu); Screenshot-Import mit einem unkritischen Bild; Übungskamera erst
   ablehnen, dann erlauben.
5. Rückmeldung: Gerät, Android-Version und die Angabe unter Einstellungen › Version.
