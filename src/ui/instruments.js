import { actionCue, drawAction, ACTION_HEIGHT } from './action.js';
import { G, compute, SKILLS } from '../state.js';
import { operator } from '../weft_host.js';
import { active, SHOWN } from '../deep.js';
import { callNames } from '../tick.js';
import { latest } from './notices.js';
import { BONE, RED, ICE, DARK, BLUE, MUTED, FACE, MONO, limit, pad, clock, text, rect, line, label, tally, marks, wrap, shadow, slab, measure } from './paint.js';
import { campStamp } from './camp.js';
import { Nm, Up } from '../names.js';
import { AREAS, levelOf, levelWord, moodOf, moodWord } from '../civic.js';
import { cardCover } from './civic.js';
import { maxPanel } from './layers.js';
import { maxHall, whyNot } from '../switching.js';

// The part of town Iris is in, its level and its mood (src/civic.js), one small line under Wanted:
// "WEST SIDE  /  CURFEW · stubborn". The words are made again only when one of the three changes.
// Only in the City, in stage 4, while she is herself. The level's mark: a hollow tick for Calm, a half for Watched,
// a full one for Curfew.
const area = () => (G.stage === 4 && G.civic && !dial.real && G.control === 'wren' ? G.civic.here : -1);
const said = { key: -1, text: '' };
const areaText = i => { const k = i * 100 + levelOf(i) * 10 + moodOf(i) + 2; if (k !== said.key) { said.key = k; said.text = `${Up[AREAS[i]]}  /  ${levelWord(i).toUpperCase()} · ${moodWord(i)}`; } return said.text; };
function areaMark(c, x, y, i, fg) {
  const lv = levelOf(i);
  c.globalAlpha = lv ? 1 : .55; rect(c, x, y - 5, 3, 10, fg);
  if (lv) rect(c, x + 5, y - 5, 3, 10, fg);
  if (lv > 1) rect(c, x + 10, y - 5, 3, 10, fg);
  c.globalAlpha = 1;
}

// UI motion uses wall time, including during hit-stop. Integrate the world rate
// explicitly: G.t also advances in menus and does not track every change of G.ts.
const dial = {
  now: 0, phase: .34, spread: 0, combat: false, until: 0,
  heat: 0, real: false, fg: BONE, accent: RED, error: 0, still: false,
  health: 40, loss: new Float64Array(40), previous: null,
};
const slots = ['empty', 'empty', 'empty', 'empty'];
let refresh = 0, opStatus, camp = '', lastCoin, lastFreed, lastSlack, disclose = 0;
const jobs = SKILLS;
function readLoom(t) {
  if (t < refresh) return;
  refresh = t + .2;
  let live;
  try { live = operator?.machine?.status(); } catch { /* loom not ready */ }
  for (let i = 0; i < slots.length; i++) {
    const s = operator?.slots?.[i]?.state, e = live?.[i]?.state;
    const state = s === 'running' || e === 'running' ? 'running' : e === 'cut' ? 'cut' : s || 'empty';
    if (slots[i] !== state) disclose = t + 2;
    slots[i] = state;
  }
  let people = '';
  for (const job of jobs) {
    let n = 0;
    for (const r of G.freed) if (r.role === job && !r.idle) n++;
    if (n) people += (people ? ' · ' : '') + n + ' ' + job + (n > 1 ? 's' : '');
  }
  camp = people || 'nobody out yet';
}
export function advance(now, still) {
  const d = dial, p = G.player, op = G.op;
  const dt = limit(now - d.now, 0, .08);
  d.now = now; d.dt = dt; d.still = still;
  d.real = G.realm === 'real';
  d.fg = d.real ? ICE : BONE; d.accent = d.real ? MUTED : RED;
  d.heat = G.heat.get(p.id) || 0;
  // ts approaches one asymptotically. Close quickly once time starts recovering.
  const rate = d.real ? 1 : p.perfectT > 0 || p.focusOn || G.slow ? .22 : G.ts;
  // How far the dial spreads follows the bullet-time look, not the short dip of a finishing blow.
  const open = d.real ? 0 : limit(G.bt ?? (1 - G.ts) / .78);
  const slow = open > .06;
  if (!still) d.phase = (d.phase + dt * rate / 5) % 1;
  const target = open < .01 ? 0 : open * Math.min(1, (open / .85) ** 2);
  d.spread = still ? target : d.spread + (target - d.spread) * (1 - Math.exp(-dt * (target > d.spread ? 15 : 39)));
  if (d.spread < .005) d.spread = 0;
  d.error = d.real ? -1 : limit((G.act - 1) * .22 + G.glitchLv * .35 + d.heat / 180);
  const level = limit(Math.ceil(40 * p.hp / p.maxHp), 0, 40);
  if (d.previous !== p || still || d.real) d.loss.fill(0);
  else if (level < d.health) {
    for (let i = level; i < d.health; i++) d.loss[i] = now + (d.health - i - 1) * .009;
  }
  d.health = level; d.previous = p;

  let danger = slow || G.stand || p.stun > 0 || p.dodge || p.charging ||
    (p.atk && p.atk.phase !== 'idle') || (G.registrar?.alive && !G.registrar.leaving);
  if (!danger) {
    for (const e of G.ents) {
      if (e === p || !e.alive || e.leaving || e.away || e.dying) continue;
      if ((e.kind === 'usher' || e.kind === 'registrar' || e.act?.type === 'fight' && e.act.other === p)
        && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 320 ** 2) { danger = true; break; }
    }
  }
  if (danger) d.until = now + 1.35;
  d.cue = actionCue(p);
  d.combat = !d.real && d.until > now;
  const status = (op.auto ? 1 : 0) + (op.down > 0 ? 2 : 0) + (op.fetchT > 0 ? 4 : 0) + G.op.slots * 8;
  if (lastCoin !== p.coins || lastFreed !== G.woken || opStatus !== status || op.slack < lastSlack - .5) {
    if (lastCoin !== undefined) disclose = now + 2.6;
    lastCoin = p.coins; lastFreed = G.woken; opStatus = status;
  }
  lastSlack = op.slack;
  if (op.unlocked) readLoom(now);
  d.detail = !d.combat || now < disclose;
  return d;
}

