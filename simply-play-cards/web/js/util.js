// Simply Play Cards — utilitaires partagés : DOM, cartes, avatars, dos de cartes, fenêtres, messages.
export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const RN = n => Math.random() * n | 0;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- cartes ---------- */
export const VS = '︎', SUITS = ['S', 'H', 'D', 'C'], RK = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'], SYM = { S: '♠', H: '♥', D: '♦', C: '♣' }, FIG = { J: 'V', Q: 'D', K: 'R' };
export const sOf = c => SUITS[c >> 3], rOf = c => RK[c & 7], isRed = s => s === 'H' || s === 'D';
export const SUITN = { S: 'Pique', H: 'Cœur', D: 'Carreau', C: 'Trèfle', SA: 'Sans atout', TA: 'Tout atout' };
export function cardHTML(c) {
  const s = sOf(c), r = rOf(c), f = FIG[r], k = f || r, sy = SYM[s] + VS;
  return `<div class="card${isRed(s) ? ' r' : ''}${f ? ' fig' : ''}"><div class=k>${k}<b>${sy}</b></div><div class="k k2">${k}<b>${sy}</b></div><div class=ce>${f ? `${f}<small>${sy}</small>` : sy}</div></div>`;
}
export const suitH = s => s === 'SA' ? 'Sans atout' : s === 'TA' ? 'Tout atout' : `<span class="sy${isRed(s) ? ' red' : ''}">${SYM[s]}${VS}</span>`;
export const suitT = s => s === 'SA' ? 'SA' : s === 'TA' ? 'TA' : SYM[s] + VS;
export const bidH = (v, s) => `${v === 250 ? 'Capot' : v} ${suitH(s)}`;
export const bidT = (v, s) => `${v === 250 ? 'Capot' : v} ${suitT(s)}`;
export const mult = b => b && b.surcoinched ? ' ×4' : b && b.coinched ? ' ×2' : '';

