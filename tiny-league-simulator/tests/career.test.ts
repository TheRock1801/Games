import { describe, expect, it } from 'vitest';
import { Rng } from '../src/engine/rng';
import { advance, newComp, record, roundRobin, simFixture, standings } from '../src/career/competition';
import {
  CAP, START_YEAR, candidates, capUsed, finishRound, newCareer, pickWc, proceed, sign, startNextYear, train, upgrade, userFixture,
} from '../src/career/career';
import { CLUB_IDS, NATION_IDS, URC_IDS, WC_POOLS } from '../src/data/teams';
import type { Career, Comp } from '../src/career/types';

describe('fixtures', () => {
  for (const n of [12, 6, 5]) {
    it(`round robin of ${n}: every pair meets once`, () => {
      const ids = Array.from({ length: n }, (_, i) => 'T' + i);
      const rounds = roundRobin(ids, new Rng(n));
      const seen = new Set<string>();
      for (const r of rounds) {
        const inRound = new Set<string>();
        for (const f of r) {
          const k = [f.h, f.a].sort().join('-');
          expect(seen.has(k)).toBe(false); seen.add(k);
          expect(inRound.has(f.h) || inRound.has(f.a)).toBe(false); inRound.add(f.h); inRound.add(f.a);
        }
      }
      expect(seen.size).toBe((n * (n - 1)) / 2);
    });
  }
});

describe('table', () => {
  it('awards 4 for a win, bonus points for 4 tries and a close loss', () => {
    const c = newComp('north', 'X', [['A', 'B']], 0, new Rng(1));
    const f = c.rounds[0][0];
    record(c, f, 30, 25, 4, 3);
    expect(c.table[f.h]).toMatchObject({ w: 1, pts: 5, bp: 1 });
    expect(c.table[f.a]).toMatchObject({ l: 1, pts: 1, bp: 1 });
    expect(standings(c, 0)[0].id).toBe(f.h);
  });
});

describe('competitions run to a champion', () => {
  const c = newCareer(42, 'BRI');
  const run = (comp: Comp) => {
    let guard = 0; const rng = new Rng(7);
    while (!comp.done && guard++ < 50) {
      for (const f of comp.rounds[comp.r]) if (!f.played) simFixture(comp, f, c.teams, rng);
      advance(comp);
    }
    return comp;
  };
  // Tiny League Simulator: the NRL (17 clubs, top eight) and Super League (12 clubs, top four)
  it('NRL: 17 clubs, 17 rounds, then quarters, semis and a final', () => {
    const s2 = run(newComp('south', 'S', [CLUB_IDS], 8, new Rng(3)));
    expect(CLUB_IDS.length).toBe(17);
    expect(s2.done).toBe(true); expect(s2.rounds.length).toBe(17 + 3); expect(CLUB_IDS).toContain(s2.champion);
  });
  it('Super League: 12 clubs, 11 rounds, semis and a final', () => {
    const n = run(newComp('north', 'N', [URC_IDS], 4, new Rng(3)));
    expect(URC_IDS.length).toBe(12);
    expect(n.done).toBe(true); expect(n.rounds.length).toBe(11 + 2); expect(URC_IDS).toContain(n.champion);
  });
  it('a table-only league still works: 6 teams, 5 rounds, the table decides', () => {
    const n = run(newComp('north', 'N', [URC_IDS.slice(0, 6)], 0, new Rng(3)));
    expect(n.rounds.length).toBe(5); expect(n.champion).toBe(standings(n, 0)[0].id);
  });
  it('World Cup: four pools of four, the top two of each into the quarter-finals', () => {
    expect(WC_POOLS.flat().length).toBe(16); expect(new Set(WC_POOLS.flat()).size).toBe(16);
    for (const id of WC_POOLS.flat()) expect(NATION_IDS).toContain(id);
    const w = run(newComp('world', 'W', WC_POOLS, 8, new Rng(3)));
    expect(w.done).toBe(true);
    expect(w.rounds.length).toBe(3 + 3); // three pool rounds, then quarters, semis, final
    const qf = w.rounds[3];
    expect(qf.length).toBe(4);
    for (let g = 0; g < 4; g++) for (const t of standings(w, g).slice(0, 2)) expect(qf.some(x => x.h === t.id || x.a === t.id)).toBe(true);
    for (const x of w.rounds.flat().filter(x => x.stage)) expect(x.hs).not.toBe(x.as);
  });
  it('world: pools, quarters, semis, final with no drawn knockouts', () => {
    const pools = [0, 1, 2, 3].map(i => NATION_IDS.slice(i * 4, i * 4 + 4));
    const w = run(newComp('world', 'W', pools, 8, new Rng(3)));
    expect(w.done).toBe(true); expect(w.rounds.length).toBe(6);
    for (const f of w.rounds.flat().filter(f => f.stage)) expect(f.hs).not.toBe(f.as);
  });
});

