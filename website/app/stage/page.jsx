"use client";
// Stage mode for the Grand Finale: two beds, two mics, live counters on the big screen.
import { useEffect, useRef, useState } from "react";
import * as brain from "../../lib/brain";
import { listMics, askMicPermission, openBeds } from "../../lib/mic";
import * as stageBrain from "../../lib/stage";
const { listenWindow, WINDOW_SECONDS, STEP_SECONDS } = stageBrain;

const NICE = { "Too short (clap or knock)": "👏 clap or knock", "Too long (talking or music)": "🗣️ talking", "AI: not a cough": "🔊 a sound, not a cough",
  "Hum, not hiss (voice)": "🗣️ voice", "Does not start with a blast": "🔊 a sound, not a cough" };

export default function Stage() {
  const [mics, setMics] = useState([]);
  const [mode, setMode] = useState("two");
  const [ids, setIds] = useState(["", ""]);
  const [names, setNames] = useState(["Dadi", "Bhaiya"]);
  const [on, setOn] = useState(false);
  const [counts, setCounts] = useState([0, 0]);
  const [flash, setFlash] = useState([0, 0]);
  const [levels, setLevels] = useState([0, 0]);
  const [ticker, setTicker] = useState([]);
  const [ear, setEar] = useState("loading");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const live = useRef(null), buf = useRef({ chunks: [], got: 0, used: 0 }), counted = useRef([]), busy = useRef(false);

  useEffect(() => {
    brain.loadAiEar().then(e => setEar(e ? "on" : "off")); window.__kgStage = stageBrain;
    try { const s = JSON.parse(localStorage.getItem("kg_stage") || "{}"); if (s.mode) setMode(s.mode); if (s.ids) setIds(s.ids); if (s.names) setNames(s.names); } catch {}
    listMics().then(setMics).catch(() => {});
  }, []);
  useEffect(() => { try { localStorage.setItem("kg_stage", JSON.stringify({ mode, ids, names })); } catch {} }, [mode, ids, names]);

  async function findMics() {
    setError("");
    try { await askMicPermission(); setMics(await listMics()); } catch { setError("Microphone not allowed. Click the 🔒 next to the address and allow the mic."); }
  }

  async function start() {
    setError(""); setCounts([0, 0]); setTicker([]); counted.current = []; buf.current = { chunks: [], got: 0, used: 0 };
    try {
      const m = await openBeds(mode, ids, chunk => {
        const b = buf.current; b.chunks.push(chunk); b.got += chunk[0].length;
        setLevels(chunk.map(c => { let p = 0; for (const v of c) p += v * v; return Math.min(1, Math.sqrt(p / c.length) * 8); }));
        if (!busy.current && b.got - b.used >= m.rate * STEP_SECONDS) think(m.rate);
      });
      live.current = m; setOn(true);
      setInfo(mode === "split" && m.channels[0] < 2 ? "⚠️ This receiver sends only ONE channel. Both transmitters will count for the first bed. Use 'Two separate mics' instead." : "");
    } catch (e) { setError("Could not open the microphone(s). Check they are plugged in and allowed. " + (e?.name || "")); }
  }

  async function think(rate, isLast = false) {
    busy.current = true;
    const b = buf.current, fresh = (b.got - b.used) / rate;
    const keep = Math.floor(rate * Math.min(10, Math.max(WINDOW_SECONDS, fresh + 1.5)));   // slow laptop? look further back
    const beds = b.chunks[0]?.length || 0;
    const parts = []; for (let i = 0; i < beds; i++) parts.push(b.chunks.map(c => c[i]));
    const joined = parts.map(p => { const n = p.reduce((a, c) => a + c.length, 0), o = new Float32Array(n); let k = 0; for (const c of p) { o.set(c, k); k += c.length; } return o; });
    const total = b.got, from = Math.max(0, joined[0].length - keep);
    const windows = joined.map(x => x.slice(from));
    const startSec = (total - (joined[0].length - from)) / rate;
    // forget sound older than the window (only numbers are kept)
    let have = joined[0].length; while (b.chunks.length && have - b.chunks[0][0].length >= rate * 10) { have -= b.chunks[0][0].length; b.chunks.shift(); }
    b.used = total;
    try {
      const r = await listenWindow(windows, rate, startSec, counted.current, isLast);
      if (r.coughs.length) {
        setCounts(c => { const n = [...c]; for (const k of r.coughs) n[k.bed]++; return n; });
        setFlash(f => { const n = [...f]; for (const k of r.coughs) n[k.bed] = Date.now(); return n; });
      }
      if (r.others.length) setTicker(t => {
        const n = [...t]; for (const o of r.others) if (!n.some(x => Math.abs(x.t - o.t) < 0.6)) n.unshift({ t: o.t, text: NICE[o.reason] || o.reason });
        return n.slice(0, 4);
      });
    } finally { busy.current = false; }
  }

  function stop() { const m = live.current; live.current = null; m?.stop(); setOn(false); setLevels([0, 0]); }
  useEffect(() => {
    const k = e => { if (e.code === "Space" && e.target.tagName !== "INPUT" && e.target.tagName !== "SELECT") { e.preventDefault(); on ? stop() : start(); }
      if (e.key === "r" && e.target.tagName !== "INPUT") { setCounts([0, 0]); counted.current = []; setTicker([]); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  const beds = mode === "one" ? 1 : 2, now = Date.now();
  return (
    <main className="stage">
      <header className="top">
        <div><h1>🫁 Khaansi Ginti · Stage</h1><p>One mic per bed. Every cough goes to the bed whose mic heard it louder.</p></div>
        <img src="/vpps-logo.png" alt="Veer Patta school logo" className="logo" />
      </header>

      <section className={`beds b${beds}`}>
        {Array.from({ length: beds }, (_, i) => (
          <div key={i} className={`bed ${now - flash[i] < 1200 ? "hit" : ""}`}>
            <input className="bedname" value={names[i]} onChange={e => { const n = [...names]; n[i] = e.target.value; setNames(n); }} aria-label={`Bed ${i + 1} name`} />
            <div className="bigcount">{counts[i]}</div>
            <div className="unit">{counts[i] === 1 ? "cough" : "coughs"}</div>
            <div className="meter"><div style={{ width: `${(levels[i] || 0) * 100}%` }} /></div>
            <small className="muted">{i === 0 ? "🎙️ Mic 1" : "🎙️ Mic 2"}</small>
          </div>))}
      </section>

      <section className="ticker">
        {ticker.length ? ticker.map((x, i) => <span key={i}>{x.text} · <b>not counted</b></span>) : <span className="muted">Talk, clap or laugh: it shows here and is NOT counted.</span>}
      </section>

      <section className="card stagebar">
        {!on ? <button className="big" onClick={start} disabled={ear === "loading"}>{ear === "loading" ? "🧠 Loading the AI ear…" : "▶️ Start listening (SPACE)"}</button>
          : <button className="big rec" onClick={stop}>⏹ Stop (SPACE)</button>}
        <button className="ghost" onClick={() => { setCounts([0, 0]); counted.current = []; setTicker([]); }}>Reset to 0 (R)</button>
        {error && <p className="err">{error}</p>}
        {info && <p className="err">{info}</p>}
        {ear === "off" && <p className="err">AI ear could not load (no internet?). Using the simple rules only.</p>}
        <details open={!on && !mics.length}>
          <summary>⚙️ Set up the microphones</summary>
          <p><label><input type="radio" checked={mode === "two"} onChange={() => setMode("two")} /> Two separate mics (wireless on the judges' table + wired near me)</label><br />
            <label><input type="radio" checked={mode === "split"} onChange={() => setMode("split")} /> One wireless receiver with 2 transmitters (left / right split)</label><br />
            <label><input type="radio" checked={mode === "one"} onChange={() => setMode("one")} /> Only one mic</label></p>
          {!mics.length && <button onClick={findMics}>🎤 Find my microphones</button>}
          {mics.length > 0 && Array.from({ length: mode === "two" ? 2 : 1 }, (_, i) => (
            <p key={i}>{mode === "two" ? `Mic ${i + 1} (${names[i]}): ` : "Mic: "}
              <select value={ids[i]} onChange={e => { const n = [...ids]; n[i] = e.target.value; setIds(n); }}>
                <option value="">Laptop default</option>{mics.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></p>))}
          <p className="muted">Tip: switch OFF noise-cancel on the wireless mic. Test: cough into Mic 1, only {names[0]} should go up.</p>
          <p className="muted">{ear === "on" ? "🧠 AI ear ready (runs in this browser, sound never leaves)" : ear === "loading" ? "🧠 Loading the AI ear…" : "AI ear off"}</p>
          <p><a href="/">← Back to the app</a> · <a href="/card">🖨️ Print the judges' QR card</a></p>
        </details>
      </section>
    </main>
  );
}
