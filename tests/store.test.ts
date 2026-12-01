// Renders the Google Play listing images into store/: phone screenshots (1920x1080), the 1024x500 feature
// graphic and the 512x512 icon. Run with:   STORE=1 TRS_SAFE=1 npx vitest run tests/store.test.ts
// TRS_SAFE=1 makes the game use its release names (see src/data/safe-names.ts): store images must never
// show the real team names.
import { it } from 'vitest';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { GlobalFonts, createCanvas } from '@napi-rs/canvas';
import { Gfx, W, H, type Ctx } from '../src/engine/gfx';
import { Game, type Store } from '../src/engine/game';
import { TitleScene } from '../src/ui/menus';
import { demo } from '../src/demo';
import { C, PITCH, drawPlayer, drawMatchBall } from '../src/ui/ui';
import { DEFAULT_TUNING, applyTuning } from '../src/config';

const SHOTS: [string, string][] = [
  ['title', '1-title'], ['ready', '2-match'], ['goalaim', '3-conversion'], ['scrumroll', '4-scrum'],
  ['oppsim', '5-defence'], ['squad', '6-squad'], ['training', '7-set-plays'], ['table', '8-standings'],
];

it.skipIf(!process.env.STORE)('store listing images', () => {
  GlobalFonts.registerFromPath('public/fonts/display.woff2', 'TTDisplay');
  GlobalFonts.registerFromPath('public/fonts/sans-600.woff2', 'TTSans');
  GlobalFonts.registerFromPath('public/fonts/sans-700.woff2', 'TTSans');
  GlobalFonts.registerFromPath('public/fonts/block-600.woff2', 'TTBlock');
  GlobalFonts.registerFromPath('public/fonts/block-700.woff2', 'TTBlock');
  applyTuning({ ...DEFAULT_TUNING });
  mkdirSync('store/screenshots', { recursive: true });

  for (const [name, file] of SHOTS) {
    const mem = new Map<string, string>();
    const store: Store = { get: k => mem.get(k) ?? null, set: (k, v) => { mem.set(k, v); }, del: k => { mem.delete(k); } };
    const canvas = createCanvas(1920, 1080), ctx = canvas.getContext('2d'), g = new Gfx(ctx as unknown as Ctx);
    g.resize(1920, 1080);
    const game = new Game(g, store);
    game.go(new TitleScene(game));
    if (name !== 'title') demo(game, name);
    for (let i = 0; i < (name === 'title' ? 40 : 1); i++) game.frame(1 / 30);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1920, 1080);
    game.frame(1 / 30);
    writeFileSync(`store/screenshots/${file}.png`, canvas.toBuffer('image/png'));
  }

  // The feature graphic: the title lettering on the pitch with a move running across it.
  {
    const canvas = createCanvas(1024, 500), ctx = canvas.getContext('2d'), g = new Gfx(ctx as unknown as Ctx);
    g.resize(1024, 500);
    g.rect(g.left, 0, g.vw, H, C.bg);
    for (let i = -3; i < 12; i++) g.rect(i * 40, 104, 40, 52, i % 2 ? PITCH.b : PITCH.a);
    g.rect(g.left, 104, g.vw, 1, C.ink, 0.9); g.rect(g.left, 155, g.vw, 1, C.ink, 0.9);
    const kit = { c1: C.gold, c2: C.dark };
    drawPlayer(g, 70, 140, { c1: C.red, c2: C.ink }, 2, 'run', 1.1, 1, 1.4);
    drawPlayer(g, 130, 122, kit, 1, 'run', 2.3, 1, 1.4);
    drawPlayer(g, 168, 148, kit, 3, 'pass', 0, 1, 1.4);
    drawPlayer(g, 222, 128, kit, 0, 'dive', 0, 1, 1.4);
    drawMatchBall(g, 238, 120, 1.4);
    for (const dx of [-1.2, 0, 1.2]) g.label('LEAGUE', W / 2 + dx + 3, 24, 54, C.dark, { align: 1, display: true });
    for (const dx of [-1.2, 0, 1.2]) g.label('LEAGUE', W / 2 + dx, 21, 54, C.gold, { align: 1, display: true });
    const blocky = (s: string, x: number, y: number, align: 0 | 2) => {
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [2, 2]]) g.pix(s, x + ox, y + oy, C.dark, 3, align);
      g.pix(s, x, y, C.ink, 3, align);
    };
    blocky('TINY', W / 2 - 106, 18, 0); blocky('SIMULATOR', W / 2 + 110, 68, 2);
    writeFileSync('store/feature-graphic.png', canvas.toBuffer('image/png'));
  }
  copyFileSync('public/icon-512.png', 'store/icon-512.png');
});
