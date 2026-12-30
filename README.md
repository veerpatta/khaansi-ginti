# Khaansi Ginti 🌙 (Cough Counter)

**Listens at night, counts every cough hour by hour, and makes a morning chart a family can show the doctor. It only counts. It never names a disease.**

🌐 **Live app:** https://khaansi-ginti.vercel.app  
🐍 **Python code (my project):** [`python/`](python)  
🧩 **Website code:** [`website/`](website)

LEAD Championship 2026 · Coding Champs (Senior, Python) · Theme: *Healthy India – Digital Health*  
A school student's project.

## Two versions, one brain

- **Python version** – my main project, in [`python/`](python). [`app.py`](python/app.py) is the *face* (screens and buttons, made with Streamlit). [`khaansi_brain.py`](python/khaansi_brain.py) is the *brain* (all the thinking, no buttons).
- **Website version** – the same app, so anyone can open it on a phone without installing Python. The website is a small Next.js app. [`website/lib/brain.js`](website/lib/brain.js) is the same brain, rewritten line by line in JavaScript, so it can count coughs inside any phone browser. The AI ear runs in the browser too (MediaPipe).

## Press a button → see the code behind it

| On the app you press / see | Python (my code) | Same thing on the website |
|---|---|---|
| 🎤 **Start counting** (the number goes up while you cough) | [`count_coughs()`](python/khaansi_brain.py#L286) | [`countCoughs()`](website/lib/brain.js#L175) |
| Step 1 · Clean away fan / cooler hum | [`clean_sound()`](python/khaansi_brain.py#L93) | [`cleanSound()`](website/lib/brain.js#L61) |
| Step 2-3 · Find each loud burst (khu-khu-khu = 3) | [`find_bursts()`](python/khaansi_brain.py#L134) · [`split_new_blasts()`](python/khaansi_brain.py#L154) | [`findBursts()`](website/lib/brain.js#L114) · [`splitNewBlasts()`](website/lib/brain.js#L104) |
| Step 4 · Rules + AI ear decide: cough or not? | [`judge_burst()`](python/khaansi_brain.py#L262) · [`cough_score()`](python/khaansi_brain.py#L212) | [`loadAiEar()`](website/lib/brain.js#L128) · [`coughScore()`](website/lib/brain.js#L154) |
| (Optional) Gemini second opinion (it can only confirm a sound the code was unsure about) | [`final_count()`](python/khaansi_brain.py#L564) | [`api/listen`](website/app/api/listen/route.js#L12) |
| 🙋 **More → Whose cough?** Teach one person (3 coughs) → this person / someone else / Not sure | [`fingerprint()`](python/khaansi_whose.py#L55) · [`decide()`](python/khaansi_whose.py#L87) · [`split_one()`](python/khaansi_whose.py#L113) | [`fingerprint()`](website/lib/whose.js#L50) · [`decide()`](website/lib/whose.js#L83) · [`splitOne()`](website/lib/family.js#L20) |
| ▶️ **More → Start night watch** – coughs per hour | [`add_coughs()`](python/khaansi_brain.py#L368) · [`night_table()`](python/khaansi_brain.py#L388) | [`addCoughs()`](website/lib/brain.js#L254) · [`nightTable()`](website/lib/brain.js#L260) |
| 📋 **Morning report** for the doctor | [`morning_report()`](python/khaansi_brain.py#L426) | [`morningReport()`](website/lib/brain.js#L284) |
| ✨ **Write it in simple Hindi with AI** | [`ai_report()`](python/khaansi_brain.py#L482) · [`answer_is_safe()`](python/khaansi_brain.py#L474) | [`safe()`](website/app/api/report/route.js#L4) in api/report |

Click any blue name to jump straight to that line of code.

## The heart of the code

The main job of the brain: clean → slice → find bursts → judge each burst. ([see it in the file](python/khaansi_brain.py#L285))

```python
def count_coughs(samples, rate, start_db=START_DB):
    """The main job: clean, slice, find bursts, judge each one."""
    raw = to_16k(np.asarray(samples, dtype=float), rate)
    sound = clean_sound(raw)
    loudness = slice_sound(sound)
    if len(loudness) == 0:
        return {"coughs": 0, "events": [], "loudness": [], "line": 0, "room": 0, "ai": False}
    room = room_level(loudness)
    events = []
    last_end, last_top = -99, 0.0               # where the newest cough ends (slice) and how loud it was
    for start, end in find_bursts(loudness, room, start_db):
        if loudness[start:end + 1].max() < room + PEAK_DB:     # just touched the line
            continue
        is_cough, reason, score, extra = judge_burst(sound, raw, loudness, room, start, end)
        before = next((e for e in reversed(events) if e["is_cough"]), None)
        top = float(loudness[start:end + 1].max())
        if is_cough and before:
            tail = (start - last_end - 1 <= TAIL_GAP and end - start + 1 <= TAIL_LENGTH
                    and last_top - top >= TAIL_DB)
            if tail or start * SLICE_SECONDS - before["at"] < SAME_COUGH_GAP:   # same cough in two pieces
                before["length"] = round((end + 1) * SLICE_SECONDS - before["at"], 2)
                last_end = end
                continue
        if is_cough:
            last_end, last_top = end, top
        events.append({
            "at": round(start * SLICE_SECONDS, 2),      # seconds from start
            "length": round((end - start + 1) * SLICE_SECONDS, 2),
            "score": round(score, 2),
            "is_cough": is_cough,
            "reason": reason,
            **extra,
        })
    return {
        "coughs": sum(1 for e in events if e["is_cough"]),
        "events": events,
        "loudness": [round(float(v), 1) for v in loudness],
        "line": round(room + start_db, 1),
        "room": round(room, 1),
        "ai": load_ai_ear() is not None,
        "clean": sound,                 # cleaned sound, only for the 12-number fingerprints (never saved)
    }
```

## How AI is used (and where it is not)

1. **Our own rules** (written in [`khaansi_brain.py`](python/khaansi_brain.py)) find loud bursts and throw away claps (too short) and talking (too long).
2. A **small AI ear – Google's YAMNet** (open model, 4 MB) runs **on the laptop / phone itself** and gives each burst a “cough score”. No sound leaves the device at night.
3. **Whose cough?** Each cough becomes 12 numbers (a sound fingerprint, our own code, no AI). The family teaches one person with 3 coughs. Close to that person (distance up to 1.2) = this person; far (1.5 or more) = someone else; in between = **Not sure**: too close to tell. It can still mix up two people, so test it in your own room. The taught cough stays only on that device.
4. **Online second opinion:** for the short recording of the counter (30 seconds at most) or of the try-it test under Whose cough, the sound is sent to Google Gemini (the box is ticked at first; untick it to keep sound on the device). The website counts its own coughs and marks each with a numbered yellow line (Python: an orange box); if Gemini hears more, a sound the code was unsure about can get a mark, but Gemini cannot add one out of nothing. With no internet, or if Gemini does not answer, the app shows its own count. The Hindi report is also written by Gemini, and [`answer_is_safe()`](python/khaansi_brain.py#L474) blocks any answer that names a disease.

## Safe and responsible

- It **only counts** coughs. It never says TB, asthma or any disease – the code blocks those words.
- At night the sound is never saved and never sent anywhere. Only the short counting recording goes to Gemini, and only while the box is ticked.
- It follows the Government of India advice: cough for 2 weeks or more → free check-up at the government health centre.

## Run the Python version yourself

Needs Python 3.11 or newer. Inside the `python` folder:

```
pip install -r requirements.txt
streamlit run app.py
```

Counting works offline (the 4 MB AI ear file downloads once). Gemini is optional: copy `my_keys.example.env` to `my_keys.env` and add your own key. `python test_brain.py` runs 17 checks.
 On Windows you can also double-click `1_install.bat` and then `2_start.bat`.

_The live site deploys automatically from the `website/` folder of this repo (Vercel)._

## Version 6 (30 Dec 2026): one simple screen, fewer mistakes
The website is now one screen: **Start counting**, a large number that goes up while you cough, then
**Stop**. Teaching a person's cough, the night watch and the report are on a second page, **More**.

The cough brain was trained again, now also on real coughs, laughs and throat clearing of 10 people, each
cough marked by hand (Orlandic and others 2023, CC BY 4.0, https://zenodo.org/records/7562332). It needs
65%. A very short, softer sound that touches a cough is now counted as the end of that cough.

Computer tests, not tests with people in front of the app:
| | version 5 | version 6 |
|---|---|---|
| Laughs, throat clears and deep breaths counted as coughs (5 people never trained on) | 367 | 248 |
| Real coughs found, same 5 people, fast fits of coughs on a chest microphone (970 coughs) | 603 | 604 |
| 45 made-up recordings with a known count, with Gemini: exactly right | 23 | 25 |
| One made-up burst of 3 coughs shows exactly 3, in 80 tries | 59 | 80 |

Fast fits of coughs are still under-counted: about 6 in 10 were found. How it was trained:
[`python/training/real_coughs.py`](python/training/real_coughs.py).

## Version 5 (30 Dec 2026): the website counts ordinary coughs better
The version 4 judge needed a score of 96% and threw away many ordinary coughs. The new small cough brain
judges one burst at a time: it reads the AI ear's 521 sound scores for the second around the loudest
moment, on the plain sound made equally loud, and needs 70% (93% if the AI ear hears talking and no cough).
It was trained on single sounds cut from about 1,200 open recordings (ESC-50, CC BY-NC 3.0; LibriSpeech
talking, CC BY 4.0; Free Spoken Digit counting, CC BY-SA 4.0), with quiet and noisy copies.

Computer test on made-up recordings built from coughs it never trained on, 150 coughs in all:
| | version 4 | version 5 |
|---|---|---|
| Coughs found | 46 | 89 |
| Counting aloud wrongly counted | 0 | 0 |
| Wrong counts in 128 clips of laughing, sneezing, breathing and other sounds | 32 | 59 |

So it finds about twice as many coughs, and counts a laugh or a deep breath more often. These are computer
tests, not tests with people. 

**Noisy rooms (also 30 Dec):** if the first listen says no, the app listens once more with the steady room
noise removed, and counts the sound only if it is very sure (93%). Computer test on 432 made-up
recordings (324 coughs): coughs found went from 214 to 263, mostly in noisy-hall and far-phone ones,
and sounds counted that were not coughs went from 142 to 172.

## Version 4 (14 Dec 2026): we trained our own small cough brain
Google's YAMNet hears each sound; a small cough brain we trained on ~7,000 open recordings
(COUGHVID, CC BY 4.0, and ESC-50, CC BY-NC 3.0, each also with a noisy copy) turns 20 of its
521 sound scores into one cough score (`python/learned_cough_ear.json`, also used by `website/lib/brain.js`).
On 1,121 clips it had never heard: it noticed a cough in 99.6% of the clips that had one (same as before); night body sounds
(sneeze, breathing, snoring, laugh, baby cry) wrongly counted 22.5% (was 35%).
Details and the training scripts: `python/training/TRAINING_RESULTS.md`.
