import { splitTableRows } from "./screenshotOcrLayout.ts";
import { fingerprintScreenshot, recognizeScreenshot, type ScreenshotDraft } from "./screenshotOcr.ts";

type Read = Awaited<ReturnType<typeof recognizeScreenshot>>;
type Part = { digest: string; read: Read };
export type Choice = { field: string; values: string[] };
const detailHeading = /splits?|runden|zwischenzeiten|zones?|diagramm|chart|graph/i;
const linked = { duration: ["durationSeconds","durationKind"], cadence: ["cadenceUnit"], exertionScore: ["exertionLabel"] };
const fields = ["type","date","time","duration","distance","pace","heartRate","maxHeartRate","speedKmh","steps",
  "elevation","activeCalories","totalCalories","restingCalories","sourceApp","cadence","movingDurationMinutes",
  "endTime","trainingType","powerWatts","exertionScore"] as const;

/** Supplemental rows are notes: they never become a value of the session. */
export const isDetail = (field: string) => /^(km|mi|Lap|Zone) \d|^HR range$/.test(field);
/** Notes hold 500 characters: session values and own words first, then zones, then as many whole split rows as fit. */
export function fitNotes(main: string[], rows: string[], limit = 500) {
  let notes = main.filter(Boolean).join(" · ").slice(0,limit);
  const rank = (row:string) => /^(?:Zone|HR range)/.test(row) ? 0 : 1;
  for (const row of [...rows].sort((a,b)=>rank(a)-rank(b) || a.localeCompare(b,"en",{numeric:true}))) {
    const next = notes ? notes+" · "+row : row;
    if (next.length>limit) break;
    notes = next;
  }
  return notes;
}
const clock = (raw: string) => raw.replace(/[\'’′]/,":").replace(/^0(?=\d:)/,"");
type Column = "time" | "distance" | "pace" | "heartRate" | "other";
const columns: [Column,RegExp][] = [["heartRate",/(?:ø|@|avg\.?|durchschn\.?)?\s*(?:herzfrequenz|heart rate|hf|hr|puls|bpm)\b/gi],
  ["pace",/(?:ø|@|avg\.?|durchschn\.?)?\s*(?:pace|tempo)\b/gi],["distance",/\b(?:distan[cz]e?|strecke)\b/gi],["time",/\b(?:zeit|time|dauer|duration)\b/gi],
  ["other",/\b(?:h[oöé]+he\w*|elev\w*|anstieg|ascent|leistung|power|kadenz|cadence|gap)\b/gi]];

// Only labelled rows and tables. Never reconstruct a curve or treat axis ticks as samples.
export function details(text: string) {
  const rows = new Map<string, Set<string>>();
  const put = (key:string,value:string) => { if (!rows.has(key)) rows.set(key,new Set()); rows.get(key)!.add(value); };
  const lines = text.split("\n").map(line=>line.trim());
  const table = splitTableRows(lines);
  let order: Column[] = [], perKm = false, perMile = false, otherZones = false;
  for (const [index,line] of lines.entries()) {
    if (table.has(index)) {
      if (!table.has(index-1)) {
        const title = lines[index-1] ?? "";
        order = columns.flatMap(([name,pattern])=>[...title.matchAll(pattern)].map(m=>({name,at:m.index}))).sort((a,b)=>a.at-b.at).map(c=>c.name);
        perKm = /\bkm\b/i.test(title); perMile = /\bmi(?:les?|le)?\b/i.test(title);
      }
      const row = /^(\d{1,2})\s+(.+)$/.exec(line);
      if (!row) continue;
      const cells = row[2].replace(/\s+(?=(?:bpm|\/?\s*(?:km|mi)|m|w)\b)/gi,"").split(/\s+/);
      const at = (name:Column) => cells.length===order.length ? cells[order.indexOf(name)] : undefined;
      const marked = cells.find(c=>/^\d{1,2}[\'’′][0-5]\d/.test(c) || /^\d{1,2}:[0-5]\d\/(?:km|mi)$/i.test(c));
      const distance = at("distance")?.replace(",",".").replace(/km$/i,"");
      let pace = /^\d{1,2}[:\'’′][0-5]\d/.exec(marked ?? at("pace") ?? "")?.[0];
      if (!pace && !order.includes("pace") && distance && Number(distance)===1) pace = /^\d{1,2}:[0-5]\d$/.exec(at("time") ?? "")?.[0];
      if (!pace) continue;
      const bpm = /^(\d{2,3})(?:[b8]pm)?$/i.exec(cells.find(c=>/^\d{2,3}[b8]pm$/i.test(c)) ?? at("heartRate") ?? "")?.[1];
      const heart = bpm && Number(bpm)>=30 && Number(bpm)<=240 ? " "+bpm+" bpm" : "";
      const mile = perMile || /\/mi$/i.test(marked ?? "");
      const unit = distance && Number(distance)!==1 ? "Lap" : mile ? "mi" : perKm || distance || /\/?km$/i.test(marked ?? "") ? "km" : "Lap";
      put(unit+" "+Number(row[1]),(unit==="Lap" && distance ? distance+" km " : "")+clock(pace)+heart);
      continue;
    }
    if (/(?:pace|tempo|power|leistungs?)[- ]?zone/i.test(line)) otherZones = true;
    else if (/(?:herzfrequenz|heart rate|hf|hr)[- ]?zone/i.test(line)) otherZones = false;
    const split = /^(?:km\s*(\d{1,2})|(\d{1,2})\s*km)\s+([0-9]{1,2}:[0-5]\d)(?:\s*(?:min)?\/km)?(?:\s+(\d{2,3})\s*bpm)?$/i.exec(line);
    if (split) { put("km "+Number(split[1] || split[2]),clock(split[3])+(split[4] ? " "+split[4]+" bpm" : "")); continue; }
    const zone = /^(?:(?:hf|hr)[- ]?)?z(?:one)?\s*([1-5])\b(.*)$/i.exec(line);
    if (zone && !otherZones) {
      const times = zone[2].match(/\b(?:\d+:)?\d{1,2}:[0-5]\d\b/g) ?? [], shares = zone[2].match(/\b(?:100|\d{1,2})\s*%/g) ?? [];
      if (times.length===1) put("Zone "+zone[1],clock(times[0]));
      else if (!times.length && shares.length===1) put("Zone "+zone[1],shares[0].replace(/\s/g,""));
      continue;
    }
    const range = /^(\d{2,3})\s*[–—-]\s*(\d{2,3})\b(?!\s*[:%])/.exec(line);
    if (range && Number(range[1])>=30 && Number(range[1])<Number(range[2]) && Number(range[2])<=240
      && /^(?:bereich|range)$/i.test(lines[index-1] ?? "") && /herzfrequenz|heart rate/i.test(text)) put("HR range",range[1]+"-"+range[2]+" bpm");
  }
  return rows;
}

/** 54 min and 54:06, or 10.0 and 10.02 km, are one value shown with different precision, not a contradiction. */
function sameReading(field: string, fine: string, coarse: string) {
  if (field==="duration") {
    const a=parseInt(fine,10), b=parseInt(coarse,10);
    return b%60===0 && (Math.floor(a/60)*60===b || Math.round(a/60)*60===b);
  }
  if (field==="pace") return coarse===fine.replace(/ min\/(?:km|mi)$/,"");
  if (field!=="distance" && field!=="speedKmh") return false;
  const digits = coarse.split(".")[1]?.length ?? 0, scale = 10**digits;
  return digits<(fine.split(".")[1]?.length ?? 0) && (Math.floor(Number(fine)*scale)===Number(coarse)*scale || Math.round(Number(fine)*scale)===Number(coarse)*scale);
}
const precision = (field:string,value:string) => field==="duration" ? Number(parseInt(value,10)%60!==0) : field==="pace" ? Number(/min\//.test(value)) : value.split(".")[1]?.length ?? 0;

export function combine(parts: Part[]) {
  const ordered = [...parts].sort((a,b) => a.digest < b.digest ? -1 : a.digest > b.digest ? 1 : 0);
  const base = ordered[0].read;
  const conflicts: Choice[] = [];
  const extra = new Map<string, Set<string>>();
  const drafts = ordered.map(({read}) => {
    for (const [key, values] of details(read.rawText)) extra.set(key,new Set([...(extra.get(key) ?? []),...values]));
    const d = {...read.draft};
    if (d.caloriesBasis === "active" && !d.activeCalories) d.activeCalories = d.calories;
    if (d.caloriesBasis === "total" && !d.totalCalories) d.totalCalories = d.calories;
    // A split/zone or graph clock is not a session start, duration or distance.
    if (detailHeading.test(read.rawText) || details(read.rawText).size) {
      if (!/distance|distanz|strecke/i.test(read.rawText)) d.distance = "";
      if (!/gesamtzeit|dauer|duration|total time|moving time/i.test(read.rawText)) { d.duration = ""; delete d.durationSeconds; }
      if (!/start|@|\bum\b|\bat\b/i.test(read.rawText)) d.time = "";
      if (!/avg|average|durchschn|[ø⌀∅@]/i.test(read.rawText)) { d.pace = ""; d.heartRate = ""; d.speedKmh = ""; }
      if (!/max/i.test(read.rawText)) d.maxHeartRate = "";
    }
    return d;
  });
  const draft: ScreenshotDraft = {type:"Other",date:"",time:"",distance:"",duration:"",pace:"",heartRate:"",
    calories:"",steps:"",elevation:"",notes:"",sourceApp:"Unknown",uncertain:[]};
  const fieldSources: Record<string,string> = {};
  const fieldConfidence: Record<string,number|null> = {};
  // Elapsed time includes breaks. It is another measure, not a second opinion on the training time.
  if (drafts.some(d=>d.duration && d.durationKind!=="elapsed")) for (const d of drafts) if (d.durationKind==="elapsed") { d.duration=""; delete d.durationSeconds; }
  for (const field of fields) {
    const options = new Map<string,ScreenshotDraft>();
    for (const d of drafts) {
      const v = d[field];
      if (!v || v==="Other" || v==="Unknown") continue;
      const value = field==="duration" && d.durationSeconds ? d.durationSeconds+" s" : field==="duration" ? Math.round(Number(v)*60)+" s" : v;
      if (!options.has(value)) options.set(value,d);
    }
    if (!options.size || (field==="movingDurationMinutes" && options.size>1)) continue; // the duration itself is asked
    const [finest,selected] = [...options].reduce((a,b)=>precision(field,b[0])>precision(field,a[0]) ? b : a);
    for (const value of [...options.keys()]) if (value!==finest && sameReading(field,finest,value)) options.delete(value);
    const index = drafts.indexOf(selected);
    Object.assign(draft,{[field]:selected[field]});
    for (const k of linked[field as keyof typeof linked] ?? []) Object.assign(draft,{[k]:selected[k as keyof ScreenshotDraft]});
    fieldSources[field] = ordered[index].read.report.fieldSources[field] ?? "OCR";
    fieldConfidence[field] = ordered[index].read.report.fieldConfidence[field] ?? null;
    if (options.size>1) conflicts.push({field,values:[...options.keys()]});
    if (options.size>1 || selected.uncertain.includes(field)) draft.uncertain.push(field);
  }
  // A plain calorie figure only counts when no image says whether it is active or total.
  if (!draft.activeCalories && !draft.totalCalories) {
    const plain = [...new Set(drafts.map(d=>d.calories).filter(Boolean))];
    if (plain.length) {
      draft.calories = plain[0]; draft.caloriesBasis = "unspecified";
      if (plain.length>1) { conflicts.push({field:"calories",values:plain}); draft.uncertain.push("calories"); }
    }
  }
  const lines: string[] = [];
  for (const [field,values] of [...extra].sort(([a],[b])=>a.localeCompare(b,"en",{numeric:true}))) {
    if (values.size>1) conflicts.push({field,values:[...values]});
    else lines.push(field+" "+[...values][0]);
  }
  const report = {...base.report,draft,fieldSources,fieldConfidence,warnings:[...new Set(ordered.flatMap(p=>p.read.report.warnings))]};
  return {conflicts,lines,result:{...base,report,draft,confidence:Math.min(...ordered.map(p=>p.read.confidence)),
    rawText:ordered.map(p=>p.read.rawText).join("\n\n")}};
}

export async function analyzeFiles(files: File[], progress: Parameters<typeof recognizeScreenshot>[1],
  signal: AbortSignal, recognize = recognizeScreenshot) {
  if (!files.length || files.length>5) throw Error("1–5 screenshots");
  const parts: Part[] = [];
  const skipped: string[] = [];
  const duplicates: string[] = [];
  const seen = new Set<string>();
  let failure: unknown;
  for (const [index,file] of files.entries()) {
    signal.throwIfAborted();
    try {
      const digest = await fingerprintScreenshot(file);
      if (seen.has(digest)) { duplicates.push(file.name); continue; }
      const read = await recognize(file,(phase,n,info)=>progress(phase,(index+n)/files.length,info),{signal});
      signal.throwIfAborted();
      const {result,lines,conflicts} = combine([{digest,read}]);
      const meaningful = lines.length || conflicts.length || fields.some(k=>k!=="sourceApp" && result.draft[k] && result.draft[k]!=="Other");
      if (!meaningful) {
        skipped.push(file.name);
        if (files.length>1) continue;
      }
      seen.add(digest);
      parts.push({digest,read});
    } catch (error) {
      signal.throwIfAborted();
      failure = error;
      skipped.push(file.name);
    }
  }
  if (!parts.length) throw failure ?? Error("No text recognized");
  const merged = combine(parts);
  // One image keeps exactly the reading of the single import.
  if (parts.length===1) merged.result = parts[0].read;
  return {...merged,skipped:skipped.sort(),duplicates:duplicates.sort(),hashes:[...seen].sort()};
}
