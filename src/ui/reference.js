import { G, ROLE_DOES } from '../state.js';
import { CLUES } from '../story.js';
import { MODEL } from '../mind/model.js';
import { HALL, learnedNotes } from '../mind/learn.js';
import { device } from '../input.js';
import { pick } from '../prompts.js';
import { BONE, INK, RUST, ICE, DARK, MUTED, SERIF, pad, text, rect, line, label, tally, wrap, font, plate, measure } from './paint.js';

const sheet = plate();
const roles = ['forager', 'lookout', 'fighter', 'fixer'];

function contents(step) {
  const later = G.stage >= 4, tick = G.op.unlocked;
  const basics = [
    ['Move', pick(null, 'The left stick moves: a light push walks, a full push jogs. Hold {run} to run, or click the stick in once: it builds to a sprint and she goes over a bench or planter in her way. Sprinting spends her breath, the thin line under health. Empty, she jogs until some comes back. {look} turns the camera.') ||
      (G.is3d ? 'WASD moves. Hold Shift to run: it builds to a sprint and she goes over a bench or planter in her way. Sprinting spends her breath, the thin line under health. Empty, she jogs until some comes back. C walks. Click to steer, Esc to release. Wheel zooms. ← → turn.' :
      'WASD or arrows move. Hold Shift to run. Sprinting spends her breath, the thin line under health. C walks.')],
    ['Interact', '{use} to talk, eat, work or use. {tally} lets Tally play for you.'],
    ['Strike', pick('J or left click', '{strike}') + '. Three for a combo, five for a flurry ending in a kick. ' + pick('K or right click', '{kick}') + ' for a sweeping kick.'],
    ['Dodge', '{dodge}. When a Guard flashes, dodge late to slow time and get your breath back. {strike} counters for double damage.'],
    ...(G.is3d ? [['Street', 'Running with {run} takes her over a bench or planter. Cars too, from rank 2. {dodge} does the same on the spot. Cars stop bolts. {kick} beside a bin kicks it at a Guard.']] : []),
    ['Camera', '{calm} turns shake and impact flashes ' + pick('', 'and the rumble ') + (G.calm ? 'on again.' : 'off.')],
    ...(MODEL.ready && device.kind === 'keys' ? [['Minds', 'M ' + (MODEL.on ? 'stops a language model helping people talk and react. They think for themselves either way.' : 'lets a language model help people talk and react again.')]] : []),
  ];
  if (G.stage < 2) return [
    [['THINGS THAT DO NOT ADD UP'],
      ...G.clues.map((id, i) => [pad(i + 1), CLUES[id]]),
      ...(!G.clues.length ? [['', 'Nothing. It is a lovely afternoon. It always is.']] : []),
      ['', G.stage === 1 && !G.dreamed ? 'Something under the clock tower is humming.' :
        G.dreamed ? 'It was only a dream. Was it?' : 'Live your day. Talk to people. Go where you like.']],
    [['CONTROLS'], ...basics,
      ['Later', 'More moves come as you free people. {tick} lets you play Tick at the console and weave threads that watch your back.']],
  ].reverse();
  const people = [
    ['WHO IS WHO'],
    ['Tally', 'The assistant that runs Evergreen. Everyone asleep lives their own day, makes their own choices, remembers and gossips, and Tally is behind every one of them. Not cruel: keeping a promise.'],
    G.stage >= 2 && ["Tally's hold", 'Mostly it lets people be. When it looks for you, everyone it holds stops and turns at the same instant, then goes back to their day. One may speak in its voice. While its attention is high it stops whoever is nearest and makes them watch you.'],
    ['Sleepers', later ? 'Marks above a head show doubt: how far they have slipped out of Tally\'s hold. At two marks they no longer turn with the others, cannot be steered, and tell Tally nothing. Three, and they are ready to wake.' :
      'Everyone wearing a marker is asleep and played by Tally.'],
    ['Guards', 'White figures sent by Tally. Some step out of the crowd: Tally takes the hands of someone it holds. Beat that Guard and the person is left almost awake. They put people back to sleep. A dashed red line means a pistol is aimed at you. Dodge the bolt late to slow time.'],
    G.act >= 2 && ['Callers', 'Pale amber Guards hang back and raise an arm to call another. Stop the call or reach them first.'],
    G.act >= 3 && ['Bulwarks', 'Big grey Guards ignore light blows. Kick, palm or counter.'],
    ['The pistol', 'Beat an armed Guard to take it. {shoot} fires at the nearest Guard in sight. Tally hears every shot.'],
    ['Stand-ins', 'Hollow squares. Copies of people who got out. They report you on sight.'],
    G.stage >= 1 && ['Everyone else', 'People remember what they see and pass it on when they chat. Heads turn when you do something no one should be able to do.' +
      (G.stage >= 4 ? ' A raised hand means someone is telling Tally. Guards go where they were told you were, and lose you if nobody can see you for long enough. The dashed ring on the map is where Tally thinks you are.' : '')],
    ['The Keeper', 'Comes when the district is nearly lost.'],
    ['Drones', 'Only in the real world. Their light puts wanderers back to bed.' + (G.raids ? ' They raid the camp for people you freed.' : '')],
  ].filter(Boolean);
  const rescue = [];
  if (later) rescue.push(['FREEING SOMEONE'],
    ['01   Convince', 'Talk to a sleeper. Their greeting hints at what keeps them asleep. Answer that or point to something wrong nearby. Three marks of doubt convince them.'],
    ['02   Wake', 'It costs nothing and cannot fail. Tally hears it. The menu tells you how many Guards will come.'],
    ['03   Defend', 'Keep the Guards off them inside the ring. If no Guard touches them, it is a clean wake.'],
    ['04   Walk out', 'Once steady, they follow on their own. Walk them into the green ring by the clock tower before more Guards come.'],
    ['WHAT TALLY DOES ABOUT YOU'],
    ['The count', 'Tally stops the street and counts heads. Four times, everyone it holds turns to where it thinks you are. Be out of their sight each time, on a roof, round a corner or behind Tick\'s static, and it loses you completely. Be seen, and Guards step out of the nearest people.'],
    ['A seam', 'Tick finds a loose stitch across the district. Touch it before the clock runs out. The roofs are the short way. Each seam you pull makes the Keeper arrive weaker.']);
  const camp = [['THE CAMP']];
  if (!G.freed.length) camp.push(['', 'Nobody is out yet. Everyone you free takes a job here.']);
  for (const role of roles) {
    const who = G.freed.filter(r => r.role === role);
    if (who.length) camp.push([who.length + ' ' + role + (who.length > 1 ? 's' : ''),
      (role === 'fixer' && later ? "Tick's slack refills faster" : ROLE_DOES[role]) + ' · ' + who.map(r => r.name).join(', ')]);
  }
  const powers = [['YOUR POWERS'], ...basics, ['Roofs', 'Stand at a wall, then hold {run} and move into it to climb. Keep {run} held and she leaps at the edge when there is a roof to land on. {dodge} leaps from anywhere.']];
  const ranks = [pick('Q toggles Focus.', 'Hold {focus} for Focus, let go to end it.') + ' You need more than 15 to start.', 'Strike mid-dodge for a flying kick. Dodge into a wall for a wall kick. {run} carries you over cars.',
    'Hold {strike} until the ticks fill, then release for a palm strike.', 'Stop ({stop}) freezes every Guard for four seconds.', 'A touch wakes people instantly.'];
  ranks.forEach((t, i) => powers.push([G.rank > i ? 'Yours' : 'Rank ' + (i + 1), t]));
  if (tick) {
    const loom = [
      ['TICK & THE LOOM'],
      ['Tick', 'Your operator, at the console in the Hall, watching your street. He calls out what you cannot see. Everything he does costs slack, shown under his name, and slack comes back slowly.'],
      ['{ask}', 'Ask him. As his threads stand: {ask1} holds every Guard still, {ask2} fills Tally\'s eyes with static so nobody can report you, {ask3} opens your front door as a way out. The price of each is on the screen.'],
      ['{offer}', 'Take his offer. When he sees a chance he says so and it appears under his name with its price: ring the next street to send the hunt there, patch you up, hold a seam open, trip the Keeper. It lasts nine seconds.'],
      ['Playing him', '{tick} to be Tick, {wren} to return. Carry tins to Wren\'s cot. Mind the Drone: caught, he is silent for 45 seconds.'],
      ['The console', 'By the lamp. {use} to read and write short threads of Weft that act on Evergreen while you fight. Slack refills as you spend it. As Tick, {loom} pauses the loom.' + pick('', ' Writing a thread takes a keyboard.')],
      ['The walls', 'Tally built five walls round itself. Knock on one from the console shell, work out its rule, write a key, and break it. Too much noise and Tally traces you.'],
      ['Deep calls', 'Behind the walls, three-digit numbers change what people are. Find the pattern and you can build your own powers, for Wren, the crew, Tick, or against the Guards.'],
    ];
    rescue.push(...loom);
  }
  if (G.realm === 'real') people.push(['The Hall', 'You cannot fight out here, and nobody will play for you.']);
  if (later && step) rescue[step][2] = true;
  powers.push(...camp);
  // Once Guards come for her, what they have learned about her is on its own page.
  if (G.stage >= 3) return [powers, rescue, people, learnedNotes()];
  return [powers, rescue, people];
}

