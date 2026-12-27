"""Render every sample, pack two sprites and write the manifest.
    python tools/audio/build.py [--wav]      (--wav also leaves uncompressed sprites in shots/audio)
Outputs public/audio/{sfx,music}.ogg and src/audio/bank.json."""
import json
import subprocess
import sys
import wave
import zlib
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

import instruments as I
import sfx_snow as S
import sfx_things as T
from dsp import SR, fade, kloud, level, n, trim

ROOT = Path(__file__).resolve().parents[2]
PAD = .06        # loops carry this much wrapped audio on both sides, so codec smear never lands on the seam
GAP = .03


def spec():
    """(bank, name, variant index, function, args, options)"""
    out = []

    def many(name, count, fn, *a, **o):
        for i in range(count):
            out.append(('sfx', name, i, fn, a, o))

    def each(name, fn, args, **o):
        for i, a in enumerate(args):
            out.append(('sfx', name, i, fn, (a,), o))

    for k, c in (('dry', 7), ('deep', 5), ('wet', 6), ('ice', 5), ('bare', 5)):
        many('foot_' + k, c, S.footstep, k)
    for i in range(6):
        out.append(('sfx', 'squeak', i, S.stick_slip, (.13 + .02 * (i % 3), 640 + 55 * i, 820 + 70 * i), {}))
    for k in ('dry', 'pack', 'wet'):
        many('roll_' + k, 1, S.roll_loop, k, loop=5.0)
    many('rumble', 1, S.rumble_loop, loop=5.0)
    many('pat_soft', 5, S.pat, False)
    many('pat_firm', 5, S.pat, True)
    many('scoop', 4, S.scoop)
    many('smear', 4, S.smear)
    many('lift', 4, T.lift_creak)
    many('lift_fail', 2, T.lift_fail)
    many('whump_s', 3, S.whump, False)
    many('whump_l', 3, S.whump, True)
    for k in ('snow', 'wood', 'ice'):
        many('hit_' + k, 3, S.impact, k)
    for lv, c in ((0, 6), (1, 5), (2, 3)):
        many(f'crack{lv}', c, S.crack, lv)
    for i in range(4):
        out.append(('sfx', 'groan', i, S.groan, (.55 + .12 * i, 120 + 18 * i, 78 + 14 * i), {}))
    many('crumble', 3, S.crumble)
    many('chunk', 7, S.chunk)
    many('slide', 3, S.slide)
    many('slump', 3, S.slump)
    many('collapse', 2, S.collapse, win=.4)
    each('comic', T.comic_tail, range(3))
    each('drip', S.drip, [620, 760, 900, 1080, 1290, 1540, 1850, 2200])
    many('plop', 4, S.plop)
    for k, c in (('wood', 3), ('cloth', 3), ('plastic', 2), ('stone', 4), ('button', 4), ('carrot', 1), ('rubber', 1), ('lights', 1), ('umbrella', 1)):
        many('deco_' + k, c, T.deco, k)
    each('pickup', T.pickup, range(3))
    many('fell', 3, T.fell)
    many('ui_move', 4, T.ui_move)
    many('ui_select', 2, T.press_stud)
    many('ui_back', 2, T.zipper, .15, False, True)
    many('zip_close', 1, T.zipper, .62, True)
    many('zip_open', 1, T.zipper, .55, False)
    many('splat', 2, T.splat)
    many('splat_slide', 1, T.splat_slide)
    many('frost', 1, T.frost)
    many('fwip', 2, T.fwip)
    many('shutter', 1, T.shutter)
    each('star', T.star, range(3))
    many('wind', 1, T.wind_loop, loop=14.0)
    many('gust', 2, T.gust, win=.4)
    many('trickle', 1, T.trickle_loop, loop=9.0)
    each('bird', T.bird, range(6))

    def inst(name, fn, notes, **o):
        for m in notes:
            out.append(('music', name, m, fn, (m,), {'root': m, **o}))

    inst('glock', I.glock, range(72, 101, 4), win=.4)
    inst('kalimba', I.kalimba, range(53, 90, 3), win=.4)
    inst('bass', I.bass, range(27, 52, 3), win=.4)
    inst('clarinet', I.clarinet, range(50, 90, 3), win=.4)
    inst('accordion', I.accordion, range(48, 79, 3), win=.4)
    inst('pizz', I.pizz, range(41, 84, 3))
    inst('stacc', I.stacc, range(41, 84, 3))
    inst('horn', I.horn, range(48, 85, 4), win=.4)
    for name, c, fn, a in (('kick', 2, I.kick, ()), ('tap', 4, I.brush_tap, ()), ('swirl', 3, I.brush_swirl, ()), ('snap', 4, I.finger_snap, ()),
                           ('clap', 3, I.clap, ()), ('shaker', 4, I.shaker, ()), ('tick_hi', 2, I.tick, (1180,)), ('tick_lo', 2, I.tick, (830,)),
                           ('sleigh', 4, I.sleigh, ()), ('tom', 2, I.tom, ()), ('swell', 1, I.swell, ())):
        for i in range(c):
            out.append(('music', name, i, fn, a, {}))
    return out


