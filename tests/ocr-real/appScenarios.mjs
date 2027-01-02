// Rebuilt screens of Garmin Connect, Apple Fitness, Strava and Apple Health (DE/EN) for real OCR.
// NOT original screenshots: labels, number formats and arrangement follow the apps, fonts, icons and maps do not.
// One synthetic run; no person, place or recorded activity. A pass here is no proof for an original screenshot.

export const TRUTH = { distance: "10.02", durationSeconds: 3246, pace: "5:24", heartRate: "152", maxHeartRate: "171",
  activeCalories: "662", totalCalories: "742", elevation: "45", calories: "742", date: "2026-12-30", time: "13:20" };
const splits = [[331, 138, 4], [328, 145, 6], [325, 149, 3], [324, 151, 5], [323, 153, 2], [322, 154, 6], [323, 155, 7], [324, 156, 4], [321, 158, 5], [318, 163, 3]];
const zones = [[1, 72, 2, "<", "135"], [2, 631, 19, "136", "147"], [3, 1513, 47, "148", "159"], [4, 910, 28, "160", "170"], [5, 120, 4, ">", "171"]];
/** The same run with US units: shown values, and what they are in kilometres and metres. */
export const MILES = { ...TRUTH, distance: "10.026", pace: "8:41" };
const ms = (s, pad = false) => `${pad ? String(Math.floor(s / 60)).padStart(2, "0") : Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const prime = (s) => `${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}"`;
export const SPLITS = splits.map(([s, hr], i) => ({ key: `km ${i + 1}`, pace: ms(s), hr: String(hr) }));
export const ZONES = zones.map(([z, s]) => ({ key: `Zone ${z}`, value: ms(s) }));

const css = (dark) => `html,body{margin:0;background:${dark ? "#000" : "#fff"};color:${dark ? "#fff" : "#16181b"};font-family:Roboto,Inter,"Liberation Sans",Arial,sans-serif}
.p{padding:18px 18px 40px}h1{font-size:26px;margin:22px 0 4px}h2{font-size:20px;margin:26px 0 10px}.s{font-size:14px;opacity:.7}
.g{display:grid;grid-template-columns:1fr 1fr;gap:20px 14px;margin-top:22px}.l{font-size:14px;opacity:.75}.v{font-size:28px;font-weight:600}.v small{font-size:17px}
.r{display:flex;justify-content:space-between;padding:12px 0;border-bottom:1px solid ${dark ? "#333" : "#ddd"};font-size:16px}
table{width:100%;border-collapse:collapse;font-size:16px}th{font-size:13px;opacity:.7;text-align:left;font-weight:500}td,th{padding:9px 4px}
.tabs{display:flex;gap:18px;font-size:14px;margin-top:10px}.bar{height:10px;background:#3b82f6;border-radius:5px;margin:2px 0 8px}`;
const page = (dark, lang, body) => `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>${css(dark)}</style><body><div class="p">${body}</div></body></html>`;
const grid = (items, above) => `<div class="g">${items.map(([l, v, u = ""]) => { const a = `<div class="l">${l}</div>`, b = `<div class="v">${v}<small>${u}</small></div>`; return `<div>${above ? b + a : a + b}</div>`; }).join("")}</div>`;
const rows = (items) => items.map(([l, v]) => `<div class="r"><span>${l}</span><span>${v}</span></div>`).join("");
const table = (head, body) => `<table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${body.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`;
// A drawn curve with printed axis numbers: none of them may become a value of the session.
const curve = (ticks, times) => `<svg width="330" height="150" style="display:block"><path d="M40 110 L80 70 L120 82 L170 50 L230 60 L320 30" stroke="#e5484d" fill="none" stroke-width="3"/>${ticks.map((t, i) => `<text x="0" y="${130 - i * 45}" fill="gray" font-size="13">${t}</text>`).join("")}${times.map((t, i) => `<text x="${40 + i * 95}" y="147" fill="gray" font-size="13">${t}</text>`).join("")}</svg>`;

