// whose.js - "Khaansi ki Pehchaan": whose cough is it? (added 19 Dec 2026, ONE microphone)
// Every person's cough has its own sound: deep or high, rough or smooth.
// We turn each cough into 12 numbers (its "fingerprint"), the same maths phones use for voices (MFCC).
// Each person teaches the app with a few coughs. A new cough goes to the person whose
// fingerprint is nearest. If two people are almost equally near, we say "not sure" (we never guess).
// Sound is used only for these numbers and then thrown away.
import { RATE } from "./brain.js";

export const N_NUMBERS = 12;           // fingerprint size
export const NOT_SURE_RATIO = 0.8;      // nearest / second nearest above this = too close to call
export const TOO_FAR = 1.4;            // further than this from everyone = "someone new?" (was 3.0: it named strangers)
export const BURST_GAP = 1.2;          // coughs less than 1.2 s apart = one burst (khu-khu-khu), judged together
export const BURST_MAX = 4;
const N = 512, HOP = 256, BANDS = 26, LO = 100, HI = 7000;
// how much each number usually moves between coughs of the SAME person (measured 19 Dec on 17 public
// cough recordings with 4+ coughs each, ESC-50). Test: 2 people right 83%, wrong 3%, not sure 14%;
// 3 people right 74%, wrong 5%; 4 people right 68%, wrong 6% (see TRAINING_RESULTS.md).
export const SPREAD = [8.92, 7.48, 6.46, 4.78, 4.13, 4.48, 4.11, 5.2, 3.31, 3.14, 3.59, 3];

const mel = f => 2595 * Math.log10(1 + f / 700), unmel = m => 700 * (10 ** (m / 2595) - 1);
let FB = null;
function filterBank() {
  if (FB) return FB;
  const pts = []; for (let i = 0; i < BANDS + 2; i++) pts.push(unmel(mel(LO) + (mel(HI) - mel(LO)) * i / (BANDS + 1)));
  const bin = pts.map(f => f * N / RATE);
  FB = []; for (let b = 0; b < BANDS; b++) {
    const w = new Float64Array(N / 2 + 1);
    for (let k = 0; k <= N / 2; k++) {
      if (k > bin[b] && k <= bin[b + 1]) w[k] = (k - bin[b]) / (bin[b + 1] - bin[b]);
      else if (k > bin[b + 1] && k < bin[b + 2]) w[k] = (bin[b + 2] - k) / (bin[b + 2] - bin[b + 1]);
    }
    FB.push(w);
  }
  return FB;
}
function power(frame) {                    // plain DFT power of one 512 frame (small, fast enough for a few coughs)
  const re = Float64Array.from(frame), im = new Float64Array(N);
  for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= N; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < N; i += len) { let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
  const p = new Float64Array(N / 2 + 1); for (let k = 0; k <= N / 2; k++) p[k] = re[k] * re[k] + im[k] * im[k]; return p;
}

// x = cleaned 16 kHz sound (from brain.countCoughs), at/length in seconds. Returns 12 numbers, or null.
export function fingerprint(x, at, length) {
  const fb = filterBank(), win = new Float64Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const a = Math.max(0, Math.floor((at - 0.02) * RATE)), b = Math.min(x.length, Math.floor((at + Math.min(Math.max(length, 0.2), 0.6) + 0.02) * RATE));
  const frames = [];
  for (let s = a; s + N <= b; s += HOP) {
    const f = new Float64Array(N); let e = 0; for (let i = 0; i < N; i++) { f[i] = x[s + i] * win[i]; e += f[i] * f[i]; }
    frames.push({ f, e });
  }
  if (!frames.length) return null;
  const top = Math.max(...frames.map(q => q.e));
  const sum = new Float64Array(N_NUMBERS); let wsum = 0;
  for (const { f, e } of frames) {
    if (e < top * 0.01) continue;              // only the loud part of the cough (20 dB below the top)
    const p = power(f), logm = fb.map(w => { let s = 0; for (let k = 0; k < w.length; k++) s += w[k] * p[k]; return Math.log(s + 1e-10); });
    for (let c = 1; c <= N_NUMBERS; c++) {     // DCT; c = 0 (plain loudness) is left out on purpose
      let s = 0; for (let m = 0; m < BANDS; m++) s += logm[m] * Math.cos(Math.PI * c * (m + 0.5) / BANDS);
      sum[c - 1] += s * Math.sqrt(e);
    }
    wsum += Math.sqrt(e);
  }
  return Array.from(sum, v => +(v / wsum).toFixed(3));
}

export function distance(p, q) { let s = 0; for (let i = 0; i < N_NUMBERS; i++) { const d = (p[i] - q[i]) / SPREAD[i]; s += d * d; } return Math.sqrt(s / N_NUMBERS); }
function average(list) { const m = new Array(N_NUMBERS).fill(0); for (const p of list) for (let i = 0; i < N_NUMBERS; i++) m[i] += p[i] / list.length; return m; }

// 23 Dec: stricter. A review found that with the old limits a person the app was never taught got a
// name almost every time. New test on the same 17 recordings (3000 random groups, bursts of 3 coughs):
//   2 people taught: right 85%, wrong 1%, not sure 14%; stranger named 29% (was 59%)
//   3 people taught: right 80%, wrong 2%, not sure 19%; stranger named 27% (was 47%)
//   1 person taught: stranger named 30% (was 99%). One cough alone leans to "not sure".
//   A burst with two people's coughs mixed in gets one name 15% of the time (was 70%).
// people: [{name:[[12 numbers], ...]}]. Returns {who: name or null, why, near: [{name, d}]}
export function whose(print, people) {
  const ready = people.filter(p => p.prints?.length);
  if (!print || !ready.length) return { who: null, why: "nobody taught yet", near: [] };
  const near = ready.map(p => ({ name: p.name, d: +distance(print, average(p.prints)).toFixed(2) })).sort((a, b) => a.d - b.d);
  if (near[0].d > TOO_FAR) return { who: null, why: "sounds like nobody taught yet", near };
  if (near.length > 1 && near[0].d / near[1].d > NOT_SURE_RATIO) return { who: null, why: `too close: ${near[0].name} or ${near[1].name}`, near };
  return { who: near[0].name, why: "nearest", near };
}

// A burst: a few coughs close together. Their average fingerprint is much steadier than one cough
// (like hearing a sentence, not one word). If any single cough in it clearly sounds like a
// DIFFERENT person, two people may have coughed together, so we say "not sure".
export function whoseBurst(prints, people) {
  const ok = prints.filter(Boolean);
  if (!ok.length) return whose(null, people);
  const w = whose(average(ok), people);
  if (!w.who || ok.length < 2) return w;
  for (const p of ok) {
    const one = loose(p, people);
    if (one && one !== w.who) return { who: null, why: `mixed: ${w.who} and ${one}?`, near: w.near };
  }
  return w;
}
function loose(print, people) {      // the old, easy-going rule, used only to spot a mixed burst
  const ready = people.filter(p => p.prints?.length); if (ready.length < 2) return null;
  const near = ready.map(p => ({ name: p.name, d: distance(print, average(p.prints)) })).sort((a, b) => a.d - b.d);
  return near[0].d / near[1].d > 0.85 ? null : near[0].name;
}
// events: [{at, length, ...}] sorted by time. Returns groups of indexes, one group per burst.
export function bursts(events) {
  const out = [];
  events.forEach((e, i) => {
    const g = out[out.length - 1], last = g && events[g[g.length - 1]];
    if (g && g.length < BURST_MAX && e.at - (last.at + last.length) <= BURST_GAP) g.push(i); else out.push([i]);
  });
  return out;
}
