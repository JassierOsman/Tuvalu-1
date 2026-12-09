// Fenua Ola · main application (simulation, plan, 3D model, page interactions).
// VR session and hand tracking: xr-manager.js · gestures: gestures.js · desktop webcam: desktop-hands.js
import * as THREE from 'three';
import { initXR } from './xr-manager.js';
import { GestureEngine } from './gestures.js';
import { DesktopHands } from './desktop-hands.js';
import { WALK_SPEED, TURN_RATE } from './locomotion.js';
{
const $=id=>document.getElementById(id);
/* ---------- debug panel ---------- */
const DBGF={xr:'XR session',hands:'Hand tracking',hand:'Active hand',pinch:'Active pinch',speed:'Forward speed',turn:'Rotation speed',scale:'Scale',fps:'FPS'};
const dbgState={xr:navigator.xr?'not started':'WebXR not available',hands:'off',hand:'—',pinch:'none',speed:0,turn:0,scale:'1:70 · eye level (rig ×1)',fps:0};
function DBG(d){Object.assign(dbgState,d)}
setInterval(()=>{const el=document.getElementById('dbg');if(!el||!el.parentElement.open)return;el.innerHTML=Object.entries(DBGF).map(([k,l])=>{let v=dbgState[k];if(k==='speed')v=(+v).toFixed(2)+' m/s';if(k==='turn')v=Math.round(v)+' °/s';return `<div><dt>${l}</dt><dd>${String(v).replace(/</g,'&lt;')}</dd></div>`}).join('')},250);
/* ---------- table labels for small screens ---------- */
new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document.body,{childList:true,subtree:true});
const FONT='"Inter Variable","Inter",system-ui,sans-serif';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

/* ================= MODEL (metres; x west→east 0..1000, y south→north 0..1800) ================= */
const NX=100,NY=180,CS=10;
const wE=y=>320+40*Math.sin(y/380);
const Wd=y=>170+330*Math.exp(-(((y-900)/470)**2));
const eE=y=>wE(y)+Wd(y);
const TC={y0:980,y1:1760};const SG_END=950;
function hsh(i,j){const h=Math.sin(i*127.1+j*311.7)*43758.5453;return h-Math.floor(h)}
const N=NX*NY,base=new Float32Array(N),kind=new Uint8Array(N),dOcean=new Float32Array(N);
// kind: 0 lagoon,1 lagoon flat,2 land,3 runway,4 TCAP,5 reef flat,6 ocean,7 low core
for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){
 const x=(i+.5)*CS,y=(j+.5)*CS,w=wE(y),e=eE(y),u=(x-w)/(e-w),n=(hsh(i,j)-.5)*.12,id=j*NX+i;let h,k;
 dOcean[id]=e-x;
 if(x<w-140){h=-6-2*hsh(j,i);k=0}
 else if(x<w){ if(y>TC.y0&&y<TC.y1&&x>=w-100){h=3.4;k=4} else {const t=(x-(w-140))/140;h=-1.1+0.95*t*t;k=1} }
 else if(x<=e){h=1.32+0.95*Math.exp(-(((u-.08)/.12)**2))+2.25*Math.exp(-(((u-.92)/.06)**2))+n;k=2;
   if(u>.36&&u<.45&&y>300&&y<1500){h=Math.max(h,2.1);k=3}
   else if(h<1.7)k=7}
 else if(x<e+160){h=-.45+n;k=5}
 else{h=-12;k=6}
 base[id]=h;kind[id]=k}
// ranks
const coreCells=[],sgCells=[],reefCells=[];
for(let id=0;id<N;id++){if(kind[id]===7)coreCells.push(id);if(kind[id]===1)sgCells.push(id);if(kind[id]===5)reefCells.push(id)}
coreCells.sort((a,b)=>base[a]-base[b]);
const coreRank=new Float32Array(N).fill(2);coreCells.forEach((id,r)=>coreRank[id]=r/coreCells.length);
sgCells.sort((a,b)=>{const ia=a%NX,ib=b%NX;return (ib-ia)||((a/NX|0)-(b/NX|0))});
const fillRank=new Float32Array(N);{let r=0;for(let id=0;id<N;id++)if(kind[id]===7||(kind[id]===2&&base[id]<1.75))fillRank[id]=hsh(id%NX+3,id/NX|0)}
// houses
const HOUSES=[];
for(let id=0;id<N;id++){const k=kind[id];if((k===2||k===7)&&dOcean[id]>45&&hsh(id%NX+11,(id/NX|0)+7)<.2)HOUSES.push(id)}
const HH=7,POP=HOUSES.length*HH,TCAP_REFUGE=1500;

const DEF={wall:4.5,fill:70,plat:3000,rd:60,kw:80,sg:850,sp:4,nour:12000,core:80,vaka:240};
const S={alt:3,year:2036,path:0.75,ev:'kt',scale:'eye',p:{...DEF}};
try{const s=JSON.parse(localStorage.getItem('fenua-ola-v1')||'null');if(s&&s.p){Object.assign(S.p,s.p);['alt','year','path','ev','scale'].forEach(k=>{if(s[k]!==undefined)S[k]=s[k]})}}catch(e){}

const ff=Y=>Math.max(0,(Y-2005)/95)**1.5;
const slr=(Y,p)=>p*(ff(Y)-ff(2026));
const EV={ht:.85,kt:1.45,st:1.45};

function model(alt,Y,path,ev,P){
 const t=Y-2026,s=slr(Y,path),el=new Float32Array(base),k2=new Uint8Array(kind);
 let R=0,wallOn=false,newCells=0,supply=0,ret=0,captured=0,conv=0,platCap=0,vakaN=0;
 if(alt===1){wallOn=Y>=2030;const fp=clamp((Y-2028)/22,0,1)*P.fill/100;
  for(let id=0;id<N;id++){if(fillRank[id]>0&&fillRank[id]<fp&&(kind[id]===7||kind[id]===2))el[id]=Math.max(el[id],2.1);
   if(wallOn&&kind[id]!==5&&dOcean[id]>=0&&dOcean[id]<20&&kind[id]>=2)el[id]=Math.max(el[id],P.wall)}}
 if(alt===2)platCap=P.plat*clamp((Y-2034)/16,0,1);
 if(alt===3){
  R=Math.min(.6,.5*P.rd/100*(1-Math.exp(-t/6))+.1*P.kw/200*(1-Math.exp(-t/4)));
  const eff=Math.exp(-(((P.sp-4)/2.6)**2));ret=(.25+.55*eff)*Math.min(1,P.sg/600);
  let V=0;for(let a=0;a<t;a++){const sup=300*(1+2*P.kw/200*(1-Math.exp(-a/5)))*(.5+.5*P.rd/100)+P.nour;V+=sup*ret}
  supply=300*(1+2*P.kw/200*(1-Math.exp(-t/5)))*(.5+.5*P.rd/100);captured=(supply+P.nour)*ret;
  const yMin=SG_END-P.sg;
  for(const id of sgCells){const y=((id/NX|0)+.5)*CS;if(y<yMin||y>SG_END)continue;
   const need=(2.7-el[id])*100;if(V<=0){break}
   if(V>=need){el[id]=2.7;k2[id]=8;V-=need;newCells++}else{el[id]+=V/100;V=0}}
  conv=clamp(t/25,0,1)*P.core/100;
  for(const id of coreCells)if(coreRank[id]<conv)k2[id]=9;
  vakaN=Math.round(P.vaka*clamp((t+1)/12,0,1));
 }
 const lvl=EV[ev]+s,surge=ev==='st'?.45*(1-R):0,wash=ev==='st'&&!wallOn?.7*(1-R):0;
 const levelAt=id=>lvl+surge+(dOcean[id]<90&&dOcean[id]>-200?wash:0);
 const ktAt=EV.kt+s;
 // households
 let flooded=0,dryKT=0,relocated=0;const hstate=new Uint8Array(HOUSES.length);// 0 dry,1 flooded,2 relocated
 HOUSES.forEach((id,n)=>{if(k2[id]===9){hstate[n]=2;relocated++;return}
  const f=levelAt(id)>el[id]+.25;if(f){flooded++;hstate[n]=1}
  if(ktAt<=el[id]+.25)dryKT++});
 const newLandHa=newCells*CS*CS/1e4;
 const vakaHH=Math.min(vakaN,relocated),toLand=Math.min(relocated-vakaHH,Math.floor(newLandHa*30));
 const stranded=relocated-vakaHH-toLand;
 const need=flooded*HH+stranded*HH,cap=TCAP_REFUGE+platCap;
 const unsafe=Math.max(0,need-cap);
 const safe=clamp(1-unsafe/POP,0,1);
 const platHH=Math.min(HOUSES.length-dryKT,Math.floor(platCap/HH));const dailyDry=Math.min(1,(dryKT+vakaHH+toLand+platHH)/HOUSES.length);
 const baseLens=1-.85*s-(ev==='st'&&!wallOn?.05:0);
 const lens=clamp(alt===3?baseLens+.12*P.vaka/400+.1*R/.6-.04*conv:alt===1&&wallOn?baseLens+.05:baseLens,0,1.3);
 let pulaka=2.5*Math.max(0,1-s*1.6);if(alt===1)pulaka*=1-clamp((Y-2028)/22,0,1)*P.fill/100;
 if(alt===3)pulaka+=coreCells.length*conv*100*.35/1e4;
 let hab=50-.3*t;if(alt===1)hab-=.25*t;if(alt===2)hab-=6*clamp((Y-2034)/16,0,1);
 if(alt===3)hab+=35*P.rd/100*(1-Math.exp(-t/8))+10*Math.min(1,P.sg/850)*(1-Math.exp(-t/10))+8*conv;
 return{el,k2,lvl:lvl+surge,levelAt,s,R,newLandHa,captured,supply,safe,dailyDry,lens,pulaka,hab:clamp(hab,0,100),flooded,relocated,vakaN,vakaHH,toLand,platCap,conv,hstate,wallOn,stranded}
}

