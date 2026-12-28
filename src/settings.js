// What the player has chosen, kept between visits in the browser's local storage: one key per setting, so an older
// visit's choices (padInvertY, padRumble, calmCamera) are still honoured. Each is read from storage once and kept in memory after that.
// name: [storage key, default, lowest, highest]. A setting with no range is a switch.
const TABLE = {
  mouseSens: ['lookMouse', 1, .3, 2.5], mouseInvert: ['mouseInvertY', false],
  padSens: ['lookPad', 1, .3, 2.5], padInvert: ['padInvertY', false],
  touchSens: ['lookTouch', 1, .3, 2.5], touchInvert: ['touchInvertY', false],
  vibrate: ['padRumble', true],                       // the pad's rumble and the phone's buzz are one switch (Settings › Game › Rumble at 0 is off); Calm camera leaves it alone
  rumble: ['padRumbleLevel', 1, 0, 1],
  padDead: ['padDeadZone', .15, .05, .3],               // a worn stick drifts: raise it (src/pad.js PAD.dead is the default)
  camDist: ['cameraDistance', 5.4, 3.3, 8.2],          // how far back the camera stands (src/camera.js ZOOM.stops)                // how hard the pad rumbles (src/pad.js PAD.rumble is 100%)
  touchSize: ['touchSize', 1, .9, 1.3], touchOpacity: ['touchOpacity', .8, .3, 1],
  hunger: ['campHunger', true],                         // the camp's tins and Iris's body (src/camp.js); off keeps the rest
  lefty: ['touchLefty', false], touchLabels: ['touchLabels', false],      // labels: keep the names under the buttons for good
  holdFocus: ['focusHold', false],                     // Hold Q for Focus (keyboard): off, Q switches it on and off (src/player.js)
  assistTiming: ['assistTiming', false],              // Timing assist (Settings › Play): the late-dodge window ×1.6 (src/player.js threatened) and lesson Watchers' wind-up ×2 (src/mind/fight.js); only here, off by default (no lesson offers it)
  assistSlow: ['assistSlow', false],                  // Slower world (Settings › Play): the City at four-fifths speed (src/mastery.js worldRate)
  volMaster: ['volMaster', 1, 0, 1], volMusic: ['volMusic', 0.8, 0, 1], volEffects: ['volEffects', 1, 0, 1],   // Settings › SOUND (src/audio.js mix)
  hudMore: ['hudMore', false],                         // More HUD info: every count, key and label back on screen (src/ui/instruments.js)
  shareData: ['shareData', true],                     // Share anonymous play data (Settings › PROGRESS): src/analytics.js sends nothing when off
  textSize: ['textSize', 1, 1, 1.3],                   // Text size (Settings › Game): 100, 115 or 130% for the small and middling HUD text (src/ui/paint.js fit)
};
const spare = new Map();                              // where there is no local storage (a private window, a test)
// (Node has a local storage of its own that only warns when touched; a test that wants one defines a plain one.)
const bare = typeof process !== 'undefined' && !!process.versions?.node;
const disk = () => { try { if (bare && !Object.getOwnPropertyDescriptor(globalThis, 'localStorage')?.value) return null; return globalThis.localStorage || null; } catch (e) { return null; } };
const read = key => { try { const d = disk(); return d ? d.getItem(key) : spare.get(key) ?? null; } catch (e) { return spare.get(key) ?? null; } };
const write = (key, v) => { spare.set(key, v); try { disk()?.setItem(key, v); } catch (e) { /* full, or not allowed */ } };

// Small things remembered beside the settings (which buttons the player has met, and how often used).
export const recall = key => read(key);
export const keep = (key, v) => write(key, String(v));
export const range = name => ({ min: TABLE[name][2], max: TABLE[name][3], def: TABLE[name][1] });
// Settings are asked for every frame (the layout, the camera drag), and the browser's storage is slow to ask. So
// each is read from it once and kept here; a change goes to both. Another tab changing one clears what is kept.
const kept = new Map();
export const forgetSettings = () => kept.clear();
if (typeof addEventListener === 'function') try { addEventListener('storage', forgetSettings); } catch (e) { /* no such event here */ }
function parse(name) {
  const [key, def, min, max] = TABLE[name], raw = read(key);
  if (raw == null || raw === '') return def;
  if (typeof def === 'boolean') return raw === '1' || raw === 'true';
  const v = Number(raw);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}
export function getSetting(name) {
  let v = kept.get(name);
  if (v === undefined) { v = parse(name); kept.set(name, v); }
  return v;
}
export function setSetting(name, value) {
  const [key, def, min, max] = TABLE[name];
  write(key, typeof def === 'boolean' ? (value ? '1' : '0') : String(Math.round(Math.min(max, Math.max(min, value)) * 100) / 100));
  kept.set(name, parse(name));
}
// How far the camera turns for the same hand movement on each device, and whether up is down.
export const lookScale = kind => getSetting(kind + 'Sens');
export const lookFlip = kind => getSetting(kind + 'Invert') ? -1 : 1;
export const SETTINGS = Object.keys(TABLE);
// More HUD info (Settings › Camera): the quiet screen's switch, asked for by every part of the HUD.
export const hudMore = () => !!getSetting('hudMore');
// How Focus is worked, in words, for whatever is in hand now: the field notes and the rank-1 banner say the same thing.
// keys: press (default) or hold (Settings › Hold Q for Focus); pad: the trigger is held; touch: the button switches.
export function focusHow(kind, what = 'Focus') {
  if (kind === 'pad') return `Hold {focus} for ${what}, let go to end it.`;
  if (kind === 'touch') return `Tap {focus} for ${what}, and tap it again to end it.`;
  return getSetting('holdFocus') ? `Hold {focus} for ${what}, let go to end it.` : `Press {focus} for ${what}, and press it again to end it.`;
}
// The FOCUS banner's last sentence, for the device in hand now (src/script/spine.js FOCUS_HOW: press, hold, tap).
export const focusWay = kind => kind === 'pad' || (kind === 'keys' && getSetting('holdFocus')) ? 'hold' : kind === 'touch' ? 'tap' : 'press';
