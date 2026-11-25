/* Salon : sièges (humain ou IA), historique pour annuler, planification des IA.
   Pur et sans dépendance : utilisé par le serveur (Node) et par la page (mode local). */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./belote.js'));else root.Salon=factory(root.BEL)})(typeof self!=='undefined'?self:this,function(BEL){
'use strict';
const GAMES={belote:BEL},NAMES=['Moi','Léa','Tom','Inès'];
const tok=()=>{const a='abcdefghjkmnpqrstuvwxyz23456789';let s='';for(let i=0;i<12;i++)s+=a[Math.random()*a.length|0];return s};
const clean=(s,d)=>String(s==null?d:s).replace(/[<>&"]/g,'').slice(0,14)||d;
const lvl=(x,d)=>Math.max(1,Math.min(5,Math.round(+x)||d));
class Salon{
 constructor(d){Object.assign(this,d);this.waiters=[];this.timer=null}
 static create({game='belote',opts={},seats,adminSeat=0,code}){const g=GAMES[game];if(!g)throw new Error('Jeu inconnu : '+game);
  const S=(seats&&seats.length===4?seats:[0,1,2,3].map(i=>({name:NAMES[i],type:i===0?'human':'ai'}))).map((s,i)=>({name:clean(s.name,NAMES[i]),type:s.type==='human'?'human':'ai',skill:lvl(s.skill,3),risk:lvl(s.risk,3),token:tok(),seen:0}));
  return new Salon({code:code||tok().slice(0,6),game,opts,seats:S,adminSeat:Math.max(0,Math.min(3,adminSeat|0)),adminToken:tok(),status:'lobby',st:null,hist:[],rev:1,created:Date.now(),updated:Date.now()})}
 toJSON(){const{waiters,timer,...r}=this;return r}
 who(t){if(!t)return null;if(t===this.adminToken)return{seat:this.adminSeat,admin:true};const i=this.seats.findIndex(s=>s.token===t);return i<0?null:{seat:i,admin:false}}
 bump(){this.rev++;this.updated=Date.now();const w=this.waiters;this.waiters=[];w.forEach(f=>f())}
 start(){if(this.status==='playing')return{err:'Partie déjà lancée'};this.st=GAMES[this.game].create(this.opts);this.status='playing';this.hist=[];this.bump();return{ok:1}}
 newGame(){this.status='lobby';this.st=null;this.hist=[];this.bump();return this.start()}
 hasHuman(){return this.seats.some(s=>s.type==='human')}
 act(seat,a){if(this.status!=='playing')return{err:'La partie n’a pas commencé.'};const g=GAMES[this.game],before=JSON.stringify(this.st),r=g.apply(this.st,seat,a);
  if(r.ok){this.hist.push({by:seat,ai:this.seats[seat].type==='ai',s:before});if(this.hist.length>80)this.hist.shift();this.bump()}else this.st=JSON.parse(before);return r}
 view(seat){const base=this.st?GAMES[this.game].view(this.st,seat):{game:this.game,phase:'lobby',opts:this.opts,me:seat};
  return Object.assign(base,{salon:{code:this.code,rev:this.rev,status:this.status,me:seat,adminSeat:this.adminSeat,canUndo:this.canUndo(seat),seats:this.seats.map(s=>({name:s.name,type:s.type,skill:s.skill,risk:s.risk,joined:s.type==='human'&&Date.now()-s.seen<20000}))}})}
 adminView(){return{admin:true,code:this.code,status:this.status,rev:this.rev,game:this.game,opts:this.opts,adminSeat:this.adminSeat,seats:this.seats.map(s=>({name:s.name,type:s.type,skill:s.skill,risk:s.risk,token:s.token,joined:s.type==='human'&&Date.now()-s.seen<20000}))}}
 /* annulation : seulement si toutes les actions depuis la mienne sont des actions d'IA */
 canUndo(seat){if(this.status!=='playing'||!this.st.opts.undo)return false;for(let i=this.hist.length-1;i>=0;i--){const h=this.hist[i];if(h.by===seat&&!h.ai)return this.st.phase==='play'||this.st.phase==='bid'||this.st.phase==='coinche';if(!h.ai)return false}return false}
 undo(seat){if(!this.canUndo(seat))return{err:'Annulation impossible : un autre joueur a joué depuis.'};let i=this.hist.length-1;while(!(this.hist[i].by===seat&&!this.hist[i].ai))i--;this.st=JSON.parse(this.hist[i].s);this.hist.length=i;this.st.undone=(this.st.undone||0)+1;this.bump();return{ok:1}}
 /* administration */
 setSeat(i,d){const s=this.seats[i];if(!s)return{err:'Siège inconnu'};if(d.name!=null)s.name=clean(d.name,s.name);if(d.type)s.type=d.type==='human'?'human':'ai';if(d.skill!=null)s.skill=lvl(d.skill,s.skill);if(d.risk!=null)s.risk=lvl(d.risk,s.risk);
  if(this.seats.every(x=>x.type==='ai')&&this.seats[this.adminSeat])this.seats[this.adminSeat].type='human';this.bump();return{ok:1}}
 setOpts(o){if(this.status==='playing')return{err:'Les règles ne se changent pas en cours de partie.'};this.opts=Object.assign({},o);this.bump();return{ok:1}}
 /* IA */
 nextAI(){if(this.status!=='playing')return null;const st=this.st,g=GAMES[this.game];
  if(st.phase==='end')return this.hasHuman()?null:{seat:0,auto:'next'};
  for(const p of g.needed(st))if(this.seats[p].type==='ai')return{seat:p};return null}
 stepAI(){const n=this.nextAI();if(!n)return false;const g=GAMES[this.game];
  if(n.auto){const r=this.act(0,{t:'next'});return !!r.ok}
  const s=this.seats[n.seat],a=g.aiAct(this.st,n.seat,{skill:s.skill,risk:s.risk});if(!a)return false;const r=this.act(n.seat,a);return !!r.ok}
 delay(){const n=this.nextAI();if(!n)return 0;const p=this.st.phase;return p==='play'?900:p==='bid'||p==='coinche'?1100:p==='end'?4000:p==='prep'?1500:700}
}
Salon.NAMES=NAMES;return Salon});
