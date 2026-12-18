// Simply Play Cards — accueil (mes parties), création, invitation, profil, compte. Routage par #/… comme Cuenta mi !.
import { $, $$, esc, sleep, toast, sheet, closeSheet, ask, avHTML, avatarSVG, BANK, BACKS, backCSS, fmtDate, icon, IC, setHTML } from './util.js';
import { P, saveP, myName, myAv, profBack, acctPseudo, GL, saveGL, entry, addGame, dropGame, api, errMsg, acct, vaultPull, vaultPush, vaultData, mergeVault, quickMsgs, QUICK0, applyTheme, SKINS, onlyGame } from './store.js';
import { localMockH, wifiMockH, mockClick } from './mock.js';
import { pickImage, editImage } from './editor.js';
import { OFF, isGuest, detect, wifiH, refreshInfo, homeClick, modeClick, syncClick, syncStatus, showSync, openExternal, inApp, appNew, appGo, appInternet, wifiCount, xferUp, xferDown } from './offline.js';
import { openGame, closeGame, current, gameClick, rulesForm, rulesTxt, setTab, scoreTiles } from './game.js';

let MINE = []; let homeTab = 'live'; let mineT = null;
const route = () => (location.hash || '#/').slice(1);

/* ================= routage ================= */
/* invité sans partie : on explique comment en rejoindre une */
function guestWaitScreen() {
  $('#home').innerHTML = (`<div class=hh><div><h1>Simply Play Cards</h1><small>Partie sans Internet</small></div></div>
  <div class=pad><div class=c><h2>Aucune partie en cours</h2><p class=m style="margin:0 0 10px">Pour rejoindre une partie, demande à l’organisateur de t’afficher le QR code d’invitation (onglet <b>Joueurs</b> de sa partie), puis scanne-le avec l’appareil photo de ton téléphone.</p>
  <p class=m style="margin:0">Tu es connecté au Wi-Fi de son téléphone : depuis ce navigateur, tu joues à une partie à la fois. Pour créer tes propres parties et garder ton historique, installe l’appli <b>Simply Play Cards</b> (Android) quand tu auras retrouvé Internet.</p></div></div>`); $("#home").__h = null;
}
function go() {
  const r = route(); closeSheet(); const xf = document.querySelector('.xfer'); if (xf) xf.remove();
  let m;
  /* invité sans l'appli : la partie, le lien de connexion et l'invitation, rien d'autre */
  if (isGuest() && !/^\/(g|c|j)\//.test(r)) { const l = GL.find(x => !x.quit && !x.arch); if (l) { location.replace('#/g/' + l.gid + '/jeu'); return; } closeGame(); $('#home').hidden = false; return guestWaitScreen(); }
  if ((m = r.match(/^\/g\/([a-z0-9]{6,16})(?:\/(\w+))?$/)) && isGuest() && entry(m[1])) {
    /* une seule partie à la fois : l'invité quitte proprement l'ancienne (sa place se libère pour l'organisateur) */
    GL.filter(x => x.gid !== m[1]).forEach(x => api('POST', `/g/${x.gid}/leave`, {}, x.token).catch(() => {}));
    onlyGame(m[1]);
  }
  if (m) { if (openGame(m[1], m[2])) return; toast('Cette partie n’est pas dans ta liste.'); location.hash = '#/'; return; }
  closeGame(); $('#home').hidden = false;
  if ((m = r.match(/^\/c\/([a-z0-9]{6,16})\/([a-z0-9]{6,16})\/([A-Za-z0-9_-]{20,})$/))) { if (!entry(m[1])) addGame({ gid: m[1], mid: m[2], token: m[3], title: 'Partie' }); history.replaceState(null, '', '#/g/' + m[1] + '/jeu'); toast('Partie ajoutée sur cet appareil'); return go(); }
  if ((m = r.match(/^\/j\/([a-z0-9]{6,16})$/))) return joinScreen(m[1]);
  if ((m = r.match(/^\/reset\/([A-Za-z0-9_-]{20,})$/))) return resetScreen(m[1]);
  if (r === '/encours' && appNew() && SPCApp.current) { location.replace(OFF.app ? '#/local' : '#/'); SPCApp.current(); return; }
  if (r === '/encours') { const l = lastGame(); if (l && entry(l)) { location.replace('#/g/' + l + '/jeu'); return; } toast('Aucune partie récente : crée-en une ou rejoins tes amis.'); location.replace('#/'); return; }
  if (r === '/nouvelle') return newScreen();
  if (r === '/local') return localScreen();
  if (r === '/wifi') return wifiScreen();
  if (r === '/compte') { location.replace('#/profil/compte'); return; }
  if (r === '/profil') return profileHome();
  if ((m = r.match(/^\/profil\/(\w+)$/))) return profilePage(m[1]);
  if (OFF.app) { location.replace('#/local'); return; }
  if (OFF.on) return guestOnlineScreen();
  homeScreen();
}
addEventListener('hashchange', go);

/* ================= coquille de l'accueil (comme Cuenta mi !) ================= */
/* onglets : dans l'appli, « En ligne » vit dans la vue du site, « Sans Internet » et « Wi-Fi » dans la vue du téléphone ; on bascule sans recharger */
const NAV = () => { const inWeb = appNew() && !OFF.on, inLoc = OFF.app && appNew();
  return [['#/', 'En ligne', IC.list, 'home', inLoc ? 'web:#/' : ''], ['#/encours', 'En cours', IC.cards, 'encours', ''], ['#/local', 'Sans Internet', IC.wifi, 'local', inWeb ? 'local:#/local' : ''], ['#/wifi', 'Wi-Fi', IC.qr, 'wifi', inWeb ? 'local:#/wifi' : '']]; };
function shell(title, body, navOn, sub, backTo) {
  clearInterval(mineT); applyTheme();
  const chip = navOn && navOn !== 'profil' ? `<a class=mechip href="#/profil" aria-label="Mon profil et mon compte">${avHTML(myAv())}<span>${esc(myName())}</span></a>` : '';
  $('#home').innerHTML = `<div class=hh>${navOn && navOn !== 'profil' ? '' : `<a class=ic href="${backTo || '#/'}" aria-label="Retour">${icon(IC.back, 24)}</a>`}<div style="flex:1;min-width:0"><h1>${title}</h1>${sub ? `<small>${sub}</small>` : ''}</div>${chip}</div><div class=pad id=hb>${body}</div>
  ${navOn ? `<nav class=bn aria-label="Navigation principale">${NAV().filter(x => x[3] !== 'wifi' || showWifiTab()).map(([h, l, ic, k, app]) => `<a href="${h}" class="${navOn === k ? 'on' : ''}"${app ? ` data-a="appgo" data-v="${app}"` : ''}>${icon(ic, 24)}<span>${l}</span>${k === 'wifi' && wifiCount() ? `<i class=bdg>${wifiCount()}</i>` : ''}</a>`).join('')}</nav>` : ''}`;
  $('#home').scrollTop = 0;
  if (navOn && (OFF.app || appNew())) { clearInterval(shell.bt); shell.bt = setInterval(async () => { if ($('#home').hidden) return; if (OFF.app) await refreshInfo(); badgeR(); }, 5000); }
}
/* nombre d'appareils sur l'onglet Wi-Fi : seulement quand il y a un Wi-Fi local ou des invités */
function badgeR() { const a = $$('.bn a').find(x => x.getAttribute('href') === '#/wifi'); if (!a) return; let b = a.querySelector('.bdg'); const n = wifiCount(); if (!n) { if (b) b.remove(); return; } if (!b) { b = document.createElement('i'); b.className = 'bdg'; a.appendChild(b); } b.textContent = n; }
/* l'onglet Wi-Fi n'existe que dans l'appli ; dans la version web il est montré en aperçu pour valider l'ergonomie */
const PREVIEW_APP = false;
const showWifiTab = () => OFF.app || OFF.on || inApp() || PREVIEW_APP;

/* ================= mes parties en ligne ================= */
async function refreshMine() {
  if (!GL.length) { MINE = []; return; }
  try { const r = await api('POST', '/mine', { tokens: GL.map(g => g.token) }); MINE = r.games.map(x => Object.assign({}, x, { e: GL[x.i] })); autoArchive();
    if (OFF.app && appNew() && SPCApp.addOnline) for (const x of MINE) if (x.moved && x.url && /^https?:\/\/[^/]+\/#\/c\//.test(x.url) && x.e && !x.e.pushed) { try { SPCApp.addOnline(x.url, x.title || 'Partie'); x.e.pushed = 1; saveGL(); } catch (e) {} } }
  catch (e) { if (!MINE.length) MINE = GL.map(g => ({ e: g, gid: g.gid, title: g.title, offline: true })); }
}
/* archivage automatique des parties terminées (réglage du profil) */
function autoArchive() {
  const d = (P.arch && P.arch.auto) | 0; if (!d) return; const lim = Date.now() - d * 86400000;
  for (const x of MINE) if (!x.gone && !x.archived && !x.deleted && x.pub && x.pub.phase === 'over' && (x.seen_at || 0) < lim) { x.archived = true; api('POST', `/g/${x.gid}/archive`, { on: true }, x.e.token).catch(() => {}); }
}
function gameCard(x) {
  const pub = x.pub || {}, me = x.seat != null ? x.seat & 1 : 0, sc = pub.scores || [0, 0];
  const st = x.moved ? '<span class="tag on">Transférée</span>' : x.deleted ? '<span class="tag neg">Supprimée</span>' : x.status === 'lobby' ? '<span class=tag>Salon</span>' : pub.phase === 'over' ? '<span class=tag>Terminée</span>' : x.myTurn ? '<span class="tag on">À toi de jouer</span>' : '<span class=tag>En cours</span>';
  return `<div class="c gcard"><a class=gl href="#/g/${esc(x.gid)}"><div class=row style="justify-content:space-between;flex-wrap:nowrap"><b class=gt>${esc(x.title || 'Partie')}</b>${st}</div>
    <div class=m>${(x.names || []).map(n => esc(n.n) + (n.ai ? ' (IA)' : '')).join(' · ')}</div>
    ${x.status === 'play' && x.pub ? `<div class=scr><span class=pos>Nous ${sc[me]}</span><span>Eux ${sc[1 - me]}</span><span class=m>/ ${x.target} · manche ${pub.round || 1}${x.match > 1 ? ` · partie n°${x.match}` : ''}</span></div>` : ''}</a>
    <button class=ic data-a="gmenu" data-g="${esc(x.gid)}" aria-label="Plus d’options">${icon(IC.dots)}</button></div>`;
}
function homeScreen() {
  const local = OFF.on, R = local ? '/local' : '/';
  shell(local ? 'Parties sans Internet' : 'Mes parties en ligne', '<div class=m style="padding:20px;text-align:center">Chargement…</div>', local ? 'local' : 'home', local ? 'Sur ce téléphone' : 'Coinche entre amis');
  const draw = () => {
    if (route() !== R && !(R === '/' && route() === '')) return;
    const gone = MINE.filter(x => x.gone), live = MINE.filter(x => !x.gone && !x.archived && !x.deleted && !x.moved), arch = MINE.filter(x => !x.gone && (x.archived || x.deleted || x.moved));
    const open = homeScreen.openArch ? ' open' : '';
    setHTML($('#hb'), `${local && !(OFF.info && OFF.info.hotspot && OFF.info.hotspot.on) && !(OFF.info && (OFF.info.ips || []).length) ? `<div class="c offc"><b>Pas encore de réseau pour les autres joueurs</b><div class=m>Crée le Wi-Fi local dans l’onglet Wi-Fi : tes amis le rejoignent avec un QR code.</div><a class="b s p" href="#/wifi" style="margin-top:8px">Onglet Wi-Fi</a></div>` : ''}${live.length ? live.map(gameCard).join('') : `<div class="c empty"><div class=m>${local ? 'Aucune partie sur ce téléphone. Crée une partie : tes amis la rejoignent par le Wi-Fi local, sans Internet.' : 'Aucune partie en cours. Crée une partie et invite tes amis, ou joue contre 3 IA.'}</div></div>`}
      ${arch.length ? `<details class=archs${open}><summary>Archivées et transférées (${arch.length})</summary>${arch.map(gameCard).join('')}</details>` : ''}
      ${gone.length ? `<div class=m style="text-align:center;margin-top:8px">${gone.length} partie(s) n’existe(nt) plus. <button class=lnk data-a="cleangone">Les retirer</button></div>` : ''}
      <div class=fabs><a class="b p fabb" href="#/nouvelle">${icon(IC.plus)}<span>Nouvelle partie</span></a><button class="b fabb" data-a="joincode">${icon(IC.link)}<span>Rejoindre</span></button></div>`);
    const d = $('#hb details'); if (d) d.ontoggle = () => { homeScreen.openArch = d.open; };
  };
  refreshMine().then(draw); if (MINE.length) draw();
  mineT = setInterval(() => { if (!document.hidden && (route() === R || (R === '/' && route() === ''))) refreshMine().then(draw); }, local ? 6000 : 15000);
}
/* onglet « Sans Internet » : dans l'appli, les parties du téléphone ; sur le web, la présentation de l'appli + maquette */
function localScreen() {
  if (OFF.on) return homeScreen();
  if (appNew()) { location.replace('#/'); appGo('local', '#/local'); return; }
  shell('Sans Internet', localMockH(), 'local', 'Avec l’appli Android');
}
function wifiScreen() {
  if (OFF.app) {
    shell('Wi-Fi local', wifiH(), 'wifi', 'Partager le réseau de ce téléphone');
    mineT = setInterval(() => { if (route() !== '/wifi') return; refreshInfo().then(() => { setHTML($('#hb'), wifiH()); const b = $('.bn .bdg'); if (b) b.textContent = wifiCount(); }); }, 4000);
    return;
  }
  if (appNew()) { location.replace('#/'); appGo('local', '#/wifi'); return; }
  if (OFF.on) { shell('Wi-Fi local', guestWifiH(), 'wifi', 'Avec l’appli Android'); return; }
  shell('Wi-Fi local', wifiMockH(), 'wifi', 'Partager le réseau de ce téléphone');
}
/* invité sur le Wi-Fi du téléphone hôte (navigateur, sans Internet) */
function guestOnlineScreen() {
  const u = (OFF.online || 'https://simply-play-cards.letusgeek.com').replace(/\/+$/, '');
  shell('Parties en ligne', `<div class="c empty"><h2>Pas d’Internet ici</h2><div class=m>Tu joues sur le Wi-Fi d’un téléphone, sans Internet. Tes parties en ligne seront accessibles dès que tu retrouveras Internet, sur :</div>
    <div style="margin:10px 0"><a class="b p" href="${esc(u)}/" rel=noopener>${esc(u.replace(/^https?:\/\//, ''))}</a></div>
    <div class=m>Les parties de ce téléphone sont dans l’onglet <a href="#/local">Sans Internet</a>.</div></div>`, 'home', 'Sur le site');
}
function guestWifiH() {
  return `<div class="c empty"><h2>Partage ton propre Wi-Fi</h2><div class=m>Avec l’appli Android Simply Play Cards, ton téléphone peut lui aussi créer un Wi-Fi local, afficher le QR code pour tes amis et voir qui est connecté. Tu pourras la télécharger quand tu retrouveras Internet.</div>
    <div style="margin-top:10px"><a class="b p" href="https://github.com/NichoZeGeek/jeu2cartes/releases" rel=noopener>${icon(IC.play, 18)} L’appli Android</a></div></div>`;
}
/* « … » d'une partie : archiver, renommer… et, dans l'appli, passer sans Internet */
function gameMenu(gid) {
  const x = MINE.find(y => y.gid === gid) || { gid, e: entry(gid) }, adm = x.role === 'admin' && !x.deleted;
  if (x.moved) { sheet(`<h2>${esc(x.title || 'Partie')}</h2><p class=m>Cette partie a été transférée.</p><div class=col>${OFF.app ? `<button class="b p w" data-a="synclinks" data-g="${esc(gid)}">Liens des joueurs</button>` : ''}${x.url ? `<button class="b w" data-a="openon" data-u="${esc(x.url)}">Ouvrir ma partie transférée</button>` : ''}<button class="b w d" data-a="gforget" data-g="${esc(gid)}">Retirer de ma liste</button><button class="b w" data-a="shx">Fermer</button></div>`); return; }
  sheet(`<h2>${esc(x.title || 'Partie')}</h2><div class=col>${x.deleted ? '<div class=m style="margin-bottom:6px">Cette partie a été supprimée par son organisateur.</div>' : `<a class="b w" href="#/g/${esc(gid)}">Ouvrir</a>
    ${adm ? `<button class="b w" data-a="grename" data-g="${esc(gid)}">Renommer</button>` : ''}
    ${adm && !OFF.on ? `<button class="b w" data-a="${appNew() ? 'xferdown' : 'mktransfer'}" data-g="${esc(gid)}" data-k="down" data-v="${esc(x.title || '')}">${icon(IC.swap, 18)} Passer la partie sans Internet${appNew() ? '' : ' <small class=m>(appli)</small>'}</button>` : ''}
    ${adm && OFF.app ? `<button class="b w" data-a="xferup" data-g="${esc(gid)}" data-v="${esc(x.title || '')}">${icon(IC.swap, 18)} Passer la partie en ligne</button><button class="b w" data-a="loclinks2" data-g="${esc(gid)}">Liens des joueurs (Wi-Fi)</button>` : ''}
    <button class="b w" data-a="garch" data-g="${esc(gid)}" data-v="${x.archived ? 0 : 1}">${x.archived ? 'Désarchiver' : 'Archiver'}</button>`}
    ${adm ? `<button class="b w d" data-a="gdel" data-g="${esc(gid)}">Supprimer la partie (pour tous)</button>` : `<button class="b w d" data-a="gforget" data-g="${esc(gid)}">Retirer de ma liste</button>`}<button class="b w" data-a="shx">Fermer</button></div>`);
}
/* deux parties ne portent pas le même nom : « Coinche », « Coinche 2 », « Coinche 3 »… (comme l'explorateur de fichiers) */
export function uniqueTitle(t, except) {
  t = (t || 'Coinche').trim().slice(0, 60) || 'Coinche';
  const used = new Set([...GL.filter(g => g.gid !== except).map(g => (g.title || '').toLowerCase()), ...MINE.filter(x => x.gid !== except && !x.gone).map(x => (x.title || '').toLowerCase())]);
  if (!used.has(t.toLowerCase())) return t;
  const base = t.replace(/\s+\d+$/, ''); let n = 2; while (used.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}
function renameSheet(gid) {
  const g = entry(gid), x = MINE.find(y => y.gid === gid) || {}; if (!g) return;
  sheet(`<h2>Renommer la partie</h2><label class=lab for=rnt>Nom</label><input type=text id=rnt maxlength="60" value="${esc(x.title || g.title || '')}" style="width:100%"><div class=m id=rnh style="margin-top:4px"></div><div class=acts style="margin-top:12px"><button class=b data-a="shx">Annuler</button><button class="b p" id=rngo>Renommer</button></div>`);
  const hint = () => { const v = $('#rnt').value.trim(), u = uniqueTitle(v, gid); $('#rnh').textContent = v && u !== v ? `Ce nom est déjà pris : la partie s’appellera « ${u} ».` : ''; };
  $('#rnt').oninput = hint; hint();
  $('#rngo').onclick = async () => { const t = uniqueTitle($('#rnt').value, gid); try { await api('POST', `/g/${gid}/opts`, { title: t }, g.token); addGame({ gid, title: t }); closeSheet(); toast('Partie renommée'); await refreshMine(); homeScreen(); } catch (e) { toast(errMsg(e)); } };
}
function newScreen() {
  const o = Object.assign({}, P.newOpts); let skill = P.aiSkill || 3, risk = P.aiRisk || 3;
  const d = new Date(), def = uniqueTitle(`Coinche du ${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}`);
  shell('Nouvelle partie', `<div class=c><label class=lab for=ntitle>Nom de la partie</label><input type=text id=ntitle maxlength="60" value="${esc(def)}"><div class=m id=nth></div>
    <label class=lab for=nname>Ton pseudo</label><div class=row style="flex-wrap:nowrap"><button class=avb data-a="goprof" aria-label="Changer mon avatar">${avHTML(myAv())}</button><input type=text id=nname maxlength="24" value="${esc(P.name || acctPseudo())}" placeholder="Ton pseudo"></div></div>
   <div class=c><h2>Règles</h2><div id=nrules></div></div>
   <div class=c><h2>Les IA</h2><div class=m>${esc(aiJoke())}</div>${aiNameInputs('nai')}<div id=nai></div><div class=m style="margin-top:6px">Chaque IA se règle ensuite séparément dans l’onglet Joueurs, même en cours de partie.</div></div>
   <button class="b p w" data-a="create" data-v="lobby">Créer et inviter des amis</button><button class="b w" data-a="create" data-v="play">Jouer tout de suite contre 3 IA</button>`);
  const rr = () => { $('#nrules').innerHTML = rulesForm(o); $('#nai').innerHTML = `<span class=lab>Niveau</span><div class=seg>${[1, 2, 3, 4, 5].map(x => `<button type=button class="${skill === x ? 'on' : ''}" data-n="skill" data-v="${x}">${x}</button>`).join('')}</div><span class=lab>Prise de risque</span><div class=seg>${[[2, 'Prudente'], [3, 'Normale'], [4, 'Osée']].map(([x, l]) => `<button type=button class="${risk === x ? 'on' : ''}" data-n="risk" data-v="${x}">${l}</button>`).join('')}</div>`; };
  rr();
  const th = () => { const v = $('#ntitle').value.trim(), u = uniqueTitle(v); $('#nth').textContent = v && u !== v ? `Nom déjà utilisé : la partie s’appellera « ${u} ».` : ''; };
  $('#ntitle').oninput = th;
  $('#nrules').onclick = e => { const x = e.target.closest('[data-o]'); if (!x) return; const k = x.dataset.o, v = x.dataset.v; o[k] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v; rr(); };
  $('#nai').onclick = e => { const x = e.target.closest('[data-n]'); if (!x) return; if (x.dataset.n === 'skill') skill = +x.dataset.v; else risk = +x.dataset.v; rr(); };
  newScreen.get = () => ({ o, skill, risk });
}
async function createGame(start, btn) {
  const { o, skill, risk } = newScreen.get(); const name = $('#nname').value.trim(); if (!name) { toast('Choisis un pseudo'); $('#nname').focus(); return; }
  P.name = name; P.newOpts = o; P.aiSkill = skill; P.aiRisk = risk; saveP();
  btn.disabled = true;
  try {
    const names = [0, 1, 2].map(i => ($('#nai' + i).value || '').trim() || aiNames()[i]), title = uniqueTitle($('#ntitle').value);
    const r = await api('POST', '/games', { title, name, av: myAv(), back: profBack(), look: { felt: P.felt || 'classique', score: P.score || 'moderne' }, opts: Object.assign({ ttl: (P.arch && P.arch.ttl) | 0 }, o), ai: names.map(n => ({ name: n, skill, risk })), start: start === 'play' });
    addGame({ gid: r.gid, mid: r.mid, token: r.token, title });
    location.hash = `#/g/${r.gid}/${start === 'play' ? 'jeu' : 'joueurs'}`;
  } catch (e) { toast(errMsg(e)); btn.disabled = false; }
}

/* ================= rejoindre une partie (lien, QR code ou code) ================= */
async function joinScreen(code) {
  shell('Rejoindre une partie', '<div class=m style="padding:20px;text-align:center">Chargement…</div>');
  let inv; try { inv = await api('GET', '/invite/' + code); } catch (e) { $('#hb').innerHTML = `<div class=c><p>${esc(errMsg(e))}</p><a class="b w" href="#/">Retour</a></div>`; return; }
  const have = entry(inv.gid);
  const free = s => s.k !== 'h';
  if (have && !inv.seats.some(free)) { $('#hb').innerHTML = `<div class=c><h2>${esc(inv.title)}</h2><p class=m>Tu fais déjà partie de cette partie.</p><a class="b p w" href="#/g/${esc(inv.gid)}">Ouvrir la partie</a></div>`; return; }
  let pick = inv.seats.findIndex(free);
  const POS = [[50, 86], [86, 46], [50, 12], [14, 46]];
  const draw = () => {
    $('#hb').innerHTML = `<div class=c><h2>${esc(inv.title)}</h2><div class=m>${esc(rulesTxt(inv.opts))}${inv.status === 'play' ? ' · partie déjà commencée : tu prends la place d’une IA, avec ses cartes' : ''}</div></div>
     <div class=c><label class=lab for=jname>Ton pseudo</label><div class=row style="flex-wrap:nowrap"><button class=avb data-a="goprofj" aria-label="Changer mon avatar">${avHTML(myAv())}</button><input type=text id=jname maxlength="24" value="${esc(P.name || acctPseudo())}" placeholder="Ton pseudo"></div></div>
     <div class=c><div class=m style="margin-bottom:8px">Choisis ta place (Nord-Sud contre Est-Ouest)</div><div class=minit>${inv.seats.map((s, i) => `<button class="mseat${free(s) ? '' : ' taken'}${pick === i ? ' on' : ''}" style="left:${POS[i][0]}%;top:${POS[i][1]}%" ${free(s) ? `data-a="jseat" data-v="${i}"` : 'disabled'}><span class=av>${avHTML(s.av, s.k === 'ai')}</span><small>${esc(s.name)}${s.k === 'ai' ? ' (IA)' : ''}</small></button>`).join('')}</div></div>
     <button class="b p w" data-a="dojoin" ${pick < 0 ? 'disabled' : ''}>${pick < 0 ? 'Aucune place libre' : 'Rejoindre la partie'}</button>`;
  };
  draw();
  joinScreen.ctx = { code, inv, setPick: i => { pick = i; P.name = $('#jname').value; draw(); }, pick: () => pick };
}
async function doJoin(btn) {
  const c = joinScreen.ctx, name = $('#jname').value.trim(); if (!name) { toast('Choisis un pseudo'); return; }
  P.name = name; saveP(); btn.disabled = true;
  const have = entry(c.inv.gid);
  if (have) {   // déjà inscrit (par exemple spectateur) : on demande la place avec son propre accès
    try { const r = await api('POST', `/g/${have.gid}/take`, { seat: c.pick() }, have.token); if (r.pending) toast('Demande envoyée à l’organisateur : il doit accepter que tu prennes cette place.', 5000); }
    catch (e) { if (e.code !== 'already_seated') { toast(errMsg(e)); btn.disabled = false; return; } }
    location.hash = `#/g/${have.gid}/jeu`; return;
  }
  try { const r = await api('POST', '/invite/' + c.code, { seat: c.pick(), name, av: myAv() }); addGame({ gid: r.gid, mid: r.mid, token: r.token, title: c.inv.title }); if (r.pending) { toast('Demande envoyée à l’organisateur : il doit accepter que tu prennes cette place.', 5000); } location.hash = `#/g/${r.gid}/jeu`; }
  catch (e) { toast(errMsg(e)); btn.disabled = false; if (e.code === 'seat_taken') joinScreen(c.code); }
}
function joinCodeSheet() {
  sheet(`<h2>Rejoindre une partie</h2><div class=m>Saisis le code d’invitation (ou ouvre le lien reçu, ou scanne le QR code avec l’appareil photo).</div><label class=lab for=jcode>Code</label><input type=text id=jcode maxlength="40" autocapitalize="off" autocomplete="off" placeholder="ex. 6muctvmq"><div class=acts style="margin-top:12px"><button class=b data-a="shx">Annuler</button><button class="b p" id=jgo>Continuer</button></div>`);
  const go2 = () => { let v = $('#jcode').value.trim().toLowerCase(); const m = v.match(/\/j\/([a-z0-9]{6,16})/); if (m) v = m[1]; if (!/^[a-z0-9]{6,16}$/.test(v)) { toast('Code invalide'); return; } closeSheet(); location.hash = '#/j/' + v; };
  $('#jgo').onclick = go2; $('#jcode').onkeydown = e => { if (e.key === 'Enter') go2(); }; setTimeout(() => $('#jcode').focus(), 50);
}

/* ================= profil et compte : un seul menu, ouvert par l'avatar en haut à droite ================= */
const FELTS = [['classique', 'Classique'], ['ardoise', 'Tableau d’écolier'], ['bistrot', 'Bistrot']];
const q = s => s.replace(/"/g, '&quot;');
const MAXAV = 8, MAXBK = 6;
function avBank(action) {
  return `<div class=bank>${BANK.map((b, i) => `<button class="${P.av === 'b:' + i ? 'on' : ''}" data-a="${action}" data-v="b:${i}" aria-label="Personnage ${i + 1}">${avatarSVG(b[0], b[1], false)}</button>`).join('')}${P.avPhotos.map((u, i) => `<button class="${P.av === 'p:' + i ? 'on' : ''}" data-a="${action}" data-v="p:${i}" aria-label="Ma photo ${i + 1}"><img src="${esc(u)}" alt=""></button>`).join('')}</div>`;
}
const aiNames = () => { const n = Array.isArray(P.aiNames) ? P.aiNames : []; return ['Agathe', 'Francis', 'Manon'].map((d, i) => (n[i] || '').trim() || d); };
const aiJoke = () => { const n = aiNames(); return `Il te manque des potes pour jouer ? Pas de problème : ${n[0]}, ${n[1]} et ${n[2]} ont toujours envie de jouer à la belote !`; };
const aiNameInputs = id => `<div class=ainames>${aiNames().map((n, i) => `<label class=sr for=${id}${i}>Nom de l’IA ${i + 1}</label><input type=text id=${id}${i} maxlength="20" value="${esc(n)}">`).join('')}</div>`;
const lastGame = () => { try { return localStorage.getItem('spc.last'); } catch (e) { return null; } };
const PSECT = [
  ['compte', 'Mon compte', IC.key, () => { const a = acct.get(); return a ? `Connecté : ${a.account.pseudo || a.account.email}` : 'Non connecté · facultatif'; }],
  ['identite', 'Pseudo et avatar', IC.user, () => `${myName()} · ${P.avPhotos.length} photo(s) importée(s)`],
  ['apparence', 'Apparence', IC.palette, () => `${P.skin === 'bistrot' ? 'Ardoise de bistrot' : 'Simply'} · ${{ auto: 'Automatique', light: 'Clair', dark: 'Sombre' }[P.theme || 'auto']} · tapis ${FELTS.find(f => f[0] === P.felt)?.[1] || 'Classique'}`],
  ['dos', 'Dos des cartes', IC.cards, () => P.back && P.back.c != null ? 'Mon image' : `Modèle ${((P.back && P.back.i) | 0) + 1}`],
  ['ia', 'Les IA', IC.robot, () => `${aiNames().join(', ')} · niveau ${P.aiSkill || 3}`],
  ['discussion', 'Discussion', IC.chat, () => `${P.chatBar !== false ? 'Bandeau sur le plateau' : 'Bandeau masqué'} · ${quickMsgs().length} messages tout prêts`],
  ['notifications', 'Notifications', IC.bell, () => [P.notif.turn ? 'mon tour' : '', P.notif.msg ? 'messages' : '', P.vib ? 'vibrations' : '', P.sound ? 'sons' : ''].filter(Boolean).join(', ') || 'Aucune'],
  ['archivage', 'Archivage', IC.archive, () => `${P.arch.auto ? `Terminées archivées après ${P.arch.auto} j` : 'Archivage manuel'} · ${P.arch.ttl ? `durée de vie ${P.arch.ttl} j` : 'durée de vie du site'}`],
  ['sauvegarde', 'Sauvegarde locale', IC.save, () => 'Exporter ou importer un fichier'],
];
function profileHome() {
  shell('Profil et compte', `<div class="c phero"><button class=avb data-a="goprof" aria-label="Changer mon avatar">${avHTML(myAv())}</button><div><b>${esc(myName())}</b><div class=m>${acct.get() ? esc(acct.get().account.email) : 'Profil enregistré sur cet appareil'}</div></div></div>
    <div class="c plist">${PSECT.map(([k, l, ic, sub]) => `<a class=prow href="#/profil/${k}"><span class=pic>${icon(ic, 20)}</span><span class=pt><b>${l}</b><small>${esc(sub())}</small></span>${icon(IC.chev, 18)}</a>`).join('')}</div>`, 'profil', '', '#/');
}
function profilePage(k) {
  const sec = PSECT.find(x => x[0] === k); if (!sec) { location.replace('#/profil'); return; }
  if (k === 'compte') return accountScreen();
  shell(sec[1], '', null, '', '#/profil');
  const draw = () => { setHTML($('#hb'), PAGES[k]()); const f = PAGEJS[k]; if (f) f(); };
  draw(); profilePage.draw = draw;
}
const seg = (act, cur, list) => `<div class=seg>${list.map(([v, l]) => `<button class="${String(cur) === String(v) ? 'on' : ''}" data-a="${act}" data-v="${v}">${l}</button>`).join('')}</div>`;
const tg = (act, on, label, sub) => `<button class="tg ${on ? 'on' : ''}" data-a="${act}"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><i></i></button>`;
const PAGES = {
  identite: () => `<div class=c><label class=lab for=pname style="margin-top:0">Pseudo par défaut pour les nouvelles parties</label><input type=text id=pname maxlength="24" value="${esc(P.name)}" placeholder="${esc(acctPseudo() || 'Ton pseudo')}">
     <div class=m style="margin-top:4px">${acctPseudo() ? `Vide : pseudo du compte (« ${esc(acctPseudo())} »).` : 'Il est aussi mis à jour dans tes parties en cours.'}</div></div>
    <div class=c><span class=lab style="margin-top:0">Avatar</span>${avBank('setav')}
     <div class=row style="margin-top:6px"><button class=up style="flex:1" data-a="avup" ${P.avPhotos.length >= MAXAV ? 'disabled' : ''}>${icon(IC.upload, 18)} Importer une photo…</button>${/^p:/.test(P.av) ? `<button class="b s" data-a="avedit">Retoucher</button><button class="b s d" data-a="avdel">${icon(IC.trash, 16)}</button>` : ''}</div>
     <div class=m style="margin-top:6px">Tes photos (jusqu’à ${MAXAV}) et ton dernier choix sont gardés dans ton compte.</div></div>`,
  apparence: () => `<div class=c><span class=lab style="margin-top:0">Style de l’appli</span><div class=skins>${SKINS.map(([k, n, d]) => `<button class="skin k-${k}${(P.skin || 'simple') === k ? ' on' : ''}" data-a="setskin" data-v="${k}" aria-pressed="${(P.skin || 'simple') === k}"><span class=sv>${k === 'bistrot' ? '<em>Simply play</em><b>Cartes</b><i></i>' : '<b>Simply Play Cards</b><i></i>'}</span><span class=sn>${n}<br><span class=m style="font-weight:400">${d}</span></span></button>`).join('')}</div>
    ${P.skin === 'bistrot' ? '<div class=m style="margin-top:8px">L’ardoise reste sombre : le thème clair ou sombre ne s’applique qu’au style Simply.</div>' : ''}
    <span class=lab>Thème</span>${seg('settheme', P.theme || 'auto', [['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']])}
     <span class=lab>Tapis par défaut</span><div class=felts>${FELTS.map(([k, l]) => `<button class="felt-${k}${P.felt === k ? ' on' : ''}" data-a="setfelt" data-v="${k}"><span>${l}</span></button>`).join('')}</div>
     <span class=lab>Tableau des scores par défaut</span>${scoreTiles(P.score, 'setscore')}
     <div class=m style="margin-top:6px">Dans tes parties, l’organisateur choisit l’apparence pour toute la table (onglet Paramètres).</div></div>`,
  dos: () => `<div class=c><span class=lab style="margin-top:0">Dos des cartes par défaut</span><div class=backs>${BACKS.map((b, i) => `<button class="${P.back.c == null && (P.back.i | 0) === i ? 'on' : ''}" style="background:${q(b)}" data-a="setbk" data-v="i:${i}" aria-label="Dos ${i + 1}"></button>`).join('')}${P.backImgs.map((u, i) => `<button class="${P.back.c === i ? 'on' : ''}" style="background:${q(backCSS({ custom: u }))}" data-a="setbk" data-v="c:${i}" aria-label="Mon image ${i + 1}"></button>`).join('')}</div>
     <div class=row style="margin-top:6px"><button class=up style="flex:1" data-a="bkup" ${P.backImgs.length >= MAXBK ? 'disabled' : ''}>${icon(IC.upload, 18)} Importer une image…</button>${P.back.c != null ? `<button class="b s d" data-a="bkdel">${icon(IC.trash, 16)} Retirer</button>` : ''}</div>
     <div class=m style="margin-top:6px">Tes images (jusqu’à ${MAXBK}) sont gardées dans ton compte. Dans les parties que tu crées, tous les joueurs voient ce dos.</div></div>`,
  ia: () => `<div class=c><div class="m joke">${esc(aiJoke())}</div><span class=lab>Leurs noms par défaut</span>${aiNameInputs('pai')}
     <span class=lab>Niveau par défaut</span>${seg('setaisk', P.aiSkill || 3, [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']])}
     <span class=lab>Prise de risque par défaut</span>${seg('setairk', P.aiRisk || 3, [[2, 'Prudente'], [3, 'Normale'], [4, 'Osée']])}
     <div class=m style="margin-top:6px">Dans une partie, l’organisateur règle chaque IA séparément (onglet Joueurs), même en cours de jeu.</div></div>`,
  discussion: () => `<div class=c>${tg('tgchat', P.chatBar !== false, 'Bandeau de discussion sur le plateau', 'déplier pour écrire sans quitter le jeu')}${tg('tgbub', P.bubbles !== false, 'Bulles près des joueurs', 'les messages s’affichent à côté des avatars')}</div>
    <div class=c><h2>Messages tout prêts</h2><div class=m>Un toucher pour les envoyer pendant la partie.</div>${quickEdH(quickMsgs(), 'pq')}</div>`,
  notifications: () => `<div class=c>${tg('tgnturn', P.notif.turn, 'Me prévenir quand c’est à moi de jouer', 'notification si l’écran du jeu n’est pas affiché')}${tg('tgnmsg', P.notif.msg, 'Me prévenir des nouveaux messages')}${tg('tgvib', P.vib, 'Vibrations')}${tg('tgsnd', P.sound, 'Bruit des cartes')}
     <div class=m style="margin-top:6px">${window.SPCApp && SPCApp.notify ? 'L’appli te prévient quand l’écran du jeu n’est pas affiché (autorise ses notifications dans les réglages Android si besoin).' : location.protocol !== 'https:' && OFF.on ? 'Sur le Wi-Fi du téléphone, ce navigateur ne peut pas afficher de notifications : installe l’appli pour en recevoir.' : 'Notification' in window ? (Notification.permission === 'granted' ? 'Notifications autorisées sur cet appareil.' : Notification.permission === 'denied' ? 'Notifications bloquées dans les réglages du navigateur.' : 'Le navigateur te demandera l’autorisation.') : 'Ce navigateur ne gère pas les notifications.'} Réglage par défaut : chaque partie peut avoir le sien (onglet Paramètres).</div></div>`,
  archivage: () => `<div class=c><span class=lab style="margin-top:0">Parties terminées</span>${seg('setarch', P.arch.auto | 0, [[0, 'Je les archive moi-même'], [7, 'Archivées après 7 j'], [30, 'Après 30 j']])}
     <span class=lab>Durée de vie des parties que je crée</span>${seg('setttl', P.arch.ttl | 0, [[0, 'Celle du site'], [30, '30 j'], [90, '3 mois'], [365, '1 an']])}
     <div class=m style="margin-top:6px">Une partie sans activité pendant cette durée est supprimée automatiquement. L’organisateur peut la changer pour chaque partie.</div></div>`,
  sauvegarde: () => `<div class=c><h2>Sauvegarde locale</h2><div class=m>Un fichier avec ton profil (pseudo, avatars, dos, réglages) et l’accès à tes parties, à garder sur ton téléphone ou ton ordinateur. Personnel : il ouvre tes parties.</div>
     <div class=row style="margin-top:10px"><button class="b p" data-a="bkexport">${icon(IC.download, 18)} Exporter</button><button class="b" data-a="bkimport">${icon(IC.upload, 18)} Importer…</button></div></div>`,
};
const PAGEJS = {
  identite: () => { const n = $('#pname'); n.onchange = () => { P.name = n.value.trim(); saveP(); pushProfile(); }; },
  ia: () => [0, 1, 2].forEach(i => { const x = $('#pai' + i); x.onchange = () => { const v = aiNames(); v[i] = x.value.trim() || v[i]; P.aiNames = v; saveP(); profilePage.draw(); }; }),
  discussion: () => quickEdBind('pq', l => { P.quick = l; saveP(); }),
};
addEventListener('spc-pushprofile', () => pushProfile());
let ppT; function pushProfile() { clearTimeout(ppT); ppT = setTimeout(() => { for (const g of GL) api('POST', `/g/${g.gid}/me`, { name: myName(), av: myAv() }, g.token).catch(() => {}); }, 800); }
function loadImg(src) { return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }); }
async function avatarUpload(again, done) {
  const cur = /^p:(\d+)$/.exec(P.av || ''), im = again && cur ? await loadImg(P.avPhotos[+cur[1]]) : await pickImage(); if (!im) return;
  const url = await editImage(im, 'avatar'); if (!url) return;
  if (again && cur) P.avPhotos[+cur[1]] = url; else { P.avPhotos.push(url); if (P.avPhotos.length > MAXAV) P.avPhotos.shift(); P.av = 'p:' + (P.avPhotos.length - 1); }
  if (!saveP()) toast('Photo trop lourde pour ce téléphone'); else toast('Avatar mis à jour'); pushProfile(); refreshAvBtn();
  if (done) done(); else if (profilePage.draw && route() === '/profil/identite') profilePage.draw();
}
function avatarSheet(done) {
  sheet(`<h2>Ton avatar</h2>${avBank('pickav')}<button class=up data-a="avup2">Importer une photo…</button><button class="b w" data-a="shx">Fermer</button>`);
  avatarSheet.done = done;
}
const refreshAvBtn = () => { $$('.avb[data-a^="goprof"]').forEach(x => x.innerHTML = avHTML(myAv())); $$('.mechip').forEach(x => x.innerHTML = `${avHTML(myAv())}<span>${esc(myName())}</span>`); if (route() === '/profil') profileHome(); };
async function backUpload() { const im = await pickImage(); if (!im) return; const url = await editImage(im, 'back'); if (!url) return; P.backImgs.push(url); if (P.backImgs.length > MAXBK) P.backImgs.shift(); P.back = { c: P.backImgs.length - 1 }; if (!saveP()) { toast('Image trop lourde pour ce téléphone'); } document.documentElement.style.setProperty('--back', backCSS(profBack())); toast('Nouveau dos de cartes'); profilePage.draw && profilePage.draw(); }
/* éditeur des messages tout prêts (profil et paramètres d'une partie) */
export const quickEdH = (list, id) => `<div class=qed id=${id}>${list.map((m, i) => `<div class=row style="flex-wrap:nowrap;margin-top:6px"><label class=sr for=${id}${i}>Message ${i + 1}</label><input type=text id=${id}${i} maxlength="40" value="${esc(m)}" style="flex:1;min-width:0"><button class="ic qmv" data-q="up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Monter ce message">${icon(IC.up, 18)}</button><button class="ic qmv" data-q="dn" data-i="${i}" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Descendre ce message">${icon(IC.up, 18)}</button><button class="ic" data-q="del" data-i="${i}" aria-label="Supprimer ce message">${icon(IC.trash, 18)}</button></div>`).join('')}
  <div class=row style="margin-top:8px">${list.length < 10 ? `<button class="b s" data-q="add">${icon(IC.plus, 16)} Ajouter</button>` : ''}<button class="b s" data-q="reset">Messages d’origine</button></div></div>`;
export function quickEdBind(id, save) {
  const box = $('#' + id); if (!box) return;
  const read = () => [...box.querySelectorAll('input')].map(x => x.value.trim()).filter(Boolean);
  box.querySelectorAll('input').forEach(x => { x.onchange = () => save(read()); });
  box.onclick = e => { const b = e.target.closest('[data-q]'); if (!b) return; e.stopPropagation(); let l = read();
    if (b.dataset.q === 'del') l = [...box.querySelectorAll('input')].map(x => x.value.trim()).filter((v, i) => i !== +b.dataset.i && v);
    if (b.dataset.q === 'up' || b.dataset.q === 'dn') { l = [...box.querySelectorAll('input')].map(x => x.value.trim()); const i = +b.dataset.i, j = b.dataset.q === 'up' ? i - 1 : i + 1; if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]]; l = l.filter(Boolean); }
    if (b.dataset.q === 'add') l.push('Nouveau message');
    if (b.dataset.q === 'reset') l = QUICK0.slice();
    save(l); box.outerHTML = quickEdH(l, id); quickEdBind(id, save); if (b.dataset.q === 'add') { const ins = $('#' + id).querySelectorAll('input'); const last = ins[ins.length - 1]; last.focus(); last.select(); } };
}
/* sauvegarde locale : fichier JSON */
function exportBackup() {
  const d = Object.assign({ app: 'simply-play-cards', v: 1, at: new Date().toISOString() }, vaultData());
  const blob = new Blob([JSON.stringify(d)], { type: 'application/json' }), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `simply-play-cards-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('Sauvegarde exportée');
}
function importBackup() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return; let d; try { d = JSON.parse(await f.text()); } catch (e) { toast('Fichier illisible'); return; }
    if (!d || d.app !== 'simply-play-cards') { toast('Ce n’est pas une sauvegarde Simply Play Cards'); return; }
    const n = (d.games || []).filter(g => g && g.gid && g.token && !entry(g.gid)).length;
    if (!(await ask('Importer la sauvegarde ?', `${n} partie(s) seront ajoutées à ta liste. Ton profil sera remplacé par celui de la sauvegarde.`, 'Importer'))) return;
    if (d.profile) d.profile.at = Date.now();
    mergeVault({ games: d.games, profile: d.profile }); saveGL(); saveP(); applyTheme(); document.documentElement.style.setProperty('--back', backCSS(profBack())); toast('Sauvegarde importée'); profilePage.draw && profilePage.draw();
  };
  inp.click();
}

