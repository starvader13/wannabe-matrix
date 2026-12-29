// Sound: recorded effects (assets/audio, Kenney, CC0), placed by distance from Iris,
// plus a city that hums, cars that pass, and music that follows what is happening — all made here.
import { urlParam } from './env.js';
import { loadAsset } from './assets.js';
import { G } from './state.js';
import { getSetting } from './settings.js';

let ac = null, master, sfxBus, ambBus, musBus, comp, slowLP, slowWas = false;
const BUF = {};                                   // name -> [AudioBuffer]
const SETS = {
  punch: ['impactPunch_medium_000', 'impactPunch_medium_001', 'impactPunch_medium_002', 'impactPunch_medium_003', 'impactPunch_medium_004'],
  punchHeavy: ['impactPunch_heavy_000', 'impactPunch_heavy_001', 'impactPunch_heavy_002', 'impactPunch_heavy_003', 'impactPunch_heavy_004'],
  thud: ['impactSoft_heavy_000', 'impactSoft_heavy_001', 'impactSoft_heavy_002', 'impactSoft_heavy_003', 'impactSoft_heavy_004'],
  soft: ['impactSoft_medium_000', 'impactSoft_medium_001', 'impactSoft_medium_002', 'impactSoft_medium_003', 'impactSoft_medium_004'],
  stepStone: ['footstep_concrete_000', 'footstep_concrete_001', 'footstep_concrete_002', 'footstep_concrete_003', 'footstep_concrete_004'],
  stepGrass: ['footstep_grass_000', 'footstep_grass_001', 'footstep_grass_002', 'footstep_grass_003', 'footstep_grass_004'],
  cloth: ['cloth1', 'cloth2', 'cloth3', 'cloth4'],
  glitch: ['glitch_001', 'glitch_002', 'glitch_003', 'glitch_004'],
  tick: ['tick_001', 'tick_002', 'tick_004'],
  select: ['select_001', 'select_002', 'select_003'],
  confirm: ['confirmation_001', 'confirmation_002', 'confirmation_003', 'confirmation_004'],
  error: ['error_004', 'error_006'],
  coins: ['handleCoins', 'handleCoins2'],
  metal: ['impactMetal_light_000', 'impactMetal_light_001', 'impactMetal_light_002'],
  door: ['doorOpen_1', 'doorOpen_2'],
  up: ['maximize_003', 'maximize_006'],
};

