"""Labelled contact sheet of samples: python tools/audio/sheet.py out.png name name:variant ...  (needs build.py --wav first)"""
import json, sys, wave
from pathlib import Path
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
R = Path(__file__).resolve().parents[2]
B = json.loads((R / 'src/audio/bank.json').read_text())
W = {}
def clip(name):
    name, _, v = name.partition(':')
    bank = 'sfx' if name in B['sfx'] else 'music'
    if bank not in W:
        with wave.open(str(R / f'shots/audio/{bank}.wav')) as w: W[bank] = np.frombuffer(w.readframes(w.getnframes()), '<i2') / 32768
    e = B[bank][name][int(v or 0)]
    return W[bank][int(e['t'] * 48000):int((e['t'] + e['d']) * 48000)]
names = sys.argv[2:]; c = 6; r = -(-len(names) // c)
fig, ax = plt.subplots(r * 2, c, figsize=(19, 3.4 * r), squeeze=False, gridspec_kw={'height_ratios': [1, 3] * r})
for a in ax.flat: a.axis('off')
for k, nm in enumerate(names):
    x = clip(nm); w, s = ax[k // c * 2][k % c], ax[k // c * 2 + 1][k % c]
    w.plot(np.arange(len(x)) / 48000, x, lw=.4); w.set_ylim(-1, 1); w.set_xlim(0, len(x) / 48000); w.set_title(f'{nm}  {len(x)/48000:.2f}s', fontsize=9)
    s.axis('on'); s.specgram(np.pad(x, 512), NFFT=1024, Fs=48000, noverlap=896, cmap='magma', vmin=-130, vmax=-40); s.set_yscale('symlog', linthresh=200); s.set_ylim(40, 20000); s.tick_params(labelsize=6)
plt.tight_layout(); plt.savefig(sys.argv[1], dpi=75)
