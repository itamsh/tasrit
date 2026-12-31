// The massing page (approved sketch: sketch/ui_sketch_8.html). Map on the right, 3D in the middle, details on the left.
(function(){
// PLAN_DATA, GROUND_LEVEL, PLAN_MAP and ANNEX come from the plan's data file (or from import.js for a loaded plan); PLAN_INFO from boot.js
const INFO=PLAN_INFO,D={w:PLAN_MAP.w,h:PLAN_MAP.h,map:PLAN_MAP.map,lu:PLAN_MAP.lu,plots:{},best:{},notes:INFO.notes,missing:INFO.missing},CROP=ANNEX.crops||{};
const $=s=>document.querySelector(s),fmt=n=>Math.round(n).toLocaleString('en-US'),NS='http://www.w3.org/2000/svg';
const ST={ok:'נכנס',warn:'גבולי',bad:'לא נכנס',wait:'בחישוב'},ORD=['ok','warn','bad'],FILL={ok:'#a9d4bd',warn:'url(#hw)',bad:'url(#hb)',wait:'#f4f6f7'},CSSF={ok:'#a9d4bd',warn:'repeating-linear-gradient(45deg,#f3cd7c 0 3px,#b47a12 3px 4px)',bad:'#eb9a9f'};
const USE={res:'מגורים',com:'מסחר',emp:'תעסוקה',pub:'ציבור'},COL={res:0xe4b95a,com:0xc4475a,emp:0x7f74bd,pub:0x4f8fa8},hex=c=>'#'+c.toString(16).padStart(6,'0'),GR={road:0xb4bcc3,open:0xb9d1a3,pub:0xcfdde3,lot:0xe3e4e2};
const best=p=>ORD.find(s=>p.alts.some(a=>a.st===s))||'bad',ids=Object.keys(PLAN_DATA.plots),has=Object.fromEntries(ids.map(i=>[i,1]));Engine.useRules(PLAN_DATA.rules,PLAN_DATA.assume);let A={...Engine.DEFAULTS},balc=true,cellar=false;
// a plan loaded without its instructions: values the visitor approved from an AI answer (src/takanon.js), for each plot its own
const TK=INFO.read?null:BinuiTakanon,LU=Object.fromEntries(ids.map(i=>[i,PLAN_DATA.plots[i].landuse])),TKEY=TK&&typeof BINUI!=='undefined'?BINUI.plan:null,disk=(()=>{try{return window.localStorage||null}catch(e){return null}})();let TS=TK&&disk?TK.load(disk,TKEY,LU):null;
// the list of instructions an AI found in them (src/checklist.js): the visitor goes over it and marks; nothing in it enters the calculation
const CK=TK&&BinuiChecklist;let CL=CK&&disk?CK.load(disk,TKEY,ids):null;const HM=ids.filter(i=>PLAN_DATA.plots[i].units>0),WIDE=HM.length>1?HM:ids;
const rulesOf=i=>Engine.useRules({...PLAN_DATA.rules,...(TK?TK.patch(TS,i):{})},PLAN_DATA.assume),okd=()=>TS?TS.items.filter(i=>i.st==='ok'):[],waits=()=>TS?TS.items.filter(i=>!i.st):[];
function calc(i){rulesOf(i);const p=PLAN_DATA.plots[i],r=Engine.alternatives({...p,ground:GROUND_LEVEL[i]},A),L=r.list.filter(a=>!a.impossible);
  return{lu:p.landuse,area:p.area,units:p.units,fl:p.floors,maxH:p.maxH,uses:r.uses,plot:p.plot,envs:p.envs,notes:p.notes.concat(r.towers?[]:['במגרש הזה מותרת בנייה מרקמית בלבד, לכן כל החלופות מרקמיות'],r.skipped.map(k=>`לא מוצגת חלופה "${k.title}": ${k.why}`),r.list.filter(a=>a.impossible).map(a=>`לא מוצגת חלופה "${a.title}": ${a.impossible}`)),ctx:p.ctx,o:[p.origin[0]-PLAN_MAP.x0,PLAN_MAP.y1-p.origin[1]],gl:GROUND_LEVEL[i],base:r.base,
  alts:L.map(a=>({raw:a,t:a.title,s:a.sub,st:a.status,cov:Math.round(a.coverage*100),h:Math.round(a.height),fab:a.fabricFloors,tw:a.towerFloors,open:a.open,notes:a.notes,f:a.floors.filter(f=>Engine.area(f.ps)>1).map(f=>({z:f.z,h:f.h,u:f.use,o:f.over,ps:f.ps}))}))}}
const asked=typeof BINUI!=='undefined'&&BINUI.plot;let id=asked&&has[asked]?asked:has['104']?'104':ids[0],alt=0,tab='res',flt=null,showLim=true,want='none';
const area=r=>r.reduce((s,p,i)=>{const q=r[(i+1)%r.length];return s+p[0]*q[1]-q[0]*p[1]},0)/2;
const inside=(p,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i][1]>p[1])!==(r[j][1]>p[1])&&p[0]<(r[j][0]-r[i][0])*(p[1]-r[i][1])/(r[j][1]-r[i][1])+r[i][0])c=!c;return c};
// ---- map
const mid=r=>{const A=area(r);let x=0,y=0;r.forEach((p,i)=>{const q=r[(i+1)%r.length],k=p[0]*q[1]-q[0]*p[1];x+=(p[0]+q[0])*k;y+=(p[1]+q[1])*k});return[x/6/A,y/6/A]};
let labels=[];const M={k:1,x:null,y:null},mapFit=(W,H)=>Math.min(W/(D.w+12),H/(D.h+12)),mapAt=()=>{const b=$('#mapbox'),W=b.clientWidth,H=b.clientHeight,s0=mapFit(W,H);return{W,H,s0,s:s0*M.k,x:M.x===null?D.w/2:M.x,y:M.y===null?D.h/2:M.y}};
function mapView(){
  const v=$('#msvg svg'),f=mapAt();if(!v||!f.W||!f.H)return;const px=n=>(n/f.s).toFixed(2);
  v.setAttribute('viewBox',[f.x-f.W/2/f.s,f.y-f.H/2/f.s,f.W/f.s,f.H/f.s].map(n=>n.toFixed(2)).join(' '));
  // labels and hatching keep their size on screen; a number appears once its plot is big enough for it
  $('#hw').setAttribute('patternTransform',`scale(${px(.8)}) rotate(45)`);$('#hb').setAttribute('patternTransform',`scale(${px(.8)})`);D.lu.forEach(l=>{if(l.stripes||l.hatch)$('#lu'+l.i).setAttribute('patternTransform',`scale(${px(1)}) rotate(${l.stripes?45:-l.hatch.a})`)});
  $('#mlab').innerHTML=labels.filter(l=>l.n===id||l.w*f.s>30&&l.h*f.s>17).map(l=>`<text x="${l.c[0].toFixed(1)}" y="${(l.c[1]+4/f.s).toFixed(1)}" font-size="${px(12)}" style="stroke-width:${px(3)}" text-anchor="middle">${l.n}</text>`).join('');
  $('#mf').hidden=M.k<=1;
}
function mapZoom(q,cx,cy){const f=mapAt(),k=Math.max(1,Math.min(Math.max(6,8/f.s0),M.k*q));if(!f.s)return;if(k===1){M.k=1;M.x=M.y=null}else{const t=1-M.k/k;M.x=f.x+(cx-f.W/2)/f.s*t;M.y=f.y+(cy-f.H/2)/f.s*t;M.k=k}mapView()}
// colour by land use: same colours, bands and hatching as the tasrit viewer (D.lu = its own style for each plot)
let by='res',lflt=null;D.lu.forEach((l,i)=>{l.i=i;l.fill=l.stripes||l.hatch?`url(#lu${i})`:l.f&&l.f!=='none'?l.f:'#fff'});
const luPat=l=>{if(l.stripes){const n=l.stripes.length*6;return `<pattern id="lu${l.i}" width="${n}" height="${n}" patternUnits="userSpaceOnUse">${l.stripes.map((c,j)=>`<rect x="${j*6}" width="6.1" height="${n}" fill="${c}"/>`).join('')}</pattern>`}
  const p=l.hatch.p*1.4;return `<pattern id="lu${l.i}" width="${p}" height="${p}" patternUnits="userSpaceOnUse"><rect width="${p}" height="${p}" fill="#fff"/>${l.hatch.o.map(o=>`<path d="M0 ${o*1.4+.5}H${p}${l.hatch.grid?`M${o*1.4+.5} 0V${p}`:''}" stroke="${l.hatch.c}" stroke-width="1.2"/>`).join('')}</pattern>`};
