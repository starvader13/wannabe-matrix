// How good the picture is allowed to be, and how that is decided.
// Three fixed levels (low, medium, high) and Auto, which picks one from what the device says about itself and then
// keeps the frame rate by turning the picture's resolution down and up, and only as a last resort the level.
// Nothing here draws: render3d.js and the builders read settings() and listen with onQuality().
//
// The settings screen needs only this:   QUALITY_LEVELS, setQuality(level), getQuality()
// the frame rate:                        FRAME_RATES, setFrameRate(30 | 60 | 0), getFrameRate()   (0 is Unlimited)
// and the battery:                       SAVER_MODES, setSaver('auto' | 'on' | 'off'), getSaver(), saverOn()
// The main loop asks frameDue(now, idle) every display refresh; src/main.js tells it what the screen needs.

export const QUALITY_LEVELS = ['auto', 'low', 'medium', 'high'];
export const FRAME_RATES = [30, 60, 0], SAVER_MODES = ['auto', 'on', 'off'];
const TIERS = ['low', 'medium', 'high'], KEY = 'quality', CAP_KEY = 'fpsCap', RATE_KEY = 'frameRate', SAVER_KEY = 'batterySaver';

// Every lever, by level. High is the look the game was made with.
//   pixels, dprMax   the most pixels the 3D picture may have, and the most device pixels per CSS pixel
//   msaa             smooth edges from the canvas itself (decided when the page loads). Off on low, and off for Auto
//                    on iOS or any device short of memory (see settings()): a multisampled canvas costs several
//                    times its size in memory, and running out is how a phone loses the graphics context
//   shadow           the sun's shadow map: its size, how soft, how far from Iris it reaches (tiles), drawn every n frames
//   smallShadows     do roof clutter and car wheels throw shadows
//   fog              [near, far] in tiles; draw: how far away people are still drawn
//   aniso            texture sharpness at a slant
//   tex              the largest texture kept, for people and for the photographed surfaces; maps: which extra maps are kept
//   env              width of the sky light picture
//   leaves           share of each tree's leaves that are drawn
//   rooms            the little rooms behind the windows; clearcoat: the second shine on cars and enamel
//   people           shadow: how far away bodies still throw shadows; far: beyond this they move on every nth frame (skip)
export const PRESETS = {
  high: { pixels: 2.6e6, dprMax: 2, floor: 0.7, msaa: true, shadow: { size: 4096, soft: true, reach: 40, every: 1 }, smallShadows: true,
    fog: [45, 270], draw: 34, aniso: 8, tex: { people: 4096, surface: 1024, skyline: 128, maps: 'all' }, env: 2048, leaves: 1, rooms: true, clearcoat: true,
    people: { shadow: 24, far: 14, skip: 1, lod: 1 }, carDetail: 17 },
  medium: { pixels: 1.5e6, dprMax: 2, floor: 0.65, msaa: true, shadow: { size: 2048, soft: false, reach: 30, every: 1 }, smallShadows: false,
    fog: [42, 240], draw: 30, aniso: 8, tex: { people: 1024, surface: 1024, skyline: 128, maps: 'all' }, env: 1024, leaves: 0.8, rooms: true, clearcoat: true,
    people: { shadow: 16, far: 12, skip: 2, lod: 0.8 }, carDetail: 12 },
  low: { pixels: 1.0e6, dprMax: 1.5, floor: 0.6, msaa: false, shadow: { size: 1024, soft: false, reach: 22, every: 2 }, smallShadows: false,
    fog: [30, 170], draw: 24, aniso: 4, tex: { people: 512, surface: 512, skyline: 64, maps: 'normal' }, env: 512, leaves: 0.6, rooms: false, clearcoat: false,
    people: { shadow: 10, far: 9, skip: 3, lod: 0.6 }, carDetail: 8 },
};

/* ---------- what kind of device this is ---------- */