// Ask for the sound back whenever it is not running. A phone stops it for more than one reason: 'suspended' until
// the first touch, and on iOS 'interrupted' after a call, Siri, or a spell in the background. Either way the answer
// is the same, and it may be refused until the next touch, so every touch asks again (src/touch.js).
function wake() {
  if (!ac || ac.state === 'running' || ac.state === 'closed') return;
  try { const r = ac.resume(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* not yet: the next touch asks again */ }
}
function sleep() { if (ac && ac.state === 'running') try { const r = ac.suspend(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* it stays on */ } }
// A long, untouched pause rests the sound too (src/main.js); any key or touch brings it back.
let resting = false;
export function restAudio(on) {
  if (on === resting) return;
  resting = on;
  if (on) sleep(); else if (typeof document === 'undefined' || !document.hidden) wake();
}
let watching = false, early = null;
// Opening the sound card is slow the first time (a quarter of a second on a Mac), and the first key press is the moment
// a new game starts. So the context is made while the loading bar is up, asleep (a browser will not let it play before
// a touch or a key), and initAudio only wakes it and wires it up. Nothing else sees it until then.
export function prepareAudio() {
  if (ac || early || typeof window === 'undefined') return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try { early = new AC(); } catch (e) { early = null; }
}
export function initAudio() {
  if (ac) { wake(); return; }
  try { ac = early || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; return; }
  early = null;
  wake();                                          // inside the very touch that made it: iOS gives no second chance if that touch is cancelled
  if (!watching && typeof document !== 'undefined' && document.addEventListener) {
    watching = true;
    // Back from another app or a call: ask at once, and again when the system says the state changed.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
    if (typeof addEventListener === 'function') { addEventListener('pageshow', wake); addEventListener('focus', wake); }
  }
  comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
  // Muted captures should still exercise mixing, even after a tab switch.
  muted = urlParam('mute') !== null;
  master = ac.createGain(); master.gain.value = mix().master;
  sfxBus = ac.createGain(); ambBus = ac.createGain(); musBus = ac.createGain();
  sfxBus.gain.value = mix().sfx; ambBus.gain.value = 0; musBus.gain.value = 0;
  // Bullet time runs everything through this: wide open normally, closed down to a muffled thud when time slows.
  slowLP = ac.createBiquadFilter(); slowLP.type = 'lowpass'; slowLP.frequency.value = 20000; slowLP.Q.value = 0.9;
  sfxBus.connect(comp); ambBus.connect(comp); musBus.connect(comp); comp.connect(slowLP).connect(master).connect(ac.destination);
  for (const list of Object.values(SETS)) for (const n of list) {
    if (BUF[n]) continue;
    BUF[n] = null;
    loadAsset(`assets/audio/${n}.ogg`, async url => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(url);
      return ac.decodeAudioData(await r.arrayBuffer());
    }).then(d => { BUF[n] = d; }, () => {});
  }
  startAmbience(); startMusic();
  // A hidden tab stops the frames that drive the wind and the engines, so their loops would hang on.
  // Fade everything out while the page is away and bring it back on return.
  // Once faded, the sound card is let go altogether (a running context keeps the audio thread busy for silence);
  // wake() asks for it back on return.
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
    if (ac) master.gain.setTargetAtTime(document.hidden ? 0 : mix().master, ac.currentTime, 0.05);
    if (document.hidden) setTimeout(() => { if (document.hidden) sleep(); }, 300);
  });
}

/* ---------- the player's volumes (Settings › SOUND) ---------- */

// Master over everything; Music over the chords and the fight's pulse; Effects over every other sound (blows, steps,
// the street's own hum). Read from the settings each time, so a slider moved in the menu is heard at once (applyVolumes).
let muted = false;
export const MIX = { master: 0.9, sfx: 0.9 };
export function mix(get = getSetting, mute = muted) {
  const vm = mute ? 0 : get('volMaster');
  return { master: MIX.master * vm, sfx: MIX.sfx * get('volEffects'), fx: get('volEffects'), music: get('volMusic') };
}
// Now, not at the next frame: the menu pauses the frames that drive updateAudio.
export function applyVolumes() {
  if (!ac || !master) return;
  const m = mix(), now = ac.currentTime, lv = busLevels(G);
  if (!(typeof document !== 'undefined' && document.hidden)) master.gain.setTargetAtTime(m.master, now, 0.03);
  sfxBus.gain.setTargetAtTime(m.sfx, now, 0.03);
  ambBus.gain.setTargetAtTime(lv.amb * m.fx, now, 0.03); musBus.gain.setTargetAtTime(lv.mus * m.music, now, 0.03);
}

/* ---------- placing a sound ---------- */

// Volume and pan for a sound at map point (x, y), heard from Iris, facing the camera's way.
// Every placed sound is in the city: out of it, they are not heard at all.
export function place(at) {
  const p = G.player;
  if (at && G.realm !== 'sim') return { vol: 0, pan: 0 };
  if (!at || !p) return { vol: 1, pan: 0 };
  const dx = at.x - p.x, dy = at.y - p.y, d = Math.hypot(dx, dy);
  const vol = 1 / (1 + Math.max(0, d - 60) / 140);
  const yaw = G.camYaw || 0, right = -Math.sin(yaw) * dx + Math.cos(yaw) * dy;      // + is to the camera's right
  return { vol, pan: Math.max(-0.8, Math.min(0.8, right / 400)) };              // and + pan is the right ear
}