const luCss=l=>l.stripes?`repeating-linear-gradient(45deg,${l.stripes.map((c,j)=>`${c} ${j*4}px ${j*4+4}px`).join(',')})`:l.hatch?[l.hatch.a].concat(l.hatch.grid?[l.hatch.a+90]:[]).map(a=>`repeating-linear-gradient(${-a}deg,${l.hatch.c} 0 1px,transparent 1px 4px)`).join(','):l.fill;
function drawMap(){
  const path=m=>m.r.map(r=>'M'+r.map(p=>p.join(' ')).join('L')+'Z').join(''),big=m=>m.r.slice().sort((a,b)=>Math.abs(area(b))-Math.abs(area(a)))[0];
  const back=D.map.filter(m=>!has[m.n]).map(m=>by==='lu'?`<path class="c${lflt!==null&&lflt!==m.l?' dim':''}" d="${path(m)}" fill="${D.lu[m.l].fill}"><title>${m.n}, ${D.lu[m.l].name}</title></path>`:`<path d="${path(m)}" fill="${{road:'#dce1e5',open:'#dce8d0',pub:'#e6edf0',lot:'#eef0f0'}[m.k]}"/>`).join('');
  const pl=D.map.filter(m=>has[m.n]),sh=pl.map(m=>{const s=D.best[m.n]||'wait',u=by==='lu';return `<path class="p${m.n===id?' sel':''}${u?lflt!==null&&lflt!==m.l?' dim':'':flt&&flt!==s?' dim':''}" data-id="${m.n}" d="${path(m)}" fill="${u?D.lu[m.l].fill:FILL[s]}"><title>מגרש ${m.n}, ${D.lu[m.l].name}: ${ST[s]}</title></path>`}).sort((a,b)=>a.includes(' sel')-b.includes(' sel')).join('');
  labels=pl.map(m=>{const g=big(m),x=g.map(v=>v[0]),y=g.map(v=>v[1]);return{n:m.n,c:mid(g),w:Math.max(...x)-Math.min(...x),h:Math.max(...y)-Math.min(...y)}});
  $('#msvg').innerHTML=`<svg role="img" aria-label="מפת המגרשים"><defs><pattern id="hw" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" fill="#f3cd7c"/><rect width="2.5" height="9" fill="#b47a12"/></pattern><pattern id="hb" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#eb9a9f"/><path d="M0 0L9 9M9 0L0 9" stroke="#a8202c" stroke-width="1.6"/></pattern>${D.lu.filter(l=>l.stripes||l.hatch).map(luPat).join('')}</defs>${back}${sh}<g id="mlab"></g></svg>`;mapView();
  $('#sum').innerHTML='';ORD.forEach(s=>{const b=document.createElement('button');b.innerHTML=`<b>${ids.filter(i=>D.best[i]===s).length}</b><i style="background:${CSSF[s]}"></i>${ST[s]}`;b.title='הצגת המגרשים האלה בלבד במפה';b.setAttribute('aria-pressed',flt===s);b.onclick=()=>{flt=flt===s?null:s;drawMap()};$('#sum').append(b)});
  $('#sum').hidden=by==='lu';$('#lul').hidden=by!=='lu';$('#lul').innerHTML='';
  if(by==='lu')D.lu.forEach(l=>{const b=document.createElement('button');b.innerHTML=`<i style="background:${luCss(l)}"></i>${l.name} (${l.count})`;b.title='הדגשת הייעוד הזה במפה';b.setAttribute('aria-pressed',lflt===l.i);b.onclick=()=>{lflt=lflt===l.i?null:l.i;drawMap()};$('#lul').append(b)});
  document.querySelectorAll('#mby button').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.c===by);b.onclick=()=>{by=b.dataset.c;drawMap()}});
}
{let g=null,moved=false;const b=$('#mapbox');
b.addEventListener('wheel',e=>{const r=b.getBoundingClientRect();e.preventDefault();mapZoom(Math.exp(-e.deltaY*(e.deltaMode?.05:.0015)),e.clientX-r.left,e.clientY-r.top)},{passive:false});
b.addEventListener('pointerdown',e=>{moved=false;if(M.k>1&&!(e.target.closest&&e.target.closest('button')))g=[e.clientX,e.clientY]});
b.addEventListener('pointermove',e=>{if(!g)return;const dx=e.clientX-g[0],dy=e.clientY-g[1];if(!moved&&Math.hypot(dx,dy)<5)return;if(!moved){moved=true;b.setPointerCapture(e.pointerId)}const f=mapAt();M.x=Math.max(0,Math.min(D.w,f.x-dx/f.s));M.y=Math.max(0,Math.min(D.h,f.y-dy/f.s));g=[e.clientX,e.clientY];mapView()});
['pointerup','pointercancel'].forEach(t=>b.addEventListener(t,()=>{g=null}));
const mid2=q=>{const f=mapAt();mapZoom(q,f.W/2,f.H/2)};$('#mi').onclick=()=>mid2(1.6);$('#mo').onclick=()=>mid2(1/1.6);$('#mf').onclick=()=>{M.k=1;M.x=M.y=null;mapView()};
b.onclick=e=>{if(moved)return;const p=e.target.closest&&e.target.closest('.p');if(p)pick(p.dataset.id)}}
// a plot chosen from the list may be outside the zoomed map: bring it to the middle
function mapShow(){const l=labels.find(q=>q.n===id),f=mapAt();if(l&&M.k>1&&(Math.abs(l.c[0]-f.x)>f.W/2/f.s*.9||Math.abs(l.c[1]-f.y)>f.H/2/f.s*.9)){M.x=l.c[0];M.y=l.c[1];mapView()}}
const opt={},status=(i,s)=>{D.best[i]=s;opt[i].textContent=opt[i].dataset.t+' · '+ST[s]};
ids.forEach(i=>{const o=document.createElement('option');o.value=i;o.dataset.t=`${i} · ${PLAN_DATA.plots[i].landuse}`;o.textContent=o.dataset.t;opt[i]=o;$('#sel').append(o)});$('#sel').onchange=()=>pick($('#sel').value);
// ---- 3D
let R=null,cam=new THREE.PerspectiveCamera(32,1,1,4000),tg=new THREE.Vector3(),ctl=null,scene=null,q=false;
const shapes=ps=>ps.filter(r=>area(r)>0).map(o=>{const s=new THREE.Shape(o.map(p=>new THREE.Vector2(p[0],p[1])));ps.filter(h=>area(h)<0&&inside(h[0],o)).forEach(h=>s.holes.push(new THREE.Path(h.map(p=>new THREE.Vector2(p[0],p[1])))));return s}),ccw=r=>area(r)<0?r.slice().reverse():r;
// horizontal planes at the plan's limits above sea level; drawn only when some alternative comes near one (60%)
const LIMR=125;let tags=[];const tallest=p=>Math.max(0,...p.alts.map(a=>a.raw.height)),limits=p=>typeof p.gl==='number'&&Engine.RULES.aslMax<1e6?[[Engine.RULES.aslCond,0xe07b00],[Engine.RULES.aslMax,0xc1121f]].map(([v,color])=>({v,color,z:v-p.gl})).filter(l=>tallest(p)>=.6*l.z):[];
function hnote(p){if(Engine.RULES.unread&&okd().some(i=>(i.type==='aslMax'||i.type==='aslCond')&&(!i.ids||i.ids.includes(id))))return'גובה הקרקע במגרש לא ידוע, ולכן מגבלת הגובה מעל פני הים נבדקה רק מול גובה הבניין עצמו';if(Engine.RULES.aslMax>=1e6)return p.maxH?'':Engine.RULES.unread?'בטבלה 5 אין הגבלת גובה במטרים, ולא נבדק אם יש כזאת בתקנון':'בתקנון אין הגבלת גובה במטרים';const n=limits(p).length;
  return n?`המשטחים האופקיים: הגובה המרבי מעל פני הים. כתום: ${Engine.RULES.aslCond} מ', מעליו ההיתר מותנה בהפסקת הפעילות בשדה התעופה.${n>1?` אדום: ${Engine.RULES.aslMax} מ', הגובה המרבי בתוכנית.`:''}`:typeof p.gl==='number'?`החלופה הגבוהה מגיעה לכ־${Math.round(tallest(p)+p.gl)} מ' מעל פני הים, רחוק מהסף של ${Engine.RULES.aslCond} מ'`:''}
function build(p,a,V){
  const sc=new THREE.Scene(),g=new THREE.Group();g.rotation.x=-Math.PI/2;sc.add(g);sc.add(new THREE.HemisphereLight(0xffffff,0x9aa6b0,2.1));const sun=new THREE.DirectionalLight(0xffffff,1.9);sun.position.set(-90,160,110);sc.add(sun);
  const flat=(r,c,z)=>{const m=new THREE.Mesh(new THREE.ShapeGeometry(shapes([ccw(r)])),new THREE.MeshBasicMaterial({color:c,transparent:true}));m.position.z=z;m.userData.ground=true;g.add(m)},line=(r,c,z)=>g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(r.map(v=>new THREE.Vector3(v[0],v[1],z))),new THREE.LineBasicMaterial({color:c})));
  p.ctx.forEach(c=>flat(c.p,GR[c.k],-.3));flat(p.plot,0xfafafa,0);line(p.plot,0x17232f,.15);p.envs.forEach(r=>line(r,0xc1121f,.2));
  const add=(ps,h,z,mat,tag,edge)=>{const sh=shapes(ps);if(!sh.length)return;const o=new THREE.ExtrudeGeometry(sh,{depth:h,bevelEnabled:false}),m=new THREE.Mesh(o,mat);m.position.z=z;m.userData[tag]=true;g.add(m);if(edge){const l=new THREE.LineSegments(new THREE.EdgesGeometry(o,30),edge);l.position.z=z;l.userData[tag]=true;g.add(l)}};
  const em=new THREE.LineBasicMaterial({color:0x26323d,transparent:true,opacity:.45});
  (V?V.pieces:a.f).forEach(f=>{const s=shapes(f.ps);if(!s.length)return;const o=new THREE.ExtrudeGeometry(s,{depth:f.h,bevelEnabled:false}),m=new THREE.Mesh(o,new THREE.MeshLambertMaterial({color:f.o?0xd01c2b:COL[f.u]})),l=new THREE.LineSegments(new THREE.EdgesGeometry(o,30),em);m.position.z=l.position.z=f.z+.25;if(V)m.userData.pick=l.userData.pick=f;g.add(m,l)});
  if(a.raw.yard)a.raw.yard.length&&add(a.raw.yard,.05,.2,new THREE.MeshBasicMaterial({color:0x8fc46a}),'yard');
  (V?V.balcony:a.raw.balconies||[]).forEach(b=>{const k0=g.children.length;add(b.ps,.2,b.z+.25,new THREE.MeshLambertMaterial({color:0xf4e3bb}),'balc');add(b.ps,1.05,b.z+.25,new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.18,depthWrite:false}),'balc');if(V)g.children.slice(k0).forEach(o=>{o.userData.pick=b})});
  if(p.base)p.base.levels.forEach(l=>l.ps.length&&add(l.ps,l.h,l.z-.5,new THREE.MeshLambertMaterial({color:0x8f9aa4}),'base',em));
  limits(p).forEach(l=>{const r=[];for(let i=0;i<72;i++)r.push([LIMR*Math.cos(i/36*Math.PI),LIMR*Math.sin(i/36*Math.PI)]);const m=new THREE.Mesh(new THREE.ShapeGeometry(shapes([r])),new THREE.MeshBasicMaterial({color:l.color,transparent:true,opacity:.2,depthWrite:false,side:THREE.DoubleSide}));m.position.z=l.z;const e=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(r.map(v=>new THREE.Vector3(v[0],v[1],l.z))),new THREE.LineBasicMaterial({color:l.color}));m.userData.limit=e.userData.limit=true;g.add(m,e)});
  add(p.envs.map(ccw),a.raw.limitH,.25,new THREE.MeshBasicMaterial({color:0x3f8fd6,transparent:true,opacity:.06,depthWrite:false,side:THREE.DoubleSide}),'lim',new THREE.LineBasicMaterial({color:0x3f8fd6,transparent:true,opacity:.5}));
  return sc;
}
const vis=s=>s.traverse(o=>{const u=o.userData;if(u.balc)o.visible=balc;if(u.base)o.visible=cellar;if(u.limit)o.visible=showLim;if(u.ground){o.material.opacity=cellar?.25:1;o.material.depthWrite=!cellar}});
const free=s=>s&&s.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()});
function look(top){const p=D.plots[id],r=Math.max(...p.plot.map(v=>Math.hypot(v[0],v[1]))),h=Math.max(10,...p.alts.map(a=>a.h));if(top){tg.set(0,0,0);cam.position.set(0,r*4.4+h,.1)}else{tg.set(0,h*.42,0);const d=Math.max(r*3.6,h*2.2+r*1.3);cam.position.set(-d*.5,h*.42+d*.5,d*.72)}cam.lookAt(tg);if(ctl)ctl.update();redraw()}
function draw(){q=false;if(!R||!scene)return;const c=$('#stage'),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;R.setPixelRatio(Math.min(window.devicePixelRatio||1,2));R.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();vis(scene);R.render(scene,cam);
  tags.forEach(l=>{const a=Math.atan2(cam.position.x-tg.x,cam.position.z-tg.z),v=new THREE.Vector3(LIMR*.55*Math.cos(a),l.z,-LIMR*.55*Math.sin(a)).project(cam),x=(v.x+1)/2*w,y=(1-v.y)/2*h;l.el.hidden=!showLim||v.z>1||y<0||y>h-10;l.el.style.left=Math.max(70,Math.min(w-70,x))+'px';l.el.style.top=y+'px'})}
const redraw=()=>{if(!q){q=true;requestAnimationFrame(draw)}};
function thumbs(p){if(!R)return;document.querySelectorAll('#alts canvas').forEach((c,i)=>{const tw=Math.max(160,Math.min(1600,Math.round((c.clientWidth||160)*2))),th=Math.round((c.clientHeight||74)*2);c.width=tw;c.height=th;const s=build(p,p.alts[i]);R.setPixelRatio(1);R.setSize(tw,th,false);cam.aspect=tw/th;cam.updateProjectionMatrix();vis(s);R.render(s,cam);c.getContext('2d').drawImage(R.domElement,0,0);free(s)});redraw()}
// the small pictures are drawn in the shape of their card, so again when the cards change width (side panels hidden, window resized)
let tW=0,tT=0;if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{const w=$('#alts').clientWidth;if(!w||w===tW)return;const first=!tW;tW=w;if(first)return;clearTimeout(tT);tT=setTimeout(()=>{const p=D.plots[id];if(!p||!R)return;const c=cam.position.clone(),t=tg.clone();look(false);thumbs(p);cam.position.copy(c);tg.copy(t);cam.lookAt(tg);if(ctl)ctl.update();redraw()},120)}).observe($('#alts'));
// ---- wheel zoom and drag for the annex and the floor plan (one shared view: switching between them keeps the spot)
const Z={k:1,x:null,y:null};
const frame=(p,W,H,pad,top)=>{const xs=p.plot.map(v=>v[0]),ys=p.plot.map(v=>v[1]),a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys),d=Math.max(...ys);return{s:Math.min(W/(b-a+pad),(H-top)/(d-c+pad))*Z.k,x:Z.x===null?(a+b)/2:Z.x,y:Z.y===null?(c+d)/2:Z.y}};
function zoomed(){if(!D.plots[id])return;document.querySelectorAll('.fit').forEach(b=>b.hidden=Z.k<=1);annex();planView();mapView()}
function zoomPane(el,fr){let g=null;
  el.addEventListener('wheel',e=>{const p=D.plots[id],b=el.getBoundingClientRect(),f=fr(p,b.width,b.height);e.preventDefault();const k=Math.max(1,Math.min(10,Z.k*Math.exp(-e.deltaY*(e.deltaMode?.05:.0015))));if(k===1){Z.k=1;Z.x=Z.y=null}else{const dx=(e.clientX-b.left-b.width/2)/f.s,dy=(e.clientY-b.top-b.height/2)/f.s,q=1-Z.k/k;Z.x=f.x+dx*q;Z.y=f.y-dy*q;Z.k=k}zoomed()},{passive:false});
  el.addEventListener('pointerdown',e=>{if(Z.k<=1||e.target.closest&&e.target.closest('button'))return;g=[e.clientX,e.clientY];el.setPointerCapture(e.pointerId)});
  el.addEventListener('pointermove',e=>{if(!g)return;const b=el.getBoundingClientRect(),f=fr(D.plots[id],b.width,b.height);Z.x=f.x-(e.clientX-g[0])/f.s;Z.y=f.y+(e.clientY-g[1])/f.s;g=[e.clientX,e.clientY];zoomed()});
  ['pointerup','pointercancel'].forEach(t=>el.addEventListener(t,()=>{g=null}))}
