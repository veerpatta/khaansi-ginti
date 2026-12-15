// stage.js - "Two beds, two mics" (added 15 Dec 2026 for the Grand Finale).
// Each bed has its own microphone. Every cough is counted once, and goes to
// the bed whose microphone heard it LOUDER (compared with that mic's own room
// level). No AI guesses whose voice it is: one mic per person, honest and simple.
import * as brain from "./brain";

export const WINDOW_SECONDS = 4;     // look at the last 4 seconds ...
export const STEP_SECONDS = 2;       // ... every 2 seconds (so nothing is cut in half)
export const SAME_COUGH_SECONDS = 0.6;

// loudness (dB) of the loudest 20 ms between t0 and t1, and the usual room level, for one mic
function peakAndRoom(x, rate, t0, t1) {
  const size = Math.max(1, Math.floor(rate * 0.02)), n = Math.floor(x.length / size), all = new Float64Array(n);
  for (let k = 0; k < n; k++) { let p = 0; for (let i = 0; i < size; i++) { const v = x[k * size + i]; p += v * v; } all[k] = 10 * Math.log10(p / size + 1e-12); }
  const sorted = Array.from(all).sort((a, b) => a - b), room = sorted[Math.floor(sorted.length / 2)] ?? -90;
  let peak = -120; for (let k = Math.max(0, Math.floor(t0 / 0.02)); k < Math.min(n, Math.ceil(t1 / 0.02)); k++) peak = Math.max(peak, all[k]);
  return { peak, room };
}

// mics: array of Float32Array (same length, same moment). start: seconds since stage began.
// counted: list of {t} already counted (changed in place). Returns {coughs: [{t, bed, lift}], others: [{t, reason}]}.
export async function listenWindow(mics, rate, start, counted, isLast = false) {
  const len = mics[0].length / rate, found = [], others = [];
  for (let m = 0; m < mics.length; m++) {
    const r = await brain.countCoughs(mics[m], rate);
    for (const e of r.events) {
      if (!isLast && e.at + e.length > len - 0.4) continue;      // may be cut; the next window sees it whole
      const t = start + e.at;
      if (e.isCough) found.push({ t, at: e.at, length: e.length, score: e.score });
      else others.push({ t, reason: e.reason });
    }
  }
  found.sort((a, b) => a.t - b.t);
  const coughs = [];
  for (const f of found) {
    if (counted.some(c => Math.abs(c.t - f.t) < SAME_COUGH_SECONDS)) continue;   // same cough, heard by both mics
    let bed = 0, best = -999;
    const lifts = mics.map(x => { const { peak, room } = peakAndRoom(x, rate, f.at - 0.1, f.at + f.length + 0.1); return peak - room; });
    lifts.forEach((v, i) => { if (v > best) { best = v; bed = i; } });
    const c = { t: f.t, bed, lift: lifts.map(v => +v.toFixed(1)), score: f.score };
    counted.push(c); coughs.push(c);
  }
  const notCough = others.filter(o => !counted.some(c => Math.abs(c.t - o.t) < SAME_COUGH_SECONDS));
  return { coughs, others: notCough };
}
