// night.js - keeps an honest record of when the night watch was really listening (23 Dec 2026).
// Only times are kept, in this browser. Never any sound.
import { nightOf } from "./brain.js";
export const GAP_MS = 15000;                 // no sound from the mic for 15 s = it was not listening
const GAPS = "kg_gaps", ALIVE = "kg_alive";
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "") ?? d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
export const hhmm = t => t ? new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false }) : "--:--";
export function readGaps() { return get(GAPS, {}); }
export function addGap(from, to) { const g = readGaps(), n = nightOf(new Date(from)); (g[n] = g[n] || []).push([from, to]); put(GAPS, g); return g; }
export function clearGaps() { put(GAPS, {}); }
// listening stopped and did not come back: an open gap, closed when night watch starts again
export function addStop(at) { return addGap(at, null); }
export function closeStops(now = Date.now()) { const g = readGaps(); for (const n in g) g[n] = g[n].map(([a, b]) => [a, b ?? (now - a < 16 * 3600e3 ? now : null)]); put(GAPS, g); return g; }
// heartbeat: if the page dies in the night, the next visit can say when it stopped
export function alive(since) { put(ALIVE, { since, last: Date.now() }); }
export function ended() { try { localStorage.removeItem(ALIVE); } catch {} }
export function lostLastTime() { const a = get(ALIVE, null); if (!a || Date.now() - a.last < 60000) return null; ended(); addStop(a.last); return a.last; }
