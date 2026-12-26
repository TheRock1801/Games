import { Gfx, W } from '../engine/gfx';
import type { Game } from '../engine/game';
import { sfx } from '../engine/audio';

// Colours and fonts come from the theme (src/theme.ts).
import { C, PITCH } from '../theme';
export { C, PITCH };
export type Rect = [number, number, number, number];
export const inRect = (p: { x: number; y: number }, r: Rect) => p.x >= r[0] && p.x < r[0] + r[2] && p.y >= r[1] && p.y < r[1] + r[3];

function rgb(hex: string) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function lum(hex: string) { const [r, g, b] = rgb(hex); return (r * 0.299 + g * 0.587 + b * 0.114) / 255; }
export const inkOn = (hex: string) => (lum(hex) > 0.6 ? C.dark : C.ink);
export function colourDist(a: string, b: string) { const p = rgb(a), q = rgb(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }

// Game text is stored in capitals in places (commentary, season reports). This sets it in ordinary
// title case for reading, leaving short codes like AKL alone.
export function tc(s: string) {
  return s.replace(/[A-Z][A-Z']+/g, w => (w.length <= 3 && !/^(THE|AND|FOR|WON|TRY|OUT|OFF|YOU|TO|OF|IN|AT|BY|ON|A|IS|IT|NO|UP)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase()));
}

// col: fill colour. primary: the one ochre call-to-action on a screen. size: label size.
export function button(game: Game, g: Gfx, x: number, y: number, w: number, h: number, label: string,
  o: { col?: string; off?: boolean; scale?: number; primary?: boolean; size?: number } = {}): boolean {
  const r: Rect = [x, y, w, h];
  const hot = !o.off && game.ptr.down && inRect(game.ptr, r);
  const fill = o.off ? C.panel : hot ? C.ink : o.primary ? C.gold : o.col ?? C.panel2;
  const size = o.size ?? (o.scale && o.scale >= 2 ? 11 : Math.min(8, h * 0.55));
  g.card(x, y + 1, w, h, C.dark, 0.35);
  g.card(x, y, w, h, fill);
  g.label(label, x + w / 2, y + (h - size) / 2 - size * 0.12, size, o.off ? C.dim : hot || o.primary ? C.dark : inkOn(fill), { align: 1, bold: true });
  if (!o.off && game.tap && inRect(game.tap, r)) { game.tap = null; sfx('ui'); return true; }
  return false;
}

// Keep the score centred. Fit each country to its own side, including three-digit scores.
export function scoreLine(g: Gfx, left: string, us: number, them: number, right: string, y: number) {
  const score = `${us} - ${them}`, style = { display: true };
  const gap = g.tw(score, 18, style) / 2 + 8, width = 126 - gap;
  const size = 12 * Math.min(1, width / Math.max(1, g.tw(left, 12, style), g.tw(right, 12, style)));
  g.label(left, W / 2 - gap, y + (18 - size) / 2, size, C.ink, { align: 2, ...style });
  g.label(score, W / 2, y, 18, C.ink, { align: 1, ...style });
  g.label(right, W / 2 + gap, y + (18 - size) / 2, size, C.ink, style);
}

export function topBar(g: Gfx, title: string, right = '', col = C.dark, col2 = C.gold) {
  g.rect(g.left, 0, g.vw, 18, col); g.rect(g.left, 18, g.vw, 1, col2);
  g.label(title, 8, 3, 11, inkOn(col), { display: true });
  if (right) g.label(right, W - 8, 5, 8, inkOn(col), { align: 2 });
}

export const starStr = (n: number) => '★'.repeat(n);

const SKIN = ['#f1c9a5', '#d9a066', '#a8703f', '#6f4a2a'];
const HAIR = ['#5a3d22', '#1a1a1a', '#1a1a1a', '#111111'];
const HAIR2 = ['#c9a25a', '#7a3b1d', '#3b2a1a', '#1a1a1a', '#8a8a8a'];

// ---- Match sprites: players built from pixel maps, so they stay rectangles all the way down. ----
// h hair, s skin, e eye, j jersey, J jersey in shade, k trim, p shorts, w socks, b boots
const HEAD = ['....hhhh....', '...hhhhhh...', '...hhssss...', '...hssses...', '....ssss....'];
const TORSO: Record<string, string[]> = {
  n: ['..jjjjjjjj..', '.jjjkkkkjjj.', '.sjjjjjjjjs.', '.s.jjjjjj.s.', '...JJJJJJ...'],
  a: ['..jjjjjjjj..', '.jjjkkkkjjj.', 'sj.jjjjjjjss', 's..jjjjjj..s', '...JJJJJJ...'],
  b: ['..jjjjjjjj..', 'sjjjkkkkjjj.', 's..jjjjjjjs.', '...jjjjjj.ss', '...JJJJJJ...'],
  pass: ['..jjjjjjjj..', '.jjjkkkkjjss', '...jjjjjjsss', '...jjjjjj...', '...JJJJJJ...'],
  fend: ['..jjjjjjjj..', '.jjjkkkkjjj.', '.s.jjjjjjsss', '.s.jjjjjj...', '...JJJJJJ...'],
};
// A running stride, side on, facing right: contact (front foot strikes), recoil (back heel kicks up),
// passing (knee driven through), flight (both feet off the ground). Arms swing against the legs.
const RUN_ARMS: Record<string, string[]> = {
  A: ['..jjjjjjjj..', '.jjjkkkkjjss', 's.jjjjjjjj..', 's..jjjjjj...', '...JJJJJJ...'],
  B: ['..jjjjjjjj..', 'ssjjkkkkjjj.', '..jjjjjjjjs.', '...jjjjjj..s', '...JJJJJJ...'],
  N: ['..jjjjjjjj..', '.jjjkkkkjjj.', '.sjjjjjjjjs.', '..sjjjjjjs..', '...JJJJJJ...'],
};
// Legs two pixels thick, the far leg a shade darker (P S W B), so it can be seen passing the near one.
// Six frames: near leg forward (strike), near leg planted with the far one coming through behind, the far
// leg swinging past (the legs cross), then the same with the legs swapped.
const RUN_LEGS: Record<string, string[]> = {
  strikeN: ['...pppppp...', '..PPP..ppp..', '..SS....ss..', '.WW......ww.', '.WW......ww.', 'BB.......bbb'],
  plantN: ['...pppppp...', '...PPpppp...', '..SS..ss....', 'WW....ww....', 'WW....ww....', 'B.....bbb...'],
  crossF: ['...pppppp...', '....pppPP...', '....ss.SS...', '....ww..WW..', '....ww..WWB.', '...bbb......'],
  strikeF: ['...pppppp...', '..ppp..PPP..', '..ss....SS..', '.ww......WW.', '.ww......WW.', 'bb.......BBB'],
  plantF: ['...pppppp...', '...ppPPPP...', '..ss..SS....', 'ww....WW....', 'ww....WW....', 'b.....BBB...'],
  crossN: ['...pppppp...', '....PPPpp...', '....SS.ss...', '....WW..ww..', '....WW..wwb.', '...BBB......'],
};
// leaning into the run: the head a pixel ahead of the hips
const HEAD_LEAN = HEAD.map(r => '.' + r.slice(0, -1));
const LEGS: Record<string, string[]> = {
  stand: ['...pppppp...', '...pp..pp...', '...ss..ss...', '...ww..ww...', '...ww..ww...', '..bbb..bbb..'],
  mid: ['...pppppp...', '....pppp....', '....ssss....', '....wwww....', '....wwww....', '....bbbbb...'],
  wide: ['...pppppp...', '..ppp..ppp..', '..ss....ss..', '.ww......ww.', '.ww......wwb', 'bb..........'],
  half: ['...pppppp...', '...ppp.ppp..', '...ss...ss..', '..ww....ww..', '..ww....wwb.', '.bb.........'],
};
// A dive, in three parts: the launch (thrown forward at a slant, arms reaching), the flight (flat out in
// the air, arms past his head), and the slide (on his front on the grass, arms out to ground the ball).
const LAUNCH = ['..........ss..', '.........hhss.', '........hhhs..', '.......hhsse..', '......jjjjss..', '.....jjjkjj...', '....jjjkjjs...', '...jjJJJJ.....', '..pppp........', '.ppss.........', 'sww...........', 'bww...........'];
// (thicker since 2026-12-01: three rows of body, not two)
const DIVE = ['..........hhhh....', '.....jjjjkjhhhss.s', 'bwwssppp jjkjjhsess'.replace(' ', ''), 'bwwsspppjjkjjjsss.', '.....ppJJJJJJ.....'];
const SLIDE = ['...........hh.....', 'bwwsppjjjkjjhhss..', 'bwwsppjjjkjjhsesss', '..s...JJJJJ.......'];
// Low and driving: a tackler hitting at the waist, or a forward bound into a ruck.
const WRAP = ['............', '.......hhh..', '..jjjjjhhss.', '.jjjkkjjsss.', '.jjjjjjjjsss', '.JJjjjj..ss.', '..pppp......', '..pp.pp.....', '.ss...ss....', '.ww...ww....', 'bb....bb....'];
// Going over backwards in the tackle.
const FALL = ['..hhh.........', '.hhsss........', '.hssse........', '..ssjjj.......', '...jjkjjj.....', '...sjjkjjj....', '....sjjjjpp...', '......JJppps..', '........ppssw.', '..........swwb', '...........wbb'];
// On the ground: a whole body, head at one end and boots at the other.
const LIE = ['.hh....s........', 'hhsjjjkjjjppsswb', 'hssjjjkjjjppswwb', '..s.JJJJJJ.pps.b'];
// Getting back up.
const KNEEL = ['....hhhh....', '...hhhhhh...', '...hhssss...', '...hssses...', '....ssss....', '..jjjjjjjj..', '.sjjkkkkjjs.', '.s.jjjjjj.s.', '...pppppp...', '...pps.pps..', '...ww..sww..', '..bbb...bb..'];

type Run = [number, number, number, string]; // x, y, width, palette key
interface Spr { runs: Run[]; w: number; h: number }
function compile(rows: string[]): Spr {
  const runs: Run[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      let n = 1;
      while (x + n < row.length && row[x + n] === ch) n++;
      runs.push([x, y, n, ch]);
      x += n - 1;
    }
  });
  return { runs, w: rows[0].length, h: rows.length };
}
const body = (t: string, l: string) => compile([...HEAD, ...TORSO[t], ...LEGS[l]]);
const stride = (arms: string, legs: string) => compile([...HEAD_LEAN, ...RUN_ARMS[arms], ...RUN_LEGS[legs]]);
// eight frames, two strides: the arms swap over from one stride to the next
// six frames, two strides: the arms swap over from one stride to the next
// the near arm swings against the near leg
const RUN = [stride('B', 'strikeN'), stride('B', 'plantN'), stride('N', 'crossF'), stride('A', 'strikeF'), stride('A', 'plantF'), stride('N', 'crossN')];
// a slight rise as he drives through; no dip (a one-pixel dip read as a judder)
const RUN_BOB = [0, 0, -1, 0, 0, -1];
const SPR: Record<string, Spr> = {
  stand: body('n', 'stand'), pass: body('pass', 'half'), fend: body('fend', 'wide'),
  dive: compile(DIVE), launch: compile(LAUNCH), slide: compile(SLIDE), wrap: compile(WRAP), fall: compile(FALL), lie: compile(LIE), kneel: compile(KNEEL),
};

const shadeMemo = new Map<string, string>();
function shade(hex: string, k = 0.7) {
  const key = hex + k;
  let v = shadeMemo.get(key);
  if (!v) { v = '#' + rgb(hex).map(c => Math.round(c * k).toString(16).padStart(2, '0')).join(''); shadeMemo.set(key, v); }
  return v;
}

export type SpritePose = 'stand' | 'run' | 'pass' | 'fend' | 'launch' | 'dive' | 'slide' | 'wrap' | 'fall' | 'lie' | 'kneel';
// pat: 0 a band across the chest, 1 hoops, 2 plain
export interface Kit { c1: string; c2: string; pat?: number }

// Draws a player with his feet at (fx, fy). face 1 looks right, -1 looks left. k scales the sprite.
export function drawPlayer(g: Gfx, fx: number, fy: number, kit: Kit, skin: number, pose: SpritePose = 'stand', anim = 0, face = 1, k = 1) {
  // Keep a valid animation frame even when a caller supplies a negative phase or stale timestamp.
  const phase = Number.isFinite(anim) ? Math.floor(anim * 1.2) : 0;
  const frame = ((phase % RUN.length) + RUN.length) % RUN.length;
  const sp = pose === 'run' ? RUN[frame] : SPR[pose];
  const flat = pose === 'dive' || pose === 'lie' || pose === 'slide';
  const bob = pose === 'run' ? RUN_BOB[frame] : 0;
  const lift = pose === 'dive' ? 5 : 0; // in the air: his shadow stays on the grass below him
  const x0 = Math.round(fx) - (sp.w / 2) * k, y0 = Math.round(fy) + (1 - sp.h + bob - lift) * k;
  const sk = SKIN[skin & 3];
  const shorts = colourDist(kit.c2, kit.c1) > 90 ? kit.c2 : lum(kit.c1) > 0.5 ? '#22252b' : '#f4f1de';
  const pal: Record<string, string> = {
    h: HAIR[skin & 3], s: sk, e: '#1a1a1a', j: kit.c1, J: shade(kit.c1), k: kit.c2, p: shorts, w: kit.c1, b: '#16181c',
    P: shade(shorts, 0.78), S: shade(sk, 0.78), W: shade(kit.c1, 0.72), B: '#0b0c0f', // the far leg, in shadow
  };
  g.rect(Math.round(fx) - (flat ? 7 : 4) * k, Math.round(fy) + (flat ? 0 : 1) * k, (flat ? 14 : 8) * k, 2 * k, '#000', 0.22);
  const pat = kit.pat ?? 0, hoop: Record<string, string> = { j: kit.c2, J: shade(kit.c2) };
  for (const [x, y, n, ch] of sp.runs) {
    const col = pat === 1 && (y & 1) && hoop[ch] ? hoop[ch] : pat === 2 && ch === 'k' ? kit.c1 : pal[ch];
    g.rect(face > 0 ? x0 + x * k : x0 + (sp.w - x - n) * k, y0 + y * k, n * k, k, col);
  }
}

// The World Championship trophy: an original design for the game (2026-12-02), a two-handled gold cup with a
// silver band on a dark plinth. Drawn centred on cx, standing on y.
const TROPHY = [
  '..GGGGGGGGG..', 'GGGWGGGGGGgGG', 'G.GWGGGGGGg.G', 'G.GWGGGGGGg.G', 'GG.GWGGGGg.GG', '...GGGGGGg...',
  '....GGGGg....', '.....GGg.....', '.....GGg.....', '....GGGGg....', '...DDDDDDD...', '...DSSSSSD...', '...DDDDDDD...',
];
const TROPHY_PAL: Record<string, string> = { G: '#f2c14e', g: '#c9962f', W: '#fff3c4', D: '#22252b', S: '#c3ccd1' };
export function drawTrophy(g: Gfx, cx: number, y: number, k = 1) {
  const w = TROPHY[0].length, h = TROPHY.length, x0 = Math.round(cx - (w * k) / 2), y0 = Math.round(y - h * k);
  TROPHY.forEach((row, r) => { for (let c = 0; c < w; c++) { const ch = row[c]; if (ch !== '.') g.rect(x0 + c * k, y0 + r * k, k, k, TROPHY_PAL[ch]); } });
}
// The tournament's logo: the trophy over WORLD / CHAMPIONSHIP in the game's blocky lettering.
export function drawTournamentLogo(g: Gfx, cx: number, y: number, k = 1) {
  drawTrophy(g, cx, y + 13 * k, k);
  g.pix('WORLD', cx, y + 15 * k, C.ink, k * 0.9, 1);
  g.pix('CHAMPIONSHIP', cx, y + 21 * k, C.gold, k * 0.9, 1);
}

// A match ball seen from the side, centred on (x, y).
export function drawMatchBall(g: Gfx, x: number, y: number, k = 1) {
  x = Math.round(x) - 2 * k; y = Math.round(y) - k;
  const o = '#2b1d12';
  g.rect(x + k, y - k, 3 * k, k, o); g.rect(x + k, y + 3 * k, 3 * k, k, o); g.rect(x - k, y + k, k, k, o); g.rect(x + 5 * k, y + k, k, k, o);
  g.rect(x, y, k, k, o); g.rect(x + 4 * k, y, k, k, o); g.rect(x, y + 2 * k, k, k, o); g.rect(x + 4 * k, y + 2 * k, k, k, o);
  g.rect(x + k, y, 3 * k, 3 * k, '#fffdf2'); g.rect(x, y + k, 5 * k, k, '#fffdf2');
  g.rect(x + 2 * k, y, k, 3 * k, C.red);
}

// Small ball for menus and the place-kick screen.
export function drawBall(g: Gfx, x: number, y: number) { drawMatchBall(g, x + 1, y + 1); }

// A little head-and-shoulders portrait. Every player gets his own from his id: hair, cut and skin.
export function drawFace(g: Gfx, x: number, y: number, size: number, p: { id: number; skin: number }, kit: Kit) {
  const u = size / 10, sk = SKIN[p.skin & 3], style = p.id % 5, hair = HAIR2[(p.id * 7 + p.skin) % (p.skin >= 2 ? 2 : 5) + (p.skin >= 2 ? 3 : 0)] ?? '#1a1a1a';
  const r = (cx: number, cy: number, w: number, h: number, c: string) => g.rect(x + cx * u, y + cy * u, w * u, h * u, c);
  g.card(x, y, size, size, C.blue);
  r(1, 7.5, 8, 2.5, kit.c1); r(4, 7.5, 2, 1, kit.c2);            // shoulders and collar
  r(4, 6.5, 2, 1.5, shade(sk, 0.85));                             // neck
  r(3, 2.5, 4, 4.5, sk); r(2.5, 4, 0.5, 1.5, sk); r(7, 4, 0.5, 1.5, sk); // head and ears
  if (style === 0) { r(3, 1.5, 4, 1.5, hair); }
  else if (style === 1) { r(2.5, 1.2, 5, 2, hair); r(2.5, 3, 0.5, 1, hair); r(7, 3, 0.5, 1, hair); }
  else if (style === 2) { r(3, 1.8, 4, 1, hair); r(3, 5.8, 4, 1.2, hair); r(4, 5.8, 2, 0.5, sk); }
  else if (style === 3) { r(3, 2.2, 4, 0.6, hair); }
  else { r(2.6, 1, 4.8, 2.2, hair); r(2.6, 3, 0.6, 2.4, hair); r(6.8, 3, 0.6, 2.4, hair); }
  r(3.7, 4.2, 0.8, 0.8, '#1a1a1a'); r(5.5, 4.2, 0.8, 0.8, '#1a1a1a'); // eyes
  r(4.2, 5.9, 1.6, 0.4, shade(sk, 0.6));                           // mouth
}

// Kept for older screens: a small standing player with his top-left corner at (x, y).
export function drawMan(g: Gfx, x: number, y: number, c1: string, c2: string, skin: number, anim: number, down = false) {
  drawPlayer(g, x + 4, y + 9, { c1, c2 }, skin, down ? 'lie' : anim ? 'run' : 'stand', anim, 1);
}
