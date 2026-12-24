# How we trained Khaansi Ginti's cough brain (14 Dec 2026)

## The idea
Google's YAMNet (the "AI ear") knows 521 sounds. Before, we only read its "Cough" and
"Throat clearing" scores. But YAMNet often hears a sneeze, deep breathing or a laugh as
a bit cough-like. So we trained a **small cough brain on top of it**: it looks at 20 of
the 521 sounds and learns how much each one should push the cough score up or down.

What it learned (from `learned_cough_ear.json`):

| Pushes the score UP | Pushes the score DOWN |
|---|---|
| Throat clearing, Sniff, Cough, Laughter*, Snort | Baby cry, Hiccup, Clapping, Snoring, Vehicle, Wheeze, Crying, Breathing |

\*Laughter got a small plus weight because a "ha-ha" burst often sounds like a cough to the ear. This is one reason a laugh can still be counted sometimes.

The cough brain is just 20 numbers and one extra number (bias). It is "logistic regression",
the simplest kind of machine learning: score = 1 / (1 + e^-(bias + sum of weight x ln(YAMNet score))).

## The data (all open, from the internet)
- **COUGHVID** (EPFL, CC BY 4.0): recordings that doctors marked "cough" or "no cough".
- **ESC-50** (CC BY-NC 3.0): 2,000 everyday sounds in 50 kinds (sneezing, snoring, breathing, laughing, baby crying, dog, rain, clapping, door knock ...).
- Every training clip was also copied once with noise added (fan rumble, hiss, rain, traffic, machines), so the brain also learns coughs in a noisy room.

| Set | What | Used for |
|---|---|---|
| Training | 2,324 COUGHVID + 1,200 ESC-50 (folds 1-3), plus a noisy copy of each = 7,048 clips | learning the 20 weights |
| Practice | 395 COUGHVID + 400 ESC-50 (fold 4) | choosing the 0.96 setting |
| **Test (never heard before)** | **721 COUGHVID + 400 ESC-50 (fold 5) = 1,121 clips, 537 with coughs** | the numbers below |

## Results on the 1,121 test clips (before = version 3, after = version 4)

| | Version 3 (28 Nov) | **Version 4 (trained)** |
|---|---|---|
| Clips with coughs where a cough was found | 99.6% | **99.6%** |
| Clips WITHOUT coughs where a cough was wrongly counted | 6.3% | **5.1%** |
| ...only the everyday sounds (ESC-50) | 4.8% | **3.3%** |
| ...only night body sounds: sneeze, breathing, snoring, laugh, baby cry (40 clips) | 35% | **22.5%** |
| Same test with loud noise added (noise only 6 dB quieter than the sound): coughs found | 84.4% | 84.0% |
| ...with loud noise: wrongly counted | 2.6% | **1.9%** |

**Honest summary:** the trained brain finds coughs just as well as before, and makes fewer
mistakes on sneezes, breathing and snoring (from about 1 in 3 to about 1 in 5 in our test).
It is not perfect: a sneeze can still be counted, and in very loud noise about 1 cough clip
in 6 is missed (same as before). The test numbers are for "was a cough found in this clip",
not for exact counting. All 12 checks in `test_brain.py` still pass (3 real coughs = 3).

Note: the night-sounds row has only 8 clips of each sound, so it is a small test.

## Files here
`feats.py` (turns a clip into YAMNet scores), `feats_aug.py` (noisy copies),
`train3.py` (trains the 20 weights), `eval_val.py` (tests a brain on the practice or test set).
They need the datasets downloaded (about 3 GB), so they are here to show how it was done.

## 19 Dec 2026 · Whose cough? (one microphone, website `lib/whose.js`)

Each cough becomes 12 numbers (MFCC 1-12 averaged over the loud part; number 0, plain loudness, is left out).
A person teaches the app with 3 coughs; a new cough goes to the nearest person's average.
If nearest / second nearest is above 0.85, the app says **Not sure** (too close to tell). It can still mix up two people.

Test data: ESC-50 "coughing" clips (CC BY-NC 3.0, https://github.com/karolpiczak/ESC-50), 17 clips with 4+ coughs,
each clip treated as one person. 3 coughs taught, the rest tested, 2,000 random groups each.

| People in the room | Right | Wrong | Not sure |
|---|---|---|---|
| 2 | 82.8% | 3.5% | 13.7% |
| 3 | 74.1% | 4.9% | 21.0% |
| 4 | 68.0% | 5.9% | 26.1% |

Honest limits: each clip was recorded on a different mic in a different room, which makes people easier to tell apart
than in one real bedroom. Two coughs at the same moment cannot be split with one mic. Not yet tested on real family
members with the finale mic. Scripts: `training/whose/ev.mjs` (fingerprints) and `score.mjs` (test).

## 23 Dec 2026: stricter "whose cough" (after an outside review)

The review found that a person the app was never taught almost always got a name. We checked it on the
same 17 ESC-50 cough recordings (each recording = one person, 3 coughs taught, 3000 random groups).
Script: `python/training/whose/burst.mjs`.

Changes: coughs less than 1.2 s apart are one burst and get one decision from their average
fingerprint; limits are stricter (nearest/second > 0.8 = not sure, distance > 1.4 = not sure); if one
cough in a burst clearly sounds like a different person, the burst is "not sure".

| | Right | Wrong | Not sure | Stranger given a name | Mixed burst given one name |
|---|---|---|---|---|---|
| 1 person taught, old | 100% | 0% | 0% | 99% | - |
| 1 person taught, new | 94% | 0% | 6% | 30% | - |
| 2 people, old (single coughs) | 83% | 4% | 14% | 56-59% | 70% |
| 2 people, new | 85% | 1% | 14% | 29% | 15% |
| 3 people, old | 74% | 5% | 21% | 45-47% | 65% |
| 3 people, new | 80% | 2% | 19% | 27% | 15% |

Careful: each public clip has its own microphone and room, which makes this easier than a real bedroom.
Do not show these on a slide as proof. The real test is people coughing into the finale mic.

## 23 Dec 2026: count for ONE person (this person / someone else / Not sure)

One person teaches 3 coughs. A burst (coughs < 1.2 s apart) is averaged; distance to the taught
average <= 1.2 = this person, >= 1.5 = someone else, in between = Not sure. 17 ESC-50 recordings,
4000 random tries. Script: `python/training/whose/one_person.mjs`.

| Coughs judged | Own coughs: this person / someone else / not sure | Stranger: this person / someone else / not sure |
|---|---|---|
| Before (nearest person, limit 3.0, 1 person taught) | 100 / 0 / 0 | **99** / 0 / 0 |
| After PR 7 (limit 1.4) | 94 / 0 / 6 | 30 / - / - |
| Now, one cough alone | 74 / 12 / 14 | **8** / 72 / 20 |
| Now, burst of 3 | **87** / 3 / 10 | **12** / 56 / 32 |

If two people cough in the same burst it gets one answer, so people should take turns. Public clips each
have their own mic; the finale mic test (10 own coughs, 20 others) is the real check.
