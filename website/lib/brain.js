// brain.js - the same steps as Crystal's Python brain (khaansi_brain.py, version 4: trained cough brain)
import COUGH_BRAIN from "./learned_cough_ear.json";
// 1 CLEAN the steady room sound, 2 SLICE into 20 ms, 3 FIND bursts (split khu-khu-khu),
// 4 JUDGE: rules + the AI ear (Google's YAMNet, runs inside this browser, sound never leaves)
export const RATE = 16000;
export const SLICE_SECONDS = 0.02;
export const START_DB = 6, END_DB = 4, PEAK_DB = 8, NEW_BLAST_DB = 10, QUIET_COUGH_DB = 4;
export const SHORTEST_COUGH = 0.06;   // rule 1: loud part shorter = clap or knock
export const LONGEST_COUGH = 1.2;     // rule 2: longer = talking or music
export const AI_SAYS_COUGH = 0.96;    // rule 3 (v4): our trained cough brain's score around the burst
export const AI_SAYS_COUGH_ALONE = 0.96;
// 23 Dec: the AI ear's files are served by this website itself (/ai), so the browser can keep them
// for offline use. The Google/jsDelivr copies are only a second try.
const EAR_FILES = [
  { wasm: "/ai", model: "/ai/yamnet.tflite" },
  { wasm: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@1.2.3/wasm", model: "https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite" },
];

export function to16k(x, rate) {
  if (rate === RATE) return Float64Array.from(x);
  const n = Math.floor(x.length * RATE / rate), out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i * rate / RATE, j = Math.floor(t), f = t - j;
    out[i] = j + 1 < x.length ? x[j] * (1 - f) + x[j + 1] * f : x[x.length - 1];
  }
  return out;
}

// --- tiny FFT (n = power of 2) ---
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
function percentile(arr, p) {
  const a = Array.from(arr).sort((x, y) => x - y);
  if (!a.length) return 0;
  const idx = (a.length - 1) * p / 100, lo = Math.floor(idx), hi = Math.ceil(idx);
  return a[lo] + (a[hi] - a[lo]) * (idx - lo);
}

// 1. CLEAN: turn every "note" down by its usual room level (fan, cooler, crowd hum)
export function cleanSound(x) {
  const n = 512, hop = 256, half = n / 2 + 1;
  const win = new Float64Array(n); for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
  const pad = new Float64Array(x.length + 2 * n); pad.set(x, n);
  const starts = []; for (let i = 0; i < pad.length - n; i += hop) starts.push(i);
  const F = starts.length, RE = [], IM = [], mags = [];
  for (const s of starts) {
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = pad[s + i] * win[i];
    fft(re, im); RE.push(re); IM.push(im);
    const m = new Float64Array(half); for (let k = 0; k < half; k++) m[k] = Math.hypot(re[k], im[k]); mags.push(m);
  }
  const usual = new Float64Array(half), col = new Float64Array(F);
  for (let k = 0; k < half; k++) { for (let f = 0; f < F; f++) col[f] = mags[f][k]; usual[k] = percentile(col, 30); }
  const out = new Float64Array(pad.length), wsum = new Float64Array(pad.length);
  for (let f = 0; f < F; f++) {
    const re = RE[f], im = IM[f];
    for (let k = 0; k < half; k++) {
      const g = Math.max(1 - 1.5 * usual[k] / (mags[f][k] + 1e-12), 0.2);
      re[k] *= g; im[k] *= g; if (k > 0 && k < n / 2) { re[n - k] *= g; im[n - k] *= g; }
    }
    for (let i = 0; i < n; i++) im[i] = -im[i];          // inverse FFT = conj, fft, conj, /n
    fft(re, im);
    const s = starts[f];
    for (let i = 0; i < n; i++) { out[s + i] += (re[i] / n) * win[i]; wsum[s + i] += win[i] * win[i]; }
  }
  const y = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = out[i + n] / Math.max(wsum[i + n], 1e-6);
  return y;
}

