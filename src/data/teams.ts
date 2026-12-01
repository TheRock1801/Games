// Every team's place in the game: how strong it is, what it plays in, and where its generated players' names
// come from. What a team is called and how it looks is not here: that is its identity (identities.ts), kept
// apart so it can be replaced (with a licensed identity, say) without touching gameplay or saved games.
//
// `base` is overall strength. `names` picks the pool fictional player names are generated from.
// `league` is the club competition a team plays in; nations have none.
import { IDENTITIES, IDENTITY_VERSION } from './identities';
import type { Team } from '../career/types';

export interface TeamDef {
  id: string; name: string; kind: 'club' | 'nation'; base: number;
  c1: string; c2: string; names: string; league?: 'super' | 'urc'; six?: boolean;
}

// Original competition names (no league brands).
export const COMP_NAMES = { super: 'Southern Championship', urc: 'Northern Championship', world: 'World Championship' };

const GAME: Omit<TeamDef, 'name' | 'c1' | 'c2'>[] = [
  // the southern competition: eleven clubs from New Zealand, Australia and the Pacific
  { id: 'AKL', kind: 'club', league: 'super', base: 83, names: 'NZL' },
  { id: 'HAM', kind: 'club', league: 'super', base: 85, names: 'NZL' },
  { id: 'WLG', kind: 'club', league: 'super', base: 83, names: 'NZL' },
  { id: 'CHC', kind: 'club', league: 'super', base: 85, names: 'NZL' },
  { id: 'DUN', kind: 'club', league: 'super', base: 77, names: 'NZL' },
  { id: 'SYD', kind: 'club', league: 'super', base: 78, names: 'AUS' },
  { id: 'BNE', kind: 'club', league: 'super', base: 81, names: 'AUS' },
  { id: 'CBR', kind: 'club', league: 'super', base: 83, names: 'AUS' },
  { id: 'PER', kind: 'club', league: 'super', base: 75, names: 'AUS' },
  { id: 'SUV', kind: 'club', league: 'super', base: 77, names: 'PAC' },
  { id: 'API', kind: 'club', league: 'super', base: 73, names: 'PAC' },
  // the northern competition: sixteen clubs from Ireland, Scotland, Wales, Italy and South Africa
  { id: 'LEI', kind: 'club', league: 'urc', base: 88, names: 'IRE' },
  { id: 'MUN', kind: 'club', league: 'urc', base: 84, names: 'IRE' },
  { id: 'ULS', kind: 'club', league: 'urc', base: 80, names: 'IRE' },
  { id: 'CON', kind: 'club', league: 'urc', base: 78, names: 'IRE' },
  { id: 'EDI', kind: 'club', league: 'urc', base: 79, names: 'SCO' },
  { id: 'GLA', kind: 'club', league: 'urc', base: 85, names: 'SCO' },
  { id: 'CAR', kind: 'club', league: 'urc', base: 77, names: 'WAL' },
  { id: 'DRA', kind: 'club', league: 'urc', base: 68, names: 'WAL' },
  { id: 'OSP', kind: 'club', league: 'urc', base: 76, names: 'WAL' },
  { id: 'SCA', kind: 'club', league: 'urc', base: 77, names: 'WAL' },
  { id: 'BEN', kind: 'club', league: 'urc', base: 78, names: 'ITA' },
  { id: 'ZEB', kind: 'club', league: 'urc', base: 70, names: 'ITA' },
  { id: 'BUL', kind: 'club', league: 'urc', base: 86, names: 'RSA' },
  { id: 'LIO', kind: 'club', league: 'urc', base: 78, names: 'RSA' },
  { id: 'SHA', kind: 'club', league: 'urc', base: 82, names: 'RSA' },
  { id: 'STO', kind: 'club', league: 'urc', base: 83, names: 'RSA' },
  // the 24 nations of the World Championship
  { id: 'NZL', kind: 'nation', base: 90, names: 'NZL' },
  { id: 'AUS', kind: 'nation', base: 82, names: 'AUS' },
  { id: 'CHI', kind: 'nation', base: 66, names: 'ARG' },
  { id: 'HKG', kind: 'nation', base: 58, names: 'ENG' },
  { id: 'RSA', kind: 'nation', base: 91, names: 'RSA' },
  { id: 'ITA', kind: 'nation', base: 79, names: 'ITA' },
  { id: 'GEO', kind: 'nation', base: 75, names: 'GEO' },
  { id: 'ROU', kind: 'nation', base: 65, names: 'ROU' },
  { id: 'ARG', kind: 'nation', base: 84, names: 'ARG' },
  { id: 'FIJ', kind: 'nation', base: 80, names: 'PAC' },
  { id: 'ESP', kind: 'nation', base: 66, names: 'POR' },
  { id: 'CAN', kind: 'nation', base: 64, names: 'NAM' },
  { id: 'IRE', kind: 'nation', base: 89, names: 'IRE' },
  { id: 'SCO', kind: 'nation', base: 83, names: 'SCO' },
  { id: 'URU', kind: 'nation', base: 68, names: 'ARG' },
  { id: 'POR', kind: 'nation', base: 68, names: 'POR' },
  { id: 'FRA', kind: 'nation', base: 89, names: 'FRA' },
  { id: 'JPN', kind: 'nation', base: 76, names: 'JPN' },
  { id: 'USA', kind: 'nation', base: 69, names: 'NAM' },
  { id: 'SAM', kind: 'nation', base: 73, names: 'PAC' },
  { id: 'ENG', kind: 'nation', base: 86, names: 'ENG' },
  { id: 'WAL', kind: 'nation', base: 79, names: 'WAL' },
  { id: 'TON', kind: 'nation', base: 72, names: 'PAC' },
  { id: 'ZIM', kind: 'nation', base: 60, names: 'RSA' },
];

// Each team with its identity's display name and home colours.
export const TEAMS: TeamDef[] = GAME.map(g => {
  const i = IDENTITIES[g.id];
  return { ...g, name: i.name, c1: i.kits.home.c1, c2: i.kits.home.c2 };
});

// A saved game keeps copies of each team's name and colours. Loading it refreshes them from the identities,
// so a renamed or licensed team shows up correctly in an old save; nothing else in the save changes.
export function applyIdentities(teams: Record<string, Team>): void {
  for (const t of Object.values(teams)) {
    const i = IDENTITIES[t.id];
    if (!i) continue;
    t.name = i.name; t.c1 = i.kits.home.c1; t.c2 = i.kits.home.c2;
  }
}
export { IDENTITY_VERSION };

// The six World Championship pools.
export const WC_POOLS = [
  ['NZL', 'AUS', 'CHI', 'HKG'], ['RSA', 'ITA', 'GEO', 'ROU'], ['ARG', 'FIJ', 'ESP', 'CAN'],
  ['IRE', 'SCO', 'URU', 'POR'], ['FRA', 'JPN', 'USA', 'SAM'], ['ENG', 'WAL', 'TON', 'ZIM'],
];

export const CLUB_IDS = TEAMS.filter(t => t.league === 'super').map(t => t.id);
export const URC_IDS = TEAMS.filter(t => t.league === 'urc').map(t => t.id);
export const NATION_IDS = TEAMS.filter(t => t.kind === 'nation').map(t => t.id);
