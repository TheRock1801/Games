import { Gfx, W, H } from '../engine/gfx';
import type { Game, Scene } from '../engine/game';
import { isMuted, setMuted } from '../engine/audio';
import { APP_VERSION } from '../version';
import { SET_PLAYS_ENABLED } from '../plays';
import { COMP_NAMES, IDENTITY_VERSION, TEAMS, WC_POOLS, applyIdentities } from '../data/teams';
import type { Career, Comp, Fixture, MatchResult, Team } from '../career/types';
import { MAX_CAREERS, careerCards, careerIds, compTitle, deleteCareer, loadCareer, position, saveCareer, seasonNo, type CareerCard } from '../career/saves';
import { kitOf, matchKits } from './kits';
import { fictionalName, genPlayer, ovr, salaryFor, stars, teamRatings } from '../career/players';
import { Rng } from '../engine/rng';
import { MarketScene } from './market';
import { leagueRounds, standings } from '../career/competition';
import {
  CREDIT_SCALE, FAC_COST, activeComp, inWorldCup, easeOf, activeTeamId, finishRound, isWcYear, newCareer, ordinal, pickWc, proceed,
  startNextYear, upgrade, userFixture,
} from '../career/career';
import { sideFromTeam } from '../match/side';
import { C, PITCH, button, scoreLine, drawMatchBall, drawPlayer, drawTrophy, inRect, tc, topBar, type Kit, type Rect } from './ui';
import { MatchScene } from './matchscene';
import { SquadScene } from './squad';
import { TrainingScene } from './training';
import { drawFlag } from './cupflags';
import { CupMapScene } from './cupmap';
import { MINT, SUN, NIGHT, SEA, drawCup, cupStage, cupPath, cupFinal, cupNext } from './cupart';

// Every career has its own save slot; saving one never touches another.
export function saveGame(game: Game) { if (game.career) saveCareer(game.store, game.career); }

const STAGES: Record<string, string> = { R16: 'Last 16', QF: 'Quarter-final', SF: 'Semi-final', FINAL: 'Final' };
export const stageName = (s: string) => STAGES[s] ?? tc(s);

// Squads are 12, with two centres. For a while they were 10 without them: a save from then gets two
// centres added to every squad on load, so nothing else about it changes.
function migrate(c: Career) {
  // Team identities (2026-12-02): names and colours come from data/identities.ts by team ID, so an old save
  // (or a future licensed identity) shows the current ones. Competition names too. Squads of nations that
  // carried real players' names in an older save get fictional ones instead.
  if ((c.idv ?? 0) < IDENTITY_VERSION) {
    applyIdentities(c.teams);
    if (c.comps.south) c.comps.south.name = COMP_NAMES.super;
    if (c.comps.north) c.comps.north.name = COMP_NAMES.urc;
    if (c.comps.world) c.comps.world.name = COMP_NAMES.world;
    const nr = new Rng((c.nextId * 40503) >>> 0);
    // only saves from before identities existed (idv unset) can hold real players' names
    if (!c.idv) for (const t of Object.values(c.teams)) if (t.kind === 'nation') for (const p of t.roster) p.name = fictionalName(nr, t.names);
    c.idv = IDENTITY_VERSION;
  }
  // the credit scale was made smaller on 2026-12-01: an older save keeps what it had, in the new money
  if (!c.credits2) { c.credits = Math.ceil(c.credits / CREDIT_SCALE); c.credits2 = true; c.lastEarn = null; }
  const rng = new Rng((c.nextId * 2654435761) >>> 0);
  for (const t of Object.values(c.teams)) {
    const have = t.roster.filter(p => p.pos === 'CE').length;
    for (let n = have; n < 2; n++) {
      const p = genPlayer(rng, 'CE', t.base - (t.id === c.teamId && t.kind === 'club' ? 9 : 4), t.names, c.nextId++);
      if (t.kind === 'club') p.salary = Math.round(salaryFor(ovr(p)) * 0.9);
      t.roster.splice(Math.min(7 + n, t.roster.length), 0, p);
    }
  }
}

// Loads a saved career: the one asked for, or the most recent.
export function loadGame(game: Game, id?: string | boolean): boolean {
  const ids = careerIds(game.store);
  const c = loadCareer(game.store, typeof id === 'string' ? id : ids[ids.length - 1] ?? '');
  if (!c) return false;
  migrate(c);
  game.career = c;
  return true;
}

// Picks the screen that matches where the career is up to. My Career is home.
export function route(game: Game): Scene {
  const c = game.career!;
  if (c.stage === 'offseason') return new OffseasonScene(game);
  if (c.stage === 'wcpick') return new WcPickScene(game);
  return new MyCareerScene(game);
}

// After a round: the credits it paid, shown once, and then on to wherever the career goes next.
function afterRound(game: Game): Scene {
  const c = game.career!, next = () => (c.stage === 'season' || c.stage === 'worldcup' ? new MatchCentreScene(game, true) : route(game));
  if (inWorldCup(c)) { c.lastEarn = null; return next(); } // no credits at a World Cup
  return c.lastEarn ? new EarnScene(game, next) : next();
}

// Rating shown as five pips rather than a row of asterisks.
export function pips(g: Gfx, x: number, y: number, n: number, right = false) {
  for (let i = 0; i < 5; i++) g.card(right ? x - (5 - i) * 7 : x + i * 7, y, 5, 5, i < n ? C.gold : C.panel2);
}

function kitBadge(g: Gfx, x: number, y: number, t: { c1: string; c2: string; pat?: number; id?: string }, w = 10, h = 14) {
  const pat = t.pat ?? (t.id ? kitOf(t as { id: string; c1: string; c2: string }).pat : 0);
  g.card(x, y, w, h, t.c1);
  if (pat === 1) for (let yy = 2; yy < h - 1; yy += 4) g.rect(x, y + yy, w, 2, t.c2);
  else if (pat === 2) g.rect(x + Math.round(w * 0.3), y, Math.ceil(w * 0.4), 2, t.c2);
  else g.rect(x, y + Math.round(h * 0.42), w, Math.max(2, Math.round(h * 0.2)), t.c2);
}

// ---- the career frame: one header and one row of tabs on every career screen ----
export const TABS = ['My Career', 'Squad', 'Match Centre', 'Fixtures & Results', 'Open Market'] as const;
export const CONTENT_Y = 38;
const tabScene = (game: Game, i: number): Scene =>
  i === 0 ? new MyCareerScene(game) : i === 1 ? new SquadScene(game) : i === 2 ? new MatchCentreScene(game) : i === 3 ? new FixturesScene(game) : new MarketScene(game);