function planView(){const v=$('#plan svg'),b=$('#plan'),W=b.clientWidth,H=b.clientHeight,p=D.plots[id];if(!v||!W||!H)return;const f=frame(p,W,H,8,0);v.setAttribute('viewBox',[f.x-W/2/f.s,-f.y-H/2/f.s,W/f.s,H/f.s].map(n=>n.toFixed(2)).join(' '))}
zoomPane($('#plan'),(p,W,H)=>frame(p,W,H,8,0));zoomPane($('#ac'),(p,W,H)=>frame(p,W,H,16,0));
document.querySelectorAll('.fit').forEach(b=>b.onclick=()=>{Z.k=1;Z.x=Z.y=null;zoomed()});
// ---- building annex. Prepared plans: one registered picture (or one per plot). Loaded plans: the visitor's own PDF, read here and never sent.
// src/annex_read.js reads and draws the PDF, src/annex_work.js (a worker) finds the plan on its sheets
const AX={state:'none',list:[],cur:0,pages:[],files:[],run:0,note:'',err:''},LIVE=!INFO.read,strip=$('#sheets'),esc1=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
let SHEET=ANNEX.sheet?{x:-ANNEX.sheet.k,y:-ANNEX.sheet.k,px:ANNEX.sheet.px}:null,AI=null,ready=false;if(SHEET){AI=new Image();AI.onload=()=>{ready=true;annex()};AI.src=ANNEX.sheet.img}
function annex(){
  if(!ready||!SHEET)return;const p=D.plots[id],c=$('#ac'),W=c.clientWidth,H=c.clientHeight;if(!W||!H)return;const r=Math.min(window.devicePixelRatio||1,2),g=c.getContext('2d');c.width=W*r;c.height=H*r;
  const F=frame(p,W,H,16,0),cx=F.x,cy=F.y,s=F.s*r;
  const X=x=>c.width/2+(x-cx)*s,Y=y=>c.height/2-(y-cy)*s,trace=q=>{q.forEach((v,i)=>g[i?'lineTo':'moveTo'](X(v[0]),Y(v[1])));g.closePath()};
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality='high';g.drawImage(AI,X(SHEET.x-p.o[0]),Y(p.o[1]-SHEET.y),AI.naturalWidth/SHEET.px*s,AI.naturalHeight/SHEET.px*s);
  g.beginPath();g.rect(0,0,c.width,c.height);trace(p.plot);g.fillStyle='rgba(255,255,255,.6)';g.fill('evenodd');
  if(LIVE){g.beginPath();D.map.forEach(f=>f.r.forEach(q=>trace(q.map(v=>[v[0]-p.o[0],p.o[1]-v[1]]))));g.strokeStyle='#e00000';g.lineWidth=1.2*r;g.stroke()} // the plan's plots over the drawing: a wrong place shows at once
  g.beginPath();trace(p.plot);g.strokeStyle='#17232f';g.lineWidth=2.5*r;g.stroke();
  if($('#oc').checked&&p.alts[alt]){const seen=new Set();g.beginPath();p.alts[alt].f.forEach(f=>f.ps.forEach(q=>{const k=JSON.stringify(q);if(!seen.has(k)){seen.add(k);trace(q)}}));g.strokeStyle='#fff';g.lineWidth=5*r;g.stroke();g.strokeStyle='#b4006e';g.lineWidth=2.5*r;g.stroke()}
}
// names of sheets typed by the visitor: this browser only, per plan, by file, page and drawing
const NK='binui_annex_names:'+TKEY,NAMES=(()=>{try{const o=JSON.parse(disk.getItem(NK));return o&&typeof o==='object'&&!Array.isArray(o)?o:{}}catch(e){return{}}})();
const nkey=q=>[AX.files[q.file].name,q.fp,q.d].join('|'),plain=q=>'גיליון '+q.page+(q.many?', ציור '+q.d:''),nameOf=q=>{const v=NAMES[nkey(q)];return typeof v==='string'&&v?v.slice(0,30):plain(q)},own=q=>nameOf(q)!==plain(q);
function rename(q,v){v=String(v).replace(/\s+/g,' ').trim().slice(0,30);if(v&&v!==plain(q))NAMES[nkey(q)]=v;else delete NAMES[nkey(q)];try{disk.setItem(NK,JSON.stringify(NAMES))}catch(e){/* kept until the page closes */}axMenu(false);nameEdit(false)}
function nameEdit(on){const q=AX.list[AX.cur];$('#nmf').hidden=!on;$('#nm').hidden=!!on;if(on&&q){$('#nmi').value=own(q)?nameOf(q):'';$('#nmi').placeholder=plain(q);$('#nmi').focus()}axLabels()}
function axLabels(){const tip=q=>AX.files[q.file].name+(own(q)?', '+plain(q):'');[...strip.children].forEach((b,i)=>{const q=AX.list[i];b.lastChild.textContent=nameOf(q);b.setAttribute('aria-label','הצגת '+nameOf(q));b.title=tip(q)});const q=AX.list[AX.cur];if(q){$('#axh span').textContent=nameOf(q);$('#axh').title=tip(q);$('#nmt').textContent=nameOf(q)+(own(q)?' ('+plain(q)+')':'')}}
function axMenu(on){$('#axm').hidden=!on;$('#axh').setAttribute('aria-expanded',!!on);if(on)axThumbs();else if(!$('#nmf').hidden)nameEdit(false)}
const axStep=d=>axPick((AX.cur+d+AX.list.length)%AX.list.length),holder=im=>{AI=im;ready=!!(im&&im.naturalWidth)};
function axStrip(){strip.innerHTML='';AX.list.forEach((q,i)=>{const b=document.createElement('button');b.innerHTML='<canvas width="152" height="96"></canvas><span></span>';b.onclick=()=>axPick(i);strip.append(b)});nameEdit(false)}
function axPick(i){AX.cur=i;const q=AX.list[i];SHEET=null;holder(null);if(q.img){SHEET={x:q.x,y:q.y,px:q.px};const im=new Image();im.onload=()=>{if(AX.state!=='on'||AX.list[AX.cur]!==q)return;holder(im);annex()};im.src=q.img}else{const c=$('#ac');c.width=c.width||1;axPaint()}nameEdit(false);axMenu(false);axShow()}
// small pictures of the chosen plot, only while the menu is open
function axThumbs(){if(AX.state!=='on'||$('#axm').hidden)return;[...strip.children].forEach((b,i)=>{b.setAttribute('aria-pressed',i===AX.cur);const c=b.firstChild,q=AX.list[i];if(!q.small)return;const im=q.th=q.th||new Image(),go=()=>{const p=D.plots[id],xs=p.plot.map(v=>v[0]),ys=p.plot.map(v=>v[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),s=Math.min(152/(x1-x0+6),96/(y1-y0+6)),g=c.getContext('2d'),z=q.spx,w=152/s*z,h=96/s*z;g.fillStyle='#fff';g.fillRect(0,0,152,96);g.drawImage(im,((x0+x1)/2+p.o[0]-q.x)*z-w/2,(p.o[1]-(y0+y1)/2-q.y)*z-h/2,w,h,0,0,152,96)};im.onload=go;if(!im.src)im.src=q.small;else if(im.complete)go()})}
const TXT={none:()=>'<h3>נספח הבינוי של התוכנית</h3><p>בוחרים את קובץ ה־PDF של הנספח, והכלי מוצא לבד את המגרשים בגיליונות. אם יש כמה קבצים, אפשר לבחור את כולם יחד.</p><button class="go main" data-x="file">בחירת קובץ PDF</button><p class="s">הקובץ לא נשלח לשום מקום. הקריאה נעשית במחשב שלך.</p>',
  read:()=>'<h3>קורא את הנספח</h3><progress id="rp"></progress><p id="rs" role="status"></p><button class="go" data-x="stop">ביטול</button><p class="s">'+(AX.files.some(f=>f.size>2e7)?'הקובץ כבד והקריאה יכולה לקחת יותר מדקה. אם הדפדפן נתקע, מרעננים את הדף.':'קובץ כבד יכול לקחת עד דקה. אפשר להמשיך לעבוד בינתיים.')+'</p>',
  miss:()=>'<h3>המגרשים לא נמצאו בנספח</h3><p>הכלי לא מצא התאמה בטוחה, ולכן לא מציג מיקום משוער. אפשר לסמן שתי פינות על המפה ועל הנספח, והכלי ישלים את השאר.</p><button class="go main" data-x="two">סימון שתי פינות</button> <button class="go" data-x="file">בחירת קובץ אחר</button><p class="s">זה קורה בעיקר בנספח סרוק, כשהגיליון הודפס מוקטן, או כשנבחר קובץ של תוכנית אחרת.</p>',
  err:()=>'<h3>הנספח לא נקרא</h3><p>'+esc1(AX.err)+'</p><button class="go main" data-x="file">בחירת קובץ אחר</button>'};
function axShow(){
  const c=!SHEET&&CROP[id],on=LIVE?AX.state==='on':!!SHEET;$('#ai').hidden=$('#at').hidden=!c;if(c){$('#ai').src=c.img;$('#at').textContent=c.text}
  $('#load').hidden=!LIVE||on;$('#axt').hidden=LIVE&&!on;$('#ac').hidden=!on;$('#ov').hidden=!on;$('#axc').hidden=LIVE;$('#axh').hidden=!LIVE;$('#axp').hidden=$('#axq').hidden=strip.hidden=!LIVE||AX.list.length<2;if(!LIVE){$('#axo').hidden=true;return}
  if(!on){axMenu(false);$('#axo').hidden=true;document.querySelectorAll('#ax .fit').forEach(b=>{b.hidden=true});if(AX.drawn!==AX.state){$('#load').innerHTML=TXT[AX.state]();AX.drawn=AX.state}return}
  AX.drawn='';const q=AX.list[AX.cur],t=q.err?'לא הצלחנו לצייר את הגיליון הזה':!q.img?'מצייר את הגיליון…':q.no.includes(id)?`מגרש ${id} לא נמצא בגיליון הזה`:q.manual&&!q.tight?'המיקום לפי הסימון שלך בלבד, וייתכן פער של מטר או שניים':'';$('#axo').hidden=!t;$('#axo').textContent=t;$('#axn').textContent=AX.note;axThumbs();annex()}
// a plot that is not on the shown sheet: move to a sheet that has it
function axPlot(){if(LIVE&&AX.state==='on'&&AX.list[AX.cur].no.includes(id)){const i=AX.list.findIndex(q=>!q.no.includes(id));if(i>=0)return axPick(i)}axShow()}
function axSet(s){AX.state=s;if(s!=='on'){SHEET=null;holder(null)}AX.drawn='';axShow()}
// the worker, one question at a time per id
let wk=null,wid=0;const wait=new Map(),wkEnd=()=>{if(wk)wk.terminate();wk=null;wait.forEach(w=>w.no(Error('stopped')));wait.clear()};
function ask(m,move){if(!wk){wk=new Worker('annex_work.js');wk.onmessage=e=>{const w=wait.get(e.data.id);wait.delete(e.data.id);if(w)e.data.error?w.no(Error(e.data.error)):w.ok(e.data)};wk.onerror=e=>{const all=[...wait.values()];wait.clear();wk=null;all.forEach(w=>w.no(Error(e.message||'worker')))}}return new Promise((ok,no)=>{m.id=++wid;wait.set(m.id,{ok,no});wk.postMessage(m,move||[])})}
const docs=new Map(),docOf=f=>{if(!docs.has(f))docs.set(f,AnnexRead.open(AX.files[f]));return docs.get(f)},shut=()=>{docs.forEach(d=>d.then(x=>x.close()).catch(()=>{}));docs.clear()};
function axStop(){AX.run++;wkEnd();shut();AX.list.forEach(q=>[q.img,q.small].forEach(u=>u&&URL.revokeObjectURL(u)));AX.list=[];AX.pages=[];AX.cur=0;AX.note='';AX.err=''}
async function axRead(files){
  files=[...files].sort((a,b)=>a.name.localeCompare(b.name,'he',{numeric:true}));if(!files.length)return;axStop();const run=AX.run,live=()=>run===AX.run;AX.files=files;axSet('read');const say=(t,v,m)=>{$('#rs').textContent=t;if(m){$('#rp').max=m;$('#rp').value=v}};
  const found=[],bad=[],lost=[];
  try{
    say('פותח את הקובץ');await ask({do:'start',geo:PLAN_GEO,x0:PLAN_MAP.x0,y1:PLAN_MAP.y1});
    for(let f=0;f<files.length;f++){let d=null;try{d=await docOf(f)}catch(e){if(!live())return;console.error(e);bad.push(files[f].name+(e&&e.name==='PasswordException'?' (נעול בסיסמה)':''));docs.delete(f);continue}if(!live())return;for(let i=1;i<=d.n;i++)AX.pages.push({file:f,fp:i,page:AX.pages.length+1,key:f+'|'+i})}
    for(const[n,P]of AX.pages.entries()){
      say(`מחפש את המגרשים בגיליון ${n+1} מתוך ${AX.pages.length}`,n,AX.pages.length);
      try{const d=await docOf(P.file),L=await d.lines(P.fp);if(!live())return;P.w=L.w;P.h=L.h;d.free(P.fp);const r=await ask({do:'find',key:P.key,seg:L.seg,w:L.w,h:L.h},[L.seg.buffer]);if(!live())return;
        const c=q=>[q.A[0]*D.w/2+q.A[1]*D.h/2+q.A[2],q.A[3]*D.w/2+q.A[4]*D.h/2+q.A[5]];r.list.sort((a,b)=>{const p=c(a),q=c(b);return Math.abs(p[1]-q[1])>P.h*.12?p[1]-q[1]:q[0]-p[0]}); // as read: rows from the top, right to left
        r.list.forEach((q,i)=>found.push({...P,...q,d:i+1,many:r.list.length>1}));if(!r.list.length)lost.push(P.page)}
      catch(e){if(!live())return;console.error(e);if(!wk)throw e;lost.push(P.page)}}
  }catch(e){if(!live())return;console.error(e);AX.err='משהו השתבש בקריאה. אפשר לנסות שוב, או לבחור קובץ אחר.';shut();return axSet('err')}
  if(!AX.pages.length){AX.err='הקובץ לא נפתח: '+bad.join(', ')+'. צריך קובץ PDF תקין ובלי סיסמה.';shut();return axSet('err')}
  // a small key map of the plan beside real drawings is not shown, unless it is the only place of some plot
  const fine=Math.min(...found.map(q=>q.scale)),real=found.filter(q=>q.scale<=3*fine),only=real.length?real[0].no.filter(n=>real.every(q=>q.no.includes(n))):[],keep=found.filter(q=>real.includes(q)||only.some(n=>!q.no.includes(n))),small=[...new Set(found.filter(q=>!keep.includes(q)).map(q=>q.page))].filter(n=>!keep.some(q=>q.page===n));
  const nums=a=>(a.length>1?'בגיליונות ':'בגיליון ')+a.join(', ');AX.note=[small.length?nums(small)+' יש רק מפה קטנה של התוכנית, ולכן לא מוצג ציור משם.':'',lost.length&&keep.length?'המגרשים לא נמצאו '+nums(lost)+'.':'',bad.length?'לא נפתח: '+bad.join(', ')+'.':''].filter(Boolean).join(' ');
  if(!keep.length){shut();return axSet('miss')}
  keep.forEach(q=>{q.many=keep.some(o=>o!==q&&o.page===q.page)});AX.list=keep;AX.cur=0;AX.state='on';axStrip();const i=keep.findIndex(q=>!q.no.includes(id));axPick(Math.max(0,i))}
// draws the sheets one by one, the shown one first
const blob=c=>new Promise((ok,no)=>c.toBlob(b=>b?ok(URL.createObjectURL(b)):no(Error('picture')),'image/jpeg',.86));let painting=-1; // the run that is drawing: a drawing cut off by a new file may never answer, and must not block the next one
async function axPaint(){
  if(painting===AX.run)return;const run=painting=AX.run,live=()=>run===AX.run,todo=q=>q&&!q.img&&!q.err;
  for(;;){const q=todo(AX.list[AX.cur])?AX.list[AX.cur]:AX.list.find(todo);if(!q||!live())break;
    try{const d=await docOf(q.file),s=AnnexRead.shot(q.A,D.w,D.h,q,20,24e6),c=await d.paint(q.fp,s.m,s.W,s.H);if(!live())break;const k=Math.min(1,1400/Math.max(s.W,s.H)),t=document.createElement('canvas');t.width=Math.max(1,Math.round(s.W*k));t.height=Math.max(1,Math.round(s.H*k));t.getContext('2d').drawImage(c,0,0,t.width,t.height);const small=await blob(t),img=await blob(c);c.width=t.width=0;if(!live()){URL.revokeObjectURL(img);URL.revokeObjectURL(small);break}
      Object.assign(q,{x:s.x,y:s.y,px:s.px,spx:s.px*k,small,img});if(!AX.list.some(o=>todo(o)&&o.key===q.key))d.free(q.fp)}
    catch(e){if(!live())break;console.error(e);q.err=true}
    if(AX.list[AX.cur]===q){const open=!$('#axm').hidden,edit=!$('#nmf').hidden;if(open||edit){const v=$('#nmi').value;axPick(AX.cur);axMenu(true);if(edit){nameEdit(true);$('#nmi').value=v}}else axPick(AX.cur)}else axThumbs()}
  if(live()){painting=-1;shut()}}
$('#ax').addEventListener('click',e=>{const x=e.target.dataset&&e.target.dataset.x;if(x==='file')$('#axf').click();if(x==='stop'){axStop();axSet('none')}if(x==='two'){axMenu(false);tpOpen()}});
$('#axf').onchange=()=>{const f=[...$('#axf').files];$('#axf').value='';axRead(f)};
$('#axh').onclick=()=>axMenu($('#axm').hidden);$('#axp').onclick=()=>axStep(-1);$('#axq').onclick=()=>axStep(1);$('#ac').addEventListener('pointerdown',()=>axMenu(false));
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(!$('#tp').hidden)tpClose();else if(!$('#axm').hidden){axMenu(false);$('#axh').focus()}});
$('#nme').onclick=()=>nameEdit(true);$('#nmx').onclick=()=>nameEdit(false);$('#nmf').onsubmit=e=>{e.preventDefault();rename(AX.list[AX.cur],$('#nmi').value)};
$('#nmf').addEventListener('click',e=>{const v=e.target.dataset&&e.target.dataset.v;if(v)rename(AX.list[AX.cur],v)});$('#nmi').addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();nameEdit(false)}});
// ---- two matching corners: a = plan map (metres, x right, y down), b = the sheet (mm). A click on the sheet counts only when it is close enough to be exact
const NEAR=5.5,TP={a:[],b:[],v:null,A:null,page:null,run:0,px:0,say:'',base:null,tile:null,task:null,doc:null,fix:null},rings=D.map.flatMap(f=>f.r),corners=rings.flat();
const turn=()=>TP.A||TP.busy||!TP.base?'':TP.a.length>TP.b.length?'b':'a',tpS=(c,v)=>Math.min(c.clientWidth/v.w,c.clientHeight/v.h)*v.k,fitB=()=>Object.assign(TP.v.b,{k:1,x:TP.page.w/2,y:TP.page.h/2});
function tpOpen(){const q=AX.state==='on'?AX.list[AX.cur]:null;TP.fix=q;$('#tp').hidden=false;const s=$('#tpg');s.innerHTML='';AX.pages.forEach((p,i)=>{const o=document.createElement('option');o.value=i;o.textContent='גיליון '+p.page;o.title=AX.files[p.file].name;s.append(o)});s.hidden=AX.pages.length<2;const i=Math.max(0,q?AX.pages.findIndex(p=>p.key===q.key):0);s.value=i;tpLoad(i);$('#tpx').focus()}
function tpDrop(){TP.run++;clearTimeout(TP.timer);if(TP.task)TP.task.cancel();TP.task=null;if(TP.doc)TP.doc.then(d=>d.close()).catch(()=>{});TP.doc=null;TP.base=TP.tile=null}
function tpClose(){tpDrop();$('#tp').hidden=true}
function tpReset(){TP.a=[];TP.b=[];TP.A=null;TP.busy=false;TP.say=''}
async function tpLoad(i){tpDrop();tpReset();const run=TP.run,live=()=>run===TP.run,P=AX.pages[i];TP.page=P;TP.v={a:{k:1,x:D.w/2,y:D.h/2,w:D.w*1.08,h:D.h*1.08},b:{k:1,x:1,y:1,w:P.w||1,h:P.h||1}};tpDraw();
  try{TP.doc=AnnexRead.open(AX.files[P.file]);const d=await TP.doc,z=await d.size(P.fp);if(!live())return;Object.assign(P,z);Object.assign(TP.v.b,{w:z.w,h:z.h});const s=Math.min(2600/z.w,2600/z.h,4),c=await d.paint(P.fp,[s,0,0,s,0,0],Math.round(z.w*s),Math.round(z.h*s),t=>{TP.task=t});if(!live())return;TP.task=null;TP.base={c,s};fitB()}catch(e){if(!live())return;console.error(e);TP.say='לא הצלחנו לצייר את הגיליון הזה. אפשר לבחור גיליון אחר.'}
  tpDraw()}
