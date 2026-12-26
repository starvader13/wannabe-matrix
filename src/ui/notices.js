import { look, locked, device } from '../input.js';
import { onPad } from '../prompts.js';
import { G } from '../state.js';
import { BONE, DARK, FACE, SERIF, BLUE, ICE, limit, font, text, rect, label, tally, wrap, shadow, measure, safe } from './paint.js';
import { drawAction } from './action.js';
import { WON } from '../script/climax.js';
import { Nm, Up } from '../names.js';
import { canSit, whyNot, whyNotBack } from '../switching.js';
import { hudMore, focusWay } from '../settings.js';
import { FOCUS_HOW } from '../script/spine.js';
import { newMoves, shownFor } from './newmoves.js';

// Keep commands together when wrapping. The compact layout shares
// the bottom of the picture with dialogue, so report the space used.
export function controls(c, w, h, d) {
  const p = G.player, tick = G.control === 'tick';
  if (p.auto || p.ko > 0 || G.fade || d.touch) return 0;     // on a phone the buttons are their own labels
  const where = d.real ? tick ? `THE HALL   /   You are ${Nm.max}, on his feet` : G.stage < 2 ? '' : 'THE HALL   /   The real world'
    : G.stage < 2 ? `${Up.city}   /   A lovely afternoon` : `${Up.city}   /   Inside the game`;
  let keys;
  if (tick) keys = ['{MOVE}  Move','{USE}  Interact',...(canSit() ? ['{WATCH}  Sit down'] : []),'{WREN}  Back to Iris' + (whyNotBack()?.short ? '  · ' + whyNotBack().short : ''),`{LOOM}  ${G.op.auto === false ? 'Resume' : 'Pause'} ${Nm.scripts}`];
  else if (d.real) keys = G.stage <= 2 ? [] : ['{MOVE}  Move','{USE}  Interact',...(G.camp && G.stage >= 4 ? ['{CAMP}  Camp'] : []),'{HELP}  Help'];
  else if (p.roof) keys = ['Hold {RUN}  Leap to the gold ring','Tap {DODGE}  Leap now','Push into the edge  Step off','{STRIKE}  Strike','{HELP}  Help'];
  else if (G.stage < 3) keys = ['{MOVE}  Move','Hold {RUN}  Run','Tap {DODGE}  Dodge',`{TALLY}  Let ${Nm.control} play`,'{HELP}  Help'];
  else if (p.hadGun) keys = ['{SHOOT}  Shoot ('+p.ammo+')','{DODGE}  Dodge','{HELP}  Help'];
  else if (G.stage >= 4) keys = ['{DODGE}  Dodge',...(G.op.unlocked ? [`{tick}  ${Nm.max}` + (whyNot()?.short ? '  · ' + whyNot().short : '')] : []),`{ASK}  Ask ${Nm.max}`,'{OFFER}  His offer','{HELP}  Help'];
  else keys = ['{STRIKE}  Strike','{KICK}  Kick','{DODGE}  Dodge','{HELP}  Help'];
  // The quiet screen (src/ui/instruments.js): the keys stay while the story is still teaching them (through Ruth's
  // lesson), on a roof (where the leap is), and for Max on his feet only the way back and the seat. The rest is in the
  // field notes ({help}), or back with More HUD info.
  const more = hudMore();
  let chips = [];
  if (!more && d.real && !tick) keys = G.camp && G.stage >= 4 ? ['{CAMP}  Camp'] : [];     // the Hall keeps the camp's key: nothing else opens it
  // (Batch H: from step 4 a key just given keeps a small chip here until it has been used: src/ui/newmoves.js.)
  else if (!more && !tick && !p.roof && !(G.stage <= 3 && !d.real)) { chips = d.real ? [] : newMoves(); keys = chips.map(c => c.text); }
  else if (!more && tick) keys = [...(canSit() ? ['{WATCH}  Sit down'] : []), '{WREN}  Back to Iris' + (whyNotBack()?.short ? '  · ' + whyNotBack().short : '')];
  // Count visible time, not street age. Esc starts a fresh interval.
  const remind = G.is3d && !onPad() && !locked() && look.hint > 0;   // a pad needs no mouse
  if (remind) {
    keys.push('Click for mouse look','← →  Turn');
    look.hint -= d.dt;
  }
  const x = d.compact ? 20 : 30, bottom = h-(d.compact ? 18 : 30);
  const max = d.compact ? w-180 : 326;
  const rows = [];
  font(c,13);
  for (const command of keys) {
    const i = rows.length-1, next = rows[i]+'    '+command;
    if (i < 0 || measure(c,next) > max) rows.push(command);
    else rows[i] = next;
  }
  if ((!where || !more) && !rows.length) return 0;
  if (chips.length) shownFor(d.dt || 0, chips);
  const top = bottom - 19*(rows.length-1);
  if (d.real || !(G.tallyLine?.until > G.t || G.tickLine?.until > G.t)) shadow(c,130,bottom-12,425,106);
  if (!d.compact && !d.combat && !remind && more) label(c,where,x,top-24,d.fg,'left',338);
  for (let i=0; i<rows.length; i++) text(c,rows[i],x,top+19*i,13,d.fg);
  return d.compact && rows.length ? h-top+8 : 0;
}

