// Deterministic synthetic activity screenshots for real-OCR robustness tests.
// Layouts are generic metric cards (not replicas of any app's design). Values
// are drawn from a seeded generator so no fixture value can be memorized.

const LABELS = {
  de: {
    title: "Laufen", distance: "Distanz", duration: "Zeit", moving: "Bewegungszeit", total: "Gesamtzeit", pace: "Ø Pace",
    heartRate: "Ø Herzfrequenz", maxHeartRate: "Max. Herzfrequenz", calories: "Kalorien", elevation: "Höhengewinn", cadence: "Schrittfrequenz",
    months: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
  },
  en: {
    title: "Run", distance: "Distance", duration: "Time", moving: "Moving Time", total: "Total Time", pace: "Avg Pace",
    heartRate: "Avg Heart Rate", maxHeartRate: "Max Heart Rate", calories: "Calories", elevation: "Elevation Gain", cadence: "Cadence",
    months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  },
};

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clock = (seconds) => {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};
const group = (value, lang) => value >= 1000 ? String(value).replace(/\B(?=(\d{3})+(?!\d))/g, lang === "de" ? "." : ",") : String(value);

export function buildScenarios(count = 24, seed = 20261208) {
  const random = rng(seed);
  const pick = (items) => items[Math.floor(random() * items.length)];
  const int = (min, max) => min + Math.floor(random() * (max - min + 1));
  const layouts = ["grid-below", "grid-above", "three-col", "list"];
  const scenarios = [];
  for (let index = 0; index < count; index += 1) {
    const lang = index % 2 ? "en" : "de";
    const theme = index % 4 < 2 ? "dark" : "light";
    const layout = layouts[index % layouts.length];
    const kind = index % 6 === 4 ? "missing" : index % 6 === 5 ? "contradictory" : index % 6 === 3 ? "decoy" : "normal";
    const distance = int(150, 4250) / 100;
    const paceSeconds = int(240, 450);
    const durationSeconds = Math.round(distance * paceSeconds);
    const shownPace = kind === "contradictory" ? paceSeconds + pick([-45, 40, 55]) : paceSeconds;
    const heartRate = int(118, 182);
    const calories = Math.round(distance * int(55, 75));
    const elevation = int(3, 640);
    const cadence = int(152, 188);
    const month = int(1, 12), day = int(1, 28), hour = int(5, 21), minute = int(0, 59);
    const metrics = [
      { key: "distance", label: LABELS[lang].distance, value: `${distance.toFixed(2).replace(".", lang === "de" ? "," : ".")} km` },
      { key: "duration", label: LABELS[lang][pick(["duration", "moving", "total"])], value: clock(durationSeconds) },
      { key: "pace", label: LABELS[lang].pace, value: `${clock(shownPace)} /km` },
      { key: "heartRate", label: LABELS[lang].heartRate, value: `${heartRate} bpm` },
      { key: "calories", label: LABELS[lang].calories, value: `${group(calories, lang)} kcal` },
      { key: "elevation", label: LABELS[lang].elevation, value: `${elevation} m` },
      { key: "cadence", label: LABELS[lang].cadence, value: `${cadence} spm` },
    ];
    const omitted = kind === "missing" ? new Set([pick(["heartRate", "calories"]), pick(["elevation", "cadence"])]) : new Set();
    const shown = metrics.filter((metric) => !omitted.has(metric.key));
    if (kind === "decoy") shown.splice(4, 0, { key: "maxHeartRate", label: LABELS[lang].maxHeartRate, value: `${heartRate + int(8, 20)} bpm` });
    const durationLabel = metrics[1].label;
    const durationKind = /bewegung|moving/i.test(durationLabel) ? "moving" : /gesamt|total/i.test(durationLabel) ? "total" : "unknown";
    const dateText = lang === "de"
      ? `${day}. ${LABELS.de.months[month - 1]} 2026 um ${hour}:${String(minute).padStart(2, "0")}`
      : `${LABELS.en.months[month - 1]} ${day}, 2026 at ${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
    const expected = {
      type: "Running", date: `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      distance: String(distance), durationSeconds, durationKind, pace: clock(shownPace),
      heartRate: omitted.has("heartRate") ? "" : String(heartRate),
      calories: omitted.has("calories") ? "" : String(calories),
      elevation: omitted.has("elevation") ? "" : String(elevation),
      cadence: omitted.has("cadence") ? "" : String(cadence),
    };
    scenarios.push({
      id: `s${String(index + 1).padStart(2, "0")}-${layout}-${theme}-${lang}-${kind}`,
      layout, theme, lang, kind, expected,
      mustFlag: kind === "contradictory" ? ["distance", "pace"] : [],
      device: pick([{ width: 360, scale: 2 }, { width: 390, scale: 3 }, { width: 412, scale: 2.625 }, { width: 430, scale: 3 }, { width: 375, scale: 2 }]),
      fontScale: pick([0.9, 1, 1.15]),
      html: renderHtml({ layout, theme, lang, title: LABELS[lang].title, dateText, metrics: shown }),
    });
  }
  return scenarios;
}

function renderHtml({ layout, theme, lang, title, dateText, metrics }) {
  const dark = theme === "dark";
  const accent = ["#4fc3f7", "#ffb74d", "#81c784", "#e57373", "#ba68c8", "#fff176", "#4dd0e1"];
  const valueColor = (index) => dark ? (index % 3 === 0 ? "#ffffff" : accent[index % accent.length]) : (index % 3 === 0 ? "#111111" : ["#0b62c4", "#b3261e", "#1b7f3b", "#6a1b9a"][index % 4]);
  const card = (metric, index) => {
    const label = `<div class="label">${metric.label}</div>`;
    const value = `<div class="value" style="color:${valueColor(index)}">${metric.value.replace(/ (km|kcal|bpm|spm|m|\/km)$/, ' <span class="unit">$1</span>')}</div>`;
    if (layout === "list") return `<div class="row">${label}${value}</div>`;
    return `<div class="cell">${layout === "grid-above" ? value + label : label + value}</div>`;
  };
  const columns = layout === "three-col" ? 3 : 2;
  const body = layout === "list"
    ? `<div class="list">${metrics.map(card).join("")}</div>`
    : `<div class="grid" style="grid-template-columns:repeat(${columns},1fr)">${metrics.map(card).join("")}</div>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
    html,body{margin:0;background:${dark ? "#121212" : "#f7f7f7"};color:${dark ? "#eeeeee" : "#1d1d1d"};font-family:Arial,"Liberation Sans","DejaVu Sans",sans-serif}
    .page{padding:20px 18px 40px}
    h1{font-size:26px;margin:28px 0 6px} .date{font-size:15px;opacity:.75;margin-bottom:26px}
    .grid{display:grid;gap:22px 14px} .cell{min-width:0}
    .label{font-size:${layout === "three-col" ? 12 : 15}px;${layout === "three-col" ? "text-transform:uppercase;letter-spacing:.4px;" : ""}opacity:.72;margin:3px 0}
    .value{font-size:${layout === "three-col" ? 24 : 28}px;font-weight:700;white-space:nowrap} .unit{font-size:.62em;font-weight:500}
    .row{display:flex;justify-content:space-between;align-items:baseline;padding:13px 0;border-bottom:1px solid ${dark ? "#333" : "#ddd"}}
    .row .value{font-size:21px}
  </style></head><body><div class="page"><h1>${title}</h1><div class="date">${dateText}</div>${body}</div></body></html>`;
}
