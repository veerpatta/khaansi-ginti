"use client";
// The cough counter: one screen, one button, one large number (30 Dec 2026).
// The number goes up while the person coughs. After Stop the whole recording is counted once more.
// Teaching a person's cough, the night watch and the report are on the second page, /more.
import { useEffect, useRef, useState } from "react";
import * as brain from "../lib/brain";
import { openMic, join } from "../lib/rec";
import { EarStatus } from "./ear";
import { Lungs, Spinner, useOnline, micTrouble, SoundPicture } from "./ui";

const MAX_SECONDS = 30;    // the recording stops by itself
const EVERY_MS = 600;      // how often the number is counted again while listening

export default function Counter() {
  const [phase, setPhase] = useState("idle");     // idle, starting, listening, counting, done
  const [count, setCount] = useState(0);
  const [result, setResult] = useState(null);
  const [check, setCheck] = useState("");         // Gemini: "", asking, done, none
  const [level, setLevel] = useState(0);
  const [ear, setEar] = useState("loading");
  const [gem, setGem] = useState(true);
  const [error, setError] = useState("");
  const [wide, setWide] = useState(true);
  const online = useOnline();
  const phaseRef = useRef("idle"), run = useRef(0), mic = useRef(null), chunks = useRef([]), timers = useRef([]), busy = useRef(false);
  function go(p) { phaseRef.current = p; setPhase(p); }

  useEffect(() => {
    window.kgAlive = true; sessionStorage.kg_tries = 0;       // the page works: see GUARD in layout.jsx
    brain.loadAiEar().then(e => setEar(e ? "on" : "off")); window.__kg = brain;
    try { navigator.serviceWorker?.register("/sw.js"); } catch {}       // keeps the app + AI ear for offline use
    try { setGem(localStorage.getItem("kg_gem2") !== "off"); } catch {}
    const size = () => setWide(window.innerWidth > 700); size(); window.addEventListener("resize", size);
    return () => { window.removeEventListener("resize", size); clear(); mic.current?.stop(); mic.current = null; };
  }, []);
  function clear() { timers.current.forEach(clearInterval); timers.current = []; }
  function retryEar() { setEar("loading"); brain.setRulesOnly(false); brain.loadAiEar().then(e => setEar(e ? "on" : "off")); }
  function rulesOnly() { brain.setRulesOnly(true); setEar("rules"); }
  const notReady = ear === "loading" || ear === "off";

  async function start() {
    if (phaseRef.current !== "idle" && phaseRef.current !== "done") return;
    const id = ++run.current;                      // a late answer from the last round is now ignored
    go("starting"); setError(""); setResult(null); setCheck(""); setCount(0); chunks.current = [];
    try {
      const m = await openMic(c => {
        chunks.current.push(c);
        let p = 0; for (const v of c) p += v * v; setLevel(Math.min(1, Math.sqrt(p / c.length) * 8));
      });
      mic.current = m; go("listening");
      timers.current = [setInterval(() => liveCount(id, m.rate), EVERY_MS), setTimeout(stop, MAX_SECONDS * 1000)];
    } catch (e) { setError(micTrouble(e)); go("idle"); }
  }

  // The number while listening: the same counting as after Stop, on everything heard so far.
  async function liveCount(id, rate) {
    if (busy.current || phaseRef.current !== "listening" || !chunks.current.length) return;
    busy.current = true;
    try {
      const sound = join(chunks.current), seconds = sound.length / rate;
      if (seconds > 1) {
        const r = await brain.countCoughs(sound, rate);
        const n = r.events.filter(e => e.isCough && e.at + e.length < seconds - 0.1).length;   // a cough still going waits
        if (run.current === id && phaseRef.current === "listening") setCount(n);
      }
    } catch {} finally { busy.current = false; }
  }

  async function stop() {
    const m = mic.current; if (!m || phaseRef.current !== "listening") return;
    const id = run.current; clear(); mic.current = null; m.stop(); setLevel(0); go("counting");
    try {
      await new Promise(r => setTimeout(r, 30));         // let the screen show "Counting"
      while (busy.current) await new Promise(r => setTimeout(r, 30));
      const sound = join(chunks.current); chunks.current = [];
      const r = await brain.countCoughs(sound, m.rate);
      if (run.current !== id) return;
      setCount(r.coughs); setResult(r); go("done");
      // Second check by Gemini (online AI). It can only confirm a sound we were unsure of.
      if (!gem) return;
      if (!navigator.onLine) return setCheck("none");
      setCheck("asking");
      const g = await fetch("/api/listen", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wav: brain.toWavBase64(sound, m.rate) }), signal: AbortSignal.timeout(9000) })
        .then(x => x.json()).then(j => j.coughs).catch(() => null);
      if (run.current !== id) return;                    // a new round has started
      if (g == null) return setCheck("none");
      const events = r.events.map(e => ({ ...e })), coughs = brain.secondOpinion(events, g);
      setCount(coughs); setResult({ ...r, coughs, events }); setCheck("done");
    } catch { setError("The app could not count that sound. Please try again."); go("idle"); }
  }

  const listening = phase === "listening", waiting = phase === "starting" || phase === "counting";
  useEffect(() => {
    const k = e => { if (e.code !== "Space" || e.target.tagName === "INPUT") return;
      e.preventDefault(); if (e.repeat) return;
      if (listening) stop(); else if (!notReady) start(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });
  const silent = result && Math.max(...result.loud) < -70;

  return (
    <main className={`counter ph-${phase}`}>
      <header className="top">
        <div><h1><Lungs />Khaansi Ginti</h1><p>Khaansi ki ginti · Cough counter</p></div>
        <img src="/vpps-logo.png" alt="Veer Patta school logo" className="logo" />
      </header>

      <section className="card hero">
        <div className="total" role="status" aria-live="polite">
          <b className="number pop" key={count}>{count}</b>
          <span className="word">{count === 1 ? "cough" : "coughs"}</span>
        </div>
        <div className="say">
          {phase === "idle" && <span>Press <b>Start counting</b>, then cough.</span>}
          {phase === "starting" && <span><Spinner /> Opening the microphone…</span>}
          {listening && <span><span className="reddot" /><b>Listening… cough now</b></span>}
          {phase === "counting" && <span><Spinner /> Counting…</span>}
          {phase === "done" && <span>Each numbered yellow line is one cough</span>}
        </div>
        {listening && <div className="meter tall"><div style={{ width: `${level * 100}%` }} /></div>}
        {result && <SoundPicture loud={result.loud} line={result.line} marks={result.events} slice={brain.SLICE_SECONDS} W={wide ? 1200 : 640} H={wide ? 180 : 200} />}
        {phase === "done" && <div className="gemline" role="status">
          {check === "asking" && <><Spinner /> Checking with Gemini AI too…</>}
          {check === "done" && "✔ Checked with Gemini AI too"}
          {check === "none" && "Counted on this device (Gemini AI did not answer)"}
          {check === "" && "Counted on this device"}
        </div>}
        <button className={`big ${listening ? "rec" : ""}`} onClick={listening ? stop : start} disabled={!listening && (notReady || waiting)}>
          {listening ? "⏹ Stop" : ear === "loading" ? <><Spinner /> Getting ready…</> : phase === "done" ? "▶️ Count again" : "▶️ Start counting"}</button>
        {ear !== "on" && <EarStatus ear={ear} retry={retryEar} rulesOnly={rulesOnly} />}
        {silent && <p className="err">The microphone is almost silent. Check the mic is on and not muted.</p>}
        {error && <p className="err" role="alert">{error}</p>}
        {!online && <p className="offline" role="status">📡 No internet. Coughs are still counted on this device.</p>}
      </section>

      <footer>
        <p>This app only COUNTS coughs. It never says why. Only a doctor can.</p>
        <label><input type="checkbox" checked={gem} onChange={e => { setGem(e.target.checked); try { localStorage.setItem("kg_gem2", e.target.checked ? "on" : "off"); } catch {} }} /> Also send the sound to Gemini AI online (Google) for a second check. Untick to keep it on this device.</label>
        <p><a href="/more">More: whose cough · night watch · report · how it works</a></p>
        <small>Made by a school student for the LEAD Coding Championship</small>
      </footer>
    </main>
  );
}
