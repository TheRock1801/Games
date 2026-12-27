import { Gfx, W, H } from '../engine/gfx';
import type { Game, PEv, Scene } from '../engine/game';
import { Rng, clamp } from '../engine/rng';
import { isMuted, setMuted, sfx } from '../engine/audio';
import { T, type Formation } from '../config';
import { SET_PLAYS_ENABLED, bookOf } from '../plays';
import { AttackPlay, FL, FW, IG, MID, POST, type Aim } from '../match/attack';
import { DEFENCE_WINDOW, LO_FLY, LO_NAMES, LO_OVER, LO_STRAIGHT, LO_TAP, LO_ZONES, Match, RUCK_INTRO, type Side } from '../match/match';
import { where } from '../match/oppsim';
import type { MatchResult } from '../career/types';
import { cupStage, cupNext, drawCup, NIGHT, SUN, MINT, SEA } from './cupart';
import { drawFlag } from './cupflags';
import { C, PITCH, scoreLine, button, colourDist, drawBall, drawMatchBall, drawPlayer, inRect, tc, type Rect, type SpritePose } from './ui';

// The pitch is far bigger than the screen: the camera follows the ball along it and across it.
// Pixels per metre along the pitch come from the tuning config; across it is a little tighter.
const TOP = 14;
const RUSH: Rect = [12, 63, 50, 34], DRIFT: Rect = [258, 63, 50, 34];
// Only the first match gets the full tutorial. Short prompts cover stoppages in every match.
export const TUTORIAL_KEY = 'trytime.tutorial.v1';
// Leave the longer hint bars off to keep the pitch clear.
const HINTS = false;
const VIEW_H = H - TOP;
const ZP = 4;              // pixels a ball rises per metre of height
const AIM_MIN = 8;         // pixels the passing thumb must pull back before an aim line appears
const AIM_MAX = 62;        // pull-back, in pixels, that gives the longest pass or kick
const SWIPE = 7;           // pixels the running thumb must travel before it counts as a movement
const FLICK_V = 230;       // pixels per second: faster than this on the running side is a sidestep
const FLICK_D = 9;

// run = the left half of the screen (the runner), ball = the right half (passing and kicking).
const CARRY = 0.05;        // a swipe that is let go is a small step across: this many metres per pixel, between 1 and 2.5 m

interface Touch {
  t0: number;
  id: number; side: 'run' | 'ball'; x0: number; y0: number; x: number; y: number;
  hist: { t: number; x: number; y: number }[]; armed: boolean; last: number;
  live?: boolean; // the ball was already in hand and running when this touch went down (so a tap is a drive)
}

// A practice situation instead of a full match: used by the Training Ground and the developer portal.
// report: stop at the first tackle (or score, or error) and show how the run went.
// countdown: 3, 2, 1, GO before the play starts by itself (the Training Ground).
export interface Sandbox { title: string; report?: boolean; countdown?: boolean; start(m: Match): void; onExit(): void }
interface Report { metres: number; broke: boolean; passed: boolean; error: string; scored: boolean; where: string }

export class MatchScene implements Scene {
  m: Match;
  camX = 0; camY = 0;
  private touches = new Map<number, Touch>();
  private now = 0;
  private lastPlay: AttackPlay | null = null;
  private plays = 0;
  private them: Side;
  private book: Formation[];
  private report: Report | null = null; private runX = 0;
  private bookOpen = false;
  private allPlays: Formation[] = [];
  private idle = 0;
  // tutorial: this is the player's first match, so the controls are explained. intro: the opening card is up.
  private tutorial = false; private intro = false;
  private resultSaved?: boolean;
  private readonly stage: string;
  // The pause button (top-left of the scoreboard) stops everything until Resume is pressed.
  private paused = false;
  private showingControls = false;
  private readyTime = 0;
  private pauseRect(): Rect { return [this.left, 0, 16, TOP]; }
  private canPause() { return !this.intro && !this.report && this.m.mode !== 'fulltime'; }

  constructor(private game: Game, us: Side, them: Side, knockout: boolean, seed: number, private onDone: (r: MatchResult) => void,
    private sandbox?: Sandbox, private saveResult?: (r: MatchResult) => boolean) {
    this.stage = !sandbox && game.career?.mode === 'cup' ? cupStage(game.career) : '';
    // Swap the away kit if the two jerseys are too alike.
    this.them = them;
    if (colourDist(us.c1, them.c1) < 170) {
      const alt = [them.c2, '#f4f1de', '#22252b'].filter(k => colourDist(k, PITCH.a) > 90)
        .sort((a, b) => colourDist(b, us.c1) - colourDist(a, us.c1))[0];
      if (alt && colourDist(alt, us.c1) > colourDist(them.c1, us.c1)) this.them = { ...them, c1: alt, c2: them.c1 };
    }
    this.m = new Match(us, this.them, new Rng(seed), knockout);
    this.allPlays = bookOf(game); this.book = this.allPlays;
    if (sandbox) this.restart();
    else { this.tutorial = game.store.get(TUTORIAL_KEY) !== '1'; this.intro = this.tutorial; }
  }

  private count = 0; // seconds left on the training countdown

  private retryRect(): Rect { return [W / 2 - 88, 122, 84, 20]; }
  private editRect(): Rect { return [W / 2 + 4, 122, 84, 20]; }

  private restart() {
    this.report = null; this.idle = 0; this.touches.clear();
    this.m.noContest = !!this.sandbox!.report;
    this.count = this.sandbox!.countdown ? 2.3 : 0;
    this.sandbox!.start(this.m);
    this.runX = this.m.play?.startX ?? this.m.spot.x;
    this.snapCam();
  }

  private get left() { return this.game.g.left; }
  private get vw() { return this.game.g.vw; }
  private get sx() { return T.camZoom; }
  private get sy() { return T.camZoom * 5 / 9; }
  private get k() { return T.spriteScale; }

  // ---- input ----
  private playsRect(): Rect { return [this.left + this.vw - 50, TOP + 3, 46, 14]; }
  private slotRect(i: number): Rect { return [this.left + this.vw - 96, TOP + 20 + i * 17, 92, 15]; }
  private exitRect(): Rect { return [this.left + 4, TOP + 3, 34, 14]; }
  // a set play is for the set piece itself: once the first phase has been played it is gone
  private canCall(p: AttackPlay) { return SET_PLAYS_ENABLED && p.state === 'ready' && !p.koOnly && p.phase <= 1 && this.book.length > 0 && !this.sandbox?.report; }

  onEv(e: PEv) {
    const m = this.m;
    // A cancelled pointer has no release coordinates. Never feed it into flick or kick logic.
    if (e.t === 'cancel') {
      if (this.touches.delete(e.id) && m.mode === 'goalkick' && m.pk?.phase === 'aim') m.pk.phase = 'wait';
      return;
    }
    if (this.sandbox && e.t === 'down' && inRect(e, this.exitRect())) { this.sandbox.onExit(); return; }
    if (this.paused) return; // the pause card's buttons take their taps when it is drawn
    if (e.t === 'down' && this.canPause() && inRect(e, this.pauseRect())) { this.paused = true; this.touches.clear(); sfx('ui'); return; }
    if (this.report) {
      if (e.t === 'down') { if (inRect(e, this.retryRect())) this.restart(); else if (inRect(e, this.editRect())) this.sandbox!.onExit(); }
      return;
    }
    if (this.count > 0) return; // nothing can be played until GO
    if (this.intro) { if (e.t === 'up') { this.intro = false; this.touches.clear(); } return; }
    if (m.mode === 'lineout' && m.lo) {
      this.syncLo();
      if (this.loStage !== 'throw' && m.lo.phase === 'aim') { if (e.t === 'down') this.loTap(e); return; }
      this.lineoutEv(e); return;
    }
    if (this.longOf()) { this.longKickEv(e); return; }
    if (m.mode === 'goalkick' && m.pk) { this.goalKickEv(e); return; }
    if (m.mode !== 'play' || !m.play) {
      if (e.t === 'down') m.press();
      if (e.t === 'up') this.touches.delete(e.id);
      return;
    }
    const p = m.play;
    const ts = e.ts ?? this.now;
    if (e.t === 'down') {
      // the set-play button and its five slots sit over the pitch and take the touch first
      if (this.canCall(p)) {
        if (inRect(e, this.playsRect())) { this.bookOpen = !this.bookOpen; sfx('ui'); return; }
        if (this.bookOpen) {
          for (let i = 0; i < this.book.length; i++) if (inRect(e, this.slotRect(i))) {
            p.usePlay(p.playName === this.book[i].name ? null : this.book[i]);
            this.bookOpen = false; sfx('ui'); return;
          }
          this.bookOpen = false;
        }
      }
      const side = e.x < W / 2 ? 'run' : 'ball';
      // one thumb per side: a new touch replaces a stale one
      for (const [id, t] of this.touches) if (t.side === side) this.touches.delete(id);
      this.touches.set(e.id, { id: e.id, side, x0: e.x, y0: e.y, x: e.x, y: e.y, hist: [{ t: ts, x: e.x, y: e.y }], armed: true, last: 0, t0: this.now, live: p.state === 'live' && p.ball.mode === 'held' });
      // the moment the passing thumb goes down the supporters set off, so the ball is taken at pace
      if (p.state === 'maul') p.playMaul(); // any touch plays it away from the maul, and that same touch carries on
      if (side === 'run') p.run(); else p.startRuns();
      return;
    }
    const t = this.touches.get(e.id);
    if (!t) return;
    t.x = e.x; t.y = e.y;
    if (t.side === 'run') this.flick(t, ts, p);
    if (e.t !== 'up') return;
    this.touches.delete(e.id);
    if (t.side === 'run') {
      // A swipe that is let go keeps him moving: a short one changes channel, a long one takes him right
      // across. A thumb that was held and steered has already put him where it wanted him.
      const dy = t.y - t.y0;
      // A quick press on the running side while he is carrying it: he drives into the next tackle
      if (t.live && this.now - t.t0 < 0.3 && Math.abs(dy) < 4 && Math.abs(t.x - t.x0) < 4) { p.drive(); return; }
      if (this.now - t.t0 < 0.45 && Math.abs(dy) >= SWIPE) p.shift(Math.sign(dy) * Math.min(2.5, Math.max(1, Math.abs(dy) * CARRY)));
      return;
    }
    const a = this.aimOf(t);
    if (a) p.release(a.ax, a.ay, a.power);
  }

  // The aim is the opposite of the pull, like drawing back a catapult. Screen pixels are turned into
  // metres so the dotted line on screen is exactly the line the ball takes.
  private aimOf(t: { x: number; y: number; x0: number; y0: number }): { ax: number; ay: number; power: number } | null {
    const dx = t.x - t.x0, dy = t.y - t.y0, len = Math.hypot(dx, dy);
    if (len < AIM_MIN) return null;
    return { ax: -dx / this.sx, ay: -dy / this.sy, power: clamp((len - AIM_MIN) / (AIM_MAX - AIM_MIN), 0, 1) };
  }

  // On the running side a fast movement is a move: up or down is a sidestep, forward near the line is a dive.
  // A slow drag only moves the runner across.
  private flick(t: Touch, ts: number, p: AttackPlay) {
    t.hist.push({ t: ts, x: t.x, y: t.y });
    while (t.hist.length > 2 && ts - t.hist[0].t > 0.09) t.hist.shift();
    if (t.hist.length < 2) return;
    const first = t.hist[0], d = t.y - first.y, dx = t.x - first.x, span = ts - first.t;
    const quick = (v: number) => Math.abs(v) >= FLICK_D && (span <= 0 ? Math.abs(v) >= 14 : Math.abs(v) / span >= FLICK_V);
    if (dx > 0 && quick(dx) && Math.abs(dx) > Math.abs(d) * 1.3 && p.canDive()) { p.dive(); t.armed = false; return; }
    const fast = quick(d) && Math.abs(d) >= Math.abs(dx);
    const dir = Math.sign(d);
    if (fast && (t.armed || dir !== t.last)) {
      p.sidestep(dir);
      t.armed = false; t.last = dir;
    } else if (!fast && Math.abs(d) < 3) t.armed = true;
  }

  private touch(side: 'run' | 'ball') { for (const t of this.touches.values()) if (t.side === side) return t; return null; }