const has = typeof window !== 'undefined' && typeof navigator !== 'undefined' && typeof screen !== 'undefined';
// Where the choice is kept: the browser's localStorage (private windows may refuse it, so every use is guarded).
// Node's own localStorage only prints a warning, so outside a browser it is used only when a test has put a plain
// one on globalThis, or handed one in with _reset.
const bare = typeof process !== 'undefined' && !!process.versions?.node;
let box = null;
const disk = () => { try { if (box) return box; if (bare && !Object.getOwnPropertyDescriptor(globalThis, 'localStorage')?.value) return null; return globalThis.localStorage || null; } catch (e) { return null; } };
const store = { get(k) { try { return disk()?.getItem(k) ?? null; } catch (e) { return null; } }, set(k, v) { try { disk()?.setItem(k, v); } catch (e) {} } };

// Everything the browser will say without being asked twice. gpu is filled in once the renderer exists.
export function readHints() {
  if (!has) return { touch: false, width: 1440, height: 900, dpr: 1, memory: 8, cores: 8, gpu: '', ua: '' };
  const ua = navigator.userAgent || '', touch = (navigator.maxTouchPoints || 0) > 0 && (typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)').matches : true);
  return { touch, width: screen.width, height: screen.height, dpr: devicePixelRatio || 1, memory: navigator.deviceMemory, cores: navigator.hardwareConcurrency, gpu: '', ua,
    ios: /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch), saveData: !!navigator.connection?.saveData };
}

// The graphics chip, by name: 0 weak or software, 1 a mid-range phone or built-in laptop graphics, 2 strong.
export function gpuClass(gpu = '') {
  if (!gpu) return 1;
  if (/SwiftShader|llvmpipe|Software|Basic Render/i.test(gpu)) return 0;
  if (/Mali-(4|T)|Adreno \(TM\) [2-5]\d\d|PowerVR|VideoCore|Mali-G(31|5[12])\b/i.test(gpu)) return 0;
  if (/Apple (GPU|M\d|A1[5-9])|NVIDIA|GeForce|Radeon|RTX|GTX|Adreno \(TM\) (7[3-9]|8)\d|Immortalis|Mali-G(71[05]|72\d|[6-9]15)|Xclipse|Arc\b/i.test(gpu)) return 2;
  return 1;
}

// The level Auto starts from. Pure: the same hints always give the same answer.
// A phone never starts on high (heat and battery matter more than the last bit of shadow); a memory-poor one starts low.
export function pickTier(h) {
  const g = gpuClass(h.gpu), mobile = !!h.touch && Math.min(h.width, h.height) < 1000;
  if (g === 0 || (h.memory && h.memory <= 2) || (h.cores && h.cores <= 2)) return 'low';
  if (mobile) return h.saveData || (h.memory && h.memory <= 4 && g < 2) || (h.cores && h.cores <= 4) ? 'low' : 'medium';
  // Anything held in the hand (a tablet too) starts no higher than medium: it has no fan, and it runs on a battery.
  if (g === 1 || h.touch || (h.memory && h.memory <= 4) || (h.cores && h.cores <= 4)) return 'medium';
  return 'high';
}

// Phones, and anything that says it is short of memory, keep smaller textures whatever the level: iOS Safari closes
// a page that holds too much. Returns the most megabytes of texture the level should aim to stay under.
export function textureBudget(h, tier) {
  const tight = h.ios || (!!h.touch && Math.min(h.width, h.height) < 1000) || (h.memory && h.memory <= 4);
  return { tight: !!tight, mb: tight ? { low: 90, medium: 180, high: 300 }[tier] : { low: 120, medium: 320, high: 800 }[tier] };
}

/* ---------- keeping the frame rate (Auto) ---------- */

