// Regenerates every icon from the pixel grid below: the web icons (public/icon-192.png, icon-512.png)
// and, if the Android project exists, its launcher icons and splash screens.
// Run: node tools/gen-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';

const ART = [
  '................', '..G..........G..', '..G..........G..', '..G..........G..',
  '..G....WW....G..', '..G...WWWW...G..', '..GGGGGGGGGGGG..', '..G...WWWW...G..',
  '..G....WW....G..', '..G..........G..', '..G..........G..', 'gggggggggggggggg',
  'hhhhhhhhhhhhhhhh', 'gggggggggggggggg', 'hhhhhhhhhhhhhhhh', 'gggggggggggggggg',
];
const COL = { '.': [15, 25, 35], G: [242, 193, 78], W: [244, 241, 222], g: [57, 128, 68], h: [63, 138, 75] };
const N = ART.length;

// The colour at a cell of an infinitely extended version of the art: beyond the edges the sky
// stays sky and the grass keeps its stripes, so the art can be padded for Android's icon mask.
function cell(cx, cy) {
  if (cx >= 0 && cx < N && cy >= 0 && cy < N) return COL[ART[cy][cx]];
  if (cy < 11) return COL['.'];
  return COL[(cy - 11) % 2 ? 'h' : 'g'];
}

function crc(buf) {
  let c = ~0;
  for (const v of buf) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'ascii'); data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
// px(x, y) returns [r, g, b, a].
function png(file, w, h, px) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(px(x, y), y * (w * 4 + 1) + 1 + x * 4);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  writeFileSync(file, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]));
}
const size = f => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

// The art filling a square of side s.
const square = (s, pad = 0) => (x, y) => {
  const span = N + pad * 2;
  return [...cell(Math.floor((x * span) / s) - pad, Math.floor((y * span) / s) - pad), 255];
};

for (const s of [192, 512]) png(new URL('../public/icon-' + s + '.png', import.meta.url), s, s, square(s));

const res = new URL('../android/app/src/main/res/', import.meta.url);
if (existsSync(res)) {
  for (const dir of readdirSync(res)) {
    const d = new URL(dir + '/', res);
    const has = f => existsSync(new URL(f, d));
    if (has('ic_launcher.png')) { const [s] = size(new URL('ic_launcher.png', d)); png(new URL('ic_launcher.png', d), s, s, square(s)); }
    if (has('ic_launcher_round.png')) {
      const [s] = size(new URL('ic_launcher_round.png', d)), sq = square(s);
      png(new URL('ic_launcher_round.png', d), s, s, (x, y) => {
        const r = s / 2, dx = x + 0.5 - r, dy = y + 0.5 - r;
        return dx * dx + dy * dy <= r * r ? sq(x, y) : [0, 0, 0, 0];
      });
    }
    // Adaptive icon: a 108dp layer of which only the middle 66-72dp is sure to be seen,
    // so the 16-cell art sits in the middle 72dp of a 24-cell canvas.
    if (has('ic_launcher_foreground.png')) { const [s] = size(new URL('ic_launcher_foreground.png', d)); png(new URL('ic_launcher_foreground.png', d), s, s, square(s, 4)); }
    // Splash: the art, whole pixels, centred on the dark sky colour.
    if (has('splash.png')) {
      const [w, h] = size(new URL('splash.png', d));
      const k = Math.max(1, Math.floor((Math.min(w, h) * 0.4) / N)), ox = Math.floor((w - k * N) / 2), oy = Math.floor((h - k * N) / 2);
      png(new URL('splash.png', d), w, h, (x, y) => {
        const cx = Math.floor((x - ox) / k), cy = Math.floor((y - oy) / k);
        return [...(cx >= 0 && cx < N && cy >= 0 && cy < N ? COL[ART[cy][cx]] : COL['.']), 255];
      });
    }
  }
  const values = new URL('values/ic_launcher_background.xml', res);
  if (existsSync(values)) writeFileSync(values, readFileSync(values, 'utf8').replace(/#[0-9A-Fa-f]{6}/, '#0F1923'));
}
console.log('icons written');
