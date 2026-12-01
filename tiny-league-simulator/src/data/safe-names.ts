// Original names for release builds (see Tiny Rugby Simulator's copy for the reasoning). The real club and
// competition names in teams.ts are trademarks; a production build (the Android app) uses these invented
// ones instead and the dev server keeps the real ones. Country names stay. Every name below was made up.
export const SAFE_CLUB_NAMES: Record<string, string> = {
  BRI: 'Brisbane River', CBR: 'Canberra Capitals', CAN: 'Bankstown Kelpies', CRO: 'Cronulla Surfers',
  DOL: 'Redcliffe Pelicans', GLD: 'Gold Coast Breakers', MAN: 'Manly Ferries', MEL: 'Melbourne Lanes',
  NEW: 'Newcastle Colliers', NQL: 'Townsville Reef', PAR: 'Parramatta Mills', PEN: 'Penrith Mountains',
  SOU: 'Redfern Lanterns', STG: 'Illawarra Escarpment', SYR: 'Sydney Harbourside', WRS: 'Auckland Waka',
  WST: 'Western Suburbs Stripes',
  WIG: 'Wigan Pier', STH: 'St Helens Glassmen', LEE: 'Leeds Loiners', WRR: 'Warrington Bridge',
  HKR: 'Hull East', HUL: 'Hull West', CAT: 'Perpignan Catalogne', HUD: 'Huddersfield Valley',
  WAK: 'Wakefield Merchants', LGH: 'Leigh Spinners', CAS: 'Castleford Potters', SAL: 'Salford Quays',
};
export const SAFE_COMP_NAMES = { super: 'Southern Premiership', urc: 'Northern Premiership', world: 'International Cup' };

// True in a release build. (TRS_SAFE=1 forces it on in tests, for store screenshots.)
const forced = typeof process !== 'undefined' && (process as { env?: Record<string, string | undefined> }).env?.TRS_SAFE === '1';
export const SAFE_NAMES: boolean = forced || !!(import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD;
