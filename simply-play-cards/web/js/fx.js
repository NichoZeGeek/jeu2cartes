// Simply Play Cards — effets : le poing qui tape sur la table (coinche / surcoinche), esprit manga.
import { buzz } from './util.js';

/* poing fermé, dessin original (vu de face, phalanges vers le bas) */
export function fistSVG(skin = '#f6c89f', line = '#3b2416', sleeve = '#2f6fd6') {
  return `<svg viewBox="0 0 120 150" aria-hidden="true">
   <path d="M40 2h40v44H40z" fill="${sleeve}" stroke="${line}" stroke-width="5" stroke-linejoin="round"/>
   <path d="M38 40h44v10H38z" fill="#fff" stroke="${line}" stroke-width="5" stroke-linejoin="round"/>
   <rect x="16" y="46" width="88" height="66" rx="26" fill="${skin}" stroke="${line}" stroke-width="5"/>
   ${[0, 1, 2, 3].map(i => `<rect x="${16 + i * 22}" y="${88 - (i === 1 || i === 2 ? 4 : 0)}" width="22" height="${50 + (i === 1 || i === 2 ? 4 : 0)}" rx="11" fill="${skin}" stroke="${line}" stroke-width="5"/>`).join('')}
   <path d="M10 84c0-12 10-18 22-16l34 6c9 2 9 15 0 17l-36 6c-12 2-20-3-20-13z" fill="${skin}" stroke="${line}" stroke-width="5" stroke-linejoin="round"/>
   ${[0, 1, 2, 3].map(i => `<path d="M${22 + i * 22} 128h10" stroke="${line}" stroke-width="3" stroke-linecap="round" opacity=".45"/>`).join('')}
  </svg>`;
}
const STAR = '<svg viewBox="0 0 40 40"><path d="M20 1l5.6 12.6L39 15l-10 9.4L31.8 38 20 31.2 8.2 38 11 24.4 1 15l13.4-1.4z" fill="currentColor" stroke="#3b2416" stroke-width="2.4" stroke-linejoin="round"/></svg>';
function burst(n, r1, r2, fill) {
  let d = ''; for (let i = 0; i < n * 2; i++) { const a = Math.PI * i / n, r = i % 2 ? r1 * (0.55 + Math.random() * 0.25) : r2 * (0.8 + Math.random() * 0.2); d += `${i ? 'L' : 'M'}${(100 + r * Math.cos(a)).toFixed(1)} ${(100 + r * Math.sin(a)).toFixed(1)}`; }
  return `<svg viewBox="0 0 200 200"><path d="${d}Z" fill="${fill}" stroke="#3b2416" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
}

let busy = Promise.resolve();
/** Animation plein écran : kind = 'coinche' | 'surcoinche'. Se met en file si deux arrivent ensemble. Renvoie une promesse (fin). */
export function slam(kind, who, on = true) {
  const run = () => new Promise(res => {
    const sur = kind === 'surcoinche';
    if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const e = document.createElement('div'); e.className = 'banner'; e.textContent = sur ? 'Surcoinche !' : 'Coinche !'; document.body.appendChild(e);
      buzz(40); setTimeout(() => { e.remove(); res(); }, 1300); return;
    }
    const o = document.createElement('div'); o.className = `slam${sur ? ' sur' : ''}`;
    const fists = sur ? `<div class="fist f1">${fistSVG('#f6c89f', '#3b2416', '#c62828')}</div><div class="fist f2">${fistSVG('#e9b07e', '#3b2416', '#c62828')}</div>` : `<div class="fist f1">${fistSVG()}</div>`;
    o.innerHTML = `<div class=flash></div><div class=ring></div><div class=burst>${burst(sur ? 18 : 14, 60, 98, sur ? '#ffcf3a' : '#fff36b')}</div><div class="burst b2">${burst(12, 40, 70, sur ? '#ff6a2b' : '#ffb03a')}</div>
      <div class=cracks><svg viewBox="0 0 200 120"><path d="M100 60l-30-14-22 6-26-16M100 60l34-18 20 8 30-20M100 60l-12 26-24 8M100 60l18 24 30 4M100 60l-46 4-20 18M100 60l52 2 22 16" fill="none" stroke="#2a1a10" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      ${fists}<div class=stars></div>
      <div class=kw><b>${sur ? 'SURCOINCHE&nbsp;!!' : 'COINCHE&nbsp;!'}</b>${who ? `<span>${who}</span>` : ''}</div>`;
    document.body.appendChild(o);
    const hit = (t, big) => setTimeout(() => {
      o.classList.add(big ? 'hit2' : 'hit');
      const st = o.querySelector('.stars'), n = big ? 16 : 12;
      for (let i = 0; i < n; i++) {
        const s = document.createElement('i'), a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 170;
        s.innerHTML = STAR; s.style.setProperty('--dx', `${Math.cos(a) * d}px`); s.style.setProperty('--dy', `${Math.sin(a) * d * 0.8 - 40}px`);
        s.style.setProperty('--r', `${(Math.random() * 2 - 1) * 540}deg`); s.style.setProperty('--s', (0.5 + Math.random() * 0.9).toFixed(2));
        s.style.color = ['#ffe14d', '#fff', '#ffb02e', sur ? '#ff5a3c' : '#9be7ff'][i % 4]; s.style.animationDelay = `${Math.random() * 60}ms`; st.appendChild(s);
      }
      const g = document.getElementById('game'); if (g) { g.classList.remove('shake', 'shake2'); void g.offsetWidth; g.classList.add(big ? 'shake2' : 'shake'); setTimeout(() => g.classList.remove('shake', 'shake2'), 600); }
      buzz(big ? [90, 40, 140] : [70, 30, 50]);
    }, t);
    hit(360, false); if (sur) hit(760, true);
    setTimeout(() => { o.remove(); res(); }, sur ? 2100 : 1650);
  });
  busy = busy.then(run, run); return busy;
}
