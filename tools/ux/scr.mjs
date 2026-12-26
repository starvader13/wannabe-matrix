const mem=new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)}});
const S=new URL('../../src/',import.meta.url).href;
const {G,feed}=await import(S+'state.js');const world=await import(S+'world.js');
const {useDevice,device}=await import(S+'input.js');const {makePlayer}=await import(S+'player.js');
const ag=await import(S+'agents.js');const {initStory}=await import(S+'story.js');const {initHall}=await import(S+'hall.js');
const {initConsole}=await import(S+'console.js');const W=await import(S+'weft_host.js');
const {drawHUD}=await import(S+'ui.js');const T=await import(S+'touch.js');const {setSetting,forgetSettings}=await import(S+'settings.js');
world.gen();G.view.w=1000;G.view.h=600;const home=world.places.home[0];
G.player=makePlayer(home.door.x,home.door.y+6,home);G.ents.push(G.player);G.byId.set('player',G.player);
ag.spawnResidents(30);ag.spawnOda();initHall();initStory();initConsole();
G.started=true;G.stage=4;G.op.unlocked=true;W.startLoom();W.updateOperator(0.01);const p=G.player;
function rec(){const st=[{a:1,x:0,y:0}],said=[];const top=()=>st[st.length-1];let size=10;
 const o={said,globalAlpha:1,fillStyle:'#000',strokeStyle:'#000',_f:'10px sans',get font(){return this._f},set font(v){this._f=v;const m=/(\d+(\.\d+)?)px/.exec(v);if(m)size=+m[1];},textAlign:'left',textBaseline:'middle',lineWidth:1,letterSpacing:'0px',
 save(){st.push({...top(),alpha:o.globalAlpha});},restore(){const t=st.pop();if(!st.length)st.push({a:1,x:0,y:0});if(t?.alpha!=null)o.globalAlpha=t.alpha;},
 scale(k){top().a*=k;},translate(x,y){const t=top();t.x+=x*t.a;t.y+=y*t.a;},getTransform(){const t=top();return{a:t.a,d:t.a,e:t.x,f:t.y}},
 rotate(){},setTransform(a){const t=top();t.a=typeof a==='number'?a:1;t.x=0;t.y=0;},resetTransform(){},setLineDash(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},arc(){},ellipse(){},rect(){},roundRect(){},
 stroke(){},clip(){},quadraticCurveTo(){},arcTo(){},bezierCurveTo(){},strokeRect(){},drawImage(){},strokeText(){},clearRect(){},fill(){},fillRect(){},
 fillText(s,x,y,max){const t=top();if(o.globalAlpha>0.05){const w=Math.min(String(s).length*size*.55,max||1e9);const X=t.x+x*t.a,Y=t.y+y*t.a,W=w*t.a;const x0=o.textAlign==='center'?X-W/2:o.textAlign==='right'?X-W:X;said.push({s:String(s),box:[x0,Y-size*t.a/2,x0+W,Y+size*t.a/2],px:size*t.a,a:o.globalAlpha,color:o.fillStyle});}},
 measureText(s){return{width:String(s).length*size*.55}},createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),createPattern:()=>null};return o;}

const {zones}=await import(S+'ui/zones.js');const {openPause,openSettings}=await import(S+'ui/menu.js');
function shot(w,h,dev,setup,label){mem.clear();forgetSettings();useDevice(dev);G.view.w=w;G.view.h=h;T.pad.w=w;T.pad.h=h;
 Object.assign(G,{realm:'sim',control:'wren',watch:null,dialog:null,help:false,menu:null,over:null,code:false});setup();let r;
 for(let i=0;i<5;i++){G.t+=1/30;r=rec();G.dpr=1;drawHUD(r,w,h,null);}
 const s=r.said.filter(t=>t.s.trim());const min=Math.min(...s.map(t=>t.px));
 const z=(zones.list||zones).map?.(z=>z)||[];
 console.log(`\n== ${label} ${w}x${h} ${dev}: ${s.length} texts, min ${min.toFixed(1)}px`);
 const small=s.filter(t=>t.px<12);console.log('  <12px:',small.slice(0,12).map(t=>t.px.toFixed(1)+' "'+t.s.slice(0,40)+'"').join(' | '));
 try{const U=Math.min(w/(G.dialog?(dev==="touch"&&G.dialog.options.length<=4?690:780):640),h/(G.dialog?(dev==="touch"&&G.dialog.options.length<=4?390:456):380),Math.max(1,Math.min(w/1280,h/720)));const zs=zones().map(z=>({...z,w:z.w*1,h:z.h*1}));console.log('  zones:',zs.length,'min h',Math.min(...zs.map(z=>z.h??(z.y1-z.y0))).toFixed(1),'min w',Math.min(...zs.map(z=>z.w??(z.x1-z.x0))).toFixed(1));const tiny=zs.filter(z=>(z.h??0)<44||(z.w??0)<44);console.log('  <44 zones:',tiny.slice(0,10).map(z=>(z.key||'?')+' '+(z.w|0)+'x'+(z.h|0)).join(', '));}catch(e){console.log('zones?',e.message)}
}
const dlg=()=>{G.dialog={speaker:'Amara',sub:'a sleeper',pages:['I have walked this street every day for as long as I can remember, and today it feels wrong.'],idx:0,options:[{text:'Ask what feels wrong',fn(){}},{text:'Tell her about the seams',fn(){}},{text:'Leave',fn(){}}],onEnd:null};};
for(const [w,h,d] of [[568,320,'touch'],[667,375,'touch'],[1280,720,'keys']]){
 shot(w,h,d,dlg,'dialog');
 shot(w,h,d,()=>{openPause();G.menu&&(G.help=true)},'pause');
 shot(w,h,d,()=>{openSettings('pause');},'settings');
 shot(w,h,d,()=>{G.help=true;G.menu=null;G.notesPage=0;},'notes');
}
