// Optional "second opinion": Gemini listens to a SHORT test recording and counts coughs.
// Used only for the live test (not the night watch). Nothing is saved.
// 30 Dec: the small fast model goes first (about 1.5 s against 4-11 s, and closer counts in our test).
const MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest"];
const ASK = `This is a short recording from a laptop microphone, maybe in a noisy hall.
Count every COUGH you hear, including small or quiet coughs.
Each separate cough sound counts as 1 (a "khu-khu-khu" is 3 coughs).
Do NOT count throat clearing, talking, laughing, sneezing, breathing, claps, knocks, music, traffic or crowd noise.
Reply only with JSON: {"coughs": <number>, "times": [<seconds from start of each cough>]}`;

export const maxDuration = 30;
export async function POST(req) {
  const t0 = Date.now();
  // Paid key first, then the free key: if one is refused (no credit, limit reached), the other gets a turn.
  const keys = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_FREE].filter(Boolean);
  if (!keys.length) return Response.json({ coughs: null, why: "no key" });
  const body = await req.json();
  const wav = String(body.wav || "");
  if (!wav || wav.length > 2_000_000) return Response.json({ coughs: null, why: "sound missing or longer than 45 s" });
  const order = MODELS.includes(body.model) ? [body.model, ...MODELS.filter(m => m !== body.model)] : MODELS;
  let why = "";
  for (const key of keys) for (const model of order) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ inlineData: { mimeType: "audio/wav", data: wav } }, { text: ASK }] }],
          generationConfig: { temperature: 0, responseMimeType: "application/json" },
        }),
        signal: AbortSignal.timeout(model.includes("lite") ? 4000 : 6000),
      });
      const j = await r.json();
      const text = j?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
      if (!text) { why = `${model}: ${r.status} ${j?.error?.status || ""}`; continue; }
      const a = JSON.parse(text.replace(/^```json|```$/g, ""));
      const coughs = Math.max(0, Math.min(60, Math.round(Number(a.coughs) || 0)));
      const times = Array.isArray(a.times) ? a.times.map(Number).filter(t => isFinite(t)).slice(0, 60) : [];
      return Response.json({ coughs, times, model, ms: Date.now() - t0 });
    } catch (e) { why = `${model}: ${e.name}`; }
  }
  return Response.json({ coughs: null, why, ms: Date.now() - t0 });
}
