// Pure-Omega Procedural Worlds, Architectural Geometry, PBR Material Encoding,
import{matEmissive,matMatte,matMetal,matWater}from"./omega-rig-anim.mjs";
import{
buildBotanicalGlasshouseStatic,
buildStarfallBastionStatic,
emitStudioPrimitive,
emitWorldDynamicMechanisms,
}from"./omega-worlds-extra.mjs";
export{emitStudioPrimitive,emitWorldDynamicMechanisms};
function hash2(ix,iz,seed=7){
let n=(ix*374761393+iz*668265263+seed*1442695041)|0;
n=(n^(n>>>13))*1274126177;
return((n^(n>>>16))>>>0)/4294967295;
}
function vnoise2(x,z,seed=7){
const ix=Math.floor(x),iz=Math.floor(z);
const fx=x-ix,fz=z-iz;
const ux=fx*fx*(3-2*fx),uz=fz*fz*(3-2*fz);
const a=hash2(ix,iz,seed),b=hash2(ix+1,iz,seed);
const c=hash2(ix,iz+1,seed),d=hash2(ix+1,iz+1,seed);
return(a+(b-a)*ux)+((c+(d-c)*ux)-(a+(b-a)*ux))*uz;
}
export function fbm2(x,z,seed=7){
return(
vnoise2(x,z,seed)*0.55+
vnoise2(x*2.13+11.7,z*2.13-5.3,seed+17)*0.30+
vnoise2(x*4.37-3.1,z*4.37+9.2,seed+43)*0.15
);
}
export function addTaperedCylinder(mb,cx,y0,cz,r0,r1,h,color,segs=14,caps=true){
const[r,g,b]=color;
const y1=y0+h;
const slope=(r0-r1)/Math.max(0.001,h);
const nLen=Math.hypot(1,slope);
const nr=1/nLen,ny=slope/nLen;
const ring0=[],ring1=[];
for(let i=0;i<=segs;i++){
const th=(i/segs)*Math.PI*2;
const ct=Math.cos(th),st=Math.sin(th);
ring0.push(mb.pushVert(cx+ct*r0,y0,cz+st*r0,ct*nr,ny,st*nr,r,g,b,i/segs,0));
ring1.push(mb.pushVert(cx+ct*r1,y1,cz+st*r1,ct*nr,ny,st*nr,r,g,b,i/segs,1));
}
for(let i=0;i<segs;i++){
mb.addQuad(ring0[i],ring1[i],ring1[i+1],ring0[i+1]);
}
if(caps&&r1>0.002){
const topC=mb.pushVert(cx,y1,cz,0,1,0,r,g,b,0.5,0.5);
for(let i=0;i<segs;i++){
const th0=(i/segs)*Math.PI*2,th1=((i+1)/segs)*Math.PI*2;
const v0=mb.pushVert(cx+Math.cos(th0)*r1,y1,cz+Math.sin(th0)*r1,0,1,0,r,g,b,0,0);
const v1=mb.pushVert(cx+Math.cos(th1)*r1,y1,cz+Math.sin(th1)*r1,0,1,0,r,g,b,1,1);
mb.idxPush(topC,v1,v0);
}
}
}
export function addTorus(mb,cx,cy,cz,majorR,minorR,color,segU=24,segV=10,tiltX=0,tiltZ=0,yaw=0){
const[r,g,b]=color;
const cxR=Math.cos(tiltX),sxR=Math.sin(tiltX);
const czR=Math.cos(tiltZ),szR=Math.sin(tiltZ);
const cyR=Math.cos(yaw),syR=Math.sin(yaw);
const rot=(x,y,z)=>{
const y1=y*cxR-z*sxR,z1=y*sxR+z*cxR;
const x2=x*czR-y1*szR,y2=x*szR+y1*czR;
return[x2*cyR-z1*syR,y2,x2*syR+z1*cyR];
};
const grid=[];
for(let i=0;i<=segU;i++){
const u=(i/segU)*Math.PI*2;
const cu=Math.cos(u),su=Math.sin(u);
const ring=[];
for(let j=0;j<=segV;j++){
const v=(j/segV)*Math.PI*2;
const cv=Math.cos(v),sv=Math.sin(v);
const px=(majorR+minorR*cv)*cu;
const py=minorR*sv;
const pz=(majorR+minorR*cv)*su;
const nx=cv*cu,ny=sv,nz=cv*su;
const[rx,ry,rz]=rot(px,py,pz);
const[rnx,rny,rnz]=rot(nx,ny,nz);
ring.push(mb.pushVert(cx+rx,cy+ry,cz+rz,rnx,rny,rnz,r,g,b,i/segU,j/segV));
}
grid.push(ring);
}
for(let i=0;i<segU;i++){
for(let j=0;j<segV;j++){
mb.addQuad(grid[i][j],grid[i+1][j],grid[i+1][j+1],grid[i][j+1]);
}
}
}
export function addArch(mb,cx,yBase,cz,span,height,thickness,depth,color,yaw=0,segs=14){
const[r,g,b]=color;
const ca=Math.cos(yaw),sa=Math.sin(yaw);
const rx=span*0.5;
const ry=height;
const halfT=thickness*0.5;
const halfD=depth*0.5;
const pt=(a,radOff,dOff)=>{
const lx0=Math.cos(a)*rx;
const ly0=Math.sin(a)*ry;
let onx=Math.cos(a)/Math.max(0.01,rx);
let ony=Math.sin(a)/Math.max(0.01,ry);
const ol=Math.hypot(onx,ony)||1;
onx/=ol;ony/=ol;
const lx=lx0+onx*radOff;
const ly=ly0+ony*radOff;
return{
p:[cx+lx*ca-dOff*sa,yBase+ly,cz+lx*sa+dOff*ca],
outN:[onx*ca,ony,onx*sa],
};
};
const rings=[];
for(let i=0;i<=segs;i++){
const a=(i/segs)*Math.PI;
const outF=pt(a,halfT,halfD);
const outB=pt(a,halfT,-halfD);
const inF=pt(a,-halfT,halfD);
const inB=pt(a,-halfT,-halfD);
rings.push({outF,outB,inF,inB});
}
const sideFN=[-sa,0,ca];
const sideBN=[sa,0,-ca];
for(let i=0;i<segs;i++){
const A=rings[i],B=rings[i+1];
const o0=mb.pushVert(...A.outF.p,...A.outF.outN,r,g,b);
const o1=mb.pushVert(...B.outF.p,...B.outF.outN,r,g,b);
const o2=mb.pushVert(...B.outB.p,...B.outB.outN,r,g,b);
const o3=mb.pushVert(...A.outB.p,...A.outB.outN,r,g,b);
mb.addQuad(o0,o1,o2,o3);
const i0=mb.pushVert(...A.inB.p,-A.inB.outN[0],-A.inB.outN[1],-A.inB.outN[2],r,g,b);
const i1=mb.pushVert(...B.inB.p,-B.inB.outN[0],-B.inB.outN[1],-B.inB.outN[2],r,g,b);
const i2=mb.pushVert(...B.inF.p,-B.inF.outN[0],-B.inF.outN[1],-B.inF.outN[2],r,g,b);
const i3=mb.pushVert(...A.inF.p,-A.inF.outN[0],-A.inF.outN[1],-A.inF.outN[2],r,g,b);
mb.addQuad(i0,i1,i2,i3);
const f0=mb.pushVert(...A.inF.p,...sideFN,r,g,b);
const f1=mb.pushVert(...B.inF.p,...sideFN,r,g,b);
const f2=mb.pushVert(...B.outF.p,...sideFN,r,g,b);
const f3=mb.pushVert(...A.outF.p,...sideFN,r,g,b);
mb.addQuad(f0,f1,f2,f3);
const b0=mb.pushVert(...A.outB.p,...sideBN,r,g,b);
const b1=mb.pushVert(...B.outB.p,...sideBN,r,g,b);
const b2=mb.pushVert(...B.inB.p,...sideBN,r,g,b);
const b3=mb.pushVert(...A.inB.p,...sideBN,r,g,b);
mb.addQuad(b0,b1,b2,b3);
}
mb.addBox(cx,yBase+ry+halfT*0.12,cz,thickness*1.05,thickness*1.28,depth*1.12,color,yaw);
mb.addBox(cx-rx*ca,yBase+thickness*0.25,cz-rx*sa,thickness*1.45,thickness*1.5,depth*1.15,color,yaw);
mb.addBox(cx+rx*ca,yBase+thickness*0.25,cz+rx*sa,thickness*1.45,thickness*1.5,depth*1.15,color,yaw);
}
export function addRibbedDome(mb,cx,yBase,cz,radius,height,ribs,ribColor,shellColor,segs=16){
const[sr,sg,sb]=shellColor;
const rings=7;
const grid=[];
for(let j=0;j<=rings;j++){
const phi=(j/rings)*(Math.PI*0.48);
const cp=Math.cos(phi),sp=Math.sin(phi);
const row=[];
for(let i=0;i<=segs;i++){
const th=(i/segs)*Math.PI*2;
const ct=Math.cos(th),st=Math.sin(th);
const px=cx+ct*cp*radius;
const py=yBase+sp*height;
const pz=cz+st*cp*radius;
const nx=ct*cp,ny=sp*(radius/Math.max(0.1,height)),nz=st*cp;
const nl=Math.hypot(nx,ny,nz)||1;
row.push(mb.pushVert(px,py,pz,nx/nl,ny/nl,nz/nl,sr,sg,sb,i/segs,j/rings));
}
grid.push(row);
}
for(let j=0;j<rings;j++){
for(let i=0;i<segs;i++){
mb.addQuad(grid[j][i],grid[j][i+1],grid[j+1][i+1],grid[j+1][i]);
}
}
const[rr,rg,rb]=ribColor;
const ribSteps=9;
const ribW=Math.max(0.06,radius*0.032);
const ribH=Math.max(0.05,radius*0.028);
for(let k=0;k<ribs;k++){
const th=(k/ribs)*Math.PI*2;
const ct=Math.cos(th),st=Math.sin(th);
const sx=-st,sz=ct;
const ribPts=[];
for(let s=0;s<=ribSteps;s++){
const phi=(s/ribSteps)*(Math.PI*0.47);
const cp=Math.cos(phi),sp=Math.sin(phi);
const bx=cx+ct*cp*radius;
const by=yBase+sp*height;
const bz=cz+st*cp*radius;
let onx=ct*cp*height,ony=sp*radius,onz=st*cp*height;
const nl=Math.hypot(onx,ony,onz)||1;
onx/=nl;ony/=nl;onz/=nl;
ribPts.push({
oL:[bx+onx*ribH-sx*ribW,by+ony*ribH,bz+onz*ribH-sz*ribW],
oR:[bx+onx*ribH+sx*ribW,by+ony*ribH,bz+onz*ribH+sz*ribW],
iL:[bx-sx*ribW,by,bz-sz*ribW],
iR:[bx+sx*ribW,by,bz+sz*ribW],
n:[onx,ony,onz],
});
}
for(let s=0;s<ribSteps;s++){
const A=ribPts[s],B=ribPts[s+1];
const t0=mb.pushVert(...A.oL,...A.n,rr,rg,rb);
const t1=mb.pushVert(...A.oR,...A.n,rr,rg,rb);
const t2=mb.pushVert(...B.oR,...B.n,rr,rg,rb);
const t3=mb.pushVert(...B.oL,...B.n,rr,rg,rb);
mb.addQuad(t0,t1,t2,t3);
const l0=mb.pushVert(...A.iL,-sx,0,-sz,rr,rg,rb);
const l1=mb.pushVert(...A.oL,-sx,0,-sz,rr,rg,rb);
const l2=mb.pushVert(...B.oL,-sx,0,-sz,rr,rg,rb);
const l3=mb.pushVert(...B.iL,-sx,0,-sz,rr,rg,rb);
mb.addQuad(l0,l1,l2,l3);
const r0=mb.pushVert(...A.oR,sx,0,sz,rr,rg,rb);
const r1=mb.pushVert(...A.iR,sx,0,sz,rr,rg,rb);
const r2=mb.pushVert(...B.iR,sx,0,sz,rr,rg,rb);
const r3=mb.pushVert(...B.oR,sx,0,sz,rr,rg,rb);
mb.addQuad(r0,r1,r2,r3);
}
}
addTorus(mb,cx,yBase+height*0.96,cz,radius*0.24,0.14,ribColor,16,7);
}
export function addCrystal(mb,cx,cy,cz,rad,h,color){
const[r,g,b]=color;
const sides=6;
const topY=cy+h*0.55;
const botY=cy-h*0.45;
for(let i=0;i<sides;i++){
const a0=(i/sides)*Math.PI*2;
const a1=((i+1)/sides)*Math.PI*2;
const am=(a0+a1)*0.5;
const nx=Math.cos(am),nz=Math.sin(am);
const x0=cx+Math.cos(a0)*rad,z0=cz+Math.sin(a0)*rad;
const x1=cx+Math.cos(a1)*rad,z1=cz+Math.sin(a1)*rad;
const vt=mb.pushVert(cx,topY,cz,nx,0.45,nz,r,g,b,0.5,1);
const v0=mb.pushVert(x0,cy,z0,Math.cos(a0),0.15,Math.sin(a0),r,g,b,0,0.5);
const v1=mb.pushVert(x1,cy,z1,Math.cos(a1),0.15,Math.sin(a1),r,g,b,1,0.5);
mb.idxPush(vt,v1,v0);
const vb=mb.pushVert(cx,botY,cz,nx,-0.45,nz,r,g,b,0.5,0);
const v2=mb.pushVert(x0,cy,z0,Math.cos(a0),-0.15,Math.sin(a0),r,g,b,0,0.5);
const v3=mb.pushVert(x1,cy,z1,Math.cos(a1),-0.15,Math.sin(a1),r,g,b,1,0.5);
mb.idxPush(vb,v2,v3);
}
}
export function addRamp(mb,cx,yBase,cz,sx,sy,sz,color,yaw=0){
const hx=sx*0.5,hz=sz*0.5;
const ca=Math.cos(yaw),sa=Math.sin(yaw);
const xf=(x,y,z)=>[cx+x*ca-z*sa,yBase+y,cz+x*sa+z*ca];
const rn=(nx,ny,nz)=>[nx*ca-nz*sa,ny,nx*sa+nz*ca];
const[r,g,b]=color;
const sLen=Math.hypot(sy,sz);
const[snx,sny,snz]=rn(0,sz/sLen,-sy/sLen);
const t0=mb.pushVert(...xf(-hx,0,-hz),snx,sny,snz,r,g,b,0,0);
const t1=mb.pushVert(...xf(hx,0,-hz),snx,sny,snz,r,g,b,1,0);
const t2=mb.pushVert(...xf(hx,sy,hz),snx,sny,snz,r,g,b,1,1);
const t3=mb.pushVert(...xf(-hx,sy,hz),snx,sny,snz,r,g,b,0,1);
mb.addQuad(t0,t1,t2,t3);
const[bnx,bny,bnz]=rn(0,0,1);
const b0=mb.pushVert(...xf(-hx,0,hz),bnx,bny,bnz,r,g,b,0,0);
const b1=mb.pushVert(...xf(hx,0,hz),bnx,bny,bnz,r,g,b,1,0);
const b2=mb.pushVert(...xf(hx,sy,hz),bnx,bny,bnz,r,g,b,1,1);
const b3=mb.pushVert(...xf(-hx,sy,hz),bnx,bny,bnz,r,g,b,0,1);
mb.addQuad(b0,b1,b2,b3);
const[lnx,lny,lnz]=rn(-1,0,0);
const l0=mb.pushVert(...xf(-hx,0,-hz),lnx,lny,lnz,r,g,b,0,0);
const l1=mb.pushVert(...xf(-hx,0,hz),lnx,lny,lnz,r,g,b,1,0);
const l2=mb.pushVert(...xf(-hx,sy,hz),lnx,lny,lnz,r,g,b,1,1);
mb.idxPush(l0,l1,l2);
const[rnx,rny,rnz]=rn(1,0,0);
const r0=mb.pushVert(...xf(hx,0,-hz),rnx,rny,rnz,r,g,b,0,0);
const r1=mb.pushVert(...xf(hx,sy,hz),rnx,rny,rnz,r,g,b,1,1);
const r2=mb.pushVert(...xf(hx,0,hz),rnx,rny,rnz,r,g,b,1,0);
mb.idxPush(r0,r1,r2);
}
export function addTree(mb,x,y,z,scale=1.0,style="cypress",seed=0){
const trunkH=(style==="pine"?1.85:style==="blossom"?2.15:1.55)*scale;
const trunkCol=matMatte(0.30,0.20,0.14);
addTaperedCylinder(mb,x,y-0.12,z,0.30*scale,0.19*scale,0.45*scale,trunkCol,7,false);
addTaperedCylinder(mb,x,y+0.30*scale,z,0.19*scale,0.10*scale,trunkH,trunkCol,7,false);
const jx=((seed%5)-2)*0.08*scale;
const jz=(((seed*3)%5)-2)*0.08*scale;
if(style==="cypress"){
const c1=matMatte(0.11,0.30,0.17);
const c2=matMatte(0.16,0.40,0.21);
const c3=matMatte(0.22,0.49,0.25);
const c4=matMatte(0.28,0.56,0.29);
mb.addSphere(x+jx,y+trunkH+0.65*scale,z+jz,0.82*scale,1.05*scale,0.82*scale,c1,9,7);
mb.addSphere(x-jx*0.6,y+trunkH+1.65*scale,z+jz*0.5,0.68*scale,1.15*scale,0.68*scale,c2,9,7);
mb.addSphere(x+jx*0.4,y+trunkH+2.65*scale,z-jz*0.5,0.50*scale,1.05*scale,0.50*scale,c3,8,6);
mb.addCone(x,y+trunkH+3.65*scale,z,0.34*scale,1.25*scale,c4,8);
}else if(style==="pine"){
const c1=matMatte(0.09,0.24,0.20);
const c2=matMatte(0.13,0.33,0.25);
const c3=matMatte(0.18,0.41,0.30);
mb.addCone(x,y+trunkH+0.45*scale,z,1.45*scale,1.55*scale,c1,10);
mb.addCone(x+jx*0.5,y+trunkH+1.25*scale,z-jz*0.5,1.15*scale,1.50*scale,c2,10);
mb.addCone(x-jx*0.4,y+trunkH+2.05*scale,z+jz*0.4,0.82*scale,1.40*scale,c2,9);
mb.addCone(x,y+trunkH+2.85*scale,z,0.46*scale,1.25*scale,c3,8);
}else if(style==="blossom"){
const f1=matMatte(0.18,0.46,0.26);
const f2=matEmissive(0.92,0.54,0.64);
const f3=matMatte(0.24,0.56,0.31);
mb.addSphere(x,y+trunkH+0.85*scale,z,1.32*scale,0.92*scale,1.32*scale,f1,10,7);
mb.addSphere(x+0.72*scale,y+trunkH+1.25*scale,z+0.42*scale,0.88*scale,0.74*scale,0.88*scale,f2,9,6);
mb.addSphere(x-0.62*scale,y+trunkH+1.12*scale,z-0.48*scale,0.95*scale,0.78*scale,0.95*scale,f3,9,6);
mb.addSphere(x-0.15*scale,y+trunkH+1.65*scale,z+0.25*scale,0.72*scale,0.62*scale,0.72*scale,f2,8,6);
}else{
const f1=matMatte(0.14,0.38,0.20);
const f2=matMatte(0.22,0.50,0.25);
const f3=matMatte(0.28,0.58,0.29);
mb.addSphere(x,y+trunkH+0.75*scale,z,1.30*scale,0.88*scale,1.30*scale,f1,10,7);
mb.addSphere(x+0.55*scale+jx,y+trunkH+1.25*scale,z-0.35*scale,0.95*scale,0.75*scale,0.95*scale,f2,9,6);
mb.addSphere(x-0.45*scale,y+trunkH+1.48*scale,z+0.38*scale,0.85*scale,0.72*scale,0.85*scale,f3,8,6);
}
}
export function addWaterPlane(mb,cx,yLevel,cz,spanX,spanZ,segs,colorRgb){
const[r,g,b]=matWater(colorRgb[0],colorRgb[1],colorRgb[2]);
const stride=segs+1;
const base=mb.vertCount();
for(let j=0;j<=segs;j++){
for(let i=0;i<=segs;i++){
const u=i/segs,v=j/segs;
const px=cx+(u-0.5)*spanX;
const pz=cz+(v-0.5)*spanZ;
mb.pushVert(px,yLevel,pz,0,1,0,r,g,b,u*6,v*6);
}
}
for(let j=0;j<segs;j++){
for(let i=0;i<segs;i++){
const a=base+j*stride+i;
mb.addQuad(a,a+stride,a+stride+1,a+1);
}
}
}
export function addSailboat(mb,x,y,z,yaw,timeSec,phase=0){
const bob=Math.sin(timeSec*1.8+phase)*0.08;
const roll=Math.sin(timeSec*1.3+phase)*0.06;
const ca=Math.cos(yaw),sa=Math.sin(yaw);
const cr=Math.cos(roll),sr=Math.sin(roll);
const hullCol=matMatte(0.48,0.28,0.16);
const deckCol=matMatte(0.68,0.52,0.34);
const trimCol=matMetal(0.88,0.70,0.30);
const sailCol=matMatte(0.96,0.93,0.85);
const jibCol=matMatte(0.94,0.86,0.74);
const lampCol=matEmissive(0.98,0.80,0.36);
const toW=(lx,ly,lz)=>{
const rx=lx*cr-ly*sr;
const ry=lx*sr+ly*cr;
return[x+rx*ca+lz*sa,y+bob+ry,z-rx*sa+lz*ca];
};
const nW=(nx,ny,nz)=>{
const rx=nx*cr-ny*sr;
const ry=nx*sr+ny*cr;
return[rx*ca+nz*sa,ry,-rx*sa+nz*ca];
};
const hullSections=[
[-1.30,0.34,0.42,0.04,0.42],
[-0.55,0.56,0.46,-0.04,0.38],
[0.45,0.52,0.48,-0.02,0.40],
[1.25,0.24,0.52,0.06,0.48],
[1.75,0.02,0.62,0.18,0.60],
];
const[hr,hg,hb]=hullCol;
const[dr,dg,db]=deckCol;
for(let s=0;s<hullSections.length-1;s++){
const[z0,w0,top0,bot0]=hullSections[s];
const[z1,w1,top1,bot1]=hullSections[s+1];
for(const side of[-1,1]){
const a=mb.pushVert(...toW(side*w0,top0,z0),...nW(side*0.9,0.25,0),hr,hg,hb);
const b=mb.pushVert(...toW(side*w1,top1,z1),...nW(side*0.9,0.25,0),hr,hg,hb);
const c=mb.pushVert(...toW(side*w1*0.55,bot1,z1),...nW(side*0.7,-0.6,0),hr,hg,hb);
const d=mb.pushVert(...toW(side*w0*0.55,bot0,z0),...nW(side*0.7,-0.6,0),hr,hg,hb);
if(side>0)mb.addQuad(a,b,c,d);else mb.addQuad(d,c,b,a);
}
const d0=mb.pushVert(...toW(-w0,top0,z0),...nW(0,1,0),dr,dg,db);
const d1=mb.pushVert(...toW(w0,top0,z0),...nW(0,1,0),dr,dg,db);
const d2=mb.pushVert(...toW(w1,top1,z1),...nW(0,1,0),dr,dg,db);
const d3=mb.pushVert(...toW(-w1,top1,z1),...nW(0,1,0),dr,dg,db);
mb.addQuad(d0,d1,d2,d3);
}
mb.addBox(...toW(0,0.52,-0.35),0.58,0.22,0.85,trimCol,yaw);
addTaperedCylinder(mb,x,y+bob+0.42,z,0.06,0.032,3.1,matMatte(0.36,0.24,0.14),7,false);
const billow=0.28+Math.sin(timeSec*2.4+phase)*0.10;
const[sr0,sg0,sb0]=sailCol;
const mHead=toW(0,3.40,0.05);
const mTack=toW(0,0.88,0.05);
const mClew=toW(billow*0.4,0.85,-1.45);
const mBelly=toW(billow,1.95,-0.52);
const sn=nW(0.95,0.12,-0.25);
const vH=mb.pushVert(...mHead,...sn,sr0,sg0,sb0);
const vT=mb.pushVert(...mTack,...sn,sr0,sg0,sb0);
const vC=mb.pushVert(...mClew,...sn,sr0,sg0,sb0);
const vB=mb.pushVert(...mBelly,...sn,sr0,sg0,sb0);
mb.idxPush(vH,vT,vB,vT,vC,vB,vC,vH,vB);
mb.idxPush(vB,vT,vH,vB,vC,vT,vB,vH,vC);
const[jr,jg,jb]=jibCol;
const jHead=toW(0,3.05,0.08);
const jTack=toW(0,0.72,1.68);
const jClew=toW(billow*0.75,0.96,0.22);
const jv0=mb.pushVert(...jHead,...sn,jr,jg,jb);
const jv1=mb.pushVert(...jTack,...sn,jr,jg,jb);
const jv2=mb.pushVert(...jClew,...sn,jr,jg,jb);
mb.idxPush(jv0,jv1,jv2,jv2,jv1,jv0);
mb.addSphere(...toW(0,0.78,-1.25),0.11,0.14,0.11,lampCol,7,6);
}
export function addSentinelDrone(mb,x,y,z,yaw,timeSec,accentCol,coreCol){
const pulse=1.0+Math.sin(timeSec*4.5)*0.10;
mb.addSphere(x,y,z,0.36,0.28,0.42,matMetal(0.24,0.28,0.36),10,8);
mb.addSphere(x,y,z,0.20*pulse,0.20*pulse,0.22*pulse,coreCol,9,7);
addTorus(mb,x,y,z,0.64,0.055,accentCol,18,6,Math.sin(timeSec*1.7)*0.55,Math.cos(timeSec*1.3)*0.45,timeSec*1.9);
addTorus(mb,x,y,z,0.48,0.04,coreCol,14,5,-Math.cos(timeSec*2.1)*0.6,Math.sin(timeSec*1.6)*0.5,-timeSec*2.6);
const ca=Math.cos(yaw),sa=Math.sin(yaw);
mb.addBox(x+ca*0.58,y+0.06,z-sa*0.58,0.48,0.05,0.22,accentCol,yaw);
mb.addBox(x-ca*0.58,y+0.06,z+sa*0.58,0.48,0.05,0.22,accentCol,yaw);
}
export function addSeabird(mb,x,y,z,yaw,flapPhase,color){
const[r,g,b]=color;
const fx=Math.sin(yaw),fz=Math.cos(yaw);
const rx=Math.cos(yaw),rz=-Math.sin(yaw);
const wingLift=Math.sin(flapPhase)*0.34;
mb.addBox(x,y,z,0.12,0.09,0.42,color,yaw);
const c0=mb.pushVert(x+fx*0.12,y,z+fz*0.12,0,1,0,r,g,b,0,0);
const c1=mb.pushVert(x-fx*0.14,y,z-fz*0.14,0,1,0,r,g,b,0,1);
const wL=mb.pushVert(x+rx*0.68,y+wingLift,z+rz*0.68,0,1,0,r,g,b,1,0.5);
const wR=mb.pushVert(x-rx*0.68,y+wingLift,z-rz*0.68,0,1,0,r,g,b,1,0.5);
mb.idxPush(c0,c1,wL,c1,c0,wL);
mb.idxPush(c1,c0,wR,c0,c1,wR);
}
export const WORLD_PACKS=[
{
idx:0,
slug:"sunspire-regatta",
title:"Sunspire Harbor Regatta",
seed:7,
sky:[0.24,0.52,0.78],
fog:[0.58,0.72,0.80],
anchor:[0.0,2.8,0.0],
dist:19.5,
npcs:[
{
id:"harbor-pilot",
name:"Captain Soren",
style:"harbor-pilot",
directive:"Patrol perimeter",
directiveIdx:0,
defaultGesture:"spyglass",
waypoints:[[-4.8,5.2],[4.2,5.4],[5.8,-1.8],[-3.8,-3.5]],
},
{
id:"wind-warden",
name:"Engineer Talia",
style:"wind-warden",
directive:"Inspect beacon",
directiveIdx:1,
defaultGesture:"inspect",
waypoints:[[-6.0,2.5],[-2.5,6.2],[2.2,6.0],[-5.2,4.4]],
},
],
},
{
idx:1,
slug:"meridian-observatory",
title:"Meridian Celestial Observatory",
seed:256,
sky:[0.08,0.14,0.34],
fog:[0.20,0.28,0.48],
anchor:[0.0,3.6,0.0],
dist:20.0,
npcs:[
{
id:"astronomer-lyra",
name:"Astronomer Lyra",
style:"astronomer",
directive:"Inspect beacon",
directiveIdx:1,
defaultGesture:"sky",
waypoints:[[0.0,6.2],[6.0,2.2],[4.8,-5.0],[-5.4,-3.6]],
},
],
},
{
idx:2,
slug:"glasshouse-chronicle",
title:"Glasshouse Botanical Chronicle",
seed:108,
sky:[0.24,0.50,0.46],
fog:[0.48,0.64,0.56],
anchor:[0.0,3.4,0.0],
dist:19.5,
npcs:[
{
id:"archivist-rowan",
name:"Archivist Rowan",
style:"archivist",
directive:"Patrol perimeter",
directiveIdx:0,
defaultGesture:"inspect",
waypoints:[[-5.2,4.2],[4.8,4.6],[5.2,-4.4],[-4.8,-4.6]],
},
],
},
{
idx:3,
slug:"starfall-bastion",
title:"Starfall Bastion Arena",
seed:42,
sky:[0.16,0.16,0.28],
fog:[0.34,0.26,0.36],
anchor:[0.0,3.8,0.0],
dist:21.0,
npcs:[
{
id:"marshal-vesper",
name:"Marshal Vesper",
style:"arbiter",
directive:"Patrol perimeter",
directiveIdx:0,
defaultGesture:"salute",
waypoints:[[-6.2,6.2],[6.2,6.2],[6.2,-6.2],[-6.2,-6.2]],
},
],
},
];
export function computeTerrainHeight(stageMode,domainIdx,seedNum,x,z){
if(stageMode==="blank")return 0.0;
const r=Math.hypot(x,z);
const n=fbm2(x*0.08,z*0.08,seedNum)-0.5;
if(domainIdx===0){
const mainIsland=Math.max(0,1.0-Math.pow(r/11.2,2.6))*1.45;
const eastPen=Math.exp(-((x-8.5)*(x-8.5)+(z+4.2)*(z+4.2))/24.0)*1.55;
const northTerrace=Math.exp(-((x-2.6)*(x-2.6)+(z+9.2)*(z+9.2))/26.0)*1.65;
const westCove=Math.exp(-((x+6.5)*(x+6.5)+(z-5.0)*(z-5.0))/22.0)*1.1;
const h=-1.15+Math.max(mainIsland,eastPen,northTerrace,westCove)+n*0.45;
return r<6.2?Math.max(0.42,h*0.4+0.42):h;
}
if(domainIdx===1){
const plaza=r<9.5?0.65:0.65+(r-9.5)*0.16;
const ridge=Math.sin(x*0.11+0.4)*Math.cos(z*0.11)*1.25*Math.min(1,r/12.0);
return plaza+ridge+n*0.85;
}
if(domainIdx===2){
const streamCenter=Math.sin(z*0.16)*4.5+6.2;
const streamDist=Math.abs(x-streamCenter);
const channel=streamDist<2.8?-0.95*Math.cos((streamDist/2.8)*Math.PI*0.5):0;
const valley=0.35+Math.max(0,r-9.0)*0.11+n*0.6;
return valley+channel;
}
if(r<9.2)return 0.55;
if(r<12.5)return-0.75+Math.abs(r-10.85)*0.42;
return 0.65+(r-12.5)*0.24+n*1.15;
}
function terrainBiomeColor(domainIdx,x,y,z,ny,noiseVal){
const shade=0.90+noiseVal*0.22;
if(domainIdx===0){
if(y<-0.35)return matMatte(0.14*shade,0.30*shade,0.38*shade);
if(y<0.18)return matMatte(0.76*shade,0.68*shade,0.52*shade);
if(ny<0.84)return matMatte(0.58*shade,0.55*shade,0.48*shade);
return matMatte(0.24*shade,0.48*shade,0.28*shade);
}
if(domainIdx===1){
if(y>2.6)return matMatte(0.76*shade,0.80*shade,0.88*shade);
if(ny<0.82)return matMatte(0.18*shade,0.20*shade,0.28*shade);
return matMatte(0.24*shade,0.27*shade,0.36*shade);
}
if(domainIdx===2){
if(y<-0.25)return matMatte(0.20*shade,0.34*shade,0.26*shade);
if(ny<0.86)return matMatte(0.54*shade,0.46*shade,0.34*shade);
return matMatte(0.20*shade,0.50*shade,0.26*shade);
}
if(y<-0.45)return matEmissive(0.92,0.34,0.10);
if(ny<0.84)return matMatte(0.14*shade,0.15*shade,0.20*shade);
return matMatte(0.20*shade,0.22*shade,0.28*shade);
}
export function buildBlankStageStatic(mb){
const gridN=20;
const halfSpan=20.0;
const stride=gridN+1;
const base=mb.vertCount();
for(let j=0;j<=gridN;j++){
for(let i=0;i<=gridN;i++){
const u=i/gridN,v=j/gridN;
const x=(u*2-1)*halfSpan,z=(v*2-1)*halfSpan;
const r=Math.hypot(x,z);
const fade=Math.max(0.55,1.0-r*0.022);
const col=matMatte(0.16*fade,0.18*fade,0.22*fade);
mb.pushVert(x,0,z,0,1,0,col[0],col[1],col[2],u*10,v*10);
}
}
for(let j=0;j<gridN;j++){
for(let i=0;i<gridN;i++){
const a=base+j*stride+i;
mb.addQuad(a,a+stride,a+stride+1,a+1);
}
}
addTaperedCylinder(mb,0,0.0,0,6.4,6.0,0.14,matMatte(0.24,0.27,0.33),32,true);
addTaperedCylinder(mb,0,0.14,0,5.2,5.0,0.06,matMatte(0.28,0.31,0.38),32,true);
addTorus(mb,0,0.15,0,6.1,0.06,matMetal(0.76,0.72,0.62),36,7);
addTorus(mb,0,0.04,0,10.5,0.045,matMetal(0.42,0.48,0.58),40,6);
mb.addBox(3.2,0.21,0,6.2,0.025,0.06,matEmissive(0.92,0.34,0.28));
mb.addBox(0,0.21,3.2,0.06,0.025,6.2,matEmissive(0.24,0.72,0.96));
for(let k=0;k<4;k++){
const a=(k/4)*Math.PI*2+Math.PI*0.25;
const px=Math.cos(a)*11.2,pz=Math.sin(a)*11.2;
addTaperedCylinder(mb,px,0,pz,0.22,0.14,3.6,matMetal(0.32,0.36,0.44),10,true);
mb.addSphere(px,3.75,pz,0.24,0.24,0.24,matEmissive(0.72,0.86,0.98),8,6);
}
}
export function buildDomainWorldStatic(mb,domainIdx,seedNum,lodRank,heightFn){
const gridN=lodRank>=3?44:lodRank===2?32:20;
const halfSpan=30.0;
const stride=gridN+1;
const base=mb.vertCount();
for(let j=0;j<=gridN;j++){
for(let i=0;i<=gridN;i++){
const u=i/gridN,v=j/gridN;
const x=(u*2-1)*halfSpan,z=(v*2-1)*halfSpan;
const y=heightFn(x,z);
const hL=heightFn(x-0.45,z),hR=heightFn(x+0.45,z);
const hD=heightFn(x,z-0.45),hU=heightFn(x,z+0.45);
const nx=hL-hR,ny=0.9,nz=hD-hU;
const nl=Math.hypot(nx,ny,nz)||1;
const nVal=fbm2(x*0.22,z*0.22,seedNum+99);
const col=terrainBiomeColor(domainIdx,x,y,z,ny/nl,nVal);
mb.pushVert(x,y,z,nx/nl,ny/nl,nz/nl,col[0],col[1],col[2],u*12,v*12);
}
}
for(let j=0;j<gridN;j++){
for(let i=0;i<gridN;i++){
const a=base+j*stride+i;
mb.addQuad(a,a+stride,a+stride+1,a+1);
}
}
const limestone=matMatte(0.84,0.80,0.72);
const warmStone=matMatte(0.72,0.68,0.60);
const basalt=matMatte(0.18,0.20,0.26);
const brass=matMetal(0.90,0.72,0.30);
const steel=matMetal(0.54,0.60,0.70);
const terracotta=matMatte(0.78,0.38,0.22);
const prismCyan=matEmissive(0.28,0.88,0.98);
const warmAmber=matEmissive(0.98,0.76,0.32);
if(domainIdx===0){
addWaterPlane(mb,0,-0.32,0,240,240,lodRank>=2?32:16,[0.08,0.44,0.62]);
const h0=heightFn(0,0);
addTaperedCylinder(mb,0,h0-0.3,0,6.2,5.6,0.65,warmStone,8,true);
addTaperedCylinder(mb,0,h0+0.35,0,4.4,4.0,0.45,limestone,8,true);
addTorus(mb,0,h0+0.82,0,4.15,0.11,brass,24,7);
addTaperedCylinder(mb,0,h0+0.8,0,2.25,1.75,2.6,limestone,12,true);
addTaperedCylinder(mb,0,h0+3.4,0,1.65,1.25,4.2,limestone,12,true);
addTorus(mb,0,h0+3.4,0,1.72,0.14,brass,20,7);
addTaperedCylinder(mb,0,h0+7.5,0,2.05,2.15,0.38,warmStone,14,true);
addTorus(mb,0,h0+8.35,0,2.08,0.08,brass,24,6);
for(let k=0;k<6;k++){
const a=(k/6)*Math.PI*2;
addTaperedCylinder(mb,Math.cos(a)*1.15,h0+7.88,Math.sin(a)*1.15,0.09,0.09,2.0,brass,6,false);
}
addRibbedDome(mb,0,h0+9.85,0,1.45,1.55,6,brass,matMetal(0.24,0.62,0.56),14);
addCrystal(mb,0,h0+11.75,0,0.28,0.95,warmAmber);
for(let k=0;k<6;k++){
const a=(k/6)*Math.PI*2+0.35;
const px=Math.cos(a)*7.6,pz=Math.sin(a)*7.6;
const py=heightFn(px,pz);
if(py<0.05)continue;
mb.addBox(px,py+0.25,pz,1.1,0.5,1.1,warmStone,a);
addTaperedCylinder(mb,px,py+0.5,pz,0.36,0.30,3.6,limestone,10,true);
mb.addBox(px,py+4.2,pz,0.95,0.28,0.95,brass,a);
mb.addSphere(px,py+4.65,pz,0.28,0.34,0.28,warmAmber,8,6);
}
addArch(mb,5.4,-0.45,-2.5,5.8,2.1,0.45,2.2,limestone,-0.46,10);
mb.addSphere(3.4,1.85,-1.6,0.22,0.28,0.22,warmAmber,8,6);
mb.addSphere(7.3,1.85,-3.4,0.22,0.28,0.22,warmAmber,8,6);
addArch(mb,-1.2,-0.35,11.4,8.2,5.8,0.45,0.85,brass,0.15,14);
addTorus(mb,-1.2,5.2,11.4,2.2,0.14,brass,22,7,Math.PI*0.5,0,0.15);
addCrystal(mb,-1.2,5.2,11.4,0.42,1.1,prismCyan);
mb.addBox(-4.8,0.18,9.6,2.2,0.28,6.2,matMatte(0.44,0.30,0.18),0.12);
for(let p=-2;p<=2;p++){
addTaperedCylinder(mb,-5.8,-0.8,9.6+p*1.4,0.12,0.11,1.3,matMatte(0.32,0.22,0.14),6,false);
addTaperedCylinder(mb,-3.8,-0.8,9.6+p*1.4,0.12,0.11,1.3,matMatte(0.32,0.22,0.14),6,false);
}
const trees=[
[-6.8,-4.6,1.1,"cypress"],[-8.2,1.8,0.95,"cypress"],[-4.2,-7.8,1.15,"pine"],
[2.6,-10.4,1.2,"cypress"],[8.8,-5.8,1.0,"pine"],[6.8,3.8,0.95,"cypress"],
[-7.4,5.4,1.05,"canopy"],[10.4,-2.6,0.9,"cypress"],
];
trees.forEach(([tx,tz,sc,st],idx)=>{
const ty=heightFn(tx,tz);
if(ty>0.05)addTree(mb,tx,ty,tz,sc,st,idx);
});
}else if(domainIdx===1){
addWaterPlane(mb,0,0.52,0,15.5,15.5,16,[0.12,0.20,0.38]);
const h0=heightFn(0,0);
addTaperedCylinder(mb,0,h0-0.1,0,5.2,4.8,1.1,basalt,16,true);
addTorus(mb,0,h0+1.02,0,4.9,0.12,brass,28,7);
addTaperedCylinder(mb,0,h0+1.0,0,3.8,3.6,2.8,basalt,16,true);
addRibbedDome(mb,0,h0+3.8,0,3.7,3.4,8,brass,matMetal(0.20,0.26,0.42),18);
addCrystal(mb,0,h0+7.6,0,0.65,1.4,prismCyan);
for(let k=0;k<4;k++){
const a=(k/4)*Math.PI*2;
mb.addBox(Math.cos(a)*6.8,0.72,Math.sin(a)*6.8,5.2,0.32,1.8,warmStone,a);
}
for(let k=0;k<8;k++){
const a=(k/8)*Math.PI*2+0.39;
const px=Math.cos(a)*10.6,pz=Math.sin(a)*10.6;
const py=heightFn(px,pz);
addTaperedCylinder(mb,px,py-0.2,pz,0.72,0.34,5.4,basalt,4,true);
addTorus(mb,px,py+3.6,pz,0.56,0.08,brass,12,5);
addCrystal(mb,px,py+5.75,pz,0.28,0.85,prismCyan);
}
for(let k=0;k<10;k++){
const a=(k/10)*Math.PI*2+0.2;
const rad=14.5+(k%3)*2.2;
const tx=Math.cos(a)*rad,tz=Math.sin(a)*rad;
addTree(mb,tx,heightFn(tx,tz),tz,1.15,"pine",k);
}
}else if(domainIdx===2){
buildBotanicalGlasshouseStatic(mb,heightFn,{limestone,brass,terracotta});
}else{
buildStarfallBastionStatic(mb,heightFn,{basalt,steel,prismCyan,warmAmber});
}
}