// a sharp picture of the visible part, a moment after the view stops moving
function tpSharp(){clearTimeout(TP.timer);const c=$('#tpb'),v=TP.v.b,r=Math.min(window.devicePixelRatio||1,2),s=tpS(c,v)*r;if(!TP.base||s<=TP.base.s*1.15)return;TP.timer=setTimeout(async()=>{const run=TP.run,W=Math.round(c.clientWidth*r),H=Math.round(c.clientHeight*r),x=v.x-W/2/s,y=v.y-H/2/s,t0=TP.tile;if(t0&&t0.x===x&&t0.y===y&&t0.s===s)return;if(TP.task)TP.task.cancel();let mine=null;try{const k=await(await TP.doc).paint(TP.page.fp,[s,0,0,s,-x*s,-y*s],W,H,t=>{TP.task=mine=t});if(run!==TP.run)return;if(TP.task===mine)TP.task=null;TP.tile={c:k,x,y,s};tpDraw(true)}catch(e){/* cancelled by a newer view */}},220)}
function tpDraw(still){if($('#tp').hidden)return;const t=turn(),N=Math.min(TP.a.length,TP.b.length)+1,near=TP.base&&tpS($('#tpb'),TP.v.b)>=NEAR;
  $('#tph').textContent=TP.busy?'מתאים לקווי הנספח…':TP.A?'הקווים האדומים יושבים על הנספח?':!TP.base?(TP.say?'הגיליון לא נטען':'טוען את הגיליון…'):t==='a'?`פינה ${N} מתוך 2: לוחצים עליה במפת התוכנית`:!near?`פינה ${N} מתוך 2: לוחצים על אותה פינה בנספח. הלחיצה הראשונה מתקרבת`:`פינה ${N} מתוך 2: עכשיו לוחצים בדיוק על הפינה בנספח`;
  $('#tpp').textContent=TP.say||(TP.A?'אם כן, מאשרים. אם לא, מסמנים מחדש.':'כדאי לבחור שתי פינות רחוקות זו מזו. גלגלת מקרבת, גרירה מזיזה.');
  $('#tpy').hidden=!TP.A;$('#tpr').hidden=!TP.a.length||TP.busy;['a','b'].forEach(n=>$('#tp'+n).parentNode.classList[t===n?'add':'remove']('now'));
  for(const n of['a','b']){const c=$('#tp'+n),v=TP.v[n],W=c.clientWidth,H=c.clientHeight;if(!W||!H)continue;const r=Math.min(window.devicePixelRatio||1,2),g=c.getContext('2d'),s=tpS(c,v)*r;c.width=Math.round(W*r);c.height=Math.round(H*r);const X=x=>c.width/2+(x-v.x)*s,Y=y=>c.height/2+(y-v.y)*s;g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
    const path=(R,f)=>{g.beginPath();R.forEach(q=>{q.forEach((p,i)=>{const z=f?f(p):p;g[i?'lineTo':'moveTo'](X(z[0]),Y(z[1]))});g.closePath()})};
    if(n==='a'){path(rings);g.fillStyle='#f3f5f7';g.fill('evenodd');g.strokeStyle='#3b4a58';g.lineWidth=1.2*r;g.stroke();path(D.map.filter(f=>f.n===id).flatMap(f=>f.r));g.strokeStyle='#17232f';g.lineWidth=3*r;g.stroke();g.font=`600 ${13*r}px Segoe UI,Arial`;g.textAlign='center';g.fillStyle='#17232f';labels.filter(l=>l.w*s>30*r&&l.h*s>17*r).forEach(l=>g.fillText(l.n,X(l.c[0]),Y(l.c[1])))}
    else if(TP.base){g.imageSmoothingQuality='high';g.drawImage(TP.base.c,X(0),Y(0),TP.page.w*s,TP.page.h*s);const q=TP.tile;if(q&&q.s>=s*.6)g.drawImage(q.c,X(q.x),Y(q.y),q.c.width/q.s*s,q.c.height/q.s*s);if(TP.A){const A=TP.A;path(rings,p=>[A[0]*p[0]+A[1]*p[1]+A[2],A[3]*p[0]+A[4]*p[1]+A[5]]);g.strokeStyle='#e00000';g.lineWidth=1.8*r;g.stroke()}if(!still)tpSharp()}
    TP[n].forEach((p,i)=>{const x=X(p[0]),y=Y(p[1]);g.beginPath();g.arc(x,y,9*r,0,7);g.strokeStyle='#fff';g.lineWidth=5*r;g.stroke();g.strokeStyle='#e00000';g.lineWidth=2.5*r;g.stroke();g.beginPath();g.arc(x,y,1.8*r,0,7);g.fillStyle='#e00000';g.fill();g.font=`700 ${15*r}px Segoe UI,Arial`;g.textAlign='center';g.strokeStyle='#fff';g.lineWidth=4*r;g.strokeText(i+1,x,y-14*r);g.fillText(i+1,x,y-14*r)})}}
async function tpPut(n,x,y){
  if(turn()!==n)return;const v=TP.v[n],s=tpS($('#tp'+n),v);TP.say='';
  if(n==='a'){let m=1e9,w=null;corners.forEach(p=>{const d=Math.hypot(p[0]-x,p[1]-y);if(d<m){m=d;w=p}});const o=TP.a[0];if(m*s>18)TP.say='לוחצים קרוב יותר לפינה של מגרש.';else if(o&&Math.hypot(o[0]-w[0],o[1]-w[1])<Math.min(60,Math.min(D.w,D.h)*.15))TP.say='הפינה קרובה מדי לראשונה. בוחרים פינה רחוקה יותר.';else TP.a.push(w);return tpDraw()}
  if(s<NEAR){v.k*=1.15*NEAR/s;v.x=x;v.y=y;return tpDraw()}
  if(x<0||y<0||x>TP.page.w||y>TP.page.h)return;TP.b.push([x,y]);TP.px=Math.max(TP.b.length>1?TP.px:0,1/s);if(TP.b.length<2){fitB();return tpDraw()}
  const run=TP.run,a=TP.a.slice(),b=TP.b.slice();TP.busy=true;fitB();tpDraw();let r=null;try{r=await ask({do:'two',key:TP.page.key,a,b,px:TP.px})}catch(e){console.error(e)}if(run!==TP.run||TP.b.length<2||TP.b[1]!==b[1])return;TP.busy=false;
  if(!r||r.bad){tpReset();TP.say='הפינות לא מתאימות זו לזו. מתחילים מחדש.'}else{TP.A=r.A;TP.r=r;TP.say=r.tight?'':'לא נמצאו בנספח קווים שמתאימים לסימון, אז המיקום הוא לפי הלחיצות בלבד. אם הקווים לא יושבים על הציור, מסמנים מחדש.';const u=corners.map(p=>[r.A[0]*p[0]+r.A[1]*p[1]+r.A[2],r.A[3]*p[0]+r.A[4]*p[1]+r.A[5]]),lo=i=>Math.min(...u.map(p=>p[i])),hi=i=>Math.max(...u.map(p=>p[i])),w=hi(0)-lo(0),h=hi(1)-lo(1);Object.assign(TP.v.b,{k:Math.max(1,.9*Math.min(TP.page.w/w,TP.page.h/h)),x:(lo(0)+hi(0))/2,y:(lo(1)+hi(1))/2})}
  tpDraw()}
