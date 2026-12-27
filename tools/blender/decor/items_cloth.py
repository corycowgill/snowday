"""mitten, scarf, tophat, beanie, bowtie"""
import math
import numpy as np
from lib import *
from items_toys import fur

TOM, CRM, MAR, SPR = hexc('#e23a28'), hexc('#fbeed8'), hexc('#ffae10'), hexc('#0f6a60')
arclen = lambda P: np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]

def mitten():
    it = Item('mitten'); W = .0062                                  # one stitch
    def cap(P, a, b, ra, rb, zs):
        Q = P * (1, 1, 1 / zs); a, b = np.asarray(a, float), np.asarray(b, float); ab = b - a; t = np.clip(((Q - a) @ ab) / ab.dot(ab), 0, 1); return (np.linalg.norm(Q - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)) * .9
    def sdf(P):
        h = cap(P, (0, .062, 0), (-.003, .133, 0), .0415, .0405, .66); th = cap(P, (.026, .070, .002), (.0635, .122, .004), .0195, .0168, .98); k = .017
        q = np.clip(.5 + .5 * (th - h) / k, 0, 1); return th * (1 - q) + h * q - k * q * (1 - q)
    def proj(P):
        for _ in range(7):
            d = sdf(P); g = np.stack([(sdf(P + e) - sdf(P - e)) / 4e-4 for e in np.eye(3) * 2e-4], -1); P = P - g * (d / np.maximum((g * g).sum(-1), .2))[..., None] * .9
        return P
    puff = lambda P: P + (.0011 * noise(P, 75, 2) + .0016 * noise(P, 30, 5))[..., None] * unit(P - A(0, .09, 0))
    m, n = 36, 46; t = np.linspace(0, 1, m); a = np.arange(n) / n * TAU; e = np.clip((t - .62) / .38, 0, 1) * math.pi / 2
    y = np.where(t < .62, .036 + .097 * t / .62, .133 + .0405 * np.sin(e)); r = np.where(t < .62, .041, .0405 * np.cos(e)) + 1e-4
    Q = proj(np.stack([np.sin(a) * r[:, None] - .003 * t[:, None], np.repeat(y[:, None], n, 1), np.cos(a) * r[:, None] * .66], 2))
    it.grid(puff(Q), 'knit', True, uv=(9, 1), W=arclen(Q[:, 0]) / (W * 3.1), col=TOM)
    pth = spline([(.018, .062, .002), (.038, .086, .003), (.0585, .115, .004)], 16); T, N, Bn = frames(pth); q = np.linspace(0, math.pi / 2, 8)[1:]
    pp = np.vstack([pth, pth[-1] + T[-1] * .0168 * np.sin(q)[:, None]]); rr = np.r_[np.linspace(.0195, .0168, 16), .0168 * np.cos(q) + 1e-4]; N = np.vstack([N, np.repeat(N[-1:], 7, 0)]); Bn = np.vstack([Bn, np.repeat(Bn[-1:], 7, 0)]); b = np.arange(26) / 26 * TAU
    P = proj(pp[:, None] + (N[:, None] * np.sin(b)[None, :, None] + Bn[:, None] * np.cos(b)[None, :, None]) * rr[:, None, None]); it.grid(puff(P), 'knit', True, uv=(4, 1), W=np.linspace(0, 5, len(P)), col=TOM)
    nr = 26; n = nr * 4; a = np.arange(n) / n * TAU; rib = np.abs(np.cos(a * nr / 2)) ** .6                       # ribbed cuff with rolled lip
    pr = fillet([(.0265, -.024), (.0335, -.026), (.0352, -.014), (.0338, .012), (.0350, .032), (.0372, .041), (.0330, .048)], [0, .004, .01, .01, .006, .004, 0], 3); yk = pr[4:, 1]; yn = sharp(yk, yk, (-.012, .002, .012, .024)); pr = np.vstack([pr[:4], np.stack([np.interp(yn, yk, pr[4:, 0]), yn], 1)]); r = pr[:, :1] + .0026 * rib[None] - .0012
    P = np.stack([np.sin(a) * r, np.repeat(pr[:, 1:], n, 1) + .0012 * np.sin(a * 3), np.cos(a) * r * .72], 2); s = pr[:, 1]; stripe = ((s > -.012) & (s < .002)) | ((s > .012) & (s < .024))
    it.grid(P, 'knit', True, uv=(nr / 4, 1), W=(s + .03) / (W * 3.1), col=np.where(stripe[:, None], CRM, TOM * .96), flip=False)
    it.grid(np.stack([P[0], P[0] * (.93, 1, .93) + (0, .010, 0), P[0] * (.90, 1, .90) + (0, .05, 0)]), 'knit', True, uv=(6, 3), col=TOM * .5, flip=True)
    c = A(.036, -.020, 0); g = spline([c, c + (.016, .016, .004), c + (.020, .000, .006), c + (.006, -.008, .003)], 16); it.tube(g, .0017, 'yarn', 6, W=np.linspace(0, 4, 16), col=CRM); return [it]

