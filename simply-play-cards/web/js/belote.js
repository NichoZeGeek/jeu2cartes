/* Règles de la belote et de la belote coinchée : fonctions pures sur un état JSON. Aucune dépendance.
   Repris de l'héritage jeu2cartes (regles/belote.js). Ajouts Simply Play Cards : surcoinche (×4), comptage « contrat seul » par défaut,
   export de why() (explication d'un coup interdit), surcoinched dans l'historique et la vue. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.BEL=factory()})(typeof self!=='undefined'?self:this,function(){
'use strict';
const SUITS=['S','H','D','C'],RANKS=['7','8','9','10','J','Q','K','A'],SYM={S:'♠',H:'♥',D:'♦',C:'♣'};
const PLAIN=[0,1,2,6,3,4,5,7],TRUMPS=[0,1,6,4,7,2,3,5],PP=[0,0,0,10,2,3,4,11],TPT=[0,0,14,10,20,3,4,11],SAP=[0,0,0,10,2,3,4,19],TAP=[0,0,9,5,13,2,3,6];
const suitOf=c=>SUITS[c>>3],ri=c=>c&7,team=p=>p&1,nx=p=>(p+1)&3,pv=p=>(p+3)&3,isS=t=>t==='S'||t==='H'||t==='D'||t==='C',RN=n=>Math.random()*n|0;
const DEF={bids:'app',variant:'coinche',target:1000,rules:'warn',count:'contract',annonces:false,ta:false,coinche:true,surcoinche:true,minBid:80,belote:true,dixDer:true,shuffleBetween:false,dealPattern:[3,2,3],undo:true};
const PATS={coinche:[[3,2,3],[3,3,2],[2,3,3]],classic:[[3,2],[2,3]]};
/* ----- valeurs des cartes ----- */
const strength=(c,t,led)=>{const s=suitOf(c),r=ri(c);if(t==='TA')return s===led?TRUMPS[r]:-1;if(t==='SA')return s===led?PLAIN[r]:-1;return s===t?100+TRUMPS[r]:s===led?PLAIN[r]:-1};
const order=(c,t)=>t==='TA'?TRUMPS[ri(c)]:t==='SA'?PLAIN[ri(c)]:suitOf(c)===t?100+TRUMPS[ri(c)]:PLAIN[ri(c)];
const points=(c,t)=>{const r=ri(c);return t==='SA'?SAP[r]:t==='TA'?TAP[r]:suitOf(c)===t?TPT[r]:PP[r]};
function winner(tb,t){let b=null,k=-9;const led=suitOf(tb[0].c);for(const x of tb){const v=strength(x.c,t,led);if(v>k){k=v;b=x}}return b}
function legalPlays(st,p){const h=st.hands[p],tb=st.table,t=st.trump;if(!tb.length)return h.slice();const led=suitOf(tb[0].c),same=h.filter(c=>suitOf(c)===led);
 if(t==='SA')return same.length?same:h.slice();
 if(t==='TA'){if(!same.length)return h.slice();let m=-1;for(const x of tb)if(suitOf(x.c)===led)m=Math.max(m,TRUMPS[ri(x.c)]);const u=same.filter(c=>TRUMPS[ri(c)]>m);return u.length?u:same}
 let m=-1;for(const x of tb)if(suitOf(x.c)===t)m=Math.max(m,TRUMPS[ri(x.c)]);const up=cs=>{const u=cs.filter(c=>TRUMPS[ri(c)]>m);return u.length?u:cs};
 if(same.length)return led===t?up(same):same;
 if(team(winner(tb,t).p)===team(p))return h.slice();const tr=h.filter(c=>suitOf(c)===t);return tr.length?up(tr):h.slice()}
function why(st,p,c){const h=st.hands[p],tb=st.table,t=st.trump,led=suitOf(tb[0].c),sl=SYM[led];
 if(h.some(x=>suitOf(x)===led))return suitOf(c)!==led?`Vous avez du ${sl} : vous devez fournir à ${sl}.`:(t==='TA'||led!==t?'Vous devez monter dans la couleur demandée si vous le pouvez.':`Vous devez monter à l’atout (${SYM[t]}) si vous le pouvez.`);
 return suitOf(c)!==t&&h.some(x=>suitOf(x)===t)?`Vous n’avez pas de ${sl} et votre partenaire n’est pas maître : vous devez couper à l’atout (${SYM[t]}).`:`Vous devez surcouper à l’atout (${SYM[t]}) si vous le pouvez.`}
/* ----- annonces ----- */
function combos(h){const out=[];for(let s=0;s<4;s++){const rs=h.filter(c=>c>>3===s).map(ri).sort((a,b)=>a-b);let i=0;while(i<rs.length){let j=i;while(j+1<rs.length&&rs[j+1]===rs[j]+1)j++;const n=j-i+1;if(n>=3){const k=Math.min(n,5);out.push({id:`run:${SUITS[s]}:${rs[i]}`,label:['Tierce','Cinquante','Cent'][k-3]+' '+SYM[SUITS[s]],pts:[20,50,100][k-3]})}i=j+1}}
 for(const [r,pt,nm] of [[4,200,'valets'],[2,150,'9'],[7,100,'as'],[6,100,'rois'],[5,100,'dames'],[3,100,'10']])if([0,1,2,3].every(s=>h.includes(s*8+r)))out.push({id:'quad:'+r,label:'Carré de '+nm,pts:pt});return out}
