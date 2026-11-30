// Pure-Omega Extended Worlds (Worlds 2 & 3), Dynamic Animated Mechanisms & Studio Primitives.
import{matEmissive,matMatte,matMetal}from"./omega-rig-anim.mjs";
import{
addArch,
addCrystal,
addRamp,
addRibbedDome,
addSailboat,
addSeabird,
addTaperedCylinder,
addTorus,
addTree,
addWaterPlane,
}from"./omega-worlds.mjs";
export function buildBotanicalGlasshouseStatic(mb,heightFn,palette){
const{limestone,brass,terracotta}=palette;
addWaterPlane(mb,6.2,-0.08,0,9.0,56.0,20,[0.14,0.56,0.52]);
const h0=heightFn(0,0);
addTaperedCylinder(mb,0,h0-0.1,0,5.8,5.4,0.8,limestone,16,true);
addTaperedCylinder(mb,0,h0+0.7,0,4.9,4.9,2.8,matMetal(0.26,0.44,0.42),16,false);
addRibbedDome(mb,0,h0+3.5,0,4.9,4.4,10,brass,matEmissive(0.32,0.68,0.62),18);
addTaperedCylinder(mb,-7.2,heightFn(-7.2,3.8),3.8,2.2,1.6,1.4,terracotta,8,true);
addCrystal(mb,-7.2,heightFn(-7.2,3.8)+2.35,3.8,0.52,1.45,matEmissive(0.34,0.94,0.58));
for(let k=-1;k<=1;k++){
addArch(mb,6.2,-0.4,k*6.8,6.2,4.6,0.55,1.5,limestone,Math.PI*0.5,10);
}
addWaterPlane(mb,6.2,4.35,0,1.1,20.5,10,[0.18,0.72,0.76]);
const grove=[
[-8.5,-5.5,1.2,"blossom"],[-10.2,2.4,1.15,"canopy"],[-6.4,8.8,1.1,"blossom"],
[-1.5,-9.8,1.25,"canopy"],[2.8,9.6,1.1,"blossom"],[12.4,-4.5,1.2,"canopy"],
[11.8,6.2,1.15,"blossom"],[-11.5,-1.2,1.05,"cypress"],
];
grove.forEach(([tx,tz,sc,st],idx)=>addTree(mb,tx,heightFn(tx,tz),tz,sc,st,idx));
}
export function buildStarfallBastionStatic(mb,heightFn,palette){
const{basalt,steel,prismCyan,warmAmber}=palette;
addWaterPlane(mb,0,-0.45,0,28,28,16,[0.12,0.22,0.34]);
const h0=heightFn(0,0);
addTaperedCylinder(mb,0,h0-0.2,0,8.8,8.4,0.45,basalt,8,true);
addTorus(mb,0,h0+0.28,0,8.4,0.14,steel,24,6);
for(let k=0;k<3;k++){
const a=(k/3)*Math.PI*2;
mb.addBox(Math.cos(a)*1.15,h0+4.8,Math.sin(a)*1.15,0.95,9.2,1.45,basalt,a);
mb.addBox(Math.cos(a)*1.55,h0+4.8,Math.sin(a)*1.55,0.28,8.8,0.42,steel,a);
}
addCrystal(mb,0,h0+5.2,0,0.72,4.8,prismCyan);
for(let k=0;k<4;k++){
const a=(k/4)*Math.PI*2;
const bx=Math.cos(a)*5.6,bz=Math.sin(a)*5.6;
mb.addBox(bx,h0+0.85,bz,3.2,1.2,0.55,steel,a+Math.PI*0.5);
mb.addBox(bx,h0+1.52,bz,2.8,0.14,0.22,warmAmber,a+Math.PI*0.5);
mb.addBox(Math.cos(a)*10.8,h0+0.15,Math.sin(a)*10.8,4.4,0.35,2.6,steel,a);
}
for(let k=0;k<4;k++){
const a=(k/4)*Math.PI*2+Math.PI*0.25;
const px=Math.cos(a)*13.6,pz=Math.sin(a)*13.6;
const py=heightFn(px,pz);
addTaperedCylinder(mb,px,py-0.3,pz,1.1,0.75,6.5,basalt,6,true);
addTorus(mb,px,py+4.6,pz,1.15,0.12,prismCyan,16,6);
addCrystal(mb,px,py+7.1,pz,0.52,1.4,warmAmber);
}
}
export function emitWorldDynamicMechanisms(mb,stageMode,domainIdx,timeSec,heightFn){
const brass=matMetal(0.92,0.74,0.30);
const prismCyan=matEmissive(0.28,0.90,0.98);
const warmAmber=matEmissive(0.98,0.78,0.34);
if(stageMode==="blank"){
addTorus(mb,0,2.6+Math.sin(timeSec*1.4)*0.08,0,2.2,0.03,brass,24,5,Math.sin(timeSec*0.6)*0.12,Math.cos(timeSec*0.5)*0.12,timeSec*0.4);
return;
}
if(domainIdx===0){
const h0=heightFn(0,0);
const lensY=h0+8.85;
addTorus(mb,0,lensY,0,0.78,0.14,warmAmber,16,6,Math.PI*0.5,0,timeSec*1.35);
addCrystal(mb,0,lensY,0,0.48,1.05,warmAmber);
const ba=timeSec*1.35;
mb.addBox(Math.cos(ba)*1.6,lensY,Math.sin(ba)*1.6,2.2,0.16,0.16,warmAmber,-ba);
mb.addBox(-Math.cos(ba)*1.6,lensY,-Math.sin(ba)*1.6,2.2,0.16,0.16,warmAmber,-ba);
addSailboat(mb,-11.5,-0.32,8.4,0.4+Math.sin(timeSec*0.3)*0.08,timeSec,0.0);
addSailboat(mb,11.2,-0.32,7.6,-0.85+Math.cos(timeSec*0.25)*0.08,timeSec,2.1);
addSailboat(mb,-8.8,-0.32,-12.4,1.9+Math.sin(timeSec*0.22)*0.08,timeSec,4.2);
for(let k=0;k<4;k++){
const ang=timeSec*(0.38+k*0.04)+k*1.57;
const rad=7.5+(k%2)*3.8;
const bx=Math.cos(ang)*rad,bz=Math.sin(ang)*rad;
const by=8.8+k*1.1+Math.sin(timeSec*1.6+k)*0.65;
addSeabird(mb,bx,by,bz,-ang,timeSec*7.5+k*1.7,matMatte(0.95,0.94,0.90));
}
}else if(domainIdx===1){
const cy=heightFn(0,0)+9.2;
addTorus(mb,0,cy,0,4.2,0.11,brass,28,6,0.42,0.2,timeSec*0.45);
addTorus(mb,0,cy,0,3.1,0.09,brass,24,6,-0.65+timeSec*0.35,0.3,-timeSec*0.6);
addTorus(mb,0,cy,0,2.0,0.08,prismCyan,20,5,0.9,timeSec*0.55,timeSec*0.85);
for(let k=0;k<3;k++){
const a=timeSec*(0.7+k*0.35)+k*2.1;
const rad=2.0+k*1.1;
mb.addSphere(Math.cos(a)*rad,cy+Math.sin(a*1.5)*0.6,Math.sin(a)*rad,0.24,0.24,0.24,k===1?warmAmber:prismCyan,8,6);
}
}else if(domainIdx===2){
addTorus(mb,4.9,1.5,0,1.45,0.12,brass,20,6,0,Math.PI*0.5,0);
for(let k=0;k<6;k++){
const a=timeSec*1.1+(k/6)*Math.PI*2;
mb.addBox(4.9,1.5+Math.sin(a)*1.35,Math.cos(a)*1.35,0.55,0.16,0.28,matMatte(0.48,0.32,0.18),0);
}
for(let k=0;k<10;k++){
const a=timeSec*0.45+k*0.63;
const rad=4.2+(k%4)*2.1;
const fx=Math.cos(a)*rad,fz=Math.sin(a*1.2)*rad;
const fy=heightFn(fx,fz)+1.3+Math.sin(timeSec*2.3+k*1.4)*0.55;
mb.addSphere(fx,fy,fz,0.09,0.09,0.09,warmAmber,6,5);
}
}else{
const h0=heightFn(0,0);
for(let k=0;k<3;k++){
const phase=((timeSec*0.45+k/3)%1.0);
const ry=h0+1.4+phase*7.6;
const rad=2.4-phase*0.85;
addTorus(mb,0,ry,0,rad,0.09,k===1?warmAmber:prismCyan,20,5,0,0,timeSec*(1.2+k*0.4));
}
for(let k=0;k<8;k++){
const p=(timeSec*0.35+k*0.125)%1.0;
const a=k*0.785+timeSec*0.3;
const ex=Math.cos(a)*10.6,ez=Math.sin(a)*10.6;
mb.addSphere(ex,-0.3+p*6.5,ez,0.10,0.10,0.10,warmAmber,6,5);
}
}
}
export function emitStudioPrimitive(mb,obj){
const[x,y,z]=obj.pos||[0,0,0];
const[sx,sy,sz]=obj.scale||[1.5,1.5,1.5];
const colRgb=obj.color||[0.86,0.34,0.16];
const yaw=(obj.yawMilli||0)/1000;
const k=obj.primKind|0;
if(k===1){
mb.addBox(x,y+sy*0.3,z,sx,sy*0.6,sz,colRgb,yaw);
mb.addBox(x,y+sy*0.8,z,sx*0.84,sy*0.4,sz*0.84,colRgb,yaw);
}else if(k===2){
mb.addBox(x,y+sy*0.08,z,sx*0.95,sy*0.16,sz*0.95,colRgb,yaw);
addTaperedCylinder(mb,x,y+sy*0.16,z,Math.max(sx,sz)*0.38,Math.max(sx,sz)*0.31,sy*0.68,colRgb,14,true);
mb.addBox(x,y+sy*0.92,z,sx*0.92,sy*0.16,sz*0.92,colRgb,yaw);
}else if(k===3){
addRamp(mb,x,y,z,sx,sy,sz,colRgb,yaw);
}else if(k===4){
const r=Math.max(sx,sy,sz)*0.42;
addCrystal(mb,x,y+r+0.25,z,r*0.88,r*1.85,colRgb);
addTorus(mb,x,y+r+0.25,z,r*1.12,r*0.09,matMetal(0.88,0.72,0.32),18,6,0.45,0.2,yaw);
}else{
mb.addBox(x,y+sy*0.5,z,sx,sy,sz,colRgb,yaw);
mb.addBox(x,y+sy+0.03,z,sx*0.88,0.06,sz*0.88,matMetal(0.74,0.70,0.62),yaw);
}
}
