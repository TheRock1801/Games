// Tiny League Simulator: the rugby league rules (2026-12-02).
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/engine/rng';
import { newCareer } from '../src/career/career';
import { sideFromTeam } from '../src/match/side';
import { Match } from '../src/match/match';
import { simOpp } from '../src/match/oppsim';

const sides = () => { const c = newCareer(7, 'BRI'); return { us: sideFromTeam(c.teams.BRI), them: sideFromTeam(c.teams.MEL) }; };

describe('rugby league rules', () => {
  it('a set is six tackles: the sixth is a handover', () => {
    const { us, them } = sides();
    const m = new Match(us, them, new Rng(1)) as any;
    m.startPlay({ x: 40, y: 25, kind: 'ruck' });
    expect(m.tackles).toBe(0);
    for (let n = 1; n <= 5; n++) { m.onRuck(m.play); expect(m.tackles).toBe(n); expect(m.mode).not.toBe('banner'); }
    m.onRuck(m.play);
    expect(m.mode).toBe('banner'); expect(m.banner.title).toBe('HANDOVER');
    // a new possession is a new set
    m.startPlay({ x: 40, y: 25, kind: 'tap' });
    expect(m.tackles).toBe(0);
  });

  it('a try is four, a penalty goal two, a field goal one', () => {
    const { us, them } = sides();
    const m = new Match(us, them, new Rng(1)) as any;
    m.startPlay({ x: 40, y: 25, kind: 'open' });
    m.onPlayEnd(m.play, { k: 'try', x: 100, y: 25, who: 0 });
    expect(m.score[0]).toBe(4);
    m.onPlayEnd(m.play, { k: 'dropgoal', good: true });
    expect(m.score[0]).toBe(5);
    m.gkKind = 'pen'; m.onGoalKick(true);
    expect(m.score[0]).toBe(7);
    m.gkKind = 'conv'; m.onGoalKick(true);
    expect(m.score[0]).toBe(9);
  });

  it('their possessions score only rugby league amounts, and are played as sets', () => {
    const totals = new Set<number>();
    let lines = 0;
    for (let s = 1; s <= 300; s++) {
      const r = simOpp({ x: 60, kind: 'turnover' }, { us: 'Broncos', name: 'Storm', att: 80, def: 72, kick: 78 }, new Rng(s));
      totals.add(r.pts);
      lines += r.lines.filter(l => /TACKLE|LAST/.test(l)).length;
    }
    for (const p of totals) expect([0, 1, 2, 4, 6]).toContain(p);
    expect(totals.has(4) || totals.has(6)).toBe(true);
    expect(lines).toBeGreaterThan(0);
  });
});