// Flow whole entries into columns at a readable size. Small windows
// can turn the page instead of shrinking every word to fit.
let activeStep = 0;
function draw(c, w, h) {
  const real = G.realm === 'real', paper = real ? DARK : '#f7eed9', ink = real ? ICE : INK;
  const red = real ? MUTED : RUST, rule = real ? '#445159' : '#bcb49f';
  const margin = Math.round(w*.039), gap = 42, usable = w - 2*margin;
  const small = h < 540, count = w >= 970 ? 2 : 1, cw = (usable-gap*(count-1))/count;
  const size = small ? 14 : 16, lh = size+5, top = small ? 82 : 111, floor = h-56;
  const columns = [[]];
  let y = top;
  for (const group of contents(activeStep)) {
    let heading = '';
    for (const [key,body,current] of group) {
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
      columns.at(-1).push({key,lines,indent,y,current});
      y += height;
    }
  }
  const pages = Math.ceil(columns.length/count);
  const page = ((G.notesPage || 0)%pages+pages)%pages;
  G.notesPage = page;
  rect(c,0,0,w,h,paper);
  const head = small ? 30 : 43;
  tally(c,margin+3,head,5,5,red,6,28);
  text(c,'Field notes',margin+46,head,small ? 28 : 36,ink,300);
  label(c,real ? 'THE HALL' : 'EVERGREEN   /   DISTRICT 01',w-margin,head,ink,'right',300,12);
  const edge = top-27;
  line(c,margin,edge,w-margin,edge,ink);
  for (let i=0;i<=120;i++) rect(c,margin+usable*i/120,edge,1,i%5 ? -4 : -10,i%30 ? rule : red);
  rect(c,margin+usable*page/pages,edge-3,usable/pages,3,red);

  for (let i=0;i<count;i++) {
    const column = columns[page*count+i], x = margin+i*(cw+gap);
    if (!column) break;
    if (i) line(c,x-gap/2,top-7,x-gap/2,floor-6,rule);
    for (const row of column) {
      if (row.heading) { label(c,row.heading,x,row.y,red,'left',cw,14); continue; }
      if (row.current) rect(c,x-9,row.y-size/2,3,size,red);
      if (row.key) text(c,row.key,x,row.y,size,row.current || row.key.startsWith('Rank') ? red : ink,700);
      row.lines.forEach((str,j)=>text(c,str,x+row.indent,row.y+j*lh,size,ink,400,'left',cw-row.indent));
    }
  }
  line(c,margin,floor+6,w-margin,floor+6,rule);
  label(c,pages > 1 ? pick('←   '+pad(page+1)+'  /  '+pad(pages)+'   →', '{page}   '+pad(page+1)+'  /  '+pad(pages))+'     TURN PAGE' : '01  /  01',margin,h-25,red);
  label(c,'{CLOSE}   TO CLOSE',w-margin,h-25,ink,'right');
}

export function reference(c, w, h, scale, create, step) {
  activeStep = step;
  const key = (G.notesPage || 0) + '/' + step + '/' + G.stage + '/' + G.act + '/' + G.rank + '/' + G.realm + '/' + G.woken + '/' +
    G.clues.length + '/' + G.dreamed + '/' + G.op.unlocked + '/' + G.calm + '/' + G.is3d + '/' + device.epoch + '/' + !!G.raids + '/' + MODEL.ready + MODEL.on + '/' + HALL.version;
  sheet(c, w, h, scale, key, draw, create);
}
