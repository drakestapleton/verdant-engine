// Pure-Omega Articulated 22-Joint Skeletal Character/NPC Rig, 2-Bone Foot IK,
const decoder=new TextDecoder();
export const HUMANOID_JOINT_NAMES=[
"root","pelvis","spine_lower","spine_upper","neck","head",
"clavicle_L","shoulder_L","elbow_L","wrist_L",
"clavicle_R","shoulder_R","elbow_R","wrist_R",
"hip_L","knee_L","ankle_L","toe_L",
"hip_R","knee_R","ankle_R","toe_R",
];
export const matMatte=(r,g,b)=>[Math.min(0.99,Math.max(0.01,r)),g,b];
export const matWater=(r,g,b)=>[1.0+Math.min(0.99,Math.max(0.01,r)),g,b];
export const matMetal=(r,g,b)=>[2.0+Math.min(0.99,Math.max(0.01,r)),g,b];
export const matEmissive=(r,g,b)=>[3.0+Math.min(0.99,Math.max(0.01,r)),g,b];
export const CHARACTER_STYLES={
explorer:{
coat:matMatte(0.16,0.44,0.72),
trousers:matMatte(0.14,0.19,0.27),
accent:matMetal(0.86,0.68,0.30),
boots:matMatte(0.22,0.16,0.12),
skin:matMatte(0.88,0.74,0.62),
helmet:matMetal(0.24,0.34,0.48),
emissive:matEmissive(0.22,0.88,0.96),
cape:matMatte(0.82,0.32,0.18),
hasCape:true,
hasPack:true,
},
"harbor-pilot":{
coat:matMatte(0.12,0.24,0.46),
trousers:matMatte(0.16,0.18,0.24),
accent:matMetal(0.92,0.74,0.32),
boots:matMatte(0.18,0.13,0.10),
skin:matMatte(0.84,0.68,0.56),
helmet:matMatte(0.10,0.18,0.34),
emissive:matEmissive(0.96,0.78,0.34),
cape:matMatte(0.16,0.34,0.58),
hasCape:true,
hasPack:false,
},
"wind-warden":{
coat:matMatte(0.74,0.34,0.20),
trousers:matMatte(0.22,0.20,0.18),
accent:matMetal(0.88,0.64,0.28),
boots:matMatte(0.24,0.17,0.12),
skin:matMatte(0.86,0.72,0.60),
helmet:matMetal(0.76,0.52,0.26),
emissive:matEmissive(0.32,0.92,0.68),
cape:matMatte(0.62,0.26,0.16),
hasCape:false,
hasPack:true,
},
astronomer:{
coat:matMatte(0.18,0.16,0.42),
trousers:matMatte(0.12,0.12,0.24),
accent:matMetal(0.92,0.76,0.36),
boots:matMatte(0.15,0.14,0.22),
skin:matMatte(0.88,0.76,0.66),
helmet:matMetal(0.84,0.68,0.32),
emissive:matEmissive(0.54,0.82,0.98),
cape:matMatte(0.24,0.20,0.52),
hasCape:true,
hasPack:false,
},
archivist:{
coat:matMatte(0.18,0.46,0.30),
trousers:matMatte(0.26,0.22,0.16),
accent:matMetal(0.82,0.62,0.30),
boots:matMatte(0.28,0.19,0.13),
skin:matMatte(0.86,0.72,0.60),
helmet:matMatte(0.64,0.36,0.22),
emissive:matEmissive(0.94,0.84,0.36),
cape:matMatte(0.22,0.52,0.34),
hasCape:true,
hasPack:true,
},
arbiter:{
coat:matMetal(0.26,0.30,0.38),
trousers:matMatte(0.14,0.16,0.22),
accent:matMetal(0.76,0.80,0.88),
boots:matMetal(0.22,0.24,0.30),
skin:matMatte(0.80,0.68,0.58),
helmet:matMetal(0.20,0.24,0.32),
emissive:matEmissive(0.96,0.42,0.24),
cape:matMatte(0.56,0.14,0.18),
hasCape:true,
hasPack:true,
},
};
function solveTwoBoneIK(hip,target,len1,len2,poleDir){
const dx=target[0]-hip[0];
const dy=target[1]-hip[1];
const dz=target[2]-hip[2];
const rawDist=Math.hypot(dx,dy,dz)||1e-4;
const maxReach=(len1+len2)*0.992;
const minReach=Math.abs(len1-len2)+0.04;
const dist=Math.max(minReach,Math.min(maxReach,rawDist));
const ux=dx/rawDist,uy=dy/rawDist,uz=dz/rawDist;
const cosA=Math.max(-1,Math.min(1,(len1*len1+dist*dist-len2*len2)/(2*len1*dist)));
const sinA=Math.sqrt(Math.max(0,1-cosA*cosA));
const pd=poleDir[0]*ux+poleDir[1]*uy+poleDir[2]*uz;
let px=poleDir[0]-pd*ux;
let py=poleDir[1]-pd*uy;
let pz=poleDir[2]-pd*uz;
const pl=Math.hypot(px,py,pz)||1;
px/=pl;py/=pl;pz/=pl;
const knee=[
hip[0]+(ux*cosA+px*sinA)*len1,
hip[1]+(uy*cosA+py*sinA)*len1,
hip[2]+(uz*cosA+pz*sinA)*len1,
];
const ankle=[
hip[0]+ux*dist,
hip[1]+uy*dist,
hip[2]+uz*dist,
];
return{knee,ankle};
}
export function evaluateHumanoid22Pose({
x,
z,
groundY,
yaw=0,
speed=0,
vy=0,
airborne=false,
timeSec=0,
phaseOffset=0,
gesture="idle",
terrainHeightFn=null,
lookYawOffset=0,
scale=1.0,
}){
const s=scale;
const fx=Math.sin(yaw),fz=Math.cos(yaw);
const rx=Math.cos(yaw),rz=-Math.sin(yaw);
const moveFactor=Math.min(1.0,speed/3.6);
const sprintFactor=Math.max(0,Math.min(1.0,(speed-4.5)/4.0));
const strideFreq=3.2+speed*1.15;
const phase=timeSec*strideFreq+phaseOffset;
const breath=Math.sin(timeSec*2.1+phaseOffset)*0.018*s;
const bob=airborne?0.06*s:(Math.abs(Math.sin(phase))*0.065*moveFactor+breath*0.6)*s;
const sway=Math.sin(phase)*0.042*moveFactor*s;
const leanFwd=(moveFactor*0.14+sprintFactor*0.10+(airborne?0.08:0))*s;
const twist=Math.sin(phase)*0.24*moveFactor;
const toWorld=(lx,ly,lz)=>[
x+rx*lx+fx*lz,
groundY+ly,
z+rz*lx+fz*lz,
];
const root=[x,groundY,z];
const pelvis=toWorld(sway,0.94*s+bob,0);
const spineLower=toWorld(sway*0.6,1.16*s+bob,leanFwd*0.35);
const spineUpper=toWorld(sway*0.2,1.44*s+bob+breath,leanFwd*0.85);
const neck=toWorld(0,1.58*s+bob+breath,leanFwd*1.05);
const headScan=Math.sin(timeSec*0.85+phaseOffset*1.7)*0.28*(1-moveFactor*0.7)+lookYawOffset;
const headPitch=gesture==="inspect"?-0.18:gesture==="sky"?0.28:Math.sin(timeSec*1.3+phaseOffset)*0.05;
const head=[
neck[0]+(fx*Math.cos(headScan)+rx*Math.sin(headScan))*0.04*s,
neck[1]+(0.16+headPitch*0.06)*s,
neck[2]+(fz*Math.cos(headScan)+rz*Math.sin(headScan))*0.04*s,
];
const armTwistX=Math.cos(twist),armTwistZ=Math.sin(twist);
const shOffX=0.24*s;
const clavL=[spineUpper[0]+rx*(0.10*s),spineUpper[1]+0.05*s,spineUpper[2]+rz*(0.10*s)];
const clavR=[spineUpper[0]-rx*(0.10*s),spineUpper[1]+0.05*s,spineUpper[2]-rz*(0.10*s)];
const shL=[
spineUpper[0]+rx*(shOffX*armTwistX)+fx*(shOffX*armTwistZ),
spineUpper[1]+0.03*s,
spineUpper[2]+rz*(shOffX*armTwistX)+fz*(shOffX*armTwistZ),
];
const shR=[
spineUpper[0]-rx*(shOffX*armTwistX)-fx*(shOffX*armTwistZ),
spineUpper[1]+0.03*s,
spineUpper[2]-rz*(shOffX*armTwistX)-fz*(shOffX*armTwistZ),
];
const armSwingL=airborne?0.65:-Math.sin(phase)*(0.55+sprintFactor*0.35)*moveFactor;
const armSwingR=airborne?0.55:Math.sin(phase)*(0.55+sprintFactor*0.35)*moveFactor;
const evalArm=(sh,side,swing,isGestureArm)=>{
const uLen=0.30*s,fLen=0.28*s;
let sw=swing;
let out=0.06*s*side;
let bendFwd=0.14+Math.max(0,swing)*0.45+moveFactor*0.28;
if(isGestureArm&&moveFactor<0.25&&!airborne){
if(gesture==="inspect"||gesture==="spyglass"){
sw=0.95+Math.sin(timeSec*1.9+phaseOffset)*0.08;
bendFwd=0.85;
out=0.02*s*side;
}else if(gesture==="sky"){
sw=1.25+Math.sin(timeSec*1.4+phaseOffset)*0.12;
bendFwd=0.45;
}else if(gesture==="salute"){
sw=0.72+Math.sin(timeSec*2.4)*0.1;
bendFwd=0.65;
}
}
const el=[
sh[0]+rx*out+fx*(Math.sin(sw)*uLen),
sh[1]-Math.cos(sw)*uLen,
sh[2]+rz*out+fz*(Math.sin(sw)*uLen),
];
const fwAng=sw+bendFwd;
const wr=[
el[0]+rx*(out*0.3)+fx*(Math.sin(fwAng)*fLen),
el[1]-Math.cos(fwAng)*fLen,
el[2]+rz*(out*0.3)+fz*(Math.sin(fwAng)*fLen),
];
return{el,wr};
};
const armL=evalArm(shL,1,armSwingL,false);
const armR=evalArm(shR,-1,armSwingR,true);
const hipW=0.115*s;
const hipL=[pelvis[0]+rx*hipW,pelvis[1]-0.05*s,pelvis[2]+rz*hipW];
const hipR=[pelvis[0]-rx*hipW,pelvis[1]-0.05*s,pelvis[2]-rz*hipW];
const thighLen=0.45*s;
const shinLen=0.44*s;
const strideLen=(0.34+sprintFactor*0.22)*moveFactor*s;
const stepLift=(0.18+sprintFactor*0.12)*moveFactor*s;
const evalLeg=(hip,side,legPhase)=>{
const stride=airborne?(side>0?0.18:-0.14)*s:Math.sin(legPhase)*strideLen;
const lift=airborne
?(0.22+Math.max(-0.1,Math.min(0.25,vy*0.04)))*s
:Math.max(0,Math.cos(legPhase))*stepLift;
const footX=hip[0]+fx*stride+rx*(0.02*side*s);
const footZ=hip[2]+fz*stride+rz*(0.02*side*s);
const sampledG=(!airborne&&terrainHeightFn)?terrainHeightFn(footX,footZ):groundY;
const footY=sampledG+0.06*s+lift;
const pole=[fx+rx*(0.12*side),0.12,fz+rz*(0.12*side)];
const{knee,ankle}=solveTwoBoneIK(hip,[footX,footY,footZ],thighLen,shinLen,pole);
const toe=[
ankle[0]+fx*0.14*s,
Math.max(sampledG+0.02*s,ankle[1]-0.04*s),
ankle[2]+fz*0.14*s,
];
return{knee,ankle,toe};
};
const legL=evalLeg(hipL,1,phase);
const legR=evalLeg(hipR,-1,phase+Math.PI);
return{
joints:[
root,pelvis,spineLower,spineUpper,neck,head,
clavL,shL,armL.el,armL.wr,
clavR,shR,armR.el,armR.wr,
hipL,legL.knee,legL.ankle,legL.toe,
hipR,legR.knee,legR.ankle,legR.toe,
],
yaw,
fx,
fz,
rx,
rz,
headScan,
speed,
timeSec,
scale:s,
};
}
function addLimbSegment(mb,a,b,radA,radB,color,segs=7){
const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
const len=Math.hypot(dx,dy,dz);
if(len<1e-4)return;
const ux=dx/len,uy=dy/len,uz=dz/len;
const refX=Math.abs(uy)<0.9?0:1;
const refY=Math.abs(uy)<0.9?1:0;
const refZ=0;
let tx=refY*uz-refZ*uy;
let ty=refZ*ux-refX*uz;
let tz=refX*uy-refY*ux;
const tl=Math.hypot(tx,ty,tz)||1;
tx/=tl;ty/=tl;tz/=tl;
const bx=uy*tz-uz*ty;
const by=uz*tx-ux*tz;
const bz=ux*ty-uy*tx;
const[r,g,bCol]=color;
const ringA=[];
const ringB=[];
for(let i=0;i<=segs;i++){
const th=(i/segs)*Math.PI*2;
const ct=Math.cos(th),st=Math.sin(th);
const nx=tx*ct+bx*st;
const ny=ty*ct+by*st;
const nz=tz*ct+bz*st;
ringA.push(mb.pushVert(a[0]+nx*radA,a[1]+ny*radA,a[2]+nz*radA,nx,ny,nz,r,g,bCol,i/segs,0));
ringB.push(mb.pushVert(b[0]+nx*radB,b[1]+ny*radB,b[2]+nz*radB,nx,ny,nz,r,g,bCol,i/segs,1));
}
for(let i=0;i<segs;i++){
mb.addQuad(ringA[i],ringA[i+1],ringB[i+1],ringB[i]);
}
}
export function emitArticulatedCharacter(mb,pose,styleKey="explorer"){
const st=CHARACTER_STYLES[styleKey]||CHARACTER_STYLES.explorer;
const j=pose.joints;
const s=pose.scale||1.0;
const[
_root,pelvis,spineLower,spineUpper,neck,head,
_clavL,shL,elL,wrL,
_clavR,shR,elR,wrR,
hipL,kneeL,ankleL,toeL,
hipR,kneeR,ankleR,toeR,
]=j;
addLimbSegment(mb,pelvis,spineLower,0.145*s,0.155*s,st.coat,8);
addLimbSegment(mb,spineLower,spineUpper,0.16*s,0.195*s,st.coat,8);
addLimbSegment(mb,[pelvis[0],pelvis[1]+0.04*s,pelvis[2]],[pelvis[0],pelvis[1]+0.11*s,pelvis[2]],0.162*s,0.162*s,st.accent,8);
const chestCore=[
spineUpper[0]+pose.fx*0.18*s,
spineUpper[1]-0.06*s,
spineUpper[2]+pose.fz*0.18*s,
];
mb.addSphere(chestCore[0],chestCore[1],chestCore[2],0.055*s,0.055*s,0.04*s,st.emissive,8,6);
addLimbSegment(mb,spineUpper,neck,0.075*s,0.065*s,st.skin,7);
mb.addSphere(head[0],head[1],head[2],0.125*s,0.14*s,0.13*s,st.skin,10,8);
mb.addSphere(head[0],head[1]+0.045*s,head[2],0.135*s,0.11*s,0.14*s,st.helmet,10,7);
const hYaw=pose.yaw+pose.headScan;
const hfx=Math.sin(hYaw),hfz=Math.cos(hYaw);
mb.addBox(
head[0]+hfx*0.105*s,
head[1]+0.015*s,
head[2]+hfz*0.105*s,
0.16*s,
0.042*s,
0.05*s,
st.emissive,
hYaw,
);
mb.addSphere(shL[0],shL[1]+0.02*s,shL[2],0.088*s,0.075*s,0.088*s,st.accent,8,6);
mb.addSphere(shR[0],shR[1]+0.02*s,shR[2],0.088*s,0.075*s,0.088*s,st.accent,8,6);
addLimbSegment(mb,shL,elL,0.062*s,0.052*s,st.coat,7);
addLimbSegment(mb,elL,wrL,0.050*s,0.042*s,st.accent,7);
mb.addSphere(wrL[0],wrL[1],wrL[2],0.048*s,0.048*s,0.048*s,st.skin,6,5);
addLimbSegment(mb,shR,elR,0.062*s,0.052*s,st.coat,7);
addLimbSegment(mb,elR,wrR,0.050*s,0.042*s,st.accent,7);
mb.addSphere(wrR[0],wrR[1],wrR[2],0.048*s,0.048*s,0.048*s,st.skin,6,5);
addLimbSegment(mb,hipL,kneeL,0.082*s,0.066*s,st.trousers,7);
mb.addSphere(kneeL[0],kneeL[1],kneeL[2],0.064*s,0.064*s,0.064*s,st.accent,6,5);
addLimbSegment(mb,kneeL,ankleL,0.062*s,0.052*s,st.boots,7);
addLimbSegment(mb,ankleL,toeL,0.054*s,0.046*s,st.boots,6);
addLimbSegment(mb,hipR,kneeR,0.082*s,0.066*s,st.trousers,7);
mb.addSphere(kneeR[0],kneeR[1],kneeR[2],0.064*s,0.064*s,0.064*s,st.accent,6,5);
addLimbSegment(mb,kneeR,ankleR,0.062*s,0.052*s,st.boots,7);
addLimbSegment(mb,ankleR,toeR,0.054*s,0.046*s,st.boots,6);
if(st.hasPack){
const px=spineUpper[0]-pose.fx*0.19*s;
const py=spineUpper[1]-0.12*s;
const pz=spineUpper[2]-pose.fz*0.19*s;
mb.addBox(px,py,pz,0.24*s,0.34*s,0.14*s,st.helmet,pose.yaw);
mb.addSphere(px,py+0.19*s,pz,0.045*s,0.045*s,0.045*s,st.emissive,6,5);
}
if(st.hasCape){
const wind=0.18+Math.min(0.45,pose.speed*0.085);
const[cr,cg,cb]=st.cape;
const rows=4;
const capeIds=[];
for(let k=0;k<=rows;k++){
const t=k/rows;
const flutter=Math.sin(pose.timeSec*(4.2+pose.speed*0.6)-k*1.15)*(0.04+0.09*t)*s;
const back=(0.16+t*(0.28+wind*0.85))*s;
const drop=t*0.78*s;
const halfW=(0.17+t*0.11)*s;
const cx=spineUpper[0]-pose.fx*back+pose.rx*flutter;
const cy=spineUpper[1]-drop+t*wind*0.16*s;
const cz=spineUpper[2]-pose.fz*back+pose.rz*flutter;
const vL=mb.pushVert(cx+pose.rx*halfW,cy,cz+pose.rz*halfW,-pose.fx,0.25,-pose.fz,cr,cg,cb,0,t);
const vR=mb.pushVert(cx-pose.rx*halfW,cy,cz-pose.rz*halfW,-pose.fx,0.25,-pose.fz,cr,cg,cb,1,t);
capeIds.push([vL,vR]);
}
for(let k=0;k<rows;k++){
const[a0,a1]=capeIds[k];
const[b0,b1]=capeIds[k+1];
mb.addQuad(a0,a1,b1,b0);
mb.addQuad(a1,a0,b0,b1);
}
}
}
export function evaluateNpcState(npc,npcIdx,timeSec,player,terrainHeightFn){
const directive=(npc.directiveIdx??0)|0;
const waypoints=npc.waypoints||[
[-4.5,4.5],
[4.5,4.5],
[4.5,-4.5],
[-4.5,-4.5],
];
if(directive===3){
const[wx,wz]=waypoints[0];
const gy=terrainHeightFn(wx,wz);
return{x:wx,z:wz,groundY:gy,yaw:Math.atan2(-wx,-wz),speed:0,gesture:"inspect"};
}
if(directive===2&&player){
const ang=timeSec*0.45+npcIdx*2.1;
const tx=player.x+Math.cos(ang)*2.6;
const tz=player.z+Math.sin(ang)*2.6;
const gy=terrainHeightFn(tx,tz);
return{x:tx,z:tz,groundY:gy,yaw:Math.atan2(player.x-tx,player.z-tz),speed:1.8,gesture:"idle"};
}
const speed=directive===1?1.55:2.15;
const n=waypoints.length;
const segDur=4.2;
const totalT=(timeSec*(speed/2.0)+npcIdx*3.1)%(n*segDur);
const seg=Math.floor(totalT/segDur);
const frac=(totalT-seg*segDur)/segDur;
const moveFrac=frac<0.78?(frac/0.78):1.0;
const smooth=moveFrac*moveFrac*(3-2*moveFrac);
const a=waypoints[seg%n];
const b=waypoints[(seg+1)%n];
const x=a[0]+(b[0]-a[0])*smooth;
const z=a[1]+(b[1]-a[1])*smooth;
const dx=b[0]-a[0],dz=b[1]-a[1];
const yaw=Math.atan2(dx,dz);
const isPausing=frac>=0.78;
const groundY=terrainHeightFn(x,z);
return{
x,
z,
groundY,
yaw,
speed:isPausing?0.0:speed,
gesture:isPausing?(npc.defaultGesture||"inspect"):"idle",
};
}
export{evaluateGlbAnimation,parseGlbRig}from"./omega-gltf-io.mjs";
