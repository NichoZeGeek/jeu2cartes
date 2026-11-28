/* Thème « Toon » : choix du look, personnages originaux en SVG, explosions BD, dos de cartes du thème */
const SKIN=()=>document.documentElement.dataset.skin||'toon';
(function(){let s='toon';try{s=localStorage.getItem('skin')||'toon'}catch(e){}document.documentElement.dataset.skin=s})();
function setSkin(s){document.documentElement.dataset.skin=s;try{localStorage.setItem('skin',s)}catch(e){}}
/* dos de cartes du thème : rayons, trame de points, éclairs */
const TOON_BACK=BACKS.length;
BACKS.push(
 "repeating-conic-gradient(from 0deg at 50% 50%,#ffd60a 0 10deg,#ff7a00 10deg 20deg)",
 "radial-gradient(circle,#8fd3ff 0 28%,transparent 31%) 0 0/9px 9px,linear-gradient(140deg,#2fa8ff,#5b21d9)",
 "repeating-linear-gradient(-55deg,#ff3d7f 0 7px,#ff7ab0 7px 10px,#ff3d7f 10px 17px,#14101f 17px 19px)");
/* personnages : 4 créatures originales, une par siège ; les IA ont une antenne */
const AVCOL=[['#ff7a00','#c2410c'],['#2fa8ff','#1d4ed8'],['#ff3d7f','#be185d'],['#3ddc84','#15803d']];
function avatar(i,ai){const k=((i%4)+4)%4,[c,d]=AVCOL[k],K='#14101f',st=`stroke="${K}" stroke-width="3" stroke-linejoin="round"`;
 const top=[`<path d="M17 27 L19 9 L27 20 L32 4 L37 20 L45 9 L47 27Z" fill="#7b2ff7" ${st}/>`,
  `<circle cx="15" cy="22" r="8" fill="${c}" ${st}/><circle cx="49" cy="22" r="8" fill="${c}" ${st}/><circle cx="15" cy="22" r="3.5" fill="${d}"/><circle cx="49" cy="22" r="3.5" fill="${d}"/>`,
  `<path d="M30 17 C24 4 40 2 38 12 C37 17 31 15 33 11" fill="none" ${st}/>`,
  `<path d="M14 30 L13 9 L28 19Z" fill="${c}" ${st}/><path d="M50 30 L51 9 L36 19Z" fill="${c}" ${st}/><path d="M17 24 L17 14 L24 19Z" fill="#ffb3cf"/><path d="M47 24 L47 14 L40 19Z" fill="#ffb3cf"/>`][k];
 const mouth=[`<path d="M25 45 Q32 53 39 45 Z" fill="#7a1022" ${st} stroke-width="2.5"/>`,`<path d="M26 46 Q32 51 38 46" fill="none" ${st} stroke-width="2.5" stroke-linecap="round"/>`,
  `<path d="M26 45 Q32 52 38 45" fill="none" ${st} stroke-width="2.5" stroke-linecap="round"/><path d="M33 48 l2 4 l2 -3" fill="#fff" stroke="${K}" stroke-width="1.5"/>`,`<path d="M28 46 Q32 50 36 46 Q32 48 28 46Z" fill="#7a1022" ${st} stroke-width="2.5"/>`][k];
 const ant=ai?`<line x1="32" y1="17" x2="32" y2="5" stroke="${K}" stroke-width="3"/><circle cx="32" cy="5" r="4.5" fill="#ffd60a" ${st} stroke-width="2.5"/>`:'';
 return`<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="${d}" opacity=".25"/>${top}${ant}<circle cx="32" cy="37" r="20" fill="${c}" ${st}/><ellipse cx="25" cy="29" rx="7" ry="4" fill="#fff" opacity=".35"/>
 <ellipse cx="25" cy="36" rx="5.5" ry="6.5" fill="#fff" ${st} stroke-width="2.5"/><ellipse cx="39" cy="36" rx="5.5" ry="6.5" fill="#fff" ${st} stroke-width="2.5"/>
 <circle cx="26.5" cy="37" r="3" fill="${K}"/><circle cx="40.5" cy="37" r="3" fill="${K}"/><circle cx="27.5" cy="35.6" r="1.1" fill="#fff"/><circle cx="41.5" cy="35.6" r="1.1" fill="#fff"/>
 <circle cx="19" cy="44" r="3" fill="#ff6b9a" opacity=".55"/><circle cx="45" cy="44" r="3" fill="#ff6b9a" opacity=".55"/>${mouth}</svg>`}
/* explosion BD au centre de l'écran (thème classique : simple message) */
function burst(t,col){if(SKIN()!=='toon')return toast(t);const c={sun:['#ffd60a','#ff7a00'],pink:['#ff3d7f','#7b2ff7'],blue:['#2fa8ff','#5b21d9'],green:['#3ddc84','#0e7a4a']}[col||'sun'],n=14,pts=[];
 for(let i=0;i<n*2;i++){const a=i/(n*2)*Math.PI*2-Math.PI/2,r=i%2?62+(i*37%9):100;pts.push((150+Math.cos(a)*r*1.35).toFixed(1)+','+(110+Math.sin(a)*r).toFixed(1))}
 const e=document.createElement('div');e.className='burst';e.innerHTML=`<svg viewBox="0 0 300 220"><polygon points="${pts.join(' ')}" fill="${c[1]}" stroke="#14101f" stroke-width="5" stroke-linejoin="round" transform="translate(6 6)"/><polygon points="${pts.join(' ')}" fill="${c[0]}" stroke="#14101f" stroke-width="5" stroke-linejoin="round"/></svg><b>${t}</b>`;
 document.body.appendChild(e);setTimeout(()=>e.remove(),1550);try{navigator.vibrate&&navigator.vibrate([20,40,30])}catch(x){}}
function shake(sel){const el=document.querySelector(sel||'#felt');if(!el||SKIN()!=='toon')return;el.classList.remove('shake');void el.offsetWidth;el.classList.add('shake')}
const skinHTML=()=>`<div class=skins><button class="${SKIN()==='toon'?'on':''}" onclick="APP.skin('toon')"><div class="pv toonpv"></div>Cartoon</button><button class="${SKIN()==='classic'?'on':''}" onclick="APP.skin('classic')"><div class="pv classpv"></div>Classique</button></div>`;
