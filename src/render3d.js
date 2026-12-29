// The 3D view. The game itself still runs on a flat map (x, y in pixels, 32 to a tile);
// this file only decides how that is shown: x stays x, the map's y becomes depth, and height is new.
// Models come from assets/models, which tools/build_models.py makes with Blender.
import { loadAsset } from './assets.js';
import { still as stillView } from './switching.js';
import * as THREE from 'three';
import { mod } from './deep.js';
import { GLTFLoader } from '../vendor/three/loaders/GLTFLoader.js';
import { mergeGeometries } from '../vendor/three/utils/BufferGeometryUtils.js';
import { G } from './state.js';
import { view, onView } from './view.js';
import { writeNow } from './checkpoint.js';
import { TOWER_HALF, T, W, H, PW, PH, tiles, ROAD, PAVE, GRASS, TREE, PLAZA, BUILD, TOWER, buildings, trees, plaza, tileAt, addSolid, solidList, lampPosts, LAMP_R } from './world.js';
import { look, locked, down, hit, steering, steeringAhead, LOOK_X, LOOK_Y, shouldRelease, letGo, runHeld } from './input.js';
import { DODGE, LEAP, dodgeHeight, dodgeDistance, dropHeight, airHeight, vaultDistance, leapDistance, CLIMB, climbHeight, climbSteps, wallRise, WALL, kickHeight } from './traversal.js';
import { DROP, canSprint } from './player.js';
import { dressStreet, aimLens, watchProps, seeProps, seeThrough, detail as streetDetail } from './street3d.js';
import { plantTrees, wind, setLeaves, crownClear } from './foliage.js';
import { settings, onQuality, frameTime, noteGPU, contextLost, lostTooLong, noteLoaded, noteMSAA } from './quality.js';
import { setRooms } from './facade3d.js';
import { loading } from './loading.js';
import { buildWayfinding } from './wayfind3d.js';
import { buildBuildings, buildKerbs, buildSkyline, buildSky, buildStreet, buildCars, KERB, GF, ST } from './city3d.js';
import { clamp, mulberry, TAU, angDiff } from './util.js';
import { knockedDown } from './reactions.js';
import { ATK, telling, TELL, blowLook } from './combat.js';
import { sfx } from './audio.js';
import { drawHUD } from './ui.js';
import { hall, HW, HH, ROWS, CONE, droneRange, adrianStand, talkBox } from './hall.js';
import { miniMap } from './render.js';
import { step } from './audio.js';
import { loadEnvironment, loadSurfaces, surface, worldUV, limits, capTextures, textureMB, SURF } from './pbr.js';
import { strikes, mix, smooth } from './anim/motion.js';
import { clearance, roofStop, cutWalls, frameFight, followRun, zoomStep, centreStep, distanceStep, seamWires, wireAway, SEAM3D } from './camera.js';
import { getSetting } from './settings.js';
import { headMark, floatAt } from './marks.js';
import { arrange, clearOf, inChannel, FLOAT_GOLD } from './ui/callouts.js';
import { onGlass, placeSpeech } from './ui/boxes.js';
import { pad as thumbs } from './touch.js';
import { edgeThreats, drawThreat } from './ui/threats.js';
import { ruleLines } from './rules.js';
import { EDGE } from './roofs.js';
import { makeEdges, updateEdges } from './edges3d.js';
import { cafeSolids } from './agents.js';
import { propOf, busyOf, filmOf } from './street.js';
import { makeFeel, feel, sprintBoom } from './feel.js';
import { TUNE } from './anim/tune.js';
import { boltNear, PISTOL } from './guns.js';
import { rush } from './audio.js';
import { cars } from './traffic.js';
import { CAMS } from './hacks.js';
import { drawHackWorld } from './ui/feed.js';
import { buildNotices, poseNotices } from './civic3d.js';
import { areaAt } from './civic.js';
import { extrasGone } from './extras.js';
import { surface as strikeSurface } from './anim/contact.js';
import { loadPeople, Body, hasModel, residentModel, peopleRoots, holdProp, MODELS as PEOPLE } from './people3d.js';
import { appearance, nameHash } from './people_look.js';
import { minuteHand, FATHER_COT } from './script/spine.js';
import { buildTower, dialTexture, handAngles, DIAL, TOWER_SIGHT, TOP } from './tower3d.js';
import { campSpots, dark as campDark, eventSpot, DOOR, RAIL } from './camp.js';
import { dressBody, flashMaterial, groundPeople, peopleDetail } from './people_material.js';
import { Nm, Up } from './names.js';
// INTRO HOOK: the opening (src/intro.js) draws through this view; its own lens and birds are in src/intro3d.js.
import { introView, introShade, drawIntroOverlay, lookAt as introLookAt } from './intro.js';
import { introLens, introBirds, introGone, layAsleep, sleeperHand, easeFingers, introLamp, introLampGone } from './intro3d.js';
import { wordmark, WORDMARK } from './ui/screens.js';

const S = 1 / T;                                   // pixels -> units: one tile is one unit
const CYAN = '#2aa7c9', CORAL = '#e0604a';
export const SEAM_PAPER = '#10232c';
// The height a floor seam lies at: the road's, or the pavement's, by the ground under its middle.
export const seamY = s => (tileAt(Math.floor((s.x + s.w / 2) / T), Math.floor((s.y + s.h / 2) / T)) === ROAD ? 0 : KERB) + 0.02;
const HOME_TINT = ['#f4b6a6', '#f6d58e', '#a9d3d0', '#c9b6e4', '#f2c1d8', '#b8d4f0'];
const LABEL = { cafe: 'CAFÉ', workshop: 'WORKSHOP', office: 'OFFICE', arcade: 'ARCADE' };
const SIGN = '"Avenir Next", "Futura", "Helvetica Neue", Arial, sans-serif';
const MONO = 'Menlo, monospace';
const HALL_H = 6.5;                                  // the Hall's ceiling
const TOWER_K = 1.6;                                // the clock tower, scaled up to stand over a street-level view
const MODELS = ['character', 'sleeper', 'tree', 'lamp', 'cot', 'hall_props', 'drone'];     // (the clock tower is built: src/tower3d.js)
// Street furniture and cars: the city is still drawn if any of these is missing.
const EXTRA = ['car_sedan', 'car_hatch', 'car_van', 'traffic_light', 'hydrant', 'bin', 'bench', 'bus_stop', 'street_sign', 'ac_unit', 'water_tank', 'antenna', 'planter', 'parking_meter'];

let hud, ctx, glc, renderer, camera, mini, frameNo = 0;
let edgeMat = null;
let seamSeen = null, seamOn = new Set(), seamFloor = [];
let seamEdgeMat = null, edges = null, city, cityB = [], sun, sunTarget, hands, cloud, seamPool = [], wireMat, towerBox = null, sky, street, carView, heightGrid;
let hallS, hallX = null, envMap = null;
const M = {};                                      // loaded models by name
const focus = new THREE.Vector3(), v3 = new THREE.Vector3(), v3b = new THREE.Vector3();
const actors = new Map(), hallActors = new Map();
let pxPerUnit = 48;

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const col = h => new THREE.Color(h);

function tex(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}

/* ---------- setting up ---------- */

// The quality level in force (quality.js). Auto keeps the frame rate by drawing fewer pixels first; a change of
// level is put on here, while the game runs: shadows, haze, leaves, glass, how much of the street is fussed over.
const PIX = 2.6e6;                                    // the lettering's own budget: it stays crisp whatever the 3D picture does
let Q = settings(), lastF = 0, lastDpr = 0, lost = false, SH_R = Q.shadow.reach, shadowDue = 0;
function watchSpeed() {
  // A still screen (the title, a conversation) runs slower on purpose: that says nothing about the device.
  if (G.idle) { lastF = 0; return; }
  const t = performance.now(), ms = lastF ? t - lastF : 16; lastF = t;
  frameTime(ms);                                         // hitches and hidden tabs are told apart in there
}

function resize() {
  const fit = Math.min(Q.dprMax, window.devicePixelRatio || 1, Math.sqrt(Q.pixels / (view.w * view.h)));
  const dpr = Math.max(0.5, fit * Q.scale);
  // Keep lettering crisp when the 3D buffer steps down. Do not
  // invalidate the cached text plates on every quality change.
  const ink = Math.min(2,window.devicePixelRatio || 1,Math.max(1,Math.sqrt(PIX/(view.w*view.h))));
  const w = Math.round(view.w*ink), h = Math.round(view.h*ink);
  if (hud.width !== w || hud.height !== h) { hud.width = w; hud.height = h; }
  G.dpr = ink; G.Z = clamp(view.h / 600, 1.1, 2.2);
  const size = dpr + ':' + view.w + 'x' + view.h;
  if (size !== lastDpr) { lastDpr = size; renderer.setPixelRatio(dpr); renderer.setSize(view.w, view.h, false); }
  camera.aspect = view.w / view.h; camera.updateProjectionMatrix();
}

// The largest texture a mesh may keep at this level: people have their own limit, and a phone's is tighter still.
function textureLimit(t, o) {
  const tight = Q.budget.tight && Q.tier !== 'high';
  return o.isSkinnedMesh ? Q.tex.people : Math.min(tight ? 1024 : 4096, Q.tier === 'low' ? 1024 : 4096);
}
const everyTexture = (root, f) => root.traverse(o => { if (o.isMesh || o.isSprite) for (const m of [].concat(o.material)) for (const k in m) if (m[k] && m[k].isTexture) f(m[k]); });
// Put the level's look on the city. Runs once it is built, and again whenever the level changes.
// shrink: also cut textures down to the level's size. Always at load; later only where memory is the worry (a phone,
// or after the context was lost), so that on a desktop trying Low and going back to High loses nothing.
function setLook(shrink) {
  if (!city || !renderer.capabilities) return;
  const sh = Q.shadow, type = sh.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap, sc = sun.shadow.camera;
  SH_R = sh.reach; sc.left = -SH_R; sc.right = SH_R; sc.top = SH_R; sc.bottom = -SH_R; sc.updateProjectionMatrix();
  if (sun.shadow.mapSize.x !== sh.size) { sun.shadow.mapSize.set(sh.size, sh.size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  // A coarser map needs a little more room to keep flat ground from shading itself.
  sun.shadow.normalBias = Math.min(0.07, 0.026 * (SH_R * 2 / sh.size) / (80 / 4096));
  const retype = renderer.shadowMap.type !== type;
  renderer.shadowMap.type = type; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; shadowDue = 0;   // placeSun() says when
  city.fog.near = Q.fog[0]; city.fog.far = Q.fog[1];
  const aniso = Math.min(Q.aniso, renderer.capabilities.getMaxAnisotropy());
  const seen = new Set();
  city.traverse(o => {
    if (!o.isMesh) return;
    if (o.userData.tag?.startsWith('roof')) o.castShadow = Q.smallShadows;
    for (const m of [].concat(o.material)) {
      if (seen.has(m)) continue; seen.add(m);
      if (m.isMeshPhysicalMaterial && !/^(Paint)$/.test(m.name)) { m.userData.coat ??= m.clearcoat; const c = Q.clearcoat ? m.userData.coat : 0; if (c !== m.clearcoat) { m.clearcoat = c; m.needsUpdate = true; } }
      if (retype) m.needsUpdate = true;
    }
  });
  // (thin road lines seen at a slant need sharpness most: they keep it at every level)
  for (const root of [city, ...peopleRoots()]) everyTexture(root, t => { const a = Math.min(t.userData.keen ? 8 : aniso, t.userData.aniso ??= t.anisotropy); if (t.anisotropy !== a) { t.anisotropy = a; if (t.version > 0) t.needsUpdate = true; } });
  // Size the textures for the level, then hold the whole set to the device's budget: people's skins are the largest
  // and the least missed, so they are halved (at most twice) until it fits.
  if (shrink) {
    const roots = [city, ...peopleRoots()]; let skin = Math.min(Q.tex.people, 2048);
    capTextures(roots, textureLimit);
    for (let i = 0; i < 2 && textureMB(roots) > Q.budget.mb; i++) { skin /= 2; capTextures(roots, (t, o) => o.isSkinnedMesh ? skin : textureLimit(t, o)); }
    noteLoaded();
  }
  setLeaves(Q.leaves); setRooms(Q.rooms);
  Object.assign(streetDetail, { clearcoat: Q.clearcoat, smallShadows: Q.smallShadows, fine: Q.carDetail, rims: Q.tier === 'high' ? Infinity : Q.carDetail * 1.8 });
  Object.assign(peopleDetail, { shadow: Q.people.shadow, lod: Q.people.lod });
  Body.skip = Q.people.skip;
}
function applyQuality(q, what) {
  Q = q; if (!renderer) return;
  resize();
  if (what === 'tier' || what === 'memory') { setLook(what === 'memory' || Q.budget.tight); console.info('[quality]', Q.tier); }
}

export async function initRender(hudCanvas) {
  hud = hudCanvas; ctx = hud.getContext('2d');
  glc = document.getElementById('gl');
  renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: Q.msaa, powerPreference: 'high-performance' });
  noteMSAA(Q.msaa);
  // Now the graphics chip has a name, Auto can settle its level before anything is loaded or built for the wrong one.
  const gl = renderer.getContext?.(), dbg = gl?.getExtension('WEBGL_debug_renderer_info');
  if (gl) { noteGPU(String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '')); Q = settings(); }
  onQuality(applyQuality);
  watchContext();
  Object.assign(limits, { skyline: Q.tex.skyline, env: Q.env, surface: Math.min(Q.tex.surface, Q.budget.tight && Q.tier !== 'high' ? 512 : 4096), maps: Q.tex.maps });
  // Everything fetched below ticks the loading bar: the sky, three pictures for each surface, every model. The people
  // (the largest files by far) come after, behind the title (peopleBehind).
  const total = 1 + SURF.length * (limits.maps === 'all' ? 3 : 2) + MODELS.length + EXTRA.length;
  let got = 0; const tick = () => loading.progress(0.04 + 0.8 * ++got / total), tk = p => p.then(v => (tick(), v), e => { tick(); throw e; });
  limits.onLoad = tick; loading.progress(0.04, `Loading ${Nm.city}`);
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  camera = new THREE.PerspectiveCamera(58, view.w / view.h, 0.1, 900);

  // Photographed surfaces and the sky's light. The city still builds, flatter, if either is missing.
  const loader = new GLTFLoader(), ticking = { loadAsync: path => tk(loadAsset(path, url => loader.loadAsync(url))) };
  // All of it is asked for at once: on a phone's connection the waits overlap instead of queueing.
  const [env, , models, extra] = await Promise.all([
    tk(loadEnvironment(renderer, 'assets/hdri/venice_sunset_2k.hdr')).catch(e => (console.warn('sky light:', e.message), null)), loadSurfaces(),
    Promise.all(MODELS.map(n => ticking.loadAsync(`assets/models/${n}.glb`))),
    Promise.all(EXTRA.map(n => ticking.loadAsync(`assets/models/${n}.glb`).then(g => g.scene, () => null))),
  ]);
  // Motion-captured people, if they have been converted into assets/people (otherwise the jointed figures stay). Asked
  // for only now, so the town's own files have the connection to themselves and the title comes up first: the people
  // were two thirds of a first visit's bytes, and the title waited for every one of them. They arrive behind it.
  peopleBehind(loader);
  envMap = env;
  MODELS.forEach((n, i) => {
    M[n] = models[i].scene;
    M[n].traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  });
  EXTRA.forEach((n, i) => { if (extra[i]) { M[n] = extra[i]; M[n].traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); } });
  wireMat = new THREE.MeshBasicMaterial({ color: CYAN, wireframe: true, transparent: true, opacity: 0.8 });
  // A building in a seam: its outline in the seams' cyan (city3d setWire), cut away with the walls nearest the lens.
  seamEdgeMat = new THREE.LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0.5, depthWrite: false });

  loading.progress(0.86, 'Building the city'); await loading.breath();       // let the bar be seen before the long step
  buildCity();                                   // the Hall is built the first time it is shown: its cots are not laid out yet
  setLook(true);
  mini = miniMap();
  resize();
  loading.progress(0.95, 'Almost there'); await loading.breath();
  onView(resize);                                // the window, and on a phone the browser's bars coming and going
  glc.style.display = 'block';
  loading.done();
  G.is3d = true;
  G.toScreen = (x, y, h = 0) => project(x, y, h);
  G.floorOf = e => floorOf(e);                  // the floor someone is drawn on (a roof, a kerb), for HUD tags
  // Is this spot of street in the picture (with a body's margin)? Passers-by are only made and let go out of shot.
  G.inView = (x, y) => { bounds.center.set(x*S,.8,y*S); bounds.radius = 1.6; return camera.position.distanceToSquared(bounds.center) < 7*7 || windowPlanes.intersectsSphere(bounds); };
  G.toWorld = unproject;
  const p = G.player; if (p) focus.set(p.x * S, 0, p.y * S);
}

// The people, loaded behind the title. Until they are in, G.peopleWait says how far along (0..1) for the title's note
// (src/ui/screens.js), nobody is drawn as a stand-in figure, and starting the story waits for them (src/main.js
// begin). When they arrive, everyone is dressed again, the new looks are drawn once out of sight so their shaders are
// built now and not in the first fight (warmed), and the textures are held to the device's budget again (setLook).
// If they cannot be loaded, the jointed figures stand in, as before.
let peopleDone = Promise.resolve(false), peopleGen = 0;
export const peopleWaiting = () => G.peopleWait != null;
export const whenPeople = () => peopleDone;
function peopleBehind(loader) {
  const got = new Map();
  G.peopleWait = 0;
  const progress = (url, e) => {
    got.set(url, [e.loaded, e.total || 0]);
    let a = 0, b = 0; for (const [l, t] of got.values()) { a += l; b += Math.max(t, l); }
    // (every file counts once it has started; the share asked for but not yet begun is guessed from the others)
    const n = PEOPLE.length + 1, k = b ? a / b * got.size / n : 0;
    if (G.peopleWait != null) G.peopleWait = Math.max(G.peopleWait, Math.min(0.99, k));
  };
  const via = { loadAsync: path => loadAsset(path, url => loader.loadAsync(url, e => progress(url, e))) };
  return peopleDone = loadPeople(via).catch(err => (console.warn('people:', err.message), false)).then(ok => {
    G.peopleWait = null;
    if (ok) {
      peopleGen++;
      for (const map of [actors, hallActors]) for (const A of map.values()) A.key = '';
      warmed = false;                                // the next frame warms every look, the people's too, and the Hall's (drawCity)
      setLook(true);
    }
    return !!ok;
  });
}

// A phone short of memory can take the graphics context away. The game waits (main.js holds the clock while
// G.gfxLost is set), and when the context comes back everything is sent to the card again. The sky's light is the
// one thing made on the card itself, so that is made again here; Auto also steps down a level so it does not recur.
function watchContext() {
  if (!glc.addEventListener) return;
  glc.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = G.gfxLost = true; lostAt = performance.now(); console.warn('[graphics] context lost'); });
  // Some phones never give it back after a long spell in the background. The wait is counted from when the page
  // is next looked at; past it the notice offers a reload, and any tap or key takes it.
  const back = () => { if (lost) lostAt = performance.now(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) back(); }); addEventListener('pageshow', back);
  // The story is written to its checkpoint first, and the page told to carry straight on from it after the reload.
  const again = () => {
    if (!(lost && G.gfxStuck)) return;
    G.gfxStuck = false;
    if (G.started && !G.over) { writeNow(false); try { sessionStorage.setItem('bt.resume', '1'); } catch (e) { /* the title will offer Continue */ } }
    try { location.reload(); } catch (e) { /* stays on the notice */ }
  };
  addEventListener('pointerup', again, true); addEventListener('keydown', again, true);
  glc.addEventListener('webglcontextrestored', async () => {
    const old = envMap;
    contextLost();
    envMap = await loadEnvironment(renderer, 'assets/hdri/venice_sunset_2k.hdr').catch(() => null);
    for (const sc of [city, hallS]) if (sc && sc.environment) sc.environment = envMap;
    old?.dispose();
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    renderer.shadowMap.needsUpdate = true; shadowDue = 0; warmed = false; lastDpr = 0; resize();
    lost = G.gfxLost = G.gfxStuck = false; lastF = 0; console.info('[graphics] context restored');
  });
}
function lostNotice() {
  const sw = view.w, sh = view.h;
  ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0); ctx.clearRect(0, 0, sw, sh);
  ctx.fillStyle = 'rgba(10,14,16,0.82)'; ctx.fillRect(0, 0, sw, sh);
  ctx.fillStyle = '#d9e8ee'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `600 ${Math.round(15 * G.Z / 1.4)}px ${SIGN}`;
  const stuck = G.gfxStuck = lostTooLong(performance.now() - lostAt, typeof document !== 'undefined' && document.hidden);
  if (!stuck) ctx.fillText('RESTORING THE PICTURE', sw / 2, sh / 2);
  else {
    const z = G.Z / 1.4;
    ctx.fillText('THE PICTURE DID NOT COME BACK', sw / 2, sh / 2 - 26 * z);
    ctx.font = `400 ${Math.round(15 * z)}px ${SIGN}`; ctx.fillText(G.started && !G.over ? 'The game has to be loaded again. It carries on from your last checkpoint.' : 'The game has to be loaded again.', sw / 2, sh / 2 + 2 * z);
    const label = (matchMedia?.('(pointer: coarse)').matches ? 'TAP' : 'PRESS ANY KEY') + ' TO RELOAD';
    ctx.font = `700 ${Math.round(14 * z)}px ${SIGN}`; const tw = ctx.measureText(label).width + 36 * z;
    ctx.fillRect(sw / 2 - tw / 2, sh / 2 + 22 * z, tw, 40 * z); ctx.fillStyle = '#0a0e10'; ctx.fillText(label, sw / 2, sh / 2 + 43 * z);
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}
let lostAt = 0;

// World position -> CSS pixels on screen.
function project(x, y, h = 0) {
  v3.set(x * S, h, y * S).project(camera);
  if (v3.z > 1) return { x: -9999, y: -9999, behind: true };          // behind the camera: keep it off the screen
  return { x: (v3.x + 1) / 2 * view.w, y: (1 - v3.y) / 2 * view.h, behind: false };
}
// In front of the camera, and so worth drawing things over. The view yaw includes the bullet-time swing.
function ahead(x, y) {
  const yaw = cam.view ?? cam.yaw;
  return (x * S - camera.position.x) * Math.cos(yaw) + (y * S - camera.position.z) * Math.sin(yaw) > -0.5;
}

