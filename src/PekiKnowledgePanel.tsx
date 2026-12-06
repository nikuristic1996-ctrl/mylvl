import { PEKI_CLAIMS, PEKI_SOURCES, type KnowledgeTopic } from "./pekiKnowledge";

type Props = { locale: "de" | "en"; topics?: KnowledgeTopic[] };
const defaultTopics: KnowledgeTopic[] = ["periodization", "zones", "progression", "recovery_overtraining", "pace_prescription"];

export function PekiKnowledgePanel({ locale, topics = defaultTopics }: Props) {
 const claims = PEKI_CLAIMS.filter(item => topics.includes(item.topic)).slice(0, 3);
 const de = locale === "de";
 return <section className="panel peki-knowledge" aria-labelledby="peki-evidence-title" data-testid="peki-evidence-panel">
   <div className="eyebrow">{de ? "WISSENSCHAFTLICHE GRUNDLAGE" : "EVIDENCE NOTES"}</div>
   <h2 id="peki-evidence-title">{de ? "Was PEKI berücksichtigt" : "What PEKI considers"}</h2>
   <p>{de ? "Quellenbasierte Leitlinien; keine Diagnose und keine automatische Änderung deines Plans." : "Source-linked guidance; no diagnosis and no automatic change to your plan."}</p>
   <ul>{claims.map(claim => {
     const sources = PEKI_SOURCES.filter(source => claim.sourceIds.includes(source.id));
     return <li key={claim.id}>
       <strong>{de ? claim.topic.replaceAll("_", " ") : claim.topic.replaceAll("_", " ")}</strong>
       <span>{claim.statement}</span>
       <small>{de ? "Grenze: " : "Limit: "}{claim.boundary}</small>
       <div className="peki-knowledge-sources">{sources.map(source => <a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.citation} ↗</a>)}</div>
     </li>;
   })}</ul>
   <small>{de ? "Wissensstand " : "Knowledge version "}{claims.length ? "1.0.0" : "1.0.0"} · {de ? "pace individualisierte Tempobereiche noch nicht verfügbar." : "individualized training pace prescriptions are not implemented."}</small>
 </section>;
}
