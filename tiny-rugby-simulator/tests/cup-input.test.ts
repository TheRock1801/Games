import { describe, expect, it } from 'vitest';
import { Game, type PEv, type Store } from '../src/engine/game';
import { Gfx } from '../src/engine/gfx';
import { MatchCentreScene, loadGame } from '../src/ui/menus';
import { MatchScene, TUTORIAL_KEY } from '../src/ui/matchscene';
import { activeComp, finishRound, newCareer, userFixture } from '../src/career/career';
import { saveCareer } from '../src/career/saves';
import { scoreLine } from '../src/ui/ui';

function setup(round = 0) {
  const data = new Map([[TUTORIAL_KEY, '1']]);
  let fail = false, writes = 0;
  const store: Store = {
    get: k => data.get(k) ?? null, del: k => { data.delete(k); },
    set(k, v) {
      if (k.startsWith('trytime.career.')) { writes++; if (fail) return; }
      data.set(k, v);
    },
  };
  const labels: string[] = [];
  const gfx = new Gfx({ fillStyle: '', globalAlpha: 1, fillRect() {}, fillText(t) { labels.push(t); } });
  gfx.resize(1688, 780);
  const game = new Game(gfx, store);
  const cup = game.career = newCareer(91, 'NZL', 'cup');
  for (let i = 0; i < round; i++) finishRound(cup, { us: 35, them: 3, ust: 5, themt: 0 });
  saveCareer(store, cup);
  writes = 0;
  game.go(new MatchCentreScene(game));
  const frame = () => { labels.length = 0; game.frame(1 / 60); };
  function send(t: PEv['t'], x: number, y: number, id = 1) { game.push({ t, id, x, y }); frame(); }
  function tap(x: number, y: number) { send('down', x, y); send('up', x, y); }
  function read() {
    const reopened = new Game(gfx, store);
    expect(loadGame(reopened, cup.id)).toBe(true);
    return reopened.career!;
  }
  function kickoff() {
    tap(75, 148);
    expect(game.scene).toBeInstanceOf(MatchScene);
    return (game.scene as MatchScene).m;
  }
  function complete(tied = false) {
    const m = kickoff();
    // End the opening banner at 80 minutes. Its normal kickoff checks the clock and settles the match.
    m.half = 2; m.clock = 4800; m.score = [10, tied ? 10 : 17]; m.tries = [1, tied ? 1 : 2];
    m.stats.passes = 1; m.stats.breaks = 1;
    m.banner.t = m.banner.dur;
    frame();
    expect(m.done).toBe(true);
    return m;
  }
  return { game, cup, read, send, tap, frame, kickoff, complete, labels, writes: () => writes, fail: (v: boolean) => { fail = v; } };
}

