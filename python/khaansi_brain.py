"""
khaansi_brain.py  -  the BRAIN of Khaansi Ginti (Cough Counter)   - version 6 (30 Dec, also trained on real labelled coughs)
Made by Crystal Pamecha, Class 8, Shri Veer Patta Sr. Sec. School, Amet.

The brain has no buttons. It only thinks, in 5 steps:
  1. CLEAN   - remove the steady room sound (fan, cooler, crowd hum), like noise-cancelling
  2. SLICE   - cut the sound into 20 ms slices and measure how loud each slice is
  3. FIND    - find every "burst" that jumps above the normal room level.
               If a new blast starts inside a burst, it is a NEW cough (khu-khu-khu = 3)
  4. JUDGE   - rules throw away clicks/claps (too short) and talking (too long).
               Then a small AI ear (Google's YAMNet, 4 MB, runs on THIS laptop, no
               internet) hears the sound, and OUR OWN small "cough brain" (trained on
               single sounds cut from about 1,200 real recordings from the internet,
               see learned_cough_ear.json) turns what it hears into a "cough score".
               Each sound is made equally loud first, so a soft cough is heard like a loud one.
  (Optional) GEMINI - only for the live test, only if you allow it: Gemini also
               listens. If it hears more coughs than we counted, a sound we were unsure
               about can be turned into a cough. It cannot add one out of nothing.
  5. REMEMBER - how many coughs in each hour of the night, and write the morning report

Our promise: this app only COUNTS coughs. It never names a disease.
The sound is never saved. At night it is never sent anywhere. Only the live test can be
sent to Gemini, and only when you switch "Also use Gemini AI" on.
"""

import datetime
import io
import json
import os
import wave

import numpy as np

# ---------------------------------------------------------------
# 1.  Settings (Crystal can change these numbers and test again)
# ---------------------------------------------------------------
RATE = 16000                # we work at 16,000 numbers per second (what the AI ear wants)
SLICE_SECONDS = 0.02        # we cut sound into 20 millisecond slices
START_DB = 6                # a burst STARTS when a slice is 6 dB louder than the room
END_DB = 4                  # ...and ENDS when it falls back to 4 dB above the room
PEAK_DB = 8                 # the burst's loudest slice must be 8 dB above the room
NEW_BLAST_DB = 10           # a dip of 10 dB and a jump back up = a NEW cough
SHORTEST_COUGH = 0.06       # rule 1: loud part shorter than this = clap, knock, click
LONGEST_COUGH = 1.2         # rule 2: longer than this without a new blast = talking, music
AI_SAYS_COUGH = 0.65        # rule 3 (v6): our cough brain's score 0.65+ = cough
AI_SAYS_COUGH_IN_TALK = 0.93  # it must be much surer when the AI ear hears no cough in talking or a short bang
AI_SAYS_COUGH_CLEANED = 0.93  # second listen, room sound removed: coughs in a noisy hall
TALKING = 0.25              # the AI ear's "Speech" score from here up = someone is talking
NO_COUGH = 0.005            # ...and its own "Cough" score below this = it hears no cough at all
CLAP_LENGTH = 0.18          # a sound this short with no cough in it may be a clap
SAME_COUGH_GAP = 0.25       # two "coughs" starting this close are one cough
TAIL_GAP, TAIL_LENGTH, TAIL_DB = 1, 6, 2   # a cough's own after-sound: touching (1 slice), 0.12 s or less, 2 dB softer
MAYBE_COUGH = 0.05          # "not sure" sounds Gemini may confirm

MODEL_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "yamnet.tflite")
MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/audio_classifier/"
             "yamnet/float32/1/yamnet.tflite")
LEARNED_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "learned_cough_ear.json")
DATA_FOLDER = "data"
LOG_FILE = os.path.join(DATA_FOLDER, "night_log.json")
SETTINGS_FILE = os.path.join(DATA_FOLDER, "settings.json")


