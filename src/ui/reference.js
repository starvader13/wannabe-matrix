import { HACKS, HK, unlocked } from '../hacks.js';
import { G, ROLE_DOES, SKILLS } from '../state.js';
import { campKey, campNotes } from '../camp.js';
import { CLUES } from '../story.js';
import { MODEL } from '../mind/model.js';
import { HALL, learnedNotes } from '../mind/learn.js';
import { device, pressed } from '../input.js';
import { pick, onTouch } from '../prompts.js';
import { zone } from './zones.js';
import { drawIcon } from './glyphs.js';
import { openSettings } from './menu.js';
import { BONE, INK, RUST, ICE, DARK, MUTED, SERIF, pad, text, rect, line, label, tally, wrap, font, plate, measure, safe, tapUnits, fit } from './paint.js';
let notePages = 1;                                  // how many pages the notes ran to when last laid out (the page-turn buttons)
import { Nm, Cap, Up, poss, up } from '../names.js';
import { NOTES as CIVIC, NOTES_MORE as CIVIC_MORE } from '../script/civic.js';
import { ESC } from '../persuade.js';
import { focusHow, getSetting } from '../settings.js';
import { pageOn, powerNote, masteryKey } from '../mastery.js';
import { drawLessonsPage } from './lessons-page.js';

const sheet = plate();

// The markers' one colour language (src/ui/field.js), said once, at the top of WHO IS WHO.
export const LEGEND = [
  ['WHAT THE COLOURS MEAN'],
  // Each colour word in its own colour: [the street's own (on the Hall's dark pages), a shade that reads on the paper].
  ['Green', `Your goal, and help on your side: the one to see next, the way out, someone following you, ${poss(Nm.max)} doors and loops.`, false, ['#7dffb0', '#17834c']],
  ['Red', `Danger, and only danger: a ${Nm.watcher}, a grip, a blow about to land, a pistol aimed at you.`, false, ['#ff6a4a', '#c23a22']],
  ['Gold', 'A seam in the city, or where a leap will land.', false, ['#f2c46b', '#a87414']],
  ['White', 'Everything else: names, counts, someone falling behind.', false, ['#fff5dc', '#8a8070']],
  ['The screen', 'It stays quiet: health and Focus come up in a fight, counts when they change. Settings › Camera › More HUD info keeps everything on screen.'],
];