function meter(c, x, y, width, height, count, fraction, color, hp = false) {
  const d = dial, n = limit(Math.ceil(fraction * count), 0, count);
  const pitch = width / (count - 1) * (1 + d.spread * .24);
  const error = d.error * (d.still ? 1 : 1 + .5 * Math.sin(d.now * 2));
  c.beginPath();
  for (let i = 0; i < count; i++) {
    const length = (i + 1) % 5 ? height * .61 : height;
    const offset = i === 12 || i === 31 ? error * 2.4 : 0;
    const xx = x + i * pitch;
    c.moveTo(xx, y + offset); c.lineTo(xx, y + offset - (i < n ? length : 2));
  }
  // A dark edge under every tooth, as the lettering has: thin strokes vanish against a bright wall without it.
  c.lineWidth = (hp ? 2.5 : 1.8) + 2.4; c.strokeStyle = 'rgba(10,12,12,0.55)'; c.stroke();
  c.lineWidth = hp ? 2.5 : 1.8; c.strokeStyle = color; c.stroke();
  if (!hp || n === count) return;
  // The discarded teeth peel off right to left, leaving a witness at the baseline.
  for (let i = n; i < count; i++) {
    const t = (d.now - d.loss[i]) / .34;
    if (!d.loss[i] || t >= 1) continue;
    const xx = x + i * pitch, k = Math.max(0, t);
    c.globalAlpha = 1 - k * k;
    line(c, xx, y + 36 * k * k, xx + 6 * k, y + 36 * k * k - height * (1 - .6 * k), RED, 2);
  }
  c.globalAlpha = 1;
}

// Two exposed sectors of the same escapement. Each stroke has its own fixed
// index. As the pitch increases, the outer indices pass out of the aperture.
export function sectors(c, w, h) {
  const d = dial, k = d.spread;
  if (!k) return;
  const r = h * .69, range = .32, pitch = .006 + k * .009;
  c.save();
  c.translate(w / 2, h * .535);
  for (let side = -1; side <= 1; side += 2) {
    c.save(); c.scale(side, 1); c.translate(w / 2 - r - 14, 0);
    const end = Math.floor(range / pitch);
    c.beginPath();
    for (let i = -end; i <= end; i++) {
      const a = i * pitch, dx = Math.cos(a), dy = Math.sin(a);
      const len = (i % 5 ? 8 : 22) * k * limit((range - Math.abs(a)) * 22);
      c.moveTo(r * dx, r * dy); c.lineTo((r - len) * dx, (r - len) * dy);
    }
    c.globalAlpha = k * .8; c.lineWidth = 3.5; c.strokeStyle = DARK; c.stroke();
    c.strokeStyle = BONE; c.lineWidth = 1.5; c.stroke();
    const a = (d.phase - .5) * .62 * side;
    c.rotate(a); c.globalAlpha = k;
    line(c, r + 10, 0, r - 48, 0, DARK, 5);
    line(c, r + 10, 0, r - 48, 0, RED, 3);
    c.restore();
  }
  c.restore();
}

