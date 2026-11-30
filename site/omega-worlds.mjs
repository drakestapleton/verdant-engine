import{matEmissive,matMatte,matMetal,matWater}from"./omega-rig-anim.mjs";
const _M=Math,_C=_M.cos,_S=_M.sin,_H=_M.hypot,_X=_M.max,_N=_M.min,_A=_M.abs,_P=_M.PI,_P2=_P*2;
function hash2(ix,iz,seed=7){let n=(ix*374761393+iz*668265263+seed*1442695041)|0;n=(n^(n>>>13))*1274126177;return((n^(n>>>16))>>>0)/4294967295;}
function vnoise2(x,z,seed=7){const ix=_M.floor(x),iz=_M.floor(z),fx=x-ix,fz=z-iz,ux=fx*fx*(3-2*fx),uz=fz*fz*(3-2*fz);const a=hash2(ix,iz,seed),b=hash2(ix+1,iz,seed),c=hash2(ix,iz+1,seed),d=hash2(ix+1,iz+1,seed);return(a+(b-a)*ux)+((c+(d-c)*ux)-(a+(b-a)*ux))*uz;}
export function fbm2(x,z,seed=7){return vnoise2(x,z,seed)*0.55+vnoise2(x*2.13+11.7,z*2.13-5.3,seed+17)*0.30+vnoise2(x*4.37-3.1,z*4.37+9.2,seed+43)*0.15;}
function addGrid(mb,nx,nz,fn){const sr=nx+1,base=mb.vertCount();for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)fn(i/nx,j/nz);for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=base+j*sr+i;mb.addQuad(a,a+sr,a+sr+1,a+1);}}
export function addTaperedCylinder(mb,cx,y0,cz,r0,r1,h,col,segs=14,caps=true){
const[r,g,b]=col,y1=y0+h,sl=(r0-r1)/_X(0.001,h),nl=_H(1,sl),nr=1/nl,ny=sl/nl,a0=[],a1=[];
for(let i=0;i<=segs;i++){const th=(i/segs)*_P2,ct=_C(th),st=_S(th);a0.push(mb.pushVert(cx+ct*r0,y0,cz+st*r0,ct*nr,ny,st*nr,r,g,b,i/segs,0));a1.push(mb.pushVert(cx+ct*r1,y1,cz+st*r1,ct*nr,ny,st*nr,r,g,b,i/segs,1));}
for(let i=0;i<segs;i++)mb.addQuad(a0[i],a1[i],a1[i+1],a0[i+1]);
if(caps&&r1>0.002){const tc=mb.pushVert(cx,y1,cz,0,1,0,r,g,b,0.5,0.5);for(let i=0;i<segs;i++){const t0=(i/segs)*_P2,t1=((i+1)/segs)*_P2;mb.idxPush(tc,mb.pushVert(cx+_C(t1)*r1,y1,cz+_S(t1)*r1,0,1,0,r,g,b,1,1),mb.pushVert(cx+_C(t0)*r1,y1,cz+_S(t0)*r1,0,1,0,r,g,b,0,0));}}
}
export function addTorus(mb,cx,cy,cz,majR,minR,col,su=20,sv=8,tx=0,tz=0,yaw=0){
const[r,g,b]=col,cxR=_C(tx),sxR=_S(tx),czR=_C(tz),szR=_S(tz),cyR=_C(yaw),syR=_S(yaw);
const rot=(x,y,z)=>{const y1=y*cxR-z*sxR,z1=y*sxR+z*cxR,x2=x*czR-y1*szR,y2=x*szR+y1*czR;return[x2*cyR-z1*syR,y2,x2*syR+z1*cyR];};
addGrid(mb,sv,su,(vf,uf)=>{const u=uf*_P2,v=vf*_P2,cu=_C(u),su0=_S(u),cv=_C(v),sv0=_S(v);const[rx,ry,rz]=rot((majR+minR*cv)*cu,minR*sv0,(majR+minR*cv)*su0);const[rnx,rny,rnz]=rot(cv*cu,sv0,cv*su0);mb.pushVert(cx+rx,cy+ry,cz+rz,rnx,rny,rnz,r,g,b,uf,vf);});
}
export function addArch(mb,cx,y0,cz,span,h,th,dep,col,yaw=0,segs=10){
const ca=_C(yaw),sa=_S(yaw),rx=span*0.5;
for(let i=0;i<segs;i++){const a=((i+0.5)/segs)*_P,lx=_C(a)*rx,ly=_S(a)*h;mb.addBox(cx+lx*ca,y0+ly,cz+lx*sa,span/segs*1.15+th*0.4,th,dep,col,yaw);}
mb.addBox(cx-rx*ca,y0+th*0.4,cz-rx*sa,th*1.4,th*1.4,dep*1.1,col,yaw);mb.addBox(cx+rx*ca,y0+th*0.4,cz+rx*sa,th*1.4,th*1.4,dep*1.1,col,yaw);
}
export function addRibbedDome(mb,cx,y0,cz,rad,h,ribs,rc,sc,segs=14){
const[sr,sg,sb]=sc;addGrid(mb,segs,6,(uf,vf)=>{const th=uf*_P2,phi=vf*_P*0.48,ct=_C(th),st=_S(th),cp=_C(phi),sp=_S(phi),nx=ct*cp,ny=sp*(rad/_X(0.1,h)),nz=st*cp,nl=_H(nx,ny,nz)||1;mb.pushVert(cx+ct*cp*rad,y0+sp*h,cz+st*cp*rad,nx/nl,ny/nl,nz/nl,sr,sg,sb,uf,vf);});
for(let k=0;k<ribs;k++){const th=(k/ribs)*_P;addArch(mb,cx,y0,cz,rad*2.02,h*1.01,_X(0.06,rad*0.03),_X(0.08,rad*0.04),rc,th,8);}
addTorus(mb,cx,y0+h*0.96,cz,rad*0.24,0.12,rc,14,6);
}
export function addCrystal(mb,cx,cy,cz,rad,h,col){
const[r,g,b]=col,ty=cy+h*0.55,by=cy-h*0.45;
for(let i=0;i<6;i++){const a0=(i/6)*_P2,a1=((i+1)/6)*_P2,am=(a0+a1)*0.5,nx=_C(am),nz=_S(am),x0=cx+_C(a0)*rad,z0=cz+_S(a0)*rad,x1=cx+_C(a1)*rad,z1=cz+_S(a1)*rad;
mb.idxPush(mb.pushVert(cx,ty,cz,nx,0.45,nz,r,g,b,0.5,1),mb.pushVert(x1,cy,z1,_C(a1),0.15,_S(a1),r,g,b,1,0.5),mb.pushVert(x0,cy,z0,_C(a0),0.15,_S(a0),r,g,b,0,0.5));
mb.idxPush(mb.pushVert(cx,by,cz,nx,-0.45,nz,r,g,b,0.5,0),mb.pushVert(x0,cy,z0,_C(a0),-0.15,_S(a0),r,g,b,0,0.5),mb.pushVert(x1,cy,z1,_C(a1),-0.15,_S(a1),r,g,b,1,0.5));}
}
export function addRamp(mb,cx,y0,cz,sx,sy,sz,col,yaw=0){
const hx=sx*0.5,hz=sz*0.5,ca=_C(yaw),sa=_S(yaw),sl=_H(sy,sz),[r,g,b]=col;
const xf=(x,y,z)=>[cx+x*ca-z*sa,y0+y,cz+x*sa+z*ca],rn=(nx,ny,nz)=>[nx*ca-nz*sa,ny,nx*sa+nz*ca],pv=(p,n)=>mb.pushVert(...p,...n,r,g,b);
const sn=rn(0,sz/sl,-sy/sl),bn=rn(0,0,1),ln=rn(-1,0,0),rn0=rn(1,0,0);
const p0=xf(-hx,0,-hz),p1=xf(hx,0,-hz),p2=xf(hx,sy,hz),p3=xf(-hx,sy,hz),b0=xf(-hx,0,hz),b1=xf(hx,0,hz);
mb.addQuad(pv(p0,sn),pv(p1,sn),pv(p2,sn),pv(p3,sn));mb.addQuad(pv(b0,bn),pv(b1,bn),pv(p2,bn),pv(p3,bn));
mb.idxPush(pv(p0,ln),pv(b0,ln),pv(p3,ln),pv(p1,rn0),pv(p2,rn0),pv(b1,rn0));
}
export function addTree(mb,x,y,z,s=1,st="cypress",seed=0){
const th=(st==="pine"?1.85:st==="blossom"?2.15:1.55)*s,tk=matMatte(0.30,0.20,0.14),jx=((seed%5)-2)*0.08*s,jz=(((seed*3)%5)-2)*0.08*s;
addTaperedCylinder(mb,x,y-0.1,z,0.26*s,0.10*s,th+0.35*s,tk,7,false);
if(st==="pine"){const cs=[matMatte(0.09,0.24,0.20),matMatte(0.13,0.33,0.25),matMatte(0.18,0.41,0.30)];for(let k=0;k<4;k++)mb.addCone(x,y+th+(0.45+k*0.8)*s,z,(1.45-k*0.33)*s,(1.55-k*0.1)*s,cs[_N(2,k)],9);}
else if(st==="cypress"){const cs=[matMatte(0.11,0.30,0.17),matMatte(0.18,0.44,0.23),matMatte(0.26,0.54,0.28)];for(let k=0;k<3;k++)mb.addSphere(x+jx*(1-k*0.4),y+th+(0.65+k)*s,z+jz*(1-k*0.4),(0.82-k*0.16)*s,1.08*s,(0.82-k*0.16)*s,cs[k],8,6);mb.addCone(x,y+th+3.6*s,z,0.34*s,1.25*s,cs[2],8);}
else{const f1=matMatte(0.16,0.44,0.24),f2=st==="blossom"?matEmissive(0.92,0.54,0.64):matMatte(0.24,0.54,0.27);[[0,0.85,0,1.3,0.9,f1],[0.65,1.25,0.35,0.9,0.74,f2],[-0.6,1.15,-0.45,0.92,0.75,f1],[-0.1,1.6,0.25,0.74,0.62,f2]].forEach(([ox,oy,oz,rx,ry,c])=>mb.addSphere(x+ox*s,y+th+oy*s,z+oz*s,rx*s,ry*s,rx*s,c,8,6));}
}
export function addWaterPlane(mb,cx,yL,cz,sx,sz,segs,rgb){const[r,g,b]=matWater(rgb[0],rgb[1],rgb[2]);addGrid(mb,segs,segs,(u,v)=>mb.pushVert(cx+(u-0.5)*sx,yL,cz+(v-0.5)*sz,0,1,0,r,g,b,u*6,v*6));}
export function addSailboat(mb,x,y,z,yaw,t,ph=0){
const bob=_S(t*1.8+ph)*0.08,ca=_C(yaw),sa=_S(yaw),bw=0.28+_S(t*2.4+ph)*0.1,toW=(lx,ly,lz)=>[x+lx*ca+lz*sa,y+bob+ly,z-lx*sa+lz*ca];
mb.addBox(x,y+bob+0.26,z,1.05,0.38,2.6,matMatte(0.48,0.28,0.16),yaw);mb.addBox(...toW(0,0.52,-0.35),0.58,0.22,0.85,matMetal(0.88,0.70,0.30),yaw);
addTaperedCylinder(mb,x,y+bob+0.42,z,0.06,0.032,3.1,matMatte(0.36,0.24,0.14),7,false);
const[sr,sg,sb]=matMatte(0.96,0.93,0.85),sn=[ca,0.1,-sa],p=(pt)=>mb.pushVert(...pt,...sn,sr,sg,sb);
const h=p(toW(0,3.4,0.05)),tk=p(toW(0,0.88,0.05)),cl=p(toW(bw*0.5,0.85,-1.45)),j0=p(toW(0,3.05,0.08)),j1=p(toW(0,0.72,1.65)),j2=p(toW(bw*0.7,0.96,0.22));
mb.idxPush(h,tk,cl,cl,tk,h,j0,j1,j2,j2,j1,j0);mb.addSphere(...toW(0,0.78,-1.25),0.11,0.14,0.11,matEmissive(0.98,0.80,0.36),7,6);
}
export function addSentinelDrone(mb,x,y,z,yaw,t,ac,cc){
const p=1+_S(t*4.5)*0.1,ca=_C(yaw),sa=_S(yaw);mb.addSphere(x,y,z,0.36,0.28,0.42,matMetal(0.24,0.28,0.36),9,7);mb.addSphere(x,y,z,0.2*p,0.2*p,0.22*p,cc,8,6);
addTorus(mb,x,y,z,0.64,0.05,ac,16,5,_S(t*1.7)*0.55,_C(t*1.3)*0.45,t*1.9);mb.addBox(x+ca*0.58,y+0.06,z-sa*0.58,0.48,0.05,0.22,ac,yaw);mb.addBox(x-ca*0.58,y+0.06,z+sa*0.58,0.48,0.05,0.22,ac,yaw);
}
export function addSeabird(mb,x,y,z,yaw,fp,col){
const[r,g,b]=col,fx=_S(yaw),fz=_C(yaw),rx=_C(yaw),rz=-_S(yaw),wl=_S(fp)*0.34;mb.addBox(x,y,z,0.12,0.09,0.42,col,yaw);
const c0=mb.pushVert(x+fx*0.12,y,z+fz*0.12,0,1,0,r,g,b,0,0),c1=mb.pushVert(x-fx*0.14,y,z-fz*0.14,0,1,0,r,g,b,0,1),wL=mb.pushVert(x+rx*0.68,y+wl,z+rz*0.68,0,1,0,r,g,b,1,0.5),wR=mb.pushVert(x-rx*0.68,y+wl,z-rz*0.68,0,1,0,r,g,b,1,0.5);
mb.idxPush(c0,c1,wL,c1,c0,wL,c1,c0,wR,c0,c1,wR);
}
const mkNpc=([id,name,style,directive,directiveIdx,defaultGesture,waypoints])=>({id,name,style,directive,directiveIdx,defaultGesture,waypoints});
export const WORLD_PACKS=[
["sunspire-regatta","Sunspire Harbor Regatta",7,[0.24,0.52,0.78],[0.58,0.72,0.80],[0,2.8,0],19.5,[["harbor-pilot","Captain Soren","harbor-pilot","Patrol perimeter",0,"spyglass",[[-4.8,5.2],[4.2,5.4],[5.8,-1.8],[-3.8,-3.5]]],["wind-warden","Engineer Talia","wind-warden","Inspect beacon",1,"inspect",[[-6,2.5],[-2.5,6.2],[2.2,6],[-5.2,4.4]]]]],
["meridian-observatory","Meridian Celestial Observatory",256,[0.08,0.14,0.34],[0.20,0.28,0.48],[0,3.6,0],20,[["astronomer-lyra","Astronomer Lyra","astronomer","Inspect beacon",1,"sky",[[0,6.2],[6,2.2],[4.8,-5],[-5.4,-3.6]]]]],
["glasshouse-chronicle","Glasshouse Botanical Chronicle",108,[0.24,0.50,0.46],[0.48,0.64,0.56],[0,3.4,0],19.5,[["archivist-rowan","Archivist Rowan","archivist","Patrol perimeter",0,"inspect",[[-5.2,4.2],[4.8,4.6],[5.2,-4.4],[-4.8,-4.6]]]]],
["starfall-bastion","Starfall Bastion Arena",42,[0.16,0.16,0.28],[0.34,0.26,0.36],[0,3.8,0],21,[["marshal-vesper","Marshal Vesper","arbiter","Patrol perimeter",0,"salute",[[-6.2,6.2],[6.2,6.2],[6.2,-6.2],[-6.2,-6.2]]]]],
].map(([slug,title,seed,sky,fog,anchor,dist,npcs],idx)=>({idx,slug,title,seed,sky,fog,anchor,dist,npcs:npcs.map(mkNpc)}));
export function computeTerrainHeight(sm,di,sn,x,z){
if(sm==="blank")return 0;const r=_H(x,z),n=fbm2(x*0.08,z*0.08,sn)-0.5;
if(di===0){const m=_X(0,1-_M.pow(r/11.2,2.6))*1.45,e=_M.exp(-((x-8.5)**2+(z+4.2)**2)/24)*1.55,nt=_M.exp(-((x-2.6)**2+(z+9.2)**2)/26)*1.65,w=_M.exp(-((x+6.5)**2+(z-5)**2)/22)*1.1,h=-1.15+_X(m,e,nt,w)+n*0.45;return r<6.2?_X(0.42,h*0.4+0.42):h;}
if(di===1)return(r<9.5?0.65:0.65+(r-9.5)*0.16)+_S(x*0.11+0.4)*_C(z*0.11)*1.25*_N(1,r/12)+n*0.85;
if(di===2){const sd=_A(x-(_S(z*0.16)*4.5+6.2));return 0.35+_X(0,r-9)*0.11+n*0.6+(sd<2.8?-0.95*_C((sd/2.8)*_P*0.5):0);}
return r<9.2?0.55:r<12.5?-0.75+_A(r-10.85)*0.42:0.65+(r-12.5)*0.24+n*1.15;
}
function biomeCol(di,y,ny,nv){const s=0.9+nv*0.22;if(di===0)return y<-0.35?matMatte(0.14*s,0.3*s,0.38*s):y<0.18?matMatte(0.76*s,0.68*s,0.52*s):ny<0.84?matMatte(0.58*s,0.55*s,0.48*s):matMatte(0.24*s,0.48*s,0.28*s);if(di===1)return y>2.6?matMatte(0.76*s,0.8*s,0.88*s):ny<0.82?matMatte(0.18*s,0.2*s,0.28*s):matMatte(0.24*s,0.27*s,0.36*s);if(di===2)return y<-0.25?matMatte(0.2*s,0.34*s,0.26*s):ny<0.86?matMatte(0.54*s,0.46*s,0.34*s):matMatte(0.2*s,0.5*s,0.26*s);return y<-0.45?matEmissive(0.92,0.34,0.1):ny<0.84?matMatte(0.14*s,0.15*s,0.2*s):matMatte(0.2*s,0.22*s,0.28*s);}
export function buildBlankStageStatic(mb){
addGrid(mb,20,20,(u,v)=>{const x=(u*2-1)*20,z=(v*2-1)*20,f=_X(0.55,1-_H(x,z)*0.022),c=matMatte(0.16*f,0.18*f,0.22*f);mb.pushVert(x,0,z,0,1,0,c[0],c[1],c[2],u*10,v*10);});
addTaperedCylinder(mb,0,0,0,6.4,6,0.14,matMatte(0.24,0.27,0.33),30,true);addTaperedCylinder(mb,0,0.14,0,5.2,5,0.06,matMatte(0.28,0.31,0.38),30,true);
addTorus(mb,0,0.15,0,6.1,0.06,matMetal(0.76,0.72,0.62),32,6);addTorus(mb,0,0.04,0,10.5,0.045,matMetal(0.42,0.48,0.58),36,6);
mb.addBox(3.2,0.21,0,6.2,0.025,0.06,matEmissive(0.92,0.34,0.28));mb.addBox(0,0.21,3.2,0.06,0.025,6.2,matEmissive(0.24,0.72,0.96));
for(let k=0;k<4;k++){const a=(k/4)*_P2+_P*0.25,px=_C(a)*11.2,pz=_S(a)*11.2;addTaperedCylinder(mb,px,0,pz,0.22,0.14,3.6,matMetal(0.32,0.36,0.44),10,true);mb.addSphere(px,3.75,pz,0.24,0.24,0.24,matEmissive(0.72,0.86,0.98),8,6);}
}
export function buildDomainWorldStatic(mb,di,sn,lod,hf){
const gn=lod>=3?44:lod===2?32:20;
addGrid(mb,gn,gn,(u,v)=>{const x=(u*2-1)*30,z=(v*2-1)*30,y=hf(x,z),nx=hf(x-0.45,z)-hf(x+0.45,z),ny=0.9,nz=hf(x,z-0.45)-hf(x,z+0.45),nl=_H(nx,ny,nz)||1,c=biomeCol(di,y,ny/nl,fbm2(x*0.22,z*0.22,sn+99));mb.pushVert(x,y,z,nx/nl,ny/nl,nz/nl,c[0],c[1],c[2],u*12,v*12);});
const ls=matMatte(0.84,0.8,0.72),ws=matMatte(0.72,0.68,0.6),bs=matMatte(0.18,0.2,0.26),br=matMetal(0.9,0.72,0.3),st=matMetal(0.54,0.6,0.7),tc=matMatte(0.78,0.38,0.22),pc=matEmissive(0.28,0.88,0.98),wa=matEmissive(0.98,0.76,0.32),h0=hf(0,0);
if(di===0){
addWaterPlane(mb,0,-0.32,0,240,240,lod>=2?28:16,[0.08,0.44,0.62]);
addTaperedCylinder(mb,0,h0-0.3,0,6.2,5.6,0.65,ws,8,true);addTaperedCylinder(mb,0,h0+0.35,0,4.4,4,0.45,ls,8,true);addTorus(mb,0,h0+0.82,0,4.15,0.11,br,22,6);
addTaperedCylinder(mb,0,h0+0.8,0,2.25,1.75,2.6,ls,12,true);addTaperedCylinder(mb,0,h0+3.4,0,1.65,1.25,4.2,ls,12,true);addTorus(mb,0,h0+3.4,0,1.72,0.14,br,18,6);
addTaperedCylinder(mb,0,h0+7.5,0,2.05,2.15,0.38,ws,12,true);addTorus(mb,0,h0+8.35,0,2.08,0.08,br,20,6);
for(let k=0;k<6;k++){const a=(k/6)*_P2;addTaperedCylinder(mb,_C(a)*1.15,h0+7.88,_S(a)*1.15,0.09,0.09,2,br,6,false);}
addRibbedDome(mb,0,h0+9.85,0,1.45,1.55,6,br,matMetal(0.24,0.62,0.56),12);addCrystal(mb,0,h0+11.75,0,0.28,0.95,wa);
for(let k=0;k<6;k++){const a=(k/6)*_P2+0.35,px=_C(a)*7.6,pz=_S(a)*7.6,py=hf(px,pz);if(py<0.05)continue;mb.addBox(px,py+0.25,pz,1.1,0.5,1.1,ws,a);addTaperedCylinder(mb,px,py+0.5,pz,0.36,0.3,3.6,ls,10,true);mb.addBox(px,py+4.2,pz,0.95,0.28,0.95,br,a);mb.addSphere(px,py+4.65,pz,0.28,0.34,0.28,wa,8,6);}
addArch(mb,5.4,-0.45,-2.5,5.8,2.1,0.45,2.2,ls,-0.46,10);addArch(mb,-1.2,-0.35,11.4,8.2,5.8,0.45,0.85,br,0.15,12);addTorus(mb,-1.2,5.2,11.4,2.2,0.14,br,20,6,_P*0.5,0,0.15);addCrystal(mb,-1.2,5.2,11.4,0.42,1.1,pc);
mb.addBox(-4.8,0.18,9.6,2.2,0.28,6.2,matMatte(0.44,0.3,0.18),0.12);
[[-6.8,-4.6,1.1,"cypress"],[-8.2,1.8,0.95,"cypress"],[-4.2,-7.8,1.15,"pine"],[2.6,-10.4,1.2,"cypress"],[8.8,-5.8,1,"pine"],[6.8,3.8,0.95,"cypress"],[-7.4,5.4,1.05,"canopy"],[10.4,-2.6,0.9,"cypress"]].forEach(([tx,tz,sc,ty0],idx)=>{const ty=hf(tx,tz);if(ty>0.05)addTree(mb,tx,ty,tz,sc,ty0,idx);});
}else if(di===1){
addWaterPlane(mb,0,0.52,0,15.5,15.5,14,[0.12,0.2,0.38]);addTaperedCylinder(mb,0,h0-0.1,0,5.2,4.8,1.1,bs,14,true);addTorus(mb,0,h0+1.02,0,4.9,0.12,br,24,6);addTaperedCylinder(mb,0,h0+1,0,3.8,3.6,2.8,bs,14,true);addRibbedDome(mb,0,h0+3.8,0,3.7,3.4,8,br,matMetal(0.2,0.26,0.42),14);addCrystal(mb,0,h0+7.6,0,0.65,1.4,pc);
for(let k=0;k<4;k++){const a=(k/4)*_P2;mb.addBox(_C(a)*6.8,0.72,_S(a)*6.8,5.2,0.32,1.8,ws,a);}
for(let k=0;k<8;k++){const a=(k/8)*_P2+0.39,px=_C(a)*10.6,pz=_S(a)*10.6,py=hf(px,pz);addTaperedCylinder(mb,px,py-0.2,pz,0.72,0.34,5.4,bs,4,true);addTorus(mb,px,py+3.6,pz,0.56,0.08,br,12,5);addCrystal(mb,px,py+5.75,pz,0.28,0.85,pc);}
for(let k=0;k<10;k++){const a=(k/10)*_P2+0.2,rad=14.5+(k%3)*2.2,tx=_C(a)*rad,tz=_S(a)*rad;addTree(mb,tx,hf(tx,tz),tz,1.15,"pine",k);}
}else if(di===2){
addWaterPlane(mb,6.2,-0.08,0,9,56,16,[0.14,0.56,0.52]);addTaperedCylinder(mb,0,h0-0.1,0,5.8,5.4,0.8,ls,14,true);addTaperedCylinder(mb,0,h0+0.7,0,4.9,4.9,2.8,matMetal(0.26,0.44,0.42),14,false);
addRibbedDome(mb,0,h0+3.5,0,4.9,4.4,8,br,matEmissive(0.32,0.68,0.62),14);addTaperedCylinder(mb,-7.2,hf(-7.2,3.8),3.8,2.2,1.6,1.4,tc,8,true);addCrystal(mb,-7.2,hf(-7.2,3.8)+2.35,3.8,0.52,1.45,matEmissive(0.34,0.94,0.58));
for(let k=-1;k<=1;k++)addArch(mb,6.2,-0.4,k*6.8,6.2,4.6,0.55,1.5,ls,_P*0.5,8);addWaterPlane(mb,6.2,4.35,0,1.1,20.5,8,[0.18,0.72,0.76]);
[[-8.5,-5.5,1.2,"blossom"],[-10.2,2.4,1.15,"canopy"],[-6.4,8.8,1.1,"blossom"],[-1.5,-9.8,1.25,"canopy"],[2.8,9.6,1.1,"blossom"],[12.4,-4.5,1.2,"canopy"],[11.8,6.2,1.15,"blossom"],[-11.5,-1.2,1.05,"cypress"]].forEach(([tx,tz,sc,ty0],idx)=>addTree(mb,tx,hf(tx,tz),tz,sc,ty0,idx));
}else{
addWaterPlane(mb,0,-0.45,0,28,28,14,[0.12,0.22,0.34]);addTaperedCylinder(mb,0,h0-0.2,0,8.8,8.4,0.45,bs,8,true);addTorus(mb,0,h0+0.28,0,8.4,0.14,st,22,6);
for(let k=0;k<3;k++){const a=(k/3)*_P2;mb.addBox(_C(a)*1.15,h0+4.8,_S(a)*1.15,0.95,9.2,1.45,bs,a);mb.addBox(_C(a)*1.55,h0+4.8,_S(a)*1.55,0.28,8.8,0.42,st,a);}
addCrystal(mb,0,h0+5.2,0,0.72,4.8,pc);
for(let k=0;k<4;k++){const a=(k/4)*_P2,bx=_C(a)*5.6,bz=_S(a)*5.6;mb.addBox(bx,h0+0.85,bz,3.2,1.2,0.55,st,a+_P*0.5);mb.addBox(bx,h0+1.52,bz,2.8,0.14,0.22,wa,a+_P*0.5);mb.addBox(_C(a)*10.8,h0+0.15,_S(a)*10.8,4.4,0.35,2.6,st,a);}
for(let k=0;k<4;k++){const a=(k/4)*_P2+_P*0.25,px=_C(a)*13.6,pz=_S(a)*13.6,py=hf(px,pz);addTaperedCylinder(mb,px,py-0.3,pz,1.1,0.75,6.5,bs,6,true);addTorus(mb,px,py+4.6,pz,1.15,0.12,pc,14,5);addCrystal(mb,px,py+7.1,pz,0.52,1.4,wa);}
}
}
export function emitWorldDynamicMechanisms(mb,sm,di,t,hf){
const br=matMetal(0.92,0.74,0.3),pc=matEmissive(0.28,0.9,0.98),wa=matEmissive(0.98,0.78,0.34),h0=hf(0,0);
if(sm==="blank"){addTorus(mb,0,2.6+_S(t*1.4)*0.08,0,2.2,0.03,br,22,5,_S(t*0.6)*0.12,_C(t*0.5)*0.12,t*0.4);return;}
if(di===0){
const ly=h0+8.85,ba=t*1.35;addTorus(mb,0,ly,0,0.78,0.14,wa,14,5,_P*0.5,0,ba);addCrystal(mb,0,ly,0,0.48,1.05,wa);mb.addBox(_C(ba)*1.6,ly,_S(ba)*1.6,2.2,0.16,0.16,wa,-ba);mb.addBox(-_C(ba)*1.6,ly,-_S(ba)*1.6,2.2,0.16,0.16,wa,-ba);
addSailboat(mb,-11.5,-0.32,8.4,0.4+_S(t*0.3)*0.08,t,0);addSailboat(mb,11.2,-0.32,7.6,-0.85+_C(t*0.25)*0.08,t,2.1);addSailboat(mb,-8.8,-0.32,-12.4,1.9+_S(t*0.22)*0.08,t,4.2);
for(let k=0;k<4;k++){const a=t*(0.38+k*0.04)+k*1.57,rad=7.5+(k%2)*3.8;addSeabird(mb,_C(a)*rad,8.8+k*1.1+_S(t*1.6+k)*0.65,_S(a)*rad,-a,t*7.5+k*1.7,matMatte(0.95,0.94,0.9));}
}else if(di===1){
const cy=h0+9.2;addTorus(mb,0,cy,0,4.2,0.11,br,24,6,0.42,0.2,t*0.45);addTorus(mb,0,cy,0,3.1,0.09,br,20,5,-0.65+t*0.35,0.3,-t*0.6);addTorus(mb,0,cy,0,2,0.08,pc,18,5,0.9,t*0.55,t*0.85);
for(let k=0;k<3;k++){const a=t*(0.7+k*0.35)+k*2.1,r=2+k*1.1;mb.addSphere(_C(a)*r,cy+_S(a*1.5)*0.6,_S(a)*r,0.24,0.24,0.24,k===1?wa:pc,7,5);}
}else if(di===2){
addTorus(mb,4.9,1.5,0,1.45,0.12,br,18,5,0,_P*0.5,0);for(let k=0;k<6;k++){const a=t*1.1+(k/6)*_P2;mb.addBox(4.9,1.5+_S(a)*1.35,_C(a)*1.35,0.55,0.16,0.28,matMatte(0.48,0.32,0.18),0);}
for(let k=0;k<10;k++){const a=t*0.45+k*0.63,r=4.2+(k%4)*2.1,fx=_C(a)*r,fz=_S(a*1.2)*r;mb.addSphere(fx,hf(fx,fz)+1.3+_S(t*2.3+k*1.4)*0.55,fz,0.09,0.09,0.09,wa,6,5);}
}else{
for(let k=0;k<3;k++){const p=(t*0.45+k/3)%1;addTorus(mb,0,h0+1.4+p*7.6,0,2.4-p*0.85,0.09,k===1?wa:pc,18,5,0,0,t*(1.2+k*0.4));}
for(let k=0;k<8;k++){const p=(t*0.35+k*0.125)%1,a=k*0.785+t*0.3;mb.addSphere(_C(a)*10.6,-0.3+p*6.5,_S(a)*10.6,0.1,0.1,0.1,wa,6,5);}
}
}
export function emitStudioPrimitive(mb,obj){
const[x,y,z]=obj.pos||[0,0,0],[sx,sy,sz]=obj.scale||[1.5,1.5,1.5],col=obj.color||[0.86,0.34,0.16],yaw=(obj.yawMilli||0)/1000,k=obj.primKind|0;
if(k===1){mb.addBox(x,y+sy*0.3,z,sx,sy*0.6,sz,col,yaw);mb.addBox(x,y+sy*0.8,z,sx*0.84,sy*0.4,sz*0.84,col,yaw);}
else if(k===2){mb.addBox(x,y+sy*0.08,z,sx*0.95,sy*0.16,sz*0.95,col,yaw);addTaperedCylinder(mb,x,y+sy*0.16,z,_X(sx,sz)*0.38,_X(sx,sz)*0.31,sy*0.68,col,14,true);mb.addBox(x,y+sy*0.92,z,sx*0.92,sy*0.16,sz*0.92,col,yaw);}
else if(k===3){addRamp(mb,x,y,z,sx,sy,sz,col,yaw);}
else if(k===4){const r=_X(sx,sy,sz)*0.42;addCrystal(mb,x,y+r+0.25,z,r*0.88,r*1.85,col);addTorus(mb,x,y+r+0.25,z,r*1.12,r*0.09,matMetal(0.88,0.72,0.32),16,6,0.45,0.2,yaw);}
else{mb.addBox(x,y+sy*0.5,z,sx,sy,sz,col,yaw);mb.addBox(x,y+sy+0.03,z,sx*0.88,0.06,sz*0.88,matMetal(0.74,0.7,0.62),yaw);}
}
function closestPtTri3D(px,py,pz,ax,ay,az,bx,by,bz,cx,cy,cz){
const abx=bx-ax,aby=by-ay,abz=bz-az,acx=cx-ax,acy=cy-ay,acz=cz-az,apx=px-ax,apy=py-ay,apz=pz-az,d1=abx*apx+aby*apy+abz*apz,d2=acx*apx+acy*apy+acz*apz;
if(d1<=0&&d2<=0)return[ax,ay,az];const bpx=px-bx,bpy=py-by,bpz=pz-bz,d3=abx*bpx+aby*bpy+abz*bpz,d4=acx*bpx+acy*bpy+acz*bpz;
if(d3>=0&&d4<=d3)return[bx,by,bz];const vc=d1*d4-d3*d2;if(vc<=0&&d1>=0&&d3<=0){const v=d1/(d1-d3);return[ax+v*abx,ay+v*aby,az+v*abz];}
const cpx=px-cx,cpy=py-cy,cpz=pz-cz,d5=abx*cpx+aby*cpy+abz*cpz,d6=acx*cpx+acy*cpy+acz*cpz;if(d6>=0&&d5<=d6)return[cx,cy,cz];
const vb=d5*d2-d1*d6;if(vb<=0&&d2>=0&&d6<=0){const w=d2/(d2-d6);return[ax+w*acx,ay+w*acy,az+w*acz];}
const va=d3*d6-d5*d4;if(va<=0&&(d4-d3)>=0&&(d5-d6)>=0){const w=(d4-d3)/((d4-d3)+(d5-d6));return[bx+w*(cx-bx),by+w*(cy-by),bz+w*(cz-bz)];}
const den=1/(va+vb+vc),v=vb*den,w=vc*den;return[ax+abx*v+acx*w,ay+aby*v+acy*w,az+abz*v+acz*w];
}
export function buildStaticColliderGrid(mesh){
const walls=new Map(),floors=new Map();if(!mesh?.pos||!mesh?.idx)return{epoch:mesh?.epoch||0,walls,floors};
const{pos,idx}=mesh,ins=(m,k,r)=>{let a=m.get(k);if(!a){a=[];m.set(k,a);}a.push(r);};
for(let t=0;t+2<idx.length;t+=3){
const i0=idx[t]*3,i1=idx[t+1]*3,i2=idx[t+2]*3,ax=pos[i0],ay=pos[i0+1],az=pos[i0+2],bx=pos[i1],by=pos[i1+1],bz=pos[i1+2],cx=pos[i2],cy=pos[i2+1],cz=pos[i2+2];
const e1x=bx-ax,e1y=by-ay,e1z=bz-az,e2x=cx-ax,e2y=cy-ay,e2z=cz-az,nx=e1y*e2z-e1z*e2y,ny=e1z*e2x-e1x*e2z,nz=e1x*e2y-e1y*e2x,nl=_H(nx,ny,nz);
if(nl<1e-6)continue;const nny=ny/nl,minX=_N(ax,bx,cx),maxX=_X(ax,bx,cx),minY=_N(ay,by,cy),maxY=_X(ay,by,cy),minZ=_N(az,bz,cz),maxZ=_X(az,bz,cz);
const gx0=_M.floor(minX/2),gx1=_M.floor(maxX/2),gz0=_M.floor(minZ/2),gz1=_M.floor(maxZ/2);if((gx1-gx0+1)*(gz1-gz0+1)>64)continue;
if(_A(nny)<0.68){const rec=[ax,ay,az,bx,by,bz,cx,cy,cz,nx/nl,nz/nl,minY,maxY];for(let gx=gx0;gx<=gx1;gx++)for(let gz=gz0;gz<=gz1;gz++)ins(walls,`${gx},${gz}`,rec);}
else if(nny>=0.68){const rec=[ax,ay,az,bx,by,bz,cx,cy,cz,minX,maxX,minZ,maxZ];for(let gx=gx0;gx<=gx1;gx++)for(let gz=gz0;gz<=gz1;gz++)ins(floors,`${gx},${gz}`,rec);}
}
return{epoch:mesh.epoch||0,walls,floors};
}
export function resolveHorizontalCollision(grid,x0,z0,dx,dz,footY,radius=0.38){
if(!grid?.walls?.size)return[x0+dx,z0+dz];const steps=_X(1,_M.ceil(_H(dx,dz)/0.12)),sx=dx/steps,sz=dz/steps;let px=x0,pz=z0;
for(let s=0;s<steps;s++){px+=sx;pz+=sz;for(let pass=0;pass<3;pass++){
const cx0=_M.floor(px/2),cz0=_M.floor(pz/2),seen=new Set();let bestD3=radius,bestRx=0,bestRz=0,bestNx=0,bestNz=0,hit=false;
for(let ox=-1;ox<=1;ox++)for(let oz=-1;oz<=1;oz++){const list=grid.walls.get(`${cx0+ox},${cz0+oz}`);if(!list)continue;
for(let k=0;k<list.length;k++){const r=list[k];if(seen.has(r)||r[12]<footY+0.30||r[11]>footY+1.65)continue;seen.add(r);
const sy=_X(footY+0.45,_N(footY+1.55,_X(r[11],_N(r[12],footY+0.95)))),[qx,qy,qz]=closestPtTri3D(px,sy,pz,r[0],r[1],r[2],r[3],r[4],r[5],r[6],r[7],r[8]);
if(qy<footY+0.25||qy>footY+1.70)continue;const rx=px-qx,ry=sy-qy,rz=pz-qz,d3=_H(rx,ry,rz);if(d3<bestD3){bestD3=d3;bestRx=rx;bestRz=rz;bestNx=r[9];bestNz=r[10];hit=true;}}}
if(!hit)break;const hd=_H(bestRx,bestRz),push=radius-hd;
if(push>1e-5){if(hd>1e-5){px+=(bestRx/hd)*push;pz+=(bestRz/hd)*push;}else{const nl=_H(bestNx,bestNz)||1;px+=(bestNx/nl)*radius;pz+=(bestNz/nl)*radius;}}else break;
}}return[px,pz];
}
export function queryWalkableSurfaceY(grid,px,pz,footY,baseFloor){
let best=baseFloor;const list=grid?.floors?.get(`${_M.floor(px/2)},${_M.floor(pz/2)}`);if(!list)return best;
for(let k=0;k<list.length;k++){const r=list[k];if(px<r[9]-1e-4||px>r[10]+1e-4||pz<r[11]-1e-4||pz>r[12]+1e-4)continue;
const v0x=r[6]-r[0],v0z=r[8]-r[2],v1x=r[3]-r[0],v1z=r[5]-r[2],v2x=px-r[0],v2z=pz-r[2],d00=v0x*v0x+v0z*v0z,d01=v0x*v1x+v0z*v1z,d02=v0x*v2x+v0z*v2z,d11=v1x*v1x+v1z*v1z,d12=v1x*v2x+v1z*v2z,den=d00*d11-d01*d01;
if(_A(den)<1e-8)continue;const u=(d11*d02-d01*d12)/den,v=(d00*d12-d01*d02)/den;if(u>=-1e-4&&v>=-1e-4&&u+v<=1.0001){const ty=r[1]+u*(r[7]-r[1])+v*(r[4]-r[1]);if(ty<=footY+0.55&&ty>best)best=ty;}}
return best;
}
