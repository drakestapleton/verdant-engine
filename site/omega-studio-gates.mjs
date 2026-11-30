const encoder=new TextEncoder();const _MT=48;const _GP=8;const _RW=_MT*6;const _RT=4500;const _RN=3000;function _sl(c8){const s=Math.max(0,Math.min(255,c8))/255;return s<=0.04045?s/12.92:Math.pow((s+0.055)/1.055,2.4);}
function _rl(rgb){return(0.2126*_sl(rgb[0])+0.7152*_sl(rgb[1])+0.0722*_sl(rgb[2])
);}
export function computeWcagContrastMilli(fgRgb,bgRgb){const l1=_rl(fgRgb);const l2=_rl(bgRgb);const hi=Math.max(l1,l2);const lo=Math.min(l1,l2);return Math.round(((hi+0.05)/(lo+0.05))*1000);}
const _FG=[0xf3,0xef,0xe6];const _BG=[0x17,0x1a,0x21];function _cw(){const contrastMilli=computeWcagContrastMilli(_FG,_BG);const barH=_MT+_GP,T=_MT,R=_RW,G=_GP;return[["ve-studio-root",R,barH*4,1,G,0,0,0,0,[],[1,2,3]],["ve-viewport-surface",R,T*3,3,G,1,1,1,1,[4],[]],
["ve-slm-command-bar",R,T,0,G,1,1,0,0,[],[4,5]],["ve-action-rail",R,T,0,G,1,0,0,0,[],[6,7,8]],["ve-prompt-input",T*3,T,2,0,1,1,1,0,[5],[]],["ve-import-btn",T*2,T,1,0,1,1,1,0,[6],[]],["ve-render-btn",T*2,T,1,0,1,1,1,0,[7],[]],["ve-uorc-btn",T*2,T,1,0,1,1,1,0,[8],[]],["ve-mesh-btn",T*2,T,1,0,1,1,1,0,[1],[]],
].map(([label,minW,minH,flex,gap,h,it,ia,dg,focusNeighbors,children],index)=>({index,label,minW,minH,flex,gap,horizontal:Boolean(h),contrastMilli,isText:Boolean(it),interactive:Boolean(ia),diegetic:Boolean(dg),focusNeighbors,children,}));}
export function verifyStudioUiLayout(rawWidth,rawHeight,customWidgets=null){const widthPx=Math.floor(Number(rawWidth));const heightPx=Math.floor(Number(rawHeight));const widgets=Array.isArray(customWidgets)?customWidgets:_cw();const count=widgets.length;
if(!Number.isFinite(widthPx)||!Number.isFinite(heightPx)||widthPx<=0||heightPx<=0||count===0){return{ok:false,widgetCount:0,report:`Refused: invalid viewport ${rawWidth}x${rawHeight}`};
}
for(let pos=0;pos<count;pos++){const w=widgets[pos];if(w.index!==pos||w.children.some((c)=>c<=pos||c>=count)||w.focusNeighbors.some((f)=>f<0||f>=count)
){return{ok:false,widgetCount:0,report:`Refused: invalid UI hierarchy at widget ${w.label}`};
}
}
const intrinsic=widgets.map((w)=>[w.minW,w.minH]);for(let idx=count-1;idx>=0;idx--){const w=widgets[idx];if(!w.children.length)continue;const totalGap=w.gap*(w.children.length-1);let extW=0;let extH=0;if(w.horizontal){for(const c of w.children){extW+=intrinsic[c][0];if(intrinsic[c][1]>extH)extH=intrinsic[c][1];}
extW+=totalGap;}else{for(const c of w.children){if(intrinsic[c][0]>extW)extW=intrinsic[c][0];extH+=intrinsic[c][1];}
extH+=totalGap;}
intrinsic[idx][0]=Math.max(intrinsic[idx][0],extW);intrinsic[idx][1]=Math.max(intrinsic[idx][1],extH);}
if(widthPx<intrinsic[0][0]||heightPx<intrinsic[0][1]){return{ok:false,widgetCount:0,report:`Refused: viewport ${widthPx}x${heightPx} is smaller than minimum Studio intrinsic layout ${intrinsic[0][0]}x${intrinsic[0][1]}`,
};}
const dist=Array.from({length:count},(_,i)=>
Array.from({length:count},(_,j)=>(i===j?0:Infinity)),);for(const w of widgets){for(const dst of w.focusNeighbors){dist[w.index][dst]=1;dist[dst][w.index]=1;}
}
for(let k=0;k<count;k++){for(let i=0;i<count;i++){for(let j=0;j<count;j++){const through=dist[i][k]+dist[k][j];if(through<dist[i][j])dist[i][j]=through;}
}
}
const firstInteractive=widgets.findIndex((w)=>w.interactive);const rects=new Array(count).fill(null);rects[0]=[0,0,widthPx,heightPx];for(let idx=0;idx<count;idx++){const parent=rects[idx];if(!parent)continue;const[px,py,pw,ph]=parent;const w=widgets[idx];if(!w.children.length)continue;const totalGap=w.gap*(w.children.length-1);
const mainAvail=Math.max(0,(w.horizontal?pw:ph)-totalGap);let minSum=0;let weightSum=0;for(const c of w.children){minSum+=w.horizontal?intrinsic[c][0]:intrinsic[c][1];weightSum+=widgets[c].flex;}
if(mainAvail<minSum){return{ok:false,widgetCount:0,report:`Refused: container ${w.label} lacks space (${mainAvail}px < ${minSum}px required)`,
};}
const extra=mainAvail-minSum;let cursor=w.horizontal?px:py;for(const c of w.children){const share=weightSum>0?Math.floor((extra*widgets[c].flex)/weightSum):0;if(w.horizontal){const cw=intrinsic[c][0]+share;const ch=Math.max(ph,intrinsic[c][1]);rects[c]=[cursor,py,cw,ch];cursor+=cw+w.gap;}else{const ch=intrinsic[c][1]+share;
const cw=Math.max(pw,intrinsic[c][0]);rects[c]=[px,cursor,cw,ch];cursor+=ch+w.gap;}
}
for(let i=0;i<w.children.length;i++){const ca=w.children[i];const[ax,ay,aw,ah]=rects[ca];for(let j=i+1;j<w.children.length;j++){const cb=w.children[j];const[bx,by,bw,bh]=rects[cb];if(ax<bx+bw&&bx<ax+aw&&ay<by+bh&&by<ay+ah){return{ok:false,widgetCount:0,report:`Refused: sibling overlap between ${widgets[ca].label} and ${widgets[cb].label}`,
};}
}
}
}
let diegeticCount=0;const lines=[];for(const w of widgets){const r=rects[w.index];if(!r){return{ok:false,widgetCount:0,report:`Refused: unsolved widget ${w.label}`};
}
const[rx,ry,rw,rh]=r;if(rx+rw>widthPx||ry+rh>heightPx){return{ok:false,widgetCount:0,report:`Refused: widget ${w.label} overflows viewport (${rx + rw}x${ry + rh} > ${widthPx}x${heightPx})`,
};}
if(w.interactive&&(rw<_MT||rh<_MT)){return{ok:false,widgetCount:0,report:`Refused: interactive widget ${w.label} (${rw}x${rh}) below ${_MT}px touch target`,
};}
const reqContrast=w.isText?_RT:_RN;if(w.contrastMilli<reqContrast){return{ok:false,widgetCount:0,report:`Refused: widget ${w.label} contrast ${w.contrastMilli} < ${reqContrast} milli-ratio`,
};}
if(w.interactive&&(firstInteractive<0||!Number.isFinite(dist[firstInteractive][w.index]))){return{ok:false,widgetCount:0,report:`Refused: interactive widget ${w.label} unreachable in keyboard focus graph`,
};}
if(w.diegetic)diegeticCount++;lines.push(`${w.label}:${rx},${ry},${rw}x${rh},contrast=${w.contrastMilli}`);
}
return{ok:true,widgetCount:widgets.length,report:[`viewport=${widthPx}x${heightPx}|widgets=${widgets.length}|diegetic_bvh=${diegeticCount}`,...lines].join("\n"),
};}
const STOPWORDS=new Set(["the","and","for","with","that","this","from","what","when","where","which","about","into","your","have","does","please","here","there","are","how",]);function extractTokens(text){return String(text||"")
.toLowerCase()
.split(/[^a-z0-9]+/)
.filter((tok)=>tok.length>=3&&!STOPWORDS.has(tok));}
const CANONICAL_NPC_DIRECTIVES=["Patrol perimeter","Inspect landmark","Escort explorer","Hold station"];
export function resolveCanonicalDirectiveId(label,fallbackIdx=0){const s=String(label||"").toLowerCase();if(/\b(hold|station|guard|wait|halt|stop)\b/.test(s))return 3;if(/\b(escort|follow|accompany)\b/.test(s))return 2;if(/\b(inspect|calibrate|survey|beacon|landmark)\b/.test(s))return 1;if(/\b(patrol|perimeter|roam|route)\b/.test(s))return 0;
return(fallbackIdx|0)&3;}
export function buildGroundedNpcDialogueTurn({scene,pack,npcIdx,utterance,ollm,fnv64Hex}){if(!ollm||ollm.ok!==true||!Array.isArray(ollm.droids)||ollm.droids.length===0){return null;}
const npcs=pack?.npcs||[];const idx=Math.max(0,Math.min(Math.max(0,npcs.length-1),npcIdx|0));const npc=npcs[idx]||{id:`npc-${idx}`,name:"Domain Guide",directive:"Patrol perimeter",directives:[]};
let directiveEntries;if(Array.isArray(npc.directives)&&npc.directives.length){directiveEntries=npc.directives.map((label,i)=>({id:resolveCanonicalDirectiveId(label,i),label}));}else{const base=[...CANONICAL_NPC_DIRECTIVES];if(npc.directive){const slot=resolveCanonicalDirectiveId(npc.directive,0);base[slot]=npc.directive;}
directiveEntries=base.map((label,id)=>({id,label}));}
const facts=[{id:`fact:${pack.slug}:domain`,
text:`${pack.title} (${pack.slug}) seed ${pack.seed} with coastal beacon, lighthouse instrument, and domain anchor`,
},{id:`fact:${pack.slug}:npc:${npc.id}`,
text:`${npc.name} (${npc.id}, style ${npc.style || "guide"}) active directive: ${npc.directive || directiveEntries[0].label}`,
},...directiveEntries.map((d)=>({id:`fact:${pack.slug}:directive:${d.id}`,
text:`Directive ${d.id}: ${d.label}`,
})),];const qToks=extractTokens(utterance);const citedFactIds=[];const matchedSummaries=[];for(const f of facts){const fLow=f.text.toLowerCase();if(qToks.some((tok)=>fLow.includes(tok))){citedFactIds.push(f.id);matchedSummaries.push(f.text);}
}
let mutatedDirectiveIndex=null;let matchedDirectiveLabel=null;const uLow=utterance.toLowerCase();const isCommand=/\b(patrol|inspect|guard|hold|calibrate|survey|switch|follow|escort|move|directive|station)\b/.test(uLow);if(isCommand){for(const d of directiveEntries){const dToks=extractTokens(d.label);if(dToks.some((t)=>uLow.includes(t))){
mutatedDirectiveIndex=d.id;matchedDirectiveLabel=d.label;if(!citedFactIds.includes(`fact:${pack.slug}:directive:${d.id}`)){
citedFactIds.push(`fact:${pack.slug}:directive:${d.id}`);
matchedSummaries.push(`Directive ${d.id}: ${d.label}`);
}
break;}
}
}
const worldMutated=mutatedDirectiveIndex!==null;const matchedEvidenceFacts=citedFactIds.length;const abstainedUnknown=matchedEvidenceFacts===0&&!worldMutated;const workerTag=`OLLMCK03 ${ollm.workers || 4}-worker`;
let act;let responseActId;let responseActCode;let replyText;if(abstainedUnknown){act="abstain";responseActId="iso24617-2:abstain";responseActCode=7;replyText=`Unknown in ${pack.title} domain catalog — abstaining to prevent hallucination (${workerTag}).`;
}else if(worldMutated){act="confirm";responseActId="iso24617-2:confirm";responseActCode=2;replyText=`Directive updated to "${matchedDirectiveLabel}" for ${npc.name} in ${pack.title} (${workerTag}).`;
}else{act="inform";responseActId="iso24617-2:inform";responseActCode=1;replyText=`${pack.title}: ${matchedSummaries.slice(0, 2).join(" · ")} (${workerTag}).`;
}
const commKappa=fnv64Hex(encoder.encode(`urn:verdant:player:local|${npc.id}|${utterance}|${replyText}`),
);if(scene){if(!Array.isArray(scene.communications))scene.communications=[];scene.communications.push({channel:"PlayerToAgent",sender:"urn:verdant:player:local",recipient:npc.id,act:responseActId,kappa:commKappa,});if(scene.communications.length>32){scene.communications.splice(0,scene.communications.length-32);}
}
return{characterId:npc.id,characterName:npc.name,utterance,detectedLanguage:"en",playerActCode:worldMutated?3:0,responseActCode,act,responseActId,matchedEvidenceFacts,abstainedUnknown,worldMutated,mutatedDirectiveIndex,replyText,reply:replyText,citedFactIds,confidenceMilli:abstainedUnknown?0:940,commKappa,envelopeKappaHex:commKappa,
elapsedUs:ollm.elapsed_us||0,};}
export function createOmegaWorkerAbi({scene,domainPacks,callOmegaApi,fnv64Hex}){return{verdant_wasm_load_domain_pack(rawIdx){const domainIdx=Math.max(0,Math.min(domainPacks.length-1,rawIdx|0));const pack=domainPacks[domainIdx];scene.clearImportedGlb();scene.domainIdx=domainIdx;scene.stageMode="domain";scene.seed=BigInt(pack.seed);scene.player={x:0.0,
y:scene.terrainHeight(0,6.0)+1.55,z:6.0,vy:0.0,vx:0.0,vz:0.0,speed:0.0,facingYaw:Math.PI,airborne:false,};scene.anchor=[...pack.anchor];scene.anchorActive=true;scene.camMode=1;scene.pose={yaw:480,pitch:290,distMm:Math.round(pack.dist*1000),aspectMilli:scene.pose.aspectMilli,};return{domainIdx,pack};},
verdant_wasm_set_npc_directive(rawNpcIdx,rawDirectiveIdx){const pack=domainPacks[scene.domainIdx]||domainPacks[0];const npcIdx=Math.max(0,Math.min(pack.npcs.length-1,rawNpcIdx|0));const labels=["Patrol perimeter","Inspect beacon","Escort explorer","Hold station"];const dIdx=Math.max(0,rawDirectiveIdx|0)%labels.length;pack.npcs[npcIdx].directiveIdx=dIdx;
pack.npcs[npcIdx].directive=labels[dIdx];return{npcIdx,directiveIdx:dIdx,characterId:pack.npcs[npcIdx].id,directiveLabel:labels[dIdx],waypointCount:4,};},verdant_wasm_dialogue_turn_io(npcIdx,utterance,ollm){const pack=domainPacks[scene.domainIdx]||domainPacks[0];return buildGroundedNpcDialogueTurn({scene,pack,npcIdx,utterance,ollm,fnv64Hex});},
verdant_wasm_observer_status_aux(){return scene.getObserverSnapshot();},verdant_wasm_observe_comm_io(sender,recipient,message){const s=sender||"urn:omega:engine";const r=recipient||"urn:omega:studio";const wire=`${s}|${r}|${message || ""}`;
const kappaHex=fnv64Hex(encoder.encode(wire));if(!Array.isArray(scene.communications))scene.communications=[];scene.communications.push({channel:"OrganToOrgan",sender:s,recipient:r,act:"observe-comm",kappa:kappaHex,});if(scene.communications.length>32){scene.communications.splice(0,scene.communications.length-32);}
return kappaHex;},async verdant_wasm_authority_exec_io(request){const mesh=await callOmegaApi("mesh",request||{});return{ok:Boolean(mesh?.ok),backend:"pure-om-2",attestation:(mesh?.stdout||"").slice(0,160),};},};}
