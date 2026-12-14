// Simply Play Cards — mode sans Internet (appli Android) et utilitaires communs aux deux versions.
// Dans l'appli, le téléphone hôte fait serveur (même API que le site PHP) sur son Wi-Fi local ; les invités jouent dans leur navigateur.
import { api, errMsg, entry } from './store.js';
import { toast, sheet, closeSheet, esc, $ } from './util.js';
import { qrSvg } from './qr.js';

export const OFF = { on: false, app: false, info: null };
const isLoop = () => /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
export async function detect() {
  try { const h = await api('GET', '/health'); OFF.on = !!h.offline; } catch (e) { OFF.on = false; }
  OFF.app = OFF.on && (isLoop() || !!window.SPCApp);
  if (OFF.app) await refreshInfo();
  document.documentElement.classList.toggle('offline', OFF.on); window.SPC_OFF = OFF; return OFF;
}
export async function refreshInfo() { try { OFF.info = await api('GET', '/_local/info'); } catch (e) { OFF.info = null; } return OFF.info; }
/* adresse à donner aux autres téléphones : celle du Wi-Fi local quand on est l'hôte dans l'appli */
export function base() {
  if (OFF.app && OFF.info && OFF.info.ips && OFF.info.ips.length) return `http://${OFF.info.ips[0]}:${OFF.info.port}`;
  return location.origin;
}
/* copier : le presse-papiers moderne n'existe qu'en HTTPS ; sur le Wi-Fi local (HTTP) on passe par l'ancienne méthode */
export async function copyText(t, okMsg) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); toast(okMsg || 'Copié'); return true; } } catch (e) {}
  try { const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); if (ok) { toast(okMsg || 'Copié'); return true; } } catch (e) {}
  toast(t, 7000); return false;
}
export function shareText(title, text, url) {
  if (window.SPCApp && SPCApp.share) { SPCApp.share(title || '', text || '', url || ''); return; }
  if (navigator.share) { navigator.share({ title, text, url }).catch(() => {}); return; }
  copyText(url || text, 'Lien copié');
}
export const canPrint = () => !!(window.SPCApp && SPCApp.print) || !OFF.on;
export function doPrint() { if (window.SPCApp && SPCApp.print) SPCApp.print(); else window.print(); }
export function openExternal(url) { if (window.SPCApp && SPCApp.openExternal) SPCApp.openExternal(url); else location.href = url; }

/* ---------- carte de l'accueil : mode de l'appli (sans Internet / en ligne) ---------- */
const inApp = () => !!(window.SPCApp && SPCApp.setMode);
export function homeCard() {
  if (!OFF.on) return inApp() ? `<div class="c offc modec"><div class=row style="flex-wrap:nowrap;align-items:center"><div style="flex:1"><b>Mode en ligne</b><div class=m>Parties sur le site, avec Internet.</div></div><button class="b s" data-a="modelocal">Mode sans Internet</button></div></div>` : '';
  if (!OFF.app) return `<div class="c offc"><h2>Partie sur le Wi-Fi local</h2><div class=m>Tu es connecté au téléphone hôte, sans Internet. Garde cette page ouverte pendant la partie ; si elle passe en ligne, tu recevras ton lien.</div></div>`;
  const i = OFF.info || {}, hs = i.hotspot || {}, ips = i.ips || [];
  const wifiQR = hs.on && hs.ssid ? `WIFI:T:WPA;S:${hs.ssid.replace(/([\;,:"])/g, '\\$1')};P:${(hs.pass || '').replace(/([\;,:"])/g, '\\$1')};;` : '';
  return `<div class="c offc"><div class=row style="flex-wrap:nowrap;align-items:center"><h2 style="flex:1;margin:0">Mode sans Internet</h2>${inApp() ? '<button class="b s" data-a="modeweb">Mode en ligne</button>' : ''}</div>
   <div class=m style="margin-top:4px">Ce téléphone sert la partie. Les autres joueurs rejoignent son Wi-Fi, puis scannent le QR code d’invitation de la partie : rien à installer, iPhone compris.</div>
   ${hs.on ? `<div class=wifi><div class=qr>${qrSvg(wifiQR, 150, '#14301f', 'QR code du Wi-Fi')}</div><div><b>1. Rejoindre le Wi-Fi</b><div class=m>Réseau <b>${esc(hs.ssid)}</b><br>Mot de passe <b>${esc(hs.pass || '')}</b></div><button class="b s" data-a="hsoff" style="margin-top:6px">Arrêter le Wi-Fi local</button></div></div>`
      : `<div class=row style="margin-top:8px"><button class="b p" data-a="hson">Créer le Wi-Fi local</button><button class="b s" data-a="hsset">Point d’accès du téléphone…</button></div>${hs.starting ? '<div class=m style="margin-top:6px">Création en cours…</div>' : ''}${hs.err ? `<div class="m neg" style="margin-top:6px">${esc(hs.err)}</div>` : ''}`}
   <div class=m style="margin-top:8px">${ips.length ? `<b>2.</b> Puis scanner le QR code d’invitation de la partie (icône en haut à droite d’une partie). Adresse du jeu : <b>${esc(base())}</b>` : 'Aucun réseau Wi-Fi pour l’instant : crée le Wi-Fi local ou active le point d’accès du téléphone.'}</div>
   <div class=m style="margin-top:8px">${i.internet ? 'Internet disponible : les parties que tu demandes à transférer partent en ligne.' : 'Pas d’Internet : les transferts demandés partiront dès son retour.'}</div></div>`;
}
export async function homeClick(a) {
  if (a === 'hson') { if (window.SPCApp && SPCApp.hotspot) { toast('Création du Wi-Fi local…'); SPCApp.hotspot(true); } return true; }
  if (a === 'hsoff') { if (window.SPCApp && SPCApp.hotspot) SPCApp.hotspot(false); await new Promise(r => setTimeout(r, 400)); await refreshInfo(); return true; }
  if (a === 'hsset') { if (window.SPCApp && SPCApp.hotspotSettings) SPCApp.hotspotSettings(); return true; }
  return false;
}
export function modeClick(a) {
  if (a === 'modelocal' && inApp()) { SPCApp.setMode('local'); return true; }
  if (a === 'modeweb' && inApp()) { SPCApp.setMode('web'); return true; }
  return false;
}