# ---------------------------------------------------------------
# 2.  Reading and cleaning sound
# ---------------------------------------------------------------
def read_wav(wav_bytes):
    """Turn a .wav file (bytes) into numbers between -1 and 1, plus the rate."""
    with wave.open(io.BytesIO(wav_bytes)) as w:
        rate = w.getframerate()
        channels = w.getnchannels()
        width = w.getsampwidth()
        raw = w.readframes(w.getnframes())
    if width == 2:
        samples = np.frombuffer(raw, dtype=np.int16) / 32768.0
    elif width == 4:
        samples = np.frombuffer(raw, dtype=np.int32) / 2147483648.0
    else:  # 8-bit sound
        samples = (np.frombuffer(raw, dtype=np.uint8) - 128) / 128.0
    if channels > 1:                       # stereo -> mono (average)
        samples = samples.reshape(-1, channels).mean(axis=1)
    return samples.astype(float), rate


def to_16k(samples, rate):
    """Change any sound to 16,000 numbers per second (join the dots in between)."""
    if rate == RATE:
        return samples
    n = int(len(samples) * RATE / rate)
    return np.interp(np.arange(n) * rate / RATE, np.arange(len(samples)), samples)


def clean_sound(samples):
    """Remove the steady room sound (fan, cooler, hum of a crowd).
    We split the sound into its notes (FFT), find how loud each note USUALLY is,
    and turn each note down by that much. Sudden sounds like coughs stay."""
    n, hop = 512, 256
    window = np.hanning(n + 1)[:-1]
    padded = np.concatenate([np.zeros(n), samples, np.zeros(n)])
    starts = range(0, len(padded) - n, hop)
    notes = np.fft.rfft(np.array([padded[i:i + n] * window for i in starts]), axis=1)
    size = np.abs(notes)
    usual = np.percentile(size, 30, axis=0)              # the usual room sound of each note
    keep = np.maximum(1 - 1.5 * usual / (size + 1e-12), 0.2)
    pieces = np.fft.irfft(notes * keep, n, axis=1)
    out = np.zeros(len(padded))
    weight = np.zeros(len(padded))
    for k, i in enumerate(starts):
        out[i:i + n] += pieces[k] * window
        weight[i:i + n] += window ** 2
    out = out / np.maximum(weight, 1e-6)
    return out[n:n + len(samples)]


def slice_sound(samples):
    """Cut the sound into 20 ms slices and measure the loudness (in dB) of each."""
    size = int(RATE * SLICE_SECONDS)
    count = len(samples) // size
    if count == 0:
        return np.array([])
    slices = samples[: count * size].reshape(count, size)
    slices = slices - slices.mean(axis=1, keepdims=True)      # remove "DC" offset
    return 10 * np.log10((slices ** 2).mean(axis=1) + 1e-12)


def room_level(loudness):
    """How loud is this room normally? (the middle value of all slices)"""
    return max(float(np.median(loudness)), -90.0)


# ---------------------------------------------------------------
# 3.  Finding bursts (and splitting khu-khu-khu into 3 coughs)
# ---------------------------------------------------------------
def find_bursts(loudness, room, start_db=START_DB):
    """Return (start, end) slice numbers of every burst.
    Two lines: it starts above room+START_DB and goes on while above room+END_DB."""
    bursts = []
    i, n = 0, len(loudness)
    while i < n:
        if loudness[i] > room + start_db:
            start = i
            while start > 0 and loudness[start - 1] > room + END_DB:
                start -= 1
            end = i
            while end + 1 < n and loudness[end + 1] > room + END_DB:
                end += 1
            bursts.extend(split_new_blasts(loudness, start, end))
            i = end + 1
        else:
            i += 1
    return bursts


