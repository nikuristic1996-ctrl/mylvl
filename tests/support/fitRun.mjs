// Synthetic runs as real FIT files, written with the encoder of the official SDK (devDependency). No recorded data.
import { Encoder, Profile } from "@garmin/fitsdk";
import { deflateRawSync } from "node:zlib";

export const START = Date.UTC(2026, 2, 3, 6, 0, 0);
/** One part of a run. `pace` in s/km; `intensity` = step of a structured workout; `pause` = seconds of a stopped watch in the middle. */
export const part = (seconds, pace, intensity, extra = {}) => ({ seconds, pace, intensity, ...extra });
/** A part given by its distance. */
export const dist = (meters, pace, intensity, extra = {}) => part(Math.round(meters * pace / 1000), pace, intensity, { goal: { meters }, ...extra });

/**
 * laps: "workout" (steps on the watch), "key" (lap key after every part), "auto" (every kilometre), "single" (one lap),
 * "none" (no lap messages). `autoToo`: automatic kilometre laps in addition. `gap`: [from, to] seconds without records.
 */
export function fitRun(parts, { laps = "workout", autoToo = false, heartRate = true, gap, start = START, sport = "running", records = true, sessions = true, position = false } = {}) {
  const e = new Encoder(), at = (s) => new Date(start + s * 1000), M = Profile.MesgNum;
  e.onMesg(M.FILE_ID, { manufacturer: "development", product: 1, serialNumber: 987654321, timeCreated: at(0), type: "activity" });
  if (laps === "workout") {
    const steps = parts.filter((p) => p.intensity); e.onMesg(M.WORKOUT, { sport: "running", numValidSteps: steps.length, wktName: "private name" });
    steps.forEach((p, i) => { p.step = i; e.onMesg(M.WORKOUT_STEP, { messageIndex: i, intensity: p.intensity, durationType: p.goal?.meters ? "distance" : p.open ? "open" : "time", durationValue: p.goal?.meters ? p.goal.meters * 100 : p.open ? 0 : (p.goal?.seconds ?? p.seconds) * 1000 }); });
  }
  e.onMesg(M.EVENT, { timestamp: at(0), event: "timer", eventType: "start" });
  let clock = 0, timer = 0, meters = 0, lap = { clock: 0, timer: 0, meters: 0 }, lapCount = 0, hr = 110; const total = parts.reduce((n, p) => n + p.seconds, 0);
  const close = (lapTrigger, p) => {
    if (timer <= lap.timer) return;
    e.onMesg(M.LAP, { messageIndex: lapCount++, timestamp: at(clock), startTime: at(lap.clock), totalTimerTime: timer - lap.timer, totalElapsedTime: clock - lap.clock, totalDistance: meters - lap.meters, lapTrigger, sport, ...(heartRate ? { avgHeartRate: Math.round(hr) } : {}), ...(p?.intensity && laps === "workout" ? { intensity: p.intensity, wktStepIndex: p.step } : { intensity: "active" }) });
    lap = { clock, timer, meters };
  };
  parts.forEach((p, i) => {
    const half = Math.floor(p.seconds / 2);
    for (let s = 0; s < p.seconds; s += 1) {
      if (p.pause && s === half) { e.onMesg(M.EVENT, { timestamp: at(clock), event: "timer", eventType: "stopAll" }); clock += p.pause; e.onMesg(M.EVENT, { timestamp: at(clock), event: "timer", eventType: "start" }); }
      const step = 1000 / p.pace, noise = 1 + 0.04 * Math.sin(timer * 1.7) + 0.02 * Math.sin(timer / 23); clock += 1; timer += 1; meters += step * noise;
      hr += ((p.pace < 300 ? 172 : 138) - hr) / 40;
      if (records && !(gap && clock > gap[0] && clock < gap[1])) e.onMesg(M.RECORD, { timestamp: at(clock), distance: meters, enhancedSpeed: step * noise, ...(heartRate ? { heartRate: Math.round(hr) } : {}), ...(position ? { positionLat: 565000000 + timer, positionLong: 95000000 + timer } : {}) });
      if ((laps === "auto" || autoToo) && meters - lap.meters >= 1000 && timer < total) close("distance", p);
    }
    const end = i === parts.length - 1;
    if (laps === "workout" || laps === "key") close(end ? "sessionEnd" : laps === "key" || p.key ? "manual" : p.goal?.meters ? "distance" : "time", p);
  });
  if (laps === "auto" || laps === "single") close("sessionEnd");
  e.onMesg(M.EVENT, { timestamp: at(clock), event: "timer", eventType: "stopAll" });
  if (sessions) e.onMesg(M.SESSION, { messageIndex: 0, timestamp: at(clock), startTime: at(0), sport, totalTimerTime: timer, totalElapsedTime: clock, totalDistance: meters, numLaps: lapCount, ...(heartRate ? { avgHeartRate: 150 } : {}) });
  e.onMesg(M.ACTIVITY, { timestamp: at(clock), totalTimerTime: timer, numSessions: 1, type: "manual" });
  return e.close();
}

const crc32 = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k += 1) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
/** Minimal ZIP writer. `lie`: size written into the directory instead of the real one. */
export function zip(files, { store = false, lie } = {}) {
  const out = [], central = []; let offset = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), packed = store ? Buffer.from(data) : deflateRawSync(data), head = Buffer.alloc(30), c = Buffer.alloc(46), size = lie ?? data.length;
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(store ? 0 : 8, 8); head.writeUInt32LE(crc32(data), 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(size, 22); head.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(store ? 0 : 8, 10); c.writeUInt32LE(crc32(data), 16); c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(size, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    out.push(head, n, packed); central.push(c, n); offset += 30 + n.length + packed.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...out, dir, end]));
}
