import { describe, expect, it } from 'vitest';
import { newCareer } from '../src/career/career';
import { Game } from '../src/engine/game';
import { Gfx } from '../src/engine/gfx';
import { Rng } from '../src/engine/rng';
import { AttackPlay, FW, MID, type StartCfg } from '../src/match/attack';
import { sideFromTeam } from '../src/match/side';
import { MatchScene } from '../src/ui/matchscene';

const cup = newCareer(47, 'NZL', 'cup');
const nz = sideFromTeam(cup.teams.NZL), aus = sideFromTeam(cup.teams.AUS);
const dt = 1 / 60;
const start = (cfg: Partial<StartCfg> = {}) => new AttackPlay(nz.runners, aus.tacklers,
  { kind: 'open', x: 20, y: MID, ...cfg }, new Rng(47));
const wings = (p: AttackPlay) => p.att.filter(m => m.pos === 'WG');

describe('attacking wing width', () => {
  it('keeps a playable lane on each side even when few backs are free or a wing is absent', () => {
    for (const y of [2, 10, MID, FW - 10, FW - 2]) for (const kind of ['open', 'ruck', 'scrum', 'tap'] as const) {
      const p = start({ kind, y, set: kind === 'scrum' });
      const [a, b] = wings(p);
      expect([a.y, FW - b.y].every(d => d >= 3 && d <= 6)).toBe(true);
      expect([a, b].every(m => m.x < p.att[p.carrier].x)).toBe(true);
    }
    const p = start({ offAtt: nz.runners.findIndex(r => r.pos === 'WG') });
    expect(wings(p)[0].down).toBeGreaterThan(1e8);
    expect(wings(p)[1].y).toBeGreaterThanOrEqual(FW - 6);
  });

  it('runs for the right touchline after disruption and still accelerates upfield', () => {
    const p = start(), [a, b] = wings(p);
    a.y = 12; b.y = FW - 12;
    const before = [a.x, b.x];
    p.run();
    for (let f = 0; f < 140; f++) {
      const y = [a.y, b.y];
      p.step(dt);
      expect(Math.max(Math.abs(a.y - y[0]), Math.abs(b.y - y[1]))).toBeLessThan(0.1);
    }
    expect([a.y, FW - b.y].every(d => d >= 3 && d <= 6)).toBe(true);
    expect(a.x - before[0]).toBeGreaterThan(5);
    expect(b.x - before[1]).toBeGreaterThan(5);
  });

  it('reforms wide through four live breakdowns without swapping sides', () => {
    const p = start({ kind: 'ruck' }), [a, b] = wings(p);
    let checked = 0, wait = 0;
    p.run();
    for (let f = 0; f < 3000 && checked < 4 && p.state !== 'done'; f++) {
      if (p.state === 'live' && f % 20 === 0) p.drive();
      if (p.state === 'ruck') p.ruckOk = 'won';
      if (p.state === 'ready' && ++wait === 60) {
        expect([a, b].every(m => m.job === 0 && m !== p.att[p.carrier])).toBe(true);
        expect([a.y, FW - b.y].every(d => d >= 3 && d <= 6)).toBe(true);
        checked++; wait = 0; p.run();
      }
      p.step(dt);
    }
    expect(checked).toBe(4);
  });

  it.each([0, 1])('leaves thrower %i on touch until the lineout releases, then recovers width', side => {
    const p = start({ kind: 'lineout', set: true, edge: side * FW });
    const w = wings(p)[side];
    expect(p.att[p.thrower]).toBe(w);
    p.releaseSet();
    for (let i = 0; i < 60; i++) p.step(dt);
    expect(w.job).toBe(1);
    expect(Math.abs(w.y - side * FW)).toBeCloseTo(0.4);
    p.run();
    // Isolate the release from the next tackle, which can bind the thrower again.
    p.def.forEach(d => { d.stun = 1e9; });
    for (let i = 0; i < 135; i++) p.step(dt);
    expect(w.job).toBe(0);
    expect(Math.abs(w.y - side * FW)).toBeGreaterThanOrEqual(3);
    expect(Math.abs(w.y - side * FW)).toBeLessThanOrEqual(6);
  });

  it.each([0, 1])('shows the off-camera wing on side %i, completes a cut-out and lets the carrier cut inside', side => {
    const labels: string[] = [];
    const g = new Gfx({ fillStyle: '', globalAlpha: 1, fillRect() {}, fillText(s) { labels.push(s); } });
    g.resize(844, 390);
    const game = new Game(g, { get: () => null, set() {}, del() {} });
    const s = new MatchScene(game, nz, aus, false, 44, () => {}, {
      title: 'Wide pass', start(m) { m.startPlay({ kind: 'open', x: 20, y: MID }); }, onExit() {},
    });
    game.go(s); game.frame(dt);
    const p = s.m.play!, wing = wings(p)[side], y = side ? 30 : 150;
    game.push({ t: 'down', id: 1, x: 255, y: 90 }); game.frame(dt);
    game.push({ t: 'move', id: 1, x: 275, y }); game.frame(dt);
    expect(labels).toContain('WG');
    labels.length = 0;
    game.push({ t: 'up', id: 1, x: 275, y }); game.frame(dt);
    expect(labels).not.toContain('WG');
    expect(p.ball.tx).toBeLessThan(p.ball.fx);
    expect(p.att[p.ball.target]).toBe(wing);
    for (let f = 0; f < 130 && p.ball.mode === 'pass'; f++) game.frame(dt);
    expect(p.catches).toBe(1);
    expect(p.att[p.carrier]).toBe(wing);
    const before = wing.y;
    game.push({ t: 'down', id: 2, x: 80, y: 90 }); game.frame(dt);
    game.push({ t: 'move', id: 2, x: 80, y: side ? 65 : 115 });
    for (let f = 0; f < 48; f++) game.frame(dt);
    expect((wing.y - before) * (side ? -1 : 1)).toBeGreaterThan(2);
  });
});