['a','b'].forEach(n=>{const c=$('#tp'+n);let g=null;const at=e=>{const b=c.getBoundingClientRect(),v=TP.v[n],s=tpS(c,v);return[v.x+(e.clientX-b.left-b.width/2)/s,v.y+(e.clientY-b.top-b.height/2)/s]};
  c.addEventListener('wheel',e=>{e.preventDefault();const v=TP.v[n],p=at(e),s1=tpS(c,v)/v.k,top=n==='a'?14:Math.max(14,14/s1),k=Math.max(1,Math.min(top,v.k*Math.exp(-e.deltaY*(e.deltaMode?.05:.0015)))),q=v.k/k;v.x=p[0]+(v.x-p[0])*q;v.y=p[1]+(v.y-p[1])*q;v.k=k;if(k===1){if(n==='b')fitB();else{v.x=D.w/2;v.y=D.h/2}}tpDraw()},{passive:false});
  c.addEventListener('pointerdown',e=>{g={x:e.clientX,y:e.clientY,m:false};c.setPointerCapture(e.pointerId)});
  c.addEventListener('pointermove',e=>{if(!g)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;if(!g.m&&Math.hypot(dx,dy)<5)return;g.m=true;const v=TP.v[n],s=tpS(c,v);v.x-=dx/s;v.y-=dy/s;g.x=e.clientX;g.y=e.clientY;tpDraw()});
  c.addEventListener('pointerup',e=>{const q=g;g=null;if(q&&!q.m)tpPut(n,...at(e))});c.addEventListener('pointercancel',()=>{g=null})});
