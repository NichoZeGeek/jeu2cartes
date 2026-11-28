/* Coquille de l'application : choix du mode, sièges (humain ou IA), local ou en ligne, salon, import/export des réglages */
const MODES=[['libre','Libre',1],['belote','Belote',1],['coinche','Belote coinchée',1],['president','Président',0],['poker','Poker Texas Hold’em',0],['bataille','Bataille',0],['crapette','Crapette (jeu libre préparé)',1]];
const LVN=['Débutant','Moyen','Bon','Fort','Expert'],RSK=['Très prudent','Prudent','Équilibré','Audacieux','Téméraire'];
const SEATSETS={solo:['human','ai','ai','ai'],trois:['human','human','human','ai'],quatre:['human','human','human','human'],duo:['human','ai','human','ai']};
let CFG={mode:'coinche',expert:false,where:'local',back:SKIN()==='toon'?TOON_BACK:0,custom:null,lb:LB.defaults(),
 bel:Object.assign({},BEL.DEF,{variant:'coinche',target:1000,dealPattern:[3,2,3]}),
 seats:[{name:'Moi',type:'human',skill:4,risk:3},{name:'Léa',type:'ai',skill:4,risk:3},{name:'Tom',type:'ai',skill:4,risk:3},{name:'Inès',type:'ai',skill:4,risk:3}]};
const APP={server:false,T:null,active:null,
 skin(s){setSkin(s);if(s==='toon'&&CFG.back<TOON_BACK&&!CFG.custom)CFG.back=TOON_BACK;if(s==='classic'&&CFG.back>=TOON_BACK&&!CFG.custom)CFG.back=0;setBack();adminR();BU.repaint();if(APP.active==='libre')LB.R()},
 onConfig(){const b=$('#salonbox');if(b)b.innerHTML=salonHTML();else if(APP.T&&APP.T.kind==='remote'&&APP.T.config()&&APP.T.config().admin)adminR()},
 leave(){if(APP.T)APP.T.stop();APP.T=null;APP.active=null;if(location.hash)history.replaceState(null,'',location.pathname);tab('A');adminR()}};
const setBack=()=>document.documentElement.style.setProperty('--back',CFG.custom?`url(${CFG.custom}) center/cover`:BACKS[CFG.back]);
const isBel=()=>CFG.mode==='belote'||CFG.mode==='coinche',isLib=()=>CFG.mode==='libre'||CFG.mode==='crapette';
const msel=()=>`<div class=f><span>Mode de jeu</span><select onchange="setMode(this.value)">${MODES.map(([k,l,ok])=>`<option value=${k} ${CFG.mode===k?'selected':''} ${ok?'':'disabled'}>${l}${ok?'':' (bientôt)'}</option>`).join('')}</select></div>`;
function setMode(m){CFG.mode=m;if(m==='belote')Object.assign(CFG.bel,{count:CFG.bel.count==='contract'?'auto':CFG.bel.count,variant:'classic',target:501,dealPattern:[3,2],coinche:false,annonces:false,ta:false});
 if(m==='coinche')Object.assign(CFG.bel,{variant:'coinche',target:1000,dealPattern:[3,2,3],coinche:true});
 if(m==='crapette')CFG.lb=JSON.parse(JSON.stringify(LB.presets.crapette));if(m==='libre'&&CFG.lb.setup==='crapette')CFG.lb=LB.defaults();adminR()}
