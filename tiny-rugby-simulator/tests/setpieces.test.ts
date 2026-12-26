import { describe, expect, it } from 'vitest';
import { newCareer } from '../src/career/career';
import { Game, type PEv } from '../src/engine/game';
import { Gfx } from '../src/engine/gfx';
import { Rng } from '../src/engine/rng';
import { Timing } from '../src/match/minigames';
import { sideFromTeam } from '../src/match/side';
import { MatchScene, TUTORIAL_KEY } from '../src/ui/matchscene';

// Drive the game's pointer queue and capture only the labels visible in the current frame.
function fixture(width = 640) {
  const labels: string[] = [];
  const g = new Gfx({ fillStyle: '', globalAlpha: 1, fillRect() {}, fillText(text) { labels.push(text); } });
  g.resize(width, 360);
  const game = new Game(g, { get: k => k === TUTORIAL_KEY ? '1' : null, set() {}, del() {} });
  const { teams } = newCareer(7, 'NZL', 'cup');
  const scene = new MatchScene(game, sideFromTeam(teams.NZL), sideFromTeam(teams.CHI), false, 4, () => {});
  game.go(scene);
  function frame(count = 1) {
    for (let i = 0; i < count; i++) { labels.length = 0; game.frame(1 / 30); }
  }
  function pointer(t: PEv['t'], x: number, y: number, id = 1) {
    game.push({ t, x, y, id });
    frame();
  }
  function tap(x: number, y: number, id = 1) {
    pointer('down', x, y, id);
    pointer('up', x, y, id);
  }
  return { m: scene.m, frame, tap, labels, pointer };
}

describe('restart prompts and controls', () => {
  it.each([[0, -1, 'UP'], [55, 1, 'DOWN']] as const)('shows the pull direction at touchline %i and waits for a valid drag', (edge, sign, dir) => {
    const { m, labels, frame, pointer, tap } = fixture();
    m.startLineout(50, edge);
    frame(65);
    expect(labels).toContain('Lineout   Pull ' + dir);
    tap(90, 90);
    pointer('down', 95, 90);
    pointer('up', 95, 90 - sign * 26);
    pointer('down', 95, 90);
    pointer('up', 130, 90 + sign * 2);
    expect(m.lo?.phase).toBe('aim');
    pointer('down', 95, 90);
    pointer('move', 95, 90 + sign * 26);
    expect(labels).toContain('Release to throw');
    tap(240, 90, 2); // the other thumb never pulls, so it must not cancel the throw
    expect(labels).toContain('Release to throw');
    pointer('up', 95, 90 + sign * 26);
    expect(m.lo?.phase).toBe('fly');
    expect(m.lo?.zone).toBe(1);
    expect(labels).not.toContain('Release to throw');
    frame(35);
    expect(m.mode).not.toBe('lineout');
  });

  it('gives the second thumb the throw when the first is resting', () => {
    const { m, labels, frame, pointer } = fixture(800);
    m.startLineout(10, 0);
    frame();
    pointer('down', 35, 90);
    pointer('down', 200, 90, 2);
    pointer('move', 200, 65, 2);
    expect(labels).toContain('Release to throw');
    pointer('up', 200, 65, 2);
    expect(m.lo?.phase).toBe('fly');
  });

  it('keeps the ruck frozen through Controls and returns to a fresh tap', () => {
    const { m, frame, labels, tap, pointer } = fixture();
    m.startPlay({ kind: 'ruck', x: 30, y: 20 }, 'ruck');
    const timing = m.timing = new Timing(1, 0.3, new Rng(4));
    frame(6);
    expect(labels).toContain('Tap when the marker hits green');
    tap(7, 6);
    const frozen = timing.pos;
    tap(160, 127);
    frame(160);
    expect(labels).toContain('CONTROLS');
    expect(timing.pos).toBe(frozen);
    tap(70, 155);
    frame();
    expect(labels).toContain('Controls');
    tap(160, 127);
    tap(240, 158);
    // Allow one sweep. A broken Resume should fail the assertion, not hang the suite.
    for (let i = 0; i < 30 && timing.pos < timing.lo; i++) frame();
    pointer('down', 260, 100, 3);
    expect(timing.result).toBe('good');
    expect(labels).toContain('Won');
  });

  it.each(['ruck', 'kickoff', 'touch', 'goal'] as const)('helps after a wait at %s and clears as soon as the player aims', kind => {
    const { m, frame, labels, pointer } = fixture();
    if (kind === 'goal') m.startGoalKick('pen', 70, 21);
    else if (kind === 'touch') m.startTouchKick();
    else m.startPlay({ x: 50, y: 25, kind: kind === 'ruck' ? 'ruck' : 'open', kickoff: kind === 'kickoff' });
    const prompt = { ruck: 'Ball ready', kickoff: 'Kick-off', touch: 'Kick to touch', goal: 'Penalty goal' }[kind];
    const visible = () => labels.some(label => label.startsWith(prompt));
    frame(5);
    expect(visible()).toBe(false);
    frame(50);
    expect(visible()).toBe(true);
    pointer('down', 260, 90);
    expect(visible()).toBe(false);
  });
});
