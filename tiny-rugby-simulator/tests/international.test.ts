import { it, expect } from 'vitest';
import { Game, type Store } from '../src/engine/game';
import { Gfx } from '../src/engine/gfx';
import { newCareer, activeComp } from '../src/career/career';
import { saveCareer, careerCards, loadCareer } from '../src/career/saves';
import { TitleScene, TeamSelectScene, MyCareerScene, MatchCentreScene } from '../src/ui/menus';
import { WC_POOLS } from '../src/data/teams';
import { drawPlayer } from '../src/ui/ui';

it('plays all 24 nations through the mobile menus with six legacy saves present', () => {
  const data = new Map<string, string>();
  const store: Store = { get: k => data.get(k) ?? null, set: (k,v) => { data.set(k,v); }, del: k => { data.delete(k); } };
  const labels: string[] = [];
  const gfx = new Proxy({ left: 0, vw: 320, ex: 0, label: (s: string) => labels.push(s), tw: (s: string) => s.length * 4 },
    { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) }) as unknown as Gfx;
  const game = new Game(gfx, store);
  const tap = (x: number, y: number) => {
    for (const t of ['down', 'up'] as const) game.push({ t, id: 1, x, y });
    game.frame(1 / 30);
    labels.length = 0;
    game.frame(1 / 30);
  };
  for (let n = 0; n < 6; n++) saveCareer(store, newCareer(100 + n, 'AKL'));
  const clubs = careerCards(store);
  expect(careerCards(store, true).length).toBe(0);
  game.go(new TitleScene(game));
  WC_POOLS.flat().forEach((id, i) => {
    tap(160, 150);
    expect(game.scene).toBeInstanceOf(TeamSelectScene);
    expect(labels).toContain('New Zealand');
    tap(25 + Math.floor(i / 8) * 101, 30 + i % 8 * 15);
    tap(260, 165);
    expect(game.career?.teamId).toBe(id);
    expect(game.career?.mode).toBe('cup');
    expect(labels).not.toContain('Facilities');
    expect(labels).not.toContain('Open Market');
    expect(labels).not.toContain('Training Ground');
    tap(250, 145);
    tap(80, 150);
    tap(50, 40);
    expect(game.scene).toBeInstanceOf(MyCareerScene);
    expect(game.career?.teamId).toBe(id);
    tap(90, 140);
    expect(game.scene).toBeInstanceOf(MatchCentreScene);
    for (let r = 0; r < 7; r++) {
      tap(265, 150);
      if (labels.includes('Simulate this match?')) {
        tap(98, 131);
        expect(labels).toContain('Simulated result');
        tap(160, 145);
      }
    }
    const cup = activeComp(game.career!);
    expect(cup.done).toBe(true);
    expect(WC_POOLS.flat()).toContain(cup.champion);
    for (let frame = 0; frame < 10; frame++) game.frame(1 / 30);
    tap(160, 150);
    expect(game.scene).toBeInstanceOf(TitleScene);
    expect(careerCards(store, true)[0].line).toBe('Complete');
    tap(80, 150);
    tap(135, 58);
    tap(40, 55);
    expect(careerCards(store, true).length).toBe(0);
    tap(280, 10);
  });
  for (const club of clubs) expect(loadCareer(store, club.id)?.teamId).toBe('AKL');
});

it('renders the animated title when the first browser RAF has a slightly earlier timestamp', () => {
  const store: Store = { get: () => null, set: () => {}, del: () => {} };
  const gfx = new Gfx({ fillStyle: '', globalAlpha: 1, fillRect: () => {} });
  const game = new Game(gfx, store);
  game.go(new TitleScene(game));
  expect(() => game.frame(-0.001)).not.toThrow();
  expect(() => drawPlayer(gfx, 30, 50, { c1: '#111111', c2: '#eeeeee' }, 0, 'run', NaN)).not.toThrow();
});