def scarf():
    """head-ball centre is the origin. Lower ball default: radius 0.32, centre 0.49 below"""
    it = Item('scarf'); CY, CR = -.49, .32; W = .0100
    def stripes(s): return np.array([TOM, TOM, CRM, TOM, TOM, MAR, SPR, MAR])[np.floor(np.asarray(s) / .0335 + .001).astype(int) % 8]     # s in metres along the knitting
    def roll(R0, y0, rb, rv, tilt, phase, m=28, n=21, off=0.):
        th = np.linspace(0, TAU, m + 1); th = sharp(th, th * R0 + off, np.arange(60) * .0335); m = len(th) - 1; a = np.arange(n) / n * TAU; sh = (m + 1, n); st, ct = np.sin(th)[:, None], np.cos(th)[:, None]
        f = 1 + .13 * np.sin(3 * a[None] + phase + 1.2 * np.sin(th * 2)[:, None]) + .075 * np.sin(7 * a[None] + 2 + 1.5 * np.sin(th * 3 + phase)[:, None]) + .05 * noise(np.stack([np.broadcast_to(st, sh), np.broadcast_to(ct, sh), np.broadcast_to(np.cos(a), sh)], 2), 2.4, 3)
        r = R0 + rb * np.cos(a)[None] * f + .004 * np.sin(th * 3 + phase)[:, None]; y = y0 + rv * np.sin(a)[None] * f + (tilt * np.cos(th - .6) + .004 * np.sin(th * 5))[:, None]
        s = th * R0 + off; it.grid(np.stack([st * r, y, ct * r], 2), 'knit', True, uv=(5, 1), W=s / (W * 3.0), col=stripes(s))
    roll(.171, -.196, .030, .030, .004, .3); roll(.176, -.164, .029, .026, .014, 2.1, off=.13)
    ka = .52; M = rot((0, 1, 0), ka); m, n = 20, 18; t = np.linspace(0, TAU, m + 1); t = sharp(t, t * .055 + .055, np.arange(20) * .0335); a = np.arange(n) / n * TAU; c = A(0, -.184, .176); P = []      # knot: tight loop over both rolls
    for q in t:
        o = A(0, math.cos(q), math.sin(q)); wd = .030 + .006 * math.cos(q * 2) + .003 * math.sin(q * 3); base = c + o * (0, .0565, .0445); pl = 1 + .16 * np.cos(4 * a + 1.0 * math.sin(q))
        P.append(base + np.cos(a)[:, None] * A(wd, 0, 0) + (np.sin(a) * .0125 * pl)[:, None] * o)
    s = t * .055; it.grid(np.array(P) @ M.T, 'knit', True, uv=(4, 1), W=s / (W * 3.0), col=stripes(s + .055))
    def tail(az0, az1, L, lift, seed, m=22):
        """slab hugging the lower ball: arc length from the neck, polar angle from its pole"""
        t = np.linspace(0, 1, m); t = sharp(t, t * L + .03 * seed, np.arange(40) * .0335); hw = np.interp(t, [0, .16, .36, 1], [.018, .026, .042, .046]); u = np.linspace(-1, 1, 11); ui = u[::-1][1:-1]
        sec = np.concatenate([np.stack([u, 1 - np.abs(u) ** 6], 1), np.stack([ui, -(1 - np.abs(ui) ** 6)], 1)]); ph0 = .430
        def pos(t, x, h):                                          # x metres across, h metres above the ball
            ph = ph0 + t * L / CR; az = az0 + (az1 - az0) * t ** .8 + x / (CR * np.sin(ph)); r = CR + h; return np.stack([np.sin(ph) * np.sin(az) * r, CY + np.cos(ph) * r, np.sin(ph) * np.cos(az) * r], -1)
        g = np.interp(t, [0, .2, .5, 1], [.0035, .0050, .0030, .0022]); x = sec[None, :, 0] * hw[:, None]
        fold = g[:, None] * np.sin(sec[None, :, 0] * 6.5 + seed + 1.4 * t[:, None]) + .0030 * np.sin(t[:, None] * 13 + seed + sec[None, :, 0] * 1.4)
        P = pos(np.broadcast_to(t[:, None], x.shape), x, lift(t)[:, None] + fold + sec[None, :, 1] * .0058); s = t * L; it.grid(P, 'knit', True, uv=(6, 1), W=s / (W * 3.0), col=stripes(s + .03 * seed), mask=t, cap=(1, 1))
        rng = np.random.default_rng(seed)
        for i in range(9):                                         # fringe: gathered tassels
            x0 = (i / 8 * 2 - 1) * hw[-1] * .92; h0 = lift(np.array([1.]))[0] + .0022 * math.sin(x0 / hw[-1] * 6.5 + seed + 1.4) + .0030 * math.sin(13 + seed + x0 / hw[-1] * 1.4)
            it.ball(pos(np.array(1 + .005 / L), np.array(x0), np.array(h0)), .0056, 'yarn', 7, 5, col=CRM, mask=1.)
            for j in range(3):
                q = np.linspace(0, 1, 5); dx = rng.normal(0, .0045) * q + (j - 1) * .0032 * np.sin(q * 2.2); ln = rng.uniform(.034, .046)
                p = pos(1 + (.004 + q * ln) / L, x0 + dx, h0 + (j % 2 - .5) * .003 + .001 * np.sin(q * 5 + i)); it.tube(p, np.linspace(.0026, .0021, 5), 'yarn', 4, W=np.linspace(0, 3, 5), col=CRM * rng.uniform(.93, 1.), mask=1.)
    tail(ka - .11, ka - .20, .315, lambda t: .0125 + .022 * np.clip(1 - t / .16, 0, 1) ** 1.6, 1); tail(ka + .13, ka + .50, .220, lambda t: .0140 + .022 * np.clip(1 - t / .22, 0, 1) ** 1.6, 2)
    return [it]

