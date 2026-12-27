import { describe, expect, it } from 'vitest';
import { activeComp, finishRound, newCareer } from '../src/career/career';
import { standings } from '../src/career/competition';
import { WC_POOLS } from '../src/data/teams';
import { Game } from '../src/engine/game';
import { Gfx, type Ctx } from '../src/engine/gfx';
import { CupMapScene } from '../src/ui/cupmap';
import { drawFlag } from '../src/ui/cupflags';
import { MatchCentreScene, MyCareerScene } from '../src/ui/menus';

const win = { us: 42, them: 12, ust: 6, themt: 2 };
const loss = { us: 0, them: 49, ust: 0, themt: 7 };

function open(id: string, rounds: number, result = win, ctx?: Ctx) {
  const labels: string[] = [];
  const g = new Gfx(ctx ?? { globalAlpha: 1, fillStyle: '', fillRect() {}, fillText(s) { labels.push(s); } });
  g.resize(ctx ? 1280 : 640, ctx ? 720 : 360);
  const game = new Game(g, { get: () => null, set: () => { throw Error('Unexpected save'); }, del() {} });
  const c = game.career = newCareer(91, id, 'cup');
  for (let i = 0; i < rounds; i++) finishRound(c, result);
  const comp = activeComp(c);
  game.go(new CupMapScene(game));
  const frame = () => { labels.length = 0; game.frame(1 / 60); };
  const tap = (x: number, y: number) => {
    game.push({ t: 'down', x, y, id: 1 }); game.push({ t: 'up', x, y, id: 1 });
    frame(); frame();
  };
  const names = () => labels.filter(s => comp.groups.flat().some(k => c.teams[k].name === s));
  frame();
  return { game, c, comp, labels, names, tap };
}

describe('world championship map', () => {
  it('opens the home pool, browses all nations and explains qualification before the first round', () => {
    const { c, comp, game, names, labels, tap } = open('ZIM', 0);
    const saved = JSON.stringify(c);
    expect(names()).toContain('Zimbabwe');
    comp.groups.forEach((group, i) => {
      tap(25 + 40 * i, 39);
      expect(names()).toEqual(group.map(id => c.teams[id].name));
    });
    tap(280, 38);
    expect(labels).toContain('Four more places');
    tap(272, 12);
    expect(labels).toContain('Seed 16');
    expect(names()).toEqual([]);
    tap(23, 13);
    expect(game.scene).toBeInstanceOf(MyCareerScene);
    expect(JSON.stringify(c)).toEqual(saved);
  });

  it('ranks third places by the game tie-breakers and shows the same four the engine qualified', () => {
    const { c, comp, labels, names, tap } = open('HKG', 3);
    tap(204, 12);
    expect(names()).toEqual(standings(comp, 0).map(t => c.teams[t.id].name));
    tap(280, 38);
    const ids = comp.groups.map((_, i) => standings(comp, i)[2].id);
    const qualified = comp.rounds[3].flatMap(f => [f.h, f.a]).filter(id => ids.includes(id));
    expect(names()).toHaveLength(6);
    expect(names().slice(0, 4).sort()).toEqual(qualified.map(id => c.teams[id].name).sort());
    expect(labels).toContain('Qualified');
  });

  it('opens the correct half, connects the actual winners, and takes players to their next fixture', () => {
    const { c, comp, labels, names, tap, game } = open('HKG', 4);
    const halves = [0, 1].map(h => [
      ...comp.rounds[3].slice(h * 4, h * 4 + 4),
      ...comp.rounds[4].slice(h * 2, h * 2 + 2),
    ].flatMap(f => [c.teams[f.h].name, c.teams[f.a].name]));
    expect(names()).toEqual(halves.find(h => h.includes('Hong Kong China')));
    expect(labels).toContain('42');
    halves.forEach((expected, h) => { tap(42 + h * 103, 39); expect(names()).toEqual(expected); });
    tap(258, 136);
    expect(labels).toContain('Champions');
    tap(263, 165);
    expect(game.scene).toBeInstanceOf(MatchCentreScene);
  });

  it('distinguishes elimination, the semi-finals and a completed final', () => {
    const out = open('ZIM', 3, loss);
    expect(out.labels).toContain('Zimbabwe eliminated');
    const semi = open('HKG', 5);
    expect(semi.labels).toContain('Semi-finals');
    expect(semi.labels).toContain('Semi-final 1 winner');
    const final = open('HKG', 7, { ...win, us: 105 });
    expect(final.comp.champion).toBe('HKG');
    expect(final.labels).toContain('105');
    expect(final.names().slice(-1)[0]).toBe('Hong Kong China');
  });

  it('draws each national flag inside the requested box', () => {
    for (const id of WC_POOLS.flat()) {
      const colours = new Set<string>();
      const g = new Gfx({ globalAlpha: 1, fillStyle: '', fillRect(x, y, w, h) {
        expect(x >= 0 && y >= 0 && x + w <= 36 && y + h <= 24).toBe(true);
        colours.add(String(this.fillStyle));
      } });
      drawFlag(g, id, 0, 0, 36, 24);
      expect(colours.size, id).toBeGreaterThan(1);
    }
  });
});

// Optional visual checks, using the bundled game typeface on a real canvas.
it.skipIf(!process.env.CUPMAP_SHOTS)('renders the championship views', async () => {
  const { createCanvas, GlobalFonts } = await import('@napi-rs/canvas');
  const { writeFileSync } = await import('node:fs');
  for (const weight of [600, 700]) GlobalFonts.registerFromPath('public/fonts/block-' + weight + '.woff2', 'TTBlock');
  const canvas = createCanvas(1280, 720), ctx = canvas.getContext('2d') as unknown as Ctx;
  const shot = (name: string) => writeFileSync(process.env.CUPMAP_SHOTS + '/' + name + '.png', canvas.toBuffer('image/png'));
  const pool = open('HKG', 2, win, ctx);
  shot('cup-pool');
  pool.tap(280, 38);
  shot('cup-thirds');
  open('HKG', 4, win, ctx);
  shot('cup-draw');
  open('HKG', 7, win, ctx);
  shot('cup-final');
});