  // ---- the lineout throw: the same pull-back, aimed in from touch ----
  private loGeom() {
    const m = this.m, into = m.spot.y < MID ? 1 : -1;
    return { x: m.spot.x, edge: m.spot.y, into };
  }
  private loAim(t: { x: number; y: number; x0: number; y0: number }) {
    const a = this.aimOf(t), lo = this.m.lo!, g = this.loGeom();
    // A sideways swipe with a few pixels of vertical jitter is not a throw.
    if (!a || Math.abs(t.y - t.y0) < AIM_MIN) return null;
    const inward = a.ay * g.into;
    if (inward <= 0) return null;
    // only a sensible corridor into the lineout: no throwing it down the touchline
    const ang = clamp(Math.atan2(a.ax, inward) * 0.5, -0.25, 0.25); // half as touchy as the thumb's own angle
    return { dist: 3 + a.power * (lo.maxD - 3), ang };
  }
  // A lineout starts with a choice: call a set play (everybody is put on its marks, ball in hand) or throw it in.
  private loFor: unknown = null; private loStage: 'ask' | 'pick' | 'throw' = 'throw';
  private loPlays() { return this.allPlays.filter(f => f.from === 'lineout'); }
  private syncLo() {
    const lo = this.m.lo;
    if (lo === this.loFor) return;
    this.loFor = lo;
    this.touches.clear(); // a thumb still held from the previous phase cannot throw
    this.loStage = lo && !this.sandbox && SET_PLAYS_ENABLED && this.loPlays().length ? 'ask' : 'throw';
  }
  private loRects(): Rect[] { return [[W / 2 - 86, 64, 82, 34], [W / 2 + 4, 64, 82, 34]]; }
  private loPickRect(i: number): Rect { return [W / 2 - 55, 44 + i * 21, 110, 18]; }
  private loTap(e: PEv) {
    const plays = this.loPlays();
    if (this.loStage === 'ask') {
      const [a, b] = this.loRects();
      if (inRect(e, a)) { sfx('ui'); if (plays.length === 1) this.m.lineoutPlay(plays[0]); else this.loStage = 'pick'; }
      else if (inRect(e, b)) { sfx('ui'); this.loStage = 'throw'; }
      return;
    }
    for (let i = 0; i < plays.length; i++) if (inRect(e, this.loPickRect(i))) { sfx('ui'); this.m.lineoutPlay(plays[i]); return; }
    this.loStage = 'ask';
  }
  private drawLoChoice(g: Gfx) {
    const plays = this.loPlays();
    g.rect(this.left, TOP, this.vw, H - TOP, C.dark, 0.35);
    if (this.loStage === 'ask') {
      const [a, b] = this.loRects();
      g.label('Lineout', W / 2, 44, 13, C.ink, { align: 1, display: true });
      g.card(a[0], a[1], a[2], a[3], C.gold); g.label('SET PLAY', a[0] + a[2] / 2, a[1] + 7, 11, C.dark, { align: 1, bold: true }); g.label(plays.length === 1 ? tc(plays[0].name) : `${plays.length} to choose from`, a[0] + a[2] / 2, a[1] + 22, 6, C.dark, { align: 1 });
      g.card(b[0], b[1], b[2], b[3], C.panel2); g.label('THROW', b[0] + b[2] / 2, b[1] + 7, 11, C.ink, { align: 1, bold: true }); g.label('Aim it yourself', b[0] + b[2] / 2, b[1] + 22, 6, C.dim, { align: 1 });
      return;
    }
    g.label('Which play?', W / 2, 28, 11, C.ink, { align: 1, display: true });
    plays.forEach((f, i) => { const q = this.loPickRect(i); g.card(q[0], q[1], q[2], q[3], C.gold); g.label(tc(f.name), q[0] + q[2] / 2, q[1] + 4, 9, C.dark, { align: 1, bold: true }); });
    g.label('Tap anywhere else to go back', W / 2, 44 + plays.length * 21 + 4, 6, C.dim, { align: 1 });
  }

  private lineoutEv(e: PEv) {
    const lo = this.m.lo!;
    if (lo.phase !== 'aim') return;
    // Resting a second thumb must not cancel the first thumb's throw.
    if (e.t === 'down') { this.touches.set(e.id, { id: e.id, side: 'ball', x0: e.x, y0: e.y, x: e.x, y: e.y, hist: [], armed: true, last: 0, t0: this.now }); return; }
    const t = this.touches.get(e.id);
    if (!t) return;
    t.x = e.x; t.y = e.y;
    if (e.t !== 'up') return;
    this.touches.delete(e.id);
    const a = this.loAim(t);
    if (a) {
      this.touches.clear();
      this.m.throwLine(a.dist, a.ang);
    }
  }

  // ---- long kicks the player aims himself: a penalty kick for touch, and our kick-off ----
  private longOf() { const m = this.m; return m.mode === 'touchkick' ? m.tkick : null; }

  private longKickEv(e: PEv) {
    const m = this.m, k = this.longOf()!;
    if (k.phase !== 'aim') return;
    if (e.t === 'down') { this.touches.clear(); this.touches.set(e.id, { id: e.id, side: 'ball', x0: e.x, y0: e.y, x: e.x, y: e.y, hist: [], armed: true, last: 0, t0: this.now }); return; }
    const t = this.touches.get(e.id);
    if (!t) return;
    t.x = e.x; t.y = e.y;
    if (e.t !== 'up') return;
    this.touches.delete(e.id);
    const a = this.aimOf(t);
    if (a) m.kickTouch(a.ax, a.ay, a.power);
  }

  // The dotted line is the kick in still air and nothing more. Whether it finds touch is for the player
  // to judge from the line, the landing marker, the touchline and the wind.
  private drawLongKick(g: Gfx) {
    const m = this.m, k = this.longOf()!, sc = this.k;
    const fx = this.X(k.from.x), fy = this.Y(k.from.y);
    this.posts(g, 0); this.posts(g, FL);
    drawPlayer(g, fx - 4 * sc, fy, m.us, 1, k.phase === 'aim' ? 'stand' : 'pass', 0, 1, sc);
    if (k.phase !== 'aim') {
      const p = m.longBall(k), bx = this.X(p.x), by = this.Y(p.y);
      g.rect(bx - 3 * sc, by, 6 * sc, 2, '#000', 0.3);
      drawMatchBall(g, bx, by - 5 * sc - Math.round(p.z * ZP), sc);
      return;
    }
    drawMatchBall(g, fx + 4 * sc, fy - 1, sc);
    this.drawWind(g, this.left + 6, TOP + 16);
    const t = this.touch('ball'), a0 = t ? this.aimOf(t) : null, a = a0 ? m.aimLong(k, a0.ax, a0.ay, a0.power) : null;
    if (t) { g.frame(t.x0 - 4, t.y0 - 4, 9, 9, C.ink); g.rect(t.x - 2, t.y - 2, 5, 5, C.gold, 0.8); }
    if (a) {
      const ex = this.X(a.x), ey = this.Y(a.y);
      this.dots(g, fx, fy, ex, ey, a.arc, 18, C.gold, true);
      // where it comes down in still air: a ring on the grass, always drawn
      g.frame(ex - 7, ey - 4, 15, 9, C.gold); g.frame(ex - 4, ey - 2, 9, 5, C.ink); g.rect(ex - 1, ey - 1, 3, 3, C.gold);
    }
    // the whole pitch in miniature: the kicker, the line of the kick and where it lands, against both touchlines
    const mw = 78, mh = Math.round(mw * FW / (FL + 2 * IG)), mx = this.left + this.vw - mw - 6, my = TOP + 4;
    const px = (x: number) => mx + (x + IG) / (FL + 2 * IG) * mw, py = (y: number) => my + y / FW * mh;
    g.rect(mx - 2, my - 2, mw + 4, mh + 4, C.dark, 0.85); g.rect(mx, my, mw, mh, PITCH.a);
    g.rect(mx, my, mw, 1, C.ink); g.rect(mx, my + mh - 1, mw, 1, C.ink);
    for (const x of [0, 22, 50, 78, 100]) g.rect(px(x), my, 1, mh, C.ink, x === 50 ? 0.8 : 0.4);
    g.rect(px(k.from.x) - 1, py(k.from.y) - 1, 3, 3, m.us.c1); g.frame(px(k.from.x) - 2, py(k.from.y) - 2, 5, 5, C.ink);
    if (a) {
      for (let i = 1; i <= 8; i++) g.rect(px(k.from.x + (a.x - k.from.x) * i / 8), my + (k.from.y + (a.y - k.from.y) * i / 8) / FW * mh, 1, 1, C.gold);
      g.rect(px(a.x) - 1, my + a.y / FW * mh - 1, 3, 3, C.gold);
    }
    g.rect(this.left, H - 19, this.vw, 19, C.dark, 0.62);
    g.label('Kick for touch: pull back to aim, let go to kick', W / 2, H - 17, 7, C.ink, { align: 1 });
    g.label('It has to cross a touchline. Judge it from the line, the marker and the wind', W / 2, H - 9, 6.5, C.dim, { align: 1 });
  }

  update(dt: number) {
    const m = this.m;
    this.now += dt;
    if (this.report || this.intro || this.paused) return;
    // Allow a moment to read the formation before prompting for the next phase.
    const waiting = (m.mode === 'play' && m.play?.state === 'ready') ||
      (m.mode === 'goalkick' && m.pk && (m.pk.phase === 'wait' || m.pk.phase === 'aim'));
    const finger = this.touch('ball');
    const aiming = finger && this.aimOf(finger);
    this.readyTime = waiting && !aiming ? this.readyTime + dt : 0;
    if (this.count > 0) {
      // 3, 2, 1: everybody stands still. At GO the play runs, and from then on the ball is the player's to pass.
      this.count -= dt;
      if (this.count <= 0 && m.play) { m.play.run(); sfx('whistle'); }
      return;
    }
    if (m.mode === 'play' && m.play) {
      const p = m.play;
      if (p !== this.lastPlay) {
        this.lastPlay = p; this.plays++; this.bookOpen = false;
        const kind = p.cfg.kind;
        this.book = this.allPlays.filter(f => (kind === 'lineout' ? f.from === 'lineout' : kind === 'scrum' ? f.from !== 'lineout' : false)); for (const t of this.touches.values()) if (t.side === 'run') { t.x0 = t.x; t.y0 = t.y; t.hist = []; }
      }
      const r = this.touch('run');
      if (r && p.state === 'ready' && Math.abs(r.y - r.y0) >= SWIPE) p.run();
      if (this.touch('ball') && p.state === 'ready') p.startRuns();
      if (r) {
        const d = r.y - r.y0;
        p.drift = Math.abs(d) < 2 ? 0 : Math.sign(d) * clamp((Math.abs(d) - 2) / 9, 0, 1);
      } else p.drift = 0;
      if (p.state !== 'ready') this.bookOpen = false;
    } else if (this.touches.size && m.mode !== 'ruck' && m.mode !== 'lineout' && m.mode !== 'touchkick' && m.mode !== 'goalkick') this.touches.clear();
    const tap = this.game.tap;
    if (tap && m.mode === 'oppsim') {
      const call = inRect(tap, RUSH) ? 'rush' : inRect(tap, DRIFT) ? 'drift' : null;
      if (call && m.defence) { m.callDefence(call); sfx('ui'); }
      else m.tap();
      this.game.tap = null; // a skip must not also press a button on the next screen
    } else if (tap && m.mode === 'banner') m.tap();
    m.update(dt);
    // Commit on the same frame as the whistle. A skip tap must not dismiss the result.
    if (m.done && this.resultSaved === undefined) {
      this.game.tap = null;
      this.resultSaved = this.saveResult?.(m.result()) ?? true;
      if (this.tutorial) this.game.store.set(TUTORIAL_KEY, '1');
    }
    for (const s of m.sfx.splice(0)) sfx(s);
    // A test run of a play ends at the first tackle, score or mistake, with a short report.
    const tp = m.play;
    if (this.sandbox?.report && tp && (tp.state === 'done' || (tp.ruckSeq > 0 && tp.state !== 'tackle'))) {
      const e = tp.end, scored = e?.k === 'try';
      const endX = scored ? FL : tp.ruck?.x ?? tp.ball.x;
      this.report = {
        metres: Math.round(endX - this.runX), broke: tp.breaks > 0, passed: tp.catches > 0, scored,
        where: scored ? 'Over their line' : `${tc(where(endX))}, ${Math.max(0, Math.round(FL - endX))} m out`,
        error: e?.k === 'turnover' ? ({ knockon: 'Knock-on', intercept: 'Intercepted', loose: 'Loose ball lost', stripped: 'Lost in the tackle', touch: 'Into touch', kick: 'Kicked away', charged: 'Charged down', ruck: 'Turned over', holding: 'Penalised', short: 'Not ten metres' } as Record<string, string>)[e.why] : '',
      };
      return;
    }
    // A practice situation starts again a moment after it ends.
    if (this.sandbox) {
      const going = m.mode === 'play' || m.mode === 'ruck' || m.mode === 'lineout' || m.mode === 'scrum';
      this.idle = going ? 0 : this.idle + dt;
      if (this.idle > 1.6) this.restart();
    }
    const c = this.camTarget(), k = Math.min(1, dt * T.camSmooth);
    this.camX += (c.x - this.camX) * k; this.camY += (c.y - this.camY) * k;
  }