function annTeam(st){const sm=[0,0],mx=[0,0];for(let p=0;p<4;p++)for(const x of st.dec[p]){sm[team(p)]+=x.pts;mx[team(p)]=Math.max(mx[team(p)],x.pts)}return mx[0]>mx[1]?[sm[0],0]:mx[1]>mx[0]?[0,sm[1]]:[0,0]}
/* ----- cycle d'une manche ----- */
function ev(st,t,d){if(!st.events)return;st.seq++;st.events.push(Object.assign({n:st.seq,t},d));if(st.events.length>60)st.events.shift()}
function create(o){const opts=Object.assign({},DEF,o||{});if(opts.variant==='classic'){opts.coinche=false;opts.annonces=false;opts.ta=false;if(!o||!o.dealPattern)opts.dealPattern=[3,2];if(!o||o.target==null)opts.target=501}
 return startRound({opts,round:0,dealer:0,scores:[0,0],hist:[],carry:null,seq:0,events:[]})}
function startRound(st){st.round++;const cy=st.carry&&!st.opts.shuffleBetween&&st.carry.length===32;st.deck=cy?st.carry.slice():[...Array(32).keys()];st.needShuf=!cy;st.carry=null;
 Object.assign(st,{phase:'prep',prep:{shuffled:false,cut:false,dealt:false},hands:[[],[],[],[]],table:[],tr:[],trw:[],trump:null,led:null,bid:{value:0,suit:null,by:null,coinched:false,surcoinched:false,passes:0,round:1,turned:null,asked:0,asked2:0,log:[]},turn:null,lastTrick:null,lastW:null,belote:[0,0],dec:[[],[],[],[]],decDone:[false,false,false,false],ptsRaw:[0,0],ntr:[0,0],res:null,tn:0});return st}
function dealCards(st,pat){const per=st.opts.variant==='classic'?5:8,got=[0,0,0,0];let r=0;while(got.some(g=>g<per)){const sz=pat[r++%pat.length];for(let j=1;j<=4;j++){const p=(st.dealer+j)&3;for(let q=0;q<sz&&got[p]<per;q++){st.hands[p].push(st.deck.pop());got[p]++}}}}
function bidValues(st){const v=[];for(let x=80;x<=(st.opts.annonces?240:160);x+=10)v.push(x);v.push(250);return v.filter(x=>x>st.bid.value&&x>=st.opts.minBid)}
function redeal(st){st.carry=[...st.hands.flat(),...(st.bid.turned!=null?[st.bid.turned]:[]),...st.deck];st.dealer=nx(st.dealer);st.round--;ev(st,'redeal',{});startRound(st)}
function startPlay(st){st.phase='play';st.turn=nx(st.dealer);st.led=null;ev(st,'play-start',{})}
function endBids(st){const b=st.bid;st.trump=b.suit;startPlay(st)}
function tally(st){const o=st.opts,pts=[st.ptsRaw[0],st.ptsRaw[1]];if(o.dixDer&&st.lastW!=null)pts[team(st.lastW)]+=10;const cap=o.variant==='classic'?252:250;for(let k=0;k<2;k++)if(st.ntr[k]===8)pts[k]=cap;
 if(o.annonces){const a=annTeam(st);pts[0]+=a[0];pts[1]+=a[1]}if(o.belote)for(let k=0;k<2;k++)if(st.belote[k])pts[k]+=20;return pts}
function result(st){const o=st.opts,pts=tally(st),b=st.bid,tk=team(b.by),op=1-tk,m=b.surcoinched?4:b.coinched?2:1,r10=x=>Math.round(x/10)*10,rd=[0,0];let made;
 if(o.variant==='classic'){made=pts[tk]>pts[op];if(made){rd[0]=pts[0];rd[1]=pts[1]}else{rd[op]=(st.ntr[op]===8?252:162)+(o.belote&&st.belote[op]?20:0);rd[tk]=o.belote&&st.belote[tk]?20:0}}
 else{const v=b.value;made=v===250?st.ntr[tk]===8:pts[tk]>=v;if(o.count==='contract'){if(made)rd[tk]=r10(v*m);else rd[op]=r10(v*m)}else if(made){rd[tk]=r10((v+pts[tk])*m);rd[op]=r10(pts[op]*m)}else rd[op]=r10((160+v)*m)}
 return{pts,rd,made,tk}}
