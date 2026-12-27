import { describe, expect, it } from 'vitest';
import { activeComp, finishRound, newCareer, userFixture } from '../src/career/career';
import { Game } from '../src/engine/game';
import { Gfx } from '../src/engine/gfx';
import { MatchCentreScene, MyCareerScene, TitleScene } from '../src/ui/menus';
import { cupNext, cupStage } from '../src/ui/cupart';
import { CupMapScene } from '../src/ui/cupmap';
import { TUTORIAL_KEY } from '../src/ui/matchscene';

function phone() {
  const labels: string[] = [];
  const gfx = new Gfx({ fillStyle: '', globalAlpha: 1, fillRect() {}, fillText(t) { labels.push(t); } });
  gfx.resize(1688, 780);
  const game = new Game(gfx, { get: k => k === TUTORIAL_KEY ? '1' : null, set() {}, del() {} });
  const frame = () => { labels.length = 0; game.frame(1 / 60); };
  function tap(x: number, y: number) {
    for (const t of ['down', 'up'] as const) game.push({ t, id: 1, x, y });
    frame(); frame();
  }
  return { game, tap, labels, frame };
}
const win = { us: 42, them: 7, ust: 6, themt: 1 };

describe('championship presentation', () => {
  it('connects the tournament and both draw tabs to the same active fixture', () => {
    const { game, labels, tap, frame } = phone();
    game.go(new TitleScene(game)); frame();
    expect(labels).toContain('WORLD CHAMPIONSHIP');
    tap(160, 150); tap(25, 30); tap(260, 165);
    const c = game.career!, first = userFixture(c)!;
    expect(labels).toContain('POOL A');
    expect(labels).toContain(cupNext(c));
    expect(labels.filter(s => ['New Zealand', 'Hong Kong China', 'Australia', 'Chile'].includes(s)).slice(-4))
      .toEqual(['New Zealand', 'Australia', 'Chile', 'Hong Kong China']);
    tap(253, 51);
    expect(game.scene).toBeInstanceOf(CupMapScene);
    tap(268, 13); expect(labels).toContain('Seed 16');
    tap(261, 161);
    expect(game.scene).toBeInstanceOf(MatchCentreScene);
    expect(labels).toContain(cupStage(c).toUpperCase());
    tap(83, 152); expect(labels).toContain(cupStage(c));
    expect(userFixture(c)).toBe(first);
  });

  it('keeps the knockout milestone, next opponent and final celebration tied to the saved draw', () => {
    const { game, labels, tap, frame } = phone();
    const c = game.career = newCareer(91, 'HKG', 'cup');
    for (const stage of ['Pool A', 'Pool A', 'Pool A', 'Last 16', 'Quarter-final', 'Semi-final', 'Final']) {
      const f = userFixture(c)!;
      expect(cupStage(c)).toContain(stage);
      expect(cupNext(c)).toContain(c.teams[f.h === c.teamId ? f.a : f.h].name);
      finishRound(c, win);
    }
    expect(activeComp(c).champion).toBe('HKG');
    game.go(new MatchCentreScene(game)); frame();
    expect(labels).toContain('YOU ARE WORLD CHAMPIONS');
    expect(labels).toContain('HONG KONG CHINA');
    tap(245, 155); expect(game.scene).toBeInstanceOf(CupMapScene);
    expect(labels).toContain('CHAMPIONS');
    tap(22, 12); expect(game.scene).toBeInstanceOf(MyCareerScene);
    expect(labels).toContain('Final result');
  });

  it('lets an eliminated team follow the other nations without an invented fixture', () => {
    const { game, labels, frame } = phone();
    const c = game.career = newCareer(91, 'NZL', 'cup');
    for (let i = 0; i < 3; i++) finishRound(c, { us: 0, them: 48, ust: 0, themt: 7 });
    game.go(new MyCareerScene(game)); frame();
    expect(userFixture(c)).toBeNull();
    expect(cupNext(c)).toContain('Eliminated');
    expect(labels).toContain('Follow the knockouts');
  });
});