  private camTarget() {
    const m = this.m, usePlay = m.play && (m.mode === 'play' || m.mode === 'ruck' || m.mode === 'banner');
    const view = this.vw / this.sx, top = -50, bottom = Math.max(top, FW * this.sy - VIEW_H + 50);
    const xLim = (x: number) => clamp(x, -IG - 5, FL + IG + 5 - view);
    const k = m.mode === 'goalkick' ? m.pk : null;
    if (k) {
      // a kick at goal: the kicker at the left, the posts in view, then follow the ball
      if (k.phase === 'fly' || k.phase === 'over') {
        const p = m.flightAt(k, k.phase === 'fly' ? Math.min(1, k.t / k.dur) : 1);
        return { x: xLim(Math.min(p.x - view * 0.55, FL + 4 - view)), y: clamp(((p.y + MID) / 2) * this.sy - VIEW_H / 2, top, bottom) };
      }
      return { x: xLim(Math.min(k.from.x - 4, FL + 4 - view)), y: clamp(((k.from.y + MID) / 2) * this.sy - VIEW_H / 2, top, bottom) };
    }
    const lk = this.longOf();
    if (lk) {
      const yOf = (y: number) => clamp(y * this.sy - VIEW_H / 2, top, bottom);
      if (lk.phase !== 'aim') { const p = m.longBall(lk); return { x: xLim(p.x - view * 0.5), y: yOf(p.y) }; }
      const t = this.touch('ball'), a0 = t ? this.aimOf(t) : null, a = a0 ? m.aimLong(lk, a0.ax, a0.ay, a0.power) : null;
      // slide along so the landing spot is on screen, but never so far that the kicker is lost
      const wantX = a ? Math.min(lk.from.x - 3, a.x - view * 0.8) : lk.from.x - view * 0.25;
      return { x: xLim(Math.max(wantX, lk.from.x - view + 6)), y: yOf(a ? (lk.from.y + clamp(a.y, 0, FW)) / 2 : lk.from.y) };
    }
    if (m.mode === 'lineout') {
      // the thrower stands on the touchline: give him headroom at the top, and room for his feet at the bottom
      const upper = m.spot.y < MID;
      return { x: xLim(m.spot.x - view * 0.45), y: upper ? -30 : FW * this.sy - VIEW_H + 22 };
    }
    if (usePlay && m.play!.koOnly && m.play!.penKick) {
      const p = m.play!, c = p.att[p.carrier], t = this.touch('ball'), a0 = t ? this.aimOf(t) : null, a = a0 ? p.aim(a0.ax, a0.ay, a0.power) : null;
      const wantX = a ? Math.min(c.x - 3, a.x - view * 0.8) : c.x - view * 0.25;
      return { x: xLim(Math.max(wantX, c.x - view + 6)), y: clamp((a ? (c.y + clamp(a.y, 0, FW)) / 2 : c.y) * this.sy - VIEW_H / 2, top, bottom) };
    }
    const fx = usePlay ? m.play!.ball.x : m.spot.x, fy = usePlay ? m.play!.ball.y : m.spot.y;
    // running the other way in a counterattack: keep the space they are running into in view
    const lead = usePlay && m.play!.state === 'counter' ? 1 - T.camLead : T.camLead;
    return { x: xLim(fx - view * lead), y: clamp(fy * this.sy - VIEW_H / 2, top, bottom) };
  }

  snapCam() { const c = this.camTarget(); this.camX = c.x; this.camY = c.y; }

  private X(x: number) { return this.left + Math.round((x - this.camX) * this.sx); }
  private Y(y: number) { return TOP + Math.round(y * this.sy - this.camY); }

  // ---- drawing ----
  draw(g: Gfx) {
    const m = this.m, L = this.left, VW = this.vw;
    g.rect(L, 0, VW, H, C.dark);
    this.drawField(g);
    const showPlay = m.play && (m.mode === 'play' || m.mode === 'ruck' || m.mode === 'banner' || m.mode === 'scrum' || m.mode === 'lineout');
    if (showPlay) this.drawPlay(g, m.play!);
    if (m.mode === 'lineout' && m.lo && m.play) {
      this.syncLo();
      if (this.loStage !== 'throw' && m.lo.phase === 'aim') this.drawLoChoice(g); else this.drawLineout(g, m.play);
    }
    if (this.longOf()) this.drawLongKick(g);
    if (m.mode === 'goalkick' && m.pk) this.drawGoalKick(g);
    if (m.mode === 'penalty') { this.posts(g, 0); this.posts(g, FL); drawPlayer(g, this.X(m.spot.x), this.Y(m.spot.y), m.us, 1, 'stand', 0, 1, this.k); drawMatchBall(g, this.X(m.spot.x) + 9, this.Y(m.spot.y) - 1, this.k); }
    this.hud(g);
    if (this.intro) { this.drawIntro(g); return; }
    if (this.paused) { this.drawPaused(g); return; }
    switch (m.mode) {
      case 'play': this.drawControls(g, m.play!); break;
      case 'banner': {
        const b = m.banner;
        g.rect(L, 64, VW, 46, C.dark, 0.86); g.rect(L, 64, VW, 1, C.gold); g.rect(L, 109, VW, 1, C.gold);
        if (this.stage && (m.clock < 2 || b.title === 'HALF TIME')) {
          g.card(77, 45, 166, 19, NIGHT);
          drawCup(g, 90, 46, 17);
          g.label('WORLD CHAMPIONSHIP', 162, 49, 9, SUN, { align: 1, bold: true });
          g.rect(228, 52, 7, 2, MINT);
        }
        g.label(b.title, W / 2, b.sub ? 70 : 77, b.title.length > 18 ? 15 : 20, C.gold, { align: 1, display: true });
        if (b.sub) g.label(b.sub, W / 2, 94, 9, C.ink, { align: 1 });
        break;
      }
      case 'ruck':
        if (m.ruckIntro > 0) {
          // in fast, held, out fast
          const t = RUCK_INTRO - m.ruckIntro, a = Math.min(1, t / 0.1, m.ruckIntro / 0.14);
          this.outlined(g, 'CONTESTED', W / 2, 66 - (1 - Math.min(1, t / 0.1)) * 8, 30, C.gold, a);
        } else if (m.timing) this.drawTiming(g);
        break;
      case 'penalty': this.drawMenu(g); break;
      case 'oppsim': this.drawSim(g); break;
      case 'fulltime': this.drawFullTime(g); break;
    }
    if (this.sandbox) {
      const r = this.exitRect();
      g.card(r[0], r[1], r[2], r[3], C.dark, 0.8); g.label('Exit', r[0] + r[2] / 2, r[1] + 3, 7.5, C.ink, { align: 1, bold: true });
      g.label(this.sandbox.title, r[0] + r[2] + 6, r[1] + 3, 7.5, C.ink, { a: 0.85 });
      const rp = this.report;
      if (rp) {
        g.card(W / 2 - 96, 34, 192, 114, C.dark, 0.95); g.rect(W / 2 - 95, 34, 190, 2, C.gold);
        g.label(rp.scored ? 'Try!' : rp.error ? rp.error : 'Tackled', W / 2, 39, 15, rp.scored ? C.gold : rp.error ? C.red : C.ink, { align: 1, display: true });
        const rows: [string, string][] = [['Metres gained', String(rp.metres)], ['Defensive line broken', rp.broke ? 'Yes' : 'No'], ['Pass completed', rp.passed ? 'Yes' : 'No'], ['Try scored', rp.scored ? 'Yes' : 'No'], ['Play ended', rp.where]];
        rows.forEach(([a, b], i) => { g.label(a, W / 2 - 84, 60 + i * 11, 7.5, C.dim); g.label(b, W / 2 + 84, 60 + i * 11, 7.5, b === 'Yes' ? C.gold : C.ink, { align: 2, bold: true }); });
        const rr = this.retryRect(), er = this.editRect();
        g.card(rr[0], rr[1], rr[2], rr[3], C.gold); g.label('RETRY PLAY', rr[0] + rr[2] / 2, rr[1] + 5, 9, C.dark, { align: 1, bold: true });
        g.card(er[0], er[1], er[2], er[3], C.panel2); g.label('EDIT PLAY', er[0] + er[2] / 2, er[1] + 5, 9, C.ink, { align: 1, bold: true });
      }
      if (this.count > 0) {
        // 3... 2... 1... GO!
        const n = Math.ceil((this.count - 0.5) / 0.6), txt = n >= 1 ? String(n) : 'GO!', beat = n >= 1 ? ((this.count - 0.5) / 0.6) % 1 : this.count / 0.5;
        this.outlined(g, txt, W / 2, 60 - beat * 6, 44 + beat * 10, C.gold);
      }
    }
  }

  // Describe the two sides of the pitch so these instructions also work with a mouse.
  private drawIntro(g: Gfx) {
    const L = this.left, VW = this.vw, mid = L + VW / 2, t = this.now;
    g.rect(L, TOP, VW, H - TOP, C.dark, 0.9);
    g.rect(mid, TOP + 10, 1, H - TOP - 34, C.ink, 0.3);
    const half = (cx: number, head: string, big: string, lines: string[], kick: boolean) => {
      g.label(head, cx, TOP + 10, 8, C.dim, { align: 1, bold: true });
      g.label(big, cx, TOP + 21, 20, C.gold, { align: 1, display: true });
      // a thumb and what it does, moving
      const ty = TOP + 74, k = (t * 0.9) % 1;
      if (!kick) {
        const dy = Math.sin(t * 2.4) * 12;
        g.rect(cx - 1, ty - 18, 2, 36, C.ink, 0.25);
        for (const d of [-1, 1]) { g.rect(cx - 3, ty + d * 20 - 1, 7, 2, C.ink, 0.5); g.rect(cx - 1, ty + d * 22 - 1, 3, 2, C.ink, 0.5); }
        g.card(cx - 7, ty - 7 + dy, 14, 14, C.gold);
      } else {
        const px = cx + 14 - 26 * Math.min(1, k * 1.6), py = ty + 8 - 12 * Math.min(1, k * 1.6);
        for (let i = 1; i <= 7; i++) g.rect(cx + 14 + (cx + 14 - px) * i / 3 - 1, ty + 8 + (ty + 8 - py) * i / 3 - 1, 2, 2, C.gold, k < 0.62 ? 0.9 : 0);
        g.frame(cx + 10, ty + 4, 9, 9, C.ink);
        g.card(px - 6, py - 6, 12, 12, C.gold, k < 0.62 ? 1 : 0.35);
      }
      lines.forEach((ln, i) => g.label(ln, cx, TOP + 104 + i * 11, 8, C.ink, { align: 1 }));
    };
    half(L + VW / 4, 'Left half of screen', 'RUN', ['Press to run', 'Drag up or down to steer', 'Flick to sidestep'], false);
    half(L + VW * 0.75, 'Right half of screen', 'PASS & KICK', ['Pull away from the target, let go', 'Aim back or across to pass', 'Aim forward to kick'], true);
    g.label('Tap or click to start', W / 2, H - 16, 9, C.gold, { align: 1, bold: true, a: 0.7 + 0.3 * Math.sin(t * 4) });
  }

