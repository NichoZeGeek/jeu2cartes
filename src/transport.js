/* Transports : le même moteur tourne dans la page (local) ou sur le serveur (en ligne). L'interface ne voit que des « vues ». */
const LocalT=(function(){return function(opts,seats){
 const S=Salon.create({game:'belote',opts,seats}),T={kind:'local',S,cur:Math.max(0,seats.findIndex(s=>s.type==='human')),timer:null,cover:null};
 const humans=()=>S.seats.map((s,i)=>s.type==='human'?i:-1).filter(i=>i>=0);
 T.emit=()=>{if(S.status==='playing'){const need=BEL.needed(S.st).filter(p=>S.seats[p].type==='human'),h=humans();
   if(!h.includes(T.cur))T.cur=h[0]||0;
   if(h.length>1&&need.length&&!need.includes(T.cur)&&!T.cover){const nxt=need[0];T.cover=nxt;BU.cover(S.seats[nxt].name,()=>{T.cur=nxt;T.cover=null;T.emit()})}}
  if(!T.cover)BU.render(S.view(T.cur));APP.onConfig&&APP.onConfig(T.config())};
 T.sched=()=>{if(T.timer)return;const d=S.delay();if(!d)return;T.timer=setTimeout(()=>{T.timer=null;S.stepAI();T.emit();T.sched()},d)};
 T.start=()=>{S.start();T.emit();T.sched()};
 T.act=async a=>{const r=S.act(T.cur,a);T.emit();T.sched();return r};
 T.undo=async()=>{const r=S.undo(T.cur);T.emit();T.sched();return r};
 T.admin=async o=>{let r={err:'?'};if(o.op==='seat')r=S.setSeat(+o.i,o);else if(o.op==='start')r=S.start();else if(o.op==='newGame')r=S.newGame();else if(o.op==='opts')r=S.setOpts(o.opts);T.emit();T.sched();return r};
 T.config=()=>S.adminView();T.stop=()=>{clearTimeout(T.timer);T.timer=null};return T}})();
function RemoteT(code,token){
 const T={kind:'remote',code,token,rev:0,alive:true,cfg:null,base:'/api/v1/salons/'+code};
 const call=async(path,body)=>{const r=await fetch(T.base+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.assign({t:token},body))});return r.json().catch(()=>({err:'Réponse invalide'}))};
 T.act=a=>call('/act',{a});T.undo=()=>call('/undo',{});T.admin=async o=>{const r=await call('/admin',o);if(r.config){T.cfg=r.config;APP.onConfig&&APP.onConfig(T.cfg)}return r};T.config=()=>T.cfg;
 T.stop=()=>{T.alive=false};
 T.start=async()=>{let fails=0;while(T.alive){try{const r=await fetch(`${T.base}?t=${token}&since=${T.rev}&wait=20`);if(r.status===403||r.status===404){const j=await r.json();BU.fatal(j.err||'Salon introuvable');return}
   const j=await r.json();fails=0;if(j.unchanged)continue;T.rev=j.rev;if(j.config){T.cfg=j.config;APP.onConfig&&APP.onConfig(T.cfg)}BU.render(j.view);BU.online(true)}catch(e){fails++;BU.online(false);await new Promise(r=>setTimeout(r,Math.min(8000,800*fails)))}}};
 return T}