def render(job):
    bank, name, i, fn, args, o = job
    rng = np.random.default_rng(zlib.crc32(f'{name}/{i}'.encode()))
    x = np.asarray(fn(rng, *args), float)
    if o.get('loop'):
        x = level(x, -20, -1.5, .4)
        p = n(PAD)
        x = np.concatenate([x[-p:], x, x[:p]])
    else:
        x = fade(trim(x), .0006, .02)
        x = level(x, -20 if bank == 'music' else -17, -1.5, o.get('win', .1))
    assert np.all(np.isfinite(x)), name
    return x.astype(np.float32)


def write_wav(path, x):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        d = np.random.default_rng(1).uniform(-.5, .5, len(x))
        w.writeframes((np.clip(x, -1, 1) * 32767 + d).astype('<i2').tobytes())


def main():
    jobs = [j for j in spec() if j[3] is not None]
    with ProcessPoolExecutor(4) as ex:
        res = list(ex.map(render, jobs, chunksize=4))
    manifest = {'rate': SR, 'sfx': {}, 'music': {}}
    print(f"{'name':14s} var   sec   peak  loud100ms")
    for bank in ('sfx', 'music'):
        parts, pos = [np.zeros(n(.05))], n(.05)
        for (b, name, i, _f, _a, o), x in zip(jobs, res):
            if b != bank:
                continue
            e = {'t': round(pos / SR, 6), 'd': round(len(x) / SR, 6)}
            if o.get('loop'):
                e = {'t': round(pos / SR + PAD, 6), 'd': o['loop']}
            if 'root' in o:
                e['m'] = o['root']
            manifest[bank].setdefault(name, []).append(e)
            parts += [x, np.zeros(n(GAP))]
            pos += len(x) + n(GAP)
            print(f'{name:14s} {i:3d} {len(x) / SR:5.2f} {20 * np.log10(np.max(np.abs(x))):6.1f} {kloud(x):6.1f}')
        sprite = np.concatenate(parts)
        wav = ROOT / 'shots' / 'audio' / f'{bank}.wav'
        write_wav(wav, sprite)
        ogg = ROOT / 'public' / 'audio' / f'{bank}.ogg'
        ogg.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', str(wav), '-c:a', 'libopus', '-b:a', '96k', '-application', 'audio', str(ogg)], check=True)
        if '--wav' not in sys.argv:
            wav.unlink()
        print(f'== {bank}: {len(sprite) / SR:.1f} s, {ogg.stat().st_size / 1e6:.2f} MB')
    (ROOT / 'src' / 'audio').mkdir(parents=True, exist_ok=True)
    (ROOT / 'src' / 'audio' / 'bank.json').write_text(json.dumps(manifest, separators=(',', ':')))


if __name__ == '__main__':
    main()
