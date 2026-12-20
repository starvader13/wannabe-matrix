// Pick each resident's clothes once. A stand-in and an ally inherit the same name.
const DYES = [
  ['#b8353a', '#322c41'], ['#327e89', '#3b3a4b'], ['#8c69ae', '#363053'], ['#397559', '#a6957e'],
  ['#f0b57e', '#523b39'], ['#557dc2', '#303841'], ['#b95880', '#694938'], ['#e8dfbe', '#535362'],
  ['#723851', '#957963'], ['#8dbd98', '#524a3f'], ['#263a5d', '#a29a91'], ['#db796c', '#374452'],
  ['#a3944b', '#403a35'], ['#88bdcd', '#4c4659'],
];
const HAIR = ['#30232a', '#422a21', '#aa7650', '#603427', '#211c21', '#927264', '#635653'];
const SKIN = ['#ffecdf', '#d89874', '#f5c29c', '#e8b38f', '#bb785d', '#f7cbad'];
const looks = new Map();
// The six authored sleepers are dressed by hand, in colours no one else wears, so each one is known on sight
// (src/script/rescues.js).
const OWN = {
  Cass: { model: 'res2', top: '#c8553d', pants: '#374452' },
  Nico: { model: 'res1', top: '#efe6cf', pants: '#535362', hair: '#422a21' },
  Ines: { model: 'res4', top: '#6d4a7a', pants: '#363053', hair: '#c9c4ba' },
  Bas: { model: 'res3', top: '#2f9e8f', pants: '#303841' },
  Elias: { model: 'res1', top: '#8a8577', pants: '#403a35', hair: '#635653' },
  Mira: { model: 'res2', top: '#9fb7c9', pants: '#4c4659', hair: '#211c21' },
};

// This salt gives all 30 current names distinct (body, dye) pairs; tests/people.test.mjs checks it.
export function nameHash(name) {
  let h = 54007;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  h = Math.imul(h ^ h >>> 16, 0x45d9f3b);
  return (h ^ h >>> 16) >>> 0;
}

export function identity(e) {
  if (e.kind === 'usher') return e.variant === 'caller' || e.variant === 'bulwark' ? e.variant : 'guard';
  if (e.kind === 'registrar') return 'keeper';
  if (e.kind === 'player') return 'wren';
  if (e.kind === 'oda') return 'oda';
  if (e.kind === 'tick') return 'tick';
  if (e.kin || e.name === 'Adrian') return 'sol';
  return e.name || 'resident';
}

export function appearance(e, hall = false) {
  const name = identity(e);
  let states = looks.get(name);
  if (!states) { states = []; looks.set(name, states); }
  const state = hall ? 3 : e.awake || e.kind === 'ally' ? 2 : e.cracked || e.doubt >= 3 ? 1 : 0;
  if (states[state]) return states[state];
  const h = nameHash(name), dye = Math.floor(h / 4) % DYES.length;
  const look = { name, hall, state, model: name, scale: 1, build: 1, head: 1, print: 0,
    top: '#ffffff', pants: '#ffffff', hair: '#30232a', skin: '#e7b998', extra: null };
  switch (name) {
    case 'wren': break;
    case 'sol':
      look.scale = 1.055; look.build = 1.07; look.hair = '#635a51'; break;
    case 'oda':
      look.scale = .976; look.hair = '#dbd6c9'; look.skin = '#bc8764'; break;
    case 'tick':
      look.model = 'res4'; look.extra = name; look.top = '#369f9e'; look.pants = '#3a5058';
      look.print = 5; look.hair = '#412f31'; look.scale = 1.035; look.build = .95; break;
    case 'guard': case 'caller': case 'bulwark': case 'keeper':
      look.model = 'guard'; look.extra = name === 'guard' ? null : name;
      look.scale = name === 'keeper' ? 1.32 : name === 'bulwark' ? 1.2 : 1.06;
      look.build = name === 'keeper' ? 1.09 : name === 'bulwark' ? 1.14 : 1;
      if (name === 'caller') { look.top = '#ffc34b'; look.pants = '#edbd6b'; }
      if (name === 'bulwark') { look.top = '#889baa'; look.pants = '#54616c'; }
      if (name === 'keeper') { look.top = '#1c2740'; look.pants = '#141932'; }
      break;
    default:
      look.resident = true;
      look.model = 'res' + (1 + h % 4);
      [look.top, look.pants] = DYES[dye];
      look.print = 1 + (h >>> 14) % 5;
      look.hair = HAIR[(h >>> 8) % HAIR.length];
      look.skin = SKIN[(h >>> 11) % SKIN.length];
      look.scale = .928 + .01 * (h >>> 28);
      look.build = .91 + .014 * ((h >>> 19) & 15);
      look.head = .968 + .01 * ((h >>> 23) & 7);
      if (OWN[name]) Object.assign(look, OWN[name]);
  }
  if (hall) look.build *= .90;
  states[state] = look;
  return look;
}

// Keep future keyed translations and stretches. Only discard baked constants.
export function keepTrack(track) {
  if (track.name.endsWith('.scale')) return !track.values.every(v => Math.abs(v - 1) < .00002);
  if (!track.name.endsWith('.position') || /hips\.position$/i.test(track.name)) return true;
  return !track.values.every((v, i, a) => Math.abs(v - a[i % 3]) < .001);
}

// k: the quality level's share of the usual distance (1 on high).
export function distant(distanceSq, far, hero, k = 1) {
  const limit = (hero ? 14 : 7.5) * k + (far ? -.7 : .7);
  return distanceSq > limit * limit;
}
