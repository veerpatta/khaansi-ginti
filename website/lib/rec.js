// rec.js - the microphone: collects raw samples. Sound stays in memory only.
export async function openMic(onChunk) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  node.onaudioprocess = (e) => onChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
  src.connect(node); node.connect(ctx.destination);
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return { rate: ctx.sampleRate, label: stream.getAudioTracks()[0]?.label, stop: () => { node.disconnect(); src.disconnect(); stream.getTracks().forEach(t => t.stop()); ctx.close(); },
    live: () => ctx.state !== "closed" && stream.getAudioTracks().some(t => t.readyState === "live"),
    suspended: () => ctx.state === "suspended", resume: () => ctx.resume().catch(() => {}) };
}
export function join(chunks) {
  const n = chunks.reduce((a, c) => a + c.length, 0), out = new Float32Array(n);
  let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
}
