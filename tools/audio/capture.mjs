/**
 * Render harness cases through the real graph in Chrome (OfflineAudioContext), measure with ffmpeg, draw spectrograms.
 *   node tools/audio/capture.mjs [filter] [--samples] [--nolimiter]     output: shots/audio/<case>.{wav,png}
 */
import { chromium } from 'playwright';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2), filter = args.find((a) => !a.startsWith('--')) ?? '', samples = args.includes('--samples');
const out = 'shots/audio'; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true });
let code = 0;
try {
  const p = await b.newPage();
  p.on('pageerror', (e) => { code = 1; console.log('PAGEERROR', e.stack ?? e); });
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text()); });
  await p.goto(`http://127.0.0.1:5173/dev/audio.html${args.includes('--nolimiter') ? '?nolimiter' : ''}`);
  await p.waitForFunction('window.audioTools', null, { timeout: 30000 });
  const names = (await p.evaluate((s) => window.audioTools[s ? 'samples' : 'cases'], samples)).filter((n) => new RegExp(filter).test(n));
  console.log('case'.padEnd(20), 'LUFS-I  maxM   maxS   LRA   dBTP  | silence>0.5s, clipped, nan | info');
  for (const n of names) {
    const { pcm, info } = await p.evaluate(([n, s]) => window.audioTools[s ? 'sample' : 'render'](n), [n, samples]);
    const raw = Buffer.from(pcm, 'base64'), f = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
    let clipped = 0, nan = 0;
    for (const v of f) { if (!Number.isFinite(v)) nan++; else if (Math.abs(v) >= 0.999) clipped++; }
    const wav = `${out}/${samples ? 'smp-' : ''}${n}.wav`, hdr = Buffer.alloc(44);
    hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + raw.length, 4); hdr.write('WAVEfmt ', 8); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(3, 20); hdr.writeUInt16LE(2, 22);
    hdr.writeUInt32LE(48000, 24); hdr.writeUInt32LE(384000, 28); hdr.writeUInt16LE(8, 32); hdr.writeUInt16LE(32, 34); hdr.write('data', 36); hdr.writeUInt32LE(raw.length, 40);
    writeFileSync(wav, Buffer.concat([hdr, raw]));
    const e = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', wav, '-af', 'silencedetect=n=-60dB:d=0.5,ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    const max = (k) => Math.max(...[...e.matchAll(new RegExp(` ${k}:\\s*(-?[\\d.]+)`, 'g'))].map((m) => +m[1])).toFixed(1);
    const sum = e.slice(e.lastIndexOf('Summary:')), get = (r) => (sum.match(r)?.[1] ?? '-').padStart(6);
    const gaps = (e.match(/silence_start/g) ?? []).length;
    console.log(n.padEnd(20), get(/I:\s+(-?[\d.]+)/), max('M').padStart(6), max('S').padStart(6), get(/LRA:\s+([\d.]+)/), get(/Peak:\s+(-?[\d.inf]+)/), ' |', gaps, clipped, nan, '|', JSON.stringify(info));
    if (!samples) process.stdout.write(execFileSync('python', ['tools/audio/analyse.py', n], { encoding: 'utf8' }));
  }
} catch (e) { code = 1; console.log('FAILED', e); } finally { await b.close(); }
process.exit(code);