/* ================= UI STATE ================= */
const NAMES=['Do nothing','Wall and fill','Float','Fenua Ola'];
const COL=['#8a8478','#a6473b','#b08442','#3f6a72'];
let M=null,dirty=true,raf=0;
function save(){try{localStorage.setItem('fenua-ola-v1',JSON.stringify(S))}catch(e){}}
function syncSeg(){document.querySelectorAll('.seg[data-k]').forEach(g=>{const k=g.dataset.k;g.querySelectorAll('button').forEach(b=>{let v=S[k];if(k==='mode')v=V.mode;if(k==='ex')v=V.ex;b.setAttribute('aria-pressed',String(String(v)===b.dataset.v))})})}
function update(){if(raf)return;raf=requestAnimationFrame(()=>{raf=0;M=model(S.alt,S.year,S.path,S.ev,S.p);renderEngine();V.apply(M);syncSeg();save()})}
document.addEventListener('click',e=>{const b=e.target.closest('.seg[data-k] button');if(!b)return;const k=b.parentElement.dataset.k,v=b.dataset.v;
 if(k==='alt')S.alt=+v;else if(k==='year'){S.year=+v;$('year').value=v}else if(k==='path')S.path=+v;else if(k==='ev')S.ev=v;else if(k==='mode'){V.setMode(v);syncSeg();return}else if(k==='ex'){V.setEx(+v);syncSeg();return}else if(k==='scale'){S.scale=v;syncSeg();save();V.onScale&&V.onScale(v);return}
 update()});
const PR=[['wall',v=>v.toFixed(1)+' m'],['fill',v=>v+'%'],['plat',v=>v.toLocaleString()],['rd',v=>v+'%'],['kw',v=>v+' kW'],['sg',v=>v+' m'],['sp',v=>v.toFixed(1)],['nour',v=>v.toLocaleString()+' m³'],['core',v=>v+'%'],['vaka',v=>v+' homes']];
PR.forEach(([k,f])=>{const el=$(k);el.value=S.p[k];$('o_'+k).textContent=f(+el.value);el.addEventListener('input',()=>{S.p[k]=+el.value;$('o_'+k).textContent=f(S.p[k]);update()})});
$('year').value=S.year;$('year').addEventListener('input',e=>{S.year=+e.target.value;update()});
$('reset').onclick=()=>{Object.assign(S.p,DEF);PR.forEach(([k,f])=>{$(k).value=S.p[k];$('o_'+k).textContent=f(S.p[k])});update()};
let playT=null;$('play').onclick=()=>{if(playT){clearInterval(playT);playT=null;$('play').textContent='▶';return}
 if(S.year>=2100)S.year=2026;$('play').textContent='❚❚';playT=setInterval(()=>{S.year++;$('year').value=S.year;update();if(S.year>=2100){clearInterval(playT);playT=null;$('play').textContent='▶'}},120)};

/* ================= ENGINE RENDER ================= */
const pct=v=>Math.round(v*100)+'%';
function renderEngine(){
 $('yv').textContent=S.year;
 ['p1','p2','p3'].forEach((p,i)=>$(p).hidden=S.alt!==i+1);
 const evn={ht:'normal high tide',kt:'king tide',st:'storm'}[S.ev];
 $('read').innerHTML=`<div class="k">${NAMES[S.alt]} · ${S.year} · ${evn}</div><div class="big">${pct(M.safe)}</div><div class="k">of Fongafale's people stay safe in this event (in a dry home, a floating home or a shelter)</div>
 <div class="gr"><div><span>Homes with dry floors at a king tide</span><b>${pct(M.dailyDry)}</b></div><div><span>Sea higher than in 2026 by</span><b>${M.s.toFixed(2)} m</b></div>
 <div><span>Waves calmed by reef frames</span><b>${Math.round(M.R*100)}%</b></div><div><span>New land grown</span><b>${M.newLandHa.toFixed(1)} ha</b></div>
 <div><span>Sand made by the reef / caught by fins, per year</span><b>${Math.round(M.supply)} / ${Math.round(M.captured).toLocaleString()} m³</b></div><div><span>Land growing pulaka</span><b>${M.pulaka.toFixed(1)} ha</b></div>
 <div><span>Fresh water under the island (1 = today)</span><b>${M.lens.toFixed(2)}</b></div><div><span>Wildlife score</span><b>${Math.round(M.hab)} / 100</b></div>
 <div><span>Families moved to floating homes / new land</span><b>${M.vakaHH} / ${M.toLand}</b></div><div><span>Homes flooded right now</span><b>${M.flooded} of ${HOUSES.length}</b></div></div>`;
 drawPlan();drawChart();renderTest()}

const plan=$('plan'),pctx=plan.getContext('2d');let PLT=null;
const KIND=['Deep lagoon','Shallow sandy lagoon','Village land','Airstrip','TCAP raised land (built 2023–25)','Reef flat','Open ocean','Low middle of the island: floods from below','New land grown by the sand fins','Water garden (former low ground)'];
plan.addEventListener('click',e=>{if(!PLT||!M)return;const r=plan.getBoundingClientRect(),i=Math.floor((e.clientX-r.left-PLT.ox)/(CS*PLT.sc)),j=NY-1-Math.floor((e.clientY-r.top-PLT.oy)/(CS*PLT.sc));const pi=$('pinfo');
 if(i<0||j<0||i>=NX||j>=NY){pi.style.display='none';return}const id=j*NX+i,k=M.k2[id],g=M.el[id],w=M.levelAt(id),hq=HOUSES.indexOf(id);
 let t=`<b>${KIND[k]}</b><br>Ground ${g.toFixed(2)} m, water ${w.toFixed(2)} m (above today's average sea): ${g<w?'<b style="color:#a6473b">under water</b>':'dry'}.`;
 if(hq>=0)t+=` A home stands here: ${M.hstate[hq]===2?'its family has moved to a floating home or new land.':M.hstate[hq]===1?'<b style="color:#a6473b">flooded in this event</b>.':'dry.'}`;
 if(k===9)t+=' Pulaka rafts and floating homes sit here, joined by boardwalks.';if(k===8)t+=' Families from the water garden can settle here.';if(k===5&&S.alt===3)t+=' Reef frames stand here, growing stone and calming waves.';
 pi.innerHTML=t+' <span style="color:#4f6467">(click again elsewhere, or outside the map to close)</span>';pi.style.display='block'});

function cellColor(k,h,lv){
 if(h<lv){const d=lv-h;if(k===0||k===6)return d>4?'#2c5f66':'#3f7f86';if(k===5)return '#6f9ea0';return k===9?'#5d8f88':(k===8?'#77a7a4':'#5f97a0')}
 switch(k){case 3:return '#b9b6ad';case 4:return '#ddd3bd';case 5:return '#c98f7a';case 8:return '#e7d9ae';case 9:return '#a9bf8a';default:return h>2.6?'#a9a57e':h>1.9?'#9fae7d':'#b6b98d'}}
function drawPlan(){
 const r=plan.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);if(!r.width)return;
 plan.width=r.width*dpr;plan.height=r.height*dpr;pctx.setTransform(dpr,0,0,dpr,0,0);
 const sc=Math.min((r.width-20)/(NX*CS),(r.height-40)/(NY*CS)),ox=(r.width-NX*CS*sc)/2,oy=24;PLT={sc,ox,oy};
 pctx.fillStyle='#2c5f66';pctx.fillRect(0,0,r.width,r.height);
 const cw=CS*sc+.6;
 for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){const id=j*NX+i;pctx.fillStyle=cellColor(M.k2[id],M.el[id],M.levelAt(id));pctx.fillRect(ox+i*CS*sc,oy+(NY-1-j)*CS*sc,cw,cw)}
 if(S.alt===3){pctx.fillStyle='rgba(217,210,195,.9)';const st=Math.max(2,Math.round(4-S.p.rd/40));for(const id of reefCells){const i=id%NX,j=id/NX|0;if((i+j)%st===0&&S.p.rd>0)pctx.fillRect(ox+i*CS*sc+1,oy+(NY-1-j)*CS*sc+1,cw*.5,cw*.5)}
  pctx.strokeStyle='#6d6a63';pctx.lineWidth=1.2;for(let y=SG_END-S.p.sg;y<SG_END;y+=S.p.sp*8){const x=wE(y)-60;const X=ox+x*sc,Y=oy+(NY*CS-y)*sc;pctx.beginPath();pctx.moveTo(X-8,Y);pctx.lineTo(X,Y-6);pctx.lineTo(X+8,Y);pctx.stroke()}}
 if(S.alt===2&&M.platCap>0){pctx.fillStyle='#b08442';const n=Math.ceil(M.platCap/250);for(let q=0;q<n;q++){const x=120+(q%4)*45,y=520+Math.floor(q/4)*45;pctx.beginPath();pctx.arc(ox+x*sc,oy+(NY*CS-y)*sc,14*sc+2,0,7);pctx.fill()}}
 HOUSES.forEach((id,n)=>{const st=M.hstate[n];if(st===2)return;const i=id%NX,j=id/NX|0;pctx.fillStyle=st?'#a6473b':'#f6f1e6';pctx.fillRect(ox+(i+.25)*CS*sc,oy+(NY-1-j+.25)*CS*sc,Math.max(2,cw*.55),Math.max(2,cw*.55))});
 if(S.alt===3){pctx.fillStyle='#8a6a48';let c=0;for(const id of coreCells){if(c>=M.vakaN)break;if(M.k2[id]!==9||(id%3))continue;const i=id%NX,j=id/NX|0;pctx.beginPath();pctx.arc(ox+(i+.5)*CS*sc,oy+(NY-1-j+.5)*CS*sc,Math.max(2,cw*.45),0,7);pctx.fill();c++}}
 pctx.font=`600 12px ${FONT}`;pctx.fillStyle='#ecece4';pctx.fillText('Lagoon',ox+8,oy+16);pctx.textAlign='right';pctx.fillText('Ocean',ox+NX*CS*sc-8,oy+16);pctx.textAlign='left';
 pctx.font=`12px ${FONT}`;pctx.fillText('N ↑ · 200 m',ox+8,r.height-10);pctx.fillStyle='#e6c9bf';pctx.fillText('▪ flooded home',ox+92,r.height-10);pctx.fillStyle='#ecece4';pctx.fillText('· click the map',ox+190,r.height-10)}

