import { describe, expect, it } from 'vitest';
import { newCareer } from '../src/career/career';
import { Rng } from '../src/engine/rng';
import { AttackPlay, FL, MID, type StartCfg } from '../src/match/attack';
import { sideFromTeam } from '../src/match/side';

const cup = newCareer(47, 'NZL', 'cup');
const nz = sideFromTeam(cup.teams.NZL), au = sideFromTeam(cup.teams.AUS);
const play = (kind: StartCfg['kind'] = 'ruck', x = 40) =>
  new AttackPlay(nz.runners, au.tacklers, { kind, x, y: MID, set: true }, new Rng(73));
const dt = 1 / 60;

// Mark one defender out of position. Keep the rest of the formation in place but
// prevent an unrelated tackle from ending the measurement.
function stranded(gap: number, pos = 'FL') {
  const p = play(), d = p.def.find(t => t.pos === pos)!;
  const line = p.ruck!.x + 1.5;
  for (const other of p.def) if (other !== d) other.stun = 30;
  Object.assign(d, { x: line - gap, y: 8, sta: 80, spd: 80 });
  return { p, d, line };
}

describe('positional pace', () => {
  function run(pos: string, spd = 80, gas = 1) {
    const p = play('open', 20), c = p.att[p.carrier];
    Object.assign(c, { spd, pos, sta: 80, gas });
    p.def.forEach(d => { d.stun = 30; });
    p.run(); p.step(dt);
    const start = c.v;
    for (let f = 1; f < 120; f++) p.step(dt);
    const speed = c.v;
    for (let f = 120; f < 360; f++) p.step(dt);
    return { start, speed, metres: c.x - 20 };
  }

  it('makes a wing accelerate harder and pull clear without flattening individual ratings or gas', () => {
    const wing = run('WG'), lock = run('LK');
    expect(wing.start / lock.start).toBeGreaterThan(1.3);
    expect(wing.speed / lock.speed).toBeGreaterThan(1.2);
    expect(wing.metres - lock.metres).toBeGreaterThan(4);
    expect(run('WG', 67).speed).toBeLessThan(wing.speed);
    expect(run('WG', 80, 0.2).speed).toBeLessThan(wing.speed);
    expect(run('FL', 97).speed).toBeGreaterThan(run('FH', 65).speed);
  });

  it('gives the nine a fast start and keeps broader differences at full pace', () => {
    const positions = ['PR', 'HK', 'LK', 'N8', 'FL', 'FH', 'HB', 'CE', 'FB', 'WG'];
    const speeds = positions.map(pos => run(pos).speed);
    expect(speeds.every((speed, i) => i === 0 || speed > speeds[i - 1])).toBe(true);
    expect(run('HB').start).toBeGreaterThan(run('CE').start);
  });

  it('keeps the loaded rating on either edge of either defence', () => {
    for (const [us, them] of [[nz, au], [au, nz]]) {
      const p = new AttackPlay(us.runners, them.tacklers, { kind: 'open', x: 20, y: MID }, new Rng(54));
      expect(p.def.map(d => d.spd)).toEqual(them.tacklers.map(d => d.spd));
      expect(p.def.filter(d => d.wing)).toHaveLength(2);
    }
  });
});

