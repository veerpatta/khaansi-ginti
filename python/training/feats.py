"""For each clip: run brain v3 steps, take YAMNet 521-score vectors at every sound spot
(timeline windows with sound 4 dB above room + each burst 'alone' window)."""
import sys, json, numpy as np, soundfile as sf
sys.path.insert(0, '..'); import khaansi_brain as B

def scores(clip):
    ear = B.load_ai_ear()
    c = np.zeros(15600, np.float32); p = np.asarray(clip[:15600], np.float32); c[:len(p)] = p
    ear.set_tensor(ear.get_input_details()[0]['index'], c); ear.invoke()
    return ear.get_tensor(ear.get_output_details()[0]['index'])[0].copy()

def clip_vectors(x, sr):
    s = B.clean_sound(B.to_16k(np.asarray(x, float), sr))
    L = B.slice_sound(s)
    if len(L) == 0: return []
    room = B.room_level(L)
    pad = np.concatenate([np.zeros(7800), s, np.zeros(7800)])
    hop = int(16000 * 0.24); vecs = []
    for i in range(0, max(1, len(pad) - 15600 + 1), hop):
        t = i / 16000
        a, b = int(max(0, t - 0.3) / 0.02), int((t + 0.3) / 0.02)
        if len(L[a:b]) and L[a:b].max() >= room + 4:
            vecs.append(scores(pad[i:i + 15600]))
    for st, en in B.find_bursts(L, room):
        a = int(max(0, st * 0.02 - 0.15) * 16000); b = int(min(len(s), ((en + 1) * 0.02 + 0.15) * 16000))
        vecs.append(scores(s[a:b]))
    return vecs

def load(path):
    x, sr = sf.read(path)
    if x.ndim > 1: x = x.mean(1)
    return x, sr