// One voice at a time, on every screen (Batch H: a desktop once showed seven voices in the first eight seconds of step
// 4). An act banner comes first and everything else waits for it; then whoever is speaking (Max before Control: what
// he says is for now); then the feed's latest line; then Iris's own thoughts. Waiting is not losing: a line that is
// held back keeps all of its time and is shown when its turn comes.
export const turn = { banner: false, voice: false, feed: false, on: false, cine: false, hush: false, now: false };
let turnT = 0;
// His offer's line held back: the offer's own clock waits with it (src/tick.js: it stands while it can be read).
const held = (line, dt) => { const f = G.tick?.offer; if (line && f && f.said === line && G.t < line.until) f.until += dt; };
const wait = (line, dt) => { if (line && G.t < line.until) { line.until += dt; if (turn.banner) line.held = true; if (line.t0 != null) line.t0 += dt; } };
export function takeTurns(d) {
  const dt = Math.max(0, Math.min(.1, G.t - turnT)); turnT = G.t;
  turn.on = true;
  const bn = G.banner, p = G.player;
  turn.banner = turn.on && !(p.ko > 0) && ((bn && G.t - bn.t0 < 6) || (G.won && G.t - G.wonT < 9));
  const tl = G.tallyLine, tk = G.tickLine;
  // A call of Max's that only matters now ("Behind you!", a Caller: tickSay urgent) is not kept for later: it is drawn
  // at the foot under the banner (messages), never held and never lost (Batch H review).
  turn.now = !!tk && G.t < tk.until && !p.away && (!!tk.urgent || (tk.t0 != null && tk.until - tk.t0 <= 2));
  if (turn.banner) { wait(tl, dt); if (!turn.now) { wait(tk, dt); held(tk, dt); } wait(G.thought, dt); }
  // A large subtitle (cinema) is one voice at a time on any screen: Lethe's and Argus's small lines, her thoughts and
  // the feed's talk wait for it, keeping all their time, and are shown when it is over.
  turn.cine = cineUp(d);
  if (turn.cine && !turn.banner) { wait(tl, dt); wait(tk, dt); held(tk, dt); }
  turn.voice = turn.on && !turn.banner && !d.real && ((tl && G.t < tl.until) || (tk && G.t < tk.until && !p.away));
  turn.hush = turn.voice && !turn.cine && !!tl && G.t < tl.until && !!tk && G.t < tk.until && !p.away;
  if (turn.hush) wait(tl, dt);
  if (turn.voice || turn.cine) wait(G.thought, dt);
  // The feed's talk waits its turn as well. News that cannot wait (a warning, a loss) only waits for a banner.
  if (turn.banner || turn.voice || turn.cine) for (const f of G.feed) if (G.t - f.t < 6 && (turn.banner || !urgent(f))) f.t += dt;
  turn.feed = turn.on && !turn.banner && !turn.voice && !turn.cine && !!latest();
  if (turn.feed) wait(G.thought, dt);
}
const urgent = f => f.tone === 'bad' || f.tone === 'warn';
// (and her thoughts wait for the feed's talk: takeTurns ends by settling that)
// The newest line of the feed that is still worth showing in the phone's one-line feed, when it is the feed's turn.
// A line Max is saying (src/tick.js tickSay with log) is kept in the feed for later, but not shown twice at once.
export const spoken = f => !!G.tickLine && G.t < G.tickLine.until && f.text === `${Nm.max}: ${G.tickLine.text}`;
export const latest = () => turn.banner ? null : G.feed.find(f => f.tone !== 'think' && G.t - f.t < 6 && !spoken(f) && !((turn.voice || turn.cine) && !urgent(f)));

