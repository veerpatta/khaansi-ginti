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
import { Lungs, Spinner, SoundPicture, MicName, useMicName, useOnline, useSeconds, micTrouble } from "../ui";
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
  const [phase, setPhase] = useState("idle");  // idle, starting, listening, finishing (the last seconds)
  const on = phase === "listening", phaseRef = useRef("idle"), run = useRef(0);
  function go(p) { phaseRef.current = p; setPhase(p); }
  const [micName, setMicName] = useMicName();
  const online = useOnline();
  const seconds = useSeconds(on);
  const [ear, setEar] = useState("loading");
  const [error, setError] = useState("");
  const [, tick] = useState(0);
  const [gem, setGem] = useState(true);      // online AI second count after each round (same switch as the app)
  const [check, setCheck] = useState(null);  // {ours, gemini, final, state: "asking"|"done"|"none", why}
  const [picture, setPicture] = useState(null);  // the round as a loudness picture with one yellow line per counted cough
  const sounds = useRef([]);                     // every sound of this round: {t, end, isCough, ...}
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
    if (phaseRef.current !== "idle") return false;
    go("starting"); run.current++;                 // a late Gemini answer from the last round is now ignored
    setError(""); setCheck(null); setPicture(null); sounds.current = []; buf.current = { chunks: [], got: 0, used: 0, rate: 48000 }; counted.current = []; round.current = { chunks: [], n: 0, rate: 48000 };
    try {
      const m = await openOne(chunk => {
        const b = buf.current; b.chunks.push(chunk); b.got += chunk.length;
        const rd = round.current; rd.chunks.push(chunk); rd.n += chunk.length;          // the whole round, newest 40 s
        while (rd.chunks.length > 1 && rd.n - rd.chunks[0].length >= rd.rate * ROUND_MAX) { rd.n -= rd.chunks[0].length; rd.chunks.shift(); }
        let p = 0; for (const v of chunk) p += v * v; setLevel(Math.min(1, Math.sqrt(p / chunk.length) * 8));
        if (!busy.current && b.got - b.used >= m.rate * STEP_SECONDS) think(m.rate);
      });
      buf.current.rate = m.rate; round.current.rate = m.rate; live.current = m; setMicName(m.label); go("listening"); return true;
    } catch (e) { setError(micTrouble(e)); go("idle"); return false; }
  }

  async function think(rate, isLast = false) {
    busy.current = true;
    try {
    const b = buf.current, fresh = (b.got - b.used) / rate;
    const keep = Math.floor(rate * Math.min(10, Math.max(WINDOW_SECONDS, fresh + 1.5)));   // slow laptop? look further back
    const n = b.chunks.reduce((a, c) => a + c.length, 0), all = new Float32Array(n); let o = 0; for (const c of b.chunks) { all.set(c, o); o += c.length; }
    const from = Math.max(0, n - keep), win = all.slice(from), startSec = (b.got - (n - from)) / rate;
    let have = n; while (b.chunks.length && have - b.chunks[0].length >= rate * 10) { have -= b.chunks[0].length; b.chunks.shift(); }   // forget old sound
    b.used = b.got;
      const r = await listenWindow(win, rate, startSec, counted.current, isLast);
      sounds.current.push(...r.coughs.map(c => ({ t: c.t, end: c.end, isCough: true })), ...r.others);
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
    const m = live.current; if (!m) return; live.current = null; m.stop(); setLevel(0);
    const id = ++run.current; go("finishing"); setCheck({ state: "finishing" });
    // Second count by Gemini (online AI) on the whole round. Our own count stays if it cannot answer.
    while (busy.current) await new Promise(r => setTimeout(r, 50));                 // let the last window finish
    if (buf.current.got) try { await think(buf.current.rate, true); } catch {}       // the newest seconds too: a cough just before Stop counts. A failure keeps the count so far
    await new Promise(r => setTimeout(r, 100));                                     // let the screen take the new numbers
    const c = countsRef.current, ours = c.me + c.other + c.unsure, rd = round.current;
    // The picture: the whole round, one yellow line for every cough in the boxes above.
    const all = new Float32Array(rd.n); let o = 0; for (const ch of rd.chunks) { all.set(ch, o); o += ch.length; }
    const skipped = (buf.current.got - rd.n) / rd.rate, list = sounds.current;
    const loud = rd.n ? Array.from(brain.sliceSound(brain.cleanSound(brain.to16k(all, rd.rate)))) : [];
    const sorted = [...loud].sort((a, b) => a - b), line = Math.max(sorted[Math.floor(sorted.length / 2)] ?? -90, -90) + brain.START_DB;
    const draw = () => setPicture(loud.length ? { loud, line, marks: list.filter(e => e.t >= skipped).sort((a, b) => a.t - b.t)
      .map(e => ({ at: e.t - skipped, length: e.end - e.t, isCough: e.isCough })) } : null);
    draw();
    go("idle");                                        // a new round may start while Gemini is still listening
    if (run.current !== id) return;
    if (!gem || !rd.n) { setCheck({ ours, state: "none", why: "the Gemini box is unticked" }); return; }
    if (!navigator.onLine) { setCheck({ ours, state: "none", why: "no internet" }); return; }
    setCheck({ ours, state: "asking" });
    const g = await fetch("/api/listen", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wav: brain.toWavBase64(all, rd.rate) }), signal: AbortSignal.timeout(9000) })
      .then(x => x.json()).then(j => j.coughs).catch(() => null);
    if (run.current !== id) return;                    // counts were cleared or a new round started
    const nowC = countsRef.current, ours2 = nowC.me + nowC.other + nowC.unsure;
    if (g == null) { setCheck({ ours: ours2, state: "none", why: "Gemini did not answer" }); return; }
    // Gemini heard more (in this round)? Sounds we were unsure of become coughs and get a yellow line.
    const inRound = list.filter(e => e.t >= skipped), before = inRound.filter(e => e.isCough).length;
    const added = brain.secondOpinion(inRound, g) - before;
    if (added) {
      for (const e of inRound.filter(e => e.isCough && e.print)) give(decide([e.print], ownerRef.current.prints).say, 1);
      draw();
    }
    setCheck({ gemini: g, final: ours2 + added, state: "done", secs: Math.round(rd.n / rd.rate) });
  }
  function give(k, n) { setCounts(x => ({ ...x, [k]: x[k] + n })); }
  function reset() { if (phaseRef.current === "finishing") return; run.current++; setCounts(ZERO); setPicture(null); sounds.current = []; setTicker([]); burst.current = null; setCheck(null); }
  const taught = owner.prints.length > 0, notReady = ear === "loading" || ear === "off" || !taught;
  useEffect(() => {
    const k = e => { if (e.target.tagName === "INPUT") return;
      if (e.key === "r" || e.key === "R") reset();
      if (notReady && !on) return;                     // AI ear not ready or nobody taught: keys wait too
      if (e.code === "Space") { e.preventDefault(); if (!e.repeat) on ? stop() : start(); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });
  function retryEar() { setEar("loading"); brain.setRulesOnly(false); brain.loadAiEar().then(e => setEar(e ? "on" : "off")); }
  function rulesOnly() { brain.setRulesOnly(true); setEar("rules"); }

  const now = Date.now(), name = owner.name || "this person";
  const box = (k, title, unit, color) => (
    <div className={`bed ${k === "unsure" ? "unsurebed" : ""} ${now - (flash[k] || 0) < 1200 ? "hit" : ""}`} style={{ borderColor: now - (flash[k] || 0) < 1200 ? color : undefined }}>
      <div className="bedname" style={{ color }}>{title}</div>
      <div className="bigcount pop" key={counts[k]} style={{ color }}>{counts[k]}</div>
      <div className="unit">{unit}</div>
    </div>);
  return (
    <main className="stage">
      <header className="top">
        <div><h1><Lungs />Khaansi Ginti · Big screen</h1><p>One microphone. Is it {name}'s cough, someone else's, or not sure?</p></div>
        <img src="/vpps-logo.png" alt="Veer Patta school logo" className="logo" />
      </header>
      {!taught && <p className="ear bad">🔴 Nobody is taught in this browser yet. Open <a href="/">the app</a> in this same window, teach {name}'s cough with this mic, then come back.</p>}

      <section className="beds b3">
        {box("me", name, counts.me === 1 ? "cough" : "coughs", "#0b6e6e")}
        {box("other", "Someone else", counts.other === 1 ? "cough" : "coughs", "#c2410c")}
        {box("unsure", "Not sure", "too close to tell", "#6b7785")}
      </section>

      <section className={`gemcheck ${check ? check.state : on ? "live" : "idle"}`} role="status" aria-live="polite">
        {!check && !on && <div className="line">{phase === "starting" ? <><Spinner /> Opening the microphone…</> : <span>Press <b>SPACE</b> to start listening.</span>}</div>}
        {!check && on && <>
          <div className="line"><span className="reddot" /><b>Listening…</b> <span className="clock">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span></div>
          <div className="meter tall"><div style={{ width: `${level * 100}%` }} /></div></>}
        {check?.state === "finishing" && <><div className="line"><Spinner /> Counting the last seconds…</div><div className="slide"><i /></div></>}
        {check?.state === "asking" && <><div className="line"><Spinner /><span>Our code counted <b>{check.ours}</b>. Asking Gemini AI (online) for a second count…</span></div><div className="slide"><i /></div></>}
        {check?.state === "done" && <div className="line reveal">Final count: <b className="final">{check.final}</b>
          <span className="how2">one yellow line for each cough · 🤖 Gemini AI also heard <b>{check.gemini}</b><br /><span className="muted">{check.secs} s of sound sent to Gemini, not saved</span></span></div>}
        {check?.state === "none" && <div className="line reveal">Final count: <b className="final">{check.ours}</b> <span className="how2 muted">our own count on this laptop<br />({check.why})</span></div>}
      </section>

      {picture && !on && <SoundPicture loud={picture.loud} line={picture.line} marks={picture.marks} slice={brain.SLICE_SECONDS} W={1600} H={150} />}

      <section className="ticker">
        {ticker.length ? ticker.map((x, i) => <span key={i}>{x} · <b>not counted</b></span>) : <span className="muted">Talk, clap or laugh: it shows here and is NOT counted.</span>}
      </section>

      <section className="card stagebar">
        <div className="controls">
          {!on ? <button className="big" onClick={start} disabled={notReady || phase !== "idle"}>{ear === "loading" ? <><Spinner /> Getting ready…</> : "▶️ Start listening (SPACE)"}</button>
            : <button className="big rec" onClick={stop}>⏹ Stop (SPACE)</button>}
          <button className="ghost" onClick={reset}>Counts to 0 (R)</button>
          <div className="status"><EarStatus ear={ear} retry={retryEar} rulesOnly={rulesOnly} /><MicName name={micName} /></div>
        </div>
        {!online && <p className="offline">📡 No internet. Coughs are still counted on this laptop.</p>}
        {error && <p className="err" role="alert">{error}</p>}
        <p className="muted">Keys: SPACE start/stop · R counts to 0. The taught cough lives only in this browser: teach on this laptop, in this window, with this mic (switch off noise-cancel on a wireless mic). Sound is never saved: only 12 numbers per cough. When you press Stop, the round's sound (up to 40 s) is also sent to Gemini AI online for a second count.</p>
        <label className="muted"><input type="checkbox" style={{ width: "auto", marginRight: 6 }} checked={gem} onChange={e => { setGem(e.target.checked); try { localStorage.setItem("kg_gem2", e.target.checked ? "on" : "off"); } catch {} }} /> 🤖 Gemini second count after each round (untick to keep all sound on this laptop)</label>
        <p><a href="/">📱 The app</a> · <a href="/card">🖨️ Print the judges' QR card</a></p>
      </section>
    </main>
  );
}