// Draws the frame. Returns true if a tab was tapped and the screen has changed.
export function chrome(game: Game, g: Gfx, active: number): boolean {
  const c = game.career!, team = c.teams[activeTeamId(c) || c.teamId];
  g.rect(g.left, 0, g.vw, H, C.bg);
  g.rect(g.left, 0, g.vw, 19, C.dark);
  if (c.mode === 'cup') drawFlag(g, team.id, 6, 4, 16, 11);
  else kitBadge(g, 6, 3, team, 9, 13);
  g.label(tc(team.name), c.mode === 'cup' ? 27 : 20, 3.5, 11, C.ink, { display: true });
  // At a World Cup the squad is fixed: no credits shown and no Open Market tab
  const wc = inWorldCup(c), tabs = wc ? ['Tournament', 'Squad', 'Match Centre', 'Fixtures & Results'] : TABS;
  if (wc) {
    drawCup(g, 175, 2, 15);
    g.label(`WORLD CHAMPIONSHIP   ${c.year}`, W - 8, 4.5, 8, SUN, { align: 2, bold: true });
  } else g.label(`Credits: ${c.credits}`, W - 8, 5, 8.5, C.gold, { align: 2, bold: true });
  const tw = W / tabs.length;
  g.rect(g.left, 19, g.vw, 15, C.panel);
  for (let i = 0; i < tabs.length; i++) {
    const r: Rect = [i * tw, 19, tw, 15], on = i === active;
    if (on) { g.rect(r[0] + 2, 19, tw - 4, 15, C.bg); g.rect(r[0] + 2, 19, tw - 4, 2, C.gold); }
    g.label(tabs[i], r[0] + tw / 2, 22.8, 6.3, on ? C.gold : C.dim, { align: 1, bold: on });
    if (!on && game.tap && inRect(game.tap, r)) { game.tap = null; game.go(tabScene(game, i)); return true; }
  }
  return false;
}

export class TitleScene implements Scene {
  private t = 0; private count: number;
  constructor(private game: Game) { this.count = careerCards(game.store, true).length; }
  update(dt: number) { this.t += dt; }
  draw(g: Gfx) {
    const game = this.game, t = this.t;
    g.rect(g.left, 0, g.vw, H, C.bg);
    // A floodlit strip of pitch with a move running along it. The ball goes from the top runner back to
    // the bottom one and back again, always backwards: the man in support hangs deep, then accelerates
    // onto the pass, and the man who has just passed eases off to do the same on the other side.
    for (let i = -2; i < 10; i++) g.rect(i * 40, 84, 40, 44, i % 2 ? PITCH.b : PITCH.a);
    g.rect(g.left, 84, g.vw, 1, C.ink, 0.9); g.rect(g.left, 127, g.vw, 1, C.ink, 0.9);
    for (let i = -2; i < 12; i++) g.rect(i * 40 + 20, 84, 1, 44, C.ink, 0.3);
    const V = 34, HALF = 1.5, FLY = 0.38, DEPTH = 26, CATCH = 16;
    const span = g.vw + 180, x = g.left - 90 + ((t * V + 170) % span);
    const k = Math.floor(t / HALF), tau = t - k * HALF, tp = HALF - FLY;
    const ease = (a: number) => { a = Math.max(0, Math.min(1, a)); return a * a * (3 - 2 * a); };
    const carr = -CATCH * (1 - ease(tau / (HALF * 0.3)));
    const sup = tau < HALF * 0.55 ? -DEPTH * ease(tau / (HALF * 0.55)) : -DEPTH + (DEPTH - CATCH) * ease((tau - HALF * 0.55) / (HALF * 0.45));
    const upper = k % 2 === 0, yU = 100, yL = 119, kit = { c1: C.gold, c2: C.dark };
    const xU = x + (upper ? carr : sup), xL = x + (upper ? sup : carr);
    const passing = tau >= tp && tau < tp + 0.22;
    drawPlayer(g, x - 80, 110, { c1: C.red, c2: C.ink }, 2, 'run', t * 9 + 1, 1);       // the chaser, never quite there
    drawPlayer(g, x - 46, 102, kit, 0, 'run', t * 9 + 3, 1);                              // wider support, both sides
    drawPlayer(g, xU, yU, kit, 1, upper && passing ? 'pass' : 'run', t * (upper ? 9 : 8 + 3 * ease(tau / HALF)), 1);
    drawPlayer(g, xL, yL, kit, 3, !upper && passing ? 'pass' : 'run', t * (upper ? 8 + 3 * ease(tau / HALF) : 9) + 2, 1);
    drawPlayer(g, x - 52, 126, kit, 2, 'run', t * 9 + 1, 1);
    const cy = upper ? yU : yL, sy = upper ? yL : yU;
    if (tau < tp) drawMatchBall(g, x + carr + 4, cy - 7);
    else {
      // released where the carrier was, caught behind that point: it never travels forward
      const fl = (tau - tp) / FLY, from = x - V * (tau - tp), to = x + V * (HALF - tau) - CATCH;
      drawMatchBall(g, from + (to - from) * fl + 4, cy + (sy - cy) * fl - 7 - Math.sin(fl * Math.PI) * 4);
    }
    // The opening draw. All 24 flags sit in their six pool groups above the action.
    g.rect(g.left, 0, g.vw, 84, NIGHT);
    for (let i = 0; i < 16; i++) {
      const w = 44 - Math.abs(8 - i) * 3;
      g.rect(52 - w, i * 4, w * 2, 4, SEA, 0.8);
    }
    for (const [x, y] of [[25, 17], [74, 7], [82, 48], [34, 50]]) {
      const glow = 0.6 + Math.sin(t * 3 + x) * 0.35;
      g.rect(x - 2, y, 5, 1, SUN, glow); g.rect(x, y - 2, 1, 5, SUN, glow);
    }
    drawCup(g, 52, 3, 59);
    g.pix('TINY', 107, 7, MINT, 2);
    g.label('WORLD CHAMPIONSHIP', 294, 5, 10, C.ink, { align: 2, bold: true });
    g.rect(143, 11, 35, 1, MINT, 0.5);
    const wordSize = Math.min(49, 49 * 194 / Math.max(1, g.tw('RUGBY', 49, { display: true })));
    g.label('RUGBY', 202, 14, wordSize, '#914A21', { align: 1, display: true });
    g.label('RUGBY', 200, 12, wordSize, SUN, { align: 1, display: true });
    g.pix('SIMULATOR', 294, 59, MINT, 2, 2);
    g.rect(109, 63, 108, 1, MINT, 0.5);
    WC_POOLS.forEach((pool, n) => pool.forEach((id, j) => drawFlag(g, id, 9 + 51 * n + 12 * j, 74, 10, 7)));
    g.rect(g.left, 128, g.vw, 52, NIGHT);
    g.label('24 NATIONS     /     6 POOLS     /     1 WORLD TITLE', W / 2, 128.6, 6.4, MINT, { align: 1, bold: true });
    if (this.count) {
      if (button(game, g, W / 2 - 138, 136, 134, 30, 'CONTINUE', { primary: true, size: 11 })) { game.go(new CareersScene(game)); return; }
      if (button(game, g, W / 2 + 4, 136, 134, 30, 'NEW CUP', { size: 11 })) { game.go(this.count >= MAX_CAREERS ? new CareersScene(game, true) : new TeamSelectScene(game)); return; }
    } else if (button(game, g, W / 2 - 80, 136, 160, 30, 'NEW CUP', { primary: true, size: 12 })) { game.go(new TeamSelectScene(game)); return; }
    if (button(game, g, W - 60, 168, 54, 10, isMuted() ? 'Sound off' : 'Sound on', { size: 6 })) setMuted(!isMuted());
    if (button(game, g, W - 118, 168, 54, 10, 'About', { size: 6 })) { game.go(new AboutScene(game)); return; }
    g.label(`v${APP_VERSION}`, g.left + 6, 170, 6, C.dim); // so testers can say which build they have
  }
}