// Iris's breath for sprinting: a thin line under her health, there only while it is short of full.
// It runs down as she sprints. Winded, it turns to the alarm colour and blinks until she can sprint again.
function breath(c, x, y, width) {
  const p = G.player, d = dial, s = p.stamina ?? 100;
  if (d.real || s >= 100) return;
  const blink = p.winded && !d.still ? .55 + .45 * Math.sin(d.now * 9) : 1;
  c.globalAlpha = limit((100 - s) / 6) * .35;
  rect(c, x, y, width, 3, d.fg);
  c.globalAlpha = limit((100 - s) / 6) * blink;
  rect(c, x, y, width * s / 100, 3, p.winded ? d.accent : d.fg);
  c.globalAlpha = 1;
}

function vitals(c, shade) {
  const p = G.player, d = dial, x = 30, fg = d.fg;
  // The real body shows in the Hall, or anywhere once it runs low (hunger on: src/camp.js sets where it settles).
  const early = G.stage < 2, body = !early && !G.bodyOff && (d.real ? d.detail : p.body < 40);
  const watched = (G.stage >= 4 && d.detail) || d.heat >= 30;
  // The three strikes are one of the side rules the story switches off (G.strikesOn is never set today).
  const hold = G.stage >= 3 && !!G.strikesOn;
  const ai = area();
  const bottom = (early ? 95 : 138) + (body ? 40 : 0) + (watched ? 40 : 0) + (hold ? 28 : 0) + (ai >= 0 ? 24 : 0);
  if (maxHall()) return shade ? slab(c, 0, 0, 400, 300) : maxPanel(c, x, 32, d);      // Max on his feet: his panel, not hers
  if (shade) return slab(c, 0, 0, 400, bottom + 110);
  tally(c, x + 2, 31, 5, 5, d.accent, 4, 16);
  label(c, 'IRIS HALE', x + 29, 32, fg);
  text(c, Math.ceil(Math.max(0, p.hp)), x - 2, 72, 47, fg, 200, 'left', 78, FACE);
  label(c, p.hp <= p.maxHp * .25 ? 'HEALTH   /   LOW' : 'HEALTH', x + 88, 57, fg);
  meter(c, x + 89, 87, 139, 20, 40, p.hp / p.maxHp, d.accent, true);
  breath(c, x + 88, 92, 141);
  let y = 110;
  if (!early) {
    const focus = G.rank >= 1;
    label(c, focus ? p.focusOn ? 'FOCUS  /  HOLDING TIME OPEN' : 'FOCUS  /  {FOCUS}' : 'FOCUS  /  LOCKED', x, y, fg, 'left', 199);
    if (focus) text(c, Math.ceil(p.focus), x + 230, y, 15, fg, 500, 'right');
    meter(c, x + 1, y + 20, 227, 11, 40, focus ? p.focus / 100 : 0, d.real ? MUTED : BLUE);
    y += 40;
  }
  if (body) {
    const title = p.auto ? `BODY  /  ${Nm.control} is feeding you` : p.body < 25 ? 'BODY  /  STARVING' : d.real ? 'BODY  /  REAL' : 'BODY  /  Only real food counts';
    text(c, title, x, y, 12, fg, 600);
    meter(c, x + 1, y + 19, 227, 10, 40, p.body / 100, p.body < 25 ? d.accent : fg);
    y += 40;
  }
  if (watched) {
    text(c, d.heat >= 30 ? `${Up.wanted}  /  ${Nm.watchers} coming` : Up.wanted, x, y, 12, fg, 600);
    meter(c, x + 1, y + 19, 227, 10, 40, d.heat / 90, d.heat >= 30 ? d.accent : fg);
    y += 40;
  }
  if (ai >= 0) {
    areaMark(c, x + 1, y, ai, fg);
    text(c, areaText(ai), x + 20, y, 12, fg, 600, 'left', 210);
    y += 24;
  }
  if (hold) {
    label(c, 'TIMES CAUGHT', x, y + 2, fg);
    tally(c, x + 126, y + 1, G.strikes, 3, fg, 8, 16);
    text(c, G.strikes + ' / 3', x + 230, y + 2, 13, fg, 500, 'right', 56, MONO);
  }
}