const chartEl=$('chart');
function series(alt){const out=[];for(let Y=2026;Y<=2100;Y+=2){out.push([Y,model(alt,Y,S.path,'kt',S.p).dailyDry])}return out}
let chartCache='';
function drawChart(){
 const key=JSON.stringify([S.path,S.p]);const W=chartEl.clientWidth,H=chartEl.clientHeight;if(!W)return;
 if(key!==chartCache||!drawChart.data){drawChart.data=[0,1,2,3].map(series);chartCache=key}
 const L=44,R=10,T=10,B=26,x=Y=>L+(Y-2026)/74*(W-L-R),y=v=>T+(1-v)*(H-T-B);
 let s=`<g font-size="11" fill="currentColor" font-family='${FONT}' opacity=".7">`;
 [0,.5,1].forEach(v=>{s+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".18"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end">${v*100}%</text>`});
 [2026,2050,2076,2100].forEach(Y=>s+=`<text x="${x(Y)}" y="${H-8}" text-anchor="middle">${W<360&&Y===2076?'':Y}</text>`);
 s+=`</g><line x1="${x(S.year)}" x2="${x(S.year)}" y1="${T}" y2="${H-B}" stroke="currentColor" opacity=".35" stroke-dasharray="3 3"/>`;
 drawChart.data.forEach((d,a)=>{s+=`<polyline fill="none" stroke="${COL[a]}" stroke-width="${a===S.alt?3:1.6}" points="${d.map(p=>x(p[0])+','+y(p[1])).join(' ')}"/>`;
  const lp=d[d.length-1];});
 chartEl.innerHTML=`<svg viewBox="0 0 ${W} ${H}" style="color:var(--ink)">${s}</svg>`;
 if(!chartEl.nextElementSibling){const lg=document.createElement('div');lg.className='legend';lg.innerHTML=NAMES.map((n,a)=>`<span><i style="background:${COL[a]}"></i>${n}</span>`).join('');chartEl.after(lg)}}
new ResizeObserver(()=>{if(M){drawPlan();drawChart()}}).observe(plan);

function renderTest(){
 const yrs=[2027,2036,2076],rows=[];
 const head=`<thead><tr><th>Alternative</th>${yrs.map(Y=>`<th>After ${Y-2026} year${Y-2026>1?'s':''} · ${Y}<br>dry homes at king tide / people safe in a storm</th>`).join('')}<th>New land by 2076</th><th>Wildlife score 2076</th></tr></thead>`;
 const res=[0,1,2,3].map(a=>yrs.map(Y=>[model(a,Y,S.path,'kt',S.p),model(a,Y,S.path,'st',S.p)]));
 const body=res.map((r,a)=>`<tr><td>${NAMES[a]}${a===3?' (selected)':''}</td>${r.map(([k,s])=>`<td>${pct(k.dailyDry)} / ${pct(s.safe)}</td>`).join('')}<td>${r[2][0].newLandHa.toFixed(1)} ha</td><td>${Math.round(r[2][0].hab)}</td></tr>`).join('');
 $('testTable').className='stack';$('testTable').innerHTML=head+'<tbody>'+body+'</tbody>';
 $('testTitle').textContent=`On the ${S.path} m path in 2076, ${pct(res[3][2][0].dailyDry)} of homes stay dry at king tide with Fenua Ola, against ${pct(res[0][2][0].dailyDry)} if nothing changes`;
 const a=res[1][2][0],c=res[3][2][0];
 const f=res[2][2][0];$('finding').textContent=`By 2076, Wall and fill keeps ${pct(a.dailyDry)} of homes dry at king tide but grows no land, buries ${(2.5-a.pulaka).toFixed(1)} ha of pulaka gardens and its wildlife score falls to ${Math.round(a.hab)}. Float keeps ${pct(f.dailyDry)} dry by moving people onto platforms that shade the lagoon (wildlife score ${Math.round(f.hab)}) and leaves the core to flood. Fenua Ola keeps ${pct(c.dailyDry)} dry, grows ${c.newLandHa.toFixed(1)} ha of land, calms waves by ${Math.round(c.R*100)}% and raises the wildlife score to ${Math.round(c.hab)}. Its weakness: until the fins have grown land, it relies on floating homes and the TCAP shelter.`}

/* ================= 3D / VR VIEWER ================= */
const V=(function(){
 const api={mode:'orbit',ex:3,apply(){},setMode(){},setEx(){}};
 const wrap=$('viewer');
 if(typeof THREE==='undefined'){$('hud').textContent='The 3D library did not load.';return api}
 if(THREE.ColorManagement)THREE.ColorManagement.legacyMode=false;
 let renderer;
 try{renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'})}catch(e){$('hud').textContent='WebGL is not available in this browser.';return api}
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.outputEncoding=THREE.sRGBEncoding;
 renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local-floor');
 wrap.prepend(renderer.domElement);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0xcfdcdc);scene.fog=new THREE.Fog(0xcfdcdc,2600,7000);
 const camera=new THREE.PerspectiveCamera(55,1,.1,8000);
 const dolly=new THREE.Group();dolly.add(camera);scene.add(dolly);
 scene.add(new THREE.HemisphereLight(0xf2f4ee,0x5a6a5c,.85));
 const sun=new THREE.DirectionalLight(0xfff3df,.9);sun.position.set(-600,900,400);scene.add(sun);

 const W2=(x,y)=>[x-500,900-y];
 // terrain
 const tg=new THREE.PlaneGeometry(1000,1800,NX,NY);tg.rotateX(-Math.PI/2);
 const tpos=tg.attributes.position,tcol=new Float32Array(tpos.count*3);tg.setAttribute('color',new THREE.BufferAttribute(tcol,3));
 const terrain=new THREE.Mesh(tg,new THREE.MeshLambertMaterial({vertexColors:true}));scene.add(terrain);
 const seabed=new THREE.Mesh(new THREE.PlaneGeometry(9000,9000).rotateX(-Math.PI/2),new THREE.MeshLambertMaterial({color:0x1d4a4f}));seabed.position.y=-12.5;scene.add(seabed);
 const wg=new THREE.PlaneGeometry(9000,9000,1,1).rotateX(-Math.PI/2);
 const water=new THREE.Mesh(wg,new THREE.MeshPhongMaterial({color:0x245e66,transparent:true,opacity:.8,shininess:70,specular:0x6f9fa3,depthWrite:false}));scene.add(water);
 const C=new THREE.Color();
 function vColor(k,h,lv){const c=cellColor(k,h,999);C.set(c);if(h<lv-0.02){C.lerp(new THREE.Color(0x3b7f86),.15)}return C}
 // helper: merge geometries (non-indexed)
 function merge(gs){let n=0;gs=gs.map(g=>{const q=g.index?g.toNonIndexed():g;n+=q.attributes.position.count;return q});
  const p=new Float32Array(n*3),nr=new Float32Array(n*3);let o=0;gs.forEach(g=>{p.set(g.attributes.position.array,o*3);nr.set(g.attributes.normal.array,o*3);o+=g.attributes.position.count});
  const m=new THREE.BufferGeometry();m.setAttribute('position',new THREE.BufferAttribute(p,3));m.setAttribute('normal',new THREE.BufferAttribute(nr,3));return m}
 function bar(a,b,r){const d=new THREE.Vector3().subVectors(b,a),L=d.length(),g=new THREE.CylinderGeometry(r,r,L,5);g.translate(0,L/2,0);
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());g.applyQuaternion(q);g.translate(a.x,a.y,a.z);return g}
 const P4=[new THREE.Vector3(-2,0,-1.15),new THREE.Vector3(2,0,-1.15),new THREE.Vector3(0,0,2.3),new THREE.Vector3(0,3.3,0)];
 const tetra=merge([[0,1],[1,2],[2,0],[0,3],[1,3],[2,3]].map(([a,b])=>bar(P4[a],P4[b],.09)));
 const mk=(geo,col,max,o={})=>{const m=new THREE.InstancedMesh(geo,new THREE.MeshLambertMaterial({color:col,...o}),max);m.count=0;m.frustumCulled=false;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(m);return m};
 const roofG=new THREE.ConeGeometry(5.6,3.2,4);roofG.rotateY(Math.PI/4);
 const frameG=merge([[-3.4,-3.4],[3.4,-3.4],[3.4,3.4],[-3.4,3.4]].map(([x,z])=>{const g=new THREE.BoxGeometry(.25,2.6,.25);g.translate(x,1.3,z);return g}));
 const I={
  house:mk(new THREE.BoxGeometry(8,3,6),0xffffff,HOUSES.length+700),
  hroof:mk(new THREE.ConeGeometry(5.6,2.2,4).rotateY(Math.PI/4),0x9b8f7a,HOUSES.length+700),
  lattice:mk(tetra,0x8a8478,2600),
  crust:mk(new THREE.IcosahedronGeometry(1,1),0xd9d2c3,2600,{flatShading:true}),
  coral:mk(new THREE.SphereGeometry(1,7,5),0xffffff,2600),
  fin:mk(new THREE.BoxGeometry(14,1.4,.5),0xb9ad94,900),
  raft:mk(new THREE.CylinderGeometry(2.3,2.3,.35,6),0x6f8f4a,2400),
  hull:mk(new THREE.CylinderGeometry(4.4,3.6,1.2,6),0x8a6a48,420),
  deck:mk(new THREE.CylinderGeometry(4.7,4.7,.22,6),0xb8a07a,420),
  frame:mk(frameG,0x5b4a3a,420),
  roof:mk(roofG,0xc9b27c,420),
  pile:mk(new THREE.CylinderGeometry(.28,.28,9,6),0x6d6a63,420),
  walk:mk(new THREE.BoxGeometry(1,.18,1),0x9c8462,1400),
  canoe:mk(new THREE.BoxGeometry(6,.5,1.1),0x6b4f35,80),
  shrub:mk(new THREE.SphereGeometry(1,7,5),0x3f5f3a,1500),
  trunk:mk(new THREE.CylinderGeometry(.16,.26,10,5),0x7b6a55,700),
  crown:mk(new THREE.SphereGeometry(3.2,7,4).scale(1,.45,1),0x4f6f3f,700),
  wall:mk(new THREE.BoxGeometry(6,1,10),0x8f8b82,NY),
  plat:mk(new THREE.CylinderGeometry(24,24,2.2,6),0xb08442,40),
  pbld:mk(new THREE.BoxGeometry(16,8,12),0xe8e2d6,80),
  buoy:mk(new THREE.SphereGeometry(1.2,10,8),0xa6473b,20)};
 const O=new THREE.Object3D();
 function put(m,n,x,y,z,sx=1,sy=1,sz=1,ry=0){O.position.set(x,y,z);O.scale.set(sx,sy,sz);O.rotation.set(0,ry,0);O.updateMatrix();m.setMatrixAt(n,O.matrix)}
 // palms (static picks)
 const PALMS=[];for(let id=0;id<N;id++){if((kind[id]===2||kind[id]===7)&&hsh(id%NX+31,(id/NX|0)+5)<.11)PALMS.push(id)}PALMS.length=Math.min(PALMS.length,700);
 // init colours
 for(let n=0;n<I.house.instanceMatrix.count;n++)I.house.setColorAt(n,C.set(0xefe9dc));
 for(let n=0;n<2600;n++)I.coral.setColorAt(n,C.set([0xc98f7a,0xd7a35f,0x9c6f8f,0xd9826e][n%4]));
 const cellXY=id=>[(id%NX+.5)*CS,((id/NX|0)+.5)*CS];
 let EX=3,curM=null,groundMeshes=[terrain];
 let elevGrid=base;
 function gH(x,y){const i=clamp(Math.floor(x/CS),0,NX-1),j=clamp(Math.floor(y/CS),0,NY-1);return elevGrid[j*NX+i]}

 function apply(m){curM=m;elevGrid=m.el;const ex=EX,lv=m.lvl;
  // terrain
  for(let v=0;v<tpos.count;v++){const ix=v%(NX+1),iz=Math.floor(v/(NX+1));const mx=ix*CS,my=1800-iz*CS;
   let s=0,c=0,kk=0,hm=-99;for(const[dx,dy]of[[-5,-5],[5,-5],[-5,5],[5,5]]){const i=Math.floor((mx+dx)/CS),j=Math.floor((my+dy)/CS);if(i<0||j<0||i>=NX||j>=NY)continue;const id=j*NX+i;s+=m.el[id];c++;if(m.el[id]>hm){hm=m.el[id];kk=m.k2[id]}}
   const h=c?s/c:-12;tpos.setY(v,h*ex);const cc=vColor(kk,h,lv);tcol[v*3]=cc.r;tcol[v*3+1]=cc.g;tcol[v*3+2]=cc.b}
  tpos.needsUpdate=true;tg.attributes.color.needsUpdate=true;tg.computeVertexNormals();tg.computeBoundingSphere();tg.computeBoundingBox();
  water.position.y=lv*ex;seabed.position.y=-12.5*ex;
  const t=S.year-2026,alt=S.alt;
  // houses
  let n=0;HOUSES.forEach((id,q)=>{if(m.hstate[q]===2)return;const[x,y]=cellXY(id),[X,Z]=W2(x,y),h=m.el[id]*ex,ry=hsh(id,3)*.6;
   put(I.house,n,X,h+1.5,Z,1,1,1,ry);put(I.hroof,n,X,h+4.1,Z,1,1,1,ry);I.house.setColorAt(n,C.set(m.hstate[q]===1?0xa6473b:0xefe9dc));n++});
  // homes moved to grown land
  if(alt===3&&m.toLand>0){let c=0;for(const id of sgCells){if(c>=m.toLand)break;if(m.k2[id]!==8||id%2)continue;const[x,y]=cellXY(id),[X,Z]=W2(x,y),h=m.el[id]*ex;put(I.house,n,X,h+1.5,Z,.9,1,.9);put(I.hroof,n,X,h+4.1,Z,.9,1,.9);I.house.setColorAt(n,C.set(0xf4ead2));n++;c++}}
  I.house.count=I.hroof.count=n;I.house.instanceMatrix.needsUpdate=I.hroof.instanceMatrix.needsUpdate=true;if(I.house.instanceColor)I.house.instanceColor.needsUpdate=true;
  // palms
  PALMS.forEach((id,q)=>{const[x,y]=cellXY(id),[X,Z]=W2(x,y),h=m.el[id]*ex,ox=(hsh(id,9)-.5)*6,oz=(hsh(9,id)-.5)*6;put(I.trunk,q,X+ox,h+5,Z+oz);put(I.crown,q,X+ox,h+10,Z+oz)});I.trunk.count=I.crown.count=PALMS.length;I.trunk.instanceMatrix.needsUpdate=I.crown.instanceMatrix.needsUpdate=true;
  // reef lattice
  let L=0;if(alt===3&&S.p.rd>0){const sp=Math.round(26-14*S.p.rd/100);const g=1-Math.exp(-t/10),pow=.4+.6*S.p.kw/200;
   for(let y=8;y<1800&&L<2600;y+=sp){const row=Math.round(y/sp);for(let x=eE(y)+12+(row%2)*sp/2;x<eE(y)+150&&L<2600;x+=sp){const h=-.45*ex,[X,Z]=W2(x,y),ry=hsh(row,x)*6;
     put(I.lattice,L,X,h,Z,1,1,1,ry);const cs=.3+1.5*g*pow;put(I.crust,L,X,h+1.2,Z,cs*1.3,cs*.9,cs*1.3,ry);const co=Math.min(1.6,.05+2*g*pow*hsh(L,7));put(I.coral,L,X+1.2,h+.6+co*.4,Z+.8,co,co*.7,co);L++}}}
  I.lattice.count=I.crust.count=I.coral.count=L;['lattice','crust','coral'].forEach(k=>I[k].instanceMatrix.needsUpdate=true);
  // fins
  let F=0;if(alt===3&&S.p.sg>0){const step=S.p.sp*6;for(let y=SG_END-S.p.sg;y<SG_END;y+=step){for(let r=0;r<4;r++){const x=wE(y)-25-r*28,yy=y+(r%2)*step/2;const h=gH(x,yy),[X,Z]=W2(x,yy);const yv=Math.max(h,-1.1)*ex+.3;
    put(I.fin,F++,X-5,yv,Z,1,1,1,.6);put(I.fin,F++,X+5,yv,Z,1,1,1,-.6);if(F>=898)break}if(F>=898)break}}
  I.fin.count=F;I.fin.instanceMatrix.needsUpdate=true;
  // shrubs on grown land edge
  let SH=0;if(alt===3)for(const id of sgCells){if(SH>=1500)break;if(m.k2[id]!==8)continue;const[x,y]=cellXY(id);if(m.k2[id-1]===8&&hsh(id,2)>.35)continue;const[X,Z]=W2(x,y),s=1.2+1.4*hsh(id,5);put(I.shrub,SH++,X,m.el[id]*ex+s*.6,Z,s,s*.8,s)}
  I.shrub.count=SH;I.shrub.instanceMatrix.needsUpdate=true;
  // breathing core: vaka fale + rafts + boardwalk
  let VK=0,RF=0,WK=0,CN=0;const vk=[],spine=[];
  if(alt===3){for(const id of coreCells){if(m.k2[id]!==9)continue;const[x,y]=cellXY(id),lvc=m.levelAt(id),g=m.el[id],[X,Z]=W2(x,y);
    if(VK<m.vakaN&&id%3===0){const fl=Math.max(g+.35,lvc+.2)*ex;const ry=Math.PI/6;
     put(I.hull,VK,X,fl+.6,Z,1,1,1,ry);put(I.deck,VK,X,fl+1.3,Z,1,1,1,ry);put(I.frame,VK,X,fl+1.4,Z,1,1,1,0);put(I.roof,VK,X,fl+5.6,Z,1,1,1,0);put(I.pile,VK,X+4.2,g*ex+4.5,Z+2.4);vk.push([X,fl+1.4,Z]);VK++}
    else if(RF<2400){const fl=Math.max(g+.1,lvc+.05)*ex;put(I.raft,RF++,X-2.4,fl,Z-2.4);if(RF<2400)put(I.raft,RF++,X+2.4,fl,Z+2.4)}}
   const seg=(a,b,w)=>{if(WK>=1400)return;const dx=b[0]-a[0],dz=b[2]-a[2],d=Math.hypot(dx,dz);if(d<.5)return;O.position.set((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);O.rotation.set(0,Math.atan2(-dz,dx),Math.atan2(b[1]-a[1],d)*(dx>=0?1:-1));O.scale.set(d+.6,1,w);O.updateMatrix();I.walk.setMatrixAt(WK++,O.matrix)};
   const wy=(x,y)=>{const id=clamp(Math.floor(y/CS),0,NY-1)*NX+clamp(Math.floor(x/CS),0,NX-1);return Math.max(m.el[id]+.3,m.levelAt(id)+.25)*ex};
   for(let j=0;j<NY;j+=3){let sx=0,c=0;for(let i=0;i<NX;i++){if(m.k2[j*NX+i]===9){sx+=i;c++}}if(c){const x=(sx/c+.5)*CS,y=(j+.5)*CS,[X,Z]=W2(x,y);spine.push([X,wy(x,y),Z,x,y])}}
   for(let q=1;q<spine.length;q++)seg(spine[q-1],spine[q],2.6);
   for(let q=0;q<spine.length;q+=4){const s=spine[q],y=s[4];let found=null;
    for(let d=10;d<220&&found===null;d+=10)for(const sg of[-1,1]){const xx=s[3]+sg*d,id=clamp(Math.floor(y/CS),0,NY-1)*NX+clamp(Math.floor(xx/CS),0,NX-1);if(m.k2[id]!==9&&kind[id]!==5&&kind[id]!==6&&m.el[id]>m.levelAt(id)+.1){found=xx+sg*6;break}}
    if(found!==null){const[X,Z]=W2(found,y);seg(s,[X,wy(found,y),Z],2)}}
   for(const v of vk){let best=null,bd=1e9;for(const s of spine){const d=(s[0]-v[0])**2+(s[2]-v[2])**2;if(d<bd){bd=d;best=s}}if(best&&bd<160*160)seg([v[0],v[1]-.1,v[2]],[best[0],best[1],best[2]],1.6)}
   for(let q=2;q<spine.length;q+=6){const s=spine[q];put(I.canoe,CN++,s[0]+5,lv*ex+.25,s[2]+3,1,1,1,.4)}}
  api.vaka=vk;api.spine=spine;I.canoe.count=CN;I.canoe.instanceMatrix.needsUpdate=true;
  ['hull','deck','frame','roof','pile'].forEach(k=>{I[k].count=VK;I[k].instanceMatrix.needsUpdate=true});I.raft.count=RF;I.raft.instanceMatrix.needsUpdate=true;I.walk.count=WK;I.walk.instanceMatrix.needsUpdate=true;
  // wall
  let WL=0;if(alt===1&&m.wallOn){for(let j=0;j<NY;j++){const y=(j+.5)*CS,x=eE(y)-8,[X,Z]=W2(x,y),h0=gH(x,y),top=S.p.wall;put(I.wall,WL++,X,(h0+top)/2*ex,Z,1,Math.max(.1,(top-h0+1)*ex),1)}}
  I.wall.count=WL;I.wall.instanceMatrix.needsUpdate=true;
  // platform
  let PL=0,PB=0;if(alt===2&&m.platCap>0){const nh=Math.min(40,Math.ceil(m.platCap/250));for(let q=0;q<nh;q++){const x=110+(q%4)*44+(Math.floor(q/4)%2)*22,y=480+Math.floor(q/4)*38,[X,Z]=W2(x,y);put(I.plat,PL++,X,lv*ex+.6,Z,1,1,1,Math.PI/6);if(PB<80){put(I.pbld,PB++,X,lv*ex+5.6,Z,1,1,1,q*.4)}}}
  I.plat.count=PL;I.pbld.count=PB;I.plat.instanceMatrix.needsUpdate=I.pbld.instanceMatrix.needsUpdate=true;
  // sensor buoys
  let B=0;if(alt===3){for(const y of[200,500,800,1100,1400,1700]){let[X,Z]=W2(eE(y)+170,y);put(I.buoy,B++,X,lv*ex+.6,Z);[X,Z]=W2(wE(y)-150,y);put(I.buoy,B++,X,lv*ex+.6,Z)}}I.buoy.count=B;I.buoy.instanceMatrix.needsUpdate=true;
  groundMeshes=[terrain,I.deck,I.walk,I.plat];
  hud();vrHud()}
 api.apply=apply;

 // ---------- sizing ----------
 function size(){if(renderer.xr.isPresenting)return;const w=wrap.clientWidth,h=wrap.clientHeight;renderer.setSize(w,h,false);renderer.domElement.style.width=w+'px';renderer.domElement.style.height=h+'px';camera.aspect=w/h;camera.updateProjectionMatrix()}
 new ResizeObserver(size).observe(wrap);size();

 // ---------- orbit ----------
 const orb={tx:-40,ty:0,tz:60,r:1050,th:-.75,ph:.88};
 function orbitCam(){dolly.position.set(0,0,0);dolly.rotation.set(0,0,0);const{tx,ty,tz,r,th,ph}=orb;camera.position.set(tx+r*Math.sin(ph)*Math.sin(th),ty+r*Math.cos(ph),tz+r*Math.sin(ph)*Math.cos(th));camera.lookAt(tx,ty,tz)}
 const ptrs=new Map();let lastPinch=0,drag=null;
 const cv=renderer.domElement;cv.tabIndex=0;
 cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});drag={b:e.button,shift:e.shiftKey};if(api.mode==='tour')setMode('orbit')});
 cv.addEventListener('pointermove',e=>{const p=ptrs.get(e.pointerId);if(!p)return;const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
  if(ptrs.size===2){const a=[...ptrs.values()],d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);if(lastPinch&&api.mode==='orbit')orb.r=clamp(orb.r*lastPinch/d,60,4000);lastPinch=d;if(api.mode==='orbit')pan(dx/2,dy/2);return}
  if(api.mode==='walk'){walk.yaw-=dx*.004;walk.pitch=clamp(walk.pitch-dy*.004,-1.2,1.2);return}
  if(drag&&(drag.b===2||drag.shift))pan(dx,dy);else{orb.th-=dx*.006;orb.ph=clamp(orb.ph-dy*.006,.12,1.5)}});
 const up=e=>{ptrs.delete(e.pointerId);lastPinch=0};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
 cv.addEventListener('contextmenu',e=>e.preventDefault());
 cv.addEventListener('wheel',e=>{if(api.mode!=='orbit')return;e.preventDefault();orb.r=clamp(orb.r*Math.exp(e.deltaY*.0012),60,4000)},{passive:false});
 function pan(dx,dy){const s=orb.r*.0016;orb.tx-=(Math.cos(orb.th)*dx+Math.sin(orb.th)*dy)*s;orb.tz-=(-Math.sin(orb.th)*dx+Math.cos(orb.th)*dy)*s}
 const ray=new THREE.Raycaster(),v2=new THREE.Vector2();
 cv.addEventListener('dblclick',e=>{const r=cv.getBoundingClientRect();v2.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(v2,camera);const h=ray.intersectObject(terrain)[0];if(h){walk.x=h.point.x;walk.z=h.point.z;walk.yaw=orb.th+Math.PI;walk.fromClick=1;setMode('walk')}});


 // ---------- click to explain ----------
 const INFO={house:['Existing home','A family home on the ground today. Red means its floor is under water at the chosen water level.'],hroof:['Existing home','A family home on the ground today. Red means its floor is under water at the chosen water level.'],
  hull:['Floating home (vaka fale)','A home for one household that rests on the ground at low water and floats when water rises. Its hull holds a rain tank.'],deck:['Floating home (vaka fale)','You can stand on its deck. It rises with king tides and storms instead of flooding.'],frame:['Floating home (vaka fale)','Open sides let the sea breeze through, like a traditional fale.'],roof:['Floating home (vaka fale)','A light thatch roof that collects rain into the tank below.'],
  pile:['Guide pile','A post driven into the ground. The home slides up and down it, so it floats straight up and cannot drift away.'],
  raft:['Pulaka raft','A floating garden bed. Pulaka (giant swamp taro) grows in compost watered by rain, so its roots stay above the salty water.'],
  lattice:['Reef frame','A steel frame on the reef. A weak solar-powered current makes stone grow on it. It calms waves and gives shell creatures and corals a home.'],crust:['Reef frame: grown stone','Minerals from seawater coat the frame. The crust thickens over the years.'],coral:['Coral on a reef frame','Corals settle on the grown stone. More reef life means more sand for the island.'],
  fin:['Sand fin','A V-shaped wall, mostly under water. Waves slow down behind it and drop their sand, building new land over the years.'],
  walk:['Floating boardwalk','The way people get around the water garden. It rises with the tide and links every group of homes to dry land.'],canoe:['Canoe (paopao)','For reaching pulaka rafts and outer homes.'],
  shrub:['Salt-tolerant shrubs','Planted on the new land to hold the sand in place and shelter birds.'],trunk:['Coconut palm','Part of the existing island.'],crown:['Coconut palm','Part of the existing island.'],
  wall:['Sea wall (Wall and fill option)','Stops storm waves from the ocean, but not water rising through the ground. It can also starve the beach of sand.'],
  plat:['Floating platform (Float option)','A large floating base for housing in the lagoon. It keeps people dry but shades the lagoon floor.'],pbld:['Floating platform housing','Apartment blocks on the lagoon platform.'],buoy:['Sensor buoy','Measures tide, salt and sand every day, so the design can be adjusted each year.']};
 const pickList=Object.keys(INFO);let down=null;
 cv.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]});
 cv.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5||api.mode==='tour')return;down=null;
  const r=cv.getBoundingClientRect();v2.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);camera.updateMatrixWorld();ray.setFromCamera(v2,camera);ray.far=5000;
  const objs=pickList.map(k=>I[k]).filter(o=>o.count>0).concat([terrain]);const h=ray.intersectObjects(objs,false)[0];if(!h)return;let t,d;
  if(h.object===terrain){const x=h.point.x+500,y=900-h.point.z,i=clamp(Math.floor(x/CS),0,NX-1),j=clamp(Math.floor(y/CS),0,NY-1),id=j*NX+i;t=KIND[curM.k2[id]];const g=curM.el[id],w=curM.levelAt(id);d=`Ground ${g.toFixed(2)} m, water ${w.toFixed(2)} m above today's average sea: ${g<w?'under water.':'dry.'}`}
  else{const k=pickList.find(k=>I[k]===h.object);[t,d]=INFO[k];if(k==='house'||k==='hroof'){const fl=I.house.instanceColor&&I.house.instanceColor.getX(h.instanceId)>0.3&&I.house.instanceColor.getY(h.instanceId)<0.2;d+=fl?' This one is flooded now.':' This one is dry now.'}}
  $('infoT').innerHTML=`<b>${t}</b>${d}`;$('info').style.display='block'});
 $('infoX').onclick=()=>$('info').style.display='none';

 // ---------- walk ----------
 const walk={x:-60,z:-60,yaw:2.4,pitch:-.1,keys:{}};
 const DOWN=new THREE.Vector3(0,-1,0),UPV=new THREE.Vector3();
 function standY(X,Z){ray.set(UPV.set(X,800,Z),DOWN);ray.far=2000;const h=ray.intersectObjects(groundMeshes,false)[0];if(!h)return null;if(h.object===terrain&&h.point.y<water.position.y+.02)return null;return h.point.y}
 function groundY(X,Z){const y=standY(X,Z);return y!==null?y:water.position.y}
 function startSpot(){const c=[];if(api.spine&&api.spine.length){const s=api.spine[Math.floor(api.spine.length/2)];c.push([s[0],s[2]])}c.push([50,0],[-241,-400],[-241,-300]);for(const p of c)if(standY(p[0],p[1])!==null)return p;return c[0]}
 let toastT=0;function toast(t){const el=$('toast');el.textContent=t;el.style.display='block';clearTimeout(toastT);toastT=setTimeout(()=>el.style.display='none',1800)}
 addEventListener('keydown',e=>{if(api.mode!=='walk'||/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))return;walk.keys[e.key.toLowerCase()]=1;if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(e.key.toLowerCase()))e.preventDefault()});
 addEventListener('keyup',e=>{walk.keys[e.key.toLowerCase()]=0});
 const padState={};$('pad').querySelectorAll('button').forEach(b=>{const m=b.dataset.m;b.addEventListener('pointerdown',e=>{e.preventDefault();padState[m]=1});['pointerup','pointerleave','pointercancel'].forEach(ev=>b.addEventListener(ev,()=>padState[m]=0))});
 function walkStep(dt){const k=walk.keys,kf=(k.w||k.arrowup||padState.f?1:0)-(k.s||k.arrowdown||padState.b?1:0),st=(k.d?1:0)-(k.a?1:0),kt=(k.arrowright||padState.r?1:0)-(k.arrowleft||padState.l?1:0);
  const g=deskCmd,f=kf||(g.walk?1:0),tr=kt||g.turn;
  walk.yaw-=kt?kt*dt*1.6:g.turn*TURN_RATE*dt;const sp=(kf||st)?(k.shift?14:5)*dt:WALK_SPEED*dt;
  DBG({speed:f||st?sp/dt:0,turn:tr?(kt?1.6:TURN_RATE)*180/Math.PI*tr:0});  const nx=clamp(walk.x+(-Math.sin(walk.yaw)*f+Math.cos(walk.yaw)*st)*sp,-490,490),nz=clamp(walk.z+(-Math.cos(walk.yaw)*f-Math.sin(walk.yaw)*st)*sp,-890,890);
  if(f||st){if(standY(nx,nz)!==null||standY(walk.x,walk.z)===null){walk.x=nx;walk.z=nz}else toast('Open water ahead: follow a boardwalk')}
  dolly.position.set(walk.x,groundY(walk.x,walk.z),walk.z);dolly.rotation.set(0,0,0);camera.position.set(0,1.65,0);camera.rotation.set(walk.pitch,walk.yaw,0,'YXZ')}

 // ---------- tour ----------
 const TOUR=[
  {t:'The whole island',d:'Fongafale between the calm lagoon (left) and the open ocean (right). The model shows a simplified 1.8 km stretch of the real 12 km island.',p:[-900,700,900],l:[0,0,0]},
  {t:'Reef frames',d:'Steel frames on the reef grow a stone crust from seawater, using a weak current from solar panels. They calm waves and give shell creatures a home.',p:[420,45,-120],l:[300,0,-60],at:'reef'},
  {t:'The ocean ridge',d:'Storm waves wash over this bank of coral gravel. The reef frames in front take some of their power away.',p:[260,40,140],l:[150,5,40]},
  {t:'Water garden',d:'The lowest ground floods from below. Instead of filling it with sand, it becomes a water garden of floating pulaka beds, crossed by floating boardwalks.',p:[40,60,-260],l:[60,0,-160],at:'core'},
  {t:'Floating homes',d:'Vaka fale rest on the ground at low water and float up their guide posts at king tide. Each keeps its own rain tank.',p:[0,0,0],l:[0,0,0],at:'vaka'},
  {t:'Sand fins',d:'V-shaped fins in the lagoon slow the waves so the shell sand they carry drops, and a sand bank grows towards the shore.',p:[-330,40,250],l:[-210,0,180]},
  {t:'New land',d:'By year 50 the fins have grown new land, edged with salt-tolerant shrubs. Floating homes can be towed here and settled.',p:[-300,90,420],l:[-170,0,240]}];
 let tourT=0,tourI=0;const cap=$('cap');
 function tourPose(i){const s=TOUR[i];if(s.at==='vaka'&&api.vaka&&api.vaka.length){const v=api.vaka[Math.min(4,api.vaka.length-1)];return{p:[v[0]+26,v[1]+14,v[2]+26],l:[v[0],v[1],v[2]]}}return{p:s.p.map((v,k)=>k===1?v*(EX/3+.3):v),l:s.l}}
 const TP=new THREE.Vector3(),TL=new THREE.Vector3(),CL=new THREE.Vector3();
 function tourStep(dt){tourT+=dt;if(tourT>7){tourT=0;tourI=(tourI+1)%TOUR.length;showCap()}const ps=tourPose(tourI);TP.set(...ps.p);TL.set(...ps.l);dolly.position.set(0,0,0);dolly.rotation.set(0,0,0);camera.position.lerp(TP,Math.min(1,dt*1.4));CL.lerp(TL,Math.min(1,dt*1.8));camera.lookAt(CL)}
 function showCap(){const s=TOUR[tourI];cap.innerHTML=`<b>${tourI+1} / ${TOUR.length} · ${s.t}</b>${s.d}`;cap.style.display='block'}

 function setMode(m){api.mode=m;cap.style.display='none';$('pad').style.display=m==='walk'&&matchMedia('(pointer:coarse)').matches?'grid':'none';
  if(m==='walk'){if(EX!==1)setEx(1,true);if(!walk.fromClick){const p=startSpot();walk.x=p[0];walk.z=p[1];walk.yaw=0}walk.fromClick=0;cv.focus()}
  if(m==='orbit'){orbitCam()}
  if(m==='tour'){tourI=0;tourT=0;CL.set(0,0,0);showCap()}
  syncSeg();hud()}
 function setEx(v,silent){EX=v;api.ex=v;if(curM)apply(curM);if(!silent)syncSeg()}
 api.setMode=setMode;api.setEx=setEx;
 api.goTour=i=>{setMode('tour');tourI=i;tourT=0;showCap()};
 $('stops').innerHTML='<span class="k" style="align-self:center">Jump to:</span>'+TOUR.map((s,i)=>`<button data-i="${i}">${s.t}</button>`).join('');
 $('stops').addEventListener('click',e=>{const b=e.target.closest('button');if(b)api.goTour(+b.dataset.i)});

 function hud(){if(!curM)return;$('hud').innerHTML=`<b>${NAMES[S.alt]} · ${S.year}</b><br>${{ht:'Normal high tide',kt:'King tide',st:'Storm'}[S.ev]}: water ${curM.lvl.toFixed(2)} m above today's average sea<br>${pct(curM.safe)} of people safe · ${curM.flooded} homes flooded${S.alt===3?` · ${curM.vakaN} floating homes · ${curM.newLandHa.toFixed(1)} ha of new land`:''}${EX!==1?'<br>Heights stretched ×3':''}<br><span style="opacity:.75">Click anything to learn what it is</span>`}

 // ---------- VR: see js/xr-manager.js ----------
 let prevMode='orbit';
 const XR=initXR({THREE,renderer,scene,camera,dolly,water,standY,groundY,startSpot,getGroundMeshes:()=>groundMeshes,
  getHud:()=>curM?{title:`${NAMES[S.alt]} · ${S.year}`,l1:`${{ht:'Normal high tide',kt:'King tide',st:'Storm'}[S.ev]} +${curM.lvl.toFixed(2)} m`,l2:`${pct(curM.safe)} safe · ${curM.flooded} homes flooded`}:null,
  cycleYear:()=>{const ys=[2027,2036,2076];S.year=ys[(ys.indexOf(S.year)+1)%3];$('year').value=S.year;update()},
  cycleEvent:()=>{const es=['ht','kt','st'];S.ev=es[(es.indexOf(S.ev)+1)%3];update()},
  getScaleMode:()=>S.scale,
  onEnter:()=>{prevMode=api.mode;api.mode='vr';cap.style.display='none';if(EX!==1)setEx(1,true);DBG({xr:'starting'})},
  onExit:()=>{api.mode=prevMode==='vr'?'orbit':prevMode;size();setMode(api.mode)},
  debug:d=>DBG(d)});
 function vrHud(){XR.refreshHud()}
 api.onScale=v=>{DBG({scale:v==='model'?'1:70 · tabletop (rig ×70)':'1:70 · eye level (rig ×1)'});if(XR.isPresenting())XR.resetRig();else setMode(v==='model'?'orbit':'walk')};
 api.reset=()=>{if(XR.isPresenting()){XR.resetRig();return}if(api.mode==='walk'){const p=startSpot();walk.x=p[0];walk.z=p[1];walk.yaw=0;walk.pitch=-.1}else{Object.assign(orb,{tx:-40,ty:0,tz:60,r:1050,th:-.75,ph:.88});setMode('orbit')}toast('Position reset')};

 // ---------- desktop hands (webcam) ----------
 const IDLE_CMD={walk:false,turn:0,active:null,hand:null,tracked:0};let deskCmd=IDLE_CMD;
 const deskEngine=new GestureEngine();
 const DESK=new DesktopHands({video:$('camVideo'),canvas:$('camCanvas'),onStatus:t=>{$('camStatus').textContent=t}});
 $('camStart').onclick=()=>{if(!DESK.running)$('consent').hidden=false};
 $('camCancel').onclick=()=>{$('consent').hidden=true};
 $('camAllow').onclick=async()=>{$('consent').hidden=true;$('cam').hidden=false;DBG({hands:'webcam: starting'});
  try{await DESK.start();setMode('walk');$('vrMsg').textContent='Camera on. Pinch thumb and index finger to walk; thumb and little finger to turn right; thumb and ring finger to turn left.';$('vrMsg').className='msg'}
  catch(e){$('cam').hidden=true;$('vrMsg').textContent=e.message;$('vrMsg').className='msg warn';DBG({hands:'webcam error'})}};
 $('camStop').onclick=()=>{DESK.stop();$('cam').hidden=true;deskEngine.reset();deskCmd=IDLE_CMD;DBG({hands:'off',hand:'—',pinch:'none'})};
 $('resetPos').onclick=()=>api.reset();

 // ---------- optional .glb models (assets/models/models.json) ----------
 fetch('assets/models/models.json').then(r=>r.ok?r.json():[]).then(async list=>{if(!Array.isArray(list)||!list.length)return;
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');const L=new GLTFLoader();
  for(const m of list)L.load('assets/models/'+m.file,g=>{const o=g.scene;o.position.fromArray(m.position||[0,0,0]);o.rotation.y=(m.rotationY||0)*Math.PI/180;o.scale.setScalar(m.scale||1);scene.add(o)},undefined,e=>console.warn('Model could not load:',m.file,e))}).catch(()=>{});

 $('fsBtn').onclick=()=>{try{document.fullscreenElement?document.exitFullscreen():wrap.requestFullscreen()}catch(e){}};

 // ---------- loop ----------
 let visible=true;new IntersectionObserver(es=>{visible=es[0].isIntersecting}).observe(wrap);
 const clock=new THREE.Clock();
 let fpsN=0,fpsT=0;
 renderer.setAnimationLoop(()=>{const dt=Math.min(clock.getDelta(),.1);fpsN++;fpsT+=dt;if(fpsT>=.5){DBG({fps:Math.round(fpsN/fpsT)});fpsN=0;fpsT=0}
  if(renderer.xr.isPresenting){XR.step(dt);renderer.render(scene,camera);return}
  if(DESK.running){deskCmd=deskEngine.update(DESK.update());if((deskCmd.walk||deskCmd.turn)&&api.mode!=='walk')setMode('walk');DBG({hands:`webcam: ${deskCmd.tracked} hand${deskCmd.tracked===1?'':'s'} tracked`,hand:deskCmd.hand||'—',pinch:deskCmd.active||'none'})}else deskCmd=IDLE_CMD;
  if(api.mode!=='walk')DBG({speed:0,turn:0});
  if(!visible)return;
  if(api.mode==='walk')walkStep(dt);else if(api.mode==='tour')tourStep(dt);else orbitCam();
  water.material.opacity=.78+.04*Math.sin(clock.elapsedTime*.8);
  renderer.render(scene,camera)});
 return api})();