export const notesFor = step => contents(step);
function contents(step) {
  const later = G.stage >= 4, tick = G.op.unlocked;
  const basics = [
    ['Move', pick(null, null, 'Put a thumb down on the stick side and drag: {move} appears under it. A short pull walks, a longer one jogs. Push past the ring ({run}) to run, or hold the Dodge button (a tap is a dodge), or double-tap the stick side to lock the run on (double-tap again to let go): it builds to a sprint and she goes over a bench or planter in her way. Sprinting spends her breath, the thin line under health. Empty, she is winded and jogs, and the lock lets go: once the line stops blinking, ease inside the ring and push out again (or double-tap) to sprint. Drag anywhere on the other side to turn the camera.') || pick(null, 'The left stick moves: a light push walks, a full push jogs. Hold {run} to run (a tap is a dodge; the right trigger also runs), or click the stick in once: it builds to a sprint and she goes over a bench or planter in her way. Sprinting spends her breath, the thin line under health. Empty, she is winded and jogs: once the line stops blinking, let go of {run} and hold it again (or click the stick in again) to sprint. {look} turns the camera; click it in ({zoom}) to swing it back behind her. How far back it stands is in Settings › Camera.') ||
      (G.is3d ? 'WASD moves. Hold Space to run (a tap is a dodge; Shift also runs): it builds to a sprint and she goes over a bench or planter in her way. Sprinting spends her breath, the thin line under health. Empty, she is winded and jogs: once the line stops blinking, let go of Space and hold it again to sprint. C walks. Click to steer, Esc to release. Wheel zooms. ← → turn.' :
      'WASD or arrows move. Hold Space to run (a tap is a dodge; Shift also runs). Sprinting spends her breath, the thin line under health. C walks.')],
    ['Interact', '{use} to talk, eat, work or use. ' + pick(`{tally} lets ${Nm.control} play for you.`, `{tally} lets ${Nm.control} play for you.`, `It appears when there is something to use, and says what it will do. ${Nm.control} can play for you: open the menu and choose Let ${Nm.control} play.`)],
    ['Strike', pick('J or left click', '{strike}') + '. Three for a combo, five for a flurry ending in a kick. ' + pick('K or right click', '{kick}') + ' for a sweeping kick.'],
    ['Dodge', `Tap {dodge} (held, it becomes the run). When a ${Nm.watcher} flashes, dodge late to slow time and get your breath back. {strike} counters for double damage.`],
    ...(G.is3d ? [['Street', pick('Running (hold {run})', 'Running (hold {run})', 'A run ({run})') + ` takes her over a bench or planter. Cars too, from rank 2. A tap of {dodge} does the same on the spot. Cars stop bolts. {kick} beside a bin kicks it at a ${Nm.watcher}.`]] : []),
    ['Map', pick('M opens the full map', 'Hold {help} for the full map', 'Tap the mini-map for the full map') + `: the whole of ${Nm.city}, its streets and landmarks, where you are and where to go. The world waits while it is open; ` + pick('M or Esc', '{back}', 'a tap') + ' closes it. On the mini-map a gold ring is a lead worth trying, green the one to see or the way out, red danger.'],
    ['Camera', pick('{calm} turns', '{calm} turns', 'Calm camera, in Settings, turns') + ' shake and impact flashes ' + pick('', 'and the rumble ', 'and the buzz ') + (G.calm ? 'on again.' : 'off.')],
    ...(onTouch() ? [['Menu', `{help} pauses: these notes, the settings (button size, left-handed, camera, sound, graphics), and letting ${Nm.control} play.`]] : [['Settings', '{settings} on this page: camera sensitivity, invert, vibration, sound, graphics.']]),
    ...(MODEL.ready && device.kind === 'keys' ? [['Minds', 'N ' + (MODEL.on ? 'stops a language model helping people talk and react. They think for themselves either way.' : 'lets a language model help people talk and react again.')]] : []),
  ];
  if (G.stage < 2) return [
    [['THINGS THAT DO NOT ADD UP'],
      ...G.clues.map((id, i) => [pad(i + 1), CLUES[id]]),
      ...(!G.clues.length ? [['', 'Nothing. It is a lovely afternoon. It always is.']] : []),
      ['', G.stage === 1 && !G.dreamed ? 'Something under the clock tower is humming.' :
        G.dreamed ? 'It was only a dream. Was it?' : 'Live your day. Talk to people. Go where you like.']],
    [[Up.buttons], ...basics,
      ['Later', 'More moves come as you free people. ' + pick(`{tick} lets you play ${Nm.max}`, `{tick} lets you play ${Nm.max}`, `The ${Up.max} button lets you play him`) + ` at his ${Nm.console} and write ${Nm.scripts} that watch your back.`]],
  ].reverse();
  const people = [
    ...LEGEND,
    ['WHO IS WHO'],
    [Nm.control, `The assistant that runs ${Nm.city}. Everyone asleep lives their own day, makes their own choices, remembers and gossips, and ${Nm.control} is behind every one of them. Not cruel: keeping a promise.`],
    G.stage >= 2 && [`${poss(Nm.control)} hold`, 'Mostly it lets people be. When it looks for you, everyone it holds stops and turns at the same instant, then goes back to their day. One may speak in its voice. While you are badly wanted it stops whoever is nearest and makes them watch you.'],
    ['Sleepers', later ? `Marks above a head show doubt: how far they have slipped out of ${poss(Nm.control)} hold. At two marks they no longer turn with the others, cannot be steered, and tell ${Nm.control} nothing. Three, and they are ready to wake.` :
      `Everyone wearing a marker is asleep and played by ${Nm.control}.`],
    [Nm.watchers, `White figures sent by ${Nm.control}. Some step out of the crowd: ${Nm.control} takes the hands of someone it holds. Beat that ${Nm.watcher} and the person is left almost awake. They put people back to sleep. A dashed red line means a pistol is aimed at you. Dodge the bolt late to slow time.`],
    G.act >= 2 && ['Callers', `Pale amber ${Nm.watchers} hang back and raise an arm to call another. Stop the call or reach them first.`],
    G.act >= 3 && ['Bulwarks', `Big grey ${Nm.watchers} ignore light blows. Kick, palm or counter.`],
    ['The pistol', `Beat an armed ${Nm.watcher} to take it. {shoot} fires at the nearest ${Nm.watcher} in sight. ${Nm.control} hears every shot.`],
    ['Stand-ins', 'Hollow squares. Copies of people who got out. They report you on sight.'],
    G.stage >= 1 && ['Everyone else', 'People remember what they see and pass it on when they chat. Heads turn when you do something no one should be able to do.' +
      (G.stage >= 4 ? ` A raised hand means someone is telling ${Nm.control}. ${Nm.watchers} go where they were told you were, and lose you if nobody can see you for long enough. With More HUD info on, a dashed ring on the map is where ${Nm.control} thinks you are.` : '')],
    ['The Warden', 'Comes when the district is nearly lost.'],
    ['Drones', 'Only in the real world. Their light puts wanderers back to bed.' + (G.raids ? ' They raid the camp for people you freed.' : '')],
  ].filter(Boolean);
  const rescue = [];
  if (later) rescue.push(['FREEING SOMEONE'],
    ['01   Convince', `Talk to a sleeper. Their greeting gives away what holds them (Iris says it: comfort, fear, love or pride). The card counts three marks of doubt: ${Nm.words}, ${Nm.proof} and ${Nm.trust}. ${Nm.words}: make your case with the line that answers what they just said; another line for the same hold lands too, once they trust you a little; the rest answer something else. ${Nm.proof}: show them something wrong (if nothing is in sight, ask them to walk with you to it). ${Nm.trust}: chat and coins, up to 30. A wrong line costs patience; out of patience they stop listening for ${ESC.shut}s, though small talk and coins still reach them.`],
    ['02   Wake', `Hold still beside them. ${Nm.control} hears it, and the menu says how many ${Nm.watchers} will come. A blow in the first half breaks it off; past halfway it holds.`],
    ['03   Defend', `Keep the ${Nm.watchers} off them. A ${Nm.watcher} that reaches them takes hold: in ${ESC.grab}s they are put back, and only a blow on that ${Nm.watcher} frees them (walking away does not). Knocked down in a defence, you get up where you fell after ${ESC.koGrace}s; only a grab that runs its course puts them back meanwhile. Put back to sleep, they keep two marks of doubt. If no ${Nm.watcher} touches them, it is a clean wake.`],
    ['04   Walk out', `Once steady they follow on their own; the line between you turns pale when they fall behind. Hold their hand and they keep your pace, and a ${Nm.watcher}'s first touch only knocks your hands apart (you cannot fight while holding). Hide them in a doorway for ${ESC.hide}s (once more after ${ESC.hideCd}s, at full count). Every ${ESC.linger}s inside (${ESC.lingerLate}s in the third act), another ${Nm.watcher} comes. Walk them into the green ring by the clock tower; from the second act ${Nm.control} holds the door, and they must stay in the ring for ${ESC.tower}s.`],
    [`${poss(Nm.max)} help`, `After the first rescue, meet ${Nm.max} at his ${Nm.console} (log out at the tower). From then on he offers ({offer}): a mask that keeps ${poss(Nm.control)} cameras off someone for a while (it slows its count and turns its eyes on you; it cools for a while after), a door a short walk from someone still far from the tower that goes all the way out (once per walk out, for them only), or, standing by them, a pull through a seam most of a street nearer.`],
    [`WHAT ${Up.control} DOES ABOUT YOU`],
    ['The count', `${Nm.control} stops the street and counts heads. Four times, everyone it holds turns to where it thinks you are. Be out of their sight each time, on a roof, round a corner or behind ${poss(Nm.max)} static, and it loses you completely. Be seen, and ${Nm.watchers} step out of the nearest people.`],
    ['A seam', `${Nm.max} finds a loose stitch across the district. Touch it before the clock runs out. The roofs are the short way. Each seam you pull makes the Warden arrive weaker.`]);
  if (later && G.stage === 4) rescue.push(CIVIC, ['Mood', CIVIC_MORE]);
  const camp = [['THE CAMP']];
  if (!G.freed.length) camp.push(['', 'Nobody is out yet. Everyone you free takes a job here.']);
  for (const role of SKILLS) {
    const who = G.freed.filter(r => r.role === role);
    if (who.length) camp.push([who.length + ' ' + role + (who.length > 1 ? 's' : ''),
      (role === 'fixer' && later ? `${poss(Nm.max)} ${Nm.hackTime} refills faster` : ROLE_DOES[role]) + ' · ' + who.map(r => r.name).join(', ')]);
  }
  const powers = [['YOUR POWERS'], ...basics, ['Roofs', pick('Stand at a wall, then hold {run} and move into it to climb. Keep {run} held', 'Stand at a wall, then hold {run} and move into it to climb. Keep {run} held', 'Stand at a wall, then push the stick past its ring ({run}) into it to climb. Keep it there') + ' and she leaps at the edge when there is a roof to land on: a gold ring shows where she will come down, and the edge she is heading for lights gold (pale white: no roof that way). A roof a storey or two higher, she catches its edge and pulls herself up. A tap of {dodge} leaps from anywhere. The parapet stops her: push into it for a moment to step off. ' + pick('Hold C as well (the walk) and she climbs down instead.', 'Push the stick only part way (a walk) and she climbs down instead.', 'Push only part way (a walk) and she climbs down instead.')]];
  const ranks = [focusHow(device.kind) + ' You need more than 15 to start.', 'Strike mid-dodge for a flying kick. Dodge into a wall for a wall kick. ' + pick('Holding {run} carries', 'Holding {run} carries', 'A run carries') + ' you over cars.',
    'Hold {strike} until the ticks fill, then release for a palm strike.', `Stop ({stop}) freezes every ${Nm.watcher} for four seconds.`, 'A touch wakes people instantly.'];
  ranks.forEach((t, i) => { powers.push([G.rank > i ? 'Yours' : 'Rank ' + (i + 1), t]); noted(powers, i + 1); });
  // Each power's row says whether Ruth has taught it (lessons-design §3.8): "Learned with Ruth · |||" or "Not yet learned".
  for (const k of ['Roofs', 'Strike', 'Dodge']) { const i = powers.findIndex(r => r[0] === k); if (i > 0) noted(powers, k, i); }
  if (tick) {
    const loom = [
      [`${Up.max} & HIS ${Up.scripts}`],
      [Nm.max, `Your operator, at the console in the Hall, watching your street. He calls out what you cannot see. Everything he does costs ${Nm.hackTime}, shown under his name, and ${Nm.hackTime} comes back slowly.`],
      ['{ask}', pick('', '', 'His hacks unfold beside the button. ') + `Ask him for a hack by its number: he does that hack, the one with the same number on his ${Nm.console}, at the best target near you (a camera with you in shot first). The list is below, under ${up(poss(Nm.max))} HACKS. His ${Nm.scripts} can add something to an answer (a freeze, some static), never swap it for another hack. A locked number says when it comes.`],
      ['{offer}', 'Take his offer. When he sees a chance he says so and it appears under his name with its price: ring the next street to send the hunt there, patch you up, hold a seam open, trip the Warden. It lasts nine seconds.'],
      ['Playing him', pick(`{tick} puts you on his line: Iris\'s street from above. {wren} brings you back from anywhere.`, `{tick} puts you on his line: Iris\'s street from above. {wren} brings you back from anywhere.`, `Tap ${Up.max} to be on his line, Iris\'s street from above; tap IRIS to come back.`) + ` Not with a ${Nm.watcher} on her, and not while the ${Nm.warden} is after her. While you are him she hides, but they keep looking, and he pulls you back if one gets close. Once you have met, {feedleave} stands him up in the Hall: carry tins to Iris\'s cot, mind the Drone (caught, he is silent for 45 seconds), and {watch} near the ${Nm.console} sits him back down.`],
      ['The console', pick(null, null, `By the lamp: {use} opens it. ${Cap.scripts} act on ${Nm.city} while you fight. A phone picks what each ${Nm.script} does from ready ones; a tablet or a computer can also write its own. ${Cap.hackTime} refills as you spend it. The menu can pause the ${Nm.scripts}.`)
        || `By the lamp. {use} to read and write short ${Nm.scripts} that act on ${Nm.city} while you fight. ${Cap.hackTime} refills as you spend it. As ${Nm.max}, {loom} pauses them.` + pick('', ` Writing a ${Nm.script} takes a keyboard.`)],
      ['The walls', pick(null, null, `Learn to write ${Nm.scripts} in BOOK. In WALL, knock to see how ${Nm.control} answers. Build a key that gives the same replies, then tap Break. Too much noise and ${Nm.control} traces you.`) || `${Nm.control} built five walls round itself. Knock on one from the console shell, work out its rule, write a key, and break it. Too much noise and ${Nm.control} traces you.`],
      ['Deep calls', `Behind the walls, three-digit numbers change what people are. Find the pattern and you can build your own powers, for Iris, the crew, ${Nm.max}, or against the ${Nm.watchers}.`],
    ];
    rescue.push(...loom, ...hackNotes());
  }
  if (G.realm === 'real') people.push(['The Hall', 'You cannot fight out here, and nobody will play for you.']);
  if (later && step) rescue[step][2] = true;
  powers.push(...camp);
  // Once Shades come for her, what they have learned about her is on its own page.
  // The camp has a page of its own once people live out here (src/camp.js): how it works, and how it stands today.
  const cp = G.camp && G.stage >= 4 && G.freed.length ? campNotes(pick('{camp} opens the camp panel', '{camp} opens the camp panel', 'The Camp button opens the camp panel')) : null;
  if (cp) camp.length = 1, camp.push(['', 'Everyone out here has a page of their own in these notes: THE CAMP.']);
  if (G.stage >= 3) return [powers, rescue, people, ...(cp ? [cp] : []), learnedNotes()];
  return [powers, rescue, people];
}