function garmin(de) {
  const n = (v) => de ? v.replace(".", ",") : v;
  const head = `<h1>${de ? "Laufen" : "Running"}</h1><div class="s">${de ? "30. Dez. 2026 @ 13:20" : "Dec 30, 2026 @ 1:20 PM"}</div>
    <div class="tabs">${(de ? ["Übersicht", "Statistiken", "Runden", "Diagramme"] : ["Overview", "Stats", "Laps", "Charts"]).map((t) => `<span>${t}</span>`).join("")}</div>`;
  return {
    summary: { expect: ["distance", "durationSeconds", "pace", "heartRate", "totalCalories", "date", "time"], html: head + grid([[de ? "Distanz" : "Distance", n("10.02"), " km"], [de ? "Gesamtzeit" : "Total Time", "54:06"],
      [de ? "Ø Pace" : "Avg Pace", "5:24", " /km"], [de ? "Ø Herzfrequenz" : "Avg Heart Rate", "152", " bpm"], [de ? "Gesamtkalorien" : "Total Calories", "742"], [de ? "Anstieg gesamt" : "Total Ascent", "45", " m"]], true) },
    stats: { elapsed: true, expect: ["pace", "heartRate", "maxHeartRate", "activeCalories", "totalCalories"], html: `<h2>Pace</h2>` + rows([[de ? "Ø Pace" : "Avg Pace", "5:24 /km"], [de ? "Beste Pace" : "Best Pace", "4:41 /km"]])
      + `<h2>Timing</h2>` + rows([[de ? "Gesamtzeit" : "Total Time", "54:06"], [de ? "Verstrichene Zeit" : "Elapsed Time", "55:40"]])
      + `<h2>${de ? "Herzfrequenz" : "Heart Rate"}</h2>` + rows([[de ? "Ø Herzfrequenz" : "Avg Heart Rate", "152 bpm"], [de ? "Maximale Herzfrequenz" : "Max Heart Rate", "171 bpm"]])
      + `<h2>${de ? "Kalorien" : "Calories"}</h2>` + rows([[de ? "Ruhekalorien" : "Resting Calories", "80"], [de ? "Aktive Kalorien" : "Active Calories", "662"], [de ? "Gesamtkalorien" : "Total Calories", "742"]]) },
    splits: { splits: true, expect: [], html: `<h2>${de ? "Runden" : "Laps"}</h2>` + table(de ? ["Runde", "Zeit", "Distanz", "Ø Pace", "Ø HF"] : ["Lap", "Time", "Distance", "Avg Pace", "Avg HR"], splits.map(([s, hr], i) => [i + 1, ms(s), n("1.00"), ms(s), hr])) },
    zones: { zones: true, expect: [], html: `<h2>${de ? "Zeit in Herzfrequenz-Zonen" : "Time in Heart Rate Zones"}</h2>` + zones.slice().reverse().map(([z, s, p, a, b]) => `<div class="r"><span>Zone ${z}</span><span class="s">${a}${/\d/.test(a) ? " - " : " "}${b} bpm</span><span>${ms(s)}</span><span>${p}%</span></div>`).join("") },
    chart: { expect: ["heartRate", "maxHeartRate"], html: `<h2>${de ? "Herzfrequenz" : "Heart Rate"}</h2>` + curve(["120", "140", "160"], ["0:00", "18:00", "36:00"]) + grid([[de ? "Ø Herzfrequenz" : "Avg Heart Rate", "152", " bpm"], [de ? "Maximale Herzfrequenz" : "Max Heart Rate", "171", " bpm"]], true) },
  };
}
function fitness(de, mi = false) {
  const n = (v) => de ? v.replace(".", ",") : v;
  return {
    summary: { expect: ["distance", "durationSeconds", "pace", "heartRate", "activeCalories", "totalCalories", "date", "time", "elevation"], html: `<div class="s">${de ? "Mi., 30. Dez." : "Wed, Dec 30"}</div><h1>${de ? "Laufen outdoor" : "Outdoor Run"}</h1><div class="s">${de ? "13:20–14:15" : "1:20 PM–2:15 PM"}</div>
      <h2>${de ? "Trainingsdetails" : "Workout Details"}</h2>` + grid([[de ? "Trainingszeit" : "Workout Time", "0:54:06"], [de ? "Strecke" : "Distance", mi ? "6.23" : n("10.02"), mi ? "MI" : "KM"], [de ? "Aktivitätskilokalorien" : "Active Calories", "662", de ? "KCAL" : "CAL"], [de ? "Gesamtkilokalorien" : "Total Calories", "742", de ? "KCAL" : "CAL"],
      [de ? "Höhenmeter" : "Elevation Gain", mi ? "148" : "45", mi ? "FT" : "M"], [de ? "Ø Leistung" : "Avg. Power", "231", "W"], [de ? "Ø Kadenz" : "Avg. Cadence", "168", "SPM"], [de ? "Ø Pace" : "Avg. Pace", mi ? `8'41"` : `5'24"`, mi ? "/MI" : "/KM"], [de ? "Ø Herzfrequenz" : "Avg. Heart Rate", "152", "BPM"]], false) },
    splits: { splits: true, expect: [], html: `<h2>Splits</h2>` + table(["", de ? "Zeit" : "Time", "Pace", de ? "Herzfrequenz" : "Heart Rate"], splits.map(([s, hr], i) => [i + 1, ms(s, true), prime(s) + (mi ? "/MI" : "/KM"), hr + "BPM"])) },
    zones: { zones: true, expect: ["heartRate"], html: `<h2>${de ? "Herzfrequenz" : "Heart Rate"}</h2>` + curve(["98", "135", "171"], ["13:20", "13:38", "13:56"]) + `<div class="s">152 BPM ${de ? "Ø" : "AVG"}</div>` + zones.map(([z, s, , a, b]) => `<div class="r"><span>Zone ${z}</span><span>${ms(s, true)}</span><span class="s">${a}${/\d/.test(a) ? "–" : ""}${b}BPM</span></div>`).join("") },
  };
}
function strava(de, mi = false) {
  const n = (v) => de ? v.replace(".", ",") : v;
  return {
    summary: { expect: ["distance", "durationSeconds", "pace", "heartRate", "date", "time", "elevation", "calories"], html: `<div class="s">${de ? "30. Dezember 2026 um 13:20" : "December 30, 2026 at 1:20 PM"}</div><h1>${de ? "Lauf am Nachmittag" : "Afternoon Run"}</h1>` + grid([[de ? "Distanz" : "Distance", mi ? "6.23" : n("10.02"), mi ? " mi" : " km"], [de ? "Durchschn. Tempo" : "Avg Pace", mi ? "8:41" : "5:24", mi ? " /mi" : " /km"],
      [de ? "Bewegungszeit" : "Moving Time", "54:06"], [de ? "Höhenzunahme" : "Elevation Gain", mi ? "148" : "45", mi ? " ft" : " m"], [de ? "Kalorien" : "Calories", "742", " Cal"], [de ? "Durchschn. Herzfrequenz" : "Avg Heart Rate", "152", " bpm"]], false) },
    splits: { splits: true, expect: [], html: `<h2>Splits</h2>` + table([mi ? "Mi" : "Km", de ? "Tempo" : "Pace", de ? "Höhe" : "Elev", de ? "HF" : "HR"], splits.map(([s, hr, e], i) => [i + 1, ms(s), e, hr])) },
    zones: { zones: true, expect: [], html: `<h2>${de ? "Herzfrequenzzonen" : "Heart Rate Zones"}</h2>` + zones.slice().reverse().map(([z, s, p, a, b]) => `<div class="r"><span>Z${z} ${(de ? ["Regeneration", "Ausdauer", "Tempo", "Schwelle", "Anaerob"] : ["Recovery", "Endurance", "Tempo", "Threshold", "Anaerobic"])[z - 1]}</span><span>${p}%</span><span>${ms(s)}</span><span class="s">${a}${/\d/.test(a) ? "-" : " "}${b}</span></div>`).join("") },
  };
}
function health(de) {
  const n = (v) => de ? v.replace(".", ",") : v;
  return {
    summary: { expect: ["distance", "durationSeconds", "heartRate", "activeCalories", "date", "time"], html: `<h1>${de ? "Laufen" : "Running"}</h1>` + rows([[de ? "Datum" : "Date", de ? "30.12.2026, 13:20" : "Dec 30, 2026 at 1:20 PM"], [de ? "Dauer" : "Duration", "0:54:06"], [de ? "Strecke" : "Distance", n("10.02") + " km"],
      [de ? "Aktivkalorien" : "Active Energy", "662 kcal"], [de ? "Ruheenergie" : "Resting Energy", "80 kcal"], [de ? "Ø Herzfrequenz" : "Avg. Heart Rate", `152 ${de ? "Schläge/min" : "BPM"}`], [de ? "Quelle" : "Source", "Apple Watch"]]) },
    range: { expect: [], range: true, html: `<h2>${de ? "Herzfrequenz" : "Heart Rate"}</h2><div class="s">${de ? "BEREICH" : "RANGE"}</div><div class="v">98–171 <small>${de ? "Schläge/min" : "BPM"}</small></div>` + curve(["100", "140", "180"], ["13:20", "13:40", "14:00"]) },
  };
}
export const APPS = { "Garmin Connect": garmin, "Apple Fitness": fitness, "Strava": strava, "Apple Health": health };
export function appScreens() {
  return Object.entries(APPS).flatMap(([app, build]) => ["de", "en", ...(build === fitness || build === strava ? ["us"] : [])].flatMap((lang) => Object.entries(build(lang === "de", lang === "us")).map(([name, screen]) =>
    ({ app, lang, name, ...screen, html: page(app === "Apple Fitness" || (app === "Garmin Connect" && lang === "de"), lang, screen.html) }))));
}
