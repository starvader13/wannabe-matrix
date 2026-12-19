// CPU contact sheets of the actual skinned mesh. No browser, lights or GPU required.
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { THREE } from './headless.mjs';

const base = '_ref/sprint/';
function texture(key) {
  const file = readFileSync(base+'work/'+key+'.rgba');
  return { w:file.readUInt32LE(0), h:file.readUInt32LE(4), rgba:file.subarray(8) };
}
const dye = texture('Dye'), strands = texture('Strands');
const word = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
function chunk(key,data) {
  const bytes = Buffer.concat([Buffer.from(key),data]);
  return Buffer.concat([word(data.length), bytes, word(crc32(bytes))]);
}
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ. -';
const font = '75557 26227 71747 71717 55711 74717 74757 71111 75757 75717 25755 65656 74447 65556 74647 74644 74557 55755 72227 11152 55655 44447 57755 57775 75557 75744 75573 75655 74717 72222 55557 55552 55775 55255 55222 71247 00002 00000 00700'.split(' ');
const vec = () => new THREE.Vector3();
const aa = 2;
const vertices = new Float32Array(50000*6);
function paint(mesh, matrix, root, offset, rear, palette, {width,height,buf,depth}) {
  const geo = mesh.geometry, uv = geo.attributes.uv, indices = geo.index.array;
  const {w,h,rgba} = mesh.material.name === 'Strands' ? strands : dye;
  const p = vec(), n = vec(), light = new THREE.Vector3(-.5,.82,.35).normalize();
  const f = vertices;
  for(let i=0;i<uv.count;i++){
    mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).sub(root);
    p.applyMatrix4(matrix);
    const a = i*6;
    f[a] = width*.5 + (p.x-offset.x)*width*.5;
    f[a+1] = height*.5 - (p.y-offset.y)*height*.5;
    f[a+2] = p.z;
    f[a+3] = uv.getX(i)*w; f[a+4] = uv.getY(i)*h;
  }
  for (let j=0;j<indices.length;j+=3) {
    const a=indices[j]*6,b=indices[j+1]*6,c=indices[j+2]*6;
    const x=f[a],y=f[a+1], dx=f[b]-x,dy=f[b+1]-y, ex=f[c]-x,ey=f[c+1]-y;
    const det=dx*ey-ex*dy;
    if (Math.abs(det)<.001 || det>0 && rgba===dye.rgba) continue;
    const rgb=palette?.[geo.attributes._zone?.getX(a/6)] ?? palette?.default;
    const x0=Math.max(0,Math.floor(Math.min(x,f[b],f[c]))), x1=Math.min(width-1,Math.max(x,f[b],f[c]));
    const y0=Math.max(0,Math.floor(Math.min(y,f[b+1],f[c+1]))), y1=Math.min(height-1,Math.max(y,f[b+1],f[c+1]));
    const dz=(f[b+2]-f[a+2])*(rear ? 32000 : 3600), ez=(f[c+2]-f[a+2])*(rear ? 32000 : 3600);
    n.set(dy*ez-dz*ey,ex*dz-dx*ez,det).normalize().multiplyScalar(det<0 ? -1 : 1);
    const k=.87+.36*Math.max(0,n.dot(light))+.13*(1-Math.abs(n.z));
    for(let v=y0;v<=y1;v++) for(let u=x0;u<=x1;u++){
      const s=((u-x)*ey-(v-y)*ex)/det,t=((v-y)*dx-(u-x)*dy)/det,r=1-s-t;
      if(s<0||t<0||r<0) continue;
      const l=v*width+u,z=f[a+2]*r+f[b+2]*s+f[c+2]*t;
      if(z>=depth[l]) continue;
      const iu=Math.floor(f[a+3]*r+f[b+3]*s+f[c+3]*t), iv=Math.floor(f[a+4]*r+f[b+4]*s+f[c+4]*t);
      const tex=4*(((iv%h+h)%h)*w+(iu%w+w)%w);
      if(!rgb && rgba[tex+3]<90) continue;
      depth[l]=z;
      for(let m=0;m<3;m++)buf[l*3+m]=(rgb ? rgb[m] : rgba[tex+m])*k+6;
    }
  }
}
function render(body, rear, options, cell) {
  const {W,H,width,height,buf,depth} = cell;
  // Crop a small part of the 58 degree game view around the body.
  const custom = rear?.isCamera;
  const camera = custom ? rear : rear ? new THREE.PerspectiveCamera(rear && body.boom<5 ? 14.4 : 13.6,W/H,.1,900) : new THREE.OrthographicCamera(-.575,.575,.641,-.641,.1,12);
  if (!custom && rear) {
    const boom = body.boom ?? 5.4;
    camera.position.set(-.42,1.45+Math.sin(.26)*boom,-Math.cos(.26)*boom);
    camera.lookAt(-.42,1.6,0);
  } else if (!custom) {
    camera.position.set(-5,.54,0); camera.lookAt(0,.54,0);
  }
  camera.updateMatrixWorld();
  const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const offset = options?.offset ?? new THREE.Vector3(0,rear ? .51 : .54,0).applyMatrix4(matrix);
  const ground = vec().applyMatrix4(matrix);
  const line = Math.round(height*(1-ground.y+offset.y)*.5);
  rear = camera.isPerspectiveCamera;
  depth.fill(2);
  if (options?.backdrop) options.backdrop(buf,width,height,camera,offset,body);
  else for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++){
    const shade=rear ? 0 : y===line ? 78 : y>line ? 19 : 0;
    const shadow=rear ? 43*Math.max(0,1-((x-width/2)/(.29*width))**2-((y-line)/32)**2)**2 : 0;
    buf[i++]=234-shade-shadow;buf[i++]=236-shade-shadow;buf[i++]=231-shade-shadow;
  }
  body.g.updateMatrixWorld(true);
  for(const mesh of body.meshes)if(mesh.visible)paint(mesh,matrix,body.g.position,offset,rear,options?.palette,cell);
}