// About the game: the independence disclaimer Google Play needs (word for word from Rocky's release brief,
// 2026-12-02), the version, and the open-source fonts' licences.
export const DISCLAIMER = 'Tiny Rugby Simulator is an independently developed rugby game using country names and fictional players. It is not affiliated with or endorsed by any professional rugby organisation.';
export class AboutScene implements Scene {
  constructor(private game: Game) {}
  update() {}
  draw(g: Gfx) {
    const game = this.game;
    g.rect(g.left, 0, g.vw, H, C.bg);
    topBar(g, 'About', `Version ${APP_VERSION}`);
    g.card(14, 26, 292, 62, C.panel);
    const words = DISCLAIMER.split(' '), lines: string[] = [];
    let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.tw(t, 8) > 272 && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    lines.forEach((l, i) => g.label(l, 24, 32 + i * 11, 8, C.ink));
    g.label('No accounts, no adverts, no data collected. Tournaments are saved on this device only.', 14, 96, 7, C.dim);
    g.label('Fonts: Alfa Slab One, Inter and Chakra Petch, used under the SIL Open Font License 1.1.', 14, 108, 7, C.dim);
    g.label('Sounds are made by the game itself. Teams, players, kits and trophies are original.', 14, 118, 7, C.dim);
    if (button(game, g, W / 2 - 50, 150, 100, 20, 'Back', { primary: true, size: 9 })) game.go(new TitleScene(game));
  }
}

// Every saved career, as a card. Tap one to carry on with it. Deleting is a separate, deliberate thing.
export class CareersScene implements Scene {
  private cards: CareerCard[]; private del = '';
  constructor(private game: Game, private full = false) { this.cards = careerCards(game.store, true); }
  update() {}
  draw(g: Gfx) {
    const game = this.game;
    g.rect(g.left, 0, g.vw, H, C.bg);
    topBar(g, 'Your tournaments', this.full ? 'Six is the limit: delete one to start another' : '');
    if (button(game, g, W - 52, 3, 46, 13, 'Back', { size: 7 })) { game.go(new TitleScene(game)); return; }
    if (!this.cards.length) g.label('No tournaments yet', W / 2, 80, 10, C.dim, { align: 1 });
    this.cards.slice(0, MAX_CAREERS).forEach((cd, i) => {
      const x = 8 + (i % 2) * 154, y = 24 + Math.floor(i / 2) * 46, r: Rect = [x, y, 150, 42], asking = this.del === cd.id;
      const hot = !asking && game.ptr.down && inRect(game.ptr, r);
      g.card(x, y, 150, 42, hot ? C.panel2 : C.panel); g.rect(x + 1, y, 148, 2, cd.c1);
      if (asking) {
        g.label(`Delete ${tc(cd.team)}?`, x + 75, y + 6, 9, C.ink, { align: 1, bold: true });
        g.label('It cannot be brought back', x + 75, y + 17, 6, C.dim, { align: 1 });
        if (button(game, g, x + 8, y + 26, 62, 13, 'Delete it', { col: C.red, size: 7 })) { deleteCareer(game.store, cd.id); this.cards = careerCards(game.store, true); this.del = ''; this.full = false; return; }
        if (button(game, g, x + 80, y + 26, 62, 13, 'Keep it', { primary: true, size: 7 })) this.del = '';
        return;
      }
      kitBadge(g, x + 6, y + 8, { ...cd, id: cd.team }, 14, 22);
      g.label(tc(cd.team).toUpperCase(), x + 26, y + 5, 10, C.ink, { display: true });
      g.label(cd.comp, x + 26, y + 17, 6.5, C.dim);
      g.label(cd.line, x + 26, y + 25.5, 6.5, C.gold, { bold: true });
      g.label(cd.record, x + 26, y + 33.5, 5.5, C.dim);
      // off to one side and small: deleting should never be a slip of the thumb
      if (button(game, g, x + 112, y + 28, 34, 11, 'Delete', { size: 5.5 })) { this.del = cd.id; return; }
      if (game.tap && inRect(game.tap, r)) { game.tap = null; if (loadGame(game, cd.id)) { saveGame(game); game.go(route(game)); } }
    });
    if (this.cards.length < MAX_CAREERS && button(game, g, W / 2 - 60, 162, 120, 15, 'NEW CUP', { size: 8 })) game.go(new TeamSelectScene(game));
  }
}

// What a match paid. Shown once, after playing or simulating it.
export class EarnScene implements Scene {
  constructor(private game: Game, private next: () => Scene) {}
  update() {}
  draw(g: Gfx) {
    const game = this.game, c = game.career!, e = c.lastEarn;
    g.rect(g.left, 0, g.vw, H, C.bg);
    if (!e) { game.go(this.next()); return; }
    g.card(W / 2 - 110, 14, 220, 152, C.panel); g.rect(W / 2 - 109, 14, 218, 3, C.gold);
    g.label('MATCH COMPLETE', W / 2, 22, 16, C.gold, { align: 1, display: true });
    g.label(`${e.us > e.them ? 'Won' : e.us === e.them ? 'Drew' : 'Lost'} ${e.us} - ${e.them} against ${tc(e.opp)}${e.played ? '' : ' (simulated)'}`, W / 2, 43, 8, C.ink, { align: 1 });
    const rows: [string, number][] = [];
    if (e.match) rows.push(['Played', e.match]);
    if (e.win) rows.push([e.us > e.them ? 'Win' : 'Draw', e.win]);
    if (e.clean) rows.push(['Clean sheet', e.clean]);
    if (e.bonus) rows.push(['Bonus point: won by 3 tries', e.bonus]);
    if (!rows.length) rows.push(['Simulated loss', 0]);
    if (e.extra) rows.push(['Title won', e.extra]);
    rows.forEach(([a, n], i) => { g.label(a, W / 2 - 80, 62 + i * 13, 9, C.ink); g.label(`+${n}`, W / 2 + 80, 62 + i * 13, 9, C.ink, { align: 2, bold: true }); });
    const y = 66 + rows.length * 13;
    g.rect(W / 2 - 80, y, 160, 1, C.dim);
    g.label('Total earned', W / 2 - 80, y + 5, 10, C.gold, { bold: true }); g.label(`+${e.total}`, W / 2 + 80, y + 4, 12, C.gold, { align: 2, display: true });
    g.label(`You have ${c.credits} credit${c.credits === 1 ? '' : 's'}`, W / 2, y + 24, 8, C.dim, { align: 1 });
    if (button(game, g, W / 2 - 60, 138, 120, 22, 'Continue', { primary: true, size: 11 })) { c.lastEarn = null; saveGame(game); game.go(this.next()); }
  }
}