// 2. SLICE: loudness of every 20 ms slice
export function sliceSound(x) {
  const size = Math.floor(RATE * SLICE_SECONDS), count = Math.floor(x.length / size), loud = new Float64Array(count);
  for (let k = 0; k < count; k++) {
    let mean = 0; for (let i = 0; i < size; i++) mean += x[k * size + i]; mean /= size;
    let p = 0; for (let i = 0; i < size; i++) { const v = x[k * size + i] - mean; p += v * v; }
    loud[k] = 10 * Math.log10(p / size + 1e-12);
  }
  return loud;
}

// 3. FIND bursts, and split where a new blast starts
function splitNewBlasts(L, start, end) {
  const pieces = []; let ps = start, peak = L[start], dip = null;
  for (let k = start + 1; k <= end; k++) {
    const nb = dip !== null && L[k] - dip >= NEW_BLAST_DB && L[k] - L[k - 1] >= 3 && k - ps >= 8 && L[k] >= peak - 8;
    if (nb) { pieces.push([ps, k - 1]); ps = k; peak = L[k]; dip = null; continue; }
    if (dip === null && L[k] > peak) peak = L[k];
    if (peak - L[k] >= NEW_BLAST_DB) dip = dip === null ? L[k] : Math.min(dip, L[k]);
  }
  pieces.push([ps, end]); return pieces;
}
export function findBursts(L, room, startDb = START_DB) {
  const out = []; let i = 0; const n = L.length;
  while (i < n) {
    if (L[i] > room + startDb) {
      let s = i; while (s > 0 && L[s - 1] > room + END_DB) s--;
      let e = i; while (e + 1 < n && L[e + 1] > room + END_DB) e++;
      out.push(...splitNewBlasts(L, s, e)); i = e + 1;
    } else i++;
  }
  return out;
}

// 4. The AI ear (YAMNet via MediaPipe). Loaded once; if it fails, rules judge alone.
let earPromise = null, rulesOnly = false;
export function loadAiEar() {
  if (rulesOnly) return Promise.resolve(null);
  if (!earPromise) earPromise = (async () => {
    const { AudioClassifier, FilesetResolver } = await import("@mediapipe/tasks-audio");
    for (const f of EAR_FILES) {
      try {
        const files = await FilesetResolver.forAudioTasks(f.wasm);
        return await AudioClassifier.createFromOptions(files, { baseOptions: { modelAssetPath: f.model }, scoreThreshold: 0, maxResults: -1 });
      } catch (e) { console.warn("AI ear not loaded from", f.wasm, e); }
    }
    earPromise = null;                       // so "Try again" really tries again
    return null;
  })().catch(() => (earPromise = null));
  return earPromise;
}
// The person chose to go on without the AI ear (talking may then be counted as a cough).
export function setRulesOnly(on = true) { rulesOnly = on; }
function aiScore(ear, x, a, b) {
  const clip = new Float32Array(15600);
  for (let i = a, j = 0; i < b && j < 15600; i++, j++) clip[j] = i >= 0 && i < x.length ? x[i] : 0;
  const res = ear.classify(clip, RATE);
  const cats = res?.[0]?.classifications?.[0]?.categories || [];
  // v4: our own small cough brain (trained on 7,000 real recordings) reads 20 of the 521 sound scores.
  const score = {}; for (const c of cats) score[c.categoryName] = c.score;
  let total = COUGH_BRAIN.bias;
  for (const [name, weight] of Object.entries(COUGH_BRAIN.weights)) total += weight * Math.log((score[name] || 0) + 0.001);
  return 1 / (1 + Math.exp(-total));
}
function hissShare(x, a, b) {
  let n = 1; while (n < b - a) n <<= 1;
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = a; i < b; i++) re[i - a] = x[i] || 0;
  fft(re, im); let hi = 0, all = 0;
  for (let k = 1; k < n / 2; k++) { const p = re[k] * re[k] + im[k] * im[k]; all += p; if (k * RATE / n > 800) hi += p; }
  return hi / (all + 1e-12);
}

