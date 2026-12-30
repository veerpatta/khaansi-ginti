"use client";
import { useEffect, useRef, useState } from "react";
import * as brain from "../lib/brain";
import * as fam from "../lib/family";
import { EarStatus } from "./ear";
import { Lungs, Spinner, MicName, TwoTap, useMicName, useOnline, useSeconds, micTrouble } from "./ui";
import * as night_ from "../lib/night";
import { average, SPREAD, NEAR, FAR } from "../lib/whose";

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
  return { rate: ctx.sampleRate, label: stream.getAudioTracks()[0]?.label, stop: () => { node.disconnect(); src.disconnect(); stream.getTracks().forEach(t => t.stop()); ctx.close(); },
    live: () => ctx.state !== "closed" && stream.getAudioTracks().some(t => t.readyState === "live"),
    suspended: () => ctx.state === "suspended", resume: () => ctx.resume().catch(() => {}) };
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

// The 12 numbers of this cough next to the taught ones, so anyone can see why the app decided.
function Why({ last, taught, name }) {
  const t = average(taught), say = { me: name, other: "someone else", unsure: "Not sure" }[last.say];
  return <details className="why"><summary>Why "{say}"? See the 12 numbers</summary>
    <div className="bars12">{last.print.map((v, i) => { const h = x => Math.max(4, Math.min(100, 50 + (x / SPREAD[i]) * 18));
      return <div key={i}><i className="t" style={{ height: `${h(t[i])}%` }} /><i className="c" style={{ height: `${h(v)}%` }} /></div>; })}</div>
    <p className="muted"><i className="key t" /> taught {name} · <i className="key c" /> this cough · distance {last.d?.toFixed(2)} (near up to {NEAR}, far from {FAR})</p></details>;
}
// Finale mic test: the person coughs 10 times, other people 20 times. Tap who really coughed after each test.
function MicTest({ m, name, reset }) {
  const a = m.mine, b = m.others, passA = a.all >= 10 && a.me / a.all >= 0.8, passB = b.all >= 20 && b.me / b.all <= 0.2;
  return <section className="card mictest"><h2>Mic test <small className="muted">before the finale</small></h2>
    <p>{name} coughs 10 times, other people 20 times. After each test, tap who really coughed.</p>
    <div className="stats"><div><b>{a.me} of {a.all}</b><span>{name}'s coughs counted as {name} (need 8 of 10)</span>{a.all >= 10 && <em>{passA ? "✔ pass" : "✘ not yet"}</em>}</div>
      <div><b>{b.me} of {b.all}</b><span>others' coughs counted as {name} (at most 4 of 20)</span>{b.all >= 20 && <em>{passB ? "✔ pass" : "✘ not yet"}</em>}</div></div>
    <TwoTap sure="Tap again to clear the mic test" onSure={reset}>Start the mic test again</TwoTap></section>;
}
// After Stop: what the app is doing now, so nobody wonders if it heard them.
function Waiting({ phase, online }) {
  const s = useSeconds(true), asking = phase === "asking";
  return <div className="waiting" role="status">
    <Spinner />
    <h3>{asking ? "Getting the final count…" : "Counting the coughs…"}</h3>
    <ul>
      <li className={asking ? "done" : "now"}>Counting on this device</li>
      {online && <li className={asking ? "now" : ""}>Second count by Gemini AI (online)</li>}
    </ul>
    <div className="slide"><i /></div>
    <p className="muted">{s} s{asking ? " · usually a few seconds. If there is no answer in 9 s, you get our own count." : ""}</p>
  </div>;
}
function Listening({ level }) {
  const s = useSeconds(true);
  return <div className="listening" role="status">
    <div className="live"><span className="reddot" />Listening…</div>
    <div className="clock">{Math.max(0, 15 - s)}<small>s left</small></div>
    <div className="meter tall"><div style={{ width: `${level * 100}%` }} /></div>
    <p className="muted">Cough now. Press Stop when you are done.</p>
  </div>;
}

