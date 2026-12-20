// How good the picture is allowed to be, and how that is decided.
// Three fixed levels (low, medium, high) and Auto, which picks one from what the device says about itself and then
// keeps the frame rate by turning the picture's resolution down and up, and only as a last resort the level.
// Nothing here draws: render3d.js and the builders read settings() and listen with onQuality().
//
// The settings screen needs only this:   QUALITY_LEVELS, setQuality(level), getQuality()
// and, for the battery switch:           setFpsCap(30 | 0), getFpsCap()

export const QUALITY_LEVELS = ['auto', 'low', 'medium', 'high'];
const TIERS = ['low', 'medium', 'high'], KEY = 'quality', CAP_KEY = 'fpsCap';

// Every lever, by level. High is the look the game was made with.
//   pixels, dprMax   the most pixels the 3D picture may have, and the most device pixels per CSS pixel
//   msaa             smooth edges from the canvas itself (decided when the page loads). Off on low, and off for Auto
//                    on iOS or any device short of memory (see settings()): a multisampled canvas costs several
//                    times its size in memory, and running out is how a phone loses the graphics context
//   shadow           the sun's shadow map: its size, how soft, how far from Wren it reaches (tiles), drawn every n frames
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
let cap = store.get(CAP_KEY) === '30' ? 30 : 0;
let tier = choice === 'auto' ? pickTier(hints) : choice, scale = 1, gov = null, frozen = false, lastRun = 0;
function govern() {
  // A fixed level keeps its level, but may still shed resolution (never below its floor) rather than drop frames.
  gov = makeGovernor(choice === 'auto' ? { tier, top: pickTier(hints), cap } : { tier, lockTier: true, cap });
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
  return { ...PRESETS[tier], msaa, tier, scale, budget, target: gov.state().target, cap };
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

// A frame cap for the battery: 30, or 0 for none. Remembered between visits.
export function getFpsCap() { return cap; }
export function setFpsCap(n) {
  cap = +n === 30 ? 30 : 0; store.set(CAP_KEY, cap ? '30' : '0');
  gov.setCap(cap); tell('scale');
  return cap;
}
// Asked by the main loop with the frame's timestamp: is it time to run a frame? With no cap, always.
// Under a 30 cap (the player's, or Auto's when 60 cannot be held) every other screen refresh is let through.
export function frameDue(now) {
  const want = cap || (gov.state().target === 30 ? 30 : 0);
  if (!want) { lastRun = now; return true; }
  if (now - lastRun < 1000 / want - 4) return false;
  lastRun = now; return true;
}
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
  tier = TIERS[TIERS.indexOf(tier) - 1]; gov = makeGovernor({ tier, top: tier, cap }); scale = 1; tell('memory');
}

// Has the wait for a lost context gone on too long to keep saying it is coming back? ms is counted from the loss, or
// from when the page was next looked at: a phone gives nothing back to a page nobody is looking at.
export const lostTooLong = (ms, hidden) => !hidden && ms > 4000;

// For the benchmark and the tests: hold everything still, or look inside.
export const _freeze = on => { frozen = on; if (on && scale !== 1) { scale = 1; tell('scale'); } };
export const _state = () => ({ choice, tier, scale, cap, ...gov.state(), window: gov.peek() });
export const _reset = (h = {}, storage) => { if (storage) box = storage; loadedFor = null; loadedMsaa = null; Object.assign(hints, h); choice = QUALITY_LEVELS.includes(store.get(KEY)) ? store.get(KEY) : 'auto'; cap = store.get(CAP_KEY) === '30' ? 30 : 0; tier = choice === 'auto' ? pickTier(hints) : choice; govern(); };
