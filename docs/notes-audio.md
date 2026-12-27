# Audio notes

**Nobody has listened to this.** It was checked with meters and spectrograms only. Ten minutes of human ears should come before release:
open `/dev/audio.html`, click a case. Most likely to need taste adjustments: clarinet and accordion tone, birds, the comic tails, footstep level.

## How it works
- `tools/audio/build.py` synthesises every sample (Python, numpy/scipy, seeded) into `public/audio/{sfx,music}.ogg` (Opus, 4.7 MB) and `src/audio/bank.json`. No recordings, no downloads.
  Snow is a cloud of short noise grains with power-law loudness; thumps are mostly low noise. Loops carry 60 ms of wrapped audio at both ends, so the codec cannot click at the seam.
- `index.ts` lifecycle. `mixer.ts` buses, reverbs, ducking. `voices.ts` 36-strip one-shot pool, 26 active at most, low priority stolen first. `sfx.ts` event to sound. `loops.ts` rolling, wind, birds, strain, stability creaks.
  `score.ts` the tune, `arrange.ts` one bar of parts, `music.ts` look-ahead sequencer (1 s) with seven layer faders.
- Music is played live from note samples, not from stems, so tempo and orchestration can follow the game. Build: 18 eight-bar sections with changing soloists, 5 min or more before repeating.
  Thaw, late hour and low stability raise `urgency`: 104 to 124 bpm, less swing, clock, shaker, strings.
- Master: compressor 2:1, then `public/audio/limiter.js` (AudioWorklet, 4 ms look-ahead, -2.7 dBFS ceiling). Without a secure context (plain http on a LAN) a compressor stands in, with extra headroom.

## What the game must do
- Call `unlock()` on a user gesture; calling it again is fine. Before that, and while suspended, events are dropped rather than queued.
- `listenerYaw` drives left/right. Without it sounds stay centred. `stability` is ignored until a `stacked` event with index 1 or more.
- `resultsShown` should come within 0.45 s of phase `results`. Without it, a survival collapse means modest music and anything else means win.
- `transition` events drive the wipe sounds. Until the first one arrives, wipes are guessed from phase changes.
- `footstep` and `packed` carry no wetness, so wetness is estimated from the day, not from the cell underfoot.

## Measured (default settings: music 0.6, sfx 0.8)
Rendered through the real graph in Chrome's OfflineAudioContext, measured with ffmpeg ebur128.

| Case | LUFS-I | max momentary | dBTP |
|---|---|---|---|
| title / day select | -20.6 / -21.8 | -17.1 / -17.4 | -7.2 |
| build early / full / thaw | -20.4 / -20.1 / -19.7 | -17.4 | -5.0 |
| build, 330 s | -20.5 | -17.4 | -4.8 |
| decorate | -20.7 | -17.3 | -5.9 |
| survival | -19.9 | -18.4 | -5.8 |
| results win / modest | -19.7 / -21.9 | -15.7 / -17.4 | -5.9 |
| footsteps (snow) | -22 to -24 | -21 to -23 | -7.0 |
| rolling, small to 120 kg | -20.5 to -20.9 | -17 | -3.8 |
| collapse | -19.9 | -14.0 | -3.0 |
| everything at once, volumes at 1 | -12.0 | -10.9 | -1.7 |

Footsteps sit below the music in loudness on purpose; their energy is at 1-8 kHz where the music is sparse.

## Tools
- `node tools/audio/capture.mjs [regex] [--samples] [--nolimiter]` renders, measures, writes `shots/audio/*.png`.
- `node tools/audio/live.mjs` tests a real AudioContext: unlock, suspend, stall, mute, cost per frame.
- `python tools/audio/build.py --wav`, then `sheet.py` (sample contact sheet) or `analyse.py --tuning`.