export async function countCoughs(samples, rate, startDb = START_DB) {
  const ear = await loadAiEar();
  const x = cleanSound(to16k(samples, rate));
  const loud = sliceSound(x);
  if (!loud.length) return { coughs: 0, events: [], loud: [], line: 0, ai: !!ear };
  const room = Math.max(percentile(loud, 50), -90);
  const timeline = [];
  if (ear) for (let i = 0; i <= Math.max(0, x.length + 15600 - 15600); i += Math.floor(RATE * 0.24)) timeline.push([i / RATE, aiScore(ear, x, i - 7800, i + 7800)]);
  const events = [], size = Math.floor(RATE * SLICE_SECONDS);
  for (const [s, e] of findBursts(loud, room, startDb)) {
    let top = -999, pk = 0; for (let k = s; k <= e; k++) if (loud[k] > top) { top = loud[k]; pk = k - s; }
    if (top < room + PEAK_DB) continue;
    let loudN = 0; for (let k = s; k <= e; k++) if (loud[k] > top - 10) loudN++;
    const loudPart = loudN * SLICE_SECONDS, length = (e - s + 1) * SLICE_SECONDS;
    let isCough, reason, score = 0;
    if (loudPart < SHORTEST_COUGH) [isCough, reason] = [false, "Too short (clap or knock)"];
    else if (length > LONGEST_COUGH) [isCough, reason] = [false, "Too long (talking or music)"];
    else if (!ear) {
      if (hissShare(x, s * size, (e + 1) * size) < 0.06) [isCough, reason] = [false, "Hum, not hiss (voice)"];
      else if (pk / (e - s + 1) > 0.4) [isCough, reason] = [false, "Does not start with a blast"];
      else [isCough, reason] = [true, "Cough (rules)"];
    } else {
      const peakT = (s + pk) * SLICE_SECONDS;
      const around = Math.max(0, ...timeline.filter(([t]) => Math.abs(t - peakT) <= 0.3).map(([, v]) => v));
      const a = Math.floor(Math.max(0, s * SLICE_SECONDS - 0.15) * RATE), b = Math.floor(Math.min(x.length, ((e + 1) * SLICE_SECONDS + 0.15) * RATE));
      const alone = aiScore(ear, x, a, b);
      score = Math.max(around, alone);
      [isCough, reason] = around >= AI_SAYS_COUGH || alone >= AI_SAYS_COUGH_ALONE ? [true, "Cough"] : [false, "AI: not a cough"];
    }
    events.push({ at: +(s * SLICE_SECONDS).toFixed(2), length: +length.toFixed(2), score: +score.toFixed(2), isCough, reason });
  }
  // Quiet coughs: the AI ear is sure (0.3+) at a spot we did not count, and there is a small sound there.
  const counted = events.filter(e => e.isCough).map(e => e.at);
  timeline.forEach(([t, v], k) => {
    const before = k > 0 ? timeline[k - 1][1] : 0, after = k + 1 < timeline.length ? timeline[k + 1][1] : 0;
    if (v < AI_SAYS_COUGH || v < before || v <= after) return;
    if (counted.some(c => Math.abs(t - c) < 0.6)) return;
    let top = -999; for (let k2 = Math.floor(Math.max(0, t - 0.4) / SLICE_SECONDS); k2 < Math.min(loud.length, (t + 0.4) / SLICE_SECONDS); k2++) top = Math.max(top, loud[k2]);
    if (top < room + QUIET_COUGH_DB) return;
    events.push({ at: +t.toFixed(2), length: 0.3, score: +v.toFixed(2), isCough: true, reason: "Quiet cough (AI ear)" }); counted.push(t);
  });
  events.sort((a, b) => a.at - b.at);
  return { coughs: events.filter(e => e.isCough).length, events, loud: Array.from(loud), line: room + startDb, room, ai: !!ear, clean: x };
}