/* ================= FIVE IDEAS ================= */
const EVL={e:'Proven',t:'Being tested',s:'Speculative'};
const HYP=[
 {n:'1 · Reef frames',name:'The island\'s sand factory',tour:1,
  claim:'If we give the reef more hard surface and a little electricity, it will make more shell sand and calm more waves.',
  how:'Steel frames shaped like small pyramids stand on the shallow reef. Floating solar panels send a weak, safe current through them. Minerals in seawater then form a stone crust on the steel, a process called mineral accretion. Corals and shell creatures (foraminifera) settle on the crust.',
  known:['Mineral accretion grows stone on steel in seawater (0.4–1.5 kg per kWh).','Rough reef surfaces break up waves.','Foraminifera make most of Fongafale\'s sand.'],
  bet:['That frames can raise sand production enough to matter at island scale.','That the current helps shell creatures, not only corals.'],
  mat:'Recycled steel rebar, accreted stone, floating solar panels.',
  comp:'The computer places frames to calm the most wave energy while keeping water flowing for reef life. Spacing and direction come from wave simulations.',
  fab:'Frames welded on the island, carried out at low tide, wired in groups.',
  prog:'A reef "farm" tended by fishers; a place for school field trips and reef monitoring.',
  users:'People: fishers, students. Other species: foraminifera, corals, reef fish, turtles.',
  time:['Bare steel; first crust','Stone crust; corals settle','A living reef that keeps growing'],scale:'Each frame 4 m → reef fields of 1–2 km',
  score:{o:4,f:3,e:5},risk:'Warmer, more acidic seas may slow shell-making whatever we do. Power and steel must be maintained for decades.'},
 {n:'2 · Sand fins',name:'Let the waves build land',tour:5,
  claim:'Shaped walls under water can make the lagoon drop its sand where we want new land, so we catch sand instead of dredging it.',
  how:'V-shaped fins, 14 m long and mostly under water, slow the water as it passes. Slower water cannot carry as much sand, so sand settles behind each fin. Over years the sand banks join up and rise above the tide.',
  known:['Slowing water makes sand drop: basic sediment physics.','Fin trials in the Maldives built up about 45 cm of sand in four months.'],
  bet:['How fast land can grow in Funafuti\'s lagoon.','That catching sand here does not starve beaches elsewhere.'],
  mat:'Fins cast from local sand bound without cement (geopolymer), so sea life can settle on them.',
  comp:'The computer tests fin angle, length and gap against wave and sand models, and keeps the layouts that catch the most sand for the least material.',
  fab:'Moulds 3D-printed; fins cast on shore and floated into place; added or moved each year based on measurements.',
  prog:'A growing beach for fishing and gathering; later, new land for homes.',
  users:'People: families who need new land. Other species: seagrass, crabs, shore birds.',
  time:['Fins placed; sand starts to gather','Sand banks visible at low tide','New dry land, planted with shrubs'],scale:'One fin 14 m → a shoreline of up to 900 m',
  score:{o:3,f:4,e:3},risk:'Needs starter sand at first. Could change lagoon currents in ways that harm other shores, so it must be watched closely.'},
 {n:'3 · Water garden',name:'Let the middle flood, and farm it',tour:3,
  claim:'The low middle of the island will flood from below anyway. Turned into a water garden, it can grow food and still be a place to live.',
  how:'The lowest ground is allowed to fill with water at high tide. Pulaka (giant swamp taro), a staple food, grows on floating rafts in compost watered by rain, so its roots stay above the salty water underneath. Floating boardwalks connect everything.',
  known:['Sea water rises through Fongafale\'s porous ground at high tide.','Fresh rainwater floats on top of salt water.','Floating gardens are used in Bangladesh and elsewhere.'],
  bet:['That pulaka grows well on rafts at this scale.','That families accept a garden instead of their old house plots.'],
  mat:'Rafts of coconut fibre grown through with mushroom roots (mycelium), compost, pandanus lashing.',
  comp:'Groundwater simulations decide which ground floods first and should change first.',
  fab:'Rafts made by families and the community, in workshops on the island.',
  prog:'Food gardens, fish ponds, a shared walking network, places to meet on the water.',
  users:'People: pulaka growers, children, elders. Other species: wading birds, small fish, insects.',
  time:['First rafts in the lowest pools','Most of the low middle is garden','A mature wetland with gardens and homes'],scale:'One raft 4.5 m → a garden of several hectares',
  score:{o:4,f:4,e:4},risk:'Standing water can breed mosquitoes and collect sewage if it is not flushed and treated. Losing house plots is a hard social change.'},
 {n:'4 · Floating homes',name:'Homes that float, then move',tour:4,
  claim:'If homes can float, a flood lifts them instead of ruining them, and over decades they can be moved onto land the island grows.',
  how:'Each vaka fale (floating home) is a light timber house on a hollow hull. It rests on the ground at low water. When water rises, it floats up a guide pile, a strong post that keeps it in place. Six homes share a floating deck. Later, homes can be towed onto new land.',
  known:['Floating (amphibious) houses exist, for example in the Netherlands.','Rain tanks in the hull give drinking water and keep the home steady.'],
  bet:['Moving whole neighbourhoods over decades as land appears.','Hulls made from coconut fibre and mushroom roots lasting long enough.'],
  mat:'Timber, thatch, hulls of coconut fibre and mycelium sealed in grown stone, steel or coconut-wood guide piles.',
  comp:'Floating and stability are checked by computer for each home size and load.',
  fab:'Built in a shared yard by local builders, then floated into place.',
  prog:'Family homes, the shared deck for cooking and meeting, canoe moorings.',
  users:'People: families moved from the flooded middle. Other species: birds nest in thatch; fish shelter under hulls.',
  time:['First six homes','About 240 homes float at king tide','Some homes resettled on new land'],scale:'One home 9 m → neighbourhoods of 6 → a floating district',
  score:{o:3,f:4,e:3},risk:'Storms can damage floating homes; piles and moorings must be strong. Who decides where homes go must follow family land rights.'},
 {n:'5 · Living rock',name:'Bacteria that harden new land',tour:6,
  claim:'Bacteria could glue the edges of new sand land into rock, replacing imported concrete. Not yet in the simulation.',
  how:'Some bacteria produce calcium carbonate, the same material as shells, and can cement loose sand together (MICP). Tropical beaches already form natural "beachrock" this way. The idea is to help that process along the edges of the new land.',
  known:['Bacterial cementing of sand works in laboratories.','Natural beachrock forms on tropical shores.'],
  bet:['Working in open seawater at this scale.','No harm to lagoon life from the nutrients used.'],
  mat:'Local sand, bacteria, a calcium source, seawater.',
  comp:'Lab tests and models decide where and how much to treat.',
  fab:'Sprayed or injected along edges at low tide.',
  prog:'Firm edges and paths on the new land without concrete.',
  users:'People: everyone using the new land. Other species: rock-dwelling shore creatures.',
  time:['Lab tests','Small trial edges','Hardened edges where trials worked'],scale:'Lab samples → shore edges of hundreds of metres',
  score:{o:5,f:2,e:3},risk:'The most speculative idea here. It could pollute the lagoon if done wrong, so it stays in the lab until proven safe.'}];