def snowcap(it, c, r, h, seed, n=40, m=12, ax=(1, 1), M=None):
    """a soft little drift that sinks into what it lies on"""
    k = np.linspace(0, 1, m); a = np.arange(n) / n * TAU; D = np.stack([np.sin(a), 0 * a, np.cos(a)], 1); edge = 1 + .22 * noise(D, 1.5, seed) + .10 * noise(D, 4, seed + 1)
    P = k[:, None, None] * edge[None, :, None] * D[None] * (r * ax[0], 0, r * ax[1]); y = h * (1 - k ** 2.6) ** .7; y[-1] = -.002
    P[..., 1] = y[:, None] * (1 + .35 * noise(P, 38, seed)) + .10 * h * noise(P, 130, seed + 2) * (k[:, None] < .97); P = P if M is None else P @ M.T; it.grid(P + np.asarray(c, float), 'snow', True, uv=(4, 1), col='#fdf6f0', flip=True)

def tophat():
    it = Item('tophat'); FE = hexc('#2a2036'); y0 = -.036; H = .205; rad = lambda t: .1130 - .0045 * (1 - 4 * (t - .5) ** 2) + .014 * t ** 2.2
    wall = [(rad(q), y0 + .006 + q * H) for q in np.linspace(0, 1, 26)]; r1, yt = wall[-1]
    pr = [(.1060, y0 - .004), (.1085, y0 - .0065)] + [(x, y0 - .0065) for x in np.linspace(.12, .190, 9)] + [(.2020, y0 - .0050), (.2045, y0 + .0005), (.2010, y0 + .0055)] + [(x, y0 + .0050) for x in np.linspace(.192, .122, 9)] + [(wall[0][0] + .002, y0 + .0065)] + wall[1:]
    pr = np.array(pr + [(r1 - .003, yt + .007), (r1 - .012, yt + .0095)] + [(x, yt + .0088) for x in np.linspace(.098, .0005, 9)]); n = 64
    def deform(P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]; r = np.hypot(x, z); th = np.arctan2(x, z); b = np.clip((r - .118) / .086, 0, 1) * (y < y0 + .02); k = np.clip((y - y0) / H, 0, 1.1) * (r < .135); Q = P.copy()
        Q[..., 1] += b ** 1.5 * (.030 * (.5 - .5 * np.cos(2 * th)) - .012 * (.5 + .5 * np.cos(2 * th)) + .004 * np.sin(3 * th + 1) + .004 * np.sin(7 * th))
        Q[..., 0] += .016 * k ** 2; Q[..., 1] -= .09 * x * k ** 2                                          # knocked over to one side
        d = np.exp(-(((th - .75 + math.pi) % TAU - math.pi) / .42) ** 2 - ((k - .72) / .15) ** 2) * (r > .06); Q[..., 0] -= np.sin(th) * d * .019; Q[..., 2] -= np.cos(th) * d * .019
        Q[..., 1] -= np.exp(-((x + .045) / .050) ** 2 - ((z - .040) / .045) ** 2) * (k > .97) * .020
        w = .0022 * noise(P, 26, 4) * (r > .06) + .0010 * np.sin(k * 26 + 2 * np.sin(th * 2)) * (k > .1); return Q + w[..., None] * np.stack([np.sin(th), 0 * th, np.cos(th)], -1)
    a = np.arange(n) / n * TAU; P = deform(np.stack([pr[:, :1] * np.sin(a), np.repeat(pr[:, 1:], n, 1), pr[:, :1] * np.cos(a)], 2)); r = pr[:, 0]
    top = ((pr[:, 1] > y0 + .003) & (r > .115) & (pr[:, 1] < y0 + .02)) | (pr[:, 1] > yt + .004); mk = top[:, None] * np.clip(.30 + .62 * noise(P, 17, 7) + .15 * noise(P, 60, 8), 0, 1)
    mk = np.maximum(mk, .8 * (~top & (r < .135) & (pr[:, 1] > y0 + .02))[:, None] * np.clip(-.30 + .55 * noise(P, 26, 9), 0, 1))
    it.grid(P, 'felt', True, uv=(9, 1), W=arclen(pr) / .085, col=FE * (1 + .10 * noise(P, 30, 2))[..., None], mask=mk)
    it.revolve(np.array([(.1060, y0 - .004), (.1050, y0 + .02), (.100, y0 + .05), (.0005, y0 + .055)]), 'felt', 40, uv=(8, 3), col='#3a1a2a', flip=True)
    q = np.linspace(0, 1, 9); yy = y0 + .010 + q * .040; rr = np.array([rad((v - y0 - .006) / H) for v in yy]) + .0042 * np.sin(math.pi * np.clip(q, .06, .94)) ** .3                  # satin band with pulled creases
    cr = .0011 * np.sin(q[:, None] * 15 + 2.2 * np.sin(a * 2)[None] + a[None]) * (np.abs(q - .5) < .49)[:, None]; it.grid(deform(np.stack([np.sin(a) * (rr[:, None] + cr), np.repeat(yy[:, None], n, 1), np.cos(a) * (rr[:, None] + cr)], 2)), 'satin', True, uv=(16, 1), col='#e8392a', flip=False)
    dp = lambda *p: deform(np.array([[p]], float))[0, 0]; ba = -.62; s0 = dp(math.sin(ba) * .118, y0 + .030, math.cos(ba) * .118); o = unit(A(math.sin(ba), .05, math.cos(ba))); sd = unit(np.cross(A(0, 1, 0), o)); B = np.stack([sd, np.cross(o, sd), o], 1)
    it.at(B, s0)                                                             # side bow, holly on top of it
    for s in (-1, 1): bow_lobe(it, s, .040, .019, 'satin', '#e8392a', .8, m=14, n=20)
    it.ball((0, 0, .007), (.0085, .0125, .0075), 'satin', 14, 10, col='#e8392a')
    for ang, L_ in ((.45, .046), (-.55, .042), (1.75, .036)): holly(it, A(0, .004, .013), A(math.sin(ang), math.cos(ang), .28), L_)
    for p in ((-.005, .004, .019), (.006, .002, .0195), (.0005, .012, .0185)): it.ball(p, .0060, 'gloss', 14, 10, col='#ff3a24')
    it.end(); snowcap(it, dp(.030, yt + .0088, -.018) - (0, .001, 0), .072, .0135, 5, ax=(1, .85), M=rot((0, 0, 1), -.09))
    for th, rr_, sz in ((2.3, .158, .036), (.55, .160, .030), (-2.1, .160, .040), (-.1, .165, .020)): snowcap(it, dp(math.sin(th) * rr_, y0 + .005, math.cos(th) * rr_) - (0, .001, 0), sz, .0095, int(th * 10) + 40, 26, 8, ax=(1.25, .75), M=rot((0, 1, 0), th))
    return [it]