// Fed the time between frames; answers with a new { tier, scale, target } when something should change, else null.
//   scale   how much of the level's resolution is used (1 = all of it), lowered first and raised first
//   tier    lowered only once the scale is at its floor and frames are still slow
//   target  60, or 30 once even the lowest picture cannot hold 60: a steady 30 plays better than a shaky 40
// It cannot see spare room directly (the display stops at its own rate), so it tries a step up now and then, and every
// step up that has to be taken back doubles the wait before the next try. That is what keeps it from see-sawing.
export function makeGovernor({ tier = 'high', top = tier, bottom = 'low', floor = t => PRESETS[t].floor, lockTier = false, cap = 0, allow30 = !lockTier } = {}) {
  const S = { tier, scale: 1, target: cap === 30 ? 30 : 60, cap };
  let sum = 0, n = 0, slow = 0, clock = 0, bad = 0, good = 0, settle = 1500, lastUp = -1e9, undo = null, wait = 20000, nextUp = 0, upHeld = 0;
  const STEP = 0.85, state = () => ({ tier: S.tier, scale: S.scale, target: S.target });
  const peek = () => S.seen;
  const lower = hard => {
    const f = floor(S.tier), i = TIERS.indexOf(S.tier);
    if (S.scale > f + 0.01) S.scale = Math.max(f, +(S.scale * (hard ? STEP * STEP : STEP)).toFixed(3));
    else if (!lockTier && i > TIERS.indexOf(bottom)) { S.tier = TIERS[i - 1]; S.scale = 0.85; }
    else if (S.target === 60 && allow30) S.target = 30;
    else return false;
    return true;
  };
  const raise = () => {
    const i = TIERS.indexOf(S.tier);
    if (S.target === 30 && S.cap !== 30) S.target = 60;
    else if (S.scale < 0.999) { S.scale = +(S.scale / STEP).toFixed(3); if (S.scale > 0.96) S.scale = 1; }
    else if (!lockTier && i < TIERS.indexOf(top)) { S.tier = TIERS[i + 1]; S.scale = 0.85; }
    else return false;
    return true;
  };
  return {
    state, peek,
    // The player asked for 30 (or took the cap off): the target follows at once.
    setCap(c) { S.cap = c; if (c === 30) S.target = 30; else if (S.target === 30) { S.target = 60; settle = 1500; } bad = good = 0; },
    // ms: time since the last frame was shown. Returns a new state or null.
    sample(ms) {
      if (!(ms > 0) || ms > 250) { settle = Math.max(settle, 500); return null; }        // a hidden tab or a load hitch says nothing about the device
      clock += ms;
      if (settle > 0) { settle -= ms; sum = n = slow = 0; return null; }
      const budget = 1000 / S.target;
      sum += ms; n++; if (ms > budget * 1.3) slow++;
      if (sum < 1000) return null;
      const avg = sum / n, share = slow / n; sum = n = slow = 0; S.seen = [+avg.toFixed(1), +share.toFixed(2), good, bad, Math.round((nextUp - clock) / 1000)];
      if (avg > budget * 1.12 || share > 0.3) { bad++; good = 0; } else if (avg < budget * 1.05 && share < 0.12) { good++; bad = 0; } else { bad = Math.max(0, bad - 1); good = Math.max(0, good - 2); }
      // A step up that held for a minute has earned a shorter wait before the next one.
      if (undo && clock - lastUp > 60000) { undo = null; wait = Math.max(20000, wait / 2); }
      if (bad >= 2) {
        bad = good = 0;
        if (undo && clock - lastUp < 15000) {
          // The last step up did not hold. Go back to exactly where it was, and wait twice as long before trying again.
          Object.assign(S, undo); undo = null; wait = Math.min(600000, wait * 2); nextUp = clock + wait; settle = 2500;
          return state();
        }
        const tierWas = S.tier;
        if (!lower(avg > budget * 1.6)) return null;
        nextUp = Math.max(nextUp, clock + wait); settle = S.tier !== tierWas ? 3500 : 1500;
        return state();
      }
      // Steps up: the resolution after 6 good seconds, the level or the 60 target only after 30.
      const big = S.scale >= 0.999 || S.target === 30;
      if (good >= (big ? 30 : 6) && clock >= nextUp) {
        const was = state(), tierWas = S.tier;
        good = 0;
        if (!raise()) return null;
        undo = was; lastUp = clock; nextUp = clock + (big ? wait : 4000); settle = S.tier !== tierWas ? 3500 : 1500;
        return state();
      }
      return null;
    },
  };
}

