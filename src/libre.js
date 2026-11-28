/* Mode libre : bac à sable paramétrable (joueurs, jeux de cartes, zones par joueur et communes, tailles) */
const LB=(()=>{
const NM=['Moi','Léa','Tom','Inès','Max','Zoé','Paul','Eva'],R32=['7','8','9','10','J','Q','K','A'],R52=['2','3','4','5','6','7','8','9','10','J','Q','K','A'],SZ={xs:24,s:38,m:54,l:72};
const SIZES=[['xs','Très petite'],['s','Petite'],['m','Moyenne'],['l','Grande']],LAYS=[['stack','Pile (carte du dessus)'],['spread','Étalée'],['row','Ligne serrée'],['column','Colonne (cascade)']],VIS=[['all','Visible (selon la carte)'],['owner','Visible du propriétaire'],['none','Cachée']];
const PRESETS={
 libre:{label:'Libre standard',n:4,mix:true,setup:'',decks:[{kind:32,back:0}],zones:[
  {id:'hand',label:'Main',scope:'player',count:1,vis:'owner',size:'m',layout:'fan'},
  {id:'tricks',label:'Plis',scope:'player',count:1,vis:'none',size:'xs',layout:'stack'},
  {id:'table',label:'Table',scope:'shared',count:1,vis:'all',size:'s',layout:'spread'}]},
 crapette:{label:'Crapette à 2',n:2,mix:true,setup:'crapette',decks:[{kind:52,back:0},{kind:52,back:5}],zones:[
  {id:'crap',label:'Crapette',scope:'player',count:1,vis:'all',size:'m',layout:'stack'},
  {id:'talon',label:'Talon',scope:'player',count:1,vis:'none',size:'m',layout:'stack'},
  {id:'defs',label:'Défausse',scope:'player',count:1,vis:'all',size:'m',layout:'stack'},
  {id:'bases',label:'Base',scope:'shared',count:8,vis:'all',size:'s',layout:'stack'},
  {id:'chant',label:'Chantier',scope:'shared',count:8,vis:'all',size:'s',layout:'column'}]}};
const defaults=()=>JSON.parse(JSON.stringify(PRESETS.libre));
function valid(c){if(!c||typeof c!=='object')return'Réglages invalides.';if(!(c.n>=2&&c.n<=8))return'Nombre de joueurs : 2 à 8.';if(!Array.isArray(c.decks)||c.decks.length<1||c.decks.length>4)return'Il faut 1 à 4 jeux de cartes.';
 if(c.decks.some(d=>![32,52,54].includes(d.kind)))return'Jeu de cartes inconnu (32, 52 ou 54).';if(!Array.isArray(c.zones))return'Liste de zones manquante.';
 for(const z of c.zones){if(!z.id||!z.label)return'Une zone n’a pas de nom.';if(!['player','shared'].includes(z.scope))return'Portée de zone invalide : '+z.scope;if(!(z.count>=1&&z.count<=12))return'Nombre d’instances invalide pour '+z.label;if(!SZ[z.size])return'Taille invalide : '+z.size;if(!LAYS.some(l=>l[0]===z.layout))return'Disposition invalide : '+z.layout;if(!VIS.some(l=>l[0]===z.vis))return'Visibilité invalide : '+z.vis}return''}
/* ---------- état ---------- */
let G=null,S={rows:[],cols:[]};
const Q=s=>$('#lbapp').querySelector(s),sh=a=>{for(let i=a.length-1;i>0;i--){const j=RN(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const bk=d=>{const i=(G.c.decks[d]||{}).back||0;return i<0?(CFG.custom?`url(${CFG.custom}) center/cover`:BACKS[0]):BACKS[i]||BACKS[0]};
const cb=(c,x='')=>`<div class="c back ${x}" data-id="${c.id}" style="background:${bk(c.d)}"></div>`;
const cd=(c,z,v,x='')=>c.up||(z.def.vis==='owner'&&z.owner===v)?cardH(c,x):cb(c,x);
function mkDecks(decks){let id=0;return decks.map((d,di)=>{const L=[];SU.forEach(s=>(d.kind===32?R32:R52).forEach(r=>L.push({id:id++,r,s,up:false,d:di})));if(d.kind===54)for(let i=0;i<2;i++)L.push({id:id++,r:'★',s:'🃏',up:false,d:di});return L})}
function start(c){const n=c.n,decks=mkDecks(c.decks);G={c:JSON.parse(JSON.stringify(c)),n,names:NM.slice(0,n),zs:[],zm:{},dealer:0,view:'D',round:1,sel:new Set(),face:'up',busy:0,D:{face:'down',pack:1,dest:'',per:0},cut:16,cutter:n-1,shufT:'rf',src:0,cov:null,focus:'all',hist:[],mix:c.mix};
 const add=(def,i,owner,cards=[])=>{const z={key:`${def.id}:${i}:${owner}`,def,i,owner,cards};G.zs.push(z);G.zm[z.key]=z;return z};
 decks.forEach((cs,i)=>add({id:'st',label:'Paquet '+(decks.length>1?i+1:''),vis:'none',size:'m',layout:'stack',scope:'shared',count:decks.length,builtin:1},i,-1,cs));
 add({id:'dx',label:'Défausse',vis:'all',size:'m',layout:'stack',scope:'shared',count:1,builtin:1},0,-1);
 G.c.zones.forEach(d=>{for(let i=0;i<d.count;i++){if(d.scope==='player')for(let p=0;p<n;p++)add(d,i,p);else add(d,i,-1)}});
 const dd=destOpts();G.D.dest=dd.length?dd[0][0]:'';S.rows=[];S.cols=G.names;R()}
const hasHand=()=>G.c.zones.some(d=>d.id==='hand'),hz=p=>G.zm['hand:0:'+p],act=()=>G.view==='D'?G.dealer:G.view;
const find=id=>{for(const z of G.zs){const c=z.cards.find(x=>x.id===id);if(c)return c}},loc=id=>G.zs.find(z=>z.cards.some(c=>c.id===id));
function put(c,z,f){if(f==='up')c.up=true;else if(f==='down')c.up=false;z.cards.push(c)}
function mv(ids,key,f){const to=G.zm[key];ids.forEach(id=>{const o=loc(id);if(!o)return;const[c]=o.cards.splice(o.cards.findIndex(c=>c.id===id),1);put(c,to,f)})}
const snapS=l=>{G.hist.push({l,s:JSON.stringify(G.zs.map(z=>z.cards))});if(G.hist.length>40)G.hist.shift()};
function undo(){if(G.busy||!G.hist.length)return;const h=G.hist.pop(),a=JSON.parse(h.s);G.zs.forEach((z,i)=>z.cards=a[i]);G.sel.clear();R();toast('Annulé : '+h.l)}
const tgt=key=>{const z=G.zm[key];if(z&&z.def.id==='hand'&&z.owner===G.view&&Q('#lhnd'))return Q('#lhnd');return Q(`[data-k="${key}"]`)||(z&&z.owner>=0&&Q(`[data-p="${z.owner}"]`))||Q('#lbtbl')};
/* ---------- rendu ---------- */
function handHTML(cs,cw){if(!cs.length)return'<p class=m style="margin:auto">Main vide</p>';const W=Math.min(document.documentElement.clientWidth,520)-24,ml0=-cw*.45,fit=per=>per<=1||cw+(per-1)*(cw+ml0)<=W?ml0:(W-cw)/(per-1)-cw;
 let r=1;while(r<4&&Math.ceil(cs.length/r)>1&&fit(Math.ceil(cs.length/r))<20-cw)r++;const per=Math.ceil(cs.length/r),ml=Math.round(fit(per)),rows=[];for(let i=0;i<cs.length;i+=per)rows.push(cs.slice(i,i+per));
 return rows.map(row=>`<div class=hrow>${row.map((c,i)=>`<span onclick="LB.tg(${c.id})">${cardH(c,G.sel.has(c.id)?'sel':'','--cw:'+cw+'px;margin-left:'+(i?ml:0)+'px')}</span>`).join('')}</div>`).join('')}
function zbox(z,v,mult=1){const d=z.def,cw=Math.round(SZ[d.size]*mult),cs=z.cards,lab=d.label+(d.count>1&&!d.builtin?' '+(z.i+1):''),top=cs[cs.length-1],sc=c=>G.sel.has(c.id)?'sel':'';
 const inner=d.layout==='stack'?(top?`<span onclick="event.stopPropagation();LB.tg(${top.id})">${cd(top,z,v,sc(top))}</span>`:'<div class=ph0></div>'):cs.map(c=>`<span onclick="event.stopPropagation();LB.tg(${c.id})">${cd(c,z,v,sc(c))}</span>`).join('');
 const btn=`<button onclick="event.stopPropagation();LB.flipZ('${z.key}')" title="Retourner">🔄</button>${z.owner===v&&d.vis!=='all'?`<button onclick="event.stopPropagation();LB.peek('${z.key}')" title="Voir">🔍</button>`:''}`;
 return`<div class="zn lay-${d.layout}" data-k="${z.key}" style="--cw:${cw}px" onclick="LB.zone('${z.key}')"><b>${lab} <small>${cs.length}</small></b><div class=zbt>${btn}</div><div class=zb>${inner}</div></div>`}
function R(){const g=G,n=g.n,v=g.view==='D'?-1:g.view,me=v<0?g.dealer:v,hasH=hasHand(),st=($('#lbtbl')||{}).scrollTop||0,mC=g.focus==='board'?1.5:1,mM=g.focus==='mine'?1.4:1;
 const owners=v<0?[...Array(n).keys()]:[...Array(n-1).keys()].map(i=>(v+1+i)%n),zOf=p=>g.zs.filter(z=>z.owner===p&&z.def.id!=='hand'),ex=p=>hasH?hz(p).cards.filter(c=>c.up):[];
 $('#ttl').textContent='Jeu libre, manche '+g.round;$('#sc').textContent='Scores';$('#ct').hidden=true;
 const fs=`<div class="seg lseg">${[['all','Tout'],['board','Table'],['mine','Mes cartes']].map(([k,l])=>`<button class="${g.focus===k?'on':''}" onclick="LB.setF('${k}')">${l}</button>`).join('')}</div>`;
 $('#lbapp').innerHTML=`<div class=lbm><div class=lvt>${['D',...g.names.map((_,i)=>i)].map(k=>`<button class="${g.view===k?'on':''}" onclick='LB.view(${JSON.stringify(k)})'>${k==='D'?'🂠 Donneur':g.names[k]}</button>`).join('')}<button onclick="LB.menu()">⋯</button></div>${fs}
 <div class=twrap><div id=lstage></div><div class=tbl id=lbtbl>
 <div class=strip>${owners.map(p=>`<div class=pa data-p="${p}"><div class=pn onclick="LB.player(${p})">${SKIN()==='toon'?avatar(p,false):''}<b>${g.names[p]}</b>${g.dealer===p?'<span class=dl>donneur</span>':''}${hasH?`<small>main ${hz(p).cards.length}</small>`:''}</div><div class=pz>${zOf(p).map(z=>zbox(z,v)).join('')}${ex(p).length?`<div class=zn style="--cw:24px"><b>Visibles</b><div class=zb>${ex(p).map(c=>`<span>${cardH(c,'')}</span>`).join('')}</div></div>`:''}</div></div>`).join('')}</div>
 <div class=ctr><div class=piles>${g.zs.filter(z=>z.def.builtin&&(v<0||z.def.id!=='st'||z.cards.length)).map(z=>zbox(z,v,mC)).join('')}</div><div class=zs>${g.zs.filter(z=>z.owner<0&&!z.def.builtin).map(z=>zbox(z,v,mC)).join('')}</div></div>
 ${v>=0?`<div class=pz>${zOf(v).map(z=>zbox(z,v,mM)).join('')}</div>`:''}</div></div>
 <div id=lpanel>${v<0?dpanel():bar(g.names[(v+1)%n])}</div>${v>=0&&hasH?`<div class=hd id=lhnd>${handHTML(hz(v).cards,g.focus==='mine'?66:54)}</div>`:''}</div>
 ${g.cov!=null?`<div id=cover><h2>Passez l’appareil à ${g.names[g.cov]}</h2><button class=cta onclick="LB.go()">Je suis ${g.names[g.cov]}</button><button class="cta alt" style="color:#f6f0e1" onclick="LB.nogo()">Annuler</button></div>`:''}`;
 const t=$('#lbtbl');if(t)t.scrollTop=st}
const bar=nx=>`<div class=bar><button class=d onclick="LB.face()">Jouer : ${G.face==='up'?'↑ visible':'↓ cachée'}</button>${G.sel.size?`<button onclick="LB.flip()">🔄 Retourner</button><button onclick="LB.clr()">✕ ${G.sel.size}</button>`:''}${hasHand()?'<button onclick="LB.sort()">⇅ Tri</button>':''}<button onclick="LB.undo()" ${G.hist.length&&!G.busy?'':'disabled'}>↶ Annuler</button><button onclick="LB.view((${G.view}+1)%${G.n})">→ ${nx}</button></div><p class=m style="color:#a9c4b2;padding:2px">${G.sel.size?'Touchez une zone ou un joueur pour y déposer la sélection.':'Touchez des cartes pour les sélectionner.'}</p>`;
function destOpts(){const o=[];if(hasHand())o.push(['h','Mains']);G.c.zones.forEach(d=>{if(d.id==='hand')return;if(d.scope==='player')o.push(['pd:'+d.id,d.label+' (chacun)']);else for(let i=0;i<d.count;i++)o.push(['k:'+d.id+':'+i+':-1',d.label+(d.count>1?' '+(i+1):'')])});return o}
function dpanel(){const g=G,D=g.D,ch=(on,js,l)=>`<button class="chip ${on?'on':''}" onclick="${js}">${l}</button>`,src=g.zm[`st:${g.src}:-1`],L=src.cards.length,multi=g.c.decks.length>1;
 return`<div class=row>${g.sel.size?`<button class="chip on" onclick="LB.flip()">🔄 Retourner (${g.sel.size})</button><button class=chip onclick="LB.clr()">✕</button>`:''}<button class=chip onclick="LB.undo()" ${g.hist.length&&!g.busy?'':'disabled'}>↶ Annuler : ${g.hist.length?g.hist[g.hist.length-1].l:'rien'}</button>${g.c.setup?`<button class="chip on" onclick="LB.setup()" ${g.busy?'disabled':''}>⚙ ${SETUPS[g.c.setup].label}</button>`:''}</div>
 ${multi?`<div class=row><label>Paquet</label>${g.c.decks.map((_,i)=>ch(g.src===i,`LB.set('src',${i})`,'Jeu '+(i+1))).join('')}</div>`:''}
 <div class=row><label>Mélanger</label>${ch(g.shufT==='ov',"LB.set('shufT','ov')",'Française')}${ch(g.shufT==='rf',"LB.set('shufT','rf')",'Américaine')}<button class=chip onclick="LB.shuf()" ${g.busy?'disabled':''}>🔀 Go</button></div>
 <div class=row><label>Couper</label><select onchange="LB.set('cutter',+this.value,1)" style="max-width:90px">${g.names.map((x,i)=>`<option value=${i} ${g.cutter===i?'selected':''}>${x}</option>`).join('')}</select><input type=range min=1 max=${Math.max(2,L-1)} value=${Math.min(g.cut,Math.max(1,L-1))} oninput="LB.cutv(this)" style="flex:1"><span style="min-width:22px;font-size:13px">${g.cut}</span><button class=chip onclick="LB.cutGo()" ${g.busy?'disabled':''}>✂ Go</button></div>
 <div class=row><label>Face</label>${ch(D.face==='down',"LB.setD('face','down')",'↓ Cachée')}${ch(D.face==='up',"LB.setD('face','up')",'↑ Visible')}</div>
 <div class=row><label>Cartes d’affilée</label>${[1,2,3].map(k=>ch(D.pack===k,`LB.setD('pack',${k})`,k)).join('')}<span style="font-size:12px;color:#a9c4b2;flex:1;min-width:130px">à chaque joueur avant de passer au suivant</span></div>
 <div class=row><label>Vers</label><select onchange="LB.setD('dest',this.value)" style="max-width:190px">${destOpts().map(([k,l])=>`<option value="${k}" ${D.dest===k?'selected':''}>${l}</option>`).join('')}</select></div>
 <div class=row><label>Total par joueur</label><div class=stp><button class=lb onclick="LB.per(-1)">−</button><b>${D.per||'tout'}</b><button class=lb onclick="LB.per(1)">+</button></div><button class="chip on" onclick="LB.deal()" ${g.busy?'disabled':''}>🂠 Distribuer</button></div>
 <p class=m style="color:#a9c4b2">Donne ${D.pack} carte${D.pack>1?'s':''} d’affilée, ${D.per?D.per+' par joueur':'tout le paquet'}, face ${D.face==='up'?'visible':'cachée'}. Ou touchez un joueur ou une zone pour lui donner ${D.pack} carte${D.pack>1?'s':''} d’un coup.</p>`}
/* ---------- interactions ---------- */
const view=v=>{if(v===G.view||G.busy)return;G.sel.clear();if(v==='D'){G.view='D';return R()}G.cov=v;R()};
const tg=id=>{G.sel.has(id)?G.sel.delete(id):G.sel.add(id);R()};
function sort(){const p=G.view;if(p==='D'||!hasHand())return;snapS('tri de la main');const o=['♠','♥','♣','♦'],ranks=a=>(a.s==='🃏'?99:R52.indexOf(a.r));hz(p).cards.sort((a,b)=>o.indexOf(a.s)-o.indexOf(b.s)||ranks(b)-ranks(a));R()}
function zone(key){if(G.sel.size)drop(key,true);else if(G.view==='D')pack(key)}
function player(p){if(G.sel.size)return drop(tgtOf(p),false);if(G.view==='D')return pack(tgtOf(p));const z=G.zs.filter(z=>z.owner===p),e=z.flatMap(x=>x.def.vis==='all'||x.def.id==='hand'?x.cards.filter(c=>c.up||x.def.vis==='all'):[]);
 sheet(`<h2 style="margin-top:0">${G.names[p]}</h2><p class=m>${z.map(x=>x.def.label+' '+x.cards.length).join(' · ')}</p><div class=zb style="gap:4px;--cw:38px">${e.map(c=>`<span>${cd(c,G.zm[loc(c.id).key],-1,'')}</span>`).join('')||'<p class=m>Rien de visible</p>'}</div><button class=cta onclick="closeSh()">Fermer</button>`)}
const tgtOf=p=>{const d=G.D.dest;if(d==='h'||!d||d[0]==='k')return hasHand()?'hand:0:'+p:G.zs.find(z=>z.owner===p).key;if(d.startsWith('pd:'))return d.slice(3)+':0:'+p;return 'hand:0:'+p};
function peek(key){const z=G.zm[key];sheet(`<h2 style="margin-top:0">${z.def.label} (${z.cards.length})</h2><div class=zb style="gap:4px;--cw:38px">${z.cards.map(c=>cardH(c,'')).join('')||'<p class=m>Vide</p>'}</div><button class=cta onclick="closeSh()">Fermer</button>`)}
function flip(){snapS('cartes retournées');[...G.sel].forEach(id=>{const c=find(id);c.up=!c.up});G.sel.clear();R()}
function flipZ(key){const z=G.zm[key],s=z.cards.filter(c=>G.sel.has(c.id)),Lc=s.length?s:z.cards;if(!Lc.length)return;snapS('cartes retournées');Lc.forEach(c=>c.up=!c.up);G.sel.clear();R()}
async function drop(key,useFace){if(!G.sel.size||G.busy)return;const ids=[...G.sel],z=G.zm[key],f=z.def.id==='hand'?'keep':useFace?G.face:'down';snapS('cartes déplacées');G.sel.clear();G.busy=1;await mvA(ids,key,f);G.busy=0}
async function mvA(ids,key,f){const t=tgt(key),fl=ids.slice(0,8).map(id=>{const e=Q(`[data-id="${id}"]`),c=find(id),from=e?ctr(e):ctr(Q(`[data-k="st:${G.src}:-1"]`)||Q('#lbtbl'));if(e)e.style.opacity=0;return fly(from,ctr(t),c.up||true?cardH(c,''):'',RN(20)-10,e?e.getBoundingClientRect().width:38,36)});await Promise.all(fl);mv(ids,key,f);snap();R()}
async function shuf(){const s=G.zm[`st:${G.src}:-1`];if(G.busy||s.cards.length<2)return;snapS('mélange');G.busy=1;const t=G.shufT;stOpen(t==='rf'?'Mélange américain (faro)':'Mélange à la française','#lstage');await sleep(500);if(t==='rf'){await faro();await faro()}else{await overhand();await overhand()}
 sh(s.cards);$('#lstage').classList.remove('on');G.busy=0;snap();toast('Paquet mélangé');R()}
async function cutGo(){const s=G.zm[`st:${G.src}:-1`],L=s.cards.length;if(G.busy||L<2)return;snapS('coupe');G.busy=1;const k=Math.min(G.cut,L-1);stOpen(G.names[G.cutter]+' coupe après '+k+' cartes','#lstage');await sleep(500);await cutAnim(Math.round(k/L*32));
 s.cards=[...s.cards.slice(L-k),...s.cards.slice(0,L-k)];$('#lstage').classList.remove('on');G.busy=0;snap();toast('Coupé après '+k+' cartes');R()}
function one(key,f){const s=G.zm[`st:${G.src}:-1`],c=s.cards.pop();if(!c)return;fly(ctr(Q(`[data-k="st:${G.src}:-1"]`)||Q('#lbtbl')),ctr(tgt(key)),f==='up'?cardH(c):cb(c),RN(40)-20,38,38).then(()=>{put(c,G.zm[key],f);snap();R()})}
const dkey=(p)=>{const d=G.D.dest;if(d==='h')return'hand:0:'+p;if(d.startsWith('pd:'))return d.slice(3)+':0:'+p;return d.slice(2)};
async function deal(){const s=G.zm[`st:${G.src}:-1`];if(G.busy||!s.cards.length||!G.D.dest)return;snapS('distribution');G.busy=1;const n=G.n,D=G.D,got=Array(n).fill(0);
 while(s.cards.length){let any=0;for(let j=1;j<=n;j++){const p=(G.dealer+j)%n;for(let q=0;q<D.pack&&s.cards.length&&(!D.per||got[p]<D.per);q++){got[p]++;any=1;one(dkey(p),D.face);await sleep(70)}}if(!any)break}
 await sleep(450);G.busy=0;R()}
async function pack(key){const s=G.zm[`st:${G.src}:-1`];if(G.busy||!s.cards.length)return;snapS('cartes distribuées');G.busy=1;for(let q=0;q<G.D.pack&&s.cards.length;q++){one(key,G.D.face);await sleep(130)}await sleep(400);G.busy=0;R()}
/* mises en place prêtes (le seul code propre à un jeu : une fonction par préréglage) */
const SETUPS={crapette:{label:'Mise en place de la crapette',run(){const g=G;g.c.decks.forEach((d,p)=>{if(p>=g.n)return;const st=g.zm[`st:${p}:-1`],take=(k,f)=>{const out=[];for(let i=0;i<k&&st.cards.length;i++){const c=st.cards.pop();c.up=f;out.push(c)}return out};sh(st.cards);
  g.zm[`crap:0:${p}`].cards.push(...take(13,true));for(let i=0;i<4;i++)g.zm[`chant:${p*4+i}:-1`].cards.push(...take(1,true));g.zm[`talon:0:${p}`].cards.push(...take(st.cards.length,false))});toast('Crapette installée : 13 en crapette, 4 chantiers chacun, le reste au talon')}}};
function setup(){if(G.busy)return;snapS('mise en place');SETUPS[G.c.setup].run();R()}
/* ---------- scores et manches ---------- */
function scSet(i,j,v){S.rows[i][j]=+v||0;scoreSheet()}
function scoreSheet(){if(!G)return toast('Aucune partie libre en cours');sheet(`<h2 style="margin-top:0">Scores</h2><div style="overflow-x:auto"><table><tr><th></th>${S.cols.map(c=>`<th>${c}</th>`).join('')}</tr>${S.rows.map((r,i)=>`<tr><td>${i+1}</td>${r.map((v,j)=>`<td><input type=number inputmode=numeric value="${v}" onchange="LB.scSet(${i},${j},this.value)" style="width:62px"></td>`).join('')}</tr>`).join('')}<tr><td><b>Σ</b></td>${S.cols.map((_,j)=>`<td><b>${S.rows.reduce((a,r)=>a+(+r[j]||0),0)}</b></td>`).join('')}</tr></table></div><button class=cta onclick="LB.addRow()">+ Ligne</button><button class="cta alt" onclick="closeSh()">Fermer</button>`)}
function endR(){sheet(`<h2 style="margin-top:0">Fin de manche ${G.round}</h2><button class=cta onclick="LB.scoreSheet()">🧮 Compter et scores</button><div class=f><span>Prochain donneur</span><select id=lnd>${G.names.map((x,i)=>`<option value=${i} ${i===(G.dealer+1)%G.n?'selected':''}>${x}</option>`).join('')}</select></div><label class=f><span>Mélanger ensuite</span><input id=lmx type=checkbox ${G.mix?'checked':''}></label><button class=cta onclick="LB.next()">Tout ramasser, manche suivante</button>`)}
function next(){const nd=+$('#lnd').value;G.mix=$('#lmx').checked;const all=G.zs.filter(z=>!(z.def.id==='st')).flatMap(z=>z.cards.splice(0));all.forEach(c=>{c.up=false});all.forEach(c=>G.zm[`st:${c.d}:-1`].cards.push(c));
 if(G.mix)G.zs.filter(z=>z.def.id==='st').forEach(z=>sh(z.cards));G.dealer=nd;G.cutter=(nd+G.n-1)%G.n;G.round++;G.view='D';G.hist=[];G.sel.clear();closeSh();R();toast(G.names[nd]+' donne'+(G.mix?'':' (sans mélanger)'))}
const menu=()=>sheet(`<h2 style="margin-top:0">Menu</h2><button class=cta onclick="LB.scoreSheet()">🧮 Scores</button><button class="cta alt" onclick="LB.endR()">Fin de manche</button><button class="cta alt" onclick="closeSh();tab('A')">Retour à l’admin</button>`);
/* ---------- réglages (admin) ---------- */
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),uid=()=>'z'+(Date.now()%1e6);
const adm={preset(k){if(k)CFG.lb=JSON.parse(JSON.stringify(PRESETS[k]));adminR()},n(d){CFG.lb.n=clamp(CFG.lb.n+d,2,8);adminR()},mix(v){CFG.lb.mix=v},
 deck(i,k,v){CFG.lb.decks[i][k]=v;adminR()},deckAdd(){const d=CFG.lb.decks;if(d.length<4)d.push({kind:52,back:Math.min(d.length,BACKS.length-1)});adminR()},deckDel(i){if(CFG.lb.decks.length>1)CFG.lb.decks.splice(i,1);adminR()},
 hand(on){const z=CFG.lb.zones,i=z.findIndex(d=>d.id==='hand');if(on&&i<0)z.unshift({id:'hand',label:'Main',scope:'player',count:1,vis:'owner',size:'m',layout:'fan'});if(!on&&i>=0)z.splice(i,1);adminR()},
 z(i,k,v){CFG.lb.zones[i][k]=k==='count'?clamp(+v||1,1,12):v;adminR()},zAdd(){CFG.lb.zones.push({id:uid(),label:'Zone',scope:'shared',count:1,vis:'all',size:'s',layout:'spread'});adminR()},zDel(i){CFG.lb.zones.splice(i,1);adminR()}};
function adminHTML(){const c=CFG.lb,sel=(opts,cur,js)=>`<select onchange="${js}">${opts.map(([k,l])=>`<option value="${k}" ${cur==k?'selected':''}>${l}</option>`).join('')}</select>`,hasH=c.zones.some(d=>d.id==='hand');
 return`<p class=m>Aucune règle : les joueurs se passent l’appareil. Le donneur mélange, coupe et distribue comme il veut. Les zones se règlent ci-dessous.</p>
 <div class=f><span>Préréglage</span><select onchange="LB.adm.preset(this.value)"><option value="">Choisir…</option>${Object.entries(PRESETS).map(([k,p])=>`<option value="${k}">${p.label}</option>`).join('')}</select></div>
 <div class=f><span>Joueurs</span><div class=stp><button class=lb onclick="LB.adm.n(-1)">−</button><b>${c.n}</b><button class=lb onclick="LB.adm.n(1)">+</button></div></div>
 <label class=f><span>Mélanger entre les manches</span><input type=checkbox ${c.mix?'checked':''} onchange="LB.adm.mix(this.checked)"></label>
 <h2>Jeux de cartes</h2>${c.decks.map((d,i)=>`<div class=zrow><div class=f style="border:0;padding:0"><b>Jeu ${i+1}</b>${c.decks.length>1?`<button class=lb onclick="LB.adm.deckDel(${i})">Supprimer</button>`:''}</div><div class=g><div><label>Composition</label>${sel([[32,'32 cartes'],[52,'52 cartes'],[54,'54 cartes (2 jokers)']],d.kind,`LB.adm.deck(${i},'kind',+this.value)`)}</div><div><label>Dos des cartes</label><div class=bk>${BACKS.map((b,j)=>`<button class="c back ${d.back===j?'on':''}" style="background:${b}" onclick="LB.adm.deck(${i},'back',${j})"></button>`).join('')}</div></div></div></div>`).join('')}
 ${c.decks.length<4?'<button class=lb onclick="LB.adm.deckAdd()">+ Ajouter un jeu de cartes</button>':''}
 <h2>Zones</h2><label class=f><span>Une main privée par joueur</span><input type=checkbox ${hasH?'checked':''} onchange="LB.adm.hand(this.checked)"></label>
 ${c.zones.map((d,i)=>d.id==='hand'?'':`<div class=zrow><div class=f style="border:0;padding:0"><input type=text value="${d.label.replace(/"/g,'&quot;')}" onchange="LB.adm.z(${i},'label',this.value)" style="max-width:60%"><button class=lb onclick="LB.adm.zDel(${i})">Supprimer</button></div>
  <div class=g><div><label>Appartient à</label>${sel([['player','Chaque joueur'],['shared','Tous (centre)']],d.scope,`LB.adm.z(${i},'scope',this.value)`)}</div><div><label>Nombre de zones</label><div class=stp><button class=lb onclick="LB.adm.z(${i},'count',${d.count-1})">−</button><b>${d.count}</b><button class=lb onclick="LB.adm.z(${i},'count',${d.count+1})">+</button></div></div>
  <div><label>Taille des cartes</label>${sel(SIZES,d.size,`LB.adm.z(${i},'size',this.value)`)}</div><div><label>Disposition</label>${sel(LAYS,d.layout,`LB.adm.z(${i},'layout',this.value)`)}</div><div style="grid-column:1/3"><label>Visibilité</label>${sel(VIS,d.vis,`LB.adm.z(${i},'vis',this.value)`)}</div></div></div>`).join('')}
 <button class=lb onclick="LB.adm.zAdd()">+ Ajouter une zone</button>`}
return{start,R,valid,defaults,adminHTML,adm,presets:PRESETS,view,tg,sort,zone,player,peek,flip,flipZ,shuf,cutGo,deal,setup,scSet,scoreSheet,endR,next,menu,undo,
 clr(){G.sel.clear();R()},face(){G.face=G.face==='up'?'down':'up';R()},set(k,v,q){G[k]=v;if(k==='src'){G.cut=Math.min(G.cut,Math.max(1,G.zm[`st:${v}:-1`].cards.length-1))}if(!q)R()},setD(k,v){G.D[k]=v;R()},per(d){G.D.per=Math.max(0,G.D.per+d);R()},cutv(el){G.cut=+el.value;el.nextElementSibling.textContent=G.cut},
 setF(k){G.focus=k;R()},go(){G.view=G.cov;G.cov=null;R()},nogo(){G.cov=null;R()},addRow(){S.rows.push(S.cols.map(()=>0));scoreSheet()}}})();
