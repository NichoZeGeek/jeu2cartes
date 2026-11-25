const test=require('node:test'),assert=require('node:assert/strict'),os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const{createApp}=require('../server/app.js');
test('salon complet : 3 humains + 1 IA, jusqu\'à la fin d\'une manche',{timeout:120000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cartes-')),app=createApp({dataDir:dir,page:__filename});await new Promise(r=>app.server.listen(0,r));const base='http://127.0.0.1:'+app.server.address().port+'/api/v1';
 const call=async(m,u,b)=>{const r=await fetch(base+u,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});return{s:r.status,j:await r.json()}};
 let r=await call('POST','/salons',{game:'belote',opts:{variant:'coinche',target:300,rules:'enforce'},seats:[{name:'Ana',type:'human'},{name:'Ben',type:'human'},{name:'Cléo',type:'human'},{name:'Robot',type:'ai',skill:4,risk:3}]});
 assert.equal(r.s,200);const cfg=r.j,code=cfg.code,tk=cfg.seats.map(s=>s.token);assert.ok(code&&tk.length===4);
 const admin=(await call('GET','/salons/'+code+'?t='+tk[0])).j;assert.equal(admin.view.salon.status,'lobby');
 assert.equal((await call('GET','/salons/'+code+'?t=mauvais')).s,403);
 // l'admin est le token d'administration : on le récupère dans l'objet de création
 r=await call('POST','/salons/'+code+'/admin',{t:tk[0],op:'start'});assert.equal(r.s,403,'un siège ne peut pas démarrer');
 assert.ok(cfg.adminToken);const AT=cfg.adminToken;
 r=await call('POST','/salons/'+code+'/admin',{t:AT,op:'start'});assert.equal(r.s,200);
 const seat=i=>tk[i];let rev=0,guard=0,ended=false;
 const get=async i=>(await call('GET','/salons/'+code+'?t='+seat(i))).j.view;
 while(guard++<600){const views=await Promise.all([0,1,2].map(get));const v0=views[0];
  if(v0.phase==='end'||v0.phase==='over'){ended=true;break}
  let acted=false;
  for(let i=0;i<3&&!acted;i++){const v=views[i],L=v.legal;let a=null;
   if(v.phase==='prep'){if(L.shuffle)a={t:'shuffle'};else if(L.cut)a={t:'cut',k:11};else if(L.deal)a={t:'deal'}}
   else if(v.phase==='bid'&&v.turn===i){a=L.bid&&L.bid.values.length&&Math.random()<.3?{t:'bid',v:L.bid.values[0],s:L.bid.suits[0]}:{t:'pass'}}
   else if(v.phase==='coinche'&&v.turn===i)a={t:'noCoinche'};
   else if(v.phase==='play'&&v.turn===i&&L.play)a={t:'play',c:L.play[0]};
   if(a){const rr=await call('POST','/salons/'+code+'/act',{t:seat(i),a});assert.equal(rr.s,200,JSON.stringify([a,rr.j]));acted=true}}
  if(!acted)await new Promise(r=>setTimeout(r,300))}
 assert.ok(ended,'la manche doit se terminer');
 const v=await get(1);assert.ok(v.res&&v.res.pts.length===2);assert.equal(v.hand.length,0);assert.equal(v.counts.join(),'0,0,0,0');
 const robot=app.salons.get(code);assert.ok(robot.hist.some(h=>h.ai),'l\'IA a joué');
 // persistance
 assert.ok(fs.existsSync(path.join(dir,code+'.json')));app.close()});
