// Original names for release builds (2026-12-02, decided overnight while Rocky slept; review welcome).
//
// The real club, competition and player names in teams.ts and international-names.ts are trademarks and
// real people. Rocky wants them while developing (V5), but Google Play removes apps that use them without a
// licence. So a production build (the Android app, any hosted build) uses these invented names instead,
// and the dev server keeps the real ones. Country names are not trademarks and stay as they are.
// Every name below was made up for the game; none is meant to be a real team.
export const SAFE_CLUB_NAMES: Record<string, string> = {
  AKL: 'Auckland Kauri', HAM: 'Waikato Hawks', WLG: 'Wellington Gales', CHC: 'Canterbury Plainsmen',
  DUN: 'Otago Miners', SYD: 'Sydney Harbour', BNE: 'Brisbane Sun', CBR: 'Canberra Rangers',
  PER: 'Perth Coasters', SUV: 'Suva Lagoon', API: 'Pasifika Navigators',
  LEI: 'Dublin Bay', MUN: 'Limerick Shannon', ULS: 'Belfast Lough', CON: 'Galway Atlantic',
  EDI: 'Edinburgh Thistle', GLA: 'Glasgow Clyde', CAR: 'Cardiff Docks', DRA: 'Newport Iron',
  OSP: 'Gower Coast', SCA: 'Llanelli Red Kites', BEN: 'Treviso Venetians', ZEB: 'Parma Ducale',
  BUL: 'Pretoria Jacarandas', LIO: 'Johannesburg Gold', SHA: 'Durban Surf', STO: 'Cape Town Peaks',
};
export const SAFE_COMP_NAMES = { super: 'Southern Championship', urc: 'Northern Championship', world: 'International Cup' };

// True in a release build: real names are swapped for the ones above, and real players' names are not used.
// (TRS_SAFE=1 forces it on in tests, so store screenshots rendered from a test show the release names.)
const forced = typeof process !== 'undefined' && (process as { env?: Record<string, string | undefined> }).env?.TRS_SAFE === '1';
export const SAFE_NAMES: boolean = forced || !!(import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD;
