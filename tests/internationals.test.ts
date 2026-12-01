import { describe, it, expect } from 'vitest';
import { newCareer, canSign, sign, rerollMarket, train, upgrade } from '../src/career/career';
import { INTERNATIONAL_NAMES } from '../src/data/international-names';
import { NATION_IDS, TEAMS } from '../src/data/teams';
import { IDENTITIES } from '../src/data/identities';
import { SLOTS } from '../src/career/types';

describe('fictional teams and players (Google Play release, 2026-12-02)', () => {
  it('no real players: every international squad is generated', () => {
    expect(Object.keys(INTERNATIONAL_NAMES)).toHaveLength(0);
    const c = newCareer(47, 'NZL', 'cup');
    for (const id of NATION_IDS) {
      const names = c.teams[id].roster.map(p => p.name);
      expect(names).toHaveLength(SLOTS.length);
      expect(names.every(n => n.trim().includes(' '))).toBe(true);
    }
    expect(c.teams.NZL.roster.map(p => p.pos)).toEqual([...SLOTS]);
  });

  it('every team has an identity: clubs by city, nations by country, all fictional', () => {
    for (const t of TEAMS) {
      const i = IDENTITIES[t.id];
      expect(i, t.id).toBeTruthy();
      expect(i.id).toBe(t.id); expect(t.name).toBe(i.name);
      expect(i.licence).toBe('fictional'); expect(i.badge).toBe(null); expect(i.roster).toBe('generated');
      if (t.kind === 'club') expect(i.name).toBe(i.city); else expect(i.name).toBe(i.country);
    }
    // a few from the brief
    expect(IDENTITIES.DUN.name).toBe('Dunedin'); expect(IDENTITIES.CHC.name).toBe('Christchurch'); expect(IDENTITIES.LEI.name).toBe('Dublin');
    // and none of the old club nicknames anywhere
    const all = TEAMS.map(t => t.name).join(' ');
    for (const old of ['Blues', 'Chiefs', 'Hurricanes', 'Crusaders', 'Highlanders', 'Waratahs', 'Reds', 'Brumbies', 'Force', 'Drua', 'Moana', 'Leinster', 'Munster', 'Warriors', 'Ospreys', 'Scarlets', 'Dragons', 'Benetton', 'Zebre', 'Bulls', 'Lions', 'Sharks', 'Stormers']) expect(all).not.toContain(old);
  });

  it('fixes World Championship squads while retaining the club market in a normal career', () => {
    const cup = newCareer(11, 'NZL', 'cup');
    expect(cup.market).toHaveLength(0);
    const example = cup.teams.NZL.roster[0];
    expect(canSign(cup, 0, example)).toBe(false);
    expect(sign(cup, 0, example)).toBe(false);
    expect(rerollMarket(cup)).toBe(false);
    expect(train(cup, 0, 'sta')).toBe(false);
    expect(upgrade(cup, 'train')).toBe(false);
    const club = newCareer(11, 'AKL');
    expect(club.market.length).toBeGreaterThan(0);
    expect(club.teams.AKL.kind).toBe('club');
    expect(TEAMS.filter(t => t.kind === 'nation')).toHaveLength(24);
  });
});

describe('saved games and identities', () => {
  it('an old save with real names picks up the current identities and fictional players when loaded', async () => {
    const { saveCareer } = await import('../src/career/saves');
    const { loadGame } = await import('../src/ui/menus');
    const mem = new Map<string, string>();
    const store = { get: (k: string) => mem.get(k) ?? null, set: (k: string, v: string) => { mem.set(k, v); }, del: (k: string) => { mem.delete(k); } };
    const c = newCareer(5, 'DUN');
    // what a save from before the change looked like
    c.teams.DUN.name = 'Highlanders'; c.teams.NZL.roster[6].name = 'Beauden Barrett'; c.comps.south.name = 'Super Rugby Pacific';
    delete (c as { idv?: number }).idv;
    saveCareer(store, c);
    const game = { store, career: null } as unknown as Parameters<typeof loadGame>[0];
    expect(loadGame(game, c.id!)).toBe(true);
    const k = (game as unknown as { career: typeof c }).career;
    expect(k.teams.DUN.name).toBe('Dunedin');
    expect(k.comps.south.name).toBe('Southern Championship');
    expect(k.teams.NZL.roster.map(p => p.name)).not.toContain('Beauden Barrett');
    expect(k.teams.DUN.roster.map(p => p.id)).toEqual(c.teams.DUN.roster.map(p => p.id)); // nothing else changes
  });
});