/* ---------- the state the game reads ---------- */

const hints = readHints(), listeners = new Set();
let choice = QUALITY_LEVELS.includes(store.get(KEY)) ? store.get(KEY) : 'auto';
// The frame rate the player chose: 60 unless they said otherwise. (An older visit's battery switch, fpsCap = 30, is honoured.)
const readRate = () => { const r = store.get(RATE_KEY); return r !== null && FRAME_RATES.includes(+r) ? +r : store.get(CAP_KEY) === '30' ? 30 : 60; };
const readSaver = () => SAVER_MODES.includes(store.get(SAVER_KEY)) ? store.get(SAVER_KEY) : 'auto';
let rate = readRate(), saver = readSaver(), onBattery = false;
// The cap in force: the battery saver holds 30 whatever was chosen; otherwise the choice (0: none).
const capNow = () => saverOn() ? 30 : rate;
let cap = capNow();
let tier = choice === 'auto' ? pickTier(hints) : choice, scale = 1, gov = null, frozen = false;
function govern() {
  // A fixed level keeps its level, but may still shed resolution (never below its floor) rather than drop frames.
  gov = makeGovernor(choice === 'auto' ? { tier, top: pickTier(hints), cap: cap === 30 ? 30 : 0 } : { tier, lockTier: true, cap: cap === 30 ? 30 : 0 });
  scale = 1;
}
govern();
const tell = what => { for (const f of listeners) try { f(settings(), what); } catch (e) { console.error(e); } };

export function getQuality() { return choice; }
// Pick a level, or 'auto'. Remembered between visits. Takes effect at once; see REPORT.md for the two things
// (edge smoothing and texture size going up) that wait for the next load.
export function setQuality(level) {
  if (!QUALITY_LEVELS.includes(level)) return choice;
  choice = level; store.set(KEY, level);
  const t = level === 'auto' ? pickTier(hints) : level, changed = t !== tier;
  tier = t; govern();
  tell(changed ? 'tier' : 'scale');
  return choice;
}
// The level actually in use (never 'auto'), and the share of its resolution being drawn.
export const activeQuality = () => tier;
export const renderScale = () => scale;
// The settings in force right now: the level's preset, the dynamic scale, and the device's texture budget.
export function settings() {
  const budget = textureBudget(hints, tier);
  // Auto does not risk smooth edges where memory is short. A player who picks Medium or High by hand gets them.
  const msaa = PRESETS[tier].msaa && !(choice === 'auto' && (hints.ios || budget.tight));
  const P = PRESETS[tier];
  // The battery saver: fewer pixels on a sharp screen and a smaller shadow map. Never more than the level's
  // own. (Its shadows are still drawn with every frame: at 30 a second, drawing them every other frame would leave
  // a running body's shadow a fifteenth of a second behind its feet.)
  const save = saverOn() ? { pixels: Math.min(P.pixels, 1.8e6), dprMax: Math.min(P.dprMax, 1.5), shadow: { ...P.shadow, size: Math.min(P.shadow.size, 2048) } } : null;
  return { ...P, ...save, msaa, tier, scale, budget, target: gov.state().target, cap, saver: !!save };
}
// f(settings, what) is called when the level changes ('tier', or 'memory' when it changed because the graphics
// context was lost) or only the resolution or frame target ('scale').
export function onQuality(f) { listeners.add(f); return () => listeners.delete(f); }
// The renderer knows the graphics chip's name only after it starts. Auto may want a different level once it is known;
// that is settled here, before the city is built, so nothing is built twice.
export function noteGPU(name) {
  hints.gpu = name || '';
  if (choice !== 'auto') return tier;
  const t = pickTier(hints);
  if (t !== tier) { tier = t; govern(); }
  return tier;
}
export const deviceHints = () => ({ ...hints });
// Textures and the sky light are fetched and sized for the level in force when the game loads (and cut down again
// later only where memory is short). A higher level chosen after that gets its shadows, haze and detail at once, but
// keeps the smaller pictures until the page is loaded again. The settings screen can ask here whether to say so.
let loadedFor = null, loadedMsaa = null;
export const noteLoaded = () => { loadedFor = tier; };
// Smooth edges are a property of the canvas, fixed when the renderer is made: it says here whether it has them.
export const noteMSAA = on => { loadedMsaa = !!on; };
// Why a reload would help, or '' if it would not: 'textures' (a higher level than the one loaded), 'edges' (this
// level wants smooth edges and the canvas was made without).
export const reloadReason = () => loadedFor !== null && TIERS.indexOf(tier) > TIERS.indexOf(loadedFor) ? 'textures' : loadedMsaa === false && settings().msaa ? 'edges' : '';
export const reloadAdvised = () => reloadReason() !== '';