describe('legal recovery from a phase', () => {
  it.each([0, 0.5, 1.25])('runs straight back without snapping or chasing on a %ss recycle', delay => {
    const { p, d, line } = stranded(8);
    p.att[p.carrier].spd = 60; // isolate crossing before the separate five-metre release
    for (let f = 0; f < 160; f++) {
      if (f === delay * 60) p.run();
      const x = d.x, y = d.y;
      p.step(dt);
      expect(d.x).toBeGreaterThan(x);
      expect(d.x - x).toBeLessThan(0.11);
      expect(d.y).toBeCloseTo(y);
      if (d.x >= line) {
        expect(d.off).toBe(false);
        expect(f * dt).toBeLessThan(1.85);
        return;
      }
      expect(d.off).toBe(true);
    }
    throw Error('Defender never rejoined');
  });

  it('applies the same back-foot line to all unbound players, including the sweeper', () => {
    for (const pos of ['FL', 'FB']) {
      const { p, d } = stranded(0.2, pos);
      p.run();
      expect(d.off).toBe(true);
      for (let i = 0; i < 12; i++) p.step(dt);
      expect(d.off).toBe(false);
    }
  });

  it('does not let a distant pass target or a loose ball release a defender', () => {
    const { p, d, line } = stranded(7);
    p.release(-0.1, 1, 1);
    expect(p.ball.mode).toBe('pass');
    // Artificial deflection beyond the old escape threshold. Normal passes stay flat/back.
    p.ball.tx = line + 13;
    p.step(dt);
    expect(d.off).toBe(true);
    Object.assign(p.ball, { mode: 'bounce', z: 4, vz: 0, x: 40, y: MID, vx: 0, vy: 0 });
    p.step(dt);
    expect(d.off).toBe(true);
  });

  it('keeps a close offside defender out of the initial tackle and passing lane', () => {
    for (const pass of [true, false]) {
      const { p, d } = stranded(2.8);
      d.y = MID + (pass ? 0.5 : 0);
      d.tkl = 99;
      if (pass) p.release(0, 1, 0.8);
      else p.run();
      for (let frame = 0; frame < 12; frame++) p.step(dt);
      expect(d.off).toBe(true);
      expect(p.state).toBe('live');
      expect(p.ball.mode).toBe(pass ? 'pass' : 'held');
      expect(d.st).toBe('cover');
    }
  });

  it('requires five metres by one actual carrier, including lateral movement', () => {
    const { p, d, line } = stranded(18);
    p.run(); p.drift = 1;
    for (let i = 0; i < 180; i++) {
      p.step(dt);
      if (p.runM >= 5) {
        expect(d.x).toBeLessThan(line);
        expect(p.att[p.carrier].x - 40).toBeLessThan(5);
        expect(d.off).toBe(false);
        return;
      }
      expect(d.off).toBe(true);
    }
    throw Error('Carrier never ran five metres');
  });

  it('does not add the pass or the previous carrier’s run to a fresh catch', () => {
    const { p, d, line } = stranded(32);
    p.run();
    while (p.runM < 3 && p.time < 3) p.step(dt);
    const old = p.carrier;
    p.release(-0.18, 1, 1);
    for (let i = 0; i < 150 && p.ball.mode === 'pass'; i++) p.step(dt);
    expect(p.carrier).not.toBe(old);
    p.step(dt);
    expect(p.runM).toBeLessThan(0.2);
    while (p.runM < 3 && p.time < 6) p.step(dt);
    expect(p.runM).toBeGreaterThanOrEqual(3);
    expect(d.x).toBeLessThan(line);
    expect(d.off).toBe(true);
  });

  it('releases defenders on the kick itself, never on the preview', () => {
    const { p, d } = stranded(7);
    p.run();
    expect(p.aim(1, 0, 0.8)?.kind).toBe('kick');
    expect(d.off).toBe(true);
    p.release(1, 0, 0.8);
    expect(p.ball.mode).toBe('kick');
    expect(d.off).toBe(false);
  });

  it('allows bound participants to peel off while requiring the backs to retreat from scrum and lineout marks', () => {
    for (const kind of ['scrum', 'lineout'] as const) {
      const p = play(kind), participant = p.def.find(d => d.bound)!, back = p.def.find(d => !d.bound)!;
      const line = kind === 'scrum' ? p.ruck!.x + 6.5 : 50;
      back.x = line - 2;
      p.releaseSet(); p.run();
      expect(participant.off).toBe(false);
      expect(participant.stun).toBeGreaterThan(0);
      expect(back.off).toBe(true);
      for (let f = 0; f < 60 && back.off; f++) p.step(dt);
      expect(back.x).toBeGreaterThanOrEqual(line);
      expect(back.off).toBe(false);
    }
  });

  it('stops at the try line and avoids competing deep targets on a compressed field', () => {
    const p = play('ruck', 98);
    for (const d of p.def.filter(d => d.sweeper)) {
      expect(d.x).toBeGreaterThanOrEqual(FL);
      for (const q of p.def) if (q !== d) expect(Math.hypot(q.x - d.x, q.y - d.y)).toBeGreaterThan(1.6);
    }
    p.run();
    expect(p.def.some(d => d.off)).toBe(false);
  });

  it('starts tap defenders ten metres away and restart chasers behind their own kicker', () => {
    expect(play('tap').def.every(d => d.x >= 50)).toBe(true);
    for (const x of [50, 78]) {
      const p = play('open', 20);
      p.receiveKick(x, MID, x === 78 ? 'dropout' : 'kickoff');
      expect(p.def.every(d => d.x >= x)).toBe(true);
    }
  });
});
