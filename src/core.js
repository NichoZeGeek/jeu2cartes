/* Socle commun : utilitaires, cartes, animations 3D du paquet, feuilles, éditeur de dos */
const $=s=>document.querySelector(s),sleep=ms=>new Promise(r=>setTimeout(r,ms)),RN=n=>Math.random()*n|0;
const SU=['♠','♥','♦','♣'];
const BACKS=["repeating-linear-gradient(45deg,#7a1f2b 0 4px,#5e1520 4px 8px)","radial-gradient(circle,#2a4d8f 20%,#1c356a 21%) 0 0/10px 10px","repeating-linear-gradient(0deg,#1d1d1d 0 3px,#c9a24b 3px 4px)","conic-gradient(#0f6b5c 25%,#0b4a40 0 50%,#0f6b5c 0 75%,#0b4a40 0) 0 0/14px 14px"];
function bike(c){const v="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 144'><defs><pattern id='p' width='10' height='10' patternUnits='userSpaceOnUse' patternTransform='rotate(45)'><path d='M0 0H10M0 0V10' stroke='#fff' stroke-opacity='.4' stroke-width='.8' fill='none'/><circle cx='5' cy='5' r='1.3' fill='#fff' fill-opacity='.6'/></pattern></defs><rect width='100' height='144' fill='"+c+"'/><rect x='7' y='7' width='86' height='130' rx='4' fill='url(#p)' stroke='#fff' stroke-width='1.6'/><ellipse cx='50' cy='72' rx='30' ry='38' fill='"+c+"' stroke='#fff' stroke-width='2'/><circle cx='50' cy='72' r='21' fill='none' stroke='#fff' stroke-width='1.6'/><g stroke='#fff' stroke-width='1'><path d='M50 51V93M29 72H71M35 57L65 87M65 57L35 87'/></g><circle cx='50' cy='72' r='4' fill='#fff'/></svg>";return "url('data:image/svg+xml,"+encodeURIComponent(v).replace(/'/g,'%27')+"') center/100% 100%"}
BACKS.push(bike('#b3202f'),bike('#1d4f9c'));
const cardH=(c,x='',st='')=>`<div class="c ${x}" style="color:${c.s==='♥'||c.s==='♦'?'#b3342f':'#1b1b1b'};${st}" data-id="${c.id}" data-r="${c.r}"><b>${c.r}<br>${c.s}</b><i>${c.s}</i></div>`;
function toast(m){const t=document.createElement('div');t.className='toast';t.textContent=m;document.body.appendChild(t);setTimeout(()=>t.remove(),2200)}
let AC;function snap(){try{AC=AC||new AudioContext();const n=AC.sampleRate*.04|0,b=AC.createBuffer(1,n,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n)**3;const s=AC.createBufferSource(),g=AC.createGain();g.gain.value=.25;s.buffer=b;s.connect(g).connect(AC.destination);s.start()}catch(e){}navigator.vibrate&&navigator.vibrate(6)}
const ctr=el=>{const r=el.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}};
function fly(from,to,html,rot=0,w0=54,w1=w0){return new Promise(r=>{const f=document.createElement('div');f.className='fly';f.innerHTML=html;f.firstChild.style.setProperty('--cw',w0+'px');const t=q=>`translate(${q.x-w0/2}px,${q.y-w0*.72}px)`;f.style.transform=t(from);document.body.appendChild(f);requestAnimationFrame(()=>requestAnimationFrame(()=>f.style.transform=`${t(to)} rotate(${rot}deg) scale(${w1/w0})`));setTimeout(()=>{f.remove();r()},460)})}
/* scène 3D du paquet (vue 3/4 haut) */
const T3=(x,y,z,r=0)=>`translate3d(${x}px,${y}px,${z}px) rotateZ(${r}deg)`;let SL,PS,OR;const NL=12,ZS=3;
function stOpen(msg,sel='#stage'){const s=$(sel);s.innerHTML=`<div class=scn>${'<div class=sl></div>'.repeat(NL)}</div><p>${msg}</p>`;s.classList.add('on');SL=[...s.querySelectorAll('.sl')];OR=SL.map((_,i)=>i);PS=SL.map((_,i)=>T3(0,0,i*ZS));SL.forEach((e,i)=>e.style.transform=PS[i])}
function an(i,keys,d,dl=0){const fr=[{transform:PS[i]},...keys.map(k=>({transform:k}))];PS[i]=keys[keys.length-1];SL[i].animate(fr,{duration:d,delay:dl,fill:'forwards',easing:'ease-in-out'})}
async function faro(){const h=NL/2,A=OR.slice(0,h),B=OR.slice(h);
 A.forEach((l,k)=>an(l,[T3(-78,0,k*ZS,-4)],450));B.forEach((l,k)=>an(l,[T3(78,0,k*ZS,4)],450));await sleep(600);
 const no=[];for(let k=0;k<h;k++){no.push(A[k]);no.push(B[k])}
 no.forEach((l,pos)=>{const sd=pos%2?1:-1;an(l,[T3(sd*34,0,pos*ZS+18,sd*2),T3(0,0,pos*ZS)],420,pos*70)});await sleep(NL*70+520);
 no.forEach((l,pos)=>an(l,[T3(0,-14,pos*ZS+16),T3(0,0,pos*ZS)],400,pos*45));await sleep(NL*45+480);OR=no}