/* ---------- frame rate and the battery ---------- */

export const getFrameRate = () => rate;
// 30, 60, or 0 for Unlimited (every refresh the display gives). Remembered between visits.
export function setFrameRate(n) {
  rate = FRAME_RATES.includes(+n) ? +n : 60; store.set(RATE_KEY, String(rate));
  recap();
  return rate;
}
// The old battery switch, kept for anything that still asks: 30, or 0 for "no 30 cap" (which is now 60).
export const getFpsCap = () => cap === 30 ? 30 : 0;
export const setFpsCap = n => { setFrameRate(+n === 30 ? 30 : 60); return getFpsCap(); };

// Battery saver: 'auto' (on while the machine runs on its battery), 'on' or 'off'. Remembered between visits.
// Auto never overrides a player who chose: switching it Off on battery keeps it off, and On keeps it on when plugged in.
export const getSaver = () => saver;
export function saverOn() { return saver === 'on' || (saver === 'auto' && onBattery); }
export function setSaver(m) {
  if (!SAVER_MODES.includes(m)) return saver;
  const was = saverOn(); saver = m; store.set(SAVER_KEY, m);
  if (saverOn() !== was) recap(true);
  return saver;
}
// Told by the battery watcher (watchBattery) whether the machine is running on its battery. Returns true when that
// turned the saver on by itself (Auto), so the caller can say so once.
export function noteBattery(discharging) {
  const was = saverOn(); onBattery = !!discharging;
  if (saverOn() === was) return false;
  recap(true);
  return saverOn() && saver === 'auto';
}
// navigator.getBattery, where the browser has it (Chrome on a laptop; not Safari or Firefox). says(on) is called
// when Auto switches the saver on by itself. Nothing happens where there is no battery to ask.
// A phone or tablet always runs on its battery, so there Auto would only mean "always 30": it is left to the
// level (a phone never starts above medium) and to the player, who can switch the saver On.
export async function watchBattery(says = () => {}) {
  if (hints.touch) return false;
  let b = null;
  try { b = await globalThis.navigator?.getBattery?.(); } catch (e) { return false; }
  if (!b) return false;
  const check = () => { if (noteBattery(!b.charging)) says(true); };
  check();
  try { b.addEventListener('chargingchange', check); } catch (e) { /* no events: the first answer stands */ }
  return true;
}
// The cap or the saver changed: the governor's target follows, and the look if the saver turned on or off.
function recap(look = false) {
  const was = cap; cap = capNow();
  if (was !== cap || look) { gov.setCap(cap === 30 ? 30 : 0); pacer.reset(); }
  tell(look ? 'tier' : 'scale');
}

