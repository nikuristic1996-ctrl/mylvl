// The 20 binding scenarios as synthetic FIT files. Used by the tests and by tests/tools/fit-scenarios.mjs (table).
import { dist, fitRun, part } from "./fitRun.mjs";
const EASY = 345, JOG = 400;
/** Structured workout: warm-up, repetitions with recoveries between them, cool-down. */
export const reps = (list, { warm = 900, cool = 600, rest = 90 } = {}) => [part(warm, EASY, "warmup"), ...list.flatMap((r, i) => [r, ...(i < list.length - 1 ? [part(Array.isArray(rest) ? rest[i] : rest, JOG, "recovery")] : [])]), part(cool, EASY, "cooldown")];
export const times = (n, make) => Array.from({ length: n }, make);
const m400 = () => dist(400, 240, "interval"), min3 = () => part(180, 245, "interval"), plan400 = { reps: 5, meters: 400, restSeconds: 90, pace: { min: 235, max: 245 }, warmupSeconds: 900, cooldownSeconds: 600 }, plan3 = { reps: 3, seconds: 180, restSeconds: 90, pace: { min: 240, max: 250 }, warmupSeconds: 900, cooldownSeconds: 600 };
const plan800 = { reps: 4, meters: 800, restSeconds: 90, pace: { min: 240, max: 250 }, warmupSeconds: 900, cooldownSeconds: 600 }, hr = { heartRate: false };
const stops = (list, options) => ({ list, options });
const five = () => reps(times(5, m400));
export const SCENARIOS = [
  { id: 1, title: "5 × 400 m exactly as planned", plan: plan400, ...stops(five()) },
  { id: 2, title: "5 × 400 m planned, 8 × 400 m run (3 extra by lap key)", plan: plan400,
    ...stops([part(900, EASY, "warmup"), ...times(5, m400).flatMap((r) => [r, part(90, JOG, "recovery")]), ...times(3, () => dist(400, 240, undefined, { key: true })).flatMap((r) => [r, part(90, JOG, undefined, { key: true })]), part(600, EASY, undefined)]) },
  { id: 3, title: "5 × 400 m planned, 5 × 600 m run", plan: plan400, ...stops(reps(times(5, () => dist(600, 242, "interval"))), { laps: "key" }) },
  { id: 4, title: "3 × 3 min planned, 6 × 3 min run", plan: plan3, ...stops(reps(times(6, min3)), { laps: "key" }) },
  { id: 5, title: "4 × 800 m planned, only 3 × 800 m run", plan: plan800, ...stops([...reps(times(3, () => dist(800, 245, "interval"))).slice(0, -1), part(300, EASY, "cooldown")]) },
  { id: 6, title: "Same repetitions, faster", plan: plan400, ...stops(reps(times(5, () => dist(400, 222, "interval")))) },
  { id: 7, title: "Same repetitions, longer cool-down", plan: plan400, ...stops(reps(times(5, m400), { cool: 1500 })) },
  { id: 8, title: "Recoveries of different length", plan: plan400, ...stops(reps(times(5, m400), { rest: [60, 120, 180, 75] }), { laps: "key" }) },
  { id: 9, title: "Easy run with automatic kilometre laps", ...stops([part(3300, EASY)], { laps: "auto" }) },
  { id: 10, title: "Laps by lap key", plan: plan800, ...stops(reps(times(4, () => dist(800, 246))), { laps: "key", autoToo: true }) },
  { id: 11, title: "Structured workout: 4 × 5 min threshold", plan: { reps: 4, seconds: 300, restSeconds: 120, pace: { min: 262, max: 272 } }, ...stops(reps(times(4, () => part(300, 266, "active")), { rest: 120 }), { autoToo: true }) },
  { id: 12, title: "Fartlek with changing times", ...stops(reps([60, 120, 180, 240, 180, 120, 60].map((s) => part(s, 250)), { rest: 75 }), { laps: "key" }) },
  { id: 13, title: "Tempo run of 25 min without lap marks", ...stops([part(900, EASY), part(1500, 268), part(720, EASY)], { laps: "auto" }) },
  { id: 14, title: "Long run with 2 × 20 min marathon pace", ...stops([part(3000, 350, "active"), part(1200, 290, "active"), part(300, 350, "recovery"), part(1200, 290, "active"), part(900, 350, "cooldown")], { autoToo: true }) },
  { id: 15, title: "No heart rate", plan: plan400, ...stops(five(), hr) },
  { id: 16, title: "No lap messages, 5 × 400 m", plan: plan400, ...stops(five().map((p) => ({ ...p, intensity: undefined })), { laps: "none" }) },
  { id: 17, title: "Damaged file (cut off)", plan: plan400, ...stops(five()), change: (b) => b.slice(0, Math.floor(b.length * 0.6)) },
  { id: 18, title: "Same activity imported twice", plan: plan400, ...stops(five()) },
  { id: 19, title: "Recording interrupted inside a repetition", plan: plan800, ...stops(reps([dist(800, 245, "interval"), dist(800, 245, "interval", { pause: 240 }), dist(800, 245, "interval"), dist(800, 245, "interval")])) },
  { id: 20, title: "Runner reports 8 × 400 m, watch shows 5", plan: plan400, answer: { reps: 8, pace: "planned" }, ...stops(five()) },
];
export const fileOf = (s) => { const b = fitRun(s.list.map((p) => ({ ...p })), s.options); return s.change ? s.change(b) : b; };