function play(set, { vol = 1, rate = 1, at = null, delay = 0, bus = sfxBus } = {}) {
  const list = SETS[set].map(n => BUF[n]).filter(Boolean);
  if (!list.length) return false;
  const pl = place(at);
  const s = ac.createBufferSource(), g = ac.createGain(), pn = ac.createStereoPanner();
  s.buffer = list[Math.floor(Math.random() * list.length)];
  s.playbackRate.value = rate * (0.94 + Math.random() * 0.12) * (G.slow ? 0.55 : 1);       // in bullet time every sound is slow and deep
  g.gain.value = vol * pl.vol; pn.pan.value = pl.pan;
  s.connect(g).connect(pn).connect(bus);
  s.start(ac.currentTime + delay);
  return true;
}

// Where the tell's ping sits: the attacker's side, at no less than TELL_FLOOR of full volume.
export const TELL_FLOOR = 0.75;
export function tellPan(at) { const pl = place(at); return { pan: pl.pan, vol: Math.max(TELL_FLOOR, pl.vol) }; }
function tone(f0, f1, dur, type = 'sine', vol = 0.15, delay = 0, bus = sfxBus, pl = null) {
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + delay;
  if (pl) { vol *= pl.vol; if (pl.pan && ac.createStereoPanner) { const pn = ac.createStereoPanner(); pn.pan.value = pl.pan; pn.connect(bus); bus = pn; } }
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t); o.stop(t + dur + 0.05);
}

