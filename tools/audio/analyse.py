"""Pictures and numbers from captured wavs:  python tools/audio/analyse.py [--tuning] case ...
Each case gives shots/audio/<case>.png: waveform, log spectrogram, chroma, 1 s loudness; plus octave balance on stdout."""
import json, sys
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io import wavfile
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
R = Path(__file__).resolve().parents[2]; D = R / 'shots/audio'
def tuning():
    B = json.loads((R / 'src/audio/bank.json').read_text())['music']; sr, x = wavfile.read(D / 'music.wav'); x = x / 32768
    for name, v in B.items():
        if 'm' not in v[0]: continue
        o = []
        for e in v:
            s = x[int((e['t'] + .04) * sr):int((e['t'] + min(e['d'], 1.2)) * sr)]; f = 440 * 2 ** ((e['m'] - 69) / 12); N = 1 << 19
            X = np.abs(np.fft.rfft(s * np.hanning(len(s)), N)); fr = np.fft.rfftfreq(N, 1 / sr); m = (fr > f * .95) & (fr < f * 1.055)
            o.append(1200 * np.log2(fr[m][np.argmax(X[m])] / f))
        print(f'{name:10s} cents off:', ' '.join(f'{c:+.0f}' for c in o))
def case(name):
    sr, x = wavfile.read(D / f'{name}.wav'); m = x.mean(1); dur = len(m) / sr; w = min(1.0, 14 / dur)
    fig, ax = plt.subplots(4, 1, figsize=(19, 11), sharex=True, gridspec_kw={'height_ratios': [1, 4, 1.6, 1]})
    ax[0].plot(np.arange(0, len(m), 16) / sr, m[::16], lw=.3); ax[0].set_ylim(-1, 1); ax[0].set_title(name)
    nf = 4096 if dur > 15 else 2048; hop = max(256, len(m) // 3000)
    f, t, S = signal.stft(m, sr, nperseg=nf, noverlap=nf - hop, nfft=nf * 2); P = 20 * np.log10(np.abs(S) + 1e-9)
    ax[1].pcolormesh(t, f[1:], P[1:], vmin=-100, vmax=-25, cmap='magma', shading='nearest', rasterized=True); ax[1].set_yscale('log'); ax[1].set_ylim(35, 18000)
    f2, t2, C = signal.stft(m, sr, nperseg=8192, noverlap=8192 - 2048); A = np.abs(C) ** 2; ch = np.zeros((12, len(t2)))
    for i, fr in enumerate(f2):
        if 120 < fr < 2200: ch[int(round(69 + 12 * np.log2(fr / 440))) % 12] += A[i]
    ax[2].pcolormesh(t2, range(12), ch / (ch.max(0) + 1e-12), cmap='viridis', shading='nearest'); ax[2].set_yticks(range(12), 'C C# D Eb E F F# G Ab A Bb B'.split(), fontsize=6)
    k = int(.4 * sr); e = np.sqrt(np.convolve(m[::8] ** 2, np.ones(k // 8) / (k // 8), 'same')); ax[3].plot(np.arange(len(e)) * 8 / sr, 20 * np.log10(e + 1e-6)); ax[3].set_ylim(-60, -5); ax[3].grid(alpha=.3)
    plt.tight_layout(); plt.savefig(D / f'{name}.png', dpi=72); plt.close()
    fr, pw = signal.welch(m, sr, nperseg=16384); tot = pw.sum(); c = [63, 125, 250, 500, 1000, 2000, 4000, 8000]
    j = np.abs(np.diff(m)); corr = np.corrcoef(x[:, 0], x[:, 1])[0, 1]
    print(f'{name:20s} octave dB re total:', ' '.join(f'{q}:{10 * np.log10(pw[(fr > q / 1.414) & (fr < q * 1.414)].sum() / tot + 1e-9):.0f}' for q in c), f'| L/R corr {corr:.2f} | max step {j.max():.2f}')
for a in sys.argv[1:]: tuning() if a == '--tuning' else case(a)