// Strokes over the picture. A point behind the camera has no place on screen, so every segment
// is cut where it crosses the near plane first; one wholly behind is not drawn at all.
const NEAR = 0.12, cA = new THREE.Vector3(), cB = new THREE.Vector3(), cC = new THREE.Vector3();
const inView = (x, y, h, out) => out.set(x * S, h, y * S).applyMatrix4(camera.matrixWorldInverse);
function onScreen(v) {
  cC.copy(v).applyMatrix4(camera.projectionMatrix);
  return { x: (cC.x + 1) / 2 * view.w, y: (1 - cC.y) / 2 * view.h };
}
// Add one segment to the current path. False if none of it is in front of the camera.
function seg(x0, y0, h0, x1, y1, h1) {
  inView(x0, y0, h0, cA); inView(x1, y1, h1, cB);
  const fa = cA.z < -NEAR, fb = cB.z < -NEAR;
  if (!fa && !fb) return false;
  if (!fa) cA.lerp(cB, (-NEAR - cA.z) / (cB.z - cA.z));
  else if (!fb) cB.lerpVectors(cA, cB, (-NEAR - cA.z) / (cB.z - cA.z));
  const a = onScreen(cA), b = onScreen(cB);
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  return true;
}
// A filled shape on the map, [x, y, h] corners: the part behind the camera is cut away.
function poly(pts) {
  const v = pts.map(([x, y, h]) => inView(x, y, h, new THREE.Vector3())), out = [];
  for (let i = 0; i < v.length; i++) {
    const a = v[i], b = v[(i + 1) % v.length], fa = a.z < -NEAR, fb = b.z < -NEAR;
    if (fa) out.push(a);
    if (fa !== fb) out.push(new THREE.Vector3().lerpVectors(a, b, (-NEAR - a.z) / (b.z - a.z)));
  }
  if (out.length < 3) return false;
  out.forEach((p, i) => { const q = onScreen(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
  ctx.closePath();
  return true;
}
// Can the camera see this spot, or is a building in the way?
function seen(x, y, h) {
  const ex = camera.position.x, ey = camera.position.y, ez = camera.position.z;
  const dx = x * S - ex, dy = h - ey, dz = y * S - ez, d = Math.hypot(dx, dy, dz);
  for (let t = 0.3; t < d - 0.5; t += 0.25) {
    const k = t / d, tx = Math.floor(ex + dx * k), tz = Math.floor(ez + dz * k);
    if (tx >= 0 && tz >= 0 && tx < W && tz < H && ey + dy*k < heightGrid[tz*W+tx]) {
      // The windup marks must agree with the visible part of the wall.
      v3b.set(ex+dx*k,ey+dy*k,ez+dz*k);
      if (!cam.cut || !wallPlanes.every(plane => plane.distanceToPoint(v3b) < 0)) return false;
    }
  }
  return true;
}

// Screen pixel -> the spot on the ground under it (at about chest height, so aiming at a body feels right).
function unproject(sx, sy) {
  v3.set(sx / view.w * 2 - 1, 1 - sy / view.h * 2, 0.5).unproject(camera).sub(camera.position);
  const k = (0.5 - camera.position.y) / (v3.y || -1e-6);
  return { x: (camera.position.x + v3.x * k) / S, y: (camera.position.z + v3.z * k) / S };
}

// Many copies of one model, drawn in a handful of calls.
function instanced(model, mats, scene) {
  if (!model) return;
  model.updateMatrixWorld(true);
  const m4 = new THREE.Matrix4();
  model.traverse(o => {
    if (!o.isMesh) return;
    const im = new THREE.InstancedMesh(o.geometry, o.material, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m4.multiplyMatrices(m, o.matrixWorld)));
    im.castShadow = true; im.receiveShadow = true; im.userData.model = model.uuid + ':' + mats.length;     // its parts are one thing (street3d seeProps)
    scene.add(im);
  });
}

// A copy of a model with its own materials, so it can be tinted or faded without touching the others.
function own(src) {
  const g = src.clone(true), map = new Map();
  g.traverse(o => {
    if (!o.isMesh) return;
    let m = map.get(o.material);
    if (!m) { m = o.material.clone(); map.set(o.material, m); }
    o.material = m; o.userData.mat = m;
  });
  return { g, mats: [...map.values()] };
}

const pick = (root, name) => root.getObjectByName(name);

/* ---------- Elysium ---------- */

// Road paint only (centre lines and zebra crossings), on a clear background laid over the asphalt.
function paintGround() {
  // The streets repeat every 15 tiles across and 13 down, so one block's worth of paint is drawn and tiled:
  // the same picture as painting the whole map, for a twentieth of the memory.
  const k = 2, c = canvas(15 * T * k, 13 * T * k), x = c.getContext('2d');
  x.scale(k, k);
  for (let ty = 0; ty < 13; ty++) for (let tx = 0; tx < 15; tx++) {
    const px = tx * T, py = ty * T;
    x.fillStyle = 'rgba(233,217,160,0.85)';
    if (ty % 13 === 1 && tx % 15 >= 3) { x.fillRect(px, py + 14, T, 1.4); x.fillRect(px, py + 16.6, T, 1.4); }
    if (tx % 15 === 1 && ty % 13 >= 3) { x.fillRect(px + 14, py, 1.4, T); x.fillRect(px + 16.6, py, 1.4, T); }
  }
  // zebra crossings on every arm of every junction
  x.fillStyle = 'rgba(238,231,218,0.88)';
  {
    const jx = 0, jy = 0;
    for (let i = 0; i < 5; i++) {
      x.fillRect(jx + 3 * T + 6, jy + 8 + i * 18, 16, 9);
      x.fillRect(jx + 8 + i * 18, jy + 3 * T + 6, 9, 16);
    }
  }
  return c;
}

function signTexture(text, ink) {
  const c = canvas(512, 96), x = c.getContext('2d');
  x.font = `800 60px ${SIGN}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = ink; x.fillText(text.split('').join(' '), 256, 52);
  return tex(c);
}

// Keep the plane count fixed, so turning past a corner never compiles
// another shader. Architecture still casts its full shadow.
const wallPlanes = Array.from({length:4}, () => new THREE.Plane());
const cutRoot = new THREE.Vector3(), cutEase = { k: 0, hold: 0, seen: 0, air: false, dt: 0 };
function clipWall(o) {
  if (!o.isMesh) return;
  o.material.clippingPlanes = wallPlanes;
  o.material.clipIntersection = true;
}

function buildCity() {
  city = new THREE.Scene();
  groundPeople(city, actors);
  edges = makeEdges(city);                           // roof edges and the leap's landing mark (src/edges3d.js)
  const haze = 0xecd3b6;
  city.background = col(haze);
  city.fog = new THREE.Fog(haze, 45, 270);
  // The sunset sky lights everything softly and shows in glass and paint; the sun does the shadows.
  if (envMap) { city.environment = envMap; city.environmentIntensity = 0.55; city.environmentRotation.y = 1.2; }
  city.add(new THREE.HemisphereLight(0xd6e4f5, 0xc8a98a, envMap ? 0.45 : 1.05));
  sun = new THREE.DirectionalLight(0xffd6a4, 2.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera; sc.left = -SH_R; sc.right = SH_R; sc.top = SH_R; sc.bottom = -SH_R; sc.near = 1; sc.far = 220;
  sun.shadow.bias = -0.00012; sun.shadow.normalBias = 0.026;
  sunTarget = new THREE.Object3D();
  sun.target = sunTarget;
  city.add(sun, sunTarget);

  // Asphalt everywhere, kerbed pavement blocks on top, then plaza stone and grass where the map says so.
  const asphalt = surface('asphalt_02', { size: 4, color: '#bdb8b2', flat: '#6f6c6a' });
  const flatGround = (w, d, cx, cz, y, mat) => {
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(cx, 0, cz); worldUV(g);
    const m = new THREE.Mesh(g, mat); m.position.y = y; m.receiveShadow = true; city.add(m); return m;
  };
  flatGround(900, 900, PW * S / 2, PH * S / 2, -0.01, asphalt);
  const paint = flatGround(PW * S, PH * S, PW * S / 2, PH * S / 2, 0.004, new THREE.MeshStandardMaterial({ map: tex(paintGround()), transparent: true, roughness: 0.7, depthWrite: false }));
  { const P = paint.geometry.attributes.position, uv = new Float32Array(P.count * 2); for (let i = 0; i < P.count; i++) { uv[i * 2] = P.getX(i) / 15; uv[i * 2 + 1] = 1 - P.getZ(i) / 13; } paint.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); paint.material.map.wrapS = paint.material.map.wrapT = THREE.RepeatWrapping; paint.material.map.userData.keen = true; }
  buildKerbs(city);
  const patch = (kinds, mat, y) => {                 // one merged mesh of tile squares
    const v = [];
    for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
      if (!kinds.includes(tiles[ty * W + tx])) continue;
      v.push(tx, y, ty, tx, y, ty + 1, tx + 1, y, ty, tx + 1, y, ty, tx, y, ty + 1, tx + 1, y, ty + 1);
    }
    if (!v.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals(); worldUV(g);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; city.add(m);
  };
  patch([PLAZA], surface('large_square_pattern_01', { size: 3, color: '#f3e4cc', flat: '#ecd8ba' }), KERB + 0.004);
  patch([GRASS, TREE], surface('leafy_grass', { size: 3, color: '#d8e8b8', flat: '#a9cf8f' }), KERB + 0.006);
  // The rest of the city past the edge is cut like the district's own walls (Batch I: in a fight on the outer road the camera
  // stood back into a skyline block and its wall filled the picture; the cut opened for it, but only for the district).
  buildSkyline(city).forEach(clipWall);
  sky = buildSky(city, SUN_DIR);
  cityB = buildBuildings(city, M);
  cityB.meshes.forEach(clipWall);
  wireMat.clippingPlanes = wallPlanes;
  wireMat.clipIntersection = true;
  seamEdgeMat.clippingPlanes = wallPlanes; seamEdgeMat.clipIntersection = true;
  dressStreet(M);
  street = buildStreet(city, M);
  carView = buildCars(city, M);

  // The clock tower is built here, not loaded (src/tower3d.js): granite step, rusticated base, brick shaft, a real dial
  // on every face, an open belfry and a copper spire. Its photographed surfaces are laid on by the way each face looks.
  const tmat = {
    granite: surface('concrete_floor_worn_001', { size: 1.4, color: '#a29c94', normal: 0.8, flat: '#8f8a83' }),
    stone: surface('concrete_wall_003', { size: 1.8, color: '#eadcc0', normal: 0.8, flat: '#d8c7a6' }),
    brick: surface('red_brick_03', { size: 1.1, color: '#d9937a', normal: 0.9, flat: '#a65a43' }),
    trim: surface('painted_plaster_wall', { size: 1.2, color: '#fff3df', normal: 0.6, flat: '#efe2c8' }),
    copper: new THREE.MeshStandardMaterial({ color: '#5da592', roughness: 0.5, metalness: 0.35 }),
    dark: new THREE.MeshStandardMaterial({ color: '#221c1a', roughness: 0.8 }),
    gold: new THREE.MeshStandardMaterial({ color: '#e3ad42', roughness: 0.3, metalness: 0.9 }),
  };
  for (const k of ['granite', 'stone', 'brick', 'trim']) if (tmat[k].map) tmat[k].color.multiplyScalar(1.12);
  const tw = buildTower(tmat, TOWER_K, dialTexture());
  tw.position.set(plaza.tower.x * S, KERB, plaza.tower.y * S); tw.scale.setScalar(TOWER_K);
  city.add(tw);                                                  // never cut away: the camera stops at it (solidTower)
  towerBox = new THREE.Box3().setFromObject(tw);                // its outline, for the gap between ticks
  // Sight lines and shoulder clearance use the same roof and tower heights.
  heightGrid = new Float32Array(W * H);
  for (const c of cityB) for (let ty = c.b.ty; ty < c.b.ty + c.b.h; ty++) for (let tx = c.b.tx; tx < c.b.tx + c.b.w; tx++) heightGrid[ty * W + tx] = c.h + 0.5;
  for (let i = 0; i < W * H; i++) if (tiles[i] === TOWER) heightGrid[i] = KERB + TOWER_SIGHT * TOWER_K;      // up to the spire (src/tower3d.js)
  // The clock's hands live on the face that looks at the camera.
  // Hands on all four faces, so the clock reads from wherever you stand.
  hands = [];
  const handMats = new Map(), handMat = c => { if (!handMats.has(c)) handMats.set(c, new THREE.MeshBasicMaterial({ color: c })); return handMats.get(c); };
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const h = new THREE.Group();
    h.position.set(plaza.tower.x * S + nx * 0.975 * TOWER_K, KERB + DIAL.y * TOWER_K, plaza.tower.y * S + nz * 0.975 * TOWER_K);
    h.rotation.y = Math.atan2(nx, nz); h.scale.setScalar(TOWER_K);
    // A clock's hands, not sticks: a tail past the middle, a shaft, and a spade near the tip (the second hand a
    // thin needle with a round counterweight; the hour hand carries the boss in the middle). Drawn pointing at three;
    // rotation.z turns them. Each hand is one mesh, and hands of one colour share a material: four draws a face.
    const hand = (len, wd, c, spade = true, boss = false) => {
      const tail = len * 0.22, parts = [new THREE.BoxGeometry(len + tail, wd, 0.02).translate((len - tail) / 2, 0, 0)];
      if (spade) parts.push(new THREE.BoxGeometry(wd * 2.1, wd * 2.1, 0.02).rotateZ(Math.PI / 4).translate(len * 0.78, 0, 0));
      else parts.push(new THREE.CircleGeometry(wd * 1.6, 12).translate(-tail, 0, 0));
      if (boss) parts.push(new THREE.CircleGeometry(0.055, 16).translate(0, 0, 0.012));
      const g = new THREE.Group();
      g.add(new THREE.Mesh(mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q)), handMat(c)));
      h.add(g); return g;
    };
    h.hour = hand(DIAL.r * 0.55, 0.06, '#241c19', true, true); h.min = hand(DIAL.r * 0.82, 0.045, '#1d1715'); h.sec = hand(DIAL.r * 0.86, 0.016, '#8a2b1e', false); h.ghost = hand(DIAL.r * 0.86, 0.03, CYAN);
    h.min.position.z = 0.006; h.sec.position.z = 0.009;
    h.ghost.position.z = 0.012;
    hands.push(h); city.add(h);                                  // (not cut away either: they belong to the tower)
  }

  const m4 = () => new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), rng = mulberry(5);
  plantTrees(city, trees.map(t => m4().compose(new THREE.Vector3(t.x * S, KERB, t.y * S), q.setFromAxisAngle(up, rng() * TAU).clone(), new THREE.Vector3(1, 1, 1).multiplyScalar(t.s * 1.25))));
  const posts = [];
  for (const { x, y, a } of lampPosts()) {        // the four corners of every block (src/world.js)
    addSolid(x * T, y * T, LAMP_R * T);
    posts.push(m4().compose(new THREE.Vector3(x, KERB, y), q.setFromAxisAngle(up, a * Math.PI / 2).clone(), new THREE.Vector3(1, 1, 1)));
  }
  instanced(M.lamp, posts, city);
  buildWayfinding(city, KERB);                    // street names on the corners, the parts of town's banners (src/wayfind3d.js)
  watchProps(city);                               // every prop the lens can open: trees, posts, the things along the kerb

  // The cloud's shadow. The same one, on the same path, every forty-five seconds.
  const cc = canvas(256, 128), cx = cc.getContext('2d');
  for (const [ox, oy, rx, ry] of [[128, 64, 76, 34], [182, 74, 52, 26], [80, 72, 48, 24], [144, 46, 44, 22]]) {
    const gr = cx.createRadialGradient(ox, oy, 0, ox, oy, rx);
    gr.addColorStop(0, 'rgba(60,40,30,0.5)'); gr.addColorStop(1, 'rgba(60,40,30,0)');
    cx.save(); cx.translate(ox, oy); cx.scale(1, ry / rx); cx.translate(-ox, -oy); cx.fillStyle = gr; cx.fillRect(ox - rx, oy - rx, rx * 2, rx * 2); cx.restore();
  }
  cloud = new THREE.Mesh(new THREE.PlaneGeometry(34, 17), new THREE.MeshBasicMaterial({ map: tex(cc), transparent: true, opacity: 0.55, depthWrite: false }));
  cloud.rotation.x = -Math.PI / 2; cloud.position.y = KERB + 0.03;
  city.add(cloud);

  // Seams: patches where the technical drawing underneath shows through.
  const bc = canvas(64, 64), bx2 = bc.getContext('2d');
  // The drawing is dark, ruled in the seams' cyan: near-white paper read in play as stray white slabs on the pavement
  // and the road (the Chrome QA, twice), not as the city's drawing showing through.
  bx2.fillStyle = SEAM_PAPER; bx2.fillRect(0, 0, 64, 64);
  bx2.strokeStyle = 'rgba(42,167,201,0.85)'; bx2.lineWidth = 2; bx2.strokeRect(0, 0, 64, 64);
  bx2.strokeStyle = 'rgba(42,167,201,0.4)'; bx2.lineWidth = 1; bx2.beginPath(); bx2.moveTo(32, 0); bx2.lineTo(32, 64); bx2.moveTo(0, 32); bx2.lineTo(64, 32); bx2.stroke();
  const bt = tex(bc, true);
  for (let i = 0; i < 24; i++) {
    const t = bt.clone(); t.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.rotation.x = -Math.PI / 2; m.visible = false; city.add(m); seamPool.push(m);
  }
  buildEdge();
}

/* ---------- the edge of the district ---------- */

// Where you are turned back (story.js: 1.6 tiles in from the map's edge) hangs a curtain of gold seam threads: the
// same gold as the rules Iris sees in the gap (rulesMaterial). Hairlines at uneven spacing, a slow shimmer climbing
// them, a glint travelling up each one, and faint minute ticks along them like the edge of a watch face. Far off it is
// faint; walk up to it and it brightens; touch it and it ripples out from where you hit. All in one shader: no texture.
export const EDGE_IN = 1.6, EDGE_H = 7;
function buildEdge() {
  const m = EDGE_IN, x0 = m, z0 = m, x1 = W - m, z1 = H - m, h = EDGE_H;
  // One quad per side; uv.x runs along the wall in tiles, uv.y up it, so the threads keep one spacing all the way round.
  const pos = [], uv = [];
  let run = 0;
  const side = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az);
    pos.push(ax, 0, az, bx, 0, bz, bx, h, bz, ax, 0, az, bx, h, bz, ax, h, az);
    uv.push(run, 0, run + L, 0, run + L, h, run, 0, run + L, h, run, h);
    run += L;
  };
  side(x0, z0, x1, z0); side(x1, z0, x1, z1); side(x1, z1, x0, z1); side(x0, z1, x0, z0);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  edgeMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, pl: { value: new THREE.Vector3() }, hit: { value: new THREE.Vector4(0, 0, 0, 99) }, H: { value: h }, vis: { value: 0 }, code: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vW;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float time, H, vis, code; uniform vec3 pl; uniform vec4 hit;
      varying vec2 vUv; varying vec3 vW;
      float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      void main() {
        float cs = 0.32;                                   // one thread's lane, in tiles
        float gx = vUv.x / cs, lane = floor(gx), r = h1(lane + 1.7);
        float on = step(0.3, h1(lane + 5.3));              // some lanes are empty, so the spacing is uneven
        float dx = abs(fract(gx) - (0.2 + 0.6 * h1(lane + 3.1)));   // how far from this lane's thread, in lanes
        float px = max(fwidth(gx), 1e-4);                  // one pixel, in lanes
        float far = smoothstep(0.12, 0.45, px);            // too far for a hairline: an even faint glow instead
        float thread = on * mix((1.0 - smoothstep(0.0, 1.1 * px, dx)) + 0.22 * exp(-dx / (5.0 * px)), 0.3, far);
        // A slow shimmer climbing each thread, and a glint running up it with a short fading tail below.
        float pulse = pow(0.5 + 0.5 * sin(vUv.y * 1.4 - time * (0.5 + 0.7 * r) + r * 40.0), 6.0);
        float len = 1.0 + 2.2 * h1(lane + 9.1), head = mod(time * (0.5 + 1.3 * r) + r * 97.0, H + len);
        float d = head - vUv.y;                            // how far below the glint
        float tail = d < 0.0 ? 0.0 : exp(-d / len * 3.0) * step(d, len);
        float glint = exp(-d * d * 40.0);
        // Minute ticks across each thread every quarter tile, every fifth one longer.
        float ty = vUv.y / 0.25, tp = max(fwidth(ty), 1e-4), ti = floor(ty + 0.5);
        float tick = on * (1.0 - far) * (1.0 - smoothstep(0.0, tp, abs(ty - ti))) * step(dx, (mod(ti, 5.0) < 0.5 ? 0.16 : 0.07) / cs);
        float near = distance(vW.xz, pl.xz);
        float prox = smoothstep(10.0, 1.5, near);
        float top = 1.0 - smoothstep(H * 0.45, H, vUv.y);
        vec3 gold = vec3(1.0, 0.74, 0.34), pale = vec3(1.0, 0.92, 0.72);
        vec3 c = gold * thread * (0.14 + 0.4 * pulse + 1.3 * tail) * (0.3 + 1.2 * prox) * top
               + pale * thread * glint * (0.5 + 1.2 * prox) * top
               + gold * tick * (0.14 + 0.5 * pulse + tail) * (0.15 + 0.85 * prox) * top;
        float seam = exp(-vUv.y * 5.0) * (0.12 + 0.88 * prox);             // a glowing line where the wall meets the street
        float rr = distance(vW, vec3(hit.x, 0.7, hit.z)), age = hit.w;
        // Touched: a crisp ring runs out across the curtain, a fainter one close behind it.
        float ring = exp(-pow((rr - age * 5.5) * 2.2, 2.0)) * max(0.0, 1.0 - age / 1.5)
                   + 0.5 * exp(-pow((rr - age * 3.6) * 2.6, 2.0)) * max(0.0, 1.0 - age / 1.1);
        float flash = exp(-rr * 0.9) * max(0.0, 1.0 - age / 0.5);
        // Before Iris knows, only a pale shimmer, like heat over a road: you cannot go that way, but not why.
        float haze = (pow(0.5 + 0.5 * sin(vUv.x * 4.0 + time * 1.6 + sin(vUv.y * 2.2 - time * 1.1) * 1.4), 3.0) * 0.6 + 0.12) * prox * top * 0.6;
        vec3 seen = c + pale * (ring * (0.9 + 1.4 * thread + 2.0 * tick) + flash * (0.25 + 0.75 * thread));
        vec3 col = (seen * code + vec3(1.0, 0.93, 0.8) * haze * (1.0 - code)) * vis + vec3(1.0, 0.68, 0.26) * seam * 0.55 * vis;
        gl_FragColor = vec4(col, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const wall = new THREE.Mesh(geo, edgeMat);
  wall.frustumCulled = false; wall.renderOrder = 5;
  city.add(wall);
  // On the street in front of it: a band of light that brightens as you come near, its lines drawn toward the wall,
  // so the edge reads from any angle, even when the camera looks along it.
  const fp = [], fu = [], wd = 1.4, y = 0.03;
  const strip = (ax, az, bx, bz, nx, nz) => {
    const cx = ax + nx * wd, cz = az + nz * wd, dx = bx + nx * wd, dz = bz + nz * wd;
    fp.push(ax, y, az, bx, y, bz, dx, y, dz, ax, y, az, dx, y, dz, cx, y, cz);
    fu.push(0, 0, 1, 0, 1, wd, 0, 0, 1, wd, 0, wd);
  };
  strip(x0, z0, x1, z0, 0, 1); strip(x1, z0, x1, z1, -1, 0); strip(x1, z1, x0, z1, 0, -1); strip(x0, z1, x0, z0, 1, 0);
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  fg.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2));
  const floor = new THREE.Mesh(fg, new THREE.ShaderMaterial({
    uniforms: edgeMat.uniforms,
    vertexShader: edgeMat.vertexShader,
    fragmentShader: `uniform float time, vis; uniform vec3 pl; varying vec2 vUv; varying vec3 vW;
      void main() {
        float d = vUv.y;                                   // tiles in from the wall
        float prox = smoothstep(8.0, 1.0, distance(vW.xz, pl.xz));
        float lines = smoothstep(0.55, 1.0, sin(d * 9.0 + time * 4.0) * 0.5 + 0.5);
        float k = exp(-d * 2.2) * (0.35 + 0.65 * lines) * (0.05 + 0.95 * prox);
        gl_FragColor = vec4(vec3(1.0, 0.7, 0.3) * k * 1.3 * vis, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  }));
  floor.frustumCulled = false; floor.renderOrder = 4;
  city.add(floor);
}

/* ---------- people ---------- */

const IDLE = { phase: 'idle', t: 0, total: 1, kind: null };
const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
const PANTS = ['#3b3f4a', '#5a4a3c', '#2f3b40', '#4a3f52', '#6b6456', '#39424f'];

class Actor {
  constructor(scene, person) {
    this.person = person;
    this.identity = person.name || (person === 'oda' ? Nm.ruth : person === 'tick' ? Nm.max : 'Iris');
    this.input = {}; this.point = new THREE.Vector3(); this.scan = 0;
    this.scene = scene; this.n = {}; this.m = {}; this.meshes = [];
    this.g = M.character.clone(true);
    this.g.rotation.order = 'YXZ';
    this.g.traverse(o => {
      this.n[o.name] = o;
      if (!o.isMesh) return;
      const k = o.material.name;
      this.m[k] = this.m[k] || o.material.clone();
      o.material = this.m[k]; o.userData.k = k; this.meshes.push(o);
    });
    this.amp = 0; this.v = 0; this.ph = Math.random() * TAU; this.stepN = 0; this.lunge = 0; this.sink = 0; this.seed = Math.random() * 9; this.h = 0; this.lastRoof = 0; this.key = ''; this.wire = false; this.flash = false; this.rot = {};
    this.mark = new THREE.Mesh(MARK.geo, MARK.cyan); this.mark.visible = false;
    scene.add(this.g, this.mark);
  }
  look(L) {
    const key = L.dress || JSON.stringify(L);
    if (key === this.key) return;
    this.key = key;
    if (L.model && hasModel(L.model) && (!this.body || this.body.name !== L.model)) {
      const who = this.person;
      const id = who.kind === 'usher' ? this.identity+who.id : this.identity;
      const kind = L.dress?.hall && L.model === 'wren' ? 'hall' : who.kind || L.model;
      const b = new Body(L.model,id,kind);
      this.fresh = true;
      this.scene.remove(this.g);
      if (this.body) this.body.dispose(); else for (const k in this.m) this.m[k].dispose();
      this.body = b; this.g = b.g; this.g.rotation.order = 'YXZ';
      this.m = b.mats; this.meshes = b.meshes; this.n = { Gun: b.gun, Prop: b.prop };
      this.wire = false; this.flash = false;
      this.scene.add(this.g);
    }
    if (this.body) {
      // The dressed scale is the base (the Warden's 1.32, a Bulwark's 1.2). A re-dress keeps the size a deep call has grown into.
      const was = this.base === undefined || this.fresh ? null : this.g.scale.x;
      this.fresh = false;
      dressBody(this.body, L.dress);
      this.base = this.g.scale.x;
      if (was != null) this.g.scale.setScalar(was);
      this.wire = false; this.flash = false;
      return;
    }
    const m = this.m, n = this.n;
    m.Coat.color.set(L.coat); m.Skin.color.set(L.skin); m.Pants.color.set(L.pants || '#3b3f4a'); m.Shoes.color.set(L.shoes || '#2a2422');
    m.Eye.color.set(L.eye || '#1b1512');
    if (L.hair) m.Hair.color.set(L.hair);
    if (L.stripe) m.Stripe.color.set(L.stripe);
    n.Hair.visible = !!L.hair; n.HairLong.visible = !!L.hair && L.style === 1; n.HairBun.visible = !!L.hair && L.style === 2;
    n.Stripe.visible = !!L.stripe; n.CoatTail.visible = !!L.tail;
    this.g.scale.setScalar(this.base = L.scale || 1);
  }
  setWire(on, alpha = 0.85) {
    if (on) {
      if (!this.wm) {
        this.wm = wireMat.clone();
        this.wm.clippingPlanes = null; // Only architecture gets the cutaway.
      }
      this.wm.opacity = alpha;
    }
    if (on === this.wire) return;
    this.wire = on;
    for (const o of this.meshes) {
      o.material = on ? this.wm : this.m[o.userData.k];
      if (!this.body) o.castShadow = !on;
    }
  }
  setFlash(on) {
    if (on === this.flash) return;
    this.flash = on;
    if (this.body) {
      if (!this.wire) for (const o of this.meshes) o.material = on ? flashMaterial(o.baseMaterial) : this.m[o.userData.k];
      return;
    }
    for (const k in this.m) { this.m[k].emissive.set(on ? 0xffffff : 0x000000); this.m[k].emissiveIntensity = on ? 0.9 : 1; }
  }
  // ease one joint towards an angle
  j(name, x, z = 0, y = 0, k = 0.5) {
    const r = this.n[name].rotation;
    r.x += (x - r.x) * k; r.z += (z - r.z) * k; r.y += (y - r.y) * k;
  }
  drop() {
    this.scene.remove(this.g, this.mark);
    if (this.body) this.body.dispose();
    else for (const k in this.m) this.m[k].dispose();
    if (this.wm) this.wm.dispose();
  }
}
const MARK = {
  geo: new THREE.OctahedronGeometry(0.11), box: new THREE.BoxGeometry(0.17, 0.17, 0.17),
  // The colour language (src/ui/field.js): green is the goal, white the rest; nothing over a head is cyan any more.
  cyan: new THREE.MeshBasicMaterial({ color: 0xe8e2d4 }), amber: new THREE.MeshBasicMaterial({ color: 0x7dffb0 }),
  hollow: new THREE.MeshBasicMaterial({ color: 0x8a8d92, wireframe: true }),
};

const outfits = new WeakMap();
function lookFor(e, real = false) {
  const dress = appearance(e, real);
  let L = outfits.get(e);
  if (L && L.dress === dress && L.gen === peopleGen) return L;
  L = lookOf(e);
  L.dress = dress; L.gen = peopleGen;                // (dressed again once the people are in: peopleBehind)
  L.model = dress.model;
  if (!hasModel(L.model) && (dress.resident || dress.name === 'tick')) L.model = residentModel(nameHash(dress.name));
  if (real) {
    L.skin = dress.skin; L.hair = dress.hair;
    if (dress.name === 'wren') L.coat = '#9aa3a1';
    if (dress.name === 'oda') L.coat = '#9c8a4a';
    if (dress.name === 'tick') L.coat = '#3fa39a';
  }
  outfits.set(e, L);
  return L;
}
function lookOf(e) {
  switch (e.kind) {
    case 'player': return { coat: '#ff8a1f', skin: '#c98d62', hair: '#2c2320', pants: '#3b3340', stripe: '#ffe14d', tail: true, style: 2 };
    case 'ally': return { coat: e.color, skin: e.skin, hair: e.hair, stripe: '#ffe14d', style: hash(e.name || 'a') % 3 };
    case 'oda': return { coat: '#f6c21c', skin: '#d9a47a', hair: '#e9e4dc', pants: '#5a4a3c', stripe: '#ff8a1f', tail: true, style: 1 };
    case 'usher': {
      const L = { coat: '#fbf9f2', skin: '#fbf9f2', hair: e.host ? e.host.hair : null, pants: '#efede6', shoes: '#dddad2', eye: '#fbf9f2', tail: true, scale: 1.06, style: e.host ? hash(e.host.name || 'a') % 3 : 0 };
      if (e.variant === 'caller') { L.coat = '#f3dc9c'; L.pants = '#e6cf8f'; L.stripe = '#2b2b30'; }
      else if (e.variant === 'bulwark') { L.coat = '#dfe2e4'; L.skin = '#eceeef'; L.pants = '#c9ced1'; L.stripe = '#2b2b30'; L.scale = 1.2; }
      return L;
    }
    case 'registrar': return { coat: '#1f2a44', skin: '#f4f1ea', hair: null, pants: '#182036', shoes: '#101522', eye: '#f4f1ea', stripe: '#f4f1ea', tail: true, scale: 1.32 };
    default: { const h = hash(e.name || 'r'); return { coat: e.color, skin: e.skin, hair: e.hair, pants: PANTS[h % PANTS.length], eye: e.bot ? CYAN : undefined, style: h % 3 }; }
  }
}

// Stand a character somewhere and bend it into whatever it is doing.
// Every motion is built to read from behind as well as from the side: strikes twist the whole body
// and step into the blow, kicks go out sideways, and the stride is driven by the ground covered.
const EARSHOT = 420;
const STRIDE = 46;                                   // pixels covered by one full walk cycle (two steps)
const ease = (A, name, x, z = 0, y = 0, rate = 18) => A.j(name, x, z, y, 1 - Math.exp(-rate * A.dt));
function threatened3d(e) {
  if (e.kind === 'player') return G.ents.some(u => (u.kind === 'usher' || u.kind === 'registrar') && u.alive && !knockedDown(u) && !u.leaving && !u.away && dist2(u, e) < 230 * 230);
  if (e.kind === 'usher' || e.kind === 'registrar') return !!e.target && !e.leaving && dist2(e.target, e) < 190 * 190;
  return false;
}
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

// Adrian's window table outside the café: a little round table with two cups on it, his chair, and the empty one
// across from him that he keeps for her. Built once, the first frame the seat is known.
let cafeSet = null;
function cafeTable(seat) {
  const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: '#5b3a26', roughness: 0.7 }),
    iron = new THREE.MeshStandardMaterial({ color: '#2b2b2e', roughness: 0.5, metalness: 0.6 }),
    china = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.35 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const tx = seat.table.x * S, tz = seat.table.y * S;
  add(new THREE.CylinderGeometry(0.3, 0.3, 0.035, 24), wood, tx, KERB + 0.72, tz);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 8), iron, tx, KERB + 0.36, tz);
  add(new THREE.CylinderGeometry(0.17, 0.2, 0.025, 16), iron, tx, KERB + 0.012, tz);
  // Two cups, his and hers, each on its own side of the table.
  for (const side of [-1, 1]) {
    const cx = tx + 0.06 * side, cz = tz - 0.13 * side;
    add(new THREE.CylinderGeometry(0.045, 0.035, 0.07, 12), china, cx, KERB + 0.775, cz);
    add(new THREE.CylinderGeometry(0.075, 0.075, 0.008, 16), china, cx, KERB + 0.742, cz);
  }
  // The chairs: seat, back and legs. His faces the street; hers faces him.
  for (const c of [seat, seat.hers]) {
    const ch = new THREE.Group(); ch.position.set(c.x * S, KERB, c.y * S); ch.rotation.y = Math.PI / 2 - c.facing;
    const part = (w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; ch.add(m); };
    part(0.4, 0.04, 0.4, 0, 0.45, 0, wood); part(0.4, 0.42, 0.04, 0, 0.68, -0.19, wood);
    for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) part(0.03, 0.45, 0.03, lx, 0.225, lz, iron);
    g.add(ch);
  }
  g.traverse(clipWall);
  city.add(g);
  cafeSolids(seat);                                // and solid, like the rest of the street furniture
  return g;
}

const floorAt = (x,z) => tileAt(Math.floor(x),Math.floor(z)) === ROAD ? 0 : KERB;

function attention(A,e,guard,dt) {
  if (e === G.player) {
    if (e.channel?.anchor) return e.channel.anchor;
    if (guard && cam.foe) return cam.foe;
    if (G.dialog) return G.ents.find(t => t.name === G.dialog.speaker) || G.oda;
    return null;
  }
  // Lethe turning the whole street at once (src/grip.js) comes before anything they were looking at, a fight included.
  if (e.inStep && G.t >= e.inStep.from && G.t < e.inStep.until && e.inStep.at) return e.inStep.at;
  if (e.target && !e.leaving) return e.target;
  if (e.act?.type === 'chat' || e.act?.type === 'listen') return e.act.other;
  // Something odd just happened, and this head turned to it (src/mind/brain.js). Staring, or telling Lethe, holds it.
  if ((e.act?.type === 'watch' || e.act?.type === 'report') && e.act.other) return e.act.other;
  if (e.lookAt && e.lookUntil > G.t && !!e.lookAt.roof === !!e.roof) return e.lookAt;
  // In a ring of passers-by: the listeners at whoever is talking, the talker round at them (src/extras.js).
  if (e.attend && (e.talking || e.listening)) return e.attend;
  if (e.dazed || e.name && e.name === G.dialog?.speaker) return G.player;
  if (A.scene !== city) {
    const name = G.dialog?.speaker || hall.talk.lines[hall.talk.i]?.split(':')[0];
    if (A.identity === name) return hall.me;
    if (name) for (const actor of hallActors.values()) if (actor.identity === name) return actor.location;
    return null;
  }
  // Sample the street a few times a second. Hold a glance long enough to read.
  A.scan -= dt;
  if (A.scan <= 0) {
    A.scan = .34 + .24*A.body.motion.p.phase;
    let best = 110*110;
    A.watching = null;
    const p = G.player;
    for (const t of G.ents) {
      if (t === e || !t.alive || t.away || !!t.roof !== !!e.roof) continue;
      if (t === A.bored && G.t < A.boredUntil) continue;
      const fighting = t.atk?.phase === 'windup' || t.hitFlash > 0;
      const speaking = t.name === G.dialog?.speaker || t.act?.type === 'chat' && t.act.phase === 'do';
      // Iris draws the eye: close by, or running, or coming straight at them, more than anyone else in the street.
      let k = fighting ? .21 : speaking ? .44 : t.moving ? 1 : 2.8;
      if (t === p) {
        const v = Math.hypot(p.vx || 0, p.vy || 0), d = Math.sqrt(dist2(e,p)) || 1;
        const toward = v > 10 ? -((e.x-p.x)*(p.vx || 0)+(e.y-p.y)*(p.vy || 0))/(d*v) : 0;
        k = Math.min(k, d < 70 ? .1 : v > 90 ? .22 : toward < -.6 ? .35 : t.moving ? .6 : 1.6);
      }
      const d = dist2(e,t)*k;
      if (d < best && Math.cos(Math.atan2(t.y-e.y,t.x-e.x)-e.facing) > -.32) {
        best = d; A.watching = t;
      }
    }
    // A look is held for a couple of seconds, then let go for a while: people glance, they do not stare.
    if (A.watching !== A.prevWatch) { A.watchSince = G.t; A.prevWatch = A.watching; }
    else if (A.watching && G.t - A.watchSince > 1.6 + A.seed*.2) {
      A.bored = A.watching; A.boredUntil = G.t + 2.5 + A.seed*.3; A.watching = A.prevWatch = null;
    }
  }
  return A.watching;
}

