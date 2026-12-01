import { Rng, clamp } from '../engine/rng';
import { FW } from './attack';
import { T } from '../config';

// The other team's possessions are simulated. x is metres from OUR try line; they attack towards 0.
export interface OppStart { x: number; kind: 'kickoff' | 'turnover' | 'kick' | 'penalty' | 'lineout' | 'scrum' }
export type Next =
  | { k: 'scrum' | 'lineout' | 'penalty' | 'open' | 'ruck'; x: number; y: number }
  | { k: 'kickoffThem' };
export interface OppResult { lines: string[]; track: number[]; pts: number; tries: number; clock: number; next: Next; card?: 'us' | 'them' }

// Where on the pitch, from our side's point of view. us / them: the two sides' names (in capitals).
export function where(x: number, us = 'YOUR', them = 'THEIR'): string {
  const u = us === 'YOUR' ? 'YOUR' : `${us}`, t = them === 'THEIR' ? 'THEIR' : `${them}`;
  return x < 5 ? `${u} LINE` : x < 20 ? `${u} 20` : x < 42 ? `${u} HALF` : x < 58 ? 'HALFWAY' : x < 80 ? `${t} HALF` : `${t} 20`;
}

export function simOpp(st: OppStart, o: { us?: string; name: string; att: number; def: number; kick: number; cardUs?: boolean; cardThem?: boolean }, rng: Rng): OppResult {
  const lines: string[] = [], track: number[] = [];
  let x = clamp(st.x, 1, 99), clock = 0, pts = 0, tries = 0, phases = 0;
  let adv = o.att - o.def; // their attack against our defence
  let card: 'us' | 'them' | undefined;
  // our side's name and theirs, in capitals, in place of "you" and "they"
  const U = (o.us ?? 'YOU').toUpperCase(), O = o.name.toUpperCase();
  const at = (v: number) => where(v, U, O);
  const say = (s: string) => { lines.push(s); track.push(clamp(x, 0, 100)); };
  const out = (next: Next): OppResult => ({ lines, track, pts, tries, clock, next, card });
  const y = () => rng.range(6, FW - 6);
  const goalP = () => clamp(0.92 - x / 70 + (o.kick - 75) / 150, 0.15, 0.95);

  // Rugby league (Tiny League Simulator): their possession is played as sets of six. Each tackle gains
  // ground; on the last they kick (long for territory, or a bomb or grubber near our line, or a field goal
  // when it is close and tight). Points: try 4, conversion 2, penalty goal 2, field goal 1.
  say(`${O} BALL - ${at(x)}`);
  if (st.kind === 'penalty') {
    clock += 50;
    if (x <= 38) {
      if (rng.chance(goalP())) { pts += 2; say('PENALTY GOAL. 2 POINTS'); return out({ k: 'kickoffThem' }); }
      say('PENALTY KICK MISSED'); say(`${U} TWENTY-METRE RESTART`); return out({ k: 'open', x: 20, y: y() });
    }
    x = Math.max(8, x - 25); say(`${O} KICK FOR TOUCH - ${at(x)}. A NEW SET`);
  }

  for (let set = 0; set < 4; set++) {
    for (let tackle = 1; tackle <= 6; tackle++) {
      clock += rng.range(24, 34);
      if (tackle === 6) break; // the last tackle: they kick
      // a hit-up gains ground; our goal-line defence makes the last metres much harder
      x -= Math.max(-3, rng.norm(6 + adv / 10, 4)) / (x < 12 ? T.goalLineD : 1);
      phases++;
      if (x <= 0) {
        x = 0; pts += 4; tries++;
        const conv = rng.chance(clamp(0.68 + (o.kick - 75) / 120, 0.3, 0.95));
        if (conv) pts += 2;
        say(`TRY TO ${O} ON TACKLE ${tackle}`);
        say(conv ? 'CONVERTED' : 'CONVERSION MISSED');
        clock += 80;
        return out({ k: 'kickoffThem' });
      }
      x = clamp(x, 1, 99);
      // errors and penalties
      const r = rng.next(), pErr = clamp(0.045 - adv / 900 + (x < 15 ? 0.02 * T.goalLineD : 0), 0.025, 0.12);
      if (r < pErr) {
        if (rng.chance(0.65)) { say(`KNOCK ON! ${U} SCRUM - ${at(x)}`); return out({ k: 'scrum', x: Math.max(5, x), y: y() }); }
        say(`PENALTY TO ${U} - ${at(x)}`);
        if (o.cardThem && rng.chance(0.05)) { card = 'them'; say(`SIN BIN! ${O} ARE DOWN TO 12`); }
        return out({ k: 'penalty', x, y: y() });
      }
      if (r < pErr + 0.018) {
        clock += 40;
        if (o.cardUs && !card && rng.chance(x < 20 ? 0.2 : 0.04)) { card = 'us'; adv += 7; say(`SIN BIN! ${U} ARE DOWN TO 12`); }
        if (x <= 30 && rng.chance(0.55)) {
          if (rng.chance(goalP())) { pts += 2; say(`${U} PENALISED. ${O} KICK 2`); return out({ k: 'kickoffThem' }); }
          say(`${O} PENALTY KICK MISSES`); say(`${U} TWENTY-METRE RESTART`); return out({ k: 'open', x: 20, y: y() });
        }
        x = Math.max(8, x - 20); say(`PENALTY. ${O} KICK TO TOUCH - ${at(x)}. A NEW SET`);
        tackle = 0; // a fresh set from the tap
        continue;
      }
      if (tackle === 3) say(`TACKLE 3 - ${at(x)}`);
    }
    // the last tackle
    if (x <= 28 && rng.chance(0.18)) {
      clock += 20;
      if (rng.chance(clamp(0.6 - x / 80, 0.2, 0.6))) { pts += 1; say('FIELD GOAL. 1 POINT'); return out({ k: 'kickoffThem' }); }
      say('FIELD GOAL MISSED'); say(`${U} TWENTY-METRE RESTART`); return out({ k: 'open', x: 20, y: y() });
    }
    if (x <= 25) {
      // an attacking kick: a bomb or a grubber into our in-goal
      clock += 20;
      const k = rng.next();
      if (k < clamp(0.13 + adv / 300, 0.06, 0.22)) {
        pts += 4; tries++;
        const conv = rng.chance(clamp(0.6 + (o.kick - 75) / 120, 0.3, 0.9));
        if (conv) pts += 2;
        say(`${O} BOMB. TRY TO ${O}`); say(conv ? 'CONVERTED' : 'CONVERSION MISSED');
        clock += 80;
        return out({ k: 'kickoffThem' });
      }
      if (k < 0.3) { say(`${O} GRUBBER. ${U} TAKE IT IN GOAL`); say(`${U} GOAL-LINE DROP-OUT... ${O} REGATHER. A NEW SET`); x = clamp(x + 15, 12, 40); continue; }
      say(`${O} KICK. ${U} DEFUSE IT`); return out({ k: 'open', x: rng.range(4, 10), y: y() });
    }
    // a long kick for territory on the last
    const nx = clamp(x - rng.range(30, 45), 4, 60);
    clock += 25; x = nx;
    if (nx < 8) { say(`${O} KICK LONG. ${U} TRAPPED IN GOAL`); say(`${U} GOAL-LINE DROP-OUT. ${O} BALL`); x = 45; continue; }
    say(`${O} KICK LONG ON THE LAST. ${U} FIELD IT`); return out({ k: 'open', x: nx, y: y() });
  }
  say(`${O} KICK IT AWAY`);
  return out({ k: 'open', x: clamp(x - 30, 6, 60), y: y() });
}
