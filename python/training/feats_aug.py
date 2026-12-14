"""Noisy copies of the TRAINING clips (coughs AND non-coughs), so the brain learns coughs inside
fan, rain, traffic, machine and crowd-like noise. Only training clips and training-fold noises are used."""
import sys, pickle, numpy as np, pandas as pd
from feats import clip_vectors, load
part = int(sys.argv[1]); rng = np.random.default_rng(100 + part)
meta = pd.read_csv('../esc50/meta.csv'); sel = pd.read_csv('../coughvid/selected_val.csv')
NOISE = ['rain', 'sea_waves', 'crackling_fire', 'crickets', 'wind', 'pouring_water', 'washing_machine', 'vacuum_cleaner',
         'clock_tick', 'engine', 'train', 'airplane', 'helicopter', 'water_drops', 'insects', 'toilet_flush', 'keyboard_typing', 'footsteps']
noises = meta[(meta.fold <= 3) & meta.category.isin(NOISE)].filename.tolist()
def noise_like(n):
    kind = rng.integers(4)
    if kind == 0:                                   # rumble / fan
        z = np.convolve(rng.normal(0, 1, n), np.ones(8) / 8, 'same')
    elif kind == 1:                                 # hiss
        z = rng.normal(0, 1, n)
    else:                                           # real noise recording
        z, sr = load('../esc50/wav/' + noises[rng.integers(len(noises))])
        z = np.interp(np.arange(n) * sr / 16000 % len(z), np.arange(len(z)), z)
    return z / (np.sqrt(np.mean(z ** 2)) + 1e-9)
def noisy(x, sr):
    x = np.interp(np.arange(int(len(x) * 16000 / sr)) * sr / 16000, np.arange(len(x)), x)
    peak = np.sqrt(np.mean(x ** 2)) + 1e-9
    return x + noise_like(len(x)) * peak * 10 ** (-rng.uniform(-3, 15) / 20), 16000
jobs = [('esc', r.filename, '../esc50/wav/' + r.filename) for _, r in meta[meta.fold <= 3].iterrows()]
jobs += [('cv', r.uuid, '../coughvid/wav16/' + r.file.rsplit('.', 1)[0] + '.wav') for _, r in sel[(sel.split == 'train') & ~sel.val].iterrows()]
out = {}
for src, key, path in jobs[part::2]:
    try:
        x, sr = load(path); out[(src, key)] = np.array(clip_vectors(*noisy(x, sr)), np.float32)
    except Exception as e: pass
pickle.dump(out, open(f'feats_aug_{part}.pkl', 'wb')); print('done')