function contactPoint(A,e,k) {
  if (!k || k === 'slam') return null;
  const attack = ATK[k];
  let t = e === G.player ? e.aimT : e.target;
  if (e === G.player && (!t || e.atk.phase === 'recover' && e.atk.t === e.atk.total && !(t.hitFlash > 0))) {
    let best = Infinity;
    for (const o of G.ents) {
      if (o === e || o.lastHitBy !== e || !(o.hitFlash > 0) || o.lastHitKind !== k) continue;
      if (dist2(o,e) < best) { t = o; best = dist2(o,e); }
    }
  }
  if (!t || t.away || !!t.roof !== !!e.roof) return null;
  const dx = t.x-e.x, dz = t.y-e.y, d = Math.hypot(dx,dz);
  if (d > attack.range+t.r && e.atk.phase !== 'windup') return null;
  if (Math.cos(Math.atan2(dz,dx)-e.facing) < Math.cos(attack.arc)) return null;
  const other = actors.get(t), y = t.roof ? A.h : floorAt(t.x*S,t.y*S);
  const zone = strikes[k][5];
  if (other?.body) return strikeSurface(A.point,other.body,t.x*S,y,t.y*S,e.x*S,e.y*S,zone);
  return A.point.set(t.x*S,y+(zone === 'head' ? .98 : zone === 'low' ? .24 : .74),t.y*S);
}

function poseBody(A,e,o,dx,dz,dt,reset) {
  const town = A.scene === city, me = e === G.player, body = A.body, s = A.input;
  const a = e.atk || IDLE, k = a.phase === 'idle' ? null : blowLook(a.kind);
  // A pass can draw a glance. Keep the feet running along the street
  // until a real threat, aim or strike needs a fighting stance.
  const passing = town && me && A.v > 3.1 && !k && !o.aim && !e.charging && !(e.stun > 0) && !(e.hitFlash > 0) &&
    !boltNear(e) && !G.ents.some(u => (u.kind === 'usher' || u.kind === 'registrar') && u.alive &&
      !u.away && !u.leaving && dist2(u,e) < 260*260 && (u.aimT > 0 || u.target === e && u.atk.phase !== 'idle'));
  const guard = town && !passing && (threatened3d(e) || e.act?.type === 'fight' || e.kind === 'ally' && e.target && dist2(e,e.target) < 110*110);
  const x = e.x*S, z = e.y*S, wr = e.wallRun, dg = e.dodge, cl = me ? e.climb : null;
  const timer = me || !town ? 1 : G.ts;
  const held = town && G.hold > 0 && (e.kind === 'usher' || e.kind === 'registrar') && !e.leaving;
  const freeze = A.stopFrame || G.code || G.help || G.over || held && !e.reaction && !(e.hitFlash > 0) && !dx && !dz;
  A.stopFrame = G.hitstop > 0;
  A.g.visible = true;
  if (freeze && !reset) return A.height;
  dt *= timer;
  const speed = reset || !dt ? 0 : Math.hypot(dx,dz)*S/dt;
  const recoil = e.hitFlash > 0 || e.stun > 0;
  const actual = !dg && !wr && !cl && !e.vault && (e.moving || recoil) ? Math.min(5.5,speed) : 0;
  // Carry the take-off velocity underneath the action. Its displacement
  // belongs to the dodge or the obstacle, not to a change of gait.
  const carried = me && (dg || wr || cl || e.vault || s.dodge || s.leap != null || s.wall != null || s.vault != null || s.climb != null);
  if (reset && me) A.v = 0;
  else if (!carried) A.v = mix(A.v,actual,actual > A.v ? 35 : 21,dt);
  const height = town ? floorAt(x,z) : 0;
  let floor = height;
  if (e.roof) {
    const b = cityB.find(c => e.x >= c.b.x && e.x <= c.b.x+c.b.pw && e.y >= c.b.y && e.y <= c.b.y+c.b.ph);
    if (b) A.lastRoof = b.h+.03;
    if (b || dg?.leap) floor = A.lastRoof;
  }
  if (me && dg?.leap) {
    // Roofs are not all one height. Plan the arc once, from the roof she leaves to the one she will land on,
    // so she rises (or falls) to it in the air instead of flying into its wall and sliding up the front.
    const u = clamp(1-dg.t/LEAP,0,1);
    if (A.leapPlan?.dg !== dg) {
      // The leap was aimed as she took off (src/roofs.js): the roof she lands on, and when she crosses into its edge.
      // Rising, she must already be up there by then. A catch or a face she hits keeps her height: the climb takes over.
      // A catch rises to the hang under that roof's coping, arriving as her hands reach it.
      const P = dg.plan, from = A.lastRoof ?? floor;
      const to = P && P.kind !== 'wall' && P.to ? cityB.find(c => c.b === P.to) : null, hang = P?.kind === 'catch';
      A.leapPlan = { dg, from, to: to ? to.h+.03+(hang ? CLIMB.lip-CLIMB.reach : 0) : from, edge: to && !hang ? clamp(dg.edgeU ?? 1,.05,1) : 1, miss: !!P?.miss };
    }
    const P = A.leapPlan, up = P.to > P.from;
    floor = P.from+(P.to-P.from)*smooth(up ? Math.min(.1,P.edge*.3) : .12, up ? Math.max(.2,P.edge*.92) : .8, u);
    if (!reset) A.h = floor;
  } else if (A.leapPlan) {
    if (e.dropT > 0) A.lastRoof = A.leapPlan.from;
    A.leapPlan = null;
    if (e.roof) A.h = floor;
  }
  // Stepping over the parapet on purpose (src/player.js roofEdge): up onto its coping first.
  if (me && e.overEdge) floor += CLIMB.lip;
  A.h0 = A.h;                                        // before easing: where a caught climb starts from
  A.h = reset ? floor : mix(A.h,floor,18,dt);
  // How far up the coping she had got when she went over: the fall starts from there.
  if (me && e.overEdge && A.lastRoof != null) A.lipH = clamp(A.h-A.lastRoof,0,CLIMB.lip);
  else if (!(e.dropT > 0)) A.lipH = 0;
  s.drop = e.dropT > 0 ? 1-e.dropT/(e.dropTotal || DROP) : null;
  // Off a wall part way up: from that height, not the roof's.
  if (s.drop != null && me && e.dropFrom != null) A.h = floor+dropHeight(e.dropFrom,s.drop,0,e.dropTotal || DROP);
  else if (s.drop != null && A.lastRoof) A.h = floor+dropHeight(A.lastRoof+(A.lipH || 0)-floor,s.drop,e.dropSpeed || 0,e.dropTotal || DROP);
  else if (me && e.landing?.big) A.h = floor;
  s.wall = wr ? clamp(wr.t/wr.total,0,1) : null;
  // The building face she is on (a wall run or a climb): how far ahead of her root it stands, in tiles.
  const face = cl || wr;
  s.wallD = face?.face != null ? Math.max(.05,(face.face-(face.ax ? e.x : e.y))*face.s*S) : null;
  s.climb = null;
  if (cl) {
    // Up the face: measured from the street she started on to the roof she is going to, so she arrives exactly.
    if (A.climbOf !== cl) {
      const ex = cl.ax ? cl.face+cl.s*cl.inset : e.x, ey = cl.ax ? e.y : cl.face+cl.s*cl.inset;
      const b = cityB.find(c => ex >= c.b.x && ex <= c.b.x+c.b.pw && ey >= c.b.y && ey <= c.b.y+c.b.ph);
      // Down off a roof the climb runs backwards, so it is measured from the street below her, not the roof she is on.
      const ox = cl.ax ? cl.face-cl.s*(cl.d0+2) : e.x, oy = cl.ax ? e.y : cl.face-cl.s*(cl.d0+2);
      const base = cl.down ? floorAt(ox*S,oy*S) : cl.caught ? A.h0 : A.h;
      A.climbOf = cl; A.climbBase = base; A.climbTop = b ? b.h+.03-base : cl.h;
      A.climbFrom = cl.caught ? A.h0 : null;         // caught mid-leap: from the height she flew in at
      if (b) A.lastRoof = b.h+.03;
    }
    const u = clamp(cl.t/cl.total,0,1);
    s.climb = u; s.climbSteps = climbSteps(A.climbTop); s.climbTop = A.climbTop; s.rise = climbHeight(u,A.climbTop);
    A.h = A.climbBase+climbHeight(u,A.climbTop);
    // Her hands take the coping over the first of the hang: ease in from where the leap had her.
    if (A.climbFrom != null) A.h += (A.climbFrom-A.h)*(1-smooth(CLIMB.catch,CLIMB.hang,u));
    s.lipY = A.climbBase+A.climbTop+CLIMB.lip-A.h;
  } else A.climbOf = null;
  const vt = e.vault; s.vault = vt ? clamp(vt.t/vt.total,0,1) : null;
  s.leap = dg?.leap ? clamp(1-dg.t/LEAP,0,1) : null;
  s.miss = !!A.leapPlan?.miss;
  s.fromLeap = s.drop != null && e.dropSpeed > 0;
  s.car = !!vt?.on.len;
  if (me && s.car) {
    // The palm meets the same spot relative to the car as it rolls.
    const plant = vaultDistance(vt,.47);
    s.plantZ = (vt.on.y + vt.ay + (vt.by-vt.ay)*plant)*S-z;
    s.plantX = (vt.on.x + vt.ax + (vt.bx-vt.ax)*plant)*S-x;
    s.plantY = A.h+vt.height;
  }
  const u = s.leap ?? s.vault;
  s.gather = me && u != null && u < .19;
  // The takeoff leg can already be swinging towards the door of a
  // parked car. Keep the toe on this side until the knee folds.
  s.lip = s.gather && vt ? (vt.approach+e.r*.6 -
    (e.x-vt.on.x-vt.ax)*vt.dx - (e.y-vt.on.y-vt.ay)*vt.dy)*S : null;
  s.blocked = !!dg?.blocked;
  s.dodge = !!dg && !dg.leap;
  s.dodgeU = s.dodge ? clamp(1-dg.t/DODGE,0,1) : 0;
  // Which way the dodge goes (a yaw, as s.yaw), how much ground it has still to cover and the pavement under its hop:
  // the near shoe lands where she will stop (src/anim/dodge.js, src/anim/ik.js dodgeFeet).
  s.dodgeDir = s.dodge ? Math.atan2(dg.dx,dg.dy) : null;
  s.dodgeRest = s.dodge && !dg.blocked ? (dodgeDistance(1)-dodgeDistance(s.dodgeU))*S*(G.slow ? .62 : 1) : 0;
  s.dodgeFloor = s.dodge ? (o.y || 0)+A.h : null;
  // On the wall: up it in three steps, then down into the coil. Off it: the kick's floating arc to the landing.
  let air = wr ? wallRise(s.wall)-WALL.sink*smooth(WALL.coil,1,s.wall) : 0;
  if (s.dodge && !s.blocked && !(e.perfectT > 0)) air = dodgeHeight(s.dodgeU);
  const off = me ? e.wallOff : null;
  s.kickAir = off ? clamp(off.t/off.total,0,1) : null;
  if (off) air = kickHeight(off.t,off.h0);
  if (wr) s.rise = air;
  // While she coils, the head and shoulders find the one she is coming off the wall at.
  s.wallAim = wr?.aim != null ? angDiff(Math.PI/2-wr.aim,Math.PI/2-e.facing) : null;
  if (me && u != null) air = airHeight(u,vt);
  else if (vt) air = (1-Math.abs(2*s.vault-1)**2.6)*(vt.h-.3);
  A.height = A.h+air;
  A.g.position.set(x,(o.y || 0)+A.height,z);
  s.ground = town && !e.roof && !vt && !air && s.drop == null && s.climb == null ? floorAt : null;
  s.reset = reset;
  // A passer-by is set dressing: past six metres from the lens it drops the foot and arm fitting and moves on every
  // other frame, past twelve on every third (people3d.js Body.skip), and it is thin: a shadow only within six metres,
  // the lighter mesh sooner (people_material.js setDetail). That keeps thirty of them within the frame budget.
  const camD2 = camera.position.distanceToSquared(A.g.position);
  s.far = !me && camD2 > (e.extra ? Math.min(Q.people.far, 6) : Q.people.far)**2;
  // Standing still and past twelve metres, every fourth frame is plenty.
  if (e.extra) { body.skipMin = camD2 > 144 ? (e.moving ? 3 : 4) : 2; body.thin = true; }
  s.gaitClock = me && G.slow && !wr && !cl && !dg?.leap ? .62 : 1;
  s.travelSpeed = me && !carried && !k ? actual : null;
  s.v = wr ? 4.8 : cl ? 0 : vt ? 3.4 : dg?.leap ? 4 : A.v;
  if (me && u != null) {
    const exit = (vt ? Math.max(55,vt.pace) : e.speed*1.18)*S;
    s.v = Math.max(A.v,exit*smooth(.02,.34,u));
    if (u > .72) A.v = mix(A.v,exit,24,dt);
    if (s.gather) s.travelSpeed = speed;
  }
  s.guard = guard;
  s.sit = !!o.sit;
  // Who is talking: the one speaking in a conversation of the street's (e.talking: residents and passers-by take turns,
  // src/agents.js and src/extras.js), or the story's speaker.
  s.talk = !!(A.identity && (G.dialog?.speaker === A.identity ||
    !town && hall.talk.lines[hall.talk.i]?.startsWith(A.identity+':'))) || (e.talking ?? (e.act?.type === 'chat' && e.act.phase === 'do'));
  s.doubt = e.awake ? 0 : e.cracked || e.lag > 0 ? 1 : (e.doubt || 0)/3;
  s.dazed = e.dazed || !town && e === hall.me && G.control !== 'tick' && hall.daze > 1;
  s.reaction = e.dying ? null : e.reaction;
  if (s.reaction && (!s.reaction.wall || s.reaction.fall)) s.v = A.v = 0; // recoil is travel of the root, never a forward run
  s.down = knockedDown(e) || !!o.fall || e.ko > 0 || e.dying > 0 || e.alive === false;
  s.dodgeSide = dg ? Math.sin(e.facing)*dg.dx-Math.cos(e.facing)*dg.dy : 0;
  s.evade = me && e.perfectT > .8 && !e.roof && !wr && !vt && !G.slidLate ? clamp(((e.perfectTotal || 2.3)-e.perfectT)/1.5,0,1) : null;
  s.charge = e.charging;
  s.raise = e.raiseT > 0 || e.callT > 0;
  s.aim = !s.raise && o.aim;
  s.busy = o.busy && !s.sit;
  s.prop = !!o.prop;
  // Under a curfew, or a street Control is watching, the shoulders come up and in (src/civic.js).
  const area = town && (e.kind === 'resident' || e.extra) && G.civic ? G.civic.areas[areaAt(e.x)] : null;
  // Control's mass look (src/grip.js): everyone turned as one, so nobody's own fidget gets in (anim/layers.js).
  s.unison = !!(e.inStep && G.t >= e.inStep.from && G.t < e.inStep.until);
  // Cowering from a fight (src/extras.js, src/agents.js scatter): hunched well down, head in the shoulders.
  s.hunch = e.cower ? 2.5 : !area || e.awake ? 0 : area.phase === 2 || area.phase === 3 ? 1 : area.phase === 1 ? .45 : 0;
  s.film = !!o.film && !s.sit && !k;
  s.landing = e.landing;
  s.yaw = dg?.leap ? Math.atan2(dg.dx,dg.dy) : Math.PI/2-e.facing;
  const t = k && me && e.aimT || (!s.far || guard ? attention(A,e,guard || passing,dt) : null);
  s.range = t && guard ? Math.sqrt(dist2(t,e))*S : null;
  s.look = t ? Math.atan2(t.x-e.x,t.y-e.y) : (me || e.moving) ? s.yaw : null;
  const heightDiff = (A.g.scale.y-(actors.get(t)?.g.scale.y || 1))*.97;
  s.nod = t ? Math.atan2(heightDiff, Math.max(.35,Math.sqrt(dist2(e,t))*S)) : 0;
  // A listener nods now and then; someone with a phone out looks down at it.
  if (e.listening && !me) s.nod += .16*Math.max(0,Math.sin(G.t*2.3+A.seed))**6;
  if (o.phone) { s.nod += .42; s.look = null; }
  // Looked at long enough, and far enough round, a standing person turns to face it (the eyes, the head, then the feet).
  if (!me && town && t && !e.moving && !guard && (e.kind === 'resident' || e.extra) && !o.busy && !o.sit && !e.act?.spot?.f && !(e.act?.type === 'work' && e.act.phase === 'do')) {
    const off = Math.abs(angDiff(s.look, s.yaw));
    A.turnFor = off > .85 && A.turnTo === t ? (A.turnFor || 0)+dt : off > .85 ? 0 : A.turnFor || 0;
    A.turnTo = t;
    if (A.turnFor > 1.1) A.faceYaw = s.look;
  } else { A.turnFor = 0; A.faceYaw = null; }
  if (A.faceYaw != null && !e.moving) s.yaw = A.faceYaw;
  if (passing && t && t === cam.foe) {
    s.look = s.yaw + .35*clamp(angDiff(s.look,s.yaw),-1,1);
  }
  if (s.reaction && !s.reaction.fall) s.yaw = body.motion.yaw ?? s.yaw;
  // In a fight a dodge on the ground keeps her eyes and chest on the one she is slipping (a sidestep, a lean back),
  // instead of whipping round to face the way she goes and back again.
  if (t && guard && !s.reaction && !dg?.leap && !wr && !k && !s.aim && !recoil && s.range < 4) s.yaw = s.look;
  // A shot fired while running away: the body holds the way it fired for the moment the pistol is up; the feet keep travelling.
  if (me && o.aim && typeof e.shotYaw === 'number' && !dg && !wr && !e.vault) s.yaw = s.look = Math.PI/2-e.shotYaw;
  if (speed > .12) A.travel = Math.atan2(dx,dz);
  s.travel = A.travel ?? s.yaw;
  if (me && town) {
    s.go = steering();
    // Traffic and separation can move her back after player.js records
    // velocity. Give the lens and the feet the same remaining travel.
    const intended = Math.hypot(e.vx || 0,e.vy || 0);
    cam.clipped = !carried && !reset && !recoil && !k && dt > 0 && speed*T < intended*.93;
    // A wall can remove the normal component before the street step
    // records velocity. Turn onto the surviving tangent on a scrape.
    if (s.go && !guard && !carried && !k && !s.reaction && !o.aim && speed > .4 &&
        Math.abs(angDiff(s.travel,s.yaw)) < .85 &&
        (Math.abs(dx) < .001 || Math.abs(dz) < .001)) s.yaw = s.look = s.travel;
    if (cam.clipped) {
      cam.vx = dx/dt; cam.vy = dz/dt;
      if (s.go && !guard && !o.aim && speed > .4) s.yaw = s.look = s.travel;
    }
  }
  s.newHit = null;
  if (e.hitFlash > 0 && (!A.wasHit || e.hitFlash > A.wasHit+.001 || s.reaction && A.reaction !== s.reaction)) {
    const angle = Math.atan2(e.kx || 0,e.ky || 0) - (body.motion.yaw ?? s.yaw);
    const speed = Math.hypot(e.kx || 0,e.ky || 0);
    s.newHit = { back: speed > 1 ? -Math.cos(angle) : 1, side: speed > 1 ? -Math.sin(angle) : 0,
      amt: clamp(.3+speed/850,.3,.94), kind: e.lastHitKind };
  }
  A.reaction = s.reaction;
  A.wasHit = e.hitFlash;
  if (k && A.attack !== a) { A.attack = a; A.blowN = (A.blowN || 0)+1; }
  s.blow = k === 'usher' && A.blowN%2 ? 'hook' : k;
  s.blowPhase = a.phase;
  const length = a.total - (a.phase === 'recover' ? a.hold || 0 : 0);
  s.blowU = clamp(1-a.t/Math.max(.001,length),0,1);
  // Give a player strike a visible anticipation pose even on the
  // input frame, without advancing contact or enemy windups.
  if (me && k && a.phase === 'windup') s.blowU = .14 + .86*s.blowU;
  s.target = town && k ? contactPoint(A,e,k) : null;
  body.update(dt,s);
  const stepN = Math.floor((body.phase+.69)%1*2);
  const landed = body.feet[0].landed ? body.feet[0] : body.feet[1].landed ? body.feet[1] : null;
  const footfall = me ? landed && body.motion.opening > .09 && !carried && s.drop == null &&
    (A.v > .45 || body.motion.brake > .2) : stepN !== A.stepN && A.v > .45;
  if (footfall && town && !s.reaction && !reset && !dg && !k && !recoil && (me ? !e.landing : !e.roof) && dist2(e,G.player) < EARSHOT**2) {
    const tile = me ? tileAt(Math.floor(landed.ball.x),Math.floor(landed.ball.z)) : tileAt(Math.floor(x),Math.floor(z));
    step(!e.roof && (tile === GRASS || tile === TREE),e,me,me ? body.motion.sprint : 0);
  }
  A.stepN = stepN;
  return A.height;
}