// The career's home: who you coach, how it is going, what is next, and the way in to the club's other rooms.
export class MyCareerScene implements Scene {
  private history = false;
  constructor(private game: Game) {}
  update() {}
  draw(g: Gfx) {
    const game = this.game;
    if (chrome(game, g, 0)) return;
    const c = game.career!, uid = activeTeamId(c) || c.teamId, team = c.teams[uid], comp = activeComp(c), f = userFixture(c);
    if (c.mode === 'cup') {
      const pool = comp.groups.findIndex(group => group.includes(uid));
      g.card(8, 38, 198, 134, NIGHT);
      if (comp.r < 3) {
        g.label('POOL ' + 'ABCDEF'[pool], 15, 42, 10, SUN, { display: true });
        ['P', 'W', 'DIFF', 'PTS'].forEach((label, k) => g.label(label, [126,144,171,198][k], 44, 6, C.dim, { align: 2, bold: true }));
        const teams = comp.r === 0 ? comp.groups[pool].map(id => ({ id, row: comp.table[id] })) : standings(comp, pool);
        teams.forEach(({ id, row }, n) => {
          const y = 56 + n * 13, mine = id === uid;
          if (mine) g.card(11, y - 1, 192, 12, SEA);
          if (comp.r > 0) g.rect(11, y - 1, 1.5, 12, n < 2 ? MINT : n === 2 ? SUN : SEA);
          drawFlag(g, id, 16, y + 0.5, 13, 9);
          g.label(c.teams[id].name, 34, y + 0.5, 7.8, mine ? SUN : C.ink, { bold: true });
          [row.p, row.w, row.pf - row.pa, row.pts].forEach((value, k) =>
            g.label(String(value), [126,144,171,198][k], y + 0.5, 7.6, k === 3 ? SUN : C.ink, { align: 2, bold: k === 3 }));
        });
        g.label('Top two per pool and four best third-place teams advance', 15, 109, 6.5, C.dim);
      } else {
        drawCup(g, 41, 44, 65);
        const next = comp.done ? c.teams[comp.champion].name : f ? 'Qualified' : 'Eliminated';
        g.label(cupStage(c).toUpperCase(), 73, 51, 10, MINT, { bold: true });
        g.label(next, 73, 68, next.length > 12 ? 10 : 13, SUN, { display: true });
        g.label(`Won ${c.record.w}   Drew ${c.record.d}   Lost ${c.record.l}`, 73, 92, 7.5, C.ink);
      }
      g.label(cupNext(c), 107, 120, 8, MINT, { align: 1, bold: true });
      if (button(game, g, 14, 132, 186, 23, comp.done ? 'Final result' : f ? 'Match Centre' : 'Follow the knockouts', { primary: true, size: 10 })) game.go(new MatchCentreScene(game));
      cupPath(g, c, 14, 159, 188);
      if (SET_PLAYS_ENABLED && button(game, g, 212, 38, 100, 25, 'Training Ground', { size: 8 })) game.go(new TrainingScene(game, () => new MyCareerScene(game)));
      if (button(game, g, 212, SET_PLAYS_ENABLED ? 69 : 38, 100, SET_PLAYS_ENABLED ? 25 : 39, 'Pools & bracket', { size: 8.8, col: SEA })) game.go(new CupMapScene(game));
      if (!SET_PLAYS_ENABLED) g.rect(214, 38, 96, 2, MINT);
      if (button(game, g, 212, SET_PLAYS_ENABLED ? 100 : 84, 100, SET_PLAYS_ENABLED ? 25 : 34, isMuted() ? 'Sound off' : 'Sound on', { size: 8 })) setMuted(!isMuted());
      if (button(game, g, 212, 131, 100, 25, 'Save and quit', { size: 8 })) { saveGame(game); game.career = null; game.go(new TitleScene(game)); }
      return;
    }
    const past = c.history ?? [], pos = position(c), gi = comp.groups.findIndex(gr => gr.includes(uid));
    const all = past.reduce((a, h) => ({ w: a.w + h.w, d: a.d + h.d, l: a.l + h.l }), { ...c.record });
    const titles = c.trophies.length;
    g.card(8, CONTENT_Y, 198, 118, C.panel); g.rect(9, CONTENT_Y, 196, 2, team.c1);
    if (this.history) {
      g.label('Career history', 14, CONTENT_Y + 5, 10, C.gold, { display: true });
      if (!past.length) g.label('Your first season is still being played', 14, CONTENT_Y + 22, 7, C.dim);
      past.slice(-7).forEach((h, i) => {
        const y = CONTENT_Y + 21 + i * 11;
        g.label(String(h.year), 14, y, 7, C.dim); g.label(tc(h.team), 38, y, 7, C.ink, { bold: true });
        g.label(`${ordinal(h.pos).toLowerCase()} of ${h.of}`, 120, y, 7, h.champ ? C.gold : C.ink);
        g.label(`${h.w}-${h.d}-${h.l}`, 200, y, 7, C.dim, { align: 2 });
      });
      g.label(`Seasons finished ${past.length}   Titles ${titles}   All matches ${all.w} won, ${all.d} drawn, ${all.l} lost`, 14, CONTENT_Y + 104, 5.5, C.dim);
    } else {
      g.label('MY CAREER', 14, CONTENT_Y + 5, 7, C.gold, { bold: true });
      g.label(tc(team.name).toUpperCase(), 14, CONTENT_Y + 14, 15, C.ink, { display: true });
      g.label(c.mode === 'cup' ? `${compTitle(c)}  ·  ${c.year} World Championship` : `${tc(comp.name)}  ·  Season ${seasonNo(c)} (${c.year})`, 14, CONTENT_Y + 33, 7.5, C.dim);
      const rows: [string, string][] = [
        ['This season', `Wins: ${c.record.w}  |  Draws: ${c.record.d}  |  Losses: ${c.record.l}`],
        [comp.groups.length > 1 ? 'Pool position' : 'League position', pos ? `${ordinal(pos).toLowerCase()} of ${comp.groups[Math.max(0, gi)].length}` : 'Not in the table'],
        ['Seasons coached', String(seasonNo(c))],
        ['Achievements', titles ? `${titles} title${titles === 1 ? '' : 's'}: ${tc(c.trophies[c.trophies.length - 1])}` : 'No titles yet'],
        ['Next match', f ? `${tc(c.teams[f.h].name)} v ${tc(c.teams[f.a].name)}` : comp.done ? 'Season complete' : 'No fixture this week'],
      ];
      rows.forEach(([a, b], i) => { const y = CONTENT_Y + 47 + i * 12; g.label(a, 14, y, 6.5, C.dim); g.label(b, 80, y - 0.5, 7.5, i === 4 ? C.gold : C.ink, { bold: true }); });
      if (f && button(game, g, 14, CONTENT_Y + 108 - 3, 90, 11, 'Go to Match Centre', { primary: true, size: 6.5 })) { game.go(new MatchCentreScene(game)); return; }
    }
    // the club's other rooms
    const bx = 212, bw = 100;
    if (button(game, g, bx, CONTENT_Y, bw, 20, 'Training Ground', { col: C.panel2, size: 8 })) { game.go(new TrainingScene(game, () => new MyCareerScene(game))); return; }
    if (button(game, g, bx, CONTENT_Y + 24, bw, 20, 'Facilities', { col: C.panel2, size: 8 })) { game.go(new ClubScene(game)); return; }
    if (button(game, g, bx, CONTENT_Y + 48, bw, 20, this.history ? 'Back to summary' : 'Career history', { col: C.panel2, size: 8 })) this.history = !this.history;
    if (button(game, g, bx, CONTENT_Y + 72, bw, 20, isMuted() ? 'Sound: off' : 'Sound: on', { col: C.panel2, size: 8 })) setMuted(!isMuted());
    if (button(game, g, bx, CONTENT_Y + 98, bw, 20, 'Save and quit', { size: 8 })) { saveGame(game); game.go(new TitleScene(game)); }
    g.label(inWorldCup(c) ? 'International squads are fixed for this tournament' : `Reputation ${Math.round(c.rep)}   Morale ${Math.round(c.morale)}   Every match earns credits; a win earns more`, 8, 164, 6.5, C.dim);
  }
}