const STEPS = ['CONVINCE', 'WAKE', 'DEFEND', 'WALK OUT'];
// In the Hall, what the camp needs of Iris right now (src/camp.js: a meeting, someone at a cot) stands in front of the
// story's objective, which comes back as soon as it is dealt with.
const goalText = () => (G.realm === 'real' && G.campGoal) || G.objective || '';
function mission(c, w, fl, boss) {
  const d = dial, p = G.player, X = w / 2, max = Math.min(720, w - 588);
  const step = fl.step, defend = step === 3, warn = defend && G.stand?.phase === 'warn';
  const objective = goalText();
  const rows = wrap(c, objective, max, 16, 500, undefined, true);
  let y = 49;
  const active = d.cue;
  const height = y + rows.length * 20 + (step ? 30 : 0) + (p.auto ? 52 : 0) + (boss ? 46 : 0) + (active ? ACTION_HEIGHT : 0);
  if (!objective && !step && !p.auto && !boss && !active) return 0;
  shadow(c, X, height * .24, max, height * 1.36);
  const pitch = 4 + d.spread * Math.min(5.5, (max - 174) / 40);
  c.beginPath();
  for (let i = -20; i <= 20; i++) {
    const offset = i === 9 ? d.error * 3 : 0, xx = X + i * pitch + offset;
    c.moveTo(xx, 29); c.lineTo(xx, i % 5 ? 25 : 19);
  }
  c.strokeStyle = d.fg; c.lineWidth = 1.2; c.stroke();
  if (!d.real) rect(c, X + (d.phase - .5) * pitch * 40 - 1.5, 13, 3, 21, RED);
  for (const row of rows) { text(c, row, X, y, 16, d.fg, 500, 'center', max); y += 20; }
  if (step) {
    if (defend) {
      const line = warn ? G.stand.n + ' coming   /   ' + Math.ceil(G.stand.t) + 's' : fl.left + ' left';
      label(c, `03   DEFEND    /    ${Up.watchers}    ` + line, X, y + 7, d.fg, 'center', max, 12);
    } else {
      const span = Math.min(424, max);
      for (let i = 0; i < 4; i++) {
        const x = X + (i - 1.5) * span / 4, current = i + 1 === step;
        text(c, (i + 1 < step ? '✓' : pad(i + 1)) + '  ' + STEPS[i], x, y + 6, 11, d.fg, current ? 700 : 400, 'center', span / 4 - 5);
        if (current) rect(c, x - 37, y + 17 + d.error, 74, 2, d.accent);
      }
    }
    y += 30;
  }
  if (p.auto) {
    label(c, `${Up.control} IS PLAYING FOR YOU`, X, y + 8, d.fg, 'center', max, 13);
    text(c, clock(p.autoT) + ' since you last pressed a key · move to take yourself back', X, y + 29, 14, d.fg, 500, 'center', max);
    y += 52;
  }
  if (boss) {
    label(c, 'THE WARDEN', X, y + 6, d.fg, 'center', max, 13);
    const width = 310 * (1 + d.spread * .24);
    meter(c, X - width / 2, y + 32, 310, 15, 60, boss.hp / boss.maxHp, d.accent);
    y += 46;
  }
  if (active) { drawAction(c,w,y,active); y += ACTION_HEIGHT; }
  return y;
}