function pose(A, e, o = {}) {
  // A deep call can change how big someone is: they grow or shrink into it.
  const big = (A.base || 1) * clamp(mod(e, 'size'), 0.45, 2.2);
  if (Math.abs(big - A.g.scale.x) > 0.001) A.g.scale.setScalar(A.g.scale.x + (big - A.g.scale.x) * 0.09);
  // The game clock stands still on the title, but the street behind it still breathes: use real time there.
  const now = G.intro ? G.intro.clock : G.started ? G.t : performance.now() / 1000;     // (INTRO HOOK: the opening's own clock, which slows to a stop)
  const gap = A.lastT === undefined ? .016 : now-A.lastT;
  const dt = A.dt = clamp(gap,0,.05); A.lastT = now;
  const dx = e.x-(A.px ?? e.x), dz = e.y-(A.py ?? e.y), moved = Math.hypot(dx,dz);
  const reset = A.px === undefined || moved >= 40 || gap > .1;
  A.px = e.x; A.py = e.y; A.location = e;
  if (A.body) return poseBody(A,e,o,dx,dz,dt,reset);
  const v = moved < 40 ? moved / Math.max(dt, 1e-3) : 0;                 // a teleport is not a sprint
  A.v += ((e.moving && !e.dodge ? v : 0) - A.v) * (1 - Math.exp(-10 * dt));
  const amp = clamp(A.v / 70, 0, 1), run = clamp((A.v - 90) / 80, 0, 1);
  A.amp = amp;
  if (amp > 0.02) A.ph += moved / STRIDE * TAU;
  const s = Math.sin(A.ph), c = Math.cos(A.ph);
  // a footstep each time a foot comes down
  const stepN = Math.floor(A.ph / Math.PI);
  if (stepN !== A.stepN) {
    A.stepN = stepN;
    if (amp > 0.3 && A.scene === city && !e.roof && dist2(e, G.player) < EARSHOT**2) {
      const tl = tileAt(Math.floor(e.x / T), Math.floor(e.y / T));
      step(tl === GRASS || tl === TREE, e, e === G.player);
    }
  }
  // hit: a snap back for a moment, whatever else is going on
  // the moment a blow lands on this one: which way it pushed them, relative to where they face, and how hard
  let newHit = null;
  if (e.hitFlash > 0 && !A.wasHit) {
    A.hitT = 0.4;
    const kl = Math.hypot(e.kx || 0, e.ky || 0);
    if (kl > 1) {
      const fx = Math.cos(e.facing), fy = Math.sin(e.facing);
      newHit = { back: -((e.kx * fx + e.ky * fy) / kl), side: (e.kx * -fy + e.ky * fx) / kl, amt: clamp(0.35 + kl / 900, 0.35, 0.9), kind: e.lastHitKind };
    } else newHit = { back: 1, side: 0, amt: 0.35, kind: e.lastHitKind };
  }
  A.wasHit = e.hitFlash > 0;
  A.hitT = Math.max(0, (A.hitT || 0) - dt);
  const hit = A.hitT / 0.4;

  const a = e.atk || IDLE, k = a.phase !== 'idle' ? blowLook(a.kind) : null;   // the kind of the last blow is kept after it ends: ignore it
  if (k && a.phase === 'windup' && !A.winding) A.blowN = (A.blowN || 0) + 1;     // Shades alternate a cross and a hook
  A.winding = !!k && a.phase === 'windup';
  // A held blow (a flurry's last) stays at full reach for its hold, then recovers in the time left.
  const held = a.hold || 0, recT = a.total - held;
  const wind = a.phase === 'windup' ? 1 - a.t / a.total : 0, rec = a.phase === 'recover' ? (a.t > recT ? 0.92 : a.t / Math.max(0.01, recT)) : 0;
  const ext = a.phase === 'windup' ? wind : rec;    // 0 -> 1 as the blow goes out, 1 -> 0 as it comes back
  const guard = threatened3d(e) && !o.sit;
  const breathe = Math.sin(now * 1.7 + (A.seed || 0)) * 0.025;

  // ---- legs, arms and body while walking or running (or standing) ----
  let lL = -s * (0.5 + 0.35 * run) * amp, lR = -lL;
  let kL = (Math.max(0, c) * (0.9 + 0.5 * run) + 0.08) * amp, kR = (Math.max(0, -c) * (0.9 + 0.5 * run) + 0.08) * amp;
  let aL = s * (0.45 + 0.25 * run) * amp, aR = -aL;
  let fL = -0.15 - (0.25 + 1.05 * run) * amp, fR = fL, zL = 0.07, zR = -0.07, lzL = 0, lzR = 0;
  let tx = 0.04 * amp + 0.16 * run + breathe, tz = 0, ty = s * 0.14 * amp, hx = -0.06 * run, hy = -ty * 0.6, hipY = -s * 0.1 * amp, hipZ = c * 0.04 * amp;
  let yaw = 0, drop = 0, pitch = 0, roll = 0, lunge = 0, lift = Math.abs(c) * (0.025 + 0.045 * run) * amp;

  if (guard && !k && amp < 0.6) {                    // fists up, side-on, weight on the balls of the feet
    const g = 1 - amp, bob = Math.sin(now * 5.5) * 0.02 * g;
    aL = aL * amp - 0.95 * g; aR = aR * amp - 0.75 * g; fL = fL * amp - 1.9 * g; fR = fR * amp - 2.0 * g;
    zL = 0.25; zR = -0.25; ty += 0.35 * g; hipY += 0.25 * g; tx += 0.08 * g;
    lL += -0.25 * g; lR += 0.22 * g; kL += 0.3 * g; kR += 0.35 * g; drop = 0.035 * g + bob;
  }
  if (o.sit) { lL = lR = -1.5; kL = kR = 1.45; aL = aR = -0.55; fL = fR = -0.7; drop = 0.27; tx = 0.12; ty = hy = hipY = 0; }
  if (e.dazed) { hx = 0.35; tx += 0.12; fL = fR = -0.05; tz = Math.sin(now * 2.2) * 0.08; }
  if (o.busy) { aL = aR = -0.95; fL = fR = -0.8; tx = 0.15; }
  if (o.film) { aL = aR = -1.35; fL = fR = -1.5; zL = 0.3; zR = -0.3; tx = 0.05; }
  if (e.charging) { aL = aR = 0.7; fL = fR = -1.7; tx = 0.25; ty = 0.5; hipY = 0.3; drop = 0.08; }
  if (e.stun > 0 && !k) { tx = -0.3; hx = -0.35; aL = aR = 0.45; zL = 0.55; zR = -0.55; tz = Math.sin(now * 6) * 0.12; kL = kR = 0.35; drop = 0.05; }

  // ---- blows ----
  if (k === 'jab' || k === 'uppercut') {                                 // lead hand: shoulder turns in, a short step
    aL = -1.55 * ext; fL = -0.12 - 1.6 * (1 - ext); zL = 0.05; aR = -0.8; fR = -2.0; zR = -0.25;
    ty = -0.45 * ext; hipY = -0.15 * ext; tx = 0.12; lunge = 0.12 * ext; lL = -0.3; kL = 0.25; lR = 0.25; kR = 0.3;
  } else if (k === 'cross' || k === 'hook') {                        // rear hand: the hips and shoulders turn right through
    aR = -1.6 * ext; fR = -0.1 - 1.6 * (1 - ext); zR = -0.05; aL = -0.85; fL = -2.0; zL = 0.25;
    ty = 0.8 * ext; hipY = 0.4 * ext; tx = 0.18 * ext; lunge = 0.24 * ext; lL = -0.35; kL = 0.3; lR = 0.35 * ext; kR = 0.5 * ext;
  } else if (k === 'palm') {                         // both palms, the whole body behind them
    aL = aR = -1.5 * ext; fL = fR = -0.1; zL = 0.12; zR = -0.12; tx = 0.35 * ext; lunge = 0.4 * ext; lL = -0.6 * ext; kL = 0.4; lR = 0.4 * ext; drop = 0.08 * ext;
  } else if (k === 'npc' || k === 'usher' || k === 'reg') {
    if (a.phase === 'windup') {                      // a big, slow load-up: this is the tell to dodge on
      aR = 0.75 * wind; fR = -1.9 * wind; zR = -0.35 * wind; aL = -0.7; fL = -1.6;
      ty = -0.65 * wind; hipY = -0.3 * wind; tx = -0.12 * wind; lR = 0.3 * wind; kR = 0.3 * wind; lL = -0.2; kL = 0.25;
    } else {
      aR = -1.6 * rec; fR = -0.15; aL = -0.6; fL = -1.5; ty = 0.75 * rec; hipY = 0.35 * rec; tx = 0.25 * rec; lunge = 0.28 * rec; lL = -0.4 * rec; kL = 0.3;
    }
  } else if (k === 'slam') {
    if (a.phase === 'windup') { aL = aR = -3.0 * wind; fL = fR = -0.4; zL = 0.2; zR = -0.2; tx = -0.3 * wind; drop = -0.05 * wind; }
    else { aL = aR = -0.9 * rec; fL = fR = -0.2; tx = 0.6 * rec; drop = 0.18 * rec; kL = kR = 0.7 * rec; lL = lR = -0.5 * rec; }
  } else if (k === 'round' || k === 'wallkick') {    // roundhouse: the leg comes up and out to the side
    lR = -0.55 * ext; lzR = -1.35 * ext; kR = 0.25 * (1 - ext) + 0.1; lL = 0.1; kL = 0.2;
    tz = 0.45 * ext; tx = -0.1 * ext; aL = -0.4; fL = -1.6; aR = 0.3 * ext; zR = -0.6 * ext; zL = 0.5 * ext;
    if (a.phase === 'recover') yaw = (1 - rec) * 0.9;
  } else if (k === 'sweep') {                        // low spinning sweep
    lR = -0.3; lzR = -1.45 * ext; kR = 0.1; lL = -1.1 * ext; kL = 1.9 * ext; drop = 0.38 * ext;
    tx = 0.45 * ext; aL = aR = 0.3 * ext; zL = 0.9 * ext; zR = -0.9 * ext;
    if (a.phase === 'recover') yaw = (1 - rec) * TAU;
  } else if (k === 'flykick') {                      // airborne, one leg out straight
    lR = -1.55 * ext; kR = 0.05; lL = -0.6 * ext; kL = 1.7 * ext; tx = -0.3 * ext; aL = aR = 0.4 * ext; zL = 0.8; zR = -0.8;
    pitch = -0.2 * ext; lift += 0.35 * ext;
  }
  if (o.aim) { aR = -1.55; fR = 0; zR = 0; ty = 0.35; hipY = 0.15; aL = -0.4; fL = -1.2; }
  let air = 0;
  if (e.dodge) {
    if (e.dodge.leap) { const u = clamp(1 - e.dodge.t / LEAP, 0, 1); air = airHeight(u);
 lL = -1.1; lR = 0.4; kL = 1.6; kR = 1.0; aL = aR = -2.4; zL = 0.5; zR = -0.5; tx = 0.35; }
    else {                                          // a low, quick slip to the side the dodge is going
      if (!e.dodge.blocked && !(e.perfectT > 0)) air = dodgeHeight(1-e.dodge.t/DODGE);
      const side = (-Math.sin(e.facing) * e.dodge.dx + Math.cos(e.facing) * e.dodge.dy);
      tx = 0.35; tz = -side * 0.5; drop = 0.16; lL = -0.6; lR = 0.5; kL = 0.9; kR = 0.7; aL = aR = -0.3; fL = fR = -1.6; roll = -side * 0.25;
    }
  }
  if (hit > 0) { tx = tx * (1 - hit) - 0.5 * hit; hx = -0.5 * hit; aL += 0.5 * hit; aR += 0.5 * hit; zL += 0.4 * hit; zR -= 0.4 * hit; lunge -= 0.12 * hit; }

  const R = k ? 34 : 16;                             // blows snap; walking flows
  ease(A, 'LegL', lL, lzL, 0, R); ease(A, 'LegR', lR, lzR, 0, R); ease(A, 'ShinL', kL, 0, 0, R); ease(A, 'ShinR', kR, 0, 0, R);
  ease(A, 'ArmL', aL, zL, 0, R); ease(A, 'ArmR', aR, zR, 0, R); ease(A, 'ForeL', fL, 0, 0, R); ease(A, 'ForeR', fR, 0, 0, R);
  ease(A, 'Torso', tx, tz, ty, R); ease(A, 'Head', hx, 0, hy, R); ease(A, 'Hips', 0, hipZ, hipY, R);

  // height: the street, a roof, or the top of a leap between two roofs
  // On the pavement you stand a kerb higher than in the road. The Hall has no kerbs.
  let target = A.scene === city && tileAt(Math.floor(e.x / T), Math.floor(e.y / T)) !== ROAD ? KERB : 0;
  if (e.roof) {
    const b = cityB.find(c => e.x >= c.b.x && e.x <= c.b.x + c.b.pw && e.y >= c.b.y && e.y <= c.b.y + c.b.ph);
    if (b) A.lastRoof = b.h + 0.03;
    target = b || (e.dodge && e.dodge.leap) ? A.lastRoof : target;
  }
  A.h += (target - A.h) * (target > A.h ? 0.22 : 0.3);
  if (e.dropT > 0 && A.lastRoof) { const u = 1 - e.dropT / (e.dropTotal || DROP); A.h = target + dropHeight(A.lastRoof-target,u,e.dropSpeed || 0,e.dropTotal || DROP); }   // falling, faster and faster
  A.lunge += (lunge - A.lunge) * (1 - Math.exp(-30 * dt));
  A.sink += (drop - A.sink) * (1 - Math.exp(-20 * dt));
  // turn smoothly, the short way round
  const want = Math.PI / 2 - e.facing + yaw;
  if (A.yaw === undefined) A.yaw = want;
  let dy = ((want - A.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
  // Turn smoothly toward where she is going, but never faster than about 720 degrees a second outside a blow,
  // so reversing direction is a quick pivot instead of a snap.
  const turn = clamp(dy * (1 - Math.exp(-(k || e.dodge ? 40 : 14) * dt)), -(k || e.dodge ? 60 : 12.5) * dt, (k || e.dodge ? 60 : 12.5) * dt);
  A.yaw += turn;
  // Running into a turn, the body leans into it, like a runner on a bend; walking barely tilts.
  const lean = A.body && !k && !e.dodge && dt > 0 ? clamp(-turn / dt * A.v * S * 0.035, -0.2, 0.2) : 0;
  A.lean = (A.lean || 0) + (lean - (A.lean || 0)) * (1 - Math.exp(-8 * dt));
  roll += A.lean;
  const fall = A.body ? 0 : o.fall || 0;              // a real body falls down by itself
  const fx = Math.cos(e.facing) * A.lunge, fz = Math.sin(e.facing) * A.lunge;
  A.g.position.set(e.x * S + fx, (o.y || 0) + A.h + air + lift - A.sink * (A.g.scale.x) + fall * 0.12 + (e.raised || 0) * 0.45, e.y * S + fz);     // raised: held up by the Warden
  A.g.rotation.y = A.yaw;
  A.g.rotation.x = pitch - fall * Math.PI / 2;
  A.g.rotation.z = roll;
  A.g.visible = true;
  return A.h + air;
}

function actorFor(map, scene, key) {
  let A = map.get(key);
  if (!A) { A = new Actor(scene, key); map.set(key, A); }
  A.kept = A.seen = frameNo;
  return A;
}
function sweep(map) {
  for (const [k, A] of map) if (A.seen !== frameNo) {
    A.g.visible = A.mark.visible = false;
    if (frameNo - A.kept > 240) { A.drop(); map.delete(k); }
  }
}

// Someone standing on a seam the 3D city is showing (pickSeams): a floor patch, or a building gone to blueprint.
function inSeam(e) {
  if (seamFloor.some(s => e.x > s.x && e.x < s.x + s.w && e.y > s.y && e.y < s.y + s.h)) return true;
  for (const c of seamOn) if (e.x > c.b.x && e.x < c.b.x + c.b.pw && e.y > c.b.y && e.y < c.b.y + c.b.ph) return true;
  return false;
}
// Seams in 3D (src/camera.js seamWires), chosen once per set of seams: a building or two to blueprint at a time, never by
// the lens, Iris or on Max's feed; floor patches on open ground only (inside a hollow blueprint building a white slab
// showed), a few at a time, none on the feed. The 2D seams list (src/story.js) is left as it is.
const seamHits = (s, b) => s.x < b.x + b.pw && s.x + s.w > b.x && s.y < b.y + b.ph && s.y + s.h > b.y;
// A scripted climax: the Warden's grab (Filing), the Warden in the street, a count beat. Nothing may stand in front of it.
export function scriptedClimax() { return !!(G.filing || G.beat || (G.registrar && G.registrar.alive && !G.registrar.leaving)); }
function pickSeams(p) {
  // The lens moves on after the choice: a blueprint building it comes within WIRE_NEAR of goes back to brick.
  for (const c of seamOn) { const b = c.b; if (!wireAway(b.x * S, b.y * S, (b.x + b.pw) * S, (b.y + b.ph) * S, camera.position)) seamOn.delete(c); }
  if (G.seams === seamSeen) return;
  seamSeen = G.seams;
  const cand = [];
  if (G.seams.length) for (const c of cityB) { const b = c.b; if (G.seams.some(s => seamHits(s, b))) cand.push({ c, x0: b.x * S, z0: b.y * S, x1: (b.x + b.pw) * S, z1: (b.y + b.ph) * S }); }
  seamOn = new Set(seamWires(cand, camera.position, { x: p.x * S, z: p.y * S }, G.glitchLv, !!G.watch).map(o => o.c));
  seamFloor = G.watch ? [] : G.seams.filter(s => !cityB.some(c => seamHits(s, c.b))).slice(0, SEAM3D.floor);
}

/* ---------- drawing over the 3D picture ---------- */

// Bullet time, on screen: the picture goes cold and drained, the edges darken to blue-black, and thin gold seams
// drift up the edges of the frame past a scale of minute ticks (bulletTime). The colour is a filter on the 3D canvas
// itself, so it costs next to nothing.
// A blow that lands in a held frame: a white flash where it lands, and lines rushing in to it.
// A heavy blow: for two frames the world snaps to hard black and amber (a finishing blow adds two more, inverted to
// bone white and black), the way comics draw an impact; then the picture itself ripples out in a ring from where the
// blow landed.
let lastImpact = null, impFrames = 0, impBig = false;
const IMPACT_INK = 'grayscale(1) contrast(3.2) brightness(0.85)', IMPACT_TINT = ' sepia(1) saturate(1.6)';
const IMPACT = IMPACT_INK + IMPACT_TINT, IMPACT_INVERT = IMPACT_INK + ' invert(1)' + IMPACT_TINT;
function impactFrame(sw, sh) {
  const I = G.impact;
  if (I && I !== lastImpact) {
    lastImpact = I; impBig = !!I.big; impFrames = calmView() ? 0 : I.big ? 4 : 2;
    G.wave = { x: I.x, y: I.y, at: performance.now(), big: I.big };
  }
  if (impFrames > 0) {
    // The first frames hard black and amber; a finisher's last two inverted. bulletTime() puts the normal grade back after.
    glc.style.filter = impBig && impFrames <= 2 ? IMPACT_INVERT : IMPACT;
    lastGrade = -1; impFrames--;
    const q = I && project(I.x, I.y, 0.75);
    if (impBig && I && !q.behind) {
      // speed lines, thin and warm, only while the frame is held
      const R = Math.max(sw, sh);
      ctx.save(); ctx.strokeStyle = 'rgba(255,226,170,0.55)'; ctx.lineWidth = 1.5;
      for (let i = 0; i < 32; i++) {
        const a = i / 32 * TAU + (i * 0.37) % 0.2, r0 = R * (0.14 + ((i * 7) % 5) * 0.03), r1 = R * 0.72;
        ctx.beginPath(); ctx.moveTo(q.x + Math.cos(a) * r0, q.y + Math.sin(a) * r0); ctx.lineTo(q.x + Math.cos(a) * r1, q.y + Math.sin(a) * r1); ctx.stroke();
      }
      ctx.restore();
    }
  }
  shockwave(sw, sh);
}

// The shockwave: a ring of the picture, magnified a little about the impact, spreading out and fading.
// (A 2D stand-in for a distortion pass: the ring is the same frame drawn larger, clipped to an annulus.)
function shockwave(sw, sh) {
  const Wv = G.wave;
  if (!Wv || calmView()) return;
  const life = Wv.big ? 0.6 : 0.42, age = (performance.now() - Wv.at) / 1000;
  if (age > life) { G.wave = null; return; }
  const k = age / life, e = 1 - (1 - k) * (1 - k), q = project(Wv.x, Wv.y, 0.7);
  if (q.behind) return;
  const R = Math.max(sw, sh) * (Wv.big ? 0.5 : 0.26) * e + 8, w = (Wv.big ? 60 : 36) * (1 - 0.5 * k);
  const s = 1 + (Wv.big ? 0.07 : 0.04) * (1 - k);
  ctx.save();
  ctx.beginPath(); ctx.arc(q.x, q.y, R + w / 2, 0, TAU); ctx.arc(q.x, q.y, Math.max(0, R - w / 2), 0, TAU, true); ctx.clip('evenodd');
  ctx.filter = glc.style.filter || 'none';                        // so the ring matches the grade in bullet time
  const d = G.dpr || 1;
  ctx.setTransform(d * s, 0, 0, d * s, d * q.x * (1 - s), d * q.y * (1 - s));
  ctx.drawImage(glc, 0, 0, glc.width, glc.height, 0, 0, sw, sh);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = `rgba(255,226,170,${0.22 * (1 - k)})`; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(q.x, q.y, R + w / 2, 0, TAU); ctx.stroke();
  ctx.restore();
}

/* ---------- the gap between ticks: the street's rules, in gold ---------- */
// What Iris sees while the world stands still (src/climax.js G.seeing): the clean outline of every building and prop
// around her (src/rules.js: boxes and storeys, never every triangle), as thin gold lines that fade out with distance
// over the picture dimmed and drained beneath (goldTime). One set of line segments, one draw call: built the first
// time it is wanted around where she stands, capped in size, and only built again if she has gone far from there.
const RULES_R = 30, RULES_CAP = 420;                    // units: where the lines have faded out; how many things at most
export const RULES_FADE = 0.84;                         // the lines are at full strength out to this share of RULES_R
const rulesU = { c: { value: new THREE.Vector2() }, r: { value: RULES_R } };
let rules = null;
// halo: the same lines again, one pixel over and fainter, for a slight glow that keeps them readable far off (a
// 1px line on a phone's dense screen all but disappears) while staying thin. One more draw of the same geometry.
const rulesPx = { value: new THREE.Vector2() };
function rulesMaterial(halo = false) {
  const m = new THREE.LineBasicMaterial({ color: halo ? '#ffb347' : '#ffd27a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
  m.clippingPlanes = wallPlanes; m.clipIntersection = true;              // cut away with the walls nearest the camera
  m.onBeforeCompile = sh => {
    sh.uniforms.uC = rulesU.c; sh.uniforms.uR = rulesU.r;
    // Each line is drawn 0.6 of a unit nearer the eye than it is: it wins against the sills and frames standing
    // proud of the wall it outlines, and is still hidden behind a whole building in front of it.
    sh.vertexShader = 'varying vec3 vRule;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n\tvRule = (modelMatrix * vec4(transformed, 1.0)).xyz;\n\tgl_Position = projectionMatrix * vec4(mvPosition.xyz - normalize(mvPosition.xyz) * 0.6, 1.0);' +
      (halo ? '\n\tgl_Position.xy += uPx * gl_Position.w;' : ''));
    if (halo) { sh.uniforms.uPx = rulesPx; sh.vertexShader = 'uniform vec2 uPx;\n' + sh.vertexShader; }
    sh.fragmentShader = 'uniform vec2 uC;\nuniform float uR;\nvarying vec3 vRule;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
      `diffuseColor.a *= 1.0 - smoothstep(uR * ${RULES_FADE.toFixed(2)}, uR, distance(vRule.xz, uC));\n\t#include <opaque_fragment>`);
  };
  return m;
}
// The dimming under the lines. It used to be part of the page's colour grade (a CSS filter on the whole 3D canvas),
// which dimmed the lines with everything else, and with the distance fade on top the far side of the street all but
// vanished. Now the street is dimmed here, in the 3D pass, by one dark full-screen quad drawn just before the lines:
// the lines go on top at full strength. One quad, no extra pass: phone-cheap.
function rulesVeil() {
  const m = new THREE.ShaderMaterial({
    uniforms: { k: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform float k;\nvoid main() { gl_FragColor = vec4(0.07, 0.045, 0.01, 0.4 * k); }',
  });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  q.frustumCulled = false; q.renderOrder = 2; q.visible = false;
  return q;
}
function buildRules(cx, cz) {
  const { v, n } = ruleLines({ cx, cz, R: RULES_R, cap: RULES_CAP, S, KERB, GF, ST, blocks: cityB, tower: towerBox && !towerBox.isEmpty() ? towerBox : null, solids: solidList });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  if (rules) { rules.lines.geometry.dispose(); rules.lines.geometry = g; }
  else {
    const lines = new THREE.LineSegments(g, rulesMaterial()), halo = new THREE.LineSegments(g, rulesMaterial(true)), veil = rulesVeil();
    lines.frustumCulled = halo.frustumCulled = false; lines.renderOrder = 4; halo.renderOrder = 3;
    city.add(veil, halo, lines); rules = { lines, halo, veil };
  }
  rules.halo.geometry = g;
  rules.x = cx; rules.z = cz; rules.n = n;
}
function seeRules(p) {
  const k = G.seeing || 0;
  if (k < 0.01 || !p || !city) { if (rules) rules.lines.visible = rules.halo.visible = rules.veil.visible = false; return; }
  const x = p.x * S, z = p.y * S;
  if (!rules || Math.hypot(x - rules.x, z - rules.z) > RULES_R * 0.4) buildRules(x, z);
  rules.lines.visible = rules.halo.visible = rules.veil.visible = true;
  rules.lines.material.opacity = Math.min(1, k * 1.25);
  rules.halo.material.opacity = 0.4 * Math.min(1, k * 1.25);
  rulesPx.value.set(2 / Math.max(1, glc.width), 2 / Math.max(1, glc.height));      // one device pixel, in clip space
  rules.veil.material.uniforms.k.value = k;
  rulesU.c.value.set(x, z);
}
export const rulesInfo = () => rules ? { n: rules.n, segments: rules.lines.geometry.attributes.position.count / 2, visible: rules.lines.visible } : null;

const SEAMS = [];
let lastGrade = -1, seamT = 0;
export function resetGrade() { lastGrade = -1; }
// The Filing's wash and the gap's seam view (src/climax.js): the picture drains to gold.
function goldTime(sw, sh, k) {
  // In the gap the street beneath its gold lines is drained further, so the lines read as the picture.
  const g = Math.round(k * 40) / 40, dim = Math.round((G.seeing || 0) * 40) / 40, key = -10 - g - dim * 100;
  if (lastGrade !== key) {
    lastGrade = key;
    // The gap's darkening is not here any more (rulesVeil does it under the lines): this grade only drains the colour.
    glc.style.filter = `grayscale(${0.75 * g + 0.2 * dim}) sepia(${0.85 * g}) saturate(${1 + 0.7 * g - 0.5 * dim}) contrast(${1 + 0.12 * g}) brightness(${1 + 0.06 * g})`;
  }
  SEAMS.length = 0;
  const v = ctx.createRadialGradient(sw / 2, sh / 2, Math.min(sw, sh) * 0.32, sw / 2, sh / 2, Math.max(sw, sh) * 0.75);
  v.addColorStop(0, 'rgba(255,214,120,0)'); v.addColorStop(1, `rgba(60,38,6,${0.55 * k * (1 - 0.4 * dim)})`);      // lighter in the gap: it lies over the lines
  ctx.fillStyle = v; ctx.fillRect(0, 0, sw, sh);
}
function bulletTime(sw, sh, amt) {
  const gold = Math.max(G.seeing || 0, G.wash || 0);
  if (gold > 0.02) { goldTime(sw, sh, gold); return; }
  const g = Math.round(amt * 40) / 40;
  if (g !== lastGrade) {
    lastGrade = g;
    // Drained and a little hard: no hue turn, so nothing passes through a tint on the way in or out.
    glc.style.filter = g > 0 ? `saturate(${1 - 0.72 * g}) contrast(${1 + 0.2 * g}) brightness(${1 - 0.12 * g})` : '';
  }
  if (amt < 0.02) { SEAMS.length = 0; return; }
  // One gradient does both jobs: a faint cold slate over the middle and a deep blue-black at the edges.
  const v = ctx.createRadialGradient(sw / 2, sh / 2, Math.min(sw, sh) * 0.3, sw / 2, sh / 2, Math.max(sw, sh) * 0.75);
  // Steel blue: the opposite of gold, so the seams stand out against it.
  v.addColorStop(0, `rgba(34,66,116,${0.26 * amt})`); v.addColorStop(0.6, `rgba(14,28,52,${0.36 * amt})`); v.addColorStop(1, `rgba(3,7,16,${0.7 * amt})`);
  ctx.fillStyle = v; ctx.fillRect(0, 0, sw, sh);
  // Gold seams at the frame's edges: hairlines drifting slowly up past a fixed scale of minute ticks, so the eye reads
  // how slow everything has gone. Same gold as the gap's outlines (rulesMaterial): the rules showing at the corner of
  // her eye. No text, a stroke or two per seam.
  // A phone's frame is narrow: closer, livelier seams, and a slightly wider band for them, so they still read.
  const small = sw < 900, gap = small ? 15 : 22, cols = Math.ceil(sw / gap), STEP = 12, band = small ? [.16, .38] : [.2, .44];
  const seed = s => { s.v = 16 + Math.random() * 46; s.n = 90 + Math.random() * 200; s.dx = Math.random() * gap; s.on = Math.random() < (small ? 0.72 : 0.6); };
  while (SEAMS.length < cols) { const s = { y: Math.random() * sh * 1.4 }; seed(s); SEAMS.push(s); }
  const now = performance.now() / 1000, sdt = clamp(now - (seamT || now), 0, 0.05); seamT = now;   // drifts by elapsed time, at any frame rate
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = 1;
  for (let i = 0; i < cols; i++) {
    const s = SEAMS[i]; s.y -= s.v * sdt; if (s.y + s.n < 0) { s.y = sh + Math.random() * sh * 0.3; seed(s); }
    if (!s.on) continue;
    // Keep the silhouettes clear during a counter: the seams live in the edges of the frame, where relative
    // speed is easiest to see.
    const x = Math.round(i * gap + s.dx) + 0.5, edge = smooth(band[0], band[1], Math.abs(x / sw - .5));
    if (edge < .01 || s.y > sh) continue;
    const a = amt * edge, y0 = s.y, y1 = Math.min(sh, s.y + s.n);
    const gr = ctx.createLinearGradient(0, y0, 0, s.y + s.n);           // bright at the top, fading down its length
    gr.addColorStop(0, `rgba(255,226,160,${a})`); gr.addColorStop(0.35, `rgba(255,186,90,${0.55 * a})`); gr.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.strokeStyle = gr; ctx.lineWidth = 4; ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();   // a soft glow
    ctx.lineWidth = 1; ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1);
    // The ticks stay put on the screen; the seam slides past them and lights the ones it covers. Every fifth is longer.
    for (let t = Math.ceil(y0 / STEP) * STEP; t < y1; t += STEP) { const L = (t / STEP) % 5 ? 2 : 5; ctx.moveTo(x - L, t + 0.5); ctx.lineTo(x + L, t + 0.5); }
    ctx.stroke();
    ctx.fillStyle = `rgba(255,242,214,${a})`; ctx.fillRect(x - 0.5, y0 - 4, 1, 8); ctx.fillRect(x - 3.5, y0 - 0.5, 7, 1);   // a glint at its head
  }
  ctx.restore();
}

function groundArc(x, y, r, a0, a1, h = 0.04, close = false) {
  const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) * 6)), pts = close ? [[x, y, h]] : [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r, h]); }
  ctx.beginPath();
  if (close) return poly(pts);
  for (let i = 1; i < pts.length; i++) seg(...pts[i - 1], ...pts[i]);
  return true;
}

// The mark everything in a fight is drawn with: short strokes standing on an arc, like the edge of a watch face.
// Every fifth is longer. `lit` (0..1) is how much of the arc is struck; the rest is left faint.
function tickArc(x, y, r, a0, a1, h, len, rgb, alpha, wide, lit = 1, gap = 0.1) {
  const n = Math.max(4, Math.round((a1 - a0) / gap));
  for (let pass = 0; pass < 2; pass++) {               // faint ones first, then the struck ones in one stroke each
    ctx.beginPath(); let any = false;
    for (let i = 0; i <= n; i++) {
      if ((i / n <= lit) !== !!pass) continue;
      const a = a0 + (a1 - a0) * i / n, l = i % 5 ? len : len * 1.9, ca = Math.cos(a), sa = Math.sin(a);
      if (seg(x + ca * r, y + sa * r, h, x + ca * (r + l), y + sa * (r + l), h)) any = true;
    }
    if (any) { ctx.strokeStyle = `rgba(${rgb},${pass ? alpha : alpha * 0.25})`; ctx.lineWidth = wide; ctx.stroke(); }
  }
}
const BONE_RGB = '250,243,228', RED_RGB = '226,62,36', GOLD_RGB = '242,196,107';
// A ring's colour as tickArc takes it: its own, but for white (bone, the street's ink) and the Hall's cyan (lifted).
const ringRGBs = new Map();
export function ringRGB(hex) {
  if (!hex || hex === '#ffffff' || hex === '#fff') return BONE_RGB;
  if (hex === '#2aa7c9') return '160,225,240';
  let v = ringRGBs.get(hex);
  if (!v) { const n = parseInt(hex.slice(1).padEnd(6, '0').slice(0, 6), 16); v = `${n >> 16 & 255},${n >> 8 & 255},${n & 255}`; ringRGBs.set(hex, v); }
  return v;
}

// Gone or going: no threat drawn over them.
const gone = e => !!e.leaving || e.dying > 0 || e.alive === false;
// Stunned, or held by Stop: that blow is not coming, so it shows no tell (as threatened() in player.js).
const frozen = e => e.stun > 0 || (G.hold > 0 && (e.kind === 'usher' || e.kind === 'registrar'));
// The rendered floor (street, kerb or roof) under whoever an effect belongs to, and how tall they are drawn.
const floorOf = e => actors.get(e)?.h ?? 0;
const tallOf = e => actors.get(e)?.g.scale.y ?? (e.r / 10) * (e.kind === 'registrar' ? 1.32 : 1);
const MUZZLE = 0.838;                                   // the aimed hand's height, as a share of the body (anim/contact.js)
const barSeen = new WeakMap();                          // a resident's hp, and when it last changed