let noiseBuf = null;
function noiseSrc() {
  if (!noiseBuf) {
    const n = ac.sampleRate * 2; noiseBuf = ac.createBuffer(1, n, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); let b = 0;
    for (let i = 0; i < n; i++) { b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = b * 3.5; }    // brown: deep and soft
  }
  const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s;
}
function hiss(dur, vol, freq, q = 1) {
  const s = noiseSrc(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(sfxBus); s.start(t); s.stop(t + dur + 0.05);
}

// A short rush of air that falls in pitch, placed where the thing passing her is.
function sweep(at, vol) {
  const s = noiseSrc(), f = ac.createBiquadFilter(), g = ac.createGain(), pn = ac.createStereoPanner(), t = ac.currentTime, pl = place(at);
  f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(450, t + 0.135);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * pl.vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  pn.pan.value = pl.pan;
  s.connect(f).connect(g).connect(pn).connect(sfxBus); s.start(t, Math.random()); s.stop(t + 0.2);
}

// Wind while she sprints: one layer in front that rises with speed, and a lower one on each side that swells
// when a wall or a car is close on that side. Called every frame the town is drawn (held frames too).
let air = null;
export function rush(level, speed, left, right, atL, atR, held) {
  if (!ac || ac.state !== 'running') return;
  if (!air) {
    const layer = (freq, q, pan) => {
      const s = noiseSrc(), f = ac.createBiquadFilter(), g = ac.createGain(), pn = ac.createStereoPanner();
      f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; pn.pan.value = pan;
      s.connect(f).connect(g).connect(pn).connect(sfxBus); s.start(0, Math.random() * 1.5);
      return { f, g, pn };
    };
    air = { front: layer(900, 0.55, 0), l: layer(450, 0.9, -0.6), r: layer(450, 0.9, 0.6) };
  }
  const now = ac.currentTime, k = held ? 0 : 1;
  const go = (param, v, up) => param.setTargetAtTime(v, now, v > param.value ? up : held || G.slow ? .012 : 0.22 / 3);
  go(air.front.g.gain, 0.14 * level * k * (1 + 0.4 * Math.max(left, right)), 0.07 / 3);
  air.front.f.frequency.setTargetAtTime(700 + 750 * Math.min(1, Math.max(0, (speed - 2.5) / 2.7)), now, 0.1);
  go(air.l.g.gain, 0.09 * left * level * k, 0.045 / 3);
  go(air.r.g.gain, 0.09 * right * level * k, 0.045 / 3);
  air.l.pn.pan.setTargetAtTime(place(atL).pan > 0 ? 0.7 : -0.7, now, 0.05);
  air.r.pn.pan.setTargetAtTime(place(atR).pan > 0 ? 0.7 : -0.7, now, 0.05);
}

const ready = () => { if (!ac) return false; wake(); return true; };

/* ---------- the effects the game asks for ---------- */

export function sfx(name, at = null) {
  if (at && G.realm !== 'sim') return;              // a city sound, and nobody in the city to hear it
  if (!ready()) return;
  switch (name) {
    case 'hit': play('punch', { vol: 0.9, at }) || hiss(0.06, 0.3, 1700); fight(1); break;
    case 'heavy': play('punchHeavy', { vol: 1, at }) || hiss(0.1, 0.4, 900); tone(110, 45, 0.18, 'sine', 0.28); fight(1); break;
    case 'whoosh': play('cloth', { vol: 0.45, rate: 1.5, at }) || hiss(0.09, 0.1, 2600, 0.6); break;
    case 'dodge': play('cloth', { vol: 0.6, rate: 1.25 }); hiss(0.16, 0.12, 3000, 0.5); break;
    case 'burst': play('cloth', { vol: 0.3, rate: 1.4 }) || hiss(0.08, 0.05, 2600, 0.5); break;     // a run start: a dodge's sound, quieter
    case 'tick': play('tick', { vol: 0.5 }) || tone(1400, 1100, 0.03, 'square', 0.05); break;
    case 'toll': play('thud', { vol: 0.9, rate: 0.55 }); tone(196, 194, 1.8, 'triangle', 0.14); tone(98, 97, 2.4, 'sine', 0.2); tone(1250, 980, 0.05, 'square', 0.06); break;     // the clock, ticking once, heavily
    case 'perfect': tone(520, 1040, 0.25, 'triangle', 0.16); tone(780, 1560, 0.3, 'sine', 0.09); break;
    case 'wake': play('up', { vol: 0.5 }); tone(330, 660, 0.35, 'triangle', 0.14); tone(495, 990, 0.45, 'sine', 0.09); break;
    case 'glitch': play('glitch', { vol: 0.55 }) || tone(90, 900, 0.07, 'square', 0.07); break;
    case 'coin': play('coins', { vol: 0.6 }) || tone(880, 1320, 0.09, 'square', 0.06); break;
    case 'ko': play('thud', { vol: 1, at }); tone(300, 40, 0.7, 'sawtooth', 0.1); break;
    case 'ui': play('select', { vol: 0.45 }) || tone(660, 700, 0.04, 'sine', 0.07); break;
    case 'alarm': for (let i = 0; i < 3; i++) { tone(740, 520, 0.16, 'square', 0.06, i * 0.22); tone(370, 260, 0.16, 'sawtooth', 0.04, i * 0.22); } fight(1); break;
    case 'pip': play('confirm', { vol: 0.5 }) || tone(880, 900, 0.05, 'sine', 0.1); break;
    case 'clear': tone(523, 523, 0.14, 'triangle', 0.12); tone(659, 659, 0.14, 'triangle', 0.12, 0.13); tone(784, 1568, 0.4, 'triangle', 0.12, 0.26); break;
    case 'deny': play('error', { vol: 0.5 }) || tone(220, 150, 0.12, 'square', 0.07); break;
    case 'weave': hiss(0.12, 0.05, 4200, 2); tone(392, 587, 0.18, 'triangle', 0.09); tone(587, 880, 0.22, 'sine', 0.07, 0.12); break;
    case 'land': play('soft', { vol: 0.6, at }); break;
    case 'door': play('door', { vol: 0.6, at }); break;
    case 'shot': { const pl = place(at); play('metal', { vol: 0.7, rate: 1.6, at }); hiss(0.08, 0.25 * pl.vol, 2200, 0.7); break; }
    // A blow that lands in a held frame: a dull, deep thump; the one that drops a Shade, a boom with air behind it.
    case 'impact': tone(90, 40, 0.3, 'sine', 0.3); break;
    case 'impactBig': tone(70, 28, 0.9, 'sine', 0.45); hiss(0.6, 0.22, 500, 0.5); tone(1800, 600, 0.25, 'sine', 0.03); break;
    // A bolt stopping in the air: a ripple, like a finger on a wineglass.
    case 'stopBolt': tone(1320, 1240, 0.6, 'sine', 0.05); tone(660, 640, 0.8, 'triangle', 0.04); break;
    case 'bell': for (let i = 0; i < 4; i++) { const d = i * 1.05; tone(392, 390, 2.2, 'sine', 0.07, d); tone(784, 780, 1.4, 'sine', 0.035, d); tone(1176, 1170, 0.7, 'triangle', 0.02, d); tone(98, 97, 1.6, 'sine', 0.05, d); } break;     // the tower striking four (src/guide.js: the clock calls her over)
    case 'chime': tone(659, 659, 0.55, 'sine', 0.05); tone(523, 523, 0.8, 'sine', 0.05, 0.34); break;     // the loudspeakers: two soft notes, falling (src/civic.js)
    // Someone in the street, frightened: a sharp breath in and a cry cut short (a fight starting near them, src/agents.js scatter).
    case 'gasp': hiss(0.16, 0.1, 1500, 0.8); tone(640, 380, 0.24, 'sawtooth', 0.022); tone(960, 520, 0.18, 'triangle', 0.018, 0.03); break;
    // The glint's ping, from where the blow is coming (Batch H: off the screen it was the only warning, and it came from
    // nowhere). Panned, never quieter than three-quarters: it is a cue, not scenery.
    case 'tell': { const pn = tellPan(at); tone(2100, 2600, 0.07, 'sine', 0.06, 0, sfxBus, pn); tone(1050, 1300, 0.09, 'triangle', 0.04, 0, sfxBus, pn); break; }
    case 'landBig': play('thud', { vol: 0.9, at }); tone(80, 34, 0.45, 'sine', 0.32); hiss(0.25, 0.18, 700, 0.6); break;
    // The street: a hand on a bonnet, a body into a door, a windscreen going, a car losing patience.
    case 'crash': play('thud', { vol: 0.9, rate: 0.91 }); tone(112, 44, 0.19, 'sine', 0.22); break;
    case 'bump': play('thud', { vol: 0.36, rate: 1.4 }); break;
    case 'bonnet': play('thud', { vol: 0.5, rate: 1.5, at }); tone(150, 85, 0.16, 'triangle', 0.14); break;
    case 'crunch': play('metal', { vol: 1, rate: 0.6, at }); play('thud', { vol: 0.8, rate: 0.9, at }); hiss(0.22, 0.28, 1500, 0.6); tone(95, 42, 0.3, 'sawtooth', 0.1); break;
    case 'glass': hiss(0.5, 0.3, 6200, 0.8); for (let i = 0; i < 7; i++) tone(2400 + Math.random() * 3200, 1900 + Math.random() * 1500, 0.1 + Math.random() * 0.16, 'sine', 0.035, i * 0.045 + Math.random() * 0.05); play('metal', { vol: 0.5, rate: 2, at }); break;
    case 'spray': hiss(2.6, 0.16, 2600, 0.5); hiss(0.4, 0.3, 900, 0.6); break;
    case 'horn': tone(392, 388, 0.32, 'sawtooth', 0.035); tone(494, 489, 0.32, 'sawtooth', 0.03); break;
    // Shift goes down: a snap of cloth and a breath of air.
    case 'launch': play('cloth', { vol: 0.22, rate: 1.3 }); hiss(0.09, 0.06, 2400, 0.6); break;
    // A car or a Shade going past her shoulder at a sprint.
    case 'pass': sweep(at, 0.22); play('cloth', { vol: 0.1, rate: 0.95, at }); break;
    case 'clink': play('metal', { vol: 0.35, rate: 2.4, at }) || tone(2400, 2100, 0.06, 'square', 0.03); break;
  }
}

// A footstep, on stone or grass, from whoever is walking at (x, y). Iris's own are a little louder.
export function step(grass, at, mine, sprint = 0) {
  if (G.realm !== 'sim' || !ready()) return;
  const roof = mine && at?.roof;
  const vol = mine ? .32 + (roof ? -.035 : .065)*sprint : .14;
  const rate = mine ? 1 + (roof ? .12 : .045)*sprint : 1.08;
  play(grass ? 'stepGrass' : 'stepStone', { vol, at: mine ? null : at, rate });
  // Give the sole a short low impact on the same attack as the recording.
  if (sprint > .3 && !G.slow) tone(roof ? 154 : 126,62,.079,'sine',.071*sprint);
}

// Lethe's last words in the gap, one at a time, each lower and slower than the last: a voice running down. A glitch
// recording played slower and slower, under a falling two-note tone. Pure numbers in lateVoice, for tests.
export const lateVoice = (i, n = 3) => { const k = n > 1 ? i / (n - 1) : 0; return { rate: 1 - 0.38 * k, freq: 330 * 2 ** (-7 * k / 12), dur: 0.45 + 0.5 * k }; };
export function lateWord(i, n) {
  if (!ac) return;                                 // muted or no sound yet: nothing to do
  const v = lateVoice(i, n);
  play('glitch', { vol: 0.16, rate: v.rate });
  tone(v.freq, v.freq * 0.82, v.dur, 'triangle', 0.05);
  tone(v.freq / 2, v.freq * 0.4, v.dur * 1.2, 'sine', 0.06);
}

/* ---------- the city's hum, and the cars ---------- */

let amb = null;
function startAmbience() {
  const mk = (freq, q, vol, type = 'lowpass') => { const s = noiseSrc(), f = ac.createBiquadFilter(), g = ac.createGain(); f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol; s.connect(f).connect(g).connect(ambBus); s.start(); return g; };
  amb = {
    rumble: mk(180, 0.7, 0.55),                    // distant traffic
    air: mk(1400, 0.4, 0.05, 'bandpass'),          // wind between buildings
    hall: mk(90, 2, 0),                            // the Hall's cold machinery
    hallTone: null, cars: [], birdT: 2,
  };
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = 55; g.gain.value = 0; o.connect(g).connect(ambBus); o.start();
  amb.hallTone = g;
  // The crowd's murmur: voices too far off to make out. Noise through a vowel-shaped band, its loudness pulsing at the
  // pace of speech, three of them spread across the stereo field; louder the more people are near Iris (G.crowd).
  amb.walla = ac.createGain(); amb.walla.gain.value = 0; amb.walla.connect(ambBus);
  for (const [f, rate, pan] of [[520, 3.1, -0.5], [760, 4.3, 0.1], [1150, 3.7, 0.55]]) {
    const s = noiseSrc(), bp = ac.createBiquadFilter(), v = ac.createGain(), lfo = ac.createOscillator(), depth = ac.createGain(), pn = ac.createStereoPanner();
    bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 1.6;
    v.gain.value = 0.5; lfo.frequency.value = rate; depth.gain.value = 0.45; lfo.connect(depth).connect(v.gain); lfo.start();
    pn.pan.value = pan;
    s.connect(bp).connect(v).connect(pn).connect(amb.walla); s.start();
  }
  // The tower's hum: what is left when the street drops away at the choice. Straight to the mix, not through the
  // ambient bus, which is ducked at that moment. Two sines a hair apart, so it beats slowly.
  amb.hum = ac.createGain(); amb.hum.gain.value = 0; amb.hum.connect(comp);
  for (const f of [73.4, 73.9]) { const h = ac.createOscillator(); h.type = 'sine'; h.frequency.value = f; h.connect(amb.hum); h.start(); }
  for (let i = 0; i < 3; i++) {                    // engine voices for the three nearest cars
    const e = ac.createOscillator(), f = ac.createBiquadFilter(), eg = ac.createGain(), pn = ac.createStereoPanner();
    e.type = 'sawtooth'; e.frequency.value = 40; f.type = 'lowpass'; f.frequency.value = 260; eg.gain.value = 0;
    e.connect(f).connect(eg).connect(pn).connect(ambBus); e.start();
    amb.cars.push({ e, eg, pn, f });
  }
}

function bird() {
  const t = ac.currentTime, n = 2 + Math.floor(Math.random() * 4), base = 2400 + Math.random() * 1600;
  const pn = ac.createStereoPanner(); pn.pan.value = Math.random() * 1.6 - 0.8; pn.connect(ambBus);
  for (let i = 0; i < n; i++) {
    const o = ac.createOscillator(), g = ac.createGain(), s = t + i * 0.13;
    o.frequency.setValueAtTime(base, s); o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.4), s + 0.07);
    g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.025, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.1);
    o.connect(g).connect(pn); o.start(s); o.stop(s + 0.12);
  }
}

