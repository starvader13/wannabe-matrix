const C={GOAL:'#7dffb0',SEAM:'#ffd27a',RED:'#ff5034',BONE:'#fff5dc',BLUE:'#acdef1'};
const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4};const gam=v=>{v=Math.max(0,Math.min(1,v));return Math.round(255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055))};
const M={deut:[[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]],prot:[[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]],trit:[[1.255528,-0.076749,-0.178779],[-0.078411,0.930809,0.147602],[0.004733,0.691367,0.303900]]};
const hex=h=>[1,3,5].map(i=>lin(parseInt(h.slice(i,i+2),16)));
const toLab=([r,g,b])=>{let X=(.4124*r+.3576*g+.1805*b)/.95047,Y=.2126*r+.7152*g+.0722*b,Z=(.0193*r+.1192*g+.9505*b)/1.08883;const f=t=>t>.008856?Math.cbrt(t):7.787*t+16/116;return[116*f(Y)-16,500*(f(X)-f(Y)),200*(f(Y)-f(Z))]};
const dE=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
for(const k of ['none','deut','prot','trit']){const sim=Object.fromEntries(Object.entries(C).map(([n,h])=>{let c=hex(h);if(k!=='none')c=M[k].map(r=>r[0]*c[0]+r[1]*c[1]+r[2]*c[2]).map(v=>Math.max(0,v));return[n,toLab(c)]}));
 const pr=[['GOAL','SEAM'],['GOAL','BONE'],['SEAM','BONE'],['GOAL','RED'],['RED','SEAM'],['BLUE','GOAL']];console.log(k,pr.map(([a,b])=>`${a}-${b} ΔE ${dE(sim[a],sim[b]).toFixed(0)}`).join('  '));}