def split_new_blasts(loudness, start, end):
    """Inside one burst: if the sound dips 10 dB and then jumps up again
    (almost as loud as before), a NEW cough has started."""
    pieces = []
    piece_start, peak, dip = start, loudness[start], None
    for k in range(start + 1, end + 1):
        new_blast = (dip is not None
                     and loudness[k] - dip >= NEW_BLAST_DB       # big jump up from the dip
                     and loudness[k] - loudness[k - 1] >= 3      # a sudden jump
                     and k - piece_start >= 8                    # at least 0.16 s apart
                     and loudness[k] >= peak - 8)                # almost as loud as before
        if new_blast:
            pieces.append((piece_start, k - 1))
            piece_start, peak, dip = k, loudness[k], None
            continue
        if dip is None and loudness[k] > peak:
            peak = loudness[k]
        if peak - loudness[k] >= NEW_BLAST_DB:
            dip = loudness[k] if dip is None else min(dip, loudness[k])
    pieces.append((piece_start, end))
    return pieces


# ---------------------------------------------------------------
# 4.  The AI ear: Google's YAMNet (knows 521 sounds, one of them is "Cough")
#     It runs on this laptop. No internet. The sound never leaves.
# ---------------------------------------------------------------
_ear = None


def load_ai_ear():
    """Load the 4 MB YAMNet model once. Returns None if it is not available."""
    global _ear
    if _ear is None:
        try:
            if not os.path.exists(MODEL_FILE):          # first time only: download 4 MB
                import urllib.request
                urllib.request.urlretrieve(MODEL_URL, MODEL_FILE)
            from ai_edge_litert.interpreter import Interpreter
            model = Interpreter(model_path=MODEL_FILE)
            model.allocate_tensors()
            _ear = model
        except Exception:
            _ear = False                       # no AI ear: the rules will judge alone
    return _ear or None


def ai_scores(sound):
    """Give ~1 second of 16 kHz sound to YAMNet. Returns its 521 sound scores."""
    ear = load_ai_ear()
    clip = np.zeros(15600, dtype=np.float32)          # YAMNet listens to 0.975 s at a time
    part = np.asarray(sound[:15600], dtype=np.float32)
    clip[:len(part)] = part
    ear.set_tensor(ear.get_input_details()[0]["index"], clip)
    ear.invoke()
    return ear.get_tensor(ear.get_output_details()[0]["index"])[0].astype(float)


def cough_score(raw, peak_sample, snr, loud_part, length):
    """Our own small cough brain. It reads the 521 scores for the 1 second around the
    loudest moment, plus how strong and how long the burst is.
    Returns (cough score 0..1, the AI ear's speech score, its cough score)."""
    clip = np.zeros(15600)
    first = peak_sample - 7800
    a, b = max(0, first), min(len(raw), first + 15600)
    clip[a - first:b - first] = raw[a:b]
    clip *= 0.5 / max(1e-9, float(np.abs(clip).max()))          # make it equally loud
    scores = ai_scores(clip)
    brain = load_cough_brain()
    if brain is None:                                  # no trained file: 42 = Cough, 43 = Throat clearing
        return float(scores[42] + scores[43]), float(scores[0]), float(scores[42])
    total = (brain["bias"] + brain["snr"] * snr + brain["loud"] * loud_part + brain["len"] * length
             + float(np.dot(brain["w"], np.log(scores + 0.001))))
    return float(1 / (1 + np.exp(-total))), float(scores[0]), float(scores[42])


_cough_brain = None


def load_cough_brain():
    """Load learned_cough_ear.json (our trained weights)."""
    global _cough_brain
    if _cough_brain is None:
        try:
            with open(LEARNED_FILE) as f:
                _cough_brain = json.load(f)
        except Exception:
            _cough_brain = False                       # no trained file: use the old way
    return _cough_brain or None


# ---------------------------------------------------------------
# 5.  Judging every burst
# ---------------------------------------------------------------
def rules_only_check(sound, start, end, loudest_at):
    """Used only if the AI ear is missing: a cough is a "khhh" hiss that starts with a blast."""
    size = int(RATE * SLICE_SECONDS)
    part = sound[start * size:(end + 1) * size]
    power = np.abs(np.fft.rfft(part)) ** 2
    freqs = np.fft.rfftfreq(len(part), 1 / RATE)
    hiss_share = power[freqs > 800].sum() / (power.sum() + 1e-12)
    if hiss_share < 0.06:
        return False, "Hum, not hiss (voice)"
    if loudest_at > 0.4:
        return False, "Does not start with a blast"
    return True, "Cough (rules)"


