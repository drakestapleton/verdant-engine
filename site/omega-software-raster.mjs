// Real Z-Buffered 3D Software PBR Rasterizer for tensor-2d / tile-16x16 fallback.
import{WORLD_PACKS}from"./omega-worlds.mjs";
import{mat4LookAt,mat4Mul,mat4Perspective}from"./scene-renderer.mjs";
export function renderSceneSoftwareRgba(scene,width,height,eye,lookTarget,outU8,outByteOffset=0){
const w=Math.max(16,width|0);
const h=Math.max(16,height|0);
const byteLen=w*h*4;
if(!outU8||outByteOffset<0||outByteOffset+byteLen>outU8.byteLength)return 0;
const pack=WORLD_PACKS[scene?.domainIdx|0]||WORLD_PACKS[0];
const sky=scene?.stageMode==="glb"?[0.06,0.08,0.12]:(pack.sky||[0.18,0.34,0.52]);
const fog=scene?.stageMode==="glb"?[0.08,0.10,0.14]:(pack.fog||[0.36,0.48,0.58]);
const camEye=Array.isArray(eye)&&eye.length===3?eye:scene.solveCamera().eye;
const camTgt=Array.isArray(lookTarget)&&lookTarget.length===3?lookTarget:scene.solveCamera().lookTarget;
const fwdY=(camTgt[1]-camEye[1])/(Math.hypot(camTgt[0]-camEye[0],camTgt[1]-camEye[1],camTgt[2]-camEye[2])||1);
const horizonFrac=Math.max(0.15,Math.min(0.85,0.5+fwdY*0.45));
for(let y=0;y<h;y++){
const ny=y/Math.max(1,h-1);
const t=ny<horizonFrac?Math.pow(ny/horizonFrac,0.75):1.0;
const gBlend=ny>=horizonFrac?Math.min(1.0,(ny-horizonFrac)/Math.max(0.05,1.0-horizonFrac)):0.0;
const r=Math.min(255,Math.max(0,Math.round(Math.sqrt((sky[0]*(1-t)+fog[0]*t)*(1-gBlend*0.45))*255)));
const g=Math.min(255,Math.max(0,Math.round(Math.sqrt((sky[1]*(1-t)+fog[1]*t)*(1-gBlend*0.45))*255)));
const b=Math.min(255,Math.max(0,Math.round(Math.sqrt((sky[2]*(1-t)+fog[2]*t)*(1-gBlend*0.35))*255)));
let rowOff=outByteOffset+y*w*4;
for(let x=0;x<w;x++){
outU8[rowOff]=r;
outU8[rowOff+1]=g;
outU8[rowOff+2]=b;
outU8[rowOff+3]=255;
rowOff+=4;
}
}
const zbuf=new Float32Array(w*h);
zbuf.fill(Infinity);
const aspect=w/h;
const fovRad=Math.PI/3.4;
const camDist=Math.hypot(camEye[0]-camTgt[0],camEye[1]-camTgt[1],camEye[2]-camTgt[2])||4;
const nearPlane=scene?.stageMode==="glb"?Math.max(0.05,camDist*0.004):0.25;
const farPlane=scene?.stageMode==="glb"?Math.max(180.0,camDist*8):180.0;
const mvp=mat4Mul(mat4Perspective(fovRad,aspect,nearPlane,farPlane),mat4LookAt(camEye,camTgt,[0,1,0]));
const m0=mvp[0],m1=mvp[1],m2=mvp[2],m3=mvp[3];
const m4=mvp[4],m5=mvp[5],m6=mvp[6],m7=mvp[7];
const m8=mvp[8],m9=mvp[9],m10=mvp[10],m11=mvp[11];
const m12=mvp[12],m13=mvp[13],m14=mvp[14],m15=mvp[15];
const sunX=0.517,sunY=0.756,sunZ=0.399;
const hw=w*0.5,hh=h*0.5;
function rasterMesh(mesh,instMat=null){
if(!mesh||!mesh.pos||!mesh.idx)return;
const pos=mesh.pos,norm=mesh.norm,col=mesh.col,idx=mesh.idx;
const nIdx=idx.length;
const im0=instMat?instMat[0]:1,im1=instMat?instMat[1]:0,im2=instMat?instMat[2]:0;
const im4=instMat?instMat[4]:0,im5=instMat?instMat[5]:1,im6=instMat?instMat[6]:0;
const im8=instMat?instMat[8]:0,im9=instMat?instMat[9]:0,im10=instMat?instMat[10]:1;
const im12=instMat?instMat[12]:0,im13=instMat?instMat[13]:0,im14=instMat?instMat[14]:0;
for(let t=0;t+2<nIdx;t+=3){
const i0=idx[t]*3,i1=idx[t+1]*3,i2=idx[t+2]*3;
let ax=pos[i0],ay=pos[i0+1],az=pos[i0+2];
let bx=pos[i1],by=pos[i1+1],bz=pos[i1+2];
let cx=pos[i2],cy=pos[i2+1],cz=pos[i2+2];
if(instMat){
const ax2=im0*ax+im4*ay+im8*az+im12;
const ay2=im1*ax+im5*ay+im9*az+im13;
const az2=im2*ax+im6*ay+im10*az+im14;
ax=ax2;ay=ay2;az=az2;
const bx2=im0*bx+im4*by+im8*bz+im12;
const by2=im1*bx+im5*by+im9*bz+im13;
const bz2=im2*bx+im6*by+im10*bz+im14;
bx=bx2;by=by2;bz=bz2;
const cx2=im0*cx+im4*cy+im8*cz+im12;
const cy2=im1*cx+im5*cy+im9*cz+im13;
const cz2=im2*cx+im6*cy+im10*cz+im14;
cx=cx2;cy=cy2;cz=cz2;
}
const w0=m3*ax+m7*ay+m11*az+m15;
const w1=m3*bx+m7*by+m11*bz+m15;
const w2=m3*cx+m7*cy+m11*cz+m15;
if(w0<=nearPlane||w1<=nearPlane||w2<=nearPlane)continue;
const inv0=1/w0,inv1=1/w1,inv2=1/w2;
const sx0=((m0*ax+m4*ay+m8*az+m12)*inv0+1)*hw;
const sy0=(1-(m1*ax+m5*ay+m9*az+m13)*inv0)*hh;
const sz0=(m2*ax+m6*ay+m10*az+m14)*inv0;
const sx1=((m0*bx+m4*by+m8*bz+m12)*inv1+1)*hw;
const sy1=(1-(m1*bx+m5*by+m9*bz+m13)*inv1)*hh;
const sz1=(m2*bx+m6*by+m10*bz+m14)*inv1;
const sx2=((m0*cx+m4*cy+m8*cz+m12)*inv2+1)*hw;
const sy2=(1-(m1*cx+m5*cy+m9*cz+m13)*inv2)*hh;
const sz2=(m2*cx+m6*cy+m10*cz+m14)*inv2;
const area=(sx1-sx0)*(sy2-sy0)-(sy1-sy0)*(sx2-sx0);
if(Math.abs(area)<0.05)continue;
const minX=Math.max(0,Math.floor(Math.min(sx0,sx1,sx2)));
const maxX=Math.min(w-1,Math.ceil(Math.max(sx0,sx1,sx2)));
const minY=Math.max(0,Math.floor(Math.min(sy0,sy1,sy2)));
const maxY=Math.min(h-1,Math.ceil(Math.max(sy0,sy1,sy2)));
if(minX>maxX||minY>maxY)continue;
let nx=(norm[i0]+norm[i1]+norm[i2])/3;
let ny=(norm[i0+1]+norm[i1+1]+norm[i2+1])/3;
let nz=(norm[i0+2]+norm[i1+2]+norm[i2+2])/3;
const nl=Math.hypot(nx,ny,nz)||1;
nx/=nl;ny/=nl;nz/=nl;
const rawR=col[i0];
const matClass=Math.floor(rawR);
const ar=Math.max(0.02,rawR-matClass);
const ag=Math.max(0.02,col[i0+1]);
const ab=Math.max(0.02,col[i0+2]);
const mx=(ax+bx+cx)/3,my=(ay+by+cy)/3,mz=(az+bz+cz)/3;
const vx=camEye[0]-mx,vy=camEye[1]-my,vz=camEye[2]-mz;
const dist=Math.hypot(vx,vy,vz)||1;
const ndl=Math.max(0,nx*sunX+ny*sunY+nz*sunZ);
const hemi=0.28+0.22*(0.5+0.5*ny);
let lr=ar*(hemi+ndl*0.92);
let lg=ag*(hemi+ndl*0.88);
let lb=ab*(hemi+ndl*0.82);
if(matClass===1){
const hvx=vx/dist+sunX,hvy=vy/dist+sunY,hvz=vz/dist+sunZ;
const hl=Math.hypot(hvx,hvy,hvz)||1;
const spec=Math.pow(Math.max(0,(nx*hvx+ny*hvy+nz*hvz)/hl),40)*0.9;
lr=lr*0.62+sky[0]*0.35+spec;
lg=lg*0.62+sky[1]*0.35+spec*0.95;
lb=lb*0.62+sky[2]*0.35+spec*0.85;
}else if(matClass===2){
const hvx=vx/dist+sunX,hvy=vy/dist+sunY,hvz=vz/dist+sunZ;
const hl=Math.hypot(hvx,hvy,hvz)||1;
const spec=Math.pow(Math.max(0,(nx*hvx+ny*hvy+nz*hvz)/hl),18)*0.65;
lr+=ar*spec+spec*0.25;
lg+=ag*spec+spec*0.22;
lb+=ab*spec+spec*0.18;
}else if(matClass===3){
lr+=ar*0.85;
lg+=ag*0.85;
lb+=ab*0.85;
}
const fogF=Math.min(0.72,1-Math.exp(-dist*0.0115));
const pr=Math.min(255,Math.max(0,Math.round(Math.sqrt(Math.max(0,lr*(1-fogF)+fog[0]*fogF))*255)));
const pg=Math.min(255,Math.max(0,Math.round(Math.sqrt(Math.max(0,lg*(1-fogF)+fog[1]*fogF))*255)));
const pb=Math.min(255,Math.max(0,Math.round(Math.sqrt(Math.max(0,lb*(1-fogF)+fog[2]*fogF))*255)));
const invArea=1/area;
for(let py=minY;py<=maxY;py++){
const yP=py+0.5;
const rowZ=py*w;
for(let px=minX;px<=maxX;px++){
const xP=px+0.5;
const b0=((sx1-xP)*(sy2-yP)-(sy1-yP)*(sx2-xP))*invArea;
const b1=((sx2-xP)*(sy0-yP)-(sy2-yP)*(sx0-xP))*invArea;
const b2=1-b0-b1;
if(b0<0||b1<0||b2<0)continue;
const depth=b0*sz0+b1*sz1+b2*sz2;
if(depth<-1||depth>1)continue;
const zi=rowZ+px;
if(depth<zbuf[zi]){
zbuf[zi]=depth;
const o=outByteOffset+zi*4;
outU8[o]=pr;
outU8[o+1]=pg;
outU8[o+2]=pb;
outU8[o+3]=255;
}
}
}
}
}
const split=scene?.getSplitViews?.();
if(split?.staticViews)rasterMesh(split.staticViews,null);
if(split?.dynViews)rasterMesh(split.dynViews,null);
if(split?.instViews&&split.instViews.instCount>0&&split.instViews.data){
const cap=Math.min(split.instViews.instCount,256);
for(let k=0;k<cap;k++){
rasterMesh(split.instViews,split.instViews.data.subarray(k*16,k*16+16));
}
}
return byteLen;
}
