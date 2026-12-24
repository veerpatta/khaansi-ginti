"""
khaansi_whose.py  -  "whose cough?" for ONE person (23 Dec 2026). Same rule as the website (lib/whose.js).

One person teaches the app with 3 coughs, on the same mic. Each cough becomes 12 numbers
(its fingerprint, MFCC: the maths phones use for voices). Coughs less than 1.2 s apart are one
burst and are judged together. Then only three answers:
    distance up to 1.2  -> this person
    distance 1.5 or more -> someone else
    in between           -> Not sure  (too close to tell)
Only the 12 numbers are saved, in data/owner.json. Never any sound.
"""
import json
import math
import os

import numpy as np

RATE = 16000
N, HOP, BANDS, LO, HI = 512, 256, 26, 100, 7000
N_NUMBERS = 12
NEAR, FAR = 1.2, 1.5
BURST_GAP, BURST_MAX = 1.2, 4
MAX_PRINTS = 6
# how much each number usually moves between coughs of the SAME person (17 ESC-50 recordings)
SPREAD = [8.92, 7.48, 6.46, 4.78, 4.13, 4.48, 4.11, 5.2, 3.31, 3.14, 3.59, 3]
OWNER_FILE = os.path.join("data", "owner.json")


def _mel(f):
    return 2595 * math.log10(1 + f / 700)


def _unmel(m):
    return 700 * (10 ** (m / 2595) - 1)


def _filter_bank():
    pts = [_unmel(_mel(LO) + (_mel(HI) - _mel(LO)) * i / (BANDS + 1)) for i in range(BANDS + 2)]
    b = [f * N / RATE for f in pts]
    bank = np.zeros((BANDS, N // 2 + 1))
    for m in range(BANDS):
        for k in range(N // 2 + 1):
            if b[m] < k <= b[m + 1]:
                bank[m, k] = (k - b[m]) / (b[m + 1] - b[m])
            elif b[m + 1] < k < b[m + 2]:
                bank[m, k] = (b[m + 2] - k) / (b[m + 2] - b[m + 1])
    return bank


BANK = _filter_bank()
WINDOW = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(N) / N)
DCT = np.array([[math.cos(math.pi * c * (m + 0.5) / BANDS) for m in range(BANDS)] for c in range(1, N_NUMBERS + 1)])


def fingerprint(x, at, length):
    """x = cleaned 16 kHz sound, at/length in seconds. Returns 12 numbers, or None."""
    a = max(0, math.floor((at - 0.02) * RATE))
    b = min(len(x), math.floor((at + min(max(length, 0.2), 0.6) + 0.02) * RATE))
    frames = []
    s = a
    while s + N <= b:
        f = np.asarray(x[s:s + N], dtype=float) * WINDOW
        frames.append((f, float(np.sum(f * f))))
        s += HOP
    if not frames:
        return None
    top = max(e for _, e in frames)
    total, wsum = np.zeros(N_NUMBERS), 0.0
    for f, e in frames:
        if e < top * 0.01:                       # only the loud part of the cough
            continue
        power = np.abs(np.fft.rfft(f)) ** 2
        logm = np.log(BANK @ power + 1e-10)
        total += (DCT @ logm) * math.sqrt(e)     # number 0 (plain loudness) is left out on purpose
        wsum += math.sqrt(e)
    return [round(float(v / wsum), 3) for v in total]


def distance(p, q):
    return math.sqrt(sum(((p[i] - q[i]) / SPREAD[i]) ** 2 for i in range(N_NUMBERS)) / N_NUMBERS)


def average(prints):
    return [sum(p[i] for p in prints) / len(prints) for i in range(N_NUMBERS)]


def decide(prints, taught):
    """prints = fingerprints of one burst. Returns ('me' | 'other' | 'unsure', distance)."""
    ok = [p for p in prints if p]
    if not ok or not taught:
        return "unsure", None
    d = distance(average(ok), average(taught))
    return ("me" if d <= NEAR else "other" if d >= FAR else "unsure"), d


def bursts(events):
    """events sorted by time -> groups of indexes, one group per burst (khu-khu-khu)."""
    out = []
    for i, e in enumerate(events):
        last = events[out[-1][-1]] if out else None
        if out and len(out[-1]) < BURST_MAX and e["at"] - (last["at"] + last["length"]) <= BURST_GAP:
            out[-1].append(i)
        else:
            out.append([i])
    return out


def prints_of(result):
    return [p for p in (fingerprint(result["clean"], e["at"], e["length"])
                        for e in result["events"] if e["is_cough"]) if p]


def split_one(result, owner):
    """result = brain.count_coughs(...). Returns {'me','other','unsure'} counts, or None if not taught."""
    if not owner.get("prints"):
        return None
    out = {"me": 0, "other": 0, "unsure": 0}
    coughs = sorted((e for e in result["events"] if e["is_cough"]), key=lambda e: e["at"])
    for g in bursts(coughs):
        say, _ = decide([fingerprint(result["clean"], coughs[i]["at"], coughs[i]["length"]) for i in g], owner["prints"])
        out[say] += len(g)
    return out


def read_owner():
    try:
        with open(OWNER_FILE, encoding="utf-8") as f:
            o = json.load(f)
        return {"name": o.get("name", ""), "prints": o.get("prints", [])}
    except (OSError, ValueError):
        return {"name": "Dadaji", "prints": []}


def save_owner(owner):
    os.makedirs(os.path.dirname(OWNER_FILE), exist_ok=True)
    with open(OWNER_FILE, "w", encoding="utf-8") as f:
        json.dump({"name": owner["name"], "prints": owner["prints"][-MAX_PRINTS:]}, f)
