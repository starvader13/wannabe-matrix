// The camp panel (camp design §7) and the Hall's small camp stamp (DAY N and the three stance marks).
// The panel rides on the field notes' pause like the Settings screen (G.help with G.menu.screen 'camp'), so the
// world waits, the pad reads it as a menu and the page sleeps at a still screen's frame rate.
// One list of rows serves keys, the pad, the mouse and a finger: up and down choose a person, left and right (or a
// tap on their work) change what they do.
import { G, emit } from '../state.js';
import { hit } from '../input.js';
import { sfx } from '../audio.js';
import { onTouch, pick } from '../prompts.js';
import { SKILLS, ROLE_DOES } from '../state.js';
import * as camp from '../camp.js';
import { STANCES, STANCE_NAME, STANCE_TAG, SKILL_NAME, RATION_NAME, PHASE_NAME, ISSUES, INFORMER } from '../script/camp.js';
import { zone } from './zones.js';
import { drawIcon } from './glyphs.js';
import { RED, ICE, MUTED, FACE, pad, text, rect, line, label, tally, wrap, safe, plate, shadow } from './paint.js';

const click = () => { try { sfx('ui'); } catch (e) { /* no sound yet */ } };

// from: 'hall' (C, the pad, a finger) or 'pause' (the pause menu's row). Back goes where it came from.
export function openCamp(from = 'hall') {
  if (!G.camp || G.over || G.code) return false;
  G.help = true; G.dialog = null;
  G.menu = { screen: 'camp', sel: 0, from, top: 0, seen: 0, touch: -1 };
  click();
  emit('campOpen');                                               // (src/lessons.js: the camp)
  return true;
}
function close() {
  const m = G.menu;
  if (m && m.from === 'pause') G.menu = { screen: 'pause', sel: 0, tab: 0, from: null };
  else { G.menu = null; G.help = false; }
}
// Everyone in the camp's book, the ones who are gone at the end.
const people = () => { const c = G.camp; return c ? [...c.members.filter(m => !m.gone), ...c.members.filter(m => m.gone)] : []; };
function cycle(m, dir) {
  if (!m || m.gone) return false;
  const i = SKILLS.indexOf(m.skill), next = SKILLS[(i + dir + SKILLS.length) % SKILLS.length];
  return camp.assign(m.id, next);
}

export function updateCampPanel(m) {
  const list = people(), n = list.length;
  if (hit('Escape', 'Backspace', 'KeyC')) { click(); close(); return; }
  if (!n) return;
  m.sel = Math.max(0, Math.min(n - 1, m.sel));
  if (hit('NavUp', 'ArrowUp', 'KeyW')) { m.sel = (m.sel + n - 1) % n; click(); }
  if (hit('NavDown', 'ArrowDown', 'KeyS')) { m.sel = (m.sel + 1) % n; click(); }
  const dir = hit('NavLeft', 'ArrowLeft', 'KeyA', 'PageUp') ? -1 : hit('NavRight', 'ArrowRight', 'KeyD', 'PageDown', 'NavOk', 'Enter', 'Space') ? 1 : 0;
  if (dir && cycle(list[m.sel], dir)) click();
}

/* ---------- drawing ---------- */

// A short scale like every other meter in the game: strokes, a long one every fifth, filled to f.
function ticks(c, x, y, w, f, fg, count = 10) {
  c.beginPath();
  for (let i = 0; i < count; i++) { const X = x + w * i / (count - 1); c.moveTo(X, y + 5); c.lineTo(X, y + 5 - (i / (count - 1) <= f + 0.001 && f > 0.02 ? (i % 5 === 4 ? 12 : 9) : 3)); }
  c.strokeStyle = fg; c.lineWidth = 2; c.stroke();
}
// Where everyone is comes from one campSpots per drawing (drawCampPanel), read back by id for each row.
const status = mm => mm.gone === 'back' ? 'went back under' : mm.gone === 'died' ? 'line went quiet' : mm.gone === 'taken' ? 'taken back' :
  [mm.fading ? 'very ill' : mm.sick ? 'sick' : '', mm.weak > 0 ? 'weak · ' + mm.weak + (mm.weak > 1 ? ' days' : ' day') : '', camp.poseOf(mm.id) === 'away' ? 'out foraging' : '', mm.told ? INFORMER.panel : ''].filter(Boolean).join(' · ');
