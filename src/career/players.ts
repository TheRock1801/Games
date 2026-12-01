import { Rng, clamp } from '../engine/rng';
import { NAMES } from '../data/names';
import type { Player, Team } from './types';

// Position leanings: spd, str, hnd, kck
const BIAS: Record<string, [number, number, number, number]> = {
  PR: [-18, 12, -8, -30], HK: [-12, 8, 0, -30], LK: [-10, 10, -2, -30], FL: [-2, 6, 0, -25], N8: [-4, 9, 2, -25],
  HB: [2, -10, 10, 2], FH: [0, -8, 8, 12], CE: [4, 2, 4, -8], WG: [12, -6, 0, -12], FB: [6, -4, 6, 6],
};
// Overall weights: spd, str, hnd, kck, sta
const WT: Record<string, [number, number, number, number, number]> = {
  PR: [0.1, 0.55, 0.1, 0, 0.25], HK: [0.15, 0.45, 0.2, 0, 0.2], LK: [0.15, 0.5, 0.15, 0, 0.2],
  FL: [0.25, 0.4, 0.15, 0, 0.2], N8: [0.2, 0.45, 0.2, 0, 0.15], HB: [0.25, 0.05, 0.45, 0.15, 0.1],
  FH: [0.2, 0.05, 0.35, 0.3, 0.1], CE: [0.3, 0.3, 0.3, 0, 0.1], WG: [0.55, 0.15, 0.2, 0, 0.1], FB: [0.3, 0.1, 0.3, 0.2, 0.1],
};
export const FORWARDS = ['PR', 'HK', 'LK', 'FL', 'N8'];

export function ovr(p: Player): number {
  const w = WT[p.pos];
  return Math.round(p.spd * w[0] + p.str * w[1] + p.hnd * w[2] + p.kck * w[3] + p.sta * w[4]);
}

// Tackling is not a stat of its own: it is what the match engine makes of strength and stamina.
export const tackling = (p: Player) => Math.round(p.str * 0.75 + p.sta * 0.25);

export const POS_NAMES: Record<string, string> = {
  PR: 'Prop', HK: 'Hooker', LK: 'Lock', FL: 'Flanker', N8: 'Number 8', HB: 'Halfback', FH: 'First five', CE: 'Centre', WG: 'Wing', FB: 'Fullback',
};

// The attributes that matter most in each position, most important first (from the overall weights).
export function keyAttrs(pos: string): ('spd' | 'str' | 'hnd' | 'kck' | 'sta')[] {
  const w = WT[pos] ?? WT.CE, names = ['spd', 'str', 'hnd', 'kck', 'sta'] as const;
  return names.map((n, i) => ({ n, w: w[i] })).filter(o => o.w >= 0.2).sort((a, b) => b.w - a.w).map(o => o.n);
}

export function salaryFor(o: number): number { return Math.round(15 + Math.max(0, o - 55) ** 2 * 0.12); }

// A fictional player's name from one of the name pools.
export function fictionalName(rng: Rng, names: string): string {
  const n = NAMES[names] ?? NAMES.NZL;
  return `${rng.pick(n.f)} ${rng.pick(n.l)}`;
}

export function genPlayer(rng: Rng, pos: string, base: number, names: string, id: number, young = false): Player {
  const b = BIAS[pos], n = NAMES[names] ?? NAMES.NZL;
  const a = (k: number) => clamp(Math.round(base + b[k] + rng.int(-6, 6)), 25, 99);
  const age = young ? rng.int(19, 21) : rng.int(21, 32);
  const p: Player = {
    id, name: `${rng.pick(n.f)} ${rng.pick(n.l)}`, pos, age,
    spd: a(0), str: a(1), hnd: a(2), kck: a(3), sta: clamp(Math.round(base + rng.int(-8, 8)), 25, 99),
    pot: 0, salary: 0, years: rng.int(1, 3), inj: 0, cond: 100, skin: rng.int(0, 3),
  };
  p.pot = clamp(ovr(p) + (age < 25 ? rng.int(2, 12) : 0), 0, 99);
  return p;
}

// Match-day rating of a player after fatigue and injury.
export function fit(p: Player): number {
  let f = p.inj > 0 ? 0.85 : 1;
  if (p.cond < 60) f *= 1 - (60 - p.cond) / 200;
  return f;
}

export interface Ratings { att: number; def: number; pack: number; kick: number; ovr: number }

export function teamRatings(t: Team, moraleMod = 0): Ratings {
  const r = t.roster, avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
  const backs = r.filter(p => !FORWARDS.includes(p.pos)), fwds = r.filter(p => FORWARDS.includes(p.pos));
  const m = 1 + moraleMod;
  return {
    att: avg(backs.map(p => (p.spd * 0.4 + p.hnd * 0.4 + p.str * 0.2) * fit(p))) * m,
    def: avg(r.map(p => (p.str * 0.5 + p.sta * 0.3 + p.spd * 0.2) * fit(p))) * m,
    pack: avg(fwds.map(p => (p.str * 0.7 + p.sta * 0.3) * fit(p))) * m,
    kick: Math.max(...r.filter(p => ['FH', 'FB', 'HB'].includes(p.pos)).map(p => p.kck * fit(p))),
    ovr: avg(r.map(p => ovr(p) * fit(p))) * m,
  };
}

export function stars(o: number): number { return clamp(Math.round((o - 58) / 7), 1, 5); }

export function shortName(p: Player): string {
  const i = p.name.indexOf(' ');
  return i < 0 ? p.name : `${p.name[0]} ${p.name.slice(i + 1)}`;
}
