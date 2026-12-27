import { describe, expect, it } from 'vitest';
import { newCareer } from '../src/career/career';
import { Rng } from '../src/engine/rng';
import { FW, MID, type StartCfg } from '../src/match/attack';
import { Match } from '../src/match/match';
import { sideFromTeam } from '../src/match/side';

const { teams } = newCareer(2030, 'NZL', 'cup');
const nz = sideFromTeam(teams.NZL), au = sideFromTeam(teams.AUS);
const dt = 1 / 60;
function passage(cfg: Partial<StartCfg> = {}, swap = false) {
  const m = new Match(swap ? au : nz, swap ? nz : au, new Rng(47011));
  m.startPlay({ kind: 'ruck', x: 24, y: MID, ...cfg });
  const p = m.play!;
  return { m, p, wings: p.def.filter(d => d.pos === 'WG') };
}

describe('defensive wing assignments', () => {
  it('returns each shirt to its own touchline even after both crossed in broken play', () => {
    const { m, wings: [upper, lower] } = passage();
    [upper.y, lower.y] = [lower.y, upper.y];
    // Measure over 250 ms so a single collision-separation frame is not a sprint.
    let largestStride = 0;
    for (let n = 0; n < 40; n++) {
      const y = upper.y, z = lower.y;
      for (let f = 0; f < 15; f++) m.update(dt);
      largestStride = Math.max(largestStride, Math.abs(upper.y - y), Math.abs(lower.y - z));
    }
    expect(largestStride).toBeLessThan(2.2);
    expect(upper.y).toBeLessThan(6);
    expect(lower.y).toBeGreaterThan(FW - 6);
  });

  it('keeps a substitute on the vacant edge when one wing is unavailable', () => {
    for (const offDef of [0, 9]) {
      const { p } = passage({ offDef });
      const edges = p.def.filter(d => d.wing);
      expect(edges).toHaveLength(2);
      expect(edges).not.toContain(p.def[offDef]);
      expect(edges.filter(d => d.pos === 'WG')).toHaveLength(1);
      expect(edges.map(d => d.wingSide).sort()).toEqual([-1, 1]);
    }
  });

  for (const side of [-1, 1]) {
    const edge = (inset: number) => side < 0 ? inset : FW - inset;
    const lane = side < 0 ? 0 : 1;
    describe(side < 0 ? 'upper touchline' : 'lower touchline', () => {
      it('covers a completed cut-out with the near wing and keeps the other side marked', () => {
        for (const swap of [false, true]) {
          const { m, p, wings } = passage({ y: edge(16) }, swap);
          const to = p.att.filter(a => a.pos === 'WG')[lane], from = p.att[p.carrier];
          const dx = to.x - from.x, dy = to.y - from.y;
          p.release(dx, dy, (Math.hypot(dx, dy) - 3) / 21);
          let caught = false, furthestIn = 0;
          for (let f = 0; f < 300 && p.state === 'live'; f++) {
            m.update(dt);
            if (p.ball.mode === 'held' && p.att[p.carrier] === to) caught = true;
            furthestIn = Math.max(furthestIn, FW - edge(wings[1 - lane].y));
          }
          expect(caught).toBe(true);
          expect(furthestIn).toBeLessThan(8);
          expect(p.state).toBe('tackle');
          expect(p.def[p.tk!.by]).toBe(wings[lane]);
        }
      });

      it.each([0.58, 0.62])('reads a wide kick at power %s and beats a prop to the turn without an instant sprint', power => {
        const { m, p, wings } = passage({ kind: 'tap', x: 21, y: edge(19) }, true);
        const wing = wings[lane], prop = p.def.find(d => d.pos === 'PR')!;
        p.release(1, side * 14 / (6 + 49 * power), power);
        expect(p.ball.mode).toBe('kick');
        expect(wing.react).toBeGreaterThan(0);
        m.update(dt);
        expect(wing.v).toBe(0);
        for (let f = 1; f < 20; f++) m.update(dt);
        const early = wing.v;
        for (let f = 20; f < 60; f++) m.update(dt);
        expect(early).toBeGreaterThan(0);
        expect(wing.v).toBeGreaterThan(early);
        expect(wing.v).toBeGreaterThan(4);
        expect(wing.v).toBeGreaterThan(prop.v * 2);
        for (let f = 60; f < 540 && p.state === 'live'; f++) m.update(dt);
        expect(p.state).toBe('counter');
        expect(wing.gas).toBeLessThan(1);
        // In this fixture the deeper lower kick reaches the fullback first.
        // The winger still provides close cover. Both intercept the shorter kick on their side.
        const receiver = p.def[p.counter!.by];
        if (side === 1 && power === 0.62) {
          expect(receiver.pos).toBe('FB');
          expect(Math.hypot(wing.x - receiver.x, wing.y - receiver.y)).toBeLessThan(2);
        } else expect(receiver).toBe(wing);
      });

      it('retreats before contesting an immediate pick even with the runner in reach', () => {
        const { m, p, wings } = passage({ y: edge(6) });
        const wing = wings[lane], line = p.ruck!.x + 1.5;
        // Only strand the wing. All other defenders remain live.
        wing.x = p.att[p.carrier].x; wing.y = p.att[p.carrier].y;
        p.run();
        expect(wing.off).toBe(true);
        for (let f = 0; f < 60 && wing.off; f++) {
          const x = wing.x;
          m.update(dt);
          expect(p.state).toBe('live');
          expect(wing.x).toBeGreaterThan(x);
          expect(wing.x - x).toBeLessThan(0.2);
          expect(wing.off).toBe(wing.x < line);
        }
        expect(wing.x).toBeGreaterThanOrEqual(line);
      });
    });
  }
});
