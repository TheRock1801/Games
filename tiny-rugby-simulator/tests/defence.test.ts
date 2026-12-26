import { describe, it, expect } from 'vitest';
import { newCareer } from '../src/career/career';
import { Game } from '../src/engine/game';
import { Gfx } from '../src/engine/gfx';
import { Rng } from '../src/engine/rng';
import { DEFENCE_WINDOW, SIM_STEP } from '../src/match/match';
import { attackShape, simOpp, type OppStart } from '../src/match/oppsim';
import { sideFromTeam } from '../src/match/side';
import { MatchScene } from '../src/ui/matchscene';

const start: OppStart = { x: 32, kind: 'turnover' };
function setup(st = start, seed = 11) {
  const { teams } = newCareer(7, 'NZL', 'cup');
  const us = sideFromTeam(teams.NZL), them = sideFromTeam(teams.HKG);
  const labels: string[] = [];
  const gfx = new Gfx({ globalAlpha: 1, fillStyle: '', fillRect() {}, fillText(t) { labels.push(t); } });
  gfx.resize(844, 390);
  const game = new Game(gfx, { get: () => '1', set() {}, del() {} });
  const scene = new MatchScene(game, us, them, false, seed, () => {});
  game.go(scene);
  const m = scene.m;
  m['startOpp'](st);
  const tap = (x: number, y: number) => {
    for (const t of ['down', 'up'] as const) game.push({ t, id: 1, x, y });
    game.frame(1 / 60);
  };
  return { game, m, tap, labels, opts: { us: us.name, name: them.name, att: them.att, def: us.def, kick: them.kick } };
}

describe('opposition possession', () => {
  it('keeps the original result, random state and total playback time when untouched', () => {
    const { m, opts } = setup();
    const rng = new Rng(m.rng.s);
    const expected = simOpp(start, opts, rng);
    expect(m.sim).toBeNull();
    m.update(DEFENCE_WINDOW);
    expect(m.sim).toEqual(expected);
    expect(m.rng.s).toBe(rng.s);
    m.update(expected.lines.length * SIM_STEP + 1.59 - DEFENCE_WINDOW);
    expect(m.mode).toBe('oppsim');
    m.update(0.02);
    expect(m.mode).not.toBe('oppsim');
    expect(m.score[1]).toBe(expected.pts);
  });

  it('lets a tap skip directly to the result, including near the decision deadline', () => {
    const { m, tap, opts } = setup();
    const expected = simOpp(start, opts, new Rng(m.rng.s));
    m.update(DEFENCE_WINDOW - 0.05);
    tap(160, 90);
    expect(m.sim).toEqual(expected);
    expect(m.mode).toBe('oppsim');
    expect(m.simFrame).toBeGreaterThanOrEqual(expected.lines.length);
    tap(160, 90);
    expect(m.mode).not.toBe('oppsim');
  });

  it.each([[37, 'Rush'], [283, 'Drift']] as const)('locks the call at x=%d without also skipping or rerolling', (x, name) => {
    const { m, game, tap, labels } = setup();
    game.frame(1 / 60);
    expect(labels).toContain('Rush');
    expect(labels).toContain('Drift');
    tap(x, 80);
    const outcome = m.sim!, state = m.rng.s;
    expect(outcome.read).toMatch(new RegExp('^' + name));
    expect(labels).toContain(outcome.read);
    expect(m.simFrame).toBeLessThan(1);
    expect(game.tap).toBeNull();
    m.callDefence('rush');
    m.callDefence('drift');
    m.tap();
    expect(m.sim).toBe(outcome);
    expect(m.rng.s).toBe(state);
  });

  it('omits irrelevant calls during a penalty kick', () => {
    const { m, game, labels } = setup({ x: 21, kind: 'penalty' });
    game.frame(1 / 60);
    expect(m.defence).toBeNull();
    expect(labels).not.toContain('Rush');
    expect(labels.some(t => t.includes('Hong Kong China'))).toBe(true);
  });

  it('keeps country names intact in opposition commentary', () => {
    const { game, m, labels } = setup();
    m.callDefence('drift');
    m.sim!.lines = ['TURNOVER! NEW ZEALAND WIN THE RUCK - NEW ZEALAND 22', 'TRY TO HONG KONG CHINA AFTER 1 PHASES'];
    m.sim!.track = [15, 0];
    m.tap();
    game.frame(1 / 60);
    expect(labels).toContain('Turnover! New Zealand win the ruck - New Zealand 22');
    expect(labels).toContain('Try to Hong Kong China after 1 phase');
  });

  it('rewards reading the formation while still allowing the attackers to switch', () => {
    const teams = { att: 80, def: 80, pack: 80, kick: 80, name: 'Wales' };
    expect(attackShape({ kind: 'scrum', x: 10 }, teams)).toBe('tight');
    expect(attackShape(start, teams)).toBe('wide');
    for (const shape of ['wide', 'tight'] as const) {
      let rush = 0, drift = 0;
      const reads = new Set<string | undefined>();
      for (let seed = 1; seed <= 1500; seed++) {
        const r = simOpp(start, teams, new Rng(seed), { call: 'rush', shape });
        const d = simOpp(start, teams, new Rng(seed), { call: 'drift', shape });
        rush += r.pts; drift += d.pts;
        reads.add(r.read);
      }
      expect(reads.size).toBe(2);
      expect(shape === 'wide' ? rush - drift : drift - rush).toBeGreaterThan(150);
    }
  });
});
