import type { Team } from '../career/types';
import { fit, shortName, teamRatings } from '../career/players';
import type { Side } from './match';

// The ten who take the field in open play, as roster slots in pitch order from the top touchline:
// WG CE FH FL N8 HB LK CE FB WG. The prop and hooker do their work in the scrum and lineout.
// The fullback is second from the end.
const ORDER = [9, 7, 6, 3, 4, 5, 2, 8, 11, 10];
// Their defence is all twelve: ten in the line, top touchline to bottom (WG CE FL N8 PR HB HK LK CE WG),
// then the two deep men. The first five stands where a fullback would, the fullback well behind him, so a
// kick over the line has somebody under it (Rocky, 2026-12-01).
const DEF_ORDER = [9, 7, 3, 4, 0, 5, 1, 2, 8, 10, 6, 11];
// Since 2026-12-01 (second change that day) they only hang back a little: there to stop a break, not to
// field kicks 30 m back. Neither ever stands behind their own try line (restSpots / defend in attack.ts).
export const FH_DEPTH = 7, FB_DEPTH = 15;

// ease (0..1) softens a side as an opponent: slower, weaker tacklers and a blunter attack. A new coach
// meets easy opposition, and it tightens up over the first few seasons.
export function sideFromTeam(t: Team, morale = 60, ease = 0): Side {
  const mod = (morale - 60) / 1000;
  const r = teamRatings(t, mod);
  const men = ORDER.map(i => t.roster[i]);
  return {
    id: t.id, name: t.name, c1: t.c1, c2: t.c2, ease,
    runners: men.map(p => {
      const f = fit(p) * (1 + mod);
      return { id: p.id, risk: p.cond < 60 ? 2.5 : p.cond < 80 ? 1.5 : 1, name: shortName(p), num: 0, pos: p.pos, spd: p.spd * f, str: p.str * f, hnd: p.hnd * f, kck: p.kck * f, sta: p.sta, skin: p.skin, star: !!p.star };
    }),
    tacklers: DEF_ORDER.map(i => t.roster[i]).map(p => ({ spd: p.spd * fit(p) * (1 - 0.08 * ease), tkl: (p.str * 0.75 + p.sta * 0.25) * fit(p) * (1 - 0.14 * ease), sta: p.sta, skin: p.skin, pos: p.pos,
      deep: p.pos === 'FH' ? FH_DEPTH : p.pos === 'FB' ? FB_DEPTH : undefined })),
    pack: r.pack - 5 * ease, att: r.att - 12 * ease, def: r.def - 6 * ease, kick: r.kick,
  };
}