function right(c, w, shade) {
  const d = dial, op = G.op, x = w - 30, fg = d.fg;
  const early = G.stage < 2, raid = G.raid;
  const calls = active().filter(m => !m.kept).slice(-4);
  const effects = calls.length || G.hold > 0 || G.scramble > 0 || G.tempExit > 0;
  // Argus's offer is on a clock: it shows even in a fight, when the rest of this column folds away.
  const offer = !d.real && G.tick?.offer, loose = offer && !d.detail;
  if (!d.detail && !raid && !effects && !offer) return 0;
  const height = (d.detail ? early ? 64 : op.unlocked ? 258 : 88 : 0) + (raid ? 56 : 0) + (effects ? 48 : 0) + calls.length * 17 + (loose ? 40 : 0);
  if (shade) return slab(c, w - (early ? 260 : 390), 0, early ? 260 : 390, height + 110, true);
  let y = 33;
  if (raid) {
    label(c, 'DRONE RAID ON THE CAMP', x, y, fg, 'right');
    text(c, Math.ceil(raid.t) + 's' + (raid.t <= 22 ? '  /  Douse the lamp' : ''), x, y + 24, 18, fg, 600, 'right');
    y += 56;
  }
  if (d.detail) {
    if (!early) {
      text(c, pad(G.woken), x, y + 9, 40, fg, 200, 'right', 58, FACE);
      label(c, 'FREED  /  ' + pad(G.goal), x - 62, y - 4, fg, 'right');
      tally(c, x - 64 - (G.goal - 1) * 7, y + 14, G.woken, G.goal, fg, 7, 15);
      y += 44;
    }
    text(c, (early ? '' : `${Nm.power} ` + Math.round(compute() * 100) + '%     /     ') + G.player.coins + ' coins', x, y, 14, fg, 500, 'right');
    y += 26;
    if (op.unlocked) {
      line(c, x - 225, y - 10, x, y - 10 + d.error, '#ffffff80');
      const st = G.control === 'tick' ? (op.carrying ? 'carrying a tin for Iris' : '{wren} to return to Iris')
        : op.down > 0 ? 'down · ' + Math.ceil(op.down) + 's' : !op.auto ? `${Nm.scripts} paused · {resume} to resume`
        : op.fetchT > 0 ? 'fetching you a tin' : G.hold > 0 ? `holding the ${Nm.watchers}`
        : slots.slice(0, op.slots || 2).includes('cut') ? `a ${Nm.script} has stopped · fix it at his ${Nm.console}` : d.real ? 'at his console' : whyNot()?.short ? 'on the line · not now: ' + whyNot().short : 'on the line · {tick} to play him';
      label(c, `${Up.max}   /   YOUR OPERATOR`, x - 226, y + 6, fg);
      text(c, st, x - 226, y + 25, 13, fg, 500, 'left', 236);
      y += 50;
      if (Number.isFinite(op.slack)) {
        label(c, Up.hackTime, x - 226, y, fg, 'left', 80);
        meter(c, x - 140, y + 5, 58, 12, 13, op.slack / (op.slackMax || 100), fg);
        text(c, Math.floor(op.slack) + ' / ' + (op.slackMax || 100), x, y, 13, fg, 500, 'right', 72);
        y += 26;
      }
      // What he will do if asked, and what it costs him. Greyed while he cannot pay or cannot answer.
      if (G.stage >= 4 && !d.real) {
        // A key no running thread answers is left out: the row only ever shows what pressing a key will do.
        const names = callNames().filter(k => k.label), can = op.auto && !(op.down > 0);
        const busy = { hold: G.hold, blind: G.scramble, door: G.tempExit };
        let tx = x - 226;
        for (const k of names) {
          // Working right now: the seconds left, underlined. Otherwise its price, dimmed if he cannot pay or answer.
          const on = busy[k.verb] > 0, name = k.label.replace(/ [\d.]+s$/, '');
          const str = '{ask' + k.n + '}  ' + name + ' ' + (on ? Math.ceil(busy[k.verb]) + 's' : k.cost != null ? Math.ceil(k.cost) : '');
          c.globalAlpha = on || (can && (k.cost ?? 0) <= op.slack) ? 1 : .45;
          text(c, str, tx, y, 12, fg, 600, 'left', 76);
          if (on) rect(c, tx, y + 9, Math.min(76, measure(c, str)), 2, d.accent);
          tx += 80;
        }
        c.globalAlpha = 1;
        if (names.length) y += 20;
        y = offer ? offerRow(c, x, y, offer, fg) : (text(c, '{offer}   take his offer, when he makes one', x, y, 12, fg, 400, 'right', 236), y + 22);
      }
      const rows = wrap(c, 'CAMP   /   ' + camp, 236, 13);
      for (const row of rows) { text(c, row, x, y, 13, fg, 500, 'right'); y += 17; }
    }
  }
  if (effects) {
    for (const m of calls) { text(c, `${m.ref ? m.ref.name : SHOWN[m.who] || m.who}  ${m.what} x${m.mul}   ${Math.ceil(m.t)}s`, x, y, 13, fg, 600, 'right'); y += 17; }
    for (const row of wrap(c, (G.hold > 0 ? `${Nm.watchers} held ` + Math.ceil(G.hold) + 's   ' : '') +
      (G.scramble > 0 ? 'stand-ins blind ' + Math.ceil(G.scramble) + 's   ' : '') +
      (G.tempExit > 0 ? 'front-door exit ' + Math.ceil(G.tempExit) + 's' : ''), 245, 13)) {
      text(c, row, x, y, 13, fg, 600, 'right'); y += 17;
    }
  }
  if (loose) y = offerRow(c, x, y + 4, offer, fg);
  return y;
}

