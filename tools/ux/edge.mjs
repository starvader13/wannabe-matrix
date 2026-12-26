const B=new URL('../../src/',import.meta.url).href;
const mem=new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)}});
globalThis.matchMedia=q=>({matches:false,addEventListener(){}});
function rec(){const o={globalAlpha:1,save(){},restore(){},scale(){},translate(){},rotate(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fill(){},arc(){},fillRect(){},fillText(){},strokeText(){},drawImage(){},setLineDash(){},measureText:s=>({width:String(s).length*7.3})};return o;}
const {G}=await import(B+'state.js');
const world=await import(B+'world.js');
const {makePlayer}=await import(B+'player.js');
world.gen(); const home=world.places.home[0];
G.player=makePlayer(home.door.x,home.door.y,home); G.ents.push(G.player);
Object.assign(G,{started:true,stage:4,rank:4,hint:{text:'E  Rest at home',x:0,y:0}});
G.op.unlocked=true; G.player.hadGun=true;
const T=await import(B+'touch.js'); const F=await import(B+'ui/field.js');
const clash=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
for (const [w,h] of [[568,320],[667,375],[844,390],[932,430],[1024,768]]) {
  const unit=Math.min(w/640,h/380,Math.max(1,Math.min(w/1280,h/720)));
  T.pad.w=w;T.pad.h=h; T.layout('play',true);
  const use=T.pad.buttons.find(b=>b.id==='use');
  // caption geometry, touchpad.js caption()
  const s=T.pad.size, tw=Math.min(Math.min(230*s,Math.max(90,use.x-use.r-30)),'Rest at home'.length*7.3*s), cw=tw+22*s, ch=30*s, cx=use.x-use.r-8*s-cw;
  const cap=[cx/unit,(use.y-ch/2)/unit,(cx+cw)/unit,(use.y+ch/2)/unit];
  const hits=[]; let n=0;
  for(let a=-180;a<180;a+=10){F.taken.length=0; n++;
    const out=F.placeArrow(rec(),Math.cos(a*Math.PI/180),Math.sin(a*Math.PI/180),'THE WAY OUT · 12m',w/unit,h/unit,unit,true);
    if(!out.tag) continue; const tb=F.taken[F.taken.length-1];
    if(clash(tb,cap)) hits.push(a);
  }
  console.log(`${w}x${h} unit=${unit.toFixed(3)} use=(${use.x|0},${use.y|0},r${use.r|0}) caption HUD=[${cap.map(v=>v|0)}] thumbBoxes has caption? ${F.thumbBoxesNow().some(b=>clash(b,cap)&&b[0]<=cap[0])} overlapping angles: ${hits.join(',')||'none'} /${n}`);
}
{ const w=667,h=375,unit=Math.min(w/640,h/380,1); T.pad.w=w;T.pad.h=h;T.layout('play',true);
 for (const a of [-90,0,90,180]){F.taken.length=0;const out=F.placeArrow(rec(),Math.cos(a*Math.PI/180),Math.sin(a*Math.PI/180),'THE WAY OUT · 12m',w/unit,h/unit,unit,true);console.log(a,'arrow',out.x|0,out.y|0,'tag',F.taken.at(-1).map(v=>v|0));}
 console.log('buttons',T.pad.buttons.map(b=>b.id+':'+(b.x|0)+','+(b.y|0)+' r'+(b.r|0)).join(' '));
 console.log('thumb',F.thumbBoxesNow().map(b=>b.map(v=>v|0).join(',')).join(' | '));}