function endRound(st){const r=result(st);st.scores[0]+=r.rd[0];st.scores[1]+=r.rd[1];st.res=Object.assign(r,{bid:Object.assign({},st.bid),dec:st.dec.map(d=>d.map(x=>x.label)),tot:st.scores.slice()});
 st.hist.push({round:st.round,by:st.bid.by,value:st.bid.value,suit:st.bid.suit,coinched:st.bid.coinched,surcoinched:!!st.bid.surcoinched,made:r.made,rd:r.rd,tot:st.scores.slice(),variant:st.opts.variant,tw:[0,1,2,3].map(q=>st.trw.filter(w=>w===q).length)});
 st.carry=st.tr.flat().map(x=>x.c);st.phase=st.scores.some(s=>s>=st.opts.target)?'over':'end';st.turn=null;ev(st,'end',{})}
/* jouer une carte (partagé avec les simulations de l'IA) */
function playCard(st,p,c){const t=st.trump,h=st.hands[p];
 if(st.opts.belote&&isS(t)&&suitOf(c)===t&&(ri(c)===5||ri(c)===6)&&h.includes((c>>3<<3)|(ri(c)===6?5:6))){st.belote[team(p)]=1;ev(st,'belote',{p})}
 h.splice(h.indexOf(c),1);if(!st.table.length)st.led=suitOf(c);st.table.push({p,c});st.decDone[p]=true;ev(st,'card',{p,c});
 if(st.table.length<4){st.turn=nx(p);return}
 const w=winner(st.table,t),k=team(w.p);let pt=0;for(const x of st.table)pt+=points(x.c,t);st.ptsRaw[k]+=pt;st.ntr[k]++;
 if(!st.sim){st.tr.push(st.table.map(x=>({p:x.p,c:x.c})));st.trw.push(w.p)}st.lastTrick={cards:st.table.map(x=>({p:x.p,c:x.c})),w:w.p};st.lastW=w.p;st.table=[];st.led=null;st.tn++;st.turn=w.p;ev(st,'trick',{w:w.p})}
/* ----- actions ----- */
/* 1.6 : historique corrigé par l'organisateur (annuler/rétablir une manche, modifier, supprimer, ajouter une ligne) ; les totaux sont recalculés */
function fix(st,op){if(!op||!Array.isArray(st.hist))return{err:'Correction invalide.'};const H=st.hist,i=op.i|0,num=x=>{x=Math.round(+x||0);return Math.max(-9990,Math.min(9990,x))};
 if(op.k==='cancel'){if(!H[i])return{err:'Ligne introuvable.'};H[i].x=!!op.on}
 else if(op.k==='edit'){if(!H[i]||!Array.isArray(op.rd))return{err:'Ligne introuvable.'};H[i].rd=[num(op.rd[0]),num(op.rd[1])];H[i].ed=1}
 else if(op.k==='del'){if(!H[i])return{err:'Ligne introuvable.'};H.splice(i,1)}
 else if(op.k==='add'){if(!Array.isArray(op.rd))return{err:'Correction invalide.'};const at=Math.max(0,Math.min(H.length,op.at==null?H.length:op.at|0));H.splice(at,0,{round:null,manual:1,label:String(op.label||'Correction').slice(0,40),rd:[num(op.rd[0]),num(op.rd[1])]})}
 else return{err:'Correction invalide.'};
 const sc=[0,0];for(const h of H){if(!h.x){sc[0]+=h.rd[0]|0;sc[1]+=h.rd[1]|0}h.tot=sc.slice()}st.scores=sc;
 if(st.res)st.res.tot=sc.slice();
 const over=sc.some(x=>x>=st.opts.target);if(st.phase==='over'&&!over)st.phase='end';else if(st.phase==='end'&&over)st.phase='over';
 ev(st,'fix',{});return{ok:true}}
/* 1.5 : on coinche à tout moment pendant les enchères, dès qu'un adversaire tient la plus haute enchère */
function canCoinche(st,p){const o=st.opts,b=st.bid;return o.variant==='coinche'&&o.coinche!==false&&b.value>0&&b.by!=null&&!b.coinched&&team(p)!==team(b.by)}
const bad=m=>({err:m||'Action impossible maintenant'});
function legal(st,p){const o=st.opts,L={};
 if(st.phase==='prep'){if(p===st.dealer){if(st.needShuf&&!st.prep.shuffled)L.shuffle=true;if(st.prep.cut&&(!st.needShuf||st.prep.shuffled)){const per=o.variant==='classic'?5:8;if(!st.hands.some(h=>h.length))L.deal=true;L.dealTo=[0,1,2,3].filter(q=>st.hands[q].length<per)}L.patterns=PATS[o.variant]}if(p===pv(st.dealer)&&!st.prep.cut&&(!st.needShuf||st.prep.shuffled))L.cut=true}
 else if(st.phase==='bid'&&o.bids==='oral'){const v=[];for(let x=80;x<=(o.annonces?240:160);x+=10)v.push(x);v.push(250);L.oral={values:o.variant==='coinche'?v:[],suits:o.variant==='coinche'&&o.ta?[...SUITS,'SA','TA']:SUITS}}
 else if(st.phase==='bid'&&st.turn===p){L.pass=true;if(o.variant==='coinche')L.bid={values:bidValues(st),suits:o.ta?[...SUITS,'SA','TA']:SUITS};else L.take=st.bid.round===1?[suitOf(st.bid.turned)]:SUITS.filter(s=>s!==suitOf(st.bid.turned))}
 else if(st.phase==='coinche'&&st.turn===p)L.coinche=true;
 else if(st.phase==='surco'&&st.turn===p)L.surcoinche=true;
 if(st.phase==='bid'&&o.bids!=='oral'&&canCoinche(st,p))L.coinche=true;
 else if(st.phase==='play'){if(o.annonces&&st.hands[p].length===8&&!st.decDone[p]){const cb=combos(st.hands[p]);if(cb.length)L.declare=cb}if(st.turn===p)L.play=legalPlays(st,p)}
 else if(st.phase==='end'||st.phase==='over'){if(st.phase==='end')L.next=true;if(o.count==='manual')L.adjust=true}return L}