/* ================= compte (base séparée, comme Cuenta mi !) ================= */
function accountScreen() {
  const back = '#/profil';
  if (OFF.on) { shell('Mon compte', `<div class=c><h2>Sans Internet</h2><p class=m>Les comptes se gèrent sur le site en ligne. Ici, ton profil (pseudo, avatar, dos, tapis) reste enregistré sur ce téléphone.</p></div>`, null, '', back); return; }
  const a = acct.get();
  const saved = '<div class=m>Ce qui est gardé dans ton compte (chiffré) : pseudo, avatars et images de dos importés, dernier avatar choisi, réglages, accès à tes parties.</div>';
  if (a) {
    shell('Mon compte', `<div class=c><h2>${esc(a.account.pseudo)}</h2><div class=m>${esc(a.account.email)}</div>${saved}
      <button class="b w" data-a="vsync" style="margin-top:10px">Synchroniser maintenant</button></div>
     <div class=c><h2>Mot de passe</h2><label class=lab for=pw0>Mot de passe actuel</label><input type=password id=pw0 autocomplete="current-password"><label class=lab for=pw1>Nouveau mot de passe</label><input type=password id=pw1 autocomplete="new-password"><button class="b w" data-a="chpw">Changer le mot de passe</button></div>
     <div class=c><button class="b w" data-a="logout">Se déconnecter</button><button class="b w d" data-a="delacct">Supprimer mon compte…</button></div>`, null, '', back);
    return;
  }
  shell('Mon compte', `<div class=c><p class=m>Le compte est facultatif : il sert à retrouver ton profil et tes parties sur un autre téléphone ou après avoir vidé le navigateur.</p>${saved}
    <div class=seg id=atab style="margin-top:10px"><button class=on data-a="atab" data-v="in">Se connecter</button><button data-a="atab" data-v="up">Créer un compte</button></div>
    <form id=aform autocomplete="on"><div id=apseudo hidden><label class=lab for=aps>Pseudo</label><input type=text id=aps maxlength="40" value="${esc(P.name)}"></div>
     <label class=lab for=aem>E-mail</label><input type=email id=aem autocomplete="email" style="width:100%"><label class=lab for=apw>Mot de passe</label><input type=password id=apw autocomplete="current-password" style="width:100%">
     <button class="b p w" id=ago>Se connecter</button></form><button class=lnk data-a="forgot">Mot de passe oublié ?</button></div>`, null, '', back);
  let mode = 'in';
  $('#atab').onclick = e => { const x = e.target.closest('[data-v]'); if (!x) return; mode = x.dataset.v; $$('#atab button').forEach(b => b.classList.toggle('on', b === x)); $('#apseudo').hidden = mode !== 'up'; $('#ago').textContent = mode === 'up' ? 'Créer mon compte' : 'Se connecter'; $('#apw').autocomplete = mode === 'up' ? 'new-password' : 'current-password'; };
  $('#aform').onsubmit = async e => {
    e.preventDefault(); const btn = $('#ago'); btn.disabled = true;
    try {
      const body = { email: $('#aem').value.trim(), password: $('#apw').value }; if (mode === 'up') body.pseudo = $('#aps').value.trim() || myName();
      const r = await api('POST', mode === 'up' ? '/acct/signup' : '/acct/login', body);
      acct.set({ token: r.token, account: r.account, vrev: r.vrev });
      if (!P.name.trim() && r.account && r.account.pseudo) { P.name = r.account.pseudo; saveP(); pushProfile(); }
      const ch = await vaultPull(); if (!ch) await vaultPush(); applyTheme(); document.documentElement.style.setProperty('--back', backCSS(profBack()));
      toast(mode === 'up' ? 'Compte créé' : 'Connecté : tes parties sont synchronisées'); accountScreen();
    } catch (x) { toast(errMsg(x)); btn.disabled = false; }
  };
}
function resetScreen(tok) {
  shell('Nouveau mot de passe', `<div class=c><label class=lab for=rp1>Nouveau mot de passe (8 caractères au moins)</label><input type=password id=rp1 autocomplete="new-password" style="width:100%"><button class="b p w" id=rgo>Enregistrer</button></div>`);
  $('#rgo').onclick = async () => { try { await api('POST', '/acct/reset', { token: tok, password: $('#rp1').value }); toast('Mot de passe changé : connecte-toi'); location.hash = '#/profil/compte'; } catch (e) { toast(errMsg(e)); } };
}