def holly(it, p, d, L):
    d = unit(d); w = unit(np.cross(d, A(0, 0, 1))); nn = np.cross(w, d); nn = nn if nn[2] > 0 else -nn; t = np.linspace(0, 1, 25); sp = np.abs(((t * 4) % 1) * 2 - 1); half = L * .26 * np.sin(np.clip(t, .02, .985) * math.pi) ** .7 * (.62 + .75 * sp ** 2.2); u = np.linspace(-1, 1, 7)
    P = p + t[:, None, None] * d * L + (u * half[:, None])[..., None] * w + (np.abs(u) ** 1.3 * half[:, None] * .45 + (np.abs(u) ** 3) * (sp ** 3)[:, None] * .0022 - (t[:, None] ** 2) * L * .10)[..., None] * nn
    c = mix(np.broadcast_to(hexc('#1c7a3c'), P.shape), hexc('#9ccf6a'), np.broadcast_to(np.exp(-(u / .16) ** 2) * .8, P.shape[:2])); it.grid(P, 'leaf', col=c, uv=(.5, .5), flip=False)

def bow_lobe(it, s, L, H, mat, col, tile=1., m=22, n=30, uvs=None):
    """puffed loop of ribbon along +-x, lying in xy, bulging in z"""
    t = np.linspace(0, 1, m); hh = H * np.interp(t, [0, .12, .45, .8, 1], [.38, .52, .86, 1.0, .985]); dz = .42 * H * np.sin(np.clip(t * .93 + .07, 0, 1) * math.pi) ** .55 + .0012; a = np.arange(n) / n * TAU
    se = lambda v: np.sign(v) * np.abs(v) ** .75; yy, zz = se(np.cos(a)), se(np.sin(a)); pl = np.exp(-t * 2.2)[:, None]
    z = dz[:, None] * zz[None] * (1 + .28 * pl * np.cos(yy * 9)) + .0016 * pl * np.cos(yy * 14); x = s * (t[:, None] * L + .004 * np.cos(yy * 2.0) * t[:, None] - .003 * np.abs(yy) * t[:, None])
    it.grid(np.stack([np.broadcast_to(x, z.shape), hh[:, None] * yy + .06 * H * t[:, None], z], 2), mat, True, uv=uvs or (2 * tile, tile), col=col, cap=(0, 1))