// A page of rows up or down (the arrows on a phone, and PageUp / PageDown nowhere else: those change work).
function page(m, dir) { m.top = Math.max(0, m.top + dir * (m.rows || 1)); m.sel = Math.min(Math.max(m.sel, m.top), m.top + (m.rows || 1) - 1); m.seen = m.sel; click(); }
// A finger dragged up or down the list scrolls it, a row at a time.
function scroll(m, dy) {
  const step = m.rh || 30;
  m.pull = (m.pull || 0) + dy;
  while (m.pull >= step) { m.pull -= step; m.top = Math.max(0, m.top - 1); }
  while (m.pull <= -step) { m.pull += step; m.top++; }
  m.seen = m.sel;                                                   // the list moved, not the choice: do not jump back
}

export function drawCampPanel(c, w, h) {
  const cp = G.camp, m = G.menu, fg = ICE, dim = MUTED, touch = onTouch(), small = h < 520;
  rect(c, -safe.l, -safe.t, w + safe.l + safe.r, h + safe.t + safe.b, '#070c10eb');
  if (!cp) return;
  const W = Math.min(1080, w - (small ? 20 : 48)), x0 = (w - W) / 2;
  c.save(); c.translate(x0, 0);
  // Heading: the title, the day, and how to leave.
  const hy = small ? 26 : 36;
  tally(c, 3, hy, 5, 5, RED, 5, small ? 18 : 22);
  text(c, 'The camp', 40, hy, small ? 24 : 30, fg, 300, 'left', 260, FACE);
  const day = 'DAY ' + pad(cp.day) + '   /   ' + PHASE_NAME[camp.phase(cp)];
  if (touch) {
    rect(c, W - 44, hy - 22, 44, 44, '#dfedf31c'); drawIcon(c, 'TX', W - 22, hy, 15, fg);
    zone(c, W - 56, 0, 68, hy + 28, { key: 'campclose', tap() { click(); close(); } });
    label(c, day, W - 62, hy, fg, 'right', 300, 11);
  } else {
    label(c, day, W - 150, hy, fg, 'right', 300, 11);
    label(c, '{BACK}   CLOSE', W, hy, fg, 'right', 140, 11);
  }
  const top = hy + (small ? 24 : 30);
  line(c, 0, top, W, top, '#dfedf355');

  // Right: supplies, rations, the leaning, the next council.
  const R = small ? Math.min(250, W * 0.36) : Math.min(330, W * 0.33), rx = W - R, L = rx - (small ? 18 : 36);
  let y = top + (small ? 18 : 26);
  const hunger = !G.bodyOff, tins = Math.floor(cp.tins + 1e-6), d = camp.daysLeft(cp);
  label(c, 'SUPPLIES', rx, y, dim, 'left', R, 10);
  y += small ? 22 : 30;
  text(c, String(tins), rx - 2, y, small ? 32 : 44, fg, 200, 'left', 90, FACE);
  const sx = rx + (tins > 9 ? (small ? 46 : 62) : (small ? 26 : 36));
  label(c, tins === 1 ? 'TIN' : 'TINS', sx, y - (small ? 7 : 9), fg, 'left', R, 10);
  text(c, !hunger ? 'hunger is off' : d === Infinity ? 'the foragers keep up' : d < 1 ? 'gone by morning' : 'lasts ' + Math.floor(d) + (Math.floor(d) === 1 ? ' day' : ' days'), sx, y + (small ? 8 : 10), small ? 12 : 13, fg, 500, 'left', R - (sx - rx));
  y += small ? 26 : 36;
  text(c, 'Blankets ' + Math.floor(cp.blankets) + ' of ' + (camp.headcount(cp) + 1) + '   ·   Medicine ' + cp.medicine, rx, y, small ? 12 : 13, fg, 500, 'left', R);
  y += small ? 20 : 24;
  text(c, 'Rations: ' + RATION_NAME[cp.ration] + (hunger ? '   ·   your body ' + Math.round(G.player.body) + '%' : ''), rx, y, small ? 12 : 13, fg, 500, 'left', R);
  y += small ? 24 : 34;
  label(c, 'THE CAMP LEANS', rx, y, dim, 'left', R, 10);
  y += small ? 18 : 24;
  const sh = camp.balance(cp), ld = camp.lead(cp);
  for (const k of STANCES) {
    const on = k === ld;
    text(c, STANCE_NAME[k], rx, y, small ? 12 : 14, on ? fg : dim, on ? 700 : 500, 'left', 90);
    ticks(c, rx + (small ? 84 : 100), y - 1, R - (small ? 130 : 150), sh[k], on ? fg : dim);
    text(c, Math.round(sh[k] * 100) + '%', W, y, small ? 12 : 13, on ? fg : dim, 600, 'right', 44);
    if (on) rect(c, rx - 10, y - 7, 3, 14, RED);
    y += small ? 18 : 24;
  }
  y += small ? 6 : 12;
  label(c, 'NEXT COUNCIL', rx, y, dim, 'left', R, 10);
  y += small ? 17 : 22;
  for (const row of wrap(c, camp.nextCouncil(cp), R, small ? 12 : 13).slice(0, 2)) { text(c, row, rx, y, small ? 12 : 13, fg, 500, 'left', R); y += small ? 16 : 18; }
  if (cp.last && !small) {
    y += 8;
    label(c, 'LAST VOTE', rx, y, dim, 'left', R, 10); y += 22;
    const I = ISSUES[cp.last.issue], o = [...I.options, ...(I.liedStay ? [I.liedStay] : [])].find(x => x.key === cp.last.pick);
    for (const row of wrap(c, (I.title.includes('{') ? ISSUES[cp.last.issue].title.replace(/ on cot \{cot\}/, '') : I.title) + ': ' + (o ? o.label : cp.last.pick), R, 13).slice(0, 3)) { text(c, row, rx, y, 13, fg, 500, 'left', R); y += 18; }
  }
  line(c, rx - (small ? 10 : 20), top + 12, rx - (small ? 10 : 20), h - (small ? 30 : 48), '#dfedf322');

  // Left: everyone, one row each. A finger taps their work to change it.
  camp.campSpots(cp);
  const list = people(), foot = touch ? 40 : small ? 30 : 46;
  const cols = small ? [0, L * 0.3, L * 0.53, L * 0.71, L * 0.86] : [0, L * 0.29, L * 0.5, L * 0.68, L * 0.85];
  let ty = top + (small ? 18 : 26);
  const heads = ['PERSON', 'WORK', 'HEALTH', 'SPIRITS', 'LEANS'];
  heads.forEach((s, i) => label(c, s, cols[i], ty, dim, 'left', 90, 10));
  ty += small ? 12 : 16;
  if (!list.length) text(c, 'Nobody is out yet. Everyone you free comes here, and takes a job.', 0, ty + 24, 15, fg, 500, 'left', L);
  const rh = small ? 30 : 40, rows = Math.max(1, Math.floor((h - foot - ty) / rh));
  m.sel = Math.max(0, Math.min(list.length - 1, m.sel));
  m.rows = rows; m.rh = rh;
  // Keys move the choice and the list follows it; a finger moves the list and the choice stays where it was.
  if (m.sel !== m.seen) { if (m.sel < m.top) m.top = m.sel; else if (m.sel >= m.top + rows) m.top = m.sel - rows + 1; m.seen = m.sel; }
  m.top = Math.max(0, Math.min(Math.max(0, list.length - rows), m.top));
  const drag = { scroll: dy => scroll(m, dy) };
  for (let k = 0; k < rows && m.top + k < list.length; k++) {
    const i = m.top + k, mm = list[i], ry = ty + k * rh, mid = ry + rh / 2, gone = !!mm.gone, col = gone ? dim : fg;
    if (i === m.sel && !touch) { rect(c, -10, ry + 1, L + 20, rh - 2, '#dfedf31a'); rect(c, -10, ry + 1, 4, rh - 2, RED); }
    const st = status(mm), r = G.byId.get(mm.id), nm = (r && r.name) || mm.name || '—';
    text(c, nm, 0, st ? mid - (small ? 6 : 8) : mid, small ? 14 : 16, col, 600, 'left', cols[1] - 8);
    if (st) text(c, st, 0, mid + (small ? 8 : 10), small ? 10 : 12, mm.sick || mm.told ? '#ff9a88' : dim, 500, 'left', cols[1] - 6);
    // Work: the arrows say it can be changed.
    const wx = cols[1], ww = cols[2] - cols[1] - (small ? 18 : 28);
    if (!gone) {
      text(c, '‹', wx, mid, small ? 14 : 16, i === m.sel || touch ? fg : dim, 500, 'left', 10);
      text(c, SKILL_NAME[mm.skill], wx + ww / 2, mid, small ? 13 : 14, col, 600, 'center', ww - 22);
      text(c, '›', wx + ww, mid, small ? 14 : 16, i === m.sel || touch ? fg : dim, 500, 'right', 10);
      zone(c, wx - 4, ry, ww / 2 + 4, rh, { key: 'skl' + i, ...drag, tap() { m.sel = m.seen = i; if (cycle(mm, -1)) click(); } });
      zone(c, wx + ww / 2, ry, ww / 2 + 4, rh, { key: 'skr' + i, ...drag, tap() { m.sel = m.seen = i; if (cycle(mm, 1)) click(); } });
    } else text(c, SKILL_NAME[mm.skill], wx + ww / 2, mid, small ? 13 : 14, dim, 500, 'center', ww);
    if (!gone) {
      ticks(c, cols[2], mid - 3, cols[3] - cols[2] - 14, mm.health / 100, mm.health < 30 ? '#ff9a88' : fg);
      ticks(c, cols[3], mid - 3, cols[4] - cols[3] - 14, mm.morale / 100, mm.morale < 30 ? '#ff9a88' : fg);
      text(c, STANCE_NAME[camp.leanOf(mm)], cols[4], mid, small ? 12 : 14, fg, 500, 'left', L - cols[4]);
    }
    line(c, -10, ry + rh, L + 10, ry + rh, '#dfedf318');
    zone(c, -10, ry, cols[1] - 4, rh, { key: 'row' + i, ...drag, tap() { m.sel = m.seen = i; click(); } });
    if (gone) zone(c, cols[1], ry, L - cols[1] + 10, rh, { key: 'rowg' + i, ...drag });
  }
  // The one chosen, in a sentence: what their work does, how they are, and what they make of Iris.
  const sel = list[m.sel], lastY = ty + Math.min(rows, list.length - m.top) * rh;
  if (sel && !touch && h - foot - lastY > (small ? 52 : 90)) {
    const r = G.byId.get(sel.id), nm = (r && r.name) || '';
    let y2 = lastY + (small ? 26 : 40);
    label(c, nm.toUpperCase() + '   /   ' + SKILL_NAME[sel.skill].toUpperCase(), 0, y2, fg, 'left', L, 10);
    y2 += small ? 18 : 24;
    const about = sel.gone ? '' : (ROLE_DOES[sel.skill] || '') + '. ' + (sel.sick ? 'Sick: the medic sees to them at dawn. ' : '') + (sel.weak > 0 ? 'Still weak from the cot: half a day\u2019s work at most. ' : '') +
      (sel.trust >= 70 ? 'Trusts you.' : sel.trust < 30 ? 'Does not trust you.' : '') + (sel.told ? ' Has ' + INFORMER.panel + '.' : '');
    for (const row of wrap(c, about.charAt(0).toUpperCase() + about.slice(1), L, small ? 12 : 14).slice(0, small ? 2 : 3)) { text(c, row, 0, y2, small ? 12 : 14, dim, 500, 'left', L); y2 += small ? 16 : 20; }
  }
  if (list.length > rows) {
    const count = (m.top + 1) + '–' + Math.min(list.length, m.top + rows) + ' OF ' + list.length;
    if (touch) {
      // On a phone the list pages by two big arrows beside the count (and scrolls under a dragged finger).
      const ay = h - 22, up = m.top > 0, dn = m.top + rows < list.length, bw = 52, bh = 28;
      label(c, count, L - 2 * bw - 14, ay, dim, 'right', 120, 10);
      rect(c, L - 2 * bw - 6, ay - bh / 2, bw, bh, up ? '#dfedf326' : '#dfedf30c'); text(c, '‹', L - 2 * bw - 6 + bw / 2, ay, 20, up ? fg : dim, 600, 'center', bw);
      rect(c, L - bw, ay - bh / 2, bw, bh, dn ? '#dfedf326' : '#dfedf30c'); text(c, '›', L - bw / 2, ay, 20, dn ? fg : dim, 600, 'center', bw);
      zone(c, L - 2 * bw - 10, ay - bh / 2 - 6, bw + 8, bh + 12, { key: 'campup', tap() { if (up) page(m, -1); } });
      zone(c, L - bw - 4, ay - bh / 2 - 6, bw + 8, bh + 12, { key: 'campdn', tap() { if (dn) page(m, 1); } });
    } else label(c, count, L, h - foot + 6, dim, 'right', 120, 10);
  }
  // How to work it, at the foot.
  const how = touch ? (list.length > rows ? 'TAP WORK TO CHANGE IT · DRAG TO SCROLL' : 'TAP SOMEONE\u2019S WORK TO CHANGE IT') : pick('↑ ↓  CHOOSE      ← →  CHANGE THEIR WORK      C  CLOSE', '{NAV}  CHOOSE      ' + '{page}  CHANGE THEIR WORK', '');
  label(c, how, 0, touch ? h - 22 : h - (small ? 14 : 22), dim, 'left', touch && list.length > rows ? L - 250 : L, 10);
  c.restore();
}

