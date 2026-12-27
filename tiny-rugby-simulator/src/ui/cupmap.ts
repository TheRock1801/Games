import { activeComp, activeTeamId, userFixture } from '../career/career';
import { leagueRounds, standings } from '../career/competition';
import type { Career, Comp, Fixture } from '../career/types';
import type { Game, Scene } from '../engine/game';
import { H, type Gfx } from '../engine/gfx';
import { drawCup, MINT as mint, NIGHT as navy, SEA as panel, SUN as gold } from './cupart';
import { drawFlag } from './cupflags';
import { MatchCentreScene, MyCareerScene, stageName } from './menus';
import { button } from './ui';

const ink = '#F6FAF5', dim = '#B0CFD6', teal = '#136458';
const letters = 'ABCDEF';
const centre = { align: 1, bold: true } as const;

// Before the draw, show the seed numbers from advance(), never guesses about who will qualify.
const seeds = [[1, 16], [8, 9], [4, 13], [5, 12], [2, 15], [7, 10], [3, 14], [6, 11]];

function fit(g: Gfx, text: string, width: number, size: number) {
  return size * Math.min(1, width / Math.max(1, g.tw(text, size, { bold: true })));
}

function thirdPlaces(comp: Comp) {
  const ids = comp.groups.map((_, i) => standings(comp, i)[2].id);
  // Rank the six teams as a single group, using the competition's exact tie-breakers.
  return standings({ ...comp, groups: [ids] }, 0);
}

export class CupMapScene implements Scene {
  private pool: number;
  private readonly home: number;
  private path: number;
  private knockouts: boolean;

  constructor(private game: Game) {
    const c = game.career!, comp = activeComp(c), id = activeTeamId(c);
    this.home = comp.groups.findIndex(group => group.includes(id));
    this.pool = Math.max(0, this.home);
    const stage = comp.rounds[comp.r][0].stage;
    this.knockouts = !!stage;
    const first = comp.rounds.find(r => r[0].stage === 'R16');
    const tie = first?.findIndex(f => f.h === id || f.a === id) ?? -1;
    this.path = stage === 'SF' || stage === 'FINAL' ? 2 : tie >= 4 ? 1 : 0;
  }

  update() {}

  draw(g: Gfx) {
    const game = this.game, c = game.career!, comp = activeComp(c), uid = activeTeamId(c);
    g.rect(g.left, 0, g.vw, H, navy);
    g.rect(g.left, 0, g.vw, 27, '#071C2D');
    g.rect(g.left, 26, g.vw, 1, mint, 0.24);
    if (button(game, g, 7, 4, 41, 18, 'Back', { col: panel, size: 8 })) {
      game.go(new MyCareerScene(game)); return;
    }
    drawCup(g, 64, 2, 22);
    g.label('WORLD', 81, 2, 8, mint, { bold: true });
    g.label('CHAMPIONSHIP', 81, 11, 10, gold, { display: true });
    if (this.tab(g, 177, 4, 56, 18, 'Pools', !this.knockouts)) this.knockouts = false;
    if (this.tab(g, 236, 4, 77, 18, 'Knockouts', this.knockouts)) this.knockouts = true;
    if (this.knockouts) this.bracket(g, c, comp, uid);
    else this.table(g, c, comp, uid);
    this.footer(g, c, comp, uid);
  }

  private tab(g: Gfx, x: number, y: number, w: number, h: number, text: string, on: boolean) {
    return button(this.game, g, x, y, w, h, text, { col: on ? mint : panel, size: h === 18 ? 8.5 : 7.5 });
  }

