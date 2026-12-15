"use client";
import { useEffect, useRef, useState } from "react";
import * as brain from "../lib/brain";

const SITE = "khaansi-ginti.vercel.app";

function readLog() { try { return JSON.parse(localStorage.getItem("kg_log") || "{}"); } catch { return {}; } }
function saveLog(l) { try { localStorage.setItem("kg_log", JSON.stringify(l)); } catch {} }

// --- microphone helper: collects raw samples. Sound stays in memory only. ---
async function openMic(onChunk) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  node.onaudioprocess = (e) => onChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
  src.connect(node); node.connect(ctx.destination);
  return { rate: ctx.sampleRate, stop: () => { node.disconnect(); src.disconnect(); stream.getTracks().forEach(t => t.stop()); ctx.close(); } };
}
function join(chunks) {
  const n = chunks.reduce((a, c) => a + c.length, 0), out = new Float32Array(n);
  let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
}

function SoundPicture({ result }) {
  const W = 640, H = 200, L = result.loud, n = L.length || 1;
  const min = Math.min(...L, result.line - 10), max = Math.max(...L, result.line + 10);
  const y = v => H - ((v - min) / (max - min)) * (H - 10) - 5, x = i => (i / n) * W;
  const path = L.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="pic" role="img" aria-label="Loudness picture">
      {result.events.map((e, i) => (
        <rect key={i} x={x(e.at / brain.SLICE_SECONDS)} width={Math.max(3, x(e.length / brain.SLICE_SECONDS))}
          y="0" height={H} fill={e.isCough ? "#f5a623" : "#9aa5b1"} opacity="0.4" />))}
      <line x1="0" x2={W} y1={y(result.line)} y2={y(result.line)} stroke="#d62828" strokeDasharray="6 4" />
      <path d={path} fill="none" stroke="#0b3d6b" strokeWidth="1.6" />
    </svg>
  );
}

