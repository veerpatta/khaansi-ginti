# Khaansi Ginti 🌙 (Cough Counter)

**Listens at night, counts every cough hour by hour, and makes a morning chart a family can show the doctor. It only counts. It never names a disease.**

🌐 **Live app:** https://khaansi-ginti.vercel.app  
🐍 **Python code (my project):** [`python/`](python)  
🧩 **Website code:** [`website/`](website)

LEAD Championship 2026 · Coding Champs (Senior, Python) · Theme: *Healthy India – Digital Health*  
Made by **Crystal Pamecha, Class 8**, Shri Veer Patta Sr. Sec. School, Amet (Rajasthan)

## Two versions, one brain

- **Python version** – my main project, in [`python/`](python). [`app.py`](python/app.py) is the *face* (screens and buttons, made with Streamlit). [`khaansi_brain.py`](python/khaansi_brain.py) is the *brain* (all the thinking, no buttons).
- **Website version** – the same app, so anyone can open it on a phone without installing Python. The website is a small Next.js app. [`website/lib/brain.js`](website/lib/brain.js) is the same brain, rewritten line by line in JavaScript, so it can count coughs inside any phone browser. The AI ear runs in the browser too (MediaPipe).

## Press a button → see the code behind it

| On the app you press / see | Python (my code) | Same thing on the website |
|---|---|---|
| 🎤 **Listen for 10 seconds** (live test) | [`count_coughs()`](python/khaansi_brain.py#L281) | [`countCoughs()`](website/lib/brain.js#L148) |
| Step 1 · Clean away fan / cooler hum | [`clean_sound()`](python/khaansi_brain.py#L83) | [`cleanSound()`](website/lib/brain.js#L53) |
| Step 2-3 · Find each loud burst (khu-khu-khu = 3) | [`find_bursts()`](python/khaansi_brain.py#L124) · [`split_new_blasts()`](python/khaansi_brain.py#L144) | [`findBursts()`](website/lib/brain.js#L106) · [`splitNewBlasts()`](website/lib/brain.js#L96) |
| Step 4 · Rules + AI ear decide: cough or not? | [`judge_burst()`](python/khaansi_brain.py#L234) · [`ai_cough_score()`](python/khaansi_brain.py#L191) | [`loadAiEar()`](website/lib/brain.js#L120) · [`aiScore()`](website/lib/brain.js#L132) |
| (Optional) Gemini second opinion → one final number | [`final_count()`](python/khaansi_brain.py#L521) | [`api/listen`](website/app/api/listen/route.js#L11) |
| ▶️ **Start night watch** – coughs per hour | [`add_coughs()`](python/khaansi_brain.py#L351) · [`night_table()`](python/khaansi_brain.py#L371) | [`addCoughs()`](website/lib/brain.js#L215) · [`nightTable()`](website/lib/brain.js#L221) |
| 📋 **Morning report** for the doctor | [`morning_report()`](python/khaansi_brain.py#L395) | [`morningReport()`](website/lib/brain.js#L231) |
| ✨ **Write it in simple Hindi with AI** | [`ai_report()`](python/khaansi_brain.py#L451) · [`answer_is_safe()`](python/khaansi_brain.py#L443) | [`safe()`](website/app/api/report/route.js#L4) in api/report |

Click any blue name to jump straight to that line of code.

## The heart of the code

The main job of the brain: clean → slice → find bursts → judge each burst. ([see it in the file](python/khaansi_brain.py#L281))

```python
def count_coughs(samples, rate, start_db=START_DB):
    """The main job: clean, slice, find bursts, judge each one."""
    sound = clean_sound(to_16k(np.asarray(samples, dtype=float), rate))
    loudness = slice_sound(sound)
    if len(loudness) == 0:
        return {"coughs": 0, "events": [], "loudness": [], "line": 0, "room": 0, "ai": False}
    room = room_level(loudness)
    timeline = ai_score_timeline(sound)
    events = []
    for start, end in find_bursts(loudness, room, start_db):
        if loudness[start:end + 1].max() < room + PEAK_DB:     # just touched the line
            continue
        is_cough, reason, score = judge_burst(sound, loudness, room, start, end, timeline)
        events.append({
            "at": round(start * SLICE_SECONDS, 2),      # seconds from start
            "length": round((end - start + 1) * SLICE_SECONDS, 2),
            "score": round(score, 2),
            "is_cough": is_cough,
            "reason": reason,
        })
    events += find_quiet_coughs(loudness, room, timeline, events)
    events.sort(key=lambda e: e["at"])
    return {
        "coughs": sum(1 for e in events if e["is_cough"]),
        "events": events,
        "loudness": [round(float(v), 1) for v in loudness],
        "line": round(room + start_db, 1),
        "room": round(room, 1),
        "ai": load_ai_ear() is not None,
    }


# ---------------------------------------------------------------
```

## How AI is used (and where it is not)

1. **Our own rules** (written in [`khaansi_brain.py`](python/khaansi_brain.py)) find loud bursts and throw away claps (too short) and talking (too long).
2. A **small AI ear – Google's YAMNet** (open model, 4 MB) runs **on the laptop / phone itself** and gives each burst a “cough score”. No sound leaves the device at night.
3. **Optional:** for the 10-second live test only, and only when the switch is on, Google Gemini also listens and the app shows one final number. The Hindi report is also written by Gemini, and [`answer_is_safe()`](python/khaansi_brain.py#L443) blocks any answer that names a disease.

## Safe and responsible

- It **only counts** coughs. It never says TB, asthma or any disease – the code blocks those words.
- At night the sound is never saved and never sent anywhere.
- It follows the Government of India advice: cough for 2 weeks or more → free check-up at the government health centre.

## Run the Python version yourself

Needs Python 3.11 or newer. Inside the `python` folder:

```
pip install -r requirements.txt
streamlit run app.py
```

Counting works offline (the 4 MB AI ear file downloads once). Gemini is optional: copy `my_keys.example.env` to `my_keys.env` and add your own key. `python test_brain.py` runs 12 checks.
 On Windows you can also double-click `1_install.bat` and then `2_start.bat`.

_The live site deploys automatically from the `website/` folder of this repo (Vercel)._

## Version 4 (14 Dec 2026): we trained our own small cough brain
Google's YAMNet hears each sound; a small cough brain we trained on ~7,000 open recordings
(COUGHVID, CC BY 4.0, and ESC-50, CC BY-NC 3.0, each also with a noisy copy) turns 20 of its
521 sound scores into one cough score (`python/learned_cough_ear.json`, also used by `website/lib/brain.js`).
On 1,121 clips it had never heard: coughs found 99.6% (same as before); night body sounds
(sneeze, breathing, snoring, laugh, baby cry) wrongly counted 22.5% (was 35%).
Details and the training scripts: `python/training/TRAINING_RESULTS.md`.
