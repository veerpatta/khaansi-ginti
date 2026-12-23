"use client";
// Big screen mode for the Grand Finale: ONE microphone, live counters (rebuilt 23 Dec 2026).
// The person is taught at home in the app, on the same mic, so nothing is taught on stage.
// Every cough burst gets one of three answers: this person, someone else, or Not sure.
import { useEffect, useRef, useState } from "react";
import * as brain from "../../lib/brain";
import { openOne } from "../../lib/mic";
import * as stageBrain from "../../lib/stage";
import { decide, BURST_GAP, BURST_MAX } from "../../lib/whose";
import { readOwner } from "../../lib/family";
import { EarStatus } from "../ear";
const { listenWindow, WINDOW_SECONDS, STEP_SECONDS } = stageBrain;

const NICE = r => r.startsWith("Too short") ? "👏 clap or knock" : r.startsWith("Too long") ? "🗣️ talking" : "🔊 a sound, not a cough";
const ZERO = { me: 0, other: 0, unsure: 0 };
const ROUND_MAX = 40;   // seconds of one round sent to Gemini (the newest 40 s)

export default function Stage() {
  const [owner, setOwner] = useState({ name: "", prints: [] });
  const [counts, setCounts] = useState(ZERO);
  const [flash, setFlash] = useState({});
  const [level, setLevel] = useState(0);
  const [ticker, setTicker] = useState([]);
  const [on, setOn] = useState(false);
  const [ear, setEar] = useState("loading");
  const [error, setError] = useState("");
  const [, tick] = useState(0);
  const [gem, setGem] = useState(true);      // online AI second count after each round (same switch as the app)
  const [check, setCheck] = useState(null);  // {ours, gemini, final, state: "asking"|"done"|"none", why}
  const live = useRef(null), buf = useRef({ chunks: [], got: 0, used: 0 }), counted = useRef([]), busy = useRef(false);
  const ownerRef = useRef(owner), burst = useRef(null), round = useRef({ chunks: [], n: 0, rate: 48000 }), countsRef = useRef(ZERO);
  ownerRef.current = owner; countsRef.current = counts;

  useEffect(() => {
    setOwner(readOwner());
    window.kgAlive = true; sessionStorage.kg_tries = 0;       // the page works: see GUARD in layout.jsx
    brain.loadAiEar().then(e => setEar(e ? "on" : "off")); window.__kgStage = stageBrain;
    try { navigator.serviceWorker?.register("/sw.js"); } catch {}
    try { setGem(localStorage.getItem("kg_gem2") !== "off"); } catch {}
    const t = setInterval(() => tick(x => x + 1), 500); return () => clearInterval(t);
  }, []);

  async function start() {
    setError(""); setCheck(null); buf.current = { chunks: [], got: 0, used: 0, rate: 48000 }; counted.current = []; round.current = { chunks: [], n: 0, rate: 48000 };
    try {
      const m = await openOne(chunk => {
        const b = buf.current; b.chunks.push(chunk); b.got += chunk.length;
        const rd = round.current; rd.chunks.push(chunk); rd.n += chunk.length;          // the whole round, newest 40 s
        while (rd.chunks.length > 1 && rd.n - rd.chunks[0].length >= rd.rate * ROUND_MAX) { rd.n -= rd.chunks[0].length; rd.chunks.shift(); }
        let p = 0; for (const v of chunk) p += v * v; setLevel(Math.min(1, Math.sqrt(p / chunk.length) * 8));
        if (!busy.current && b.got - b.used >= m.rate * STEP_SECONDS) think(m.rate);
      });
      buf.current.rate = m.rate; round.current.rate = m.rate; live.current = m; setOn(true); return true;
    } catch (e) { setError("Could not open the microphone. Check it is plugged in and allowed (🔒 next to the address). " + (e?.name || "")); return false; }
  }

  async function think(rate, isLast = false) {
    busy.current = true;
    const b = buf.current, fresh = (b.got - b.used) / rate;
    const keep = Math.floor(rate * Math.min(10, Math.max(WINDOW_SECONDS, fresh + 1.5)));   // slow laptop? look further back
    const n = b.chunks.reduce((a, c) => a + c.length, 0), all = new Float32Array(n); let o = 0; for (const c of b.chunks) { all.set(c, o); o += c.length; }
    const from = Math.max(0, n - keep), win = all.slice(from), startSec = (b.got - (n - from)) / rate;
    let have = n; while (b.chunks.length && have - b.chunks[0].length >= rate * 10) { have -= b.chunks[0].length; b.chunks.shift(); }   // forget old sound
    b.used = b.got;
    try {
      const r = await listenWindow(win, rate, startSec, counted.current, isLast);
      for (const c of r.coughs) {
        // A burst (coughs less than 1.2 s apart) is judged together: take its coughs back, decide again.
        let g = burst.current;
        if (!g || g.prints.length >= BURST_MAX || c.t - g.end > BURST_GAP) g = burst.current = { prints: [], end: 0, say: null };
        if (g.say) give(g.say, -g.prints.length);
        g.prints.push(c.print); g.end = c.end;
        g.say = decide(g.prints, ownerRef.current.prints).say; give(g.say, g.prints.length);
        setFlash(f => ({ ...f, [g.say]: Date.now() }));
      }
      if (r.others.length) setTicker(tk => [...r.others.map(o => NICE(o.reason)), ...tk].slice(0, 4));
    } finally { busy.current = false; }
  }

  async function stop() {
    const m = live.current; live.current = null; m?.stop(); setOn(false); setLevel(0);
    // Second count by Gemini (online AI) on the whole round. Our own count stays if it cannot answer.
    while (busy.current) await new Promise(r => setTimeout(r, 50));                 // let the last window finish
    if (buf.current.got) await think(buf.current.rate, true);                       // then look at the newest seconds too: a cough just before Stop counts
    await new Promise(r => setTimeout(r, 100));                                     // let the screen take the new numbers
    const c = countsRef.current, ours = c.me + c.other + c.unsure, rd = round.current;
    if (!gem || !rd.n) { setCheck(null); return; }
    if (!navigator.onLine) { setCheck({ ours, state: "none", why: "no internet" }); return; }
    setCheck({ ours, state: "asking" });
    const all = new Float32Array(rd.n); let o = 0; for (const ch of rd.chunks) { all.set(ch, o); o += ch.length; }
    const g = await fetch("/api/listen", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wav: brain.toWavBase64(all, rd.rate) }), signal: AbortSignal.timeout(20000) })
      .then(x => x.json()).then(j => j.coughs).catch(() => null);
    const now = countsRef.current, ours2 = now.me + now.other + now.unsure;
    if (g == null) { setCheck({ ours: ours2, state: "none", why: "Gemini did not answer" }); return; }
    setCheck({ ours: ours2, gemini: g, final: Math.abs(g - ours2) >= 2 ? g : ours2, state: "done", secs: Math.round(rd.n / rd.rate) });
  }
  function give(k, n) { setCounts(x => ({ ...x, [k]: x[k] + n })); }
  function reset() { setCounts(ZERO); setTicker([]); burst.current = null; setCheck(null); }
  const taught = owner.prints.length > 0, notReady = ear === "loading" || ear === "off" || !taught;
  useEffect(() => {
    const k = e => { if (e.target.tagName === "INPUT") return;
      if (e.key === "r") reset();
      if (notReady && !on) return;                     // AI ear not ready or nobody taught: keys wait too
      if (e.code === "Space") { e.preventDefault(); on ? stop() : start(); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });
  function retryEar() { setEar("loading"); brain.setRulesOnly(false); brain.loadAiEar().then(e => setEar(e ? "on" : "off")); }
  function rulesOnly() { brain.setRulesOnly(true); setEar("rules"); }

  const now = Date.now(), name = owner.name || "this person";
  const box = (k, title, unit, color) => (
    <div className={`bed ${k === "unsure" ? "unsurebed" : ""} ${now - (flash[k] || 0) < 1200 ? "hit" : ""}`} style={{ borderColor: now - (flash[k] || 0) < 1200 ? color : undefined }}>
      <div className="bedname" style={{ color }}>{title}</div>
      <div className="bigcount" style={{ color }}>{counts[k]}</div>
      <div className="unit">{unit}</div>
    </div>);
  return (
    <main className="stage">
      <header className="top">
        <div><h1>🫁 Khaansi Ginti · Big screen</h1><p>One microphone. Is it {name}'s cough, someone else's, or not sure?</p></div>
        <img src="/vpps-logo.png" alt="Veer Patta school logo" className="logo" />
      </header>
      {!taught && <p className="ear bad">🔴 Nobody is taught in this browser yet. Open <a href="/">the app</a> in this same window, teach {name}'s cough with this mic, then come back.</p>}

      <section className="beds b3">
        {box("me", name, counts.me === 1 ? "cough" : "coughs", "#0b6e6e")}
        {box("other", "Someone else", counts.other === 1 ? "cough" : "coughs", "#c2410c")}
        {box("unsure", "Not sure", "it does not guess", "#6b7785")}
      </section>

      {check && <section className={`gemcheck ${check.state}`}>
        {check.state === "asking" && <>🤖 Our code counted <b>{check.ours}</b>. Asking Gemini AI (online) for a second count… (about 10 s)</>}
        {check.state === "done" && <>Our code: <b>{check.ours}</b> · 🤖 Gemini AI: <b>{check.gemini}</b> · Final count: <b className="final">{check.final}</b>
          <span className="muted"> {check.final === check.ours ? "(close, so our count stays)" : "(far apart, so Gemini decides)"} · {check.secs} s of sound sent, not saved</span></>}
        {check.state === "none" && <>Final count: <b className="final">{check.ours}</b> <span className="muted">· our own count on this laptop ({check.why})</span></>}
      </section>}

      <section className="ticker">
        {ticker.length ? ticker.map((x, i) => <span key={i}>{x} · <b>not counted</b></span>) : <span className="muted">Talk, clap or laugh: it shows here and is NOT counted.</span>}
      </section>

      <section className="card stagebar">
        <div className="meter"><div style={{ width: `${level * 100}%` }} /></div>
        <EarStatus ear={ear} retry={retryEar} rulesOnly={rulesOnly} />
        {!on ? <button className="big" onClick={start} disabled={notReady}>{ear === "loading" ? "🧠 Getting ready…" : "▶️ Start listening (SPACE)"}</button>
          : <button className="big rec" onClick={stop}>⏹ Stop (SPACE)</button>}
        <button className="ghost" onClick={reset}>Counts to 0 (R)</button>
        {error && <p className="err">{error}</p>}
        <p className="muted">Keys: SPACE start/stop · R counts to 0. The taught cough lives only in this browser: teach on this laptop, in this window, with this mic (switch off noise-cancel on a wireless mic). Sound is never saved: only 12 numbers per cough. When you press Stop, the round's sound (up to 40 s) is also sent to Gemini AI online for a second count.</p>
        <label className="muted"><input type="checkbox" style={{ width: "auto", marginRight: 6 }} checked={gem} onChange={e => { setGem(e.target.checked); try { localStorage.setItem("kg_gem2", e.target.checked ? "on" : "off"); } catch {} }} /> 🤖 Gemini second count after each round (untick to keep all sound on this laptop)</label>
        <p><a href="/">📱 The app</a> · <a href="/card">🖨️ Print the judges' QR card</a></p>
      </section>
    </main>
  );
}