describe('cup persistence and simulation', () => {
  it('records the result in the whistle frame before Continue, even if the game never draws a second frame', () => {
    const a = setup(), fixture = userFixture(a.cup)!;
    a.complete();
    const saved = a.read();
    expect(a.labels).toContain('0 m gained   1 tackler beaten   1 pass');
    expect(saved.record).toEqual({ w: 0, d: 0, l: 1 });
    expect(activeComp(saved).r).toBe(1);
    expect(fixture.played).toBe(true);
    expect(userFixture(saved)).toEqual(userFixture(a.cup));
    for (let i = 0; i < 120; i++) a.frame();
    a.tap(160, 145); a.tap(160, 145);
    expect(a.game.scene).toBeInstanceOf(MatchCentreScene);
    expect(a.writes()).toBe(1);
    expect(a.read()).toEqual(saved);
  });
  it.each([3, 6])('persists a tied knockout once, including its golden point (round index %i)', round => {
    const a = setup(round);
    const m = a.complete(true), saved = a.read();
    expect(m.score.slice().sort()).toEqual([10, 13]);
    expect(m.note).toContain('golden point');
    expect(saved.record.w + saved.record.l).toBe(round + 1);
    const comp = activeComp(saved);
    expect(comp.done).toBe(round === 6);
    const fixture = comp.rounds[round].find(f => [f.h, f.a].includes('NZL'))!;
    expect(fixture.h === 'NZL' ? [fixture.hs, fixture.as] : [fixture.as, fixture.hs]).toEqual(m.score);
    if (round === 6) expect(comp.champion).toBe(fixture.hs > fixture.as ? fixture.h : fixture.a);
    a.frame(); a.tap(160, 145); a.tap(160, 145);
    expect(a.game.scene).toBeInstanceOf(MatchCentreScene);
    expect(a.writes()).toBe(1);
    expect(a.read()).toEqual(saved);
  });
  it('can retry local storage without simulating another round', () => {
    const a = setup();
    a.fail(true); a.complete();
    expect(a.labels).toContain('Retry save');
    expect(activeComp(a.read()).r).toBe(0);
    a.frame(); a.frame(); expect(a.writes()).toBe(1);
    a.fail(false); a.tap(80, 145); a.frame();
    expect(a.labels).not.toContain('Retry save');
    expect(a.read().record).toEqual({ w: 0, d: 0, l: 1 });
    expect(activeComp(a.read()).r).toBe(1);
    expect(a.writes()).toBe(2);
  });
  it('cancel, double tap and back cannot simulate the game, a confirmed match shows the correct score', () => {
    const a = setup(), fixture = userFixture(a.cup)!;
    a.send('down', 265, 145); a.send('cancel', 265, 145); a.send('up', 265, 145);
    expect(a.labels).toContain('SIM GAME');
    a.tap(265, 145); a.tap(265, 145);
    expect(a.labels).toContain('Simulate this match?');
    a.tap(201, 130);
    expect(a.writes()).toBe(0);
    a.tap(265, 145); a.tap(130, 138); a.tap(130, 138); a.frame();
    expect(a.labels).toContain('Simulated result');
    expect(a.labels).toContain(fixture.h === 'NZL' ? `${fixture.hs} - ${fixture.as}` : `${fixture.as} - ${fixture.hs}`);
    a.tap(160, 145);
    expect(a.writes()).toBe(1);
    expect(activeComp(a.read()).r).toBe(1);
  });
});

describe('pointer cancellation and phone layout', () => {
  it.each([[257, 143, 'pass'], [191, 88, 'kick']] as const)('keeps steering when a drawn %s,%s gesture is cancelled and accepts a fresh %s', (x, y, type) => {
    const a = setup(), m = a.kickoff();
    m.startPlay({ x: 44, y: 24, kind: 'open' });
    const p = m.play!;
    a.send('down', 40, 80); a.send('move', 40, 86);
    a.send('down', 245, 88, 2); a.send('move', x, y, 2);
    a.send('cancel', x, y, 2);
    expect(p.ball.mode).toBe('held'); expect(p.drift).toBeGreaterThan(0);
    expect(p.passes).toBe(0); expect(p.driveT).toBe(0);
    a.send('down', 245, 88, 3); a.send('up', x, y, 3);
    expect(p.ball.mode).toBe(type);
  });
  it('does not drive, tap, throw or charge down after an interrupted gesture', () => {
    const a = setup(), m = a.kickoff();
    m.startPlay({ x: 40, y: 22, kind: 'open' });
    m.play!.run();
    a.send('down', 45, 80); a.send('cancel', 45, 80);
    expect(m.play!.driveT).toBe(0); expect(a.game.tap).toBeNull();
    m.startLineout(50, 0);
    a.send('down', 230, 95); a.send('move', 230, 60); a.send('cancel', 230, 60);
    expect(m.lo!.phase).toBe('aim');
    m.startGoalKick('conv', 82, 22);
    a.send('down', 230, 95); a.send('move', 180, 95); a.send('cancel', 180, 95);
    for (let n = 0; n < 230; n++) a.frame();
    expect(m.pk?.phase).toBe('wait');
    a.send('down', 230, 95); a.send('up', 180, 95);
    expect(m.pk?.phase).toBe('fly');
  });
  it('keeps long names separated from a three-digit score inside the card', () => {
    const bounds: [number, number][] = [];
    const g = new Gfx({ fillStyle: '', globalAlpha: 1, fillRect() {} });
    g.label = (s, x, _y, size, _c, style) => {
      const width = g.tw(s, size, style), left = x - (style?.align ?? 0) * width / 2;
      bounds.push([left, left + width]);
    };
    scoreLine(g, 'Hong Kong China', 102, 100, 'United States', 60);
    expect(bounds[0][0]).toBeGreaterThan(25); expect(bounds[2][1]).toBeLessThan(295);
    expect(bounds[1][0] - bounds[0][1]).toBeGreaterThanOrEqual(7);
    expect(bounds[2][0] - bounds[1][1]).toBeGreaterThanOrEqual(7);
  });
});