// Argus's offer: the key, what it does, what it costs, and how long he will wait.
function offerRow(c, x, y, offer, fg) {
  const left = limit((offer.until - G.t) / 9), short = offer.cost > G.op.slack;
  rect(c, x - 236, y - 11, 22, 22, short ? MUTED : BLUE);
  text(c, '{offer}', x - 225, y + 1, 14, DARK, 700, 'center');
  text(c, offer.label + ' · ' + offer.cost, x, y + 1, 13, short ? MUTED : fg, 700, 'right', 204);
  rect(c, x - 236, y + 14, 236 * left, 2, BLUE);
  return y + 30;
}

const signals = { bad: '!', warn: '!', good: '+', info: '·', think: '“' };
function feed(c, w, top, floor) {
  const d = dial, x = w - 44;
  let y = top + 22;
  for (const f of G.feed) {
    const age = G.t - f.t;
    if (age > 14 || (d.combat && age > 4 && f.tone !== 'bad' && f.tone !== 'warn')) continue;
    if (f.tone === 'think' && G.thought?.text === f.text && G.t < G.thought.until) continue;
    const rows = wrap(c, marks(f.text), 218, 13);
    if (y + 17 * rows.length > floor) break;
    c.globalAlpha = d.still ? 1 : limit((14 - age) / 3);
    shadow(c, w - 115, y + 8.5 * (rows.length - 1), 262, 36 + 16 * rows.length);
    text(c, signals[f.tone] || '·', x + 15, y, 18, d.fg, 700, 'center');
    for (const row of rows) { text(c, row, x, y, 13, d.fg, 500, 'right'); y += 17; }
    y += 12;
  }
  c.globalAlpha = 1;
}