export default function Home() {
  const [tab, setTab] = useState("test");
  const [recording, setRecording] = useState(false);
  const [result, setResult] = useState(null);
  const [ms, setMs] = useState(null);
  const [level, setLevel] = useState(0);
  const [log, setLog] = useState({});
  const [watching, setWatching] = useState(false);
  const [tonight, setTonight] = useState(0);
  const [person, setPerson] = useState("Dadaji");
  const [night, setNight] = useState("");
  const [ai, setAi] = useState(null);
  const [error, setError] = useState("");
  const mic = useRef(null), chunks = useRef([]), wake = useRef(null);

  const [ear, setEar] = useState("loading");
  const [gem, setGem] = useState(true);          // Gemini check for the live test (user can switch off)
  useEffect(() => { setLog(readLog()); try { setPerson(localStorage.getItem("kg_person") || "Dadaji"); } catch {}
    brain.loadAiEar().then(e => setEar(e ? "on" : "off")); window.__kg = brain;
    try { setGem(localStorage.getItem("kg_gem") !== "off"); } catch {} }, []);

  async function startTest() {
    setError(""); setResult(null); chunks.current = [];
    try {
      mic.current = await openMic(c => {
        chunks.current.push(c);
        let p = 0; for (const v of c) p += v * v; setLevel(Math.min(1, Math.sqrt(p / c.length) * 8));
      });
      setRecording(true);
      setTimeout(() => { if (mic.current) stopTest(); }, 15000);
    } catch { setError("Microphone not allowed. Please allow the mic and try again."); }
  }
  async function stopTest() {
    const m = mic.current; if (!m) return; mic.current = null; m.stop(); setRecording(false); setLevel(0);
    setResult(null); setMs("counting");
    const t0 = performance.now();
    const sound = join(chunks.current); chunks.current = [];
    const r = await brain.countCoughs(sound, m.rate);
    setMs(Math.round(performance.now() - t0));
    // One answer: our counter + Gemini together. If they are far apart (2 or more), Gemini decides.
    let g = null;
    if (gem && navigator.onLine) g = await fetch("/api/listen", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wav: brain.toWavBase64(sound, m.rate) }), signal: AbortSignal.timeout(15000) })
      .then(x => x.json()).then(j => j.coughs).catch(() => null);
    r.final = g != null && Math.abs(g - r.coughs) >= 2 ? g : r.coughs;
    r.checked = g != null;
    setResult(r);
  }
  useEffect(() => {
    const k = e => { if (e.code === "Space" && tab === "test" && e.target.tagName !== "INPUT") { e.preventDefault(); recording ? stopTest() : startTest(); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  async function startNight() {
    setError(""); setTonight(0); chunks.current = [];
    try { wake.current = await navigator.wakeLock?.request("screen"); } catch {}
    try {
      let rate = 48000, got = 0;
      mic.current = await openMic(c => {
        chunks.current.push(c); got += c.length;
        if (got >= rate * 10) {                       // every 10 seconds: count, then forget the sound
          const sound = join(chunks.current); chunks.current = []; got = 0;
          brain.countCoughs(sound, rate).then(r => {
            const l = brain.addCoughs(readLog(), new Date(), r.coughs); saveLog(l); setLog({ ...l });
            setTonight(t => t + r.coughs);
          });
        }
      });
      rate = mic.current.rate; setWatching(true);
    } catch { setError("Microphone not allowed."); }
  }
  function stopNight() { mic.current?.stop(); mic.current = null; chunks.current = []; setWatching(false); wake.current?.release?.(); }

  const nights = Object.keys(log).sort().reverse();
  const shown = night && log[night] ? night : nights[0];
  const s = shown ? brain.nightSummary(log, shown) : null;
  const rows = shown ? brain.nightTable(log, shown) : [];
  const top = Math.max(1, ...rows.map(r => r[1]));

  async function askAi() {
    setAi({ note: "Asking AI…" });
    const t0 = performance.now();
    const r = await fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ total: s.total, busiestHour: s.busiestHour, hours: Object.fromEntries(rows), nights: brain.nightsWithCough(log) }) })
      .then(x => x.json()).catch(() => ({ text: null, note: "No internet. Showing our own report." }));
    setAi({ ...r, total: Math.round(performance.now() - t0) });
  }

  return (
    <main>
      <header className="top">
        <div><h1>🫁 Khaansi Ginti</h1><p>Raat bhar khaansi ki ginti · Night cough counter</p></div>
        <img src="/vpps-logo.png" alt="Veer Patta school logo" className="logo" />
      </header>
      <p className="promise">This app only COUNTS coughs. It never says why. Only a doctor can.</p>
      <nav className="tabs">
        {[["test", "🎤 Test"], ["night", "🌙 Night watch"], ["report", "📊 Report"], ["how", "ℹ️ How"]].map(([k, v]) =>
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{v}</button>)}
      </nav>
      {error && <p className="err">{error}</p>}

      {tab === "test" && <section className="grid">
        <div className="card">
          <h2>Cough 3 times, clap once</h2>
          <p>Press the button (or SPACE), make the sounds within 1 metre of the laptop, press again. The sound is not saved.</p>
          <button className={`big ${recording ? "rec" : ""}`} onClick={recording ? stopTest : startTest}>
            {recording ? "⏹ Stop and count" : "🎤 Start listening"}</button>
          <div className="meter"><div style={{ width: `${level * 100}%` }} /></div>
          <ul className="rules"><li><b>Rule 1:</b> loud part shorter than 0.06 s = clap or knock</li>
            <li><b>Rule 2:</b> longer than 1.2 s = talking</li><li><b>Rule 3:</b> the AI ear (YAMNet) hears the sound and our own trained cough brain gives a cough score. 0.96 or more = cough. It also catches quiet coughs.</li></ul>
          <label className="muted"><input type="checkbox" style={{ width: "auto", marginRight: 6 }} checked={gem} onChange={e => { setGem(e.target.checked); try { localStorage.setItem("kg_gem", e.target.checked ? "on" : "off"); } catch {} }} /> 🤖 Also use Gemini AI for this test (needs internet; only this test sound is sent, never at night).</label>
          <p className="muted">{ear === "on" ? "🧠 AI ear ready (runs in this browser, sound never leaves)" : ear === "loading" ? "🧠 Loading the AI ear…" : "AI ear could not load. Using the simple rules only."}</p>
        </div>
        <div className="card">
          {!result ? <p className="muted">{ms === "counting" ? "Counting…" : "The result will show here."}</p> : <>
            <div className="count">{result.final} {result.final === 1 ? "cough" : "coughs"}</div>
            {Math.max(...result.loud) < -70 && <p className="err">The microphone is almost silent. Check the mic is on and not muted.</p>}
            <SoundPicture result={result} />
            <details><summary className="muted">See each sound</summary>
              <ol className="events">{result.events.map((e, i) =>
                <li key={i}>{e.isCough ? "🟠" : "⚪"} at {e.at}s · {e.length}s long · cough score {e.score} → <b>{e.reason}</b></li>)}</ol></details>
            <p className="muted">Counted in {ms} ms.{result.checked ? " The test sound was also checked by Gemini AI, then not saved." : " No sound was sent anywhere."}</p></>}
        </div>
      </section>}

      {tab === "night" && <section className="card">
        <h2>Night watch for <input value={person} onChange={e => { setPerson(e.target.value); try { localStorage.setItem("kg_person", e.target.value); } catch {} }} /></h2>
        <p>Keep the phone or laptop near the bed, plugged in, screen on. Every 10 seconds it counts, then throws the sound away. Only the number is kept, in this browser.</p>
        {!watching ? <button className="big" onClick={startNight}>▶️ Start night watch</button>
          : <button className="big rec" onClick={stopNight}>⏹ Stop</button>}
        {watching && <p className="count">👂 {tonight} coughs since start</p>}
      </section>}

      {tab === "report" && <section className="card">
        {!s ? <><p>No nights yet.</p><button onClick={() => { const l = { ...readLog(), ...brain.practiceNight() }; saveLog(l); setLog(l); }}>Load a PRACTICE night (made-up numbers)</button></> : <>
          <select value={shown} onChange={e => { setNight(e.target.value); setAi(null); }}>{nights.map(n => <option key={n}>{n}</option>)}</select>
          <div className="stats"><div><b>{s.total}</b><span>coughs this night</span></div>
            <div><b>{s.busiestHour}</b><span>most coughs around</span></div>
            <div><b>{brain.nightsWithCough(log)}</b><span>nights with cough</span></div></div>
          <div className="bars">{rows.map(([h, c]) => <div key={h} className="bar"><i style={{ height: `${(c / top) * 100}%` }} title={`${c}`} /><span>{h.replace(" PM", "p").replace(" AM", "a")}</span><em>{c}</em></div>)}</div>
          <pre className="report">{brain.morningReport(log, shown, person)}</pre>
          <button onClick={askAi}>✨ Write it in simple Hindi with AI</button>
          {ai && <div className="ai">{ai.text && <p>{ai.text}</p>}<small>{ai.note}{ai.total ? ` · ${ai.total} ms` : ""}</small></div>}
          <p className="warn">AI can be wrong, please check. Only numbers go to the AI, never sound or names.</p>
          <button className="ghost" onClick={() => { saveLog({}); setLog({}); }}>Delete all saved nights</button>
        </>}
      </section>}

      {tab === "how" && <section className="card how">
        <h2>How it works</h2>
        <ol><li>First the steady room sound (fan, crowd hum) is removed, like noise-cancelling.</li>
          <li>The sound is cut into 20 ms slices. Each slice gets a loudness number.</li>
          <li>The normal room level is measured. A sound 6 dB louder starts a burst. A new blast inside a burst = a new cough (khu-khu-khu = 3).</li>
          <li>Each burst goes through 3 rules: not too short (clap), not too long (talking), and the AI ear (Google's YAMNet, runs in this browser) hears it, then our own cough brain (trained on 7,000 real recordings from the internet) must give a cough score of 0.96 or more. The AI ear also listens everywhere, so a quiet cough it is sure about is counted too.</li>
          <li>Live test only, if switched on: Gemini (Google's AI) also listens to the test sound, and the app combines both into one answer. If the two counts are far apart (2 or more), Gemini decides, because in our tests it heard better in a loud hall. At night no sound is ever sent.</li>
          <li>Every hour's count is saved. In the morning you get a chart to show the doctor.</li></ol>
        <p><b>Why?</b> In Rajsamand's marble belt, many workers cough for years and say "bas khaansi hai". A chart of real numbers helps a family decide to go for a free check-up.</p>
        <p><b>Honest limits:</b> a sneeze, deep breathing or a laugh can sometimes be counted. Very soft coughs in a very loud room can be missed. It is not a medical device.</p>
        <p className="muted">Inspired by Wadhwani AI "Cough Against TB" and Google's HeAR research.</p>
      </section>}

      <footer>Made by <b>Crystal Pamecha</b>, Class 8 · Shri Veer Patta Senior Secondary School, Amet · <a href="https://vpps.co.in">vpps.co.in</a><br /><small>Online version of the Python project · {SITE} · <a href="/stage">🎙️ Stage mode (2 mics)</a> · <a href="/try">📱 Try on a phone</a></small></footer>
    </main>
  );
}
