// Every team in Tiny League Simulator. This file is the one place names, colours and strengths live, so
// they can be swapped before release.
//
// The names here are real rugby league club and competition names used as development placeholders, as
// in Tiny Rugby Simulator. They are trademarks of their owners: a release build swaps them for the original
// names in safe-names.ts. No logos or official artwork are used anywhere; kits are two flat colours.
//
// `base` is overall strength. `names` picks the pool player names are generated from.
// `league` is the club competition a team plays in ('super' = the NRL, 'urc' = Super League: the internal
// keys were kept from the rugby game so the career code is shared). Nations have none.
import { SAFE_CLUB_NAMES, SAFE_COMP_NAMES, SAFE_NAMES } from './safe-names';

export interface TeamDef {
  id: string; name: string; kind: 'club' | 'nation'; base: number;
  c1: string; c2: string; names: string; league?: 'super' | 'urc'; six?: boolean;
}

export const COMP_NAMES = { super: 'NRL', urc: 'Super League', world: 'Rugby League World Cup' };

export const TEAMS: TeamDef[] = [
  // NRL, the 17 clubs of 2026
  { id: 'BRI', name: 'Brisbane Broncos', kind: 'club', league: 'super', base: 85, c1: '#7b1e3a', c2: '#f2c14e', names: 'AUS' },
  { id: 'CBR', name: 'Canberra Raiders', kind: 'club', league: 'super', base: 82, c1: '#6cc04a', c2: '#f4f1de', names: 'AUS' },
  { id: 'CAN', name: 'Canterbury Bulldogs', kind: 'club', league: 'super', base: 82, c1: '#1f5bc4', c2: '#f4f1de', names: 'AUS' },
  { id: 'CRO', name: 'Cronulla Sharks', kind: 'club', league: 'super', base: 83, c1: '#4aa8d8', c2: '#22252b', names: 'AUS' },
  { id: 'DOL', name: 'Dolphins', kind: 'club', league: 'super', base: 79, c1: '#c1272d', c2: '#f2c14e', names: 'AUS' },
  { id: 'GLD', name: 'Gold Coast Titans', kind: 'club', league: 'super', base: 76, c1: '#4aa8d8', c2: '#f2c14e', names: 'AUS' },
  { id: 'MAN', name: 'Manly Sea Eagles', kind: 'club', league: 'super', base: 81, c1: '#7b1e3a', c2: '#f4f1de', names: 'AUS' },
  { id: 'MEL', name: 'Melbourne Storm', kind: 'club', league: 'super', base: 87, c1: '#4b2a7b', c2: '#f2c14e', names: 'AUS' },
  { id: 'NEW', name: 'Newcastle Knights', kind: 'club', league: 'super', base: 77, c1: '#1f5bc4', c2: '#c1272d', names: 'AUS' },
  { id: 'NQL', name: 'North Queensland Cowboys', kind: 'club', league: 'super', base: 80, c1: '#1d3557', c2: '#f2c14e', names: 'AUS' },
  { id: 'PAR', name: 'Parramatta Eels', kind: 'club', league: 'super', base: 78, c1: '#1f5bc4', c2: '#f2c14e', names: 'AUS' },
  { id: 'PEN', name: 'Penrith Panthers', kind: 'club', league: 'super', base: 88, c1: '#22252b', c2: '#e05a47', names: 'AUS' },
  { id: 'SOU', name: 'South Sydney Rabbitohs', kind: 'club', league: 'super', base: 80, c1: '#2f9e44', c2: '#c1272d', names: 'AUS' },
  { id: 'STG', name: 'St George Illawarra Dragons', kind: 'club', league: 'super', base: 77, c1: '#f4f1de', c2: '#c1272d', names: 'AUS' },
  { id: 'SYR', name: 'Sydney Roosters', kind: 'club', league: 'super', base: 85, c1: '#1d3557', c2: '#c1272d', names: 'AUS' },
  { id: 'WRS', name: 'New Zealand Warriors', kind: 'club', league: 'super', base: 81, c1: '#22252b', c2: '#9aa7ad', names: 'NZL' },
  { id: 'WST', name: 'Wests Tigers', kind: 'club', league: 'super', base: 75, c1: '#e76f38', c2: '#22252b', names: 'AUS' },
  // Super League: twelve English and French clubs
  { id: 'WIG', name: 'Wigan Warriors', kind: 'club', league: 'urc', base: 86, c1: '#c1272d', c2: '#f4f1de', names: 'ENG' },
  { id: 'STH', name: 'St Helens', kind: 'club', league: 'urc', base: 84, c1: '#f4f1de', c2: '#c1272d', names: 'ENG' },
  { id: 'LEE', name: 'Leeds Rhinos', kind: 'club', league: 'urc', base: 82, c1: '#1d3557', c2: '#f2c14e', names: 'ENG' },
  { id: 'WRR', name: 'Warrington Wolves', kind: 'club', league: 'urc', base: 82, c1: '#1f5bc4', c2: '#f2c14e', names: 'ENG' },
  { id: 'HKR', name: 'Hull KR', kind: 'club', league: 'urc', base: 84, c1: '#f4f1de', c2: '#c1272d', names: 'ENG' },
  { id: 'HUL', name: 'Hull FC', kind: 'club', league: 'urc', base: 77, c1: '#22252b', c2: '#f4f1de', names: 'ENG' },
  { id: 'CAT', name: 'Catalans Dragons', kind: 'club', league: 'urc', base: 81, c1: '#c1272d', c2: '#f2c14e', names: 'FRA' },
  { id: 'HUD', name: 'Huddersfield Giants', kind: 'club', league: 'urc', base: 76, c1: '#7b1e3a', c2: '#f2c14e', names: 'ENG' },
  { id: 'WAK', name: 'Wakefield Trinity', kind: 'club', league: 'urc', base: 78, c1: '#1d3557', c2: '#c1272d', names: 'ENG' },
  { id: 'LGH', name: 'Leigh Leopards', kind: 'club', league: 'urc', base: 80, c1: '#c1272d', c2: '#22252b', names: 'ENG' },
  { id: 'CAS', name: 'Castleford Tigers', kind: 'club', league: 'urc', base: 75, c1: '#f2c14e', c2: '#22252b', names: 'ENG' },
  { id: 'SAL', name: 'Salford Red Devils', kind: 'club', league: 'urc', base: 73, c1: '#c1272d', c2: '#22252b', names: 'ENG' },
  // Sixteen nations for the World Cup (four pools of four, then quarter-finals). A placeholder line-up,
  // not the real tournament's.
  { id: 'AUS', name: 'Australia', kind: 'nation', base: 91, c1: '#2f9e44', c2: '#f2c14e', names: 'AUS' },
  { id: 'NZL', name: 'New Zealand', kind: 'nation', base: 88, c1: '#1a1c20', c2: '#e8e8e8', names: 'NZL' },
  { id: 'ENG', name: 'England', kind: 'nation', base: 85, c1: '#f4f1de', c2: '#c1272d', names: 'ENG' },
  { id: 'TON', name: 'Tonga', kind: 'nation', base: 84, c1: '#d62839', c2: '#f4f1de', names: 'PAC' },
  { id: 'SAM', name: 'Samoa', kind: 'nation', base: 82, c1: '#274690', c2: '#f4f1de', names: 'PAC' },
  { id: 'PNG', name: 'Papua New Guinea', kind: 'nation', base: 77, c1: '#22252b', c2: '#f2c14e', names: 'PAC' },
  { id: 'FIJ', name: 'Fiji', kind: 'nation', base: 76, c1: '#f4f1de', c2: '#22252b', names: 'PAC' },
  { id: 'FRA', name: 'France', kind: 'nation', base: 74, c1: '#2b59c3', c2: '#f4f1de', names: 'FRA' },
  { id: 'LEB', name: 'Lebanon', kind: 'nation', base: 71, c1: '#f4f1de', c2: '#c1272d', names: 'AUS' },
  { id: 'COK', name: 'Cook Islands', kind: 'nation', base: 69, c1: '#2f9e44', c2: '#f4f1de', names: 'PAC' },
  { id: 'WAL', name: 'Wales', kind: 'nation', base: 66, c1: '#c1272d', c2: '#f4f1de', names: 'WAL' },
  { id: 'IRE', name: 'Ireland', kind: 'nation', base: 65, c1: '#2f9e44', c2: '#f2c14e', names: 'IRE' },
  { id: 'SCO', name: 'Scotland', kind: 'nation', base: 64, c1: '#1d3557', c2: '#f4f1de', names: 'SCO' },
  { id: 'ITA', name: 'Italy', kind: 'nation', base: 66, c1: '#4d9de0', c2: '#f4f1de', names: 'ITA' },
  { id: 'JAM', name: 'Jamaica', kind: 'nation', base: 60, c1: '#2f9e44', c2: '#f2c14e', names: 'ENG' },
  { id: 'SER', name: 'Serbia', kind: 'nation', base: 56, c1: '#c1272d', c2: '#1d3557', names: 'ROU' },
];

// A release build swaps the real club and competition names for original ones (see safe-names.ts).
if (SAFE_NAMES) {
  for (const d of TEAMS) if (SAFE_CLUB_NAMES[d.id]) d.name = SAFE_CLUB_NAMES[d.id];
  Object.assign(COMP_NAMES, SAFE_COMP_NAMES);
}

// The four World Cup pools.
export const WC_POOLS = [
  ['AUS', 'FRA', 'COK', 'JAM'], ['NZL', 'FIJ', 'LEB', 'SCO'], ['ENG', 'PNG', 'WAL', 'ITA'], ['TON', 'SAM', 'IRE', 'SER'],
];

export const CLUB_IDS = TEAMS.filter(t => t.league === 'super').map(t => t.id);
export const URC_IDS = TEAMS.filter(t => t.league === 'urc').map(t => t.id);
export const NATION_IDS = TEAMS.filter(t => t.kind === 'nation').map(t => t.id);
