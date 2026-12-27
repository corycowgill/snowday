"""button, bucket, sunglasses, pipe, umbrella, lights, boots, earmuffs"""
import math
import numpy as np
from lib import *
from items_nature import rope, blade

def circle(c, r, n, ph=0.): a = np.arange(n) / n * TAU + ph; return np.stack([c[0] + np.sin(a) * r, c[1] + np.cos(a) * r], 1)

def button():
    it = Item('button'); R = .030
    prof = fillet([(.0, -.0045), (R * .93, -.0045), (R, -.001), (R, .0050), (R * .90, .0078), (R * .74, .0066), (R * .66, .0026), (R * .645, .0022)], [0, .002, .003, .004, .004, .004, .002, 0], 5)
    it.revolve(prof[1:], 'plastic', 56, uv=(2, 1), flip=False)
    q = .0068; a = np.arange(56) / 56 * TAU
    holes = [circle((x * q, z * q), .0040, 18) for x, z in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
    it.plate([circle((0, 0), R * .645 - .0001, 56)] + holes, .0022, .0001, 'plastic', seg=1, uvs=30)
    b = np.arange(18) / 18 * TAU; t = np.linspace(0, math.pi / 2, 5)
    o = np.r_[.0040 - .0009 * np.sin(t), .0031]; y = np.r_[.0022 - .0009 * (1 - np.cos(t)), -.0042]
    for x, z in ((1, 1), (1, -1), (-1, -1), (-1, 1)):              # rounded hole walls
        P = np.stack([x * q + o[:, None] * np.sin(b), np.repeat(y[:, None], 18, 1), z * q + o[:, None] * np.cos(b)], 2)
        it.grid(P, 'plastic', True, flip=False, col=np.linspace(1, .45, 6)[:, None] * np.ones(3))
    rng = np.random.default_rng(1)
    for (x0, z0, x1, z1), lift in (((-1, -1, 1, 1), .0030), ((-1, 1, 1, -1), .0052)):
        d = unit(A(x1 - x0, 0, z1 - z0)); s = np.cross(d, A(0, 1, 0))
        for k in (-1, 0, 1):                                       # three passes of yarn each way
            off = s * k * .0014
            p = [(x0 * q, -.004, z0 * q), (x0 * q * .97, .0010, z0 * q * .97), (x0 * q * .62, .0022 + lift * .85, z0 * q * .62), (0, .0024 + lift + .0006 * (k == 0), 0),
                 (x1 * q * .62, .0022 + lift * .85, z1 * q * .62), (x1 * q * .97, .0010, z1 * q * .97), (x1 * q, -.004, z1 * q)]
            it.tube(spline([np.array(v) + off * (1 if abs(v[0]) < q * .9 else .55) + rng.normal(0, .00015, 3) for v in p], 22), .00098, 'yarn', 7, W=np.linspace(0, 3, 22), col='#f4e6cd')
    return [it]

def star(n, R, r, rnd=.22):
    p = [(math.sin(i * math.pi / n) * (R if i % 2 == 0 else r), math.cos(i * math.pi / n) * (R if i % 2 == 0 else r)) for i in range(2 * n)]; o = []
    for i in range(2 * n):
        a, b, c = (np.array(p[(i + k) % (2 * n)]) for k in (-1, 0, 1)); s, e = b + (a - b) * rnd, b + (c - b) * rnd
        for t in np.linspace(0, 1, 5): o.append(s * (1 - t) ** 2 + 2 * b * t * (1 - t) + e * t * t)
    return np.array(o)

def bucket():
    it = Item('bucket'); C = '#18b3b0'; y0 = -.050; H = .205; R0, R1 = .137, .100
    rad = lambda y: R0 + (R1 - R0) * (y - y0) / H
    pr = [(R0 - .009, y0 + .004), (R0 - .002, y0 - .001), (R0 + .012, y0 + .001), (R0 + .013, y0 + .012), (rad(y0 + .016) + .003, y0 + .015), (rad(y0 + .034) + .003, y0 + .034), (rad(y0 + .037), y0 + .038),
          (rad(y0 + .150), y0 + .150), (rad(y0 + .153) + .003, y0 + .154), (rad(y0 + .164) + .003, y0 + .164), (rad(y0 + .167), y0 + .168), (R1, y0 + H), (R1 * .84, y0 + H + .001), (R1 * .80, y0 + H - .005), (.03, y0 + H - .004), (.0004, y0 + H - .004)]
    it.revolve(fillet(pr, [0, .004, .006, .006, .003, .003, .003, .003, .003, .003, .003, .013, .004, .004, 0, 0], 2), 'plastic', 64, uv=(4, 3), col=C, flip=False)
    inn = [(R0 - .009, y0 + .004), (R0 - .006, y0 + .02), (R1 - .005, y0 + H - .010), (.0004, y0 + H - .010)]
    it.revolve(fillet(inn, [0, .004, .01, 0], 4), 'plastic', 40, uv=(4, 3), col=hexc(C) * .85, flip=True)
    yc = y0 + .094
    def wrap(a0):
        def f(P):                                                  # plate space: x across, z up, y out
            y = yc + P[..., 2]; a = a0 - P[..., 0] / rad(y); r = rad(y) + P[..., 1]; return np.stack([np.sin(a) * r, y, np.cos(a) * r], -1)
        return f
    it.plate([star(5, .047, .0215)], .0052, .0024, 'plastic', depth=.006, bend=wrap(0), uvs=8, col='#ffb20f')
    it.plate([star(5, .0275, .0125)], .0070, .0014, 'plastic', depth=.003, bend=wrap(0), uvs=8, col='#ffc637')
    for a0 in (2.35, -2.35, math.pi): it.plate([star(5, .026, .012)], .0036, .0018, 'plastic', depth=.004, bend=wrap(a0), uvs=8, col=C)
    b = math.radians(38); e = np.linspace(0, math.pi, 40); X = np.cos(e) * (R0 + .017); E = np.sin(e) ** .8 * .150
    p = np.stack([X, y0 + .024 + E * math.sin(b), -E * math.cos(b)], 1)
    it.tube(p, .0052 + .0022 * np.exp(-((e - math.pi / 2) / .5) ** 6), 'plastic', 10, W=np.linspace(0, 3, 40), col='#ffb20f', up=(0, 1, 1))
    for s in (-1, 1):
        it.at(align(A(s, 0, 0)), (s * (R0 + .004), y0 + .024, 0))
        it.revolve(fillet([(.0145, 0), (.0145, .0065), (.0105, .0085), (.0004, .0085)], [0, .002, .002, 0], 3), 'plastic', 20, col=C, flip=False)
        it.revolve(fillet([(.0085, .008), (.0085, .017), (.006, .020), (.0004, .0205)], [0, .002, .002, 0], 3), 'plastic', 18, col='#ffb20f', flip=False); it.end()
    rng = np.random.default_rng(3)
    for i in range(40):                                            # last summer's sand in the rim groove
        a = rng.random() * TAU if i > 34 else rng.normal(.75, .10); y = y0 + .0375 + abs(rng.normal(0, .0025)); r = rad(y) + .0004
        it.ball((math.sin(a) * r, y, math.cos(a) * r), rng.uniform(.0006, .0016), 'stone', 5, 4, col='#e3c48f')
    return [it]

def sunglasses():
    it = Item('sunglasses'); R = .236; FR = '#241233'
    def onhead(x, h, o): a = x / .226; r = R + o; return np.stack([np.sin(a) * r, np.cos(a) * r - .22, h + 0 * a], -1)
    def outline(s, n=64):                                          # big soft wayfarer, wider at the brow, tipped up outside
        t = np.arange(n) / n * TAU; x = np.sign(np.sin(t)) * np.abs(np.sin(t)) ** .62 * .0460; h = np.sign(np.cos(t)) * np.abs(np.cos(t)) ** .66 * .0390
        x = x * (1 + .13 * h / .039); h = h + (.09 * x + .003 * (x / .0475)) * (h > 0); h[h < 0] *= 1 + .10 * (x[h < 0] / .0475); return s * (x + .0630), h - .002
    for s in (-1, 1):
        x, h = outline(s); n = len(x); tx = np.roll(x, -1) - np.roll(x, 1); th = np.roll(h, -1) - np.roll(h, 1); l = np.hypot(tx, th) + 1e-9; nx, nh = th / l, -tx / l
        if np.sum(nx * (x - x.mean()) + nh * (h - h.mean())) < 0: nx, nh = -nx, -nh
        sec = fillet([(-.0015, 0), (-.0015, .0062), (.0112, .0074), (.0112, -.0074), (-.0015, -.0062), (-.0015, 0)], .0036, 4)[:-1]; brow = 1 + .35 * sstep(0, 1, nh)
        G = np.stack([onhead(x + nx * u * brow, h + nh * u * brow, w + .0015 * sstep(0, 1, nh)) for u, w in sec], 1)      # rows round the lens, cols round the section
        it.grid(np.concatenate([G, G[:1]]), 'gloss', True, uv=(1, 6), col=FR, flip=bool(s < 0))
        k = np.linspace(0.001, 1, 9); cx = s * .0630
        Lg = np.stack([onhead(cx + (x - cx + nx * .001) * q, (h + nh * .001) * q, np.full(n, .0034 * (1 - q * q) - .0010)) for q in k])
        g = np.clip((np.stack([h * q for q in k]) + .040) / .080, 0, 1)
        c = mix(mix(np.broadcast_to(hexc('#ffb43a'), g.shape + (3,)), hexc('#f0386b'), sstep(.12, .55, g)), hexc('#5a2bb8'), sstep(.5, 1, g)); it.grid(Lg, 'lens', True, col=c, flip=bool(s > 0))
        az = np.linspace(.112, .395, 22); hh = .020 - .030 * sstep(.31, .395, az); oo = -.004 + .003 * sstep(.11, .16, az); w = np.interp(az, [.112, .16, .30, .395], [.0098, .0078, .0066, .0090])
        it.tube(onhead(s * az, hh, oo), w, 'gloss', 12, up=(0, 0, 1), col=FR, sect=lambda a, i: (np.cos(a) * .55, np.sin(a)))
        for dx in (.100, .110):                                    # hinge rivets
            q = onhead(np.array(s * dx), np.array(.0225 + (dx - .100) * .1), np.array(.0088)); o = q + A(0, .22, 0); o[2] = 0
            it.at(align(o), q); it.ball((0, 0, 0), (.0024, .0013, .0024), 'metal', 10, 6, col='#f3d9a0'); it.end()
        it.ball(onhead(np.array(s * .0135), np.array(-.013), np.array(-.007)), (.0042, .0060, .0090), 'gloss', 10, 8, col=FR)
    xs = np.linspace(-.0165, .0165, 14)
    it.tube(onhead(xs, .0165 + .004 * np.cos(xs / .0165 * 1.5), np.full(14, .0008)), .0070, 'gloss', 12, up=(0, 0, 1), col=FR, sect=lambda a, i: (np.cos(a) * .95, np.sin(a) * 1.05))
    return [it]

def pipe():
    it = Item('pipe'); s = spline([(0, -.045, .002), (0, 0, .001), (0, .040, -.007), (0, .072, -.016), (0, .098, -.011), (0, .105, .004)], 34); t = np.linspace(0, 1, 34)
    it.tube(s, np.interp(t, [0, .05, .3, .32, .7, 1], [.0050, .0056, .0062, .0062, .0072, .0098]), 'plastic', 14, col=np.where((t < .36)[:, None], hexc('#fff0d8'), hexc('#f2442e')), uv=(1, 3))
    for k in (12, 14):
        it.at(align(s[k + 1] - s[k]), s[k]); it.revolve(fillet([(.005, -.003), (.0088, -.003), (.0088, .003), (.005, .003)], .0018, 3), 'plastic', 20, col='#ffb20f', flip=False); it.end()
    it.at(np.stack([A(1, 0, 0), A(0, 0, 1), A(0, -1, 0)], 1), (0, .105, .012))      # bowl: local +Y -> model +Z
    def flute(P):
        a = np.arctan2(P[..., 0], P[..., 2]); r = np.hypot(P[..., 0], P[..., 2]); y = P[..., 1]
        k = 1 + .045 * np.abs(np.cos(a * 5)) * sstep(-.012, .004, y) * sstep(.042, .030, y) * (r > .0225); return P * np.stack([k, np.ones_like(k), k], -1)
    pr = [(.0004, -.0205), (.012, -.0195), (.0235, -.010), (.0275, .010), (.0265, .034), (.0300, .040), (.0305, .047), (.0265, .0495), (.0225, .046), (.0215, .020), (.0004, .016)]
    it.revolve(fillet(pr, [0, .006, .010, .012, .004, .003, .004, .003, .004, .008, 0], 5), 'plastic', 60, disp=flute, col='#f2442e', uv=(2, 2), flip=False)
    it.revolve(fillet([(.0275, .0395), (.0318, .0405), (.0318, .0465), (.0275, .0475)], .0020, 3), 'plastic', 40, col='#ffb20f', flip=False)
    it.revolve(np.array([(.0220, .0400), (.014, .0408), (.0004, .0412)]), 'gloss', 24, col='#cfeff2', flip=False)
    for i, (x, y, z, r) in enumerate([(-.008, .047, .006, .0125), (.011, .046, -.004, .0105), (-.004, .046, -.012, .0095), (.004, .060, .004, .0115), (.012, .049, .011, .0072), (-.014, .058, -.006, .0068),
                                      (.002, .074, -.005, .0082), (-.015, .044, .014, .0060), (.016, .060, -.009, .0052), (.010, .088, .006, .0058), (-.006, .101, .002, .0040)]):
        it.ball((x, y, z), r, 'bubble', 14, 10, col=mix(hexc('#ffffff'), hexc(['#ffd0ea', '#c8f4ff', '#fff2b8'][i % 3]), np.array(.6)), mask=i / 11)
    it.end(); return [it]

def umbrella():
    """a slice of summer: watermelon canopy"""
    it = Item('umbrella'); R, H, top = .54, .205, .80; nr, nt = 8, 120; BANDS = (.785, .835, .872, .905); r = sharp(np.linspace(.012, 1, 17), np.linspace(.012, 1, 17), BANDS); nq = len(r); a = ((np.arange(24)[:, None] + np.array([0, .30, .315, .685, .70])) / 24 * TAU).ravel()
    SAG = lambda th: 1 - np.abs(((th / TAU * nr) % 1) * 2 - 1) ** 2                                        # 0 on the ribs, 1 mid panel
    def surf(th, q):
        s = SAG(th); rr = q * (1 - .085 * s * q ** 3) * R; y = top - H * q ** 1.75 - .030 * s * q ** 1.4 * (1.25 - q) - .018 * (1 - s) * q ** 6
        return np.stack([np.sin(th) * rr, y + 0 * th, np.cos(th) * rr], -1)
    P = surf(np.broadcast_to(a, (nq, nt)), np.broadcast_to(r[:, None], (nq, nt)))
    q = r[:, None] * np.ones(nt); col = mix(np.broadcast_to(hexc('#f0402f'), P.shape), hexc('#ff6a4a'), .5 * sstep(0, .5, .5 - q))
    for lo, c in zip(BANDS, ('#fbeecb', '#a7d46a', '#1b8a55')): col = mix(col, hexc(c), (q > lo) * 1.)
    col = mix(col, hexc('#0b4f39'), (q > BANDS[3]) * np.isin(np.arange(nt) % 5, (2, 3)) * 1.)
    it.grid(P, 'canopy', True, U=np.r_[a, TAU] / TAU * 24, W=r * 7, col=col, mask=r ** 2, flip=False)
    lo = P[-1]; hem = np.stack([lo, lo * (1.004, 1, 1.004) + (0, -.0045, 0), lo * (.992, 1, .992) + (0, -.0045, 0), lo * (.990, 1, .990) + (0, .002, 0)])
    it.grid(hem, 'canopy', True, col='#0f6b43', mask=1., uv=(24, .1), flip=False)
    f = lambda th, q: surf(np.array(float(th)), np.array(float(q)))
    for ring, (rad, cnt) in enumerate([(.30, 8), (.50, 16), (.68, 24)]):        # appliqued seeds
        for k in range(cnt):
            th = (k + .5 * (ring % 2 == 0) + .25 * (ring > 0)) / cnt * TAU; c = f(th, rad); e = 1e-3; u = unit(f(th, rad + e) - c); w = unit(f(th + e, rad) - c); n_ = np.cross(u, w); n_ = n_ if n_[1] > 0 else -n_
            M = np.stack([w, n_, -u], 1); t = np.arange(11) / 11 * TAU; Lp = np.stack([np.sin(t) * .0105 * (1 - .55 * sstep(-.2, 1, np.cos(t))), np.cos(t) * .0195], 1)
            it.plate([Lp], .0042, .0024, 'canopy', seg=2, depth=0, bend=lambda p, M=M, c=c: p @ M.T + c, col='#2a1420', mask=rad ** 2, uvs=20)
    for k in range(nr):
        th = k / nr * TAU; o = A(math.sin(th), 0, math.cos(th)); qs = np.linspace(.015, .985, 9)
        it.tube(np.array([f(th, q_) - A(0, .0045, 0) for q_ in qs]), .0021, 'metal', 6, col='#d9dbe2', mask=qs ** 2)
        it.ball(f(th, 1.) + o * .003 - A(0, .003, 0), .0062, 'plastic', 10, 7, col='#ffb20f', mask=1.)
        m = f(th, .52) - A(0, .006, 0); it.tube(np.linspace(o * .013 + A(0, .575, 0), m, 5), .0019, 'metal', 6, col='#c4c7d2'); it.ball(m, .0042, 'metal', 8, 6, col='#d9dbe2')
    it.tube(np.array([(0, y, 0) for y in np.linspace(-.115, top + .004, 14)]), .0072, 'metal', 14, col='#e8e4dc', uv=(1, 6))
    it.revolve(fillet([(.0073, .552), (.0145, .554), (.0145, .590), (.0105, .598), (.0073, .600)], .003, 3), 'plastic', 20, col='#ffb20f', flip=False)
    it.revolve(fillet([(.0004, top + .052), (.0040, top + .050), (.0052, top + .022), (.0145, top + .010), (.0200, top - .002), (.012, top - .006)][::-1], [0, .003, .004, .004, .002, 0], 3), 'plastic', 24, col='#ffb20f', flip=False)
    J = spline([(0, -.075, 0), (0, -.115, 0), (0, -.152, 0), (0, -.187, .014), (0, -.196, .040), (0, -.182, .064), (0, -.158, .072)], 40)
    it.tube(J, np.interp(np.linspace(0, 1, 40), [0, .08, .3, 1], [.0098, .0118, .0118, .0125]), 'wood', 16, tile=.1, col='#b8713f', up=(1, 0, 0)); it.ball(J[-1], .0126, 'wood', 14, 8, col='#b8713f')
    it.revolve(fillet([(.0115, -.082), (.0135, -.081), (.0135, -.072), (.0095, -.070)], .002, 3), 'metal', 20, col='#f0c86a', flip=False); return [it]

BULB = ['#ff3b2a', '#ffb000', '#2fd06a', '#2e8dff', '#ff5fa8']
def lights():
    it = Item('lights'); R = .32; m = 230; t = np.linspace(0, 1, m); a = t * TAU * 2; swag = .5 - .5 * np.cos(a * 4.5 + .6)      # two passes, joined into one loop
    lat = -.30 + .50 * (.5 - .5 * np.cos(t * TAU)) - .15 * swag; rr = R + .0050 + .002 * np.sin(a * 23)
    P = np.stack([np.sin(a) * np.cos(lat) * rr, np.sin(lat) * rr, np.cos(a) * np.cos(lat) * rr], 1); T = unit(np.gradient(P, axis=0)); O = unit(P); S = np.cross(T, O)
    for ph in (0, math.pi):                                        # twisted pair
        tw = t * 330 + ph; it.tube(P + (O * np.cos(tw)[:, None] + S * np.sin(tw)[:, None]) * .0023, .0021, 'rubber', 5, col='#14593a', cap=(0, 0), uv=(1, 30))
    N = 25
    for k in range(N):
        i = int((k + .5) / N * m); p, o = P[i], O[i]; dn = unit(A(0, -1, 0) - o * -o[1]); side = np.cross(o, dn)
        d = unit(o * (.42 + .16 * math.sin(k * 2.3)) + dn * (.80 if k % 4 else .55) + side * .30 * math.sin(k * 5.1)); it.at(align(d, o), p + o * .0035)
        it.revolve(fillet([(.0004, -.005), (.0070, -.005), (.0080, .004), (.0082, .015), (.0066, .0165)], [0, .002, .002, .001, 0], 1), 'rubber', 11, col='#17643f', flip=False)
        y = np.linspace(0, 1, 10) ** .9; r = .0130 * np.sin(np.clip(.20 + .80 * y ** .82, 0, 1) * math.pi) ** .72 * (1 - .18 * y); r[-1] = .0003
        it.revolve(np.stack([r, .0150 + y * .0400], 1), 'glow', 13, col=BULB[k % 5], mask=k / N, uv=(1, 1), flip=False); it.end()
    e = P[-1]; p = spline([e, e + (.012, -.03, .004), e + (.020, -.060, .010)], 12); it.tube(p, .0036, 'rubber', 7, col='#14593a')
    it.at(align(p[-1] - p[-2]), p[-1]); it.revolve(fillet([(.0004, -.004), (.0075, -.003), (.0095, .012), (.0095, .022), (.0004, .022)], [0, .002, .003, .002, 0], 3), 'rubber', 14, col='#17643f', flip=False)
    for s in (-1, 1): it.tube(np.array([(s * .0042, .021, 0), (s * .0042, .034, 0)]), .0014, 'metal', 6, col='#e8c878')
    it.end(); return [it]

def boot(it, s):
    """horizontal slices. local: x side, y toe, z up; heel back at y=0"""
    C = '#ffb612'; m, n = 40, 44; t = np.linspace(0, 1, m); a = np.arange(n) / n * TAU; I = lambda x, y: np.interp(t, x, y); K = [0, .10, .22, .34, .46, .56, .68, 1]
    z = I(K, [.010, .018, .036, .054, .066, .078, .100, .190]); front = I(K, [.170, .176, .174, .158, .122, .100, .092, .096])
    back = I([0, .1, .3, .5, .7, 1], [.004, .001, .003, .006, .004, -.004]); w = I([0, .10, .25, .40, .55, .70, 1], [.0385, .0405, .0400, .0375, .0365, .0385, .0440])
    sm = lambda v: np.r_[v[0], np.convolve(v, [.25, .5, .25], 'valid'), v[-1]]
    for _ in range(3): z, front, back, w = map(sm, (z, front, back, w))
    
    def ring(f, b, w, z, o=0.):
        c, h = (f + b) / 2, (f - b) / 2; y = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .86; x = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .86; lg = np.clip((f - b - .10) / .07, 0, 1)
        ww = w * (1 + .10 * lg * np.clip(y, -.2, 1) - .10 * lg * np.exp(-((y + .25) / .3) ** 2)); return np.stack([x * (ww + o) + s * .004 * lg * np.clip(y, 0, 1), c + y * (h + o), z + 0 * y], 1)
    P = np.array([ring(*v) for v in zip(front, back, w, z)]); ank = np.exp(-((t - .60) / .10) ** 2)[:, None]; fr = np.clip(np.cos(a), 0, 1)[None] ** 1.5
    P[..., 1] -= ank * fr * .0045 * np.sin(z * 520)[:, None]; P[..., 0] += .0018 * noise(P, 22, 3); it.grid(P, 'rubber', True, uv=(3, 3), col=C)
    e = P[-1]; c = e.mean(0)
    rim = np.stack([c + (e - c) * k + A(0, 0, dz) for k, dz in ((1.0, -.014), (1.07, -.013), (1.085, -.004), (1.06, .003), (.98, .004), (.93, -.002), (.91, -.022), (.84, -.048), (.70, -.060), (.02, -.062))])
    g = np.array([1, 1, 1, 1, 1, .9, .6, .35, .25, .2])[:, None]; it.grid(rim, 'rubber', True, uv=(3, 1), col=np.vstack([np.broadcast_to(hexc('#fff0d8'), (5, 3)), g[5:] * hexc('#d9862b')]), flip=True)
    S = np.array([ring(front[1], back[1], w[1], zz, o) for o, zz in ((.0, 0), (.0058, .0002), (.0078, .002), (.0078, .0055), (.0058, .0066), (.0076, .0080), (.0074, .0125), (.0060, .0150), (-.001, .0152))]); it.grid(S, 'rubber', True, uv=(4, .4), col='#fff0d8', cap=(1, 0))
    toe = P[3:10]; sel = np.r_[31:44, 0:14]; cc = toe.mean((0, 1)) + A(0, .02, 0)
    it.grid(toe[:, sel] + unit(toe[:, sel] - cc) * np.array([.0002, .0022, .0026, .0026, .0026, .0022, .0002])[:, None, None], 'rubber', uv=(2, .5), col='#f59a00', flip=bool(_inward(toe[:, sel], cc)))
    b, b2 = P[int(m * .80)], P[int(m * .86)]; cb, c2 = b.mean(0), b2.mean(0)
    it.grid(np.stack([b, cb + (b - cb) * 1.035 + A(0, 0, .001), c2 + (b2 - c2) * 1.035 - A(0, 0, .001), b2]), 'rubber', True, uv=(3, .3), col='#f2442e', flip=bool(_inward(P[10:20], P[15].mean(0))))
    for x in (-1, 1):
        L = c + A(x * w[-1] * 1.05, 0, 0)
        it.tube(spline([L + (0, -.011, -.026), L + (x * .0035, -.011, -.006), L + (x * .002, -.009, .010), L + (-x * .001, -.004, .018), L + (-x * .001, .004, .018), L + (x * .002, .009, .010), L + (x * .0035, .011, -.006), L + (0, .011, -.026)], 22), .0046, 'rubber', 8, sect=lambda a, i: (np.cos(a) * .5, np.sin(a)), up=(1, 0, 0), col='#f2442e')
def _inward(G, c): p = G[2, 5]; return np.dot(np.cross(G[2, 6] - p, G[3, 5] - p), p - c) < 0
def boots():
    it = Item('boots'); base = -.062
    it.at(rot((0, 0, 1), -.13), (.052, -.012, base)); boot(it, 1); it.at(rot((0, 0, 1), .22), (-.054, -.006, base)); boot(it, -1); it.end(); return [it]

def fur(it, c, axes, n, L, col0, col1, seed, r0=.0011, r1=.0021, bend=.25, mat='fuzz', M=None, sides=3):
    """chunky yarn strands on an ellipsoid. Dark roots, soft shared normals so it lights like one fluffy volume"""
    rng = np.random.default_rng(seed); M = np.eye(3) if M is None else M; c = np.asarray(c, float); axes = np.asarray(axes, float); V, F, C, N = [], [], [], []; k = 0; dn = A(0, -.12, 0) @ M
    for i in range(n):
        y = 1 - 2 * (i + .5) / n; q = math.sqrt(1 - y * y); a = i * 2.39996; d = unit(A(math.cos(a) * q, y, math.sin(a) * q) + rng.normal(0, .07, 3)); l = L * rng.uniform(.80, 1.10)
        e = unit(unit(d / axes) + rng.normal(0, bend, 3)); f = align(e); p0 = d * axes * .55; p1 = d * axes * .85 + e * l * .45; p2 = p1 + unit(e + rng.normal(0, bend, 3) + dn) * l * .55; tone = rng.uniform(.90, 1.08)
        for p, r, g in ((p0, r0, .0), (p1, r1, .62), (p2, r1 * .85, 1.)):
            for s in range(sides):
                b = s / sides * TAU + i; w = f[:, 0] * math.cos(b) + f[:, 2] * math.sin(b); V.append(M @ (p + w * r) + c); C.append(mix(hexc(col0), hexc(col1), np.array(g)) * tone); N.append(M @ (d * .62 + w * .62 + e * .15))
        V.append(M @ (p2 + e * r1 * .8) + c); C.append(hexc(col1) * tone * 1.06); N.append(M @ d)
        for h in (0, sides): F += [(k + h + s, k + h + sides + s, k + h + sides + (s + 1) % sides, k + h + (s + 1) % sides) for s in range(sides)]
        F += [(k + 2 * sides + s, k + 3 * sides, k + 2 * sides + (s + 1) % sides) for s in range(sides)]; k += 3 * sides + 1
    V = np.array(V); f0 = F[0]; out = np.dot(np.cross(V[f0[1]] - V[f0[0]], V[f0[2]] - V[f0[0]]), V[f0[0]] - V[:sides].mean(0))
    if out < 0: F = [q[::-1] for q in F]
    it.add(V, F, mat, col=np.clip(np.array(C), 0, 1), nrm=np.array(N), vuv=np.zeros((len(V), 2)))

def earmuffs():
    it = Item('earmuffs'); R = .240; se = lambda v, e: np.sign(v) * np.abs(v) ** e; arc = lambda a, r: np.stack([np.sin(a) * r, np.cos(a) * r - .22, 0 * a], 1)
    it.tube(arc(np.linspace(-1.50, 1.50, 48), R), .0125, 'plastic', 12, up=(0, 1, 0), sect=lambda th, i: (se(np.cos(th), .6), se(np.sin(th), .6) * .24), col='#ffb20f', uv=(1, 6))
    it.tube(arc(np.linspace(-.80, .80, 44), R + .001), .0175 + .0012 * np.sin(np.linspace(0, 11 * math.pi, 44)), 'knit', 14, up=(0, 1, 0), sect=lambda th, i: (np.cos(th), np.sin(th) * .55), col='#f2442e', uv=(3, 1), W=np.linspace(0, 11, 44))
    for s in (-1, 1):
        c = A(s * (R - .001), -.232, 0); M = align(A(s, 0, 0), (0, 0, 1)); it.at(M, c + A(s * .020, 0, 0))
        it.revolve(fillet([(.0004, .021), (.020, .020), (.030, .012), (.030, .0), (.026, -.006)][::-1], [0, .004, .006, .005, 0], 4), 'plastic', 32, col='#ffb20f', flip=False)
        it.plate([star(5, .015, .0072)], .0228, .0012, 'plastic', depth=.003, uvs=8, col='#fff0d8'); it.at(M, c); it.ball((0, 0, 0), (.052, .020, .052), 'fuzz', 20, 10, col='#3f9c8c'); it.end()
        fur(it, c, (.060, .024, .060), 310, .024, '#3f9c8c', '#b9f2e2', 3 + s, r0=.0020, r1=.0034, bend=.32, M=M)
        it.ball(A(s * (R + .001), -.196, 0), (.010, .016, .015), 'plastic', 14, 10, col='#ffb20f')
    return [it]
