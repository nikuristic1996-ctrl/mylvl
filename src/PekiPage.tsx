import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import type { Activity } from "./domain";
import { supabase } from "./supabase";
import { coachAfterWorkout, formatPace, generatePekiPlan, raceReadiness, weeklySummary, type PekiPlan, type PekiProfile, type PlannedWorkout, type RecoveryStatus, type PainStatus } from "./pekiEngine";

type Saved = { schemaVersion: 1; plan: PekiPlan; history?: PekiPlan[] };
type Props = { session: Session | null; activities: Activity[] };
const dayList=[{v:1,l:"Mo"},{v:2,l:"Di"},{v:3,l:"Mi"},{v:4,l:"Do"},{v:5,l:"Fr"},{v:6,l:"Sa"},{v:0,l:"So"}];
const blank:PekiProfile={eventName:"",eventDate:"",distanceKm:10,currentWeeklyKm:0,recentLongestKm:0,experience:"new",trainingDays:[2,4,0],footballDays:[]};
const km=(x:number)=>x.toLocaleString(undefined,{maximumFractionDigits:1})+" km";
const localDay=()=>{const parts=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day};

export function PekiPage({session,activities}:Props){
 const uid=session?.user.id;
 const [saved,setSaved]=useState<Saved|null>(null); const [loadedFor,setLoadedFor]=useState<string|null>(null); const [editing,setEditing]=useState(false); const [form,setForm]=useState<PekiProfile>(blank);
 const [loading,setLoading]=useState(Boolean(uid)); const [saving,setSaving]=useState(false); const [error,setError]=useState(""); const [notice,setNotice]=useState("");
 const [activeWorkout,setActiveWorkout]=useState(""); const [activityId,setActivityId]=useState(""); const [rpe,setRpe]=useState(5);
 const [recovery,setRecovery]=useState<RecoveryStatus>("normal"); const [pain,setPain]=useState<PainStatus>("none");
 useEffect(()=>{if(!uid||!supabase){setLoading(false);setLoadedFor(null);setSaved(null);return}let live=true;setLoading(true);setLoadedFor(null);setSaved(null);setError("");
  void (async()=>{try{const {data,error:e}=await supabase.from("peki_coach_state").select("state").eq("user_id",uid).maybeSingle();if(!live)return;if(e)throw e;const row=data?.state as Saved|undefined;if(row?.schemaVersion===1&&row.plan){setSaved({...row,history:row.history??[]});setForm(row.plan.profile)}setLoadedFor(uid);setLoading(false)}catch(e){if(!live)return;setError(e instanceof Error?e.message:"PEKI konnte nicht geladen werden.");setLoadedFor(uid);setLoading(false)}})();
  return()=>{live=false}
 },[uid]);
 async function persist(next:Saved){if(!uid||!supabase)throw Error("Bitte anmelden.");setSaving(true);setError("");
  try{const {error:e}=await supabase.from("peki_coach_state").upsert({user_id:uid,state:next,updated_at:new Date().toISOString()},{onConflict:"user_id"});if(e)throw e;setSaved(next);setEditing(false);setNotice("PEKI-Plan im privaten Konto gespeichert.")}
  catch(e){setError(e instanceof Error?e.message:"Speichern fehlgeschlagen.");throw e}finally{setSaving(false)}
 }
 function toggle(field:"trainingDays"|"footballDays",day:number,on:boolean){setForm({...form,[field]:on?[...form[field],day]:form[field].filter(x=>x!==day)})}
 async function create(e:FormEvent){e.preventDefault();try{const plan=generatePekiPlan({...form,today:localDay()});await persist({schemaVersion:1,plan,history:saved?[...(saved.history??[]),saved.plan]:[]})}catch(e){setError(e instanceof Error?e.message:"Plan konnte nicht erstellt werden.")}}
 const runs=useMemo(()=>activities.filter(a=>a.type==="Running"&&!a.demo&&a.validationStatus!=="rejected"),[activities]);
 const linked=new Set((saved?.plan.weeks??[]).flatMap(w=>w.workouts.map(x=>x.linkedActivityId).filter((x):x is string=>Boolean(x))));
 const today=localDay(), weeks=saved?.plan.weeks??[];
 const current=weeks.find(w=>w.startsOn<=today&&w.endsOn>=today)??weeks[0];
 const next=weeks.flatMap(w=>w.workouts).find(w=>w.status==="planned"&&w.date>=today);
 async function finish(workout:PlannedWorkout){
  if(!saved)return;const run=runs.find(a=>a.id===activityId);const stamp=new Date().toISOString();
  const advice=coachAfterWorkout({planned:workout,activity:run?{id:run.id,date:run.date,distanceKm:run.distance,durationMinutes:run.duration,type:run.type}:undefined,rpe,recovery,pain});
  const plan={...saved.plan,weeks:weeks.map(w=>({...w,workouts:w.workouts.map(x=>x.id===workout.id?{...x,status:"completed" as const,linkedActivityId:run?.id,feedback:{rpe,recovery,pain,savedAt:stamp}}:x)})),adjustments:[...saved.plan.adjustments,{id:crypto.randomUUID(),createdAt:stamp,reason:advice.action,change:advice.message}]};
  const nextState={schemaVersion:1 as const,plan};
  if(run&&supabase){setSaving(true);try{const {data,error:e}=await supabase.rpc("peki_complete_linked_workout",{p_activity_id:run.id,p_workout_id:workout.id,p_feedback:{rpe,recovery,pain}});if(e)throw e;if(!data||typeof data!=="object")throw Error("Der Server lieferte keinen aktualisierten PEKI-Plan zurück.");setSaved({schemaVersion:1,plan:data as PekiPlan,history:saved.history??[]});setNotice("Lauf verknüpft · keine zusätzliche EXP.")}catch(e){setError(e instanceof Error?e.message:"Der Lauf konnte nicht sicher verknüpft werden.")}finally{setSaving(false)}}else{try{await persist(nextState)}catch{/* error shown above */}}
  setActiveWorkout("");setActivityId("");
 }
 async function markMissed(workout:PlannedWorkout){if(!saved)return;const stamp=new Date().toISOString();const msg=coachAfterWorkout({planned:workout,missed:true}).message;const plan={...saved.plan,weeks:weeks.map(w=>({...w,workouts:w.workouts.map(x=>x.id===workout.id?{...x,status:"missed" as const}:x)})),adjustments:[...saved.plan.adjustments,{id:crypto.randomUUID(),createdAt:stamp,reason:"missed",change:msg}]};try{await persist({schemaVersion:1,plan})}catch{/* error shown above */}}
 if(!session)return <section className="panel peki-box"><h1>PEKI</h1><p>Melde dich an, damit dein Trainingsplan privat gespeichert wird.</p></section>;
 if(loading||loadedFor!==uid)return <section className="panel peki-box" role="status">PEKI wird geladen…</section>;
 const readiness=saved?raceReadiness(saved.plan,runs.map(a=>({id:a.id,date:a.date,distanceKm:a.distance,durationMinutes:a.duration,type:a.type}))):null;
 return <div className="peki-page">
  <header className="page-heading"><div><div className="eyebrow">PERSONAL RUNNING COACH · RULE-BASED V1</div><h1>Trainiere mit Plan.</h1><p>Erklärbare Trainingshilfe auf Basis deiner aktuellen Laufgewohnheiten.</p></div></header>
  {error&&<div className="peki-alert" role="alert">{error.includes("peki_coach_state")?"PEKI-Speicher ist noch nicht eingerichtet. Die additive Datenbankmigration muss zuerst freigegeben und angewendet werden.":error}</div>}
  {notice&&<div className="peki-ok" role="status">{notice}</div>}
  {(!saved||editing)&&<section className="panel peki-box"><h2>Dein Laufevent</h2><p>Fehlende Fitnessdaten werden nicht geraten. Eine Zielpace ist nur eine Rechnung, keine Prognose.</p><form onSubmit={create}>
   <div className="peki-grid">
    <label>Eventname<input required maxLength={100} value={form.eventName} onChange={e=>setForm({...form,eventName:e.target.value})}/></label>
    <label>Datum<input required type="date" min={new Date(Date.now()+14*86400000).toISOString().slice(0,10)} value={form.eventDate} onChange={e=>setForm({...form,eventDate:e.target.value})}/></label>
    <label>Distanz<select value={form.distanceKm} onChange={e=>setForm({...form,distanceKm:Number(e.target.value) as PekiProfile["distanceKm"]})}><option value="5">5 km</option><option value="10">10 km</option><option value="21.0975">Halbmarathon</option><option value="42.195">Marathon</option></select></label>
    <label>Zielzeit in Minuten (optional)<input type="number" min="20" max="1000" value={form.goalTimeMinutes??""} onChange={e=>setForm({...form,goalTimeMinutes:e.target.value?Number(e.target.value):undefined})}/></label>
    <label>Aktueller Wochenumfang (km)<input type="number" min="0" max="200" step=".5" value={form.currentWeeklyKm} onChange={e=>setForm({...form,currentWeeklyKm:Number(e.target.value)})}/></label>
    <label>Längster Lauf letzte 30 Tage (km)<input type="number" min="0" max="100" step=".5" value={form.recentLongestKm} onChange={e=>setForm({...form,recentLongestKm:Number(e.target.value)})}/></label>
    <label>Lauferfahrung<select value={form.experience} onChange={e=>setForm({...form,experience:e.target.value as PekiProfile["experience"]})}><option value="new">Neu</option><option value="returning">Wiedereinstieg</option><option value="experienced">Erfahren</option></select></label>
   </div>
   <fieldset><legend>Lauftage</legend><div className="peki-days">{dayList.map(d=><label key={d.v}><input type="checkbox" checked={form.trainingDays.includes(d.v)} onChange={e=>toggle("trainingDays",d.v,e.target.checked)}/>{d.l}</label>)}</div></fieldset>
   <fieldset><legend>Fussball oder anderer intensiver Sport</legend><div className="peki-days">{dayList.map(d=><label key={d.v}><input type="checkbox" checked={form.footballDays.includes(d.v)} onChange={e=>toggle("footballDays",d.v,e.target.checked)}/>{d.l}</label>)}</div></fieldset>
   <button className="primary-button" disabled={saving}>{saving?"Speichere…":"Plan erstellen"}</button><p className="peki-disclaimer">Allgemeine Trainingshinweise, keine medizinische Beratung. PEKI V1 ist regelbasiert und keine generative KI.</p>
  </form></section>}
  {saved&&!editing&&<><section className="panel peki-hero"><div><div className="eyebrow">DEIN EVENT</div><h2>{saved.plan.profile.eventName}</h2><p>{saved.plan.profile.distanceKm} km · {saved.plan.profile.eventDate}</p><div className="peki-grid"><div>Zielpace<br/><b>{formatPace(saved.plan.racePaceSecondsPerKm)??"Nicht gesetzt"}</b></div><div>Trainingswoche<br/><b>{current?.number??"—"} / {weeks.length}</b></div></div></div><div><div className="eyebrow">EINSCHÄTZUNG</div><h3>{readiness?.category}</h3><p>{readiness?.detail}</p></div></section>
   {saved.plan.warnings.map((w,i)=><div className="peki-alert" key={i}>{w}</div>)}
   {next&&<section className="panel peki-box"><div className="eyebrow">NÄCHSTE EINHEIT · {next.date}</div><h2>{next.title} · {km(next.distanceKm)}</h2><p>{next.structure}</p><p><b>Zweck:</b> {next.purpose}</p><p>{next.effort}</p></section>}
   {current&&(()=>{const sum=weeklySummary(current,weeks.flatMap(w=>w.workouts));return <section className="panel peki-box"><div className="eyebrow">DIESE WOCHE</div><h3>{sum.completedSessions}/{sum.plannedSessions} Einheiten · {km(sum.completedKm)} / {km(sum.plannedKm)}</h3><p>{sum.recoveryMessage}</p></section>})()}
   <section className="peki-box"><h2>Trainingsplan</h2>{weeks.map(w=><details className="panel peki-week" key={w.number} open={w.number===current?.number}><summary>Woche {w.number} · {w.phase} · {km(w.plannedKm)} <small>{w.startsOn} – {w.endsOn}</small></summary><p>{w.objective}</p>{w.workouts.map(x=><article className="peki-workout" key={x.id}><div><b>{x.date} · {x.title} · {km(x.distanceKm)}</b><p>{x.purpose}</p><small>{x.structure} · {x.effort}</small>{x.linkedActivityId&&<p>Mit gespeichertem Lauf verknüpft · keine zusätzliche EXP.</p>}</div>{x.status==="planned"&&<div className="peki-actions"><button className="secondary-button" onClick={()=>{setActiveWorkout(x.id);setActivityId("")}}>Reflexion / abschliessen</button><button className="text-link" onClick={()=>void markMissed(x)}>Als verpasst markieren</button></div>}</article>)}</details>)}</section>
   {activeWorkout&&(()=>{const x=weeks.flatMap(w=>w.workouts).find(w=>w.id===activeWorkout);if(!x)return null;return <div className="modal-scrim"><form className="activity-modal peki-box" onSubmit={e=>{e.preventDefault();void finish(x)}}><h2>Training reflektieren</h2><p>Verknüpfe optional einen gespeicherten Lauf. Es wird keine Aktivität oder EXP neu erstellt.</p><label className="field-label">Gespeicherter Lauf<select value={activityId} onChange={e=>setActivityId(e.target.value)}><option value="">Selbst gemeldet</option>{runs.filter(a=>!linked.has(a.id)).map(a=><option key={a.id} value={a.id}>{a.date.slice(0,10)} · {a.distance??"—"} km · {a.duration} min</option>)}</select></label><label className="field-label">Anstrengung {rpe}/10<input type="range" min="1" max="10" value={rpe} onChange={e=>setRpe(Number(e.target.value))}/></label><label className="field-label">Erholung<select value={recovery} onChange={e=>setRecovery(e.target.value as RecoveryStatus)}><option value="fresh">Frisch</option><option value="normal">Normal</option><option value="tired">Müde</option><option value="very_tired">Sehr müde</option></select></label><label className="field-label">Schmerz<select value={pain} onChange={e=>setPain(e.target.value as PainStatus)}><option value="none">Keiner</option><option value="mild">Leichtes Unwohlsein</option><option value="affects_workout">Training beeinträchtigt</option></select></label><button className="primary-button" disabled={saving}>Rückmeldung speichern</button><button type="button" className="secondary-button" onClick={()=>setActiveWorkout("")}>Abbrechen</button></form></div>})()}
   <section className="panel peki-box"><h2>Renntag</h2><p>Nutze nur erprobte Ausrüstung und Ernährung. Starte kontrolliert und folge den Hydrationshinweisen des Veranstalters. PEKI garantiert keine Zielzeit.</p></section>
   <section className="panel peki-box"><h2>Coach-Verlauf</h2>{saved.plan.adjustments.length?saved.plan.adjustments.slice(-5).reverse().map(a=><p key={a.id}>{a.change}</p>):<p>Noch keine Änderungen. PEKI hält den Plan stabil, solange keine ausreichenden Hinweise für eine Anpassung vorliegen.</p>}</section>
   <button className="secondary-button" onClick={()=>setEditing(true)}>Event ändern / Plan neu erstellen</button><p className="peki-disclaimer">{saved.history?.length??0} frühere Planversion(en) bleiben gespeichert.</p>
  </>}
 </div>
}
