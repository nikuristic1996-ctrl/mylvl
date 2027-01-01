import { fingerprintScreenshot, recognizeScreenshot, type ScreenshotDraft } from "./screenshotOcr.ts";

type Read = Awaited<ReturnType<typeof recognizeScreenshot>>;
type Part = { digest: string; read: Read };
export type Choice = { field: string; values: string[] };
const detailHeading = /splits?|runden|zwischenzeiten|zones?|diagramm|chart|graph/i;
const linked = { duration: ["durationSeconds","durationKind"], cadence: ["cadenceUnit"], exertionScore: ["exertionLabel"] };
const fields = ["type","date","time","duration","distance","pace","heartRate","maxHeartRate","speedKmh","steps",
  "elevation","activeCalories","totalCalories","restingCalories","sourceApp","cadence","movingDurationMinutes",
  "endTime","trainingType","powerWatts","exertionScore"] as const;

// Only explicit labelled rows. Never reconstruct a curve or treat axis ticks as samples.
export function details(text: string) {
  const rows = new Map<string, Set<string>>();
  for (const line of text.split("\n")) {
    const split = /^(?:km\s*(\d{1,2})|(\d{1,2})\s*km)\s+([0-9]{1,2}:[0-5]\d)(?:\s*(?:min)?\/km)?(?:\s+(\d{2,3})\s*bpm)?$/i.exec(line.trim());
    const zone = /^(?:hf[- ]?|hr[- ]?)?zone\s*([1-5])\s*[:–-]?\s*((?:\d+:)?\d{1,2}:[0-5]\d|(?:100|\d{1,2})\s*%)(?:\s+\d{1,3}%)?$/i.exec(line.trim());
    if (!split && !zone) continue;
    const key = split ? "km "+Number(split[1] || split[2]) : "Zone "+zone![1];
    const value = split ? split[3]+(split[4] ? " "+split[4]+" bpm" : "") : zone![2];
    if (!rows.has(key)) rows.set(key,new Set());
    rows.get(key)!.add(value);
  }
  return rows;
}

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
      if (!/avg|average|durchschnitt|ø/i.test(read.rawText)) { d.pace = ""; d.heartRate = ""; d.speedKmh = ""; }
      if (!/max/i.test(read.rawText)) d.maxHeartRate = "";
    }
    return d;
  });
  const draft: ScreenshotDraft = {type:"Other",date:"",time:"",distance:"",duration:"",pace:"",heartRate:"",
    calories:"",steps:"",elevation:"",notes:"",sourceApp:"Unknown",uncertain:[]};
  const fieldSources: Record<string,string> = {};
  const fieldConfidence: Record<string,number|null> = {};
  for (const field of fields) {
    const options = new Map<string,ScreenshotDraft>();
    for (const d of drafts) {
      const v = d[field];
      if (!v || v==="Other" || v==="Unknown") continue;
      const value = field==="duration" && d.durationSeconds ? d.durationSeconds+" s" : v;
      if (!options.has(value)) options.set(value,d);
    }
    if (!options.size) continue;
    const selected = [...options.values()][0];
    const index = drafts.indexOf(selected);
    Object.assign(draft,{[field]:selected[field]});
    for (const k of linked[field as keyof typeof linked] ?? []) Object.assign(draft,{[k]:selected[k as keyof ScreenshotDraft]});
    fieldSources[field] = ordered[index].read.report.fieldSources[field] ?? "OCR";
    fieldConfidence[field] = ordered[index].read.report.fieldConfidence[field] ?? null;
    if (options.size>1) conflicts.push({field,values:[...options.keys()]});
    if (options.size>1 || selected.uncertain.includes(field)) draft.uncertain.push(field);
  }
  const lines: string[] = [];
  for (const [field,values] of extra) {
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
  if (parts.length===1 && !detailHeading.test(parts[0].read.rawText) && !details(parts[0].read.rawText).size) merged.result = parts[0].read;
  return {...merged,skipped:skipped.sort(),duplicates:duplicates.sort(),hashes:[...seen].sort()};
}