// Coughs per night for the last 14 nights, with a 💊 on the night medicine started.
function Trend({ log, med, shown }) {
  const nights = Object.keys(log).filter(k => /^\d{4}-/.test(k)).sort().slice(-14);
  if (nights.length < 2) return null;
  const tot = n => Object.values(log[n]).reduce((a, b) => a + b, 0), top = Math.max(1, ...nights.map(tot));
  return <div className="trend"><p className="muted">Coughs per night</p><div className="bars">{nights.map(n =>
    <div key={n} className={`bar ${n === shown ? "now" : ""}`}><i style={{ height: `${(tot(n) / top) * 100}%` }} /><span>{med[n] ? "💊" : n.slice(8)}</span><em>{tot(n)}</em></div>)}</div></div>;
}

export default function Home() {
  const [tab, setTab] = useState("test");
  const [phase, setPhase] = useState("idle");     // idle, starting, listening, counting, asking
  const recording = phase === "listening", working = phase === "counting" || phase === "asking";
  const phaseRef = useRef("idle"), autoStop = useRef(null), resultBox = useRef(null);
  function go(p) { phaseRef.current = p; setPhase(p); }
  const [learning, setLearning] = useState(false);
  const [micName, setMicName] = useMicName();
  const online = useOnline();
  const [aiBusy, setAiBusy] = useState(false);
  const [starting, setStarting] = useState(false);    // night watch is opening the mic
  const [result, setResult] = useState(null);
  const [ms, setMs] = useState(null);
  const [level, setLevel] = useState(0);
  const [log, setLog] = useState({});
  const [watching, setWatching] = useState(false);
  const [tonight, setTonight] = useState(0);
  const [night, setNight] = useState("");
  const [ai, setAi] = useState(null);
  const [error, setError] = useState("");
  const mic = useRef(null), chunks = useRef([]), wake = useRef(null);
  useEffect(() => { if (working) resultBox.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [working]);
  useEffect(() => { if (result) resultBox.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [result]);

  const [ear, setEar] = useState("loading");
  const [gem, setGem] = useState(true);    // online AI: ON (the finale app runs from the website); untick to keep sound on the device
  const [owner, setOwner] = useState({ name: "", prints: [] });   // the ONE person: name + cough fingerprints (numbers only)
  const [teaching, setTeaching] = useState(false);
  const [left, setLeft] = useState(0);
  const [note, setNote] = useState("");
  const [who, setWho] = useState({});
  const [micTest, setMicTest] = useState({ mine: { me: 0, all: 0 }, others: { me: 0, all: 0 } });
  const [marked, setMarked] = useState(false);
  const [med, setMed] = useState({});
  const ownerRef = useRef(owner); ownerRef.current = owner;
  const person = owner.name || "Dadaji";
  function saveOwner(o) { setOwner(o); fam.saveOwner(o); }
  useEffect(() => { setOwner(fam.readOwner()); setWho(fam.readNights()); setMicTest(fam.readMic()); setMed(fam.readMed()); setLog(readLog());
    window.kgAlive = true; sessionStorage.kg_tries = 0;       // the page works: see GUARD in layout.jsx
    brain.loadAiEar().then(e => setEar(e ? "on" : "off")); window.__kg = brain;
    try { navigator.serviceWorker?.register("/sw.js"); } catch {}       // keeps the app + AI ear for offline use
    try { setGem(localStorage.getItem("kg_gem2") !== "off"); } catch {} }, []);
  function retryEar() { setEar("loading"); brain.setRulesOnly(false); brain.loadAiEar().then(e => setEar(e ? "on" : "off")); }
  function rulesOnly() { brain.setRulesOnly(true); setEar("rules"); }
  const notReady = ear === "loading" || ear === "off";

  // Teach: the person coughs 3 times in 6 seconds. We keep only 12 numbers per cough.
  // Teaching again starts fresh, so an old cough on another mic never stays mixed in.
  async function teach() {
    if (mic.current || teaching || phaseRef.current !== "idle") return;
    setError(""); setNote(""); setTeaching(true); chunks.current = [];
    try {
      const m = await openMic(c => { chunks.current.push(c); let p = 0; for (const v of c) p += v * v; setLevel(Math.min(1, Math.sqrt(p / c.length) * 8)); });
      setMicName(m.label);
      for (let s = 6; s > 0; s--) { setLeft(s); await new Promise(r => setTimeout(r, 1000)); }
      m.stop(); setLevel(0); setLearning(true);
      await new Promise(r => setTimeout(r, 60));      // let the screen show "Learning" before the counting starts
      const r = await brain.countCoughs(join(chunks.current), m.rate); chunks.current = [];
      const prints = fam.printsOf(r), name = ownerRef.current.name;
      if (prints.length < 2) setNote(`Heard ${prints.length} cough. Please cough 3 times, a little louder, then teach again.`);
      else { saveOwner({ ...ownerRef.current, prints: prints.slice(-fam.MAX_PRINTS) }); setNote(`Learnt ${name}'s cough (${prints.length} heard). Now press Start listening.`); }
    } catch (e) { setError(micTrouble(e)); }
    setTeaching(false); setLearning(false); setLeft(0);
  }

  async function startTest() {
    if (phaseRef.current !== "idle" || teaching || mic.current) return;
    go("starting"); setError(""); setResult(null); chunks.current = [];
    try {
      mic.current = await openMic(c => {
        chunks.current.push(c);
        let p = 0; for (const v of c) p += v * v; setLevel(Math.min(1, Math.sqrt(p / c.length) * 8));
      });
      setMicName(mic.current.label); go("listening");
      autoStop.current = setTimeout(stopTest, 15000);
    } catch (e) { setError(micTrouble(e)); go("idle"); }
  }
  async function stopTest() {
    const m = mic.current; if (!m || phaseRef.current !== "listening") return;
    clearTimeout(autoStop.current);                    // an old 15 s timer must not cut the next test short
    mic.current = null; m.stop(); setLevel(0); setResult(null); go("counting");
    try {
    await new Promise(r => setTimeout(r, 60));         // let the screen show "Counting" before the counting starts
    const t0 = performance.now();
    const sound = join(chunks.current); chunks.current = [];
    const r = await brain.countCoughs(sound, m.rate);
    setMs(Math.round(performance.now() - t0));
    // One answer: our counter + Gemini together. We show the HIGHER count: on real people both mostly miss coughs (23 Dec test).
    let g = null;
    if (gem && navigator.onLine) go("asking");
    if (gem && navigator.onLine) g = await fetch("/api/listen", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wav: brain.toWavBase64(sound, m.rate) }), signal: AbortSignal.timeout(9000) })
      .then(x => x.json()).then(j => j.coughs).catch(() => null);
    r.final = g != null ? Math.max(g, r.coughs) : r.coughs;
    r.checked = g != null; r.tried = gem;
    r.split = fam.splitOne(r, ownerRef.current);
    setMarked(false); setResult(r);
    } catch { setError("The app could not count that sound. Please try again."); }
    go("idle");
  }
  useEffect(() => {
    const k = e => { if (e.code === "Space" && tab === "test" && e.target.tagName !== "INPUT" && (recording || !notReady)) { e.preventDefault(); if (e.repeat || watching) return; recording ? stopTest() : startTest(); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  // --- Night watch (23 Dec repair): it must last until morning. ---
  // Every 5 s we check the mic is still sending sound. If it stopped (screen off, phone locked,
  // another app took the mic), we try to start it again once. Every gap is saved and shown in the
  // report, so the chart never pretends we listened when we did not.
  const nightRef = useRef(null);
  const [nightNote, setNightNote] = useState(""), [stoppedAt, setStoppedAt] = useState(null), [lastOk, setLastOk] = useState(null);
  const [gaps, setGaps] = useState({});
  async function keepAwake() { try { if (!wake.current || wake.current.released) wake.current = await navigator.wakeLock?.request("screen"); } catch {} }
  async function openNightMic() {
    const n = nightRef.current;
    const m = await openMic(c => {
      n.lastAt = Date.now(); chunks.current.push(c); n.got += c.length;
      let p = 0; for (const v of c) p += v * v; setLevel(Math.min(1, Math.sqrt(p / c.length) * 8));
      if (n.got >= m.rate * 10) {                    // every 10 seconds: count, then forget the sound
        const sound = join(chunks.current); chunks.current = []; n.got = 0;
        brain.countCoughs(sound, m.rate).then(r => {
          const l = brain.addCoughs(readLog(), new Date(), r.coughs); saveLog(l); setLog({ ...l });
          const sp = fam.splitOne(r, ownerRef.current); if (sp) setWho({ ...fam.addNight(brain.nightOf(new Date()), sp) });
          setTonight(t => t + r.coughs);
        });
      }
    });
    mic.current = m; setMicName(m.label); return m;
  }
  async function startNight() {
    if (nightRef.current || mic.current || teaching || phaseRef.current !== "idle") return;
    setStarting(true); setError(""); setTonight(0); setStoppedAt(null); setNightNote(""); chunks.current = [];
    nightRef.current = { got: 0, lastAt: Date.now(), since: Date.now() }; setGaps({ ...night_.closeStops() });
    await keepAwake();
    try {
      await openNightMic(); setWatching(true); setLastOk(Date.now()); night_.alive(nightRef.current.since);
      nightRef.current.timer = setInterval(checkNight, 5000);
    } catch (e) { setError(micTrouble(e)); nightRef.current = null; }
    setStarting(false);
  }
  async function checkNight() {
    const n = nightRef.current; if (!n || n.busy) return; n.busy = true;
    try {
      const m = mic.current; if (m?.suspended()) await m.resume();
      const now = Date.now(), quiet = now - n.lastAt;
      if (quiet > night_.GAP_MS) { setGaps({ ...night_.addGap(n.lastAt, now) }); setNightNote(`Not listening from ${night_.hhmm(n.lastAt)} to ${night_.hhmm(now)} (screen off or phone locked?)`); }
      if (quiet <= night_.GAP_MS && m?.live()) { setLastOk(now); night_.alive(n.since); return; }
      try { m?.stop(); } catch {}                    // the mic stopped: try once to start it again
      chunks.current = []; n.got = 0; n.lastAt = Date.now();
      try { await openNightMic(); await keepAwake(); setLastOk(Date.now()); night_.alive(n.since); }
      catch { clearInterval(n.timer); setStoppedAt(n.lastAt); setGaps({ ...night_.addStop(n.lastAt) }); setWatching(false); night_.ended(); nightRef.current = null; mic.current = null; }
    } finally { if (nightRef.current) nightRef.current.busy = false; }
  }
  function stopNight() { const n = nightRef.current; if (n) clearInterval(n.timer); nightRef.current = null; mic.current?.stop(); mic.current = null; setLevel(0); chunks.current = []; setWatching(false); wake.current?.release?.(); night_.ended(); }
  useEffect(() => {                                   // screen back on: ask again to keep it awake, check at once
    const v = () => { if (document.visibilityState === "visible" && nightRef.current) { keepAwake(); checkNight(); } };
    document.addEventListener("visibilitychange", v);
    setGaps(night_.readGaps());
    const lost = night_.lostLastTime(); if (lost) setNightNote(`The last night watch stopped by itself at ${night_.hhmm(lost)} (page closed or phone off). Coughs after that were not counted.`);
    return () => document.removeEventListener("visibilitychange", v);
  }, []);

  const nights = Object.keys(log).sort().reverse();
  const shown = night && log[night] ? night : nights[0];
  const s = shown ? brain.nightSummary(log, shown) : null;
  const rows = shown ? brain.nightTable(log, shown) : [];
  const top = Math.max(1, ...rows.map(r => r[1]));

  const aiRun = useRef(0);
  function dropAi() { aiRun.current++; setAi(null); setAiBusy(false); }
  async function askAi() {
    if (aiBusy) return;
    const id = ++aiRun.current; setAiBusy(true); setAi(null);

    const t0 = performance.now();
    const r = await fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ total: s.total, busiestHour: s.busiestHour, hours: Object.fromEntries(rows), nights: brain.nightsInRow(log) }), signal: AbortSignal.timeout(25000) })
      .then(x => x.json()).catch(() => ({ text: null, note: "No internet. Showing our own report." }));
    if (id !== aiRun.current) return;                  // another night was chosen, or the nights were deleted
    setAi({ ...r, total: Math.round(performance.now() - t0) }); setAiBusy(false);
  }

  return (
    <main>
      <header className="top">
        <div><h1><Lungs />Khaansi Ginti</h1><p>Raat bhar khaansi ki ginti · Night cough counter</p></div>
        <img src="/vpps-logo.png" alt="Veer Patta school logo" className="logo" />
      </header>
      <p className="promise">This app only COUNTS coughs. It never says why. Only a doctor can.</p>
      <nav className="tabs">
        {[["test", "🎤 Test"], ["night", "🌙 Night watch"], ["report", "📊 Report"], ["how", "ℹ️ How"]].map(([k, v]) =>
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{v}</button>)}
      </nav>
      {error && <p className="err" role="alert">{error}</p>}
      {!online && <p className="offline" role="status">📡 No internet. Coughs are still counted on this device.</p>}

      {tab === "test" && <section className="card family">
        <h2>Whose coughs do we count?</h2>
        <div className="who one">
          <input value={owner.name} placeholder="Type a name (e.g. Dadaji)" aria-label="Name of the person" onChange={e => saveOwner({ ...owner, name: e.target.value.slice(0, 20) })} />
          <div className="dots">{Array.from({ length: 3 }, (_, k) => <i key={k} className={k < owner.prints.length ? "on" : ""} />)}</div>
          <button className={`teachbtn ${teaching ? "rec" : ""}`} onClick={teach} disabled={recording || working || watching || teaching || notReady}>
            {learning ? <><Spinner /> Learning the cough…</> : teaching ? `🎤 Cough 3 times… ${left}` : owner.prints.length ? `🔁 Teach ${owner.name || "again"} again` : `🎤 Teach ${owner.name || "this person"}'s cough`}</button>
        </div>
        {teaching && !learning && <div className="meter tall"><div style={{ width: `${level * 100}%` }} /></div>}
        {note && <p className="note pop" role="status">{note}</p>}
        <p className="note">💾 The taught cough is saved only in this browser. Teach on the same device and mic you will use, in the same window (on a laptop: the same browser window, not a private window).</p>
        <p className="muted">Teach once, on the phone or mic you will use. The app turns each cough into 12 numbers. A new cough gets one of three answers: <b>{owner.name || "this person"}</b>, <b>someone else</b>, or <b>Not sure</b>. When the cough is too close to tell, it says Not sure. It can still mix up two people, so do the mic test below.</p>
      </section>}

      {tab === "test" && <section className="grid">
        <div className="card">
          <h2>Cough 3 times, clap once</h2>
          <p>Press the button (or SPACE), make the sounds within 1 metre of the laptop, press again. The sound is not saved.</p>
          <EarStatus ear={ear} retry={retryEar} rulesOnly={rulesOnly} />
          <button className={`big ${recording ? "rec" : ""}`} onClick={recording ? stopTest : startTest} disabled={!recording && (notReady || phase !== "idle" || teaching || watching)}>
            {recording ? "⏹ Stop and count" : phase === "starting" ? <><Spinner /> Opening the microphone…</> : working ? <><Spinner /> Counting…</> : "🎤 Start listening"}</button>
          {watching && <p className="muted">Night watch is running. Stop it first to do a test.</p>}
          <MicName name={micName} />
          <div className="meter"><div style={{ width: `${level * 100}%` }} /></div>
          <ul className="rules"><li><b>Rule 1:</b> loud part shorter than 0.06 s = clap or knock</li>
            <li><b>Rule 2:</b> longer than 1.2 s = talking</li><li><b>Rule 3:</b> the AI ear (YAMNet) hears the sound and our own trained cough brain gives a cough score. 0.70 or more = cough (0.93 if it hears talking and no cough).</li></ul>
          <label className="muted"><input type="checkbox" style={{ width: "auto", marginRight: 6 }} checked={gem} onChange={e => { setGem(e.target.checked); try { localStorage.setItem("kg_gem2", e.target.checked ? "on" : "off"); } catch {} }} /> 🤖 Also send this test sound to Gemini AI online (Google). Untick to keep the sound on this device. Never at night.</label>
        </div>
        <div className="card resultcard" ref={resultBox} aria-live="polite">
          {recording ? <Listening level={level} /> : working ? <Waiting phase={phase} online={gem && online} />
          : !result ? <div className="empty"><span>🎤</span><p>The result will show here.</p></div> : <div className="reveal">
            <div className="count">{result.final} {result.final === 1 ? "cough" : "coughs"}</div>
            {result.split && result.final > 0 && <div className="split">
              <div className="me"><b>{result.split.me}</b><span>{person}</span></div>
              <div className="other"><b>{result.split.other}</b><span>Someone else</span></div>
              {result.split.unsure > 0 && <div className="unsure"><b>{result.split.unsure}</b><span>Not sure</span></div>}
            </div>}
            {result.split?.last?.print && <Why last={result.split.last} taught={owner.prints} name={person} />}
            {result.split && result.final > 0 && (marked ? <p className="muted">Saved in the mic test below.</p>
              : <p className="checkrow">Who really coughed? <button onClick={() => { setMicTest(fam.addMic("mine", result.split)); setMarked(true); }}>{person}</button>
                <button onClick={() => { setMicTest(fam.addMic("others", result.split)); setMarked(true); }}>Someone else</button></p>)}
            {Math.max(...result.loud) < -70 && <p className="err">The microphone is almost silent. Check the mic is on and not muted.</p>}
            <SoundPicture result={result} />
            <details><summary className="muted">See each sound</summary>
              <ol className="events">{result.events.map((e, i) =>
                <li key={i}>{e.isCough ? "🟠" : "⚪"} at {e.at}s · {e.length}s long · cough score {e.score} → <b>{e.reason}</b></li>)}</ol></details>
            <p className="muted">Counted in {ms} ms.{result.checked ? " The test sound was also sent to Gemini AI (Google) for a second count, and is not saved by this app." : result.tried ? " Gemini AI did not answer (no internet, or its credit or limit ran out), so this is our own count, made on this device." : " No sound was sent anywhere."}</p></div>}
        </div>
      </section>}

      {tab === "test" && <MicTest m={micTest} name={person} reset={() => setMicTest(fam.clearMic())} />}

      {tab === "night" && <section className="card">
        <h2>Night watch for {person}</h2>
        <p>Keep the phone or laptop near the bed, plugged in, screen on. Every 10 seconds it counts, then throws the sound away. Only the number is kept, in this browser.</p>
        <p className="note">📱 For a whole night: phone on charge · this page open · screen on (do not press the power button) · do not open other apps.</p>
        <EarStatus ear={ear} retry={retryEar} rulesOnly={rulesOnly} />
        {!watching ? <button className="big" onClick={startNight} disabled={notReady || starting || phase !== "idle" || teaching}>{starting ? <><Spinner /> Opening the microphone…</> : "▶️ Start night watch"}</button>
          : <button className="big rec" onClick={stopNight}>⏹ Stop</button>}
        <MicName name={micName} />
        {watching && <div className="meter tall"><div style={{ width: `${level * 100}%` }} /></div>}
        {watching && <p className="count pop" key={tonight}>👂 {tonight} coughs since start</p>}
        {watching && <p className="muted">The count goes up every 10 seconds.</p>}
        {watching && lastOk && <p className="ear ok">🟢 Listening since {night_.hhmm(nightRef.current?.since)} · last check {night_.hhmm(lastOk)}</p>}
        {stoppedAt && <p className="ear bad">🔴 Listening stopped at {night_.hhmm(stoppedAt)}. The microphone could not be started again. Tap Start to go on.</p>}
        {nightNote && <p className="ear wait">⚠️ {nightNote}</p>}
      </section>}

      {tab === "report" && <section className="card">
        {!s ? <><p>No nights yet.</p><button onClick={() => { const l = { ...readLog(), ...brain.practiceNight() }; saveLog(l); setLog(l); }}>Load a PRACTICE night (made-up numbers)</button></> : <>
          <select value={shown} onChange={e => { setNight(e.target.value); dropAi(); }}>{nights.map(n => <option key={n}>{n}</option>)}</select>
          <div className="stats"><div><b>{s.total}</b><span>coughs this night</span></div>
            <div><b>{s.busiestHour}</b><span>most coughs around</span></div>
            <div><b>{brain.nightsInRow(log)}</b><span>nights in a row with cough</span></div></div>
          <div className="bars">{rows.map(([h, c]) => <div key={h} className="bar"><i style={{ height: `${(c / top) * 100}%` }} title={`${c}`} /><span>{h.replace(" PM", "p").replace(" AM", "a")}</span><em>{c}</em></div>)}</div>
          {who[shown] && <div className="split">
            <div className="me"><b>{who[shown].me}</b><span>{person}</span></div>
            <div className="other"><b>{who[shown].other}</b><span>Someone else</span></div>
            <div className="unsure"><b>{who[shown].unsure}</b><span>Not sure</span></div></div>}
          <Trend log={log} med={med} shown={shown} />
          <button className="ghost" onClick={() => setMed(fam.toggleMed(shown))}>{med[shown] ? "💊 Remove the medicine mark" : "💊 Medicine started this night"}</button>
          {gaps[shown]?.length > 0 && <p className="ear wait">⚠️ Not listening this night: {gaps[shown].map(([a, b]) => b ? `${night_.hhmm(a)}–${night_.hhmm(b)}` : `from ${night_.hhmm(a)} (stopped)`).join(", ")}. Coughs in these times were not counted.</p>}
          <pre className="report">{brain.morningReport(log, shown, person)}</pre>
          <button onClick={askAi} disabled={aiBusy}>{aiBusy ? <><Spinner /> AI is writing…</> : "✨ Write it in simple Hindi with AI"}</button>
          {ai && <div className="ai pop" role="status">{ai.text && <p>{ai.text}</p>}<small>{ai.note}{ai.total ? ` · ${ai.total} ms` : ""}</small></div>}
          <p className="warn">AI can be wrong, please check. Only numbers go to the AI, never sound or names.</p>
          <TwoTap sure="Tap again to delete all nights" onSure={() => { saveLog({}); setLog({}); fam.clearNights(); setWho({}); night_.clearGaps(); setGaps({}); dropAi(); }}>Delete all saved nights</TwoTap>
        </>}
      </section>}

      {tab === "how" && <section className="card how">
        <h2>How it works</h2>
        <ol><li>First the steady room sound (fan, crowd hum) is removed, like noise-cancelling.</li>
          <li>The sound is cut into 20 ms slices. Each slice gets a loudness number.</li>
          <li>The normal room level is measured. A sound 6 dB louder starts a burst. A new blast inside a burst = a new cough (khu-khu-khu = 3).</li>
          <li>Each burst goes through 3 rules: not too short (clap), not too long (talking), and the AI ear (Google's YAMNet, runs in this browser) hears it, then our own cough brain (trained on single sounds cut from about 1,200 real internet recordings) must give a cough score of 0.70 or more (0.93 if it hears talking and no cough). Each sound is made equally loud first, so a soft cough is heard like a loud one.</li>
          <li>Live test and big screen only, and only while the box is ticked (it is ticked at first; untick it to keep the sound on this device): the short test sound (up to 15 seconds), or the big-screen round (its newest 40 seconds), is sent online and Gemini (Google's AI) also listens to it, and the app combines both into one answer. The app shows the higher of the two counts, because in our tests with real people both counters mostly missed coughs rather than adding extra ones (throat clearing is the exception: our counter often takes it for a cough). At night no sound is ever sent.</li>
          <li>Every hour's count is saved. In the morning you get a chart to show the doctor. The "2 weeks" message needs 14 real nights in a row with cough (the practice night does not count).</li>
          <li><b>Whose cough?</b> One microphone cannot hear where a cough comes from, but it can hear how it sounds. One person teaches the app with 3 coughs, on the same mic. Every cough becomes 12 numbers (MFCC, the maths phones use for voices). Coughs less than 1.2 s apart are one burst and are judged together, like a sentence instead of one word. The app measures how far the burst is from the taught coughs: near = {person}, far = someone else, in between = Not sure. On 17 public cough recordings (bursts of 3): {person}'s own coughs 87% right, 3% wrong, 10% not sure; a stranger was counted as {person} 12% of the time (before: 99%). Public clips are easier than a real room, so use the mic test on the Test tab.</li></ol>
        <p><b>Why?</b> In Rajsamand's marble belt, many workers cough for years and say "bas khaansi hai". A chart of real numbers helps a family decide to go for a free check-up.</p>
        <p><b>Honest limits:</b> a sneeze, deep breathing or a laugh can sometimes be counted. Very soft coughs in a very loud room can be missed. It is not a medical device.</p>
        <p className="muted">Inspired by Wadhwani AI "Cough Against TB" and Google's HeAR research.</p>
      </section>}

      <footer>Made by a school student for the LEAD Coding Championship<br /><small>Online version of the Python project · {SITE} · <a href="/stage">📺 Big screen mode</a></small></footer>
    </main>
  );
}
