// Lays rendered theme previews side by side on one sheet: node tools/colour-sheet.mjs <folder with t4/, t5/ ...>
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
GlobalFonts.registerFromPath('public/fonts/block-700.woff2', 'TTBlock');
const dir = process.argv[2];
const rows = [[4, 'A  Bright blue and orange (current)'], [5, 'B  Night stadium'], [6, 'C  Purple and orange'], [7, 'D  Sunset orange'], [8, 'E  Electric teal']];
const cols = ['title', 'matchcentre', 'ready', 'oppsim'];
const tw = 480, th = Math.round(480 * 720 / 1560), lab = 44, pad = 12;
const c = createCanvas(pad + cols.length * (tw + pad), rows.length * (th + lab + pad) + pad), g = c.getContext('2d');
g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
let y = pad;
for (const [t, name] of rows) {
  g.fillStyle = '#111'; g.font = '30px TTBlock'; g.fillText(name, pad, y + 32);
  y += lab;
  for (let i = 0; i < cols.length; i++) { const im = await loadImage(`${dir}/t${t}/${cols[i]}.png`); g.drawImage(im, pad + i * (tw + pad), y, tw, th); }
  y += th + pad;
}
writeFileSync(`${dir}/colour-options.png`, c.toBuffer('image/png'));