let subtitleFade;
export function subtitleShade(c, w, h) {
  const tick = G.tickLine && G.t < G.tickLine.until && !G.player.away, tally = G.tallyLine && G.t < G.tallyLine.until;
  if (G.dialog || G.realm === 'real' || !(tally || tick) || (turn.banner && !turn.now) || turn.cine) return;
  c.save();
  // Deep enough for both voices when Argus is talking over Lethe.
  c.translate(-safe.l, h + safe.b); c.scale(w + safe.l + safe.r, (tally && tick ? 212 : 146) + safe.b);
  if (!subtitleFade) {
    subtitleFade = c.createLinearGradient(0, 0, 0, -1);
    subtitleFade.addColorStop(0, '#080b0cef');
    subtitleFade.addColorStop(.55, '#080b0cc9');
    subtitleFade.addColorStop(1, '#080b0c00');
  }
  rect(c, 0, -1, 1, 1, subtitleFade);
  c.restore();
}

// The foot of the screen is a stack of slots, never one line over another: from the bottom, the loudspeaker's (or
// Control's) line, Max's radio above it, a voice above that, Iris's thought (the teaching line) above them all; and
// anything else that wants the foot (Max's first-time cue, src/ui/layers.js) goes above the highest of them. Each
// line drawn here writes its box (HUD units) into slots, for whatever is drawn after, and for the tests.
export const slots = [];
const slot = (who, y0, y1) => { slots.push({ who, y0, y1 }); };
export const slotTop = (fallback) => slots.reduce((m, s) => Math.min(m, s.y0), fallback);
export function messages(c, w, h, d, unit, footer, head = 0) {
  slots.length = 0;
  if (turn.banner && !turn.now) return;        // the banner has the screen (but for a warning of Max's: only his line)
  const bn = turn.banner, th = bn ? null : G.thought, tl = G.tallyLine, cine = cineUp(d);
  const speaking = !bn && tl && G.t < tl.until && !d.real && !cine && !turn.hush;
  // Between the thumbs on a phone: a narrower measure, clear of the stick and the buttons. Argus's calls unfold
  // over the acting side of it, so while they are open the lines are set in what is left (d.clear).
  let max = d.touch ? Math.min(560,w-440) : d.compact ? w-252 : Math.min(600,w-680), left = (w-max)/2;
  if (d.touch && !d.lefty && w < 900) left += 20;      // the speaker's name stands clear of the stick's run scale
  if (d.touch && d.clear) {
    const a = Math.max(left, d.clear[0] + 62), b = Math.min(left + max, d.clear[1]);
    left = a; max = Math.max(150, b - a - 26);
  }
  const lines = speaking ? wrap(c,tl.text,max,16,500,undefined,true) : [];
  const bottom = h-footer-(d.lift || 0)-(d.touch ? 16 : unit > 1.6 ? 17 : 24), top = bottom-(lines.length-1)*20;
  // Argus's line sits where Lethe's does, or stacked above it when both are talking. He is only heard inside the game.
  const tk = G.tickLine, calling = tk && G.t < tk.until && !d.real && !G.player.away && !cine;
  const said = calling ? wrap(c,tk.text,max,16,500,undefined,true) : [];
  const over = speaking && tl.who ? 48 : 34;            // a loudspeaker's line carries its name above it: clear that too
  const tickTop = (speaking ? top-over : bottom)-(said.length-1)*20;
  if (th && G.t < th.until && !turn.voice && !turn.feed && !cine) {
    const max = Math.min(600, w - (d.touch ? 440 : d.compact ? 300 : 430)), rows = wrap(c, th.text, max, 19, 'italic 400', SERIF, true);
    const base = Math.min(h-(d.compact ? 88 : 120),calling ? tickTop-31 : speaking ? top-(tl.who ? 45 : 31) : h-footer-20);
    // On a phone the foot of the picture is thumbs and buttons: her thoughts go up under the objective instead.
    const y = d.touch ? Math.max(head + 40, h * .27) + (rows.length - 1) * 12 : base - (rows.length - 1) * 12;
    c.globalAlpha = d.still ? 1 : limit((th.until - G.t) / 1.2);
    shadow(c, w / 2, y, max, rows.length * 24 + 21);
    if (!d.touch) slot('thought', y - (rows.length - 1) * 12 - 12, y + (rows.length - 1) * 12 + 12);
    for (let i = 0; i < rows.length; i++) {
      text(c, rows[i], w / 2, y + (i - (rows.length - 1) / 2) * 24, 19, d.fg, 'italic 400', 'center', max, SERIF);
    }
    c.globalAlpha = 1;
  }
  const x = d.touch ? left + 26 : d.compact ? 96 : w/2 + 110 - max/2;
  if (calling) {
    c.globalAlpha = d.still ? 1 : limit(Math.min((G.t - tk.t0) / .15, (tk.until - G.t) / .6));
    label(c, Up.max, x - 23, tickTop + 1, BLUE, 'right');
    rect(c, x - 14, tickTop - 9, 2, (said.length-1)*20 + 18, BLUE);
    for (let i = 0; i < said.length; i++) text(c, said[i], x, tickTop + i * 20, 16, ICE, 500, 'left', max);
    slot('max', tickTop - 10, tickTop + (said.length - 1) * 20 + 10);
    c.globalAlpha = 1;
  }
  const vo = G.voice;
  if (!bn && vo && G.t < vo.until && !d.real && !turn.feed && !vo.cine) {
    // Adrian is a thought-coloured line (it is him, and it is not); Charon speaks plainly, from somewhere else.
    const adrian = vo.who === 'Adrian', ink = adrian ? '#f2c46b' : BONE, rows = wrap(c, vo.text, max, 16, adrian ? 'italic 500' : 500, adrian ? SERIF : undefined, true);
    const vy = (calling ? tickTop : speaking ? top : bottom) - (calling ? 34 : speaking ? over : 0) - (rows.length - 1) * 20;
    c.globalAlpha = d.still ? 1 : limit(Math.min((G.t - vo.t0) / .25, (vo.until - G.t) / .6));
    label(c, vo.who.toUpperCase(), x - 23, vy + 1, ink, 'right');
    rect(c, x - 14, vy - 9, 2, (rows.length - 1) * 20 + 18, ink);
    for (let i = 0; i < rows.length; i++) text(c, rows[i], x, vy + i * 20, 16, ink, adrian ? 'italic 500' : 500, 'left', max, adrian ? SERIF : undefined);
    slot('voice', vy - 10, vy + (rows.length - 1) * 20 + 10);
    c.globalAlpha = 1;
  }
  if (!speaking) return;
  c.globalAlpha = d.still ? 1 : limit((tl.until - G.t) / .6);
  // The loudspeakers (src/civic.js) say so, over the line: the longer name would run into the keys beside it.
  if (tl.who) label(c, tl.who, x, top - 21, BONE, 'left', max);
  else label(c, Up.control, x - 23, top + 1, BONE, 'right');
  rect(c, x - 14, top - 9, 2, bottom - top + 18, d.accent);
  for (let i = 0; i < lines.length; i++) text(c, lines[i], x, top + i * 20, 16, BONE, 500, 'left', max);
  slot('control', top - (tl.who ? 29 : 10), bottom + 10);
  c.globalAlpha = 1;
}