let hSel=0;
function renderHyp(){
 $('htabs').innerHTML=HYP.map((h,i)=>`<button role="tab" aria-selected="${i===hSel}" data-i="${i}"><b>${h.n}</b><br><span style="font-size:13px;opacity:.8">${h.name}</span></button>`).join('');
 const h=HYP[hSel],bar=(l,v)=>`<div class="meter"><span>${l}</span><i><span style="width:${v*20}%"></span></i><b>${v}/5</b></div>`;
 $('hpane').innerHTML=`<h3>${h.name}</h3><p style="font-size:17px;margin-top:6px"><b>The idea:</b> ${h.claim}</p>
 <div class="hgrid"><div>
 <h4>How it works</h4><p>${h.how}</p>
 <div class="sure"><div class="a"><b>Already known</b><br>${h.known.map(x=>'· '+x).join('<br>')}</div><div class="b"><b>Still a bet</b><br>${h.bet.map(x=>'· '+x).join('<br>')}</div></div>
 <h4>Material</h4><p>${h.mat}</p><h4>How the computer helps</h4><p>${h.comp}</p><h4>How it is made</h4><p>${h.fab}</p>
 </div><div>
 <h4>What happens there</h4><p>${h.prog}</p><h4>Who uses it</h4><p>${h.users}</p>
 <h4>Over time</h4><div class="timel">${['Year 1','Year 10','Year 50'].map((y,i)=>`<div><b>${y}</b>${h.time[i]}</div>`).join('')}</div><p class="k" style="margin-top:6px">Size: ${h.scale}</p>
 <h4>Honest check</h4>${bar('New idea?',h.score.o)}${bar('Doable now?',h.score.f)}${bar('Good for nature?',h.score.e)}<p style="font-size:14.5px"><b>Main risk:</b> ${h.risk}</p>
 <button class="btn vr" id="see3d" style="margin-top:8px">See it in 3D</button>
 </div></div>`;
 $('see3d').onclick=()=>{S.alt=3;S.year=2076;$('year').value=2076;update();document.getElementById('model').scrollIntoView({behavior:'smooth'});setTimeout(()=>V.goTour&&V.goTour(h.tour),600)}}
