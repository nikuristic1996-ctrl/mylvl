/**
 * Behaviour of a synthetic runner in the quality sessions of a course (pekiCourse.mjs). Every entry gives `share` (length of
 * the run against the plan) and `answer` (feedback with the optional answer `quality`).
 */
const workOf = (u) => u.scientific.segments.filter((x) => x.part === "work"), restOf = (u) => u.scientific.segments.find((x) => x.part === "recover")?.seconds ?? 0;
/** Sessions with equal repetitions or one block, without strides. */
export const plain = (u) => { const w = workOf(u); return u.scientific.qualityWorkSeconds >= 240 && w.every((x) => x.seconds === w[0].seconds && x.zone === w[0].zone); };
/** What really happens when `reps` repetitions of `each` (metres or seconds) are run: the answer and the longer run. */
export function done(u, { reps = 1, each = 1, pace } = {}) {
  const w = workOf(u), size = w[0].meters ?? w[0].seconds, n = Math.max(1, Math.round(w.length * reps)), length = Math.round(size * each / 10) * 10, seconds = length * (w[0].meters ? w[0].seconds / w[0].meters : 1);
  const more = n * seconds + (n - 1) * restOf(u) - w.length * w[0].seconds - (w.length - 1) * restOf(u), total = u.scientific.durationSeconds;
  const quality = n === w.length && length === size && !pace ? { done: "planned" } : { done: "different", ...(n !== w.length ? { reps: n } : {}), ...(length !== size ? { each: length } : {}), ...(pace ? { pace } : {}) };
  return { share: (total + more) / total, quality };
}
const from = (first, last = 99) => (w) => w >= first && w <= last;
/** All scenarios of the order (A–P) that can be told apart in a whole course; L and M are tested on single sessions. */
export function scenarios({ GOOD, BAD, PAIN }) {
  const always = from(1), make = (what, { when = always, feeling = GOOD, tell = true, ran = true, easier = false } = {}) => () => {
    let hits = 0; const seen = new Map();
    const hit = (w, u) => { if (easier ? !u.scientific.qualityWorkSeconds || plain(u) && u.scientific.phase !== "taper" || workOf(u).length < 2 : !plain(u) || !when(w, u)) return null; if (!seen.has(u.id)) seen.set(u.id, ++hits); return done(u, what(seen.get(u.id), u)); };
    return { share: (w, u) => ran ? hit(w, u)?.share ?? 1 : 1, answer: (w, u) => { const h = hit(w, u); const bad = feeling && feeling !== GOOD && u.scientific.qualityWorkSeconds >= 240; if (!h && bad) return feeling; return h ? feeling === null ? null : { ...feeling, ...(tell ? { quality: h.quality } : {}) } : GOOD; } };
  };
  const once = (what) => { let id; return make(what, { when: (w, u) => w >= 5 && u.scientific.qualityWorkSeconds >= 480 && (id ??= u.id) === u.id }); };
  const longer = (extra, feeling = GOOD) => () => ({ share: (w, u) => plain(u) ? 1 + extra * 60 / u.scientific.durationSeconds : 1, answer: () => feeling });
  return {
    "0 as planned": () => ({}),
    "0 as planned, answered": make(() => ({})),
    "A repetitions doubled": make(() => ({ reps: 2 })),
    "B repetitions 5 to 8": make(() => ({ reps: 1.6 })),
    "C repetitions half longer": make(() => ({ each: 1.5 })),
    "D repeatedly faster": make(() => ({ pace: "faster" })),
    "E only cool-down longer": () => { const a = longer(15)(); return { ...a, answer: (_w, u) => plain(u) ? { ...GOOD, quality: { done: "planned" } } : GOOD }; },
    "F longer, sections unknown": longer(15),
    "G repeatedly incomplete": make(() => ({ reps: 0.6 })),
    "H more, badly tolerated": make(() => ({ reps: 1.5 }), { feeling: BAD }),
    "H more, pain": make(() => ({ reps: 1.5 }), { feeling: PAIN }),
    "I more, no feedback at all": make(() => ({ reps: 1.5 }), { feeling: null }),
    "J more, well tolerated": make(() => ({ reps: 1.5 })),
    "K answer does not fit the run": make(() => ({ reps: 2 }), { ran: false }),
    "N more, once": once(() => ({ reps: 1.5 })),
    "O more, only in easier weeks": make(() => ({ reps: 2 }), { easier: true }),
    "P same time, half of the work": () => { const a = make(() => ({ reps: 0.5 }))(); return { ...a, share: () => 1 }; },
  };
}