// The story's key lines (src/climax.js voice(..., cine)): Adrian through the Warden, the Filing, "It only ticks", Lethe
// arriving late in the gap, four eleven. Set large and centred, low in the picture, clear of the thumbs on a phone and of
// the focus cue; the speaker's name small above. It fades in and out, and with Calm camera or reduced motion it
// simply appears (no rise, no fade). Inside the game only, and never over a dialog (drawHUD stops before this).
const cineUp = d => { const vo = G.voice; return !!vo && vo.cine && G.t < vo.until && !d.real; };
export function cinema(c, w, h, d) {
  if (!cineUp(d)) return;
  const vo = G.voice, adrian = vo.who === 'Adrian', size = d.touch ? (w < 700 ? 21 : 23) : 30;
  const weight = adrian || vo.who === 'Iris' ? 'italic 400' : 400, ink = adrian ? '#f2c46b' : BONE;
  // Between the thumbs on a phone (the stick on one side, the buttons on the other); a reading measure on a desktop.
  const max = d.touch ? Math.max(260, Math.min(520, w - 400)) : Math.min(860, w * 0.66);
  const rows = wrap(c, vo.text, max, size, weight, SERIF, true), lh = size * 1.32;
  const age = G.t - vo.t0, left = vo.until - G.t;
  const a = d.still ? 1 : limit(Math.min(age / 0.45, left / 0.7));
  const rise = d.still ? 0 : (1 - limit(age / 0.45)) * 6;
  const mid = (d.touch ? h * 0.72 : h * 0.74) + rise, top = mid - (rows.length - 1) * lh / 2;
  c.globalAlpha = a;
  shadow(c, w / 2, mid - 8, max * 0.62 + 60, rows.length * lh / 2 + 44);
  slot('cinema', top - lh * 0.5 - 20, top + (rows.length - 1) * lh + lh * 0.5);
  if (vo.who) label(c, vo.who.toUpperCase(), w / 2, top - lh * 0.5 - 12, adrian ? ink : '#e7c98a', 'center', max, d.touch ? 10 : 12);
  if (vo.late && Array.isArray(vo.words) && rows.length === 1) lateWords(c, vo.words, w / 2, top, size, ink, weight, a);
  else for (let i = 0; i < rows.length; i++) text(c, rows[i], w / 2, top + i * lh, size, ink, weight, 'center', max + 40, SERIF);
  c.globalAlpha = 1;
}
// Lethe's broken last line in the gap ("Iris… I… counted…"): each word a little more spaced out and a little fainter
// than the one before, as if the voice were running down. Subtle: a few pixels, a fifth of the light at most.
export const lateStyle = i => ({ spacing: 1.6 * i, alpha: Math.max(0.55, 1 - 0.16 * i) });
function lateWords(c, words, x, y, size, ink, weight, a) {
  font(c, size, weight, SERIF);
  const gap = size * 0.32, ws = words.map((wd, i) => { c.letterSpacing = `${lateStyle(i).spacing}px`; const m = c.measureText(wd).width; return m; });
  let at = x - (ws.reduce((s, v) => s + v, 0) + gap * (words.length - 1)) / 2;
  words.forEach((wd, i) => {
    const st = lateStyle(i);
    c.letterSpacing = `${st.spacing}px`; c.globalAlpha = a * st.alpha;
    text(c, wd, at, y, size, ink, weight, 'left', 4096, SERIF);
    at += ws[i] + gap;
  });
  c.letterSpacing = '0px';
}