// A phone. Her state sits in the corner over the stick, the map in the other (src/ui/field.js), and nothing runs
// along the bottom, which belongs to the thumbs. What a button already shows (the pistol's count, Stop's wait,
// Argus's offer) is not said twice. Nothing here is lettered smaller than 13.
function pocket(c, w) {
  const d = dial, p = G.player, fg = d.fg, col = 150, wide = col + 36, x = d.lefty ? w - 14 - wide : 16;
  slab(c, d.lefty ? w - 270 : 0, 0, 270, 210, d.lefty);
  if (maxHall()) { maxPanel(c, x, 24, d, true); return; }
  let y = 24;
  label(c, 'IRIS', x, y, fg, 'left', 80, 13);
  text(c, Math.max(0, Math.ceil(p.hp)), x + col, y, 20, fg, 600, 'right');
  meter(c, x + 1, y + 24, col - 2, 14, 30, p.hp / p.maxHp, d.accent, true);
  breath(c, x, y + 28, col);
  y += 47;
  if (G.rank >= 1 && !d.real) {
    label(c, p.focusOn ? 'FOCUS  /  ON' : 'FOCUS', x, y, BLUE, 'left', 104, 13);
    text(c, Math.floor(p.focus), x + col, y, 15, BLUE, 600, 'right');
    meter(c, x + 1, y + 19, col - 2, 10, 30, p.focus / 100, BLUE);
    y += 39;
  }
  const row = (str, weight = 600) => { text(c, str, x, y, 14, fg, weight, 'left', wide); y += 21; };
  if (G.stage >= 2 && !G.bodyOff) {
    if (d.real || p.body < 40) { row('Body   ' + Math.ceil(p.body) + '%'); if (p.body < 25) rect(c, x, y - 11, 94, 3, d.accent); }
    if (G.stage >= 3 && G.strikesOn) { label(c, 'TIMES CAUGHT', x, y, fg, 'left', 108, 13); tally(c, x + 124, y, G.strikes, 3, fg, 8, 13); y += 22; }
  }
  if (d.real && G.camp && G.stage >= 2) y += campStamp(c, x, y + 4, 'left', fg, MUTED, true) + 2;
  if (d.heat >= 30) { label(c, `${Up.watchers} COMING`, x, y, fg, 'left', wide, 13); y += 22; }
  const ai = area();
  if (ai >= 0) { areaMark(c, x + 1, y, ai, fg); text(c, areaText(ai), x + 18, y, 13, fg, 600, 'left', wide - 18); y += 22; }
  if (G.raid && (d.real || !G.raid.camp)) row('Raid   ' + Math.ceil(G.raid.t) + 's' + (G.raid.t <= 22 ? '  ·  douse the lamp' : ''));     // a camp raid waits in the Hall, unseen from the street
  if (G.hold > 0) row(`${Nm.watchers} held   ` + Math.ceil(G.hold) + 's');
  if (G.scramble > 0) row('Blinded   ' + Math.ceil(G.scramble) + 's');
  if (G.tempExit > 0) row('Door open   ' + Math.ceil(G.tempExit) + 's');
  // The latest thing the game said, for a few seconds. It takes the place of the quiet counts, never more room:
  // it ends above where the stick rests, and keeps to this column (the middle of the screen is the objective's).
  const f = latest();
  if (f) {
    const room = Math.max(1, Math.floor(((d.stickTop || 1e9) - 6 - y) / 19)), lines = wrap(c, marks(f.text), wide - 10, 14);
    if (lines.length > room) { lines.length = room; lines[room - 1] = lines[room - 1].replace(/[\s.,;:]*\S*$/, '') + '…'; }
    y += 2;
    for (const str of lines) { text(c, str, x, y, 14, fg, 500, 'left', wide - 10); y += 19; }
  } else if (!d.combat || d.detail) {
    if (G.stage >= 2) row(G.woken + ' / ' + G.goal + ' freed', 500);
    if (p.coins || G.stage >= 2) row(p.coins + ' coins', 500);
    if (G.op.unlocked) row(`${Nm.max}   ` + (G.op.down > 0 ? 'down ' + Math.ceil(G.op.down) + 's' : !G.op.auto ? 'paused' : Math.floor(G.op.slack) + ` ${Nm.hackTime}`), 500);
  }
}