def judge_burst(sound, raw, loudness, room, start, end):
    """Rules 1 and 2, then the AI ear and our cough brain.
    Returns (is_cough, reason, score, extra numbers)."""
    part = loudness[start:end + 1]
    loud_part = (part > part.max() - 10).sum() * SLICE_SECONDS
    length = (end - start + 1) * SLICE_SECONDS
    if loud_part < SHORTEST_COUGH:
        return False, "Too short (clap or knock)", 0.0, {}
    if length > LONGEST_COUGH:
        return False, "Too long (talking or music)", 0.0, {}
    if load_ai_ear() is None:
        ok, why = rules_only_check(sound, start, end, int(np.argmax(part)) / len(part))
        return ok, why, 0.0, {}
    peak_sample = (start + int(np.argmax(part))) * int(RATE * SLICE_SECONDS)
    score, speech, cough = cough_score(raw, peak_sample, float(part.max()) - room, loud_part, length)
    clap_like = cough < NO_COUGH and (speech >= TALKING or length <= CLAP_LENGTH + 0.001)
    ok = score >= (AI_SAYS_COUGH_IN_TALK if clap_like else AI_SAYS_COUGH)
    if not ok:      # noisy room? listen again with the room sound removed, and only trust a very sure answer
        again = cough_score(sound, peak_sample, float(part.max()) - room, loud_part, length)[0]
        if again >= AI_SAYS_COUGH_CLEANED:
            ok, score = True, again
    return ok, "Cough" if ok else "AI: not a cough", score, {"speech": round(speech, 3), "cough": round(cough, 3)}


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


# ---------------------------------------------------------------
# 4.  Night watch: listen with the laptop microphone
# ---------------------------------------------------------------
LISTEN_RATE = 16000


def listen(seconds):
    """Record from the microphone. The sound stays only in memory."""
    import sounddevice as sd             # only needed for the night watch
    audio = sd.rec(int(seconds * LISTEN_RATE), samplerate=LISTEN_RATE,
                   channels=1, dtype="float32")
    sd.wait()
    return audio[:, 0].astype(float)