function needed(st){const out=[];if(st.phase==='end'||st.phase==='over'||st.phase==='bid'&&st.opts.bids==='oral')return out;if(st.phase==='bid')return st.turn==null?out:[st.turn];for(let p=0;p<4;p++){const L=legal(st,p);if(Object.keys(L).some(k=>k!=='patterns'&&L[k]))out.push(p)}return out}
function apply(st,p,a){const o=st.opts;if(!a||!a.t)return bad('Action invalide');const L=legal(st,p),b=st.bid;
 switch(a.t){
  case 'shuffle':{if(!L.shuffle)return bad();for(let i=st.deck.length-1;i>0;i--){const j=RN(i+1);[st.deck[i],st.deck[j]]=[st.deck[j],st.deck[i]]}st.prep.shuffled=true;ev(st,'shuffle',{p,m:a.m==='ov'?'ov':'rf'});return{ok:1}}
  case 'noShuffle':{if(!L.shuffle)return bad();st.prep.shuffled=true;return{ok:1}}
  case 'cut':{if(!L.cut)return bad();const n=st.deck.length,k=Math.max(1,Math.min(n-1,Math.round(+a.k)||16));st.deck=[...st.deck.slice(n-k),...st.deck.slice(0,n-k)];st.prep.cut=true;ev(st,'cut',{p,k});return{ok:1}}
  case 'deal':{if(!L.deal)return bad(st.prep.cut?'Mélangez le paquet d’abord.':'Le joueur avant le donneur doit couper d’abord.');const pat=PATS[o.variant].find(x=>x.join()===(a.pat||o.dealPattern).join())||o.dealPattern;dealCards(st,pat);st.prep.dealt=true;ev(st,'deal',{p,pat});
   if(o.variant==='classic'){b.turned=st.deck.pop()}st.phase='bid';st.turn=nx(st.dealer);return{ok:1}}
  case 'pass':{if(!L.pass)return bad();b.passes++;b.log.push({p,t:'pass'});ev(st,'pass',{p});
   if(o.variant==='coinche'){if(b.value>0&&b.passes>=3)endBids(st);else if(!b.value&&b.passes>=4)redeal(st);else st.turn=nx(p)}
   else{if(b.passes===4)b.round=2;if(b.passes>=8)redeal(st);else st.turn=nx(p)}return{ok:1}}
  case 'bid':{if(!L.bid||!L.bid.values.includes(a.v)||!L.bid.suits.includes(a.s))return bad('Annonce impossible.');b.value=a.v;b.suit=a.s;b.by=p;b.passes=0;b.log.push({p,t:'bid',v:a.v,s:a.s});ev(st,'bid',{p,v:a.v,s:a.s});st.turn=nx(p);return{ok:1}}
  case 'take':{if(!L.take||!L.take.includes(a.s))return bad('Prise impossible.');b.suit=a.s;b.by=p;b.log.push({p,t:'take',s:a.s});ev(st,'take',{p,s:a.s});st.trump=a.s;st.hands[p].push(b.turned);
   for(let j=1;j<=4;j++){const q=(st.dealer+j)&3;for(let i=0;i<(q===p?2:3);i++)st.hands[q].push(st.deck.pop())}startPlay(st);return{ok:1}}
  case 'coinche':case 'noCoinche':{if(!L.coinche)return bad(st.phase==='bid'&&a.t==='coinche'?'Trop tard : l’enchère a changé.':undefined);if(a.t==='noCoinche'&&st.phase==='bid')return bad();if(a.t==='coinche'){b.coinched=true;st.trump=b.suit;b.log.push({p,t:'coinche'});ev(st,'coinche',{p,v:b.value,s:b.suit,by:b.by});if(o.surcoinche){st.phase='surco';b.asked2=0;st.turn=b.by}else startPlay(st)}else{b.asked++;if(b.asked>=2)startPlay(st);else st.turn=pv(b.by)}return{ok:1}}
  case 'surcoinche':case 'noSurcoinche':{if(!L.surcoinche)return bad();if(a.t==='surcoinche'){b.surcoinched=true;b.log.push({p,t:'surcoinche'});ev(st,'surcoinche',{p});startPlay(st)}else{b.asked2++;if(b.asked2>=2)startPlay(st);else st.turn=(b.by+2)&3}return{ok:1}}
  case 'declare':{if(!L.declare&&!(o.annonces&&st.phase==='play'&&st.hands[p].length===8&&!st.decDone[p]))return bad();const all=combos(st.hands[p]),pick=all.filter(x=>(a.ids||[]).includes(x.id));st.dec[p]=pick;st.decDone[p]=true;if(pick.length)ev(st,'declare',{p,labels:pick.map(x=>x.label),pts:pick.reduce((s,x)=>s+x.pts,0)});return{ok:1}}
  case 'play':{if(!L.play||!st.hands[p].includes(a.c))return bad('Ce n’est pas votre tour.');
   if(!L.play.includes(a.c)){const m=why(st,p,a.c);if(o.rules==='enforce')return{err:m,illegal:true};if(o.rules==='warn'&&!a.force)return{err:m,illegal:true,confirm:true}}
   playCard(st,p,a.c);if(st.tn===8)endRound(st);return{ok:1}}
  case 'dealTo':{const per=o.variant==='classic'?5:8,q=a.to|0;if(!L.dealTo)return bad(st.prep.cut?'Mélangez le paquet d’abord.':'Le joueur avant le donneur doit couper d’abord.');if(!L.dealTo.includes(q))return bad('Ce joueur a déjà toutes ses cartes.');
   st.hands[q].push(st.deck.pop());ev(st,'dealt1',{p,to:q});if(st.hands.every(h=>h.length>=per)){st.prep.dealt=true;if(o.variant==='classic')b.turned=st.deck.pop();st.phase='bid';st.turn=nx(st.dealer)}return{ok:1}}
  case 'oral':{if(!L.oral)return bad();const by=a.by|0;if(by<0||by>3||!L.oral.suits.includes(a.s))return bad('Contrat invalide.');
   if(o.variant==='classic'){b.suit=a.s;b.by=by;b.log.push({p:by,t:'take',s:a.s});ev(st,'take',{p:by,s:a.s});st.trump=a.s;st.hands[by].push(b.turned);for(let j=1;j<=4;j++){const q=(st.dealer+j)&3;for(let i=0;i<(q===by?2:3);i++)st.hands[q].push(st.deck.pop())}}
   else{if(!L.oral.values.includes(a.v))return bad('Contrat invalide.');b.value=a.v;b.suit=a.s;b.by=by;b.coinched=!!a.coinched;b.log.push({p:by,t:'bid',v:a.v,s:a.s});ev(st,'bid',{p:by,v:a.v,s:a.s});st.trump=a.s}
   startPlay(st);return{ok:1}}
  case 'oralNone':{if(!L.oral)return bad();redeal(st);return{ok:1}}
  case 'adjust':{if(!L.adjust||!Array.isArray(a.rd))return bad();const rd=[0,1].map(k=>Math.max(0,Math.min(2000,Math.round(+a.rd[k])||0))),old=st.res.rd;for(let k=0;k<2;k++)st.scores[k]+=rd[k]-old[k];
   st.res.rd=rd;st.res.tot=st.scores.slice();const h=st.hist[st.hist.length-1];h.rd=rd;h.tot=st.scores.slice();st.phase=st.scores.some(s=>s>=o.target)?'over':'end';ev(st,'adjust',{p});return{ok:1}}
  case 'next':{if(!L.next)return bad();st.dealer=nx(st.dealer);startRound(st);return{ok:1}}
 }return bad('Action inconnue')}
