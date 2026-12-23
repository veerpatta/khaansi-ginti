"use client";
// Shows clearly whether the AI ear is ready. Without it, talking can be counted as a cough,
// so counting waits until it loads, or until the person chooses the simple rules on purpose.
export function EarStatus({ ear, retry, rulesOnly }) {
  if (ear === "on") return <p className="ear ok">🟢 AI ear ready · runs on this device · sound is not sent</p>;
  if (ear === "loading") return <p className="ear wait">⏳ Loading the AI ear… (first time needs internet, about 26 MB)</p>;
  if (ear === "rules") return <p className="ear bad">🟠 Simple rules only: talking may be counted as a cough. <button className="ghost" onClick={retry}>Load AI ear</button></p>;
  return <div className="ear bad">🔴 AI ear did not load. Without it, talking can be counted as a cough.
    <span><button onClick={retry}>Try again</button> <button className="ghost" onClick={rulesOnly}>Use simple rules anyway</button></span></div>;
}

