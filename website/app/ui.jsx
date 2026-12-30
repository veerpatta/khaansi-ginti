"use client";
// Small screen pieces used by the app and the big screen: what is happening right now, and which mic.
import { useEffect, useState } from "react";

export function Lungs() {
  return <svg className="lungs" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M15 3h2v10l3 3-1.4 1.4L16 14.8l-2.6 2.6L12 16l3-3z" fill="#fff" />
    <path d="M11.500 8C7 8 3 17 3 24c0 3 1.5 5 4 5 3.500 0 7-2 7-6V11c0-2-1-3-2.500-3zM20.500 8C25 8 29 17 29 24c0 3-1.500 5-4 5-3.500 0-7-2-7-6V11c0-2 1-3 2.500-3z" fill="#f5a623" />
  </svg>;
}

export function Spinner() { return <span className="spin" aria-hidden="true" />; }

// Whole seconds since `on` became true.
export function useSeconds(on) {
  const [s, setS] = useState(0);
  useEffect(() => {
    setS(0); if (!on) return;
    const t0 = Date.now(), t = setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 250);
    return () => clearInterval(t);
  }, [on]);
  return s;
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const now = () => setOnline(navigator.onLine); now();
    window.addEventListener("online", now); window.addEventListener("offline", now);
    return () => { window.removeEventListener("online", now); window.removeEventListener("offline", now); };
  }, []);
  return online;
}

const tidy = label => label.replace(/^(Default|Communications) - /, "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "");

// The name of the microphone in use. The browser tells it only after the mic was allowed once.
export function useMicName() {
  const [name, setName] = useState("");
  useEffect(() => {
    const md = navigator.mediaDevices; if (!md?.enumerateDevices) return;
    const read = async () => {
      try {
        const ins = (await md.enumerateDevices()).filter(d => d.kind === "audioinput");
        const d = ins.find(x => x.deviceId === "default") || ins[0];
        setName(d?.label ? tidy(d.label) : "");
      } catch {}
    };
    read(); md.addEventListener?.("devicechange", read);
    return () => md.removeEventListener?.("devicechange", read);
  }, []);
  return [name, label => label && setName(tidy(label))];
}

export function MicName({ name }) {
  return <p className="micname">🎙️ Microphone: <b>{name || "its name shows after you allow the mic"}</b></p>;
}

// Why the microphone did not open, in words a person can act on.
export function micTrouble(e) {
  const n = e?.name;
  if (n === "NotFoundError" || n === "OverconstrainedError") return "No microphone was found. Plug one in, then try again.";
  if (n === "NotReadableError" || n === "AbortError") return "The microphone is busy. Close other apps that use it (Zoom, Meet, a call), then try again.";
  return "Microphone not allowed. Press the 🔒 next to the web address, allow the microphone, then try again.";
}

// A button that needs a second tap before it deletes something.
export function TwoTap({ children, sure, onSure }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return <button className={armed ? "danger" : "ghost"} onClick={() => { if (!armed) return setArmed(true); setArmed(false); onSure(); }}>{armed ? sure : children}</button>;
}

// The loudness picture: every yellow line is one counted cough, numbered 1, 2, 3 ...
export function SoundPicture({ loud, line, marks, slice, W = 640, H = 200 }) {
  const n = loud.length || 1;
  const min = Math.min(...loud, line - 10), max = Math.max(...loud, line + 10);
  const y = v => H - ((v - min) / (max - min)) * (H - 24) - 4, x = i => (i / n) * W;
  const path = loud.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  let k = 0;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="pic" role="img" aria-label={`Loudness picture with ${marks.filter(m => m.isCough).length} coughs marked in yellow`}>
      {marks.map((m, i) => { const at = x(m.at / slice), w = Math.max(5, x(m.length / slice)); if (m.isCough) k++; return (
        <g key={i}><rect x={at} width={w} y="0" height={H} fill={m.isCough ? "#f5a623" : "#9aa5b1"} opacity={m.isCough ? 0.55 : 0.25} />
          {m.isCough && <text x={at + w / 2} y="17" textAnchor="middle" fontSize="17" fontWeight="700" fill="#7a4a00">{k}</text>}</g>); })}
      <line x1="0" x2={W} y1={y(line)} y2={y(line)} stroke="#d62828" strokeDasharray="6 4" />
      <path d={path} fill="none" stroke="#0b3d6b" strokeWidth="1.6" />
    </svg>
  );
}
