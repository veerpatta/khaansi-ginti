"use client";
// "Try it" page for judges' own phones (opened from the QR card). One button, 10 seconds.
import { useEffect, useRef, useState } from "react";
import * as brain from "../../lib/brain";
import { openOne, join } from "../../lib/mic";

const SECONDS = 10;
const ICON = r => r.startsWith("Too short") ? "👏" : r.startsWith("Too long") ? "🗣️" : "🔊";
const WORD = r => r.startsWith("Too short") ? "clap / knock" : r.startsWith("Too long") ? "talking" : "not a cough";

export default function Try() {
  const [ear, setEar] = useState("loading");
  const [left, setLeft] = useState(0);
  const [level, setLevel] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const chunks = useRef([]);
  useEffect(() => { brain.loadAiEar().then(e => setEar(e ? "on" : "off")); }, []);

  async function go() {
    setError(""); setResult(null); chunks.current = [];
    let m;
    try {
      m = await openOne(c => { chunks.current.push(c); let p = 0; for (const v of c) p += v * v; setLevel(Math.min(1, Math.sqrt(p / c.length) * 8)); });
    } catch { setError("Please tap ‘Allow’ for the microphone, then try again."); return; }
    setLeft(SECONDS);
    for (let s = SECONDS - 1; s >= 0; s--) { await new Promise(r => setTimeout(r, 1000)); setLeft(s); }
    m.stop(); setLevel(0); setBusy(true);
    const r = await brain.countCoughs(join(chunks.current), m.rate); chunks.current = [];
    setBusy(false); setResult(r);
  }

  const others = result ? result.events.filter(e => !e.isCough) : [];
  return (
    <main className="try">
      <header className="top"><div><h1>🫁 Khaansi Ginti</h1><p>Try it on your own phone</p></div></header>
      <section className="card">
        <h2>1 · Tap the button</h2>
        <h2>2 · Cough 3 times, clap once, say “hello”</h2>
        {left > 0 ? <button className="big rec" disabled>👂 Listening… {left}</button>
          : <button className="big" onClick={go} disabled={busy || ear === "loading"}>{ear === "loading" ? "🧠 Loading the AI ear…" : busy ? "Counting…" : result ? "🔁 Try again" : "🎤 Start (10 seconds)"}</button>}
        <div className="meter"><div style={{ width: `${level * 100}%` }} /></div>
        {error && <p className="err">{error}</p>}
        {result && <>
          <div className="count">{result.coughs} {result.coughs === 1 ? "cough" : "coughs"}</div>
          {others.length > 0 && <p className="nots">{others.map((e, i) => <span key={i}>{ICON(e.reason)} {WORD(e.reason)}</span>)} <b>not counted</b></p>}
          {Math.max(...result.loud) < -70 && <p className="err">The mic heard almost nothing. Hold the phone closer.</p>}
        </>}
        <p className="muted">The sound stays on your phone and is thrown away after counting. Nothing is sent or saved.</p>
      </section>
      <p className="promise">This app only COUNTS coughs. It never says why. Only a doctor can.</p>
      <footer>Made by <b>Crystal Pamecha</b>, Class 8 · Shri Veer Patta Sr Sec School, Amet<br /><a href="/">Open the full app</a></footer>
    </main>
  );
}