/* ---------- music: soft chords, and a pulse when there is a fight ---------- */

let mus = null, fightLv = 0;
const fight = k => { fightLv = Math.min(1, fightLv + 0.25 * k); };
const MOODS = {
  calm: [[261.6, 329.6, 392, 493.9], [220, 277.2, 329.6, 415.3], [174.6, 220, 261.6, 329.6], [196, 246.9, 293.7, 392]],   // warm, a little too perfect
  uneasy: [[220, 261.6, 329.6, 415.3], [207.7, 246.9, 311.1, 392], [174.6, 207.7, 261.6, 311.1], [164.8, 207.7, 246.9, 329.6]],
  hall: [[110, 130.8, 164.8], [103.8, 123.5, 155.6], [98, 116.5, 146.8], [92.5, 110, 138.6]],
};
function startMusic() {
  mus = { t: 0, i: 0, pulseT: 0 };
}
function chord(notes, dur) {
  const t = ac.currentTime;
  for (const f of notes) for (const det of [-4, 4]) {
    const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
    o.type = 'triangle'; o.frequency.value = f; o.detune.value = det;
    lp.type = 'lowpass'; lp.frequency.value = 1400;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.018, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.05);
    o.connect(lp).connect(g).connect(musBus); o.start(t); o.stop(t + dur * 1.1);
  }
}
function pulse(f) {
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(f * 2, t); o.frequency.exponentialRampToValueAtTime(f / 2, t + 0.18);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16 * fightLv, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  o.connect(g).connect(musBus); o.start(t); o.stop(t + 0.25);
}