function overlayCity(list, heights) {
  const p = G.player, u = clamp(pxPerUnit / 70, 0.9, 1.6);   // how big to draw marks and lettering, near Iris
  // Under a dialog, help or the loom the fight's passing marks are not drawn: they wait.
  const paused = !!(G.dialog || G.help || G.code);
  // Marks over someone behind a building are not drawn either. One look per person per frame.
  const vis = new Map();
  const sees = e => { if (!vis.has(e)) vis.set(e, seen(e.x, e.y, (heights.get(e) ?? floorOf(e)) + 0.9)); return vis.get(e); };
  if (!paused) for (const e of list) {
    const a = e.atk, A = a && a.kind ? ATK[a.kind] : null, hh = heights.get(e) || 0;
    if (G.seeing > 0.05 && (e.kind === 'usher' || e.kind === 'registrar') && a && a.phase !== 'windup' && !e.kneel && e.target && !gone(e) && sees(e)) {
      // Seeing the rules: where its next blow will go, before it has decided to throw it.
      const G2 = ATK[e.kind === 'registrar' ? 'reg' : 'usher'], R = G2.range * Math.sqrt(mod(e, 'size')) + (e.target.r ?? 10), at = Math.atan2(e.target.y - e.y, e.target.x - e.x);
      ctx.fillStyle = `rgba(${GOLD_RGB},${0.08 * G.seeing})`;
      groundArc(e.x, e.y, R, at - G2.arc, at + G2.arc, hh + 0.04, true); ctx.fill();
      tickArc(e.x, e.y, R, at - G2.arc, at + G2.arc, hh + 0.05, 4, GOLD_RGB, 0.45 * G.seeing, 1.4 * u, 1);
    }
    if (!A || gone(e) || !sees(e)) continue;
    const reach = A.range * Math.sqrt(mod(e, 'size'));     // the same reach combat.js uses
    if (e.kind !== 'player' && a.phase === 'windup' && !frozen(e)) {    // where the blow will land, so it can be read and dodged
      const prog = 1 - a.t / a.total, R = reach + (e.target?.r ?? 10);
      const ink = G.seeing > 0.3 ? GOLD_RGB : RED_RGB;        // in the seam view a coming blow is one more gold line
      ctx.fillStyle = `rgba(${ink},${0.06 + prog * 0.16})`;
      groundArc(e.x, e.y, R, e.facing - A.arc, e.facing + A.arc, hh + 0.04, true); ctx.fill();
      // The edge counts round toward the moment it lands: when the last stroke is lit, it hits.
      // A firm wind-up (src/combat.js HURT: a jab does not break it) draws its edge heavier: dodge this one.
      tickArc(e.x, e.y, R, e.facing - A.arc, e.facing + A.arc, hh + 0.05, 5, ink, 0.95, (a.firm ? 3.4 : 2) * u, prog);
    }
    const k = a.kind;
    if (a.phase === 'recover' && (k === 'round' || k === 'sweep' || k === 'slam' || k === 'flykick' || k === 'wallkick')) {
      // The swing leaves its path behind as strokes that go out one by one, the oldest first.
      const rec = a.t / a.total, span = A.arc * 2;
      tickArc(e.x, e.y, reach - 12, e.facing - A.arc + span * (1 - rec) * 0.8, e.facing + A.arc, hh + 0.5, 3 + 5 * rec, e.kind === 'player' ? BONE_RGB : RED_RGB, rec * 0.85, (0.8 + 0.7 * rec) * u, 1, 0.07);
    }
  }
  ctx.lineCap = 'butt';

  // The tell: the instant an enemy's blow can be beaten, a hard glint flashes at its head (dodge now, or hit first).
  if (!paused) for (const e of list) {
    if (!telling(e, p) || gone(e) || frozen(e)) continue;
    const a = e.atk;
    if (!a.told) { a.told = true; sfx('tell', e); }       // panned to where it is coming from (src/audio.js tellPan)
    if (!sees(e)) continue;
    const k = clamp(a.t / TELL, 0, 1), q = project(e.x, e.y, (heights.get(e) || 0) + 1.15 * tallOf(e));
    const r = (5 + 16 * k) * u, w = 1.6 * u;
    ctx.globalAlpha = 0.35 + 0.65 * k; ctx.fillStyle = '#f4fff8';
    ctx.beginPath(); ctx.moveTo(q.x, q.y - r); ctx.lineTo(q.x + w, q.y - w); ctx.lineTo(q.x + r, q.y); ctx.lineTo(q.x + w, q.y + w);
    ctx.lineTo(q.x, q.y + r); ctx.lineTo(q.x - w, q.y + w); ctx.lineTo(q.x - r, q.y); ctx.lineTo(q.x - w, q.y - w); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (!paused) for (const g of G.ushers) if (g.aimT > 0 && g.target && g.variant !== 'caller' && !gone(g) && !g.away && sees(g)) {
    ctx.globalAlpha = 0.3 + 0.6 * Math.max(0, 1 - g.aimT / PISTOL.aim); ctx.strokeStyle = '#e0604a'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]);
    ctx.beginPath();
    if (seg(g.x, g.y, floorOf(g) + MUZZLE * tallOf(g), g.target.x, g.target.y, floorOf(g.target) + 0.62)) ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  const bt = G.bt ?? clamp((1 - G.ts) / 0.78, 0, 1);    // how much bullet time is showing (a finisher's dip is not it)
  if (!paused) for (const s of G.shots) {
    // A bolt flies at the height of the hand that fired it.
    if (s.h == null) { s.fl = s.owner ? floorOf(s.owner) : 0; s.h = s.owner ? s.fl + MUZZLE * tallOf(s.owner) : 0.62; }
    // A stopped bolt hangs, turning slowly in a ring of rippled air; then it drops to the stone and fades.
    const fallK = s.stopped && s.fallT ? clamp(s.fallT / 0.32, 0, 1) : 0;
    const hz = s.h + (s.fl + 0.04 - s.h) * fallK * fallK;
    if (!seen(s.x, s.y, hz)) continue;
    const k = s.stopped ? Math.min(1, Math.max(0, (s.life - s.t) / 0.8)) : 1, a = Math.atan2(s.vy, s.vx), q = project(s.x, s.y, hz);
    if (q.behind) continue;
    if (s.stopped && s.hang > 0) {
      const ph = (performance.now() / 1000 * 0.9 + (s.spin || 0)) % 1;
      ctx.strokeStyle = `rgba(190,240,255,${0.55 * (1 - ph)})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(q.x, q.y, (6 + ph * 22) * u, (3 + ph * 11) * u, 0, 0, TAU); ctx.stroke();
      const sp = Math.cos(s.spin || 0) * 7 * u;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(q.x - sp, q.y - 1.5 * u); ctx.lineTo(q.x + sp, q.y + 1.5 * u); ctx.stroke();
    }
    ctx.globalAlpha = k;
    if (!s.stopped) {
      // In bullet time a shot drags a long wake behind it, but never longer than the way it has come.
      const flown = s.sx != null ? Math.hypot(s.x - s.sx, s.y - s.sy) : s.t * Math.hypot(s.vx, s.vy);
      const tl = Math.min(26 + 140 * bt, flown);
      ctx.strokeStyle = s.foe ? 'rgba(255,255,255,0.7)' : 'rgba(255,179,92,0.75)'; ctx.lineWidth = 3.5 * u;
      ctx.beginPath();
      if (tl > 0.5 && seg(s.x, s.y, hz, s.x - Math.cos(a) * tl, s.y - Math.sin(a) * tl, hz)) ctx.stroke();
    }
    ctx.fillStyle = s.foe ? '#ffffff' : '#ffb35c'; ctx.beginPath(); ctx.arc(q.x, q.y, 4.5 * u, 0, TAU); ctx.fill();
    ctx.strokeStyle = s.foe ? CYAN : '#3a2e2a'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (!paused) for (const f of G.fx) {
    const k = f.t / f.life;
    // Effects stand on the floor of whoever made them (a roof, too), taken when they first show.
    // A pistol's flash sits at the hand that fired it.
    if (f.h == null) {
      const o = f.owner, shot = f.muzzle || f.type === 'muzzle';
      f.h = o ? floorOf(o) : 0; f.lift = shot && o ? MUZZLE * tallOf(o) : 0.06;
    }
    if (f.type === 'spark') {                         // a fleck drawn along the way it flies
      if (!seen(f.x, f.y, f.h + 0.62)) continue;
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = f.color; ctx.lineWidth = 2 * u * (1 - k * 0.6);
      ctx.beginPath();
      if (seg(f.x, f.y, f.h + 0.62, f.x - f.vx * 0.035, f.y - f.vy * 0.035, f.h + 0.62)) ctx.stroke();
    }
    else if (f.type === 'dust') {
      // Grit thrown up by a landing: low, spreading, fading.
      const q = project(f.x, f.y, f.h + 0.05 + 0.12 * k), r = (f.big ? 7 : 4) * (0.6 + 1.6 * k) * u;
      if (q.behind || !seen(f.x, f.y, f.h + 0.6)) continue;
      ctx.globalAlpha = 0.45 * (1 - k) * (1 - k); ctx.fillStyle = '#d9cbb0'; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.fill();
    }
    else if (f.type === 'ring' || f.type === 'muzzle') {
      if (!seen(f.x, f.y, f.h + 0.6)) continue;
      // In its own colour (the UI's language: red a danger tell, green an ally's act, gold a hack, cyan the Hall); a
      // `close` ring (a tell) shrinks in on its owner over its whole life and brightens as it comes, the rest spread.
      const cl = !!f.close, rad = cl ? Math.max(3, (f.r || 40) * (1 - k) ** 1.3) : (f.r || 2) + (1 - (1 - k) ** 2) * 50;
      ctx.globalAlpha = 1; tickArc(f.x, f.y, rad, 0, TAU, f.h + f.lift, cl ? 2 + 3 * k : 2 + 3 * (1 - k), ringRGB(f.color), cl ? 0.35 + 0.55 * k : (1 - k) * 0.6, 1.1 * u, 1, TAU / 60);
    }
  }
  ctx.globalAlpha = 1;

  // slow motion: clock ticks radiate from Iris
  const amt = bt;
  bulletTime(view.w, view.h, amt);
  if (paused) { impFrames = 0; G.wave = null; } else impactFrame(view.w, view.h);
  if (amt > 0.02) {
    const ph0 = heights.get(p) || 0;
    for (let ring = 0; ring < 3; ring++) {
      const ph = (G.t * 0.55 + ring / 3) % 1, R = 34 + ph * 190;
      ctx.strokeStyle = `rgba(42,167,201,${(1 - ph) * 0.8 * amt})`; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU - Math.PI / 2, len = i % 3 === 0 ? 14 : 7;
        seg(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R, ph0 + 0.05, p.x + Math.cos(a) * (R + len), p.y + Math.sin(a) * (R + len), ph0 + 0.05);
      }
      ctx.stroke();
    }
  }

  // things floating over heads
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const e of list) {
    if (!sees(e)) continue;
    const hh = heights.get(e) || 0, tall = tallOf(e);
    if (e.kind === 'resident' && e.dazed && !e.dying) {
      const q = project(e.x, e.y, hh + 1.38 * tall);
      // Following Iris: an ally, green. Awake and lost: plain information, never the danger colour (src/ui/field.js).
      ctx.fillStyle = e.follow ? '#2f8f5b' : '#4a4d52'; ctx.font = `800 ${Math.round(15 * u)}px ${SIGN}`;
      ctx.strokeStyle = 'rgba(251,243,228,0.9)'; ctx.lineWidth = 3;
      const tx = q.x + (e.follow ? 0 : Math.sin(G.t * 9 + e.x) * 1.5), txt = e.follow ? '››' : '?';
      ctx.strokeText(txt, tx, q.y); ctx.fillText(txt, tx, q.y);
    }
    // A resident's strokes go once they have healed, or a few seconds after the last blow.
    let bar = barSeen.get(e);
    if (!bar || bar.hp !== e.hp) barSeen.set(e, bar = { hp: e.hp, at: G.t });
    const fresh = e.kind !== 'resident' || G.t - bar.at < 6;
    if (fresh && e.hp < e.maxHp && e.hp > 0 && e.kind !== 'player' && e.kind !== 'registrar' && !e.dying) {
      // Ten strokes over the head; each one gone is a tenth of them.
      const q = project(e.x, e.y, hh + 1.22 * tall), gap = 3.6 * u, left = Math.ceil(e.hp / e.maxHp * 10), x0 = Math.round(q.x - gap * 4.5);
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass ? `rgb(${BONE_RGB})` : 'rgba(20,16,14,0.75)'; ctx.lineWidth = (pass ? 1.6 : 3.6) * u; ctx.beginPath();
        for (let i = 0; i < (pass ? left : 10); i++) { const l = (i % 5 ? 6 : 9) * u; ctx.moveTo(x0 + i * gap, q.y + 2); ctx.lineTo(x0 + i * gap, q.y + 2 - l); }
        ctx.stroke();
      }
    }
  }
  // What a blow did: a light numeral that jumps out and settles. Words are small and widely spaced.
  // A floater keeps its owner's spot on the map; it stands on the owner's floor and rises on screen, not across the map.
  const plates = [];                                  // the speech plates drawn so far this frame, never one over another
  // The fight's callouts and the blows' numbers (src/ui/callouts.js) are drawn after the HUD (drawCallouts), so they
  // keep clear of this frame's prompts and tags; here: speech, and every other word over a head (a row each).
  late.u = u; late.on = !paused;
  if (!paused) for (const f of G.floaters) {
    if (inChannel(f)) continue;
    f.h ??= f.owner ? floorOf(f.owner) : 0;
    const at = floatAt(f); if (!at) continue;
    const fx = at.x, fy = at.y;
    const q = project(fx, fy, f.h + 1.0), k = f.t / f.life;
    if (q.behind || !seen(fx, fy, f.h + 1.0)) continue;
    if (f.tone === 'say') {
      // Something said in the street: over the speaker's head, sentence case on a soft dark plate, drifting a little.
      const o = f.owner, h = (o && heightsSay.get(o)) ?? f.h, x0 = o ? o.x : f.x, y0 = o ? o.y : f.y;
      const qs = project(x0, y0, h + 1.42);
      if (qs.behind) continue;
      ctx.globalAlpha = Math.min(1, f.t / 0.15, (1 - k) * 3);
      ctx.font = `italic 500 ${Math.round(13 * u)}px ${SIGN}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      const w = ctx.measureText(f.text).width, pad = 7 * u, bw = w + 2 * pad, bh = 21 * u;
      // Whole on the glass (src/ui/boxes.js), and two speakers close together: the later line above the earlier one.
      const at = placeSpeech(qs.x, qs.y - 6 * u * Math.min(1, f.t / 0.3), bw, bh, plates, view.w, view.h, u, thumbs.safe);
      if (!at) continue;                                // (its speaker off screen, or no clear place for it)
      const x = at.x, y = at.y;
      ctx.fillStyle = 'rgba(16,14,13,0.62)';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2 - pad, y - 10.5 * u, w + 2 * pad, 21 * u, 10 * u) : ctx.rect(x - w / 2 - pad, y - 10.5 * u, w + 2 * pad, 21 * u); ctx.fill();
      ctx.fillStyle = `rgb(${BONE_RGB})`; ctx.fillText(f.text, x, y);
      continue;
    }
    if (f.row == null) {                                // words that show together take a row each
      const taken = new Set();
      for (const o of G.floaters) if (o !== f && o.row != null && !inChannel(o) && o.tone !== 'say' && o.t < o.life && Math.hypot(o.x - f.x, o.y - f.y) < 48) taken.add(o.row);
      f.row = 0; while (taken.has(f.row)) f.row++;
    }
    ctx.globalAlpha = Math.min(1, (1 - k) * 2);
    ctx.font = `700 ${Math.round(11 * u)}px ${SIGN}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(2.6 * u).toFixed(1)}px`;
    ctx.strokeStyle = 'rgba(20,16,14,0.8)'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.fillStyle = f.text === 'BETWEEN TICKS' ? '#ff6a4a' : `rgb(${BONE_RGB})`;
    const g = onGlass(q.x, q.y - (1 - (1 - k) ** 3) * 26 * u - 66 * u - f.row * 17 * u, ctx.measureText(f.text).width + 6, 15 * u, view.w, view.h, 6 * u, thumbs.safe);
    if (g) { ctx.strokeText(f.text, g.x, g.y); ctx.fillText(f.text, g.x, g.y); }
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.globalAlpha = 1;
  return amt;
}