$('#tpx').onclick=tpClose;$('#tpr').onclick=()=>{tpReset();if(TP.base)fitB();tpDraw()};$('#tpg').onchange=()=>tpLoad(+$('#tpg').value);
// the marked place replaces the wrong one on the same sheet, or joins the list
$('#tpy').onclick=()=>{const P=TP.page,r=TP.r,old=TP.fix&&TP.fix.key===P.key?AX.list.indexOf(TP.fix):-1,used=AX.list.filter(q=>q.key===P.key).map(q=>q.d),q={...P,A:r.A,scale:r.scale,no:r.no,tight:r.tight,manual:true,d:old>=0?TP.fix.d:Math.max(0,...used)+1};tpClose();if(old>=0){[TP.fix.img,TP.fix.small].forEach(u=>u&&URL.revokeObjectURL(u));AX.list[old]=q}else{AX.list.push(q);AX.list.sort((a,b)=>a.page-b.page||a.d-b.d)}AX.list.forEach(o=>{o.many=AX.list.some(z=>z!==o&&z.page===o.page)});AX.state='on';AX.cur=AX.list.indexOf(q);axStrip();axPick(AX.cur)};
addEventListener('resize',()=>tpDraw());
const annexOf=()=>LIVE||SHEET||CROP[id];
function mode(m){want=m;if(m==='ax'&&!annexOf())m='none';const v=$('#view');v.dataset.m=m;v.className='';document.querySelectorAll('[data-big]').forEach(b=>b.textContent='הגדלה');document.querySelectorAll('#mode button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));zoomed();redraw()}
document.querySelectorAll('[data-big]').forEach(b=>b.onclick=()=>{const v=$('#view'),on=v.className!=='big1';v.className=on?'big1':'';b.textContent=on?'חזרה להדמיה לצד':'הגדלה';zoomed();redraw()});
document.querySelectorAll('#mode button').forEach(b=>{b.onclick=()=>mode(b.dataset.m)});$('#oc').onchange=annex;
// ---- typical floor
function floorPlan(){
  const p=D.plots[id],alt0=p.alts[alt];if(!alt0)return;const a=alt0.raw,q=a.plan;$('#fcap').textContent='קומה טיפוסית: '+alt0.t;
  if(!q){$('#psvg').innerHTML='';$('#fkey').innerHTML='';$('#ftext').textContent=p.units&&p.uses.res?'אין קומת מגורים טיפוסית בחלופה הזאת.':'אין מגורים במגרש הזה, ולכן אין קומה טיפוסית.';return}
  const xs=p.plot.map(v=>v[0]),x0=0,y1=0,w=Math.max(...xs)-Math.min(...xs)+8,fs=Math.max(1.9,Math.min(3,w/45));
  const path=(ps,f,st,sw,c)=>`<path${c?` class="${c}"`:''} d="${ps.map(r=>'M'+r.map(v=>(v[0]-x0).toFixed(2)+' '+(y1-v[1]).toFixed(2)).join('L')+'Z').join('')}" fill="${f}" stroke="${st}" stroke-width="${sw}" fill-rule="evenodd"/>`;
  const big=ps=>ps.slice().sort((x,y)=>Math.abs(area(y))-Math.abs(area(x)))[0],dark=n=>n.facade<5.95;
  $('#psvg').innerHTML=`<svg role="img" aria-label="תוכנית קומה טיפוסית">`+path([p.plot],'#f3f5f7','#17232f',.3)+p.envs.map(r=>path([r],'none','#c1121f',.2)).join('')+q.other.map(o=>path(o.ps,hex(COL[o.use]),'#26323d',.2)).join('')
   +(balc?(a.balconies||[]).filter(b=>b.level===q.level).map(b=>path(b.ps,'#fff','#8a7a50',.12,'balc')).join(''):'')+q.homes.map(n=>path(n.ps,dark(n)?'#eb9a9f':n.small?'#f7e3ae':'#e4b95a','#5b4a1e',.22)).join('')+q.halls.map(c=>path(c.ps,c.long?'#e8a13a':'#dde2e6','#5b4a1e',.12)).join('')+q.cores.map(c=>path(c,'#b4bcc3','#5b4a1e',.2)).join('')
   +q.homes.map(n=>{const c=mid(big(n.ps));return `<text x="${(c[0]-x0).toFixed(1)}" y="${(y1-c[1]+fs*.35).toFixed(1)}" font-size="${fs.toFixed(1)}" text-anchor="middle">${Math.round(n.area)}</text>`}).join('')+'</svg>';
  const long=q.halls.filter(c=>c.long),sum=(l,k)=>l.reduce((t,x)=>t+x[k],0);
  $('#fkey').innerHTML=[['#e4b95a','דירה'],['#f7e3ae','דירה קטנה'],['#b4bcc3','גרעין']].concat(q.halls.some(c=>!c.long)?[['#dde2e6','מסדרון']]:[],long.length?[['#e8a13a','מסדרון ארוך מ־10 מ\'']]:[],[['#fff','מרפסת']]).concat(q.dark?[['#eb9a9f','פחות מ־6 מ\' חזית']]:[],q.other.some(o=>o.use==='emp')?[[hex(COL.emp),'תעסוקה']]:[]).map(k=>`<span><i style="background:${k[0]}"></i>${k[1]}</span>`).join('')+'<span>המספר: מ"ר לדירה, כולל קירות</span>';
  const split=Object.entries({fabric:'מרקמי',tower:'מגדל'}).map(([k,n])=>{const z=q.per.filter(x=>x.type===k),ar=z.reduce((t,x)=>t+x.area,0),co=z.reduce((t,x)=>t+x.core,0);return ar?`${n}: ${fmt(ar-co)} מ"ר לדירות (${Math.round((1-co/ar)*100)}%) ו־${fmt(co)} מ"ר לגרעינים${q.halls.length?' ולמסדרונות':''}, ${sum(z,'cores')===1?'גרעין אחד':sum(z,'cores')?sum(z,'cores')+' גרעינים':'בלי גרעין'}`:''}).filter(Boolean);
  const miss=q.per.reduce((m,x)=>m+x.want-x.n,0),T=q.per.reduce((m,x)=>{(m[x.type]=m[x.type]||[]).push(x.n);return m},{}),say=[];if(T.tower)say.push(T.tower.length>1?`${T.tower.join(' ו־')} דירות במגדלים`:`${T.tower[0]} דירות במגדל`);if(T.fabric)say.push(`${T.fabric.reduce((x,y)=>x+y,0)} דירות בבנייה המרקמית`);
  const row=(t,c)=>`<p${c?` class="${c}"`:''}>${t}</p>`;
  $('#ftext').innerHTML=row(`<b>קומה ${q.level+1}: ${say.join(', ')}.</b>`)+split.map(t=>row(t+'.')).join('')+row(`דירה ממוצעת כ־${Math.round(q.avg)} מ"ר, ${Math.round(q.smallShare*100)}% דירות קטנות${q.smallShare<Engine.RULES.small?(Engine.RULES.unread?' (החלוקה בשרטוט קבועה; התקנון דורש':' (התקנון דורש')+' לפחות '+Math.round(Engine.RULES.small*100)+'%)':''}.`)
    +row(miss>Math.max(1,.05*q.homes.length)?`כדי להכניס את כל ${fmt(p.units)} הדירות צריך בקומה הזו עוד ${miss}, ולכן הדירות יצטרכו להיות קטנות יותר.`:`בקצב הזה נכנסות בערך כל ${fmt(p.units)} הדירות.`)
    +(q.dark?row(`${q.dark} דירות עם פחות מ־6 מ' חזית לאור.`,'bad'):row("לכל הדירות לפחות 6 מ' חזית לאור."))+(q.deep>.15?row('הקומה עמוקה מאוד: חלק מהשטח רחוק יותר מ־11 מ\' מכל חלון, ולכן הדירות עמוקות וחשוכות בחלקן.','bad'):'')+(sum(q.per,'far')?row(`${sum(q.per,'far')===1?'דירה אחת לא מגיעה':sum(q.per,'far')+' דירות לא מגיעות'} לגרעין, ולא נמצא לה מקום למסדרון ישר.`.replace('לה מקום',sum(q.per,'far')===1?'לה מקום':'להן מקום'),'bad'):'')+(long.length?row(`${long.length===1?'מסדרון אחד ארוך':long.length+' מסדרונות ארוכים'} מ־10 מ'.`,'bad'):'')+(q.per.some(x=>!x.fit)?row('יש בניין קטן מדי לגרעין בגודל הזה (הגרעין היה תופס יותר משליש הקומה), ולכן הוא מצויר בלי גרעין.','bad'):'')+(a.balconies&&!a.setback&&!Engine.RULES.unread&&Engine.flushSides(PLAN_DATA.plots[id]).length?row('לרחוב שבו קו הבניין יושב על קו המגרש אין מרפסות בולטות: התקנון אוסר לחרוג מקו המגרש.'):'')+row('<span style="color:var(--mut)">חלוקה סכמטית: הדירות לאורך החזית וסביב הגרעינים, ומסדרון רק לדירה שלא נוגעת בגרעין.</span>');
  planView();
}
let told=true;const tell=()=>{$('#ftext').hidden=!told;$('#ft').textContent=told?'הסתרת ההסבר':'הצגת ההסבר';$('#ft').setAttribute('aria-expanded',told);planView()};$('#ft').onclick=()=>{told=!told;tell()};
// side panels: with the map hidden, the plot list moves next to the title
document.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{const c=$('#app').classList,k=b.dataset.p,on=c.toggle(k);if(k==='nomap'){const h=$('#pick');on?$('#head').append(h):$('#map').append(h);}zoomed();redraw()});
// ---- side panel
function pane(){
  if(X.sel&&X.m)return inspectPane();
  const p=D.plots[id],a=p.alts[alt]||{none:1,raw:{},tw:[],notes:[]},miss=D.missing.length;document.querySelectorAll('#tabs [role=tab]').forEach(b=>b.setAttribute('aria-selected',b.dataset.t===tab));let h='';
  if(tab==='res'){
    const R0=Object.values(p.uses).reduce((x,y)=>x+y,0),O={bad:0,warn:1,cond:2,info:3},N=a.notes.slice().sort((x,y)=>O[x[0]]-O[y[0]]),imp=N.filter(n=>n[0]!=='info'),inf=N.filter(n=>n[0]==='info');
    h=`<button class="warnline" id="miss">${INFO.read?`בדיקה ראשונית: ${miss?miss+' הוראות בתקנון לא נבדקות':'יש הוראות בתקנון שהכלי לא בודק'}. לפרטים`:(CL?`<b>${ckText()}.</b> `:'')+(okd().length?`<b>${okText()}.</b> כל השאר לפי טבלה 5, התשריט והנחות כלליות.`:TS?'<b>יש ערכים מהתקנון שמחכים לאישור.</b> בינתיים התוצאה לפי טבלה 5 והתשריט, עם הנחות כלליות.':(CL?'':'<b>התקנון לא נקרא.</b> ')+'התוצאה לפי טבלה 5 והתשריט, עם הנחות כלליות.')+' זה כיוון ראשוני, לא בדיקת התאמה. לפרטים'}</button>`+(a.none?'<h3>אין חלופה אפשרית במגרש הזה</h3>'+p.notes.map(t=>`<p class="n">${t}</p>`).join(''):`<h3>${a.t}: <span class="st ${a.st}">${ST[a.st]}</span></h3><p class="mut" style="margin:0 0 6px">${a.s}</p>`+(imp.length?imp.map(n=>`<p class="n ${n[0]}">${n[1]}</p>`).join(''):'<p class="n">לא נמצאה בעיה בחלופה הזאת.</p>')
    +`<h3>מספרים</h3><dl>${a.tw.length?`<dt>קומות במגדלים</dt><dd>${a.tw.join(', ')}</dd>`:''}${a.fab?`<dt>קומות בבנייה מרקמית</dt><dd>${a.fab}</dd>`:''}<dt>גובה</dt><dd>כ־${a.h} מ'${p.maxH?` מתוך ${p.maxH}`:''}</dd>${a.raw.asl===null?'':`<dt>מעל פני הים</dt><dd>כ־${Math.round(a.raw.asl)} מ'</dd>`}<dt>תכסית</dt><dd>${a.cov}%</dd><dt>שטח פתוח</dt><dd>${fmt(a.open)} מ"ר</dd>${Engine.RULES.garden?`<dt>פנוי לגינון (נדרש ${fmt(a.raw.garden.need)})</dt><dd>${fmt(a.raw.garden.free)} מ"ר</dd>`:''}${a.raw.shared?`<dt>משותפים (מינימום)</dt><dd>${fmt(a.raw.shared)} מ"ר</dd>`:''}${p.base?`<dt>קומות מרתף נדרשות</dt><dd>${p.base.ok?p.base.floors+' מתוך '+p.base.max:'<span class="st bad">לא נכנס ב־'+p.base.max+'</span>'}</dd>`:''}</dl>`
    +(p.base&&(cellar||!p.base.ok)?`<h3>מרתפים</h3><p class="n${p.base.ok?'':' bad'}">${p.base.ok?`${fmt(p.base.need)} מ"ר נכנסים ב־${p.base.floors} קומות (מותר עד ${p.base.max}).`:`${fmt(p.base.need)} מ"ר לא נכנסים ב־${p.base.max} הקומות המותרות, יש מקום לכ־${fmt(p.base.cap)}.`} כדי לנצל את כל השטח המרתף צריך לתפוס לפחות ${Math.round(p.base.minShare*100)}% מהמגרש.${p.base.metroArea?` ברצועת המטרו (כ־${fmt(p.base.metroArea)} מ"ר) חושבה קומת מרתף אחת בלבד.`:''}${p.units&&p.uses.res&&!Engine.RULES.unread?` מחסנים: עד ${fmt(8*p.units)} מ"ר, במרתף או בקרקע.`:''}</p>`:'')
    +`<h3>הזכויות: ${fmt(R0)} מ"ר</h3><div class="bar">${Object.entries(p.uses).map(u=>`<div style="background:${hex(COL[u[0]])};width:${u[1]/R0*100}%"></div>`).join('')}</div><div class="uses">${Object.entries(p.uses).filter(u=>u[1]).map(u=>`<span><i style="background:${hex(COL[u[0]])}"></i>${USE[u[0]]} ${fmt(u[1])}</span>`).join('')}</div>`
    +(inf.length||p.notes.length||hnote(p)?`<h3>כדאי לדעת</h3>${inf.map(n=>n[1]).concat(p.notes,hnote(p)||[]).map(t=>`<p class="n">${t}</p>`).join('')}`:''));
  }else if(tab==='asm'){
    const li=x=>'<ul>'+x.map(t=>'<li>'+t+'</li>').join('')+'</ul>',q=a.raw.plan;
    h='<h3>אפשר לשנות</h3>'+[['depth','עומק בניין מרקמי',12,24,1,"מ'"],['plateRes','קומת מגדל מגורים',450,1000,50,'מ"ר'],['plateEmp','קומת מגדל תעסוקה',900,2400,100,'מ"ר'],['coreFabric',`גודל גרעין, בניין עד ${A.coreFloors} קומות`,30,100,5,'מ"ר'],['coreTower','גודל גרעין, בניין גבוה יותר',80,160,5,'מ"ר']].map(x=>`<label>${x[1]}<output>${A[x[0]]} ${x[5]}</output><input type="range" name="${x[0]}" data-u='${x[5]}' min="${x[2]}" max="${x[3]}" step="${x[4]}" value="${A[x[0]]}"></label>`).join('')
    +(q?`<p class="n">קומה טיפוסית, ${a.t}: ${Math.round((1-q.coreShare)*100)}% מהשטח לדירות, דירה ממוצעת כ־${Math.round(q.avg)} מ"ר.</p>`:'')+`<p class="mut">הגרעין כולל מדרגות, מעליות ומבואה. בבניין עד ${A.coreFloors} קומות יש גרעין לכל 4 דירות בערך (בבניין קצר די באחד לעד 6 דירות), ובבניין גבוה יותר לכל 6. הגדלים נמדדו בנספחי בינוי של כמה תוכניות. הגרעין משפיע רק על חלוקת הקומה לדירות, ולא על השאלה אם הזכויות נכנסות.</p><button class="go" id="reset">חזרה לברירת המחדל</button>`
    +(okd().length?'<h3>מהתקנון, באישורכם</h3>'+li(okd().map(i=>`${TK.TYPES[i.type].t}: ${TK.TYPES[i.type].show(i.v)}${i.sec?` (סעיף ${TK.esc(i.sec)})`:''}. ${TK.where(i.ids)}.`)):'')+'<h3>הנחות הכלי</h3>'+li(TK?TK.assume(D.notes,TS,ids):D.notes);
  }else{
    const li=x=>'<ul>'+x.map(t=>'<li>'+t+'</li>').join('')+'</ul>';
    h=INFO.read?`<h3>התקנון נקרא</h3><p class="mut">ההוראות שהכלי משתמש בהן נקראו מתקנון ${INFO.plan}. הן מופיעות בלשונית "הנחות".</p><h3>הוראות שהכלי לא בודק</h3>`+(miss?li(D.missing):'<p class="n">מה שלא נבדק בתוכנית הזאת כתוב בתוך ההנחות עצמן, למשל חניה, רמפות ומגבלת הנגר.</p>')+'<p class="mut">גם חלופה שמסומנת "נכנס" עלולה לסתור הוראות שלא נבדקו.</p>'
     :takPane(li);
  }
  $('#pane').innerHTML=h;
}
const okText=()=>okd().length===1?'ערך אחד מהתקנון אושר':okd().length+' ערכים מהתקנון אושרו';
// ---- the instructions tab of a loaded plan (approved sketch: sketch/takanon_sketch_1.html): copy the questions, paste the answer, approve value by value
const U={paste:!TS&&!CL,swap:null,ck:null,ckPlot:null,text:'',err:'',other:null,open:null,edit:null,copied:'',nosave:false};{const w=waits()[0];if(w)U.open=w.id}
const ERR={empty:'עוד לא הודבקה תשובה.',none:'לא מצאנו כאן תשובה במבנה שביקשנו. צריך להדביק את כל התשובה של ה־AI, שמתחילה ב־{ ומסתיימת ב־}.',cut:'סוף התשובה חסר, ולכן אי אפשר לקרוא אותה. כדאי לבקש מה־AI: "כתוב שוב את כל ה־JSON", ולהדביק שוב.',broken:'יש בתשובה תקלה, ואי אפשר לקרוא אותה. כדאי לבקש מה־AI: "תקן ל־JSON תקין וכתוב שוב את כולו", ולהדביק שוב.',long:'הטקסט ארוך מדי. צריך להדביק רק את התשובה.',blank:'בתשובה אין אף הוראה. אולי הודבקה השאלה עצמה במקום התשובה?',edit:'הערך לא מתאים.'};
function takRow(i){
  const T=TK.TYPES[i.type],e=TK.esc,o=U.open===i.id,r=TK.rival(TS,i),v=i.v===null?'חסר מספר':T.show(i.v),n=(t,c)=>`<p class="n${c?' '+c:''}">${t}</p>`;
  return `<div class="row"><button data-k="open" data-i="${e(i.id)}" aria-expanded="${o}"><span>${T.t}</span><b>${v}</b></button>${!o?'':`<div class="rb">${i.quote?`<blockquote>״${e(i.quote)}״${i.sec?`<br><span style="color:var(--mut)">סעיף ${e(i.sec)}</span>`:''}</blockquote>`:n(i.sec?`בתשובה אין ציטוט, רק סעיף: ${e(i.sec)}.`:'בתשובה אין ציטוט ואין סעיף, ולכן צריך לחפש את ההוראה בתקנון.','warn')}<p>חל על ${e(TK.where(i.ids))}. ההנחה של הכלי: ${T.was(PLAN_DATA.rules)}.</p>${i.st&&i.v!==i.ai&&i.ai!==null?`<p>בתשובה היה כתוב: ${T.show(i.ai)}.</p>`:''}${i.cond?n('תנאי או חריג, שהכלי לא מחשב: '+e(i.cond),'warn'):''}${i.notes.map(t=>n(e(t))).join('')}${T.hint?n(T.hint):''}${r?n(`כבר אישרתם כאן ערך אחר: ${T.show(r.v)}. אישור הערך הזה יחליף אותו.`,'warn'):''}`
    +(U.edit===i.id?`<p style="margin-top:8px"><label>הערך הנכון: ${T.bool?`<select id="ted"><option value="1"${i.v?' selected':''}>כן</option><option value="0"${i.v?'':' selected'}>לא</option></select>`:`<input id="ted" type="number" step="any" min="${T.min}" max="${T.max}" value="${i.v===null?'':i.v}"> ${T.u}`}</label></p>${U.err?n(U.err,'bad'):''}<div class="acts"><button class="go main" data-k="save" data-i="${e(i.id)}">אישור הערך</button><button class="go" data-k="back" data-i="${e(i.id)}">ביטול</button></div>`
     :`<div class="acts">${i.st==='ok'||i.v===null?'':`<button class="go main" data-k="ok" data-i="${e(i.id)}">נכון, לאשר</button>`}<button class="go" data-k="edit" data-i="${e(i.id)}">תיקון</button>${i.st==='no'?'':`<button class="go" data-k="no" data-i="${e(i.id)}">${i.st==='ok'?'ביטול האישור':'לא להשתמש'}</button>`}</div>`)+'</div>'}</div>`}
// ---- the list: one row per instruction of this plot, with the quote and three marks
const ckText=()=>{const c=CK.count(CL,id,WIDE),b=c.bad?(c.bad===1?'הוראה אחת לא מסתדרת':c.bad+' הוראות לא מסתדרות'):'',l=c.left?(c.left===1?'הוראה אחת עוד לא נבדקה':c.left+' הוראות עוד לא נבדקו'):'';return`תקנון, מגרש ${id}: ${[b,l].filter(Boolean).join(', ')||(c.n?'כל ההוראות נבדקו':'אין הוראות לבדיקה')}`};
const ckNext=()=>{const v=CK.view(CL,id,WIDE),r=v.own.concat(v.all).find(r=>CK.mark(CL,id,r)===undefined);U.ck=r?r.id:null};
function ckRow(r){
  const e=TK.esc,o=U.ck===r.id,v=CK.mark(CL,id,r),c=['ok','bad','wait'][v]||'wait';
  return `<div class="row ck${v===undefined?'':' d'+v}"><button data-k="ck" data-i="${e(r.id)}" aria-expanded="${o}"><span>${e(r.text)}</span><b class="st ${c}">${v===undefined?'לבדוק':['✓ ','✗ ',''][v]+CK.MARKS[v]}</b></button>${!o?'':`<div class="rb">${r.quote?`<blockquote>״${e(r.quote)}״${r.section?`<br><span style="color:var(--mut)">סעיף ${e(r.section)}</span>`:''}</blockquote>`:`<p class="n warn">בתשובה אין ציטוט${r.section?`, רק סעיף: ${e(r.section)}`:''}. צריך לחפש את ההוראה בתקנון.</p>`}${r.where?`<p>איפה בודקים בנספח: ${CK.WHERE[r.where]}</p>`:''}<div class="acts">${CK.MARKS.map((t,j)=>`<button class="go${v===j?' main':''}" data-k="mark" data-i="${e(r.id)}:${j}" aria-pressed="${v===j}">${t}</button>`).join('')}</div></div>`}</div>`}
function ckPane(li){
  if(U.ckPlot!==id){U.ckPlot=id;ckNext()}
  const e=TK.esc,mut=t=>`<p class="mut">${t}</p>`,v=CK.view(CL,id,WIDE),c=CK.count(CL,id,WIDE),part=(t,L)=>L.length?`<h3>${t} (${L.length})</h3>${L.map(ckRow).join('')}`:'';
  return mut(`ההוראות בתקנון שנוגעות לנפח הבנייה, לפי תשובת ה־AI${c.n?c.left?`. ${c.left} מתוך ${c.n} עוד לא נבדקו`:'. כולן נבדקו':''}. הכלי לא מחשב לפיהן. לחיצה על הוראה פותחת את הציטוט.`)+(ids.length>1?part('רק לחלק מהמגרשים',v.own)+part('לכל המגרשים',v.all):part('לבדיקה',v.own.concat(v.all)))+(c.n?'':'<p class="n">אין ברשימה הוראות לבדיקה במגרש הזה.</p>')
    +(v.info.length?`<h3>לידיעה (${v.info.length})</h3>`+li(v.info.map(r=>{const x=[r.on&&!r.on.length?'מגרשים '+e(r.plots.join(', ')):'',r.section?'סעיף '+e(r.section):''].filter(Boolean).join(', ');return e(r.text)+(x?` <span style="color:var(--mut)">(${x})</span>`:'')})):'')}
// the words "the plan's instructions file" are a link: download when tasrit handed the file over, else the plan's page on mavat
function docLink(){
  const e=TK.esc,L=INFO.docs||[],T='קובץ ההוראות של התוכנית',ext=n=>(/\.(pdf|docx?)$/i.exec(n)||['.pdf'])[0].toLowerCase(),kind=n=>ext(n)==='.pdf'?'PDF':'Word',a=(f,t,n)=>`<a href="${e(f.href)}" download="${e(('תקנון '+(INFO.plan||'')).trim().replace(/[\\/:*?"<>|\s]+/g,' ')+n+ext(f.name))}">${t}</a>`;
  if(L.length===1)return a(L[0],T,'')+` (${kind(L[0].name)}).`;
  if(L.length)return T+': '+L.map((f,i)=>a(f,`קובץ ${i+1}`,' '+(i+1))+` (${kind(f.name)})`).join(', ')+'.';
  return INFO.url?`<a href="${e(INFO.url)}" target="_blank" rel="noopener">${T}</a> (PDF). הקישור פותח את עמוד התוכנית ב"מידע תכנוני", ומשם מורידים.`:T+' (PDF).';
}
function takPane(li){
  const e=TK.esc,mut=t=>`<p class="mut">${t}</p>`,left=TK.assume(D.missing,TS,ids);
  if(U.paste||!TS&&!CL)return (TS||CL?`<button class="link" data-k="list" style="margin:0 0 12px">חזרה</button><h3 style="margin-top:0">${CL?'תשובה אחרת':'רשימת הוראות לבדיקה'}</h3>`+mut(CL?'רשימה חדשה תחליף את הרשימה הקיימת. סימונים של הוראות שמופיעות גם בה יישארו.':'הערכים שכבר אישרתם נשארים.'):'<h3>התקנון לא נקרא</h3>'+mut('ה־AI שלכם (ChatGPT, Claude, Gemini) יכול להכין ממנו רשימה של ההוראות שנוגעות לנפח הבנייה, ואתם תעברו עליה לכל מגרש.'))
    +`<h3>1. שואלים</h3>${mut("מעתיקים את השאלה, ומדביקים אותה בצ'אט יחד עם "+docLink())}<button class="go main" data-k="copy">${U.copied==='ok'?'הועתק':'העתקת השאלה'}</button>${U.copied==='no'?mut('הדפדפן חסם את ההעתקה. אפשר לסמן את הטקסט ולהעתיק:')+`<textarea readonly aria-label="השאלה להעתקה">${e(BINUI_QUESTIONS)}</textarea>`:''}`
    +`<h3>2. מדביקים את התשובה</h3><textarea id="tin" aria-label="התשובה מה־AI" placeholder="כל התשובה, כמו שהיא">${e(U.text)}</textarea><button class="go main" data-k="read">בדיקת התשובה</button>${U.err?`<p class="n bad" role="alert">${U.err}</p>`:''}${U.other?'<button class="link" data-k="force">המספר בתשובה שגוי, זו התוכנית הנכונה</button>':''}${U.swap?'<button class="link" data-k="swap">להחליף את הרשימה בכל זאת</button>':''}`
    +`<h3>3. עוברים על הרשימה</h3>${mut('כל הוראה מופיעה עם הסעיף והציטוט. משווים לנספח הבינוי ומסמנים: מסתדר, לא מסתדר או לא רלוונטי. הכלי לא מחשב לפי הרשימה.')}`+(TS||CL?'':'<h3>כדאי לבדוק בתקנון</h3>'+li(left));
  const foot='<button class="go" data-k="more">'+(CL?'הדבקת תשובה אחרת':'הכנת רשימת הוראות לבדיקה')+'</button>'+mut(U.nosave?'<b>הדפדפן לא מאפשר לשמור.</b> הסימונים והאישורים יימחקו כשהעמוד ייסגר.':'נשמר בדפדפן הזה, רק לתוכנית הזאת.'),note=U.note?`<p class="n warn">${U.note}</p>`:'';
  if(CL&&!(TS&&TS.items.length))return note+ckPane(li)+foot;
  const g=(s,t,m)=>{const L=TS.items.filter(i=>i.st===s);return L.length?`<h3>${t} (${L.length})</h3>${m?mut(m):''}${L.map(takRow).join('')}`:''},w=g(null,'לאישור','בודקים כל ערך מול הסעיף בתקנון. עד האישור נשארת ההנחה של הכלי.');
  return note+(CL?ckPane(li)+'<h3>ערכים מהתקנון שנכנסים לחישוב</h3>'+mut('מתשובה קודמת שהדבקתם. רק ערך שאישרתם משנה את התוצאה.'):'')+(CL&&!w?'':w||`<h3>${TS.items.length?'עברתם על כל הערכים':'אין בתשובה ערכים שהכלי יודע לחשב'}</h3>`)+g('ok','אושרו ונכנסו לחישוב')+g('no','לא בשימוש')
    +(CL?'':TS.warns.length?`<h3>כתוב בתקנון, והכלי לא בודק (${TS.warns.length})</h3>${mut('לפי תשובת ה־AI, בלי אישור שלכם.')}`+li(TS.warns.map(x=>`${e(x.t)}${/[.!?]$/.test(x.t)?'':'.'}${x.cond?' '+e(x.cond)+(/[.!?…]$/.test(x.cond)?'':'.'):''}${x.on||x.sec?` <span style="color:var(--mut)">(${[x.on&&e(x.on),x.sec&&'סעיף '+e(x.sec)].filter(Boolean).join(', ')})</span>`:''}`)):'')
    +(CL?'':'<h3>גם את אלה הכלי לא בדק</h3>'+li(left))+foot}
const badge=()=>{if(CL){const c=CK.count(CL,id,WIDE),w=waits().length;$('#tak').className=c.left||c.bad||w?'no':'';$('#tak').textContent=ckText()+(okd().length?` · ${okText()}`:'')+(w?` · ${w} ערכים לאישור`:'');return}const n=okd().length,w=waits().length;$('#tak').className=INFO.read||n&&!w?'':'no';$('#tak').textContent=INFO.read?'התקנון נקרא':n?`מהתקנון: ${okText().replace('מהתקנון ','')}${w?`, ${w} מחכים`:''}`:w?`התקנון: ${w} ערכים לאישור`:TS?'התקנון: לא אושרו ערכים':'התקנון לא נקרא'};
function ckTake(S){CL=S;U.nosave=!CK.save(disk,TKEY,CL);U.paste=false;U.text='';U.swap=null;U.ckPlot=null}
function takRead(force){
  const list=CK.isList(U.text),r=(list?CK:TK).parse(U.text);U.err='';U.other=U.swap=null;U.note='';if(r.error){U.err=ERR[r.error];return}
  const said=TK.clip(r.data.plan,60),same=TK.samePlan(r.data.plan,INFO.plan);if(same==='other'&&!force){U.err=`התשובה היא על תוכנית ${TK.esc(said)}, והתוכנית כאן היא ${INFO.plan}. לא נקלט כלום.`;U.other=1;return}
  const blur=same==='unknown'?'לא הצלחנו להשוות את מספר התוכנית שבתשובה. כדאי לוודא שזה התקנון הנכון.':'';
  if(list){const x=CK.replace(CL,CK.make(r.data,ids),ids);if(x.lost){U.swap={S:x.S,note:blur};U.err=`כבר סימנתם הוראות שלא מופיעות ברשימה החדשה. אם תחליפו, ${x.lost===1?'סימון אחד יימחק':x.lost+' סימונים יימחקו'}.`;return}ckTake(x.S);U.note=blur;return}
  const now=TK.read(r.data,LU,Engine.DEFAULTS);if(!now.items.length&&!now.warns.length){U.err=ERR.blank;return}
  TS=TK.merge(TS,{plan:said,...now});U.nosave=!TK.save(disk,TKEY,TS);U.paste=false;U.text='';U.open=(waits()[0]||{}).id;U.edit=null;U.note=blur;
}
function takDo(k,i){
  if(k==='ck')U.ck=U.ck===i?null:i;else if(k==='mark'){const j=i.lastIndexOf(':');if(CK.setMark(CL,id,i.slice(0,j),+i.slice(j+1))){U.nosave=!CK.save(disk,TKEY,CL);ckNext()}}else if(k==='swap'&&U.swap){const s=U.swap;ckTake(s.S);U.err='';U.note=s.note}else k=k||'';
  if(k==='ck'||k==='mark'||k==='swap'){badge();return pane()}
  const was=JSON.stringify(ids.map(p=>TK.patch(TS,p))),next=()=>{U.open=(waits()[0]||{}).id;U.edit=null;U.err='';U.nosave=!TK.save(disk,TKEY,TS)};
  if(k==='copy'){const done=s=>{U.copied=s;pane()};try{navigator.clipboard.writeText(BINUI_QUESTIONS).then(()=>done('ok'),()=>done('no'))}catch(e){done('no')}return}
  if(k==='read'||k==='force')takRead(k==='force');else if(k==='more'){U.paste=true;U.err=U.note='';U.copied=''}else if(k==='list'){U.paste=false;U.err='';U.other=U.swap=null}
  else if(k==='open'){U.open=U.open===i?null:i;U.edit=null;U.err=''}else if(k==='edit'){U.edit=i;U.err=''}else if(k==='back'){U.edit=null;U.err=''}
  else if(k==='ok'||k==='no'){if(TK.decide(TS,i,k))next()}
  else if(k==='save'){const it=TS.items.find(x=>x.id===i),T=it&&TK.TYPES[it.type],raw=String($('#ted').value).trim();if(it&&TK.decide(TS,i,'ok',T.bool?raw==='1':raw===''?null:+raw))next();else if(T)U.err=T.bool?ERR.edit:`צריך מספר${T.int?' שלם':''} בין ${T.min} ל־${T.max}.`}
  badge();if(JSON.stringify(ids.map(p=>TK.patch(TS,p)))!==was)again();else pane();
}
$('#pane').onclick=e=>{const b=e.target.closest&&e.target.closest('button')||e.target;if(b.dataset&&b.dataset.q)return inspectDo(b.dataset);if(b.id==='miss'){tab='tak';pane()}else if(b.id==='reset'){A={...Engine.DEFAULTS};again()}else if(TK&&b.dataset&&b.dataset.k)takDo(b.dataset.k,b.dataset.i)};
document.querySelectorAll('#tabs [role=tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.t;if(X.sel)inspect();else pane()});
$('#pane').oninput=e=>{const i=e.target;if(i.id==='tin'){U.text=i.value;U.swap=null}if(i.name)i.parentElement.querySelector('output').textContent=i.value+' '+i.dataset.u};$('#pane').onchange=e=>{const i=e.target;if(i.name){A[i.name]=+i.value;again()}};
// new assumptions: same plot, same alternative, same camera
function again(){const t=D.plots[id].alts[alt];ids.forEach(i=>{if(i!==id)delete D.best[i]});pick(id,true,t&&t.raw.key);rest()}
$('#tak').hidden=false;badge();$('#tak').onclick=()=>{if($('#app').classList.contains('noside'))$('#side .strip').onclick();tab='tak';if(X.sel)inspect();else pane()};
$('#skip').hidden=!INFO.skipped.length;$('#skip').textContent=INFO.skipped.join(' ');
// the other plots are checked one at a time, so the page stays responsive; after a change of assumption the map is computed again
let run=0;function rest(){const me=++run,L=ids.filter(i=>!D.best[i]);let t=Date.now();const step=()=>{if(me!==run)return;const i=L.shift();if(i===undefined)return drawMap();if(!D.best[i]){try{status(i,best(calc(i)))}catch(e){console.error(i,e);status(i,'bad')}rulesOf(id)}if(Date.now()-t>400){drawMap();t=Date.now()}setTimeout(step,0)};if(L.length)setTimeout(step,30)}
// ---- inspect layer (approved sketch: sketch/inspect_sketch.html): click a building, click it again for a floor. Numbers: src/inspect.js
const IN=BinuiInspect,X={m:null,sel:null};// sel: null = closed, {u:null} = all buildings, {u} = one building, {u,l} = one of its floors
const lvl=l=>l?`קומה ${l+1}`:'קומה 1 (קרקע)',unit=()=>X.sel&&X.sel.u!==null?X.m.units[X.sel.u]:null,floorOf=()=>{const u=unit();return u&&X.sel.l!==null?u.floors.find(f=>f.level===X.sel.l):null},m2=n=>fmt(n)+' מ"ר';
function inspect(u,l){ // no arguments = close
  X.sel=u===undefined?null:{u,l:l===undefined?null:l};if(X.sel&&$('#app').classList.contains('noside'))$('#side .strip').onclick();
  paint();pane();$('#pane').scrollTop=0;redraw();
}
const EDGE={on:new THREE.LineBasicMaterial({color:0x0b141c}),near:new THREE.LineBasicMaterial({color:0x26323d,transparent:true,opacity:.22}),far:new THREE.LineBasicMaterial({color:0x26323d,transparent:true,opacity:.1})};
function paint(){
  const s=X.sel,pickd=s&&s.u!==null;$('#ti').setAttribute('aria-pressed',!!s);
  if(scene)scene.traverse(o=>{const k=o.userData.pick;if(!k||!o.material)return;const near=pickd&&k.unit===s.u,on=!pickd||near&&(s.l===null||k.level===s.l),st=on?'on':near?'near':'far';
    if(o.isLineSegments){o.userData.edge=o.userData.edge||o.material;o.material=pickd?EDGE[st]:o.userData.edge;return}
    const m=o.material,b=o.userData.was=o.userData.was||{o:m.opacity,t:m.transparent};m.opacity=b.o*(on?1:near?.4:.13);const t=on?b.t:true;if(m.transparent!==t){m.transparent=t;m.needsUpdate=true}});
  const u=pickd&&unit(),f=u&&floorOf();$('#chip').hidden=!u;if(u)$('#chipt').textContent=`${u.name}${f?', '+lvl(f.level):''}: ${m2((f||u).area)}`;
}
function clickAt(x,y){ // screen point -> building; a second click on the same building -> the floor under the mouse
  if(!X.m||!scene)return;const r=$('#cv').getBoundingClientRect(),n=[(x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2];cam.updateMatrixWorld();
  const a=new THREE.Vector3(n[0],n[1],-1).unproject(cam),b=new THREE.Vector3(n[0],n[1],.5).unproject(cam),P=IN.pick([a.x,-a.z,a.y],[b.x-a.x,a.z-b.z,b.y-a.y],X.m.pieces);
  if(!P){if(X.sel)inspect();return}
  if(X.sel&&X.sel.u===P.unit)inspect(P.unit,P.level);else inspect(P.unit);
}
{let at=null,fingers=0;const s=$('#stage'); // a drag turns the model and never selects
s.addEventListener('pointerdown',e=>{if(e.target!==$('#cv'))return;fingers++;at=fingers===1&&!e.button?[e.clientX,e.clientY]:null});
s.addEventListener('pointermove',e=>{if(at&&Math.hypot(e.clientX-at[0],e.clientY-at[1])>6)at=null});
s.addEventListener('pointerup',e=>{fingers=0;if(at){at=null;clickAt(e.clientX,e.clientY)}});s.addEventListener('pointercancel',()=>{fingers=0;at=null})}
$('#ti').onclick=()=>X.sel?inspect():inspect(null);$('#chipx').onclick=()=>inspect();
addEventListener('keydown',e=>{if(e.key==='Escape'&&X.sel)inspect()});
function inspectPane(){
  const p=D.plots[id],m=X.m,u=unit(),f=floorOf(),raw=p.alts[alt].raw,dot=k=>`<i style="background:${hex(COL[k])}"></i>`,tr=(t,v)=>`<dt>${t}</dt><dd>${v}</dd>`,mut=t=>`<p class="mut">${t}</p>`,n=(t,c)=>`<p class="n${c?' '+c:''}">${t}</p>`,uses=o=>Object.keys(USE).filter(k=>o[k]>.5),as=' <em class="as">הנחה</em>';
  document.querySelectorAll('#tabs [role=tab]').forEach(b=>b.setAttribute('aria-selected',false));
  const path=`<div class="ih"><nav aria-label="מיקום בפירוט">${u?'<button class="link" data-q="all">כל הבניינים</button> / '+(f?`<button class="link" data-q="unit">${u.name}</button> / <b>${lvl(f.level)}</b>`:`<b>${u.name}</b>`):'<b>כל הבניינים</b>'}</nav><button class="go" data-q="x">סגירה</button></div>`;
  const total=(t,a)=>`<h3>${t}</h3><p class="tot">${m2(a)}</p>`,split=(o,b)=>'<dl class="us">'+uses(o).map(k=>tr(dot(k)+USE[k],m2(o[k]))).join('')+(b>.5?tr('מרפסות, בנוסף',m2(b)):'')+'</dl>';
  let h;
  if(f){
    const i=u.floors.indexOf(f),step=(j,t,q)=>`<button class="go" data-q="${q}"${u.floors[j]?'':' disabled'}>${t}</button>`;
    h=total(`${lvl(f.level)} ב${u.name}`,f.area)+`<div class="acts">${step(i+1,'קומה למעלה','up')}${step(i-1,'קומה למטה','down')}<button class="go" data-q="unit">כל הבניין</button></div>`+(f.over?n('הקומה מעל מספר הקומות המותר.','bad'):'')+'<div style="height:12px"></div>'+split(f.uses,f.balc)
      +(f.core?`<h3>חלוקת המגורים בקומה</h3><dl>${tr('לדירות',m2(f.core.homes))}${tr('גרעין ומסדרון'+as,f.core.fit?m2(f.core.core):'לא צויר, הבניין קטן מדי')}</dl>`+(f.core.same?mut(`לפי הקומה הטיפוסית (${lvl(m.typical)}), שצורתה זהה.`):''):mut('הגרעין לא חושב בקומה הזאת. הכלי מחשב אותו רק לקומת מגורים טיפוסית.'));
  }else if(u){
    const c=u.floors.find(q=>q.core&&!q.core.same),what=r=>uses(r.f.uses).map(k=>dot(k)+USE[k]+(uses(r.f.uses).length>1?' '+fmt(r.f.uses[k]):'')).join(' ');
    h=total(u.name,u.area)+split(u.uses,u.balc)+(u.over>.5?n(`${m2(u.over)} בקומות שמעל המותר (באדום).`,'bad'):'')
      +'<h3>קומות</h3>'+IN.rows(u).reverse().map(r=>`<div class="row"><button data-q="floor" data-l="${r.from}"><span>${r.n>1?`קומות ${r.from+1} עד ${r.to+1}`:lvl(r.from)}${r.f.over?' <em class="st bad">מעל המותר</em>':''}<small>${what(r)}</small></span><b>${m2(r.f.area)}${r.n>1?'<small>לכל קומה</small>':''}</b></button></div>`).join('')
      +mut((u.type==='tower'?'גודל קומת המגדל הוא הנחה של הכלי.':'עומק הבניין הוא הנחה של הכלי.')+(c&&c.core.fit?` גם הגרעין והמסדרון: כ־${m2(c.core.core)} ב${lvl(c.level)}, הקומה הטיפוסית.`:''));
  }else{
    const R0=Object.values(p.uses).reduce((x,y)=>x+y,0),ks=Object.keys(USE).filter(k=>m.uses[k]>.5||p.uses[k]),no=[];
    if(p.base)no.push(`מרתפים: ${m2(p.base.need)} לכל המגרש.`);if(raw.shared)no.push(`שטחים משותפים: לפחות ${m2(raw.shared)} לכל המגרש, לא מצוירים בנפרד.`);no.push('שטח עיקרי ושטח שירות: מחושבים יחד.');
    h=mut('לחיצה על בניין, במודל או ברשימה, מציגה את השטחים שלו. לחיצה נוספת על אותו בניין במודל בוחרת קומה.').replace('class="mut"','class="mut" style="margin-top:0"')
      +'<h3>בניינים</h3>'+m.units.map(q=>`<div class="row"><button data-q="open" data-u="${q.id}"><span>${q.name}<small>${uses(q.uses).map(k=>dot(k)+USE[k]).join(' ')}</small></span><b>${m2(q.area)}</b></button></div>`).join('')
      +`<h3>מה מצויר מול הזכויות</h3><table><tr><td></td><th>מצויר</th><th>זכויות</th></tr>${ks.map(k=>`<tr><td>${dot(k)}${USE[k]}</td><td>${fmt(m.uses[k]||0)}</td><td>${fmt(p.uses[k]||0)}</td></tr>`).join('')}<tr class="sum"><td>סך הכול, מ"ר</td><td>${fmt(m.area)}</td><td>${fmt(R0)}</td></tr>${raw.balc?`<tr><td>מרפסות, בנוסף</td><td>${fmt(m.balc)}</td><td>${fmt(raw.balc.need)}</td></tr>`:''}</table>`
      +mut('הקומה העליונה מצוירת חלקית לפי הצורך, כך שהשטח המצויר שווה לזכויות.')
      +(ks.length>1?mut('קומה עם כמה שימושים נספרת בדרך כלל לפי השימוש העיקרי בה, ולכן ייתכן הפרש קטן בין השימושים.'):'')
      +'<h3>לא מחולק לבניינים</h3><ul>'+no.map(t=>`<li>${t}</li>`).join('')+'</ul>';
  }
  $('#pane').innerHTML=path+h+mut('המספרים מעוגלים.');
}
function inspectDo(d){
  const u=unit(),f=floorOf(),i=f?u.floors.indexOf(f):-1,q=d.q;
  if(q==='x')inspect();else if(q==='all')inspect(null);else if(q==='open')inspect(+d.u);else if(q==='unit')inspect(u.id);else if(q==='floor')inspect(u.id,+d.l);
  else{const t=u.floors[i+(q==='up'?1:-1)];if(t)inspect(u.id,t.level);const b=$(`#pane [data-q="${q}"]`);if(b&&b.focus)b.focus()} // keep the keyboard on the same button
}
function setAlt(i,fromPick){alt=i;X.m=null;if(X.sel)X.sel={u:null,l:null};const p=D.plots[id];document.querySelectorAll('#alts button').forEach((b,j)=>b.setAttribute('aria-pressed',j===i));free(scene);scene=null;tags.forEach(l=>l.el.remove());tags=[];if(!p.alts[i]){pane();$('#ct').textContent='';$('#psvg').innerHTML='';$('#fkey').innerHTML='';$('#ftext').textContent='';$('#fcap').textContent='';return}X.m=IN.make(p.alts[i].raw);scene=build(p,p.alts[i],X.m);paint();tags=limits(p).map(l=>{const e=document.createElement('span');e.className='limit';e.textContent=l.v+" מ' מעל פני הים";e.style.background=hex(l.color);$('#stage').append(e);return{el:e,z:l.z}});pane();$('#ct').textContent='הדמיה: '+p.alts[i].t;$('#ov').title='להציג כאן את הבניינים מההדמיה: '+p.alts[i].t;annex();floorPlan();if(!fromPick)redraw()}
function pick(k,keep,key){
  id=k;if(!keep){Z.k=1;Z.x=Z.y=null}const p=D.plots[id]=calc(id);status(id,best(p));const n=p.alts.filter(a=>a.st!=='bad').length;$('#sel').value=id;drawMap();mapShow();
  $('#lead').textContent=`מגרש ${id}: `+(!p.alts.length?'אין חלופה אפשרית':n===p.alts.length?'הזכויות נכנסות בכל החלופות':n?`הזכויות נכנסות ב־${n} מתוך ${p.alts.length} חלופות`:'הזכויות לא נכנסות באף חלופה');
  $('#facts').textContent=`${p.lu} · ${fmt(p.area)} מ"ר · ${p.units?fmt(p.units)+' יח"ד · ':''}עד ${p.fl} קומות${typeof p.gl==='number'?` · קרקע בגובה כ־${p.gl} מ' מעל פני הים`:''}`;
  $('#key').innerHTML=Object.entries(p.uses).filter(u=>u[1]).map(u=>`<span><i style="background:${hex(COL[u[0]])}"></i>${USE[u[0]]}</span>`).join('')+'<span><i style="background:#d01c2b"></i>חריגה מהמותר</span><span><i style="background:#cfe2f4;border:1px solid #3f8fd6"></i>הנפח המותר</span>';
  $('#alts').innerHTML='';p.alts.forEach((a,i)=>{const b=document.createElement('button');b.innerHTML=`<canvas aria-hidden="true"></canvas><span>${a.t}<em class="st ${a.st}" style="font-style:normal">${ST[a.st]}</em></span>`;b.onclick=()=>setAlt(i);$('#alts').append(b)});
  $('#tm').hidden=!p.base;$('#tv').hidden=!limits(p).length;$('#tk').hidden=!(Engine.RULES.mamak&&p.units&&p.uses.res);$('#tk').textContent=`ממ"ק במקום ממ"ד (+${fmt(Engine.RULES.mamak*p.units)} מ"ר)`;$('#tk').setAttribute('aria-pressed',!!A.mamak);document.querySelectorAll('#mode button').forEach(b=>{if(b.dataset.m==='ax')b.hidden=!annexOf()});
  axPlot();
  if(typeof BINUI!=='undefined')BINUI.onPlot(id);badge();$('#tb').hidden=!p.alts.some(a=>a.raw.balconies);const j=key?p.alts.findIndex(a=>a.raw.key===key):-1,i=j<0?p.alts.findIndex(a=>a.st===best(p)):j;setAlt(Math.max(0,i),true);const c=cam.position.clone();look(false);thumbs(p);if(keep){cam.position.copy(c);cam.lookAt(tg);if(ctl)ctl.update()}if((want==='ax'&&!annexOf()?'none':want)===$('#view').dataset.m)zoomed();else mode(want);
}
try{R=new THREE.WebGLRenderer({canvas:$('#cv'),antialias:true,alpha:true,preserveDrawingBuffer:true});ctl=new THREE.OrbitControls(cam,$('#cv'));ctl.target=tg;ctl.enablePan=false;ctl.maxPolarAngle=Math.PI/2-.03;ctl.minDistance=40;ctl.maxDistance=1500;ctl.addEventListener('change',redraw)}catch(e){$('#nogl').hidden=false}
$('#tb').onclick=()=>{balc=!balc;$('#tb').setAttribute('aria-pressed',balc);floorPlan();redraw()};$('#tm').onclick=()=>{cellar=!cellar;$('#tm').setAttribute('aria-pressed',cellar);pane();redraw()};
$('#tv').onclick=()=>{showLim=!showLim;$('#tv').setAttribute('aria-pressed',showLim);redraw()};$('#tk').onclick=()=>{A.mamak=!A.mamak;again()};
$('#t3').onclick=()=>look(false);$('#tt').onclick=()=>look(true);addEventListener('resize',()=>{redraw();zoomed()});mode('none');pick(id);rest();
window.__app={AX,TP,axRead,axPick,tpPut,tpS,corners,sheet:()=>SHEET,X,inspect,clickAt,cam,ts:()=>TS,cl:()=>CL,U,takDo,by:v=>{by=v;drawMap()},M,drawMap,Z,A:()=>A,set:(n,v)=>{A[n]=v;again()},D,scene:()=>scene,mode,pick,setAlt,alt:()=>alt,id:()=>id,tab:t=>{tab=t;pane()}};
})();
