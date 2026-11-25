const test=require('node:test'),assert=require('node:assert/strict'),B=require('../shared/belote.js');
/* Joue des parties complètes avec des IA : cfgs[p] = {skill,risk} pour chaque siège */
function play(opts,cfgs,maxRounds=200){const st=B.create(opts);let guard=0,rounds=0;
 while(st.phase!=='over'&&guard++<20000){
  if(st.phase==='end'){check(st);B.apply(st,0,{t:'next'});rounds++;if(rounds>=maxRounds)break;continue}
  let acted=false;for(const p of [st.dealer,0,1,2,3]){const a=B.aiAct(st,p,cfgs[p]);if(a){const r=B.apply(st,p,a);assert.ok(r.ok,JSON.stringify([st.phase,p,a,r]));acted=true;break}}
  assert.ok(acted,'blocage en phase '+st.phase)}
 return st}
function check(st){const n=st.hands.flat().length+st.deck.length+st.tr.flat().length+st.table.length;assert.equal(n+(st.bid.turned!=null&&st.phase==='bid'?1:0)>=32,true);assert.equal(st.tr.flat().length,32,'32 cartes dans les plis')
 const ids=new Set(st.tr.flat().map(x=>x.c));assert.equal(ids.size,32);const r=st.res;assert.ok(r&&r.pts.length===2)}
const same={0:{skill:3,risk:3},1:{skill:3,risk:3},2:{skill:3,risk:3},3:{skill:3,risk:3}};
test('coinche : parties complètes sans blocage ni carte perdue',()=>{for(let i=0;i<6;i++){const st=play({variant:'coinche',target:500},{0:{skill:2},1:{skill:2},2:{skill:2},3:{skill:2}});assert.equal(st.phase,'over');assert.ok(st.scores.some(s=>s>=500))}});
test('belote classique : parties complètes',()=>{for(let i=0;i<6;i++){const st=play({variant:'classic',target:300},{0:{skill:2},1:{skill:2},2:{skill:2},3:{skill:2}});assert.equal(st.phase,'over')}});
test('annonces et tout-atout/sans-atout',()=>{for(let i=0;i<4;i++){const st=play({variant:'coinche',annonces:true,ta:true,target:400},{0:{skill:2},1:{skill:2},2:{skill:2},3:{skill:2}});assert.equal(st.phase,'over')}});
test('règles : fournir, couper, surcouper (refus en mode enforce)',()=>{const st=B.create({rules:'enforce'});Object.assign(st,{phase:'play',trump:'C',turn:1,table:[{p:0,c:0}],led:'S',hands:[[],[8,9,24,25],[],[]]});// 0=7♠ ; main du joueur 1 : 7♥ 8♥ 7♣ 8♣
 st.hands[1]=[1,8,24,25];const r=B.apply(st,1,{t:'play',c:8});assert.ok(r.illegal,'doit fournir à pique');st.hands[1]=[8,24];const r2=B.apply(st,1,{t:'play',c:8});assert.ok(r2.illegal,'pas de pique : doit couper');assert.ok(B.apply(st,1,{t:'play',c:24}).ok)});
test('mode warn : confirmation puis coup accepté',()=>{const st=B.create({rules:'warn'});Object.assign(st,{phase:'play',trump:'C',turn:1,table:[{p:0,c:0}],led:'S',hands:[[],[1,8],[],[]]});const r=B.apply(st,1,{t:'play',c:8});assert.ok(r.confirm);assert.ok(B.apply(st,1,{t:'play',c:8,force:true}).ok)});
test('la vue d\'un siège ne contient pas les cartes des autres',()=>{const st=B.create({});for(const a of [{t:'shuffle'},{t:'cut',k:10}]){}B.apply(st,0,{t:'shuffle'});B.apply(st,3,{t:'cut',k:12});B.apply(st,0,{t:'deal'});const v=B.view(st,1),s=JSON.stringify(v);assert.equal(v.hand.length,8);assert.deepEqual(v.counts,[8,8,8,8]);for(const c of st.hands[0])assert.ok(!v.hand.includes(c));assert.ok(!('hands' in v)&&!('deck' in v))});
test('IA forte (niveau 4) bat l\'IA simple (niveau 2)',{timeout:600000},()=>{let diff=0,games=0;for(let g=0;g<24;g++){const A=g%2;const cf={};for(let p=0;p<4;p++)cf[p]=(p&1)===A?{skill:4,risk:3}:{skill:2,risk:3};const st=play({variant:'coinche',target:600},cf);diff+=(st.scores[A]-st.scores[1-A]);games++}
 console.log('niveau 4 contre niveau 2 : écart moyen par partie',(diff/games).toFixed(0));assert.ok(diff>0)});
test('donne carte par carte, enchères à l\'oral, correction du score',()=>{const st=B.create({bids:'oral',count:'manual',target:2000});B.apply(st,0,{t:'shuffle'});B.apply(st,3,{t:'cut',k:9});
 assert.ok(B.apply(st,1,{t:'dealTo',to:0}).err,'seul le donneur distribue');for(let i=0;i<32;i++)assert.ok(B.apply(st,0,{t:'dealTo',to:i%4}).ok);assert.ok(B.apply(st,0,{t:'dealTo',to:0}).err);
 assert.equal(st.phase,'bid');assert.equal(B.aiAct(st,1,{skill:4}),null,'les IA n\'enchérissent pas à l\'oral');assert.ok(B.apply(st,2,{t:'oral',by:1,v:90,s:'H',coinched:true}).ok);assert.equal(st.phase,'play');assert.equal(st.trump,'H');assert.equal(st.bid.coinched,true);
 let g=0;while(st.phase==='play'&&g++<40){const p=st.turn;assert.ok(B.apply(st,p,{t:'play',c:B.legalPlays(st,p)[0]}).ok)}assert.equal(st.phase,'end');const before=st.scores.slice(),rd=st.res.rd;
 assert.ok(B.apply(st,0,{t:'adjust',rd:[rd[0]+10,rd[1]]}).ok);assert.equal(st.scores[0],before[0]+10);assert.equal(st.hist[0].rd[0],rd[0]+10)});