function view(st,p){const b=st.bid,L=legal(st,p);return{game:'belote',opts:st.opts,me:p,round:st.round,dealer:st.dealer,phase:st.phase,turn:st.turn,scores:st.scores,hist:st.hist,trump:st.trump,
 bid:{value:b.value,suit:b.suit,by:b.by,coinched:b.coinched,surcoinched:!!b.surcoinched,round:b.round,turned:b.turned,log:b.log},table:st.table,led:st.led,lastTrick:st.lastTrick,hand:st.hands[p].slice().sort((x,y)=>x-y),counts:st.hands.map(h=>h.length),ntr:st.ntr,tn:st.tn,
 prep:st.prep,needShuf:st.needShuf,cutter:pv(st.dealer),legal:L,ann:st.tn===0?st.dec.map((d,q)=>({p:q,labels:d.map(x=>x.label),pts:d.reduce((s,x)=>s+x.pts,0)})).filter(x=>x.labels.length):[],
 res:st.res,tr:(st.phase==='end'||st.phase==='over')?st.tr:null,trw:st.trw,deckN:st.deck.length,events:st.events.slice(-30),seq:st.seq}}
/* ================= IA ================= */
function evS(h,su,skill){let v=0,n=0;for(const c of h){if(suitOf(c)===su){n++;v+=TPT[ri(c)]}else if(ri(c)===7)v+=10}if(n>=4)v+=10;if(n>=5)v+=10;if(h.some(c=>suitOf(c)===su&&ri(c)===4)&&h.some(c=>suitOf(c)===su&&ri(c)===2))v+=8;return v+(Math.random()-.5)*(5-skill)*10}
function rollPick(s,p){const L=legalPlays(s,p);if(L.length===1)return L[0];const t=s.trump,tb=s.table,mt=team(p),tkT=s.bid&&s.bid.by!=null?team(s.bid.by):-1;
 if(!tb.length){let best=L[0],bs=-1e9;for(const c of L){const su=suitOf(c),r=ri(c);let sc;if(isS(t)&&su===t)sc=tkT===mt?(order(c,t)>=105?60:L.some(x=>suitOf(x)===t&&order(x,t)>=105)?-30:5):-25;else sc=r===7?40:r===3?8:-points(c,t)*1.5-r;if(sc>bs){bs=sc;best=c}}return best}
 const w=winner(tb,t),led=suitOf(tb[0].c);
 if(team(w.p)===mt){let best=L[0],bs=-1;for(const c of L){const sc=points(c,t)-(isS(t)&&suitOf(c)===t?5:0);if(sc>bs){bs=sc;best=c}}return best}
 const wst=strength(w.c,t,led);let win=null,ws=1e9,low=L[0],ls=1e9;for(const c of L){const s2=strength(c,t,led);if(s2>wst&&s2<ws){ws=s2;win=c}const v=points(c,t)*3+order(c,t);if(v<ls){ls=v;low=c}}
 const tp=tb.reduce((a,x)=>a+points(x.c,t),0);return win!=null&&(tb.length===3||tp+points(win,t)>=14)?win:low}
