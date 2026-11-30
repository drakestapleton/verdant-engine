// Pure-Omega glTF 2.0 / GLB Binary Parser, Keyframe/CUBICSPLINE/LBS Animator,
import{mat4Mul as mat4MulLocal}from"./scene-renderer.mjs";
const encoder=new TextEncoder();
const decoder=new TextDecoder();
function mat4Identity(){
const m=new Float32Array(16);
m[0]=m[5]=m[10]=m[15]=1;
return m;
}
function mat4FromTRS(t,q,s){
const x=q[0],y=q[1],z=q[2],w=q[3];
const x2=x+x,y2=y+y,z2=z+z;
const xx=x*x2,xy=x*y2,xz=x*z2;
const yy=y*y2,yz=y*z2,zz=z*z2;
const wx=w*x2,wy=w*y2,wz=w*z2;
const sx=s[0],sy=s[1],sz=s[2];
return new Float32Array([
(1-(yy+zz))*sx,(xy+wz)*sx,(xz-wy)*sx,0,
(xy-wz)*sy,(1-(xx+zz))*sy,(yz+wx)*sy,0,
(xz+wy)*sz,(yz-wx)*sz,(1-(xx+yy))*sz,0,
t[0],t[1],t[2],1,
]);
}
function quatSlerp(a,b,t){
let ax=a[0],ay=a[1],az=a[2],aw=a[3];
let bx=b[0],by=b[1],bz=b[2],bw=b[3];
let dot=ax*bx+ay*by+az*bz+aw*bw;
if(dot<0){dot=-dot;bx=-bx;by=-by;bz=-bz;bw=-bw;}
if(dot>0.9995){
const rx=ax+(bx-ax)*t,ry=ay+(by-ay)*t,rz=az+(bz-az)*t,rw=aw+(bw-aw)*t;
const l=Math.hypot(rx,ry,rz,rw)||1;
return[rx/l,ry/l,rz/l,rw/l];
}
const th0=Math.acos(Math.min(1,Math.max(-1,dot)));
const th=th0*t;
const sinTh0=Math.sin(th0)||1;
const s0=Math.cos(th)-dot*Math.sin(th)/sinTh0;
const s1=Math.sin(th)/sinTh0;
return[s0*ax+s1*bx,s0*ay+s1*by,s0*az+s1*bz,s0*aw+s1*bw];
}
export function parseGlbRig(rawBytes){
if(!(rawBytes instanceof Uint8Array)||rawBytes.byteLength<20)return null;
const dv=new DataView(rawBytes.buffer,rawBytes.byteOffset,rawBytes.byteLength);
if(dv.getUint32(0,true)!==0x46546c67)return null;
const jsonLen=dv.getUint32(12,true);
if(dv.getUint32(16,true)!==0x4e4f534a||20+jsonLen>rawBytes.byteLength)return null;
let gltf;
try{
gltf=JSON.parse(decoder.decode(rawBytes.subarray(20,20+jsonLen)));
}catch{
return null;
}
const binHdr=20+jsonLen;
if(binHdr+8>rawBytes.byteLength||dv.getUint32(binHdr+4,true)!==0x004e4942)return null;
const binLen=dv.getUint32(binHdr,true);
const binOff=binHdr+8;
const bin=rawBytes.subarray(binOff,Math.min(rawBytes.byteLength,binOff+binLen));
const bdv=new DataView(bin.buffer,bin.byteOffset,bin.byteLength);
const accessors=gltf.accessors||[];
const bufferViews=gltf.bufferViews||[];
const readAcc=(accIdx)=>{
const acc=accessors[accIdx];
if(!acc||acc.bufferView==null)return null;
const bv=bufferViews[acc.bufferView];
if(!bv)return null;
const cc=acc.type==="SCALAR"?1:acc.type==="VEC2"?2:acc.type==="VEC3"?3:acc.type==="VEC4"?4:acc.type==="MAT4"?16:1;
const cb=acc.componentType===5126||acc.componentType===5125?4:acc.componentType===5123||acc.componentType===5122?2:1;
const stride=bv.byteStride||(cc*cb);
const start=(bv.byteOffset||0)+(acc.byteOffset||0);
const isFloat=acc.componentType===5126;
const out=isFloat?new Float32Array(acc.count*cc):new Uint32Array(acc.count*cc);
for(let i=0;i<acc.count;i++){
const base=start+i*stride;
for(let c=0;c<cc;c++){
const o=base+c*cb;
if(o+cb>bin.byteLength)continue;
if(acc.componentType===5126)out[i*cc+c]=bdv.getFloat32(o,true);
else if(acc.componentType===5125)out[i*cc+c]=bdv.getUint32(o,true);
else if(acc.componentType===5123)out[i*cc+c]=bdv.getUint16(o,true);
else if(acc.componentType===5122)out[i*cc+c]=bdv.getInt16(o,true);
else out[i*cc+c]=bdv.getUint8(o);
}
}
return{data:out,count:acc.count,cc,normalized:Boolean(acc.normalized),componentType:acc.componentType};
};
const nodes=(gltf.nodes||[]).map((n,idx)=>({
idx,
children:n.children||[],
mesh:n.mesh??null,
skin:n.skin??null,
matrix:n.matrix?new Float32Array(n.matrix):null,
translation:n.translation?[...n.translation]:[0,0,0],
rotation:n.rotation?[...n.rotation]:[0,0,0,1],
scale:n.scale?[...n.scale]:[1,1,1],
}));
const parentOf=new Int32Array(nodes.length).fill(-1);
nodes.forEach((n,p)=>{for(const ch of n.children)if(ch<nodes.length)parentOf[ch]=p;});
const roots=[];
for(let i=0;i<nodes.length;i++)if(parentOf[i]===-1)roots.push(i);
const skins=(gltf.skins||[]).map((sk)=>{
const ibmAcc=sk.inverseBindMatrices!=null?readAcc(sk.inverseBindMatrices):null;
const ibms=[];
for(let i=0;i<(sk.joints?.length||0);i++){
if(ibmAcc&&ibmAcc.data.length>=(i+1)*16)ibms.push(ibmAcc.data.subarray(i*16,i*16+16));
else ibms.push(mat4Identity());
}
return{joints:sk.joints||[],ibms};
});
const animations=(gltf.animations||[]).map((anim)=>{
let duration=0;
const samplers=(anim.samplers||[]).map((smp)=>{
const inp=readAcc(smp.input);
const out=readAcc(smp.output);
if(inp&&inp.count>0)duration=Math.max(duration,inp.data[inp.count-1]);
return{
interpolation:smp.interpolation||"LINEAR",
times:inp?inp.data:new Float32Array(0),
values:out?out.data:new Float32Array(0),
cc:out?out.cc:3,
};
});
const channels=(anim.channels||[])
.filter((ch)=>ch.target&&ch.target.node!=null&&ch.target.path)
.map((ch)=>({node:ch.target.node,path:ch.target.path,sampler:ch.sampler}));
return{name:anim.name||"clip",duration:Math.max(0.001,duration),samplers,channels};
});
const materials=gltf.materials||[];
const primitives=[];
const meshNodes=nodes.filter((n)=>n.mesh!=null);
const sources=meshNodes.length
?meshNodes.map((n)=>({nodeIdx:n.idx,meshIdx:n.mesh,skinIdx:n.skin}))
:(gltf.meshes||[]).map((_,mIdx)=>({nodeIdx:-1,meshIdx:mIdx,skinIdx:null}));
for(const src of sources){
const mesh=(gltf.meshes||[])[src.meshIdx];
if(!mesh)continue;
for(const prim of(mesh.primitives||[])){
const pAcc=readAcc(prim.attributes?.POSITION);
if(!pAcc||!pAcc.count)continue;
const nAcc=prim.attributes?.NORMAL!=null?readAcc(prim.attributes.NORMAL):null;
const cAcc=prim.attributes?.COLOR_0!=null?readAcc(prim.attributes.COLOR_0):null;
const uvAcc=prim.attributes?.TEXCOORD_0!=null?readAcc(prim.attributes.TEXCOORD_0):null;
const jAcc=prim.attributes?.JOINTS_0!=null?readAcc(prim.attributes.JOINTS_0):null;
const wAcc=prim.attributes?.WEIGHTS_0!=null?readAcc(prim.attributes.WEIGHTS_0):null;
const iAcc=prim.indices!=null?readAcc(prim.indices):null;
const mat=materials[prim.material]||{};
const bc=mat.pbrMetallicRoughness?.baseColorFactor||[0.80,0.82,0.86,1.0];
const metal=mat.pbrMetallicRoughness?.metallicFactor??0.0;
const emis=mat.emissiveFactor||[0,0,0];
const matClass=(emis[0]+emis[1]+emis[2]>0.35)?3.0:(metal>0.5?2.0:0.0);
const colRgb=[matClass+Math.min(0.99,Math.max(0.01,bc[0])),bc[1],bc[2]];
const vCount=pAcc.count;
let vertCol=null;
if(cAcc&&cAcc.count>=vCount&&(cAcc.cc===3||cAcc.cc===4)){
vertCol=new Float32Array(vCount*3);
const div=cAcc.componentType===5121?255:cAcc.componentType===5123?65535:1;
const hasOmegaMatAlpha=Boolean(mat?.extras?.omegaMatClassAlpha&&cAcc.cc===4);
for(let v=0;v<vCount;v++){
const base=v*cAcc.cc;
const vr=(cAcc.data[base]/div)*bc[0];
const vg=(cAcc.data[base+1]/div)*bc[1];
const vb=(cAcc.data[base+2]/div)*bc[2];
const vMat=hasOmegaMatAlpha
?Math.min(3,Math.max(0,Math.round((1.0-cAcc.data[base+3]/div)*4)))
:matClass;
vertCol[v*3]=vMat+Math.min(0.99,Math.max(0.01,vr));
vertCol[v*3+1]=Math.min(1.0,Math.max(0.0,vg));
vertCol[v*3+2]=Math.min(1.0,Math.max(0.0,vb));
}
}
let weights=null;
if(wAcc){
weights=new Float32Array(wAcc.data.length);
const div=wAcc.componentType===5121?255:wAcc.componentType===5123?65535:1;
for(let k=0;k<wAcc.data.length;k++)weights[k]=wAcc.data[k]/div;
}
const norm=nAcc?nAcc.data:new Float32Array(vCount*3);
if(!nAcc)for(let v=0;v<vCount;v++)norm[v*3+1]=1;
const uv=uvAcc?uvAcc.data:new Float32Array(vCount*2).fill(-2);
const idx=iAcc?iAcc.data:Uint32Array.from({length:vCount},(_,k)=>k);
primitives.push({
nodeIdx:src.nodeIdx,
skinIdx:src.skinIdx,
vCount,
pos:pAcc.data,
norm,
uv,
idx,
joints:jAcc?jAcc.data:null,
weights,
colRgb,
vertCol,
});
}
}
if(!primitives.length)return null;
const rig={
nodes,
roots,
skins,
animations,
primitives,
hasAnimation:animations.length>0,
isOmegaSceneExport:gltf.asset?.generator==="Omega Helix Pure-OM-2"&&animations.length===0,
normCenter:[0,0,0],
normMinY:0,
normScale:1,
epoch:1,
};
const rest=evaluateGlbAnimation(rig,0,false);
let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
for(let i=0;i<rest.pos.length;i+=3){
const px=rest.pos[i],py=rest.pos[i+1],pz=rest.pos[i+2];
if(px<minX)minX=px;if(px>maxX)maxX=px;
if(py<minY)minY=py;if(py>maxY)maxY=py;
if(pz<minZ)minZ=pz;if(pz>maxZ)maxZ=pz;
}
rig.normCenter=[(minX+maxX)*0.5,0,(minZ+maxZ)*0.5];
rig.normMinY=Number.isFinite(minY)?minY:0;
const span=Math.max(0.001,maxX-minX,maxY-minY,maxZ-minZ);
rig.normScale=6.5/span;
return rig;
}
export function evaluateGlbAnimation(rig,timeSec=0,normalize=true){
const nCount=rig.nodes.length;
const localT=rig.nodes.map((n)=>[...n.translation]);
const localR=rig.nodes.map((n)=>[...n.rotation]);
const localS=rig.nodes.map((n)=>[...n.scale]);
const animatedNode=new Uint8Array(nCount);
if(rig.animations.length>0){
const anim=rig.animations[0];
const t=anim.duration>0?(timeSec%anim.duration):0;
for(const ch of anim.channels){
const smp=anim.samplers[ch.sampler];
if(!smp||!smp.times.length||ch.node>=nCount)continue;
const times=smp.times;
let k0=0,k1=0,frac=0;
if(t<=times[0]){
k0=k1=0;
}else if(t>=times[times.length-1]){
k0=k1=times.length-1;
}else{
for(let i=0;i<times.length-1;i++){
if(t>=times[i]&&t<=times[i+1]){
k0=i;k1=i+1;
const span=times[k1]-times[k0];
frac=span>1e-6?(t-times[k0])/span:0;
break;
}
}
}
if(smp.interpolation==="STEP")frac=0;
const cc=smp.cc;
const isCubic=smp.interpolation==="CUBICSPLINE";
const stride=isCubic?cc*3:cc;
const off0=k0*stride+(isCubic?cc:0);
const off1=k1*stride+(isCubic?cc:0);
const dt=k1>k0?(times[k1]-times[k0]):0;
const t2=frac*frac,t3=t2*frac;
const h00=2*t3-3*t2+1;
const h10=t3-2*t2+frac;
const h01=-2*t3+3*t2;
const h11=t3-t2;
animatedNode[ch.node]=1;
if(ch.path==="rotation"&&cc===4){
if(isCubic&&dt>1e-6){
const outT0=k0*stride+cc*2,inT1=k1*stride;
const q=[0,0,0,0];
for(let c=0;c<4;c++){
q[c]=h00*smp.values[off0+c]+h10*dt*smp.values[outT0+c]+h01*smp.values[off1+c]+h11*dt*smp.values[inT1+c];
}
const ql=Math.hypot(q[0],q[1],q[2],q[3])||1;
localR[ch.node]=[q[0]/ql,q[1]/ql,q[2]/ql,q[3]/ql];
}else{
const qa=[smp.values[off0],smp.values[off0+1],smp.values[off0+2],smp.values[off0+3]];
const qb=[smp.values[off1],smp.values[off1+1],smp.values[off1+2],smp.values[off1+3]];
localR[ch.node]=quatSlerp(qa,qb,frac);
}
}else if((ch.path==="translation"||ch.path==="scale")&&cc===3){
let res;
if(isCubic&&dt>1e-6){
const outT0=k0*stride+cc*2,inT1=k1*stride;
res=[
h00*smp.values[off0]+h10*dt*smp.values[outT0]+h01*smp.values[off1]+h11*dt*smp.values[inT1],
h00*smp.values[off0+1]+h10*dt*smp.values[outT0+1]+h01*smp.values[off1+1]+h11*dt*smp.values[inT1+1],
h00*smp.values[off0+2]+h10*dt*smp.values[outT0+2]+h01*smp.values[off1+2]+h11*dt*smp.values[inT1+2],
];
}else{
res=[
smp.values[off0]+(smp.values[off1]-smp.values[off0])*frac,
smp.values[off0+1]+(smp.values[off1+1]-smp.values[off0+1])*frac,
smp.values[off0+2]+(smp.values[off1+2]-smp.values[off0+2])*frac,
];
}
if(ch.path==="translation")localT[ch.node]=res;
else localS[ch.node]=res;
}
}
}
const worldMats=new Array(nCount);
const visit=(idx,parentMat)=>{
const n=rig.nodes[idx];
const loc=(!animatedNode[idx]&&n.matrix)?n.matrix:mat4FromTRS(localT[idx],localR[idx],localS[idx]);
const wm=parentMat?mat4MulLocal(parentMat,loc):loc;
worldMats[idx]=wm;
for(const ch of n.children)if(ch<nCount)visit(ch,wm);
};
for(const r of rig.roots)visit(r,null);
const skinJointMats=rig.skins.map((sk)=>
sk.joints.map((jIdx,k)=>mat4MulLocal(worldMats[jIdx]||mat4Identity(),sk.ibms[k])),
);
let totalV=0,totalI=0;
for(const p of rig.primitives){totalV+=p.vCount;totalI+=p.idx.length;}
const outPos=new Float32Array(totalV*3);
const outNorm=new Float32Array(totalV*3);
const outCol=new Float32Array(totalV*3);
const outUv=new Float32Array(totalV*2);
const outIdx=new Uint32Array(totalI);
const cx=normalize?rig.normCenter[0]:0;
const minY=normalize?rig.normMinY:0;
const cz=normalize?rig.normCenter[2]:0;
const sc=normalize?rig.normScale:1;
let vOff=0,iOff=0;
for(const prim of rig.primitives){
const jm=prim.skinIdx!=null?skinJointMats[prim.skinIdx]:null;
const nodeMat=prim.nodeIdx>=0?(worldMats[prim.nodeIdx]||mat4Identity()):mat4Identity();
const useLbs=Boolean(jm&&prim.joints&&prim.weights);
const[cr,cg,cb]=prim.colRgb;
const vc=prim.vertCol;
for(let v=0;v<prim.vCount;v++){
const px=prim.pos[v*3],py=prim.pos[v*3+1],pz=prim.pos[v*3+2];
const nx=prim.norm[v*3],ny=prim.norm[v*3+1],nz=prim.norm[v*3+2];
let wx=0,wy=0,wz=0,wnx=0,wny=0,wnz=0;
if(useLbs){
const jBase=v*4;
let wSum=0;
for(let inf=0;inf<4;inf++){
const wi=prim.weights[jBase+inf];
if(wi<=1e-5)continue;
const m=jm[prim.joints[jBase+inf]];
if(!m)continue;
wSum+=wi;
wx+=wi*(m[0]*px+m[4]*py+m[8]*pz+m[12]);
wy+=wi*(m[1]*px+m[5]*py+m[9]*pz+m[13]);
wz+=wi*(m[2]*px+m[6]*py+m[10]*pz+m[14]);
wnx+=wi*(m[0]*nx+m[4]*ny+m[8]*nz);
wny+=wi*(m[1]*nx+m[5]*ny+m[9]*nz);
wnz+=wi*(m[2]*nx+m[6]*ny+m[10]*nz);
}
if(wSum<1e-4){wx=px;wy=py;wz=pz;wnx=nx;wny=ny;wnz=nz;}
}else{
const m=nodeMat;
wx=m[0]*px+m[4]*py+m[8]*pz+m[12];
wy=m[1]*px+m[5]*py+m[9]*pz+m[13];
wz=m[2]*px+m[6]*py+m[10]*pz+m[14];
wnx=m[0]*nx+m[4]*ny+m[8]*nz;
wny=m[1]*nx+m[5]*ny+m[9]*nz;
wnz=m[2]*nx+m[6]*ny+m[10]*nz;
}
const nl=Math.hypot(wnx,wny,wnz)||1;
const o3=(vOff+v)*3;
outPos[o3]=(wx-cx)*sc;
outPos[o3+1]=(wy-minY)*sc;
outPos[o3+2]=(wz-cz)*sc;
outNorm[o3]=wnx/nl;
outNorm[o3+1]=wny/nl;
outNorm[o3+2]=wnz/nl;
if(vc){
outCol[o3]=vc[v*3];
outCol[o3+1]=vc[v*3+1];
outCol[o3+2]=vc[v*3+2];
}else{
outCol[o3]=cr;
outCol[o3+1]=cg;
outCol[o3+2]=cb;
}
outUv[(vOff+v)*2]=prim.uv[v*2];
outUv[(vOff+v)*2+1]=prim.uv[v*2+1];
}
for(let k=0;k<prim.idx.length;k++)outIdx[iOff+k]=vOff+prim.idx[k];
vOff+=prim.vCount;
iOff+=prim.idx.length;
}
rig.epoch=(rig.epoch+1)>>>0;
return{
epoch:rig.epoch,
pos:outPos,
norm:outNorm,
col:outCol,
uv:outUv,
idx:outIdx,
tris:Math.floor(outIdx.length/3),
};
}
export function parseGlbToMesh(rawBytes,appendTo=null){
const rig=parseGlbRig(rawBytes);
if(!rig)return null;
const evaluated=evaluateGlbAnimation(rig,0,!appendTo&&!rig.isOmegaSceneExport);
if(!appendTo){
return{...evaluated,rig,hasAnimation:rig.hasAnimation};
}
const vBase=appendTo.pos.length/3;
const pos=new Float32Array(appendTo.pos.length+evaluated.pos.length);
pos.set(appendTo.pos,0);
const xOffset=rig.isOmegaSceneExport?0.0:5.2;
for(let i=0;i<evaluated.pos.length;i+=3){
pos[appendTo.pos.length+i]=evaluated.pos[i]+xOffset;
pos[appendTo.pos.length+i+1]=evaluated.pos[i+1];
pos[appendTo.pos.length+i+2]=evaluated.pos[i+2];
}
const norm=new Float32Array(appendTo.norm.length+evaluated.norm.length);
norm.set(appendTo.norm,0);norm.set(evaluated.norm,appendTo.norm.length);
const col=new Float32Array(appendTo.col.length+evaluated.col.length);
col.set(appendTo.col,0);col.set(evaluated.col,appendTo.col.length);
const uv=new Float32Array(appendTo.uv.length+evaluated.uv.length);
uv.set(appendTo.uv,0);uv.set(evaluated.uv,appendTo.uv.length);
const idx=new Uint32Array(appendTo.idx.length+evaluated.idx.length);
idx.set(appendTo.idx,0);
for(let k=0;k<evaluated.idx.length;k++)idx[appendTo.idx.length+k]=vBase+evaluated.idx[k];
return{
epoch:(appendTo.epoch||1)+1,
pos,norm,col,uv,idx,
tris:Math.floor(idx.length/3),
rig:null,
hasAnimation:false,
};
}
export function exportMeshToGlb(mesh){
if(!mesh||!mesh.pos?.length||!mesh.idx?.length)return null;
const vCount=mesh.pos.length/3;
const posF32=mesh.pos instanceof Float32Array?mesh.pos:new Float32Array(mesh.pos);
const normF32=mesh.norm?.length===vCount*3
?(mesh.norm instanceof Float32Array?mesh.norm:new Float32Array(mesh.norm))
:(()=>{
const n=new Float32Array(vCount*3);
for(let v=0;v<vCount;v++)n[v*3+1]=1;
return n;
})();
const colVec4=new Float32Array(vCount*4);
for(let v=0;v<vCount;v++){
const rawR=mesh.col&&mesh.col.length>=(v+1)*3?mesh.col[v*3]:0.80;
const matClass=Math.min(3,Math.max(0,Math.floor(rawR)));
const ar=Math.min(0.99,Math.max(0.01,rawR-matClass));
const ag=mesh.col&&mesh.col.length>=(v+1)*3?Math.min(1.0,Math.max(0.0,mesh.col[v*3+1])):0.82;
const ab=mesh.col&&mesh.col.length>=(v+1)*3?Math.min(1.0,Math.max(0.0,mesh.col[v*3+2])):0.86;
colVec4[v*4]=ar;
colVec4[v*4+1]=ag;
colVec4[v*4+2]=ab;
colVec4[v*4+3]=1.0-matClass*0.25;
}
const uvF32=mesh.uv?.length===vCount*2
?(mesh.uv instanceof Float32Array?mesh.uv:new Float32Array(mesh.uv))
:new Float32Array(vCount*2).fill(-2);
const idxU32=mesh.idx instanceof Uint32Array?mesh.idx:new Uint32Array(mesh.idx);
const posBytes=new Uint8Array(posF32.buffer,posF32.byteOffset,posF32.byteLength);
const normBytes=new Uint8Array(normF32.buffer,normF32.byteOffset,normF32.byteLength);
const colBytes=new Uint8Array(colVec4.buffer,colVec4.byteOffset,colVec4.byteLength);
const uvBytes=new Uint8Array(uvF32.buffer,uvF32.byteOffset,uvF32.byteLength);
const idxBytes=new Uint8Array(idxU32.buffer,idxU32.byteOffset,idxU32.byteLength);
const offNorm=posBytes.byteLength;
const offCol=offNorm+normBytes.byteLength;
const offUv=offCol+colBytes.byteLength;
const offIdx=offUv+uvBytes.byteLength;
const binLen=offIdx+idxBytes.byteLength;
const binPad=(4-(binLen&3))&3;
const jsonObj={
asset:{version:"2.0",generator:"Omega Helix Pure-OM-2"},
scene:0,
scenes:[{nodes:[0]}],
nodes:[{mesh:0}],
materials:[{
name:"OmegaSceneMaterial",
doubleSided:true,
alphaMode:"OPAQUE",
pbrMetallicRoughness:{
baseColorFactor:[1.0,1.0,1.0,1.0],
metallicFactor:0.0,
roughnessFactor:0.55,
},
extras:{omegaMatClassAlpha:true},
}],
meshes:[{
primitives:[{
attributes:{POSITION:0,NORMAL:1,COLOR_0:2,TEXCOORD_0:3},
indices:4,
material:0,
}],
}],
buffers:[{byteLength:binLen}],
bufferViews:[
{buffer:0,byteOffset:0,byteLength:posBytes.byteLength},
{buffer:0,byteOffset:offNorm,byteLength:normBytes.byteLength},
{buffer:0,byteOffset:offCol,byteLength:colBytes.byteLength},
{buffer:0,byteOffset:offUv,byteLength:uvBytes.byteLength},
{buffer:0,byteOffset:offIdx,byteLength:idxBytes.byteLength},
],
accessors:[
{bufferView:0,componentType:5126,count:vCount,type:"VEC3"},
{bufferView:1,componentType:5126,count:vCount,type:"VEC3"},
{bufferView:2,componentType:5126,count:vCount,type:"VEC4"},
{bufferView:3,componentType:5126,count:vCount,type:"VEC2"},
{bufferView:4,componentType:5125,count:idxU32.length,type:"SCALAR"},
],
};
const jsonRaw=encoder.encode(JSON.stringify(jsonObj));
const jsonPad=(4-(jsonRaw.byteLength&3))&3;
const total=12+8+jsonRaw.byteLength+jsonPad+8+binLen+binPad;
const out=new Uint8Array(total);
const dv=new DataView(out.buffer);
dv.setUint32(0,0x46546c67,true);
dv.setUint32(4,2,true);
dv.setUint32(8,total,true);
dv.setUint32(12,jsonRaw.byteLength+jsonPad,true);
dv.setUint32(16,0x4e4f534a,true);
out.set(jsonRaw,20);
for(let i=0;i<jsonPad;i++)out[20+jsonRaw.byteLength+i]=0x20;
const bOff=20+jsonRaw.byteLength+jsonPad;
dv.setUint32(bOff,binLen+binPad,true);
dv.setUint32(bOff+4,0x004e4942,true);
let cur=bOff+8;
out.set(posBytes,cur);cur+=posBytes.byteLength;
out.set(normBytes,cur);cur+=normBytes.byteLength;
out.set(colBytes,cur);cur+=colBytes.byteLength;
out.set(uvBytes,cur);cur+=uvBytes.byteLength;
out.set(idxBytes,cur);
return out;
}
