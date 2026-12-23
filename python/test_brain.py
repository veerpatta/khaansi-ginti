import os
"""Quick checks for the brain. Run:  python test_brain.py
Uses 2 real recordings (from IISc Bangalore's open Coswara data, CC BY 4.0)
and some fake sounds made with maths."""
import datetime
import numpy as np
import khaansi_brain as brain

RATE = 16000
rng = np.random.default_rng(7)


def check(name, ok):
    print(("PASS " if ok else "FAIL ") + name)
    assert ok, name


def quiet(seconds):
    return rng.normal(0, 0.002, int(RATE * seconds))          # quiet room


def fake_clap():
    n = int(RATE * 0.03)
    return rng.normal(0, 0.5, n) * np.exp(-np.linspace(0, 8, n))


def wav(name):
    return brain.read_wav(open(name, "rb").read())


print("AI ear loaded:", brain.load_ai_ear() is not None)

cough, rate = wav("sample_cough.wav")            # a real person coughing 3 times
check("real recording: 3 coughs counted", brain.count_coughs(cough, rate)["coughs"] == 3)
talk, rate = wav("sample_talking.wav")            # a real person counting 1, 2, 3...
check("real talking: 0 coughs", brain.count_coughs(talk, rate)["coughs"] == 0)

# The same coughs inside a noisy hall (crowd-like noise, coughs still 15 dB louder)
noise = rng.normal(0, 1, len(cough))
noise = np.convolve(noise, np.ones(8) / 8, "same")           # a "rumble", not a hiss
noise = noise / np.sqrt(np.mean(noise ** 2)) * np.abs(cough).max() * 10 ** (-25 / 20)
check("coughs in noise: still at least 2 counted",
      brain.count_coughs(cough + noise, RATE)["coughs"] >= 2)

# Louder hall: the same noise turned up 6 dB (coughs now sound much quieter)
check("quieter coughs in louder noise: still at least 2 counted",
      brain.count_coughs(cough + noise * 10 ** (6 / 20), RATE)["coughs"] >= 2)

clap = np.concatenate([quiet(1), fake_clap(), quiet(1)])
result = brain.count_coughs(clap, RATE)
check("a clap is not a cough", result["coughs"] == 0)
check("silence has no coughs", brain.count_coughs(quiet(5), RATE)["coughs"] == 0)

# A cough at 2 AM belongs to the night that started the evening before
log = {}
brain.add_coughs(log, datetime.datetime(2026, 11, 28, 2, 15), 4)
brain.add_coughs(log, datetime.datetime(2026, 11, 27, 23, 5), 2)
check("2 AM goes to the night of 27 Nov", log == {"2026-11-27": {"2": 4, "23": 2}})
s = brain.night_summary(log, "2026-11-27")
check("total is 6 and busiest is 2 AM", s["total"] == 6 and s["busiest_hour"] == "2 AM")

# The safety guard throws away AI answers that name a disease
check("guard blocks 'TB'", not brain.answer_is_safe("Yeh TB ho sakta hai"))
check("guard blocks Hindi disease word", not brain.answer_is_safe("यह सिलिकोसिस हो सकता है"))
check("guard allows a normal answer", brain.answer_is_safe("दादाजी ने रात में 40 बार खांसा।"))

report = brain.morning_report(log, "2026-11-27", "Dadaji")
check("report never names a disease", brain.answer_is_safe(report))

# Whose cough? (one person, 23 Dec). Teach with the sample cough, then judge it again.
import khaansi_whose as whose
cough_wav, cough_rate = brain.read_wav(open("sample_cough.wav", "rb").read())
r = brain.count_coughs(cough_wav, cough_rate)
prints = whose.prints_of(r)
check("each cough gives 12 numbers", len(prints) >= 2 and all(len(p) == 12 for p in prints))
check("the taught person's own coughs are 'this person'", whose.split_one(r, {"name": "A", "prints": prints})["me"] >= 2)
far = [[v + 4 * s for v, s in zip(p, whose.SPREAD)] for p in prints]
check("a very different cough is 'someone else'", whose.decide(prints, far)[0] == "other")
check("nobody taught = no split", whose.split_one(r, {"name": "A", "prints": []}) is None)
whose.OWNER_FILE = os.path.join("data", "test_owner.json")
whose.save_owner({"name": "", "prints": prints})
check("an empty name keeps the taught cough", whose.read_owner()["prints"] == prints[-whose.MAX_PRINTS:])
os.remove(whose.OWNER_FILE)
print("All checks passed.")