# ---------------------------------------------------------------
# 5.  Remembering (a small JSON file on this laptop only)
# ---------------------------------------------------------------
def read_json(path, empty):
    if not os.path.exists(path):
        return empty
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(path, data):
    os.makedirs(DATA_FOLDER, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def night_of(moment):
    """Coughs at 2 AM belong to the night that STARTED the evening before."""
    if moment.hour < 12:
        moment = moment - datetime.timedelta(days=1)
    return moment.strftime("%Y-%m-%d")


def add_coughs(log, moment, coughs):
    """Add coughs to the right night and the right hour."""
    night = night_of(moment)
    hour = str(moment.hour)
    log.setdefault(night, {})
    log[night][hour] = log[night].get(hour, 0) + coughs
    return log


NIGHT_HOURS = [20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6, 7]   # 8 PM to 7 AM


def hour_label(h):
    if h == 0:
        return "12 AM"
    if h == 12:
        return "12 PM"
    return f"{h % 12} {'PM' if h >= 12 else 'AM'}"


def night_table(log, night):
    """List of (hour label, coughs) from 8 PM to 7 AM."""
    hours = log.get(night, {})
    return [(hour_label(h), hours.get(str(h), 0)) for h in NIGHT_HOURS]


def night_summary(log, night):
    rows = night_table(log, night)
    total = sum(c for _, c in rows)
    busiest = max(rows, key=lambda r: r[1]) if total else ("-", 0)
    return {"night": night, "total": total, "busiest_hour": busiest[0],
            "busiest_count": busiest[1]}


def nights_with_cough(log):
    """Real nights IN A ROW with a cough, counted back from the latest saved night (23 Dec).
    The practice night and gaps do not count, so 14 scattered nights never mean '2 weeks'."""
    real = []
    for n in log:
        try:
            real.append(datetime.date.fromisoformat(n))
        except ValueError:
            pass                      # "PRACTICE (made-up)" and other names
    if not real:
        return 0
    day, count = max(real), 0
    while sum(log.get(day.isoformat(), {}).values()) > 0:
        count += 1
        day -= datetime.timedelta(days=1)
    return count


# ---------------------------------------------------------------
# 6.  The morning report (our own words, no AI needed)
# ---------------------------------------------------------------
GOVT_RULE_NIGHTS = 14   # Govt. of India: cough for 2 weeks or more -> free check-up


def morning_report(log, night, person):
    s = night_summary(log, night)
    days = nights_with_cough(log)
    lines = [
        f"Khaansi Ginti - Morning report for {person}",
        f"Night of {night}",
        "",
        f"Coughs counted: {s['total']}",
        f"Most coughs: around {s['busiest_hour']} ({s['busiest_count']} coughs)",
        f"Nights in a row with cough: {days}",
        "",
        f"{person} ne raat mein {s['total']} baar khaansa.",
        f"Sabse zyada khaansi {s['busiest_hour']} ke aas-paas hui.",
    ]
    if days >= GOVT_RULE_NIGHTS:
        lines += ["",
                  "Khaansi 2 hafte se zyada ho gayi hai. Sarkari aspatal mein jaanch muft hai.",
                  "Cough for 2 weeks or more: please get a free check-up at the government hospital."]
    else:
        lines += ["",
                  "Agar khaansi 2 hafte se zyada rahe, to doctor ko yeh chart dikhayein.",
                  "If the cough lasts 2 weeks or more, show this chart to a doctor."]
    lines += ["",
              "This app only COUNTS coughs. It cannot say why someone coughs.",
              "Only a doctor and tests can say that."]
    return "\n".join(lines)


# ---------------------------------------------------------------
# 7.  Optional: AI writes the report in simple Hindi
#     We send ONLY numbers. Never the sound. Never a name.
# ---------------------------------------------------------------
AI_QUESTION = """You help a family in a village in Rajasthan.
Here are cough COUNTS from one night, from a simple cough-counting app:
{numbers}
Write 3 short, kind sentences in simple Hindi (Devanagari) for the family.
Rules:
- Only talk about the numbers and the time of night.
- Do NOT name any disease. Do NOT suggest any medicine or home remedy.
- End with: if the cough lasts 2 weeks or more, show this to a doctor.
"""

# If the AI writes any of these words, our code throws the answer away.
BANNED_WORDS = ["tb", "tuberculosis", "silicosis", "cancer", "asthma", "covid",
                "pneumonia", "टीबी", "तपेदिक", "क्षय", "सिलिकोसिस", "कैंसर",
                "दमा", "निमोनिया", "कोविड", "दवा", "दवाई", "काढ़ा", "गोली"]


def answer_is_safe(text):
    words = text.lower().replace(".", " ").replace(",", " ").replace("।", " ").split()
    for bad in BANNED_WORDS:
        if bad in words or (len(bad) > 3 and bad in text.lower()):
            return False
    return True


def ai_report(log, night, api_key):
    """Ask Gemini to write the report. Returns (text, note)."""
    if not api_key:
        return None, "No AI key. Using our own report."
    import requests
    s = night_summary(log, night)
    numbers = json.dumps({"total_coughs": s["total"],
                          "busiest_hour": s["busiest_hour"],
                          "coughs_each_hour": dict(night_table(log, night)),
                          "nights_with_cough": nights_with_cough(log)})
    body = {"contents": [{"parts": [{"text": AI_QUESTION.format(numbers=numbers)}]}],
            "generationConfig": {"temperature": 0.3}}
    for model in ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-2.5-flash-lite"]:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        try:
            r = requests.post(url, headers={"x-goog-api-key": api_key}, json=body, timeout=20)
            text = r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
        except Exception:
            continue
        if answer_is_safe(text):
            return text, "Written by AI from the numbers only. AI can be wrong, please check."
        return None, "The AI used a word we do not allow (a disease or medicine). We threw it away."
    return None, "AI did not answer (no internet?). Using our own report."


# ---------------------------------------------------------------
# 7b. Optional: Gemini double-checks the 10-second LIVE TEST (never the night)
# ---------------------------------------------------------------
GEMINI_ASK = """This is a short recording from a laptop microphone, maybe in a noisy hall.
Count every COUGH you hear, including small or quiet coughs.
Each separate cough sound counts as 1 (a "khu-khu-khu" is 3 coughs).
Do NOT count throat clearing, talking, laughing, sneezing, breathing, claps, knocks, music, traffic or crowd noise.
Reply only with JSON: {"coughs": <number>, "times": [<seconds from start of each cough>]}"""


def to_wav_bytes(samples, rate):
    """Pack sound into a small WAV file in memory (16 kHz, 16-bit)."""
    sound = to_16k(np.asarray(samples, dtype=float), rate)
    sound = sound / max(1e-9, float(np.abs(sound).max())) * 0.9
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((sound * 32767).astype(np.int16).tobytes())
    return buffer.getvalue()


def gemini_count(samples, rate, api_key):
    """Ask Gemini how many coughs it hears. Returns (count or None, note)."""
    if not api_key:
        return None, "No Gemini key in my_keys.env, so only our own count."
    import base64
    import requests
    wav = base64.b64encode(to_wav_bytes(samples, rate)).decode()
    body = {"contents": [{"parts": [{"inlineData": {"mimeType": "audio/wav", "data": wav}},
                                    {"text": GEMINI_ASK}]}],
            "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}}
    for model in ["gemini-flash-lite-latest", "gemini-flash-latest"]:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        try:
            r = requests.post(url, headers={"x-goog-api-key": api_key}, json=body, timeout=15)
            text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
            count = int(round(float(json.loads(text)["coughs"])))
            return max(0, min(60, count)), f"Gemini ({model}) heard {count}."
        except Exception:
            continue
    return None, "Gemini did not answer (no internet?). Using our own count."


def second_opinion(events, gemini):
    """Gemini heard more coughs than we did? Our best "not sure" sounds become coughs,
    at most as many as Gemini heard. It never takes a cough away."""
    extra = gemini - sum(1 for e in events if e["is_cough"])
    if extra > 0:
        maybe = [e for e in events if not e["is_cough"] and e["reason"] == "AI: not a cough"
                 and e["score"] >= MAYBE_COUGH]
        for e in sorted(maybe, key=lambda e: -e["score"])[:extra]:
            e["is_cough"], e["reason"] = True, "Cough (Gemini heard it too)"
    return sum(1 for e in events if e["is_cough"])


def final_count(samples, rate, start_db=START_DB, api_key=""):
    """ONE answer for the live test: our count, one mark for every cough.
    If Gemini is on, it can confirm a sound we were unsure about (see second_opinion)."""
    result = count_coughs(samples, rate, start_db)
    result["final"], result["checked"], result["gemini"] = result["coughs"], False, None
    if api_key:
        g, _note = gemini_count(samples, rate, api_key)
        if g is not None:
            result["coughs"] = result["final"] = second_opinion(result["events"], g)
            result["checked"], result["gemini"] = True, g
    return result


# ---------------------------------------------------------------
# 8.  Practice data (clearly marked as made-up)
# ---------------------------------------------------------------
def practice_night():
    """A made-up night for practice. NOT a real person."""
    return {"PRACTICE (made-up)": {"20": 2, "21": 1, "22": 0, "23": 3, "0": 6, "1": 9,
                                   "2": 14, "3": 11, "4": 7, "5": 12, "6": 8, "7": 3}}
