"""Shared synthesis primitives. Everything is mono float64 at 48 kHz. Deterministic per seed."""
import numpy as np
from scipy import signal

SR = 48000
TAU = 2 * np.pi


def n(sec):
    return int(round(sec * SR))


def t(sec):
    return np.arange(n(sec)) / SR


def db(x):
    return 10 ** (x / 20)


def add(dst, src, at=0.0, g=1.0):
    """Mix src into dst at time `at` (s), clipping to the buffer."""
    i = max(0, int(at * SR))
    m = min(len(src), len(dst) - i)
    if m > 0:
        dst[i:i + m] += src[:m] * g
    return dst


def white(rng, sec):
    return rng.standard_normal(n(sec))


def coloured(rng, sec, slope):
    """Noise with a spectral tilt of `slope` dB/octave (0 white, -3 pink, -6 brown)."""
    m = n(sec)
    X = np.fft.rfft(rng.standard_normal(m))
    f = np.maximum(np.fft.rfftfreq(m, 1 / SR), 20)
    y = np.fft.irfft(X * (f / 1000) ** (slope / 6.02), m)
    return y / (np.std(y) + 1e-12)


def bp(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order, [lo, min(hi, SR * 0.49)], 'band', fs=SR, output='sos'), x)


def lp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, min(f, SR * 0.49), 'low', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, 'high', fs=SR, output='sos'), x)


def reson(x, f, q):
    b, a = signal.iirpeak(f, q, fs=SR)
    return signal.lfilter(b, a, x)


def sweep_filter(x, freqs, q=1.2, kind='bp'):
    """State variable filter with a per-sample cutoff array."""
    y = np.empty_like(x)
    g = np.tan(np.pi * np.minimum(freqs, SR * 0.45) / SR)
    k = 1 / q
    a1 = 1 / (1 + g * (g + k))
    a2 = g * a1
    a3 = g * a2
    s1 = s2 = 0.0
    lowpass = kind == 'lp'
    for i in range(len(x)):
        v3 = x[i] - s2
        v1 = a1[i] * s1 + a2[i] * v3
        v2 = s2 + a2[i] * s1 + a3[i] * v3
        s1 = 2 * v1 - s1
        s2 = 2 * v2 - s2
        y[i] = v2 if lowpass else v1
    return y


def env(sec, pts):
    """Piecewise-linear envelope through [(time, value), ...]."""
    tt = t(sec)
    return np.interp(tt, [p[0] for p in pts], [p[1] for p in pts])


def decay(sec, tau, attack=0.0008):
    tt = t(sec)
    return np.exp(-tt / tau) * np.minimum(1, tt / max(attack, 1e-5))


def modal(sec, partials, attack=0.0005, rng=None):
    """Sum of decaying sines: partials = [(freq, amp, tau), ...]."""
    tt = t(sec)
    y = np.zeros(len(tt))
    for f, a, tau in partials:
        if f < SR * 0.45:
            ph = rng.uniform(0, 0.4) if rng is not None else 0.0
            y += a * np.sin(TAU * f * tt + ph) * np.exp(-tt / tau)
    return y * np.minimum(1, tt / attack)


def phase_osc(freqs):
    return np.sin(TAU * np.cumsum(freqs) / SR)


def thud(rng, sec, f0, f1, tau, noise=0.25, tone=0.45):
    """Damped low thump. Snow and cloth thumps are mostly low noise, with only a hint of falling pitch;
    tone=1 gives a drum. Peak is about 1."""
    tt = t(sec)
    f = f1 + (f0 - f1) * np.exp(-tt / (tau * 0.35))
    y = tone * phase_osc(f) * decay(sec, tau * (0.35 + 0.65 * tone), 0.003)
    if tone < 1:
        b = bp(white(rng, sec + .1), max(30, f1 * .55), f0 * 2.1, 1)[n(.1):n(.1) + len(tt)]
        y += (1 - tone) * b / (np.max(np.abs(b[:n(.04)])) + 1e-9) * decay(sec, tau * .75, 0.004)
    skin = lp(white(rng, sec), f0 * 5) * decay(sec, tau * 0.35, 0.002)
    y += noise * skin / (np.max(np.abs(skin)) + 1e-9)
    return y / (np.max(np.abs(y)) + 1e-9)


def under(y, x, at=0.0, r=1.0):
    """Mix x in relative to how loud y already is: r = peak of x over the typical peak of y's busiest 30 ms."""
    w = n(.03)
    c = np.cumsum(np.concatenate([[0], y ** 2]))
    ref = 2.6 * np.sqrt(np.max(c[w:] - c[:-w]) / w)
    return add(y, x, at, r * ref / (np.max(np.abs(x)) + 1e-9))