  // The pause card: the match is frozen underneath until Resume.
  private drawPaused(g: Gfx) {
    const L = this.left, VW = this.vw;
    g.rect(L, TOP, VW, H - TOP, C.dark, 0.82);
    if (this.showingControls) {
      g.label('CONTROLS', W / 2, 20, 13, C.gold, { align: 1, display: true });
      const panel = (x: number, y: number, title: string, first: string, second: string) => {
        g.card(x, y, 150, 33, C.dark, 0.9);
        g.label(title, x + 6, y + 2, 8, C.gold, { bold: true });
        g.label(first, x + 6, y + 12, 7.5, C.ink);
        g.label(second, x + 6, y + 22, 7.5, C.ink);
      };
      panel(7, 38, 'Left side   Run', 'Press to run. Drag to steer.', 'Flick up or down to sidestep.');
      panel(163, 38, 'Right side   Pass or kick', 'Pull away from the target, let go.', 'Aim across to pass, ahead to kick.');
      panel(7, 73, 'Lineout', 'Pull up for a throw from the top.', 'Pull down from the bottom.');
      panel(163, 73, 'Contested ruck', 'Tap when the marker hits green.', 'Gold wins a penalty.');
      panel(7, 108, 'Kick at goal', 'Pull left. Allow for wind.', 'Touch starts the conversion rush.');
      panel(163, 108, 'Scrum and maul', 'Wait for the scrum to finish.', 'Tap to play away from a maul.');
      if (button(this.game, g, 7, 146, 150, 26, 'Back', { size: 9 })) this.showingControls = false;
      if (button(this.game, g, 163, 146, 150, 26, 'Resume', { primary: true, size: 10 })) {
        this.showingControls = false; this.paused = false; this.touches.clear();
      }
      return;
    }
    this.outlined(g, 'PAUSED', W / 2, 40, 28, C.gold);
    if (button(this.game, g, W / 2 - 60, 88, 120, 24, 'Resume', { primary: true, size: 11 })) { this.paused = false; this.touches.clear(); return; }
    if (button(this.game, g, W / 2 - 60, 116, 120, 24, 'Controls', { size: 9 })) this.showingControls = true;
    if (button(this.game, g, W / 2 - 60, 144, 120, 24, isMuted() ? 'Sound off' : 'Sound on', { size: 8 })) setMuted(!isMuted());
  }