// Frame pacing. Asked by the main loop on every display refresh, with its timestamp: is it time to run a frame?
// It keeps an even rhythm on any display: a 120 Hz screen held to 60 runs every other refresh, a 144 Hz one
// alternates two and three refreshes and still averages 60. The next frame is due one interval after the last one
// was due, not after it ran, so the rhythm does not drift; a refresh up to half a refresh early counts as on time.
//   want   frames a second wanted (0: every refresh)
export function makePacer() {
  let next = -1, prev = -1, refresh = 1000 / 60;
  return {
    reset() { next = -1; },
    // How long the display takes between refreshes, as seen so far (the shortest gaps are the truest).
    get refresh() { return refresh; },
    due(now, want) {
      const gap = prev < 0 ? 0 : now - prev; prev = now;
      // Shorter gaps teach it quickly; longer ones only slowly, and not at all when they are whole skipped refreshes or
      // an idle screen's sleep (those say nothing about the display).
      if (gap > 2 && gap < refresh * 1.6) refresh += (gap - refresh) * (gap < refresh ? 0.3 : 0.02);
      if (!want) { next = now; return true; }
      const iv = 1000 / want, slack = Math.min(refresh, iv) / 2;
      if (next < 0 || now - next > 250) next = now;                           // the first frame, or back from a long stall
      if (now < next - slack) return false;
      next = Math.max(next + iv, now + iv - slack);
      return true;
    },
    // ms from now until the next frame is due (for sleeping through idle screens).
    wait(now) { return next < 0 ? 0 : Math.max(0, next - now); },
  };
}
const pacer = makePacer();
// idle: the most frames a second this screen needs (a menu, the title), or 0 for play. The player's cap, the
// saver's and Auto's 30 apply on top.
export function frameDue(now, idle = 0) {
  const want = [cap, gov.state().target === 30 ? 30 : 0, idle].filter(n => n > 0);
  return pacer.due(now, want.length ? Math.min(...want) : 0);
}
// How long until the next frame is due, and the display's refresh as measured.
export const frameWait = now => pacer.wait(now);
export const refreshMs = () => pacer.refresh;
// Wake at once (a key, a touch): the next refresh runs a frame whatever the idle rate.
export const frameNow = () => pacer.reset();
// Told the time between drawn frames, once a frame, by the renderer.
export function frameTime(ms) {
  if (frozen) return;
  const next = gov.sample(ms); if (!next) return;
  const changed = next.tier !== tier; tier = next.tier; scale = next.scale;
  if (changed) console.info('[quality] auto: now', tier);
  tell(changed ? 'tier' : 'scale');
}
// The graphics context was lost and came back: memory was short, so step down a level (Auto only) and stay there.
export function contextLost() {
  if (choice !== 'auto' || tier === 'low') return;
  tier = TIERS[TIERS.indexOf(tier) - 1]; gov = makeGovernor({ tier, top: tier, cap: cap === 30 ? 30 : 0 }); scale = 1; tell('memory');
}

// Has the wait for a lost context gone on too long to keep saying it is coming back? ms is counted from the loss, or
// from when the page was next looked at: a phone gives nothing back to a page nobody is looking at.
export const lostTooLong = (ms, hidden) => !hidden && ms > 4000;

// For the benchmark and the tests: hold everything still, or look inside.
export const _freeze = on => { frozen = on; if (on && scale !== 1) { scale = 1; tell('scale'); } };
export const _state = () => ({ choice, tier, scale, cap, rate, saver, onBattery, saverOn: saverOn(), ...gov.state(), window: gov.peek() });
export const _reset = (h = {}, storage) => { if (storage) box = storage; loadedFor = null; loadedMsaa = null; Object.assign(hints, h); choice = QUALITY_LEVELS.includes(store.get(KEY)) ? store.get(KEY) : 'auto'; rate = readRate(); saver = readSaver(); onBattery = !!h.onBattery; cap = capNow(); pacer.reset(); tier = choice === 'auto' ? pickTier(hints) : choice; govern(); };