def beanie():
    it = Item('beanie'); m = 17; nr = 36; n = nr * 3; a = np.arange(n) / n * TAU; D = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
    pr = spline([(.1960, -.098), (.2010, -.066), (.2005, -.030), (.1870, .008), (.1560, .042), (.1080, .066), (.0560, .078), (.0180, .081), (.0010, .081)], 60); L = arclen(pr); Ls = sharp(np.linspace(0, L[-1], m), np.linspace(0, L[-1], m), (.082, .098, .104, .128, .134, .150)); pr = np.stack([np.interp(Ls, L, pr[:, j]) for j in (0, 1)], 1); L = Ls; m = len(L); k = L / L[-1]
    ridge = (np.abs(np.cos(a * nr / 2)) ** .7 - .5)[None] * .0034 * (1 - .4 * sstep(.6, 1, k))[:, None]; gather = (np.abs(np.cos(a * 4)) ** .5 - .6)[None] * .013 * (sstep(.45, .85, k) * sstep(1.02, .9, k))[:, None]
    r = pr[:, :1] + ridge + gather + .004 * noise(np.stack([np.broadcast_to(D[:, 0], (m, n)), np.repeat(pr[:, 1:] * 5, n, 1), np.broadcast_to(D[:, 2], (m, n))], 2), 2.1, 4); lean = sstep(.4, 1, k)[:, None]
    P = np.stack([D[:, 0] * r + .012 * lean, np.repeat(pr[:, 1:], n, 1) + gather * .5, D[:, 2] * r - .010 * lean], 2); c = np.broadcast_to(SPR, (m, 3)).copy()
    for lo, hi, q in ((.082, .098, CRM), (.104, .128, MAR), (.134, .150, CRM)): c[(L > lo) & (L < hi)] = q
    it.grid(P, 'knit', True, uv=(nr / 2, 1), W=L / .0235, col=c, flip=False)
    cp = fillet([(.1900, -.100), (.1985, -.110), (.2125, -.108), (.2180, -.094), (.2175, -.060), (.2130, -.049), (.2040, -.048)], [0, .006, .008, .012, .008, .006, 0], 2); q = np.arange(nr * 4) / (nr * 4) * TAU; rib = np.abs(np.cos(q * nr / 2)) ** .55; K = len(cp)
    r = cp[:, :1] + (rib[None] - .55) * .0066 * np.interp(np.arange(K), [0, 3, K - 4, K - 1], [.2, 1, 1, .2])[:, None]; P2 = np.stack([np.sin(q) * r, cp[:, 1:] + .0030 * np.sin(q * 3 + 1) + .0016 * np.sin(q * 7), np.cos(q) * r], 2)
    it.grid(P2, 'knit', True, uv=(nr / 2, 1), W=arclen(cp) / .0235, col=CRM, flip=False)
    it.grid(np.stack([P2[0], P2[0] * (.985, 1, .985) + (0, .02, 0), P2[0] * (.93, 1, .93) + (0, .06, 0), P2[0] * (.72, 1, .72) + (0, .115, 0), P2[0] * (.36, 1, .36) + (0, .150, 0), P2[0] * (.01, 1, .01) + (0, .158, 0)]), 'knit', True, uv=(20, 6), col=SPR * .5, flip=True)
    pc = A(.014, .120, -.012); it.ball(pc, .036, 'fuzz', 20, 12, col='#d07800'); fur(it, pc, (.045, .042, .045), 420, .026, '#c87000', '#ffc640', 9, r0=.0020, r1=.0036, bend=.26)
    return [it]

