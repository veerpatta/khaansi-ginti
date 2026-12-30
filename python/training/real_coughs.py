"""The cough brain of 30 Dec 2026 (version 6): what was added to train it, and how to test it.

Real coughs, laughs, throat clearing and breathing of 15 people, each cough marked with its start and
end: Orlandic, Thevenot, Teijeiro, Atienza (2023), CC BY 4.0, https://zenodo.org/records/7562332
We use the outward-facing microphone. 10 people are for training, 5 (every third ID) are only for testing.
The other rows (ESC-50 folds 1-3 bursts, talking, counting aloud) are the version 5 training rows,
given as files of JSON lines {"rw": 521 log scores, "snr", "loud", "len", "cat", "fold"}.

    python real_coughs.py  <unzipped dataset folder>  esc.jsonl talk.jsonl count.jsonl
"""
import glob, json, os, sys, wave
import numpy as np
from sklearn.linear_model import LogisticRegression

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import khaansi_brain as b


def read(path):
    with wave.open(path) as w:
        kind = {2: np.int16, 4: np.int32}[w.getsampwidth()]
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=kind).astype(float) / 2 ** (8 * w.getsampwidth() - 1)
        return (x.reshape(-1, w.getnchannels()).mean(1), w.getframerate())


def bursts(x, rate):
    """Every burst the app would judge, with the numbers the cough brain reads."""
    raw = b.to_16k(x, rate)
    sound = b.clean_sound(raw)
    loud = b.slice_sound(sound)
    room = b.room_level(loud)
    for s, e in b.find_bursts(loud, room):
        part = loud[s:e + 1]
        loud_part, length = float((part > part.max() - 10).sum() * 0.02), (e - s + 1) * 0.02
        if part.max() < room + b.PEAK_DB or loud_part < b.SHORTEST_COUGH or length > b.LONGEST_COUGH:
            continue
        peak = (s + int(np.argmax(part))) * 320
        looks = []
        for source in (raw, sound):                       # plain sound, and with the room noise removed
            clip = np.zeros(15600)
            a, z = max(0, peak - 7800), min(len(source), peak + 7800)
            clip[a - (peak - 7800):z - (peak - 7800)] = source[a:z]
            clip *= 0.5 / max(1e-9, float(np.abs(clip).max()))
            looks.append(np.log(b.ai_scores(clip) + 0.001))
        shape = [float(part.max() - room), loud_part, length]
        yield dict(at=s * 0.02, end=s * 0.02 + length, top=float(part.max()), looks=looks, shape=shape)


def main(dataset, *old_rows):
    old = [json.loads(line) for f in old_rows for line in open(f)
           if not (f == old_rows[0] and '"cat":"talk"' in line)]
    old = [r for r in old if r["fold"] <= 3]
    # talking comes from the talk files only (ESC-50 has a few "talk" rows of its own: left out)
    X = [r["rw"] + [r["snr"], r["loud"], r["len"]] for r in old]
    y = [r["cat"] in ("coughing", ) for r in old]
    weight = [1.0] * len(old)
    files = sorted(glob.glob(os.path.join(dataset, "**", "outward_facing_mic.wav"), recursive=True))
    people = sorted({f.split("public_dataset" + os.sep)[1].split(os.sep)[0] for f in files})
    for f in files:
        person, _, _, noise, kind = f.split("public_dataset" + os.sep)[1].split(os.sep)[:5]
        if person in people[::3] or noise.endswith("someone_else_cough"):
            continue                                       # kept for testing / other people's coughs not marked
        truth_file = os.path.join(os.path.dirname(f), "ground_truth.json")
        truth = json.load(open(truth_file)) if os.path.exists(truth_file) else {"start_times": [], "end_times": []}
        if kind == "cough" and not os.path.exists(truth_file):
            continue
        found = list(bursts(*read(f)))
        label = {}                                          # 1 cough, 0 not, -1 leave out
        for a, z in zip(truth["start_times"], truth["end_times"]):
            inside = [e for e in found if min(e["end"], z) - max(e["at"], a) > 0.05]
            if not inside:
                continue
            main_burst = max(inside, key=lambda e: e["top"])
            label[id(main_burst)] = 1
            for e in inside:
                if e is not main_burst and id(e) not in label:
                    label[id(e)] = 0 if e["at"] - main_burst["at"] >= 0.25 else -1
        for e in found:
            if label.get(id(e), 0) < 0:
                continue
            for look, w in zip(e["looks"], (0.3, 0.12)):
                X.append(list(look) + e["shape"])
                y.append(label.get(id(e), 0) == 1)
                weight.append(w)
    scale = np.r_[np.ones(521) / 3, 1 / 20, 1, 1]
    X, y, weight = np.array(X) * scale, np.array(y), np.array(weight)
    weight *= np.where(y, 0.5 * len(y) / weight[y].sum(), 0.5 * len(y) / weight[~y].sum())
    m = LogisticRegression(C=0.1, max_iter=3000).fit(X, y, sample_weight=weight)
    v = m.coef_[0] * scale
    json.dump({"about": "Cough brain v6 (30 Dec), see training/real_coughs.py", "bias": round(float(m.intercept_[0]), 6),
               "w": [round(float(n), 6) for n in v[:521]], "snr": round(float(v[521]), 6),
               "loud": round(float(v[522]), 6), "len": round(float(v[523]), 6)}, open("learned_cough_ear.json", "w"))


if __name__ == "__main__":
    main(*sys.argv[1:])