$('htabs').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;hSel=+b.dataset.i;renderHyp();$('htabs').querySelector(`[data-i="${hSel}"]`).focus()});
$('htabs').addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){hSel=(hSel+(e.key==='ArrowRight'?1:4))%5;renderHyp();$('htabs').querySelector(`[data-i="${hSel}"]`).focus()}});
renderHyp();
$('judge').innerHTML='<thead><tr><th>Idea</th><th>New idea?</th><th>Doable now?</th><th>Good for nature?</th><th>How sure</th><th>Main risk</th></tr></thead><tbody>'+HYP.map((h,i)=>`<tr><td>${h.n}</td><td>${h.score.o}/5</td><td>${h.score.f}/5</td><td>${h.score.e}/5</td><td><span class="ev ${['t','t','t','t','s'][i]}">${['Being tested','Being tested','Being tested','Being tested','Speculative'][i]}</span></td><td>${h.risk}</td></tr>`).join('')+'</tbody>';

/* ================= WORDS ================= */
const GL={
 'atoll':'A ring of low coral islands around a lagoon, sitting on the top of an ancient sunken volcano.',
 'reef flat':'The shallow, flat part of the coral reef just off the beach. It breaks most waves before they reach land.',
 'king tide':'The highest tides of the year, when the sun and moon pull together. On Fongafale they flood land even on calm, sunny days.',
 'freshwater lens':'A thin layer of rainwater that soaks into the ground and floats on top of the seawater inside the island. Wells and plants depend on it.',
 'pulaka':'Giant swamp taro, a large root crop and a traditional staple food in Tuvalu. It is grown in pits dug down to the fresh water, and dies if the water turns salty.',
 'pulaka raft':'A floating garden bed, about 4.5 m across, filled with compost and watered by rain. Pulaka grows on it with its roots above the salty water.',
 'tidal garden':'Low ground that is allowed to fill with water at high tide, used as a shallow garden pond for pulaka rafts, fish and birds instead of being filled with sand.',
 'guide pile':'A strong post driven into the ground next to a floating home. A sleeve on the home slides up and down it, so the home floats straight up with the water and cannot drift away.',
 'vaka fale':'The name used here for a floating home: "vaka" means canoe or vessel, "fale" means house.',
 'foraminifera':'Tiny single-celled sea creatures, each about the size of a grain of sand, that build shells. Their shells make up most of Fongafale\'s sand.',
 'mineral accretion':'Growing stone in seawater: a weak electric current through a steel frame makes calcium and magnesium minerals form a hard crust on it. Also called Biorock.',
 'geopolymer':'A concrete-like material made from sand or ash with a chemical binder instead of cement.',
 'mycelium':'The root-like threads of mushrooms. Grown through coconut fibre, it binds it into a light, solid block.',
 'MICP':'Microbially induced calcite precipitation: bacteria that make calcium carbonate and glue sand grains together into rock.',
 'TCAP':'The Tuvalu Coastal Adaptation Project, which pumped lagoon sand ashore to build raised land on Fongafale in 2023 to 2025.',
 'Kaupule':'The island council of Funafuti, which manages local land and decisions with the elders (falekaupule).',
 'kaitasi':'Land owned together by an extended family in Tuvalu.',
 'sea-level path':'One possible future for how much the sea will rise. Scientists give a range because it depends on future emissions and ice melt.',
 'WebXR':'The web technology that lets a page open in a VR headset.'};
$('gl').innerHTML=Object.entries(GL).map(([k,v])=>`<div><b>${k[0].toUpperCase()+k.slice(1)}</b>${v}</div>`).join('');
const pop=$('pop');let popFor=null;
document.addEventListener('click',e=>{const t=e.target.closest('.term');
 if(t){const k=t.dataset.t;if(popFor===t){pop.style.display='none';popFor=null;return}
  pop.innerHTML=`<b>${k[0].toUpperCase()+k.slice(1)}</b>${GL[k]||''}`;pop.style.display='block';const r=t.getBoundingClientRect();
  const w=Math.min(320,innerWidth-24);pop.style.left=Math.max(12,Math.min(scrollX+r.left,scrollX+innerWidth-w-12))+'px';pop.style.top=(scrollY+r.bottom+8)+'px';popFor=t;return}
 if(!e.target.closest('#pop')){pop.style.display='none';popFor=null}
 if(!e.target.closest('#plan'))$('pinfo').style.display='none'});
addEventListener('keydown',e=>{if(e.key==='Escape'){pop.style.display='none';popFor=null;$('info').style.display='none'}});

update();
}