function bo(k,v){CFG.bel[k]=v;adminR()}
function beloteAdmin(){const o=CFG.bel,cl=o.variant==='classic',e=CFG.expert,sel=(k,opts)=>`<select onchange="bo('${k}',this.value)">${opts.map(([v,l])=>`<option value="${v}" ${o[k]==v?'selected':''}>${l}</option>`).join('')}</select>`,chk=(k,l)=>`<label class=f><span>${l}</span><input type=checkbox ${o[k]?'checked':''} onchange="bo('${k}',this.checked)"></label>`;
 return`<div class=seg style="margin:8px 0"><button class="${!e?'on':''}" onclick="CFG.expert=false;adminR()">Nominal</button><button class="${e?'on':''}" onclick="CFG.expert=true;adminR()">Expert</button></div>
 <div class=f><span>Contrôle des règles</span>${sel('rules',[['enforce','Imposer'],['warn','Autorisé avec confirmation'],['free','Libre (aucun contrôle)']])}</div>
 <div class=f><span>Enchères</span>${sel('bids',[['app','Via l’application'],['oral','À l’oral (un joueur saisit le contrat)']])}</div><div class=f><span>Comptage des points</span>${sel('count',cl?[['auto','Automatique'],['manual','Automatique, corrigeable à la main']]:[['auto','Auto : plis, annonces, belote'],['contract','Contrat seul : le contrat est marqué'],['manual','Automatique, corrigeable à la main']])}</div>
 <div class=f><span>Score de la partie</span><input type=number step=${cl?50:100} value="${o.target}" onchange="bo('target',+this.value)"></div>
 ${chk('undo','Annulation du dernier coup autorisée')}
 ${cl?'':`${chk('annonces','Annonces (tierce, cinquante, cent, carré)')}${chk('ta','Tout atout / Sans atout')}`}
 ${e?`<div class=ex><p class=m>Paramètres experts</p>${cl?'':`${chk('coinche','Coinche autorisée')}<div class=f><span>Enchère minimale</span><input type=number step=10 value="${o.minBid}" onchange="bo('minBid',+this.value)"></div>`}
 <div class=f><span>Distribution</span><select onchange="bo('dealPattern',this.value.split('-').map(Number))">${BEL.PATS[o.variant].map(p=>`<option ${p.join()===o.dealPattern.join()?'selected':''}>${p.join('-')}</option>`).join('')}</select></div>
 ${chk('belote','Belote-rebelote (+20)')}${chk('dixDer','Dix de der (+10)')}${chk('shuffleBetween','Mélanger entre les manches')}</div>`:''}`}
function backsHTML(){return`<div class=f><span>Dos des cartes</span><div class=bk>${BACKS.map((b,i)=>`<button class="c back ${!CFG.custom&&CFG.back===i?'on':''}" style="background:${b}" onclick="CFG.back=${i};CFG.custom=null;setBack();adminR()"></button>`).join('')}${CFG.custom?`<button class="c back on" style="background:url(${CFG.custom}) center/cover" onclick="bkSheet()"></button>`:''}<label class=up>📷<br>Photo<input type=file accept="image/*" hidden onchange="bkOpen(this)"></label></div></div>`}
/* sièges : humain ou IA, niveau et prise de risque des IA */
function seatsHTML(){return`<h2>Joueurs</h2><div class=row>${[['solo','Moi + 3 IA'],['trois','3 humains + 1 IA'],['duo','2 humains + 2 IA'],['quatre','4 humains']].map(([k,l])=>`<button class=lb onclick="seatSet('${k}')">${l}</button>`).join('')}</div>
 ${CFG.seats.map((s,i)=>`<div class=zrow><div class=f style="border:0;padding:0"><span class=seatav>${avatar(i,s.type==='ai')}</span><input type=text value="${s.name.replace(/"/g,'&quot;')}" onchange="seatVal(${i},'name',this.value)" style="max-width:55%"><select onchange="seatVal(${i},'type',this.value)"><option value=human ${s.type==='human'?'selected':''}>Humain</option><option value=ai ${s.type==='ai'?'selected':''}>IA</option></select></div>
  ${s.type==='ai'?`<div class=g><div><label>Force</label><select onchange="seatVal(${i},'skill',+this.value)">${LVN.map((l,j)=>`<option value=${j+1} ${s.skill===j+1?'selected':''}>${l}</option>`).join('')}</select></div><div><label>Prise de risque</label><select onchange="seatVal(${i},'risk',+this.value)">${RSK.map((l,j)=>`<option value=${j+1} ${s.risk===j+1?'selected':''}>${l}</option>`).join('')}</select></div></div>`:''}</div>`).join('')}`}