/* ---------- the stamp in the Hall ---------- */

// DAY N, the time of day, and the camp's three leanings as tally marks: the one that leads is lit.
export function campStamp(c, x, y, align, fg, dim, narrow = false) {
  const cp = G.camp;
  if (!cp || G.stage < 2) return 0;
  label(c, 'DAY ' + pad(cp.day) + '   /   ' + PHASE_NAME[camp.phase(cp)], x, y, fg, align, 260, 11);
  if (G.stage < 4 || !camp.headcount(cp)) return 22;
  const sh = camp.balance(cp), ld = camp.lead(cp);
  if (narrow) {                                   // a phone's column: only who leads, and by how much
    const str = STANCE_NAME[ld].toUpperCase() + ' LEADS  ' + Math.round(sh[ld] * 100) + '%';
    label(c, str, x, y + 22, fg, align, 186, 11);
    rect(c, align === 'right' ? x - 22 : x, y + 31, 22, 2, RED);
    return 50;
  }
  const each = 84, total = each * 3 - 12;
  let tx = align === 'right' ? x - total : x;
  for (const k of STANCES) {
    const on = k === ld, col = on ? fg : dim;
    c.globalAlpha = on ? 1 : 0.6;
    label(c, STANCE_TAG[k], tx, y + 24, col, 'left', 40, 9);
    tally(c, tx + (STANCE_TAG[k].length > 3 ? 36 : 29), y + 24, Math.round(sh[k] * 10), 10, col, 3.4, 11);
    if (on) rect(c, tx, y + 33, 22, 2, RED);
    c.globalAlpha = 1;
    tx += each;
  }
  return 44;
}

// The Hall's corner, where the street's map would be: the stamp, drawn once into a small picture and redrawn only
// when what it says changes (the day, the time of day, the leaning), so a still Hall costs no lettering per frame.
const corner = plate();
const CW = 280, CH = 58;
let cornerFg = ICE;
const drawCorner = c => campStamp(c, CW - 4, 14, 'right', cornerFg, MUTED);
export function campCorner(c, w, h, scale, create, fg) {
  const cp = G.camp;
  if (!cp || G.stage < 2) return;
  const sh = camp.balance(cp), ld = 'rbk'.indexOf(camp.lead(cp)[0]);
  const key = ((((cp.day * 4 + camp.phase(cp)) * 3 + ld) * 11 + Math.round(sh.ret * 10)) * 11 + Math.round(sh.brk * 10)) * 11 + Math.round(sh.kee * 10) + (G.stage >= 4 && camp.headcount(cp) ? 0.5 : 0);
  cornerFg = fg;
  shadow(c, w - 150, h - 66, 190, 52);
  c.save(); c.translate(w - 26 - CW, h - 88);
  corner(c, CW, CH, scale, key, drawCorner, create);
  c.restore();
}