export class Sheet {
  constructor(rows, {W=208,H=232,columns=8}={}) {
    const width=W*aa, height=H*aa;
    this.cell={W,H,width,height,buf:new Uint8ClampedArray(width*height*3),depth:new Float32Array(width*height)};
    this.width=W*columns;
    this.height=(H+24)*rows;
    this.stride=this.width*3+1;
    this.data=Buffer.alloc(this.stride*this.height,32);
    for(let y=0;y<this.height;y++)this.data[y*this.stride]=0;
  }
  draw(b,row,col,rear,label,options) {
    const {W,H,width,buf} = this.cell;
    render(b,rear,options,this.cell);
    const x0=col*W,y0=row*(H+24);
    for(let y=0;y<H;y++)for(let x=1;x<W;x++){
      const j=(y+y0+24)*this.stride+1+3*(x+x0),i=3*(y*aa*width+x*aa);
      for(let c=0;c<3;c++)this.data[j+c]=(buf[i+c]+buf[i+3+c]+buf[i+width*3+c]+buf[i+width*3+3+c])/4;
    }
    for(let k=0;k<label.length;k++){
      const glyph=font[alphabet.indexOf(label[k].toUpperCase())];
      if(!glyph)continue;
      for(let y=0;y<10;y++)for(let x=0;x<6;x++)if(+glyph[y>>1]&(4>>(x>>1))){
        const j=(y0+7+y)*this.stride+1+3*(x0+11+k*9+x);
        this.data.set(label.startsWith('FBX')?[255,192,115]:[155,229,216],j);
      }
    }
  }
  save(name, directory = base) {
    writeFileSync(directory+name+'.png',Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
      chunk('IHDR',Buffer.concat([word(this.width),word(this.height),Buffer.from([8,2,0,0,0])])),
      chunk('IDAT',deflateSync(this.data)),chunk('IEND',Buffer.alloc(0))]));
  }
}
