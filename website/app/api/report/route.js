// Optional AI report. We send ONLY numbers to Gemini. Never sound. Never a name.
const BANNED = ["tb", "tuberculosis", "silicosis", "cancer", "asthma", "covid", "pneumonia",
  "टीबी", "तपेदिक", "क्षय", "सिलिकोसिस", "कैंसर", "दमा", "निमोनिया", "कोविड", "दवा", "दवाई", "काढ़ा", "गोली"];
function safe(text) {
  const low = text.toLowerCase();
  const words = low.replace(/[.,।!?]/g, " ").split(/\s+/);
  return !BANNED.some(b => words.includes(b) || (b.length > 3 && low.includes(b)));
}
const QUESTION = (n) => `You help a family in a village in Rajasthan.
Here are cough COUNTS from one night, from a simple cough-counting app:
${n}
Write 3 short, kind sentences in simple Hindi (Devanagari) for the family.
Rules:
- Only talk about the numbers and the time of night.
- Do NOT name any disease. Do NOT suggest any medicine or home remedy.
- End with: if the cough lasts 2 weeks or more, show this to a doctor.`;

export async function POST(req) {
  const t0 = Date.now();
  const keys = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_FREE].filter(Boolean);
  if (!keys.length) return Response.json({ text: null, note: "AI is not switched on for this site. Showing our own report." });
  const body = await req.json();
  const numbers = JSON.stringify({ total_coughs: body.total, busiest_hour: body.busiestHour,
    coughs_each_hour: body.hours, nights_with_cough: body.nights });
  let last = "";
  for (const key of keys) for (const model of ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-2.5-flash-lite"]) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ parts: [{ text: QUESTION(numbers) }] }],
          generationConfig: { temperature: 0.3 } }),
        signal: AbortSignal.timeout(20000),
      });
      const j = await r.json();
      const text = j?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) { last = `${model}: ${r.status} ${j?.error?.status || ""}`; console.error("gemini", last, j?.error?.message); continue; }
      if (!safe(text)) return Response.json({ text: null, note: "The AI used a word we do not allow (a disease or medicine). We threw it away.", ms: Date.now() - t0 });
      return Response.json({ text, note: "Written by AI from the numbers only. AI can be wrong, please check.", ms: Date.now() - t0 });
    } catch (e) { last = `${model}: ${e.name}`; console.error("gemini", last); }
  }
  return Response.json({ text: null, note: "AI did not answer. Showing our own report.", why: last, ms: Date.now() - t0 });
}
