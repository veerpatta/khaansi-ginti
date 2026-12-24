// whose.js - "Khaansi ki Pehchaan": whose cough is it? (added 19 Dec 2026, ONE microphone)
// Every person's cough has its own sound: deep or high, rough or smooth.
// We turn each cough into 12 numbers (its "fingerprint"), the same maths phones use for voices (MFCC).
// 23 Dec: ONE person teaches the app (at home, on the same mic). Every new cough gets one of only
// three answers: this person, someone else, or Not sure. In between, it says Not sure (too close to tell). It can still be wrong.
// Sound is used only for these numbers and then thrown away.
import { RATE } from "./brain.js";

export const N_NUMBERS = 12;           // fingerprint size
export const NEAR = 1.2;               // this close to the taught cough = this person
export const FAR = 1.5;                // this far = someone else. In between = Not sure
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
export function average(list) { const m = new Array(N_NUMBERS).fill(0); for (const p of list) for (let i = 0; i < N_NUMBERS; i++) m[i] += p[i] / list.length; return m; }

// Test (17 public cough recordings, 4000 random tries, 3 coughs taught, bursts of 3 coughs):
//   the person's own coughs:  this person 87%, someone else 3%, not sure 10%
//   a stranger's coughs:      this person 12%, someone else 56%, not sure 32%
//   one cough alone: own 74% / 12% / 14%, stranger 8% / 72% / 20%. Two people in one burst: take turns.
//   before (nearest person, limit 3.0): a stranger got the person's name 99% of the time.
// prints: fingerprints of one burst. taught: the person's taught fingerprints.
// Returns {say: "me" | "other" | "unsure", d, print}.
export function decide(prints, taught) {
  const ok = prints.filter(Boolean);
  if (!ok.length || !taught?.length) return { say: "unsure", d: null, print: null };
  const t = average(taught), print = average(ok), d = distance(print, t);
  return { say: d <= NEAR ? "me" : d >= FAR ? "other" : "unsure", d, print };
}

// A burst: a few coughs close together (khu-khu-khu). Their average is much steadier than one
// cough, like hearing a sentence instead of one word.
// events: [{at, length, ...}] sorted by time. Returns groups of indexes, one group per burst.
export function bursts(events) {
  const out = [];
  events.forEach((e, i) => {
    const g = out[out.length - 1], last = g && events[g[g.length - 1]];
    if (g && g.length < BURST_MAX && e.at - (last.at + last.length) <= BURST_GAP) g.push(i); else out.push([i]);
  });
  return out;
}
