'use strict';
/* Serveur de salons : API JSON /api/v1, long-polling, persistance en fichiers, service de la page. Node 20+, aucune dépendance. */
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const Salon=require('../shared/salon.js');
const MAX_SALONS=300,TTL=14*864e5;
function createApp({dataDir=path.join(__dirname,'..','data'),page=path.join(__dirname,'..','dist','cartes.html')}={}){
 fs.mkdirSync(dataDir,{recursive:true});const salons=new Map();
 const file=c=>path.join(dataDir,c+'.json'),save=s=>{try{fs.writeFileSync(file(s.code)+'.tmp',JSON.stringify(s));fs.renameSync(file(s.code)+'.tmp',file(s.code))}catch(e){console.error('sauvegarde',e.message)}};
 for(const f of fs.readdirSync(dataDir))if(f.endsWith('.json')){try{const s=new Salon(JSON.parse(fs.readFileSync(path.join(dataDir,f),'utf8')));if(Date.now()-s.updated<TTL)salons.set(s.code,s);else fs.unlinkSync(path.join(dataDir,f))}catch(e){}}
 const schedule=s=>{if(s.timer)return;const d=s.delay();if(!d)return;s.timer=setTimeout(()=>{s.timer=null;try{if(s.stepAI()){save(s);schedule(s)}else schedule(s)}catch(e){console.error('IA',e)}},d)};
 salons.forEach(schedule);
 const json=(res,code,o)=>{const b=JSON.stringify(o);res.writeHead(code,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(b)};
 const body=req=>new Promise((ok,ko)=>{let b='';req.on('data',d=>{b+=d;if(b.length>1e5){ko(new Error('trop gros'));req.destroy()}});req.on('end',()=>{try{ok(b?JSON.parse(b):{})}catch(e){ko(e)}})});
 async function handle(req,res){const u=new URL(req.url,'http://x'),p=u.pathname;
  try{
   if(req.method==='GET'&&(p==='/'||p==='/index.html')){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(page))}
   if(p==='/api/v1/health')return json(res,200,{ok:true,games:['belote'],salons:salons.size});
   let m=p.match(/^\/api\/v1\/salons\/?$/);
   if(m&&req.method==='POST'){const b=await body(req);if(salons.size>=MAX_SALONS)return json(res,429,{err:'Trop de salons'});let s;try{s=Salon.create({game:b.game||'belote',opts:b.opts||{},seats:b.seats,adminSeat:b.adminSeat})}catch(e){return json(res,400,{err:e.message})}
    while(salons.has(s.code))s.code=Salon.create({}).code;salons.set(s.code,s);save(s);return json(res,200,Object.assign(s.adminView(),{adminToken:s.adminToken}))}
   m=p.match(/^\/api\/v1\/salons\/([a-z0-9]{4,8})(?:\/(act|admin|undo))?$/);if(!m)return json(res,404,{err:'Introuvable'});
   const s=salons.get(m[1]);if(!s)return json(res,404,{err:'Salon introuvable ou expiré'});
   if(req.method==='GET'&&!m[2]){const w=s.who(u.searchParams.get('t'));if(!w)return json(res,403,{err:'Lien invalide'});if(!w.admin||true)s.seats[w.seat].seen=Date.now();
    const since=+u.searchParams.get('since')||0,wait=Math.min(25,+u.searchParams.get('wait')||0);
    const reply=()=>{const o={rev:s.rev,admin:w.admin,view:s.view(w.seat)};if(w.admin)o.config=s.adminView();return o};
    if(since===s.rev&&wait>0){let done=false;const fin=()=>{if(done)return;done=true;clearTimeout(t);json(res,200,since===s.rev?{rev:s.rev,unchanged:true}:reply())};const t=setTimeout(fin,wait*1000);s.waiters.push(fin);req.on('close',()=>{done=true;clearTimeout(t)});return}
    return json(res,200,since===s.rev?{rev:s.rev,unchanged:true}:reply())}
   if(req.method==='POST'){const b=await body(req),w=s.who(b.t);if(!w)return json(res,403,{err:'Lien invalide'});
    if(m[2]==='act'){const r=s.act(w.seat,b.a);if(r.ok){save(s);schedule(s)}return json(res,r.ok?200:409,Object.assign({},r,{rev:s.rev}))}
    if(m[2]==='undo'){const r=s.undo(w.seat);if(r.ok){save(s);schedule(s)}return json(res,r.ok?200:409,r)}
    if(m[2]==='admin'){if(!w.admin)return json(res,403,{err:'Réservé à l’administrateur'});let r={err:'Opération inconnue'};
     if(b.op==='seat')r=s.setSeat(+b.i,b);else if(b.op==='opts')r=s.setOpts(b.opts||{});else if(b.op==='start')r=s.start();else if(b.op==='newGame')r=s.newGame();
     if(r.ok){save(s);schedule(s)}return json(res,r.ok?200:409,Object.assign({},r,{config:s.adminView()}))}}
   return json(res,405,{err:'Méthode non autorisée'})
  }catch(e){json(res,400,{err:'Requête invalide : '+e.message})}}
 const server=http.createServer(handle);
 const gc=setInterval(()=>{for(const[c,s]of salons)if(Date.now()-s.updated>TTL){salons.delete(c);try{fs.unlinkSync(file(c))}catch(e){}}},36e5);gc.unref();
 return{server,salons,close:()=>{clearInterval(gc);salons.forEach(s=>s.timer&&clearTimeout(s.timer));server.close()}}}
module.exports={createApp};
