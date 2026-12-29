// Run the real main loop on a deterministic clock. Keep the Three scene,
// assets, projection and matrices. Stub only device and editor interfaces.
// Use in an isolated Node process, from the game directory.
import {registerHooks} from 'node:module';

let ms=1000, frame, draws=0, seed=+(process.env.SCENE_SEED||321);
const noop=()=>{},contexts=[],canvas=()=>{
 const ctx=new Proxy({
    measureText:s=>({width:String(s).length*8}),
    createPattern:()=>({setTransform:noop}),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop}),
    getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
 },{get:(o,k)=>o[k]??noop});
 contexts.push(ctx);
 return {getContext:()=>ctx,addEventListener:noop,style:{}};
};
const listeners={};
// Node's own localStorage (unavailable without --localstorage-file) warns once when first read, a tick later: once the
// scene waits for the people to load (below), that warning landed inside a test's console. The same undefined, quietly.
// (A test that brings its own storage has defined it already, and keeps it.)
if (Object.getOwnPropertyDescriptor(globalThis,'localStorage')?.get) Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:undefined});
Object.assign(globalThis,{window:globalThis,location:{search:''},innerWidth:1280,innerHeight:720,performance:{now:()=>ms},
 document:{createElement:canvas,getElementById:canvas,addEventListener:noop},requestAnimationFrame:f=>frame=f,
 addEventListener:(name,f)=>listeners[name]=f,Image:class{width=512;height=512;set src(v){this.onload()}},
 fake:{shadowMap:{},setSize:noop,setPixelRatio:noop,render(scene,camera){
   scene.updateMatrixWorld();scene.onBeforeRender(this,scene,camera);draws++;
 }}});
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
registerHooks({load(url,ctx,next){
  const loaded = next(url,ctx);
  if (!url.endsWith('/src/render3d.js') && !url.endsWith('/src/main.js')) return loaded;
  const source = loaded.source.toString()
    .replace(/new THREE.WebGLRenderer\(.*\);/,'globalThis.fake;')
    .replace('new GLTFLoader()','globalThis.localLoader')
    .replace(/loadEnvironment\(renderer, '[^']+'\)/,'Promise.resolve(null)')
    .replace('initConsole();','')
    // The people as the city is built, as before they were loaded behind the title: the seeded town and every test's
    // scene then draw the same random numbers in the same order as they always did.
    .replace('  peopleBehind(loader);','  await peopleBehind(loader);');
  return {...loaded,source};
}});
const {loadAsync}=await import('./headless.mjs');
globalThis.localLoader={loadAsync};
await import('../../src/main.js');

export const {G}=globalThis;
export {contexts};             // every 2D context handed out (a test can watch what is drawn on them)
export const {_debug,whenPeople}=await import('../../src/render3d.js');
await whenPeople();            // the people load behind the title (render3d peopleBehind): a scene starts with them in
export const {pressed,keys}=await import('../../src/input.js');
// Every step runs a frame, still screens too: the loop's idle rates (src/loop.js) are for the battery, not for tests.
const {frameNow}=await import('../../src/quality.js');
export function step(dt=1000/60) {
  const prev=draws;
  ms+=dt;
  frameNow(); frame(ms);
  return draws-prev;
}
export function blur() { listeners.blur(); }
