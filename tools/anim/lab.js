import * as T from 'three';
import { GLTFLoader } from '../../vendor/three/loaders/GLTFLoader.js';
import { MODELS, hasModel, loadPeople } from '../../src/people3d.js';
import { Study, groups, speeds } from './studies.js';
import { LIMITS, DEFAULTS, problems, real } from '../../src/anim/tune.js';

const $ = id => document.getElementById(id);
const url = new URLSearchParams(location.search);
const number = (key, fallback) => url.has(key) && Number.isFinite(+url.get(key)) ? +url.get(key) : fallback;
const toggle = key => url.has(key) && !['false','0'].includes(url.get(key));
const states = Object.values(groups).flat();
const buttons = {};
const scene = new T.Scene(), camera = new T.PerspectiveCamera(34,1,.025,140);
const view = $('view'), stage = $('stage');
const renderer = new T.WebGLRenderer({ canvas:view, antialias:true });
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
scene.background = new T.Color(0x202d37);
scene.fog = new T.FogExp2(0x202d37,.064);
const sun = new T.DirectionalLight(0xfff1dd,2.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{ left:-4.5,right:4.5,bottom:-4.5,top:4.5,near:.1,far:16 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = .002;
const rim = new T.DirectionalLight(0xcee6ff,2.35);
rim.position.set(2,2,-3);
scene.add(new T.HemisphereLight(0xe4f3ff,0xc3b2a7,1.62),sun,sun.target,rim);
const pad = new T.Mesh(new T.PlaneGeometry(100,100),new T.MeshStandardMaterial({ color:0x303c46, roughness:1 }));
pad.rotation.x = -Math.PI/2; pad.position.y = -.004; pad.receiveShadow = true;
const grid = new T.GridHelper(60,240,0x6e8c99,0x435260);
const block = new T.Mesh(new T.BoxGeometry(20,.12,30),pad.material);
block.position.set(0,.06,15); block.receiveShadow = true;
const top = new T.GridHelper(30,120,0x6e8c99,0x435260);
top.position.set(0,.122,15);
scene.add(pad,grid,block,top);
const pin = new T.RingGeometry(.045,.054,32);
const ink = [0xffb26d,0x78efcc].map(color => new T.MeshBasicMaterial({color,side:T.DoubleSide,depthTest:false}));
const dot = new T.Mesh(new T.SphereGeometry(.018),ink[0]);
dot.renderOrder = 4;
scene.add(dot);
let study, base = null, tuning = false, show = [], modelList, yaw = .43, elevation = .15, distance = 2.65;
let chasing = toggle('chase');
let paused = toggle('pause') || toggle('paused'), last = 0;
let sum = 0, count = 0, stepIndex = 0;
const previous = [new T.Vector3(),new T.Vector3()], valid = [false,false], speed = [0,0];
const point = new T.Vector3();

// Default unobstructed street composition. The saved and draft sides
// each use the lens, lead and bank advanced by their own study clock.
function chase(s) {
  const f = s.camera, a = s.yaw, root = s.people[0].g.position;
  const side = .42+f.side, pitch = .26-f.lower, boom = Math.min(5.4,Math.max(3.24,5.4*f.lens+f.extra));
  const px = root.x-Math.sin(a)*side+f.leadX, pz = root.z+Math.cos(a)*side+f.leadZ;
  const py = 1.45-f.drop+s.heightFollow-s.dip;
  camera.fov = f.fov;
  camera.updateProjectionMatrix();
  camera.position.set(px-Math.cos(a)*Math.cos(pitch)*boom,py+Math.sin(pitch)*boom,pz-Math.sin(a)*Math.cos(pitch)*boom);
  camera.lookAt(px,py+.15,pz);
  camera.rotateZ(f.roll);
}

function orbit() {
  $('chase').setAttribute('aria-pressed',chasing);
  if (camera.fov !== 34 && !chasing) { camera.fov = 34; camera.updateProjectionMatrix(); }
  const r = Math.cos(elevation)*distance;
  camera.position.set(r*Math.sin(yaw),distance*Math.sin(elevation),r*Math.cos(yaw)).add(study.focus);
  camera.lookAt(study.focus);
  sun.position.copy(study.focus).add(point.set(-3,5,4));
  sun.target.position.copy(study.focus);
}

function fit() {
  yaw = study.pair ? Math.PI*.49 : study.people.length > 1 ? 0 : .43;
  elevation = .14;
  const span = study.pair ? study.gap+1.35 : study.people.length*.76+.32;
  const high = ['dive','wall-run','drop','leap','rooftop'].includes(study.state) ? 2.9 : 1.62;
  distance = Math.max(high,span/camera.aspect)/(.59);
}

function replace(state, options) {
  if (study) {
    for (const o of show) {
      scene.remove(o.body.g,o.helper,...o.rings);
      o.helper.dispose();
    }
    study.dispose(); base?.dispose(); base = null;
  }
  // Tuning: the draft on the right, and the sprint the game has now on the left, run through the same moves.
  study = new Study(state,tuning ? {...options,tune:real(draft)} : options);
  if (tuning) base = new Study(state,{...options,tune:real(saved)});
  block.visible = top.visible = state === 'kerb';
  show = [...study.people,...(base ? base.people : [])].map(body => {
    const helper = new T.SkeletonHelper(body.g);
    helper.material.depthTest = false; helper.renderOrder = 2;
    const rings = body.feet.map(() => {
      const r = new T.Mesh(pin,ink[0]); r.rotation.x = -Math.PI/2; r.renderOrder = 3; return r;
    });
    scene.add(body.g,helper,...rings);
    return {body,helper,rings};
  });
  valid.fill(false); sum = count = stepIndex = 0;
}

function options() {
  if (tuning) { $('model').value = 'wren'; $('count').value = '1'; }
  const model = $('model').value;
  return { model:model === 'keeper' ? 'guard' : model, keeper:model === 'keeper',
    count:+$('count').value, speed:+$('speed').value, gap:+$('gap').value,
    height:+$('height').value, ik:$('ik').checked, models:model === 'cast' ? modelList : undefined };
}
function setState(state, config = {}) {
  if (!states.includes(state)) throw RangeError('Unknown study '+state);
  for (const id of ['model','count','gap','height']) if (id in config) $(id).value = config[id];
  if ('ik' in config) $('ik').checked = config.ik;
  $('speed').value = config.speed ?? speeds[state] ?? 1.25;
  replace(state,options());
  for (const key in buttons) {
    buttons[key].classList.toggle('on',key === state);
    buttons[key].setAttribute('aria-pressed',key === state);
  }
  $('count').disabled = tuning || study.pair;
  $('gap').disabled = $('height').disabled = !study.pair;
  $('speed').disabled = !(state in speeds);
  $('pace').textContent = study.speed.toFixed(2);
  $('distance').textContent = study.gap.toFixed(2);
  $('size').textContent = study.height.toFixed(2)+'×';
  $('track').max = study.duration;
  $('marks').replaceChildren();
  for (const f of study.blows) {
    const mark = document.createElement('i');
    mark.style.left = (100*f.contact/study.duration)+'%'; $('marks').append(mark);
  }
  $('contact').disabled = !study.blows.length;
  $('title').textContent = state.replaceAll('-',' ');
  if (!config.keepCamera) fit();
  setTime(config.time ?? 0);
  return study;
}
function setTime(seconds) {
  if (!Number.isFinite(seconds)) throw TypeError('Expected seconds');
  if (seconds < study.time) replace(study.state,options());
  const before = study.time;
  study.advance(Math.max(0,seconds-study.time));
  base?.advance(Math.max(0,seconds-base.time));
  paint(study.time-before);
  return study.time;
}
function pause(value = true) { paused = value; $('play').textContent = value ? 'Play' : 'Pause'; }
function step(seconds = 1/60) { pause(); return setTime(study.time+seconds); }
function contact() {
  if (!study.blows.length) return;
  pause();
  setTime(study.blows[stepIndex].contact);
  stepIndex = (stepIndex+1)%study.blows.length;
}
function paint(dt = 0) {
  orbit();
  const f = study.current, t = study.time;
  dot.visible = !!f && f.kind !== 'slam' && $('feet').checked && Math.abs(t-f.contact)<.047;
  if (dot.visible) dot.position.copy(study.point);
  for (const o of show) {
    o.helper.visible = $('bones').checked;
    for (let i=0;i<2;i++) {
      const r = o.rings[i], foot = o.body.feet[i];
      foot.toe.getWorldPosition(r.position);
      r.visible = $('feet').checked;
      r.material = ink[+foot.locked];
      if (o !== show[0]) continue;
      const planted = study.ik ? foot.locked : r.position.y < foot.sole+.012;
      if (dt > 0) {
        if (planted && valid[i] && dt <= .05) {
          speed[i] = Math.hypot(r.position.x-previous[i].x,r.position.z-previous[i].z)/dt;
          sum += speed[i]; count++;
        } else speed[i] = 0;
      }
      valid[i] = planted;
      previous[i].copy(r.position);
      $(i ? 'right' : 'left').textContent = planted ? speed[i].toFixed(3) : 'swing';
      $(i ? 'rc' : 'lc').classList.toggle('lock',planted);
    }
  }
  $('mean').textContent = count ? 'avg '+(sum/count).toFixed(3) : '';
  $('track').value = t;
  $('time').textContent = t.toFixed(3)+' / '+study.duration.toFixed(2);
  $('phase').textContent = f ? f.kind+' · '+(t < f.contact ? 'windup' : t <= f.contact+f.hold+.001 ? 'contact' : 'recovery') :
    study.people.map(b => b.name).join(' · ');
  if (tuning) { split(); return; }
  if (chasing) chase(study);
  renderer.render(scene,camera);
}
function resize(redraw = true) {
  renderer.setSize(stage.clientWidth,stage.clientHeight,false);
  camera.aspect = stage.clientWidth/Math.max(1,stage.clientHeight)/(tuning ? 2 : 1);
  camera.updateProjectionMatrix();
  if (redraw && study) { fit(); paint(); }
}
function share() {
  const params = new URLSearchParams({state:study.state,time:study.time.toFixed(6),pause:1,
    yaw,yawY:elevation,zoom:distance,chase:+chasing});
  for (const id of ['speed','count','model','rate','height','gap']) params.set(id,$(id).value);
  for (const id of ['bones','ik','feet']) params.set(id,+$(id).checked);
  $('link').href = '?'+params;
}
function frame(now) {
  const dt = Math.min(.05,(now-last)/1000); last = now;
  if (!paused && dt > 0) {
    if (study.time >= study.duration-.00001) replace(study.state,options());
    setTime(study.time+dt*+$('rate').value);
  }
  requestAnimationFrame(frame);
}
async function start() {
  const loader = new GLTFLoader();
  if (!await loadPeople({ loadAsync:path => loader.loadAsync('../'+path) })) throw Error('Missing Wren or animation file');
  modelList = MODELS.filter(hasModel);
  for (const name of [...modelList,...(hasModel('guard') ? ['keeper'] : []),'cast']) {
    $('model').add(new Option(name === 'cast' ? 'Mixed cast' : name[0].toUpperCase()+name.slice(1),name));
  }
  for (const [name,items] of Object.entries(groups)) {
    const heading = document.createElement('h2'), div = document.createElement('div');
    heading.textContent = name; div.className = 'actions';
    $('states').append(heading,div);
    for (const id of items) {
      const button = buttons[id] = document.createElement('button');
      button.textContent = id.replaceAll('-',' '); button.onclick = () => setState(id);
      div.append(button);
    }
  }
  for (const id of ['count','model','height','gap','speed','ik']) $(id).oninput = () =>
    setState(study.state,{speed:+$('speed').value, keepCamera:!['model','count'].includes(id), time:study.time});
  for (const id of ['bones','feet']) $(id).oninput = () => paint();
  $('play').onclick = () => pause(!paused);
  $('prev').onclick = () => step(-1/60); $('next').onclick = () => step();
  $('contact').onclick = contact;
  $('track').oninput = () => { pause(); setTime(+$('track').value); };
  $('front').onclick = () => { chasing = false; yaw = 0; paint(); };
  $('side').onclick = () => { chasing = false; yaw = Math.PI/2; paint(); };
  $('back').onclick = () => { chasing = false; yaw = Math.PI; paint(); };
  $('reset').onclick = () => { chasing = false; fit(); paint(); };
  $('link').onpointerenter = share; $('link').onclick = share;
  $('chase').onclick = () => { chasing = !chasing; paint(); };
  view.onpointerdown = e => view.setPointerCapture(e.pointerId);
  view.onpointermove = e => {
    if (!view.hasPointerCapture(e.pointerId)) return;
    chasing = false;
    yaw -= e.movementX*.009;
    elevation = T.MathUtils.clamp(elevation+e.movementY*.007,-.16,1.51);
    paint();
  };
  view.addEventListener('wheel', e => {
    e.preventDefault(); chasing = false; distance = T.MathUtils.clamp(distance*Math.exp(e.deltaY*.001),.48,22); paint();
  }, {passive:false});
  addEventListener('keydown',e => {
    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ' && tuning) { e.preventDefault(); undo(); return; }
    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyS' && tuning) { e.preventDefault(); save(); return; }
    if (e.target.matches('select,input')) return;
    if (e.code === 'Space') { e.preventDefault(); pause(!paused); }
    if (e.code === 'Comma') step(-1/60);
    if (e.code === 'Period') step();
    if (e.code === 'KeyC') contact();
    if (e.code === 'KeyR') setTime(0);
  });
  const rate = T.MathUtils.clamp(number('rate',number('ts',1)),.01,2);
  for (const n of new Set([.05,.1,.22,.5,1,1.5,rate])) $('rate').add(new Option(n+'×',n));
  $('rate').value = rate;
  if (url.has('feet')) $('feet').checked = toggle('feet');
  if (url.has('ik')) $('ik').checked = toggle('ik');
  $('bones').checked = toggle('bones') || toggle('skeleton');
  const state = states.includes(url.get('state')) ? url.get('state') : 'idle';
  for (const id of ['model','count']) if ([...$(id).options].some(o => o.value === url.get(id))) $(id).value = url.get(id);
  resize();
  setState(state,{gap:number('gap',1.06), height:number('height',1.06), speed:number('speed',speeds[state] ?? 1.25),time:number('time',0)});
  yaw = number('yaw',yaw); elevation = number('yawY',elevation); distance = number('zoom',distance);
  pause(paused); paint(); share();
  if (toggle('contact')) contact();
  $('status').hidden = true;
  await setupTuner();
  if (toggle('tune')) setTuning(true);
  window.lab = { setState,setTime,step,pause,contact,states,camera,scene,
    get state() { return study.state; }, get time() { return study.time; }, get bodies() { return study.people; },
    get study() { return study; }, get slip() { return count ? sum/count : 0; } };
  new ResizeObserver(() => {
    if (view.width !== Math.floor(stage.clientWidth*renderer.getPixelRatio()) || view.height !== Math.floor(stage.clientHeight*renderer.getPixelRatio())) resize();
  }).observe(stage);
  requestAnimationFrame(frame);
}
/* ---------- Tune sprint: shape Wren's run and save it to the game ---------- */

const CONTROLS = {
  lean: ['Forward lean', v => (v > 0 ? '+' : '')+v+'°', 'Stand taller, or drive forward from the hips'],
  knees: ['Knee lift', v => (v > 0 ? '+' : '')+v+'°', 'Skim the pavement, or lift the knees high'],
  arms: ['Arm swing', v => v+'%', 'Keep the hands close, or pump harder'],
  stride: ['Stride length', v => (v/100).toFixed(2)+' tiles', 'Quick steps, or longer bounds'],
  spring: ['Spring', v => v+'%', 'Run low, or rise between steps'],
  speed: ['Sense of speed', v => v+'%', 'How much the camera opens up and drops while she sprints'],
  push: ['First push', v => v+'%', 'The kick of the camera when Shift goes down'],
  bank: ['Lean into turns', v => (v/10).toFixed(1)+'°', 'How far the camera tips into a corner'],
};
const PRESETS = {
  'Wren': {},
  'Street chase': { lean:3, knees:5, arms:110, stride:228, spring:90 },
  'Long stride': { lean:-4, knees:-5, arms:90, stride:246, spring:105 },
};
let saved = { ...DEFAULTS }, draft = { ...DEFAULTS }, committed = { ...DEFAULTS }, etag = null, token = null, queued = false;
const history = [];
const same = (a, b) => Object.keys(LIMITS).every(k => a[k] === b[k]);
const TUNE_URL = '../src/anim/sprint.json';

function say(text, bad = false) { $('said').textContent = text; $('said').classList.toggle('bad',bad); }

async function setupTuner() {
  for (const [k,[label,,hint]] of Object.entries(CONTROLS)) {
    const [lo,hi,step] = LIMITS[k], f = document.createElement('fieldset');
    f.id = 'f-'+k; f.title = hint+'. Double-click the name to put it back to what the game has.';
    f.innerHTML = `<label for="t-${k}">${label}</label><output id="o-${k}"></output><input type="range" id="t-${k}" min="${lo}" max="${hi}" step="${step}">`;
    $(['speed','push','bank'].includes(k) ? 'cam' : 'body').append(f);
    const input = $('t-'+k);
    input.oninput = () => { draft[k] = +input.value; changed(); };
    input.onchange = commit;
    f.querySelector('label').ondblclick = () => { draft[k] = saved[k]; commit(); changed(); };
  }
  $('preset').add(new Option('Custom','')); for (const name in PRESETS) $('preset').add(new Option(name,name));
  $('preset').onchange = () => { const p = PRESETS[$('preset').value]; if (!p) return; draft = { ...draft, ...DEFAULTS, ...p, speed:draft.speed, push:draft.push, bank:draft.bank }; commit(); changed(); };
  $('undo').onclick = undo;
  $('revert').onclick = () => { draft = { ...saved }; commit(); changed(); };
  $('factory').onclick = () => { draft = { ...DEFAULTS }; commit(); changed(); };
  $('save').onclick = save;
  $('tuneMode').onclick = () => setTuning(!tuning);
  await load();
  try {
    const kept = JSON.parse(localStorage.getItem('sprintDraft') || 'null');
    if (kept && !problems(kept).length && !same(kept,saved)) { draft = { ...kept }; committed = { ...draft }; say('Your unsaved changes are back. Reset drops them.'); }
  } catch {}
  show2();
}

async function load() {
  try {
    const r = await fetch(TUNE_URL,{ cache:'no-store' });
    const o = await r.json();
    if (problems(o).length) throw Error(problems(o).join('; '));
    saved = { ...o }; draft = { ...o }; committed = { ...o };
    etag = r.headers.get('ETag'); token = r.headers.get('X-Sprint-Token');
    if (!token) say('Preview only: start the game with python3 serve.py to save.',true);
  } catch (e) { say('Could not read the saved sprint ('+e.message+'). Showing the original.',true); }
}

function setTuning(on) {
  tuning = on;
  $('tuneMode').classList.toggle('on',on); $('tuneMode').setAttribute('aria-pressed',on);
  $('tune').hidden = !on; $('sides').hidden = !on;
  $('model').disabled = on; $('count').disabled = on || study.pair;
  if (on && !['sprint','start-stop','shift','corner','rooftop','turn','reverse','bend','run'].includes(study.state)) study.state = 'sprint';
  // setState creates the comparison pair before the first split paint.
  resize(false);
  setState(study.state,{ speed:on ? speeds[study.state] ?? +$('speed').value : +$('speed').value, time:0 });
  show2();
}

// After a change: show the numbers now, rebuild the draft once per frame.
function changed() {
  show2();
  try { localStorage.setItem('sprintDraft',JSON.stringify(draft)); } catch {}
  if (queued || !tuning) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; setState(study.state,{ speed:+$('speed').value, keepCamera:true, time:study.time }); });
}
function commit() {
  if (same(draft,committed)) return;
  history.push(committed); if (history.length > 50) history.shift();
  committed = { ...draft };
}
function undo() {
  if (!history.length) return;
  draft = { ...history.pop() }; committed = { ...draft }; changed();
}