// In a fight leave the middle of the picture to the two bodies.
// Small windows use the same short scales even on a quiet street.
function condensed(c, w, h, flow, floor, boss) {
  const d = dial, p = G.player, fg = d.fg, x = 20, edgeX = w-x;
  const span = d.touch ? Math.min(w-408,520) : Math.min(w-348,540), mid = w/2;
  const active = d.cue;
  let y = 66;
  if (d.touch) pocket(c,w);
  else if (d.compact) {
    slab(c,0,0,260,190);
    if (maxHall()) maxPanel(c,x,24,d,true); else {
    label(c,'IRIS',x,24,fg);
    text(c,Math.max(0,Math.ceil(p.hp)),x+124,24,20,fg,600,'right');
    meter(c,x+1,47,112,14,24,p.hp/p.maxHp,d.accent,true);
    breath(c,x,51,114);
    if (G.rank >= 1 && !d.real) {
      label(c,p.focusOn ? 'FOCUS  /  ON' : '{FOCUS}   FOCUS',x,y,BLUE);
      text(c,Math.floor(p.focus),x+124,y,14,BLUE,600,'right');
      meter(c,x+1,y+18,112,10,24,p.focus/100,BLUE);
      y += 38;
    }
    if (G.stage >= 2 && !G.bodyOff) {
      if (d.real || p.body < 40) {
        text(c,'Body   '+Math.ceil(p.body)+'%',x,y,13,fg,600);
        if (p.body < 25) rect(c,x,y+10,94,3,d.accent);
        y += 22;
      }
      if (G.stage >= 3 && G.strikesOn) {
        label(c,'TIMES CAUGHT',x,y,fg,'left',98); tally(c,x+111,y,G.strikes,3,fg,8,13);
        y += 23;
      }
    }
    if (d.heat >= 30) { label(c,`${Up.watchers} COMING`,x,y,fg); y += 22; }
    const ai = area();
    if (ai >= 0) { areaMark(c,x+1,y,ai,fg); text(c,areaText(ai),x+18,y,12,fg,600,'left',214); }
    }
    let row = 24;
    function status(str) { text(c,str,edgeX,row,13,fg,600,'right',149); row += 20; }
    slab(c,w-270,0,270,190,true);
    if (d.real && G.camp && G.stage >= 2) row += campStamp(c,edgeX,row,'right',fg,MUTED) + 6;
    if (G.raid && (d.real || !G.raid.camp)) status('Raid   '+Math.ceil(G.raid.t)+'s');
    if (G.hold > 0) status(`${Nm.watchers} held   `+Math.ceil(G.hold)+'s');
    if (G.scramble > 0) status('Blinded   '+Math.ceil(G.scramble)+'s');
    if (G.tempExit > 0) status('Door open   '+Math.ceil(G.tempExit)+'s');
    if (p.hadGun && !d.real) status('{SHOOT}   Pistol   '+p.ammo);
    if (G.rank >= 4 && !d.real) status(p.stopCd > 0 ? 'Stop   '+Math.ceil(p.stopCd)+'s' : '{STOP}   Stop');
    if (!d.combat || d.detail) {
      if (G.stage >= 2) status(G.woken+' / '+G.goal+' freed');
      status(p.coins+' coins');
      if (G.op.unlocked) status(`${Nm.max}   `+(!G.op.auto ? 'paused' : Math.floor(G.op.slack)+` ${Nm.hackTime}`));
    }
    if (G.tick?.offer && !d.real) status('{offer}   '+G.tick.offer.label+' · '+G.tick.offer.cost);
    // Keep urgent notices, even while the player is using time powers.
    if (w >= 920) feed(c,w,row,floor);
    else {
      const f = G.feed.find(f => f.tone !== 'think' && G.t-f.t < 5);
      if (f) for (const line of wrap(c,marks(f.text),144,13)) if (row < floor-16) status(line);
    }
  } else {
    // Leave the desktop vitals fixed as combat opens and closes.
    vitals(c,true); right(c,w,true); vitals(c,false);
    feed(c,w,right(c,w),floor);
  }
  y = 19;
  if (active) { drawAction(c,w,y,active); y += ACTION_HEIGHT+10; }
  if (p.auto && !d.real) {
    label(c,`${Up.control} IS PLAYING   /   `+clock(p.autoT),mid,y+6,fg,'center',span);
    text(c,'Move to take control',mid,y+28,15,fg,500,'center',span);
    y += 46;
  } else if (flow.step === 3) {
    const warning = G.stand?.phase === 'warn';
    label(c,warning ? 'DEFEND   /   '+G.stand.n+' IN '+Math.ceil(G.stand.t)+'s' : 'DEFEND   /   '+flow.left+' LEFT',mid,y+6,fg,'center',span);
    y += 25;
  } else if (goalText()) {
    c.save(); c.globalAlpha *= 1 - cardCover();          // under a notice card (src/ui/civic.js) it steps back
    shadow(c,mid,y+7,span,82);
    for (const line of wrap(c,goalText(),span,15,500,undefined,true)) {
      text(c,line,mid,y+9,15,fg,500,'center',span); y += 19;
    }
    if (flow.step) { label(c,STEPS[flow.step-1],mid,y+10,fg,'center',span); y += 22; }
    c.restore();
  }
  if (boss) {
    label(c,'THE WARDEN',mid,y+9,fg,'center',span);
    meter(c,mid-104*(1+d.spread*.24),y+33,208,14,40,boss.hp/boss.maxHp,d.accent); y += 38;
  }
  return y;
}

export function instruments(c, w, h, flow, floor) {
  const boss = !dial.real && G.registrar?.alive && !G.registrar.leaving && !(G.registrar.spawnT > 0) ? G.registrar : null;
  if (dial.combat || dial.compact) return condensed(c,w,h,flow,floor,boss);
  // Lay all the scrims down before lettering so the neighbouring scales
  // cannot darken each other when the viewport narrows.
  vitals(c, true);
  right(c, w, true);
  // The Warden's bar is a city thing: not in the Hall.
  // A notice card laid over the top of the screen (src/ui/civic.js): the objective steps back under it.
  const cover = cardCover();
  c.save(); c.globalAlpha *= 1 - cover;
  const y = mission(c, w, flow, boss);
  c.restore();
  vitals(c, false);
  feed(c, w, right(c, w), floor);
  return y;
}