// The lesson's word under a power's row (src/mastery.js powerNote), when lessons are on and one teaches it.
function noted(rows, key, at = rows.length - 1) {
  const n = powerNote(key);
  if (n) rows.splice(at + 1, 0, ['', n]);
}

// Flow whole entries into columns at a readable size. Small windows
// can turn the page instead of shrinking every word to fit.
let activeStep = 0, onLessons = false;
export const lessonsPageShown = () => onLessons;
function draw(c, w, h) {
  const real = G.realm === 'real', paper = real ? DARK : '#f7eed9', ink = real ? ICE : INK;
  const red = real ? MUTED : RUST, rule = real ? '#445159' : '#bcb49f';
  const margin = Math.round(w*.039), gap = 42, usable = w - 2*margin;
  const touch = onTouch(), small = h < 540, count = w >= (touch ? 700 : 970) ? 2 : 1, cw = (usable-gap*(count-1))/count;
  const size = small ? 14 : 16, lh = fit(size)+5, top = small ? 82 : 111, floor = h-(touch ? Math.max(44, Math.max(44, tapUnits()) + 18) : 56);      // (a phone's foot holds the page-turn buttons under the rule)
  const columns = [[]];
  let y = top;
  for (const group of contents(activeStep)) {
    let heading = '';
    for (const [key,body,current,hue] of group) {
      if (body === undefined) { heading = key; continue; }
      font(c,size,700);
      const indent = key ? measure(c,key)+11 : 0;
      const lines = wrap(c,body,cw-indent,size,400);
      const height = lines.length*lh + 12;
      if (y + height + (heading ? 33 : 0) > floor && y > top) {
        columns.push([]); y = top;
      }
      if (heading) {
        columns.at(-1).push({heading,y});
        y += 33; heading = '';
      }
      columns.at(-1).push({key,lines,indent,y,current,hue});
      y += height;
    }
  }
  // The LESSONS page comes first once a lesson has been met (src/ui/lessons-page.js draws it, over this paper).
  const lp = pageOn() ? 1 : 0;
  const pages = Math.ceil(columns.length/count) + lp;
  notePages = pages;
  const page = ((G.notesPage || 0)%pages+pages)%pages;
  G.notesPage = page;
  onLessons = !!lp && page === 0;
  rect(c,0,0,w,h,paper);
  const head = small ? 30 : 43;
  tally(c,margin+3,head,5,5,red,6,28);
  text(c,'Field notes',margin+46,head,small ? 28 : 36,ink,300);
  if (!touch) label(c,real ? 'THE HALL' : `${Up.city}   /   ${Up.district}`,w-margin,head,ink,'right',300,12);
  const edge = top-27;
  line(c,margin,edge,w-margin,edge,ink);
  for (let i=0;i<=120;i++) rect(c,margin+usable*i/120,edge,1,i%5 ? -4 : -10,i%30 ? rule : red);
  rect(c,margin+usable*page/pages,edge-3,usable/pages,3,red);

  for (let i=0;i<count && !onLessons;i++) {
    const column = columns[(page-lp)*count+i], x = margin+i*(cw+gap);
    if (!column) break;
    if (i) line(c,x-gap/2,top-7,x-gap/2,floor-6,rule);
    for (const row of column) {
      if (row.heading) { label(c,row.heading,x,row.y,red,'left',cw,14); continue; }
      if (row.current) rect(c,x-9,row.y-size/2,3,size,red);
      if (row.key) text(c,row.key,x,row.y,size,row.hue ? row.hue[real ? 0 : 1] : row.current || row.key.startsWith('Rank') ? red : ink,700);
      row.lines.forEach((str,j)=>text(c,str,x+row.indent,row.y+j*lh,size,ink,400,'left',cw-row.indent));
    }
  }
  line(c,margin,floor+6,w-margin,floor+6,rule);
  if (touch) { label(c,pages > 1 ? pad(page+1)+'  /  '+pad(pages)+'     TAP ‹ ›  OR SWIPE TO TURN THE PAGE' : '01  /  01',margin,h-20,red,'left',w-2*margin-2*Math.max(44, tapUnits())-20,13); return; }
  label(c,pages > 1 ? pick('←   '+pad(page+1)+'  /  '+pad(pages)+'   →', '{page}   '+pad(page+1)+'  /  '+pad(pages))+'     TURN PAGE' : '01  /  01',margin,h-25,red);
  label(c,'{SETTINGS}   SETTINGS          {CLOSE}   TO CLOSE',w-margin,h-25,ink,'right');
}

