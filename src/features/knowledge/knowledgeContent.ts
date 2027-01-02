/**
 * CP knowledge library (Phase 8.5): structured, static and bilingual content. It is bundled only with the lazy
 * /faq page chunk; no database, no external AI. Statements about the app follow the implemented code:
 * shared/domain/exp/gameEngine.ts (EXP rates, limits, levels, seasons), shared/domain/camera/cameraValidation.ts,
 * shared/domain/exp/awardService.ts, shared/domain/peki/* (plan, forecasts, paces, adaptation, missed sessions),
 * src/features/import/screenshotOcr.ts and supabase/functions/garmin-personal. Scientific statements cite only
 * sources from the verified PEKI register (shared/domain/peki/pekiKnowledge.ts, PEKI_SOURCES). CP product rules
 * are labelled as such and are never presented as research thresholds. tests/knowledgeLibrary.test.mjs checks
 * structure, source IDs and the documented numbers against the code.
 */
export type Loc = { readonly de: string; readonly en: string };
export type KnowledgeCategoryId = "coach" | "training" | "forecast" | "exp" | "camera" | "import" | "privacy";
/** science: summarises research · cp: describes CP's own rules · mixed: both, clearly separated. */
export type KnowledgeBasis = "science" | "cp" | "mixed";
export type KnowledgeFaq = { readonly id: string; readonly category: KnowledgeCategoryId; readonly q: Loc; readonly a: Loc; readonly article?: string };
export type KnowledgeSectionKind = "meaning" | "why" | "cp" | "example" | "limits";
export type KnowledgeArticle = {
  readonly id: string;
  readonly category: KnowledgeCategoryId;
  readonly basis: KnowledgeBasis;
  readonly title: Loc;
  readonly summary: Loc;
  readonly sections: Readonly<Partial<Record<KnowledgeSectionKind, readonly Loc[]>>>;
  /** IDs from PEKI_SOURCES. Empty for articles that only describe CP's own rules. */
  readonly sources: readonly string[];
  /** Optional generated block rendered by the page (values come from the code, not from this text). */
  readonly widget?: "exp-rates" | "level-steps";
  /** Statements in this article that are practical guidance without a source in the register. */
  readonly unsourced?: Loc;
};
export type KnowledgeCategory = { readonly id: KnowledgeCategoryId; readonly title: Loc; readonly blurb: Loc };

const l = (de: string, en: string): Loc => ({ de, en });

export const KNOWLEDGE_CATEGORIES: readonly KnowledgeCategory[] = [
  { id: "coach", title: l("CP – Coach Peki", "CP – Coach Peki"), blurb: l("Plan, Anpassungen, Rückmeldungen", "Plan, adjustments, feedback") },
  { id: "training", title: l("Lauftraining & Wissenschaft", "Running & training science"), blurb: l("Intensität, Umfang, Erholung, Taper", "Intensity, volume, recovery, taper") },
  { id: "forecast", title: l("Wettkampfprognosen", "Race forecasts"), blurb: l("Modelle, Daten, Grenzen", "Models, data, limits") },
  { id: "exp", title: l("EXP & Levelsystem", "EXP & levels"), blurb: l("Raten, Tageslimiten, Validierung", "Rates, daily limits, validation") },
  { id: "camera", title: l("Kamera-Training", "Camera workouts"), blurb: l("Übungen, Position, 10-%-Regel", "Exercises, position, 10 % rule") },
  { id: "import", title: l("Screenshot-Import & Garmin", "Screenshot import & Garmin"), blurb: l("OCR, Korrektur, Duplikate", "OCR, corrections, duplicates") },
  { id: "privacy", title: l("Datenschutz & Technik", "Privacy & technical"), blurb: l("Daten, Gerät, App, Verbindung", "Data, device, app, connection") },
];

