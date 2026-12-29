// mic.js - open one or two microphones into ONE timeline, so both hear the same moment.
// Sound stays in memory only and is thrown away after counting.
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

export async function listMics() {
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter(d => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications")
    .map((d, i) => ({ id: d.deviceId, name: d.label || `Microphone ${i + 1}` }));
}
export async function askMicPermission() {
  const s = await navigator.mediaDevices.getUserMedia({ audio: RAW }); s.getTracks().forEach(t => t.stop());
}

// mode "two": two different mics (ids[0], ids[1]); "split": one wireless receiver, transmitter 1 = left, 2 = right;
// "one": a single mic. onChunk gets an array of Float32Array, one per bed.
export async function openBeds(mode, ids, onChunk) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const streams = [], merger = ctx.createChannelMerger(2);
  const get = id => navigator.mediaDevices.getUserMedia({ audio: { ...RAW, deviceId: id ? { exact: id } : undefined, channelCount: { ideal: mode === "split" ? 2 : 1 } } });
  if (mode === "two") {
    for (let i = 0; i < 2; i++) { const s = await get(ids[i]); streams.push(s); ctx.createMediaStreamSource(s).connect(merger, 0, i); }
  } else if (mode === "split") {
    const s = await get(ids[0]); streams.push(s);
    const split = ctx.createChannelSplitter(2); ctx.createMediaStreamSource(s).connect(split);
    split.connect(merger, 0, 0); split.connect(merger, 1, 1);
  } else {
    const s = await get(ids[0]); streams.push(s); ctx.createMediaStreamSource(s).connect(merger, 0, 0);
  }
  const beds = mode === "one" ? 1 : 2;
  const node = ctx.createScriptProcessor(4096, 2, 2);
  node.onaudioprocess = e => {
    const out = []; for (let i = 0; i < beds; i++) out.push(new Float32Array(e.inputBuffer.getChannelData(i)));
    onChunk(out);
  };
  const mute = ctx.createGain(); mute.gain.value = 0;          // keep the node running, but play nothing
  merger.connect(node); node.connect(mute); mute.connect(ctx.destination);
  if (ctx.state === "suspended") await ctx.resume();
  const tracks = streams.flatMap(s => s.getAudioTracks());
  return { rate: ctx.sampleRate, beds, label: tracks[0]?.label, channels: tracks.map(t => t.getSettings?.().channelCount || 1),
    stop: () => { node.disconnect(); merger.disconnect(); streams.forEach(s => s.getTracks().forEach(t => t.stop())); ctx.close(); } };
}

// one mic for the phone "Try it" page
export async function openOne(onChunk) {
  const m = await openBeds("one", [null], c => onChunk(c[0]));
  return m;
}
export function join(chunks) {
  const n = chunks.reduce((a, c) => a + c.length, 0), out = new Float32Array(n);
  let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
}

// Record a few seconds from one mic. onLevel(0..1) for the meter, onLeft(seconds left) for the countdown.
export async function record(seconds, onLevel, onLeft) {
  const chunks = [];
  const m = await openOne(c => { chunks.push(c); let p = 0; for (const v of c) p += v * v; onLevel?.(Math.min(1, Math.sqrt(p / c.length) * 8)); });
  for (let s = seconds; s > 0; s--) { onLeft?.(s); await new Promise(r => setTimeout(r, 1000)); }
  onLeft?.(0); m.stop(); onLevel?.(0);
  return { samples: join(chunks), rate: m.rate };
}
