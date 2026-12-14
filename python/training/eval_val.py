import sys, numpy as np, pandas as pd, soundfile as sf
sys.path.insert(0, sys.argv[1]); import khaansi_brain as B
which = sys.argv[2]                     # val or test
meta = pd.read_csv('../esc50/meta.csv'); sel = pd.read_csv('../coughvid/selected_val.csv')
esc = meta[meta.fold == (4 if which == 'val' else 5)]
cv = sel[sel.val] if which == 'val' else sel[sel.split == 'test']
def load(p):
    x, sr = sf.read(p); return (x.mean(1) if x.ndim > 1 else x), sr
clips = [(load('../esc50/wav/' + r.filename), r.category == 'coughing', 'esc:' + r.category) for _, r in esc.iterrows()]
clips += [(load('../coughvid/wav16/' + r.file.rsplit('.', 1)[0] + '.wav'), r.label == 1, 'cv:' + r.src) for _, r in cv.iterrows()]
if len(sys.argv) > 6:                                  # noisy version of every clip
    rng = np.random.default_rng(42); NZ = ['rain', 'wind', 'washing_machine', 'vacuum_cleaner', 'engine', 'crickets', 'train', 'airplane']
    nz = meta[(meta.fold == (4 if which == 'val' else 5)) & meta.category.isin(NZ)].filename.tolist()
    def mix(x, sr):
        z, zs = load('../esc50/wav/' + nz[rng.integers(len(nz))])
        z = np.interp(np.arange(len(x)) * zs / sr % len(z), np.arange(len(z)), z)
        return x + z / (np.sqrt(np.mean(z**2)) + 1e-9) * np.sqrt(np.mean(x**2)) * 10 ** (-float(sys.argv[6]) / 20), sr
    clips = [(mix(*xs), c, g) for xs, c, g in clips]
grid = [(a, b) for a in [float(v) for v in sys.argv[3].split(',')] for b in [float(v) for v in sys.argv[4].split(',')]]
for a, b in grid:
    B.AI_SAYS_COUGH, B.AI_SAYS_COUGH_ALONE = a, b
    rows = [(c, B.count_coughs(x, sr)['coughs'], g) for (x, sr), c, g in clips]
    df = pd.DataFrame(rows, columns=['cough', 'n', 'g'])
    rec = (df[df.cough].n > 0).mean(); fa = (df[~df.cough].n > 0).mean()
    esc_nc = df[(~df.cough) & df.g.str.startswith('esc')]
    night = esc_nc[esc_nc.g.isin(['esc:sneezing', 'esc:breathing', 'esc:snoring', 'esc:laughing', 'esc:crying_baby'])]
    print(f'around>={a} alone>={b}: coughs found {rec:.3f}  false alarms {fa:.3f}  (ESC non-cough {(esc_nc.n>0).mean():.3f}, night sounds {(night.n>0).mean():.3f})', flush=True)
