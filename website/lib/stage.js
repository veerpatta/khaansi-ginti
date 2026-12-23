// stage.js - live counting for the Grand Finale with ONE microphone (changed 19 Dec 2026).
// Every 2 seconds we look at the last 4 seconds, find new coughs, and make a fingerprint of each one.
// whose.js then says whose cough it is (or "not sure"). Only numbers are kept; the sound is thrown away.
import * as brain from "./brain.js";
import { fingerprint } from "./whose.js";

export const WINDOW_SECONDS = 4;     // look at the last 4 seconds ...
export const STEP_SECONDS = 2;       // ... every 2 seconds (so nothing is cut in half)
export const SAME_COUGH_SECONDS = 0.6;

// x: Float32Array of the window. start: seconds since listening began.
// counted: list of {t} already counted (changed in place). Returns {coughs: [{t, print, score}], others: [{t, reason}]}.
export async function listenWindow(x, rate, start, counted, isLast = false) {
  const len = x.length / rate, r = await brain.countCoughs(x, rate), coughs = [], others = [];
  for (const e of r.events) {
    if (!isLast && e.at + e.length > len - 0.4) continue;        // may be cut; the next window sees it whole
    const t = start + e.at;
    if (counted.some(c => Math.abs(c.t - t) < SAME_COUGH_SECONDS)) continue;   // already seen in the last window
    if (e.isCough) { const c = { t, end: t + e.length, print: fingerprint(r.clean, e.at, e.length), score: e.score }; counted.push(c); coughs.push(c); }
    else if (!others.some(o => Math.abs(o.t - t) < SAME_COUGH_SECONDS)) { others.push({ t, reason: e.reason }); counted.push({ t }); }
  }
  return { coughs, others };
}
