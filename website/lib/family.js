// family.js - the family members the app knows (19-23 Dec 2026). Kept only in this browser.
// For each person we keep a few cough fingerprints (12 numbers each). Never any sound.
import { fingerprint, whoseBurst, bursts } from "./whose.js";

const KEY = "kg_family", WHO = "kg_wholog", SCORE = "kg_check";
export const COLORS = ["#0b6e6e", "#c2410c", "#6d28d9"];
export const MAX_PEOPLE = 3, MAX_PRINTS = 6;
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "") ?? d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export function readFamily() { const f = get(KEY, null); return Array.isArray(f) && f.length ? f : [{ name: "Dadaji", prints: [] }, { name: "Papa", prints: [] }]; }
export function saveFamily(f) { put(KEY, f); }
export function printsOf(r) { return r.events.filter(e => e.isCough).map(e => fingerprint(r.clean, e.at, e.length)).filter(Boolean); }

// r = result of brain.countCoughs. Returns per person counts + not sure.
// Coughs close together (a burst) are judged together and get one name, or all go to "not sure".
export function splitByPerson(r, family) {
  const per = family.map(() => 0); let unsure = 0;
  if (!family.some(p => p.prints.length)) return null;
  const coughs = r.events.filter(e => e.isCough).sort((a, b) => a.at - b.at);
  for (const g of bursts(coughs)) {
    const w = whoseBurst(g.map(i => fingerprint(r.clean, coughs[i].at, coughs[i].length)), family);
    const k = family.findIndex(p => p.name === w.who);
    if (k >= 0) per[k] += g.length; else unsure += g.length;
  }
  return { per, unsure };
}

// night log per person: {night: {name: n, "Not sure": n}}
export function readWho() { return get(WHO, {}); }
export function addWho(night, split, family) {
  const l = readWho(); l[night] = l[night] || {};
  family.forEach((p, k) => { if (split.per[k]) l[night][p.name] = (l[night][p.name] || 0) + split.per[k]; });
  if (split.unsure) l[night]["Not sure"] = (l[night]["Not sure"] || 0) + split.unsure;
  put(WHO, l); return l;
}
export function clearWho() { put(WHO, {}); }

// "Was it right?" tally, so Crystal can measure the real accuracy on her own mic
export function readCheck() { return get(SCORE, { right: 0, wrong: 0 }); }
export function addCheck(ok) { const s = readCheck(); s[ok ? "right" : "wrong"]++; put(SCORE, s); return s; }
export function clearCheck() { put(SCORE, { right: 0, wrong: 0 }); return { right: 0, wrong: 0 }; }
