/* Mesure : niveau A contre niveau B sur N parties (les sièges alternent pour neutraliser la donne). Usage : node test/bench.js 4 2 20 */
const B=require('../shared/belote.js'),[a,b,n]=[+process.argv[2]||4,+process.argv[3]||2,+process.argv[4]||10];
function game(cf){const st=B.create({variant:'coinche',target:800});let g=0;while(st.phase!=='over'&&g++<20000){if(st.phase==='end'){B.apply(st,0,{t:'next'});continue}for(const p of [st.dealer,0,1,2,3]){const x=B.aiAct(st,p,cf[p]);if(x){B.apply(st,p,x);break}}}return st}
let wins=0,diff=0,t0=Date.now();for(let g=0;g<n;g++){const A=g%2,cf={};for(let p=0;p<4;p++)cf[p]=(p&1)===A?{skill:a,risk:3}:{skill:b,risk:3};const s=game(cf);if(s.scores[A]>s.scores[1-A])wins++;diff+=s.scores[A]-s.scores[1-A]}
console.log(`niveau ${a} contre niveau ${b} : ${wins}/${n} parties gagnées, écart moyen ${Math.round(diff/n)} points, ${((Date.now()-t0)/n/1000).toFixed(1)} s par partie`);
