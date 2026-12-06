import { PEKI_CLAIMS, PEKI_SOURCES, PEKI_KNOWLEDGE_VERSION, type KnowledgeTopic } from "./pekiKnowledge";

type Props = { locale: "de" | "en"; topics?: KnowledgeTopic[] };
const defaultTopics: KnowledgeTopic[] = ["periodization", "zones", "progression", "recovery_overtraining", "pace_prescription"];
const deCopy: Record<string,{topic:string;statement:string;boundary:string}> = {
 "periodization-context":{topic:"Periodisierung",statement:"Periodisierung kann Trainingsschwerpunkte über die Zeit ordnen; ein Modell ist nicht für alle Läuferinnen und Läufer überlegen.",boundary:"Die vorhandene PEKI-Planlogik entscheidet weiterhin deterministisch."},
 "zones-method-dependent":{topic:"Trainingszonen",statement:"Zonengrenzen hängen von Testmethode und Schwellen-Definition ab.",boundary:"Keine exakten Zonen aus Alter, Einzeltraining oder einer unvalidierten Uhr ableiten."},
 "progressive-load-individual":{topic:"Belastungsaufbau",statement:"Steigerungen müssen Belastungsverträglichkeit und Erholung berücksichtigen.",boundary:"Eine fixe Wochen-Prozentregel ist keine Sicherheitsgarantie."},
 "recovery-overtraining":{topic:"Erholung",statement:"Anhaltende Erschöpfung und Leistungseinbruch sind ernst zu nehmen.",boundary:"PEKI diagnostiziert kein Übertraining und wertet keinen einzelnen Wearable-Wert als Diagnose."},
 "pace-no-prescription":{topic:"Trainingstempo",statement:"Individuelle Trainingstempi werden aus jüngsten Wettkampfresultaten noch nicht abgeleitet.",boundary:"Das Wissensregister berechnet keine Trainingszonen oder Wettkampfprognosen."}
};
export function PekiKnowledgePanel({locale,topics=defaultTopics}:Props){
 const claims=PEKI_CLAIMS.filter(c=>topics.includes(c.topic)).slice(0,3),de=locale==="de";
 return <details className="panel peki-knowledge" data-testid="peki-evidence-panel">
  <summary><span className="eyebrow">{de?"WISSENSCHAFTLICHE GRUNDLAGEN":"SCIENTIFIC BACKGROUND"}</span><strong>{de?"Wissenschaftliche Grundlagen von PEKI":"PEKI scientific foundations"}</strong></summary>
  <div className="peki-knowledge-content">
   <p>{de?"Dieses Register fasst quellenbasierte Erkenntnisse zu Training, Belastung und Erholung zusammen. Es ändert den Trainingsplan noch nicht direkt.":"This registry summarizes sourced evidence on training, load, and recovery. It does not yet directly change the training plan."}</p>
   <p>{de?"Es verwendet nur bereits verfügbare und als solche gekennzeichnete Daten. Fehlende, geschätzte oder veraltete Werte werden nicht zu Messungen erklärt; Garmin- und Gesundheitswerte sind nicht immer verfügbar.":"It uses only data already available and identified as such. Missing, estimated, or stale values are not treated as measurements; Garmin and health data are not always available."}</p>
   <ul>{claims.map(c=>{const sources=PEKI_SOURCES.filter(s=>c.sourceIds.includes(s.id)),tr=deCopy[c.id];return <li key={c.id}>
    <strong>{de?tr?.topic??c.topic.replaceAll("_"," "):c.topic.replaceAll("_"," ")}</strong><small>{de?"Evidenz":"Evidence"} {c.grade} · {c.evidenceClass.replaceAll("_"," ")}</small>
    <span>{de?tr?.statement??c.statement:c.statement}</span><small>{de?"Grenze: ":"Limit: "}{de?tr?.boundary??c.boundary:c.boundary}</small>
    <div className="peki-knowledge-sources">{sources.map(s=><a key={s.id} href={s.url} target="_blank" rel="noreferrer">{s.authors} ({s.year}) ↗</a>)}</div>
   </li>})}</ul>
   <small>{de?"Wissensstand ":"Knowledge version "}{PEKI_KNOWLEDGE_VERSION} · {de?"Individuelle Trainingstempi und Wettkampfprognosen sind nicht umgesetzt.":"Individual pace prescriptions and race predictions are not implemented."}</small>
  </div>
 </details>
}