function show2() {
  for (const k in CONTROLS) {
    $('t-'+k).value = draft[k];
    $('o-'+k).textContent = CONTROLS[k][1](draft[k]);
    $('f-'+k).classList.toggle('changed',draft[k] !== saved[k]);
  }
  const match = Object.entries(PRESETS).find(([,p]) => ['lean','knees','arms','stride','spring'].every(k => draft[k] === ({ ...DEFAULTS, ...p })[k]));
  $('preset').value = match ? match[0] : '';
  $('steps').textContent = `${(4.375/(draft.stride/100)*2).toFixed(2)} steps a second at full sprint. Running speed stays the same: longer strides take fewer steps.`;
  $('undo').disabled = !history.length;
  $('save').disabled = !token || same(draft,saved);
  $('save').textContent = same(draft,saved) ? 'Saved in the game' : 'Save to game';
}

async function save() {
  if (!token || same(draft,saved)) return;
  const bad = problems(draft);
  if (bad.length) return say(bad.join('; '),true);
  $('save').disabled = true; say('Saving…');
  try {
    const r = await fetch(TUNE_URL,{ method:'PUT', headers:{ 'Content-Type':'application/json', 'X-Sprint-Token':token, 'If-Match':etag || '' }, body:JSON.stringify(draft) });
    const o = await r.json().catch(() => ({}));
    if (!r.ok) {
      say(r.status === 412 ? 'The game settings changed in another window. Reload the lab to see them; your draft is kept.' : (o.error || 'Not saved.')+(o.problems ? ' '+o.problems.join('; ') : ''),true);
      return show2();
    }
    saved = { ...o }; etag = r.headers.get('ETag');
    try { localStorage.removeItem('sprintDraft'); } catch {}
    say('Saved to the game. Reload the game to run with it.');
    setState(study.state,{ speed:+$('speed').value, keepCamera:true, time:study.time });
  } catch { say('The game server did not answer. Your draft is kept; try again.',true); }
  show2();
}

// Two views, side by side, from the same camera: the game's sprint on the left, the draft on the right.
function split() {
  const w = stage.clientWidth, h = stage.clientHeight, half = Math.floor(w/2);
  renderer.setScissorTest(true);
  for (const [s,x,width] of [[base,0,half],[study,half,w-half]]) {
    for (const o of show) o.body.g.visible = o.helper.visible = s.people.includes(o.body);
    for (const o of show) { o.helper.visible &&= $('bones').checked; for (const r of o.rings) r.visible = o.body.g.visible && $('feet').checked; }
    renderer.setViewport(x,0,width,h); renderer.setScissor(x,0,width,h);
    if (chasing) chase(s);
    renderer.render(scene,camera);
  }
  renderer.setScissorTest(false); renderer.setViewport(0,0,w,h);
}

start().catch(error => { $('status').textContent = error.message; console.error(error); });