export class TeamSelectScene implements Scene {
  private sel = '';
  constructor(private game: Game, _competition?: 'super' | 'urc' | 'world') {}
  update() {}
  draw(g: Gfx) {
    const game = this.game;
    g.rect(g.left, 0, g.vw, H, C.bg);
    topBar(g, 'Pick your nation', 'World Championship');
    drawCup(g, 186, 3, 15);
    const ids = WC_POOLS.flat();
    const list = ids.map(id => TEAMS.find(t => t.id === id)!);
    const cols = 3, rows = Math.ceil(list.length / cols);
    const cw = Math.floor(304 / cols), rh = Math.min(20, Math.floor(126 / rows));
    list.forEach((t, i) => {
      // nations are listed pool by pool, down the columns
      const col = Math.floor(i / rows), row = i % rows;
      const x = 8 + col * cw, y = 24 + row * rh, on = this.sel === t.id, r: Rect = [x, y, cw - 4, rh - 2];
      g.card(x, y, cw - 4, rh - 2, on ? NIGHT : C.panel); if (on) g.rect(x + 1, y, cw - 6, 1.5, C.gold);
      drawFlag(g, t.id, x + 3, y + 2.5, 12, 8);
      const size = Math.min(7.8, 7.8 * 66 / Math.max(1, g.tw(tc(t.name), 7.8, { bold: true })));
      g.label(tc(t.name), x + 19, y + (rh - 2 - size) / 2 - 0.5, size, on ? SUN : C.ink, { bold: on });
      if (i % 4 === 0) g.rect(x + 1, y - 1.5, cw - 6, 1, MINT, 0.8);
      g.label('ABCDEF'[Math.floor(i / 4)], x + cw - 8, y + 2.6, 6.8, MINT, { align: 2, bold: true });
      if (game.tap && inRect(game.tap, r)) this.sel = t.id;
    });
    g.label('Top two in each pool and four best third-placed teams advance', 8, 151, 6.5, C.dim);
    if (button(game, g, 8, 161, 50, 16, 'Back', { size: 7 })) { game.go(new TitleScene(game)); return; }
    if (button(game, g, 222, 152, 90, 24, this.sel ? 'Start' : 'Pick a nation', { off: !this.sel, primary: true, size: this.sel ? 11 : 8 })) {
      game.career = newCareer((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, this.sel, 'cup');
      saveGame(game);
      game.go(route(game));
    }
  }
}

// Keep the existing developer shortcut pointing to the nation picker.
export class CompetitionScene extends TeamSelectScene {}

// On a failed write the fixture is already settled in memory. A retry only persists it.
function settleFixture(game: Game, c: Career, fixture: Fixture, result?: MatchResult): boolean {
  if (game.career !== c) return false;
  if (!fixture.played) {
    if (userFixture(c) !== fixture) return false;
    finishRound(c, result);
    if (inWorldCup(c)) c.lastEarn = null;
  }
  return saveCareer(game.store, c);
}

// An explicit choice, away from the original button, prevents an accidental double tap.
class SimulationScene implements Scene {
  private saved?: boolean;
  private confirmedAt = 0;
  constructor(private game: Game, private c: Career, private fixture: Fixture) {}
  update() {}
  draw(g: Gfx) {
    const { game, c, fixture: f } = this;
    const uid = activeTeamId(c), home = f.h === uid, us = c.teams[uid], them = c.teams[home ? f.a : f.h];
    const comp = activeComp(c);
    g.rect(g.left, 0, g.vw, H, C.bg);
    g.card(25, 16, 270, 151, C.dark);
    g.rect(26, 16, 268, 2, C.gold);
    if (this.saved === undefined) {
      g.label('Simulate this match?', W / 2, 30, 15, C.gold, { align: 1, display: true });
      g.label(`${tc(us.name)} v ${tc(them.name)}`, W / 2, 58, 11, C.ink, { align: 1, bold: true });
      g.label(c.mode === 'cup' ? cupStage(c) : f.stage ? stageName(f.stage) : `Round ${comp.r + 1}`, W / 2, 76, 8, MINT, { align: 1 });
      g.label('This counts towards your record and cannot be undone.', W / 2, 94, 8, C.dim, { align: 1 });
      if (button(game, g, 41, 119, 114, 29, 'Simulate', { primary: true, size: 10 })) {
        this.confirmedAt = game.time;
        this.saved = settleFixture(game, c, f);
      } else if (button(game, g, 165, 119, 114, 29, 'Cancel', { size: 10 })) game.go(new MatchCentreScene(game));
      return;
    }
    // Keep a second press on Simulate from immediately closing the result.
    if (game.time - this.confirmedAt < 0.28 && game.tap && inRect(game.tap, [41, 119, 114, 29])) game.tap = null;
    const a = home ? f.hs : f.as, b = home ? f.as : f.hs, next = userFixture(c);
    if (c.mode === 'cup') {
      drawCup(g, 58, 23, 28); drawFlag(g, us.id, 78, 31); drawFlag(g, them.id, 227, 31);
    }
    g.label('Simulated result', W / 2, 24, 9, C.dim, { align: 1, bold: true });
    g.label(a > b ? 'You win!' : a === b ? 'Draw' : 'Defeat', W / 2, 38, 15, a < b ? C.red : C.gold, { align: 1, display: true });
    scoreLine(g, tc(us.name), a, b, tc(them.name), 60);
    g.label(`Tries ${home ? f.ht : f.at} - ${home ? f.at : f.ht}`, W / 2, 85, 8, C.dim, { align: 1 });
    const line = comp.done ? `Champions   ${tc(c.teams[comp.champion].name)}`
      : next ? `${next.stage ? stageName(next.stage) : 'Up next'}   v   ${tc(c.teams[next.h === uid ? next.a : next.h].name)}`
      : inWorldCup(c) ? 'Eliminated' : 'Round complete';
    g.label(c.mode === 'cup' ? cupNext(c) : line, W / 2, 100, 8.5, SUN, { align: 1, bold: true });
    if (c.mode === 'cup' && this.saved) cupPath(g, c, 57, 114, 208);
    if (!this.saved) {
      g.label('Result not saved on this device', W / 2, 116, 7.5, C.gold, { align: 1, bold: true });
      if (button(game, g, 42, 130, 114, 26, 'Retry save', { primary: true, size: 10 })) this.saved = settleFixture(game, c, f);
      if (button(game, g, 164, 130, 114, 26, 'Continue unsaved', { size: 9 })) game.go(afterRound(game));
    } else if (button(game, g, 100, 130, 120, 26, 'Continue', { primary: true, size: 10 })) game.go(afterRound(game));
  }
}

// The next game, and the one big button that plays it.
export class MatchCentreScene implements Scene {
  private t = 0;
  constructor(private game: Game, private fromResult = false) {}
  update(dt: number) { this.t += dt; }
  private side(g: Gfx, x: number, t: Team, kit: Kit, tag: string, face: number) {
    // each side gets a block of its own colour, its kit, and a player in it
    g.card(x - 62, CONTENT_Y + 16, 124, 54, t.c1, 0.22);
    kitBadge(g, x - 46 * face - 9, CONTENT_Y + 24, kit, 18, 26);
    drawPlayer(g, x + 30 * face, CONTENT_Y + 50, kit, t.roster[5]?.skin ?? 1, 'stand', 0, face);
    g.label(tc(t.name), x, CONTENT_Y + 54, t.name.length > 13 ? 8.5 : 11, C.ink, { align: 1, display: true });
    pips(g, x - 48, CONTENT_Y + 73, stars(teamRatings(t).ovr));
    g.label(tag, x + 21, CONTENT_Y + 72, 6.5, C.dim, { align: 1 });
  }
  draw(g: Gfx) {
    const game = this.game;
    // A double tap on Continue must not kick off or leave the next fixture.
    if (this.fromResult && this.t < 0.28 && game.tap && inRect(game.tap, [100, 130, 120, 28])) game.tap = null;
    if (chrome(game, g, 2)) return;
    const c = game.career!, uid = activeTeamId(c) || c.teamId, team = c.teams[uid], comp = activeComp(c), f = userFixture(c);
    const gi = comp.groups.findIndex(gr => gr.includes(uid));
    const pos = gi >= 0 && comp.table[uid]?.p ? standings(comp, gi).findIndex(s => s.id === uid) + 1 : 0;
    if (c.mode === 'cup' && comp.done) {
      cupFinal(g, c, this.t);
      if (button(game, g, 8, 136, 194, 36, 'Save and quit', { primary: true, size: 13 })) { saveGame(game); game.career = null; game.go(new TitleScene(game)); }
      if (button(game, g, 208, 136, 104, 36, 'Final bracket', { size: 9 })) game.go(new CupMapScene(game));
      return;
    }
    const round = f ? (f.stage ? stageName(f.stage) : `Round ${comp.r + 1} of ${leagueRounds(comp)}`) : comp.done ? 'Complete' : 'No game this week';
    g.card(8, CONTENT_Y, 304, 92, C.panel);
    // a strip of pitch across the card, with the halfway line down the middle
    g.rect(9, CONTENT_Y + 16, 302, 54, PITCH.a, 0.5); g.rect(W / 2, CONTENT_Y + 16, 1, 54, C.ink, 0.5);
    if (c.mode === 'cup') {
      g.rect(9, CONTENT_Y, 302, 16, NIGHT);
      drawCup(g, 95, CONTENT_Y + 1, 14);
      g.label(cupStage(c).toUpperCase(), W / 2, CONTENT_Y + 2.5, 9, SUN, { align: 1, bold: true });
      if (button(game, g, 244, CONTENT_Y + 1, 65, 13, 'View draw', { size: 7, col: SEA })) { game.go(new CupMapScene(game)); return; }
    } else g.label(`${tc(comp.name)}  ·  ${round}`, W / 2, CONTENT_Y + 4, 8, C.gold, { align: 1, bold: true });
    if (isWcYear(c) && c.stage === 'season') g.label('World Championship year', 304, CONTENT_Y + 4, 6.5, C.red, { align: 2 });
    const record = `Won ${c.record.w}  Drew ${c.record.d}  Lost ${c.record.l}${pos ? `   ${ordinal(pos).toLowerCase()}${comp.groups.length > 1 ? ' in pool ' + 'ABCDEF'[gi] : ''}` : ''}`;
    if (f) {
      const home = f.h === uid, opp = c.teams[home ? f.a : f.h];
      const kits = matchKits(team, !!c.away, opp);
      this.side(g, 78, team, kits.us, f.stage ? 'Knockout' : home ? 'At home' : 'Away', 1);
      this.side(g, 242, opp, kits.them, kits.changed ? 'Change kit' : home ? 'Visitors' : 'At home', -1);
      // home or away jersey: tap to change, and the player beside it changes with it
      if (button(game, g, 82, CONTENT_Y + 18, 50, 10, c.away ? 'Kit: away' : 'Kit: home', { col: C.dark, size: 6 })) { c.away = !c.away; saveGame(game); }
      if (c.mode === 'cup') {
        g.card(142, CONTENT_Y + 17, 36, 52, NIGHT);
        drawCup(g, W / 2, CONTENT_Y + 21, 42);
        drawFlag(g, team.id, 63, CONTENT_Y + 35, 21, 14);
        drawFlag(g, opp.id, 236, CONTENT_Y + 35, 21, 14);
      } else g.label('v', W / 2, CONTENT_Y + 34, 13, C.gold, { align: 1, display: true });
      if (c.mode === 'cup') cupPath(g, c, 14, CONTENT_Y + 82, 294);
      else g.label(record, W / 2, CONTENT_Y + 82, 7, C.ink, { align: 1 });
      const pulse = 0.5 + 0.5 * Math.sin(this.t * 4);
      g.card(6, 134, 204, 40, C.gold, 0.25 + 0.2 * pulse);
      if (button(game, g, 8, 136, 200, 36, 'KICK OFF', { primary: true, size: 16 })) {
        const us = { ...sideFromTeam(team, c.morale), ...kits.us }, them = { ...sideFromTeam(opp, 60, easeOf(c)), ...kits.them };
        game.go(new MatchScene(game, us, them, f.stage !== '', (c.rngS ^ (c.year * 7919 + comp.r * 104729)) >>> 0,
          () => game.go(afterRound(game)), undefined, result => settleFixture(game, c, f, result)));
        return;
      }
      drawMatchBall(g, 30, 154, 2);
      if (button(game, g, 214, 136, 98, 36, 'SIM GAME', { size: 10 })) { game.go(new SimulationScene(game, c, f)); return; }
    } else {
      const champ = comp.done && comp.champion === uid;
      const msg = comp.done ? `${tc(comp.name)} won by ${tc(c.teams[comp.champion].name)}`
        : c.stage === 'worldcup' && !c.wcTeamId ? 'Watching from home' : gi >= 0 && comp.rounds[comp.r][0].stage ? 'You are out. The knockouts go on without you' : 'No fixture this week';
      if (champ) g.label('Champions!', W / 2, CONTENT_Y + 24, 22, C.gold, { align: 1, display: true });
      g.label(msg, W / 2, CONTENT_Y + (champ ? 54 : 36), 9, C.ink, { align: 1 });
      g.label(record, W / 2, CONTENT_Y + 78, 7, C.dim, { align: 1 });
      if (button(game, g, 8, 136, 304, 36, 'Continue', { primary: true, size: 13 })) { proceed(c); saveGame(game); game.go(c.stage === 'season' || c.stage === 'worldcup' ? new MatchCentreScene(game) : route(game)); return; }
    }
  }
}

export class TableScene implements Scene {
  private ci: number; private gi = 0; private finals = false;
  constructor(private game: Game) {
    const c = game.career!, comps = this.comps(), ac = activeComp(c);
    this.ci = Math.max(0, comps.indexOf(ac));
    const uid = activeTeamId(c);
    this.gi = Math.max(0, ac.groups.findIndex(gr => gr.includes(uid)));
  }
  // a World Cup tournament has only the World Cup to show
  private comps(): Comp[] { return [activeComp(this.game.career!)]; }
  update() {}
  draw(g: Gfx) {
    const game = this.game;
    if (chrome(game, g, 3)) return;
    this.body(g, CONTENT_Y);
  }
  // The table (or pools) and the finals of the competition this career is in, and no other.
  body(g: Gfx, y: number) {
    const game = this.game;
    const c = game.career!, comps = this.comps(), comp = comps[Math.min(this.ci, comps.length - 1)], uid = activeTeamId(c) || c.teamId;
    if (comp.ko > 0) {
      const tabs = comp.groups.length > 1 ? comp.groups.map((_, i) => (comp.groups.length > 4 ? '' : 'Pool ') + 'ABCDEF'[i]) : ['Table'];
      tabs.push('Finals');
      const w2 = Math.floor(304 / tabs.length);
      tabs.forEach((t, i) => {
        const isF = i === tabs.length - 1, on = isF ? this.finals : !this.finals && this.gi === i;
        if (button(game, g, 8 + i * w2, y, w2 - 3, 11, t, { col: on ? C.blue : C.panel, size: 7 })) { this.finals = isF; if (!isF) this.gi = i; }
      });
      y += 14;
    }
    if (this.finals) {
      const ko = comp.rounds.flat().filter(f => f.stage);
      if (!ko.length) g.label('The finals start after the last round', 8, y + 4, 8, C.dim);
      // a long knockout list (a World Cup has 15 ties) goes in two columns
      const two = ko.length > 9, per = two ? Math.ceil(ko.length / 2) : ko.length, kh = Math.min(11, Math.floor((H - y - 16) / Math.max(1, per)));
      ko.forEach((f, i) => {
        const x0 = two && i >= per ? 160 : 0, yy = y + 2 + (two && i >= per ? i - per : i) * kh, mine = f.h === uid || f.a === uid, size = Math.min(two ? 6.5 : 8, kh - 2.5);
        const mid = x0 + (two ? 96 : 162);
        g.label(two ? f.stage : stageName(f.stage), x0 + 8, yy, size - 0.5, C.dim);
        g.label(tc(c.teams[f.h].name), mid - 12, yy, size, mine ? C.gold : C.ink, { align: 2 });
        g.label(f.played ? `${f.hs} - ${f.as}` : 'v', mid, yy, size, C.ink, { align: 1, bold: true });
        g.label(tc(c.teams[f.a].name), mid + 12, yy, size, mine ? C.gold : C.ink);
      });
      if (comp.done) g.label(`Champions: ${tc(c.teams[comp.champion].name)}`, W / 2, H - 13, 10, C.gold, { align: 1, display: true });
      return;
    }
    const rows = standings(comp, Math.min(this.gi, comp.groups.length - 1));
    const rh = Math.min(11, Math.floor((H - y - 12) / rows.length));
    const xs = [150, 172, 194, 216, 250, 278, 308];
    ['P', 'W', 'D', 'L', 'For', 'Agst', 'Pts'].forEach((h, i) => g.label(h, xs[i], y, 6.5, C.dim, { align: 2 }));
    rows.forEach((s, i) => {
      const yy = y + 9 + i * rh, r = s.row, me = s.id === uid;
      if (me) g.card(6, yy - 1, 308, rh, C.panel2); else if (i % 2) g.card(6, yy - 1, 308, rh, C.panel);
      if (comp.ko && i === comp.ko / comp.groups.length) g.rect(8, yy - 2, 304, 1, C.gold, 0.6);
      const size = Math.min(8, rh - 2.5);
      g.label(String(i + 1), 16, yy, size, C.dim, { align: 2 });
      g.label(tc(c.teams[s.id].name), 22, yy, size, me ? C.gold : C.ink, { bold: me });
      [r.p, r.w, r.d, r.l, r.pf, r.pa, r.pts].forEach((v, k) => g.label(String(v), xs[k], yy, size, k === 6 ? C.gold : C.ink, { align: 2, bold: k === 6 }));
    });
  }
}

export class FixturesScene implements Scene {
  private view = 0; private table: TableScene;
  constructor(private game: Game, view = 0) { this.view = view; this.table = new TableScene(game); }
  update() {}
  draw(g: Gfx) {
    const game = this.game;
    if (chrome(game, g, 3)) return;
    const c = game.career!, comp = activeComp(c), uid = activeTeamId(c) || c.teamId;
    // one page, three views
    ['Fixtures', 'Results', 'Standings'].forEach((name, i) => {
      if (button(game, g, 8 + i * 68, CONTENT_Y, 65, 13, i === 2 && c.mode === 'cup' ? 'Cup draw' : name, { col: this.view === i ? C.gold : C.panel, primary: this.view === i, size: 7.5 })) {
        if (i === 2 && c.mode === 'cup') game.go(new CupMapScene(game));
        else this.view = i;
      }
    });
    g.label(tc(comp.name), 312, CONTENT_Y + 3, 7.5, C.dim, { align: 2 });
    const y0 = CONTENT_Y + 17;
    if (this.view === 2) { this.table.body(g, y0); return; }
    const mine = comp.rounds.map((round, ri) => ({ f: round.find(x => x.h === uid || x.a === uid), ri })).filter(o => o.f && (this.view === 1) === o.f.played);
    if (!mine.length) g.label(this.view === 1 ? 'No results yet' : comp.done ? 'No fixtures remaining' : 'No more fixtures drawn yet', 8, y0 + 6, 8, C.dim);
    const rh = Math.min(12, (H - y0 - 4) / Math.max(1, mine.length));
    mine.forEach((o, n) => {
      const f = o.f!, y = y0 + 2 + n * rh, home = f.h === uid, opp = c.teams[home ? f.a : f.h];
      const us = home ? f.hs : f.as, th = home ? f.as : f.hs, next = o.ri === comp.r && !f.played, size = Math.min(8, rh - 3);
      if (next) g.card(6, y - 1.5, 308, rh, C.panel2); else if (n % 2) g.card(6, y - 1.5, 308, rh, C.panel);
      g.label(f.stage ? stageName(f.stage) : `Round ${o.ri + 1}`, 10, y, size, C.dim);
      kitBadge(g, 62, y, opp, 6, size);
      g.label(tc(opp.name), 72, y, size, next ? C.gold : C.ink, { bold: next });
      g.label(home ? 'Home' : 'Away', 190, y, size, C.dim);
      if (f.played) g.label(`${us > th ? 'Won' : us === th ? 'Drew' : 'Lost'} ${us}-${th}`, 308, y, size, us > th ? C.gold : us === th ? C.ink : C.red, { align: 2, bold: true });
      else if (next) g.label('Next', 308, y, size, C.gold, { align: 2, bold: true });
    });
  }
}

// Facilities, the Training Ground and the trophy cabinet.
export class ClubScene implements Scene {
  constructor(private game: Game) {}
  update() {}
  draw(g: Gfx) {
    const game = this.game;
    if (chrome(game, g, 0)) return;
    const c = game.career!;
    const fac: ['train' | 'med', string, string][] = [
      ['train', 'Training centre', 'Players improve more each off-season'],
      ['med', 'Medical room', 'Faster recovery and fewer injuries'],
    ];
    fac.forEach(([k, name, blurb], i) => {
      const y = CONTENT_Y + i * 30, lvl = c.fac[k];
      g.card(8, y, 196, 27, C.panel);
      g.label(name, 14, y + 3, 9, C.ink, { bold: true });
      g.label(blurb, 14, y + 15, 6.5, C.dim);
      for (let n = 0; n < 3; n++) g.card(108 + n * 8, y + 5, 6, 6, n < lvl ? C.gold : C.panel2);
      if (lvl >= 3) g.label('Maxed', 172, y + 4, 7.5, C.gold, { align: 1, bold: true });
      else if (button(game, g, 142, y + 3, 58, 13, `Upgrade: ${FAC_COST[k][lvl]}`, { off: c.credits < FAC_COST[k][lvl], primary: true, size: 7 })) { upgrade(c, k); saveGame(game); }
    });
    // the Training Ground: the coaching board for set plays (switched off for now: SET_PLAYS_ENABLED in plays.ts)
    if (SET_PLAYS_ENABLED) {
      g.card(8, CONTENT_Y + 60, 196, 34, C.panel);
      g.label('Training Ground', 14, CONTENT_Y + 63, 10, C.gold, { display: true });
      g.label('Draw set plays and call them in a match', 14, CONTENT_Y + 77, 6.5, C.dim);
      if (button(game, g, 146, CONTENT_Y + 65, 52, 22, 'Open', { primary: true, size: 9 })) { game.go(new TrainingScene(game, () => new ClubScene(game))); return; }
    }
    if (button(game, g, 120, 156, 80, 16, 'Back', { primary: true, size: 7.5 })) { game.go(new MyCareerScene(game)); return; }
    g.card(210, CONTENT_Y, 102, 94, C.panel);
    g.label('Trophy cabinet', 216, CONTENT_Y + 3, 8, C.gold, { bold: true });
    if (!c.trophies.length) g.label('Empty for now', 216, CONTENT_Y + 16, 7, C.dim);
    c.trophies.slice(-7).forEach((tr, i) => {
      const wc = /WORLD/i.test(tr);
      if (wc) drawTrophy(g, 220, CONTENT_Y + 24 + i * 10, 0.6);
      g.label(tc(tr).replace(' Of Nations', ''), wc ? 226 : 216, CONTENT_Y + 16 + i * 10, 6.5, C.ink);
    });
    g.label(`Reputation ${Math.round(c.rep)}   Morale ${Math.round(c.morale)}   Every match earns credits`, 8, 140, 7, C.dim);
    if (button(game, g, 8, 156, 80, 16, isMuted() ? 'Sound off' : 'Sound on', { size: 7.5 })) setMuted(!isMuted());
    if (button(game, g, 232, 156, 80, 16, 'Save and quit', { size: 7.5 })) { saveGame(game); game.go(new TitleScene(game)); }
  }
}

function offerCard(g: Gfx, y: number, t: Team, sub: string) {
  g.card(8, y, 304, 26, C.panel);
  kitBadge(g, 14, y + 4, t, 12, 18);
  g.label(tc(t.name), 32, y + 3, 10, C.ink, { display: true });
  g.label(sub, 32, y + 16, 6.5, C.dim);
  pips(g, 224, y + 10, stars(teamRatings(t).ovr), true);
}

export class WcPickScene implements Scene {
  constructor(private game: Game) {}
  update() {}
  draw(g: Gfx) {
    const game = this.game, c = game.career!;
    g.rect(g.left, 0, g.vw, H, C.bg);
    topBar(g, 'World Championship', String(c.year));
    drawTrophy(g, W - 40, 50, 2);
    g.label('National unions want you for the tournament. Your club job is safe.', 8, 24, 8, C.ink);
    g.label('Pick a team to take to the World Championship.', 8, 34, 7.5, C.dim);
    c.offers.forEach((id, i) => {
      const t = c.teams[id], y = 48 + i * 30;
      offerCard(g, y, t, 'National team');
      if (button(game, g, 232, y + 4, 74, 18, 'Take the job', { primary: true, size: 8 })) { pickWc(c, id); saveGame(game); game.go(new MatchCentreScene(game)); }
    });
    if (button(game, g, 8, 152, 160, 20, 'Watch from home (simulate)', { size: 8 })) { pickWc(c, null); saveGame(game); game.go(route(game)); }
  }
}

export class OffseasonScene implements Scene {
  private page = 0; private offers = false;
  constructor(private game: Game) {}
  update() {}
  draw(g: Gfx) {
    const game = this.game, c = game.career!, per = 10;
    g.rect(g.left, 0, g.vw, H, C.bg);
    topBar(g, 'Off-season', String(c.year));
    if (!this.offers) {
      const lines = c.report.slice(this.page * per, this.page * per + per);
      lines.forEach((l, i) => g.label(tc(l), 10, 25 + i * 12.5, i === 0 && this.page === 0 ? 10 : 8,
        i === 0 && this.page === 0 ? C.gold : /RETIRED|LEFT|DROPPED/.test(l) ? C.red : /IMPROVED|RE-SIGNED/.test(l) ? C.gold : C.ink, { bold: i === 0 && this.page === 0 }));
      const more = (this.page + 1) * per < c.report.length;
      if (button(game, g, 212, 154, 100, 20, more ? 'More' : 'Job offers', { primary: true, size: 9 })) { if (more) this.page++; else this.offers = true; }
      return;
    }
    const cur = c.teams[c.teamId];
    g.label(c.offers.length ? 'Other teams have noticed your work:' : 'No offers this year. Keep building your reputation.', 8, 25, 8.5, C.ink);
    c.offers.forEach((id, i) => {
      const t = c.teams[id], y = 40 + i * 30;
      offerCard(g, y, t, c.comps.north.groups[0].includes(t.id) ? tc(c.comps.north.name) : tc(c.comps.south.name));
      if (button(game, g, 232, y + 4, 74, 18, 'Accept', { col: C.blue, size: 8 })) { startNextYear(c, id); saveGame(game); game.go(route(game)); }
    });
    if (button(game, g, 8, 150, 304, 24, `Stay with ${tc(cur.name)}`, { primary: true, size: 11 })) { startNextYear(c); saveGame(game); game.go(route(game)); }
  }
}