/* ---------- every frame ---------- */

const S = 1 / 32;
// The clock-tower choice (src/story.js marks its pages with shot 'clock'): the street and the music drop away to
// the tower's hum, and come back when it is over. Pure, for tests.
export const hushed = g => g.dialog?.shot === 'clock';
export function busLevels(g) {
  const on = g.started && !g.over ? 1 : 0.35, h = hushed(g) ? 1 : 0;
  return { amb: on * (g.code ? 0.35 : 1) * (1 - 0.8 * h), mus: on * (g.code ? 0.5 : 0.9) * (1 - 0.85 * h), hum: 0.05 * h };
}
export function updateAudio(dt, cars = []) {
  if (!ac || !amb || ac.state !== 'running') return;
  const now = ac.currentTime, real = G.realm === 'real', p = G.player;
  const set = (param, v, k = 0.4) => param.setTargetAtTime(v, now, k);
  if (G.intro) { introSound(G.intro.sound || {}, set); return; }      // INTRO HOOK: the opening's own sparse mix (src/intro.js)
  const lv = busLevels(G), hush = hushed(G), m = mix();
  set(ambBus.gain, lv.amb * m.fx, hush ? 0.5 : 0.4); set(musBus.gain, lv.mus * m.music, hush ? 0.5 : 0.4); set(amb.hum.gain, lv.hum * m.fx, 0.6);
  set(sfxBus.gain, m.sfx, 0.05);
  // Bullet time: the world closes down to a low, slow roar, with a deep swell as it starts and a snap back as it ends.
  set(slowLP.frequency, G.slow ? 650 : 20000, G.slow ? 0.06 : 0.12);
  if (G.slow && !slowWas) { tone(70, 38, 1.4, 'sine', 0.35); hiss(0.9, 0.18, 400, 0.4); }
  if (!G.slow && slowWas) hiss(0.18, 0.2, 5200, 2);
  slowWas = !!G.slow;
  // City or Hall
  set(amb.rumble.gain, real ? 0 : 0.5 * (G.slow ? 0.35 : 1));
  set(amb.air.gain, real ? 0.02 : 0.05);
  set(amb.hall.gain, real ? 0.5 : 0); set(amb.hallTone.gain, real ? 0.03 : 0);
  set(amb.walla.gain, real || G.slow || !G.started ? 0 : 0.12 * Math.min(1, (G.crowd || 0) / 9), 0.8);
  if (!real && G.started && !G.slow && !hush) { amb.birdT -= dt; if (amb.birdT <= 0) { amb.birdT = 2 + Math.random() * 6; if ((G.stage || 0) < 4) bird(); } }
  // The three nearest cars, as engines that rise and fall as they pass
  const near = real || !p ? [] : cars.map(c => ({ c, d: Math.hypot(c.x - p.x, c.y - p.y) })).sort((a, b) => a.d - b.d).slice(0, 3);
  amb.cars.forEach((v, i) => {
    const n = near[i];
    if (!n) { set(v.eg.gain, 0, 0.2); return; }
    const sp = Math.abs(n.c.v || 0) * S, vol = 0.08 / (1 + (n.d / 110) ** 2) * (0.35 + Math.min(1, sp / 6));     // sp: tiles a second
    set(v.eg.gain, vol, 0.15); set(v.e.frequency, 34 + sp * 9, 0.2); set(v.f.frequency, 180 + sp * 60, 0.2);
    const pl = place(n.c); set(v.pn.pan, pl.pan, 0.1);
  });
  // Music
  fightLv = Math.max(0, fightLv - dt * 0.05);
  const hunted = G.ushers && G.ushers.some(u => u.alive && !u.leaving && u.target === p);
  if (hunted) fightLv = Math.max(fightLv, 0.55);
  mus.t -= dt;
  if (mus.t <= 0 && G.started && !G.over) {
    const mood = real ? MOODS.hall : (G.stage || 0) === 0 ? MOODS.calm : MOODS.uneasy, dur = real ? 7 : 5;
    chord(mood[mus.i % mood.length], dur); mus.i++; mus.t = dur * 0.92;
  }
  if (fightLv > 0.2 && !real) { mus.pulseT -= dt; if (mus.pulseT <= 0) { mus.pulseT = 0.48; pulse(55); } }
}