  private table(g: Gfx, c: Career, comp: Comp, uid: string) {
    comp.groups.forEach((_, i) => {
      const x = 7 + i * 40;
      if (this.tab(g, x, 30, 38, 16, 'Pool ' + letters[i], this.pool === i)) this.pool = i;
      if (i === this.home) g.rect(x + 9, 46, 20, 1, gold);
    });
    if (this.tab(g, 247, 30, 66, 16, 'Best thirds', this.pool === 6)) this.pool = 6;

    const thirds = this.pool === 6;
    const draw = comp.rounds.find(r => r[0].stage === 'R16');
    const started = comp.r > 0;
    if (!started && thirds) {
      g.card(7, 51, 306, 96, panel);
      drawCup(g, 54, 67, 62);
      g.label('Four more places', 101, 60, 12, gold, { display: true });
      g.label('The six third-place teams appear after round 1.', 101, 79, 7.5, ink);
      g.label('The best four join the top two from each pool.', 101, 91, 7.5, ink);
      g.rect(101, 106, 199, 1, mint, 0.38);
      g.label('Win  4 points      Draw  2 points', 101, 113, 8, mint, { bold: true });
      g.label('Bonus  +1 for 4 tries   +1 for a loss by 7 or less', 101, 128, 7.5, ink);
      return;
    }

    const ranking = thirds ? thirdPlaces(comp) : started ? standings(comp, this.pool)
      : comp.groups[this.pool].map(id => ({ id, row: comp.table[id] }));
    const best = started && !draw && !thirds ? thirdPlaces(comp).slice(0, 4) : [];
    const headers = ['P', 'W', 'D', 'L', 'PF', 'PA', '+/-', 'BP', 'Pts'];
    const columns = [140, 157, 174, 191, 211, 233, 257, 280, 301];
    const rowH = thirds ? 12 : 18;
    g.card(7, 50, 306, 12, '#081F30');
    g.label('Nation', 45, 52, 7, dim, { bold: true });
    if (thirds) g.label('Pool', 121, 52, 7, dim, centre);
    headers.forEach((label, i) => g.label(label, columns[i], 52, 7, i === 8 ? mint : dim, centre));

    ranking.forEach(({ id, row }, i) => {
      const y = 62 + i * rowH, cy = y + rowH / 2, mine = id === uid;
      const through = draw ? draw.some(f => f.h === id || f.a === id)
        : started && (i < (thirds ? 4 : 2) || best.some(t => t.id === id));
      g.rect(7, y, 306, rowH, mine ? '#155B60' : i % 2 ? '#11394B' : panel);
      if (through) g.rect(7, y + 1, 2, rowH - 2, mint);
      if (started) g.label(String(i + 1), 16, cy - 4, 7.5, through ? mint : dim, centre);
      drawFlag(g, id, 24, cy - 4.5, 14, 9);
      const name = c.teams[id].name, size = fit(g, name, thirds ? 65 : 81, thirds ? 7.5 : 8.5);
      g.label(name, 45, cy - size * 0.56, size, mine ? gold : ink, { bold: true });
      if (thirds) g.label(letters[comp.groups.findIndex(gr => gr.includes(id))], 121, cy - 4, 7.5, dim, centre);
      const diff = row.pf - row.pa;
      const values = [row.p, row.w, row.d, row.l, row.pf, row.pa, (diff > 0 ? '+' : '') + diff, row.bp, row.pts];
      values.forEach((n, j) => {
        const fs = j === 8 ? 8.5 : 7.5;
        g.label(String(n), columns[j], cy - fs * 0.55, fs, j === 8 ? mint : ink, { align: 1, bold: j === 8 });
      });
    });
    const caption = thirds ? 'Top four advance. Ties go to points difference, then points scored.'
      : 'Top two per pool and the four best third-place teams advance.';
    g.label(caption, 8, 138, fit(g, caption, 235, 7), dim);
    if (started) {
      g.rect(250, 139, 2, 7, mint);
      g.label(draw ? 'Qualified' : 'As it stands', 257, 138, 7, mint, { bold: true });
    }
  }