  // Big display lettering with a dark outline, for calls that must not be missed.
  private outlined(g: Gfx, txt: string, x: number, y: number, size: number, col: string, a = 1) {
    for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-1.5, -1.5], [1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [0, 3]]) g.label(txt, x + dx, y + dy, size, C.dark, { align: 1, display: true, a });
    g.label(txt, x, y, size, col, { align: 1, display: true, a });
  }

  private drawField(g: Gfx) {
    const X = (x: number) => this.X(x), sx = this.sx, fh = FW * this.sy, L = this.left, VW = this.vw, Tp = this.Y(0);
    g.rect(L, TOP, VW, VIEW_H, PITCH.edge);
    for (let i = 0; i < 10; i++) g.rect(X(i * 10), Tp, 10 * sx + 1, fh, i % 2 ? PITCH.b : PITCH.a);
    // the in-goals are a different green with a hatch, so the try line is impossible to miss
    for (const x0 of [-IG, FL]) {
      g.rect(X(x0), Tp, IG * sx, fh, PITCH.goal);
      for (let y = 0; y < fh; y += 10) g.rect(X(x0), Tp + y, IG * sx, 3, '#fff', 0.06);
    }
    g.rect(X(-IG), Tp, 3, fh, this.m.us.c1); g.rect(X(FL + IG) - 3, Tp, 3, fh, this.them.c1);
    const ink = C.ink;
    g.rect(X(0) - 1, Tp, 3, fh, ink); g.rect(X(FL) - 1, Tp, 3, fh, ink);          // try lines
    g.rect(X(50) - 1, Tp, 3, fh, ink, 0.95);                                         // halfway
    g.rect(X(22), Tp, 2, fh, ink, 0.85); g.rect(X(78), Tp, 2, fh, ink, 0.85);       // the 22s
    for (const x of [5, 40, 60, 95]) for (let y = 0; y < fh; y += 9) g.rect(X(x), Tp + y, 1, 5, ink, 0.4);
    for (const y of [5, 15, FW - 15, FW - 5]) for (const x of [5, 22, 40, 50, 60, 78, 95]) g.rect(X(x) - 5, this.Y(y), 11, 1, ink, 0.45);
    g.rect(X(-IG), Tp, (FL + 2 * IG) * sx, 2, ink, 0.95); g.rect(X(-IG), Tp + fh - 2, (FL + 2 * IG) * sx, 2, ink, 0.95);
    // big painted numbers either side of each line, near both touchlines
    for (const [x, s] of [[22, '22'], [50, '50'], [78, '22']] as const) for (const y of [7, FW - 7]) g.pix(s, X(x) + 6, this.Y(y) - 10, ink, 4, 0, 0.8);
    this.drawStadium(g, Tp, fh);
  }

  // What is beyond the touchlines. Far side: boards and a stand of spectators. Near side: boards, the two
  // benches with reserves and a coach each, a touch judge keeping up with play, and the kit that lies about.
  // All of it is kept dim and small: it is there to be a stadium, not to be looked at.
  private drawStadium(g: Gfx, Tp: number, fh: number) {
    const X = (x: number) => this.X(x), sx = this.sx, L = this.left, VW = this.vw, us = this.m.us, th = this.them;
    const cols = [us.c1, C.ink, th.c1, C.dark];
    const Bt = Tp + fh; // the near touchline
    // Keep tournament hoardings outside the playing area.
    const boards = (y: number, offset: number) => {
      for (let i = -1; i < 12; i++) {
        const x = X(i * 10) + 1, w = 10 * sx - 2;
        if (x > L + VW || x + w < L) continue;
        if (this.stage && i % 2 === 0 && w >= 64) {
          g.rect(x, y, w, 6, NIGHT);
          g.label('WORLD CHAMPIONSHIP', x + w / 2, y + 0.2, 5, MINT, { align: 1, bold: true });
        } else g.rect(x, y, w, 6, cols[(i + offset) % 4], 0.9);
      }
    };
    // far side: tiered stands full of people, rising to the top of the screen
    this.stand(g, Tp - 14, -1);
    g.rect(L, Tp - 14, VW, 3, '#8b969c'); g.rect(L, Tp - 12, VW, 1, '#5d676d');                  // the walkway in front of the stand
    boards(Tp - 11, 4);
    g.rect(L, Tp - 5, VW, 5, PITCH.edge);
    // near side: the run-off, then boards
    g.rect(L, Bt, VW, 40, PITCH.edge);
    boards(Bt + 27, 6);
    g.rect(L, Bt + 33, VW, 3, '#8b969c');
    this.stand(g, Bt + 36, 1);                                                                       // the near stand, below the boards
    // behind each dead-ball line: a run-off, boards, then an end stand
    for (const side of [-1, 1]) {
      const edge = X(side < 0 ? -IG : FL + IG), off = Math.round(2.5 * sx), bx = edge + side * off;
      const x0 = side < 0 ? L : bx + side * 4, x1 = side < 0 ? bx - 4 : L + VW;
      if (x1 <= x0) continue;
      g.rect(side < 0 ? bx - 3 : bx, Tp - 11, 3, fh + 11 + 33, cols[side < 0 ? 0 : 2], 0.9);     // boards along the dead-ball line
      g.rect(x0, Tp - 14, x1 - x0, fh + 50, '#2a353b');
      for (let x = side < 0 ? x1 - 5 : x0 + 1, c = 0; side < 0 ? x >= x0 - 4 : x <= x1; x += side * 5, c++) {
        for (let y = Tp - 12, r = 0; y < Bt + 34; y += 5, r++) this.fan(g, x, y, c * 31 + r * 7 + (side < 0 ? 3 : 11));
        if (c % 6 === 5) g.rect(x - 1, Tp - 14, 1, fh + 50, '#1b2428');                            // a gangway
      }
    }
    const bench = (x0: number, kit: { c1: string; c2: string }, face: number) => {
      const bx = X(x0), w = 9 * sx;
      g.rect(bx, Bt + 9, w, 13, '#1d2a30', 0.9); g.rect(bx, Bt + 9, w, 2, '#F7F1E4', 0.5);           // the dugout and its roof
      for (let n = 0; n < 6; n++) { const px = bx + 5 + n * (w - 10) / 5; g.rect(px - 1, Bt + 13, 3, 2, '#d9a066'); g.rect(px - 2, Bt + 15, 5, 4, kit.c1); g.rect(px - 2, Bt + 16, 5, 1, kit.c2); } // reserves
      drawPlayer(g, bx + (face > 0 ? w + 6 : -6), Bt + 9, { c1: '#2b3238', c2: '#F7F1E4' }, 1, 'stand', 0, face, 0.75);        // the coach, on his feet
      for (let n = 0; n < 3; n++) g.rect(bx + (face > 0 ? -5 - n * 3 : w + 3 + n * 3), Bt + 19, 2, 3, n % 2 ? C.gold : '#9cc4e0');  // water bottles
    };
    bench(36, us, 1); bench(55, th, -1);
    g.rect(X(47.5), Bt + 12, 5 * sx, 7, '#F7F1E4', 0.8); g.rect(X(47.5) + 2, Bt + 14, 5 * sx - 4, 3, '#25333A', 0.8);                 // the fourth official's table
    // the touch judge runs the line level with the ball
    const bxw = this.m.play ? this.m.play.ball.x : this.m.spot.x;
    drawPlayer(g, X(clamp(bxw, 0, FL)), Bt + 6, { c1: '#f4be46', c2: '#25333A' }, 0, this.m.mode === 'play' ? 'run' : 'stand', this.now * 8, 1, 0.8);
    g.rect(X(clamp(bxw, 0, FL)) + 4, Bt - 6, 1, 6, '#25333A'); g.rect(X(clamp(bxw, 0, FL)) + 5, Bt - 6, 4, 3, C.red);
    // corner flags
    for (const x of [0, FL]) for (const y of [Tp, Bt]) { g.rect(X(x), y - 8, 1, 8, C.ink); g.rect(X(x) + 1, y - 8, 3, 2, C.red); }
  }

  // A tiered stand along a touchline: from y0 away from the pitch (dir -1 up the screen, 1 down it) to the
  // edge of the screen. Rows of supporters in both sides' colours and plain clothes, a concrete step every few
  // rows, gangways, and the odd one on his feet. Fixed to the pitch, so it scrolls with the camera.
  private stand(g: Gfx, y0: number, dir: number) {
    const L = this.left, VW = this.vw, sx = this.sx, ox = Math.round(this.camX * sx);
    const yEnd = dir < 0 ? TOP - 6 : H + 6;
    g.rect(L, Math.min(y0, yEnd), VW, Math.abs(yEnd - y0), '#2a353b');
    const i0 = Math.floor(ox / 5) - 2;
    for (let r = 0, y = y0 + (dir < 0 ? -6 : 1); dir < 0 ? y > yEnd - 6 : y < yEnd; r++, y += dir * 6) {
      if (r % 5 === 4) { g.rect(L, y, VW, 2, '#56636a'); continue; }                               // the step at the front of a tier
      for (let i = i0; i < i0 + VW / 5 + 4; i++) {
        if (((i % 23) + 23) % 23 === 0) { g.rect(L + i * 5 - ox, y - 1, 5, 7, '#1b2428'); continue; } // gangway
        this.fan(g, L + i * 5 - ox + (r & 1 ? 2 : 0), y, i * 13 + r * 29);
      }
    }
  }

  // One supporter: a shirt and a head. Some wear the home colours, some the away, the rest anything.
  private fan(g: Gfx, x: number, y: number, seed: number) {
    const h = ((seed * 2654435761) >>> 0) % 997;
    if (h % 13 === 0) return; // an empty seat
    const us = this.m.us, th = this.them;
    const shirts = [us.c1, us.c1, us.c2, th.c1, '#d9d4c5', '#3b4a52', '#9aa7ad', '#c7593a', '#e2c15a', '#24303a', '#7c4f8a'];
    const skin = ['#f1c9a5', '#d9a066', '#a8703f', '#6f4a2a'][h % 4];
    const up = h % 17 === 0 ? Math.round(Math.sin(this.now * 6 + h) + 1) : 0; // on his feet now and then
    g.rect(x, y + 2 - up, 3, 3, shirts[h % shirts.length]);
    g.rect(x + 1, y + 1 - up, 1, 1, skin); g.rect(x, y - up, 3, 1, skin, h % 3 ? 1 : 0); // head (and a cap on some)
  }

  // The whole pitch in miniature: the kicker, the line of the kick and where it lands, against both touchlines.
  private miniMap(g: Gfx, from: { x: number; y: number }, a: { x: number; y: number } | null) {
    const mw = 78, mh = Math.round(mw * FW / (FL + 2 * IG)), mx = this.left + this.vw - mw - 6, my = TOP + 4;
    const px = (x: number) => mx + (x + IG) / (FL + 2 * IG) * mw, py = (y: number) => my + y / FW * mh;
    g.rect(mx - 2, my - 2, mw + 4, mh + 4, C.dark, 0.85); g.rect(mx, my, mw, mh, PITCH.a);
    g.rect(mx, my, mw, 1, C.ink); g.rect(mx, my + mh - 1, mw, 1, C.ink);
    for (const x of [0, 22, 50, 78, 100]) g.rect(px(x), my, 1, mh, C.ink, x === 50 ? 0.8 : 0.4);
    g.rect(px(from.x) - 1, py(from.y) - 1, 3, 3, this.m.us.c1); g.frame(px(from.x) - 2, py(from.y) - 2, 5, 5, C.ink);
    if (!a) return;
    for (let i = 1; i <= 8; i++) g.rect(px(from.x + (a.x - from.x) * i / 8), py(from.y + (a.y - from.y) * i / 8), 1, 1, C.gold);
    g.rect(px(a.x) - 1, py(a.y) - 1, 3, 3, C.gold);
  }

  private posts(g: Gfx, x: number) {
    const k = this.k, px = this.X(x), far = this.Y(MID - POST), near = this.Y(MID + POST);
    const tall = Math.round(34 * k), bar = Math.round(15 * k), white = '#FBF8EE', edge = '#1C2327', shade = '#C9C3B0';
    // shadows on the grass, falling away to the right
    for (const y of [far, near]) for (let i = 0; i < 10; i++) g.rect(px + 2 + i * 2, y - i, 3, 2, '#000', 0.16);
    const upright = (y: number, w: number) => {
      g.rect(px - 1, y - tall - 1, w + 2, tall + 2, edge);
      g.rect(px, y - tall, w, tall, white); g.rect(px + w - 1, y - tall, 1, tall, shade);
      // the pad round the base, in the home side's colour
      g.rect(px - 2, y - 7 * k, w + 4, 7 * k + 1, edge); g.rect(px - 1, y - 7 * k + 1, w + 2, 7 * k - 1, x === 0 ? this.m.us.c1 : this.them.c1);
    };
    upright(far, 2);
    // the crossbar joins the two uprights at bar height
    g.rect(px - 1, far - bar - 2, 5, near - far + 4, edge);
    g.rect(px, far - bar - 1, 3, near - far + 2, white); g.rect(px + 2, far - bar - 1, 1, near - far + 2, shade);
    upright(near, 3);
    // a flag on top of each so the tops read against the grass
    g.rect(px + 3, near - tall - 1, 4, 3, C.gold); g.rect(px + 2, far - tall - 1, 3, 2, C.gold);
  }

  // The posts as seen from straight above, for kicks at goal: a crossbar lying on the goal line between two
  // upright pads, with the gap between them lit, so it is obvious where the ball has to cross.
  private flatPosts(g: Gfx, x: number, lit: boolean) {
    const px = this.X(x), far = this.Y(MID - POST), near = this.Y(MID + POST), white = '#FBF8EE', edge = '#1C2327';
    const pad = x === 0 ? this.m.us.c1 : this.them.c1;
    // the target: the gap between the posts, lit right through the in-goal
    if (lit) { const pulse = 0.28 + 0.12 * Math.sin(this.now * 5); g.rect(px - 10, far, this.X(x + IG) - px + 10, near - far, C.gold, pulse); g.rect(px - 10, far, this.X(x + IG) - px + 10, 1, C.gold, 0.9); g.rect(px - 10, near - 1, this.X(x + IG) - px + 10, 1, C.gold, 0.9); }
    g.rect(px - 1, far, 3, near - far, edge);
    g.rect(px, far, 1, near - far, white);
    // the uprights are round and thin: a small disc each, white with a dark rim, and a flag on top
    // fluttering out with the wind so it reads at a glance
    const w = this.m.wind, fl = Math.hypot(w.x, w.y) || 1, fx = Math.round((w.x / fl) * 3), fy = Math.round((w.y / fl) * 2);
    const disc = (cy: number) => {
      g.rect(px - 2, cy - 2, 5, 5, edge); g.rect(px - 1, cy - 1, 3, 3, white);
      const wave = Math.round(Math.sin(this.now * 9 + cy) * 0.6);
      g.rect(px + 1, cy - 1, 1, 1, C.dark);
      g.rect(px + 1 + Math.min(0, fx) + (fx > 0 ? 1 : -1), cy - 1 + fy + wave, 3, 2, C.gold);
    };
    disc(far); disc(near);
  }

  private drawPlay(g: Gfx, p: AttackPlay) {
    const us = this.m.us, th = this.them, k = this.k, b = p.ball;
    const held = b.mode === 'held', st = p.state, moving = st !== 'ready' || p.atRuck;
    const tk = p.tk && st === 'tackle' ? p.tk : null, tkK = tk ? Math.min(1, tk.t / tk.dur) : 0;
    const c = p.att[p.carrier];
    const list: { y: number; f: () => void }[] = [];
    list.push({ y: MID - POST, f: () => { this.posts(g, 0); this.posts(g, FL); } });

    const lo = this.m.mode === 'lineout' ? this.m.lo : null, heave = this.m.mode === 'scrum' ? Math.sin(this.now * 14) * 1.2 : 0;
    p.att.forEach((a, i) => {
      if (a.down > 1e8) return;
      // in a scrum the pack heaves; in a lineout the jumper the ball is thrown to goes up for it
      const up = lo && lo.phase === 'fly' && p.jumpers[lo.zone] === i ? Math.sin(Math.min(1, lo.t / LO_FLY) * Math.PI) * 8 * k : 0;
      const px = this.X(a.x) + (a.job === 1 ? heave : 0), py = this.Y(a.y) - up, has = held && i === p.carrier;
      list.push({ y: a.y + (tk && tk.who === i ? 0.05 : 0), f: () => {
        if (has) {
          // the man with the ball stands on an ochre ring
          const pulse = 0.55 + 0.35 * Math.sin(this.now * 9);
          g.rect(px - 7 * k, py, 14 * k, 1, C.gold, pulse); g.rect(px - 7 * k, py + 3, 14 * k, 1, C.gold, pulse);
          g.rect(px - 9 * k, py + 1, 2, 2, C.gold, pulse); g.rect(px + 7 * k, py + 1, 2, 2, C.gold, pulse);
        }
        let pose: SpritePose = 'run', face = 1;
        if (tk && tk.who === i) {
          // tackled: knocked back, then falling, then down. Front-on he goes over backwards, otherwise on his face.
          pose = tkK < 0.3 ? 'stand' : tkK < 0.7 ? 'fall' : 'lie';
          face = tk.kind === 'front' ? 1 : -1;
        } else if (st === 'score' && i === p.carrier) {
          // over the line: a dive is launched, flies and slides in; a man who ran in goes down to ground it
          pose = p.dived ? (p.scoreT > 0.4 ? 'launch' : p.scoreT > 0.22 ? 'dive' : 'slide') : (p.scoreT > 0.3 ? 'run' : p.scoreT > 0.16 ? 'dive' : 'slide');
        } else if (p.diveT > 0 && has) pose = p.diveT > 0.17 ? 'launch' : 'dive';
        else if (a.down > 0 || a.job === 2) pose = a.down < 0.7 && a.down > 0 ? 'kneel' : 'lie';
        else if (a.job === 1 && st !== 'live') pose = Math.hypot(a.x - a.bx, a.y - a.by) > 0.6 ? 'run' : p.setKind === 'lineout' ? (i === p.thrower && lo?.phase === 'fly' ? 'pass' : 'stand') : 'wrap';
        else if (a.pose === 'pass' || a.pose === 'fumble') pose = 'pass';
        else if (a.pose === 'fend') pose = 'fend';
        else if (!moving || (has && st === 'ready')) pose = 'stand';
        else if (st === 'ready' || st === 'ruck' || st === 'tackle' || st === 'set' || st === 'maul') pose = this.still(a) ? 'stand' : 'run';
        // rolling the ball into the scrum
        const sa = p.scrumAnim;
        if (sa && sa.feed === 'us' && i === p.carrier && sa.t > AttackPlay.SCRUM_ROLL[0] - 0.15 && sa.t < AttackPlay.SCRUM_ROLL[1]) pose = 'pass';
        if (st === 'counter') face = a.face ?? -1; // turned round, chasing back
        if (has && p.stepT > 0) for (let n = 1; n <= 2; n++) g.rect(px - 4 * k, py - 11 * k - p.stepDir * n * 4, 8 * k, 9 * k, us.c1, 0.3 / n);
        drawPlayer(g, px, py, us, a.skin, pose, a.anim, face, k);
        if (has || (tk && tk.who === i && tkK < 0.7) || (st === 'score' && i === p.carrier)) {
          // the ball goes with the body: held out ahead in a dive, pressed to the grass at the end of it
          const at = pose === 'launch' ? [7, 13] : pose === 'dive' ? [11, 8] : pose === 'slide' ? [12, 1] : [tk ? 1 : 4, tkK > 0.3 ? 4 : 7];
          drawMatchBall(g, px + at[0] * face * k, py - at[1] * k, k);
        }
        // once he is down the ball is placed back on his own side, ready for the halfback
        if (tk && tk.who === i && tkK >= 0.7) drawMatchBall(g, px - 10 * k, py - 1, k);
        if (a.star && pose !== 'lie') { const sx2 = px - 7 * k, sy2 = py - 17 * k; g.rect(sx2, sy2 + 1, 3, 1, C.gold); g.rect(sx2 + 1, sy2, 1, 3, C.gold); }
        if (has && st !== 'score') { const ay = py - 22 * k; g.rect(px - 2, ay, 5, 1, C.gold); g.rect(px - 1, ay + 1, 3, 1, C.gold); g.rect(px, ay + 2, 1, 1, C.gold); }
      } });
    });
    p.def.forEach((d, i) => {
      if (d.stun > 1e8) return;
      // their marker in the lineout is flagged, and goes up if he steals it
      const zone = lo && d.bound ? p.jumpers.findIndex(j => Math.abs(p.att[j].by - d.by) < 0.1) : -1, marker = !!lo && zone >= 0 && zone === lo.marked;
      const up = marker && lo!.phase === 'fly' && !lo!.won && zone === lo!.zone ? Math.sin(Math.min(1, lo!.t / LO_FLY) * Math.PI) * 8 * k : 0;
      const px = this.X(d.x) + (d.bound ? heave : 0), py = this.Y(d.y) - up;
      let pose: SpritePose = 'run', face = -1;
      if (tk && tk.by === i) { pose = tkK < 0.7 ? 'wrap' : 'lie'; face = tk.kind === 'behind' ? 1 : -1; }
      else if (d.st === 'dive') { pose = d.t > 5 ? 'slide' : d.t > 0.25 ? 'launch' : 'dive'; face = d.dx >= 0 ? 1 : -1; }
      else if (d.st === 'miss') pose = d.t < 0.6 ? 'kneel' : 'lie';
      else if (d.bound) pose = Math.hypot(d.x - d.bx, d.y - d.by) > 0.6 ? 'run' : p.setKind === 'lineout' ? 'stand' : 'wrap';
      else if (p.scrumAnim && p.scrumAnim.feed === 'them' && p.scrumAnim.feeder === i && p.scrumAnim.t > AttackPlay.SCRUM_ROLL[0] - 0.15 && p.scrumAnim.t < AttackPlay.SCRUM_ROLL[1]) pose = 'pass';
      else if (!moving || d.stun > 0) pose = 'stand';
      else if (st !== 'live') pose = this.still(d) ? 'stand' : 'run';
      if (pose === 'run' && d.st === 'cover') face = 1;
      list.push({ y: d.y, f: () => {
        if (marker) { g.rect(px - 6 * k, py + 2, 12 * k, 2, C.red); g.rect(px - 1, py - 21 * k, 3, 3, C.red); }
        drawPlayer(g, px, py, th, d.skin, pose, d.anim, face, k);
        if (b.mode === 'taken' && Math.hypot(d.x - b.x, d.y - b.y) < 0.2) drawMatchBall(g, px - 4 * k, py - 7 * k, k);
      } });
    });
    list.sort((a, q) => a.y - q.y).forEach(s => s.f());

    // the ball when nobody has it in hand
    // (at a scrum the ball is in the halfback's hands, then rolled in, then hidden in the feet until it comes out)
    if (b.mode === 'ground' && st !== 'tackle' && p.setKind !== 'lineout' && !p.hideBall) drawMatchBall(g, this.X(b.x), this.Y(b.y) - 1, k);
    else if (b.mode === 'pass' || b.mode === 'kick' || b.mode === 'bounce' || b.mode === 'loose' || b.mode === 'spill') {
      if (b.mode === 'kick') {
        // where it is coming down, so the chase can be read
        const lx = this.X(b.tx), ly = this.Y(b.ty), pulse = 0.5 + 0.4 * Math.sin(this.now * 10);
        g.frame(lx - 7, ly - 4, 15, 9, C.ink); g.rect(lx - 2, ly - 1, 5, 3, C.gold, pulse);
      }
      const bx = this.X(b.x), by = this.Y(b.y), onGround = b.mode === 'loose';
      g.rect(bx - 3 * k, by, 6 * k, 2, '#000', 0.3);
      drawMatchBall(g, bx, by - (onGround ? 1 : 6 * k) - Math.round(b.z * ZP), k);
    }
    const bt = this.touch('ball');
    if (this.m.mode === 'play' && bt && held && (st === 'ready' || st === 'live')) this.drawAim(g, p, bt);
    if (p.flashT > 0) g.label(tc(p.flash), this.X(b.x), this.Y(b.y) - 38 * k, 9, C.gold, { align: 1, bold: true });
    if (HINTS && st === 'live' && b.mode === 'kick' && b.fx > b.tx) g.label(p.recvKind === 'dropout' ? 'Their drop-out: get under it' : 'Their kick-off: get under it', W / 2, TOP + 4, 8, C.ink, { align: 1, bold: true, a: 0.9 });
    if (HINTS && st === 'counter') g.label('They are running it back: your men will tackle', W / 2, TOP + 4, 8, C.ink, { align: 1, bold: true, a: 0.9 });
    if (HINTS && p.canDive() && st === 'live') g.label('Swipe forward to dive', this.X(c.x), this.Y(c.y) + 6, 7, C.ink, { align: 1, a: 0.9 });
  }

  // Players waiting at a breakdown stand still once they have got where they are going.
  private stillAt = new WeakMap<object, { x: number; y: number; t: number }>();
  private still(o: { x: number; y: number }) {
    const s = this.stillAt.get(o);
    if (!s || Math.hypot(s.x - o.x, s.y - o.y) > 0.02) { this.stillAt.set(o, { x: o.x, y: o.y, t: this.now }); return false; }
    return this.now - s.t > 0.12;
  }

  // Dots along the exact path the ball will take, at the height it will fly.
  private dots(g: Gfx, x0: number, y0: number, x1: number, y1: number, arc: number, n: number, col: string, shadow: boolean) {
    for (let i = 1; i <= n; i++) {
      const f = i / n, x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
      if (shadow) g.rect(x - 1, y, 2, 1, '#000', 0.25);
      g.rect(x - 1, y - 6 * this.k - Math.sin(f * Math.PI) * arc * ZP, 2, 2, col);
    }
  }

  // White and low for a pass, arcing to a landing marker for a kick.
  private drawAim(g: Gfx, p: AttackPlay, t: Touch) {
    const c = p.att[p.carrier], a0 = this.aimOf(t);
    g.frame(t.x0 - 4, t.y0 - 4, 9, 9, C.ink); g.rect(t.x - 2, t.y - 2, 5, 5, C.gold, 0.8);
    const a: Aim | null = a0 ? p.aim(a0.ax, a0.ay, a0.power) : null;
    if (!a) return;
    const kick = a.kind === 'kick';
    const col = !kick ? C.ink : a.drop ? C.gold : a.kk === 'low' ? '#9cc4e0' : a.kk === 'high' || a.kk === 'box' ? C.red : '#f0a36c';
    const ex = this.X(a.x), ey = this.Y(a.y);
    this.dots(g, this.X(c.x), this.Y(c.y), ex, ey, a.arc, kick ? 14 : Math.max(4, Math.round(a.dist / 1.5)), col, kick);
    if (kick) {
      g.frame(ex - 6, ey - 3, 13, 7, col); g.rect(ex - 1, ey - 1, 3, 3, col);
      this.kickStrip(g, p, a);
    } else this.passTarget(g, p, a, ex, ey);
  }

  // Keep the point of aim separate from the runner. A hollow square is a
  // throw into space. Only a runner who can make the catch gets a ring.
  private passTarget(g: Gfx, p: AttackPlay, a: Aim, ex: number, ey: number) {
    const runner = p.passReceiver(a);
    const out = a.y < 0 || a.y > FW || a.x < -IG;
    const colour = out ? C.red : runner ? C.gold : C.ink;
    const markY = ey - Math.round(6 * this.k);
    g.rect(ex - 3, markY - 3, 7, 7, C.dark);
    g.frame(ex - 2, markY - 2, 5, 5, colour);
    if (runner) {
      g.rect(ex - 1, markY - 1, 3, 3, colour);
      const x = this.X(runner.x), y = this.Y(runner.y);
      const w = Math.round(8 * this.k);
      for (const side of [-1, 1]) {
        g.rect(x + side * w - 2, y - 2, 5, 5, C.dark);
        g.rect(x + side * w - 1, y - 1, 3, 3, colour);
        g.rect(x - w + 1, y + side * 2 - 1, 2 * w - 1, 3, C.dark);
        g.rect(x - w + 1, y + side * 2, 2 * w - 1, 1, colour);
      }
    }
    const left = this.left, right = left + this.vw;
    const visible = (x: number, y: number) => x >= left + 4 && x <= right - 4 && y >= TOP + 4 && y <= H - 4;
    // If the landing point is visible but the man is off camera, point to him.
    let x = ex, y = markY;
    if (visible(x, y) && runner) { x = this.X(runner.x); y = this.Y(runner.y); }
    if (visible(x, y)) return;
    const label = out ? (a.x < -IG ? 'DEAD' : 'TOUCH') : runner?.pos ?? 'SPACE';
    const w = Math.ceil(g.tw(label, 7, { bold: true }) / 2) + 4;
    const cx = clamp(x, left + w + 6, right - w - 6), cy = clamp(y, TOP + 11, H - 11);
    g.card(cx - w, cy - 6, w * 2, 12, C.dark);
    g.label(label, cx, cy - 4, 7, colour, { bold: true, align: 1 });
    for (let i = 0; i < 4; i++) {
      if (y < TOP + 4 || y > H - 4) g.rect(cx - 3 + i, cy + Math.sign(y - cy) * (6 + i), 7 - i * 2, 1, colour);
      else g.rect(cx + Math.sign(x - cx) * (w + i), cy - 3 + i, 1, 7 - i * 2, colour);
    }
  }

  // The lineout is played by the real players: three jumpers, the thrower on the line, the halfback
  // standing off. This draws what goes over them: the aim, the ball in flight and the hint.
  // CHIP KICK | BOMB | LONG KICK, centred under the scoreboard and well inside the screen on any phone.
  // The pull decides which: short, medium, long. From a ruck it is a box kick; at the posts, a drop goal.
  private kickStrip(g: Gfx, p: AttackPlay, a: Aim) {
    const opts: [string, boolean][] = a.drop ? [['DROP GOAL', true]] : a.kk === 'box' ? [['BOX KICK', true]]
      : p.penKick && p.koOnly ? [['KICK FOR TOUCH', true]]
      : p.koOnly ? [['BOMB', a.kk === 'high'], ['LONG KICK', a.kk === 'long']]
      : [['CHIP KICK', a.kk === 'low'], ['BOMB', a.kk === 'high'], ['LONG KICK', a.kk === 'long']];
    const w = opts.length === 1 ? 76 : 58, gap = 3, total = opts.length * w + (opts.length - 1) * gap, x0 = W / 2 - total / 2, y = TOP + 4;
    opts.forEach(([name, on], i) => {
      const x = x0 + i * (w + gap);
      g.card(x, y, w, 14, on ? C.gold : C.dark, on ? 1 : 0.75);
      g.label(name, x + w / 2, y + 3, 7.5, on ? C.dark : C.dim, { align: 1, bold: true });
    });
  }

  private drawLineout(g: Gfx, p: AttackPlay) {
    const m = this.m, lo = m.lo!, k = this.k, geo = this.loGeom();
    const th = p.att[p.thrower] ?? { x: geo.x, y: geo.edge };
    const tx = this.X(th.x), ty = this.Y(th.y);
    const at = (d: number) => geo.edge + geo.into * d;
    const end = (dist: number, ang: number) => ({ x: this.X(geo.x + Math.sin(ang) * dist), y: this.Y(at(Math.cos(ang) * dist)) });
    if (lo.phase === 'fly') {
      const e = end(lo.dist, lo.ang), nine = p.att[p.carrier];
      if (lo.t <= LO_FLY) {
        const fl = lo.t / LO_FLY;
        drawMatchBall(g, tx + (e.x - tx) * fl, ty + (e.y - ty) * fl - 12 * k - Math.sin(fl * Math.PI) * 14, k);
      } else if (lo.won) {
        // tapped down off the top to the halfback
        const fl = Math.min(1, (lo.t - LO_FLY) / LO_TAP), nx = this.X(nine.x) + 4 * k, ny = this.Y(nine.y) - 7 * k;
        drawMatchBall(g, e.x + (nx - e.x) * fl, e.y - 20 * k + (ny - (e.y - 20 * k)) * fl, k);
      } else drawMatchBall(g, e.x + 1.8 * this.sx, e.y - 20 * k, k);
      return;
    }
    drawMatchBall(g, tx + 5 * k, ty - 12 * k, k);
    // Keep the instruction over the stands, on the side with room next to the thrower.
    const upper = geo.into > 0, x = tx < W / 2 ? this.left + this.vw - 143 : this.left + 4;
    const y = upper ? TOP + 3 : H - 20;
    let t = this.touch('ball');
    for (const finger of this.touches.values()) if (this.loAim(finger)) { t = finger; break; }
    const a = t ? this.loAim(t) : null;
    g.card(x, y, 139, 18, C.dark, 0.95);
    if (t) { g.frame(t.x0 - 4, t.y0 - 4, 9, 9, C.ink); g.rect(t.x - 2, t.y - 2, 5, 5, C.gold, 0.8); }
    if (a) {
      // white when it is straight, orange when it is drifting, red when it is a real risk
      const risk = m.throwRisk(a.dist, a.ang), col = risk < 0.2 ? C.ink : risk < 0.4 ? C.gold : C.red, e = end(a.dist, a.ang);
      let zone = 0;
      LO_ZONES.forEach((z, i) => { if (Math.abs(a.dist - z) < Math.abs(a.dist - LO_ZONES[zone])) zone = i; });
      this.dots(g, tx, ty - 6 * k, e.x, e.y - 6 * k, 3.5, 9, col, false);
      g.frame(e.x - 5, e.y - 18 * k, 11, 7, col);
      const target = a.dist > LO_OVER ? 'Over the top' : LO_NAMES[zone] + (lo.marked === zone ? ' (marked)' : '');
      const action = a.dist <= LO_OVER && Math.abs(a.ang) > LO_STRAIGHT ? 'Straighten your pull' : 'Release to throw';
      g.label(target, x + 69, y + 1, 7.5, col, { align: 1, bold: true });
      g.label(action, x + 69, y + 9, 7, C.ink, { align: 1 });
      return;
    }
    // Show the direction of the finger, which is opposite the ball's flight.
    const tip = y + (upper ? 3 : 14);
    g.rect(x + 10, y + 4, 2, 10, C.gold);
    for (let i = 0; i < 5; i++) g.rect(x + 10 - i, tip + geo.into * i, 2 + 2 * i, 1, C.gold);
    g.label(upper ? 'Lineout   Pull UP' : 'Lineout   Pull DOWN', x + 21, y + 1, 7.5, C.gold, { bold: true });
    g.label('Start anywhere, then release', x + 21, y + 9, 7, C.ink);
  }

  private hud(g: Gfx) {
    const m = this.m, us = m.us, th = this.them, L = this.left, R = this.left + this.vw;
    g.rect(L, 0, this.vw, TOP, C.dark);
    // the pause button: two bars, at the very left of the scoreboard
    if (this.canPause()) { g.rect(L + 5, 3, 2, 8, C.ink, 0.9); g.rect(L + 9, 3, 2, 8, C.ink, 0.9); g.rect(L + 15, 2, 1, 10, C.ink, 0.25); }
    const homeX = L + (this.stage ? 37 : 27), awayX = R - (this.stage ? 23 : 12);
    if (this.stage) {
      drawFlag(g, us.id, L + 18, 3, 12, 8);
      drawFlag(g, th.id, R - 15, 3, 12, 8);
    }
    for (const [x, team] of [[homeX - 6, us], [awayX + 2, th]] as const) {
      g.rect(x, 3, 4, 8, team.c1); g.rect(x, 6, 4, 2, team.c2);
    }
    const label = (name: string, x: number, points: number, dir: 1 | -1) => {
      const text = String(points), align = dir === 1 ? 0 : 2;
      const room = Math.abs(W / 2 - x) - (this.stage ? 52 : 23) - g.tw(text, 11, { display: true }) - 6;
      const size = Math.min(7, 7 * room / Math.max(1, g.tw(name, 7, { bold: true })));
      g.label(name, x, 3, size, C.ink, { align, bold: true });
      g.label(text, x + dir * (g.tw(name, size, { bold: true }) + 5), 0.5, 11, C.gold, { display: true, align });
    };
    label(us.name, homeX, m.score[0], 1); label(th.name, awayX, m.score[1], -1);
    if (this.stage) {
      g.rect(110, 0, 100, TOP, NIGHT);
      drawCup(g, 155, 1, 12);
      g.label(this.stage, 184, 3, 6.8, MINT, { align: 1, bold: true });
      g.rect(110, TOP - 1, 100, 1, MINT, 0.7);
    }
    const halfTime = m.mode === 'banner' && m.banner.title === 'HALF TIME';
    const seconds = Math.min(m.clock, m.half * 40 * 60), mins = Math.floor(seconds / 60), secs = Math.floor(seconds % 60);
    g.label(halfTime ? 'HT  40:00' : `${m.done ? 'FT' : m.half === 1 ? '1st' : '2nd'}  ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`, this.stage ? 130 : W / 2, 3, 7.5, C.ink, { align: 1, bold: true });
  }

  // Keep the idle prompt out of open play and hide it as soon as aiming begins.
  private restartHint(g: Gfx, text: string) {
    if (HINTS || this.readyTime < 1.4 || this.bookOpen || this.paused) return;
    const finger = this.touch('ball');
    if (finger && this.now - finger.t0 < 1.4) return;
    const w = Math.ceil(g.tw(text, 7.5, { bold: true })) + 14;
    g.card((W - w) / 2, H - 18, w, 15, C.dark, 0.92);
    g.label(text, W / 2, H - 15, 7.5, C.ink, { align: 1, bold: true });
  }

  private drawControls(g: Gfx, p: AttackPlay) {
    // (the ball carrier's name and the phase count used to sit in the top bar; the team names are there now)
    if (p.state === 'counter') return;
    if (p.state === 'maul') {
      if (!HINTS) return;
      const risk = p.maulRisk();
      g.rect(this.left, H - 19, this.vw, 19, C.dark, 0.62);
      g.label('Maul: the pack is driving. Touch to play the ball away', W / 2, H - 17, 7, C.ink, { align: 1 });
      g.label(risk <= 0 ? 'Safe for now' : risk < 0.15 ? 'They are getting hold of it' : 'Use it or lose it!', W / 2, H - 9, 6.5, risk <= 0 ? C.dim : risk < 0.15 ? C.gold : C.red, { align: 1, bold: risk > 0 });
      return;
    }
    if (p.koOnly && p.penKick) {
      // a penalty for touch: the wind, where it would land in still air, and the whole pitch in miniature
      const t = this.touch('ball'), a0 = t ? this.aimOf(t) : null, a = a0 ? p.aim(a0.ax, a0.ay, a0.power) : null, c = p.att[p.carrier];
      this.drawWind(g, this.left + 6, TOP + 16);
      if (a) { const ex = this.X(a.x), ey = this.Y(a.y); g.frame(ex - 7, ey - 4, 15, 9, C.gold); g.frame(ex - 4, ey - 2, 9, 5, C.ink); }
      this.miniMap(g, c, a);
      this.restartHint(g, 'Kick to touch   On the right half, aim beyond a touchline.');
      if (!HINTS) return;
      g.rect(this.left, H - 19, this.vw, 19, C.dark, 0.62);
      g.label('Kick for touch: pull back to aim, let go to kick', W / 2, H - 17, 7, C.ink, { align: 1 });
      g.label('It is live until it crosses a touchline. They can catch it; so can you', W / 2, H - 9, 6.5, C.dim, { align: 1 });
      return;
    }
    if (p.koOnly) {
      this.restartHint(g, 'Kick-off   Pull left on the right half. Kick at least 10 m.');
      if (!HINTS) return;
      g.rect(this.left, H - 19, this.vw, 19, C.dark, 0.62);
      g.label('Kick-off: pull back to aim, let go to kick. It cannot be passed', W / 2, H - 17, 7, C.ink, { align: 1 });
      g.label('It must reach the dashed ten-metre line. A short high one can be chased down', W / 2, H - 9, 6.5, C.dim, { align: 1 });
      return;
    }
    if (p.state !== 'ready') return;
    this.restartHint(g, 'Ball ready   Press on the left to run. Drag on the right to pass.');
    if (this.canCall(p)) {
      const r = this.playsRect();
      g.card(r[0], r[1], r[2], r[3], this.bookOpen ? C.gold : C.dark, 0.85);
      g.label(p.playName ? tc(p.playName) : 'Set plays', r[0] + r[2] / 2, r[1] + 3, 7, this.bookOpen ? C.dark : C.ink, { align: 1, bold: true });
      if (this.bookOpen) this.book.forEach((f, i) => {
        const s = this.slotRect(i), on = p.playName === f.name;
        g.card(s[0], s[1], s[2], s[3], on ? C.gold : C.dark, 0.9);
        g.label(`${i + 1}  ${f.name}`, s[0] + 6, s[1] + 3.5, 7.5, on ? C.dark : C.ink, { bold: true });
      });
    }
    if (!HINTS || this.plays > 6 || this.bookOpen) return;
    g.rect(this.left, H - 23, this.vw, 23, C.dark, 0.62);
    g.rect(W / 2, H - 20, 1, 17, C.ink, 0.35);
    g.label('Left thumb runs', W / 2 - 8, H - 21, 7.5, C.gold, { align: 2, bold: true });
    g.label('Drag up or down to move. Flick to sidestep', W / 2 - 8, H - 11, 6.5, C.ink, { align: 2 });
    g.label('Right thumb passes', W / 2 + 8, H - 21, 7.5, C.gold, { bold: true });
    g.label('Pull back to aim, let go. Aim upfield to kick', W / 2 + 8, H - 11, 6.5, C.ink);
    g.label(`${tc(where(p.startX))}, ${Math.max(0, Math.round(FL - p.startX))} m to go`, W / 2, TOP + 4, 7, C.ink, { align: 1, a: 0.9 });
  }

  // A small bar low on the screen, so the pitch and the players stay in view behind it.
  private drawTiming(g: Gfx) {
    const t = this.m.timing!;
    const pw = 168, px = W / 2 - pw / 2, py = H - 31;
    g.card(px, py, pw, 28, C.dark, 0.74); g.rect(px + 1, py, pw - 2, 1, C.gold);
    if (t.done) g.label(t.result === 'perfect' ? 'Penalty!' : t.result === 'good' ? 'Won' : 'Lost', W / 2, py + 3, 7.5, t.result === 'miss' ? C.red : C.gold, { align: 1, bold: true });
    else g.label('Tap when the marker hits green', W / 2, py + 2, 7.5, C.ink, { align: 1, bold: true });
    const bx = px + 8, bw = pw - 16, by = py + 14;
    g.rect(bx, by, bw, 8, C.panel);
    g.rect(bx + t.lo * bw, by, (t.hi - t.lo) * bw, 8, C.green);
    const mid = (t.lo + t.hi) / 2, half = (t.hi - t.lo) / 2 * t.sweet; // drawn exactly as wide as it really is
    g.rect(bx + (mid - half) * bw, by, Math.max(1, half * 2 * bw), 8, C.gold);
    g.rect(bx + t.pos * bw - 1, by - 2, 3, 12, C.ink);
  }

  private drawMenu(g: Gfx) {
    const m = this.m;
    g.card(70, 34, 180, 118, C.dark, 0.93); g.rect(71, 34, 178, 1, C.gold);
    g.label('Penalty to you', W / 2, 40, 13, C.gold, { align: 1, display: true });
    g.label(`${tc(where(m.spot.x))}, ${Math.round(FL - m.spot.x)} m out`, W / 2, 58, 8, C.ink, { align: 1 });
    m.options.forEach((o, i) => {
      if (button(this.game, g, 88, 74 + i * 25, 144, 21, o || 'Out of range for goal', { off: !o, primary: i === 0 && !!o, size: 9 })) m.choose(i);
    });
  }

  // The defence box: their possession, played out on a small bird's-eye view of the whole pitch. Their
  // attacking line and our defensive line face each other and edge towards our line (on the left) as the
  // phases go by, until they lose the ball or score. The latest events are written underneath.
  private drawSim(g: Gfx) {
    const m = this.m, s = m.sim, pending = m.defence, th = this.them, us = m.us;
    g.card(6, 18, 308, 152, C.dark, 0.95); g.rect(7, 18, 306, 2, th.c1);
    g.label(s?.read ?? 'Defence', W / 2, 22, s?.read ? 10 : 12, C.gold, { align: 1, display: true });
    // where the attack has got to: eases from one event's spot to the next, so the lines creep forward
    const track = s?.track ?? [pending?.start.x ?? 50], f = m.simFrame, n = Math.min(track.length, Math.floor(f) + 1);
    const i1 = n - 1, i0 = Math.max(0, i1 - 1);
    const e = i1 === track.length - 1 ? 1 : f - Math.floor(f), ease = e * e * (3 - 2 * e);
    const ax = track[i0] + (track[i1] - track[i0]) * ease;
    // the pitch: in-goals, try lines, 22s, halfway, touchlines
    const fw = 184, fh = Math.round(fw * FW / (FL + 2 * IG)), fx = W / 2 - fw / 2, fy = 37;
    const px = (x: number) => fx + (x + IG) / (FL + 2 * IG) * fw, py = (y: number) => fy + y / FW * fh;
    g.rect(fx - 2, fy - 2, fw + 4, fh + 4, PITCH.edge);
    for (let i = 0; i < 10; i++) g.rect(px(i * 10), fy, px((i + 1) * 10) - px(i * 10) + 1, fh, i % 2 ? PITCH.b : PITCH.a);
    g.rect(px(-IG), fy, px(0) - px(-IG), fh, PITCH.goal); g.rect(px(FL), fy, px(FL + IG) - px(FL), fh, PITCH.goal);
    g.rect(px(-IG), fy, 2, fh, us.c1); g.rect(px(FL + IG) - 2, fy, 2, fh, th.c1);
    for (const [x, a] of [[0, 1], [22, 0.6], [50, 0.8], [78, 0.6], [FL, 1]] as const) g.rect(Math.round(px(x)), fy, 1, fh, C.ink, a);
    g.rect(fx, fy, fw, 1, C.ink, 0.8); g.rect(fx, fy + fh - 1, fw, 1, C.ink, 0.8);
    // the posts, from above
    for (const x of [0, FL]) { g.rect(Math.round(px(x)) - 1, py(MID - POST * 1.6), 3, Math.max(2, py(MID + POST * 1.6) - py(MID - POST * 1.6)), '#FBF8EE'); }
    // the two lines: theirs with the ball, ours a few metres nearer our line. Men are small blocks in kit.
    const scored = /TRY TO/.test(s?.lines[n - 1] ?? '');
    const dx = scored ? Math.min(3.5, ax + 1) : 3.5;
    const men = 10, top = 4, bot = FW - 4, spread = pending?.shape === 'tight' ? 0.55 : 1;
    for (let k = 0; k < men; k++) {
      const y = top + (bot - top) * k / (men - 1), wob = Math.sin(this.now * 7 + k * 1.7) * 0.4;
      const ay = py(MID + (y - MID) * spread + wob), dy = py(y + 1.2 - wob);
      const stag = Math.abs(k - men / 2 + 0.5) * 0.35; // a shallow arrowhead: the middle of each line leads
      g.rect(Math.round(px(ax - dx - 0.6 + stag)) - 1, dy - 2, 3, 4, us.c1); g.rect(Math.round(px(ax - dx - 0.6 + stag)) - 1, dy, 3, 1, us.c2);
      g.rect(Math.round(px(ax + 0.6 + stag)) - 1, ay - 2, 3, 4, th.c1); g.rect(Math.round(px(ax + 0.6 + stag)) - 1, ay, 3, 1, th.c2);
    }
    // the ball, moving along their line as they work it from side to side
    const by = MID + Math.sin(this.now * 1.3) * (pending?.shape === 'tight' ? 9 : FW / 2 - 8);
    g.rect(Math.round(px(ax + 0.2)) - 1, py(by) - 1, 3, 2, '#F4E3B8'); g.frame(Math.round(px(ax + 0.2)) - 2, py(by) - 2, 5, 4, C.dark);
    g.label(`${tc(us.name)} line`, fx, fy + fh + 3, 6.5, C.dim); g.label(`${tc(th.name)} attacking`, fx + fw, fy + fh + 3, 6.5, C.dim, { align: 2 });
    if (pending) {
      const call = (r: Rect, title: string, job: string) => {
        const [x, y, w, h] = r, hot = this.game.ptr.down && inRect(this.game.ptr, r);
        g.card(x, y, w, h, hot ? C.gold : C.panel2);
        g.label(title, x + w / 2, y + 5, 10, hot ? C.dark : C.ink, { align: 1, bold: true });
        g.label(job, x + w / 2, y + 19, 7, hot ? C.dark : C.ink, { align: 1 });
      };
      call(RUSH, 'Rush', 'Press inside');
      call(DRIFT, 'Drift', 'Cover wide');
      g.label(pending.shape === 'tight' ? 'Forwards bunched tight' : 'Backs spread wide', W / 2, 137, 9, C.ink, { align: 1, bold: true });
      g.rect(fx, 151, fw, 2, C.panel);
      g.rect(fx, 151, fw * (1 - m.simT / DEFENCE_WINDOW), 2, C.gold);
      g.label('Tap the pitch to skip', W / 2, 158, 7, C.dim, { align: 1 });
      return;
    }
    if (!s) return;
    // the last two things that happened
    const first = Math.max(0, n - 2);
    for (let i = first; i < n; i++) {
      const hot = /TRY TO|GOAL|3 POINTS|KICK 3$|CONVERTED$/.test(s.lines[i]) && !/MISS/.test(s.lines[i]);
      const good = /^(TURNOVER!|KNOCK ON!|PENALTY TO)|LINEOUT$|FIELD IT$|RESTART$/.test(s.lines[i]);
      const line = s.lines[i].toLowerCase().replace('after 1 phases', 'after 1 phase').split(us.name.toLowerCase()).join(us.name)
        .split(th.name.toLowerCase()).join(th.name).replace(/(^|[.!] )[a-z]/g, w => w.toUpperCase());
      const bold = i === n - 1, size = bold ? 9 : 7.5;
      g.label(line, W / 2, fy + fh + 13 + (i - first) * 11, size * Math.min(1, 294 / g.tw(line, size, { bold })),
        hot ? C.red : good ? C.gold : bold ? C.ink : C.dim, { align: 1, bold });
    }
    g.label('Tap to skip', W / 2, 159, 6.5, C.dim, { align: 1 });
  }

  private drawFullTime(g: Gfx) {
    const m = this.m, won = m.score[0] > m.score[1], drew = m.score[0] === m.score[1];
    g.card(25, 20, 270, 146, C.dark, 0.96); g.rect(26, 20, 268, 2, C.gold);
    if (this.stage) {
      drawCup(g, 47, 24, 27);
      g.label(this.stage, 68, 29, 7.5, MINT, { bold: true });
      drawFlag(g, m.us.id, 240, 28, 16, 11);
      drawFlag(g, this.them.id, 263, 28, 16, 11);
    }
    g.label('Full time', W / 2, 27, 9, C.dim, { align: 1, bold: true });
    g.label(won ? 'You win!' : drew ? 'Draw' : 'Defeat', W / 2, 38, 16, won ? C.gold : drew ? C.ink : C.red, { align: 1, display: true });
    scoreLine(g, m.us.name, m.score[0], m.score[1], this.them.name, 60);
    if (m.note) g.label(`${m.note} (simulated)`, W / 2, 86, 8, C.gold, { align: 1 });
    else if (this.stage && this.game.career) g.label(cupNext(this.game.career), W / 2, 86, 8, SUN, { align: 1, bold: true });
    g.label(`Tries ${m.tries[0]} - ${m.tries[1]}`, W / 2, 98, 9, C.ink, { align: 1, bold: true });
    const { metres, breaks, passes } = m.stats;
    const stats = `${Math.round(metres)} m gained   ${breaks} ${breaks === 1 ? 'tackler' : 'tacklers'} beaten   ${passes} ${passes === 1 ? 'pass' : 'passes'}`;
    g.label(stats, W / 2, 112, 7.5, C.dim, { align: 1 });
    if (this.resultSaved === false && this.saveResult) {
      g.label('Result not saved on this device', W / 2, 122, 7.5, C.gold, { align: 1, bold: true });
      if (button(this.game, g, 42, 134, 114, 24, 'Retry save', { primary: true, size: 10 })) this.resultSaved = this.saveResult(m.result());
      if (button(this.game, g, 164, 134, 114, 24, 'Continue unsaved', { size: 9 })) this.onDone(m.result());
    } else if (button(this.game, g, 100, 134, 120, 24, 'Continue', { primary: true, size: 10 })) this.onDone(m.result());
  }

  // ---- kicks at goal, on the pitch: the same pull-back, into the wind, with their man coming ----
  private goalKickEv(e: PEv) {
    const m = this.m, k = m.pk!;
    if (k.phase !== 'wait' && k.phase !== 'aim') return;
    if (e.t === 'down') {
      this.touches.clear();
      this.touches.set(e.id, { id: e.id, side: 'ball', x0: e.x, y0: e.y, x: e.x, y: e.y, hist: [], armed: true, last: 0, t0: this.now });
      m.startAim();
      return;
    }
    const t = this.touches.get(e.id);
    if (!t) return;
    t.x = e.x; t.y = e.y;
    if (e.t !== 'up') return;
    this.touches.delete(e.id);
    const a = this.aimOf(t);
    if (a) m.kickGoal(a.ax, a.ay, a.power);
  }

  // An arrow for the wind and bars for how hard it is blowing.
  private drawWind(g: Gfx, x: number, y: number) {
    const w = this.m.wind, force = Math.hypot(w.x, w.y), bars = force < 1.6 ? 1 : force < 3 ? 2 : 3;
    g.card(x, y, 62, 26, C.dark, 0.78);
    g.label('Wind', x + 5, y + 3, 6.5, C.dim);
    g.label(bars === 1 ? 'Light' : bars === 2 ? 'Fresh' : 'Strong', x + 5, y + 13, 7.5, bars === 3 ? C.red : C.ink, { bold: true });
    // the arrow points the way the ball will be pushed, in screen terms
    const cx = x + 46, cy = y + 13, ux = (w.x * this.sx) || 0.001, uy = w.y * this.sy, l = Math.hypot(ux, uy), dx = ux / l, dy = uy / l;
    for (let i = -6; i <= 6; i++) g.rect(cx + dx * i - 1, cy + dy * i - 1, 2, 2, C.gold);
    for (let i = 1; i <= 4; i++) { g.rect(cx + dx * (6 - i) - dy * i - 1, cy + dy * (6 - i) + dx * i - 1, 2, 2, C.gold); g.rect(cx + dx * (6 - i) + dy * i - 1, cy + dy * (6 - i) - dx * i - 1, 2, 2, C.gold); }
    for (let i = 0; i < 3; i++) g.rect(x + 5 + i * 5, y + 22, 4, 2, i < bars ? C.gold : C.panel2);
  }

  private drawGoalKick(g: Gfx) {
    const m = this.m, k = m.pk!, sc = this.k, conv = k.kind === 'conv';
    const fx = this.X(k.from.x), fy = this.Y(k.from.y);
    // posts from directly above, on the grass (drawn first: nothing stands in front of them)
    this.flatPosts(g, FL, k.phase === 'wait' || k.phase === 'aim'); this.flatPosts(g, 0, false);
    const list: { y: number; f: () => void }[] = [
      { y: k.from.y, f: () => drawPlayer(g, fx - 5 * sc, fy, m.us, 1, k.phase === 'fly' || k.phase === 'over' ? 'pass' : 'stand', 0, 1, sc) },
    ];
    // their charger: on the goal line until the thumb goes down, then coming hard
    if (conv) list.push({ y: k.cy, f: () => {
      const px = this.X(k.cx), py = this.Y(k.cy);
      if (k.phase === 'aim') { g.rect(px - 7 * sc, py + 3, 14 * sc, 1, C.red); g.rect(px - 1, py - 22 * sc, 3, 3, C.red); }
      drawPlayer(g, px, py, this.them, 2, k.phase === 'aim' ? 'run' : k.result === 'charged' ? 'dive' : 'stand', k.canAnim, -1, sc);
    } });
    list.sort((a, b) => a.y - b.y).forEach(o => o.f());

    if (k.phase === 'fly' || (k.phase === 'over' && k.result !== 'charged')) {
      const p = m.flightAt(k, k.phase === 'fly' ? Math.min(1, k.t / k.dur) : 1), bx = this.X(p.x), by = this.Y(p.y);
      g.rect(bx - 3 * sc, by, 6 * sc, 2, '#000', 0.3);
      drawMatchBall(g, bx, by - 6 * sc - Math.round(p.z * ZP), sc);
    } else drawMatchBall(g, fx + 3 * sc, fy - 1, sc);

    this.drawWind(g, this.left + 6, TOP + 16);
    if (k.phase !== 'wait' && k.phase !== 'aim') return;
    this.restartHint(g, conv ? 'Conversion   Pull left to aim. The charge starts on contact.' : 'Penalty goal   Pull left to aim between the posts. Release to kick.');
    const t = this.touch('ball'), a0 = t ? this.aimOf(t) : null, a = a0 ? m.aimGoal(a0.ax, a0.ay, a0.power) : null;
    if (t) { g.frame(t.x0 - 4, t.y0 - 4, 9, 9, C.ink); g.rect(t.x - 2, t.y - 2, 5, 5, C.gold, 0.8); }
    if (a) {
      // the line is where the ball goes in still air; the wind will move it, so aim off
      // drawn flat along the grass, like the posts, so where it crosses the goal line is plain to see
      const reach = a.x >= FL, ex = this.X(a.x), ey = this.Y(a.y);
      const f0 = (FL - k.from.x) / Math.max(0.1, a.x - k.from.x), yAt = reach ? k.from.y + (a.y - k.from.y) * f0 : 0;
      // gold only if it would go between the posts and over the bar in still air
      const onTarget = reach && Math.abs(yAt - MID) < POST && Math.sin(Math.min(1, f0) * Math.PI) * a.arc >= 3;
      const col = !reach ? C.ink : onTarget ? C.gold : C.red;
      for (let i = 1; i <= 22; i++) { const f = i / 22; g.rect(fx + (ex - fx) * f - 1, fy + (ey - fy) * f - 1, 2, 2, col); }
      g.frame(ex - 5, ey - 3, 11, 7, col);
      if (reach) { const cx = this.X(FL), cy = this.Y(yAt); g.frame(cx - 4, cy - 4, 9, 9, col); g.rect(cx - 1, cy - 1, 3, 3, col); }
      if (!reach && HINTS) g.label('Not far enough: pull back further', W / 2, H - 33, 8, C.red, { align: 1, bold: true });
    }
    if (!HINTS) return;
    g.rect(this.left, H - 19, this.vw, 19, C.dark, 0.62);
    g.label(conv ? 'Pull back to aim, let go to kick. Their man charges as soon as you touch' : 'Pull back to aim, let go to kick', W / 2, H - 17, 7, C.ink, { align: 1 });
    g.label('The dotted line is still air. Allow for the wind', W / 2, H - 9, 6.5, C.dim, { align: 1 });
  }
}