function seatSet(k){CFG.seats.forEach((s,i)=>s.type=SEATSETS[k][i]);adminR()}
function seatVal(i,k,v){CFG.seats[i][k]=v;if(k==='type'||k==='name')adminR()}
const whereHTML=()=>`<h2>Où jouer</h2><div class=seg><button class="${CFG.where==='local'?'on':''}" onclick="CFG.where='local';adminR()">Cet appareil</button><button class="${CFG.where==='online'?'on':''}" ${APP.server?'':'disabled'} onclick="CFG.where='online';adminR()">En ligne (salon)</button></div><p class=m>${CFG.where==='local'?'Les joueurs humains se passent l’appareil.':'Chaque joueur reçoit un lien personnel et joue sur son téléphone.'}${APP.server?'':' Le mode en ligne demande le serveur : lancez « node server/index.js » (voir README) et ouvrez la page depuis son adresse.'}</p>`;
/* salon en ligne */
const link=i=>{const c=APP.T.config();return location.origin+location.pathname+'#s~'+c.code+'~'+(i<0?c.adminToken:c.seats[i].token)};
function salonHTML(){const T=APP.T;if(!T||T.kind!=='remote')return'';const c=T.config();if(!c)return'<p class=m>Connexion au salon…</p>';
 return`<h2>Salon ${c.code}</h2><p class=m>${c.status==='lobby'?'Envoyez à chaque joueur humain son lien personnel, puis démarrez la partie.':'Partie en cours.'}</p>${c.seats.map((s,i)=>`<div class=zrow><b>${s.name}</b> ${s.type==='ai'?'🤖 IA':s.joined?'✅ connecté':'⏳ pas encore connecté'}${s.type==='human'&&i!==c.adminSeat?`<div class=row><button class=lb onclick="APP.copy(${i})">Copier le lien</button><button class=lb onclick="APP.share(${i})">Partager</button></div>`:''}${i===c.adminSeat?'<span class=m> (vous)</span>':''}</div>`).join('')}
 ${c.status==='lobby'?'<button class=cta onclick="APP.startSalon()">Démarrer la partie</button>':'<button class="cta alt" onclick="APP.newSalon()">Nouvelle partie</button>'}<button class="cta alt" onclick="tab(\'P\')">Ouvrir ma table</button><button class="cta alt" onclick="APP.copyAdmin()">Copier mon lien d’administration</button><button class="cta alt" onclick="APP.leave()">Quitter le salon</button>`}
APP.copy=async i=>{const u=link(i);try{await navigator.clipboard.writeText(u);toast('Lien copié')}catch(e){sheet(`<h2 style="margin-top:0">Lien</h2><textarea class=js style="height:90px" readonly>${u}</textarea><button class=cta onclick="closeSh()">Fermer</button>`)}};
APP.copyAdmin=()=>APP.copy(-1);
APP.share=async i=>{const u=link(i),n=APP.T.config().seats[i].name;if(navigator.share){try{await navigator.share({title:'Cartes',text:n+', rejoins la partie :',url:u});return}catch(e){}}APP.copy(i)};
APP.startSalon=async()=>{const r=await APP.T.admin({op:'start'});if(r.err)toast(r.err);else tab('P')};
APP.newSalon=async()=>{const r=await APP.T.admin({op:'newGame'});if(r.err)toast(r.err);else tab('P')};
async function createSalon(opts){const r=await fetch('/api/v1/salons',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({game:'belote',opts,seats:CFG.seats,adminSeat:Math.max(0,CFG.seats.findIndex(s=>s.type==='human'))})}).then(r=>r.json()).catch(()=>null);
 if(!r||r.err)return toast((r&&r.err)||'Serveur injoignable');history.replaceState(null,'','#s~'+r.code+'~'+r.adminToken);joinRemote(r.code,r.adminToken,true)}
function joinRemote(code,token,stay){if(APP.T)APP.T.stop();const T=RemoteT(code,token);APP.T=T;APP.active='belote';BU.mount(T);T.start();adminR();if(stay)tab('A');else tab('P')}
function startLocal(opts){if(APP.T)APP.T.stop();const T=LocalT(opts,CFG.seats.map(s=>Object.assign({},s)));APP.T=T;APP.active='belote';BU.mount(T);T.start();tab('P')}
function newGame(){if(isLib()){APP.active='libre';LB.start(CFG.lb);return tab('P')}
 if(!CFG.seats.some(s=>s.type==='human')){toast('Il faut au moins un joueur humain.');return}
 const opts=Object.assign({},CFG.bel);if(CFG.where==='online')createSalon(opts);else startLocal(opts)}
function adminR(){const T=APP.T,remote=T&&T.kind==='remote';let h=`<h2 style="margin-top:4px">Nouvelle partie</h2>${skinHTML()}`;
 if(remote&&!(T.config()&&T.config().admin)){h+=`<p class=m>Vous êtes connecté au salon ${T.code}.</p><button class=cta onclick="tab('P')">Ouvrir ma table</button><button class="cta alt" onclick="APP.leave()">Quitter le salon</button>`;$('#admin').innerHTML=h;return}
 h+=msel();
 if(isLib())h+=LB.adminHTML();else if(isBel())h+=beloteAdmin()+backsHTML()+seatsHTML()+whereHTML();else h+='<p class=m>Ce mode arrive bientôt.</p>';
 if(isLib())h+=backsHTML();
 h+=ioHTML();if(isLib()||isBel())h+=`<button class=cta onclick="newGame()">${isBel()&&CFG.where==='online'?'Créer le salon':'Démarrer la partie'}</button>`;
 h+=`<div id=salonbox>${remote?salonHTML():''}</div>`;$('#admin').innerHTML=h}