export const KNOWLEDGE_ARTICLES: readonly KnowledgeArticle[] = [
  // ---------------------------------------------------------------- CP – Coach Peki
  {
    id: "coach-plan", category: "coach", basis: "mixed",
    title: l("So erstellt Coach Peki deinen Trainingsplan", "How Coach Peki builds your training plan"),
    summary: l("Coach Peki ist eine feste, nachvollziehbare Regel-Engine – keine generative KI. Aus Wettkampf, Datum, Trainingstagen und deinem aktuellen Umfang entsteht ein Wochenplan mit Phasen, Erholungswochen und Taper.",
      "Coach Peki is a fixed, traceable rule engine – not generative AI. Your event, date, training days and current volume become a weekly plan with phases, recovery weeks and a taper."),
    sections: {
      meaning: [
        l("Du gibst Wettkampf, Distanz, Datum (höchstens ein Jahr voraus), 2–6 Trainingstage, aktuellen Wochenumfang, längsten Lauf und Erfahrung an. Optional: Zielzeit, Ergebnisse, langer-Lauf-Tag.",
          "You enter event, distance, date (at most one year ahead), 2–6 training days, current weekly volume, longest recent run and experience. Optional: goal time, results, long-run day."),
        l("Coach Peki plant dein Lauftraining. Andere körperliche Belastungen werden nur über deine Angaben zu Müdigkeit, Beschwerden und Erholung im Check-in berücksichtigt.",
          "Coach Peki plans your running training. Other physical demands are only taken into account through your check-in responses about fatigue, discomfort and recovery."),
        l("Der Plan durchläuft Grundlage, Aufbau, wettkampfspezifische Phase, Spitze, Taper und Wettkampfwoche.",
          "The plan moves through base, build, event-specific, peak, taper and race week."),
      ],
      why: [
        l("Periodisierung ordnet Trainingsschwerpunkte über die Zeit. Die Forschung zeigt aber kein allgemein bestes Kalendermodell für alle Läuferinnen und Läufer.",
          "Periodization organises training emphasis over time. Research does not show one universally best calendar model for every runner."),
      ],
      cp: [
        l("CP-Regeln (Produktheuristiken, keine Forschungsgrenzwerte): jede 4. Woche ist eine Erholungswoche mit rund 16 % weniger Umfang; der Taper dauert 1–3 Wochen (etwa 15 % der Planlänge); der lange Lauf wächst höchstens um 10 % pro Woche; höchstens eine kontrollierte Qualitätseinheit pro Woche und nur, wenn deine Laufhistorie sie trägt.",
          "CP rules (product heuristics, not research thresholds): every 4th week is a recovery week with about 16 % less volume; the taper lasts 1–3 weeks (about 15 % of the plan); the long run grows by at most 10 % per week; at most one controlled quality session per week, and only when your running history supports it."),
        l("Der Spitzenumfang ist eine Schätzung aus Ausgangsumfang, Konstanz, Erfahrung, Lauftagen, Erholung und Vorbereitungszeit. Er ist kein sicherer Maximalwert.",
          "Peak volume is an estimate from baseline volume, consistency, experience, running days, recovery and preparation time. It is not a safe maximum."),
        l("Ein bestehender Plan bleibt aktiv, während du einen Ersatz vorschaust. Ersetzen braucht deine Bestätigung; der bisherige Plan bleibt im Verlauf gespeichert.",
          "An existing plan stays active while you preview a replacement. Replacing it needs your confirmation; the previous plan is kept in the history."),
      ],
      example: [
        l("20 Wochen bis zum Marathon, 4 Lauftage: 3 Taperwochen, Erholungswochen in Woche 4, 8, 12 und 16, der lange Lauf am gewählten Tag.",
          "20 weeks to a marathon, 4 running days: 3 taper weeks, recovery weeks in weeks 4, 8, 12 and 16, the long run on your chosen day."),
      ],
      limits: [
        l("Der Plan ist eine Orientierung, kein Versprechen und keine medizinische Beratung. Er kennt deinen Alltag nur aus deinen Angaben.",
          "The plan is guidance, not a promise or medical advice. It knows your daily life only from what you enter."),
      ],
    },
    sources: ["block-periodization-2019", "doherty-marathon-2020", "taper-2023"],
  },
  {
    id: "coach-adaptive", category: "coach", basis: "mixed",
    title: l("Automatische Plananpassungen", "Automatic plan adjustments"),
    summary: l("Coach Peki ändert automatisch höchstens eine zukünftige, geplante Einheit pro Prüfung – und nur, wenn die Serverfreigabe und deine persönliche Einstellung beide eingeschaltet sind.",
      "Coach Peki automatically changes at most one future planned session per review – and only when both the server release and your personal setting are on."),
    sections: {
      meaning: [
        l("Geprüft wird beim Öffnen von CP, nach neuen Aktivitäten, nach Rückmeldungen oder verpassten Einheiten und alle 6 Stunden, solange CP offen ist. Ist die App geschlossen, läuft keine Prüfung.",
          "Reviews run when you open CP, after new activities, after feedback or missed sessions, and every 6 hours while CP is open. When the app is closed, no review runs."),
        l("Reihenfolge der Gründe: Schmerzen, wiederholt hohe Anstrengung oder grosse Müdigkeit, sinnvolles Verteilen nach einer verpassten Einheit, eine vorsichtige Verlängerung des langen Laufs, dann Tempohinweise. Sicherheitssignale stoppen jede Steigerung.",
          "Order of reasons: pain, repeated high effort or strong fatigue, sensible redistribution after a missed session, a cautious long-run extension, then pace guidance. Safety signals stop any progression."),
      ],
      why: [
        l("HRV-gesteuerte Ansätze hängen stark von der Methode ab. Anpassungen sollten mehrere Signale verbinden und Unsicherheit berücksichtigen, statt auf einen einzelnen Messwert zu reagieren.",
          "HRV-guided approaches depend strongly on the method. Adjustments should combine several signals and account for uncertainty instead of reacting to a single reading."),
      ],
      cp: [
        l("Nie geändert werden: abgeschlossene und verpasste Einheiten, Wettkampf- und Tapereinheiten, verknüpfte Läufe, dein Profil und andere Wochen.",
          "Never changed: completed and missed sessions, race and taper sessions, linked runs, your profile and other weeks."),
        l("Ein längerer langer Lauf wird erst nach zwei gut vertragenen, verknüpften langen Läufen in verschiedenen Wochen erwogen – nicht im Taper.",
          "A longer long run is only considered after two well-tolerated, linked long runs in different weeks – never during the taper."),
        l("Jede Änderung erscheint mit Grund im Verlauf. Rückgängig machen geht, solange sich der Plan seither nicht weiter verändert hat.",
          "Every change appears with its reason in the history. You can undo it as long as the plan has not changed since."),
      ],
      limits: [
        l("Die Regeln sind deterministische Coaching-Heuristiken, keine Diagnose. Fehlende Werte gelten als unbekannt, nicht als schlecht.",
          "The rules are deterministic coaching heuristics, not a diagnosis. Missing values count as unknown, not as bad."),
      ],
    },
    sources: ["hrv-guidance-2023", "hrv-guided-training-2021"],
  },
  // ---------------------------------------------------------------- Training science
  {
    id: "training-intensity", category: "training", basis: "mixed",
    title: l("Trainingsbereiche, RPE und Sprechtest", "Training zones, RPE and the talk test"),
    summary: l("Trainingsbereiche hängen von der Messmethode ab. Ohne individuell getestete Schwelle steuert CP über die gefühlte Anstrengung (RPE 1–10) und den Sprechtest statt über erfundene Puls- oder Tempozonen.",
      "Training zones depend on how they are measured. Without an individually tested threshold, CP guides by perceived effort (RPE 1–10) and the talk test instead of invented heart-rate or pace zones."),
    sections: {
      meaning: [
        l("RPE: Wie anstrengend fühlt sich die Einheit an, von 1 (sehr leicht) bis 10 (maximal)? Locker heisst bei CP etwa RPE 3–4.",
          "RPE: how hard does the session feel, from 1 (very easy) to 10 (maximal)? Easy in CP means about RPE 3–4."),
        l("Sprechtest: Kannst du in ganzen Sätzen sprechen, ist das Tempo meist locker.",
          "Talk test: if you can speak in full sentences, the pace is usually easy."),
      ],
      why: [
        l("Zonengrenzen unterscheiden sich je nach Methode (Puls, Laktat, Tempo, sRPE). Pulszonen aus dem Alter oder Uhr-Schätzungen sind keine Messung.",
          "Zone boundaries differ by method (heart rate, lactate, pace, sRPE). Zones from age or watch estimates are not measurements."),
        l("Polarisierte und pyramidale Verteilungen wurden beide untersucht; zusammengefasste Vergleiche zeigen keinen allgemeinen Sieger. «80/20» beschreibt ein beobachtetes Muster, keine Pflicht.",
          "Polarized and pyramidal distributions have both been studied; pooled comparisons show no universal winner. \"80/20\" describes an observed pattern, not a rule."),
      ],
      cp: [
        l("CP leitet keine Laktatschwelle und keine Pulszone ab. Fehlende Werte wie HRV, Schlaf oder VO₂max werden nicht als negativ gewertet.",
          "CP derives no lactate threshold or heart-rate zone. Missing values such as HRV, sleep or VO₂max are not treated as negative."),
      ],
      limits: [
        l("RPE ist subjektiv und schwankt mit Tagesform, Hitze und Schlaf. Das ist gewollt: es misst, wie dein Körper die Einheit heute erlebt.",
          "RPE is subjective and varies with form, heat and sleep. That is intended: it reflects how your body experiences the session today."),
      ],
    },
    sources: ["zone-methods-2021", "lactate-threshold-review-2009", "rosenblat-polarized-2025", "olivera-polarized-2024", "seiler-intensity-2007", "garmin-vo2-review-2022"],
    unsourced: l("Der Sprechtest ist hier als Praxishilfe beschrieben; die Bibliothek enthält dafür keine geprüfte Studie.",
      "The talk test is described here as a practical aid; the library contains no verified study for it."),
  },
  {
    id: "training-sessions", category: "training", basis: "mixed",
    title: l("Lockere Läufe, Tempoläufe und Intervalle", "Easy runs, tempo runs and intervals"),
    summary: l("Lockere Läufe bilden die Basis. Intensivere Einheiten wirken je nach Gestaltung, Ausgangsniveau und Ziel unterschiedlich – es gibt kein Rezept, das für alle am besten ist.",
      "Easy runs are the foundation. Harder sessions work differently depending on design, starting level and goal – there is no single best recipe for everyone."),
    sections: {
      meaning: [
        l("Locker: entspannt, im Gespräch möglich. Tempo: kontrolliert anstrengend über längere Zeit. Intervalle: kürzere harte Abschnitte mit Pausen.",
          "Easy: relaxed, conversation possible. Tempo: controlled hard effort for a longer time. Intervals: shorter hard repeats with recoveries."),
      ],
      why: [
        l("Eine Meta-Analyse zu Intervallprogrammen fand, dass Wirkung von Gestaltung und Ausgangslage abhängt; ein einziges optimales Programm liess sich nicht ableiten.",
          "A meta-analysis of interval programming found effects depend on design and baseline; no single optimal programme emerged."),
      ],
      cp: [
        l("CP plant höchstens eine kontrollierte Qualitätseinheit pro Woche und nur, wenn deine Historie sie trägt. Sonst bleiben alle Einheiten locker.",
          "CP plans at most one controlled quality session per week, and only when your history supports it. Otherwise all sessions stay easy."),
        l("Berechnete Tempobereiche gibt es nur mit einem höchstens 60 Tage alten Wettkampf- oder Testergebnis und bestätigter Laufhistorie. Sie bleiben Modellschätzungen (VDOT), keine gemessene Physiologie.",
          "Calculated pace bands require a race or test result no older than 60 days and confirmed running history. They remain model estimates (VDOT), not measured physiology."),
      ],
      limits: [
        l("VDOT-Tempos wurden nur in kleinen Gruppen überprüft und passen nicht für jede Person.",
          "VDOT paces were checked only in small groups and do not fit everyone."),
      ],
    },
    sources: ["interval-programming-2021", "lactate-threshold-review-2009", "scudamore-vdot-2018"],
  },
  {
    id: "training-long-run", category: "training", basis: "mixed",
    title: l("Der lange Lauf", "The long run"),
    summary: l("Mehr Umfang und längere Läufe hängen statistisch mit besseren Marathonzeiten zusammen – eine Pflichtdistanz für alle lässt sich daraus nicht ableiten.",
      "More volume and longer runs are statistically associated with faster marathon times – that does not define a required distance for everyone."),
    sections: {
      why: [
        l("Eine Meta-Analyse (85 Studien) fand Zusammenhänge von Umfang, Häufigkeit und langen Läufen mit der Marathonleistung. Die Daten sind überwiegend beobachtend, also keine Ursache-Wirkungs-Belege.",
          "A meta-analysis (85 studies) found associations of volume, frequency and long runs with marathon performance. The data are mostly observational, so not proof of cause and effect."),
        l("In einer grossen Kohorte waren einzelne Lauf-Ausreisser (deutlich länger als der bisher längste Lauf) mit mehr Verletzungen verbunden.",
          "In a large cohort, single-session spikes (much longer than the longest recent run) were associated with more injuries."),
      ],
      cp: [
        l("Der lange Lauf liegt am gewählten Tag, ist locker (RPE 3–4) und macht je nach Erfahrung rund 34–42 % des Wochenumfangs aus, höchstens 52 %. Er wächst höchstens 10 % pro Woche und nicht in Erholungs- oder Taperwochen.",
          "The long run is on your chosen day, easy (RPE 3–4) and makes up about 34–42 % of weekly volume depending on experience, at most 52 %. It grows by at most 10 % per week and not in recovery or taper weeks."),
      ],
      limits: [
        l("Diese Anteile und Grenzen sind CP-Produktregeln, keine wissenschaftlich bewiesenen Grenzwerte.",
          "These shares and limits are CP product rules, not scientifically proven thresholds."),
      ],
    },
    sources: ["doherty-marathon-2020", "load-injury-2025"],
  },
  {
    id: "training-load", category: "training", basis: "mixed",
    title: l("Trainingsumfang und Belastungssteigerung", "Training volume and load progression"),
    summary: l("Steigere so, wie du es verträgst. Eine allgemein «sichere» Prozentregel pro Woche ist wissenschaftlich nicht belegt.",
      "Progress as you tolerate it. A universally \"safe\" weekly percentage rule is not established by research."),
    sections: {
      why: [
        l("Eine systematische Übersicht (36 prospektive Studien) fand widersprüchliche Belege für einzelne Trainingsparameter und Verletzungen. Eine weitere Übersicht fand nur vier geeignete Studien zu Belastungsänderungen.",
          "A systematic review (36 prospective studies) found conflicting evidence for single training parameters and injury. Another review found only four eligible studies on load changes."),
        l("Eine Kohorte mit über 5000 Läuferinnen und Läufern fand ein höheres Risiko bei einzelnen, deutlich zu langen Läufen – nicht beim Wochenverhältnis.",
          "A cohort of over 5,000 runners found higher risk with single much-too-long sessions – not with the week-to-week ratio."),
      ],
      cp: [
        l("CP berechnet einen Spitzenumfang mit Datenvertrauen (begrenzt/mittel/stark) und kennt keine feste 10-%-Regel. Bei Schmerzen steigert CP nicht automatisch.",
          "CP calculates a peak volume with a data-confidence label (limited/moderate/strong) and uses no fixed 10 % rule. With pain, CP does not progress automatically."),
        l("Hast du mindestens 4 bestätigte Läufe in 3 Wochen (Daten höchstens 28 Tage alt), nutzt CP deinen erfassten Umfang statt der Selbstangabe.",
          "With at least 4 confirmed runs in 3 weeks (data at most 28 days old), CP uses your recorded volume instead of your self-report."),
      ],
      limits: [
        l("Verletzungsrisiko hat viele Ursachen. Keine Kilometerformel verhindert Verletzungen sicher.",
          "Injury risk has many causes. No mileage formula reliably prevents injury."),
      ],
    },
    sources: ["running-injury-2021", "load-change-review-2018", "load-injury-2025"],
  },
  {
    id: "training-recovery", category: "training", basis: "mixed",
    title: l("Regeneration und Ruhetage", "Recovery and rest days"),
    summary: l("Training wirkt erst mit Erholung. Anhaltende Leistungseinbrüche und Müdigkeit brauchen Pause und gegebenenfalls eine fachliche Abklärung – keine App-Diagnose.",
      "Training only works with recovery. Persistent underperformance and fatigue need rest and, if needed, professional assessment – not an app diagnosis."),
    sections: {
      why: [
        l("Übertraining ist laut Konsens eine Ausschlussdiagnose, die nur fachlich gestellt werden kann. Schlafempfehlungen für Sportler stammen aus einem Expertenkonsens; der Bedarf ist individuell.",
          "According to consensus, overtraining syndrome is a diagnosis of exclusion that only professionals can make. Sleep recommendations for athletes come from expert consensus; needs are individual."),
        l("HRV-gesteuertes Training ist methodenabhängig; ein einzelner Messwert taugt nicht als Steuersignal.",
          "HRV-guided training depends on the method; a single reading is not a control signal."),
      ],
      cp: [
        l("Tage ohne Einheit erscheinen als Ruhetage. Rückmeldungen «sehr müde» oder Schmerzen bremsen Steigerungen und blenden die Rennprognose aus.",
          "Days without a session appear as rest days. \"Very tired\" or pain feedback stops progression and hides the race-day forecast."),
      ],
      limits: [
        l("Bei starken oder anhaltenden Beschwerden hilft eine Fachperson, nicht der Plan. Bei akuten Symptomen Training sofort beenden.",
          "For strong or persistent symptoms, see a professional rather than the plan. Stop exercising immediately with acute symptoms."),
      ],
    },
    sources: ["overtraining-consensus-2013", "sleep-consensus-2021", "hrv-guidance-2023", "hrv-guided-training-2021"],
  },
  {
    id: "training-phases", category: "training", basis: "mixed",
    title: l("Trainingsphasen und Tapering", "Training phases and tapering"),
    summary: l("Vor dem Wettkampf wird der Umfang reduziert (Taper). Die Forschung untersucht dieses Vorgehen breit; die beste Dauer und das beste Ausmass hängen vom Kontext ab.",
      "Volume is reduced before the race (taper). Research studies this approach widely; the best duration and size depend on the context."),
    sections: {
      why: [
        l("Eine Meta-Analyse fasst Taper-Strategien bei Ausdauersportlern zusammen; ein für jede Person idealer Taper lässt sich daraus nicht ableiten. Block- und klassische Periodisierung wurden verglichen, ohne allgemein bestes Modell.",
          "A meta-analysis summarises taper strategies in endurance athletes; it does not define one ideal individual taper. Block and traditional periodization were compared, without a universally best model."),
      ],
      cp: [
        l("Taper bei CP: 1–3 Wochen. Bei 3 Wochen etwa 78 %, 62 % und 50 % des Spitzenumfangs (Produktheuristik). Verpasste Einheiten werden im Taper nicht nachgeholt.",
          "CP taper: 1–3 weeks. With 3 weeks about 78 %, 62 % and 50 % of peak volume (product heuristic). Missed sessions are not made up during the taper."),
      ],
      limits: [
        l("Die Taperfaktoren sind keine Vorgabe für alle; folge auch den Hinweisen deines Veranstalters.",
          "The taper factors are not a prescription for everyone; also follow your event's guidance."),
      ],
    },
    sources: ["taper-2023", "block-periodization-2019"],
  },
  {
    id: "training-race-distances", category: "training", basis: "mixed",
    title: l("Vorbereitung auf 5 km, 10 km, Halbmarathon und Marathon", "Preparing for 5 km, 10 km, half marathon and marathon"),
    summary: l("Je länger die Distanz, desto wichtiger werden Umfang, lange Läufe und Verpflegung. Vorhersagen werden mit der Distanz unsicherer.",
      "The longer the distance, the more volume, long runs and fuelling matter. Predictions get less certain with distance."),
    sections: {
      meaning: [
        l("5 und 10 km: regelmässige lockere Läufe, bei passender Historie eine kontrollierte Qualitätseinheit. Halbmarathon und Marathon: zusätzlich ein wachsender langer Lauf und ein Taper.",
          "5 and 10 km: regular easy runs, with a suitable history one controlled quality session. Half marathon and marathon: additionally a growing long run and a taper."),
      ],
      why: [
        l("Gleichungen für Marathonzeiten sind sehr unterschiedlich; keine passt für alle. Die Riegel-Formel unterschätzte bei Freizeitläufern häufig die Marathonzeit.",
          "Marathon prediction equations vary widely; none fits everyone. The Riegel formula often underestimated recreational runners' marathon times."),
        l("Ernährung und Trinken hängen von Dauer, Bedingungen und Verträglichkeit ab. Zwangstrinken ist riskant (Hyponatriämie).",
          "Nutrition and fluids depend on duration, conditions and tolerance. Forced drinking is risky (hyponatraemia)."),
      ],
      cp: [
        l("CP verwendet dieselben Planregeln für alle Distanzen; Spitzenumfang und langer Lauf richten sich nach der Wettkampfdistanz und deinen Daten.",
          "CP uses the same plan rules for all distances; peak volume and long run follow the race distance and your data."),
      ],
      limits: [
        l("Keine Zielzeit- oder Finishgarantie; Verpflegung ist allgemeine Information, keine medizinische Empfehlung.",
          "No goal-time or finish guarantee; fuelling information is general, not medical advice."),
      ],
    },
    sources: ["doherty-marathon-2020", "marathon-equations-review-2019", "race-prediction-2019", "nutrition-position-2016", "hydration-guideline-2019"],
  },
  // ---------------------------------------------------------------- Forecasts
  {
    id: "forecast-models", category: "forecast", basis: "mixed",
    title: l("Wie CP Wettkampfprognosen berechnet", "How CP calculates race forecasts"),
    summary: l("Grundlage sind nur datierte Wettkampf- oder Testergebnisse. Mehrere anerkannte Modelle ergeben eine Spanne – keinen Versprechenswert und kein statistisches Konfidenzintervall.",
      "Only dated race or test results are used. Several established models produce a range – not a promise and not a statistical confidence interval."),
    sections: {
      meaning: [
        l("Aktuelle Schätzung: was die Modelle heute für möglich halten. Rennprognose: nur für deine Wettkampfdistanz, wenn die Voraussetzungen erfüllt sind; sie trägt die aktuelle Form ohne angenommenen Trainingsgewinn weiter. Zielzeit: dein Ziel, keine Prognose.",
          "Current estimate: what the models consider possible today. Race-day forecast: only for your race distance once the prerequisites are met; it carries current form forward without an assumed training gain. Goal time: your goal, not a forecast."),
        l("Modelle: Riegel (Exponent 1.06 und 1.07), Daniels-Gilbert-VDOT, ein persönlicher Exponent aus zwei Ergebnissen und für den Marathon das Vickers-Vertosick-Modell mit Wochenumfang.",
          "Models: Riegel (exponent 1.06 and 1.07), Daniels-Gilbert VDOT, a personal exponent from two results and, for the marathon, the Vickers-Vertosick model with weekly volume."),
      ],
      why: [
        l("Riegel beschreibt eine Zeit-Distanz-Beziehung aus Weltrekorden. Bei 2303 Freizeitläufern war sie bis zum Halbmarathon brauchbar, unterschätzte aber Marathonzeiten. Eine Übersicht über 114 Marathongleichungen fand keine, die für alle passt.",
          "Riegel describes a time-distance relation from world records. In 2,303 recreational runners it worked up to the half marathon but underestimated marathon times. A review of 114 marathon equations found none that fits everyone."),
      ],
      cp: [
        l("CP-Regeln: Ergebnis höchstens 180 Tage alt; weichen die Modelle um mehr als 18 % voneinander ab, zeigt CP keine Zahl. Für den Marathon zusätzlich 8 bestätigte Läufe, 6 aktive Wochen und ein langer Lauf von mindestens 25 km (ausser du hast ein Marathonergebnis). Für die anderen Distanzen 4 bestätigte Läufe in 3 aktiven Wochen. Schmerzen oder «sehr müde» blenden die Rennprognose aus.",
          "CP rules: result at most 180 days old; if the models differ by more than 18 %, CP shows no number. For the marathon also 8 confirmed runs, 6 active weeks and a long run of at least 25 km (unless you have a marathon result). For the other distances 4 confirmed runs in 3 active weeks. Pain or \"very tired\" hides the race-day forecast."),
        l("Diese Grenzen sind CP-Produktregeln, keine veröffentlichten Schwellen.",
          "These limits are CP product rules, not published thresholds."),
      ],
      limits: [
        l("Strecke, Wetter, Tagesform und Pacing kennt kein Modell. Gewöhnliche Läufe, Puls, VO₂max, Schlaf und HRV erzeugen keinen Leistungsanker.",
          "No model knows course, weather, daily form or pacing. Ordinary runs, heart rate, VO₂max, sleep and HRV create no performance anchor."),
      ],
    },
    sources: ["riegel-endurance-1981", "race-prediction-2019", "marathon-equations-review-2019", "scudamore-vdot-2018", "doherty-marathon-2020"],
  },
  {
    id: "forecast-5k-test", category: "forecast", basis: "cp",
    title: l("Optionaler 5-km-Zeitlauf", "Optional 5 km time trial"),
    summary: l("Ein ehrlicher 5-km-Test liefert einen aktuellen, datierten Anker für Prognosen und berechnete Tempobereiche. CP plant ihn nie automatisch ein.",
      "An honest 5 km test gives a current, dated anchor for forecasts and calculated pace bands. CP never schedules it automatically."),
    sections: {
      meaning: [
        l("1. Nur gesund und erholt; ersetze einen lockeren Tag, nicht den langen Lauf, und halte 48 Stunden Abstand zur nächsten harten Einheit. 2. 10–15 Minuten locker einlaufen mit ein paar kurzen Steigerungen. 3. 5 km auf flacher, vermessener Strecke oder Bahn so gleichmässig schnell wie möglich. 4. 10 Minuten auslaufen und Zeit und Datum als Testergebnis speichern.",
          "1. Only when healthy and rested; replace an easy day, not the long run, and keep 48 hours to the next hard session. 2. Warm up 10–15 minutes easy with a few short pickups. 3. Run 5 km on a flat, measured route or track at the best even effort you can hold. 4. Cool down 10 minutes easy and save time and date as a test result."),
      ],
      cp: [
        l("Das Ergebnis zählt 180 Tage für Prognosen und 60 Tage für berechnete Tempobereiche.",
          "The result counts for 180 days for forecasts and 60 days for calculated pace bands."),
      ],
      limits: [
        l("Hitze, Wind und Gelände verfälschen den Test. Bei Schmerzen abbrechen.",
          "Heat, wind and terrain distort the test. Stop if you feel pain."),
      ],
    },
    sources: [],
  },
  // ---------------------------------------------------------------- EXP
  {
    id: "exp-rules", category: "exp", basis: "cp",
    title: l("EXP-Raten, Tageslimiten und Validierung", "EXP rates, daily limits and validation"),
    summary: l("Der Server berechnet EXP aus bestätigten Aktivitäten. Jede Aktivität hat eine Rate pro Einheit und eine Tagesmenge zum vollen Satz; darüber gibt es nur noch reduzierte EXP.",
      "The server calculates EXP from confirmed activities. Each activity has a rate per unit and a daily amount at the full rate; above it only reduced EXP is awarded."),
    sections: {
      meaning: [
        l("Die Tabelle zeigt die Regeln direkt aus dem EXP-Regelwerk (Version 1.0.0). «Tagesmenge» ist die Menge pro Tag und Aktivitätsart mit vollem Satz.",
          "The table shows the rules straight from the EXP rule set (version 1.0.0). \"Daily amount\" is the amount per day and activity type at the full rate."),
      ],
      cp: [
        l("EXP gibt es nur für bestätigte Erfassungen: bestätigte Screenshot-Werte, Kamera-Sätze innerhalb der 10-%-Regel, bestätigte Nasenzähler-Liegestütze und Garmin-Aktivitäten ab der Aktivierungsgrenze. Manuelle Einträge zählen ohne EXP.",
          "EXP is awarded only for confirmed captures: confirmed screenshot values, camera sets within the 10 % rule, confirmed Nose Counter push-ups and Garmin activities from the activation boundary. Manual entries count without EXP."),
        l("Krafttraining: Mit aktiven Kalorien wird die Rate je nach kcal pro Minute mit 0.75 bis 1.4 multipliziert; ohne Kalorien gilt Faktor 1.",
          "Strength: with active calories the rate is multiplied by 0.75 to 1.4 depending on kcal per minute; without calories the factor is 1."),
        l("Gehen und Klimmzüge haben Raten, aber derzeit keinen Erfassungsweg mit EXP: Schritte werden erst nach einem Abgleich mit Laufschritten belohnt (noch nicht umgesetzt), und die Kamera erkennt keine Klimmzüge.",
          "Walking and pull-ups have rates but currently no capture path that earns EXP: steps are only rewarded after reconciliation with running steps (not implemented yet), and the camera does not recognise pull-ups."),
      ],
      limits: [
        l("Die Vorschau in der App ist eine Schätzung; massgebend ist die Berechnung auf dem Server mit Tageslimiten und Duplikatprüfung.",
          "The in-app preview is an estimate; the server calculation with daily limits and duplicate checks is authoritative."),
      ],
    },
    sources: [],
    widget: "exp-rates",
  },
  {
    id: "exp-levels", category: "exp", basis: "cp",
    title: l("Levelaufstieg und Saisons", "Levelling up and seasons"),
    summary: l("Dein Level wächst dauerhaft mit allen EXP und wird nie zurückgesetzt. Jedes Level braucht 50 EXP mehr als das vorherige. Saisons laufen parallel und dauern 12 Wochen.",
      "Your level grows permanently with all your EXP and is never reset. Each level needs 50 EXP more than the previous one. Seasons run in parallel and last 12 weeks."),
    sections: {
      meaning: [
        l("Level 2 erreichst du mit 500 EXP, danach steigt der Abstand pro Level um 50 EXP.",
          "You reach level 2 at 500 EXP; after that the gap grows by 50 EXP per level."),
        l("Saison: 84 Tage, 500 EXP pro Saisonlevel, höchstens Level 50. Ränge: Bronze ab 0, Silber ab 5000, Gold ab 10 000, Platin ab 15 000, Diamant ab 20 000 Saison-EXP.",
          "Season: 84 days, 500 EXP per season level, at most level 50. Ranks: Bronze from 0, Silver from 5,000, Gold from 10,000, Platinum from 15,000, Diamond from 20,000 season EXP."),
      ],
      cp: [
        l("Für das Level zählen alle bestätigten EXP seit Beginn. Jede Saison sammelt eigene Saison-EXP; endet sie, wird sie archiviert und die nächste beginnt bei null. Dein dauerhaftes Level bleibt dabei unverändert.",
          "Your level counts all confirmed EXP since the start. Each season collects its own season EXP; when it ends it is archived and the next one starts at zero. Your permanent level stays unchanged."),
      ],
    },
    sources: [],
    widget: "level-steps",
  },
  // ---------------------------------------------------------------- Camera
  {
    id: "camera-recognition", category: "camera", basis: "cp",
    title: l("So funktioniert die Kameraerkennung", "How camera recognition works"),
    summary: l("Ein Bewegungsmodell (MediaPipe Pose Landmarker Lite) erkennt Körperpunkte direkt auf deinem Gerät. Daraus entsteht ein Bewegungssignal, das Wiederholungen oder Haltezeit zählt. Es wird kein Video gespeichert oder hochgeladen.",
      "A pose model (MediaPipe Pose Landmarker Lite) detects body landmarks directly on your device. A movement signal built from them counts repetitions or hold time. No video is saved or uploaded."),
    sections: {
      meaning: [
        l("Unterstützt: Liegestütze, Kniebeugen, Sit-ups/Crunches und Plank auf Unterarmen oder gestreckten Armen. Höchstens 90 Sekunden pro Satz.",
          "Supported: push-ups, squats, sit-ups/crunches and plank on forearms or straight arms. At most 90 seconds per set."),
        l("Position: frontal, schräg oder seitlich, 1.5–3 m entfernt, Kamera 30–100 cm hoch. Die Ansicht wird automatisch erkannt; Kopf und Füsse dürfen ausserhalb des Bildes sein, solange die für die Übung nötigen Körperteile sichtbar sind.",
          "Position: front, diagonal or side, 1.5–3 m away, camera 30–100 cm high. The view is detected automatically; head and feet may be outside the frame as long as the body parts this exercise needs are visible."),
      ],
      cp: [
        l("Zählregel: Eine Wiederholung braucht eine Bewegung von der Ruhe über einen Umkehrpunkt zurück, 0.3–12 Sekunden lang. Fehlen die Körperpunkte länger als 1.5 Sekunden, wird nichts geraten.",
          "Counting rule: a repetition needs a movement from rest through a turning point and back, lasting 0.3–12 seconds. If landmarks are missing for more than 1.5 seconds, nothing is guessed."),
        l("10-%-Regel: Du gibst deine Zahl ein, bevor du die erkannte siehst. Weichen beide um mehr als 10 % ab (gemessen an der grösseren Zahl) oder ist die Erkennungssicherheit unter 60 %, wird der Satz nicht bestätigt. EXP berechnen sich aus der erkannten Zahl.",
          "10 % rule: you enter your count before seeing the detected one. If they differ by more than 10 % (measured against the larger number) or recognition confidence is below 60 %, the set is not validated. EXP are based on the detected number."),
        l("Diagnosemodus: zeigt Details ohne EXP und kann – nur mit deiner Einwilligung – die Körperpunkte als Datei auf dem Gerät speichern und wieder abspielen.",
          "Diagnostic mode: shows details without EXP and can – only with your consent – save the landmarks as a file on the device and replay it."),
      ],
      limits: [
        l("Die Erkennung prüft Plausibilität, nicht perfekte Technik, und ist kein manipulationssicherer Beweis. Licht, Kleidung und Kamerawinkel beeinflussen sie.",
          "Recognition checks plausibility, not perfect form, and is not tamper-proof proof. Light, clothing and camera angle affect it."),
      ],
    },
    sources: [],
  },
  // ---------------------------------------------------------------- Import & Garmin
  {
    id: "import-ocr", category: "import", basis: "cp",
    title: l("Screenshot-Import und Garmin", "Screenshot import and Garmin"),
    summary: l("Die Texterkennung (OCR) liest Werte aus deinem Screenshot direkt auf dem Gerät. Du prüfst und bestätigst sie, bevor etwas gespeichert wird.",
      "Text recognition (OCR) reads values from your screenshot directly on the device. You check and confirm them before anything is saved."),
    sections: {
      meaning: [
        l("Garmin-, Strava- und Runna-Screenshots erkennt CP gezielt; andere Fitness-Apps funktionieren, wenn Distanz, Dauer und Datum gut lesbar sind. Formate: PNG, JPG, WEBP bis 15 MB.",
          "CP specifically recognises Garmin, Strava and Runna screenshots; other fitness apps work when distance, duration and date are clearly readable. Formats: PNG, JPG, WEBP up to 15 MB."),
        l("Die OCR-Engine (Tesseract) wird beim ersten Import einmalig geladen (rund 8 MB) und danach zwischengespeichert. Unsichere Werte sind markiert und lassen sich korrigieren.",
          "The OCR engine (Tesseract) is downloaded once on the first import (about 8 MB) and cached afterwards. Uncertain values are highlighted and can be corrected."),
      ],
      cp: [
        l("Duplikate: Sehr ähnliche Aktivitäten (Typ, Distanz, Dauer, Zeit) werden vor dem Speichern blockiert, und der Server belohnt jede Aktivität nur einmal.",
          "Duplicates: very similar activities (type, distance, duration, time) are blocked before saving, and the server rewards each activity only once."),
        l("Garmin: Derzeit eine private Verbindung über die Garmin Personal API für das freigegebene Konto, mit manueller Synchronisierung. Aktivitäten vor der Aktivierungsgrenze bleiben Historie ohne EXP; neuere vollständige Lauf-, Rad- und Schwimmaktivitäten können mit denselben Limiten und Duplikatprüfungen EXP erhalten.",
          "Garmin: currently a private connection via the Garmin Personal API for the authorised account, with manual sync. Activities before the activation boundary stay history without EXP; newer complete running, cycling and swimming activities can earn EXP with the same limits and duplicate checks."),
        l("Plan: Gespeicherte Läufe kannst du in der Rückmeldung mit einer Trainingseinheit verknüpfen. Ein Lauf passt zu höchstens einer Einheit; die Verknüpfung erzeugt keine neue Aktivität und keine EXP.",
          "Plan: you can link saved runs to a session in the feedback. A run links to at most one session; linking creates no new activity and no EXP."),
      ],
      limits: [
        l("Apple Health und Strava als direkte Verbindungen sind geplant, aber nicht verfügbar.",
          "Apple Health and Strava as direct connections are planned but not available."),
      ],
    },
    sources: [],
  },
];

