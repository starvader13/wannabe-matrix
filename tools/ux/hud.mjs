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
function scene(kind){
 Object.assign(G,{act:1,rank:4,realm:'sim',control:'wren',watch:null,dialog:null,help:false,menu:null,over:null,code:false,registrar:null,stand:null,fade:null,is3d:true,marks:[]});
 G.objective='Convince someone, wake them, defend them, and walk them to the clock tower  (2 of 6 freed)';
 G.toScreen=(x,y,h=0)=>({x:(x-p.x)*1.2+G.view.w/2,y:(y-p.y)*0.6+G.view.h/2-h*40,behind:false});
 G.hint={text:'E  Wake Amara · ●●○ doubts',x:p.x+30,y:p.y-10,ref:null};
 if(kind==='busy'){feed('Amara is listening.','good');feed('A Watcher is coming.','bad');p.hp=p.maxHp*.4;}
}
function run(w,h,dev,kind){mem.clear();forgetSettings();useDevice(dev);G.view.w=w;G.view.h=h;T.pad.w=w;T.pad.h=h;scene(kind);let r;
 for(let i=0;i<30;i++){G.t+=1/30;if(dev==='touch')T.layout('play',true);r=rec();G.dpr=1;drawHUD(r,w,h,null);}
 const s=r.said.filter(t=>t.s.trim());const min=Math.min(...s.map(t=>t.px));
 const ov=[];for(let i=0;i<s.length;i++)for(let j=i+1;j<s.length;j++){const a=s[i].box,b=s[j].box;if(a[0]<b[2]-2&&a[2]>b[0]+2&&a[1]<b[3]-2&&a[3]>b[1]+2)ov.push(`"${s[i].s.slice(0,28)}" x "${s[j].s.slice(0,28)}"`);}
 console.log(`\n${w}x${h} ${dev} ${kind}: ${s.length} texts, min ${min.toFixed(1)}px`);
 for(const t of s)console.log(`  ${t.px.toFixed(1)}px a${t.a.toFixed(2)} [${t.box.map(v=>v|0)}] ${t.s.slice(0,70)}`);
 if(ov.length)console.log('  OVERLAPS:',ov.join('; '));}
for(const [w,h,dev] of [[568,320,'touch'],[667,375,'touch'],[1280,720,'keys'],[2560,1440,'keys']]) run(w,h,dev,'busy');
const N=await import(S+'ui/notices.js');
for (const [w,h] of [[568,320],[667,375],[844,390]]){run(w,h,'touch','busy');const unit=Math.min(w/640,h/380,1);const use=T.pad.buttons.find(b=>b.id==='use');const s=T.pad.size;const tw=Math.min(230*s,'Wake Amara'.length*14*.55*s),cw=tw+22*s,ch=30*s,cx=use.x-use.r-8*s-cw;
console.log('CAPTION px',[cx,use.y-ch/2,cx+cw,use.y+ch/2].map(v=>v|0),'SLOTS px',N.slots.map(q=>q.who+':'+(q.y0*unit|0)+'-'+(q.y1*unit|0)).join(' '), 'maxbtn',T.pad.buttons.filter(b=>b.id==='max'||b.id==='stop').map(b=>b.id+'@'+(b.x|0)+','+(b.y|0)).join(' '),'centre',w/2,h/2);}