// INTRO HOOK (src/intro.js): the opening's sound, from the same voices as the game's. The street's hum (s.city, 0 to 1),
// cut hard to the Hall's cold machinery for its second and a half (s.hall), no music, no cars, no birds; and as the
// street goes quiet the hum is closed down, as bullet time closes it, until there is nothing at all. The player's
// volumes and mute hold (mix()). When it ends updateAudio takes every voice back where it belongs, gently.
function introSound(s, set) {
  const m = mix(), hall = !!s.hall, city = Math.max(0, Math.min(1, s.city ?? 1)), k = hall || s.cutT ? 0.015 : 0.12;
  set(ambBus.gain, (hall ? 1 : city) * m.fx, hall ? 0.015 : city < 0.05 ? 0.04 : 0.25);
  set(musBus.gain, 0, 0.3); set(amb.hum.gain, 0, 0.3); set(sfxBus.gain, m.sfx, 0.05);
  set(slowLP.frequency, hall ? 20000 : 500 + 19500 * city * city, 0.08);
  set(amb.rumble.gain, hall ? 0 : 0.5, k); set(amb.air.gain, hall ? 0.02 : 0.05, k);
  set(amb.hall.gain, hall ? 0.5 : 0, k); set(amb.hallTone.gain, hall ? 0.03 : 0, k);
  set(amb.walla.gain, hall ? 0 : 0.1 * city, k);
  for (const v of amb.cars) set(v.eg.gain, 0, 0.2);
  slowWas = false;
}

// For checking from the browser console: is sound running, and how many recordings have loaded.
// For tests: start again with no context.
export const _resetAudio = () => { ac = null; early = null; resting = false; };
export const audioStatus = () => ({ state: ac ? ac.state : 'off', loaded: Object.values(BUF).filter(Boolean).length, of: Object.keys(BUF).length, fight: +fightLv.toFixed(2) });
