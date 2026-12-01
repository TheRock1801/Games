import type { Player } from '../career/types';
import { ovr } from '../career/players';
import publishedOverrides from './roster-overrides.json';
import { INTERNATIONAL_NAMES } from './international-names';
import { SAFE_NAMES } from './safe-names';

// Ported on 2026-12-02 from the "Tiny Rugby Simulator" work in github.com/TheRock1801/games (24 Nov),
// adapted to this version's five stored attributes (speed, strength, handling, kicking, stamina).
//
// A team's twelve squad slots can be given a name and traits in the developer portal's character studio.
// Drafts live in the portal's browser storage; "Publish" writes src/data/roster-overrides.json, which is
// part of the game. Neither is a transfer: it only changes who the squad is when a career is created.
export const EDITABLE_ATTRS = ['spd', 'str', 'hnd', 'kck', 'sta'] as const;
export type RosterPatch = Partial<Pick<Player, 'name' | 'age' | 'spd' | 'str' | 'hnd' | 'kck' | 'sta' | 'skin' | 'star'>>;
export type RosterOverrides = Record<string, Record<string, RosterPatch>>;
let draftOverrides: RosterOverrides = {};

export function setDevelopmentRosters(next: RosterOverrides) {
  draftOverrides = next && typeof next === 'object' ? next : {};
}

// The limits a patched value must sit inside.
export function rangeOf(key: string): [number, number] {
  return key === 'age' ? [16, 50] : key === 'skin' ? [0, 3] : [1, 99];
}

// Gives a newly created squad its real-name placeholders (World Cup nations), then any published and
// draft character edits on top.
export function populateRoster(teamId: string, roster: Player[]): void {
  const names = SAFE_NAMES ? undefined : INTERNATIONAL_NAMES[teamId]; // real players only on the dev server
  const published = (publishedOverrides as RosterOverrides)[teamId] ?? {};
  const draft = import.meta.env?.DEV ? draftOverrides[teamId] ?? {} : {};
  for (let i = 0; i < roster.length; i++) {
    const p = roster[i];
    if (names?.[i]) p.name = names[i];
    for (const patch of [published[String(i)], draft[String(i)]]) {
      if (!patch || typeof patch !== 'object') continue;
      if (typeof patch.name === 'string' && patch.name.trim() && patch.name.length <= 70) p.name = patch.name.trim();
      if (typeof patch.star === 'boolean') p.star = patch.star;
      for (const key of ['age', 'skin', ...EDITABLE_ATTRS] as const) {
        const n = patch[key], [lo, hi] = rangeOf(key);
        if (typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi) p[key] = n;
      }
    }
    p.pot = Math.max(p.pot, ovr(p));
  }
}