/* ================= clics ================= */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
  if (a === 'appgo') e.preventDefault();
  if (a === 'shx') { closeSheet(); return; }
  if (a === 'home') { location.hash = OFF.on ? '#/local' : '#/'; return; }
  if (a === 'forget') { dropGame(b.dataset.g); closeSheet(); location.hash = '#/'; return; }
  if (syncClick(a, b)) return;
  if (modeClick(a)) return;
  if (OFF.on && await homeClick(a)) { await refreshInfo(); if (route() === '/wifi') wifiScreen(); return; }
  if (current() && !$('#game').hidden) { if (a === 'prof') { location.hash = '#/profil'; return; } if (await gameClick(a, b)) return; }
  if (a === 'mktransfer' || a === 'mkclose') { mockClick(a, b); return; }
  if (mockClick(a, b)) return;
  switch (a) {
    case 'appgo': { const [m, h] = b.dataset.v.split(/:(.*)/); appGo(m, h); return; }
    case 'xferdown': { const g = entry(b.dataset.g); closeSheet(); if (g) xferDown(g, b.dataset.v); return; }
    case 'xferup': closeSheet(); xferUp(b.dataset.g, b.dataset.v).then(() => { if (route() === '/local') homeScreen(); }); return;
    case 'xclose': document.querySelectorAll('.xfer').forEach(x => x.remove()); if (route() === '/local' || route() === '/') { await refreshMine(); homeScreen(); } return;
    case 'xlinks': { document.querySelectorAll('.xfer').forEach(x => x.remove()); const st = await syncStatus(b.dataset.g); if (st) showSync(st, st.title); return; }
    case 'xopenweb': { document.querySelectorAll('.xfer').forEach(x => x.remove()); const st = await syncStatus(b.dataset.g), e = entry(b.dataset.g), l = st && (st.links || []).find(y => e && y.mid === e.mid); if (l) openExternal(l.url); return; }
    case 'xopenlocal': document.querySelectorAll('.xfer').forEach(x => x.remove()); appGo('local', b.dataset.g ? `#/g/${b.dataset.g}/jeu` : '#/local'); await refreshMine(); homeScreen(); return;
    case 'loclinks2': { closeSheet(); const { localLinks } = await import('./offline.js'); const x = MINE.find(y => y.gid === b.dataset.g); localLinks(b.dataset.g, x && x.title); return; }
  }
  const pd = () => profilePage.draw && profilePage.draw();
  switch (a) {
    case 'setaisk': P.aiSkill = +b.dataset.v; saveP(); pd(); break;
    case 'setairk': P.aiRisk = +b.dataset.v; saveP(); pd(); break;
    case 'gdel': { const g = entry(b.dataset.g); closeSheet(); if (g && await ask('Supprimer la partie ?', 'Elle disparaîtra pour tous les joueurs. L’administrateur du site peut la restaurer pendant 30 jours.', 'Supprimer', true)) { try { await api('DELETE', `/g/${g.gid}`, undefined, g.token); dropGame(g.gid); MINE = MINE.filter(x => x.gid !== g.gid); toast('Partie supprimée'); homeScreen(); } catch (x) { toast(errMsg(x)); } } break; }
    case 'gmenu': gameMenu(b.dataset.g); break;
    case 'grename': renameSheet(b.dataset.g); break;
    case 'tolocalg': { const g = entry(b.dataset.g); closeSheet(); if (g && window.SPCApp && SPCApp.toLocal) SPCApp.toLocal(JSON.stringify({ gid: g.gid, mid: g.mid, token: g.token, title: g.title })); break; }
    case 'synclinks': { const x = MINE.find(y => y.gid === b.dataset.g); const st = await syncStatus(b.dataset.g); if (st) showSync(st, x && x.title); break; }
    case 'openon': openExternal(b.dataset.u); break;
    case 'garch': { const g = entry(b.dataset.g); closeSheet(); if (g) await api('POST', `/g/${g.gid}/archive`, { on: b.dataset.v === '1' }, g.token).catch(x => toast(errMsg(x))); await refreshMine(); homeScreen(); break; }
    case 'gforget': if (await ask('Retirer de ma liste ?', 'La partie continue pour les autres joueurs. Tu pourras y revenir avec le lien d’invitation.', 'Retirer', true)) { dropGame(b.dataset.g); MINE = MINE.filter(x => x.gid !== b.dataset.g); homeScreen(); } break;
    case 'cleangone': { const gone = MINE.filter(x => x.gone).map(x => x.e && x.e.gid); gone.forEach(dropGame); MINE = MINE.filter(x => !x.gone); homeScreen(); break; }
    case 'joincode': joinCodeSheet(); break;
    case 'create': createGame(b.dataset.v, b); break;
    case 'goprof': case 'goprofj': avatarSheet(refreshAvBtn); break;
    case 'pickav': P.av = b.dataset.v; saveP(); pushProfile(); closeSheet(); if (avatarSheet.done) avatarSheet.done(); break;
    case 'avup2': closeSheet(); avatarUpload(false, avatarSheet.done); break;
    case 'jseat': joinScreen.ctx.setPick(+b.dataset.v); break;
    case 'dojoin': doJoin(b); break;
    case 'setav': P.av = b.dataset.v; saveP(); pushProfile(); pd(); break;
    case 'avup': avatarUpload(false); break;
    case 'avedit': avatarUpload(true); break;
    case 'avdel': { const m = /^p:(\d+)$/.exec(P.av || ''); if (m && await ask('Retirer cette photo ?', 'Elle disparaîtra de tes avatars (et de ton compte).', 'Retirer', true)) { P.avPhotos.splice(+m[1], 1); P.av = 'b:0'; saveP(); pushProfile(); pd(); } break; }
    case 'setbk': { const [t, n] = b.dataset.v.split(':'); P.back = t === 'c' ? { c: +n } : { i: +n }; saveP(); document.documentElement.style.setProperty('--back', backCSS(profBack())); pd(); break; }
    case 'bkup': backUpload(); break;
    case 'bkdel': if (P.back.c != null && await ask('Retirer cette image ?', 'Elle disparaîtra de tes dos de cartes (et de ton compte).', 'Retirer', true)) { P.backImgs.splice(P.back.c, 1); P.back = { i: 0 }; saveP(); document.documentElement.style.setProperty('--back', backCSS(profBack())); pd(); } break;
    case 'settheme': P.theme = b.dataset.v; saveP(); applyTheme(); pd(); break;
    case 'setskin': P.skin = b.dataset.v; saveP(); applyTheme(); pd(); break;
    case 'setfelt': P.felt = b.dataset.v; saveP(); pd(); break;
    case 'setscore': P.score = b.dataset.v; saveP(); pd(); break;
    case 'tgvib': P.vib = !P.vib; saveP(); pd(); break;
    case 'tgsnd': P.sound = !P.sound; saveP(); pd(); break;
    case 'tgchat': P.chatBar = P.chatBar === false; saveP(); pd(); break;
    case 'tgbub': P.bubbles = P.bubbles === false; saveP(); pd(); break;
    case 'tgnturn': case 'tgnmsg': { const k = a === 'tgnturn' ? 'turn' : 'msg'; P.notif[k] = !P.notif[k]; saveP(); if (P.notif[k] && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (x) {} } pd(); break; }
    case 'setarch': P.arch.auto = +b.dataset.v; saveP(); pd(); break;
    case 'setttl': P.arch.ttl = +b.dataset.v; saveP(); pd(); break;
    case 'bkexport': exportBackup(); break;
    case 'bkimport': importBackup(); break;
    case 'vsync': { const ch = await vaultPull(); await vaultPush(); toast(ch ? 'Synchronisé : nouvelles données récupérées' : 'Synchronisé'); break; }
    case 'chpw': { const a2 = acct.get(); try { await api('POST', '/acct/password', { old: $('#pw0').value, password: $('#pw1').value }, a2.token); toast('Mot de passe changé'); $('#pw0').value = $('#pw1').value = ''; } catch (x) { toast(errMsg(x)); } break; }
    case 'logout': { const a2 = acct.get(); if (await ask('Se déconnecter ?', 'Tes parties restent sur ce téléphone.', 'Se déconnecter')) { api('POST', '/acct/logout', {}, a2.token).catch(() => {}); acct.del(); accountScreen(); } break; }
    case 'delacct': {
      sheet(`<h2>Supprimer mon compte ?</h2><p class=m>Le compte et sa sauvegarde seront effacés. Tes parties restent sur ce téléphone.</p><label class=lab for=dpw>Mot de passe</label><input type=password id=dpw style="width:100%"><div class=acts style="margin-top:12px"><button class=b data-a="shx">Annuler</button><button class="b d" id=dgo>Supprimer</button></div>`);
      $('#dgo').onclick = async () => { const a2 = acct.get(); try { await api('POST', '/acct/delete', { password: $('#dpw').value }, a2.token); acct.del(); closeSheet(); toast('Compte supprimé'); accountScreen(); } catch (x) { toast(errMsg(x)); } }; break;
    }
    case 'forgot': {
      sheet(`<h2>Mot de passe oublié</h2><p class=m>Indique l’e-mail du compte : l’administrateur t’enverra un lien pour choisir un nouveau mot de passe.</p><label class=lab for=fem>E-mail</label><input type=email id=fem style="width:100%"><div class=acts style="margin-top:12px"><button class=b data-a="shx">Annuler</button><button class="b p" id=fgo>Envoyer la demande</button></div>`);
      $('#fgo').onclick = async () => { try { await api('POST', '/acct/forgot', { email: $('#fem').value.trim() }); closeSheet(); toast('Demande envoyée à l’administrateur'); } catch (x) { toast(errMsg(x)); } }; break;
    }
  }
});

/* ================= démarrage ================= */
applyTheme(); document.documentElement.style.setProperty('--back', backCSS(profBack()));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
addEventListener('spc-profile', () => { applyTheme(); document.documentElement.style.setProperty('--back', backCSS(profBack())); if ($('#game').hidden) go(); });
/* appelé par l'appli : une partie passée d'une vue à l'autre arrive dans la liste */
window.SPC_addGame = g => { try { if (!g || !g.gid || !g.token) return; addGame({ gid: g.gid, mid: g.mid, token: g.token, title: g.title || 'Partie' }); if (route() === '/' || route() === '' || route() === '/local') refreshMine().then(homeScreen); } catch (e) {} };
detect().then(() => {
  if (!OFF.on) vaultPull().then(ch => { if (ch && (route() === '/' || route() === '')) refreshMine().then(homeScreen); });
  go();
  /* appli : l'état du Wi-Fi local et d'Internet change, on rafraîchit la carte de l'accueil */
  if (OFF.app) window.SPC_onNet = () => import('./offline.js').then(m => m.refreshInfo()).then(() => { if (route() === '/wifi') { setHTML($('#hb'), wifiH()); badgeR(); } else badgeR(); });
});