/* ---------- avatars : personnages originaux ---------- */
const PAL = [['#3fae6a', '#1f6b3b'], ['#4a90d0', '#24588a'], ['#e58566', '#b3553c'], ['#ecc15a', '#a87b16'], ['#9b7bd0', '#62449a'], ['#52bdb0', '#2d7f76']];
export function avatarSVG(k, ci, ai) {
  const [c, d] = PAL[ci % 6], K = '#14301f', st = `stroke="${K}" stroke-width="2.2" stroke-linejoin="round"`;
  const top = [`<path d="M18 26 L20 11 L27 20 L32 7 L37 20 L44 11 L46 26Z" fill="${d}" ${st}/>`,
    `<circle cx="15" cy="23" r="7.5" fill="${c}" ${st}/><circle cx="49" cy="23" r="7.5" fill="${c}" ${st}/><circle cx="15" cy="23" r="3.2" fill="${d}"/><circle cx="49" cy="23" r="3.2" fill="${d}"/>`,
    `<path d="M30 18 C24 6 40 4 38 13 C37 17 31 15 33 12" fill="none" ${st}/>`,
    `<path d="M15 30 L14 11 L28 20Z" fill="${c}" ${st}/><path d="M49 30 L50 11 L36 20Z" fill="${c}" ${st}/>`][k % 4];
  const mouth = [`<path d="M25 45 Q32 52 39 45 Z" fill="#8a2a33" ${st} stroke-width="2"/>`, `<path d="M26 46 Q32 51 38 46" fill="none" ${st} stroke-width="2" stroke-linecap="round"/>`,
    `<path d="M27 47 H37" fill="none" ${st} stroke-width="2" stroke-linecap="round"/>`, `<path d="M28 46 Q32 50 36 46 Q32 48 28 46Z" fill="#8a2a33" ${st} stroke-width="2"/>`][k % 4];
  const ant = ai ? `<line x1="32" y1="17" x2="32" y2="6" stroke="${K}" stroke-width="2.2"/><circle cx="32" cy="6" r="3.8" fill="#d8e84a" ${st} stroke-width="2"/>` : '';
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="${c}" opacity=".18"/>${top}${ant}<circle cx="32" cy="38" r="19" fill="${c}" ${st}/><ellipse cx="25" cy="36" rx="5" ry="6" fill="#fff" ${st} stroke-width="2"/><ellipse cx="39" cy="36" rx="5" ry="6" fill="#fff" ${st} stroke-width="2"/><circle cx="26.3" cy="37" r="2.6" fill="${K}"/><circle cx="40.3" cy="37" r="2.6" fill="${K}"/><circle cx="20" cy="44" r="2.6" fill="#ff8aa8" opacity=".5"/><circle cx="44" cy="44" r="2.6" fill="#ff8aa8" opacity=".5"/>${mouth}</svg>`;
}
export const BANK = [[0, 0], [1, 1], [2, 2], [3, 3], [0, 4], [1, 5], [2, 0], [3, 1], [0, 2], [1, 3], [2, 4], [3, 5]];
/* av : 'b:3' (personnage n°3) ou une image data:… (photo recadrée) */
export function avHTML(av, ai) {
  if (Array.isArray(av)) return avatarSVG(av[0], av[1], true);
  const s = String(av || 'b:0');
  if (s.startsWith('data:image/')) return `<img src="${esc(s)}" alt="">`;
  const i = parseInt(s.slice(2), 10) || 0, b = BANK[i % BANK.length]; return avatarSVG(b[0], b[1], !!ai);
}

/* ---------- dos des cartes ---------- */
function bikeBack(c) {
  const v = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 144'><defs><pattern id='p' width='10' height='10' patternUnits='userSpaceOnUse' patternTransform='rotate(45)'><path d='M0 0H10M0 0V10' stroke='#fff' stroke-opacity='.4' stroke-width='.8' fill='none'/><circle cx='5' cy='5' r='1.3' fill='#fff' fill-opacity='.6'/></pattern></defs><rect width='100' height='144' fill='" + c + "'/><rect x='7' y='7' width='86' height='130' rx='4' fill='url(#p)' stroke='#fff' stroke-width='1.6'/><ellipse cx='50' cy='72' rx='30' ry='38' fill='" + c + "' stroke='#fff' stroke-width='2'/><circle cx='50' cy='72' r='21' fill='none' stroke='#fff' stroke-width='1.6'/><g stroke='#fff' stroke-width='1'><path d='M50 51V93M29 72H71M35 57L65 87M65 57L35 87'/></g><circle cx='50' cy='72' r='4' fill='#fff'/></svg>";
  return "url(\"data:image/svg+xml," + encodeURIComponent(v) + "\") center/100% 100%";
}
export const BACKS = [bikeBack('#1f6b3b'), bikeBack('#b3202f'), bikeBack('#1d4f9c'), 'repeating-linear-gradient(45deg,#7a1f2b 0 4px,#5e1520 4px 8px)', 'radial-gradient(circle,#2a4d8f 20%,#1c356a 21%) 0 0/10px 10px', 'repeating-linear-gradient(0deg,#1d1d1d 0 3px,#c9a24b 3px 4px)', 'conic-gradient(#0f6b5c 25%,#0b4a40 0 50%,#0f6b5c 0 75%,#0b4a40 0) 0 0/14px 14px'];
export function backCSS(b) { return b && b.custom ? `url("${b.custom}") center/cover` : (BACKS[(b && b.i) | 0] || BACKS[0]); }

/* ---------- messages, fenêtres ---------- */
let tt; export function toast(m, ms = 2600) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms); }
let onClose = null;
export function sheet(h, opts = {}) { const o = $('#ov'); $('#sh').innerHTML = h; o.classList.add('on'); o.classList.toggle('full', !!opts.full); $('#sh').scrollTop = 0; onClose = opts.onClose || null; S_lock = !!opts.lock; }
export function closeSheet() { const o = $('#ov'); if (!o.classList.contains('on')) return; o.classList.remove('on', 'full'); $('#sh').innerHTML = ''; const f = onClose; onClose = null; if (f) f(); }
export const sheetOpen = () => $('#ov').classList.contains('on');
let S_lock = false;
document.addEventListener('click', e => { if (e.target.id === 'ov' && !S_lock) closeSheet(); });
export function ask(title, text, okLabel, danger) {
  return new Promise(res => {
    sheet(`<h2>${esc(title)}</h2>${text ? `<p class=m>${text}</p>` : ''}<div class=acts><button class=b id=askno>Annuler</button><button class="b ${danger ? 'd' : 'p'}" id=askok>${esc(okLabel)}</button></div>`, { onClose: () => res(false) });
    $('#askno').onclick = () => closeSheet(); $('#askok').onclick = () => { onClose = null; closeSheet(); res(true); };
  });
}
export function buzz(ms) { try { if (window.SPC_PREFS && window.SPC_PREFS.vib === false) return; navigator.vibrate && navigator.vibrate(ms || 8); } catch (e) {} }
let AC; export function snap() { try { if (window.SPC_PREFS && window.SPC_PREFS.sound === false) return; AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') return; const n = AC.sampleRate * .04 | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; const s = AC.createBufferSource(), g = AC.createGain(); g.gain.value = .2; s.buffer = b; s.connect(g).connect(AC.destination); s.start(); } catch (e) {} }
document.addEventListener('pointerdown', () => { try { if (AC && AC.state === 'suspended') AC.resume(); else if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }, { once: false, passive: true });
export const fmtDate = ms => { if (!ms) return ''; const d = new Date(ms); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }); };
export const icon = (p, sz = 22) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
export const IC = {
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>', plus: '<path d="M12 5v14M5 12h14"/>', cards: '<rect x="3" y="4" width="10" height="14" rx="2"/><rect x="11" y="6" width="10" height="14" rx="2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>', scores: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c1-3.5 3.5-5 7-5s6 1.5 7 5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.4 2.2 4 5"/>', chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  sort: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>', undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', send: '<path d="M4 12l16-8-6 16-2-7z"/>', link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  dots: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>', robot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4M9 13h.01M15 13h.01"/>',
  qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><path d="M14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2h-2zM16 16h2v2h-2z"/>', printer: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>', up: '<path d="M6 15l6-6 6 6"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.5" r="1.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/>', pie: '<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', grid: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>', palette: '<path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>', chev: '<path d="M9 6l6 6-6 6"/>', save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
  play: '<path d="M5 3l14 9-14 9z"/>', expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', minimize: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>', phonedev: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  moon: '<path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z"/>', msg: '<path d="M4 5h16v11H8l-4 4z"/>', swap: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>', down: '<path d="M6 9l6 6 6-6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', micoff: '<path d="M9 9V6a3 3 0 0 1 6 0v5M15 14a3 3 0 0 1-6-1M5 11a7 7 0 0 0 11 5.6M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18"/>',
  cam: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>', camoff: '<path d="M3 6h9M16 10l5-3v10l-5-3M16 14v4H5a2 2 0 0 1-2-2V8M3 3l18 18"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>', phoneoff: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2M3 3l18 18"/>',
  rot: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>', rotr: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>', flip: '<path d="M12 3v18M8 7l-5 5 5 5M16 7l5 5-5 5"/>', zoomr: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4M8 11h6"/>',
};
/* 1.5 : remplace le contenu d'un bloc sans perdre ce qu'on est en train de taper (valeur, curseur, focus) */
export function setHTML(el, h) {
  if (!el || el.__h === h) return;
  const keep = [...el.querySelectorAll('input[id]:not([type=checkbox]):not([type=radio]):not([type=range]),textarea[id]')]
    .filter(i => i.value !== i.defaultValue || document.activeElement === i)
    .map(i => ({ id: i.id, v: i.value, f: document.activeElement === i, s: i.selectionStart, e: i.selectionEnd }));
  el.innerHTML = h; el.__h = h;
  for (const k of keep) { const n = el.querySelector('#' + CSS.escape(k.id)); if (!n) continue; n.value = k.v; if (k.f) { n.focus({ preventScroll: true }); try { n.setSelectionRange(k.s, k.e); } catch (e) {} } }
}
