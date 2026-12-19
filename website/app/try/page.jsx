"use client";
// "Try it" page for judges' own phones (opened from the QR card). Rebuilt 19 Dec 2026 to be easy:
// one screen, a 3-step welcome, ONE mic. Teach it your cough, then it tells whose cough it heard.
import { useEffect, useState } from "react";
import * as brain from "../../lib/brain";
import { record } from "../../lib/mic";
import { fingerprint, whose } from "../../lib/whose";

const TEACH_SECONDS = 6, LISTEN_SECONDS = 10, MAX_PRINTS = 6;
const COLORS = ["#0b6e6e", "#c2410c"];
const NOT = r => r.startsWith("Too short") ? "👏 clap or knock" : r.startsWith("Too long") ? "🗣️ talking" : "🔊 other sound";
const START = () => [{ name: "Judge 1", prints: [] }, { name: "Judge 2", prints: [] }];
const SAMPLE = brain.nightTable(brain.practiceNight(), "PRACTICE (made-up)");

function say(text, on) {
  if (!on || typeof window === "undefined" || !window.speechSynthesis) return;
  try { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = "en-IN"; u.rate = 0.95; window.speechSynthesis.speak(u); } catch {}
}

export default function Try() {
  const [ear, setEar] = useState("loading");
  const [people, setPeople] = useState(START);
  const [job, setJob] = useState(null);           // {kind:"teach", who} or {kind:"listen"}
  const [left, setLeft] = useState(0);
  const [level, setLevel] = useState(0);
  const [note, setNote] = useState("");           // short line after teaching
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [voice, setVoice] = useState(true);
  const [hello, setHello] = useState(true);
  useEffect(() => { brain.loadAiEar().then(e => setEar(e ? "on" : "off")); }, []);

  const taught = people.filter(p => p.prints.length);
  const busy = !!job || ear === "loading";

  async function listen(seconds) {
    try { return await record(seconds, setLevel, setLeft); }
    catch { setError("Please tap ‘Allow’ for the microphone, then try again."); return null; }
  }

  async function teach(i) {
    setError(""); setNote(""); setResult(null); setHello(false); setJob({ kind: "teach", who: i });
    const rec = await listen(TEACH_SECONDS);
    if (rec) {
      const r = await brain.countCoughs(rec.samples, rec.rate);
      const prints = r.events.filter(e => e.isCough).map(e => fingerprint(r.clean, e.at, e.length)).filter(Boolean);
      const name = people[i].name;
      if (!prints.length) { setNote(`I did not hear a cough from ${name}. Hold the phone closer and cough louder.`); say("I did not hear a cough. Please try again.", voice); }
      else {
        setPeople(ps => ps.map((p, k) => k === i ? { ...p, prints: [...p.prints, ...prints].slice(-MAX_PRINTS) } : p));
        setNote(`Learnt ${name}'s cough (${prints.length} ${prints.length === 1 ? "cough" : "coughs"} heard).`);
        say(`Got it. I learnt ${name}'s cough.`, voice);
      }
    }
    setJob(null);
  }

  async function test() {
    setError(""); setNote(""); setResult(null); setHello(false); setJob({ kind: "listen" });
    const rec = await listen(LISTEN_SECONDS);
    if (rec) {
      const r = await brain.countCoughs(rec.samples, rec.rate);
      const per = people.map(() => 0); let unsure = 0;
      for (const e of r.events.filter(e => e.isCough)) {
        if (!taught.length) continue;
        const w = whose(fingerprint(r.clean, e.at, e.length), people);
        const k = people.findIndex(p => p.name === w.who); if (k >= 0) per[k]++; else unsure++;
      }
      const others = r.events.filter(e => !e.isCough).map(e => NOT(e.reason));
      const quiet = Math.max(...r.loud, -120) < -70;
      setResult({ coughs: r.coughs, per, unsure, others, quiet });
      const parts = [`${r.coughs} ${r.coughs === 1 ? "cough" : "coughs"}.`];
      if (taught.length) { people.forEach((p, k) => { if (p.prints.length) parts.push(`${p.name}, ${per[k]}.`); }); if (unsure) parts.push(`Not sure, ${unsure}.`); }
      if (others.length) parts.push(`${others.length} other ${others.length === 1 ? "sound" : "sounds"} not counted.`);
      say(parts.join(" "), voice);
    }
    setJob(null);
  }

  function fresh() { setPeople(START()); setResult(null); setNote(""); setError(""); setHello(true); }
  const rename = (i, v) => setPeople(ps => ps.map((p, k) => k === i ? { ...p, name: v.slice(0, 14) || `Judge ${i + 1}` } : p));
  const max = Math.max(...SAMPLE.map(r => r[1]));

  return (
    <main className="try">
      <header className="top"><div><h1>🫁 Khaansi Ginti</h1><p>Counts coughs. Knows whose cough it is.</p></div>
        <button className="voice" onClick={() => setVoice(v => !v)} aria-pressed={voice}>{voice ? "🔊 Voice on" : "🔇 Voice off"}</button></header>

      {hello && <section className="card hello">
        <h2>👋 Try it in 1 minute</h2>
        <ol>
          <li>Tap <b>Teach Judge 1</b> and cough 3 times.</li>
          <li>Hand the phone to a second judge: <b>Teach Judge 2</b>. <span className="muted">(optional)</span></li>
          <li>Tap <b>Listen</b>. Anyone coughs, claps or talks. It says whose cough it was.</li>
        </ol>
        <button className="ghost" onClick={() => setHello(false)}>Got it</button>
      </section>}

      <section className="card">
        <h2>1 · Teach me your cough</h2>
        <div className="teach">
          {people.map((p, i) => {
            const on = job?.kind === "teach" && job.who === i;
            return (
              <div key={i} className="who" style={{ borderColor: COLORS[i] }}>
                <input value={p.name} onChange={e => rename(i, e.target.value)} aria-label={`Name ${i + 1}`} style={{ color: COLORS[i] }} />
                <div className="dots" aria-label={`${p.prints.length} coughs learnt`}>{Array.from({ length: 3 }, (_, k) => <i key={k} style={{ background: k < p.prints.length ? COLORS[i] : undefined }} />)}</div>
                <button className={`teachbtn ${on ? "rec" : ""}`} style={on ? undefined : { background: COLORS[i] }} onClick={() => teach(i)} disabled={busy}>
                  {on ? `🎤 Cough now… ${left}` : p.prints.length ? "🔁 Teach again" : `🎤 Teach ${p.name}`}</button>
                <small className="muted">{p.prints.length ? `✔ ${p.prints.length} ${p.prints.length === 1 ? "cough" : "coughs"} learnt` : "Not taught yet"}</small>
              </div>);
          })}
        </div>
        {job?.kind === "teach" && <div className="meter"><div style={{ width: `${level * 100}%` }} /></div>}
        {note && <p className="note">{note}</p>}
      </section>

      <section className="card">
        <h2>2 · Cough, clap or talk</h2>
        {job?.kind === "listen" ? <button className="big rec" disabled>👂 Listening… {left}</button>
          : <button className="big" onClick={test} disabled={busy}>{ear === "loading" ? "🧠 Getting ready…" : result ? "🔁 Listen again (10 s)" : "🎤 Listen (10 seconds)"}</button>}
        {job?.kind === "listen" && <div className="meter"><div style={{ width: `${level * 100}%` }} /></div>}
        {!taught.length && !result && <p className="muted">Skip step 1 and it just counts the coughs.</p>}
        {error && <p className="err">{error}</p>}
        {result && <div className="answer">
          <div className="count">{result.coughs} {result.coughs === 1 ? "cough" : "coughs"}</div>
          {taught.length > 0 && result.coughs > 0 && <div className="split">
            {people.map((p, k) => p.prints.length ? <div key={k} style={{ background: COLORS[k] }}><b>{result.per[k]}</b><span>{p.name}</span></div> : null)}
            {result.unsure > 0 && <div className="unsure"><b>{result.unsure}</b><span>Not sure</span></div>}
          </div>}
          {result.unsure > 0 && <p className="muted">“Not sure” means the cough sounded like both people. The app does not guess.</p>}
          {result.others.length > 0 && <p className="nots">{result.others.map((o, i) => <span key={i}>{o}</span>)} <b>not counted</b></p>}
          {result.quiet && <p className="err">The mic heard almost nothing. Hold the phone closer.</p>}
        </div>}
      </section>

      <section className="card">
        <h2>What the family sees in the morning</h2>
        <div className="bars small">{SAMPLE.map(([h, n], i) => <div className="bar" key={h}><em>{n || ""}</em><i style={{ height: `${n / max * 100}%` }} />{i % 3 === 0 && <span>{h}</span>}</div>)}</div>
        <p className="muted">Sample night (made-up numbers): Dadaji coughed {SAMPLE.reduce((a, r) => a + r[1], 0)} times, most around 2 AM.</p>
      </section>

      <p className="promise">The sound stays on this phone and is thrown away after counting. Khaansi Ginti only COUNTS coughs. It never says why. Only a doctor can.</p>
      <p className="center"><button className="ghost" onClick={fresh}>↺ Start fresh</button></p>
      <footer>Made by <b>Crystal Pamecha</b>, Class 8 · Shri Veer Patta Sr Sec School, Amet<br /><a href="/">Open the full app</a></footer>
    </main>
  );
}