  private bracket(g: Gfx, c: Career, comp: Comp, uid: string) {
    ['Half 1', 'Half 2', 'Final four'].forEach((title, i) => {
      if (this.tab(g, 7 + 103 * i, 30, 100, 16, title, i === this.path)) this.path = i;
    });
    const round = (stage: string) => comp.rounds.find(r => r[0].stage === stage);
    const first = round('R16'), qf = round('QF'), sf = round('SF'), final = round('FINAL');
    const live = comp.done ? 'CHAMPIONS' : comp.rounds[comp.r][0].stage;
    const heading = (col: number, title: string, stage: string) =>
      g.label(title, 53 + col * 107, 49, 7.5, stage === live ? gold : dim, centre);
    // The three columns have common centres on both screens. Each pair of
    // fixtures feeds the line between them in the next column.
    const join = (col: number, mid: number, span: number) => {
      const x = 99 + col * 107;
      g.rect(x, mid - span, 8, 1, mint, 0.65);
      g.rect(x, mid + span, 8, 1, mint, 0.65);
      g.rect(x + 7, mid - span + 1, 1, 2 * span - 1, mint, 0.65);
      g.rect(x + 7, mid, 8, 1, mint, 0.65);
    };
    const tie = (col: number, cy: number, h: number, f: Fixture | undefined, labels: string[]) => {
      const x = 7 + col * 107, y = cy - h / 2;
      const ours = !!f && (f.h === uid || f.a === uid);
      g.card(x, y, 92, h, ours ? '#155B60' : f ? panel : '#12384A');
      g.rect(x + 2, cy, 88, 0.5, navy, 0.6);
      if (ours) g.rect(x, y + 1, 1.5, h - 2, gold);
      labels.forEach((placeholder, side) => {
        const mid = y + (side ? 0.75 : 0.25) * h;
        if (!f) { g.label(placeholder, x + 46, mid - 3.8, 7, dim, centre); return; }
        const id = side ? f.a : f.h, name = c.teams[id].name;
        const won = f.played && (side ? f.as > f.hs : f.hs > f.as);
        const col = id === uid ? gold : won ? mint : f.played ? dim : ink;
        const size = fit(g, name, f.played ? 56 : 71, h === 20 ? 7 : 8);
        drawFlag(g, id, x + 4, mid - 3, 10, 6);
        g.label(name, x + 17, mid - size * 0.55, size, col, { bold: true });
        if (f.played) g.label(String(side ? f.as : f.hs), x + 88, mid - 4, 7.5, won ? mint : ink, { align: 2, bold: true });
      });
    };

    if (this.path === 2) {
      heading(0, 'Semi-finals', 'SF'); heading(1, 'Final', 'FINAL'); heading(2, 'Champions', 'CHAMPIONS');
      join(0, 103, 22);
      for (let i = 0; i < 2; i++) tie(0, 81 + i * 44, 34, sf?.[i], ['QF ' + (2 * i + 1) + ' winner', 'QF ' + (2 * i + 2) + ' winner']);
      tie(1, 103, 38, final?.[0], ['Semi-final 1 winner', 'Semi-final 2 winner']);
      g.rect(206, 103, 15, 1, gold, 0.8);
      g.card(221, 60, 92, 86, panel);
      drawCup(g, 267, 65, 54);
      if (comp.champion) {
        const name = c.teams[comp.champion].name;
        drawFlag(g, comp.champion, 259, 121, 16, 10);
        g.label(name, 267, 133, fit(g, name, 84, 9), gold, centre);
      } else g.label('Final winner', 267, 127, 8, gold, centre);
      return;
    }
    const half = this.path;
    heading(0, 'Last 16', 'R16'); heading(1, 'Quarter-finals', 'QF'); heading(2, 'Semi-final ' + (half + 1), 'SF');
    join(0, 81, 11); join(0, 125, 11); join(1, 103, 22);
    for (let i = 0; i < 4; i++) {
      const n = half * 4 + i;
      tie(0, 70 + i * 22, 20, first?.[n], seeds[n].map(seed => 'Seed ' + seed));
    }
    for (let i = 0; i < 2; i++) {
      const n = half * 2 + i;
      tie(1, 81 + i * 44, 30, qf?.[n], ['Tie ' + (2 * n + 1) + ' winner', 'Tie ' + (2 * n + 2) + ' winner']);
    }
    tie(2, 103, 30, sf?.[half], ['QF ' + (2 * half + 1) + ' winner', 'QF ' + (2 * half + 2) + ' winner']);
    if (!first) g.label('Seeds set after pools', 267, 69, 7.5, gold, centre);
    if (button(this.game, g, 221, 128, 92, 18, 'View final', { col: teal, size: 8 })) this.path = 2;
  }

  private footer(g: Gfx, c: Career, comp: Comp, uid: string) {
    const f = userFixture(c), id = comp.champion || uid;
    const name = id ? c.teams[id].name : '';
    const heading = comp.done ? 'CHAMPIONS' : f ? f.stage ? stageName(f.stage).toUpperCase()
      : 'POOL ' + letters[this.home] + '   /   ROUND ' + (comp.r + 1) + ' OF ' + leagueRounds(comp)
      : stageName(comp.rounds[comp.r][0].stage).toUpperCase();
    const match = f ? name + ' v ' + c.teams[f.h === uid ? f.a : f.h].name
      : comp.done ? name : name ? name + ' eliminated' : 'Tournament in progress';
    g.rect(g.left, 151, g.vw, 29, '#071C2D');
    if (id) drawFlag(g, id, 9, 159, 21, 13);
    g.label(heading, 37, 154, 7, mint, { bold: true });
    g.label(match, 37, 163, fit(g, match, 159, 9), ink, { bold: true });
    if (button(this.game, g, 203, 154, 110, 22, 'Match Centre', { col: gold, size: 10 })) {
      this.game.go(new MatchCentreScene(this.game));
    }
  }
}