function simFrom(st,H){return{sim:true,opts:st.opts,trump:st.trump,hands:H.map(h=>h.slice()),table:st.table.map(x=>({p:x.p,c:x.c})),led:st.led,turn:st.turn,dealer:st.dealer,ptsRaw:st.ptsRaw.slice(),ntr:st.ntr.slice(),belote:st.belote.slice(),tn:st.tn,lastW:st.lastW,bid:st.bid,dec:st.dec,decDone:st.decDone,tr:[],trw:[]}}
/* 1.6 : politique de jeu des simulations, en information complète (chaque main tirée est connue) : sécuriser, charger le partenaire, couper au bon moment */
function canBeat(s,q,ws,led){const h=s.hands[q],t=s.trump;let same=false;for(const c of h)if(suitOf(c)===led){same=true;if(strength(c,t,led)>ws)return true}
 if(same||!isS(t))return false;for(const c of h)if(suitOf(c)===t&&strength(c,t,led)>ws)return true;return false}
function rollPick2(s,p){const L=legalPlays(s,p);if(L.length===1)return L[0];const t=s.trump,tb=s.table,mt=team(p),tkT=s.bid&&s.bid.by!=null?team(s.bid.by):-1,tr=isS(t);
 if(!tb.length){let best=L[0],bs=-1e9;const oppT=tr&&[0,1,2,3].some(q=>team(q)!==mt&&s.hands[q].some(c=>suitOf(c)===t));
  for(const c of L){const su=suitOf(c),r=ri(c),o=order(c,t),hi=[0,1,2,3].some(q=>q!==p&&s.hands[q].some(x=>suitOf(x)===su&&order(x,t)>o));let sc=-points(c,t)-o*.05;
   if(tr&&su===t){sc=tkT===mt?(oppT?(hi?-6:30):-18):-28}
   else{const ruff=tr&&[0,1,2,3].some(q=>team(q)!==mt&&!s.hands[q].some(x=>suitOf(x)===su)&&s.hands[q].some(x=>suitOf(x)===t));
    if(!hi)sc=ruff?-12-points(c,t):18+points(c,t);else if(r===7||r===3)sc=-10-points(c,t)}
   if(sc>bs){bs=sc;best=c}}return best}
 const led=suitOf(tb[0].c),rest=[];for(let q=nx(tb[tb.length-1].p);rest.length<3-tb.length;q=nx(q))if(q!==p)rest.push(q);
 const tp=tb.reduce((a,x)=>a+points(x.c,t),0);let best=L[0],bs=-1e9;
 for(const c of L){const tb2=tb.concat([{p,c}]),w=winner(tb2,t),ws=strength(w.c,t,led),ours=team(w.p)===mt,safe=ours&&!rest.some(q=>team(q)!==mt&&canBeat(s,q,ws,led)),pc=points(c,t),trc=tr&&suitOf(c)===t?order(c,t)-100:0;
  let sc;if(safe)sc=tp+pc*1.2+(w.p===p?0:2)-trc*.6;else if(ours)sc=-pc*1.5-trc*.4+(rest.length?0:tp);else sc=-pc*2-order(c,t)*.05-trc*.8;
  if(sc>bs){bs=sc;best=c}}return best}