// Off the screen, a blow winding up at her or a pistol aimed at her: a small red chevron at the edge (src/ui/threats.js).
// After the HUD, like the callouts, so it can keep clear of this frame's prompts and tags (G.tagBoxes).
function drawEdgeThreats() {
  const p = G.player;
  // (Not while Max holds them still, nor while he is the one being played.)
  if (!p || !G.is3d || G.realm !== 'sim' || p.ko > 0 || G.dialog || G.help || G.code || G.over || G.hold > 0 || G.control === 'tick') return;
  const foes = G.registrar ? [...G.ushers, G.registrar] : G.ushers, sw = view.w, sh = view.h;
  const where = e => {
    const h = floorOf(e) + 0.9, q = project(e.x, e.y, h);
    if (!q.behind) return q.x > 6 && q.x < sw - 6 && q.y > 6 && q.y < sh - 6 ? { on: true } : { dx: q.x - sw / 2, dy: q.y - sh / 2 };
    inView(e.x, e.y, h, cA); return { dx: cA.x, dy: Math.abs(cA.z) + 0.01 };      // behind the camera: towards the bottom, on its side
  };
  for (const t of edgeThreats(p, foes.filter(e => !frozen(e)), where, sw, sh, G.tagBoxes || [])) drawThreat(ctx, t, RED_RGB);
}
// The fight's callouts, after the HUD has laid out this frame's prompts and tags (src/ui/field.js G.tagBoxes): the newest
// word large, an older one fading in a blink, one number per person, one overlay in slow motion (src/ui/callouts.js).
const late = { u: 1, on: false };
function drawCallouts() {
  if (!late.on) return;
  late.on = false;
  const u = late.u, shown = arrange(G.floaters, { slow: !!G.slow });
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const f of G.floaters) {
    const how = shown.get(f);
    if (!how) continue;
    f.h ??= f.owner ? floorOf(f.owner) : 0;
    const dmg = f.tone === 'dmg';
    // A blow's number rides on whoever took it. Iris's own hurt is her health on the HUD: no number over her.
    const at = floatAt(f); if (!at) continue;
    const fx = at.x, fy = at.y;
    const q = project(fx, fy, f.h + 1.0), k = f.t / f.life, pop = 1 + 0.7 * Math.max(0, 1 - f.t / 0.1);
    if (q.behind || !seen(fx, fy, f.h + 1.0)) continue;
    ctx.globalAlpha = Math.min(1, (1 - k) * 2) * how.alpha;
    const sz = (dmg ? (Number(f.text) >= 14 ? 30 : 21) * pop : 11 * (how.lead ? pop * 0.6 + 0.4 : 1)) * how.scale * u;
    ctx.font = dmg ? `300 ${Math.round(sz)}px ${SIGN}` : `700 ${Math.round(sz)}px ${SIGN}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = dmg ? '-0.5px' : `${(2.6 * u).toFixed(1)}px`;
    ctx.strokeStyle = 'rgba(20,16,14,0.8)'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.fillStyle = f.gold ? FLOAT_GOLD : f.text === 'COUNTER' || f.text === 'BETWEEN TICKS' ? '#ff6a4a' : `rgb(${BONE_RGB})`;      // gold: a lesson's NOW (src/lessons.js)
    let y = q.y - (1 - (1 - k) ** 3) * 26 * u - (dmg ? 44 : 66) * u - how.row * (dmg ? 26 : 17) * u;
    const tw = ctx.measureText(f.text).width + 8, g0 = onGlass(q.x, y, tw, sz + 6, view.w, view.h, 6 * u, thumbs.safe);
    if (!g0) continue;                                  // (whoever it is over is off screen)
    const cx = g0.x;
    if (how.lead && G.tagBoxes?.length) y = clearOf(cx, y, tw, sz + 6, G.tagBoxes, 70);
    y = onGlass(cx, y, tw, sz + 6, view.w, view.h, 6 * u, thumbs.safe, Infinity).y;
    ctx.strokeText(f.text, cx, y); ctx.fillText(f.text, cx, y);
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.globalAlpha = 1;
}

/* ---------- camera ---------- */

// A third-person camera on Iris's shoulder. The mouse turns it (once a click has captured the pointer),
// the arrow keys turn it too, the wheel pulls it in or out. Nearby walls open around the lens.
const F = makeFeel();
const cam = { yaw: -1.1, pitch: 0.26, want: 5.4, zoomTo: null, cur: 5.4, lastT: 0, cf: 0, fx: 0, fz: 0, foe: null, bt: 0, bf: 0, btOn: false, btSide: 1, dive: 0 };
const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
// Calm camera or the system's reduced motion (Batch H stream C: the system setting stopped the swing and the vault lift
// but not the shake, the punch-in, the impact frames or the shockwave). One test for all of them: src/switching.js still.
function calmView() { return stillView(); }

// Set shots for two scenes. The follow camera eases over to them and back out again; with Calm camera or reduced
// motion it cuts instead. The clock: Charon's choice at the tower (src/story.js marks the pages shot 'clock'), held
// on the face that looks towards Iris, from low in the square. The table: Iris sitting across from her father at the
// café (p.seated, src/player.js), from the side so both of them and the table are in the picture.
const CLOCK_SHOT = { eye: new THREE.Vector3(), at: new THREE.Vector3() }, SEAT_SHOT = { eye: new THREE.Vector3(), at: new THREE.Vector3() };
const shotLook = new THREE.Vector3(), HALL_SHOT = { eye: new THREE.Vector3(), at: new THREE.Vector3() };
// Who is talking in a locked scene in the Hall, and where they are: Charon on her stool at the lamp, Argus at his desk.
// A line from anyone else (Iris thinking, the Drone) keeps the last speaker in the shot.
let hallSpeaker = null;
function hallShot() {
  const d = G.dialog, m = hall.me;
  if (!d || !d.locked || !m) { hallSpeaker = null; return null; }
  const cp = hall.camp, cs = hall.console;
  if (d.speaker === Nm.ruth) hallSpeaker = { x: cp.x + Math.cos(-2.4) * 34, y: cp.y + Math.sin(-2.4) * 34 };
  else if (d.speaker === Nm.max && cs) hallSpeaker = { x: cs.x, y: cs.y + 24 };
  const o = hallSpeaker;
  if (!o) return null;
  // A two-shot from the side of the line between them, standing back far enough for both, and looking a little
  // below them, so both sit in the upper three quarters of the picture, clear of the dialogue panel.
  const ax = m.x * S, az = m.y * S, bx = o.x * S, bz = o.y * S, mx = (ax + bx) / 2, mz = (az + bz) / 2;
  const sep = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / sep, nz = (bx - ax) / sep;
  const toCam = (camera.position.x - mx) * nx + (camera.position.z - mz) * nz;          // keep to the side the camera is on
  let side = toCam >= 0 ? 1 : -1, D = Math.max(3, sep * 0.95 + 2);
  const clear = (k, d) => !solidHall(mx + nx * k * d, 2.4, mz + nz * k * d);
  if (!clear(side, D) && clear(-side, D)) side = -side;
  while (D > 2.2 && !clear(side, D)) D -= 0.25;
  HALL_SHOT.eye.set(mx + nx * side * D, 2.3, mz + nz * side * D);
  HALL_SHOT.at.set(mx, 0.55, mz);
  return HALL_SHOT;
}
function sceneShot() {
  const p = G.player;
  if (G.realm === 'real') return hallShot();
  if (!p || G.realm !== 'sim') return null;
  // (Also for a moment when she looks at the clock in the first afternoon, and when it ticks to four eleven: G.clockLook.)
  if (G.dialog?.shot === 'clock' || G.clockLook > G.t) {
    const tx = plaza.tower.x * S, tz = plaza.tower.y * S, ox = p.x * S - tx, oz = p.y * S - tz;
    const [nx, nz] = [[0, 1], [0, -1], [1, 0], [-1, 0]].reduce((b, n) => n[0] * ox + n[1] * oz > b[0] * ox + b[1] * oz ? n : b);
    const fy = KERB + 4.45 * TOWER_K, fx = tx + nx * 0.975 * TOWER_K, fz = tz + nz * 0.975 * TOWER_K;
    let d = 10;                                       // stand back as far as the square allows
    while (d > 4 && (solidCity(fx + nx * d, KERB + 2.2, fz + nz * d) || solidCity(fx + nx * d * 0.6, KERB + 3, fz + nz * d * 0.6))) d -= 0.5;
    CLOCK_SHOT.eye.set(fx + nx * d, KERB + 2.2, fz + nz * d); CLOCK_SHOT.at.set(fx, fy - 0.9, fz);
    return CLOCK_SHOT;
  }
  const seat = G.cafeSeat, me = p.seated;
  if (me && seat && seat.table && Math.hypot(p.x - me.x, p.y - me.y) < 6) {
    const tx = seat.table.x * S, tz = seat.table.y * S, ax = (seat.x - seat.hers.x), az = (seat.y - seat.hers.y), L = Math.hypot(ax, az) || 1;
    const sx = -az / L, sz = ax / L;                // across the line between the two chairs
    const open = k => !solidCity(tx + sx * k * 2.7, KERB + 1.5, tz + sz * k * 2.7) && !solidCity(tx + sx * k * 1.4, KERB + 1.5, tz + sz * k * 1.4);
    const side = open(1) ? 1 : open(-1) ? -1 : 1;
    SEAT_SHOT.eye.set(tx + sx * side * 2.7 - ax / L * 0.35, KERB + 1.55, tz + sz * side * 2.7 - az / L * 0.35);
    SEAT_SHOT.at.set(tx, KERB + 0.95, tz);
    return SEAT_SHOT;
  }
  return null;
}
function shotBlend(dt, still, lx, ly, lz) {
  const want = sceneShot();
  if (want) cam.shot = want;                         // the last one is kept, to ease back out of
  const goal = want ? 1 : 0;
  cam.shotK = still ? goal : clamp((cam.shotK || 0) + (goal ? dt / 1.1 : -dt / 0.9), 0, 1);
  if (!cam.shotK || !cam.shot) return;
  const e = cam.shotK * cam.shotK * (3 - 2 * cam.shotK);
  camera.position.lerp(cam.shot.eye, e);
  camera.lookAt(shotLook.set(lx, ly, lz).lerp(cam.shot.at, e));
}
export const shotInfo = () => ({ k: cam.shotK || 0, kind: cam.shot === CLOCK_SHOT ? 'clock' : cam.shot === SEAT_SHOT ? 'seat' : cam.shot === HALL_SHOT ? 'hall' : null });

function solidCity(x, y, z) {
  if (y < 0.15) return true;
  const tx = Math.floor(x), tz = Math.floor(z);
  if (tx < 0 || tz < 0 || tx >= W || tz >= H) return y < 70;           // the rest of the city, past the edge
  return y < heightGrid[tz * W + tx];
}
// The clock tower alone, a little fatter than it is (the lens is not a point), up to the weathervane.
export function solidTower(x, y, z) {
  const tx = plaza.tower.x * S, tz = plaza.tower.y * S, half = TOWER_HALF * S + 0.25;
  return Math.abs(x - tx) < half && Math.abs(z - tz) < half && y < KERB + TOP * TOWER_K + 0.2;
}
function solidHall(x, y, z) {
  return y < 0.15 || y > HALL_H - 0.4 || x < 0.35 || z < 0.35 || x > HW * S - 0.35 || z > HH * S - 0.35;
}

let snapNext = false;
function aim(tx, ty, h, snap, solid = solidCity) {
  if (snapNext) { snap = true; snapNext = false; }
  const now = performance.now(), dt = Math.min(0.05, cam.lastT ? (now - cam.lastT) / 1000 : 0.016);
  cam.lastT = now;
  if (G.started && !G.code && !G.help && !G.over) {
    cam.yaw += look.dx * LOOK_X; cam.pitch += look.dy * LOOK_Y;
    if (down('ArrowLeft')) cam.yaw -= 2.3 * dt;
    if (down('ArrowRight')) cam.yaw += 2.3 * dt;
    if (down('ArrowLeft', 'ArrowRight')) look.t = performance.now();
    distanceStep(cam, getSetting('camDist'));                // Settings › Camera › Camera distance
    zoomStep(cam, look.wheel, false, dt);                     // the wheel
    // A click of the pad's right stick: back round behind whoever is being played (Iris, or Argus in the Hall).
    const who = G.realm === 'real' ? hall.me : G.player;
    if (hit('PadCenter')) look.t = performance.now();         // a re-centre is the player's own framing: a fight shot waits
    centreStep(cam, hit('PadCenter'), who ? who.facing : NaN, !!(look.dx || look.dy || down('ArrowLeft', 'ArrowRight')), dt);
  }
  look.dx = look.dy = look.wheel = 0;
  cam.pitch = clamp(cam.pitch, -0.2, 1.3);

  v3.set(tx * S, h, ty * S);
  cam.floorY = h;
  // Follow Iris exactly across the ground: any lag here turns uneven frame times into a shaking world.
  // Only the height is smoothed (stepping off a kerb), and by elapsed time, not per frame.
  // A jump to somewhere else on the map is a cut. A climb is not: however tall the building, the camera rides up after her.
  // A fall is followed closely but not rigidly: it trails her a little on the way down and settles after she lands,
  // instead of stopping dead in the frame she hits the ground.
  const falling = solid === solidCity && (G.player?.dropT > 0 || G.player?.landing?.big);
  // Stepping up onto a coping to go over it (src/player.js roofEdge) is held exactly, so the fall starts level with her.
  if (snap || Math.hypot(focus.x - v3.x, focus.z - v3.z) > 8 || (solid === solidCity && G.player?.overEdge)) { focus.copy(v3); cam.fv = 0; }
  else {
    focus.x = v3.x; focus.z = v3.z;
    const y0 = focus.y, gap = y0 - v3.y;
    const trail = falling && gap > 0;                // only ever from above: knocked back off a wall mid-climb, it still eases
    if (trail) focus.y -= gap * (1 - Math.exp(-34 * dt));
    else {                                           // a spring with no bounce: it sets off gently and arrives gently
      const w = 24, e = Math.exp(-w * dt), t = ((cam.fv || 0) + w * gap) * dt;
      focus.y = v3.y + (gap + t) * e; cam.fv = ((cam.fv || 0) - w * t) * e;
    }
    if (trail && dt > 0) cam.fv = (focus.y - y0) / dt;
  }
  // In a fight the camera stands back and a little higher, and leans toward the enemy so both are in view.
  const foe = cam.foe, p0 = G.player;
  // The sprint (src/feel.js). Read before framing a fight: a Shade she is only running past is not a fight shot.
  const town = solid === solidCity && p0, dodging = p0 && p0.dodge && !p0.dodge.leap;
  const threat = !!p0 && (p0.atk.phase !== 'idle' || p0.shotCd > 0 || p0.charging || p0.hitFlash > 0 || p0.stun > 0 || boltNear(p0) ||
    (foe && ((foe.atk.phase !== 'idle' && foe.target === p0) || foe.aimT > 0)));
  feel(F, {
    vx: town && cam.clipped ? cam.vx : p0?.vx || 0, vy: town && cam.clipped ? cam.vy : p0?.vy || 0, shift: runHeld() && !!p0 && canSprint(p0), go: steering(),
    clipped: town && cam.clipped, yaw: cam.yaw, roof: !!(p0 && p0.roof), leap: p0 && p0.dodge && p0.dodge.leap ? clamp(1 - p0.dodge.t / LEAP, 0, 1) : null,
    hold: !!(dodging || (p0 && p0.vault)), landing: !!p0?.landing, attacking: threat && !!p0 && (p0.atk.phase !== 'idle' || p0.shotCd > 0 || p0.charging),
    slow: G.slow || !!(p0 && (p0.focusOn || p0.perfectT > 0 || p0.wallRun)),
    still: !!G.calm || !!reducedMotion?.matches,
    block: !town || snap || !G.started || G.over || !!G.dialog || !!G.code || !!G.help || G.hitstop > 0 || p0.ko > 0 || !!p0.channel,
    want: cam.want, clear: cam.cur, tune: TUNE,
  }, dt);
  if (F.launched) sfx('launch');
  // Near a Shade the camera stands back for the fight, but only part way while she sprints past one doing nothing.
  const cfWant = foe ? (threat ? 1 : 1 - .94 * F.run * F.free) : 0;
  cam.cf += (cfWant - cam.cf) * Math.min(1, dt * (threat && cfWant > cam.cf ? 8 : 2.5));
  if (foe) { cam.fx += (foe.x * S - cam.fx) * Math.min(1, dt * 6); cam.fz += (foe.y * S - cam.fz) * Math.min(1, dt * 6); }
  // Bullet time: when a late dodge stops the clock, the camera swings a quarter way round Iris, low and in close,
  // then settles back behind her as time starts again. Focus (Q) only draws it in a little.
  const still = G.calm || reducedMotion?.matches;
  const dodgeBT = town && !still && G.slow && p0.perfectT > 0;
  const near = town && foe && dist2(p0,foe) < 135**2 && !p0.roof;
  const manual = now-look.t < 1500;
  const moving = steering();
  const freeLook = town && !still && G.started && !G.dialog && !G.fade && !p0.auto &&
    !p0.dodge && !p0.wallRun && !p0.climb && !p0.vault && !p0.ko && !p0.stun && !dodgeBT && cam.bt < .02;
  frameFight(cam,near ? foe : null,p0,threat || !p0.moving,manual || still,moving || !freeLook,dt);
  const forward = freeLook && !foe && !manual && !threat && !G.slow && !p0.reaction &&
    steeringAhead();
  followRun(cam,forward,p0?.vx || 0,p0?.vy || 0,dt);
  if (dodgeBT && !cam.btOn) {
    cam.btOn = true;
    const side = cam.sideWant || 1;
    const room = sign => clearance(solid,focus.x,focus.y+1,focus.z,cam.yaw+sign*1.55,.12,4);
    cam.btSide = room(side) >= room(-side) ? side : -side;
  }
  if (!dodgeBT) cam.btOn = false;
  cam.bt += ((dodgeBT ? 1 : 0) - cam.bt) * Math.min(1, dt * (dodgeBT ? 2.2 : 3.5));
  cam.bf += ((G.slow ? 1 : 0) - cam.bf) * Math.min(1, dt * 3);
  const btE = cam.bt * cam.bt * (3 - 2 * cam.bt);
  // WASD, minimap and audio share the actual view, even in a late dodge.
  const yawB = cam.yaw + (cam.btSide || 1) * btE * 1.55;
  cam.view = G.camYaw = G.moveYaw = yawB;
  // A calm camera does not punch in on a blow either.
  const punch = G.impact && !calmView() ? (G.impact.big ? 0.9 : 0.35) * clamp(G.impact.t / G.impact.total, 0, 1) : 0;
  // A heavy hit already has a freeze and a kick. Let the lens
  // follow over a few frames instead of cutting into the freeze.
  cam.punch = snap || calmView() ? 0 : mix(cam.punch || 0,punch,24,dt);
  cam.fightRange = mix(cam.fightRange || 0,(near ? -.38 : .8) * cam.cf,6,dt);
  const stand = Math.max(2.1, cam.want + cam.fightRange - 1.1 * btE - .48 * cam.bf - .55*cam.punch);
  const lean = 0.38 * cam.cf * (1 - cam.dive), want = stand + (3.55 - stand) * cam.dive;
  // Ease out below the default angle. Even at 120% the mouse must
  // continue to move the view in the same direction through the ramp.
  // Let the chase view see over the car as she pushes off the far edge.
  const vault = town ? p0.vault : null;
  const high = vault?.on.len && !G.calm && !reducedMotion?.matches ?
    smooth(.15,.78,vault.t/vault.total)*vault.height : 0;
  cam.clearance = snap ? 0 : mix(cam.clearance || 0,high,high ? 17 : 6,dt);
  // Roofs (src/roofs.js). At an edge, facing out over it, the view tips down and lifts a little, so she stays above
  // the parapet and the street below and the roof across show. In a leap the eye leads toward where she will land.
  // Off an edge, the camera goes out over the street with her instead of sinking into the roof behind. None of it
  // with the calm camera or reduced motion.
  const edgeWant = town && !still && p0.roof && !p0.dodge && !p0.climb && p0.edge && p0.edge.d < EDGE+30 ? 1 : 0;
  cam.edgeK = snap || still ? edgeWant : mix(cam.edgeK || 0, edgeWant, edgeWant ? 4 : 2.5, dt);
  const lp = town && !still && p0.dodge?.leap && /land|catch/.test(p0.dodge.plan?.kind) ? p0.dodge.plan.land : null;
  if (lp) cam.leapAt = lp;
  cam.leapK = snap || still ? 0 : mix(cam.leapK || 0, lp ? smooth(0, .35, 1-p0.dodge.t/LEAP) : 0, 8, dt);
  const fell = town && !still && p0.fell && (p0.dropT > 0 || p0.landing?.big || p0.climb?.down) ? p0.fell : null;
  if (fell) cam.fell = fell;
  cam.fallK = snap || still ? 0 : mix(cam.fallK || 0, fell ? 1 : 0, fell ? 7 : 2, dt);
  const pitch = cam.pitch + .32*cam.clearance*smooth(1.1,.42,cam.pitch) - F.lower * smooth(0,.26,cam.pitch) + 0.10 * cam.cf - 0.18 * btE + .2*cam.edgeK;
  // Over the right shoulder, so Iris is not a wall in the middle of the screen.
  // While she is laid out in the dive the camera drops to her level, stands back and puts her in the middle.
  cam.dive += ((dodgeBT && p0.perfectT > 0.8 && !p0.roof && !p0.vault && !G.slidLate ? 1 : 0) - cam.dive) * (1 - Math.exp(-(dodgeBT ? 7 : 4) * dt));
  // Over the open shoulder: with a wall at her right, the camera moves to her left instead of
  // grazing along the wall face, where every small turn hits the wall and pulls the camera into her back.
  const shoulderRoom = sgn => {
    const w = (0.42 + F.side) * sgn, ox = -Math.sin(yawB) * w + F.leadX, oz = Math.cos(yawB) * w + F.leadZ, n = Math.hypot(ox, oz);
    for (let t = .1; t < n + .45; t += .1) { const u = t / n; if (solid(focus.x + ox * u, focus.y + 1.3, focus.z + oz * u)) return Math.max(0, (t - .45) / n); }
    return 1;
  };
  if (town) {
    const right = shoulderRoom(1);
    // Back to the right only once it has been clear for most of a second, so it does not swing to and fro along a wall.
    cam.rightClear = right >= .99 ? (cam.rightClear || 0) + dt : 0;
    if (right < .9 && shoulderRoom(-1) > right + .25) { cam.sideWant = -1; cam.rightClear = 0; }
    else if (cam.sideWant !== -1 || cam.rightClear > .8) cam.sideWant = 1;
  } else cam.sideWant = 1;
  cam.sideK = snap ? (cam.sideWant ?? 1) : mix(cam.sideK ?? 1, cam.sideWant ?? 1, 5, dt);
  const side = (0.42 + F.side) * (1 - cam.dive) * cam.sideK, sx = -Math.sin(yawB) * side, sz = Math.cos(yawB) * side;
  // A landing dips the camera with her, a little behind the body, so the weight is felt.
  const L = town && p0.landing, dipWant = L ? (L.big ? 0.42 : 0.14) * Math.min(1, (L.t / L.total) / 0.35) : 0;
  cam.dip = (cam.dip || 0) + (dipWant - (cam.dip || 0)) * (1 - Math.exp(-(dipWant > (cam.dip || 0) ? 22 : 6) * dt));
  const py = focus.y + 1.45 - F.drop - cam.dip - .26*cam.cf - .52 * cam.dive + .25*cam.edgeK;
  const offX = sx + F.leadX + clamp(cam.fx-focus.x,-2.8,2.8)*lean;
  const offZ = sz + F.leadZ + clamp(cam.fz-focus.z,-2.8,2.8)*lean;
  // Check the shoulder as well as the boom. A corner can be between the
  // actor and the pivot before any sample behind the pivot hits it.
  const span = Math.hypot(offX,offZ);
  let room = 1;
  for (let t = .1; t < span+.26; t += .1) {
    const u = t / Math.max(span,.001);
    if (solid(focus.x+offX*u,py,focus.z+offZ*u)) { room = clamp((t-.32)/Math.max(span,.001),0,1); break; }
  }
  cam.shoulder = snap ? room : mix(cam.shoulder ?? 1,room,room < cam.shoulder ? 14 : 8,dt);
  const px = focus.x + offX*cam.shoulder, pz = focus.z + offZ*cam.shoulder;
  // A wall cannot steer, lift or shorten the city shot. Keep the lens
  // above pavement even when the player looks up at a rooftop.
  cam.armPitch = town ? clamp(pitch,Math.asin(clamp((.28-py)/want,-1,0)),1.3) : pitch;
  // The street's walls are cut away rather than pushing the camera in, but the clock tower is not cut (its quoins and
  // ledges would float in the air, Batch C QA): the camera stops at the tower like any wall outside town.
  const free = town ? clearance(solidTower,px,py,pz,yawB,pitch,want) : clearance(solid,px,py,pz,yawB,pitch,want);
  const roofed = town ? roofStop(solid,px,py,pz,yawB,pitch,want,free) : free;     // from a steep angle a roof stops the boom (src/camera.js)
  const cp = Math.cos(cam.armPitch), dy = Math.sin(cam.armPitch);
  const dx = -Math.cos(cam.view)*cp, dz = -Math.sin(cam.view)*cp;
  cam.cur = snap ? roofed : Math.min(roofed,mix(cam.cur,roofed,5,dt));
  // Shake (after Eiserloh, GDC 2016): every jolt adds trauma; what you see is trauma squared, so a jab barely
  // stirs the camera and a finishing blow rocks it. It moves along smooth waves, not a fresh random spot each frame,
  // and rolls a little. A blow also knocks the whole view along its own line, then lets it spring back.
  // Keep the impact flash immediate. Build the displacement over the
  // freeze, scaled for the closer two-person shot, so the first visible
  // contact stays where the strike was aimed.
  const calm = calmView(), tr = calm ? 0 : clamp(G.shake / 12, 0, 1), tn = performance.now() / 1000;
  const power = tr*tr*(near ? .64 : 1);
  cam.shock = snap || calm ? 0 : Math.min(power,mix(cam.shock || 0,power,23,dt));
  const amt = cam.shock;
  const wave = (f, ph) => Math.sin(tn * f + ph) * 0.6 + Math.sin(tn * f * 2.17 + ph * 1.7) * 0.4;
  const jx = wave(23, 1) * amt * 0.32, jy = wave(29, 4) * amt * 0.22, jz = wave(19, 2) * amt * 0.32, rollJ = wave(17, 7) * amt * 0.05;
  let kx = 0, kz = 0;
  const K = G.kick;
  if (K && !calm) {
    const t = (tn * 1000 - K.at) / 1000;
    if (t > 0.6) G.kick = null;
    else { const f = t < 0.035 ? t / 0.035 : Math.exp(-(t - 0.035) * 9) * Math.cos((t - 0.035) * 16); kx = K.x * K.amp * f * .6; kz = K.y * K.amp * f * .6; }
  }
  // The wider sprint lens with the boom brought in to match.
  if (Math.abs(camera.fov - F.fov) > 1e-4) { camera.fov = F.fov; camera.updateProjectionMatrix(); }
  // The collision budget is a ceiling on the actual lens distance.
  // Do not apply the sprint pull a second time to a shortened arm.
  const boom = Math.min(cam.cur, Math.max(.6*cam.cur, sprintBoom(F,want)));
  // Backed against a wall, a short boom would leave the camera just behind her head, looking over her,
  // and she slides off the bottom of the screen. So the more the wall squeezes it, the more it comes in off
  // the shoulder and tips down to her chest, keeping her in the picture.
  const sq = smooth(2.6, 0.9, cam.cur) * (1 - cam.dive);
  cam.sq = snap ? sq : mix(cam.sq ?? sq, sq, 6, dt);
  const inX = (px - focus.x) * 0.6 * cam.sq, inZ = (pz - focus.z) * 0.6 * cam.sq;
  camera.position.set(px - inX + dx * boom + jx + kx, py + 0.2 * cam.sq + dy * boom + jy, pz - inZ + dz * boom + jz + kz);
  const lx = cam.leapAt ? (cam.leapAt.x*S-focus.x)*.3*cam.leapK : 0, lz = cam.leapAt ? (cam.leapAt.y*S-focus.z)*.3*cam.leapK : 0;
  let ax = px - inX + jx + kx + lx, ay = py + 0.15 - 0.55 * cam.sq + jy, az = pz - inZ + jz + kz + lz;
  if (cam.fell && cam.fallK > .001) { fallShot(camera.position, p0, cam.fell, cam.fallK, v3c.set(ax, ay, az)); ax = v3c.x; ay = v3c.y; az = v3c.z; }
  camera.lookAt(ax, ay, az);
  if ((town || solid === solidHall) && !snap) shotBlend(dt, still, ax, ay, az);
  else if (snap) cam.shotK = 0;
  if (rollJ || F.roll) camera.rotateZ(rollJ + F.roll);
  if (town) sprintAir(p0, dt); else rush(0, 0, 0, 0, null, null, true);
  camera.updateMatrixWorld();
  // Cut from where she stands, not from the eased follow height: just after a climb the focus is
  // still rising to the roof, and a corridor from below it would slice the roof off behind her.
  // In a fall it is the other way round: the focus trails above her, and she must not sink out of the corridor.
  cutRoot.set(focus.x, falling ? cam.floorY : Math.max(focus.y, cam.floorY ?? focus.y), focus.z);
  // In a jump, a slide, a fall, or while the camera is still riding up after a climb, the view sweeps past things.
  // Neither the wall cut nor the lens (street3d.js) opens for something that only crosses it.
  const air = !!town && !!(p0.dodge || p0.vault || p0.wallRun || p0.climb || p0.wallOff || p0.dropT > 0 || p0.landing?.big || Math.abs(cam.floorY - focus.y) > 1);
  if (snap) cutEase.k = cutEase.hold = cutEase.seen = 0;
  cutEase.dt = dt; cutEase.air = air;
  cam.cut = !!town && cutWalls(wallPlanes,solid,camera.position,cutRoot,cutEase);
  // The lens looks for her body, wherever in the air it is.
  // And the one she is fighting, once the shot has stood back for the fight: a post between the lens and the Warden opens too.
  const foeAt = town && foe && cam.cf > .5 && !foe.away && !!foe.roof === !!p0.roof ? lensFoe.set(foe.x * S, (cam.bodyY ?? focus.y) + 0.75, foe.y * S) : null;
  // In a fight shot the lens opens sooner, in the air too (src/street3d.js SEE.fight): her dodge must read.
  aimLens(camera, focus.x, (town ? cam.bodyY ?? focus.y : focus.y) + 0.75, focus.z, solid === solidCity, air, foeAt, !!town && !!foe && cam.cf > .5);
  if (town) seeProps();
  if (edges) {
    const I = edgeInfo; I.dt = dt; I.now = performance.now()/1000; I.still = still; I.run = runHeld(); I.slow = G.slow || G.seeing > .3;
    updateEdges(edges, town ? p0 : null, I);
  }
  // How many pixels a tile is, measured across the screen (along the camera's right), so it does not change with heading.
  v3b.setFromMatrixColumn(camera.matrixWorld, 0); v3b.y = 0;
  const rl = v3b.length() || 1, rx = v3b.x / rl, rz = v3b.z / rl;
  const a = project(focus.x / S, focus.z / S, focus.y + 1), b = project(focus.x / S + rx * T, focus.z / S + rz * T, focus.y + 1);
  pxPerUnit = clamp(Math.hypot(b.x - a.x, b.y - a.y) || 48, 20, 160);
}

// Off a roof's edge (src/player.js p.fell: over the coping, climbing down, the fall): the camera goes out past the wall
// she went over, by a little over half a unit, instead of sinking into the roof behind her, and stays at least FALL_NEAR
// from her, moving along the face to keep it; what it looks at swings onto her body as it does. Position and aim are
// worked out together, so she is in the frame at every pitch and heading. k: how far into the shot (0 to 1).
const FALL_NEAR = 2.2, v3c = new THREE.Vector3(), lensFoe = new THREE.Vector3();
// What the roof marks are told each frame (src/edges3d.js), kept in one object.
const edgeInfo = { dt: 0, now: 0, still: false, run: false, slow: false, top: b => (b.roofHeight || 0)+KERB };
export function fallShot(pos, p, f, k, look) {
  const x = f.ax === 'x', bx = p.x*S, bz = p.y*S, by = (cam.bodyY ?? pos.y-1.4)+.75;
  const c = x ? pos.x : pos.z, need = (f.face*S+f.s*.6-c)*f.s;
  if (need > 0) { if (x) pos.x += f.s*need*k; else pos.z += f.s*need*k; }
  const n = x ? pos.x-bx : pos.z-bz, t = x ? pos.z-bz : pos.x-bx, d = Math.hypot(n, t);
  if (d < FALL_NEAR) {                               // too close to her, or past her: back off along the face
    const want = Math.sqrt(FALL_NEAR*FALL_NEAR-n*n), side = Math.sign(t) || 1, nt = t+(side*want-t)*k;
    if (x) pos.z = bz+nt; else pos.x = bx+nt;
  }
  pos.y = Math.max(pos.y, by+.35*k, .28);
  look.set(look.x+(bx-look.x)*k, look.y+(by-look.y)*k, look.z+(bz-look.z)*k);
  return look;
}

// The air around a sprint: wind that rises with her speed, louder on a side where a wall or a car is close,
// and a rush as a car or a Shade goes past her shoulder. Sound only; nothing here changes how she moves.
const passed = new Map();
let passCd = 0;
function sprintAir(p, dt) {
  const travel = cam.clipped ? cam : p;
  const sp = Math.hypot(travel.vx || 0, travel.vy || 0), x = p.x * S, z = p.y * S, y = focus.y + 0.8;
  const near = [0, 0];
  passCd -= dt;
  if (sp > 40 && F.wind > 0.02 && !G.slow && !(G.hitstop > 0) && !p.dodge && !p.landing) {
    const ux = travel.vx / sp, uz = travel.vy / sp;
    // Walls: probe out to each side of the way she is going.
    for (const k of [0, 1]) {
      const sgn = k ? -1 : 1;
      for (const d of [0.45, 0.8, 1.2, 1.6]) if (solidCity(x - uz * d * sgn, y, z + ux * d * sgn)) { near[k] = Math.max(near[k], 1 - smooth(0.08, 1.35, d - 0.2)); break; }
    }
    const fast = sp / T > 3.25 && passCd <= 0;
    const check = (o, hx, hy, ax, ay, vx, vy) => {
      const rx = o.x - p.x, ry = o.y - p.y;
      if (Math.abs(rx) > 6 * T || Math.abs(ry) > 6 * T) { passed.delete(o); return; }
      // the gap between her and the nearest point of the box (in tiles), and which side it is on
      const qx = rx * ax + ry * ay, qy = -rx * ay + ry * ax;
      const gap = Math.hypot(Math.max(0, Math.abs(qx) - hx), Math.max(0, Math.abs(qy) - hy)) / T - 0.2;
      const across = -rx * uz + ry * ux, along = rx * ux + ry * uz, k = across >= 0 ? 0 : 1;
      if (Math.abs(along) < Math.max(hx, hy) + T) near[k] = Math.max(near[k], 1 - smooth(0.08, 1.35, gap));
      const was = passed.get(o);
      passed.set(o, { along, t: (was?.t || 0) - dt });
      // It was ahead and now it is behind, close, and going past fast enough to hear.
      const rel = (sp - (vx * ux + vy * uz)) / T;
      if (fast && was && was.along > 0 && along <= 0 && gap < 1.05 && rel > 2 && was.t <= 0) {
        sfx('pass', o); passCd = 0.22; passed.get(o).t = 0.9;
      }
    };
    if (!p.roof) for (const c of cars) check(c, c.len / 2, c.wid / 2, c.dx, c.dy, (c.v || 0) * c.dx, (c.v || 0) * c.dy);
    for (const e of G.ents) if ((e.kind === 'usher' || e.kind === 'registrar') && e.alive && !e.away && !!e.roof === !!p.roof && !telling(e, p))
      check(e, 0.3 * T, 0.3 * T, 1, 0, e.vx || 0, e.vy || 0);
  } else passed.clear();
  // Where each side is, as a point on the map, so the sound sits on the right ear.
  // Side 0 (near[0], the first point) is the runner's right, (-uz, ux) of the way she goes, though rush() calls it left/atL.
  // audio.js pans each by its map position, so the names do not change what is heard.
  const ux = sp > 1 ? travel.vx / sp : Math.cos(cam.yaw), uz = sp > 1 ? travel.vy / sp : Math.sin(cam.yaw);
  rush(F.wind, sp / T, near[0] * F.sound, near[1] * F.sound, { x: p.x - uz * 3 * T, y: p.y + ux * 3 * T }, { x: p.x + uz * 3 * T, y: p.y - ux * 3 * T }, G.hitstop > 0);
}

// Keep the sun's shadow box centred on the view, moving it only in whole shadow-map texels so shadows do not crawl.
const SUN_DIR = new THREE.Vector3(-0.62, 0.5, 0.6).normalize();
const SUN_X = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize(), SUN_Y = new THREE.Vector3().crossVectors(SUN_DIR, SUN_X);
const sunWas = new THREE.Vector3();
function placeSun() {
  // On the low level (and the battery saver) the shadow map is redrawn every other frame. The sun stays where it was
  // in between, so the map and the light that reads it always agree.
  if (Q.shadow.every > 1) { if (shadowDue-- > 0) return; shadowDue = Q.shadow.every - 1; }
  // Centre the shadows a little ahead of Iris, where the camera is looking.
  const texel = SH_R * 2 / sun.shadow.mapSize.x, f = v3.copy(focus); f.x += Math.cos(cam.yaw) * SH_R * 0.45; f.z += Math.sin(cam.yaw) * SH_R * 0.45;
  const r = Math.round(f.dot(SUN_X) / texel) * texel, u = Math.round(f.dot(SUN_Y) / texel) * texel, d = f.dot(SUN_DIR);
  sunTarget.position.set(0, 0, 0).addScaledVector(SUN_X, r).addScaledVector(SUN_Y, u).addScaledVector(SUN_DIR, d);
  sun.position.copy(sunTarget.position).addScaledVector(SUN_DIR, 110);
  // Behind the title and under a conversation the world stands still: the map drawn last is still right, unless the
  // shadow box itself moved. (In play every frame draws it: people move.)
  const still = (!G.started && !G.intro) || (!!G.dialog && !G.bleed), moved = !sunWas.equals(sun.position);
  sunWas.copy(sun.position);
  if (!still || moved || shadowFresh) renderer.shadowMap.needsUpdate = true;
  shadowFresh = false;
}
let shadowFresh = true;

/* ---------- Elysium, every frame ---------- */

const windowPlanes = new THREE.Frustum(), clipMatrix = new THREE.Matrix4(), bounds = new THREE.Sphere();
function visibleActor(e) {
  if (e === G.player || e.roof || e.vault || e.reaction || e.atk?.phase === 'windup' || e.aimT > 0) return true;
  // Leave a margin for arms, tags and shadows. A body close enough to
  // cast across the shot still gets posed even just outside the picture.
  bounds.center.set(e.x*S,.8,e.y*S);
  bounds.radius = 3 * Math.max(1,mod(e,'size'));
  return camera.position.distanceToSquared(bounds.center) < 7*7 || windowPlanes.intersectsSphere(bounds);
}

let warmed = false, warmWire = null, warmedAt = 0;
// Every material a body can be drawn in, built once behind the title so three.js never has to compile a shader in
// the middle of a fight: one body of each kind in its own clothes, then in the white of a blow landing (flashMaterial),
// then in the wire of a Watcher arriving; with a pistol and each thing a hand can hold; the marks over heads; a
// building gone to wire in a seam. Each drawn with its shadow, in front of the lens, for one frame each, with the rest
// of the town hidden. Returns the passes it drew, for tests/warm.test.mjs.
export const WARM_PASSES = ['dress', 'flash', 'wire', 'phone', 'cup', 'form', 'box'];
// One body of each kind in a plain look of its own (dressBody), every optional piece showing, a pistol in hand.
// The looks are kept, one per kind: each warm-up dresses in the same ones, so the materials they cut (people_material.js
// coloured, cached per look) are made once and reused, not a fresh set left behind every time.
const warmLooks = new Map();
const warmLook = name => warmLooks.get(name) || warmLooks.set(name, { name, hall: false, state: 0, model: name, resident: name.startsWith('res'),
  scale: 1, build: 1, head: 1, print: 1, top: '#ffffff', pants: '#ffffff', hair: '#30232a', skin: '#e7b998', extra: null }).get(name);
export const _warmLook = warmLook;
function warmBodies() {
  const out = [];
  for (const name of PEOPLE) {
    if (!hasModel(name)) continue;
    const b = new Body(name, name, name === 'guard' ? 'usher' : name);
    dressBody(b, warmLook(name));
    b.gun.visible = true;
    for (const o of b.meshes) { o.frustumCulled = false; o.visible = true; o.castShadow = o.receiveShadow = true; }
    out.push(b);
  }
  return out;
}
function warmKit(r = renderer, scene = city, cam = camera, { wire = wireMat, bodies = warmBodies() } = {}) {
  const kit = new THREE.Group();
  const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
  kit.position.copy(cam.position).addScaledVector(fwd, 4); kit.position.y = Math.max(0, kit.position.y - 1);
  bodies.forEach((b, i) => { b.g.position.set((i - bodies.length / 2) * 0.6, 0, 0); kit.add(b.g); });
  // An actor's own wire (Actor.setWire). Kept, never disposed: three.js throws a program away once no material uses it,
  // and every Watcher's wire is disposed when it goes (Actor.drop), so the next one would compile it all over again.
  const wm = warmWire ||= Object.assign(wire.clone(), { clippingPlanes: null });
  const extra = [MARK.cyan, MARK.amber, MARK.hollow].map((m, i) => { const o = new THREE.Mesh(MARK.geo, m); o.position.set(i * 0.3, 1.5, 0.5); return o; });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), wire); frame.position.set(0, 0.2, -1);      // a building in a seam (city3d setWire)
  const outline = seamEdgeMat ? new THREE.LineSegments(new THREE.EdgesGeometry(frame.geometry), seamEdgeMat) : null;     // its outline (city3d setWire)
  if (outline) outline.position.set(0.5, 0.2, -1);
  for (const o of [...extra, frame, ...(outline ? [outline] : [])]) { o.frustumCulled = false; kit.add(o); }
  const hidden = [];
  for (const o of scene.children) if (o.visible && !o.isLight) { hidden.push(o); o.visible = false; }
  scene.add(kit);
  const drawn = [];
  try {
    for (const pass of WARM_PASSES) {
      for (const b of bodies) {
        for (const o of b.meshes) o.material = pass === 'flash' ? flashMaterial(o.baseMaterial) : pass === 'wire' ? wm : b.mats[o.userData.k];
        holdProp(b.prop, ['phone', 'cup', 'form', 'box'].includes(pass) ? pass : null);
      }
      r.shadowMap.needsUpdate = true;
      r.render(scene, cam);
      drawn.push(pass);
    }
  } finally {
    scene.remove(kit);
    for (const o of hidden) o.visible = true;
    for (const b of bodies) b.dispose();
    frame.geometry.dispose(); outline?.geometry.dispose();
  }
  return drawn;
}
export const _warmKit = warmKit;
// Hidden until a moment of play, so the warm frame above used to skip them and three.js compiled their shaders in
// that moment instead (Batch E2 hitch hunt): the roof edge's glow and the leap's gold landing ring with its roof
// outline (src/edges3d.js: unlit, no fog, no tone mapping, so no other material shares their programs), the seam
// patches on the ground (each with its own texture to upload), and the gold rules of the world standing still at
// the Warden (seeRules: two line shaders of their own and a veil, and their first build). Shown for that one
// hidden frame, then put back as they were.
function warmHidden() {
  if (!rules && city && cityB.length) { const p = G.player; buildRules(p ? p.x * S : focus.x, p ? p.y * S : focus.z); }
  return [edges?.glow, edges?.mark, edges?.box, ...seamPool, rules?.lines, rules?.halo, rules?.veil].filter(Boolean);
}
// The Hall is built the first time it is shown, and its shaders compiled then (a tenth of a second here, far more on
// a slow machine, and it came in the middle of the walk out at the end of the story). Behind the title instead: built,
// drawn once whole, and once with a body of each kind under its own lights. Nothing in it depends on the story yet
// (the cots and who lies on them are laid out at load, src/hall.js initHall).
function warmHall() {
  if (hallX || !M.sleeper || !M.hall_props) return false;
  // Drawn the way a flash of it is (the bleed, render()), so its lights are set as they will be; the city's camera put back.
  const keep = { ...cam }, feelKept = { ...F }, at = focus.clone(), yaw = G.camYaw, px = pxPerUnit, sn = snapNext;
  // The lens itself too (pose and projection) and the 2D view and camera drawHall sets: else the title's city is drawn
  // one frame in the Hall's framing (the flash Grok caught).
  const pos = camera.position.clone(), quat = camera.quaternion.clone(), proj = { fov: camera.fov, near: camera.near, far: camera.far, aspect: camera.aspect, zoom: camera.zoom };
  const gv = { w: G.view.w, h: G.view.h }, gc = { x: G.cam.x, y: G.cam.y };
  drawHall(view.w, view.h, true);
  snapNext = sn; Object.assign(cam, keep); Object.assign(F, feelKept); focus.copy(at); G.moveYaw = G.camYaw = yaw; pxPerUnit = px;
  try { warmHallDraw(); }
  finally {
    camera.position.copy(pos); camera.quaternion.copy(quat); Object.assign(camera, proj); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    G.view.w = gv.w; G.view.h = gv.h; G.cam.x = gc.x; G.cam.y = gc.y;
  }
  return true;
}
function warmHallDraw() {
  const was = [];
  hallS.traverse(o => { if (o.isMesh) { was.push([o, o.frustumCulled]); o.frustumCulled = false; } });
  renderer.shadowMap.needsUpdate = true;
  renderer.render(hallS, camera);
  for (const [o, f] of was) o.frustumCulled = f;
  warmKit(renderer, hallS, camera);
  renderer.shadowMap.needsUpdate = true;
}
// The picture slipping (the stutter), the impact frames and the ripple draw the 3D canvas into the 2D one, through a
// filter, with a glow and an additive blend. The browser builds each of those the first time it is asked (a third of
// a second, the first time someone is taken over). Done once here, on a canvas nobody sees, and read back so it is
// really drawn and not just queued.
const STUTTER_GLOW = { color: 'rgba(255,190,80,0.9)', blur: 6 };
function warm2D(src = glc) {
  if (typeof document === 'undefined' || !src) return false;
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  if (!x) return false;
  const h = Math.max(1, Math.min(src.height, 64));
  for (const f of ['none', IMPACT, IMPACT_INVERT, 'grayscale(0.5) sepia(0.4) saturate(1.2) contrast(1.06) brightness(1.03)', 'saturate(0.5) contrast(1.1) brightness(0.94)']) {
    x.filter = f; x.drawImage(src, 0, 0, src.width, h, 0, 0, 512, 48);
  }
  x.filter = 'none';
  x.drawImage(src, 0, 0, src.width, src.height, 0, 0, 512, 512);
  x.fillStyle = 'rgba(255,196,92,0.07)'; x.fillRect(0, 0, 512, 512);
  x.save(); x.globalCompositeOperation = 'lighter'; x.shadowColor = STUTTER_GLOW.color; x.shadowBlur = STUTTER_GLOW.blur;
  x.strokeStyle = 'rgba(255,214,130,0.5)'; x.lineWidth = 1; x.beginPath(); x.moveTo(10, 100.5); x.lineTo(500, 100.5); x.stroke();
  x.restore();
  x.getImageData(0, 0, 1, 1);
  return true;
}
const heightsSay = new Map();                  // where each body was drawn this frame, for the words over their heads
function drawCity(sw, sh, iv = null) {          // iv: the opening's shot, when it plays (INTRO HOOK, src/intro.js)
  heightsSay.clear();
  const p = G.player;
  const A0 = actorFor(actors,city,p);
  let foe = null, fd = 260 * 260;
  // Frame the actual recipient of a strike. Between blows keep
  // the same partner until another Shade is appreciably closer.
  for (const e of G.ents) {
    if ((e.kind !== 'usher' && e.kind !== 'registrar') || !e.alive || knockedDown(e) || e.leaving || e.away) continue;
    const gap = dist2(e,p);
    if (gap >= 260**2) continue;
    if (p.atk.phase !== 'idle' && e === p.aimT) { foe = e; break; }
    const score = e === cam.foe ? .8*gap : gap;
    if (score < fd) { fd = score; foe = e; }
  }
  if (foe && !cam.foe) { cam.fx = foe.x * S; cam.fz = foe.y * S; }
  // Hold the follow-through long enough to see the body land. A live
  // threat always takes precedence over a fallen one.
  if (!foe && cam.foe?.alive && !cam.foe.away && cam.foe.reaction?.fall &&
      cam.foe.reaction.age < .9 && dist2(cam.foe,p) < 180**2) foe = cam.foe;
  cam.foe = foe;
  // Pose once, before aiming. Follow the current floor through a drop,
  // and only a quarter of the leap so the skyline stays readable.
  A0.look(lookFor(p));
  const playerHeight = pose(A0,p,{aim:p.shotCd > 0,busy:!!p.channel,fall:p.ko > 0 ? clamp((2.2-p.ko)*3,0,1) : 0,sit:!!p.seated && Math.hypot(p.x-p.seated.x,p.y-p.seated.y) < 6});
  cam.bodyY = playerHeight;
  if (G.watch) watchAim();                       // Argus's street feed: high over the street, following his cursor
  else aim(p.x,p.y,A0.h + (p.dodge?.leap ? .25*(playerHeight-A0.h) : 0));
  if (iv) {
    // INTRO HOOK: the opening's lens over the one just aimed at Iris (it hands back to that one at the end). Nothing is
    // cut out of the walls for it, and the shadows and the people drawn follow what it looks at.
    const at = introLens(camera, iv);
    if (iv.game < 0.98) { cutWalls(wallPlanes, () => false, camera.position, cutRoot, null); aimLens(camera, at.x, at.y, at.z, false); focus.set(at.x, focus.y, at.z); }
  }
  placeSun();
  sky.position.copy(camera.position);
  street.update(); carView.update(); wind.value = G.wt;
  crownClear.value = scriptedClimax() ? 1 : 0;      // a crown in the way of a scripted climax goes altogether (src/foliage.js)
  // The rest of the game asks roughly what is on screen (for where seams may open).
  G.view.w = 24 * T; G.view.h = 16 * T; G.cam.x = p.x - G.view.w / 2; G.cam.y = p.y - G.view.h / 2;

  const fxm = focus.x / S, fym = focus.z / S;
  windowPlanes.setFromProjectionMatrix(clipMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const list = [];
  for (const e of G.ents) {
    if (!e.alive || e.away || Math.abs(e.x-fxm) >= Q.draw*T || Math.abs(e.y-fym) >= Q.draw*T) continue;
    if (!warmed || visibleActor(e)) { list.push(e); continue; }
    // Keep foot contact on the animation clock for threats in earshot,
    // even behind the listener. No meshes, shadows or labels to submit.
    if ((e.kind === 'usher' || e.kind === 'registrar') && dist2(e,p) < EARSHOT**2) {
      const A = actorFor(actors,city,e);
      A.look(lookFor(e));
      pose(A,e);
      A.g.visible = A.mark.visible = false;
    } else {
      // A camera turn costs no allocations. Only a departure from the
      // neighbourhood (or the simulation) starts the disposal timer.
      const A = actors.get(e);
      if (A) A.kept = frameNo;
    }
  }
  if (G.oda && !G.oda.hidden) list.push(G.oda);
  // The passers-by (src/extras.js): drawn and posed like anyone else while in shot; out of shot they cost nothing.
  if (!extrasGone()) for (const e of G.extras) {          // never in a scene, the Hall, the Warden's fight (src/extras.js)
    if (Math.abs(e.x-fxm) >= Q.draw*T || Math.abs(e.y-fym) >= Q.draw*T) continue;
    if (!warmed || visibleActor(e)) list.push(e);
    else { const A = actors.get(e); if (A) A.kept = frameNo; }
  }
  pickSeams(p);
  const heights = new Map(), koHide = p.ko > 0 && p.ko < 1.2;
  for (const e of list) {
    const A = actorFor(actors, city, e);
    A.look(lookFor(e));
    // Control reaching for a bystander (src/agents.js reinforce): they flicker to wire and back, fast, until they turn.
    const wire = (e !== p && inSeam(e)) || e.spawnT > 0 || e.dying > 0 || (!!e.turning && Math.floor(G.t * 15) % 3 !== 0);
    A.setWire(wire, e.dying ? 0.85 * (1 - e.dying) : 0.85);
    A.setFlash(e.hitFlash > 0 && !wire);
    A.n.Gun.visible = e.dying > 0 ? false : e.kind === 'usher' ? !!e.gun && !e.leaving : e.kind === 'player' ? e.shotCd > 0 : e.kind === 'ally' ? !!e.target : false;
    const aiming = (e.kind === 'usher' && e.aimT > 0) || (e.kind === 'player' && e.shotCd > 0) || (e.kind === 'ally' && A.n.Gun.visible);
    // A cup, a form, a box or a phone in hand (src/street.js), and the hands held out for it.
    // A passer-by's phone is their own (e.held); anyone standing about may take a phone out for a moment (anim/layers.js).
    const held = wire || e.dying ? null : e.kind === 'resident' ? propOf(e) || (A.body?.fidget === 'phone' ? 'phone' : null) : e.extra ? e.held || (A.body?.fidget === 'phone' ? 'phone' : null) : null;
    if (A.n.Prop) holdProp(A.n.Prop, held);
    const phone = held === 'phone' && !(e.kind === 'resident' && filmOf(e));
    const hh = e === p ? playerHeight : pose(A,e,{aim:aiming, sit: !!e.act?.seat && e.act.phase === 'do' && !e.moving, busy: (e.kind === 'resident' && busyOf(e)) || (phone && !e.moving), phone: phone && !e.moving, prop: held, film: e.kind === 'resident' && filmOf(e)});
    heights.set(e, hh); heightsSay.set(e, hh);
    if (e === p && koHide) A.g.visible = false;
    // Nobody is drawn when they are right up against the lens.
    if (camera.position.distanceTo(v3b.set(e.x * S, hh + 0.8, e.y * S)) < 0.85) A.g.visible = false;
    // Nor as a stand-in figure while the people are still on their way (peopleBehind).
    if (G.peopleWait != null && !A.body) A.g.visible = false;

    // what Lethe's residents wear over their heads
    const mk = A.mark; mk.visible = false;
    if (e.kind === 'resident' && !wire && !e.dazed && !iv) {
      const y = hh + 1.36 + Math.sin(G.t * 2) * 0.05;
      // A mark over a head is a marker: on the quiet screen only the one the objective names and anyone ready to be
      // woken (green); every sleeper (white) and the stand-ins (grey boxes) with More HUD info.
      const m = headMark(e, !!getSetting('hudMore'));
      if (m) { mk.visible = true; mk.geometry = m === 'bot' ? MARK.box : MARK.geo; mk.material = m === 'bot' ? MARK.hollow : m === 'goal' ? MARK.amber : MARK.cyan; }
      if (mk.visible) { mk.position.set(e.x * S, y, e.y * S); mk.rotation.y = G.t * 1.5; }
    }
  }
  sweep(actors);
  if (iv?.repeat) {
    // INTRO HOOK: Adrian looks to the café door, the same turn of the head three times over (src/intro.js lookAt).
    const ad = G.residents.find(r => r.kin), A = ad && actors.get(ad), k = introLookAt(iv.t);
    if (A?.body && !A.body.far && k > 0) { A.body.bones.Neck.rotateY(-0.32 * k); A.body.bones.Head.rotateY(-0.62 * k); A.body.bones.Head.rotateX(-0.06 * k); }
  }

  for (const c of cityB) { const wire = seamOn.has(c); if (wire !== c.wire) cityB.setWire(c, wire, seamEdgeMat); }
  seeRules(p);
  seamPool.forEach((m, i) => {
    const s = seamFloor[i];
    m.visible = !!s;
    // On the ground it is over: a patch in the road at the road (at the kerb's height it stood up off the asphalt as a slab).
    if (s) { m.position.set((s.x + s.w / 2) * S, seamY(s), (s.y + s.h / 2) * S); m.scale.set(s.w * S, s.h * S, 1); m.material.map.repeat.set(s.w / T, s.h / T); }
  });

  // The clock always reads late afternoon. As the district wakes, a second set of hands drifts away from the first.
  const sec = Math.floor(G.wt * 2) / 2 * 0.2;          // world time: slowing it slows the hand, never winds it back
  if (!cafeSet && G.cafeSeat) cafeSet = cafeTable(G.cafeSeat);
  buildNotices(city, KERB); poseNotices();               // Control's notices on the walls (src/civic3d.js)
  const minute = Math.PI / 2 - minuteHand(G, performance.now() / 1000);     // held at ten past; it trembles as Lethe slows
  for (const h of hands) {
    const A = handAngles(Math.PI / 2 - minute, G.wt);     // four o'clock and a bit: the hour hand follows the minute
    h.hour.rotation.z = A.hour; h.min.rotation.z = minute; h.sec.rotation.z = iv ? Math.PI / 2 - iv.sec / 60 * TAU : A.sec;      // (INTRO HOOK: the opening's second hand)
    h.ghost.visible = G.glitchLv > 0.05 || G.stage >= 1; h.ghost.rotation.z = -(sec * 1.7 + 1 + G.glitchLv * 3);
    if (G.story?.met411 || G.gapStop > 0) h.ghost.visible = false;        // the minute hand is pinned by minuteHand (src/climax.js)
  }
  const ck = (G.t % 45) / 45;
  cloud.position.x = (-500 + ck * (PW + 1000)) * S; cloud.position.z = PH * 0.42 * S;

  if (edgeMat) {
    const U = edgeMat.uniforms, p = G.player, hk = G.edgeHit;
    U.time.value = performance.now() / 1000;
    U.pl.value.set(p.x * S, 0, p.y * S);
    const age = hk ? (performance.now() - hk.at) / 1000 : 99;
    U.hit.value.set(hk ? hk.x * S : 0, 0, hk ? hk.y * S : 0, age);
    // Shown only when it matters: within five tiles of the edge, far stronger when heading at it, and full on contact.
    const tx = p.x * S, tz = p.y * S, m = EDGE_IN;
    const gaps = [[tx - m, -1, 0], [W - m - tx, 1, 0], [tz - m, 0, -1], [H - m - tz, 0, 1]];
    const [dEdge, nx, nz] = gaps.reduce((a, b) => (b[0] < a[0] ? b : a));
    const toward = ((p.vx || 0) * nx + (p.vy || 0) * nz) > 20;
    const want = Math.max(age < 1.3 ? 1 - age / 1.3 * 0.4 : 0, dEdge < 5 ? (1 - dEdge / 5) * (toward ? 1 : 0.35) : 0);
    U.vis.value += (want - U.vis.value) * Math.min(1, 0.016 * (want > U.vis.value ? 6 : 2.5) * 60 / 60);
    // The gold threads only once she has started to see through Lethe, or for a moment when she touches it.
    const codeWant = G.stage >= 1 || age < 1.5 ? 1 : 0;
    U.code.value += (codeWant - U.code.value) * 0.08;
  }
  if (!warmed) {
    // The first frame, behind the title, draws the whole town once, its shadows too. After that nothing has to be
    // loaded in the middle of a fight. Then each look a body can take that nobody wears yet (warmKit).
    warmed = true; const was = [], held = warmHidden();
    city.traverse(o => { if (o.isMesh) { was.push([o, o.frustumCulled, o.visible]); o.frustumCulled = false; if (o.userData.warm) o.visible = true; } });
    const heldWas = held.map(o => o.visible); for (const o of held) o.visible = true;
    renderer.shadowMap.needsUpdate = true;
    renderer.render(city, camera);
    for (const [o, f, v] of was) { o.frustumCulled = f; o.visible = v; }
    held.forEach((o, i) => { o.visible = heldWas[i]; });
    warmKit();
    if (hallX) warmKit(renderer, hallS, camera);     // the Hall's lights too, once it is built (people who came in after it)
    renderer.shadowMap.needsUpdate = true;
    warm2D();
    warmedAt = performance.now();
  } else if (!hallX && !G.started && performance.now() - warmedAt > 250) warmHall();       // a moment later, still behind the title
  streetCams();
  if (iv) introBirds(city, iv);                     // INTRO HOOK
  renderer.render(city, camera);

  ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
  ctx.clearRect(0, 0, sw, sh);
  drawHackWorld(ctx, HACK_VIEW);                   // the cameras' cones, Argus's doors and jams, and on the feed his targets
  const amt = overlayCity(iv ? [] : list.filter(e => ahead(e.x, e.y)), heights);
  // (the bullet-time colour grade is set in bulletTime())

  // warm light pooling at the edges
  const grad = ctx.createRadialGradient(sw / 2, sh / 2, sh * 0.45, sw / 2, sh / 2, sh * 1.05);
  grad.addColorStop(0, 'rgba(255,190,110,0)'); grad.addColorStop(1, `rgba(120,70,40,${0.2 * (1 - amt)})`);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, sw, sh);

  // The stutter: bands of the picture slip sideways.
  const stK = iv ? iv.stutter : G.stutter;        // (INTRO HOOK: the opening's own stutter)
  if (stK > 0) {
    const k = Math.min(1, stK);
    for (let i = 0; i < 6; i++) {
      const by = Math.random() * sh, bh = 6 + Math.random() * 36, off = (Math.random() - 0.5) * 70 * k, ry = glc.height / sh;
      ctx.filter = glc.style.filter || 'none';      // the slipped bands keep the bullet-time grade
      ctx.drawImage(glc, 0, by * ry, glc.width, bh * ry, off, by, sw, bh);
      ctx.filter = 'none';
    }
    // A warm gold breath, and a few hairline gold seams across the frame where the picture slipped: the rules
    // showing for an instant, in the same gold as the gap's outlines. Never rows of code.
    ctx.fillStyle = `rgba(255,196,92,${0.07 * k})`; ctx.fillRect(0, 0, sw, sh);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.shadowColor = STUTTER_GLOW.color; ctx.shadowBlur = STUTTER_GLOW.blur;
    const beat = Math.floor(performance.now() / 90), rnd = i => { const v = Math.sin(beat * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
    for (let b = 0; b < 3; b++) {          // each seam holds for a beat (90 ms), then jumps: brief, not a strobe
      const by = Math.round(rnd(b) * sh) + 0.5, x0 = rnd(b + 3) * sw * 0.35, x1 = sw - rnd(b + 6) * sw * 0.35;
      ctx.strokeStyle = `rgba(255,214,130,${(0.35 + 0.35 * rnd(b + 9)) * k})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, by); ctx.lineTo(x1, by); ctx.stroke();
    }
    ctx.restore();
  }
}