async function overhand(){let top=NL;const left=[];for(const g of [4,3,2,3]){const ids=OR.slice(top-g,top);ids.forEach((l,k)=>an(l,[T3(0,0,top*ZS+40),T3(-125,-6,(left.length+k)*ZS+40,-6),T3(-125,0,(left.length+k)*ZS,-6)],560));left.push(...ids);top-=g;await sleep(680)}
 left.forEach((l,k)=>an(l,[T3(-125,0,k*ZS+20,-3),T3(0,0,k*ZS)],520));await sleep(700);OR=left}
async function cutAnim(k){const j=Math.max(1,Math.min(NL-1,Math.round(k/32*NL))),n=NL-j,bot=OR.slice(0,n),tp=OR.slice(n);
 tp.forEach((l,i)=>an(l,[T3(0,0,(n+i)*ZS+45),T3(112,10,(n+i)*ZS+45,5),T3(112,10,i*ZS,5)],1100));await sleep(1250);
 bot.forEach((l,i)=>an(l,[T3(0,0,i*ZS+j*ZS+55),T3(112,10,i*ZS+j*ZS+55,5),T3(112,10,(j+i)*ZS,5)],1300));await sleep(1450);
 [...tp,...bot].forEach((l,q)=>an(l,[T3(0,0,q*ZS)],700));await sleep(850)}

/* éditeur de dos de carte */
let E;function bkOpen(el){const f=el.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{E={im,z:1,r:0,f:0,m:1,x:0,y:0};bkSheet()};im.src=r.result};r.readAsDataURL(f)}
function bkSheet(){if(!E)return;sheet(`<h2 style="margin-top:0">Dos des cartes</h2><canvas id=bkc width=300 height=432 style="width:180px;border-radius:12px;display:block;margin:auto;touch-action:none;background:#222"></canvas><p class=m style="text-align:center">Glissez l’image pour la recadrer</p>
 <div class=row style="justify-content:center"><button class=lb onclick="E.r=(E.r+3)%4;bkD()">⟲ 90°</button><button class=lb onclick="E.r=(E.r+1)%4;bkD()">⟳ 90°</button><button class=lb onclick="E.m*=-1;bkD()">⇋ Miroir</button><button class=lb onclick="E={...E,z:1,r:0,f:0,m:1,x:0,y:0};bkSheet()">Réinit.</button></div>
 <div class=f><span>Zoom</span><input type=range min=.3 max=4 step=.05 value=${E.z} oninput="E.z=+this.value;bkD()"></div><div class=f><span>Inclinaison</span><input type=range min=-45 max=45 value=${E.f} oninput="E.f=+this.value;bkD()"></div><button class=cta onclick="bkOk()">Utiliser comme dos</button>`);
 const cv=$('#bkc');bkD();cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);let lx=e.clientX,ly=e.clientY;cv.onpointermove=m=>{const k=300/cv.getBoundingClientRect().width;E.x+=(m.clientX-lx)*k;E.y+=(m.clientY-ly)*k;lx=m.clientX;ly=m.clientY;bkD()};cv.onpointerup=()=>cv.onpointermove=null}}
function bkD(){const cv=$('#bkc'),c=cv.getContext('2d'),W=300,H=432,im=E.im,q=E.r%2,sw=q?im.height:im.width,sh=q?im.width:im.height,s0=Math.max(W/sw,H/sh)*E.z;c.fillStyle='#222';c.fillRect(0,0,W,H);c.save();c.translate(W/2+E.x,H/2+E.y);c.rotate((E.r*90+E.f)*Math.PI/180);c.scale(E.m,1);c.drawImage(im,-im.width*s0/2,-im.height*s0/2,im.width*s0,im.height*s0);c.restore()}
function bkOk(){CFG.custom=$('#bkc').toDataURL('image/jpeg',.85);setBack();closeSh();adminR()}
function sheet(h){$('#shc').innerHTML=h;$('#sh').classList.add('on')}function closeSh(){$('#sh').classList.remove('on')}