export function reference(c, w, h, scale, create, step) {
  activeStep = step;
  const key = (G.notesPage || 0) + '/' + step + '/' + G.stage + '/' + G.act + '/' + G.rank + '/' + G.realm + '/' + G.woken + '/' +
    G.clues.length + '/' + G.dreamed + '/' + G.op.unlocked + '/' + G.calm + '/' + G.is3d + '/' + device.epoch + '/' + getSetting('holdFocus') + '/' + !!G.raids + '/' + MODEL.ready + MODEL.on + '/' + HALL.version + '/' + campKey() + '/' + masteryKey();
  // The page reaches the glass even where a notch keeps the writing in.
  rect(c, -safe.l, -safe.t, w + safe.l + safe.r, h + safe.t + safe.b, G.realm === 'real' ? DARK : '#f7eed9');
  sheet(c, w, h, scale, key, draw, create);
  if (onLessons) drawLessonsPage(c, w, h);           // chosen from: drawn every frame, over the cached paper
  if (!onTouch()) return;
  // For a finger: two buttons in the corner, and the edges of the page turn it.
  const real = G.realm === 'real', ink = real ? ICE : INK, margin = Math.round(w * .039), y = h < 540 ? 30 : 43, R = w - margin;
  const by = y - 4;                                // clear of the ruled line under the heading
  c.strokeStyle = ink; c.lineWidth = 1.5; c.strokeRect(R - 38, by - 17, 38, 34); drawIcon(c, 'TX', R - 19, by, 12, ink);
  zone(c, R - 46, 0, 58, by + 30, { key: 'close', tap() { pressed.add('Escape'); } });
  c.strokeRect(R - 160, by - 17, 110, 34); label(c, 'SETTINGS', R - 105, by + 1, ink, 'center', 100, 13);
  zone(c, R - 168, 0, 122, by + 30, { key: 'settings', tap() { openSettings('notes'); } });
  // The page turns, drawn (Batch H stream C: the footer said swipe, and the page's edges took a tap, but nothing on the
  // page showed it): ‹ and › in the bottom corner, 44 CSS px or more each.
  if (notePages > 1) {
    const T = Math.max(44, tapUnits()), yb = h - 8 - T;
    [['pagePrev', R - 2 * T - 10, 'PageUp', -1], ['pageNext', R - T, 'PageDown', 1]].forEach(([key, x, code, dir]) => {
      c.strokeRect(x + 4, yb + 4, T - 8, T - 8);
      c.beginPath(); c.moveTo(x + T / 2 - dir * 5, yb + T / 2 - 9); c.lineTo(x + T / 2 + dir * 5, yb + T / 2); c.lineTo(x + T / 2 - dir * 5, yb + T / 2 + 9);
      c.lineWidth = 2.2; c.stroke(); c.lineWidth = 1.5;
      zone(c, x, yb, T, T, { key, tap() { pressed.add(code); } });
    });
  }
}