/* ---------- transfert d'une partie vers le site en ligne ---------- */
export async function syncStatus(gid) { try { const r = await api('GET', '/_local/syncs'); return (r.syncs || []).find(x => x.gid === gid) || null; } catch (e) { return null; } }
export async function askSync(gid, title) {
  try { const r = await api('POST', '/_local/sync', { gid }); showSync(r, title); } catch (e) { toast(errMsg(e)); }
}
export function showSync(s, title) {
  if (!s) return;
  const e = entry(s.gid); if (s.links) s.links.forEach(l => { l.me = !!(e && e.mid === l.mid); });
  if (s.status !== 'done') { sheet(`<h2>Transfert en ligne</h2><p class=m>${s.status === 'error' ? `Échec : ${esc(s.err || '')}. Nouvel essai automatique.` : 'Demande enregistrée : la partie sera transférée dès qu’Internet sera disponible. Elle continuera alors sur le site, et chaque joueur recevra son lien.'}</p><button class="b w" data-a="shx">Fermer</button>`); return; }
  sheet(`<h2>${s.local ? 'Liens des joueurs' : esc(title || 'Partie') + ' continue en ligne'}</h2><div class=m>${s.local ? 'Chaque joueur, connecté au Wi-Fi de ce téléphone, scanne son QR code pour retrouver sa place.' : 'Chaque joueur ouvre son lien personnel (à scanner ou à envoyer). Les liens restent disponibles ici.'}</div>
   ${(s.links || []).map((l, i) => `<div class="c lnkc"><div class=row style="flex-wrap:nowrap"><div class=qr>${qrSvg(l.url, 120, '#14301f', 'Lien de ' + l.name)}</div><div style="flex:1;min-width:0"><b>${esc(l.name)}</b>${l.me ? ' <span class=m>(toi)</span>' : ''}<div class="m lnkt">${esc(l.url)}</div>
    <div class=row style="margin-top:6px"><button class="b s" data-a="slcopy" data-i="${i}">Copier</button><button class="b s" data-a="slshare" data-i="${i}">Envoyer</button>${l.me ? `<button class="b s p" data-a="slopen" data-i="${i}">Ouvrir</button>` : ''}</div></div></div></div>`).join('')}
   <button class="b w" data-a="shx">Fermer</button>`);
  showSync.cur = s;
}
export function syncClick(a, b) {
  const s = showSync.cur; if (!s || !s.links) return false; const l = s.links[+b.dataset.i]; if (!l) return false;
  if (a === 'slcopy') { copyText(l.url, 'Lien copié'); return true; }
  if (a === 'slshare') { shareText('Simply Play Cards', `${l.name}, voici ton lien pour continuer la partie en ligne :`, l.url); return true; }
  if (a === 'slopen') { openExternal(l.url); return true; }
  return false;
}
/* chez les invités : la partie a été transférée, voici le lien personnel */
export function movedSheet(m) {
  if (m.where === 'local') { sheet(`<h2>La partie continue sans Internet</h2><p class=m>L’organisateur l’a emportée sur son téléphone (Wi-Fi local). Le moment venu : rejoins son Wi-Fi, puis scanne ton QR code sur son téléphone (onglet Joueurs › Liens des joueurs).</p>${m.url ? `<div class=qrbox>${qrSvg(m.url, 220, '#14301f', 'Ton lien local')}</div><div class="m lnkt" style="text-align:center">${esc(m.url)}</div><button class="b w" id=mvcopy>Copier ce lien</button>` : ''}<button class="b p w" data-a="home">Retour à l’accueil</button>`, { lock: true }); const c = $('#mvcopy'); if (c) c.onclick = () => copyText(m.url, 'Lien copié'); return; }
  sheet(`<h2>La partie continue en ligne</h2><p class=m>Elle a été transférée sur le site. Quand tu retrouves Internet, ouvre ton lien personnel (garde-le : copie-le ou fais-en une capture d’écran).</p>
   <div class=qrbox>${qrSvg(m.url, 260, '#14301f', 'Ton lien personnel')}</div><div class="m lnkt" style="text-align:center">${esc(m.url)}</div>
   <button class="b p w" id=mvcopy>Copier mon lien</button><a class="b w" href="${esc(m.url)}" rel="noopener">Ouvrir (avec Internet)</a><button class="b w" data-a="home">Retour à l’accueil</button>`, { lock: true });
  $('#mvcopy').onclick = () => copyText(m.url, 'Lien copié');
}

/* partie arrivée du site sur ce téléphone : liens locaux des joueurs (avec l'adresse Wi-Fi du moment) */
export async function localLinks(gid, title) {
  try { const r = await api('GET', '/_local/links?gid=' + encodeURIComponent(gid)); await refreshInfo();
    const b = base(); showSync({ gid, status: 'done', local: true, links: (r.links || []).map(l => ({ mid: l.mid, name: l.name, url: `${b}/#/c/${gid}/${l.mid}/${l.token}` })) }, title);
  } catch (e) { toast(errMsg(e)); }
}