/* ---------- Argus's street feed, and Lethe's cameras ---------- */

// High over the street, looking north and down, centred on the feed's cursor. The wheel brings it in or out.
function watchAim() {
  const f = G.watch;
  look.dx = look.dy = 0;
  f.zoom = clamp(f.zoom + look.wheel * 0.12, 0.6, 1.6); look.wheel = 0;
  const x = f.camX * S, z = f.camY * S;
  focus.set(x, 0, z);
  if (Math.abs(camera.fov - 50) > 1e-4) { camera.fov = 50; camera.updateProjectionMatrix(); }
  camera.position.set(x, 19 * f.zoom, z + 11 * f.zoom); camera.lookAt(x, 0, z - 0.5);
  camera.updateMatrixWorld();
  cam.view = G.camYaw = G.moveYaw = -Math.PI / 2;      // W pans north, up the screen
  cam.cut = false; wallPlanes[1].constant = 1e4;         // nothing is cut away: from up here no wall is in the way
  aimLens(camera, x, 0, z, false);
  pxPerUnit = 30;
}
// seen: from the street a building hides what is behind it; from up on the feed nothing does.
const HACK_VIEW = { proj: (x, y, h) => project(x, y, h), poly: pts => poly(pts), seen: (x, y, h) => !!G.watch || seen(x, y, h), fadeY: () => G.watch ? 0 : view.h };
// A finger or the mouse on the feed: the spot on the street under it.
G.watchPick = (sx, sy) => (camera && G.watch ? unproject(sx, sy) : null);

// A pole on the corner and a box on top that turns with where the camera looks. Its eye is red while it watches,
// blue while Argus has it looped, and dark before the hunt is on.
let camKit = null;
function streetCams() {
  if (!CAMS.length) return;
  if (!camKit) {
    const metal = new THREE.MeshStandardMaterial({ color: 0x3b4146, roughness: 0.5, metalness: 0.6 });
    const body = new THREE.MeshStandardMaterial({ color: 0xd9dcd6, roughness: 0.45 });
    const eye = { on: new THREE.MeshBasicMaterial({ color: 0xff3a24 }), off: new THREE.MeshBasicMaterial({ color: 0x20262a }), loop: new THREE.MeshBasicMaterial({ color: 0x6fd6ff }) };
    const pole = new THREE.CylinderGeometry(0.045, 0.06, 3.3, 8), box = new THREE.BoxGeometry(0.42, 0.2, 0.2), lens = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 10);
    // The poles are one instanced prop in the lens (src/street3d.js), as a lamp post is: one between the camera and Iris
    // opens, one against the glass veils (Batch I: they were the only poles on the street that did neither).
    const poles = new THREE.InstancedMesh(pole, seeThrough(metal.clone()), CAMS.length), pm = new THREE.Matrix4();
    CAMS.forEach((c, i) => poles.setMatrixAt(i, pm.makeTranslation(c.x * S, KERB + 1.65, c.y * S)));
    poles.castShadow = true; poles.receiveShadow = true; poles.name = 'street camera poles'; city.add(poles); watchProps(city);
    camKit = { eye, list: CAMS.map(c => {
      const g = new THREE.Group(), head = new THREE.Group(), b = new THREE.Mesh(box, body), l = new THREE.Mesh(lens, eye.off);
      b.castShadow = true;
      b.position.x = 0.16; l.rotation.z = Math.PI / 2; l.position.x = 0.39;
      head.add(b, l); head.position.y = KERB + c.h; head.rotation.z = -0.35;
      const tilt = new THREE.Group(); tilt.add(head); tilt.position.y = 0; head.position.y = KERB + c.h;
      g.add(tilt); g.position.set(c.x * S, 0, c.y * S); city.add(g);
      return { c, tilt, l };
    }) };
  }
  for (const k of camKit.list) {
    k.tilt.rotation.y = -k.c.look;
    k.l.material = k.c.frozen > 0 ? camKit.eye.loop : G.stage >= 4 ? (Math.floor(G.t * 1.5) % 2 || k.c.spot > 0 ? camKit.eye.on : camKit.eye.off) : camKit.eye.off;
  }
}

/* ---------- the Hall ---------- */

function buildHall() {
  hallS = new THREE.Scene();
  groundPeople(hallS, hallActors);
  hallS.background = col(0x04090c);
  hallS.fog = new THREE.Fog(0x04090c, 10, 40);
  const amb = new THREE.AmbientLight(0x5a7884, 1.25); hallS.add(amb);
  const top = new THREE.DirectionalLight(0x7f9fae, 0.6); top.position.set(-4, 10, 6); hallS.add(top);
  const X = hallX = { cots: [], lockers: [], drones: [], sits: [], amb, top, beds: [], tins: null, carry: [] };

  if (envMap) { hallS.environment = envMap; hallS.environmentIntensity = 0.08; }
  const fc = canvas(1500, 920), fx = fc.getContext('2d'), rng = mulberry(3);
  fx.fillStyle = '#22383f'; fx.fillRect(0, 0, HW, HH);
  for (let i = 0; i < 5000; i++) { fx.fillStyle = rng() < 0.5 ? 'rgba(140,180,190,0.05)' : 'rgba(0,0,0,0.08)'; fx.fillRect(rng() * HW, rng() * HH, 2 + rng() * 5, 2 + rng() * 5); }
  fx.strokeStyle = '#2d4a54'; fx.lineWidth = 2; fx.beginPath();
  for (let x = 0; x <= HW; x += 50) { fx.moveTo(x, 0); fx.lineTo(x, HH); }
  for (let y = 0; y <= HH; y += 50) { fx.moveTo(0, y); fx.lineTo(HW, y); }
  fx.stroke();
  const fm = surface('concrete_floor_worn_001', { size: 3, color: '#5f7c84', flat: null });
  const fg = new THREE.PlaneGeometry(HW * S, HH * S); fg.rotateX(-Math.PI / 2); fg.translate(HW * S / 2, 0, HH * S / 2); worldUV(fg);
  const floor = new THREE.Mesh(fg, fm.map ? fm : new THREE.MeshStandardMaterial({ map: tex(fc), roughness: 0.82, metalness: 0.1 }));
  floor.receiveShadow = true; hallS.add(floor);
  const wallM = new THREE.MeshStandardMaterial({ color: 0x1b2f36, roughness: 0.9 });
  const wall = (w, h, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallM); m.position.set(x, h / 2, z); hallS.add(m); };
  wall(HW * S + 1, HALL_H, 0.5, HW * S / 2, -0.25); wall(0.5, HALL_H, HH * S, -0.25, HH * S / 2); wall(0.5, HALL_H, HH * S, HW * S + 0.25, HH * S / 2);
  wall(HW * S + 1, HALL_H, 0.5, HW * S / 2, HH * S + 0.25);
  for (let x = 4; x < HW * S; x += 7.8) { wall(0.6, HALL_H, 0.35, x, 0.15); wall(0.6, HALL_H, 0.35, x, HH * S - 0.15); }   // piers
  // the ceiling, its beams, and a few dead lamps hanging from it
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HW * S + 1, HH * S + 1), new THREE.MeshStandardMaterial({ color: 0x0d1a1f, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(HW * S / 2, HALL_H, HH * S / 2); hallS.add(ceil);
  const beamM = new THREE.MeshStandardMaterial({ color: 0x16262c, roughness: 0.9 });
  for (let x = 4; x < HW * S; x += 7.8) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, HH * S), beamM); b.position.set(x, HALL_H - 0.25, HH * S / 2); hallS.add(b); }
  // a thin strip of cold light high along every wall, so the room has edges
  const stripM = X.strip = new THREE.MeshBasicMaterial({ color: 0x1d5f70 });
  for (const [w2, d2, x2, z2] of [[HW * S, 0.06, HW * S / 2, 0.02], [HW * S, 0.06, HW * S / 2, HH * S - 0.02], [0.06, HH * S, 0.02, HH * S / 2], [0.06, HH * S, HW * S - 0.02, HH * S / 2]]) {
    for (const y of [4.6, 0.25]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w2, 0.05, d2), stripM); m.position.set(x2, y, z2); hallS.add(m); }
  }
  const shadeM = new THREE.MeshStandardMaterial({ color: 0x2a3a40, roughness: 0.6, metalness: 0.4 });
  for (let x = 8; x < HW * S; x += 7.8) for (const z of [7, 20]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.6), shadeM); c.position.set(x, HALL_H - 0.8, z);
    const sh = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.35, 16, 1, true), shadeM); sh.position.set(x, HALL_H - 1.7, z);
    hallS.add(c, sh);
  }

  // every cot, and whoever is on it
  const m4 = () => new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), q0 = new THREE.Quaternion();
  instanced(M.cot, hall.cots.map(c => m4().compose(new THREE.Vector3(c.x * S, 0, c.y * S), q0, one)), hallS);
  X.pulse = new THREE.MeshBasicMaterial({ color: 0x5ac8eb });
  X.amber = new THREE.MeshBasicMaterial({ color: 0xe0a83a });
  X.red = new THREE.MeshBasicMaterial({ color: 0xb4463a });
  X.line = new THREE.MeshBasicMaterial({ color: CYAN });
  const arc = new THREE.TorusGeometry(0.2, 0.02, 6, 14, Math.PI), stub = new THREE.BoxGeometry(0.06, 0.04, 21 * S), dot = new THREE.BoxGeometry(0.12, 0.12, 0.12);
  for (const c of hall.cots) {
    const o = { c };
    if (c.res || c.mine || c.oda) {
      const s = own(M.sleeper); o.g = s.g; o.mats = s.mats;
      s.g.position.set(c.x * S, 0.44, c.y * S); hallS.add(s.g);
      o.body = pick(s.g, 'Body'); o.head = pick(s.g, 'Head'); o.crumple = pick(s.g, 'Crumple');
      o.skin = s.mats.find(m => m.name === 'Skin'); o.hair = s.mats.find(m => m.name === 'Hair'); o.blanket = s.mats.find(m => m.name === 'Blanket');
      const face = appearance(c.res || { kind: c.mine ? 'player' : 'oda' }, true);
      o.rest = col(face.skin).lerp(col('#a8b5ba'), .21);
      o.skin.color.copy(o.rest); o.hair.color.set(face.hair);
    }
    if (c.res) {
      o.halo = new THREE.Mesh(arc, X.pulse); o.halo.position.set(c.x * S, 0.56, c.y * S - 0.62); hallS.add(o.halo);
      o.stub = new THREE.Mesh(stub, X.line); o.stub.position.set(c.x * S, 0.02, (c.y - 41.5) * S); hallS.add(o.stub);
      o.dot = new THREE.Mesh(dot, X.red); o.dot.position.set(c.x * S, 0.95, c.y * S - 1.0); hallS.add(o.dot);
    }
    X.cots.push(o);
  }
  // the lines: every cot is wired to a trunk, and every trunk runs to Lethe's cabinet
  const cab = hall.cabinet;
  for (const y of ROWS) { const m = new THREE.Mesh(new THREE.BoxGeometry((cab.x - 230) * S, 0.05, 0.1), X.line); m.position.set((cab.x + 230) / 2 * S, 0.025, (y - 52) * S); hallS.add(m); }
  { const len = (ROWS[3] - 52 - cab.y) * S, m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, len), X.line); m.position.set(cab.x * S, 0.03, (cab.y + (ROWS[3] - 52 - cab.y) / 2) * S); hallS.add(m); }

  const P = M.hall_props, prop = (name, x, y, rot = 0) => {
    const g = pick(P, name).clone(true); g.position.set(x * S, 0, y * S); g.rotation.y = rot; hallS.add(g); return g;
  };
  for (const l of hall.lockers) { const g = prop('Locker', l.x, l.y, l.y > HH / 2 ? Math.PI : 0); X.lockers.push({ l, light: pick(g, 'LockerLight') }); }
  prop('Tap', hall.tap.x, hall.tap.y);
  X.cab = prop('Cabinet', cab.x, cab.y);
  X.glow = pick(X.cab, 'CabinetGlow').material = pick(X.cab, 'CabinetGlow').material.clone();
  const cs = hall.console;
  X.console = prop('Console', cs.x, cs.y);
  X.crate = prop('Crate', hall.camp.x + 36, hall.camp.y);
  X.tins = [0, 1, 2, 3, 4, 5].map(i => pick(X.crate, 'Tin' + i));
  X.lantern = prop('Lantern', hall.camp.x, hall.camp.y);
  X.lanternGlow = pick(X.lantern, 'LanternGlow'); X.lanternGlow.material = X.lanternGlow.material.clone();
  X.tin = pick(P, 'TinCarried').clone(true); hallS.add(X.tin);
  // The camp (src/camp.js): the east door the foragers use, the lookout's rail, bedrolls for the night and the sick,
  // and a tin in each returning forager's hands. Built once; each frame only moves and shows them.
  {
    // Two draws for all of it: the door's dark leaf, and every frame, jamb and rail bar in one merged mesh.
    const frameM = new THREE.MeshStandardMaterial({ color: 0x2c4148, roughness: 0.7, metalness: 0.3 });
    const doorM = new THREE.MeshStandardMaterial({ color: 0x0b1215, roughness: 0.95 });
    const dz = DOOR.y * S, dx = HW * S - 0.02, rz = (RAIL.y + 4) * S, rx = RAIL.x * S;
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const leaf = new THREE.Mesh(box(0.08, 2.3, 1.3, dx, 1.15, dz), doorM);
    const parts = [box(0.18, 2.5, 0.12, dx - 0.05, 1.25, dz - 0.71), box(0.18, 2.5, 0.12, dx - 0.05, 1.25, dz + 0.71), box(0.18, 0.12, 1.54, dx - 0.05, 2.5, dz),
      box(70 * S, 0.06, 0.06, rx, 1.0, rz), box(70 * S, 0.06, 0.06, rx, 0.55, rz), ...[-35, 0, 35].map(px => box(0.07, 1.0, 0.07, rx + px * S, 0.5, rz))];
    const frames = new THREE.Mesh(mergeGeometries(parts), frameM);
    hallS.add(leaf, frames);
    const matG = new THREE.BoxGeometry(0.9, 0.05, 2.1), matM = new THREE.MeshStandardMaterial({ color: 0x3a4a3e, roughness: 1 });
    for (let i = 0; i < 14; i++) {
      const s = own(M.sleeper), mat = new THREE.Mesh(matG, matM);
      const o = { g: s.g, mat, body: pick(s.g, 'Body'), head: pick(s.g, 'Head'), crumple: pick(s.g, 'Crumple'),
        skin: s.mats.find(m => m.name === 'Skin'), hair: s.mats.find(m => m.name === 'Hair'), blanket: s.mats.find(m => m.name === 'Blanket'), who: null };
      o.crumple.visible = false; s.g.visible = mat.visible = false;
      hallS.add(s.g, mat); X.beds.push(o);
    }
    for (let i = 0; i < 4; i++) { const t = pick(P, 'TinCarried').clone(true); t.visible = false; hallS.add(t); X.carry.push(t); }
  }

  const pt = (c, i, d, x, y, h) => { const l = new THREE.PointLight(c, i, d, 1.7); l.position.set(x * S, h, y * S); hallS.add(l); return l; };
  X.meLight = pt(0xe6f2f4, 16, 8, 0, 0, 1.6);
  X.lampLight = pt(0xffc56e, 14, 7.5, hall.camp.x, hall.camp.y, 0.7);
  X.cabLight = pt(0x2aa7c9, 9, 6, cab.x, cab.y + 50, 1.6);
  pt(0x2aa7c9, 2.5, 3, cs.x, cs.y + 14, 1.2);

  X.cone = new THREE.MeshBasicMaterial({ color: 0xd7eef4, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false });
  X.eye = pick(M.drone, 'DroneEye').material.clone();
  for (let i = 0; i < 2; i++) {
    // Each Drone has its own cone and eye, so only the one that sees you turns red.
    const cone = X.cone.clone(), eye = X.eye.clone();
    const g = M.drone.clone(true); pick(g, 'DroneEye').material = eye;
    const beam = new THREE.Group(), fan = new THREE.Mesh(new THREE.CircleGeometry(1, 28, -CONE, CONE * 2), cone);
    fan.rotation.x = Math.PI / 2; beam.add(fan);
    const spot = new THREE.SpotLight(0xe4f4f8, 70, 9, CONE * 1.05, 0.35, 1.4);
    hallS.add(g, beam, spot, spot.target);
    X.drones.push({ g, beam, spot, cone, eye });
  }
}