// Argus's own hacks (src/hacks.js), with the numbers they really use. A hack he does not have yet says when he gets it.
function hackNotes() {
  const H = HACKS, has = id => unlocked(id), when = id => has(id) ? '' : ' Locked: ' + (H[id].herFrom || H[id].from) + '.';
  const price = id => `${H[id].cost} ${Nm.hackTime}, +${H[id].trace} trace, ${H[id].cool}s to cool.`;
  // One list, one number per hack, the same from either side (src/hacks.js ORDER): {askN} and {hackN} are one key.
  const row = (id, does) => [`{ask${H[id].n}}   ${up(H[id].label)}`, does + ' ' + price(id) + when(id)];
  return [
    [`${up(poss(Nm.max))} HACKS`],
    ['One list', `Six hacks, numbered in the order he gets them. The number is the same whoever presses it: as Iris it asks him for that hack, as ${Nm.max} on the street feed it fires it.`],
    row('cam', `${Nm.control} keeps cameras on the corners. Each sweeps its junction and reports Iris if it holds her for a moment; in a count, it counts her. Looped, it sees nothing for ${H.cam.lasts}s.`),
    row('door', `Opens a building for Iris alone for ${H.door.lasts}s: {use} at either door and she steps out of the far one. ${poss(Nm.control)} people find it locked.`),
    row('traffic', `Jams a junction for ${H.traffic.lasts}s: every car near it stops dead and he writes more into the crossing. ${Nm.watchers} climb through at half pace; Iris goes over the bonnets.`),
    row('notice', `Rewrites one of ${poss(Nm.control)} notices where there is something to change: a curfew lifts, a watched street stops asking.`),
    row('mask', `Takes someone you woke off ${poss(Nm.control)} cameras for ${H.mask.lasts}s; it looks harder for you instead.`),
    row('exit', `Turns a door a short walk from someone you woke into a way all the way out, for ${H.exit.lasts}s, once per walk out.`),
    ['Street feed', pick(`{tick} to play ${Nm.max}: he sits down at his console and is straight on the street feed, Iris\'s block from above. `, `{tick} to play ${Nm.max}: he sits down at his console and is straight on the street feed, Iris\'s block from above. `, `Tap ${Up.max}: he sits down at his console and is straight on the street feed, Iris\'s block from above. `)
      + 'Everything within his reach of her is bracketed. {pan} looks along the street, {hackgo} hacks the lit target, {hacks} picks a hack by number, {hackcycle} steps through targets, {scripts} opens his scripts, {feedleave} stands him up ({watch} near the console sits him back down), {wren} goes back to Iris.'],
    ['Trace', `Each hack is a short upload. A ${Nm.watcher} watching the target adds ${HK.noticed} more trace and points ${Nm.control} at it; a ${Nm.watcher} standing on it bounces the upload. At ${HK.hot} trace ${Nm.control} turns to the street he worked in and the Warden comes on faster. At 100 his line is cut and ${Nm.watchers} come for Iris.`],
  ];
}