export function announce(c, w, h, top, d) {
  const p = G.player, bn = G.banner, x = w / 2;
  if (p.ko > 0) {
    c.globalAlpha = d.still ? .85 : limit((2.4 - p.ko) / 1.2, .62, .93);
    rect(c, -safe.l, -safe.t, w + safe.l + safe.r, h + safe.t + safe.b, DARK); c.globalAlpha = 1;
    tally(c, x - 12, h / 2 - 36, G.strikes, 3, d.fg, 12, 32);
    text(c, `${Nm.control} is tidying up.`, x, h / 2 + 20, 38, d.fg, 400, 'center', w - 60, SERIF);
    return;
  }
  const win = G.won && G.t - G.wonT < 9;
  if (!win && !(bn && G.t - bn.t0 < 6)) return;
  const age = G.t - (win ? G.wonT : bn.t0);
  c.globalAlpha = d.still ? 1 : limit(Math.min(age / .32, ((win ? 9 : 6) - age) / .8));
  const y = Math.max(top + 56, h * (win ? .36 : .235));
  // On a phone the banner keeps to the clear middle: between the vitals column and the button cluster.
  const max = Math.min(w - (d.touch ? 408 : d.compact || d.combat ? 330 : 570), 670);
  const title = win ? WON.title : bn.title || '';
  const kicker = win ? WON.kicker : bn.kicker || 'YOU ARE STRONGER  /  ' + G.rank + ' OF 6';
  const body = win ? WON.text : bn.focusHow ? (bn.text || '').replace(FOCUS_HOW.press, FOCUS_HOW[focusWay(device.kind)]) : bn.text || '';
  const rows = wrap(c, body, max, 15);
  shadow(c, x, y + 6, max, 94 + rows.length * 18);
  label(c, kicker, x, y - 30, d.fg, 'center', max);
  text(c, title, x, y + 1, win ? 38 : 28, d.fg, 500, 'center', max, FACE);
  for (let i = 0; i < rows.length; i++) text(c, rows[i], x, y + 33 + i * 19, 15, d.fg, 500, 'center', max);
  c.globalAlpha = 1;
}

