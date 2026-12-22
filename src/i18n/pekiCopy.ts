// PEKI-specific copy (both languages). Imported only by the PEKI feature, so it ships with the PEKI chunk.

export const pekiCopy = {
  en: {
    eyebrow: "Coach Peki · YOUR RUNNING COACH", title: "A plan that fits your real life.", intro: "Clear weekly guidance shaped by your running, schedule and recovery.", load: "Plan and progress",
    saved: "Your current plan stays active until you review and confirm a replacement.", step: "Step", of: "of", race: "Your event", basics: "Your running", schedule: "Your schedule",
    raceIntro: "Start with the event. A goal time is optional and never treated as current fitness.", eventName: "Event name", eventDate: "Race date", distance: "Distance", goal: "Goal finish time (minutes, optional)",
    runningIntro: "Use recent, representative information. Unknown history stays unknown.", experience: "Experience", beginner: "Beginner", experienced: "Experienced", pro: "Pro",
    weekly: "Current running per week (km)", longest: "Longest run in last 30 days (km)", consistency: "Recent consistent training weeks (optional)", performanceDistance: "Recent race or benchmark distance (km, optional)", performanceTime: "Its time in minutes (optional)", benchmarks: "Known best times or tests (optional)", benchmarkHint: "Enter only results you know. Each result is a self-report; a race best and an ordinary training test are kept distinct.", halfMarathon: "Half marathon", marathon: "Marathon", resultKind: "Result type", bestTime: "Race best time", trainingTest: "Training test", selfReported: "Self-reported · not verified", easyPace: "Known easy pace (min/km, optional)", easyPaceDate: "Date this pace was typical (optional)", selfReportedPace: "Self-reported easy pace", paceContextOnly: "context only; keep it conversational", selfReportLimits: "Self-reported results are not verified. Older results remain context only; goal time is never treated as current fitness.", otherSports: "Other sports (optional)", otherSportName: "Sport", timeBasedPlan: "Time-based starter plan", timeBasedSessions: "time-based sessions", timeBasedSession: "Time-based session", unknown: "Unknown",
    scheduleIntro: "Choose the days you can usually run.", runDays: "Available running days", longDay: "Preferred long-run day", recovery: "How has recovery felt lately?",
    fresh: "Fresh", normal: "Normal", tired: "Often tired", veryTired: "Very tired", limitation: "Training limitation (optional)", limitationHint: "Keep it brief; this is not a medical assessment.",
    back: "Back", next: "Continue", preview: "Preview my plan", currentPlan: "Current plan", previewTitle: "Plan preview", peak: "Calculated peak weekly volume", evidence: "Estimate confidence", confidenceLimited: "Limited", confidenceModerate: "Moderate", confidenceStrong: "Stronger history",
    confirm: "Confirm and save plan", cancel: "Cancel preview", savedNotice: "New plan saved. Your previous version remains in history.", estimateNote: "This is a transparent planning heuristic, not a validated safety limit or a promise of race performance.",
    yourEvent: "YOUR EVENT", goalPace: "Goal pace (arithmetic only)", currentWeek: "Week", insight: "COACH NOTE", thisWeek: "THIS WEEK", sessions: "sessions", complete: "completed", planned: "planned", noCatchup: "Missed training does not need to be caught up.",
    prev: "Previous week", nextWeek: "Next week", todayWeek: "Current week", rests: "Rest day", detail: "Workout details", purpose: "Purpose", effort: "Effort", structure: "Session",
    run: "Start reflection", missed: "Mark missed", linked: "Linked to an existing run · no extra EXP.", remaining: "YOUR PLAN", warnings: "Review notes", raceDay: "Race day", raceReminder: "Follow the event organizer's safety guidance. Coach Peki cannot promise a finish time.",
    history: "previous plan version(s) kept", edit: "Edit event / preview a replacement", reflect: "Reflect on workout", reflectIntro: "Optionally link a run already saved in CP. This never creates an activity or EXP.", existingRun: "Saved running activity", self: "Self-reported", rpe: "Effort", recoveryLabel: "Recovery", painLabel: "Pain / discomfort", none: "None", mild: "Mild", affects: "Affected the workout", saveFeedback: "Save reflection", close: "Close",
    noData: "Not enough data yet", login: "Sign in to keep your private training plan saved.", loading: "Loading your plan…", createTitle: "Create your training plan", dbError: "CP storage is not ready. The owner-approved additive database migration must be applied first.",
    beforePlan: "Plan starts later", afterEvent: "After the event",
    phase: { base: "Foundation", build: "Build", specific: "Race-specific", peak: "Peak", taper: "Taper", race: "Race week" } as Record<string, string>,
  },
  de: {
    eyebrow: "Coach Peki · DEIN LAUFCOACH", title: "Ein Plan für deinen Alltag.", intro: "Klare Wochenübersicht, abgestimmt auf deine Läufe, Zeit und Erholung.", load: "Plan und Fortschritt",
    saved: "Dein aktueller Plan bleibt bestehen, bis du einen Ersatz prüfst und bestätigst.", step: "Schritt", of: "von", race: "Dein Event", basics: "Dein Lauftraining", schedule: "Deine Woche",
    raceIntro: "Zuerst das Event. Die Zielzeit ist optional und gilt nicht als aktuelle Fitness.", eventName: "Eventname", eventDate: "Renntag", distance: "Distanz", goal: "Zielzeit in Minuten (optional)",
    runningIntro: "Nutze aktuelle, typische Angaben. Unbekannte Trainingshistorie bleibt unbekannt.", experience: "Erfahrung", beginner: "Einsteiger/in", experienced: "Erfahren", pro: "Profi",
    weekly: "Aktuelle Laufkilometer pro Woche", longest: "Längster Lauf in den letzten 30 Tagen (km)", consistency: "Regelmässige Trainingswochen (optional)", performanceDistance: "Letzter Wettkampf oder Testlauf (km, optional)", performanceTime: "Dessen Zeit in Minuten (optional)", benchmarks: "Bekannte Bestzeiten oder Testläufe (optional)", benchmarkHint: "Nur bekannte Resultate eintragen. Jede Angabe ist selbst gemeldet; Wettkampfbestzeit und normaler Testlauf bleiben unterscheidbar.", halfMarathon: "Halbmarathon", marathon: "Marathon", resultKind: "Art des Resultats", bestTime: "Wettkampfbestzeit", trainingTest: "Trainings-Testlauf", selfReported: "Selbst gemeldet · nicht überprüft", easyPace: "Bekannte lockere Pace (min/km, optional)", easyPaceDate: "Datum, an dem diese Pace typisch war (optional)", selfReportedPace: "Selbst gemeldete lockere Pace", paceContextOnly: "nur Kontext; Gesprächstempo beibehalten", selfReportLimits: "Selbst gemeldete Resultate sind nicht überprüft. Ältere Resultate bleiben Kontext; die Zielzeit gilt nie als aktuelle Leistungsfähigkeit.", otherSports: "Weitere Sportarten (optional)", otherSportName: "Sportart", timeBasedPlan: "Zeitbasierter Einstiegsplan", timeBasedSessions: "zeitbasierte Einheiten", timeBasedSession: "Zeitbasierte Einheit", unknown: "Unbekannt",
    scheduleIntro: "Wähle die Tage, an denen du üblicherweise laufen kannst.", runDays: "Mögliche Lauftage", longDay: "Bevorzugter langer Lauf", recovery: "Wie fühlte sich deine Erholung zuletzt an?",
    fresh: "Erholt", normal: "Normal", tired: "Oft müde", veryTired: "Sehr müde", limitation: "Trainingshinweis (optional)", limitationHint: "Kurz halten; dies ist keine medizinische Beurteilung.",
    back: "Zurück", next: "Weiter", preview: "Planvorschau erstellen", currentPlan: "Aktueller Plan", previewTitle: "Planvorschau", peak: "Berechneter Wochenhöhepunkt", evidence: "Vertrauen in die Schätzung", confidenceLimited: "Begrenzt", confidenceModerate: "Mittel", confidenceStrong: "Bessere Datenlage",
    confirm: "Plan bestätigen und speichern", cancel: "Vorschau abbrechen", savedNotice: "Neuer Plan gespeichert. Die vorherige Version bleibt im Verlauf.", estimateNote: "Eine nachvollziehbare Planungsheuristik, keine validierte Sicherheitsgrenze und kein Leistungsversprechen.",
    yourEvent: "DEIN EVENT", goalPace: "Zielpace (nur rechnerisch)", currentWeek: "Woche", insight: "COACH-HINWEIS", thisWeek: "DIESE WOCHE", sessions: "Einheiten", complete: "erledigt", planned: "geplant", noCatchup: "Ausgefallenes Training musst du nicht nachholen.",
    prev: "Vorherige Woche", nextWeek: "Nächste Woche", todayWeek: "Aktuelle Woche", rests: "Ruhetag", detail: "Details", purpose: "Zweck", effort: "Belastung", structure: "Einheit",
    run: "Rückmeldung", missed: "Als ausgefallen markieren", linked: "Mit vorhandenem Lauf verknüpft · keine zusätzliche EXP.", remaining: "DEIN PLAN", warnings: "Hinweise", raceDay: "Renntag", raceReminder: "Folge den Sicherheitshinweisen des Veranstalters. Coach Peki verspricht keine Zielzeit.",
    history: "frühere Planversion(en) gespeichert", edit: "Event ändern / Ersatz vorschauen", reflect: "Training reflektieren", reflectIntro: "Optional einen bereits in CP gespeicherten Lauf verknüpfen. Es entstehen keine Aktivität und keine EXP.", existingRun: "Gespeicherter Lauf", self: "Selbst gemeldet", rpe: "Anstrengung", recoveryLabel: "Erholung", painLabel: "Schmerz / Beschwerden", none: "Keine", mild: "Leicht", affects: "Training beeinträchtigt", saveFeedback: "Rückmeldung speichern", close: "Schliessen",
    noData: "Noch zu wenig Daten", login: "Melde dich an, damit dein Trainingsplan privat gespeichert wird.", loading: "Dein Plan wird geladen…", createTitle: "Trainingsplan erstellen", dbError: "Der CP-Speicher ist noch nicht eingerichtet. Zuerst muss die freigegebene additive Datenbankmigration angewendet werden.",
    beforePlan: "Plan beginnt später", afterEvent: "Nach dem Event",
    phase: { base: "Grundlage", build: "Aufbau", specific: "Eventspezifisch", peak: "Spitze", taper: "Taper", race: "Renntag" } as Record<string, string>,
  },
};
type PekiLocale = "de" | "en";
export function localizePekiEngineText(text: string, locale: PekiLocale) {
  if (locale === "en") {
    const map: [string, string][] = [
      ["Du hast Schmerzen angegeben, die das Training beeinflussen.", "You reported pain that affects training. Pause automatic progression and seek professional advice for persistent or worsening symptoms. Coach Peki does not diagnose."],
      ["Die Einheit war außergewöhnlich belastend.", "That session felt unusually demanding. Prioritize recovery; replace the next hard session with an easy run or rest for now."],
      ["Ein verpasster Lauf wird nicht nachgeholt", "A missed run is not made up or stacked onto the next day. The rest of the plan stays unchanged for now."],
      ["Kein Nachholen nötig", "No need to make up missed training — recovery is part of the plan."],
      ["Plan wie vorgesehen fortsetzen", "Continue the plan as written."],
      ["Noch nicht genug Daten", "Not enough data yet"],
      ["PEKI braucht mehrere aktuelle Läufe", "Coach Peki needs several recent runs before it can describe your preparation."],
      ["Die Vorbereitung geht in die Entlastung.", "Training is tapering. Do not make up missed sessions."],
      ["Die geplanten längeren und kontrollierten Einheiten", "Planned long and controlled sessions are building event-specific preparation gradually."],
      ["Es wurde keine verlässliche aktuelle Laufbasis angegeben.", "No reliable current running base was supplied."],
      ["Wettkampfbestzeiten und Trainings-Tests sind selbst gemeldet und wurden nicht unabhängig überprüft.", "Race best times and training tests are self-reported and have not been independently verified."],
      ["Die selbst gemeldete lockere Pace ist undatiert oder älter und bleibt Kontext; sie wird nicht als Pace-Vorgabe verwendet.", "The self-reported easy pace is undated or old and remains context only; it is not used as a pace prescription."],
      ["Grundlage. Regelmässiges lockeres Laufen und Erholung etablieren.", "Foundation. Establish repeatable easy running and recovery."],
    ];
    return map.find(([from]) => text.startsWith(from))?.[1] ?? text;
  }
  const map: [string, string][] = [
    // Phase 9.5b: display name of the engine text (the engine string itself stays unchanged).
    ["PEKI braucht mehrere aktuelle Läufe", "Coach Peki braucht mehrere aktuelle Läufe, bevor er deine Vorbereitung einordnet."],
    ["Training history is limited.", "Die Trainingshistorie ist begrenzt. Die ersten Wochen sind bewusst vorsichtig geplant."],
    ["Your longest recent run is high", "Dein längster Lauf ist im Verhältnis zum Wochenumfang hoch. Bitte prüfe beide Angaben."],
    ["Preparation time is short", "Die Vorbereitung ist für diese Distanz kurz. Fehlende Vorbereitung lässt sich nicht nachholen."],
    ["Reported running volume is low", "Der gemeldete Laufumfang ist für diese Distanz niedrig. Das ist ein Planungshinweis, keine Prognose."],
    ["Goal pace is arithmetic only.", "Die Zielpace ist nur rechnerisch und gilt nicht als aktuelle Fitness: Wettkampftempo-Einheiten nutzen deine aktuelle Modellschätzung (oder das Ziel, wenn es langsamer ist). Eine Zielzeit ist nicht garantiert."],
    // Phase 9.5d.2 (engine 1.2.0)
    ["Your race or test results are undated, older than 60 days", "Deine Wettkampf- oder Testergebnisse sind undatiert, älter als 60 Tage oder ausserhalb des unterstützten Bereichs. Die Einheiten nutzen Belastungshinweise, bis ein neueres Ergebnis vorliegt."],
    ["Your recent race or test results point to different fitness levels.", "Deine aktuellen Wettkampf- oder Testergebnisse deuten auf unterschiedliche Fitness hin. PEKI nutzt für die Pace das vorsichtigere."],
    ["Protective plan", "Schonplan: Du hast eine Einschränkung oder sehr müde Erholung angegeben. Intensität ist pausiert, der Umfang bleibt unter deinem jüngsten Niveau und lange Läufe werden nicht länger. Hole bei anhaltenden, stärkeren oder bewegungsverändernden Schmerzen fachlichen Rat ein; aktualisiere den Plan, sobald du beschwerdefrei bist."],
    ["Recovery is reported as often tired.", "Deine Erholung ist oft müde. Schnelleres Laufen beschränkt sich auf Steigerungen und gelegentliche Progressionsläufe, bis die Erholung besser ist; aktualisiere dann den Plan."],
    ["Your reported weekly distance and your recorded runs differ clearly.", "Dein angegebener Wochenumfang und deine erfassten Läufe weichen deutlich voneinander ab. PEKI nutzt für die Einschätzung die vorsichtigere Trainingshistorie."],
    ["Your available days leave no easy day between demanding sessions", "Deine verfügbaren Tage lassen keinen lockeren Tag zwischen anspruchsvollen Einheiten. PEKI hält die übrigen Läufe deshalb locker; verteiltere Lauftage ermöglichen eine Qualitätseinheit."],
    // Historical warnings and proposal texts of plans before Running Only (engine ≤ 1.1.0, rule version ≤ 6.10.9.2):
    // kept so stored plans stay readable in German; no longer produced.
    ["Your long run is next to a football or other sport day.", "Dein langer Lauf liegt neben einem Fussball- oder anderen Sporttag. Halte diese Einheit locker oder wähle einen anderen Tag für den langen Lauf."],
    ["Protective week.", "Schonwoche. Alle Läufe locker und schmerzfrei halten; bei anhaltenden Beschwerden fachlichen Rat einholen."],
    ["Football and other demanding sports", "Fussball und andere intensive Sportarten zählen als zusätzliche Belastung."],
    ["Recent week-to-week consistency is unknown.", "Die Regelmässigkeit der letzten Trainingswochen ist unbekannt. Die Schätzung nutzt deshalb einen vorsichtigen Standardwert."],
    ["No recent performance result was supplied.", "Es wurde kein aktueller Wettkampf oder Testlauf angegeben. Die Einheiten nutzen Belastungshinweise statt erfundener Tempi."],
    ["You entered a training limitation.", "Du hast einen Trainingshinweis eingetragen. Bei anhaltenden oder stärkeren Beschwerden hole fachlichen Rat ein."],
    ["No reliable current running base was supplied.", "Es wurde keine verlässliche aktuelle Laufbasis angegeben. Die Einheiten sind kurz und zeitbasiert; es gibt keine erfundenen Pace-Zonen."],
    ["Race best times and training tests are self-reported and have not been independently verified.", "Wettkampfbestzeiten und Trainings-Tests sind selbst gemeldet und nicht unabhängig überprüft."],
    ["The self-reported easy pace is undated or old and remains context only; it is not used as a pace prescription.", "Die selbst gemeldete lockere Pace ist undatiert oder älter und bleibt Kontext; sie wird nicht als Vorgabe verwendet."],
    ["Foundation. Establish repeatable easy running and recovery.", "Grundlage. Regelmässiges lockeres Laufen und Erholung etablieren."],
    // Phase 8.4d: the remaining week objectives of the plan engine (previously shown in English).
    ["Race week. Keep the remaining schedule light and follow the event's guidance.", "Rennwoche. Den Rest der Woche locker halten und den Hinweisen des Veranstalters folgen."],
    ["Recovery week. Absorb training and do not add missed sessions.", "Erholungswoche. Training verarbeiten und ausgefallene Einheiten nicht nachholen."],
    ["Taper. Reduce volume while keeping familiar easy movement; do not cram missed training.", "Taper. Umfang reduzieren, gewohnte lockere Bewegung beibehalten; verpasstes Training nicht nachholen."],
    ["Peak preparation. Hold the load that your recent training supports; no extra sessions are required.", "Spitzenvorbereitung. Die Belastung halten, die dein jüngstes Training trägt; zusätzliche Einheiten sind nicht nötig."],
    ["Event-specific preparation. Practise sustainable effort without forcing target pace.", "Eventspezifische Vorbereitung. Eine haltbare Belastung üben, ohne die Zielpace zu erzwingen."],
    ["Development. Build from the reported routine and review recovery each week.", "Aufbau. Von der gemeldeten Routine aus steigern und die Erholung jede Woche prüfen."],
  ];
  return map.find(([from]) => text.startsWith(from))?.[1] ?? text;
}
export const localizePekiPhase = (phase: string, locale: PekiLocale) => pekiCopy[locale].phase[phase] ?? phase;
export function localizePekiWorkoutText(text: string, locale: PekiLocale) {
  if (locale === "en") return text;
  const replacements: [string, string][] = [
    // Phase 9.5d.2 (engine 1.2.0): full sentences first, because shorter keys below are replaced as substrings.
    ["Easy run RPE 3–4; strides quick but relaxed, RPE 6–7, never sprints", "Lockerer Lauf RPE 3–4; Steigerungen schnell, aber locker, RPE 6–7, nie sprinten"],
    ["Very easy, RPE 2–3; shorten or rest if tired", "Sehr locker, RPE 2–3; bei Müdigkeit kürzen oder pausieren"],
    ["Comfortably hard, RPE 6–7; controlled breathing", "Angenehm hart, RPE 6–7; kontrollierte Atmung"],
    ["Steady and comfortably hard, RPE 6; even effort", "Gleichmässig und angenehm hart, RPE 6; konstante Belastung"],
    ["Hard but controlled, RPE 7–8; equal effort for every repeat", "Hart, aber kontrolliert, RPE 7–8; gleiche Belastung bei jeder Wiederholung"],
    ["Playful, RPE 5–7 on the surges; easy in between", "Spielerisch, RPE 5–7 in den Tempoabschnitten; dazwischen locker"],
    ["Start easy RPE 3–4, finish steady RPE 5–6", "Locker beginnen (RPE 3–4), zügig beenden (RPE 5–6)"],
    ["Event effort, RPE 6–8 depending on distance; stay controlled", "Wettkampfbelastung, RPE 6–8 je nach Distanz; kontrolliert bleiben"],
    ["Easy RPE 3–4, race-pace block RPE 6–7", "Locker RPE 3–4, Wettkampftempo-Block RPE 6–7"],
    ["Gentle movement after a demanding day; it is optional when recovery is poor.", "Sanfte Bewegung nach einem anstrengenden Tag; bei schlechter Erholung optional."],
    ["Keep running form and leg speed with very little fatigue.", "Laufstil und Beinschnelligkeit mit sehr wenig Ermüdung erhalten."],
    ["Raise the effort you can sustain for a long time; each repeat should feel repeatable.", "Die lange haltbare Belastung verbessern; jede Wiederholung soll wiederholbar wirken."],
    ["Practise a continuous, controlled faster effort without racing it.", "Eine durchgehende, kontrollierte schnellere Belastung üben, ohne sie als Rennen zu laufen."],
    ["A short, higher-intensity stimulus; stop the set early if form or effort slips.", "Ein kurzer, intensiverer Reiz; die Serie früher beenden, wenn Laufstil oder Belastung nachlassen."],
    ["Unstructured speed play by feel; a gentle introduction to faster running.", "Tempospiel nach Gefühl; ein sanfter Einstieg in schnelleres Laufen."],
    ["Finish a run at a steady effort while staying in control.", "Einen Lauf zügig und kontrolliert beenden."],
    ["Rehearse the effort of your event in manageable portions.", "Die Belastung deines Wettkampfs in gut machbaren Abschnitten üben."],
    ["Practise event effort late in a long run; skip the block if the long run already feels hard.", "Wettkampfbelastung spät im langen Lauf üben; den Block auslassen, wenn sich der lange Lauf schon schwer anfühlt."],
    ["Short, very relaxed running. Walk breaks are fine; skip it if you feel unusually tired.", "Kurz und sehr locker laufen. Gehpausen sind in Ordnung; bei ungewöhnlicher Müdigkeit auslassen."],
    ["Easy conversational effort; defer quality work.", "Lockeres Gesprächstempo; Qualitätstraining verschieben."],
    ["Easy conversational effort; stop if pain worsens.", "Lockeres Gesprächstempo; abbrechen, wenn Schmerzen zunehmen."],
    ["Easy conversational effort; consider the recorded football session.", "Lockeres Gesprächstempo; die erfasste Fussballeinheit berücksichtigen."],
    ["Rest and reassess; no diagnosis.", "Pausieren und neu beurteilen; keine Diagnose."],
    ["Long run with race-pace block", "Langer Lauf mit Wettkampftempo-Block"], ["Easy run with strides", "Lockerer Lauf mit Steigerungen"],
    ["Recovery run", "Regenerationslauf"], ["Threshold intervals", "Schwellenintervalle"], ["Tempo run", "Tempodauerlauf"],
    ["Progression run", "Progressionslauf"], ["Race-pace session", "Wettkampftempo-Einheit"], ["Fartlek", "Fahrtspiel"], ["Intervals", "Intervalle"],
    ["Long easy run", "Langer lockerer Lauf"], ["Easy run-walk", "Lockerer Lauf-Geh-Einstieg"], ["Easy run", "Lockerer Lauf"], ["Controlled quality session", "Kontrollierte Tempoeinheit"], ["Race day", "Renntag"],
    ["Build endurance while keeping the effort relaxed; shorten it if recovery is poor.", "Ausdauer locker aufbauen; bei ungenügender Erholung verkürzen."],
    ["Build running tolerance gradually while staying comfortable.", "Laufbelastung schrittweise und im Wohlfühlbereich aufbauen."],
    ["Easy, conversational effort, RPE 2–3; no pace target.", "Locker, Gesprächstempo, RPE 2–3; keine Pace-Vorgabe."], ["Easy conversational effort; no pace target.", "Lockeres Gesprächstempo; keine Pace-Vorgabe."],
    ["Alternate 1 minute of easy running with 2 minutes of walking. Repeat only while comfortable; walk or stop if needed.", "Abwechselnd 1 Minute locker laufen und 2 Minuten gehen. Nur wiederholen, solange es sich gut anfühlt; bei Bedarf gehen oder abbrechen."],
    ["Practice controlled sustained effort; this is not an all-out test.", "Kontrollierte Belastung üben; kein Maximaltest."], ["Build repeatable easy training and leave room to recover.", "Lockere, regelmässige Läufe aufbauen und Erholung einplanen."],
    ["Controlled, RPE 6–7; finish with control", "Kontrolliert, RPE 6–7; mit Reserven beenden"], ["Easy, conversational effort, RPE 3–4", "Locker, Gesprächstempo, RPE 3–4"],
    ["Continuous relaxed running. Use the talk test; pace targets are omitted unless current fitness data supports them.", "Durchgehend locker laufen. Gesprächstest nutzen; Tempi gibt es nur bei ausreichenden Fitnessdaten."],
    ["Continuous relaxed running. Fuel and hydrate appropriately for your duration; slow down or shorten if effort rises unusually.", "Durchgehend locker laufen. Verpflegung der Dauer anpassen; bei ungewöhnlicher Belastung Tempo reduzieren oder verkürzen."],
    ["Follow the event's own safety, pacing and fueling guidance. Start controlled; no result is guaranteed.", "Sicherheits-, Tempo- und Verpflegungshinweise des Veranstalters beachten. Kontrolliert starten; ein Ergebnis ist nicht garantiert."],
    ["User-paced event effort; the plan does not prescribe goal pace as current fitness.", "Selbst eingeteilte Eventbelastung; die Zielpace gilt nicht als aktuelle Fitness."],
  ];
  return replacements.reduce((value, [from, to]) => value.replace(from, to), text);
}
