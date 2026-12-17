// Simply Play Cards — mode sans Internet (appli Android) et utilitaires communs aux deux versions.
// Dans l'appli, le téléphone hôte fait serveur (même API que le site PHP) sur son Wi-Fi local ; les invités jouent dans leur navigateur.
import { api, errMsg, entry, saveGL } from './store.js';
import { toast, sheet, closeSheet, esc, $, icon, IC } from './util.js';
import { qrSvg } from './qr.js';

export const OFF = { on: false, app: false, info: null };
const isLoop = () => /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
export async function detect() {
  try { const h = await api('GET', '/health'); OFF.on = !!h.offline; OFF.online = h.online || ''; OFF.tls = h.tls | 0; } catch (e) { OFF.on = false; }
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

/* ---------- appli Android : deux vues ouvertes en même temps (en ligne / sans Internet), bascule instantanée ---------- */
/* invité : navigateur sur le Wi-Fi du téléphone hôte, sans l'appli → une seule partie, pas d'organisation */
export const isGuest = () => OFF.on && !OFF.app;
export const inApp = () => !!(window.SPCApp && (SPCApp.show || SPCApp.setMode));
export const appNew = () => !!(window.SPCApp && SPCApp.show);
/* aller dans l'autre vue de l'appli : 'web' (parties en ligne) ou 'local' (parties sans Internet) */
export function appGo(mode, hash) { if (appNew()) SPCApp.show(mode, hash || ''); else if (window.SPCApp && SPCApp.setMode) SPCApp.setMode(mode); }
export function appInternet() { try { return window.SPCApp && SPCApp.internet ? !!SPCApp.internet() : navigator.onLine; } catch (e) { return true; } }
export function wifiCount() {
  if (OFF.app) return (OFF.info && OFF.info.count) | 0;
  try { return window.SPCApp && SPCApp.wifiCount ? SPCApp.wifiCount() : 0; } catch (e) { return 0; }
}
/* onglet Wi-Fi (vue sans Internet de l'appli) : QR du réseau, appareils connectés */
export function wifiH() {
  const i = OFF.info || {}, hs = i.hotspot || {}, ips = i.ips || [], cl = i.clients || [];
  const wq = hs.on && hs.ssid ? `WIFI:T:WPA;S:${hs.ssid.replace(/([\;,:"])/g, '\\$1')};P:${(hs.pass || '').replace(/([\;,:"])/g, '\\$1')};;` : '';
  return `<div class="c wifiq">${hs.on ? `<div class=qr>${qrSvg(wq, 210, '#14301f', 'QR code du Wi-Fi local')}</div><h2>Rejoindre le Wi-Fi de ce téléphone</h2><div class=m>Réseau <b>${esc(hs.ssid || '')}</b> · mot de passe <b>${esc(hs.pass || '')}</b></div>
      <div class=m style="margin-top:6px">Scanne ce QR code avec l’appareil photo, puis le QR code d’invitation de la partie.</div>
      <div class=row style="justify-content:center;margin-top:10px"><button class="b s" data-a="hsoff">Arrêter le Wi-Fi</button><button class="b s" data-a="hsset">Point d’accès du téléphone…</button></div>`
    : `<h2>Partager le réseau de ce téléphone</h2><div class=m>Crée un Wi-Fi local (sans Internet) : les autres joueurs le rejoignent avec un QR code, puis jouent dans leur navigateur, iPhone compris.</div>
      <div class=row style="justify-content:center;margin-top:10px"><button class="b p" data-a="hson">Créer le Wi-Fi local</button><button class="b s" data-a="hsset">Point d’accès du téléphone…</button></div>
      ${hs.starting ? '<div class=m style="margin-top:6px">Création en cours…</div>' : ''}${hs.err ? `<div class="m neg" style="margin-top:6px">${esc(hs.err)}</div>` : ''}`}
    <div class=m style="margin-top:10px">${ips.length ? `Adresse du jeu sur le réseau : <b>${esc(base())}</b>` : 'Aucun réseau Wi-Fi pour l’instant : crée le Wi-Fi local ou active le point d’accès du téléphone.'}</div></div>
   <div class=c><h2>Connectés <span class=cnt>${cl.length || 1}</span></h2>
    ${(cl.length ? cl : [{ me: true, names: [] }]).map(c => `<div class=who><div class=av>${icon(c.me ? IC.phonedev : IC.wifi, 22)}</div><div class=nm><b>${c.me ? 'Ce téléphone' : esc(c.names.length ? c.names.join(', ') : 'Appareil')}</b><span class=m>${c.me ? 'hôte' : esc(c.ip || '')} · <span class=pos>connecté</span></span></div></div>`).join('')}
    <div class=m style="margin-top:6px">Le chiffre sur l’onglet compte les appareils qui jouent sur ce téléphone, toi compris.</div></div>
   <div class=m style="text-align:center">${i.internet ? 'Internet disponible.' : 'Pas d’Internet : les transferts demandés partiront dès son retour.'}</div>`;
}
export async function homeClick(a) {
  if (a === 'hson') { if (window.SPCApp && SPCApp.hotspot) { toast('Création du Wi-Fi local…'); SPCApp.hotspot(true); } return true; }
  if (a === 'hsoff') { if (window.SPCApp && SPCApp.hotspot) SPCApp.hotspot(false); await new Promise(r => setTimeout(r, 400)); await refreshInfo(); return true; }
  if (a === 'hsset') { if (window.SPCApp && SPCApp.hotspotSettings) SPCApp.hotspotSettings(); return true; }
  return false;
}
export function modeClick(a) {
  if (a === 'modelocal' && inApp()) { appGo('local', '#/local'); return true; }
  if (a === 'modeweb' && inApp()) { appGo('web', '#/'); return true; }
  return false;
}
/* ---------- pop-up de transfert au milieu de l'écran, avec les étapes ---------- */
export const STEPS_UP = ['Vérification de la connexion à Internet', 'Envoi des joueurs, des scores et de la manche en cours', 'Création des liens des joueurs sur le site', 'Arrêt de la partie sur ce téléphone'];
export const STEPS_DOWN = ['Récupération de la partie sur le site', 'Installation sur ce téléphone', 'Création des liens des joueurs', 'Arrêt de la partie en ligne'];
export function xferPopup(up, title, note) {
  document.querySelectorAll('.xfer').forEach(x => x.remove());
  const steps = up ? STEPS_UP : STEPS_DOWN, p = document.createElement('div'); p.className = 'xfer';
  p.innerHTML = `<div class=xfc role=dialog aria-modal=true aria-live=polite><div class=gpt>${up ? 'Passage en ligne' : 'Passage sans Internet'}</div><div class=m>${esc(title || 'Partie')}${note ? ' — ' + note : ''}</div>
    <div class=xbar><i></i></div><ol class=xsteps>${steps.map(x => `<li>${x}</li>`).join('')}</ol><div class=xwait hidden></div><div class=xend hidden></div></div>`;
  document.body.appendChild(p);
  const lis = p.querySelectorAll('li'), bar = p.querySelector('.xbar i');
  const ctl = {
    el: p,
    step(k) { lis.forEach((li, i) => { li.className = i < k ? 'ok' : i === k ? 'cur' : ''; }); bar.style.width = `${Math.round(Math.min(k, steps.length) / steps.length * 100)}%`; },
    wait(msg) { const w = p.querySelector('.xwait'); w.hidden = !msg; w.innerHTML = msg ? `<div class=m>${msg}</div><div class=acts style="margin-top:10px"><button class="b w" data-a="xclose">Fermer (le transfert continue)</button></div>` : ''; },
    done(html) { ctl.step(steps.length); ctl.wait(''); const e = p.querySelector('.xend'); e.hidden = false; e.innerHTML = html; },
    fail(msg) { ctl.wait(''); const e = p.querySelector('.xend'); e.hidden = false; e.innerHTML = `<b class=neg>Le transfert n’a pas pu se faire</b><div class=m>${esc(msg || '')}</div><div class=acts><button class="b w" data-a="xclose">Fermer</button></div>`; lis.forEach(li => { if (li.className === 'cur') li.className = 'ko'; }); },
    close() { p.remove(); },
  };
  ctl.step(0); return ctl;
}
/* sans Internet → en ligne (vue locale de l'appli) : la demande attend Internet si besoin ; on suit son avancement */
export async function xferUp(gid, title) {
  const x = xferPopup(true, title); let st;
  try { st = await api('POST', '/_local/sync', { gid }); } catch (e) { x.fail(errMsg(e)); return; }
  for (let n = 0; n < 900 && document.body.contains(x.el); n++) {
    if (st.status === 'done') { x.done(`<b class=pos>La partie continue en ligne</b><div class=m>Chaque joueur reçoit son lien personnel. Elle est maintenant dans tes parties en ligne.</div><div class=acts><button class=b data-a="xlinks" data-g="${esc(gid)}">Liens des joueurs</button><button class="b p" data-a="xopenweb" data-g="${esc(gid)}">Ouvrir en ligne</button></div><button class="b w" data-a="xclose" style="margin-top:8px">Fermer</button>`); pushOnline(st); return; }
    if (st.status === 'error' && st.err) x.wait(`Nouvel essai bientôt : ${esc(st.err)}`);
    if (st.status === 'pending') { const net = OFF.info && OFF.info.internet; x.step(net ? 1 : 0); x.wait(net ? '' : 'Pas d’Internet pour l’instant : le transfert partira tout seul dès son retour.'); }
    if (st.status === 'sending') { x.step(1); x.wait(''); setTimeout(() => { if (st.status === 'sending') x.step(2); }, 700); }
    await new Promise(r => setTimeout(r, 900));
    try { st = (await syncStatus(gid)) || st; if (n % 5 === 0) await refreshInfo(); } catch (e) {}
  }
}
/* une partie passée en ligne apparaît dans la vue en ligne de l'appli (une seule fois) */
export function pushOnline(st) {
  if (!st || st.status !== 'done' || !appNew() || !SPCApp.addOnline) return;
  const e = entry(st.gid); const l = (st.links || []).find(y => e && y.mid === e.mid); if (!l || (e && e.pushed)) return;
  try { SPCApp.addOnline(l.url, st.title || (e && e.title) || 'Partie'); if (e) { e.pushed = 1; e.moved = l.url; saveGL(); } } catch (x) {}
}
/* en ligne → sans Internet (vue en ligne de l'appli) : l'appli fait le travail et donne l'avancement via SPC_xfer */
let xDown = null;
export function xferDown(e, title) {
  xDown = xferPopup(false, title);
  try { SPCApp.toLocal(JSON.stringify({ gid: e.gid, mid: e.mid, token: e.token, title })); } catch (x) { xDown.fail('Mets l’appli à jour.'); }
}
window.SPC_xfer = s => {
  if (!xDown || !document.body.contains(xDown.el)) xDown = xferPopup(false, s.title || '');
  if (s.err) { xDown.fail(s.err); return; }
  if (s.done) { xDown.done(`<b class=pos>La partie continue sans Internet</b><div class=m>Elle est maintenant dans tes parties sans Internet. Crée le Wi-Fi local : les autres joueurs le rejoignent, puis scannent leur QR code (Réglages › Liens des joueurs).</div><div class=acts><button class=b data-a="xclose">Fermer</button><button class="b p" data-a="xopenlocal" data-g="${esc(s.gid || '')}">Ouvrir sans Internet</button></div>`); return; }
  xDown.step(s.step | 0);
};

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