// Pack the sound as a small WAV (16 kHz, 16-bit) in base64, for the optional Gemini check.
export function toWavBase64(samples, rate) {
  const x = to16k(samples, rate); let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v));
  const buf = new ArrayBuffer(44 + x.length * 2), d = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); d.setUint32(4, 36 + x.length * 2, true); w(8, "WAVEfmt "); d.setUint32(16, 16, true);
  d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true);
  d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, "data"); d.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) d.setInt16(44 + i * 2, Math.round(x[i] / m * 0.9 * 32767), true);
  let bin = ""; const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(bin);
}

// ---- night log (kept only in this browser) ----
export const NIGHT_HOURS = [20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6, 7];
export function hourLabel(h) { return h === 0 ? "12 AM" : h === 12 ? "12 PM" : `${h % 12} ${h >= 12 ? "PM" : "AM"}`; }
export function nightOf(d) {
  const m = new Date(d);
  if (m.getHours() < 12) m.setDate(m.getDate() - 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-${String(m.getDate()).padStart(2, "0")}`;
}
export function addCoughs(log, d, n) {
  const night = nightOf(d), h = String(new Date(d).getHours());
  log[night] = log[night] || {};
  log[night][h] = (log[night][h] || 0) + n;
  return log;
}
export function nightTable(log, night) { const h = log[night] || {}; return NIGHT_HOURS.map(x => [hourLabel(x), h[String(x)] || 0]); }
export function nightSummary(log, night) {
  const rows = nightTable(log, night); const total = rows.reduce((a, r) => a + r[1], 0);
  const busiest = total ? rows.reduce((a, r) => (r[1] > a[1] ? r : a)) : ["-", 0];
  return { total, busiestHour: busiest[0], busiestCount: busiest[1] };
}
// 23 Dec: only real nights IN A ROW count (the practice night and gaps do not). A review found that
// 14 scattered nights, months apart, said "cough for over two weeks". Now it counts back from the
// latest saved night and stops at the first night with no cough or a night that was not watched.
const REAL = /^\d{4}-\d{2}-\d{2}$/, coughed = h => Object.values(h || {}).reduce((a, b) => a + b, 0) > 0;
export function nightsInRow(log) {
  const real = Object.keys(log).filter(k => REAL.test(k)).sort();
  if (!real.length) return 0;
  let n = 0, d = new Date(real[real.length - 1] + "T12:00:00");
  for (;;) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (!coughed(log[k])) return n;
    n++; d.setDate(d.getDate() - 1);
  }
}
export const nightsWithCough = nightsInRow;     // old name, same meaning now
export function practiceNight() {
  return { "PRACTICE (made-up)": { 20: 2, 21: 1, 22: 0, 23: 3, 0: 6, 1: 9, 2: 14, 3: 11, 4: 7, 5: 12, 6: 8, 7: 3 } };
}
export function morningReport(log, night, person) {
  const s = nightSummary(log, night), days = nightsWithCough(log);
  return [
    `Khaansi Ginti - Morning report for ${person}`, `Night of ${night}`, "",
    `Coughs counted: ${s.total}`, `Most coughs: around ${s.busiestHour} (${s.busiestCount} coughs)`,
    `Nights in a row with cough: ${days}${night.startsWith("PRACTICE") ? " (practice night not counted)" : ""}`, "",
    `${person} ne raat mein ${s.total} baar khaansa.`, `Sabse zyada khaansi ${s.busiestHour} ke aas-paas hui.`, "",
    days >= 14 ? "Khaansi 2 hafte se zyada ho gayi hai. Sarkari aspatal mein jaanch muft hai." : "Agar khaansi 2 hafte se zyada rahe, to doctor ko yeh chart dikhayein.",
    days >= 14 ? "Cough for 2 weeks or more: please get a free check-up at the government hospital." : "If the cough lasts 2 weeks or more, show this chart to a doctor.",
    "", "This app only COUNTS coughs. It cannot say why someone coughs. Only a doctor and tests can say that.",
  ].join("\n");
}
