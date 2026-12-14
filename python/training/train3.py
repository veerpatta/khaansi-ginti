import pickle, json, sys, numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
labels = open('yamnet_labels.txt').read().splitlines()
KEEP = ['Cough', 'Throat clearing', 'Sneeze', 'Sniff', 'Breathing', 'Snoring', 'Gasp', 'Pant', 'Snort',
        'Wheeze', 'Laughter', 'Crying, sobbing', 'Baby cry, infant cry', 'Hiccup', 'Burping, eructation',
        'Clapping', 'Knock', 'Vehicle', 'Rain', 'Water']
IDX = [labels.index(k) for k in KEEP]
esc = pickle.load(open('feats_esc.pkl', 'rb')); cv = pickle.load(open('feats_cv.pkl', 'rb'))
meta = pd.read_csv('../esc50/meta.csv'); sel = pd.read_csv('../coughvid/selected.csv')
rng = np.random.default_rng(9); sel['val'] = (sel.split == 'train') & (rng.random(len(sel)) < 0.15)
sel.to_csv('../coughvid/selected_val.csv', index=False)
def f(v): return np.log(v[:, IDX] + 1e-3)
X, y, w = [], [], []
def add(v, lab, weight):
    if len(v): X.append(f(v)); y.append(np.full(len(v), lab)); w.append(np.full(len(v), weight / len(v)))
for _, r in meta[meta.fold <= 3].iterrows(): add(esc[r.filename], int(r.category == 'coughing'), 3.0 if r.category == 'coughing' else 1.0)
for _, r in sel[(sel.split == 'train') & ~sel.val].iterrows(): add(cv[r.uuid], int(r.label), 1.0)
aug = {**pickle.load(open('feats_aug_0.pkl', 'rb')), **pickle.load(open('feats_aug_1.pkl', 'rb'))}
lab_esc = dict(zip(meta.filename, meta.category == 'coughing')); lab_cv = dict(zip(sel.uuid, sel.label))
for (src, key), v in aug.items():                      # noisy copies of the same training clips
    lab = int(lab_esc[key]) if src == 'esc' else int(lab_cv[key])
    add(v, lab, (3.0 if lab else 1.0) if src == 'esc' else 1.0)
X, y, w = np.vstack(X), np.concatenate(y), np.concatenate(w)
w = w * np.where(y == 1, 1 / w[y == 1].sum(), 1 / w[y == 0].sum()) * len(y)
m = LogisticRegression(C=float(sys.argv[1]) if len(sys.argv) > 1 else 1.0, max_iter=5000).fit(X, y, sample_weight=w)
for k, c in sorted(zip(KEEP, m.coef_[0]), key=lambda t: -t[1]): print(f'{k:22s} {c:+.2f}')
json.dump({'about': 'Khaansi Ginti learned cough score. score = 1/(1+e^-(bias + sum(weight * ln(yamnet_score + 0.001)))). '
           'Trained 14 Dec 2026 on COUGHVID (CC BY 4.0, expert-checked) + ESC-50 folds 1-3 (CC BY-NC 3.0), each also with a noisy copy (fan, rain, traffic, machines).',
           'bias': round(float(m.intercept_[0]), 4),
           'weights': {k: round(float(c), 4) for k, c in zip(KEEP, m.coef_[0])}}, open('learned_cough_ear.json', 'w'), indent=1)