const hallLook = {
  get wren() { return lookFor(hallWren, true); },
  get oda() { return lookFor(hallOda, true); },
  get tick() { return lookFor(hallTick, true); },
};
const hallWren = { kind: 'player' }, hallOda = { kind: 'oda' }, hallTick = { kind: 'tick' };

// Everyone out here, where the camp's day puts them (src/camp.js campSpots). Asleep or sick, they are a body under a
// blanket on a bedroll; out past the east door, nobody is drawn but their figure is kept warm for when they come back.
const SIT = { sit: true }, KNEEL = { sit: true, busy: true };
function campPeople(X, ad) {
  let b = 0, t = 0;
  for (const p of campSpots()) {
    const r = p.r;
    if (ad && r === ad.r) continue;
    if (p.pose === 'away' || p.pose === 'cot') { const A = hallActors.get(r); if (A) A.kept = frameNo; continue; }
    if (p.pose === 'lie') {
      const o = X.beds[b++];
      if (!o) continue;
      if (o.who !== r) {
        o.who = r; const face = appearance(r, true);
        o.skin.color.set(face.skin); o.hair.color.set(face.hair); o.blanket.color.set(p.m.sick ? '#6d5f4a' : '#4f6258');
      }
      o.g.visible = o.mat.visible = true;
      o.g.position.set(p.x * S, 0.07, p.y * S); o.g.rotation.y = Math.PI / 2 - p.facing;
      o.mat.position.set(p.x * S, 0.025, p.y * S); o.mat.rotation.y = o.g.rotation.y;
      o.body.visible = o.head.visible = true;
      const A = hallActors.get(r); if (A) A.kept = frameNo;
      continue;
    }
    const A = actorFor(hallActors, hallS, r);
    A.look(lookFor(r, true)); A.n.Gun.visible = false;
    pose(A, p, p.pose === 'sit' ? SIT : p.pose === 'kneel' ? KNEEL : undefined);
    if (p.carry && t < X.carry.length) { const k = X.carry[t++]; k.visible = true; k.position.set(p.x * S + Math.cos(p.facing) * 0.3, 0.95, p.y * S + Math.sin(p.facing) * 0.3); }
  }
  for (; b < X.beds.length; b++) { const o = X.beds[b]; if (!o.g.visible) break; o.g.visible = o.mat.visible = false; }
  for (; t < X.carry.length; t++) X.carry[t].visible = false;
}

// Where the camp needs Iris (src/camp.js): someone at a cot, or the meeting at the lamp. A ring on the floor under
// it and a word above; off the screen, an arrow at the edge pointing the way.
function campMarker(sw, sh) {
  const c = G.camp;
  if (!c || G.realm !== 'real' || G.dialog || G.help) return;
  const ev = c.ev, at = ev && ev.kind !== 'raid' ? eventSpot(c) : c.queue.length && G.stage >= 4 && !ev ? hall.camp : null;
  if (!at) return;
  // Someone at a cot is the goal right now: green; the meeting is plain information (one colour language, src/ui/field.js).
  const urgent = !!ev, colr = urgent ? '#7dffb0' : '#fff5dc', word = urgent ? 'COT ' + ev.cot + '  ·  ' + Math.ceil(ev.t) + 's' : 'MEETING';
  floorMark(at, colr, word, sw, sh);
}
// The help ladder in the Hall (src/guide.js updatePlaceGuide, step 2: the lamp, then her cot): gold, never green. The
// middle rung is a faint shimmer on the floor only; the top rung the ring, its name and the edge arrow.
function hallGuideMarker(sw, sh) {
  const m = G.guide?.mark;
  if (G.realm !== 'real' || G.stage !== 2 || !m || G.dialog || G.help || G.campGoal || !isFinite(m.x) || !isFinite(m.y)) return;
  if (Math.hypot(hall.me.x - m.x, hall.me.y - m.y) < 60) return;          // there: the prompt says the rest
  floorMark(m, '#ffd27a', m.faint ? '' : m.label, sw, sh, m.faint);
}
// A ring on the floor and a word above it; off the screen, a chevron at the edge (none for a faint mark).
function floorMark(at, colr, word, sw, sh, faint = false) {
  const q = project(at.x, at.y, 0), top = project(at.x, at.y, 2.3), k = 0.5 + 0.5 * Math.sin(G.t * 4);
  const on = !q.behind && q.x > 30 && q.x < sw - 30 && q.y > 60 && q.y < sh - 30;
  if (faint && !on) return;
  ctx.save();
  if (faint) {
    ctx.strokeStyle = colr; ctx.globalAlpha = 0.2 + 0.2 * (0.5 + 0.5 * Math.sin(G.t * 2.4)); ctx.lineWidth = 2; ctx.setLineDash?.([5, 6]);
    const r = Math.max(12, Math.abs(project(at.x + 24, at.y, 0).x - q.x));
    ctx.beginPath(); ctx.ellipse(q.x, q.y, r, r * 0.45, 0, 0, TAU); ctx.stroke(); ctx.setLineDash?.([]);
  } else if (on) {
    ctx.strokeStyle = colr; ctx.globalAlpha = 0.5 + 0.4 * k; ctx.lineWidth = 2.5;
    const r = Math.max(14, Math.abs(project(at.x + 30, at.y, 0).x - q.x));
    ctx.beginPath(); ctx.ellipse(q.x, q.y, r * (1 + 0.15 * k), r * 0.45 * (1 + 0.15 * k), 0, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1; ctx.font = `700 11px ${MONO}`; ctx.letterSpacing = '1.5px';
    const tw = ctx.measureText(word).width;
    ctx.fillStyle = 'rgba(6,12,15,0.72)'; ctx.fillRect(top.x - tw / 2 - 9, top.y - 11, tw + 18, 22);
    ctx.fillStyle = colr; ctx.fillRect(top.x - tw / 2 - 9, top.y - 11, 2, 22); ctx.fillText(word, top.x, top.y + 1);
    ctx.letterSpacing = '0px';
  } else {
    // Off the screen: a chevron on the edge, on the line from the middle of the screen towards it.
    let dx = q.x - sw / 2, dy = q.y - sh / 2; if (q.behind) { dx = -dx; dy = -dy; }
    const a = Math.atan2(dy, dx), m = Math.min((sw / 2 - 60) / Math.abs(Math.cos(a) || 1e-6), (sh / 2 - 110) / Math.abs(Math.sin(a) || 1e-6));
    const ex = sw / 2 + Math.cos(a) * m, ey = sh / 2 + Math.sin(a) * m;
    // Its name beside it, as stage 1's edge arrow has (Batch E2: the Hall's chevron had none).
    if (word) {
      ctx.font = `700 11px ${MONO}`; ctx.letterSpacing = '1.5px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(word).width, w = edgeWord(a, ex, ey, tw, sw, sh);
      ctx.fillStyle = 'rgba(6,12,15,0.72)'; ctx.fillRect(w.x - tw / 2 - 9, w.y - 11, tw + 18, 22);
      ctx.fillStyle = colr; ctx.fillRect(w.x - tw / 2 - 9, w.y - 11, 2, 22); ctx.fillText(word, w.x, w.y + 1);
      ctx.letterSpacing = '0px';
    }
    ctx.translate(ex, ey); ctx.rotate(a);
    ctx.fillStyle = colr; ctx.globalAlpha = 0.6 + 0.4 * k;
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
// Where an edge chevron's name sits: just inside it, towards the middle of the screen, and wholly on the screen.
export function edgeWord(a, ex, ey, tw, sw, sh) {
  const c = Math.cos(a), s = Math.sin(a);
  const x = ex - c * (tw / 2 + 26), y = ey - s * 26;
  return { x: Math.min(sw - tw / 2 - 12, Math.max(tw / 2 + 12, x)), y: Math.min(sh - 16, Math.max(16, y)) };
}

function drawHall(sw, sh, flash) {
  if (!hallX) buildHall();
  const X = hallX, m = hall.me, cp = hall.camp, cs = hall.console, tick = G.control === 'tick';
  const pulse = 0.5 + 0.5 * Math.sin(G.t * 2);       // every sleeper pulses in unison
  const fx = flash ? hall.myCot.x : m.x, fy = flash ? hall.myCot.y : m.y;
  cam.foe = null;
  aim(fx, fy, 0, flash, solidHall);
  G.view.w = 24 * T; G.view.h = 15 * T; if (!flash) { G.cam.x = fx - G.view.w / 2; G.cam.y = fy - G.view.h * 0.62; }

  X.pulse.color.setRGB(0.2 + pulse * 0.25, 0.55 + pulse * 0.4, 0.7 + pulse * 0.3);
  X.amber.color.setRGB(0.9, 0.62, 0.2).multiplyScalar(0.5 + 0.5 * Math.abs(Math.sin(G.t * 11)));
  X.line.color.setRGB(0.1 + pulse * 0.08, 0.42 + pulse * 0.25, 0.52 + pulse * 0.28);
  X.glow.emissiveIntensity = 2 + pulse * 3;
  X.cabLight.intensity = 6 + pulse * 5;

  for (const o of X.cots) {
    const c = o.c, r = c.res;
    if (c.mine) { const here = tick || flash; o.body.visible = o.head.visible = here; o.crumple.visible = !here; continue; }
    if (c.oda) { o.body.visible = o.head.visible = false; o.crumple.visible = true; continue; }
    if (!r) continue;
    const gone = !r.out && (!r.alive || r.dying), up = !!r.out && !r.under;     // under: walked back in (src/camp.js)
    o.body.visible = o.head.visible = !up; o.crumple.visible = up;
    o.blanket.color.set(gone ? '#2f3d41' : '#5a6e72'); if (gone) o.skin.color.set('#4a4f50'); else o.skin.color.copy(o.rest);
    o.halo.visible = !up && !gone; o.halo.material = r.dazed ? X.amber : X.pulse;
    o.stub.visible = !r.awake && r.alive && !r.dying && !up;
    o.dot.visible = !!gone;
  }
  for (const k of X.lockers) k.light.visible = k.l.tins > 0;
  X.tins.forEach((t, i) => { t.visible = i < hall.crate; });
  const lit = !(hall.lampOff > 0), night = campDark();
  // Night in the Hall (src/camp.js): the room goes dark and the lamp is turned down low.
  X.amb.intensity = 1.25 * (1 - 0.5 * night); X.top.intensity = 0.6 * (1 - 0.55 * night);
  X.lampLight.intensity = lit ? (13 + Math.sin(G.t * 9) * 0.8) * (1 - 0.42 * night) : 0;
  X.lanternGlow.material.emissiveIntensity = lit ? 4 : 0; X.lanternGlow.material.color.set(lit ? '#ffd98a' : '#3a3a34');

  // whoever is on their feet, and everyone round the lamp
  const dz = flash ? 0 : clamp(hall.daze / 9, 0, 1);
  if (!flash) {
    const A = actorFor(hallActors, hallS, 'me');
    A.look(tick ? hallLook.tick : hallLook.wren);
    pose(A, m);
    A.n.Gun.visible = false;
    X.tin.visible = tick && G.op.carrying;
    if (X.tin.visible) X.tin.position.set(m.x * S + Math.cos(m.facing) * 0.3, 0.62, m.y * S + Math.sin(m.facing) * 0.3);
    X.meLight.position.set(m.x * S, 1.7, m.y * S);
    X.meLight.distance = (215 - dz * 150) * S * 1.35; X.meLight.intensity = 16;
  } else { X.tin.visible = false; X.meLight.position.set(fx * S, 1.9, fy * S); X.meLight.distance = 10; X.meLight.intensity = 22; }
  const sit = (key, look, ang, rad = 34) => {
    const A = actorFor(hallActors, hallS, key);
    A.look(look); A.n.Gun.visible = false;
    pose(A, { x: cp.x + Math.cos(ang) * rad, y: cp.y + Math.sin(ang) * rad, facing: ang + Math.PI, moving: false }, { sit: true });
  };
  sit('oda', hallLook.oda, -2.4);
  const ad = adrianStand();                                       // at the cabinet scene Adrian stands by it, not at the lamp
  if (G.camp) campPeople(X, ad);
  else G.freed.filter(r => !ad || r !== ad.r).forEach((r, i) => sit(r, lookFor(r, true),
    i < 9 ? -1.5 + i * 0.62 : -1.3 + (i - 9) * 0.5, i < 9 ? 34 : 56));   // past the ninth, a second ring further from the lamp
  if (ad) {
    const A = actorFor(hallActors, hallS, ad.r);
    A.look(lookFor(ad.r, true)); A.n.Gun.visible = false;
    pose(A, { x: ad.x, y: ad.y, facing: Math.atan2(m.y - ad.y, m.x - ad.x), moving: false });
  }
  if (G.op.unlocked && G.op.down <= 0 && !tick) {                 // Argus at his desk
    const A = actorFor(hallActors, hallS, 'tick');
    A.look(hallLook.tick); A.n.Gun.visible = false;
    pose(A, { x: cs.x, y: cs.y + 24, facing: -Math.PI / 2, moving: false }, { sit: true, busy: true, y: 0.2 });
  }
  sweep(hallActors);

  const R = droneRange();
  X.drones.forEach((d, i) => {
    const w = hall.wardens[i];
    d.g.visible = d.beam.visible = d.spot.visible = !!w;
    if (!w) return;
    const y = 1.15 + Math.sin(G.t * 2.3 + i) * 0.06;
    d.g.position.set(w.x * S, y, w.y * S); d.g.rotation.y = Math.PI / 2 - w.facing;
    d.beam.position.set(w.x * S, 0.03, w.y * S); d.beam.rotation.y = -w.facing; d.beam.scale.setScalar(R * S);
    d.spot.position.set(w.x * S, y, w.y * S); d.spot.distance = R * S * 1.25;
    d.spot.target.position.set((w.x + Math.cos(w.facing) * R * 0.75) * S, 0, (w.y + Math.sin(w.facing) * R * 0.75) * S);
    const al = w.alert ?? hall.seen;
    d.cone.color.set(al > 0 ? 0xe65a46 : 0xd7eef4); d.cone.opacity = al > 0 ? 0.16 + al * 0.22 : 0.1;
    d.eye.emissive.set(al > 0 ? 0xe0503e : 0x2aa7c9); d.eye.color.copy(d.eye.emissive);
    d.spot.color.set(al > 0 ? 0xff9a88 : 0xe4f4f8);
  });

  renderer.render(hallS, camera);
  if (glc.style.filter) { glc.style.filter = ''; lastGrade = -1; }

  ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
  ctx.clearRect(0, 0, sw, sh);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // name plates, for the cots close enough to read
  for (const c of hall.cots) {
    const d = Math.hypot(c.x - fx, c.y - fy);
    if (c.mine) { const q = project(c.x, c.y + 40, 0); ctx.fillStyle = '#e0a83a'; ctx.font = `700 10px ${MONO}`; ctx.fillText('YOUR COT', q.x, q.y); continue; }
    if (!c.res || d > 150) continue;
    const r = c.res, gone = !r.out && (!r.alive || r.dying), q = project(c.x, c.y + 40, 0);
    ctx.globalAlpha = clamp((150 - d) / 60, 0, 1);
    ctx.fillStyle = gone ? '#b0655c' : '#8fc3d0'; ctx.font = `600 10px ${MONO}`;
    ctx.fillText(r.kin ? FATHER_COT : r.name.toUpperCase(), q.x, q.y);
    ctx.globalAlpha = 1;
  }
  { const q = project(cab.x, cab.y + 60, 0); ctx.fillStyle = '#6fc7de'; ctx.font = `700 11px ${MONO}`; ctx.fillText(Up.control, q.x, q.y); }
  const line = hall.talk.lines[hall.talk.i];                 // camp talk
  if (line && !flash) { const q = project(cp.x, cp.y, 1.5); talkBox(ctx, line, q.x, q.y, sw, sh, 12); }
  if (!flash && !tick) { campMarker(sw, sh); hallGuideMarker(sw, sh); }
  if (dz > 0.05) { ctx.fillStyle = `rgba(226,240,244,${dz * dz * 0.85})`; ctx.fillRect(0, 0, sw, sh); }   // waking: everything is white and swimming
  if (!flash && hall.seen > 0) {
    const q = project(m.x, m.y, 0.55);
    ctx.strokeStyle = '#e0503e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(q.x, q.y, 30, -Math.PI / 2, -Math.PI / 2 + hall.seen * TAU); ctx.stroke();
    ctx.fillStyle = '#e0503e'; ctx.font = `800 13px ${MONO}`; ctx.fillText('SEEN', q.x, q.y - 46);
  }
}
const cab = hall.cabinet;

/* ---------- the opening (INTRO HOOK: src/intro.js) ---------- */

// The opening draws the City (or, for a second and a half, the Hall) through its own lens, then its words over the
// top. On a first visit the title itself fades in over the last shot: drawn onto a plate of its own and laid over at
// the opening's strength, so the picture under it does not fade with it. From the pause menu it ends on a title card.
let introOn = false, introPlate = null;
function drawIntro(sw, sh) {
  const v = introView();
  introOn = true;
  if (v.scene === 'hall') introHall(v, sw, sh);
  else { drawCity(sw, sh, v); if (v.t > 28.6 && v.t < 30) introWarm(); }
  // The colour drains as everything stops; the Hall is cold and dim. (Set after the city's own grade, which is told
  // nothing changed, so it leaves this one alone.)
  const g = Math.round(v.grade * 40) / 40;
  const f = v.scene === 'hall' ? 'saturate(0.8) brightness(1.12) contrast(1.1)' : g > 0 ? `saturate(${1 - 0.62 * g}) contrast(${1 + 0.1 * g}) brightness(${1 - 0.07 * g})` : '';
  if (glc.style.filter !== f) glc.style.filter = f;
  lastGrade = 0;
  ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
  // Under the title, the street darkens first, the way the title sheet itself shades it, so the logotype comes up out of
  // the dark and never stands faint on bright brick. It gives way as the sheet (which carries its own shade) arrives.
  const shade = introShade(v.t) * (1 - v.titleIn);
  if (shade > 0.003 && !G.started) {
    ctx.save(); ctx.globalAlpha = shade;
    const g = ctx.createLinearGradient(0, 0, sw, 0);
    g.addColorStop(0, '#0e100ef2'); g.addColorStop(.36, '#10100fd9'); g.addColorStop(.514, '#10100fb0'); g.addColorStop(.66, '#12120f66'); g.addColorStop(1, '#10121038');
    ctx.fillStyle = g; ctx.fillRect(0, 0, sw, sh);
    const f = ctx.createLinearGradient(0, sh, 0, sh - 134);
    f.addColorStop(0, '#080b0cf5'); f.addColorStop(.42, '#080b0caa'); f.addColorStop(1, '#080b0c00');
    ctx.fillStyle = f; ctx.fillRect(0, sh - 134, sw, 134);
    ctx.restore();
  }
  if (v.titleIn > 0.001 && !G.started) {
    if (!introPlate) introPlate = canvas(hud.width, hud.height);
    if (introPlate.width !== hud.width || introPlate.height !== hud.height) { introPlate.width = hud.width; introPlate.height = hud.height; }
    const pc = introPlate.getContext('2d');
    pc.setTransform(1, 0, 0, 1, 0, 0); pc.clearRect(0, 0, introPlate.width, introPlate.height);
    pc.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    drawHUD(pc, sw, sh, mini);                          // the title, exactly as it will stand a moment later
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = v.titleIn; ctx.drawImage(introPlate, 0, 0); ctx.restore();
  }
  if (v.card > 0.001) introCard(sw, sh, v.card);
  ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
  drawIntroOverlay(ctx, sw, sh, v);
}
// From the pause menu there is no title to land on: the logotype and the tagline, centred over the stopped street.
function introCard(sw, sh, k) {
  ctx.save();
  ctx.globalAlpha = k;
  ctx.fillStyle = 'rgba(12,13,12,0.62)'; ctx.fillRect(0, 0, sw, sh);
  const ww = 568, hh = WORDMARK.top + WORDMARK.gap + WORDMARK.low, z = Math.min(sw * 0.5 / ww, sh * 0.34 / hh);
  ctx.save(); ctx.translate(sw / 2 - ww * z / 2, sh * 0.44 - hh * z); ctx.scale(z, z); wordmark(ctx, 0, 0); ctx.restore();
  const size = Math.max(15, Math.round(23 * Math.min(1, z * 1.6)));
  ctx.fillStyle = '#fff5dc'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `400 ${size}px Georgia, "Times New Roman", serif`;
  ctx.fillText('Everyone here logged in years ago.', sw / 2, sh * 0.44 + size * 2.2);
  ctx.font = `italic 400 ${size}px Georgia, "Times New Roman", serif`;
  ctx.fillText('Nobody logged out.', sw / 2, sh * 0.44 + size * 3.6);
  ctx.restore();
}
// The glimpse of the Hall: a row of sleepers on their cots in the near dark, then one still hand. The sleepers are
// the street's own people (lookFor's Hall dress), laid on the cots of row 2 for the glimpse only (src/intro3d.js
// layAsleep). Everything set here drawHall sets again for itself the next time the Hall is really drawn.
const HALL_HAND = { x: 16.875, z: 11.25 };           // the close shot's cot: row 2, third from the west
const introSleepers = [], introAt = new THREE.Vector3(), introRow = ROWS[1];
// Built once, under the stutter (a hitch there reads as part of it), so the cut to the Hall is clean.
function introWarm() {
  if (introSleepers.length) return;
  if (!hallX) buildHall();
  for (const o of hallX.cots) {
    const c = o.c;
    if (!c.res || Math.abs(c.y - introRow) > 60 || introSleepers.length >= 9) continue;
    const A = new Actor(hallS, c.res);
    A.look(lookFor(c.res, true));
    if (!A.body) { A.drop(); continue; }
    if (A.n.Gun) A.n.Gun.visible = false;
    if (A.n.Prop) A.n.Prop.visible = false;
    layAsleep(A.body, c.x * S, c.y * S, 0.5, introSleepers.length);
    easeFingers(A.body);
    A.g.visible = false;
    introSleepers.push({ A, o });
  }
  introLamp(hallS, 0, 0, introAt, true).intensity = 0;              // in the scene before the shaders are made
  renderer.compile?.(hallS, camera);
}
function introHall(v, sw, sh) {
  introWarm();
  const X = hallX;
  for (const o of X.cots) {
    if (o.g) o.g.visible = false;                                    // the stand-in sleepers: the real ones lie here
    if (o.halo) { o.halo.visible = false; o.halo.material = X.pulse; o.stub.visible = true; o.dot.visible = false; }
  }
  let near = null;
  for (const s of introSleepers) {
    s.A.g.visible = true;
    if (s.o.halo) s.o.halo.visible = true;              // (their lines; the empty cots' rings stay dark)
    if (Math.abs(s.o.c.x * S - HALL_HAND.x) < 0.6) near = s;
  }
  for (const d of X.drones) d.g.visible = d.beam.visible = d.spot.visible = false;
  for (const A of hallActors.values()) A.g.visible = false;
  for (const b of X.beds) b.g.visible = b.mat.visible = false;
  for (const t of X.carry) t.visible = false;
  X.tin.visible = false;
  // A memory, not a showroom: almost no fill, the rings and wires barely there, one cold light from above.
  X.pulse.color.setRGB(0.04, 0.12, 0.15); X.line.color.setRGB(0.01, 0.035, 0.045); X.strip.color.setRGB(0.012, 0.04, 0.05);
  X.amb.intensity = 0.05; X.top.intensity = 0.05;
  hallS.environmentIntensity = 0.02;
  X.lampLight.intensity = 0; X.lanternGlow.material.emissiveIntensity = 0;
  X.glow.emissiveIntensity = 0.5; X.cabLight.intensity = 0.6; X.meLight.intensity = 0;
  if (v.shot === 'hand' && near) {
    // The lens finds the hand where the body put it, and holds on it, drifting a hair.
    sleeperHand(near.A.body, introAt);
    const k = (v.t - 30.85) / 0.65;
    v.at[0] = introAt.x; v.at[1] = introAt.y; v.at[2] = introAt.z;
    v.eye[0] = introAt.x + 0.34 - 0.02 * k; v.eye[1] = introAt.y + 0.3; v.eye[2] = introAt.z - 0.3 + 0.015 * k;
    v.fov = 32;
    introAt.z += 0.1; introAt.x -= 0.04;                               // (the pool's centre on the hand as the lens sees it)
    const L = introLamp(hallS, introAt.x - 0.1, introAt.z - 0.05, introAt, true);
    L.intensity = 40; L.distance = 9; L.angle = 0.075;
  } else {
    // Down the row: the cots go back into the dark, the sleepers only shapes against the light far down it.
    introAt.set(HALL_HAND.x, 0.5, introRow * S);
    const L = introLamp(hallS, HALL_HAND.x - 0.4, introRow * S - 0.2, introAt, true);
    L.intensity = 90; L.distance = 13; L.angle = 0.5;
    X.amb.intensity = 0.32; X.top.intensity = 0.8;
  }
  introLens(camera, v);
  renderer.render(hallS, camera);
  ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
  ctx.clearRect(0, 0, sw, sh);
  const gr = ctx.createRadialGradient(sw / 2, sh / 2, sh * 0.15, sw / 2, sh / 2, sh * 0.9);
  gr.addColorStop(0, 'rgba(1,3,4,0)'); gr.addColorStop(1, 'rgba(1,3,4,0.85)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, sw, sh);
}
// The opening is over (ended or skipped): its birds go, its colour goes, and the game's own view carries on.
function introOff() {
  introOn = false;
  if (city) introGone(city);
  if (hallS) {
    introLampGone(hallS);
    for (const s of introSleepers) s.A.drop();
    introSleepers.length = 0;
    if (hallS.environment) hallS.environmentIntensity = 0.08;
    if (hallX) { hallX.strip.color.set(0x1d5f70); for (const o of hallX.cots) if (o.g) o.g.visible = true; }
  }
  if (glc.style.filter) glc.style.filter = '';
  lastGrade = -1;
}

/* ---------- one frame ---------- */

// The pointer is only held while you are steering the camera.
function releasePointer() {
  if (locked() && shouldRelease()) letGo();
}
function crosshair(sw, sh) {
  // Nothing to steer while knocked out or while the picture fades between places.
  if (G.over || !G.started || G.code || G.help || G.dialog || G.fade || G.player?.ko > 0) return;
  ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
  if (locked()) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(sw / 2, sh / 2, 5, 0, TAU); ctx.stroke();
  }
}

export function render() {
  releasePointer();
  if (G.help || G.code || G.over) {
    // Both reference sheets are opaque, and the loom pauses the street
    // behind its DOM panel. Keep the last WebGL image until play resumes.
    lastF = 0;
    look.dx = look.dy = look.wheel = 0;
    ctx.setTransform(G.dpr,0,0,G.dpr,0,0);
    ctx.clearRect(0,0,view.w,view.h);
    drawHUD(ctx,view.w,view.h,mini);
    return;
  }
  if (lost) { lastF = 0; lostNotice(); return; }
  frameNo++; Body.tick = frameNo; watchSpeed();
  if (G.intro) { drawIntro(view.w, view.h); return; }          // INTRO HOOK: the opening owns the picture while it plays
  if (introOn) introOff();
  if (G.started && !G.code && !G.help && !G.over && look.tryAgain) look.tryAgain();   // a click that came too soon after Esc
  const sw = view.w, sh = view.h;
  // A new realm, or a new body to follow: drop the old fight framing and cut straight to whoever is in control.
  const where = G.realm + ':' + G.control + (G.watch ? ':watch' : '');
  if (where !== cam.where) {
    if (cam.where !== undefined) { cam.foe = null; cam.fightRange = cam.runT = cam.cf = cam.bt = cam.bf = cam.dive = cam.dip = 0; cam.btOn = false; snapNext = true; }
    cam.where = where;
  }
  // Outside, or for the split second when a starving body bleeds through into the game.
  if (G.realm === 'real' && !G.watch) drawHall(sw, sh, false);
  else if (G.bleed > 0 && !G.dialog && !G.watch) {
    // The flash borrows the camera. Put the city's camera back afterwards so the next frame does not pump.
    const keep = { ...cam }, feelKept = { ...F }, at = focus.clone(), yaw = G.camYaw, px = pxPerUnit, sn = snapNext;
    drawHall(sw, sh, true);
    snapNext = sn; Object.assign(cam, keep); Object.assign(F, feelKept); focus.copy(at); G.moveYaw = G.camYaw = yaw; pxPerUnit = px;
  }
  else drawCity(sw, sh);
  if (G.fade) { ctx.fillStyle = `rgba(234,246,249,${1 - Math.abs(2 * G.fade.t / G.fade.dur - 1)})`; ctx.fillRect(0, 0, sw, sh); }
  ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
  drawHUD(ctx, sw, sh, mini);
  if (!G.fade) { ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0); drawEdgeThreats(); drawCallouts(); } else late.on = false;     // after the HUD: clear of this frame's prompts (src/ui/field.js)
  crosshair(sw, sh);
}

export const _debug = { cam, actors, hallActors, get hallX() { return hallX; }, get renderer() { return renderer; }, get camera() { return camera; }, focus };