function simYears(c: Career, years: number, switchTeams: boolean) {
  let guard = 0;
  while (c.year < START_YEAR + years && guard++ < 5000) {
    if (c.stage === 'wcpick') pickWc(c, guard % 2 ? c.offers[0] : null);
    else if (c.stage === 'offseason') startNextYear(c, switchTeams && c.offers.length ? c.offers[0] : undefined);
    else if (userFixture(c)) finishRound(c);
    else proceed(c);
  }
  expect(guard).toBeLessThan(5000);
}

describe('career', () => {
  it('runs nine years including two World Cups and team changes', () => {
    const c = newCareer(99, 'GLD');
    simYears(c, 9, true);
    expect(c.year).toBe(START_YEAR + 9);
    for (const t of Object.values(c.teams)) {
      expect(t.roster.length).toBe(12);
      for (const p of t.roster) for (const k of ['spd', 'str', 'hnd', 'kck', 'sta', 'age', 'salary'] as const) expect(Number.isFinite(p[k])).toBe(true);
    }
    expect(JSON.parse(JSON.stringify(c))).toEqual(c);
  });
  it('a nation coach takes their own team to the World Cup in 2027', () => {
    const c = newCareer(5, 'WAL');
    let guard = 0;
    while (c.stage !== 'worldcup' && guard++ < 500) {
      if (c.stage === 'offseason') startNextYear(c); else if (userFixture(c)) finishRound(c); else proceed(c);
    }
    expect(c.wcTeamId).toBe('WAL'); expect(c.year).toBe(2027);
    expect(userFixture(c) !== null || c.comps.world!.rounds[0].every(f => f.h !== 'WAL' && f.a !== 'WAL')).toBe(true);
  });
  it('is deterministic for a seed', () => {
    const a = newCareer(1234, 'PEN'), b = newCareer(1234, 'PEN');
    simYears(a, 3, false); simYears(b, 3, false);
    expect(a).toEqual(b);
  });
  it('signing never breaks the cap and swaps the old player into the market', () => {
    const c = newCareer(8, 'GLD'), t = c.teams.GLD;
    const cand = candidates(c, 0)[0], old = t.roster[0];
    const ok = sign(c, 0, cand);
    if (ok) { expect(t.roster[0]).toBe(cand); expect(c.market).toContain(old); }
    expect(capUsed(t)).toBeLessThanOrEqual(CAP);
  });
  it('training and upgrades spend credits', () => {
    const c = newCareer(8, 'GLD'); c.credits = 4; // a training point is 1, the first training-centre level 3
    const before = c.teams.GLD.roster[9].spd;
    expect(train(c, 9, 'spd')).toBe(true); expect(c.teams.GLD.roster[9].spd).toBe(before + 1);
    expect(upgrade(c, 'train')).toBe(true); expect(c.credits).toBe(0); expect(upgrade(c, 'med')).toBe(false);
  });
});

describe('World Cup tournament mode', () => {
  it('starts in the pool stage with the chosen nation and plays through to a champion', () => {
    const c = newCareer(31, 'FIJ', 'cup');
    expect(c.mode).toBe('cup'); expect(c.stage).toBe('worldcup'); expect(c.wcTeamId).toBe('FIJ');
    expect(c.comps.world!.groups.length).toBe(4);
    let guard = 0;
    while (!c.comps.world!.done && guard++ < 200) { if (userFixture(c)) finishRound(c); else proceed(c); }
    expect(c.comps.world!.done).toBe(true);
    expect(NATION_IDS).toContain(c.comps.world!.champion);
    proceed(c); // nothing follows a finished tournament
    expect(c.stage).toBe('worldcup');
  });
  it('a club career is in the league its team plays in', () => {
    expect(userFixture(newCareer(3, 'WIG'))).not.toBeNull();
    const c = newCareer(3, 'WIG');
    expect(c.comps.north.groups[0]).toContain('WIG'); expect(c.comps.south.groups[0].length).toBe(17);
  });
});