function rollout(s){let g=0;while(s.tn<8&&g++<40)playCard(s,s.turn,rollPick2(s,s.turn))}
function unseen(st,p){const seen=new Set(st.hands[p]);for(const t of st.tr)for(const x of t)seen.add(x.c);for(const x of st.table)seen.add(x.c);const U=[];for(let c=0;c<32;c++)if(!seen.has(c))U.push(c);return U}
function voids(st){const v=[{},{},{},{}],scan=tr=>{const ls=suitOf(tr[0].c),sub=[];for(const x of tr){if(sub.length&&suitOf(x.c)!==ls){v[x.p][ls]=1;if(isS(st.trump)&&ls!==st.trump&&team(winner(sub,st.trump).p)!==team(x.p)&&suitOf(x.c)!==st.trump)v[x.p][st.trump]=1}sub.push(x)}};for(const t of st.tr)scan(t);if(st.table.length)scan(st.table);return v}
/* déductions des enchères : qui a annoncé quelle couleur tient probablement plusieurs atouts dans cette couleur */
function hints(st){const out=[{},{},{},{}],log=(st.bid&&st.bid.log)||[];for(const x of log)if(x.t==='bid'&&isS(x.s)){out[x.p][x.s]=Math.max(out[x.p][x.s]||0,x.v>=100?3:2)}return out}
function played(st,q,su){let n=0;for(const t of st.tr||[])for(const x of t)if(x.p===q&&suitOf(x.c)===su)n++;for(const x of st.table||[])if(x.p===q&&suitOf(x.c)===su)n++;return n}
function fits(st,H,hs,p){let bad=0;for(let q=0;q<4;q++)if(q!==p)for(const su in hs[q]){const n=H[q].filter(c=>suitOf(c)===su).length+played(st,q,su);if(n<hs[q][su])bad+=hs[q][su]-n}return bad}
function shuf(a){for(let i=a.length-1;i>0;i--){const j=RN(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function sample(st,p,known){const hs=st.bid?hints(st):null;if(hs&&hs.some((h,q)=>q!==p&&Object.keys(h).length)){let bestH=null,bb=1e9;for(let k=0;k<14;k++){const H=sample0(st,p,known),b=fits(st,H,hs,p);if(b<bb){bb=b;bestH=H}if(!b)break}return bestH}return sample0(st,p,known)}
function sample0(st,p,known){const U=unseen(st,p),need=[0,1,2,3].map(q=>q===p?0:st.hands[q].length),vd=st.tr?voids(st):[{},{},{},{}];
 for(let tries=0;tries<20;tries++){const pool=shuf(U.slice()),H=[[],[],[],[]];H[p]=st.hands[p].slice();let ok=true;
  const ord=[0,1,2,3].filter(q=>q!==p).sort((a,b)=>Object.keys(vd[b]).length-Object.keys(vd[a]).length);
  if(known&&known.q!=null&&known.q!==p){const i=pool.indexOf(known.c);if(i>=0){pool.splice(i,1);H[known.q].push(known.c)}}
  for(const q of ord){for(let i=0;i<pool.length&&H[q].length<need[q];i++){if(!vd[q][suitOf(pool[i])]){H[q].push(pool[i]);pool.splice(i,1);i--}}if(H[q].length<need[q]){ok=false;break}}
  if(ok)return H}
 const pool=shuf(U.slice()),H=[[],[],[],[]];H[p]=st.hands[p].slice();for(const q of [0,1,2,3])if(q!==p)for(let i=0;i<need[q];i++)H[q].push(pool.pop());return H}
const KS=[0,0,30,90,250];
function mcPlay(st,p,K){const L=legalPlays(st,p);if(L.length===1)return L[0];const sc=new Array(L.length).fill(0),me=team(p),kn=st.opts.variant==='classic'&&st.bid.turned!=null&&st.bid.by!==p?{q:st.bid.by,c:st.bid.turned}:null;
 for(let k=0;k<K;k++){const H=sample(st,p,kn);for(let i=0;i<L.length;i++){const s=simFrom(st,H);playCard(s,p,L[i]);rollout(s);const r=result(s);sc[i]+=r.rd[me]-r.rd[1-me]+.6*(r.pts[me]-r.pts[1-me])}}
 let bi=0;for(let i=1;i<L.length;i++)if(sc[i]>sc[bi])bi=i;return L[bi]}
function mcBid(st,p,K,risk){const o=st.opts,me=team(p),thr=[.78,.7,.6,.52,.45][risk-1]+(st.bid.by!=null&&team(st.bid.by)===me?.1:0),suits=o.ta?[...SUITS,'SA','TA']:SUITS,values=bidValues(st);if(!values.length)return null;
 const mine=st.hands[p];let best=null;
 for(const su of suits){const pts=[];for(let k=0;k<K;k++){const H=sample({hands:st.hands,tr:[],table:[],bid:st.bid},p);
   const s={sim:true,opts:o,trump:su,hands:H,table:[],led:null,turn:nx(st.dealer),dealer:st.dealer,ptsRaw:[0,0],ntr:[0,0],belote:[0,0],tn:0,lastW:null,bid:{by:p,value:80,coinched:false},dec:[[],[],[],[]],decDone:[1,1,1,1],tr:[],trw:[]};
   rollout(s);pts.push(tally(s)[me])}
  for(let i=values.length-1;i>=0;i--){const v=values[i],P=pts.filter(x=>x>=v).length/K;if(P>=thr){if(!best||v>best.v||v===best.v&&P>best.P)best={v,s:su,P};break}}}
 return best?{t:'bid',v:best.v,s:best.s}:null}
function mcCoinche(st,p,K,risk){const b=st.bid,tk=team(b.by);let made=0;const o=st.opts;
 for(let k=0;k<K;k++){const H=sample({hands:st.hands,tr:[],table:[],bid:st.bid},p),s={sim:true,opts:o,trump:st.trump||b.suit,hands:H,table:[],led:null,turn:nx(st.dealer),dealer:st.dealer,ptsRaw:[0,0],ntr:[0,0],belote:[0,0],tn:0,lastW:null,bid:{by:b.by,value:b.value,coinched:false},dec:[[],[],[],[]],decDone:[1,1,1,1],tr:[],trw:[]};
  rollout(s);if(result(s).made)made++}
 return made/K<[.12,.2,.28,.36,.44][risk-1]}
function mcMade(st,p,K){const b=st.bid,o=st.opts;let made=0;
 for(let k=0;k<K;k++){const H=sample({hands:st.hands,tr:[],table:[],bid:st.bid},p),s={sim:true,opts:o,trump:st.trump,hands:H,table:[],led:null,turn:nx(st.dealer),dealer:st.dealer,ptsRaw:[0,0],ntr:[0,0],belote:[0,0],tn:0,lastW:null,bid:{by:b.by,value:b.value,coinched:false},dec:[[],[],[],[]],decDone:[1,1,1,1],tr:[],trw:[]};rollout(s);if(result(s).made)made++}
 return made/K}
function aiAct(st,p,cfg){const sk=(cfg&&cfg.skill)||3,rk=(cfg&&cfg.risk)||3,L=legal(st,p),o=st.opts,K=KS[sk-1]||0;
 switch(st.phase){
  case 'prep':{if(L.shuffle)return{t:'shuffle',m:Math.random()<.5?'rf':'ov'};if(L.deal)return{t:'deal',pat:L.patterns[0]};if(L.cut)return{t:'cut',k:8+RN(16)};return null}
  case 'bid':{if(st.turn!==p||o.bids==='oral')return null;
   if(o.variant==='coinche'){if(L.coinche&&K&&mcCoinche(st,p,Math.max(20,K>>1),rk))return{t:'coinche'};if(sk<=2||!K){const h=st.hands[p];let b={v:0,s:'S'};for(const su of SUITS){const v=evS(h,su,sk);if(v>b.v)b={v,s:su}}const r=(rk-1)/4,val=Math.min(160,Math.floor((b.v+30+r*20)/10)*10);const vs=L.bid.values;if(b.v>=50-r*14&&vs.includes(val))return{t:'bid',v:val,s:b.s};return{t:'pass'}}
    return mcBid(st,p,Math.max(20,K>>1),rk)||{t:'pass'}}
   const h=st.hands[p],tc=st.bid.turned,r=(rk-1)/4;if(st.bid.round===1){if(evS([...h,tc],suitOf(tc),sk)>=48-r*12)return{t:'take',s:suitOf(tc)};return{t:'pass'}}
   let best=0,su=null;for(const x of L.take){const e=evS(h,x,sk);if(e>best&&e>=44-r*12){best=e;su=x}}return su?{t:'take',s:su}:{t:'pass'}}
  case 'surco':{if(st.turn!==p)return null;if(K&&mcMade(st,p,Math.max(20,K>>1))>[.92,.88,.82,.76,.7][rk-1])return{t:'surcoinche'};return{t:'noSurcoinche'}}
  case 'coinche':{if(st.turn!==p)return null;if(K&&mcCoinche(st,p,Math.max(20,K>>1),rk))return{t:'coinche'};return{t:'noCoinche'}}
  case 'play':{if(L.declare)return{t:'declare',ids:L.declare.map(x=>x.id)};if(!L.play)return null;if(sk===1&&Math.random()<.35)return{t:'play',c:L.play[RN(L.play.length)]};return{t:'play',c:K?mcPlay(st,p,K):rollPick(st,p)}}}
 return null}
const clone=st=>JSON.parse(JSON.stringify(st));
return{fix,canCoinche,create,apply,legal,needed,view,aiAct,clone,why,startRound,suitOf,SUITS,RANKS,SYM,ri,team,nx,pv,points,order,strength,winner,legalPlays,combos,result,tally,mcPlay,mcBid,rollPick,DEF,PATS}});
