"use client";
// Stage mode for the Grand Finale: ONE microphone, live counters on the big screen (rebuilt 19 Dec 2026).
// Each judge teaches the app their cough (tap their name, cough 3 times). Then every cough goes to the
// person it sounds most like, or to "Not sure" when two people sound too alike. No guessing.
import { useEffect, useRef, useState } from "react";
import * as brain from "../../lib/brain";
import { openOne } from "../../lib/mic";
import * as stageBrain from "../../lib/stage";
import { whoseBurst, BURST_GAP, BURST_MAX } from "../../lib/whose";
import { EarStatus } from "../ear";
const { listenWindow, WINDOW_SECONDS, STEP_SECONDS } = stageBrain;

const TEACH_SECONDS = 6;
const COLORS = ["#0b6e6e", "#c2410c", "#6d28d9"];
const NICE = r => r.startsWith("Too short") ? "👏 clap or knock" : r.startsWith("Too long") ? "🗣️ talking" : "🔊 a sound, not a cough";
const START = ["Judge 1", "Judge 2"];

export default function Stage() {
  const [people, setPeople] = useState(START.map(name => ({ name, prints: [] })));
  const [counts, setCounts] = useState([0, 0, 0]);
  const [unsure, setUnsure] = useState(0);
  const [flash, setFlash] = useState({});
  const [level, setLevel] = useState(0);
  const [ticker, setTicker] = useState([]);
  const [on, setOn] = useState(false);
  const [teaching, setTeaching] = useState(null);     // {who, until}
  const [ear, setEar] = useState("loading");
  const [error, setError] = useState("");
  const [, tick] = useState(0);
  const live = useRef(null), buf = useRef({ chunks: [], got: 0, used: 0 }), counted = useRef([]), busy = useRef(false);
  const peopleRef = useRef(people), lessons = useRef([]), burst = useRef(null);   // lessons: [{who, from, to}] in seconds since listening began
  peopleRef.current = people;

  useEffect(() => {
    brain.loadAiEar().then(e => setEar(e ? "on" : "off")); window.__kgStage = stageBrain;
    try { navigator.serviceWorker?.register("/sw.js"); } catch {}
    try { const s = JSON.parse(localStorage.getItem("kg_stage1") || "{}"); if (s.names?.length) setPeople(s.names.map(name => ({ name, prints: [] }))); } catch {}
    const t = setInterval(() => tick(x => x + 1), 500); return () => clearInterval(t);
  }, []);
  useEffect(() => { try { localStorage.setItem("kg_stage1", JSON.stringify({ names: people.map(p => p.name) })); } catch {} }, [people]);
  useEffect(() => { if (teaching && Date.now() > teaching.until) setTeaching(null); });

  async function start() {
    setError(""); buf.current = { chunks: [], got: 0, used: 0, rate: 48000 }; counted.current = []; lessons.current = [];
    try {
      const m = await openOne(chunk => {
        const b = buf.current; b.chunks.push(chunk); b.got += chunk.length;
        let p = 0; for (const v of chunk) p += v * v; setLevel(Math.min(1, Math.sqrt(p / chunk.length) * 8));
        if (!busy.current && b.got - b.used >= m.rate * STEP_SECONDS) think(m.rate);
      });
      buf.current.rate = m.rate; live.current = m; setOn(true); return true;
    } catch (e) { setError("Could not open the microphone. Check it is plugged in and allowed (🔒 next to the address). " + (e?.name || "")); return false; }
  }

  async function think(rate) {
    busy.current = true;
    const b = buf.current, fresh = (b.got - b.used) / rate;
    const keep = Math.floor(rate * Math.min(10, Math.max(WINDOW_SECONDS, fresh + 1.5)));   // slow laptop? look further back
    const n = b.chunks.reduce((a, c) => a + c.length, 0), all = new Float32Array(n); let o = 0; for (const c of b.chunks) { all.set(c, o); o += c.length; }
    const from = Math.max(0, n - keep), win = all.slice(from), startSec = (b.got - (n - from)) / rate;
    let have = n; while (b.chunks.length && have - b.chunks[0].length >= rate * 10) { have -= b.chunks[0].length; b.chunks.shift(); }   // forget old sound
    b.used = b.got;
    try {
      const r = await listenWindow(win, rate, startSec, counted.current);
      for (const c of r.coughs) {
        const t = lessons.current.find(l => c.t >= l.from && c.t <= l.to);
        if (t) {                                          // teaching time: this cough is a lesson, not a count
          if (c.print) setPeople(ps => ps.map((p, k) => k === t.who ? { ...p, prints: [...p.prints, c.print].slice(-6) } : p));
          setFlash(f => ({ ...f, [t.who]: Date.now() })); continue;
        }
        // A burst (coughs less than 1.2 s apart) is judged together: take its coughs back, decide again.
        let g = burst.current;
        if (!g || g.prints.length >= BURST_MAX || c.t - g.end > BURST_GAP) g = burst.current = { prints: [], end: 0, k: null };
        if (g.k !== null) give(g.k, -g.prints.length);
        g.prints.push(c.print); g.end = c.end;
        const w = whoseBurst(g.prints, peopleRef.current), k = peopleRef.current.findIndex(p => p.name === w.who);
        g.k = k >= 0 ? k : "u"; give(g.k, g.prints.length);
        setFlash(f => ({ ...f, [g.k]: Date.now() }));
      }
      if (r.others.length) setTicker(tk => [...r.others.map(o => NICE(o.reason)), ...tk].slice(0, 4));
    } finally { busy.current = false; }
  }

  function stop() { const m = live.current; live.current = null; m?.stop(); setOn(false); setLevel(0); setTeaching(null); }
  async function teach(i) {
    if (!on && !(await start())) return;
    setPeople(ps => ps.map((p, k) => k === i ? { ...p, prints: [] } : p));
    const now = buf.current.got / buf.current.rate;
    lessons.current.push({ who: i, from: now - 0.3, to: now + TEACH_SECONDS });
    setTeaching({ who: i, until: Date.now() + TEACH_SECONDS * 1000 });
  }
  function give(k, n) { if (k === "u") setUnsure(u => u + n); else setCounts(x => { const y = [...x]; y[k] += n; return y; }); }
  function reset() { setCounts([0, 0, 0]); setUnsure(0); setTicker([]); burst.current = null; }
  function fresh() { reset(); setPeople(ps => ps.map(p => ({ ...p, prints: [] }))); }
  useEffect(() => {
    const k = e => { if (e.target.tagName === "INPUT") return;
      if (e.key === "r") reset();
      if (notReady && !on) return;                     // AI ear not ready: keys wait too
      if (e.code === "Space") { e.preventDefault(); on ? stop() : start(); }
      const d = +e.key; if (d >= 1 && d <= people.length) teach(d - 1); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  function retryEar() { setEar("loading"); brain.setRulesOnly(false); brain.loadAiEar().then(e => setEar(e ? "on" : "off")); }
  function rulesOnly() { brain.setRulesOnly(true); setEar("rules"); }
  const notReady = ear === "loading" || ear === "off";
  const now = Date.now(), left = teaching ? Math.max(0, Math.ceil((teaching.until - now) / 1000)) : 0;
  const ready = people.filter(p => p.prints.length).length;
  return (
    <main className="stage">
      <header className="top">
        <div><h1>🫁 Khaansi Ginti · Stage</h1><p>One microphone. It guesses whose cough it is from how it sounds, or says Not sure.</p></div>
        <img src="/vpps-logo.png" alt="Veer Patta school logo" className="logo" />
      </header>

      <section className="steps">
        <span className={ready ? "done" : "now"}>1 · Each judge taps their name and coughs 3 times</span>
        <span className={ready ? "now" : ""}>2 · Cough, clap or talk any time</span>
      </section>

      <section className={`beds b${people.length + 1}`}>
        {people.map((p, i) => {
          const t = teaching?.who === i;
          return (
            <div key={i} className={`bed ${now - (flash[i] || 0) < 1200 ? "hit" : ""} ${t ? "teaching" : ""}`} style={{ borderColor: t || now - (flash[i] || 0) < 1200 ? COLORS[i] : undefined }}>
              <input className="bedname" value={p.name} style={{ color: COLORS[i] }} onChange={e => setPeople(ps => ps.map((q, k) => k === i ? { ...q, name: e.target.value } : q))} aria-label={`Person ${i + 1} name`} />
              <div className="bigcount" style={{ color: COLORS[i] }}>{t ? "🎤" : counts[i]}</div>
              <div className="unit">{t ? `Cough now… ${left}` : counts[i] === 1 ? "cough" : "coughs"}</div>
              <div className="dots">{Array.from({ length: 3 }, (_, k) => <i key={k} style={{ background: k < p.prints.length ? COLORS[i] : undefined }} />)}</div>
              <button onClick={() => teach(i)} disabled={notReady || !!teaching} style={{ background: COLORS[i], color: "#fff" }}>{p.prints.length ? `🔁 Teach again (${i + 1})` : `🎤 Teach ${p.name} (${i + 1})`}</button>
            </div>);
        })}
        <div className={`bed unsurebed ${now - (flash.u || 0) < 1200 ? "hit" : ""}`}>
          <div className="bedname">Not sure</div>
          <div className="bigcount">{unsure}</div>
          <div className="unit">Too alike, or someone not taught: it does not guess</div>
        </div>
      </section>

      <section className="ticker">
        {ticker.length ? ticker.map((x, i) => <span key={i}>{x} · <b>not counted</b></span>) : <span className="muted">Talk, clap or laugh: it shows here and is NOT counted.</span>}
      </section>

      <section className="card stagebar">
        <div className="meter"><div style={{ width: `${level * 100}%` }} /></div>
        <EarStatus ear={ear} retry={retryEar} rulesOnly={rulesOnly} />
        {!on ? <button className="big" onClick={start} disabled={notReady}>{ear === "loading" ? "🧠 Getting ready…" : "▶️ Start listening (SPACE)"}</button>
          : <button className="big rec" onClick={stop}>⏹ Stop (SPACE)</button>}
        <button className="ghost" onClick={reset}>Counts to 0 (R)</button>
        <button className="ghost" onClick={fresh}>Forget all coughs</button>
        {people.length < 3 ? <button className="ghost" onClick={() => setPeople(ps => [...ps, { name: `Judge ${ps.length + 1}`, prints: [] }])}>+ Add a 3rd person</button>
          : <button className="ghost" onClick={() => setPeople(ps => ps.slice(0, 2))}>− Back to 2 people</button>}
        {error && <p className="err">{error}</p>}
        <p className="muted">Keys: SPACE start/stop · 1, 2, 3 teach that person · R counts to 0. Mic: laptop default (switch off noise-cancel on a wireless mic). Sound is never saved: only 12 numbers per cough.</p>
        <p><a href="/">📱 The app</a> · <a href="/card">🖨️ Print the judges' QR card</a></p>
      </section>
    </main>
  );
}
