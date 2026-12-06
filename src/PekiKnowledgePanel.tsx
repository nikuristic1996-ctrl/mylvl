import { PEKI_CLAIMS, PEKI_SOURCES, PEKI_KNOWLEDGE_VERSION, type KnowledgeTopic } from "./pekiKnowledge";

type Props = { locale: "de" | "en"; topics?: KnowledgeTopic[] };
const defaultTopics: KnowledgeTopic[] = ["periodization", "zones", "progression", "recovery_overtraining", "pace_prescription"];
const deCopy: Record<string, { topic: string; statement: string; boundary: string }> = {
 "periodization-context": { topic: "Periodisierung", statement: "Periodisierung kann Trainingsschwerpunkte über die Zeit ordnen. Es gibt aber kein Kalender-Modell, das für alle Läuferinnen und Läufer nachweislich am besten ist.", boundary: "PEKI soll die Struktur an Wettkampf, aktuelle Leistungsfähigkeit und verfügbare Trainingstage anpassen. Kein Modell garantiert ein Ergebnis." },
 "zones-method-dependent": { topic: "Trainingszonen", statement: "Grenzen der Trainingszonen hängen von Messmethode und Schwellen-Definition ab. Herzfrequenzzonen sind keine universellen physiologischen Grenzwerte.", boundary: "Wenn möglich, individuelle getestete Schwellen nutzen. Zonen nicht allein aus dem Alter oder einem einzelnen Lauf ableiten." },
 "progressive-load-individual": { topic: "Belastungsaufbau", statement: "Die Steigerung sollte sich an bisheriger Belastungsverträglichkeit und Erholung orientieren. Beobachtungsdaten begründen keine universell sichere Prozentsteigerung pro Woche.", boundary: "Die 10-Prozent-Regel ist keine Sicherheitsgarantie. Bei Schmerzen, die die Bewegung verändern, keine automatische Steigerung." },
 "recovery-overtraining": { topic: "Erholung", statement: "Ein Übertrainingssyndrom ist eine medizinische Ausschlussdiagnose. Anhaltende Leistungseinbrüche und Erschöpfung sollten ernst genommen werden.", boundary: "PEKI stellt keine Diagnose und wertet einen einzelnen Wearable-Wert nicht als Erkrankung." },
 "pace-no-prescription": { topic: "Tempozonen", statement: "PEKI kann ein eingegebenes Wettkampftempo rechnerisch anzeigen. Individuelle Trainingstempi werden aus jüngsten Wettkampfresultaten noch nicht abgeleitet.", boundary: "Keine geschätzten Trainingszonen anzeigen, bevor ein separat geprüftes Verfahren und ein Validierungsdatensatz vorliegen." }
};

export function PekiKnowledgePanel({ locale, topics = defaultTopics }: Props) {
 const claims = PEKI_CLAIMS.filter(item => topics.includes(item.topic)).slice(0, 3);
 const de = locale === "de";
 return <section className="panel peki-knowledge" aria-labelledby="peki-evidence-title" data-testid="peki-evidence-panel">
   <div className="eyebrow">{de ? "WISSENSCHAFTLICHE GRUNDLAGE" : "EVIDENCE NOTES"}</div>
   <h2 id="peki-evidence-title">{de ? "Was PEKI berücksichtigt" : "What PEKI considers"}</h2>
   <p>{de ? "Quellenbasierte Leitlinien; keine Diagnose und keine automatische Änderung deines Plans." : "Source-linked guidance; no diagnosis and no automatic change to your plan."}</p>
   <ul>{claims.map(claim => {
     const sources = PEKI_SOURCES.filter(source => claim.sourceIds.includes(source.id));
     const translation = deCopy[claim.id];
     return <li key={claim.id}>
       <strong>{de ? translation?.topic ?? claim.topic.replaceAll("_", " ") : claim.topic.replaceAll("_", " ")}</strong>
       <small>{de ? "Evidenz " : "Evidence "}{claim.grade}</small>
       <span>{de ? translation?.statement ?? claim.statement : claim.statement}</span>
       <small>{de ? "Grenze: " : "Limit: "}{de ? translation?.boundary ?? claim.boundary : claim.boundary}</small>
       <div className="peki-knowledge-sources">{sources.map(source => <a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.citation} ↗</a>)}</div>
     </li>;
   })}</ul>
   <small>{de ? "Wissensstand " : "Knowledge version "}{PEKI_KNOWLEDGE_VERSION} · {de ? "individualisierte Trainingstempi sind noch nicht verfügbar." : "individualized training pace prescriptions are not implemented."}</small>
 </section>;
}
