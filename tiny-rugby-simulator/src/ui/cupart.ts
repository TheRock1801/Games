import type { Gfx } from '../engine/gfx';
import type { Career } from '../career/types';
import { userFixture } from '../career/career';
import { drawFlag } from './cupflags';
import { C } from './ui';

export const MINT = '#58E6CB', SUN = '#FFD46A', NIGHT = '#0B2636', SEA = '#134555';
export const CUP_STAGES = ['Pool match 1', 'Pool match 2', 'Pool match 3', 'Last 16', 'Quarter-final', 'Semi-final', 'Final'];

// Keep the stage of a match even when its result has already advanced the saved round.
export function cupStage(c: Career) {
  const comp = c.comps.world!, index = comp.groups.findIndex(g => g.includes(c.teamId));
  return comp.done ? 'Champions' : comp.r < 3 ? `Pool ${'ABCDEF'[index]}   ·   ${comp.r + 1} / 3` : CUP_STAGES[comp.r];
}

export function cupNext(c: Career) {
  const comp = c.comps.world!, next = userFixture(c);
  if (comp.done) return 'World champions   ·   ' + c.teams[comp.champion].name;
  if (!next) return 'Eliminated   ·   ' + CUP_STAGES[comp.r] + ' next';
  const opponent = c.teams[next.h === c.teamId ? next.a : next.h].name;
  return (next.stage ? CUP_STAGES[comp.r] : 'Pool match ' + (comp.r + 1)) + '   v   ' + opponent;
}

// Original pixel trophy. Two flared gold blades cradle a blue globe with an oval seam.
export function drawCup(g: Gfx, cx: number, top: number, height: number) {
  const k = height / 36;
  const box = (x: number, y: number, w: number, h: number, col: string) =>
    g.rect(cx + x * k, top + y * k, w * k, h * k, col);
  const light = '#FFF5BC', shade = '#BE601B', gold = '#FFAB2B';
  if (height < 22) {
    box(-13, 4, 26, 6, SUN); box(-10, 10, 20, 6, gold); box(-7, 16, 14, 5, SUN);
    box(-3, 21, 6, 8, gold); box(-10, 29, 20, 5, SUN);
    box(-15, 7, 3, 8, SUN); box(12, 7, 3, 8, SUN);
    return;
  }
  for (let y = -9; y <= 9; y++) {
    const w = Math.round(Math.sqrt(90 - y * y));
    box(-w, y + 9, w * 2, 1, '#106692');
    box(-w, y + 9, Math.ceil(w * 1.55), 1, '#19ABA9');
    if (Math.abs(y) === 5 || y === 0) box(-w, y + 9, w * 2, 1, '#77F5D4');
    for (const u of [-0.52, 0.48]) box(Math.round(w * u), y + 9, 1, 1, '#77F5D4');
  }
  // Stepped diagonal rugby ball against the meridians.
  for (let i = -5; i <= 5; i++) {
    const w = 1 + Math.floor((5 - Math.abs(i)) * 0.69), x = Math.round(-i * 0.7);
    box(x - w, 9 + i, w * 2, 1, NIGHT);
    if (w > 1) box(x - w + 1, 9 + i, w * 2 - 2, 1, light);
    if (Math.abs(i) <= 2) box(x - (i % 2 ? 0 : 1), 9 + i, i % 2 ? 1 : 2, 1, shade);
  }
  for (let i = 0; i < 20; i++) {
    const a = i / 19, w = 3 + Math.round(12 * (1 - a * a * (3 - 2 * a)));
    const inner = Math.max(0, w - 3 - Math.round(a * 4));
    box(-w, 5 + i, w - inner, 1, gold); box(-w, 5 + i, 1.5, 1, light);
    box(inner, 5 + i, w - inner, 1, shade); box(inner, 5 + i, w - inner - 1, 1, SUN);
  }
  box(-3, 25, 6, 5, shade); box(-3, 25, 4, 5, SUN); box(-3, 25, 1, 5, light);
  box(-6, 29, 12, 2, gold); box(-8, 31, 16, 4, '#703826'); box(-9, 31, 18, 1, light);
  box(-5, 32, 10, 2, SUN); box(-10, 35, 20, 1, gold);
}

// A seven-stop path, including the three pool fixtures. Never colour future
// matches as wins when the player is watching the rest of the draw.
export function cupPath(g: Gfx, c: Career, x: number, y: number, width: number) {
  const comp = c.comps.world!, stride = width / 7;
  ['P1', 'P2', 'P3', 'R16', 'QF', 'SF', 'FINAL'].forEach((s, i) => {
    const f = comp.rounds[i]?.find(q => q.a === c.teamId || q.h === c.teamId);
    const on = !!f && !f.played && i === comp.r;
    const win = f?.played && (f.h === c.teamId ? f.hs > f.as : f.as > f.hs);
    const col = on ? SUN : win ? MINT : f?.played ? f.hs === f.as ? C.dim : '#FF7887' : SEA;
    g.rect(x + i * stride, y, stride - 2, 2, col);
    g.label(s, x + (i + 0.5) * stride - 1, y + 3.5, 6, on || f?.played ? col : C.dim, { align: 1, bold: true });
  });
}

export function cupFinal(g: Gfx, c: Career, time: number) {
  const comp = c.comps.world!, team = c.teams[comp.champion], final = comp.rounds[comp.rounds.length - 1][0];
  const you = team.id === c.teamId;
  g.card(8, 38, 304, 92, NIGHT);
  for (let i = 0; i < 40; i++) {
    const x = 14 + i * 71 % 291, y = 40 + ((i * 43 + time * (13 + i % 7)) % 84);
    if (x < 97 || x > 288) g.rect(x, y, 1.5, 2.5, [MINT, SUN, C.ink][i % 3], 0.8);
  }
  drawCup(g, 55, 46, 76);
  g.label(you ? 'YOU ARE WORLD CHAMPIONS' : 'WORLD CHAMPIONS', 200, 47, 10, SUN, { align: 1, bold: true });
  drawFlag(g, team.id, 189, 62, 22, 14);
  const s = team.name.toUpperCase(), sz = Math.min(16, 16 * 193 / Math.max(1, g.tw(s, 16, { display: true })));
  g.label(s, 200, 79, sz, C.ink, { align: 1, display: true });
  g.label(`${c.teams[final.h].name}   ${final.hs} - ${final.as}   ${c.teams[final.a].name}`, 200, 104, 8, MINT, { align: 1, bold: true });
  g.label('FINAL   /   ' + c.year, 200, 117, 6.5, C.dim, { align: 1, bold: true });
}