function tab(t){const lib=APP.active==='libre';$('#admin').hidden=t!=='A';$('#player').hidden=t!=='P'||lib;$('#libre').hidden=t!=='P'||!lib;$('#tA').className=t==='A'?'on':'';$('#tP').className=t==='P'?'on':'';if(t==='P'&&!lib&&!APP.T)toast('Aucune partie en cours : démarrez-en une depuis l’admin.')}
function scClick(){APP.active==='libre'?LB.scoreSheet():BU.state()?BU.hist():toast('Pas de partie en cours')}
/* réglages en JSON plat : exporter, importer, partager */
const getSettings=()=>({format:'cartes-settings/2',mode:CFG.mode,settings:isLib()?CFG.lb:{options:CFG.bel,seats:CFG.seats}});
function applySettings(d){if(!d||d.format!=='cartes-settings/2')return'Format inconnu (attendu : cartes-settings/2).';if(!MODES.some(m=>m[0]===d.mode&&m[2]))return'Mode inconnu ou indisponible : '+d.mode;
 if(d.mode==='libre'||d.mode==='crapette'){const m=LB.valid(d.settings);if(m)return m;CFG.lb=d.settings}
 else{const o=d.settings&&d.settings.options,s=d.settings&&d.settings.seats;if(!o||!Array.isArray(s)||s.length!==4)return'Réglages de belote invalides.';CFG.bel=Object.assign({},BEL.DEF,o);CFG.seats=s.map(x=>({name:String(x.name||'Joueur').slice(0,14),type:x.type==='ai'?'ai':'human',skill:+x.skill||3,risk:+x.risk||3}))}
 CFG.mode=d.mode;return''}
function ioApply(t){let d;try{d=JSON.parse(t)}catch(x){return toast('JSON invalide : '+x.message)}const m=applySettings(d);if(m)return toast(m);closeSh();adminR();toast('Réglages importés')}
function ioFile(el){const f=el.files[0];if(!f)return;const r=new FileReader();r.onload=()=>ioApply(r.result);r.readAsText(f)}
function ioShow(){sheet(`<h2 style="margin-top:0">Réglages du jeu</h2><p class=m>Modifiez le JSON puis appliquez-le, ou copiez-le pour le partager.</p><textarea class=js id=jt spellcheck=false>${JSON.stringify(getSettings(),null,1).replace(/&/g,'&amp;').replace(/</g,'&lt;')}</textarea><div class=row><button class=cta onclick="ioApply($('#jt').value)">Appliquer</button><button class="cta alt" onclick="navigator.clipboard&&navigator.clipboard.writeText($('#jt').value).then(()=>toast('Copié'),()=>toast('Copie impossible'))">Copier</button></div>`)}
function ioExport(){const d=getSettings(),b=new Blob([JSON.stringify(d,null,1)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='cartes-'+d.mode+'.json';document.body.appendChild(a);a.click();a.remove();toast('Fichier généré. Si rien ne se télécharge, utilisez « Voir, copier, coller ».')}
const ioHTML=()=>`<h2>Réglages en fichier</h2><p class=m>Exportez les réglages de ce mode pour les partager, importez ceux d’un ami.</p><div class=row><button class=lb onclick="ioExport()">⬇ Exporter</button><button class=lb onclick="ioShow()">{ } Voir, copier, coller</button><label class=lb style="display:inline-block;cursor:pointer">⬆ Importer<input type=file accept=".json,application/json" hidden onchange="ioFile(this)"></label></div>`;
/* démarrage */
setBack();adminR();
if(/^https?:/.test(location.protocol)){fetch('/api/v1/health').then(r=>r.json()).then(j=>{if(j&&j.ok){APP.server=true;if(!APP.T)adminR()}}).catch(()=>{})}
if(/^#s~/.test(location.hash)){const[,code,token]=location.hash.slice(1).split('~');if(code&&token)joinRemote(code,token,false)}