export const KNOWLEDGE_FAQ: readonly KnowledgeFaq[] = [
  // CP – Coach Peki (7)
  { id: "coach-how", category: "coach", article: "coach-plan",
    q: l("Wie funktioniert Coach Peki?", "How does Coach Peki work?"),
    a: l("Coach Peki ist eine feste, versionierte Regel-Engine, keine generative KI. Sie erstellt deinen Plan, wertet bestätigte Läufe und Rückmeldungen aus und erklärt jede Änderung.",
      "Coach Peki is a fixed, versioned rule engine, not generative AI. It builds your plan, evaluates confirmed runs and feedback, and explains every change.") },
  { id: "coach-plan", category: "coach", article: "coach-plan",
    q: l("Wie wird mein Trainingsplan erstellt?", "How is my training plan built?"),
    a: l("Aus Wettkampf, Datum, 2–6 Trainingstagen, aktuellem Umfang und Erfahrung. Der Plan hat Phasen, jede 4. Woche eine Erholungswoche und 1–3 Taperwochen.",
      "From your event, date, 2–6 training days, current volume and experience. The plan has phases, a recovery week every 4th week and 1–3 taper weeks.") },
  { id: "coach-history", category: "coach", article: "training-load",
    q: l("Wie werden meine bisherigen Läufe berücksichtigt?", "How are my previous runs taken into account?"),
    a: l("Nur bestätigte, nicht doppelte Läufe zählen. Ab 4 Läufen in 3 Wochen (Daten höchstens 28 Tage alt) nutzt CP deinen erfassten Umfang statt der Selbstangabe. Unsichere oder doppelte Einträge werden ausgeschlossen.",
      "Only confirmed, non-duplicate runs count. From 4 runs in 3 weeks (data at most 28 days old) CP uses your recorded volume instead of your self-report. Uncertain or duplicate entries are excluded.") },
  { id: "coach-auto", category: "coach", article: "coach-adaptive",
    q: l("Wie funktionieren automatische Plananpassungen?", "How do automatic plan adjustments work?"),
    a: l("Nur wenn Serverfreigabe und deine Einstellung beide an sind. CP prüft beim Öffnen, nach neuen Aktivitäten oder Rückmeldungen und alle 6 Stunden, solange CP offen ist, und ändert höchstens eine zukünftige Einheit pro Prüfung.",
      "Only when the server release and your setting are both on. CP reviews on opening, after new activities or feedback and every 6 hours while CP is open, and changes at most one future session per review.") },
  { id: "coach-why", category: "coach", article: "coach-adaptive",
    q: l("Warum verändert CP meine Trainingseinheiten?", "Why does CP change my sessions?"),
    a: l("Wegen Schmerzen, wiederholt hoher Anstrengung oder Müdigkeit, einer verpassten Einheit oder gut vertragenen langen Läufen. Der Grund steht immer im Verlauf. Ein einzelner schneller Lauf ändert den Plan nicht.",
      "Because of pain, repeated high effort or fatigue, a missed session or well-tolerated long runs. The reason is always shown in the history. A single fast run does not change the plan.") },
  { id: "coach-missed", category: "coach",
    q: l("Was passiert bei verpassten Einheiten?", "What happens with missed sessions?"),
    a: l("Du kannst eine geplante Einheit ab ihrem Datum als verpasst markieren, solange kein Lauf verknüpft und keine Rückmeldung gespeichert ist. CP holt nichts nach und stapelt keine Kilometer; höchstens wird eine lockere Einheit sinnvoll verschoben.",
      "You can mark a planned session as missed from its date onwards, as long as no run is linked and no feedback is saved. CP does not make anything up or stack distance; at most an easy session is sensibly moved.") },
  { id: "coach-feedback", category: "coach",
    q: l("Wie funktionieren Rückmeldungen und Undo?", "How do feedback and undo work?"),
    a: l("Nach einer Einheit gibst du Anstrengung (RPE 1–10), Erholung und Beschwerden an und verknüpfst optional einen gespeicherten Lauf. «Verpasst» lässt sich rückgängig machen, solange nichts verknüpft ist; automatische Anpassungen, solange sich der Plan seither nicht verändert hat.",
      "After a session you enter effort (RPE 1–10), recovery and discomfort and optionally link a saved run. \"Missed\" can be undone while nothing is linked; automatic adjustments as long as the plan has not changed since.") },
  // Training (8)
  { id: "training-zones", category: "training", article: "training-intensity",
    q: l("Was sind Trainingsbereiche und Trainingsintensität?", "What are training zones and intensity?"),
    a: l("Bereiche teilen die Intensität ein, etwa locker, kontrolliert hart und sehr hart. Ihre Grenzen hängen von der Messmethode ab; CP erfindet keine Puls- oder Tempozonen.",
      "Zones split intensity into ranges such as easy, controlled hard and very hard. Their boundaries depend on the measurement method; CP does not invent heart-rate or pace zones.") },
  { id: "training-rpe", category: "training", article: "training-intensity",
    q: l("Was bedeuten RPE und Sprechtest?", "What do RPE and the talk test mean?"),
    a: l("RPE ist deine gefühlte Anstrengung von 1 bis 10; locker heisst bei CP etwa RPE 3–4. Beim Sprechtest prüfst du, ob du noch in ganzen Sätzen sprechen kannst.",
      "RPE is your perceived effort from 1 to 10; easy in CP means about RPE 3–4. The talk test checks whether you can still speak in full sentences.") },
  { id: "training-types", category: "training", article: "training-sessions",
    q: l("Was ist der Unterschied zwischen lockeren Läufen, Tempoläufen und Intervallen?", "What is the difference between easy runs, tempo runs and intervals?"),
    a: l("Lockere Läufe sind entspannt, Tempoläufe kontrolliert anstrengend über längere Zeit, Intervalle kurze harte Abschnitte mit Pausen. CP plant höchstens eine kontrollierte Qualitätseinheit pro Woche.",
      "Easy runs are relaxed, tempo runs controlled hard for longer, intervals short hard repeats with recoveries. CP plans at most one controlled quality session per week.") },
  { id: "training-long", category: "training", article: "training-long-run",
    q: l("Wie lang sollen lange Läufe sein?", "How long should long runs be?"),
    a: l("Es gibt keine Pflichtdistanz. CP plant den langen Lauf locker, mit rund 34–42 % des Wochenumfangs (höchstens 52 %), und steigert ihn höchstens 10 % pro Woche – beides CP-Regeln.",
      "There is no required distance. CP plans the long run easy, at about 34–42 % of weekly volume (at most 52 %), and increases it by at most 10 % per week – both are CP rules.") },
  { id: "training-volume", category: "training", article: "training-load",
    q: l("Wie schnell darf ich den Umfang steigern?", "How fast can I increase volume?"),
    a: l("So, wie du es verträgst. Eine allgemein sichere Prozentregel ist nicht belegt; einzelne deutlich zu lange Läufe waren in einer grossen Studie mit mehr Verletzungen verbunden.",
      "As you tolerate it. A universally safe percentage rule is not established; in a large study, single much-too-long runs were associated with more injuries.") },
  { id: "training-recovery", category: "training", article: "training-recovery",
    q: l("Warum sind Regeneration und Ruhetage wichtig?", "Why do recovery and rest days matter?"),
    a: l("Anpassung braucht Erholung. Bei anhaltender Müdigkeit oder Leistungseinbruch helfen Pause und fachliche Abklärung; CP stellt keine Diagnose und bremst bei «sehr müde» oder Schmerzen.",
      "Adaptation needs recovery. With persistent fatigue or underperformance, rest and professional advice help; CP makes no diagnosis and slows down with \"very tired\" or pain.") },
  { id: "training-taper", category: "training", article: "training-phases",
    q: l("Was sind Trainingsphasen und Tapering?", "What are training phases and tapering?"),
    a: l("Phasen ordnen Schwerpunkte: Grundlage, Aufbau, spezifisch, Spitze, Taper, Wettkampf. Im Taper sinkt der Umfang vor dem Rennen; bei CP über 1–3 Wochen.",
      "Phases organise emphasis: base, build, specific, peak, taper, race. In the taper volume drops before the race; in CP over 1–3 weeks.") },
  { id: "training-distances", category: "training", article: "training-race-distances",
    q: l("Wie bereite ich mich auf 5 km, 10 km, Halbmarathon oder Marathon vor?", "How do I prepare for 5 km, 10 km, half marathon or marathon?"),
    a: l("Mit regelmässigen lockeren Läufen; für Halbmarathon und Marathon zusätzlich mit einem wachsenden langen Lauf, Taper und einer Verpflegung, die du im Training testest.",
      "With regular easy runs; for half marathon and marathon also with a growing long run, a taper and fuelling you test in training.") },
  // Forecast (7)
  { id: "forecast-how", category: "forecast", article: "forecast-models",
    q: l("Wie werden Prognosen berechnet?", "How are forecasts calculated?"),
    a: l("Aus datierten Wettkampf- oder Testergebnissen mit mehreren Modellen. Die Spanne zeigt, wie stark die Modelle voneinander abweichen – kein statistisches Konfidenzintervall.",
      "From dated race or test results using several models. The range shows how far the models differ – not a statistical confidence interval.") },
  { id: "forecast-data", category: "forecast", article: "forecast-models",
    q: l("Welche Daten benötigt CP?", "Which data does CP need?"),
    a: l("Ein höchstens 180 Tage altes Wettkampf- oder Testergebnis über 5 km, 10 km, Halbmarathon oder Marathon und bestätigte Läufe: für 5 km bis Halbmarathon 4 Läufe in 3 aktiven Wochen, für den Marathon 8 Läufe, 6 aktive Wochen und einen langen Lauf ab 25 km.",
      "A race or test result at most 180 days old over 5 km, 10 km, half marathon or marathon and confirmed runs: for 5 km to half marathon 4 runs in 3 active weeks, for the marathon 8 runs, 6 active weeks and a long run of at least 25 km.") },
  { id: "forecast-none", category: "forecast", article: "forecast-models",
    q: l("Warum ist manchmal keine Prognose verfügbar?", "Why is a forecast sometimes unavailable?"),
    a: l("Weil ein Ergebnis fehlt oder zu alt ist, die Laufhistorie noch nicht reicht, die Modelle um mehr als 18 % abweichen oder du Schmerzen bzw. grosse Müdigkeit gemeldet hast. Die Checkliste zeigt, was fehlt.",
      "Because a result is missing or too old, the running history is not sufficient yet, the models differ by more than 18 %, or you reported pain or strong fatigue. The checklist shows what is missing.") },
  { id: "forecast-difference", category: "forecast", article: "forecast-models",
    q: l("Was ist der Unterschied zwischen aktueller Schätzung, Rennprognose und Zielzeit?", "What is the difference between current estimate, race-day forecast and goal time?"),
    a: l("Aktuelle Schätzung: was die Modelle heute für möglich halten. Rennprognose: nur für deine Wettkampfdistanz und ohne angenommenen Trainingsgewinn. Zielzeit: dein Wunsch, keine Prognose.",
      "Current estimate: what the models consider possible today. Race-day forecast: only for your race distance and without an assumed training gain. Goal time: your wish, not a forecast.") },
  { id: "forecast-vdot", category: "forecast", article: "forecast-models",
    q: l("Was ist VDOT und welche Modelle nutzt CP?", "What is VDOT and which models does CP use?"),
    a: l("VDOT (Daniels-Gilbert) ist ein Leistungswert aus einem Ergebnis, keine gemessene VO₂max. CP nutzt Riegel 1.06 und 1.07, VDOT, einen persönlichen Exponenten aus zwei Ergebnissen und für den Marathon das Vickers-Vertosick-Modell.",
      "VDOT (Daniels-Gilbert) is a performance value derived from a result, not a measured VO₂max. CP uses Riegel 1.06 and 1.07, VDOT, a personal exponent from two results and, for the marathon, the Vickers-Vertosick model.") },
  { id: "forecast-limits", category: "forecast", article: "forecast-models",
    q: l("Wie aussagekräftig sind die Modelle?", "How reliable are the models?"),
    a: l("Bis zum Halbmarathon meist brauchbar, für den Marathon deutlich unsicherer. Keine Gleichung passt für alle; Strecke, Wetter und Pacing kennt kein Modell.",
      "Mostly useful up to the half marathon, much less certain for the marathon. No equation fits everyone; no model knows course, weather or pacing.") },
  { id: "forecast-5k", category: "forecast", article: "forecast-5k-test",
    q: l("Wie führe ich einen 5-km-Zeitlauf durch?", "How do I run a 5 km time trial?"),
    a: l("Erholt, nach 10–15 Minuten Einlaufen 5 km möglichst gleichmässig schnell auf flacher, vermessener Strecke, dann auslaufen und Zeit samt Datum speichern. CP plant den Test nie automatisch.",
      "Rested, after a 10–15 minute warm-up, run 5 km as evenly fast as possible on a flat, measured route, then cool down and save time and date. CP never schedules the test automatically.") },
  // EXP (7)
  { id: "exp-earn", category: "exp", article: "exp-rules",
    q: l("Wie sammle ich EXP?", "How do I earn EXP?"),
    a: l("Mit bestätigten Aktivitäten: Screenshot-Import mit geprüften Werten, Kamera-Training, Nasenzähler für Liegestütze und Garmin. Der Server berechnet die EXP.",
      "With confirmed activities: screenshot imports with checked values, camera workouts, the Nose Counter for push-ups and Garmin. The server calculates the EXP.") },
  { id: "exp-rates", category: "exp", article: "exp-rules",
    q: l("Welche Aktivitäten gibt es und wie viele EXP bringen sie?", "Which activities exist and how much EXP do they earn?"),
    a: l("Zwölf Aktivitäten, z. B. Laufen 100 EXP pro km, Radfahren 20 pro km, Schwimmen 50 pro 100 m, Liegestütze 5 pro Wiederholung, Plank 6 pro 10 Sekunden. Die vollständige Tabelle steht im Artikel.",
      "Twelve activities, e.g. running 100 EXP per km, cycling 20 per km, swimming 50 per 100 m, push-ups 5 per repetition, plank 6 per 10 seconds. The full table is in the article.") },
  { id: "exp-limits", category: "exp", article: "exp-rules",
    q: l("Gibt es Tageslimiten?", "Are there daily limits?"),
    a: l("Ja. Bis zur Tagesmenge gibt es den vollen Satz, darüber 50 % (Laufen, Radfahren, Schwimmen) bzw. 25 % (alle anderen). Beispiel: Laufen 30 km pro Tag zum vollen Satz.",
      "Yes. Up to the daily amount you get the full rate, above it 50 % (running, cycling, swimming) or 25 % (all others). Example: running 30 km per day at the full rate.") },
  { id: "exp-level", category: "exp", article: "exp-levels",
    q: l("Wie steige ich ein Level auf?", "How do I level up?"),
    a: l("Level 2 gibt es ab 500 EXP; jedes weitere Level braucht 50 EXP mehr als das vorherige. Dein Level wird nie zurückgesetzt; Saisons laufen 12 Wochen parallel.",
      "Level 2 starts at 500 EXP; each further level needs 50 EXP more than the previous one. Your level is never reset; seasons run in parallel for 12 weeks.") },
  { id: "exp-validation", category: "exp", article: "exp-rules",
    q: l("Wie werden Aktivitäten validiert?", "How are activities validated?"),
    a: l("Screenshots bestätigst du nach dem Prüfen, Kamera-Sätze müssen innerhalb der 10-%-Regel liegen, Garmin-Aktivitäten kommen direkt vom Anbieter. Manuelle Einträge können nicht geprüft werden und bleiben ohne EXP.",
      "You confirm screenshots after checking them, camera sets must be within the 10 % rule, Garmin activities come directly from the provider. Manual entries cannot be verified and earn no EXP.") },
  { id: "exp-duplicates", category: "exp", article: "exp-rules",
    q: l("Wie verhindert CP doppelte EXP?", "How does CP prevent duplicate EXP?"),
    a: l("Jede Aktivität hat einen eindeutigen Schlüssel und wird nur einmal belohnt. Sehr ähnliche Screenshot-Importe werden blockiert, und Garmin-Duplikate werden unterdrückt oder zur Prüfung zurückgehalten.",
      "Each activity has a unique key and is rewarded only once. Very similar screenshot imports are blocked, and Garmin duplicates are suppressed or held for review.") },
  { id: "exp-recorded", category: "exp", article: "exp-rules",
    q: l("Was ist der Unterschied zwischen erfassten und bestätigten Aktivitäten?", "What is the difference between recorded and confirmed activities?"),
    a: l("Erfasst ist alles, was du speicherst – es zählt in deiner Übersicht. Bestätigt sind Aktivitäten mit geprüfter Herkunft (Screenshot bestätigt, Kamera validiert, Garmin); nur sie können EXP erhalten und als vertrauenswürdige Läufe in CP zählen.",
      "Recorded is everything you save – it counts in your overview. Confirmed are activities with a checked origin (screenshot confirmed, camera validated, Garmin); only they can earn EXP and count as trusted runs in CP.") },
  // Camera (8)
  { id: "camera-exercises", category: "camera", article: "camera-recognition",
    q: l("Welche Übungen unterstützt die Kamera?", "Which exercises does the camera support?"),
    a: l("Liegestütze, Kniebeugen, Sit-ups oder Crunches und Plank auf Unterarmen oder gestreckten Armen. Liegestütze kannst du auch mit dem Nasenzähler ohne Kamera zählen.",
      "Push-ups, squats, sit-ups or crunches and plank on forearms or straight arms. You can also count push-ups with the Nose Counter without a camera.") },
  { id: "camera-position", category: "camera", article: "camera-recognition",
    q: l("Wo stelle ich die Kamera am besten hin?", "Where should I place the camera?"),
    a: l("Frontal, schräg oder seitlich, 1.5–3 m entfernt und 30–100 cm hoch, mit gutem Licht und freiem Platz um dich.",
      "Front, diagonal or side, 1.5–3 m away and 30–100 cm high, with good light and free space around you.") },
  { id: "camera-perspective", category: "camera", article: "camera-recognition",
    q: l("Wie funktioniert die automatische Perspektivenerkennung?", "How does automatic view detection work?"),
    a: l("CP schätzt aus Schulter- und Hüftlinie, ob du frontal, schräg oder seitlich zur Kamera stehst, und gewichtet die passenden Bewegungsmerkmale. Während einer Wiederholung bleibt die Gewichtung fest, damit nichts doppelt zählt.",
      "CP estimates from the shoulder and hip line whether you face the camera, stand diagonally or sideways, and weights the matching movement features. The weighting stays fixed during a repetition so nothing counts twice.") },
  { id: "camera-partial", category: "camera", article: "camera-recognition",
    q: l("Warum müssen nicht alle Körperteile sichtbar sein?", "Why don't all body parts need to be visible?"),
    a: l("Jede Übung braucht nur bestimmte Punkte, z. B. beim Plank Schulter, Ellbogen und Hüfte. Kopf und Füsse dürfen ausserhalb des Bildes sein.",
      "Each exercise only needs certain landmarks, e.g. shoulder, elbow and hip for the plank. Head and feet may be outside the frame.") },
  { id: "camera-reps", category: "camera", article: "camera-recognition",
    q: l("Wie werden Wiederholungen erkannt?", "How are repetitions detected?"),
    a: l("Aus den Körperpunkten entsteht ein Bewegungssignal. Eine Wiederholung zählt, wenn es von der Ruhe über einen Umkehrpunkt zurückkehrt (0.3–12 Sekunden). Die Zahl bleibt verborgen, bis du deine Schätzung eingibst.",
      "The landmarks form one movement signal. A repetition counts when it goes from rest through a turning point and back (0.3–12 seconds). The number stays hidden until you enter your estimate.") },
  { id: "camera-ten", category: "camera", article: "camera-recognition",
    q: l("Was ist die 10-%-Regel?", "What is the 10 % rule?"),
    a: l("Du gibst deine Zahl selbst ein. Weichen beide Werte um mehr als 10 % ab oder ist die Erkennung zu unsicher, wird der Satz nicht bestätigt und es gibt keine EXP.",
      "You enter your own count. If the two values differ by more than 10 % or recognition is too uncertain, the set is not validated and earns no EXP.") },
  { id: "camera-diagnostic", category: "camera", article: "camera-recognition",
    q: l("Was macht der Diagnosemodus?", "What does diagnostic mode do?"),
    a: l("Er zeigt Erkennungsdetails ohne EXP. Mit deiner Einwilligung kann er die Körperpunkte als Datei auf dem Gerät speichern und später wieder abspielen; es entsteht kein Video.",
      "It shows recognition details without EXP. With your consent it can save the landmarks as a file on the device and replay them later; no video is created.") },
  { id: "camera-privacy", category: "camera", article: "camera-recognition",
    q: l("Was passiert mit dem Kamerabild und wo liegen die Grenzen?", "What happens to the camera image and what are the limits?"),
    a: l("Das Bild wird nur auf dem Gerät ausgewertet; gespeichert werden Zahlen wie erkannte Menge, Sicherheit und Bildstatistik, kein Video. Die Erkennung prüft Plausibilität, nicht perfekte Technik.",
      "The image is analysed on the device only; numbers such as detected amount, confidence and frame statistics are saved, no video. Recognition checks plausibility, not perfect form.") },
  // Import & Garmin (7)
  { id: "import-sources", category: "import", article: "import-ocr",
    q: l("Welche Screenshots kann ich importieren?", "Which screenshots can I import?"),
    a: l("Garmin, Strava und Runna erkennt CP gezielt; andere Apps funktionieren mit gut lesbarer Distanz, Dauer und Datum. PNG, JPG oder WEBP bis 15 MB.",
      "CP specifically recognises Garmin, Strava and Runna; other apps work with clearly readable distance, duration and date. PNG, JPG or WEBP up to 15 MB.") },
  { id: "import-ocr", category: "import", article: "import-ocr",
    q: l("Wie funktioniert die OCR-Erkennung?", "How does OCR recognition work?"),
    a: l("Die Texterkennung läuft auf deinem Gerät. Die Engine wird beim ersten Mal geladen und dann zwischengespeichert. Der Screenshot bleibt auf dem Gerät.",
      "Text recognition runs on your device. The engine is downloaded the first time and then cached. The screenshot stays on your device.") },
  { id: "import-correct", category: "import", article: "import-ocr",
    q: l("Wie korrigiere ich erkannte Werte?", "How do I correct recognised values?"),
    a: l("Unsichere Felder sind markiert. Du kannst jedes Feld ändern und bestätigst vor dem Speichern, dass du die Werte geprüft hast. Bei Problemen gibst du die Angaben manuell ein.",
      "Uncertain fields are highlighted. You can change every field and confirm before saving that you checked the values. If needed, you enter the details manually.") },
  { id: "import-garmin", category: "import", article: "import-ocr",
    q: l("Wie funktioniert die Garmin-Verbindung?", "How does the Garmin connection work?"),
    a: l("Derzeit als private Verbindung über die Garmin Personal API für das freigegebene Konto, mit manueller Synchronisierung. Ältere Aktivitäten bleiben Historie ohne EXP; neuere vollständige Lauf-, Rad- und Schwimmaktivitäten können EXP erhalten.",
      "Currently as a private connection via the Garmin Personal API for the authorised account, with manual sync. Older activities stay history without EXP; newer complete running, cycling and swimming activities can earn EXP.") },
  { id: "import-duplicates", category: "import", article: "import-ocr",
    q: l("Wie vermeidet CP doppelte Aktivitäten?", "How does CP avoid duplicate activities?"),
    a: l("Sehr ähnliche Importe (Typ, Distanz, Dauer, Zeit) werden vor dem Speichern blockiert. Garmin-Aktivitäten, die einer gespeicherten Aktivität ähneln, werden unterdrückt oder zur Prüfung zurückgehalten; du kannst sie mit der bestehenden Aktivität verknüpfen.",
      "Very similar imports (type, distance, duration, time) are blocked before saving. Garmin activities resembling a saved activity are suppressed or held for review; you can link them to the existing activity.") },
  { id: "import-plan", category: "import", article: "import-ocr",
    q: l("Wie verknüpfe ich Aktivitäten mit dem Trainingsplan?", "How do I link activities to the training plan?"),
    a: l("Über «Rückmeldung» bei einer Einheit wählst du einen gespeicherten Lauf. Ein Lauf passt zu höchstens einer Einheit; es entstehen keine neue Aktivität und keine EXP.",
      "Use \"Feedback\" on a session to pick a saved run. A run links to at most one session; no new activity or EXP is created.") },
  { id: "import-integrations", category: "import", article: "import-ocr",
    q: l("Welche Integrationen gibt es?", "Which integrations are available?"),
    a: l("Verfügbar: Screenshot-Import und die private Garmin-Verbindung. Geplant, aber noch nicht verfügbar: Apple Health und Strava.",
      "Available: screenshot import and the private Garmin connection. Planned but not yet available: Apple Health and Strava.") },
  // Privacy & technical (6)
  { id: "privacy-stored", category: "privacy",
    q: l("Welche Daten werden gespeichert?", "Which data is stored?"),
    a: l("In deinem Konto: Profil und Avatar, bestätigte Aktivitätswerte mit Herkunft (bei Läufen auch Herzfrequenz, Zonen, Splits und Anstrengung, wenn du sie importierst oder eingibst), EXP und Fortschritt, dein CP-Plan mit Rückmeldungen, abgeleitete Prognosewerte und der Anpassungsverlauf. Keine Bilder und keine Videos.",
      "In your account: profile and avatar, confirmed activity values with their origin (for runs also heart rate, zones, splits and effort if you import or enter them), EXP and progress, your CP plan with feedback, derived forecast values and the adjustment history. No images and no videos.") },
  { id: "privacy-device", category: "privacy",
    q: l("Welche Daten bleiben auf dem Gerät?", "Which data stays on the device?"),
    a: l("Screenshots, das Kamerabild, exportierte Diagnosedateien, die Spracheinstellung und der App- und OCR-Zwischenspeicher.",
      "Screenshots, the camera image, exported diagnostic files, the language setting and the app and OCR cache.") },
  { id: "privacy-video", category: "privacy", article: "camera-recognition",
    q: l("Werden Kameravideos gespeichert?", "Are camera videos stored?"),
    a: l("Nein. Das Kamerabild wird live auf dem Gerät ausgewertet; es wird weder aufgezeichnet noch hochgeladen.",
      "No. The camera image is analysed live on the device; it is neither recorded nor uploaded.") },
  { id: "privacy-pwa", category: "privacy",
    q: l("Wie funktioniert die installierbare App (PWA)?", "How does the installable app (PWA) work?"),
    a: l("Unter Android in Chrome «App installieren», auf iPhone und iPad in Safari «Zum Home-Bildschirm». Neue Versionen kündigt CP an; du lädst sie mit einem Tipp.",
      "On Android use \"Install app\" in Chrome, on iPhone and iPad \"Add to Home Screen\" in Safari. CP announces new versions; you load them with one tap.") },
  { id: "privacy-offline", category: "privacy",
    q: l("Was passiert bei Verbindungsproblemen?", "What happens with connection problems?"),
    a: l("Bereits geladene Seiten funktionieren weiter. Fehlt ein Teil der App, bietet CP «Erneut versuchen» oder «Neu laden» an. Der OCR-Import braucht beim ersten Mal eine Verbindung; sonst kannst du Werte manuell eingeben.",
      "Pages already loaded keep working. If part of the app is missing, CP offers \"Try again\" or \"Reload\". The OCR import needs a connection the first time; otherwise you can enter values manually.") },
  { id: "privacy-account", category: "privacy",
    q: l("Wie verwalte ich meine Kontoeinstellungen?", "How do I manage my account settings?"),
    a: l("Im Menü unter Einstellungen: Anmeldung per E-Mail-Link oder Google, Abmelden, Sprache und App-Installation. Eine Kontolöschung ist in der App derzeit nicht verfügbar.",
      "In the menu under Settings: sign-in by email link or Google, sign-out, language and app installation. Account deletion is currently not available in the app.") },
];

/** Picks the active language of a bilingual text. */
export const pick = (value: Loc, locale: string): string => (locale === "de-CH" ? value.de : value.en);
