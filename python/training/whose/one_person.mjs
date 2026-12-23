// One-person test (23 Dec 2026): teach 3 coughs of one person, then judge bursts of 3 coughs from
// that person and from a stranger, with the same rule as website/lib/whose.js decide().
// Run: node one_person.mjs prints.json   (prints.json = 12-number fingerprints of ESC-50 cough clips)
import fs from "fs";
const P = JSON.parse(fs.readFileSync(process.argv[2] || "prints.json")).filter(p => p.prints.length >= 4);
const D = 12, SP = [8.92, 7.48, 6.46, 4.78, 4.13, 4.48, 4.11, 5.2, 3.31, 3.14, 3.59, 3], NEAR = 1.2, FAR = 1.5;
const avg = l => { const m = new Array(D).fill(0); l.forEach(q => q.forEach((v, i) => m[i] += v / l.length)); return m; };
const dist = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + ((v - b[i]) / SP[i]) ** 2, 0) / D);
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const sh = a => [...a].sort(() => rnd() - .5);
function decide(g, taught) {
  const d = dist(avg(g), avg(taught));
  return d <= NEAR ? "me" : d >= FAR ? "other" : "unsure";
}
const T = 4000;
for (const B of [1, 3]) {
  const own = { me: 0, other: 0, unsure: 0 }, str = { me: 0, other: 0, unsure: 0 }, mix = { me: 0, other: 0, unsure: 0 };
  for (let t = 0; t < T; t++) {
    const [a, b] = sh(P), pa = sh(a.prints), pb = sh(b.prints), taught = pa.slice(0, 3);
    own[decide(pa.slice(3, 3 + B), taught)]++; str[decide(pb.slice(0, B), taught)]++;
    if (B > 1) mix[decide([pa[3], pb[0], pb[1]].filter(Boolean), taught)]++;
  }
  const f = x => `this person ${(100 * x.me / T).toFixed(0)}%, someone else ${(100 * x.other / T).toFixed(0)}%, not sure ${(100 * x.unsure / T).toFixed(0)}%`;
  console.log(`bursts of ${B}: OWN coughs: ${f(own)} | STRANGER: ${f(str)}` + (B > 1 ? ` | 1 own + 2 stranger mixed: ${f(mix)}` : ""));
}
