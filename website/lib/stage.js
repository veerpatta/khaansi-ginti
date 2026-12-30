// stage.js - live counting for the Grand Finale with ONE microphone (changed 23 Dec 2026).
// Every 2 seconds we look at the last 4 seconds, find new coughs, and make a fingerprint of each one.
// whose.js then says whose cough it is (or "not sure"). Only numbers are kept; the sound is thrown away.
//
// 23 Dec repair: the old rule dropped every sound that came less than 0.6 s after the one before. Real
// coughs come about every 0.5 s (khu-khu-khu), so half of them were lost. Now every moment is judged by
// ONE look only: the newest second waits for the next look, so no cough is cut and none is counted twice.
import * as brain from "./brain.js";
import { fingerprint } from "./whose.js";

export const WINDOW_SECONDS = 4;        // look at the last 4 seconds ...
export const STEP_SECONDS = 2;          // ... every 2 seconds
export const WAIT_SECONDS = 1;          // the newest second waits for the next look
export const SAME_COUGH_SECONDS = 0.25; // two sounds closer than this = one cough
export const TAIL_SECONDS = 0.8;        // a sound this soon after a cough ...
export const TAIL_DB = 8;               // ... and this much softer = the end of that cough

// how loud is a sound? The loudest 20 ms slice of it, in dB
function peak(r, e) {
  const from = Math.round(e.at / brain.SLICE_SECONDS), to = Math.round((e.at + e.length) / brain.SLICE_SECONDS);
  return Math.max(-99, ...r.loud.slice(from, to));
}

// x: Float32Array of the window. start: seconds since listening began.
// counted: list of {t} already counted (changed in place); counted.until = everything before this moment is done.
// Returns {coughs: [{t, end, print, score}], others: [{t, end, reason, score, speech, cough, print}]}.
export async function listenWindow(x, rate, start, counted, isLast = false) {
  const end = start + x.length / rate, r = await brain.countCoughs(x, rate), coughs = [], others = [];
  const from = counted.until ?? -1, seen = counted.slice();
  const sounds = r.events.map(e => ({ ...e, t: start + e.at, end: start + e.at + e.length, db: peak(r, e) }));
  let until = isLast ? end : Math.max(from, end - WAIT_SECONDS);
  const going = !isLast && sounds.find(s => s.t >= from - 0.1 && s.t < until && s.end > end - 0.06);
  if (going) until = Math.max(from, going.t);                                     // still going on: wait for all of it
  let last = null;                                                                // the cough just before this sound
  for (const s of sounds) {
    if (!s.isCough) {
      if (s.t >= from && s.t < until) others.push({ t: s.t, end: s.end, isCough: false, reason: s.reason, score: s.score, speech: s.speech, cough: s.cough,
        print: brain.maybeCough(s) ? fingerprint(r.clean, s.at, s.length) : null });   // kept in case Gemini hears it too
      continue; }   // never hides a cough
    if (s.t < from - 0.1 || seen.some(c => Math.abs(c.t - s.t) < SAME_COUGH_SECONDS)) { last = s; continue; }  // done in an earlier look
    if (s.t >= until) continue;                                                   // too new: the next look decides
    const gap = last ? s.t - last.t : 99;
    if (gap < SAME_COUGH_SECONDS || (gap < TAIL_SECONDS && s.db <= last.db - TAIL_DB)) continue;   // the end of the same cough
    last = s;
    const c = { t: s.t, end: s.end, print: fingerprint(r.clean, s.at, s.length), score: s.score };
    counted.push(c); coughs.push(c);
  }
  counted.until = until;
  return { coughs, others };
}