def bowtie():
    """local x across, y up, z out  ->  model x, z, y"""
    it = Item('bowtie'); it.at(np.array([[-1., 0, 0], [0, 0, 1], [0, 1, 0]]), A(0, .013, 0))
    for s in (-1, 1): bow_lobe(it, s, .082, .042, 'bow', MAR, m=26, n=36, uvs=(2.4, 1.05))
    m, n = 22, 24; q = np.linspace(-1, 1, m); a = np.arange(n) / n * TAU; w = .0135 + .0040 * q ** 2; pl = 1 + .06 * np.cos(a * 6)
    it.grid(np.stack([np.sin(a)[None] * w[:, None] * pl, np.repeat((q * .0185)[:, None], n, 1), np.cos(a)[None] * (.0150 * np.sqrt(np.clip(1.06 - q ** 4, 0, 1)))[:, None] * pl], 2), 'bow', True, uv=(1.2, .6), col=MAR, cap=(1, 1))
    for s in (-1, 1):
        x = np.linspace(.050, .135, 10); az = x / .135; hdr = np.stack([s * np.sin(az) * .135, 0 * x, np.cos(az) * .135 - .135], 1)
        it.tube(hdr, .0110, 'satin', 12, up=(0, 1, 0), sect=lambda a, i: (np.cos(a) * .22, np.sin(a)), col='#0f6a60', uv=(1, 4))
    it.end(); return [it]
