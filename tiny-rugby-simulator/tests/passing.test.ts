import { describe, expect, it } from 'vitest';
import { newCareer } from '../src/career/career';
import { Game } from '../src/engine/game';
import { Gfx } from '../src/engine/gfx';
import { Rng } from '../src/engine/rng';
import { AttackPlay, MID } from '../src/match/attack';
import { sideFromTeam } from '../src/match/side';
import { MatchScene } from '../src/ui/matchscene';

const cup = newCareer(47, 'NZL', 'cup');
const us = sideFromTeam(cup.teams.NZL), them = sideFromTeam(cup.teams.AUS);
const start = { x: 40, y: MID, kind: 'ruck' } as const;
const play = (seed = 1) => new AttackPlay(us.runners, them.tacklers, start, new Rng(seed));

describe('pass direction and support', () => {
  it('turns the slightly forward thumb angle into a flat throw to either side, without losing power', () => {
    const p = play(), c = p.att[p.carrier];
    for (const side of [-1, 1]) {
      // The 49 by 114 pixel pull seen on a phone. Across the pitch the camera scale is 5/9.
      const a = p.aim(49, side * 114 * 9 / 5, 1)!;
      expect(a).toMatchObject({ kind: 'pass', x: c.x, y: c.y + side * 24, dist: 24 });
      expect(p.aim(0.3, side, 0.4)?.kind).toBe('pass');
      expect(p.aim(0.32, side, 0.4)).toMatchObject({ kind: 'kick', box: true });
      expect(p.aim(-0.6, side * 0.8, 1)!.x).toBeCloseTo(c.x - 14.4);
    }
  });

  it('never throws forward after handling scatter, from rest or on the run', () => {
    for (let seed = 1; seed <= 96; seed++) {
      const p = play(seed);
      p.att[p.carrier].hnd = 50;
      if (seed % 4 < 2) { p.run(); for (let i = 0; i < 15; i++) p.step(1 / 60); }
      p.release([-0.02, 0, 0.3][seed % 3], seed % 2 ? 1 : -1, 1);
      const b = p.ball;
      expect(b.mode).toBe('pass');
      expect(b.tx).toBeLessThanOrEqual(b.fx);
      expect(Math.hypot(b.tx - b.fx, b.ty - b.fy)).toBeCloseTo(24);
    }
  });

  it('can throw over the inside backs to the previewed wing without consuming randomness during aim', () => {
    const rng = new Rng(73), p = new AttackPlay(us.runners, them.tacklers, start, rng);
    p.att[p.carrier].hnd = 95;
    const state = rng.s, a = p.aim(-0.18, -1, 1)!;
    const receiver = p.passReceiver(a);
    expect(receiver?.pos).toBe('WG');
    expect(rng.s).toBe(state);
    expect(p.state).toBe('ready');
    p.release(-0.18, -1, 1);
    expect(p.att[p.ball.target]).toBe(receiver);
    expect(p.ball.tx).toBeCloseTo(a.x);
    expect(p.ball.ty).toBeCloseTo(a.y);
    for (let i = 0; i < 140 && p.ball.mode === 'pass'; i++) p.step(1 / 60);
    expect(p.catches).toBe(1);
    expect(p.att[p.carrier]).toBe(receiver);
  });

  it('only lets a counterattack pass to a teammate level or behind', () => {
    const willPass = (offset: number) => {
      const rng = new Rng(1), p = new AttackPlay(us.runners, them.tacklers, start, rng);
      rng.chance = () => true;
      p.state = 'counter';
      p.counter = { by: 0, t: 1, passes: 0, cool: 0, pass: null };
      // One chaser pressing the carrier, one possible outlet running across the field.
      p.att.forEach(m => { m.down = 1e9; });
      p.def.forEach(d => { d.stun = 1e9; });
      Object.assign(p.att[0], { x: 38, y: MID, down: 0 });
      Object.assign(p.def[0], { x: 40, y: MID, stun: 0 });
      Object.assign(p.def[1], { x: 40 + offset, y: MID - 5, stun: 0 });
      p.step(1 / 60);
      return p.counter.passes;
    };
    expect(willPass(-0.25)).toBe(0);
    expect(willPass(0)).toBe(1);
    expect(willPass(2)).toBe(1);
  });

  it('does not mark a grounded, bound, distant or out-of-bounds receiver', () => {
    const p = play(), a = p.aim(-0.2, 1, 0.55)!;
    const m = p.att.find((_, i) => i !== p.carrier)!;
    p.att.forEach((runner, i) => { if (i !== p.carrier) runner.down = 5; });
    Object.assign(m, { x: a.x, y: a.y });
    expect(p.passReceiver(a)).toBeUndefined();
    m.down = 0; m.job = 1;
    expect(p.passReceiver(a)).toBeUndefined();
    m.job = 0;
    expect(p.passReceiver(a)).toBe(m);
    expect(p.passReceiver({ ...a, y: -1 })).toBeUndefined();
    expect(p.passReceiver(p.aim(1, 0, 1)!)).toBeUndefined();
    m.x -= 12;
    expect(p.passReceiver(a)).toBeUndefined();
  });
});

describe('landscape pass aiming', () => {
  function scene(kind: 'open' | 'ruck') {
    const labels: string[] = [];
    const g = new Gfx({ fillStyle: '', globalAlpha: 1, fillRect() {}, fillText(s) { labels.push(s); } });
    g.resize(844, 390);
    const game = new Game(g, { get: () => null, set() {}, del() {} });
    const s = new MatchScene(game, us, them, false, 44, () => {}, {
      title: 'Passing', start(m) { m.startPlay({ ...start, kind }); }, onExit() {},
    });
    game.go(s);
    game.frame(1 / 60);
    const touch = (t: 'down' | 'move' | 'up', x: number, y: number, id = 1) => {
      labels.length = 0;
      game.push({ t, x, y, id }); game.frame(1 / 60);
    };
    return { game, touch, labels, p: s.m.play! };
  }

  it.each([
    ['flat', 240, 136], ['back', 280, 48], ['kick', 200, 92],
  ] as const)('keeps a sprinting two-thumb %s release on its intended line', (kind, x, y) => {
    const { game, touch, p } = scene('open');
    const c = p.att[p.carrier];
    c.hnd = 95; // isolate direction here, test handling scatter separately
    touch('down', 52, 90, 2);
    for (let i = 0; i < 75; i++) game.frame(1 / 60);
    expect(c.v).toBeGreaterThan(3);
    touch('down', 255, 90);
    touch('move', x, y);
    expect(p.ball.mode).toBe('held');
    const releaseX = c.x;
    touch('up', x, y);
    const b = p.ball;
    expect(b.fx).toBeCloseTo(releaseX);
    expect(b.mode).toBe(kind === 'kick' ? 'kick' : 'pass');
    if (kind === 'kick') expect(b.tx).toBeGreaterThan(b.fx);
    else if (kind === 'flat') { expect(b.tx).toBeCloseTo(b.fx); expect(b.ty).toBeLessThan(b.fy); }
    else { expect(b.tx).toBeLessThan(b.fx); expect(b.ty).toBeGreaterThan(b.fy); }
  });

  it('shows an offscreen wing, distinguishes space and clears the cue on release', () => {
    const { labels, touch, p } = scene('ruck');
    touch('down', 255, 90);
    touch('move', 275, 150);
    expect(labels).toContain('WG');
    touch('move', 320, 90);
    expect(labels).toContain('SPACE');
    touch('up', 320, 90);
    expect(labels).not.toContain('SPACE');
    expect(p.ball.mode).toBe('pass');
  });
});
