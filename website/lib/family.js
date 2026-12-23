// family.js - the ONE person this app counts for (23 Dec 2026). Kept only in this browser.
// We keep a few cough fingerprints (12 numbers each) of that person. Never any sound.
import { fingerprint, decide, bursts } from "./whose.js";

const OWNER = "kg_owner", OLD = "kg_family", NIGHTS = "kg_wholog2", MIC = "kg_mictest", MED = "kg_med";
export const MAX_PRINTS = 6;
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "") ?? d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export function readOwner() {
  const o = get(OWNER, null); if (o && (o.name || o.prints?.length)) return { name: o.name || "", prints: o.prints || [] };   // an empty name never loses the taught cough
  const old = get(OLD, null); if (Array.isArray(old) && old[0]?.name) return { name: old[0].name, prints: old[0].prints || [] };
  return { name: "Dadaji", prints: [] };
}
export function saveOwner(o) { put(OWNER, o); }
export function printsOf(r) { return r.events.filter(e => e.isCough).map(e => fingerprint(r.clean, e.at, e.length)).filter(Boolean); }

// r = result of brain.countCoughs. Returns {me, other, unsure, last} or null if nobody is taught yet.
// Coughs close together (a burst) get one answer together. last = the last burst, for the bars.
export function splitOne(r, owner) {
  if (!owner?.prints?.length) return null;
  const out = { me: 0, other: 0, unsure: 0, last: null };
  const coughs = r.events.filter(e => e.isCough).sort((a, b) => a.at - b.at);
  for (const g of bursts(coughs)) {
    const w = decide(g.map(i => fingerprint(r.clean, coughs[i].at, coughs[i].length)), owner.prints);
    out[w.say] += g.length; out.last = w;
  }
  return out;
}

// per night: {night: {me, other, unsure}}
export function readNights() { return get(NIGHTS, {}); }
export function addNight(night, split) {
  const l = readNights(), n = (l[night] = l[night] || { me: 0, other: 0, unsure: 0 });
  for (const k of ["me", "other", "unsure"]) n[k] += split[k];
  put(NIGHTS, l); return l;
}
export function clearNights() { put(NIGHTS, {}); }

// Finale mic test: the person coughs 10 times, other people 20 times.
// Pass: at least 8 of 10 counted as the person, at most 4 of 20 others counted as the person.
export function readMic() { return get(MIC, { mine: { me: 0, all: 0 }, others: { me: 0, all: 0 } }); }
export function addMic(who, split) {
  const m = readMic(); m[who].me += split.me; m[who].all += split.me + split.other + split.unsure; put(MIC, m); return m;
}
export function clearMic() { const m = { mine: { me: 0, all: 0 }, others: { me: 0, all: 0 } }; put(MIC, m); return m; }

// "Medicine started" marks: {night: true}
export function readMed() { return get(MED, {}); }
export function toggleMed(night) { const m = readMed(); if (m[night]) delete m[night]; else m[night] = true; put(MED, m); return m; }