class Grains:
    """Snow micro-fracture bank: short noise bursts, each ringing in its own small band."""

    def __init__(self, rng, lo, hi, count=260, dmin=0.0006, dmax=0.006, q=(0.8, 3.0)):
        self.rng = rng
        self.bank = []
        for _ in range(count):
            f = np.exp(rng.uniform(np.log(lo), np.log(hi)))
            tau = np.exp(rng.uniform(np.log(dmin), np.log(dmax)))
            m = max(64, int(tau * 7 * SR))
            x = rng.standard_normal(m) * np.exp(-np.arange(m) / (tau * SR))
            x[:8] *= np.linspace(0, 1, 8)
            y = reson(x, min(f, SR * 0.44), rng.uniform(*q))
            y *= np.hanning(2 * m)[m:] ** 0.5
            self.bank.append(y / (np.sqrt(np.sum(y ** 2)) + 1e-9))

    def cloud(self, sec, rate, alpha=1.6, tail=0.05):
        """rate: function(time)->grains/s. Amplitudes follow a power law, so a few big cracks stand out."""
        rng = self.rng
        out = np.zeros(n(sec + tail))
        tt = np.arange(0, sec, 0.002)
        lam = np.maximum(0, np.array([rate(v) for v in tt])) * 0.002
        counts = rng.poisson(lam)
        for ti, c in zip(tt, counts):
            for _ in range(c):
                g = self.bank[rng.integers(len(self.bank))]
                amp = min((1 - rng.random()) ** (-1 / alpha), 9.0) * rng.choice((-1, 1))
                add(out, g, ti + rng.uniform(0, 0.002), amp)
        return out


def pluck(rng, f, sec, bright=0.5, t60=1.2, pos=0.17, stiff=0.0):
    """Karplus-Strong string: fractional tuning by allpass, loss set from t60."""
    period = SR / f
    m = n(sec)
    s = 0.5 * (1 - bright) + 0.02
    dly = s                       # delay of the one-zero loss filter
    N = int(period - dly - 0.1)
    frac = period - dly - N
    c = (1 - frac) / (1 + frac)
    ex = rng.standard_normal(N)
    ex = lp(np.tile(ex, 3), 800 + 9000 * bright, 1)[N:2 * N]
    k = max(1, int(N * pos))
    ex = ex - np.roll(ex, k)
    ex -= ex.mean()
    g = 10 ** (-3 / (t60 * f))
    buf = ex.copy()
    y = np.empty(m)
    prev = ap_x = ap_y = 0.0
    j = 0
    for i in range(m):
        x = buf[j]
        y[i] = x
        v = g * ((1 - s) * x + s * prev)
        prev = x
        ap = c * v + ap_x - c * ap_y
        ap_x, ap_y = v, ap
        buf[j] = ap
        j = j + 1 if j + 1 < N else 0
    return y / (np.max(np.abs(y)) + 1e-9)


def fade(x, fin=0.001, fout=0.01):
    x = x.copy()
    a, b = max(2, n(fin)), max(2, n(fout))
    x[:a] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, a))
    x[-b:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, b))
    return x


def trim(x, floor_db=-62, pre=0.002):
    """Drop silence at both ends so events are immediate."""
    e = np.abs(x)
    th = e.max() * db(floor_db)
    idx = np.nonzero(e > th)[0]
    if len(idx) == 0:
        return x
    a = np.nonzero(e > e.max() * db(-46))[0][0]
    return x[max(0, a - n(pre)):idx[-1] + 1]


def loopify(x, sec, xf=0.4):
    """Make a seamless loop of `sec` from a longer noise-like signal (equal power crossfade)."""
    m, k = n(sec), n(xf)
    y = x[:m].copy()
    w = np.linspace(0, np.pi / 2, k)
    y[:k] = x[:k] * np.sin(w) + x[m:m + k] * np.cos(w)
    return y


# K weighting (BS.1770, 48 kHz)
_K1 = ([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585])
_K2 = ([1.0, -2.0, 1.0], [1, -1.99004745483398, 0.99007225036621])


def kloud(x, win=0.1):
    """Loudest short window, K weighted, in LUFS-like dB."""
    y = signal.lfilter(*_K2, signal.lfilter(*_K1, np.concatenate([x, np.zeros(n(win))])))
    c = np.cumsum(y ** 2)
    w = n(win)
    return -0.691 + 10 * np.log10(np.max(c[w:] - c[:-w]) / w + 1e-12)


def level(x, target=-17.0, peak=-1.5, win=0.1):
    """Match loudness, tame rare spikes with tanh, never exceed `peak`."""
    x = x - np.mean(x)
    x = x * db(target - kloud(x, win))
    p = db(peak)
    knee = 0.6 * p
    a = np.abs(x)
    over = a > knee
    x[over] = np.sign(x[over]) * (knee + (p - knee) * np.tanh((a[over] - knee) / (p - knee)))
    return x