// The Filing (src/climax.js): the HUD sinks into the gold while she is held, and once Charon has spoken, and the
// game has waited, one soft prompt: {focus}. Drawn over the HUD, under the subtitles.
export function filingVeil(c, w, h) {
  const k = G.wash || 0;
  if (k < 0.01) return;
  c.globalAlpha = 0.72 * k;
  rect(c, -safe.l, -safe.t, w + safe.l + safe.r, h + safe.t + safe.b, '#2a1c06');
  c.globalAlpha = 1;
}
// The final exam (lessons-design L26) in the lessons' own language: Ruth's chalk under the prompt, one stroke, empty
// while she waits, filled the moment the gap opens (for as long as the gap's own banner takes to come up).
export function filingCue(c, w, h, d) {
  const f = G.filing;
  const y = h * (d.touch ? 0.42 : 0.6), chalk = !!(G.lessons?.on && G.lessons.mode === 'teach');      // (Teach me only)
  if (f && f.phase === 'gap' && f.t < 2.5) {
    if (!chalk) return;
    c.globalAlpha = d.still ? 1 : limit((2.5 - f.t) / 0.6);
    tally(c, w / 2, y + 52, 1, 1, BONE, 6, 14);
    c.globalAlpha = 1;
    return;
  }
  if (!f || f.phase !== 'held' || !f.cue) return;
  // The first time it is barely there; later it is plain, and (unless the motion is turned down) it breathes.
  c.globalAlpha = f.cue > 1 ? (d.still ? 1 : 0.75 + 0.25 * Math.sin(G.t * 4)) : 0.55;
  drawAction(c, w, y, ['{FOCUS}', 'Between ticks', null, true]);
  if (chalk) tally(c, w / 2, y + 52, 0, 1, BONE, 6, 14);
  c.globalAlpha = 1;
}
